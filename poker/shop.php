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
            $pdo->commit();current_user(true);flash('success','Начислено '.number_format($coins,0,',',' ').' монет.');redirect('/shop.php?tab=currency#coin-packages');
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
            $pdo->commit(); current_user(true); flash('success',$price>0?'GIF-набор куплен и добавлен в коллекцию.':'GIF-набор добавлен в коллекцию.'); redirect('/shop.php?tab=gif');
        }

        throw new RuntimeException('Неизвестное действие.');
    } catch(Throwable $exception){if(isset($pdo)&&$pdo instanceof PDO&&$pdo->inTransaction())$pdo->rollBack();$error=$exception->getMessage();}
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
?>
<section class="panel pw-store-hero">
    <div><span class="eyebrow">Магазин клуба</span><h1>Магазин клуба</h1><p>Коллекционные кости, живые эффекты ника и игровые наборы. Все косметические предметы остаются на аккаунте навсегда.</p></div>
    <div class="pw-store-wallets"><article><?= game_icon('coins') ?><span><small>Монеты</small><b><?= number_format((int)$user['coins'],0,',',' ') ?></b></span></article><article><?= game_icon('dice') ?><span><small>Кости</small><b><?= number_format((int)$user['dice_currency'],0,',',' ') ?></b></span></article></div>
</section>
<?php if($error): ?><div class="alert alert-error"><?= e($error) ?></div><?php endif; ?>
<nav class="panel pw-store-tabs">
    <a class="<?= $tab==='currency'?'active':'' ?>" href="<?= e(app_url('/shop.php?tab=currency')) ?>"><?= game_icon('coins') ?><span><b>Кости и монеты</b><small>Пополнение и обмен</small></span></a>
    <a class="<?= $tab==='dice'?'active':'' ?>" href="<?= e(app_url('/shop.php?tab=dice')) ?>"><?= game_icon('dice') ?><span><b>Скины костей</b><small>Материалы и свечение</small></span></a>
    <a class="<?= $tab==='nicknames'?'active':'' ?>" href="<?= e(app_url('/shop.php?tab=nicknames')) ?>"><?= game_icon('sparkles') ?><span><b>Эффекты ника</b><small>Анимация и переливы</small></span></a>
    <a class="<?= $tab==='gif'?'active':'' ?>" href="<?= e(app_url('/shop.php?tab=gif')) ?>"><?= game_icon('gift') ?><span><b>GIF-реакции</b><small>Ход, победа и минус</small></span></a>
    <a class="<?= $tab==='collections'?'active':'' ?>" href="<?= e(app_url('/shop.php?tab=collections')) ?>"><?= game_icon('inventory') ?><span><b>Коллекции</b><small>Ваши предметы</small></span></a>
</nav>

