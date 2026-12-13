<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));

$actorId = (int)$user['id'];
$targetId = (int)($data['target_user_id'] ?? 0);
$action = strtolower(trim((string)($data['action'] ?? '')));
if ($targetId <= 0 || $targetId === $actorId) {
    json_response(['ok'=>false,'error'=>'Нельзя выполнить действие с этим игроком.'],422);
}
$target = player_public_data($targetId);
if (!$target) json_response(['ok'=>false,'error'=>'Игрок не найден.'],404);
$pdo = db();

if ($action === 'block') {
    $stmt = $pdo->prepare('INSERT INTO user_blocks (blocker_id,blocked_id) VALUES (?,?) ON DUPLICATE KEY UPDATE created_at=created_at');
    $stmt->execute([$actorId,$targetId]);
    json_response(['ok'=>true,'message'=>'Игрок добавлен в чёрный список.','blocked'=>true]);
}
if ($action === 'unblock') {
    $pdo->prepare('DELETE FROM user_blocks WHERE blocker_id=? AND blocked_id=?')->execute([$actorId,$targetId]);
    json_response(['ok'=>true,'message'=>'Игрок удалён из чёрного списка.','blocked'=>false]);
}

if ((int)$user['is_admin'] !== 1) {
    json_response(['ok'=>false,'error'=>'Действие доступно только администратору.'],403);
}
if ((int)$target['is_admin'] === 1) {
    json_response(['ok'=>false,'error'=>'Нельзя модерировать другого администратора через меню чата.'],403);
}
$reason = mb_substr(trim((string)($data['reason'] ?? 'Нарушение правил сообщества.')),0,255);
if ($reason === '') $reason = 'Нарушение правил сообщества.';

if ($action === 'warn') {
    $pdo->beginTransaction();
    try {
        $pdo->prepare('UPDATE users SET chat_warning_count=chat_warning_count+1 WHERE id=?')->execute([$targetId]);
        $logStmt=$pdo->prepare("INSERT INTO chat_moderation_logs (user_id,admin_id,action_type,message,expires_at) VALUES (?,?,'warning',?,DATE_ADD(NOW(),INTERVAL 7 DAY))");
        $logStmt->execute([$targetId,$actorId,$reason]);
        $warningLogId=(int)$pdo->lastInsertId();
        $pdo->prepare("INSERT INTO moderation_actions (admin_id,target_user_id,action_type,reason) VALUES (?,?,'warning',?)")
            ->execute([$actorId,$targetId,$reason]);
        create_notification($pdo,$targetId,'chat_warning','Предупреждение администратора',$reason,'/lobby.php','moderation:warning:'.$warningLogId);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    json_response(['ok'=>true,'message'=>'Предупреждение выдано.']);
}
if ($action === 'mute') {
    $minutes = max(5,min(43200,(int)($data['minutes'] ?? 30)));
    $until = date('Y-m-d H:i:s',time()+$minutes*60);
    $pdo->beginTransaction();
    try {
        $pdo->prepare('UPDATE users SET chat_muted_until=? WHERE id=?')->execute([$until,$targetId]);
        $logStmt=$pdo->prepare("INSERT INTO chat_moderation_logs (user_id,admin_id,action_type,message,expires_at) VALUES (?,?,'mute',?,?)");
        $logStmt->execute([$targetId,$actorId,$reason,$until]);
        $muteLogId=(int)$pdo->lastInsertId();
        $pdo->prepare("INSERT INTO moderation_actions (admin_id,target_user_id,action_type,reason,expires_at) VALUES (?,?,'mute',?,?)")
            ->execute([$actorId,$targetId,$reason,$until]);
        create_notification($pdo,$targetId,'chat_mute','Чат временно отключён',$reason.' До '.date('d.m.Y H:i',strtotime($until)).'.','/lobby.php','moderation:mute:'.$muteLogId);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    json_response(['ok'=>true,'message'=>'Чат игрока отключён на '.$minutes.' мин.']);
}
if ($action === 'ban') {
    $pdo->beginTransaction();
    try {
        $roomStmt = $pdo->prepare("SELECT gr.*,gp.id game_player_id FROM game_players gp JOIN game_rooms gr ON gr.id=gp.room_id WHERE gp.user_id=? AND gp.left_at IS NULL AND gr.status IN ('waiting','playing') FOR UPDATE");
        $roomStmt->execute([$targetId]);
        foreach ($roomStmt->fetchAll() as $activeRoom) {
            if ((string)$activeRoom['status'] === 'waiting') {
                if ((int)$activeRoom['creator_id'] === $targetId) {
                    $pdo->prepare("UPDATE game_rooms SET status='cancelled',finish_reason='admin_ban',finished_at=NOW() WHERE id=?")->execute([(int)$activeRoom['id']]);
                    $pdo->prepare('UPDATE game_players SET left_at=NOW() WHERE room_id=? AND left_at IS NULL')->execute([(int)$activeRoom['id']]);
                    hero_stake_release($pdo,(int)$activeRoom['id']);
                } else {
                    $pdo->prepare('UPDATE game_players SET left_at=NOW() WHERE id=?')->execute([(int)$activeRoom['game_player_id']]);
                    hero_stake_release($pdo,(int)$activeRoom['id'],$targetId);
                }
            } else {
                $pdo->prepare('UPDATE game_players SET left_at=NOW() WHERE id=?')->execute([(int)$activeRoom['game_player_id']]);
                handle_player_abandonment($pdo,$activeRoom,$targetId);
            }
        }
        $pdo->prepare("UPDATE users SET is_banned=1,ban_reason=?,banned_at=NOW(),chat_muted_until=NULL WHERE id=?")->execute([$reason,$targetId]);
        $pdo->prepare("INSERT INTO moderation_actions (admin_id,target_user_id,action_type,reason) VALUES (?,?,'ban',?)")
            ->execute([$actorId,$targetId,$reason]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    json_response(['ok'=>true,'message'=>'Игрок заблокирован.']);
}
json_response(['ok'=>false,'error'=>'Неизвестное действие.'],422);
