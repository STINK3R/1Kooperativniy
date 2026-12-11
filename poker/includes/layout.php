<?php
declare(strict_types=1);

function render_header(string $title, string $active = ''): void
{
    $user = current_user();
    $appName = (string)setting('site_name', app_config()['app']['name'] ?? 'Poker Wars');
    $brandTitle = trim((string)setting('header_brand_title', $appName)) ?: $appName;
    $brandSubtitle = trim((string)setting('header_brand_subtitle', 'IMPERIAL DICE CLUB')) ?: 'IMPERIAL DICE CLUB';
    $announcement = trim((string)setting('header_announcement', ''));
    $announcementUrl = trim((string)setting('header_announcement_url', ''));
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
    <link rel="icon" href="<?= e(app_url('/favicon.ico')) ?>?v=<?= e(asset_version()) ?>" sizes="any">
    <link rel="icon" type="image/svg+xml" href="<?= e(app_url('/assets/favicon.svg')) ?>?v=<?= e(asset_version()) ?>">
    <link rel="icon" type="image/png" sizes="32x32" href="<?= e(app_url('/assets/favicon-32.png')) ?>?v=<?= e(asset_version()) ?>">
    <link rel="apple-touch-icon" sizes="180x180" href="<?= e(app_url('/assets/apple-touch-icon.png')) ?>?v=<?= e(asset_version()) ?>">
    <link rel="stylesheet" href="<?= e(app_url('/assets/css/app.css')) ?>?v=<?= e(asset_version()) ?>">
    <?php /* Must precede every script: app.js and the per-page bundles read
       window.APP_BASE at load time to prefix their API calls. Upstream emits
       it at the end of <body>, which is harmless only when the game runs at
       the domain root — mounted under /poker those calls went to /api/... and
       hit the cooperative's backend instead. */ ?>
    <script>window.APP_BASE = <?= json_encode(rtrim((string)(app_config()['app']['base_url'] ?? ''), '/'), JSON_UNESCAPED_SLASHES) ?>;</script>
    <script src="<?= e(app_url('/assets/js/app.js')) ?>?v=<?= e(asset_version()) ?>"></script>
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
                <a class="pw-utility-item pw-utility-button" href="<?= e(app_url('/lobby.php#clubChat')) ?>">
                    <span class="pw-utility-icon"><?= game_icon('chat') ?></span><span class="pw-utility-copy"><small>Клубный</small><b>Чат</b></span>
                </a>
            </div>
            <?php if ($showProfile): ?>
                <a class="pw-header-profile league-<?= e((string)$league['class']) ?>" href="<?= e(app_url('/profile.php')) ?>">
                    <span class="pw-header-avatar"><b><?= e($userInitial) ?></b><i><?= (int)$user['level'] ?></i></span>
                    <span class="pw-header-profile-copy"><?= nickname_html((string)$user['username'], $user) ?><small><?= e((string)$league['short']) ?></small></span>
                    <?= game_icon('chevron') ?>
                </a>
            <?php endif; ?>
            <a class="logout-link" title="Выйти" aria-label="Выйти" href="<?= e(app_url('/logout.php')) ?>"><?= game_icon('logout') ?></a>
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
                <?php if ((int)$user['is_admin'] === 1): ?><a class="admin-nav-link" href="<?= e(admin_url()) ?>"><?= game_icon('admin') ?><span>Управление</span></a><?php endif; ?>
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
    <title><?= e($title) ?> — <?= e($appName) ?></title>
    <link rel="icon" href="<?= e(app_url('/favicon.ico')) ?>?v=<?= e(asset_version()) ?>" sizes="any">
    <link rel="icon" type="image/svg+xml" href="<?= e(app_url('/assets/favicon.svg')) ?>?v=<?= e(asset_version()) ?>">
    <link rel="apple-touch-icon" sizes="180x180" href="<?= e(app_url('/assets/apple-touch-icon.png')) ?>?v=<?= e(asset_version()) ?>">
    <?php /* app.css still carries the shared pieces the table reuses (player menu,
       nickname effects, notification toasts); the table itself lives in table.css. */ ?>
    <link rel="stylesheet" href="<?= e(app_url('/assets/css/app.css')) ?>?v=<?= e(asset_version()) ?>">
    <link rel="stylesheet" href="<?= e(app_url('/assets/css/table.css')) ?>?v=<?= e(asset_version()) ?>">
    <script>window.APP_BASE = <?= json_encode(rtrim((string)(app_config()['app']['base_url'] ?? ''), '/'), JSON_UNESCAPED_SLASHES) ?>;</script>
    <script src="<?= e(app_url('/assets/js/app.js')) ?>?v=<?= e(asset_version()) ?>"></script>
    <?php pokerwars_run_hook('head', $user); ?>
</head>
<body class="page-table" style="--club-accent:<?= e($accent) ?>;--club-accent-2:<?= e($accentSecondary) ?>">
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
            <a href="<?= e(app_url('/lobby.php#clubChat')) ?>"><?= game_icon('chat') ?><span>Чат клуба</span></a>
            <?php if ((int)$user['is_admin'] === 1): ?><a href="<?= e(admin_url()) ?>"><?= game_icon('admin') ?><span>Управление</span></a><?php endif; ?>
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
