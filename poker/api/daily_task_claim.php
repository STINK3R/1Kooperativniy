<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$key = (string)($data['task_key'] ?? '');
$userId = (int)$user['id'];
$pdo = db();

$find = static function () use ($userId, $key): ?array {
    foreach (daily_tasks_for_user($userId) as $candidate) if ($candidate['key'] === $key) return $candidate;
    return null;
};
// Повторное нажатие или повтор после обрыва связи — не ошибка: награда у игрока,
// отвечаем тем же «получено» и текущим балансом. Второй раз ничего не начисляется.
$done = static function (array $task, bool $already) use ($pdo, $userId): void {
    json_response(['ok' => true, 'already' => $already, 'reward' => ['coins' => (int)$task['reward_coins'], 'dice' => (int)$task['reward_dice']]]
        + wallet_state($pdo, $userId) + ['tasks' => daily_tasks_state($userId)]);
};

$task = $find();
if (!$task) json_response(['ok' => false, 'error' => 'Задание не найдено.', 'tasks' => daily_tasks_state($userId)], 404);
if ($task['claimed']) $done($task, true);
if (!$task['completed']) json_response(['ok' => false, 'error' => 'Начался новый день: задание обновилось.', 'tasks' => daily_tasks_state($userId)], 409);

try {
    $pdo->beginTransaction();
    $claim = $pdo->prepare('INSERT IGNORE INTO daily_task_claims (user_id,task_key,claim_date,reward_coins,reward_dice) VALUES (?,?,CURRENT_DATE(),?,?)');
    $claim->execute([$userId, $key, (int)$task['reward_coins'], (int)$task['reward_dice']]);
    $fresh = $claim->rowCount() === 1;   // второй такой же запрос пришёл одновременно — строка уже есть
    if ($fresh) {
        $pdo->prepare('UPDATE users SET coins=coins+?,dice_currency=dice_currency+? WHERE id=?')->execute([(int)$task['reward_coins'], (int)$task['reward_dice'], $userId]);
        $pdo->prepare("UPDATE notifications SET is_read=1 WHERE user_id=? AND type='daily_task' AND event_key=?")->execute([$userId, 'daily:' . date('Y-m-d') . ':' . $key]);
    }
    $pdo->commit();
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('[poker] daily_task_claim: ' . $e->getMessage());
    json_response(['ok' => false, 'error' => 'Не получилось начислить награду. Попробуйте ещё раз.'], 500);
}
$done($task, !$fresh);
