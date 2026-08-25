<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user = require_auth();
sync_user_notifications((int)$user['id']);
mark_notifications_read((int)$user['id'], ['league_reward']);
$season = current_season();
$seasonId = $season ? (int)$season['id'] : 0;
$current = league_info((int)$user['rating']);
$definitions = league_definitions();
$stmt = db()->prepare('SELECT league_key,received_at,reward_coins,reward_dice,reward_xp FROM user_league_rewards WHERE user_id = ? AND season_id = ?');
$stmt->execute([(int)$user['id'],$seasonId]);
$received = [];
foreach ($stmt->fetchAll() as $row) $received[(string)$row['league_key']] = $row;
render_header('Лиги', 'leagues');
?>
<section class="system-hero panel league-hero premium-league-hero">
    <div><span class="eyebrow">Сезонная лестница</span><h1>Лиги Poker Wars</h1><p>Каждый новый дивизион приносит монеты, кости и опыт. В новом сезоне награды лиг снова становятся доступными.</p><?php if($season): ?><a class="season-inline-link" href="<?= e(app_url('/seasons.php')) ?>"><?= game_icon('rating') ?><span><b><?= e((string)$season['name']) ?></b><small>до <?= e(date('d.m.Y',strtotime((string)$season['ends_at']))) ?></small></span><?= game_icon('arrow') ?></a><?php endif; ?></div>
    <div class="league-emblem league-<?= e($current['class']) ?>"><span><?= game_icon('league') ?></span><b><?= e($current['name']) ?></b><small><?= number_format((int)$user['rating'],0,',',' ') ?> рейтинга</small></div>
</section>
<section class="panel league-progress-panel">
    <div><span>Прогресс текущей лиги</span><b><?= e($current['name']) ?></b></div>
    <div class="league-progress"><i style="width:<?= (int)$current['progress'] ?>%"></i></div>
    <small><?= $current['next'] ? 'До «'.e($current['next']['name']).'»: '.max(0,(int)$current['next']['min']-(int)$user['rating']).' рейтинга' : 'Вы достигли высшей лиги' ?></small>
</section>
<section class="league-grid premium-league-grid">
<?php foreach ($definitions as $index => $row):
    $min = (int)$row['min_rating'];
    $next = $definitions[$index + 1] ?? null;
    $max = $next ? (int)$next['min_rating'] - 1 : null;
    $unlocked = (int)$user['rating'] >= $min;
    $claim = $received[(string)$row['league_key']] ?? null;
?>
    <article class="panel league-card league-<?= e((string)$row['css_class']) ?> <?= $current['key']===(string)$row['league_key']?'active':'' ?> <?= $unlocked?'is-unlocked':'is-locked' ?>">
        <div class="league-card-top">
            <span class="league-card-icon"><?= game_icon('league') ?><i><?= e((string)$row['icon']) ?></i></span>
            <span class="league-state"><?= $claim ? 'Награда получена' : ($unlocked && $min === 0 ? 'Стартовая лига' : ($unlocked ? 'Открыта' : 'Закрыта')) ?></span>
        </div>
        <div><small><?= $current['key']===(string)$row['league_key']?'Текущая лига':'Дивизион' ?></small><h2><?= e((string)$row['name']) ?></h2><p><?= $max===null ? 'От '.number_format($min,0,',',' ').' рейтинга' : number_format($min,0,',',' ').'–'.number_format($max,0,',',' ').' рейтинга' ?></p></div>
        <div class="league-reward-box">
            <small>Награда за повышение</small>
            <div><span><?= game_icon('coins') ?><b><?= number_format((int)$row['reward_coins'],0,',',' ') ?></b></span><span><?= game_icon('dice') ?><b><?= number_format((int)$row['reward_dice'],0,',',' ') ?></b></span><span><?= game_icon('trophy') ?><b><?= number_format((int)$row['reward_xp'],0,',',' ') ?> XP</b></span></div>
        </div>
        <?php if ($claim): ?><small class="league-received-date">Получено <?= e(date('d.m.Y', strtotime((string)$claim['received_at']))) ?></small><?php endif; ?>
    </article>
<?php endforeach; ?>
</section>
<?php render_footer(); ?>
