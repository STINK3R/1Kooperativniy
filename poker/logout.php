<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
// POST with a CSRF token only: a plain link or an image on another site must not sign players out.
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    redirect('/lobby.php');
}
try {
    verify_csrf($_POST['csrf'] ?? null);
} catch (RuntimeException $e) {
    redirect('/lobby.php');
}
logout_user();
// Not to login.php: it signs the RefSale account straight back in
$site = (string)(app_config()['sso']['login_url'] ?? '/');
header('Location: ' . ($site !== '' ? $site : '/'));
exit;
