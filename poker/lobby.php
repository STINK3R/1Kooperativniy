<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';

$user = require_auth();
sync_user_notifications((int)$user['id']);
$activeRoom = user_room((int)$user['id']);
$leaders = db()->query("SELECT id,username,nickname_color,nickname_color_secondary,nickname_color_tertiary,nickname_effect,nickname_style_id,level,rating,wins FROM users WHERE is_banned=0 ORDER BY rating DESC,wins DESC,id ASC LIMIT 6")->fetchAll();
$tasks = daily_tasks_for_user((int)$user['id']);
$taskDone = count(array_filter($tasks, static fn(array $task): bool => $task['completed']));
$taskReady = count(array_filter($tasks, static fn(array $task): bool => $task['completed'] && !$task['claimed']));
$tournamentAlerts = tournament_alert_state();
$tournamentNoticeCount = unread_notification_count((int)$user['id'], ['tournament_soon','tournament_live']);
$missionNoticeCount = $taskReady;
$leagueNoticeCount = unread_notification_count((int)$user['id'], ['league_reward']);
$league = league_info((int)$user['rating']);
$tournament = db()->query("SELECT t.*,(SELECT COUNT(*) FROM tournament_entries te WHERE te.tournament_id=t.id) joined FROM tournaments t WHERE t.status IN ('scheduled','registration','running') AND t.is_featured=1 ORDER BY CASE WHEN t.status='running' THEN 0 ELSE 1 END,t.starts_at LIMIT 1")->fetch();
$totalGames = (int)$user['wins'] + (int)$user['losses'];
$winRate = $totalGames > 0 ? round(((int)$user['wins'] / $totalGames) * 100, 1) : 0;
$nextXp = xp_for_next_level((int)$user['level']);
$xpPercent = $nextXp > 0 ? min(100, ((int)$user['xp'] / $nextXp) * 100) : 0;
$userInitial = mb_strtoupper(mb_substr((string)$user['username'], 0, 1));
$showTutorial = (int)($user['tutorial_seen'] ?? 1) === 0;

if ($activeRoom && $activeRoom['status'] === 'playing') {
    redirect('/game.php?room=' . (int)$activeRoom['id']);
}

