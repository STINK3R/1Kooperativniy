<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user = require_auth();
$pdo = db();
try { tournaments_tick(); } catch (Throwable $ignored) {}
$t = tournament_by_id($pdo, (int)($_GET['id'] ?? 0));
if (!$t || $t['status'] === 'draft') {
    flash('error', 'Турнир не найден.');
    redirect('/tournaments.php');
}
mark_notifications_read((int)$user['id'], ['tournament_soon', 'tournament_live', 'tournament_checkin', 'tournament_result', 'tournament_cancel', 'tournament_prize']);
$state = tournament_public_state($pdo, $t, (int)$user['id']);
render_header((string)$t['title'], 'tournaments');
?>
<div class="tn-page" data-tournament-page data-id="<?= (int)$t['id'] ?>" style="--accent:<?= e(safe_nickname_color((string)$t['accent_color'])) ?>">
    <a class="tn-back" href="<?= e(app_url('/tournaments.php')) ?>"><?= game_icon('chevron') ?>Все турниры</a>

    <header class="tn-hero">
        <div class="tn-hero-main">
            <span class="tn-hero-badge"><?= game_icon('trophy') ?></span>
            <div>
                <h1 data-t-title><?= e((string)$t['title']) ?></h1>
                <p class="tn-hero-sub" data-t-sub></p>
            </div>
        </div>
        <div class="tn-hero-gift" data-t-gift hidden></div>
        <div class="tn-hero-pool">
            <small data-t-pool-label>Призовой фонд</small>
            <b data-t-pool></b>
            <span class="tn-hero-timer" data-t-timer hidden><small data-t-timer-label></small><b data-t-timer-value>…</b></span>
        </div>
        <div class="tn-hero-actions" data-t-actions></div>
    </header>

    <?php if (!empty($state['me'])) echo push_optin_html('Уведомления о турнире', 'Пришлём на телефон, когда пора отметиться, когда готов ваш матч и когда выигран приз.'); ?>
    <section class="tn-path" data-t-path hidden></section>
    <section class="tn-claims" id="prize" data-t-claims hidden></section>

    <nav class="cl-tabs tn-tabs" role="tablist" aria-label="Разделы турнира">
        <button type="button" role="tab" class="is-active" data-t-tab="bracket">Сетка</button>
        <button type="button" role="tab" data-t-tab="players">Участники <small data-t-count></small></button>
        <button type="button" role="tab" data-t-tab="prizes">Призы</button>
        <button type="button" role="tab" data-t-tab="rules">Правила</button>
    </nav>

    <section class="tn-panel" data-t-panel="bracket"></section>
    <section class="tn-panel" data-t-panel="players" hidden></section>
    <section class="tn-panel" data-t-panel="prizes" hidden></section>
    <section class="tn-panel" data-t-panel="rules" hidden></section>
</div>
<script type="application/json" id="tournamentState"><?= json_encode($state, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?></script>
<script src="<?= e(app_url('/assets/js/cards.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<script src="<?= e(app_url('/assets/js/deck.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<script src="<?= e(app_url('/assets/js/tournaments.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<?php render_footer(); ?>
