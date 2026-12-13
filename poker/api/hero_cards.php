<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
$user = require_auth(true);
$pdo = db();
$userId = (int)$user['id'];

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    $data = input_json();
    verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
    $action = (string)($data['action'] ?? '');
    try {
        if ($action !== 'open_pack') throw new RuntimeException('Неизвестное действие.');
        $result = hero_pack_open($pdo, $userId);
        json_response(['ok' => true, 'cards' => $result['cards'], 'collector' => $result['collector']]);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        json_response(['ok' => false, 'error' => public_error_message($e)], 422);
    }
}

// GET: карты, которые можно поставить, с удачей по каждой.
try { hero_cards_reconcile_user($pdo, $userId); } catch (Throwable $ignored) {}
$catalog = classic_category_catalog();
json_response([
    'ok' => true,
    'options' => hero_stake_options($pdo, $userId),
    'combos' => array_map(static fn($k, $v) => ['key' => $k, 'name' => $v['name']], array_keys($catalog), $catalog),
    'luck_cap' => hero_luck_cap(),
]);
