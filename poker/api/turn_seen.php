<?php
declare(strict_types=1);

/** Игрок закрыл карточку прошлого хода: если её закрыли все, следующий бросок открывается сразу. */
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$holdId = is_string($data['hold'] ?? null) ? substr($data['hold'], 0, 20) : '';
try {
    json_response(['ok' => true, 'released' => turn_hold_seen(db(), (int)($data['room_id'] ?? 0), (int)$user['id'], $holdId)]);
} catch (Throwable $e) {
    json_response(['ok' => false, 'error' => public_error_message($e)], 422);
}
