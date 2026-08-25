<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user = require_auth();

$leaders = db()->query(
    "SELECT id, username, nickname_color, nickname_color_secondary, nickname_color_tertiary, nickname_effect, nickname_style_id, level, rating, wins, losses,
            CASE WHEN last_seen >= DATE_SUB(NOW(), INTERVAL 5 MINUTE) THEN 1 ELSE 0 END AS online
     FROM users
     WHERE is_banned = 0
     ORDER BY rating DESC, wins DESC, id ASC
     LIMIT 100"
)->fetchAll();

$rankStmt = db()->prepare(
    'SELECT 1 + COUNT(*) FROM users
     WHERE is_banned = 0 AND
     (rating > ? OR (rating = ? AND wins > ?) OR (rating = ? AND wins = ? AND id < ?))'
);
$rankStmt->execute([(int)$user['rating'], (int)$user['rating'], (int)$user['wins'], (int)$user['rating'], (int)$user['wins'], (int)$user['id']]);
$currentRank = (int)$rankStmt->fetchColumn();
$podium = array_slice($leaders, 0, 3);

render_header('Рейтинг игроков', 'rating');
?>
<section class="rating-hero panel">
    <div>
        <span class="eyebrow">Зал славы Poker Wars</span>
        <h1>Рейтинг лучших игроков</h1>
        <p>Побеждайте за столами, повышайте рейтинг и занимайте место среди сильнейших игроков Poker Wars.</p>
    </div>
    <div class="current-rank-card">
        <small>Ваше место</small>
        <b>#<?= $currentRank ?></b>
        <?= nickname_html((string)$user['username'], $user) ?>
        <strong><?= number_format((int)$user['rating'], 0, ',', ' ') ?> рейтинга</strong>
    </div>
</section>

<?php if ($podium): ?>
<section class="rating-podium">
    <?php foreach ($podium as $index => $leader): ?>
        <article class="podium-card podium-<?= $index + 1 ?>">
            <span class="podium-medal"><?= game_icon($index === 0 ? 'trophy' : 'league') ?></span>
            <span class="podium-place">#<?= $index + 1 ?></span>
            <div class="podium-avatar"><?= game_icon('profile') ?></div>
            <h2><a class="player-profile-link" href="<?= e(app_url('/profile.php?id=' . (int)$leader['id'])) ?>"><?= nickname_html((string)$leader['username'], $leader) ?></a></h2>
            <p>Уровень <?= (int)$leader['level'] ?> · <?= (int)$leader['wins'] ?> побед</p>
            <b><?= number_format((int)$leader['rating'], 0, ',', ' ') ?></b>
        </article>
    <?php endforeach; ?>
</section>
<?php endif; ?>

<section class="panel rating-table-panel">
    <div class="section-head"><div><span class="eyebrow">Топ-100</span><h2>Таблица лидеров</h2></div><a class="btn btn-secondary btn-small" href="<?= e(app_url('/lobby.php')) ?>">Вернуться в лобби</a></div>
    <div class="rating-table">
        <div class="rating-row rating-head-row"><span>Место</span><span>Игрок</span><span>Уровень</span><span>Победы</span><span>Поражения</span><span>Рейтинг</span></div>
        <?php foreach ($leaders as $index => $leader): ?>
            <div class="rating-row <?= (int)$leader['id'] === (int)$user['id'] ? 'is-me' : '' ?>">
                <span class="rating-position">#<?= $index + 1 ?></span>
                <span class="rating-player"><i class="status-dot <?= (int)$leader['online'] === 1 ? 'online' : '' ?>"></i><a class="player-profile-link" href="<?= e(app_url('/profile.php?id=' . (int)$leader['id'])) ?>"><?= nickname_html((string)$leader['username'], $leader) ?></a></span>
                <span><?= (int)$leader['level'] ?></span>
                <span><?= (int)$leader['wins'] ?></span>
                <span><?= (int)$leader['losses'] ?></span>
                <strong><?= number_format((int)$leader['rating'], 0, ',', ' ') ?></strong>
            </div>
        <?php endforeach; ?>
    </div>
</section>
<?php render_footer(); ?>
