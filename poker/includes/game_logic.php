<?php
declare(strict_types=1);

const MAX_ROLLS = 3;

function game_turn_seconds(?array $room = null): int
{
    // У турнирного стола своё время на ход (настройка турнира)
    $own = (int)($room['turn_seconds'] ?? 0);
    if ($own > 0) return max(10, min(120, $own));
    return setting_int('game_turn_seconds', 60, 10, 120);
}

function game_turn_deadline_sql(?array $room = null): string
{
    return date('Y-m-d H:i:s', time() + game_turn_seconds($room));
}

/** Очки перебоя решают только ничью и в общий счёт не идут. */
function score_counts_to_total(string $stage): bool
{
    return $stage !== 'tiebreak';
}

function classic_tiebreak_meta(): array
{
    return ['name' => 'Перебой', 'stage' => 'tiebreak', 'description' => 'Сумма пяти костей · решает ничью'];
}

function game_turn_is_expired(array $turn): bool
{
    $deadline = trim((string)($turn['deadline_at'] ?? ''));
    return $deadline !== '' && strtotime($deadline) <= time();
}

/**
 * Дешёвая проверка без блокировок: нужно ли сейчас что-то делать за стол — ход бота
 * или просроченный ход. Опрос стола зовёт обработчики (они блокируют строки стола
 * и хода) только когда это так; иначе каждый опрос брал бы блокировки впустую.
 */
function game_room_turn_work_due(PDO $pdo, int $roomId): bool
{
    $stmt = $pdo->prepare(
        'SELECT r.status, r.current_player_id, u.is_bot, t.id turn_id, t.status turn_status, t.deadline_at
         FROM game_rooms r
         LEFT JOIN users u ON u.id = r.current_player_id
         LEFT JOIN game_turns t ON t.room_id = r.id AND t.round_no = r.current_round AND t.user_id = r.current_player_id
         WHERE r.id = ? LIMIT 1'
    );
    $stmt->execute([$roomId]);
    $row = $stmt->fetch();
    if (!$row || ($row['status'] ?? '') !== 'playing' || empty($row['current_player_id'])) return false;
    if ((int)($row['is_bot'] ?? 0) === 1) return true;
    if (empty($row['turn_id'])) return true; // хода ещё нет — обработчик его создаст
    if (($row['turn_status'] ?? '') !== 'active') return false;
    if (trim((string)($row['deadline_at'] ?? '')) === '') return true; // проставит срок хода
    return game_turn_is_expired($row);
}

function roll_dice(array $current, array $held): array
{
    $dice = array_values(array_map('intval', array_pad(array_slice($current, 0, 5), 5, 0)));
    $held = array_values(array_map(static fn($v) => (bool)$v, array_pad(array_slice($held, 0, 5), 5, false)));
    for ($i = 0; $i < 5; $i++) {
        if (!$held[$i] || $dice[$i] < 1 || $dice[$i] > 6) $dice[$i] = random_int(1, 6);
    }
    return $dice;
}

/** Legacy scoring kept for matches that were already running before 1.5.3. */
function score_dice(array $dice): array
{
    $dice = array_values(array_map('intval', array_slice($dice, 0, 5)));
    if (count($dice) !== 5 || min($dice) < 1 || max($dice) > 6) {
        throw new RuntimeException('Сначала бросьте все пять костей.');
    }
    sort($dice);
    $sum = array_sum($dice);
    $valueCounts = array_count_values($dice);
    $counts = array_values($valueCounts);
    rsort($counts);
    $unique = array_values(array_unique($dice));
    sort($unique);

    if (($counts[0] ?? 0) === 5) {
        return ['key'=>'poker','name'=>'Покер','points'=>50,'valid'=>true];
    }
    if (($counts[0] ?? 0) === 4) {
        return ['key'=>'four_kind','name'=>'Каре','points'=>$sum,'valid'=>true];
    }
    if (($counts[0] ?? 0) === 3 && ($counts[1] ?? 0) === 2) {
        return ['key'=>'full_house','name'=>'Фул-хаус','points'=>$sum,'valid'=>true];
    }
    if ($unique === [1,2,3,4,5] || $unique === [2,3,4,5,6]) {
        return ['key'=>'large_straight','name'=>'Длинный стрит','points'=>30,'valid'=>true];
    }
    foreach ([[1,2,3,4],[2,3,4,5],[3,4,5,6]] as $straight) {
        if (count(array_intersect($straight, $unique)) === 4) {
            return ['key'=>'small_straight','name'=>'Короткий стрит','points'=>25,'valid'=>true];
        }
    }
    return ['key'=>'chance','name'=>'Любая','points'=>$sum,'valid'=>true];
}

function classic_category_catalog(): array
{
    return [
        'ones'=>['name'=>'Единицы','stage'=>'school','description'=>'3 единицы = 0; максимум +2'],
        'twos'=>['name'=>'Двойки','stage'=>'school','description'=>'3 двойки = 0; максимум +4'],
        'threes'=>['name'=>'Тройки','stage'=>'school','description'=>'3 тройки = 0; максимум +6'],
        'fours'=>['name'=>'Четвёрки','stage'=>'school','description'=>'3 четвёрки = 0; максимум +8'],
        'fives'=>['name'=>'Пятёрки','stage'=>'school','description'=>'3 пятёрки = 0; максимум +10'],
        'sixes'=>['name'=>'Шестёрки','stage'=>'school','description'=>'3 шестёрки = 0; максимум +12'],
        'poker'=>['name'=>'Покер','stage'=>'poker','description'=>'Пять одинаковых костей · 50 очков'],
        'four_kind'=>['name'=>'Каре','stage'=>'poker','description'=>'Ровно четыре одинаковые · сумма всех костей, максимум 29'],
        'full_house'=>['name'=>'Фул-хаус','stage'=>'poker','description'=>'Три одинаковые и две одинаковые · сумма, максимум 28'],
        'large_straight'=>['name'=>'Длинный стрит','stage'=>'poker','description'=>'Пять номиналов подряд · 30 очков'],
        'small_straight'=>['name'=>'Короткий стрит','stage'=>'poker','description'=>'Четыре номинала подряд · 25 очков'],
        'chance'=>['name'=>'Любая','stage'=>'poker','description'=>'Любые пять костей · сумма, максимум 30'],
    ];
}

function classic_ruleset_for_rounds(int $rounds): string
{
    return $rounds <= 6 ? 'classic_school' : 'classic_short';
}

function classic_category_plan(array $room): array
{
    $ruleset = (string)($room['ruleset'] ?? 'legacy');
    if ($ruleset === 'legacy') return [];
    $school = ['ones','twos','threes','fours','fives','sixes'];
    if ($ruleset === 'classic_school') return $school;
    return array_merge($school, ['poker','four_kind','full_house','large_straight','small_straight','chance']);
}

function room_uses_classic_rules(array $room): bool
{
    return (string)($room['ruleset'] ?? 'legacy') !== 'legacy';
}

function room_effective_total_rounds(array $room): int
{
    if (room_uses_classic_rules($room)) return count(classic_category_plan($room));
    return max(1, (int)($room['total_rounds'] ?? 12));
}

function classic_stage_for_round(array $room, int $round): string
{
    if (!empty($room['tournament_match_id']) && $round > count(classic_category_plan($room))) return 'tiebreak';
    return $round <= 6 ? 'school' : 'poker';
}

function classic_used_category_keys(PDO $pdo, int $roomId, int $userId): array
{
    $stmt = $pdo->prepare('SELECT combination_key FROM game_round_scores WHERE room_id=? AND user_id=?');
    $stmt->execute([$roomId,$userId]);
    return array_values(array_filter(array_map('strval',$stmt->fetchAll(PDO::FETCH_COLUMN))));
}

function classic_available_categories(PDO $pdo, array $room, int $userId): array
{
    $catalog = classic_category_catalog();
    $plan = classic_category_plan($room);
    $stage = classic_stage_for_round($room, (int)$room['current_round']);
    $used = array_flip(classic_used_category_keys($pdo,(int)$room['id'],$userId));
    if ($stage === 'tiebreak') {
        $key = 'tb' . max(1, (int)$room['current_round'] - count($plan));
        return isset($used[$key]) ? [] : [$key => classic_tiebreak_meta()];
    }
    $result = [];
    foreach ($plan as $key) {
        if (!isset($catalog[$key]) || $catalog[$key]['stage'] !== $stage || isset($used[$key])) continue;
        $result[$key] = $catalog[$key];
    }
    return $result;
}

function score_classic_category(array $dice, string $categoryKey, int $rollsUsed): array
{
    $catalog = classic_category_catalog();
    if (preg_match('/^tb[1-9]$/', $categoryKey)) {
        $dice = array_values(array_map('intval',array_slice($dice,0,5)));
        if (count($dice)!==5 || min($dice)<1 || max($dice)>6) throw new RuntimeException('Сначала бросьте все пять костей.');
        $meta = classic_tiebreak_meta();
        return ['key'=>$categoryKey,'name'=>$meta['name'],'description'=>$meta['description'],'points'=>array_sum($dice),'valid'=>true,'stage'=>'tiebreak','first_roll'=>false];
    }
    if (!isset($catalog[$categoryKey])) throw new RuntimeException('Неизвестная категория таблицы.');
    $dice = array_values(array_map('intval',array_slice($dice,0,5)));
    if (count($dice)!==5 || min($dice)<1 || max($dice)>6) throw new RuntimeException('Сначала бросьте все пять костей.');
    sort($dice);
    $sum = array_sum($dice);
    $valueCounts = array_count_values($dice);
    $counts = array_values($valueCounts);
    rsort($counts);
    $unique = array_values(array_unique($dice));
    sort($unique);
    $valid = true;
    $points = 0;

    $facesByCount = [];
    foreach ($valueCounts as $face => $count) {
        $facesByCount[(int)$count][] = (int)$face;
    }
    foreach ($facesByCount as &$faces) rsort($faces);
    unset($faces);

    $schoolFaces = ['ones'=>1,'twos'=>2,'threes'=>3,'fours'=>4,'fives'=>5,'sixes'=>6];
    if (isset($schoolFaces[$categoryKey])) {
        $face = $schoolFaces[$categoryKey];
        $count = (int)($valueCounts[$face] ?? 0);
        $points = ($count - 3) * $face;
        return ['key'=>$categoryKey,'name'=>$catalog[$categoryKey]['name'],'description'=>$catalog[$categoryKey]['description'],'points'=>$points,'valid'=>true,'stage'=>'school','first_roll'=>false];
    }

    switch ($categoryKey) {
        case 'poker':
            $valid = ($counts[0] ?? 0) === 5;
            if ($valid) $points = 50;
            break;
        case 'four_kind':
            $valid = ($counts[0] ?? 0) === 4;
            if ($valid) $points = $sum;
            break;
        case 'full_house':
            $valid = ($counts[0] ?? 0) === 3 && ($counts[1] ?? 0) === 2;
            if ($valid) $points = $sum;
            break;
        case 'large_straight':
            $valid = $unique === [1,2,3,4,5] || $unique === [2,3,4,5,6];
            if ($valid) $points = 30;
            break;
        case 'small_straight':
            $valid = false;
            foreach ([[1,2,3,4],[2,3,4,5],[3,4,5,6]] as $straight) {
                if (count(array_intersect($straight, $unique)) === 4) {
                    $valid = true;
                    $points = 25;
                    break;
                }
            }
            break;
        case 'chance':
            $valid = true;
            $points = $sum;
            break;
        default:
            $valid = false;
    }

    if (!$valid) $points = 0;
    return ['key'=>$categoryKey,'name'=>$catalog[$categoryKey]['name'],'description'=>$catalog[$categoryKey]['description'],'points'=>$points,'valid'=>$valid,'stage'=>'poker','first_roll'=>false];
}

