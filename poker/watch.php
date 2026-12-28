<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';
$user = require_auth();
if (!spectators_enabled()) {
    flash('info', 'Просмотр партий сейчас выключен.');
    redirect('/lobby.php');
}
render_header('Смотреть', 'watch');
?>
<div class="wt-page" data-watch-page>
    <header class="cl-head">
        <div>
            <h1>Сейчас играют</h1>
            <p>Заходите зрителем: болейте, пишите в чат, следите за счётом вживую.</p>
        </div>
    </header>
    <div class="cl-tabs" role="group" aria-label="Какие партии показать" hidden>
        <button type="button" class="is-active" data-watch-filter="all" aria-pressed="true">Все</button>
        <button type="button" data-watch-filter="tournament" aria-pressed="false">Турниры</button>
        <button type="button" data-watch-filter="people" aria-pressed="false">С людьми</button>
        <button type="button" data-watch-filter="ai" aria-pressed="false">С ИИ</button>
    </div>
    <div class="wt-list" data-watch-list></div>
    <div class="cl-card" data-watch-empty hidden>
        <div class="cl-empty"><?= game_icon('eye') ?><b>Сейчас никто не играет</b><small>Начните партию сами — вдруг кто-то придёт поболеть за вас.</small>
            <a class="cl-btn is-primary" href="<?= e(app_url('/lobby.php')) ?>">Играть</a></div>
    </div>
</div>
<script src="<?= e(asset_url('/assets/js/watch.js')) ?>"></script>
<?php render_footer(); ?>
