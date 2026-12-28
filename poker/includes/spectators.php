<?php
declare(strict_types=1);

/**
 * Зрители.
 *
 * Любую идущую партию можно смотреть: обычный стол, бой на карты, турнирный матч,
 * игру с ИИ. Зритель видит то же, что видят оба игрока на столе (кости, строки,
 * счёт), но не видит, какие карты в колодах: они открываются после партии. На ход
 * игры он повлиять не может — пишет в чат стола, болеет за игрока и шлёт реакции.
 *
 * «Кто смотрит» — строка в room_spectators, которую освежает сам опрос стола.
 * Закрыл вкладку — через минуту из счётчика пропал, отдельной команды не нужно.
 */

const SPECTATOR_SEEN_SECONDS = 50;     // зритель «на месте», если стол спрашивали не раньше
const SPECTATOR_TOUCH_SECONDS = 20;    // чаще этого отметку не обновляем
const SPECTATOR_FINISHED_MINUTES = 10; // сколько после конца партии можно открыть итог
const SPECTATOR_CHEERS = ['clap' => '👏', 'fire' => '🔥', 'love' => '❤️', 'wow' => '😱', 'laugh' => '😂', 'luck' => '🍀'];

function spectators_enabled(): bool
{
    return setting('spectators_enabled', '1') === '1';
}

function spectators_chat_enabled(): bool
{
    return setting('spectators_chat_enabled', '1') === '1';
}

/** Можно ли смотреть этот стол вообще (без учёта того, кто смотрит). */
function room_is_watchable(array $room): bool
{
    if (!spectators_enabled()) return false;
    $status = (string)$room['status'];
    if ($status === 'playing') return true;
    // Сбор на турнирный матч: болельщики могут прийти заранее (и перейти за игроками во вторую игру серии)
    if ($status === 'waiting') return !empty($room['tournament_match_id']);
    if (!in_array($status, ['finished', 'cancelled'], true)) return false;
    $ended = strtotime((string)($room['finished_at'] ?? '')) ?: 0;
    return $ended > time() - SPECTATOR_FINISHED_MINUTES * 60;
}

/** Причина, по которой игрок не может смотреть этот стол, или null. */
function spectator_denied(PDO $pdo, array $room, int $userId): ?string
{
    if (!room_is_watchable($room)) return 'Эту партию сейчас нельзя смотреть.';
    $stmt = $pdo->prepare('SELECT gp.user_id, gp.left_at, u.is_bot FROM game_players gp JOIN users u ON u.id=gp.user_id WHERE gp.room_id=?');
    $stmt->execute([(int)$room['id']]);
    foreach ($stmt->fetchAll() as $p) {
        // Тот, кто играл за этим столом и вышел, зрителем не становится
        if ((int)$p['user_id'] === $userId) return 'Вы уже вышли из этой партии.';
        if ((int)$p['is_bot'] === 0 && users_have_block_relation($userId, (int)$p['user_id'])) return 'Эту партию смотреть нельзя: с одним из игроков у вас блокировка.';
    }
    return null;
}

/**
 * Отметить зрителя у стола. Возвращает false, если свободных мест на трибуне нет
 * (того, кто уже сидит, не выгоняем).
 */
function spectator_touch(PDO $pdo, int $roomId, int $userId): bool
{
    $stmt = $pdo->prepare('SELECT TIMESTAMPDIFF(SECOND,last_seen,NOW()) FROM room_spectators WHERE room_id=? AND user_id=?');
    $stmt->execute([$roomId, $userId]);
    $age = $stmt->fetchColumn();
    if ($age !== false && (int)$age < SPECTATOR_TOUCH_SECONDS) return true;
    if (($age === false || (int)$age > SPECTATOR_SEEN_SECONDS) && spectators_count($pdo, $roomId) >= setting_int('spectators_limit', 100, 5, 1000)) return false;
    $pdo->prepare('INSERT INTO room_spectators (room_id,user_id,joined_at,last_seen) VALUES (?,?,NOW(),NOW()) ON DUPLICATE KEY UPDATE last_seen=NOW()')->execute([$roomId, $userId]);
    return true;
}

function spectators_count(PDO $pdo, int $roomId): int
{
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM room_spectators WHERE room_id=? AND last_seen>=NOW()-INTERVAL ' . SPECTATOR_SEEN_SECONDS . ' SECOND');
    $stmt->execute([$roomId]);
    return (int)$stmt->fetchColumn();
}

/** Сколько смотрит и за кого болеют — для всех, кто открыл стол. */
function spectators_state(PDO $pdo, int $roomId, int $userId): array
{
    $stmt = $pdo->prepare('SELECT user_id,supports_user_id FROM room_spectators WHERE room_id=? AND last_seen>=NOW()-INTERVAL ' . SPECTATOR_SEEN_SECONDS . ' SECOND');
    $stmt->execute([$roomId]);
    $count = 0;
    $fans = [];
    $mine = 0;
    foreach ($stmt->fetchAll() as $row) {
        $count++;
        $side = (int)($row['supports_user_id'] ?? 0);
        if ($side) $fans[$side] = ($fans[$side] ?? 0) + 1;
        if ((int)$row['user_id'] === $userId) $mine = $side;
    }
    return ['count' => $count, 'fans' => $fans ?: new stdClass(), 'mine' => $mine];
}

