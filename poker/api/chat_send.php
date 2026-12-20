<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
require_post();
$user = require_auth(true);
$data = input_json();
verify_csrf($data['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null));
$channel = ($data['channel'] ?? 'lobby') === 'room' ? 'room' : 'lobby';
$roomId = $channel === 'room' ? (int)($data['room_id'] ?? 0) : null;
$message = trim(preg_replace('/\s+/u', ' ', (string)($data['message'] ?? '')) ?? '');
if ($channel === 'lobby' && setting('lobby_chat_enabled', '1') !== '1') json_response(['ok'=>false,'error'=>'Общий чат сейчас выключен.'],403);
$mute = chat_mute_status($user);
if ($mute['active']) json_response(['ok'=>false,'error'=>'Чат временно отключён до ' . date('d.m.Y H:i', strtotime((string)$mute['until'])) . '.'],403);
if ($message === '' || mb_strlen($message) > 300) json_response(['ok' => false, 'error' => 'Сообщение должно содержать от 1 до 300 символов.'], 422);
if ($channel === 'room') {
    $stmt = db()->prepare('SELECT 1 FROM game_players WHERE room_id = ? AND user_id = ? AND left_at IS NULL');
    $stmt->execute([$roomId, (int)$user['id']]);
    if (!$stmt->fetchColumn()) json_response(['ok' => false, 'error' => 'Нет доступа к чату.'], 403);
}
// The player's row is locked so parallel requests queue up and the 1-per-second limit holds.
$pdo = db();
$pdo->beginTransaction();
$pdo->prepare('SELECT id FROM users WHERE id = ? FOR UPDATE')->execute([(int)$user['id']]);
$stmt = $pdo->prepare('SELECT created_at FROM chat_messages WHERE user_id = ? ORDER BY id DESC LIMIT 1');
$stmt->execute([(int)$user['id']]);
$last = $stmt->fetchColumn();
if ($last && strtotime((string)$last) > time() - 1) { $pdo->rollBack(); json_response(['ok' => false, 'error' => 'Не отправляйте сообщения слишком часто.'], 429); }
$stmt = $pdo->prepare('INSERT INTO chat_messages (user_id, room_id, channel, message) VALUES (?, ?, ?, ?)');
$stmt->execute([(int)$user['id'], $roomId, $channel, $message]);
$pdo->commit();
if ($channel === 'room') live_publish((int)$roomId, 'chat');
json_response(['ok' => true]);
