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
    flash('error', 'Вы не участвуете в этой партии.');
    redirect('/lobby.php');
}

$league = league_info((int)$user['rating']);
$userInitial = mb_strtoupper(mb_substr((string)$user['username'], 0, 1));
$visualTimerSeconds = setting_int('game_turn_seconds', 60, 10, 120);
$tableMusicEnabled = setting('table_music_enabled','1') === '1';
$tableMusicVolume = setting_int('table_music_volume',22,0,100);
$totalRounds=room_effective_total_rounds($room);
$ruleset=(string)($room['ruleset']??'legacy');
$formatLabel=$totalRounds>=12?'Полная игра':'Только школа';
$maxPlayers = max(2, min(4, (int)($room['max_players'] ?? 2)));

render_header('Игровой стол', 'game');
?>
<div
    class="pw-match-shell"
    data-game
    data-room-id="<?= $roomId ?>"
    data-user-id="<?= (int)$user['id'] ?>"
    data-is-admin="<?= (int)$user['is_admin'] ?>"
    data-leave-penalty="<?= setting_int('leave_penalty_percent', 50, 0, 500) ?>"
    data-turn-display-seconds="<?= $visualTimerSeconds ?>"
    data-table-music-enabled="<?= $tableMusicEnabled ? '1' : '0' ?>"
    data-table-music-volume="<?= $tableMusicVolume ?>"
