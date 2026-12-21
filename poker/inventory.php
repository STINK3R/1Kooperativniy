<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user=require_auth();
$bonuses=tournament_user_bonuses(db(),(int)$user['id']);
$activePrizes=count(array_filter($bonuses['items'],static fn(array $c):bool=>in_array($c['status'],['contacts','ready','sent'],true)))+count($bonuses['packs']);
$tab=(string)($_GET['tab'] ?? $_POST['return_tab'] ?? ($activePrizes>0?'prizes':'dice'));
if(!in_array($tab,['prizes','dice','nicknames','achievements','gifts','gif'],true))$tab='dice';
if($tab==='prizes')mark_notifications_read((int)$user['id'],['tournament_prize']);
$error='';
if($_SERVER['REQUEST_METHOD']==='POST'){
    try{
        verify_csrf($_POST['csrf']??null);$action=(string)($_POST['action']??'');$pdo=db();
        if($action==='equip_dice_skin'){
            $skinId=(int)($_POST['skin_id']??0);$stmt=$pdo->prepare('SELECT 1 FROM user_dice_skins WHERE user_id=? AND skin_id=?');$stmt->execute([(int)$user['id'],$skinId]);
            if(!$stmt->fetchColumn())throw new RuntimeException('Этого скина нет в вашей коллекции.');
            $pdo->prepare('UPDATE users SET active_dice_skin_id=? WHERE id=?')->execute([$skinId,(int)$user['id']]);current_user(true);flash('success','Скин костей установлен.');redirect('/inventory.php?tab=dice');
        }
        if($action==='save_gif_loadout'){
            $outcomes=['positive','negative'];
            $pdo->beginTransaction();
            $ownedStmt=$pdo->prepare('SELECT gi.id FROM combo_gif_items gi JOIN combo_gif_sets gs ON gs.id=gi.set_id LEFT JOIN user_combo_gif_sets ugs ON ugs.set_id=gs.id AND ugs.user_id=? WHERE gi.is_active=1 AND gs.is_active=1 AND (gs.price_dice=0 OR ugs.id IS NOT NULL)');
            $ownedStmt->execute([(int)$user['id']]);
            $owned=array_map('intval',$ownedStmt->fetchAll(PDO::FETCH_COLUMN));
            foreach($outcomes as $outcome){
                $raw=$_POST[$outcome]??[];
                if(!is_array($raw))$raw=[];
                $clean=[];
                $weights=$_POST[$outcome.'_weight']??[];
                if(!is_array($weights))$weights=[];
                foreach($raw as $itemId=>$ignored){
                    $itemId=(int)$itemId;$weight=max(1,min(5,(int)($weights[$itemId]??3)));
                    if($itemId>0 && in_array($itemId,$owned,true))$clean[$itemId]=$weight;
                }
                if(count($clean)>5)throw new RuntimeException('В каждой категории можно выбрать максимум 5 GIF.');
                $pdo->prepare('DELETE FROM user_combo_gif_selections WHERE user_id=? AND outcome=?')->execute([(int)$user['id'],$outcome]);
                $up=$pdo->prepare('INSERT INTO user_combo_gif_selections (user_id,item_id,outcome,weight) VALUES (?,?,?,?)');
                foreach($clean as $itemId=>$weight)$up->execute([(int)$user['id'],$itemId,$outcome,$weight]);
            }
            $pdo->commit();
            flash('success','Мой игровой пак сохранён. GIF будут чередоваться с учётом частоты 1–5.');
            redirect('/inventory.php?tab=gif');
        }

        if($action==='equip_nickname'){
            $styleId=(int)($_POST['style_id']??0);$stmt=$pdo->prepare('SELECT nc.* FROM user_nickname_colors unc JOIN nickname_colors nc ON nc.id=unc.color_id WHERE unc.user_id=? AND nc.id=?');$stmt->execute([(int)$user['id'],$styleId]);$row=$stmt->fetch();
            if(!$row)throw new RuntimeException('Этого эффекта нет в вашей коллекции.');$style=catalog_nickname_style($row);
            $pdo->prepare('UPDATE users SET nickname_color=?,nickname_color_secondary=?,nickname_color_tertiary=?,nickname_effect=?,nickname_style_id=? WHERE id=?')->execute([$style['primary'],$style['secondary'],$style['tertiary'],$style['effect'],$styleId,(int)$user['id']]);current_user(true);flash('success','Эффект ника активирован.');redirect('/inventory.php?tab=nicknames');
        }
        throw new RuntimeException('Неизвестное действие.');
    }catch(Throwable $exception){
        if(isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction())$pdo->rollBack();
        $error=public_error_message($exception);
    }
}
$user=current_user(true);
$diceStmt=db()->prepare('SELECT ds.* FROM user_dice_skins uds JOIN dice_skins ds ON ds.id=uds.skin_id WHERE uds.user_id=? ORDER BY ds.rarity DESC,ds.sort_order,ds.id');$diceStmt->execute([(int)$user['id']]);$diceSkins=$diceStmt->fetchAll();
$nickStmt=db()->prepare('SELECT nc.* FROM user_nickname_colors unc JOIN nickname_colors nc ON nc.id=unc.color_id WHERE unc.user_id=? ORDER BY nc.rarity DESC,nc.sort_order,nc.id');$nickStmt->execute([(int)$user['id']]);$nicknameStyles=$nickStmt->fetchAll();
$summary=profile_match_summary((int)$user['id']);
$stmt=db()->prepare("SELECT COUNT(*) FROM friendships WHERE status='accepted' AND (requester_id=? OR addressee_id=?)");$stmt->execute([(int)$user['id'],(int)$user['id']]);$friendsCount=(int)$stmt->fetchColumn();
$stmt=db()->prepare('SELECT COUNT(*) FROM friend_gifts WHERE sender_id=?');$stmt->execute([(int)$user['id']]);$sentGifts=(int)$stmt->fetchColumn();
$achievements=profile_achievements($user,$summary,$friendsCount,count($diceSkins)+count($nicknameStyles),$sentGifts);
$giftStmt=db()->prepare("SELECT fg.*,u.username,u.nickname_color,u.nickname_color_secondary,u.nickname_color_tertiary,u.nickname_effect,u.nickname_style_id FROM friend_gifts fg JOIN users u ON u.id=fg.sender_id WHERE fg.receiver_id=? ORDER BY fg.id DESC LIMIT 60");$giftStmt->execute([(int)$user['id']]);$gifts=$giftStmt->fetchAll();
$gifItemStmt=db()->prepare('SELECT gi.*,gs.name AS set_name FROM combo_gif_items gi JOIN combo_gif_sets gs ON gs.id=gi.set_id LEFT JOIN user_combo_gif_sets ugs ON ugs.set_id=gs.id AND ugs.user_id=? WHERE gi.is_active=1 AND gs.is_active=1 AND (gs.price_dice=0 OR ugs.id IS NOT NULL) ORDER BY gs.sort_order,gs.id,gi.slot_no');
$gifItemStmt->execute([(int)$user['id']]);$gifItems=$gifItemStmt->fetchAll();
$gifSelStmt=db()->prepare('SELECT item_id,outcome,weight FROM user_combo_gif_selections WHERE user_id=?');$gifSelStmt->execute([(int)$user['id']]);$gifSelections=[];foreach($gifSelStmt->fetchAll() as $sel)$gifSelections[(string)$sel['outcome']][(int)$sel['item_id']]=(int)$sel['weight'];
render_header('Инвентарь','inventory');
$achievementsDone = count(array_filter($achievements, static fn(array $item): bool => (bool)$item['complete']));
$tabs = [
    'prizes' => ['trophy', 'Призы', $activePrizes ?: null],
    'dice' => ['dice', 'Кости', count($diceSkins)],
    'nicknames' => ['sparkles', 'Эффекты ника', count($nicknameStyles)],
    'gif' => ['gift', 'GIF-пак', null],
    'achievements' => ['trophy', 'Достижения', $achievementsDone . '/' . count($achievements)],
    'gifts' => ['friends', 'Подарки', count($gifts)],
];
?>
<header class="cl-head">
    <div>
        <h1>Инвентарь</h1>
        <p class="cl-head-desc">Всё, что у вас есть: призы турниров, скины, эффекты, реакции, достижения и подарки.</p>
    </div>
