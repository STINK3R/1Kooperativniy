<?php
declare(strict_types=1);

/**
 * Container configuration for Poker Wars.
 *
 * Values come from the environment so nothing secret is committed and the game
 * shares the cooperative's .env file. The original config.example.php is kept
 * for reference only.
 */

$env = static function (string $key, string $default = ''): string {
    $value = getenv($key);
    return ($value === false || $value === '') ? $default : (string)$value;
};

return [
    'installed' => true,
    'app' => [
        'name' => 'Кокон Кости',
        // Served under /poker (POKER_BASE_URL: /kokonkoop/poker under refsale.ru).
        'base_url' => $env('POKER_BASE_URL', '/poker'),
        'timezone' => 'Europe/Moscow',
        // Distinct from the main site's cookies, scoped to /poker.
        'session_name' => 'KOKONDICESESSID',
    ],
    'db' => [
        'host' => $env('POKER_DB_HOST', 'poker-db'),
        'port' => (int)$env('POKER_DB_PORT', '3306'),
        'name' => $env('POKER_DB_NAME', 'poker'),
        'user' => $env('POKER_DB_USER', 'poker'),
        'pass' => $env('POKER_DB_PASSWORD', ''),
        'charset' => 'utf8mb4',
    ],
    'security' => [
        // Used by the game for its own signing needs.
        'app_key' => $env('POKER_APP_KEY', ''),
    ],
    // Мгновенное обновление стола: сервис poker-live (UDP-сигнал «стол изменился»)
    'live' => [
        'udp' => $env('LIVE_UDP', ''),
    ],
    // Push на телефон: очередь уходит бэкенду кооператива, он — в RefSale
    'push' => [
        'url' => $env('COOP_PUSH_URL', 'http://backend:5000/api/internal/poker/push'),
    ],
    // Shared with the Flask backend — this is what makes single sign-on work.
    'sso' => [
        'secret' => $env('SERVER_SECRET', ''),
        // Where a player without a session is sent: the cooperative's page
        // (refsale.ru/kokonkoop/), which signs in with RefSale and starts the game
        'login_url' => $env('POKER_LOGIN_URL', $env('SITE_DOMAIN', '') . '/?login=1'),
    ],
];