>
    <section class="pw-match-layout" aria-label="Игровой стол Poker Wars">
        <div class="pw-match-main">
            <section class="pw-match-arena" data-match-arena>
                <div class="pw-table-info-card">
                    <div class="pw-table-info-head">
                        <span><?= game_icon('table') ?></span>
                        <div><small>Стол #<?= $roomId ?></small><b id="roomName"><?= e((string)$room['name']) ?></b></div>
                    </div>
                    <dl>
                        <div><dt>Ставка</dt><dd><?= game_icon('coins') ?><b><?= number_format((int)$room['entry_fee'], 0, ',', ' ') ?></b></dd></div>
                        <div><dt>Формат</dt><dd><b id="tableRoundFormat"><?= $totalRounds ?></b><span class="pw-format-unit"> раундов</span><span class="pw-format-mode"> · <span id="tableRuleset"><?= e($formatLabel) ?></span></span></dd></div>
                        <div><dt>Игроки</dt><dd><b id="activePlayersCount">—</b>/<?= $maxPlayers ?></dd></div>
                        <div><dt>Банк</dt><dd><?= game_icon('coins') ?><b id="potValue">—</b></dd></div>
                    </dl>
                    <button id="leaveRoom" class="pw-table-leave" type="button" title="Покинуть игровой стол"><?= game_icon('logout') ?><span>Покинуть</span></button>
                </div>

                <div class="pw-round-hud" aria-live="polite">
                    <span class="pw-round-crown"><?= game_icon('crown') ?></span>
                    <div><small>Текущий раунд</small><b>Раунд <i id="roundNo">—</i> из <i id="roundTotal"><?= $totalRounds ?></i></b></div>
                    <div class="pw-throw-state"><small>Серия бросков</small><strong>Бросок <i id="throwNo">0</i> из 3</strong><span class="pw-throw-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>
                </div>

                <div id="playerSeats" class="pw-player-seats" aria-label="Игроки за столом">
                    <?php foreach (['self', 'west', 'north', 'east'] as $position): ?>
                        <article class="pw-player-seat seat-<?= e($position) ?> is-empty" data-seat-position="<?= e($position) ?>">
                            <button class="pw-seat-profile player-action-trigger" type="button" aria-haspopup="menu" aria-expanded="false" hidden>
                                <span class="pw-seat-avatar"><b>?</b><i>1</i></span>
                                <span class="pw-seat-copy"><strong>Свободное место</strong><small>Ожидание игрока</small></span>
                            </button>
                            <span class="pw-seat-score">—</span>
                            <span class="pw-seat-stack"><?= game_icon('coins') ?><b>0</b></span>
                            <span class="pw-seat-status">Свободно</span>
                        </article>
                    <?php endforeach; ?>
                </div>

                <section class="pw-combination-board" aria-live="polite">
                    <div class="pw-current-combo">
                        <div class="pw-current-combo-copy">
                            <small id="currentStageName">Текущая категория</small>
                            <strong id="comboName">Сделайте первый бросок</strong>
                            <span id="comboDescription">Выберите кости и соберите сильную комбинацию</span>
                        </div>
                        <div class="pw-current-combo-score">
                            <b id="comboPoints">0</b>
                            <small>очков</small>
                        </div>
                    </div>
                    <div class="pw-combo-list" id="comboList">
                        <div class="pw-combo-list-head">
                            <small>Выберите комбинацию</small>
                        </div>
                        <div class="pw-category-carousel">
                            <button class="pw-category-arrow is-prev" type="button" data-category-scroll="-1" aria-label="Предыдущие комбинации">‹</button>
                            <ol id="categoryList"><li class="is-placeholder"><span>Категории появятся после старта</span><b>—</b></li></ol>
                            <button class="pw-category-arrow is-next" type="button" data-category-scroll="1" aria-label="Следующие комбинации">›</button>
                        </div>
                    </div>
                </section>

                <div id="diceArea" class="pw-dice-tray" aria-label="Игровые кости">
                    <?php for ($i = 0; $i < 5; $i++): ?>
                        <button class="pw-die" data-die-index="<?= $i ?>" data-value="0" type="button" disabled aria-label="Кость <?= $i + 1 ?>: ещё не брошена">
                            <span class="pw-die-face" aria-hidden="true">
                                <i class="pip pip-tl"></i><i class="pip pip-tc"></i><i class="pip pip-tr"></i>
                                <i class="pip pip-ml"></i><i class="pip pip-mc"></i><i class="pip pip-mr"></i>
                                <i class="pip pip-bl"></i><i class="pip pip-bc"></i><i class="pip pip-br"></i>
                            </span>
                            <small>Бросьте кость</small>
                            <em>Удержана</em>
                        </button>
                    <?php endfor; ?>
                </div>

                <div class="pw-game-controls">
                    <div class="pw-score-actions" role="group" aria-label="Исход комбинации">
                        <button id="positiveScoreButton" class="pw-score-action pw-score-action-positive is-selected" type="button" aria-pressed="true" title="Сыграть положительно" disabled><i aria-hidden="true">✓</i><b>Плюс</b></button>
                        <button id="negativeScoreButton" class="pw-score-action pw-score-action-negative" type="button" aria-pressed="false" title="Вычеркнуть — отрицательный исход" disabled><i aria-hidden="true">×</i><b>Минус</b></button>
                    </div>
                    <button id="autoSelectButton" class="pw-control-button pw-control-secondary" type="button" disabled><?= game_icon('sparkles') ?><span><b>Автовыбор</b></span></button>
                    <button id="rollButton" class="pw-control-button pw-roll-button" type="button" disabled><?= game_icon('dice') ?><span><b>Бросить</b><small>Осталось: <i id="rollsLeft">3</i></small></span></button>
                    <button id="scoreButton" class="pw-control-button pw-control-secondary" type="button" disabled><?= game_icon('trophy') ?><span><b>Записать</b></span></button>
                </div>

                <div class="pw-active-player-card" id="activePlayerCard">
                    <div class="pw-active-timer" id="activeTurnRing"><span id="turnTimerLabel">ХОД</span></div>
                    <span class="pw-active-avatar"><b><?= e($userInitial) ?></b><i><?= (int)$user['level'] ?></i></span>
                    <div class="pw-active-copy">
                        <small id="activePlayerCaption">Активный игрок</small>
                        <strong id="activePlayerName"><?= nickname_html((string)$user['username'], $user) ?></strong>
                        <span id="activePlayerLeague"><?= game_icon('league') ?><?= e((string)$league['short']) ?></span>
                    </div>
                    <div class="pw-active-rating"><small>Рейтинг</small><b id="activePlayerRating"><?= number_format((int)$user['rating'], 0, ',', ' ') ?></b></div>
                </div>

                <div class="pw-turn-status" id="turnStatus">Загрузка партии…</div>

                <div class="pw-table-tools">
                    <button id="chatSoundToggle" class="pw-tool-button" type="button" aria-pressed="true" title="Звуки игры и сообщений"><?= game_icon('sound') ?><span>Эффекты</span></button>
                    <button id="tableMusicToggle" class="pw-tool-button is-muted" type="button" aria-pressed="false" title="Включить классический покер-джаз за столом"><?= game_icon('music') ?><span>Включить музыку</span></button>
                    <audio id="tableMusicAudio" preload="none" loop hidden>
                        <source src="<?= e(app_url('/assets/audio/poker-jazz.ogg')) ?>" type="audio/ogg; codecs=opus">
                        <source src="<?= e(app_url('/assets/audio/poker-jazz.mp3')) ?>" type="audio/mpeg">
                    </audio>
                    <button id="rulesButton" class="pw-tool-button" type="button"><?= game_icon('missions') ?><span>Правила</span></button>
                    <button id="fullscreenButton" class="pw-tool-button" type="button"><?= game_icon('fullscreen') ?><span>На весь экран</span></button>
                </div>

                <div class="pw-waiting-layer" id="waitingLayer" hidden>
                    <span><?= game_icon('table') ?></span>
                    <div class="pw-waiting-copy"><small>Подготовка стола</small><b id="waitingTitle">Ожидаем игроков</b><p id="waitingText">Для старта требуется минимум два участника.</p></div>
                    <div class="pw-waiting-actions">
                        <?php if ((int)$room['creator_id'] === (int)$user['id']): ?>
                            <button id="startGame" class="btn btn-primary btn-large" <?= $room['status'] !== 'waiting' ? 'hidden' : '' ?>>Начать игру</button>
                        <?php endif; ?>
                        <button id="inviteFriendButton" class="btn btn-ghost btn-large" type="button"><?= game_icon('friends') ?> Пригласить друга</button>
                        <button id="waitingLeaveRoom" class="btn btn-danger btn-large" type="button"><?= game_icon('logout') ?> Выйти из стола</button>
                    </div>
                </div>
            </section>
        </div>

        <aside class="pw-match-sidebar">
            <section class="pw-side-card pw-score-card">
                <div class="pw-side-heading"><div><?= game_icon('trophy') ?><span><small>Текущие результаты</small><b>Таблица очков</b></span></div><button id="roundTableToggle" type="button" aria-expanded="false">По раундам</button></div>
                <div id="scoreRanking" class="pw-score-ranking"></div>
                <div id="roundScoreDrawer" class="pw-round-score-drawer" hidden><div id="scoreTable" class="score-table"></div></div>
            </section>

            <section class="pw-side-card pw-history-card">
                <div class="pw-side-heading"><div><?= game_icon('history') ?><span><small>Последние события</small><b>История ходов</b></span></div><i id="historyRoundLabel">Раунд —</i></div>
                <div id="moveHistory" class="pw-move-history"><p>История появится после первого завершённого хода.</p></div>
            </section>

            <section class="pw-side-card pw-table-chat-card">
                <div class="pw-side-heading"><div><?= game_icon('chat') ?><span><small>Общение игроков</small><b>Чат стола</b></span></div><span class="pw-chat-online"><i></i>В игре</span></div>
                <div id="roomChatMessages" class="chat-messages pw-table-chat-messages"></div>
                <form id="roomChatForm" class="chat-form pw-table-chat-form">
                    <input id="roomChatInput" maxlength="300" autocomplete="off" placeholder="Напишите сообщение…">
                    <button class="btn btn-primary" type="submit" aria-label="Отправить"><?= game_icon('arrow') ?></button>
                </form>
            </section>
        </aside>
    </section>
