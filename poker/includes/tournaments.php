<?php
declare(strict_types=1);

/**
 * Турниры: запись → отметка → сетка на выбывание → матчи 1 на 1 за закрытыми
 * столами → места и призы. Полное описание — docs/TOURNAMENTS.md.
 *
 * Порядок блокировок везде один и тот же, чтобы два запроса не ждали друг друга
 * по кругу: сначала строка стола (game_rooms), затем матч, затем турнир, затем
 * кошельки игроков. Функции без собственной транзакции ожидают, что вызывающий
 * её уже открыл.
 */

const TOURNAMENT_START_COUNTDOWN = 10;   // с, отсчёт перед стартом, когда оба за столом
const TOURNAMENT_AFK_LIMIT = 3;          // автоходов подряд — тех. поражение
const TOURNAMENT_TIEBREAK_LIMIT = 3;     // перебоев подряд, дальше — по покерной части и посеву
const TOURNAMENT_SITGO_COUNTDOWN = 60;   // с, от заполнения быстрого турнира до старта
const TOURNAMENT_SITGO_IDLE = 120;       // с без активности — запись в быстрый турнир снимается
const TOURNAMENT_STUCK_MINUTES = 40;     // матч без движения — «требует внимания»
const TOURNAMENT_NEXT_GAME_READY = 90;   // с на сбор между играми серии до 2 побед

/* ───────────── Подписи ───────────── */

function tournament_status_label(string $status): string
{
    return [
        'draft' => 'Черновик', 'announced' => 'Анонс', 'registration' => 'Регистрация',
        'checkin' => 'Отметка', 'running' => 'Идёт', 'finished' => 'Завершён', 'cancelled' => 'Отменён',
    ][$status] ?? $status;
}

function tournament_format_label(string $format): string
{
    return $format === 'sitgo' ? 'Быстрый турнир' : 'Кубок';
}

/** Название раунда сетки: «Финал», «Полуфинал», «1/4 финала»… */
function tournament_round_name(int $round, int $rounds): string
{
    $left = $rounds - $round;
    if ($left <= 0) return 'Финал';
    if ($left === 1) return 'Полуфинал';
    return '1/' . (2 ** $left) . ' финала';
}

/** Короткое название для переключателя раундов на телефоне. */
function tournament_round_short(int $round, int $rounds): string
{
    $left = $rounds - $round;
    if ($left <= 0) return 'Финал';
    return '1/' . (2 ** $left);
}

/** Место хранится началом диапазона: 3 → «3–4», 5 → «5–8». */
function tournament_place_label(?int $place): string
{
    if (!$place) return '';
    if ($place <= 2) return $place . ' место';
    $to = ($place - 1) * 2;
    return $place . '–' . $to . ' место';
}

function tournament_reason_label(string $reason): string
{
    return [
        'normal' => '', 'bye' => 'проход', 'walkover' => 'без соперника', 'no_show' => 'неявка',
        'no_show_both' => 'неявка обоих', 'surrender' => 'сдался', 'afk' => 'пропуски ходов',
        'judge' => 'решение судьи', 'disqualified' => 'дисквалификация', 'void' => 'нет игроков',
        'cancelled' => 'турнир отменён',
    ][$reason] ?? $reason;
}

/* ───────────── Сетка ───────────── */

function tournament_bracket_size(int $players): int
{
    $size = 2;
    while ($size < $players) $size *= 2;
    return $size;
}

function tournament_bracket_rounds(int $size): int
{
    return max(1, (int)round(log($size, 2)));
}

/**
 * Стандартная расстановка посева: №1 и №2 встречаются только в финале,
 * №1–4 — только в полуфинале. Для 8: 1,8,4,5,2,7,3,6.
 */
function tournament_seed_order(int $size): array
{
    $order = [1, 2];
    while (count($order) < $size) {
        $next = [];
        $sum = count($order) * 2 + 1;
        foreach ($order as $seed) { $next[] = $seed; $next[] = $sum - $seed; }
        $order = $next;
    }
    return $order;
}

/** Место проигравшего в раунде $round сетки из $rounds раундов. */
function tournament_loser_place(int $round, int $rounds): int
{
    return 2 ** ($rounds - $round) + 1;
}

/* ───────────── Призы ───────────── */

/** Доли по местам (ключ — начало диапазона мест, значение — % на одного игрока). */
function tournament_default_scheme(int $players): array
{
    if ($players <= 3) return ['1' => 100];
    if ($players <= 5) return ['1' => 70, '2' => 30];
    if ($players <= 11) return ['1' => 50, '2' => 30, '3' => 10];
    if ($players <= 23) return ['1' => 40, '2' => 25, '3' => 12.5, '5' => 2.5];
    return ['1' => 35, '2' => 20, '3' => 10, '5' => 6.25];
}

/** Сколько игроков в группе мест: 1 → 1, 2 → 1, 3 → 2, 5 → 4, 9 → 8. */
function tournament_place_group_size(int $place): int
{
    return $place <= 2 ? 1 : $place - 1;
}

/** Своя схема из админки (JSON {"1":50,"2":30,"3":10}) или стандартная по числу участников. */
function tournament_scheme(array $t, int $players): array
{
    $raw = trim((string)($t['prize_scheme'] ?? ''));
    if ($raw !== '') {
        $scheme = json_decode($raw, true);
        if (is_array($scheme) && $scheme) {
            $clean = [];
            foreach ($scheme as $place => $pct) {
                $place = (int)$place;
                if (in_array($place, [1, 2, 3, 5, 9], true) && (float)$pct > 0) $clean[(string)$place] = (float)$pct;
            }
            if ($clean) return $clean;
        }
    }
    return tournament_default_scheme($players);
}

/** Проверка своей схемы: сумма долей с учётом числа мест в группе = 100%. */
function tournament_scheme_total(array $scheme): float
{
    $total = 0.0;
    foreach ($scheme as $place => $pct) $total += (float)$pct * tournament_place_group_size((int)$place);
    return round($total, 2);
}

/* ───────────── Особые призы: вещи и паки карт ─────────────
 * У турнира может быть список призов по местам, кроме монет:
 *  - item  — вещь (название + картинка), доставка по Москве или по России и Беларуси;
 *  - packs — N паков карт героев, приходят в коллекцию сразу.
 * Хранится JSON в tournaments.special_prizes: [{"place":1,"kind":"item","title":"…","image":"…","packs":0}].
 * Место 3 — каждому из 3–4 мест, 5 — каждому из 5–8, 9 — каждому из 9–16.
 */

const TOURNAMENT_PRIZE_PLACES = [1, 2, 3, 5, 9];

function tournament_region_label(string $region): string
{
    return ['moscow' => 'Москва', 'rubel' => 'Россия и Беларусь'][$region] ?? '';
}

/** «приз вручается в Москве» / «доставка по России и Беларуси» */
function tournament_region_phrase(string $region): string
{
    return ['moscow' => 'вручение в Москве', 'rubel' => 'доставка по России и Беларуси'][$region] ?? '';
}

/** Срок действия приза по умолчанию: вещь — забрать, паки — открыть. */
const TOURNAMENT_PRIZE_DAYS = ['item' => 14, 'packs' => 30];

function tournament_days_word(int $n): string
{
    $n = abs($n) % 100;
    $n1 = $n % 10;
    if ($n > 10 && $n < 20) return 'дней';
    if ($n1 === 1) return 'день';
    if ($n1 >= 2 && $n1 <= 4) return 'дня';
    return 'дней';
}

/** «14 дней» */
function tournament_days_label(int $days): string
{
    return $days . ' ' . tournament_days_word($days);
}

/** «забрать в течение 14 дней» / «открыть в течение 30 дней» — для анонса до турнира. */
function tournament_special_validity(array $r): string
{
    $n = (int)($r['days'] ?? TOURNAMENT_PRIZE_DAYS[$r['kind']] ?? 14);
    // «в течение» — родительный падеж: 1 дня, 21 дня, 3 дней, 14 дней
    $days = $n . ' ' . ($n % 10 === 1 && $n % 100 !== 11 ? 'дня' : 'дней');
    return $r['kind'] === 'item' ? 'забрать в течение ' . $days . ' после турнира' : 'открыть в течение ' . $days;
}

/** «5 января, 19:00» по Москве. */
function tournament_date_label($when): string
{
    $ts = is_int($when) ? $when : strtotime((string)$when);
    if (!$ts) return '';
    $months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    // Неразрывные пробелы: «22 декабря» и «3 дня» не разъезжаются по строкам
    $label = (int)date('j', $ts) . "\u{00A0}" . $months[(int)date('n', $ts) - 1];
    if (date('Y', $ts) !== date('Y')) $label .= ' ' . date('Y', $ts);
    return $label . ', ' . date('H:i', $ts);
}

/** «осталось 3 дня» / «осталось 5 ч» / «меньше часа» до даты. */
function tournament_left_label($when): string
{
    $left = (is_int($when) ? $when : strtotime((string)$when)) - time();
    if ($left <= 0) return 'срок истёк';
    if ($left < 3600) return 'меньше часа';
    if ($left < 86400) return 'осталось ' . (int)floor($left / 3600) . "\u{00A0}ч";
    $days = (int)floor($left / 86400);
    return ($days % 10 === 1 && $days % 100 !== 11 ? 'остался ' : 'осталось ') . str_replace(' ', "\u{00A0}", tournament_days_label($days));
}

function tournament_prize_dir(): string
{
    return dirname(__DIR__) . '/storage/prizes';
}

function tournament_prize_image_valid(string $name): bool
{
    return (bool)preg_match('/^[a-f0-9]{20}\.(webp|png|jpg)$/', $name);
}

function tournament_prize_image_url(?string $name): ?string
{
    $name = (string)$name;
    if (!tournament_prize_image_valid($name)) return null;
    $path = tournament_prize_dir() . '/' . $name;
    if (!is_file($path)) return null;
    return app_url('/prize_art.php?f=' . $name);
}

/** Сохранить картинку приза (байты из админки). Возвращает имя файла. */
function tournament_prize_store_image(string $bytes): string
{
    if (strlen($bytes) > 3 * 1024 * 1024) throw new RuntimeException('Картинка больше 3 МБ.');
    $info = @getimagesizefromstring($bytes);
    $ext = match ($info['mime'] ?? '') { 'image/webp' => 'webp', 'image/png' => 'png', 'image/jpeg' => 'jpg', default => '' };
    if ($ext === '') throw new RuntimeException('Нужна картинка WEBP, PNG или JPG.');
    if ((int)$info[0] < 160 || (int)$info[1] < 160) throw new RuntimeException('Картинка слишком маленькая: нужно хотя бы 160×160.');
    $dir = storage_dir('prizes');
    $name = bin2hex(random_bytes(10)) . '.' . $ext;
    $tmp = $dir . '/' . $name . '.part';
    if (@file_put_contents($tmp, $bytes) !== strlen($bytes) || !@rename($tmp, $dir . '/' . $name)) {
        @unlink($tmp);
        throw new RuntimeException('Не удалось сохранить картинку.');
    }
    return $name;
}

/** Призы турнира (или шаблона) из JSON — только корректные строки. */
function tournament_special_prizes(array $t): array
{
    $rows = json_decode((string)($t['special_prizes'] ?? ''), true);
    if (!is_array($rows)) return [];
    $out = [];
    foreach ($rows as $r) {
        if (!is_array($r)) continue;
        $place = (int)($r['place'] ?? 0);
        $kind = (string)($r['kind'] ?? '');
        if (!in_array($place, TOURNAMENT_PRIZE_PLACES, true) || !in_array($kind, ['item', 'packs'], true)) continue;
        $title = mb_substr(trim((string)($r['title'] ?? '')), 0, 120);
        $image = (string)($r['image'] ?? '');
        $packs = max(0, min(10, (int)($r['packs'] ?? 0)));
        if ($kind === 'item' && $title === '') continue;
        if ($kind === 'packs' && $packs < 1) continue;
        $days = (int)($r['days'] ?? 0);
        $days = $days >= 1 ? min(365, $days) : TOURNAMENT_PRIZE_DAYS[$kind];
        $out[] = ['place' => $place, 'kind' => $kind, 'title' => $kind === 'item' ? $title : '', 'image' => tournament_prize_image_valid($image) ? $image : null, 'packs' => $kind === 'packs' ? $packs : 0, 'days' => $days];
    }
    usort($out, static fn(array $a, array $b): int => [$a['place'], $a['kind'] === 'item' ? 0 : 1] <=> [$b['place'], $b['kind'] === 'item' ? 0 : 1]);
    return $out;
}

/**
 * Проверка призов из админки. Возвращает [json|null, region].
 * Вещь требует регион вручения; паки — включённые карты героев.
 */
function tournament_special_validate($value, string $region): array
{
    if (is_string($value)) $value = json_decode($value, true);
    $rows = is_array($value) ? $value : [];
    if (count($rows) > 8) throw new RuntimeException('Не больше 8 особых призов.');
    $clean = [];
    $seen = [];
    foreach ($rows as $i => $r) {
        if (!is_array($r)) continue;
        $n = $i + 1;
        $place = (int)($r['place'] ?? 0);
        $kind = (string)($r['kind'] ?? '');
        if (!in_array($place, TOURNAMENT_PRIZE_PLACES, true)) throw new RuntimeException("Приз $n: выберите место.");
        if (!in_array($kind, ['item', 'packs'], true)) throw new RuntimeException("Приз $n: выберите тип — вещь или паки.");
        if (isset($seen[$place . $kind])) throw new RuntimeException('Для ' . tournament_place_label($place) . ' уже есть такой приз.');
        $seen[$place . $kind] = true;
        $days = (int)($r['days'] ?? 0);
        if ($days < 1 || $days > 365) throw new RuntimeException("Приз $n: срок действия — от 1 до 365 дней.");
        if ($kind === 'item') {
            $title = mb_substr(trim((string)($r['title'] ?? '')), 0, 120);
            if (mb_strlen($title) < 2) throw new RuntimeException("Приз $n: укажите название вещи.");
            $image = (string)($r['image'] ?? '');
            if ($image !== '' && (!tournament_prize_image_valid($image) || !is_file(tournament_prize_dir() . '/' . $image))) throw new RuntimeException("Приз $n: картинка не найдена, загрузите её заново.");
            $clean[] = ['place' => $place, 'kind' => 'item', 'title' => $title, 'image' => $image !== '' ? $image : null, 'packs' => 0, 'days' => $days];
        } else {
            $packs = (int)($r['packs'] ?? 0);
            if ($packs < 1 || $packs > 10) throw new RuntimeException("Приз $n: паков — от 1 до 10.");
            if (!hero_cards_enabled()) throw new RuntimeException('Карты героев выключены — паки в призах недоступны.');
            $clean[] = ['place' => $place, 'kind' => 'packs', 'title' => '', 'image' => null, 'packs' => $packs, 'days' => $days];
        }
    }
    $hasItem = (bool)array_filter($clean, static fn(array $r): bool => $r['kind'] === 'item');
    if ($hasItem && !in_array($region, ['moscow', 'rubel'], true)) throw new RuntimeException('Для приза-вещи укажите, где его вручают: Москва или Россия и Беларусь.');
    return [$clean ? json_encode($clean, JSON_UNESCAPED_UNICODE) : null, $hasItem ? $region : ''];
}

function tournament_special_label(array $row): string
{
    return $row['kind'] === 'item' ? (string)$row['title'] : $row['packs'] . ' ' . hero_packs_word((int)$row['packs']) . ' карт героев';
}

/** Особые призы для группы мест (для 3–4 места — каждому). */
function tournament_special_for_place(array $t, int $place): array
{
    return array_values(array_filter(tournament_special_prizes($t), static fn(array $r): bool => $r['place'] === $place));
}

