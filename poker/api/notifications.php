<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
$user = require_auth(true);
require_post();
verify_csrf($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['csrf'] ?? null));
$data = input_json();
$action = (string)($data['action'] ?? 'read_all');
if ($action === 'read') {
    mark_notifications_read((int)$user['id'], [], (int)($data['notification_id'] ?? 0));
} elseif ($action === 'read_types') {
    $types = is_array($data['types'] ?? null) ? $data['types'] : [];
    mark_notifications_read((int)$user['id'], $types);
} else {
    mark_notifications_read((int)$user['id']);
}
json_response(['ok'=>true,'unread'=>unread_notification_count((int)$user['id'])]);
