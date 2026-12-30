<?php
declare(strict_types=1);

function app_config(): array
{
    static $config = null;
    if (is_array($config)) {
        return $config;
    }

    $path = __DIR__ . '/config.php';
    if (!is_file($path)) {
        $config = require __DIR__ . '/config.example.php';
        return $config;
    }

    $loaded = require $path;
    if (!is_array($loaded)) {
        throw new RuntimeException('Некорректный файл конфигурации.');
    }

    $config = $loaded;
    return $config;
}


function app_version(): string
{
    static $version = null;
    if ($version !== null) return $version;
    $path = dirname(__DIR__) . '/VERSION';
    $value = is_file($path) ? trim((string)file_get_contents($path)) : '1.5.0';
    return $version = ($value !== '' ? $value : '1.5.0');
}

function asset_version(): string
{
    return preg_replace('/[^0-9A-Za-z._-]/','',app_version()) ?: '1.5.0';
}

/** Папка в хранилище игры для загрузок из админки. Не пишется — объясняем, что делать. */
function storage_dir(string $name): string
{
    $dir = dirname(__DIR__) . '/storage/' . $name;
    if ((!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) || !is_writable($dir)) {
        throw new RuntimeException('Сервер не разрешает игре сохранять файлы. Перезапустите её на сервере: docker compose up -d --build poker');
    }
    return $dir;
}

/** Можно ли загружать картинки: проверка для сводки админки. */
function storage_ready(): bool
{
    foreach (['cards', 'perks', 'prizes', 'gifs'] as $name) {
        try { storage_dir($name); } catch (RuntimeException) { return false; }
    }
    return true;
}

/**
 * Адрес файла из assets. Версия у каждого файла своя — время его изменения: после обновления
 * игры браузер качает заново только то, что изменилось, а во время самого обновления старый файл
 * не запоминается под новым адресом.
 */
function asset_url(string $path): string
{
    $time = @filemtime(dirname(__DIR__) . $path);
    return app_url($path) . '?v=' . ($time ? base_convert((string)$time, 10, 36) : asset_version());
}

function app_url(string $path = ''): string
{
    $base = rtrim((string)(app_config()['app']['base_url'] ?? ''), '/');
    $path = '/' . ltrim($path, '/');
    return $base === '' ? $path : $base . $path;
}

function e($value): string
{
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function redirect(string $path): void
{
    // admin_url() и app_url() уже добавляют базовый путь (/poker): второй раз его не добавляем.
    $base = rtrim((string)(app_config()['app']['base_url'] ?? ''), '/');
    $prefixed = $base !== '' && ($path === $base || str_starts_with($path, $base . '/') || str_starts_with($path, $base . '?'));
    $location = preg_match('~^https?://~i', $path) || $prefixed ? $path : app_url($path);
    header('Location: ' . $location);
    exit;
}

/**
 * Text that is safe to show a player for a caught exception. Game rules throw
 * RuntimeException with a message written for players; anything else (a PDO
 * error with SQL in it, a TypeError…) is logged and replaced by a neutral text.
 */
function public_error_message(Throwable $e): string
{
    if (($e instanceof RuntimeException || $e instanceof InvalidArgumentException) && !($e instanceof PDOException)) {
        return $e->getMessage();
    }
    error_log('[poker] ' . get_class($e) . ': ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    return 'Что-то пошло не так. Попробуйте ещё раз.';
}

/** A link an admin may put on the announcement: a site path ("/x", not "//x") or an https:// URL. */
function safe_link_url(string $url): string
{
    $url = trim($url);
    if ($url === '') return '';
    if ($url[0] === '/' && !str_starts_with($url, '//') && !str_contains($url, '\\')) return $url;
    if (preg_match('~^https://[^\s/]+~i', $url) === 1 && filter_var($url, FILTER_VALIDATE_URL)) return $url;
    return '';
}

function json_response(array $payload, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}

function input_json(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return $_POST;
    }

    try {
        $decoded = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
        return is_array($decoded) ? $decoded : [];
    } catch (JsonException $exception) {
        return $_POST;
    }
}

function flash(string $type, string $message): void
{
    $_SESSION['_flash'][] = ['type' => $type, 'message' => $message];
}

function pull_flashes(): array
{
    $items = $_SESSION['_flash'] ?? [];
    unset($_SESSION['_flash']);
    return is_array($items) ? $items : [];
}

/** Settings read on every request: fetched together by the first setting() call. */
const SETTINGS_EVERY_REQUEST = ['season_enabled', 'force_https', 'session_idle_minutes', 'session_rotate_minutes', 'maintenance_mode'];

function setting(string $key, $default = null)
{
    static $cache = [];
    static $absent = [];
    static $preloaded = false;
    if (!$preloaded) {
        // One query instead of one per setting on every request
        $preloaded = true;
        try {
            $marks = implode(',', array_fill(0, count(SETTINGS_EVERY_REQUEST), '?'));
            $stmt = db()->prepare("SELECT setting_key, setting_value FROM settings WHERE setting_key IN ($marks)");
            $stmt->execute(SETTINGS_EVERY_REQUEST);
            $cache = $stmt->fetchAll(PDO::FETCH_KEY_PAIR) + $cache;
            foreach (SETTINGS_EVERY_REQUEST as $hot) {
                if (!array_key_exists($hot, $cache)) $absent[$hot] = true;
            }
        } catch (Throwable $exception) {
            // fall back to one query per key below
        }
    }
    if (array_key_exists($key, $cache)) {
        return $cache[$key];
    }
    if (isset($absent[$key])) {
        return $default;
    }

    try {
        $stmt = db()->prepare('SELECT setting_value FROM settings WHERE setting_key = ? LIMIT 1');
        $stmt->execute([$key]);
        $row = $stmt->fetch();
        if (!$row) {
            return $cache[$key] = $default;
        }
        return $cache[$key] = $row['setting_value'];
    } catch (Throwable $exception) {
        return $default;
    }
}

function update_last_seen(int $userId): void
{
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;
    $stmt = db()->prepare('UPDATE users SET last_seen = NOW() WHERE id = ?');
    $stmt->execute([$userId]);
}

function user_public(array $user): array
{
    return [
        'id' => (int)$user['id'],
        'username' => $user['username'],
        'level' => (int)$user['level'],
        'xp' => (int)$user['xp'],
        'coins' => (int)$user['coins'],
        'dice_currency' => (int)$user['dice_currency'],
        'wins' => (int)$user['wins'],
        'losses' => (int)$user['losses'],
        'rating' => (int)$user['rating'],
        'avatar' => avatar_of($user),
        'nickname_color' => safe_nickname_color($user['nickname_color'] ?? '#F7F4EA'),
        'nickname_style' => user_nickname_style($user),
    ];
}

function xp_for_next_level(int $level): int
{
    return max(100, $level * 120);
}

function award_xp(PDO $pdo, int $userId, int $xp): void
{
    $stmt = $pdo->prepare('SELECT level, xp FROM users WHERE id = ? FOR UPDATE');
    $stmt->execute([$userId]);
    $user = $stmt->fetch();
    if (!$user) {
        return;
    }

    $level = (int)$user['level'];
    $currentXp = (int)$user['xp'] + $xp;
    while ($currentXp >= xp_for_next_level($level)) {
        $currentXp -= xp_for_next_level($level);
        $level++;
    }

    $update = $pdo->prepare('UPDATE users SET level = ?, xp = ? WHERE id = ?');
    $update->execute([$level, $currentXp, $userId]);
}

function require_post(): void
{
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        json_response(['ok' => false, 'error' => 'Метод не поддерживается.'], 405);
    }
}

