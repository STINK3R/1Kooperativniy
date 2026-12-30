(() => {
  'use strict';

  const root = document.querySelector('[data-game]');
  if (!root) return;

  const roomId = Number(root.dataset.roomId || 0);
  const userId = Number(root.dataset.userId || 0);
  // Зритель: видит стол и чат, болеет, но ничего на столе не нажимает
  const spectator = root.dataset.spectator === '1';
  const leavePenaltyPercent = Number(root.dataset.leavePenalty || 50);
  const turnDisplaySeconds = Math.max(10, Number(root.dataset.turnDisplaySeconds || 30));
  const tableMusicAvailable = root.dataset.tableMusicEnabled !== '0';
  const tableMusicVolume = Math.max(0, Math.min(1, Number(root.dataset.tableMusicVolume || 22) / 100));
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const base = window.APP_BASE || '';
  const formatNumber = value => Number(value || 0).toLocaleString('ru-RU');
  const iconSvg = name => `<svg class="game-icon" aria-hidden="true"><use href="${base}/assets/icons.svg#icon-${name}"></use></svg>`;
  const $ = selector => document.querySelector(selector);
  const $$ = selector => Array.from(document.querySelectorAll(selector));

  const comboDescriptions = {
    poker: 'Пять одинаковых костей · 50 очков',
    four_kind: 'Ровно четыре одинаковые · сумма всех костей',
    full_house: 'Три одинаковые и две одинаковые · сумма всех костей',
    large_straight: 'Пять номиналов подряд · 30 очков',
    small_straight: 'Четыре номинала подряд · 25 очков',
    chance:'Любые пять костей · сумма всех костей',
    ones:'Строка школы для единиц',twos:'Строка школы для двоек',threes:'Строка школы для троек',fours:'Строка школы для четвёрок',fives:'Строка школы для пятёрок',sixes:'Строка школы для шестёрок'
  };

  let held=[false,false,false,false,false];
  let selectedCategory='';
  let selectedOutcome='positive';
  let heldDirty = false;
  let currentTurnKey = '';
  let lastState = null;
  let resultShown = false;
  let lastChatId = 0;
  let chatInitialized = false;
  // Private mode / blocked storage must not take the whole game script down with it.
  const readStorage = (key) => { try { return localStorage.getItem(key); } catch (_) { return null; } };
  const writeStorage = (key, value) => { try { localStorage.setItem(key, value); } catch (_) {} };
  let soundEnabled = readStorage('pokerwars_room_chat_sound') !== 'off';
  // Игрок может скрыть зрителей: счётчик, реакции и их сообщения
  let fansHidden = !spectator && readStorage('pokerwars_hide_fans') === 'on';
  let musicEnabled = tableMusicAvailable && readStorage('pokerwars_table_music_v2') !== 'off';
  let audioContext = null;
  let musicGestureBound = false;
  let serverClockOffsetMs = 0;
  let turnDeadlineMs = 0;
  let timeoutRefreshPending = false;
  let lastStateSignature = '';
  let lastChatSignature = '';
  let stateRequest = null;
  let chatRequest = null;
  let turnVisualStartedAt = Date.now();
  let toastTimer = 0;
  const tableFx = window.TableFx || null;
  let lastRemoteRoll = null;   // null — стол ещё не рисовали: на старте чужой бросок не «переигрываем»
  let remoteRoll = null;
  let seenScoreKeys = new Set();
  let celebrationQueue = [];
  let celebrationVisible = false;
  let celebrationTimer = 0;
  let celebrationReady = false;
  // Пауза между ходами: бросок закрыт, пока карточку прошлого хода не закроют все игроки или не
  // кончится время. {id, until, seen, sent}
  let hold = null;
  let holdTimer = 0;
  let stopStatePolling = null;
  let stopChatPolling = null;
  // Поток мгновенных обновлений стола (см. liveConnect ниже)
  let liveSource = null;
  let liveToken = '';
  let liveOk = false;
  let liveRetryTimer = 0;
  let turnRingTimer = 0;
  let connectionLost = false;
  let gifCatalog = null;

  async function api(url, options = {}) {
    const response = await fetch(base + url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrf,
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({ok: false, error: 'Сервер вернул неверный JSON.'}));
    if (!response.ok || !data.ok) throw Object.assign(new Error(data.error || 'Ошибка запроса.'), {hold: data.hold || null});
    return data;
  }

  const askConfirm = (message, options) => window.PokerUI ? window.PokerUI.confirm(message, options) : Promise.resolve(window.confirm(message));

  function showToast(message, type = 'info') {
    let toast = document.getElementById('pwGameToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'pwGameToast';
      toast.className = 'gt-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      toast.innerHTML = '<span></span><b></b>';
      document.body.appendChild(toast);
    }
    toast.className = `gt-toast is-${type}`;
    toast.querySelector('span').innerHTML = iconSvg(type === 'error' ? 'warning' : type === 'success' ? 'trophy' : 'dice');
    toast.querySelector('b').textContent = message;
    requestAnimationFrame(() => toast.classList.add('show'));
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 4200);
  }


  function scoreEntryKey(score) {
    return [score.user_id, score.round_no, score.category_key || score.combination_name || '', score.points, score.created_at || ''].join('|');
  }

  function sortedScores(scores) {
    return [...(scores || [])].sort((a, b) => {
      const dateA = Date.parse(String(a.created_at || '').replace(' ', 'T')) || 0;
      const dateB = Date.parse(String(b.created_at || '').replace(' ', 'T')) || 0;
      return dateA - dateB || Number(a.round_no) - Number(b.round_no) || Number(a.user_id) - Number(b.user_id);
    });
  }

  function celebrationTier(score) {
    const key = String(score?.category_key || '');
    if (key === 'poker') return 'high';
    if (['four_kind', 'full_house', 'large_straight', 'small_straight'].includes(key)) return 'medium';
    return 'simple';
  }

  function celebrationLabel(score) {
    const tier = celebrationTier(score);
    if (tier === 'high') return 'Легендарная комбинация';
    if (tier === 'medium') return 'Сильная комбинация';
    return 'Комбинация записана';
  }

  function buildCelebrationBreakdown(score) {
    const key = String(score.category_key || '');
    const dice = Array.isArray(score.dice) ? score.dice.map(Number).filter(value => value >= 1 && value <= 6) : [];
    const points = Number(score.points || 0);
    const faceMap = {ones: 1, twos: 2, threes: 3, fours: 4, fives: 5, sixes: 6};

    if (faceMap[key]) {
      const face = faceMap[key];
      const count = dice.filter(value => value === face).length;
      if (count >= 3) {
        const extras = Math.max(0, count - 3);
        return `${extras ? Array.from({length: extras}, () => String(face)).join(' + ') : '0'} = ${points}`;
      }
      const misses = Math.max(0, 3 - count);
      return `${misses ? Array.from({length: misses}, () => `-${face}`).join(' ') : '0'} = ${points}`;
    }

    if (key === 'four_kind' || key === 'full_house' || key === 'chance') {
      return `${dice.join(' + ') || '0'} = ${points}`;
    }

    if (key === 'poker' || key === 'large_straight' || key === 'small_straight') {
      return `${points} = ${points}`;
    }

    return `${dice.join(' + ') || points || 0} = ${points}`;
  }

  // Whose reaction is this? Selections now arrive tagged with a user id, so a bot
  // draws from its own packs instead of borrowing the local player's set — which is
  // why every opponent used to react with the same art.
  function reactionPools(data, outcome, self, actorId) {
    const items = Array.isArray(data?.combo_gif_items) ? data.combo_gif_items : [];
    const selections = Array.isArray(data?.gif_selections) ? data.gif_selections : [];
    const owner = Number(actorId) || 0;
    const selected = new Map();
    selections.forEach(item => {
      if (String(item.outcome) !== outcome) return;
      if (owner && Number(item.user_id) !== owner) return;
      selected.set(Number(item.item_id), Math.max(1, Math.min(5, Number(item.weight || 3))));
    });
    if (!selected.size) {
      const fallback = items.filter(item => Number(item.price_dice || 0) === 0).slice(0, 2);
      fallback.forEach((item, index) => selected.set(Number(item.id), index === 0 ? 1 : 2));
    }
    const field = `${outcome === 'negative' ? 'negative' : 'positive'}_${self ? 'self' : 'opponent'}`;
    return items.map(item => {
      const path = String(item?.[field] || '');
      if (!path || !selected.has(Number(item.id))) return null;
      const weight = selected.get(Number(item.id));
      // 1 = very often, 5 = very rarely. Convert to an inverse weight.
      return {path, chance: 6 - weight};
    }).filter(Boolean);
  }

  function pickReactionGif(data, outcome, self, actorId) {
    const pool = reactionPools(data, outcome, self, actorId);
    if (!pool.length) return '';
    const total = pool.reduce((sum, item) => sum + item.chance, 0);
    let roll = Math.random() * total;
    for (const item of pool) {
      roll -= item.chance;
      if (roll <= 0) return item.path;
    }
    return pool[pool.length - 1].path;
  }

  // Without warming the cache the overlay shows an empty frame for most of its life on
  // a phone. But the art runs to megabytes a file and the catalogue now carries every
  // player's packs, so warming all four variants of everything would pull tens of
  // megabytes: only the pictures that can actually be drawn at this table are fetched —
  // the selected items, each in the single variant that will be shown.
  const preloadedReactions = new Set();
  function preloadReactionArt(data) {
    const items = Array.isArray(data?.combo_gif_items) ? data.combo_gif_items : [];
    const selections = Array.isArray(data?.gif_selections) ? data.gif_selections : [];
    if (!items.length) return;
    const byId = new Map(items.map(item => [Number(item.id), item]));
    const wanted = new Set();
    selections.forEach(selection => {
      const item = byId.get(Number(selection.item_id));
      if (!item) return;
      const outcome = String(selection.outcome) === 'negative' ? 'negative' : 'positive';
      const side = Number(selection.user_id) === userId ? 'self' : 'opponent';
      const path = String(item[`${outcome}_${side}`] || '');
      if (path) wanted.add(path);
    });
    // Anyone without a selection falls back to the free pack, so keep that warm too.
    items.filter(item => Number(item.price_dice || 0) === 0).slice(0, 2).forEach(item => {
      ['positive_self', 'positive_opponent', 'negative_self', 'negative_opponent'].forEach(field => {
        const path = String(item?.[field] || '');
        if (path) wanted.add(path);
      });
    });
    wanted.forEach(path => {
      if (preloadedReactions.has(path)) return;
      preloadedReactions.add(path);
      const image = new Image();
      image.decoding = 'async';
      image.src = base + path;
    });
  }

  // Upstream also showed a reaction after every single roll (#rollReactionOverlay), which meant
  // three GIFs per turn on top of the one that matters. Removed on purpose: the reaction now
  // plays once, when a combination is recorded and the turn passes — see showNextCelebration().
  // The matching server-side hold after a roll was dropped in api/game_roll.php as well.

  function hideCelebration() {
    const overlay = $('#comboCelebrateOverlay');
    const card = overlay?.querySelector('.gt-celebrate-card');
    if (!overlay) return;
    window.clearTimeout(celebrationTimer);
    celebrationVisible = false;
    overlay.classList.remove('is-visible');
    window.setTimeout(() => {
      if (!celebrationVisible) {
        overlay.hidden = true;
        if (card) card.classList.remove('is-tier-high', 'is-tier-medium', 'is-tier-simple', 'is-outcome-negative');
      }
      if (!celebrationVisible && celebrationQueue.length) showNextCelebration();
    }, 320);
    refreshTurn();
    settleHold();
  }

  const onHold = () => Boolean(hold && performance.now() < hold.until);

  function takeHold(next) {
    window.clearTimeout(holdTimer);
    if (!next || !(next.ms > 0)) { hold = null; return; }
    if (hold?.id !== next.id) hold = {id: next.id, sent: false, total: 0};
    hold.until = performance.now() + next.ms;
    hold.total = Math.max(hold.total, next.ms);
    hold.seen = next.seen || [];
    // Время вышло — кнопка открывается сама, не дожидаясь ответа сервера
    holdTimer = window.setTimeout(refreshTurn, next.ms + 30);
  }

  /** Кнопки и подпись хода без перерисовки стола. */
  function refreshTurn() {
    if (!lastState?.room || rollInFlight) return;
    const room = lastState.room, myTurn = room.status === 'playing' && Number(room.current_player_id) === userId;
    renderControls(lastState.turn, myTurn, room.status, lastState.rules);
    renderLuckButton(lastState.turn, myTurn, room.status);
    renderTurnStatus((lastState.players || []).filter(player => !player.left), room, myTurn, lastState.turn);
  }

  /** Карточка прошлого хода закрыта (или её тут не было): сообщаем, что нас ждать не нужно. */
  async function settleHold() {
    if (spectator || !onHold() || hold.sent || celebrationVisible || celebrationQueue.length) return;
    const mine = hold;
    mine.sent = true;
    try {
      const data = await api('/api/turn_seen.php', {method: 'POST', body: JSON.stringify({room_id: roomId, hold: mine.id})});
      if (!data.released || hold !== mine) return;
      hold = null;
      window.clearTimeout(holdTimer);
      refreshTurn();
      if (!rollInFlight) loadState();
    } catch (_) { /* не дошло — пауза кончится по времени */ }
  }

  // The reaction covers only the table, never the whole screen, and any tap on it
  // (or Escape) puts the table back.
  $('#comboCelebrateOverlay')?.addEventListener('click', () => {
    if (celebrationVisible) hideCelebration();
  });

  function showNextCelebration() {
    if (celebrationVisible || !celebrationQueue.length) return;
    const score = celebrationQueue.shift();
    const overlay = $('#comboCelebrateOverlay');
    const card = overlay?.querySelector('.gt-celebrate-card');
    const name = $('#celebrateComboName');
    const formula = $('#celebrateComboFormula');
    const total = $('#celebrateComboTotal');
    const owner = $('#celebrateOwner');
    const gif = $('#celebrateComboGif');
    if (!overlay || !card || !name || !formula || !total || !owner) return;

    const tier = celebrationTier(score);
    // The outcome used to come from result_mode alone, which is only set when a
    // combination is crossed out — so a score of minus five in the school stage
    // celebrated like a win, and the losing reactions never showed until the second
    // half of the match. The points decide it now, and what a zero means depends on
    // the stage: in the school par is zero ("3 единицы = 0"), so meeting the norm is
    // a success and only going under is a loss; in the poker half a zero means the
    // combination was not made at all.
    const scored = Number(score.points || 0);
    const failed = String(score.result_mode || '') === 'negative'
      || (String(score.stage || '') === 'school' ? scored < 0 : scored <= 0);
    const outcome = failed ? 'negative' : 'positive';
    const gifPath = pickReactionGif(lastState, outcome, Number(score.user_id) === userId, Number(score.user_id));
    const label = tier === 'simple' ? '' : ` · ${celebrationLabel(score).toLowerCase()}`;
    owner.textContent = (Number(score.user_id) === userId ? 'Ваш ход' : (score.player_name || 'Игрок')) + label;
    name.textContent = String(score.combination_name || 'Комбинация');
    formula.textContent = buildCelebrationBreakdown(score).replace(/-/g, '\u2212');
    total.textContent = `${Number(score.points || 0) > 0 ? '+' : ''}${formatNumber(score.points || 0).replace('-', '\u2212')}`;
    if (gif) { if (gifPath) { gif.src = base + gifPath; gif.hidden = false; } else gif.hidden = true; }
    const stage = gif?.parentElement;
    card.classList.remove('is-tier-high', 'is-tier-medium', 'is-tier-simple');
    card.classList.toggle('is-outcome-negative', outcome === 'negative');
    card.classList.add(`is-tier-${tier}`);
    celebrationVisible = true;
    // Two seconds longer than upstream, by request: this is now the only reaction in a turn,
    // so it has to stay readable while the move passes to the opponent. The server holds the
    // table for the same stretch — see turn_handover_delay_seconds() in includes/game_logic.php.
    // Полёт очков идёт в счёт той же паузы, чтобы не задерживать следующий ход.
    const duration = (tier === 'high' ? 6300 : tier === 'medium' ? 5600 : 5000) - (score.flight ? score.flight + 80 : 0);
    const asked = performance.now();
    const open = () => {
      if (!celebrationVisible) return;
      overlay.hidden = false;
      requestAnimationFrame(() => overlay.classList.add('is-visible'));
      try { playCelebrationSound(score); } catch (_) {}
      if (stage && gifPath) {
        // Рамка — по размеру гифки, без чёрных полей. Не успела загрузиться — проявится в рамке сама
        const loaded = gif.complete && gif.naturalWidth > 0;
        stage.style.setProperty('--gif-ratio', loaded ? String(gif.naturalWidth / gif.naturalHeight) : '1.4');
        stage.classList.toggle('is-loading', !loaded);
        if (!loaded) gif.addEventListener('load', () => stage.classList.remove('is-loading'), {once: true});
      }
      tableFx?.celebrate(card, {points: scored, tier, positive: outcome === 'positive'});
      celebrationTimer = window.setTimeout(() => hideCelebration(), duration - (performance.now() - asked));
    };
    // Гифки загружены заранее; если нет — ждём недолго, чтобы карточка не открылась пустой
    if (gif && gifPath && !(gif.complete && gif.naturalWidth > 0)) {
      Promise.race([
        new Promise(resolve => ['load', 'error'].forEach(type => gif.addEventListener(type, resolve, {once: true}))),
        new Promise(resolve => window.setTimeout(resolve, 500)),
      ]).then(open);
    } else open();
  }

  function captureNewCelebrations(players, scores) {
    const ordered = sortedScores(scores);
    if (!celebrationReady) {
      ordered.forEach(score => seenScoreKeys.add(scoreEntryKey(score)));
      celebrationReady = true;
      return;
    }

    const playerMap = new Map((players || []).map(player => [Number(player.user_id), player]));
    const fresh = [];
    ordered.forEach(score => {
      const key = scoreEntryKey(score);
      if (seenScoreKeys.has(key)) return;
      seenScoreKeys.add(key);
      fresh.push({...score, player_name: playerMap.get(Number(score.user_id))?.username || 'Игрок'});
    });
    if (!fresh.length) return;
    // While the tab is in the background nothing is worth queueing: on return the player would
    // have to sit through a chain of stale, unskippable celebrations before they could play.
    if (document.hidden) return;
    // Очки летят от костей к счёту игрока, следом открывается карточка комбинации
    let flight = 0;
    scoreFlights = fresh.length;
    if (tableFx) fresh.forEach(score => {
      const player = playerMap.get(Number(score.user_id));
      if (!player) return;
      const to = Number(player.total_score || 0), points = Number(score.points || 0);
      flight = Math.max(flight, tableFx.flyScore({userId: Number(score.user_id), points, from: to - points, to}));
    });
    // Партия закончилась: дальше сразу итог, карточка только мелькнула бы под ним
    if (lastState && lastState.room?.status !== 'playing') return;
    celebrationQueue.push(...fresh.map(score => ({...score, flight})));
    if (celebrationQueue.length > 2) celebrationQueue = celebrationQueue.slice(-2);
    window.setTimeout(showNextCelebration, flight ? flight + 80 : 0);
  }

  let rollInFlight = false;
  // Стол открываем, когда на нём уже всё стоит: загрузчик ждёт первое состояние партии
  let tableDrawn = () => {};
  window.PokerLoader?.hold('table', new Promise(resolve => { tableDrawn = resolve; }));
  async function loadState() {
    if (stateRequest) stateRequest.abort();
    const controller = new AbortController();
    stateRequest = controller;
    try {
      // The reaction catalogue is static for the whole match: ask for it once, then keep it.
      const wantsCatalog = !gifCatalog;
      const response = await fetch(base + '/api/game_state.php?room_id=' + roomId + (wantsCatalog ? '&gifs=1' : ''), {
        cache: 'no-store',
        signal: controller.signal
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw Object.assign(new Error(data.error || 'Не удалось загрузить игровой стол.'), {status: response.status});
      if (data.gif_catalog_sent) {
        gifCatalog = {combo_gif_items: data.combo_gif_items || [], gif_selections: data.gif_selections || []};
        preloadReactionArt(gifCatalog);
      }
      if (gifCatalog) {
        data.combo_gif_items = gifCatalog.combo_gif_items;
        data.gif_selections = gifCatalog.gif_selections;
      }
      // Ответ пришёл посреди своего броска: стол дорисует doRoll, когда кости упадут
      if (rollInFlight) return;
      lastState = data;
      const wasHeld = onHold();
      takeHold(data.hold);
      if (data.live && !['finished', 'cancelled'].includes(data.room?.status)) liveConnect(data.live);
      if (data.build && window.APP_BUILD && data.build !== window.APP_BUILD) renewWhenQuiet(data.build);
      if (data.server_time) serverClockOffsetMs = Date.parse(data.server_time) - Date.now();
      turnDeadlineMs = data.turn?.deadline_at ? Date.parse(data.turn.deadline_at) : 0;
      const signatureTurn = data.turn ? {...data.turn} : null;
      if (signatureTurn) delete signatureTurn.remaining_seconds;
      // hero_cards и tournament тоже в подписи: смена удачи или сбора на матч должна перерисовать стол
      const signature = JSON.stringify([data.room,data.players,data.scores,signatureTurn,data.rules,data.winner_ids,data.my_abandonment_reward,data.hero_cards,data.tournament]);
      if (connectionLost) {
        // The link is back: drop the warning even when the table itself has not changed.
        connectionLost = false;
        document.body.classList.remove('is-offline');
        lastStateSignature = '';
      }
      // Болельщики меняются часто: обновляем их отдельно, стол из-за них не перерисовываем
      if (signature === lastStateSignature) { if (wasHeld !== onHold()) refreshTurn(); settleHold(); renderFans(data); return; }
      lastStateSignature = signature;
      render(data);
      renderFans(data);
      settleHold();
    } catch (error) {
      if (error.name === 'AbortError') return;
      // Зрителю закрыли доступ (блокировка, выключили просмотр): возвращаем к списку партий
      if (spectator && error.status === 403) { window.PokerUI?.flashNext?.(error.message, 'info'); window.PokerGo(root.dataset.back || base + '/lobby.php'); return; }
      connectionLost = true;
      document.body.classList.add('is-offline');
      const status = $('#turnStatus');
      if (status) status.textContent = 'Нет связи с сервером. Пытаемся восстановить соединение…';
    } finally {
      if (stateRequest === controller) stateRequest = null;
      tableDrawn();
    }
  }
  let renewTimer = 0;
  /**
   * Игру обновили, пока стол был открыт: здесь остались старые анимации, а сервер уже новый.
   * Перезагружаем страницу сами, один раз на выпуск и только когда игрок ничего не делает:
   * ход чужой, окон и анимаций нет, сообщение не набирают. Партия хранится на сервере.
   */
  function renewWhenQuiet(build) {
    const key = 'pw_renewed_' + build;
    try { if (renewTimer || sessionStorage.getItem(key)) return; } catch (_) { return; }
    const quiet = () => {
      const room = lastState?.room;
      const waiting = room?.status === 'waiting' || (room?.status === 'playing' && Number(room.current_player_id) !== userId);
      return waiting && !rollInFlight && !remoteRoll && !resultShown && !heldDirty && !connectionLost
        && !$('#roomChatInput')?.value
        && !document.querySelector('.fx-stage, .fx-luck, .dkb-sheet, .dk-luck-pop, [role="alertdialog"], .gt-modal:not([hidden])');
    };
    // Не у всех сразу: на сервер в минуту обновления и так приходит много запросов
    renewTimer = window.setTimeout(function attempt() {
      if (!quiet()) { renewTimer = window.setTimeout(attempt, 1500); return; }
      try { sessionStorage.setItem(key, '1'); } catch (_) { return; }
      window.PokerGo();
    }, 4000 + Math.random() * 6000);
  }

  const maxPlayers = Math.max(2, Math.min(4, Number(root.dataset.maxPlayers || 2)));
  const categoryLabels = {ones:'Единицы',twos:'Двойки',threes:'Тройки',fours:'Четвёрки',fives:'Пятёрки',sixes:'Шестёрки',poker:'Покер',four_kind:'Каре',full_house:'Фул-хаус',large_straight:'Длинный стрит',small_straight:'Короткий стрит',chance:'Любая'};
  // A real minus sign: the hyphen from toLocaleString() reads as a dash next to big digits.
  const num = value => formatNumber(value).replace('-', '\u2212');
  const signed = value => `${Number(value) > 0 ? '+' : ''}${num(value)}`;
  const initialOf = name => String(name || '?').trim().charAt(0).toUpperCase() || '?';
  /** Буква ника, а поверх — аватар RefSale; не загрузился — останется буква. */
  const faceOf = player => escapeHtml(initialOf(player.username)) + (player.avatar ? `<img src="${escapeHtml(player.avatar)}" alt="" decoding="async" onerror="this.remove()">` : '');

  let heroState = null;
  let tournament = null;
  let tnTimer = 0;
  /** Комбинации своей колоды и их сила: {ones: 46, …} */
  let heroCombos = new Map();
  let battleKey = '';
  let collectorAtStart = null;
  let heroResultKey = '';
  let heroResultPlayed = false;

  /** Дуэль колод: один раз на стол, когда оба поставили карты и партия идёт. */
  function maybeShowDuel(room, players) {
    const fxApi = window.PokerCards;
    const mine = heroState?.mine;
    const other = (heroState?.others || [])[0];
    if (!fxApi?.duel || room.status !== 'playing' || !mine?.cards?.length || !other) return;
    const key = 'pw_duel_' + roomId;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (_) { return; }
    const rival = players.find(player => Number(player.user_id) === Number(other.user_id));
    (window.PokerLoader?.done || Promise.resolve()).then(() => fxApi.duel({
      mine: mine.cards,
      mineLabel: 'Ваша колода',
      otherCount: Number(other.count),
      otherLabel: rival?.username || 'Соперник',
      loss: Number(heroState.loss || 2),
      training: Boolean(heroState.training),
    }));
  }

  /**
   * Тренировка с ИИ: он тоже применяет удачу, но кнопку не нажимает. По счётчику
   * видно, что она сыграла; говорим об этом, когда его кости уже упали.
   */
  let rivalLuck = null, rivalLuckNote = '';
  function noteRivalLuck(players) {
    const other = heroState?.training ? (heroState.others || [])[0] : null;
    if (!other || other.luck_used === undefined) return;
    const now = Number(other.luck_used);
    if (rivalLuck !== null && now > rivalLuck) {
      const name = players.find(player => Number(player.user_id) === Number(other.user_id))?.username || 'ИИ';
      rivalLuckNote = `${name} применяет удачу: остался лучший бросок.`;
    }
    rivalLuck = now;
  }
  function sayRivalLuck() {
    if (!rivalLuckNote) return;
    showToast(rivalLuckNote, 'info');
    rivalLuckNote = '';
  }

  function render(data) {
    const {room,players,scores,turn,rules}=data;
    const activePlayers = players.filter(player => !player.left);
    const myTurn = room.status === 'playing' && Number(room.current_player_id) === userId;
    const currentPlayer = players.find(player => Number(player.user_id) === Number(room.current_player_id));
    // Чужой бросок (человек или бот) виден таким же, как свой
    const remoteRolls = room.status === 'playing' && turn && Number(turn.user_id) !== userId ? Number(turn.rolls_used || 0) : 0;
    const remoteKey = remoteRolls > 0 ? `${turn.user_id}-${room.current_round}-${remoteRolls}` : '';
    const remoteRolled = Boolean(remoteKey && lastRemoteRoll !== null && remoteKey !== lastRemoteRoll);
    lastRemoteRoll = remoteKey;
    const turnKey = turn ? `${turn.user_id}-${room.current_round}` : `${room.status}-${room.current_round}-${room.current_player_id || 0}`;

    if (turnKey !== currentTurnKey) {
      if (remoteRoll) { remoteRoll.cancel(); remoteRoll = null; }
      currentTurnKey = turnKey;
      turnVisualStartedAt = Date.now();
      timeoutRefreshPending = false;
      if(!heldDirty) held=turn?.held?.slice(0,5)||[false,false,false,false,false];
      selectedCategory='';
    }
    if (!myTurn) {
      heldDirty = false;
      held = turn?.held?.slice(0,5) || [false,false,false,false,false];
    }

    setText('#roomName', data.tournament?.title || room.name);
    setText('#roundNo', room.current_round);
    setText('#roundTotal', room.total_rounds || 12);
    setText('#stageName', rules ? (Number(room.current_round) <= 6 ? 'Школа' : 'Комбинации') : 'Клубный формат');
    setText('#potValue', formatNumber(room.pot));
    tournament = data.tournament || null;
    if (tournament) {
      if (tournament.tiebreak) {
        setText('#stageName', `Перебой ${tournament.tiebreak}`);
        setText('#roundNo', room.total_rounds || 12);
      }
      setText('#tnStage', tournament.stage);
      const series = $('#tnSeries');
      if (series) {
        series.hidden = Number(tournament.best_of) !== 3;
        series.innerHTML = tournament.viewer ? `<i>Счёт </i><b>${Number(tournament.wins1)}:${Number(tournament.wins2)}</b>` : `<i>Счёт </i><b>${Number(tournament.wins_me)}:${Number(tournament.wins_rival)}</b>`;
      }
    }
    setText('#activePlayersCount', data.active_count);

    heroState = data.hero_cards || null;
    heroCombos = new Map((heroState?.mine?.status === 'active' && heroState.mine.cards || []).map(card => [card.combo, Number(card.luck || 0)]));
    const meNow = players.find(player => Number(player.user_id) === userId);
    if (collectorAtStart === null && meNow) collectorAtStart = Boolean(meNow.collector);
    maybeShowDuel(room, players);
    noteRivalLuck(players);
    renderSeats(players, room);
    renderBattle(players, room, myTurn);
    renderDiceSkin(players, room);
    renderRoundHud(turn);
    renderDice(turn, myTurn);
    renderCombination(turn, room.status, rules, myTurn, currentPlayer);
    renderControls(turn, myTurn, room.status, rules);
    renderLuckButton(turn, myTurn, room.status);
    renderScoreTable(players, scores, room.total_rounds || 12, rules, data.average_score || 0, room);
    renderMoveHistory(players, scores);
    renderWaitingLayer(data);
    renderTurnStatus(activePlayers, room, myTurn, turn);
    captureNewCelebrations(activePlayers, scores);

    if (remoteRolled) showRemoteRoll(turn, remoteRolls, rules).then(sayRivalLuck);
    else if (!remoteRoll) sayRivalLuck();
    tableFx?.paintSeats();
    if (room.status === 'playing') tableFx?.handover(Number(room.current_player_id || 0), myTurn);
    if (myTurn && !wasMyTurn && turnSeen) playTurnSound();
    wasMyTurn = myTurn; turnSeen = true;

    if ((room.status === 'finished' || room.status === 'cancelled') && !resultShown) {
      resultShown = true;
      // Последние очки должны успеть долететь до счёта, и только потом — итог
      if (scoreFlights) window.setTimeout(() => showResult(data), 1700);
      else showResult(data);
    }
  }
  let wasMyTurn = false, turnSeen = false, scoreFlights = 0;

  async function showRemoteRoll(turn, rollsUsed, rules) {
    const dice = (turn.dice || []).map(Number);
    const heldNow = turn.held || [];
    const indices = [0, 1, 2, 3, 4].filter(index => rollsUsed === 1 || !heldNow[index]);
    const roll = startDiceRoll(indices);
    if (!roll) return;
    remoteRoll = roll;
    await roll.land(dice);
    if (remoteRoll !== roll) return;
    remoteRoll = null;
    roll.done();
    tableFx.combo(dice, {school: rules?.stage === 'school'});
  }

  function setText(selector, value) {
    const element = $(selector);
    if (element) element.textContent = String(value ?? '');
  }

  // Players sit in one row in seat order. Each one is shown once: no separate
  // "active player" card, ranking list or coin stacks repeating the same people.
  function renderSeats(players, room) {
    const box = $('#playerSeats');
    if (!box) return;
    const seated = players.filter(player => !player.left).sort((a, b) => Number(a.seat_no) - Number(b.seat_no));
    const empty = room.status === 'waiting' ? Math.max(0, maxPlayers - seated.length) : 0;
    box.dataset.count = String(seated.length + empty);
    box.innerHTML = '';
    seated.forEach(player => {
      const active = room.status === 'playing' && Number(room.current_player_id) === Number(player.user_id);
      const isSelf = Number(player.user_id) === userId;
      const seat = document.createElement('article');
      seat.className = `gt-seat${active ? ' is-active' : ''}${isSelf ? ' is-self' : ''}${player.is_bot ? ' is-bot' : ''}`;
      seat.dataset.userId = String(player.user_id);
      const tag = active ? (isSelf ? 'Ваш ход' : 'Ходит') : isSelf ? 'Вы' : player.is_bot ? 'Компьютер' : player.collector ? 'Коллекционер' : (player.league?.short || 'Игрок');
      const total = Number(player.total_score || 0);
      seat.innerHTML = `<span class="gt-avatar${player.collector ? ' collector-frame' : ''}" aria-hidden="true" ${player.collector ? 'title="Коллекционер РефСейл"' : ''}>${faceOf(player)}</span><span class="gt-seat-copy"><button class="gt-seat-name player-action-trigger" type="button" aria-haspopup="menu" aria-expanded="false"></button><span class="gt-seat-tag">${escapeHtml(tag)}</span></span><b class="gt-seat-score${total < 0 ? ' is-negative' : ''}" title="Очки">${num(total)}</b>`;
      const name = seat.querySelector('.gt-seat-name');
      name.textContent = player.username;
      name.dataset.playerId = String(player.user_id);
      name.dataset.playerName = player.username;
      name.dataset.mentionTarget = '#roomChatInput';
      applyNicknameStyle(name, player.nickname_style || {primary: player.nickname_color});
      box.appendChild(seat);
    });
    for (let i = 0; i < empty; i += 1) {
      const seat = document.createElement('article');
      seat.className = 'gt-seat is-empty';
      seat.innerHTML = '<span class="gt-avatar" aria-hidden="true">+</span><span class="gt-seat-copy"><span class="gt-seat-tag">Свободное место</span></span>';
      box.appendChild(seat);
    }
    updateTurnRing();
  }

  function renderDiceSkin(players, room) {
    const tray = $('#diceArea');
    if (!tray) return;
    const current = players.find(player => Number(player.user_id) === Number(room.current_player_id))
      || players.find(player => Number(player.user_id) === userId)
      || players[0];
    const skin = current?.dice_skin || {face:'#F3E9D4', pip:'#17130E', edge:'#C8A566', glow:'#DDBA68', material:'classic'};
    tray.style.setProperty('--die-face', skin.face || '#F3E9D4');
    tray.style.setProperty('--die-pip', skin.pip || '#17130E');
    tray.style.setProperty('--die-edge', skin.edge || '#C8A566');
    tray.style.setProperty('--die-glow', skin.glow || '#DDBA68');
    Array.from(tray.classList).filter(name => name.startsWith('material-')).forEach(name => tray.classList.remove(name));
    tray.classList.add('material-' + String(skin.material || 'classic').replace(/[^a-z0-9_-]/gi,''));
    tray.dataset.skinName = skin.name || 'Классические кости';
    players.forEach(player => window.Dice3D?.warm(player.dice_skin));
  }

  function renderRoundHud(turn) {
    const rollsUsed = Number(turn?.rolls_used || 0);
    setText('#rollsLeft', Math.max(0, 3 - rollsUsed));
    $$('.gt-roll-pips i').forEach((dot, index) => dot.classList.toggle('is-used', index < rollsUsed));
  }

  function renderDice(turn, myTurn) {
    queueMicrotask(() => { if (lastState) renderLuckButton(lastState.turn, myTurn, lastState.room?.status); });
    const dice = turn?.dice || [0, 0, 0, 0, 0];
    const rollsUsed = Number(turn?.rolls_used || 0);
    const canHold = Boolean(myTurn && turn && rollsUsed >= 1 && rollsUsed < 3);
    $$('.gt-die').forEach((button, index) => {
      const value = Number(dice[index] || 0);
      const isHeld = Boolean(held[index]);
      button.dataset.value = String(value);
      button.classList.toggle('held', isHeld);
      button.disabled = !canHold;
      button.setAttribute('aria-pressed', isHeld ? 'true' : 'false');
      button.setAttribute('aria-label', `Кость ${index + 1}: ${value || 'ещё не брошена'}${isHeld ? ', оставлена' : ''}`);
    });
    // One quiet line instead of a caption under every die, and only while it helps:
    // the first holdable roll of a turn, before anything is held.
    const hint = $('#diceHint');
    if (hint) hint.hidden = !(canHold && rollsUsed === 1 && !held.some(Boolean));
  }

  function categoryPoints(category, rules, rollsUsed) {
    const points = Number(category.points || 0);
    if (category.played) return {text: num(points), tone: points < 0 ? 'is-minus' : ''};
    if (rollsUsed < 1) return {text: '—', tone: ''};
    if (rules?.stage === 'school') return {text: signed(points), tone: points > 0 ? 'is-plus' : points < 0 ? 'is-minus' : 'is-even'};
    return category.valid ? {text: signed(points), tone: 'is-plus'} : {text: '0', tone: ''};
  }

  function renderCombination(turn, roomStatus, rules, myTurn, currentPlayer) {
    const categories = Array.isArray(rules?.categories) ? rules.categories : [];
    const available = categories.filter(item => !item.played);
    const rollsUsed = Number(turn?.rolls_used || 0);
    if (available.length && (!selectedCategory || !available.some(item => item.key === selectedCategory))) {
      const valid = available.find(item => item.valid);
      selectedCategory = (valid || available[0]).key;
    }
    if (!available.length) selectedCategory = '';
    const selected = available.find(item => item.key === selectedCategory) || null;
    const playedCount = categories.filter(item => item.played).length;
    const school = rules?.stage === 'school';
    const owner = !myTurn && currentPlayer ? ` · ${currentPlayer.username}` : '';
    setText('#categoriesTitle', (rules ? (rules.stage === 'tiebreak' ? 'Перебой' : school ? 'Школа' : 'Комбинации') : 'Комбинация') + owner);
    setText('#categoriesProgress', categories.length ? `сыграно ${playedCount} из ${categories.length}` : '');
    setText('#comboDescription', selected && myTurn ? (selected.description || comboDescriptions[selected.key] || '') : '');

    const list = $('#categoryList');
    if (!list) return;
    list.innerHTML = '';
    if (!categories.length) {
      const text = roomStatus === 'waiting' ? 'Строки таблицы появятся после старта партии' : roomStatus === 'playing' ? 'Загружаем строки таблицы…' : 'Партия завершена';
      list.innerHTML = `<li class="is-placeholder">${escapeHtml(text)}</li>`;
      return;
    }
    const fragment = document.createDocumentFragment();
    categories.forEach(category => {
      const item = document.createElement('li');
      const played = Boolean(category.played);
      const crossed = played && category.played_status === 'cross';
      const shown = categoryPoints(category, rules, rollsUsed);
      item.dataset.comboKey = category.key;
      item.className = [
        myTurn && category.key === selectedCategory && !played ? 'is-current' : '',
        played ? 'is-played' : '',
        crossed ? 'is-crossed' : '',
        !played && !school && category.valid && rollsUsed > 0 ? 'is-valid' : '',
        helpedCombo === category.key ? 'is-helped' : '',
        shown.tone
      ].filter(Boolean).join(' ');
      // В ход соперника на экране его строки: своя сила там ни при чём
      const power = played || !myTurn ? 0 : heroCombos.get(category.key) || 0;
      const status = (played ? (crossed ? 'вычеркнута' : 'записана') : 'свободна') + (power ? `, карта помогает с шансом ${power}%` : '');
      item.innerHTML = `<button class="gt-cat" type="button" title="${escapeHtml(category.description || comboDescriptions[category.key] || '')}" aria-label="${escapeHtml(category.name)}: ${status}, ${escapeHtml(shown.text)}"><span class="gt-cat-name">${escapeHtml(category.name)}</span><span class="gt-cat-points">${escapeHtml(shown.text)}</span>${power ? `<span class="gt-cat-power" aria-hidden="true">${power}%</span>` : ''}</button>`;
      const button = item.querySelector('button');
      button.disabled = played || !myTurn || rollsUsed < 1;
      button.setAttribute('aria-pressed', category.key === selectedCategory && !played ? 'true' : 'false');
      if (!played) button.addEventListener('click', () => {
        selectedCategory = category.key;
        renderCombination(turn, roomStatus, rules, myTurn, currentPlayer);
        renderControls(turn, myTurn, roomStatus, rules);
        if (lastState) renderScoreTable(lastState.players, lastState.scores, lastState.room.total_rounds || 12, lastState.rules, lastState.average_score || 0, lastState.room);
      });
      fragment.appendChild(item);
    });
    list.appendChild(fragment);
  }

  /**
   * Колоды по сторонам от хода: слева своя (лицом), справа соперника (рубашками).
   * Веер перерисовывается только когда изменился состав или цель удачи.
   */
  function renderBattle(players, room, myTurn) {
    const strip = $('#battleStrip'), mineBox = $('#battleMine'), foeBox = $('#battleFoe');
    const P = window.PokerCards;
    if (!strip || !mineBox || !foeBox) return;
    if (spectator) { renderBattleForFans(players, room, strip, mineBox, foeBox); return; }
    const mine = heroState?.mine;
    const other = (heroState?.others || [])[0];
    const show = Boolean(P?.fan && mine?.cards?.length && room.status !== 'waiting');
    strip.classList.toggle('has-cards', show);
    mineBox.hidden = !show;
    foeBox.hidden = !show;
    $('#battleVs').hidden = !show;
    if (!show) { battleKey = ''; return; }
    const targets = new Set((mine.targets || []).map(target => target.combo));
    // Наверху веера — карта, которая может сработать сейчас
    const best = (mine.targets || [])[0]?.combo;
    const cards = [...mine.cards].sort((a, b) => Number(a.combo === best) - Number(b.combo === best) || Number(targets.has(a.combo)) - Number(targets.has(b.combo)) || Number(a.luck) - Number(b.luck));
    const key = JSON.stringify([cards.map(card => [card.id, card.combo, card.luck]), other?.count || 0]);
    if (key !== battleKey) {
      battleKey = key;
      window.clearTimeout(helpTimer);
      battleCards = cards;
      mineBox.innerHTML = `${P.fan(cards)}<small>Ваша колода</small>`;
      foeBox.innerHTML = `${P.fan([], {back: true, count: Number(other?.count || 0)})}<small>${Number(other?.count || 0)} ${P.cardsWord(Number(other?.count || 0))} · ?</small>`;
    }
    mineBox.classList.toggle('is-turn', room.status === 'playing' && myTurn);
    foeBox.classList.toggle('is-turn', room.status === 'playing' && !myTurn);
  }
  /**
   * Карта сама помогла броску: в веере она плавно приподнимается, а подпись на пару секунд
   * называет её комбинацию. Без окон поверх костей: помогает она часто.
   */
  let battleCards = [], helpTimer = 0, helpedCombo = '';
  function showHelp(help) {
    const mineBox = $('#battleMine');
    const small = mineBox?.querySelector('small');
    const cards = [...(mineBox?.querySelectorAll('.dk-mini') || [])];
    if (!small || !cards.length) return;
    const say = text => {
      if (tableFx?.reduce?.()) { small.innerHTML = text; return; }
      small.classList.add('is-changing');
      window.setTimeout(() => { small.innerHTML = text; small.classList.remove('is-changing'); }, 220);
    };
    window.clearTimeout(helpTimer);
    cards.forEach((el, index) => el.classList.toggle('is-helping', Number(battleCards[index]?.id) === Number(help.card_id)));
    mineBox.classList.add('is-helped');
    say(`<span>Помогла: </span>${escapeHtml(help.name)}`);
    const tile = $(`#categoryList li[data-combo-key="${help.combo}"]`);
    helpedCombo = help.combo;
    tile?.classList.add('is-helped');
    helpTimer = window.setTimeout(() => {
      cards.forEach(el => el.classList.remove('is-helping'));
      mineBox.classList.remove('is-helped');
      helpedCombo = '';
      $$('#categoryList li.is-helped').forEach(el => el.classList.remove('is-helped'));
      say('Ваша колода');
    }, 3200);
  }
  /** Зритель видит, что карты в бою есть и сколько их, но не какие: иначе можно подсказать игроку. */
  function renderBattleForFans(players, room, strip, leftBox, rightBox) {
    const P = window.PokerCards;
    const seated = [...players].sort((a, b) => Number(a.seat_no) - Number(b.seat_no));
    const decks = seated.map(player => (heroState?.others || []).find(entry => Number(entry.user_id) === Number(player.user_id))).filter(Boolean);
    const show = Boolean(P?.fan && decks.length === 2 && room.status !== 'waiting');
    strip.classList.toggle('has-cards', show);
    leftBox.hidden = rightBox.hidden = $('#battleVs').hidden = !show;
    if (!show) return;
    [leftBox, rightBox].forEach((box, index) => {
      const count = Number(decks[index].count);
      if (box.dataset.count !== String(count)) {
        box.dataset.count = String(count);
        box.dataset.owner = String(decks[index].user_id);
        box.innerHTML = `${P.fan([], {back: true, count})}<small>${count} ${P.cardsWord(count)}</small>`;
      }
      box.classList.toggle('is-turn', room.status === 'playing' && Number(room.current_player_id) === Number(decks[index].user_id));
    });
  }
  const deckOwner = id => lastState?.players?.find(player => Number(player.user_id) === Number(id))?.username || 'Игрок';
  $('#battleMine')?.addEventListener('click', event => {
    if (spectator) window.PokerCards?.foeInfo?.(Number(event.currentTarget.dataset.count), deckOwner(event.currentTarget.dataset.owner), 0, false, true);
    else window.PokerCards?.deckInfo?.(heroState);
  });
  $('#battleFoe')?.addEventListener('click', event => {
    if (spectator) { window.PokerCards?.foeInfo?.(Number(event.currentTarget.dataset.count), deckOwner(event.currentTarget.dataset.owner), 0, false, true); return; }
    const other = (heroState?.others || [])[0];
    const rival = lastState?.players?.find(player => Number(player.user_id) === Number(other?.user_id));
    if (other) window.PokerCards?.foeInfo?.(Number(other.count), rival?.username || 'Соперник', Number(heroState.loss || 2), Boolean(heroState.training));
  });

  function renderLuckButton(turn, myTurn, roomStatus) {
    const button = $('#luckButton');
    const actions = button?.closest('.gt-actions');
    const mine = heroState?.mine;
    // Потраченная удача кнопку не занимает: место в ряду нужнее «Бросить» и «Записать».
    const targets = mine?.targets || [];
    const show = Boolean(mine && roomStatus === 'playing' && mine.luck_available && targets.length);
    if (!button) return;
    button.hidden = !show;
    actions?.classList.toggle('has-luck', show);
    if (!show) return;
    const rollsUsed = Number(turn?.rolls_used || 0);
    const expired = Boolean(turn && Number(turn.remaining_seconds) <= 0);
    const someFree = rollsUsed === 0 || held.some(value => !value);
    button.disabled = !myTurn || onHold() || rollsUsed >= 3 || expired || !someFree;
    const tries = Number(mine.luck_tries || 5);
    setText('#luckButtonDetail', `+${tries} ${tries === 1 ? 'бросок' : tries < 5 ? 'броска' : 'бросков'}`);
    button.title = `Удача героя: свободные кости бросаются ещё ${tries} ${tries > 1 && tries < 5 ? 'раза' : 'раз'}, остаётся лучший бросок для «${targets[0].name}»${targets.length > 1 ? ' или другой комбинации на выбор' : ''}. Один раз в школе и один раз во второй части; если лучше не вышло, удача не тратится.`;
  }

  /** Кого ждёт бросок: свою открытую карточку, соперника или остальных игроков. */
  function holdReason() {
    if (celebrationVisible) return {button: 'итог хода', banner: 'Смотрим итог прошлого хода'};
    const others = (lastState?.players || []).filter(player => !player.left && !player.is_bot && Number(player.user_id) !== userId && !(hold?.seen || []).includes(Number(player.user_id)));
    if (!others.length) return {button: 'итог хода', banner: 'Смотрим итог прошлого хода'};
    if (others.length > 1) return {button: 'игроков', banner: 'Игроки смотрят итог прошлого хода'};
    return {button: 'соперника', banner: `${others[0].username || 'Соперник'} смотрит итог прошлого хода`};
  }

  // One button records the result. The old Plus / Minus switch asked the player to
  // pick an outcome the game can work out itself: in the school the points are what
  // they are, and in the poker half an unmade combination can only be crossed out.
  function renderControls(turn, myTurn, roomStatus, rules) {
    const rollsUsed = Number(turn?.rolls_used || 0);
    const rollButton = $('#rollButton'), scoreButton = $('#scoreButton'), autoButton = $('#autoSelectButton');
    const expired = Boolean(turn && Number(turn.remaining_seconds) <= 0);
    const playing = roomStatus === 'playing';
    const selected = Array.isArray(rules?.categories) ? rules.categories.find(item => item.key === selectedCategory && !item.played) : null;
    const crossing = Boolean(rules && rules.stage === 'poker' && selected && !selected.valid);
    selectedOutcome = crossing ? 'negative' : 'positive';

    const waiting = playing && myTurn && onHold();
    if (rollButton) {
      rollButton.disabled = !playing || !myTurn || rollsUsed >= 3 || expired || waiting;
      rollButton.classList.toggle('is-waiting', waiting);
      if (waiting) {
        // Полоса внизу кнопки показывает, сколько ждать самое большее
        const left = hold.until - performance.now();
        rollButton.style.setProperty('--hold-from', (left / hold.total).toFixed(3));
        rollButton.style.setProperty('--hold-time', `${Math.round(left)}ms`);
      }
      setText('#rollButtonLabel', waiting ? 'Ждём' : 'Бросить');
      setText('#rollButtonWait', waiting ? holdReason().button : '');
    }
    if (autoButton) autoButton.disabled = !playing || !myTurn || !turn || rollsUsed < 1 || rollsUsed >= 3 || expired;
    if (!scoreButton) return;
    const canScore = playing && myTurn && Boolean(turn) && rollsUsed >= 1 && (!rules || Boolean(selected)) && !expired;
    scoreButton.disabled = !canScore;
    scoreButton.classList.toggle('is-cross', crossing && canScore);
    scoreButton.classList.toggle('is-primary', canScore && rollsUsed >= 3);
    const label = $('#scoreButtonLabel'), detail = $('#scoreButtonDetail');
    if (!label || !detail) return;
    if (!myTurn || !playing) { label.textContent = 'Записать'; detail.textContent = playing ? 'ход соперника' : '—'; return; }
    if (rollsUsed < 1) { label.textContent = 'Записать'; detail.textContent = compactQuery.matches ? 'нет броска' : 'сначала бросьте'; return; }
    if (rules && !selected) { label.textContent = 'Записать'; detail.textContent = 'выберите строку'; return; }
    if (!rules) { label.textContent = 'Записать'; detail.textContent = 'результат броска'; return; }
    if (crossing) { label.textContent = 'Вычеркнуть'; detail.textContent = `${selected.name} · 0`; return; }
    // Глагол отдельным span: на самых узких телефонах он прячется, остаются очки и строка.
    const verb = document.createElement('span');
    verb.className = 'gt-verb';
    verb.textContent = 'Записать ';
    label.replaceChildren(verb, signed(selected.points || 0));
    detail.textContent = selected.name;
  }

  function updateTurnRing() {
    const state = lastState;
    const label = $('#turnTimerLabel');
    const seat = $('.gt-seat.is-active');
    const playing = state?.room?.status === 'playing';
    const banner = $('#turnBanner');
    if (!playing) {
      if (label) label.textContent = '';
      banner?.classList.remove('is-urgent');
      return;
    }
    const nowOnServer = Date.now() + serverClockOffsetMs;
    const remaining = turnDeadlineMs > 0
      ? Math.max(0, Math.ceil((turnDeadlineMs - nowOnServer) / 1000))
      : Math.max(0, turnDisplaySeconds - Math.floor((Date.now() - turnVisualStartedAt) / 1000));
    const urgent = remaining > 0 && remaining <= 10;
    if (label) label.textContent = `${remaining} с`;
    banner?.classList.toggle('is-urgent', urgent);
    if (seat) {
      seat.querySelector('.gt-avatar')?.style.setProperty('--turn-progress', `${Math.max(0, remaining / turnDisplaySeconds) * 360}deg`);
      seat.classList.toggle('is-urgent', urgent);
    }
    const mine = Number(state.room.current_player_id) === userId;
    if (remaining <= 0) {
      if (mine) {
        ['#rollButton', '#scoreButton', '#autoSelectButton'].forEach(id => { const node = $(id); if (node) node.disabled = true; });
        setText('#turnStatus', 'Время вышло — сервер записывает лучший доступный результат…');
      }
      if (!timeoutRefreshPending) {
        timeoutRefreshPending = true;
        window.setTimeout(() => loadState(), spectator ? 1200 + Math.random() * 2500 : 350);
      }
    }
  }

  function renderScoreTable(players, scores, totalRounds, rules, averageScore, room) {
    const table = $('#scoreTable');
    if (!table) return;
    table.innerHTML = '';
    const columns = `minmax(92px, 1.4fr) repeat(${players.length}, minmax(44px, 1fr))`;
    const activeIndex = players.findIndex(player => room?.status === 'playing' && Number(player.user_id) === Number(room.current_player_id));
    const makeRow = (className, first, cells) => {
      const row = document.createElement('div');
      row.className = `gt-sheet-row ${className}`.trim();
      row.style.gridTemplateColumns = columns;
      row.append(cell(first));
      cells.forEach((node, index) => { if (index === activeIndex) node.classList.add('is-active-col'); row.append(node); });
      table.appendChild(row);
      return row;
    };
    makeRow('gt-sheet-head', '', players.map(player => {
      const item = cell(Number(player.user_id) === userId ? 'Вы' : player.username);
      item.title = player.username;
      if (Number(player.user_id) !== userId) applyNicknameStyle(item, player.nickname_style || {primary: player.nickname_color});
      return item;
    }));
    const scoreCell = score => {
      if (!score) { const item = cell('·'); item.classList.add('is-empty'); return item; }
      const crossed = String(score.result_mode || '') === 'negative' && score.stage === 'poker';
      const item = cell(crossed ? '—' : num(score.points));
      if (Number(score.points) < 0) item.classList.add('is-minus');
      item.title = `${score.combination_name} · ${score.rolls_used} бросок`;
      return item;
    };
    if (rules && Array.isArray(rules.plan)) {
      rules.plan.forEach((key, index) => {
        if (index === 0) makeRow('gt-sheet-section', 'Школа', players.map(() => cell('')));
        if (index === 6) makeRow('gt-sheet-section', 'Комбинации', players.map(() => cell('')));
        makeRow(key === selectedCategory && Number(room?.current_player_id) === userId ? 'is-current-row' : '', categoryLabels[key] || key, players.map(player =>
          scoreCell(scores.find(item => item.category_key === key && Number(item.user_id) === Number(player.user_id)))));
      });
      // Перебой (турнир, ничья): отдельные строки, в «Итого» не входят
      const tiebreaks = [...new Set(scores.filter(item => /^tb\d$/.test(String(item.category_key))).map(item => item.category_key))].sort();
      if (rules.stage === 'tiebreak' && rules.categories?.[0] && !tiebreaks.includes(rules.categories[0].key)) tiebreaks.push(rules.categories[0].key);
      tiebreaks.forEach((key, index) => {
        if (index === 0) makeRow('gt-sheet-section', 'Перебой', players.map(() => cell('')));
        makeRow('', `Перебой ${key.slice(2)}`, players.map(player =>
          scoreCell(scores.find(item => item.category_key === key && Number(item.user_id) === Number(player.user_id)))));
      });
    } else {
      for (let round = 1; round <= totalRounds; round += 1) {
        makeRow('', `Раунд ${round}`, players.map(player => scoreCell(scores.find(item => Number(item.round_no) === round && Number(item.user_id) === Number(player.user_id)))));
      }
    }
    makeRow('gt-sheet-total', 'Итого', players.map(player => {
      const item = cell(num(player.total_score));
      if (Number(player.total_score) < 0) item.classList.add('is-minus');
      return item;
    }));
    if (Number.isFinite(Number(averageScore)) && players.length > 1) {
      makeRow('gt-sheet-average', 'От среднего', players.map(player => {
        const delta = Number(player.total_score) - Number(averageScore);
        const item = cell(`${delta > 0 ? '+' : ''}${delta.toFixed(delta % 1 ? 1 : 0).replace('-', '\u2212').replace('.', ',')}`);
        if (delta > 0) item.classList.add('is-plus'); else if (delta < 0) item.classList.add('is-minus');
        return item;
      }));
    }
  }

  function renderMoveHistory(players, scores) {
    const box = $('#moveHistory');
    if (!box) return;
    const playerMap = new Map(players.map(player => [Number(player.user_id), player]));
    const history = [...scores].sort((a, b) => {
      const dateA = Date.parse(String(a.created_at || '').replace(' ', 'T')) || 0;
      const dateB = Date.parse(String(b.created_at || '').replace(' ', 'T')) || 0;
      return dateB - dateA || Number(b.round_no) - Number(a.round_no);
    }).slice(0, 24);
    box.innerHTML = '';
    if (!history.length) {
      box.innerHTML = '<p class="gt-empty">История появится после первого хода.</p>';
      return;
    }
    history.forEach(score => {
      const player = playerMap.get(Number(score.user_id));
      if (!player) return;
      const item = document.createElement('article');
      item.className = 'gt-history-item';
      const points = Number(score.points || 0);
      item.innerHTML = `<button class="player-action-trigger" type="button" aria-haspopup="menu" aria-expanded="false"></button><p>Р.${Number(score.round_no)} · ${escapeHtml(score.combination_name)}${Number(score.auto_scored) === 1 ? ' <mark>авто</mark>' : ''}</p><strong class="${points < 0 ? 'is-minus' : ''}">${num(points)}</strong>`;
      const trigger = item.querySelector('button');
      trigger.textContent = player.username;
      trigger.dataset.playerId = String(player.user_id);
      trigger.dataset.playerName = player.username;
      trigger.dataset.mentionTarget = '#roomChatInput';
      applyNicknameStyle(trigger, player.nickname_style || {primary: player.nickname_color});
      box.appendChild(item);
    });
  }

  function renderWaitingLayer(data) {
    const layer = $('#waitingLayer');
    if (!layer) return;
    const waiting = data.room.status === 'waiting';
    layer.hidden = !waiting;
    if (!waiting) { window.clearInterval(tnTimer); tnTimer = 0; return; }
    if (data.tournament) { renderTournamentWaiting(data.tournament); return; }
    const enoughPlayers = Number(data.active_count) >= 2;
    setText('#waitingTitle', enoughPlayers ? 'Стол готов к игре' : 'Ожидаем игроков');
    setText('#waitingText', enoughPlayers
      ? (Number(data.room.creator_id) === userId ? 'Можно начинать. Пока есть места, можно позвать ещё друзей.' : 'Ждём, когда создатель стола начнёт партию.')
      : 'Нужен ещё хотя бы один игрок. Позовите друга или дождитесь игрока из лобби.');
    const mine = data.hero_cards?.mine;
    if (data.room.card_stakes && mine?.count) {
      const text = $('#waitingText');
      if (text) text.textContent += ` Бой на карты: в вашей колоде ${mine.count} ${window.PokerCards?.cardsWord?.(mine.count) || 'карт'}, проигравший отдаёт ${Number(data.hero_cards.loss || 2)}.`;
    }
    const start = $('#startGame');
    if (start) {
      start.hidden = false;
      start.disabled = !enoughPlayers;
      start.textContent = enoughPlayers ? 'Начать игру' : 'Нужен ещё игрок';
    }
  }

  /* Сбор на турнирный матч: кто на месте, отсчёт до неявки, старт сам через 10 с */
  function renderTournamentWaiting(t) {
    const both = t.present_me && t.present_rival;
    setText('#waitingTitle', both ? 'Оба на месте' : 'Сбор на матч');
    setText('#waitingText', spectator
      ? `${t.stage} · ${t.title}. ${both ? 'Сейчас начнётся.' : 'Ждём, когда игроки сядут за стол.'}`
      : both
      ? `${t.stage} · ${t.title}. Первым ходит тот, кому выпал жребий.`
      : `${t.stage} · ${t.title}. Ждём соперника. Не придёт до конца отсчёта — победа ваша.`);
    const box = $('#tnCountdown');
    if (!box) return;
    window.clearInterval(tnTimer);
    const deadline = both ? (t.start_at ? Date.parse(t.start_at) : 0) : (t.ready_deadline ? Date.parse(t.ready_deadline) : 0);
    let asked = false;
    const tick = () => {
      if (!deadline) { box.hidden = true; return; }
      const left = Math.max(0, Math.ceil((deadline - Date.now() - serverClockOffsetMs) / 1000));
      box.hidden = false;
      box.classList.toggle('is-start', both);
      box.innerHTML = both
        ? `<b>${left}</b><small>до начала матча</small>`
        : `<b>${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</b><small>${spectator ? 'на сбор игроков' : 'до неявки соперника'}</small>`;
      if (left === 0 && !asked) { asked = true; loadState(); }
    };
    tick();
    tnTimer = window.setInterval(tick, 1000);
  }

  function renderTurnStatus(players, room, myTurn, turn) {
    const banner = $('#turnBanner');
    const title = $('#turnTitle');
    const status = $('#turnStatus');
    if (!banner || !title || !status) return;
    const currentPlayer = players.find(player => Number(player.user_id) === Number(room.current_player_id));
    const rollsUsed = Number(turn?.rolls_used || 0);
    const timer = ' · <b id="turnTimerLabel"></b>';
    banner.classList.toggle('is-mine', room.status === 'playing' && myTurn);
    if (room.status === 'waiting') {
      title.textContent = 'Ожидание старта';
      status.textContent = '';
    } else if (room.status === 'playing' && myTurn) {
      title.textContent = 'Ваш ход';
      const step = onHold() ? holdReason().banner : rollsUsed < 1 ? 'Бросьте кости' : rollsUsed < 3 ? `Бросок ${rollsUsed} из 3` : 'Броски закончились — запишите результат';
      status.innerHTML = escapeHtml(step) + timer;
    } else if (room.status === 'playing') {
      title.textContent = `Ходит ${currentPlayer?.username || 'соперник'}`;
      const step = rollsUsed < 1 ? (currentPlayer?.is_bot ? 'думает…' : 'готовится к броску') : rollsUsed < 3 ? `бросок ${rollsUsed} из 3` : 'выбирает строку';
      status.innerHTML = escapeHtml(step) + timer;
    } else if (room.status === 'cancelled') {
      title.textContent = 'Партия отменена';
      status.textContent = 'Ставки возвращены.';
    } else {
      title.textContent = 'Партия завершена';
      status.textContent = '';
    }
    updateTurnRing();
  }

  function cell(text) {
    const element = document.createElement('span');
    element.textContent = text;
    return element;
  }

  function autoSelectDice() {
    const dice = lastState?.turn?.dice?.map(Number) || [];
    if (dice.length !== 5 || dice.some(value => value < 1)) return;
    const counts=new Map();dice.forEach(value=>counts.set(value,(counts.get(value)||0)+1));
    const schoolFaces={ones:1,twos:2,threes:3,fours:4,fives:5,sixes:6};
    if(schoolFaces[selectedCategory]){const face=schoolFaces[selectedCategory];held=dice.map(value=>value===face);heldDirty=true;renderDice(lastState.turn,true);showToast('Оставлены кости для выбранной строки.','success');return;}
    const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    if(selectedCategory==='poker'||selectedCategory==='four_kind'){
      const target=ranked[0]?.[0];held=dice.map(value=>value===target);
    } else if(selectedCategory==='full_house'){
      const keepValues=ranked.slice(0,2).filter(([,count])=>count>=2).map(([value])=>value);
      held=dice.map(value=>keepValues.includes(value));
    } else if(selectedCategory==='large_straight'||selectedCategory==='small_straight'){
      const sets=selectedCategory==='large_straight'?[[1,2,3,4,5],[2,3,4,5,6]]:[[1,2,3,4],[2,3,4,5],[3,4,5,6]];
      const unique=new Set(dice);const target=sets.sort((a,b)=>b.filter(v=>unique.has(v)).length-a.filter(v=>unique.has(v)).length)[0];const used=new Set();
      held=dice.map(value=>{if(!target.includes(value)||used.has(value))return false;used.add(value);return true;});
    } else if(selectedCategory==='chance'){
      held=dice.map(value=>value>=4);
    } else {
      const target=ranked[0]?.[0];held=dice.map(value=>value===target);
    }
    heldDirty = true;
    renderDice(lastState.turn, true);
    showToast('Подсказка оставила самые перспективные кости.', 'success');
  }

  $$('.gt-die').forEach(button => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      const index = Number(button.dataset.dieIndex);
      held[index] = !held[index];
      heldDirty = true;
      renderDice(lastState?.turn || null, true);
    });
  });

  $('#autoSelectButton')?.addEventListener('click', autoSelectDice);

  /** Бросок на экране: вернёт управление полётом или null, если модуля анимаций нет. */
  function startDiceRoll(indices) {
    if (!tableFx) return null;
    playShakeSound();
    let knocks = 0;
    return tableFx.roll({indices, onImpact: force => { if (knocks++ < 9) playKnockSound(force); }});
  }

  $('#rollButton')?.addEventListener('click', () => doRoll(false));
  $('#luckButton')?.addEventListener('click', async () => {
    const button = $('#luckButton');
    const combo = window.PokerCards?.chooseLuck ? await window.PokerCards.chooseLuck(button, heroState?.mine?.targets || []) : '';
    if (combo !== null) doRoll(true, combo);
  });

  /** Карта колоды, которая отвечает за комбинацию (для сцены удачи). */
  const luckCard = combo => (heroState?.mine?.cards || []).filter(card => !combo || card.combo === combo).sort((a, b) => ['common', 'rare', 'epic', 'legendary'].indexOf(b.rarity) - ['common', 'rare', 'epic', 'legendary'].indexOf(a.rarity))[0] || heroState?.mine?.cards?.[0];

  async function doRoll(useLuck, luckCombo = '') {
    const button = $('#rollButton');
    const luckButton = $('#luckButton');
    if (!button || button.disabled || (useLuck && (!luckButton || luckButton.disabled))) return;
    button.disabled = true;
    if (luckButton) luckButton.disabled = true;
    // Пока кости крутятся, опрос сервера не перерисовывает стол: иначе итог
    // броска (и удачи) появляется раньше, чем закончилась анимация.
    rollInFlight = true;
    if (remoteRoll) { remoteRoll.cancel(); remoteRoll = null; }
    const firstRoll = Number(lastState?.turn?.rolls_used || 0) < 1;
    const roll = startDiceRoll([0, 1, 2, 3, 4].filter(index => firstRoll || !held[index]));
    const animationStarted=performance.now();
    // Удача: карта героя набирает силу сразу, кости крутятся, пока она не закончит
    const tray = $('#diceArea');
    const luckFx = useLuck && window.PokerCards?.luckStart && luckCard(luckCombo)
      ? window.PokerCards.luckStart({card: luckCard(luckCombo), anchor: tray, tries: Number(heroState?.mine?.luck_tries || 5)}) : null;
    if (luckFx) tray?.classList.add('is-luck-rolling');
    try {
      const data = await api('/api/game_roll.php', {method: 'POST', body: JSON.stringify({room_id: roomId, held, use_luck: useLuck, luck_combo: luckCombo})});
      held=data.held.slice(0,5);heldDirty=false;
      const wait=luckFx ? Math.max(0,3000-(performance.now()-animationStarted)) : 0;
      if (wait) await new Promise(resolve=>window.setTimeout(resolve,wait));
      const landed = (data.dice || []).map(Number);
      await roll?.land(landed);
      tray?.classList.remove('is-luck-rolling');
      rollInFlight = false;
      await loadState();roll?.done();
      // Под панелью удачи подпись комбинации лишняя
      if (!data.luck) tableFx?.combo(landed, {school: lastState?.rules?.stage === 'school'});
      if (data.luck) { if (luckFx) luckFx.finish(data.luck); else showLuckResult(data.luck); }
      else luckFx?.cancel();
      if (data.help && !data.luck?.improved) showHelp(data.help);
    } catch (error) {
      rollInFlight = false;
      tray?.classList.remove('is-luck-rolling');
      luckFx?.cancel();
      roll?.cancel();
      if (error.hold) takeHold(error.hold); else showToast(error.message, 'error');
      await loadState();
      // loadState() skips render() when the polled state is unchanged (a rejected roll changes
      // nothing), so the button has to be restored explicitly or the turn is lost.
      if (lastState) {
        const myTurn = lastState.room?.status === 'playing' && Number(lastState.room?.current_player_id) === userId;
        renderControls(lastState.turn, myTurn, lastState.room?.status, lastState.rules);
        renderLuckButton(lastState.turn, myTurn, lastState.room?.status);
      }
    }
  }

  function showLuckResult(luck) {
    const card = luckCard(luck.combo);
    const name = card?.name || 'Герой';
    const tray = $('#diceArea');
    if (luck.improved) {
      tray?.classList.add('is-lucky');
      window.setTimeout(() => tray?.classList.remove('is-lucky'), 1400);
    }
    if (window.PokerCards?.luck && card) {
      window.PokerCards.luck({card, improved: Boolean(luck.improved), first: luck.first, second: luck.second, target: luck.target, tries: luck.tries, anchor: tray});
      return;
    }
    if (luck.improved) showToast(`Удача героя! ${name}: остался лучший бросок.`, 'success');
    else showToast('Лучше не выпало: остался ваш бросок. Удача не потрачена.', 'info');
  }

  $('#scoreButton')?.addEventListener('click', async () => {
    const button = $('#scoreButton');
    if (!button || button.disabled) return;
    const rules = lastState?.rules;
    const selected = Array.isArray(rules?.categories) ? rules.categories.find(item => item.key === selectedCategory && !item.played) : null;
    // Crossing out with rolls still in hand is final and easy to hit by accident.
    if (selectedOutcome === 'negative' && selected && Number(lastState?.turn?.rolls_used || 0) < 3
      && !await askConfirm('В строку запишется 0, хотя броски ещё остались.', { title: `Вычеркнуть «${selected.name}»?`, ok: 'Вычеркнуть', danger: true })) return;
    button.disabled = true;
    try {
      await api('/api/game_score.php', {method: 'POST', body:JSON.stringify({room_id:roomId,category_key:selectedCategory,result_mode:selectedOutcome})});
      held=[false,false,false,false,false];heldDirty=false;selectedCategory='';selectedOutcome='positive';
      await loadState();
    } catch (error) {
      showToast(error.message, 'error');
      button.disabled = false;
    }
  });

  $('#startGame')?.addEventListener('click', async () => {
    const button = $('#startGame');
    button.disabled = true;
    try {
      await api('/api/room_start.php', {method: 'POST', body:JSON.stringify({room_id:roomId})});
      showToast('Партия началась. Удачи!', 'success');
      await loadState();
    } catch (error) {
      showToast(error.message, 'error');
      button.disabled = false;
    }
  });

  async function leaveCurrentRoom() {
    const playing = lastState?.room?.status === 'playing';
    const finished = ['finished', 'cancelled'].includes(String(lastState?.room?.status || ''));
    const t = lastState?.tournament;
    if (t) {
      if (finished) { window.PokerGo(t.url); return; }
      if (!await askConfirm('Это техническое поражение: вы выбудете из турнира, а соперник пройдёт дальше. Взнос не возвращается.', { title: 'Сдаться?', ok: 'Сдаться', danger: true })) return;
      try {
        await api('/api/room_leave.php', {method: 'POST', body: JSON.stringify({room_id: roomId})});
        window.PokerGo(t.url);
      } catch (error) { showToast(error.message, 'error'); }
      return;
    }
    if (finished) { window.PokerGo(base + '/lobby.php'); return; }
    const message = playing
      ? `Покинуть начавшуюся партию? Вы потеряете ставку и заплатите штраф ${leavePenaltyPercent}% ставки.`
      : 'Вы вернётесь в лобби, а место за столом освободится.';
    if (!await askConfirm(message, { title: playing ? 'Сдаться и выйти?' : 'Выйти из-за стола?', ok: playing ? 'Выйти со штрафом' : 'Выйти', danger: playing })) return;
    try {
      const result = await api('/api/room_leave.php', {method: 'POST', body:JSON.stringify({room_id:roomId})});
      if (Number(result.extra_penalty) > 0) window.PokerUI?.flashNext('Штраф за досрочный выход: ' + formatNumber(result.extra_penalty) + ' монет.', 'info');
      window.PokerGo(base + '/lobby.php');
    } catch (error) {
      showToast(error.message, 'error');
    }
  }
  $('#leaveRoom')?.addEventListener('click', leaveCurrentRoom);
  $('#waitingLeaveRoom')?.addEventListener('click', leaveCurrentRoom);

  async function openInviteFriends() {
    const modal=$('#inviteFriendModal');
    const list=$('#inviteFriendList');
    if(!modal||!list)return;
    openGameModal('#inviteFriendModal');
    list.innerHTML='<div class="gt-empty">Загружаем список друзей…</div>';
    try {
      const data=await api('/api/room_invite.php',{method:'POST',body:JSON.stringify({action:'list',room_id:roomId})});
      list.innerHTML='';
      if(!data.friends?.length){list.innerHTML='<div class="gt-empty">Пока некого пригласить: добавьте игроков в друзья.</div>';return;}
      data.friends.forEach(friend=>{
        const row=document.createElement('article');
        row.className='gt-invite-row'+(friend.available?'':' is-disabled');
        row.innerHTML=`<span class="gt-avatar" aria-hidden="true">${faceOf(friend)}</span><div><b>${escapeHtml(friend.username)}</b><small>${friend.online?'онлайн':'не в сети'} · ур. ${Number(friend.level)}</small>${friend.reason?`<em>${escapeHtml(friend.reason)}</em>`:''}</div><button class="gt-btn gt-btn-roll" type="button" ${friend.available?'':'disabled'}>Позвать</button>`;
        row.querySelector('button').addEventListener('click',async event=>{
          const button=event.currentTarget;button.disabled=true;
          try{const result=await api('/api/room_invite.php',{method:'POST',body:JSON.stringify({action:'send',room_id:roomId,friend_id:friend.id})});showToast(result.message,'success');button.textContent='Отправлено';}
          catch(error){showToast(error.message,'error');button.disabled=false;}
        });
        list.appendChild(row);
      });
    } catch(error) { list.innerHTML=`<div class="gt-empty">${escapeHtml(error.message)}</div>`; }
  }
  $('#inviteFriendButton')?.addEventListener('click',openInviteFriends);
  $$('[data-close-invite-friends]').forEach(button=>button.addEventListener('click',()=>closeGameModal('#inviteFriendModal')));
  $('#inviteFriendModal')?.addEventListener('click',event=>{if(event.target.id==='inviteFriendModal')closeGameModal('#inviteFriendModal');});

  $('#rulesButton')?.addEventListener('click', event => openGameModal('#rulesModal', event.currentTarget));
  $$('[data-open-rules]').forEach(button => button.addEventListener('click', () => { closeTableMenu(); openGameModal('#rulesModal', menuToggle); }));
  $$('[data-close-rules]').forEach(button => button.addEventListener('click', () => closeGameModal('#rulesModal')));
  $('#rulesModal')?.addEventListener('click', event => { if (event.target.id === 'rulesModal') closeGameModal('#rulesModal'); });

  $('#fullscreenButton')?.addEventListener('click', async () => {
    closeTableMenu();
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch (_) {
      showToast('Полноэкранный режим недоступен в этом браузере.', 'error');
    }
  });

  function showResult(data) {
    const overlay = $('#resultOverlay');
    const title = $('#resultTitle');
    const text = $('#resultText');
    const standings = $('#resultStandings');
    if (!overlay || !title || !text || !standings) return;

    if (spectator) {
      showFanResult(data, title, text);
    } else if (data.tournament) {
      showTournamentResult(data, title, text);
    } else if (data.room.status === 'cancelled') {
      title.textContent = 'Партия отменена';
      text.textContent = 'Администратор закрыл стол. Ставки возвращены.';
    } else if (data.room.finish_reason === 'abandonment') {
      const won = data.winner_ids.includes(userId);
      title.textContent = won ? 'Победа без боя' : 'Партия завершена';
      text.textContent = won
        ? 'Соперник покинул стол. Ваша ставка вернулась' + (Number(data.my_abandonment_reward) > 0 ? ' вместе с компенсацией.' : '.')
        : 'Партия завершена из-за досрочного выхода игрока.';
    } else {
      const won = data.winner_ids.includes(userId);
      const names = data.players.filter(player => data.winner_ids.includes(Number(player.user_id))).map(player => player.username).join(', ');
      title.textContent = won ? 'Победа!' : 'Партия завершена';
      const average=Number(data.average_score||0);
      const me=data.players.find(player=>Number(player.user_id)===userId);const delta=Number(me?.total_score||0)-average;
      text.textContent=(won?(Number(data.my_prize)>0?(data.winner_ids.length>1?'Лучший результат за столом: банк разделён поровну.':'Лучший результат за столом: банк ваш.'):'Лучший результат за столом.'):'Победитель: '+names+'.')+` Ваш итог от среднего: ${delta>=0?'+':''}${formatNumber(delta)}.`;
    }

    // Соперник вышел раньше времени — победитель всё равно первый, даже с меньшим счётом
    const isWinner = player => (data.winner_ids || []).includes(Number(player.user_id)) ? 1 : 0;
    standings.innerHTML = '';
    [...data.players].sort((a, b) => isWinner(b) - isWinner(a) || Number(b.total_score) - Number(a.total_score)).forEach((player, index) => {
      const item = document.createElement('div');
      item.innerHTML = `<span>${index + 1}</span><b></b><strong data-value="${Number(player.total_score || 0)}">${num(player.total_score)}</strong>`;
      const name = item.querySelector('b');
      name.textContent = player.username + (Number(player.user_id) === userId ? ' (вы)' : '');
      applyNicknameStyle(name, player.nickname_style || {primary: player.nickname_color});
      standings.appendChild(item);
    });
    celebrationQueue = [];
    if (celebrationVisible) hideCelebration();
    renderHeroResult(data);
    offerRematch(data);
    const prize = Number(data.my_prize || 0), prizeBox = $('#resultPrize');
    if (prizeBox) {
      prizeBox.hidden = prize <= 0;
      prizeBox.querySelector('b').textContent = '+' + formatNumber(prize);
    }
    overlay.hidden = false;
    const wonMatch = data.room.status !== 'cancelled' && data.winner_ids.includes(userId);
    tableFx?.result(overlay, {won: wonMatch, prize});
    if (wonMatch && !data.tournament) tableFx?.cheer(false);
    // The match is over: stop polling the table and the turn ring instead of hammering the
    // server (and the phone battery) forever on a finished room.
    if (typeof stopStatePolling === 'function') { stopStatePolling(); stopStatePolling = null; }
    if (typeof stopLive === 'function') stopLive();
    if (turnRingTimer) { window.clearInterval(turnRingTimer); turnRingTimer = 0; }
  }

  /** После партии с ИИ главная кнопка — «Сыграть ещё»: та же длина и ставка, та же колода. */
  function offerRematch(data) {
    const primary = $('#resultPrimary');
    if (!primary || spectator || data.tournament || !data.players.some(player => player.is_bot) || primary.dataset.again) return;
    const cards = Boolean(data.room.card_training);
    const lobby = document.createElement('a');
    lobby.className = 'gt-btn gt-btn-ghost gt-btn-wide gt-result-lobby';
    lobby.href = primary.href;
    lobby.textContent = 'В лобби';
    primary.before(lobby);
    primary.dataset.again = '1';
    primary.textContent = cards ? 'Ещё бой этой колодой' : 'Сыграть ещё';
    primary.addEventListener('click', async event => {
      event.preventDefault();
      if (primary.classList.contains('is-busy')) return;
      primary.classList.add('is-busy');
      const deck = (data.hero_cards?.mine?.cards || []).map(card => ({id: card.id, combo: card.combo}));
      try {
        const next = await api('/api/ai_table.php', {method: 'POST', body: JSON.stringify({kind: cards ? 'cards' : 'coins', deck, total_rounds: Number(data.room.total_rounds) <= 6 ? 6 : 12, entry_fee: Number(data.room.entry_fee)})});
        window.PokerGo(`${base}/game.php?room=${next.room_id}`);
      } catch (error) { showToast(error.message, 'error'); primary.classList.remove('is-busy'); }
    });
  }

  /** Итог для зрителя: кто победил и что смотреть дальше. */
  function showFanResult(data, title, text) {
    const primary = $('#resultPrimary');
    const t = data.tournament;
    const winners = data.players.filter(player => data.winner_ids.includes(Number(player.user_id)));
    const names = winners.map(player => player.username).join(', ');
    if (data.room.status === 'cancelled') {
      title.textContent = 'Партия отменена';
      text.textContent = 'Стол закрыли без результата.';
    } else if (winners.length > 1) {
      title.textContent = 'Ничья';
      text.textContent = `Поровну очков: ${names}.`;
    } else {
      title.textContent = `Победа: ${names || '—'}`;
      const support = Number(data.spectators?.mine || 0);
      const mood = !support ? '' : winners.some(player => Number(player.user_id) === support) ? ' Вы болели не зря!' : ' В следующий раз повезёт и вашему игроку.';
      text.textContent = (data.room.finish_reason === 'abandonment' ? 'Соперник вышел из партии.' : t ? `${t.stage} · ${t.title}.` : 'Партия сыграна до конца.') + mood;
    }
    if (t?.next_room_id && primary) {
      if (data.room.status !== 'cancelled') text.textContent = `Счёт серии ${Number(t.wins1)}:${Number(t.wins2)}. Следующая игра начнётся за новым столом.`;
      primary.href = `${base}/game.php?room=${Number(t.next_room_id)}`;
      primary.textContent = 'Смотреть дальше';
    }
  }

  /* Итог турнирного стола: дальше / выбыл / чемпион / следующая игра серии */
  function showTournamentResult(data, title, text) {
    const t = data.tournament;
    const primary = $('#resultPrimary');
    const icon = $('#resultOverlay .gt-result-icon');
    const reasonNote = {surrender: 'Соперник сдался.', afk: 'Три пропуска хода подряд — техническое поражение.', no_show: 'Соперник не пришёл.', judge: 'Решение судьи.'};
    if (primary) { primary.href = t.url; primary.textContent = 'К сетке'; }
    const cheer = big => tableFx?.cheer(big);
    if (data.room.status === 'cancelled') {
      title.textContent = t.reason === 'cancelled' ? 'Турнир отменён' : 'Матч переигрывается';
      text.textContent = t.reason === 'cancelled' ? 'Взнос возвращён. Подробности — на странице турнира.' : 'Стол закрыт без результата, для матча открыт новый стол.';
      if (t.next_room_id && primary) { primary.href = `${base}/game.php?room=${t.next_room_id}`; primary.textContent = 'К новому столу'; }
      return;
    }
    const wonGame = data.winner_ids.includes(userId);
    if (t.match_won === null && t.next_room_id) {
      title.textContent = wonGame ? 'Игра ваша!' : 'Игра за соперником';
      text.textContent = `Счёт серии ${t.wins_me}:${t.wins_rival}. Следующая игра уже готова, первым ходит другой игрок.`;
      if (primary) { primary.href = `${base}/game.php?room=${t.next_room_id}`; primary.textContent = 'К следующей игре'; }
      if (wonGame) cheer(false);
      return;
    }
    const why = t.reason && t.reason !== 'normal' ? ' ' + (reasonNote[t.reason] || '') : '';
    if (t.champion) {
      title.textContent = 'Вы чемпион!';
      text.textContent = `«${t.title}» за вами.${t.prize > 0 ? ` Приз ${formatNumber(t.prize)} монет уже на счёте.` : ''}${why}`;
      if (window.PokerCards?.celebrate && !localStorage.getItem('tn-champ-' + t.id)) {
        localStorage.setItem('tn-champ-' + t.id, '1');
        window.PokerCards.celebrate('Вы чемпион!', `«${t.title}»${t.prize > 0 ? ` · приз ${formatNumber(t.prize)} монет` : ''}`);
      } else cheer(true);
    } else if (t.match_won) {
      title.textContent = 'Вы прошли дальше';
      text.textContent = `${t.next_stage ? `Следующий этап — ${t.next_stage.toLowerCase()}. ` : ''}Когда соперник определится, окно «Ваш матч готов» появится на любой странице.${why}`;
      cheer(false);
    } else {
      title.textContent = 'Вы выбыли';
      text.textContent = `${t.place || 'Место определено'}${t.prize > 0 ? ` · приз ${formatNumber(t.prize)} монет` : ''}. Спасибо за игру!${t.reason === 'afk' ? ' Три пропуска хода подряд — техническое поражение.' : ''}`;
    }
  }

  /** Колода соперника в итоге: каждую карту можно открыть крупно и разобрать. */
  const resultDeck = (cards, title) => cards?.length ? `<div class="gt-result-foe"><span>${escapeHtml(title)}<em>Нажмите на карту</em></span><div>${cards.map((card, index) => `<button type="button" data-view="${index}" aria-label="${escapeHtml(card.name)}, ${escapeHtml(card.combo_name)}: открыть">${window.PokerCards.mini(card)}<small>${escapeHtml(card.combo_name)}</small></button>`).join('')}</div></div>` : '';
  const bindResultDeck = (el, cards, title) => el?.addEventListener('click', event => {
    const button = event.target.closest('[data-view]');
    if (button) window.PokerCards.viewCards(cards, Number(button.dataset.view), title);
  });

  function renderHeroResult(data) {
    const box = $('#resultCards');
    const hero = data.hero_cards;
    if (!box) return;
    if (spectator && window.PokerCards && hero?.others?.some(entry => entry.cards?.length)) {
      // Партия кончилась — колоды открываются и для зрителей
      if (box.dataset.shown) return;
      box.dataset.shown = '1';
      box.innerHTML = hero.others.map(entry => resultDeck(entry.cards, `Колода: ${deckOwner(entry.user_id)}`)).join('');
      hero.others.forEach((entry, index) => bindResultDeck(box.querySelectorAll('.gt-result-foe')[index], entry.cards, `Колода: ${deckOwner(entry.user_id)}`));
      box.hidden = false;
      return;
    }
    if (!hero || !hero.mine || !window.PokerCards) { box.hidden = true; return; }
    const P = window.PokerCards;
    const mine = hero.mine;
    const other = (hero.others || [])[0];
    const safe = value => String(value || '').replace(/[&<>"]/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[ch]));
    const count = n => `${n} ${P.cardsWord(n)}`;
    const settled = ['won', 'lost', 'returned'].includes(mine.status);
    const key = `${data.room.id}-${mine.status}-${other?.status || ''}`;
    if (key === heroResultKey) return;
    // Карты, которые перешли: у победителя — чужие, у проигравшего — свои
    const gone = (mine.cards || []).filter(card => card.status === 'lost');
    const gained = (other?.cards || []).filter(card => card.status === 'lost');
    const stay = (mine.cards || []).length - gone.length;
    // Тренировка: карты не переходили, крупно их показывать незачем
    const shown = hero.training ? [] : mine.status === 'won' ? gained : mine.status === 'lost' ? gone : (mine.cards || []);
    const doubles = gained.filter(card => card.burned).length;
    let line = 'Подсчитываем итог по картам…';
    if (mine.status === 'won') {
      const fresh = gained.length - doubles;
      line = fresh ? `${count(fresh)} соперника теперь ${fresh === 1 ? 'ваша' : 'ваши'}. Своя колода осталась с вами.` : 'Своя колода осталась с вами.';
      if (doubles) line += ` ${doubles === 1 ? 'Одна карта' : count(doubles)} у вас уже ${doubles === 1 ? 'была' : 'были'}, повтор не добавляется.`;
    } else if (mine.status === 'lost') {
      line = `Сопернику: ${count(gone.length)}.${stay > 0 ? ` Остальные (${stay}) вернулись в коллекцию.` : ''}`;
    } else if (hero.training && settled) {
      const used = Number(mine.luck_used || 0), helped = Number(mine.helped || 0);
      const times = n => `${n} ${n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'раза' : 'раз'}`;
      line = `Тренировка: все карты остались у вас. ${helped ? `Они помогли броскам ${times(helped)}${used ? `, удача — ${times(used)}` : ''}.` : used ? `Удача помогла ${times(used)}.` : ''}${used ? '' : ' Попробуйте в следующей партии кнопку «Удача».'}`;
    } else if (mine.status === 'returned') {
      line = 'Ничья или отмена — все карты вернулись владельцам.';
    }
    const perk = mine.status === 'won' ? gained.find(card => card.perk && !card.burned)?.perk : null;
    const perkLine = perk ? `<p class="gt-result-perk">${P.icon('gift')}<span><b>На обороте бонус: ${safe(perk.title)}</b>${P.perkWhere(perk) ? `<small>${P.perkWhere(perk)}</small>` : ''}</span></p>` : '';
    const animate = Boolean(P.fx) && settled && !heroResultPlayed && shown.length > 0;
    if (settled) heroResultPlayed = true;
    heroResultKey = key;
    // Карты соперника после боя открыты: видно, чем он играл
    const reveal = settled && other?.cards?.length ? resultDeck(other.cards, 'Колода соперника') : '';
    box.innerHTML = `<div class="gt-result-cards-row" data-count="${shown.length}">${shown.map(card => P.flipCard(card, {flipped: !(animate && mine.status === 'won'), comboName: card.combo_name})).join('')}</div><p>${safe(line)}</p>${perkLine}${reveal}${hero.training ? '' : `<a class="gt-btn gt-btn-ghost gt-btn-wide" href="${base}/collection.php">Коллекция</a>`}`;
    bindResultDeck(box.querySelector('.gt-result-foe'), other?.cards, `Колода: ${deckOwner(other?.user_id)}`);
    box.hidden = false;
    const els = [...box.querySelectorAll('.gt-result-cards-row .pk-card')];
    if (!animate) {
      els.forEach(el => el.classList.add(mine.status === 'won' ? 'is-won-card' : mine.status === 'lost' ? 'is-lost-card' : 'is-back-card'));
      if (settled) maybeCelebrateCollector(data);
      return;
    }
    P.result({status: mine.status, cards: els.map((el, i) => ({el, burned: Boolean(shown[i].burned)}))}).then(() => maybeCelebrateCollector(data));
  }

  function maybeCelebrateCollector(data) {
    const me = (data.players || []).find(player => Number(player.user_id) === userId);
    if (collectorAtStart !== false || !me?.collector || !window.PokerCards?.celebrate) return;
    collectorAtStart = true;
    window.PokerCards.celebrate('Коллекционер РефСейл', 'Вы собрали всю коллекцию! Титул, золотая рамка и эффект ника уже ваши.');
  }

  async function loadChat() {
    if (chatRequest) chatRequest.abort();
    const controller = new AbortController();
    chatRequest = controller;
    try {
      const response = await fetch(base + '/api/chat_list.php?channel=room&room_id=' + roomId, {cache: 'no-store', signal: controller.signal});
      const data = await response.json();
      if (!response.ok || !data.ok) return;
      showChatModeration(data.warning, data.mute);
      const signature = JSON.stringify([data.messages || [], fansHidden]);
      if (signature === lastChatSignature) return;
      lastChatSignature = signature;
      const box = $('#roomChatMessages');
      const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 70;
      box.innerHTML = '';
      let newestId = lastChatId;
      let shouldNotify = false, shouldSound = false;
      const messages = (data.messages || []).filter(message => !(message.spectator && fansHidden));

      if (!messages.length) box.innerHTML = '<p class="gt-empty">Сообщений пока нет. Поздоровайтесь!</p>';
      messages.forEach(message => {
        const messageId = Number(message.id || 0);
        newestId = Math.max(newestId, messageId);
        if (chatInitialized && messageId > lastChatId && Number(message.user_id) !== userId) { shouldNotify = true; if (!message.spectator || spectator) shouldSound = true; }
        const item = document.createElement('article');
        item.className = 'chat-message gt-chat-msg';
        item.innerHTML = `<header><button class="chat-profile-link player-action-trigger" type="button" aria-haspopup="menu" aria-expanded="false"></button>${message.spectator ? '<em class="gt-chat-fan">зритель</em>' : ''}<time></time></header><p></p>`;
        const name = item.querySelector('button');
        name.textContent = message.username;
        name.dataset.playerId = String(message.user_id);
        name.dataset.playerName = message.username;
        name.dataset.mentionTarget = '#roomChatInput';
        applyNicknameStyle(name, message.nickname_style || {primary: message.nickname_color});
        item.querySelector('time').textContent = new Date(message.created_at.replace(' ', 'T')).toLocaleTimeString('ru-RU', {hour: '2-digit', minute: '2-digit'});
        item.querySelector('p').textContent = message.message;
        box.appendChild(item);
      });

      if (shouldNotify) {
        // Болельщики пишут часто: игрока за столом звуком не отвлекаем, хватит точки на кнопке чата
        if (shouldSound) playChatSound();
        if (!chatIsVisible()) setChatUnread(true);
      }
      lastChatId = newestId;
      chatInitialized = true;
      if (nearBottom || !chatIsVisible()) box.scrollTop = box.scrollHeight;
    } catch (error) {
      if (error.name !== 'AbortError') console.warn('Poker Wars chat:', error);
    } finally {
      if (chatRequest === controller) chatRequest = null;
    }
  }

  function ensureAudioContext() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      audioContext = audioContext || new AudioContextClass();
      if (audioContext.state === 'suspended') {
        const resumeResult = audioContext.resume();
        if (resumeResult && typeof resumeResult.catch === 'function') resumeResult.catch(() => {});
      }
      return audioContext;
    } catch (_) {
      return null;
    }
  }

  function playTone(startFrequency, endFrequency, duration, volume = 0.08) {
    if (!soundEnabled) return;
    const context = ensureAudioContext();
    if (!context) return;
    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime;
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(Math.max(20, Number(startFrequency) || 220), start);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, Number(endFrequency) || 110), start + Math.max(0.03, duration * 0.78));
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.001, Number(volume) || 0.08), start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(0.05, Number(duration) || 0.15));
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + Math.max(0.08, Number(duration) || 0.15) + 0.03);
    } catch (_) {
      // Audio effects are optional and must never interrupt gameplay.
    }
  }

  function updateSoundToggle() {
    const button = $('#chatSoundToggle');
    if (!button) return;
    button.setAttribute('aria-pressed', soundEnabled ? 'true' : 'false');
    button.classList.toggle('is-muted', !soundEnabled);
    const label = button.querySelector('span');
    if (label) label.textContent = soundEnabled ? 'Звуки: включены' : 'Звуки: выключены';
    const use = button.querySelector('use');
    if (use) use.setAttribute('href', `${base}/assets/icons.svg#icon-${soundEnabled ? 'sound' : 'muted'}`);
  }

  function updateMusicToggle() {
    const button = $('#tableMusicToggle');
    const audio = $('#tableMusicAudio');
    if (!button) return;
    button.hidden = !tableMusicAvailable;
    const playing = Boolean(musicEnabled && audio && !audio.paused && !audio.ended);
    button.setAttribute('aria-pressed', playing ? 'true' : 'false');
    button.classList.toggle('is-muted', !playing);
    button.classList.toggle('is-playing', playing);
    const label = button.querySelector('span');
    if (label) {
      label.textContent = playing
        ? 'Музыка: играет'
        : (musicEnabled ? 'Музыка: после касания' : 'Музыка: выключена');
    }
  }

  async function startTableMusic() {
    if (!tableMusicAvailable || !musicEnabled) return false;
    const audio = $('#tableMusicAudio');
    if (!audio) return false;
    audio.volume = Math.max(0.08, tableMusicVolume);
    audio.loop = true;
    try {
      await audio.play();
      updateMusicToggle();
      return true;
    } catch (error) {
      console.warn('Poker Wars music:', error);
      updateMusicToggle();
      return false;
    }
  }

  function stopTableMusic() {
    const audio = $('#tableMusicAudio');
    if (audio) audio.pause();
    updateMusicToggle();
  }


  function armTableMusicAutostart() {
    if (!tableMusicAvailable || !musicEnabled || musicGestureBound) return;
    musicGestureBound = true;

    const tryFromGesture = async event => {
      if (event && event.target && event.target.closest && event.target.closest('#tableMusicToggle')) return;
      if (!musicEnabled || document.hidden) return;
      const started = await startTableMusic();
      if (!started) return;
      document.removeEventListener('pointerdown', tryFromGesture, true);
      document.removeEventListener('touchstart', tryFromGesture, true);
      document.removeEventListener('keydown', tryFromGesture, true);
      musicGestureBound = false;
    };

    document.addEventListener('pointerdown', tryFromGesture, true);
    document.addEventListener('touchstart', tryFromGesture, true);
    document.addEventListener('keydown', tryFromGesture, true);
  }

  function playChatSound() { playTone(720, 980, 0.18, 0.10); }
  // Стук костей — короткий отфильтрованный шум, а не «пик»: звучит как кость о стол
  let noiseBuffer = null;
  function playNoise({duration = .05, volume = .1, frequency = 1800, q = 1.2, delay = 0}) {
    if (!soundEnabled || document.hidden) return;
    const context = ensureAudioContext();
    if (!context) return;
    try {
      if (!noiseBuffer) {
        noiseBuffer = context.createBuffer(1, Math.round(context.sampleRate * .4), context.sampleRate);
        const channel = noiseBuffer.getChannelData(0);
        for (let i = 0; i < channel.length; i += 1) channel[i] = Math.random() * 2 - 1;
      }
      const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
      const start = context.currentTime + delay;
      source.buffer = noiseBuffer;
      filter.type = 'bandpass'; filter.frequency.value = frequency; filter.Q.value = q;
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
      source.connect(filter); filter.connect(gain); gain.connect(context.destination);
      source.start(start, Math.random() * .2, duration + .02);
    } catch (_) { /* звук необязателен */ }
  }
  function playShakeSound() {
    for (let i = 0; i < 6; i += 1) playNoise({duration: .035, volume: .05, frequency: 2200 + Math.random() * 1400, q: 2, delay: i * .065 + Math.random() * .02});
  }
  function playKnockSound(force = 1) {
    playNoise({duration: .06, volume: .22 * force, frequency: 900 + Math.random() * 500, q: 1.4});
    playNoise({duration: .03, volume: .12 * force, frequency: 3000 + Math.random() * 800, q: 2});
  }
  function playTurnSound() { playTone(520, 560, .16, .045); window.setTimeout(() => playTone(780, 800, .22, .04), 130); }
  function playCelebrationSound(score) {
    if (!soundEnabled) return;
    const key = String(score?.category_key || '');

    if (key === 'poker') {
      playTone(520, 760, 0.18, 0.11);
      window.setTimeout(() => playTone(760, 1040, 0.16, 0.10), 110);
      window.setTimeout(() => playTone(1040, 1420, 0.20, 0.09), 240);
      window.setTimeout(() => playTone(1420, 1820, 0.24, 0.08), 390);
      window.setTimeout(() => playTone(980, 1580, 0.28, 0.08), 560);
      return;
    }

    if (key === 'four_kind' || key === 'full_house') {
      playTone(480, 660, 0.16, 0.10);
      window.setTimeout(() => playTone(660, 920, 0.16, 0.09), 130);
      window.setTimeout(() => playTone(920, 1180, 0.18, 0.08), 300);
      return;
    }

    if (key === 'large_straight' || key === 'small_straight') {
      playTone(560, 720, 0.14, 0.09);
      window.setTimeout(() => playTone(720, 940, 0.16, 0.08), 150);
      window.setTimeout(() => playTone(940, 1180, 0.16, 0.07), 320);
      return;
    }

    playTone(460, 580, 0.14, 0.08);
    window.setTimeout(() => playTone(580, 740, 0.12, 0.07), 150);
  }

  $('#chatSoundToggle')?.addEventListener('click', () => {
    soundEnabled = !soundEnabled;writeStorage('pokerwars_room_chat_sound', soundEnabled ? 'on' : 'off');updateSoundToggle();if (soundEnabled) playChatSound();
  });
  $('#tableMusicToggle')?.addEventListener('click', async () => {
    const audio = $('#tableMusicAudio');
    const isPlaying = Boolean(audio && !audio.paused && !audio.ended);

    if (isPlaying) {
      musicEnabled = false;
      writeStorage('pokerwars_table_music_v2', 'off');
      stopTableMusic();
      showToast('Музыка за столом выключена.', 'info');
      return;
    }

    musicEnabled = true;
    writeStorage('pokerwars_table_music_v2', 'on');
    const started = await startTableMusic();
    if (started) {
      showToast('Классический покер-джаз включён.', 'success');
    } else {
      armTableMusicAutostart();
      showToast('Музыка включится после следующего касания по столу.', 'info');
      updateMusicToggle();
    }
  });
  document.addEventListener('visibilitychange', () => {
    const audio = $('#tableMusicAudio');
    if (!audio) return;
    if (document.hidden) {
      audio.pause();
      updateMusicToggle();
    } else if (musicEnabled) {
      startTableMusic();
    }
  });
  $('#tableMusicAudio')?.addEventListener('play', updateMusicToggle);
  $('#tableMusicAudio')?.addEventListener('pause', updateMusicToggle);
  $('#tableMusicAudio')?.addEventListener('error', () => {
    musicEnabled = false;
    writeStorage('pokerwars_table_music_v2', 'off');
    updateMusicToggle();
    showToast('Не удалось загрузить музыкальный файл.', 'error');
  });
  updateSoundToggle();
  updateMusicToggle();
  if (musicEnabled) {
    startTableMusic().then(started => {
      if (!started) armTableMusicAutostart();
    });
  }

  $('#roomChatForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const input = $('#roomChatInput');
    const message = input.value.trim();
    if (!message) return;
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await api('/api/chat_send.php', {method: 'POST', body: JSON.stringify({channel: 'room', room_id: roomId, message})});
      input.value = '';
      await loadChat();
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      submit.disabled = false;
    }
  });

  function showChatModeration(warning, mute) {
    let banner = document.getElementById('chatModerationBanner');
    if (!warning && !(mute && mute.active)) {
      if (banner) banner.remove();
      return;
    }
    const key = warning ? 'warning-' + warning.id : 'mute-' + (mute.until || 'active');
    if (sessionStorage.getItem('pokerwars-' + key) === 'dismissed') return;
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'chatModerationBanner';
      banner.className = 'chat-moderation-banner';
      document.body.appendChild(banner);
    }
    const text = mute && mute.active
      ? 'Чат отключён до ' + new Date(mute.until.replace(' ', 'T')).toLocaleString('ru-RU')
      : 'Предупреждение администратора: ' + warning.message;
    banner.innerHTML = '<span>!</span><b></b><button type="button">×</button>';
    banner.querySelector('b').textContent = text;
    banner.querySelector('button').onclick = () => {
      sessionStorage.setItem('pokerwars-' + key, 'dismissed');
      banner.remove();
    };
  }

  /* ───── Зрители: счётчик, «болею за», реакции ───── */
  const CHEERS = {clap: '👏', fire: '🔥', love: '❤️', wow: '😱', laugh: '😂', luck: '🍀'};
  const CHEERS_ON_TABLE = 7;
  const ownCheers = [];

  function renderFans(data) {
    const info = data?.spectators;
    const count = Number(info?.count || 0);
    const chip = $('#viewers');
    if (chip) { chip.hidden = !count || fansHidden; chip.querySelector('b').textContent = String(count); }
    $$('.gt-seat[data-user-id]').forEach(seat => {
      const fans = fansHidden ? 0 : Number(info?.fans?.[seat.dataset.userId] || 0);
      let badge = seat.querySelector('.gt-seat-fans');
      if (!fans) { badge?.remove(); return; }
      if (!badge) {
        badge = document.createElement('i');
        badge.className = 'gt-seat-fans';
        seat.querySelector('.gt-avatar')?.append(badge);
      }
      badge.textContent = String(fans);
      badge.title = `Болеют: ${fans}`;
    });
    if (spectator) renderFanSides(data);
  }

  function renderFanSides(data) {
    const box = $('#fanSides');
    if (!box) return;
    const seated = data.players.filter(player => !player.left).sort((a, b) => Number(a.seat_no) - Number(b.seat_no));
    const mine = Number(data.spectators?.mine || 0);
    const key = JSON.stringify([seated.map(player => player.user_id), mine]);
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.replaceChildren(...seated.map(player => {
      const button = document.createElement('button');
      const on = Number(player.user_id) === mine;
      button.type = 'button';
      button.className = on ? 'is-on' : '';
      button.setAttribute('aria-pressed', String(on));
      button.innerHTML = `${iconSvg('heart')}<span></span>`;
      button.querySelector('span').textContent = player.username;
      button.addEventListener('click', () => chooseSide(on ? 0 : Number(player.user_id)));
      return button;
    }));
  }

  async function chooseSide(playerId) {
    try {
      const result = await api('/api/spectate.php', {method: 'POST', body: JSON.stringify({room_id: roomId, action: 'support', user_id: playerId})});
      if (!lastState) return;
      lastState.spectators = result.spectators;
      renderFans(lastState);
      const seat = seatOf(playerId);
      if (seat) { ownCheers.push({key: `love-${seat}`, at: Date.now()}); floatCheer('love', seat); }
    } catch (error) { showToast(error.message, 'info'); }
  }

  const seatOf = playerId => Number(lastState?.players?.find(player => Number(player.user_id) === Number(playerId))?.seat_no || 0);

  /** Своя реакция видна сразу; когда она вернётся по общему каналу — второй раз не показываем. */
  function receiveCheer(code, seat) {
    const now = Date.now();
    while (ownCheers.length && now - ownCheers[0].at > 5000) ownCheers.shift();
    const own = ownCheers.findIndex(item => item.key === `${code}-${seat}`);
    if (own >= 0) { ownCheers.splice(own, 1); return; }
    floatCheer(code, seat);
  }

  /** Реакция всплывает к месту игрока (или у края стола, если болеют за всех) и мягко тает. */
  function floatCheer(code, seat) {
    const layer = $('#cheers');
    if (!layer || !CHEERS[code] || fansHidden || document.hidden || layer.childElementCount >= CHEERS_ON_TABLE) return;
    const player = lastState?.players?.find(item => Number(item.seat_no) === seat);
    const target = player && document.querySelector(`.gt-seat[data-user-id="${Number(player.user_id)}"]`);
    const area = layer.getBoundingClientRect();
    if (!area.width) return;
    const calm = document.documentElement.classList.contains('motion-calm');
    const item = document.createElement('span');
    item.textContent = CHEERS[code];
    let x, y, rise;
    if (target) {
      const rect = target.getBoundingClientRect();
      x = rect.left - area.left + rect.width * (.2 + Math.random() * .6);
      y = rect.bottom - area.top + 74;
      rise = 66;
    } else {
      x = Math.random() < .5 ? 22 + Math.random() * 26 : area.width - 22 - Math.random() * 26;
      y = area.height - 40;
      rise = Math.min(190, area.height * .34);
    }
    item.style.left = `${Math.max(16, Math.min(area.width - 16, x))}px`;
    item.style.top = `${y}px`;
    layer.append(item);
    const sway = (Math.random() < .5 ? -1 : 1) * (7 + Math.random() * 9);
    const frames = calm
      ? [{opacity: 0}, {opacity: 1, offset: .25}, {opacity: 1, offset: .7}, {opacity: 0}]
      : [
        {opacity: 0, transform: 'translate(-50%, 0) scale(.6)'},
        {opacity: 1, transform: `translate(calc(-50% + ${sway * .5}px), ${-rise * .28}px) scale(1.06)`, offset: .2},
        {opacity: 1, transform: `translate(calc(-50% + ${sway}px), ${-rise * .68}px) scale(1)`, offset: .62},
        {opacity: 0, transform: `translate(calc(-50% + ${sway * .4}px), ${-rise}px) scale(.92)`},
      ];
    const move = item.animate(frames, {duration: 3400 + Math.random() * 500, easing: 'cubic-bezier(.33, .1, .35, 1)', fill: 'both'});
    move.onfinish = move.oncancel = () => item.remove();
  }

  let cheerReadyAt = 0;
  $$('[data-cheer]').forEach(button => button.addEventListener('click', async () => {
    const now = Date.now();
    if (now < cheerReadyAt || !lastState) return;
    cheerReadyAt = now + 1000;
    const code = button.dataset.cheer, seat = seatOf(lastState.spectators?.mine);
    button.animate?.([{transform: 'scale(1)'}, {transform: 'scale(1.18)', offset: .35}, {transform: 'scale(1)'}], {duration: 420, easing: 'cubic-bezier(.3, .7, .3, 1)'});
    ownCheers.push({key: `${code}-${seat}`, at: now});
    floatCheer(code, seat);
    try { await api('/api/spectate.php', {method: 'POST', body: JSON.stringify({room_id: roomId, action: 'cheer', code})}); }
    catch (_) { ownCheers.pop(); }
  }));

  const fansToggle = $('#fansToggle');
  function updateFansToggle() {
    if (!fansToggle) return;
    fansToggle.setAttribute('aria-pressed', String(!fansHidden));
    fansToggle.classList.toggle('is-muted', fansHidden);
    fansToggle.querySelector('span').textContent = fansHidden ? 'Зрители: скрыты' : 'Зрители: показаны';
  }
  fansToggle?.addEventListener('click', () => {
    fansHidden = !fansHidden;
    writeStorage('pokerwars_hide_fans', fansHidden ? 'on' : 'off');
    updateFansToggle();
    if (fansHidden) $('#cheers')?.replaceChildren();
    if (lastState) renderFans(lastState);
    loadChat();
  });
  updateFansToggle();

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, character => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;'}[character]));
  }

  // ───── Panel: score sheet, chat and moves are tabs of one panel; on narrow screens a sheet ─────
  const compactQuery = window.matchMedia('(max-width: 1099px)');
  const sidePanel = $('#sidePanel');
  const sheetBackdrop = $('.gt-sheet-backdrop');
  let activeTab = 'score';
  let sheetOpen = false;

  function chatIsVisible() {
    return activeTab === 'chat' && (!compactQuery.matches || sheetOpen) && !document.hidden;
  }
  function setChatUnread(on) {
    $$('[data-chat-unread]').forEach(dot => { dot.hidden = !on; });
  }
  function selectTab(name) {
    activeTab = name;
    $$('.gt-tabs [data-tab]').forEach(tab => tab.setAttribute('aria-selected', tab.dataset.tab === name ? 'true' : 'false'));
    $$('.gt-tab-panel').forEach(panel => { panel.hidden = panel.dataset.panel !== name; });
    if (name === 'chat') {
      setChatUnread(false);
      const box = $('#roomChatMessages');
      if (box) box.scrollTop = box.scrollHeight;
    }
  }
  function openSheet(name) {
    if (name) selectTab(name);
    if (!compactQuery.matches) { if (name === 'chat') $('#roomChatInput')?.focus(); return; }
    sheetOpen = true;
    sidePanel?.classList.add('is-open');
    if (sheetBackdrop) sheetBackdrop.hidden = false;
    if (activeTab === 'chat') setChatUnread(false);
  }
  function closeSheet() {
    sheetOpen = false;
    sidePanel?.classList.remove('is-open');
    if (sheetBackdrop) sheetBackdrop.hidden = true;
  }
  $$('.gt-tabs [data-tab]').forEach(tab => tab.addEventListener('click', () => selectTab(tab.dataset.tab)));
  $$('[data-sheet-open]').forEach(button => button.addEventListener('click', () => openSheet(button.dataset.sheetOpen)));
  $$('[data-sheet-close]').forEach(button => button.addEventListener('click', closeSheet));
  compactQuery.addEventListener?.('change', () => { if (!compactQuery.matches) closeSheet(); });
  // "Mention" in the player menu writes into the chat box — make sure it can be seen.
  document.addEventListener('click', event => {
    if (event.target.closest('[data-player-action="mention"]')) openSheet('chat');
  }, true);

  // ───── Settings menu ─────
  const menuToggle = $('#tableMenuToggle');
  const tableMenu = $('#tableMenu');
  function closeTableMenu() {
    if (!tableMenu || tableMenu.hidden) return;
    tableMenu.hidden = true;
    menuToggle?.setAttribute('aria-expanded', 'false');
  }
  menuToggle?.addEventListener('click', event => {
    event.stopPropagation();
    const open = tableMenu.hidden;
    tableMenu.hidden = !open;
    menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.addEventListener('click', event => {
    if (tableMenu && !tableMenu.hidden && !event.target.closest('.gt-menu')) closeTableMenu();
  });

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (celebrationVisible) { hideCelebration(); return; }
    // Every dialog on this page has to close the same way a player expects it to.
    const open = ['#rulesModal', '#inviteFriendModal'].map(id => $(id)).find(node => node && !node.hidden);
    if (open) { closeGameModal('#' + open.id); return; }
    if (tableMenu && !tableMenu.hidden) { closeTableMenu(); menuToggle?.focus(); return; }
    if (sheetOpen) closeSheet();
  });

  let lastModalOpener = null;
  function openGameModal(selector, opener) {
    const modal = $(selector);
    if (!modal) return;
    lastModalOpener = opener || document.activeElement;
    modal.hidden = false;
    // Move focus into the dialog so keyboard and screen-reader users land inside it.
    modal.querySelector('.gt-modal-close, button, a, input')?.focus();
  }
  function closeGameModal(selector) {
    const modal = $(selector);
    if (modal) modal.hidden = true;
    lastModalOpener?.focus?.();
  }

  turnRingTimer = window.setInterval(() => updateTurnRing(), 1000);

  /*
   * Мгновенные обновления стола (сервис poker-live, Server-Sent Events). Пока поток
   * открыт, стол не опрашивается каждые 1,8 с: соперник бросил, записал очки, сел за
   * стол или написал в чат — сервер сразу присылает «стол изменился», и состояние
   * забирается одним запросом. Опрос остаётся редким страховочным, а частым — только
   * там, где события рождает сам опрос: ход бота, истёкший таймер хода, сбор на
   * турнирный матч. Нет потока (старый браузер, сервис недоступен) — опрос как раньше.
   */
  const FAST_POLL_MS = 1800;
  const LIVE_POLL_MS = 15000;
  function pokeState() { if (typeof stopStatePolling?.now === 'function') stopStatePolling.now(); else loadState(); }
  function pokeChat() { if (typeof stopChatPolling?.now === 'function') stopChatPolling.now(); else loadChat(); }
  function liveConnect(token) {
    liveToken = token || liveToken;
    if (!('EventSource' in window) || !liveToken || liveSource || resultShown || document.hidden) return;
    window.clearTimeout(liveRetryTimer);
    const source = new EventSource(base + '/live?t=' + encodeURIComponent(liveToken));
    liveSource = source;
    source.addEventListener('hello', () => {
      // (Пере)подключились: что-то могло измениться, пока потока не было
      const wasOff = !liveOk;
      liveOk = true;
      if (wasOff) { pokeState(); pokeChat(); }
    });
    source.addEventListener('room', event => {
      let news = {kind: 'state'};
      try { news = JSON.parse(event.data); } catch (_) {}
      if (news.kind === 'cheer') { receiveCheer(String(news.code || ''), Number(news.seat || 0)); return; }
      // Зрителей может быть много: их запросы разносим по времени, игроки спрашивают сразу
      const poke = news.kind === 'chat' ? pokeChat : pokeState;
      if (spectator) window.setTimeout(poke, Math.random() * 700); else poke();
    });
    source.onerror = () => {
      // Поток оборвался: сразу спросить стол и до возвращения потока опрашивать часто
      // (иначе следующий опрос ждал бы прежней спокойной паузы до 15 с)
      if (liveOk) { liveOk = false; pokeState(); pokeChat(); }
      if (source.readyState === EventSource.CLOSED) {
        // Отказ сервиса (пропуск истёк, сервис перегружен): новый пропуск придёт со следующим состоянием
        source.close();
        if (liveSource === source) liveSource = null;
        liveRetryTimer = window.setTimeout(() => liveConnect(), 10000);
      }
    };
  }
  function stopLive() {
    window.clearTimeout(liveRetryTimer);
    if (liveSource) { liveSource.close(); liveSource = null; }
    liveOk = false;
  }
  window.addEventListener('pagehide', stopLive);
  // Скрытая вкладка не держит поток: через минуту он закрывается (стол в фоне и так
  // опрашивается редко), при возвращении на вкладку — открывается снова
  let liveHideTimer = 0;
  document.addEventListener('visibilitychange', () => {
    window.clearTimeout(liveHideTimer);
    if (document.hidden) liveHideTimer = window.setTimeout(stopLive, 60000);
    else liveConnect();
  });
  /** Ход бота и конец таймера вызывают опросы игроков; зрители лишь подстраховывают — реже и вразнобой. */
  function fanPollDelay() {
    if (!liveOk) return 3000 + Math.random() * 800;
    const left = turnDeadlineMs ? turnDeadlineMs - (Date.now() + serverClockOffsetMs) : LIVE_POLL_MS;
    return Math.max(2500, Math.min(LIVE_POLL_MS, left + 1500)) + Math.random() * 2500;
  }
  function statePollDelay() {
    if (spectator) return fanPollDelay();
    if (!liveOk || !lastState) return FAST_POLL_MS;
    const room = lastState.room || {};
    const t = lastState.tournament;
    // Сбор на турнирный матч засчитывает опрос стола
    if (t && room.status === 'waiting') return 2500;
    if (room.status === 'playing') {
      const current = (lastState.players || []).find(player => Number(player.user_id) === Number(room.current_player_id));
      if (current?.is_bot) return FAST_POLL_MS; // бот ходит, когда стол спрашивают
      if (turnDeadlineMs) {
        const left = turnDeadlineMs - (Date.now() + serverClockOffsetMs);
        // К концу таймера — спросить стол: он засчитает автоход
        return left < 2500 ? FAST_POLL_MS : Math.min(LIVE_POLL_MS, left + 800);
      }
    }
    return LIVE_POLL_MS;
  }

  if (window.PokerWarsScheduler) {
    stopStatePolling = window.PokerWarsScheduler(loadState, statePollDelay, 8000);
    stopChatPolling = window.PokerWarsScheduler(loadChat, () => (liveOk ? 30000 : 3500), 20000);
  } else {
    loadState();
    loadChat();
    const stateTimer = window.setInterval(() => { if (!rollInFlight) loadState(); }, 1800);
    const chatTimer = window.setInterval(loadChat, 3500);
    stopStatePolling = () => window.clearInterval(stateTimer);
    stopChatPolling = () => window.clearInterval(chatTimer);
  }
})();