</header>
<?php if($error):?><div class="cl-alert is-error" style="margin-bottom:16px"><?= e($error) ?></div><?php endif;?>
<nav class="cl-tabs" aria-label="Разделы инвентаря">
    <?php foreach ($tabs as $key => [$icon, $label, $count]): ?>
        <a class="<?= $tab===$key?'is-active':'' ?>" href="<?= e(app_url('/inventory.php?tab='.$key)) ?>"<?= $tab===$key?' aria-current="page"':'' ?>><?= game_icon($icon) ?><?= e($label) ?><?php if($count!==null): ?> <small><?= e((string)$count) ?></small><?php endif; ?></a>
    <?php endforeach; ?>
</nav>

<?php if($tab==='prizes'):
    $active=array_values(array_filter($bonuses['items'],static fn(array $c):bool=>in_array($c['status'],['contacts','ready','sent'],true)));
    $history=array_values(array_filter($bonuses['items'],static fn(array $c):bool=>!in_array($c['status'],['contacts','ready','sent'],true)));
?>
    <?= push_optin_html('Не пропустите срок приза', 'Пришлём на телефон, когда приз выигран и когда до конца срока останется меньше двух дней.') ?>
    <?php if(!$active && !$bonuses['packs'] && !$history): ?>
        <div class="cl-card"><div class="cl-empty"><?= game_icon('trophy') ?><b>Призов пока нет</b><small>Вещи и паки карт за места в турнирах появятся здесь — со сроком, до которого их нужно забрать.</small><a class="cl-btn is-sm is-primary" style="margin-top:8px" href="<?= e(app_url('/tournaments.php')) ?>">К турнирам</a></div></div>
    <?php else: ?>
    <div class="inv-prizes">
        <?php foreach($active as $c): $urgent=$c['status']==='contacts' && $c['expires_at'] && strtotime($c['expires_at'])-time()<2*86400; ?>
        <article class="inv-prize is-<?= e($c['status']) ?><?= $urgent?' is-urgent':'' ?>">
            <span class="tn-gift-img"><?php if($c['image']): ?><img src="<?= e($c['image']) ?>" alt="" loading="lazy"><?php else: ?><?= game_icon('gift') ?><?php endif; ?></span>
            <div class="inv-prize-main">
                <small><?= e($c['place']) ?> · <?= e($c['tournament']) ?></small>
                <b><?= e($c['title']) ?></b>
                <?php if($c['status']==='contacts' && $c['expires_label']!==''): ?>
                    <span class="inv-prize-deadline"><?= game_icon('history') ?>Укажите адрес до <?= e($c['expires_label']) ?> · <?= e(tournament_left_label($c['expires_at'])) ?></span>
                <?php elseif($c['status']==='ready'): ?>
                    <span class="inv-prize-note">Адрес получен — мы свяжемся перед отправкой.</span>
                <?php elseif($c['status']==='sent'): ?>
                    <span class="inv-prize-note">В пути<?= $c['track']!=='' ? ': ' . e($c['track']) : '' ?>.</span>
                <?php endif; ?>
            </div>
            <div class="inv-prize-side">
                <span class="cl-tag <?= $c['status']==='contacts'?'is-gold':($c['status']==='sent'?'is-blue':'is-green') ?>"><?= e($c['status_label']) ?></span>
                <a class="cl-btn is-sm<?= $c['status']==='contacts'?' is-primary':'' ?>" href="<?= e($c['url']) ?>"><?= $c['status']==='contacts'?'Указать адрес':'Подробнее' ?></a>
            </div>
        </article>
        <?php endforeach; ?>
        <?php foreach($bonuses['packs'] as $p): $urgent=strtotime($p['expires_at'])-time()<2*86400; ?>
        <article class="inv-prize is-packs<?= $urgent?' is-urgent':'' ?>">
            <span class="tn-gift-img is-packs"><?= game_icon('cards') ?></span>
            <div class="inv-prize-main">
                <small><?= $p['from']!=='' ? e($p['from']) : 'Призовые паки' ?></small>
                <b><?= e($p['title']) ?></b>
                <span class="inv-prize-deadline"><?= game_icon('history') ?>Открыть до <?= e($p['expires_label']) ?> · <?= e(tournament_left_label($p['expires_at'])) ?></span>
            </div>
            <div class="inv-prize-side"><a class="cl-btn is-sm is-primary" href="<?= e($p['url']) ?>">Открыть</a></div>
        </article>
        <?php endforeach; ?>
        <?php if(!$active && !$bonuses['packs']): ?><div class="cl-card"><div class="cl-empty"><?= game_icon('trophy') ?><b>Активных призов нет</b><small>Новые призы турниров появятся здесь.</small></div></div><?php endif; ?>
    </div>
    <?php if($history): ?>
    <h2 class="inv-prize-h">История</h2>
    <section class="cl-card">
        <div class="cl-list">
        <?php foreach($history as $c): ?>
            <a class="cl-row" href="<?= e($c['url']) ?>">
                <span class="cl-row-icon"><?= game_icon('gift') ?></span>
                <span class="cl-row-main"><b><?= e($c['title']) ?></b><span class="cl-row-sub"><?= e($c['place']) ?> · <?= e($c['tournament']) ?><?= $c['created_at_label']!=='' ? ' · ' . e($c['created_at_label']) : '' ?></span></span>
                <span class="cl-tag <?= $c['status']==='delivered'?'is-green':'is-red' ?>"><?= e($c['status_label']) ?></span>
            </a>
        <?php endforeach; ?>
        </div>
    </section>
    <?php endif; ?>
    <?php endif; ?>
    <p class="cl-muted inv-prize-foot">Вещь нужно забрать — указать адрес — до срока, иначе она сгорает. Призовые паки сгорают, если их не открыть вовремя. Эти же призы видны в RefSale во вкладке «Бонусы».</p>

