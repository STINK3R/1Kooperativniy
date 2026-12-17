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
    // Темп сцены: нажатие по сцене ускоряет текущую последовательность (идущие анимации тоже)
    let speed = 1;
    const running = new Set();
    const setSpeed = v => {
      speed = v;
      running.forEach(a => { try { if (a.updatePlaybackRate) a.updatePlaybackRate(v); else a.playbackRate = v; } catch (_) { /* уже закончилась */ } });
    };
    const getSpeed = () => speed;
    /** Пауза в темпе сцены: при ускорении сокращается и уже идущая. */
    const wait = ms => new Promise(resolve => {
      if (reduce()) { setTimeout(resolve, Math.min(ms, 120)); return; }
      let left = ms, prev = performance.now();
      const step = now => { left -= (now - prev) * speed; prev = now; if (left <= 0) resolve(); else requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    /**
     * Пауза для чтения: идёт по реальным часам. В отличие от wait() не
     * сокращается в режиме «Уменьшить движение» — текст всё равно нужно успеть прочитать.
     */
    const hold = ms => new Promise(resolve => setTimeout(resolve, ms));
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
      if (speed !== 1) a.playbackRate = speed;
      running.add(a);
      const finished = a.finished.catch(() => {}).then(() => { running.delete(a); });
      return {finished, raw: a};
    };

    /* Пружина: считаем затухающие колебания и отдаём их как CSS linear(). */
    const linearOk = typeof CSS !== 'undefined' && CSS.supports?.('animation-timing-function', 'linear(0, 1)');
    const springCache = new Map();
    const spring = (stiffness = 180, damping = 16) => {
      const key = stiffness.toFixed(2) + ':' + damping.toFixed(2);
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
    /**
     * Анимация с пружиной. Как в iOS: {duration, bounce} — время отклика и упругость
     * (0 — без отскока, 0.15–0.25 — едва заметный, «дорогой»); либо stiffness/damping.
     */
    const springTo = (el, frames, o = {}) => {
      let {stiffness = 180, damping = 16} = o;
      if (o.duration) {
        stiffness = Math.pow(2 * Math.PI / o.duration, 2);
        damping = 4 * Math.PI * (1 - (o.bounce ?? .15)) / o.duration;
      }
      const sp = spring(stiffness, damping);
      return anim(el, frames, {duration: reduce() ? 1 : sp.duration, easing: sp.easing, delay: reduce() ? 0 : (o.delay || 0), fill: o.fill || 'forwards'});
    };
    /** Нарастающее покачивание: плавная синусоида, а не дёрганый шум. */
    const wobble = (el, {duration = 1200, amp = [.4, 4], freq = [3, 9], base = '', scale = [1, 1.04], fill = 'none'} = {}) => {
      if (reduce() || !el) return {finished: Promise.resolve()};
      const n = Math.max(30, Math.round(duration / 16));
      let phase = 0;
      const frames = [];
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        phase += 2 * Math.PI * (freq[0] + (freq[1] - freq[0]) * k * k) * (duration / 1000) / n;
        const a = i === n ? 0 : amp[0] + (amp[1] - amp[0]) * k * k;
        const sc = scale[0] + (scale[1] - scale[0]) * k;
        frames.push({transform: `${base} translate(${(Math.sin(phase * 1.3) * a * .7).toFixed(2)}px, ${(Math.cos(phase * .9) * a * .35).toFixed(2)}px) rotate(${(Math.sin(phase) * a * .7).toFixed(2)}deg) scale(${sc.toFixed(3)})`});
      }
      return anim(el, frames, {duration, easing: 'linear', fill});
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
      // Короткий #rgb → #rrggbb, иначе прозрачность дописать нельзя
      const hex = /^#([0-9a-f]{3})$/i.test(color) ? '#' + color.slice(1).split('').map(ch => ch + ch).join('') : color;
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(.18, hex);
      grad.addColorStop(.5, hex + '55');
      grad.addColorStop(1, hex + '00');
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
      // Мягкий подсвет: слабее и с плавным нарастанием — без ощущения мигания
      anim(f, [{opacity: 0}, {opacity: strength * .55, offset: .3}, {opacity: 0}], {duration: Math.max(duration, 1000), easing: 'cubic-bezier(.4,0,.2,1)'}).finished.then(() => f.remove());
    };
    /** Лучи за предметом: крутятся, пока их не убрать. */
    const rays = (x, y, color = '#ffd66e', size = 560, host = getLayer(), z = null) => {
      const el = document.createElement('i');
      el.className = 'fx-rays';
      if (z !== null) el.style.zIndex = String(z);
      // Ставим по углу, а не сдвигом: иначе вращение крутит лучи вокруг смещённой точки
      el.style.cssText += `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;--fx-ray:${color}`;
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
    return {reduce, wait, hold, setSpeed, getSpeed, center, anim, spring, springTo, wobble, burst, implode, ambient, fountain, ring, flash, rays, pillar, confetti, fireworks, shake, buzz, sound, getLayer, rand};
  })();

  const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
  const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
  const EASE_TURN = 'cubic-bezier(0.65, 0, 0.35, 1)';

  /**
   * Голограмма: наклон и блик за пальцем/курсором (как у коллекционных карт).
   * Значения пишутся прямо в элементы, которые двигаются, — без пересчёта стилей у соседей.
   */
  const holo = cardEl => {
    if (!cardEl || cardEl.dataset.holo) return;
    cardEl.dataset.holo = '1';
    const tilt = cardEl.querySelector('.pk-tilt');
    const shine = cardEl.querySelector('.pk-holo');
    const glare = cardEl.querySelector('.pk-glare');
    let tx = 0, ty = 0, cx = 0, cy = 0, tmx = 50, tmy = 50, mx = 50, my = 50, raf = 0, active = false;
    const step = () => {
      cx += (tx - cx) * .1; cy += (ty - cy) * .1;
      mx += (tmx - mx) * .14; my += (tmy - my) * .14;
      tilt.style.transform = `rotateX(${cy.toFixed(2)}deg) rotateY(${cx.toFixed(2)}deg)`;
      if (shine) shine.style.backgroundPosition = `${mx.toFixed(1)}% ${my.toFixed(1)}%, 0 0`;
      if (glare) { glare.style.setProperty('--gx', `${mx.toFixed(1)}%`); glare.style.setProperty('--gy', `${my.toFixed(1)}%`); }
      const moving = Math.abs(tx - cx) > .03 || Math.abs(ty - cy) > .03 || Math.abs(tmx - mx) > .1 || Math.abs(tmy - my) > .1;
      raf = (active || moving) ? requestAnimationFrame(step) : 0;
      if (!raf && !active) tilt.style.transform = '';
    };
    const move = e => {
      if (!cardEl.classList.contains('is-flipped') || cardEl.classList.contains('is-flipping') || fx.reduce()) return;
      const r = cardEl.getBoundingClientRect();
      const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      tmx = px * 100; tmy = py * 100;
      tx = (px - .5) * 20; ty = (.5 - py) * 20;
      active = true;
      cardEl.classList.add('is-tilting');
      if (!raf) raf = requestAnimationFrame(step);
    };
    const leave = () => { tx = 0; ty = 0; tmx = 50; tmy = 50; active = false; cardEl.classList.remove('is-tilting'); if (!raf) raf = requestAnimationFrame(step); };
    cardEl.addEventListener('pointermove', move);
    cardEl.addEventListener('pointerleave', leave);
    cardEl.addEventListener('pointercancel', leave);
    cardEl.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') leave(); });
  };

  /** Карта с рубашкой и лицом: pk-card (движение) › pk-tilt (наклон) › pk-inner (переворот). */
  const flipCard = (card, opts = {}) => `<div class="pk-card ${opts.flipped ? 'is-flipped' : ''} ${esc(opts.className || '')}" data-rarity="${esc(card.rarity)}">
      <div class="pk-shadow" aria-hidden="true"></div>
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
    fx.anim(s, [
      {transform: 'translate(-50%,-50%) scale(1.22) rotate(-11deg)', opacity: 0, filter: 'blur(3px)'},
      {transform: 'translate(-50%,-50%) scale(1) rotate(-8deg)', opacity: 1, filter: 'blur(0)'},
    ], {duration: 750, easing: EASE_OUT});
  };

  /** Удар света в момент, когда лицо карты повернулось к игроку. Сила — по редкости. */
  const impact = (cardEl, rarity) => {
    const [x, y] = fx.center(cardEl);
    const color = RARITY_COLOR[rarity] || '#fff';
    const sparks = RARITY_SPARK[rarity] || RARITY_SPARK.common;
    fx.sound.reveal(rarity);
    if (rarity === 'common') {
      fx.ring(x, y, '#ffffff', 190, {duration: 900});
      fx.burst(x, y, {count: 16, colors: sparks, kind: 'glow', speed: [40, 150], gravity: -30, drag: .95, size: [3, 6], life: [.9, 1.5]});
    }
    if (rarity === 'rare') {
      fx.ring(x, y, color, 260, {duration: 1000});
      fx.burst(x, y, {count: 34, colors: sparks, speed: [160, 420], drag: .94, gravity: 180, size: [1.5, 2.8], life: [.8, 1.4]});
      fx.burst(x, y, {count: 14, colors: sparks, kind: 'glow', speed: [30, 110], gravity: -30, size: [5, 10], life: [1.2, 2]});
    }
    if (rarity === 'epic') {
      fx.pillar(x, y, color, 220);
      fx.ring(x, y, color, 320, {duration: 1100});
      fx.ring(x, y, '#ff8ad8', 240, {delay: 160, duration: 1100});
      fx.burst(x, y, {count: 56, colors: sparks, speed: [180, 560], drag: .94, gravity: 200, size: [1.5, 3], life: [.9, 1.6]});
      fx.burst(x, y, {count: 20, colors: sparks, kind: 'glow', speed: [30, 140], gravity: -40, size: [7, 14], life: [1.4, 2.4]});
      fx.shake(cardEl.closest('.pk-spot, .cc-reveal-inner') || cardEl, 5, 420);
      fx.buzz(30);
    }
    if (rarity === 'legendary') {
      fx.flash('#fff4c9', .7, 1100);
      fx.pillar(x, y, color, 280);
      fx.ring(x, y, color, 420, {duration: 1300});
      fx.ring(x, y, '#ffffff', 280, {delay: 180, duration: 1200});
      fx.burst(x, y, {count: 90, colors: sparks, speed: [200, 720], drag: .94, gravity: 220, size: [1.6, 3.4], life: [1, 1.8]});
      fx.burst(x, y, {count: 26, colors: sparks, kind: 'glow', speed: [40, 180], gravity: -50, size: [9, 20], life: [1.6, 2.8]});
      fx.buzz([40, 40, 80]);
    }
  };

  /**
   * Переворот: подъём к игроку с лёгким наклоном, поворот с мягким перелётом
   * и посадка. Эффект редкости — ровно в момент, когда показывается лицо.
   */
  const flip = async (cardEl, withFx = true, o = {}) => {
    if (!cardEl || cardEl.classList.contains('is-flipped')) return;
    const rarity = cardEl.dataset.rarity || 'common';
    const inner = cardEl.querySelector('.pk-inner');
    const rank = RARITY_RANK[rarity] || 0;
    if (fx.reduce() || !inner) {
      cardEl.classList.add('is-flipped');
      holo(cardEl);
      if (withFx) fx.sound.reveal(rarity);
      return;
    }
    const spins = o.spins || 0;
    const turn = 180 + spins * 360;
    const dur = (o.duration || (820 + rank * 110)) + spins * 800;
    if (withFx) fx.sound.flip();
    cardEl.classList.add('is-flipped', 'is-flipping');
    inner.style.transform = 'none';
    // Подъём и посадка — отдельными translate/scale: transform занят движением по сцене
    fx.anim(cardEl, [
      {translate: '0 0', scale: '1'},
      {translate: `0 ${-20 - rank * 6}px`, scale: `${1.07 + rank * .02}`, offset: .45},
      {translate: '0 0', scale: '1'},
    ], {duration: dur, easing: EASE_IN_OUT, fill: 'none'});
    const shadow = cardEl.querySelector('.pk-shadow');
    if (shadow) fx.anim(shadow, [{opacity: .55, transform: 'scale(1)'}, {opacity: .25, transform: 'scale(1.25) translateY(18px)', offset: .45}, {opacity: .55, transform: 'scale(1)'}], {duration: dur, easing: EASE_IN_OUT, fill: 'none'});
    const turning = fx.anim(inner, [
      {transform: 'rotateY(0deg) rotateX(0deg)'},
      {transform: `rotateY(${turn * .5}deg) rotateX(7deg)`, offset: .48},
      {transform: `rotateY(${turn + 10}deg) rotateX(-2deg)`, offset: .84},
      {transform: `rotateY(${turn}deg) rotateX(0deg)`},
    ], {duration: dur, easing: EASE_TURN});
    if (withFx) fx.wait(dur * (spins ? .62 : .44)).then(() => impact(cardEl, rarity));
    await turning.finished;
    inner.getAnimations().forEach(a => a.cancel());
    inner.style.transform = '';
    cardEl.classList.remove('is-flipping');
    holo(cardEl);
  };

  /** Дубль сгорает: огненная кромка медленно идёт снизу вверх, угольки, карта гаснет. */
  const burn = async (cardEl, quick = false) => {
    cardEl.classList.toggle('is-quick-burn', quick);
    cardEl.classList.add('is-burning');
    fx.sound.burn();
    const r = cardEl.getBoundingClientRect();
    const steps = quick ? 8 : 14;
    for (let i = 0; i < steps; i++) fx.wait(i * 110).then(() => {
      const y = r.bottom - (r.height * i / steps);
      fx.burst(r.left + fx.rand(.1, .9) * r.width, y, {count: 5, colors: ['#ffb23e', '#ff6a2b', '#ffd66e'], kind: 'glow', angle: -Math.PI / 2, cone: 1.1, speed: [30, 110], gravity: -50, size: [2, 4], life: [.9, 1.6]});
    });
    await fx.wait(quick ? 950 : 1650);
    cardEl.classList.add('is-burned');
  };

  /**
   * Легендарная: «выход» как у звёздных карт в спортивных играх.
   * Свет гаснет, карта плавно выезжает в центр, долго набирает силу, стоп-кадр —
   * взрыв, медленный двойной поворот, лучи, фонтан золота, надпись по буквам.
   */
  const walkout = async (cardEl, onCaption) => {
    const host = cardEl.closest('.cc-reveal') || document.body;
    const slot = cardEl.parentElement;
    slot.classList.add('is-spot-slot');
    const r = cardEl.getBoundingClientRect();
    const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
    const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    const scale = Math.min(2.1, (window.innerHeight * .58) / r.height, (window.innerWidth * .6) / r.width);
    const at = `translate(${dx}px, ${dy}px) scale(${scale})`;
    const dim = document.createElement('div');
    dim.className = 'fx-dim';
    host.appendChild(dim);
    fx.anim(dim, [{opacity: 0}, {opacity: 1}], {duration: 900, easing: EASE_OUT});
    fx.sound.riser(3.4);
    await fx.anim(cardEl, [{transform: 'none'}, {transform: at}], {duration: 1300, easing: EASE_IN_OUT}).finished;
    // Набор силы: качание нарастает, свет стягивается к карте
    fx.implode(cx, cy, {count: 90, colors: RARITY_SPARK.legendary, radius: Math.min(440, window.innerWidth * .6), life: [1, 1.6]});
    cardEl.classList.add('is-charging');
    await fx.wobble(cardEl, {duration: 2000, amp: [.2, 5], freq: [2, 11], base: at, scale: [1, 1.05]}).finished;
    // Стоп-кадр перед ударом
    cardEl.classList.add('is-hitstop');
    await fx.wait(220);
    cardEl.classList.remove('is-charging', 'is-hitstop');
    fx.sound.boom();
    const stopRays = fx.rays(cx, cy, '#ffd66e', Math.min(960, window.innerWidth * 1.6), host);
    await flip(cardEl, true, {spins: 1, duration: 1100});
    fx.fountain(cx, cy + r.height * scale * .45, RARITY_SPARK.legendary, 2400);
    const banner = document.createElement('div');
    banner.className = 'fx-banner';
    banner.innerHTML = [...'Легендарная!'].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join('');
    fx.getLayer().appendChild(banner);
    onCaption?.();
    await fx.hold(3000);
    stopRays();
    fx.anim(banner, [{opacity: 1}, {opacity: 0, transform: 'translateX(-50%) translateY(-10px)'}], {duration: 500, easing: EASE_OUT}).finished.then(() => banner.remove());
    fx.anim(dim, [{opacity: 1}, {opacity: 0}], {duration: 700}).finished.then(() => dim.remove());
    await fx.anim(cardEl, [{transform: at}, {transform: 'none'}], {duration: 1000, easing: EASE_IN_OUT}).finished;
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
    fx.setSpeed(1);
    const root = document.createElement('div');
    root.className = 'fx-stage fx-stake';
    root.innerHTML = `<div class="fx-stake-plate" aria-hidden="true"></div><div class="fx-stake-card">${flipCard(card, {flipped: true})}</div>
      <div class="fx-stake-text" role="status"><b>Карта на кону</b><span>Выиграете — заберёте карту соперника. Проиграете — эта уйдёт ему.</span></div><button type="button" class="fx-skip fx-continue" hidden>Продолжить</button>`;
    document.body.appendChild(root);
    const cardEl = root.querySelector('.fx-stake-card');
    const text = root.querySelector('.fx-stake-text');
    const plate = root.querySelector('.fx-stake-plate');
    const color = RARITY_COLOR[card.rarity] || '#ffd66e';
    (async () => {
      fx.anim(root, [{opacity: 0}, {opacity: 1}], {duration: 500, easing: EASE_OUT});
      fx.sound.whoosh();
      // Карта поднимается, зависает и набирает силу…
      await fx.springTo(cardEl, [{transform: 'translateY(48vh) scale(.8) rotate(-12deg)', opacity: 0}, {transform: 'translateY(-36px) scale(1.1) rotate(2deg)', opacity: 1}], {duration: 1.4, bounce: .1}).finished;
      fx.implode(...fx.center(cardEl), {count: 30, colors: RARITY_SPARK[card.rarity] || RARITY_SPARK.common, radius: 200, life: [.8, 1.3]});
      fx.sound.charge(1);
      await fx.wobble(cardEl, {duration: 1500, amp: [.2, 2.2], freq: [2, 7], base: 'translateY(-36px) scale(1.1) rotate(2deg)'}).finished;
      // …и с ударом ложится на кон
      await fx.anim(cardEl, [{transform: 'translateY(-36px) scale(1.1) rotate(2deg)'}, {transform: 'translateY(0) scale(.97, 1.02) rotate(0)', offset: .8}, {transform: 'translateY(0) scale(1)'}], {duration: 260, easing: 'cubic-bezier(.55,0,.85,.35)'}).finished;
      const r = cardEl.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.bottom - 6;
      fx.sound.thud();
      fx.buzz(35);
      fx.ring(x, y, color, 360, {duration: 1100});
      fx.ring(x, y, '#ffd66e', 240, {delay: 140, duration: 1000});
      fx.burst(x, y, {count: 20, kind: 'coin', speed: [220, 480], angle: -Math.PI / 2, cone: 2.3, gravity: 820, drag: .985, size: [6, 9], life: [1.3, 1.9]});
      fx.burst(x, y, {count: 26, colors: ['#ffd66e', '#fff4c9'], angle: -Math.PI / 2, cone: 2.6, speed: [150, 420], drag: .94, gravity: 200, life: [.9, 1.5]});
      fx.shake(root, 7, 460);
      plate.classList.add('is-hit');
      await fx.wait(400);
      text.classList.add('is-shown');
      // Текст висит, пока игрок сам не нажмёт «Продолжить»
      await fx.wait(900);
      const go = root.querySelector('.fx-continue');
      go.hidden = false;
      fx.anim(go, [{opacity: 0, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}], {duration: 500, easing: EASE_OUT});
      go.focus({preventScroll: true});
      await new Promise(r => {
        go.addEventListener('click', r, {once: true});
        go.addEventListener('keydown', e => { if (e.key === 'Escape') r(); });
      });
      await fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: 450, easing: EASE_OUT}).finished;
      root.remove();
      fx.setSpeed(1);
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
      fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: 400, easing: EASE_OUT}).finished.then(() => { root.remove(); resolve(); });
    };
    let ready = false;
    const onKey = e => { if (ready && (e.key === 'Escape' || e.key === 'Enter')) close(); };
    document.addEventListener('keydown', onKey);
    root.querySelector('.fx-skip').addEventListener('click', () => { if (ready) close(); });
    const skipBtn = root.querySelector('.fx-skip');
    skipBtn.style.opacity = '0';
    vs.style.opacity = '0';
    (async () => {
      fx.anim(root, [{opacity: 0}, {opacity: 1}], {duration: 700, easing: EASE_OUT});
      // Карты медленно выходят с разных сторон
      fx.sound.whoosh();
      fx.springTo(left, [{transform: 'translateX(-60vw) rotate(-18deg)', opacity: 0}, {transform: 'translateX(16px) rotate(-5deg)', opacity: 1}], {duration: 1.9, bounce: .08});
      await fx.wait(450);
      fx.sound.whoosh();
      await fx.springTo(right, [{transform: 'translateX(60vw) rotate(18deg)', opacity: 0}, {transform: 'translateX(-16px) rotate(5deg)', opacity: 1}], {duration: 1.9, bounce: .08}).finished;
      // Напряжение: карты дрожат и медленно сходятся, искры стягиваются в центр
      const [x, y] = fx.center(vs);
      fx.sound.charge(1.6);
      fx.implode(x, y, {count: 40, colors: ['#ffd66e', '#ff9a3d', '#ffffff'], radius: 220, life: [1, 1.5]});
      fx.wobble(left, {duration: 1600, amp: [.2, 2.4], freq: [2, 9], base: 'translateX(16px) rotate(-5deg)'});
      await fx.wobble(right, {duration: 1600, amp: [.2, 2.4], freq: [2, 9], base: 'translateX(-16px) rotate(5deg)'}).finished;
      // Столкновение
      fx.sound.clash();
      fx.buzz(40);
      fx.flash('#ffd9a0', .5, 900);
      fx.ring(x, y, '#ff9a3d', 300, {duration: 1100});
      fx.ring(x, y, '#ffffff', 200, {delay: 150, duration: 1000});
      const stopRays = fx.rays(x, y, '#ffb35c', Math.min(700, window.innerWidth * 1.2), root, -1);
      fx.burst(x, y, {count: 70, colors: ['#fff4c9', '#ffd66e', '#ff8a3d', '#ffffff'], speed: [220, 680], drag: .94, gravity: 200, size: [1.6, 3.2], life: [1, 1.7]});
      fx.shake(root.querySelector('.fx-duel-row'), 12, 480);
      fx.springTo(vs, [{transform: 'scale(2.6) rotate(-10deg)', opacity: 0}, {transform: 'scale(1) rotate(0)', opacity: 1}], {duration: .9, bounce: .3});
      vs.style.opacity = '';
      fx.springTo(left, [{transform: 'translateX(16px) rotate(-5deg)'}, {transform: 'none'}], {duration: 1.1, bounce: .25});
      fx.springTo(right, [{transform: 'translateX(-16px) rotate(5deg)'}, {transform: 'none'}], {duration: 1.1, bounce: .25});
      await fx.wait(1100);
      textEl.textContent = 'Победитель забирает карту соперника';
      textEl.classList.add('is-shown');
      await fx.wait(1200);
      stopRays();
      ready = true;
      fx.anim(skipBtn, [{opacity: 0, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}], {duration: 600, easing: EASE_OUT});
      skipBtn.style.opacity = '';
      skipBtn.focus({preventScroll: true});
    })();
  });

  /** Удача героя над костями. */
  /**
   * Удача героя над костями. Начинается сразу по нажатию: карта набирает силу,
   * пока кости крутятся (минимум ~2,5 с), затем finish(итог) показывает оба броска
   * и какой остался. Висит до нажатия (максимум 12 с).
   */
  /**
   * Набор силы картой: дрожание плавно нарастает, пока его не остановят, затем
   * так же плавно затухает до покоя. Одна непрерывная кривая — никаких рывков.
   */
  const charge = el => {
    if (fx.reduce() || !el) return () => Promise.resolve();
    const t0 = performance.now();
    let prev = t0, phase = 0, stopAt = 0, raf = 0, done;
    const finished = new Promise(r => { done = r; });
    const step = now => {
      const dt = (now - prev) / 1000; prev = now;
      let k = Math.min(1, (now - t0) / 2600);
      k = k * k * (3 - 2 * k);
      if (stopAt) k *= Math.max(0, 1 - (now - stopAt) / 420);
      phase += dt * 2 * Math.PI * (3 + 4 * k);
      const a = .25 + 2.2 * k;
      el.style.translate = `${(Math.sin(phase * 1.3) * a * .7 * k).toFixed(2)}px ${(Math.cos(phase * .9) * a * .35 * k).toFixed(2)}px`;
      el.style.rotate = `${(Math.sin(phase) * a * .7 * k).toFixed(2)}deg`;
      el.style.scale = (1 + .035 * k).toFixed(4);
      if (stopAt && now - stopAt >= 420) { el.style.translate = el.style.rotate = el.style.scale = ''; done(); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => { if (!stopAt) stopAt = performance.now(); return finished; };
  };
  let luckOpen = null;
  const luckStart = ({card, anchor}) => {
    luckOpen?.();
    const el = document.createElement('div');
    el.className = 'fx-luck is-rolling';
    el.setAttribute('role', 'status');
    el.innerHTML = `${html(card)}<div class="fx-luck-text"><div class="fx-luck-line is-wait"><b>Удача героя<i class="fx-dots"><i>.</i><i>.</i><i>.</i></i></b><span>${esc(card.name)} пробует перебросить кости</span></div><div class="fx-luck-line is-result"></div><div class="fx-luck-rolls" hidden></div><small class="fx-luck-hint">Нажмите, чтобы закрыть</small></div>`;
    // Над костями (низ панели — у верхнего края лотка), чтобы было видно, как они крутятся
    const r = (anchor || document.body).getBoundingClientRect();
    el.style.left = `${r.left + r.width / 2}px`;
    fx.getLayer().appendChild(el);
    el.style.top = `${Math.max(el.offsetHeight + 76, anchor ? r.top - 14 : window.innerHeight / 2)}px`;
    const cardEl = el.querySelector('.hc');
    const wait = el.querySelector('.is-wait');
    const res = el.querySelector('.is-result');
    const rolls = el.querySelector('.fx-luck-rolls');
    const hint = el.querySelector('.fx-luck-hint');
    let give;
    const outcome = new Promise(done => { give = done; });
    let got = null;
    outcome.then(o => { got = o; });
    const dieRow = dice => (dice || []).map(n => `<i class="fx-die">${Number(n)}</i>`).join('');
    const close = async () => {
      if (!el.isConnected) return;
      await fx.anim(el, [{transform: 'translate(-50%,-100%) scale(1)', opacity: 1}, {transform: 'translate(-50%,-112%) scale(.97)', opacity: 0}], {duration: 700, easing: EASE_OUT}).finished;
      el.remove();
    };
    // Новая удача убирает прежнюю панель, а не ложится поверх неё
    let closed = false;
    const dismiss = () => { closed = true; stopRays?.(); close(); };
    let stopRays = null;
    luckOpen = dismiss;
    (async () => {
      // 1) Панель выезжает, и карта сразу начинает набирать силу — одним непрерывным
      //    движением: без паузы после появления и без сброса в начале каждого цикла.
      const stopCharge = charge(cardEl);
      await fx.springTo(el, [{transform: 'translate(-50%,-88%) scale(.9)', opacity: 0}, {transform: 'translate(-50%,-100%) scale(1)', opacity: 1}], {duration: .9, bounce: 0}).finished;
      const [x, y] = fx.center(cardEl);
      const from = performance.now();
      fx.sound.charge(2.4);
      let loop = 0;
      while (!got || performance.now() - from < 2000) {
        if (fx.reduce()) { await outcome; break; }
        fx.implode(x, y, {count: 16 + loop * 6, colors: RARITY_SPARK[card.rarity] || RARITY_SPARK.common, radius: 170, life: [1, 1.5]});
        await Promise.race([fx.wait(900), outcome.then(() => fx.wait(Math.max(0, 2000 - (performance.now() - from))))]);
        loop += 1;
        if (loop > 12) break;
      }
      const o = got || await outcome;
      await stopCharge();
      if (o.cancelled) { close(); return; }
      cardEl.classList.add('is-hitstop');
      await fx.wait(320);
      cardEl.classList.remove('is-hitstop');
      // 2) Итог: подпись меняется плавно, затем оба броска и какой остался
      const improved = Boolean(o.improved), fired = Boolean(o.fired);
      el.classList.remove('is-rolling');
      el.classList.add(improved ? 'is-good' : fired ? 'is-even' : 'is-miss');
      res.innerHTML = improved ? `<b>Удача героя!</b><span>${esc(card.name)} перебросил кости — второй бросок лучше</span>`
        : fired ? `<b>Удача сработала</b><span>Но первый бросок был лучше — он и остался</span>`
        : `<b>Не повезло</b><span>Удача не сработала и на этом этапе потрачена</span>`;
      fx.anim(wait, [{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'translateY(-8px)'}], {duration: 450, easing: EASE_OUT});
      fx.anim(res, [{opacity: 0, transform: 'translateY(10px)'}, {opacity: 1, transform: 'none'}], {duration: 800, delay: 250, easing: EASE_OUT, fill: 'both'});
      if (closed) return;
      if (improved) {
        fx.sound.luck();
        stopRays = fx.rays(x, y, '#ffd66e', 340);
        fx.ring(x, y, '#3ce0a0', 280, {duration: 1300});
        fx.burst(x, y, {count: 46, colors: ['#3ce0a0', '#ffd66e', '#ffffff'], speed: [160, 520], drag: .95, gravity: 140, size: [1.6, 3], life: [1.2, 2]});
        fx.burst(x, y, {count: 14, colors: ['#3ce0a0', '#ffd66e'], kind: 'glow', speed: [30, 110], gravity: -20, size: [6, 12], life: [1.6, 2.4]});
        fx.anim(cardEl, [{scale: '1'}, {scale: '1.08', offset: .4}, {scale: '1'}], {duration: 1400, easing: EASE_IN_OUT, fill: 'none'});
      } else if (fired) {
        fx.sound.flip();
        fx.ring(x, y, '#d7ded9', 220, {duration: 1200});
      } else {
        fx.sound.fizzle();
        fx.anim(cardEl, [{filter: 'grayscale(0) brightness(1)'}, {filter: 'grayscale(.85) brightness(.75)'}], {duration: 1200, easing: EASE_OUT});
        fx.burst(x, y + 20, {count: 10, colors: ['#8c9690'], kind: 'glow', angle: -Math.PI / 2, cone: .8, speed: [20, 60], gravity: -20, size: [6, 10], alpha: .5, life: [1.6, 2.4]});
      }
      if (fired && o.first && o.second) {
        rolls.innerHTML = `<div class="fx-roll"><small>1-й бросок</small><span>${dieRow(o.first)}</span></div><div class="fx-roll"><small>Удача</small><span>${dieRow(o.second)}</span></div>`;
        // Панель растёт вверх — плавно, а не скачком
        const before = el.getBoundingClientRect().top;
        rolls.hidden = false;
        const shift = before - el.getBoundingClientRect().top;
        if (shift) fx.anim(el, [{translate: `0 ${shift}px`}, {translate: '0 0'}], {duration: 650, easing: EASE_OUT, fill: 'none'});
        const rows = [...rolls.children];
        rows.forEach((row, i) => fx.anim(row, [{opacity: 0, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}], {duration: 700, delay: 700 + i * 350, easing: EASE_OUT, fill: 'both'}));
        await fx.hold(1900);
        if (closed) return;
        const kept = rows[improved ? 1 : 0];
        rows.forEach(row => row.classList.add(row === kept ? 'is-kept' : 'is-dropped'));
        kept.querySelector('small').insertAdjacentHTML('afterbegin', '<b class="fx-kept">✓</b>');
        if (improved) fx.ring(...fx.center(kept), '#3ce0a0', 160, {duration: 1000});
      }
      // 3) Висит, пока не нажмут
      el.style.pointerEvents = 'auto';
      el.style.cursor = 'pointer';
      if (closed) return;
      fx.hold(1500).then(() => hint.classList.add('is-shown'));
      await Promise.race([fx.hold(12000), new Promise(done => el.addEventListener('click', done, {once: true}))]);
      if (luckOpen === dismiss) luckOpen = null;
      if (!closed) dismiss();
    })();
    return {finish: o => give(o || {}), cancel: () => give({cancelled: true})};
  };
  /** Для превью и старых вызовов: сразу с известным итогом. */
  const luck = ({card, fired, improved, anchor, first, second}) => {
    if (!card) return;
    const f = first || [2, 5, 3, 6, 1];
    const sec = second || (fired ? (improved ? [5, 5, 3, 5, 5] : [1, 2, 3, 6, 2]) : null);
    luckStart({card, anchor}).finish({fired, improved, first: f, second: fired ? sec : null});
  };

  /**
   * Итог партии на карту: карта соперника открывается, затем победа
   * (карта «ваша», конфетти), дубль сгорает, поражение (своя карта уходит)
   * или ничья (обе возвращаются).
   */
  const result = async ({status, burned, mineEl, otherEl}) => {
    await fx.wait(1300);
    if (otherEl) {
      const [x, y] = fx.center(otherEl);
      otherEl.classList.add('is-charging');
      fx.implode(x, y, {count: 26, colors: RARITY_SPARK[otherEl.dataset.rarity] || RARITY_SPARK.common, radius: 140, life: [.8, 1.2]});
      fx.sound.charge(.9);
      await fx.wobble(otherEl.querySelector('.pk-tilt'), {duration: 1500, amp: [.2, 2], freq: [3, 8]}).finished;
      otherEl.classList.remove('is-charging');
      await flip(otherEl, true, {duration: 1200});
    }
    await fx.wait(1100);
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
        fx.anim(otherEl, [{scale: '1'}, {scale: '1.1', offset: .4}, {scale: '1'}], {duration: 1400, easing: EASE_IN_OUT, fill: 'none'});
      }
      fx.sound.win();
      fx.buzz([25, 40, 25]);
      fx.confetti(90);
    } else if (status === 'lost') {
      if (mineEl) {
        fx.shake(mineEl, 6, 520);
        fx.sound.lose();
        // Сразу после удара — одно движение: штамп, посерение и уход в одном темпе
        await fx.wait(380);
        mineEl.classList.add('is-lost-card');
        stamp(mineEl, 'Ушла', 'lost');
        if (otherEl && !fx.reduce()) {
          const [mx, my] = fx.center(mineEl);
          const [ox, oy] = fx.center(otherEl);
          fx.anim(mineEl, [{transform: 'none', opacity: 1}, {transform: `translate(${(ox - mx) * .3}px, ${(oy - my) * .3}px) rotate(7deg) scale(.92)`, opacity: .55}], {duration: 1400, easing: 'cubic-bezier(.45,0,.55,1)'});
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
   * Открытие пака — редкое событие, поэтому без спешки: каждый шаг успевает прочитаться.
   * 1) Пак мягко поднимается, парит и наклоняется за курсором/пальцем; фольга переливается.
   * 2) Игрок проводит по линии отрыва (или нажимает) — линия загорается.
   * 3) Пак приоткрывается, из шва льётся свет цвета лучшей карты (намёк на редкость),
   *    пак раскачивается всё сильнее, звук нарастает. Стоп-кадр — взрыв, верх улетает.
   * 4) Карты по одной выходят веером, рубашкой вверх, от слабой к сильной.
   * 5) Открытая карта выходит вперёд, остальные приглушаются; подпись объясняет,
   *    что за карта и что с ней стало. Легендарная — отдельная сцена.
   * Нажатие по сцене во время автоматической части ускоряет её в 3 раза.
   */
  const openPack = async (button, options = {}) => {
    button.disabled = true;
    const reduced = fx.reduce();
    fx.setSpeed(1);
    const root = document.createElement('div');
    root.className = 'cc-reveal pk-stage';
    root.innerHTML = `<div class="pk-vignette" aria-hidden="true"></div><div class="cc-reveal-inner" role="dialog" aria-modal="true" aria-label="Открытие пака">
      <div class="pk-pack-wrap">
        <span class="pk-pack-floor" aria-hidden="true"></span>
        <div class="pk-pack" role="button" tabindex="0" aria-label="Открыть пак">
          <span class="pk-pack-glow" aria-hidden="true"></span>
          <span class="pk-pack-depth" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7].map(d => `<i style="--d:${d}"></i>`).join('')}</span>
          <span class="pk-pack-body" aria-hidden="true"><span class="pk-foil"></span><span class="pk-sheen"></span><span class="pk-pack-emblem"><span class="pk-mark">R</span></span><b>Пак недели</b><small>Карты героев</small><span class="pk-pack-crimp"></span></span>
          <span class="pk-pack-top" aria-hidden="true"><span class="pk-tear-line"></span><span class="pk-tear-fill"></span><span class="pk-tear-dot"></span></span>
          <span class="pk-pack-mouth" aria-hidden="true"></span>
          <span class="pk-beam" aria-hidden="true"></span>
        </div>
      </div>
      <p class="pk-hint">Проведите по линии, чтобы открыть</p>
      <h2 class="pk-title" aria-live="polite"></h2>
      <div class="cc-reveal-row pk-row"></div>
      <p class="pk-caption" aria-live="polite"></p>
      <div class="pk-actions"><button class="cl-btn" type="button" data-reveal-all hidden>Открыть все</button><button class="cl-btn is-primary" type="button" data-reveal-close hidden>Забрать</button></div>
    </div>`;
    document.body.appendChild(root);
    const stageInner = root.querySelector('.cc-reveal-inner');
    const wrap = root.querySelector('.pk-pack-wrap');
    const pack = root.querySelector('.pk-pack');
    const foil = root.querySelector('.pk-foil');
    const top = root.querySelector('.pk-pack-top');
    const fill = root.querySelector('.pk-tear-fill');
    const dot = root.querySelector('.pk-tear-dot');
    const hint = root.querySelector('.pk-hint');
    const title = root.querySelector('.pk-title');
    const row = root.querySelector('.pk-row');
    const caption = root.querySelector('.pk-caption');
    const allBtn = root.querySelector('[data-reveal-all]');
    const closeBtn = root.querySelector('[data-reveal-close]');

    // Автоматические отрезки можно ускорить нажатием по сцене
    let auto = false;
    const autoPhase = on => {
      auto = on;
      if (!on) fx.setSpeed(1);
    };
    const setTitle = text => {
      title.textContent = text;
      if (text) fx.anim(title, [{opacity: 0, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}], {duration: 500, easing: EASE_OUT});
    };
    const setCaption = card => {
      if (!card) { caption.classList.remove('is-shown'); return; }
      const fate = card.is_new ? '<em class="is-new">Новая карта в коллекции</em>' : '<em class="is-dup">Уже есть в коллекции — дубль сгорает</em>';
      caption.innerHTML = `<span><i style="background:${RARITY_COLOR[card.rarity] || '#fff'}"></i><b>${esc(card.rarity_name || '')}</b> · ${esc(card.name)}</span>${fate}`;
      caption.classList.add('is-shown');
    };

    // Запрос идёт сразу, пока пак поднимается и игрок рвёт его
    const started = Date.now();
    const dataPromise = request('/api/hero_cards.php', {method: 'POST', body: JSON.stringify({action: 'open_pack'})}).then(d => ({d}), e => ({e}));

    // Нажатие, пока пак ещё влетает, не теряется: пак откроется, как только будет готов
    let earlyTap = false;
    const onEarlyTap = () => { earlyTap = true; };
    pack.addEventListener('pointerdown', onEarlyTap);
    fx.anim(root, [{opacity: 0}, {opacity: 1}], {duration: 600, easing: EASE_OUT});
    const stopDust = fx.ambient();
    fx.sound.enter();
    await fx.springTo(wrap, [{transform: 'translateY(46vh) rotate(-10deg) scale(.82)', opacity: 0}, {transform: 'none', opacity: 1}], {duration: 1.1, bounce: .16}).finished;
    wrap.classList.add('is-floating');
    await fx.wait(250);
    hint.classList.add('is-shown');

    // Наклон пака: за курсором/пальцем, а без них — медленное покачивание, чтобы был виден объём.
    // Фольга переливается, блик бежит, медаль чуть смещается (параллакс), тень на полу следует.
    const sheen = root.querySelector('.pk-sheen');
    const emblem = root.querySelector('.pk-pack-emblem');
    const floor = root.querySelector('.pk-pack-floor');
    let tiltRaf = 0, tx = 0, ty = 0, cx = 0, cy = 0, pointerAt = -1e9, sway = true;
    const swayFrom = performance.now();
    const applyTilt = () => {
      pack.style.transform = `rotateX(${cy.toFixed(2)}deg) rotateY(${cx.toFixed(2)}deg)`;
      foil.style.setProperty('--mx', `${(50 + cx * 2.6).toFixed(1)}%`);
      foil.style.setProperty('--my', `${(50 - cy * 2.6).toFixed(1)}%`);
      sheen.style.setProperty('--sx', `${(42 - cx * 2.4).toFixed(1)}%`);
      sheen.style.setProperty('--sy', `${(32 + cy * 2.4).toFixed(1)}%`);
      emblem.style.translate = `${(cx * .45).toFixed(2)}px ${(-cy * .45).toFixed(2)}px`;
      floor.style.translate = `${(-cx * 1.1).toFixed(2)}px 0`;
    };
    const tiltStep = now => {
      const idle = now - pointerAt > 1600;
      const t = (now - swayFrom) / 1000;
      const gx = sway && idle ? Math.sin(t * .85) * 13 : tx;
      const gy = sway && idle ? Math.sin(t * .55 + 1) * 5 + 2 : ty;
      const k = idle ? .035 : .1;
      cx += (gx - cx) * k; cy += (gy - cy) * k;
      applyTilt();
      tiltRaf = requestAnimationFrame(tiltStep);
    };
    const onTilt = e => {
      if (reduced) return;
      const r = pack.getBoundingClientRect();
      pointerAt = performance.now();
      tx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width * 1.5))) * 16;
      ty = Math.max(-1, Math.min(1, ((r.top + r.height / 2) - e.clientY) / (r.height * 1.5))) * 16;
    };
    if (!reduced) tiltRaf = requestAnimationFrame(tiltStep);
    root.addEventListener('pointermove', onTilt);

    // Отрыв: провести по линии слева направо (или просто нажать)
    await new Promise(resolve => {
      let dragging = false, startX = 0, progress = 0, done = false, lastTick = 0;
      const setProgress = p => {
        pack.classList.add('is-tearing');
        progress = Math.max(progress, Math.min(1, p));
        fill.style.transform = `scaleX(${progress})`;
        dot.style.left = `${progress * 100}%`;
        if (progress - lastTick > .08) { lastTick = progress; fx.sound.tick(progress); }
      };
      const sparkAt = () => {
        const r = top.getBoundingClientRect();
        fx.burst(r.left + r.width * progress, r.top + r.height * .8, {count: 3, colors: ['#fff4c9', '#ffd66e'], speed: [60, 200], gravity: 420, size: [1.3, 2.2], life: [.4, .8]});
      };
      const finish = () => { if (done) return; done = true; cleanup(); resolve(); };
      const autoTear = () => {
        if (done) return;
        const t0 = performance.now(), from = progress;
        const run = now => {
          const k = Math.min(1, (now - t0) / (reduced ? 1 : 900));
          setProgress(from + (1 - from) * (k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2));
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
      pack.removeEventListener('pointerdown', onEarlyTap);
      pack.focus({preventScroll: true});
      if (earlyTap) autoTear();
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
    await fx.wait(Math.max(0, 600 - (Date.now() - started)));
    const cards = [...(data.cards || [])].sort((a, b) => (RARITY_RANK[a.rarity] || 0) - (RARITY_RANK[b.rarity] || 0));
    const fresh = cards.filter(card => card.is_new).length;
    const best = cards.length ? cards[cards.length - 1].rarity : 'common';
    const bestRank = RARITY_RANK[best] || 0;
    const tease = RARITY_COLOR[best];

    // Пак выравнивается и замирает
    autoPhase(true);
    root.removeEventListener('pointermove', onTilt);
    sway = false;
    cancelAnimationFrame(tiltRaf);
    const tiltNow = pack.style.transform;
    const floatNow = getComputedStyle(pack).translate;
    wrap.classList.remove('is-floating');
    pack.style.transform = '';
    emblem.style.translate = '';
    floor.style.translate = '';
    const settle = fx.anim(pack, [{transform: tiltNow || 'none', translate: floatNow === 'none' ? '0 0' : floatNow}, {transform: 'none', translate: '0 0'}], {duration: 500, easing: EASE_OUT});
    pack.style.setProperty('--tease', tease);
    pack.style.setProperty('--tease-ms', `${1500 + bestRank * 550}ms`);
    const [px, py] = fx.center(pack);
    const packR = pack.getBoundingClientRect();
    const mouthY = packR.top + 44;

    // Полоска отрывается и улетает, летят клочки фольги
    fx.springTo(top, [{transform: 'none', opacity: 1}, {transform: `translate(${fx.rand(90, 150)}px, -240px) rotate(${fx.rand(35, 70)}deg)`, opacity: 0}], {duration: 1.7, bounce: 0});
    fx.burst(px, mouthY - 6, {count: 28, colors: ['#ffe9b0', '#ffd66e', '#ffffff', '#3b7a5e'], angle: -Math.PI / 2, cone: 2.4, speed: [70, 300], gravity: 520, drag: .97, size: [1.6, 3.2], life: [.9, 1.5]});
    await settle.finished;
    settle.raw?.cancel();
    pack.classList.add('is-open');
    await fx.wait(450);

    // Из щели бьёт луч цвета лучшей карты; пак дрожит всё сильнее, искры поднимаются
    pack.classList.add('is-teasing');
    const chargeMs = 1500 + bestRank * 550;
    fx.sound.riser(chargeMs / 1000 + .3);
    const leak = setInterval(() => fx.burst(px + fx.rand(-.32, .32) * packR.width, mouthY, {count: 2 + bestRank, colors: RARITY_SPARK[best], kind: 'glow', angle: -Math.PI / 2, cone: .5, speed: [70, 200], gravity: -70, drag: .98, size: [3, 7], life: [1, 1.6]}), 110);
    fx.implode(px, py, {count: 20 + bestRank * 20, colors: RARITY_SPARK[best], radius: 240 + bestRank * 40, life: [1.1, 1.7]});
    await fx.wobble(pack, {duration: chargeMs, amp: [.2, 2 + bestRank * 1.2], freq: [2, 6 + bestRank * 2], scale: [1, 1.04]}).finished;
    clearInterval(leak);
    // Стоп-кадр — вспышка из пака
    pack.classList.add('is-hitstop');
    await fx.wait(200);
    pack.classList.remove('is-hitstop');
    fx.sound.boom();
    fx.buzz([30, 20, 50]);
    fx.flash(tease, .6 + bestRank * .07, 1100);
    fx.ring(px, mouthY, tease, 360 + bestRank * 60, {duration: 1300});
    fx.ring(px, mouthY, '#ffffff', 240, {delay: 160, duration: 1200});
    const stopRays = fx.rays(px, mouthY, tease, Math.min(820, window.innerWidth * 1.4), root, 0);
    fx.burst(px, mouthY, {count: 70 + bestRank * 25, colors: [...RARITY_SPARK[best], '#ffd66e'], angle: -Math.PI / 2, cone: 2.2, speed: [200, 680], drag: .94, gravity: 260, size: [1.5, 3], life: [1, 1.9]});
    fx.burst(px, mouthY, {count: 18, colors: RARITY_SPARK[best], kind: 'glow', angle: -Math.PI / 2, cone: 1.6, speed: [40, 180], gravity: -40, size: [9, 20], life: [1.6, 2.6]});
    fx.shake(pack, 7, 500);
    const beam = root.querySelector('.pk-beam');
    fx.anim(beam, [{opacity: 1, transform: 'translateZ(2px) scaleY(1) scaleX(1.25)'}, {opacity: 1, transform: 'translateZ(2px) scaleY(1.15) scaleX(1.6)', offset: .25}, {opacity: 0, transform: 'translateZ(2px) scaleY(1.2) scaleX(.6)'}], {duration: 1600, easing: EASE_OUT});
    await fx.wait(380);

    // Карты по одной выходят из пака и раскладываются веером, рубашкой вверх
    row.innerHTML = cards.map((card, i) => `<div class="pk-slot" style="--i:${i}">${flipCard(card)}</div>`).join('');
    const els = [...row.querySelectorAll('.pk-card')];
    const slots = [...row.querySelectorAll('.pk-slot')];
    els.forEach((el, i) => { el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', `Открыть карту ${i + 1}: ${cards[i].rarity_name || ''}`); });
    const fan = window.innerWidth > 720 && cards.length <= 6;
    row.classList.toggle('is-fan', fan);
    if (fan) slots.forEach((slot, i) => {
      const d = i - (cards.length - 1) / 2;
      slot.style.setProperty('--fr', `${d * 3.5}deg`);
      slot.style.setProperty('--fy', `${d * d * 5}px`);
    });
    // Карты по очереди вылетают из щели вверх и по дуге ложатся веером; пустая обёртка падает
    await Promise.all(els.map((el, i) => {
      const r = el.getBoundingClientRect();
      const cx2 = r.left + r.width / 2, cy2 = r.top + r.height / 2;
      const mid = (els.length - 1) / 2;
      const delay = 120 + i * 420;
      const fromY = mouthY - r.height * .3 - cy2;
      // Вершина дуги — не выше края экрана
      const peakY = Math.max(r.height * .5 + 16, mouthY - r.height * .3 - 110) - cy2;
      fx.wait(delay).then(() => {
        fx.sound.deal(0);
        fx.burst(px, mouthY, {count: 8, colors: [...RARITY_SPARK[cards[i].rarity], '#ffffff'], kind: 'glow', angle: -Math.PI / 2, cone: 1.2, speed: [60, 200], gravity: -20, size: [3, 6], life: [.6, 1.1]});
      });
      return fx.anim(el, [
        {transform: `translate(${px - cx2}px, ${fromY}px) scale(.6) rotate(0deg)`, opacity: 0},
        {transform: `translate(${px - cx2}px, ${Math.max(fromY - 30, peakY)}px) scale(.66) rotate(0deg)`, opacity: 1, offset: .12},
        {transform: `translate(${(px - cx2) * .45}px, ${peakY}px) scale(.92) rotate(${(i - mid) * 6}deg)`, opacity: 1, offset: .5},
        {transform: 'none', opacity: 1},
      ], {duration: 1500, delay, easing: 'cubic-bezier(.33,.1,.25,1)', fill: 'backwards'}).finished;
    }).concat(fx.wait(120 + els.length * 420 + 300).then(() => fx.anim(wrap, [{transform: 'none', opacity: 1}, {transform: 'translateY(160px) rotate(9deg) scale(.9)', opacity: 0}], {duration: 1100, easing: EASE_IN_OUT}).finished)));
    wrap.hidden = true;
    stopRays();
    autoPhase(false);
    await fx.wait(400);
    setTitle('Нажмите на карту, чтобы открыть');
    allBtn.textContent = 'Открыть все сразу';
    allBtn.hidden = false;
    fx.anim(allBtn, [{opacity: 0, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}], {duration: 600, delay: 200, easing: EASE_OUT, fill: 'backwards'});
    els.forEach(el => el.classList.add('is-ready'));
    els[0]?.focus({preventScroll: true});

    // Сцена «крупный план»: карта выезжает в центр в полный размер (чёткая, не растянутая),
    // рядом — описание. Дальше игра ждёт нажатия: прочитать можно спокойно.
    const dimEl = document.createElement('div');
    dimEl.className = 'pk-spot-dim';
    const spot = document.createElement('div');
    spot.className = 'pk-spot';
    spot.innerHTML = '<div class="pk-spot-place"></div><div class="pk-info" role="group" aria-live="polite"></div>';
    root.append(dimEl, spot);
    const place = spot.querySelector('.pk-spot-place');
    const info = spot.querySelector('.pk-info');
    const unopened = () => els.filter(el => !el.classList.contains('is-flipped') && !el.classList.contains('is-spot-src'));

    const fateText = card => card.is_new ? 'Новая карта — уже в вашей коллекции' : 'Такая карта уже есть — дубль сгорит';
    /** Описание карты появляется построчно; возвращает выбор игрока: next | rest. */
    const showInfo = (card, number) => new Promise(resolveInfo => {
      const left = unopened().length;
      const color = RARITY_COLOR[card.rarity] || '#fff';
      const legend = card.rarity === 'legendary';
      info.style.setProperty('--c', color);
      info.innerHTML = `<p class="pk-info-count">Карта ${number} из ${els.length}</p>
        <p class="pk-info-rarity"><i></i>${esc(card.rarity_name || '')}</p>
        <h3 class="pk-info-name">${esc(card.name)}</h3>
        <dl class="pk-info-facts"><div><dt>Фракция</dt><dd>${esc(card.faction_name || '—')}</dd></div><div><dt>Усиливает</dt><dd>${esc(card.combo_name || '—')}</dd></div></dl>
        ${card.description ? `<p class="pk-info-desc">${esc(card.description)}</p>` : ''}
        <p class="pk-info-fate ${card.is_new ? 'is-new' : 'is-dup'}">${fateText(card)}</p>
        <div class="pk-info-actions">${left
          ? `<button class="cl-btn is-primary" type="button" data-next>Следующая карта</button>${left > 1 ? `<button class="cl-btn" type="button" data-rest>Остальные сразу (${left})</button>` : ''}`
          : `<button class="cl-btn is-primary" type="button" data-next>${legend || card.is_new ? 'Отлично!' : 'Готово'}</button>`}</div>`;
      info.classList.add('is-shown');
      const parts = [...info.children];
      parts.forEach((part, i) => fx.anim(part, [{opacity: 0, transform: 'translateY(16px)'}, {opacity: 1, transform: 'none'}], {duration: 700, delay: 140 * i, easing: EASE_OUT, fill: 'backwards'}));
      const buttons = [...info.querySelectorAll('button')];
      // Кнопки оживают, когда описание уже на экране: случайное двойное нажатие не пролистнёт карту
      buttons.forEach(b => { b.disabled = true; });
      fx.wait(reduced ? 0 : 140 * parts.length + 500).then(() => {
        buttons.forEach(b => { b.disabled = false; });
        buttons[0]?.focus({preventScroll: true});
      });
      info.querySelector('[data-next]')?.addEventListener('click', () => resolveInfo('next'), {once: true});
      info.querySelector('[data-rest]')?.addEventListener('click', () => resolveInfo('rest'), {once: true});
    });
    const hideInfo = async () => {
      const out = fx.anim(info, [{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'translateY(10px)'}], {duration: 350, easing: EASE_OUT, fill: 'forwards'});
      await out.finished;
      info.classList.remove('is-shown');
      out.raw?.cancel();
      info.innerHTML = '';
    };

    const spotlight = async (el, number) => {
      const card = cards[els.indexOf(el)];
      const rank = RARITY_RANK[card.rarity] || 0;
      const legend = card.rarity === 'legendary';
      el.classList.remove('is-ready');
      el.classList.add('is-spot-src');
      // Большая карта в настоящем размере стартует ровно поверх маленькой (FLIP)
      const big = document.createElement('div');
      big.innerHTML = flipCard(card);
      const bigEl = big.firstElementChild;
      bigEl.classList.add('pk-big');
      place.appendChild(bigEl);
      const from = el.getBoundingClientRect();
      const to = place.getBoundingClientRect();
      const fromT = `translate(${(from.left + from.width / 2) - (to.left + to.width / 2)}px, ${(from.top + from.height / 2) - (to.top + to.height / 2)}px) scale(${from.width / to.width})`;
      el.style.visibility = 'hidden';
      root.classList.add('is-spotlight');
      root.classList.toggle('is-legend-spot', legend);
      fx.sound.whoosh();
      await fx.anim(bigEl, [{transform: fromT}, {transform: 'translateY(-10px) rotate(-1.5deg)', offset: .7}, {transform: 'none'}], {duration: legend ? 1500 : 1100, easing: EASE_IN_OUT}).finished;
      const [cx, cy] = fx.center(bigEl);
      // Набор силы: по редкости — от лёгкого «дыхания» до долгой дрожи со стягиванием искр
      let stopRays = null;
      if (!reduced) {
        bigEl.classList.add('is-charging');
        fx.sound.charge(legend ? 2 : .6 + rank * .4);
        if (legend) fx.sound.riser(3);
        fx.implode(cx, cy, {count: legend ? 90 : 12 + rank * 22, colors: RARITY_SPARK[card.rarity], radius: legend ? Math.min(460, window.innerWidth * .6) : 200 + rank * 50, life: [1, 1.6]});
        await fx.wobble(bigEl.querySelector('.pk-tilt'), {duration: legend ? 2600 : 900 + rank * 600, amp: [.1, legend ? 4 : .6 + rank * 1.2], freq: [2, legend ? 10 : 4 + rank * 2.5], scale: [1, 1 + .015 * (rank + 1)]}).finished;
        if (rank >= 1) {
          bigEl.classList.add('is-hitstop');
          await fx.wait(legend ? 260 : 160);
          bigEl.classList.remove('is-hitstop');
        }
        bigEl.classList.remove('is-charging');
      }
      if (legend) {
        fx.sound.boom();
        stopRays = fx.rays(cx, cy, '#ffd66e', Math.min(1000, window.innerWidth * 1.6), root);
      } else if (rank >= 1) {
        stopRays = fx.rays(cx, cy, RARITY_COLOR[card.rarity], Math.min(720, window.innerWidth * 1.2), root);
      }
      await flip(bigEl, true, {spins: legend ? 1 : 0, duration: legend ? 1300 : 1000 + rank * 180});
      el.classList.add('is-flipped');
      let banner = null;
      if (legend) {
        // На телефоне описание под картой: искры поднимаются вверх и не сыплются на текст
        const column = window.innerWidth <= 760;
        if (column) {
          fx.burst(cx, to.top + 12, {count: 70, colors: RARITY_SPARK.legendary, kind: 'glow', angle: -Math.PI / 2, cone: 1.9, speed: [90, 320], gravity: -30, drag: .97, size: [3, 7], life: [1.4, 2.4]});
          fx.burst(cx, to.top + 12, {count: 50, colors: RARITY_SPARK.legendary, angle: -Math.PI / 2, cone: 2.2, speed: [200, 520], gravity: 60, drag: .95, size: [1.4, 2.6], life: [1, 1.6]});
        } else {
          fx.fountain(cx, cy + to.height * .56, RARITY_SPARK.legendary, 2600);
        }
        banner = document.createElement('div');
        banner.className = 'fx-banner';
        banner.innerHTML = [...'Легендарная!'].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join('');
        // Надпись над картой, а если места нет — поперёк карты, ненадолго
        const room = to.top >= 46;
        banner.style.left = `${cx}px`;
        banner.style.top = room ? `${Math.max(6, to.top - (column ? 42 : 70))}px` : `${cy - 24}px`;
        fx.getLayer().appendChild(banner);
        if (!room) {
          const b = banner;
          banner = null;
          fx.hold(2600).then(() => fx.anim(b, [{opacity: 1}, {opacity: 0}], {duration: 500}).finished).then(() => b.remove());
        }
      }
      await fx.wait(legend ? 900 : 450);
      const choice = await showInfo(card, number);
      await hideInfo();
      if (card.is_new) {
        stamp(bigEl, 'Новая', 'new');
        fx.sound.fresh();
        fx.ring(cx, cy, '#3ce0a0', 260, {duration: 1000});
        fx.burst(cx, cy, {count: 14, colors: ['#3ce0a0', '#ffffff'], kind: 'glow', speed: [40, 160], gravity: -30, size: [4, 8], life: [1, 1.6]});
        await fx.wait(900);
      } else {
        stamp(bigEl, 'Дубль', 'dup');
        await fx.wait(150);
        await burn(bigEl);
      }
      stopRays?.();
      if (banner) fx.anim(banner, [{opacity: 1}, {opacity: 0}], {duration: 400}).finished.then(() => banner.remove());
      // Обратно в ряд: та же траектория, маленькая карта уже открыта и помечена
      root.classList.remove('is-spotlight', 'is-legend-spot');
      el.querySelector('.pk-stamp').replaceWith(bigEl.querySelector('.pk-stamp').cloneNode(true));
      if (!card.is_new) el.classList.add('is-burned');
      const back = el.getBoundingClientRect();
      const now = place.getBoundingClientRect();
      await fx.anim(bigEl, [{transform: 'none', opacity: 1}, {transform: `translate(${(back.left + back.width / 2) - (now.left + now.width / 2)}px, ${(back.top + back.height / 2) - (now.top + now.height / 2)}px) scale(${back.width / now.width})`, opacity: 1}], {duration: 900, easing: EASE_IN_OUT, fill: 'forwards'}).finished;
      el.style.visibility = '';
      el.classList.remove('is-spot-src');
      holo(el);
      bigEl.remove();
      return choice;
    };

    /** Быстро на месте: для тех, кто не хочет смотреть каждую карту. */
    const quickReveal = async list => {
      await Promise.all(list.map(async (el, k) => {
        el.classList.remove('is-ready');
        await fx.wait(k * 420);
        await flip(el, true, {duration: 900});
        const card = cards[els.indexOf(el)];
        await fx.wait(250);
        if (card.is_new) { stamp(el, 'Новая', 'new'); fx.sound.fresh(); }
        else { stamp(el, 'Дубль', 'dup'); await fx.wait(150); await burn(el, true); }
      }));
    };

    let busy = false;
    let shown = 0;
    const finish = async () => {
      allBtn.hidden = true;
      await fx.wait(400);
      setTitle(fresh ? `Новых карт: ${fresh} из ${cards.length}` : 'Все карты уже были в коллекции');
      setCaption(null);
      closeBtn.hidden = false;
      fx.springTo(closeBtn, [{transform: 'translateY(14px)', opacity: 0}, {transform: 'none', opacity: 1}], {duration: .7, bounce: .1, delay: 300, fill: 'both'});
      closeBtn.focus({preventScroll: true});
      if (data.collector) {
        await fx.wait(1200);
        await celebrate('Коллекционер РефСейл', 'Коллекция собрана! Титул, золотая рамка и эффект ника уже ваши.');
      }
    };
    /** С нажатой карты — крупный план каждой по очереди, пока игрок не выберет «остальные сразу». */
    const run = async first => {
      if (busy) return;
      busy = true;
      allBtn.hidden = true;
      setTitle('');
      let el = first;
      while (el) {
        shown += 1;
        const choice = await spotlight(el, shown);
        if (choice === 'rest') { await quickReveal(unopened()); break; }
        el = unopened()[0];
      }
      finish();
    };
    els.forEach(el => {
      el.addEventListener('click', () => { if (!el.classList.contains('is-flipped')) run(el); });
      el.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !el.classList.contains('is-flipped')) { e.preventDefault(); run(el); } });
      el.addEventListener('pointerenter', () => { if (!busy && !el.classList.contains('is-flipped')) fx.sound.hover(); });
    });
    allBtn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      allBtn.hidden = true;
      setTitle('');
      await quickReveal(unopened());
      finish();
    });
    const done = options.done
      ? () => { stopDust(); fx.setSpeed(1); fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: 400}).finished.then(() => root.remove()); button.disabled = false; options.done(); }
      : () => { stopDust(); window.PokerUI?.flashNext?.(fresh ? `В коллекции +${fresh}` : 'Все карты пака уже были в коллекции', 'success'); location.reload(); };
    closeBtn.addEventListener('click', done);
  };

  window.PokerCards = {html, back, pick, request, fx, flipCard, flip, stamp, burn, stake, duel, luck, luckStart, result, celebrate, openPack, holo, walkout};

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('[data-pack-open]')?.addEventListener('click', event => openPack(event.currentTarget));
  });
})();
