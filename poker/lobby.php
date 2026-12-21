<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';

$user = require_auth();
sync_user_notifications((int)$user['id']);
$activeRoom = user_room((int)$user['id']);
$tasks = daily_tasks_for_user((int)$user['id']);
$taskDone = count(array_filter($tasks, static fn(array $task): bool => $task['completed']));
$taskReady = count(array_filter($tasks, static fn(array $task): bool => $task['completed'] && !$task['claimed']));
$tournamentAlerts = tournament_alert_state();
$tournamentNoticeCount = unread_notification_count((int)$user['id'], ['tournament_soon','tournament_live','tournament_checkin','tournament_match','tournament_result','tournament_cancel']);
$missionNoticeCount = $taskReady;
$leagueNoticeCount = unread_notification_count((int)$user['id'], ['league_reward']);
$league = league_info((int)$user['rating']);
$tRow = tournament_lobby_row(db(), $user);
$showTutorial = (int)($user['tutorial_seen'] ?? 1) === 0;

if ($activeRoom && $activeRoom['status'] === 'playing') {
    redirect('/game.php?room=' . (int)$activeRoom['id']);
}

render_header('Лобби', 'lobby');
$tournamentStatus = $tournamentAlerts['live'] > 0 ? 'live' : ($tournamentAlerts['soon'] > 0 ? 'soon' : '');
?>
<div data-lobby data-user-id="<?= (int)$user['id'] ?>" data-is-admin="<?= (int)$user['is_admin'] ?>">
    <header class="cl-head">
        <div>
            <h1>Столы</h1>
            <p class="cl-head-desc">Садитесь за открытый стол или создайте свой.</p>
        </div>
        <div class="cl-head-actions">
            <span id="onlineCount" class="cl-online"><span class="cl-dot is-on"></span>Онлайн: —</span>
            <button class="cl-btn is-primary" type="button" data-open-create><?= game_icon('dice') ?>Новый стол</button>
        </div>
    </header>

    <?php if ($activeRoom): ?>
        <div class="cl-active-room">
            <span class="cl-row-icon is-gold"><?= game_icon('table') ?></span>
            <?php if (!empty($activeRoom['tournament_match_id'])): ?>
            <div class="cl-row-main"><b>Ваш турнирный матч</b><small><?= e($activeRoom['name']) ?> · соперник ждёт за столом</small></div>
            <?php else: ?>
            <div class="cl-row-main"><b>Вы за столом «<?= e($activeRoom['name']) ?>»</b><small><?= (int)($activeRoom['total_rounds'] ?? 12) ?> раундов · ждём игроков</small></div>
            <?php endif; ?>
            <a class="cl-btn is-primary is-sm" href="<?= e(app_url('/game.php?room=' . (int)$activeRoom['id'])) ?>">Вернуться</a>
        </div>
    <?php endif; ?>

    <div class="cl-cols">
        <section class="cl-card cl-rooms-card">
            <div class="cl-card-head cl-rooms-tools">
                <h2>Открытые столы</h2>
                <div class="cl-tabs is-compact" role="group" aria-label="Длина партии">
                    <button class="is-active" type="button" data-room-filter="all">Все</button>
                    <button type="button" data-room-filter="6" aria-label="6 раундов">6 <span class="cl-long">раундов</span><span class="cl-short">р.</span></button>
                    <button type="button" data-room-filter="12" aria-label="12 раундов">12 <span class="cl-long">раундов</span><span class="cl-short">р.</span></button>
                    <button type="button" data-room-filter="cards">На карту</button>
                </div>
            </div>
            <div id="roomList" class="cl-list"><div class="cl-empty">Загружаем столы…</div></div>
        </section>

        <div class="cl-stack">
            <section class="cl-card cl-today">
                <div class="cl-card-head"><h2>Сегодня</h2></div>
                <div class="cl-list">
                    <a class="cl-row" href="<?= e(app_url('/missions.php')) ?>" data-feature-notice="missions">
                        <span class="cl-row-icon is-tone <?= $taskReady > 0 ? 'is-gold' : '' ?>" style="--tone:<?= icon_tone('missions') ?>"><?= game_icon('missions') ?></span>
                        <span class="cl-row-main">
                            <b><?= $taskReady > 0 ? 'Награда за задание ждёт' : 'Задания дня' ?></b>
                            <small>Выполнено <?= $taskDone ?> из <?= count($tasks) ?></small>
                            <span class="cl-bar is-gold"><i style="width:<?= count($tasks) ? min(100, ($taskDone / count($tasks)) * 100) : 0 ?>%"></i></span>
                        </span>
                        <?php if ($missionNoticeCount > 0): ?><span class="feature-notice-badge"><?= min(99, $missionNoticeCount) ?></span><?php endif; ?>
                    </a>
                    <a class="cl-row<?= $tRow['hot'] ? ' is-hot' : '' ?>" href="<?= e(app_url($tRow['url'])) ?>" data-feature-notice="tournament">
                        <span class="cl-row-icon is-tone<?= $tRow['hot'] ? ' is-gold' : '' ?>" style="--tone:#f59e0b"><?= game_icon('trophy') ?></span>
                        <span class="cl-row-main">
                            <b><?= e((string)$tRow['title']) ?></b>
                            <small><?= e((string)$tRow['sub']) ?></small>
                        </span>
                        <?php if ($tRow['tag'] !== ''): ?><span class="cl-tag is-<?= e($tRow['tag']) ?>"><?= e($tRow['tag_text']) ?></span><?php endif; ?>
                        <?php if ($tournamentNoticeCount > 0): ?><span class="feature-notice-badge"><?= min(99, $tournamentNoticeCount) ?></span><?php endif; ?>
                    </a>
                    <a class="cl-row" href="<?= e(app_url('/leagues.php')) ?>" data-feature-notice="leagues">
                        <span class="cl-row-icon is-tone league-<?= e((string)$league['class']) ?>" style="--tone:var(--ring)"><?= game_icon('league') ?></span>
                        <span class="cl-row-main">
                            <b><?= e((string)$league['name']) ?></b>
                            <small>Рейтинг <?= number_format((int)$user['rating'], 0, ',', ' ') ?><?= !empty($league['next']) ? ' · до следующей ' . max(0, (int)$league['next']['min'] - (int)$user['rating']) : '' ?></small>
                        </span>
                        <?php if ($leagueNoticeCount > 0): ?><span class="feature-notice-badge"><?= min(99, $leagueNoticeCount) ?></span><?php endif; ?>
                    </a>
                </div>
            </section>

            <?php if (setting('lobby_chat_enabled', '1') === '1'): ?>
            <section class="cl-card cl-chat" id="clubChat">
                <div class="cl-card-head"><h2>Чат клуба</h2><span class="cl-online"><span class="cl-dot is-on"></span>в реальном времени</span></div>
                <div id="chatMessages" class="cl-chat-stream chat-messages"><div class="cl-chat-empty">Загружаем сообщения…</div></div>
                <form id="chatForm" class="cl-chat-form">
                    <input id="chatInput" class="cl-input" maxlength="300" placeholder="Сообщение…" autocomplete="off" aria-label="Сообщение в чат клуба">
                    <button class="cl-btn is-primary" type="submit" aria-label="Отправить"><?= game_icon('arrow') ?></button>
                </form>
            </section>
            <?php endif; ?>
        </div>
    </div>
