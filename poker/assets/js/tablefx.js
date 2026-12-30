/*
 * Анимации игрового стола: объёмные кости, полёт очков, передача хода, итог партии.
 * Только картинка: правила, очки и ходы считает сервер, а game.js зовёт этот модуль
 * и обязан работать, даже если его нет. Двигаем только transform и opacity.
 */
window.TableFx = (() => {
  'use strict';
  // Полные или спокойные анимации выбирает игрок (cards.js, меню стола)
  const reduce = () => Boolean(window.PokerMotion?.calm());
  const still = () => reduce() || document.hidden;
  const $ = s => document.querySelector(s);
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const DEG = Math.PI / 180;
  const cardFx = () => window.PokerCards?.fx;
  const play = (el, frames, options) => (el && el.animate && !reduce() ? el.animate(frames, options) : null);
  const EASE_OUT = 'cubic-bezier(.16,1,.3,1)';
  const EASE_BACK = 'cubic-bezier(.34,1.4,.5,1)';
  const center = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

  /* ── Объёмные кости ── */
  // Поворот грани на кубике, её нормаль и поворот всего кубика, при котором она смотрит на игрока
  const FACES = {
    1: {place: 'rotateY(0deg)', n: [0, 0, 1], show: [0, 0]},
    6: {place: 'rotateY(180deg)', n: [0, 0, -1], show: [0, 180]},
    2: {place: 'rotateY(90deg)', n: [1, 0, 0], show: [0, -90]},
    5: {place: 'rotateY(-90deg)', n: [-1, 0, 0], show: [0, 90]},
    3: {place: 'rotateX(90deg)', n: [0, -1, 0], show: [-90, 0]},
    4: {place: 'rotateX(-90deg)', n: [0, 1, 0], show: [90, 0]},
  };
  const PIPS = ['tl', 'tr', 'ml', 'mc', 'mr', 'bl', 'br'].map(p => `<i class="pip pip-${p}"></i>`).join('');
  const LIGHT = [-.35, -.55, .75];
  // Падение: высота в «костях», время в секундах. Два отскока, каждый слабее прежнего
  const G = 18, UP = 2.2, H0 = .9;
  const T1 = (UP + Math.sqrt(UP * UP + 2 * G * H0)) / G;
  const V1 = (G * T1 - UP) * .44, V2 = V1 * .4;
  const T2 = T1 + 2 * V1 / G, T3 = T2 + 2 * V2 / G;
  const fall = t => {
    if (t < T1) return H0 + UP * t - G * t * t / 2;
    if (t < T2) { const s = t - T1; return V1 * s - G * s * s / 2; }
    if (t < T3) { const s = t - T2; return V2 * s - G * s * s / 2; }
    return 0;
  };
  /** Кривая с заданной начальной скоростью и мягкой остановкой: вращение не «спотыкается» при броске. */
  const hermite = (from, delta, v0, dur, t) => {
    const s = clamp(t / dur, 0, 1), s2 = s * s, s3 = s2 * s;
    return from + v0 * dur * (s - 2 * s2 + s3) + delta * (3 * s2 - 2 * s3);
  };
  /** Ближайший поворот на нужную грань, до которого можно докатиться не разворачиваясь. */
  const settleDelta = (from, target, v, dur) => {
    const dir = v < 0 ? -1 : 1, need = Math.abs(v) * dur / 2.6;
    let d = (((target - from) * dir) % 360 + 360) % 360;
    while (d < need) d += 360;
    return d * dir;
  };

  let current = null;

  function buildCube(die) {
    const size = die.offsetWidth;
    // Готовые картинки кости (dice3d.js): катим их. Набор не загрузился — кубик на CSS
    const real = window.Dice3D?.of(die);
    if (real) {
      window.Dice3D.start(real);
      die.classList.add('is-cubed');
      return {die, real, cube: real.el, shadow: real.ground, size};
    }
    // Фон кости зависит от скина: берём готовый, пока кость не стала прозрачной
    const wasEmpty = die.dataset.value === '0';
    if (wasEmpty) die.dataset.value = '1';
    const css = getComputedStyle(die);
    const image = css.backgroundImage, shadow = css.boxShadow;
    if (wasEmpty) die.dataset.value = '0';
    const wrap = document.createElement('span');
    wrap.className = 'gt-cube-wrap';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = '<span class="gt-cube-shadow"></span><span class="gt-cube"></span>';
    const cube = wrap.querySelector('.gt-cube');
    const shades = [];
    Object.entries(FACES).forEach(([value, face]) => {
      // Подложка чуть глубже грани: закрывает щели в скруглённых углах и читается как фаска
      const under = document.createElement('span');
      under.className = 'gt-cube-under';
      under.style.transform = `${face.place} translateZ(${(size * .465).toFixed(2)}px)`;
      under.innerHTML = '<span class="gt-cube-shade"></span>';
      const el = document.createElement('span');
      el.className = 'gt-cube-face';
      el.dataset.value = value;
      el.style.backgroundImage = image;
      el.style.transform = `${face.place} translateZ(${size / 2}px)`;
      el.innerHTML = `<span class="gt-die-face">${PIPS}</span><span class="gt-cube-shade"></span>`;
      cube.append(under, el);
      shades.push({n: face.n, faces: [el, under], shade: [el.lastElementChild, under.lastElementChild], seen: true});
    });
    die.appendChild(wrap);
    // is-css прячет картинку лежащей кости: иначе под летящим кубиком видна вторая
    die.classList.add('is-cubed', 'is-css');
    return {die, wrap, cube, shadow: wrap.firstElementChild, shades, size, restShadow: shadow};
  }

  /**
   * Бросок. Кости собираются в горсть и крутятся, пока нет ответа сервера; land(values)
   * выбрасывает их на стол нужными гранями; done() убирает объём (плоская кость под ним такая же).
   */
  function roll({indices, onImpact} = {}) {
    current?.cancel();
    const all = [...document.querySelectorAll('.gt-die')];
    const dice = (indices || all.map((_, i) => i)).map(i => all[i]).filter(Boolean);
    const tray = $('#diceArea');
    const setValues = values => all.forEach((die, i) => { if (values?.[i]) die.dataset.value = String(values[i]); });
    if (!dice.length || !tray || still()) {
      return {
        land: async values => {
          setValues(values);
          if (!document.hidden) dice.forEach(d => d.animate?.([{opacity: .35}, {opacity: 1}], {duration: 200, easing: 'ease-out'}));
        }, done() {}, cancel() {},
      };
    }
    const [cx] = center(tray);
    const items = dice.map((die, k) => {
      const c = buildCube(die);
      const [x] = center(die);
      const a = k / dice.length * Math.PI * 2;
      const show = FACES[clamp(Number(die.dataset.value) || 1, 1, 6)].show;
      return Object.assign(c, {
        gx: (cx - x) * .5, orbit: a, spin: rand(4.2, 5.4), rx: show[0], ry: show[1], rz: 0,
        wx: rand(430, 640) * (Math.random() < .5 ? -1 : 1), wy: rand(430, 640) * (Math.random() < .5 ? -1 : 1), wz: rand(-70, 70),
        axis: k % 2 ? 'y' : 'x', side: clamp(Number(die.dataset.value) || 1, 1, 6), turn: 0, w: rand(470, 620),
        x: 0, y: 0, h: 0, delay: k * .05 + rand(0, .035), hits: 0, rest: false,
      });
    });
    const root = document.documentElement;
    root.classList.add('is-dice-rolling');
    let raf = 0, last = 0, t = 0, landing = null, dead = false, resolveLand = null, guard = 0;

    const paint = it => {
      const s = it.size;
      const lift = `translate3d(${it.x.toFixed(2)}px,${(it.y - it.h * s * .26).toFixed(2)}px,0) scale(${(1 + it.h * .17).toFixed(4)})`;
      it.cube.style.transform = it.real ? `${lift} rotate(${it.rz.toFixed(2)}deg)` : `${lift} perspective(${s * 8}px) translateZ(${-s / 2}px) rotateZ(${it.rz.toFixed(2)}deg) rotateX(${it.rx.toFixed(2)}deg) rotateY(${it.ry.toFixed(2)}deg)`;
      it.shadow.style.transform = `translate3d(${(it.x + it.h * s * .1).toFixed(2)}px,${(it.y + it.h * s * .3).toFixed(2)}px,0) scale(${(1 + it.h * .24).toFixed(3)})`;
      it.shadow.style.opacity = ((it.real ? 1 : .95) - Math.min(.5, it.h * .42)).toFixed(3);
      if (it.real) return;
      const ca = Math.cos(it.rx * DEG), sa = Math.sin(it.rx * DEG), cb = Math.cos(it.ry * DEG), sb = Math.sin(it.ry * DEG);
      const cz = Math.cos(it.rz * DEG), sz = Math.sin(it.rz * DEG);
      it.shades.forEach(f => {
        const n = f.n;
        const x1 = n[0] * cb + n[2] * sb, z1 = -n[0] * sb + n[2] * cb;
        const y2 = n[1] * ca - z1 * sa, z2 = n[1] * sa + z1 * ca;
        // Грань сзади или ребром к игроку: вторая рисовалась бы тонкой линией
        const seen = z2 > .035;
        if (seen !== f.seen) { f.seen = seen; f.faces.forEach(el => { el.style.visibility = seen ? '' : 'hidden'; }); }
        if (!seen) return;
        const x3 = x1 * cz - y2 * sz, y3 = x1 * sz + y2 * cz;
        const dark = clamp((LIGHT[2] - (x3 * LIGHT[0] + y3 * LIGHT[1] + z2 * LIGHT[2])) * .62, 0, .8).toFixed(3);
        f.shade.forEach(el => { el.style.opacity = dark; });
      });
    };
    const finishLand = () => {
      if (!resolveLand) return;
      clearTimeout(guard);
      const r = resolveLand; resolveLand = null; r();
    };
    const frame = now => {
      if (dead) return;
      const dt = Math.min(.034, (now - (last || now)) / 1000);
      last = now; t += dt;
      let moving = false;
      items.forEach(it => {
        const local = landing ? landing.t - it.delay : -1;
        if (local < 0) {
          // В горсти: вверх плавно, дальше кости перекатываются друг вокруг друга
          const k = clamp(t / .26, 0, 1), up = 1 - Math.pow(1 - k, 3);
          it.orbit += it.spin * dt;
          const s = it.size;
          it.x = up * (it.gx + Math.cos(it.orbit) * s * .3);
          it.y = up * (Math.sin(it.orbit) * s * .13 + s * .16);
          it.h = up * (H0 + Math.sin(it.orbit * 1.7) * .12);
          const w = .25 + .75 * up;
          it.rx += it.wx * w * dt; it.ry += it.wy * w * dt; it.rz += it.wz * w * dt;
          if (it.real) {
            // Кость уводит от себя верхнюю грань; четверть оборота — следующая сторона
            it.turn += it.w * w * dt;
            while (it.turn >= 90) { it.turn -= 90; it.side = window.Dice3D.BEFORE[it.axis][it.side]; }
            window.Dice3D.pose(it.real, it.axis, it.side, it.turn, clamp(1 - t / .14, 0, 1));
          }
          moving = true;
        } else {
          if (!it.from) {
            const show = FACES[it.value].show;
            it.from = {x: it.x, y: it.y, h: it.h, rx: it.rx, ry: it.ry, rz: it.rz};
            it.dx = settleDelta(it.rx, show[0], it.wx, T3);
            it.dy = settleDelta(it.ry, show[1], it.wy, T3);
            it.dz = Math.round(it.rz / 360) * 360 - it.rz;
            if (it.real) {
              it.roll = it.turn;
              while (it.roll < it.w * T3 / 2.6) it.roll += 90;
              it.facing = false;
            }
          }
          const f = it.from, q = Math.min(local, T3);
          it.rx = hermite(f.rx, it.dx, it.wx, T3, q);
          it.ry = hermite(f.ry, it.dy, it.wy, T3, q);
          it.rz = hermite(f.rz, it.dz, it.wz, T3, q);
          if (it.real) {
            // Осталось докатиться left градусов: грань считаем назад от выпавшей
            const left = Math.max(0, hermite(it.roll, -it.roll, -it.w, T3, q));
            let side = it.value;
            for (let n = Math.floor(left / 90); n > 0; n--) side = window.Dice3D.BEFORE[it.axis][side];
            if (!it.facing) { it.facing = true; window.Dice3D.showFace(it.real, it.value); }
            window.Dice3D.pose(it.real, it.axis, side, left % 90, clamp((9 - left) / 7, 0, 1));
          }
          const p = 1 - Math.pow(1 - clamp(q / (T2 * .96), 0, 1), 2.4);
          it.x = f.x * (1 - p); it.y = f.y * (1 - p);
          it.h = Math.max(0, fall(q) + (f.h - H0) * Math.max(0, 1 - q / T1));
          const hits = q >= T2 ? 2 : q >= T1 ? 1 : 0;
          if (hits > it.hits) { it.hits = hits; onImpact?.(hits === 1 ? 1 : .4); }
          if (local < T3) moving = true;
        }
        paint(it);
      });
      if (landing) landing.t += dt;
      if (moving) raf = requestAnimationFrame(frame);
      else { raf = 0; finishLand(); }
    };
    raf = requestAnimationFrame(frame);

    const started = performance.now();
    const remove = fade => {
      items.forEach(it => {
        it.die.classList.remove('is-cubed', 'is-css');
        if (it.real) {
          it.cube.style.transform = it.shadow.style.transform = it.shadow.style.opacity = '';
          window.Dice3D.stop(it.real);
          return;
        }
        const a = fade ? it.wrap.animate([{opacity: 1}, {opacity: 0}], {duration: fade, easing: 'ease-out', fill: 'forwards'}) : null;
        if (a) a.onfinish = () => it.wrap.remove(); else it.wrap.remove();
      });
      root.classList.remove('is-dice-rolling');
    };
    const onHide = () => { if (document.hidden) finishLand(); };
    document.addEventListener('visibilitychange', onHide);
    const api = {
      async land(values) {
        if (dead) { setValues(values); return; }
        // Минимум «в горсти», чтобы бросок читался и при мгновенном ответе
        const left = 420 - (performance.now() - started);
        if (left > 0) await new Promise(r => setTimeout(r, left));
        if (dead) { setValues(values); return; }
        items.forEach(it => { it.value = clamp(Number(values[all.indexOf(it.die)]) || 1, 1, 6); });
        await new Promise(resolve => {
          resolveLand = resolve;
          // Вкладку свернули или кадры встали: ход не должен ждать картинку
          guard = setTimeout(finishLand, 2600);
          if (document.hidden) { finishLand(); return; }
          landing = {t: 0};
          if (!raf) raf = requestAnimationFrame(frame);
        });
        setValues(values);
      },
      done() {
        if (dead) return;
        dead = true;
        cancelAnimationFrame(raf);
        document.removeEventListener('visibilitychange', onHide);
        remove(120);
        if (current === api) current = null;
      },
      cancel() {
        if (dead) return;
        dead = true;
        cancelAnimationFrame(raf);
        document.removeEventListener('visibilitychange', onHide);
        finishLand();
        remove(180);
        if (current === api) current = null;
      },
    };
    current = api;
    return api;
  }

  /* ── Что выпало ── */
  function comboOf(dice) {
    const by = new Map();
    dice.forEach((v, i) => by.set(v, [...(by.get(v) || []), i]));
    const groups = [...by.values()].sort((a, b) => b.length - a.length);
    const every = dice.map((_, i) => i);
    if (groups[0].length === 5) return {name: 'Покер!', idx: every, tier: 3};
    if (groups[0].length === 4) return {name: 'Каре', idx: groups[0], tier: 2};
    if (groups[0].length === 3 && groups[1].length === 2) return {name: 'Фул-хаус', idx: every, tier: 2};
    const run = len => {
      for (let s = 1; s + len - 1 <= 6; s++) {
        const idx = [];
        for (let v = s; v < s + len; v++) { if (!by.has(v)) break; idx.push(by.get(v)[0]); }
        if (idx.length === len) return idx;
      }
      return null;
    };
    const long = run(5); if (long) return {name: 'Длинный стрит', idx: long, tier: 2};
    const short = run(4); if (short) return {name: 'Короткий стрит', idx: short, tier: 1};
    return null;
  }

  /** Волна по костям и подпись под ними, когда выпала комбинация. */
  function combo(dice, {school = false} = {}) {
    if (still() || !Array.isArray(dice) || dice.length !== 5 || dice.some(v => !(v > 0))) return;
    const found = comboOf(dice);
    // В школе комбинации не считаются: отмечаем только пять одинаковых
    if (!found || (school && found.tier < 3)) return;
    const nodes = [...document.querySelectorAll('.gt-die')];
    found.idx.map(i => nodes[i]).sort((a, b) => a.offsetLeft - b.offsetLeft).forEach((die, k) => {
      const held = die.classList.contains('held');
      const face = die.querySelector('.gt-die-3d') || die.querySelector('.gt-die-face');
      const glow = document.createElement('span');
      glow.className = 'gt-die-glow';
      die.appendChild(glow);
      const o = {duration: 720, delay: k * 85, easing: 'ease-in-out', fill: 'backwards'};
      if (!held) die.animate([{translate: '0 0'}, {translate: '0 -14%', offset: .4}, {translate: '0 0'}], {...o, easing: EASE_OUT});
      face?.animate([{scale: 1}, {scale: 1.07, offset: .4}, {scale: 1}], o);
      glow.animate([{opacity: 0}, {opacity: 1, offset: .35}, {opacity: 0}], {...o, duration: 1300, fill: 'both'}).onfinish = () => glow.remove();
    });
    const stage = $('.gt-stage');
    if (!stage) return;
    stage.querySelector('.gt-combo-pop')?.remove();
    const pop = document.createElement('span');
    pop.className = `gt-combo-pop is-t${found.tier}`;
    pop.setAttribute('aria-hidden', 'true');
    pop.textContent = school ? 'Пять одинаковых!' : found.name;
    stage.appendChild(pop);
    pop.animate([
      {opacity: 0, transform: 'translate(-50%,10px) scale(.86)'},
      {opacity: 1, transform: 'translate(-50%,0) scale(1)', offset: .14, easing: 'linear'},
      {opacity: 1, transform: 'translate(-50%,0) scale(1)', offset: .82, easing: 'ease-in'},
      {opacity: 0, transform: 'translate(-50%,-6px) scale(.98)'},
    ], {duration: 2300, easing: EASE_OUT, fill: 'both'}).onfinish = () => pop.remove();
    if (found.tier === 3) {
      const [x, y] = center($('#diceArea'));
      cardFx()?.burst?.(x, y, {count: 34, colors: ['#ffd66e', '#fff4c9', '#e6be68'], speed: [160, 460]});
    }
  }

  /* ── Числа ── */
  const minus = n => String(n).replace('-', '\u2212');
  const group = n => (Math.round(n) || 0).toLocaleString('ru-RU'); // || 0 убирает «−0»
  /** Счётчик в одном элементе. */
  function countUp(el, to, {from = 0, duration = 700, delay = 0, format = group} = {}) {
    if (!el) return;
    const show = v => { el.textContent = minus(format(v)); };
    if (still() || from === to) { show(to); return; }
    show(from);
    const t0 = performance.now() + delay;
    const token = el.fxCount = {};
    const step = now => {
      if (el.fxCount !== token) return;
      const k = clamp((now - t0) / duration, 0, 1);
      show(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(() => { if (el.fxCount === token) { show(to); el.fxCount = null; } }, delay + duration + 400);
  }

  // Места игроков перерисовываются целиком, поэтому счётчик живёт отдельно от элемента
  const seatCounts = new Map();
  let seatRaf = 0;
  const seatScore = uid => document.querySelector(`.gt-seat[data-user-id="${Number(uid)}"] .gt-seat-score`);
  function paintSeats(now = performance.now()) {
    seatCounts.forEach((c, uid) => {
      const k = clamp((now - c.start) / c.duration, 0, 1);
      const el = seatScore(uid);
      if (el) {
        const v = Math.round(c.from + (c.to - c.from) * (1 - Math.pow(1 - k, 3)));
        el.textContent = minus(group(v));
        el.classList.toggle('is-negative', v < 0);
        if (k > 0 && !c.bumped) {
          c.bumped = true;
          play(el, [{scale: 1}, {scale: 1.32, offset: .3}, {scale: 1}], {duration: 620, easing: EASE_OUT});
        }
      }
      if (k >= 1) seatCounts.delete(uid);
    });
  }
  function runSeats(now) {
    paintSeats(now);
    seatRaf = seatCounts.size ? requestAnimationFrame(runSeats) : 0;
  }

  /** Записанные очки летят от костей к счёту игрока, счёт досчитывается. Вернёт длительность полёта. */
  function flyScore({userId, points, from, to}) {
    const target = seatScore(userId), tray = $('#diceArea');
    if (still() || !target || !tray || from === to) return 0;
    const [x0, y0] = center(tray), [x1, y1] = center(target);
    const flight = 720;
    seatCounts.set(userId, {from, to, start: performance.now() + flight - 40, duration: 620});
    paintSeats();
    if (!seatRaf) seatRaf = requestAnimationFrame(runSeats);
    const chip = document.createElement('span');
    chip.className = `gt-fly${points < 0 ? ' is-minus' : ''}`;
    chip.setAttribute('aria-hidden', 'true');
    chip.innerHTML = '<b></b>';
    chip.firstElementChild.textContent = `${points > 0 ? '+' : ''}${minus(points)}`;
    chip.style.left = `${x0}px`; chip.style.top = `${y0}px`;
    document.body.appendChild(chip);
    const dx = x1 - x0, dy = y1 - y0;
    // Дуга: по горизонтали и по вертикали разное замедление
    chip.animate([{transform: 'translateX(0)'}, {transform: 'translateX(0)', offset: .24, easing: 'cubic-bezier(.45,0,.4,1)'}, {transform: `translateX(${dx}px)`}], {duration: flight, fill: 'forwards'});
    chip.firstElementChild.animate([
      {transform: 'translate(-50%,-50%) translateY(10px) scale(.5)', opacity: 0, easing: EASE_BACK},
      {transform: 'translate(-50%,-50%) translateY(0) scale(1.15)', opacity: 1, offset: .24, easing: 'cubic-bezier(.5,.1,.7,.9)'},
      {transform: `translate(-50%,-50%) translateY(${dy}px) scale(.62)`, opacity: 1, offset: .95},
      {transform: `translate(-50%,-50%) translateY(${dy}px) scale(.5)`, opacity: 0},
    ], {duration: flight, fill: 'forwards'}).onfinish = () => {
      chip.remove();
      if (points > 0) cardFx()?.burst?.(x1, y1, {count: 10, colors: ['#ffe9b0', '#e6be68'], speed: [50, 150], size: [1.2, 2.2], life: [.35, .7], gravity: 120});
    };
    setTimeout(() => chip.remove(), flight + 300);
    return flight;
  }

  /* ── Передача хода: рамка перетекает от места к месту ── */
  let activeSeat = {uid: 0, rect: null};
  function handover(uid, mine) {
    const seat = uid ? document.querySelector(`.gt-seat[data-user-id="${Number(uid)}"]`) : null;
    const rect = seat?.getBoundingClientRect() || null;
    const prev = activeSeat;
    activeSeat = {uid, rect};
    if (!rect || !prev.uid || !prev.rect || prev.uid === uid || still()) return;
    const ghost = document.createElement('span');
    ghost.className = 'gt-seat-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, {left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`});
    document.body.appendChild(ghost);
    const p = prev.rect;
    ghost.animate([
      {transform: `translate(${p.left - rect.left}px,${p.top - rect.top}px) scaleX(${(p.width / rect.width).toFixed(3)})`, opacity: 1},
      {transform: 'none', opacity: 1, offset: .72},
      {transform: 'none', opacity: 0},
    ], {duration: 760, easing: 'cubic-bezier(.5,0,.15,1)', fill: 'forwards'}).onfinish = () => ghost.remove();
    setTimeout(() => ghost.remove(), 1200);
    play($('#turnTitle'), [{opacity: 0, transform: 'translateY(10px)'}, {opacity: 1, transform: 'none'}], {duration: 460, delay: 160, easing: EASE_OUT, fill: 'backwards'});
    play($('#turnStatus'), [{opacity: 0}, {opacity: 1}], {duration: 460, delay: 260, easing: 'ease-out', fill: 'backwards'});
    if (mine) {
      play($('#rollButton'), [
        {boxShadow: '0 0 0 0 rgba(230,190,104,.55)'}, {boxShadow: '0 0 0 14px rgba(230,190,104,0)'},
      ], {duration: 1100, delay: 520, iterations: 2, easing: 'ease-out'});
    }
  }

  /**
   * Выход гифки в карточке комбинации. Удача: рамка раскрывается из центра и дышит,
   * по краю бежит свет. Неудача: гифка падает, как табличка на гвозде, и докачивается.
   * Одно движение от начала до конца: ничего не перезапускается и не мигает.
   */
  function gifScene(stage, {tier, positive}) {
    const image = stage.querySelector('img');
    [stage, image].forEach(el => el?.getAnimations().forEach(a => a.cancel()));
    const token = stage.gifToken = {};
    if (!positive) {
      stage.style.transformOrigin = '50% -30px';
      // Затухающее качание: каждый взмах слабее прежнего
      const swing = [-7, 5.2, -3.8, 2.7, -1.8, 1.1, -.5, 0];
      play(stage, [
        {transform: 'translateY(-34px) rotate(4deg)', opacity: 0, offset: 0, easing: 'cubic-bezier(.5,0,.8,.6)'},
        {transform: 'translateY(0) rotate(0deg)', opacity: 1, offset: .11, easing: 'cubic-bezier(.3,.7,.6,1)'},
        ...swing.map((deg, i) => ({transform: `translateY(0) rotate(${deg}deg)`, opacity: 1, offset: .11 + (i + 1) * .89 / swing.length, easing: 'ease-in-out'})),
      ], {duration: 4200, delay: 260, fill: 'backwards'});
      play(image, [{filter: 'grayscale(0)'}, {filter: 'grayscale(.45)'}], {duration: 1600, delay: 1100, easing: 'ease-in-out', fill: 'forwards'});
      return;
    }
    const SOFT = 'cubic-bezier(.3,.6,.2,1)';
    stage.style.transformOrigin = '50% 50%';
    const high = tier === 'high', from = tier === 'simple' ? .86 : .62;
    play(stage, [
      {transform: `scale(${from}) rotate(${high ? -7 : -3}deg)`, opacity: 0, clipPath: 'circle(8% at 50% 50%)'},
      {opacity: 1, offset: .25},
      {transform: 'scale(1) rotate(0deg)', opacity: 1, clipPath: 'circle(76% at 50% 50%)'},
    ], {duration: high ? 1700 : 1350, delay: 260, easing: SOFT, fill: 'backwards'});
    play(image, [{transform: `scale(${high ? 1.5 : 1.28})`}, {transform: 'scale(1)'}], {duration: high ? 2600 : 2100, delay: 260, easing: SOFT, fill: 'backwards'});
    // Дыхание рамки — отдельным свойством, поверх появления
    if (tier !== 'simple') play(stage, [{translate: '0 0'}, {translate: '0 -4px'}, {translate: '0 0'}], {duration: 2600, delay: 2000, iterations: 1, easing: 'ease-in-out'});
    if (high) [900, 2300, 3700].forEach(delay => setTimeout(() => {
      if (stage.gifToken !== token || !stage.closest('.is-visible')) return;
      const r = stage.getBoundingClientRect();
      // Искры вдоль нижнего края рамки, вверх по бокам
      [[r.left, -1.9], [r.right, -1.24]].forEach(([x, angle]) => cardFx()?.burst?.(x, r.bottom - 8, {count: 12, colors: ['#ffd66e', '#fff4c9', '#3ce0a0'], angle, cone: .5, speed: [120, 330], gravity: 260, size: [1.4, 2.8], life: [.9, 1.5]}));
    }, delay));
  }

  /* ── Карточка записанной комбинации ── */
  function celebrate(card, {points, tier, positive}) {
    const total = card?.querySelector('#celebrateComboTotal');
    if (still() || !card) return;
    const stage = card.querySelector('.gt-celebrate-stage');
    if (stage && !stage.querySelector('img')?.hidden) gifScene(stage, {tier, positive});
    [...card.children].filter(el => !el.matches('.gt-celebrate-close, .gt-celebrate-stage')).forEach((el, i) => {
      play(el, [{opacity: 0, transform: 'translateY(12px)'}, {opacity: 1, transform: 'none'}], {duration: 480, delay: 90 + i * 65, easing: EASE_OUT, fill: 'backwards'});
    });
    countUp(total, points, {duration: 760, delay: 240, format: v => `${Math.round(v) > 0 ? '+' : ''}${group(v)}`});
    if (!positive || tier === 'simple') return;
    setTimeout(() => {
      if (!card.isConnected || !card.closest('.is-visible')) return;
      const r = card.getBoundingClientRect(), high = tier === 'high';
      const colors = ['#ffd66e', '#fff4c9', '#3ce0a0'];
      // Из-под боковых краёв карточки, чтобы не закрывать текст
      [[r.left, Math.PI], [r.right, 0]].forEach(([x, angle]) => cardFx()?.burst?.(x, r.top + r.height * .35, {count: high ? 26 : 12, colors, angle: angle + (angle ? .5 : -.5), cone: 1.5, speed: [140, high ? 520 : 340], life: [.6, 1.2]}));
    }, 320);
  }

  /* ── Итог партии: по очереди, чтобы всё успеть прочитать ── */
  function result(overlay, {won, prize = 0}) {
    const card = overlay?.querySelector('.gt-result');
    if (!card || still()) return;
    const icon = card.querySelector('.gt-result-icon');
    play(overlay, [{opacity: 0}, {opacity: 1}], {duration: 360, easing: 'ease-out'});
    play(card, [{transform: 'translateY(38px) scale(.95)', opacity: 0}, {transform: 'none', opacity: 1}], {duration: 720, easing: EASE_OUT, fill: 'backwards'});
    play(icon, [{transform: 'scale(.2) rotate(-24deg)', opacity: 0}, {transform: 'scale(1.12) rotate(4deg)', opacity: 1, offset: .65}, {transform: 'none', opacity: 1}], {duration: 760, delay: 300, easing: EASE_OUT, fill: 'backwards'});
    icon?.classList.toggle('is-won', Boolean(won));
    const up = (el, delay) => play(el, [{opacity: 0, transform: 'translateY(14px)'}, {opacity: 1, transform: 'none'}], {duration: 560, delay, easing: EASE_OUT, fill: 'backwards'});
    up(card.querySelector('#resultTitle'), 480);
    up(card.querySelector('#resultText'), 600);
    // Банк: монеты высыпаются из кубка, число растёт, пока они падают в копилку
    const box = card.querySelector('#resultPrize'), later = prize > 0 ? 420 : 0;
    if (prize > 0 && box) {
      const value = box.querySelector('b'), show = n => { value.textContent = '+' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); };
      up(box, 760);
      if (window.PokerRewards) { show(0); setTimeout(() => window.PokerRewards.pour({from: icon, to: box.querySelector('i'), coins: prize, onPart: part => show(prize * part)}), 1300); }
    }
    [...card.querySelectorAll('#resultStandings > div')].forEach((row, i) => {
      const delay = 780 + later + i * 130, strong = row.querySelector('strong');
      up(row, delay);
      countUp(strong, Number(strong?.dataset.value || 0), {duration: 900, delay});
    });
    const rows = card.querySelectorAll('#resultStandings > div').length;
    up(card.querySelector('#resultCards'), 860 + later + rows * 130);
    up(card.querySelector('#resultPrimary'), 960 + later + rows * 130);
  }
  /** Праздник победителя. */
  function cheer(big) {
    if (still()) return;
    const fx = cardFx(), icon = $('#resultOverlay .gt-result-icon');
    if (!fx || !icon) return;
    setTimeout(() => {
      const [x, y] = center(icon);
      fx.burst?.(x, y, {count: big ? 80 : 46, colors: ['#ffd66e', '#fff4c9', '#e6be68'], speed: [200, 640]});
      fx.ring?.(x, y, '#ffd66e', big ? 320 : 220);
      fx.confetti?.(big ? 140 : 48); // из кубка ещё сыплются монеты выигрыша
    }, 620);
  }

  return {roll, combo, comboOf, countUp, flyScore, paintSeats, handover, celebrate, result, cheer, reduce};
})();
