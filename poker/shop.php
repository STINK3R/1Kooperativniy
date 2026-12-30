<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user = require_auth();
$error = '';
$tab = (string)($_GET['tab'] ?? $_POST['return_tab'] ?? 'currency');
if (!in_array($tab,['currency','dice','nicknames','gif','collections'],true)) $tab='currency';
$page = max(1,(int)($_GET['page'] ?? $_POST['return_page'] ?? 1));

if ($_SERVER['REQUEST_METHOD']==='POST') {
    try {
        verify_csrf($_POST['csrf'] ?? null);
        $action=(string)($_POST['action'] ?? '');
        $pdo=db();

        if ($action==='buy_coin_package') {
            $packageId=(int)($_POST['coin_package_id'] ?? 0);
            $pdo->beginTransaction();
            $stmt=$pdo->prepare('SELECT * FROM coin_packages WHERE id=? AND is_active=1 FOR UPDATE');$stmt->execute([$packageId]);$package=$stmt->fetch();
            if(!$package) throw new RuntimeException('Набор монет больше недоступен.');
            $stmt=$pdo->prepare('SELECT dice_currency FROM users WHERE id=? FOR UPDATE');$stmt->execute([(int)$user['id']]);
            if((int)$stmt->fetchColumn()<(int)$package['price_dice']) throw new RuntimeException('Недостаточно костей.');
            $coins=(int)round((int)$package['coins_amount']*(1+(int)$package['bonus_percent']/100));
            $pdo->prepare('UPDATE users SET dice_currency=dice_currency-?,coins=coins+? WHERE id=?')->execute([(int)$package['price_dice'],$coins,(int)$user['id']]);
            create_notification($pdo,(int)$user['id'],'shop','Набор монет приобретён','На баланс начислено '.number_format($coins,0,',',' ').' монет.','/shop.php');
            $pdo->commit();current_user(true);flash_gain($coins,0,'[data-coin-package="'.$packageId.'"]');flash('success','Начислено '.number_format($coins,0,',',' ').' монет.');redirect('/shop.php?tab=currency#coin-packages');
        }

        if (in_array($action,['buy_style','equip_style'],true)) {
            $styleId=(int)($_POST['style_id'] ?? 0);
            $pdo->beginTransaction();
            $stmt=$pdo->prepare('SELECT * FROM nickname_colors WHERE id=? AND is_active=1 FOR UPDATE');$stmt->execute([$styleId]);$row=$stmt->fetch();
            if(!$row) throw new RuntimeException('Эффект больше недоступен.');
            $ownedStmt=$pdo->prepare('SELECT 1 FROM user_nickname_colors WHERE user_id=? AND color_id=?');$ownedStmt->execute([(int)$user['id'],$styleId]);
            $alreadyOwned=(bool)$ownedStmt->fetchColumn();
            $owned=$alreadyOwned || (int)$row['price_dice']===0;
            if(!$alreadyOwned && (int)$row['price_dice']===0){$pdo->prepare('INSERT IGNORE INTO user_nickname_colors (user_id,color_id) VALUES (?,?)')->execute([(int)$user['id'],$styleId]);}
            if($action==='buy_style'&&!$owned){
                $balanceStmt=$pdo->prepare('SELECT dice_currency FROM users WHERE id=? FOR UPDATE');$balanceStmt->execute([(int)$user['id']]);
                if((int)$balanceStmt->fetchColumn()<(int)$row['price_dice']) throw new RuntimeException('Недостаточно костей.');
                $pdo->prepare('UPDATE users SET dice_currency=dice_currency-? WHERE id=?')->execute([(int)$row['price_dice'],(int)$user['id']]);
                $pdo->prepare('INSERT INTO user_nickname_colors (user_id,color_id) VALUES (?,?)')->execute([(int)$user['id'],$styleId]);$owned=true;
                reward_add($pdo,(int)$user['id'],'shop','Новый эффект ника','Уже включён: его видят все игроки',[['type'=>'nick','style_id'=>$styleId]]);
            }
            if(!$owned) throw new RuntimeException('Сначала приобретите эффект.');
            $style=catalog_nickname_style($row);
            $pdo->prepare('UPDATE users SET nickname_color=?,nickname_color_secondary=?,nickname_color_tertiary=?,nickname_effect=?,nickname_style_id=? WHERE id=?')->execute([$style['primary'],$style['secondary'],$style['tertiary'],$style['effect'],$styleId,(int)$user['id']]);
            $pdo->commit();current_user(true);flash('success',$action==='buy_style'?'Эффект куплен и активирован.':'Эффект активирован.');redirect('/shop.php?tab=nicknames&page='.$page);
        }

        if (in_array($action,['buy_dice_skin','equip_dice_skin'],true)) {
            $skinId=(int)($_POST['skin_id'] ?? 0);
            $pdo->beginTransaction();
            $stmt=$pdo->prepare('SELECT * FROM dice_skins WHERE id=? AND is_active=1 FOR UPDATE');$stmt->execute([$skinId]);$row=$stmt->fetch();
            if(!$row) throw new RuntimeException('Скин костей больше недоступен.');
            $ownedStmt=$pdo->prepare('SELECT 1 FROM user_dice_skins WHERE user_id=? AND skin_id=?');$ownedStmt->execute([(int)$user['id'],$skinId]);
            $alreadyOwned=(bool)$ownedStmt->fetchColumn();
            $owned=$alreadyOwned || (int)$row['price_dice']===0;
            if(!$alreadyOwned && (int)$row['price_dice']===0){$pdo->prepare('INSERT IGNORE INTO user_dice_skins (user_id,skin_id) VALUES (?,?)')->execute([(int)$user['id'],$skinId]);}
            if($action==='buy_dice_skin'&&!$owned){
                $balanceStmt=$pdo->prepare('SELECT dice_currency FROM users WHERE id=? FOR UPDATE');$balanceStmt->execute([(int)$user['id']]);
                if((int)$balanceStmt->fetchColumn()<(int)$row['price_dice']) throw new RuntimeException('Недостаточно костей.');
                $pdo->prepare('UPDATE users SET dice_currency=dice_currency-? WHERE id=?')->execute([(int)$row['price_dice'],(int)$user['id']]);
                $pdo->prepare('INSERT INTO user_dice_skins (user_id,skin_id) VALUES (?,?)')->execute([(int)$user['id'],$skinId]);$owned=true;
                reward_add($pdo,(int)$user['id'],'shop','Новые кости','Уже на столе: их видят все игроки',[['type'=>'skin','skin_id'=>$skinId]]);
            }
            if(!$owned) throw new RuntimeException('Сначала приобретите скин.');
            $pdo->prepare('UPDATE users SET active_dice_skin_id=? WHERE id=?')->execute([$skinId,(int)$user['id']]);
            $pdo->commit();current_user(true);flash('success',$action==='buy_dice_skin'?'Скин куплен и установлен.':'Скин костей установлен.');redirect('/shop.php?tab=dice');
        }
        if ($action==='buy_combo_gif_set') {
            $setId=(int)($_POST['gif_set_id'] ?? 0);
            $pdo->beginTransaction();
            $stmt=$pdo->prepare('SELECT * FROM combo_gif_sets WHERE id=? AND is_active=1 FOR UPDATE');$stmt->execute([$setId]);$set=$stmt->fetch();
            if(!$set) throw new RuntimeException('GIF-набор больше недоступен.');
            $ownedStmt=$pdo->prepare('SELECT 1 FROM user_combo_gif_sets WHERE user_id=? AND set_id=?');$ownedStmt->execute([(int)$user['id'],$setId]);
            if($ownedStmt->fetchColumn()) throw new RuntimeException('Этот GIF-набор уже добавлен в коллекцию.');
            $price=(int)$set['price_dice'];
            if($price>0){
                $balanceStmt=$pdo->prepare('SELECT dice_currency FROM users WHERE id=? FOR UPDATE');$balanceStmt->execute([(int)$user['id']]);
                if((int)$balanceStmt->fetchColumn()<$price) throw new RuntimeException('Недостаточно костей.');
                $pdo->prepare('UPDATE users SET dice_currency=dice_currency-? WHERE id=?')->execute([$price,(int)$user['id']]);
            }
            $pdo->prepare('INSERT IGNORE INTO user_combo_gif_sets (user_id,set_id) VALUES (?,?)')->execute([(int)$user['id'],$setId]);
            if($price>0) reward_add($pdo,(int)$user['id'],'shop','Новые реакции','Выберите любимые в инвентаре',[['type'=>'gifs','set_id'=>$setId]],'/inventory.php?tab=gif','Настроить');
            $pdo->commit(); current_user(true); flash('success',$price>0?'GIF-набор куплен и добавлен в коллекцию.':'GIF-набор добавлен в коллекцию.'); redirect('/shop.php?tab=gif');
        }

        throw new RuntimeException('Неизвестное действие.');
    } catch(Throwable $exception){if(isset($pdo)&&$pdo instanceof PDO&&$pdo->inTransaction())$pdo->rollBack();$error=public_error_message($exception);}
}

