<?php
declare(strict_types=1);

/** Редкость предмета по-русски: в базе хранится ключ (rare, epic…), а игрок видел его капсом. */
function rarity_label(string $rarity): string
{
    return [
        'common' => 'Обычный',
        'rare' => 'Редкий',
        'epic' => 'Эпический',
        'legendary' => 'Легендарный',
        'mythic' => 'Мифический',
    ][strtolower($rarity)] ?? ($rarity !== '' ? $rarity : 'Обычный');
}

/**
 * Разделы клуба. Один список питает и боковую панель (компьютер), и нижнюю панель
 * с листом «Ещё» (телефон), поэтому пункты и подписи везде совпадают.
 */
function club_nav_items(): array
{
    return [
        'lobby' => ['/lobby.php', 'dice', 'Играть'],
        'tournaments' => ['/tournaments.php', 'trophy', 'Турниры'],
        'watch' => ['/watch.php', 'eye', 'Смотреть'],
        'missions' => ['/missions.php', 'missions', 'Задания'],
        'collection' => ['/collection.php', 'cards', 'Коллекция'],
        'rating' => ['/rating.php', 'rating', 'Рейтинг'],
        'leagues' => ['/leagues.php', 'league', 'Лиги'],
        'seasons' => ['/seasons.php', 'calendar', 'Сезоны'],
        'shop' => ['/shop.php', 'shop', 'Магазин'],
        'inventory' => ['/inventory.php', 'inventory', 'Инвентарь'],
        'friends' => ['/friends.php', 'friends', 'Друзья'],
        'profile' => ['/profile.php', 'profile', 'Профиль'],
    ];
}

/** Боковое меню по смыслу: во что играть, чем играть, с кем и за что. */
function club_nav_groups(): array
{
    return [
        'Игра' => spectators_enabled() ? ['lobby', 'watch', 'tournaments', 'missions'] : ['lobby', 'tournaments', 'missions'],
        'Карты и вещи' => ['collection', 'shop', 'inventory'],
        'Клуб' => ['friends', 'rating', 'leagues', 'seasons'],
    ];
}

/**
 * Каркас страниц клуба.
 *
 * Раньше у каждой страницы была шапка с кошельками, тремя кнопками-ярлыками и
 * карточкой профиля, под ней ещё одна строка меню, снизу — третья навигация и
 * подвал, а сама страница начиналась с ещё одного блока «монеты и кости». Теперь:
 * на компьютере — боковая панель с разделами и игроком, сверху только баланс и
 * уведомления; на телефоне — верхняя полоса и нижняя панель из пяти пунктов.
 */