<?php elseif($tab==='dice'): ?>
    <?php if(!$diceSkins): ?>
        <div class="cl-card"><div class="cl-empty"><?= game_icon('dice') ?><b>Скинов пока нет</b><small>Купленные скины появятся здесь.</small><a class="cl-btn is-sm is-primary" style="margin-top:8px" href="<?= e(app_url('/shop.php?tab=dice')) ?>">В магазин</a></div></div>
    <?php else: ?>
    <div class="cl-grid">
        <?php foreach($diceSkins as $row):$skin=catalog_dice_skin($row);$active=(int)$row['id']===(int)($user['active_dice_skin_id']??0);?>
        <article class="cl-product rarity-<?= e((string)$row['rarity']) ?> <?= $active?'is-equipped':'' ?>">
            <div class="cl-product-stage"><?php if($active): ?><span class="cl-tag is-gold">Установлен</span><?php endif; ?><?= dice_skin_preview_html($skin,'large') ?></div>
            <div class="cl-product-body"><span class="cl-rarity"><?= e(rarity_label((string)$row['rarity'])) ?></span><h3><?= e((string)$row['name']) ?></h3><p><?= e((string)$row['description']) ?></p></div>
            <div class="cl-product-foot"><span></span><?php if($active):?><span class="cl-btn is-sm is-done">Используется</span><?php else:?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="equip_dice_skin"><input type="hidden" name="skin_id" value="<?= (int)$row['id'] ?>"><button class="cl-btn is-sm">Установить</button></form><?php endif;?></div>
        </article>
        <?php endforeach;?>
    </div>
    <div class="cl-note"><span>Больше скинов — в магазине.</span><a class="cl-btn is-sm" href="<?= e(app_url('/shop.php?tab=dice')) ?>">Магазин скинов</a></div>
    <?php endif; ?>

