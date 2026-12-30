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
        $error = public_error_message($exception);
    }
}

$stmt = db()->prepare("SELECT u.*,CASE WHEN u.last_seen>=DATE_SUB(NOW(),INTERVAL 5 MINUTE) THEN 1 ELSE 0 END online FROM users u WHERE u.id=? AND u.is_banned=0 LIMIT 1");
$stmt->execute([$profileId]);
$user = $stmt->fetch();
if (!$user) {
    flash('error','Профиль игрока не найден.');
    redirect('/lobby.php');
}
if ($isOwn) {
    $user = current_user(true) + ['online'=>1];
    $user['avatar'] = avatar_refresh_own(db(), $user);
}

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
$heroCards = hero_cards_all(db());
$heroOwned = array_intersect_key(hero_user_cards(db(),$profileId),$heroCards);
$heroRarityRank = ['legendary'=>4,'epic'=>3,'rare'=>2,'common'=>1];
$heroShowcase = array_map(static fn($id) => $heroCards[$id], array_keys($heroOwned));
usort($heroShowcase, static fn($a,$b) => [$heroRarityRank[$b['rarity']]??0,$b['id']] <=> [$heroRarityRank[$a['rarity']]??0,$a['id']]);
$heroShowcase = array_slice($heroShowcase,0,6);
$isCollector = !empty($user['hero_collector_at']);
render_header($isOwn?'Мой профиль':'Профиль игрока','profile');
$equippedSkinId = (int)($user['active_dice_skin_id'] ?? 0);
$equippedStyleId = (int)($user['nickname_style_id'] ?? 0);
?>
<div data-profile-page data-profile-id="<?= $profileId ?>">
    <section class="cl-card" style="margin-bottom:18px">
        <div class="cl-profile">
            <?php $face = avatar_html($user, 'is-lg league-' . $league['class'] . ($isCollector ? ' collector-frame' : ''), (string)(int)$user['level'], $isOwn); ?>
            <?php if ($isOwn): ?><a class="cl-avatar-edit" href="<?= e(avatar_edit_url()) ?>" aria-label="Сменить фото в профиле RefSale"><?= $face ?><span class="cl-avatar-cam"><?= game_icon('camera') ?></span></a><?php else: ?><?= $face ?><?php endif; ?>
            <div>
                <div class="cl-profile-name"><h1><?= nickname_html((string)$user['username'],$user) ?></h1><?php if ($isCollector): ?><span class="collector-title">Коллекционер РефСейл</span><?php endif; ?></div>
                <div class="cl-profile-meta">
                    <span><span class="cl-dot <?= (int)$user['online']===1?'is-on':'' ?>"></span><?= (int)$user['online']===1?'в сети':'не в сети' ?></span>
                    <span class="league-<?= e((string)$league['class']) ?>"><span style="color:var(--ring);display:inline-flex"><?= game_icon('league') ?></span><?= e((string)$league['short']) ?> · <?= number_format((int)$user['rating'],0,',',' ') ?></span>
                    <span><?= game_icon('friends') ?><?= $friendsCount ?> <?= $friendsCount % 10 === 1 && $friendsCount % 100 !== 11 ? 'друг' : 'друзей' ?></span>
                </div>
                <?php if ((string)$user['bio'] !== ''): ?>
                    <p class="cl-profile-bio"><?= e((string)$user['bio']) ?></p>
                <?php elseif ($isOwn): ?>
                    <p class="cl-profile-bio is-empty">Расскажите о себе — нажмите «Изменить».</p>
                <?php endif; ?>
            </div>
            <div class="cl-profile-actions">
                <?php if ($isOwn): ?>
                    <button class="cl-btn" type="button" data-profile-edit><?= game_icon('settings') ?>Изменить</button>
                    <a class="cl-btn" href="<?= e(app_url('/inventory.php')) ?>"><?= game_icon('inventory') ?>Инвентарь</a>
                <?php else: ?>
                    <a class="cl-btn is-primary" href="<?= e(app_url('/friends.php?open='.$profileId)) ?>"><?= game_icon('chat') ?>Написать</a>
                    <?php if ($friendStatus==='accepted'): ?>
                        <a class="cl-btn" href="<?= e(app_url('/friends.php?open='.$profileId.'&gift=1')) ?>"><?= game_icon('gift') ?>Подарок</a>
                    <?php elseif ($friendStatus==='pending'): ?>
                        <span class="cl-btn" aria-disabled="true"><?= game_icon('friends') ?>Заявка отправлена</span>
                    <?php else: ?>
                        <a class="cl-btn" href="<?= e(app_url('/friends.php?username='.rawurlencode((string)$user['username']))) ?>"><?= game_icon('friends') ?>В друзья</a>
                    <?php endif; ?>
                    <details class="cl-menu">
                        <summary class="cl-btn" aria-label="Ещё действия">⋯</summary>
                        <div class="cl-menu-pop">
                            <a href="<?= e(app_url('/lobby.php?mention='.rawurlencode((string)$user['username']).'#clubChat')) ?>"><?= game_icon('chat') ?>Упомянуть в чате</a>
                            <button type="button" data-profile-block data-blocked="<?= $isBlocked?'1':'0' ?>"><?= game_icon('lock') ?><?= $isBlocked?'Разблокировать':'В чёрный список' ?></button>
                        </div>
                    </details>
                <?php endif; ?>
            </div>
        </div>
        <div class="cl-profile-xp">
            <span>Уровень <b><?= (int)$user['level'] ?></b></span>
            <span class="cl-bar"><i style="width:<?= $xpProgress ?>%"></i></span>
            <span><b><?= number_format((int)$user['xp'],0,',',' ') ?></b> / <?= number_format($nextXp,0,',',' ') ?> XP</span>
        </div>
        <div class="cl-stats" style="border-top:1px solid var(--cl-line)">
            <div class="cl-stat"><small>Место в сезоне</small><b>#<?= $seasonRank ?></b><em><?= e((string)($season['name'] ?? 'рейтинг клуба')) ?></em></div>
            <div class="cl-stat"><small>Победы</small><b><?= number_format((int)$summary['wins'],0,',',' ') ?></b><em>из <?= number_format((int)$summary['total'],0,',',' ') ?> партий</em></div>
            <div class="cl-stat"><small>Процент побед</small><b><?= e(number_format((float)$summary['win_rate'],1,',',' ')) ?>%</b><em class="cl-desk-only">любимый формат — <?= (int)$summary['favorite_rounds'] ?> раундов</em></div>
            <div class="cl-stat"><small>Выиграно в банках</small><b><?= number_format((int)$summary['won_pots'],0,',',' ') ?></b><em>монет</em></div>
        </div>
    </section>

    <?php if ($isOwn): ?>
    <section class="cl-card cl-card-pad" data-profile-editor <?= $error ? '' : 'hidden' ?> style="margin-bottom:18px">
        <form method="post" class="cl-form">
            <?= csrf_field() ?>
            <?php if ($error): ?><div class="cl-alert is-error"><?= e($error) ?></div><?php endif; ?>
            <label class="cl-field">О себе<textarea class="cl-textarea" name="bio" maxlength="255" rows="3" placeholder="Например: люблю рисковать ради покера"><?= e((string)$user['bio']) ?></textarea></label>
            <div class="cl-modal-actions" style="justify-content:flex-end"><button class="cl-btn is-ghost" type="button" data-profile-edit style="flex:none">Отмена</button><button class="cl-btn is-primary" style="flex:none">Сохранить</button></div>
        </form>
    </section>
    <?php endif; ?>

    <div class="cl-cols-2">
        <section class="cl-card">
            <div class="cl-card-head"><h2>Последние партии</h2></div>
            <div class="cl-list cl-matches">
                <?php foreach ($recentMatches as $match): $won=(int)$match['winner_id']===$profileId; ?>
                    <div class="cl-row">
                        <span class="cl-match-result <?= $won?'is-win':'is-loss' ?>" title="<?= $won?'Победа':'Поражение' ?>"><?= $won?game_icon('crown'):'✕' ?></span>
                        <span class="cl-row-main"><b>против <?= e((string)($match['opponents'] ?: 'соперника')) ?></b><small><?= (int)$match['total_rounds'] ?> раундов · <?= e((string)$match['name']) ?></small></span>
                        <span class="cl-row-end" style="display:grid;justify-items:end;gap:0"><span class="cl-row-value"><?= number_format((int)$match['total_score'],0,',',' ') ?> оч.</span><small class="cl-muted" style="font-size:12px"><?= $match['finished_at']?e(date('d.m H:i',strtotime((string)$match['finished_at']))):'—' ?></small></span>
                    </div>
                <?php endforeach; ?>
                <?php if (!$recentMatches): ?><div class="cl-empty"><?= game_icon('dice') ?><b>Партий пока нет</b><small>Сыгранные партии появятся здесь.</small></div><?php endif; ?>
            </div>
        </section>

        <section class="cl-card">
            <div class="cl-card-head"><h2>Достижения <small><?= $achievementCompleted ?> из <?= count($achievements) ?></small></h2><?php if ($isOwn): ?><a class="cl-link" href="<?= e(app_url('/inventory.php?tab=achievements')) ?>">Все<?= game_icon('arrow') ?></a><?php endif; ?></div>
            <div class="cl-list">
                <?php foreach (array_slice($achievements,0,4) as $achievement): ?>
                    <div class="cl-row cl-achv <?= $achievement['complete']?'is-complete':'' ?>">
                        <span class="cl-row-icon is-tone" style="--tone:<?= icon_tone((string)$achievement['icon']) ?>"><?= game_icon((string)$achievement['icon']) ?></span>
                        <span class="cl-achv-main"><b><?= e((string)$achievement['title']) ?></b><p><?= e((string)$achievement['description']) ?></p><span class="cl-bar is-gold"><i style="width:<?= (int)$achievement['percent'] ?>%"></i></span></span>
                        <span class="cl-achv-count"><?= min((int)$achievement['value'],(int)$achievement['target']) ?>/<?= (int)$achievement['target'] ?></span>
                    </div>
                <?php endforeach; ?>
            </div>
        </section>

        <section class="cl-card">
            <div class="cl-card-head"><h2>Коллекция <small><?= $collectionCount ?></small></h2><?php if ($isOwn): ?><a class="cl-link" href="<?= e(app_url('/inventory.php')) ?>">Инвентарь<?= game_icon('arrow') ?></a><?php endif; ?></div>
            <div class="cl-card-body">
                <?php if (!$ownedDiceSkins && !$ownedNicknameStyles): ?>
                    <div class="cl-empty" style="padding:18px 0"><?= game_icon('inventory') ?><b>Коллекция пуста</b><?php if ($isOwn): ?><small>Скины костей и эффекты ника — в <a class="cl-link" href="<?= e(app_url('/shop.php?tab=dice')) ?>">магазине</a>.</small><?php endif; ?></div>
                <?php else: ?>
                    <div class="cl-shelf">
                        <?php foreach ($ownedDiceSkins as $skinRow): $skin=catalog_dice_skin($skinRow); ?>
                            <div class="cl-shelf-item rarity-<?= e((string)$skinRow['rarity']) ?> <?= (int)$skinRow['id']===$equippedSkinId?'is-equipped':'' ?>" title="<?= e((string)$skinRow['name']) ?>"><?= dice_skin_preview_html($skin) ?><b><?= e((string)$skinRow['name']) ?></b></div>
                        <?php endforeach; ?>
                        <?php foreach ($ownedNicknameStyles as $styleRow): $style=catalog_nickname_style($styleRow); ?>
                            <div class="cl-shelf-item rarity-<?= e((string)$styleRow['rarity']) ?> <?= (int)$styleRow['id']===$equippedStyleId?'is-equipped':'' ?>" title="<?= e((string)$styleRow['name']) ?>"><span class="cl-shelf-nick"><span class="<?= e(nickname_style_class($style)) ?>" style="<?= e(nickname_style_vars($style)) ?>"><?= e((string)$user['username']) ?></span></span><b><?= e((string)$styleRow['name']) ?></b></div>
                        <?php endforeach; ?>
                    </div>
                <?php endif; ?>
            </div>
        </section>

        <?php $trophies = tournament_trophies(db(), $profileId); if ($trophies): $tWins = count(array_filter($trophies, static fn($t) => (int)$t['place'] === 1)); ?>
        <section class="cl-card">
            <div class="cl-card-head"><h2>Трофеи <small><?= $tWins ?> <?= $tWins === 1 ? 'победа' : (($tWins % 10 >= 2 && $tWins % 10 <= 4 && ($tWins % 100 < 12 || $tWins % 100 > 14)) ? 'победы' : 'побед') ?> в турнирах</small></h2><a class="cl-link" href="<?= e(app_url('/tournaments.php?tab=archive')) ?>">Архив<?= game_icon('arrow') ?></a></div>
            <div class="tn-trophies">
                <?php foreach (array_slice($trophies, 0, 8) as $trophy): $place = (int)$trophy['place']; $tier = $place === 1 ? 'gold' : ($place === 2 ? 'silver' : ($place === 3 ? 'bronze' : 'plain')); ?>
                    <a class="tn-trophy is-<?= $tier ?>" href="<?= e(app_url('/tournament.php?id=' . (int)$trophy['id'])) ?>" title="<?= e((string)$trophy['title']) ?>">
                        <span class="tn-trophy-cup"><?= game_icon($place === 1 ? 'crown' : 'trophy') ?></span>
                        <b><?= e(tournament_place_label($place)) ?></b>
                        <small><?= e((string)$trophy['title']) ?></small>
                        <em><?= e(date('d.m.Y', strtotime((string)$trophy['finished_at']))) ?><?= (int)$trophy['prize_coins'] > 0 ? ' · +' . number_format((int)$trophy['prize_coins'], 0, ',', ' ') : '' ?></em>
                        <?php if ((string)($trophy['prize_item'] ?? '') !== ''): ?><em class="tn-trophy-gift"><?= game_icon('gift') ?><?= e((string)$trophy['prize_item']) ?></em><?php endif; ?>
                    </a>
                <?php endforeach; ?>
            </div>
        </section>
        <?php endif; ?>

        <section class="cl-card">
            <div class="cl-card-head"><h2>Карты героев <small><?= count($heroOwned) ?> из <?= count($heroCards) ?></small></h2><a class="cl-link" href="<?= e(app_url('/collection.php' . ($isOwn ? '' : '?user=' . $profileId))) ?>">Вся коллекция<?= game_icon('arrow') ?></a></div>
            <div class="cl-card-body">
                <?php if (!$heroShowcase): ?>
                    <div class="cl-empty" style="padding:18px 0"><?= game_icon('cards') ?><b>Карт пока нет</b><?php if ($isOwn): ?><small>Первый пак уже ждёт в <a class="cl-link" href="<?= e(app_url('/collection.php')) ?>">коллекции</a>.</small><?php endif; ?></div>
                <?php else: ?>
                    <div class="cl-hero-shelf"><?php foreach ($heroShowcase as $card) echo hero_card_html($card); ?></div>
                <?php endif; ?>
            </div>
        </section>

        <section class="cl-card<?= $receivedGifts ? '' : ' is-empty-section' ?>">
            <div class="cl-card-head"><h2>Подарки</h2><?php if ($isOwn): ?><a class="cl-link" href="<?= e(app_url('/inventory.php?tab=gifts')) ?>">Все<?= game_icon('arrow') ?></a><?php endif; ?></div>
            <div class="cl-list">
                <?php foreach ($receivedGifts as $gift): ?>
                    <div class="cl-row cl-gift-row">
                        <span class="cl-row-icon is-gold"><?= game_icon('gift') ?></span>
                        <span class="cl-row-main"><b><?= e((string)$gift['gift_title']) ?></b><span class="cl-row-sub">от <?= nickname_html((string)$gift['username'],$gift) ?></span><?php if((string)$gift['message']!==''): ?><p>«<?= e((string)$gift['message']) ?>»</p><?php endif; ?></span>
                        <small class="cl-muted"><?= e(date('d.m',strtotime((string)$gift['created_at']))) ?></small>
                    </div>
                <?php endforeach; ?>
                <?php if (!$receivedGifts): ?><div class="cl-empty"><?= game_icon('gift') ?><b>Подарков пока нет</b><small>Друзья могут дарить подарки из раздела «Друзья».</small></div><?php endif; ?>
            </div>
        </section>
    </div>
</div>
<script src="<?= e(asset_url('/assets/js/dice3d.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/profile.js')) ?>"></script>
<?php render_footer(); ?>