function render_header(string $title, string $active = ''): void
{
    $user = current_user();
    $appName = (string)setting('site_name', app_config()['app']['name'] ?? 'Poker Wars');
    $brandTitle = trim((string)setting('header_brand_title', $appName)) ?: $appName;
    $announcement = trim((string)setting('header_announcement', ''));
    $announcementUrl = safe_link_url((string)setting('header_announcement_url', ''));
    $accent = safe_nickname_color((string)setting('header_accent', '#E6BE68'));
    $accentSecondary = safe_nickname_color((string)setting('header_accent_secondary', '#2CCB91'));
    $showWallets = setting('header_show_wallets', '1') === '1';
    $flashes = pull_flashes();
    $navActive = $active === 'game' ? 'lobby' : $active;
    pokerwars_nav_active($navActive);
    $friendRequests = $user ? friend_request_count((int)$user['id']) : 0;
    $notificationsOn = $user && setting('notification_center_enabled', '1') === '1';
    $notificationCount = 0;
    $notificationItems = [];
    if ($notificationsOn) {
        sync_user_notifications((int)$user['id']);
        $notificationCount = unread_notification_count((int)$user['id']);
        $notificationItems = recent_notifications((int)$user['id'], 8);
    }
    $nav = club_nav_items();
    $badgeHosts = ['friends' => 'friends', 'missions' => 'missions', 'tournaments' => 'tournament', 'leagues' => 'leagues', 'collection' => 'collection'];
    $navLink = static function (string $key, array $item, string $class = '') use ($navActive, $badgeHosts, $friendRequests): string {
        $count = $key === 'friends' ? $friendRequests : 0;
        $host = isset($badgeHosts[$key]) ? ' data-nav-badge="' . e($badgeHosts[$key]) . '"' : '';
        $current = $navActive === $key;
        return '<a class="' . e(trim('nav-' . $key . ' ' . $class . ($current ? ' is-active' : ''))) . '" href="' . e(app_url($item[0])) . '"' . $host . ($current ? ' aria-current="page"' : '') . '>'
            . game_icon($item[1]) . '<span>' . e($item[2]) . '</span>'
            . ($count > 0 ? '<i class="cl-badge">' . min(99, $count) . '</i>' : '') . '</a>';
    };
    $coins = $user ? number_format((int)$user['coins'], 0, ',', ' ') : '0';
    $dice = $user ? number_format((int)$user['dice_currency'], 0, ',', ' ') : '0';
    // Стили и app.js: знакомой странице — в <head>, остальным — после загрузчика, чтобы он показался раньше них
    $known = loader_page_known();
    ob_start();
    ?>
<link rel="stylesheet" href="<?= e(asset_url('/assets/css/base.css')) ?>">
<link rel="stylesheet" href="<?= e(asset_url('/assets/css/club.css')) ?>">
<link rel="stylesheet" href="<?= e(asset_url('/assets/css/cards.css')) ?>">
<link rel="stylesheet" href="<?= e(asset_url('/assets/css/deck.css')) ?>">
<?php if ($user): ?><link rel="stylesheet" href="<?= e(asset_url('/assets/css/rewards.css')) ?>"><?php endif; ?>
<?php if (in_array($active, ['lobby', 'watch'], true)): ?><link rel="stylesheet" href="<?= e(asset_url('/assets/css/watch.css')) ?>"><?php endif; ?>
<?php if ($active === 'lobby'): ?><link rel="stylesheet" href="<?= e(asset_url('/assets/css/lobby.css')) ?>"><link rel="stylesheet" href="<?= e(asset_url('/assets/css/tutorial.css')) ?>"><?php endif; ?>
<?php /* Must precede every script: app.js and the per-page bundles read
   window.APP_BASE at load time to prefix their API calls. */ ?>
<script>window.APP_BASE = <?= json_encode(rtrim((string)(app_config()['app']['base_url'] ?? ''), '/'), JSON_UNESCAPED_SLASHES) ?>;</script>
<script src="<?= e(asset_url('/assets/js/app.js')) ?>"></script>
<?php
    $styles = (string)ob_get_clean();
    ?>
<!doctype html>
<html lang="ru">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#070b0a">
    <meta name="csrf-token" content="<?= e(csrf_token()) ?>">
    <?php if ($user): ?><meta name="pw-user" content="<?= e((string)$user['username']) ?>"><?php endif; ?>
    <title><?= e($title) ?> — <?= e($appName) ?></title>
    <link rel="icon" href="<?= e(asset_url('/favicon.ico')) ?>" sizes="any">
    <link rel="icon" type="image/svg+xml" href="<?= e(asset_url('/assets/favicon.svg')) ?>">
    <link rel="icon" type="image/png" sizes="32x32" href="<?= e(asset_url('/assets/favicon-32.png')) ?>">
    <link rel="apple-touch-icon" sizes="180x180" href="<?= e(asset_url('/assets/apple-touch-icon.png')) ?>">
    <?php loader_head($known); if ($known) echo $styles; ?>
    <?php pokerwars_run_hook('head', $user); ?>
</head>
<body class="page-club page-<?= e($active !== '' ? $active : 'public') ?>" style="--club-accent:<?= e($accent) ?>;--club-accent-2:<?= e($accentSecondary) ?>">
<?php loader_body('club', $known); if (!$known) echo $styles; ?>
<div class="cl-shell">
<?php if ($user): ?>
    <aside class="cl-side" aria-label="Разделы">
        <a class="cl-brand" href="<?= e(app_url('/lobby.php')) ?>"><span class="cl-brand-mark"><?= game_icon('spade') ?></span><span class="cl-brand-name"><?= e($brandTitle) ?></span></a>
        <nav class="cl-nav">
            <?php foreach (club_nav_groups() as $caption => $keys): ?>
                <span class="cl-nav-cap"><?= e($caption) ?></span>
                <?php foreach ($keys as $key) echo $navLink($key, $nav[$key]); ?>
            <?php endforeach; ?>
            <?php if ((int)$user['is_admin'] === 1): ?><span class="cl-nav-sep" aria-hidden="true"></span><a href="<?= e(admin_panel_url()) ?>"><?= game_icon('admin') ?><span>Управление</span></a><?php endif; ?>
        </nav>
        <div class="cl-side-foot">
            <a class="cl-me<?= $navActive === 'profile' ? ' is-active' : '' ?>" href="<?= e(app_url('/profile.php')) ?>">
                <?php $league = league_info((int)$user['rating']); ?>
                <?= avatar_html($user, 'league-' . $league['class'] . (!empty($user['hero_collector_at']) ? ' collector-frame' : ''), (string)(int)$user['level'], true) ?>
                <span class="cl-me-copy"><?= nickname_html((string)$user['username'], $user) ?><small><?= !empty($user['hero_collector_at']) ? 'Коллекционер РефСейл' : e((string)$league['short']) . ' · ' . number_format((int)$user['rating'], 0, ',', ' ') ?></small></span>
            </a>
            <div class="cl-side-links">
                <a href="<?= e(app_url('/lobby.php?guide=1')) ?>"><?= game_icon('missions') ?>Как играть</a>
                <form method="post" action="<?= e(app_url('/logout.php')) ?>" class="cl-logout-form"><?= csrf_field() ?><button type="submit"><?= game_icon('logout') ?>Выйти</button></form>
            </div>
        </div>
    </aside>
<?php endif; ?>
    <div class="cl-main">
        <header class="cl-top">
            <a class="cl-top-brand" href="<?= e(app_url('/lobby.php')) ?>" aria-label="<?= e($brandTitle) ?>"><span class="cl-brand-mark"><?= game_icon('spade') ?></span><span class="cl-brand-name"><?= e($brandTitle) ?></span></a>
            <?php if ($announcement !== ''): ?>
                <<?= $announcementUrl !== '' ? 'a href="' . e($announcementUrl) . '"' : 'div' ?> class="cl-top-note"><?= game_icon('bell') ?><span><?= e($announcement) ?></span></<?= $announcementUrl !== '' ? 'a' : 'div' ?>>
            <?php endif; ?>
            <?php if ($user): ?>
            <div class="cl-top-tools">
                <?php if ($showWallets): ?>
                    <div class="cl-wallet" aria-label="Баланс">
                        <a class="is-coins" href="<?= e(app_url('/shop.php?tab=currency#coin-packages')) ?>" title="Монеты — для ставок за столом"><?= game_icon('coins') ?><span data-wallet-coins><?= e($coins) ?></span></a>
                        <a class="is-dice" href="<?= e(app_url('/shop.php?tab=currency')) ?>" title="Кости — валюта магазина"><?= game_icon('dice') ?><span data-wallet-dice><?= e($dice) ?></span></a>
                    </div>
                <?php endif; ?>
                <?php if ($notificationsOn): ?>
                    <div class="cl-notify" data-notification-center data-latest-notification-id="<?= (int)($notificationItems[0]['id'] ?? 0) ?>">
                        <button class="cl-icon-btn" type="button" data-notification-toggle aria-label="Уведомления" aria-expanded="false"><?= game_icon('bell') ?><?php if ($notificationCount > 0): ?><i class="cl-badge" data-notification-count><?= min(99, $notificationCount) ?></i><?php endif; ?></button>
                        <div class="cl-notify-pop" data-notification-popover hidden>
                            <div class="cl-notify-head"><b>Уведомления</b><?php if ($notificationCount > 0): ?><button type="button" data-notification-read-all>Прочитать все</button><?php endif; ?></div>
                            <div class="cl-notify-list">
                                <?php foreach ($notificationItems as $notice): ?>
                                    <a class="cl-notify-item notification-item <?= (int)$notice['is_read'] === 0 ? 'is-unread' : '' ?>" href="<?= e(app_url((string)($notice['link_url'] ?: '/lobby.php'))) ?>" data-notification-id="<?= (int)$notice['id'] ?>">
                                        <span><?= game_icon(notification_icon((string)$notice['type'])) ?></span>
                                        <div><b><?= e((string)$notice['title']) ?></b><p><?= e((string)$notice['message']) ?></p><small><?= e(date('d.m · H:i', strtotime((string)$notice['created_at']))) ?></small></div>
                                    </a>
                                <?php endforeach; ?>
                                <?php if (!$notificationItems): ?><div class="cl-notify-empty"><?= game_icon('bell') ?><span>Новых событий пока нет</span></div><?php endif; ?>
                            </div>
                        </div>
                    </div>
                <?php endif; ?>
            </div>
            <?php endif; ?>
        </header>
<?php pokerwars_run_hook('after_header', $user); ?>
        <main class="cl-content" id="content">
<?php if ($flashes): ?>
            <div class="cl-flash">
            <?php foreach ($flashes as $flash): ?>
                <div class="cl-alert is-<?= e($flash['type'] === 'error' ? 'error' : ($flash['type'] === 'success' ? 'success' : 'info')) ?>" role="status"><?= e($flash['message']) ?></div>
            <?php endforeach; ?>
            </div>
<?php endif; ?>
<?php
}

