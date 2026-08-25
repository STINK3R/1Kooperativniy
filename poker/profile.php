<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';

$viewer = require_auth();
$profileId = max(1, (int)($_GET['id'] ?? $viewer['id']));
$isOwn = $profileId === (int)$viewer['id'];
$error = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!$isOwn) redirect('/profile.php?id=' . $profileId);
    try {
        verify_csrf($_POST['csrf'] ?? null);
        $bio = trim((string)($_POST['bio'] ?? ''));
        if (mb_strlen($bio) > 255) throw new RuntimeException('Описание слишком длинное.');
        db()->prepare('UPDATE users SET bio=? WHERE id=?')->execute([$bio,(int)$viewer['id']]);
        current_user(true);
        flash('success','Профиль обновлён.');
        redirect('/profile.php');
    } catch (Throwable $exception) {
        $error = $exception->getMessage();
    }
}

$stmt = db()->prepare("SELECT u.*,CASE WHEN u.last_seen>=DATE_SUB(NOW(),INTERVAL 5 MINUTE) THEN 1 ELSE 0 END online FROM users u WHERE u.id=? AND u.is_banned=0 LIMIT 1");
$stmt->execute([$profileId]);
$user = $stmt->fetch();
if (!$user) {
    flash('error','Профиль игрока не найден.');
    redirect('/lobby.php');
}
if ($isOwn) $user = current_user(true) + ['online'=>1];

$league = league_info((int)$user['rating']);
$nextXp = xp_for_next_level((int)$user['level']);
$xpProgress = min(100,(int)round(((int)$user['xp']/max(1,$nextXp))*100));
$summary = profile_match_summary($profileId);
$recentMatches = profile_recent_matches($profileId,6);
$activeDiceSkin = active_dice_skin_for_user($profileId);

$stmt = db()->prepare("SELECT COUNT(*) FROM friendships WHERE status='accepted' AND (requester_id=? OR addressee_id=?)");
$stmt->execute([$profileId,$profileId]);
$friendsCount = (int)$stmt->fetchColumn();
$stmt = db()->prepare('SELECT COUNT(*) FROM friend_gifts WHERE sender_id=?');
$stmt->execute([$profileId]);
$sentGifts = (int)$stmt->fetchColumn();

$stmt = db()->prepare("SELECT ds.*,1 owned FROM user_dice_skins uds JOIN dice_skins ds ON ds.id=uds.skin_id WHERE uds.user_id=? ORDER BY (ds.id=?) DESC,ds.rarity DESC,ds.sort_order LIMIT 8");
$stmt->execute([$profileId,(int)($user['active_dice_skin_id'] ?? 0)]);
$ownedDiceSkins = $stmt->fetchAll();
$stmt = db()->prepare("SELECT nc.* FROM user_nickname_colors unc JOIN nickname_colors nc ON nc.id=unc.color_id WHERE unc.user_id=? ORDER BY (nc.id=?) DESC,nc.sort_order LIMIT 8");
$stmt->execute([$profileId,(int)($user['nickname_style_id'] ?? 0)]);
$ownedNicknameStyles = $stmt->fetchAll();
$collectionCount = count($ownedDiceSkins) + count($ownedNicknameStyles);
$achievements = profile_achievements($user,$summary,$friendsCount,$collectionCount,$sentGifts);
$achievementCompleted = count(array_filter($achievements,static fn(array $item): bool => (bool)$item['complete']));

$stmt = db()->prepare("SELECT fg.*,sender.username,sender.nickname_color,sender.nickname_color_secondary,sender.nickname_color_tertiary,sender.nickname_effect,sender.nickname_style_id FROM friend_gifts fg JOIN users sender ON sender.id=fg.sender_id WHERE fg.receiver_id=? ORDER BY fg.id DESC LIMIT 6");
$stmt->execute([$profileId]);
$receivedGifts = $stmt->fetchAll();
$hallOfFame = db()->query("SELECT id,username,level,rating,wins,nickname_color,nickname_color_secondary,nickname_color_tertiary,nickname_effect,nickname_style_id FROM users WHERE is_banned=0 ORDER BY rating DESC,wins DESC,id ASC LIMIT 3")->fetchAll();

