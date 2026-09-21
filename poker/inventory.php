<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user=require_auth();
$tab=(string)($_GET['tab'] ?? $_POST['return_tab'] ?? 'dice');
if(!in_array($tab,['dice','nicknames','achievements','gifts','gif'],true))$tab='dice';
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
        $error=$exception->getMessage();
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
?>
<section class="panel pw-inventory-hero"><div><span class="eyebrow">Личная коллекция</span><h1>Инвентарь игрока</h1><p>Все купленные косметические предметы, достижения и подарки находятся здесь.</p></div><div><article><?= game_icon('dice') ?><b><?= count($diceSkins) ?></b><small>скинов костей</small></article><article><?= game_icon('sparkles') ?><b><?= count($nicknameStyles) ?></b><small>эффектов ника</small></article><article><?= game_icon('gift') ?><b><?= count($gifts) ?></b><small>подарков</small></article></div></section>
<?php if($error):?><div class="alert alert-error"><?= e($error) ?></div><?php endif;?>
<nav class="panel pw-inventory-tabs"><a class="<?= $tab==='dice'?'active':'' ?>" href="<?= e(app_url('/inventory.php?tab=dice')) ?>"><?= game_icon('dice') ?> Кости</a><a class="<?= $tab==='nicknames'?'active':'' ?>" href="<?= e(app_url('/inventory.php?tab=nicknames')) ?>"><?= game_icon('sparkles') ?> Эффекты ника</a><a class="<?= $tab==='achievements'?'active':'' ?>" href="<?= e(app_url('/inventory.php?tab=achievements')) ?>"><?= game_icon('trophy') ?> Достижения</a><a class="<?= $tab==='gifts'?'active':'' ?>" href="<?= e(app_url('/inventory.php?tab=gifts')) ?>"><?= game_icon('gift') ?> Подарки</a><a class="<?= $tab==='gif'?'active':'' ?>" href="<?= e(app_url('/inventory.php?tab=gif')) ?>"><?= game_icon('gift') ?> GIF-пак</a></nav>
<section class="panel pw-inventory-content">
<?php if($tab==='dice'): ?>
<div class="pw-inventory-heading"><div><span class="eyebrow">Скины костей</span><h2>Скины костей</h2></div><a class="btn btn-primary" href="<?= e(app_url('/shop.php?tab=dice')) ?>">Новые скины</a></div><div class="pw-inventory-dice-grid"><?php foreach($diceSkins as $row):$skin=catalog_dice_skin($row);$active=(int)$row['id']===(int)($user['active_dice_skin_id']??0);?><article class="rarity-<?= e((string)$row['rarity']) ?> <?= $active?'is-equipped':'' ?>"><div><?= dice_skin_preview_html($skin,'large') ?></div><small><?= e((string)$row['badge']) ?></small><h3><?= e((string)$row['name']) ?></h3><p><?= e((string)$row['description']) ?></p><?php if($active):?><button class="btn btn-secondary btn-wide" disabled>Используется</button><?php else:?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="equip_dice_skin"><input type="hidden" name="skin_id" value="<?= (int)$row['id'] ?>"><button class="btn btn-primary btn-wide">Установить</button></form><?php endif;?></article><?php endforeach;?></div>
<?php elseif($tab==='nicknames'): ?>
<div class="pw-inventory-heading"><div><span class="eyebrow">Эффекты ника</span><h2>Эффекты ника</h2></div><a class="btn btn-primary" href="<?= e(app_url('/shop.php?tab=nicknames')) ?>">Новые эффекты</a></div><div class="pw-inventory-nick-grid"><?php foreach($nicknameStyles as $row):$style=catalog_nickname_style($row);$active=(int)$row['id']===(int)($user['nickname_style_id']??0);?><article class="rarity-<?= e((string)$row['rarity']) ?> <?= $active?'is-equipped':'' ?>" style="<?= e(nickname_style_vars($style)) ?>"><div><span class="<?= e(nickname_style_class($style)) ?>" style="<?= e(nickname_style_vars($style)) ?>"><?= e((string)$user['username']) ?></span></div><small><?= e((string)$row['badge']) ?></small><h3><?= e((string)$row['name']) ?></h3><p><?= e((string)$row['description']) ?></p><?php if($active):?><button class="btn btn-secondary btn-wide" disabled>Используется</button><?php else:?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="equip_nickname"><input type="hidden" name="style_id" value="<?= (int)$row['id'] ?>"><button class="btn btn-primary btn-wide">Активировать</button></form><?php endif;?></article><?php endforeach;?></div>
<?php elseif($tab==='achievements'): ?>
<div class="pw-inventory-heading"><div><span class="eyebrow">Прогресс карьеры</span><h2>Достижения</h2></div></div><div class="pw-full-achievement-grid"><?php foreach($achievements as $item):?><article class="<?= $item['complete']?'is-complete':'' ?>"><span><?= game_icon((string)$item['icon']) ?></span><div><small><?= $item['complete']?'ВЫПОЛНЕНО':'В ПРОЦЕССЕ' ?></small><h3><?= e((string)$item['title']) ?></h3><p><?= e((string)$item['description']) ?></p><i><u style="width:<?= (int)$item['percent'] ?>%"></u></i><b><?= min((int)$item['value'],(int)$item['target']) ?> / <?= (int)$item['target'] ?></b></div></article><?php endforeach;?></div>
<?php elseif($tab==='gif'): ?>
<div class="pw-inventory-heading"><div><h2>Мой игровой пак</h2><p>Выберите до 5 GIF отдельно для победы и проигрыша. Частота: 1 — очень часто, 5 — очень редко.</p></div><a class="btn btn-primary" href="<?= e(app_url('/shop.php?tab=gif')) ?>">Купить GIF-паки</a></div>
<form method="post">
<?= csrf_field() ?><input type="hidden" name="action" value="save_gif_loadout">
<div class="pw-gif-loadout">
<?php foreach(['positive'=>'Победа / положительный исход','negative'=>'Проигрыш / отрицательный исход'] as $outcome=>$title): ?>
<article class="pw-gif-loadout-card"><h3><?= e($title) ?></h3><p>Выбранные GIF случайно чередуются. Чем меньше число, тем чаще GIF встречается.</p><div class="pw-gif-loadout-list">
<?php $selectedCount=count($gifSelections[$outcome]??[]); foreach($gifItems as $item): $field=$outcome==='positive'?'positive_self_path':'negative_self_path'; $path=(string)$item[$field]; $checked=array_key_exists((int)$item['id'],$gifSelections[$outcome]??[]); $weight=$gifSelections[$outcome][(int)$item['id']]??3; ?>
<label class="pw-gif-loadout-item"><img class="pw-gif-skeleton" src="<?= e(app_url($path)) ?>" alt="" loading="lazy" decoding="async" width="72" height="72"><span class="gif-meta"><label><input type="checkbox" name="<?= e($outcome) ?>[<?= (int)$item['id'] ?>]" value="<?= (int)$weight ?>" <?= $checked?'checked':'' ?>><span><b><?= e((string)$item['set_name']) ?> · GIF #<?= (int)$item['slot_no'] ?></b><small>Выбрать в мой игровой пак</small></span></label></span><span class="pw-gif-weight"><select name="<?= e($outcome) ?>_weight[<?= (int)$item['id'] ?>]" aria-label="Частота GIF"><option value="1" <?= $weight===1?'selected':'' ?>>1 · часто</option><option value="2" <?= $weight===2?'selected':'' ?>>2</option><option value="3" <?= $weight===3?'selected':'' ?>>3</option><option value="4" <?= $weight===4?'selected':'' ?>>4</option><option value="5" <?= $weight===5?'selected':'' ?>>5 · редко</option></select></span></label>
<?php endforeach; ?></div><div class="pw-gif-count">Сейчас выбрано: <?= $selectedCount ?> / 5</div></article>
<?php endforeach; ?>
</div><button class="btn btn-primary btn-wide" style="margin-top:18px">Сохранить мой игровой пак</button></form>