/** Есть ли в турнире вещь — тогда нужна запись с подтверждением региона. */
function tournament_has_item_prize(array $t): bool
{
    foreach (tournament_special_prizes($t) as $r) if ($r['kind'] === 'item') return true;
    return false;
}

/**
 * Выдать особые призы за место. Паки — сразу в коллекцию, вещь — заявка на доставку.
 * Вызывается внутри транзакции турнира. Возвращает подписи призов для уведомлений.
 */
function tournament_award_special(PDO $pdo, array $t, int $userId, int $place, array &$box = []): array
{
    $labels = [];
    $packs = 0;
    $items = [];
    foreach (tournament_special_for_place($t, $place) as $r) {
        if ($r['kind'] === 'packs') {
            $one = (int)$r['packs'] === 1;
            $until = time() + (int)$r['days'] * 86400;
            $given = hero_grant_bonus_packs($pdo, $userId, (int)$r['packs'], 'prize', 't' . (int)$t['id'],
                $one ? 'Призовой пак' : 'Призовые паки', '«' . $t['title'] . '»: ' . tournament_place_label($place) . ' — ' . $r['packs'] . ' ' . hero_packs_word((int)$r['packs']) . ' карт героев. Откройте ' . ($one ? 'его' : 'их') . ' в коллекции до ' . tournament_date_label($until) . ' — потом ' . ($one ? 'он сгорит' : 'они сгорят') . '.',
                date('Y-m-d H:i:s', $until));
            $packs += $given;
            $box[] = ['type' => 'packs', 'amount' => $given, 'until' => 'Открыть до ' . tournament_date_label($until)];
            $labels[] = tournament_special_label($r);
            tournament_log($pdo, (int)$t['id'], 'prize', ['user_id' => $userId, 'details' => tournament_place_label($place) . ': ' . tournament_special_label($r)]);
        } else {
            $exists = $pdo->prepare('SELECT id FROM tournament_prize_claims WHERE tournament_id=? AND user_id=? AND place=? AND prize_title=? LIMIT 1');
            $exists->execute([(int)$t['id'], $userId, $place, $r['title']]);
            if (!$exists->fetchColumn()) {
                $until = time() + (int)$r['days'] * 86400;
                $pdo->prepare('INSERT INTO tournament_prize_claims (tournament_id,user_id,place,prize_title,prize_image,region,expires_at) VALUES (?,?,?,?,?,?,?)')
                    ->execute([(int)$t['id'], $userId, $place, $r['title'], $r['image'], (string)($t['prize_region'] ?: 'rubel'), date('Y-m-d H:i:s', $until)]);
                tournament_notify($pdo, $userId, 'tournament_prize', 'Вы выиграли «' . $r['title'] . '»',
                    ((string)$t['prize_region'] === 'moscow' ? 'Приз вручается в Москве. Укажите, как с вами связаться и куда привезти' : 'Доставим по России и Беларуси. Укажите адрес или пункт выдачи')
                    . ' до ' . tournament_date_label($until) . ' — потом приз сгорит.',
                    $t, 'item' . $place . '_' . substr(md5($r['title']), 0, 6));
            }
            $box[] = ['type' => 'thing', 'title' => $r['title'], 'image' => $r['image'], 'until' => 'Укажите адрес до ' . tournament_date_label(time() + (int)$r['days'] * 86400)];
            $items[] = $r['title'];
            $labels[] = '«' . $r['title'] . '»';
            tournament_log($pdo, (int)$t['id'], 'prize', ['user_id' => $userId, 'details' => tournament_place_label($place) . ': ' . $r['title']]);
        }
    }
    if ($packs > 0 || $items) {
        $pdo->prepare('UPDATE tournament_entries SET prize_packs=prize_packs+?,prize_item=? WHERE tournament_id=? AND user_id=?')
            ->execute([$packs, $items ? mb_substr(implode(', ', $items), 0, 160) : null, (int)$t['id'], $userId]);
    }
    return $labels;
}

/** Приз — коробкой: игрок распакует её на странице турнира. */
function tournament_reward_box(PDO $pdo, array $t, int $userId, string $title, array $box): void
{
    $types = array_column(array_filter($box, static fn(array $i): bool => !isset($i['amount']) || $i['amount'] > 0), 'type');
    [$link, $label] = in_array('thing', $types, true) ? ['/tournament.php?id=' . (int)$t['id'] . '#prize', 'Указать адрес']
        : (in_array('packs', $types, true) ? ['/collection.php', 'Открыть паки'] : ['', '']);
    reward_add($pdo, $userId, 'tournament', $title, '«' . $t['title'] . '»', $box, $link, $label, 'tournament:' . (int)$t['id']);
}

/** Что получил игрок: монеты, кости, паки, вещь — списком для текстов. */
function tournament_entry_gifts(array $e): array
{
    $out = [];
    if ((int)$e['prize_coins'] > 0) $out[] = number_format((int)$e['prize_coins'], 0, ',', ' ') . ' монет';
    if ((int)$e['prize_dice'] > 0) $out[] = (int)$e['prize_dice'] . ' костей';
    if ((int)($e['prize_packs'] ?? 0) > 0) $out[] = (int)$e['prize_packs'] . ' ' . hero_packs_word((int)$e['prize_packs']) . ' карт';
    if ((string)($e['prize_item'] ?? '') !== '') $out[] = '«' . $e['prize_item'] . '»';
    return $out;
}

/* Доставка вещей: заявки победителей */

const TOURNAMENT_CLAIM_STATUSES = [
    'contacts' => 'Ждём адрес', 'ready' => 'Адрес получен', 'sent' => 'Отправлен', 'delivered' => 'Вручён', 'refused' => 'Отказ', 'expired' => 'Срок истёк',
];

function tournament_claim_public(array $c): array
{
    return [
        'id' => (int)$c['id'], 'tournament_id' => (int)$c['tournament_id'], 'place' => tournament_place_label((int)$c['place']),
        'title' => (string)$c['prize_title'], 'image' => tournament_prize_image_url($c['prize_image'] ?? null),
        'region' => (string)$c['region'], 'region_label' => tournament_region_label((string)$c['region']),
        'status' => (string)$c['status'], 'status_label' => TOURNAMENT_CLAIM_STATUSES[(string)$c['status']] ?? (string)$c['status'],
        'editable' => in_array((string)$c['status'], ['contacts', 'ready'], true) && !tournament_claim_overdue($c),
        'expires_at' => !empty($c['expires_at']) ? date(DATE_ATOM, strtotime((string)$c['expires_at'])) : null,
        'expires_label' => !empty($c['expires_at']) ? tournament_date_label((string)$c['expires_at']) : '',
        'created_at_label' => !empty($c['created_at']) ? tournament_date_label((string)$c['created_at']) : '',
        'recipient' => (string)($c['recipient'] ?? ''), 'phone' => (string)($c['phone'] ?? ''), 'country' => (string)($c['country'] ?? ''),
        'city' => (string)($c['city'] ?? ''), 'address' => (string)($c['address'] ?? ''), 'comment' => (string)($c['comment'] ?? ''),
        'track' => (string)($c['track'] ?? ''), 'note' => (string)($c['admin_note'] ?? ''),
    ];
}

function tournament_claims_for_user(PDO $pdo, int $userId, ?int $tournamentId = null): array
{
    $sql = 'SELECT * FROM tournament_prize_claims WHERE user_id=?' . ($tournamentId ? ' AND tournament_id=?' : '') . ' ORDER BY id DESC LIMIT 20';
    $stmt = $pdo->prepare($sql);
    $stmt->execute($tournamentId ? [$userId, $tournamentId] : [$userId]);
    return array_map('tournament_claim_public', $stmt->fetchAll());
}

/** Сколько выигранных вещей ждут адреса — для напоминания на странице турниров. */
function tournament_claims_waiting(PDO $pdo, int $userId): array
{
    $stmt = $pdo->prepare("SELECT c.*,t.title tournament_title FROM tournament_prize_claims c JOIN tournaments t ON t.id=c.tournament_id WHERE c.user_id=? AND c.status='contacts' AND (c.expires_at IS NULL OR c.expires_at > NOW()) ORDER BY c.expires_at IS NULL, c.expires_at, c.id LIMIT 5");
    $stmt->execute([$userId]);
    return $stmt->fetchAll();
}

/** Победитель указывает, куда доставить. Менять можно, пока приз не отправлен. */
function tournament_claim_save_contacts(PDO $pdo, int $userId, int $claimId, array $in): string
{
    $stmt = $pdo->prepare('SELECT * FROM tournament_prize_claims WHERE id=? AND user_id=? FOR UPDATE');
    $stmt->execute([$claimId, $userId]);
    $c = $stmt->fetch();
    if (!$c) throw new RuntimeException('Приз не найден.');
    if ((string)$c['status'] === 'expired' || tournament_claim_overdue($c)) throw new RuntimeException('Срок получения приза истёк.');
    if (!in_array((string)$c['status'], ['contacts', 'ready'], true)) throw new RuntimeException('Приз уже отправлен — адрес изменить нельзя. Напишите в поддержку.');
    $clean = static fn($v, int $max): string => mb_substr(trim(preg_replace('/\s+/u', ' ', (string)$v) ?? ''), 0, $max);
    $recipient = $clean($in['recipient'] ?? '', 120);
    $phone = preg_replace('/[^\d+]/', '', (string)($in['phone'] ?? '')) ?? '';
    $address = $clean($in['address'] ?? '', 255);
    $comment = $clean($in['comment'] ?? '', 255);
    if (mb_strlen($recipient) < 2) throw new RuntimeException('Укажите имя получателя.');
    if (!preg_match('/^\+?\d{10,15}$/', $phone)) throw new RuntimeException('Укажите телефон: 10–15 цифр, можно с +.');
    if ((string)$c['region'] === 'moscow') {
        $country = 'Россия';
        $city = 'Москва';
    } else {
        $country = (string)($in['country'] ?? '') === 'Беларусь' ? 'Беларусь' : 'Россия';
        $city = $clean($in['city'] ?? '', 80);
        if (mb_strlen($city) < 2) throw new RuntimeException('Укажите город.');
    }
    if (mb_strlen($address) < 5) throw new RuntimeException((string)$c['region'] === 'moscow' ? 'Укажите адрес в Москве или удобную станцию метро.' : 'Укажите адрес или пункт выдачи (СДЭК, Почта, Boxberry).');
    // Российский номер «8 999…» приводим к +7, чтобы курьеру было удобно звонить
    if ($country === 'Россия' && preg_match('/^8(9\d{9})$/', $phone, $m)) $phone = '+7' . $m[1];
    $pdo->prepare("UPDATE tournament_prize_claims SET recipient=?,phone=?,country=?,city=?,address=?,comment=?,status='ready',contacts_at=COALESCE(contacts_at,NOW()) WHERE id=?")
        ->execute([$recipient, $phone, $country, $city, $address, $comment !== '' ? $comment : null, $claimId]);
    return (string)$c['status'] === 'contacts' ? 'Спасибо! Адрес получен, мы свяжемся перед отправкой.' : 'Адрес обновлён.';
}

