<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
logout_user();
// Not to login.php: it signs the RefSale account straight back in
$site = (string)(app_config()['sso']['login_url'] ?? '/');
header('Location: ' . ($site !== '' ? $site : '/'));
exit;
