<?php
declare(strict_types=1);
/* Партия с ИИ в одно касание: игрок выбирает длину и ставку, соперник садится сразу. */
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));

$pdo = db();
try {
    if (setting('bot_tables_enabled', '1') !== '1') throw new RuntimeException('Игра с ИИ сейчас выключена.');
    $rounds = (int)($data['total_rounds'] ?? 12);
    $fee = (int)($data['entry_fee'] ?? 0);
    if (!in_array($rounds, [6, 12], true)) throw new RuntimeException('Можно выбрать 6 или 12 раундов.');
    if (!in_array($fee, AI_TABLE_FEES, true)) throw new RuntimeException('Выберите ставку из списка.');
    // Бой на карты с ИИ — тренировка: удача работает, карты остаются у владельцев
    $onCards = ($data['kind'] ?? '') === 'cards';
    if ($onCards) {
        if (!hero_cards_enabled()) throw new RuntimeException('Игра на карты героев сейчас выключена.');
        $rounds = 12;
    }
    if ((int)$user['coins'] < $fee) throw new RuntimeException('Недостаточно монет для такой ставки.');
    ensure_bot_accounts($pdo);
    $pdo->beginTransaction();
    $room = ai_table_take($pdo, $rounds, $fee);
    if ($onCards) {
        $pdo->prepare("UPDATE game_rooms SET card_stakes=1,card_training=1,name='Тренировка' WHERE id=?")->execute([(int)$room['id']]);
        $room = array_merge($room, ['card_stakes' => 1, 'card_training' => 1]);
    }
    join_waiting_room($pdo, $room, (int)$user['id']);
    if ($onCards) {
        hero_deck_place($pdo, $room, (int)$user['id'], hero_deck_input($data));
        hero_training_bot_deck($pdo, $room, (int)$room['creator_id'], (int)$user['id']);
    }
    start_waiting_room($pdo, $room);
    $pdo->commit();
    live_publish((int)$room['id']);
    json_response(['ok' => true, 'room_id' => (int)$room['id']]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_response(['ok' => false, 'error' => public_error_message($e)], 422);
}
