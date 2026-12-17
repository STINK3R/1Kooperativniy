<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$action = (string)($data['action'] ?? '');
$uid = (int)$user['id'];
$pdo = db();

try {
    if ($action === 'send') {
        $username = trim((string)($data['username'] ?? ''));
        $stmt = $pdo->prepare('SELECT id FROM users WHERE username = ? AND is_banned = 0 LIMIT 1');
        $stmt->execute([$username]);
        $targetId = (int)$stmt->fetchColumn();
        if (!$targetId) throw new RuntimeException('Игрок не найден.');
        if ($targetId === $uid) throw new RuntimeException('Нельзя добавить самого себя.');
        if (users_have_block_relation($uid,$targetId)) throw new RuntimeException('Заявка недоступна из-за чёрного списка.');
        // Без потолка заявками можно засыпать уведомлениями всех игроков клуба.
        $stmt = $pdo->prepare("SELECT COUNT(*) FROM friendships WHERE requester_id = ? AND status = 'pending'");
        $stmt->execute([$uid]);
        if ((int)$stmt->fetchColumn() >= 30) throw new RuntimeException('У вас 30 заявок без ответа. Дождитесь ответов или отмените старые.');
        $stmt = $pdo->prepare("SELECT COUNT(*) FROM friendships WHERE requester_id = ? AND updated_at >= DATE_SUB(NOW(), INTERVAL 1 DAY)");
        $stmt->execute([$uid]);
        if ((int)$stmt->fetchColumn() >= 40) throw new RuntimeException('Сегодня отправлено слишком много заявок. Попробуйте завтра.');
        $stmt = $pdo->prepare('SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?) LIMIT 1');
        $stmt->execute([$uid,$targetId,$targetId,$uid]);
        $existing = $stmt->fetch();
        if ($existing) {
            if ($existing['status'] === 'accepted') throw new RuntimeException('Этот игрок уже в друзьях.');
            if ($existing['status'] === 'pending') throw new RuntimeException('Заявка уже отправлена или ожидает вашего ответа.');
            // After a decline the same sender waits a day, so a request can't be re-sent over and over.
            if ($existing['status'] === 'declined' && (int)$existing['requester_id'] === $uid
                && strtotime((string)$existing['updated_at']) > time() - 86400) {
                throw new RuntimeException('Отправить заявку этому игроку снова можно через сутки.');
            }
            $stmt = $pdo->prepare("UPDATE friendships SET requester_id = ?, addressee_id = ?, status = 'pending', updated_at=NOW() WHERE id = ?");
            $stmt->execute([$uid,$targetId,(int)$existing['id']]);
            $friendshipId=(int)$existing['id'];
        } else {
            $stmt = $pdo->prepare('INSERT INTO friendships (requester_id, addressee_id) VALUES (?, ?)');
            $stmt->execute([$uid,$targetId]);
            $friendshipId=(int)$pdo->lastInsertId();
        }
        refresh_notification(
            $pdo,$targetId,'friend_request','Новая заявка в друзья',
            (string)$user['username'].' хочет добавить вас в друзья.','/friends.php',
            'friend_request:'.$friendshipId
        );
        json_response(['ok'=>true,'message'=>'Заявка отправлена.']);
    }

    $friendshipId = (int)($data['friendship_id'] ?? 0);
    $stmt = $pdo->prepare('SELECT * FROM friendships WHERE id = ? LIMIT 1');
    $stmt->execute([$friendshipId]);
    $friendship = $stmt->fetch();
    if (!$friendship) throw new RuntimeException('Связь не найдена.');

    if ($action === 'accept') {
        if ((int)$friendship['addressee_id'] !== $uid || $friendship['status'] !== 'pending') throw new RuntimeException('Нельзя принять эту заявку.');
        if (users_have_block_relation((int)$friendship['requester_id'],(int)$friendship['addressee_id'])) throw new RuntimeException('Заявка недоступна из-за чёрного списка.');
        $pdo->prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?")->execute([$friendshipId]);
        $pdo->prepare("UPDATE notifications SET is_read=1 WHERE user_id=? AND event_key=?")->execute([$uid,'friend_request:'.$friendshipId]);
        refresh_notification(
            $pdo,(int)$friendship['requester_id'],'friend_accept','Заявка принята',
            (string)$user['username'].' добавил вас в друзья.','/friends.php',
            'friend_accept:'.$friendshipId
        );
        json_response(['ok'=>true,'message'=>'Игрок добавлен в друзья.']);
    }
    if ($action === 'decline') {
        if ((int)$friendship['addressee_id'] !== $uid || $friendship['status'] !== 'pending') throw new RuntimeException('Нельзя отклонить эту заявку.');
        $pdo->prepare("UPDATE friendships SET status = 'declined', updated_at = NOW() WHERE id = ?")->execute([$friendshipId]);
        $pdo->prepare("UPDATE notifications SET is_read=1 WHERE user_id=? AND event_key=?")->execute([$uid,'friend_request:'.$friendshipId]);
        json_response(['ok'=>true,'message'=>'Заявка отклонена.']);
    }
    if ($action === 'remove') {
        if ((int)$friendship['requester_id'] !== $uid && (int)$friendship['addressee_id'] !== $uid) throw new RuntimeException('Нет доступа.');
        if ($friendship['status'] !== 'accepted' && (int)$friendship['requester_id'] === $uid) {
            // Свою заявку отправитель отзывает, но запись остаётся: иначе
            // «отозвать и отправить снова» обходит суточную паузу и лимиты.
            $pdo->prepare("UPDATE friendships SET status = 'declined', updated_at = NOW() WHERE id = ?")->execute([$friendshipId]);
            $pdo->prepare("UPDATE notifications SET is_read=1 WHERE user_id=? AND event_key=?")->execute([(int)$friendship['addressee_id'],'friend_request:'.$friendshipId]);
            json_response(['ok'=>true,'message'=>'Заявка отозвана.']);
        }
        $pdo->prepare('DELETE FROM friendships WHERE id = ?')->execute([$friendshipId]);
        json_response(['ok'=>true,'message'=>'Игрок удалён из друзей.']);
    }

    throw new RuntimeException('Неизвестное действие.');
} catch (Throwable $e) {
    json_response(['ok'=>false,'error'=>public_error_message($e)],422);
}