function safe_nickname_color($color): string
{
    $value = strtoupper(trim((string)$color));
    return preg_match('/^#[0-9A-F]{6}$/', $value) ? $value : '#F7F4EA';
}

function safe_nickname_effect($effect): string
{
    $value = strtolower(trim((string)$effect));
    $allowed = [
        'solid', 'gold', 'gradient', 'neon', 'aurora', 'fire', 'ice', 'galaxy',
        'toxic', 'hologram', 'rainbow', 'royal', 'plasma', 'shadow', 'void',
        'cyber', 'crystal', 'blood', 'electric', 'celestial', 'prism', 'magma',
        'frostfire', 'emerald', 'collector'
    ];
    return in_array($value, $allowed, true) ? $value : 'solid';
}

function user_nickname_style(array $source): array
{
    return [
        'primary' => safe_nickname_color($source['nickname_color'] ?? '#F7F4EA'),
        'secondary' => safe_nickname_color($source['nickname_color_secondary'] ?? ($source['nickname_color'] ?? '#F7F4EA')),
        'tertiary' => safe_nickname_color($source['nickname_color_tertiary'] ?? ($source['nickname_color'] ?? '#F7F4EA')),
        'effect' => safe_nickname_effect($source['nickname_effect'] ?? 'solid'),
        'style_id' => isset($source['nickname_style_id']) ? (int)$source['nickname_style_id'] : 0,
    ];
}

function catalog_nickname_style(array $source): array
{
    return [
        'primary' => safe_nickname_color($source['hex_color'] ?? '#F7F4EA'),
        'secondary' => safe_nickname_color($source['secondary_color'] ?? ($source['hex_color'] ?? '#F7F4EA')),
        'tertiary' => safe_nickname_color($source['tertiary_color'] ?? ($source['hex_color'] ?? '#F7F4EA')),
        'effect' => safe_nickname_effect($source['effect'] ?? 'solid'),
        'style_id' => isset($source['id']) ? (int)$source['id'] : 0,
    ];
}

function nickname_style_class(array $style, string $extraClass = ''): string
{
    $classes = ['nickname-fx', 'nickname-fx-' . safe_nickname_effect($style['effect'] ?? 'solid')];
    if ($extraClass !== '') {
        foreach (preg_split('/\s+/', trim($extraClass)) ?: [] as $class) {
            if (preg_match('/^[a-zA-Z0-9_-]+$/', $class)) $classes[] = $class;
        }
    }
    return implode(' ', array_unique($classes));
}

function nickname_style_vars(array $style): string
{
    return '--nick-a:' . safe_nickname_color($style['primary'] ?? '#F7F4EA') . ';' .
        '--nick-b:' . safe_nickname_color($style['secondary'] ?? ($style['primary'] ?? '#F7F4EA')) . ';' .
        '--nick-c:' . safe_nickname_color($style['tertiary'] ?? ($style['primary'] ?? '#F7F4EA')) . ';';
}

/** Сколько ждать, одним коротким словом: «3 дня», «5 ч», «40 мин». */
function human_wait(int $seconds): string
{
    if ($seconds >= 86400) { $days = (int)ceil($seconds / 86400); return $days . ' ' . tournament_days_word($days); }
    if ($seconds >= 3600) return (int)ceil($seconds / 3600) . ' ч';
    return max(1, (int)ceil($seconds / 60)) . ' мин';
}

function nickname_html(string $username, array $source, string $extraClass = ''): string
{
    $style = user_nickname_style($source);
    return '<span class="' . e(nickname_style_class($style, $extraClass)) . '" style="' . e(nickname_style_vars($style)) . '">' . e($username) . '</span>';
}


function safe_dice_material($material): string
{
    $value = strtolower(trim((string)$material));
    $allowed = ['classic','emerald','gold','obsidian','ruby','amethyst','sapphire','frost','magma','galaxy'];
    return in_array($value, $allowed, true) ? $value : 'classic';
}

function catalog_dice_skin(array $source): array
{
    return [
        'id' => isset($source['id']) ? (int)$source['id'] : (int)($source['active_dice_skin_id'] ?? 0),
        'slug' => (string)($source['slug'] ?? $source['dice_skin_slug'] ?? 'classic-ivory'),
        'name' => (string)($source['name'] ?? $source['dice_skin_name'] ?? 'Классическая слоновая кость'),
        'face' => safe_nickname_color($source['face_color'] ?? $source['dice_face_color'] ?? '#F3E9D4'),
        'pip' => safe_nickname_color($source['pip_color'] ?? $source['dice_pip_color'] ?? '#17130E'),
        'edge' => safe_nickname_color($source['edge_color'] ?? $source['dice_edge_color'] ?? '#C8A566'),
        'glow' => safe_nickname_color($source['glow_color'] ?? $source['dice_glow_color'] ?? '#DDBA68'),
        'material' => safe_dice_material($source['material'] ?? $source['dice_material'] ?? 'classic'),
    ];
}

function dice_skin_vars(array $skin): string
{
    return '--die-face:' . safe_nickname_color($skin['face'] ?? '#F3E9D4') . ';' .
        '--die-pip:' . safe_nickname_color($skin['pip'] ?? '#17130E') . ';' .
        '--die-edge:' . safe_nickname_color($skin['edge'] ?? '#C8A566') . ';' .
        '--die-glow:' . safe_nickname_color($skin['glow'] ?? '#DDBA68') . ';';
}

