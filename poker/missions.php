<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user = require_auth();
sync_user_notifications((int)$user['id']);
mark_notifications_read((int)$user['id'], ['daily_task']);
$tasks = daily_tasks_for_user((int)$user['id']);
// Сначала награды, которые можно забрать, потом задания в работе, полученные — в конце.
$taskOrder = static fn(array $t): int => $t['claimed'] ? 2 : ($t['completed'] ? 0 : 1);
$taskIndex = array_flip(array_keys($tasks));
uksort($tasks, static fn($a, $b) => [$taskOrder($tasks[$a]), $taskIndex[$a]] <=> [$taskOrder($tasks[$b]), $taskIndex[$b]]);
$completed = count(array_filter($tasks, static fn(array $task): bool => $task['completed']));
$claimed = count(array_filter($tasks, static fn(array $task): bool => $task['claimed']));
render_header('Ежедневные задания', 'missions');
?>
<header class="cl-head">
    <div>
        <h1>Задания</h1>
        <p>Выполнено <?= $completed ?> из <?= count($tasks) ?><span class="cl-head-desc">. Новые задания — каждый день в 00:00.</span></p>
    </div>
    <div class="cl-head-actions"><span class="cl-tag" style="height:34px;padding:0 14px;font-size:13.5px" data-midnight-countdown>Обновление в 00:00</span></div>
</header>
<section class="cl-card">
    <div class="cl-list" data-daily-tasks>
    <?php foreach ($tasks as $task): $percent=min(100,(int)round($task['progress']/max(1,$task['target'])*100)); $ready=$task['completed'] && !$task['claimed']; ?>
        <div class="cl-task <?= $ready ? 'is-ready' : '' ?> <?= $task['claimed'] ? 'is-claimed' : '' ?>">
            <span class="cl-row-icon is-tone" style="--tone:<?= icon_tone((string)$task['icon']) ?>"><?= game_icon((string)$task['icon']) ?></span>
            <div class="cl-task-main">
                <b><?= e($task['title']) ?></b>
                <p><?= e($task['description']) ?></p>
                <div class="cl-task-progress"><span class="cl-bar is-gold"><i style="width:<?= $percent ?>%"></i></span><span><?= min((int)$task['progress'],(int)$task['target']) ?> / <?= (int)$task['target'] ?></span></div>
            </div>
            <div class="cl-task-end">
                <span class="cl-task-reward"><span class="is-coin"><?= game_icon('coins') ?>+<?= number_format((int)$task['reward_coins'],0,',',' ') ?></span><?php if ((int)$task['reward_dice']>0): ?><span class="is-dice"><?= game_icon('dice') ?>+<?= (int)$task['reward_dice'] ?></span><?php endif; ?></span>
                <?php if ($task['claimed']): ?><span class="cl-btn is-sm is-done">Получено</span>
                <?php elseif ($task['completed']): ?><button class="cl-btn is-sm is-primary" data-claim-task="<?= e($task['key']) ?>">Забрать</button>
                <?php else: ?><span class="cl-muted" style="font-size:13px">в процессе</span><?php endif; ?>
            </div>
        </div>
    <?php endforeach; ?>
    <?php if (!$tasks): ?><div class="cl-empty"><b>Сегодня заданий нет</b></div><?php endif; ?>
    </div>
</section>
<script>
(() => { const csrf=document.querySelector('meta[name="csrf-token"]').content,base=window.APP_BASE||'';document.querySelectorAll('[data-claim-task]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;try{const r=await fetch(base+'/api/daily_task_claim.php',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({task_key:button.dataset.claimTask})});const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||'Ошибка');location.reload();}catch(e){alert(e.message);button.disabled=false;}}));})();
</script>
<?php render_footer(); ?>
