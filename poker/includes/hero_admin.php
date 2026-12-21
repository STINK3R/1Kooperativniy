<?php
declare(strict_types=1);

/**
 * Админка карточек героев: баланс, справочник карт, арт и выдача карт.
 * Вызывается из админки Кооператива через внутренний мост и из старой
 * PHP-админки. Ошибки, которые надо показать админу, — RuntimeException.
 */

/** Игрок по нику или ID. */
function hadmin_find_user(PDO $pdo, string $query): ?array
{
    $query = trim($query);
    if ($query === '') return null;
    if (ctype_digit($query)) {
        $stmt = $pdo->prepare('SELECT * FROM users WHERE id=? AND is_bot=0 LIMIT 1');
        $stmt->execute([(int)$query]);
        $row = $stmt->fetch();
        if ($row) return $row;
    }
    $stmt = $pdo->prepare('SELECT * FROM users WHERE username=? AND is_bot=0 LIMIT 1');
    $stmt->execute([ltrim($query, '@')]);
    return $stmt->fetch() ?: null;
}

/** Всё для экрана админки: сводка, баланс, фракции, карты. */
function hadmin_overview(PDO $pdo): array
{
    hero_sync_catalog($pdo);
    $owners = [];
    foreach ($pdo->query('SELECT card_id, COUNT(*) c FROM user_hero_cards GROUP BY card_id') as $row) {
        $owners[(int)$row['card_id']] = (int)$row['c'];
    }
    $catalog = classic_category_catalog();
    $factions = [];
    foreach (hero_factions() as $key => $f) {
        $factions[] = [
            'key' => $key, 'name' => $f['name'], 'icon' => $f['icon'], 'colors' => [$f['a'], $f['b']],
            'combo' => $f['combo'] !== null ? ($catalog[$f['combo']]['name'] ?? $f['combo']) : 'любая на выбор',
        ];
    }
    $perks = hero_perks_admin($pdo);
    $cards = [];
    foreach ($pdo->query('SELECT * FROM hero_cards ORDER BY sort_order, id')->fetchAll() as $c) {
        $cards[] = [
            'id' => (int)$c['id'], 'code' => (string)$c['code'], 'faction' => (string)$c['faction'],
            'name' => (string)$c['name'], 'description' => (string)$c['description'], 'icon' => (string)$c['icon'],
            'rarity' => (string)$c['rarity'], 'sort_order' => (int)$c['sort_order'], 'is_active' => (int)$c['is_active'] === 1,
            'owners' => $owners[(int)$c['id']] ?? 0, 'art' => hero_card_art_url((string)$c['code']),
            'perk' => $perks[(int)$c['id']] ?? null,
        ];
    }
    $settings = [];
    foreach (array_keys(hero_balance_limits()) as $key) $settings[$key] = hero_setting($key);
    $rarities = [];
    foreach (hero_rarity_meta() as $key => $m) $rarities[] = ['key' => $key, 'name' => $m['name']];
    return [
        'stats' => hero_admin_stats($pdo),
        'settings' => $settings,
        'limits' => hero_balance_limits(),
        'rarities' => $rarities,
        'factions' => $factions,
        'cards' => $cards,
    ];
}

/** Карты, пак и журнал одного игрока. */
function hadmin_player(PDO $pdo, string $query): array
{
    $user = hadmin_find_user($pdo, $query);
    if (!$user) throw new RuntimeException('Игрок не найден. Укажите ник или ID.');
    $uid = (int)$user['id'];
    $owned = [];
    foreach (hero_user_cards($pdo, $uid) as $cardId => $row) {
        $owned[] = ['card_id' => (int)$cardId, 'staked_room_id' => $row['staked_room_id'] !== null ? (int)$row['staked_room_id'] : null];
    }
    $stmt = $pdo->prepare("SELECT * FROM hero_packs WHERE user_id=? AND source='weekly' ORDER BY id DESC LIMIT 1");
    $stmt->execute([$uid]);
    $pack = $stmt->fetch() ?: null;
    $packInfo = ['state' => 'none', 'text' => 'Недельный пак ещё не выдавался.'];
    if ($pack && $pack['opened_at'] === null) {
        $packInfo = ['state' => 'waiting', 'text' => 'Недельный пак лежит неоткрытый с ' . date('d.m H:i', strtotime((string)$pack['issued_at'])) . '.'];
    } elseif ($pack) {
        $next = strtotime((string)$pack['issued_at']) + hero_pack_interval_days() * 86400;
        $packInfo = ['state' => 'opened', 'text' => 'Недельный открыт ' . date('d.m H:i', strtotime((string)$pack['opened_at'])) . ', следующий ' . date('d.m H:i', $next) . '.'];
    }
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM hero_packs WHERE user_id=? AND source<>'weekly' AND opened_at IS NULL");
    $stmt->execute([$uid]);
    $bonus = (int)$stmt->fetchColumn();
    if ($bonus > 0) {
        $packInfo['state'] = 'waiting';
        $packInfo['text'] .= ' Бонусных неоткрытых: ' . $bonus . '.';
    }
    $stmt = $pdo->prepare(
        'SELECT l.action, l.created_at, l.room_id, hc.name AS card_name, u.username AS other_name
         FROM hero_card_log l LEFT JOIN hero_cards hc ON hc.id = l.card_id LEFT JOIN users u ON u.id = l.other_user_id
         WHERE l.user_id = ? ORDER BY l.id DESC LIMIT 40'
    );
    $stmt->execute([$uid]);
    $log = array_map(static fn(array $r): array => [
        'action' => hero_log_action_name((string)$r['action']),
        'card' => (string)($r['card_name'] ?? ''),
        'other' => (string)($r['other_name'] ?? ''),
        'room_id' => $r['room_id'] !== null ? (int)$r['room_id'] : null,
        'at' => date('d.m H:i', strtotime((string)$r['created_at'])),
    ], $stmt->fetchAll());
    return [
        'user' => ['id' => $uid, 'username' => (string)$user['username'], 'collector' => !empty($user['hero_collector_at']), 'banned' => (int)$user['is_banned'] === 1],
        'owned' => $owned,
        'pack' => $packInfo,
        'log' => $log,
    ];
}

