<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
if (!$data) $data = $_POST;
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$tournamentId = (int)($data['tournament_id'] ?? 0);
$action = (string)($data['action'] ?? '');
$uid = (int)$user['id'];

// Не чаще одного действия в секунду с сессии: повторные клики не создают двойных операций,
// а сами операции и так идемпотентны (блокировка строки записи и проверка статуса).
$last = (float)($_SESSION['tournament_action_at'] ?? 0);
if (microtime(true) - $last < 1.0) json_response(['ok' => false, 'error' => 'Слишком часто. Подождите секунду.'], 429);
$_SESSION['tournament_action_at'] = microtime(true);

$pdo = db();
try {
    try { tournaments_tick(); } catch (Throwable $ignored) {}
    $pdo->beginTransaction();
    if ($action === 'surrender') {
        // Сдача из страницы турнира: стол матча → тех. поражение
        $stmt = $pdo->prepare("SELECT gr.* FROM tournament_matches m JOIN game_rooms gr ON gr.id=m.room_id
            WHERE m.tournament_id=? AND m.status IN ('ready','playing') AND (m.player1_id=? OR m.player2_id=?) LIMIT 1");
        $stmt->execute([$tournamentId, $uid, $uid]);
        $roomRow = $stmt->fetch();
        if (!$roomRow) throw new RuntimeException('У вас нет идущего матча.');
        $lock = $pdo->prepare('SELECT * FROM game_rooms WHERE id=? FOR UPDATE');
        $lock->execute([(int)$roomRow['id']]);
        $room = $lock->fetch();
        tournament_forfeit_player($pdo, $room, $uid, 'surrender');
        live_publish((int)$room['id']);
        $message = 'Вы сдались. Матч засчитан сопернику.';
    } else {
        $message = match ($action) {
            'register' => tournament_register($pdo, $tournamentId, $uid, !empty($data['region_ok'])),
            'prize_contacts' => tournament_claim_save_contacts($pdo, $uid, (int)($data['claim_id'] ?? 0), (array)($data['contacts'] ?? [])),
            'unregister' => tournament_unregister($pdo, $tournamentId, $uid),
            'checkin' => tournament_checkin($pdo, $tournamentId, $uid),
            default => throw new RuntimeException('Неизвестное действие.'),
        };
    }
    $pdo->commit();
    current_user(true);
    $t = tournament_by_id($pdo, $tournamentId);
    json_response(['ok' => true, 'message' => $message, 'state' => $t ? tournament_public_state($pdo, $t, $uid) : null, 'coins' => (int)(current_user()['coins'] ?? 0)]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_response(['ok' => false, 'error' => public_error_message($e)], 422);
}
