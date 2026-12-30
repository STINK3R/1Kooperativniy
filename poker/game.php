<?php
declare(strict_types=1);
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/layout.php';

$user = require_auth();
$roomId = (int)($_GET['room'] ?? 0);
$room = room_by_id($roomId);
if (!$room) {
    flash('error', 'Стол не найден.');
    redirect('/lobby.php');
}

$stmt = db()->prepare('SELECT 1 FROM game_players WHERE room_id = ? AND user_id = ? AND left_at IS NULL');
$stmt->execute([$roomId, (int)$user['id']]);
if (!$stmt->fetchColumn()) {
    $tMatch = !empty($room['tournament_match_id']) ? room_tournament_match(db(), $room) : null;
    if ($tMatch && in_array((int)$user['id'], [(int)$tMatch['player1_id'], (int)$tMatch['player2_id']], true)) {
        redirect('/tournament.php?id=' . (int)$tMatch['tournament_id']);
    }
    // Не игрок этого стола — зритель (если партию можно смотреть)
    $spectator = true;
    $denied = spectator_denied(db(), $room, (int)$user['id']);
    if ($denied !== null) {
        flash('error', $denied);
        redirect(spectators_enabled() ? '/watch.php' : '/lobby.php');
    }
    // Своя партия важнее чужой: пока она идёт, открываем её
    $own = user_room((int)$user['id']);
    if ($own && $own['status'] === 'playing') redirect('/game.php?room=' . (int)$own['id']);
    if (!spectator_touch(db(), $roomId, (int)$user['id'])) {
        flash('error', 'Свободных мест для зрителей не осталось. Загляните чуть позже.');
        redirect('/watch.php');
    }
}
$spectator = $spectator ?? false;
$tState = !empty($room['tournament_match_id']) ? tournament_room_state(db(), $room, (int)$user['id']) : null;

$league = league_info((int)$user['rating']);
$userInitial = mb_strtoupper(mb_substr((string)$user['username'], 0, 1));
$visualTimerSeconds = game_turn_seconds($room);
$tableMusicEnabled = setting('table_music_enabled','1') === '1';
$tableMusicVolume = setting_int('table_music_volume',22,0,100);
$totalRounds=room_effective_total_rounds($room);
$ruleset=(string)($room['ruleset']??'legacy');
$formatLabel=$totalRounds>=12?'Полная игра':'Только школа';
$maxPlayers = max(2, min(4, (int)($room['max_players'] ?? 2)));

render_table_header($spectator ? 'Смотрим партию' : 'Игровой стол');
$isCreator = (int)$room['creator_id'] === (int)$user['id'];
$backUrl = $spectator ? ($tState ? (string)$tState['url'] : app_url('/watch.php')) : app_url('/lobby.php');
?>
<div
    class="gt-app"
    data-game
    data-room-id="<?= $roomId ?>"
    data-user-id="<?= (int)$user['id'] ?>"
    data-is-admin="<?= (int)$user['is_admin'] ?>"
    data-leave-penalty="<?= setting_int('leave_penalty_percent', 50, 0, 500) ?>"
    data-turn-display-seconds="<?= $visualTimerSeconds ?>"
    data-table-music-enabled="<?= $tableMusicEnabled ? '1' : '0' ?>"
    data-table-music-volume="<?= $tableMusicVolume ?>"
    data-max-players="<?= $maxPlayers ?>"
    data-spectator="<?= $spectator ? '1' : '0' ?>"
    data-back="<?= e($backUrl) ?>"
