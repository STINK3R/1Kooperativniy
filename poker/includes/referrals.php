<?php
declare(strict_types=1);

/**
 * Приглашение друга.
 *
 * У игрока есть личная ссылка /invite.php?c=КОД. Гость открывает её, код остаётся в
 * куке на 30 дней; когда по этому браузеру в игре появляется НОВЫЙ игрок (sso.php),
 * пригласившему приходят паки карточек, а новичку — заявка в друзья от него.
 *
 * Против накрутки: игрок засчитывается один раз за всю жизнь аккаунта; браузер, из
 * которого в игру уже входили, помечен и второй аккаунт из него награды не даёт;
 * наград в месяц не больше заданного в админке.
 */

const REFERRAL_COOKIE = 'pw_ref';
const REFERRAL_COOKIE_DAYS = 30;
const REFERRAL_SEEN_COOKIE = 'pw_seen';
const REFERRAL_CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function referral_enabled(): bool
{
    return setting('referral_enabled', '1') === '1' && hero_cards_enabled();
}

function referral_packs(): int
{
    return setting_int('referral_packs', 2, 1, 10);
}

function referral_monthly_limit(): int
{
    return setting_int('referral_monthly_limit', 10, 1, 1000);
}

/** Награда за саму регистрацию в игре или только после первой партии друга, сыгранной до конца. */
function referral_after_game(): bool
{
    return setting('referral_after_game', '0') === '1';
}

function referral_clean_code($code): string
{
    $code = strtolower(trim(is_string($code) ? $code : ''));
    return preg_match('/^[a-z0-9]{6,16}$/', $code) ? $code : '';
}

/** Личный код игрока: выдаётся при первом обращении и больше не меняется. */
function referral_code(PDO $pdo, int $userId): string
{
    $select = $pdo->prepare('SELECT code FROM referral_codes WHERE user_id=?');
    for ($try = 0; $try < 6; $try++) {
        $select->execute([$userId]);
        $code = $select->fetchColumn();
        if ($code !== false) return (string)$code;
        $code = '';
        for ($i = 0; $i < 8; $i++) $code .= REFERRAL_CODE_ALPHABET[random_int(0, strlen(REFERRAL_CODE_ALPHABET) - 1)];
        // Код занят или его только что создал соседний запрос — читаем ещё раз
        $pdo->prepare('INSERT IGNORE INTO referral_codes (user_id,code) VALUES (?,?)')->execute([$userId, $code]);
    }
    throw new RuntimeException('Не удалось создать ссылку. Попробуйте ещё раз.');
}

/** Кто приглашает по этому коду; забаненный игрок никого не приглашает. */
function referral_inviter(PDO $pdo, string $code): ?array
{
    if ($code === '') return null;
    $stmt = $pdo->prepare('SELECT u.* FROM referral_codes rc JOIN users u ON u.id=rc.user_id WHERE rc.code=? AND u.is_banned=0 AND u.is_bot=0 LIMIT 1');
    $stmt->execute([$code]);
    return $stmt->fetch() ?: null;
}

