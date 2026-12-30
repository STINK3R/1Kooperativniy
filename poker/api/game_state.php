<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
$user = require_auth(true);
$roomId = (int)($_GET['room_id'] ?? 0);
$room = room_by_id($roomId);
if (!$room) json_response(['ok' => false, 'error' => 'Стол не найден.'], 404);

$stmt = db()->prepare('SELECT 1 FROM game_players WHERE room_id = ? AND user_id = ?');
$stmt->execute([$roomId, (int)$user['id']]);
$spectator = !$stmt->fetchColumn();
if ($spectator) {
    $denied = spectator_denied(db(), $room, (int)$user['id']);
    if ($denied !== null) json_response(['ok' => false, 'error' => $denied], 403);
    if (!spectator_touch(db(), $roomId, (int)$user['id'])) json_response(['ok' => false, 'error' => 'Свободных мест для зрителей не осталось. Загляните чуть позже.'], 403);
}

if (!$spectator && !empty($room['tournament_match_id'])) {
    // Турнирный стол: игрок открыл стол — он на месте; оба на месте — отсчёт и старт
    try { tournament_mark_present(db(), $room, (int)$user['id']); if (tournament_check_ready_room(db(), $roomId)) live_publish($roomId); } catch (Throwable $ignored) {}
    try { tournaments_tick(); } catch (Throwable $ignored) {}
}
// Ход бота и просроченный ход делает тот, кто спросил стол, — остальным за столом сигнал
$turnWorkDue = true;
try { $turnWorkDue = game_room_turn_work_due(db(), $roomId); } catch (Throwable $ignored) {}
if ($turnWorkDue) {
    try { if (process_bot_game_turn(db(),$roomId)) live_publish($roomId); } catch (Throwable $ignored) {}
    try { if (process_expired_game_turn(db(),$roomId)) live_publish($roomId); } catch (Throwable $ignored) {}
}
$room = room_by_id($roomId);
if (!$room) json_response(['ok'=>false,'error'=>'Стол не найден.'],404);

$stmt = db()->prepare(
    'SELECT gp.user_id, gp.seat_no, gp.total_score,gp.school_bonus,gp.left_at, u.username, u.is_bot, u.level, u.rating, u.coins, u.wins, u.avatar, u.nickname_color, u.nickname_color_secondary, u.nickname_color_tertiary, u.nickname_effect, u.nickname_style_id, u.active_dice_skin_id, u.hero_collector_at,
            ds.slug dice_skin_slug, ds.name dice_skin_name, ds.face_color dice_face_color, ds.pip_color dice_pip_color, ds.edge_color dice_edge_color, ds.glow_color dice_glow_color, ds.material dice_material
     FROM game_players gp JOIN users u ON u.id = gp.user_id LEFT JOIN dice_skins ds ON ds.id=u.active_dice_skin_id WHERE gp.room_id = ? ORDER BY gp.seat_no'
);
$stmt->execute([$roomId]);
$players = $stmt->fetchAll();

$stmt = db()->prepare('SELECT round_no,user_id,combination_key,combination_name,points,dice_json,rolls_used,stage_key,result_mode,auto_scored,created_at FROM game_round_scores WHERE room_id=? ORDER BY round_no,id');
$stmt->execute([$roomId]);
$scores = $stmt->fetchAll();