>
    <header class="gt-bar<?= $tState ? ' is-tournament' : '' ?>">
        <?php if ($spectator): ?>
        <a class="gt-bar-leave" href="<?= e($backUrl) ?>" title="Перестать смотреть"><?= game_icon('logout') ?><span>Выйти</span></a>
        <?php else: ?>
        <button id="leaveRoom" class="gt-bar-leave" type="button" title="<?= $tState ? 'Сдаться' : 'Покинуть стол' ?>"><?= game_icon($tState ? 'warning' : 'logout') ?><span><?= $tState ? 'Сдаться' : 'Выйти' ?></span></button>
        <?php endif; ?>
        <div class="gt-bar-title">
            <b id="roomName"><?= e($tState ? (string)$tState['title'] : (string)$room['name']) ?></b>
            <?php if ($tState): ?>
            <a class="gt-bar-meta gt-bar-tn" href="<?= e($tState['url']) ?>" title="Открыть сетку турнира">
                <span class="gt-tn-badge"><?= game_icon('trophy') ?><b id="tnStage"><?= e($tState['stage']) ?></b></span>
                <span id="tnSeries"<?= $tState['best_of'] === 3 ? '' : ' hidden' ?>><i>Счёт </i><b><?= $spectator ? (int)$tState['wins1'] . ':' . (int)$tState['wins2'] : (int)$tState['wins_me'] . ':' . (int)$tState['wins_rival'] ?></b></span>
                <span class="gt-tn-title">к сетке</span>
                <b id="potValue" hidden></b><span id="activePlayersCount" hidden></span>
            </a>
            <?php else: ?>
            <span class="gt-bar-meta">
                <span title="Ставка"><?= game_icon('coins') ?><?= number_format((int)$room['entry_fee'], 0, ',', ' ') ?></span>
                <span title="Банк стола">Банк <b id="potValue">—</b></span>
                <span>Места <b><span id="activePlayersCount">—</span>/<?= $maxPlayers ?></b></span>
            </span>
            <?php endif; ?>
        </div>
        <div class="gt-bar-round" aria-live="polite">
            <small><span id="stageName"><?= e($formatLabel) ?></span><span class="gt-viewers" id="viewers" title="Сейчас смотрят" hidden><?= game_icon('eye') ?><b>0</b></span></small>
            <b>Раунд <span id="roundNo">—</span>/<span id="roundTotal"><?= $totalRounds ?></span></b>
        </div>
        <nav class="gt-bar-tools" aria-label="Инструменты стола">
            <button class="gt-icon-btn gt-only-compact" type="button" data-sheet-open="score" title="Таблица очков"><?= game_icon('trophy') ?></button>
            <button class="gt-icon-btn gt-only-compact" type="button" data-sheet-open="chat" title="Чат стола"><?= game_icon('chat') ?><i class="gt-dot" data-chat-unread hidden></i></button>
            <button id="rulesButton" class="gt-icon-btn gt-only-wide" type="button" title="Правила"><?= game_icon('missions') ?></button>
            <div class="gt-menu">
                <button class="gt-icon-btn" type="button" id="tableMenuToggle" aria-haspopup="true" aria-expanded="false" title="Настройки"><?= game_icon('settings') ?></button>
                <div class="gt-menu-pop" id="tableMenu" hidden>
                    <button id="chatSoundToggle" type="button" aria-pressed="true"><?= game_icon('sound') ?><span>Эффекты</span></button>
                    <button id="tableMusicToggle" type="button" aria-pressed="false"><?= game_icon('music') ?><span>Музыка</span></button>
                    <button type="button" data-motion-toggle aria-pressed="true"><?= game_icon('sparkles') ?><span>Анимации: полные</span></button>
                    <button type="button" data-open-rules><?= game_icon('missions') ?><span>Правила игры</span></button>
                    <?php if (!$spectator && spectators_enabled()): ?><button type="button" id="fansToggle" aria-pressed="true"><?= game_icon('eye') ?><span>Зрители: показаны</span></button><?php endif; ?>
                    <button id="fullscreenButton" type="button"><?= game_icon('fullscreen') ?><span>На весь экран</span></button>
                    <?php if (!$spectator): ?><a href="<?= e(app_url('/lobby.php')) ?>"><?= game_icon('lobby') ?><span>В лобби (стол останется)</span></a><?php endif; ?>
                </div>
            </div>
            <audio id="tableMusicAudio" preload="none" loop hidden>
                <source src="<?= e(app_url('/assets/audio/poker-jazz.ogg')) ?>" type="audio/ogg; codecs=opus">
                <source src="<?= e(app_url('/assets/audio/poker-jazz.mp3')) ?>" type="audio/mpeg">
            </audio>
        </nav>
    </header>

    <main class="gt-main">
        <section class="gt-table" aria-label="Игровой стол">
            <div id="playerSeats" class="gt-players" aria-label="Игроки за столом"></div>

            <div class="gt-play">
                <div class="gt-battle" id="battleStrip">
                    <button class="gt-deck is-mine" id="battleMine" type="button" hidden aria-label="<?= $spectator ? 'Колода игрока: скрыта до конца партии' : 'Ваша колода: посмотреть, что дают карты' ?>"></button>
                    <div class="gt-battle-mid">
                        <div class="gt-turn" id="turnBanner" aria-live="polite">
                            <strong id="turnTitle">Загрузка партии…</strong>
                            <span id="turnStatus" class="gt-turn-sub"></span>
                        </div>
                        <b class="gt-vs" id="battleVs" aria-hidden="true" hidden>VS</b>
                    </div>
                    <button class="gt-deck is-foe" id="battleFoe" type="button" hidden aria-label="Колода соперника: скрыта до конца партии"></button>
                </div>
                <div class="gt-stage">
                <div id="diceArea" class="gt-dice" aria-label="Игровые кости">
                    <?php for ($i = 0; $i < 5; $i++): ?>
                        <button class="gt-die" data-die-index="<?= $i ?>" data-value="0" type="button" disabled aria-label="Кость <?= $i + 1 ?>: ещё не брошена">
                            <span class="gt-die-face" aria-hidden="true">
                                <i class="pip pip-tl"></i><i class="pip pip-tr"></i>
                                <i class="pip pip-ml"></i><i class="pip pip-mc"></i><i class="pip pip-mr"></i>
                                <i class="pip pip-bl"></i><i class="pip pip-br"></i>
                            </span>
                            <span class="gt-die-lock" aria-hidden="true"><?= game_icon('lock') ?></span>
                        </button>
                    <?php endfor; ?>
                </div>
                <p class="gt-hint" id="diceHint" hidden>Нажмите на кость, чтобы оставить её</p>
                </div>

                <div class="gt-categories" id="comboList">
                    <div class="gt-categories-head">
                        <b id="categoriesTitle">Комбинации</b>
                        <span id="categoriesProgress"></span>
                    </div>
                    <ol id="categoryList" class="gt-category-grid"></ol>
                    <p class="gt-category-note" id="comboDescription"></p>
                </div>
            </div>

            <?php if ($spectator): ?>
            <div class="gt-fans" id="fanBar" aria-label="Поддержка игроков">
                <div class="gt-fans-sides" id="fanSides" role="group" aria-label="За кого болеете"></div>
                <div class="gt-fans-cheers" role="group" aria-label="Реакции">
                    <?php foreach (SPECTATOR_CHEERS as $code => $emoji): ?><button type="button" data-cheer="<?= e($code) ?>" aria-label="Реакция <?= e($emoji) ?>"><?= $emoji ?></button><?php endforeach; ?>
                </div>
            </div>
            <?php else: ?>
            <div class="gt-actions">
                <button id="autoSelectButton" class="gt-btn gt-btn-ghost gt-btn-hint" type="button" disabled title="Подсказка: удержать подходящие кости"><?= game_icon('sparkles') ?><span>Подсказка</span></button>
                <button id="luckButton" class="gt-btn gt-btn-luck" type="button" aria-label="Удача героя" hidden disabled title="Удача героя: несколько лишних бросков, остаётся лучший">
                    <span class="gt-luck-icon" aria-hidden="true">🍀</span>
                    <span class="gt-btn-copy"><b>Удача</b><small id="luckButtonDetail">—</small></span>
                </button>
                <button id="rollButton" class="gt-btn gt-btn-roll" type="button" disabled>
                    <?= game_icon('dice') ?>
                    <span class="gt-btn-copy"><b id="rollButtonLabel">Бросить</b><small class="gt-roll-pips" aria-hidden="true"><i></i><i></i><i></i></small><small class="gt-roll-wait" id="rollButtonWait"></small></span>
                    <span class="gt-visually-hidden">осталось бросков: <span id="rollsLeft">3</span></span>
                </button>
                <button id="scoreButton" class="gt-btn gt-btn-score" type="button" disabled>
                    <span class="gt-btn-copy"><b id="scoreButtonLabel">Записать</b><small id="scoreButtonDetail">выберите строку</small></span>
                </button>
            </div>
            <?php endif; ?>
            <div class="gt-cheers" id="cheers" aria-hidden="true"></div>

            <div class="gt-waiting" id="waitingLayer" hidden>
                <div class="gt-waiting-card">
                    <span class="gt-waiting-icon"><?= game_icon('table') ?></span>
                    <b id="waitingTitle">Ожидаем игроков</b>
                    <p id="waitingText">Для старта требуется минимум два участника.</p>
                    <div class="gt-waiting-actions">
                        <?php if ($spectator): ?>
                            <span class="gt-tn-countdown" id="tnCountdown" hidden></span>
                        <?php elseif ($tState): ?>
                            <span class="gt-tn-countdown" id="tnCountdown" hidden></span>
                            <button id="waitingLeaveRoom" class="gt-btn gt-btn-text" type="button">Сдаться</button>
                        <?php else: ?>
                        <?php if ($isCreator): ?>
                            <button id="startGame" class="gt-btn gt-btn-roll" type="button" <?= $room['status'] !== 'waiting' ? 'hidden' : '' ?>>Начать игру</button>
                        <?php endif; ?>
                        <button id="inviteFriendButton" class="gt-btn gt-btn-ghost" type="button"><?= game_icon('friends') ?><span>Пригласить друга</span></button>
                        <button id="waitingLeaveRoom" class="gt-btn gt-btn-text" type="button">Выйти из стола</button>
                        <?php endif; ?>
                    </div>
                </div>
            </div>

            <div class="gt-celebrate" id="comboCelebrateOverlay" hidden>
                <div class="gt-celebrate-card" role="status" aria-live="assertive" aria-atomic="true">
                    <button class="gt-celebrate-close" type="button" data-close-celebration aria-label="Закрыть">×</button>
                    <small id="celebrateOwner">Комбинация записана</small>
                    <div class="gt-celebrate-line"><b id="celebrateComboName">Покер</b><strong id="celebrateComboTotal">50</strong></div>
                    <p id="celebrateComboFormula">50 = 50</p>
                    <div class="gt-celebrate-stage"><i class="gt-gif-light" aria-hidden="true"></i><img id="celebrateComboGif" src="" alt="" decoding="async"></div>
                </div>
            </div>
        </section>

        <aside class="gt-side" id="sidePanel" aria-label="Таблица, чат и ходы">
            <div class="gt-side-head">
                <div class="gt-tabs" role="tablist">
                    <button type="button" role="tab" data-tab="score" aria-selected="true">Таблица</button>
                    <button type="button" role="tab" data-tab="chat" aria-selected="false">Чат<i class="gt-dot" data-chat-unread hidden></i></button>
                    <button type="button" role="tab" data-tab="history" aria-selected="false">Ходы</button>
                </div>
                <button class="gt-icon-btn gt-only-compact" type="button" data-sheet-close aria-label="Закрыть">×</button>
            </div>
            <div class="gt-tab-panel" data-panel="score">
                <div id="scoreTable" class="gt-sheet-table"></div>
            </div>
            <div class="gt-tab-panel gt-chat" data-panel="chat" hidden>
                <div id="roomChatMessages" class="gt-chat-messages"></div>
                <?php if ($spectator && !spectators_chat_enabled()): ?>
                <p class="gt-empty">Сейчас в этом чате пишут только игроки.</p>
                <?php else: ?>
                <form id="roomChatForm" class="gt-chat-form">
                    <input id="roomChatInput" maxlength="300" autocomplete="off" placeholder="<?= $spectator ? 'Поддержите игроков…' : 'Сообщение столу…' ?>" aria-label="Сообщение в чат стола">
                    <button type="submit" aria-label="Отправить"><?= game_icon('arrow') ?></button>
                </form>
                <?php endif; ?>
            </div>
            <div class="gt-tab-panel" data-panel="history" hidden>
                <div id="moveHistory" class="gt-history"><p class="gt-empty">История появится после первого хода.</p></div>
            </div>
        </aside>
        <div class="gt-sheet-backdrop" data-sheet-close hidden></div>
    </main>