function classic_category_previews(PDO $pdo, array $room, int $userId, array $dice, int $rollsUsed): array
{
    $available = classic_available_categories($pdo,$room,$userId);
    $previews = [];
    foreach ($available as $key=>$meta) {
        $score = $rollsUsed > 0 ? score_classic_category($dice,$key,$rollsUsed) : ['key'=>$key,'name'=>$meta['name'],'description'=>$meta['description'],'points'=>0,'valid'=>false,'stage'=>$meta['stage'],'first_roll'=>false];
        $previews[] = $score;
    }
    usort($previews,static function(array $a,array $b): int {
        if ((bool)$a['valid'] !== (bool)$b['valid']) return $a['valid'] ? -1 : 1;
        return (int)$b['points'] <=> (int)$a['points'];
    });
    return $previews;
}

function classic_apply_school_bonus(PDO $pdo, int $roomId): void
{
    // В этой версии отдельный бонус школы не начисляется.
}

function room_by_id(int $roomId, bool $forUpdate = false): ?array
{
    $sql = 'SELECT * FROM game_rooms WHERE id = ?';
    if ($forUpdate) $sql .= ' FOR UPDATE';
    $stmt = db()->prepare($sql);
    $stmt->execute([$roomId]);
    return $stmt->fetch() ?: null;
}

function room_players(int $roomId): array
{
    $stmt = db()->prepare(
        'SELECT gp.*, u.username, u.level, u.rating, u.avatar, u.nickname_color, u.nickname_color_secondary, u.nickname_color_tertiary, u.nickname_effect, u.nickname_style_id
         FROM game_players gp
         JOIN users u ON u.id = gp.user_id
         WHERE gp.room_id = ? AND gp.left_at IS NULL
         ORDER BY gp.seat_no'
    );
    $stmt->execute([$roomId]);
    return $stmt->fetchAll();
}

function user_room(int $userId): ?array
{
    $stmt = db()->prepare(
        "SELECT gr.* FROM game_rooms gr
         JOIN game_players gp ON gp.room_id = gr.id
         WHERE gp.user_id = ? AND gp.left_at IS NULL AND gr.status IN ('waiting','playing')
         ORDER BY gr.id DESC LIMIT 1"
    );
    $stmt->execute([$userId]);
    return $stmt->fetch() ?: null;
}