/** Сохранить баланс. Неизвестные ключи пропускаются, значения зажимаются в пределы. */
function hadmin_save_settings(PDO $pdo, array $in): void
{
    $values = [];
    foreach (hero_balance_limits() as $key => [$min, $max]) {
        if (!array_key_exists($key, $in)) continue;
        $values[$key] = max($min, min($max, (int)$in[$key]));
    }
    $weights = 0;
    foreach (['common', 'rare', 'epic', 'legendary'] as $r) $weights += (int)($values['hero_weight_' . $r] ?? hero_setting('hero_weight_' . $r));
    if ($weights <= 0) throw new RuntimeException('Сумма шансов выпадения должна быть больше нуля.');
    $stmt = $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
    foreach ($values as $key => $value) $stmt->execute([$key, (string)$value]);
}

/** Создать или изменить карту. Возвращает текст для админа. */
function hadmin_save_card(PDO $pdo, array $in): string
{
    $cardId = (int)($in['card_id'] ?? 0);
    $factions = hero_factions();
    $name = mb_substr(trim((string)($in['name'] ?? '')), 0, 60);
    $description = mb_substr(trim((string)($in['description'] ?? '')), 0, 180);
    $icon = mb_substr(trim((string)($in['icon'] ?? '')), 0, 4);
    $rarity = (string)($in['rarity'] ?? 'common');
    if (!isset(hero_rarity_meta()[$rarity])) throw new RuntimeException('Неизвестная редкость.');
    $sort = max(0, min(100000, (int)($in['sort_order'] ?? 0)));
    $active = !empty($in['is_active']) ? 1 : 0;
    if (mb_strlen($name) < 2) throw new RuntimeException('Укажите имя героя.');
    $card = null;
    if ($cardId > 0) {
        $stmt = $pdo->prepare('SELECT * FROM hero_cards WHERE id=? FOR UPDATE');
        $stmt->execute([$cardId]);
        $card = $stmt->fetch();
        if (!$card) throw new RuntimeException('Карта не найдена.');
        $faction = (string)$card['faction'];
    } else {
        $code = strtolower(trim((string)($in['code'] ?? '')));
        if (!preg_match('/^[a-z0-9_]{2,48}$/', $code)) throw new RuntimeException('Код карты: 2–48 символов, латиница, цифры и «_».');
        $faction = (string)($in['faction'] ?? '');
        if (!isset($factions[$faction])) throw new RuntimeException('Выберите фракцию.');
        $exists = $pdo->prepare('SELECT 1 FROM hero_cards WHERE code=?');
        $exists->execute([$code]);
        if ($exists->fetchColumn()) throw new RuntimeException('Карта с таким кодом уже есть.');
    }
    // Легендарные живут только во фракции легенд: у них нет своей комбинации, игрок выбирает её перед партией
    if (($faction === 'legend') !== ($rarity === 'legendary')) {
        throw new RuntimeException($faction === 'legend' ? 'Во фракции легенд карты только легендарные.' : 'Легендарной может быть только карта фракции легенд.');
    }
    if ($icon === '') $icon = (string)$factions[$faction]['icon'];
    if ($card) {
        if (!$active && (int)$card['is_active'] === 1 && hero_card_active_stakes($pdo, $cardId) > 0) {
            throw new RuntimeException('Карта стоит на столе в идущей партии. Выключить её можно после окончания.');
        }
        $pdo->prepare('UPDATE hero_cards SET name=?,description=?,icon=?,rarity=?,sort_order=?,is_active=? WHERE id=?')
            ->execute([$name, $description, $icon, $rarity, $sort, $active, $cardId]);
        return 'Карта «' . $name . '» сохранена.';
    }
    $pdo->prepare('INSERT INTO hero_cards (code,faction,combo_key,name,rarity,icon,description,sort_order,is_active) VALUES (?,?,?,?,?,?,?,?,?)')
        ->execute([$code, $faction, $factions[$faction]['combo'], $name, $rarity, $icon, $description, $sort ?: 9000, $active]);
    return 'Карта «' . $name . '» добавлена. Игроки с полной коллекцией сохраняют титул.';
}