function referral_cookie(string $name, string $value, int $days): void
{
    setcookie($name, $value, [
        'expires' => time() + $days * 86400,
        'path' => rtrim((string)(app_config()['app']['base_url'] ?? ''), '/') . '/',
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

/**
 * Вход в игру (sso.php). Для нового игрока, пришедшего по ссылке, записывает
 * приглашение и платит награду; браузер помечает как «здесь уже играли».
 * Сбой приглашения входу не мешает.
 */
function referral_on_login(PDO $pdo, int $playerId, bool $isNew): void
{
    $code = referral_clean_code($_COOKIE[REFERRAL_COOKIE] ?? '');
    $seen = (string)($_COOKIE[REFERRAL_SEEN_COOKIE] ?? '') !== '';
    if (!$seen) referral_cookie(REFERRAL_SEEN_COOKIE, '1', 730);
    if ($code !== '') referral_cookie(REFERRAL_COOKIE, '', -1);
    if (!$isNew || $code === '' || !referral_enabled()) return;
    try {
        $inviter = referral_inviter($pdo, $code);
        if (!$inviter || (int)$inviter['id'] === $playerId) return;
        $stmt = $pdo->prepare('INSERT IGNORE INTO referrals (inviter_id,invited_id,status) VALUES (?,?,?)');
        $stmt->execute([(int)$inviter['id'], $playerId, $seen ? 'same_device' : 'waiting']);
        if ($stmt->rowCount() === 0) return;
        $referralId = (int)$pdo->lastInsertId();
        referral_befriend($pdo, $inviter, $playerId);
        if (!$seen && !referral_after_game()) referral_settle($pdo, $referralId);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        error_log('referral: ' . $e->getMessage());
    }
}

/** Новичка в игре сразу встречает заявка в друзья от того, кто позвал. */
function referral_befriend(PDO $pdo, array $inviter, int $playerId): void
{
    $pdo->prepare('INSERT IGNORE INTO friendships (requester_id,addressee_id) VALUES (?,?)')->execute([(int)$inviter['id'], $playerId]);
    $friendshipId = (int)$pdo->lastInsertId();
    if ($friendshipId) create_notification($pdo, $playerId, 'friend_request', 'Новая заявка в друзья', (string)$inviter['username'] . ' хочет добавить вас в друзья.', '/friends.php', 'friend_request:' . $friendshipId);
}

/** Выплатить награду за одно приглашение. Второй вызов ничего не начисляет. */
function referral_settle(PDO $pdo, int $referralId): string
{
    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT r.*,u.username invited_name FROM referrals r JOIN users u ON u.id=r.invited_id WHERE r.id=? FOR UPDATE');
        $stmt->execute([$referralId]);
        $row = $stmt->fetch();
        if (!$row || $row['status'] !== 'waiting') {
            $pdo->rollBack();
            return (string)($row['status'] ?? '');
        }
        $inviterId = (int)$row['inviter_id'];
        // Приглашения одного игрока — по очереди: месячный предел не обойти параллельными входами
        $pdo->prepare('SELECT user_id FROM referral_codes WHERE user_id=? FOR UPDATE')->execute([$inviterId]);
        $granted = 0;
        if (referral_paid_this_month($pdo, $inviterId) < referral_monthly_limit()) {
            $packs = referral_packs();
            $granted = hero_grant_bonus_packs($pdo, $inviterId, $packs, 'referral', 'ref:' . $referralId, 'Друг в игре!', (string)$row['invited_name'] . ' играет по вашей ссылке. Вам ' . $packs . ' ' . hero_packs_word($packs) . ' карточек.');
        }
        $status = $granted > 0 ? 'paid' : 'limit';
        $pdo->prepare('UPDATE referrals SET status=?,packs=?,paid_at=IF(?>0,NOW(),NULL) WHERE id=?')->execute([$status, $granted, $granted, $referralId]);
        $pdo->commit();
        return $status;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

function referral_paid_this_month(PDO $pdo, int $inviterId): int
{
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM referrals WHERE inviter_id=? AND status='paid' AND paid_at>=?");
    $stmt->execute([$inviterId, date('Y-m-01 00:00:00')]);
    return (int)$stmt->fetchColumn();
}

/**
 * Раз в минуту (cron): приглашения, которые ждали первой партии друга или не
 * выплатились сразу из-за сбоя.
 */
function referrals_settle_waiting(PDO $pdo, int $limit = 50): int
{
    if (!referral_enabled()) return 0;
    $played = referral_after_game()
        ? " AND EXISTS (SELECT 1 FROM game_players gp JOIN game_rooms gr ON gr.id=gp.room_id WHERE gp.user_id=r.invited_id AND gp.left_at IS NULL AND gr.status='finished' AND gr.finish_reason='normal')"
        : '';
    $ids = $pdo->query("SELECT r.id FROM referrals r WHERE r.status='waiting'" . $played . ' ORDER BY r.id LIMIT ' . max(1, min(200, $limit)))->fetchAll(PDO::FETCH_COLUMN);
    $paid = 0;
    foreach ($ids as $id) if (referral_settle($pdo, (int)$id) === 'paid') $paid++;
    return $paid;
}

/** Всё для окна «Пригласить друга». */
function referral_state(PDO $pdo, int $userId): array
{
    if (!referral_enabled()) return ['enabled' => false];
    $code = referral_code($pdo, $userId);
    $stmt = $pdo->prepare("SELECT COUNT(*) friends,COALESCE(SUM(packs),0) packs FROM referrals WHERE inviter_id=?");
    $stmt->execute([$userId]);
    $total = $stmt->fetch();
    $stmt = $pdo->prepare('SELECT u.username name,r.status,r.packs FROM referrals r JOIN users u ON u.id=r.invited_id WHERE r.inviter_id=? ORDER BY r.id DESC LIMIT 5');
    $stmt->execute([$userId]);
    $labels = ['waiting' => 'ждём первую партию', 'limit' => 'сверх месячного предела', 'same_device' => 'с этого устройства уже играли'];
    $list = array_map(static fn(array $r): array => [
        'name' => (string)$r['name'],
        'paid' => $r['status'] === 'paid',
        'note' => $r['status'] === 'paid' ? '+' . (int)$r['packs'] . ' ' . hero_packs_word((int)$r['packs']) : ($labels[(string)$r['status']] ?? ''),
    ], $stmt->fetchAll());
    return [
        'enabled' => true,
        'path' => app_url('/invite.php?c=' . $code),
        'reward' => referral_packs(),
        'reward_label' => referral_packs() . ' ' . hero_packs_word(referral_packs()),
        'after_game' => referral_after_game(),
        'friends' => (int)$total['friends'],
        'packs' => (int)$total['packs'],
        'packs_label' => (int)$total['packs'] . ' ' . hero_packs_word((int)$total['packs']),
        'month_left' => max(0, referral_monthly_limit() - referral_paid_this_month($pdo, $userId)),
        'list' => $list,
    ];
}
