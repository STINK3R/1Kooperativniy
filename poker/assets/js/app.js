/** Переход из скрипта: загрузчик успевает появиться и там, где браузер не сообщает об уходе (iPhone). Без адреса — обновить страницу. */
window.PokerGo = url => { window.PokerLoader?.leave(url || location.href); if (url) location.href = url; else location.reload(); };

(() => {
  /** In-page replacements for window.alert / window.confirm: they keep the page's look,
   *  work inside fullscreen and never block polling or timers. */
  const ensureStack = () => {
    let stack = document.getElementById('uiToastStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'uiToastStack';
      stack.className = 'ui-toast-stack';
      stack.setAttribute('role', 'status');
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    return stack;
  };
  const toast = (message, type = 'info') => {
    if (!message) return;
    const item = document.createElement('div');
    item.className = 'ui-toast is-' + type;
    item.innerHTML = '<i aria-hidden="true"></i><span></span>';
    item.querySelector('i').textContent = type === 'error' ? '!' : type === 'success' ? '✓' : 'i';
    item.querySelector('span').textContent = String(message);
    const stack = ensureStack();
    stack.appendChild(item);
    while (stack.children.length > 3) stack.firstElementChild.remove();
    requestAnimationFrame(() => item.classList.add('show'));
    const hide = () => { item.classList.remove('show'); setTimeout(() => item.remove(), 250); };
    const timer = setTimeout(hide, type === 'error' ? 6000 : 3800);
    item.addEventListener('click', () => { clearTimeout(timer); hide(); });
  };
  const confirmDialog = (message, options = {}) => new Promise(resolve => {
    const previous = document.activeElement;
    const root = document.createElement('div');
    root.className = 'ui-confirm';
    root.innerHTML = '<div class="ui-confirm-backdrop"></div><div class="ui-confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="uiConfirmTitle" aria-describedby="uiConfirmText"><b id="uiConfirmTitle"></b><p id="uiConfirmText"></p><div class="ui-confirm-actions"><button type="button" class="ui-confirm-cancel"></button><button type="button" class="ui-confirm-ok"></button></div></div>';
    root.querySelector('b').textContent = options.title || 'Подтвердите действие';
    root.querySelector('p').textContent = String(message || '');
    const ok = root.querySelector('.ui-confirm-ok');
    const cancel = root.querySelector('.ui-confirm-cancel');
    ok.textContent = options.ok || 'Да';
    cancel.textContent = options.cancel || 'Отмена';
    if (options.danger) ok.classList.add('is-danger');
    const close = value => {
      document.removeEventListener('keydown', onKey, true);
      root.classList.remove('show');
      setTimeout(() => root.remove(), 180);
      if (previous && previous.focus) previous.focus();
      resolve(value);
    };
    const onKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(false); }
      if (event.key === 'Tab') { event.preventDefault(); (document.activeElement === ok ? cancel : ok).focus(); }
    };
    ok.addEventListener('click', () => close(true));
    cancel.addEventListener('click', () => close(false));
    root.querySelector('.ui-confirm-backdrop').addEventListener('click', () => close(false));
    document.addEventListener('keydown', onKey, true);
    (document.fullscreenElement || document.body).appendChild(root);
    requestAnimationFrame(() => { root.classList.add('show'); (options.danger ? cancel : ok).focus(); });
  });
  // A message that must survive a reload or redirect (e.g. after "accept friend" reloads the page).
  const flashNext = (message, type = 'success') => {
    try { sessionStorage.setItem('pokerFlash', JSON.stringify({ message, type })); } catch (_) {}
  };
  const showPendingFlash = () => {
    try {
      const raw = sessionStorage.getItem('pokerFlash');
      if (!raw) return;
      sessionStorage.removeItem('pokerFlash');
      const data = JSON.parse(raw);
      toast(data.message, data.type);
    } catch (_) {}
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showPendingFlash); else showPendingFlash();
  window.PokerUI = { toast, confirm: confirmDialog, flashNext };

  // Меню «⋯» (details.cl-menu) закрывается кликом мимо и клавишей Esc.
  document.addEventListener('click', event => {
    document.querySelectorAll('details.cl-menu[open]').forEach(menu => { if (!menu.contains(event.target)) menu.open = false; });
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') document.querySelectorAll('details.cl-menu[open]').forEach(menu => { menu.open = false; });
  });

  // Кнопка отправки формы с data-confirm спрашивает подтверждение в окне игры.
  document.addEventListener('click', async event => {
    const button = event.target.closest('button[data-confirm]');
    if (!button || button.dataset.confirmed === '1' || !button.form) return;
    event.preventDefault();
    if (!await confirmDialog(button.dataset.confirm, { ok: button.textContent.trim() || 'Да', danger: true })) return;
    button.dataset.confirmed = '1';
    button.form.requestSubmit(button);
    delete button.dataset.confirmed;
  });
})();

