<?php
declare(strict_types=1);

/**
 * Push-уведомления на телефон через RefSale.
 *
 * Игра сама пушей не шлёт: подписки устройств хранит RefSale (там игрок
 * включает уведомления). Важные события — приз выигран, срок приза скоро
 * истечёт или истёк, призовые паки, «ваш матч готов», отметка в турнире —
 * кладутся в очередь push_outbox вместе с обычным уведомлением в игре.
 * Очередь отправляется бэкенду кооператива (подпись SERVER_SECRET), он
 * находит аккаунт RefSale участника и передаёт push в RefSale.
 *
 * Отправка — сразу после ответа игроку (fastcgi_finish_request), а что не
 * ушло — раз в минуту из cron с повтором. Устаревшее не шлётся: «матч готов»
 * через 8 минут уже бесполезен.
 */

/** Какие уведомления дублировать пушем. */
function push_wanted(string $type, string $eventKey): bool
{
    if ($eventKey === '') return false;
    if (in_array($type, ['tournament_prize', 'tournament_match', 'tournament_checkin'], true)) return true;
    // Призовые и подаренные паки и их сроки. Недельный пак игрок получает,
    // когда сам зашёл в игру, — о нём пуш не нужен.
    return $type === 'hero_pack' && preg_match('/^hero_(bonus|pack_soon|pack_gone):/', $eventKey) === 1;
}

/** Сколько минут пуш ещё имеет смысл. */
function push_ttl_minutes(string $type): int
{
    return match ($type) {
        'tournament_match' => 8,
        'tournament_checkin' => 30,
        default => 720,
    };
}

function push_config(): array
{
    $cfg = app_config();
    return [
        'url' => (string)($cfg['push']['url'] ?? ''),
        'secret' => (string)($cfg['sso']['secret'] ?? ''),
    ];
}

