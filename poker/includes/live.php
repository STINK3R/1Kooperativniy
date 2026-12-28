<?php
declare(strict_types=1);

/**
 * Мгновенное обновление стола.
 *
 * Браузер за столом держит одно соединение с сервисом poker-live
 * (Server-Sent Events, /live?t=<пропуск>). Когда за столом что-то меняется —
 * бросок, запись очков, ход бота, новый игрок, сообщение в чате, — игра
 * шлёт сервису крошечный UDP-пакет «стол N изменился», и все, кто смотрит на
 * этот стол, сразу забирают новое состояние обычным запросом game_state.
 * Самих данных игры через сервис не идёт, только сигнал «пора обновиться»,
 * поэтому потерянный пакет стоит не больше одного медленного опроса.
 *
 * Пакеты копятся за запрос и уходят в самом конце (после фиксации
 * транзакций), по одному на стол и вид события.
 */

function live_udp_target(): string
{
    return trim((string)(app_config()['live']['udp'] ?? ''));
}

function live_enabled(): bool
{
    return live_udp_target() !== '' && strlen((string)(app_config()['sso']['secret'] ?? '')) >= 16;
}

/** Ключ подписи пропусков и пакетов: свой для живых обновлений, из общего SERVER_SECRET. */
function live_key(): string
{
    return hash_hmac('sha256', 'poker-live', (string)(app_config()['sso']['secret'] ?? ''), true);
}

/** Пропуск на один стол для одного игрока на несколько часов. */
function live_token(int $roomId, int $userId, int $ttl = 21600): string
{
    $payload = rtrim(strtr(base64_encode((string)json_encode(['r' => $roomId, 'u' => $userId, 'e' => time() + $ttl])), '+/', '-_'), '=');
    return $payload . '.' . hash_hmac('sha256', $payload, live_key());
}

/**
 * Отметить, что стол изменился: state — само состояние, chat — чат стола,
 * cheer-<реакция>-<место> — реакция зрителя (сама и есть всё сообщение).
 */
function live_publish(int $roomId, string $kind = 'state'): void
{
    static $queue = null;
    if ($roomId <= 0 || !preg_match('/^(state|chat|cheer-[a-z]{2,10}-[0-4])$/', $kind) || !live_enabled()) return;
    if ($queue === null) {
        $queue = [];
        register_shutdown_function(static function () use (&$queue): void {
            live_send($queue);
            $queue = [];
        });
    }
    $queue[$roomId . ':' . $kind] = [$roomId, $kind];
}

/** Отправить накопленное: UDP, без ожидания ответа — запрос игрока не задерживается. */
function live_send(array $items): void
{
    if (!$items) return;
    $target = live_udp_target();
    try {
        $sock = @stream_socket_client('udp://' . $target, $errno, $error, 1.0);
        if (!$sock) return;
        $key = live_key();
        foreach ($items as [$roomId, $kind]) {
            $msg = (int)$roomId . ':' . $kind . ':' . time();
            @fwrite($sock, $msg . ':' . substr(hash_hmac('sha256', 'pub:' . $msg, $key), 0, 32));
        }
        fclose($sock);
    } catch (Throwable $e) {
        error_log('live_send: ' . $e->getMessage());
    }
}
