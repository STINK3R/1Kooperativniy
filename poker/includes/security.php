<?php
declare(strict_types=1);

/** Runtime security, audit, diagnostics and maintenance helpers. */

function request_ip(): string
{
    $ip = trim((string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'));
    return filter_var($ip, FILTER_VALIDATE_IP) ? $ip : '0.0.0.0';
}

function request_is_https(): bool
{
    if (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') return true;
    return strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';
}

function apply_security_headers(): void
{
    if (headers_sent()) return;
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(self)');
    header('Cross-Origin-Opener-Policy: same-origin');
    header('Cross-Origin-Resource-Policy: same-site');
    header('X-Permitted-Cross-Domain-Policies: none');
}

function enforce_https_setting(): void
{
    if (PHP_SAPI === 'cli' || setting('force_https', '0') !== '1' || request_is_https()) return;
    $host = (string)($_SERVER['HTTP_HOST'] ?? '');
    $uri = (string)($_SERVER['REQUEST_URI'] ?? '/');
    if ($host !== '') {
        header('Location: https://' . $host . $uri, true, 302);
        exit;
    }
}

/** Сколько секунд старый номер сессии ещё пускает после смены. */
const SESSION_ROTATE_GRACE = 300;

/** Перейти на другой номер сессии, сохранив данные; браузер получит новый cookie. */
function session_switch_to(string $newId, ?array $data = null): void
{
    session_write_close();
    // Номер создан сервером, поэтому строгий режим здесь не нужен
    ini_set('session.use_strict_mode', '0');
    session_id($newId);
    session_start();
    if ($data !== null) $_SESSION = $data;
}

function secure_session_runtime(): void
{
    if (session_status() !== PHP_SESSION_ACTIVE) return;
    $now = time();
    $idleLimit = setting_int('session_idle_minutes', 180, 15, 1440) * 60;
    $rotateEvery = setting_int('session_rotate_minutes', 30, 5, 240) * 60;

    // Запрос пришёл со старым номером сессии, который уже сменён. Так бывает,
    // когда опрос стола ушёл одновременно со сменой номера. Пять минут старый
    // номер пускает и пересаживает браузер на новый, потом перестаёт.
    if (isset($_SESSION['_obsolete_at'])) {
        $newId = (string)($_SESSION['_new_session_id'] ?? '');
        if ($newId === '' || $now - (int)$_SESSION['_obsolete_at'] > SESSION_ROTATE_GRACE) {
            $_SESSION = [];
            return;
        }
        session_switch_to($newId);
        return;
    }

    if (isset($_SESSION['_last_activity']) && $now - (int)$_SESSION['_last_activity'] > $idleLimit) {
        logout_user();
        redirect('/login.php?expired=1');
    }
    $_SESSION['_last_activity'] = $now;

    if (!isset($_SESSION['_session_rotated_at'])) {
        // Новая сессия: менять номер незачем, вход и так выдаёт свежий
        $_SESSION['_session_rotated_at'] = $now;
    } elseif ($now - (int)$_SESSION['_session_rotated_at'] > $rotateEvery) {
        // Старый номер не удаляется сразу: параллельные запросы с ним иначе
        // получают пустую сессию и выбрасывают игрока из аккаунта.
        $data = $_SESSION;
        $data['_session_rotated_at'] = $now;
        $newId = session_create_id();
        if ($newId === false) return;
        $_SESSION['_obsolete_at'] = $now;
        $_SESSION['_new_session_id'] = $newId;
        session_switch_to($newId, $data);
    }
}

function login_attempt_key(string $login): string
{
    return hash('sha256', mb_strtolower(trim($login)));
}

function login_rate_limit_status(string $login, ?string $ip = null): array
{
    $ip = $ip ?: request_ip();
    $maxAttempts = setting_int('login_max_attempts', 5, 3, 20);
    $lockMinutes = setting_int('login_lock_minutes', 30, 5, 1440);
    $key = login_attempt_key($login);
    try {
        $stmt = db()->prepare("SELECT COUNT(*) attempts,MAX(attempted_at) last_attempt FROM login_attempts WHERE was_successful=0 AND attempted_at>=DATE_SUB(NOW(),INTERVAL {$lockMinutes} MINUTE) AND (login_key=? OR ip_address=?)");
        $stmt->execute([$key,$ip]);
        $row = $stmt->fetch() ?: ['attempts'=>0,'last_attempt'=>null];
        $attempts = (int)$row['attempts'];
        $locked = $attempts >= $maxAttempts;
        $retryAfter = 0;
        if ($locked && !empty($row['last_attempt'])) {
            $retryAfter = max(1, $lockMinutes * 60 - (time() - strtotime((string)$row['last_attempt'])));
        }
        return ['locked'=>$locked,'attempts'=>$attempts,'remaining'=>max(0,$maxAttempts-$attempts),'retry_after'=>$retryAfter];
    } catch (Throwable $ignored) {
        return ['locked'=>false,'attempts'=>0,'remaining'=>$maxAttempts,'retry_after'=>0];
    }
}

function record_login_attempt(string $login, bool $successful, ?int $userId = null): void
{
    try {
        $stmt = db()->prepare('INSERT INTO login_attempts (login_key,ip_address,user_id,was_successful,user_agent) VALUES (?,?,?,?,?)');
        $stmt->execute([
            login_attempt_key($login),request_ip(),$userId,$successful?1:0,
            mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''),0,255)
        ]);
        if ($successful) {
            db()->prepare('DELETE FROM login_attempts WHERE was_successful=0 AND (login_key=? OR ip_address=?)')->execute([login_attempt_key($login),request_ip()]);
        }
    } catch (Throwable $ignored) {}
}

function admin_ip_allowed(?string $ip = null): bool
{
    $raw = trim((string)setting('admin_ip_allowlist',''));
    if ($raw === '') return true;
    $ip = $ip ?: request_ip();
    $allowed = preg_split('/[\s,;]+/', $raw) ?: [];
    foreach ($allowed as $item) {
        if (trim($item) !== '' && hash_equals(trim($item), $ip)) return true;
    }
    return false;
}

function sanitized_audit_payload(array $payload): array
{
    $safe = [];
    foreach ($payload as $key=>$value) {
        $name = strtolower((string)$key);
        if ($name === 'csrf' || preg_match('/pass|secret|token|key|signature/', $name)) continue;
        if (is_scalar($value) || $value === null) $safe[$key] = mb_substr((string)$value,0,300);
    }
    return $safe;
}

function admin_audit_begin(int $adminId, string $action, array $payload = []): int
{
    try {
        $stmt = db()->prepare('INSERT INTO admin_audit_logs (admin_id,action_key,status,request_ip,user_agent,payload_json) VALUES (?,?,?,?,?,?)');
        $stmt->execute([
            $adminId,mb_substr($action,0,80),'pending',request_ip(),mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''),0,255),
            json_encode(sanitized_audit_payload($payload),JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES)
        ]);
        $id = (int)db()->lastInsertId();
        register_shutdown_function(static function() use ($id): void {
            try { db()->prepare("UPDATE admin_audit_logs SET status='success' WHERE id=? AND status='pending'")->execute([$id]); } catch (Throwable $ignored) {}
        });
        return $id;
    } catch (Throwable $ignored) { return 0; }
}

