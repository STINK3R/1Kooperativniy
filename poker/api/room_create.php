<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));

$name = trim((string)($data['name'] ?? ''));
$maxPlayers = (int)($data['max_players'] ?? 2);
$entryFee = (int)($data['entry_fee'] ?? 100);
$totalRounds = (int)($data['total_rounds'] ?? 12);
$cardStake = !empty($data['card_stake']);
$cardId = (int)($data['card_id'] ?? 0);
$cardCombo = isset($data['card_combo']) ? (string)$data['card_combo'] : null;
if ($cardStake && !hero_cards_enabled()) {
    json_response(['ok' => false, 'error' => 'Игра на карты героев сейчас выключена.'], 422);
}
if ($cardStake) {
    // Игра на карту — только один на один и только полная партия на 12 раундов.
    $maxPlayers = 2;
    $totalRounds = 12;
    if ($cardId <= 0) json_response(['ok' => false, 'error' => 'Выберите карту для ставки.'], 422);
}

if (mb_strlen($name) < 3 || mb_strlen($name) > 60) {
    json_response(['ok' => false, 'error' => 'Название стола должно содержать 3–60 символов.'], 422);
}
if (!in_array($maxPlayers, [2, 3, 4], true)) {
    json_response(['ok' => false, 'error' => 'Допустимо от 2 до 4 игроков.'], 422);
}
if (!in_array($totalRounds, [6,12], true)) {
    json_response(['ok'=>false,'error'=>'Можно выбрать 6 или 12 раундов.'],422);
}
if ($entryFee < 0 || $entryFee > 1000000) {
    json_response(['ok' => false, 'error' => 'Некорректная ставка.'], 422);
}
if ((int)$user['coins'] < $entryFee) {
    json_response(['ok' => false, 'error' => 'Недостаточно монет для такой ставки.'], 422);
}

$pdo = db();
try {
    $pdo->beginTransaction();
    // Lock the player so two parallel "create" requests can't both pass the check below.
    $pdo->prepare('SELECT id FROM users WHERE id = ? FOR UPDATE')->execute([(int)$user['id']]);
    tournament_assert_free_for_tables($pdo, (int)$user['id']);
    if (user_room((int)$user['id'])) {
        throw new RuntimeException('Сначала покиньте текущий стол.');
    }
    $ruleset=classic_ruleset_for_rounds($totalRounds);
    $stmt=$pdo->prepare('INSERT INTO game_rooms (name,creator_id,max_players,entry_fee,total_rounds,ruleset,card_stakes) VALUES (?,?,?,?,?,?,?)');
    $stmt->execute([$name,(int)$user['id'],$maxPlayers,$entryFee,$totalRounds,$ruleset,$cardStake ? 1 : 0]);
    $roomId = (int)$pdo->lastInsertId();
    $stmt = $pdo->prepare('INSERT INTO game_players (room_id, user_id, seat_no) VALUES (?, ?, 1)');
    $stmt->execute([$roomId, (int)$user['id']]);
    if ($cardStake) {
        $room = room_by_id($roomId);
        hero_stake_place($pdo, $room, (int)$user['id'], $cardId, $cardCombo);
    }
    $pdo->commit();
    json_response(['ok' => true, 'room_id' => $roomId]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_response(['ok' => false, 'error' => public_error_message($e)], 422);
}