<?php else: ?>
<div class="pw-inventory-heading"><div><span class="eyebrow">Подарки от друзей</span><h2>Подарки от друзей</h2></div><a class="btn btn-primary" href="<?= e(app_url('/friends.php')) ?>">Друзья</a></div><div class="pw-inventory-gift-grid"><?php foreach($gifts as $gift):?><article><span><?= game_icon('gift') ?></span><div><small><?= e(date('d.m.Y H:i',strtotime((string)$gift['created_at']))) ?></small><h3><?= e((string)$gift['gift_title']) ?></h3><p>От <?= nickname_html((string)$gift['username'],$gift) ?></p><?php if((string)$gift['message']!==''):?><blockquote>«<?= e((string)$gift['message']) ?>»</blockquote><?php endif;?></div><strong><?= game_icon('coins') ?> +<?= number_format((int)$gift['reward_coins'],0,',',' ') ?><?php if((int)$gift['reward_dice']>0):?> · <?= game_icon('dice') ?> +<?= (int)$gift['reward_dice'] ?><?php endif;?></strong></article><?php endforeach;?><?php if(!$gifts):?><div class="empty-state">Подарков пока нет.</div><?php endif;?></div>
<?php endif;?>
</section>
<script src="<?= e(app_url('/assets/js/media.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<?php render_footer(); ?>