function admin_audit_fail(int $auditId, string $message): void
{
    if ($auditId <= 0) return;
    try { db()->prepare("UPDATE admin_audit_logs SET status='failed',details=? WHERE id=?")->execute([mb_substr($message,0,500),$auditId]); } catch (Throwable $ignored) {}
}

function maintenance_exempt_request(): bool
{
    $script = basename((string)($_SERVER['SCRIPT_NAME'] ?? ''));
    if (in_array($script,['install.php','cron.php','login.php','logout.php'],true)) return true;
    $path = str_replace('\\','/',(string)($_SERVER['SCRIPT_NAME'] ?? ''));
    return strpos($path,'/payment/') !== false || strpos($path,'/admin/') !== false || defined('POKER_INTERNAL_API');
}

function enforce_maintenance_mode(): void
{
    if (setting('maintenance_mode','0') !== '1' || maintenance_exempt_request()) return;
    $user = function_exists('current_user') ? current_user() : null;
    if ($user && (int)$user['is_admin'] === 1) return;
    http_response_code(503);
    header('Retry-After: 1800');
    $message = trim((string)setting('maintenance_message','Poker Wars временно закрыта на техническое обслуживание.'));
    echo '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Технические работы — Poker Wars</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(circle at 50% 20%,#153f32,#050806 58%);color:#f5e6bd;font-family:Arial,sans-serif}.m{width:min(680px,calc(100% - 36px));padding:46px;border:1px solid #8c692e;border-radius:28px;background:linear-gradient(145deg,rgba(20,25,25,.98),rgba(4,7,7,.98));box-shadow:0 45px 120px #000;text-align:center}.m b{display:block;font:700 46px Georgia;margin:12px}.m p{color:#aaa98f;line-height:1.7}.d{font-size:72px;color:#e2b65d}</style></head><body><main class="m"><div class="d">⚄</div><small>POKER WARS · PRIVATE CLUB</small><b>Технические работы</b><p>'.e($message).'</p></main></body></html>';
    exit;
}

