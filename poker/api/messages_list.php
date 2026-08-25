<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
$user = require_auth(true);
$uid = (int)$user['id'];
$friendId = (int)($_GET['friend_id'] ?? 0);
if ($friendId <= 0 || $friendId === $uid) json_response(['ok'=>false,'error'=>'Некорректный получатель.'],422);
$target = player_public_data($friendId);
if (!$target || (int)$target['is_banned'] === 1) json_response(['ok'=>false,'error'=>'Игрок недоступен.'],404);
if (users_have_block_relation($uid,$friendId)) json_response(['ok'=>false,'error'=>'Личная переписка недоступна из-за чёрного списка.'],403);
$stmt = db()->prepare("SELECT * FROM (SELECT id,sender_id,receiver_id,message,created_at FROM private_messages WHERE (sender_id=? AND receiver_id=?) OR (sender_id=? AND receiver_id=?) ORDER BY id DESC LIMIT 80) t ORDER BY id");
$stmt->execute([$uid,$friendId,$friendId,$uid]);
$messages = $stmt->fetchAll();
db()->prepare('UPDATE private_messages SET is_read=1 WHERE sender_id=? AND receiver_id=? AND is_read=0')->execute([$friendId,$uid]);
json_response(['ok'=>true,'messages'=>$messages]);
