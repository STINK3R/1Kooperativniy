<?php
declare(strict_types=1);

/**
 * Бонусы на обороте карт героев: скидка, пропуск на мероприятие и т. п.
 * Админ кладёт бонус на карту (картинка с кодом и/или текстовый код, срок),
 * а потом может заменить его новым.
 *
 * Правила:
 *  - код видит только владелец карты, пока карта у него в коллекции;
 *  - один игрок получает бонус с одной карты один раз: после замены наполнения
 *    у него карта остаётся без бонуса, даже если он проиграет её и вернёт;
 *  - новое наполнение достаётся тому, кто ещё не получал бонус с этой карты;
 *  - правка текста, картинки или срока — это тот же бонус, а не замена.
 *
 * Выдача записывается, когда игрок впервые видит бонус (hero_perks_for_user):
 * отдельно следить за паками, выигрышами и подарками админа не нужно.
 */

function hero_perk_dir(): string { return dirname(__DIR__) . '/storage/perks'; }

/** Действующие бонусы: card_id => строка. */
function hero_perks_active(PDO $pdo): array
{
    $out = [];
    foreach ($pdo->query('SELECT * FROM hero_perks WHERE is_active=1 AND (valid_until IS NULL OR valid_until > NOW())')->fetchAll() as $row) {
        $out[(int)$row['card_id']] = $row;
    }
    return $out;
}

/**
 * Бонусы, которые сейчас доступны игроку: card_id => данные без самого кода.
 * $cardIds — карты, которые точно есть у игрока.
 */
function hero_perks_for_user(PDO $pdo, int $userId, array $cardIds): array
{
    $cardIds = array_values(array_unique(array_map('intval', $cardIds)));
    if (!$cardIds) return [];
    $active = array_intersect_key(hero_perks_active($pdo), array_flip($cardIds));
    if (!$active) return [];
    $marks = implode(',', array_fill(0, count($active), '?'));
    $grant = $pdo->prepare('INSERT IGNORE INTO hero_perk_grants (user_id,card_id,perk_id) VALUES (?,?,?)');
    $stmt = $pdo->prepare("SELECT card_id,perk_id FROM hero_perk_grants WHERE user_id=? AND card_id IN ($marks)");
    $stmt->execute([$userId, ...array_keys($active)]);
    $granted = array_map('intval', $stmt->fetchAll(PDO::FETCH_KEY_PAIR));
    $out = [];
    foreach ($active as $cardId => $perk) {
        if (!isset($granted[$cardId])) {
            $grant->execute([$userId, $cardId, (int)$perk['id']]);
            $granted[$cardId] = (int)$perk['id'];
        }
        if ($granted[$cardId] === (int)$perk['id']) $out[$cardId] = hero_perk_public($perk);
    }
    return $out;
}

/** Что можно показать всем экранам игрока: без кода и картинки. */
function hero_perk_public(array $perk): array
{
    $until = $perk['valid_until'] !== null ? strtotime((string)$perk['valid_until']) : 0;
    return [
        'title' => (string)$perk['title'],
        'shop' => (string)$perk['shop'],
        'until' => $until ? hero_perk_date($until) : '',
        'urgent' => $until > 0 && $until - time() < 3 * 86400,
    ];
}

/** «31 декабря»: у бонуса важен день, а не часы. */
function hero_perk_date(int $ts): string
{
    return (string)preg_replace('/, \d\d:\d\d$/', '', tournament_date_label($ts));
}

/** Бонус вместе с кодом — только владельцу карты. Иначе null. */
function hero_perk_open(PDO $pdo, int $userId, int $cardId): ?array
{
    $own = $pdo->prepare('SELECT 1 FROM user_hero_cards WHERE user_id=? AND card_id=?');
    $own->execute([$userId, $cardId]);
    if (!$own->fetchColumn()) return null;
    if (!isset(hero_perks_for_user($pdo, $userId, [$cardId])[$cardId])) return null;
    $perk = hero_perks_active($pdo)[$cardId] ?? null;
    if (!$perk) return null;
    $pdo->prepare('UPDATE hero_perk_grants SET opened_at=COALESCE(opened_at,NOW()) WHERE user_id=? AND card_id=?')->execute([$userId, $cardId]);
    return $perk;
}

/* ─────────────── Админка ─────────────── */