<?php if($tab==='dice'): ?>
<section class="panel pw-store-section">
    <div class="pw-store-section-head"><div><span class="eyebrow">Мастерская костей</span><h2>Коллекционные кости</h2><p>Выбранный набор отображается во время вашего хода на игровом столе.</p></div><div class="pw-equipped-dice"><?= dice_skin_preview_html(active_dice_skin_for_user((int)$user['id'])) ?><span><small>Сейчас установлено</small><b><?= e(active_dice_skin_for_user((int)$user['id'])['name']) ?></b></span></div></div>
    <div class="pw-dice-store-grid">
        <?php foreach($diceSkins as $skinRow): $skin=catalog_dice_skin($skinRow);$equipped=(int)$skinRow['id']===(int)($user['active_dice_skin_id']??0);$owned=(int)$skinRow['owned']===1||(int)$skinRow['price_dice']===0; ?>
        <article class="pw-dice-product rarity-<?= e((string)$skinRow['rarity']) ?> <?= $equipped?'is-equipped':'' ?>">
            <div class="pw-product-badge"><?= e((string)($skinRow['badge'] ?: strtoupper((string)$skinRow['rarity']))) ?></div>
            <div class="pw-dice-product-stage"><?= dice_skin_preview_html($skin,'large') ?><i></i></div>
            <h3><?= e((string)$skinRow['name']) ?></h3><p><?= e((string)$skinRow['description']) ?></p><div class="pw-product-price"><span>Стоимость</span><b><?= (int)$skinRow['price_dice']===0?'Бесплатно':number_format((int)$skinRow['price_dice'],0,',',' ').' ◆' ?></b></div>
            <?php if($equipped): ?><button class="btn btn-secondary btn-wide" disabled>Используется</button><?php elseif($owned): ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="equip_dice_skin"><input type="hidden" name="skin_id" value="<?= (int)$skinRow['id'] ?>"><input type="hidden" name="return_tab" value="dice"><button class="btn btn-secondary btn-wide">Установить</button></form><?php else: ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="buy_dice_skin"><input type="hidden" name="skin_id" value="<?= (int)$skinRow['id'] ?>"><input type="hidden" name="return_tab" value="dice"><button class="btn btn-primary btn-wide">Купить скин</button></form><?php endif; ?>
        </article><?php endforeach; ?>
    </div>
</section>
<?php elseif($tab==='nicknames'): ?>
<section class="panel pw-store-section">
    <div class="pw-store-section-head"><div><span class="eyebrow">Коллекция <?= $page ?> / <?= $totalPages ?></span><h2>Эффекты игрового ника</h2><p>Эффект работает в профиле, рейтинге, чатах, списке друзей и за столом.</p></div><div class="pw-nick-live-preview"><small>Предпросмотр</small><?= nickname_html((string)$user['username'],$user,'nickname-preview-live') ?></div></div>
    <div class="pw-nickname-store-grid">
        <?php foreach($nicknameStyles as $styleRow): $style=catalog_nickname_style($styleRow);$equipped=(int)$styleRow['id']===(int)($user['nickname_style_id']??0);$owned=(int)$styleRow['owned']===1||(int)$styleRow['price_dice']===0; ?>
        <article class="pw-nickname-product rarity-<?= e((string)$styleRow['rarity']) ?> <?= $equipped?'is-equipped':'' ?>" style="<?= e(nickname_style_vars($style)) ?>"><div class="pw-product-badge"><?= e((string)($styleRow['badge'] ?: strtoupper((string)$styleRow['rarity']))) ?></div><div class="pw-nickname-stage"><span class="<?= e(nickname_style_class($style)) ?>" style="<?= e(nickname_style_vars($style)) ?>"><?= e((string)$user['username']) ?></span></div><h3><?= e((string)$styleRow['name']) ?></h3><p><?= e((string)$styleRow['description']) ?></p><div class="pw-product-price"><span>Стоимость</span><b><?= (int)$styleRow['price_dice']===0?'Бесплатно':number_format((int)$styleRow['price_dice'],0,',',' ').' ◆' ?></b></div><?php if($equipped): ?><button class="btn btn-secondary btn-wide" disabled>Используется</button><?php elseif($owned): ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="equip_style"><input type="hidden" name="style_id" value="<?= (int)$styleRow['id'] ?>"><input type="hidden" name="return_tab" value="nicknames"><input type="hidden" name="return_page" value="<?= $page ?>"><button class="btn btn-secondary btn-wide">Активировать</button></form><?php else: ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="buy_style"><input type="hidden" name="style_id" value="<?= (int)$styleRow['id'] ?>"><input type="hidden" name="return_tab" value="nicknames"><input type="hidden" name="return_page" value="<?= $page ?>"><button class="btn btn-primary btn-wide">Купить эффект</button></form><?php endif; ?></article>
        <?php endforeach; ?>
    </div>
    <?php if($totalPages>1): ?><nav class="shop-pagination"><?php for($i=1;$i<=$totalPages;$i++): ?><a class="<?= $i===$page?'active':'' ?>" href="<?= e(app_url('/shop.php?tab=nicknames&page='.$i)) ?>"><?= $i ?></a><?php endfor; ?></nav><?php endif; ?>
