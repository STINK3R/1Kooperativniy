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
    if ((int)$user['coins'] < $fee) throw new RuntimeException('Недостаточно монет для такой ставки.');
    ensure_bot_accounts($pdo);
    $pdo->beginTransaction();
    $room = ai_table_take($pdo, $rounds, $fee);
    join_waiting_room($pdo, $room, (int)$user['id']);
    start_waiting_room($pdo, $room);
    $pdo->commit();
    live_publish((int)$room['id']);
    json_response(['ok' => true, 'room_id' => (int)$room['id']]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    json_response(['ok' => false, 'error' => public_error_message($e)], 422);
}