function active_dice_skin_for_user(int $userId): array
{
    try {
        $stmt = db()->prepare(
            "SELECT ds.* FROM users u
             LEFT JOIN dice_skins ds ON ds.id=u.active_dice_skin_id
             WHERE u.id=? LIMIT 1"
        );
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
        if ($row && !empty($row['id'])) return catalog_dice_skin($row);
    } catch (Throwable $ignored) {}
    return catalog_dice_skin([]);
}

function grant_default_cosmetics(PDO $pdo, int $userId): void
{
    if ($userId < 1) return;
    try {
        $stmt = $pdo->prepare("INSERT IGNORE INTO user_dice_skins (user_id,skin_id) SELECT ?,id FROM dice_skins WHERE slug='classic-ivory' LIMIT 1");
        $stmt->execute([$userId]);
        $stmt = $pdo->prepare("UPDATE users u JOIN dice_skins ds ON ds.slug='classic-ivory' SET u.active_dice_skin_id=COALESCE(u.active_dice_skin_id,ds.id) WHERE u.id=?");
        $stmt->execute([$userId]);
        $freeStyle = $pdo->query("SELECT id,hex_color,secondary_color,tertiary_color,effect FROM nickname_colors WHERE price_dice=0 ORDER BY sort_order,id LIMIT 1")->fetch();
        if ($freeStyle) {
            $stmt = $pdo->prepare('INSERT IGNORE INTO user_nickname_colors (user_id,color_id) VALUES (?,?)');
            $stmt->execute([$userId,(int)$freeStyle['id']]);
            $stmt = $pdo->prepare('UPDATE users SET nickname_color=IF(nickname_style_id IS NULL,?,nickname_color),nickname_color_secondary=IF(nickname_style_id IS NULL,?,nickname_color_secondary),nickname_color_tertiary=IF(nickname_style_id IS NULL,?,nickname_color_tertiary),nickname_effect=IF(nickname_style_id IS NULL,?,nickname_effect),nickname_style_id=COALESCE(nickname_style_id,?) WHERE id=?');
            $stmt->execute([(string)$freeStyle['hex_color'],(string)$freeStyle['secondary_color'],(string)$freeStyle['tertiary_color'],(string)$freeStyle['effect'],(int)$freeStyle['id'],$userId]);
        }
    } catch (Throwable $ignored) {}
}

function dice_skin_preview_html(array $skin, string $extraClass = ''): string
{
    $class = 'dice-skin-preview material-' . safe_dice_material($skin['material'] ?? 'classic');
    if ($extraClass !== '' && preg_match('/^[a-zA-Z0-9_\- ]+$/', $extraClass)) $class .= ' ' . trim($extraClass);
    return '<span class="' . e($class) . '" style="' . e(dice_skin_vars($skin)) . '"><i></i><i></i><i></i><i></i><i></i></span>';
}

function profile_match_summary(int $userId): array
{
    $summary = ['total'=>0,'wins'=>0,'losses'=>0,'win_rate'=>0.0,'favorite_rounds'=>12,'won_pots'=>0,'wins_6'=>0,'wins_12'=>0,'wins_17'=>0];
    try {
        $stmt = db()->prepare(
            "SELECT COUNT(*) total,
                    SUM(CASE WHEN gr.winner_id=? THEN 1 ELSE 0 END) wins,
                    SUM(CASE WHEN gr.winner_id IS NOT NULL AND gr.winner_id<>? THEN 1 ELSE 0 END) losses,
                    SUM(CASE WHEN gr.winner_id=? THEN gr.entry_fee*(SELECT COUNT(*) FROM game_players x WHERE x.room_id=gr.id AND x.left_at IS NULL) ELSE 0 END) won_pots,
                    SUM(CASE WHEN gr.winner_id=? AND gr.total_rounds=6 THEN 1 ELSE 0 END) wins_6,
                    SUM(CASE WHEN gr.winner_id=? AND gr.total_rounds=12 THEN 1 ELSE 0 END) wins_12,
                    SUM(CASE WHEN gr.winner_id=? AND gr.total_rounds=17 THEN 1 ELSE 0 END) wins_17
             FROM game_players gp JOIN game_rooms gr ON gr.id=gp.room_id
             WHERE gp.user_id=? AND gr.status='finished'"
        );
        $stmt->execute([$userId,$userId,$userId,$userId,$userId,$userId,$userId]);
        $row = $stmt->fetch() ?: [];
        $summary['total'] = (int)($row['total'] ?? 0);
        $summary['wins'] = (int)($row['wins'] ?? 0);
        $summary['losses'] = (int)($row['losses'] ?? 0);
        $summary['won_pots'] = (int)($row['won_pots'] ?? 0);
        $summary['wins_6'] = (int)($row['wins_6'] ?? 0);
        $summary['wins_12'] = (int)($row['wins_12'] ?? 0);
        $summary['wins_17'] = (int)($row['wins_17'] ?? 0);
        $summary['win_rate'] = $summary['total'] > 0 ? round(($summary['wins'] / $summary['total']) * 100, 1) : 0.0;
        $favorite = db()->prepare("SELECT gr.total_rounds,COUNT(*) c FROM game_players gp JOIN game_rooms gr ON gr.id=gp.room_id WHERE gp.user_id=? AND gr.status='finished' GROUP BY gr.total_rounds ORDER BY c DESC,gr.total_rounds DESC LIMIT 1");
        $favorite->execute([$userId]);
        $summary['favorite_rounds'] = (int)($favorite->fetchColumn() ?: 12);
    } catch (Throwable $ignored) {}
    return $summary;
}

function profile_recent_matches(int $userId, int $limit = 6): array
{
    try {
        $limit = max(1,min(12,$limit));
        $stmt = db()->prepare(
            "SELECT gr.id,gr.name,gr.total_rounds,gr.entry_fee,gr.finished_at,gr.finish_reason,gr.winner_id,gp.total_score,
                    GROUP_CONCAT(CASE WHEN gp2.user_id<>? THEN u2.username END ORDER BY gp2.seat_no SEPARATOR ', ') opponents
             FROM game_players gp
             JOIN game_rooms gr ON gr.id=gp.room_id
             JOIN game_players gp2 ON gp2.room_id=gr.id
             JOIN users u2 ON u2.id=gp2.user_id
             WHERE gp.user_id=? AND gr.status='finished'
             GROUP BY gr.id,gr.name,gr.total_rounds,gr.entry_fee,gr.finished_at,gr.finish_reason,gr.winner_id,gp.total_score
             ORDER BY gr.finished_at DESC,gr.id DESC LIMIT " . $limit
        );
        $stmt->execute([$userId,$userId]);
        return $stmt->fetchAll();
    } catch (Throwable $ignored) { return []; }
}

