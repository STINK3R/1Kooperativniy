<?php
declare(strict_types=1);

/**
 * The game has no registration of its own any more — accounts come from the
 * cooperative through sso.php. Anyone landing here is signed in with their RefSale account (enter.php).
 */
require_once __DIR__ . '/includes/bootstrap.php';

if (current_user()) {
    redirect('/lobby.php');
}

// Straight into the game with the RefSale account (enter.php signs in)
redirect('/enter.php');
