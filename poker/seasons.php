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
<section class="system-hero panel season-hero-luxury">
    <div><span class="eyebrow">Рейтинговый цикл</span><h1><?= $season?e((string)$season['name']):'Сезоны Poker Wars' ?></h1><p>Соревнуйтесь за место в сезонном рейтинге. После завершения цикла итоговая таблица сохраняется, а рейтинг игроков сбрасывается до заданного значения.</p><a class="btn btn-secondary" href="<?= e(app_url('/leagues.php')) ?>">Открыть награды лиг</a></div>
    <div class="season-orbit"><span><?= game_icon('rating') ?></span><small><?= $season?'До завершения':'Статус' ?></small><b data-season-countdown data-season-end="<?= $season?e((string)$season['ends_at']):'' ?>"><?= $season?'Расчёт…':'Отключены' ?></b><em><?= $season?'Сброс до '.(int)$season['reset_rating'].' рейтинга':'Администратор ещё не запустил сезон' ?></em></div>
</section>
<section class="season-dashboard-grid">
    <article class="panel season-leaderboard-panel"><div class="section-head compact"><div><span class="eyebrow">Текущий сезон</span><h2>Топ игроков</h2></div><a href="<?= e(app_url('/rating.php')) ?>">Весь рейтинг →</a></div><div class="season-leader-list"><?php foreach($leaders as$i=>$leader): ?><a href="<?= e(app_url('/profile.php?id='.(int)$leader['id'])) ?>"><span class="leader-place place-<?= $i+1 ?>"><?= $i+1 ?></span><span class="season-leader-avatar"><?= game_icon($i<3?'trophy':'profile') ?></span><div><?= nickname_html((string)$leader['username'],$leader) ?><small>Уровень <?= (int)$leader['level'] ?> · <?= (int)$leader['wins'] ?> побед</small></div><b><?= number_format((int)$leader['rating'],0,',',' ') ?></b></a><?php endforeach; ?></div></article>
    <article class="panel season-rules-card"><span class="eyebrow">Правила сезона</span><h2>Каждый бросок влияет на рейтинг</h2><div class="season-rule-row"><span><?= game_icon('dice') ?></span><div><b>6 раундов</b><small>Половина опыта и изменения рейтинга</small></div></div><div class="season-rule-row"><span><?= game_icon('table') ?></span><div><b>12 раундов</b><small>Полные рейтинговые и опытные награды</small></div></div><div class="season-rule-row"><span><?= game_icon('league') ?></span><div><b>Награды лиг</b><small>В каждом сезоне их можно открыть заново</small></div></div><div class="season-rule-row"><span><?= game_icon('trophy') ?></span><div><b>Архив чемпионов</b><small>Лучшие результаты сохраняются навсегда</small></div></div></article>
</section>
<section class="panel season-history-panel"><div class="section-head"><div><span class="eyebrow">Зал чемпионов</span><h2>Прошлые сезоны</h2></div></div><div class="season-history-grid"><?php foreach($history as$row): ?><article><span><?= game_icon('crown') ?></span><small><?= e((string)$row['name']) ?></small><h3><?= e((string)($row['champion']?:'Без чемпиона')) ?></h3><b><?= number_format((int)($row['champion_rating']??0),0,',',' ') ?> рейтинга</b><em><?= e(date('d.m.Y',strtotime((string)$row['starts_at']))) ?> — <?= e(date('d.m.Y',strtotime((string)$row['ends_at']))) ?></em></article><?php endforeach; ?><?php if(!$history): ?><div class="empty-state">История появится после завершения первого сезона.</div><?php endif; ?></div></section>
<script>
(() => { const el=document.querySelector('[data-season-countdown]');if(!el||!el.dataset.seasonEnd)return;const update=()=>{const left=new Date(el.dataset.seasonEnd.replace(' ','T')).getTime()-Date.now();if(left<=0){el.textContent='Завершается';return;}const d=Math.floor(left/86400000),h=Math.floor(left%86400000/3600000),m=Math.floor(left%3600000/60000);el.textContent=d+'д '+String(h).padStart(2,'0')+'ч '+String(m).padStart(2,'0')+'м';};update();setInterval(update,30000);})();
</script>
<?php render_footer(); ?>