render_header('Лобби', 'lobby');
?>
<div class="pw-lobby-v151" data-lobby data-user-id="<?= (int)$user['id'] ?>" data-is-admin="<?= (int)$user['is_admin'] ?>">
    <section class="pw-lobby-command panel league-<?= e((string)$league['class']) ?>">
        <div class="pw-command-profile">
            <a class="pw-command-avatar" href="<?= e(app_url('/profile.php')) ?>">
                <b><?= e($userInitial) ?></b><i><?= (int)$user['level'] ?></i>
            </a>
            <div class="pw-command-copy">
                <small><span class="online-dot"></span> Вы в игровом лобби</small>
                <h1><?= nickname_html((string)$user['username'], $user) ?></h1>
                <p><?= game_icon('league') ?> <?= e((string)$league['short']) ?> · рейтинг <?= number_format((int)$user['rating'], 0, ',', ' ') ?></p>
            </div>
        </div>

        <div class="pw-command-wallets" aria-label="Баланс игровых валют">
            <a class="pw-command-wallet pw-command-wallet-coins" href="<?= e(app_url('/profile.php')) ?>" title="Монеты для ставок">
                <span><?= game_icon('coins') ?></span>
                <span><small>Монеты</small><strong><?= number_format((int)$user['coins'], 0, ',', ' ') ?></strong></span>
            </a>
            <a class="pw-command-wallet pw-command-wallet-dice" href="<?= e(app_url('/shop.php')) ?>" title="Кости — донат-валюта">
                <span><?= game_icon('dice') ?></span>
                <span><small>Кости</small><strong><?= number_format((int)$user['dice_currency'], 0, ',', ' ') ?></strong></span>
            </a>
        </div>

        <div class="pw-command-metrics" aria-label="Статистика профиля">
            <article><small>Победы</small><strong><?= number_format((int)$user['wins'], 0, ',', ' ') ?></strong></article>
            <article><small>Винрейт</small><strong><?= e(number_format($winRate, 1, ',', ' ')) ?>%</strong></article>
            <article class="pw-command-xp"><span><small>Уровень <?= (int)$user['level'] ?></small><b><?= number_format((int)$user['xp'], 0, ',', ' ') ?> / <?= number_format($nextXp, 0, ',', ' ') ?> XP</b></span><i><u style="width:<?= e((string)$xpPercent) ?>%"></u></i></article>
        </div>

        <div class="pw-command-actions">
            <a class="btn btn-secondary" href="<?= e(app_url('/friends.php')) ?>"><?= game_icon('friends') ?> Пригласить друга</a>
        </div>
    </section>

    <div class="pw-lobby-main-grid">
        <main class="panel pw-table-browser-v151">
            <header class="pw-section-header">
                <div class="pw-section-heading">
                    <span class="pw-section-icon"><?= game_icon('table') ?></span>
                    <div><small>Главный игровой зал</small><h2>Выберите стол</h2><p>Войдите в открытую комнату или создайте собственную партию.</p></div>
                </div>
                <div class="pw-section-actions">
                    <span id="onlineCount" class="pw-online-count"><i></i> Онлайн: —</span>
                    <button class="btn btn-primary" type="button" data-open-create><?= game_icon('dice') ?> Новый стол</button>
                </div>
            </header>

            <?php if ($activeRoom): ?>
                <div class="pw-active-room-v151">
                    <span class="pw-active-room-icon"><?= game_icon('table') ?></span>
                    <div><small>Ваш текущий стол</small><b>«<?= e($activeRoom['name']) ?>»</b><p><?= (int)($activeRoom['total_rounds'] ?? 12) ?> раундов · ожидание игроков</p></div>
                    <a class="btn btn-secondary" href="<?= e(app_url('/game.php?room=' . (int)$activeRoom['id'])) ?>">Вернуться за стол</a>
                </div>
            <?php endif; ?>

            <div class="pw-room-toolbar-v151">
                <div class="pw-room-filters" role="group" aria-label="Фильтр столов">
                    <button class="active" type="button" data-room-filter="all">Все</button>
                    <button type="button" data-room-filter="6">6 раундов</button>
                    <button type="button" data-room-filter="12">12 раундов</button>
                </div>
                <span><?= game_icon('lock') ?> Ставки защищены сервером</span>
            </div>

            <div id="roomList" class="pw-room-list-v151"><div class="empty-state">Загрузка игровых столов…</div></div>
        </main>

        <aside class="pw-lobby-status-column">
            <a data-feature-notice="tournament" class="panel pw-status-card pw-status-tournament <?= $tournamentAlerts['live']>0?'is-live':($tournamentAlerts['soon']>0?'is-soon':'') ?>" href="<?= e(app_url('/tournaments.php')) ?>">
                <?php if($tournamentNoticeCount>0): ?><span class="feature-notice-badge"><?= min(99,$tournamentNoticeCount) ?></span><?php endif; ?>
                <span class="pw-status-icon"><?= game_icon('trophy') ?></span>
                <div class="pw-status-copy">
                    <div><small>Турниры</small><em><?= $tournamentAlerts['live']>0?'LIVE':($tournamentAlerts['soon']>0?'СКОРО':'РАСПИСАНИЕ') ?></em></div>
                    <h3><?= $tournament ? e((string)($tournament['title'] ?? $tournament['name'] ?? 'Турнир')) : 'Турнир чемпионов' ?></h3>
                    <p><?= $tournament ? (((string)($tournament['status'] ?? 'scheduled'))==='running' ? 'Идёт прямо сейчас' : 'Начало '.date('d.m в H:i', strtotime((string)($tournament['starts_at'] ?? 'now')))) : 'Новые турниры появятся здесь.' ?></p>
                    <?php if($tournament): ?><strong><?= game_icon('coins') ?> <?= number_format((int)($tournament['prize_coins'] ?? 0),0,',',' ') ?> призовых</strong><?php endif; ?>
                    <span class="pw-status-link">Открыть турниры <?= game_icon('arrow') ?></span>
                </div>
            </a>

            <a data-feature-notice="missions" class="panel pw-status-card pw-status-missions <?= $taskReady>0?'has-reward':'' ?>" href="<?= e(app_url('/missions.php')) ?>">
                <?php if($missionNoticeCount>0): ?><span class="feature-notice-badge"><?= min(99,$missionNoticeCount) ?></span><?php endif; ?>
                <span class="pw-status-icon"><?= game_icon('missions') ?></span>
                <div class="pw-status-copy">
                    <div><small>Ежедневные задания</small><em><?= $taskReady > 0 ? 'НАГРАДА' : 'ДО 00:00' ?></em></div>
                    <h3><?= $taskReady > 0 ? 'Можно забрать награду' : 'Прогресс за сегодня' ?></h3>
                    <p><?= $taskReady > 0 ? 'Выполненное задание ждёт вас.' : 'Выполняйте задачи во время обычной игры.' ?></p>
                    <div class="pw-status-progress"><i><u style="width:<?= count($tasks) ? min(100,($taskDone/count($tasks))*100) : 0 ?>%"></u></i><b><?= $taskDone ?>/<?= count($tasks) ?></b></div>
                    <span class="pw-status-link">Открыть задания <?= game_icon('arrow') ?></span>
                </div>
            </a>

            <a data-feature-notice="leagues" class="panel pw-status-card pw-status-league league-<?= e((string)$league['class']) ?> <?= $leagueNoticeCount>0?'has-promotion':'' ?>" href="<?= e(app_url('/leagues.php')) ?>">
                <?php if($leagueNoticeCount>0): ?><span class="feature-notice-badge"><?= min(99,$leagueNoticeCount) ?></span><?php endif; ?>
                <span class="pw-status-icon"><?= game_icon('league') ?></span>
                <div class="pw-status-copy">
                    <div><small>Лига и сезон</small><em><?= $leagueNoticeCount>0?'НОВАЯ ЛИГА':'ТЕКУЩАЯ' ?></em></div>
                    <h3><?= e((string)$league['short']) ?></h3>
                    <p>Ваш рейтинг: <?= number_format((int)$user['rating'],0,',',' ') ?></p>
                    <strong><?= game_icon('sparkles') ?> Сезонный прогресс</strong>
                    <span class="pw-status-link">Открыть лиги <?= game_icon('arrow') ?></span>
                </div>
            </a>
        </aside>
    </div>

    <div class="pw-lobby-bottom-grid">
        <section class="panel pw-hall-v151">
            <header class="pw-section-header compact">
                <div class="pw-section-heading"><span class="pw-section-icon"><?= game_icon('crown') ?></span><div><small>Рейтинг сервера</small><h2>Лучшие игроки</h2></div></div>
                <a class="pw-text-link" href="<?= e(app_url('/rating.php')) ?>">Полный рейтинг <?= game_icon('arrow') ?></a>
            </header>
            <div class="pw-leader-grid-v151">
                <?php foreach ($leaders as $index => $leader):
                    $leaderLeague = league_info((int)$leader['rating']);
                    $leaderInitial = mb_strtoupper(mb_substr((string)$leader['username'], 0, 1));
                ?>
                    <a class="pw-leader-v151 rank-<?= $index + 1 ?>" href="<?= e(app_url('/profile.php?id=' . (int)$leader['id'])) ?>">
                        <span class="pw-leader-position"><?= $index + 1 ?></span>
                        <span class="pw-leader-avatar-v151 league-<?= e((string)$leaderLeague['class']) ?>"><b><?= e($leaderInitial) ?></b><i><?= (int)$leader['level'] ?></i></span>
                        <span class="pw-leader-data"><strong><?= nickname_html((string)$leader['username'], $leader) ?></strong><small><?= e((string)$leaderLeague['short']) ?> · <?= number_format((int)$leader['wins'],0,',',' ') ?> побед</small></span>
                        <span class="pw-leader-rating"><?= game_icon('sparkles') ?><b><?= number_format((int)$leader['rating'],0,',',' ') ?></b></span>
                    </a>
                <?php endforeach; ?>
                <?php if (!$leaders): ?><div class="empty-state">Рейтинг пока пуст.</div><?php endif; ?>
            </div>
        </section>

        <section class="panel pw-chat-v151" id="clubChat">
            <header class="pw-section-header compact">
                <div class="pw-section-heading"><span class="pw-section-icon"><?= game_icon('chat') ?></span><div><small>Общий канал</small><h2>Чат лобби</h2></div></div>
                <span class="pw-chat-live"><i></i> В реальном времени</span>
            </header>
            <div id="chatMessages" class="chat-messages pw-chat-stream-v151"></div>
            <form id="chatForm" class="pw-chat-form-v151">
                <input id="chatInput" maxlength="300" placeholder="Напишите сообщение…" autocomplete="off">
                <button class="pw-emoji-button" type="button" aria-label="Эмодзи">☺</button>
                <button class="btn btn-primary" type="submit" aria-label="Отправить"><?= game_icon('arrow') ?></button>
            </form>
            <small class="pw-chat-hint-v151">Нажмите на ник, чтобы открыть профиль, написать в ЛС, упомянуть или заблокировать игрока.</small>
        </section>
    </div>