/** Баланс, нераспакованные награды и картинки для rewards.js. За столом коробок нет, только монеты в итоге партии. */
function reward_page_data(?array $user, bool $table = false): void
{
    if (!$user) return;
    $art = ['coin' => 'coin-spin', 'dice' => 'dice-spin'];
    if (!$table) foreach (['green', 'ruby', 'violet'] as $tone) $art += [$tone . 'Body' => "gift-$tone-body", $tone . 'Lid' => "gift-$tone-lid"];
    $data = ['art' => array_map(static fn(string $name): string => asset_url('/assets/fx/' . $name . '.webp'), $art), 'coins' => (int)$user['coins'], 'dice' => (int)$user['dice_currency']];
    if (!$table) $data += ['rewards' => rewards_pending(db(), (int)$user['id']), 'gain' => pull_gain()];
    echo '<script type="application/json" id="rewardData"' . ($table ? '' : ' data-boxes="1"') . '>' . json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) . '</script>'
        . '<script src="' . e(asset_url('/assets/js/rewards.js')) . '"></script>';
}

/**
 * Игровой стол открывается без шапки клуба, нижнего меню и подвала.
 *
 * Раньше стол рисовался внутри обычной страницы: шапка с кошельками, меню из восьми
 * пунктов снизу и подвал отнимали у стола треть экрана, и даже на мониторе 1440×900
 * кости и кнопка «Бросить» уходили под прокрутку. За столом нужен только стол —
 * всё остальное доступно после выхода в лобби.
 */
