<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user=require_auth();
sync_user_notifications((int)$user['id']);
mark_notifications_read((int)$user['id'], ['tournament_soon','tournament_live']);
sync_tournament_statuses();
$error='';
if($_SERVER['REQUEST_METHOD']==='POST'){
    try{
        verify_csrf($_POST['csrf']??null);
        $id=(int)($_POST['tournament_id']??0);$pdo=db();$pdo->beginTransaction();
        $stmt=$pdo->prepare("SELECT t.*,(SELECT COUNT(*) FROM tournament_entries te WHERE te.tournament_id=t.id) joined,EXISTS(SELECT 1 FROM tournament_entries own WHERE own.tournament_id=t.id AND own.user_id=?) registered FROM tournaments t WHERE t.id=? FOR UPDATE");
        $stmt->execute([(int)$user['id'],$id]);$t=$stmt->fetch();
        if(!$t||!in_array($t['status'],['scheduled','registration'],true)||strtotime((string)$t['starts_at'])<=time())throw new RuntimeException('Регистрация на турнир закрыта.');
        if(($t['registration_opens_at'] ?? null)&&strtotime((string)($t['registration_opens_at'] ?? null))>time())throw new RuntimeException('Регистрация ещё не открыта.');
        if((int)$t['registered']===1)throw new RuntimeException('Вы уже зарегистрированы на этот турнир.');
        if((int)$t['joined']>=(int)$t['max_players'])throw new RuntimeException('Все места уже заняты.');
        if((int)$user['rating']<(int)$t['min_rating'])throw new RuntimeException('Недостаточно рейтинга для участия.');
        $wallet=$pdo->prepare('SELECT coins FROM users WHERE id=? FOR UPDATE');$wallet->execute([(int)$user['id']]);
        if((int)$wallet->fetchColumn()<(int)$t['entry_fee'])throw new RuntimeException('Недостаточно монет для взноса.');
        $pdo->prepare('INSERT INTO tournament_entries (tournament_id,user_id) VALUES (?,?)')->execute([$id,(int)$user['id']]);
        if((int)$t['entry_fee']>0)$pdo->prepare('UPDATE users SET coins=coins-? WHERE id=?')->execute([(int)$t['entry_fee'],(int)$user['id']]);
        $pdo->commit();flash('success','Вы зарегистрированы на турнир.');redirect('/tournaments.php');
    }catch(Throwable $e){if(isset($pdo)&&$pdo instanceof PDO&&$pdo->inTransaction())$pdo->rollBack();$error=public_error_message($e);}
}
$stmt=db()->prepare("SELECT t.*,(SELECT COUNT(*) FROM tournament_entries te WHERE te.tournament_id=t.id) joined,EXISTS(SELECT 1 FROM tournament_entries me WHERE me.tournament_id=t.id AND me.user_id=?) registered FROM tournaments t WHERE t.status IN ('scheduled','registration','running') ORDER BY CASE WHEN t.status='running' THEN 0 ELSE 1 END,t.starts_at LIMIT 30");
$stmt->execute([(int)$user['id']]);$tournaments=$stmt->fetchAll();
$alert=tournament_alert_state();
render_header('Турниры','tournaments');
?>
<header class="cl-head">
    <div>
        <h1>Турниры</h1>
        <p class="cl-head-desc">Взнос в монетах, призовой фонд — победителям. Перед стартом придёт уведомление.</p>
    </div>
    <?php if ($alert['live'] || $alert['soon']): ?><div class="cl-head-actions"><?php if($alert['live']): ?><span class="cl-tag is-live">Идёт: <?= (int)$alert['live'] ?></span><?php endif; ?><?php if($alert['soon']): ?><span class="cl-tag is-gold">Скоро: <?= (int)$alert['soon'] ?></span><?php endif; ?></div><?php endif; ?>
</header>
<?php if($error):?><div class="cl-alert is-error" style="margin-bottom:16px"><?= e($error) ?></div><?php endif;?>
<?php if(!$tournaments):?>
    <div class="cl-card"><div class="cl-empty"><?= game_icon('trophy') ?><b>Ближайших турниров нет</b><small>Когда появится новый, вы получите уведомление.</small></div></div>
