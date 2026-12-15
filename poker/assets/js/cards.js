/* Карточки героев: отрисовка карты, выбор карты для ставки, открытие пака. */
(() => {
  const base = window.APP_BASE || '';
  const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[ch]));

  /** Та же разметка, что hero_card_html() в PHP. */
  const html = (card, opts = {}) => {
    const tag = opts.button ? 'button type="button"' : 'div';
    const close = opts.button ? 'button' : 'div';
    const art = card.art ? `<img src="${esc(card.art)}" alt="" loading="lazy">` : `<span class="hc-emoji" aria-hidden="true">${esc(card.icon)}</span>`;
    const flag = opts.flag ? `<span class="hc-flag">${esc(opts.flag)}</span>` : '';
    const colors = card.colors || ['#3a4a44', '#0d1412'];
    const comboName = opts.comboName || card.combo_name;
    return `<${tag} class="hc hc-${esc(card.rarity)} ${esc(opts.className || '')}" style="--hc-a:${esc(colors[0])};--hc-b:${esc(colors[1])}" data-card-id="${Number(card.id)}" title="${esc(card.name + ' · ' + card.rarity_name)}">`
      + `<span class="hc-top"><span class="hc-rarity">${esc(card.rarity_name)}</span>${flag}</span>`
      + `<span class="hc-art">${art}</span>`
      + `<span class="hc-name">${esc(card.name)}</span>`
      + `<span class="hc-combo">${esc(comboName)}</span></${close}>`;
  };

  const back = rarity => `<span class="hc-back hc-${esc(rarity)}" title="Карта соперника скрыта до конца партии">?</span>`;

  const request = async (url, options = {}) => {
    const response = await fetch(base + url, {
      credentials: 'same-origin',
      ...options,
      headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrf(), ...(options.headers || {})},
    });
    const data = await response.json().catch(() => ({ok: false, error: 'Сервер не ответил.'}));
    if (!response.ok || data.ok === false) throw new Error(data.error || 'Не получилось.');
    return data;
  };

  const detailText = card => {
    const d = card.luck_detail || {};
    const parts = [`поставленная карта <b>${Number(d.base || 0)}%</b>`];
    (d.support || []).forEach(s => parts.push(`${esc(s.name)} <b>+${Number(s.points)}%</b>`));
    if (d.legend_bonus) parts.push(`легендарные в коллекции <b>+${Number(d.legend_bonus)}%</b>`);
    return `Удача героя <b>${Number(card.luck)}%</b>: ${parts.join(' · ')}${d.capped ? ' (потолок)' : ''}. Срабатывает раз в школе и раз в покерной части.`;
  };

  /**
   * Окно выбора карты перед игрой на карту.
   * Возвращает {card_id, card_combo} или null, если игрок передумал.
   */
  const pick = async (options = {}) => {
    let data;
    try { data = await request('/api/hero_cards.php'); }
    catch (error) { window.PokerUI?.toast(error.message, 'error'); return null; }

    return new Promise(resolve => {
      const root = document.createElement('div');
      root.className = 'ui-confirm';
      const list = data.options || [];
      const combos = data.combos || [];
      root.innerHTML = `<div class="ui-confirm-backdrop"></div>
        <div class="ui-confirm-card cp-card" role="dialog" aria-modal="true" aria-labelledby="cpTitle">
          <b id="cpTitle">${esc(options.title || 'Выберите карту для ставки')}</b>
          <p>${esc(options.text || 'Проиграете — карта уйдёт сопернику. Выиграете — заберёте его карту и сохраните свою.')}</p>
          ${list.length ? `<div class="cp-list" role="listbox">${list.map(card => `<div class="cp-item">${html(card, {button: true, comboName: card.rarity === 'legendary' ? 'Любая на выбор' : card.combo_name})}<span class="cp-luck">удача ${Number(card.luck)}%</span>${card.strongest ? '<span class="cp-strong">Сильнейшая</span>' : ''}</div>`).join('')}</div>
          <label class="cp-combo cl-field" hidden>Какую комбинацию усилит легендарная карта
            <select class="cl-select" data-cp-combo>${combos.map(c => `<option value="${esc(c.key)}">${esc(c.name)}</option>`).join('')}</select>
          </label>
          <div class="cp-detail" data-cp-detail>Нажмите на карту, чтобы увидеть её удачу.</div>`
          : `<div class="cp-empty">Свободных карт нет. Карты приходят в недельном паке — загляните в <a class="cl-link" href="${esc(base)}/collection.php">коллекцию</a>.</div>`}
          <div class="ui-confirm-actions"><button type="button" class="ui-confirm-cancel">Отмена</button><button type="button" class="ui-confirm-ok" ${list.length ? 'disabled' : 'hidden'}>${esc(options.ok || 'Поставить карту')}</button></div>
        </div>`;
      document.body.appendChild(root);
      requestAnimationFrame(() => root.classList.add('show'));
      let selected = null;
      const ok = root.querySelector('.ui-confirm-ok');
      const comboWrap = root.querySelector('.cp-combo');
      const comboSelect = root.querySelector('[data-cp-combo]');
      const detail = root.querySelector('[data-cp-detail]');
      const updateDetail = () => {
        if (!selected) return;
        const card = {...selected};
        if (card.rarity === 'legendary' && comboSelect) {
          card.luck = card.luck_by_combo?.[comboSelect.value] ?? card.luck;
          detail.innerHTML = `Удача героя <b>${Number(card.luck)}%</b> для выбранной комбинации. Легендарной помогают карты фракции этой комбинации.`;
        } else detail.innerHTML = detailText(card);
      };
      root.querySelectorAll('.cp-item .hc').forEach(button => button.addEventListener('click', () => {
        root.querySelectorAll('.cp-item .hc').forEach(b => b.classList.remove('is-selected'));
        button.classList.add('is-selected');
        selected = list.find(card => Number(card.id) === Number(button.dataset.cardId)) || null;
        if (comboWrap) comboWrap.hidden = !(selected && selected.rarity === 'legendary');
        if (selected?.rarity === 'legendary' && comboSelect && selected.best_combo) comboSelect.value = selected.best_combo;
        ok.disabled = !selected;
        updateDetail();
      }));
      comboSelect?.addEventListener('change', updateDetail);
      const close = value => {
        root.classList.remove('show');
        document.removeEventListener('keydown', onKey);
        setTimeout(() => root.remove(), 160);
        resolve(value);
      };
      const onKey = event => { if (event.key === 'Escape') close(null); };
      document.addEventListener('keydown', onKey);
      root.querySelector('.ui-confirm-backdrop').addEventListener('click', () => close(null));
      root.querySelector('.ui-confirm-cancel').addEventListener('click', () => close(null));
      ok.addEventListener('click', () => {
        if (!selected) return;
        close({card_id: Number(selected.id), card_combo: selected.rarity === 'legendary' ? comboSelect?.value : null, card: selected});
      });
      (root.querySelector('.cp-item .hc') || root.querySelector('.ui-confirm-cancel'))?.focus();
    });
  };

  /* ───────────── Эффекты: частицы, вспышки, лучи, звук ─────────────
     Всё на transform/opacity (Web Animations API). При «уменьшить движение»
     остаются короткие появления без частиц и тряски; звук — только если игрок
     не выключил звуки в игре. */
  const RARITY_COLOR = {common: '#d7ded9', rare: '#5aa8ff', epic: '#b68cff', legendary: '#ffd66e'};
  const fx = (() => {
    const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wait = ms => new Promise(resolve => setTimeout(resolve, reduce() ? Math.min(ms, 120) : ms));
    let layer = null;
    const getLayer = () => {
      if (!layer || !layer.isConnected) {
        layer = document.createElement('div');
        layer.className = 'fx-layer';
        layer.setAttribute('aria-hidden', 'true');
        document.body.appendChild(layer);
      }
      return layer;
    };
    const center = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const anim = (el, frames, options) => {
      if (!el || typeof el.animate !== 'function') return {finished: Promise.resolve()};
      const a = el.animate(frames, {fill: 'forwards', ...options});
      return {finished: a.finished.catch(() => {}), raw: a};
    };
    const rand = (a, b) => a + Math.random() * (b - a);
    const pick = list => list[Math.floor(Math.random() * list.length)];

    /** Частицы из точки: искры, монеты, угольки. */
    const burst = (x, y, o = {}) => {
      if (reduce()) return;
      const {count = 18, colors = ['#fff'], spread = 150, size = [4, 9], duration = [650, 1150], gravity = 90, up = false, shape = 'mix'} = o;
      const host = getLayer();
      for (let i = 0; i < count; i++) {
        const p = document.createElement('i');
        const s = rand(size[0], size[1]);
        p.className = 'fx-p';
        p.style.cssText = `left:${x}px;top:${y}px;width:${s}px;height:${s}px;background:${pick(colors)};border-radius:${shape === 'square' || (shape === 'mix' && Math.random() < .35) ? '2px' : '50%'}`;
        host.appendChild(p);
        const ang = up ? -Math.PI / 2 + rand(-.7, .7) : rand(0, Math.PI * 2);
        const dist = spread * rand(.35, 1);
        const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist + (up ? 0 : gravity * rand(.3, 1));
        const a = p.animate([
          {transform: 'translate(-50%,-50%) scale(1)', opacity: 1},
          {transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.2) rotate(${rand(-200, 200)}deg)`, opacity: 0},
        ], {duration: rand(duration[0], duration[1]), easing: 'cubic-bezier(.12,.75,.3,1)', fill: 'forwards'});
        a.onfinish = () => p.remove();
      }
    };
    /** Расходящееся кольцо. */
    const ring = (x, y, color = '#ffd66e', size = 220) => {
      const r = document.createElement('i');
      r.className = 'fx-ring';
      r.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;border-color:${color};box-shadow:0 0 24px ${color}`;
      getLayer().appendChild(r);
      anim(r, [{transform: 'translate(-50%,-50%) scale(.15)', opacity: .95}, {transform: 'translate(-50%,-50%) scale(1.25)', opacity: 0}],
        {duration: reduce() ? 1 : 620, easing: 'cubic-bezier(.2,.7,.3,1)'}).finished.then(() => r.remove());
    };
    /** Вспышка на весь экран. */
    const flash = (color = '#fff', strength = .55) => {
      if (reduce()) return;
      const f = document.createElement('i');
      f.className = 'fx-flash';
      f.style.background = color;
      getLayer().appendChild(f);
      anim(f, [{opacity: 0}, {opacity: strength, offset: .25}, {opacity: 0}], {duration: 420, easing: 'ease-out'}).finished.then(() => f.remove());
    };
    /** Лучи за предметом: крутятся, пока их не убрать. */
    const rays = (x, y, color = '#ffd66e', size = 560, host = getLayer()) => {
      const el = document.createElement('i');
      el.className = 'fx-rays';
      // Ставим по углу, а не сдвигом: иначе вращение крутит лучи вокруг смещённой точки
      el.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;--fx-ray:${color}`;
      host.appendChild(el);
      anim(el, [{opacity: 0, transform: 'scale(.4)'}, {opacity: 1, transform: 'scale(1)'}], {duration: reduce() ? 1 : 500, easing: 'ease-out'});
      const spin = reduce() ? null : el.animate([{rotate: '0deg'}, {rotate: '360deg'}], {duration: 14000, iterations: Infinity});
      return () => anim(el, [{opacity: 1}, {opacity: 0}], {duration: 300}).finished.then(() => { spin?.cancel(); el.remove(); });
    };
    /** Конфетти сверху. */
    const confetti = (count = 90, colors = ['#ffd66e', '#3ce0a0', '#ff5d8f', '#5aa8ff', '#fff4c9', '#b68cff']) => {
      if (reduce()) return;
      const host = getLayer();
      const w = window.innerWidth, h = window.innerHeight;
      for (let i = 0; i < count; i++) {
        const c = document.createElement('i');
        c.className = 'fx-confetti';
        c.style.cssText = `left:${rand(0, w)}px;top:-20px;width:${rand(6, 10)}px;height:${rand(10, 16)}px;background:${pick(colors)}`;
        host.appendChild(c);
        const a = c.animate([
          {transform: `translate(0,0) rotate(${rand(0, 360)}deg)`, opacity: 1},
          {transform: `translate(${rand(-120, 120)}px, ${h * rand(.45, .7)}px) rotate(${rand(300, 900)}deg)`, opacity: 1, offset: .7},
          {transform: `translate(${rand(-180, 180)}px, ${h + 40}px) rotate(${rand(600, 1300)}deg)`, opacity: .2},
        ], {duration: rand(1900, 3300), delay: rand(0, 500), easing: 'cubic-bezier(.25,.6,.4,1)', fill: 'forwards'});
        a.onfinish = () => c.remove();
      }
    };
    const shake = (el, strength = 6, duration = 420) => {
      if (reduce() || !el) return;
      const k = [0, 1, -1, .8, -.7, .5, -.3, 0].map((m, i) => ({transform: `translate(${m * strength}px, ${(i % 2 ? -1 : 1) * m * strength * .4}px)`}));
      el.animate(k, {duration, easing: 'ease-out'});
    };

    // Звук: короткие синтезированные тоны, без файлов
    let ctx = null;
    const soundOn = () => { try { return localStorage.getItem('pokerwars_room_chat_sound') !== 'off'; } catch (_) { return true; } };
    const audio = () => {
      if (!soundOn()) return null;
      try {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        ctx = ctx || new C();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return ctx;
      } catch (_) { return null; }
    };
    const tone = (f1, f2, dur, vol = .07, type = 'triangle', delay = 0) => {
      const c = audio(); if (!c) return;
      try {
        const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay;
        o.type = type;
        o.frequency.setValueAtTime(f1, t);
        o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur * .8);
        g.gain.setValueAtTime(.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + .012);
        g.gain.exponentialRampToValueAtTime(.0001, t + dur);
        o.connect(g); g.connect(c.destination);
        o.start(t); o.stop(t + dur + .03);
      } catch (_) { /* звук необязателен */ }
    };
    const noise = (dur = .25, vol = .08, delay = 0, freq = 1800) => {
      const c = audio(); if (!c) return;
      try {
        const len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + delay;
        src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
        src.connect(f); f.connect(g); g.connect(c.destination); src.start(t);
      } catch (_) { /* звук необязателен */ }
    };
    const sound = {
      tear: () => { noise(.32, .14, 0, 2600); tone(160, 60, .25, .06, 'sine', .05); },
      deal: i => noise(.07, .05, i * .09, 3800),
      flip: r => {
        tone(420, 760, .12, .05);
        if (r === 'rare') tone(660, 990, .22, .06, 'sine', .08);
        if (r === 'epic') { tone(520, 1040, .25, .07, 'sine', .06); tone(780, 1560, .3, .05, 'sine', .18); }
        if (r === 'legendary') [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f * 1.01, .45, .07, 'sine', .05 + i * .09));
      },
      fresh: () => tone(880, 1320, .16, .05, 'sine'),
      burn: () => { noise(.6, .07, 0, 900); tone(300, 90, .5, .04, 'sawtooth'); },
      whoosh: () => noise(.3, .07, 0, 1200),
      thud: () => { tone(140, 48, .35, .16, 'sine'); noise(.12, .09, 0, 400); [988, 1319].forEach((f, i) => tone(f, f, .12, .03, 'square', .05 + i * .06)); },
      clash: () => { noise(.25, .12, 0, 3000); tone(200, 70, .4, .12, 'sine'); tone(1200, 600, .25, .04, 'triangle', .02); },
      luck: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, f * 1.02, .3, .06, 'sine', i * .07)),
      fizzle: () => tone(520, 180, .4, .05, 'triangle'),
      win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, .32, .07, 'triangle', i * .11)),
      lose: () => [392, 330, 262].forEach((f, i) => tone(f, f * .98, .38, .06, 'triangle', i * .16)),
      fanfare: () => [[523, 0], [659, .12], [784, .24], [1047, .38], [784, .56], [1047, .68], [1319, .82]].forEach(([f, d]) => tone(f, f, .34, .07, 'triangle', d)),
    };
    return {reduce, wait, center, anim, burst, ring, flash, rays, confetti, shake, sound, getLayer};
  })();

  /** Карта с рубашкой и лицом, переворачивается классом is-flipped. */
  const flipCard = (card, opts = {}) => `<div class="pk-card ${opts.flipped ? 'is-flipped' : ''} ${esc(opts.className || '')}" data-rarity="${esc(card.rarity)}">
      <div class="pk-inner"><div class="pk-face pk-back"><span class="pk-mark">R</span><span class="pk-back-rarity">${esc(card.rarity_name || '')}</span></div>
      <div class="pk-face pk-front">${html(card, {comboName: opts.comboName})}</div></div>
      <em class="pk-stamp" hidden></em></div>`;
  const stamp = (cardEl, text, tone = 'new') => {
    const s = cardEl.querySelector('.pk-stamp');
    if (!s) return;
    s.textContent = text;
    s.className = `pk-stamp is-${tone}`;
    s.hidden = false;
    fx.anim(s, [{transform: 'translate(-50%,-50%) scale(2.4) rotate(-14deg)', opacity: 0}, {transform: 'translate(-50%,-50%) scale(1) rotate(-8deg)', opacity: 1}],
      {duration: fx.reduce() ? 1 : 320, easing: 'cubic-bezier(.3,1.6,.5,1)'});
  };
  const flip = async (cardEl, withFx = true) => {
    if (!cardEl || cardEl.classList.contains('is-flipped')) return;
    const rarity = cardEl.dataset.rarity || 'common';
    cardEl.classList.add('is-flipping');
    fx.anim(cardEl, [{transform: 'translateY(0) scale(1)'}, {transform: 'translateY(-14px) scale(1.06)', offset: .5}, {transform: 'translateY(0) scale(1)'}], {duration: fx.reduce() ? 1 : 620, fill: 'none'});
    cardEl.classList.add('is-flipped');
    if (!withFx) return;
    await fx.wait(260);
    const [x, y] = fx.center(cardEl);
    fx.sound.flip(rarity);
    const color = RARITY_COLOR[rarity] || '#fff';
    if (rarity === 'common') fx.burst(x, y, {count: 10, colors: ['#fff', '#d7ded9'], spread: 90, size: [3, 6]});
    if (rarity === 'rare') { fx.ring(x, y, color, 200); fx.burst(x, y, {count: 18, colors: [color, '#cfe6ff', '#fff'], spread: 130}); }
    if (rarity === 'epic') { fx.ring(x, y, color, 260); fx.burst(x, y, {count: 30, colors: [color, '#e6d6ff', '#fff'], spread: 170, size: [4, 10]}); }
    if (rarity === 'legendary') { fx.flash('#fff4c9', .6); fx.ring(x, y, color, 340); fx.burst(x, y, {count: 54, colors: [color, '#fff4c9', '#ffb23e', '#fff'], spread: 230, size: [4, 11]}); }
    await fx.wait(380);
    cardEl.classList.remove('is-flipping');
  };
  /** Дубль сгорает: тлеет и гаснет, угольки летят вверх. */
  const burn = async cardEl => {
    cardEl.classList.add('is-burning');
    fx.sound.burn();
    const r = cardEl.getBoundingClientRect();
    for (let i = 0; i < 3; i++) setTimeout(() => fx.burst(r.left + r.width * (0.2 + Math.random() * .6), r.bottom - 8, {count: 9, colors: ['#ffb23e', '#ff6a2b', '#ffd66e'], spread: 90, up: true, size: [3, 6], duration: [700, 1300]}), i * 180);
    await fx.wait(900);
    cardEl.classList.add('is-burned');
  };

  /** Легендарная — крупно по центру, с лучами, затем на место. */
  const spotlight = async cardEl => {
    if (fx.reduce()) return;
    const r = cardEl.getBoundingClientRect();
    const dx = window.innerWidth / 2 - (r.left + r.width / 2), dy = window.innerHeight / 2 - (r.top + r.height / 2);
    const scale = Math.min(2.1, (window.innerHeight * .62) / r.height);
    // Всё внутри сцены пака: затемнение и лучи под картой, карта сверху
    const host = cardEl.closest('.cc-reveal') || document.body;
    const slot = cardEl.parentElement;
    const dim = document.createElement('div');
    dim.className = 'fx-dim';
    host.appendChild(dim);
    const stopRays = fx.rays(window.innerWidth / 2, window.innerHeight / 2, '#ffd66e', Math.min(760, window.innerWidth * 1.3), host);
    slot.classList.add('is-spot-slot');
    const banner = document.createElement('div');
    banner.className = 'fx-banner';
    banner.textContent = 'Легендарная!';
    fx.getLayer().appendChild(banner);
    fx.anim(banner, [{transform: 'translate(-50%,0) scale(.4)', opacity: 0}, {transform: 'translate(-50%,0) scale(1)', opacity: 1}], {duration: 380, easing: 'cubic-bezier(.3,1.6,.5,1)'});
    cardEl.classList.add('is-spot');
    await fx.anim(cardEl, [{transform: 'none'}, {transform: `translate(${dx}px, ${dy}px) scale(${scale})`}], {duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)'}).finished;
    fx.burst(window.innerWidth / 2, window.innerHeight / 2, {count: 40, colors: ['#ffd66e', '#fff4c9', '#ffb23e'], spread: 300, size: [4, 10]});
    await fx.wait(1500);
    stopRays();
    fx.anim(banner, [{opacity: 1}, {opacity: 0}], {duration: 250}).finished.then(() => banner.remove());
    fx.anim(dim, [{opacity: 1}, {opacity: 0}], {duration: 300}).finished.then(() => dim.remove());
    await fx.anim(cardEl, [{transform: `translate(${dx}px, ${dy}px) scale(${scale})`}, {transform: 'none'}], {duration: 420, easing: 'cubic-bezier(.4,0,.2,1)'}).finished;
    cardEl.classList.remove('is-spot');
    slot.classList.remove('is-spot-slot');
  };

  /** Праздник: коллекция собрана. */
  const celebrate = (title, text) => new Promise(resolve => {
    const root = document.createElement('div');
    root.className = 'fx-stage fx-celebrate';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.innerHTML = `<div class="fx-celebrate-inner"><span class="fx-medal" aria-hidden="true">🏆</span><b class="collector-title">${esc(title)}</b><p>${esc(text)}</p><button type="button" class="cl-btn is-primary">Ура!</button></div>`;
    document.body.appendChild(root);
    const medal = root.querySelector('.fx-medal');
    const stop = fx.rays(window.innerWidth / 2, window.innerHeight / 2 - 60, '#ffd66e', Math.min(820, window.innerWidth * 1.4), root);
    fx.flash('#fff4c9', .7);
    fx.sound.fanfare();
    fx.confetti(130);
    setTimeout(() => fx.confetti(70), 900);
    fx.anim(medal, [{transform: 'scale(.2) rotate(-30deg)', opacity: 0}, {transform: 'scale(1.25) rotate(8deg)', opacity: 1, offset: .7}, {transform: 'scale(1) rotate(0)', opacity: 1}], {duration: 700, easing: 'ease-out'});
    const close = () => { stop(); fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: 220}).finished.then(() => { root.remove(); resolve(); }); };
    root.querySelector('button').addEventListener('click', close, {once: true});
    root.querySelector('button').focus();
  });

  /**
   * Карта на кону: карта взлетает, зависает и с ударом ложится на кон.
   * Вызывается после того, как сервер принял ставку, — перед переходом за стол.
   */
  const stake = card => new Promise(resolve => {
    if (!card) { resolve(); return; }
    const root = document.createElement('div');
    root.className = 'fx-stage fx-stake';
    root.innerHTML = `<div class="fx-stake-plate" aria-hidden="true"></div><div class="fx-stake-card">${html(card)}</div>
      <div class="fx-stake-text" role="status"><b>Карта на кону</b><span>Выиграете — заберёте карту соперника. Проиграете — эта уйдёт ему.</span></div>`;
    document.body.appendChild(root);
    const cardEl = root.querySelector('.fx-stake-card');
    const text = root.querySelector('.fx-stake-text');
    const plate = root.querySelector('.fx-stake-plate');
    const color = RARITY_COLOR[card.rarity] || '#ffd66e';
    (async () => {
      fx.sound.whoosh();
      await fx.anim(cardEl, [{transform: 'translateY(55vh) scale(.55) rotate(-14deg)', opacity: 0}, {transform: 'translateY(-28px) scale(1.16) rotate(4deg)', opacity: 1}],
        {duration: 460, easing: 'cubic-bezier(.15,.8,.25,1)'}).finished;
      await fx.wait(220);
      await fx.anim(cardEl, [{transform: 'translateY(-28px) scale(1.16) rotate(4deg)'}, {transform: 'translateY(0) scale(1) rotate(0)'}], {duration: 170, easing: 'cubic-bezier(.6,0,.9,.4)'}).finished;
      const r = cardEl.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.bottom - 6;
      fx.sound.thud();
      fx.ring(x, y, color, 300);
      fx.burst(x, y, {count: 26, colors: ['#ffd66e', '#e2b85c', '#fff4c9'], spread: 190, size: [7, 12], shape: 'round', gravity: 140});
      fx.shake(root, 9, 380);
      plate.classList.add('is-hit');
      text.classList.add('is-shown');
      await fx.wait(1250);
      await fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: 240}).finished;
      root.remove();
      resolve();
    })();
  });

  /**
   * Дуэль карт в начале партии: своя карта лицом, у соперника — рубашка.
   * Один раз на стол (запоминается в sessionStorage).
   */
  const duel = ({mine, mineLabel, otherRarity, otherRarityName, otherLabel}) => new Promise(resolve => {
    const root = document.createElement('div');
    root.className = 'fx-stage fx-duel';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Дуэль карт');
    root.innerHTML = `<div class="fx-duel-row">
        <figure class="fx-duel-side is-mine">${html(mine)}<figcaption>${esc(mineLabel)}</figcaption></figure>
        <b class="fx-vs" aria-hidden="true">VS</b>
        <figure class="fx-duel-side is-other"><span class="hc-back hc-${esc(otherRarity)} fx-duel-back"><span class="pk-mark">R</span><small>${esc(otherRarityName)}</small></span><figcaption>${esc(otherLabel)}</figcaption></figure>
      </div><p class="fx-duel-text">Дуэль карт: победитель забирает карту соперника</p><button type="button" class="fx-skip">Играть</button>`;
    document.body.appendChild(root);
    const [left, right] = root.querySelectorAll('.fx-duel-side');
    const vs = root.querySelector('.fx-vs');
    const textEl = root.querySelector('.fx-duel-text');
    let closed = false;
    const close = () => {
      if (closed) return; closed = true;
      document.removeEventListener('keydown', onKey);
      fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: 220}).finished.then(() => { root.remove(); resolve(); });
    };
    const onKey = e => { if (e.key === 'Escape' || e.key === 'Enter') close(); };
    document.addEventListener('keydown', onKey);
    root.addEventListener('click', close);
    (async () => {
      fx.sound.whoosh();
      fx.anim(left, [{transform: 'translateX(-70vw) rotate(-22deg)', opacity: 0}, {transform: 'translateX(14px) rotate(-4deg)', opacity: 1}], {duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)'});
      await fx.anim(right, [{transform: 'translateX(70vw) rotate(22deg)', opacity: 0}, {transform: 'translateX(-14px) rotate(4deg)', opacity: 1}], {duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)'}).finished;
      const [x, y] = fx.center(vs);
      fx.sound.clash();
      fx.flash('#fff', .45);
      fx.burst(x, y, {count: 34, colors: ['#fff4c9', '#ffd66e', '#ff8a3d', '#fff'], spread: 200, size: [3, 8]});
      fx.shake(root.querySelector('.fx-duel-row'), 10, 420);
      fx.anim(vs, [{transform: 'scale(3)', opacity: 0}, {transform: 'scale(1)', opacity: 1}], {duration: 300, easing: 'cubic-bezier(.3,1.5,.5,1)'});
      fx.anim(left, [{transform: 'translateX(14px) rotate(-4deg)'}, {transform: 'none'}], {duration: 300});
      fx.anim(right, [{transform: 'translateX(-14px) rotate(4deg)'}, {transform: 'none'}], {duration: 300});
      textEl.classList.add('is-shown');
      await fx.wait(2300);
      close();
    })();
  });

  /** Удача героя над костями. */
  const luck = ({card, fired, improved, anchor}) => {
    if (!card) return;
    const el = document.createElement('div');
    el.className = `fx-luck ${improved ? 'is-good' : fired ? 'is-even' : 'is-miss'}`;
    el.setAttribute('role', 'status');
    const caption = improved ? `<b>Удача героя!</b><span>${esc(card.name)} перебросил кости — остался лучший бросок</span>`
      : fired ? `<b>Удача сработала</b><span>Но первый бросок был лучше — он и остался</span>`
      : `<b>Не повезло</b><span>Удача на этом этапе потрачена</span>`;
    el.innerHTML = `${html(card)}<div class="fx-luck-text">${caption}</div>`;
    const r = (anchor || document.body).getBoundingClientRect();
    el.style.left = `${r.left + r.width / 2}px`;
    el.style.top = `${Math.max(90, r.top + r.height / 2)}px`;
    fx.getLayer().appendChild(el);
    const cardEl = el.querySelector('.hc');
    (async () => {
      let stop = null;
      await fx.anim(el, [{transform: 'translate(-50%,-50%) scale(.3)', opacity: 0}, {transform: 'translate(-50%,-50%) scale(1)', opacity: 1}], {duration: 320, easing: 'cubic-bezier(.3,1.5,.5,1)'}).finished;
      const [x, y] = fx.center(cardEl);
      if (improved) {
        fx.sound.luck();
        stop = fx.rays(x, y, '#ffd66e', 300);
        fx.ring(x, y, '#3ce0a0', 240);
        fx.burst(x, y, {count: 30, colors: ['#3ce0a0', '#ffd66e', '#fff'], spread: 170});
      } else if (fired) {
        fx.sound.flip('common');
        fx.ring(x, y, '#d7ded9', 180);
      } else {
        fx.sound.fizzle();
        fx.shake(cardEl, 5, 380);
      }
      await fx.wait(improved ? 1700 : 1400);
      stop?.();
      await fx.anim(el, [{transform: 'translate(-50%,-50%) scale(1)', opacity: 1}, {transform: 'translate(-50%,-90%) scale(.85)', opacity: 0}], {duration: 380, easing: 'ease-in'}).finished;
      el.remove();
    })();
  };

  /**
   * Итог партии на карту: карта соперника открывается, затем победа
   * (карта «ваша», конфетти), дубль сгорает, поражение (своя карта уходит)
   * или ничья (обе возвращаются).
   */
  const result = async ({status, burned, mineEl, otherEl}) => {
    await fx.wait(650);
    if (otherEl) await flip(otherEl);
    await fx.wait(320);
    if (status === 'won') {
      mineEl?.classList.add('is-won-card');
      if (otherEl && burned) {
        stamp(otherEl, 'Дубль', 'dup');
        await burn(otherEl);
      } else if (otherEl) {
        stamp(otherEl, 'Ваша!', 'win');
        const [x, y] = fx.center(otherEl);
        fx.ring(x, y, '#ffd66e', 260);
        fx.burst(x, y, {count: 34, colors: ['#ffd66e', '#fff4c9', '#3ce0a0', '#fff'], spread: 200});
        if (mineEl && !fx.reduce()) {
          const [mx, my] = fx.center(mineEl);
          fx.anim(otherEl, [{transform: 'none'}, {transform: `translate(${(mx - x) * .18}px, ${(my - y) * .18}px) scale(1.08)`, offset: .5}, {transform: 'none'}], {duration: 700, easing: 'ease-in-out', fill: 'none'});
        }
      }
      fx.sound.win();
      fx.confetti(70);
    } else if (status === 'lost') {
      if (mineEl) {
        fx.shake(mineEl, 7, 460);
        fx.sound.lose();
        await fx.wait(380);
        mineEl.classList.add('is-lost-card');
        stamp(mineEl, 'Ушла', 'lost');
        if (otherEl && !fx.reduce()) {
          const [mx, my] = fx.center(mineEl);
          const [ox, oy] = fx.center(otherEl);
          fx.anim(mineEl, [{transform: 'none', opacity: 1}, {transform: `translate(${(ox - mx) * .35}px, ${(oy - my) * .35}px) rotate(8deg) scale(.9)`, opacity: .55}], {duration: 800, easing: 'cubic-bezier(.4,0,.2,1)'});
        }
      }
    } else if (mineEl) {
      stamp(mineEl, 'Вернулась', 'back');
      if (otherEl) stamp(otherEl, 'Вернулась', 'back');
      const [x, y] = fx.center(mineEl);
      fx.ring(x, y, '#d7ded9', 200);
      fx.sound.flip('common');
    }
    await fx.wait(900);
  };

  /** Открытие пака: пак рвётся, карты раздаются рубашкой вверх и открываются по нажатию. */
  const openPack = async (button, options = {}) => {
    button.disabled = true;
    const root = document.createElement('div');
    root.className = 'cc-reveal pk-stage';
    root.innerHTML = `<div class="cc-reveal-inner" role="dialog" aria-modal="true" aria-label="Открытие пака">
      <div class="pk-pack" aria-hidden="true"><span class="pk-pack-top"></span><span class="pk-pack-body"><span class="pk-mark">R</span><small>Пак недели</small></span></div>
      <h2 class="pk-title" aria-live="polite">Открываем пак…</h2>
      <div class="cc-reveal-row pk-row"></div>
      <div class="pk-actions"><button class="cl-btn" type="button" data-reveal-all hidden>Открыть все</button><button class="cl-btn is-primary" type="button" data-reveal-close hidden>Забрать</button></div>
    </div>`;
    document.body.appendChild(root);
    const pack = root.querySelector('.pk-pack');
    const title = root.querySelector('.pk-title');
    const row = root.querySelector('.pk-row');
    const allBtn = root.querySelector('[data-reveal-all]');
    const closeBtn = root.querySelector('[data-reveal-close]');
    fx.anim(root, [{opacity: 0}, {opacity: 1}], {duration: 220});
    pack.classList.add('is-charging');

    let data;
    const started = Date.now();
    try { data = await request('/api/hero_cards.php', {method: 'POST', body: JSON.stringify({action: 'open_pack'})}); }
    catch (error) { root.remove(); button.disabled = false; window.PokerUI?.toast(error.message, 'error'); return; }
    await fx.wait(Math.max(0, 900 - (Date.now() - started)));

    const cards = data.cards || [];
    const fresh = cards.filter(card => card.is_new).length;
    // Пак рвётся
    fx.shake(pack, 8, 360);
    await fx.wait(300);
    pack.classList.remove('is-charging');
    const [px, py] = fx.center(pack);
    fx.sound.tear();
    fx.flash('#fff4c9', .65);
    const stopRays = fx.rays(px, py, '#ffd66e', Math.min(620, window.innerWidth * 1.2));
    fx.burst(px, py, {count: 42, colors: ['#ffd66e', '#fff4c9', '#e2b85c', '#fff'], spread: 240, size: [4, 10]});
    fx.anim(pack.querySelector('.pk-pack-top'), [{transform: 'none', opacity: 1}, {transform: 'translate(40px,-160px) rotate(38deg)', opacity: 0}], {duration: 520, easing: 'cubic-bezier(.2,.7,.3,1)'});
    await fx.anim(pack.querySelector('.pk-pack-body'), [{transform: 'none', opacity: 1}, {transform: 'translateY(60px) scale(.85)', opacity: 0}], {duration: 460, easing: 'ease-in'}).finished;
    pack.hidden = true;
    stopRays();

    // Раздача рубашкой вверх
    row.innerHTML = cards.map(card => `<div class="pk-slot">${flipCard(card)}</div>`).join('');
    const els = [...row.querySelectorAll('.pk-card')];
    title.textContent = 'Нажмите на карту, чтобы открыть';
    await Promise.all(els.map((el, i) => {
      const [cx, cy] = fx.center(el);
      fx.sound.deal(i);
      return fx.anim(el, [
        {transform: `translate(${px - cx}px, ${py - cy}px) scale(.35) rotate(${(i - els.length / 2) * 12}deg)`, opacity: 0},
        {transform: 'none', opacity: 1},
      ], {duration: 520, delay: fx.reduce() ? 0 : i * 110, easing: 'cubic-bezier(.2,.8,.25,1.1)', fill: 'backwards'}).finished;
    }));
    allBtn.hidden = false;

    let opened = 0, busy = false;
    const finish = async () => {
      allBtn.hidden = true;
      title.textContent = fresh ? `Новых карт: ${fresh}` : 'Все карты уже были в коллекции';
      fx.anim(title, [{transform: 'scale(.7)', opacity: 0}, {transform: 'scale(1)', opacity: 1}], {duration: 320, easing: 'cubic-bezier(.3,1.5,.5,1)'});
      closeBtn.hidden = false;
      closeBtn.focus();
      if (data.collector) {
        await fx.wait(700);
        await celebrate('Коллекционер РефСейл', 'Коллекция собрана! Титул, золотая рамка и эффект ника уже ваши.');
      }
    };
    const reveal = async (el, quick = false) => {
      if (el.classList.contains('is-flipped')) return;
      const card = cards[els.indexOf(el)];
      if (card.rarity === 'legendary' && !quick) await flip(el).then(() => spotlight(el));
      else await flip(el);
      if (card.is_new) { stamp(el, 'Новая', 'new'); fx.sound.fresh(); }
      else { stamp(el, 'Дубль', 'dup'); await burn(el); }
      opened += 1;
      if (opened === els.length) finish();
    };
    els.forEach(el => el.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      await reveal(el);
      busy = false;
    }));
    allBtn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      allBtn.disabled = true;
      for (const el of els) {
        if (el.classList.contains('is-flipped')) continue;
        // Легендарную показываем крупно и при «открыть все»
        await reveal(el, cards[els.indexOf(el)].rarity !== 'legendary');
        await fx.wait(140);
      }
      busy = false;
    });
    const done = options.done ? () => { root.remove(); button.disabled = false; options.done(); } : () => { window.PokerUI?.flashNext?.(fresh ? `В коллекции +${fresh}` : 'Все карты пака уже были в коллекции', 'success'); location.reload(); };
    closeBtn.addEventListener('click', done);
    allBtn.focus();
  };

  window.PokerCards = {html, back, pick, request, fx, flipCard, flip, stamp, burn, stake, duel, luck, result, celebrate, openPack};

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('[data-pack-open]')?.addEventListener('click', event => openPack(event.currentTarget));
  });
})();
