/*
 * Приветствие и обучение «на практике»: игрок сам бросает кости, оставляет нужные,
 * записывает очки, пробует удачу героя и собирает колоду. Открывается один раз
 * новому игроку и в любой момент из меню «Как играть».
 */
(() => {
  const source = document.getElementById('guideData');
  const P = window.PokerCards;
  if (!source || !P) return;
  const data = JSON.parse(source.textContent || '{}');
  const {fx, icon} = P;
  const base = window.APP_BASE || '';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'}[ch]));
  const OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
  const every = days => {
    if (days === 1) return 'Новый каждый день';
    if (days === 7) return 'Новый каждую неделю';
    const word = days % 10 >= 2 && days % 10 <= 4 && (days % 100 < 12 || days % 100 > 14) ? 'дня' : days % 10 === 1 && days % 100 !== 11 ? 'день' : 'дней';
    return `Новый раз в ${days} ${word}`;
  };

  /* ───────────── Кости обучения ───────────── */

  const die = (value = 0, cls = '') => `<button type="button" class="gd-die ${cls}" data-v="${value}" style="--f:${value % 4};--r:${Math.floor(value / 4)}" disabled aria-label="${value ? `Кость: ${value}` : 'Кость ещё не брошена'}"></button>`;
  const setDie = (el, value) => { el.dataset.v = String(value); el.style.setProperty('--f', value % 4); el.style.setProperty('--r', Math.floor(value / 4)); el.setAttribute('aria-label', `Кость: ${value}`); };

  /** Кости подпрыгивают, крутятся и садятся по очереди. */
  const roll = async (els, values) => {
    fx.sound.whoosh();
    await Promise.all(els.map(async (el, i) => {
      const time = 1050 + i * 130;
      const spin = (i % 2 ? -1 : 1) * (360 + i * 40);
      const flick = setInterval(() => setDie(el, 1 + Math.floor(Math.random() * 6)), 90);
      setTimeout(() => clearInterval(flick), time * .62);
      setTimeout(() => setDie(el, values[i]), time * .64);
      await fx.anim(el, [
        {transform: 'none', easing: 'cubic-bezier(.2,.7,.4,1)'},
        {transform: `translateY(-${64 + i * 6}px) rotate(${spin * .6}deg)`, offset: .42, easing: 'cubic-bezier(.5,0,.9,.6)'},
        {transform: `translateY(0) rotate(${Math.sign(spin) * 360}deg)`, offset: .78, easing: 'cubic-bezier(.2,.7,.4,1)'},
        {transform: `translateY(-9px) rotate(${Math.sign(spin) * 360}deg)`, offset: .88, easing: 'cubic-bezier(.5,0,.9,.6)'},
        {transform: `translateY(0) rotate(${Math.sign(spin) * 360}deg)`},
      ], {duration: fx.reduce() ? 1 : time, fill: 'none'}).finished;
      setDie(el, values[i]);
    }));
    fx.sound.pop();
  };

  /* ───────────── Шаги ─────────────
     Каждый шаг: mount(stage, ui) рисует сцену. ui.main(текст, действие) задаёт
     главную кнопку, ui.say(заголовок, текст) — подпись. */

  const cards = data.cards || [];
  const rules = data.rules || {cap: 48, legend_bonus: 0, max: 5, loss: 2, uses: 1};
  const hasCards = cards.length >= 4;
  const hero = cards.find(card => card.rarity === 'epic') || cards[0];
  const fanCards = cards.slice(-3);

  const welcome = {
    title: `Добро пожаловать${data.name ? `, ${data.name}` : ''}!`,
    text: 'Это покер на костях. Соберите комбинацию лучше, чем у соперника, и заберите банк. Покажем всё за две минуты, прямо на деле.',
    mount(stage, ui) {
      stage.innerHTML = `<div class="gd-welcome">${hasCards ? `<div class="gd-hero-fan">${P.fan(fanCards)}</div>` : ''}<div class="gd-hero-dice">${die(6)}${die(5)}</div></div>`;
      const fan = stage.querySelector('.dk-fan');
      if (fan) [...fan.children].forEach((el, i, list) => {
        const d = i - (list.length - 1) / 2;
        fx.springTo(el, [{transform: `translateY(120px) rotate(${d * 2}deg)`, opacity: 0}, {transform: `translateY(${d * d * 3}px) rotate(${d * 9}deg)`, opacity: 1}], {duration: 1.3, bounce: .16, delay: 120 + i * 110});
      });
      stage.querySelectorAll('.gd-die').forEach((el, i) => fx.springTo(el, [{transform: `translateY(-150px) rotate(${i ? 120 : -120}deg)`, opacity: 0}, {transform: `rotate(${i ? 12 : -10}deg)`, opacity: 1}], {duration: 1.1, bounce: .28, delay: 520 + i * 140}));
      ui.main('Начать обучение', ui.next);
      ui.quiet('Я уже умею играть', ui.finish);
    },
  };

  const turn = {
    title: 'Ваш ход: бросьте кости',
    text: 'За ход у вас до трёх бросков. Попробуйте прямо сейчас.',
    mount(stage, ui) {
      stage.innerHTML = `<div class="gd-table"><div class="gd-dice">${[0, 0, 0, 0, 0].map(v => die(v)).join('')}</div><p class="gd-pips" aria-hidden="true"><i></i><i></i><i></i></p><div class="gd-row-pick" hidden></div></div>`;
      const dice = [...stage.querySelectorAll('.gd-die')];
      const pips = [...stage.querySelectorAll('.gd-pips i')];
      const rows = stage.querySelector('.gd-row-pick');
      const first = [4, 2, 4, 6, 4], second = [4, 4, 4, 1, 4];
      const keep = [0, 2, 4];
      const throwAgain = async () => {
        ui.busy(true);
        dice.forEach(el => { el.disabled = true; });
        pips[1].classList.add('is-used');
        await roll(dice.filter((_, i) => !keep.includes(i)), second.filter((_, i) => !keep.includes(i)));
        if (!stage.isConnected) return;
        ui.busy(false);
        fx.buzz(20);
        ui.say('Четыре четвёрки!', 'Остался ещё один бросок, но результат уже хороший. Запишите его: нажмите на строку «Четвёрки».');
        rows.hidden = false;
        rows.innerHTML = [['Единицы', -2], ['Двойки', -6], ['Четвёрки', 4]].map(([name, points]) => `<button type="button" class="gd-cat${points > 0 ? ' is-best' : ''}"><span>${name}</span><b>${points > 0 ? '+' : ''}${points}</b></button>`).join('');
        fx.anim(rows, [{opacity: 0, transform: 'translateY(12px)'}, {opacity: 1, transform: 'none'}], {duration: 600, easing: OUT, fill: 'none'});
        ui.main('Выберите строку', null);
        rows.onclick = event => {
          const cat = event.target.closest('.gd-cat');
          if (!cat) return;
          if (!cat.classList.contains('is-best')) { fx.shake(cat, 4, 320); ui.say('Можно лучше', `Здесь ${cat.querySelector('b').textContent}: таких костей не хватает. У «Четвёрок» плюс.`); return; }
          rows.onclick = null;
          rows.classList.add('is-done');
          cat.classList.add('is-picked');
          fx.sound.win();
          fx.burst(...fx.center(cat), {box: cat.getBoundingClientRect(), count: 40, colors: ['#ffd66e', '#fff4c9', '#3ce0a0'], speed: [120, 360]});
          ui.say('Записано: +4', 'В «Школе» три нужные кости — это ноль. Каждая лишняя прибавляет свой номинал, каждой недостающей — минус. Четыре четвёрки дают +4.');
          ui.main('Дальше', ui.next, true);
        };
      };
      const throwFirst = async () => {
        ui.busy(true);
        pips[0].classList.add('is-used');
        await roll(dice, first);
        if (!stage.isConnected) return;
        ui.busy(false);
        ui.say('Три четвёрки. Оставьте их', 'Нажмите на каждую четвёрку: она загорится золотом и останется на столе.');
        ui.main('Нажмите на четвёрки', null);
        dice.forEach((el, i) => {
          el.disabled = false;
          el.classList.toggle('is-hint', keep.includes(i));
          el.onclick = () => {
            if (!keep.includes(i)) { fx.shake(el, 3, 300); return; }
            el.classList.remove('is-hint');
            el.classList.add('is-held');
            fx.sound.pop();
            if (keep.every(k => dice[k].classList.contains('is-held'))) {
              dice.forEach(d => { d.disabled = true; });
              ui.say('Отлично', 'Остальные две кости бросаем снова. Вдруг выпадет ещё одна четвёрка?');
              ui.main('Бросить остальные', throwAgain, true);
            }
          };
        });
      };
      ui.main('Бросить кости', throwFirst, true);
    },
  };

  const COMBOS = [
    ['Покер', [5, 5, 5, 5, 5], '50', 'Пять одинаковых. Самая дорогая комбинация.'],
    ['Каре', [6, 6, 6, 6, 2], 'сумма', 'Четыре одинаковые. Очки — сумма всех костей, здесь 26.'],
    ['Фул-хаус', [3, 3, 3, 6, 6], 'сумма', 'Три одинаковые и пара. Очки — сумма, здесь 21.'],
    ['Длинный стрит', [2, 3, 4, 5, 6], '30', 'Пять подряд.'],
    ['Короткий стрит', [1, 2, 3, 4, 6], '25', 'Четыре подряд, пятая кость любая.'],
    ['Любая', [6, 5, 6, 3, 4], 'сумма', 'Когда ничего не сложилось. Просто сумма, здесь 24.'],
  ];
  const combos = {
    title: 'Партия из двух частей',
    text: 'Раунды 1–6 — «Школа»: единицы, двойки и так до шестёрок. Раунды 7–12 — комбинации. Каждую строку можно записать один раз.',
    mount(stage, ui) {
      stage.innerHTML = `<div class="gd-combos"><div class="gd-demo"><div class="gd-dice is-small">${COMBOS[0][1].map(v => die(v)).join('')}</div><p></p></div><div class="gd-combo-grid">${COMBOS.map(([name, , points], i) => `<button type="button" class="gd-cat${i === 0 ? ' is-picked' : ''}" data-i="${i}"><span>${name}</span><b>${points}</b></button>`).join('')}</div></div>`;
      const dice = [...stage.querySelectorAll('.gd-die')];
      const note = stage.querySelector('.gd-demo p');
      const show = i => {
        stage.querySelectorAll('[data-i]').forEach(b => b.classList.toggle('is-picked', Number(b.dataset.i) === i));
        note.textContent = COMBOS[i][3];
        COMBOS[i][1].forEach((v, k) => {
          fx.anim(dice[k], [{transform: 'none'}, {transform: 'translateY(-12px)', offset: .45}, {transform: 'none'}], {duration: fx.reduce() ? 1 : 420, delay: fx.reduce() ? 0 : k * 45, easing: 'ease-in-out', fill: 'none'});
          setTimeout(() => setDie(dice[k], v), fx.reduce() ? 0 : 170 + k * 45);
        });
      };
      stage.onclick = event => { const b = event.target.closest('[data-i]'); if (b) { show(Number(b.dataset.i)); fx.sound.flip(); } };
      note.textContent = COMBOS[0][3];
      ui.hint('Нажмите на любую комбинацию');
      ui.main('Дальше', ui.next, true);
    },
  };

  const luck = {
    title: 'Герои помогают броскам',
    text: `У каждого героя своя комбинация. ${hero ? `«${hero.name}» усиливает «${hero.combo_name}»` : 'Карта усиливает её'} на каждом броске. А ещё есть кнопка «Удача» — нажмите её.`,
    mount(stage, ui) {
      const line = (label, values) => `<div class="gd-luck-line"><small>${label}</small><div class="gd-dice is-tiny">${values.map(v => die(v)).join('')}</div></div>`;
      stage.innerHTML = `<div class="gd-luck"><div class="gd-luck-card">${P.html(hero, {comboName: hero.combo_name})}</div><div class="gd-luck-rolls">${line('Обычный бросок', [0, 0, 0, 0, 0])}${line('Бросок героя', [0, 0, 0, 0, 0])}</div></div>`;
      const cardEl = stage.querySelector('.gd-luck-card');
      const lines = [...stage.querySelectorAll('.gd-luck-line')];
      const cast = async () => {
        ui.busy(true);
        fx.aura(cardEl.querySelector('.hc'), '#3ce0a0', {strength: .8, duration: 3400});
        fx.sound.charge(1.2);
        await roll([...lines[0].querySelectorAll('.gd-die')], [2, 5, 5, 1, 5]);
        await fx.wait(260);
        await roll([...lines[1].querySelectorAll('.gd-die')], [5, 5, 5, 5, 5]);
        if (!stage.isConnected) return;
        ui.busy(false);
        lines[0].classList.add('is-dropped');
        lines[1].classList.add('is-kept');
        fx.sound.luck();
        ui.say('Остался лучший бросок', `Удача бросает кости ещё ${rules.tries} ${rules.tries > 1 && rules.tries < 5 ? 'раза' : 'раз'} и оставляет лучшее. Если лучше не вышло, она не тратится. ${rules.uses === 1 ? 'Есть один раз в «Школе» и один раз в комбинациях.' : `Есть по ${rules.uses} раза в каждой части.`}`);
        ui.main('Дальше', ui.next, true);
      };
      ui.main('🍀 Удача', cast, true);
    },
  };

  const deck = {
    title: 'Соберите колоду на бой',
    text: `В «Бой на карты» берут до ${rules.max} героев. Возьмите похожих — одна комбинация станет сильнее. Возьмите разных — будет выбор.`,
    mount(stage, ui) {
      const pool = cards.slice(0, 6);
      const target = pool[0].combo;
      stage.innerHTML = `<div class="gd-deck"><div class="gd-deck-cards">${pool.map(card => `<button type="button" data-id="${Number(card.id)}" aria-pressed="false" aria-label="${esc(card.name)}, ${esc(card.combo_name)}">${P.mini(card)}<small>${esc(card.rarity === 'legendary' ? 'Любая' : card.combo_name)}</small></button>`).join('')}</div><div class="dkb-power gd-deck-power" aria-live="polite"></div></div>`;
      const power = stage.querySelector('.gd-deck-power');
      const names = Object.fromEntries(pool.map(card => [card.combo, card.combo_name]));
      let chosen = [];
      const paint = () => {
        const list = chosen.map(card => ({card, combo: card.rarity === 'legendary' ? target : card.combo}));
        const chances = Object.entries(P.deckChances(list, {support: {}, legends: [], rules})).sort((a, b) => b[1].luck - a[1].luck);
        power.innerHTML = chances.length ? chances.map(([combo, c]) => `<span class="dkb-chip${c.luck >= rules.cap ? ' is-max' : ''}" style="--p:${Math.round(c.luck / rules.cap * 100)}%"><b>${esc(names[combo])}</b><i>${c.luck}%</i></span>`).join('') : '<span class="dkb-empty">Нажмите на героя, чтобы взять его в бой</span>';
        stage.querySelectorAll('[data-id]').forEach(b => { const on = chosen.some(card => Number(card.id) === Number(b.dataset.id)); b.classList.toggle('is-in', on); b.setAttribute('aria-pressed', String(on)); });
        if (chosen.length >= 2) {
          const same = chances.length === 1;
          ui.say(same ? 'Вся сила в одну комбинацию' : 'Несколько запасных путей', `Соперник видит, сколько у вас карт, но не знает каких. Победитель забирает ${rules.loss} ${P.cardsAcc(rules.loss)} из колоды проигравшего.`);
        }
        ui.main('Дальше', ui.next, chosen.length >= 2);
      };
      stage.onclick = event => {
        const b = event.target.closest('[data-id]');
        if (!b) return;
        const card = pool.find(c => Number(c.id) === Number(b.dataset.id));
        if (chosen.includes(card)) chosen = chosen.filter(c => c !== card);
        else if (chosen.length >= rules.max) { fx.shake(b, 4, 320); return; }
        else chosen.push(card);
        fx.sound.flip();
        paint();
      };
      paint();
    },
  };

  const world = {
    title: 'Что здесь для чего',
    text: 'Играйте, и всё это придёт само. Подробности всегда есть в меню.',
    mount(stage, ui) {
      const items = [
        ['coins', '#f5c451', 'Монеты', 'Ставки за столом. Победитель берёт банк.'],
        hasCards && ['gift', '#c084fc', 'Паки героев', `${every(Number(data.days))}. Внутри всегда есть новая карта.`],
        ['missions', '#22d3ee', 'Задания дня', 'Небольшие цели с наградой.'],
        ['trophy', '#f59e0b', 'Турниры', 'Сетка, финал и настоящие призы.'],
        ['dice', '#a78bfa', 'Кости', 'Валюта магазина: скины, ники и реакции.'],
        hasCards ? ['crown', '#ffd66e', 'Коллекция', `${Number(data.total)} героев — титул, рамка и эффект ника.`] : ['league', '#f472b6', 'Лиги', 'Растут вместе с рейтингом.'],
      ].filter(Boolean);
      stage.innerHTML = `<div class="gd-world">${items.map(([ic, tone, name, text]) => `<div style="--tone:${tone}"><span>${icon(ic)}</span><b>${name}</b><small>${esc(text)}</small></div>`).join('')}</div>`;
      stage.querySelectorAll('.gd-world > div').forEach((el, i) => fx.anim(el, [{opacity: 0, transform: 'translateY(16px)'}, {opacity: 1, transform: 'none'}], {duration: fx.reduce() ? 1 : 620, delay: fx.reduce() ? 0 : i * 80, easing: OUT, fill: 'backwards'}));
      ui.main('Дальше', ui.next, true);
    },
  };

  const done = {
    title: 'Вы готовы играть',
    text: 'Вернуться к обучению можно в любой момент из меню.',
    mount(stage, ui) {
      const items = [
        data.ai && ['ai', 'dice', 'Сыграть с ИИ', 'Соперник садится сразу, можно без ставки', true],
        data.ai && hasCards && ['cards', 'cards', 'Бой на карты с ИИ', 'Тренировка: карты никто не теряет', false],
        data.pack && ['pack', 'gift', 'Открыть пак героев', 'Он уже лежит у вас в коллекции', !data.ai],
        ['people', 'friends', 'К столам с людьми', 'Создать свой или сесть к другим', !data.ai && !data.pack],
      ].filter(Boolean);
      stage.innerHTML = `<div class="gd-done">${items.map(([go, ic, name, text, main]) => `<button type="button" data-go="${go}" class="${main ? 'is-main' : ''}"><span>${icon(ic)}</span><b>${name}</b><small>${text}</small></button>`).join('')}</div>`;
      stage.querySelectorAll('button').forEach((el, i) => fx.anim(el, [{opacity: 0, transform: 'translateY(16px)'}, {opacity: 1, transform: 'none'}], {duration: fx.reduce() ? 1 : 620, delay: fx.reduce() ? 0 : i * 110, easing: OUT, fill: 'backwards'}));
      fx.sound.fanfare();
      fx.confetti(70);
      stage.onclick = async event => {
        const go = event.target.closest('[data-go]')?.dataset.go;
        if (!go) return;
        await ui.finish();
        if (go === 'pack') window.PokerGo(`${base}/collection.php`);
        else {
          document.querySelector(`[data-mode="${go === 'cards' ? 'ai' : go}"]`)?.click();
          if (go === 'cards') document.querySelector('#aiForm [name="format"][value="cards"]')?.click();
        }
      };
      ui.main(null);
    },
  };

  const STEPS = [welcome, turn, combos, ...(hasCards ? [luck, deck] : []), world, done];

  /* ───────────── Окно ───────────── */

  let isOpen = false;
  const open = ({first = false} = {}) => {
    if (isOpen) return;
    isOpen = true;
    fx.setSpeed(1);
    const root = document.createElement('div');
    root.className = 'gd';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Как играть');
    root.innerHTML = `<div class="gd-top"><div class="gd-progress" aria-hidden="true">${STEPS.map(() => '<i></i>').join('')}</div><button type="button" class="gd-close" aria-label="Закрыть обучение">×</button></div>
      <div class="gd-body"><div class="gd-stage"></div><div class="gd-copy"><h2 tabindex="-1"></h2><p aria-live="polite"></p></div></div>
      <div class="gd-foot"><button type="button" class="gd-back" aria-label="Назад" hidden>${icon('arrow')}</button><button type="button" class="gd-quiet" hidden></button><button type="button" class="cl-btn is-primary is-lg gd-main"></button></div>`;
    document.body.appendChild(root);
    document.body.classList.add('cl-lock');
    const opener = document.activeElement;
    const $ = s => root.querySelector(s);
    const stageBox = $('.gd-stage'), title = $('h2'), text = $('.gd-copy p'), main = $('.gd-main'), back = $('.gd-back'), quiet = $('.gd-quiet');
    let index = 0, action = null, busy = false, stage = null;

    const say = (head, body) => {
      title.textContent = head;
      text.textContent = body;
      if (!fx.reduce()) fx.anim($('.gd-copy'), [{opacity: 0, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}], {duration: 480, easing: OUT, fill: 'none'});
    };
    const ui = {
      next: () => go(index + 1),
      say,
      hint: note => { quiet.hidden = false; quiet.textContent = note; quiet.disabled = true; },
      quiet: (label, fn) => { quiet.hidden = false; quiet.disabled = false; quiet.textContent = label; quiet.onclick = fn; },
      busy: on => { busy = on; main.classList.toggle('is-busy', on); },
      main: (label, fn, glow = false) => {
        main.hidden = label === null;
        action = fn || null;
        main.textContent = label || '';
        main.disabled = !fn;
        main.classList.toggle('is-glow', Boolean(fn && glow));
      },
      finish: () => close(),
    };
    const go = to => {
      if (to < 0 || to >= STEPS.length || busy) return;
      const forward = to >= index;
      const old = stage;
      index = to;
      stage = document.createElement('div');
      stage.className = 'gd-scene';
      quiet.hidden = true;
      quiet.onclick = null;
      back.hidden = index === 0;
      root.querySelectorAll('.gd-progress i').forEach((dot, i) => { dot.classList.toggle('is-done', i < index); dot.classList.toggle('is-now', i === index); });
      if (old) { fx.anim(old, [{opacity: 1, transform: 'none'}, {opacity: 0, transform: `translateX(${forward ? -36 : 36}px)`}], {duration: fx.reduce() ? 1 : 240, easing: 'ease-in'}).finished.then(() => old.remove()); old.inert = true; }
      stageBox.appendChild(stage);
      say(STEPS[index].title, STEPS[index].text);
      STEPS[index].mount(stage, ui);
      if (old && !fx.reduce()) fx.anim(stage, [{opacity: 0, transform: `translateX(${forward ? 44 : -44}px)`}, {opacity: 1, transform: 'none'}], {duration: 520, delay: 160, easing: OUT, fill: 'backwards'});
      title.focus({preventScroll: true});
    };
    const close = async () => {
      if (!isOpen) return;
      isOpen = false;
      document.removeEventListener('keydown', onKey, true);
      document.body.classList.remove('cl-lock');
      const saved = first ? fetch(`${base}/api/tutorial_complete.php`, {method: 'POST', keepalive: true, headers: {'Content-Type': 'application/json', 'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]')?.content || ''}, body: '{}'}).catch(() => {}) : null;
      if (new URLSearchParams(location.search).has('guide')) history.replaceState(null, '', location.pathname);
      await fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: fx.reduce() ? 1 : 320, easing: OUT}).finished;
      root.remove();
      opener?.focus?.({preventScroll: true});
      await saved;
    };
    const onKey = event => {
      if (event.key === 'Escape') { event.stopPropagation(); close(); }
      else if (event.key === 'ArrowRight' && action === ui.next) go(index + 1);
      else if (event.key === 'ArrowLeft') go(index - 1);
      else if (event.key === 'Tab') {
        const items = [...root.querySelectorAll('button:not(:disabled)')].filter(el => el.offsetParent !== null && !el.closest('[inert]'));
        if (!items.length) return;
        if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items[items.length - 1].focus(); }
        else if (!event.shiftKey && document.activeElement === items[items.length - 1]) { event.preventDefault(); items[0].focus(); }
      }
    };
    document.addEventListener('keydown', onKey, true);
    main.addEventListener('click', () => { if (!busy && action) action(); });
    back.addEventListener('click', () => go(index - 1));
    $('.gd-close').addEventListener('click', close);
    // Свайп: вперёд — только когда шаг пройден, назад — всегда
    let startX = 0, startY = 0;
    root.addEventListener('touchstart', event => { startX = event.touches[0].clientX; startY = event.touches[0].clientY; }, {passive: true});
    root.addEventListener('touchend', event => {
      const dx = event.changedTouches[0].clientX - startX, dy = event.changedTouches[0].clientY - startY;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
      if (dx < 0 && action === ui.next) go(index + 1);
      if (dx > 0) go(index - 1);
    }, {passive: true});
    // Из-под загрузчика обучение выходит сразу целым: лобби под ним не просвечивает
    fx.anim(root, [{opacity: 0}, {opacity: 1}], {duration: fx.reduce() || window.PokerLoader?.covering() ? 1 : 420, easing: OUT, fill: 'none'});
    go(0);
  };

  window.PokerGuide = {open};
})();