(() => {
  /**
   * Visibility-aware polling prevents duplicate requests and reduces load in background tabs.
   * visibleDelay may be a function (the delay is re-read after every run). The returned stop
   * function also has .now(): run the task right away (a live "table changed" signal).
   */
  window.PokerWarsScheduler = (task, visibleDelay = 5000, hiddenDelay = 30000) => {
    let timer = 0;
    let stopped = false;
    let running = false;
    let again = false;
    const visible = () => (typeof visibleDelay === 'function' ? visibleDelay() : visibleDelay);
    const nextDelay = () => (document.hidden ? Math.max(hiddenDelay, visible()) : visible());
    const schedule = delay => {
      window.clearTimeout(timer);
      if (!stopped) timer = window.setTimeout(run, delay);
    };
    const run = async () => {
      if (stopped) return;
      if (running) { again = true; return; }
      running = true;
      try { await task(); } catch (_) {}
      finally {
        running = false;
        if (again) { again = false; schedule(0); } else schedule(nextDelay());
      }
    };
    const onVisibility = () => schedule(document.hidden ? Math.min(hiddenDelay, 5000) : 100);
    document.addEventListener('visibilitychange', onVisibility);
    run();
    const stop = () => { stopped = true; window.clearTimeout(timer); document.removeEventListener('visibilitychange', onVisibility); };
    stop.now = () => { if (!stopped) { if (running) again = true; else schedule(0); } };
    return stop;
  };
})();

(() => {
  const effects = ['solid','gold','gradient','neon','aurora','fire','ice','galaxy','toxic','hologram','rainbow','royal','plasma','shadow','void','cyber','crystal','blood','electric','celestial','prism','magma','frostfire','emerald','collector'];
  const safeHex = value => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toUpperCase() : '#F7F4EA';
  window.applyNicknameStyle = (element, style = {}) => {
    if (!element) return element;
    effects.forEach(effect => element.classList.remove('nickname-fx-' + effect));
    const effect = effects.includes(String(style.effect || '').toLowerCase()) ? String(style.effect).toLowerCase() : 'solid';
    element.classList.add('nickname-fx', 'nickname-fx-' + effect);
    const primary = safeHex(style.primary || style.nickname_color);
    element.style.setProperty('--nick-a', primary);
    element.style.setProperty('--nick-b', safeHex(style.secondary || style.nickname_color_secondary || primary));
    element.style.setProperty('--nick-c', safeHex(style.tertiary || style.nickname_color_tertiary || primary));
    return element;
  };
})();

document.addEventListener('input', event => {
  const form = event.target.closest('.premium-admin-style-card');
  if (!form) return;
  const preview = form.querySelector('.admin-color-preview b');
  if (!preview) return;
  applyNicknameStyle(preview, {
    primary: form.querySelector('[name="hex_color"]')?.value,
    secondary: form.querySelector('[name="secondary_color"]')?.value,
    tertiary: form.querySelector('[name="tertiary_color"]')?.value,
    effect: form.querySelector('[name="effect"]')?.value
  });
  const name = form.querySelector('[name="name"]')?.value.trim();
  const caption = form.querySelector('.admin-color-preview span');
  if (caption && name) caption.textContent = name;
});

document.addEventListener('change', event => {
  if (event.target.matches('.premium-admin-style-card [name="effect"]')) {
    event.target.dispatchEvent(new Event('input', {bubbles:true}));
  }
});