$user=current_user(true);
$packages=db()->query('SELECT * FROM payment_packages WHERE is_active=1 ORDER BY sort_order,id')->fetchAll();
$coinPackages=db()->query('SELECT * FROM coin_packages WHERE is_active=1 ORDER BY sort_order,id')->fetchAll();
$providers=payment_enabled_providers();
$diceStmt=db()->prepare('SELECT ds.*,CASE WHEN uds.id IS NULL THEN 0 ELSE 1 END owned FROM dice_skins ds LEFT JOIN user_dice_skins uds ON uds.skin_id=ds.id AND uds.user_id=? WHERE ds.is_active=1 ORDER BY ds.sort_order,ds.id');
$diceStmt->execute([(int)$user['id']]);$diceSkins=$diceStmt->fetchAll();
$perPage=8;$totalStyles=(int)db()->query('SELECT COUNT(*) FROM nickname_colors WHERE is_active=1')->fetchColumn();$totalPages=max(1,(int)ceil($totalStyles/$perPage));$page=min($page,$totalPages);$offset=($page-1)*$perPage;
$styleStmt=db()->prepare('SELECT nc.*,CASE WHEN unc.id IS NULL THEN 0 ELSE 1 END owned FROM nickname_colors nc LEFT JOIN user_nickname_colors unc ON unc.color_id=nc.id AND unc.user_id=? WHERE nc.is_active=1 ORDER BY nc.sort_order,nc.id LIMIT '.$perPage.' OFFSET '.$offset);
$styleStmt->execute([(int)$user['id']]);$nicknameStyles=$styleStmt->fetchAll();
$ownedDiceStmt=db()->prepare('SELECT COUNT(*) FROM user_dice_skins WHERE user_id=?');$ownedDiceStmt->execute([(int)$user['id']]);$ownedDiceCount=(int)$ownedDiceStmt->fetchColumn();
$ownedNickStmt=db()->prepare('SELECT COUNT(*) FROM user_nickname_colors WHERE user_id=?');$ownedNickStmt->execute([(int)$user['id']]);$ownedNickCount=(int)$ownedNickStmt->fetchColumn();
$giftCatalog=db()->query('SELECT * FROM friend_gift_catalog WHERE is_active=1 ORDER BY sort_order,id')->fetchAll();
$gifStmt=db()->prepare('SELECT gs.*,CASE WHEN ugs.id IS NULL THEN 0 ELSE 1 END owned FROM combo_gif_sets gs LEFT JOIN user_combo_gif_sets ugs ON ugs.set_id=gs.id AND ugs.user_id=? WHERE gs.is_active=1 ORDER BY gs.price_dice,gs.sort_order,gs.id');$gifStmt->execute([(int)$user['id']]);$gifSets=$gifStmt->fetchAll();
$gifItemsStmt=db()->query('SELECT * FROM combo_gif_items WHERE is_active=1 ORDER BY set_id,slot_no');$gifItemsBySet=[];foreach($gifItemsStmt->fetchAll() as $item)$gifItemsBySet[(int)$item['set_id']][]=$item;
render_header('Магазин','shop');
$equippedSkin = active_dice_skin_for_user((int)$user['id']);
$diceIcon = game_icon('dice');
$price = static function (int $amount) use ($diceIcon): string {
    if ($amount === 0) return '<span class="cl-price is-free">Бесплатно</span>';
    return '<span class="cl-price">' . $diceIcon . number_format($amount, 0, ',', ' ') . '</span>';
};
$tabs = [
    'currency' => ['coins', 'Валюта'],
    'dice' => ['dice', 'Скины костей'],
    'nicknames' => ['sparkles', 'Эффекты ника'],
    'gif' => ['gift', 'GIF-реакции'],
    'collections' => ['friends', 'Подарки друзьям'],
];
?>
<header class="cl-head">
    <div>
        <h1>Магазин</h1>
        <p class="cl-head-desc">Скины костей, эффекты ника и реакции остаются на аккаунте навсегда.</p>
    </div>
