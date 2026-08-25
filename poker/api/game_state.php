<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
$user = require_auth(true);
$roomId = (int)($_GET['room_id'] ?? 0);
$room = room_by_id($roomId);
if (!$room) json_response(['ok' => false, 'error' => 'Стол не найден.'], 404);

$stmt = db()->prepare('SELECT 1 FROM game_players WHERE room_id = ? AND user_id = ?');
$stmt->execute([$roomId, (int)$user['id']]);
if (!$stmt->fetchColumn()) json_response(['ok' => false, 'error' => 'Нет доступа к партии.'], 403);

try { process_bot_game_turn(db(),$roomId); } catch (Throwable $ignored) {}
try { process_expired_game_turn(db(),$roomId); } catch (Throwable $ignored) {}
$room = room_by_id($roomId);
if (!$room) json_response(['ok'=>false,'error'=>'Стол не найден.'],404);

$stmt = db()->prepare(
    'SELECT gp.user_id, gp.seat_no, gp.total_score,gp.school_bonus,gp.left_at, u.username, u.is_bot, u.level, u.rating, u.coins, u.wins, u.avatar, u.nickname_color, u.nickname_color_secondary, u.nickname_color_tertiary, u.nickname_effect, u.nickname_style_id, u.active_dice_skin_id,
            ds.slug dice_skin_slug, ds.name dice_skin_name, ds.face_color dice_face_color, ds.pip_color dice_pip_color, ds.edge_color dice_edge_color, ds.glow_color dice_glow_color, ds.material dice_material
     FROM game_players gp JOIN users u ON u.id = gp.user_id LEFT JOIN dice_skins ds ON ds.id=u.active_dice_skin_id WHERE gp.room_id = ? ORDER BY gp.seat_no'
);
$stmt->execute([$roomId]);
$players = $stmt->fetchAll();

$stmt = db()->prepare('SELECT round_no,user_id,combination_key,combination_name,points,dice_json,rolls_used,stage_key,auto_scored,created_at FROM game_round_scores WHERE room_id=? ORDER BY round_no,id');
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
            'remaining_seconds' => !empty($rawTurn['deadline_at']) ? max(0,strtotime((string)$rawTurn['deadline_at'])-time()) : game_turn_seconds(),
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
        $usedStmt=db()->prepare('SELECT combination_key,combination_name,points,rolls_used,stage_key FROM game_round_scores WHERE room_id=? AND user_id=?');
        $usedStmt->execute([$roomId,$ownerId]);
        $usedByKey=[];
        foreach($usedStmt->fetchAll() as $usedRow) $usedByKey[(string)$usedRow['combination_key']]=$usedRow;
        foreach($plan as $key) {
            if(!isset($catalog[$key]) || (string)$catalog[$key]['stage']!==$stage) continue;
            $meta=$catalog[$key];
            if(isset($usedByKey[$key])) {
                $used=$usedByKey[$key];
                $points=(int)$used['points'];
                $categories[]=[
                    'key'=>$key,'name'=>$meta['name'],'description'=>$meta['description'],'points'=>$points,
                    'valid'=>false,'stage'=>$meta['stage'],'first_roll'=>false,'played'=>true,
                    'played_status'=>($meta['stage']==='poker' && $points===0)?'cross':'scored',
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
        'stage_name'=>(int)$room['current_round']<=6?'Обязательная игра · школа':'Покерные комбинации',
        'categories'=>$categories,
        'plan'=>$plan,
        'owner_user_id'=>$ownerId,
    ];
}

$activePlayers = array_values(array_filter($players, static fn($p) => $p['left_at'] === null));
$topScore = $activePlayers ? max(array_map(static fn($p) => (int)$p['total_score'], $activePlayers)) : 0;
$winnerIds = [];
if ($room['status'] === 'finished') {
    if (($room['finish_reason'] ?? 'normal') === 'abandonment' && !empty($room['winner_id'])) {
        $winnerIds = [(int)$room['winner_id']];
    } else {
        $winnerIds = array_values(array_map(static fn($p) => (int)$p['user_id'], array_filter($activePlayers, static fn($p) => (int)$p['total_score'] === $topScore)));
    }
}

$rewardStmt = db()->prepare('SELECT COALESCE(SUM(ar.reward_coins), 0) FROM abandonment_rewards ar JOIN abandonment_events ae ON ae.id = ar.event_id WHERE ae.room_id = ? AND ar.recipient_id = ?');
$rewardStmt->execute([$roomId, (int)$user['id']]);
$myAbandonmentReward = (int)$rewardStmt->fetchColumn();

json_response([
    'ok' => true,
    'server_time' => date(DATE_ATOM),
    'turn_seconds' => game_turn_seconds(),
    'room' => [
        'id' => (int)$room['id'], 'name' => $room['name'], 'status' => $room['status'],
        'current_round' => (int)$room['current_round'], 'current_player_id' => $room['current_player_id'] ? (int)$room['current_player_id'] : null,
        'entry_fee'=>(int)$room['entry_fee'],'ruleset'=>(string)($room['ruleset']??'legacy'),'max_players' => (int)($room['max_players'] ?? 2), 'total_rounds'=>room_effective_total_rounds($room), 'creator_id' => (int)$room['creator_id'],
        'finish_reason' => (string)($room['finish_reason'] ?? 'normal'),
        'started_at' => (string)($room['started_at'] ?? ''),
        'pot' => (int)$room['entry_fee'] * count($activePlayers),
    ],
    'players' => array_map(static fn($p) => [
        'user_id'=>(int)$p['user_id'],'seat_no'=>(int)$p['seat_no'],'total_score'=>(int)$p['total_score'],'school_bonus'=>(int)($p['school_bonus']??0),
        'username' => $p['username'], 'is_bot'=>(int)($p['is_bot']??0)===1, 'nickname_color' => safe_nickname_color($p['nickname_color'] ?? '#F7F4EA'), 'nickname_style' => user_nickname_style($p), 'dice_skin' => catalog_dice_skin($p), 'level' => (int)$p['level'], 'rating' => (int)$p['rating'], 'coins' => (int)$p['coins'], 'wins' => (int)$p['wins'], 'avatar' => (string)($p['avatar'] ?? 'default.webp'), 'league' => league_info((int)$p['rating']), 'left' => $p['left_at'] !== null,
    ], $players),
    'active_count' => count($activePlayers),
    'scores' => array_map(static fn($s) => [
        'round_no' => (int)$s['round_no'], 'user_id' => (int)$s['user_id'], 'combination_name' => $s['combination_name'],
        'category_key'=>(string)($s['combination_key']??''),'points'=>(int)$s['points'],'rolls_used'=>(int)($s['rolls_used']??0),'stage'=>(string)($s['stage_key']??'legacy'),'auto_scored'=>(int)($s['auto_scored']??0),'dice'=>json_decode($s['dice_json'],true),'created_at'=>(string)($s['created_at']??''),
    ], $scores),
    'turn' => $turn,
    'rules'=>$classicState,
    'average_score'=>count($activePlayers)?round(array_sum(array_map(static fn($p)=>(int)$p['total_score'],$activePlayers))/count($activePlayers),2):0,
    'winner_ids' => $winnerIds,
    'my_abandonment_reward' => $myAbandonmentReward,
]);