/** Положить пуш в очередь. Вызывается из create_notification для новых уведомлений. */
function push_enqueue(PDO $pdo, int $userId, string $type, string $title, string $body, string $link, string $eventKey): void
{
    if ($userId <= 0 || !push_wanted($type, $eventKey)) return;
    try {
        $stmt = $pdo->prepare('INSERT IGNORE INTO push_outbox (user_id,event_key,title,body,url,expires_at)
            VALUES (?,?,?,?,?,NOW() + INTERVAL ? MINUTE)');
        $stmt->execute([
            $userId,
            mb_substr($eventKey, 0, 120),
            mb_substr($title, 0, 120),
            mb_substr($body, 0, 240),
            mb_substr($link !== '' ? app_url($link) : app_url('/'), 0, 255),
            push_ttl_minutes($type),
        ]);
        if ($stmt->rowCount() === 1) push_flush_after_response();
    } catch (Throwable $e) {
        error_log('push_enqueue: ' . $e->getMessage());
    }
}

/**
 * Отправить очередь сразу после того, как игрок получил ответ: так «ваш матч
 * готов» приходит за секунды, а запрос игрока не ждёт сеть.
 */
function push_flush_after_response(): void
{
    static $registered = false;
    if ($registered || PHP_SAPI === 'cli') return; // cron отправляет сам в конце прохода
    $registered = true;
    register_shutdown_function(static function (): void {
        try {
            $pdo = db();
            // Запрос упал посреди транзакции: незафиксированное не шлём, остальное заберёт cron
            if ($pdo->inTransaction()) return;
            if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
            if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
            push_flush($pdo, 20);
        } catch (Throwable $e) {
            error_log('push flush: ' . $e->getMessage());
        }
    });
}

/**
 * Отправить, что накопилось. Строки сначала «забираются» токеном, чтобы два
 * процесса не отправили один пуш дважды.
 */
function push_flush(PDO $pdo, int $limit = 100, bool $cleanup = false): array
{
    $result = ['sent' => 0, 'skipped' => 0, 'failed' => 0, 'cleaned' => 0];
    if ($cleanup) {
        $result['cleaned'] = (int)$pdo->exec('DELETE FROM push_outbox WHERE (sent_at IS NOT NULL AND sent_at < NOW() - INTERVAL 7 DAY)
            OR (sent_at IS NULL AND expires_at < NOW() - INTERVAL 1 DAY)');
    }
    $cfg = push_config();
    if ($cfg['url'] === '' || strlen($cfg['secret']) < 16) return $result;

    $token = bin2hex(random_bytes(8));
    $limit = max(1, min(200, $limit));
    $claim = $pdo->prepare("UPDATE push_outbox SET lock_token=?, locked_until=NOW() + INTERVAL 30 SECOND
        WHERE sent_at IS NULL AND expires_at > NOW() AND next_try_at <= NOW() AND (locked_until IS NULL OR locked_until < NOW())
        ORDER BY id LIMIT $limit");
    $claim->execute([$token]);
    if ($claim->rowCount() === 0) return $result;

    $stmt = $pdo->prepare('SELECT o.id,o.event_key,o.title,o.body,o.url,o.expires_at,u.coop_user_id
        FROM push_outbox o JOIN users u ON u.id=o.user_id WHERE o.lock_token=? ORDER BY o.id');
    $stmt->execute([$token]);
    $messages = [];
    $sendIds = [];
    $skipIds = [];
    foreach ($stmt->fetchAll() as $r) {
        $coopId = (int)($r['coop_user_id'] ?? 0);
        if ($coopId <= 0) { $skipIds[] = (int)$r['id']; continue; } // аккаунт только игры — слать некуда
        $sendIds[] = (int)$r['id'];
        $messages[] = [
            'coop_user_id' => $coopId,
            'key' => 'poker:' . (string)$r['event_key'],
            'title' => (string)$r['title'],
            'body' => (string)$r['body'],
            'url' => (string)$r['url'],
            'ttl' => max(60, strtotime((string)$r['expires_at']) - time()),
        ];
    }
    $done = $pdo->prepare('UPDATE push_outbox SET sent_at=NOW(),lock_token=NULL,locked_until=NULL WHERE lock_token=? AND id=?');
    foreach ($skipIds as $id) { $done->execute([$token, $id]); $result['skipped']++; }
    if (!$messages) return $result;

    $ok = push_post($cfg['url'], json_encode(['messages' => $messages], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $cfg['secret']);
    if ($ok) {
        foreach ($sendIds as $id) $done->execute([$token, $id]);
        $result['sent'] = count($sendIds);
    } else {
        // Повтор через 1, 2, 4… минуты, не реже раза в полчаса, пока пуш не устарел
        $pdo->prepare('UPDATE push_outbox SET attempts=attempts+1, next_try_at=NOW() + INTERVAL LEAST(30, POW(2, attempts)) MINUTE,
            lock_token=NULL, locked_until=NULL WHERE lock_token=?')->execute([$token]);
        $result['failed'] = count($sendIds);
    }
    return $result;
}

/** POST в кооператив с подписью «назначение:время.тело». Нет ответа — статус 0. */
function coop_request(string $url, string $purpose, string $body, string $secret, float $timeout): array
{
    $ts = (string)time();
    $sig = hash_hmac('sha256', $purpose . ':' . $ts . '.' . $body, $secret);
    $ctx = stream_context_create(['http' => [
        'method' => 'POST',
        'header' => "Content-Type: application/json\r\nX-Poker-Timestamp: $ts\r\nX-Poker-Signature: $sig\r\n",
        'content' => $body,
        'timeout' => $timeout,
        'ignore_errors' => true,
    ]]);
    $response = @file_get_contents($url, false, $ctx);
    $headers = function_exists('http_get_last_response_headers') ? (http_get_last_response_headers() ?? []) : ($http_response_header ?? []);
    $status = preg_match('#^HTTP/\S+\s+(\d{3})#', (string)($headers[0] ?? ''), $m) ? (int)$m[1] : 0;
    if ($status < 200 || $status >= 300) error_log($purpose . ': ' . ($status ?: 'no answer') . ' ' . mb_substr((string)$response, 0, 200));
    return ['status' => $status, 'body' => (string)$response];
}

function push_post(string $url, string $body, string $secret): bool
{
    // 10 секунд — дольше, чем кооператив ждёт RefSale (4 с): иначе пачку отправили бы дважды
    $status = coop_request($url, 'poker-push', $body, $secret, 10)['status'];
    return $status >= 200 && $status < 300;
}

/**
 * Плашка «Включить уведомления». Скрыта, пока скрипт (app.js) не убедится,
 * что браузер умеет push, а это устройство ещё не подписано. Подписка —
 * общая с RefSale: тот же сайт, тот же service worker.
 */
function push_optin_html(string $title, string $text): string
{
    return '<div class="push-optin" data-push-optin hidden>'
        . '<span class="push-optin-icon">' . game_icon('bell') . '</span>'
        . '<span class="push-optin-text"><b>' . e($title) . '</b><small data-push-optin-text>' . e($text) . '</small></span>'
        . '<button type="button" class="cl-btn is-sm is-primary" data-push-optin-on>Включить</button>'
        . '<button type="button" class="push-optin-close" data-push-optin-close aria-label="Скрыть">&times;</button>'
        . '</div>';
}
