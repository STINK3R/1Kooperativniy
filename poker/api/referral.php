<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
$user = require_auth(true);
session_write_close();

try {
    json_response(['ok' => true] + referral_state(db(), (int)$user['id']));
} catch (Throwable $e) {
    error_log('referral api: ' . $e->getMessage());
    json_response(['ok' => false, 'error' => 'Не удалось получить ссылку. Попробуйте ещё раз.'], 500);
}