<?php elseif($tab==='nicknames'): ?>
    <?php if(!$nicknameStyles): ?>
        <div class="cl-card"><div class="cl-empty"><?= game_icon('sparkles') ?><b>Эффектов пока нет</b><small>Купленные эффекты ника появятся здесь.</small><a class="cl-btn is-sm is-primary" style="margin-top:8px" href="<?= e(app_url('/shop.php?tab=nicknames')) ?>">В магазин</a></div></div>
    <?php else: ?>
    <div class="cl-grid">
        <?php foreach($nicknameStyles as $row):$style=catalog_nickname_style($row);$active=(int)$row['id']===(int)($user['nickname_style_id']??0);?>
        <article class="cl-product rarity-<?= e((string)$row['rarity']) ?> <?= $active?'is-equipped':'' ?>">
            <div class="cl-product-stage"><?php if($active): ?><span class="cl-tag is-gold">Активен</span><?php endif; ?><span class="cl-product-nick <?= e(nickname_style_class($style)) ?>" style="<?= e(nickname_style_vars($style)) ?>"><?= e((string)$user['username']) ?></span></div>
            <div class="cl-product-body"><span class="cl-rarity"><?= e(rarity_label((string)$row['rarity'])) ?></span><h3><?= e((string)$row['name']) ?></h3><p><?= e((string)$row['description']) ?></p></div>
            <div class="cl-product-foot"><span></span><?php if($active):?><span class="cl-btn is-sm is-done">Активен</span><?php else:?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="equip_nickname"><input type="hidden" name="style_id" value="<?= (int)$row['id'] ?>"><button class="cl-btn is-sm">Включить</button></form><?php endif;?></div>
        </article>
        <?php endforeach;?>
    </div>
    <?php endif; ?>

