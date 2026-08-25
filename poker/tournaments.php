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
    }catch(Throwable $e){if(isset($pdo)&&$pdo instanceof PDO&&$pdo->inTransaction())$pdo->rollBack();$error=$e->getMessage();}
}
$stmt=db()->prepare("SELECT t.*,(SELECT COUNT(*) FROM tournament_entries te WHERE te.tournament_id=t.id) joined,EXISTS(SELECT 1 FROM tournament_entries me WHERE me.tournament_id=t.id AND me.user_id=?) registered FROM tournaments t WHERE t.status IN ('scheduled','registration','running') ORDER BY CASE WHEN t.status='running' THEN 0 ELSE 1 END,t.starts_at LIMIT 30");
$stmt->execute([(int)$user['id']]);$tournaments=$stmt->fetchAll();
$alert=tournament_alert_state();
render_header('Турниры','tournaments');
?>
<section class="system-hero panel tournament-hero prestige-event-hero"><div><span class="eyebrow">Соревновательный режим</span><h1>Турнирный зал</h1><p>Регистрация, живой отсчёт и крупные клубные призы. Перед стартом карточка события загорается, а в шапке появляется уведомление.</p></div><div class="system-hero-score"><small><?= $alert['live']?'Сейчас в эфире':'Ближайшие события' ?></small><b><?= $alert['live']?:count($tournaments) ?></b><span><?= $alert['soon'] ?> начнутся скоро</span></div></section>
<?php if($error):?><div class="alert alert-error"><?= e($error) ?></div><?php endif;?>
<section class="tournament-grid premium-tournament-grid">
<?php foreach($tournaments as $t):
    $startTs=strtotime((string)$t['starts_at'])?:0;$lead=max(5,(int)($t['notify_before_minutes'] ?? 60));$isLive=$t['status']==='running';$isSoon=!$isLive&&$startTs>=time()&&$startTs<=time()+$lead*60;$registrationNotOpen=($t['registration_opens_at'] ?? null)&&strtotime((string)($t['registration_opens_at'] ?? null))>time();
?>
<article class="panel tournament-card <?= $isLive?'is-live':($isSoon?'is-soon':'') ?>" style="--tournament-accent:<?= e(safe_nickname_color((string)($t['accent_color'] ?? '#DDBA68'))) ?>">
    <div class="tournament-light-ring"></div><div class="tournament-badge"><?= $isLive?'LIVE':($isSoon?'SOON':'OPEN') ?></div>
    <span class="eyebrow"><?= date('d.m.Y · H:i',$startTs) ?></span><h2><?= e((string)($t['title'] ?? $t['name'] ?? 'Турнир')) ?></h2><p><?= e((string)($t['description'] ?? '')) ?></p>
    <div class="tournament-countdown" data-tournament-start="<?= e((string)$t['starts_at']) ?>" data-live="<?= $isLive?'1':'0' ?>"><?= $isLive?'Турнир уже идёт':'До старта рассчитывается…' ?></div>
    <div class="tournament-stats"><span><small>Участники</small><b><?= (int)$t['joined'] ?>/<?= (int)$t['max_players'] ?></b></span><span><small>Взнос</small><b><?= number_format((int)$t['entry_fee'],0,',',' ') ?> ●</b></span><span><small>Приз</small><b><?= number_format((int)$t['prize_coins'],0,',',' ') ?> ●<?php if((int)($t['reward_dice'] ?? 0)>0): ?> + <?= (int)($t['reward_dice'] ?? 0) ?> ◈<?php endif; ?></b></span></div>
    <?php if((int)$t['registered']===1):?><button class="btn btn-secondary btn-wide" disabled>Вы участвуете</button>
    <?php elseif($isLive):?><button class="btn btn-secondary btn-wide" disabled>Турнир уже идёт</button>
    <?php elseif($registrationNotOpen):?><button class="btn btn-secondary btn-wide" disabled>Регистрация с <?= e(date('d.m H:i',strtotime((string)($t['registration_opens_at'] ?? null)))) ?></button>
    <?php else:?><form method="post"><?= csrf_field() ?><input type="hidden" name="tournament_id" value="<?= (int)$t['id'] ?>"><button class="btn btn-primary btn-wide" <?= (int)$user['rating']<(int)$t['min_rating']?'disabled':'' ?>><?= (int)$user['rating']<(int)$t['min_rating']?'Нужно '.$t['min_rating'].' рейтинга':'Участвовать' ?></button></form><?php endif;?>
</article>
<?php endforeach;?><?php if(!$tournaments):?><div class="empty-state panel">Новые турниры скоро появятся.</div><?php endif;?></section>
<script>
(() => { const update=()=>document.querySelectorAll('[data-tournament-start]').forEach(el=>{if(el.dataset.live==='1'){el.textContent='● LIVE · турнир уже идёт';return;}const left=new Date(el.dataset.tournamentStart.replace(' ','T')).getTime()-Date.now();if(left<=0){el.textContent='Стартует сейчас';return;}const d=Math.floor(left/86400000),h=Math.floor(left%86400000/3600000),m=Math.floor(left%3600000/60000),sec=Math.floor(left%60000/1000);el.textContent=(d?d+'д ':'')+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0');});update();setInterval(update,1000);})();
</script>
<?php render_footer(); ?>
