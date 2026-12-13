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
$leagueMark = static function (array $row): string {
    $icon = (string)($row['icon'] ?? '');
    return preg_match('/^[a-z_-]+$/', $icon) ? game_icon($icon) : e($icon !== '' ? $icon : '◆');
};
$currentRow = null;
foreach ($definitions as $row) if ((string)$row['league_key'] === $current['key']) $currentRow = $row;
?>
<header class="cl-head">
    <div>
        <h1>Лиги</h1>
        <p class="cl-head-desc">Повышение лиги приносит монеты, кости и опыт. В каждом сезоне награды можно получить заново.</p>
    </div>
    <?php if($season): ?><div class="cl-head-actions"><a class="cl-btn" href="<?= e(app_url('/seasons.php')) ?>"><?= game_icon('calendar') ?><?= e((string)$season['name']) ?> · до <?= e(date('d.m', strtotime((string)$season['ends_at']))) ?></a></div><?php endif; ?>
</header>

<section class="cl-card cl-league-now league-<?= e($current['class']) ?>" style="margin-bottom:18px">
    <span class="cl-league-badge"><?= $currentRow ? $leagueMark($currentRow) : game_icon('league') ?></span>
    <div>
        <h2><?= e($current['name']) ?></h2>
        <p>Ваш рейтинг: <b style="color:var(--cl-text)"><?= number_format((int)$user['rating'],0,',',' ') ?></b></p>
        <span class="cl-bar" style="max-width:460px"><i style="width:<?= (int)$current['progress'] ?>%"></i></span>
        <p><?= $current['next'] ? 'Следующая — ' . e($current['next']['name']) . ': ещё ' . number_format(max(0,(int)$current['next']['min']-(int)$user['rating']),0,',',' ') . ' рейтинга' : 'Это высшая лига' ?></p>
    </div>
</section>

<section class="cl-card">
    <div class="cl-list">
    <?php foreach ($definitions as $index => $row):
        $min = (int)$row['min_rating'];
        $next = $definitions[$index + 1] ?? null;
        $max = $next ? (int)$next['min_rating'] - 1 : null;
        $unlocked = (int)$user['rating'] >= $min;
        $claim = $received[(string)$row['league_key']] ?? null;
        $isCurrent = $current['key'] === (string)$row['league_key'];
        $hasReward = (int)$row['reward_coins'] + (int)$row['reward_dice'] + (int)$row['reward_xp'] > 0;
    ?>
        <div class="cl-league-row league-<?= e((string)$row['css_class']) ?> <?= $isCurrent?'is-current':'' ?> <?= $unlocked?'':'is-locked' ?>">
            <span class="cl-league-badge is-sm"><?= $leagueMark($row) ?></span>
            <span class="cl-row-main"><b><?= e((string)$row['name']) ?></b><small><?= $max===null ? 'от '.number_format($min,0,',',' ') : number_format($min,0,',',' ').'–'.number_format($max,0,',',' ') ?> рейтинга</small></span>
            <span class="cl-rewards"><?php if ($hasReward): ?><span class="is-coin"><?= game_icon('coins') ?><?= number_format((int)$row['reward_coins'],0,',',' ') ?></span><span class="is-dice"><?= game_icon('dice') ?><?= number_format((int)$row['reward_dice'],0,',',' ') ?></span><span><?= number_format((int)$row['reward_xp'],0,',',' ') ?> XP</span><?php else: ?><span>без награды</span><?php endif; ?></span>
            <span><?php if ($isCurrent): ?><span class="cl-tag is-gold">Вы здесь</span><?php elseif ($claim): ?><span class="cl-tag is-green">Получено <?= e(date('d.m', strtotime((string)$claim['received_at']))) ?></span><?php elseif (!$unlocked): ?><span class="cl-tag"><?= game_icon('lock') ?>Закрыта</span><?php endif; ?></span>
        </div>
    <?php endforeach; ?>
    </div>
</section>
<?php render_footer(); ?>