function profile_achievements(array $user, array $summary, int $friendsCount, int $collectionCount, int $sentGifts): array
{
    $items = [
        ['key'=>'first-win','icon'=>'trophy','title'=>'Первая победа','description'=>'Одержать первую победу','value'=>(int)$summary['wins'],'target'=>1],
        ['key'=>'table-king','icon'=>'crown','title'=>'Король стола','description'=>'Выиграть 100 партий','value'=>(int)$summary['wins'],'target'=>100],
        ['key'=>'veteran','icon'=>'rating','title'=>'Ветеран клуба','description'=>'Завершить 100 партий','value'=>(int)$summary['total'],'target'=>100],
        ['key'=>'strategist','icon'=>'missions','title'=>'Стратег','description'=>'Победить 50 раз в полной игре (12 раундов)','value'=>(int)$summary['wins_12'],'target'=>50],
        ['key'=>'sprinter','icon'=>'dice','title'=>'Быстрый бросок','description'=>'Победить 50 раз в формате 6 раундов','value'=>(int)$summary['wins_6'],'target'=>50],
        ['key'=>'collector','icon'=>'inventory','title'=>'Коллекционер','description'=>'Собрать 10 косметических предметов','value'=>$collectionCount,'target'=>10],
        ['key'=>'social','icon'=>'friends','title'=>'Свой человек','description'=>'Добавить 10 друзей','value'=>$friendsCount,'target'=>10],
        ['key'=>'generous','icon'=>'gift','title'=>'Щедрый игрок','description'=>'Отправить 25 подарков','value'=>$sentGifts,'target'=>25],
    ];
    foreach ($items as &$item) {
        $item['complete'] = $item['value'] >= $item['target'];
        $item['percent'] = min(100,(int)round(($item['value']/max(1,$item['target']))*100));
    }
    unset($item);
    return $items;
}

function setting_int(string $key, int $default, int $min = 0, int $max = 1000000): int
{
    $value = (int)setting($key, (string)$default);
    return max($min, min($max, $value));
}

/**
 * Цвет аватара по нику: один и тот же игрок везде одного цвета.
 * Оттенки подобраны вручную, чтобы на тёмном фоне все читались одинаково.
 */
function avatar_style(string $username): string
{
    static $hues = [152, 172, 196, 214, 250, 276, 318, 342, 14, 32, 48, 96];
    $key = mb_strtolower(trim($username));
    return '--hue:' . $hues[crc32($key) % count($hues)];
}

/** Тон значка в строке списка: по смыслу значка, а не по месту на странице. */
function icon_tone(string $icon): string
{
    $tones = [
        'dice' => '#34d399', 'table' => '#34d399', 'play' => '#34d399',
        'trophy' => '#f5b841', 'crown' => '#f5b841', 'coins' => '#f5b841',
        'chat' => '#38bdf8', 'friends' => '#38bdf8', 'profile' => '#38bdf8',
        'gift' => '#f472b6', 'heart' => '#f472b6',
        'rating' => '#60a5fa', 'league' => '#60a5fa', 'seasons' => '#2dd4bf',
        'missions' => '#22d3ee', 'target' => '#22d3ee',
        'inventory' => '#c084fc', 'collection' => '#c084fc', 'shop' => '#c084fc', 'cards' => '#c084fc',
    ];
    return $tones[$icon] ?? '#2dd4bf';
}

function game_icon(string $name, string $class = ''): string
{
    $safeName = preg_replace('/[^a-z0-9_-]/i', '', $name) ?: 'dice';
    $classes = 'game-icon' . ($class !== '' ? ' ' . preg_replace('/[^a-z0-9_\- ]/i', '', $class) : '');
    return '<svg class="' . e($classes) . '" aria-hidden="true"><use href="' . e(app_url('/assets/icons.svg#icon-' . $safeName)) . '"></use></svg>';
}

function friend_request_count(int $userId): int
{
    try {
        $stmt = db()->prepare("SELECT COUNT(*) FROM friendships WHERE addressee_id = ? AND status = 'pending'");
        $stmt->execute([$userId]);
        return (int)$stmt->fetchColumn();
    } catch (Throwable $ignored) {
        return 0;
    }
}

function admin_route_slug(): string
{
    $slug = strtolower(trim((string)setting('admin_route_slug', '')));
    if (!preg_match('/^[a-z0-9][a-z0-9-]{7,63}$/', $slug)) {
        return 'command-center';
    }
    return $slug;
}

/** Админка игры — отдельная страница в админке RefSale (её отдаёт nginx, не PHP). */
function admin_panel_url(): string
{
    return app_url('/admin');
}

function admin_url(string $section = 'dashboard'): string
{
    $url = '/control/' . rawurlencode(admin_route_slug()) . '/';
    if ($section !== '') $url .= '?section=' . rawurlencode($section);
    return app_url($url);
}

