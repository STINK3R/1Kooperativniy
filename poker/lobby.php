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
$tournamentNoticeCount = unread_notification_count((int)$user['id'], ['tournament_soon','tournament_live','tournament_checkin','tournament_match','tournament_result','tournament_cancel']);
$missionNoticeCount = $taskReady;
$leagueNoticeCount = unread_notification_count((int)$user['id'], ['league_reward']);
$league = league_info((int)$user['rating']);
$tRow = tournament_lobby_row(db(), $user);
$showGuide = (int)($user['tutorial_seen'] ?? 1) === 0 || isset($_GET['guide']);

if ($activeRoom && $activeRoom['status'] === 'playing') {
    redirect('/game.php?room=' . (int)$activeRoom['id']);
}

// Пак героев и витрина карт для блока «С людьми»
$cardsOn = hero_cards_enabled();
$heroPack = null;
$nextPackAt = null;
$showcase = [];
$ownedCount = 0;
$cardTotal = 0;
if ($cardsOn) {
    try {
        $heroPack = hero_pack_ensure(db(), (int)$user['id']);
        if (!$heroPack) $nextPackAt = hero_next_pack_at(db(), (int)$user['id']);
        $showcase = hero_showcase(db(), (int)$user['id']);
        $cardTotal = count(hero_cards_all(db()));
        $ownedCount = count(array_intersect_key(hero_user_cards(db(), (int)$user['id']), hero_cards_all(db())));
    } catch (Throwable $ignored) {}
}
$aiOn = setting('bot_tables_enabled', '1') === '1';
$guide = ['cards' => [], 'pack' => (bool)$heroPack, 'ai' => $aiOn, 'name' => (string)$user['username'], 'site' => (string)setting('site_name', 'Poker Wars'), 'days' => $cardsOn ? hero_pack_interval_days() : 7, 'total' => $cardTotal];
if ($cardsOn) {
    $guide['cards'] = hero_guide_cards(db());
    $guide['rules'] = ['cap' => hero_luck_cap(), 'legend_bonus' => 0, 'max' => hero_deck_max(), 'loss' => hero_loss_cards(), 'uses' => hero_luck_uses(), 'tries' => hero_luck_rolls()];
}
$taskPercent = count($tasks) ? (int)min(100, ($taskDone / count($tasks)) * 100) : 0;
$packSub = $heroPack ? 'Внутри новые герои' : ($nextPackAt && $nextPackAt > time() ? 'Новый пак через ' . human_wait($nextPackAt - time()) : 'Новый пак раз в неделю');
$fmt = static fn(int $n): string => number_format($n, 0, ',', ' ');