</div>

<div class="pw-game-modal pw-rules-modal" id="rulesModal" hidden>
    <div class="pw-game-modal-card pw-classic-rules-card" role="dialog" aria-modal="true" aria-labelledby="rulesTitle">
        <button class="pw-modal-close" type="button" data-close-rules aria-label="Закрыть">×</button>
        <span class="pw-modal-emblem"><?= game_icon('dice') ?></span>
        <small>Официальный формат Poker Wars</small>
        <h2 id="rulesTitle">Классический покер на костях</h2>
        <p class="pw-rules-lead">Пять костей, до трёх бросков за ход. После каждого броска можно удержать подходящие кости, перебросить остальные и изменить выбранную категорию.</p>
        <div class="pw-rules-stage">
            <header><span>01</span><div><b>Школа</b><small>Единицы, двойки, тройки, четвёрки, пятёрки и шестёрки — каждую строку можно записать один раз.</small></div></header>
            <p>Ровно три нужные кости дают <strong>0</strong>. Каждая кость сверх трёх добавляет её номинал, каждая недостающая вычитает номинал. Максимум: единицы +2, двойки +4, тройки +6, четвёрки +8, пятёрки +10, шестёрки +12.</p>
        </div>
        <div class="pw-rules-stage">
            <header><span>02</span><div><b>Комбинации</b><small>Каждую из шести комбинаций можно использовать только один раз за игру.</small></div></header>
            <div class="pw-rules-combos">
                <span><b>Покер</b><small>5 одинаковых · 50</small></span><span><b>Каре</b><small>ровно 4 одинаковые · сумма</small></span>
                <span><b>Фул-хаус</b><small>3 + 2 · сумма</small></span><span><b>Длинный стрит</b><small>5 подряд · 30</small></span>
                <span><b>Короткий стрит</b><small>4 подряд · 25</small></span><span><b>Любая</b><small>сумма всех костей</small></span>
            </div>
            <p>Каре считается по сумме всех пяти костей и даёт максимум 29. Фул-хаус — максимум 28. «Любая» — максимум 30. Удвоения за первый бросок нет. Если комбинация не собрана за три броска, в неё записывается 0.</p>
        </div>
        <div class="pw-rules-stage pw-rules-final">
            <header><span>Σ</span><div><b>Финальный расчёт</b><small>Среднее значение определяет чистый выигрыш или проигрыш.</small></div></header>
            <p>Суммы игроков складываются и делятся на число участников. Из результата каждого игрока вычитается среднее. Побеждает игрок с наибольшим итогом.</p>
        </div>
        <div class="pw-rules-formats"><span><b>6 раундов</b><small>Только школа</small></span><span class="active"><b>12 раундов</b><small>Школа + все 6 комбинаций</small></span></div>
        <button class="btn btn-primary btn-wide" type="button" data-close-rules>Понятно, играть</button>
    </div>