/** Проверить и сохранить картинку с кодом. Возвращает имя файла. */
function hero_perk_store_image(string $data): string
{
    if (preg_match('~^data:[a-z/+.-]+;base64,~i', $data)) $data = substr($data, strpos($data, ',') + 1);
    $bytes = base64_decode($data, true);
    if ($bytes === false || $bytes === '') throw new RuntimeException('Файл повреждён. Выберите картинку ещё раз.');
    if (strlen($bytes) > 3 * 1024 * 1024) throw new RuntimeException('Файл больше 3 МБ.');
    $info = @getimagesizefromstring($bytes);
    $types = [IMAGETYPE_WEBP => 'webp', IMAGETYPE_PNG => 'png', IMAGETYPE_JPEG => 'jpg'];
    if (!$info || !isset($types[$info[2]])) throw new RuntimeException('Нужна картинка WebP, PNG или JPEG.');
    if ($info[0] < 120 || $info[1] < 60) throw new RuntimeException('Картинка слишком маленькая: код может не считаться.');
    if ($info[0] * $info[1] > 40_000_000) throw new RuntimeException('Картинка слишком большая. Уменьшите её до 4000 точек по стороне.');
    $dir = hero_perk_dir();
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) throw new RuntimeException('Хранилище игры недоступно для записи.');
    $name = bin2hex(random_bytes(16)) . '.' . $types[$info[2]];
    $tmp = $dir . '/' . $name . '.part';
    if (@file_put_contents($tmp, $bytes) !== strlen($bytes) || !@rename($tmp, $dir . '/' . $name)) {
        @unlink($tmp);
        throw new RuntimeException('Не удалось сохранить файл в хранилище игры.');
    }
    @chmod($dir . '/' . $name, 0644);
    return $name;
}

function hero_perk_delete_image(string $name): void
{
    if (preg_match('/^[a-f0-9]{32}\.(webp|png|jpg)$/', $name)) @unlink(hero_perk_dir() . '/' . $name);
}

/** Картинка с диска: [mime, содержимое] или null. */
function hero_perk_image(string $name): ?array
{
    if (!preg_match('/^[a-f0-9]{32}\.(webp|png|jpg)$/', $name, $m)) return null;
    $bytes = @file_get_contents(hero_perk_dir() . '/' . $name);
    if ($bytes === false) return null;
    return [['webp' => 'image/webp', 'png' => 'image/png', 'jpg' => 'image/jpeg'][$m[1]], $bytes];
}

/** Для списка карт в админке: card_id => бонус со счётчиками (просроченный тоже виден). */
function hero_perks_admin(PDO $pdo): array
{
    $out = [];
    $rows = $pdo->query(
        "SELECT p.*, COUNT(g.user_id) AS got, COUNT(g.opened_at) AS opened, COUNT(u.id) AS holding
         FROM hero_perks p
         LEFT JOIN hero_perk_grants g ON g.perk_id=p.id
         LEFT JOIN user_hero_cards u ON u.user_id=g.user_id AND u.card_id=p.card_id
         WHERE p.is_active=1 GROUP BY p.id"
    )->fetchAll();
    foreach ($rows as $p) {
        $until = $p['valid_until'] !== null ? strtotime((string)$p['valid_until']) : 0;
        $out[(int)$p['card_id']] = [
            'id' => (int)$p['id'], 'title' => (string)$p['title'], 'shop' => (string)$p['shop'],
            'description' => (string)$p['description'], 'code' => (string)$p['code_text'], 'has_image' => $p['image'] !== '',
            'valid_until' => $until ? date('Y-m-d', $until) : '', 'expired' => $until > 0 && $until <= time(),
            'got' => (int)$p['got'], 'opened' => (int)$p['opened'], 'holding' => (int)$p['holding'],
        ];
    }
    return $out;
}

/**
 * Сохранить бонус карты. mode: «edit» — поправить текущий (игроки ничего не
 * теряют), «new» — положить первый или заменить прежний новым.
 */