</header>
<?php if($error): ?><div class="cl-alert is-error" style="margin-bottom:16px"><?= e($error) ?></div><?php endif; ?>
<nav class="cl-tabs" aria-label="Разделы магазина">
    <?php foreach ($tabs as $key => [$icon, $label]): ?>
        <a class="<?= $tab===$key?'is-active':'' ?>" href="<?= e(app_url('/shop.php?tab='.$key)) ?>"<?= $tab===$key?' aria-current="page"':'' ?>><?= game_icon($icon) ?><?= e($label) ?></a>
    <?php endforeach; ?>
</nav>

<?php if($tab==='dice'): ?>
    <div class="cl-section-title">
        <span class="cl-muted" style="font-size:14px">Ваш скин видят все игроки за столом</span>
        <div class="cl-current"><?= dice_skin_preview_html($equippedSkin) ?><span><small>Сейчас за столом</small><b><?= e($equippedSkin['name']) ?></b></span></div>
    </div>
    <div class="cl-grid">
        <?php foreach($diceSkins as $skinRow): $skin=catalog_dice_skin($skinRow);$equipped=(int)$skinRow['id']===(int)($user['active_dice_skin_id']??0);$owned=(int)$skinRow['owned']===1||(int)$skinRow['price_dice']===0; ?>
        <article class="cl-product rarity-<?= e((string)$skinRow['rarity']) ?> <?= $equipped?'is-equipped':'' ?>">
            <div class="cl-product-stage"><?php if($equipped): ?><span class="cl-tag is-gold">Установлен</span><?php endif; ?><?= dice_skin_preview_html($skin,'large') ?></div>
            <div class="cl-product-body"><span class="cl-rarity"><?= e(rarity_label((string)$skinRow['rarity'])) ?></span><h3><?= e((string)$skinRow['name']) ?></h3><p><?= e((string)$skinRow['description']) ?></p></div>
            <div class="cl-product-foot">
                <?= $owned ? '<span class="cl-muted" style="font-size:13.5px">В коллекции</span>' : $price((int)$skinRow['price_dice']) ?>
                <?php if($equipped): ?><span class="cl-btn is-sm is-done">Используется</span>
                <?php elseif($owned): ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="equip_dice_skin"><input type="hidden" name="skin_id" value="<?= (int)$skinRow['id'] ?>"><input type="hidden" name="return_tab" value="dice"><button class="cl-btn is-sm">Установить</button></form>
                <?php else: ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="buy_dice_skin"><input type="hidden" name="skin_id" value="<?= (int)$skinRow['id'] ?>"><input type="hidden" name="return_tab" value="dice"><button class="cl-btn is-sm is-primary">Купить</button></form><?php endif; ?>
            </div>
        </article>
        <?php endforeach; ?>
    </div>