</div>

<div class="pw-game-modal pw-invite-friend-modal" id="inviteFriendModal" hidden>
    <div class="pw-game-modal-card" role="dialog" aria-modal="true" aria-labelledby="inviteFriendTitle">
        <button class="pw-modal-close" type="button" data-close-invite-friends aria-label="Закрыть">×</button>
        <span class="pw-modal-emblem"><?= game_icon('friends') ?></span>
        <small>Свободное место за столом</small>
        <h2 id="inviteFriendTitle">Пригласить друга</h2>
        <p>Друг получит уведомление и сможет сразу занять место до начала партии.</p>
        <div class="pw-invite-friend-list" id="inviteFriendList"><div class="pw-invite-loading">Загружаем список друзей…</div></div>
    </div>
</div>

<div class="result-overlay pw-result-overlay" id="resultOverlay" hidden>
    <div class="result-card pw-result-card">
        <span class="result-icon"><?= game_icon('trophy') ?></span>
        <small>Итоги матча</small>
        <h2 id="resultTitle">Партия завершена</h2>
        <p id="resultText"></p>
        <div id="resultStandings" class="pw-result-standings"></div>
        <a class="btn btn-primary btn-wide" href="<?= e(app_url('/lobby.php')) ?>">Вернуться в лобби</a>
    </div>
</div>

<div class="pw-roll-reaction" id="rollReactionOverlay" hidden aria-live="polite" aria-atomic="true">
    <div class="pw-roll-reaction-inner">
        <small id="rollReactionOwner">Соперник · ход</small>
        <div class="pw-roll-reaction-name" id="rollReactionPlayer">Игрок</div>
        <div class="pw-roll-reaction-gif"><img id="rollReactionGif" src="" alt="" decoding="async"></div>
        <div class="pw-roll-reaction-score"><b id="rollReactionPoints">0</b><span id="rollReactionFormula">1 + 2 + 3 + 4 + 5</span></div>
    </div>
</div>

<div class="pw-game-celebration-overlay" id="comboCelebrateOverlay" hidden>
    <div class="pw-game-celebration-card" role="status" aria-live="assertive" aria-atomic="true">
        <small id="celebrateOwner">Комбинация записана</small>
        <h2 id="celebrateComboName">Покер</h2>
        <p class="pw-celebration-formula" id="celebrateComboFormula">50 = 50</p>
        <div class="pw-celebration-total">Итого: <b id="celebrateComboTotal">50</b> очков</div>
        <div class="pw-celebration-stage"><img class="pw-celebration-gif" id="celebrateComboGif" src="" alt="" decoding="async"></div>
        <button class="pw-celebration-close" type="button" data-close-celebration>Продолжить</button>
    </div>
</div>

<script src="<?= e(app_url('/assets/js/game.js')) ?>?v=<?= e(asset_version()) ?>"></script>
<?php render_footer(); ?>
