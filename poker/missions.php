<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user = require_auth();
sync_user_notifications((int)$user['id']);
mark_notifications_read((int)$user['id'], ['daily_task']);
$tasks = daily_tasks_for_user((int)$user['id']);
$completed = count(array_filter($tasks, static fn(array $task): bool => $task['completed']));
$claimed = count(array_filter($tasks, static fn(array $task): bool => $task['claimed']));
render_header('Ежедневные задания', 'missions');
?>
<section class="system-hero panel missions-hero">
    <div><span class="eyebrow">Обновление ежедневно в 00:00</span><h1>Ежедневные задания</h1><p>Выполняйте небольшие цели, получайте монеты и редкие кости для премиального магазина.</p></div>
    <div class="system-hero-score"><small>Выполнено сегодня</small><b><?= $completed ?>/<?= count($tasks) ?></b><span>Получено наград: <?= $claimed ?></span><em class="midnight-reset" data-midnight-countdown>Обновление в 00:00</em></div>
</section>
<section class="daily-task-grid" data-daily-tasks>
<?php foreach ($tasks as $task): $percent=min(100,(int)round($task['progress']/max(1,$task['target'])*100)); ?>
<article class="panel daily-task-card <?= $task['completed'] ? 'is-complete' : '' ?> <?= $task['claimed'] ? 'is-claimed' : '' ?>">
    <span class="task-icon"><?= game_icon((string)$task['icon']) ?></span>
    <div class="task-copy"><span class="eyebrow">Ежедневная цель</span><h2><?= e($task['title']) ?></h2><p><?= e($task['description']) ?></p><div class="task-progress"><i style="width:<?= $percent ?>%"></i></div><small><?= (int)$task['progress'] ?> / <?= (int)$task['target'] ?></small></div>
    <div class="task-reward"><span>Награда</span><b><span><?= game_icon('coins') ?> +<?= number_format((int)$task['reward_coins'],0,',',' ') ?></span><?php if ((int)$task['reward_dice']>0): ?><span><?= game_icon('dice') ?> +<?= (int)$task['reward_dice'] ?></span><?php endif; ?></b>
    <button class="btn <?= $task['claimed'] ? 'btn-secondary' : 'btn-primary' ?>" data-claim-task="<?= e($task['key']) ?>" <?= !$task['completed'] || $task['claimed'] ? 'disabled' : '' ?>><?= $task['claimed'] ? 'Получено' : ($task['completed'] ? 'Забрать' : 'В процессе') ?></button></div>
</article>
<?php endforeach; ?>
</section>
<script>
(() => { const csrf=document.querySelector('meta[name="csrf-token"]').content,base=window.APP_BASE||'';document.querySelectorAll('[data-claim-task]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;try{const r=await fetch(base+'/api/daily_task_claim.php',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({task_key:button.dataset.claimTask})});const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||'Ошибка');location.reload();}catch(e){alert(e.message);button.disabled=false;}}));})();
</script>
<?php render_footer(); ?>
