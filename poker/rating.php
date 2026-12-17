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
$initial = static fn(array $row): string => e(mb_strtoupper(mb_substr((string)$row['username'], 0, 1)));
?>
<header class="cl-head">
    <div>
        <h1>Рейтинг</h1>
        <p class="cl-head-desc">Сто сильнейших игроков клуба. Рейтинг растёт за победы за столом.</p>
    </div>
    <div class="cl-head-actions"><span class="cl-tag is-gold" style="height:34px;padding:0 14px;font-size:14px">Ваше место #<?= $currentRank ?> · <?= number_format((int)$user['rating'], 0, ',', ' ') ?></span></div>
</header>

<?php if (count($podium) === 3): ?>
<section class="cl-podium">
    <?php foreach ($podium as $index => $leader): $lg = league_info((int)$leader['rating']); ?>
        <a href="<?= e(app_url('/profile.php?id=' . (int)$leader['id'])) ?>">
            <span class="cl-place is-<?= $index + 1 ?>"><?= $index + 1 ?></span>
            <span class="cl-avatar league-<?= e((string)$lg['class']) ?>" style="<?= avatar_style((string)$leader['username']) ?>"><?= $initial($leader) ?><i><?= (int)$leader['level'] ?></i></span>
            <?= nickname_html((string)$leader['username'], $leader) ?>
            <small><?= (int)$leader['wins'] ?> побед</small>
            <strong><?= number_format((int)$leader['rating'], 0, ',', ' ') ?></strong>
        </a>
    <?php endforeach; ?>
</section>
<?php endif; ?>

<section class="cl-card">
    <div class="cl-table-head"><span>#</span><span>Игрок</span><span>Уровень</span><span>Победы / пор.</span><span>Рейтинг</span></div>
    <?php foreach ($leaders as $index => $leader): ?>
        <a class="cl-rank-row <?= (int)$leader['id'] === (int)$user['id'] ? 'is-me' : '' ?>" href="<?= e(app_url('/profile.php?id=' . (int)$leader['id'])) ?>">
            <span><span class="cl-place <?= $index < 3 ? 'is-' . ($index + 1) : '' ?>"><?= $index + 1 ?></span></span>
            <span class="cl-rank-player"><span class="cl-dot <?= (int)$leader['online'] === 1 ? 'is-on' : '' ?>" title="<?= (int)$leader['online'] === 1 ? 'в сети' : 'не в сети' ?>"></span><?= nickname_html((string)$leader['username'], $leader) ?></span>
            <span><?= (int)$leader['level'] ?></span>
            <span class="cl-wl"><span class="cl-plus"><?= (int)$leader['wins'] ?></span> / <span class="cl-minus"><?= (int)$leader['losses'] ?></span></span>
            <span><?= number_format((int)$leader['rating'], 0, ',', ' ') ?></span>
        </a>
    <?php endforeach; ?>
    <?php if (!$leaders): ?><div class="cl-empty"><b>Рейтинг пока пуст</b></div><?php endif; ?>
</section>
<?php render_footer(); ?>
