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

  async function loadRooms() {
    try {
      const response = await fetch(base + '/api/rooms_list.php', {cache:'no-store'});
      const data = await response.json();
      if (!data.ok) throw new Error(data.error);
      onlineCount.textContent = 'Онлайн: ' + data.online;
      const signature = JSON.stringify([data.rooms, data.active_room_id]);
      if (signature === roomsSignature) return;
      roomsSignature = signature;
      latestRooms = Array.isArray(data.rooms) ? data.rooms : [];
      latestActiveRoomId = data.active_room_id;
      renderRooms(latestRooms, latestActiveRoomId);
    } catch (error) {
      roomList.innerHTML = '<div class="empty-state">Не удалось загрузить столы.</div>';
    }
  }

  function renderRooms(rooms, activeRoomId) {
    const filtered = rooms.filter(room => roomFilter === 'all' || Number(room.total_rounds) === Number(roomFilter));
    roomList.innerHTML = '';
    if (!filtered.length) {
      roomList.innerHTML = `<div class="empty-state"><span>${iconSvg('dice')}</span><b>${rooms.length ? 'В этом формате пока нет столов' : 'Свободных столов пока нет'}</b><small>${rooms.length ? 'Выберите другой формат или создайте собственную комнату.' : 'Создайте первый стол и пригласите друзей.'}</small></div>`;
      return;
    }
    const fragment = document.createDocumentFragment();
    filtered.forEach(room => {
      const card = document.createElement('article');
      const full = room.player_count >= room.max_players;
      const active = Number(activeRoomId) === Number(room.id);
      card.className = `pw-room-v151${active ? ' is-active' : ''}${full && !active ? ' is-full' : ''}`;
      card.dataset.rounds = String(room.total_rounds);
      card.innerHTML = `
        <div class="pw-room-mark">${iconSvg('dice')}</div>
        <div class="pw-room-title"><b></b><small>${room.creator_is_bot ? '<span class="pw-bot-room-badge">Компьютер</span>' : 'Создал:'} <i></i></small></div>
        <div class="pw-room-stat"><small>Игроки</small><b>${iconSvg('friends')} ${room.player_count} / ${room.max_players}</b></div>
        <div class="pw-room-stat pw-room-format"><small>Формат</small><b>${room.total_rounds} раундов</b></div>
        <div class="pw-room-stat"><small>Ставка</small><b>${iconSvg('coins')} ${Number(room.entry_fee).toLocaleString('ru-RU')}</b></div>
        <button class="btn ${active ? 'btn-secondary' : 'btn-primary'} btn-small" ${full && !active ? 'disabled' : ''}></button>`;
      card.querySelector('.pw-room-title b').textContent = room.name;
      const creatorName = card.querySelector('.pw-room-title i');
      creatorName.textContent = room.creator_name;
      applyNicknameStyle(creatorName, room.creator_style || {primary:room.creator_color});
      const button = card.querySelector('button');
      button.textContent = active ? 'Открыть' : (full ? 'Заполнен' : 'Войти');
      button.addEventListener('click', async () => {
        if (active) { location.href = base + '/game.php?room=' + room.id; return; }
        try {
          await api('/api/room_join.php', {method:'POST', body:JSON.stringify({room_id:room.id})});
          location.href = base + '/game.php?room=' + room.id;
        } catch (error) { alert(error.message); loadRooms(); }
      });
      fragment.appendChild(card);
    });
    roomList.appendChild(fragment);
  }

  document.querySelectorAll('[data-room-filter]').forEach(button => {
    button.addEventListener('click', () => {
      roomFilter = button.dataset.roomFilter || 'all';
      document.querySelectorAll('[data-room-filter]').forEach(item => item.classList.toggle('active', item === button));
      renderRooms(latestRooms, latestActiveRoomId);
    });
  });

  function openCreateModal() {
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    window.setTimeout(() => modal.querySelector('input[name="name"]')?.focus(), 40);
  }

  function closeCreateModal() {
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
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
  const tutorialDots = tutorialModal ? Array.from(tutorialModal.querySelectorAll('.pw-tutorial-progress i')) : [];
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
    if (!modal || modal.hidden) document.body.classList.remove('modal-open');
    try {
      await api('/api/tutorial_complete.php', {method:'POST', body:JSON.stringify({})});
    } catch (_) {}
  }

  if (tutorialModal) {
    document.body.classList.add('modal-open');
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

  document.getElementById('createRoomForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    values.max_players = Number(values.max_players);
    values.entry_fee = Number(values.entry_fee);
    values.total_rounds = Number(values.total_rounds);
    try {
      const data = await api('/api/room_create.php', {method:'POST',body:JSON.stringify(values)});
      location.href = base + '/game.php?room=' + data.room_id;
    } catch (error) { alert(error.message); }
  });

  async function loadChat() {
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
      const fragment = document.createDocumentFragment();
      data.messages.forEach(message => {
        const item = document.createElement('div'); item.className = 'chat-message';
        const head = document.createElement('div');
        const name = document.createElement('button'); name.type = 'button'; name.className = 'chat-profile-link player-action-trigger'; name.textContent = message.username; name.dataset.playerId = String(message.user_id); name.dataset.playerName = message.username; name.dataset.mentionTarget = '#chatInput'; name.setAttribute('aria-haspopup','menu'); name.setAttribute('aria-expanded','false'); applyNicknameStyle(name, message.nickname_style || {primary:message.nickname_color});
        const time = document.createElement('small'); time.textContent = new Date(message.created_at.replace(' ','T')).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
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
    catch(error){ alert(error.message); }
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
