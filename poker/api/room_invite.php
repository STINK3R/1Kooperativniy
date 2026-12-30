<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$roomId = (int)($data['room_id'] ?? 0);
$action = (string)($data['action'] ?? 'list');
$uid = (int)$user['id'];
$pdo = db();

try {
    $stmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id=? LIMIT 1');
    $stmt->execute([$roomId]);
    $room = $stmt->fetch();
    if (!$room || $room['status'] !== 'waiting') throw new RuntimeException('Приглашать друзей можно только до начала партии.');
    if (!empty($room['tournament_match_id'])) throw new RuntimeException('На турнирный стол приглашать нельзя.');

    $member = $pdo->prepare('SELECT 1 FROM game_players WHERE room_id=? AND user_id=? AND left_at IS NULL');
    $member->execute([$roomId,$uid]);
    if (!$member->fetchColumn()) throw new RuntimeException('Вы не участвуете в этом столе.');

    $countStmt = $pdo->prepare('SELECT COUNT(*) FROM game_players WHERE room_id=? AND left_at IS NULL');
    $countStmt->execute([$roomId]);
    $activeCount = (int)$countStmt->fetchColumn();
    if ($activeCount >= (int)$room['max_players']) throw new RuntimeException('За столом уже нет свободных мест.');

    if ($action === 'list') {
        $stmt = $pdo->prepare(
            "SELECT CASE WHEN f.requester_id=? THEN a.id ELSE r.id END id,
                    CASE WHEN f.requester_id=? THEN a.username ELSE r.username END username,
                    CASE WHEN f.requester_id=? THEN a.level ELSE r.level END level,
                    CASE WHEN f.requester_id=? THEN a.rating ELSE r.rating END rating,
                    CASE WHEN f.requester_id=? THEN a.last_seen ELSE r.last_seen END last_seen,
                    CASE WHEN f.requester_id=? THEN a.coins ELSE r.coins END coins,
                    (SELECT gr.id FROM game_players gp JOIN game_rooms gr ON gr.id=gp.room_id
                     WHERE gp.user_id=CASE WHEN f.requester_id=? THEN a.id ELSE r.id END
                       AND gp.left_at IS NULL AND gr.status IN ('waiting','playing') LIMIT 1) active_room_id
             FROM friendships f
             JOIN users r ON r.id=f.requester_id
             JOIN users a ON a.id=f.addressee_id
             WHERE f.status='accepted' AND (f.requester_id=? OR f.addressee_id=?)
             ORDER BY last_seen DESC,username ASC LIMIT 100"
        );
        $stmt->execute([$uid,$uid,$uid,$uid,$uid,$uid,$uid,$uid,$uid]);
        $friends = [];
        foreach ($stmt->fetchAll() as $friend) {
            $friendId = (int)$friend['id'];
            if ($friendId === $uid || users_have_block_relation($uid,$friendId)) continue;
            $friends[] = [
                'id'=>$friendId,
                'username'=>(string)$friend['username'],
            'avatar'=>avatars_of([(int)$friend['id']])[(int)$friend['id']] ?? '',
                'level'=>(int)$friend['level'],
                'rating'=>(int)$friend['rating'],
                'online'=>!empty($friend['last_seen']) && strtotime((string)$friend['last_seen']) >= time()-300,
                'available'=>empty($friend['active_room_id']) && (int)$friend['coins'] >= (int)$room['entry_fee'],
                'reason'=>!empty($friend['active_room_id']) ? 'Уже за другим столом' : ((int)$friend['coins'] < (int)$room['entry_fee'] ? 'Недостаточно монет для ставки' : ''),
            ];
        }
        json_response(['ok'=>true,'friends'=>$friends,'free_seats'=>max(0,(int)$room['max_players']-$activeCount)]);
    }

    if ($action !== 'send') throw new RuntimeException('Неизвестное действие.');
    $friendId = (int)($data['friend_id'] ?? 0);
    if ($friendId <= 0 || $friendId === $uid) throw new RuntimeException('Выберите друга.');
    if (users_have_block_relation($uid,$friendId)) throw new RuntimeException('Приглашение недоступно из-за чёрного списка.');

    $friendship = $pdo->prepare("SELECT 1 FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1");
    $friendship->execute([$uid,$friendId,$friendId,$uid]);
    if (!$friendship->fetchColumn()) throw new RuntimeException('Приглашать за стол можно только друзей.');

    $already = $pdo->prepare('SELECT 1 FROM game_players WHERE room_id=? AND user_id=? AND left_at IS NULL');
    $already->execute([$roomId,$friendId]);
    if ($already->fetchColumn()) throw new RuntimeException('Этот друг уже находится за столом.');

    $busy = $pdo->prepare("SELECT 1 FROM game_players gp JOIN game_rooms gr ON gr.id=gp.room_id WHERE gp.user_id=? AND gp.left_at IS NULL AND gr.status IN ('waiting','playing') LIMIT 1");
    $busy->execute([$friendId]);
    if ($busy->fetchColumn()) throw new RuntimeException('Друг уже находится за другим столом.');

    $wallet = $pdo->prepare('SELECT username,coins,is_banned FROM users WHERE id=? LIMIT 1');
    $wallet->execute([$friendId]);
    $friend = $wallet->fetch();
    if (!$friend || (int)$friend['is_banned']===1) throw new RuntimeException('Игрок недоступен.');
    if ((int)$friend['coins'] < (int)$room['entry_fee']) throw new RuntimeException('У друга недостаточно монет для ставки.');

    // Каждое приглашение — уведомление и пуш на телефон: не чаще раза в минуту одному другу
    $recent = $pdo->prepare("SELECT 1 FROM room_invitations WHERE inviter_id=? AND invitee_id=? AND created_at>NOW()-INTERVAL 60 SECOND LIMIT 1");
    $recent->execute([$uid,$friendId]);
    if ($recent->fetchColumn()) throw new RuntimeException('Приглашение уже отправлено. Повторить можно через минуту.');

    try { $token = bin2hex(random_bytes(32)); } catch (Throwable $ignored) { $token = hash('sha256',uniqid((string)$friendId,true)); }
    $expireMinutes = setting_int('room_invite_expire_minutes',30,5,180);
    $expiresAt = date('Y-m-d H:i:s',time()+$expireMinutes*60);
    $stmt = $pdo->prepare(
        "INSERT INTO room_invitations (room_id,inviter_id,invitee_id,token,status,expires_at,responded_at)
         VALUES (?,?,?,?, 'pending', ?, NULL)
         ON DUPLICATE KEY UPDATE inviter_id=VALUES(inviter_id),token=VALUES(token),status='pending',expires_at=VALUES(expires_at),responded_at=NULL,created_at=NOW()"
    );
    $stmt->execute([$roomId,$uid,$friendId,$token,$expiresAt]);
    $lookup = $pdo->prepare('SELECT id FROM room_invitations WHERE room_id=? AND invitee_id=? LIMIT 1');
    $lookup->execute([$roomId,$friendId]);
    $inviteId = (int)$lookup->fetchColumn();
    refresh_notification(
        $pdo,$friendId,'room_invite','Приглашение за стол',
        (string)$user['username'].' приглашает вас за стол «'.(string)$room['name'].'».',
        '/room_invite.php?token='.rawurlencode($token),
        'room_invite:'.$inviteId
    );
    json_response(['ok'=>true,'message'=>'Приглашение отправлено игроку '.$friend['username'].'.']);
} catch (Throwable $e) {
    json_response(['ok'=>false,'error'=>public_error_message($e)],422);
}
