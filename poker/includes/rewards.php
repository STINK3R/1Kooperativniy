<?php
declare(strict_types=1);

/**
 * Награды игроку: подарок друга, приз турнира, новая лига, паки за друга, начисление клуба.
 *
 * Монеты и вещи попадают на аккаунт сразу, а сюда пишется коробка: на ближайшей странице
 * клуба игрок её распаковывает и видит, что и за что получил. Коробка ничего не начисляет,
 * поэтому её потеря или повторный показ не меняют баланс.
 *
 * items: [{type: coins|dice|xp|packs, amount}, {type: thing, title, image}, {type: card, card_id},
 *         {type: skin, skin_id}, {type: nick, style_id}, {type: gifs, set_id}], у каждого может быть until.
 */
const REWARD_KEEP_DAYS = 30;

function reward_add(PDO $pdo, int $userId, string $kind, string $title, string $message, array $items, string $link = '', string $linkLabel = '', string $key = ''): void
{
    $items = array_values(array_filter($items, static fn(array $i): bool => !array_key_exists('amount', $i) || (int)$i['amount'] > 0));
    if ($userId <= 0 || !$items) return;
    try {
        $pdo->prepare('INSERT IGNORE INTO reward_reveals (user_id,kind,title,message,items_json,link_url,link_label,event_key) VALUES (?,?,?,?,?,?,?,?)')->execute([
            $userId, $kind, mb_substr($title, 0, 120), mb_substr($message, 0, 255),
            json_encode($items, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), mb_substr($link, 0, 255), mb_substr($linkLabel, 0, 40),
            mb_substr($key !== '' ? $key : $kind . ':' . bin2hex(random_bytes(8)), 0, 100),
        ]);
    } catch (Throwable $e) {
        // Коробка — только показ: из-за неё не должны сорваться ни приз, ни подарок
        error_log('[poker] reward_add: ' . $e->getMessage());
    }
}

/** Коробки, которые игрок ещё не открывал. */
function rewards_pending(PDO $pdo, int $userId, int $limit = 8): array
{
    try {
        $stmt = $pdo->prepare('SELECT * FROM reward_reveals WHERE user_id=? AND seen_at IS NULL AND created_at > NOW() - INTERVAL ' . REWARD_KEEP_DAYS . ' DAY ORDER BY id LIMIT ' . max(1, $limit));
        $stmt->execute([$userId]);
        return array_map(static fn(array $r): array => reward_public($pdo, $r), $stmt->fetchAll());
    } catch (Throwable $e) {
        error_log('[poker] rewards_pending: ' . $e->getMessage());
        return [];
    }
}

function rewards_waiting(PDO $pdo, int $userId): int
{
    try {
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM reward_reveals WHERE user_id=? AND seen_at IS NULL AND created_at > NOW() - INTERVAL ' . REWARD_KEEP_DAYS . ' DAY');
        $stmt->execute([$userId]);
        return min(8, (int)$stmt->fetchColumn());
    } catch (Throwable $ignored) {
        return 0;
    }
}

function reward_public(PDO $pdo, array $r): array
{
    $items = [];
    foreach (json_decode((string)$r['items_json'], true) ?: [] as $i) {
        $item = reward_item_public($pdo, (array)$i, (int)$r['user_id']);
        if ($item) $items[] = $item;
    }
    return [
        'id' => (int)$r['id'], 'kind' => (string)$r['kind'], 'title' => (string)$r['title'], 'message' => (string)$r['message'],
        'items' => $items, 'link' => $r['link_url'] !== '' ? app_url((string)$r['link_url']) : '', 'link_label' => (string)$r['link_label'],
    ];
}

/** Содержимое коробки для показа. Вида, которого уже нет (карту удалили), просто не будет. */
function reward_item_public(PDO $pdo, array $i, int $userId): ?array
{
    $type = (string)($i['type'] ?? '');
    $out = ['type' => $type, 'amount' => (int)($i['amount'] ?? 0), 'title' => (string)($i['title'] ?? ''), 'until' => (string)($i['until'] ?? '')];
    $row = static function (string $sql, int $id) use ($pdo): ?array {
        $stmt = $pdo->prepare($sql);
        $stmt->execute([$id]);
        return $stmt->fetch() ?: null;
    };
    switch ($type) {
        case 'coins': case 'dice': case 'xp': case 'packs':
            return $out['amount'] > 0 ? $out : null;
        case 'thing':
            return $out + ['image' => tournament_prize_image_url($i['image'] ?? null)];
        case 'card':
            $card = hero_cards_all($pdo, true)[(int)($i['card_id'] ?? 0)] ?? null;
            return $card ? ['title' => (string)$card['name'], 'html' => hero_card_html($card)] + $out : null;
        case 'skin':
            $skin = $row('SELECT * FROM dice_skins WHERE id=?', (int)($i['skin_id'] ?? 0));
            return $skin ? ['title' => (string)$skin['name'], 'html' => dice_skin_preview_html(catalog_dice_skin($skin), 'large')] + $out : null;
        case 'nick':
            $style = $row('SELECT * FROM nickname_colors WHERE id=?', (int)($i['style_id'] ?? 0));
            $name = $row('SELECT username FROM users WHERE id=?', $userId);
            if (!$style || !$name) return null;
            $s = catalog_nickname_style($style);
            return ['title' => (string)$style['name'], 'html' => '<span class="' . e(nickname_style_class($s)) . '" style="' . e(nickname_style_vars($s)) . '">' . e((string)$name['username']) . '</span>'] + $out;
        case 'gifs':
            $set = $row('SELECT name FROM combo_gif_sets WHERE id=?', (int)($i['set_id'] ?? 0));
            if (!$set) return null;
            $stmt = $pdo->prepare('SELECT positive_self_path FROM combo_gif_items WHERE set_id=? AND is_active=1 ORDER BY slot_no LIMIT 3');
            $stmt->execute([(int)$i['set_id']]);
            return ['title' => (string)$set['name'], 'images' => array_map(static fn($p): string => app_url((string)$p), $stmt->fetchAll(PDO::FETCH_COLUMN))] + $out;
    }
    return null;
}

