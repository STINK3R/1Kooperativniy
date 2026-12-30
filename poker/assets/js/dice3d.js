/*
 * Объёмные кости на столе, в магазине, инвентаре и профиле.
 * Показываем заранее нарисованные картинки (assets/dice): они одинаковы на любом устройстве
 * и не зависят от видеокарты. Кость на CSS лежит под ними и скрывается, только когда картинка
 * уже загружена, — поэтому кость видна всегда. Скину со своими цветами из админки набор рисует
 * dice-render.js; не вышло — остаётся кость на CSS.
 */
window.Dice3D = (() => {
  'use strict';
  const ATLAS = {
    /* скины:начало */
    'classic|f3e9d4|17130e|c8a566|ddba68': 'classic-ivory',
    'emerald|0e4a38|f8d98a|c59a45|39e2a5': 'emerald-club',
    'gold|d7a33e|2b1805|ffe39a|f7c657': 'imperial-gold',
    'obsidian|101216|e9edf5|5d6573|a7b9d8': 'black-obsidian',
    'ruby|7e1128|fff0cf|d55a6c|ff4b6e': 'royal-ruby',
    'amethyst|401b63|f7e6ff|a970d0|b77bff': 'amethyst-night',
    'sapphire|123d72|eef9ff|5fa4e8|46c8ff': 'sapphire-storm',
    'frost|ddf8ff|16405a|8ad7eb|a8f5ff': 'frost-crown',
    'magma|2a1510|ffe7a3|a33e1c|ff6b2c': 'magma-core',
    'galaxy|21123e|f4efff|6951a8|b36cff': 'galaxy-void',
    /* скины:конец */
  };
  // Отпечаток картинок (scripts/build-poker-dice.js): адрес меняется, только когда сменились
  // сами картинки. По номеру версии игры их пришлось бы качать заново после каждого обновления
  const PICS = '6af6a427ff';
  const STEPS = [0, 1.2, 3, 5.5, 9, 13.5, 19, 25.5, 33, 41, 50, 60, 70, 80]; // как в dice-render.js
  const ROWS = 12;
  // Какая грань видна за четверть оборота до этой: качение вокруг осей X и Y
  const BEFORE = {x: {1: 4, 2: 4, 3: 1, 4: 6, 5: 4, 6: 4}, y: {1: 5, 2: 1, 3: 5, 4: 5, 5: 6, 6: 2}};
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const here = document.currentScript?.src || '';
  const url = file => new URL(file, here || location.href).href + '?v=' + PICS;

  const items = new Map();
  const sets = new Map(); // ключ скина → {rest, roll}: Promise<адрес картинки | null>

  const hex = (css, name, fallback) => (/^#?([0-9a-f]{6})$/i.exec(css.getPropertyValue(name).trim()) || [0, fallback])[1].toLowerCase();
  function skinOf(el) {
    const css = getComputedStyle(el), host = el.closest('[class*="material-"]');
    const skin = {
      material: host ? (/material-([a-z0-9_-]+)/i.exec(host.className) || [])[1] : 'classic',
      face: hex(css, '--die-face', 'f3e9d4'), pip: hex(css, '--die-pip', '17130e'), edge: hex(css, '--die-edge', 'c8a566'), glow: hex(css, '--die-glow', 'ddba68'),
    };
    skin.key = [skin.material, skin.face, skin.pip, skin.edge, skin.glow].join('|');
    return skin;
  }

  /** Картинка готова, только когда браузер её раскодировал. Сеть моргнула — пробуем ещё раз. */
  const load = async (src, tries = 2) => {
    for (let i = 0; i < tries; i++) {
      const img = new Image();
      img.src = src;
      try { await img.decode(); keep.push(img); return src; } catch (_) { await new Promise(r => setTimeout(r, 1200)); }
    }
    return null;
  };
  const keep = []; // держим раскодированными: первый бросок без задержки

  let renderer = null;
  /** Набор для скина, которого нет среди готовых. */
  const custom = async skin => {
    renderer ||= new Promise(resolve => {
      const s = document.createElement('script');
      s.src = url('dice-render.js'); s.onload = () => resolve(window.DiceRender || null); s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
    const made = (await renderer)?.atlas(skin);
    if (!made) return {rest: null, roll: null};
    const save = canvas => new Promise(r => canvas.toBlob(b => r(b ? URL.createObjectURL(b) : null)));
    const [rest, roll] = await Promise.all([save(made.rest), save(made.roll)]);
    return {rest: rest && await load(rest, 1), roll: roll && await load(roll, 1)};
  };
  /** Скачать кости заранее: свои — ещё в лобби, соперника — до его первого броска. */
  function warm(skin) {
    if (!skin) return;
    const c = (v, d) => (/^#?([0-9a-f]{6})$/i.exec(v || '') || [0, d])[1].toLowerCase();
    const key = [String(skin.material || 'classic'), c(skin.face, 'f3e9d4'), c(skin.pip, '17130e'), c(skin.edge, 'c8a566'), c(skin.glow, 'ddba68')].join('|');
    if (!ATLAS[key]) return; // набор со своими цветами рисует само устройство: только когда он нужен
    const set = setOf({key});
    set.rest().then(set.roll);
  }
  function setOf(skin) {
    if (!sets.has(skin.key)) {
      const slug = ATLAS[skin.key];
      let made = null;
      const once = (name) => { let p = null; return () => (p ||= slug ? load(url(`../dice/${slug}-${name}.webp`)) : (made ||= custom(skin).catch(() => ({}))).then(m => m[name] || null)); };
      sets.set(skin.key, {rest: once('rest'), roll: once('roll')});
    }
    return sets.get(skin.key);
  }

  const cell = (el, col, row, cols, rows) => {
    const at = `${(col / (cols - 1) * 100).toFixed(4)}% ${(row / (rows - 1) * 100).toFixed(4)}%`;
    if (el.fxAt !== at) { el.fxAt = at; el.style.backgroundPosition = at; }
  };
  const showFace = (item, value) => cell(item.rest, value % 4, value >> 2, 4, 2);
  const valueOf = item => clamp(Number(item.host.dataset.value) || 0, 0, 6);

  function settle(item) {
    if (item.busy) return;
    showFace(item, valueOf(item));
    item.rest.style.opacity = '';
    item.roll.style.opacity = '0';
  }

  // Кости, которые прямо сейчас одеваются: их ждёт загрузчик
  const dressing = new Set();
  const dress = (item, withRoll) => {
    const job = dressItem(item, withRoll).catch(() => {}).finally(() => dressing.delete(job));
    dressing.add(job);
  };
  async function dressItem(item, withRoll) {
    const skin = skinOf(item.host);
    if (item.key === skin.key) { settle(item); return; }
    item.key = skin.key;
    item.ready = false;
    const set = setOf(skin);
    const rest = await set.rest();
    if (item.key !== skin.key) return;            // пока грузилось, скин сменился
    const put = () => {
      if (item.key !== skin.key) return;
      item.host.classList.toggle('has-3d', Boolean(rest));
      if (!rest) return;
      item.rest.style.backgroundImage = `url("${rest}")`;
      item.shown = skin.key;
      settle(item);
    };
    if (item.busy) item.later = put; else put();
    if (!rest || !withRoll) return;
    const roll = await set.roll();
    if (!roll || item.key !== skin.key) return;
    item.roll.style.backgroundImage = `url("${roll}")`;
    item.ready = true;
  }

  function attach(host) {
    if (items.has(host)) return items.get(host);
    const make = name => { const el = document.createElement('span'); el.className = name; el.setAttribute('aria-hidden', 'true'); return el; };
    const el = make('gt-die-3d'), ground = make('gt-die-ground'), rest = make('gt-die-rest'), roll = make('gt-die-roll');
    el.append(roll, rest);
    host.prepend(ground, el);
    const item = {host, el, ground, rest, roll, key: '', shown: '', ready: false, flip: false, busy: false, later: null};
    items.set(host, item);
    return item;
  }

  function mount(tray, selector) {
    const list = [...(tray?.querySelectorAll(selector) || [])].map(attach);
    if (!list.length) return;
    const watch = new MutationObserver(records => records.forEach(r => { const item = items.get(r.target); if (item) settle(item); }));
    list.forEach(item => { watch.observe(item.host, {attributes: true, attributeFilter: ['data-value']}); dress(item, true); });
    new MutationObserver(() => list.forEach(item => dress(item, true))).observe(tray, {attributes: true, attributeFilter: ['style', 'class']});
  }

  /** Превью скинов: те же кости, что на столе. Картинки грузятся, когда до них долистали. */
  function preview(root) {
    const list = [];
    root.querySelectorAll('.dice-skin-preview').forEach(box => [...box.children].slice(0, 3).forEach((el, i) => {
      if (items.has(el)) return;
      el.dataset.value = String([5, 6, 3][i]);
      list.push(attach(el));
    }));
    const later = window.IntersectionObserver ? new IntersectionObserver(entries => entries.forEach(e => {
      if (!e.isIntersecting) return;
      later.unobserve(e.target);
      dress(items.get(e.target), false);
    }), {rootMargin: '200px'}) : null;
    list.forEach(item => (later ? later.observe(item.host) : dress(item, false)));
  }

  /** Кость катится: грань value видна через angle градусов (0…90). sharp — насколько проступает чёткая картинка. */
  function pose(item, axis, value, angle, sharp = 0) {
    if (item.flip) {
      // Набор для качения ещё качается: переворачиваем картинки лежащей кости, грань за гранью
      const near = angle < 45, a = angle * Math.PI / 180;
      showFace(item, near ? value : BEFORE[axis][value]);
      item.rest.style.transform = `scale${axis === 'y' ? 'X' : 'Y'}(${(near ? Math.cos(a) : Math.sin(a)).toFixed(3)})`;
      return;
    }
    let col = 0;
    while (col < STEPS.length - 1 && angle > (STEPS[col] + STEPS[col + 1]) / 2) col++;
    cell(item.roll, col, (axis === 'y' ? 6 : 0) + value - 1, STEPS.length, ROWS);
    item.rest.style.opacity = sharp.toFixed(3);
    item.roll.style.opacity = '1';
  }
  const start = item => { item.busy = true; item.flip = !item.ready; };
  const stop = item => {
    item.busy = false;
    item.rest.style.transform = '';
    const later = item.later;
    item.later = null;
    if (later) later(); else settle(item);
  };

  const init = () => { document.querySelectorAll('.gt-dice').forEach(tray => mount(tray, '.gt-die')); preview(document); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return {
    mount, preview, warm, pose, start, stop, showFace, BEFORE,
    /** Все кости, видимые сейчас, нарисованы. */
    ready: async () => {
      await new Promise(r => setTimeout(r, 60)); // наблюдатель за прокруткой успевает назвать видимые
      while (dressing.size) await Promise.all([...dressing]);
    },
    /** Кость, готовая катиться картинками, или null — тогда бросок рисует CSS-кубик. */
    of: host => { const item = items.get(host); return item && host.classList.contains('has-3d') && item.shown === item.key && item.key === skinOf(host).key ? item : null; },
  };
})();
window.PokerLoader?.hold('dice', window.Dice3D?.ready());
