/*
 * Турниры: действия (запись, отметка, отмена, сдача), отсчёты и страница турнира
 * с живой сеткой. Состояние страницы приходит из api/tournament_state.php раз в 5 с.
 */
(() => {
  const base = window.APP_BASE || '';
  const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
  const fmt = n => Number(n || 0).toLocaleString('ru-RU');
  const icon = name => `<svg class="game-icon" aria-hidden="true"><use href="${base}/assets/icons.svg#icon-${name}"></use></svg>`;

  const toast = (title, message, isError = false) => {
    const el = document.createElement('div');
    el.className = 'club-live-toast' + (isError ? ' is-error' : '');
    el.setAttribute('role', 'status');
    el.innerHTML = '<span>' + (isError ? '!' : '✓') + '</span><div><b></b><small></small></div>';
    el.querySelector('b').textContent = title;
    el.querySelector('small').textContent = message || '';
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 4200);
  };

  const action = async (name, id, extra = {}) => {
    const response = await fetch(base + '/api/tournament_action.php', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-Token': csrf()},
      body: JSON.stringify({...extra, action: name, tournament_id: id, csrf: csrf()}),
    });
    const data = await response.json().catch(() => ({ok: false, error: 'Сервер не ответил. Попробуйте ещё раз.'}));
    if (!data.ok) throw new Error(data.error || 'Не получилось.');
    return data;
  };

  /* Отсчёт: «02:41», «1 д 03:12:09» */
  const left = iso => Math.max(0, new Date(iso).getTime() - Date.now());
  const clock = ms => {
    const s = Math.ceil(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    const pad = v => String(v).padStart(2, '0');
    if (d) return `${d} д ${pad(h)}:${pad(m)}`;
    return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  };
  const tickCountdowns = () => document.querySelectorAll('[data-countdown]').forEach(el => {
    const ms = left(el.dataset.countdown);
    el.textContent = ms > 0 ? clock(ms) : (el.dataset.countdownDone || 'сейчас');
  });
  setInterval(tickCountdowns, 1000);
  document.addEventListener('DOMContentLoaded', tickCountdowns);

  let onChanged = () => window.location.reload();

  const PIN = '<svg class="game-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  const REGION_TEXT = {
    moscow: {
      title: 'Приз вручают в Москве',
      text: 'Привезём курьером по Москве или передадим при встрече. Участвуйте, если сможете забрать приз в Москве.',
      check: 'Смогу получить приз в Москве',
    },
    rubel: {
      title: 'Доставка по России и Беларуси',
      text: 'Отправим по адресу или в пункт выдачи в России или Беларуси. В другие страны приз не доставляется.',
      check: 'Приз можно доставить мне в Россию или Беларусь',
    },
  };

  /* Перед записью на турнир с вещевым призом игрок подтверждает, что сможет его получить. */
  const confirmRegion = (region, prize, image, valid) => new Promise(resolve => {
    const copy = REGION_TEXT[region] || REGION_TEXT.rubel;
    const modal = document.createElement('div');
    modal.className = 'cl-modal tn-region';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'tnRegionTitle');
    modal.innerHTML = `<div class="cl-modal-card">
      <button type="button" class="cl-modal-close" data-close aria-label="Закрыть">×</button>
      <div class="tn-region-prize"><span class="tn-gift-img">${image ? `<img src="${esc(image)}" alt="">` : icon('gift')}</span>
        <span><small>Главный приз</small><b>${esc(prize || 'Приз')}</b></span></div>
      <h2 id="tnRegionTitle">${PIN}${esc(copy.title)}</h2>
      <p>${esc(copy.text)}</p>
      ${valid ? `<p class="tn-region-valid">${icon('history')}<span>Срок: приз нужно ${esc(valid)}, иначе он сгорит.</span></p>` : ''}
      <label class="tn-region-check"><input type="checkbox" data-ok> <span>${esc(copy.check)}</span></label>
      <div class="cl-modal-actions"><button type="button" class="cl-btn" data-close>Отмена</button><button type="button" class="cl-btn is-primary" data-go disabled>Участвовать</button></div>
    </div>`;
    const previous = document.activeElement;
    const close = result => {
      document.removeEventListener('keydown', onKey);
      modal.remove();
      previous?.focus?.();
      resolve(result);
    };
    const onKey = e => { if (e.key === 'Escape') close(false); };
    document.addEventListener('keydown', onKey);
    modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('[data-close]')) close(false); });
    const box = modal.querySelector('[data-ok]');
    const go = modal.querySelector('[data-go]');
    box.addEventListener('change', () => { go.disabled = !box.checked; });
    go.addEventListener('click', () => close(true));
    document.body.appendChild(modal);
    box.focus();
  });

  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-t-action]');
    if (!button || button.disabled) return;
    const question = button.dataset.tConfirm;
    if (question && !window.confirm(question)) return;
    const extra = {};
    if (button.dataset.tAction === 'register' && button.dataset.tRegion) {
      if (!await confirmRegion(button.dataset.tRegion, button.dataset.tPrize, button.dataset.tPrizeImg, button.dataset.tPrizeValid)) return;
      extra.region_ok = true;
    }
    button.disabled = true;
    try {
      const data = await action(button.dataset.tAction, Number(button.dataset.tId), extra);
      toast(button.dataset.tAction === 'surrender' ? 'Матч сдан' : 'Готово', data.message);
      const coins = document.querySelector('[data-wallet-coins]');
      if (coins && typeof data.coins === 'number') coins.textContent = fmt(data.coins);
      await onChanged(data);
    } catch (error) {
      toast('Не получилось', error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  /* ───────────── Страница турнира ───────────── */

  const page = document.querySelector('[data-tournament-page]');
  if (!page) return;
  const id = Number(page.dataset.id);
  let state = JSON.parse(document.getElementById('tournamentState')?.textContent || 'null');
  let tab = 'bracket';
  let round = null;            // выбранный раунд на телефоне
  let celebrated = false;
  const $ = sel => page.querySelector(sel);

  const statusTone = {running: 'is-live', checkin: 'is-gold', registration: 'is-green', cancelled: 'is-red'};
  const entryLabel = {
    registered: 'записан', checked_in: 'отмечен', playing: 'в игре', eliminated: 'выбыл', champion: 'чемпион',
    withdrawn: 'вышел', no_checkin: 'не отметился', disqualified: 'дисквалифицирован', refunded: 'взнос возвращён',
  };

  const nick = player => {
    if (!player) return '<span class="tn-tbd">—</span>';
    return `<span class="tn-name" data-nick='${esc(JSON.stringify(player.style || {}))}'>${esc(player.name)}</span>`;
  };
  const paintNicks = root => root.querySelectorAll('[data-nick]').forEach(el => {
    try { window.applyNicknameStyle?.(el, JSON.parse(el.dataset.nick)); } catch (_) {}
    el.removeAttribute('data-nick');
  });

  const renderHead = () => {
    $('[data-t-sub]').innerHTML = `<span class="cl-tag ${statusTone[state.status] || ''}">${state.status === 'running' ? 'LIVE' : esc(state.status_label)}</span>
      <span>${esc(state.format_label)}</span><span>${esc(state.starts_label)}</span><span>${state.taken} / ${state.max_players} мест</span>`;
    const special = state.special || [];
    const items = special.filter(r => r.kind === 'item');
    const main = items[0] || null;
    const noCoins = state.pool <= 0 && special.length > 0;
    $('[data-t-pool]').hidden = noCoins;
    $('[data-t-pool-label]').hidden = noCoins;
    $('[data-t-pool]').innerHTML = `${icon('coins')}${fmt(state.pool)}${state.reward_dice > 0 ? `<em>+${state.reward_dice} костей</em>` : ''}`;
    const giftBox = $('[data-t-gift]');
    giftBox.hidden = !special.length;
    if (special.length) {
      const rest = special.filter(r => r !== main);
      giftBox.innerHTML = (main ? `<div class="tn-gift is-hero"><span class="tn-gift-img">${main.image ? `<img src="${esc(main.image)}" alt="">` : icon('gift')}</span>
          <span class="tn-gift-text"><small>${esc(main.place)}${main.each ? ', каждому' : ''}</small><b>${esc(main.title)}</b>${state.region_phrase ? `<span class="tn-gift-region">${PIN}${esc(state.region_phrase)}</span>` : ''}
          <span class="tn-gift-valid">${icon('history')}${esc(main.validity)}</span></span></div>` : '')
        + (rest.length ? `<div class="tn-gift-chips">${rest.map(r => `<span class="tn-chip is-${esc(r.kind)}">${esc(r.place)}: ${esc(r.title)} · ${r.days} дн.</span>`).join('')}</div>` : '');
    }
    const timer = $('[data-t-timer]');
    timer.hidden = !state.deadline;
    if (state.deadline) {
      $('[data-t-timer-label]').textContent = state.deadline_label;
      const value = $('[data-t-timer-value]');
      value.dataset.countdown = state.deadline;
      value.dataset.countdownDone = 'сейчас';
    }
    const buttons = [];
    const fee = state.entry_fee > 0 ? ` за ${fmt(state.entry_fee)}` : ' бесплатно';
    if (state.actions.includes('checkin')) buttons.push(`<button class="cl-btn is-primary" type="button" data-t-action="checkin" data-t-id="${id}">Отметиться</button>`);
    const regionAttrs = items.length && state.region ? ` data-t-region="${esc(state.region)}" data-t-prize="${esc(main.title)}" data-t-prize-img="${esc(main.image || '')}" data-t-prize-valid="${esc(main.validity || '')}"` : '';
    if (state.actions.includes('register')) buttons.push(`<button class="cl-btn is-primary" type="button" data-t-action="register" data-t-id="${id}"${regionAttrs}>${state.format === 'sitgo' ? 'Войти' : 'Участвовать'}${fee}</button>`);
    if (state.actions.includes('unregister')) buttons.push(`<button class="cl-btn is-ghost is-sm" type="button" data-t-action="unregister" data-t-id="${id}" data-t-confirm="Отменить запись? Взнос вернётся полностью.">Отменить запись</button>`);
    if (!buttons.length && ['registration', 'checkin'].includes(state.status) && !state.me) {
      buttons.push(`<span class="cl-btn" aria-disabled="true">${state.taken >= state.max_players ? 'Мест нет' : 'Запись недоступна'}</span>`);
    }
    $('[data-t-actions]').innerHTML = buttons.join('');
    $('[data-t-count]').textContent = String(state.participants.filter(p => !['withdrawn', 'refunded', 'no_checkin'].includes(p.status)).length || '');
  };

  const pathIcon = {match: 'table', playing: 'dice', waiting: 'history', champion: 'crown', out: 'trophy', checkin: 'bell', queue: 'users', registered: 'calendar', checked: 'calendar'};
  const renderPath = () => {
    const box = $('[data-t-path]');
    const p = state.path;
    if (!p || p.kind === 'none') { box.hidden = true; return; }
    box.hidden = false;
    box.className = 'tn-path is-' + p.kind;
    let cta = '';
    if (p.room_id) cta = `<a class="cl-btn is-primary" href="${base}/game.php?room=${p.room_id}">К столу</a>`;
    if (p.kind === 'checkin') cta = `<button class="cl-btn is-primary" type="button" data-t-action="checkin" data-t-id="${id}">Отметиться</button>`;
    const timer = p.kind === 'match' && p.deadline ? `<span class="tn-path-timer"><b data-countdown="${esc(p.deadline)}" data-countdown-done="время вышло">…</b><small>до неявки</small></span>` : '';
    box.innerHTML = `<span class="tn-path-icon">${icon(pathIcon[p.kind] || 'trophy')}</span>
      <div class="tn-path-text"><small>Мой путь</small><b>${esc(p.title)}</b><span>${esc(p.text)}</span></div>${timer}${cta}`;
  };

  /* Выигранные вещи: форма «куда доставить» и статус отправки */
  let claimsKey = '';
  const claimStatus = {
    contacts: ['is-gold', 'Ждём ваш адрес'], ready: ['is-green', 'Адрес получен'], sent: ['is-blue', 'Отправлен'],
    delivered: ['is-green', 'Вручён'], refused: ['is-red', 'Заявка закрыта'], expired: ['is-red', 'Срок истёк'],
  };
  const claimForm = c => {
    const moscow = c.region === 'moscow';
    const field = (name, label, value, attrs = '') => `<label class="cl-field"><span>${label}</span><input class="cl-input" name="${name}" value="${esc(value)}" ${attrs}></label>`;
    return `<form class="tn-claim-form" data-claim-form="${c.id}" ${c.status === 'ready' ? 'hidden' : ''}>
      <div class="tn-claim-grid">
        ${field('recipient', 'Получатель', c.recipient, 'autocomplete="name" maxlength="80" required')}
        ${field('phone', 'Телефон', c.phone, 'type="tel" inputmode="tel" autocomplete="tel" placeholder="+7 900 000-00-00" maxlength="24" required')}
        ${moscow ? '' : `<label class="cl-field"><span>Страна</span><select class="cl-select" name="country">${['Россия', 'Беларусь'].map(v => `<option${(c.country || 'Россия') === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        ${field('city', 'Город', c.city, 'autocomplete="address-level2" maxlength="80" required')}`}
        <label class="cl-field is-wide"><span>${moscow ? 'Адрес в Москве или станция метро' : 'Адрес или пункт выдачи (СДЭК, Почта, Boxberry)'}</span><input class="cl-input" name="address" value="${esc(c.address)}" autocomplete="street-address" maxlength="255" required></label>
        <label class="cl-field is-wide"><span>Комментарий <small>необязательно</small></span><input class="cl-input" name="comment" value="${esc(c.comment)}" maxlength="255" placeholder="${moscow ? 'Удобное время, подъезд, этаж' : 'Индекс, удобный способ связи'}"></label>
      </div>
      <div class="tn-claim-actions"><button class="cl-btn is-primary" type="submit">${c.status === 'ready' ? 'Сохранить изменения' : 'Отправить адрес'}</button>
        ${c.status === 'ready' ? '<button class="cl-btn is-ghost" type="button" data-claim-cancel>Отмена</button>' : ''}</div>
      <p class="tn-small cl-muted">Контакты видит только администратор клуба. Они удаляются через 90 дней после вручения.</p>
    </form>`;
  };
  const claimCard = c => {
    const overdue = c.status === 'contacts' && c.expires_at && new Date(c.expires_at).getTime() <= Date.now();
    const [tone, label] = overdue ? claimStatus.expired : (claimStatus[c.status] || ['', c.status_label]);
    let body = '';
    if (c.status === 'contacts' && !overdue) body = `<p class="tn-claim-lead">${c.region === 'moscow' ? 'Приз вручается в Москве. Укажите, как с вами связаться и куда привезти.' : 'Доставим по России и Беларуси. Укажите адрес или пункт выдачи.'}</p>
      ${c.expires_at ? `<p class="tn-claim-deadline">${icon('history')}<span>Укажите адрес до <b>${esc(c.expires_label)}</b> — потом приз сгорит.</span><b class="tn-claim-left" data-countdown="${esc(c.expires_at)}" data-countdown-done="срок истёк">…</b></p>` : ''}`;
    if (overdue || c.status === 'expired') body = `<p class="tn-claim-lead">Адрес не указан до ${esc(c.expires_label || 'срока')}, приз сгорел.${c.note ? '' : ' Если это ошибка — напишите в поддержку клуба.'}</p>`;
    if (c.status === 'ready') body = `<div class="tn-claim-summary"><b>${esc(c.recipient)}</b><span>${esc(c.phone)}</span><span>${esc([c.country, c.city, c.address].filter(Boolean).join(', '))}</span>${c.comment ? `<span>${esc(c.comment)}</span>` : ''}</div>
      <p class="tn-claim-lead">Мы свяжемся перед отправкой. Адрес можно изменить, пока приз не отправлен.</p>
      <button class="cl-btn is-sm" type="button" data-claim-edit>Изменить адрес</button>`;
    if (c.status === 'sent') body = `<p class="tn-claim-lead">Приз в пути${c.track ? `: <b>${esc(c.track)}</b>` : ''}.</p>`;
    if (c.status === 'delivered') body = '<p class="tn-claim-lead">Приз вручён. Поздравляем с победой!</p>';
    if (c.status === 'refused') body = '<p class="tn-claim-lead">Заявка на приз закрыта.</p>';
    const note = c.note ? `<p class="tn-claim-note">${icon('chat')}<span>${esc(c.note)}</span></p>` : '';
    return `<article class="tn-claim is-${esc(c.status)}" data-claim="${c.id}">
      <div class="tn-claim-head"><span class="tn-gift-img">${c.image ? `<img src="${esc(c.image)}" alt="">` : icon('gift')}</span>
        <span class="tn-gift-text"><small>Ваш приз · ${esc(c.place)}</small><b>${esc(c.title)}</b></span>
        <span class="cl-tag ${tone}">${esc(label)}</span></div>
      ${body}${note}${c.editable ? claimForm(c) : ''}</article>`;
  };
  const renderClaims = () => {
    const box = $('[data-t-claims]');
    const claims = state.claims || [];
    const key = JSON.stringify(claims);
    if (key === claimsKey) return;
    // Не перерисовываем, пока игрок заполняет форму
    if (box.querySelector('form:not([hidden]) input:focus, form[data-dirty]')) return;
    claimsKey = key;
    box.hidden = !claims.length;
    box.innerHTML = claims.map(claimCard).join('');
  };
  page.addEventListener('input', e => { e.target.closest('[data-claim-form]')?.setAttribute('data-dirty', '1'); });
  page.addEventListener('click', e => {
    const card = e.target.closest('[data-claim]');
    if (!card) return;
    const form = card.querySelector('[data-claim-form]');
    if (e.target.closest('[data-claim-edit]')) { form.hidden = false; e.target.closest('[data-claim-edit]').hidden = true; form.querySelector('input')?.focus(); }
    if (e.target.closest('[data-claim-cancel]')) { form.removeAttribute('data-dirty'); claimsKey = ''; renderClaims(); }
  });
  page.addEventListener('submit', async e => {
    const form = e.target.closest('[data-claim-form]');
    if (!form) return;
    e.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      const contacts = Object.fromEntries(new FormData(form).entries());
      const data = await action('prize_contacts', id, {claim_id: Number(form.dataset.claimForm), contacts});
      toast('Готово', data.message);
      form.removeAttribute('data-dirty');
      claimsKey = '';
      if (data.state) { state = data.state; renderAll(); }
    } catch (error) {
      toast('Не получилось', error.message, true);
    } finally {
      submit.disabled = false;
    }
  });

  const matchCard = m => {
    const side = (player, score, seat) => {
      const won = m.winner && player && m.winner === player.id;
      const lost = m.status === 'finished' && player && !won;
      const series = m.best_of === 3 && m.status !== 'pending' ? `<i class="tn-series">${seat === 1 ? m.wins1 : m.wins2}</i>` : '';
      const value = score === null || score === undefined ? '' : `<b class="tn-score">${score}</b>`;
      return `<div class="tn-side${won ? ' is-won' : ''}${lost ? ' is-lost' : ''}">
        <span class="tn-seed">${player?.seed ?? ''}</span>${nick(player)}${series}${value}</div>`;
    };
    let note = '';
    if (m.status === 'playing') note = `<span>${m.room_round ? `раунд ${m.room_round}` : 'идёт игра'}</span><span class="cl-tag is-live">LIVE</span>`;
    else if (m.status === 'ready') note = '<span>сбор игроков</span><span class="cl-tag is-gold">скоро</span>';
    else if (m.reason_label) note = `<span class="tn-reason">${esc(m.reason_label)}</span>`;
    const empty = !m.p1 && !m.p2 && m.status === 'finished';
    const watch = m.watch ? `<a class="tn-watch" href="${base}/game.php?room=${Number(m.watch)}">${icon('eye')}Смотреть</a>` : '';
    return `<article class="tn-match is-${m.status}${m.mine ? ' is-mine' : ''}${empty ? ' is-void' : ''}">
      ${note ? `<div class="tn-match-note">${note}</div>` : ''}${side(m.p1, m.score1, 1)}${side(m.p2, m.score2, 2)}${watch}</article>`;
  };

  const renderBracket = () => {
    const box = $('[data-t-panel="bracket"]');
    if (!state.rounds.length) {
      const cancelled = state.status === 'cancelled';
      box.innerHTML = `<div class="cl-card"><div class="cl-empty">${icon(cancelled ? 'warning' : 'trophy')}
        <b>${cancelled ? 'Турнир отменён' : 'Сетка появится в момент старта'}</b>
        <small>${cancelled ? esc(state.cancel_reason || 'Взносы возвращены.') : `Записано ${state.taken} из ${state.max_players}. Сильнейшие по рейтингу будут разведены по сетке, лучшие получат проход, если игроков не хватит до полной сетки.`}</small></div></div>`;
      return;
    }
    if (round === null || !state.rounds[round - 1]) round = state.my_round || (state.rounds.findIndex(r => r.matches.some(m => m.status !== 'finished')) + 1) || state.rounds.length;
    const switcher = `<div class="tn-round-switch cl-tabs is-compact" role="tablist">${state.rounds.map((r, i) =>
      `<button type="button" class="${i + 1 === round ? 'is-active' : ''}" data-round="${i + 1}">${esc(r.short)}</button>`).join('')}</div>`;
    const columns = state.rounds.map((r, i) => `<div class="tn-round${i + 1 === round ? ' is-current' : ''}" style="--n:${r.matches.length}">
        <h3>${esc(r.name)}</h3><div class="tn-round-matches">${r.matches.map(matchCard).join('')}</div></div>`).join('');
    const champ = state.champion ? `<div class="tn-round tn-round-champ"><h3>Чемпион</h3><div class="tn-round-matches"><div class="tn-champ">${icon('crown')}${nick(state.champion)}</div></div></div>` : '';
    box.innerHTML = `${switcher}<div class="tn-bracket" style="--rounds:${state.rounds.length + (champ ? 1 : 0)}">${columns}${champ}</div>`;
    box.querySelectorAll('[data-round]').forEach(b => b.addEventListener('click', () => { round = Number(b.dataset.round); renderBracket(); }));
    paintNicks(box);
  };

  const renderPlayers = () => {
    const box = $('[data-t-panel="players"]');
    const list = state.participants.filter(p => !['withdrawn'].includes(p.status));
    if (!list.length) { box.innerHTML = `<div class="cl-card"><div class="cl-empty">${icon('users')}<b>Пока никто не записался</b><small>Будьте первым.</small></div></div>`; return; }
    box.innerHTML = `<div class="cl-card tn-players">${list.map(p => `<div class="tn-player${p.me ? ' is-me' : ''}">
        <span class="tn-seed">${p.seed ?? ''}</span>
        <a href="${base}/profile.php?id=${p.id}">${nick(p)}</a>
        <span class="tn-player-rating">${fmt(p.rating)}</span>
        <span class="tn-player-status is-${esc(p.status)}">${esc(p.place || entryLabel[p.status] || p.status)}</span>
        <span class="tn-player-prize">${p.prize > 0 ? '+' + fmt(p.prize) : ''}${p.prize_packs > 0 ? `<em class="tn-chip is-packs" title="Паки карт">+${p.prize_packs} ${icon('cards')}</em>` : ''}${p.prize_item ? `<em class="tn-chip is-item" title="${esc(p.prize_item)}">${icon('gift')}</em>` : ''}</span></div>`).join('')}</div>`;
    paintNicks(box);
  };

  const renderPrizes = () => {
    const box = $('[data-t-panel="prizes"]');
    const rows = state.prizes.map((p, i) => `<div class="tn-prize${i === 0 ? ' is-first' : ''}"><b>${esc(p.place)}</b><span>${p.pct !== null && p.pct !== undefined ? p.pct + '%' : ''}</span><strong>${icon('coins')}${fmt(p.amount)}${p.place.startsWith('3') || p.place.startsWith('5') || p.place.startsWith('9') ? ' <small>каждому</small>' : ''}</strong></div>`).join('');
    const special = state.special || [];
    const gifts = special.length ? `<div class="tn-gifts">${special.map(r => `<div class="tn-gift is-row is-${esc(r.kind)}">
        <span class="tn-gift-img">${r.image ? `<img src="${esc(r.image)}" alt="" loading="lazy">` : icon(r.kind === 'packs' ? 'cards' : 'gift')}</span>
        <span class="tn-gift-text"><small>${esc(r.place)}${r.each ? ', каждому' : ''}</small><b>${esc(r.title)}</b>
        ${r.kind === 'packs' ? '<span class="tn-gift-region">придут в коллекцию сразу</span>' : (state.region_phrase ? `<span class="tn-gift-region">${PIN}${esc(state.region_phrase)}</span>` : '')}
        <span class="tn-gift-valid">${icon('history')}${esc(r.validity)}</span></span></div>`).join('')}</div>` : '';
    if (state.pool <= 0 && special.length) {
      box.innerHTML = `<div class="cl-card cl-card-pad tn-prizes"><div class="tn-prize-sum"><span>Особые призы</span></div>${gifts}
        ${state.reward_dice > 0 ? `<div class="tn-prize"><b>Чемпиону</b><span></span><strong>+${state.reward_dice} костей</strong></div>` : ''}
        <p class="cl-muted tn-small">${special.some(r => r.kind === 'item') ? 'Победитель укажет адрес на этой странице — приз отправит администратор клуба.' : 'Паки начисляются сразу, как только место определено.'}</p></div>`;
      return;
    }
    box.innerHTML = `<div class="cl-card cl-card-pad tn-prizes">
      ${gifts}
      <div class="tn-prize-sum"><span>Фонд</span><b>${icon('coins')}${fmt(state.pool)}</b></div>
      <p class="cl-muted">Гарантия клуба ${fmt(state.guarantee)} + взносы участников${state.rake > 0 ? ` минус комиссия ${state.rake}%` : ''}. ${['running', 'finished'].includes(state.status) ? 'Распределение зафиксировано на старте.' : 'Фонд и доли пересчитываются с каждым участником; точные суммы фиксируются на старте.'}</p>
      ${rows}${state.reward_dice > 0 ? `<div class="tn-prize"><b>Чемпиону</b><span></span><strong>+${state.reward_dice} костей</strong></div>` : ''}
      <p class="cl-muted tn-small">Приз начисляется сразу, как только место определено. Остаток от округления — чемпиону.</p></div>`;
  };

  const renderRules = () => {
    const box = $('[data-t-panel="rules"]');
    const items = [
      ['Формат', state.format === 'sitgo' ? `Быстрый турнир на ${state.max_players}: старт через минуту после того, как заняты все места.` : `Кубок по расписанию, от ${state.min_players} до ${state.max_players} игроков. Отметка «Я на месте» открывается за ${state.checkin_minutes} мин до старта — без неё в сетку не попасть, взнос вернётся.`],
      ['Сетка', 'На выбывание. Посев по рейтингу: сильнейшие встречаются как можно позже. Если игроков меньше полной сетки, лучшие по посеву проходят без игры.'],
      ['Матч', `1 на 1 за закрытым столом, ${state.match_rounds} раундов, ${state.turn_seconds} с на ход. Кто ходит первым — жребий.${state.final_best_of === 3 ? ' Финал до 2 побед.' : ''}`],
      ['Сбор', `Когда матч готов, у обоих ${state.ready_minutes} мин, чтобы сесть за стол. Оба на месте — старт через 10 с. Не пришёл — поражение и −10 рейтинга. Не пришли оба — выбывают оба.`],
      ['Ничья', 'Перебой: дополнительный ход на сумму костей. До 3 перебоев, затем решает покерная часть, затем посев.'],
      ['Тех. поражение', '3 автоматических хода подряд или кнопка «Сдаться».'],
      ['Деньги', state.entry_fee > 0 ? 'Взнос списывается при записи и возвращается, если вы отменили запись, не отметились или турнир отменён.' : 'Вход бесплатный.'],
      ...((state.special || []).some(r => r.kind === 'item') ? [['Приз-вещь', `${state.region === 'moscow' ? 'Вручается в Москве: курьером или при встрече.' : 'Доставка по России и Беларуси: по адресу или в пункт выдачи.'} Победитель указывает контакты на этой странице. Их видит только администратор клуба, через 90 дней после вручения они удаляются.`]] : []),
      ...((state.special || []).some(r => r.kind === 'packs') ? [['Паки карт', 'Призовые паки приходят в коллекцию сразу и не мешают недельному паку.']] : []),
      ...((state.special || []).length ? [['Срок призов', `${(state.special || []).map(r => `${r.place}: ${r.title} — ${r.validity}`).join('; ')}. Не успели — приз сгорает. Призы со сроками видны в инвентаре и в RefSale во вкладке «Бонусы».`]] : []),
      ['Кому приз', `Приз и рейтинг за место получает тот, кто сделал в турнире хотя бы один ход сам. Доля неявившихся уходит чемпиону.${state.format === 'sitgo' ? ' Быстрые турниры с призами клуба ограничены по числу в день.' : ''}`],
      ['Столы', 'Пока вы в турнире, за обычные столы садиться нельзя — иначе можно пропустить свой матч.'],
    ];
    box.innerHTML = `<div class="cl-card tn-rules">${items.map(([k, v]) => `<div><b>${esc(k)}</b><p>${esc(v)}</p></div>`).join('')}</div>`;
  };

  const renderAll = () => {
    renderHead();
    renderPath();
    renderClaims();
    renderBracket();
    renderPlayers();
    renderPrizes();
    renderRules();
    tickCountdowns();
    paintNicks(page);
    if (!celebrated && state.me?.status === 'champion' && window.PokerCards?.celebrate) {
      const key = 'tn-champ-' + id;
      celebrated = true;
      if (!localStorage.getItem(key)) {
        localStorage.setItem(key, '1');
        const gifts = [];
        if (state.me.prize > 0) gifts.push(`${fmt(state.me.prize)} монет`);
        if (state.reward_dice > 0) gifts.push(`${state.reward_dice} костей`);
        if (state.me.prize_packs > 0) gifts.push(`${state.me.prize_packs} пак. карт`);
        if (state.me.prize_item) gifts.push(`«${state.me.prize_item}»`);
        window.PokerCards.celebrate('Вы чемпион!', `«${state.title}»${gifts.length ? ' · приз: ' + gifts.join(', ') : ''}.`);
      }
    }
  };

  page.querySelectorAll('[data-t-tab]').forEach(button => button.addEventListener('click', () => {
    tab = button.dataset.tTab;
    page.querySelectorAll('[data-t-tab]').forEach(b => { b.classList.toggle('is-active', b === button); b.setAttribute('aria-selected', b === button ? 'true' : 'false'); });
    page.querySelectorAll('[data-t-panel]').forEach(panel => { panel.hidden = panel.dataset.tPanel !== tab; });
  }));

  const load = async () => {
    const response = await fetch(`${base}/api/tournament_state.php?id=${id}`, {headers: {'Accept': 'application/json'}, cache: 'no-store'});
    const data = await response.json();
    if (data.ok) { state = data.state; renderAll(); }
  };
  onChanged = data => { if (data?.state) { state = data.state; renderAll(); } else return load(); };

  renderAll();
  const done = ['finished', 'cancelled'].includes(state.status);
  if (!done) {
    if (window.PokerWarsScheduler) window.PokerWarsScheduler(load, 5000, 30000);
    else setInterval(load, 5000);
  }
})();
