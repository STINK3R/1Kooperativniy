<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user=require_auth();
sync_user_notifications((int)$user['id']);
mark_notifications_read((int)$user['id'], ['season']);
$season=current_season();
$leaders=db()->query("SELECT id,username,level,rating,wins,nickname_color,nickname_color_secondary,nickname_color_tertiary,nickname_effect,nickname_style_id FROM users WHERE is_banned=0 ORDER BY rating DESC,wins DESC,id ASC LIMIT 10")->fetchAll();
$history=db()->query("SELECT s.*,(SELECT u.username FROM season_results sr JOIN users u ON u.id=sr.user_id WHERE sr.season_id=s.id ORDER BY sr.final_rank LIMIT 1) champion,(SELECT sr.final_rating FROM season_results sr WHERE sr.season_id=s.id ORDER BY sr.final_rank LIMIT 1) champion_rating FROM seasons s WHERE s.status='finished' ORDER BY s.id DESC LIMIT 8")->fetchAll();
render_header('Сезоны','seasons');
?>
<header class="cl-head">
    <div>
        <h1><?= $season ? e((string)$season['name']) : 'Сезоны' ?></h1>
        <p><?= $season ? 'В конце сезона таблица сохраняется в архив, а рейтинг сбрасывается до ' . (int)$season['reset_rating'] . '.' : 'Сезон ещё не запущен.' ?></p>
    </div>
    <?php if ($season): ?>
        <div class="cl-card cl-season-card"><small>До конца сезона</small><span class="cl-countdown" data-season-countdown data-season-end="<?= e((string)$season['ends_at']) ?>">…</span><small>завершится <?= e(date('d.m.Y', strtotime((string)$season['ends_at']))) ?></small></div>
    <?php endif; ?>
</header>
<div class="cl-cols">
    <section class="cl-card">
        <div class="cl-card-head"><h2>Лидеры сезона</h2><a class="cl-link" href="<?= e(app_url('/rating.php')) ?>">Весь рейтинг<?= game_icon('arrow') ?></a></div>
        <div class="cl-list">
            <?php foreach($leaders as $i=>$leader): ?>
                <a class="cl-row <?= (int)$leader['id']===(int)$user['id']?'is-me':'' ?>" href="<?= e(app_url('/profile.php?id='.(int)$leader['id'])) ?>">
                    <span class="cl-place <?= $i<3?'is-'.($i+1):'' ?>"><?= $i+1 ?></span>
                    <span class="cl-row-main"><span class="cl-row-title"><?= nickname_html((string)$leader['username'],$leader) ?></span><small>ур. <?= (int)$leader['level'] ?> · <?= (int)$leader['wins'] ?> побед</small></span>
                    <span class="cl-row-value"><?= number_format((int)$leader['rating'],0,',',' ') ?></span>
                </a>
            <?php endforeach; ?>
            <?php if(!$leaders): ?><div class="cl-empty"><b>Пока никого</b></div><?php endif; ?>
        </div>
    </section>
    <div class="cl-stack">
        <section class="cl-card">
            <div class="cl-card-head"><h2>Как устроен сезон</h2></div>
            <ul class="cl-rules">
                <li><span class="cl-row-icon"><?= game_icon('dice') ?></span><span><b>6 раундов</b><small>половина опыта и рейтинга</small></span></li>
                <li><span class="cl-row-icon"><?= game_icon('table') ?></span><span><b>12 раундов</b><small>полный опыт и рейтинг</small></span></li>
                <li><span class="cl-row-icon"><?= game_icon('league') ?></span><span><b>Награды лиг</b><small>открываются заново каждый сезон — <a class="cl-link" href="<?= e(app_url('/leagues.php')) ?>">лиги</a></small></span></li>
            </ul>
        </section>
        <section class="cl-card">
            <div class="cl-card-head"><h2>Прошлые сезоны</h2></div>
            <div class="cl-list">
                <?php foreach($history as $row): ?>
                    <div class="cl-row">
                        <span class="cl-row-icon is-gold"><?= game_icon('crown') ?></span>
                        <span class="cl-row-main"><b><?= e((string)($row['champion'] ?: 'Без чемпиона')) ?></b><small><?= e((string)$row['name']) ?> · <?= e(date('d.m.y',strtotime((string)$row['starts_at']))) ?>–<?= e(date('d.m.y',strtotime((string)$row['ends_at']))) ?></small></span>
                        <span class="cl-row-value"><?= number_format((int)($row['champion_rating']??0),0,',',' ') ?></span>
                    </div>
                <?php endforeach; ?>
                <?php if(!$history): ?><div class="cl-empty"><small>Архив появится после первого сезона.</small></div><?php endif; ?>
            </div>
        </section>
    </div>
</div>
<script>
(() => { const el=document.querySelector('[data-season-countdown]');if(!el||!el.dataset.seasonEnd)return;const update=()=>{const left=new Date(el.dataset.seasonEnd.replace(' ','T')).getTime()-Date.now();if(left<=0){el.textContent='Завершается';return;}const d=Math.floor(left/86400000),h=Math.floor(left%86400000/3600000),m=Math.floor(left%3600000/60000);el.textContent=(d?d+' д ':'')+String(h).padStart(2,'0')+' ч '+String(m).padStart(2,'0')+' м';};update();setInterval(update,30000);})();
</script>
<?php render_footer(); ?>