<?php elseif($tab==='nicknames'): ?>
    <div class="cl-section-title">
        <h2>Эффекты ника <small>страница <?= $page ?> из <?= $totalPages ?></small></h2>
        <span class="cl-muted" style="font-size:14px">Видны в чатах, рейтинге, профиле и за столом</span>
    </div>
    <div class="cl-grid">
        <?php foreach($nicknameStyles as $styleRow): $style=catalog_nickname_style($styleRow);$equipped=(int)$styleRow['id']===(int)($user['nickname_style_id']??0);$owned=(int)$styleRow['owned']===1||(int)$styleRow['price_dice']===0; ?>
        <article class="cl-product rarity-<?= e((string)$styleRow['rarity']) ?> <?= $equipped?'is-equipped':'' ?>">
            <div class="cl-product-stage"><?php if($equipped): ?><span class="cl-tag is-gold">Активен</span><?php endif; ?><span class="cl-product-nick <?= e(nickname_style_class($style)) ?>" style="<?= e(nickname_style_vars($style)) ?>"><?= e((string)$user['username']) ?></span></div>
            <div class="cl-product-body"><span class="cl-rarity"><?= e(rarity_label((string)$styleRow['rarity'])) ?></span><h3><?= e((string)$styleRow['name']) ?></h3><p><?= e((string)$styleRow['description']) ?></p></div>
            <div class="cl-product-foot">
                <?= $owned ? '<span class="cl-muted" style="font-size:13.5px">В коллекции</span>' : $price((int)$styleRow['price_dice']) ?>
                <?php if($equipped): ?><span class="cl-btn is-sm is-done">Активен</span>
                <?php elseif($owned): ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="equip_style"><input type="hidden" name="style_id" value="<?= (int)$styleRow['id'] ?>"><input type="hidden" name="return_tab" value="nicknames"><input type="hidden" name="return_page" value="<?= $page ?>"><button class="cl-btn is-sm">Включить</button></form>
                <?php else: ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="buy_style"><input type="hidden" name="style_id" value="<?= (int)$styleRow['id'] ?>"><input type="hidden" name="return_tab" value="nicknames"><input type="hidden" name="return_page" value="<?= $page ?>"><button class="cl-btn is-sm is-primary">Купить</button></form><?php endif; ?>
            </div>
        </article>
        <?php endforeach; ?>
    </div>
    <?php if($totalPages>1): ?><nav class="cl-pager" aria-label="Страницы"><?php for($i=1;$i<=$totalPages;$i++): ?><a class="<?= $i===$page?'is-active':'' ?>" href="<?= e(app_url('/shop.php?tab=nicknames&page='.$i)) ?>"<?= $i===$page?' aria-current="page"':'' ?>><?= $i ?></a><?php endfor; ?></nav><?php endif; ?>