function render_table_header(string $title): void
{
    $user = current_user();
    $appName = (string)setting('site_name', app_config()['app']['name'] ?? 'Poker Wars');
    $accent = safe_nickname_color((string)setting('header_accent', '#E6BE68'));
    $accentSecondary = safe_nickname_color((string)setting('header_accent_secondary', '#2CCB91'));
    pokerwars_nav_active('lobby');
    ?>
<!doctype html>
<html lang="ru">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#06120d">
    <meta name="csrf-token" content="<?= e(csrf_token()) ?>">
    <?php $pwUser = current_user(); if ($pwUser): ?><meta name="pw-user" content="<?= e((string)$pwUser['username']) ?>"><?php endif; ?>
    <title><?= e($title) ?> — <?= e($appName) ?></title>
    <link rel="icon" href="<?= e(asset_url('/favicon.ico')) ?>" sizes="any">
    <link rel="icon" type="image/svg+xml" href="<?= e(asset_url('/assets/favicon.svg')) ?>">
    <link rel="apple-touch-icon" sizes="180x180" href="<?= e(asset_url('/assets/apple-touch-icon.png')) ?>">
    <?php loader_head(); ?>
    <?php pokerwars_run_hook('head', $user); ?>
</head>
<body class="page-table" style="--club-accent:<?= e($accent) ?>;--club-accent-2:<?= e($accentSecondary) ?>">
<?php loader_body('table'); ?>
<?php /* base.css: эффекты ников, меню игрока, превью скинов; app.css столу не нужен. */ ?>
<link rel="stylesheet" href="<?= e(asset_url('/assets/css/base.css')) ?>">
<link rel="stylesheet" href="<?= e(asset_url('/assets/css/table.css')) ?>">
<link rel="stylesheet" href="<?= e(asset_url('/assets/css/cards.css')) ?>">
<link rel="stylesheet" href="<?= e(asset_url('/assets/css/deck.css')) ?>">
<link rel="stylesheet" href="<?= e(asset_url('/assets/css/rewards.css')) ?>">
<script>window.APP_BASE = <?= json_encode(rtrim((string)(app_config()['app']['base_url'] ?? ''), '/'), JSON_UNESCAPED_SLASHES) ?>; window.APP_BUILD = <?= json_encode(asset_version()) ?>;</script>
<script src="<?= e(asset_url('/assets/js/app.js')) ?>"></script>
<?php
}

function render_table_footer(): void
{
    $user = current_user();
    pokerwars_run_hook('after_footer', $user);
    ?>
</body>
</html>
<?php
}

/**
 * Какой раздел сейчас открыт.
 *
 * Нижняя панель рисуется в render_footer(), куда локальная $navActive из
 * render_header() не попадает, — поэтому значение запоминается один раз здесь,
 * и обе навигации подсвечивают один и тот же пункт.
 */
function pokerwars_nav_active(?string $set = null): string
{
    static $current = '';
    if ($set !== null) {
        $current = $set;
    }
    return $current;
}

