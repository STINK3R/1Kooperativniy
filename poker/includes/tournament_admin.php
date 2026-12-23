<?php
declare(strict_types=1);

/**
 * Администрирование турниров.
 *
 * Вызывается из админки Кооператива через внутренний мост internal/admin_api.php:
 * её бэкенд обращается к php-fpm напрямую, снаружи этот путь закрыт. Здесь нет
 * сессии и пользователя игры — действия подписываются именем админа Кооператива.
 *
 * Каждое действие — одна транзакция; деньги двигают только функции движка
 * (tournaments.php), которые идемпотентны и пишут журнал.
 */

const TADMIN_EDITABLE_ALWAYS = ['title', 'description', 'accent_color', 'is_featured'];

function tadmin_fail(string $message): never
{
    throw new RuntimeException($message);
}

function tadmin_int($value, int $min, int $max, string $label): int
{
    if ($value === null || $value === '' || !is_numeric($value)) tadmin_fail('Поле «' . $label . '» должно быть числом.');
    $n = (int)$value;
    if ($n < $min || $n > $max) tadmin_fail('Поле «' . $label . '»: от ' . number_format($min, 0, ',', ' ') . ' до ' . number_format($max, 0, ',', ' ') . '.');
    return $n;
}

/** Дата из поля формы (местное время сервера, «2026-12-20T21:00») → «Y-m-d H:i:s». */
function tadmin_datetime($value, string $label, bool $required): ?string
{
    $raw = trim((string)$value);
    if ($raw === '') {
        if ($required) tadmin_fail('Укажите «' . $label . '».');
        return null;
    }
    $ts = strtotime(str_replace('T', ' ', $raw));
    if ($ts === false) tadmin_fail('Поле «' . $label . '»: неверная дата.');
    return date('Y-m-d H:i:s', $ts);
}

function tadmin_local($value): ?string
{
    return $value ? date('Y-m-d\TH:i', strtotime((string)$value)) : null;
}

function tadmin_iso($value): ?string
{
    return $value ? date(DATE_ATOM, strtotime((string)$value)) : null;
}