/** Контакты победителей не храним дольше нужного: через 90 дней после вручения или отказа — стираем. */
function tournament_claims_wipe(PDO $pdo): int
{
    $stmt = $pdo->prepare("UPDATE tournament_prize_claims SET recipient=NULL,phone=NULL,address=NULL,comment=NULL,wiped_at=NOW()
        WHERE status IN ('delivered','refused','expired') AND wiped_at IS NULL AND closed_at < NOW() - INTERVAL 90 DAY");
    $stmt->execute();
    return $stmt->rowCount();
}

/**
 * Призы игрока со сроками — для инвентаря в игре и вкладки «Бонусы» в RefSale:
 * выигранные вещи (с этапом доставки) и неоткрытые призовые паки.
 */
function tournament_user_bonuses(PDO $pdo, int $userId): array
{
    $stmt = $pdo->prepare("SELECT c.*,t.title tournament_title FROM tournament_prize_claims c JOIN tournaments t ON t.id=c.tournament_id
        WHERE c.user_id=? ORDER BY FIELD(c.status,'contacts','ready','sent','delivered','expired','refused'), c.id DESC LIMIT 30");
    $stmt->execute([$userId]);
    $items = array_map(static fn(array $c): array => tournament_claim_public($c) + [
        'tournament' => (string)$c['tournament_title'],
        'url' => app_url('/tournament.php?id=' . (int)$c['tournament_id'] . '#prize'),
        'overdue' => tournament_claim_overdue($c),
    ], $stmt->fetchAll());
    $titles = [];
    $packs = [];
    foreach (hero_expiring_packs($pdo, $userId) as $r) {
        $tid = preg_match('/^t(\d+)$/', (string)$r['source_ref'], $m) ? (int)$m[1] : 0;
        if ($tid && !isset($titles[$tid])) {
            $t = tournament_by_id($pdo, $tid);
            $titles[$tid] = $t ? (string)$t['title'] : '';
        }
        $n = (int)$r['n'];
        $packs[] = [
            'count' => $n, 'title' => $n . ' ' . hero_packs_word($n) . ' карт героев',
            'source' => (string)$r['source'], 'from' => $tid ? ($titles[$tid] ?? '') : ((string)$r['source'] === 'admin' ? 'Подарок клуба' : ''),
            'expires_at' => date(DATE_ATOM, strtotime((string)$r['expires_at'])), 'expires_label' => tournament_date_label((string)$r['expires_at']),
            'url' => app_url('/collection.php'),
        ];
    }
    return ['items' => $items, 'packs' => $packs, 'server_time' => date(DATE_ATOM)];
}

/** Адрес не указан, а срок вышел. Указанный вовремя адрес сроком больше не ограничен. */
function tournament_claim_overdue(array $c): bool
{
    return (string)$c['status'] === 'contacts' && !empty($c['expires_at']) && strtotime((string)$c['expires_at']) <= time();
}

/**
 * Сроки призов (раз в минуту из фоновых задач):
 * - за 2 дня до конца — напоминание; адрес так и не указан — вещь сгорает;
 * - неоткрытые призовые паки сгорают в свой срок, за 2 дня — напоминание.
 */
function tournament_prizes_expire(PDO $pdo): array
{
    $result = ['claims_reminded' => 0, 'claims_expired' => 0, 'packs_expired' => 0, 'packs_reminded' => 0];
    $soon = $pdo->query("SELECT * FROM tournament_prize_claims WHERE status='contacts' AND expires_at IS NOT NULL AND reminded_at IS NULL
        AND expires_at > NOW() AND expires_at <= NOW() + INTERVAL 2 DAY ORDER BY id LIMIT 200")->fetchAll();
    foreach ($soon as $c) {
        $pdo->prepare('UPDATE tournament_prize_claims SET reminded_at=NOW() WHERE id=? AND reminded_at IS NULL')->execute([(int)$c['id']]);
        $t = tournament_by_id($pdo, (int)$c['tournament_id']);
        if ($t) tournament_notify($pdo, (int)$c['user_id'], 'tournament_prize', 'Приз скоро сгорит',
            'Укажите адрес для «' . $c['prize_title'] . '» до ' . tournament_date_label((string)$c['expires_at']) . '.', $t, 'claim' . (int)$c['id'] . '_soon' . date('ymdHi', strtotime((string)$c['expires_at'])));
        $result['claims_reminded']++;
    }
    $over = $pdo->query("SELECT * FROM tournament_prize_claims WHERE status='contacts' AND expires_at IS NOT NULL AND expires_at <= NOW() ORDER BY id LIMIT 200")->fetchAll();
    foreach ($over as $c) {
        $upd = $pdo->prepare("UPDATE tournament_prize_claims SET status='expired',closed_at=NOW() WHERE id=? AND status='contacts'");
        $upd->execute([(int)$c['id']]);
        if (!$upd->rowCount()) continue;
        $t = tournament_by_id($pdo, (int)$c['tournament_id']);
        if ($t) {
            tournament_notify($pdo, (int)$c['user_id'], 'tournament_prize', 'Срок приза истёк',
                'Адрес для «' . $c['prize_title'] . '» не указан вовремя, приз сгорел.', $t, 'claim' . (int)$c['id'] . '_expired' . date('ymdHi', strtotime((string)$c['expires_at'])));
            tournament_log($pdo, (int)$t['id'], 'prize_delivery', ['user_id' => (int)$c['user_id'], 'details' => '«' . $c['prize_title'] . '»: срок истёк']);
        }
        $result['claims_expired']++;
    }
    // Паки: напоминание одной строкой на игрока, потом сгорание
    $soonPacks = $pdo->query("SELECT user_id,COUNT(*) n,MIN(expires_at) until,MIN(id) first_id FROM hero_packs WHERE opened_at IS NULL AND expires_at IS NOT NULL
        AND expires_at > NOW() AND expires_at <= NOW() + INTERVAL 2 DAY GROUP BY user_id LIMIT 500")->fetchAll();
    foreach ($soonPacks as $r) {
        $n = (int)$r['n'];
        create_notification($pdo, (int)$r['user_id'], 'hero_pack', $n === 1 ? 'Призовой пак скоро сгорит' : 'Призовые паки скоро сгорят',
            'Откройте ' . $n . ' ' . hero_packs_word($n) . ' до ' . tournament_date_label((string)$r['until']) . '.', '/collection.php', 'hero_pack_soon:' . (int)$r['first_id']);
        $result['packs_reminded']++;
    }
    $gone = $pdo->query("SELECT user_id,COUNT(*) n,MAX(id) last_id FROM hero_packs WHERE opened_at IS NULL AND expires_at IS NOT NULL AND expires_at <= NOW() GROUP BY user_id LIMIT 500")->fetchAll();
    foreach ($gone as $r) {
        $del = $pdo->prepare('DELETE FROM hero_packs WHERE user_id=? AND opened_at IS NULL AND expires_at IS NOT NULL AND expires_at <= NOW()');
        $del->execute([(int)$r['user_id']]);
        $n = $del->rowCount();
        if (!$n) continue;
        create_notification($pdo, (int)$r['user_id'], 'hero_pack', $n === 1 ? 'Призовой пак сгорел' : 'Призовые паки сгорели',
            $n . ' ' . hero_packs_word($n) . ' не открыли вовремя.', '/collection.php', 'hero_pack_gone:' . (int)$r['last_id']);
        $result['packs_expired'] += $n;
    }
    return $result;
}

/** Суммы на одного игрока по группам мест. Остаток округления уходит победителю при выплате. */
function tournament_prize_table(int $pool, array $scheme): array
{
    $table = [];
    foreach ($scheme as $place => $pct) $table[(string)$place] = (int)floor($pool * (float)$pct / 100);
    return $table;
}

function tournament_rating_bonus(int $place): int
{
    if ($place === 1) return setting_int('tournament_bonus_1', 40, 0, 1000);
    if ($place === 2) return setting_int('tournament_bonus_2', 25, 0, 1000);
    if ($place === 3) return setting_int('tournament_bonus_3', 15, 0, 1000);
    if ($place === 5) return setting_int('tournament_bonus_5', 5, 0, 1000);
    return 0;
}

/** Живой призовой фонд: гарантия + взносы (до старта — всех записавшихся) минус комиссия. */
function tournament_live_pool(PDO $pdo, array $t): int
{
    if (in_array((string)$t['status'], ['running', 'finished'], true) && (int)($t['prize_pool'] ?? 0) > 0) return (int)$t['prize_pool'];
    $stmt = $pdo->prepare("SELECT COALESCE(SUM(fee_paid),0) FROM tournament_entries WHERE tournament_id=? AND status IN ('registered','checked_in','playing','eliminated','champion')");
    $stmt->execute([(int)$t['id']]);
    $fees = (int)$stmt->fetchColumn();
    return (int)$t['prize_coins'] + (int)floor($fees * (100 - (int)$t['rake_percent']) / 100);
}

/**
 * Фонд для показа игроку. Быстрый турнир стартует только полным, поэтому, пока
 * он набирается, показываем фонд полного стола, а не «0». На выплаты не влияет.
 */
function tournament_shown_pool(PDO $pdo, array $t): int
{
    if ($t['format'] === 'sitgo' && $t['status'] === 'registration') {
        return (int)$t['prize_coins'] + (int)floor((int)$t['entry_fee'] * (int)$t['max_players'] * (100 - (int)$t['rake_percent']) / 100);
    }
    return tournament_live_pool($pdo, $t);
}

/* ───────────── Журнал и деньги ───────────── */

function tournament_log(PDO $pdo, int $tournamentId, string $event, array $o = []): void
{
    $pdo->prepare('INSERT INTO tournament_log (tournament_id,match_id,user_id,event,amount,details,admin_id,admin_name) VALUES (?,?,?,?,?,?,?,?)')
        ->execute([
            $tournamentId, $o['match_id'] ?? null, $o['user_id'] ?? null, mb_substr($event, 0, 32),
            (int)($o['amount'] ?? 0), mb_substr((string)($o['details'] ?? ''), 0, 500), $o['admin_id'] ?? null,
            isset($o['admin_name']) ? mb_substr((string)$o['admin_name'], 0, 80) : null,
        ]);
}

/**
 * Возврат взноса ровно один раз: refund_coins ставится только если ещё 0.
 * $amount — сколько вернуть, если не весь взнос (при отмене тому, кто уже
 * получил приз за место, возвращается только разница).
 */
function tournament_refund_entry(PDO $pdo, array $t, array $entry, string $newStatus, string $why, ?int $amount = null): int
{
    $fee = $amount !== null ? max(0, min($amount, (int)$entry['fee_paid'])) : (int)$entry['fee_paid'];
    $stmt = $pdo->prepare('UPDATE tournament_entries SET status=?, refund_coins=? WHERE id=? AND refund_coins=0');
    $stmt->execute([$newStatus, $fee, (int)$entry['id']]);
    if ($stmt->rowCount() !== 1) return 0;
    if ($fee > 0) {
        $pdo->prepare('UPDATE users SET coins=coins+? WHERE id=?')->execute([$fee, (int)$entry['user_id']]);
        tournament_log($pdo, (int)$t['id'], 'refund', ['user_id' => (int)$entry['user_id'], 'amount' => $fee, 'details' => $why]);
    }
    return $fee;
}

function tournament_notify(PDO $pdo, int $userId, string $type, string $title, string $message, array $t, string $key): void
{
    $link = '/tournament.php?id=' . (int)$t['id'] . ($type === 'tournament_prize' ? '#prize' : '');
    create_notification($pdo, $userId, $type, $title, $message, $link, 't' . (int)$t['id'] . ':' . $key . ':' . $userId);
}

function tournament_by_id(PDO $pdo, int $id, bool $lock = false): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM tournaments WHERE id=?' . ($lock ? ' FOR UPDATE' : ''));
    $stmt->execute([$id]);
    return $stmt->fetch() ?: null;
}

function tournament_entry(PDO $pdo, int $tournamentId, int $userId, bool $lock = false): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM tournament_entries WHERE tournament_id=? AND user_id=?' . ($lock ? ' FOR UPDATE' : ''));
    $stmt->execute([$tournamentId, $userId]);
    return $stmt->fetch() ?: null;
}

/** Сколько мест занято (записались и ещё не ушли). */
function tournament_taken(PDO $pdo, int $tournamentId): int
{
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM tournament_entries WHERE tournament_id=? AND status IN ('registered','checked_in','playing')");
    $stmt->execute([$tournamentId]);
    return (int)$stmt->fetchColumn();
}

/**
 * Турнир, который сейчас держит игрока: отметился в Кубке, записан в быстрый
 * турнир или ещё не выбыл. Пока он есть, за обычные столы садиться нельзя.
 */
function tournament_user_lock(PDO $pdo, int $userId): ?array
{
    $stmt = $pdo->prepare(
        "SELECT t.id,t.title,t.status,t.format,e.status entry_status FROM tournament_entries e JOIN tournaments t ON t.id=e.tournament_id
         WHERE e.user_id=? AND (
             (e.status IN ('checked_in','playing') AND t.status IN ('checkin','running'))
          OR (t.format='sitgo' AND e.status='registered' AND t.status='registration'))
         ORDER BY t.starts_at LIMIT 1"
    );
    $stmt->execute([$userId]);
    return $stmt->fetch() ?: null;
}

function tournament_assert_free_for_tables(PDO $pdo, int $userId): void
{
    $lock = tournament_user_lock($pdo, $userId);
    if ($lock) throw new RuntimeException('Вы участвуете в турнире «' . $lock['title'] . '». Обычные столы откроются, когда вы выбудете или турнир закончится.');
}

/* ───────────── Запись, отмена, отметка ───────────── */

function tournament_register(PDO $pdo, int $tournamentId, int $userId, bool $regionOk = false): string
{
    $t = tournament_by_id($pdo, $tournamentId, true);
    if (!$t) throw new RuntimeException('Турнир не найден.');
    $status = (string)$t['status'];
    $sitgo = $t['format'] === 'sitgo';
    $open = $status === 'registration' || (!$sitgo && $status === 'checkin');
    if (!$open) throw new RuntimeException($status === 'announced' ? 'Регистрация ещё не открыта.' : 'Регистрация на турнир закрыта.');
    if (!$sitgo && strtotime((string)$t['starts_at']) <= time()) throw new RuntimeException('Турнир уже стартует.');

    $user = $pdo->prepare('SELECT id,username,coins,rating,is_bot,is_banned FROM users WHERE id=? FOR UPDATE');
    $user->execute([$userId]);
    $u = $user->fetch();
    if (!$u || (int)$u['is_banned'] === 1) throw new RuntimeException('Игрок недоступен.');
    if ((int)$u['is_bot'] === 1) throw new RuntimeException('Боты в турнирах не участвуют.');
    if ((int)$u['rating'] < (int)$t['min_rating']) throw new RuntimeException('Нужен рейтинг от ' . number_format((int)$t['min_rating'], 0, ',', ' ') . '.');
    // Вещь можно выиграть только там, где её вручают: игрок подтверждает это при записи
    if (tournament_has_item_prize($t) && !$regionOk) {
        throw new RuntimeException((string)$t['prize_region'] === 'moscow'
            ? 'Подтвердите, что сможете получить приз в Москве.'
            : 'Подтвердите, что приз можно доставить вам в Россию или Беларусь.');
    }

    $entry = tournament_entry($pdo, $tournamentId, $userId, true);
    if ($entry && in_array((string)$entry['status'], ['registered', 'checked_in', 'playing'], true)) throw new RuntimeException('Вы уже записаны на этот турнир.');
    if ($entry && !in_array((string)$entry['status'], ['withdrawn', 'no_checkin'], true)) throw new RuntimeException('Повторная запись на этот турнир недоступна.');
    if (tournament_taken($pdo, $tournamentId) >= (int)$t['max_players']) throw new RuntimeException('Все места уже заняты.');

    // Быстрый турнир стартует сразу, как наберётся: игрок должен быть свободен уже сейчас.
    // В Кубок во время отметки записываемся сразу с отметкой — те же условия.
    $withCheckin = $sitgo || $status === 'checkin';
    if ($withCheckin) {
        if (user_room($userId)) throw new RuntimeException('Сначала завершите партию за обычным столом.');
        $busy = tournament_user_lock($pdo, $userId);
        if ($busy) throw new RuntimeException('Вы уже играете в турнире «' . $busy['title'] . '».');
    }

    // Призы быстрых турниров платит клуб: без предела их выбирают несколькими своими аккаунтами
    if ($sitgo && ((int)$t['prize_coins'] > 0 || (int)$t['reward_dice'] > 0 || tournament_special_prizes($t))) {
        $limit = setting_int('sitgo_prize_daily_limit', 5, 1, 100);
        $today = $pdo->prepare("SELECT COUNT(*) FROM tournament_entries e JOIN tournaments x ON x.id=e.tournament_id
            WHERE e.user_id=? AND x.format='sitgo' AND e.joined_at>=CURRENT_DATE() AND e.status IN ('registered','checked_in','playing','eliminated','champion','disqualified')
              AND x.status<>'cancelled' AND (x.prize_coins>0 OR x.reward_dice>0 OR COALESCE(x.special_prizes,'') NOT IN ('','[]'))");
        $today->execute([$userId]);
        if ((int)$today->fetchColumn() >= $limit) throw new RuntimeException('Сегодня вы уже сыграли ' . $limit . ' быстрых турниров с призами клуба. Новые откроются завтра.');
    }

    $fee = max(0, (int)$t['entry_fee']);
    if ((int)$u['coins'] < $fee) throw new RuntimeException('Недостаточно монет для взноса.');
    if ($fee > 0) $pdo->prepare('UPDATE users SET coins=coins-? WHERE id=?')->execute([$fee, $userId]);

    $newStatus = ($withCheckin && !$sitgo) ? 'checked_in' : 'registered';
    // IP записи — только для пометки админу «два аккаунта с одного адреса», не для запрета
    $ip = function_exists('request_ip') ? request_ip() : '';
    $ip = $ip === '0.0.0.0' ? null : $ip;
    if ($entry) {
        $pdo->prepare('UPDATE tournament_entries SET status=?,fee_paid=?,refund_coins=0,checked_in_at=?,joined_at=NOW(),seed=NULL,place=NULL,prize_coins=0,prize_dice=0,prize_packs=0,prize_item=NULL,reg_ip=? WHERE id=?')
            ->execute([$newStatus, $fee, $newStatus === 'checked_in' ? date('Y-m-d H:i:s') : null, $ip, (int)$entry['id']]);
    } else {
        $pdo->prepare('INSERT INTO tournament_entries (tournament_id,user_id,status,fee_paid,checked_in_at,reg_ip) VALUES (?,?,?,?,?,?)')
            ->execute([$tournamentId, $userId, $newStatus, $fee, $newStatus === 'checked_in' ? date('Y-m-d H:i:s') : null, $ip]);
    }
    tournament_log($pdo, $tournamentId, 'register', ['user_id' => $userId, 'amount' => $fee]);

    if ($sitgo && tournament_taken($pdo, $tournamentId) >= (int)$t['max_players']) {
        tournament_sitgo_fill($pdo, $t);
        return 'Все места заняты — турнир начнётся через минуту. Не уходите далеко!';
    }
    if ($sitgo) return 'Вы в очереди. Турнир начнётся, как только наберутся все игроки.';
    return $newStatus === 'checked_in' ? 'Вы записаны и отмечены. Турнир скоро начнётся.' : 'Вы записаны. За ' . (int)$t['checkin_minutes'] . ' минут до старта откроется отметка — не пропустите.';
}

function tournament_unregister(PDO $pdo, int $tournamentId, int $userId): string
{
    $t = tournament_by_id($pdo, $tournamentId, true);
    if (!$t) throw new RuntimeException('Турнир не найден.');
    $entry = tournament_entry($pdo, $tournamentId, $userId, true);
    if (!$entry || !in_array((string)$entry['status'], ['registered', 'checked_in'], true)) throw new RuntimeException('Вы не записаны на этот турнир.');
    $allowed = $t['format'] === 'sitgo' ? $t['status'] === 'registration' : in_array((string)$t['status'], ['registration', 'checkin'], true);
    if (!$allowed) throw new RuntimeException('Турнир уже стартует — отменить запись нельзя.');
    $fee = tournament_refund_entry($pdo, $t, $entry, 'withdrawn', 'Отмена записи');
    tournament_log($pdo, $tournamentId, 'unregister', ['user_id' => $userId]);
    return $fee > 0 ? 'Запись отменена, взнос ' . number_format($fee, 0, ',', ' ') . ' возвращён.' : 'Запись отменена.';
}

function tournament_checkin(PDO $pdo, int $tournamentId, int $userId): string
{
    $t = tournament_by_id($pdo, $tournamentId, true);
    if (!$t || $t['format'] !== 'cup') throw new RuntimeException('Турнир не найден.');
    if ($t['status'] !== 'checkin') throw new RuntimeException('Отметка сейчас закрыта.');
    $entry = tournament_entry($pdo, $tournamentId, $userId, true);
    if (!$entry || $entry['status'] !== 'registered') throw new RuntimeException($entry && $entry['status'] === 'checked_in' ? 'Вы уже отметились.' : 'Вы не записаны на этот турнир.');
    // Строка игрока — общий замок со столами: отметиться и сесть за стол одновременно нельзя
    $pdo->prepare('SELECT id FROM users WHERE id=? FOR UPDATE')->execute([$userId]);
    if (user_room($userId)) throw new RuntimeException('Сначала завершите партию за обычным столом — потом отметьтесь.');
    $busy = tournament_user_lock($pdo, $userId);
    if ($busy) throw new RuntimeException('Вы уже играете в турнире «' . $busy['title'] . '».');
    $pdo->prepare("UPDATE tournament_entries SET status='checked_in',checked_in_at=NOW() WHERE id=?")->execute([(int)$entry['id']]);
    tournament_log($pdo, $tournamentId, 'checkin', ['user_id' => $userId]);
    return 'Вы на месте. Как только турнир начнётся, здесь появится ваш первый матч.';
}

/** Быстрый турнир набран: все отмечены, старт через минуту, следующий открывается сразу. */
function tournament_sitgo_fill(PDO $pdo, array $t): void
{
    $pdo->prepare("UPDATE tournament_entries SET status='checked_in',checked_in_at=NOW() WHERE tournament_id=? AND status='registered'")->execute([(int)$t['id']]);
    $startsAt = date('Y-m-d H:i:s', time() + TOURNAMENT_SITGO_COUNTDOWN);
    $pdo->prepare("UPDATE tournaments SET status='checkin',starts_at=? WHERE id=?")->execute([$startsAt, (int)$t['id']]);
    tournament_log($pdo, (int)$t['id'], 'filled');
    $ids = $pdo->prepare("SELECT user_id FROM tournament_entries WHERE tournament_id=? AND status='checked_in'");
    $ids->execute([(int)$t['id']]);
    foreach ($ids->fetchAll(PDO::FETCH_COLUMN) as $uid) {
        tournament_notify($pdo, (int)$uid, 'tournament_checkin', 'Турнир набран', '«' . $t['title'] . '» начнётся через минуту.', $t, 'filled');
    }
    if (!empty($t['template_id'])) tournament_spawn_sitgo($pdo, (int)$t['template_id']);
}

/* ───────────── Старт и сетка ───────────── */

function tournament_start(PDO $pdo, array $t): void
{
    $id = (int)$t['id'];
    $entriesStmt = $pdo->prepare('SELECT e.*,u.rating,u.username,u.is_banned FROM tournament_entries e JOIN users u ON u.id=e.user_id WHERE e.tournament_id=? FOR UPDATE');
    $entriesStmt->execute([$id]);
    $entries = $entriesStmt->fetchAll();
    $players = [];
    foreach ($entries as $e) {
        if ($e['status'] === 'registered') {
            tournament_refund_entry($pdo, $t, $e, 'no_checkin', 'Не отметился');
            tournament_notify($pdo, (int)$e['user_id'], 'tournament_cancel', 'Вы не отметились', 'Взнос за «' . $t['title'] . '» возвращён.', $t, 'nocheckin');
        } elseif ($e['status'] === 'checked_in') {
            if ((int)$e['is_banned'] === 1) { tournament_refund_entry($pdo, $t, $e, 'disqualified', 'Игрок заблокирован'); continue; }
            $players[] = $e;
        }
    }
    $min = max(2, (int)$t['min_players']);
    if (count($players) < $min) {
        tournament_cancel($pdo, $t, 'Не набралось участников: отметились ' . count($players) . ' из минимума ' . $min . '. Взносы возвращены.');
        return;
    }

    // Посев: рейтинг по убыванию, при равенстве — жребий сервера
    shuffle($players);
    usort($players, static fn(array $a, array $b): int => (int)$b['rating'] <=> (int)$a['rating']);
    $count = count($players);
    $size = tournament_bracket_size($count);
    $rounds = tournament_bracket_rounds($size);

    $fees = array_sum(array_map(static fn(array $e): int => (int)$e['fee_paid'], $players));
    $afterRake = (int)floor($fees * (100 - (int)$t['rake_percent']) / 100);
    $pool = (int)$t['prize_coins'] + $afterRake;
    $scheme = tournament_scheme($t, $count);
    $table = tournament_prize_table($pool, $scheme);

    $seedStmt = $pdo->prepare("UPDATE tournament_entries SET status='playing',seed=? WHERE id=?");
    foreach ($players as $i => $e) $seedStmt->execute([$i + 1, (int)$e['id']]);

    // Матчи создаются от финала к первому раунду, чтобы у каждого была ссылка на следующий
    $insert = $pdo->prepare('INSERT INTO tournament_matches (tournament_id,round_no,slot_no,next_match_id,next_slot,best_of,status) VALUES (?,?,?,?,?,?,\'pending\')');
    $idsByRound = [];
    for ($r = $rounds; $r >= 1; $r--) {
        $slots = 2 ** ($rounds - $r);
        for ($s = 1; $s <= $slots; $s++) {
            $next = $r === $rounds ? null : $idsByRound[$r + 1][(int)ceil($s / 2)];
            $bestOf = ($r === $rounds && (int)$t['final_best_of'] === 3) ? 3 : 1;
            $insert->execute([$id, $r, $s, $next, $next ? ($s % 2 === 1 ? 1 : 2) : null, $bestOf]);
            $idsByRound[$r][$s] = (int)$pdo->lastInsertId();
        }
    }
    $order = tournament_seed_order($size);
    $setPlayers = $pdo->prepare('UPDATE tournament_matches SET player1_id=?,player2_id=?,seed1=?,seed2=? WHERE id=?');
    for ($s = 1; $s <= $size / 2; $s++) {
        $seedA = $order[($s - 1) * 2];
        $seedB = $order[($s - 1) * 2 + 1];
        $a = $players[$seedA - 1] ?? null;
        $b = $players[$seedB - 1] ?? null;
        $setPlayers->execute([$a ? (int)$a['user_id'] : null, $b ? (int)$b['user_id'] : null, $a ? $seedA : null, $b ? $seedB : null, $idsByRound[1][$s]]);
    }

    $pdo->prepare("UPDATE tournaments SET status='running',started_at=NOW(),bracket_size=?,players_count=?,fees_total=?,rake_total=?,prize_pool=?,prize_table=? WHERE id=?")
        ->execute([$size, $count, $fees, $fees - $afterRake, $pool, json_encode($table), $id]);
    tournament_log($pdo, $id, 'start', ['amount' => $pool, 'details' => $count . ' игроков, сетка на ' . $size]);
    $t = tournament_by_id($pdo, $id);
    foreach ($players as $e) {
        tournament_notify($pdo, (int)$e['user_id'], 'tournament_live', 'Турнир начался', '«' . $t['title'] . '»: сетка готова, ваш матч появится здесь.', $t, 'start');
    }
    foreach ($idsByRound[1] as $matchId) tournament_resolve_match($pdo, $t, $matchId);
}

function tournament_match(PDO $pdo, int $matchId, bool $lock = false): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM tournament_matches WHERE id=?' . ($lock ? ' FOR UPDATE' : ''));
    $stmt->execute([$matchId]);
    return $stmt->fetch() ?: null;
}

/**
 * Матч «ждёт соперников»: как только обе стороны известны, он либо получает стол,
 * либо (если с одной стороны никого) проходит автоматически.
 */
function tournament_resolve_match(PDO $pdo, array $t, int $matchId): void
{
    // Блокирующее чтение видит последние данные: оба предыдущих матча отмечаются
    // в feeders_done обновлением этой же строки, поэтому гонки «оба полуфинала
    // закончились одновременно, а финал не создан» нет.
    $m = tournament_match($pdo, $matchId, true);
    if (!$m || $m['status'] !== 'pending') return;
    if ((int)$m['round_no'] > 1 && (int)$m['feeders_done'] < 2) return;
    $p1 = $m['player1_id'] ? (int)$m['player1_id'] : null;
    $p2 = $m['player2_id'] ? (int)$m['player2_id'] : null;
    if ($p1 && $p2) { tournament_open_match_room($pdo, $t, $m); return; }
    $winner = $p1 ?: $p2;
    $reason = $winner ? ((int)$m['round_no'] === 1 ? 'bye' : 'walkover') : 'void';
    tournament_finish_match($pdo, $t, $m, $winner, null, $reason);
}

/** Закрытый стол для матча. Кто ходит первым — жребий; в серии игры чередуются. */
function tournament_open_match_room(PDO $pdo, array $t, array $m, int $gameNo = 1, ?int $firstId = null): int
{
    $p1 = (int)$m['player1_id'];
    $p2 = (int)$m['player2_id'];
    $first = $firstId ?: (random_int(0, 1) === 0 ? $p1 : $p2);
    $second = $first === $p1 ? $p2 : $p1;
    $rounds = (int)$t['match_rounds'] === 6 ? 6 : 12;
    $roundsTotal = tournament_bracket_rounds((int)$t['bracket_size']);
    $stage = tournament_round_name((int)$m['round_no'], $roundsTotal);
    $name = mb_substr($stage . ($gameNo > 1 ? ' · игра ' . $gameNo : '') . ' · ' . $t['title'], 0, 60);
    $pdo->prepare('INSERT INTO game_rooms (name,creator_id,max_players,entry_fee,total_rounds,ruleset,card_stakes,tournament_match_id,turn_seconds) VALUES (?,?,2,0,?,?,0,?,?)')
        ->execute([$name, $first, $rounds, classic_ruleset_for_rounds($rounds), (int)$m['id'], max(15, min(120, (int)$t['turn_seconds']))]);
    $roomId = (int)$pdo->lastInsertId();
    $seat = $pdo->prepare('INSERT INTO game_players (room_id,user_id,seat_no) VALUES (?,?,?)');
    $seat->execute([$roomId, $first, 1]);
    $seat->execute([$roomId, $second, 2]);
    $readySeconds = $gameNo > 1 ? TOURNAMENT_NEXT_GAME_READY : setting_int('tournament_ready_seconds', 180, 60, 600);
    $pdo->prepare("UPDATE tournament_matches SET room_id=?,status='ready',game_no=?,ready_deadline_at=?,p1_ready_at=NULL,p2_ready_at=NULL WHERE id=?")
        ->execute([$roomId, $gameNo, date('Y-m-d H:i:s', time() + $readySeconds), (int)$m['id']]);
    $names = $pdo->prepare('SELECT id,username FROM users WHERE id IN (?,?)');
    $names->execute([$p1, $p2]);
    $byId = [];
    foreach ($names->fetchAll() as $row) $byId[(int)$row['id']] = (string)$row['username'];
    $minutes = (int)ceil($readySeconds / 60);
    foreach ([$p1 => $p2, $p2 => $p1] as $uid => $rival) {
        create_notification($pdo, $uid, 'tournament_match', 'Ваш матч готов', $stage . ($gameNo > 1 ? ', игра ' . $gameNo : '') . ' против ' . ($byId[$rival] ?? 'соперника') . '. Не пришли за ' . $minutes . ' мин — поражение.', '/game.php?room=' . $roomId, 'tmatch:' . (int)$m['id'] . ':' . $roomId . ':' . $uid);
    }
    tournament_log($pdo, (int)$t['id'], 'match_ready', ['match_id' => (int)$m['id'], 'details' => $stage . ', игра ' . $gameNo . ', стол ' . $roomId]);
    return $roomId;
}

/**
 * Итог матча: победитель идёт дальше, проигравший получает место и приз.
 * $loserId = null и $winnerId = null — «никто не пришёл»: выбывают оба игрока матча.
 */
function tournament_finish_match(PDO $pdo, array $t, array $m, ?int $winnerId, ?int $loserId, string $reason, array $scores = []): void
{
    $stmt = $pdo->prepare("UPDATE tournament_matches SET status='finished',winner_id=?,loser_id=?,result_reason=?,score1=?,score2=?,finished_at=NOW() WHERE id=? AND status<>'finished'");
    $stmt->execute([$winnerId, $loserId, $reason, $scores[0] ?? null, $scores[1] ?? null, (int)$m['id']]);
    if ($stmt->rowCount() !== 1) return;
    $rounds = tournament_bracket_rounds((int)$t['bracket_size']);
    $round = (int)$m['round_no'];
    $losers = [];
    if ($loserId) $losers[] = $loserId;
    if (!$winnerId && !$loserId && $reason !== 'void') {
        foreach ([$m['player1_id'], $m['player2_id']] as $pid) if ($pid) $losers[] = (int)$pid;
    }
    foreach ($losers as $lid) tournament_eliminate($pdo, $t, $lid, tournament_loser_place($round, $rounds), $round);
    tournament_log($pdo, (int)$t['id'], 'match_finished', ['match_id' => (int)$m['id'], 'user_id' => $winnerId, 'details' => tournament_round_name($round, $rounds) . ($reason !== 'normal' ? ' · ' . tournament_reason_label($reason) : '')]);

    if (!empty($m['next_match_id'])) {
        $col = (int)$m['next_slot'] === 1 ? 'player1_id' : 'player2_id';
        $seedCol = (int)$m['next_slot'] === 1 ? 'seed1' : 'seed2';
        $seed = null;
        if ($winnerId) {
            $seedStmt = $pdo->prepare('SELECT seed FROM tournament_entries WHERE tournament_id=? AND user_id=?');
            $seedStmt->execute([(int)$t['id'], $winnerId]);
            $seed = (int)$seedStmt->fetchColumn() ?: null;
        }
        $pdo->prepare("UPDATE tournament_matches SET $col=?, $seedCol=?, feeders_done=feeders_done+1 WHERE id=?")->execute([$winnerId, $seed, (int)$m['next_match_id']]);
        if ($winnerId) {
            if (!in_array($reason, ['bye', 'walkover'], true)) {
                $nextName = tournament_round_name($round + 1, $rounds);
                tournament_notify($pdo, $winnerId, 'tournament_result', 'Вы прошли дальше', 'Следующий этап «' . $t['title'] . '» — ' . mb_strtolower($nextName) . '.', $t, 'adv' . (int)$m['id']);
            }
        }
        tournament_resolve_match($pdo, $t, (int)$m['next_match_id']);
        return;
    }
    tournament_complete($pdo, $t, $winnerId);
}

/**
 * Сделал ли игрок в этом турнире хоть один ход сам. Место «за проход» без игры
 * призов не даёт: иначе вторые аккаунты записывают ради доли фонда и паков.
 */
function tournament_played(PDO $pdo, int $tournamentId, int $userId): bool
{
    $stmt = $pdo->prepare(
        'SELECT 1 FROM game_round_scores s JOIN game_rooms gr ON gr.id=s.room_id JOIN tournament_matches m ON m.id=gr.tournament_match_id
         WHERE m.tournament_id=? AND s.user_id=? AND s.auto_scored=0 LIMIT 1'
    );
    $stmt->execute([$tournamentId, $userId]);
    return (bool)$stmt->fetchColumn();
}

/** Рейтинг за место в быстрых турнирах — только за первые несколько в сутки: их можно собирать своими аккаунтами. */
function tournament_bonus_allowed(PDO $pdo, array $t, int $userId): bool
{
    if ($t['format'] !== 'sitgo') return true;
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM tournament_entries e JOIN tournaments t ON t.id=e.tournament_id WHERE e.user_id=? AND e.rating_bonus>0 AND t.format='sitgo' AND e.joined_at>=CURRENT_DATE() AND t.id<>?");
    $stmt->execute([$userId, (int)$t['id']]);
    return (int)$stmt->fetchColumn() < setting_int('sitgo_rated_daily_limit', 3, 0, 100);
}

function tournament_eliminate(PDO $pdo, array $t, int $userId, int $place, int $round): void
{
    $entry = tournament_entry($pdo, (int)$t['id'], $userId, true);
    if (!$entry || !in_array((string)$entry['status'], ['playing', 'disqualified'], true)) return;
    $disq = $entry['status'] === 'disqualified';
    $played = !$disq && tournament_played($pdo, (int)$t['id'], $userId);
    $table = json_decode((string)($t['prize_table'] ?? ''), true) ?: [];
    $prize = !$played ? 0 : (int)($table[(string)$place] ?? 0);
    $pdo->prepare('UPDATE tournament_entries SET status=?,place=?,eliminated_round=?,prize_coins=? WHERE id=? AND place IS NULL')
        ->execute([$disq ? 'disqualified' : 'eliminated', $place, $round, $prize, (int)$entry['id']]);
    if ($prize > 0) {
        $pdo->prepare('UPDATE users SET coins=coins+? WHERE id=?')->execute([$prize, $userId]);
        tournament_log($pdo, (int)$t['id'], 'prize', ['user_id' => $userId, 'amount' => $prize, 'details' => tournament_place_label($place)]);
    }
    $bonus = $played && tournament_bonus_allowed($pdo, $t, $userId) ? tournament_rating_bonus($place) : 0;
    if ($bonus > 0) {
        change_user_rating($pdo, $userId, $bonus);
        $pdo->prepare('UPDATE tournament_entries SET rating_bonus=? WHERE id=?')->execute([$bonus, (int)$entry['id']]);
    }
    if (!$disq && !$played) {
        // Доля остаётся в фонде и уходит чемпиону (tournament_complete платит весь остаток)
        tournament_log($pdo, (int)$t['id'], 'no_prize', ['user_id' => $userId, 'details' => tournament_place_label($place) . ' без единого хода']);
        tournament_notify($pdo, $userId, 'tournament_result', 'Вы выбыли', tournament_place_label($place) . ' в «' . $t['title'] . '». Вы не сделали ни одного хода, поэтому приз за место не начислен.', $t, 'out');
    } elseif (!$disq) {
        $box = [['type' => 'coins', 'amount' => $prize]];
        $special = tournament_award_special($pdo, $t, $userId, $place, $box);
        tournament_reward_box($pdo, $t, $userId, tournament_place_label($place), $box);
        $gifts = array_merge($prize > 0 ? [number_format($prize, 0, ',', ' ') . ' монет'] : [], $special);
        $msg = tournament_place_label($place) . ' в «' . $t['title'] . '»' . ($gifts ? ' · приз: ' . implode(', ', $gifts) : '') . '.';
        tournament_notify($pdo, $userId, 'tournament_result', 'Вы выбыли', $msg, $t, 'out');
    }
}

/** Финал сыгран: чемпиону — его доля, остаток фонда и кости; турнир закрыт. */
function tournament_complete(PDO $pdo, array $t, ?int $championId): void
{
    $id = (int)$t['id'];
    if ($championId) {
        $entry = tournament_entry($pdo, $id, $championId, true);
        $paid = $pdo->prepare("SELECT COALESCE(SUM(prize_coins),0) FROM tournament_entries WHERE tournament_id=? AND user_id<>?");
        $paid->execute([$id, $championId]);
        $prize = max(0, (int)$t['prize_pool'] - (int)$paid->fetchColumn());
        $dice = max(0, (int)$t['reward_dice']);
        $pdo->prepare("UPDATE tournament_entries SET status='champion',place=1,prize_coins=?,prize_dice=? WHERE id=?")->execute([$prize, $dice, (int)$entry['id']]);
        $pdo->prepare('UPDATE users SET coins=coins+?,dice_currency=dice_currency+? WHERE id=?')->execute([$prize, $dice, $championId]);
        tournament_log($pdo, $id, 'prize', ['user_id' => $championId, 'amount' => $prize, 'details' => '1 место' . ($dice > 0 ? ' + ' . $dice . ' костей' : '')]);
        $bonus = tournament_played($pdo, $id, $championId) && tournament_bonus_allowed($pdo, $t, $championId) ? tournament_rating_bonus(1) : 0;
        if ($bonus > 0) {
            change_user_rating($pdo, $championId, $bonus);
            $pdo->prepare('UPDATE tournament_entries SET rating_bonus=? WHERE id=?')->execute([$bonus, (int)$entry['id']]);
        }
        $name = $pdo->prepare('SELECT username FROM users WHERE id=?');
        $name->execute([$championId]);
        $champName = (string)$name->fetchColumn();
        $box = [['type' => 'coins', 'amount' => $prize], ['type' => 'dice', 'amount' => $dice]];
        $special = tournament_award_special($pdo, $t, $championId, 1, $box);
        tournament_reward_box($pdo, $t, $championId, 'Вы чемпион!', $box);
        $gifts = array_merge($prize > 0 ? [number_format($prize, 0, ',', ' ') . ' монет'] : [], $dice > 0 ? [$dice . ' костей'] : [], $special);
        tournament_notify($pdo, $championId, 'tournament_result', 'Вы чемпион!', '«' . $t['title'] . '»' . ($gifts ? ': ' . implode(', ', $gifts) : '') . '.', $t, 'champ');
        $all = $pdo->prepare("SELECT user_id FROM tournament_entries WHERE tournament_id=? AND user_id<>? AND seed IS NOT NULL");
        $all->execute([$id, $championId]);
        foreach ($all->fetchAll(PDO::FETCH_COLUMN) as $uid) {
            tournament_notify($pdo, (int)$uid, 'tournament_result', 'Чемпион определён', '«' . $t['title'] . '» выиграл(а) ' . $champName . '.', $t, 'champion');
        }
    }
    $pdo->prepare("UPDATE tournaments SET status='finished',finished_at=NOW(),champion_id=? WHERE id=?")->execute([$championId, $id]);
    tournament_log($pdo, $id, 'finish', ['user_id' => $championId]);
}

/* ───────────── Отмена ───────────── */

function tournament_cancel(PDO $pdo, array $t, string $reason, ?int $adminId = null, ?string $adminName = null): void
{
    $id = (int)$t['id'];
    // Идущие турнирные столы закрываются без результата
    $rooms = $pdo->prepare("SELECT gr.id FROM tournament_matches m JOIN game_rooms gr ON gr.id=m.room_id WHERE m.tournament_id=? AND gr.status IN ('waiting','playing')");
    $rooms->execute([$id]);
    foreach ($rooms->fetchAll(PDO::FETCH_COLUMN) as $roomId) {
        $pdo->prepare("UPDATE game_rooms SET status='cancelled',current_player_id=NULL,finish_reason='tournament_cancelled',finished_at=NOW() WHERE id=? AND status IN ('waiting','playing')")->execute([(int)$roomId]);
    }
    $pdo->prepare("UPDATE tournament_matches SET status='finished',result_reason='cancelled',finished_at=NOW() WHERE tournament_id=? AND status<>'finished'")->execute([$id]);
    // Взнос возвращается всем, в том числе уже выбывшим: турнир не состоялся.
    // Кто успел получить приз за место, получает только разницу до взноса.
    $entries = $pdo->prepare("SELECT * FROM tournament_entries WHERE tournament_id=? AND status IN ('registered','checked_in','playing','eliminated') FOR UPDATE");
    $entries->execute([$id]);
    foreach ($entries->fetchAll() as $e) {
        $active = in_array((string)$e['status'], ['registered', 'checked_in', 'playing'], true);
        $due = max(0, (int)$e['fee_paid'] - (int)$e['prize_coins']);
        $fee = tournament_refund_entry($pdo, $t, $e, $active ? 'refunded' : (string)$e['status'], 'Турнир отменён', $due);
        $tail = '';
        if ((int)$e['prize_coins'] > 0) {
            $tail = $fee > 0 ? ' Возвращено ' . number_format($fee, 0, ',', ' ') . ', приз за место остаётся у вас.' : ' Приз за место остаётся у вас.';
        } elseif ($fee > 0 && mb_strpos($reason, 'возвращ') === false) {
            $tail = ' Взнос возвращён.';
        }
        tournament_notify($pdo, (int)$e['user_id'], 'tournament_cancel', 'Турнир отменён', '«' . $t['title'] . '»: ' . $reason . $tail, $t, 'cancel');
    }
    // Взносы вернулись, поэтому комиссия с отменённого турнира не берётся
    $pdo->prepare("UPDATE tournaments SET status='cancelled',cancel_reason=?,rake_total=0,finished_at=NOW() WHERE id=?")->execute([mb_substr($reason, 0, 255), $id]);
    tournament_log($pdo, $id, 'cancel', ['details' => $reason, 'admin_id' => $adminId, 'admin_name' => $adminName]);
}

/* ───────────── Матч за столом ───────────── */

function room_tournament_match(PDO $pdo, array $room, bool $lock = false): ?array
{
    if (empty($room['tournament_match_id'])) return null;
    return tournament_match($pdo, (int)$room['tournament_match_id'], $lock);
}

/** Игрок открыл турнирный стол — он на месте. */
function tournament_mark_present(PDO $pdo, array $room, int $userId): void
{
    if (empty($room['tournament_match_id']) || $room['status'] !== 'waiting') return;
    $a = $pdo->prepare('UPDATE tournament_matches SET p1_ready_at=COALESCE(p1_ready_at,NOW()) WHERE id=? AND room_id=? AND player1_id=?');
    $a->execute([(int)$room['tournament_match_id'], (int)$room['id'], $userId]);
    $b = $pdo->prepare('UPDATE tournament_matches SET p2_ready_at=COALESCE(p2_ready_at,NOW()) WHERE id=? AND room_id=? AND player2_id=?');
    $b->execute([(int)$room['tournament_match_id'], (int)$room['id'], $userId]);
    // Пришёл к столу впервые — сопернику сразу видно «на месте»
    if ($a->rowCount() + $b->rowCount() > 0) live_publish((int)$room['id']);
}

/**
 * Проверка стола в ожидании: оба на месте и отсчёт прошёл — старт; время сбора
 * вышло — победа неявкой (или оба выбывают). Возвращает true, если что-то изменилось.
 */
function tournament_check_ready_room(PDO $pdo, int $roomId): bool
{
    $own = !$pdo->inTransaction();
    try {
        if ($own) $pdo->beginTransaction();
        $stmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id=? FOR UPDATE');
        $stmt->execute([$roomId]);
        $room = $stmt->fetch();
        $m = $room ? room_tournament_match($pdo, $room, true) : null;
        if (!$room || !$m || $room['status'] !== 'waiting' || $m['status'] !== 'ready' || (int)$m['room_id'] !== $roomId) { if ($own) $pdo->commit(); return false; }
        $t = tournament_by_id($pdo, (int)$m['tournament_id']);
        $now = time();
        $r1 = $m['p1_ready_at'] ? strtotime((string)$m['p1_ready_at']) : 0;
        $r2 = $m['p2_ready_at'] ? strtotime((string)$m['p2_ready_at']) : 0;
        $changed = false;
        if ($r1 && $r2 && $now >= max($r1, $r2) + TOURNAMENT_START_COUNTDOWN) {
            start_waiting_room($pdo, $room);
            $pdo->prepare("UPDATE tournament_matches SET status='playing',started_at=COALESCE(started_at,NOW()) WHERE id=?")->execute([(int)$m['id']]);
            $changed = true;
        } elseif ($now >= strtotime((string)$m['ready_deadline_at']) && !($r1 && $r2)) {
            $pdo->prepare("UPDATE game_rooms SET status='cancelled',current_player_id=NULL,finish_reason='no_show',finished_at=NOW() WHERE id=?")->execute([$roomId]);
            $present = $r1 ? (int)$m['player1_id'] : ($r2 ? (int)$m['player2_id'] : null);
            $absent = [];
            if (!$r1) $absent[] = (int)$m['player1_id'];
            if (!$r2) $absent[] = (int)$m['player2_id'];
            foreach ($absent as $uid) change_user_rating($pdo, $uid, -10);
            if ($present) {
                tournament_match_result($pdo, $t, $m, $present, $absent[0], 'no_show');
            } else {
                tournament_finish_match($pdo, $t, $m, null, null, 'no_show_both');
            }
            $changed = true;
        }
        if ($own) $pdo->commit();
        return $changed;
    } catch (Throwable $e) {
        if ($own && $pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

/**
 * Итог одной игры матча. В серии до 2 побед ведётся счёт и открывается следующая
 * игра; иначе матч закрывается. Тех. поражение (неявка, сдача, пропуски, судья)
 * заканчивает весь матч сразу.
 */
function tournament_match_result(PDO $pdo, array $t, array $m, int $winnerId, int $loserId, string $reason, array $scores = []): void
{
    $winsCol = $winnerId === (int)$m['player1_id'] ? 'wins1' : 'wins2';
    $pdo->prepare("UPDATE tournament_matches SET $winsCol=$winsCol+1 WHERE id=?")->execute([(int)$m['id']]);
    $m = tournament_match($pdo, (int)$m['id'], true);
    $need = (int)$m['best_of'] === 3 ? 2 : 1;
    $won = max((int)$m['wins1'], (int)$m['wins2']);
    $orderedScores = $scores ? [$scores[(int)$m['player1_id']] ?? null, $scores[(int)$m['player2_id']] ?? null] : [];
    if ($reason === 'normal' && $won < $need) {
        // Следующая игра серии: первым ходит тот, кто в прошлой игре ходил вторым
        $seat = $pdo->prepare('SELECT user_id FROM game_players WHERE room_id=? AND seat_no=2');
        $seat->execute([(int)$m['room_id']]);
        tournament_open_match_room($pdo, $t, $m, (int)$m['game_no'] + 1, (int)$seat->fetchColumn() ?: null);
        return;
    }
    tournament_finish_match($pdo, $t, $m, $winnerId, $loserId, $reason, $orderedScores);
}

/** Вызывается из finish_room / finish_room_by_forfeit, когда турнирный стол закончен. */
function tournament_on_room_finished(PDO $pdo, int $roomId, ?int $winnerId, string $reason): void
{
    $stmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id=?');
    $stmt->execute([$roomId]);
    $room = $stmt->fetch();
    $m = $room ? room_tournament_match($pdo, $room, true) : null;
    if (!$m || $m['status'] === 'finished' || (int)$m['room_id'] !== $roomId) return;
    $t = tournament_by_id($pdo, (int)$m['tournament_id']);
    if (!$t || $t['status'] !== 'running') return;
    $p1 = (int)$m['player1_id'];
    $p2 = (int)$m['player2_id'];
    if (!$winnerId || !in_array($winnerId, [$p1, $p2], true)) {
        // Без победителя (так не должно быть) — переигровка
        tournament_open_match_room($pdo, $t, $m, (int)$m['game_no']);
        return;
    }
    $loserId = $winnerId === $p1 ? $p2 : $p1;
    $scoresStmt = $pdo->prepare('SELECT user_id,total_score FROM game_players WHERE room_id=?');
    $scoresStmt->execute([$roomId]);
    $scores = [];
    foreach ($scoresStmt->fetchAll() as $row) $scores[(int)$row['user_id']] = (int)$row['total_score'];
    tournament_match_result($pdo, $t, $m, $winnerId, $loserId, $reason, $scores);
}

/** Стол матча закрыт админом через раздел «Игровые столы» — матч переигрывается. */
function tournament_on_room_cancelled(PDO $pdo, int $roomId): void
{
    $stmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id=?');
    $stmt->execute([$roomId]);
    $room = $stmt->fetch();
    $m = $room ? room_tournament_match($pdo, $room, true) : null;
    if (!$m || $m['status'] === 'finished' || (int)$m['room_id'] !== $roomId) return;
    $t = tournament_by_id($pdo, (int)$m['tournament_id']);
    if (!$t || $t['status'] !== 'running') return;
    tournament_log($pdo, (int)$t['id'], 'replay', ['match_id' => (int)$m['id'], 'details' => 'Стол закрыт администратором']);
    tournament_open_match_room($pdo, $t, $m, (int)$m['game_no']);
}

/**
 * Тех. поражение за столом: сдача или пропуски ходов. Игрок покидает стол, у
 * соперника — победа; штрафы обычных столов не применяются (взнос уже в турнире).
 */
function tournament_forfeit_player(PDO $pdo, array $room, int $userId, string $reason): void
{
    $m = room_tournament_match($pdo, $room, true);
    if (!$m) throw new RuntimeException('Это не турнирный стол.');
    if ($room['status'] === 'waiting') {
        $t = tournament_by_id($pdo, (int)$m['tournament_id']);
        $other = $userId === (int)$m['player1_id'] ? (int)$m['player2_id'] : (int)$m['player1_id'];
        $pdo->prepare("UPDATE game_rooms SET status='cancelled',current_player_id=NULL,finish_reason=?,finished_at=NOW() WHERE id=?")->execute([$reason, (int)$room['id']]);
        tournament_match_result($pdo, $t, $m, $other, $userId, $reason);
        return;
    }
    if ($room['status'] !== 'playing') return;
    $pdo->prepare('UPDATE game_players SET left_at=NOW() WHERE room_id=? AND user_id=? AND left_at IS NULL')->execute([(int)$room['id'], $userId]);
    $pdo->prepare('UPDATE users SET losses=losses+1 WHERE id=?')->execute([$userId]);
    change_user_rating($pdo, $userId, match_reward_value(-5, $room));
    $pdo->prepare('UPDATE game_rooms SET finish_reason=? WHERE id=?')->execute([$reason, (int)$room['id']]);
    finish_room_by_forfeit($pdo, (int)$room['id'], $reason);
}

/** После автохода: 3 автохода подряд в турнире — тех. поражение. */
function tournament_check_afk(PDO $pdo, array $room, int $userId): bool
{
    if (empty($room['tournament_match_id'])) return false;
    $stmt = $pdo->prepare('SELECT auto_scored FROM game_round_scores WHERE room_id=? AND user_id=? ORDER BY round_no DESC LIMIT ' . TOURNAMENT_AFK_LIMIT);
    $stmt->execute([(int)$room['id'], $userId]);
    $last = array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
    if (count($last) < TOURNAMENT_AFK_LIMIT || in_array(0, $last, true)) return false;
    tournament_forfeit_player($pdo, $room, $userId, 'afk');
    return true;
}

/* ───────────── Перебой ───────────── */

/** Номер перебоя (1, 2, 3) для раунда, или 0 — обычный раунд. */
function tournament_tiebreak_no(array $room, int $round): int
{
    $plan = count(classic_category_plan($room));
    return $round > $plan ? $round - $plan : 0;
}

/**
 * Все сыграли последний раунд. Для турнирного стола решаем: нужен перебой или
 * можно подводить итог. Возвращает true, если начат перебой.
 */
function tournament_room_needs_tiebreak(PDO $pdo, array $room, int $round): bool
{
    if (empty($room['tournament_match_id']) || !room_uses_classic_rules($room)) return false;
    $players = $pdo->prepare('SELECT user_id,total_score FROM game_players WHERE room_id=? AND left_at IS NULL');
    $players->execute([(int)$room['id']]);
    $rows = $players->fetchAll();
    if (count($rows) !== 2) return false;
    $tb = tournament_tiebreak_no($room, $round);
    if ($tb === 0) {
        return (int)$rows[0]['total_score'] === (int)$rows[1]['total_score'];
    }
    if ($tb >= TOURNAMENT_TIEBREAK_LIMIT) return false;
    $pts = $pdo->prepare('SELECT user_id,points FROM game_round_scores WHERE room_id=? AND round_no=?');
    $pts->execute([(int)$room['id'], $round]);
    $points = array_map('intval', array_column($pts->fetchAll(), 'points'));
    return count($points) === 2 && $points[0] === $points[1];
}

/**
 * Победитель турнирного стола: больше очков; при равенстве — последний
 * перебой с разницей, затем покерная часть, затем посев.
 */
function tournament_room_winner(PDO $pdo, array $room): ?int
{
    $players = $pdo->prepare('SELECT user_id,total_score FROM game_players WHERE room_id=? AND left_at IS NULL ORDER BY total_score DESC');
    $players->execute([(int)$room['id']]);
    $rows = $players->fetchAll();
    if (!$rows) return null;
    if (count($rows) === 1 || (int)$rows[0]['total_score'] !== (int)$rows[1]['total_score']) return (int)$rows[0]['user_id'];
    $a = (int)$rows[0]['user_id'];
    $b = (int)$rows[1]['user_id'];
    $tb = $pdo->prepare("SELECT round_no,user_id,points FROM game_round_scores WHERE room_id=? AND stage_key='tiebreak' ORDER BY round_no DESC");
    $tb->execute([(int)$room['id']]);
    $byRound = [];
    foreach ($tb->fetchAll() as $row) $byRound[(int)$row['round_no']][(int)$row['user_id']] = (int)$row['points'];
    foreach ($byRound as $pts) {
        if (isset($pts[$a], $pts[$b]) && $pts[$a] !== $pts[$b]) return $pts[$a] > $pts[$b] ? $a : $b;
    }
    $poker = $pdo->prepare("SELECT user_id,COALESCE(SUM(points),0) s FROM game_round_scores WHERE room_id=? AND stage_key='poker' GROUP BY user_id");
    $poker->execute([(int)$room['id']]);
    $sums = [];
    foreach ($poker->fetchAll() as $row) $sums[(int)$row['user_id']] = (int)$row['s'];
    if (($sums[$a] ?? 0) !== ($sums[$b] ?? 0)) return ($sums[$a] ?? 0) > ($sums[$b] ?? 0) ? $a : $b;
    $m = room_tournament_match($pdo, $room);
    if ($m) {
        $seedA = $a === (int)$m['player1_id'] ? (int)$m['seed1'] : (int)$m['seed2'];
        $seedB = $b === (int)$m['player1_id'] ? (int)$m['seed1'] : (int)$m['seed2'];
        if ($seedA && $seedB && $seedA !== $seedB) return $seedA < $seedB ? $a : $b;
    }
    return $a;
}

/* ───────────── Шаблоны: быстрые турниры и повторяющиеся Кубки ───────────── */

function tournament_from_template(PDO $pdo, array $tpl, string $status, string $startsAt, ?string $regOpens = null): int
{
    $pdo->prepare(
        'INSERT INTO tournaments (title,description,format,registration_opens_at,starts_at,max_players,min_players,entry_fee,prize_coins,reward_dice,rake_percent,
          match_rounds,final_best_of,turn_seconds,checkin_minutes,min_rating,accent_color,is_featured,status,template_id,special_prizes,prize_region)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
    )->execute([
        $tpl['title'], $tpl['description'], $tpl['format'], $regOpens, $startsAt, (int)$tpl['max_players'],
        $tpl['format'] === 'sitgo' ? (int)$tpl['max_players'] : max(2, (int)$tpl['min_players']),
        (int)$tpl['entry_fee'], (int)$tpl['prize_coins'], (int)$tpl['reward_dice'], (int)$tpl['rake_percent'],
        (int)$tpl['match_rounds'], (int)$tpl['final_best_of'], (int)$tpl['turn_seconds'], (int)$tpl['checkin_minutes'],
        (int)$tpl['min_rating'], $tpl['accent_color'], (int)$tpl['is_featured'], $status, (int)$tpl['id'],
        $tpl['special_prizes'] ?? null, (string)($tpl['prize_region'] ?? ''),
    ]);
    return (int)$pdo->lastInsertId();
}

/** У каждого активного шаблона быстрого турнира всегда один открытый турнир. */
function tournament_spawn_sitgo(PDO $pdo, int $templateId): void
{
    $tpl = $pdo->prepare("SELECT * FROM tournament_templates WHERE id=? AND is_active=1 AND format='sitgo' FOR UPDATE");
    $tpl->execute([$templateId]);
    $row = $tpl->fetch();
    if (!$row) return;
    $open = $pdo->prepare("SELECT COUNT(*) FROM tournaments WHERE template_id=? AND status='registration'");
    $open->execute([$templateId]);
    if ((int)$open->fetchColumn() > 0) return;
    tournament_from_template($pdo, $row, 'registration', date('Y-m-d H:i:s', time() + 86400 * 365));
}

/** Ближайшее время старта повторяющегося Кубка (по дням недели и времени шаблона). */
function tournament_template_next_start(array $tpl, int $from): ?int
{
    $time = preg_match('/^(\d{1,2}):(\d{2})/', (string)$tpl['schedule_time'], $mm) ? [(int)$mm[1], (int)$mm[2]] : [21, 0];
    $days = array_filter(array_map('intval', explode(',', (string)$tpl['schedule_days'])));
    if (!$days) $days = [1, 2, 3, 4, 5, 6, 7];
    for ($d = 0; $d <= 7; $d++) {
        $ts = mktime($time[0], $time[1], 0, (int)date('n', $from), (int)date('j', $from) + $d, (int)date('Y', $from));
        if ($ts > $from && in_array((int)date('N', $ts), $days, true)) return $ts;
    }
    return null;
}

function tournament_spawn_templates(PDO $pdo): void
{
    $rows = $pdo->query('SELECT * FROM tournament_templates WHERE is_active=1')->fetchAll();
    foreach ($rows as $tpl) {
        try {
            $pdo->beginTransaction();
            if ($tpl['format'] === 'sitgo') {
                tournament_spawn_sitgo($pdo, (int)$tpl['id']);
            } else {
                $next = tournament_template_next_start($tpl, time());
                $publish = max(1, (int)$tpl['publish_hours']) * 3600;
                if ($next && $next - time() <= $publish) {
                    $exists = $pdo->prepare('SELECT COUNT(*) FROM tournaments WHERE template_id=? AND starts_at=?');
                    $exists->execute([(int)$tpl['id'], date('Y-m-d H:i:s', $next)]);
                    if ((int)$exists->fetchColumn() === 0) tournament_from_template($pdo, $tpl, 'registration', date('Y-m-d H:i:s', $next));
                }
            }
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
        }
    }
}

/* ───────────── Тик ───────────── */

/** Один тик за раз на весь сервер: атомарно «забираем» отметку времени в settings. */
function tournament_tick_claim(PDO $pdo, int $everySeconds): bool
{
    $now = time();
    $stmt = $pdo->prepare('SELECT setting_value FROM settings WHERE setting_key=?');
    $stmt->execute(['tournament_tick_at']);
    $last = $stmt->fetchColumn();
    if ($last === false) {
        $pdo->prepare('INSERT IGNORE INTO settings (setting_key,setting_value) VALUES (?,?)')->execute(['tournament_tick_at', (string)$now]);
        return true;
    }
    if ($now - (int)$last < $everySeconds) return false;
    $claim = $pdo->prepare('UPDATE settings SET setting_value=? WHERE setting_key=? AND setting_value=?');
    $claim->execute([(string)$now, 'tournament_tick_at', (string)$last]);
    return $claim->rowCount() === 1;
}

/**
 * Двигает все турниры: время, отметка, старт, неявки, зависшие матчи, шаблоны.
 * Вызывается из cron.php раз в минуту и «по пути» из запросов игроков (не чаще раза в 4 с).
 */
function tournaments_tick(bool $force = false): array
{
    $pdo = db();
    $out = ['steps' => 0, 'rooms' => 0];
    try {
        if (!$force && !tournament_tick_claim($pdo, 4)) return $out;
    } catch (Throwable $e) { return $out; }
    try { banned_players_sweep($pdo); } catch (Throwable $e) { error_log('banned sweep: ' . $e->getMessage()); }
    tournament_spawn_templates($pdo);
    $ids = $pdo->query("SELECT id FROM tournaments WHERE status IN ('announced','registration','checkin','running')")->fetchAll(PDO::FETCH_COLUMN);
    foreach ($ids as $id) {
        try { if (tournament_step($pdo, (int)$id)) $out['steps']++; } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); error_log('tournament step ' . $id . ': ' . $e->getMessage()); }
        try { $out['rooms'] += tournament_process_rooms($pdo, (int)$id); } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); error_log('tournament rooms ' . $id . ': ' . $e->getMessage()); }
    }
    return $out;
}

