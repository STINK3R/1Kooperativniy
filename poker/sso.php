<?php
declare(strict_types=1);

/**
 * Single sign-on bridge: cooperative member -> Poker Wars session.
 *
 * The main site (Flask) issues HMAC-signed member tokens. This endpoint
 * verifies one with the same shared secret, finds or creates the matching
 * player, and starts a game session. The game's own login/register pages are
 * disabled, so this is the only way in.
 *
 * The token arrives by POST, never in the query string: URLs end up in nginx
 * access logs and in the Referer header of every asset the next page loads.
 */

require_once __DIR__ . '/includes/bootstrap.php';

const SSO_MAX_TOKEN_AGE = 120; // must match POKER_TOKEN_TTL in app/auth.py

function sso_fail(string $message, int $code = 403): never
{
    http_response_code($code);
    header('Content-Type: text/html; charset=utf-8');
    $safe = htmlspecialchars($message, ENT_QUOTES, 'UTF-8');
    $back = htmlspecialchars((string)(app_config()['sso']['login_url'] ?? '/'), ENT_QUOTES, 'UTF-8');
    echo <<<HTML
<!doctype html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Вход в игру</title>
<style>body{font-family:system-ui,sans-serif;background:#0f1420;color:#f7f4ea;display:flex;
min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px;text-align:center}
a{color:#6BA5D7}</style></head>
<body><div><h1 style="font-size:20px">{$safe}</h1>
<p><a href="{$back}">На RefSale</a></p></div></body></html>
HTML;
    exit;
}

/**
 * Verify a game pass minted by app/auth.py:create_poker_token() and return its payload.
 * Only "typ": "poker" passes are accepted: the cooperative mints them in /api/poker/token
 * after checking that the member is approved and not blocked. Its ordinary session
 * tokens ("typ": "user") are refused, so those checks cannot be skipped.
 */
function sso_payload_from_token(string $token, string $secret): ?array
{
    if ($token === '' || $secret === '') {
        return null;
    }
    // urlsafe base64 without padding, as produced by Python's urlsafe_b64encode
    $decoded = base64_decode(strtr($token, '-_', '+/'), true);
    if ($decoded === false) {
        return null;
    }
    $split = strrpos($decoded, '|');
    if ($split === false) {
        return null;
    }
    $payload = substr($decoded, 0, $split);
    $signature = substr($decoded, $split + 1);
    $expected = hash_hmac('sha256', $payload, $secret);
    if (!hash_equals($expected, $signature)) {
        return null;
    }
    $data = json_decode($payload, true);
    // Only tokens the cooperative issued for the game (refsale.ru/kokonkoop):
    // older ones, and RefSale's own, carry no such mark
    if (!is_array($data) || ($data['typ'] ?? '') !== 'poker' || ($data['iss'] ?? '') !== 'kokonkoop') {
        return null;
    }
    $ts = (int)($data['ts'] ?? 0);
    $age = time() - $ts;
    if ($ts <= 0 || $age > SSO_MAX_TOKEN_AGE || $age < -60) {
        return null;
    }
    $jti = (string)($data['jti'] ?? '');
    if ((int)($data['uid'] ?? 0) <= 0 || !preg_match('/^[a-f0-9]{32}$/', $jti)) {
        return null;
    }
    return $data;
}

/** A pass works once: its jti is recorded, and a second use is refused. */
function sso_consume_jti(PDO $pdo, string $jti): bool
{
    $pdo->exec('CREATE TABLE IF NOT EXISTS sso_used_tokens (
        jti CHAR(32) NOT NULL PRIMARY KEY,
        used_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_sso_used_tokens_used_at (used_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
    try {
        $pdo->prepare('INSERT INTO sso_used_tokens (jti) VALUES (?)')->execute([$jti]);
    } catch (PDOException $e) {
        if ($e->getCode() === '23000') {
            return false;
        }
        throw $e;
    }
    if (random_int(1, 50) === 1) {
        $pdo->exec('DELETE FROM sso_used_tokens WHERE used_at < NOW() - INTERVAL 1 DAY');
    }
    return true;
}

/** The form must come from our own pages, not from another site (login CSRF). */
function sso_same_origin(): bool
{
    $origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
    if ($origin === '' || $origin === 'null') {
        // Browsers send Origin on every cross-site POST; a missing one is same-origin or a non-browser client.
        return $origin === '';
    }
    $host = parse_url($origin, PHP_URL_HOST);
    $port = parse_url($origin, PHP_URL_PORT);
    $originHost = strtolower((string)$host) . ($port ? ':' . $port : '');
    return $originHost !== '' && hash_equals(strtolower((string)($_SERVER['HTTP_HOST'] ?? '')), $originHost);
}

/** Make the display name unique — the game has UNIQUE(username). */
function sso_unique_username(PDO $pdo, string $desired): string
{
    $base = trim(preg_replace('/\s+/u', ' ', $desired) ?? '');
    if ($base === '') {
        $base = 'Участник';
    }
    // The column is VARCHAR(24); mb_substr keeps multibyte names intact.
    $base = mb_substr($base, 0, 20, 'UTF-8');
    $candidate = $base;
    for ($i = 2; $i < 500; $i++) {
        $stmt = $pdo->prepare('SELECT 1 FROM users WHERE username = ? LIMIT 1');
        $stmt->execute([$candidate]);
        if (!$stmt->fetchColumn()) {
            return $candidate;
        }
        $suffix = ' ' . $i;
        $candidate = mb_substr($base, 0, 20 - mb_strlen($suffix, 'UTF-8'), 'UTF-8') . $suffix;
    }
    return mb_substr($base, 0, 14, 'UTF-8') . ' ' . random_int(1000, 9999);
}

/**
 * One-off link column between a cooperative member and a player.
 * MySQL 8 has no ADD COLUMN IF NOT EXISTS, so existence is checked first.
 */
function sso_ensure_link_column(PDO $pdo): void
{
    $exists = $pdo->query(
        "SELECT COUNT(*) FROM information_schema.columns
         WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'coop_user_id'"
    )->fetchColumn();
    if ((int)$exists > 0) {
        return;
    }
    $pdo->exec('ALTER TABLE users ADD COLUMN coop_user_id BIGINT UNSIGNED NULL');
    $pdo->exec('CREATE UNIQUE INDEX idx_users_coop_user_id ON users (coop_user_id)');
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    sso_fail('Откройте игру из меню RefSale.', 405);
}

$config = app_config();
$secret = (string)($config['sso']['secret'] ?? '');
$token = (string)($_POST['token'] ?? '');

if (!sso_same_origin()) {
    sso_fail('Откройте игру из меню RefSale.', 403);
}

$pass = sso_payload_from_token($token, $secret);
if ($pass === null) {
    sso_fail('Сессия истекла. Откройте игру из меню RefSale ещё раз.', 401);
}
$coopUserId = (int)$pass['uid'];

// The name comes from the signed pass, never from the form. Invisible and
// direction-changing characters are dropped so nobody can look like someone else.
$displayName = trim((string)preg_replace('/[\p{Cc}\p{Cf}]+/u', '', (string)($pass['name'] ?? '')));

$pdo = db();
if (!sso_consume_jti($pdo, (string)$pass['jti'])) {
    sso_fail('Эта ссылка входа уже использована. Откройте игру из меню RefSale ещё раз.', 401);
}
sso_ensure_link_column($pdo);

$stmt = $pdo->prepare('SELECT id, is_banned FROM users WHERE coop_user_id = ? LIMIT 1');
$stmt->execute([$coopUserId]);
$player = $stmt->fetch();

if ($player && (int)$player['is_banned'] === 1) {
    sso_fail('Ваш игровой аккаунт заблокирован.', 403);
}

if (!$player && setting('registration_enabled', '1') !== '1') {
    sso_fail('Новые игроки сейчас не принимаются. Загляните позже.', 403);
}

if (!$player) {
    $username = sso_unique_username($pdo, $displayName !== '' ? $displayName : 'Участник');
    // No password: this account can only ever be entered through SSO.
    $insert = $pdo->prepare(
        'INSERT INTO users (username, email, password_hash, coop_user_id, tutorial_seen)
         VALUES (?, ?, ?, ?, 0)'
    );
    $insert->execute([
        $username,
        'coop' . $coopUserId . '@kokonkoop.local',
        password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT),
        $coopUserId,
    ]);
    $playerId = (int)$pdo->lastInsertId();
} else {
    $playerId = (int)$player['id'];
}

// Аватар RefSale едет в том же подписанном пропуске: один на все разделы сайта
if (array_key_exists('avatar', $pass)) {
    try {
        $pdo->prepare('UPDATE users SET avatar=?,avatar_checked_at=NOW() WHERE id=?')->execute([avatar_clean($pass['avatar']), $playerId]);
    } catch (Throwable $e) {
        error_log('sso avatar: ' . $e->getMessage());
    }
}

login_user($playerId);
referral_on_login($pdo, $playerId, !$player);
redirect('/lobby.php');