function require_admin_route(): void
{
    $expected = parse_url(admin_url(''), PHP_URL_PATH) ?: '';
    $actual = parse_url((string)($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH) ?: '';
    if (rtrim($actual, '/') !== rtrim($expected, '/') || (function_exists('admin_ip_allowed') && !admin_ip_allowed())) {
        http_response_code(404);
        exit('Страница не найдена.');
    }
}

function default_league_definitions(): array
{
    return [
        ['league_key'=>'bronze','name'=>'Бронзовая лига','short_name'=>'Бронза','min_rating'=>0,'icon'=>'III','css_class'=>'bronze','reward_coins'=>0,'reward_dice'=>0,'reward_xp'=>0,'sort_order'=>10,'is_active'=>1],
        ['league_key'=>'silver','name'=>'Серебряная лига','short_name'=>'Серебро','min_rating'=>300,'icon'=>'II','css_class'=>'silver','reward_coins'=>2500,'reward_dice'=>10,'reward_xp'=>120,'sort_order'=>20,'is_active'=>1],
        ['league_key'=>'gold','name'=>'Золотая лига','short_name'=>'Золото','min_rating'=>700,'icon'=>'I','css_class'=>'gold','reward_coins'=>6500,'reward_dice'=>25,'reward_xp'=>240,'sort_order'=>30,'is_active'=>1],
        ['league_key'=>'elite','name'=>'Элитная лига','short_name'=>'Элита','min_rating'=>1200,'icon'=>'◆','css_class'=>'elite','reward_coins'=>15000,'reward_dice'=>60,'reward_xp'=>500,'sort_order'=>40,'is_active'=>1],
        ['league_key'=>'legend','name'=>'Легендарная лига','short_name'=>'Легенда','min_rating'=>2000,'icon'=>'trophy','css_class'=>'legend','reward_coins'=>35000,'reward_dice'=>150,'reward_xp'=>1000,'sort_order'=>50,'is_active'=>1],
    ];
}

function league_definitions(?PDO $pdo = null, bool $refresh = false): array
{
    static $cache = null;
    if ($refresh) $cache = null;
    if (is_array($cache)) return $cache;
    try {
        $pdo = $pdo ?: db();
        $rows = $pdo->query("SELECT * FROM league_definitions WHERE is_active = 1 ORDER BY min_rating ASC, sort_order ASC, id ASC")->fetchAll();
        if ($rows) return $cache = $rows;
    } catch (Throwable $ignored) {}
    return $cache = default_league_definitions();
}

function league_info(int $rating): array
{
    $rating = max(0, $rating);
    $leagues = league_definitions();
    foreach ($leagues as $index => $row) {
        $next = $leagues[$index + 1] ?? null;
        $min = (int)($row['min_rating'] ?? 0);
        $max = $next ? max($min, (int)$next['min_rating'] - 1) : null;
        if ($max === null || $rating <= $max) {
            $span = $max === null ? 1 : max(1, $max - $min + 1);
            $progress = $max === null ? 100 : min(100, (int)floor((($rating - $min) / $span) * 100));
            return [
                'key'=>(string)($row['league_key'] ?? 'bronze'),
                'name'=>(string)$row['name'],
                'short'=>(string)($row['short_name'] ?? $row['name']),
                'min'=>$min,
                'max'=>$max,
                'icon'=>(string)($row['icon'] ?? 'III'),
                'class'=>(string)($row['css_class'] ?? 'bronze'),
                'reward_coins'=>(int)($row['reward_coins'] ?? 0),
                'reward_dice'=>(int)($row['reward_dice'] ?? 0),
                'reward_xp'=>(int)($row['reward_xp'] ?? 0),
                'next'=>$next ? [
                    'key'=>(string)$next['league_key'],
                    'name'=>(string)$next['name'],
                    'min'=>(int)$next['min_rating'],
                ] : null,
                'progress'=>max(0, $progress),
            ];
        }
    }
    return ['key'=>'bronze','name'=>'Бронзовая лига','short'=>'Бронза','min'=>0,'max'=>null,'icon'=>'III','class'=>'bronze','reward_coins'=>0,'reward_dice'=>0,'reward_xp'=>0,'next'=>null,'progress'=>0];
}

function create_notification(PDO $pdo, int $userId, string $type, string $title, string $message, string $link = '', string $eventKey = ''): void
{
    try {
        $eventKey = trim($eventKey);
        if ($eventKey !== '') {
            $stmt = $pdo->prepare('INSERT IGNORE INTO notifications (user_id,type,title,message,link_url,event_key) VALUES (?,?,?,?,?,?)');
            $stmt->execute([$userId,$type,$title,$message,$link,$eventKey]);
            // Новое важное уведомление (приз, срок, матч) — ещё и пушем на телефон
            if ($stmt->rowCount() === 1 && function_exists('push_enqueue')) push_enqueue($pdo, $userId, $type, $title, $message, $link, $eventKey);
            return;
        }
        $stmt = $pdo->prepare('INSERT INTO notifications (user_id,type,title,message,link_url) VALUES (?,?,?,?,?)');
        $stmt->execute([$userId,$type,$title,$message,$link]);
    } catch (Throwable $ignored) {}
}

/** Creates an event notification or brings an existing event back to unread state. */
function refresh_notification(PDO $pdo, int $userId, string $type, string $title, string $message, string $link, string $eventKey): void
{
    try {
        $stmt = $pdo->prepare(
            'INSERT INTO notifications (user_id,type,title,message,link_url,event_key,is_read,created_at) VALUES (?,?,?,?,?,?,0,NOW())
             ON DUPLICATE KEY UPDATE type=VALUES(type),title=VALUES(title),message=VALUES(message),link_url=VALUES(link_url),is_read=0,created_at=NOW()'
        );
        $stmt->execute([$userId,$type,$title,$message,$link,$eventKey]);
    } catch (Throwable $ignored) {}
}

function award_league_promotions(PDO $pdo, int $userId, int $oldRating, int $newRating): array
{
    if ($newRating <= $oldRating) return [];
    $awarded = [];
    foreach (league_definitions($pdo) as $league) {
        $threshold = (int)($league['min_rating'] ?? 0);
        if ($threshold <= 0 || $threshold <= $oldRating || $threshold > $newRating) continue;
        $key = (string)$league['league_key'];
        $seasonId = current_season_id($pdo);
        $insert = $pdo->prepare('INSERT IGNORE INTO user_league_rewards (user_id,league_key,season_id,reward_coins,reward_dice,reward_xp) VALUES (?,?,?,?,?,?)');
        $insert->execute([$userId,$key,$seasonId,(int)$league['reward_coins'],(int)$league['reward_dice'],(int)$league['reward_xp']]);
        if ($insert->rowCount() !== 1) continue;
        $coins = max(0,(int)$league['reward_coins']);
        $dice = max(0,(int)$league['reward_dice']);
        if ($coins > 0 || $dice > 0) {
            $pdo->prepare('UPDATE users SET coins = coins + ?, dice_currency = dice_currency + ? WHERE id = ?')->execute([$coins,$dice,$userId]);
        }
        $xp = max(0,(int)$league['reward_xp']);
        if ($xp > 0) award_xp($pdo,$userId,$xp);
        create_notification(
            $pdo,
            $userId,
            'league_reward',
            'Новая лига: ' . (string)$league['name'],
            'Награда получена: ' . number_format($coins,0,',',' ') . ' монет, ' . $dice . ' костей и ' . $xp . ' опыта.',
            '/leagues.php',
            'league:' . $seasonId . ':' . $key
        );
        reward_add($pdo, $userId, 'league', 'Новая лига: ' . (string)$league['name'], 'Награда за рост рейтинга',
            [['type' => 'coins', 'amount' => $coins], ['type' => 'dice', 'amount' => $dice], ['type' => 'xp', 'amount' => $xp]], '/leagues.php', 'К лигам', 'league:' . $seasonId . ':' . $key);
        $awarded[] = $league;
    }
    return $awarded;
}

function change_user_rating(PDO $pdo, int $userId, int $delta): array
{
    $stmt = $pdo->prepare('SELECT rating FROM users WHERE id = ? FOR UPDATE');
    $stmt->execute([$userId]);
    $old = max(0,(int)$stmt->fetchColumn());
    $new = max(0,$old + $delta);
    $pdo->prepare('UPDATE users SET rating = ? WHERE id = ?')->execute([$new,$userId]);
    return ['old'=>$old,'new'=>$new,'awarded'=>award_league_promotions($pdo,$userId,$old,$new)];
}

function chat_mute_status(array $user): array
{
    $until = trim((string)($user['chat_muted_until'] ?? ''));
    $active = $until !== '' && strtotime($until) !== false && strtotime($until) > time();
    return ['active' => $active, 'until' => $until];
}

function latest_chat_warning(int $userId): ?array
{
    try {
        $stmt = db()->prepare("SELECT id,message,created_at,expires_at FROM chat_moderation_logs WHERE user_id=? AND action_type='warning' AND (expires_at IS NULL OR expires_at>NOW()) ORDER BY id DESC LIMIT 1");
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
        return $row ?: null;
    } catch (Throwable $ignored) {
        return null;
    }
}

function daily_task_progress(PDO $pdo, int $userId, string $type): int
{
    if ($type === 'play_games') {
        $stmt = $pdo->prepare("SELECT COUNT(DISTINCT gr.id) FROM game_rooms gr JOIN game_players gp ON gp.room_id=gr.id WHERE gp.user_id=? AND gr.status='finished' AND gr.finished_at >= CURRENT_DATE() AND NOT (gr.finish_reason='abandonment' AND gr.current_round < 3 AND gr.tournament_match_id IS NULL)");
        $stmt->execute([$userId]);
        return (int)$stmt->fetchColumn();
    }
    if ($type === 'win_games') {
        $stmt = $pdo->prepare("SELECT COUNT(*) FROM game_rooms WHERE winner_id=? AND status='finished' AND finished_at >= CURRENT_DATE() AND NOT (finish_reason='abandonment' AND current_round < 3 AND tournament_match_id IS NULL)");
        $stmt->execute([$userId]);
        return (int)$stmt->fetchColumn();
    }
    if ($type === 'chat_messages') {
        $stmt = $pdo->prepare("SELECT COUNT(*) FROM chat_messages WHERE user_id=? AND created_at >= CURRENT_DATE()");
        $stmt->execute([$userId]);
        return (int)$stmt->fetchColumn();
    }
    if ($type === 'send_gifts') {
        $stmt = $pdo->prepare("SELECT COUNT(*) FROM friend_gifts WHERE sender_id=? AND created_at >= CURRENT_DATE()");
        $stmt->execute([$userId]);
        return (int)$stmt->fetchColumn();
    }
    if ($type === 'score_points') {
        $stmt = $pdo->prepare("SELECT COALESCE(SUM(points),0) FROM game_round_scores WHERE user_id=? AND created_at >= CURRENT_DATE()");
        $stmt->execute([$userId]);
        return (int)$stmt->fetchColumn();
    }
    return 0;
}

function daily_tasks_for_user(int $userId): array
{
    $pdo = db();
    try {
        $rows = $pdo->query("SELECT * FROM daily_tasks WHERE is_active=1 ORDER BY sort_order,id")->fetchAll();
    } catch (Throwable $ignored) {
        $rows = [];
    }
    if (!$rows) {
        $rows = [
            ['task_key'=>'play_games','task_type'=>'play_games','title'=>'Сыграть 2 партии','description'=>'Завершите две партии за любыми столами.','target_value'=>2,'reward_coins'=>500,'reward_dice'=>0,'icon'=>'dice'],
            ['task_key'=>'win_game','task_type'=>'win_games','title'=>'Победить 1 раз','description'=>'Одержите хотя бы одну победу сегодня.','target_value'=>1,'reward_coins'=>800,'reward_dice'=>0,'icon'=>'trophy'],
            ['task_key'=>'social','task_type'=>'chat_messages','title'=>'Написать 5 сообщений','description'=>'Общайтесь в лобби или за игровым столом.','target_value'=>5,'reward_coins'=>250,'reward_dice'=>2,'icon'=>'chat'],
        ];
    }
    $stmt = $pdo->prepare('SELECT task_key FROM daily_task_claims WHERE user_id=? AND claim_date=CURRENT_DATE()');
    $stmt->execute([$userId]);
    $claimed = array_flip(array_map('strval', $stmt->fetchAll(PDO::FETCH_COLUMN)));
    $tasks = [];
    foreach ($rows as $row) {
        $key = (string)$row['task_key'];
        $target = max(1, (int)($row['target_value'] ?? 1));
        $progress = daily_task_progress($pdo, $userId, (string)($row['task_type'] ?? $key));
        $tasks[] = [
            'key'=>$key,
            'title'=>(string)$row['title'],
            'description'=>(string)($row['description'] ?? ''),
            'progress'=>min($target,$progress),
            'target'=>$target,
            'reward_coins'=>max(0,(int)$row['reward_coins']),
            'reward_dice'=>max(0,(int)$row['reward_dice']),
            'icon'=>(string)($row['icon'] ?: 'dice'),
            'completed'=>$progress >= $target,
            'claimed'=>isset($claimed[$key]),
        ];
    }
    return $tasks;
}

function ready_daily_task_count(int $userId): int
{
    return count(array_filter(
        daily_tasks_for_user($userId),
        static fn(array $task): bool => !empty($task['completed']) && empty($task['claimed'])
    ));
}

function are_friends(PDO $pdo, int $userId, int $friendId): bool
{
    $stmt = $pdo->prepare("SELECT 1 FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1");
    $stmt->execute([$userId,$friendId,$friendId,$userId]);
    return (bool)$stmt->fetchColumn();
}

function current_season(?PDO $pdo = null, bool $refresh = false): ?array
{
    static $cache = null;
    static $loaded = false;
    if ($refresh) {
        $cache = null;
        $loaded = false;
    }
    if ($loaded) return $cache;
    $loaded = true;
    try {
        $pdo = $pdo ?: db();
        $row = $pdo->query("SELECT * FROM seasons WHERE status='active' ORDER BY id DESC LIMIT 1")->fetch();
        $cache = $row ?: null;
    } catch (Throwable $ignored) {
        $cache = null;
    }
    return $cache;
}

function current_season_id(?PDO $pdo = null): int
{
    $season = current_season($pdo);
    return $season ? (int)$season['id'] : 0;
}

function season_title_for_number(int $number): string
{
    $pattern = trim((string)setting('season_name_pattern', 'Сезон {n}'));
    if ($pattern === '') $pattern = 'Сезон {n}';
    return mb_substr(str_replace('{n}', (string)max(1, $number), $pattern), 0, 100);
}

function process_season_rollover(bool $force = false): void
{
    static $done = false;
    if ($done && !$force) return;
    if (!$force) $done = true;
    if ((string)setting('season_enabled', '0') !== '1') return;

    $pdo = db();
    $locked = false;
    try {
        $locked = (int)$pdo->query("SELECT GET_LOCK('pokerwars_season_rollover', 2)")->fetchColumn() === 1;
        if (!$locked) return;

        $months = setting_int('season_duration_months', 3, 1, 12);
        $resetRating = setting_int('season_reset_rating', 0, 0, 1000000);
        $pdo->beginTransaction();
        $activeStmt = $pdo->query("SELECT * FROM seasons WHERE status='active' ORDER BY id DESC LIMIT 1 FOR UPDATE");
        $active = $activeStmt->fetch();

        if (!$active) {
            $count = (int)$pdo->query('SELECT COUNT(*) FROM seasons')->fetchColumn();
            $start = new DateTimeImmutable('now');
            $configured = trim((string)setting('season_next_reset_at', ''));
            try { $end = $configured !== '' ? new DateTimeImmutable($configured) : $start->modify('+' . $months . ' months'); }
            catch (Throwable $ignored) { $end = $start->modify('+' . $months . ' months'); }
            if ($end <= $start) $end = $start->modify('+' . $months . ' months');
            $title = season_title_for_number($count + 1);
            $stmt = $pdo->prepare("INSERT INTO seasons (name,starts_at,ends_at,status,reset_rating) VALUES (?,?,?,'active',?)");
            $stmt->execute([$title,$start->format('Y-m-d H:i:s'),$end->format('Y-m-d H:i:s'),$resetRating]);
            $seasonId = (int)$pdo->lastInsertId();
            $save = $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
            $save->execute(['season_current_id',(string)$seasonId]);
            $save->execute(['season_next_reset_at',$end->format('Y-m-d H:i:s')]);
            $pdo->commit();
            current_season($pdo, true);
            return;
        }

        $endsAt = strtotime((string)$active['ends_at']);
        if (!$force && ($endsAt === false || $endsAt > time())) {
            $pdo->commit();
            return;
        }

        $seasonId = (int)$active['id'];
        $users = $pdo->query('SELECT id,rating,wins,losses FROM users WHERE is_banned=0 ORDER BY rating DESC,wins DESC,id ASC FOR UPDATE')->fetchAll();
        $resultStmt = $pdo->prepare('INSERT IGNORE INTO season_results (season_id,user_id,final_rating,final_rank,wins,losses) VALUES (?,?,?,?,?,?)');
        $rank = 1;
        foreach ($users as $row) {
            $resultStmt->execute([$seasonId,(int)$row['id'],(int)$row['rating'],$rank,(int)$row['wins'],(int)$row['losses']]);
            $rank++;
        }
        $pdo->prepare("UPDATE seasons SET status='finished',finished_at=NOW() WHERE id=?")->execute([$seasonId]);
        $pdo->prepare('UPDATE users SET rating=?')->execute([$resetRating]);

        $count = (int)$pdo->query('SELECT COUNT(*) FROM seasons')->fetchColumn();
        $start = new DateTimeImmutable('now');
        $end = $start->modify('+' . $months . ' months');
        $title = season_title_for_number($count + 1);
        $stmt = $pdo->prepare("INSERT INTO seasons (name,starts_at,ends_at,status,reset_rating) VALUES (?,?,?,'active',?)");
        $stmt->execute([$title,$start->format('Y-m-d H:i:s'),$end->format('Y-m-d H:i:s'),$resetRating]);
        $nextId = (int)$pdo->lastInsertId();
        $save = $pdo->prepare('INSERT INTO settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)');
        $save->execute(['season_current_id',(string)$nextId]);
        $save->execute(['season_next_reset_at',$end->format('Y-m-d H:i:s')]);
        $pdo->commit();
        current_season($pdo, true);
    } catch (Throwable $exception) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        error_log('Season rollover failed: ' . $exception->getMessage());
    } finally {
        if ($locked) {
            try { $pdo->query("SELECT RELEASE_LOCK('pokerwars_season_rollover')"); } catch (Throwable $ignored) {}
        }
    }
}

