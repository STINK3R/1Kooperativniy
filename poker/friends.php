<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user = require_auth();
$uid = (int)$user['id'];

$stmt = db()->prepare(
    "SELECT f.id friendship_id, u.id, u.username, u.nickname_color, u.nickname_color_secondary, u.nickname_color_tertiary, u.nickname_effect, u.nickname_style_id, u.level, u.rating, u.last_seen
     FROM friendships f JOIN users u ON u.id = f.requester_id
     WHERE f.addressee_id = ? AND f.status = 'pending' ORDER BY f.created_at DESC"
);
$stmt->execute([$uid]);
$requests = $stmt->fetchAll();

$stmt = db()->prepare(
    "SELECT f.id friendship_id,
            CASE WHEN f.requester_id = ? THEN a.id ELSE r.id END id,
            CASE WHEN f.requester_id = ? THEN a.username ELSE r.username END username,
            CASE WHEN f.requester_id = ? THEN a.nickname_color ELSE r.nickname_color END nickname_color,
            CASE WHEN f.requester_id = ? THEN a.nickname_color_secondary ELSE r.nickname_color_secondary END nickname_color_secondary,
            CASE WHEN f.requester_id = ? THEN a.nickname_color_tertiary ELSE r.nickname_color_tertiary END nickname_color_tertiary,
            CASE WHEN f.requester_id = ? THEN a.nickname_effect ELSE r.nickname_effect END nickname_effect,
            CASE WHEN f.requester_id = ? THEN a.nickname_style_id ELSE r.nickname_style_id END nickname_style_id,
            CASE WHEN f.requester_id = ? THEN a.level ELSE r.level END level,
            CASE WHEN f.requester_id = ? THEN a.rating ELSE r.rating END rating,
            CASE WHEN f.requester_id = ? THEN a.last_seen ELSE r.last_seen END last_seen,
            (SELECT COUNT(*) FROM private_messages pm WHERE pm.sender_id = CASE WHEN f.requester_id = ? THEN a.id ELSE r.id END AND pm.receiver_id = ? AND pm.is_read = 0) unread
     FROM friendships f
     JOIN users r ON r.id = f.requester_id
     JOIN users a ON a.id = f.addressee_id
     WHERE f.status = 'accepted' AND (f.requester_id = ? OR f.addressee_id = ?)
     ORDER BY username"
);
$stmt->execute([$uid,$uid,$uid,$uid,$uid,$uid,$uid,$uid,$uid,$uid,$uid,$uid,$uid,$uid]);
$friends = $stmt->fetchAll();
$giftCatalog = db()->query("SELECT * FROM friend_gift_catalog WHERE is_active=1 ORDER BY sort_order,id")->fetchAll();

$openId = max(0,(int)($_GET['open'] ?? 0));
$friendIds = array_map(static fn(array $row): int => (int)$row['id'], $friends);
$quickDialog = null;
if ($openId > 0 && $openId !== $uid && !in_array($openId,$friendIds,true) && !users_have_block_relation($uid,$openId)) {
    $quickDialog = player_public_data($openId);
    if ($quickDialog && (int)$quickDialog['is_banned'] === 1) $quickDialog = null;
}
$blockedStmt = db()->prepare("SELECT u.id,u.username,u.level,u.rating,u.nickname_color,u.nickname_color_secondary,u.nickname_color_tertiary,u.nickname_effect,u.nickname_style_id FROM user_blocks ub JOIN users u ON u.id=ub.blocked_id WHERE ub.blocker_id=? ORDER BY ub.created_at DESC");
$blockedStmt->execute([$uid]);
$blockedUsers = $blockedStmt->fetchAll();