/** Игрок открыл коробки: больше не показываем, а уведомления о них считаем прочитанными. */
function rewards_seen(PDO $pdo, int $userId, array $ids): void
{
    $ids = array_slice(array_values(array_unique(array_filter(array_map('intval', $ids), static fn(int $i): bool => $i > 0))), 0, 50);
    if (!$ids) return;
    $in = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $pdo->prepare("SELECT DISTINCT kind FROM reward_reveals WHERE user_id=? AND id IN ($in)");
    $stmt->execute([$userId, ...$ids]);
    $kinds = $stmt->fetchAll(PDO::FETCH_COLUMN);
    $pdo->prepare("UPDATE reward_reveals SET seen_at=NOW() WHERE user_id=? AND seen_at IS NULL AND id IN ($in)")->execute([$userId, ...$ids]);
    $types = ['gift' => 'friend_gift', 'league' => 'league_reward', 'bonus' => 'admin_bonus', 'payment' => 'payment', 'card' => 'hero_card_won'];
    foreach ($kinds as $kind) {
        if (!isset($types[$kind])) continue;
        $left = $pdo->prepare('SELECT 1 FROM reward_reveals WHERE user_id=? AND kind=? AND seen_at IS NULL LIMIT 1');
        $left->execute([$userId, $kind]);
        if (!$left->fetchColumn()) mark_notifications_read($userId, [$types[$kind]]);
    }
}

/** Старые коробки не копим: открытые — неделю, забытые — месяц. */
function rewards_cleanup(PDO $pdo): int
{
    return (int)$pdo->exec('DELETE FROM reward_reveals WHERE (seen_at IS NOT NULL AND seen_at < NOW() - INTERVAL 7 DAY) OR created_at < NOW() - INTERVAL ' . REWARD_KEEP_DAYS . ' DAY LIMIT 2000');
}

function wallet_state(PDO $pdo, int $userId): array
{
    $stmt = $pdo->prepare('SELECT coins,dice_currency FROM users WHERE id=?');
    $stmt->execute([$userId]);
    $row = $stmt->fetch() ?: ['coins' => 0, 'dice_currency' => 0];
    return ['coins' => (int)$row['coins'], 'dice' => (int)$row['dice_currency']];
}

/** Состояние заданий для кнопок «Забрать»: страница сверяется с ним, не перезагружаясь. */
function daily_tasks_state(int $userId): array
{
    return array_map(static fn(array $t): array => [
        'key' => $t['key'], 'progress' => $t['progress'], 'target' => $t['target'], 'completed' => $t['completed'], 'claimed' => $t['claimed'],
    ], daily_tasks_for_user($userId));
}

/** Монеты, которые начислились прямо сейчас покупкой: полетят в кошелёк на следующей странице. */
function flash_gain(int $coins, int $dice, string $from = ''): void
{
    $_SESSION['_gain'] = ['coins' => $coins, 'dice' => $dice, 'from' => $from];
}

function pull_gain(): ?array
{
    $gain = $_SESSION['_gain'] ?? null;
    unset($_SESSION['_gain']);
    return is_array($gain) ? $gain : null;
}

/**
 * Одно нажатие — одно действие. Ответ потерялся по дороге, браузер повторил запрос с той же
 * меткой attempt — игрок получит прошлый результат, а не второй пак или второе списание.
 */
function once_per_attempt(string $scope, mixed $attempt, callable $action): array
{
    $key = is_string($attempt) && preg_match('/^[A-Za-z0-9-]{8,64}$/', $attempt) === 1 ? $attempt : '';
    $last = $_SESSION['_attempts'][$scope] ?? null;
    if ($key !== '' && is_array($last) && ($last['key'] ?? '') === $key) return $last['result'];
    $result = $action();
    if ($key !== '') $_SESSION['_attempts'][$scope] = ['key' => $key, 'result' => $result];
    return $result;
}