function tadmin_names(PDO $pdo, array $ids): array
{
    $ids = array_values(array_unique(array_filter(array_map('intval', $ids))));
    if (!$ids) return [];
    $stmt = $pdo->prepare('SELECT id,username,rating FROM users WHERE id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
    $stmt->execute($ids);
    $out = [];
    foreach ($stmt->fetchAll() as $row) $out[(int)$row['id']] = ['id' => (int)$row['id'], 'name' => (string)$row['username'], 'rating' => (int)$row['rating']];
    return $out;
}

/** Своя схема призов из формы: {"1":50,"2":30,"3":10}. Пусто — стандартная по числу игроков. */
function tadmin_scheme($value): ?string
{
    if ($value === null || $value === '' || $value === []) return null;
    $raw = is_array($value) ? $value : json_decode((string)$value, true);
    if (!is_array($raw)) tadmin_fail('Схема призов: неверный формат.');
    $clean = [];
    foreach ($raw as $place => $pct) {
        if ($pct === '' || $pct === null) continue;
        $place = (int)$place;
        if (!in_array($place, [1, 2, 3, 5, 9], true)) tadmin_fail('Схема призов: места задаются группами 1, 2, 3–4, 5–8, 9–16.');
        $pct = round((float)$pct, 2);
        if ($pct < 0 || $pct > 100) tadmin_fail('Схема призов: доля от 0 до 100%.');
        if ($pct > 0) $clean[(string)$place] = $pct;
    }
    if (!$clean) return null;
    if (!isset($clean['1'])) tadmin_fail('Схема призов: у 1 места должна быть доля.');
    $total = tournament_scheme_total($clean);
    if (abs($total - 100) > 0.01) tadmin_fail('Схема призов: сумма долей с учётом числа мест должна быть 100%, сейчас ' . rtrim(rtrim(number_format($total, 2, '.', ''), '0'), '.') . '%.');
    ksort($clean, SORT_NUMERIC);
    return json_encode($clean);
}

function tadmin_accent($value): string
{
    $accent = strtoupper(trim((string)$value));
    return preg_match('/^#[0-9A-F]{6}$/', $accent) ? $accent : '#E6BE68';
}

/* ───────────── Чтение ───────────── */

function tadmin_row(PDO $pdo, array $t): array
{
    $counts = $pdo->prepare("SELECT SUM(status IN ('registered','checked_in','playing','eliminated','champion','disqualified')) taken, SUM(status='checked_in') checked FROM tournament_entries WHERE tournament_id=?");
    $counts->execute([(int)$t['id']]);
    $c = $counts->fetch() ?: [];
    $champion = $t['champion_id'] ? (tadmin_names($pdo, [(int)$t['champion_id']])[(int)$t['champion_id']]['name'] ?? null) : null;
    return [
        'id' => (int)$t['id'], 'title' => (string)$t['title'], 'format' => (string)$t['format'],
        'format_label' => tournament_format_label((string)$t['format']),
        'status' => (string)$t['status'], 'status_label' => tournament_status_label((string)$t['status']),
        'starts_at' => tadmin_iso($t['starts_at']), 'taken' => (int)($c['taken'] ?? 0), 'checked_in' => (int)($c['checked'] ?? 0),
        'max_players' => (int)$t['max_players'], 'min_players' => (int)$t['min_players'],
        'entry_fee' => (int)$t['entry_fee'], 'guarantee' => (int)$t['prize_coins'], 'pool' => tournament_live_pool($pdo, $t),
        'accent_color' => (string)$t['accent_color'], 'is_featured' => (bool)$t['is_featured'],
        'template_id' => $t['template_id'] ? (int)$t['template_id'] : null, 'champion' => $champion,
        'cancel_reason' => $t['cancel_reason'] ? (string)$t['cancel_reason'] : null,
        'stage' => $t['status'] === 'running' ? tournament_current_stage($pdo, $t) : '',
        'special_label' => tadmin_special_label($t), 'prize_region' => (string)$t['prize_region'],
    ];
}

/** Призы для формы админки: с адресом картинки для превью. */
function tadmin_special_form(array $t): array
{
    return array_map(static fn(array $r): array => $r + ['image_url' => $r['image'] ? tournament_prize_image_url($r['image']) : null], tournament_special_prizes($t));
}

function tadmin_special_label(array $t): string
{
    $rows = tournament_special_prizes($t);
    if (!$rows) return '';
    $first = $rows[0];
    return tournament_place_label($first['place']) . ': ' . tournament_special_label($first) . (count($rows) > 1 ? ' и ещё ' . (count($rows) - 1) : '');
}

/** Доставка призов: заявки победителей с контактами. */
function tadmin_claims(PDO $pdo, string $status): array
{
    $where = isset(TOURNAMENT_CLAIM_STATUSES[$status]) ? 'WHERE c.status=?' : "WHERE c.status IN ('contacts','ready','sent')";
    $stmt = $pdo->prepare("SELECT c.*,u.username,t.title tournament_title FROM tournament_prize_claims c JOIN users u ON u.id=c.user_id JOIN tournaments t ON t.id=c.tournament_id
        $where ORDER BY FIELD(c.status,'ready','contacts','sent','delivered','refused','expired'), c.id DESC LIMIT 200");
    $stmt->execute(isset(TOURNAMENT_CLAIM_STATUSES[$status]) ? [$status] : []);
    $rows = array_map(static fn(array $c): array => tournament_claim_public($c) + [
        'user_id' => (int)$c['user_id'], 'user' => (string)$c['username'], 'tournament' => (string)$c['tournament_title'],
        'created_at' => tadmin_iso($c['created_at']), 'contacts_at' => tadmin_iso($c['contacts_at']), 'sent_at' => tadmin_iso($c['sent_at']),
        'closed_at' => tadmin_iso($c['closed_at']), 'wiped' => $c['wiped_at'] !== null,
        'overdue' => tournament_claim_overdue($c),
    ], $stmt->fetchAll());
    $counts = [];
    foreach ($pdo->query('SELECT status,COUNT(*) n FROM tournament_prize_claims GROUP BY status') as $r) $counts[(string)$r['status']] = (int)$r['n'];
    return ['claims' => $rows, 'counts' => $counts, 'statuses' => TOURNAMENT_CLAIM_STATUSES];
}

function tadmin_settings(): array
{
    return [
        'tournament_ready_seconds' => setting_int('tournament_ready_seconds', 180, 60, 600),
        'tournament_bonus_1' => setting_int('tournament_bonus_1', 40, 0, 1000),
        'tournament_bonus_2' => setting_int('tournament_bonus_2', 25, 0, 1000),
        'tournament_bonus_3' => setting_int('tournament_bonus_3', 15, 0, 1000),
        'tournament_bonus_5' => setting_int('tournament_bonus_5', 5, 0, 1000),
        'sitgo_prize_daily_limit' => setting_int('sitgo_prize_daily_limit', 5, 1, 100),
        'sitgo_rated_daily_limit' => setting_int('sitgo_rated_daily_limit', 3, 0, 100),
        'last_tick' => (int)setting('tournament_tick_at', '0') ?: null,
        'last_cron' => tadmin_last_cron(),
    ];
}

function tadmin_last_cron(): ?string
{
    try {
        $row = db()->query("SELECT MAX(last_run_at) FROM cron_runs")->fetchColumn();
        return $row ? tadmin_iso($row) : null;
    } catch (Throwable $e) {
        return null;
    }
}

/** «Требует внимания»: зависшие матчи, частые неявки, подозрительные матчи и пары. */
function tadmin_attention(PDO $pdo): array
{
    $items = [];
    $week = date('Y-m-d H:i:s', time() - 7 * 86400);

    $stuck = $pdo->query("SELECT m.id,m.tournament_id,m.room_id,m.round_no,m.started_at,t.title,t.bracket_size FROM tournament_matches m JOIN tournaments t ON t.id=m.tournament_id
        WHERE m.stuck_flagged=1 AND m.status IN ('ready','playing') AND t.status='running' ORDER BY m.started_at LIMIT 30")->fetchAll();
    foreach ($stuck as $m) {
        $stage = tournament_round_name((int)$m['round_no'], tournament_bracket_rounds((int)$m['bracket_size']));
        $minutes = $m['started_at'] ? (int)floor((time() - strtotime((string)$m['started_at'])) / 60) : 0;
        $items[] = ['kind' => 'stuck', 'tournament_id' => (int)$m['tournament_id'], 'match_id' => (int)$m['id'], 'room_id' => $m['room_id'] ? (int)$m['room_id'] : null,
            'title' => 'Матч идёт ' . $minutes . ' мин', 'text' => $m['title'] . ' · ' . $stage];
    }

    // Неявки: проигравший по неявке или оба при «неявке обоих»
    $stmt = $pdo->prepare("SELECT uid, COUNT(*) n FROM (
            SELECT loser_id uid FROM tournament_matches WHERE result_reason='no_show' AND finished_at>=? AND loser_id IS NOT NULL
            UNION ALL SELECT player1_id FROM tournament_matches WHERE result_reason='no_show_both' AND finished_at>=? AND player1_id IS NOT NULL
            UNION ALL SELECT player2_id FROM tournament_matches WHERE result_reason='no_show_both' AND finished_at>=? AND player2_id IS NOT NULL
        ) x GROUP BY uid HAVING n>=2 ORDER BY n DESC LIMIT 30");
    $stmt->execute([$week, $week, $week]);
    $rows = $stmt->fetchAll();
    $names = tadmin_names($pdo, array_column($rows, 'uid'));
    foreach ($rows as $r) {
        $items[] = ['kind' => 'no_show', 'user_id' => (int)$r['uid'], 'title' => ($names[(int)$r['uid']]['name'] ?? 'Игрок') . ': ' . 'неявок за неделю ' . (int)$r['n'],
            'text' => 'Возможно, записывается и не играет. Рейтинг за неявку уже снят.'];
    }

    // Матчи, где проигравший отдал 2+ хода автоматом (возможный слив)
    $stmt = $pdo->prepare("SELECT m.id,m.tournament_id,m.round_no,m.loser_id,m.winner_id,t.title,t.bracket_size,
            (SELECT COUNT(*) FROM game_round_scores s JOIN game_rooms gr ON gr.id=s.room_id WHERE gr.tournament_match_id=m.id AND s.user_id=m.loser_id AND s.auto_scored=1) autos
        FROM tournament_matches m JOIN tournaments t ON t.id=m.tournament_id
        WHERE m.status='finished' AND m.result_reason IN ('normal','afk') AND m.finished_at>=? AND m.loser_id IS NOT NULL
        HAVING autos>=2 ORDER BY m.finished_at DESC LIMIT 30");
    $stmt->execute([$week]);
    $rows = $stmt->fetchAll();
    $names = tadmin_names($pdo, array_merge(array_column($rows, 'loser_id'), array_column($rows, 'winner_id')));
    foreach ($rows as $r) {
        $items[] = ['kind' => 'auto', 'tournament_id' => (int)$r['tournament_id'], 'match_id' => (int)$r['id'],
            'title' => ($names[(int)$r['loser_id']]['name'] ?? 'Игрок') . ' пропустил ' . (int)$r['autos'] . ' хода',
            'text' => $r['title'] . ' · ' . tournament_round_name((int)$r['round_no'], tournament_bracket_rounds((int)$r['bracket_size'])) . ' · проиграл ' . ($names[(int)$r['winner_id']]['name'] ?? 'сопернику')];
    }

    // Призы-вещи: адрес получен — пора отправлять; адрес не указан неделю — напомнить
    $rows = $pdo->query("SELECT c.id,c.tournament_id,c.prize_title,c.status,c.created_at,u.username FROM tournament_prize_claims c JOIN users u ON u.id=c.user_id
        WHERE c.status='ready' OR (c.status='contacts' AND c.created_at < NOW() - INTERVAL 7 DAY) ORDER BY c.id LIMIT 30")->fetchAll();
    foreach ($rows as $r) {
        $items[] = ['kind' => 'claim', 'tournament_id' => (int)$r['tournament_id'], 'claim_id' => (int)$r['id'],
            'title' => $r['status'] === 'ready' ? 'Отправьте приз «' . $r['prize_title'] . '»' : $r['username'] . ': адрес не указан уже неделю',
            'text' => $r['status'] === 'ready' ? 'Победитель ' . $r['username'] . ' указал адрес. Раздел «Доставка».' : '«' . $r['prize_title'] . '» · напишите победителю или закройте заявку.'];
    }

    // Пары, которые часто встречаются в турнирах (3+ раза за неделю)
    $stmt = $pdo->prepare("SELECT LEAST(player1_id,player2_id) a, GREATEST(player1_id,player2_id) b, COUNT(*) n
        FROM tournament_matches WHERE status='finished' AND player1_id IS NOT NULL AND player2_id IS NOT NULL AND finished_at>=?
        GROUP BY a,b HAVING n>=3 ORDER BY n DESC LIMIT 20");
    $stmt->execute([$week]);
    $rows = $stmt->fetchAll();
    $names = tadmin_names($pdo, array_merge(array_column($rows, 'a'), array_column($rows, 'b')));
    foreach ($rows as $r) {
        $items[] = ['kind' => 'pair', 'title' => ($names[(int)$r['a']]['name'] ?? '?') . ' и ' . ($names[(int)$r['b']]['name'] ?? '?'),
            'text' => 'Сыграли между собой ' . (int)$r['n'] . ' турнирных матча за неделю.'];
    }

    // Два аккаунта с одного адреса в одном турнире
    $rows = $pdo->query("SELECT e1.tournament_id, e1.user_id a, e2.user_id b, t.title FROM tournament_entries e1
        JOIN tournament_entries e2 ON e2.tournament_id=e1.tournament_id AND e2.reg_ip=e1.reg_ip AND e2.user_id>e1.user_id
        JOIN tournaments t ON t.id=e1.tournament_id
        WHERE e1.reg_ip IS NOT NULL AND t.status IN ('registration','checkin','running')
          AND e1.status IN ('registered','checked_in','playing') AND e2.status IN ('registered','checked_in','playing') LIMIT 20")->fetchAll();
    $names = tadmin_names($pdo, array_merge(array_column($rows, 'a'), array_column($rows, 'b')));
    foreach ($rows as $r) {
        $items[] = ['kind' => 'same_ip', 'tournament_id' => (int)$r['tournament_id'],
            'title' => ($names[(int)$r['a']]['name'] ?? '?') . ' и ' . ($names[(int)$r['b']]['name'] ?? '?') . ': один адрес',
            'text' => $r['title'] . ' · это может быть общий адрес мобильного оператора, проверьте вручную.'];
    }
    return $items;
}

function tadmin_list(PDO $pdo): array
{
    $active = $pdo->query("SELECT * FROM tournaments WHERE status IN ('draft','announced','registration','checkin','running')
        ORDER BY FIELD(status,'running','checkin','registration','announced','draft'), starts_at LIMIT 100")->fetchAll();
    $done = $pdo->query("SELECT * FROM tournaments WHERE status IN ('finished','cancelled') ORDER BY COALESCE(finished_at,starts_at) DESC LIMIT 60")->fetchAll();
    $templates = $pdo->query('SELECT * FROM tournament_templates ORDER BY format DESC, id')->fetchAll();
    $tplOut = [];
    foreach ($templates as $tpl) {
        $used = $pdo->prepare('SELECT COUNT(*) FROM tournaments WHERE template_id=?');
        $used->execute([(int)$tpl['id']]);
        $tplOut[] = tadmin_template_out($tpl) + ['used' => (int)$used->fetchColumn()];
    }
    return [
        'active' => array_map(static fn(array $t): array => tadmin_row($pdo, $t), $active),
        'archive' => array_map(static fn(array $t): array => tadmin_row($pdo, $t), $done),
        'templates' => $tplOut,
        'settings' => tadmin_settings(),
        'attention' => tadmin_attention($pdo),
        'claims_open' => (int)$pdo->query("SELECT COUNT(*) FROM tournament_prize_claims WHERE status IN ('contacts','ready','sent')")->fetchColumn(),
        'server_time' => date(DATE_ATOM),
    ];
}

function tadmin_template_out(array $tpl): array
{
    return [
        'id' => (int)$tpl['id'], 'title' => (string)$tpl['title'], 'description' => (string)$tpl['description'],
        'format' => (string)$tpl['format'], 'max_players' => (int)$tpl['max_players'], 'min_players' => (int)$tpl['min_players'],
        'entry_fee' => (int)$tpl['entry_fee'], 'prize_coins' => (int)$tpl['prize_coins'], 'reward_dice' => (int)$tpl['reward_dice'],
        'rake_percent' => (int)$tpl['rake_percent'], 'match_rounds' => (int)$tpl['match_rounds'], 'final_best_of' => (int)$tpl['final_best_of'],
        'turn_seconds' => (int)$tpl['turn_seconds'], 'checkin_minutes' => (int)$tpl['checkin_minutes'], 'min_rating' => (int)$tpl['min_rating'],
        'accent_color' => (string)$tpl['accent_color'], 'is_featured' => (bool)$tpl['is_featured'],
        'schedule_days' => array_values(array_filter(array_map('intval', explode(',', (string)$tpl['schedule_days'])))),
        'schedule_time' => (string)$tpl['schedule_time'], 'publish_hours' => (int)$tpl['publish_hours'], 'is_active' => (bool)$tpl['is_active'],
        'special_prizes' => tadmin_special_form($tpl), 'prize_region' => (string)($tpl['prize_region'] ?? ''),
        'special_label' => tadmin_special_label($tpl),
    ];
}

/** Какие поля уже нельзя менять: после старта — всё, кроме оформления; после первого взноса — деньги и размеры. */
function tadmin_locked_fields(PDO $pdo, array $t): array
{
    $all = ['format', 'starts_at', 'registration_opens_at', 'min_players', 'max_players', 'checkin_minutes', 'match_rounds', 'final_best_of',
        'turn_seconds', 'entry_fee', 'prize_coins', 'reward_dice', 'rake_percent', 'prize_scheme', 'min_rating', 'special_prizes', 'prize_region'];
    if (!in_array((string)$t['status'], ['draft', 'announced', 'registration'], true) || (string)$t['format'] === 'sitgo') return $all;
    $locked = ['format'];
    // Записавшиеся шли за этими условиями: взнос и призы-вещи после первой записи не меняются
    if (tournament_taken($pdo, (int)$t['id']) > 0) $locked = array_merge($locked, ['entry_fee', 'rake_percent', 'min_rating', 'special_prizes', 'prize_region']);
    return $locked;
}

function tadmin_detail(PDO $pdo, int $id): array
{
    $t = tournament_by_id($pdo, $id);
    if (!$t) tadmin_fail('Турнир не найден.');
    $rounds = $t['bracket_size'] ? tournament_bracket_rounds((int)$t['bracket_size']) : 0;

    $entries = $pdo->prepare('SELECT e.*,u.username,u.rating,u.is_banned FROM tournament_entries e JOIN users u ON u.id=e.user_id WHERE e.tournament_id=? ORDER BY e.seed IS NULL, e.seed, e.joined_at');
    $entries->execute([$id]);
    $entryRows = [];
    foreach ($entries->fetchAll() as $e) {
        $entryRows[] = [
            'user_id' => (int)$e['user_id'], 'name' => (string)$e['username'], 'rating' => (int)$e['rating'], 'banned' => (bool)$e['is_banned'],
            'status' => (string)$e['status'], 'seed' => $e['seed'] !== null ? (int)$e['seed'] : null,
            'place' => $e['place'] ? (int)$e['place'] : null, 'place_label' => tournament_place_label($e['place'] ? (int)$e['place'] : null),
            'fee_paid' => (int)$e['fee_paid'], 'refund' => (int)$e['refund_coins'], 'prize' => (int)$e['prize_coins'], 'prize_dice' => (int)$e['prize_dice'],
            'prize_packs' => (int)$e['prize_packs'], 'prize_item' => (string)($e['prize_item'] ?? ''),
            'checked_in_at' => tadmin_iso($e['checked_in_at']), 'joined_at' => tadmin_iso($e['joined_at'] ?? null),
        ];
    }

    $matches = $pdo->prepare('SELECT m.*,gr.status room_status,gr.current_round room_round,gr.total_rounds room_rounds FROM tournament_matches m LEFT JOIN game_rooms gr ON gr.id=m.room_id WHERE m.tournament_id=? ORDER BY m.round_no,m.slot_no');
    $matches->execute([$id]);
    $mRows = $matches->fetchAll();
    $names = tadmin_names($pdo, array_merge(array_column($mRows, 'player1_id'), array_column($mRows, 'player2_id')));
    $byRound = [];
    foreach ($mRows as $m) {
        $side = static fn($uid, $seed) => $uid ? ['id' => (int)$uid, 'name' => $names[(int)$uid]['name'] ?? '?', 'seed' => $seed !== null ? (int)$seed : null] : null;
        $byRound[(int)$m['round_no']][] = [
            'id' => (int)$m['id'], 'round' => (int)$m['round_no'], 'slot' => (int)$m['slot_no'], 'status' => (string)$m['status'],
            'p1' => $side($m['player1_id'], $m['seed1']), 'p2' => $side($m['player2_id'], $m['seed2']),
            'winner_id' => $m['winner_id'] ? (int)$m['winner_id'] : null, 'reason' => (string)$m['result_reason'],
            'reason_label' => tournament_reason_label((string)$m['result_reason']),
            'score1' => $m['score1'] !== null ? (int)$m['score1'] : null, 'score2' => $m['score2'] !== null ? (int)$m['score2'] : null,
            'best_of' => (int)$m['best_of'], 'wins1' => (int)$m['wins1'], 'wins2' => (int)$m['wins2'], 'game_no' => (int)$m['game_no'],
            'room_id' => $m['room_id'] ? (int)$m['room_id'] : null, 'room_status' => $m['room_status'] ? (string)$m['room_status'] : null,
            'room_round' => $m['room_round'] !== null ? (int)$m['room_round'] : null, 'room_rounds' => $m['room_rounds'] !== null ? (int)$m['room_rounds'] : null,
            'ready_deadline' => $m['status'] === 'ready' ? tadmin_iso($m['ready_deadline_at']) : null,
            'started_at' => tadmin_iso($m['started_at']), 'stuck' => (bool)$m['stuck_flagged'],
        ];
    }
    $roundsOut = [];
    foreach ($byRound as $r => $list) $roundsOut[] = ['name' => tournament_round_name((int)$r, $rounds), 'matches' => $list];

    $log = $pdo->prepare('SELECT l.*,u.username FROM tournament_log l LEFT JOIN users u ON u.id=l.user_id WHERE l.tournament_id=? ORDER BY l.id DESC LIMIT 300');
    $log->execute([$id]);
    $logRows = array_map(static fn(array $l): array => [
        'id' => (int)$l['id'], 'event' => (string)$l['event'], 'user' => $l['username'] ? (string)$l['username'] : null,
        'match_id' => $l['match_id'] ? (int)$l['match_id'] : null, 'amount' => (int)$l['amount'], 'details' => (string)$l['details'],
        'admin' => $l['admin_name'] ? (string)$l['admin_name'] : null, 'at' => tadmin_iso($l['created_at']),
    ], $log->fetchAll());

    $form = [];
    foreach (['title', 'description', 'format', 'min_players', 'max_players', 'checkin_minutes', 'match_rounds', 'final_best_of', 'turn_seconds',
        'entry_fee', 'prize_coins', 'reward_dice', 'rake_percent', 'min_rating', 'accent_color'] as $k) $form[$k] = in_array($k, ['title', 'description', 'format', 'accent_color'], true) ? (string)$t[$k] : (int)$t[$k];
    $form['is_featured'] = (bool)$t['is_featured'];
    $form['starts_at'] = tadmin_local($t['starts_at']);
    $form['registration_opens_at'] = tadmin_local($t['registration_opens_at']);
    $form['prize_scheme'] = $t['prize_scheme'] ? (json_decode((string)$t['prize_scheme'], true) ?: null) : null;
    $form['special_prizes'] = tadmin_special_form($t);
    $form['prize_region'] = (string)$t['prize_region'];

    return [
        'tournament' => tadmin_row($pdo, $t) + ['started_at' => tadmin_iso($t['started_at']), 'finished_at' => tadmin_iso($t['finished_at']), 'bracket_size' => (int)$t['bracket_size'], 'players_count' => (int)$t['players_count']],
        'form' => $form,
        'locked' => tadmin_locked_fields($pdo, $t),
        'entries' => $entryRows,
        'rounds' => $roundsOut,
        'log' => $logRows,
        'report' => tadmin_report($pdo, $t),
        'actions' => tadmin_available_actions($pdo, $t),
        'public_url' => '/tournament.php?id=' . $id,
    ];
}

/** Денежный отчёт: взносы + гарантия = выплаты + комиссия + возвраты (+ невыплаченное при отмене). */
function tadmin_report(PDO $pdo, array $t): array
{
    $id = (int)$t['id'];
    $sum = $pdo->prepare('SELECT COALESCE(SUM(fee_paid),0) fees, COALESCE(SUM(refund_coins),0) refunds, COALESCE(SUM(prize_coins),0) prizes, COALESCE(SUM(prize_dice),0) dice FROM tournament_entries WHERE tournament_id=?');
    $sum->execute([$id]);
    $s = $sum->fetch();
    $byPlace = $pdo->prepare('SELECT place, COUNT(*) players, SUM(prize_coins) total FROM tournament_entries WHERE tournament_id=? AND place IS NOT NULL GROUP BY place ORDER BY place');
    $byPlace->execute([$id]);
    $places = array_map(static fn(array $r): array => ['place' => (int)$r['place'], 'label' => tournament_place_label((int)$r['place']), 'players' => (int)$r['players'], 'total' => (int)$r['total']], $byPlace->fetchAll());
    $started = in_array((string)$t['status'], ['running', 'finished'], true) || ((string)$t['status'] === 'cancelled' && $t['started_at']);
    $guarantee = $started ? (int)$t['prize_coins'] : 0;
    $fees = (int)$s['fees'];
    $rake = (int)$t['rake_total'];
    $refunds = (int)$s['refunds'];
    $payouts = (int)$s['prizes'];
    $in = $fees + $guarantee;
    $out = $payouts + $rake + $refunds;
    $unpaid = $in - $out;
    $held = in_array((string)$t['status'], ['registration', 'checkin', 'announced', 'draft'], true) ? $fees - $refunds : 0;
    if ((string)$t['status'] === 'cancelled') {
        // Сходится, когда каждому вернули ровно взнос минус уже выплаченный приз
        $check = $pdo->prepare("SELECT COUNT(*) FROM tournament_entries WHERE tournament_id=? AND status IN ('refunded','eliminated') AND refund_coins <> GREATEST(0, CAST(fee_paid AS SIGNED) - CAST(prize_coins AS SIGNED))");
        $check->execute([$id]);
        $ok = (int)$check->fetchColumn() === 0;
    } else {
        $ok = (string)$t['status'] === 'finished' ? $unpaid === 0 : true;
    }
    return [
        'fees' => $fees, 'guarantee' => $guarantee, 'rake' => $rake, 'refunds' => $refunds, 'payouts' => $payouts, 'dice' => (int)$s['dice'],
        'pool' => (int)$t['prize_pool'], 'places' => $places, 'in' => $in, 'out' => $out,
        'unpaid' => in_array((string)$t['status'], ['finished', 'cancelled'], true) ? $unpaid : null,
        'in_progress' => $held, 'balanced' => $ok,
        'note' => match ((string)$t['status']) {
            'finished' => $unpaid === 0 ? 'Сходится до монеты: взносы и гарантия = выплаты + комиссия + возвраты.' : 'Расхождение ' . number_format($unpaid, 0, ',', ' ') . ' монет — проверьте журнал.',
            'cancelled' => 'Турнир отменён: взносы возвращены всем, комиссия не взята. Кто успел получить приз за место, получил только разницу до взноса.'
                . ($unpaid >= 0 ? ' Гарантия клуба не потрачена (' . number_format($unpaid, 0, ',', ' ') . ').' : ' Призы выбывших превысили их взносы: клуб доплатил ' . number_format(-$unpaid, 0, ',', ' ') . '.'),
            'running' => 'Турнир идёт: выплаты начисляются по мере выбывания.',
            default => 'До старта взносы лежат в турнире (' . number_format($held, 0, ',', ' ') . ' монет); при отмене вернутся полностью.',
        },
    ];
}

function tadmin_available_actions(PDO $pdo, array $t): array
{
    $status = (string)$t['status'];
    $checked = (int)$pdo->query("SELECT COUNT(*) FROM tournament_entries WHERE tournament_id=" . (int)$t['id'] . " AND status='checked_in'")->fetchColumn();
    return [
        'publish' => $status === 'draft',
        'start_now' => $status === 'checkin' && $t['format'] !== 'sitgo' ? ['allowed' => $checked >= max(2, (int)$t['min_players']), 'checked' => $checked, 'min' => max(2, (int)$t['min_players'])] : null,
        'cancel' => in_array($status, ['draft', 'announced', 'registration', 'checkin', 'running'], true),
        'judge' => $status === 'running',
        'kick' => in_array($status, ['announced', 'registration', 'checkin'], true),
    ];
}

/* ───────────── Создание и правка ───────────── */

function tadmin_values(array $in, bool $sitgo): array
{
    $v = [];
    $v['title'] = mb_substr(trim((string)($in['title'] ?? '')), 0, 100);
    if ($v['title'] === '') tadmin_fail('Укажите название.');
    $v['description'] = mb_substr(trim((string)($in['description'] ?? '')), 0, 255);
    $v['max_players'] = tadmin_int($in['max_players'] ?? null, 2, 64, 'Максимум игроков');
    $v['min_players'] = $sitgo ? $v['max_players'] : tadmin_int($in['min_players'] ?? null, 2, 64, 'Минимум игроков');
    if ($v['min_players'] > $v['max_players']) tadmin_fail('Минимум игроков больше максимума.');
    $v['checkin_minutes'] = tadmin_int($in['checkin_minutes'] ?? 15, 5, 60, 'Отметка, минут');
    $v['match_rounds'] = (int)($in['match_rounds'] ?? 12) === 6 ? 6 : 12;
    $v['final_best_of'] = (int)($in['final_best_of'] ?? 1) === 3 ? 3 : 1;
    $v['turn_seconds'] = tadmin_int($in['turn_seconds'] ?? 45, 15, 120, 'Время на ход');
    $v['entry_fee'] = tadmin_int($in['entry_fee'] ?? 0, 0, 10_000_000, 'Взнос');
    $v['prize_coins'] = tadmin_int($in['prize_coins'] ?? 0, 0, 100_000_000, 'Гарантия клуба');
    $v['reward_dice'] = tadmin_int($in['reward_dice'] ?? 0, 0, 1_000_000, 'Кости победителю');
    $v['rake_percent'] = tadmin_int($in['rake_percent'] ?? 10, 0, 50, 'Комиссия');
    $v['min_rating'] = tadmin_int($in['min_rating'] ?? 0, 0, 1_000_000, 'Минимальный рейтинг');
    $v['accent_color'] = tadmin_accent($in['accent_color'] ?? '');
    $v['is_featured'] = !empty($in['is_featured']) ? 1 : 0;
    $v['prize_scheme'] = tadmin_scheme($in['prize_scheme'] ?? null);
    if (!empty($in['__special_locked'])) {
        // Призы уже заблокированы (есть записавшиеся) — берём как есть, без повторной проверки
        $v['special_prizes'] = $in['special_prizes'] ?? null;
        $v['prize_region'] = (string)($in['prize_region'] ?? '');
    } else {
        [$v['special_prizes'], $v['prize_region']] = tournament_special_validate($in['special_prizes'] ?? null, (string)($in['prize_region'] ?? ''));
    }
    if ($v['entry_fee'] === 0 && $v['prize_coins'] === 0 && $v['special_prizes'] === null) tadmin_fail('Нужен взнос, гарантия клуба или приз — иначе играть не за что.');
    return $v;
}

/** Создать или изменить Кубок. Быстрые турниры создаются только из шаблонов. */
function tadmin_save(PDO $pdo, array $in, string $admin): array
{
    unset($in['__special_locked']); // служебный флаг — только изнутри, не из запроса
    $id = (int)($in['id'] ?? 0);
    if ($id === 0) {
        $v = tadmin_values($in, false);
        $v['starts_at'] = tadmin_datetime($in['starts_at'] ?? '', 'Старт', true);
        $v['registration_opens_at'] = tadmin_datetime($in['registration_opens_at'] ?? '', 'Регистрация с', false);
        if (strtotime($v['starts_at']) < time() + $v['checkin_minutes'] * 60 + 300) tadmin_fail('Старт должен быть хотя бы на ' . ($v['checkin_minutes'] + 5) . ' минут позже текущего времени: сначала идёт регистрация и отметка.');
        if ($v['registration_opens_at'] && strtotime($v['registration_opens_at']) >= strtotime($v['starts_at'])) tadmin_fail('Регистрация должна открыться раньше старта.');
        $publish = !empty($in['publish']);
        $status = !$publish ? 'draft' : ($v['registration_opens_at'] && strtotime($v['registration_opens_at']) > time() ? 'announced' : 'registration');
        $pdo->prepare('INSERT INTO tournaments (title,description,format,registration_opens_at,starts_at,max_players,min_players,checkin_minutes,match_rounds,final_best_of,turn_seconds,
                entry_fee,prize_coins,reward_dice,rake_percent,prize_scheme,min_rating,accent_color,is_featured,status,special_prizes,prize_region)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([$v['title'], $v['description'], 'cup', $v['registration_opens_at'], $v['starts_at'], $v['max_players'], $v['min_players'], $v['checkin_minutes'],
                $v['match_rounds'], $v['final_best_of'], $v['turn_seconds'], $v['entry_fee'], $v['prize_coins'], $v['reward_dice'], $v['rake_percent'],
                $v['prize_scheme'], $v['min_rating'], $v['accent_color'], $v['is_featured'], $status, $v['special_prizes'], $v['prize_region']]);
        $newId = (int)$pdo->lastInsertId();
        tournament_log($pdo, $newId, 'admin_create', ['details' => $publish ? 'Создан и опубликован' : 'Создан черновик', 'admin_name' => $admin]);
        return ['id' => $newId, 'message' => $publish ? 'Кубок опубликован.' : 'Черновик сохранён. Опубликуйте, когда будет готов.'];
    }

    $t = tournament_by_id($pdo, $id, true);
    if (!$t) tadmin_fail('Турнир не найден.');
    if (in_array((string)$t['status'], ['finished', 'cancelled'], true)) tadmin_fail('Завершённый турнир не редактируется.');
    $locked = tadmin_locked_fields($pdo, $t);
    $changes = [];
    $set = [];
    $params = [];
    $title = mb_substr(trim((string)($in['title'] ?? $t['title'])), 0, 100);
    if ($title === '') tadmin_fail('Укажите название.');
    $cosmetic = ['title' => $title, 'description' => mb_substr(trim((string)($in['description'] ?? $t['description'])), 0, 255),
        'accent_color' => tadmin_accent($in['accent_color'] ?? $t['accent_color']), 'is_featured' => !empty($in['is_featured']) ? 1 : 0];
    foreach ($cosmetic as $k => $val) {
        if ((string)$val !== (string)$t[$k]) { $set[] = "$k=?"; $params[] = $val; $changes[] = $k; }
    }
    $editable = in_array((string)$t['status'], ['draft', 'announced', 'registration'], true) && (string)$t['format'] !== 'sitgo';
    if ($editable) {
        // Заблокированные поля берутся из турнира, чтобы их проверка не мешала сохранить остальное
        foreach ($locked as $k) if (array_key_exists($k, $t)) $in[$k] = $t[$k];
        if (in_array('special_prizes', $locked, true)) $in['__special_locked'] = true;
        $v = tadmin_values(['title' => $title] + $in, false);
        $v['starts_at'] = tadmin_datetime($in['starts_at'] ?? '', 'Старт', true);
        $v['registration_opens_at'] = tadmin_datetime($in['registration_opens_at'] ?? '', 'Регистрация с', false);
        if ($v['registration_opens_at'] && strtotime($v['registration_opens_at']) >= strtotime($v['starts_at'])) tadmin_fail('Регистрация должна открыться раньше старта.');
        $taken = tournament_taken($pdo, $id);
        if ($v['max_players'] < $taken) tadmin_fail('Уже записано ' . $taken . ' — максимум не может быть меньше.');
        if ($v['starts_at'] !== (string)$t['starts_at'] && strtotime($v['starts_at']) < time() + $v['checkin_minutes'] * 60 + 60) tadmin_fail('Новый старт слишком близко: отметка должна успеть пройти.');
        foreach (['starts_at', 'registration_opens_at', 'min_players', 'max_players', 'checkin_minutes', 'match_rounds', 'final_best_of', 'turn_seconds',
            'entry_fee', 'prize_coins', 'reward_dice', 'rake_percent', 'prize_scheme', 'min_rating', 'special_prizes', 'prize_region'] as $k) {
            if (in_array($k, $locked, true)) continue;
            $old = $t[$k] === null ? null : (string)$t[$k];
            $new = $v[$k] === null ? null : (string)$v[$k];
            if ($old !== $new) { $set[] = "$k=?"; $params[] = $v[$k]; $changes[] = $k; }
        }
    }
    if (!$set) return ['id' => $id, 'message' => 'Изменений нет.'];
    $params[] = $id;
    $pdo->prepare('UPDATE tournaments SET ' . implode(',', $set) . ' WHERE id=?')->execute($params);
    tournament_log($pdo, $id, 'admin_edit', ['details' => 'Изменено: ' . implode(', ', $changes), 'admin_name' => $admin]);
    return ['id' => $id, 'message' => 'Сохранено.'];
}

/* ───────────── Действия ───────────── */

function tadmin_reason(array $in): string
{
    $reason = mb_substr(trim((string)($in['reason'] ?? '')), 0, 200);
    if (mb_strlen($reason) < 3) tadmin_fail('Укажите причину — она попадёт в журнал' . (isset($in['_to_players']) ? ' и игрокам' : '') . '.');
    return $reason;
}

/** Стол матча закрывается без результата и без автоматической переигровки. */
function tadmin_close_room(PDO $pdo, ?int $roomId, string $why): array
{
    if (!$roomId) return [];
    $pdo->prepare("UPDATE game_rooms SET status='cancelled',current_player_id=NULL,finish_reason=?,finished_at=NOW() WHERE id=? AND status IN ('waiting','playing')")
        ->execute([$why, $roomId]);
    $stmt = $pdo->prepare('SELECT user_id,total_score FROM game_players WHERE room_id=?');
    $stmt->execute([$roomId]);
    $scores = [];
    foreach ($stmt->fetchAll() as $row) $scores[(int)$row['user_id']] = (int)$row['total_score'];
    return $scores;
}

/** Матч с блокировками в порядке движка: стол → матч → турнир. */
function tadmin_lock_match(PDO $pdo, int $matchId): array
{
    $peek = tournament_match($pdo, $matchId);
    if (!$peek) tadmin_fail('Матч не найден.');
    if ($peek['room_id']) {
        $pdo->prepare('SELECT id FROM game_rooms WHERE id=? FOR UPDATE')->execute([(int)$peek['room_id']]);
    }
    $m = tournament_match($pdo, $matchId, true);
    $t = tournament_by_id($pdo, (int)$m['tournament_id'], true);
    if (!$t || $t['status'] !== 'running') tadmin_fail('Судейство доступно только в идущем турнире.');
    return [$t, $m];
}

function tadmin_action(PDO $pdo, string $action, array $in, string $admin): array
{
    switch ($action) {
        case 'publish': {
            $t = tournament_by_id($pdo, (int)($in['id'] ?? 0), true);
            if (!$t || $t['status'] !== 'draft') tadmin_fail('Опубликовать можно только черновик.');
            if (strtotime((string)$t['starts_at']) < time() + (int)$t['checkin_minutes'] * 60 + 60) tadmin_fail('Старт уже слишком близко — перенесите его в черновике.');
            $status = $t['registration_opens_at'] && strtotime((string)$t['registration_opens_at']) > time() ? 'announced' : 'registration';
            $pdo->prepare('UPDATE tournaments SET status=? WHERE id=?')->execute([$status, (int)$t['id']]);
            tournament_log($pdo, (int)$t['id'], 'admin_publish', ['details' => tournament_status_label($status), 'admin_name' => $admin]);
            return ['message' => $status === 'announced' ? 'Опубликован: анонс, регистрация откроется по расписанию.' : 'Опубликован: регистрация открыта.'];
        }
        case 'start_now': {
            $t = tournament_by_id($pdo, (int)($in['id'] ?? 0), true);
            if (!$t || $t['status'] !== 'checkin' || $t['format'] === 'sitgo') tadmin_fail('Начать досрочно можно Кубок во время отметки.');
            $checked = (int)$pdo->query("SELECT COUNT(*) FROM tournament_entries WHERE tournament_id=" . (int)$t['id'] . " AND status='checked_in'")->fetchColumn();
            if ($checked < max(2, (int)$t['min_players'])) tadmin_fail('Отметилось ' . $checked . ' — нужно не меньше ' . max(2, (int)$t['min_players']) . '.');
            $pdo->prepare('UPDATE tournaments SET starts_at=NOW() WHERE id=?')->execute([(int)$t['id']]);
            tournament_log($pdo, (int)$t['id'], 'admin_start', ['details' => 'Досрочный старт, отметились ' . $checked, 'admin_name' => $admin]);
            tournament_start($pdo, tournament_by_id($pdo, (int)$t['id']));
            return ['message' => 'Турнир начался. Неотметившимся взносы возвращены.'];
        }
        case 'cancel': {
            $t = tournament_by_id($pdo, (int)($in['id'] ?? 0));
            if (!$t || in_array((string)$t['status'], ['finished', 'cancelled'], true)) tadmin_fail('Этот турнир уже закрыт.');
            $reason = tadmin_reason($in + ['_to_players' => 1]);
            // Столы идущего турнира блокируются первыми, как в движке
            $rooms = $pdo->prepare("SELECT room_id FROM tournament_matches WHERE tournament_id=? AND room_id IS NOT NULL AND status IN ('ready','playing')");
            $rooms->execute([(int)$t['id']]);
            foreach ($rooms->fetchAll(PDO::FETCH_COLUMN) as $rid) $pdo->prepare('SELECT id FROM game_rooms WHERE id=? FOR UPDATE')->execute([(int)$rid]);
            $t = tournament_by_id($pdo, (int)$t['id'], true);
            if (in_array((string)$t['status'], ['finished', 'cancelled'], true)) tadmin_fail('Этот турнир уже закрыт.');
            tournament_cancel($pdo, $t, $reason, null, $admin);
            return ['message' => 'Турнир отменён, взносы активных игроков возвращены.'];
        }
        case 'award': {
            [$t, $m] = tadmin_lock_match($pdo, (int)($in['match_id'] ?? 0));
            if (!in_array((string)$m['status'], ['ready', 'playing', 'pending'], true)) tadmin_fail('Матч уже закончен.');
            $winner = (int)($in['winner_id'] ?? 0);
            $p1 = (int)$m['player1_id'];
            $p2 = (int)$m['player2_id'];
            if (!$p1 || !$p2 || !in_array($winner, [$p1, $p2], true)) tadmin_fail('Победителем может быть только один из двух игроков матча.');
            $reason = tadmin_reason($in);
            $loser = $winner === $p1 ? $p2 : $p1;
            $scores = tadmin_close_room($pdo, $m['room_id'] ? (int)$m['room_id'] : null, 'tournament_judge');
            tournament_finish_match($pdo, $t, $m, $winner, $loser, 'judge', [$scores[$p1] ?? null, $scores[$p2] ?? null]);
            tournament_log($pdo, (int)$t['id'], 'judge', ['match_id' => (int)$m['id'], 'user_id' => $winner, 'details' => 'Тех. поражение: ' . $reason, 'admin_name' => $admin]);
            create_notification($pdo, $loser, 'tournament_result', 'Решение судьи', '«' . $t['title'] . '»: вам засчитано поражение. Причина: ' . $reason, '/tournament.php?id=' . (int)$t['id'], 'tjudge:' . (int)$m['id'] . ':' . $loser);
            return ['message' => 'Победа присуждена, сетка продвинулась.'];
        }
        case 'replay': {
            [$t, $m] = tadmin_lock_match($pdo, (int)($in['match_id'] ?? 0));
            if (!in_array((string)$m['status'], ['ready', 'playing'], true) || !$m['player1_id'] || !$m['player2_id']) tadmin_fail('Переиграть можно матч, который собирается или идёт.');
            $reason = tadmin_reason($in);
            tadmin_close_room($pdo, $m['room_id'] ? (int)$m['room_id'] : null, 'tournament_replay');
            $pdo->prepare('UPDATE tournament_matches SET stuck_flagged=0,started_at=NULL WHERE id=?')->execute([(int)$m['id']]);
            $roomId = tournament_open_match_room($pdo, $t, $m, max(1, (int)$m['game_no']));
            tournament_log($pdo, (int)$t['id'], 'replay', ['match_id' => (int)$m['id'], 'details' => 'Переигровка: ' . $reason . ' · новый стол ' . $roomId, 'admin_name' => $admin]);
            return ['message' => 'Стол закрыт, создан новый — игрокам пришло «Ваш матч готов».', 'room_id' => $roomId];
        }
        case 'disqualify': {
            $tid = (int)($in['id'] ?? 0);
            $uid = (int)($in['user_id'] ?? 0);
            $reason = tadmin_reason($in);
            $find = $pdo->prepare("SELECT id FROM tournament_matches WHERE tournament_id=? AND status IN ('pending','ready','playing') AND (player1_id=? OR player2_id=?) ORDER BY round_no DESC LIMIT 1");
            $find->execute([$tid, $uid, $uid]);
            $matchId = (int)$find->fetchColumn();
            if ($matchId) {
                [$t, $m] = tadmin_lock_match($pdo, $matchId);
            } else {
                $t = tournament_by_id($pdo, $tid, true);
                if (!$t || $t['status'] !== 'running') tadmin_fail('Дисквалификация — в идущем турнире. До старта игрока можно снять с возвратом.');
                $m = null;
            }
            $entry = tournament_entry($pdo, $tid, $uid, true);
            if (!$entry || $entry['status'] !== 'playing') tadmin_fail('Игрок уже не участвует в турнире.');
            $pdo->prepare("UPDATE tournament_entries SET status='disqualified' WHERE id=?")->execute([(int)$entry['id']]);
            $rounds = tournament_bracket_rounds((int)$t['bracket_size']);
            if ($m && in_array((string)$m['status'], ['ready', 'playing'], true)) {
                $p1 = (int)$m['player1_id'];
                $p2 = (int)$m['player2_id'];
                $rival = $uid === $p1 ? $p2 : $p1;
                $scores = tadmin_close_room($pdo, $m['room_id'] ? (int)$m['room_id'] : null, 'tournament_judge');
                tournament_finish_match($pdo, $t, $m, $rival ?: null, $uid, 'disqualified', [$scores[$p1] ?? null, $scores[$p2] ?? null]);
            } elseif ($m) {
                // Ждёт соперника в следующем раунде: слот освобождается, сопернику достанется проход
                $col = (int)$m['player1_id'] === $uid ? 1 : 2;
                $pdo->prepare("UPDATE tournament_matches SET player{$col}_id=NULL, seed{$col}=NULL WHERE id=?")->execute([(int)$m['id']]);
                tournament_eliminate($pdo, $t, $uid, tournament_loser_place((int)$m['round_no'], $rounds), (int)$m['round_no']);
                tournament_resolve_match($pdo, $t, (int)$m['id']);
            }
            tournament_log($pdo, $tid, 'disqualify', ['user_id' => $uid, 'match_id' => $m ? (int)$m['id'] : null, 'details' => $reason, 'admin_name' => $admin]);
            create_notification($pdo, $uid, 'tournament_cancel', 'Дисквалификация', '«' . $t['title'] . '»: вы дисквалифицированы. Причина: ' . $reason, '/tournament.php?id=' . $tid, 'tdq:' . $tid . ':' . $uid);
            return ['message' => 'Игрок дисквалифицирован, приз за место ему не начисляется.'];
        }
        case 'kick': {
            $tid = (int)($in['id'] ?? 0);
            $uid = (int)($in['user_id'] ?? 0);
            $t = tournament_by_id($pdo, $tid, true);
            if (!$t || !in_array((string)$t['status'], ['announced', 'registration', 'checkin'], true)) tadmin_fail('Снять с возвратом можно только до старта.');
            $reason = tadmin_reason($in);
            $entry = tournament_entry($pdo, $tid, $uid, true);
            if (!$entry || !in_array((string)$entry['status'], ['registered', 'checked_in'], true)) tadmin_fail('Игрок не записан.');
            $fee = tournament_refund_entry($pdo, $t, $entry, 'withdrawn', 'Снят администратором');
            tournament_log($pdo, $tid, 'admin_kick', ['user_id' => $uid, 'amount' => $fee, 'details' => $reason, 'admin_name' => $admin]);
            create_notification($pdo, $uid, 'tournament_cancel', 'Запись снята', '«' . $t['title'] . '»: ' . $reason . ($fee > 0 ? ' Взнос возвращён.' : ''), '/tournament.php?id=' . $tid, 'tkick:' . $tid . ':' . $uid . ':' . time());
            return ['message' => 'Игрок снят, взнос возвращён.'];
        }
        case 'template_save':
            return tadmin_template_save($pdo, $in, $admin);
        case 'template_toggle': {
            $id = (int)($in['template_id'] ?? 0);
            $row = $pdo->prepare('SELECT * FROM tournament_templates WHERE id=? FOR UPDATE');
            $row->execute([$id]);
            $tpl = $row->fetch();
            if (!$tpl) tadmin_fail('Шаблон не найден.');
            $active = (int)$tpl['is_active'] ? 0 : 1;
            $pdo->prepare('UPDATE tournament_templates SET is_active=? WHERE id=?')->execute([$active, $id]);
            if ($active && $tpl['format'] === 'sitgo') tournament_spawn_sitgo($pdo, $id);
            return ['message' => $active ? 'Шаблон включён.' : 'Шаблон выключен. Уже открытые турниры доиграются.'];
        }
        case 'template_delete': {
            $id = (int)($in['template_id'] ?? 0);
            $used = $pdo->prepare('SELECT COUNT(*) FROM tournaments WHERE template_id=?');
            $used->execute([$id]);
            if ((int)$used->fetchColumn() > 0) tadmin_fail('По шаблону уже создавались турниры — его можно только выключить.');
            $pdo->prepare('DELETE FROM tournament_templates WHERE id=?')->execute([$id]);
            return ['message' => 'Шаблон удалён.'];
        }
        case 'prize_image': {
            $data = (string)($in['image'] ?? '');
            if (preg_match('~^data:[a-z/+.-]+;base64,~i', $data)) $data = substr($data, strpos($data, ',') + 1);
            $bytes = base64_decode($data, true);
            if ($bytes === false || $bytes === '') tadmin_fail('Файл повреждён. Выберите картинку ещё раз.');
            $name = tournament_prize_store_image($bytes);
            return ['message' => 'Картинка загружена. Не забудьте сохранить турнир.', 'image' => $name, 'url' => tournament_prize_image_url($name)];
        }
        case 'claim_update': {
            $stmt = $pdo->prepare('SELECT * FROM tournament_prize_claims WHERE id=? FOR UPDATE');
            $stmt->execute([(int)($in['claim_id'] ?? 0)]);
            $c = $stmt->fetch();
            if (!$c) tadmin_fail('Заявка не найдена.');
            $status = (string)($in['status'] ?? $c['status']);
            if (!isset(TOURNAMENT_CLAIM_STATUSES[$status])) tadmin_fail('Неизвестный статус.');
            if ($status === 'sent' && trim((string)($in['track'] ?? '')) === '' && (string)$c['region'] !== 'moscow') tadmin_fail('Укажите трек-номер или способ доставки.');
            $track = mb_substr(trim((string)($in['track'] ?? $c['track'] ?? '')), 0, 80);
            $note = mb_substr(trim((string)($in['note'] ?? $c['admin_note'] ?? '')), 0, 255);
            $pdo->prepare('UPDATE tournament_prize_claims SET status=?,track=?,admin_note=?,sent_at=IF(?=\'sent\',COALESCE(sent_at,NOW()),sent_at),
                closed_at=IF(? IN (\'delivered\',\'refused\',\'expired\'),COALESCE(closed_at,NOW()),NULL) WHERE id=?')
                ->execute([$status, $track !== '' ? $track : null, $note !== '' ? $note : null, $status, $status, (int)$c['id']]);
            // Вернули «Ждём адрес» после сгорания — даём игроку хотя бы неделю
            if ($status === 'contacts' && (string)$c['status'] !== 'contacts' && (empty($c['expires_at']) || strtotime((string)$c['expires_at']) < time() + 86400)) {
                $pdo->prepare('UPDATE tournament_prize_claims SET expires_at=NOW() + INTERVAL 7 DAY,reminded_at=NULL WHERE id=?')->execute([(int)$c['id']]);
            }
            $t = tournament_by_id($pdo, (int)$c['tournament_id']);
            if ($t && $status !== (string)$c['status']) {
                $text = match ($status) {
                    'sent' => 'Приз «' . $c['prize_title'] . '» отправлен' . ($track !== '' ? ': ' . $track : '') . '.',
                    'delivered' => 'Приз «' . $c['prize_title'] . '» отмечен как вручённый. Спасибо за игру!',
                    'refused' => 'Заявка на приз «' . $c['prize_title'] . '» закрыта' . ($note !== '' ? ': ' . $note : '.') ,
                    'contacts' => 'Проверьте адрес доставки приза «' . $c['prize_title'] . '»' . ($note !== '' ? ': ' . $note : '.'),
                    'expired' => 'Срок приза «' . $c['prize_title'] . '» истёк' . ($note !== '' ? ': ' . $note : '.'),
                    default => '',
                };
                if ($text !== '') tournament_notify($pdo, (int)$c['user_id'], 'tournament_prize', 'Ваш приз', $text, $t, 'claim' . (int)$c['id'] . '_' . $status . '_' . time());
                tournament_log($pdo, (int)$c['tournament_id'], 'prize_delivery', ['user_id' => (int)$c['user_id'], 'details' => $c['prize_title'] . ': ' . TOURNAMENT_CLAIM_STATUSES[$status], 'admin_name' => $admin]);
            }
            return ['message' => 'Сохранено: ' . mb_strtolower(TOURNAMENT_CLAIM_STATUSES[$status]) . '.'];
        }
        case 'claim_extend': {
            $stmt = $pdo->prepare('SELECT * FROM tournament_prize_claims WHERE id=? FOR UPDATE');
            $stmt->execute([(int)($in['claim_id'] ?? 0)]);
            $c = $stmt->fetch();
            if (!$c) tadmin_fail('Заявка не найдена.');
            if (!in_array((string)$c['status'], ['contacts', 'expired'], true)) tadmin_fail('Продлить можно, пока адрес не указан или срок уже истёк.');
            $days = tadmin_int($in['days'] ?? 7, 1, 90, 'Продление');
            $base = max(time(), strtotime((string)($c['expires_at'] ?? '')) ?: time());
            $until = date('Y-m-d H:i:s', $base + $days * 86400);
            $pdo->prepare("UPDATE tournament_prize_claims SET status='contacts',expires_at=?,reminded_at=NULL,closed_at=NULL WHERE id=?")->execute([$until, (int)$c['id']]);
            $t = tournament_by_id($pdo, (int)$c['tournament_id']);
            if ($t) {
                tournament_notify($pdo, (int)$c['user_id'], 'tournament_prize', 'Срок приза продлён',
                    'Укажите адрес для «' . $c['prize_title'] . '» до ' . tournament_date_label($until) . '.', $t, 'claim' . (int)$c['id'] . '_ext' . date('ymdHi', strtotime($until)));
                tournament_log($pdo, (int)$c['tournament_id'], 'prize_delivery', ['user_id' => (int)$c['user_id'], 'details' => $c['prize_title'] . ': срок продлён до ' . tournament_date_label($until), 'admin_name' => $admin]);
            }
            return ['message' => 'Срок продлён до ' . tournament_date_label($until) . '.'];
        }
        case 'settings_save': {
            $save = $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
            $save->execute(['tournament_ready_seconds', (string)tadmin_int($in['tournament_ready_seconds'] ?? 180, 60, 600, 'Время на сбор')]);
            foreach (['1', '2', '3', '5'] as $p) $save->execute(['tournament_bonus_' . $p, (string)tadmin_int($in['tournament_bonus_' . $p] ?? 0, 0, 1000, 'Бонус рейтинга')]);
            if (isset($in['sitgo_prize_daily_limit'])) $save->execute(['sitgo_prize_daily_limit', (string)tadmin_int($in['sitgo_prize_daily_limit'], 1, 100, 'Лимит быстрых турниров с призами')]);
            if (isset($in['sitgo_rated_daily_limit'])) $save->execute(['sitgo_rated_daily_limit', (string)tadmin_int($in['sitgo_rated_daily_limit'], 0, 100, 'Лимит быстрых турниров с рейтингом')]);
            return ['message' => 'Настройки сохранены.'];
        }
    }
    tadmin_fail('Неизвестное действие.');
}

function tadmin_template_save(PDO $pdo, array $in, string $admin): array
{
    unset($in['__special_locked']);
    $id = (int)($in['template_id'] ?? 0);
    $format = ($in['format'] ?? 'sitgo') === 'cup' ? 'cup' : 'sitgo';
    if ($format === 'sitgo') {
        $size = (int)($in['max_players'] ?? 4);
        if (!in_array($size, [4, 8, 16], true)) tadmin_fail('Быстрый турнир — на 4, 8 или 16 игроков.');
    }
    $v = tadmin_values($in, $format === 'sitgo');
    $days = array_values(array_unique(array_filter(array_map('intval', (array)($in['schedule_days'] ?? [])), static fn(int $d): bool => $d >= 1 && $d <= 7)));
    sort($days);
    if ($format === 'cup' && !$days) tadmin_fail('Выберите дни недели для повтора.');
    $time = trim((string)($in['schedule_time'] ?? '21:00'));
    if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $time)) tadmin_fail('Время старта — в формате ЧЧ:ММ.');
    $publish = tadmin_int($in['publish_hours'] ?? 24, 1, 336, 'Публиковать за, часов');
    $fields = [$v['title'], $v['description'], $format, $v['max_players'], $v['min_players'], $v['entry_fee'], $v['prize_coins'], $v['reward_dice'],
        $v['rake_percent'], $v['match_rounds'], $v['final_best_of'], $v['turn_seconds'], $v['checkin_minutes'], $v['min_rating'], $v['accent_color'],
        $v['is_featured'], implode(',', $days ?: [1, 2, 3, 4, 5, 6, 7]), $time, $publish, $v['special_prizes'], $v['prize_region']];
    if ($id > 0) {
        $fields[] = $id;
        $pdo->prepare('UPDATE tournament_templates SET title=?,description=?,format=?,max_players=?,min_players=?,entry_fee=?,prize_coins=?,reward_dice=?,rake_percent=?,
            match_rounds=?,final_best_of=?,turn_seconds=?,checkin_minutes=?,min_rating=?,accent_color=?,is_featured=?,schedule_days=?,schedule_time=?,publish_hours=?,special_prizes=?,prize_region=? WHERE id=?')->execute($fields);
        return ['message' => 'Шаблон сохранён. Изменения коснутся следующих турниров.', 'template_id' => $id];
    }
    $pdo->prepare('INSERT INTO tournament_templates (title,description,format,max_players,min_players,entry_fee,prize_coins,reward_dice,rake_percent,
        match_rounds,final_best_of,turn_seconds,checkin_minutes,min_rating,accent_color,is_featured,schedule_days,schedule_time,publish_hours,special_prizes,prize_region,is_active)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)')->execute($fields);
    $newId = (int)$pdo->lastInsertId();
    if ($format === 'sitgo') tournament_spawn_sitgo($pdo, $newId);
    return ['message' => $format === 'sitgo' ? 'Шаблон создан, первый турнир уже открыт.' : 'Шаблон создан. Кубки появятся за ' . $publish . ' ч до старта.', 'template_id' => $newId];
}