$rankStmt = db()->prepare('SELECT 1+COUNT(*) FROM users WHERE is_banned=0 AND (rating>? OR (rating=? AND wins>?))');
$rankStmt->execute([(int)$user['rating'],(int)$user['rating'],(int)$user['wins']]);
$seasonRank = (int)$rankStmt->fetchColumn();
$season = current_season(db());
$isBlocked = !$isOwn && user_has_blocked((int)$viewer['id'],$profileId);
$friendStatus = '';
if (!$isOwn) {
    $stmt = db()->prepare("SELECT status FROM friendships WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?) LIMIT 1");
    $stmt->execute([(int)$viewer['id'],$profileId,$profileId,(int)$viewer['id']]);
    $friendStatus = (string)($stmt->fetchColumn() ?: '');
}
$userInitial = mb_strtoupper(mb_substr((string)$user['username'],0,1));
render_header($isOwn?'Мой профиль':'Профиль игрока','profile');
?>
<div class="pw-profile-page" data-profile-page data-profile-id="<?= $profileId ?>">
    <section class="panel pw-profile-hero-card league-<?= e((string)$league['class']) ?>">
        <div class="pw-profile-avatar-wrap">
            <div class="pw-profile-avatar"><b><?= e($userInitial) ?></b><i><?= (int)$user['level'] ?></i></div>
            <span class="pw-online-state <?= (int)$user['online']===1?'is-online':'' ?>"><?= (int)$user['online']===1?'Онлайн':'Не в сети' ?></span>
        </div>
        <div class="pw-profile-identity">
            <span class="eyebrow">Игрок #<?= $profileId ?> · <?= e((string)($season['name'] ?? 'Текущий сезон')) ?></span>
            <h1><?= nickname_html((string)$user['username'],$user,'pw-profile-live-name') ?></h1>
            <div class="pw-profile-name-effect"><small>Активный эффект ника</small><?= nickname_html((string)$user['username'],$user,'pw-profile-effect-preview') ?></div>
            <p><?= e((string)($user['bio'] ?: 'Игрок Poker Wars. Биография пока не заполнена.')) ?></p>
        </div>
        <div class="pw-profile-league-block">
            <span><?= game_icon('league') ?></span><small>Текущая лига</small><b><?= e((string)$league['short']) ?></b><strong><?= game_icon('sparkles') ?> <?= number_format((int)$user['rating'],0,',',' ') ?></strong><a href="<?= e(app_url('/leagues.php')) ?>">Все лиги</a>
        </div>
        <div class="pw-profile-actions">
            <?php if ($isOwn): ?>
                <a class="btn btn-primary" href="<?= e(app_url('/inventory.php')) ?>"><?= game_icon('inventory') ?> Коллекция</a>
                <a class="btn btn-secondary" href="<?= e(app_url('/shop.php?tab=dice')) ?>"><?= game_icon('shop') ?> Магазин</a>
                <button class="btn btn-ghost" type="button" data-profile-edit><?= game_icon('settings') ?> Настроить</button>
            <?php else: ?>
                <a class="btn btn-primary" href="<?= e(app_url('/friends.php?open='.$profileId)) ?>"><?= game_icon('chat') ?> Написать</a>
                <?php if ($friendStatus==='accepted'): ?><a class="btn btn-secondary" href="<?= e(app_url('/friends.php?open='.$profileId.'&gift=1')) ?>"><?= game_icon('gift') ?> Подарок</a><?php else: ?><a class="btn btn-secondary" href="<?= e(app_url('/friends.php?username='.rawurlencode((string)$user['username']))) ?>"><?= game_icon('friends') ?> Добавить</a><?php endif; ?>
                <a class="btn btn-ghost" href="<?= e(app_url('/lobby.php?mention='.rawurlencode((string)$user['username']).'#clubChat')) ?>">@ Упомянуть</a>
                <button class="btn <?= $isBlocked?'btn-secondary':'btn-danger' ?>" type="button" data-profile-block data-blocked="<?= $isBlocked?'1':'0' ?>"><?= game_icon('lock') ?> <?= $isBlocked?'Разблокировать':'В ЧС' ?></button>
            <?php endif; ?>
        </div>
        <div class="pw-profile-metrics">
            <article><span><?= game_icon('trophy') ?></span><small>Сезонный рейтинг</small><b><?= number_format((int)$user['rating'],0,',',' ') ?></b><em>Место #<?= $seasonRank ?></em></article>
            <article><span><?= game_icon('crown') ?></span><small>Победы</small><b><?= number_format((int)$summary['wins'],0,',',' ') ?></b><em>Матчей: <?= number_format((int)$summary['total'],0,',',' ') ?></em></article>
            <article><span><?= game_icon('rating') ?></span><small>Процент побед</small><b><?= e(number_format((float)$summary['win_rate'],1,',',' ')) ?>%</b><em><?= (int)$summary['losses'] ?> поражений</em></article>
            <article><span><?= game_icon('dice') ?></span><small>Любимый формат</small><b><?= (int)$summary['favorite_rounds'] ?></b><em>раундов</em></article>
            <article><span><?= game_icon('coins') ?></span><small>Выигранные банки</small><b><?= number_format((int)$summary['won_pots'],0,',',' ') ?></b><em>монет</em></article>
        </div>
        <div class="pw-profile-xp"><span><small>Опыт профиля</small><b><?= number_format((int)$user['xp'],0,',',' ') ?> / <?= number_format($nextXp,0,',',' ') ?> XP</b></span><i><u style="width:<?= $xpProgress ?>%"></u></i><strong>Уровень <?= (int)$user['level'] ?></strong></div>
    </section>

    <?php if ($isOwn): ?>
    <section class="panel pw-profile-editor" data-profile-editor hidden>
        <div><span class="eyebrow">Настройки профиля</span><h2>Коротко о себе</h2></div>
        <?php if ($error): ?><div class="alert alert-error"><?= e($error) ?></div><?php endif; ?>
        <form method="post"><?= csrf_field() ?><textarea name="bio" maxlength="255" rows="3" placeholder="Расскажите о своём стиле игры…"><?= e((string)$user['bio']) ?></textarea><button class="btn btn-primary">Сохранить</button></form>
    </section>
    <?php endif; ?>

    <div class="pw-profile-content-grid">
        <section class="panel pw-profile-achievements">
            <div class="pw-profile-section-head"><div><span class="eyebrow">Прогресс аккаунта</span><h2>Достижения <small><?= $achievementCompleted ?>/<?= count($achievements) ?></small></h2></div><a href="<?= e(app_url('/inventory.php?tab=achievements')) ?>">Посмотреть все</a></div>
            <div class="pw-achievement-grid">
                <?php foreach (array_slice($achievements,0,4) as $achievement): ?>
                    <article class="<?= $achievement['complete']?'is-complete':'' ?>"><span><?= game_icon((string)$achievement['icon']) ?></span><h3><?= e((string)$achievement['title']) ?></h3><p><?= e((string)$achievement['description']) ?></p><i><u style="width:<?= (int)$achievement['percent'] ?>%"></u></i><small><?= min((int)$achievement['value'],(int)$achievement['target']) ?> / <?= (int)$achievement['target'] ?></small></article>
                <?php endforeach; ?>
            </div>
        </section>

        <section class="panel pw-profile-matches">
            <div class="pw-profile-section-head"><div><span class="eyebrow">История игры</span><h2>Последние матчи</h2></div></div>
            <div class="pw-match-history-list">
                <?php if (!$recentMatches): ?><div class="empty-state">Завершённых матчей пока нет.</div><?php endif; ?>
                <?php foreach ($recentMatches as $match): $won=(int)$match['winner_id']===$profileId; ?>
                    <article><span class="pw-match-result <?= $won?'is-win':'is-loss' ?>"><?= $won?'П':'ПР' ?></span><div><b>vs <?= e((string)($match['opponents'] ?: 'соперник')) ?></b><small><?= (int)$match['total_rounds'] ?> раундов · <?= e((string)$match['name']) ?></small></div><strong class="<?= $won?'is-win':'is-loss' ?>"><?= $won?'Победа':'Поражение' ?></strong><em><?= number_format((int)$match['total_score'],0,',',' ') ?> оч.</em><time><?= $match['finished_at']?e(date('d.m H:i',strtotime((string)$match['finished_at']))):'—' ?></time></article>
                <?php endforeach; ?>
            </div>
        </section>

        <section class="panel pw-profile-best">
            <span class="eyebrow">Сезонный статус</span><div class="pw-profile-best-emblem"><?= game_icon('crown') ?></div><h2>Место #<?= $seasonRank ?></h2><p><?= e((string)($season['name'] ?? 'Рейтинг клуба')) ?></p><strong><?= number_format((int)$user['rating'],0,',',' ') ?> рейтинга</strong><a class="btn btn-secondary" href="<?= e(app_url('/seasons.php')) ?>">Открыть сезон</a>
        </section>

        <section class="panel pw-profile-collection pw-dice-collection">
            <div class="pw-profile-section-head"><div><span class="eyebrow">Коллекция</span><h2>Скины костей <small><?= count($ownedDiceSkins) ?></small></h2></div><a href="<?= e(app_url('/inventory.php?tab=dice')) ?>">Все скины</a></div>
            <div class="pw-mini-collection-grid">
                <?php foreach ($ownedDiceSkins as $skinRow): $skin=catalog_dice_skin($skinRow); ?>
                    <article class="rarity-<?= e((string)$skinRow['rarity']) ?> <?= (int)$skinRow['id']===(int)($user['active_dice_skin_id']??0)?'is-equipped':'' ?>"><?= dice_skin_preview_html($skin) ?><b><?= e((string)$skinRow['name']) ?></b><small><?= (int)$skinRow['id']===(int)($user['active_dice_skin_id']??0)?'Используется':e((string)$skinRow['rarity']) ?></small></article>
                <?php endforeach; ?>
                <?php if (!$ownedDiceSkins): ?><div class="empty-state">Коллекция пока пуста.</div><?php endif; ?>
            </div>
        </section>

        <section class="panel pw-profile-collection pw-nickname-collection">
            <div class="pw-profile-section-head"><div><span class="eyebrow">Персонализация</span><h2>Эффекты ника <small><?= count($ownedNicknameStyles) ?></small></h2></div><a href="<?= e(app_url('/inventory.php?tab=nicknames')) ?>">Все эффекты</a></div>
            <div class="pw-nickname-mini-grid">
                <?php foreach ($ownedNicknameStyles as $styleRow): $style=catalog_nickname_style($styleRow); ?>
                    <article class="rarity-<?= e((string)$styleRow['rarity']) ?> <?= (int)$styleRow['id']===(int)($user['nickname_style_id']??0)?'is-equipped':'' ?>" style="<?= e(nickname_style_vars($style)) ?>"><span class="<?= e(nickname_style_class($style)) ?>" style="<?= e(nickname_style_vars($style)) ?>"><?= e((string)$user['username']) ?></span><b><?= e((string)$styleRow['name']) ?></b><small><?= (int)$styleRow['id']===(int)($user['nickname_style_id']??0)?'Используется':e((string)$styleRow['rarity']) ?></small></article>
                <?php endforeach; ?>
                <?php if (!$ownedNicknameStyles): ?><div class="empty-state">Купленные эффекты появятся здесь.</div><?php endif; ?>
            </div>
        </section>

        <section class="panel pw-profile-gifts">
            <div class="pw-profile-section-head"><div><span class="eyebrow">Знаки внимания</span><h2>Подарки от друзей</h2></div><a href="<?= e(app_url('/friends.php')) ?>">Друзья</a></div>
            <div class="pw-profile-gift-list">
                <?php foreach ($receivedGifts as $gift): ?><article><span><?= game_icon('gift') ?></span><div><b><?= e((string)$gift['gift_title']) ?></b><small>от <?= nickname_html((string)$gift['username'],$gift) ?></small><?php if((string)$gift['message']!==''): ?><p>«<?= e((string)$gift['message']) ?>»</p><?php endif; ?></div><time><?= e(date('d.m',strtotime((string)$gift['created_at']))) ?></time></article><?php endforeach; ?>
                <?php if (!$receivedGifts): ?><div class="empty-state">Подарков пока нет.</div><?php endif; ?>
            </div>
        </section>

        <aside class="panel pw-profile-social-side">
            <div class="pw-profile-section-head"><div><span class="eyebrow">Топ клуба</span><h2>Зал славы</h2></div><a href="<?= e(app_url('/rating.php')) ?>">Все</a></div>
            <div class="pw-profile-hall-list"><?php foreach($hallOfFame as $index=>$leader): ?><a href="<?= e(app_url('/profile.php?id='.(int)$leader['id'])) ?>"><i><?= $index+1 ?></i><span><?= mb_strtoupper(mb_substr((string)$leader['username'],0,1)) ?></span><div><?= nickname_html((string)$leader['username'],$leader) ?><small><?= number_format((int)$leader['rating'],0,',',' ') ?> рейтинга</small></div></a><?php endforeach; ?></div>
            <div class="pw-profile-social-stats"><span><b><?= $friendsCount ?></b><small>друзей</small></span><span><b><?= $sentGifts ?></b><small>подарков</small></span><span><b><?= $collectionCount ?></b><small>предметов</small></span></div>
        </aside>
    </div>
</div>
<script src="<?= e(app_url('/assets/js/profile.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<?php render_footer(); ?>