<?php elseif($tab==='achievements'): ?>
    <section class="cl-card">
        <div class="cl-list">
            <?php foreach($achievements as $item):?>
                <div class="cl-row cl-achv <?= $item['complete']?'is-complete':'' ?>">
                    <span class="cl-row-icon"><?= game_icon((string)$item['icon']) ?></span>
                    <span class="cl-achv-main"><b><?= e((string)$item['title']) ?></b><p><?= e((string)$item['description']) ?></p><span class="cl-bar is-gold" style="max-width:360px"><i style="width:<?= (int)$item['percent'] ?>%"></i></span></span>
                    <?php if($item['complete']): ?><span class="cl-tag is-gold">Получено</span><?php else: ?><span class="cl-achv-count"><?= min((int)$item['value'],(int)$item['target']) ?> / <?= (int)$item['target'] ?></span><?php endif; ?>
                </div>
            <?php endforeach;?>
        </div>
    </section>

<?php elseif($tab==='gif'): ?>
    <div class="cl-section-title"><h2>Мой GIF-пак</h2><a class="cl-link" href="<?= e(app_url('/shop.php?tab=gif')) ?>">Ещё наборы<?= game_icon('arrow') ?></a></div>
    <p class="cl-muted" style="margin:-4px 0 16px">Отметьте до 5 GIF для каждого исхода. Частота: 1 — показывать часто, 5 — редко. Если ничего не выбрано, GIF берутся случайно из ваших наборов.</p>
    <form method="post" data-gif-loadout>
        <?= csrf_field() ?><input type="hidden" name="action" value="save_gif_loadout">
        <div class="cl-cols-2">
        <?php foreach(['positive'=>'Удачный ход','negative'=>'Неудачный ход'] as $outcome=>$title): $selectedCount=count($gifSelections[$outcome]??[]); ?>
            <section class="cl-card" data-gif-outcome>
                <div class="cl-card-head"><h2><?= e($title) ?></h2><span class="cl-muted" style="font-size:13.5px">выбрано <b data-gif-count class="<?= $selectedCount>5?'cl-count-over':'cl-count-ok' ?>"><?= $selectedCount ?></b> из 5</span></div>
                <div class="cl-loadout-list">
                <?php foreach($gifItems as $item): $field=$outcome==='positive'?'positive_self_path':'negative_self_path'; $path=(string)$item[$field]; $checked=array_key_exists((int)$item['id'],$gifSelections[$outcome]??[]); $weight=$gifSelections[$outcome][(int)$item['id']]??3; ?>
                    <label class="cl-loadout-item">
                        <input type="checkbox" name="<?= e($outcome) ?>[<?= (int)$item['id'] ?>]" value="<?= (int)$weight ?>" <?= $checked?'checked':'' ?>>
                        <img class="pw-gif-skeleton" src="<?= e(app_url($path)) ?>" alt="" loading="lazy" decoding="async" width="56" height="56">
                        <span class="cl-row-main"><b><?= e((string)$item['set_name']) ?></b><small>GIF №<?= (int)$item['slot_no'] ?></small></span>
                        <select class="cl-select" name="<?= e($outcome) ?>_weight[<?= (int)$item['id'] ?>]" aria-label="Как часто показывать"><?php for($w=1;$w<=5;$w++): ?><option value="<?= $w ?>" <?= $weight===$w?'selected':'' ?>><?= $w ?><?= $w===1?' · часто':($w===5?' · редко':'') ?></option><?php endfor; ?></select>
                    </label>
                <?php endforeach; ?>
                <?php if(!$gifItems): ?><div class="cl-empty"><b>Нет доступных GIF</b></div><?php endif; ?>
                </div>
            </section>
        <?php endforeach; ?>
        </div>
        <div class="cl-sticky-save"><button class="cl-btn is-primary">Сохранить GIF-пак</button></div>
    </form>
    <script>
    document.querySelectorAll('[data-gif-outcome]').forEach(card => {
      const count = card.querySelector('[data-gif-count]');
      const boxes = card.querySelectorAll('input[type="checkbox"]');
      const update = () => {
        const n = [...boxes].filter(box => box.checked).length;
        count.textContent = n;
        count.className = n > 5 ? 'cl-count-over' : 'cl-count-ok';
      };
      boxes.forEach(box => box.addEventListener('change', update));
    });
    </script>