</div>

<div class="gt-modal" id="rulesModal" hidden>
    <div class="gt-modal-card gt-rules" role="dialog" aria-modal="true" aria-labelledby="rulesTitle">
        <button class="gt-modal-close" type="button" data-close-rules aria-label="Закрыть">×</button>
        <h2 id="rulesTitle">Как играть</h2>
        <p class="gt-rules-lead">Пять костей, до трёх бросков за ход. После броска нажмите на кости, которые хотите оставить, и бросайте остальные. Затем выберите строку таблицы и запишите очки.</p>
        <h3><span>1</span> Школа — раунды 1–6</h3>
        <p>Единицы … шестёрки, каждая строка один раз. Ровно три нужные кости дают <b>0</b>, каждая лишняя добавляет её номинал, каждая недостающая вычитает. Максимум: единицы +2 … шестёрки +12.</p>
        <h3><span>2</span> Комбинации — раунды 7–12</h3>
        <ul class="gt-rules-combos">
            <li><b>Покер</b><span>5 одинаковых · 50</span></li>
            <li><b>Каре</b><span>4 одинаковые · сумма</span></li>
            <li><b>Фул-хаус</b><span>3 + 2 · сумма</span></li>
            <li><b>Длинный стрит</b><span>5 подряд · 30</span></li>
            <li><b>Короткий стрит</b><span>4 подряд · 25</span></li>
            <li><b>Любая</b><span>сумма костей</span></li>
        </ul>
        <p>Не собрали комбинацию — её можно вычеркнуть, в строку запишется 0.</p>
        <h3><span>Σ</span> Итог</h3>
        <p>Из результата каждого игрока вычитается среднее за столом. Побеждает наибольший итог.</p>
        <button class="gt-btn gt-btn-roll gt-btn-wide" type="button" data-close-rules>Понятно</button>
    </div>
