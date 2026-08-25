<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';

$expected = trim((string)setting('cron_token',''));
$provided = trim((string)($_GET['token'] ?? $_SERVER['HTTP_X_POKERWARS_CRON'] ?? ''));
if ($expected === '' || $provided === '' || !hash_equals($expected,$provided)) {
    http_response_code(403);
    exit('Forbidden');
}
$result = run_scheduled_maintenance(true);
json_response(['ok'=>true,'ran_at'=>date(DATE_ATOM),'result'=>$result]);
