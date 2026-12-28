<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
$user = require_auth(true);
json_response(['ok' => true, 'enabled' => spectators_enabled(), 'rooms' => watchable_rooms(db(), (int)$user['id'])]);
