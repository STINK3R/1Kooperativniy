<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$uid = (int)$user['id'];
$friendId = (int)($data['friend_id'] ?? 0);
$message = trim(preg_replace('/\s+/u',' ',(string)($data['message'] ?? '')) ?? '');
if ($friendId <= 0 || $friendId === $uid) json_response(['ok'=>false,'error'=>'Некорректный получатель.'],422);
if ($message === '' || mb_strlen($message) > 500) json_response(['ok'=>false,'error'=>'Сообщение должно содержать от 1 до 500 символов.'],422);
$target = player_public_data($friendId);
if (!$target || (int)$target['is_banned'] === 1) json_response(['ok'=>false,'error'=>'Игрок недоступен.'],404);
if (users_have_block_relation($uid,$friendId)) json_response(['ok'=>false,'error'=>'Личная переписка недоступна из-за чёрного списка.'],403);
$pdo = db();
$pdo->beginTransaction();
// The sender's row is locked so parallel requests queue up and the limits below hold.
$pdo->prepare('SELECT id FROM users WHERE id = ? FOR UPDATE')->execute([$uid]);
$stmt = $pdo->prepare('SELECT created_at FROM private_messages WHERE sender_id=? ORDER BY id DESC LIMIT 1');
$stmt->execute([$uid]);
$last = $stmt->fetchColumn();
if ($last && strtotime((string)$last) > time()-1) { $pdo->rollBack(); json_response(['ok'=>false,'error'=>'Не отправляйте сообщения слишком часто.'],429); }
// Strangers can be written to (from a profile or a table), but not in bulk: a daily
// cap on people who are not friends and have never written back stops spam runs.
$stmt = $pdo->prepare("SELECT 1 FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1");
$stmt->execute([$uid,$friendId,$friendId,$uid]);
$isFriend = (bool)$stmt->fetchColumn();
$stmt = $pdo->prepare('SELECT 1 FROM private_messages WHERE sender_id=? AND receiver_id=? LIMIT 1');
$stmt->execute([$friendId,$uid]);
$theyWrote = (bool)$stmt->fetchColumn();
if (!$isFriend && !$theyWrote) {
    $stmt = $pdo->prepare("SELECT COUNT(DISTINCT pm.receiver_id) FROM private_messages pm
        WHERE pm.sender_id=? AND pm.created_at > NOW() - INTERVAL 1 DAY AND pm.receiver_id<>?
          AND NOT EXISTS (SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=pm.sender_id AND f.addressee_id=pm.receiver_id) OR (f.requester_id=pm.receiver_id AND f.addressee_id=pm.sender_id)))
          AND NOT EXISTS (SELECT 1 FROM private_messages r WHERE r.sender_id=pm.receiver_id AND r.receiver_id=pm.sender_id)");
    $stmt->execute([$uid,$friendId]);
    if ((int)$stmt->fetchColumn() >= 10) { $pdo->rollBack(); json_response(['ok'=>false,'error'=>'За сутки можно начать не больше 10 диалогов с игроками не из друзей. Добавьте игрока в друзья.'],429); }
}
$stmt = $pdo->prepare('INSERT INTO private_messages (sender_id,receiver_id,message) VALUES (?,?,?)');
$stmt->execute([$uid,$friendId,$message]);
$messageId = (int)$pdo->lastInsertId();
$pdo->commit();
create_notification($pdo,$friendId,'private_message','Новое личное сообщение',(string)$user['username'].' написал вам в личный чат.','/friends.php?open='.$uid,'private-message:'.$messageId);
json_response(['ok'=>true]);
