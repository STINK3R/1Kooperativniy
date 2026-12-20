<?php
declare(strict_types=1);

function current_user(bool $refresh = false): ?array
{
    static $cached = null;
    static $loaded = false;

    if ($refresh) {
        $loaded = false;
        $cached = null;
    }

    if ($loaded) {
        return $cached;
    }
    $loaded = true;

    $id = $_SESSION['user_id'] ?? null;
    if (!is_int($id) && !ctype_digit((string)$id)) {
        return null;
    }

    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? AND is_banned = 0 LIMIT 1');
    $stmt->execute([(int)$id]);
    $cached = $stmt->fetch() ?: null;

    if ($cached) {
        // "Online" means seen within 5 minutes: a write a minute is plenty —
        // not one on every poll of every open table.
        $seen = !empty($cached['last_seen']) ? strtotime((string)$cached['last_seen']) : false;
        if ($seen === false || $seen < time() - 60) {
            update_last_seen((int)$cached['id']);
        }
    }

    return $cached;
}

function require_auth(bool $json = false): array
{
    $user = current_user();
    if (!$user) {
        if ($json) {
            json_response(['ok' => false, 'error' => 'Требуется авторизация.'], 401);
        }
        redirect('/login.php');
    }
    return $user;
}

function require_admin(): array
{
    $user = require_auth();
    if ((int)$user['is_admin'] !== 1) {
        http_response_code(403);
        exit('Доступ запрещён.');
    }
    return $user;
}

function login_user(int $userId): void
{
    session_regenerate_id(true);
    $_SESSION['user_id'] = $userId;
}

function logout_user(): void
{
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
        if ($params['path'] !== '/') {
            // A cookie from before the session moved under the game's path
            setcookie(session_name(), '', time() - 42000, '/', $params['domain'], $params['secure'], $params['httponly']);
        }
    }
    session_destroy();
}