<?php else: ?>
    <section class="cl-card">
        <div class="cl-list">
            <?php foreach($gifts as $gift):?>
                <div class="cl-row cl-gift-row">
                    <span class="cl-row-icon is-gold"><?= game_icon('gift') ?></span>
                    <span class="cl-row-main"><b><?= e((string)$gift['gift_title']) ?></b><span class="cl-row-sub">от <?= nickname_html((string)$gift['username'],$gift) ?> · <?= e(date('d.m.Y',strtotime((string)$gift['created_at']))) ?></span><?php if((string)$gift['message']!==''):?><p>«<?= e((string)$gift['message']) ?>»</p><?php endif;?></span>
                    <span class="cl-task-reward"><span class="is-coin"><?= game_icon('coins') ?>+<?= number_format((int)$gift['reward_coins'],0,',',' ') ?></span><?php if((int)$gift['reward_dice']>0):?><span class="is-dice"><?= game_icon('dice') ?>+<?= (int)$gift['reward_dice'] ?></span><?php endif;?></span>
                </div>
            <?php endforeach;?>
            <?php if(!$gifts):?><div class="cl-empty"><?= game_icon('gift') ?><b>Подарков пока нет</b><small>Здесь появятся подарки от друзей.</small></div><?php endif;?>
        </div>
    </section>
<?php endif;?>
<script src="<?= e(app_url('/assets/js/dice3d.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<script src="<?= e(app_url('/assets/js/media.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<?php render_footer(); ?>