function render_footer(): void
{
    $user = current_user();
    $navActive = pokerwars_nav_active();
    $friendRequests = $user ? friend_request_count((int)$user['id']) : 0;
    $nav = club_nav_items();
    // «Играть» — в середине и крупнее: главное действие под большим пальцем
    $tabs = ['collection', 'missions', 'lobby', 'shop'];
    $more = spectators_enabled() ? ['tournaments', 'watch', 'friends', 'inventory', 'profile', 'rating', 'leagues', 'seasons'] : ['tournaments', 'friends', 'inventory', 'profile', 'rating', 'leagues', 'seasons'];
    $badgeHosts = ['friends' => 'friends', 'missions' => 'missions', 'tournaments' => 'tournament', 'leagues' => 'leagues', 'collection' => 'collection'];
    ?>
<?php pokerwars_run_hook('before_main_end', $user); ?>
        </main>
    </div>
</div>
<?php if ($user): ?>
<nav class="cl-tabbar" aria-label="Разделы">
    <?php foreach ($tabs as $key): $item = $nav[$key]; $count = $key === 'friends' ? $friendRequests : 0; ?>
        <a class="nav-<?= e($key) ?><?= $key === 'lobby' ? ' is-play' : '' ?><?= $navActive === $key ? ' is-active' : '' ?>" href="<?= e(app_url($item[0])) ?>" data-nav-badge="<?= e($badgeHosts[$key] ?? '') ?>"<?= $navActive === $key ? ' aria-current="page"' : '' ?>><?= game_icon($item[1]) ?><span><?= e($key === 'collection' ? 'Карты' : $item[2]) ?></span><?php if ($count > 0): ?><i class="cl-badge"><?= min(99, $count) ?></i><?php endif; ?></a>
    <?php endforeach; ?>
    <button type="button" class="<?= in_array($navActive, $more, true) ? 'is-active' : '' ?>" data-more-open aria-expanded="false" aria-controls="clMore"><?= game_icon('modules') ?><span>Ещё</span></button>
</nav>
<div class="cl-more" id="clMore" hidden>
    <button class="cl-more-backdrop" type="button" data-more-close aria-label="Закрыть"></button>
    <div class="cl-more-sheet" role="dialog" aria-label="Другие разделы">
        <div class="cl-more-grid">
            <?php foreach ($more as $key): $item = $nav[$key]; ?>
                <a class="nav-<?= e($key) ?><?= $navActive === $key ? ' is-active' : '' ?>" href="<?= e(app_url($item[0])) ?>"<?= isset($badgeHosts[$key]) ? ' data-nav-badge="' . e($badgeHosts[$key]) . '"' : '' ?>><?= game_icon($item[1]) ?><span><?= e($item[2]) ?></span></a>
            <?php endforeach; ?>
            <a class="nav-guide" href="<?= e(app_url('/lobby.php?guide=1')) ?>"><?= game_icon('sparkles') ?><span>Обучение</span></a>
            <?php if ((int)$user['is_admin'] === 1): ?><a href="<?= e(admin_panel_url()) ?>"><?= game_icon('admin') ?><span>Управление</span></a><?php endif; ?>
        </div>
        <div class="cl-more-foot"><span>Версия <?= e(app_version()) ?></span><form method="post" action="<?= e(app_url('/logout.php')) ?>" class="cl-logout-form"><?= csrf_field() ?><button type="submit"><?= game_icon('logout') ?>Выйти</button></form></div>
    </div>
</div>
<?php reward_page_data($user); ?>
<?php endif; ?>
<?php pokerwars_run_hook('before_footer', $user); ?>
<?php pokerwars_run_hook('after_footer', $user); ?>
<?php loader_end(); ?>
</body>
</html>
<?php
}

/* Старый каркас (шапка с кошельками, нижнее меню, подвал и app.css) остаётся только
   для админ-панели: её разметка построена на классах app.css. */