function create_turn_if_missing(PDO $pdo, int $roomId, int $round, int $userId): array
{
    $roomSeconds = $pdo->prepare('SELECT turn_seconds FROM game_rooms WHERE id=?');
    $roomSeconds->execute([$roomId]);
    $timing = ['turn_seconds' => (int)$roomSeconds->fetchColumn()];
    $stmt = $pdo->prepare('SELECT * FROM game_turns WHERE room_id = ? AND round_no = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$roomId, $round, $userId]);
    $turn = $stmt->fetch();
    if ($turn) {
        if (($turn['status'] ?? '') === 'active' && empty($turn['deadline_at'])) {
            $deadline = game_turn_deadline_sql($timing);
            $pdo->prepare('UPDATE game_turns SET deadline_at=? WHERE id=? AND deadline_at IS NULL')->execute([$deadline,(int)$turn['id']]);
            $turn['deadline_at'] = $deadline;
        }
        return $turn;
    }

    $deadline = game_turn_deadline_sql($timing);
    $insert = $pdo->prepare(
        "INSERT INTO game_turns (room_id, round_no, user_id, dice_json, held_json, rolls_used, status, deadline_at)
         VALUES (?, ?, ?, '[0,0,0,0,0]', '[false,false,false,false,false]', 0, 'active', ?)"
    );
    $insert->execute([$roomId, $round, $userId, $deadline]);
    $id = (int)$pdo->lastInsertId();

    $stmt = $pdo->prepare('SELECT * FROM game_turns WHERE id = ?');
    $stmt->execute([$id]);
    return $stmt->fetch();
}

/** Adds a user to an available waiting room. Caller must own the transaction. */
function join_waiting_room(PDO $pdo, array $room, int $userId): int
{
    if (($room['status'] ?? '') !== 'waiting') throw new RuntimeException('Стол уже недоступен.');
    if (!empty($room['tournament_match_id'])) throw new RuntimeException('Это турнирный стол: за него садятся только участники матча.');

    // Lock the player first, so two parallel joins can't both pass the "already seated" check.
    $wallet = $pdo->prepare('SELECT coins FROM users WHERE id=? AND is_banned=0 FOR UPDATE');
    $wallet->execute([$userId]);
    $coins = $wallet->fetchColumn();
    if ($coins === false) throw new RuntimeException('Игрок недоступен.');
    // После замка: отметка на турнире держит ту же строку игрока
    tournament_assert_free_for_tables($pdo, $userId);

    $active = $pdo->prepare(
        "SELECT gr.id FROM game_rooms gr JOIN game_players gp ON gp.room_id=gr.id
         WHERE gp.user_id=? AND gp.left_at IS NULL AND gr.status IN ('waiting','playing') LIMIT 1"
    );
    $active->execute([$userId]);
    if ($active->fetchColumn()) throw new RuntimeException('Вы уже находитесь за другим столом.');
    if ((int)$coins < (int)$room['entry_fee']) throw new RuntimeException('Недостаточно монет для ставки.');

    $stmt = $pdo->prepare('SELECT seat_no FROM game_players WHERE room_id=? AND left_at IS NULL ORDER BY seat_no FOR UPDATE');
    $stmt->execute([(int)$room['id']]);
    $usedSeats = array_map('intval',$stmt->fetchAll(PDO::FETCH_COLUMN));
    if (count($usedSeats) >= (int)$room['max_players']) throw new RuntimeException('За столом больше нет мест.');

    $seat = 0;
    for ($candidate=1;$candidate<=(int)$room['max_players'];$candidate++) {
        if (!in_array($candidate,$usedSeats,true)) { $seat=$candidate; break; }
    }
    if ($seat===0) throw new RuntimeException('За столом больше нет мест.');

    $existing = $pdo->prepare('SELECT id FROM game_players WHERE room_id=? AND user_id=? LIMIT 1');
    $existing->execute([(int)$room['id'],$userId]);
    $playerId = (int)$existing->fetchColumn();
    if ($playerId>0) {
        $pdo->prepare('UPDATE game_players SET seat_no=?,left_at=NULL,total_score=0,school_bonus=0 WHERE id=?')->execute([$seat,$playerId]);
    } else {
        $pdo->prepare('INSERT INTO game_players (room_id,user_id,seat_no) VALUES (?,?,?)')->execute([(int)$room['id'],$userId,$seat]);
    }
    return $seat;
}


/** Starts a waiting room. Caller must own the transaction and lock the room row. */
function start_waiting_room(PDO $pdo, array $room): array
{
    if (($room['status'] ?? '') !== 'waiting') throw new RuntimeException('Партия уже началась или стол закрыт.');

    $stmt = $pdo->prepare('SELECT gp.*, u.coins, u.username FROM game_players gp JOIN users u ON u.id = gp.user_id WHERE gp.room_id = ? AND gp.left_at IS NULL ORDER BY gp.seat_no FOR UPDATE');
    $stmt->execute([(int)$room['id']]);
    $players = $stmt->fetchAll();
    if (count($players) < 2) throw new RuntimeException('Для старта нужны минимум два игрока.');

    foreach ($players as $player) {
        if ((int)$player['coins'] < (int)$room['entry_fee']) {
            throw new RuntimeException('У игрока ' . $player['username'] . ' недостаточно монет.');
        }
    }

    if (hero_room_allows_cards($room)) {
        $staked = $pdo->prepare("SELECT COUNT(*) FROM hero_card_stakes WHERE room_id=? AND user_id=? AND status='active'");
        foreach ($players as $player) {
            if (!hero_room_is_training($room) && user_is_bot($pdo, (int)$player['user_id'])) throw new RuntimeException('В бою на карты играют только живые игроки.');
            $staked->execute([(int)$room['id'], (int)$player['user_id']]);
            if ((int)$staked->fetchColumn() === 0) throw new RuntimeException('Игрок ' . $player['username'] . ' ещё не собрал колоду.');
        }
    }

    $debit = $pdo->prepare('UPDATE users SET coins = coins - ? WHERE id = ?');
    foreach ($players as $player) {
        $debit->execute([(int)$room['entry_fee'], (int)$player['user_id']]);
    }

    // Раздаём ботам их собственные наборы реакций, пока стол ещё запускается:
    // один раз на бота, дальше проверка стоит один индексный SELECT.
    foreach ($players as $player) {
        if (user_is_bot($pdo, (int)$player['user_id'])) {
            ensure_bot_gif_packs($pdo, (int)$player['user_id']);
        }
    }

    $firstId = (int)$players[0]['user_id'];
    $stmt = $pdo->prepare("UPDATE game_rooms SET status='playing',current_round=1,current_player_id=?,started_at=NOW() WHERE id=? AND status='waiting'");
    $stmt->execute([$firstId,(int)$room['id']]);
    if ($stmt->rowCount() !== 1) throw new RuntimeException('Стол уже был запущен.');
    create_turn_if_missing($pdo,(int)$room['id'],1,$firstId);
    return $players;
}

/**
 * Выдать боту два случайных набора реакций.
 *
 * Своих наборов у ботов не было вовсе, поэтому на их ход показывались гифки из
 * набора живого игрока — все соперники выглядели одинаково. Берутся платные
 * наборы: бесплатный есть у всех и ботов бы не различал.
 *
 * Функция идемпотентна и отрабатывает один раз на бота; дальше это один
 * индексный SELECT на старте партии.
 */
function ensure_bot_gif_packs(PDO $pdo, int $botId): void
{
    $owned = $pdo->prepare('SELECT COUNT(*) FROM user_combo_gif_sets WHERE user_id = ?');
    $owned->execute([$botId]);
    if ((int)$owned->fetchColumn() > 0) return;

    $sets = $pdo->query('SELECT id FROM combo_gif_sets WHERE is_active = 1 AND price_dice > 0 ORDER BY RAND() LIMIT 2')
        ->fetchAll(PDO::FETCH_COLUMN);
    if (!$sets) {
        $sets = $pdo->query('SELECT id FROM combo_gif_sets WHERE is_active = 1 ORDER BY RAND() LIMIT 2')
            ->fetchAll(PDO::FETCH_COLUMN);
    }
    if (!$sets) return;

    $grant = $pdo->prepare('INSERT IGNORE INTO user_combo_gif_sets (user_id, set_id) VALUES (?, ?)');
    $itemsStmt = $pdo->prepare('SELECT id FROM combo_gif_items WHERE set_id = ? AND is_active = 1');
    $select = $pdo->prepare('INSERT IGNORE INTO user_combo_gif_selections (user_id, item_id, outcome, weight) VALUES (?, ?, ?, ?)');
    foreach ($sets as $setId) {
        $grant->execute([$botId, (int)$setId]);
        $itemsStmt->execute([(int)$setId]);
        foreach ($itemsStmt->fetchAll(PDO::FETCH_COLUMN) as $itemId) {
            foreach (['positive', 'negative'] as $outcome) {
                // 1 — очень часто, 5 — очень редко. Середина даёт ровную ротацию.
                $select->execute([$botId, (int)$itemId, $outcome, random_int(2, 4)]);
            }
        }
    }
}

function user_is_bot(PDO $pdo, int $userId): bool
{
    $stmt = $pdo->prepare('SELECT is_bot FROM users WHERE id=? LIMIT 1');
    $stmt->execute([$userId]);
    return (int)$stmt->fetchColumn() === 1;
}

function ensure_bot_accounts(PDO $pdo): int
{
    if (setting('bot_tables_enabled','1') !== '1') return 0;
    $bots = [
        ['Вольт',4,120],['Север',7,260],['Кварц',10,430],['Ронин',13,610],
        ['Атлас',16,820],['Флинт',19,1050],['Туман',22,1290],['Барон',25,1540],
        ['Каскад',28,1810],['Лис',31,2100],['Оникс',34,2440],['Шторм',37,2810],
        ['Фантом',40,3220],['Гриф',43,3660],['Марс',46,4140],['Норд',49,4650],
    ];
    $findByEmail = $pdo->prepare('SELECT id FROM users WHERE email=? LIMIT 1');
    $findName = $pdo->prepare('SELECT 1 FROM users WHERE username=? LIMIT 1');
    $update = $pdo->prepare('UPDATE users SET is_bot=1,tutorial_seen=1,coins=GREATEST(coins,500000) WHERE id=?');
    $insert = $pdo->prepare(
        "INSERT INTO users (username,email,password_hash,coins,dice_currency,level,rating,is_bot,tutorial_seen,last_seen)
         VALUES (?,?,?,?,?,?,?,1,1,NULL)"
    );
    $created = 0;

    foreach ($bots as $index => [$baseName,$level,$rating]) {
        $email = 'bot_' . substr(hash('sha256','pokerwars-'.$baseName),0,20) . '@pokerwars.local';
        $findByEmail->execute([$email]);
        $existingId = (int)$findByEmail->fetchColumn();
        if ($existingId > 0) {
            $update->execute([$existingId]);
            continue;
        }

        $username = $baseName;
        for ($suffix=2;$suffix<=99;$suffix++) {
            $findName->execute([$username]);
            if (!$findName->fetchColumn()) break;
            $username = $baseName . $suffix;
        }
        $findName->execute([$username]);
        if ($findName->fetchColumn()) continue;

        try {
            $secret = bin2hex(random_bytes(24));
        } catch (Throwable $ignored) {
            $secret = hash('sha256',uniqid($baseName,true));
        }
        try {
            $insert->execute([$username,$email,password_hash($secret,PASSWORD_DEFAULT),500000,0,$level,$rating]);
            $botId = (int)$pdo->lastInsertId();
            if ($botId > 0) {
                $created++;
                if (function_exists('grant_default_cosmetics')) grant_default_cosmetics($pdo,$botId);
            }
        } catch (PDOException $e) {
            // Another request may have created the same internal account.
            $findByEmail->execute([$email]);
            $botId = (int)$findByEmail->fetchColumn();
            if ($botId > 0) $update->execute([$botId]);
        }
    }
    return $created;
}

function maintain_bot_rooms(PDO $pdo): int
{
    $enabled = setting('bot_tables_enabled','1') === '1';
    $target = $enabled ? setting_int('bot_tables_target',5,1,20) : 0;

    try {
        $pdo->exec(
            "DELETE gr FROM game_rooms gr
             JOIN users u ON u.id=gr.creator_id AND u.is_bot=1
             WHERE gr.status='waiting'
               AND (SELECT COUNT(*) FROM game_players gp WHERE gp.room_id=gr.id AND gp.left_at IS NULL)<=1
               AND (gr.created_at<DATE_SUB(NOW(),INTERVAL 45 MINUTE) OR " . ($enabled ? '0' : '1') . "=1)"
        );
    } catch (Throwable $ignored) {}

    if (!$enabled) return 0;

    $waitingStmt = $pdo->query(
        "SELECT gr.id FROM game_rooms gr JOIN users u ON u.id=gr.creator_id
         WHERE gr.status='waiting' AND u.is_bot=1
           AND (SELECT COUNT(*) FROM game_players gp WHERE gp.room_id=gr.id AND gp.left_at IS NULL)<=1
         ORDER BY gr.created_at ASC,gr.id ASC"
    );
    $waitingIds = array_map('intval',$waitingStmt->fetchAll(PDO::FETCH_COLUMN));
    if (count($waitingIds) > $target) {
        $removeIds = array_slice($waitingIds,0,count($waitingIds)-$target);
        $placeholders = implode(',',array_fill(0,count($removeIds),'?'));
        $pdo->prepare("DELETE FROM game_rooms WHERE id IN ($placeholders) AND status='waiting'")->execute($removeIds);
        $waitingIds = array_slice($waitingIds,count($removeIds));
    }
    $missing = max(0,$target-count($waitingIds));
    if ($missing === 0) return 0;

    $roomNames = ['Тихий банк','Изумрудный стол','Последний бросок','Северный клуб','Золотая кость','Ночная партия','Большой куш','Клуб удачи','Честная игра','Стол чемпионов'];
    $roundOptions = [6,12,12,12,12];
    $feeOptions = [50,100,100,250,500];
    $created = 0;

    for ($i=0;$i<$missing;$i++) {
        $ownTransaction = !$pdo->inTransaction();
        try {
            if ($ownTransaction) $pdo->beginTransaction();
            $botStmt = $pdo->query(
                "SELECT u.id FROM users u
                 WHERE u.is_bot=1 AND u.is_banned=0 AND u.coins>=1000
                   AND NOT EXISTS (
                     SELECT 1 FROM game_players gp JOIN game_rooms gr ON gr.id=gp.room_id
                     WHERE gp.user_id=u.id AND gp.left_at IS NULL AND gr.status IN ('waiting','playing')
                   )
                 ORDER BY u.last_seen IS NULL DESC,u.id
                 LIMIT 1 FOR UPDATE"
            );
            $botId = (int)$botStmt->fetchColumn();
            if ($botId <= 0) {
                if ($ownTransaction) $pdo->rollBack();
                break;
            }
            $rounds = $roundOptions[array_rand($roundOptions)];
            $fee = $feeOptions[array_rand($feeOptions)];
            $name = $roomNames[($botId + $i) % count($roomNames)];
            $stmt = $pdo->prepare('INSERT INTO game_rooms (name,creator_id,max_players,entry_fee,total_rounds,ruleset) VALUES (?,?,2,?,?,?)');
            $stmt->execute([$name,$botId,$fee,$rounds,classic_ruleset_for_rounds($rounds)]);
            $roomId = (int)$pdo->lastInsertId();
            $pdo->prepare('INSERT INTO game_players (room_id,user_id,seat_no) VALUES (?,?,1)')->execute([$roomId,$botId]);
            if ($ownTransaction) $pdo->commit();
            $created++;
        } catch (Throwable $e) {
            if ($ownTransaction && $pdo->inTransaction()) $pdo->rollBack();
            break;
        }
    }
    return $created;
}

/** Ставки, которые игрок может выбрать для партии с ИИ. */
const AI_TABLE_FEES = [0, 50, 100, 250, 500];

/**
 * Стол с ИИ под выбранные длину и ставку: готовый, если такой уже ждёт, иначе новый
 * за свободным соперником, иначе перенастроенный ждущий. Вызывать внутри транзакции:
 * строка стола остаётся под замком до посадки игрока.
 */
function ai_table_take(PDO $pdo, int $rounds, int $fee): array
{
    $waiting = "SELECT gr.id FROM game_rooms gr JOIN users u ON u.id=gr.creator_id AND u.is_bot=1 AND u.is_banned=0
        WHERE gr.status='waiting' AND gr.card_stakes=0 AND gr.tournament_match_id IS NULL AND gr.max_players=2
          AND (SELECT COUNT(*) FROM game_players gp WHERE gp.room_id=gr.id AND gp.left_at IS NULL)=1";
    $lock = static function (int $roomId) use ($pdo): ?array {
        $stmt = $pdo->prepare("SELECT * FROM game_rooms WHERE id=? AND status='waiting' FOR UPDATE");
        $stmt->execute([$roomId]);
        $room = $stmt->fetch();
        if (!$room) return null;
        $seats = $pdo->prepare('SELECT COUNT(*) FROM game_players WHERE room_id=? AND left_at IS NULL');
        $seats->execute([$roomId]);
        return (int)$seats->fetchColumn() === 1 ? $room : null;
    };

    $stmt = $pdo->prepare($waiting . ' AND gr.total_rounds=? AND gr.entry_fee=? ORDER BY gr.id LIMIT 3');
    $stmt->execute([$rounds, $fee]);
    foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $roomId) if ($room = $lock((int)$roomId)) return $room;

    $botId = (int)$pdo->query(
        "SELECT u.id FROM users u WHERE u.is_bot=1 AND u.is_banned=0 AND u.coins>=1000
           AND NOT EXISTS (SELECT 1 FROM game_players gp JOIN game_rooms gr ON gr.id=gp.room_id
             WHERE gp.user_id=u.id AND gp.left_at IS NULL AND gr.status IN ('waiting','playing'))
         ORDER BY u.last_seen IS NULL DESC, RAND() LIMIT 1 FOR UPDATE"
    )->fetchColumn();
    if ($botId > 0) {
        $pdo->prepare('INSERT INTO game_rooms (name,creator_id,max_players,entry_fee,total_rounds,ruleset) VALUES (?,?,2,?,?,?)')
            ->execute(['Партия с ИИ', $botId, $fee, $rounds, classic_ruleset_for_rounds($rounds)]);
        $roomId = (int)$pdo->lastInsertId();
        $pdo->prepare('INSERT INTO game_players (room_id,user_id,seat_no) VALUES (?,?,1)')->execute([$roomId, $botId]);
        return $lock($roomId) ?? throw new RuntimeException('Не получилось открыть стол. Попробуйте ещё раз.');
    }

    foreach ($pdo->query($waiting . ' ORDER BY gr.id LIMIT 5')->fetchAll(PDO::FETCH_COLUMN) as $roomId) {
        $room = $lock((int)$roomId);
        if (!$room) continue;
        $pdo->prepare('UPDATE game_rooms SET entry_fee=?,total_rounds=?,ruleset=? WHERE id=?')->execute([$fee, $rounds, classic_ruleset_for_rounds($rounds), (int)$roomId]);
        return $lock((int)$roomId);
    }
    throw new RuntimeException('Все соперники ИИ сейчас заняты. Попробуйте через минуту.');
}

