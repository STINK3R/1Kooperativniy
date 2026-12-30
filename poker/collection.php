<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';

$viewer = require_auth();
$pdo = db();
$ownerId = max(1, (int)($_GET['user'] ?? $viewer['id']));
$isOwn = $ownerId === (int)$viewer['id'];

$stmt = $pdo->prepare('SELECT id,username,nickname_color,nickname_color_secondary,nickname_color_tertiary,nickname_effect,nickname_style_id,hero_collector_at FROM users WHERE id=? AND is_banned=0 LIMIT 1');
$stmt->execute([$ownerId]);
$owner = $stmt->fetch();
if (!$owner) {
    flash('error', 'Игрок не найден.');
    redirect('/collection.php');
}

$pack = null;
$packCount = 0;
$nextPackAt = null;
if ($isOwn) {
    try { hero_cards_reconcile_user($pdo, $ownerId); } catch (Throwable $ignored) {}
    try { $pack = hero_pack_ensure($pdo, $ownerId); } catch (Throwable $ignored) {}
    $packCount = $pack ? hero_unopened_packs($pdo, $ownerId) : 0;
    if (!$pack) $nextPackAt = hero_next_pack_at($pdo, $ownerId);
    mark_notifications_read($ownerId, ['hero_pack', 'hero_card_won', 'hero_card_lost', 'hero_collector', 'hero_perk']);
}

$cards = hero_cards_all($pdo);
$owned = hero_user_cards($pdo, $ownerId);
$total = count($cards);
$ownedCount = count(array_intersect_key($owned, $cards));
$percent = $total > 0 ? (int)floor($ownedCount * 100 / $total) : 0;
$factions = hero_factions();
$combos = classic_category_catalog();
// Бонусы на обороте видит только сам игрок
$perks = $isOwn ? hero_perks_for_user($pdo, $ownerId, array_keys(array_intersect_key($owned, $cards))) : [];

// Сила фракции: лучшая сила, с которой карта из неё пойдёт в бой прямо сейчас.
$factionLuck = [];
if ($isOwn) {
    foreach ($owned as $cardId => $_row) {
        if (!isset($cards[$cardId]) || (string)$cards[$cardId]['rarity'] === 'legendary') continue;
        $luck = hero_luck_breakdown($pdo, $ownerId, $cardId, null, $owned)['luck'];
        $faction = (string)$cards[$cardId]['faction'];
        $factionLuck[$faction] = max($factionLuck[$faction] ?? 0, $luck);
    }
}
$byFaction = [];
foreach ($cards as $id => $card) $byFaction[(string)$card['faction']][$id] = $card;

$stakeStats = ['won' => 0, 'lost' => 0];
$stmt = $pdo->prepare("SELECT 'won' status,COUNT(*) c FROM hero_card_stakes WHERE transferred_to=? AND status='lost' UNION ALL SELECT 'lost',COUNT(*) FROM hero_card_stakes WHERE user_id=? AND status='lost'");
$stmt->execute([$ownerId, $ownerId]);
foreach ($stmt->fetchAll() as $row) $stakeStats[(string)$row['status']] = (int)$row['c'];

$title = $isOwn ? 'Коллекция героев' : 'Коллекция игрока';
render_header($title, 'collection');
?>
<div data-collection-page>
<header class="cl-head">
    <div>
        <h1><?= $isOwn ? 'Коллекция героев' : 'Коллекция ' . nickname_html((string)$owner['username'], $owner) ?></h1>
        <p class="cl-head-desc"><?= $isOwn ? 'Собирайте героев РефСейл, ставьте карту на партию и усиливайте свою комбинацию.' : 'Карты, которые есть у игрока. Какую он поставит в игре, видно только после партии.' ?></p>
    </div>
    <?php if (!$isOwn): ?><div class="cl-head-actions"><a class="cl-btn" href="<?= e(app_url('/profile.php?id=' . $ownerId)) ?>"><?= game_icon('profile') ?>Профиль</a></div><?php endif; ?>
