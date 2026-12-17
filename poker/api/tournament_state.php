<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
$user = require_auth(true);
$pdo = db();
try { tournaments_tick(); } catch (Throwable $ignored) {}
$t = tournament_by_id($pdo, (int)($_GET['id'] ?? 0));
if (!$t || $t['status'] === 'draft') json_response(['ok' => false, 'error' => 'Турнир не найден.'], 404);
json_response(['ok' => true, 'state' => tournament_public_state($pdo, $t, (int)$user['id'])]);