function tournament_step(PDO $pdo, int $id): bool
{
    $pdo->beginTransaction();
    $t = tournament_by_id($pdo, $id, true);
    if (!$t) { $pdo->commit(); return false; }
    $now = time();
    $starts = strtotime((string)$t['starts_at']);
    $changed = false;
    switch ($t['status']) {
        case 'announced':
            if (!$t['registration_opens_at'] || strtotime((string)$t['registration_opens_at']) <= $now) {
                $pdo->prepare("UPDATE tournaments SET status='registration' WHERE id=?")->execute([$id]);
                $changed = true;
            }
            break;
        case 'registration':
            if ($t['format'] === 'sitgo') {
                $idle = $pdo->prepare("SELECT e.* FROM tournament_entries e JOIN users u ON u.id=e.user_id WHERE e.tournament_id=? AND e.status='registered' AND (u.last_seen IS NULL OR u.last_seen < ?) FOR UPDATE");
                $idle->execute([$id, date('Y-m-d H:i:s', $now - TOURNAMENT_SITGO_IDLE)]);
                foreach ($idle->fetchAll() as $e) {
                    tournament_refund_entry($pdo, $t, $e, 'withdrawn', 'Игрок ушёл до старта');
                    tournament_notify($pdo, (int)$e['user_id'], 'tournament_cancel', 'Запись снята', 'Вы ушли с сайта до старта «' . $t['title'] . '». Взнос возвращён.', $t, 'idle' . $now);
                    $changed = true;
                }
                break;
            }
            if ($now >= $starts) { tournament_start($pdo, $t); $changed = true; break; }
            if ($now >= $starts - (int)$t['checkin_minutes'] * 60) {
                $pdo->prepare("UPDATE tournaments SET status='checkin' WHERE id=?")->execute([$id]);
                $list = $pdo->prepare("SELECT user_id FROM tournament_entries WHERE tournament_id=? AND status='registered'");
                $list->execute([$id]);
                foreach ($list->fetchAll(PDO::FETCH_COLUMN) as $uid) {
                    tournament_notify($pdo, (int)$uid, 'tournament_checkin', 'Отметьтесь в турнире', '«' . $t['title'] . '» стартует в ' . date('H:i', $starts) . '. ' . ((int)$t['entry_fee'] > 0 ? 'Без отметки взнос вернётся, но сыграть не получится.' : 'Без отметки сыграть не получится.'), $t, 'checkin');
                }
                $changed = true;
            }
            break;
        case 'checkin':
            if ($now >= $starts) { tournament_start($pdo, $t); $changed = true; }
            break;
    }
    $pdo->commit();
    return $changed;
}