/** Турниры теперь двигает движок (includes/tournaments.php). Оставлено для старых вызовов. */
function sync_tournament_statuses(?PDO $pdo = null): void
{
    static $done = false;
    if ($done) return;
    $done = true;
    try { if (function_exists('tournaments_tick')) tournaments_tick(); } catch (Throwable $ignored) {}
}

/** Точка на «Турнирах»: живые турниры и те, что скоро стартуют. */
function tournament_alert_state(?PDO $pdo = null): array
{
    try {
        $pdo = $pdo ?: db();
        sync_tournament_statuses($pdo);
        $rows = $pdo->query("SELECT id,title,status,starts_at,format FROM tournaments WHERE status IN ('announced','registration','checkin','running') AND format='cup' ORDER BY starts_at ASC LIMIT 20")->fetchAll();
        $soon = 0;
        $live = 0;
        $nearest = null;
        $now = time();
        foreach ($rows as $row) {
            $start = strtotime((string)$row['starts_at']) ?: 0;
            if ((string)$row['status'] === 'running') {
                $live++;
                if ($nearest === null) $nearest = $row;
            } elseif ($start >= $now && $start <= $now + 3600) {
                $soon++;
                if ($nearest === null) $nearest = $row;
            }
        }
        return ['soon'=>$soon,'live'=>$live,'count'=>$soon+$live,'nearest'=>$nearest];
    } catch (Throwable $ignored) {
        return ['soon'=>0,'live'=>0,'count'=>0,'nearest'=>null];
    }
}