function render_legacy_header(string $title, string $active = ''): void
{
    $user = current_user();
    $appName = (string)setting('site_name', app_config()['app']['name'] ?? 'Poker Wars');
    $brandTitle = trim((string)setting('header_brand_title', $appName)) ?: $appName;
    $brandSubtitle = trim((string)setting('header_brand_subtitle', 'IMPERIAL DICE CLUB')) ?: 'IMPERIAL DICE CLUB';
    $announcement = trim((string)setting('header_announcement', ''));
    $announcementUrl = safe_link_url((string)setting('header_announcement_url', ''));
    $accent = safe_nickname_color((string)setting('header_accent', '#E6BE68'));
    $accentSecondary = safe_nickname_color((string)setting('header_accent_secondary', '#2CCB91'));
    $showWallets = setting('header_show_wallets', '1') === '1';
    $showProfile = setting('header_show_profile', '1') === '1';
    $flashes = pull_flashes();
    $pageClass = $active !== '' ? 'page-' . $active : 'page-public';
    $navActive = $active === 'game' ? 'lobby' : $active;
    pokerwars_nav_active($navActive);
    $friendRequests = $user ? friend_request_count((int)$user['id']) : 0;
    $notificationCount = 0;
    $notificationItems = [];
    $league = $user ? league_info((int)$user['rating']) : ['short' => 'Новичок', 'class' => 'bronze'];
    $userInitial = $user ? mb_strtoupper(mb_substr((string)$user['username'], 0, 1)) : 'P';
    if ($user && setting('notification_center_enabled','1') === '1') {
        sync_user_notifications((int)$user['id']);
        $notificationCount = unread_notification_count((int)$user['id']);
        $notificationItems = recent_notifications((int)$user['id'], 8);
    }
    ?>
<!doctype html>
<html lang="ru">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#050806">
    <meta name="csrf-token" content="<?= e(csrf_token()) ?>">
    <title><?= e($title) ?> — <?= e($appName) ?></title>
    <link rel="icon" href="<?= e(asset_url('/favicon.ico')) ?>" sizes="any">
    <link rel="icon" type="image/svg+xml" href="<?= e(asset_url('/assets/favicon.svg')) ?>">
    <link rel="icon" type="image/png" sizes="32x32" href="<?= e(asset_url('/assets/favicon-32.png')) ?>">
    <link rel="apple-touch-icon" sizes="180x180" href="<?= e(asset_url('/assets/apple-touch-icon.png')) ?>">
    <link rel="stylesheet" href="<?= e(asset_url('/assets/css/app.css')) ?>">
    <link rel="stylesheet" href="<?= e(asset_url('/assets/css/cards.css')) ?>">
    <link rel="stylesheet" href="<?= e(asset_url('/assets/css/deck.css')) ?>">
    <?php /* Must precede every script: app.js and the per-page bundles read
       window.APP_BASE at load time to prefix their API calls. Upstream emits
       it at the end of <body>, which is harmless only when the game runs at
       the domain root — mounted under /poker those calls went to /api/... and
       hit the cooperative's backend instead. */ ?>
    <script>window.APP_BASE = <?= json_encode(rtrim((string)(app_config()['app']['base_url'] ?? ''), '/'), JSON_UNESCAPED_SLASHES) ?>;</script>
    <script src="<?= e(asset_url('/assets/js/app.js')) ?>"></script>
    <?php pokerwars_run_hook('head', $user); ?>
</head>
<body class="<?= e($pageClass) ?>" style="--club-accent:<?= e($accent) ?>;--club-accent-2:<?= e($accentSecondary) ?>">
<div class="site-backdrop pw-stage-one-backdrop" aria-hidden="true">
    <span class="backdrop-orb orb-one"></span>
    <span class="backdrop-orb orb-two"></span>
    <span class="backdrop-grid"></span>
    <span class="pw-backdrop-ring ring-a"></span>
    <span class="pw-backdrop-ring ring-b"></span>
</div>
<header class="topbar pw-club-header">
    <?php if ($announcement !== ''): ?>
        <<?= $announcementUrl !== '' ? 'a href="'.e($announcementUrl).'"' : 'div' ?> class="club-announcement">
            <?= game_icon('bell') ?><span><?= e($announcement) ?></span><?= $announcementUrl !== '' ? game_icon('arrow') : '' ?>
        </<?= $announcementUrl !== '' ? 'a' : 'div' ?>>
    <?php endif; ?>
    <div class="topbar-inner pw-club-header-main">
        <a class="brand pw-luxury-brand" href="<?= e(app_url('/index.php')) ?>" aria-label="<?= e($brandTitle) ?>">
            <span class="pw-brand-crest" aria-hidden="true"><i><?= game_icon('spade') ?></i><b><?= game_icon('crown') ?></b></span>
            <span class="brand-copy"><b><?= e($brandTitle) ?></b><small><?= e($brandSubtitle) ?></small></span>
        </a>
        <?php if ($user): ?>
            <?php if ($showWallets): ?>
                <div class="wallets pw-header-wallets">
                    <a class="wallet-chip wallet-coins" href="<?= e(app_url('/profile.php')) ?>" title="Игровые монеты">
                        <span class="wallet-symbol"><?= game_icon('coins') ?></span><span><small>Монеты</small><b><?= number_format((int)$user['coins'], 0, ',', ' ') ?></b></span><i class="wallet-plus">+</i>
                    </a>
                    <a class="wallet-chip wallet-dice" href="<?= e(app_url('/shop.php')) ?>" title="Донат-валюта">
                        <span class="wallet-symbol"><?= game_icon('dice') ?></span><span><small>Кости</small><b><?= number_format((int)$user['dice_currency'], 0, ',', ' ') ?></b></span><i class="wallet-plus">+</i>
                    </a>
                </div>
            <?php endif; ?>
            <div class="pw-header-utilities">
                <?php if (setting('notification_center_enabled','1') === '1'): ?>
                    <div class="notification-center pw-utility-item" data-notification-center data-latest-notification-id="<?= (int)($notificationItems[0]['id'] ?? 0) ?>">
                        <button class="notification-trigger pw-utility-button" type="button" data-notification-toggle aria-label="Уведомления" aria-expanded="false">
                            <span class="pw-utility-icon"><?= game_icon('bell') ?><?php if ($notificationCount > 0): ?><i class="nav-badge notification-badge" data-notification-count><?= min(99,$notificationCount) ?></i><?php endif; ?></span>
                            <span class="pw-utility-copy"><small>События</small><b>Уведомления</b></span>
                        </button>
                        <div class="notification-popover" data-notification-popover hidden>
                            <div class="notification-popover-head"><div><small>События клуба</small><b>Уведомления</b></div><?php if ($notificationCount > 0): ?><button type="button" data-notification-read-all>Прочитать все</button><?php endif; ?></div>
                            <div class="notification-list">
                                <?php foreach ($notificationItems as $notice): ?>
                                    <a class="notification-item <?= (int)$notice['is_read']===0?'is-unread':'' ?>" href="<?= e(app_url((string)($notice['link_url'] ?: '/lobby.php'))) ?>" data-notification-id="<?= (int)$notice['id'] ?>">
                                        <span><?= game_icon(notification_icon((string)$notice['type'])) ?></span>
                                        <div><b><?= e((string)$notice['title']) ?></b><p><?= e((string)$notice['message']) ?></p><small><?= e(date('d.m · H:i',strtotime((string)$notice['created_at']))) ?></small></div>
                                    </a>
                                <?php endforeach; ?>
                                <?php if (!$notificationItems): ?><div class="notification-empty"><?= game_icon('bell') ?><span>Новых событий пока нет</span></div><?php endif; ?>
                            </div>
                        </div>
                    </div>
                <?php endif; ?>
                <a class="pw-utility-item pw-utility-button nav-with-badge" href="<?= e(app_url('/friends.php')) ?>">
                    <span class="pw-utility-icon"><?= game_icon('friends') ?><?php if ($friendRequests > 0): ?><i class="nav-badge" title="Новые заявки в друзья"><?= min(99, $friendRequests) ?></i><?php endif; ?></span>
                    <span class="pw-utility-copy"><small>Общение</small><b>Друзья</b></span>
                </a>
                <?php if (setting('lobby_chat_enabled', '1') === '1'): ?>
                <a class="pw-utility-item pw-utility-button" href="<?= e(app_url('/lobby.php#clubChat')) ?>">
                    <span class="pw-utility-icon"><?= game_icon('chat') ?></span><span class="pw-utility-copy"><small>Клубный</small><b>Чат</b></span>
                </a>
                <?php endif; ?>
            </div>
            <?php if ($showProfile): ?>
                <a class="pw-header-profile league-<?= e((string)$league['class']) ?>" href="<?= e(app_url('/profile.php')) ?>">
                    <span class="pw-header-avatar"><b><?= e($userInitial) ?></b><?= avatar_img(avatar_of($user)) ?><i><?= (int)$user['level'] ?></i></span>
                    <span class="pw-header-profile-copy"><?= nickname_html((string)$user['username'], $user) ?><small><?= e((string)$league['short']) ?></small></span>
                    <?= game_icon('chevron') ?>
                </a>
            <?php endif; ?>
            <form method="post" action="<?= e(app_url('/logout.php')) ?>" style="display:contents"><?= csrf_field() ?><button type="submit" class="logout-link" title="Выйти" aria-label="Выйти" style="border:0;cursor:pointer;font:inherit"><?= game_icon('logout') ?></button></form>
        <?php else: ?>
            <div class="public-actions">
                <a class="btn btn-ghost btn-small" href="<?= e(app_url('/login.php')) ?>">Войти</a>
                <a class="btn btn-primary btn-small" href="<?= e(app_url('/register.php')) ?>">Играть бесплатно</a>
            </div>
        <?php endif; ?>
    </div>
    <?php /* The dock lives after </header> on purpose — see the note below it. */ ?>
</header>
<?php if ($user): ?>
        <nav class="pw-desktop-dock" aria-label="Основная навигация">
            <div>
                <a class="<?= $navActive === 'lobby' ? 'active' : '' ?>" href="<?= e(app_url('/lobby.php')) ?>"><?= game_icon('lobby') ?><span>Лобби</span></a>
                <a class="<?= $navActive === 'tournaments' ? 'active' : '' ?>" href="<?= e(app_url('/tournaments.php')) ?>"><?= game_icon('trophy') ?><span>Турниры</span></a>
                <a class="<?= $navActive === 'missions' ? 'active' : '' ?>" href="<?= e(app_url('/missions.php')) ?>"><?= game_icon('missions') ?><span>Задания</span></a>
                <a class="<?= $navActive === 'leagues' ? 'active' : '' ?>" href="<?= e(app_url('/leagues.php')) ?>"><?= game_icon('league') ?><span>Лиги</span></a>
                <a class="<?= $navActive === 'rating' ? 'active' : '' ?>" href="<?= e(app_url('/rating.php')) ?>"><?= game_icon('rating') ?><span>Рейтинг</span></a>
                <a class="<?= $navActive === 'shop' ? 'active' : '' ?>" href="<?= e(app_url('/shop.php')) ?>"><?= game_icon('shop') ?><span>Магазин</span></a>
                <a class="<?= $navActive === 'inventory' ? 'active' : '' ?>" href="<?= e(app_url('/inventory.php')) ?>"><?= game_icon('inventory') ?><span>Инвентарь</span></a>
                <a class="<?= $navActive === 'profile' ? 'active' : '' ?>" href="<?= e(app_url('/profile.php')) ?>"><?= game_icon('profile') ?><span>Профиль</span></a>
                <?php if ((int)$user['is_admin'] === 1): ?><a class="admin-nav-link" href="<?= e(admin_panel_url()) ?>"><?= game_icon('admin') ?><span>Управление</span></a><?php endif; ?>
            </div>
        </nav>
<?php endif; ?>
<?php /* Upstream nests this nav inside <header>, which carries a backdrop-filter.
         That makes the header a containing block for fixed descendants, so the bar
         anchored with "bottom:0" landed under the header at the top of the page and
         sliced through the logo and the wallet chips instead of sitting at the foot
         of the screen. Moving it out of the header is the whole fix. */ ?>
<?php pokerwars_run_hook('after_header', $user); ?>
<main class="page-shell">
    <?php foreach ($flashes as $flash): ?>
        <div class="alert alert-<?= e($flash['type']) ?>"><?= e($flash['message']) ?></div>
    <?php endforeach; ?>
<?php
}

