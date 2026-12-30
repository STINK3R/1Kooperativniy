<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
$user=require_auth(true);
sync_user_notifications((int)$user['id']);
$packReady = 0;
try { $packReady = hero_pack_ensure(db(), (int)$user['id']) ? 1 : 0; } catch (Throwable $ignored) {}
$alert=tournament_alert_state();
$readyMatch = null;
try { $readyMatch = tournament_ready_match_for_user(db(), (int)$user['id']); } catch (Throwable $ignored) {}
$latestUnread = null;
try {
    $stmt = db()->prepare('SELECT id,title,message,type,link_url,created_at FROM notifications WHERE user_id=? AND is_read=0 ORDER BY id DESC LIMIT 1');
    $stmt->execute([(int)$user['id']]);
    $latestUnread = $stmt->fetch() ?: null;
} catch (Throwable $ignored) {}
json_response([
    'ok'=>true,
    'counts'=>[
        'all'=>unread_notification_count((int)$user['id']),
        'tournament'=>unread_notification_count((int)$user['id'],['tournament_soon','tournament_live','tournament_checkin','tournament_match','tournament_result','tournament_cancel']),
        'missions'=>ready_daily_task_count((int)$user['id']),
        'leagues'=>unread_notification_count((int)$user['id'],['league_reward']),
        'friends'=>friend_request_count((int)$user['id']),
        'collection'=>$packReady,
        'rewards'=>rewards_waiting(db(), (int)$user['id']),
    ],
    'tournament'=>['soon'=>(int)$alert['soon'],'live'=>(int)$alert['live']],
    // Готовый турнирный матч: окно «Ваш матч готов» на любой странице клуба
    'match'=>$readyMatch,
    'latest'=>$latestUnread ? [
        'id'=>(int)$latestUnread['id'],
        'title'=>(string)$latestUnread['title'],
        'message'=>(string)$latestUnread['message'],
        'type'=>(string)$latestUnread['type'],
        'url'=>app_url((string)($latestUnread['link_url'] ?: '/lobby.php')),
    ] : null,
]);