/** Столы идущего турнира: старт/неявки, зависшие матчи, страховка «стол закончен, а матч нет». */
function tournament_process_rooms(PDO $pdo, int $id): int
{
    // Страховка: матч, у которого уже известны обе стороны, но стол не создан
    $pending = $pdo->prepare("SELECT m.id FROM tournament_matches m JOIN tournaments t ON t.id=m.tournament_id WHERE m.tournament_id=? AND t.status='running' AND m.status='pending' AND (m.round_no=1 OR m.feeders_done>=2)");
    $pending->execute([$id]);
    foreach ($pending->fetchAll(PDO::FETCH_COLUMN) as $matchId) {
        $pdo->beginTransaction();
        try {
            $t = tournament_by_id($pdo, $id);
            if ($t && $t['status'] === 'running') tournament_resolve_match($pdo, $t, (int)$matchId);
            $pdo->commit();
        } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); }
    }
    $stmt = $pdo->prepare("SELECT m.id,m.room_id,m.status,m.started_at,m.stuck_flagged,gr.status room_status,gr.winner_id,gr.finish_reason
        FROM tournament_matches m JOIN tournaments t ON t.id=m.tournament_id LEFT JOIN game_rooms gr ON gr.id=m.room_id
        WHERE m.tournament_id=? AND t.status='running' AND m.status IN ('ready','playing')");
    $stmt->execute([$id]);
    $n = 0;
    foreach ($stmt->fetchAll() as $row) {
        if (!$row['room_id']) continue;
        if ($row['status'] === 'ready') {
            if (tournament_check_ready_room($pdo, (int)$row['room_id'])) $n++;
            continue;
        }
        if ($row['room_status'] === 'playing') {
            try { process_expired_game_turn($pdo, (int)$row['room_id']); } catch (Throwable $ignored) {}
            if (!(int)$row['stuck_flagged'] && $row['started_at'] && strtotime((string)$row['started_at']) < time() - TOURNAMENT_STUCK_MINUTES * 60) {
                $pdo->prepare('UPDATE tournament_matches SET stuck_flagged=1 WHERE id=?')->execute([(int)$row['id']]);
                tournament_log($pdo, $id, 'stuck', ['match_id' => (int)$row['id'], 'details' => 'Матч идёт больше ' . TOURNAMENT_STUCK_MINUTES . ' минут']);
            }
        } elseif (in_array($row['room_status'], ['finished', 'cancelled'], true)) {
            // Стол закрыт, а матч — нет (например, сбой посреди обработки): доводим.
            $pdo->beginTransaction();
            try {
                $lock = $pdo->prepare('SELECT id FROM game_rooms WHERE id=? FOR UPDATE');
                $lock->execute([(int)$row['room_id']]);
                if ($row['room_status'] === 'finished') tournament_on_room_finished($pdo, (int)$row['room_id'], $row['winner_id'] ? (int)$row['winner_id'] : null, (string)$row['finish_reason'] === 'abandonment' ? 'surrender' : 'normal');
                else tournament_on_room_cancelled($pdo, (int)$row['room_id']);
                $pdo->commit();
                $n++;
            } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); }
        }
    }
    return $n;
}