/** Не чаще раза в $ms: условие и отметка времени — одним запросом, параллельные запросы не проскочат. */
function spectator_may_act(PDO $pdo, int $roomId, int $userId, int $ms): bool
{
    $stmt = $pdo->prepare('UPDATE room_spectators SET last_action_at=NOW(3) WHERE room_id=? AND user_id=? AND (last_action_at IS NULL OR last_action_at<=NOW(3)-INTERVAL ? MICROSECOND)');
    $stmt->execute([$roomId, $userId, $ms * 1000]);
    return $stmt->rowCount() > 0;
}

/** Роль в чате стола: player, spectator или null (доступа нет). */
function room_chat_role(PDO $pdo, int $roomId, int $userId): ?string
{
    $stmt = $pdo->prepare('SELECT 1 FROM game_players WHERE room_id=? AND user_id=? AND left_at IS NULL');
    $stmt->execute([$roomId, $userId]);
    if ($stmt->fetchColumn()) return 'player';
    $room = room_by_id($roomId);
    if (!$room || spectator_denied($pdo, $room, $userId) !== null) return null;
    // Читать и писать может тот, кто открыл стол, а не любой, кто знает его номер
    $stmt = $pdo->prepare('SELECT 1 FROM room_spectators WHERE room_id=? AND user_id=? AND last_seen>=NOW()-INTERVAL 5 MINUTE');
    $stmt->execute([$roomId, $userId]);
    return $stmt->fetchColumn() ? 'spectator' : null;
}

/** Идущие партии, на которые можно прийти зрителем. */
function watchable_rooms(PDO $pdo, int $userId, int $limit = 60): array
{
    if (!spectators_enabled()) return [];
    $stmt = $pdo->prepare(
        "SELECT gr.id,gr.name,gr.entry_fee,gr.total_rounds,gr.ruleset,gr.current_round,gr.card_stakes,gr.card_training,gr.tournament_match_id,gr.started_at,
                t.title tournament_title,tm.round_no,t.bracket_size,
                (SELECT COUNT(*) FROM room_spectators s WHERE s.room_id=gr.id AND s.last_seen>=NOW()-INTERVAL " . SPECTATOR_SEEN_SECONDS . " SECOND) viewers
         FROM game_rooms gr
         LEFT JOIN tournament_matches tm ON tm.id=gr.tournament_match_id
         LEFT JOIN tournaments t ON t.id=tm.tournament_id
         WHERE gr.status='playing' AND gr.started_at>=NOW()-INTERVAL 6 HOUR
           AND NOT EXISTS (SELECT 1 FROM game_players me WHERE me.room_id=gr.id AND me.user_id=?)
           AND NOT EXISTS (SELECT 1 FROM game_players bp JOIN user_blocks ub ON (ub.blocker_id=bp.user_id AND ub.blocked_id=?) OR (ub.blocker_id=? AND ub.blocked_id=bp.user_id) WHERE bp.room_id=gr.id)
         ORDER BY (gr.tournament_match_id IS NOT NULL) DESC, viewers DESC, gr.started_at DESC
         LIMIT " . max(1, min(100, $limit))
    );
    $stmt->execute([$userId, $userId, $userId]);
    $rooms = $stmt->fetchAll();
    if (!$rooms) return [];
    $ids = array_map(static fn(array $r): int => (int)$r['id'], $rooms);
    $slots = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $pdo->prepare("SELECT gp.room_id,gp.total_score,u.id,u.username,u.is_bot,u.nickname_color,u.nickname_color_secondary,u.nickname_color_tertiary,u.nickname_effect,u.nickname_style_id FROM game_players gp JOIN users u ON u.id=gp.user_id WHERE gp.room_id IN ($slots) AND gp.left_at IS NULL ORDER BY gp.room_id,gp.seat_no");
    $stmt->execute($ids);
    $players = [];
    foreach ($stmt->fetchAll() as $p) {
        $players[(int)$p['room_id']][] = ['id' => (int)$p['id'], 'name' => (string)$p['username'], 'bot' => (int)$p['is_bot'] === 1, 'score' => (int)$p['total_score'], 'style' => user_nickname_style($p)];
    }
    $out = [];
    foreach ($rooms as $r) {
        $seated = $players[(int)$r['id']] ?? [];
        if (count($seated) < 2) continue;
        $isTournament = !empty($r['tournament_match_id']);
        $out[] = [
            'id' => (int)$r['id'],
            'kind' => $isTournament ? 'tournament' : (array_filter($seated, static fn(array $p): bool => $p['bot']) ? 'ai' : 'people'),
            'title' => $isTournament ? (string)$r['tournament_title'] : '',
            'stage' => $isTournament ? tournament_round_name((int)$r['round_no'], tournament_bracket_rounds((int)$r['bracket_size'])) : '',
            'cards' => (int)$r['card_stakes'] === 1,
            'training' => (int)$r['card_training'] === 1,
            'entry_fee' => (int)$r['entry_fee'],
            'round' => (int)$r['current_round'],
            'rounds' => room_effective_total_rounds($r),
            'viewers' => (int)$r['viewers'],
            'players' => $seated,
        ];
    }
    return $out;
}

/** Давно ушедшие зрители: строки нужны, пока идёт партия и ещё немного после. */
function spectators_cleanup(PDO $pdo): int
{
    return (int)$pdo->exec('DELETE FROM room_spectators WHERE last_seen<NOW()-INTERVAL 1 DAY');
}
