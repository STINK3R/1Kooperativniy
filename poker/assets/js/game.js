(() => {
  'use strict';

  const root = document.querySelector('[data-game]');
  if (!root) return;

  const roomId = Number(root.dataset.roomId || 0);
  const userId = Number(root.dataset.userId || 0);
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
  let lastBotRollSignature = '';
  let botRollAnimationTimer = 0;
  let seenScoreKeys = new Set();
  let celebrationQueue = [];
  let celebrationVisible = false;
  let celebrationTimer = 0;
  let celebrationReady = false;
  let rollReactionVisible = false;
  let rollReactionTimer = 0;
  let lastRollReactionKey = '';
  let rollReactionReady = false;
  let stopStatePolling = null;
  let stopChatPolling = null;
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
    if (!response.ok || !data.ok) throw new Error(data.error || 'Ошибка запроса.');
    return data;
  }

  function showToast(message, type = 'info') {
    let toast = document.getElementById('pwGameToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'pwGameToast';
      toast.className = 'pw-game-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      toast.innerHTML = '<span></span><b></b>';
      document.body.appendChild(toast);
    }
    toast.className = `pw-game-toast is-${type}`;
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

  function reactionPools(data, outcome, self) {
    const items = Array.isArray(data?.combo_gif_items) ? data.combo_gif_items : [];
    const selections = Array.isArray(data?.gif_selections) ? data.gif_selections : [];
    const selected = new Map();
    selections.forEach(item => {
      if (String(item.outcome) === outcome) selected.set(Number(item.item_id), Math.max(1, Math.min(5, Number(item.weight || 3))));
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

  function pickReactionGif(data, outcome, self) {
    const pool = reactionPools(data, outcome, self);
    if (!pool.length) return '';
    const total = pool.reduce((sum, item) => sum + item.chance, 0);
    let roll = Math.random() * total;
    for (const item of pool) {
      roll -= item.chance;
      if (roll <= 0) return item.path;
    }
    return pool[pool.length - 1].path;
  }

  function rollFormula(dice) {
    const values = (dice || []).map(Number).filter(value => value >= 1 && value <= 6);
    return values.length ? values.join(' + ') : '—';
  }

  function getRollPreview(data, self) {
    const turn = data?.turn;
    const categories = Array.isArray(data?.rules?.categories) ? data.rules.categories : [];
    const open = categories.filter(item => !item.played);
    // On my own roll the preview must follow the row I actually selected, not the first
    // playable row of the plan. For an opponent show their best available result instead.
    const mine = self ? open.find(item => item.key === selectedCategory) : null;
    const best = open.filter(item => item.valid).sort((a, b) => Number(b.points || 0) - Number(a.points || 0))[0];
    const current = mine || best || open[0] || turn?.combination;
    return current || {points: 0, key: '', name: 'Результат броска', valid: false};
  }

  // The reaction art is up to ~700 KB. Without warming the cache the overlay shows an empty
  // frame for most of its lifetime on a phone, so preload every path the player can actually draw.
  const preloadedReactions = new Set();
  function preloadReactionArt(data) {
    const items = Array.isArray(data?.combo_gif_items) ? data.combo_gif_items : [];
    items.forEach(item => {
      ['positive_self', 'positive_opponent', 'negative_self', 'negative_opponent'].forEach(field => {
        const path = String(item?.[field] || '');
        if (!path || preloadedReactions.has(path)) return;
        preloadedReactions.add(path);
        const image = new Image();
        image.decoding = 'async';
        image.src = base + path;
      });
    });
  }

  // The server holds the table (game_rooms.celebration_until) while the reaction plays. Keep the
  // overlay on screen for exactly that long so the controls never sit dead behind a finished GIF.
  function reactionHoldMs(data, fallback) {
    const until = data?.room?.celebration_until ? Date.parse(data.room.celebration_until) : 0;
    if (!until) return fallback;
    const remaining = until - (Date.now() + serverClockOffsetMs);
    return Math.max(1200, Math.min(8000, remaining + 180));
  }

  function hideRollReaction() {
    const overlay = $('#rollReactionOverlay');
    if (!overlay) return;
    window.clearTimeout(rollReactionTimer);
    rollReactionVisible = false;
    overlay.classList.remove('is-visible');
    window.setTimeout(() => {
      if (rollReactionVisible) return;
      overlay.hidden = true;
      if (!lastState) return;
      // The dice were disabled while the reaction was on screen. render() is skipped when the
      // polled state has not changed, so they must be re-enabled here or holding becomes impossible.
      const myTurn = lastState.room?.status === 'playing' && Number(lastState.room?.current_player_id) === userId;
      renderDice(lastState.turn, myTurn);
      renderControls(lastState.turn, myTurn, lastState.room?.status, lastState.rules);
    }, 180);
  }

  function showRollReaction(data) {
    const overlay = $('#rollReactionOverlay');
    const img = $('#rollReactionGif');
    const owner = $('#rollReactionOwner');
    const playerName = $('#rollReactionPlayer');
    const points = $('#rollReactionPoints');
    const formula = $('#rollReactionFormula');
    const turn = data?.turn;
    const players = data?.players || [];
    const player = players.find(item => Number(item.user_id) === Number(turn?.user_id));
    if (!overlay || !img || !owner || !playerName || !points || !formula || !turn || Number(turn.rolls_used) < 1) return;

    const self = Number(turn.user_id) === userId;
    const preview = getRollPreview(data, self);
    const numericPoints = Number(preview?.points || 0);
    const outcome = numericPoints < 0 ? 'negative' : 'positive';
    const gif = pickReactionGif(data, outcome, self);
    owner.textContent = self ? 'Мой ход' : 'Соперник · ход';
    playerName.textContent = String(player?.username || 'Игрок');
    points.textContent = `${numericPoints > 0 ? '+' : ''}${numericPoints}`;
    formula.textContent = rollFormula(turn.dice);
    if (gif) { img.src = base + gif; img.alt = `${self ? 'Моя' : 'Соперника'} реакция`; img.hidden = false; } else img.hidden = true;
    overlay.classList.toggle('is-negative', outcome === 'negative');
    overlay.classList.toggle('is-self', self);
    overlay.classList.toggle('is-opponent', !self);
    overlay.hidden = false;
    rollReactionVisible = true;
    requestAnimationFrame(() => overlay.classList.add('is-visible'));
    try { playRollReactionSound(outcome, self); } catch (_) {}
    window.clearTimeout(rollReactionTimer);
    rollReactionTimer = window.setTimeout(() => hideRollReaction(), reactionHoldMs(data, 2600));
  }

  function detectRollReaction(data) {
    const turn = data?.turn;
    if (!turn) return;
    const key = `${turn.user_id}-${data.room?.current_round}-${turn.rolls_used}-${(turn.dice || []).join(',')}`;
    if (!rollReactionReady) {
      lastRollReactionKey = key;
      rollReactionReady = true;
      return;
    }
    if (Number(turn.rolls_used) < 1) {
      lastRollReactionKey = key;
      return;
    }
    if (key !== lastRollReactionKey) {
      lastRollReactionKey = key;
      showRollReaction(data);
    }
  }

  function hideCelebration() {
    const overlay = $('#comboCelebrateOverlay');
    const card = overlay?.querySelector('.pw-game-celebration-card');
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
    }, 220);
  }

  // A full-screen overlay must always be dismissible: the button, a tap outside, or Escape.
  $('#comboCelebrateOverlay')?.addEventListener('click', event => {
    if (!celebrationVisible) return;
    if (event.target.closest('[data-close-celebration]') || !event.target.closest('.pw-game-celebration-card')) hideCelebration();
  });

  function showNextCelebration() {
    if (celebrationVisible || !celebrationQueue.length) return;
    const score = celebrationQueue.shift();
    const overlay = $('#comboCelebrateOverlay');
    const card = overlay?.querySelector('.pw-game-celebration-card');
    const name = $('#celebrateComboName');
    const formula = $('#celebrateComboFormula');
    const total = $('#celebrateComboTotal');
    const owner = $('#celebrateOwner');
    const gif = $('#celebrateComboGif');
    if (!overlay || !card || !name || !formula || !total || !owner) return;

    const tier = celebrationTier(score);
    const outcome = String(score.result_mode || '') === 'negative' ? 'negative' : 'positive';
    const gifPath = pickReactionGif(lastState, outcome, Number(score.user_id) === userId);
    owner.textContent = Number(score.user_id) === userId
      ? `Вы записали: ${celebrationLabel(score)}`
      : `${score.player_name || 'Игрок'} записал(а): ${celebrationLabel(score).toLowerCase()}`;
    name.textContent = String(score.combination_name || 'Комбинация');
    formula.textContent = buildCelebrationBreakdown(score);
    total.textContent = formatNumber(score.points || 0);
    if (gif) { if (gifPath) { gif.src = base + gifPath; gif.hidden = false; } else gif.hidden = true; }
    card.classList.remove('is-tier-high', 'is-tier-medium', 'is-tier-simple');
    card.classList.toggle('is-outcome-negative', outcome === 'negative');
    card.classList.add(`is-tier-${tier}`);
    overlay.hidden = false;
    celebrationVisible = true;
    requestAnimationFrame(() => overlay.classList.add('is-visible'));
    try { playCelebrationSound(score); } catch (_) {}
    const duration = tier === 'high' ? 4300 : tier === 'medium' ? 3600 : 3000;
    celebrationTimer = window.setTimeout(() => hideCelebration(), duration);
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
    celebrationQueue.push(...fresh);
    if (celebrationQueue.length > 2) celebrationQueue = celebrationQueue.slice(-2);
    showNextCelebration();
  }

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
      if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось загрузить игровой стол.');
      if (data.gif_catalog_sent) {
        gifCatalog = {combo_gif_items: data.combo_gif_items || [], gif_selections: data.gif_selections || []};
        preloadReactionArt(gifCatalog);
      }
      if (gifCatalog) {
        data.combo_gif_items = gifCatalog.combo_gif_items;
        data.gif_selections = gifCatalog.gif_selections;
      }
      lastState = data;
      if (data.server_time) serverClockOffsetMs = Date.parse(data.server_time) - Date.now();
      turnDeadlineMs = data.turn?.deadline_at ? Date.parse(data.turn.deadline_at) : 0;
      const signatureTurn = data.turn ? {...data.turn} : null;
      if (signatureTurn) delete signatureTurn.remaining_seconds;
      const signature = JSON.stringify([data.room,data.players,data.scores,signatureTurn,data.rules,data.winner_ids,data.my_abandonment_reward]);
      if (connectionLost) {
        // The link is back: drop the warning even when the table itself has not changed.
        connectionLost = false;
        document.body.classList.remove('is-offline');
        lastStateSignature = '';
      }
      if (signature === lastStateSignature) return;
      lastStateSignature = signature;
      render(data);
    } catch (error) {
      if (error.name === 'AbortError') return;
      connectionLost = true;
      document.body.classList.add('is-offline');
      const status = $('#turnStatus');
      if (status) status.textContent = 'Нет связи с сервером. Пытаемся восстановить соединение…';
    } finally {
      if (stateRequest === controller) stateRequest = null;
    }
  }

  function render(data) {
    const {room,players,scores,turn,rules}=data;
    detectRollReaction(data);
    const activePlayers = players.filter(player => !player.left);
    const myTurn = room.status === 'playing' && Number(room.current_player_id) === userId;
    const currentPlayer = players.find(player => Number(player.user_id) === Number(room.current_player_id));
    const isBotTurn = room.status === 'playing' && Boolean(currentPlayer?.is_bot) && Boolean(turn);
    const botRollSignature = isBotTurn && Number(turn?.rolls_used || 0) > 0
      ? `${turn.user_id}-${room.current_round}-${turn.rolls_used}-${(turn.dice || []).join('')}`
      : '';
    const botRolled = Boolean(botRollSignature && botRollSignature !== lastBotRollSignature);
    const turnKey = turn ? `${turn.user_id}-${room.current_round}` : `${room.status}-${room.current_round}-${room.current_player_id || 0}`;

    if (botRolled) {
      try { beginDiceRollAnimation(); playDiceSound(); } catch (_) {}
    }
    lastBotRollSignature = botRollSignature;

    if (turnKey !== currentTurnKey) {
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

    setText('#roomName', room.name);
    setText('#roundNo', room.current_round);
    setText('#roundTotal',room.total_rounds||12);
    setText('#tableRoundFormat',room.total_rounds||12);
    setText('#tableRuleset',room.ruleset==='classic_school'?'Только школа':room.ruleset==='legacy'?'Клубный формат':'Полная игра');
    setText('#potValue', formatNumber(room.pot));
    setText('#activePlayersCount', data.active_count);

    renderSeats(players, room);
    renderDiceSkin(players, room);
    renderRoundHud(turn);
    renderDice(turn, myTurn);
    renderCombination(turn,room.status,rules,myTurn);
    renderControls(turn,myTurn,room.status,rules);
    renderActivePlayer(activePlayers, room);
    renderScoreRanking(players, room);
    renderScoreTable(players,scores,room.total_rounds||12,rules,data.average_score||0);
    renderMoveHistory(players, scores, room.current_round);
    renderWaitingLayer(data);
    renderTurnStatus(activePlayers, room, myTurn);
    captureNewCelebrations(activePlayers, scores);

    if (botRolled) {
      window.clearTimeout(botRollAnimationTimer);
      botRollAnimationTimer = window.setTimeout(() => finishDiceRollAnimation(), 720);
    }

    if ((room.status === 'finished' || room.status === 'cancelled') && !resultShown) {
      resultShown = true;
      showResult(data);
    }
  }

  function setText(selector, value) {
    const element = $(selector);
    if (element) element.textContent = String(value ?? '');
  }

  function seatAssignment(players) {
    const active = players.filter(player => !player.left);
    const self = active.find(player => Number(player.user_id) === userId) || players.find(player => Number(player.user_id) === userId);
    const others = active.filter(player => Number(player.user_id) !== userId).sort((a, b) => Number(a.seat_no) - Number(b.seat_no));
    const assignment = {self: self || null, west: null, north: null, east: null};
    if (others.length === 1) assignment.north = others[0];
    if (others.length === 2) {
      assignment.west = others[0];
      assignment.east = others[1];
    }
    if (others.length >= 3) {
      assignment.west = others[0];
      assignment.north = others[1];
      assignment.east = others[2];
    }
    return assignment;
  }

  function renderSeats(players, room) {
    const assignments = seatAssignment(players);
    Object.entries(assignments).forEach(([position, player]) => {
      const seat = document.querySelector(`[data-seat-position="${position}"]`);
      if (!seat) return;
      const trigger = seat.querySelector('.pw-seat-profile');
      const avatar = seat.querySelector('.pw-seat-avatar');
      const name = seat.querySelector('.pw-seat-copy strong');
      const detail = seat.querySelector('.pw-seat-copy small');
      const score = seat.querySelector('.pw-seat-score');
      const stack = seat.querySelector('.pw-seat-stack b');
      const status = seat.querySelector('.pw-seat-status');

      if (!player) {
        seat.className = `pw-player-seat seat-${position} is-empty`;
        trigger.hidden = true;
        trigger.removeAttribute('data-player-id');
        name.textContent = 'Свободное место';
        detail.textContent = 'Ожидание игрока';
        score.textContent = '—';
        stack.textContent = '0';
        status.textContent = 'Свободно';
        return;
      }

      const active = room.status === 'playing' && Number(room.current_player_id) === Number(player.user_id);
      const isSelf = Number(player.user_id) === userId;
      const initial = String(player.username || '?').trim().charAt(0).toUpperCase();
      const league = player.league || {short: 'Новичок', class: 'bronze'};

      seat.className = `pw-player-seat seat-${position}${active ? ' is-active' : ''}${isSelf ? ' is-self' : ''}${player.is_bot ? ' is-bot' : ''}${player.left ? ' is-left' : ''} league-${league.class || 'bronze'}`;
      trigger.hidden = false;
      trigger.dataset.playerId = String(player.user_id);
      trigger.dataset.playerName = player.username;
      trigger.dataset.mentionTarget = '#roomChatInput';
      avatar.querySelector('b').textContent = initial;
      avatar.querySelector('i').textContent = player.level;
      name.textContent = player.username;
      applyNicknameStyle(name, player.nickname_style || {primary: player.nickname_color});
      detail.textContent = `${player.is_bot ? 'Компьютер' : (league.short || 'Новичок')} · рейтинг ${formatNumber(player.rating)}`;
      score.textContent = `${formatNumber(player.total_score)} оч.`;
      stack.textContent = formatNumber(player.coins);
      status.textContent = active ? (player.is_bot ? 'Ход соперника' : 'Ход игрока') : isSelf ? 'Вы за столом' : (player.is_bot ? 'Компьютер' : 'В игре');
    });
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
  }

  function renderRoundHud(turn) {
    const rollsUsed = Number(turn?.rolls_used || 0);
    setText('#throwNo', rollsUsed);
    setText('#rollsLeft', Math.max(0, 3 - rollsUsed));
    $$('.pw-throw-dots i').forEach((dot, index) => {
      dot.classList.toggle('is-used', index < rollsUsed);
      dot.classList.toggle('is-current', index === rollsUsed && rollsUsed < 3);
    });
  }

  function renderDice(turn, myTurn) {
    const dice = turn?.dice || [0, 0, 0, 0, 0];
    const rollsUsed = Number(turn?.rolls_used || 0);
    $$('.pw-die').forEach((button, index) => {
      const value = Number(dice[index] || 0);
      const isHeld = Boolean(held[index]);
      button.dataset.value = String(value);
      button.classList.toggle('held', isHeld);
      button.disabled = !myTurn || !turn || rollsUsed < 1 || rollsUsed >= 3 || rollReactionVisible;
      button.querySelector('small').textContent = value < 1 ? 'Бросьте кость' : isHeld ? 'Нажмите, чтобы отпустить' : 'Нажмите, чтобы удержать';
      button.setAttribute('aria-label', `Кость ${index + 1}: ${value || 'ещё не брошена'}${isHeld ? ', удержана' : ''}`);
    });
  }

  function categoryPattern(category) {
    const fixed = {
      poker:[6,6,6,6,6], four_kind:[6,6,6,6,5], full_house:[6,6,6,5,5],
      large_straight:[2,3,4,5,6], small_straight:[1,2,3,4,1], chance:[1,3,3,6,4]
    };
    const school = {ones:1,twos:2,threes:3,fours:4,fives:5,sixes:6};
    if (fixed[category.key]) return fixed[category.key];
    if (school[category.key]) return [school[category.key],school[category.key],school[category.key],2,5];
    return [1,2,3,4,5];
  }

  function renderCombination(turn,roomStatus,rules,myTurn) {
    const categories=Array.isArray(rules?.categories)?rules.categories:[];
    const available=categories.filter(item=>!item.played);
    if(available.length && (!selectedCategory || !available.some(item=>item.key===selectedCategory))) {
      const valid=available.find(item=>item.valid);
      selectedCategory=(valid||available[0]).key;
    }
    if(!available.length) selectedCategory='';
    const selected=available.find(item=>item.key===selectedCategory) || turn?.combination || null;
    const playedCount=categories.filter(item=>item.played).length;
    const stageLabel=rules?.stage_name || 'Текущая комбинация';
    setText('#currentStageName',categories.length?`${stageLabel} · сыграно ${playedCount}/${categories.length}`:stageLabel);
    const name=selected?.name || (roomStatus==='waiting'?'Ожидание старта':available.length?'Сделайте первый бросок':'Все категории этапа заполнены');
    setText('#comboName',name);
    setText('#comboDescription',selected ? (selected.description||comboDescriptions[selected.key]||'Категория готова к записи') : available.length?'Бросьте кости и выберите доступную строку таблицы':'Переход к следующему этапу выполняется автоматически');
    const points=Number(selected?.points||0);
    setText('#comboPoints',`${points>0?'+':''}${points}`);
    const list=$('#categoryList');
    if(!list)return;
    const previousScroll=list.scrollLeft;
    const fragment=document.createDocumentFragment();
    list.innerHTML='';
    if(!categories.length){list.innerHTML='<li class="is-placeholder"><span>Ожидание доступных категорий</span><b>—</b></li>';return;}
    categories.forEach(category=>{
      const item=document.createElement('li');
      const played=Boolean(category.played);
      const crossed=played && category.played_status==='cross';
      item.dataset.comboKey=category.key;
      item.dataset.categoryState=played?(crossed?'cross':'played'):'available';
      item.className=[
        category.key===selectedCategory&&!played?'is-current':'',
        played?'is-played':'',
        crossed?'is-crossed':'',
        !played&&category.valid?'is-valid':'',
        !played&&!category.valid?'is-zero':''
      ].filter(Boolean).join(' ');
      const values=categoryPattern(category).map(value=>`<i>${value}</i>`).join('');
      const numericPoints=Number(category.points||0);
      const score=played?String(numericPoints):(category.valid||rules?.stage==='school'?(numericPoints>0?'+':'')+numericPoints:'—');
      const status=played?(crossed?'Прочерк':'Сыграно'):(category.valid?'Готово':'Доступно');
      item.innerHTML=`<button type="button" aria-label="${escapeHtml(category.name)}: ${status}"><span class="pw-category-copy"><span class="pw-category-title"><strong>${escapeHtml(category.name)}</strong><em>${escapeHtml(status)}</em></span><span class="pw-mini-dice" aria-hidden="true">${values}</span><small>${escapeHtml(played?(crossed?'Комбинация закрыта без очков':`Записано за ${Number(category.rolls_used||0)||'—'} бросок`):(category.description||''))}</small></span><b>${score}</b></button>`;
      const button=item.querySelector('button');
      button.disabled=played||!myTurn||Number(turn?.rolls_used||0)<1;
      if(!played) button.addEventListener('click',()=>{
        selectedCategory=category.key;
        renderCombination(turn,roomStatus,rules,myTurn);
        renderControls(turn,myTurn,roomStatus,rules);
        requestAnimationFrame(()=>document.querySelector(`[data-combo-key="${CSS.escape(category.key)}"]`)?.scrollIntoView({behavior:'smooth',block:'nearest',inline:'center'}));
      });
      fragment.appendChild(item);
    });
    list.appendChild(fragment);
    requestAnimationFrame(()=>{list.scrollLeft=previousScroll;});
  }

  function renderControls(turn,myTurn,roomStatus,rules) {
    const rollsUsed=Number(turn?.rolls_used||0);
    const rollButton=$('#rollButton'),scoreButton=$('#scoreButton'),autoButton=$('#autoSelectButton');
    const positiveButton=$('#positiveScoreButton'),negativeButton=$('#negativeScoreButton');
    const needsCategory=Boolean(rules);
    const selected=Array.isArray(rules?.categories)?rules.categories.find(item=>item.key===selectedCategory&&!item.played):null;
    const expired=Boolean(turn && Number(turn.remaining_seconds)<=0);
    const selectedPreview=Array.isArray(rules?.categories)?rules.categories.find(item=>item.key===selectedCategory&&!item.played):null;
    const negativeAllowed=Boolean(selectedPreview && (rules?.stage==='school' ? Number(selectedPreview.points||0)<0 : true));
    // A category that forbids a negative result must never leave the player stuck on "negative".
    if(!negativeAllowed&&selectedOutcome==='negative')selectedOutcome='positive';
    const invalidBeforeLast=Boolean(rules&&rules.stage==='poker'&&selected&&!selected.valid&&rollsUsed<3&&selectedOutcome==='positive');
    if(rollButton)rollButton.disabled=roomStatus!=='playing'||!myTurn||rollsUsed>=3||expired||rollReactionVisible;
    if(scoreButton)scoreButton.disabled=roomStatus!=='playing'||!myTurn||!turn||rollsUsed<1||(needsCategory&&!selectedCategory)||invalidBeforeLast||expired||rollReactionVisible;
    const outcomeLocked=roomStatus!=='playing'||!myTurn||!turn||rollsUsed<1||(needsCategory&&!selectedCategory)||expired||rollReactionVisible;
    if(positiveButton){ positiveButton.classList.toggle('is-selected', selectedOutcome==='positive'); positiveButton.setAttribute('aria-pressed', String(selectedOutcome==='positive')); positiveButton.disabled=outcomeLocked; }
    if(negativeButton){ negativeButton.classList.toggle('is-selected', selectedOutcome==='negative'); negativeButton.setAttribute('aria-pressed', String(selectedOutcome==='negative')); negativeButton.disabled=outcomeLocked||!negativeAllowed; }
    if(autoButton)autoButton.disabled=roomStatus!=='playing'||!myTurn||!turn||rollsUsed<1||rollsUsed>=3||expired||rollReactionVisible;
  }

  function renderActivePlayer(players, room) {
    const player = players.find(item => Number(item.user_id) === userId) || players[0];
    const card = $('#activePlayerCard');
    if (!card || !player) return;
    const active = room.status === 'playing' && Number(room.current_player_id) === userId;
    const isSelf = Number(player.user_id) === userId;
    const league = player.league || {short: 'Новичок'};
    card.classList.toggle('is-active', active);
    card.classList.toggle('is-self', isSelf);
    card.querySelector('.pw-active-avatar b').textContent = String(player.username || '?').charAt(0).toUpperCase();
    card.querySelector('.pw-active-avatar i').textContent = player.level;
    const name = $('#activePlayerName');
    name.textContent = player.username + (isSelf ? ' (Вы)' : '');
    applyNicknameStyle(name, player.nickname_style || {primary: player.nickname_color});
    setText('#activePlayerCaption', active ? 'Ваш ход' : room.status === 'playing' ? 'Ожидайте хода' : 'Вы за столом');
    const leagueBox = $('#activePlayerLeague');
    leagueBox.innerHTML = iconSvg('league') + escapeHtml(league.short || 'Новичок');
    setText('#activePlayerRating', formatNumber(player.rating));
    updateTurnRing(active);
  }

  function updateTurnRing(activeOverride = null) {
    const ring = $('#activeTurnRing');
    const label = $('#turnTimerLabel');
    if (!ring || !label) return;
    const active = activeOverride ?? Boolean(lastState?.room?.status === 'playing' && Number(lastState?.room?.current_player_id) === userId);
    ring.classList.toggle('is-active', active);
    if (!active) {
      ring.style.setProperty('--turn-progress', '0deg');
      label.textContent = '—';
      return;
    }
    const nowOnServer = Date.now() + serverClockOffsetMs;
    const remaining = turnDeadlineMs > 0
      ? Math.max(0, Math.ceil((turnDeadlineMs - nowOnServer) / 1000))
      : Math.max(0, turnDisplaySeconds - Math.floor((Date.now() - turnVisualStartedAt) / 1000));
    const progress = Math.max(0, remaining / turnDisplaySeconds) * 360;
    ring.style.setProperty('--turn-progress', `${progress}deg`);
    label.textContent = `${remaining}с`;
    ring.classList.toggle('is-urgent', remaining > 0 && remaining <= 8);
    if (remaining <= 0) {
      $('#rollButton') && ($('#rollButton').disabled = true);
      $('#scoreButton') && ($('#scoreButton').disabled = true);
      $('#autoSelectButton') && ($('#autoSelectButton').disabled = true);
      const status=$('#turnStatus');
      if(status && Number(lastState?.room?.current_player_id)===userId) status.textContent='Время хода истекло. Сервер автоматически записывает лучший доступный результат…';
      if (!timeoutRefreshPending) {
        timeoutRefreshPending = true;
        window.setTimeout(() => loadState(), 350);
      }
    }
  }

  function renderScoreRanking(players, room) {
    const box = $('#scoreRanking');
    if (!box) return;
    const sorted = [...players].sort((a, b) => Number(b.total_score) - Number(a.total_score) || Number(a.seat_no) - Number(b.seat_no));
    box.innerHTML = '';
    sorted.forEach((player, index) => {
      const row = document.createElement('article');
      const active = room.status === 'playing' && Number(room.current_player_id) === Number(player.user_id);
      row.className = `pw-score-rank-row${active ? ' is-active' : ''}${player.left ? ' is-left' : ''}`;
      row.innerHTML = `<span class="pw-score-place">${index + 1}</span><span class="pw-score-mini-avatar">${escapeHtml(String(player.username || '?').charAt(0).toUpperCase())}</span><button class="player-action-trigger" type="button" aria-haspopup="menu" aria-expanded="false"><b></b><small></small></button><strong>${formatNumber(player.total_score)}</strong>`;
      const trigger = row.querySelector('button');
      trigger.dataset.playerId = String(player.user_id);
      trigger.dataset.playerName = player.username;
      trigger.dataset.mentionTarget = '#roomChatInput';
      const name = trigger.querySelector('b');
      name.textContent = player.username + (Number(player.user_id) === userId ? ' (Вы)' : '');
      applyNicknameStyle(name, player.nickname_style || {primary: player.nickname_color});
      trigger.querySelector('small').textContent = player.league?.short || 'Новичок';
      box.appendChild(row);
    });
  }

  function renderScoreTable(players,scores,totalRounds,rules,averageScore) {
    const table=$('#scoreTable');if(!table)return;table.innerHTML='';
    const columns=`128px repeat(${players.length},minmax(64px,1fr))`;
    const head=document.createElement('div');head.className='score-row score-head';head.style.gridTemplateColumns=columns;head.append(cell(rules?'Категория':'Раунд'));
    players.forEach(player=>{const item=cell(player.username);applyNicknameStyle(item,player.nickname_style||{primary:player.nickname_color});head.append(item);});table.appendChild(head);
    if(rules&&Array.isArray(rules.plan)) {
      const labels={ones:'Единицы',twos:'Двойки',threes:'Тройки',fours:'Четвёрки',fives:'Пятёрки',sixes:'Шестёрки',poker:'Покер',four_kind:'Каре',full_house:'Фул-хаус',large_straight:'Длинный стрит',small_straight:'Короткий стрит',chance:'Любая'};
      rules.plan.forEach((key,index)=>{const row=document.createElement('div');row.className=`score-row ${index===6?'stage-divider':''}`;row.style.gridTemplateColumns=columns;row.append(cell(labels[key]||key));players.forEach(player=>{const score=scores.find(item=>item.category_key===key&&Number(item.user_id)===Number(player.user_id));const item=cell(score?(Number(score.points)===0&&score.stage==='poker'?'—':String(score.points)):'—');if(score)item.title=`${score.combination_name} · ${score.rolls_used} бросок`;row.append(item);});table.appendChild(row);});

    } else {
      for(let round=1;round<=totalRounds;round+=1){const row=document.createElement('div');row.className='score-row';row.style.gridTemplateColumns=columns;row.append(cell(String(round)));players.forEach(player=>{const score=scores.find(item=>Number(item.round_no)===round&&Number(item.user_id)===Number(player.user_id));const item=cell(score?String(score.points):'—');if(score)item.title=score.combination_name;row.append(item);});table.appendChild(row);}
    }
    const total=document.createElement('div');total.className='score-row score-total';total.style.gridTemplateColumns=columns;total.append(cell('Итого'));players.forEach(player=>total.append(cell(formatNumber(player.total_score))));table.appendChild(total);
    if(Number.isFinite(Number(averageScore))&&players.length>1){const avg=document.createElement('div');avg.className='score-row score-average';avg.style.gridTemplateColumns=columns;avg.append(cell('От среднего'));players.forEach(player=>{const delta=Number(player.total_score)-Number(averageScore);avg.append(cell(`${delta>0?'+':''}${delta.toFixed(delta%1?1:0)}`));});table.appendChild(avg);}
  }

  function renderMoveHistory(players, scores, currentRound) {
    const box = $('#moveHistory');
    if (!box) return;
    setText('#historyRoundLabel', `Раунд ${currentRound || '—'}`);
    const playerMap = new Map(players.map(player => [Number(player.user_id), player]));
    const history = [...scores].sort((a, b) => {
      const dateA = Date.parse(String(a.created_at || '').replace(' ', 'T')) || 0;
      const dateB = Date.parse(String(b.created_at || '').replace(' ', 'T')) || 0;
      return dateB - dateA || Number(b.round_no) - Number(a.round_no);
    }).slice(0, 7);
    box.innerHTML = '';
    if (!history.length) {
      box.innerHTML = '<p>История появится после первого завершённого хода.</p>';
      return;
    }
    history.forEach(score => {
      const player = playerMap.get(Number(score.user_id));
      if (!player) return;
      const item = document.createElement('article');
      const createdAt = String(score.created_at || '');
      const time = createdAt ? new Date(createdAt.replace(' ', 'T')).toLocaleTimeString('ru-RU', {hour: '2-digit', minute: '2-digit'}) : `Р.${score.round_no}`;
      item.innerHTML = `<span>${escapeHtml(String(player.username || '?').charAt(0).toUpperCase())}</span><div><button class="player-action-trigger" type="button" aria-haspopup="menu" aria-expanded="false"><b></b></button><p>записал <em>${escapeHtml(score.combination_name)}</em>${Number(score.auto_scored)===1?' <mark>авто</mark>':''} · ${formatNumber(score.points)} оч.</p></div><time>${escapeHtml(time)}</time>`;
      const trigger = item.querySelector('button');
      trigger.dataset.playerId = String(player.user_id);
      trigger.dataset.playerName = player.username;
      trigger.dataset.mentionTarget = '#roomChatInput';
      const name = trigger.querySelector('b');
      name.textContent = player.username;
      applyNicknameStyle(name, player.nickname_style || {primary: player.nickname_color});
      box.appendChild(item);
    });
  }

  function renderWaitingLayer(data) {
    const layer = $('#waitingLayer');
    if (!layer) return;
    const waiting = data.room.status === 'waiting';
    layer.hidden = !waiting;
    if (!waiting) return;
    const enoughPlayers = Number(data.active_count) >= 2;
    setText('#waitingTitle', enoughPlayers ? 'Стол готов к началу' : 'Ожидаем игроков');
    setText('#waitingText', enoughPlayers ? 'Создатель стола может запустить партию. Можно пригласить ещё друзей, пока есть места.' : 'Для старта требуется минимум два участника. Пригласите друга или дождитесь игрока из лобби.');
    const start = $('#startGame');
    if (start) {
      start.hidden = false;
      start.disabled = !enoughPlayers;
      start.textContent = enoughPlayers ? 'Начать игру' : 'Нужен ещё игрок';
    }
  }

  function renderTurnStatus(players, room, myTurn) {
    const status = $('#turnStatus');
    if (!status) return;
    const currentPlayer = players.find(player => Number(player.user_id) === Number(room.current_player_id));
    status.className = 'pw-turn-status';
    if (room.status === 'waiting') status.textContent = 'Стол готовится к началу партии.';
    else if (room.status === 'playing' && myTurn) {
      status.textContent = 'Ваш ход: бросьте кости, выберите удерживаемые и зафиксируйте результат.';
      status.classList.add('is-your-turn');
    } else if (room.status === 'playing' && currentPlayer?.is_bot) {
      const rollsUsed = Number(lastState?.turn?.rolls_used || 0);
      if (rollsUsed < 1) status.textContent = `${currentPlayer.username} обдумывает первый бросок…`;
      else if (rollsUsed < 3) status.textContent = `${currentPlayer.username} бросил кости (${rollsUsed}/3), удерживает выгодные и готовит следующий бросок…`;
      else status.textContent = `${currentPlayer.username} завершил третий бросок и выбирает лучшую комбинацию…`;
    } else if (room.status === 'playing') status.textContent = `Ход игрока ${currentPlayer?.username || '…'}`;
    else if (room.status === 'cancelled') status.textContent = 'Партия отменена. Ставки возвращены.';
    else status.textContent = 'Партия завершена.';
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
    if(schoolFaces[selectedCategory]){const face=schoolFaces[selectedCategory];held=dice.map(value=>value===face);heldDirty=true;renderDice(lastState.turn,true);showToast('Удержаны кости выбранной строки школы.','success');return;}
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
    showToast('Подсказка выбрала наиболее перспективные кости.', 'success');
  }

  $$('.pw-die').forEach(button => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      const index = Number(button.dataset.dieIndex);
      held[index] = !held[index];
      heldDirty = true;
      renderDice(lastState?.turn || null, true);
    });
  });

  $('#autoSelectButton')?.addEventListener('click', autoSelectDice);

  function beginDiceRollAnimation() {
    const tray=$('#diceArea');tray?.classList.add('is-rolling');
    $$('.pw-die:not(.held)').forEach((die,index)=>{
      die.style.setProperty('--roll-delay',`${index*34}ms`);
      die.style.setProperty('--roll-x',`${(Math.random()*34-17).toFixed(1)}px`);
      die.style.setProperty('--roll-r',`${Math.round(300+Math.random()*520)}deg`);
      die.classList.remove('is-settling');die.classList.add('rolling');
    });
  }
  function finishDiceRollAnimation(){
    const tray=$('#diceArea');tray?.classList.remove('is-rolling');tray?.classList.add('has-landed');
    $$('.pw-die').forEach(die=>{die.classList.remove('rolling');die.classList.add('is-settling');});
    window.setTimeout(()=>{$$('.pw-die').forEach(die=>die.classList.remove('is-settling'));tray?.classList.remove('has-landed');},420);
  }

  $('#rollButton')?.addEventListener('click', async () => {
    const button = $('#rollButton');
    if (!button || button.disabled) return;
    button.disabled = true;
    try { beginDiceRollAnimation(); } catch (_) {}
    try { playDiceSound(); } catch (_) {}
    const animationStarted=performance.now();
    try {
      const data = await api('/api/game_roll.php', {method: 'POST', body: JSON.stringify({room_id: roomId, held})});
      held=data.held.slice(0,5);heldDirty=false;
      const wait=Math.max(0,720-(performance.now()-animationStarted));
      await new Promise(resolve=>window.setTimeout(resolve,wait));
      await loadState();finishDiceRollAnimation();
    } catch (error) {
      finishDiceRollAnimation();
      showToast(error.message, 'error');
      await loadState();
      // loadState() skips render() when the polled state is unchanged (a rejected roll changes
      // nothing), so the button has to be restored explicitly or the turn is lost.
      if (lastState) {
        const myTurn = lastState.room?.status === 'playing' && Number(lastState.room?.current_player_id) === userId;
        renderControls(lastState.turn, myTurn, lastState.room?.status, lastState.rules);
      }
    }
  });

  $('#positiveScoreButton')?.addEventListener('click', () => {
    selectedOutcome='positive';
    renderControls(lastState?.turn, true, lastState?.room?.status, lastState?.rules);
  });
  $('#negativeScoreButton')?.addEventListener('click', () => {
    selectedOutcome='negative';
    renderControls(lastState?.turn, true, lastState?.room?.status, lastState?.rules);
  });

  $('#scoreButton')?.addEventListener('click', async () => {
    const button = $('#scoreButton');
    if (!button || button.disabled) return;
    button.disabled = true;
    try {
      await api('/api/game_score.php', {method: 'POST', body:JSON.stringify({room_id:roomId,category_key:selectedCategory,result_mode:selectedOutcome})});
      held=[false,false,false,false,false];heldDirty=false;selectedCategory='';selectedOutcome='positive';
      showToast('Очки записаны. Ход передан следующему игроку.', 'success');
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
      showToast('Партия началась. Удачи за столом!', 'success');
      await loadState();
    } catch (error) {
      showToast(error.message, 'error');
      button.disabled = false;
    }
  });

  async function leaveCurrentRoom() {
    const playing = lastState?.room?.status === 'playing';
    const message = playing
      ? `Покинуть начавшуюся партию? Вы потеряете ставку и заплатите дополнительный штраф ${leavePenaltyPercent}% ставки.`
      : 'Выйти из ожидающего стола и вернуться в лобби?';
    if (!window.confirm(message)) return;
    try {
      const result = await api('/api/room_leave.php', {method: 'POST', body:JSON.stringify({room_id:roomId})});
      if (Number(result.extra_penalty) > 0) window.alert('Штраф за досрочный выход: ' + formatNumber(result.extra_penalty) + ' монет.');
      location.href = base + '/lobby.php';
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
    list.innerHTML='<div class="pw-invite-loading">Загружаем список друзей…</div>';
    try {
      const data=await api('/api/room_invite.php',{method:'POST',body:JSON.stringify({action:'list',room_id:roomId})});
      list.innerHTML='';
      if(!data.friends?.length){list.innerHTML='<div class="pw-invite-empty">В списке друзей пока нет игроков, которых можно пригласить.</div>';return;}
      data.friends.forEach(friend=>{
        const row=document.createElement('article');
        row.className='pw-invite-friend-row'+(friend.available?'':' is-disabled');
        row.innerHTML=`<span>${escapeHtml(friend.username.charAt(0).toUpperCase())}</span><div><b>${escapeHtml(friend.username)}</b><small>${friend.online?'Онлайн':'Не в сети'} · ур. ${friend.level} · рейтинг ${formatNumber(friend.rating)}</small>${friend.reason?`<em>${escapeHtml(friend.reason)}</em>`:''}</div><button class="btn btn-primary btn-small" type="button" ${friend.available?'':'disabled'}>Пригласить</button>`;
        row.querySelector('button').addEventListener('click',async event=>{
          const button=event.currentTarget;button.disabled=true;
          try{const result=await api('/api/room_invite.php',{method:'POST',body:JSON.stringify({action:'send',room_id:roomId,friend_id:friend.id})});showToast(result.message,'success');button.textContent='Отправлено';}
          catch(error){showToast(error.message,'error');button.disabled=false;}
        });
        list.appendChild(row);
      });
    } catch(error) { list.innerHTML=`<div class="pw-invite-empty">${escapeHtml(error.message)}</div>`; }
  }
  $('#inviteFriendButton')?.addEventListener('click',openInviteFriends);
  $$('[data-close-invite-friends]').forEach(button=>button.addEventListener('click',()=>{$('#inviteFriendModal').hidden=true;lastModalOpener?.focus();}));
  $('#inviteFriendModal')?.addEventListener('click',event=>{if(event.target.id==='inviteFriendModal')event.currentTarget.hidden=true;});

  $('#roundTableToggle')?.addEventListener('click', event => {
    const drawer = $('#roundScoreDrawer');
    const open = drawer.hidden;
    drawer.hidden = !open;
    event.currentTarget.setAttribute('aria-expanded', open ? 'true' : 'false');
    event.currentTarget.textContent = open ? 'Скрыть раунды' : 'По раундам';
  });

  $('#rulesButton')?.addEventListener('click', event => openGameModal('#rulesModal', event.currentTarget));
  $$('[data-close-rules]').forEach(button => button.addEventListener('click', () => { $('#rulesModal').hidden = true; lastModalOpener?.focus(); }));
  $('#rulesModal')?.addEventListener('click', event => { if (event.target.id === 'rulesModal') event.currentTarget.hidden = true; });

  $('#fullscreenButton')?.addEventListener('click', async () => {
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

    if (data.room.status === 'cancelled') {
      title.textContent = 'Партия отменена';
      text.textContent = 'Администратор закрыл стол. Активным игрокам возвращены ставки.';
    } else if (data.room.finish_reason === 'abandonment') {
      const won = data.winner_ids.includes(userId);
      title.textContent = won ? 'Победа без боя' : 'Партия завершена';
      text.textContent = won
        ? 'Соперник покинул стол. Ваша ставка возвращена, компенсация: ' + formatNumber(data.my_abandonment_reward || 0) + ' монет.'
        : 'Партия завершена из-за досрочного выхода игрока.';
    } else {
      const won = data.winner_ids.includes(userId);
      const names = data.players.filter(player => data.winner_ids.includes(Number(player.user_id))).map(player => player.username).join(', ');
      title.textContent = won ? 'Победа!' : 'Партия завершена';
      const average=Number(data.average_score||0);
      const me=data.players.find(player=>Number(player.user_id)===userId);const delta=Number(me?.total_score||0)-average;
      text.textContent=(won?'Вы набрали лучший результат и получили свою долю банка.':'Победитель: '+names+'. Попробуйте взять реванш.')+` Среднее за столом: ${formatNumber(average)}; ваш результат: ${delta>=0?'+':''}${formatNumber(delta)}.`;
    }

    standings.innerHTML = '';
    [...data.players].sort((a, b) => Number(b.total_score) - Number(a.total_score)).forEach((player, index) => {
      const item = document.createElement('div');
      item.innerHTML = `<span>${index + 1}</span><b></b><strong>${formatNumber(player.total_score)} оч.</strong>`;
      const name = item.querySelector('b');
      name.textContent = player.username + (Number(player.user_id) === userId ? ' (Вы)' : '');
      applyNicknameStyle(name, player.nickname_style || {primary: player.nickname_color});
      standings.appendChild(item);
    });
    overlay.hidden = false;
    // The match is over: stop polling the table and the turn ring instead of hammering the
    // server (and the phone battery) forever on a finished room.
    if (typeof stopStatePolling === 'function') { stopStatePolling(); stopStatePolling = null; }
    if (turnRingTimer) { window.clearInterval(turnRingTimer); turnRingTimer = 0; }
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
      const signature = JSON.stringify(data.messages || []);
      if (signature === lastChatSignature) return;
      lastChatSignature = signature;
      const box = $('#roomChatMessages');
      const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 70;
      box.innerHTML = '';
      let newestId = lastChatId;
      let shouldNotify = false;

      data.messages.forEach(message => {
        const messageId = Number(message.id || 0);
        newestId = Math.max(newestId, messageId);
        if (chatInitialized && messageId > lastChatId && Number(message.user_id) !== userId) shouldNotify = true;
        const item = document.createElement('article');
        item.className = 'chat-message pw-table-chat-message';
        item.innerHTML = `<span class="pw-chat-avatar">${escapeHtml(String(message.username || '?').charAt(0).toUpperCase())}</span><div><header><button class="chat-profile-link player-action-trigger" type="button" aria-haspopup="menu" aria-expanded="false"></button><time></time></header><p></p></div>`;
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

      if (shouldNotify) playChatSound();
      lastChatId = newestId;
      chatInitialized = true;
      if (nearBottom) box.scrollTop = box.scrollHeight;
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
    if (label) label.textContent = soundEnabled ? 'Эффекты' : 'Без эффектов';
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
        ? 'Музыка включена'
        : (musicEnabled ? 'Музыка после касания' : 'Включить музыку');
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
  function playDiceSound() { playTone(180, 95, 0.14, 0.06);window.setTimeout(() => playTone(240, 130, 0.11, 0.045), 80); }
  function playRollReactionSound(outcome, self) {
    if (!soundEnabled) return;
    const basePitch = self ? 640 : 500;
    if (outcome === 'negative') {
      playTone(basePitch, Math.max(220, basePitch - 180), 0.18, 0.07);
      window.setTimeout(() => playTone(Math.max(180, basePitch - 260), 180, 0.22, 0.06), 130);
      return;
    }
    playTone(basePitch, basePitch + 120, 0.13, 0.075);
    window.setTimeout(() => playTone(basePitch + 120, basePitch + 260, 0.16, 0.07), 120);
  }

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

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, character => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;'}[character]));
  }

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (celebrationVisible) { hideCelebration(); return; }
    // Every dialog on this page has to close the same way a player expects it to.
    const open = ['#rulesModal', '#inviteFriendModal'].map(id => $(id)).find(node => node && !node.hidden);
    if (open) { open.hidden = true; lastModalOpener?.focus(); }
  });

  let lastModalOpener = null;
  function openGameModal(selector, opener) {
    const modal = $(selector);
    if (!modal) return;
    lastModalOpener = opener || document.activeElement;
    modal.hidden = false;
    // Move focus into the dialog so keyboard and screen-reader users land inside it.
    modal.querySelector('.pw-modal-close, button, a, input')?.focus();
  }

  $$('[data-category-scroll]').forEach(button => button.addEventListener('click', () => {
    const list = $('#categoryList');
    if (!list) return;
    const direction = Number(button.dataset.categoryScroll || 1);
    const card = list.querySelector('li:not(.is-placeholder)');
    const distance = Math.max(180, (card?.getBoundingClientRect().width || 150) * 3);
    list.scrollBy({left: direction * distance, behavior: 'smooth'});
  }));

  turnRingTimer = window.setInterval(() => updateTurnRing(), 1000);

  if (window.PokerWarsScheduler) {
    stopStatePolling = window.PokerWarsScheduler(loadState, 1800, 8000);
    stopChatPolling = window.PokerWarsScheduler(loadChat, 3500, 20000);
  } else {
    loadState();
    loadChat();
    const stateTimer = window.setInterval(loadState, 1800);
    const chatTimer = window.setInterval(loadChat, 3500);
    stopStatePolling = () => window.clearInterval(stateTimer);
    stopChatPolling = () => window.clearInterval(chatTimer);
  }
})();
