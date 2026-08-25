<?php
declare(strict_types=1);
require __DIR__ . '/../includes/bootstrap.php';
$user = require_auth(true);
try { run_bot_lobby_cycle(db()); } catch (Throwable $ignored) {}

$stmt = db()->query(
    "SELECT gr.id, gr.name, gr.max_players, gr.entry_fee, gr.total_rounds,gr.ruleset,gr.status, gr.creator_id, gr.created_at,
            u.username AS creator_name, u.is_bot AS creator_is_bot, u.nickname_color AS creator_color, u.nickname_color_secondary AS creator_color_secondary, u.nickname_color_tertiary AS creator_color_tertiary, u.nickname_effect AS creator_effect, u.nickname_style_id AS creator_style_id, COUNT(gp.id) AS player_count
     FROM game_rooms gr
     JOIN users u ON u.id = gr.creator_id
     LEFT JOIN game_players gp ON gp.room_id = gr.id AND gp.left_at IS NULL
     WHERE gr.status = 'waiting'
     GROUP BY gr.id
     ORDER BY gr.created_at DESC
     LIMIT 100"
);
$rooms = $stmt->fetchAll();
$online = (int)db()->query("SELECT COUNT(*) FROM users WHERE last_seen >= DATE_SUB(NOW(), INTERVAL 5 MINUTE) AND is_banned = 0")->fetchColumn();
$active = user_room((int)$user['id']);

json_response([
    'ok' => true,
    'rooms' => array_map(static fn(array $r): array => [
        'id' => (int)$r['id'],
        'name' => $r['name'],
        'max_players' => (int)$r['max_players'],
        'entry_fee' => (int)$r['entry_fee'],
        'total_rounds'=>room_effective_total_rounds($r),'ruleset'=>(string)($r['ruleset']??'legacy'),
        'creator_id' => (int)$r['creator_id'],
        'creator_name' => $r['creator_name'],
        'creator_is_bot' => (int)($r['creator_is_bot'] ?? 0) === 1,
        'creator_color' => safe_nickname_color($r['creator_color'] ?? '#F7F4EA'),
        'creator_style' => user_nickname_style([
            'nickname_color' => $r['creator_color'] ?? '#F7F4EA',
            'nickname_color_secondary' => $r['creator_color_secondary'] ?? null,
            'nickname_color_tertiary' => $r['creator_color_tertiary'] ?? null,
            'nickname_effect' => $r['creator_effect'] ?? 'solid',
            'nickname_style_id' => $r['creator_style_id'] ?? 0,
        ]),
        'player_count' => (int)$r['player_count'],
    ], $rooms),
    'online' => $online,
    'active_room_id' => $active ? (int)$active['id'] : null,
]);