/* ───────────── Состояние для страницы турнира ───────────── */

function tournament_public_state(PDO $pdo, array $t, int $userId): array
{
    $id = (int)$t['id'];
    $entriesStmt = $pdo->prepare(
        'SELECT e.*,u.username,u.rating,u.level,u.nickname_color,u.nickname_color_secondary,u.nickname_color_tertiary,u.nickname_effect,u.nickname_style_id
         FROM tournament_entries e JOIN users u ON u.id=e.user_id WHERE e.tournament_id=? ORDER BY e.seed IS NULL, e.seed, e.joined_at'
    );
    $entriesStmt->execute([$id]);
    $entries = $entriesStmt->fetchAll();
    $byUser = [];
    foreach ($entries as $e) $byUser[(int)$e['user_id']] = $e;
    $mine = $byUser[$userId] ?? null;
    $name = static fn(?int $uid): ?array => $uid && isset($byUser[$uid]) ? ['id' => $uid, 'name' => (string)$byUser[$uid]['username'], 'seed' => $byUser[$uid]['seed'] !== null ? (int)$byUser[$uid]['seed'] : null, 'style' => user_nickname_style($byUser[$uid])] : null;

    $rounds = [];
    $roundsTotal = (int)$t['bracket_size'] > 0 ? tournament_bracket_rounds((int)$t['bracket_size']) : 0;
    $myMatch = null;
    if ($roundsTotal > 0) {
        $mStmt = $pdo->prepare('SELECT m.*,gr.current_round room_round,gr.status room_status FROM tournament_matches m LEFT JOIN game_rooms gr ON gr.id=m.room_id WHERE m.tournament_id=? ORDER BY m.round_no,m.slot_no');
        $mStmt->execute([$id]);
        foreach ($mStmt->fetchAll() as $m) {
            $r = (int)$m['round_no'];
            $live = null;
            if ($m['status'] === 'playing' && $m['room_id']) {
                $sc = $pdo->prepare('SELECT user_id,total_score FROM game_players WHERE room_id=?');
                $sc->execute([(int)$m['room_id']]);
                $live = [];
                foreach ($sc->fetchAll() as $row) $live[(int)$row['user_id']] = (int)$row['total_score'];
            }
            $p1 = $m['player1_id'] ? (int)$m['player1_id'] : null;
            $p2 = $m['player2_id'] ? (int)$m['player2_id'] : null;
            $item = [
                'id' => (int)$m['id'], 'round' => $r, 'slot' => (int)$m['slot_no'], 'status' => (string)$m['status'],
                'reason' => (string)$m['result_reason'], 'reason_label' => tournament_reason_label((string)$m['result_reason']),
                'p1' => $name($p1), 'p2' => $name($p2), 'winner' => $m['winner_id'] ? (int)$m['winner_id'] : null,
                'score1' => $live ? ($live[$p1] ?? null) : ($m['score1'] !== null ? (int)$m['score1'] : null),
                'score2' => $live ? ($live[$p2] ?? null) : ($m['score2'] !== null ? (int)$m['score2'] : null),
                'best_of' => (int)$m['best_of'], 'wins1' => (int)$m['wins1'], 'wins2' => (int)$m['wins2'], 'game_no' => (int)$m['game_no'],
                'room_round' => $m['status'] === 'playing' ? (int)$m['room_round'] : null,
                'mine' => $userId > 0 && ($p1 === $userId || $p2 === $userId),
                'watch' => $m['status'] === 'playing' && $m['room_status'] === 'playing' && $userId > 0 && $p1 !== $userId && $p2 !== $userId && spectators_enabled() ? (int)$m['room_id'] : null,
            ];
            if ($item['mine'] && in_array($m['status'], ['ready', 'playing'], true)) {
                $myMatch = $item + ['room_id' => (int)$m['room_id'], 'deadline' => $m['ready_deadline_at'] ? date(DATE_ATOM, strtotime((string)$m['ready_deadline_at'])) : null, 'stage' => tournament_round_name($r, $roundsTotal)];
            }
            $rounds[$r]['name'] = tournament_round_name($r, $roundsTotal);
            $rounds[$r]['short'] = tournament_round_short($r, $roundsTotal);
            $rounds[$r]['matches'][] = $item;
        }
    }

    // Мой путь: что делать сейчас
    $path = ['kind' => 'none', 'title' => '', 'text' => ''];
    $now = time();
    $status = (string)$t['status'];
    if ($mine) {
        $es = (string)$mine['status'];
        if ($myMatch && $myMatch['status'] === 'ready') {
            $rival = $myMatch['p1'] && $myMatch['p1']['id'] !== $userId ? $myMatch['p1'] : $myMatch['p2'];
            $path = ['kind' => 'match', 'title' => 'Ваш матч готов', 'text' => $myMatch['stage'] . ' против ' . ($rival['name'] ?? 'соперника'), 'room_id' => $myMatch['room_id'], 'deadline' => $myMatch['deadline']];
        } elseif ($myMatch && $myMatch['status'] === 'playing') {
            $path = ['kind' => 'playing', 'title' => 'Ваш матч идёт', 'text' => $myMatch['stage'] . ($myMatch['best_of'] === 3 ? ' · счёт ' . $myMatch['wins1'] . ':' . $myMatch['wins2'] : ''), 'room_id' => $myMatch['room_id']];
        } elseif ($es === 'playing') {
            $path = ['kind' => 'waiting', 'title' => 'Вы в турнире', 'text' => 'Ждём, когда определится ваш следующий соперник.'];
        } elseif ($es === 'champion') {
            $path = ['kind' => 'champion', 'title' => 'Вы чемпион!', 'text' => tournament_entry_gifts($mine) ? 'Приз: ' . implode(', ', tournament_entry_gifts($mine)) . '.' : 'Поздравляем с победой!'];
        } elseif ($es === 'eliminated') {
            $gifts = tournament_entry_gifts($mine);
            $path = ['kind' => 'out', 'title' => 'Вы выбыли', 'text' => tournament_place_label((int)$mine['place']) . ($gifts ? ' · приз: ' . implode(', ', $gifts) : '')];
        } elseif ($es === 'registered' && $status === 'checkin') {
            $path = ['kind' => 'checkin', 'title' => 'Отметьтесь', 'text' => 'Старт в ' . date('H:i', strtotime((string)$t['starts_at'])) . '. Без отметки вы не попадёте в сетку' . ((int)$t['entry_fee'] > 0 ? ', взнос вернётся.' : '.')];
        } elseif ($es === 'registered' && $t['format'] === 'sitgo') {
            $path = ['kind' => 'queue', 'title' => 'Вы в очереди', 'text' => 'Не уходите с сайта: турнир начнётся, как только наберутся все игроки.'];
        } elseif ($es === 'registered') {
            $path = ['kind' => 'registered', 'title' => 'Вы записаны', 'text' => 'Отметка откроется в ' . date('H:i', strtotime((string)$t['starts_at']) - (int)$t['checkin_minutes'] * 60) . ', за ' . (int)$t['checkin_minutes'] . ' мин до старта.'];
        } elseif ($es === 'checked_in') {
            $path = ['kind' => 'checked', 'title' => 'Вы на месте', 'text' => 'Старт в ' . date('H:i', strtotime((string)$t['starts_at'])) . '. Первый матч появится здесь.'];
        } elseif ($es === 'disqualified') {
            $path = ['kind' => 'out', 'title' => 'Вы дисквалифицированы', 'text' => 'Решение судьи турнира.'];
        }
    }

    $taken = 0;
    foreach ($entries as $e) if (in_array($e['status'], ['registered', 'checked_in', 'playing'], true)) $taken++;
    $actions = [];
    $sitgo = $t['format'] === 'sitgo';
    $es = $mine['status'] ?? '';
    $canRegister = ($status === 'registration' || (!$sitgo && $status === 'checkin')) && !in_array($es, ['registered', 'checked_in', 'playing'], true) && $taken < (int)$t['max_players'];
    if ($canRegister) $actions[] = 'register';
    if (in_array($es, ['registered', 'checked_in'], true) && ($sitgo ? $status === 'registration' : in_array($status, ['registration', 'checkin'], true))) $actions[] = 'unregister';
    if ($es === 'registered' && $status === 'checkin' && !$sitgo) $actions[] = 'checkin';

    $filling = $sitgo && $status === 'registration';
    $scheme = tournament_scheme($t, $filling ? (int)$t['max_players'] : max($taken, (int)($t['players_count'] ?? 0), 2));
    $pool = tournament_shown_pool($pdo, $t);
    $prizeTable = in_array($status, ['running', 'finished'], true) ? (json_decode((string)$t['prize_table'], true) ?: []) : tournament_prize_table($pool, $scheme);
    $prizes = [];
    foreach ($prizeTable as $place => $amount) $prizes[] = ['place' => tournament_place_label((int)$place), 'amount' => (int)$amount, 'pct' => $scheme[(string)$place] ?? null];

    $deadline = null;
    $deadlineLabel = '';
    if ($status === 'announced' && $t['registration_opens_at']) { $deadline = strtotime((string)$t['registration_opens_at']); $deadlineLabel = 'До регистрации'; }
    elseif ($status === 'registration' && !$sitgo) { $deadline = strtotime((string)$t['starts_at']) - (int)$t['checkin_minutes'] * 60; $deadlineLabel = 'До отметки'; }
    elseif ($status === 'checkin') { $deadline = strtotime((string)$t['starts_at']); $deadlineLabel = 'До старта'; }

    $participants = [];
    foreach ($entries as $e) {
        if (in_array($e['status'], ['withdrawn'], true)) continue;
        $participants[] = [
            'id' => (int)$e['user_id'], 'name' => (string)$e['username'], 'style' => user_nickname_style($e), 'rating' => (int)$e['rating'],
            'seed' => $e['seed'] !== null ? (int)$e['seed'] : null, 'status' => (string)$e['status'],
            'place' => $e['place'] !== null ? tournament_place_label((int)$e['place']) : '', 'prize' => (int)$e['prize_coins'], 'me' => (int)$e['user_id'] === $userId,
            'prize_packs' => (int)($e['prize_packs'] ?? 0), 'prize_item' => (string)($e['prize_item'] ?? ''),
        ];
    }

    return [
        'id' => $id, 'title' => (string)$t['title'], 'description' => (string)$t['description'], 'format' => (string)$t['format'],
        'format_label' => tournament_format_label((string)$t['format']), 'status' => $status, 'status_label' => tournament_status_label($status),
        'accent' => (string)$t['accent_color'], 'starts_at' => $sitgo && $status === 'registration' ? null : date(DATE_ATOM, strtotime((string)$t['starts_at'])),
        'starts_label' => $sitgo && $status === 'registration' ? 'когда наберутся игроки' : date('d.m в H:i', strtotime((string)$t['starts_at'])),
        'deadline' => $deadline ? date(DATE_ATOM, $deadline) : null, 'deadline_label' => $deadlineLabel,
        'entry_fee' => (int)$t['entry_fee'], 'guarantee' => (int)$t['prize_coins'], 'rake' => (int)$t['rake_percent'], 'pool' => $pool, 'reward_dice' => (int)$t['reward_dice'],
        'taken' => $taken, 'max_players' => (int)$t['max_players'], 'min_players' => (int)$t['min_players'], 'min_rating' => (int)$t['min_rating'],
        'match_rounds' => (int)$t['match_rounds'], 'turn_seconds' => (int)$t['turn_seconds'], 'final_best_of' => (int)$t['final_best_of'], 'checkin_minutes' => (int)$t['checkin_minutes'],
        'ready_minutes' => (int)ceil(setting_int('tournament_ready_seconds', 180, 60, 600) / 60),
        'cancel_reason' => (string)($t['cancel_reason'] ?? ''), 'champion' => $name($t['champion_id'] ? (int)$t['champion_id'] : null),
        'rounds' => array_values($rounds), 'my_round' => $myMatch['round'] ?? null, 'path' => $path, 'actions' => $actions,
        'me' => $mine ? ['status' => (string)$mine['status'], 'place' => $mine['place'] !== null ? (int)$mine['place'] : null, 'prize' => (int)$mine['prize_coins'],
            'prize_packs' => (int)($mine['prize_packs'] ?? 0), 'prize_item' => (string)($mine['prize_item'] ?? '')] : null,
        'participants' => $participants, 'prizes' => $prizes, 'server_time' => date(DATE_ATOM, $now),
        'special' => tournament_special_public($t), 'region' => (string)($t['prize_region'] ?? ''),
        'region_label' => tournament_region_label((string)($t['prize_region'] ?? '')),
        'region_phrase' => tournament_region_phrase((string)($t['prize_region'] ?? '')),
        'claims' => $userId > 0 ? tournament_claims_for_user($pdo, $userId, $id) : [],
    ];
}