render_header('Играть', 'lobby');
?>
<div class="lb" data-lobby data-user-id="<?= (int)$user['id'] ?>" data-is-admin="<?= (int)$user['is_admin'] ?>" data-coins="<?= (int)$user['coins'] ?>" data-ai="<?= $aiOn ? 1 : 0 ?>">
    <header class="lb-hello">
        <div>
            <h1>Привет, <?= nickname_html((string)$user['username'], $user) ?></h1>
            <p>С кем сыграем сегодня?</p>
        </div>
        <div class="lb-hello-side">
            <span id="onlineCount" class="cl-online"><span class="cl-dot is-on"></span>Онлайн: —</span>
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
            <a class="cl-btn is-primary is-glow" href="<?= e(app_url('/game.php?room=' . (int)$activeRoom['id'])) ?>">Вернуться</a>
        </div>
    <?php endif; ?>

    <div class="lb-cols">
        <div class="lb-main">
            <?php if ($aiOn): ?>
            <div class="lb-modes" role="tablist" aria-label="С кем играть">
                <button class="lb-mode is-people is-active" type="button" role="tab" id="modePeople" aria-selected="true" aria-controls="panelPeople" data-mode="people">
                    <span class="lb-mode-art" aria-hidden="true">
                        <?php if ($showcase): ?><span class="dk-fan" style="--n:<?= count($showcase) ?>"><?php foreach ($showcase as $i => $card) echo hero_mini_html($card, '--i:' . $i . ';--d:' . ($i - (count($showcase) - 1) / 2) . ';z-index:' . ($i + 1)); ?></span>
                        <?php else: ?><span class="lb-mode-icon"><?= game_icon('friends') ?></span><?php endif; ?>
                    </span>
                    <span class="lb-mode-copy"><b>С людьми</b><small>Участники сообщества</small><em data-people-count>Смотрим столы…</em></span>
                </button>
                <button class="lb-mode is-ai" type="button" role="tab" id="modeAi" aria-selected="false" aria-controls="panelAi" data-mode="ai">
                    <span class="lb-mode-art" aria-hidden="true">
                        <svg class="lb-bot" viewBox="0 0 120 112">
                            <defs><linearGradient id="lbBotA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9f5ee"/><stop offset="1" stop-color="#4fae9f"/></linearGradient><linearGradient id="lbBotB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c2a2a"/><stop offset="1" stop-color="#051514"/></linearGradient></defs>
                            <path d="M60 22V11" stroke="#8fd8cc" stroke-width="4" stroke-linecap="round"/><circle cx="60" cy="8" r="6" fill="#ffd66e"/>
                            <rect x="6" y="48" width="14" height="28" rx="7" fill="#3f9488"/><rect x="100" y="48" width="14" height="28" rx="7" fill="#3f9488"/>
                            <rect x="16" y="22" width="88" height="76" rx="26" fill="url(#lbBotA)"/>
                            <rect x="27" y="36" width="66" height="44" rx="18" fill="url(#lbBotB)"/>
                            <g class="lb-bot-eyes" fill="#7dffe4"><rect x="40" y="49" width="12" height="16" rx="6"/><rect x="68" y="49" width="12" height="16" rx="6"/></g>
                            <path d="M52 88h16" stroke="#2b7a6f" stroke-width="4" stroke-linecap="round"/>
                        </svg>
                        <span class="lb-die is-a"></span><span class="lb-die is-b"></span>
                    </span>
                    <span class="lb-mode-copy"><b>С ИИ</b><small>Соперник садится сразу</small><em><?= $cardsOn ? 'Обычная или на карты' : 'Без ожидания' ?></em></span>
                </button>
            </div>
            <?php endif; ?>

            <section class="lb-panel" id="panelPeople" data-panel="people" <?= $aiOn ? 'role="tabpanel" aria-labelledby="modePeople"' : '' ?>>
                <div class="lb-actions">
                    <button class="cl-btn is-primary is-lg is-glow" type="button" data-open-create="coins"><?= game_icon('dice') ?>Создать стол</button>
                    <?php if ($cardsOn): ?><button class="cl-btn is-cards is-lg" type="button" data-open-create="cards"><?= game_icon('cards') ?>Бой на карты</button><?php endif; ?>
                </div>
                <div class="lb-list-head">
                    <h2><span class="cl-long">Открытые столы</span><span class="cl-short">Столы</span></h2>
                    <?php if ($cardsOn): ?>
                    <div class="cl-tabs is-compact" role="group" aria-label="Какие столы показать" data-room-filters hidden>
                        <button class="is-active" type="button" data-room-filter="all">Все</button>
                        <button type="button" data-room-filter="coins">Монеты</button>
                        <button type="button" data-room-filter="cards">Карты</button>
                    </div>
                    <?php endif; ?>
                </div>
                <div id="roomList" class="lb-rooms"><div class="lb-room is-ghost"></div><div class="lb-room is-ghost"></div></div>
            </section>

            <?php if ($aiOn): ?>
            <section class="lb-panel" id="panelAi" data-panel="ai" role="tabpanel" aria-labelledby="modeAi" hidden>
                <form class="lb-ai" id="aiForm">
                    <fieldset class="lb-choice is-tiles<?= $cardsOn ? ' is-three' : '' ?>"><legend>Партия</legend>
                        <label><input type="radio" name="format" value="12" checked><span><b>Полная</b><small>12 раундов</small></span></label>
                        <label><input type="radio" name="format" value="6"><span><b>Быстрая</b><small>6 раундов</small></span></label>
                        <?php if ($cardsOn): ?><label class="is-cards"><input type="radio" name="format" value="cards"><span><b>На карты</b><small>Тренировка</small></span></label><?php endif; ?>
                    </fieldset>
                    <fieldset class="lb-choice is-chips"><legend>Ставка, монет</legend>
                        <?php foreach (AI_TABLE_FEES as $fee): ?>
                        <label><input type="radio" name="entry_fee" value="<?= $fee ?>"<?= $fee === ((int)$user['coins'] >= 100 ? 100 : 0) ? ' checked' : '' ?><?= $fee > (int)$user['coins'] ? ' disabled' : '' ?>><span><?= $fee === 0 ? '<span class="cl-long">На интерес</span><span class="cl-short">0</span>' : $fmt($fee) ?></span></label>
                        <?php endforeach; ?>
                    </fieldset>
                    <button class="cl-btn is-primary is-lg is-glow is-block" type="submit"><?= game_icon('dice') ?><span>Играть с ИИ</span></button>
                    <p class="lb-ai-note" data-ai-note></p>
                </form>
            </section>
            <?php endif; ?>

            <?php if (spectators_enabled()): ?>
            <section class="wt-live" data-live hidden aria-label="Сейчас играют">
                <div class="wt-head"><h2>Сейчас играют</h2><a href="<?= e(app_url('/watch.php')) ?>" data-live-all>Все партии</a></div>
                <div class="wt-list" data-live-list></div>
            </section>
            <?php endif; ?>
        </div>

        <aside class="lb-side">
            <section class="lb-today" aria-label="Сегодня">
                <?php if ($cardsOn): ?>
                <a class="lb-tile<?= $heroPack ? ' is-hot' : '' ?>" style="--tone:#c084fc" href="<?= e(app_url('/collection.php')) ?>">
                    <span class="lb-tile-icon"><?= game_icon($heroPack ? 'gift' : 'cards') ?></span>
                    <b><?= $heroPack ? 'Пак ждёт вас' : 'Герои ' . $ownedCount . '/' . $cardTotal ?></b>
                    <small><?= e($packSub) ?></small>
                </a>
                <?php endif; ?>
                <a class="lb-tile<?= $taskReady > 0 ? ' is-hot' : '' ?>" style="--tone:#22d3ee" href="<?= e(app_url('/missions.php')) ?>" data-feature-notice="missions">
                    <span class="lb-tile-icon is-ring" style="--p:<?= $taskPercent ?>"><?= game_icon('missions') ?></span>
                    <b><?= $taskReady > 0 ? 'Заберите награду' : 'Задания дня' ?></b>
                    <small>Готово <?= $taskDone ?> из <?= count($tasks) ?></small>
                    <?php if ($missionNoticeCount > 0): ?><span class="feature-notice-badge"><?= min(99, $missionNoticeCount) ?></span><?php endif; ?>
                </a>
                <a class="lb-tile<?= $tRow['hot'] ? ' is-hot' : '' ?>" style="--tone:#f5a524" href="<?= e(app_url($tRow['url'])) ?>" data-feature-notice="tournament">
                    <span class="lb-tile-icon"><?= game_icon('trophy') ?></span>
                    <?php if ($tRow['tag'] !== ''): ?><span class="cl-tag is-<?= e($tRow['tag']) ?>"><?= e($tRow['tag_text']) ?></span><?php endif; ?>
                    <b><?= e((string)$tRow['title']) ?></b>
                    <small><?= e((string)$tRow['sub']) ?></small>
                    <?php if ($tournamentNoticeCount > 0): ?><span class="feature-notice-badge"><?= min(99, $tournamentNoticeCount) ?></span><?php endif; ?>
                </a>
                <a class="lb-tile league-<?= e((string)$league['class']) ?>" style="--tone:var(--ring, #f472b6)" href="<?= e(app_url('/leagues.php')) ?>" data-feature-notice="leagues">
                    <span class="lb-tile-icon"><?= game_icon('league') ?></span>
                    <b><?= e((string)$league['name']) ?></b>
                    <small><?= !empty($league['next']) ? 'До следующей ' . $fmt(max(0, (int)$league['next']['min'] - (int)$user['rating'])) : 'Рейтинг ' . $fmt((int)$user['rating']) ?></small>
                    <?php if ($leagueNoticeCount > 0): ?><span class="feature-notice-badge"><?= min(99, $leagueNoticeCount) ?></span><?php endif; ?>
                </a>
            </section>

            <?php if (referral_enabled()): ?>
            <button class="iv-row" type="button" data-invite-open>
                <span class="iv-row-icon"><?= game_icon('gift') ?></span>
                <span class="iv-row-copy"><b>Позовите друга</b><small>+<?= referral_packs() ?> <?= e(hero_packs_word(referral_packs())) ?> карточек вам</small></span>
                <?= game_icon('chevron') ?>
            </button>
            <?php endif; ?>

            <?php if (setting('lobby_chat_enabled', '1') === '1'): ?>
            <section class="cl-card cl-chat" id="clubChat">
                <div class="cl-card-head"><h2>Чат клуба</h2></div>
                <div id="chatMessages" class="cl-chat-stream chat-messages"><div class="cl-chat-empty">Загружаем сообщения…</div></div>
                <form id="chatForm" class="cl-chat-form">
                    <input id="chatInput" class="cl-input" maxlength="300" placeholder="Сообщение…" autocomplete="off" aria-label="Сообщение в чат клуба">
                    <button class="cl-btn is-primary" type="submit" aria-label="Отправить"><?= game_icon('arrow') ?></button>
                </form>
            </section>
            <?php endif; ?>
        </aside>
    </div>
