/**
 * Загрузчик страниц и заставка при входе.
 *
 * Маленький (одна кость, за стол — пять) закрывает страницу, которую браузер ещё не
 * открывал, и ждёт то, без чего она выглядит недоделанной: стили, шрифты, картинки
 * первого экрана, за столом — кости и первое состояние партии. Нажали на ссылку,
 * а ответа нет — он уже на старой странице и продолжает катиться на новой с того
 * же места. Знакомая страница открывается сразу, загрузчик молчит.
 *
 * Большая заставка — при первом входе (не чаще раза в полчаса): кости ложатся
 * по мере загрузки, каждая сдаёт карту. Начинается в enter.php, заканчивается в лобби.
 *
 * PokerLoader.hold(имя, promise) — не открывать страницу раньше;
 * PokerLoader.done — страница открыта; PokerLoader.leave(url) — уходим отсюда.
 */
window.PokerLoader = (() => {
  'use strict';
  const root = document.getElementById('pwLoader');
  if (!root) return {hold() {}, done: Promise.resolve(), leave() {}, stop() {}, fail() {}, covering: () => false};
  const base = root.dataset.base || '', kind = root.dataset.kind;
  const LEAVE = 220, SHOWN = 640, AGAIN = 30 * 60e3, ART = base + '/assets/fx/loader-die.webp';
  const store = (area, key, value) => {
    try {
      const s = window[area];
      if (value === undefined) return JSON.parse(s.getItem(key) || 'null');
      if (value === null) s.removeItem(key); else s.setItem(key, JSON.stringify(value));
    } catch (_) {}
    return null;
  };
  const calm = (() => { try { return localStorage.getItem('pokerwars_motion') === 'calm'; } catch (_) { return false; } })();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const within = (promise, ms) => Promise.race([Promise.resolve(promise).catch(() => {}), sleep(ms)]);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

  const LABELS = {
    game: 'Расставляем кости', shop: 'Открываем витрину', collection: 'Раскладываем карты', tournaments: 'Готовим турниры',
    tournament: 'Рисуем сетку', rating: 'Считаем места', leagues: 'Поднимаемся по лигам', seasons: 'Листаем сезоны',
    missions: 'Собираем задания', inventory: 'Открываем инвентарь', friends: 'Ищем друзей', profile: 'Открываем профиль',
    watch: 'Занимаем места у стола', lobby: 'Готовим столы', room_invite: 'Идём к столу',
  };
  const TIPS = [
    'Карты в колоде повышают шанс своих комбинаций.',
    'Карты одной комбинации из коллекции усиливают друг друга.',
    'Тренируйтесь с ИИ: карты в таких партиях не теряются.',
    'За ход у вас до трёх бросков. Удачные кости можно придержать.',
    'Соперник видит, сколько у вас карт в колоде, но не какие.',
    'Каждый день новые задания с монетами.',
  ];
  const pageOf = url => { try { return (new URL(url, location.href).pathname.match(/([a-z_]+)\.php$/) || [0, 'lobby'])[1]; } catch (_) { return ''; } };
  const labelOf = url => LABELS[pageOf(url)] || 'Загружаем';
  const lookOf = url => pageOf(url) === 'game' ? 'table' : 'page';

  /* ── Что рисуем ── */
  let look = '', t0 = 0, landed = 0;
  const TURN = {page: 900, table: 900, splash: 920}, STEP = {page: 0, table: 130, splash: 290};
  const dice = n => `<div class="ld-dice">${Array.from({length: n}, (_, i) => {
    // Отрицательная задержка: на новой странице кость продолжает с того же места
    const turn = TURN[look], phase = ((Date.now() - t0 - i * STEP[look]) % turn + turn) % turn;
    const down = look === 'splash' && i < landed ? ' is-down is-still' : '';
    return `<span class="ld-die${down}" style="--at:-${phase.toFixed(0)}ms"><i class="ld-floor"></i><i class="ld-wave"></i><span class="ld-hop"><span class="ld-cut"><span class="ld-row"><i class="ld-film"></i></span></span></span></span>`;
  }).join('')}</div>`;
  const draw = (nextLook, label) => {
    look = nextLook;
    root.dataset.look = look;
    root.classList.toggle('is-calm', calm);
    root.classList.toggle('has-art', artReady);
    root.classList.remove('is-finale');
    if (look !== 'splash') { root.innerHTML = `<div class="ld-in">${dice(look === 'table' ? 5 : 1)}<p class="ld-label">${esc(label)}</p></div>`; return; }
    let n = 0;
    const title = root.dataset.title.split(/(\s+)/).map(word => [...word].map(ch => `<span style="--n:${n++}">${esc(ch)}</span>`).join('')).join('');
    root.innerHTML = `<div class="ld-in"><div class="ld-stage"><i class="ld-light"></i><i class="ld-rays"></i>
      <div class="ld-fan">${[0, 1, 2, 3, 4].map(i => `<i class="ld-card${i < landed ? ' is-in is-still' : ''}" style="--i:${i}"></i>`).join('')}</div>${dice(5)}</div>
      <p class="ld-title" aria-label="${esc(root.dataset.title)}">${title}</p><p class="ld-tip">${esc(TIPS[Math.floor(t0 / 1000) % TIPS.length])}</p></div>`;
  };
  const cover = on => document.documentElement.classList.toggle('ld-cover', on);
  const show = now => { cover(true); root.hidden = false; root.classList.toggle('is-now', Boolean(now)); void root.offsetWidth; root.classList.add('is-on'); shownAt ||= performance.now(); };
  const clear = () => { root.getAnimations?.().forEach(a => a.cancel()); root.hidden = true; root.className = 'ld'; root.innerHTML = ''; shownAt = 0; cover(false); };
  let fading = null;
  const fade = async ms => {
    if (root.hidden) return;
    if (root.animate) { fading = root.animate([{opacity: 1}, {opacity: 0}], {duration: ms, easing: 'ease-in-out', fill: 'forwards'}); await within(fading.finished, ms + 200); }
    fading = null;
    clear();
  };

  /* ── Готова ли страница ── */
  let holds = [], opened = false, open;
  const done = new Promise(r => { open = () => { opened = true; r(); }; });
  const hold = (name, promise) => { if (!opened) holds.push(promise); };
  const parsed = new Promise(r => { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', r, {once: true}); else r(); });
  /** Картинки, которые игрок увидит сразу, без прокрутки. */
  const waiting = () => [...document.images].filter(img => {
    if (img.complete || root.contains(img)) return false;
    const r = img.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  });
  const pictures = () => Promise.all(waiting().map(img => new Promise(r => { img.addEventListener('load', r, {once: true}); img.addEventListener('error', r, {once: true}); })));
  let progress = 2; // сколько костей заставки уже можно класть
  const ready = (async () => {
    if (kind === 'enter') { await new Promise(() => {}); }
    await parsed;
    progress = 4;
    await within(document.fonts?.ready, 1500);
    while (holds.length) { const all = holds; holds = []; await Promise.all(all.map(p => within(p, 5000))); }
    await within(pictures(), 2500);
    progress = 5;
  })();

  /* ── Появление ── */
  let shownAt = 0, leaving = false, skip = false, failed = false;
  // Кости ещё качаются — загрузчик уже на экране: подпись и круги на столе; кости проявятся следом
  let artReady = false;
  const art = (() => { const img = new Image(); img.src = ART; return img.decode ? img.decode().catch(() => {}) : new Promise(r => { img.onload = img.onerror = r; }); })();
  art.then(() => { artReady = true; root.classList.add('has-art'); });
  const passed = store('sessionStorage', 'pw_loader');
  store('sessionStorage', 'pw_loader', null);
  const carried = passed && Date.now() - passed.at < 15000 ? passed : null;
  const lastVisit = Number(store('localStorage', 'pw_visit') || 0);
  store('localStorage', 'pw_visit', Date.now());
  const splash = kind === 'enter' || (kind === 'club' && (carried ? carried.look === 'splash' : Date.now() - lastVisit > AGAIN));

  const land = (i, dieEl) => {
    landed = i + 1;
    dieEl.classList.add('is-down');
    root.querySelectorAll('.ld-card')[i]?.classList.add('is-in');
    store('sessionStorage', 'pw_loader', {look: 'splash', at: Date.now(), t0, landed});
  };
  async function playSplash() {
    landed = Math.min(4, Number(carried?.landed) || 0);
    t0 = Number(carried?.t0) || Date.now();
    draw('splash');
    show(Boolean(carried));
    if (!carried) store('sessionStorage', 'pw_loader', {look: 'splash', at: Date.now(), t0, landed: 0});
    const age = () => Date.now() - t0, turn = TURN.splash, cap = t0 + 9000;
    const tip = root.querySelector('.ld-tip');
    if (age() > 900) tip?.classList.add('is-in'); else setTimeout(() => tip?.classList.add('is-in'), 700);
    const all = [...root.querySelectorAll('.ld-die')];
    while (landed < 5 && Date.now() < cap && !(skip && progress === 5)) {
      const i = landed;
      // Кость ложится ровно в конце оборота: сверху шестёрка, под ней стол
      const due = Math.max(turn + i * STEP.splash, age());
      const at = i * STEP.splash + Math.ceil((due - i * STEP.splash - 30) / turn) * turn;
      await sleep(Math.max(0, at - age()));
      const late = age() - at;
      if (landed < progress && artReady && (calm || late < 70)) land(i, all[i]);
      else await sleep(80); // ещё не загрузились: прыгает дальше
    }
    await within(ready, Math.max(0, cap - Date.now()));
    if (landed === 5 && !skip) {
      await sleep(240);
      root.classList.add('is-finale');
      const until = Date.now() + 1500;
      while (Date.now() < until && !skip) await sleep(60);
    }
    store('sessionStorage', 'pw_loader', null);
    if (progress === 5) remember();
    open();
    await fade(skip ? 240 : 460);
  }
  const known = root.dataset.known !== undefined;
  /** Страницы, которые этот браузер в этой версии игры уже загружал целиком. */
  const version = root.dataset.version || '';
  const seenPages = () => {
    try {
      const [was, list = ''] = ((document.cookie.match(/(?:^|; )pw_pages=([^;]*)/) || [])[1] || '').split(':');
      return was === version ? list.split('.').filter(Boolean) : [];
    } catch (_) { return []; }
  };
  const remember = () => {
    const key = root.dataset.key, pages = seenPages();
    if (kind !== 'club' || !key || !version || pages.includes(key)) return;
    try { document.cookie = `pw_pages=${version}:${[...pages, key].slice(-40).join('.')}; path=${base || '/'}; max-age=2592000; SameSite=Lax`; } catch (_) {}
  };
  async function playPage() {
    const mine = kind === 'table' ? 'table' : 'page';
    if (known && !carried) {
      // Всё в кеше: загрузчик понадобится, только если картинки первого экрана новые или сеть подвела
      await within(parsed, 1200);
      if (document.readyState === 'loading' || waiting().length) { t0 = Date.now(); draw(mine, labelOf(location.href)); show(false); }
    } else {
      t0 = Number(carried?.t0) || Date.now();
      draw(mine, labelOf(location.href));
      show(carried && Date.now() - t0 > 450); // на прошлой странице едва успел появиться — проявляется и здесь
    }
    const whole = await Promise.race([ready.then(() => true), sleep(kind === 'table' ? 7000 : 6000)]);
    // Показался — не мелькает: успеваем увидеть хотя бы один прыжок
    if (shownAt) await sleep(Math.max(0, SHOWN - (carried ? Date.now() - t0 : performance.now() - shownAt)));
    if (whole) remember();
    open();
    if (shownAt) await fade(320); else clear();
  }
  root.addEventListener('click', () => { if (look === 'splash') skip = true; else if (leaving && performance.now() - shownAt > 3000) stop(); });
  if (splash) playSplash(); else playPage();

  /* ── Уходим со страницы ── */
  let timer = 0, giveUp = 0, quiet = 0;
  function stop() {
    clearTimeout(timer); clearTimeout(giveUp);
    timer = 0;
    if (leaving) { leaving = false; store('sessionStorage', 'pw_loader', null); clear(); }
  }
  function leave(url) {
    if (timer || leaving || performance.now() < quiet) return;
    // Там загрузчик будет в любом случае (стол или новая страница): начинаем сразу, а не после пустого кадра
    let soon = false;
    if (url) {
      const to = new URL(url, location.href);
      if (!to.pathname.startsWith(base + '/') || to.pathname.startsWith(base + '/admin')) return; // уходим из игры
      const tab = to.searchParams.get('tab');
      soon = lookOf(url) === 'table' || !seenPages().includes((pageOf(url) + (tab ? '-' + tab : '')).replace(/[^a-z_-]/g, ''));
    }
    timer = setTimeout(async () => {
      timer = 0;
      if (!opened || fading) return;
      leaving = true;
      t0 = Date.now();
      draw(lookOf(url || ''), url ? labelOf(url) : 'Загружаем');
      show(false);
      root.animate?.([{opacity: 0}, {opacity: 1}], {duration: 220, easing: 'ease-out'});
      store('sessionStorage', 'pw_loader', {look, at: t0, t0});
      giveUp = setTimeout(stop, 12000);
    }, soon ? 30 : LEAVE);
  }
  window.addEventListener('click', event => {
    const a = event.target.closest?.('a[href]');
    if (!a) return;
    const url = new URL(a.href, location.href), other = a.target && a.target !== '_self';
    if (a.hasAttribute('download') || !/^https?:$/.test(url.protocol)) { quiet = performance.now() + 1500; return; }
    if (event.defaultPrevented || other || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (url.origin !== location.origin || (url.hash && url.pathname === location.pathname && url.search === location.search)) return;
    leave(url.href);
  });
  window.addEventListener('submit', event => { if (!event.defaultPrevented && !event.target.target) leave(event.target.action); });
  // Переходы из скриптов (location.href = …, reload); на iPhone этого события нет — там зовут leave() сами
  window.addEventListener('beforeunload', () => leave(''));
  window.addEventListener('pageshow', event => { if (event.persisted) stop(); });
  // Загрузчик уже на экране и продолжится на новой странице: два его снимка друг на друге не нужны
  const change = skip => event => {
    const move = event.viewTransition;
    if (!move) return;
    move.ready.catch(() => {}); move.finished.catch(() => {}); // смену страниц прервали — это не ошибка
    if (skip()) move.skipTransition();
  };
  window.addEventListener('pageswap', change(() => leaving));
  window.addEventListener('pagereveal', change(() => carried));

  /** Дальше не загрузится (вход не удался): убрать загрузчик и показать, что под ним. */
  const fail = () => { store('sessionStorage', 'pw_loader', null); failed = skip = true; progress = 5; open(); clear(); };
  return {hold, done, leave, stop, fail, /** Экран ещё закрыт: сцене поверх страницы не нужно своё появление. */ covering: () => !root.hidden};
})();