function hadmin_card_row(PDO $pdo, int $cardId): array
{
    $stmt = $pdo->prepare('SELECT id, code, name FROM hero_cards WHERE id=?');
    $stmt->execute([$cardId]);
    $card = $stmt->fetch();
    if (!$card) throw new RuntimeException('Карта не найдена.');
    return $card;
}

/** Действия админки карточек. Возвращает ['message' => …]. */
function hadmin_action(PDO $pdo, string $action, array $in): array
{
    switch ($action) {
        case 'settings_save':
            $pdo->beginTransaction();
            try { hadmin_save_settings($pdo, $in); $pdo->commit(); } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); throw $e; }
            return ['message' => 'Баланс сохранён. Новые значения действуют на новые паки и ставки.'];
        case 'card_save':
            $pdo->beginTransaction();
            try { $msg = hadmin_save_card($pdo, $in); $pdo->commit(); } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); throw $e; }
            return ['message' => $msg];
        case 'art_upload': {
            $card = hadmin_card_row($pdo, (int)($in['card_id'] ?? 0));
            $data = (string)($in['image'] ?? '');
            if (preg_match('~^data:[a-z/+.-]+;base64,~i', $data)) $data = substr($data, strpos($data, ',') + 1);
            $bytes = base64_decode($data, true);
            if ($bytes === false) throw new RuntimeException('Файл повреждён. Выберите картинку ещё раз.');
            hero_card_store_art_bytes((string)$card['code'], $bytes);
            return ['message' => 'Арт для «' . $card['name'] . '» загружен.', 'art' => hero_card_art_url((string)$card['code'])];
        }
        case 'art_delete': {
            $card = hadmin_card_row($pdo, (int)($in['card_id'] ?? 0));
            $gone = hero_card_delete_art((string)$card['code']);
            return ['message' => $gone
                ? 'Арт «' . $card['name'] . '» удалён, на карте снова значок.'
                : 'Загруженный арт удалён. Остался арт, который пришёл вместе с игрой: его можно только заменить.'];
        }
        case 'perk_save':
            return ['message' => hero_perk_save($pdo, $in)];
        case 'perk_remove':
            return ['message' => hero_perk_remove($pdo, (int)($in['card_id'] ?? 0))];
        case 'perk_image': {
            // Картинка с кодом закрыта для всех, кроме владельцев карты: админу она отдаётся здесь
            $stmt = $pdo->prepare('SELECT image FROM hero_perks WHERE card_id=? AND is_active=1 ORDER BY id DESC LIMIT 1');
            $stmt->execute([(int)($in['card_id'] ?? 0)]);
            $file = hero_perk_image((string)$stmt->fetchColumn());
            if (!$file) throw new RuntimeException('Картинки нет.');
            return ['message' => '', 'image' => 'data:' . $file[0] . ';base64,' . base64_encode($file[1])];
        }
        case 'give_pack':
        case 'give_card':
        case 'take_card': {
            $user = hadmin_find_user($pdo, (string)($in['user'] ?? ''));
            if (!$user) throw new RuntimeException('Игрок не найден. Укажите ник или ID.');
            $uid = (int)$user['id'];
            if ($action === 'give_pack') {
                hero_admin_give_pack($pdo, $uid);
                return ['message' => 'Пак выдан игроку ' . $user['username'] . '.'];
            }
            $cardId = (int)($in['card_id'] ?? 0);
            if ($action === 'give_card') {
                hero_admin_give_card($pdo, $uid, $cardId);
                return ['message' => 'Карта выдана игроку ' . $user['username'] . '.'];
            }
            hero_admin_take_card($pdo, $uid, $cardId);
            return ['message' => 'Карта забрана у игрока ' . $user['username'] . '.'];
        }
    }
    throw new RuntimeException('Неизвестное действие.');
}
