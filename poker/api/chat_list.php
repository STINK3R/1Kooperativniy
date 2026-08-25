<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
$user = require_auth(true);
$uid = (int)$user['id'];
$channel = ($_GET['channel'] ?? 'lobby') === 'room' ? 'room' : 'lobby';
$roomId = $channel === 'room' ? (int)($_GET['room_id'] ?? 0) : null;
if ($channel === 'room') {
    $stmt = db()->prepare('SELECT 1 FROM game_players WHERE room_id = ? AND user_id = ? AND left_at IS NULL');
    $stmt->execute([$roomId, $uid]);
    if (!$stmt->fetchColumn()) json_response(['ok' => false, 'error' => 'Нет доступа к чату.'], 403);
}
$whereRoom = $channel === 'room' ? 'cm.room_id = ?' : 'cm.room_id IS NULL';
$sql = "SELECT * FROM (
    SELECT cm.id,cm.message,cm.created_at,u.username,u.nickname_color,u.nickname_color_secondary,u.nickname_color_tertiary,u.nickname_effect,u.nickname_style_id,u.id user_id,u.is_admin
    FROM chat_messages cm
    JOIN users u ON u.id=cm.user_id
    WHERE cm.channel=? AND {$whereRoom} AND u.is_banned=0
      AND NOT EXISTS (SELECT 1 FROM user_blocks ub WHERE ub.blocker_id=? AND ub.blocked_id=u.id)
    ORDER BY cm.id DESC LIMIT 50
) t ORDER BY t.id";
$stmt = db()->prepare($sql);
$params = $channel === 'room' ? [$channel,$roomId,$uid] : [$channel,$uid];
$stmt->execute($params);
$messages = $stmt->fetchAll();
foreach ($messages as &$message) {
    $message['nickname_color'] = safe_nickname_color($message['nickname_color'] ?? '#F7F4EA');
    $message['nickname_style'] = user_nickname_style($message);
}
unset($message);
json_response(['ok'=>true,'messages'=>$messages,'viewer'=>['id'=>$uid,'is_admin'=>(int)$user['is_admin']], 'warning'=>latest_chat_warning($uid),'mute'=>chat_mute_status($user)]);