document.addEventListener('DOMContentLoaded', () => {
(() => {
  const root = document.querySelector('[data-notification-center]');
  if (!root) return;
  const toggle = root.querySelector('[data-notification-toggle]');
  const popover = root.querySelector('[data-notification-popover]');
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const base = window.APP_BASE || '';
  const send = payload => fetch(base + '/api/notifications.php', {
    method: 'POST',
    headers: {'Content-Type':'application/json','X-CSRF-Token':csrf},
    body: JSON.stringify(payload),
    keepalive: true
  }).catch(() => null);
  const close = () => { if (!popover) return; popover.hidden = true; toggle?.setAttribute('aria-expanded','false'); };
  toggle?.addEventListener('click', event => {
    event.stopPropagation();
    const open = popover?.hidden !== false;
    if (popover) popover.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.addEventListener('click', event => { if (!root.contains(event.target)) close(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
  root.querySelector('[data-notification-read-all]')?.addEventListener('click', async () => {
    await send({action:'read_all'});
    root.querySelectorAll('.notification-item.is-unread').forEach(item => item.classList.remove('is-unread'));
    root.querySelector('[data-notification-count]')?.remove();
  });
  root.querySelectorAll('[data-notification-id]').forEach(link => link.addEventListener('click', () => {
    send({action:'read', notification_id:Number(link.dataset.notificationId)});
  }));
})();

(() => {
  const element = document.querySelector('[data-midnight-countdown]');
  if (!element) return;
  const update = () => {
    const now = new Date();
    const midnight = new Date(now);
    midnight.setHours(24,0,0,0);
    const left = Math.max(0, midnight.getTime() - now.getTime());
    const h = Math.floor(left / 3600000);
    const m = Math.floor((left % 3600000) / 60000);
    element.textContent = `Обновление через ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
  };
  update();
  setInterval(update, 30000);
})();
});

document.addEventListener('DOMContentLoaded', () => {
  const center = document.querySelector('[data-notification-center]');
  if (!center) return;
  const base = window.APP_BASE || '';
  let lastCount = Number(document.querySelector('[data-notification-count]')?.textContent || 0);
  let lastNotificationId = Number(center.dataset.latestNotificationId || 0);

  const setBadge = (host, count, className = 'feature-notice-badge', tag = 'span') => {
    if (!host) return;
    let badge = host.querySelector('.' + className);
    if (count > 0) {
      if (!badge) {
        badge = document.createElement(tag);
        badge.className = className;
        host.appendChild(badge);
      }
      badge.textContent = String(Math.min(99, count));
    } else if (badge) badge.remove();
  };

  const setNotificationBadge = count => {
    const trigger = document.querySelector('[data-notification-toggle]');
    if (!trigger) return;
    let badge = trigger.querySelector('[data-notification-count]');
    if (count > 0) {
      if (!badge) {
        badge = document.createElement('i');
        badge.className = trigger.classList.contains('cl-icon-btn') ? 'cl-badge' : 'nav-badge notification-badge';
        badge.dataset.notificationCount = '';
        trigger.appendChild(badge);
      }
      badge.textContent = String(Math.min(99, count));
    } else if (badge) badge.remove();
  };

  const showToast = (title, message, url = '', type = '') => {
    const moderation = type === 'chat_warning' || type === 'chat_mute';
    if (moderation && document.getElementById('chatModerationBanner')) return;
    const toast = document.createElement(url ? 'a' : 'div');
    toast.className = 'club-live-toast' + (moderation ? ' is-moderation' : '');
    if (url) toast.href = url;
    toast.innerHTML = '<span>!</span><div><b></b><small></small></div>';
    toast.querySelector('b').textContent = title || 'Новое событие';
    toast.querySelector('small').textContent = message || 'Откройте центр уведомлений.';
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 5200);
  };

  /* Окно «Ваш матч готов»: поверх любой страницы клуба, кроме самого стола матча.
     Закрыть нельзя — только свернуть в плашку с таймером. */
  let readyRoom = 0;
  let readyTimer = 0;
  let titleTimer = 0;
  const baseTitle = document.title;
  const stopReady = () => {
    window.clearInterval(readyTimer);
    window.clearInterval(titleTimer);
    document.title = baseTitle;
    document.querySelectorAll('.tn-ready, .tn-ready-pill').forEach(el => el.remove());
    readyRoom = 0;
  };
  const beep = () => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, .18].forEach(at => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.frequency.value = at ? 988 : 784;
        gain.gain.setValueAtTime(.0001, ctx.currentTime + at);
        gain.gain.exponentialRampToValueAtTime(.12, ctx.currentTime + at + .02);
        gain.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + at + .16);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + at); osc.stop(ctx.currentTime + at + .18);
      });
    } catch (_) {}
  };
  const showReady = match => {
    const onThisTable = /\/game\.php$/.test(location.pathname) && new URLSearchParams(location.search).get('room') === String(match.room_id);
    if (onThisTable || match.status !== 'ready') { stopReady(); return; }
    if (readyRoom === match.room_id) return;
    stopReady();
    readyRoom = match.room_id;
    const minimizedKey = 'tn-min-' + match.room_id;
    const me = document.querySelector('meta[name="pw-user"]')?.content || 'Вы';
    const overlay = document.createElement('div');
    overlay.className = 'tn-ready';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Ваш матч готов');
    overlay.innerHTML = `<div class="tn-ready-card"><span class="tn-ready-stage"></span><b style="font-size:22px">Ваш матч готов</b>
      <div class="tn-ready-vs"><div><span class="tn-ready-ava is-me"></span><b>Вы</b><small></small></div><i>vs</i><div><span class="tn-ready-ava"></span><b></b><small></small></div></div>
      <span class="tn-ready-timer">3:00</span><span class="tn-ready-hint">Не пришли вовремя — поражение неявкой</span>
      <a class="tn-ready-go">К столу</a><button type="button" class="tn-ready-min">Свернуть</button></div>`;
    overlay.querySelector('.tn-ready-stage').textContent = match.stage + ' · ' + match.title;
    const sides = overlay.querySelectorAll('.tn-ready-vs > div');
    face(sides[0].querySelector('.tn-ready-ava'), me, match.my_avatar);
    sides[0].querySelector('small').textContent = me;
    face(sides[1].querySelector('.tn-ready-ava'), match.rival?.name, match.rival?.avatar);
    sides[1].querySelector('b').textContent = match.rival?.name || 'Соперник';
    sides[1].querySelector('small').textContent = 'рейтинг ' + Number(match.rival?.rating || 0).toLocaleString('ru-RU');
    overlay.querySelector('.tn-ready-go').href = match.url;
    const pill = document.createElement('a');
    pill.className = 'tn-ready-pill';
    pill.href = match.url;
    pill.innerHTML = 'Матч готов <b>3:00</b><span>К столу</span>';
    const minimize = () => { sessionStorage.setItem(minimizedKey, '1'); overlay.remove(); document.body.appendChild(pill); };
    overlay.querySelector('.tn-ready-min').addEventListener('click', minimize);
    if (sessionStorage.getItem(minimizedKey)) document.body.appendChild(pill);
    else {
      document.body.appendChild(overlay);
      overlay.querySelector('.tn-ready-go').focus();
      beep();
      try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([120, 80, 120]); } catch (_) {}
    }
    const deadline = match.deadline ? new Date(match.deadline).getTime() : Date.now() + 180000;
    const tick = () => {
      const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      const text = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      const big = overlay.querySelector('.tn-ready-timer');
      if (big) { big.textContent = text; big.classList.toggle('is-low', s <= 30); }
      const small = pill.querySelector('b');
      if (small) small.textContent = text;
    };
    tick();
    readyTimer = window.setInterval(tick, 1000);
    let flip = false;
    titleTimer = window.setInterval(() => { flip = !flip; document.title = flip ? '⚔ Ваш матч готов!' : baseTitle; }, 1000);
  };

  let lastRewards = 0;
  /** Буква ника, а поверх — аватар RefSale; не загрузился — останется буква. */
  const face = (el, name, url) => {
    el.textContent = (String(name || '?').trim()[0] || '?').toUpperCase();
    if (!url) return;
    const img = new Image();
    img.alt = ''; img.onerror = () => img.remove(); img.src = url;
    el.appendChild(img);
  };
  const refresh = window.PokerCounts = async () => {
    try {
      const response = await fetch(base + '/api/notification_state.php', {headers:{'Accept':'application/json'},cache:'no-store'});
      const data = await response.json();
      if (!response.ok || !data.ok) return;
      const count = Number(data.counts?.all || 0);
      setNotificationBadge(count);
      const tournamentCount = Number(data.counts?.tournament || 0);
      const missionCount = Number(data.counts?.missions || 0);
      const leagueCount = Number(data.counts?.leagues || 0);
      const tournamentFeature = document.querySelector('[data-feature-notice="tournament"]');
      const missionFeature = document.querySelector('[data-feature-notice="missions"]');
      const leagueFeature = document.querySelector('[data-feature-notice="leagues"]');
      setBadge(tournamentFeature, tournamentCount);
      setBadge(missionFeature, missionCount);
      setBadge(leagueFeature, leagueCount);
      missionFeature?.classList.toggle('has-reward', missionCount > 0);
      leagueFeature?.classList.toggle('has-promotion', leagueCount > 0);
      document.querySelectorAll('.nav-with-badge, .mobile-friend-link').forEach(link => setBadge(link, Number(data.counts?.friends || 0), 'nav-badge'));
      // Новое меню: у каждого пункта data-nav-badge с именем счётчика из ответа.
      document.querySelectorAll('[data-nav-badge]').forEach(link => {
        const key = link.dataset.navBadge;
        if (key) setBadge(link, Number(data.counts?.[key] || 0), 'cl-badge', 'i');
      });
      const moreButton = document.querySelector('[data-more-open]');
      if (moreButton) setBadge(moreButton, Number(data.counts?.tournament || 0) + Number(data.counts?.leagues || 0) + Number(data.counts?.friends || 0), 'cl-badge', 'i');

      const tournamentCard = tournamentFeature;
      if (tournamentCard) {
        tournamentCard.classList.toggle('is-live', Number(data.tournament?.live || 0) > 0);
        tournamentCard.classList.toggle('is-soon', Number(data.tournament?.live || 0) === 0 && Number(data.tournament?.soon || 0) > 0);
      }

      if (data.match) showReady(data.match); else if (readyRoom) stopReady();

      const newestId = Number(data.latest?.id || 0);
      // Пришёл подарок: вместо обычного уведомления — коробка (rewards.js)
      const waiting = Number(data.counts?.rewards || 0), boxed = waiting > lastRewards;
      lastRewards = waiting;
      document.dispatchEvent(new CustomEvent('poker:rewards', {detail: waiting}));
      if (newestId > lastNotificationId && count > lastCount && data.latest?.type !== 'tournament_match' && !boxed) {
        showToast(data.latest?.title, data.latest?.message, data.latest?.url || '', data.latest?.type || '');
      }
      if (newestId > lastNotificationId) lastNotificationId = newestId;
      lastCount = count;
    } catch (_) {}
  };

  if (window.PokerWarsScheduler) window.PokerWarsScheduler(refresh, 10000, 60000);
  else { refresh(); setInterval(refresh, 10000); }
});

document.addEventListener('DOMContentLoaded', () => {
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const base = window.APP_BASE || '';
  let activeTrigger = null;
  let activeData = null;

  const menu = document.createElement('div');
  menu.className = 'player-action-menu';
  menu.hidden = true;
  menu.innerHTML = `
    <div class="player-action-identity">
      <span class="player-action-avatar"><svg class="game-icon"><use href="${base}/assets/icons.svg#icon-profile"></use></svg></span>
      <div><small>Игрок Poker Wars</small><b data-player-menu-name></b></div>
      <button type="button" class="player-menu-close" aria-label="Закрыть">×</button>
    </div>
    <div class="player-action-list">
      <button type="button" data-player-action="profile"><svg class="game-icon"><use href="${base}/assets/icons.svg#icon-profile"></use></svg><span><b>Открыть профиль</b><small>Статистика и достижения</small></span></button>
      <button type="button" data-player-action="message"><svg class="game-icon"><use href="${base}/assets/icons.svg#icon-chat"></use></svg><span><b>Написать в ЛС</b><small>Открыть личный диалог</small></span></button>
      <button type="button" data-player-action="mention"><svg class="game-icon"><use href="${base}/assets/icons.svg#icon-arrow"></use></svg><span><b>Упомянуть</b><small>Добавить ник в сообщение</small></span></button>
      <button type="button" class="danger-soft" data-player-action="block"><svg class="game-icon"><use href="${base}/assets/icons.svg#icon-lock"></use></svg><span><b>Добавить в ЧС</b><small>Скрыть сообщения игрока</small></span></button>
    </div>
    <div class="player-admin-actions" data-player-admin-actions hidden>
      <span>МОДЕРАЦИЯ</span>
      <div>
        <button type="button" data-player-action="warn"><svg class="game-icon"><use href="${base}/assets/icons.svg#icon-warning"></use></svg> Предупредить</button>
        <button type="button" data-player-action="mute"><svg class="game-icon"><use href="${base}/assets/icons.svg#icon-muted"></use></svg> Мут 30 мин.</button>
        <button type="button" class="danger" data-player-action="ban"><svg class="game-icon"><use href="${base}/assets/icons.svg#icon-lock"></use></svg> Забанить</button>
      </div>
    </div>`;
  document.body.appendChild(menu);

  const closeMenu = () => {
    menu.hidden = true;
    menu.classList.remove('is-open');
    activeTrigger?.setAttribute('aria-expanded','false');
    activeTrigger = null;
    activeData = null;
  };

  const positionMenu = trigger => {
    const rect = trigger.getBoundingClientRect();
    const margin = 12;
    menu.hidden = false;
    menu.style.visibility = 'hidden';
    const width = menu.offsetWidth || 310;
    const height = menu.offsetHeight || 360;
    let left = rect.left;
    let top = rect.bottom + 8;
    if (left + width > window.innerWidth - margin) left = window.innerWidth - width - margin;
    if (top + height > window.innerHeight - margin) top = Math.max(margin, rect.top - height - 8);
    menu.style.left = Math.max(margin,left) + 'px';
    menu.style.top = Math.max(margin,top) + 'px';
    menu.style.visibility = '';
    requestAnimationFrame(() => menu.classList.add('is-open'));
  };

  const requestAction = async (action, extra = {}) => {
    const response = await fetch(base + '/api/player_action.php', {
      method:'POST',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},
      body:JSON.stringify({action,target_user_id:Number(activeData.id),...extra})
    });
    const data = await response.json().catch(() => ({ok:false,error:'Сервер вернул неверный ответ.'}));
    if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось выполнить действие.');
    return data;
  };

  document.addEventListener('click', event => {
    const trigger = event.target.closest('.player-action-trigger');
    if (trigger) {
      event.preventDefault();
      event.stopPropagation();
      if (activeTrigger === trigger && !menu.hidden) { closeMenu(); return; }
      activeTrigger?.setAttribute('aria-expanded','false');
      activeTrigger = trigger;
      activeTrigger.setAttribute('aria-expanded','true');
      activeData = {
        id: Number(trigger.dataset.playerId || 0),
        username: String(trigger.dataset.playerName || trigger.textContent || '').trim(),
        mentionTarget: trigger.dataset.mentionTarget || ''
      };
      menu.querySelector('[data-player-menu-name]').textContent = activeData.username;
      const host = trigger.closest('[data-is-admin]');
      const isAdmin = Number(host?.dataset.isAdmin || trigger.dataset.viewerAdmin || 0) === 1;
      const viewerId = Number(host?.dataset.userId || trigger.dataset.viewerId || 0);
      menu.querySelector('[data-player-admin-actions]').hidden = !isAdmin || viewerId === activeData.id;
      menu.querySelector('[data-player-action="block"]').hidden = viewerId === activeData.id;
      menu.querySelector('[data-player-action="message"]').hidden = viewerId === activeData.id;
      menu.querySelector('[data-player-action="mention"]').hidden = viewerId === activeData.id;
      positionMenu(trigger);
      return;
    }
    if (!menu.hidden && !menu.contains(event.target)) closeMenu();
  });

  menu.querySelector('.player-menu-close')?.addEventListener('click', closeMenu);
  menu.addEventListener('click', async event => {
    const button = event.target.closest('[data-player-action]');
    if (!button || !activeData) return;
    const action = button.dataset.playerAction;
    if (action === 'profile') { window.PokerGo(base + '/profile.php?id=' + activeData.id); return; }
    if (action === 'message') { window.PokerGo(base + '/friends.php?open=' + activeData.id); return; }
    if (action === 'mention') {
      const input = activeData.mentionTarget ? document.querySelector(activeData.mentionTarget) : null;
      if (input) {
        const mention = '@' + activeData.username + ' ';
        if (!input.value.includes('@' + activeData.username)) input.value = (input.value.trim() ? input.value.trim() + ' ' : '') + mention;
        input.focus();
        input.setSelectionRange(input.value.length,input.value.length);
      }
      closeMenu();
      return;
    }
    if (action === 'block') {
      const target = { ...activeData };
      menu.hidden = true;
      if (!await window.PokerUI.confirm('Его сообщения исчезнут из чата, а личная переписка будет отключена.', { title: 'Добавить ' + target.username + ' в чёрный список?', ok: 'В чёрный список', danger: true })) { closeMenu(); return; }
      activeData = target;
      try {
        const targetId = target.id;
        const result = await requestAction('block');
        closeMenu();
        document.querySelectorAll('.chat-message [data-player-id="' + targetId + '"]').forEach(name => name.closest('.chat-message')?.remove());
        window.PokerUI.toast(result.message, 'success');
      } catch (error) { window.PokerUI.toast(error.message, 'error'); }
      return;
    }
    if (['warn','mute','ban'].includes(action)) {
      const labels = {warn:'предупреждение',mute:'мут на 30 минут',ban:'постоянный бан'};
      const reason = prompt('Причина: ' + labels[action], 'Нарушение правил общения.');
      if (reason === null) return;
      const target = { ...activeData };
      if (action === 'ban' && !await window.PokerUI.confirm('Заблокировать игрока ' + activeData.username + '? Он потеряет доступ к игре.', { ok: 'Заблокировать', danger: true })) return;
      button.disabled = true;
      try {
        activeData = target;
        const targetId = target.id;
        const result = await requestAction(action,{reason,minutes:30});
        closeMenu();
        window.PokerUI.toast(result.message, 'success');
        if (action === 'ban') document.querySelectorAll('.chat-message [data-player-id="' + targetId + '"]').forEach(name => name.closest('.chat-message')?.remove());
      } catch (error) { window.PokerUI.toast(error.message, 'error'); }
      finally { button.disabled = false; }
    }
  });

  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });
  window.addEventListener('resize', closeMenu);
  // Capture phase catches every inner scroller too (the category carousel restores its
  // scrollLeft on each poll), which used to close the menu a moment after it opened.
  window.addEventListener('scroll', event => {
    const target = event.target;
    if (target === document || target === document.documentElement || target === document.body) closeMenu();
  }, true);
});

/* Tab strips (shop, inventory) scroll horizontally on phones. Bring the active tab into
   view, otherwise a player who lands on ?tab=gif sees an unrelated tab highlighted off-screen. */
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.pw-store-tabs, .pw-inventory-tabs, .cl-tabs').forEach(strip => {
    const active = strip.querySelector('.active, .is-active');
    if (!active || strip.scrollWidth <= strip.clientWidth + 2) return;
    const offset = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
    strip.scrollTo({left: Math.max(0, offset), behavior: 'instant' in window ? 'instant' : 'auto'});
  });
});

/* Лист «Ещё» в нижней панели телефона: остальные разделы, версия и выход. */
document.addEventListener('DOMContentLoaded', () => {
  const sheet = document.getElementById('clMore');
  const button = document.querySelector('[data-more-open]');
  if (!sheet || !button) return;
  const close = () => { sheet.hidden = true; button.setAttribute('aria-expanded', 'false'); document.body.classList.remove('cl-lock'); };
  button.addEventListener('click', () => {
    if (!sheet.hidden) { close(); return; }
    sheet.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    document.body.classList.add('cl-lock');
  });
  sheet.querySelectorAll('[data-more-close]').forEach(el => el.addEventListener('click', close));
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !sheet.hidden) close(); });
  window.matchMedia('(min-width: 1024px)').addEventListener?.('change', close);
});

(() => {
  // Club pages: a POST form shows a spinner and cannot be sent twice (double purchases, double claims).
  document.addEventListener('submit', event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !document.body.classList.contains('page-club')) return;
    if ((form.getAttribute('method') || '').toLowerCase() !== 'post' || event.defaultPrevented) return;
    if (form.dataset.busy === '1') { event.preventDefault(); return; }
    form.dataset.busy = '1';
    const button = event.submitter || form.querySelector('button[type="submit"], button:not([type])');
    if (button) { button.classList.add('is-busy'); button.setAttribute('aria-busy', 'true'); }
    // Back/forward cache restores the page as it was: make the form usable again.
    window.addEventListener('pageshow', () => { form.dataset.busy = ''; button?.classList.remove('is-busy'); button?.removeAttribute('aria-busy'); }, { once: true });
  });
  // Tab strips that scroll sideways on phones fade at the edge so the hidden tabs are discoverable.
  const markTabs = () => document.querySelectorAll('.cl-tabs').forEach(tabs => {
    const overflow = tabs.scrollWidth > tabs.clientWidth + 2;
    tabs.classList.toggle('is-overflowing', overflow);
    tabs.classList.toggle('is-end', overflow && tabs.scrollLeft + tabs.clientWidth >= tabs.scrollWidth - 4);
  });
  const init = () => {
    markTabs();
    document.querySelectorAll('.cl-tabs').forEach(tabs => tabs.addEventListener('scroll', markTabs, { passive: true }));
    window.addEventListener('resize', markTabs);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

/**
 * «Включить уведомления» в игре. Подписка — та же, что в RefSale (один сайт,
 * один service worker /sw.js): push о призах, сроках и «ваш матч готов»
 * приходят через RefSale. Разрешение спрашиваем только по нажатию кнопки.
 */
(() => {
 // app.js подключён в <head>: блоки на странице появятся только после разбора документа
 const start = () => {
  const boxes = document.querySelectorAll('[data-push-optin]');
  if (!boxes.length) return;
  const DISMISS_KEY = 'kokon_push_optin_hidden';
  const TOKEN_KEY = 'coop_token';
  const ua = navigator.userAgent;
  const isIOS = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && 'ontouchend' in document);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const toast = (text, type) => window.PokerUI?.toast(text, type);
  const hiddenUntil = Number(localStorage.getItem(DISMISS_KEY) || 0);
  if (hiddenUntil > Date.now()) return;

  const b64ToBytes = (b64) => {
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  };
  const authHeaders = () => {
    let token = '';
    try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch { /* приватный режим */ }
    return token ? { Authorization: 'Bearer ' + token } : {};
  };
  const show = (box, mode) => {
    const button = box.querySelector('[data-push-optin-on]');
    if (mode === 'ios') {
      box.querySelector('[data-push-optin-text]').textContent = 'Добавьте RefSale на экран «Домой» (Safari → «Поделиться») и включите уведомления в профиле.';
      button.hidden = true;
    }
    box.hidden = false;
  };
  const hideAll = () => boxes.forEach((b) => { b.hidden = true; });

  const enable = async (button) => {
    button.disabled = true;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        toast(permission === 'denied' ? 'Уведомления запрещены в настройках браузера' : 'Уведомления не включены', 'error');
        if (permission === 'denied') hideAll();
        return;
      }
      const reg = (await navigator.serviceWorker.getRegistration('/')) || (await navigator.serviceWorker.register('/sw.js', { scope: '/' }));
      await navigator.serviceWorker.ready;
      const keyRes = await fetch('/api/push/key', { cache: 'no-store' });
      const { publicKey } = await keyRes.json();
      if (!publicKey) throw new Error('no key');
      const sub = (await reg.pushManager.getSubscription())
        || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }));
      const res = await fetch('/api/push/subscribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      if (!res.ok) { toast('Войдите в RefSale, чтобы включить уведомления', 'error'); return; }
      try { localStorage.setItem('refsale_push_endpoint', sub.endpoint); } catch { /* ignore */ }
      // Нажал «Включить» здесь — значит, хочет и уведомления из игры
      fetch('/api/notify/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify({ game: true }) }).catch(() => {});
      hideAll();
      toast('Уведомления включены: пришлём о призах, сроках и матчах', 'success');
    } catch {
      toast('Не удалось включить уведомления', 'error');
    } finally {
      button.disabled = false;
    }
  };

  const init = async () => {
    if (isIOS && !standalone) { boxes.forEach((b) => show(b, 'ios')); return; }
    if (!supported || Notification.permission === 'denied') return;
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub && Notification.permission === 'granted') return; // уже включены на этом устройстве
    } catch { /* покажем кнопку */ }
    boxes.forEach((b) => show(b, 'button'));
  };

  boxes.forEach((box) => {
    box.querySelector('[data-push-optin-on]')?.addEventListener('click', (e) => enable(e.currentTarget));
    box.querySelector('[data-push-optin-close]')?.addEventListener('click', () => {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + 14 * 24 * 3600 * 1000));
      hideAll();
    });
  });
  void init();
 };
 if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
