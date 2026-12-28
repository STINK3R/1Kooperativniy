<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$pdo = db();
$uid = (int)$user['id'];
$roomId = (int)($data['room_id'] ?? 0);
if (room_chat_role($pdo, $roomId, $uid) !== 'spectator') json_response(['ok' => false, 'error' => 'Сначала откройте партию.'], 403);

$seatOf = static function (int $playerId) use ($pdo, $roomId): int {
    $stmt = $pdo->prepare('SELECT seat_no FROM game_players WHERE room_id=? AND user_id=? AND left_at IS NULL');
    $stmt->execute([$roomId, $playerId]);
    return (int)$stmt->fetchColumn();
};

switch ((string)($data['action'] ?? '')) {
    // Реакция: летит у всех, кто смотрит и играет, — от места того, за кого болеет зритель
    case 'cheer':
        $code = (string)($data['code'] ?? '');
        if (!isset(SPECTATOR_CHEERS[$code])) json_response(['ok' => false, 'error' => 'Нет такой реакции.'], 422);
        if (!spectator_may_act($pdo, $roomId, $uid, 900)) json_response(['ok' => false, 'error' => 'Не так часто.'], 429);
        $stmt = $pdo->prepare('SELECT supports_user_id FROM room_spectators WHERE room_id=? AND user_id=?');
        $stmt->execute([$roomId, $uid]);
        $side = (int)$stmt->fetchColumn();
        live_publish($roomId, 'cheer-' . $code . '-' . ($side ? $seatOf($side) : 0));
        json_response(['ok' => true]);

    // За кого болею: повторное нажатие снимает выбор
    case 'support':
        $side = (int)($data['user_id'] ?? 0);
        $seat = $side ? $seatOf($side) : 0;
        if ($side && !$seat) json_response(['ok' => false, 'error' => 'Этого игрока нет за столом.'], 422);
        if (!spectator_may_act($pdo, $roomId, $uid, 900)) json_response(['ok' => false, 'error' => 'Не так часто.'], 429);
        $pdo->prepare('UPDATE room_spectators SET supports_user_id=? WHERE room_id=? AND user_id=?')->execute([$side ?: null, $roomId, $uid]);
        if ($seat) live_publish($roomId, 'cheer-love-' . $seat);
        json_response(['ok' => true, 'spectators' => spectators_state($pdo, $roomId, $uid)]);
}
json_response(['ok' => false, 'error' => 'Неизвестное действие.'], 422);
