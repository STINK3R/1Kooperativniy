<?php
declare(strict_types=1);

require_once __DIR__ . '/functions.php';
$config = app_config();

if (($config['installed'] ?? false) !== true && basename($_SERVER['SCRIPT_NAME'] ?? '') !== 'install.php') {
    header('Location: install.php');
    exit;
}

date_default_timezone_set((string)($config['app']['timezone'] ?? 'Europe/Moscow'));

if (session_status() !== PHP_SESSION_ACTIVE) {
    session_name((string)($config['app']['session_name'] ?? 'POKERWARSSESSID'));
    session_set_cookie_params([
        'lifetime' => 0,
        // Only the game's own paths: with '/', every request to refsale.ru
        // (RefSale, the cooperative) carried the game session too.
        'path' => rtrim((string)($config['app']['base_url'] ?? ''), '/') . '/',
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/push.php';
require_once __DIR__ . '/live.php';
require_once __DIR__ . '/game_logic.php';
require_once __DIR__ . '/hero_cards.php';
require_once __DIR__ . '/hero_perks.php';
require_once __DIR__ . '/tournaments.php';
require_once __DIR__ . '/spectators.php';
require_once __DIR__ . '/referrals.php';
require_once __DIR__ . '/rewards.php';
require_once __DIR__ . '/avatars.php';
require_once __DIR__ . '/loader.php';
require_once __DIR__ . '/migrations.php';
run_migrations();
process_season_rollover();
require_once __DIR__ . '/security.php';
apply_security_headers();
enforce_https_setting();
require_once __DIR__ . '/csrf.php';
require_once __DIR__ . '/auth.php';
secure_session_runtime();
enforce_maintenance_mode();
require_once __DIR__ . '/payments.php';
require_once __DIR__ . '/extensions.php';
load_enabled_extensions();
