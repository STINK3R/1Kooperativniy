<?php
declare(strict_types=1);

/**
 * Аватар игрока — тот же, что в RefSale: один на магазин, форум, кооператив и игру.
 *
 * Картинка хранится и меняется в RefSale (профиль → аватар), здесь лежит только её
 * адрес в users.avatar («/uploads/…» того же сайта). Он приходит с пропуском при входе
 * (sso.php) и сверяется в фоне: cron раз в минуту спрашивает кооператив о тех, кто сейчас
 * играет, остальных — пару раз в день. Нет картинки — показываем букву ника.
 */

/** Адрес картинки, загруженной в RefSale самим участником, или пустая строка. */
function avatar_clean(mixed $url): string
{
    $url = trim((string)$url);
    return strlen($url) <= 120 && !str_contains($url, '..') && preg_match('#^/uploads/u\d{1,10}_[A-Za-z0-9._-]{1,90}\.(?:jpe?g|png|webp|gif)$#iD', $url) === 1 ? $url : '';
}

/** Аватары по id игроков, чтобы не добавлять столбец в каждый запрос. */
function avatars_of(array $ids): array
{
    static $known = [];
    $ids = array_values(array_unique(array_filter(array_map('intval', $ids))));
    $new = array_values(array_diff($ids, array_keys($known)));
    if ($new) {
        $known += array_fill_keys($new, '');
        try {
            $stmt = db()->prepare('SELECT id,avatar FROM users WHERE id IN (' . implode(',', array_fill(0, count($new), '?')) . ')');
            $stmt->execute($new);
            foreach ($stmt->fetchAll() as $r) $known[(int)$r['id']] = avatar_clean($r['avatar']);
        } catch (Throwable $e) {
            error_log('avatars_of: ' . $e->getMessage());
        }
    }
    return array_intersect_key($known, array_flip($ids));
}

function avatar_of(array $user): string
{
    if (array_key_exists('avatar', $user)) return avatar_clean($user['avatar']);
    $id = (int)($user['id'] ?? 0);
    return $id > 0 ? (avatars_of([$id])[$id] ?? '') : '';
}

/** Картинка поверх буквы: не загрузилась — останется буква. */
function avatar_img(string $url, bool $mine = false): string
{
    $mark = $mine ? ' data-my-avatar' : '';
    return $url === '' ? '' : '<img src="' . e($url) . '" alt="" decoding="async" onerror="this.remove()"' . $mark . '>';
}

/** Кружок с аватаром. $user — строка users: id, username и, если выбран, avatar. */
function avatar_html(array $user, string $class = '', string $badge = '', bool $mine = false): string
{
    $name = (string)($user['username'] ?? '');
    return '<span class="cl-avatar' . ($class !== '' ? ' ' . e($class) : '') . '" style="' . avatar_style($name) . '"' . ($mine ? ' data-my-avatar-box' : '') . '>'
        . '<b>' . e(mb_strtoupper(mb_substr($name, 0, 1))) . '</b>' . avatar_img(avatar_of($user), $mine) . ($badge !== '' ? '<i>' . e($badge) . '</i>' : '') . '</span>';
}

/** Где игрок меняет аватар: профиль RefSale. */
function avatar_edit_url(): string
{
    return '/?profile=1';
}

/**
 * Спросить у кооператива адреса аватаров и записать, что изменилось. Нет ответа —
 * всё остаётся как было, повторим через несколько минут.
 */
function avatars_pull(PDO $pdo, array $players, float $timeout = 8): int
{
    $cfg = push_config();
    $url = (string)preg_replace('#/push$#', '/avatars', $cfg['url'], 1, $replaced);
    if (!$players || $replaced !== 1 || strlen($cfg['secret']) < 16) return 0;
    $byCoop = [];
    foreach ($players as $p) $byCoop[(int)$p['coop_user_id']] = $p;
    $ids = array_map(static fn(array $p): int => (int)$p['id'], array_values($byCoop));
    $marks = implode(',', array_fill(0, count($ids), '?'));
    $answer = coop_request($url, 'poker-avatars', (string)json_encode(['coop_user_ids' => array_keys($byCoop)]), $cfg['secret'], $timeout);
    $avatars = $answer['status'] === 200 ? (json_decode($answer['body'], true)['avatars'] ?? null) : null;
    if (!is_array($avatars)) {
        $pdo->prepare("UPDATE users SET avatar_checked_at=NOW() WHERE id IN ($marks)")->execute($ids);
        return 0;
    }
    $changed = 0;
    $set = $pdo->prepare('UPDATE users SET avatar=? WHERE id=?');
    foreach ($byCoop as $coopId => $p) {
        if (!array_key_exists((string)$coopId, $avatars)) continue;
        $fresh = avatar_clean($avatars[(string)$coopId]);
        if ($fresh !== avatar_clean($p['avatar'])) { $set->execute([$fresh, (int)$p['id']]); $changed++; }
    }
    $pdo->prepare("UPDATE users SET avatar_checked_at=NOW() WHERE id IN ($marks)")->execute($ids);
    return $changed;
}

/** Фоновая сверка (cron, раз в минуту): кто играет — каждые две минуты, остальные — раз в 12 часов. */
function avatars_sync(PDO $pdo): int
{
    $stmt = $pdo->query('SELECT id,coop_user_id,avatar FROM users
        WHERE coop_user_id IS NOT NULL AND (avatar_checked_at IS NULL OR avatar_checked_at < NOW() - INTERVAL 12 HOUR
            OR (last_seen >= NOW() - INTERVAL 5 MINUTE AND avatar_checked_at < NOW() - INTERVAL 110 SECOND))
        ORDER BY last_seen IS NULL, last_seen DESC LIMIT 200');
    return avatars_pull($pdo, $stmt->fetchAll());
}

/** Свой аватар — свежий сразу после смены в RefSale. Дольше полутора секунд не ждём. */
function avatar_refresh_own(PDO $pdo, array $user): string
{
    try {
        $stmt = $pdo->prepare('SELECT id,coop_user_id,avatar,(avatar_checked_at IS NULL OR avatar_checked_at < NOW() - INTERVAL 10 SECOND) stale FROM users WHERE id=?');
        $stmt->execute([(int)$user['id']]);
        $row = $stmt->fetch();
        if ($row && (int)$row['coop_user_id'] > 0 && (int)$row['stale'] === 1 && avatars_pull($pdo, [$row], 1.5) > 0) {
            $stmt->execute([(int)$user['id']]);
            $row = $stmt->fetch();
        }
        return avatar_clean($row['avatar'] ?? '');
    } catch (Throwable $e) {
        error_log('avatar_refresh_own: ' . $e->getMessage());
        return avatar_of($user);
    }
}