/** Особые призы для страницы и списка: подпись места, картинка, текст. */
function tournament_special_public(array $t): array
{
    return array_map(static fn(array $r): array => [
        'place' => tournament_place_label($r['place']), 'place_no' => $r['place'], 'each' => $r['place'] >= 3,
        'kind' => $r['kind'], 'title' => tournament_special_label($r), 'packs' => $r['packs'],
        'image' => $r['kind'] === 'item' ? tournament_prize_image_url($r['image']) : null,
        'days' => $r['days'], 'validity' => tournament_special_validity($r),
    ], tournament_special_prizes($t));
}

/** Готовый матч игрока — для окна «Ваш матч готов» на любой странице клуба. */
function tournament_ready_match_for_user(PDO $pdo, int $userId): ?array
{
    $stmt = $pdo->prepare(
        "SELECT m.*,t.title,t.bracket_size,t.id tid FROM tournament_matches m JOIN tournaments t ON t.id=m.tournament_id
         WHERE t.status='running' AND m.status IN ('ready','playing') AND (m.player1_id=? OR m.player2_id=?) ORDER BY m.id DESC LIMIT 1"
    );
    $stmt->execute([$userId, $userId]);
    $m = $stmt->fetch();
    if (!$m) return null;
    $rival = (int)$m['player1_id'] === $userId ? (int)$m['player2_id'] : (int)$m['player1_id'];
    $name = $pdo->prepare('SELECT username,avatar,rating,level FROM users WHERE id=?');
    $name->execute([$rival]);
    $r = $name->fetch() ?: ['username' => 'Соперник', 'rating' => 0, 'level' => 1];
    return [
        'status' => (string)$m['status'], 'room_id' => (int)$m['room_id'], 'tournament_id' => (int)$m['tid'], 'title' => (string)$m['title'],
        'stage' => tournament_round_name((int)$m['round_no'], tournament_bracket_rounds((int)$m['bracket_size'])) . ((int)$m['best_of'] === 3 ? ' · игра ' . (int)$m['game_no'] : ''),
        'deadline' => $m['ready_deadline_at'] ? date(DATE_ATOM, strtotime((string)$m['ready_deadline_at'])) : null,
        'rival' => ['name' => (string)$r['username'], 'avatar' => avatar_clean($r['avatar'] ?? ''), 'rating' => (int)$r['rating'], 'level' => (int)$r['level']],
        'my_avatar' => avatars_of([$userId])[$userId] ?? '',
        'url' => app_url('/game.php?room=' . (int)$m['room_id']),
    ];
}

