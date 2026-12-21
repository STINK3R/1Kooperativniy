(() => {
  const root = document.querySelector('[data-lobby]');
  if (!root) return;
  const csrf = document.querySelector('meta[name="csrf-token"]').content;
  const base = window.APP_BASE || '';
  const roomList = document.getElementById('roomList');
  const onlineCount = document.getElementById('onlineCount');
  const modal = document.getElementById('createModal');
  const tutorialModal = document.getElementById('tutorialModal');
  const iconSvg = name => `<svg class="game-icon" aria-hidden="true"><use href="${base}/assets/icons.svg#icon-${name}"></use></svg>`;
  let roomsSignature = '';
  let chatSignature = '';
  let roomFilter = 'all';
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

  const cardTag = room => `<span class="card-table-tag hc-${room.card_rarity || 'common'}" title="Игра на карту героя">${iconSvg('cards')}${room.card_rarity_name ? room.card_rarity_name.toLowerCase() : 'на карту'}</span>`;

  async function loadRooms() {
    try {
      const response = await fetch(base + '/api/rooms_list.php', {cache:'no-store'});
      const data = await response.json();
      if (!data.ok) throw new Error(data.error);
      onlineCount.innerHTML = '<span class="cl-dot is-on"></span>';
      onlineCount.append('Онлайн: ' + data.online);
      const signature = JSON.stringify([data.rooms, data.active_room_id]);
      if (signature === roomsSignature) return;
      roomsSignature = signature;
      latestRooms = Array.isArray(data.rooms) ? data.rooms : [];
      latestActiveRoomId = data.active_room_id;
      renderRooms(latestRooms, latestActiveRoomId);
    } catch (error) {
      roomList.innerHTML = '<div class="cl-empty"><b>Не удалось загрузить столы</b><small>Проверьте связь — список обновится сам.</small></div>';
    }
  }

  function renderRooms(rooms, activeRoomId) {
    const filtered = rooms.filter(room => roomFilter === 'all' || (roomFilter === 'cards' ? room.card_stakes : Number(room.total_rounds) === Number(roomFilter)));
    roomList.innerHTML = '';
    if (!filtered.length) {
      roomList.innerHTML = `<div class="cl-empty">${iconSvg('dice')}<b>${rooms.length ? 'В этом формате столов нет' : 'Открытых столов пока нет'}</b><small>${rooms.length ? 'Выберите другой формат или создайте стол.' : 'Создайте стол — он сразу появится здесь.'}</small></div>`;
      return;
    }
    const fragment = document.createDocumentFragment();
    filtered.forEach(room => {
      const card = document.createElement('article');
      const full = room.player_count >= room.max_players;
      const active = Number(activeRoomId) === Number(room.id);
      const fee = Number(room.entry_fee).toLocaleString('ru-RU');
      card.className = `cl-room${active ? ' is-active' : ''}${full && !active ? ' is-full' : ''}${room.card_stakes ? ' is-card-room' : ''}`;
      card.dataset.rounds = String(room.total_rounds);
      card.innerHTML = `
        <span class="cl-room-mark">${iconSvg('dice')}</span>
        <div class="cl-room-name">
          <b></b>
          <small>${room.card_stakes ? cardTag(room) : ''}${room.creator_is_bot ? '<span class="cl-room-bot">бот</span>' : ''}<i></i></small>
          <span class="cl-room-tags">${room.card_stakes ? cardTag(room) : ''}${room.creator_is_bot ? '<span class="cl-room-bot">бот</span>' : ''}</span>
          <span class="cl-room-meta"><span>${iconSvg('friends')}${room.player_count}/${room.max_players}</span><span>${room.total_rounds} раундов</span><span class="is-coin">${iconSvg('coins')}${fee}</span></span>
        </div>
        <span class="cl-room-cell" title="Игроки">${iconSvg('friends')}<b>${room.player_count}/${room.max_players}</b></span>
        <span class="cl-room-cell"><b>${room.total_rounds}</b>раундов</span>
        <span class="cl-room-cell" title="Ставка"><span class="is-coin">${iconSvg('coins')}</span><b>${fee}</b></span>
        <button class="cl-btn is-sm ${active || full ? '' : 'is-primary'}" type="button" ${full && !active ? 'disabled' : ''}></button>`;
      card.querySelector('.cl-room-name b').textContent = room.name;
      const creatorName = card.querySelector('.cl-room-name i');
      creatorName.textContent = room.creator_name;
      applyNicknameStyle(creatorName, room.creator_style || {primary:room.creator_color});
      const button = card.querySelector('button');
      button.textContent = active ? 'Открыть' : (full ? 'Мест нет' : 'Играть');
      button.addEventListener('click', async () => {
        if (active) { location.href = base + '/game.php?room=' + room.id; return; }
        const payload = {room_id: room.id};
        let stakeCard = null;
        if (room.card_stakes) {
          const choice = await window.PokerCards?.pick({
            title: 'Стол на карту',
            text: `Соперник поставил ${String(room.card_rarity_name || 'карту').toLowerCase()} карту. Выберите свою: проигравший отдаёт карту победителю.`,
            ok: 'Поставить и сесть',
          });
          if (!choice) return;
          payload.card_id = choice.card_id;
          payload.card_combo = choice.card_combo;
          stakeCard = choice.card;
        }
        button.disabled = true;
        try {
          await api('/api/room_join.php', {method:'POST', body:JSON.stringify(payload)});
          if (stakeCard) await window.PokerCards?.stake?.(stakeCard);
          location.href = base + '/game.php?room=' + room.id;
        } catch (error) { window.PokerUI.toast(error.message, 'error'); button.disabled = false; loadRooms(); }
      });
      fragment.appendChild(card);
    });
    roomList.appendChild(fragment);
  }

  document.querySelectorAll('[data-room-filter]').forEach(button => {
    button.addEventListener('click', () => {
      roomFilter = button.dataset.roomFilter || 'all';
      document.querySelectorAll('[data-room-filter]').forEach(item => item.classList.toggle('is-active', item === button));
      renderRooms(latestRooms, latestActiveRoomId);
    });
  });

  function openCreateModal() {
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add('cl-lock');
    // На телефоне фокус в поле сразу открыл бы клавиатуру поверх формы.
    if (matchMedia('(pointer: fine)').matches) window.setTimeout(() => modal.querySelector('input[name="name"]')?.focus(), 40);
  }

  function closeCreateModal() {
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove('cl-lock');
  }

  document.querySelectorAll('[data-open-create]').forEach(button => {
    button.addEventListener('click', openCreateModal);
  });
  document.querySelectorAll('[data-close-create]').forEach(button => {
    button.addEventListener('click', closeCreateModal);
  });
  modal?.addEventListener('click', event => { if (event.target === modal) closeCreateModal(); });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (tutorialModal && !tutorialModal.hidden) { closeTutorial(); return; }
    if (modal && !modal.hidden) closeCreateModal();
  });

  let tutorialStep = 0;
  const tutorialSteps = tutorialModal ? Array.from(tutorialModal.querySelectorAll('[data-tutorial-step]')) : [];
  const tutorialDots = tutorialModal ? Array.from(tutorialModal.querySelectorAll('.cl-steps i')) : [];
  const tutorialBack = tutorialModal?.querySelector('[data-tutorial-back]');
  const tutorialNext = tutorialModal?.querySelector('[data-tutorial-next]');

  function renderTutorialStep() {
    tutorialSteps.forEach((step, index) => {
      const active = index === tutorialStep;
      step.hidden = !active;
      step.classList.toggle('is-active', active);
    });
    tutorialDots.forEach((dot, index) => dot.classList.toggle('is-active', index <= tutorialStep));
    if (tutorialBack) tutorialBack.hidden = tutorialStep === 0;
    if (tutorialNext) tutorialNext.textContent = tutorialStep === tutorialSteps.length - 1 ? 'Начать играть' : 'Далее';
  }

  async function closeTutorial() {
    if (!tutorialModal) return;
    tutorialModal.hidden = true;
    if (!modal || modal.hidden) document.body.classList.remove('cl-lock');
    try {
      await api('/api/tutorial_complete.php', {method:'POST', body:JSON.stringify({})});
    } catch (_) {}
  }

  if (tutorialModal) {
    document.body.classList.add('cl-lock');
    renderTutorialStep();
    tutorialNext?.addEventListener('click', () => {
      if (tutorialStep >= tutorialSteps.length - 1) {
        closeTutorial();
        return;
      }
      tutorialStep += 1;
      renderTutorialStep();
    });
    tutorialBack?.addEventListener('click', () => {
      tutorialStep = Math.max(0, tutorialStep - 1);
      renderTutorialStep();
    });
    tutorialModal.querySelectorAll('[data-tutorial-skip]').forEach(button => button.addEventListener('click', closeTutorial));
    tutorialModal.addEventListener('click', event => {
      if (event.target === tutorialModal) closeTutorial();
    });
  }

  // «На карту» — только один на один и 12 раундов: эти поля фиксируются.
  const cardToggle = document.querySelector('[data-card-stake-toggle]');
  cardToggle?.addEventListener('change', () => {
    const form = cardToggle.form;
    const players = form.elements.max_players;
    const rounds = form.elements.total_rounds;
    if (cardToggle.checked) { players.value = '2'; rounds.value = '12'; }
    [players, rounds].forEach(field => field.closest('.cl-field')?.classList.toggle('is-card-locked', cardToggle.checked));
    const submit = form.querySelector('[data-create-submit]');
    if (submit) submit.textContent = cardToggle.checked ? 'Выбрать карту и создать стол' : 'Создать и сесть за стол';
  });

  document.getElementById('createRoomForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    values.max_players = Number(values.max_players);
    values.entry_fee = Number(values.entry_fee);
    values.total_rounds = Number(values.total_rounds);
    let stakeCard = null;
    if (values.card_stake) {
      const choice = await window.PokerCards?.pick({ok: 'Поставить и создать стол'});
      if (!choice) return;
      values.card_stake = true;
      values.card_id = choice.card_id;
      values.card_combo = choice.card_combo;
      stakeCard = choice.card;
      values.max_players = 2;
      values.total_rounds = 12;
    }
    try {
      const data = await api('/api/room_create.php', {method:'POST',body:JSON.stringify(values)});
      if (stakeCard) await window.PokerCards?.stake?.(stakeCard);
      location.href = base + '/game.php?room=' + data.room_id;
    } catch (error) { window.PokerUI.toast(error.message, 'error'); }
  });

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

  if (window.PokerWarsScheduler) {
    window.PokerWarsScheduler(loadRooms, 5000, 30000);
    window.PokerWarsScheduler(loadChat, 4000, 30000);
  } else {
    loadRooms(); loadChat();
    setInterval(loadRooms, 5000);
    setInterval(loadChat, 4000);
  }
})();