<?php elseif($tab==='gif'): ?>
    <div class="cl-section-title">
        <h2>GIF-реакции</h2>
        <span class="cl-muted" style="font-size:14px">Показываются за столом после записи комбинации</span>
    </div>
    <div class="cl-grid" style="--min:260px">
    <?php foreach($gifSets as $gif): $owned=(int)$gif['owned']===1 || (int)$gif['price_dice']===0; $items=$gifItemsBySet[(int)$gif['id']]??[]; ?>
        <article class="cl-product <?= $owned?'is-equipped':'' ?>">
            <div class="cl-product-stage" style="height:130px"><div class="cl-pack-previews"><?php foreach(array_slice($items,0,3) as $item): ?><img class="pw-gif-skeleton" src="<?= e(app_url((string)$item['positive_self_path'])) ?>" alt="" loading="lazy" decoding="async" width="160" height="130"><?php endforeach; ?></div></div>
            <div class="cl-product-body"><span class="cl-rarity"><?= count($items) ?> GIF</span><h3><?= e((string)$gif['name']) ?></h3><p><?= e((string)$gif['description']) ?></p></div>
            <div class="cl-product-foot">
                <?= $owned ? '<span class="cl-muted" style="font-size:13.5px">' . ((int)$gif['price_dice']===0 ? 'Входит в игру' : 'В коллекции') . '</span>' : $price((int)$gif['price_dice']) ?>
                <?php if($owned): ?><span class="cl-btn is-sm is-done">Есть</span><?php else: ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="buy_combo_gif_set"><input type="hidden" name="gif_set_id" value="<?= (int)$gif['id'] ?>"><button class="cl-btn is-sm is-primary">Купить</button></form><?php endif; ?>
            </div>
        </article>
    <?php endforeach; ?>
    </div>
    <div class="cl-note"><span><b>Свой набор реакций.</b> Выберите до 5 GIF для удачных и неудачных ходов и задайте, как часто их показывать.</span><a class="cl-btn is-sm" href="<?= e(app_url('/inventory.php?tab=gif')) ?>">Настроить</a></div>