</header>

<section class="cl-card cl-card-pad cc-hero" style="margin-bottom:16px">
    <div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <b style="font-size:28px;line-height:1"><?= $ownedCount ?><span class="cl-muted" style="font-size:16px"> / <?= $total ?></span></b>
            <span class="cl-muted">карт в коллекции</span>
            <?php if (!empty($owner['hero_collector_at'])): ?><span class="collector-title">Коллекционер РефСейл</span><?php endif; ?>
        </div>
        <div class="cc-progress" aria-hidden="true"><i style="width:<?= $percent ?>%"></i></div>
        <div class="cc-stats">
            <span>Выиграно карт: <b><?= $stakeStats['won'] ?></b></span>
            <span>Проиграно: <b><?= $stakeStats['lost'] ?></b></span>
            <?php if (empty($owner['hero_collector_at'])): ?><span>За полную коллекцию — титул, золотая рамка и эффект ника</span><?php endif; ?>
        </div>
        <?php if ($isOwn): ?><button class="cc-motion" type="button" data-motion-toggle aria-pressed="true"><?= game_icon('sparkles') ?><span>Анимации: полные</span></button><?php endif; ?>
    </div>
    <?php if ($isOwn): ?>
        <?php if ($pack): ?>
            <div class="cc-pack is-ready<?= !empty($pack['expires_at']) ? ' has-until' : '' ?>">
                <span class="cc-pack-box" aria-hidden="true" data-pack-still>🎁</span>
                <?php $packTitle = ['prize' => 'Призовой пак', 'admin' => 'Пак в подарок', 'referral' => 'Пак за друга'][(string)($pack['source'] ?? '')] ?? 'Пак недели готов'; ?>
                <div><b><?= e($packTitle) ?><?= $packCount > 1 ? ' · ещё ' . ($packCount - 1) . ' ' . e(hero_packs_word($packCount - 1)) . ' ждут' : '' ?></b><br><small><?= hero_pack_size() ?> карт · минимум одна новая</small>
                    <?php if (!empty($pack['expires_at'])): $packUntil = strtotime((string)$pack['expires_at']); ?>
                        <small class="cc-pack-until<?= $packUntil - time() < 172800 ? ' is-urgent' : '' ?>"><?= game_icon('history') ?>Открыть до <?= e(tournament_date_label($packUntil)) ?> · <?= e(tournament_left_label($packUntil)) ?></small>
                    <?php endif; ?></div>
                <button class="cl-btn is-primary" type="button" data-pack-open><?= game_icon('sparkles') ?>Открыть пак</button>
            </div>
        <?php elseif (!hero_cards_enabled()): ?>
            <div class="cc-pack is-waiting">
                <span class="cc-pack-box" aria-hidden="true">⏸</span>
                <div><b>Карточки на паузе</b><br><small>Новые паки и столы на карту временно не выдаются. Коллекция сохранена.</small></div>
            </div>
        <?php else: ?>
            <div class="cc-pack is-waiting">
                <span class="cc-pack-box" aria-hidden="true">🎁</span>
                <div><b>Следующий пак</b><br><small><?= $nextPackAt ? e(date('d.m в H:i', $nextPackAt)) : 'скоро' ?></small></div>
                <?php if (referral_enabled()): ?><button class="cl-btn" type="button" data-invite-open><?= game_icon('gift') ?>+<?= referral_packs() ?> <?= e(hero_packs_word(referral_packs())) ?> за друга</button><?php endif; ?>
            </div>
        <?php endif; ?>
    <?php endif; ?>
</section>

