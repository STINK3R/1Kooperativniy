<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';

// Из командной строки (сервис poker-cron в docker-compose) токен не нужен:
// туда может попасть только тот, у кого есть доступ к контейнеру.
if (PHP_SAPI === 'cli') {
    $result = run_scheduled_maintenance(true);
    echo json_encode(['ok'=>true,'ran_at'=>date(DATE_ATOM),'result'=>$result], JSON_UNESCAPED_UNICODE), "\n";
    exit(0);
}

$expected = trim((string)setting('cron_token',''));
$provided = trim((string)($_GET['token'] ?? $_SERVER['HTTP_X_POKERWARS_CRON'] ?? ''));
if ($expected === '' || $provided === '' || !hash_equals($expected,$provided)) {
    http_response_code(403);
    exit('Forbidden');
}
$result = run_scheduled_maintenance(true);
json_response(['ok'=>true,'ran_at'=>date(DATE_ATOM),'result'=>$result]);