</section>
<?php elseif($tab==='gif'): ?>
<section class="panel pw-store-section">
    <div class="pw-store-section-head"><div><span class="eyebrow">Реакции за столом</span><h2>GIF-реакции</h2><p>Купленные наборы автоматически участвуют в случайном выборе GIF. Группа 1 — положительный результат, группа 2 — отрицательный.</p></div></div>
    <div class="pw-gif-pack-grid">
    <?php foreach($gifSets as $gif): $owned=(int)$gif['owned']===1 || (int)$gif['price_dice']===0; $items=$gifItemsBySet[(int)$gif['id']]??[]; ?>
      <article class="pw-gif-pack-card <?= $owned?'is-owned':'' ?>">
        <div class="pw-gif-pack-previews">
        <?php foreach(array_slice($items,0,3) as $item): ?><img class="pw-gif-skeleton" src="<?= e(app_url((string)$item['positive_self_path'])) ?>" alt="" loading="lazy" decoding="async" width="160" height="160"><?php endforeach; ?>
        </div>
        <small><?= (int)$gif['price_dice']===0?'Дефолтный пак':'Платный пак' ?></small><h3><?= e((string)$gif['name']) ?></h3><p><?= e((string)$gif['description']) ?></p>
        <div class="pw-gif-pack-price"><span>Стоимость</span><b><?= (int)$gif['price_dice']===0?'Бесплатно':number_format((int)$gif['price_dice'],0,',',' ').' ◆' ?></b></div>
        <?php if($owned): ?><button class="btn btn-secondary btn-wide" disabled><?= (int)$gif['price_dice']===0?'Уже установлен':'Куплено' ?></button><?php else: ?><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="buy_combo_gif_set"><input type="hidden" name="gif_set_id" value="<?= (int)$gif['id'] ?>"><button class="btn btn-primary btn-wide">Купить пак</button></form><?php endif; ?>
      </article>
    <?php endforeach; ?>
    </div>
    <div class="pw-store-section-head" style="margin-top:22px"><div><span class="eyebrow">Мой игровой пак</span><h3>После покупки настройте свой набор в Инвентаре</h3><p>До 5 любых GIF отдельно для победы и проигрыша. Частота показа задаётся от 1 до 5.</p></div><a class="btn btn-secondary" href="<?= e(app_url('/inventory.php?tab=gif')) ?>">Настроить мой пак</a></div>
</section>
<?php elseif($tab==='collections'): ?>
<section class="pw-collection-dashboard">
    <article class="panel pw-collection-summary"><span><?= game_icon('dice') ?></span><div><small>Скины костей</small><h2><?= $ownedDiceCount ?> в коллекции</h2><p>Меняйте материал костей без повторной покупки.</p></div><a class="btn btn-secondary" href="<?= e(app_url('/inventory.php?tab=dice')) ?>">Открыть</a></article>
    <article class="panel pw-collection-summary"><span><?= game_icon('sparkles') ?></span><div><small>Эффекты ника</small><h2><?= $ownedNickCount ?> в коллекции</h2><p>Все приобретённые анимации доступны навсегда.</p></div><a class="btn btn-secondary" href="<?= e(app_url('/inventory.php?tab=nicknames')) ?>">Открыть</a></article>
    <section class="panel pw-gift-showcase"><div class="pw-store-section-head"><div><span class="eyebrow">Подарки друзьям</span><h2>Клубная витрина</h2><p>Подарки отправляются только игрокам из списка друзей.</p></div><a class="btn btn-primary" href="<?= e(app_url('/friends.php')) ?>">Выбрать друга</a></div><div class="pw-gift-showcase-grid"><?php foreach($giftCatalog as $gift): ?><article class="rarity-<?= e((string)$gift['rarity']) ?>"><span><?= game_icon((string)$gift['icon']) ?></span><h3><?= e((string)$gift['title']) ?></h3><p><?= e((string)$gift['description']) ?></p><b><?= (int)$gift['price_dice'] ?> ◆</b></article><?php endforeach; ?></div></section>
