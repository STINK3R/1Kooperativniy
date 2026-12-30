(() => {
  const root = document.querySelector('[data-lobby]');
  if (!root) return;
  const csrf = document.querySelector('meta[name="csrf-token"]').content;
  const base = window.APP_BASE || '';
  const roomList = document.getElementById('roomList');
  const onlineCount = document.getElementById('onlineCount');
  const modal = document.getElementById('createModal');
  const iconSvg = name => `<svg class="game-icon" aria-hidden="true"><use href="${base}/assets/icons.svg#icon-${name}"></use></svg>`;
  let roomsSignature = '';
  let chatSignature = '';
  let roomFilter = 'all';
  let mode = 'people';
  let latestRooms = [];
  let latestActiveRoomId = null;

  async function api(url, options = {}) {
    const response = await fetch(base + url, {
      ...options,
      headers: {'Content-Type':'application/json','X-CSRF-Token':csrf,...(options.headers || {})}
    });
    const data = await response.json().catch(() => ({ok:false,error:'Сервер вернул неверный JSON.'}));
    if (!response.ok || !data.ok) throw new Error(data.error || 'Ошибка запроса.');
    return data;
  }

  const go = roomId => { window.PokerGo(base + '/game.php?room=' + roomId); };
  const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many; };

  async function loadRooms() {
    try {
      const response = await fetch(base + '/api/rooms_list.php', {cache:'no-store'});
      const data = await response.json();
      if (!data.ok) throw new Error(data.error);
      onlineCount.innerHTML = '<span class="cl-dot is-on"></span>';
      onlineCount.append('Онлайн: ' + data.online);
      showLive(data.live || {});
      const signature = JSON.stringify([data.rooms, data.active_room_id]);
      if (signature === roomsSignature) return;
      roomsSignature = signature;
      // Столы ИИ живут во вкладке «С ИИ»: там соперник садится сразу
      latestRooms = (Array.isArray(data.rooms) ? data.rooms : []).filter(room => !room.creator_is_bot);
      latestActiveRoomId = data.active_room_id;
      renderRooms();
    } catch (error) {
      if (!roomsSignature) roomList.innerHTML = '<div class="lb-empty"><b>Не удалось загрузить столы</b><small>Проверьте связь, список обновится сам.</small></div>';
    }
  }

  /** «Сейчас играют»: до трёх партий, остальные — на своей странице. Никто не играет — блока нет. */
  function showLive(live) {
    const section = document.querySelector('[data-live]');
    if (!section) return;
    const rooms = live.rooms || [];
    section.hidden = !rooms.length;
    section.querySelector('[data-live-all]').textContent = Number(live.total) > rooms.length ? `Все партии: ${Number(live.total)}` : 'Все партии';
    window.PokerWatch?.paint(section.querySelector('[data-live-list]'), rooms);
  }

  function renderRooms() {
    const rooms = latestRooms;
    const count = document.querySelector('[data-people-count]');
    if (count) { count.textContent = rooms.length ? `${rooms.length} ${plural(rooms.length, 'стол ждёт', 'стола ждут', 'столов ждут')}` : 'Откройте стол первым'; count.classList.toggle('is-live', rooms.length > 0); }
    const filters = document.querySelector('[data-room-filters]');
    const mixed = rooms.some(room => room.card_stakes) && rooms.some(room => !room.card_stakes);
    if (filters) filters.hidden = !mixed;
    if (!mixed) roomFilter = 'all';
    document.querySelectorAll('[data-room-filter]').forEach(item => item.classList.toggle('is-active', item.dataset.roomFilter === roomFilter));
    const filtered = rooms.filter(room => roomFilter === 'all' || (roomFilter === 'cards') === Boolean(room.card_stakes));
    roomList.innerHTML = '';
    if (!filtered.length) {
      roomList.innerHTML = `<div class="lb-empty"><b>Сейчас никто не ждёт</b><small>Создайте стол, и он появится у всех игроков.${root.dataset.ai === '1' ? ' А пока можно размяться с ИИ.' : ''}</small>${root.dataset.ai === '1' ? '<button class="cl-btn" type="button" data-to-ai>Сыграть с ИИ</button>' : ''}${document.querySelector('[data-invite-open]') ? '<button class="lb-empty-link" type="button" data-invite-open>Позвать друга</button>' : ''}</div>`;
      return;
    }
    const fragment = document.createDocumentFragment();
    filtered.forEach((room, index) => fragment.appendChild(roomRow(room, index)));
    roomList.appendChild(fragment);
  }

  function roomRow(room, index) {
    const row = document.createElement('article');
    const full = room.player_count >= room.max_players;
    const active = Number(latestActiveRoomId) === Number(room.id);
    const fee = Number(room.entry_fee);
    row.className = `lb-room${active ? ' is-active' : ''}${full && !active ? ' is-full' : ''}${room.card_stakes ? ' is-cards' : ''}`;
    row.style.setProperty('--i', String(Math.min(index, 8)));
    // Метки — в своей строке: на телефоне они не доходят до кнопки
    row.innerHTML = `
      <span class="lb-room-mark" aria-hidden="true">${room.card_stakes ? `<span class="dk-fan" style="--n:${Math.min(3, room.card_count || 1)}">${Array.from({length: Math.min(3, room.card_count || 1)}, (_, i) => `<span class="dk-mini is-back" style="--d:${i - (Math.min(3, room.card_count || 1) - 1) / 2};z-index:${i + 1}"></span>`).join('')}</span>` : iconSvg('dice')}</span>
      <div class="lb-room-main"><b></b><small></small>
        <span class="lb-room-tags">${room.card_stakes ? `<i class="is-cards">Бой на карты · ${Number(room.card_count) || 1}</i>` : ''}<i class="is-coin">${iconSvg('coins')}${fee ? fee.toLocaleString('ru-RU') : 'без ставки'}</i>${room.card_stakes ? '' : `<i>${Number(room.total_rounds)} раундов</i>`}${Number(room.max_players) > 2 ? `<i>${iconSvg('friends')}${Number(room.player_count)}/${Number(room.max_players)}</i>` : ''}</span></div>
      <button class="cl-btn ${active || full ? '' : 'is-primary'}" type="button" ${full && !active ? 'disabled' : ''}>${active ? 'Открыть' : full ? 'Мест нет' : 'Сесть'}</button>`;
    row.querySelector('b').textContent = room.name;
    const creator = row.querySelector('small');
    const name = document.createElement('span');
    name.textContent = room.creator_name;
    applyNicknameStyle(name, room.creator_style || {primary: room.creator_color});
    creator.append(name);
    const button = row.querySelector('button');
    button.setAttribute('aria-label', `${button.textContent}: ${room.name}`);
    button.addEventListener('click', () => (active ? go(room.id) : joinRoom(room, button)));
    return row;
  }

  async function joinRoom(room, button) {
    const payload = {room_id: room.id};
    let choice = null;
    if (room.card_stakes) {
      choice = await window.PokerCards?.pick({
        text: `У соперника в бою ${Number(room.card_count) || 1} ${window.PokerCards.cardsWord(Number(room.card_count) || 1)}. Соберите свою колоду.`,
        ok: 'В бой',
      });
      if (!choice) return;
      payload.deck = choice.deck;
    }
    button.classList.add('is-busy');
    try {
      await api('/api/room_join.php', {method:'POST', body:JSON.stringify(payload)});
      if (choice) await window.PokerCards?.stake?.(choice.cards, {loss: choice.loss});
      go(room.id);
    } catch (error) { window.PokerUI.toast(error.message, 'error'); button.classList.remove('is-busy'); roomsSignature = ''; loadRooms(); }
  }

  document.querySelectorAll('[data-room-filter]').forEach(button => button.addEventListener('click', () => {
    roomFilter = button.dataset.roomFilter || 'all';
    renderRooms();
  }));

  /* ── С людьми / С ИИ ── */
  const modeTabs = [...document.querySelectorAll('[data-mode]')];
  function setMode(next, animate = true) {
    if (!modeTabs.some(tab => tab.dataset.mode === next)) return;
    mode = next;
    modeTabs.forEach(tab => {
      const on = tab.dataset.mode === mode;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    });
    document.querySelectorAll('[data-panel]').forEach(panel => {
      panel.hidden = panel.dataset.panel !== mode;
      panel.classList.toggle('is-entering', animate && panel.dataset.panel === mode);
    });
    try { localStorage.setItem('pokerwars_mode', mode); } catch (_) { /* хранилище закрыто */ }
  }
  modeTabs.forEach((tab, index) => {
    tab.addEventListener('click', () => { if (tab.dataset.mode !== mode) setMode(tab.dataset.mode); });
    tab.addEventListener('keydown', event => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      const next = modeTabs[(index + (event.key === 'ArrowRight' ? 1 : modeTabs.length - 1)) % modeTabs.length];
      setMode(next.dataset.mode);
      next.focus();
    });
  });
  roomList.addEventListener('click', event => { if (event.target.closest('[data-to-ai]')) { setMode('ai'); document.getElementById('modeAi')?.focus({preventScroll: true}); } });
  const asked = new URLSearchParams(location.search).get('mode');
  let saved = asked;
  try { saved = asked || localStorage.getItem('pokerwars_mode'); } catch (_) { /* хранилище закрыто */ }
  if (saved === 'ai') setMode('ai', false); else if (modeTabs.length) setMode('people', false);

  const aiForm = document.getElementById('aiForm');
  const aiKind = () => (aiForm?.elements.format.value === 'cards' ? 'cards' : 'coins');
  if (new URLSearchParams(location.search).get('kind') === 'cards') { const tile = aiForm?.querySelector('[name="format"][value="cards"]'); if (tile) tile.checked = true; }
  const aiNote = () => {
    const note = aiForm?.querySelector('[data-ai-note]');
    if (!note) return;
    const fee = Number(aiForm.elements.entry_fee.value);
    const cards = aiKind() === 'cards';
    const bank = fee ? `Победите — заберёте банк ${(fee * 2).toLocaleString('ru-RU')} монет.` : '';
    note.textContent = cards ? `Карты героев работают как в настоящем бою, но остаются у вас. ${bank || 'Можно спокойно разобраться, как они помогают.'}` : (bank || 'Без ставки: спокойная тренировка.');
    aiForm.classList.toggle('is-cards', cards);
    aiForm.querySelector('[type="submit"] span').textContent = cards ? 'Собрать колоду' : 'Играть с ИИ';
  };
  aiForm?.addEventListener('change', aiNote);
  aiNote();
  aiForm?.addEventListener('submit', async event => {
    event.preventDefault();
    const button = aiForm.querySelector('[type="submit"]');
    const values = {kind: aiKind(), total_rounds: aiForm.elements.format.value === '6' ? 6 : 12, entry_fee: Number(aiForm.elements.entry_fee.value)};
    if (values.kind === 'cards') {
      const choice = await window.PokerCards?.pick({training: true, ok: 'В бой', text: 'Соперник возьмёт столько же карт такой же силы.'});
      if (!choice) return;
      values.deck = choice.deck;
    }
    button.classList.add('is-busy');
    try {
      const data = await api('/api/ai_table.php', {method:'POST', body:JSON.stringify(values)});
      go(data.room_id);
    } catch (error) { window.PokerUI.toast(error.message, 'error'); button.classList.remove('is-busy'); }
  });

  /* ── Новый стол ── */
  const createForm = document.getElementById('createRoomForm');
  const kind = () => createForm?.elements.kind?.value || 'coins';
  function syncCreate() {
    if (!createForm) return;
    const cards = kind() === 'cards';
    createForm.querySelectorAll('[data-coins-only]').forEach(el => { el.hidden = cards; });
    createForm.querySelectorAll('[data-cards-only]').forEach(el => { el.hidden = !cards; });
    createForm.querySelector('[data-create-submit]').textContent = cards ? 'Собрать колоду' : 'Создать стол';
    createForm.classList.toggle('is-cards', cards);
  }
  let createOpener = null;
  function openCreateModal(event) {
    if (!modal) return;
    createOpener = event?.currentTarget || null;
    const wanted = createOpener?.dataset.openCreate;
    if (wanted && createForm.elements.kind) createForm.elements.kind.value = wanted;
    syncCreate();
    modal.hidden = false;
    document.body.classList.add('cl-lock');
    modal.querySelector('.cl-modal-close')?.focus({preventScroll: true});
  }
  function closeCreateModal() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('cl-lock');
    createOpener?.focus?.({preventScroll: true});
  }
  document.querySelectorAll('[data-open-create]').forEach(button => button.addEventListener('click', openCreateModal));
  document.querySelectorAll('[data-close-create]').forEach(button => button.addEventListener('click', closeCreateModal));
  modal?.addEventListener('click', event => { if (event.target === modal) closeCreateModal(); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && modal && !modal.hidden && !document.querySelector('.dkb')) closeCreateModal();
  });
  createForm?.addEventListener('change', event => {
    if (event.target.name === 'kind') syncCreate();
    if (event.target.name === 'fee_preset') createForm.elements.entry_fee.value = event.target.value;
  });
  createForm?.elements.entry_fee?.addEventListener('input', event => {
    createForm.querySelectorAll('[name="fee_preset"]').forEach(radio => { radio.checked = radio.value === event.target.value; });
  });
  createForm?.addEventListener('submit', async event => {
    event.preventDefault();
    const cards = kind() === 'cards';
    const values = {
      name: createForm.elements.name.value.trim(),
      entry_fee: Number(createForm.elements.entry_fee.value),
      max_players: cards ? 2 : Number(createForm.elements.max_players.value),
      total_rounds: cards ? 12 : Number(createForm.elements.total_rounds.value),
    };
    if (values.entry_fee > Number(root.dataset.coins)) { window.PokerUI.toast('Недостаточно монет для такой ставки.', 'error'); return; }
    let choice = null;
    if (cards) {
      choice = await window.PokerCards?.pick({ok: 'Открыть стол'});
      if (!choice) return;
      values.card_stake = true;
      values.deck = choice.deck;
    }
    const submit = createForm.querySelector('[data-create-submit]');
    submit.classList.add('is-busy');
    try {
      const data = await api('/api/room_create.php', {method:'POST', body:JSON.stringify(values)});
      if (choice) await window.PokerCards?.stake?.(choice.cards, {loss: choice.loss});
      go(data.room_id);
    } catch (error) { window.PokerUI.toast(error.message, 'error'); submit.classList.remove('is-busy'); }
  });

  document.querySelectorAll('[data-open-guide]').forEach(button => button.addEventListener('click', () => window.PokerGuide?.open({first: false})));

  async function loadChat() {
    if (!document.getElementById('chatMessages')) return;
    try {
      const response = await fetch(base + '/api/chat_list.php?channel=lobby', {cache:'no-store'});
      const data = await response.json();
      if (!data.ok) return;
      showChatModeration(data.warning, data.mute);
      const signature = JSON.stringify(data.messages || []);
      if (signature === chatSignature) return;
      chatSignature = signature;
      const box = document.getElementById('chatMessages');
      const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 70;
      box.innerHTML = '';
      if (!data.messages.length) { box.innerHTML = '<div class="cl-chat-empty">Сообщений пока нет — напишите первым.</div>'; return; }
      const fragment = document.createDocumentFragment();
      data.messages.forEach(message => {
        const item = document.createElement('div'); item.className = 'chat-message';
        const head = document.createElement('div');
        const name = document.createElement('button'); name.type = 'button'; name.className = 'chat-profile-link player-action-trigger'; name.textContent = message.username; name.dataset.playerId = String(message.user_id); name.dataset.playerName = message.username; name.dataset.mentionTarget = '#chatInput'; name.setAttribute('aria-haspopup','menu'); name.setAttribute('aria-expanded','false'); applyNicknameStyle(name, message.nickname_style || {primary:message.nickname_color});
        const time = document.createElement('small'); time.textContent = new Date(message.created_at.replace(' ','T')).toLocaleTimeString('ru-RU', {hour:'2-digit',minute:'2-digit'});
        const text = document.createElement('p'); text.textContent = message.message;
        head.append(name,time); item.append(head,text); fragment.appendChild(item);
      });
      box.appendChild(fragment);
      if (nearBottom) box.scrollTop = box.scrollHeight;
    } catch (_) {}
  }

  document.getElementById('chatForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const input = document.getElementById('chatInput');
    const message = input.value.trim(); if (!message) return;
    try { await api('/api/chat_send.php',{method:'POST',body:JSON.stringify({channel:'lobby',message})}); input.value=''; await loadChat(); }
    catch(error){ window.PokerUI.toast(error.message, 'error'); }
  });


  function showChatModeration(warning, mute) {
    let banner = document.getElementById('chatModerationBanner');
    if (!warning && !(mute && mute.active)) { if (banner) banner.remove(); return; }
    const key = warning ? 'warning-' + warning.id : 'mute-' + (mute.until || 'active');
    if (sessionStorage.getItem('pokerwars-' + key) === 'dismissed') return;
    if (!banner) {
      banner = document.createElement('div'); banner.id = 'chatModerationBanner'; banner.className = 'chat-moderation-banner';
      document.body.appendChild(banner);
    }
    const text = mute && mute.active ? 'Чат отключён до ' + new Date(mute.until.replace(' ','T')).toLocaleString('ru-RU') : ('Предупреждение администратора: ' + warning.message);
    banner.innerHTML = '<span>!</span><b></b><button type="button">×</button>';
    banner.querySelector('b').textContent = text;
    banner.querySelector('button').onclick = () => { sessionStorage.setItem('pokerwars-' + key,'dismissed'); banner.remove(); };
  }


  const mention = new URLSearchParams(location.search).get('mention');
  if (mention) {
    const input = document.getElementById('chatInput');
    if (input) {
      input.value = '@' + mention + ' ';
      window.setTimeout(() => { input.focus(); input.setSelectionRange(input.value.length,input.value.length); }, 180);
    }
  }

  // Свои кости скачиваем ещё в лобби: первый бросок за столом начнётся с готовыми картинками
  const warmDice = () => { try { window.Dice3D?.warm(JSON.parse(document.getElementById('myDice').textContent)); } catch (_) {} };
  if (!navigator.connection?.saveData) window.addEventListener('load', () => (window.requestIdleCallback || (f => setTimeout(f, 1200)))(warmDice), {once: true});

  if (window.PokerWarsScheduler) {
    window.PokerWarsScheduler(loadRooms, 5000, 30000);
    window.PokerWarsScheduler(loadChat, 4000, 30000);
  } else {
    loadRooms(); loadChat();
    setInterval(loadRooms, 5000);
    setInterval(loadChat, 4000);
  }
})();
