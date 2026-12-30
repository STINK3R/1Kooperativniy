/*
 * Получение наград: монеты летят от награды в кошелёк, а подарки и призы игрок распаковывает.
 *
 * Баланс и вещи начисляет сервер, здесь — только показ. Поэтому любой сбой анимации, обрыв
 * связи или повторное нажатие на награду не влияют: кнопки и кошелёк сверяются с сервером.
 *
 * PokerRewards.collect({from, coins, dice, balance}) — монеты и кости летят в кошелёк;
 * PokerRewards.pour({from, to, coins}) — то же в любую точку (итог партии).
 */
(() => {
  'use strict';
  const read = id => { try { return JSON.parse(document.getElementById(id)?.textContent || 'null'); } catch (_) { return null; } };
  const data = read('rewardData') || {};
  const art = data.art || {};
  const base = window.APP_BASE || '';
  const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';
  const $ = (selector, root = document) => root.querySelector(selector);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'}[ch]));
  const fmt = value => Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const calm = () => { try { return localStorage.getItem('pokerwars_motion') === 'calm'; } catch (_) { return false; } };
  const word = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many; };
  const NAMES = {
    coins: n => word(n, 'монета', 'монеты', 'монет'), dice: n => word(n, 'кость', 'кости', 'костей'),
    xp: () => 'опыта', packs: n => word(n, 'пак героев', 'пака героев', 'паков героев'),
  };
  const OUT = 'cubic-bezier(.16,1,.3,1)', BACK = 'cubic-bezier(.34,1.42,.5,1)', IN_OUT = 'cubic-bezier(.65,0,.35,1)';
  const play = (el, frames, options) => {
    if (!el?.animate) return Promise.resolve();
    return el.animate(frames, {fill: 'both', easing: OUT, ...options, duration: calm() ? Math.min(options.duration, 240) : options.duration, delay: calm() ? 0 : options.delay || 0}).finished.catch(() => {});
  };

  /** Запрос с повтором: награда выдаётся один раз, поэтому повторить после обрыва безопасно. */
  async function request(path, body, tries = 3) {
    for (let i = 1; ; i++) {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
      let response = null, json = null;
      try {
        response = await fetch(base + path, {
          method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal: stop.signal,
          headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrf()}, body: body ? JSON.stringify(body) : undefined,
        });
        json = await response.json();
      } catch (_) { /* нет связи или вместо ответа страница ошибки */ }
      clearTimeout(timer);
      if (json && response.ok && json.ok !== false) return json;
      if (json && response.status < 500 && response.status !== 429) throw Object.assign(new Error(json.error || 'Не получилось.'), {data: json});
      if (i >= tries) throw Object.assign(new Error('Нет связи с сервером. Награда не пропадёт — попробуйте ещё раз.'), {offline: true});
      await sleep(700 * i);
    }
  }

  /* ───────────── Звук ───────────── */
  const sound = (() => {
    let ctx = null;
    const on = () => { try { return localStorage.getItem('pokerwars_room_chat_sound') !== 'off'; } catch (_) { return true; } };
    const tone = (from, to, time, volume, delay = 0, type = 'sine') => {
      if (!on()) return;
      try {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        ctx = ctx || new Audio();
        if (ctx.state === 'suspended') { ctx.resume().catch(() => {}); if (!navigator.userActivation?.hasBeenActive) return; }
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
        o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + time);
        g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(volume, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + time);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + time + .03);
      } catch (_) { /* звук необязателен */ }
    };
    return {
      coin: i => { const f = 1180 * Math.pow(1.0595, Math.min(i, 12)); tone(f, f * 1.5, .16, .035); },
      scatter: () => [0, 1, 2, 3].forEach(i => tone(1500 + i * 220, 1900 + i * 220, .1, .022, i * .05)),
      thump: () => tone(150, 48, .32, .16),
      rattle: () => [0, 1, 2].forEach(i => tone(240, 160, .07, .05, i * .16, 'triangle')),
      open: () => { tone(300, 900, .3, .05, 0, 'triangle'); [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, .7, .035, .14 + i * .07)); },
      pop: () => tone(620, 1180, .16, .045),
    };
  })();

  /* ───────────── Полёт монет: один холст поверх страницы ───────────── */
  const SPRITES = {coins: {url: art.coin, frames: 24, cols: 6, cell: 104, glow: '255,196,84'}, dice: {url: art.dice, frames: 24, cols: 6, cell: 104, glow: '176,132,255'}};
  const loadSprite = kind => {
    const s = SPRITES[kind];
    s.ready = s.ready || (async () => { if (!s.url) return null; const img = new Image(); img.src = s.url; try { await img.decode(); return img; } catch (_) { s.ready = null; return null; } })();
    return s.ready;
  };
  const sky = (() => {
    let canvas = null, ctx = null, raf = 0, scale = 1;
    const jobs = new Set();
    const glow = {};
    const dot = rgb => {
      if (glow[rgb]) return glow[rgb];
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, `rgba(${rgb},.85)`); g.addColorStop(.4, `rgba(${rgb},.28)`); g.addColorStop(1, `rgba(${rgb},0)`);
      x.fillStyle = g; x.fillRect(0, 0, 64, 64);
      return (glow[rgb] = c);
    };
    const size = () => {
      scale = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(innerWidth * scale); canvas.height = Math.round(innerHeight * scale);
    };
    const step = now => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      jobs.forEach(job => { if (!job(ctx, now, dot)) jobs.delete(job); });
      if (jobs.size) { raf = requestAnimationFrame(step); return; }
      raf = 0; canvas.remove(); canvas = null; removeEventListener('resize', size);
    };
    return job => {
      if (!canvas) {
        canvas = document.createElement('canvas'); canvas.className = 'rw-sky'; canvas.setAttribute('aria-hidden', 'true');
        document.body.appendChild(canvas); ctx = canvas.getContext('2d'); size(); addEventListener('resize', size);
      }
      jobs.add(job);
      if (!raf) raf = requestAnimationFrame(step);
    };
  })();
  const middle = target => {
    if (Array.isArray(target)) return target;
    const r = target.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  const easeOut = t => 1 - Math.pow(1 - t, 3), easeIn = t => Math.pow(t, 2.3);

  /**
   * Монеты разлетаются веером от награды, на миг зависают и по дуге уходят в цель.
   * onLand(доля) вызывается на каждую приземлившуюся монету.
   */
  async function fly(kind, from, to, count, onLand) {
    const img = await loadSprite(kind);
    if (!img) { onLand(1); return; }
    const s = SPRITES[kind], [x0, y0] = middle(from), size = innerWidth < 640 ? 34 : 40;
    const spread = Math.min(120, innerWidth * .24);
    const list = Array.from({length: count}, (_, i) => {
      const angle = -Math.PI / 2 + (i / Math.max(1, count - 1) - .5) * Math.PI * 1.5 + rand(-.16, .16), far = spread * rand(.42, 1);
      return {
        at: i * 46, x1: Math.min(innerWidth - 22, Math.max(22, x0 + Math.cos(angle) * far)), y1: Math.min(innerHeight - 24, Math.max(24, y0 + Math.sin(angle) * far * .8)),
        out: rand(560, 700), hang: rand(90, 210), go: rand(760, 920), spin: rand(0, 24), speed: rand(.022, .034), size: size * rand(.86, 1.08), bend: rand(-1, 1), trail: [], done: false,
      };
    });
    const sparks = [];
    await new Promise(resolve => {
      const start = performance.now();
      let landed = 0, last = start;
      sky((ctx, now, dot) => {
        const dt = Math.min(40, now - last); last = now;
        const [tx, ty] = middle(to());
        for (const p of list) {
          let t = now - start - p.at;
          if (t < 0 || p.done) continue;
          p.spin += p.speed * dt;
          let x, y, k = 1, alpha = 1, going = false;
          if (t < p.out) { const e = easeOut(t / p.out); x = x0 + (p.x1 - x0) * e; y = y0 + (p.y1 - y0) * e; k = .35 + .65 * e; alpha = Math.min(1, t / 120); }
          else if ((t -= p.out) < p.hang) { x = p.x1; y = p.y1 + Math.sin(t / p.hang * Math.PI) * 3; }
          else {
            const u = Math.min(1, (t - p.hang) / p.go), e = easeIn(u), mx = (p.x1 + tx) / 2 + (p.y1 - ty) * .22 * p.bend, my = Math.min(p.y1, ty) + Math.abs(p.y1 - ty) * .42;
            x = (1 - e) * (1 - e) * p.x1 + 2 * (1 - e) * e * mx + e * e * tx; y = (1 - e) * (1 - e) * p.y1 + 2 * (1 - e) * e * my + e * e * ty;
            k = 1 - .42 * e; going = true;
            if (u >= 1) {
              p.done = true; landed++; onLand(1 / count); sound.coin(landed);
              for (let i = 0; i < 5; i++) { const a = rand(0, Math.PI * 2), v = rand(.03, .09); sparks.push({x: tx, y: ty, vx: Math.cos(a) * v, vy: Math.sin(a) * v, born: now, life: rand(320, 520), r: rand(3, 6)}); }
              continue;
            }
          }
          if (going) {
            p.trail.push([x, y]); if (p.trail.length > 9) p.trail.shift();
            ctx.globalCompositeOperation = 'lighter';
            p.trail.forEach(([qx, qy], i) => { const f = (i + 1) / p.trail.length, r = p.size * k * .52 * f; ctx.globalAlpha = .3 * f; ctx.drawImage(dot(s.glow), qx - r, qy - r, r * 2, r * 2); });
            ctx.globalCompositeOperation = 'source-over';
          }
          const f = Math.floor(p.spin) % s.frames, d = p.size * k;
          ctx.globalAlpha = alpha;
          ctx.drawImage(img, (f % s.cols) * s.cell, Math.floor(f / s.cols) * s.cell, s.cell, s.cell, x - d / 2, y - d / 2, d, d);
        }
        for (const q of sparks) {
          const life = (now - q.born) / q.life;
          if (life >= 1) continue;
          q.x += q.vx * dt; q.y += q.vy * dt;
          ctx.globalAlpha = 1 - life; const r = q.r * (1 - life * .5); ctx.drawImage(dot(s.glow), q.x - r, q.y - r, r * 2, r * 2);
        }
        ctx.globalAlpha = 1;
        const alive = landed < count || sparks.some(q => now - q.born < q.life);
        if (landed >= count) resolve();
        return alive;
      });
    });
  }
  const pieces = (kind, amount) => kind === 'dice' ? Math.max(3, Math.min(10, amount)) : Math.round(Math.max(7, Math.min(18, 3 + Math.log10(Math.max(10, amount)) * 4)));

  /* Кошелёк в шапке: число докручивается до баланса, а не прыгает */
  const wallet = (() => {
    const make = (kind, value) => {
      const el = $(`[data-wallet-${kind}]`);
      const state = {el, chip: el?.closest('a') || null, shown: Number(value || 0), goal: Number(value || 0), raf: 0};
      const step = () => {
        const gap = state.goal - state.shown;
        state.shown = Math.abs(gap) < 1 ? state.goal : state.shown + gap * .14;
        if (state.el) state.el.textContent = fmt(state.shown);
        state.raf = state.shown === state.goal ? 0 : requestAnimationFrame(step);
      };
      state.to = value => { state.goal = Math.max(0, value); if (!state.raf) state.raf = requestAnimationFrame(step); };
      state.put = value => { cancelAnimationFrame(state.raf); state.raf = 0; state.goal = state.shown = Math.max(0, value); if (state.el) state.el.textContent = fmt(state.shown); };
      state.visible = () => { const r = state.chip?.getBoundingClientRect(); return Boolean(r && r.width && r.bottom > 0 && r.top < innerHeight); };
      return state;
    };
    return {coins: make('coins', data.coins), dice: make('dice', data.dice)};
  })();
  const bump = chip => {
    const icon = chip?.querySelector('.game-icon');
    if (!icon || calm() || icon.dataset.bump) return;
    icon.dataset.bump = '1';
    play(icon, [{transform: 'scale(1)'}, {transform: 'scale(1.34)', offset: .35}, {transform: 'scale(1)'}], {duration: 260, fill: 'none'}).then(() => delete icon.dataset.bump);
  };
  const plus = (chip, kind, amount) => {
    if (!chip) return;
    const r = chip.getBoundingClientRect(), el = document.createElement('span');
    el.className = `rw-plus is-${kind}`; el.textContent = '+' + fmt(amount);
    el.style.left = Math.max(44, Math.min(innerWidth - 44, r.left + r.width / 2)) + 'px'; el.style.top = r.bottom + 6 + 'px';
    document.body.appendChild(el);
    el.animate([{opacity: 0, transform: 'translate(-50%,-8px) scale(.8)'}, {opacity: 1, transform: 'translate(-50%,4px) scale(1)', offset: .14}, {opacity: 1, transform: 'translate(-50%,6px) scale(1)', offset: .78}, {opacity: 0, transform: 'translate(-50%,14px) scale(1)'}], {duration: 2600, easing: 'ease-out'}).finished.catch(() => {}).then(() => el.remove());
  };

  /** Награда → кошелёк. balance — баланс от сервера: на нём кошелёк и остановится. */
  async function collect({from, coins = 0, dice = 0, balance = null}) {
    const end = {coins: balance ? Number(balance.coins) : wallet.coins.goal + coins, dice: balance ? Number(balance.dice) : wallet.dice.goal + dice};
    await Promise.all([['coins', coins], ['dice', dice]].map(async ([kind, amount], i) => {
      const w = wallet[kind];
      if (amount <= 0) { w.to(end[kind]); return; }
      const start = Math.max(0, end[kind] - amount), source = Array.isArray(from) || from instanceof Element ? from : from?.[kind];
      if (calm() || !w.visible() || !source || document.hidden) { w.to(end[kind]); plus(w.visible() ? w.chip : null, kind, amount); return; }
      w.put(Math.min(w.shown, start));
      const at = middle(source);
      if (i && coins > 0) await sleep(260); else sound.scatter();
      let got = 0, first = true;
      await fly(kind, at, () => w.chip.querySelector('.game-icon') || w.chip, pieces(kind, amount), part => {
        got += part; w.to(start + amount * Math.min(1, got)); bump(w.chip);
        if (first) { first = false; plus(w.chip, kind, amount); }
      });
      w.to(end[kind]);
    }));
  }

  /** Монеты из точки в точку: банк партии на итоговом окне. */
  async function pour({from, to, coins, onPart = () => {}}) {
    if (calm() || !from || !to || document.hidden) { onPart(1); return; }
    let got = 0;
    sound.scatter();
    await fly('coins', middle(from), () => to, pieces('coins', coins), part => { got += part; onPart(Math.min(1, got)); });
    onPart(1);
  }

  /** Конфетти из коробки: золото и цвет ленты, падают и тают. */
  function confetti(x, y, colors) {
    if (calm()) return;
    const bits = Array.from({length: innerWidth < 640 ? 44 : 64}, () => {
      const a = -Math.PI / 2 + rand(-.62, .62), v = rand(.42, 1.02);
      return {x: x + rand(-26, 26), y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: rand(5, 9), h: rand(8, 15), r: rand(0, 6.3), vr: rand(-.008, .008), tilt: rand(0, 6.3), vt: rand(.004, .011), color: colors[Math.floor(Math.random() * colors.length)], life: rand(1500, 2500)};
    });
    const start = performance.now(); let last = start;
    sky((ctx, now) => {
      const dt = Math.min(40, now - last), age = now - start; last = now;
      let alive = false;
      for (const b of bits) {
        if (age > b.life) continue;
        alive = true;
        b.vy += .00125 * dt; b.vx *= Math.pow(.9985, dt); b.vy *= Math.pow(.9992, dt);
        b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt; b.tilt += b.vt * dt;
        ctx.save(); ctx.globalAlpha = Math.min(1, (b.life - age) / 500); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.scale(1, Math.cos(b.tilt)); ctx.fillStyle = b.color;
        ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore();
      }
      return alive;
    });
  }

  /* ───────────── Подарочная коробка ───────────── */
  const BOX = {gift: 'violet', tournament: 'ruby', card: 'violet', bonus: 'violet'};
  const FLAKES = {green: ['#ffd98a', '#f0b440', '#34d399', '#fff3d0'], ruby: ['#ffd98a', '#f0b440', '#ff6b81', '#fff3d0'], violet: ['#ffd98a', '#f0b440', '#a78bfa', '#fff3d0']};
  const ready = src => new Promise(resolve => { if (!src) { resolve(); return; } const img = new Image(); img.onload = img.onerror = resolve; img.src = src; if (img.complete) resolve(); });

  function lootHtml(item) {
    const n = Number(item.amount || 0), until = item.until ? `<small class="rw-until">${esc(item.until)}</small>` : '';
    const amount = (cls, pic) => `<div class="rw-item is-${cls}"><span class="rw-art">${pic}</span><b data-count="${n}">+${fmt(n)}</b><small>${NAMES[cls](n)}</small>${until}</div>`;
    switch (item.type) {
      case 'coins': return amount('coins', '<i class="rw-coin"></i><i class="rw-coin"></i><i class="rw-coin"></i>');
      case 'dice': return amount('dice', '<i class="rw-die"></i><i class="rw-die"></i>');
      case 'xp': return amount('xp', '<i class="rw-xp">XP</i>');
      case 'packs': return amount('packs', `<i class="rw-back"></i><i class="rw-back"></i><i class="rw-back"></i>`);
      case 'thing': return `<div class="rw-item is-thing"><span class="rw-art">${item.image ? `<img src="${esc(item.image)}" alt="">` : `<svg class="game-icon"><use href="${base}/assets/icons.svg#icon-gift"></use></svg>`}</span><b>${esc(item.title)}</b>${until}</div>`;
      case 'gifs': return `<div class="rw-item is-gifs"><span class="rw-art">${(item.images || []).map(src => `<img src="${esc(src)}" alt="">`).join('')}</span><b>${esc(item.title)}</b></div>`;
      default: return item.html ? `<div class="rw-item is-${esc(item.type)}"><span class="rw-art">${item.html}</span><b>${esc(item.title)}</b></div>` : '';
    }
  }

  /** Несколько коробок одним разом: одинаковое складываем. */
  function merge(list) {
    const items = [];
    list.flatMap(r => r.items).forEach(item => {
      const same = ['coins', 'dice', 'xp', 'packs'].includes(item.type) && items.find(other => other.type === item.type && other.until === item.until);
      if (same) same.amount += item.amount; else items.push({...item});
    });
    const links = list.filter(r => r.link), thing = links.find(r => r.items.some(i => i.type === 'thing')) || links[0];
    return {ids: list.map(r => r.id), kind: 'tournament', title: 'Ваши подарки', message: list.map(r => r.title).join(' · '), items, link: thing?.link || '', link_label: thing?.link_label || ''};
  }

  /**
   * Одна коробка: появляется, ждёт нажатия, крышка слетает, из неё поднимается награда.
   * Возвращает {result: 'done'|'later'|'all', from: {coins, dice}} — откуда лететь монетам.
   */
  function unwrap(reward, more) {
    return new Promise(resolve => {
      const tone = BOX[reward.kind] || 'green', root = document.createElement('div');
      root.className = `rw is-${tone}`; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'rwTitle');
      const wide = reward.items.length > 3;
      root.innerHTML = `<div class="rw-bg"></div><div class="rw-stage">
        <header class="rw-head"><h2 id="rwTitle">${esc(reward.title)}</h2><p>${esc(reward.message)}</p></header>
        <div class="rw-scene">
          <span class="rw-rays"></span><span class="rw-light"></span><span class="rw-floor"></span>
          <span class="rw-part rw-back-part"><img src="${esc(art[tone + 'Body'])}" alt=""><i class="rw-mouth"></i></span>
          <div class="rw-loot${wide ? ' is-many' : ''}">${reward.items.map(lootHtml).join('')}</div>
          <span class="rw-part rw-front"><img src="${esc(art[tone + 'Body'])}" alt=""></span>
          <span class="rw-part rw-lid"><img src="${esc(art[tone + 'Lid'])}" alt=""></span>
          <button class="rw-tap" type="button" aria-label="Открыть подарок"></button>
        </div>
        <footer class="rw-actions"><button class="cl-btn is-primary rw-main" type="button">Открыть</button><button class="rw-later" type="button">${more ? `Открыть все сразу (${more + 1})` : 'Позже'}</button></footer></div>`;
      const q = selector => root.querySelector(selector);
      const main = q('.rw-main'), later = q('.rw-later'), parts = [q('.rw-back-part'), q('.rw-front'), q('.rw-lid')], lid = q('.rw-lid img');
      const items = [...root.querySelectorAll('.rw-item')], before = document.activeElement;
      let opened = false, closed = false, idle = 0, size = 1;
      /** Наград много или телефон низкий: сначала уменьшаем картинки, потом всё вместе, чтобы не заходили на заголовок. */
      const fit = () => {
        const loot = q('.rw-loot'), free = loot.getBoundingClientRect().bottom - q('.rw-head').getBoundingClientRect().bottom - 14;
        for (const [tight, scale] of [[0, 1], [0, .94], [1, 1], [1, .94], [1, .88], [1, .82], [1, .76], [1, .7], [1, .6]]) {
          size = scale; loot.classList.toggle('is-tight', Boolean(tight));
          loot.style.width = `${100 / size}%`; loot.style.left = `${(1 - 1 / size) * 50}%`; loot.style.scale = size;
          if (loot.offsetHeight * size <= free) break;
        }
      };

      const close = result => {
        if (closed) return;
        closed = true; clearInterval(idle); document.removeEventListener('keydown', onKey, true);
        const from = {coins: null, dice: null};
        ['coins', 'dice'].forEach(kind => { const el = q(`.rw-item.is-${kind} .rw-art`); if (el && opened) from[kind] = middle(el); });
        document.body.classList.remove('cl-lock');
        play(root, [{opacity: 1}, {opacity: 0}], {duration: 520, easing: 'ease-in-out'}).then(() => root.remove());
        before?.focus?.({preventScroll: true});
        resolve({result, from, opened});
      };
      const onKey = event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(opened ? 'done' : 'later'); }
        if (event.key === 'Tab') { event.preventDefault(); const able = [main, later].filter(b => !b.hidden && !b.disabled); (document.activeElement === able[0] ? able[able.length - 1] : able[0])?.focus(); }
      };

      const open = async () => {
        if (opened || closed) return;
        opened = true; clearInterval(idle);
        const ids = reward.ids || [reward.id];
        // Закрыл страницу на середине — коробка всё равно считается открытой: награда уже на счету
        request('/api/rewards.php', {action: 'seen', ids}).then(() => window.PokerCounts?.()).catch(() => {});
        main.disabled = true; later.hidden = true; q('.rw-tap').hidden = true;
        root.classList.add('is-open');
        parts.forEach(el => el.getAnimations().forEach(a => a.cancel()));
        lid.getAnimations().forEach(a => a.cancel());
        if (!calm()) {
          sound.rattle();
          // Замах: коробка приседает и дрожит всё сильнее
          await Promise.all(parts.map(el => play(el, [
            {transform: 'none'}, {transform: 'scale(1.03,.95) rotate(-1.2deg)', offset: .2}, {transform: 'scale(1.03,.95) rotate(1.4deg)', offset: .38}, {transform: 'scale(1.04,.94) rotate(-1.9deg)', offset: .56},
            {transform: 'scale(1.05,.92) rotate(1.6deg)', offset: .74}, {transform: 'scale(1.07,.88) rotate(0)'},
          ], {duration: 760, easing: 'ease-in-out'})));
        }
        if (closed) return;
        sound.open(); sound.thump();
        const box = parts[0].getBoundingClientRect();
        confetti(box.left + box.width / 2, box.top + box.height * .45, FLAKES[tone]);
        play(q('.rw-light'), [{opacity: 0, transform: 'scale(.4)'}, {opacity: 1, transform: 'scale(1)'}], {duration: 1100});
        play(q('.rw-rays'), [{opacity: 0, transform: 'scale(.6)'}, {opacity: 1, transform: 'scale(1)'}], {duration: 1500});
        play(q('.rw-mouth'), [{opacity: 0}, {opacity: 1}], {duration: 420});
        play(lid, [{transform: 'none', opacity: 1, easing: 'cubic-bezier(.12,.75,.35,1)'}, {transform: 'translate(34%,-78%) rotate(26deg)', opacity: 1, offset: .5, easing: 'cubic-bezier(.45,0,.85,.7)'}, {transform: 'translate(112%,-58%) rotate(74deg)', opacity: 0}], {duration: 1250, easing: 'linear'});
        // Коробка отпускает замах и опускается, освобождая место награде
        parts.forEach(el => play(el, [{transform: 'scale(1.07,.88)'}, {transform: 'scale(.95,1.08)', offset: .2}, {transform: 'translateY(var(--drop)) scale(.74)'}], {duration: 1200, easing: IN_OUT}));
        play(q('.rw-floor'), [{transform: 'none'}, {transform: 'translateY(var(--drop)) scale(.74)'}], {duration: 1200, easing: IN_OUT});
        await sleep(calm() ? 0 : 330);
        // Награда поднимается из коробки: сначала вверх, потом на своё место
        fit();
        const mouth = [box.left + box.width / 2, box.top + box.height * .56];
        await Promise.all(items.map((el, i) => {
          const [x, y] = middle(el), dx = (mouth[0] - x) / size, dy = (mouth[1] - y) / size, count = el.querySelector('[data-count]');
          setTimeout(() => sound.pop(), calm() ? 0 : i * 210 + 160);
          if (count && !calm()) roll(count, Number(count.dataset.count), 420 + i * 210);
          return play(el, [
            {opacity: 0, transform: `translate(${dx}px,${dy}px) scale(.18)`, easing: 'cubic-bezier(.2,.7,.35,1)'},
            {opacity: 1, transform: `translate(${dx * .45}px,${dy * .1 - 34}px) scale(1.06)`, offset: .55, easing: 'cubic-bezier(.45,0,.3,1)'},
            {opacity: 1, transform: 'none'},
          ], {duration: 1150, delay: i * 210, easing: 'linear'});
        }));
        if (closed) return;
        root.classList.add('is-shown');
        const value = reward.items.some(i => i.type === 'coins' || i.type === 'dice');
        main.disabled = false; main.textContent = reward.link ? reward.link_label || 'Перейти' : more ? 'Забрать и дальше' : value ? 'Забрать' : 'Отлично';
        later.hidden = !reward.link; later.textContent = 'Позже';
        play(main, [{opacity: 0, transform: 'translateY(10px)'}, {opacity: 1, transform: 'none'}], {duration: 460});
        main.focus({preventScroll: true});
      };

      main.addEventListener('click', () => { if (!opened) { open(); return; } if (reward.link) { window.PokerGo(reward.link); return; } close('done'); });
      later.addEventListener('click', () => close(opened ? 'done' : more ? 'all' : 'later'));
      q('.rw-tap').addEventListener('click', open);
      document.addEventListener('keydown', onKey, true);

      Promise.race([Promise.all([ready(art[tone + 'Body']), ready(art[tone + 'Lid']), ...reward.items.map(i => ready(i.image))]), sleep(4000)]).then(() => {
        document.body.appendChild(root); document.body.classList.add('cl-lock');
        window.Dice3D?.preview?.(root);
        const drop = Math.min(120, innerHeight * .13); root.style.setProperty('--drop', drop + 'px');
        play(root, [{opacity: 0}, {opacity: 1}], {duration: 420, easing: 'ease-out'});
        play(q('.rw-head'), [{opacity: 0, transform: 'translateY(16px)'}, {opacity: 1, transform: 'none'}], {duration: 720, delay: 260});
        play(q('.rw-actions'), [{opacity: 0, transform: 'translateY(16px)'}, {opacity: 1, transform: 'none'}], {duration: 720, delay: 720});
        setTimeout(() => sound.thump(), calm() ? 0 : 420);
        play(q('.rw-floor'), [{opacity: 0, transform: 'scale(.3)'}, {opacity: 1, transform: 'none'}], {duration: 520, delay: 120});
        Promise.all(parts.map(el => play(el, [
          {opacity: 0, transform: 'translateY(-46vh) scale(.94,1.06)', easing: 'cubic-bezier(.5,.05,.9,.5)'}, {opacity: 1, transform: 'translateY(0) scale(.98,1.03)', offset: .44, easing: 'cubic-bezier(.2,.7,.4,1)'},
          {opacity: 1, transform: 'translateY(0) scale(1.09,.86)', offset: .56, easing: 'cubic-bezier(.3,.6,.4,1)'}, {opacity: 1, transform: 'translateY(-10px) scale(.98,1.03)', offset: .74, easing: IN_OUT},
          {opacity: 1, transform: 'none'},
        ], {duration: 1050, easing: 'linear'}))).then(() => {
          if (opened || closed || calm()) return;
          // В коробке что-то есть: время от времени она вздрагивает, а крышка приподнимается
          const nudge = () => {
            if (opened || closed || document.hidden) return;
            parts.forEach(el => play(el, [{transform: 'none'}, {transform: 'rotate(-2.2deg) translateY(-3px)', offset: .22}, {transform: 'rotate(2deg) translateY(-5px)', offset: .48}, {transform: 'rotate(-1deg)', offset: .74}, {transform: 'none'}], {duration: 900, easing: 'ease-in-out', fill: 'none'}));
            play(lid, [{transform: 'none'}, {transform: 'translateY(-2.6%) rotate(-1.4deg)', offset: .45}, {transform: 'none'}], {duration: 900, easing: 'ease-in-out', fill: 'none'});
          };
          idle = setInterval(nudge, 2600); setTimeout(nudge, 500);
        });
        main.focus({preventScroll: true});
      });
    });
  }
  function roll(el, value, delay) {
    const start = performance.now() + delay;
    el.textContent = '+0';
    const step = now => { const t = Math.min(1, Math.max(0, (now - start) / 900)); el.textContent = '+' + fmt(value * easeOut(t)); if (t < 1 && el.isConnected) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  let showing = false, queue = data.rewards || [], pill = null;
  const sums = list => list.flatMap(r => r.items).reduce((a, i) => { if (i.type === 'coins' || i.type === 'dice') a[i.type] += Number(i.amount); return a; }, {coins: 0, dice: 0});
  /** Открыть все ждущие коробки по очереди. */
  async function present() {
    if (showing || !queue.length) return;
    showing = true; hidePill(); loadSprite('coins');
    if (sums(queue).dice) loadSprite('dice');
    try {
      while (queue.length) {
        let reward = queue[0], rest = queue.slice(1), {result, from, opened} = await unwrap(reward, rest.length);
        if (result === 'all') { reward = merge(queue); rest = []; ({result, from, opened} = await unwrap(reward, 0)); }
        if (!opened) break;
        queue = rest;
        const got = sums([reward]), now = await request('/api/rewards.php').catch(() => null);
        // Баланс сервера уже включает то, что лежит в ещё не открытых коробках
        const ahead = sums(queue);
        const move = collect({from, ...got, balance: now ? {coins: now.coins - ahead.coins, dice: now.dice - ahead.dice} : {coins: wallet.coins.goal, dice: wallet.dice.goal}});
        if (!queue.length) await move; else await Promise.race([move, sleep(1900)]);
      }
    } finally { showing = false; if (queue.length) showPill(); }
  }
  function showPill() {
    if (pill || showing || !queue.length) return;
    pill = document.createElement('button');
    pill.type = 'button'; pill.className = 'rw-pill';
    pill.innerHTML = `<span class="rw-pill-box"><img src="${esc(art.greenBody)}" alt=""><img src="${esc(art.greenLid)}" alt=""></span><span><b>${queue.length > 1 ? `Вас ждут подарки: ${queue.length}` : esc(queue[0].title)}</b><small>Нажмите, чтобы открыть</small></span>`;
    pill.addEventListener('click', present);
    document.body.appendChild(pill);
  }
  function hidePill() { pill?.remove(); pill = null; }
  const busyScreen = () => [...document.querySelectorAll('[aria-modal="true"], .gd, .cc-reveal, .cl-modal, .fx-celebrate')].some(el => !el.hidden && el.getClientRects().length);

  /* ───────────── Задания: «Забрать» без перезагрузки страницы ───────────── */
  const done = row => {
    const button = $('[data-claim-task]', row);
    if (!button) return;
    const label = document.createElement('span');
    label.className = 'cl-btn is-sm is-done rw-done'; label.textContent = 'Получено';
    button.replaceWith(label); row.classList.remove('is-ready'); row.classList.add('is-claimed', 'is-fresh');
  };
  const rows = () => [...document.querySelectorAll('[data-task]')];
  /** Привести список к состоянию на сервере: после обрыва, возврата назад, нового дня. */
  function syncTasks(tasks) {
    if (!tasks || !rows().length) return;
    let stale = false;
    rows().forEach(row => {
      const t = tasks.find(item => item.key === row.dataset.task);
      if (!t) { stale = true; return; }
      if (t.claimed) done(row);
      else if (row.classList.contains('is-claimed') || Boolean($('[data-claim-task]', row)) !== t.completed) stale = true;
    });
    const ready = tasks.filter(t => t.completed && !t.claimed).length;
    document.querySelectorAll('[data-nav-badge="missions"] .cl-badge').forEach(el => { if (ready) el.textContent = String(ready); else el.remove(); });
    // Появилось новое (наступил следующий день, выполнено ещё одно) — обновим страницу целиком
    if (stale && !document.querySelector('.rw')) window.PokerGo();
  }
  async function claim(button) {
    const row = button.closest('[data-task]');
    if (row.dataset.busy) return;
    row.dataset.busy = '1'; button.classList.add('is-busy'); button.setAttribute('aria-busy', 'true');
    loadSprite('coins'); if ($('.is-dice', row)) loadSprite('dice');
    try {
      const answer = await request('/api/daily_task_claim.php', {task_key: button.dataset.claimTask});
      const at = {coins: $('.is-coin .game-icon', row) || button, dice: $('.is-dice .game-icon', row) || button};
      const from = {coins: middle(at.coins), dice: middle(at.dice)};
      done(row);
      // already: прошлое нажатие дошло до сервера, а ответ потерялся. Монет на экране ещё не было — покажем сейчас
      const seen = answer.already && wallet.coins.goal >= answer.coins && wallet.dice.goal >= answer.dice;
      if (seen) { wallet.coins.to(answer.coins); wallet.dice.to(answer.dice); }
      else await collect({from, coins: answer.reward.coins, dice: answer.reward.dice, balance: answer});
      syncTasks(answer.tasks); window.PokerCounts?.();
    } catch (error) {
      button.classList.remove('is-busy'); button.removeAttribute('aria-busy');
      window.PokerUI?.toast(error.message, 'error');
      if (error.data?.tasks) setTimeout(() => syncTasks(error.data.tasks), 1600);
    } finally { delete row.dataset.busy; }
  }
  document.addEventListener('click', event => { const button = event.target.closest?.('[data-claim-task]'); if (button) claim(button); });

  /** Аватар общий с RefSale: сменили там и вернулись — здесь он меняется сам. */
  function myAvatar(url) {
    if (typeof url !== 'string') return;
    document.querySelectorAll('[data-my-avatar-box]').forEach(box => {
      const old = $('[data-my-avatar]', box);
      if ((old?.getAttribute('src') || '') === url) return;
      if (!url) { old?.remove(); return; }
      const img = new Image();
      img.alt = ''; img.dataset.myAvatar = '';
      img.onload = () => { old?.remove(); box.querySelector('b')?.after(img); play(img, [{opacity: 0}, {opacity: 1}], {duration: 420}); };
      img.src = url;
    });
  }

  /* ───────────── Сверка с сервером: вернулись назад, развернули вкладку ───────────── */
  let checked = Date.now();
  async function refresh() {
    if (!document.getElementById('rewardData')?.dataset.boxes || showing || document.querySelector('[data-task][data-busy]')) return;
    checked = Date.now();
    let now;
    try { now = await request('/api/rewards.php', null, 1); } catch (_) { return; }
    if (showing || document.querySelector('[data-task][data-busy]')) return;
    queue = now.rewards || [];
    wallet.coins.to(now.coins); wallet.dice.to(now.dice);
    myAvatar(now.avatar);
    syncTasks(now.tasks);
    hidePill(); showPill();
  }
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - checked > 20000) refresh(); });
  /** app.js сообщает, сколько коробок ждёт: пришёл подарок, пока страница открыта. */
  document.addEventListener('poker:rewards', event => { if (Number(event.detail) !== queue.length && !showing) refresh(); });

  const start = async () => {
    if (!document.getElementById('rewardData')?.dataset.boxes) return;
    if ($('[data-claim-task]') || data.gain) { loadSprite('coins'); if ($('.cl-task .is-dice')) loadSprite('dice'); }
    await (window.PokerLoader?.done || Promise.resolve());
    if (data.gain) {
      const gain = data.gain, source = (gain.from && $(gain.from)) || $('.cl-flash') || [innerWidth / 2, innerHeight / 2];
      wallet.coins.put(data.coins - gain.coins); wallet.dice.put(data.dice - gain.dice);
      await sleep(250);
      await collect({from: source, coins: gain.coins, dice: gain.dice, balance: data});
    }
    if (!queue.length) return;
    await sleep(450);
    if (busyScreen() || document.hidden) showPill(); else present();
  };
  /** Метка нажатия: повтор запроса с ней не сделает действие второй раз. */
  const attempt = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12).padEnd(10, '0');
  window.PokerRewards = {request, attempt, collect, pour, wallet, present, refresh};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
