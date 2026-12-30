/*
 * Боевая колода: подбор до пяти карт, веер карт на столе, разбор своей колоды
 * и сцены «на кон», «дуэль», «итог». Подключается после cards.js и дополняет
 * window.PokerCards. Шансы здесь считаются так же, как hero_deck_chances() в PHP;
 * решает всегда сервер, подборщик только показывает расчёт сразу.
 */
(() => {
  const P = window.PokerCards;
  if (!P) return;
  const {fx, html, flipCard, flip, stamp, merge, icon, request} = P;
  const Motion = window.PokerMotion;
  const base = window.APP_BASE || '';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'}[ch]));
  const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
  const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
  const SPARK = {common: ['#ffffff', '#d7ded9', '#bfe8d6'], rare: ['#5aa8ff', '#a8d2ff', '#ffffff'], epic: ['#b68cff', '#e3d2ff', '#ff8ad8', '#ffffff'], legendary: ['#ffd66e', '#fff4c9', '#ffb23e', '#ffffff']};
  const GLOW = {common: '#d7ded9', rare: '#5aa8ff', epic: '#b68cff', legendary: '#ffd66e'};
  const RANK = {common: 0, rare: 1, epic: 2, legendary: 3};
  const SCHOOL = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];
  const LAST_KEY = 'pokerwars_deck';

  const plural = (n, one, few, many) => {
    const a = Math.abs(n) % 100, b = a % 10;
    return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
  };
  const cardsWord = n => plural(n, 'карта', 'карты', 'карт');
  const cardsAcc = n => plural(n, 'карту', 'карты', 'карт');

  /* ───────────── Шансы колоды ───────────── */

  /** deck — [{card, combo}], data — ответ /api/hero_cards.php. Возвращает {combo: {luck, …}}. */
  const deckChances = (deck, data) => {
    const inDeck = new Set(deck.map(d => Number(d.card.id)));
    const rules = data.rules;
    const legendBonus = (data.legends || []).filter(id => !inDeck.has(Number(id))).length * rules.legend_bonus;
    const groups = {};
    deck.forEach(d => { (groups[d.combo] = groups[d.combo] || []).push(d.card); });
    const out = {};
    Object.entries(groups).forEach(([combo, cards]) => {
      const order = [...cards].sort((a, b) => (b.base - b.deck_points) - (a.base - a.deck_points) || a.id - b.id);
      const deckSum = order.slice(1).reduce((sum, c) => sum + c.deck_points, 0);
      const support = ((data.support || {})[combo] || []).filter(s => !inDeck.has(Number(s.id))).map(s => s.points).sort((a, b) => b - a).slice(0, 3);
      const supportSum = support.reduce((a, b) => a + b, 0);
      const sum = order[0].base + deckSum + supportSum + legendBonus;
      out[combo] = {luck: Math.min(rules.cap, sum), base: order[0].base, deckSum, supportSum, legendBonus, cards: cards.length, capped: sum > rules.cap};
    });
    return out;
  };

  /* ───────────── Маленькие карты и веер ───────────── */

  const mini = (card, opts = {}) => {
    const colors = card.colors || ['#3a4a44', '#0d1412'];
    const art = card.art ? `<img src="${esc(card.art)}" alt="">` : `<i aria-hidden="true">${esc(card.icon)}</i>`;
    return `<span class="dk-mini hc-${esc(card.rarity)} ${esc(opts.className || '')}" style="--hc-a:${esc(colors[0])};--hc-b:${esc(colors[1])}${opts.style ? ';' + opts.style : ''}">`
      + `<span class="dk-mini-art">${art}</span>${opts.label ? `<b>${esc(opts.label)}</b>` : ''}</span>`;
  };
  const miniBack = (style = '') => `<span class="dk-mini is-back" style="${style}"></span>`;

  /** Веер: свои карты лицом, у соперника — рубашки. front — номер карты, которая лежит сверху. */
  const fan = (cards, opts = {}) => {
    const count = opts.back ? Number(opts.count || 0) : cards.length;
    const items = [];
    for (let i = 0; i < count; i++) {
      const style = `--i:${i};--d:${i - (count - 1) / 2};z-index:${i + 1}`;
      items.push(opts.back ? miniBack(style) : mini(cards[i], {style, label: opts.labels ? `${Number(cards[i].luck)}%` : ''}));
    }
    return `<span class="dk-fan" style="--n:${count}">${items.join('')}</span>`;
  };

  /* ───────────── Окно ───────────── */

  const openSheet = (className, markup, label) => {
    const root = document.createElement('div');
    root.className = 'dkb ' + className;
    root.innerHTML = `<div class="dkb-back" data-x></div><section class="dkb-sheet" tabindex="-1" role="dialog" aria-modal="true" aria-label="${esc(label)}">${markup}</section>`;
    const opener = document.activeElement;
    document.body.appendChild(root);
    const locked = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('is-open')));
    let closed = false, onClose = null;
    const close = value => {
      if (closed) return;
      closed = true;
      root.classList.remove('is-open');
      document.body.style.overflow = locked;
      document.removeEventListener('keydown', onKey, true);
      setTimeout(() => root.remove(), 320);
      if (opener?.isConnected) opener.focus?.({preventScroll: true});
      onClose?.(value);
    };
    const onKey = event => {
      if (event.key === 'Escape') { event.stopPropagation(); if (!root.querySelector('.dkb-combo:not([hidden])')) close(null); else root.querySelector('[data-combo-x]')?.click(); return; }
      if (event.key !== 'Tab') return;
      const items = [...root.querySelectorAll('button:not(:disabled), a[href], select')].filter(el => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    root.addEventListener('click', event => { if (event.target.closest('[data-x]')) close(null); });
    return {root, close, onClose: fn => { onClose = fn; }};
  };

  /* ───────────── Подбор колоды ───────────── */

  /**
   * Собрать колоду перед боем. Возвращает {deck: [{id, combo}], cards: [...]}
   * или null, если игрок передумал.
   */
  const pick = async (options = {}) => {
    let data;
    const training = Boolean(options.training);
    try { data = await request('/api/hero_cards.php' + (training ? '?mode=training' : '')); }
    catch (error) { window.PokerUI?.toast(error.message, 'error'); return null; }
    const all = data.options || [];
    const rules = data.rules || {cap: 48, legend_bonus: 3, max: 5, loss: 2, uses: 1};
    data.rules = rules;
    const comboName = Object.fromEntries((data.combos || []).map(c => [c.key, c.name]));

    if (!all.length) {
      return new Promise(resolve => {
        const sheet = openSheet('is-note', `<div class="dkb-note">${icon('cards')}<h2>Свободных карт нет</h2>
          <p>Карты героев приходят в недельном паке, их можно выиграть в бою и получить за турнир.</p>
          <div class="dkb-note-actions"><button type="button" class="dkb-btn" data-x>Закрыть</button><a class="dkb-btn is-main" href="${esc(base)}/collection.php">Открыть коллекцию</a></div></div>`, 'Свободных карт нет');
        sheet.onClose(() => resolve(null));
        sheet.root.querySelector('a').focus({preventScroll: true});
      });
    }

    return new Promise(resolve => {
      let deck = [];
      let stage = 'all';
      let last = null;
      const lastKey = LAST_KEY + (training ? '_ai' : '');
      try { last = JSON.parse(localStorage.getItem(lastKey) || localStorage.getItem(LAST_KEY) || 'null'); } catch (_) { /* хранилище закрыто */ }
      const byId = new Map(all.map(card => [Number(card.id), card]));
      const remembered = (Array.isArray(last) ? last : []).filter(d => d && byId.has(Number(d.id))).slice(0, rules.max)
        .map(d => ({card: byId.get(Number(d.id)), combo: byId.get(Number(d.id)).rarity === 'legendary' ? (comboName[d.combo] ? d.combo : null) : byId.get(Number(d.id)).combo})).filter(d => d.combo);

      const sheet = openSheet('is-builder', `
        <header class="dkb-head"><div><h2>${training ? 'Колода для тренировки' : 'Боевая колода'}</h2><p>${esc(options.text || `Возьмите до ${rules.max} ${plural(rules.max, 'карты', 'карт', 'карт')}. Одна комбинация — сила, разные — выбор.`)}</p></div>
          <button type="button" class="dkb-x" data-x aria-label="Закрыть">×</button></header>
        <div class="dkb-tray"><div class="dkb-slots" style="--slots:${rules.max}">${Array.from({length: rules.max}, (_, i) => `<button type="button" class="dkb-slot" data-slot="${i}"></button>`).join('')}</div>
          <div class="dkb-power" aria-live="polite"></div></div>
        <div class="dkb-tools">
          <button type="button" data-preset="one">${icon('crown')}<span>Усилить одну</span></button>
          <button type="button" data-preset="many">${icon('sparkles')}<span>Разные</span></button>
          ${remembered.length ? `<button type="button" data-preset="last">${icon('history')}<span>Прошлая</span></button>` : ''}
          <button type="button" data-preset="clear" class="is-quiet" hidden>Убрать все</button>
        </div>
        <div class="dkb-body">
          <div class="dkb-tabs" role="group" aria-label="Какие комбинации показать"><button type="button" class="is-active" data-stage="all">Все</button><button type="button" data-stage="school">Школа</button><button type="button" data-stage="main">Комбинации</button></div>
          <div class="dkb-list"></div>
        </div>
        <footer class="dkb-foot"><p class="dkb-risk"></p><div><button type="button" class="dkb-btn" data-x>Отмена</button><button type="button" class="dkb-btn is-main" data-ok disabled></button></div></footer>
        <div class="dkb-combo" hidden></div>`, 'Боевая колода');
      const root = sheet.root;
      const $ = s => root.querySelector(s);
      sheet.onClose(value => resolve(value || null));

      const has = card => deck.some(d => Number(d.card.id) === Number(card.id));
      const chanceWith = (list, combo) => deckChances(list, data)[combo]?.luck || 0;
      /** Карты, которые могут усилить комбинацию: своя фракция и легендарные. */
      const pool = combo => all.filter(card => card.rarity === 'legendary' || card.combo === combo);

      // Группы по комбинациям: сверху те, что можно усилить сильнее
      const comboKeys = [...new Set(all.filter(c => c.rarity !== 'legendary').map(c => c.combo))];
      const potential = Object.fromEntries(comboKeys.map(combo => [combo, chanceWith(all.filter(c => c.combo === combo).slice(0, rules.max).map(card => ({card, combo})), combo)]));
      comboKeys.sort((a, b) => potential[b] - potential[a]);
      const legends = all.filter(card => card.rarity === 'legendary');
      const listEl = $('.dkb-list');
      const group = (key, title, note, cards, tag) => `<section class="dkb-group" data-group="${esc(key)}" data-stage-of="${tag}"><h3><b>${esc(title)}</b><small>${esc(note)}</small></h3><div class="dkb-cards">${cards.map(card => `<div class="dkb-item${card.trial ? ' is-trial' : ''}" data-id="${Number(card.id)}">${html(card.trial ? {...card, rarity_name: 'Пробная'} : card, {button: true, comboName: card.rarity === 'legendary' ? 'Любая на выбор' : card.combo_name})}<span class="dkb-gain"></span></div>`).join('')}</div></section>`;
      listEl.innerHTML = comboKeys.map(combo => group(combo, comboName[combo] || combo, `до ${potential[combo]}%`, all.filter(c => c.combo === combo && c.rarity !== 'legendary').sort((a, b) => b.base - a.base), SCHOOL.includes(combo) ? 'school' : 'main')).join('')
        + (legends.length ? group('legend', 'Легендарные', 'усилят любую комбинацию', legends, 'any') : '');

      const paint = () => {
        const chances = deckChances(deck, data);
        const full = deck.length >= rules.max;
        root.querySelectorAll('.dkb-slot').forEach((slot, i) => {
          const d = deck[i];
          const key = d ? `${d.card.id}:${d.combo}` : '';
          if (slot.dataset.key !== key) {
            slot.dataset.key = key;
            slot.classList.toggle('is-filled', Boolean(d));
            slot.innerHTML = d ? mini(d.card) : '<span class="dkb-plus" aria-hidden="true">+</span>';
          }
          slot.disabled = !d;
          slot.setAttribute('aria-label', d ? `${d.card.name}, ${comboName[d.combo]}. Убрать из колоды` : `Место ${i + 1} свободно`);
        });
        const rows = Object.entries(chances).sort((a, b) => b[1].luck - a[1].luck);
        $('.dkb-power').innerHTML = rows.length
          ? rows.map(([combo, c]) => `<span class="dkb-chip${c.capped || c.luck >= rules.cap ? ' is-max' : ''}" style="--p:${Math.round(c.luck / rules.cap * 100)}%"><b>${esc(comboName[combo])}</b><i>${c.luck}%</i></span>`).join('')
          : '<span class="dkb-empty">Сила комбинаций появится здесь, когда вы добавите карту</span>';
        root.querySelectorAll('.dkb-item').forEach(item => {
          const card = byId.get(Number(item.dataset.id));
          const inside = has(card);
          const gain = item.querySelector('.dkb-gain');
          item.classList.toggle('is-in', inside);
          item.classList.toggle('is-off', full && !inside);
          if (inside) gain.textContent = 'в колоде';
          else if (card.rarity === 'legendary') gain.textContent = `до +${card.base}%`;
          else { const before = chances[card.combo]?.luck || 0; const add = chanceWith([...deck, {card, combo: card.combo}], card.combo) - before; gain.textContent = before && add <= 0 ? 'уже максимум' : `+${Math.max(0, add)}%`; }
          item.querySelector('.hc').setAttribute('aria-pressed', String(inside));
        });
        const ok = $('[data-ok]');
        ok.disabled = !deck.length;
        ok.textContent = deck.length ? `${options.ok || 'Поставить'} · ${deck.length} ${cardsWord(deck.length)}` : 'Добавьте карту';
        const give = Math.min(rules.loss, deck.length);
        $('.dkb-risk').innerHTML = training ? (all.some(card => card.trial) ? 'Карты не рискуют. Пробные даются только на эту партию' : 'Карты не рискуют: после партии все останутся у вас')
          : !deck.length ? 'Можно начать и с одной карты' : deck.length === 1 ? 'Проиграете — эта карта уйдёт сопернику' : `Проиграете — <b>${give} из ${deck.length}</b> уйдут сопернику`;
        $('[data-preset="clear"]').hidden = !deck.length;
      };

      /** Карта перелетает из списка в свой слот. */
      const fly = (fromEl, index) => {
        const slot = root.querySelectorAll('.dkb-slot')[index]?.firstElementChild;
        if (!slot || !fromEl || fx.reduce()) return;
        const a = fromEl.getBoundingClientRect(), b = slot.getBoundingClientRect();
        if (!a.width || !b.width) return;
        fx.anim(slot, [
          {transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${(a.width / b.width).toFixed(3)})`, opacity: .4},
          {transform: 'none', opacity: 1},
        ], {duration: 460, easing: EASE_OUT, fill: 'none'});
      };
      const hint = text => {
        const risk = $('.dkb-risk');
        risk.textContent = text;
        fx.anim(risk, [{color: '#ffe08a'}, {color: '#ffe08a', offset: .7}, {}], {duration: 1800, fill: 'none'});
      };
      const add = (card, combo, fromEl) => {
        deck.push({card, combo});
        paint();
        fx.sound.flip();
        fly(fromEl, deck.length - 1);
      };
      const remove = index => { deck.splice(index, 1); fx.sound.pop(); paint(); };

      const askCombo = (card, fromEl) => {
        const box = $('.dkb-combo');
        const keys = Object.keys(comboName);
        const chances = deckChances(deck, data);
        const items = keys.map(combo => ({combo, luck: chanceWith([...deck, {card, combo}], combo), inDeck: Boolean(chances[combo])})).sort((a, b) => Number(b.inDeck) - Number(a.inDeck) || b.luck - a.luck);
        box.innerHTML = `<div class="dkb-combo-card"><h3>Что усилит «${esc(card.name)}»?</h3><div class="dkb-combo-list">${items.map(i => `<button type="button" data-combo="${esc(i.combo)}" class="${i.inDeck ? 'is-in' : ''}"><b>${esc(comboName[i.combo])}</b><i>${i.luck}%</i></button>`).join('')}</div><button type="button" class="dkb-btn" data-combo-x>Назад</button></div>`;
        box.hidden = false;
        fx.anim(box, [{opacity: 0}, {opacity: 1}], {duration: 220, easing: EASE_OUT, fill: 'none'});
        box.querySelector('[data-combo]').focus({preventScroll: true});
        box.onclick = event => {
          const chosen = event.target.closest('[data-combo]');
          if (chosen) { box.hidden = true; add(card, chosen.dataset.combo, fromEl); fromEl?.focus?.({preventScroll: true}); }
          else if (event.target === box || event.target.closest('[data-combo-x]')) { box.hidden = true; fromEl?.focus?.({preventScroll: true}); }
        };
      };

      /* Готовые наборы */
      const presetOne = () => {
        let best = null;
        Object.keys(comboName).forEach(combo => {
          const list = [];
          // Добавляем по одной, пока шанс растёт: лишнюю карту рисковать незачем
          for (;;) {
            if (list.length >= rules.max) break;
            const now = chanceWith(list, combo);
            const next = pool(combo).filter(card => !list.some(d => d.card.id === card.id)).map(card => ({card, luck: chanceWith([...list, {card, combo}], combo)})).sort((a, b) => b.luck - a.luck || RANK[a.card.rarity] - RANK[b.card.rarity])[0];
            if (!next || (list.length && next.luck <= now)) break;
            list.push({card: next.card, combo});
          }
          const luck = chanceWith(list, combo);
          if (list.length && (!best || luck > best.luck || (luck === best.luck && list.length < best.list.length))) best = {luck, list};
        });
        return best?.list || [];
      };
      const presetMany = () => {
        const singles = comboKeys.map(combo => all.filter(c => c.combo === combo).map(card => ({card, combo, luck: chanceWith([{card, combo}], combo)})).sort((a, b) => b.luck - a.luck)[0]).filter(Boolean).sort((a, b) => b.luck - a.luck);
        const list = singles.slice(0, rules.max);
        // Удача есть и в школе, и во второй части — чтобы ни одна не пропала
        [['school', SCHOOL], ['main', Object.keys(comboName).filter(k => !SCHOOL.includes(k))]].forEach(([, keys]) => {
          if (rules.max < 2 || list.some(d => keys.includes(d.combo))) return;
          const spare = singles.find(d => keys.includes(d.combo));
          if (spare && list.length) list[list.length - 1] = spare;
        });
        return list.map(({card, combo}) => ({card, combo}));
      };
      const usePreset = kind => {
        const next = kind === 'one' ? presetOne() : kind === 'many' ? presetMany() : kind === 'last' ? remembered.slice() : [];
        deck = [];
        paint();
        next.forEach((d, i) => { deck.push(d); });
        paint();
        if (next.length) {
          fx.sound.whoosh();
          root.querySelectorAll('.dkb-slot.is-filled > *').forEach((el, i) => { if (!fx.reduce()) fx.anim(el, [{transform: 'translateY(26px) scale(.8)', opacity: 0}, {transform: 'none', opacity: 1}], {duration: 520, delay: i * 70, easing: EASE_OUT, fill: 'backwards'}); });
        }
      };

      root.addEventListener('click', event => {
        const preset = event.target.closest('[data-preset]');
        if (preset) { usePreset(preset.dataset.preset); return; }
        const tab = event.target.closest('[data-stage]');
        if (tab) {
          stage = tab.dataset.stage;
          root.querySelectorAll('[data-stage]').forEach(b => b.classList.toggle('is-active', b === tab));
          root.querySelectorAll('.dkb-group').forEach(g => { g.hidden = stage !== 'all' && g.dataset.stageOf !== stage && g.dataset.stageOf !== 'any'; });
          $('.dkb-body').scrollTop = 0;
          return;
        }
        const slot = event.target.closest('.dkb-slot');
        if (slot && deck[Number(slot.dataset.slot)]) { remove(Number(slot.dataset.slot)); return; }
        const button = event.target.closest('.dkb-item .hc');
        if (button) {
          const card = byId.get(Number(button.dataset.cardId));
          const at = deck.findIndex(d => Number(d.card.id) === Number(card.id));
          if (at >= 0) { remove(at); return; }
          if (deck.length >= rules.max) { fx.shake($('.dkb-slots'), 4, 320); hint(`В колоде уже ${rules.max}. Нажмите на карту наверху, чтобы освободить место`); return; }
          if (card.rarity === 'legendary') askCombo(card, button); else add(card, card.combo, button);
          return;
        }
        if (event.target.closest('[data-ok]') && deck.length) {
          const chosen = deck.map(d => ({id: Number(d.card.id), combo: d.combo}));
          try { localStorage.setItem(lastKey, JSON.stringify(chosen)); } catch (_) { /* не запомним, и ладно */ }
          const chances = deckChances(deck, data);
          sheet.close({deck: chosen, loss: rules.loss, cards: deck.map(d => ({...d.card, combo: d.combo, combo_name: comboName[d.combo], luck: chances[d.combo].luck}))});
        }
      });
      paint();
      $('.dkb-sheet').focus({preventScroll: true});
    });
  };

  /* ───────────── Колода во время партии ───────────── */

  /** Своя колода: что даёт каждая карта, помогает ли она сейчас и сколько уже помогла. */
  const deckInfo = hero => {
    const mine = hero?.mine;
    if (!mine?.cards?.length) return;
    const targets = new Map((mine.targets || []).map(t => [t.combo, t]));
    const left = [];
    if (mine.luck_school_left > 0) left.push('в школе');
    if (mine.luck_main_left > 0) left.push('в комбинациях');
    const times = n => `${n} ${plural(n, 'раз', 'раза', 'раз')}`;
    const sheet = openSheet('is-info', `
      <header class="dkb-head"><div><h2>Ваша колода</h2><p>${left.length ? `Кнопка «Удача» ещё есть: ${left.join(' и ')}.` : 'Кнопка «Удача» в этой партии уже сыграла.'}</p></div><button type="button" class="dkb-x" data-x aria-label="Закрыть">×</button></header>
      <div class="dkb-body"><div class="dkb-rows">${mine.cards.map(card => `<div class="dkb-row${targets.has(card.combo) ? ' is-now' : ''}">${mini(card)}<div><b>${esc(card.name)}</b><span>Усиливает «${esc(card.combo_name)}»</span>
        <small>${targets.has(card.combo) ? 'Помогает сейчас' : SCHOOL.includes(card.combo) ? 'Помогает в школе, пока строка открыта' : 'Помогает во второй части, пока строка открыта'}${Number(card.helped) ? ` · помогла ${times(Number(card.helped))}` : ''}</small></div><strong>${Number(card.luck)}%</strong></div>`).join('')}</div>
        <p class="dkb-explain">${icon('sparkles')}<span>Процент — шанс, что карта поможет броску: кости перебросятся сами, и останется лучший вариант для её комбинации. Так на каждом броске, пока строка открыта.</span></p>
        <p class="dkb-explain">${icon('dice')}<span>Кнопка «Удача» срабатывает всегда: ещё ${times(Number(mine.luck_tries || 5))} бросает кости и оставляет лучшее. По одному разу в школе и в комбинациях.</span></p>
        ${hero.training ? `<p class="dkb-explain">${icon('cards')}<span>Это тренировка с ИИ: после партии все карты останутся у вас. У соперника столько же карт такой же силы.</span></p>` : `<p class="dkb-explain">${icon('warning')}<span>Проиграете — ${mine.cards.length === 1 ? 'эта карта уйдёт' : `${Math.min(hero.loss || 2, mine.cards.length)} ${cardsWord(Math.min(hero.loss || 2, mine.cards.length))} из ${mine.cards.length} уйдут`} сопернику. Выиграете — заберёте ${Math.min(hero.loss || 2, Number(hero.others?.[0]?.count || hero.loss || 2))} из его колоды.</span></p>`}</div>`, 'Ваша колода');
    sheet.root.querySelector('.dkb-x').focus({preventScroll: true});
  };

  const foeInfo = (count, name, loss, training = false, watching = false) => {
    const sheet = openSheet('is-note', `<div class="dkb-note"><div class="dkb-note-fan">${fan([], {back: true, count})}</div><h2>Колода-загадка</h2>
      <p>У игрока ${esc(name)} в бою ${count} ${cardsWord(count)}. Какие комбинации они усиливают, вы узнаете после партии.</p>
      ${watching ? '' : `<p>${training ? 'Колода ИИ равна вашей по силе, но усиливает другие комбинации. Это тренировка: карты ни к кому не переходят.' : `Победите — заберёте ${Math.min(loss || 2, count)} ${cardsAcc(Math.min(loss || 2, count))} отсюда.`}</p>`}
      <div class="dkb-note-actions"><button type="button" class="dkb-btn is-main" data-x>Понятно</button></div></div>`, 'Колода соперника');
    sheet.root.querySelector('.dkb-btn').focus({preventScroll: true});
  };

  /**
   * Карты крупно, по одной: листаются стрелками, пальцем и по миниатюрам. Открывается
   * после партии — разобрать, чем играл соперник и насколько каждая карта ему помогла.
   */
  const viewCards = (cards, index = 0, title = 'Колода соперника') => {
    if (!cards?.length) return;
    let at = Math.max(0, Math.min(cards.length - 1, index));
    const many = cards.length > 1;
    const arrow = (step, label, path) => many ? `<button type="button" class="dkb-view-step" data-step="${step}" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></button>` : '<span></span>';
    const sheet = openSheet('is-view', `
      <header class="dkb-head"><div><h2>${esc(title)}</h2><p data-count></p></div><button type="button" class="dkb-x" data-x aria-label="Закрыть">×</button></header>
      <div class="dkb-view"><div class="dkb-view-stage">${arrow(-1, 'Предыдущая карта', 'M15 5l-7 7 7 7')}<div class="dkb-view-card"></div>${arrow(1, 'Следующая карта', 'M9 5l7 7-7 7')}</div>
        <div class="dkb-view-text" aria-live="polite"></div>
        ${many ? `<div class="dkb-view-tabs">${cards.map((card, i) => `<button type="button" data-at="${i}" aria-label="${esc(card.name)}">${mini(card)}</button>`).join('')}</div>` : ''}</div>`, title);
    const $ = selector => sheet.root.querySelector(selector);
    const box = $('.dkb-view-card');
    const show = (next, dir = 0) => {
      at = (next + cards.length) % cards.length;
      const card = cards[at], power = Number(card.luck || 0), helped = Number(card.helped || 0);
      const combo = card.combo_name || '';
      $('[data-count]').textContent = many ? `Карта ${at + 1} из ${cards.length}` : 'Одна карта';
      box.innerHTML = html(card, {comboName: combo});
      const same = cards.filter(other => other.combo === card.combo).length;
      $('.dkb-view-text').innerHTML = `<dl><div><dt>Усиливает</dt><dd>${esc(combo)}</dd></div><div><dt>Сила в бою</dt><dd class="is-power">${power}%</dd></div><div><dt>Помогла</dt><dd>${helped ? `${helped} ${plural(helped, 'раз', 'раза', 'раз')}` : 'ни разу'}</dd></div></dl>`
        + (same > 1 ? `<p>На «${esc(combo)}» в колоде ${same} ${cardsWord(same)}, поэтому сила общая.</p>` : '');
      sheet.root.querySelectorAll('[data-at]').forEach((b, i) => { b.classList.toggle('is-active', i === at); b.setAttribute('aria-current', String(i === at)); });
      if (dir && !fx.reduce()) fx.anim(box.firstElementChild, [{opacity: 0, transform: `translateX(${dir * 34}px)`}, {opacity: 1, transform: 'none'}], {duration: 420, easing: EASE_OUT, fill: 'none'});
    };
    sheet.root.addEventListener('click', event => {
      const step = event.target.closest('[data-step]'), tab = event.target.closest('[data-at]');
      if (step) { fx.sound.flip(); show(at + Number(step.dataset.step), Number(step.dataset.step)); }
      else if (tab && Number(tab.dataset.at) !== at) { fx.sound.flip(); show(Number(tab.dataset.at), Number(tab.dataset.at) > at ? 1 : -1); }
    });
    sheet.root.addEventListener('keydown', event => { if (many && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) { const d = event.key === 'ArrowLeft' ? -1 : 1; show(at + d, d); } });
    let from = null;
    $('.dkb-view-stage').addEventListener('pointerdown', event => { from = event.clientX; });
    sheet.root.addEventListener('pointerup', event => {
      const moved = from === null ? 0 : event.clientX - from;
      from = null;
      if (many && Math.abs(moved) > 40) show(at + (moved < 0 ? 1 : -1), moved < 0 ? 1 : -1);
    });
    show(at);
    $('.dkb-x').focus({preventScroll: true});
  };

  /**
   * На какую комбинацию потратить удачу. Одна подходящая — сразу она, без вопроса.
   * Возвращает ключ комбинации или null, если передумали.
   */
  const chooseLuck = (anchor, targets) => new Promise(resolve => {
    if (!targets || targets.length < 2) { resolve(targets?.[0]?.combo ?? ''); return; }
    document.querySelector('.dk-luck-pop')?.remove();
    const pop = document.createElement('div');
    pop.className = 'dk-luck-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'На что потратить удачу');
    pop.innerHTML = `<b>На что удача?</b>${targets.map(t => `<button type="button" data-combo="${esc(t.combo)}"><span>${esc(t.name)}</span></button>`).join('')}`;
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth;
    pop.style.left = `${Math.max(10, Math.min(window.innerWidth - w - 10, r.left + r.width / 2 - w / 2))}px`;
    pop.style.bottom = `${window.innerHeight - r.top + 10}px`;
    fx.anim(pop, [{opacity: 0, transform: 'translateY(10px) scale(.96)'}, {opacity: 1, transform: 'none'}], {duration: 260, easing: EASE_OUT, fill: 'none'});
    const done = value => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', onKey, true);
      pop.remove();
      resolve(value);
    };
    const outside = event => { if (!pop.contains(event.target)) done(null); };
    const onKey = event => { if (event.key === 'Escape') { event.stopPropagation(); done(null); anchor.focus?.(); } };
    pop.addEventListener('click', event => { const b = event.target.closest('[data-combo]'); if (b) done(b.dataset.combo); });
    setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); });
    pop.querySelector('button').focus({preventScroll: true});
  });

  /* ───────────── Сцены ───────────── */

  const strongest = cards => cards.reduce((a, b) => (RANK[b.rarity] > RANK[a.rarity] ? b : a), cards[0]);

  /**
   * Движок поз для сцен с колодами. У каждой величины (место, поворот, размер, раскрытие
   * веера) есть цель, и она догоняет её пружиной каждый кадр. Новый этап только меняет цель:
   * движение продолжается с того же места и с той же скоростью — без пауз, скачков и
   * карт, которые стоят на месте до своего выхода. Время сцены идёт вместе с кадрами,
   * поэтому в свёрнутой вкладке она ждёт, а не проскакивает.
   */
  const makeScene = () => {
    const values = [], painters = [], marks = [];
    let time = 0, last = 0, raf = 0, stopped = false;
    const step = dt => {
      const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
      for (const v of values) for (let i = 0; i < n; i++) {
        v.speed += (v.pace * v.pace * (v.to - v.now) - 2 * v.damping * v.pace * v.speed) * h;
        v.now += v.speed * h;
      }
    };
    const paint = () => painters.forEach(fn => fn(time));
    const check = () => { for (let i = marks.length - 1; i >= 0; i--) if (marks[i].ready()) marks.splice(i, 1)[0].done(); };
    const frame = now => {
      if (stopped) return;
      const dt = last ? Math.min(.05, (now - last) / 1000) : .016;
      last = now;
      time += dt * 1000;
      step(dt); paint(); check();
      raf = requestAnimationFrame(frame);
    };
    const until = (ready, limit = Infinity) => new Promise(done => { const end = time + limit; marks.push({ready: () => time >= end || ready(), done}); });
    return {
      value: (now, pace = 5, damping = 1) => { const v = {now, to: now, speed: 0, pace, damping}; values.push(v); return v; },
      go: (v, to, pace, damping) => { v.to = to; if (pace) v.pace = pace; if (damping) v.damping = damping; },
      onPaint: fn => painters.push(fn),
      until,
      wait: ms => until(() => false, ms),
      start: () => { paint(); raf = requestAnimationFrame(frame); },
      /** «Спокойные» анимации: сразу конечная поза, без движения. */
      settle: () => { values.forEach(v => { v.now = v.to; v.speed = 0; }); paint(); },
      stop: () => { stopped = true; cancelAnimationFrame(raf); marks.splice(0).forEach(m => m.done()); },
    };
  };

  /** Колода в сцене: поза целиком + раскрытие веера у каждой карты. */
  const deckActor = (scene, el, start) => {
    const cards = [...el.querySelector('.dk-fan').children];
    const v = k => scene.value(start[k] ?? (k === 'scale' ? 1 : 0), 4.6);
    const a = {el, x: v('x'), y: v('y'), rot: v('rot'), tilt: v('tilt'), scale: v('scale'), alpha: v('alpha'), float: scene.value(0, 2), hum: scene.value(0, 2),
      fan: cards.map(() => scene.value(start.fan || 0, 4)), phase: start.phase || 0, axis: start.axis || 'x'};
    a.alpha.pace = 9;
    el.style.willChange = 'transform, opacity';
    scene.onPaint(t => {
      const s = t / 1000, f = a.float.now, h = a.hum.now;
      const dy = Math.sin(s * 1.15 + a.phase) * 5 * f + Math.sin(s * 31 + a.phase) * h * .5;
      const dx = Math.sin(s * 27 + a.phase * 2) * h;
      const rot = a.rot.now + Math.sin(s * .9 + a.phase) * .7 * f + Math.sin(s * 23 + a.phase) * h * .25;
      const turn = a.axis === 'x' ? `rotateY(${a.tilt.now.toFixed(2)}deg)` : `rotateX(${a.tilt.now.toFixed(2)}deg)`;
      el.style.transform = `perspective(1200px) translate3d(${(a.x.now + dx).toFixed(2)}px, ${(a.y.now + dy).toFixed(2)}px, 0) ${turn} rotate(${rot.toFixed(3)}deg) scale(${a.scale.now.toFixed(4)})`;
      el.style.opacity = Math.max(0, Math.min(1, a.alpha.now)).toFixed(3);
      cards.forEach((card, i) => {
        const d = i - (cards.length - 1) / 2, k = a.fan[i].now;
        card.style.transform = `translateX(calc(var(--step) * ${(d * (k - 1)).toFixed(4)})) translateY(${(d * d * 1.6 * k).toFixed(2)}px) rotate(${(d * 6 * k).toFixed(3)}deg)`;
      });
    });
    a.open = (k, pace, damping, spreadBy = 0) => a.fan.forEach((f, i) => scene.go(f, k, pace * (1 - spreadBy * Math.abs(i - (cards.length - 1) / 2)), damping));
    return a;
  };
  /** Рисунки героев готовы до выхода карт — иначе они «допрыгивают» уже в полёте. */
  const artReady = root => Promise.race([Promise.all([...root.querySelectorAll('img')].map(img => img.decode?.().catch(() => {}))), new Promise(done => setTimeout(done, 1200))]);
  const pressed = async (root, button) => {
    // Место под кнопку занято с самого начала: её появление ничего не сдвигает
    button.style.visibility = '';
    fx.anim(button, [{opacity: 0, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}], {duration: 600, easing: EASE_OUT, fill: 'none'});
    button.focus({preventScroll: true});
    await new Promise(done => {
      button.addEventListener('click', done, {once: true});
      root.addEventListener('keydown', event => { if (event.key === 'Escape') done(); });
    });
  };

  /** Колода ложится на кон: поднимается, набирает силу, бьёт о стол и раскрывается веером. */
  const stake = async (cards, info = {}) => {
    const list = (Array.isArray(cards) ? cards : [cards]).filter(Boolean);
    if (!list.length) return;
    const top = strongest(list);
    const loss = Math.min(info.loss || 2, list.length);
    fx.setSpeed(1);
    const root = document.createElement('div');
    root.className = 'fx-stage fx-stake';
    root.innerHTML = `<div class="fx-stake-plate" aria-hidden="true"></div><div class="fx-stake-card"><i class="fx-duel-light" aria-hidden="true" style="--c:${GLOW[top.rarity]}"></i>${fan(list, {labels: true})}</div>
      <div class="fx-stake-text" role="status"><b>${list.length > 1 ? 'Колода на кону' : 'Карта на кону'}</b><span>${list.length > 1 ? `Выиграете — все карты останутся с вами и придут карты соперника. Проиграете — ${loss} ${cardsWord(loss)} уйдут ему.` : 'Выиграете — заберёте карты соперника. Проиграете — эта уйдёт ему.'}</span></div><button type="button" class="fx-skip fx-continue" style="visibility:hidden">Продолжить</button>`;
    root.style.opacity = '0';
    document.body.appendChild(root);
    const deckEl = root.querySelector('.fx-stake-card');
    const scene = makeScene();
    const deck = deckActor(scene, deckEl, {y: innerHeight * .5 + 160, rot: -9, scale: .82, tilt: 34, axis: 'y'});
    const light = root.querySelector('.fx-duel-light'), shine = scene.value(0, 3);
    scene.onPaint(t => { light.style.opacity = Math.max(0, Math.min(1, shine.now * (1 + Math.sin(t / 900) * .06))).toFixed(3); });
    scene.go(shine, .6);
    scene.go(deck.y, 0); scene.go(deck.rot, 0); scene.go(deck.scale, 1); scene.go(deck.tilt, 0); scene.go(deck.alpha, 1); deck.open(1, 4, 1);
    try {
      await artReady(root);
      fx.anim(root, [{opacity: 0}, {opacity: 1}], {duration: 600, easing: EASE_OUT});
      if (fx.reduce()) scene.settle();
      else {
        scene.go(deck.y, -34, 4.4); scene.go(deck.rot, 2, 4.4); scene.go(deck.scale, 1.06, 4.4); scene.go(deck.tilt, 10, 4); scene.go(shine, 0); deck.open(0, 4, 1);
        scene.start();
        fx.sound.whoosh();
        await scene.wait(1250);
        fx.implode(...fx.center(deckEl), {count: 34, colors: SPARK[top.rarity], radius: 200, life: [.8, 1.4]});
        fx.sound.charge(1);
        scene.go(shine, .55, 2.4); scene.go(deck.y, -58, 3.4); scene.go(deck.scale, 1.12, 3.4); scene.go(deck.tilt, 16, 3.4); if (!Motion.soft()) scene.go(deck.hum, 1.1, 2.6);
        await scene.wait(1150);
        // Удар о стол: разгон вниз, на касании — отскок
        scene.go(deck.hum, 0, 12); scene.go(deck.y, 26, 15); scene.go(deck.rot, 0, 9); scene.go(deck.scale, .99, 13); scene.go(deck.tilt, 0, 12);
        await scene.until(() => deck.y.now >= -1, 600);
        deck.y.speed = -190; scene.go(deck.y, 0, 9, .8); scene.go(deck.scale, 1, 7, .8);
        deck.open(1, 7.5, .74, .07);
        const r = deckEl.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.bottom - 6;
        fx.sound.thud();
        fx.buzz(35);
        shine.speed = 2.5; scene.go(shine, .62, 2.2);
        fx.burst(x, y, {count: 20, kind: 'coin', speed: [220, 480], angle: -Math.PI / 2, cone: 2.3, gravity: 820, drag: .985, size: [6, 9], life: [1.3, 1.9]});
        fx.burst(x, y, {count: 26, colors: ['#ffd66e', '#fff4c9'], angle: -Math.PI / 2, cone: 2.6, speed: [150, 420], drag: .94, gravity: 200, life: [.9, 1.5]});
        if (list.length > 1) fx.sound.flip();
        await scene.wait(800);
      }
      root.querySelector('.fx-stake-plate').classList.add('is-hit');
      root.querySelector('.fx-stake-text').classList.add('is-shown');
      await fx.wait(800);
      await pressed(root, root.querySelector('.fx-continue'));
      await fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: 450, easing: EASE_OUT}).finished;
    } finally { scene.stop(); root.remove(); fx.setSpeed(1); }
  };

  /**
   * Начало боя. Обе колоды выезжают с двух сторон одновременно, отходят для разгона,
   * сталкиваются и раскрываются; после «Играть» каждая улетает на своё место на столе.
   * На вертикальном экране соперник сверху, свои карты снизу — так они крупнее.
   */
  const duel = async ({mine, mineLabel, otherCount, otherLabel, loss, training}) => {
    const cards = Array.isArray(mine) ? mine : [mine];
    const theirs = Math.max(1, Number(otherCount) || 1);
    const take = Math.min(loss || 2, theirs);
    const root = document.createElement('div');
    root.className = 'fx-stage fx-duel';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Бой на карты');
    const side = (cls, fanHtml, label, n) => `<figure class="fx-duel-side ${cls}"><span class="fx-duel-deck">${fanHtml}</span><figcaption><b>${esc(label)}</b><small>${n} ${cardsWord(n)}</small></figcaption></figure>`;
    root.innerHTML = `<div class="fx-duel-bg"></div><div class="fx-duel-row">
        ${side('is-mine', fan(cards, {labels: true}), mineLabel, cards.length)}
        <span class="fx-duel-mid"><i class="fx-duel-light" aria-hidden="true"></i><b class="fx-vs" aria-hidden="true">VS</b></span>
        ${side('is-other', fan([], {back: true, count: theirs}), otherLabel, theirs)}
      </div><p class="fx-duel-text">${training ? 'Тренировка: все карты останутся у вас' : `Победитель заберёт ${take} ${cardsAcc(take)} соперника`}</p><button type="button" class="fx-skip" style="visibility:hidden">Играть</button>`;
    const bg = root.querySelector('.fx-duel-bg');
    const vs = root.querySelector('.fx-vs');
    const light = root.querySelector('.fx-duel-light');
    const captions = root.querySelectorAll('figcaption');
    // Всё скрыто до своего выхода
    [bg, vs, light, ...captions, ...root.querySelectorAll('.fx-duel-deck')].forEach(el => { el.style.opacity = '0'; });
    document.body.appendChild(root);
    const docks = [document.getElementById('battleMine'), document.getElementById('battleFoe')];
    const upright = matchMedia('(max-width: 640px) and (orientation: portrait)').matches;
    const axis = upright ? 'y' : 'x';
    const scene = makeScene();
    // out — направление от центра: свои карты слева (или снизу), соперник справа (или сверху)
    const actors = [...root.querySelectorAll('.fx-duel-deck')].map((el, i) => {
      const out = upright ? (i ? -1 : 1) : (i ? 1 : -1);
      const far = (upright ? innerHeight : innerWidth) / 2 + 120;
      const a = deckActor(scene, el, {[axis]: far * out, rot: out * 11, tilt: upright ? out * 38 : out * -42, scale: .9, phase: i * 2.1, axis});
      return Object.assign(a, {out, main: a[axis]});
    });
    const center = scene.value(0, 5), charge = scene.value(0, 3), vsSize = scene.value(1.9, 9, .62), vsAlpha = scene.value(0, 14);
    scene.onPaint(t => {
      vs.style.opacity = Math.max(0, Math.min(1, vsAlpha.now)).toFixed(3);
      vs.style.transform = `scale(${vsSize.now.toFixed(4)})`;
      light.style.opacity = Math.max(0, Math.min(1, charge.now * (1 + Math.sin(t / 900) * .06))).toFixed(3);
      light.style.transform = `translate(-50%, -50%) scale(${(.55 + center.now * .45).toFixed(4)})`;
    });
    const rest = () => actors.forEach(a => { scene.go(a.main, 0); scene.go(a.rot, a.out * 2.5); scene.go(a.tilt, upright ? a.out * 6 : a.out * -9); scene.go(a.scale, 1); });
    let stopRays = null;
    try {
      docks.forEach(d => { if (d) d.style.opacity = '0'; });
      await artReady(root);
      fx.anim(bg, [{opacity: 0}, {opacity: 1}], {duration: window.PokerLoader?.covering() ? 1 : 800, easing: EASE_OUT});
      if (fx.reduce()) {
        rest(); actors.forEach(a => { scene.go(a.alpha, 1); a.open(1, 5, 1); });
        scene.go(vsAlpha, 1); scene.go(vsSize, 1); scene.go(charge, .5); scene.go(center, 1);
        scene.settle();
        captions.forEach(el => fx.anim(el, [{opacity: 0}, {opacity: 1}], {duration: 500, easing: EASE_OUT}));
      } else {
        scene.start();
        await scene.wait(260);
        // 1) Выход: обе колоды сразу, навстречу друг другу
        fx.sound.whoosh();
        rest();
        actors.forEach(a => { [a.main, a.rot, a.tilt, a.scale].forEach(v => { v.pace = 3.9; }); scene.go(a.alpha, 1, 8); a.open(.42, 3, 1); });
        await scene.wait(1150);
        captions.forEach((el, i) => fx.anim(el, [{opacity: 0}, {opacity: 1}], {duration: 700, delay: i * 120, easing: EASE_OUT, fill: 'both'}));
        await scene.wait(650);
        // 2) Отходят для разгона, между ними собирается свет
        const [x, y] = fx.center(root.querySelector('.fx-duel-mid'));
        const back = Math.min(54, (upright ? innerHeight * .034 : innerWidth * .045));
        actors.forEach(a => { scene.go(a.main, a.out * back, 3.6); scene.go(a.rot, a.out * 7, 3.6); scene.go(a.tilt, a.tilt.to * 2, 3.6); scene.go(a.scale, 1.05, 3.6); a.open(.12, 3.8, 1); if (!Motion.soft()) scene.go(a.hum, .9, 2.4); });
        scene.go(charge, .62, 2.6); scene.go(center, .7, 2.6);
        fx.sound.charge(1.1);
        fx.implode(x, y, {count: 44, colors: ['#ffd66e', '#ff9a3d', '#ffffff'], radius: 230, life: [.9, 1.4]});
        await scene.wait(1150);
        // 3) Столкновение
        const boxes = actors.map(a => { const [cx, cy] = fx.center(a.el); return Math.abs(upright ? cy - y : cx - x) - Math.abs(a.main.now); });
        const half = root.querySelector('.dk-mini').offsetWidth * (upright ? .7 : .5);
        const reach = boxes.map(d => Math.max(16, d - half * .9));
        actors.forEach((a, i) => { scene.go(a.hum, 0, 14); scene.go(a.main, -a.out * reach[i] * 1.25, 13); scene.go(a.rot, -a.out * 4, 13); scene.go(a.tilt, 0, 12); });
        await scene.until(() => actors.every((a, i) => -a.out * a.main.now >= reach[i] * .94), 650);
        actors.forEach((a, i) => { a.main.speed = a.out * reach[i] * 6; scene.go(a.main, 0, 6, .82); scene.go(a.rot, a.out * 2.5, 6, .8); scene.go(a.tilt, upright ? a.out * 6 : a.out * -9, 5, 1); scene.go(a.scale, 1, 5, 1); a.open(1, 7, .74, .07); scene.go(a.float, 1, 1.4); });
        scene.go(vsAlpha, 1, 16); scene.go(vsSize, 1, 11, .6);
        charge.now = Math.max(charge.now, .8); charge.speed = 2; scene.go(charge, .6, 2.4, 1); scene.go(center, 1.15, 6, .7);
        fx.sound.clash();
        fx.buzz(40);
        fx.ring(x, y, '#ff9a3d', 420, {duration: 1500, host: root, z: -1});
        stopRays = fx.rays(x, y, '#ffb35c', Math.min(720, Math.max(innerWidth, innerHeight) * .95), root, -1);
        fx.burst(x, y, {count: 70, colors: ['#fff4c9', '#ffd66e', '#ff8a3d', '#ffffff'], speed: [220, 680], drag: .94, gravity: 200, size: [1.6, 3.2], life: [1, 1.8]});
        await scene.wait(1250);
      }
      root.querySelector('.fx-duel-text').classList.add('is-shown');
      await fx.wait(700);
      await pressed(root, root.querySelector('.fx-skip'));
      // 4) Колоды улетают на свои места на столе
      const homes = actors.map((a, i) => { const f = docks[i]?.querySelector('.dk-fan'); const b = f?.getBoundingClientRect(); return b && b.width > 4 && b.bottom > 0 && b.top < innerHeight ? b : null; });
      root.style.pointerEvents = 'none';
      [bg, vs, ...captions, root.querySelector('.fx-duel-text'), root.querySelector('.fx-skip')].forEach(el => fx.anim(el, [{opacity: getComputedStyle(el).opacity}, {opacity: 0}], {duration: el === bg ? 800 : 380, easing: EASE_OUT}));
      scene.go(vsAlpha, 0, 10); scene.go(charge, 0, 6); stopRays?.(); stopRays = null;
      if (!fx.reduce() && homes.every(Boolean)) {
        actors.forEach((a, i) => {
          const [cx, cy] = fx.center(a.el), own = a.el.querySelector('.dk-fan').offsetWidth;
          scene.go(a.x, a.x.now + homes[i].left + homes[i].width / 2 - cx, 5.4, 1); scene.go(a.y, a.y.now + homes[i].top + homes[i].height / 2 - cy, 5.4, 1);
          scene.go(a.scale, homes[i].width / own, 5.4, 1); scene.go(a.rot, 0, 5.4, 1); scene.go(a.tilt, 0, 5.4, 1); scene.go(a.float, 0, 6);
        });
        await scene.wait(950);
      }
      docks.forEach(d => { if (d) { d.style.opacity = ''; fx.anim(d, [{opacity: 0}, {opacity: 1}], {duration: 380, easing: EASE_OUT, fill: 'none'}); } });
      await fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: 380, easing: 'linear'}).finished;
    } finally {
      docks.forEach(d => { if (d) d.style.opacity = ''; });
      stopRays?.(); scene.stop(); root.remove();
    }
  };

  /**
   * Итог по картам. cards — [{el, burned}]: выигранные (лежат рубашкой вверх),
   * проигранные или вернувшиеся (лицом).
   */
  const result = async ({status, cards}) => {
    const list = (cards || []).filter(c => c?.el);
    if (!list.length) return;
    await fx.wait(900);
    if (status === 'won') {
      for (const {el, burned} of list) {
        const [x, y] = fx.center(el);
        el.classList.add('is-charging');
        fx.implode(x, y, {count: 24, colors: SPARK[el.dataset.rarity] || SPARK.common, radius: 140, life: [.8, 1.2]});
        fx.sound.charge(.8);
        await fx.wobble(el.querySelector('.pk-tilt'), {duration: 1100, amp: [.2, 1.8], freq: [3, 8]}).finished;
        el.classList.remove('is-charging');
        await flip(el, true, {duration: 1100});
        await fx.wait(450);
        if (burned) { await merge(el); continue; }
        stamp(el, 'Ваша!', 'win');
        fx.aura(el, '#ffd66e', {strength: .9, duration: 3000});
        fx.burst(x, y, {box: el.getBoundingClientRect(), count: 44, colors: ['#ffd66e', '#fff4c9', '#3ce0a0', '#ffffff'], speed: [200, 600]});
        fx.anim(el, [{scale: '1'}, {scale: '1.08', offset: .4}, {scale: '1'}], {duration: 1200, easing: EASE_IN_OUT, fill: 'none'});
        await fx.wait(500);
      }
      fx.sound.win();
      fx.buzz([25, 40, 25]);
      if (list.some(c => !c.burned)) fx.confetti(90);
    } else if (status === 'lost') {
      fx.sound.lose();
      for (const {el} of list) {
        fx.shake(el, 5, 480);
        await fx.wait(320);
        el.classList.add('is-lost-card');
        stamp(el, 'Ушла', 'lost');
        fx.anim(el, [{transform: 'none', opacity: 1}, {transform: 'translate(10px, 6px) rotate(4deg) scale(.95)', opacity: .6}], {duration: 1400, easing: 'cubic-bezier(.45,0,.55,1)'});
        await fx.wait(420);
      }
    } else {
      list.forEach(({el}) => stamp(el, 'Вернулась', 'back'));
      fx.sound.reveal('common');
    }
    await fx.wait(800);
  };

  Object.assign(P, {pick, stake, duel, result, fan, mini, deckInfo, foeInfo, viewCards, chooseLuck, deckChances, cardsWord, cardsAcc});
})();
