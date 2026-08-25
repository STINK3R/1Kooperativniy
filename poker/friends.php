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
$stmt = db()->prepare("SELECT fg.*,u.username FROM friend_gifts fg JOIN users u ON u.id=fg.sender_id WHERE fg.receiver_id=? ORDER BY fg.id DESC LIMIT 6");
$stmt->execute([$uid]);
$receivedGifts = $stmt->fetchAll();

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
?>
<section class="panel pw-social-hero">
    <div><span class="eyebrow">Poker Wars Social Club</span><h1>Друзья и диалоги</h1><p>Личные сообщения, клубные подарки, заявки и приватность в одном центре.</p></div>
    <div class="pw-social-metrics"><article><?= game_icon('friends') ?><span><b><?= count($friends) ?></b><small>друзей</small></span></article><article><?= game_icon('profile') ?><span><b><?= $onlineFriends ?></b><small>сейчас онлайн</small></span></article><article><?= game_icon('chat') ?><span><b><?= $unreadDialogs ?></b><small>непрочитано</small></span></article><article><?= game_icon('gift') ?><span><b><?= max(0,$giftDailyLimit-$sentToday) ?></b><small>подарков осталось</small></span></article></div>
</section>
<div class="friends-layout pw-social-layout" data-friends>
    <section class="panel friends-list-panel">
        <div class="section-head"><div><span class="eyebrow">Social Hub 2026</span><h1>Друзья и сообщения</h1><p>Общайтесь, отправляйте подарки и управляйте приватностью.</p></div></div>
        <form id="addFriendForm" class="inline-form"><input name="username" maxlength="24" placeholder="Ник игрока" value="<?= e((string)($_GET['username'] ?? '')) ?>" required><button class="btn btn-primary">Добавить</button></form>

        <?php if ($requests): ?>
            <h2 class="subheading">Входящие заявки <span class="count-badge"><?= count($requests) ?></span></h2>
            <div class="request-list">
                <?php foreach ($requests as $request): ?>
                    <article class="friend-row" data-request-id="<?= (int)$request['friendship_id'] ?>">
                        <div class="avatar-small"><?= game_icon('profile') ?></div><div><?= nickname_html((string)$request['username'], $request) ?><span>Ур. <?= (int)$request['level'] ?> · рейтинг <?= (int)$request['rating'] ?></span></div>
                        <div class="row-actions"><button class="btn btn-primary btn-small" data-friend-action="accept">Принять</button><button class="btn btn-ghost btn-small" data-friend-action="decline">Отклонить</button></div>
                    </article>
                <?php endforeach; ?>
            </div>
        <?php endif; ?>

        <?php if ($recentDialogs): ?>
            <h2 class="subheading">Недавние диалоги <span class="count-badge"><?= count($recentDialogs) ?></span></h2>
            <div class="friend-list recent-dialog-list">
                <?php foreach ($recentDialogs as $dialog): $online = $dialog['last_seen'] && strtotime((string)$dialog['last_seen']) >= time()-300; ?>
                    <article class="friend-row selectable" <?= $openId === (int)$dialog['id'] ? 'data-auto-open="1"' : '' ?> data-can-gift="0" data-friend-id="<?= (int)$dialog['id'] ?>" data-friend-name="<?= e((string)$dialog['username']) ?>" data-friend-primary="<?= e(safe_nickname_color($dialog['nickname_color'] ?? '#F7F4EA')) ?>" data-friend-secondary="<?= e(safe_nickname_color($dialog['nickname_color_secondary'] ?? '#F7F4EA')) ?>" data-friend-tertiary="<?= e(safe_nickname_color($dialog['nickname_color_tertiary'] ?? '#F7F4EA')) ?>" data-friend-effect="<?= e(safe_nickname_effect($dialog['nickname_effect'] ?? 'solid')) ?>">
                        <div class="avatar-small"><?= game_icon('chat') ?></div>
                        <div><b><?= nickname_html((string)$dialog['username'],$dialog) ?> <?php if((int)$dialog['unread']>0): ?><i class="unread-badge"><?= min(99,(int)$dialog['unread']) ?></i><?php endif; ?></b><span><i class="status-dot <?= $online?'online':'' ?>"></i><?= $online?'в сети':'не в сети' ?> · личный диалог</span></div>
                    </article>
                <?php endforeach; ?>
            </div>
        <?php endif; ?>

        <?php if ($quickDialog): ?>
            <h2 class="subheading">Быстрый диалог</h2>
            <div class="friend-list quick-dialog-list">
                <article class="friend-row selectable quick-dialog-row" data-auto-open="1" data-can-gift="0" data-friend-id="<?= (int)$quickDialog['id'] ?>" data-friend-name="<?= e((string)$quickDialog['username']) ?>" data-friend-primary="<?= e(safe_nickname_color($quickDialog['nickname_color'] ?? '#F7F4EA')) ?>" data-friend-secondary="<?= e(safe_nickname_color($quickDialog['nickname_color_secondary'] ?? '#F7F4EA')) ?>" data-friend-tertiary="<?= e(safe_nickname_color($quickDialog['nickname_color_tertiary'] ?? '#F7F4EA')) ?>" data-friend-effect="<?= e(safe_nickname_effect($quickDialog['nickname_effect'] ?? 'solid')) ?>">
                    <div class="avatar-small"><?= game_icon('chat') ?></div>
                    <div><b><?= nickname_html((string)$quickDialog['username'],$quickDialog) ?></b><span>Личный диалог · ур. <?= (int)$quickDialog['level'] ?></span></div>
                    <a class="btn btn-ghost btn-small" href="<?= e(app_url('/profile.php?id='.(int)$quickDialog['id'])) ?>">Профиль</a>
                </article>
            </div>
        <?php endif; ?>

        <h2 class="subheading">Мои друзья <span class="count-badge"><?= count($friends) ?></span></h2>
        <div class="friend-list">
            <?php if (!$friends): ?><div class="empty-state">Список друзей пока пуст.</div><?php endif; ?>
            <?php foreach ($friends as $friend): $online = $friend['last_seen'] && strtotime($friend['last_seen']) >= time()-300; ?>
                <article class="friend-row selectable" <?= $openId === (int)$friend['id'] ? 'data-auto-open="1"' : '' ?> <?= $autoGift && $openId === (int)$friend['id'] ? 'data-auto-gift="1"' : '' ?> data-can-gift="1" data-friend-id="<?= (int)$friend['id'] ?>" data-friend-name="<?= e($friend['username']) ?>" data-friend-primary="<?= e(safe_nickname_color($friend['nickname_color'] ?? '#F7F4EA')) ?>" data-friend-secondary="<?= e(safe_nickname_color($friend['nickname_color_secondary'] ?? '#F7F4EA')) ?>" data-friend-tertiary="<?= e(safe_nickname_color($friend['nickname_color_tertiary'] ?? '#F7F4EA')) ?>" data-friend-effect="<?= e(safe_nickname_effect($friend['nickname_effect'] ?? 'solid')) ?>" data-friendship-id="<?= (int)$friend['friendship_id'] ?>">
                    <div class="avatar-small"><?= game_icon('profile') ?></div>
                    <div><b><?= nickname_html((string)$friend['username'], $friend) ?> <?php if ((int)$friend['unread'] > 0): ?><i class="unread-badge"><?= (int)$friend['unread'] ?></i><?php endif; ?></b><span><i class="status-dot <?= $online ? 'online' : '' ?>"></i><?= $online ? 'в сети' : 'не в сети' ?> · ур. <?= (int)$friend['level'] ?></span></div>
                    <div class="friend-row-actions"><button class="btn btn-gold btn-small" data-send-gift><?= game_icon('gift') ?> Подарок</button><button class="btn btn-ghost btn-small" data-remove-friend>Удалить</button></div>
                </article>
            <?php endforeach; ?>
        </div>
        <div class="blocked-users-panel">
            <div class="blocked-users-head"><div><span class="eyebrow">Приватность</span><h2>Чёрный список</h2></div><span class="count-badge"><?= count($blockedUsers) ?></span></div>
            <?php if (!$blockedUsers): ?><p class="muted">Заблокированных игроков нет.</p><?php else: ?><div class="blocked-user-list"><?php foreach($blockedUsers as $blocked): ?><article data-blocked-user-id="<?= (int)$blocked['id'] ?>"><span class="avatar-small"><?= game_icon('lock') ?></span><div><?= nickname_html((string)$blocked['username'],$blocked) ?><small>Сообщения скрыты, личная переписка отключена</small></div><button type="button" class="btn btn-ghost btn-small" data-unblock-player>Разблокировать</button></article><?php endforeach; ?></div><?php endif; ?>
        </div>
    </section>
    <section class="panel dialog-panel">
        <div class="dialog-empty" id="dialogEmpty"><span><?= game_icon('chat') ?></span><h2>Выберите друга</h2><p>Здесь откроется личная переписка.</p></div>
        <div id="dialogView" hidden>
            <div class="dialog-head"><div><span class="online-dot"></span><a id="dialogName" class="player-profile-link" href="#">Игрок</a></div><button type="button" class="btn btn-gold btn-small" id="dialogGiftButton" hidden><?= game_icon('gift') ?> Отправить подарок</button></div>
            <div id="privateMessages" class="private-messages"></div>
            <form id="privateMessageForm" class="chat-form"><input id="privateMessageInput" maxlength="500" placeholder="Написать сообщение…"><button class="btn btn-primary" aria-label="Отправить"><?= game_icon('arrow') ?></button></form>
        </div>
        <div class="gift-drawer" id="giftDrawer" hidden>
            <div class="gift-drawer-head"><div><span class="eyebrow">Клубные подарки</span><h2>Подарок для <b id="giftFriendName">друга</b></h2></div><button type="button" class="gift-close" id="giftClose">×</button></div>
            <p>Стоимость списывается в костях. Получатель сразу получает награду и уведомление.</p>
            <div class="gift-catalog-grid">
                <?php foreach ($giftCatalog as $gift): ?>
                <article class="gift-card rarity-<?= e((string)$gift['rarity']) ?>"><span class="gift-card-icon"><?= game_icon((string)$gift['icon']) ?></span><small><?= e(strtoupper((string)$gift['rarity'])) ?></small><h3><?= e((string)$gift['title']) ?></h3><p><?= e((string)$gift['description']) ?></p><div class="gift-reward"><span><?= game_icon('coins') ?> +<?= number_format((int)$gift['reward_coins'],0,',',' ') ?></span><?php if((int)$gift['reward_dice']>0): ?><span><?= game_icon('dice') ?> +<?= (int)$gift['reward_dice'] ?></span><?php endif; ?></div><button class="btn btn-primary btn-wide" data-gift-id="<?= (int)$gift['id'] ?>">Отправить за <?= (int)$gift['price_dice'] ?> ◆</button></article>
                <?php endforeach; ?>
            </div>
            <label>Сообщение к подарку<input id="giftMessage" maxlength="180" placeholder="Удачи за столом!"></label>
        </div>
    </section>
</div>
<?php if ($receivedGifts): ?><section class="panel received-gifts"><div class="section-head"><div><span class="eyebrow">Коллекция внимания</span><h2>Недавние подарки</h2></div></div><div class="received-gift-row"><?php foreach($receivedGifts as $gift): ?><article><?= game_icon('gift') ?><div><b><?= e((string)$gift['gift_title']) ?></b><span>от <?= e((string)$gift['username']) ?> · <?= date('d.m H:i',strtotime((string)$gift['created_at'])) ?></span><?php if((string)$gift['message']!==''): ?><small>«<?= e((string)$gift['message']) ?>»</small><?php endif; ?></div></article><?php endforeach; ?></div></section><?php endif; ?>
<script src="<?= e(app_url('/assets/js/friends.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<?php render_footer(); ?>
