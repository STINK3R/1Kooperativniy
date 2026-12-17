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
    "SELECT ri.*,gr.name room_name,gr.entry_fee,gr.max_players,gr.total_rounds,gr.card_stakes,gr.status room_status,u.username inviter_name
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
        if(!$room || $room['status']!=='waiting' || !empty($room['tournament_match_id'])) throw new RuntimeException('Стол уже недоступен.');
        if(hero_room_allows_cards($room) && (int)($_POST['card_id'] ?? 0) <= 0) throw new RuntimeException('Это стол на карту: выберите карту для ставки.');
        join_waiting_room($pdo,$room,(int)$user['id']);
        if(hero_room_allows_cards($room)) hero_stake_place($pdo,$room,(int)$user['id'],(int)$_POST['card_id'],isset($_POST['card_combo'])?(string)$_POST['card_combo']:null);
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
        flash('error',public_error_message($e));
        redirect('/room_invite.php?token='.rawurlencode($token));
    }
}

$cardRoom = (int)($invite['card_stakes'] ?? 0) === 1;
$stakeOptions = $cardRoom ? hero_stake_options($pdo,(int)$user['id']) : [];
$expired = $invite['status']!=='pending' || strtotime((string)$invite['expires_at'])<time() || $invite['room_status']!=='waiting';
render_header('Приглашение за стол','lobby');
?>
<section class="cl-card cl-card-pad cl-invite">
    <span class="cl-row-icon is-gold"><?= game_icon('table') ?></span>
    <h1><?= e((string)$invite['inviter_name']) ?> зовёт вас за стол</h1>
    <div class="cl-invite-facts">
        <span class="cl-tag"><?= e((string)$invite['room_name']) ?></span>
        <span class="cl-tag is-gold"><?= game_icon('coins') ?>ставка <?= number_format((int)$invite['entry_fee'],0,',',' ') ?></span>
        <span class="cl-tag"><?= game_icon('users') ?>до <?= (int)$invite['max_players'] ?> игроков</span>
        <span class="cl-tag"><?= (int)$invite['total_rounds'] ?> раундов</span>
        <?php if ($cardRoom): ?><span class="card-table-tag"><?= game_icon('cards') ?>на карту героя</span><?php endif; ?>
    </div>
    <?php if($expired): ?>
        <p>Приглашение больше не действует: партия уже началась, стол закрыт или истёк срок.</p>
        <a class="cl-btn is-primary is-block" href="<?= e(app_url('/lobby.php')) ?>">К столам</a>
    <?php else: ?>
        <p>Вы сразу займёте свободное место. Ставка спишется только когда партия начнётся.</p>
        <div class="cl-modal-actions">
            <form method="post"><?= csrf_field() ?><input type="hidden" name="token" value="<?= e($token) ?>"><input type="hidden" name="action" value="decline"><button class="cl-btn is-block">Отказаться</button></form>
            <?php if (!$cardRoom): ?>
            <form method="post"><?= csrf_field() ?><input type="hidden" name="token" value="<?= e($token) ?>"><input type="hidden" name="action" value="accept"><button class="cl-btn is-primary is-block">Сесть за стол</button></form>
            <?php endif; ?>
        </div>
        <?php if ($cardRoom): ?>
        <form method="post" class="cl-form" style="margin-top:16px">
            <?= csrf_field() ?><input type="hidden" name="token" value="<?= e($token) ?>"><input type="hidden" name="action" value="accept">
            <b>Выберите карту для ставки</b>
            <?php if (!$stakeOptions): ?>
                <div class="cp-empty">Свободных карт нет — новые приходят в недельном паке. Загляните в <a class="cl-link" href="<?= e(app_url('/collection.php')) ?>">коллекцию</a>.</div>
            <?php else: ?>
                <div class="cp-list">
                    <?php foreach ($stakeOptions as $i => $option): ?>
                        <label class="cp-item" style="cursor:pointer">
                            <input type="radio" name="card_id" value="<?= (int)$option['id'] ?>" <?= $i === 0 ? 'checked' : '' ?> style="position:absolute;opacity:0">
                            <?= hero_card_html($option) ?>
                            <span class="cp-luck">удача <?= (int)$option['luck'] ?>%</span>
                            <?php if (!empty($option['strongest'])): ?><span class="cp-strong">Сильнейшая</span><?php endif; ?>
                        </label>
                    <?php endforeach; ?>
                </div>
                <?php if (array_filter($stakeOptions, static fn($o) => $o['rarity'] === 'legendary')): ?>
                <label class="cl-field">Для легендарной карты: какую комбинацию усилить
                    <select class="cl-select" name="card_combo"><?php foreach (classic_category_catalog() as $key => $meta): ?><option value="<?= e($key) ?>"><?= e($meta['name']) ?></option><?php endforeach; ?></select>
                </label>
                <?php endif; ?>
                <button class="cl-btn is-primary is-block">Поставить карту и сесть</button>
            <?php endif; ?>
        </form>
        <script>
        document.querySelectorAll('.cp-item input[type=radio]').forEach(r => {
          const sync = () => document.querySelectorAll('.cp-item').forEach(l => l.querySelector('.hc')?.classList.toggle('is-selected', l.querySelector('input').checked));
          r.addEventListener('change', sync); sync();
        });
        </script>
        <?php endif; ?>
    <?php endif; ?>
</section>
<?php render_footer(); ?>
