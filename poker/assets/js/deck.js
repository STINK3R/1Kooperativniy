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
    try { data = await request('/api/hero_cards.php'); }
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
      try { last = JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); } catch (_) { /* хранилище закрыто */ }
      const byId = new Map(all.map(card => [Number(card.id), card]));
      const remembered = (Array.isArray(last) ? last : []).filter(d => d && byId.has(Number(d.id))).slice(0, rules.max)
        .map(d => ({card: byId.get(Number(d.id)), combo: byId.get(Number(d.id)).rarity === 'legendary' ? (comboName[d.combo] ? d.combo : null) : byId.get(Number(d.id)).combo})).filter(d => d.combo);

      const sheet = openSheet('is-builder', `
        <header class="dkb-head"><div><h2>Боевая колода</h2><p>${esc(options.text || `Возьмите до ${rules.max} ${plural(rules.max, 'карты', 'карт', 'карт')}. Одна комбинация — сила, разные — выбор.`)}</p></div>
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
      const group = (key, title, note, cards, tag) => `<section class="dkb-group" data-group="${esc(key)}" data-stage-of="${tag}"><h3><b>${esc(title)}</b><small>${esc(note)}</small></h3><div class="dkb-cards">${cards.map(card => `<div class="dkb-item" data-id="${Number(card.id)}">${html(card, {button: true, comboName: card.rarity === 'legendary' ? 'Любая на выбор' : card.combo_name})}<span class="dkb-gain"></span></div>`).join('')}</div></section>`;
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
          : '<span class="dkb-empty">Шанс удачи появится здесь, когда вы добавите карту</span>';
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
        $('.dkb-risk').innerHTML = !deck.length ? 'Можно начать и с одной карты' : deck.length === 1 ? 'Проиграете — эта карта уйдёт сопернику' : `Проиграете — <b>${give} из ${deck.length}</b> уйдут сопернику`;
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
          try { localStorage.setItem(LAST_KEY, JSON.stringify(chosen)); } catch (_) { /* не запомним, и ладно */ }
          const chances = deckChances(deck, data);
          sheet.close({deck: chosen, loss: rules.loss, cards: deck.map(d => ({...d.card, combo: d.combo, combo_name: comboName[d.combo], luck: chances[d.combo].luck}))});
        }
      });
      paint();
      $('.dkb-sheet').focus({preventScroll: true});
    });
  };

  /* ───────────── Колода во время партии ───────────── */

  /** Своя колода: что даёт каждая карта и на что удача сработает сейчас. */
  const deckInfo = hero => {
    const mine = hero?.mine;
    if (!mine?.cards?.length) return;
    const targets = new Map((mine.targets || []).map(t => [t.combo, t]));
    const left = [];
    if (mine.luck_school_left > 0) left.push('в школе');
    if (mine.luck_main_left > 0) left.push('в комбинациях');
    const sheet = openSheet('is-info', `
      <header class="dkb-head"><div><h2>Ваша колода</h2><p>${left.length ? `Удача ещё ждёт: ${left.join(' и ')}.` : 'Удача в этой партии уже использована.'}</p></div><button type="button" class="dkb-x" data-x aria-label="Закрыть">×</button></header>
      <div class="dkb-body"><div class="dkb-rows">${mine.cards.map(card => `<div class="dkb-row${targets.has(card.combo) && mine.luck_available ? ' is-now' : ''}">${mini(card)}<div><b>${esc(card.name)}</b><span>Усиливает «${esc(card.combo_name)}»</span>
        <small>${targets.has(card.combo) ? (mine.luck_available ? 'Можно применить сейчас' : 'Удача этого этапа потрачена') : SCHOOL.includes(card.combo) ? 'Работает в школе, пока строка открыта' : 'Работает во второй части, пока строка открыта'}</small></div><strong>${Number(card.luck)}%</strong></div>`).join('')}</div>
        <p class="dkb-explain">${icon('sparkles')}<span>Кнопка «Удача» бросает кости дважды и оставляет лучший бросок. Процент — шанс, что это сработает. По одному разу в школе и в комбинациях.</span></p>
        <p class="dkb-explain">${icon('warning')}<span>Проиграете — ${mine.cards.length === 1 ? 'эта карта уйдёт' : `${Math.min(hero.loss || 2, mine.cards.length)} ${cardsWord(Math.min(hero.loss || 2, mine.cards.length))} из ${mine.cards.length} уйдут`} сопернику. Выиграете — заберёте ${Math.min(hero.loss || 2, Number(hero.others?.[0]?.count || hero.loss || 2))} из его колоды.</span></p></div>`, 'Ваша колода');
    sheet.root.querySelector('.dkb-x').focus({preventScroll: true});
  };

  const foeInfo = (count, name, loss) => {
    const sheet = openSheet('is-note', `<div class="dkb-note"><div class="dkb-note-fan">${fan([], {back: true, count})}</div><h2>Колода-загадка</h2>
      <p>У игрока ${esc(name)} в бою ${count} ${cardsWord(count)}. Какие комбинации они усиливают, вы узнаете после партии.</p>
      <p>Победите — заберёте ${Math.min(loss || 2, count)} ${cardsAcc(Math.min(loss || 2, count))} отсюда.</p>
      <div class="dkb-note-actions"><button type="button" class="dkb-btn is-main" data-x>Понятно</button></div></div>`, 'Колода соперника');
    sheet.root.querySelector('.dkb-btn').focus({preventScroll: true});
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
    pop.innerHTML = `<b>На что удача?</b>${targets.map(t => `<button type="button" data-combo="${esc(t.combo)}"><span>${esc(t.name)}</span><i>${Number(t.luck)}%</i></button>`).join('')}`;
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

  /** Кнопка появляется, сцена ждёт нажатия. */
  const waitButton = async (root, button) => {
    button.hidden = false;
    fx.anim(button, [{opacity: 0, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}], {duration: 500, easing: EASE_OUT, fill: 'none'});
    button.focus({preventScroll: true});
    await new Promise(done => {
      button.addEventListener('click', done, {once: true});
      root.addEventListener('keydown', event => { if (event.key === 'Escape') done(); });
    });
    await fx.anim(root, [{opacity: 1}, {opacity: 0}], {duration: 450, easing: EASE_OUT}).finished;
    root.remove();
  };

  /** Поставить веер в положение: k = 0 — стопка, 1 — раскрыт. */
  const spread = (fanEl, from, to, options) => [...fanEl.children].map((el, i, list) => {
    const d = i - (list.length - 1) / 2;
    const at = k => `translateX(calc(var(--step) * ${(d * (k - 1)).toFixed(3)})) translateY(${(d * d * 1.6 * k).toFixed(2)}px) rotate(${(d * 6 * k).toFixed(2)}deg)`;
    return options.spring ? fx.springTo(el, [{transform: at(from)}, {transform: at(to)}], {...options.spring, delay: i * (options.stagger || 0)})
      : fx.anim(el, [{transform: at(from)}, {transform: at(to)}], {duration: 1, ...options});
  });

  /** Колода ложится на кон: стопка поднимается, набирает силу, бьёт о стол и раскрывается веером. */
  const stake = (cards, info = {}) => {
    const list = (Array.isArray(cards) ? cards : [cards]).filter(Boolean);
    if (!list.length) return Promise.resolve();
    const top = strongest(list);
    const loss = Math.min(info.loss || 2, list.length);
    fx.setSpeed(1);
    const root = document.createElement('div');
    root.className = 'fx-stage fx-stake';
    root.innerHTML = `<div class="fx-stake-plate" aria-hidden="true"></div><div class="fx-stake-card">${fan(list, {labels: true})}</div>
      <div class="fx-stake-text" role="status"><b>${list.length > 1 ? 'Колода на кону' : 'Карта на кону'}</b><span>${list.length > 1 ? `Выиграете — все карты останутся с вами и придут карты соперника. Проиграете — ${loss} ${cardsWord(loss)} уйдут ему.` : 'Выиграете — заберёте карты соперника. Проиграете — эта уйдёт ему.'}</span></div><button type="button" class="fx-skip fx-continue" hidden>Продолжить</button>`;
    document.body.appendChild(root);
    const deckEl = root.querySelector('.fx-stake-card');
    const fanEl = root.querySelector('.dk-fan');
    return (async () => {
      const lift = 'translateY(-30px) scale(1.08) rotate(2deg)';
      spread(fanEl, 0, 0, {});
      fx.anim(root, [{opacity: 0}, {opacity: 1}], {duration: 500, easing: EASE_OUT});
      fx.sound.whoosh();
      await fx.springTo(deckEl, [{transform: 'translateY(48vh) scale(.8) rotate(-10deg)', opacity: 0}, {transform: lift, opacity: 1}], {duration: 1.4, bounce: .1}).finished;
      fx.implode(...fx.center(deckEl), {count: 30, colors: SPARK[top.rarity], radius: 200, life: [.8, 1.3]});
      fx.sound.charge(1);
      await fx.wobble(deckEl, {duration: 1300, amp: [.2, 2], freq: [2, 7], base: lift}).finished;
      await fx.anim(deckEl, [{transform: lift}, {transform: 'translateY(0) scale(.97, 1.02)', offset: .8}, {transform: 'none'}], {duration: 260, easing: 'cubic-bezier(.55,0,.85,.35)'}).finished;
      const r = deckEl.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.bottom - 6;
      fx.sound.thud();
      fx.buzz(35);
      fx.aura(deckEl, GLOW[top.rarity], {strength: .8});
      fx.burst(x, y, {count: 20, kind: 'coin', speed: [220, 480], angle: -Math.PI / 2, cone: 2.3, gravity: 820, drag: .985, size: [6, 9], life: [1.3, 1.9]});
      fx.burst(x, y, {count: 26, colors: ['#ffd66e', '#fff4c9'], angle: -Math.PI / 2, cone: 2.6, speed: [150, 420], drag: .94, gravity: 200, life: [.9, 1.5]});
      fx.shake(root, 6, 440);
      root.querySelector('.fx-stake-plate').classList.add('is-hit');
      // Веер раскрывается от удара — видно каждую карту
      spread(fanEl, 0, 1, {spring: {duration: 1.1, bounce: .18}, stagger: 45});
      if (list.length > 1) fx.sound.flip();
      await fx.wait(700);
      root.querySelector('.fx-stake-text').classList.add('is-shown');
      await fx.wait(800);
      await waitButton(root, root.querySelector('.fx-continue'));
      fx.setSpeed(1);
    })();
  };

  /** Начало боя: свой веер слева, рубашки соперника справа, между ними VS. */
  const duel = ({mine, mineLabel, otherCount, otherLabel, loss}) => {
    const cards = Array.isArray(mine) ? mine : [mine];
    const take = Math.min(loss || 2, otherCount || 1);
    const root = document.createElement('div');
    root.className = 'fx-stage fx-duel';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Бой на карты');
    root.innerHTML = `<div class="fx-duel-row">
        <figure class="fx-duel-side is-mine">${fan(cards, {labels: true})}<figcaption>${esc(mineLabel)}</figcaption></figure>
        <b class="fx-vs" aria-hidden="true">VS</b>
        <figure class="fx-duel-side is-other">${fan([], {back: true, count: otherCount || 1})}<figcaption>${esc(otherLabel)}</figcaption></figure>
      </div><p class="fx-duel-text">Победитель заберёт ${take} ${cardsAcc(take)} из колоды соперника</p><button type="button" class="fx-skip" hidden>Играть</button>`;
    document.body.appendChild(root);
    const [left, right] = root.querySelectorAll('.fx-duel-side');
    const fans = root.querySelectorAll('.dk-fan');
    const vs = root.querySelector('.fx-vs');
    vs.style.opacity = '0';
    return (async () => {
      fans.forEach(f => spread(f, 0, 0, {}));
      fx.anim(root, [{opacity: 0}, {opacity: 1}], {duration: 700, easing: EASE_OUT});
      fx.sound.whoosh();
      fx.springTo(left, [{transform: 'translateX(-60vw) rotate(-14deg)', opacity: 0}, {transform: 'translateX(12px) rotate(-4deg)', opacity: 1}], {duration: 1.7, bounce: .08});
      await fx.wait(380);
      fx.sound.whoosh();
      await fx.springTo(right, [{transform: 'translateX(60vw) rotate(14deg)', opacity: 0}, {transform: 'translateX(-12px) rotate(4deg)', opacity: 1}], {duration: 1.7, bounce: .08}).finished;
      const [x, y] = fx.center(vs);
      fx.sound.charge(1.4);
      fx.implode(x, y, {count: 40, colors: ['#ffd66e', '#ff9a3d', '#ffffff'], radius: 220, life: [1, 1.5]});
      fx.wobble(left, {duration: 1400, amp: [.2, 2.2], freq: [2, 9], base: 'translateX(12px) rotate(-4deg)'});
      await fx.wobble(right, {duration: 1400, amp: [.2, 2.2], freq: [2, 9], base: 'translateX(-12px) rotate(4deg)'}).finished;
      fx.sound.clash();
      fx.buzz(40);
      fx.ring(x, y, '#ff9a3d', 420, {duration: 1300, host: root, z: -1});
      const stopRays = fx.rays(x, y, '#ffb35c', Math.min(700, window.innerWidth * 1.2), root, -1);
      fx.burst(x, y, {count: 70, colors: ['#fff4c9', '#ffd66e', '#ff8a3d', '#ffffff'], speed: [220, 680], drag: .94, gravity: 200, size: [1.6, 3.2], life: [1, 1.7]});
      fx.shake(root.querySelector('.fx-duel-row'), 10, 460);
      vs.style.opacity = '';
      fx.springTo(vs, [{transform: 'scale(2.4) rotate(-10deg)', opacity: 0}, {transform: 'scale(1) rotate(0)', opacity: 1}], {duration: .9, bounce: .3});
      fx.springTo(left, [{transform: 'translateX(12px) rotate(-4deg)'}, {transform: 'none'}], {duration: 1.1, bounce: .2});
      fx.springTo(right, [{transform: 'translateX(-12px) rotate(4deg)'}, {transform: 'none'}], {duration: 1.1, bounce: .2});
      // От столкновения обе колоды раскрываются веером
      fans.forEach(f => spread(f, 0, 1, {spring: {duration: 1.2, bounce: .16}, stagger: 50}));
      await fx.wait(1100);
      root.querySelector('.fx-duel-text').classList.add('is-shown');
      await fx.wait(1000);
      stopRays();
      await waitButton(root, root.querySelector('.fx-skip'));
    })();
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

  Object.assign(P, {pick, stake, duel, result, fan, mini, deckInfo, foeInfo, chooseLuck, deckChances, cardsWord, cardsAcc});
})();
