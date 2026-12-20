<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$roomId = (int)($data['room_id'] ?? 0);
$pdo = db();

try {
    $pdo->beginTransaction();
    $stmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id = ? FOR UPDATE');
    $stmt->execute([$roomId]);
    $room = $stmt->fetch();
    if (!$room || $room['status'] !== 'waiting') throw new RuntimeException('Партия уже началась или стол закрыт.');
    if (!empty($room['tournament_match_id'])) throw new RuntimeException('Турнирный матч начнётся сам, когда оба игрока будут за столом.');
    if ((int)$room['creator_id'] !== (int)$user['id']) throw new RuntimeException('Начать игру может только создатель стола.');

    start_waiting_room($pdo,$room);
    $pdo->commit();
    live_publish($roomId);
    json_response(['ok' => true]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_response(['ok' => false, 'error' => public_error_message($e)], 422);
}