/** Блок турнира для стола. */
function tournament_room_state(PDO $pdo, array $room, int $userId): ?array
{
    $m = room_tournament_match($pdo, $room);
    if (!$m) return null;
    $t = tournament_by_id($pdo, (int)$m['tournament_id']);
    if (!$t) return null;
    $rounds = tournament_bracket_rounds((int)$t['bracket_size']);
    $me = $userId === (int)$m['player1_id'] ? 1 : 2;
    $viewer = !in_array($userId, [(int)$m['player1_id'], (int)$m['player2_id']], true);
    $entry = tournament_entry($pdo, (int)$t['id'], $userId);
    $next = null;
    if ($m['status'] === 'finished' && (int)$m['winner_id'] === $userId && $m['next_match_id']) {
        $next = tournament_round_name((int)$m['round_no'] + 1, $rounds);
    }
    $tb = tournament_tiebreak_no($room, (int)$room['current_round']);
    return [
        'id' => (int)$t['id'], 'title' => (string)$t['title'], 'url' => app_url('/tournament.php?id=' . (int)$t['id']),
        'stage' => tournament_round_name((int)$m['round_no'], $rounds), 'best_of' => (int)$m['best_of'], 'game_no' => (int)$m['game_no'],
        'wins_me' => $me === 1 ? (int)$m['wins1'] : (int)$m['wins2'], 'wins_rival' => $me === 1 ? (int)$m['wins2'] : (int)$m['wins1'],
        'ready_deadline' => $m['ready_deadline_at'] && $m['status'] === 'ready' ? date(DATE_ATOM, strtotime((string)$m['ready_deadline_at'])) : null,
        'present_me' => (bool)($me === 1 ? $m['p1_ready_at'] : $m['p2_ready_at']), 'present_rival' => (bool)($me === 1 ? $m['p2_ready_at'] : $m['p1_ready_at']),
        'countdown' => TOURNAMENT_START_COUNTDOWN,
        'start_at' => $m['status'] === 'ready' && $m['p1_ready_at'] && $m['p2_ready_at'] ? date(DATE_ATOM, max(strtotime((string)$m['p1_ready_at']), strtotime((string)$m['p2_ready_at'])) + TOURNAMENT_START_COUNTDOWN) : null,
        'match_status' => (string)$m['status'], 'next_room_id' => (int)$m['room_id'] !== (int)$room['id'] && $m['status'] !== 'finished' ? (int)$m['room_id'] : null,
        'match_won' => $m['status'] === 'finished' ? (int)$m['winner_id'] === $userId : null, 'next_stage' => $next,
        'reason' => (string)$m['result_reason'], 'reason_label' => tournament_reason_label((string)$m['result_reason']),
        'place' => $entry && $entry['place'] !== null ? tournament_place_label((int)$entry['place']) : '', 'prize' => $entry ? (int)$entry['prize_coins'] : 0,
        'champion' => $entry && $entry['status'] === 'champion', 'tiebreak' => $tb,
    ] + ($viewer ? [
        // Зрителю: чей счёт серии слева и справа и кто прошёл дальше
        'viewer' => true, 'player1_id' => (int)$m['player1_id'], 'player2_id' => (int)$m['player2_id'],
        'wins1' => (int)$m['wins1'], 'wins2' => (int)$m['wins2'],
        'match_winner_id' => $m['status'] === 'finished' ? (int)$m['winner_id'] : null,
        'final' => (int)$m['round_no'] === $rounds,
    ] : []);
}

/** Трофеи игрока для профиля. */
function tournament_trophies(PDO $pdo, int $userId): array
{
    $stmt = $pdo->prepare("SELECT e.place,e.prize_coins,e.prize_packs,e.prize_item,t.id,t.title,t.finished_at FROM tournament_entries e JOIN tournaments t ON t.id=e.tournament_id
        WHERE e.user_id=? AND t.status='finished' AND e.place IS NOT NULL ORDER BY t.finished_at DESC LIMIT 30");
    $stmt->execute([$userId]);
    return $stmt->fetchAll();
}

/** Короткая подпись приза для лобби: вещь важнее монет. */
function tournament_prize_short(array $t, int $pool): string
{
    $special = tournament_special_prizes($t);
    foreach ($special as $r) if ($r['kind'] === 'item') return 'приз «' . $r['title'] . '»';
    if ($pool > 0 || !$special) return 'фонд ' . number_format($pool, 0, ',', ' ');
    return tournament_special_label($special[0]);
}

/* ───────────── Список турниров ───────────── */

/** «Идёт: полуфинал» — самый ранний незаконченный раунд. */
function tournament_current_stage(PDO $pdo, array $t): string
{
    if ($t['status'] !== 'running' || (int)$t['bracket_size'] < 2) return '';
    $stmt = $pdo->prepare("SELECT MIN(round_no) FROM tournament_matches WHERE tournament_id=? AND status<>'finished'");
    $stmt->execute([(int)$t['id']]);
    $round = (int)$stmt->fetchColumn();
    if ($round < 1) return '';
    return mb_strtolower(tournament_round_name($round, tournament_bracket_rounds((int)$t['bracket_size'])));
}

/**
 * Карточка турнира для списка: всё, что нужно, чтобы показать одну кнопку по состоянию.
 * kind: register | checkin | registered | in | full | closed | rating | soon | view
 */
function tournament_card(PDO $pdo, array $t, array $user): array
{
    $uid = (int)$user['id'];
    $entry = tournament_entry($pdo, (int)$t['id'], $uid);
    $es = $entry['status'] ?? '';
    $status = (string)$t['status'];
    $sitgo = $t['format'] === 'sitgo';
    $taken = tournament_taken($pdo, (int)$t['id']);
    $fee = (int)$t['entry_fee'];
    $button = ['kind' => 'view', 'label' => 'Открыть'];
    if (in_array($status, ['running', 'finished', 'cancelled'], true)) {
        $button = in_array($es, ['playing'], true) ? ['kind' => 'in', 'label' => 'Вы в турнире'] : ['kind' => 'view', 'label' => $status === 'cancelled' ? 'Подробнее' : 'Смотреть сетку'];
    } elseif ($es === 'registered' && $status === 'checkin' && !$sitgo) {
        $button = ['kind' => 'checkin', 'label' => 'Отметиться'];
    } elseif (in_array($es, ['registered', 'checked_in'], true)) {
        $button = ['kind' => 'registered', 'label' => $sitgo ? 'Вы в очереди' : ($es === 'checked_in' ? 'Вы отмечены' : 'Вы записаны')];
    } elseif ($status === 'announced') {
        $button = ['kind' => 'soon', 'label' => $t['registration_opens_at'] ? 'Запись с ' . date('d.m H:i', strtotime((string)$t['registration_opens_at'])) : 'Запись скоро'];
    } elseif ($taken >= (int)$t['max_players']) {
        $button = ['kind' => 'full', 'label' => 'Мест нет'];
    } elseif ((int)$user['rating'] < (int)$t['min_rating']) {
        $button = ['kind' => 'rating', 'label' => 'Нужен рейтинг ' . number_format((int)$t['min_rating'], 0, ',', ' ')];
    } elseif ($status === 'registration' || $status === 'checkin') {
        $button = ['kind' => 'register', 'label' => ($sitgo ? 'Войти' : 'Участвовать') . ($fee > 0 ? ' за ' . number_format($fee, 0, ',', ' ') : ' бесплатно')];
    }
    $canLeave = in_array($es, ['registered', 'checked_in'], true) && ($sitgo ? $status === 'registration' : in_array($status, ['registration', 'checkin'], true));
    $when = '';
    if ($status === 'running') $when = 'Идёт: ' . tournament_current_stage($pdo, $t);
    elseif ($status === 'finished') $when = 'Завершён ' . date('d.m', strtotime((string)($t['finished_at'] ?: $t['starts_at'])));
    elseif ($status === 'cancelled') $when = 'Отменён';
    elseif ($sitgo && $status === 'registration') $when = 'Старт, когда наберутся все';
    elseif ($sitgo) $when = 'Старт через минуту';
    else $when = date('d.m · H:i', strtotime((string)$t['starts_at']));
    $champion = null;
    if ($t['champion_id']) {
        $c = $pdo->prepare('SELECT username FROM users WHERE id=?');
        $c->execute([(int)$t['champion_id']]);
        $champion = (string)$c->fetchColumn();
    }
    return [
        't' => $t, 'entry' => $entry, 'taken' => $taken, 'pool' => tournament_shown_pool($pdo, $t), 'button' => $button,
        'special' => tournament_special_public($t), 'needs_region' => tournament_has_item_prize($t),
        'can_leave' => $canLeave, 'when' => $when, 'champion' => $champion,
        'starts_ts' => strtotime((string)$t['starts_at']), 'countdown' => in_array($status, ['announced', 'registration', 'checkin'], true) && !($sitgo && $status === 'registration'),
    ];
}

/**
 * Одна строка турнира в лобби с приоритетом: матч готов → отметьтесь → я в турнире →
 * LIVE → регистрация → быстрый турнир.
 */
function tournament_lobby_row(PDO $pdo, array $user): array
{
    $uid = (int)$user['id'];
    $fmt = static fn(int $n): string => number_format($n, 0, ',', ' ');
    $match = tournament_ready_match_for_user($pdo, $uid);
    if ($match) {
        return ['title' => $match['status'] === 'ready' ? 'Ваш матч готов!' : 'Ваш турнирный матч идёт', 'sub' => $match['stage'] . ' против ' . $match['rival']['name'], 'url' => $match['url'], 'tag' => $match['status'] === 'ready' ? 'gold' : 'live', 'tag_text' => $match['status'] === 'ready' ? 'К столу' : 'LIVE', 'hot' => true];
    }
    $stmt = $pdo->prepare("SELECT t.*,e.status es FROM tournament_entries e JOIN tournaments t ON t.id=e.tournament_id WHERE e.user_id=? AND (
        (t.status='checkin' AND t.format='cup' AND e.status='registered') OR (t.status='running' AND e.status='playing') OR (t.status IN ('registration','checkin') AND e.status IN ('registered','checked_in')))
        ORDER BY FIELD(t.status,'checkin','running','registration'), t.starts_at LIMIT 1");
    $stmt->execute([$uid]);
    $mine = $stmt->fetch();
    if ($mine) {
        $url = '/tournament.php?id=' . (int)$mine['id'];
        if ($mine['status'] === 'checkin' && $mine['es'] === 'registered') return ['title' => 'Отметьтесь в турнире', 'sub' => $mine['title'] . ' · старт в ' . date('H:i', strtotime((string)$mine['starts_at'])), 'url' => $url, 'tag' => 'gold', 'tag_text' => 'Отметка', 'hot' => true];
        if ($mine['status'] === 'running') return ['title' => $mine['title'], 'sub' => 'Вы в турнире · ' . tournament_current_stage($pdo, $mine), 'url' => $url, 'tag' => 'live', 'tag_text' => 'LIVE', 'hot' => false];
        $sub = $mine['format'] === 'sitgo' ? 'Вы в очереди · ' . tournament_taken($pdo, (int)$mine['id']) . ' из ' . (int)$mine['max_players'] : 'Вы записаны · старт ' . date('d.m в H:i', strtotime((string)$mine['starts_at']));
        return ['title' => $mine['title'], 'sub' => $sub, 'url' => $url, 'tag' => 'green', 'tag_text' => 'Вы в игре', 'hot' => false];
    }
    $live = $pdo->query("SELECT * FROM tournaments WHERE status='running' AND format='cup' ORDER BY is_featured DESC, started_at DESC LIMIT 1")->fetch();
    if ($live) return ['title' => $live['title'], 'sub' => 'Идёт: ' . tournament_current_stage($pdo, $live) . ' · ' . tournament_prize_short($live, (int)$live['prize_pool']), 'url' => '/tournament.php?id=' . (int)$live['id'], 'tag' => 'live', 'tag_text' => 'LIVE', 'hot' => false];
    $next = $pdo->query("SELECT * FROM tournaments WHERE status IN ('announced','registration','checkin') AND format='cup' ORDER BY is_featured DESC, starts_at LIMIT 1")->fetch();
    if ($next) {
        $soon = strtotime((string)$next['starts_at']) - time() < 3600;
        return ['title' => $next['title'], 'sub' => 'Старт ' . date('d.m в H:i', strtotime((string)$next['starts_at'])) . ' · ' . tournament_prize_short($next, tournament_live_pool($pdo, $next)), 'url' => '/tournament.php?id=' . (int)$next['id'], 'tag' => $soon ? 'gold' : '', 'tag_text' => $soon ? 'Скоро' : '', 'hot' => false];
    }
    $sitgo = $pdo->query("SELECT * FROM tournaments WHERE status='registration' AND format='sitgo' ORDER BY max_players LIMIT 1")->fetch();
    if ($sitgo) {
        $taken = tournament_taken($pdo, (int)$sitgo['id']);
        return ['title' => 'Быстрый турнир', 'sub' => $sitgo['title'] . ' · ' . $taken . ' из ' . (int)$sitgo['max_players'] . ' · взнос ' . $fmt((int)$sitgo['entry_fee']), 'url' => '/tournaments.php', 'tag' => '', 'tag_text' => '', 'hot' => false];
    }
    return ['title' => 'Турниры', 'sub' => 'Новых турниров пока нет', 'url' => '/tournaments.php', 'tag' => '', 'tag_text' => '', 'hot' => false];
}