<?php if ($isOwn): ?>
<details class="cc-rules-box"<?= ($stakeStats['won'] + $stakeStats['lost']) === 0 ? ' open' : '' ?>>
<summary><?= game_icon('sparkles') ?>Как работают карты</summary>
<section class="cc-rules">
    <div class="cc-rule"><b>Бой на карты</b>1 на 1, 12 раундов. Каждый берёт колоду до <?= hero_deck_max() ?> карт. Победитель забирает из колоды соперника <?= hero_loss_cards() ?> и сохраняет свою. С ИИ — тренировка: карты ни к кому не переходят.</div>
    <div class="cc-rule"><b>Карты помогают сами</b>Карта усиливает свою комбинацию на каждом броске, пока строка открыта: с шансом, равным её силе, кости перебросятся и останется лучший вариант.</div>
    <div class="cc-rule"><b>Кнопка «Удача»</b>Раз в школе и раз в покерной части: ещё несколько бросков, остаётся лучший. Срабатывает всегда, а если лучше не вышло — не тратится.</div>
    <div class="cc-rule"><b>Что ценнее</b>Единицы, двойки и тройки собрать легко. Четвёрки, пятёрки и шестёрки реже: они приносят больше очков. Карты той же фракции в коллекции добавляют силу.</div>
</section>
</details>
<?php endif; ?>

<div class="cc-legend" style="margin:0 2px 12px">
    <span style="--c:#8c9690">Обычная</span><span style="--c:#5aa8ff">Редкая</span><span style="--c:#b68cff">Эпическая</span><span style="--c:#ffd66e">Легендарная</span>
</div>

<?php if ($perks): $perkCount = count($perks); ?>
<p class="cc-perk-note"><?= game_icon('gift') ?><span><b>Бонусы на обороте: <?= $perkCount ?></b>Нажмите на карту с таким значком, потом ещё раз — на обороте будет код.</span></p>
<?php endif; ?>

<div class="cc-sections">
<?php $details = []; foreach ($factions as $key => $faction): if (empty($byFaction[$key])) continue;
    $have = count(array_intersect_key($owned, $byFaction[$key]));
    $comboName = $faction['combo'] !== null ? (string)$combos[$faction['combo']]['name'] : 'Любая комбинация на выбор';
?>
    <section class="cl-card cc-faction" style="--hc-a:<?= e($faction['a']) ?>;--hc-b:<?= e($faction['b']) ?>">
        <div class="cc-faction-head">
            <span class="cc-faction-icon" aria-hidden="true"><?= e($faction['icon']) ?></span>
            <div>
                <h2><?= e($faction['name']) ?> <small class="cl-muted"><?= $have ?>/<?= count($byFaction[$key]) ?></small></h2>
                <p>Усиливает: <?= e($comboName) ?><?= $key === 'legend' ? ' · +' . hero_setting('hero_legend_bonus') . '% к силе любой карты' : '' ?></p>
            </div>
            <?php if ($isOwn && isset($factionLuck[$key])): ?><div class="cc-faction-meta"><b><?= (int)$factionLuck[$key] ?>%</b>сила в бою</div><?php endif; ?>
        </div>
        <div class="cc-grid">
            <?php foreach ($byFaction[$key] as $id => $card):
                $has = isset($owned[$id]);
                $opts = ['missing' => !$has];
                if ($has && $isOwn) {
                    $opts['button'] = true;
                    $opts['perk'] = isset($perks[$id]);
                    if ($owned[$id]['staked_room_id'] !== null) $opts['locked'] = true;
                    $details[$id] = ['name' => (string)$card['name'], 'description' => (string)$card['description'], 'perk' => $perks[$id] ?? null];
                }
                echo hero_card_html($card, $opts);
            endforeach; ?>
        </div>
    </section>
<?php endforeach; ?>
</div>
</div>
<?php if ($isOwn): ?>
<script type="application/json" id="heroCardDetails"><?= json_encode((object)$details, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<?php if ($isOwn && $pack): ?><script src="<?= e(asset_url('/assets/js/pack3d.js')) ?>"></script><?php endif; ?>
<script src="<?= e(asset_url('/assets/js/cards.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/deck.js')) ?>"></script>
<?php endif; ?>
<script src="<?= e(asset_url('/assets/js/invite.js')) ?>"></script>
<?php render_footer(); ?>