function unread_notification_count(int $userId, array $types = []): int
{
    try {
        $params = [$userId];
        $sql = 'SELECT COUNT(*) FROM notifications WHERE user_id=? AND is_read=0';
        if ($types) {
            $types = array_values(array_filter(array_map('strval', $types), static fn($v) => preg_match('/^[a-z0-9_-]{1,40}$/i', $v)));
            if ($types) {
                $sql .= ' AND type IN (' . implode(',', array_fill(0,count($types),'?')) . ')';
                $params = array_merge($params,$types);
            }
        }
        $stmt = db()->prepare($sql);
        $stmt->execute($params);
        return (int)$stmt->fetchColumn();
    } catch (Throwable $ignored) {
        return 0;
    }
}

function recent_notifications(int $userId, int $limit = 8): array
{
    try {
        $limit = max(1,min(20,$limit));
        $stmt = db()->prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY is_read ASC,id DESC LIMIT ' . $limit);
        $stmt->execute([$userId]);
        return $stmt->fetchAll();
    } catch (Throwable $ignored) {
        return [];
    }
}

function mark_notifications_read(int $userId, array $types = [], int $notificationId = 0): void
{
    try {
        $params = [$userId];
        $sql = 'UPDATE notifications SET is_read=1 WHERE user_id=? AND is_read=0';
        if ($notificationId > 0) {
            $sql .= ' AND id=?';
            $params[] = $notificationId;
        } elseif ($types) {
            $types = array_values(array_filter(array_map('strval', $types), static fn($v) => preg_match('/^[a-z0-9_-]{1,40}$/i', $v)));
            if ($types) {
                $sql .= ' AND type IN (' . implode(',',array_fill(0,count($types),'?')) . ')';
                $params = array_merge($params,$types);
            }
        }
        $stmt = db()->prepare($sql);
        $stmt->execute($params);
    } catch (Throwable $ignored) {}
}