</div>

<?php if ($showTutorial): ?>
<div class="modal pw-tutorial-modal" id="tutorialModal" aria-modal="true" role="dialog" aria-labelledby="tutorialTitle">
    <div class="modal-card pw-tutorial-card">
        <button class="modal-close" type="button" data-tutorial-skip aria-label="Закрыть обучение">×</button>
        <div class="pw-tutorial-brand">
            <span><?= game_icon('dice') ?></span>
            <div><small>Добро пожаловать в клуб</small><h2 id="tutorialTitle">Как играть в Poker Wars</h2></div>
        </div>
        <div class="pw-tutorial-progress" aria-label="Прогресс обучения">
            <i class="is-active"></i><i></i><i></i><i></i>
        </div>
        <div class="pw-tutorial-slides">
            <section class="pw-tutorial-step is-active" data-tutorial-step="0">
                <span class="pw-tutorial-visual"><?= game_icon('table') ?></span>
                <small>Шаг 1 из 4</small>
                <h3>Выберите игровой стол</h3>
                <p>В лобби уже есть столы, созданные игроками и компьютерными соперниками. Нажмите «Войти», чтобы начать партию, или создайте собственный стол.</p>
            </section>
            <section class="pw-tutorial-step" data-tutorial-step="1" hidden>
                <span class="pw-tutorial-visual"><?= game_icon('dice') ?></span>
                <small>Шаг 2 из 4</small>
                <h3>Бросайте и удерживайте кости</h3>
                <p>За ход доступно до трёх бросков. После первого броска нажмите на нужные кости, чтобы удержать их, а остальные перебросить.</p>
            </section>
            <section class="pw-tutorial-step" data-tutorial-step="2" hidden>
                <span class="pw-tutorial-visual"><?= game_icon('sparkles') ?></span>
                <small>Шаг 3 из 4</small>
                <h3>Собирайте выгодные комбинации</h3>
                <p>В школе учитывается число костей нужного номинала. Покер даёт 50, длинный стрит — 30, короткий — 25, а каре, фул-хаус и «Любая» считаются по сумме костей.</p>
            </section>
            <section class="pw-tutorial-step" data-tutorial-step="3" hidden>
                <span class="pw-tutorial-visual"><?= game_icon('trophy') ?></span>
                <small>Шаг 4 из 4</small>
                <h3>Побеждает лучший итоговый счёт</h3>
                <p>Заполняйте категории таблицы, следите за таймером и набирайте больше очков соперника. За победы начисляются рейтинг, опыт и награды.</p>
            </section>
        </div>
        <div class="pw-tutorial-actions">
            <button class="btn btn-ghost" type="button" data-tutorial-back hidden>Назад</button>
            <button class="btn btn-secondary" type="button" data-tutorial-skip>Пропустить</button>
            <button class="btn btn-primary" type="button" data-tutorial-next>Далее</button>
        </div>
    </div>
</div>
<?php endif; ?>

<div class="modal" id="createModal" hidden>
    <div class="modal-card create-room-modal pw-create-room-modal">
        <button class="modal-close" data-close-create>×</button>
        <span class="eyebrow">Новый стол</span><h2>Создать игровую комнату</h2><p>Выберите понятные параметры партии. Их увидят все игроки в лобби.</p>
        <form id="createRoomForm">
            <label>Название стола<input name="name" maxlength="60" value="Стол <?= e($user['username']) ?>" required></label>
            <div class="form-row">
                <label>Количество игроков<select name="max_players"><option value="2">2 игрока</option><option value="3">3 игрока</option><option value="4">4 игрока</option></select></label>
                <label>Продолжительность<select name="total_rounds"><option value="6">6 раундов · только школа</option><option value="12" selected>12 раундов · полная игра</option></select></label>
            </div>
            <label>Ставка в монетах<input name="entry_fee" type="number" min="0" max="1000000" value="100" required></label>
            <button class="btn btn-primary btn-wide" type="submit"><?= game_icon('dice') ?> Создать и открыть стол</button>
        </form>
    </div>
</div>
<script src="<?= e(app_url('/assets/js/lobby.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<?php render_footer(); ?>
