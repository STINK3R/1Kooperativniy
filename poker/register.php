<?php
declare(strict_types=1);

/**
 * The game has no registration of its own any more — accounts come from the
 * cooperative through sso.php. Anyone landing here is sent back to the site.
 */
require_once __DIR__ . '/includes/bootstrap.php';

if (current_user()) {
    redirect('/lobby.php');
}

$config = app_config();
$site = (string)($config['sso']['login_url'] ?? '/');
header('Location: ' . ($site !== '' ? $site : '/'));
exit;