</div>

<div class="cl-modal" id="createModal" hidden role="dialog" aria-modal="true" aria-labelledby="createTitle">
    <div class="cl-modal-card lb-create">
        <button class="cl-modal-close" type="button" data-close-create aria-label="Закрыть">×</button>
        <h2 id="createTitle">Новый стол</h2>
        <form id="createRoomForm" class="cl-form">
            <?php if ($cardsOn): ?>
            <fieldset class="lb-choice is-tiles"><legend class="cl-sr">На что играем</legend>
                <label><input type="radio" name="kind" value="coins" checked><span><?= game_icon('coins') ?><b>На монеты</b><small>От двух до четырёх игроков</small></span></label>
                <label class="is-cards"><input type="radio" name="kind" value="cards"><span><?= game_icon('cards') ?><b>Бой на карты</b><small>Один на один, колода до <?= hero_deck_max() ?> карт</small></span></label>
            </fieldset>
            <?php endif; ?>
            <div class="cl-form-row" data-coins-only>
                <fieldset class="lb-choice is-chips"><legend>Игроков</legend>
                    <?php foreach ([2, 3, 4] as $n): ?><label><input type="radio" name="max_players" value="<?= $n ?>"<?= $n === 2 ? ' checked' : '' ?>><span><?= $n ?></span></label><?php endforeach; ?>
                </fieldset>
                <fieldset class="lb-choice is-chips"><legend>Раундов</legend>
                    <label><input type="radio" name="total_rounds" value="12" checked><span>12</span></label>
                    <label><input type="radio" name="total_rounds" value="6"><span>6</span></label>
                </fieldset>
            </div>
            <?php if ($cardsOn): ?><p class="lb-create-note" data-cards-only hidden><?= game_icon('warning') ?><span>Победитель забирает <?= hero_loss_cards() ?> <?= hero_loss_cards() === 1 ? 'карту' : hero_cards_word(hero_loss_cards()) ?> из колоды проигравшего и весь банк монет. Партия полная, 12 раундов.</span></p><?php endif; ?>
            <fieldset class="lb-choice is-chips"><legend>Ставка с каждого, монет</legend>
                <?php foreach ([0, 100, 250, 500] as $fee): ?><label><input type="radio" name="fee_preset" value="<?= $fee ?>"<?= $fee === 100 ? ' checked' : '' ?>><span><?= $fee === 0 ? '<span class="cl-long">Без ставки</span><span class="cl-short">0</span>' : $fmt($fee) ?></span></label><?php endforeach; ?>
                <label class="lb-custom"><span class="cl-sr">Своя ставка</span><input class="cl-input" name="entry_fee" type="number" min="0" max="1000000" value="100" required inputmode="numeric" aria-label="Своя ставка, монет"></label>
            </fieldset>
            <label class="cl-field">Название стола<input class="cl-input" name="name" minlength="3" maxlength="60" value="Стол <?= e($user['username']) ?>" required></label>
            <button class="cl-btn is-primary is-lg is-glow is-block" type="submit" data-create-submit>Создать стол</button>
        </form>
    </div>
</div>
<script src="<?= e(asset_url('/assets/js/cards.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/deck.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/dice3d.js')) ?>"></script>
<script type="application/json" id="myDice"><?= json_encode(active_dice_skin_for_user((int)$user['id']), JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<script src="<?= e(asset_url('/assets/js/watch.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/invite.js')) ?>"></script>
<script src="<?= e(asset_url('/assets/js/lobby.js')) ?>"></script>
<script type="application/json" id="guideData"><?= json_encode($guide, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<script src="<?= e(asset_url('/assets/js/tutorial.js')) ?>"></script>
<?php if ($showGuide): ?><script>(window.PokerLoader?.done || Promise.resolve()).then(() => window.PokerGuide?.open({first: <?= (int)($user['tutorial_seen'] ?? 1) === 0 ? 'true' : 'false' ?>}));</script><?php endif; ?>
<?php render_footer(); ?>