function run_bot_lobby_cycle(PDO $pdo, bool $force = false): array
{
    $result = ['bots_created'=>0,'rooms_created'=>0];
    if (setting('bot_tables_enabled','1') !== '1') {
        maintain_bot_rooms($pdo);
        return $result;
    }

    if (!$force) {
        try {
            $stmt = $pdo->query("SELECT last_run_at FROM cron_runs WHERE job_key='bot_lobby' LIMIT 1");
            $lastRun = (string)($stmt->fetchColumn() ?: '');
            if ($lastRun !== '' && strtotime($lastRun) > time()-15) return $result;
        } catch (Throwable $ignored) {}
    }

    try {
        $pdo->prepare(
            "INSERT INTO cron_runs (job_key,last_run_at,last_status,details)
             VALUES ('bot_lobby',NOW(),'running','')
             ON DUPLICATE KEY UPDATE last_run_at=NOW(),last_status='running'"
        )->execute();
    } catch (Throwable $ignored) {}

    $result['bots_created'] = ensure_bot_accounts($pdo);
    $result['rooms_created'] = maintain_bot_rooms($pdo);

    try {
        $pdo->prepare("UPDATE cron_runs SET last_status='success',details=? WHERE job_key='bot_lobby'")
            ->execute([json_encode($result,JSON_UNESCAPED_UNICODE)]);
    } catch (Throwable $ignored) {}
    return $result;
}

function bot_normalize_dice(array $dice): array
{
    return array_values(array_map('intval',array_pad(array_slice($dice,0,5),5,0)));
}

function bot_value_counts(array $dice): array
{
    $counts = array_fill(1,6,0);
    foreach (bot_normalize_dice($dice) as $value) {
        if ($value >= 1 && $value <= 6) $counts[$value]++;
    }
    return $counts;
}

function bot_ranked_faces(array $dice): array
{
    $counts = bot_value_counts($dice);
    $faces = array_keys($counts);
    usort($faces,static function(int $a,int $b) use ($counts): int {
        if ($counts[$a] !== $counts[$b]) return $counts[$b] <=> $counts[$a];
        return $b <=> $a;
    });
    return $faces;
}

function bot_hold_face(array $dice, int $face, int $limit = 5): array
{
    $held = [false,false,false,false,false];
    $kept = 0;
    foreach (bot_normalize_dice($dice) as $index=>$value) {
        if ($value === $face && $kept < $limit) {
            $held[$index] = true;
            $kept++;
        }
    }
    return $held;
}

function bot_best_sequence(array $dice, array $sequences): array
{
    $unique = array_values(array_unique(array_filter(bot_normalize_dice($dice),static fn(int $v): bool => $v >= 1 && $v <= 6)));
    $best = $sequences[0] ?? [];
    $bestMatches = -1;
    $bestSum = -1;
    foreach ($sequences as $sequence) {
        $matches = count(array_intersect($sequence,$unique));
        $sum = array_sum(array_intersect($sequence,$unique));
        if ($matches > $bestMatches || ($matches === $bestMatches && $sum > $bestSum)) {
            $best = $sequence;
            $bestMatches = $matches;
            $bestSum = $sum;
        }
    }
    return ['sequence'=>$best,'matches'=>max(0,$bestMatches)];
}

function bot_hold_sequence(array $dice, array $sequence): array
{
    $held = [false,false,false,false,false];
    $used = [];
    foreach (bot_normalize_dice($dice) as $index=>$value) {
        if (in_array($value,$sequence,true) && !isset($used[$value])) {
            $held[$index] = true;
            $used[$value] = true;
        }
    }
    return $held;
}

function bot_full_house_hold(array $dice): array
{
    $dice = bot_normalize_dice($dice);
    $counts = bot_value_counts($dice);
    $ranked = bot_ranked_faces($dice);
    $keepFaces = [];

    foreach ($ranked as $face) {
        if ($counts[$face] >= 2) $keepFaces[] = $face;
        if (count($keepFaces) >= 2) break;
    }
    if (!$keepFaces) $keepFaces[] = $ranked[0] ?? 6;
    if (count($keepFaces) === 1 && ($counts[$keepFaces[0]] ?? 0) >= 3) {
        foreach ($ranked as $face) {
            if ($face !== $keepFaces[0] && ($counts[$face] ?? 0) >= 1) {
                $keepFaces[] = $face;
                break;
            }
        }
    }

    $limits = [];
    foreach ($keepFaces as $position=>$face) {
        $limits[$face] = $position === 0 ? 3 : 2;
    }
    $held = [false,false,false,false,false];
    $kept = [];
    foreach ($dice as $index=>$value) {
        if (!isset($limits[$value])) continue;
        $kept[$value] = ($kept[$value] ?? 0) + 1;
        if ($kept[$value] <= $limits[$value]) $held[$index] = true;
    }
    return $held;
}

function bot_school_strategy(PDO $pdo, array $room, int $userId, array $dice, int $rollsUsed): array
{
    $available = classic_available_categories($pdo,$room,$userId);
    $faceByKey = ['ones'=>1,'twos'=>2,'threes'=>3,'fours'=>4,'fives'=>5,'sixes'=>6];
    $counts = bot_value_counts($dice);
    $remaining = max(0,MAX_ROLLS-$rollsUsed);
    $bestKey = '';
    $bestFace = 1;
    $bestUtility = -INF;

    foreach ($available as $key=>$meta) {
        if (!isset($faceByKey[$key])) continue;
        $face = $faceByKey[$key];
        $count = $counts[$face] ?? 0;
        $hitProbability = $remaining > 0 ? 1 - pow(5 / 6,$remaining) : 0.0;
        $expectedCount = $count + (5-$count)*$hitProbability;
        $expectedPoints = ($expectedCount-3)*$face;
        $utility = $expectedPoints*10 + $count*3 + $face/10;
        if ($utility > $bestUtility) {
            $bestUtility = $utility;
            $bestKey = $key;
            $bestFace = $face;
        }
    }
    if ($bestKey === '') throw new RuntimeException('Боту недоступны строки школы.');

    $score = score_classic_category($dice,$bestKey,$rollsUsed);
    return [
        'category_key'=>$bestKey,
        'combo'=>$score,
        'held'=>bot_hold_face($dice,$bestFace),
        'should_score'=>$rollsUsed >= MAX_ROLLS || ($counts[$bestFace] ?? 0) === 5,
        'target'=>'school',
    ];
}