function render_legacy_footer(): void
{
    $user = current_user();
    $navActive = pokerwars_nav_active();
    $friendRequests = $user ? friend_request_count((int)$user['id']) : 0;
    $appName = (string)setting('site_name', 'Poker Wars');
    ?>
<?php pokerwars_run_hook('before_main_end', $user); ?>
</main>
<?php if ($user): ?>
<nav class="mobile-dock" aria-label="Мобильная навигация">
    <details class="mobile-dock-more">
        <summary aria-label="Другие разделы"><?= game_icon('modules') ?><small>Ещё</small></summary>
        <div class="mobile-dock-sheet">
            <a href="<?= e(app_url('/tournaments.php')) ?>"><?= game_icon('trophy') ?><span>Турниры</span></a>
            <a href="<?= e(app_url('/missions.php')) ?>"><?= game_icon('missions') ?><span>Задания</span></a>
            <a href="<?= e(app_url('/leagues.php')) ?>"><?= game_icon('league') ?><span>Лиги</span></a>
            <a href="<?= e(app_url('/rating.php')) ?>"><?= game_icon('rating') ?><span>Рейтинг</span></a>
            <a href="<?= e(app_url('/inventory.php')) ?>"><?= game_icon('inventory') ?><span>Инвентарь</span></a>
            <?php if (setting('lobby_chat_enabled', '1') === '1'): ?><a href="<?= e(app_url('/lobby.php#clubChat')) ?>"><?= game_icon('chat') ?><span>Чат клуба</span></a><?php endif; ?>
            <?php if ((int)$user['is_admin'] === 1): ?><a href="<?= e(admin_panel_url()) ?>"><?= game_icon('admin') ?><span>Управление</span></a><?php endif; ?>
        </div>
    </details>
    <?php /* The bottom bar marked nothing as current, so on a phone there was no telling
             which section you were in. The desktop dock already tracks $navActive. */ ?>
    <a class="mobile-friend-link <?= $navActive === 'friends' ? 'active' : '' ?>" href="<?= e(app_url('/friends.php')) ?>"><?= game_icon('friends') ?><small>Друзья</small><?php if ($friendRequests > 0): ?><i class="nav-badge"><?= min(99, $friendRequests) ?></i><?php endif; ?></a>
    <a class="mobile-play" href="<?= e(app_url('/lobby.php')) ?>" aria-label="Играть"><?= game_icon('dice') ?></a>
    <a class="<?= $navActive === 'profile' ? 'active' : '' ?>" href="<?= e(app_url('/profile.php')) ?>"><?= game_icon('profile') ?><small>Профиль</small></a>
    <a class="<?= $navActive === 'shop' ? 'active' : '' ?>" href="<?= e(app_url('/shop.php')) ?>"><?= game_icon('shop') ?><small>Магазин</small></a>
</nav>
<?php endif; ?>
<?php pokerwars_run_hook('before_footer', $user); ?>
<footer class="footer pw-site-footer" aria-label="Информация о проекте">
    <div class="pw-footer-brand">
        <span class="pw-footer-mark" aria-hidden="true"><?= game_icon('spade') ?></span>
        <span><b><?= e($appName) ?></b><small>Покер на костях</small></span>
    </div>
    <div class="pw-footer-copy">
        <span>© <?= date('Y') ?> <?= e($appName) ?>. Все права защищены.</span>
        <small>Версия <?= e(app_version()) ?> · 6 или 12 раундов · 2–4 игрока</small>
    </div>
</footer>
<?php pokerwars_run_hook('after_footer', $user); ?>
</body>
</html>
<?php
}
