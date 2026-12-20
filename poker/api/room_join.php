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
    if (!$room) throw new RuntimeException('Стол уже недоступен.');
    if (hero_room_allows_cards($room) && (int)($data['card_id'] ?? 0) <= 0) {
        throw new RuntimeException('Это стол на карту: выберите карту для ставки.');
    }
    join_waiting_room($pdo,$room,(int)$user['id']);
    if (hero_room_allows_cards($room)) {
        hero_stake_place($pdo, $room, (int)$user['id'], (int)$data['card_id'], isset($data['card_combo']) ? (string)$data['card_combo'] : null);
    }
    if (user_is_bot($pdo,(int)$room['creator_id'])) {
        start_waiting_room($pdo,$room);
    }
    $pdo->commit();
    live_publish($roomId);
    json_response(['ok' => true, 'room_id' => $roomId]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_response(['ok' => false, 'error' => public_error_message($e)], 422);
}
