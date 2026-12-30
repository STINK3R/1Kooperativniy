<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
$user = require_auth(true);
$pdo = db();
$userId = (int)$user['id'];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    $data = input_json();
    verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
    if (($data['action'] ?? '') !== 'seen') json_response(['ok' => false, 'error' => 'Неизвестное действие.'], 422);
    rewards_seen($pdo, $userId, is_array($data['ids'] ?? null) ? $data['ids'] : []);
    json_response(['ok' => true]);
}

// Вернулся из профиля RefSale — аватар мог смениться
json_response(['ok' => true, 'avatar' => avatar_refresh_own($pdo, $user)] + wallet_state($pdo, $userId) + ['tasks' => daily_tasks_state($userId), 'rewards' => rewards_pending($pdo, $userId)]);
