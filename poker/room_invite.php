<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user = require_auth();
$token = preg_replace('/[^a-f0-9]/i','',(string)($_GET['token'] ?? $_POST['token'] ?? ''));
if (strlen($token) !== 64) {
    flash('error','Приглашение недействительно.');
    redirect('/lobby.php');
}
$pdo = db();
$stmt = $pdo->prepare(
    "SELECT ri.*,gr.name room_name,gr.entry_fee,gr.max_players,gr.total_rounds,gr.status room_status,u.username inviter_name
     FROM room_invitations ri
     JOIN game_rooms gr ON gr.id=ri.room_id
     JOIN users u ON u.id=ri.inviter_id
     WHERE ri.token=? AND ri.invitee_id=? LIMIT 1"
);
$stmt->execute([$token,(int)$user['id']]);
$invite = $stmt->fetch();
if (!$invite) {
    flash('error','Приглашение не найдено или предназначено другому игроку.');
    redirect('/lobby.php');
}

if ($_SERVER['REQUEST_METHOD']==='POST') {
    verify_csrf($_POST['csrf'] ?? null);
    $action=(string)($_POST['action'] ?? '');
    try {
        $pdo->beginTransaction();
        $lock=$pdo->prepare('SELECT * FROM room_invitations WHERE id=? AND invitee_id=? FOR UPDATE');
        $lock->execute([(int)$invite['id'],(int)$user['id']]);
        $row=$lock->fetch();
        if(!$row || $row['status']!=='pending') throw new RuntimeException('Приглашение уже обработано.');
        if(strtotime((string)$row['expires_at'])<time()) {
            $pdo->prepare("UPDATE room_invitations SET status='expired',responded_at=NOW() WHERE id=?")->execute([(int)$row['id']]);
            throw new RuntimeException('Срок действия приглашения истёк.');
        }
        if($action==='decline') {
            $pdo->prepare("UPDATE room_invitations SET status='declined',responded_at=NOW() WHERE id=?")->execute([(int)$row['id']]);
            $pdo->prepare("UPDATE notifications SET is_read=1 WHERE user_id=? AND event_key=?")->execute([(int)$user['id'],'room_invite:'.(int)$row['id']]);
            $pdo->commit();
            flash('success','Приглашение отклонено.');
            redirect('/lobby.php');
        }
        if($action!=='accept') throw new RuntimeException('Неизвестное действие.');
        $roomStmt=$pdo->prepare('SELECT * FROM game_rooms WHERE id=? FOR UPDATE');
        $roomStmt->execute([(int)$row['room_id']]);
        $room=$roomStmt->fetch();
        if(!$room || $room['status']!=='waiting') throw new RuntimeException('Стол уже недоступен.');
        join_waiting_room($pdo,$room,(int)$user['id']);
        $pdo->prepare("UPDATE room_invitations SET status='accepted',responded_at=NOW() WHERE id=?")->execute([(int)$row['id']]);
        $pdo->prepare("UPDATE notifications SET is_read=1 WHERE user_id=? AND event_key=?")->execute([(int)$user['id'],'room_invite:'.(int)$row['id']]);
        refresh_notification(
            $pdo,(int)$row['inviter_id'],'room_invite_accepted','Друг присоединился к столу',
            (string)$user['username'].' принял приглашение и занял место за столом.','/game.php?room='.(int)$room['id'],
            'room_invite_accepted:'.(int)$row['id']
        );
        $pdo->commit();
        redirect('/game.php?room='.(int)$room['id']);
    } catch(Throwable $e) {
        if($pdo->inTransaction())$pdo->rollBack();
        flash('error',$e->getMessage());
        redirect('/room_invite.php?token='.rawurlencode($token));
    }
}

$expired = $invite['status']!=='pending' || strtotime((string)$invite['expires_at'])<time() || $invite['room_status']!=='waiting';
render_header('Приглашение за стол','lobby');
?>
<section class="pw-invite-landing">
    <article class="panel pw-invite-card">
        <span class="pw-modal-emblem"><?= game_icon('table') ?></span>
        <small>Личное приглашение</small>
        <h1><?= e((string)$invite['inviter_name']) ?> приглашает вас за стол</h1>
        <div class="pw-invite-room-summary">
            <b><?= e((string)$invite['room_name']) ?></b>
            <span><?= game_icon('coins') ?> Ставка <?= number_format((int)$invite['entry_fee'],0,',',' ') ?></span>
            <span><?= game_icon('users') ?> До <?= (int)$invite['max_players'] ?> игроков</span>
            <span><?= game_icon('dice') ?> <?= (int)$invite['total_rounds'] ?> раундов</span>
        </div>
        <?php if($expired): ?>
            <div class="alert alert-error">Приглашение уже недоступно: стол начался, был закрыт или срок приглашения истёк.</div>
            <a class="btn btn-primary btn-wide" href="<?= e(app_url('/lobby.php')) ?>">Вернуться в лобби</a>
        <?php else: ?>
            <p>После принятия вы сразу займёте свободное место. Монеты будут списаны только при старте партии.</p>
            <div class="pw-invite-actions">
                <form method="post"><?= csrf_field() ?><input type="hidden" name="token" value="<?= e($token) ?>"><input type="hidden" name="action" value="decline"><button class="btn btn-ghost btn-wide">Отклонить</button></form>
                <form method="post"><?= csrf_field() ?><input type="hidden" name="token" value="<?= e($token) ?>"><input type="hidden" name="action" value="accept"><button class="btn btn-primary btn-wide">Принять и сесть за стол</button></form>
            </div>
        <?php endif; ?>
    </article>
</section>
<?php render_footer(); ?>