function sync_user_notifications(int $userId): void
{
    static $synced = [];
    if (isset($synced[$userId])) return;
    $synced[$userId] = true;
    $pdo = db();

    try {
        process_season_rollover();
        sync_tournament_statuses($pdo);
        // О конкретном турнире пишем только участникам (это делает движок). Всем —
        // только анонс Кубка «на главной», один раз, и только тем, кто был с нами до анонса.
        $stmt = $pdo->prepare("SELECT t.id,t.title,t.starts_at FROM tournaments t JOIN users u ON u.id=?
            WHERE t.is_featured=1 AND t.format='cup' AND t.status IN ('announced','registration','checkin') AND t.starts_at>NOW() AND u.created_at<=t.created_at
            ORDER BY t.starts_at ASC LIMIT 5");
        $stmt->execute([$userId]);
        foreach ($stmt->fetchAll() as $tournament) {
            $id = (int)$tournament['id'];
            create_notification($pdo,$userId,'tournament_soon','Новый турнир',(string)$tournament['title'] . ' · старт ' . date('d.m в H:i',strtotime((string)$tournament['starts_at'])) . '.','/tournament.php?id=' . $id,'tournament:announce:' . $id);
        }
    } catch (Throwable $ignored) {}

    try {
        // Старые суточные уведомления не должны поддерживать активный индикатор после сброса в 00:00.
        $todayPrefix = 'daily:' . date('Y-m-d') . ':%';
        $cleanup = $pdo->prepare("UPDATE notifications SET is_read=1 WHERE user_id=? AND type='daily_task' AND event_key NOT LIKE ?");
        $cleanup->execute([$userId, $todayPrefix]);

        foreach (daily_tasks_for_user($userId) as $task) {
            if (!$task['completed'] || $task['claimed']) continue;
            create_notification(
                $pdo,
                $userId,
                'daily_task',
                'Задание выполнено',
                (string)$task['title'] . ' — награда готова к получению.',
                '/missions.php',
                'daily:' . date('Y-m-d') . ':' . (string)$task['key']
            );
        }
    } catch (Throwable $ignored) {}

    try {
        $season = current_season($pdo);
        if ($season) {
            create_notification(
                $pdo,
                $userId,
                'season',
                'Начался новый сезон',
                (string)$season['name'] . ': открыт новый рейтинговый цикл, а награды лиг снова доступны.',
                '/seasons.php',
                'season:start:' . (int)$season['id']
            );
        }
    } catch (Throwable $ignored) {}
}


function notification_icon(string $type): string
{
    $map = [
        'friend_gift'=>'gift','private_message'=>'chat','payment'=>'payments','shop'=>'shop','chat_warning'=>'bell','chat_mute'=>'muted',
        'league_reward'=>'league','daily_task'=>'missions','tournament_soon'=>'trophy','tournament_live'=>'trophy','season'=>'rating',
        'tournament_checkin'=>'trophy','tournament_match'=>'table','tournament_result'=>'trophy','tournament_cancel'=>'trophy',
        'friend_request'=>'friends','friend_accept'=>'friends','room_invite'=>'table','room_invite_accepted'=>'table',
        'hero_pack'=>'cards','hero_card_won'=>'cards','hero_card_lost'=>'cards','hero_perk'=>'gift','hero_collector'=>'crown',
    ];
    return $map[$type] ?? 'bell';
}

function user_has_blocked(int $blockerId, int $blockedId): bool
{
    if ($blockerId <= 0 || $blockedId <= 0) return false;
    try {
        $stmt = db()->prepare('SELECT 1 FROM user_blocks WHERE blocker_id=? AND blocked_id=? LIMIT 1');
        $stmt->execute([$blockerId,$blockedId]);
        return (bool)$stmt->fetchColumn();
    } catch (Throwable $ignored) {
        return false;
    }
}

function users_have_block_relation(int $userA, int $userB): bool
{
    if ($userA <= 0 || $userB <= 0) return false;
    try {
        $stmt = db()->prepare('SELECT 1 FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?) LIMIT 1');
        $stmt->execute([$userA,$userB,$userB,$userA]);
        return (bool)$stmt->fetchColumn();
    } catch (Throwable $ignored) {
        return false;
    }
}

function player_public_data(int $userId): ?array
{
    try {
        $stmt = db()->prepare("SELECT id,username,avatar,level,rating,wins,losses,last_seen,nickname_color,nickname_color_secondary,nickname_color_tertiary,nickname_effect,nickname_style_id,is_admin,is_banned FROM users WHERE id=? LIMIT 1");
        $stmt->execute([$userId]);
        return $stmt->fetch() ?: null;
    } catch (Throwable $ignored) {
        return null;
    }
}