function system_health_report(): array
{
    $root = dirname(__DIR__);
    $checks = [
        ['name'=>'PHP 8.3+','ok'=>PHP_VERSION_ID>=80300,'value'=>PHP_VERSION],
        ['name'=>'PDO MySQL','ok'=>extension_loaded('pdo_mysql'),'value'=>extension_loaded('pdo_mysql')?'доступен':'не найден'],
        ['name'=>'ZipArchive','ok'=>class_exists('ZipArchive'),'value'=>class_exists('ZipArchive')?'доступен':'не найден'],
        ['name'=>'OpenSSL','ok'=>extension_loaded('openssl'),'value'=>extension_loaded('openssl')?'доступен':'не найден'],
        ['name'=>'cURL','ok'=>extension_loaded('curl'),'value'=>extension_loaded('curl')?'доступен':'не найден'],
        ['name'=>'Конфигурация','ok'=>is_readable($root.'/includes/config.php'),'value'=>is_readable($root.'/includes/config.php')?'защищена':'не найдена'],
        ['name'=>'Storage','ok'=>is_writable($root.'/storage'),'value'=>is_writable($root.'/storage')?'доступна для записи':'нет прав записи'],
        ['name'=>'Modules','ok'=>is_writable($root.'/modules'),'value'=>is_writable($root.'/modules')?'доступна для записи':'нет прав записи'],
        ['name'=>'Plugins','ok'=>is_writable($root.'/plugins'),'value'=>is_writable($root.'/plugins')?'доступна для записи':'нет прав записи'],
    ];
    try { db()->query('SELECT 1')->fetchColumn(); $checks[]=['name'=>'MySQL','ok'=>true,'value'=>'соединение установлено']; }
    catch (Throwable $e) { $checks[]=['name'=>'MySQL','ok'=>false,'value'=>'ошибка соединения']; }
    return $checks;
}

function database_backup_sql(PDO $pdo): string
{
    $tables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    $out = "-- Poker Wars database backup\n-- Created: ".date(DATE_ATOM)."\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n";
    foreach ($tables as $table) {
        if (!preg_match('/^[A-Za-z0-9_]+$/',(string)$table)) continue;
        $create = $pdo->query('SHOW CREATE TABLE `'.$table.'`')->fetch();
        $out .= "DROP TABLE IF EXISTS `{$table}`;\n" . ($create['Create Table'] ?? array_values($create)[1] ?? '') . ";\n\n";
        $rows = $pdo->query('SELECT * FROM `'.$table.'`');
        while ($row = $rows->fetch(PDO::FETCH_ASSOC)) {
            $cols = array_map(static fn($c)=>'`'.str_replace('`','``',(string)$c).'`',array_keys($row));
            $vals = array_map(static function($v) use ($pdo){ return $v===null?'NULL':$pdo->quote((string)$v); },array_values($row));
            $out .= 'INSERT INTO `'.$table.'` ('.implode(',',$cols).') VALUES ('.implode(',',$vals).");\n";
        }
        $out .= "\n";
    }
    return $out . "SET FOREIGN_KEY_CHECKS=1;\n";
}


function stream_database_backup(PDO $pdo): void
{
    echo "-- Poker Wars database backup\n-- Version: ".app_version()."\n-- Created: ".date(DATE_ATOM)."\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n";
    $tables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    foreach ($tables as $table) {
        if (!preg_match('/^[A-Za-z0-9_]+$/',(string)$table)) continue;
        $create = $pdo->query('SHOW CREATE TABLE `'.$table.'`')->fetch();
        echo "DROP TABLE IF EXISTS `{$table}`;\n" . ($create['Create Table'] ?? array_values($create)[1] ?? '') . ";\n\n";
        $rows = $pdo->query('SELECT * FROM `'.$table.'`',PDO::FETCH_ASSOC);
        foreach ($rows as $row) {
            $cols = array_map(static fn($c)=>'`'.str_replace('`','``',(string)$c).'`',array_keys($row));
            $vals = array_map(static function($v) use ($pdo){ return $v===null?'NULL':$pdo->quote((string)$v); },array_values($row));
            echo 'INSERT INTO `'.$table.'` ('.implode(',',$cols).') VALUES ('.implode(',',$vals).");\n";
        }
        echo "\n";
        if (function_exists('flush')) @flush();
    }
    echo "SET FOREIGN_KEY_CHECKS=1;\n";
}

function clear_runtime_cache(): int
{
    $dir = dirname(__DIR__) . '/storage/cache';
    if (!is_dir($dir)) @mkdir($dir,0755,true);
    $removed = 0;
    foreach (glob($dir.'/*') ?: [] as $file) {
        if (is_file($file) && @unlink($file)) $removed++;
    }
    return $removed;
}

