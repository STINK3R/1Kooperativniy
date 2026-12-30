<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$roomId = (int)($data['room_id'] ?? 0);
$held = is_array($data['held'] ?? null) ? array_slice($data['held'], 0, 5) : [false,false,false,false,false];
$held = array_values(array_map('boolval', array_pad($held, 5, false)));
$useLuck = !empty($data['use_luck']);
$pdo = db();
try { process_expired_game_turn($pdo,$roomId); } catch (Throwable $ignored) {}

try {
    $pdo->beginTransaction();
    $stmt = $pdo->prepare('SELECT * FROM game_rooms WHERE id = ? FOR UPDATE');
    $stmt->execute([$roomId]);
    $room = $stmt->fetch();
    if (!$room || $room['status'] !== 'playing') throw new RuntimeException('Партия сейчас не идёт.');
    // Экран в это время и сам держит кнопку в ожидании; сюда попадёт только запоздавшее нажатие
    if ($hold = turn_hold_state($room)) {
        $pdo->rollBack();
        json_response(['ok' => false, 'error' => 'Соперник ещё смотрит результат прошлого хода.', 'hold' => $hold], 409);
    }
    if ((int)$room['current_player_id'] !== (int)$user['id']) throw new RuntimeException('Сейчас ход другого игрока.');

    $turn = create_turn_if_missing($pdo, $roomId, (int)$room['current_round'], (int)$user['id']);
    $stmt = $pdo->prepare('SELECT * FROM game_turns WHERE id = ? FOR UPDATE');
    $stmt->execute([(int)$turn['id']]);
    $turn = $stmt->fetch();
    if ($turn['status'] !== 'active') throw new RuntimeException('Очки этого хода уже записаны.');
    if (game_turn_is_expired($turn)) throw new RuntimeException('Время хода истекло.');
    if ((int)$turn['rolls_used'] >= MAX_ROLLS) throw new RuntimeException('Все три броска уже использованы.');

    $currentDice = json_decode($turn['dice_json'], true) ?: [0,0,0,0,0];
    if ((int)$turn['rolls_used'] === 0) $held = [false,false,false,false,false];
    $dice = roll_dice($currentDice, $held);
    $rollsUsed = (int)$turn['rolls_used'] + 1;
    // Карты колоды помогают каждому броску сами, кнопка «Удача» — сверх этого
    $help = room_uses_classic_rules($room) ? hero_help_roll($pdo, $room, (int)$user['id'], $currentDice, $held, $dice) : null;
    if ($help) { $dice = $help['dice']; unset($help['dice']); }
    $luck = null;
    if ($useLuck) {
        if (!hero_room_allows_cards($room) || !room_uses_classic_rules($room)) throw new RuntimeException('Удача героя есть только в бою на карты.');
        $luck = hero_luck_roll($pdo, $room, (int)$user['id'], $currentDice, $held, $dice, $rollsUsed, isset($data['luck_combo']) && is_string($data['luck_combo']) ? $data['luck_combo'] : null);
        $dice = $luck['dice'];
        unset($luck['dice']);
    }
    if (room_uses_classic_rules($room)) {
        $previews = classic_category_previews($pdo,$room,(int)$user['id'],$dice,$rollsUsed);
        $combo = $previews[0] ?? ['key'=>'','name'=>'Выберите категорию','points'=>0,'valid'=>false];
    } else {
        $combo = score_dice($dice);
    }
    $stmt = $pdo->prepare('UPDATE game_turns SET dice_json = ?, held_json = ?, rolls_used = ?, combination_key = ?, combination_name = ?, points = ? WHERE id = ?');
    $stmt->execute([
        json_encode($dice), json_encode($held), $rollsUsed, $combo['key'], $combo['name'], $combo['points'], (int)$turn['id']
    ]);
    // No hold after a roll any more: the reaction that went with it was removed, and freezing
    // the table for three seconds between rolls only made a turn feel slow. The table is still
    // held when the move actually passes — see advance_game().
    $pdo->commit();
    live_publish($roomId);
    json_response(['ok' => true, 'dice' => $dice, 'held' => $held, 'rolls_used' => $rollsUsed, 'combination' => $combo, 'luck' => $luck, 'help' => $help]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_response(['ok' => false, 'error' => public_error_message($e)], 422);
}