</div>

<?php if ($showTutorial): ?>
<div class="cl-modal" id="tutorialModal" role="dialog" aria-modal="true" aria-labelledby="tutorialTitle">
    <div class="cl-modal-card">
        <button class="cl-modal-close" type="button" data-tutorial-skip aria-label="Закрыть обучение">×</button>
        <h2 id="tutorialTitle">Как играть</h2>
        <section class="cl-tutorial-step is-active" data-tutorial-step="0">
            <span class="cl-tutorial-visual"><?= game_icon('table') ?></span>
            <h3>Выберите стол</h3>
            <p>Нажмите «Играть» у любого открытого стола или создайте свой. За некоторыми уже ждут компьютерные соперники.</p>
        </section>
        <section class="cl-tutorial-step" data-tutorial-step="1" hidden>
            <span class="cl-tutorial-visual"><?= game_icon('dice') ?></span>
            <h3>Бросайте и удерживайте кости</h3>
            <p>За ход — до трёх бросков. Нажмите на кость, чтобы удержать её, остальные перебросятся.</p>
        </section>
        <section class="cl-tutorial-step" data-tutorial-step="2" hidden>
            <span class="cl-tutorial-visual"><?= game_icon('sparkles') ?></span>
            <h3>Собирайте комбинации</h3>
            <p>В «Школе» важно, сколько костей нужного номинала. Покер даёт 50, большой стрит — 30, малый — 25, а каре, фул-хаус и «Шанс» считаются по сумме.</p>
        </section>
        <section class="cl-tutorial-step" data-tutorial-step="3" hidden>
            <span class="cl-tutorial-visual"><?= game_icon('trophy') ?></span>
            <h3>Побеждает больший счёт</h3>
            <p>Заполните все строки таблицы до конца партии. За победы растут рейтинг и опыт, приходят награды.</p>
        </section>
        <div class="cl-steps" aria-hidden="true"><i class="is-active"></i><i></i><i></i><i></i></div>
        <div class="cl-modal-actions">
            <button class="cl-btn is-ghost" type="button" data-tutorial-back hidden>Назад</button>
            <button class="cl-btn" type="button" data-tutorial-skip>Пропустить</button>
            <button class="cl-btn is-primary" type="button" data-tutorial-next>Далее</button>
        </div>
    </div>
</div>
<?php endif; ?>

<div class="cl-modal" id="createModal" hidden role="dialog" aria-modal="true" aria-labelledby="createTitle">
    <div class="cl-modal-card">
        <button class="cl-modal-close" type="button" data-close-create aria-label="Закрыть">×</button>
        <h2 id="createTitle">Новый стол</h2>
        <p>Стол сразу появится в лобби, остальные игроки смогут сесть за него.</p>
        <form id="createRoomForm" class="cl-form">
            <label class="cl-field">Название<input class="cl-input" name="name" maxlength="60" value="Стол <?= e($user['username']) ?>" required></label>
            <div class="cl-form-row">
                <label class="cl-field">Игроков<select class="cl-select" name="max_players"><option value="2">2</option><option value="3">3</option><option value="4">4</option></select></label>
                <label class="cl-field">Длина партии<select class="cl-select" name="total_rounds"><option value="6">6 раундов — только школа</option><option value="12" selected>12 раундов — полная игра</option></select></label>
            </div>
            <label class="cl-field">Ставка, монет<input class="cl-input" name="entry_fee" type="number" min="0" max="1000000" value="100" required inputmode="numeric"></label>
            <?php if (hero_cards_enabled()): ?>
            <label class="cl-card-toggle">
                <input type="checkbox" name="card_stake" value="1" data-card-stake-toggle>
                <span><b>Играть на карту героя</b><small>Один на один, 12 раундов. Победитель забирает карту соперника, монетная ставка остаётся.</small></span>
            </label>
            <?php endif; ?>
            <button class="cl-btn is-primary is-block" type="submit" data-create-submit>Создать и сесть за стол</button>
        </form>
    </div>
</div>
<script src="<?= e(app_url('/assets/js/cards.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<script src="<?= e(app_url('/assets/js/lobby.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<?php render_footer(); ?>
