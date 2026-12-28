<?php
declare(strict_types=1);

/**
 * Страница, на которую ведёт личная ссылка игрока. Открывается без входа:
 * её видит друг, у которого аккаунта ещё нет, и мессенджер, который рисует превью.
 */
require __DIR__ . '/includes/bootstrap.php';

$user = current_user();
$code = referral_clean_code($_GET['c'] ?? '');
$inviter = referral_enabled() ? referral_inviter(db(), $code) : null;

if ($user) {
    // Уже в игре: награды не будет, но позвавшего удобно добавить в друзья
    if ($inviter && (int)$inviter['id'] !== (int)$user['id']) {
        flash('info', 'Вы уже в игре. Добавьте игрока ' . (string)$inviter['username'] . ' в друзья и сыграйте вместе.');
        redirect('/friends.php?username=' . rawurlencode((string)$inviter['username']));
    }
    redirect($inviter ? '/friends.php?invite=1' : '/lobby.php');
}

if ($inviter && ($_COOKIE[REFERRAL_COOKIE] ?? '') !== $code) {
    referral_cookie(REFERRAL_COOKIE, $code, REFERRAL_COOKIE_DAYS);
    db()->prepare('UPDATE referral_codes SET clicks=clicks+1 WHERE code=?')->execute([$code]);
}

$site = (string)setting('site_name', 'Poker Wars');
$name = $inviter ? (string)$inviter['username'] : '';
$title = $name !== '' ? $name . ' зовёт вас сыграть' : 'Покер на костях';
$cards = [];
if (hero_cards_enabled()) {
    $byRarity = ['legendary' => [], 'epic' => [], 'rare' => [], 'common' => []];
    foreach (hero_cards_all(db()) as $card) $byRarity[(string)$card['rarity']][] = $card;
    $cards = array_map('hero_card_public', array_merge(array_slice($byRarity['rare'], 0, 1), array_slice($byRarity['epic'], 0, 1), array_slice($byRarity['legendary'], 0, 1), array_slice($byRarity['epic'], 3, 1), array_slice($byRarity['rare'], 4, 1)));
}
$host = (string)($_SERVER['HTTP_HOST'] ?? '');
$origin = preg_match('/^[a-z0-9.-]+(:\d+)?$/i', $host) ? ((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https' ? 'https://' : 'http://') . $host : '';
$about = 'Бросайте кости, собирайте карточки героев и играйте с друзьями.' . ($cards ? ' Первый пак карточек — сразу после входа.' : '');
header('Cache-Control: no-store');
?><!doctype html>
<html lang="ru">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#070b0a">
    <meta name="robots" content="noindex">
    <title><?= e($title) ?> — <?= e($site) ?></title>
    <meta name="description" content="<?= e($about) ?>">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="<?= e($site) ?>">
    <meta property="og:title" content="<?= e($title) ?>">
    <meta property="og:description" content="<?= e($about) ?>">
    <?php if ($origin !== ''): ?>
    <meta property="og:url" content="<?= e($origin . app_url('/invite.php' . ($code !== '' ? '?c=' . $code : ''))) ?>">
    <meta property="og:image" content="<?= e($origin . asset_url('/assets/img/invite.jpg')) ?>">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:card" content="summary_large_image">
    <?php endif; ?>
    <link rel="icon" type="image/svg+xml" href="<?= e(asset_url('/assets/favicon.svg')) ?>">
    <link rel="stylesheet" href="<?= e(asset_url('/assets/css/base.css')) ?>">
    <link rel="stylesheet" href="<?= e(asset_url('/assets/css/club.css')) ?>">
    <link rel="stylesheet" href="<?= e(asset_url('/assets/css/cards.css')) ?>">
    <link rel="stylesheet" href="<?= e(asset_url('/assets/css/deck.css')) ?>">
    <link rel="stylesheet" href="<?= e(asset_url('/assets/css/invite.css')) ?>">
</head>
<body class="page-club page-invite">
<main class="iv">
    <div class="iv-art" aria-hidden="true">
        <?php if ($cards): ?><span class="dk-fan" style="--n:<?= count($cards) ?>"><?php foreach ($cards as $i => $card) echo hero_mini_html($card, '--i:' . $i . ';--d:' . ($i - (count($cards) - 1) / 2) . ';z-index:' . (int)(10 - 2 * abs($i - (count($cards) - 1) / 2))); ?></span><?php endif; ?>
    </div>
    <?php if ($inviter): ?><p class="iv-from"><span class="cl-avatar is-sm" style="<?= avatar_style($name) ?>"><?= e(mb_strtoupper(mb_substr($name, 0, 1))) ?></span><?= nickname_html($name, $inviter) ?> зовёт вас сыграть</p><?php endif; ?>
    <h1>Покер на костях</h1>
    <p class="iv-lead">Пять костей, три броска и ваша лучшая комбинация. С друзьями или с ИИ.</p>
    <a class="cl-btn is-primary is-lg is-glow" href="<?= e(app_url('/enter.php')) ?>">Играть бесплатно</a>
    <small class="iv-note">Вход через аккаунт RefSale. Нет аккаунта — создадите за минуту.</small>
    <?php if ($cards): ?>
    <ul class="iv-points">
        <li><?= game_icon('gift') ?><span><b>Пак карточек сразу</b>и новый каждую неделю</span></li>
        <li><?= game_icon('cards') ?><span><b><?= count(hero_cards_all(db())) ?> героев</b>собирайте и берите в бой</span></li>
        <li><?= game_icon('trophy') ?><span><b>Турниры</b>с монетами и призами</span></li>
    </ul>
    <?php endif; ?>
</main>
</body>
</html>