<?php elseif($tab==='collections'): ?>
    <div class="cl-section-title">
        <h2>Подарки друзьям</h2>
        <a class="cl-btn is-sm is-primary" href="<?= e(app_url('/friends.php')) ?>"><?= game_icon('friends') ?>Выбрать друга</a>
    </div>
    <p class="cl-muted" style="margin:-4px 0 16px">Подарок оплачивается костями, а друг сразу получает монеты. Дарить можно только друзьям.</p>
    <div class="cl-gift-grid">
        <?php foreach($giftCatalog as $gift): ?>
            <div class="cl-gift-card rarity-<?= e((string)$gift['rarity']) ?>">
                <span class="cl-row-icon is-gold"><?= game_icon((string)$gift['icon']) ?></span>
                <b><?= e((string)$gift['title']) ?></b>
                <p><?= e((string)$gift['description']) ?></p>
                <span class="cl-gift-reward"><span><?= game_icon('coins') ?>+<?= number_format((int)$gift['reward_coins'],0,',',' ') ?> другу</span></span>
                <?= $price((int)$gift['price_dice']) ?>
            </div>
        <?php endforeach; ?>
    </div>
    <div class="cl-note"><span><b>Ваша коллекция:</b> <?= $ownedDiceCount ?> скинов костей и <?= $ownedNickCount ?> эффектов ника.</span><a class="cl-btn is-sm" href="<?= e(app_url('/inventory.php')) ?>">Открыть инвентарь</a></div>

<?php else: ?>
    <?php if ($providers): ?>
        <div class="cl-section-title"><h2>Кости за рубли</h2><div class="cl-providers"><?php foreach($providers as $provider): ?><span class="cl-tag"><?= e(payment_provider_label($provider)) ?></span><?php endforeach; ?></div></div>
        <div class="cl-grid" style="--min:220px">
            <?php foreach($packages as $package): $total=(int)round((int)$package['dice_amount']*(1+(int)$package['bonus_percent']/100)); ?>
            <article class="cl-product">
                <div class="cl-product-stage" style="height:120px"><span class="cl-currency-art"><?= game_icon('dice') ?></span><?php if((int)$package['bonus_percent']>0): ?><span class="cl-tag is-green">+<?= (int)$package['bonus_percent'] ?>%</span><?php endif; ?></div>
                <div class="cl-product-body"><h3><?= e((string)$package['title']) ?></h3><span class="cl-amount"><?= number_format($total,0,',',' ') ?> <small class="cl-muted" style="font-size:14px;font-weight:500">костей</small></span></div>
                <div class="cl-product-foot"><span class="cl-price" style="font-size:18px"><?= number_format((float)$package['price_rub'],0,',',' ') ?> ₽</span></div>
                <div class="cl-provider-buttons"><?php foreach($providers as $index => $provider): ?><button class="cl-btn is-sm is-block <?= $index===0?'is-primary':'' ?>" type="button" data-buy-package="<?= (int)$package['id'] ?>" data-provider="<?= e($provider) ?>"><?= count($providers) > 1 ? e(payment_provider_label($provider)) : 'Купить' ?></button><?php endforeach; ?></div>
            </article>
            <?php endforeach; ?>
        </div>
    <?php endif; ?>
    <div class="cl-section-title" id="coin-packages"><h2>Монеты за кости</h2><span class="cl-muted" style="font-size:14px">Монеты нужны для ставок за столом</span></div>
    <div class="cl-grid" style="--min:220px">
        <?php foreach($coinPackages as $package): $coins=(int)round((int)$package['coins_amount']*(1+(int)$package['bonus_percent']/100)); ?>
        <article data-coin-package="<?= (int)$package['id'] ?>" class="cl-product">
            <div class="cl-product-stage" style="height:120px"><span class="cl-currency-art is-coins"><?= game_icon('coins') ?></span><?php if((int)$package['bonus_percent']>0): ?><span class="cl-tag is-green">+<?= (int)$package['bonus_percent'] ?>%</span><?php elseif((string)$package['badge']!==''): ?><span class="cl-tag"><?= e((string)$package['badge']) ?></span><?php endif; ?></div>
            <div class="cl-product-body"><h3><?= e((string)$package['title']) ?></h3><span class="cl-amount"><?= number_format($coins,0,',',' ') ?> <small class="cl-muted" style="font-size:14px;font-weight:500">монет</small></span></div>
            <div class="cl-product-foot"><?= $price((int)$package['price_dice']) ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="buy_coin_package"><input type="hidden" name="coin_package_id" value="<?= (int)$package['id'] ?>"><button class="cl-btn is-sm is-primary" <?= (int)$user['dice_currency'] < (int)$package['price_dice'] ? 'disabled title="Недостаточно костей"' : '' ?>>Обменять</button></form></div>
        </article>
        <?php endforeach; ?>
    </div>
<?php endif; ?>
<script src="<?= e(asset_url('/assets/js/dice3d.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/shop.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/media.js')) ?>"></script>
<?php render_footer(); ?>
