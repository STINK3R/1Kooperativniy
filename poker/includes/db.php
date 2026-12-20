<?php
declare(strict_types=1);

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $config = app_config();
    $db = $config['db'];
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=%s',
        $db['host'],
        (int)$db['port'],
        $db['name'],
        $db['charset'] ?? 'utf8mb4'
    );

    $pdo = new PDO($dsn, $db['user'], $db['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        // Client-side placeholders: one round trip per query instead of three
        // (prepare, execute, close) — the table poll runs a few dozen. Values are
        // still escaped by the driver, and PHP 8.1+ returns native ints/floats here too.
        PDO::ATTR_EMULATE_PREPARES => true,
        PDO::MYSQL_ATTR_MULTI_STATEMENTS => false,
        PDO::ATTR_STRINGIFY_FETCHES => false,
    ]);
    // NOW() и CURRENT_TIMESTAMP в базе должны совпадать с date() в PHP: иначе на сервере
    // с базой в UTC все интервалы (лимиты, таймеры, «онлайн», паки) сдвигаются на 3 часа.
    $pdo->exec("SET time_zone = '" . date('P') . "'");

    return $pdo;
}