function bot_poker_target_utility(string $key, array $dice, int $rollsUsed): array
{
    $counts = bot_value_counts($dice);
    $ranked = bot_ranked_faces($dice);
    $topFace = $ranked[0] ?? 6;
    $topCount = $counts[$topFace] ?? 0;
    $remaining = max(0,MAX_ROLLS-$rollsUsed);
    $sum = array_sum(bot_normalize_dice($dice));
    $held = [false,false,false,false,false];
    $utility = -1000.0;

    switch ($key) {
        case 'poker':
            $held = bot_hold_face($dice,$topFace,5);
            $utility = $topCount*13 + $remaining*2 + $topFace/20;
            break;
        case 'four_kind':
            $held = bot_hold_face($dice,$topFace,4);
            $utility = min(4,$topCount)*11 + $remaining*1.5 + $topFace/15;
            if ($topCount === 5) $utility -= 5;
            break;
        case 'full_house':
            $held = bot_full_house_hold($dice);
            $shape = array_values($counts);
            rsort($shape);
            $progress = min(3,$shape[0] ?? 0) + min(2,$shape[1] ?? 0);
            $utility = $progress*9.5 + $remaining*1.3 + $sum/60;
            break;
        case 'large_straight':
            $best = bot_best_sequence($dice,[[1,2,3,4,5],[2,3,4,5,6]]);
            $held = bot_hold_sequence($dice,$best['sequence']);
            $utility = $best['matches']*10 + $remaining*1.7 + array_sum($best['sequence'])/50;
            break;
        case 'small_straight':
            $best = bot_best_sequence($dice,[[1,2,3,4],[2,3,4,5],[3,4,5,6]]);
            $held = bot_hold_sequence($dice,$best['sequence']);
            $utility = $best['matches']*8.3 + $remaining*1.2 + array_sum($best['sequence'])/60;
            break;
        case 'chance':
            $held = array_map(static fn(int $value): bool => $value >= 4,bot_normalize_dice($dice));
            $utility = $sum*0.55 - ($remaining > 0 ? 7 : 0);
            break;
    }
    return ['utility'=>$utility,'held'=>$held];
}

function bot_poker_strategy(PDO $pdo, array $room, int $userId, array $dice, int $rollsUsed): array
{
    $available = classic_available_categories($pdo,$room,$userId);
    if (!$available) throw new RuntimeException('Боту недоступны покерные комбинации.');

    $previews = [];
    foreach ($available as $key=>$meta) $previews[$key] = score_classic_category($dice,$key,$rollsUsed);

    if ($rollsUsed >= MAX_ROLLS) {
        $final = array_values($previews);
        usort($final,static function(array $a,array $b): int {
            if ((bool)$a['valid'] !== (bool)$b['valid']) return $a['valid'] ? -1 : 1;
            return (int)$b['points'] <=> (int)$a['points'];
        });
        $combo = $final[0];
        return ['category_key'=>$combo['key'],'combo'=>$combo,'held'=>[true,true,true,true,true],'should_score'=>true,'target'=>'final'];
    }

    foreach (['poker','large_straight','full_house','four_kind'] as $key) {
        if (isset($previews[$key]) && !empty($previews[$key]['valid'])) {
            return ['category_key'=>$key,'combo'=>$previews[$key],'held'=>[true,true,true,true,true],'should_score'=>true,'target'=>'made'];
        }
    }

    if (isset($previews['small_straight']) && !empty($previews['small_straight']['valid'])) {
        $largeProgress = isset($available['large_straight']) ? bot_best_sequence($dice,[[1,2,3,4,5],[2,3,4,5,6]])['matches'] : 0;
        if ($rollsUsed >= 2 || $largeProgress < 4) {
            return ['category_key'=>'small_straight','combo'=>$previews['small_straight'],'held'=>[true,true,true,true,true],'should_score'=>true,'target'=>'made'];
        }
    }

    if (count($available) === 1 && isset($previews['chance'])) {
        return ['category_key'=>'chance','combo'=>$previews['chance'],'held'=>[true,true,true,true,true],'should_score'=>true,'target'=>'only'];
    }
    if (isset($previews['chance']) && (int)$previews['chance']['points'] >= 27) {
        return ['category_key'=>'chance','combo'=>$previews['chance'],'held'=>[true,true,true,true,true],'should_score'=>true,'target'=>'high_chance'];
    }

    $bestKey = '';
    $bestHeld = [false,false,false,false,false];
    $bestUtility = -INF;
    foreach (array_keys($available) as $key) {
        $target = bot_poker_target_utility($key,$dice,$rollsUsed);
        if ($target['utility'] > $bestUtility) {
            $bestUtility = $target['utility'];
            $bestKey = $key;
            $bestHeld = $target['held'];
        }
    }
    if ($bestKey === '') $bestKey = array_key_first($available);
    return [
        'category_key'=>$bestKey,
        'combo'=>$previews[$bestKey],
        'held'=>$bestHeld,
        'should_score'=>false,
        'target'=>'pursue',
    ];
}

function bot_classic_strategy(PDO $pdo, array $room, int $userId, array $dice, int $rollsUsed): array
{
    if (classic_stage_for_round($room,(int)$room['current_round']) === 'school') {
        return bot_school_strategy($pdo,$room,$userId,$dice,$rollsUsed);
    }
    return bot_poker_strategy($pdo,$room,$userId,$dice,$rollsUsed);
}

function bot_legacy_strategy(array $dice, int $rollsUsed): array
{
    $combo = score_dice($dice);
    if ($rollsUsed >= MAX_ROLLS || in_array((string)$combo['key'],['poker','four_kind','full_house','large_straight'],true)) {
        $combo['stage'] = 'legacy';
        return ['category_key'=>(string)$combo['key'],'combo'=>$combo,'held'=>[true,true,true,true,true],'should_score'=>true,'target'=>'legacy_made'];
    }
    $ranked = bot_ranked_faces($dice);
    $topFace = $ranked[0] ?? 6;
    $counts = bot_value_counts($dice);
    if (($counts[$topFace] ?? 0) >= 2) $held = bot_hold_face($dice,$topFace);
    else {
        $best = bot_best_sequence($dice,[[1,2,3,4,5],[2,3,4,5,6]]);
        $held = bot_hold_sequence($dice,$best['sequence']);
    }
    $combo['stage'] = 'legacy';
    return ['category_key'=>(string)$combo['key'],'combo'=>$combo,'held'=>$held,'should_score'=>false,'target'=>'legacy_pursue'];
}

function bot_turn_action_delay(array $turn): int
{
    $base = setting_int('bot_think_seconds',3,1,12);
    $rollsUsed = (int)($turn['rolls_used'] ?? 0);
    if ($rollsUsed === 0) return $base + ((int)$turn['id'] % 3);
    return max(1,min(4,(int)ceil($base/2))) + (((int)$turn['id']+$rollsUsed) % 2);
}

function bot_turn_action_due(array $turn, bool $force): bool
{
    if ($force) return true;
    $reference = (string)(($turn['rolls_used'] ?? 0) > 0 ? ($turn['updated_at'] ?? '') : ($turn['created_at'] ?? ''));
    $started = strtotime($reference !== '' ? $reference : 'now');
    return $started <= time()-bot_turn_action_delay($turn);
}

function bot_score_and_advance(PDO $pdo, array $room, array $turn, array $strategy): void
{
    $roomId = (int)$room['id'];
    $currentId = (int)$room['current_player_id'];
    $dice = bot_normalize_dice(json_decode((string)$turn['dice_json'],true) ?: [0,0,0,0,0]);
    $rollsUsed = (int)$turn['rolls_used'];
    $combo = $strategy['combo'];
    $categoryKey = (string)$strategy['category_key'];
    $stage = (string)($combo['stage'] ?? (room_uses_classic_rules($room) ? classic_stage_for_round($room,(int)$room['current_round']) : 'legacy'));

    $insert = $pdo->prepare(
        'INSERT IGNORE INTO game_round_scores (room_id,round_no,user_id,combination_key,combination_name,points,dice_json,rolls_used,stage_key,auto_scored)
         VALUES (?,?,?,?,?,?,?,?,?,1)'
    );
    $insert->execute([$roomId,(int)$room['current_round'],$currentId,$categoryKey,(string)$combo['name'],(int)$combo['points'],json_encode($dice),$rollsUsed,$stage]);
    if ($insert->rowCount()===1 && score_counts_to_total($stage)) {
        $pdo->prepare('UPDATE game_players SET total_score=total_score+? WHERE room_id=? AND user_id=?')
            ->execute([(int)$combo['points'],$roomId,$currentId]);
    }
    $pdo->prepare("UPDATE game_turns SET held_json='[true,true,true,true,true]',status='scored',combination_key=?,combination_name=?,points=? WHERE id=?")
        ->execute([$categoryKey,(string)$combo['name'],(int)$combo['points'],(int)$turn['id']]);
    advance_game($pdo,$room);
}

