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

  /* ───────────── Эффекты: частицы, пружины, вспышки, звук ─────────────
     Частицы рисуются на одном canvas (requestAnimationFrame, аддитивное смешивание),
     движение — Web Animations API с пружинными кривыми. При «уменьшить движение»
     остаются короткие появления без частиц и тряски; звук — только если игрок
     не выключил звуки в игре. */
  const RARITY_COLOR = {common: '#d7ded9', rare: '#5aa8ff', epic: '#b68cff', legendary: '#ffd66e'};
  const RARITY_RANK = {common: 0, rare: 1, epic: 2, legendary: 3};
  const RARITY_SPARK = {
    common: ['#ffffff', '#d7ded9', '#bfe8d6'],
    rare: ['#5aa8ff', '#a8d2ff', '#ffffff'],
    epic: ['#b68cff', '#e3d2ff', '#ff8ad8', '#ffffff'],
    legendary: ['#ffd66e', '#fff4c9', '#ffb23e', '#ffffff'],
  };
  const fx = (() => {
    const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wait = ms => new Promise(resolve => setTimeout(resolve, reduce() ? Math.min(ms, 120) : ms));
    const rand = (a, b) => a + Math.random() * (b - a);
    const pickOne = list => list[Math.floor(Math.random() * list.length)];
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
      if (!el || typeof el.animate !== 'function') return {finished: Promise.resolve(), raw: null};
      const a = el.animate(frames, {fill: 'forwards', ...options});
      return {finished: a.finished.catch(() => {}), raw: a};
    };

    /* Пружина: считаем затухающие колебания и отдаём их как CSS linear(). */
    const linearOk = typeof CSS !== 'undefined' && CSS.supports?.('animation-timing-function', 'linear(0, 1)');
    const springCache = new Map();
    const spring = (stiffness = 180, damping = 16) => {
      const key = stiffness + ':' + damping;
      if (springCache.has(key)) return springCache.get(key);
      let x = 0, v = 0, t = 0;
      const dt = 1 / 240, samples = [0];
      let settled = 0;
      while (t < 3) {
        const a = -stiffness * (x - 1) - damping * v;
        v += a * dt; x += v * dt; t += dt;
        samples.push(x);
        if (Math.abs(x - 1) < 0.001 && Math.abs(v) < 0.01) { if (++settled > 20) break; } else settled = 0;
      }
      const step = Math.max(1, Math.floor(samples.length / 48));
      const pts = samples.filter((_, i) => i % step === 0).map(n => +n.toFixed(4));
      pts[pts.length - 1] = 1;
      const out = {duration: Math.round(t * 1000), easing: linearOk ? `linear(${pts.join(',')})` : 'cubic-bezier(.2,1.35,.4,1)'};
      springCache.set(key, out);
      return out;
    };
    /** Анимация с пружиной: длительность берётся из самой пружины. */
    const springTo = (el, frames, {stiffness = 180, damping = 16, delay = 0, fill = 'forwards'} = {}) => {
      const s = spring(stiffness, damping);
      return anim(el, frames, {duration: reduce() ? 1 : s.duration, easing: s.easing, delay: reduce() ? 0 : delay, fill});
    };

    /* ── Частицы на canvas ── */
    let canvas = null, ctx2d = null, dpr = 1, rafId = 0, last = 0;
    const parts = [];
    const sprites = new Map();
    const resize = () => {
      if (!canvas) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
    };
    const ensureCanvas = () => {
      if (canvas && canvas.isConnected) return;
      canvas = document.createElement('canvas');
      canvas.className = 'fx-canvas';
      getLayer().appendChild(canvas);
      ctx2d = canvas.getContext('2d');
      resize();
      window.addEventListener('resize', resize);
    };
    /** Мягкое свечение заданного цвета — заготовка, рисуется drawImage. */
    const sprite = color => {
      if (sprites.has(color)) return sprites.get(color);
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(.18, color);
      grad.addColorStop(.5, color + '55');
      grad.addColorStop(1, color + '00');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      sprites.set(color, c);
      return c;
    };
    const tick = now => {
      const dt = Math.min(.05, (now - (last || now)) / 1000);
      last = now;
      const ctx = ctx2d;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.age += dt;
        if (p.age < 0) continue;
        if (p.age >= p.life) { parts.splice(i, 1); continue; }
        const k = p.age / p.life;
        if (p.attract) {
          const dx = p.attract[0] - p.x, dy = p.attract[1] - p.y;
          p.vx += dx * p.pull * dt; p.vy += dy * p.pull * dt;
        }
        p.vx *= Math.pow(p.drag, dt * 60);
        p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.g * dt;
        const px = p.x, py = p.y;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.rot += p.vr * dt;
        const fade = p.kind === 'dust' ? Math.sin(Math.PI * k) : 1 - k * k;
        ctx.globalAlpha = Math.max(0, fade * p.alpha);
        if (p.kind === 'spark') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size * (1 - k * .6);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(px - p.vx * .035, py - p.vy * .035);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          const s = p.size * 3;
          ctx.drawImage(sprite(p.color), p.x - s, p.y - s, s * 2, s * 2);
        } else if (p.kind === 'confetti' || p.kind === 'coin') {
          ctx.globalCompositeOperation = 'source-over';
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          const flipK = Math.cos(p.age * p.flip);
          if (p.kind === 'coin') {
            ctx.scale(flipK, 1);
            ctx.fillStyle = flipK > 0 ? '#ffd66e' : '#c8913c';
            ctx.beginPath(); ctx.arc(0, 0, p.size, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,.55)';
            ctx.beginPath(); ctx.arc(-p.size * .3, -p.size * .3, p.size * .35, 0, Math.PI * 2); ctx.fill();
          } else {
            ctx.scale(1, flipK);
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.size / 2, -p.size * .3, p.size, p.size * .6);
          }
          ctx.restore();
        } else {
          ctx.globalCompositeOperation = 'lighter';
          const s = p.size * (p.kind === 'dust' ? 1 : (1 - k * .5));
          ctx.drawImage(sprite(p.color), p.x - s, p.y - s, s * 2, s * 2);
        }
      }
      ctx.globalAlpha = 1;
      if (parts.length) rafId = requestAnimationFrame(tick);
      else { rafId = 0; last = 0; ctx.clearRect(0, 0, canvas.width, canvas.height); }
    };
    const add = p => {
      if (parts.length > 900) return;
      parts.push({vx: 0, vy: 0, g: 0, drag: .96, age: 0, life: 1, size: 4, alpha: 1, rot: 0, vr: 0, flip: 0, kind: 'glow', color: '#fff', ...p});
      if (!rafId) { ensureCanvas(); rafId = requestAnimationFrame(tick); }
    };
    /**
     * Взрыв частиц из точки.
     * kind: spark (искры со шлейфом) | glow (мягкие огоньки) | coin | confetti
     */
    const burst = (x, y, o = {}) => {
      if (reduce()) return;
      const {count = 24, colors = ['#fff'], speed = [180, 520], life = [.55, 1.1], size = [2, 4], gravity = 380, kind = 'spark',
        angle = null, cone = Math.PI * 2, drag = .955, delay = 0, alpha = 1} = o;
      ensureCanvas();
      for (let i = 0; i < count; i++) {
        const a = angle === null ? rand(0, Math.PI * 2) : angle + rand(-cone / 2, cone / 2);
        const sp = rand(speed[0], speed[1]);
        add({x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: gravity, drag, life: rand(life[0], life[1]), age: -delay - rand(0, .05),
          size: rand(size[0], size[1]), color: pickOne(colors), kind, alpha, vr: rand(-8, 8), flip: rand(6, 14)});
      }
    };
    /** Частицы стягиваются к точке — набор силы перед взрывом. */
    const implode = (x, y, o = {}) => {
      if (reduce()) return;
      const {count = 40, colors = ['#ffd66e'], radius = 220, life = [.7, 1.1], size = [3, 7]} = o;
      for (let i = 0; i < count; i++) {
        const a = rand(0, Math.PI * 2), r = rand(radius * .6, radius);
        add({x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: -Math.sin(a) * 60, vy: Math.cos(a) * 60, attract: [x, y], pull: 9, drag: .9,
          life: rand(life[0], life[1]), age: -rand(0, .5), size: rand(size[0], size[1]), color: pickOne(colors), kind: 'glow'});
      }
    };
    /** Пылинки в воздухе: тихий фон сцены. Возвращает функцию остановки. */
    const ambient = (colors = ['#ffe9b0', '#ffffff', '#bfe8d6']) => {
      if (reduce()) return () => {};
      const spawn = () => {
        for (let i = 0; i < 3; i++) add({x: rand(0, window.innerWidth), y: rand(window.innerHeight * .2, window.innerHeight), vx: rand(-8, 8), vy: rand(-26, -8),
          drag: 1, life: rand(3, 6), size: rand(1.5, 3.5), color: pickOne(colors), kind: 'dust', alpha: rand(.25, .6)});
      };
      for (let i = 0; i < 8; i++) spawn();
      const id = setInterval(spawn, 260);
      return () => clearInterval(id);
    };
    /** Фонтан: несколько залпов вверх подряд. */
    const fountain = (x, y, colors, duration = 1400) => {
      if (reduce()) return;
      const steps = Math.round(duration / 90);
      for (let i = 0; i < steps; i++) setTimeout(() => burst(x, y, {count: 7, colors, angle: -Math.PI / 2, cone: .9, speed: [380, 720], gravity: 620, life: [.8, 1.3], size: [2, 3.5]}), i * 90);
    };
    const confetti = (count = 110, colors = ['#ffd66e', '#3ce0a0', '#ff5d8f', '#5aa8ff', '#fff4c9', '#b68cff']) => {
      if (reduce()) return;
      const w = window.innerWidth;
      for (let i = 0; i < count; i++) add({x: rand(0, w), y: rand(-60, -10), vx: rand(-60, 60), vy: rand(80, 220), g: 120, drag: .985,
        life: rand(2.4, 4), age: -rand(0, .6), size: rand(7, 12), color: pickOne(colors), kind: 'confetti', vr: rand(-6, 6), flip: rand(5, 12)});
    };
    /** Салют: несколько разрывов в случайных местах. */
    const fireworks = (bursts = 5, colors = RARITY_SPARK.legendary) => {
      if (reduce()) return;
      for (let i = 0; i < bursts; i++) setTimeout(() => {
        const x = rand(window.innerWidth * .15, window.innerWidth * .85), y = rand(window.innerHeight * .12, window.innerHeight * .45);
        burst(x, y, {count: 46, colors: [pickOne(colors), '#ffffff'], speed: [120, 380], gravity: 160, drag: .94, life: [.9, 1.5], size: [1.6, 2.8]});
        burst(x, y, {count: 10, colors, kind: 'glow', speed: [10, 80], gravity: 40, life: [.4, .7], size: [14, 26]});
        sound.pop();
      }, i * 380 + rand(0, 160));
    };

    /* ── DOM-эффекты ── */
    const ring = (x, y, color = '#ffd66e', size = 220, o = {}) => {
      const r = document.createElement('i');
      r.className = 'fx-ring';
      r.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;--fx-c:${color}`;
      getLayer().appendChild(r);
      anim(r, [{transform: 'scale(.12)', opacity: 1}, {transform: 'scale(1.3)', opacity: 0}],
        {duration: reduce() ? 1 : (o.duration || 700), delay: reduce() ? 0 : (o.delay || 0), easing: 'cubic-bezier(.15,.75,.3,1)'}).finished.then(() => r.remove());
    };
    const flash = (color = '#fff', strength = .55, duration = 460) => {
      if (reduce()) return;
      const f = document.createElement('i');
      f.className = 'fx-flash';
      f.style.background = `radial-gradient(circle at 50% 45%, ${color}, transparent 75%)`;
      getLayer().appendChild(f);
      anim(f, [{opacity: 0}, {opacity: strength, offset: .18}, {opacity: 0}], {duration, easing: 'ease-out'}).finished.then(() => f.remove());
    };
    /** Лучи за предметом: крутятся, пока их не убрать. */
    const rays = (x, y, color = '#ffd66e', size = 560, host = getLayer()) => {
      const el = document.createElement('i');
      el.className = 'fx-rays';
      // Ставим по углу, а не сдвигом: иначе вращение крутит лучи вокруг смещённой точки
      el.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;--fx-ray:${color}`;
      host.appendChild(el);
      springTo(el, [{opacity: 0, transform: 'scale(.3)'}, {opacity: 1, transform: 'scale(1)'}], {stiffness: 120, damping: 14});
      const spin = reduce() ? null : el.animate([{rotate: '0deg'}, {rotate: '360deg'}], {duration: 16000, iterations: Infinity});
      return () => anim(el, [{opacity: 1}, {opacity: 0}], {duration: 380}).finished.then(() => { spin?.cancel(); el.remove(); });
    };
    /** Столб света сверху вниз через точку. */
    const pillar = (x, y, color = '#ffd66e', width = 180) => {
      if (reduce()) return;
      const el = document.createElement('i');
      el.className = 'fx-pillar';
      el.style.cssText = `left:${x - width / 2}px;width:${width}px;--fx-c:${color}`;
      getLayer().appendChild(el);
      anim(el, [{opacity: 0, transform: 'scaleX(.1)'}, {opacity: 1, transform: 'scaleX(1)', offset: .2}, {opacity: 0, transform: 'scaleX(.6)'}],
        {duration: 1300, easing: 'cubic-bezier(.2,.7,.3,1)'}).finished.then(() => el.remove());
    };
    const shake = (el, strength = 6, duration = 420) => {
      if (reduce() || !el) return;
      const n = 9;
      const frames = Array.from({length: n + 1}, (_, i) => {
        const k = 1 - i / n, m = i === n ? 0 : k;
        return {translate: `${rand(-1, 1) * strength * m}px ${rand(-1, 1) * strength * m * .7}px`, rotate: `${rand(-1, 1) * strength * .12 * m}deg`};
      });
      el.animate(frames, {duration, easing: 'linear'});
    };
    const buzz = pattern => { try { if (!reduce()) navigator.vibrate?.(pattern); } catch (_) { /* необязательно */ } };

    /* ── Звук: синтез WebAudio + короткая реверберация, без файлов ── */
    let ctx = null, bus = null;
    const soundOn = () => { try { return localStorage.getItem('pokerwars_room_chat_sound') !== 'off'; } catch (_) { return true; } };
    const audio = () => {
      if (!soundOn()) return null;
      try {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        if (!ctx) {
          ctx = new C();
          const master = ctx.createGain(); master.gain.value = .9;
          const comp = ctx.createDynamicsCompressor();
          master.connect(comp); comp.connect(ctx.destination);
          const verb = ctx.createConvolver();
          const len = Math.floor(ctx.sampleRate * 1.8), ir = ctx.createBuffer(2, len, ctx.sampleRate);
          for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
          verb.buffer = ir;
          const wet = ctx.createGain(); wet.gain.value = .32;
          verb.connect(wet); wet.connect(master);
          bus = {dry: master, wet: verb};
        }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return ctx;
      } catch (_) { return null; }
    };
    const out = (node, verb = true) => { node.connect(bus.dry); if (verb) node.connect(bus.wet); };
    const tone = (f1, f2, dur, vol = .07, type = 'triangle', delay = 0, verb = true) => {
      const c = audio(); if (!c) return;
      try {
        const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay;
        o.type = type;
        o.frequency.setValueAtTime(f1, t);
        o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur * .85);
        g.gain.setValueAtTime(.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + .012);
        g.gain.exponentialRampToValueAtTime(.0001, t + dur);
        o.connect(g); out(g, verb);
        o.start(t); o.stop(t + dur + .05);
      } catch (_) { /* звук необязателен */ }
    };
    const noise = (dur = .25, vol = .08, delay = 0, freq = 1800, sweepTo = 0, q = 1) => {
      const c = audio(); if (!c) return;
      try {
        const len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + delay;
        src.buffer = buf; f.type = 'bandpass'; f.Q.value = q;
        f.frequency.setValueAtTime(freq, t);
        if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
        g.gain.setValueAtTime(.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + Math.min(.02, dur / 4));
        g.gain.exponentialRampToValueAtTime(.0001, t + dur);
        src.connect(f); f.connect(g); out(g);
        src.start(t);
      } catch (_) { /* звук необязателен */ }
    };
    const chord = (freqs, dur = .9, vol = .045, delay = 0, type = 'sine', spread = .035) =>
      freqs.forEach((f, i) => { tone(f, f, dur, vol, type, delay + i * spread); tone(f * 2.005, f * 2, dur * .7, vol * .35, 'sine', delay + i * spread); });
    const sound = {
      hover: () => tone(1400, 1800, .05, .012, 'sine', 0, false),
      tick: p => tone(600 + p * 900, 700 + p * 900, .04, .02, 'square', 0, false),
      enter: () => { noise(.5, .05, 0, 300, 1800, 2); tone(220, 440, .4, .04, 'sine'); },
      riser: (dur = 1.2) => { noise(dur, .09, 0, 300, 5200, 3); tone(110, 440, dur, .05, 'sawtooth', 0); tone(220, 880, dur, .03, 'sine'); },
      tear: () => { noise(.38, .16, 0, 2600, 5200, .8); noise(.2, .1, .08, 1400, 600, .7); },
      boom: () => { tone(110, 32, .9, .22, 'sine', 0, false); noise(.5, .12, 0, 260, 90, .6); noise(.9, .05, .02, 5000, 9000, .5); },
      whoosh: () => noise(.42, .08, 0, 600, 2600, 1.2),
      deal: i => noise(.08, .05, i * .07, 3400, 2200, 1.4),
      charge: (dur = .5) => { tone(300, 900, dur, .04, 'sawtooth'); noise(dur, .04, 0, 800, 4000, 2); },
      flip: () => noise(.12, .07, 0, 2000, 900, 1),
      reveal: r => {
        if (r === 'common') chord([659, 988], .6, .035);
        if (r === 'rare') { chord([523, 659, 784], 1, .045); tone(1568, 2093, .5, .02, 'sine', .12); }
        if (r === 'epic') { chord([440, 554, 659, 880], 1.4, .05); [1319, 1661, 1976, 2637].forEach((f, i) => tone(f, f, .5, .022, 'sine', .15 + i * .06)); }
        if (r === 'legendary') {
          chord([262, 330, 392, 523, 659], 2.4, .055, 0, 'triangle', .05);
          [1047, 1319, 1568, 2093, 2637, 3136].forEach((f, i) => tone(f, f * 1.003, .7, .025, 'sine', .2 + i * .08));
        }
      },
      fresh: () => { tone(988, 1319, .18, .04, 'sine'); tone(1319, 1760, .2, .03, 'sine', .07); },
      burn: () => { noise(1, .06, 0, 700, 300, .6); noise(.6, .03, .1, 3000, 1500, .6); },
      thud: () => { tone(140, 45, .45, .2, 'sine', 0, false); noise(.14, .1, 0, 400, 200, .8); [988, 1319].forEach((f, i) => tone(f, f, .14, .028, 'square', .06 + i * .06)); },
      clash: () => { noise(.4, .14, 0, 3200, 800, .7); tone(200, 60, .5, .14, 'sine', 0, false); tone(1200, 500, .3, .04, 'triangle', .02); },
      luck: () => [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, f * 1.01, .4, .045, 'sine', i * .065)),
      fizzle: () => { tone(520, 160, .5, .05, 'triangle'); noise(.3, .03, 0, 1500, 400, 1); },
      win: () => { chord([523, 659, 784], .5, .05); chord([659, 784, 1047], 1, .05, .22); },
      lose: () => [392, 330, 262].forEach((f, i) => tone(f, f * .98, .5, .05, 'triangle', i * .18)),
      pop: () => { noise(.12, .08, 0, 2500, 800, .8); tone(900, 1400, .2, .02, 'sine'); },
      fanfare: () => [[523, 0], [659, .12], [784, .24], [1047, .38], [784, .58], [1047, .7], [1319, .84]].forEach(([f, d]) => { tone(f, f, .42, .06, 'triangle', d); tone(f / 2, f / 2, .42, .03, 'sine', d); }),
    };
    return {reduce, wait, center, anim, spring, springTo, burst, implode, ambient, fountain, ring, flash, rays, pillar, confetti, fireworks, shake, buzz, sound, getLayer, rand};
  })();

  /** Голограмма: наклон и блик за пальцем/курсором (как у коллекционных карт). */
  const holo = cardEl => {
    if (!cardEl || cardEl.dataset.holo) return;
    cardEl.dataset.holo = '1';
    const tilt = cardEl.querySelector('.pk-tilt');
    let tx = 0, ty = 0, cx = 0, cy = 0, mx = 50, my = 50, raf = 0, active = false;
    const step = () => {
      cx += (tx - cx) * .14; cy += (ty - cy) * .14;
      tilt.style.setProperty('--rx', `${cy.toFixed(2)}deg`);
      tilt.style.setProperty('--ry', `${cx.toFixed(2)}deg`);
      cardEl.style.setProperty('--mx', `${mx}%`);
      cardEl.style.setProperty('--my', `${my}%`);
      if (active || Math.abs(tx - cx) > .05 || Math.abs(ty - cy) > .05) raf = requestAnimationFrame(step); else raf = 0;
    };
    const move = e => {
      if (!cardEl.classList.contains('is-flipped') || fx.reduce()) return;
      const r = cardEl.getBoundingClientRect();
      const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      mx = Math.round(px * 100); my = Math.round(py * 100);
      tx = (px - .5) * 22; ty = (.5 - py) * 22;
      active = true;
      cardEl.classList.add('is-tilting');
      if (!raf) raf = requestAnimationFrame(step);
    };
    const leave = () => { tx = 0; ty = 0; active = false; cardEl.classList.remove('is-tilting'); if (!raf) raf = requestAnimationFrame(step); };
    cardEl.addEventListener('pointermove', move);
    cardEl.addEventListener('pointerleave', leave);
    cardEl.addEventListener('pointercancel', leave);
    cardEl.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') leave(); });
  };

  /** Карта с рубашкой и лицом: pk-card (движение) › pk-tilt (наклон) › pk-inner (переворот). */
  const flipCard = (card, opts = {}) => `<div class="pk-card ${opts.flipped ? 'is-flipped' : ''} ${esc(opts.className || '')}" data-rarity="${esc(card.rarity)}">
      <div class="pk-tilt"><div class="pk-inner">
        <div class="pk-face pk-back"><span class="pk-back-glow"></span><span class="pk-mark">R</span><span class="pk-back-rarity">${esc(card.rarity_name || '')}</span></div>
        <div class="pk-face pk-front">${html(card, {comboName: opts.comboName})}<span class="pk-holo"></span><span class="pk-glare"></span><span class="pk-burn"></span></div>
      </div></div>
      <em class="pk-stamp" hidden></em></div>`;
  const stamp = (cardEl, text, tone = 'new') => {
    const s = cardEl.querySelector('.pk-stamp');
    if (!s) return;
    s.textContent = text;
    s.className = `pk-stamp is-${tone}`;
    s.hidden = false;
    fx.springTo(s, [{transform: 'translate(-50%,-50%) scale(2.6) rotate(-18deg)', opacity: 0}, {transform: 'translate(-50%,-50%) scale(1) rotate(-8deg)', opacity: 1}], {stiffness: 320, damping: 18});
  };

  /** Переворот: замах (присел), бросок вверх с поворотом, мягкая посадка. */
  const flip = async (cardEl, withFx = true, o = {}) => {
    if (!cardEl || cardEl.classList.contains('is-flipped')) return;
    const rarity = cardEl.dataset.rarity || 'common';
    const inner = cardEl.querySelector('.pk-inner');
    const rank = RARITY_RANK[rarity] || 0;
    if (withFx) fx.sound.flip();
    if (!fx.reduce() && inner) {
      const spins = o.spins || 0;
      const turn = 180 + spins * 360;
      cardEl.classList.add('is-flipped', 'is-flipping');
      inner.style.transform = 'none';
      // Отдельные translate/scale не мешают transform, которым карту двигают по сцене
      fx.anim(cardEl, [
        {translate: '0 0', scale: '1'},
        {translate: '0 4px', scale: '.94 .9', offset: .12},
        {translate: `0 ${-26 - rank * 8}px`, scale: '1.12', offset: .5},
        {translate: '0 0', scale: '1'},
      ], {duration: 640 + spins * 260, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'none'});
      const s = fx.spring(150, 13);
      await fx.anim(inner, [{transform: 'rotateY(0deg)'}, {transform: `rotateY(${turn}deg)`}], {duration: s.duration + spins * 260, easing: s.easing}).finished;
      inner.getAnimations().forEach(a => a.cancel());
      inner.style.transform = '';
      cardEl.classList.remove('is-flipping');
    } else {
      cardEl.classList.add('is-flipped');
    }
    holo(cardEl);
    if (!withFx) return;
    const [x, y] = fx.center(cardEl);
    const color = RARITY_COLOR[rarity] || '#fff';
    const sparks = RARITY_SPARK[rarity];
    fx.sound.reveal(rarity);
    if (rarity === 'common') {
      fx.burst(x, y, {count: 14, colors: sparks, kind: 'glow', speed: [60, 200], gravity: 60, size: [3, 6], life: [.5, .9]});
    }
    if (rarity === 'rare') {
      fx.ring(x, y, color, 240);
      fx.burst(x, y, {count: 34, colors: sparks, speed: [200, 560], size: [1.6, 3]});
      fx.burst(x, y, {count: 10, colors: sparks, kind: 'glow', speed: [30, 120], gravity: 20, size: [6, 12]});
    }
    if (rarity === 'epic') {
      fx.pillar(x, y, color, 200);
      fx.ring(x, y, color, 300);
      fx.ring(x, y, '#ff8ad8', 220, {delay: 120});
      fx.burst(x, y, {count: 60, colors: sparks, speed: [240, 720], size: [1.6, 3.2]});
      fx.burst(x, y, {count: 16, colors: sparks, kind: 'glow', speed: [30, 160], gravity: 30, size: [8, 16]});
      fx.shake(cardEl.closest('.cc-reveal-inner') || document.body, 7, 380);
      fx.buzz(30);
    }
    if (rarity === 'legendary') {
      fx.flash('#fff4c9', .8, 620);
      fx.pillar(x, y, color, 260);
      fx.ring(x, y, color, 380);
      fx.ring(x, y, '#ffffff', 260, {delay: 140});
      fx.burst(x, y, {count: 90, colors: sparks, speed: [260, 900], size: [1.8, 3.6]});
      fx.burst(x, y, {count: 22, colors: sparks, kind: 'glow', speed: [40, 200], gravity: 30, size: [10, 22]});
      fx.buzz([40, 40, 80]);
    }
  };

  /** Дубль сгорает: огненная кромка снизу вверх, угольки, карта гаснет. */
  const burn = async cardEl => {
    cardEl.classList.add('is-burning');
    fx.sound.burn();
    const r = cardEl.getBoundingClientRect();
    const steps = 8;
    for (let i = 0; i < steps; i++) setTimeout(() => {
      const y = r.bottom - (r.height * i / steps);
      fx.burst(r.left + fx.rand(.1, .9) * r.width, y, {count: 6, colors: ['#ffb23e', '#ff6a2b', '#ffd66e'], kind: 'glow', angle: -Math.PI / 2, cone: 1.2, speed: [40, 140], gravity: -60, size: [2, 4], life: [.6, 1.2]});
    }, i * 110);
    await fx.wait(1000);
    cardEl.classList.add('is-burned');
  };

  /**
   * Легендарная: «выход» как у звёздных карт в спортивных играх.
   * Свет гаснет, карта выезжает в центр, дрожит и набирает свет, взрыв —
   * переворот с двойным вращением, лучи, фонтан золота, плашка по буквам.
   */
  const walkout = async cardEl => {
    const host = cardEl.closest('.cc-reveal') || document.body;
    const slot = cardEl.parentElement;
    slot.classList.add('is-spot-slot');
    const r = cardEl.getBoundingClientRect();
    const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
    const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    const scale = Math.min(2.2, (window.innerHeight * .6) / r.height, (window.innerWidth * .62) / r.width);
    const dim = document.createElement('div');
    dim.className = 'fx-dim';
    host.appendChild(dim);
    fx.anim(dim, [{opacity: 0}, {opacity: 1}], {duration: 500});
    fx.sound.riser(1.5);
    await fx.springTo(cardEl, [{transform: 'none'}, {transform: `translate(${dx}px, ${dy}px) scale(${scale})`}], {stiffness: 90, damping: 15}).finished;
    // Набор силы: дрожь нарастает, свет стягивается к карте
    fx.implode(cx, cy, {count: 70, colors: RARITY_SPARK.legendary, radius: Math.min(420, window.innerWidth * .6)});
    cardEl.classList.add('is-charging');
    if (!fx.reduce()) {
      const frames = Array.from({length: 24}, (_, i) => {
        const k = i / 23, m = i === 23 ? 0 : 1.5 + k * 6;
        return {transform: `translate(${dx + fx.rand(-1, 1) * m}px, ${dy + fx.rand(-1, 1) * m}px) scale(${scale * (1 + k * .06)}) rotate(${fx.rand(-1, 1) * m * .4}deg)`};
      });
      await fx.anim(cardEl, frames, {duration: 1100, easing: 'linear'}).finished;
    }
    // Стоп-кадр перед ударом
    await fx.wait(90);
    cardEl.classList.remove('is-charging');
    fx.sound.boom();
    const stopRays = fx.rays(cx, cy, '#ffd66e', Math.min(900, window.innerWidth * 1.5), host);
    await flip(cardEl, true, {spins: 1});
    fx.fountain(cx, cy + r.height * scale * .45, RARITY_SPARK.legendary, 1600);
    const banner = document.createElement('div');
    banner.className = 'fx-banner';
    banner.innerHTML = [...'Легендарная!'].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join('');
    fx.getLayer().appendChild(banner);
    await fx.wait(2200);
    stopRays();
    fx.anim(banner, [{opacity: 1}, {opacity: 0}], {duration: 300}).finished.then(() => banner.remove());
    fx.anim(dim, [{opacity: 1}, {opacity: 0}], {duration: 400}).finished.then(() => dim.remove());
    await fx.springTo(cardEl, [{transform: `translate(${dx}px, ${dy}px) scale(${scale})`}, {transform: 'none'}], {stiffness: 140, damping: 18}).finished;
    cardEl.getAnimations().forEach(a => a.cancel());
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
    const [mx, my] = [window.innerWidth / 2, window.innerHeight / 2 - 70];
    const stop = fx.rays(mx, my, '#ffd66e', Math.min(900, window.innerWidth * 1.5), root);
    const stopDust = fx.ambient(['#ffe9b0', '#fff4c9']);
    fx.flash('#fff4c9', .75);
    fx.sound.fanfare();
    fx.buzz([30, 60, 30, 60, 90]);
    fx.springTo(medal, [{transform: 'scale(.1) rotate(-40deg)', opacity: 0}, {transform: 'scale(1) rotate(0)', opacity: 1}], {stiffness: 160, damping: 11});
    setTimeout(() => { fx.burst(mx, my, {count: 70, colors: RARITY_SPARK.legendary, speed: [260, 820]}); fx.ring(mx, my, '#ffd66e', 360); }, 160);
    fx.confetti(140);
    fx.fireworks(6);
    setTimeout(() => fx.confetti(80), 1400);
    const close = () => { stop(); stopDust(); fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: 240}).finished.then(() => { root.remove(); resolve(); }); };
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
    root.innerHTML = `<div class="fx-stake-plate" aria-hidden="true"></div><div class="fx-stake-card">${flipCard(card, {flipped: true})}</div>
      <div class="fx-stake-text" role="status"><b>Карта на кону</b><span>Выиграете — заберёте карту соперника. Проиграете — эта уйдёт ему.</span></div>`;
    document.body.appendChild(root);
    const cardEl = root.querySelector('.fx-stake-card');
    const text = root.querySelector('.fx-stake-text');
    const plate = root.querySelector('.fx-stake-plate');
    const color = RARITY_COLOR[card.rarity] || '#ffd66e';
    (async () => {
      fx.sound.whoosh();
      await fx.springTo(cardEl, [{transform: 'translateY(60vh) scale(.5) rotate(-18deg)', opacity: 0}, {transform: 'translateY(-34px) scale(1.14) rotate(3deg)', opacity: 1}], {stiffness: 120, damping: 14}).finished;
      fx.implode(...fx.center(cardEl), {count: 24, colors: RARITY_SPARK[card.rarity] || RARITY_SPARK.common, radius: 180});
      fx.sound.charge(.45);
      await fx.wait(380);
      await fx.anim(cardEl, [{transform: 'translateY(-34px) scale(1.14) rotate(3deg)'}, {transform: 'translateY(0) scale(.96,1.02) rotate(0)', offset: .85}, {transform: 'translateY(0) scale(1)'}], {duration: 190, easing: 'cubic-bezier(.6,0,.9,.4)'}).finished;
      const r = cardEl.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.bottom - 6;
      fx.sound.thud();
      fx.buzz(35);
      fx.ring(x, y, color, 340);
      fx.ring(x, y, '#ffd66e', 220, {delay: 90});
      fx.burst(x, y, {count: 22, kind: 'coin', speed: [260, 560], angle: -Math.PI / 2, cone: 2.4, gravity: 900, drag: .985, size: [6, 9], life: [1, 1.5]});
      fx.burst(x, y, {count: 30, colors: ['#ffd66e', '#fff4c9'], angle: -Math.PI / 2, cone: 2.8, speed: [200, 520]});
      fx.shake(root, 10, 360);
      plate.classList.add('is-hit');
      text.classList.add('is-shown');
      await fx.wait(1350);
      await fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: 260}).finished;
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
      fx.springTo(left, [{transform: 'translateX(-70vw) rotate(-24deg)', opacity: 0}, {transform: 'translateX(18px) rotate(-5deg)', opacity: 1}], {stiffness: 140, damping: 16});
      await fx.springTo(right, [{transform: 'translateX(70vw) rotate(24deg)', opacity: 0}, {transform: 'translateX(-18px) rotate(5deg)', opacity: 1}], {stiffness: 140, damping: 16}).finished;
      const [x, y] = fx.center(vs);
      fx.sound.clash();
      fx.buzz(40);
      fx.flash('#ffd9a0', .5);
      fx.ring(x, y, '#ff9a3d', 260);
      fx.burst(x, y, {count: 60, colors: ['#fff4c9', '#ffd66e', '#ff8a3d', '#ffffff'], speed: [300, 900], size: [1.6, 3.2]});
      fx.shake(root.querySelector('.fx-duel-row'), 12, 420);
      fx.springTo(vs, [{transform: 'scale(3.2) rotate(-12deg)', opacity: 0}, {transform: 'scale(1) rotate(0)', opacity: 1}], {stiffness: 300, damping: 15});
      fx.springTo(left, [{transform: 'translateX(18px) rotate(-5deg)'}, {transform: 'none'}], {stiffness: 220, damping: 12});
      fx.springTo(right, [{transform: 'translateX(-18px) rotate(5deg)'}, {transform: 'none'}], {stiffness: 220, damping: 12});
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
      await fx.springTo(el, [{transform: 'translate(-50%,-50%) scale(.3)', opacity: 0}, {transform: 'translate(-50%,-50%) scale(1)', opacity: 1}], {stiffness: 260, damping: 16}).finished;
      const [x, y] = fx.center(cardEl);
      if (improved) {
        fx.sound.luck();
        stop = fx.rays(x, y, '#ffd66e', 300);
        fx.ring(x, y, '#3ce0a0', 260);
        fx.burst(x, y, {count: 44, colors: ['#3ce0a0', '#ffd66e', '#ffffff'], speed: [200, 600], size: [1.6, 3]});
        fx.burst(x, y, {count: 12, colors: ['#3ce0a0', '#ffd66e'], kind: 'glow', speed: [30, 120], gravity: 20, size: [6, 12]});
        if (anchor) fx.burst(...fx.center(anchor), {count: 30, colors: ['#3ce0a0', '#ffffff'], kind: 'glow', speed: [60, 260], gravity: -40, size: [3, 6]});
      } else if (fired) {
        fx.sound.flip();
        fx.ring(x, y, '#d7ded9', 200);
        fx.burst(x, y, {count: 10, colors: ['#ffffff', '#d7ded9'], kind: 'glow', speed: [40, 140], gravity: 40, size: [3, 6]});
      } else {
        fx.sound.fizzle();
        fx.shake(cardEl, 6, 420);
        fx.burst(x, y + 20, {count: 8, colors: ['#8c9690'], kind: 'glow', angle: -Math.PI / 2, cone: .8, speed: [20, 60], gravity: -20, size: [6, 10], alpha: .5});
      }
      await fx.wait(improved ? 1700 : 1400);
      stop?.();
      await fx.anim(el, [{transform: 'translate(-50%,-50%) scale(1)', opacity: 1}, {transform: 'translate(-50%,-95%) scale(.85)', opacity: 0}], {duration: 380, easing: 'ease-in'}).finished;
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
    if (otherEl) {
      const [x, y] = fx.center(otherEl);
      otherEl.classList.add('is-charging');
      fx.implode(x, y, {count: 22, colors: RARITY_SPARK[otherEl.dataset.rarity] || RARITY_SPARK.common, radius: 130});
      fx.sound.charge(.4);
      await fx.wait(450);
      otherEl.classList.remove('is-charging');
      await flip(otherEl);
    }
    await fx.wait(320);
    if (status === 'won') {
      mineEl?.classList.add('is-won-card');
      if (otherEl && burned) {
        stamp(otherEl, 'Дубль', 'dup');
        await burn(otherEl);
      } else if (otherEl) {
        stamp(otherEl, 'Ваша!', 'win');
        const [x, y] = fx.center(otherEl);
        fx.ring(x, y, '#ffd66e', 280);
        fx.burst(x, y, {count: 50, colors: ['#ffd66e', '#fff4c9', '#3ce0a0', '#ffffff'], speed: [220, 640]});
        fx.springTo(otherEl, [{transform: 'scale(1.2)'}, {transform: 'none'}], {stiffness: 240, damping: 12, fill: 'none'});
      }
      fx.sound.win();
      fx.buzz([25, 40, 25]);
      fx.confetti(90);
    } else if (status === 'lost') {
      if (mineEl) {
        fx.shake(mineEl, 8, 480);
        fx.sound.lose();
        await fx.wait(380);
        mineEl.classList.add('is-lost-card');
        stamp(mineEl, 'Ушла', 'lost');
        if (otherEl && !fx.reduce()) {
          const [mx, my] = fx.center(mineEl);
          const [ox, oy] = fx.center(otherEl);
          fx.anim(mineEl, [{transform: 'none', opacity: 1}, {transform: `translate(${(ox - mx) * .35}px, ${(oy - my) * .35}px) rotate(8deg) scale(.9)`, opacity: .55}], {duration: 900, easing: 'cubic-bezier(.4,0,.2,1)'});
        }
      }
    } else if (mineEl) {
      stamp(mineEl, 'Вернулась', 'back');
      if (otherEl) stamp(otherEl, 'Вернулась', 'back');
      const [x, y] = fx.center(mineEl);
      fx.ring(x, y, '#d7ded9', 200);
      fx.sound.reveal('common');
    }
    await fx.wait(900);
  };

  /**
   * Открытие пака.
   * 1) Пак въезжает, парит и наклоняется за курсором; фольга переливается.
   * 2) Игрок проводит по линии отрыва (или нажимает) — линия загорается.
   * 3) Шов светится цветом лучшей карты в паке (намёк на редкость), пак дрожит
   *    всё сильнее, звук нарастает. Стоп-кадр — взрыв, верх пака улетает.
   * 4) Карты выходят из пака веером, рубашкой вверх, от слабой к сильной.
   * 5) Переворот: эффект растёт с редкостью; легендарная — отдельный «выход».
   */
  const openPack = async (button, options = {}) => {
    button.disabled = true;
    const reduced = fx.reduce();
    const root = document.createElement('div');
    root.className = 'cc-reveal pk-stage';
    root.innerHTML = `<div class="pk-vignette" aria-hidden="true"></div><div class="cc-reveal-inner" role="dialog" aria-modal="true" aria-label="Открытие пака">
      <div class="pk-pack-wrap">
        <div class="pk-pack" role="button" tabindex="0" aria-label="Открыть пак">
          <span class="pk-pack-glow" aria-hidden="true"></span>
          <span class="pk-pack-body" aria-hidden="true"><span class="pk-foil"></span><span class="pk-mark">R</span><b>Пак недели</b><small>Карты героев</small></span>
          <span class="pk-pack-top" aria-hidden="true"><span class="pk-tear-line"></span><span class="pk-tear-fill"></span><span class="pk-tear-dot"></span></span>
          <span class="pk-seam" aria-hidden="true"></span>
        </div>
      </div>
      <p class="pk-hint">Проведите по линии, чтобы открыть</p>
      <h2 class="pk-title" aria-live="polite"></h2>
      <div class="cc-reveal-row pk-row"></div>
      <div class="pk-actions"><button class="cl-btn" type="button" data-reveal-all hidden>Открыть все</button><button class="cl-btn is-primary" type="button" data-reveal-close hidden>Забрать</button></div>
    </div>`;
    document.body.appendChild(root);
    const stageInner = root.querySelector('.cc-reveal-inner');
    const wrap = root.querySelector('.pk-pack-wrap');
    const pack = root.querySelector('.pk-pack');
    const top = root.querySelector('.pk-pack-top');
    const fill = root.querySelector('.pk-tear-fill');
    const dot = root.querySelector('.pk-tear-dot');
    const hint = root.querySelector('.pk-hint');
    const title = root.querySelector('.pk-title');
    const row = root.querySelector('.pk-row');
    const allBtn = root.querySelector('[data-reveal-all]');
    const closeBtn = root.querySelector('[data-reveal-close]');

    // Запрос идёт сразу, пока пак въезжает и игрок рвёт его
    const started = Date.now();
    const dataPromise = request('/api/hero_cards.php', {method: 'POST', body: JSON.stringify({action: 'open_pack'})}).then(d => ({d}), e => ({e}));

    fx.anim(root, [{opacity: 0}, {opacity: 1}], {duration: 260});
    const stopDust = fx.ambient();
    fx.sound.enter();
    await fx.springTo(wrap, [{transform: 'translateY(70vh) rotate(-14deg) scale(.6)', opacity: 0}, {transform: 'none', opacity: 1}], {stiffness: 110, damping: 13}).finished;
    wrap.classList.add('is-floating');
    hint.classList.add('is-shown');

    // Наклон пака за курсором/пальцем + перелив фольги
    let tiltRaf = 0, tx = 0, ty = 0, cx = 0, cy = 0;
    const tiltStep = () => {
      cx += (tx - cx) * .12; cy += (ty - cy) * .12;
      pack.style.setProperty('--rx', `${cy.toFixed(2)}deg`);
      pack.style.setProperty('--ry', `${cx.toFixed(2)}deg`);
      pack.style.setProperty('--mx', `${(50 + cx * 2.4).toFixed(1)}%`);
      pack.style.setProperty('--my', `${(50 - cy * 2.4).toFixed(1)}%`);
      tiltRaf = (Math.abs(tx - cx) > .05 || Math.abs(ty - cy) > .05) ? requestAnimationFrame(tiltStep) : 0;
    };
    const onTilt = e => {
      if (reduced) return;
      const r = pack.getBoundingClientRect();
      tx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width * 1.5))) * 16;
      ty = Math.max(-1, Math.min(1, ((r.top + r.height / 2) - e.clientY) / (r.height * 1.5))) * 16;
      if (!tiltRaf) tiltRaf = requestAnimationFrame(tiltStep);
    };
    root.addEventListener('pointermove', onTilt);

    // Отрыв: провести по линии слева направо (или просто нажать)
    await new Promise(resolve => {
      let dragging = false, startX = 0, progress = 0, done = false, lastTick = 0;
      const setProgress = p => {
        progress = Math.max(progress, Math.min(1, p));
        fill.style.transform = `scaleX(${progress})`;
        dot.style.left = `${progress * 100}%`;
        if (progress - lastTick > .08) { lastTick = progress; fx.sound.tick(progress); }
      };
      const sparkAt = () => {
        const r = top.getBoundingClientRect();
        fx.burst(r.left + r.width * progress, r.top + r.height * .72, {count: 4, colors: ['#fff4c9', '#ffd66e'], speed: [80, 240], gravity: 500, size: [1.4, 2.4], life: [.3, .6]});
      };
      const finish = () => {
        if (done) return; done = true;
        cleanup();
        resolve();
      };
      const autoTear = () => {
        if (done) return;
        const t0 = performance.now(), from = progress;
        const run = now => {
          const k = Math.min(1, (now - t0) / (reduced ? 1 : 420));
          setProgress(from + (1 - from) * (1 - Math.pow(1 - k, 3)));
          sparkAt();
          if (k < 1) requestAnimationFrame(run); else finish();
        };
        requestAnimationFrame(run);
      };
      const down = e => { dragging = true; startX = e.clientX; pack.setPointerCapture?.(e.pointerId); };
      const move = e => {
        if (!dragging) return;
        const r = top.getBoundingClientRect();
        if (Math.abs(e.clientX - startX) > 6) {
          setProgress((e.clientX - r.left) / r.width);
          sparkAt();
          if (progress >= .92) finish();
        }
      };
      const up = e => {
        if (!dragging) return;
        dragging = false;
        if (Math.abs(e.clientX - startX) <= 6 || progress >= .55) autoTear();
      };
      const key = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); autoTear(); } };
      const cleanup = () => {
        pack.removeEventListener('pointerdown', down);
        pack.removeEventListener('pointermove', move);
        pack.removeEventListener('pointerup', up);
        pack.removeEventListener('keydown', key);
      };
      pack.addEventListener('pointerdown', down);
      pack.addEventListener('pointermove', move);
      pack.addEventListener('pointerup', up);
      pack.addEventListener('keydown', key);
      pack.focus({preventScroll: true});
    });
    fx.sound.tear();
    fx.buzz(15);
    hint.classList.remove('is-shown');

    const {d: data, e: error} = await dataPromise;
    if (error) {
      stopDust();
      root.remove();
      button.disabled = false;
      window.PokerUI?.toast(error.message, 'error');
      return;
    }
    await fx.wait(Math.max(0, 500 - (Date.now() - started)));
    const cards = [...(data.cards || [])].sort((a, b) => (RARITY_RANK[a.rarity] || 0) - (RARITY_RANK[b.rarity] || 0));
    const fresh = cards.filter(card => card.is_new).length;
    const best = cards.length ? cards[cards.length - 1].rarity : 'common';
    const bestRank = RARITY_RANK[best] || 0;
    const tease = RARITY_COLOR[best];

    // Намёк на редкость: шов светится цветом лучшей карты, пак дрожит всё сильнее
    root.removeEventListener('pointermove', onTilt);
    wrap.classList.remove('is-floating');
    pack.style.setProperty('--tease', tease);
    pack.classList.add('is-teasing');
    const [px, py] = fx.center(pack);
    const chargeMs = 650 + bestRank * 300;
    fx.sound.riser(chargeMs / 1000 + .1);
    if (!reduced) {
      fx.implode(px, py, {count: 18 + bestRank * 18, colors: RARITY_SPARK[best], radius: 200 + bestRank * 40});
      const n = 26;
      const frames = Array.from({length: n + 1}, (_, i) => {
        const k = i / n, m = i === n ? 0 : (1 + k * (3 + bestRank * 2.5));
        return {transform: `translate(${fx.rand(-1, 1) * m}px, ${fx.rand(-1, 1) * m}px) rotate(${fx.rand(-1, 1) * m * .5}deg) scale(${1 + k * .07})`};
      });
      await fx.anim(pack, frames, {duration: chargeMs, easing: 'linear'}).finished;
    }
    // Стоп-кадр, затем взрыв
    await fx.wait(90);
    fx.sound.boom();
    fx.buzz([30, 20, 50]);
    fx.flash(tease, .75 + bestRank * .05, 520);
    fx.ring(px, py, tease, 320 + bestRank * 60);
    fx.ring(px, py, '#ffffff', 220, {delay: 100});
    const stopRays = fx.rays(px, py, tease, Math.min(720, window.innerWidth * 1.3), root);
    fx.burst(px, py - 40, {count: 70 + bestRank * 25, colors: [...RARITY_SPARK[best], '#ffd66e'], speed: [260, 820], size: [1.6, 3.2]});
    fx.burst(px, py, {count: 14, colors: RARITY_SPARK[best], kind: 'glow', speed: [40, 180], gravity: 30, size: [10, 22]});
    fx.shake(stageInner, 12, 420);
    fx.anim(top, [{transform: 'none', opacity: 1}, {transform: `translate(${fx.rand(60, 120)}px, -240px) rotate(${fx.rand(50, 90)}deg)`, opacity: 0}], {duration: 700, easing: 'cubic-bezier(.2,.6,.3,1)'});
    const body = root.querySelector('.pk-pack-body');
    const seam = root.querySelector('.pk-seam');
    fx.anim(seam, [{opacity: 1}, {opacity: 0}], {duration: 300});

    // Карты выходят из пака веером, рубашкой вверх
    row.innerHTML = cards.map((card, i) => `<div class="pk-slot" style="--i:${i};--n:${cards.length}">${flipCard(card)}</div>`).join('');
    const els = [...row.querySelectorAll('.pk-card')];
    els.forEach((el, i) => { el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', `Открыть карту ${i + 1}: ${cards[i].rarity_name || ''}`); });
    const fan = window.innerWidth > 720 && cards.length <= 6;
    row.classList.toggle('is-fan', fan);
    if (fan) row.querySelectorAll('.pk-slot').forEach((slot, i) => {
      const d = i - (cards.length - 1) / 2;
      slot.style.setProperty('--fr', `${d * 3.5}deg`);
      slot.style.setProperty('--fy', `${Math.abs(d) * Math.abs(d) * 5}px`);
    });
    title.textContent = '';
    await Promise.all(els.map((el, i) => {
      const [cx2, cy2] = fx.center(el);
      const mid = (els.length - 1) / 2;
      setTimeout(() => fx.sound.deal(0), i * 90);
      return fx.springTo(el, [
        {transform: `translate(${px - cx2}px, ${py - cy2}px) scale(.55) rotate(${(i - mid) * 4}deg)`, opacity: 0},
        {transform: 'none', opacity: 1},
      ], {stiffness: 150, damping: 15, delay: 120 + i * 90, fill: 'backwards'}).finished;
    }).concat(fx.anim(body, [{transform: 'none', opacity: 1}, {transform: 'translateY(90px) scale(.8)', opacity: 0}], {duration: 520, easing: 'cubic-bezier(.4,0,.6,1)'}).finished));
    root.querySelector('.pk-pack-wrap').hidden = true;
    stopRays();
    title.textContent = 'Нажмите на карту, чтобы открыть';
    fx.anim(title, [{opacity: 0, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}], {duration: 300});
    allBtn.hidden = false;
    els.forEach(el => el.classList.add('is-ready'));
    els[0]?.focus({preventScroll: true});

    let opened = 0, busy = false;
    const finish = async () => {
      allBtn.hidden = true;
      title.textContent = fresh ? `Новых карт: ${fresh}` : 'Все карты уже были в коллекции';
      fx.springTo(title, [{transform: 'scale(.6)', opacity: 0}, {transform: 'scale(1)', opacity: 1}], {stiffness: 260, damping: 14});
      closeBtn.hidden = false;
      fx.springTo(closeBtn, [{transform: 'translateY(16px) scale(.9)', opacity: 0}, {transform: 'none', opacity: 1}], {stiffness: 220, damping: 16});
      closeBtn.focus();
      if (data.collector) {
        await fx.wait(700);
        await celebrate('Коллекционер РефСейл', 'Коллекция собрана! Титул, золотая рамка и эффект ника уже ваши.');
      }
    };
    const reveal = async (el, quick = false) => {
      if (el.classList.contains('is-flipped')) return;
      const card = cards[els.indexOf(el)];
      el.classList.remove('is-ready');
      const rank = RARITY_RANK[card.rarity] || 0;
      if (card.rarity === 'legendary') {
        await walkout(el);
      } else {
        // Редкие и эпические — короткий набор силы перед переворотом
        if (rank >= 1 && !quick && !reduced) {
          el.classList.add('is-charging');
          fx.sound.charge(rank === 2 ? .55 : .3);
          fx.implode(...fx.center(el), {count: rank * 14, colors: RARITY_SPARK[card.rarity], radius: 120 + rank * 30, life: [.4, .7]});
          await fx.wait(rank === 2 ? 520 : 280);
          el.classList.remove('is-charging');
        }
        await flip(el);
      }
      await fx.wait(120);
      if (card.is_new) { stamp(el, 'Новая', 'new'); fx.sound.fresh(); fx.ring(...fx.center(el), '#3ce0a0', 170); }
      else { stamp(el, 'Дубль', 'dup'); await burn(el); }
      opened += 1;
      if (opened === els.length) finish();
    };
    let wantAll = false;
    const runAll = async () => {
      busy = true;
      allBtn.disabled = true;
      for (const el of els) {
        if (el.classList.contains('is-flipped')) continue;
        // Обычные — быстро, редкие сохраняют свой момент, легендарная — всегда полностью
        await reveal(el, cards[els.indexOf(el)].rarity === 'common');
        await fx.wait(160);
      }
      busy = false;
    };
    const onCard = async el => {
      if (busy) return;
      busy = true;
      await reveal(el);
      busy = false;
      if (wantAll) runAll();
    };
    els.forEach(el => {
      el.addEventListener('click', () => onCard(el));
      el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onCard(el); } });
      el.addEventListener('pointerenter', () => { if (!el.classList.contains('is-flipped')) fx.sound.hover(); });
    });
    // Нажали, пока карта ещё открывается, — остальные откроются сразу после неё
    allBtn.addEventListener('click', () => {
      if (wantAll) return;
      wantAll = true;
      allBtn.disabled = true;
      if (!busy) runAll();
    });
    const close = () => { stopDust(); };
    const done = options.done
      ? () => { close(); fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: 220}).finished.then(() => root.remove()); button.disabled = false; options.done(); }
      : () => { close(); window.PokerUI?.flashNext?.(fresh ? `В коллекции +${fresh}` : 'Все карты пака уже были в коллекции', 'success'); location.reload(); };
    closeBtn.addEventListener('click', done);
  };

  window.PokerCards = {html, back, pick, request, fx, flipCard, flip, stamp, burn, stake, duel, luck, result, celebrate, openPack, holo, walkout};

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('[data-pack-open]')?.addEventListener('click', event => openPack(event.currentTarget));
  });
})();
