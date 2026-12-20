<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$roomId = (int)($data['room_id'] ?? 0);
$pdo = db();
// Ушёл, сдался или закрыл стол — остальным за столом сигнал (лишний не вредит)
live_publish($roomId);

try {
    $pdo->beginTransaction();
    $stmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id = ? FOR UPDATE');
    $stmt->execute([$roomId]);
    $room = $stmt->fetch();
    if (!$room) throw new RuntimeException('Стол не найден.');

    $stmt = $pdo->prepare('SELECT * FROM game_players WHERE room_id = ? AND user_id = ? AND left_at IS NULL FOR UPDATE');
    $stmt->execute([$roomId, (int)$user['id']]);
    $player = $stmt->fetch();
    if (!$player) throw new RuntimeException('Вы уже покинули этот стол.');

    $result = ['extra_penalty' => 0, 'reward_pool' => 0, 'distributed' => 0, 'ended' => false];

    if (!empty($room['tournament_match_id'])) {
        // Турнирный стол: уход = сдача. Штрафов обычных столов нет, взнос уже в турнире.
        if (!in_array($room['status'], ['waiting', 'playing'], true)) throw new RuntimeException('Матч уже закончен.');
        tournament_forfeit_player($pdo, $room, (int)$user['id'], 'surrender');
        $pdo->commit();
        current_user(true);
        json_response(['ok' => true, 'extra_penalty' => 0, 'reward_pool' => 0, 'ended' => true, 'surrendered' => true]);
    }

    if ($room['status'] === 'waiting') {
        if ((int)$room['creator_id'] === (int)$user['id']) {
            $pdo->prepare("UPDATE game_rooms SET status = 'cancelled', finish_reason = 'creator_left', finished_at = NOW() WHERE id = ?")
                ->execute([$roomId]);
            $pdo->prepare('UPDATE game_players SET left_at = NOW() WHERE room_id = ? AND left_at IS NULL')->execute([$roomId]);
            hero_stake_release($pdo, $roomId);
        } else {
            $pdo->prepare('DELETE FROM game_players WHERE id = ?')->execute([(int)$player['id']]);
            hero_stake_release($pdo, $roomId, (int)$user['id']);
        }
    } elseif ($room['status'] === 'playing') {
        $pdo->prepare('UPDATE game_players SET left_at = NOW() WHERE id = ?')->execute([(int)$player['id']]);
        $result = handle_player_abandonment($pdo, $room, (int)$user['id']);
    }

    $pdo->commit();
    current_user(true);
    json_response([
        'ok' => true,
        'extra_penalty' => (int)$result['extra_penalty'],
        'reward_pool' => (int)$result['reward_pool'],
        'ended' => (bool)$result['ended'],
    ]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_response(['ok' => false, 'error' => public_error_message($e)], 422);
}