$dialogStmt = db()->prepare(
    "SELECT u.id,u.username,u.level,u.rating,u.last_seen,u.nickname_color,u.nickname_color_secondary,u.nickname_color_tertiary,u.nickname_effect,u.nickname_style_id,
            MAX(pm.id) last_message_id,
            SUM(CASE WHEN pm.receiver_id=? AND pm.sender_id=u.id AND pm.is_read=0 THEN 1 ELSE 0 END) unread
     FROM private_messages pm
     JOIN users u ON u.id=CASE WHEN pm.sender_id=? THEN pm.receiver_id ELSE pm.sender_id END
     WHERE (pm.sender_id=? OR pm.receiver_id=?) AND u.is_banned=0
       AND NOT EXISTS (SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=? AND f.addressee_id=u.id) OR (f.requester_id=u.id AND f.addressee_id=?)))
       AND NOT EXISTS (SELECT 1 FROM user_blocks ub WHERE (ub.blocker_id=? AND ub.blocked_id=u.id) OR (ub.blocker_id=u.id AND ub.blocked_id=?))
     GROUP BY u.id,u.username,u.level,u.rating,u.last_seen,u.nickname_color,u.nickname_color_secondary,u.nickname_color_tertiary,u.nickname_effect,u.nickname_style_id
     ORDER BY last_message_id DESC LIMIT 12"
);
$dialogStmt->execute([$uid,$uid,$uid,$uid,$uid,$uid,$uid,$uid]);
$recentDialogs = $dialogStmt->fetchAll();
if ($quickDialog && in_array((int)$quickDialog['id'],array_map(static fn(array $row): int => (int)$row['id'],$recentDialogs),true)) $quickDialog = null;


$onlineFriends = count(array_filter($friends, static fn(array $row): bool => !empty($row['last_seen']) && strtotime((string)$row['last_seen']) >= time()-300));
$unreadDialogs = array_sum(array_map(static fn(array $row): int => (int)($row['unread'] ?? 0), array_merge($friends,$recentDialogs)));
$sentTodayStmt = db()->prepare('SELECT COUNT(*) FROM friend_gifts WHERE sender_id=? AND created_at>=CURRENT_DATE()');
$sentTodayStmt->execute([$uid]);
$sentToday = (int)$sentTodayStmt->fetchColumn();
$giftDailyLimit = setting_int('friend_gift_daily_limit',10,1,100);
$autoGift = isset($_GET['gift']) && (string)$_GET['gift']==='1';

render_header('Друзья и сообщения', 'friends');
$personAttrs = static function (array $row, bool $canGift) use ($openId, $autoGift): string {
    $attrs = ' data-can-gift="' . ($canGift ? '1' : '0') . '" data-friend-id="' . (int)$row['id'] . '" data-friend-name="' . e((string)$row['username']) . '"'
        . ' data-friend-primary="' . e(safe_nickname_color($row['nickname_color'] ?? '#F7F4EA')) . '"'
        . ' data-friend-secondary="' . e(safe_nickname_color($row['nickname_color_secondary'] ?? '#F7F4EA')) . '"'
        . ' data-friend-tertiary="' . e(safe_nickname_color($row['nickname_color_tertiary'] ?? '#F7F4EA')) . '"'
        . ' data-friend-effect="' . e(safe_nickname_effect($row['nickname_effect'] ?? 'solid')) . '"';
    if ($openId === (int)$row['id']) $attrs .= ' data-auto-open="1"';
    if ($canGift && $autoGift && $openId === (int)$row['id']) $attrs .= ' data-auto-gift="1"';
    if (isset($row['friendship_id'])) $attrs .= ' data-friendship-id="' . (int)$row['friendship_id'] . '"';
    return $attrs;
};
$isOnline = static fn(array $row): bool => !empty($row['last_seen']) && strtotime((string)$row['last_seen']) >= time() - 300;
$initial = static fn(array $row): string => e(mb_strtoupper(mb_substr((string)$row['username'], 0, 1)));
$giftsLeft = max(0, $giftDailyLimit - $sentToday);
?>
<header class="cl-head">
    <div>
        <h1>Друзья</h1>
        <p><?= count($friends) ?> в списке · <?= $onlineFriends ?> в сети<?= $unreadDialogs > 0 ? ' · ' . $unreadDialogs . ' непрочитанных' : '' ?></p>
    </div>
</header>
<?php if (referral_enabled()): ?>
<button class="iv-row" type="button" data-invite-open<?= ($_GET['invite'] ?? '') === '1' ? ' data-invite-auto' : '' ?>>
    <span class="iv-row-icon"><?= game_icon('gift') ?></span>
    <span class="iv-row-copy"><b>Позовите друга</b><small>+<?= referral_packs() ?> <?= e(hero_packs_word(referral_packs())) ?> карточек вам</small></span>
    <?= game_icon('chevron') ?>