function hero_perk_save(PDO $pdo, array $in): string
{
    $cardId = (int)($in['card_id'] ?? 0);
    $line = static fn(string $key, int $max): string => mb_substr(trim((string)preg_replace('/[\p{Cc}\p{Cf}]+/u', ' ', (string)($in[$key] ?? ''))), 0, $max);
    $title = $line('title', 60);
    $shop = $line('shop', 60);
    $code = $line('code', 64);
    $description = mb_substr(trim((string)preg_replace('/[^\P{C}\n]+/u', '', (string)($in['description'] ?? ''))), 0, 300);
    if (mb_strlen($title) < 2) throw new RuntimeException('Напишите, что даёт бонус: например, «Скидка 15%».');
    $until = null;
    $date = trim((string)($in['valid_until'] ?? ''));
    if ($date !== '') {
        $d = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
        if (!$d || $d->format('Y-m-d') !== $date) throw new RuntimeException('Проверьте дату окончания.');
        $until = $date . ' 23:59:59';
        if (strtotime($until) <= time()) throw new RuntimeException('Дата окончания уже прошла.');
    }
    $new = ($in['mode'] ?? '') === 'new';
    $image = trim((string)($in['image'] ?? '')) !== '' ? hero_perk_store_image((string)$in['image']) : '';
    $drop = '';
    $notify = [];
    $perkId = 0;
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT id,name FROM hero_cards WHERE id=? FOR UPDATE');
        $stmt->execute([$cardId]);
        $card = $stmt->fetch();
        if (!$card) throw new RuntimeException('Карта не найдена.');
        $stmt = $pdo->prepare('SELECT * FROM hero_perks WHERE card_id=? AND is_active=1 ORDER BY id DESC LIMIT 1 FOR UPDATE');
        $stmt->execute([$cardId]);
        $old = $stmt->fetch() ?: null;
        if (!$new && !$old) throw new RuntimeException('Бонуса на карте уже нет. Обновите страницу.');
        if (!$new) {
            // Правка поверх чужой замены испортила бы новый бонус
            if ((int)($in['perk_id'] ?? 0) !== (int)$old['id']) throw new RuntimeException('Бонус уже заменили в другом окне. Обновите страницу.');
            $keep = $image !== '' ? $image : (!empty($in['remove_image']) ? '' : (string)$old['image']);
            if ($keep === '' && $code === '') throw new RuntimeException('Добавьте картинку с кодом или сам код.');
            $pdo->prepare('UPDATE hero_perks SET title=?,shop=?,description=?,code_text=?,image=?,valid_until=? WHERE id=?')
                ->execute([$title, $shop, $description, $code, $keep, $until, (int)$old['id']]);
            if ($keep !== (string)$old['image']) $drop = (string)$old['image'];
            $message = 'Бонус на карте «' . $card['name'] . '» обновлён. У игроков он остался.';
        } else {
            if ($image === '' && $code === '') throw new RuntimeException('Добавьте картинку с кодом или сам код.');
            if ($old) {
                $pdo->prepare("UPDATE hero_perks SET is_active=0,replaced_at=NOW(),image='',code_text='' WHERE card_id=? AND is_active=1")->execute([$cardId]);
                $drop = (string)$old['image'];
            }
            $pdo->prepare('INSERT INTO hero_perks (card_id,title,shop,description,code_text,image,valid_until) VALUES (?,?,?,?,?,?,?)')
                ->execute([$cardId, $title, $shop, $description, $code, $image, $until]);
            // Владельцы, которые ещё не получали бонус с этой карты, узнают о нём сразу
            $perkId = (int)$pdo->lastInsertId();
            $owners = $pdo->prepare('SELECT u.user_id FROM user_hero_cards u LEFT JOIN hero_perk_grants g ON g.user_id=u.user_id AND g.card_id=u.card_id WHERE u.card_id=? AND g.user_id IS NULL');
            $owners->execute([$cardId]);
            $notify = array_map('intval', $owners->fetchAll(PDO::FETCH_COLUMN));
            $message = $old
                ? 'Бонус на карте «' . $card['name'] . '» заменён. У тех, кто получал прежний, карта теперь без бонуса.'
                : 'Бонус положен на карту «' . $card['name'] . '».';
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        if ($image !== '') hero_perk_delete_image($image);
        throw $e;
    }
    if ($drop !== '') hero_perk_delete_image($drop);
    foreach ($notify as $uid) create_notification($pdo, $uid, 'hero_perk', 'Бонус на карте «' . $card['name'] . '»', $title . ($shop !== '' ? ' · ' . $shop : '') . '. Код — на обороте карты в коллекции.', '/collection.php?card=' . $cardId, 'hero_perk:' . $perkId . ':' . $uid);
    return $message;
}

/** Снять бонус с карты: он пропадёт у всех. */
function hero_perk_remove(PDO $pdo, int $cardId): string
{
    $stmt = $pdo->prepare('SELECT image FROM hero_perks WHERE card_id=? AND is_active=1');
    $stmt->execute([$cardId]);
    $images = $stmt->fetchAll(PDO::FETCH_COLUMN);
    if (!$images) throw new RuntimeException('На этой карте нет бонуса.');
    $pdo->prepare("UPDATE hero_perks SET is_active=0,replaced_at=NOW(),image='',code_text='' WHERE card_id=? AND is_active=1")->execute([$cardId]);
    foreach ($images as $image) hero_perk_delete_image((string)$image);
    return 'Бонус снят с карты.';
}