</div>

<div class="gt-modal" id="inviteFriendModal" hidden>
    <div class="gt-modal-card" role="dialog" aria-modal="true" aria-labelledby="inviteFriendTitle">
        <button class="gt-modal-close" type="button" data-close-invite-friends aria-label="Закрыть">×</button>
        <h2 id="inviteFriendTitle">Пригласить друга</h2>
        <p>Друг получит уведомление и сможет занять место до начала партии.</p>
        <div class="gt-invite-list" id="inviteFriendList"><div class="gt-empty">Загружаем список друзей…</div></div>
    </div>
</div>

<div class="gt-modal" id="resultOverlay" hidden>
    <div class="gt-modal-card gt-result" role="dialog" aria-modal="true" aria-labelledby="resultTitle">
        <span class="gt-result-icon"><?= game_icon('trophy') ?></span>
        <h2 id="resultTitle">Партия завершена</h2>
        <p id="resultText"></p>
        <div id="resultPrize" class="gt-result-prize" hidden><i class="rw-coin" aria-hidden="true"></i><b></b><span>монет</span></div>
        <div id="resultStandings" class="gt-result-standings"></div>
        <div id="resultCards" class="gt-result-cards" hidden></div>
        <div class="gt-result-foot"><a id="resultPrimary" class="gt-btn gt-btn-roll gt-btn-wide" href="<?= e($tState ? $tState['url'] : $backUrl) ?>"><?= $tState ? 'К сетке' : ($spectator ? 'Другие партии' : 'В лобби') ?></a></div>
    </div>
</div>

<?php if (!$spectator) reward_page_data($user, true); ?>
<script src="<?= e(asset_url('/assets/js/cards.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/deck.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/dice3d.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/tablefx.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/game.js')) ?>"></script>
<?php render_table_footer(); ?>