</section>
<?php else: ?>
<section class="pw-currency-store">
    <?php /* Without a provider this strip only told the player that the payment
             module is not set up — a message for the owner, shown to everyone, on
             a page where the rouble packages below already hide for the same
             reason. Same condition, same result. */ ?>
    <?php if ($providers): ?>
    <div class="panel pw-payment-strip"><span>Способы оплаты</span><div><?php foreach($providers as $provider): ?><b><i><?= e(payment_provider_mark($provider)) ?></i><?= e(payment_provider_label($provider)) ?></b><?php endforeach; ?></div></div>
    <?php endif; ?>
    <?php /* Real-money top-ups stay hidden until a payment provider is
   configured — otherwise the page advertises packages behind a dead
   "Оплата недоступна" button. */ ?>
    <?php if ($providers): ?>
    <section class="panel pw-store-section"><div class="pw-store-section-head"><div><span class="eyebrow">Пополнение за рубли</span><h2>Наборы костей</h2></div></div><div class="pw-currency-product-grid"><?php foreach($packages as $package): $total=(int)round((int)$package['dice_amount']*(1+(int)$package['bonus_percent']/100)); ?><article><span class="pw-currency-art"><?= game_icon('dice') ?></span><small>POKER WARS VAULT</small><h3><?= e((string)$package['title']) ?></h3><b><?= number_format($total,0,',',' ') ?> костей</b><?php if((int)$package['bonus_percent']>0): ?><em>+<?= (int)$package['bonus_percent'] ?>% бонус</em><?php endif; ?><strong><?= number_format((float)$package['price_rub'],0,',',' ') ?> ₽</strong><div><?php foreach($providers as $provider): ?><button class="btn <?= in_array($provider,['yookassa','bank_card','sbp_qr'],true)?'btn-primary':'btn-secondary' ?> btn-wide payment-provider-button" data-buy-package="<?= (int)$package['id'] ?>" data-provider="<?= e($provider) ?>"><?= e(payment_provider_label($provider)) ?></button><?php endforeach; ?><?php if(!$providers): ?><button class="btn btn-secondary btn-wide" disabled>Оплата недоступна</button><?php endif; ?></div></article><?php endforeach; ?></div></section>
    <?php endif; ?>
    <section class="panel pw-store-section" id="coin-packages"><div class="pw-store-section-head"><div><span class="eyebrow">Обмен внутри игры</span><h2>Монеты за кости</h2></div></div><div class="pw-currency-product-grid"><?php foreach($coinPackages as $package): $coins=(int)round((int)$package['coins_amount']*(1+(int)$package['bonus_percent']/100)); ?><article><span class="pw-currency-art coins"><?= game_icon('coins') ?></span><small><?= e((string)$package['badge']) ?></small><h3><?= e((string)$package['title']) ?></h3><b><?= number_format($coins,0,',',' ') ?> монет</b><?php if((int)$package['bonus_percent']>0): ?><em>+<?= (int)$package['bonus_percent'] ?>% бонус</em><?php endif; ?><strong><?= number_format((int)$package['price_dice'],0,',',' ') ?> ◆</strong><form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="buy_coin_package"><input type="hidden" name="coin_package_id" value="<?= (int)$package['id'] ?>"><button class="btn btn-primary btn-wide">Получить монеты</button></form></article><?php endforeach; ?></div></section>
</section>
<?php endif; ?>
<script src="<?= e(app_url('/assets/js/shop.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<script src="<?= e(app_url('/assets/js/media.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<?php render_footer(); ?>
