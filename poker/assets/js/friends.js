(() => {
  const root = document.querySelector('[data-friends]');
  if (!root) return;
  const csrf = document.querySelector('meta[name="csrf-token"]').content;
  let activeFriendId = null;
  let timer = null; // stop function returned by PokerWarsScheduler
  let giftFriendId = null;
  let giftFriendName = '';
  let messagesSignature = '';

  const api = async (url, options = {}) => {
    const response = await fetch((window.APP_BASE || '') + url, {
      ...options,
      headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrf, ...(options.headers || {})}
    });
    const data = await response.json().catch(() => ({ok:false,error:'Сервер вернул неверный ответ.'}));
    if (!response.ok || !data.ok) throw new Error(data.error || 'Ошибка запроса.');
    return data;
  };

  const addForm = document.getElementById('addFriendForm');
  addForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const username = new FormData(addForm).get('username');
    try { const r = await api('/api/friend_action.php', {method:'POST', body:JSON.stringify({action:'send',username})}); window.PokerUI.toast(r.message, 'success'); addForm.reset(); }
    catch (e) { window.PokerUI.toast(e.message, 'error'); }
  });

  root.addEventListener('click', async (event) => {
    const actionButton = event.target.closest('[data-friend-action]');
    if (actionButton) {
      const row = actionButton.closest('[data-request-id]');
      actionButton.disabled = true;
      try {
        const accepting = actionButton.dataset.friendAction === 'accept';
        await api('/api/friend_action.php',{method:'POST',body:JSON.stringify({action:actionButton.dataset.friendAction,friendship_id:Number(row.dataset.requestId)})});
        window.PokerUI.flashNext(accepting ? 'Заявка принята — теперь вы друзья.' : 'Заявка отклонена.', accepting ? 'success' : 'info');
        window.PokerGo();
      }
      catch(e){ window.PokerUI.toast(e.message, 'error'); actionButton.disabled = false; }
      return;
    }
    const unblockButton = event.target.closest('[data-unblock-player]');
    if (unblockButton) {
      event.stopPropagation();
      const row = unblockButton.closest('[data-blocked-user-id]');
      try {
        await api('/api/player_action.php',{method:'POST',body:JSON.stringify({action:'unblock',target_user_id:Number(row.dataset.blockedUserId)})});
        row.remove();
      } catch(e) { window.PokerUI.toast(e.message, 'error'); }
      return;
    }
    const giftButton = event.target.closest('[data-send-gift]');
    if (giftButton) {
      event.stopPropagation();
      const row = giftButton.closest('[data-friend-id]');
      openGift(Number(row.dataset.friendId), row.dataset.friendName);
      return;
    }
    const catalogButton = event.target.closest('[data-gift-id]');
    if (catalogButton) {
      event.stopPropagation();
      if (!giftFriendId) return;
      catalogButton.disabled = true;
      try {
        const result = await window.PokerRewards.request('/api/gift_send.php',{attempt:window.PokerRewards.attempt(),friend_id:giftFriendId,gift_id:Number(catalogButton.dataset.giftId),message:document.getElementById('giftMessage')?.value||''});
        window.PokerUI.flashNext(result.message || 'Подарок отправлен.', 'success'); window.PokerGo();
      } catch(e) { window.PokerUI.toast(e.message, 'error'); catalogButton.disabled = false; }
      return;
    }
    const removeButton = event.target.closest('[data-remove-friend]');
    if (removeButton) {
      event.stopPropagation();
      const row = removeButton.closest('[data-friend-id]');
      if (!await window.PokerUI.confirm('Переписка сохранится, но дарить подарки и видеть его в списке друзей вы больше не сможете.', { title: 'Удалить ' + (row.dataset.friendName || 'игрока') + ' из друзей?', ok: 'Удалить', danger: true })) return;
      try { await api('/api/friend_action.php',{method:'POST',body:JSON.stringify({action:'remove',friendship_id:Number(row.dataset.friendshipId)})}); window.PokerUI.flashNext('Игрок удалён из друзей.', 'info'); window.PokerGo(); }
      catch(e){ window.PokerUI.toast(e.message, 'error'); }
      return;
    }
    const row = event.target.closest('[data-friend-id]');
    if (row && !event.target.closest('a,button')) openDialog(Number(row.dataset.friendId), row.dataset.friendName, {primary:row.dataset.friendPrimary, secondary:row.dataset.friendSecondary, tertiary:row.dataset.friendTertiary, effect:row.dataset.friendEffect}, row.dataset.canGift === '1');
  });

  function openGift(friendId, name) {
    giftFriendId = friendId; giftFriendName = name || 'друга';
    const drawer = document.getElementById('giftDrawer');
    if (drawer) { drawer.hidden = false; document.body.classList.add('cl-lock'); }
    const label = document.getElementById('giftFriendName'); if (label) label.textContent = giftFriendName;
  }
  const giftDrawer = document.getElementById('giftDrawer');
  const closeGift = () => { if (!giftDrawer) return; giftDrawer.hidden = true; if (!root.classList.contains('is-dialog-open') || window.innerWidth > 900) document.body.classList.remove('cl-lock'); };
  document.getElementById('giftClose')?.addEventListener('click', closeGift);
  giftDrawer?.addEventListener('click', event => { if (event.target === giftDrawer) closeGift(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && giftDrawer && !giftDrawer.hidden) closeGift(); });
  // На телефоне переписка открывается поверх списка; «назад» возвращает к списку.
  root.querySelector('[data-dialog-back]')?.addEventListener('click', () => {
    root.classList.remove('is-dialog-open');
    document.body.classList.remove('cl-lock');
  });
  document.getElementById('dialogGiftButton')?.addEventListener('click',()=>{ if(activeFriendId) openGift(activeFriendId,document.getElementById('dialogName')?.textContent||'друга'); });

  async function openDialog(friendId, name, nicknameStyle, canGift = false) {
    activeFriendId = friendId;
    messagesSignature = '';
    document.getElementById('dialogEmpty').hidden = true;
    document.getElementById('dialogView').hidden = false;
    const dialogName = document.getElementById('dialogName'); dialogName.textContent = name; dialogName.href = (window.APP_BASE || '') + '/profile.php?id=' + friendId; applyNicknameStyle(dialogName, nicknameStyle || {});
    const giftButton = document.getElementById('dialogGiftButton'); if (giftButton) giftButton.hidden = !canGift;
    document.querySelectorAll('[data-friend-id]').forEach(el => el.classList.toggle('is-active', Number(el.dataset.friendId) === friendId));
    root.classList.add('is-dialog-open');
    if (window.innerWidth <= 900) document.body.classList.add('cl-lock');
    await loadMessages();
    if (typeof timer === 'function') timer();
    else clearInterval(timer);
    timer = window.PokerWarsScheduler
      ? window.PokerWarsScheduler(loadMessages, 4000, 30000)
      : setInterval(loadMessages, 4000);
  }

  async function loadMessages() {
    if (!activeFriendId) return;
    try {
      const response = await fetch((window.APP_BASE || '') + '/api/messages_list.php?friend_id=' + activeFriendId);
      const data = await response.json();
      if (!data.ok) throw new Error(data.error);
      const signature = JSON.stringify(data.messages || []);
      if (signature === messagesSignature) return;
      messagesSignature = signature;
      const box = document.getElementById('privateMessages');
      const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      box.innerHTML = '';
      data.messages.forEach(message => {
        const item = document.createElement('div');
        item.className = 'private-message ' + (Number(message.sender_id) === activeFriendId ? 'incoming' : 'outgoing');
        const text = document.createElement('span'); text.textContent = message.message;
        const time = document.createElement('small'); time.textContent = new Date(message.created_at.replace(' ','T')).toLocaleTimeString('ru-RU', {hour:'2-digit',minute:'2-digit'});
        item.append(text,time); box.appendChild(item);
      });
      if (nearBottom) box.scrollTop = box.scrollHeight;
    } catch (e) { console.error(e); }
  }

  const autoOpen = root.querySelector('[data-auto-gift="1"][data-friend-id]') || root.querySelector('[data-auto-open][data-friend-id]');
  if (autoOpen) {
    openDialog(Number(autoOpen.dataset.friendId), autoOpen.dataset.friendName, {primary:autoOpen.dataset.friendPrimary,secondary:autoOpen.dataset.friendSecondary,tertiary:autoOpen.dataset.friendTertiary,effect:autoOpen.dataset.friendEffect}, autoOpen.dataset.canGift === '1')
      .then(() => { if (autoOpen.dataset.autoGift === '1') openGift(Number(autoOpen.dataset.friendId), autoOpen.dataset.friendName); });
  }

  document.getElementById('privateMessageForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!activeFriendId) return;
    const input = document.getElementById('privateMessageInput');
    const message = input.value.trim(); if (!message) return;
    try { await api('/api/message_send.php',{method:'POST',body:JSON.stringify({friend_id:activeFriendId,message})}); input.value=''; await loadMessages(); }
    catch(e){ window.PokerUI.toast(e.message, 'error'); }
  });
})();