function run_scheduled_maintenance(bool $force = false): array
{
    $pdo = db();
    $result = ['season'=>'checked','bot_rooms'=>0,'bot_turns'=>0,'expired_turns'=>0,'expired_invites'=>0,'notifications'=>0,'login_attempts'=>0,'audit_logs'=>0,'cache'=>0];
    process_season_rollover();
    if (function_exists('run_bot_lobby_cycle')) {
        try {
            $botCycle = run_bot_lobby_cycle($pdo,true);
            $result['bot_rooms'] = (int)($botCycle['rooms_created'] ?? 0);
        } catch (Throwable $ignored) {}
    }
    if (function_exists('process_bot_game_turn')) {
        try {
            $botRooms = $pdo->query(
                "SELECT gr.id FROM game_rooms gr JOIN users u ON u.id=gr.current_player_id
                 WHERE gr.status='playing' AND u.is_bot=1 ORDER BY gr.id LIMIT 50"
            )->fetchAll(PDO::FETCH_COLUMN);
            foreach ($botRooms as $botRoomId) {
                try {
                    if (process_bot_game_turn($pdo,(int)$botRoomId,true)) { $result['bot_turns']++; live_publish((int)$botRoomId); }
                } catch (Throwable $ignored) {}
            }
        } catch (Throwable $ignored) {}
    }
    if (function_exists('tournaments_tick')) {
        try { $tick = tournaments_tick(true); $result['tournament_steps'] = (int)($tick['steps'] ?? 0); } catch (Throwable $e) { $result['tournament_steps'] = -1; error_log('tournaments_tick: '.$e->getMessage()); }
        try { $result['prize_contacts_wiped'] = tournament_claims_wipe(db()); } catch (Throwable $e) { error_log('tournament_claims_wipe: '.$e->getMessage()); }
        try { $result['prizes_expiry'] = tournament_prizes_expire(db()); } catch (Throwable $e) { error_log('tournament_prizes_expire: '.$e->getMessage()); }
    }
    try { $result['rewards_cleaned'] = rewards_cleanup(db()); } catch (Throwable $e) { error_log('rewards_cleanup: '.$e->getMessage()); }
    try {
        $result['expired_invites'] = (int)$pdo->exec("UPDATE room_invitations SET status='expired',responded_at=COALESCE(responded_at,NOW()) WHERE status='pending' AND expires_at<NOW()");
    } catch (Throwable $ignored) {}
    if (function_exists('process_expired_game_turn')) {
        try {
            $rooms = $pdo->query("SELECT DISTINCT gr.id FROM game_rooms gr JOIN game_turns gt ON gt.room_id=gr.id AND gt.round_no=gr.current_round AND gt.user_id=gr.current_player_id WHERE gr.status='playing' AND gt.status='active' AND gt.deadline_at IS NOT NULL AND gt.deadline_at<=NOW() ORDER BY gr.id LIMIT 50")->fetchAll(PDO::FETCH_COLUMN);
            foreach ($rooms as $roomId) {
                try { if (process_expired_game_turn($pdo,(int)$roomId)) { $result['expired_turns']++; live_publish((int)$roomId); } } catch (Throwable $ignored) {}
            }
        } catch (Throwable $ignored) {}
    }
    try { $result['notifications']=$pdo->exec("DELETE FROM notifications WHERE is_read=1 AND created_at<DATE_SUB(NOW(),INTERVAL 90 DAY)"); } catch (Throwable $ignored) {}
    // Награды за друзей, которые ждали первой партии
    if (function_exists('referrals_settle_waiting')) { try { $result['referrals'] = referrals_settle_waiting($pdo); } catch (Throwable $e) { error_log('referrals: ' . $e->getMessage()); } }
    if (function_exists('spectators_cleanup')) { try { $result['spectators'] = spectators_cleanup($pdo); } catch (Throwable $ignored) {} }
    try { $result['login_attempts']=$pdo->exec("DELETE FROM login_attempts WHERE attempted_at<DATE_SUB(NOW(),INTERVAL 30 DAY)"); } catch (Throwable $ignored) {}
    try { $result['audit_logs']=$pdo->exec("DELETE FROM admin_audit_logs WHERE created_at<DATE_SUB(NOW(),INTERVAL 365 DAY)"); } catch (Throwable $ignored) {}
    $result['cache']=clear_runtime_cache();
    try { $result['avatars'] = avatars_sync($pdo); } catch (Throwable $e) { error_log('avatars_sync: ' . $e->getMessage()); }
    // Пуши — последним шагом: сюда попадает всё, что этот проход создал
    if (function_exists('push_flush')) {
        try { $result['push'] = push_flush($pdo, 200, true); } catch (Throwable $e) { error_log('push_flush: '.$e->getMessage()); }
    }
    try {
        $stmt=$pdo->prepare("INSERT INTO cron_runs (job_key,last_run_at,last_status,details) VALUES ('maintenance',NOW(),'success',?) ON DUPLICATE KEY UPDATE last_run_at=NOW(),last_status='success',details=VALUES(details)");
        $stmt->execute([json_encode($result,JSON_UNESCAPED_UNICODE)]);
    } catch (Throwable $ignored) {}
    return $result;
}
