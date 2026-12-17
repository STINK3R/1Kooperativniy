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

  const action = async (name, id) => {
    const response = await fetch(base + '/api/tournament_action.php', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-Token': csrf()},
      body: JSON.stringify({action: name, tournament_id: id, csrf: csrf()}),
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

  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-t-action]');
    if (!button || button.disabled) return;
    const question = button.dataset.tConfirm;
    if (question && !window.confirm(question)) return;
    button.disabled = true;
    try {
      const data = await action(button.dataset.tAction, Number(button.dataset.tId));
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
    $('[data-t-pool]').innerHTML = `${icon('coins')}${fmt(state.pool)}${state.reward_dice > 0 ? `<em>+${state.reward_dice} костей</em>` : ''}`;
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
    if (state.actions.includes('register')) buttons.push(`<button class="cl-btn is-primary" type="button" data-t-action="register" data-t-id="${id}">${state.format === 'sitgo' ? 'Войти' : 'Участвовать'}${fee}</button>`);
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
    return `<article class="tn-match is-${m.status}${m.mine ? ' is-mine' : ''}${empty ? ' is-void' : ''}">
      ${note ? `<div class="tn-match-note">${note}</div>` : ''}${side(m.p1, m.score1, 1)}${side(m.p2, m.score2, 2)}</article>`;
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
        <span class="tn-player-prize">${p.prize > 0 ? '+' + fmt(p.prize) : ''}</span></div>`).join('')}</div>`;
    paintNicks(box);
  };

  const renderPrizes = () => {
    const box = $('[data-t-panel="prizes"]');
    const rows = state.prizes.map(p => `<div class="tn-prize"><b>${esc(p.place)}</b><span>${p.pct !== null && p.pct !== undefined ? p.pct + '%' : ''}</span><strong>${icon('coins')}${fmt(p.amount)}${p.place.startsWith('3') || p.place.startsWith('5') || p.place.startsWith('9') ? ' <small>каждому</small>' : ''}</strong></div>`).join('');
    box.innerHTML = `<div class="cl-card cl-card-pad tn-prizes">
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
      ['Деньги', 'Взнос списывается при записи и возвращается, если вы отменили запись, не отметились или турнир отменён.'],
      ['Столы', 'Пока вы в турнире, за обычные столы садиться нельзя — иначе можно пропустить свой матч.'],
    ];
    box.innerHTML = `<div class="cl-card tn-rules">${items.map(([k, v]) => `<div><b>${esc(k)}</b><p>${esc(v)}</p></div>`).join('')}</div>`;
  };

  const renderAll = () => {
    renderHead();
    renderPath();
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
        window.PokerCards.celebrate('Вы чемпион!', `«${state.title}» · приз ${fmt(state.me.prize)} монет${state.reward_dice > 0 ? ` и ${state.reward_dice} костей` : ''}.`);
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