$turn = null;
if ($room['status'] === 'playing' && $room['current_player_id']) {
    $stmt = db()->prepare('SELECT * FROM game_turns WHERE room_id = ? AND round_no = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$roomId, (int)$room['current_round'], (int)$room['current_player_id']]);
    $rawTurn = $stmt->fetch();
    if ($rawTurn) {
        $dice = json_decode($rawTurn['dice_json'], true) ?: [0,0,0,0,0];
        if ((int)$rawTurn['rolls_used'] > 0) {
            if (room_uses_classic_rules($room)) {
                $previews=classic_category_previews(db(),$room,(int)$rawTurn['user_id'],$dice,(int)$rawTurn['rolls_used']);
                $combo=$previews[0]??null;
            } else $combo=score_dice($dice);
        } else $combo=null;
        $turn = [
            'user_id' => (int)$rawTurn['user_id'],
            'dice' => array_map('intval', $dice),
            'held' => array_map('boolval', json_decode($rawTurn['held_json'], true) ?: [false,false,false,false,false]),
            'rolls_used' => (int)$rawTurn['rolls_used'],
            'status' => $rawTurn['status'],
            'started_at' => (string)($rawTurn['created_at'] ?? ''),
            'deadline_at' => !empty($rawTurn['deadline_at']) ? date(DATE_ATOM,strtotime((string)$rawTurn['deadline_at'])) : null,
            'remaining_seconds' => !empty($rawTurn['deadline_at']) ? max(0,strtotime((string)$rawTurn['deadline_at'])-time()) : game_turn_seconds($room),
            'combination' => $combo,
        ];
    }
}

$classicState=null;
if(room_uses_classic_rules($room)) {
    $previewDice=$turn['dice']??[0,0,0,0,0];
    $rolls=(int)($turn['rolls_used']??0);
    $stage=classic_stage_for_round($room,(int)$room['current_round']);
    $plan=classic_category_plan($room);
    $catalog=classic_category_catalog();
    $categories=[];
    $ownerId=(int)($room['current_player_id']??0);
    if($room['status']==='playing' && $ownerId>0) {
        $previewByKey=[];
        foreach(classic_category_previews(db(),$room,$ownerId,$previewDice,$rolls) as $preview) {
            $previewByKey[(string)$preview['key']]=$preview;
        }
        $usedStmt=db()->prepare('SELECT combination_key,combination_name,points,rolls_used,stage_key,result_mode FROM game_round_scores WHERE room_id=? AND user_id=?');
        $usedStmt->execute([$roomId,$ownerId]);
        $usedByKey=[];
        foreach($usedStmt->fetchAll() as $usedRow) $usedByKey[(string)$usedRow['combination_key']]=$usedRow;
        $stageKeys=$plan;
        if($stage==='tiebreak') {
            // Перебой: одна строка «Перебой N», очки только решают ничью
            $tbKey='tb'.max(1,(int)$room['current_round']-count($plan));
            $catalog[$tbKey]=classic_tiebreak_meta();
            $stageKeys=[$tbKey];
        }
        foreach($stageKeys as $key) {
            if(!isset($catalog[$key]) || (string)$catalog[$key]['stage']!==$stage) continue;
            $meta=$catalog[$key];
            if(isset($usedByKey[$key])) {
                $used=$usedByKey[$key];
                $points=(int)$used['points'];
                $categories[]=[
                    'key'=>$key,'name'=>$meta['name'],'description'=>$meta['description'],'points'=>$points,
                    'valid'=>false,'stage'=>$meta['stage'],'first_roll'=>false,'played'=>true,
                    'played_status'=>((string)($used['result_mode']??'positive')==='negative')?'cross':'scored',
                    'rolls_used'=>(int)($used['rolls_used']??0),'recorded_name'=>(string)($used['combination_name']??$meta['name']),
                ];
            } else {
                $preview=$previewByKey[$key]??[
                    'key'=>$key,'name'=>$meta['name'],'description'=>$meta['description'],'points'=>0,
                    'valid'=>false,'stage'=>$meta['stage'],'first_roll'=>false,
                ];
                $preview['played']=false;
                $preview['played_status']='available';
                $categories[]=$preview;
            }
        }
    }
    $classicState=[
        'stage'=>$stage,
        'stage_name'=>$stage==='tiebreak'?'Перебой · решает ничью':((int)$room['current_round']<=6?'Обязательная игра · школа':'Покерные комбинации'),
        'categories'=>$categories,
        'plan'=>$plan,
        'owner_user_id'=>$ownerId,
    ];
}

$activePlayers = array_values(array_filter($players, static fn($p) => $p['left_at'] === null));
$topScore = $activePlayers ? max(array_map(static fn($p) => (int)$p['total_score'], $activePlayers)) : 0;
$winnerIds = [];
if ($room['status'] === 'finished') {
    if ((($room['finish_reason'] ?? 'normal') === 'abandonment' || !empty($room['tournament_match_id'])) && !empty($room['winner_id'])) {
        $winnerIds = [(int)$room['winner_id']];
    } else {
        $winnerIds = array_values(array_map(static fn($p) => (int)$p['user_id'], array_filter($activePlayers, static fn($p) => (int)$p['total_score'] === $topScore)));
    }
}

// The reaction catalogue never changes during a match, so it is only sent when the client
// asks for it (first poll, and again after a purchase). Shipping it on every 1800 ms poll
// cost two extra JOINs and a few KB of JSON per player per poll for nothing.
$wantsGifCatalog = ($_GET['gifs'] ?? '') === '1';
$comboGifItems=[];
$gifSelections=[];
if ($wantsGifCatalog) {
    // Раньше отдавались только мои наборы, поэтому реакция соперника рисовалась
    // моими же гифками — просто «чужим» вариантом картинки, и все соперники
    // выглядели одинаково. Теперь каталог покрывает наборы всех за столом, а
    // выбор приходит с user_id, чтобы клиент брал набор того, кто ходил.
    $playerIds = array_values(array_unique(array_map(static fn($p) => (int)$p['user_id'], $players)));
    if (!$playerIds) $playerIds = [(int)$user['id']];
    $slots = implode(',', array_fill(0, count($playerIds), '?'));

    $gifStmt=db()->prepare(
        "SELECT gi.*,gs.name AS set_name,gs.price_dice
         FROM combo_gif_items gi
         JOIN combo_gif_sets gs ON gs.id=gi.set_id
         WHERE gs.is_active=1 AND gi.is_active=1
           AND (gs.price_dice=0 OR gs.id IN (SELECT set_id FROM user_combo_gif_sets WHERE user_id IN ($slots)))
         ORDER BY gs.sort_order,gs.id,gi.slot_no"
    );
    $gifStmt->execute($playerIds);
    $comboGifItems=$gifStmt->fetchAll();

    $selectionStmt=db()->prepare(
        "SELECT sel.user_id,sel.item_id,sel.outcome,sel.weight
         FROM user_combo_gif_selections sel
         JOIN combo_gif_items gi ON gi.id=sel.item_id
         JOIN combo_gif_sets gs ON gs.id=gi.set_id
         WHERE sel.user_id IN ($slots) AND gs.is_active=1 AND gi.is_active=1
           AND (gs.price_dice=0 OR EXISTS (
                 SELECT 1 FROM user_combo_gif_sets owned
                 WHERE owned.set_id=gs.id AND owned.user_id=sel.user_id))"
    );
    $selectionStmt->execute($playerIds);
    $gifSelections=$selectionStmt->fetchAll();
}

$rewardStmt = db()->prepare('SELECT COALESCE(SUM(ar.reward_coins), 0) FROM abandonment_rewards ar JOIN abandonment_events ae ON ae.id = ar.event_id WHERE ae.room_id = ? AND ar.recipient_id = ?');
$rewardStmt->execute([$roomId, (int)$user['id']]);
$myAbandonmentReward = (int)$rewardStmt->fetchColumn();
// Сколько монет эта партия принесла мне: доля банка, а при уходе соперника — своя ставка и компенсация
$myPrize = 0;
if ($room['status'] === 'finished' && empty($room['tournament_match_id']) && in_array((int)$user['id'], $winnerIds, true)) {
    $myPrize = ($room['finish_reason'] ?? 'normal') === 'abandonment'
        ? (int)$room['entry_fee'] + $myAbandonmentReward
        : intdiv((int)$room['entry_fee'] * count($activePlayers), max(1, count($winnerIds)));
}

json_response([
    'ok' => true,
    'server_time' => date(DATE_ATOM),
    // Номер выпуска: стол, открытый до обновления игры, сам перейдёт на новый (game.js)
    'build' => asset_version(),
    // Пропуск на мгновенные обновления этого стола (нет — стол опрашивается как раньше)
    'live' => live_enabled() ? live_token($roomId, (int)$user['id']) : null,
    'turn_seconds' => game_turn_seconds($room),
    // Прошлый ход ещё на экране: бросок ждёт, пока карточку закроют все (или кончится время)
    'hold' => turn_hold_state($room),
    'tournament' => !empty($room['tournament_match_id']) ? tournament_room_state(db(), $room, (int)$user['id']) : null,
    'room' => [
        'id' => (int)$room['id'], 'name' => $room['name'], 'status' => $room['status'],
        'current_round' => (int)$room['current_round'], 'current_player_id' => $room['current_player_id'] ? (int)$room['current_player_id'] : null,
        'entry_fee'=>(int)$room['entry_fee'],'ruleset'=>(string)($room['ruleset']??'legacy'),'max_players' => (int)($room['max_players'] ?? 2), 'total_rounds'=>room_effective_total_rounds($room), 'creator_id' => (int)$room['creator_id'],
        'finish_reason' => (string)($room['finish_reason'] ?? 'normal'),
        'card_stakes' => (int)($room['card_stakes'] ?? 0) === 1,
        'card_training' => (int)($room['card_training'] ?? 0) === 1,
        'winner_id' => !empty($room['winner_id']) ? (int)$room['winner_id'] : null,
        'celebration_until' => !empty($room['celebration_until']) ? date(DATE_ATOM,strtotime((string)$room['celebration_until'])) : null,
        'started_at' => (string)($room['started_at'] ?? ''),
        'pot' => (int)$room['entry_fee'] * count($activePlayers),
    ],
    'players' => array_map(static fn($p) => [
        'user_id'=>(int)$p['user_id'],'seat_no'=>(int)$p['seat_no'],'total_score'=>(int)$p['total_score'],'school_bonus'=>(int)($p['school_bonus']??0),
        'username' => $p['username'], 'avatar' => avatar_clean($p['avatar'] ?? ''), 'is_bot'=>(int)($p['is_bot']??0)===1, 'nickname_color' => safe_nickname_color($p['nickname_color'] ?? '#F7F4EA'), 'nickname_style' => user_nickname_style($p), 'dice_skin' => catalog_dice_skin($p), 'level' => (int)$p['level'], 'rating' => (int)$p['rating'], 'wins' => (int)$p['wins'], 'avatar' => (string)($p['avatar'] ?? 'default.webp'), 'league' => league_info((int)$p['rating']), 'left' => $p['left_at'] !== null, 'collector' => !empty($p['hero_collector_at']),
    ], $players),
    'active_count' => count($activePlayers),
    'scores' => array_map(static fn($s) => [
        'round_no' => (int)$s['round_no'], 'user_id' => (int)$s['user_id'], 'combination_name' => $s['combination_name'],
        'category_key'=>(string)($s['combination_key']??''),'points'=>(int)$s['points'],'rolls_used'=>(int)($s['rolls_used']??0),'stage'=>(string)($s['stage_key']??'legacy'),'result_mode'=>(string)($s['result_mode']??((int)$s['points']<0?'negative':'positive')),'auto_scored'=>(int)($s['auto_scored']??0),'dice'=>json_decode($s['dice_json'],true),'created_at'=>(string)($s['created_at']??''),'outcome'=>(string)($s['result_mode']??((int)$s['points']<0?'negative':'positive')),
    ], $scores),
    'turn' => $turn,
    'rules'=>$classicState,
    'average_score'=>count($activePlayers)?round(array_sum(array_map(static fn($p)=>(int)$p['total_score'],$activePlayers))/count($activePlayers),2):0,
    'winner_ids' => $winnerIds,
    'my_abandonment_reward' => $myAbandonmentReward,
    'my_prize' => $myPrize,
    'hero_cards' => hero_room_state(db(), $room, (int)$user['id']),
    'spectator' => $spectator,
    'spectators' => spectators_enabled() ? spectators_state(db(), $roomId, (int)$user['id']) : null,
    'gif_catalog_sent' => $wantsGifCatalog,
    'combo_gif_items' => array_map(static fn($g) => [
        'id'=>(int)$g['id'],'set_id'=>(int)$g['set_id'],'slot_no'=>(int)$g['slot_no'],'set_name'=>(string)$g['set_name'],'price_dice'=>(int)($g['price_dice']??0),
        'positive_self'=>(string)$g['positive_self_path'],'positive_opponent'=>(string)$g['positive_opponent_path'],
        'negative_self'=>(string)$g['negative_self_path'],'negative_opponent'=>(string)$g['negative_opponent_path'],
    ], $comboGifItems),
    'gif_selections' => array_map(static fn($s) => ['user_id'=>(int)$s['user_id'],'item_id'=>(int)$s['item_id'],'outcome'=>(string)$s['outcome'],'weight'=>(int)$s['weight']], $gifSelections),
]);