function process_bot_game_turn(PDO $pdo, int $roomId, bool $force = false): bool
{
    // Each invocation performs exactly one visible bot action: roll, hold, reroll or score.
    $ownTransaction = !$pdo->inTransaction();
    try {
        if ($ownTransaction) $pdo->beginTransaction();
        $stmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id=? FOR UPDATE');
        $stmt->execute([$roomId]);
        $room = $stmt->fetch();
        if (!$room || ($room['status'] ?? '') !== 'playing' || empty($room['current_player_id'])) {
            if ($ownTransaction) $pdo->commit();
            return false;
        }

        $currentId = (int)$room['current_player_id'];
        if (celebration_lock_active($room)) {
            if ($ownTransaction) $pdo->commit();
            return false;
        }
        if (!user_is_bot($pdo,$currentId)) {
            if ($ownTransaction) $pdo->commit();
            return false;
        }

        $turn = create_turn_if_missing($pdo,$roomId,(int)$room['current_round'],$currentId);
        $lock = $pdo->prepare('SELECT * FROM game_turns WHERE id=? FOR UPDATE');
        $lock->execute([(int)$turn['id']]);
        $turn = $lock->fetch();
        if (!$turn || ($turn['status'] ?? '') !== 'active') {
            if ($ownTransaction) $pdo->commit();
            return false;
        }
        if (!bot_turn_action_due($turn,$force)) {
            if ($ownTransaction) $pdo->commit();
            return false;
        }

        $dice = bot_normalize_dice(json_decode((string)$turn['dice_json'],true) ?: [0,0,0,0,0]);
        $held = array_values(array_map('boolval',json_decode((string)$turn['held_json'],true) ?: [false,false,false,false,false]));
        $rollsUsed = (int)$turn['rolls_used'];

        if ($rollsUsed > 0) {
            $strategy = room_uses_classic_rules($room)
                ? bot_classic_strategy($pdo,$room,$currentId,$dice,$rollsUsed)
                : bot_legacy_strategy($dice,$rollsUsed);
            if (!empty($strategy['should_score'])) {
                bot_score_and_advance($pdo,$room,$turn,$strategy);
                if ($ownTransaction) $pdo->commit();
                return true;
            }
            $held = $strategy['held'];
        }

        if ($rollsUsed < MAX_ROLLS) {
            $before = $dice;
            $dice = roll_dice($dice,$held);
            $rollsUsed++;
            if ($help = hero_help_roll($pdo,$room,$currentId,$before,$held,$dice)) $dice = $help['dice'];
            if ($rollsUsed > 1 && hero_room_is_training($room)) {
                $luck = hero_bot_luck($pdo,$room,$currentId,$before,$held,$dice,$rollsUsed,(string)$strategy['category_key']);
                if ($luck) $dice = $luck['dice'];
            }
            $strategy = room_uses_classic_rules($room)
                ? bot_classic_strategy($pdo,$room,$currentId,$dice,$rollsUsed)
                : bot_legacy_strategy($dice,$rollsUsed);
            $held = $strategy['held'];
            $pdo->prepare('UPDATE game_turns SET dice_json=?,held_json=?,rolls_used=? WHERE id=?')
                ->execute([json_encode($dice),json_encode(array_values(array_map('boolval',$held))),$rollsUsed,(int)$turn['id']]);
            // A bot's intermediate roll no longer holds the table either, to match api/game_roll.php.
            if ($ownTransaction) $pdo->commit();
            return true;
        }

        $strategy = room_uses_classic_rules($room)
            ? bot_classic_strategy($pdo,$room,$currentId,$dice,$rollsUsed)
            : bot_legacy_strategy($dice,$rollsUsed);
        bot_score_and_advance($pdo,$room,$turn,$strategy);
        if ($ownTransaction) $pdo->commit();
        return true;
    } catch (Throwable $e) {
        if ($ownTransaction && $pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}


/** Scores and advances a turn after the 60 second server deadline. */
function process_expired_game_turn(PDO $pdo, int $roomId): bool
{
    $ownTransaction = !$pdo->inTransaction();
    try {
        if ($ownTransaction) $pdo->beginTransaction();
        $stmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id=? FOR UPDATE');
        $stmt->execute([$roomId]);
        $room = $stmt->fetch();
        if (!$room || ($room['status'] ?? '') !== 'playing' || empty($room['current_player_id'])) {
            if ($ownTransaction) $pdo->commit();
            return false;
        }

        if (celebration_lock_active($room)) {
            if ($ownTransaction) $pdo->commit();
            return false;
        }
        $turn = create_turn_if_missing($pdo,$roomId,(int)$room['current_round'],(int)$room['current_player_id']);
        $lock = $pdo->prepare('SELECT * FROM game_turns WHERE id=? FOR UPDATE');
        $lock->execute([(int)$turn['id']]);
        $turn = $lock->fetch();
        if (!$turn || ($turn['status'] ?? '') !== 'active' || !game_turn_is_expired($turn)) {
            if ($ownTransaction) $pdo->commit();
            return false;
        }

        // Бот, чей ход «просрочен», доигрывает его своей обычной стратегией. Раньше за
        // него делался случайный автоход, и бота можно было обыграть, просто перестав
        // опрашивать стол во время его хода.
        if (user_is_bot($pdo, (int)$turn['user_id'])) {
            for ($step = 0; $step < MAX_ROLLS + 2; $step++) {
                if (!process_bot_game_turn($pdo, $roomId, true)) break;
                $check = $pdo->prepare('SELECT status FROM game_turns WHERE id=?');
                $check->execute([(int)$turn['id']]);
                if ($check->fetchColumn() !== 'active') break;
            }
            if ($ownTransaction) $pdo->commit();
            return true;
        }

        $dice = json_decode((string)$turn['dice_json'],true) ?: [0,0,0,0,0];
        $rollsUsed = (int)$turn['rolls_used'];
        if ($rollsUsed < 1) {
            $dice = roll_dice([0,0,0,0,0],[false,false,false,false,false]);
            $rollsUsed = 1;
        }

        if (room_uses_classic_rules($room)) {
            $previews = classic_category_previews($pdo,$room,(int)$turn['user_id'],$dice,$rollsUsed);
            if (!$previews) throw new RuntimeException('Нет доступной категории для автоматического завершения хода.');
            usort($previews,static function(array $a,array $b): int {
                if ((bool)$a['valid'] !== (bool)$b['valid']) return (bool)$a['valid'] ? -1 : 1;
                return (int)$b['points'] <=> (int)$a['points'];
            });
            $combo = $previews[0];
            $categoryKey = (string)$combo['key'];
            $stage = (string)$combo['stage'];
        } else {
            $combo = score_dice($dice);
            $categoryKey = (string)$combo['key'];
            $stage = 'legacy';
        }

        $insert = $pdo->prepare(
            'INSERT IGNORE INTO game_round_scores (room_id,round_no,user_id,combination_key,combination_name,points,dice_json,rolls_used,stage_key,auto_scored)
             VALUES (?,?,?,?,?,?,?,?,?,1)'
        );
        $insert->execute([$roomId,(int)$room['current_round'],(int)$turn['user_id'],$categoryKey,(string)$combo['name'],(int)$combo['points'],json_encode($dice),$rollsUsed,$stage]);
        if ($insert->rowCount()===1 && score_counts_to_total($stage)) {
            $pdo->prepare('UPDATE game_players SET total_score=total_score+? WHERE room_id=? AND user_id=?')->execute([(int)$combo['points'],$roomId,(int)$turn['user_id']]);
        }
        $pdo->prepare("UPDATE game_turns SET dice_json=?,held_json='[false,false,false,false,false]',rolls_used=?,status='scored',combination_key=?,combination_name=?,points=? WHERE id=?")
            ->execute([json_encode($dice),$rollsUsed,$categoryKey,(string)$combo['name'],(int)$combo['points'],(int)$turn['id']]);
        // Турнир: 3 автохода подряд — тех. поражение, дальше стол не продолжается
        if (tournament_check_afk($pdo, $room, (int)$turn['user_id'])) {
            if ($ownTransaction) $pdo->commit();
            return true;
        }
        advance_game($pdo,$room);
        if ($ownTransaction) $pdo->commit();
        return true;
    } catch (Throwable $e) {
        if ($ownTransaction && $pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}


function match_reward_value(int $baseValue, array $room): int
{
    $rounds = (int)($room['total_rounds'] ?? 12);
    if ($rounds > 6) return $baseValue;
    if ($baseValue === 0) return 0;
    $scaled = (int)round($baseValue / 2);
    if ($scaled === 0) return $baseValue > 0 ? 1 : -1;
    return $scaled;
}

/** Стол брошен раньше, чем сыграны два полных раунда. */
function room_left_too_early(array $room): bool
{
    return (int)($room['current_round'] ?? 1) < 3;
}

/** Формат турнира, к которому относится стол: cup или sitgo. */
function tournament_match_format(PDO $pdo, array $room): string
{
    $stmt = $pdo->prepare('SELECT t.format FROM tournament_matches m JOIN tournaments t ON t.id=m.tournament_id WHERE m.id=?');
    $stmt->execute([(int)$room['tournament_match_id']]);
    return (string)$stmt->fetchColumn();
}

/**
 * Даёт ли партия рейтинг и опыт. Одна и та же пара живых игроков получает их
 * не больше чем за rated_pair_daily_limit партий в сутки, иначе рейтинг
 * перегоняют между своими аккаунтами. Партии с ботами не ограничены.
 */
function room_results_rated(PDO $pdo, array $room): bool
{
    $limit = setting_int('rated_pair_daily_limit', 5, 1, 100);
    $roomId = (int)$room['id'];
    $stmt = $pdo->prepare('SELECT gp.user_id FROM game_players gp JOIN users u ON u.id = gp.user_id WHERE gp.room_id = ? AND u.is_bot = 0');
    $stmt->execute([$roomId]);
    $humans = array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
    if (count($humans) < 2) return true;
    // Кубки по расписанию считаются всегда; быстрый турнир двое своих собирают за минуту
    if (!empty($room['tournament_match_id'])) {
        if (tournament_match_format($pdo, $room) !== 'sitgo') return true;
    }
    $pair = $pdo->prepare(
        "SELECT COUNT(*) FROM game_rooms gr
         JOIN game_players a ON a.room_id = gr.id AND a.user_id = ?
         JOIN game_players b ON b.room_id = gr.id AND b.user_id = ?
         LEFT JOIN tournament_matches tm ON tm.id = gr.tournament_match_id
         LEFT JOIN tournaments t ON t.id = tm.tournament_id
         WHERE gr.status = 'finished' AND (gr.tournament_match_id IS NULL OR t.format = 'sitgo')
           AND gr.finished_at >= CURRENT_DATE() AND gr.id <> ?"
    );
    for ($i = 0; $i < count($humans); $i++) {
        for ($j = $i + 1; $j < count($humans); $j++) {
            $pair->execute([$humans[$i], $humans[$j], $roomId]);
            if ((int)$pair->fetchColumn() >= $limit) return false;
        }
    }
    return true;
}

function abandonment_percent_for_position(int $position): int
{
    if ($position === 1) return setting_int('abandon_reward_first', 50, 0, 100);
    if ($position === 2) return setting_int('abandon_reward_second', 30, 0, 100);
    if ($position === 3) return setting_int('abandon_reward_third', 10, 0, 100);
    return 0;
}

/**
 * Applies an abandonment fine and anti-farm compensation.
 * The leaver already paid the entry fee at game start. They additionally pay
 * a configurable fine. The original stake plus collected fine form a reward
 * pool. Each remaining player can receive only three such rewards per day:
 * 50%, 30%, then 10% of their equal share. Everything else is burned.
 */
function handle_player_abandonment(PDO $pdo, array $room, int $leaverId): array
{
    if (function_exists('live_publish')) live_publish((int)$room['id']);
    $roomId = (int)$room['id'];
    $entryFee = max(0, (int)$room['entry_fee']);

    $existing = $pdo->prepare('SELECT * FROM abandonment_events WHERE room_id = ? AND leaver_id = ? LIMIT 1');
    $existing->execute([$roomId, $leaverId]);
    if ($existing->fetch()) {
        return ['extra_penalty' => 0, 'reward_pool' => 0, 'distributed' => 0, 'ended' => false];
    }

    $walletStmt = $pdo->prepare('SELECT coins FROM users WHERE id = ? FOR UPDATE');
    $walletStmt->execute([$leaverId]);
    $coins = max(0, (int)$walletStmt->fetchColumn());
    $penaltyPercent = setting_int('leave_penalty_percent', 50, 0, 500);
    $targetPenalty = (int)floor($entryFee * $penaltyPercent / 100);
    $extraPenalty = min($coins, $targetPenalty);

    $leaverUpdate = $pdo->prepare(
        'UPDATE users SET coins = GREATEST(0, coins - ?), losses = losses + 1 WHERE id = ?'
    );
    $leaverUpdate->execute([$extraPenalty, $leaverId]);
    change_user_rating($pdo, $leaverId, match_reward_value(-10, $room));
    award_xp($pdo, $leaverId, match_reward_value(10, $room));

    $rewardPool = $entryFee + $extraPenalty;
    $eventStmt = $pdo->prepare(
        'INSERT INTO abandonment_events (room_id, leaver_id, entry_fee, extra_penalty, reward_pool) VALUES (?, ?, ?, ?, ?)'
    );
    $eventStmt->execute([$roomId, $leaverId, $entryFee, $extraPenalty, $rewardPool]);
    $eventId = (int)$pdo->lastInsertId();

    $activeStmt = $pdo->prepare(
        'SELECT gp.user_id FROM game_players gp WHERE gp.room_id = ? AND gp.left_at IS NULL ORDER BY gp.seat_no FOR UPDATE'
    );
    $activeStmt->execute([$roomId]);
    $activeIds = array_map('intval', $activeStmt->fetchAll(PDO::FETCH_COLUMN));
    $activeCount = count($activeIds);
    $distributed = 0;
    $dailyLimit = setting_int('abandon_reward_daily_limit', 3, 0, 3);
    $baseShare = $activeCount > 0 ? intdiv($rewardPool, $activeCount) : 0;

    $dailyStmt = $pdo->prepare('SELECT COUNT(*) FROM abandonment_rewards WHERE recipient_id = ? AND reward_date = CURRENT_DATE()');
    $rewardInsert = $pdo->prepare(
        'INSERT INTO abandonment_rewards (event_id, recipient_id, reward_percent, reward_coins, reward_date)
         VALUES (?, ?, ?, ?, CURRENT_DATE())'
    );
    $creditStmt = $pdo->prepare('UPDATE users SET coins = coins + ? WHERE id = ?');

    foreach ($activeIds as $recipientId) {
        $dailyStmt->execute([$recipientId]);
        $alreadyReceived = (int)$dailyStmt->fetchColumn();
        if ($alreadyReceived >= $dailyLimit) continue;

        $position = $alreadyReceived + 1;
        $percent = abandonment_percent_for_position($position);
        if ($percent <= 0) continue;

        $reward = (int)floor($baseShare * $percent / 100);
        $rewardInsert->execute([$eventId, $recipientId, $percent, $reward]);
        if ($reward > 0) {
            $creditStmt->execute([$reward, $recipientId]);
            $distributed += $reward;
        }
    }

    $ended = false;
    if ($activeCount < 2) {
        finish_room_by_forfeit($pdo, $roomId);
        $ended = true;
    } elseif ((int)$room['current_player_id'] === $leaverId) {
        advance_game($pdo, $room);
    }

    return [
        'extra_penalty' => $extraPenalty,
        'reward_pool' => $rewardPool,
        'distributed' => $distributed,
        'ended' => $ended,
    ];
}

function finish_room_by_forfeit(PDO $pdo, int $roomId, string $reason = 'abandonment'): void
{
    if (function_exists('live_publish')) live_publish($roomId);
    $roomStmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id = ? FOR UPDATE');
    $roomStmt->execute([$roomId]);
    $room = $roomStmt->fetch();
    if (!$room || $room['status'] !== 'playing') return;

    $activeStmt = $pdo->prepare('SELECT user_id FROM game_players WHERE room_id = ? AND left_at IS NULL ORDER BY seat_no');
    $activeStmt->execute([$roomId]);
    $activeIds = array_map('intval', $activeStmt->fetchAll(PDO::FETCH_COLUMN));

    if (count($activeIds) === 1) {
        $winnerId = $activeIds[0];
        // The match cannot continue, so the remaining player's own stake is returned.
        // Партия, брошенная в первых раундах, и пары, которые слишком часто играют
        // друг с другом, не дают ни победы, ни рейтинга, ни опыта: иначе их накручивают
        // вторым аккаунтом, который садится за стол и сразу выходит.
        $early = room_left_too_early($room) && !(!empty($room['tournament_match_id']) && tournament_match_format($pdo, $room) === 'cup');
        $rated = !$early && room_results_rated($pdo, $room);
        $pdo->prepare('UPDATE users SET coins = coins + ?, wins = wins + ? WHERE id = ?')
            ->execute([(int)$room['entry_fee'], $rated ? 1 : 0, $winnerId]);
        if ($rated) {
            change_user_rating($pdo, $winnerId, match_reward_value(10, $room));
            award_xp($pdo, $winnerId, match_reward_value(60, $room));
        }
        $pdo->prepare(
            "UPDATE game_rooms SET status = 'finished', current_player_id = NULL, winner_id = ?, finish_reason = 'abandonment', finished_at = NOW() WHERE id = ?"
        )->execute([$winnerId, $roomId]);
        hero_cards_settle_room($pdo, $roomId);
        if (!empty($room['tournament_match_id'])) {
            tournament_on_room_finished($pdo, $roomId, $winnerId, in_array($reason, ['surrender', 'afk', 'judge', 'disqualified'], true) ? $reason : 'surrender');
        }
        return;
    }

    $pdo->prepare(
        "UPDATE game_rooms SET status = 'cancelled', current_player_id = NULL, finish_reason = 'abandonment', finished_at = NOW() WHERE id = ?"
    )->execute([$roomId]);
    hero_cards_settle_room($pdo, $roomId);
    finish_room_cancel_hook($pdo, $roomId, $room);
}

/** Стол закрыт без результата (админ, сбой). Турнирный матч переигрывается. */
function finish_room_cancel_hook(PDO $pdo, int $roomId, array $room): void
{
    if (!empty($room['tournament_match_id'])) tournament_on_room_cancelled($pdo, $roomId);
}

function combo_gif_delay_seconds(): int
{
    return max(1, min(8, (int)setting_int('combo_gif_delay_seconds', 3, 1, 8)));
}

/**
 * Сколько держать стол, когда ход переходит к следующему игроку.
 *
 * Это единственное место, где теперь играет гифка, поэтому к базовой задержке
 * добавлены две секунды: реакцию нужно успеть рассмотреть. Плюс живёт здесь, а
 * не в настройке, потому что миграции переписывают combo_gif_delay_seconds
 * значением «3» при каждом обновлении игры.
 */
function turn_handover_delay_seconds(): int
{
    return combo_gif_delay_seconds() + 2;
}

function celebration_lock_active(array $room): bool
{
    $until = trim((string)($room['celebration_until'] ?? ''));
    return $until !== '' && strtotime($until) > time();
}

/** Пауза между ходами для экрана: номер, сколько осталось и кто уже закрыл карточку. null — паузы нет. */
function turn_hold_state(array $room): ?array
{
    if (($room['status'] ?? '') !== 'playing' || !celebration_lock_active($room)) return null;
    $until = strtotime((string)$room['celebration_until']);
    return [
        'id' => (string)$until,
        'ms' => max(0, (int)round(($until - microtime(true)) * 1000)),
        'seen' => array_map('intval', array_filter(explode(',', (string)($room['celebration_seen'] ?? '')))),
    ];
}

/**
 * Игрок закрыл карточку прошлого хода. Закрыли все живые игроки за столом — ждать больше
 * нечего, и следующий бросок открывается сразу; иначе пауза кончится сама, по времени.
 */
function turn_hold_seen(PDO $pdo, int $roomId, int $userId, string $holdId): bool
{
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id=? FOR UPDATE');
        $stmt->execute([$roomId]);
        $room = $stmt->fetch();
        $hold = $room ? turn_hold_state($room) : null;
        $released = $hold === null;
        if ($hold !== null && hash_equals($hold['id'], $holdId)) {
            $stmt = $pdo->prepare('SELECT p.user_id FROM game_players p JOIN users u ON u.id=p.user_id WHERE p.room_id=? AND p.left_at IS NULL AND u.is_bot=0');
            $stmt->execute([$roomId]);
            $people = array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
            if (in_array($userId, $people, true)) {
                $seen = array_values(array_unique([...$hold['seen'], $userId]));
                $released = array_diff($people, $seen) === [];
                $pdo->prepare('UPDATE game_rooms SET celebration_seen=?, celebration_until=? WHERE id=?')
                    ->execute([implode(',', $seen), $released ? null : $room['celebration_until'], $roomId]);
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    if ($released && $hold !== null && function_exists('live_publish')) live_publish($roomId);
    return $released;
}

function advance_game(PDO $pdo, array $room): void
{
    if (function_exists('live_publish')) live_publish((int)$room['id']);
    $playersStmt = $pdo->prepare('SELECT * FROM game_players WHERE room_id = ? AND left_at IS NULL ORDER BY seat_no');
    $playersStmt->execute([(int)$room['id']]);
    $players = $playersStmt->fetchAll();
    if (count($players) < 2) {
        finish_room_by_forfeit($pdo, (int)$room['id']);
        return;
    }

    $round = (int)$room['current_round'];
    $scoredStmt = $pdo->prepare("SELECT user_id FROM game_turns WHERE room_id = ? AND round_no = ? AND status = 'scored'");
    $scoredStmt->execute([(int)$room['id'], $round]);
    $scoredIds = array_map('intval', $scoredStmt->fetchAll(PDO::FETCH_COLUMN));

    foreach ($players as $player) {
        if (!in_array((int)$player['user_id'], $scoredIds, true)) {
            $nextId = (int)$player['user_id'];
            $lockUntil = date('Y-m-d H:i:s', time() + turn_handover_delay_seconds());
            $pdo->prepare("UPDATE game_rooms SET current_player_id = ?, celebration_until = ?, celebration_seen = '' WHERE id = ?")->execute([$nextId, $lockUntil, (int)$room['id']]);
            create_turn_if_missing($pdo, (int)$room['id'], $round, $nextId);
            return;
        }
    }

    if (room_uses_classic_rules($room) && $round === 6) {
        classic_apply_school_bonus($pdo, (int)$room['id']);
    }

    $nextRound = $round + 1;
    if ($nextRound > room_effective_total_rounds($room) && !tournament_room_needs_tiebreak($pdo, $room, $round)) {
        finish_room($pdo, (int)$room['id']);
        return;
    }

    $firstId = (int)$players[0]['user_id'];
    $lockUntil = date('Y-m-d H:i:s', time() + turn_handover_delay_seconds());
    $pdo->prepare("UPDATE game_rooms SET current_round = ?, current_player_id = ?, celebration_until = ?, celebration_seen = '' WHERE id = ?")
        ->execute([$nextRound, $firstId, $lockUntil, (int)$room['id']]);
    create_turn_if_missing($pdo, (int)$room['id'], $nextRound, $firstId);
}

/** Admin/server cancellation: only active players get their own stake back. */
function finish_room_cancelled(PDO $pdo, int $roomId): void
{
    if (function_exists('live_publish')) live_publish($roomId);
    $roomStmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id = ? FOR UPDATE');
    $roomStmt->execute([$roomId]);
    $room = $roomStmt->fetch();
    if (!$room || $room['status'] !== 'playing') return;

    $playersStmt = $pdo->prepare('SELECT user_id FROM game_players WHERE room_id = ? AND left_at IS NULL');
    $playersStmt->execute([$roomId]);
    $refund = $pdo->prepare('UPDATE users SET coins = coins + ? WHERE id = ?');
    foreach ($playersStmt->fetchAll() as $player) {
        $refund->execute([(int)$room['entry_fee'], (int)$player['user_id']]);
    }
    $pdo->prepare(
        "UPDATE game_rooms SET status = 'cancelled', current_player_id = NULL, finish_reason = 'admin_cancel', finished_at = NOW() WHERE id = ?"
    )->execute([$roomId]);
    hero_cards_settle_room($pdo, $roomId);
    finish_room_cancel_hook($pdo, $roomId, $room);
}

function finish_room(PDO $pdo, int $roomId): void
{
    if (function_exists('live_publish')) live_publish($roomId);
    $roomStmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id = ? FOR UPDATE');
    $roomStmt->execute([$roomId]);
    $room = $roomStmt->fetch();
    if (!$room || $room['status'] !== 'playing') return;

    $playersStmt = $pdo->prepare(
        'SELECT gp.*, u.username FROM game_players gp JOIN users u ON u.id = gp.user_id
         WHERE gp.room_id = ? AND gp.left_at IS NULL ORDER BY gp.total_score DESC, gp.seat_no ASC'
    );
    $playersStmt->execute([$roomId]);
    $players = $playersStmt->fetchAll();
    if (count($players) < 2) {
        finish_room_by_forfeit($pdo, $roomId);
        return;
    }

    $topScore = max(array_map(static fn(array $p): int => (int)$p['total_score'], $players));
    $winners = array_values(array_filter($players, static fn(array $p): bool => (int)$p['total_score'] === $topScore));
    if (!empty($room['tournament_match_id'])) {
        // В турнире ничьей нет: перебой, затем покерная часть, затем посев
        $tWinner = tournament_room_winner($pdo, $room);
        $winners = array_values(array_filter($players, static fn(array $p): bool => (int)$p['user_id'] === $tWinner));
    }
    // Stakes of players who abandoned are handled separately and are not part of the normal pot.
    $pot = (int)$room['entry_fee'] * count($players);
    $prize = count($winners) > 0 ? intdiv($pot, count($winners)) : 0;
    $winnerIds = array_map(static fn(array $p): int => (int)$p['user_id'], $winners);
    $rated = room_results_rated($pdo, $room);

    foreach ($players as $player) {
        $playerId = (int)$player['user_id'];
        if (in_array($playerId, $winnerIds, true)) {
            $pdo->prepare('UPDATE users SET coins = coins + ?, wins = wins + 1 WHERE id = ?')
                ->execute([$prize, $playerId]);
            if ($rated) {
                change_user_rating($pdo, $playerId, match_reward_value(15, $room));
                award_xp($pdo, $playerId, match_reward_value(80, $room));
            }
        } else {
            $pdo->prepare('UPDATE users SET losses = losses + 1 WHERE id = ?')
                ->execute([$playerId]);
            if ($rated) {
                change_user_rating($pdo, $playerId, match_reward_value(-5, $room));
                award_xp($pdo, $playerId, match_reward_value(35, $room));
            }
        }
    }

    $winnerId = count($winners) === 1 ? (int)$winners[0]['user_id'] : null;
    $pdo->prepare(
        "UPDATE game_rooms SET status = 'finished', current_player_id = NULL, winner_id = ?, finish_reason = 'normal', finished_at = NOW() WHERE id = ?"
    )->execute([$winnerId, $roomId]);
    hero_cards_settle_room($pdo, $roomId);
    if (!empty($room['tournament_match_id'])) tournament_on_room_finished($pdo, $roomId, $winnerId, 'normal');
}

/**
 * Убрать заблокированного игрока отовсюду, где он держит других: открытые и
 * идущие столы, ставки карт, записи на турниры. Вызывающий держит транзакцию.
 * Турнирные шаги идут через судейские действия админки: до старта — снятие
 * с возвратом взноса, в идущем турнире — дисквалификация. Каждый шаг в своей
 * точке сохранения, чтобы сбой одного не откатывал остальные.
 */
function player_ban_cleanup(PDO $pdo, int $userId): int
{
    require_once __DIR__ . '/tournament_admin.php';
    $done = 0;
    $entries = $pdo->prepare(
        "SELECT te.tournament_id, te.status, t.status AS t_status FROM tournament_entries te
         JOIN tournaments t ON t.id = te.tournament_id
         WHERE te.user_id = ? AND te.status IN ('registered','checked_in','playing')
           AND t.status IN ('announced','registration','checkin','running')"
    );
    $entries->execute([$userId]);
    foreach ($entries->fetchAll() as $entry) {
        $action = $entry['t_status'] === 'running' ? ($entry['status'] === 'playing' ? 'disqualify' : null) : 'kick';
        if ($action === null) continue;
        $pdo->exec('SAVEPOINT ban_step');
        try {
            tadmin_action($pdo, $action, ['id' => (int)$entry['tournament_id'], 'user_id' => $userId, 'reason' => 'Аккаунт заблокирован.'], 'Система');
            $done++;
        } catch (Throwable $e) {
            $pdo->exec('ROLLBACK TO SAVEPOINT ban_step');
            error_log('ban cleanup tournament ' . $entry['tournament_id'] . ': ' . $e->getMessage());
        }
    }
    $rooms = $pdo->prepare(
        "SELECT gr.id FROM game_players gp JOIN game_rooms gr ON gr.id = gp.room_id
         WHERE gp.user_id = ? AND gp.left_at IS NULL AND gr.status IN ('waiting','playing')"
    );
    $rooms->execute([$userId]);
    foreach (array_map('intval', $rooms->fetchAll(PDO::FETCH_COLUMN)) as $roomId) {
        $pdo->exec('SAVEPOINT ban_step');
        try {
            $lock = $pdo->prepare('SELECT * FROM game_rooms WHERE id = ? FOR UPDATE');
            $lock->execute([$roomId]);
            $room = $lock->fetch();
            if (!$room || !in_array($room['status'], ['waiting', 'playing'], true)) continue;
            if (!empty($room['tournament_match_id'])) {
                tournament_forfeit_player($pdo, $room, $userId, 'disqualified');
            } elseif ($room['status'] === 'waiting') {
                if ((int)$room['creator_id'] === $userId) {
                    $pdo->prepare("UPDATE game_rooms SET status='cancelled',finish_reason='admin_ban',finished_at=NOW() WHERE id=?")->execute([$roomId]);
                    $pdo->prepare('UPDATE game_players SET left_at=NOW() WHERE room_id=? AND left_at IS NULL')->execute([$roomId]);
                    hero_stake_release($pdo, $roomId);
                } else {
                    $pdo->prepare('UPDATE game_players SET left_at=NOW() WHERE room_id=? AND user_id=? AND left_at IS NULL')->execute([$roomId, $userId]);
                    hero_stake_release($pdo, $roomId, $userId);
                }
            } else {
                $pdo->prepare('UPDATE game_players SET left_at=NOW() WHERE room_id=? AND user_id=? AND left_at IS NULL')->execute([$roomId, $userId]);
                handle_player_abandonment($pdo, $room, $userId);
            }
            $done++;
        } catch (Throwable $e) {
            $pdo->exec('ROLLBACK TO SAVEPOINT ban_step');
            error_log('ban cleanup room ' . $roomId . ': ' . $e->getMessage());
        }
    }
    return $done;
}

/**
 * Бан ставят и из админки Кооператива, которая меняет только флаг. Здесь
 * подбираются заблокированные игроки, которые ещё сидят за столами или
 * записаны на турниры.
 */
function banned_players_sweep(PDO $pdo, int $limit = 5): int
{
    $ids = $pdo->query(
        "SELECT u.id FROM users u WHERE u.is_banned = 1 AND (
            EXISTS (SELECT 1 FROM game_players gp JOIN game_rooms gr ON gr.id = gp.room_id
                    WHERE gp.user_id = u.id AND gp.left_at IS NULL AND gr.status IN ('waiting','playing'))
         OR EXISTS (SELECT 1 FROM tournament_entries te JOIN tournaments t ON t.id = te.tournament_id
                    WHERE te.user_id = u.id AND te.status IN ('registered','checked_in','playing')
                      AND t.status IN ('announced','registration','checkin','running')))
         LIMIT " . max(1, $limit)
    )->fetchAll(PDO::FETCH_COLUMN);
    $done = 0;
    foreach ($ids as $id) {
        try {
            $pdo->beginTransaction();
            $done += player_ban_cleanup($pdo, (int)$id);
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            error_log('banned sweep ' . $id . ': ' . $e->getMessage());
        }
    }
    return $done;
}