</button>
<?php endif; ?>
<div class="cl-messenger" data-friends>
    <section class="cl-card cl-people">
        <div class="cl-card-body" style="padding-bottom:6px">
            <form id="addFriendForm" class="cl-inline-form"><input class="cl-input" name="username" maxlength="24" placeholder="Ник игрока" aria-label="Ник игрока" value="<?= e((string)($_GET['username'] ?? '')) ?>" required><button class="cl-btn is-primary">Добавить</button></form>
        </div>

        <?php if ($requests): ?>
            <div class="cl-people-group">Заявки в друзья · <?= count($requests) ?></div>
            <?php foreach ($requests as $request): ?>
                <div class="cl-row" data-request-id="<?= (int)$request['friendship_id'] ?>">
                    <span class="cl-avatar is-sm" style="<?= avatar_style((string)$request['username']) ?>"><?= $initial($request) ?></span>
                    <span class="cl-row-main"><span class="cl-row-title"><?= nickname_html((string)$request['username'], $request) ?></span><small>ур. <?= (int)$request['level'] ?> · рейтинг <?= (int)$request['rating'] ?></small></span>
                    <span class="cl-row-end"><button class="cl-btn is-sm is-primary" data-friend-action="accept">Принять</button><button class="cl-btn is-sm is-ghost" data-friend-action="decline" aria-label="Отклонить">✕</button></span>
                </div>
            <?php endforeach; ?>
        <?php endif; ?>

        <?php if ($quickDialog): ?>
            <div class="cl-people-group">Новый диалог</div>
            <div class="cl-row is-clickable"<?= $personAttrs($quickDialog, false) ?> data-auto-open="1">
                <span class="cl-avatar is-sm" style="<?= avatar_style((string)$quickDialog['username']) ?>"><?= $initial($quickDialog) ?></span>
                <span class="cl-row-main"><span class="cl-row-title"><?= nickname_html((string)$quickDialog['username'],$quickDialog) ?></span><small>ур. <?= (int)$quickDialog['level'] ?> · не в друзьях</small></span>
            </div>
        <?php endif; ?>

        <?php if ($recentDialogs): ?>
            <div class="cl-people-group">Диалоги</div>
            <?php foreach ($recentDialogs as $dialog): $online = $isOnline($dialog); ?>
                <div class="cl-row is-clickable"<?= $personAttrs($dialog, false) ?>>
                    <span class="cl-avatar is-sm" style="<?= avatar_style((string)$dialog['username']) ?>"><?= $initial($dialog) ?></span>
                    <span class="cl-row-main"><span class="cl-row-title"><?= nickname_html((string)$dialog['username'],$dialog) ?></span><span class="cl-row-sub"><span class="cl-dot <?= $online?'is-on':'' ?>"></span><?= $online?'в сети':'не в сети' ?></span></span>
                    <?php if((int)$dialog['unread']>0): ?><i class="cl-badge"><?= min(99,(int)$dialog['unread']) ?></i><?php endif; ?>
                </div>
            <?php endforeach; ?>
        <?php endif; ?>

        <div class="cl-people-group">Друзья · <?= count($friends) ?></div>
        <?php if (!$friends): ?><div class="cl-empty" style="padding:18px 20px 26px"><small>Добавьте игрока по нику или через меню ника в чате.</small></div><?php endif; ?>
        <?php foreach ($friends as $friend): $online = $isOnline($friend); ?>
            <div class="cl-row is-clickable"<?= $personAttrs($friend, true) ?>>
                <span class="cl-avatar is-sm" style="<?= avatar_style((string)$friend['username']) ?>"><?= $initial($friend) ?></span>
                <span class="cl-row-main"><span class="cl-row-title"><?= nickname_html((string)$friend['username'], $friend) ?></span><span class="cl-row-sub"><span class="cl-dot <?= $online?'is-on':'' ?>"></span><?= $online?'в сети':'не в сети' ?> · ур. <?= (int)$friend['level'] ?></span></span>
                <span class="cl-row-end">
                    <?php if ((int)$friend['unread'] > 0): ?><i class="cl-badge"><?= min(99,(int)$friend['unread']) ?></i><?php endif; ?>
                    <button class="cl-btn is-sm is-ghost" type="button" data-send-gift aria-label="Подарок"><?= game_icon('gift') ?></button>
                    <button class="cl-btn is-sm is-ghost" type="button" data-remove-friend aria-label="Удалить из друзей"><?= game_icon('trash') ?></button>
                </span>
            </div>
        <?php endforeach; ?>

        <details>
            <summary>Чёрный список · <?= count($blockedUsers) ?></summary>
            <?php if (!$blockedUsers): ?><div class="cl-empty" style="padding:6px 20px 20px"><small>Здесь пусто.</small></div><?php endif; ?>
            <?php foreach($blockedUsers as $blocked): ?>
                <div class="cl-row" data-blocked-user-id="<?= (int)$blocked['id'] ?>">
                    <span class="cl-avatar is-sm" style="--ring:rgba(255,122,122,.5)"><?= $initial($blocked) ?></span>
                    <span class="cl-row-main"><span class="cl-row-title"><?= nickname_html((string)$blocked['username'],$blocked) ?></span><small>сообщения скрыты</small></span>
                    <button type="button" class="cl-btn is-sm" data-unblock-player>Вернуть</button>
                </div>
            <?php endforeach; ?>
        </details>
    </section>

    <section class="cl-card cl-dialog">
        <div class="cl-dialog-empty" id="dialogEmpty"><?= game_icon('chat') ?><b>Выберите собеседника</b><span>Переписка откроется здесь.</span></div>
        <div id="dialogView" class="cl-dialog-view" hidden>
            <div class="cl-dialog-head">
                <button class="cl-icon-btn cl-dialog-back" type="button" data-dialog-back aria-label="К списку"><span style="transform:rotate(180deg);display:grid"><?= game_icon('arrow') ?></span></button>
                <span class="cl-dot is-on" hidden></span>
                <a id="dialogName" class="player-profile-link" href="#">Игрок</a>
                <button type="button" class="cl-btn is-sm" id="dialogGiftButton" hidden><?= game_icon('gift') ?>Подарок</button>
            </div>
            <div id="privateMessages" class="cl-messages"></div>
            <form id="privateMessageForm" class="cl-dialog-form"><input id="privateMessageInput" class="cl-input" maxlength="500" placeholder="Сообщение…" aria-label="Сообщение" autocomplete="off"><button class="cl-btn is-primary" aria-label="Отправить"><?= game_icon('arrow') ?></button></form>
        </div>
    </section>

    <div class="cl-modal" id="giftDrawer" hidden role="dialog" aria-modal="true" aria-labelledby="giftTitle">
        <div class="cl-modal-card" style="width:min(640px,100%)">
            <button type="button" class="cl-modal-close" id="giftClose" aria-label="Закрыть">×</button>
            <h2 id="giftTitle">Подарок для <span id="giftFriendName">друга</span></h2>
            <p>Подарок оплачивается костями, друг сразу получает монеты. Сегодня можно подарить ещё <?= $giftsLeft ?>.</p>
            <label class="cl-field" style="margin-bottom:14px">Пожелание (необязательно)<input id="giftMessage" class="cl-input" maxlength="180" placeholder="Удачи за столом!"></label>
            <div class="cl-gift-grid">
                <?php foreach ($giftCatalog as $gift): ?>
                <div class="cl-gift-card rarity-<?= e((string)$gift['rarity']) ?>">
                    <span class="cl-row-icon is-gold"><?= game_icon((string)$gift['icon']) ?></span>
                    <b><?= e((string)$gift['title']) ?></b>
                    <span class="cl-gift-reward"><span><?= game_icon('coins') ?>+<?= number_format((int)$gift['reward_coins'],0,',',' ') ?></span><?php if((int)$gift['reward_dice']>0): ?><span><?= game_icon('dice') ?>+<?= (int)$gift['reward_dice'] ?></span><?php endif; ?></span>
                    <button class="cl-btn is-sm is-primary is-block" type="button" data-gift-id="<?= (int)$gift['id'] ?>" <?= $giftsLeft<=0?'disabled':'' ?>><?= game_icon('dice') ?><?= (int)$gift['price_dice'] ?></button>
                </div>
                <?php endforeach; ?>
            </div>
        </div>
    </div>
</div>
<script src="<?= e(asset_url('/assets/js/friends.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/invite.js')) ?>"></script>
<?php render_footer(); ?>