<?php else: ?>
<div class="cl-grid" style="--min:300px">
<?php foreach($tournaments as $t):
    $startTs=strtotime((string)$t['starts_at'])?:0;$lead=max(5,(int)($t['notify_before_minutes'] ?? 60));$isLive=$t['status']==='running';$isSoon=!$isLive&&$startTs>=time()&&$startTs<=time()+$lead*60;$registrationNotOpen=($t['registration_opens_at'] ?? null)&&strtotime((string)($t['registration_opens_at'] ?? null))>time();
    $needRating=(int)$user['rating']<(int)$t['min_rating'];
?>
<article class="cl-event <?= $isLive?'is-live':($isSoon?'is-soon':'') ?>" style="--accent:<?= e(safe_nickname_color((string)($t['accent_color'] ?? '#DDBA68'))) ?>">
    <div class="cl-event-top"><span><?= game_icon('calendar') ?> <?= date('d.m · H:i',$startTs) ?></span><?php if($isLive): ?><span class="cl-tag is-live">Идёт</span><?php elseif($isSoon): ?><span class="cl-tag is-gold">Скоро</span><?php elseif((int)$t['registered']===1): ?><span class="cl-tag is-green">Вы участвуете</span><?php endif; ?></div>
    <div><h2><?= e((string)($t['title'] ?? $t['name'] ?? 'Турнир')) ?></h2><?php if((string)($t['description'] ?? '')!==''): ?><p style="margin-top:4px"><?= e((string)$t['description']) ?></p><?php endif; ?></div>
    <?php if(!$isLive): ?><div class="cl-event-timer">до старта <b data-tournament-start="<?= e((string)$t['starts_at']) ?>">…</b></div><?php endif; ?>
    <div class="cl-event-stats">
        <span><small>Участники</small><b><?= (int)$t['joined'] ?> / <?= (int)$t['max_players'] ?></b></span>
        <span><small>Взнос</small><b><?= (int)$t['entry_fee']>0?number_format((int)$t['entry_fee'],0,',',' '):'бесплатно' ?></b></span>
        <span><small>Приз</small><b><?= number_format((int)$t['prize_coins'],0,',',' ') ?><?php if((int)($t['reward_dice'] ?? 0)>0): ?> + <?= (int)$t['reward_dice'] ?> костей<?php endif; ?></b></span>
    </div>
    <?php if((int)$t['registered']===1):?><span class="cl-btn is-block is-done">Вы зарегистрированы</span>
    <?php elseif($isLive):?><span class="cl-btn is-block" aria-disabled="true">Регистрация закрыта</span>
    <?php elseif($registrationNotOpen):?><span class="cl-btn is-block" aria-disabled="true">Регистрация с <?= e(date('d.m H:i',strtotime((string)($t['registration_opens_at'] ?? null)))) ?></span>
    <?php elseif($needRating):?><span class="cl-btn is-block" aria-disabled="true">Нужно <?= (int)$t['min_rating'] ?> рейтинга</span>
    <?php else:?><form method="post"><?= csrf_field() ?><input type="hidden" name="tournament_id" value="<?= (int)$t['id'] ?>"><button class="cl-btn is-primary is-block">Участвовать<?= (int)$t['entry_fee']>0?' за '.number_format((int)$t['entry_fee'],0,',',' '):'' ?></button></form><?php endif;?>
</article>
<?php endforeach;?>
</div>
<?php endif; ?>
<script>
(() => { const update=()=>document.querySelectorAll('[data-tournament-start]').forEach(el=>{const left=new Date(el.dataset.tournamentStart.replace(' ','T')).getTime()-Date.now();if(left<=0){el.textContent='стартует';return;}const d=Math.floor(left/86400000),h=Math.floor(left%86400000/3600000),m=Math.floor(left%3600000/60000),sec=Math.floor(left%60000/1000);el.textContent=(d?d+' д ':'')+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0');});update();setInterval(update,1000);})();
</script>
<?php render_footer(); ?>
