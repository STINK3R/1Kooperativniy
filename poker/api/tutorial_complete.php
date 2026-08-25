<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$stmt = db()->prepare('UPDATE users SET tutorial_seen=1 WHERE id=?');
$stmt->execute([(int)$user['id']]);
current_user(true);
json_response(['ok'=>true]);
