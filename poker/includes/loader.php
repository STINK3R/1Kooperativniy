<?php
declare(strict_types=1);

/**
 * Загрузчик страниц.
 *
 * Страницу, которую этот браузер в этой версии игры ещё не открывал, закрывает
 * катящаяся кость: стили подключаются ПОСЛЕ разметки загрузчика, поэтому игрок видит
 * его, а не белый экран и не полусобранную страницу. Уже открывавшаяся страница
 * лежит в кеше и сменяет прежнюю сразу, без загрузчика. Какие страницы открывались,
 * помнит cookie pw_pages («версия:lobby.shop-dice…»), её ведёт assets/js/loader.js.
 */

const LOADER_COOKIE = 'pw_pages';

/** Имя страницы для памяти загрузчика: у вкладок магазина картинки разные. */
function loader_page_key(): string
{
    $page = basename((string)($_SERVER['SCRIPT_NAME'] ?? ''), '.php');
    $tab = is_string($_GET['tab'] ?? null) ? $_GET['tab'] : '';
    return (string)preg_replace('/[^a-z_-]/', '', strtolower($page . ($tab !== '' ? '-' . $tab : '')));
}

/** Эту страницу браузер уже загружал целиком. */
function loader_page_known(): bool
{
    $seen = $_COOKIE[LOADER_COOKIE] ?? '';
    if (!is_string($seen) || !str_contains($seen, ':')) return false;
    [$version, $pages] = explode(':', $seen, 2);
    return $version === asset_version() && in_array(loader_page_key(), explode('.', $pages), true);
}

/** В <head>: стили и картинка самого загрузчика. $whole — первый кадр сразу целой страницей. */
function loader_head(bool $whole = false): void
{
    ?>
    <meta name="color-scheme" content="dark">
    <?php /* Прямо в странице: браузер спрашивает об этом до первого кадра и отменяет переход, если стили сменились */ ?>
    <style>@view-transition { navigation: auto; }</style>
    <link rel="stylesheet" href="<?= e(asset_url('/assets/css/loader.css')) ?>">
    <?php if ($whole): ?><link rel="expect" href="#pwEnd" blocking="render"><?php else: ?><link rel="preload" as="image" fetchpriority="high" href="<?= e(app_url('/assets/fx/loader-die.webp')) ?>"><?php endif; ?>

<?php
}

/**
 * Первым в <body>.
 * club — страницы клуба (при первом входе — большая заставка), table — игровой
 * стол (пять костей, всегда: без костей и состояния партии там не на что смотреть),
 * enter — вход: только заставка.
 */
function loader_body(string $kind = 'club', bool $known = false): void
{
    $title = trim((string)setting('header_brand_title', '')) ?: 'Покер на костях';
    ?>
<div class="ld" id="pwLoader" data-kind="<?= e($kind) ?>" data-title="<?= e($title) ?>" data-base="<?= e(rtrim((string)(app_config()['app']['base_url'] ?? ''), '/')) ?>" data-key="<?= e(loader_page_key()) ?>" data-version="<?= e(asset_version()) ?>"<?= $known ? ' data-known' : '' ?> role="status" aria-label="Загрузка"<?= $known ? ' hidden' : '' ?>></div>
<script src="<?= e(asset_url('/assets/js/loader.js')) ?>"></script>
<?php
}

/** Последним в <body>: страница разобрана целиком. */
function loader_end(): void
{
    echo '<i id="pwEnd" hidden></i>' . "\n";
}
