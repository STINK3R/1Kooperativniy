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

  /** Открытие пака: карты переворачиваются по одной. */
  const openPack = async button => {
    button.disabled = true;
    let data;
    try { data = await request('/api/hero_cards.php', {method: 'POST', body: JSON.stringify({action: 'open_pack'})}); }
    catch (error) { button.disabled = false; window.PokerUI?.toast(error.message, 'error'); return; }
    const cards = data.cards || [];
    const fresh = cards.filter(card => card.is_new).length;
    const root = document.createElement('div');
    root.className = 'cc-reveal';
    root.innerHTML = `<div class="cc-reveal-inner" role="dialog" aria-modal="true" aria-label="Содержимое пака">
      <h2>${fresh ? `Новых карт: ${fresh}` : 'Пак открыт'}</h2>
      <div class="cc-reveal-row">${cards.map(card => `<div class="cc-reveal-slot">${html(card)}<em class="${card.is_new ? 'is-new' : 'is-dup'}">${card.is_new ? 'Новая' : 'Дубль · сгорела'}</em></div>`).join('')}</div>
      ${data.collector ? '<p class="collector-title" style="font-size:14px;padding:6px 14px">Коллекция собрана! Титул, рамка и эффект ника — ваши</p>' : ''}
      <button class="cl-btn is-primary" type="button" data-reveal-close>Забрать</button>
    </div>`;
    document.body.appendChild(root);
    const slots = [...root.querySelectorAll('.cc-reveal-slot')];
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    slots.forEach((slot, i) => setTimeout(() => slot.classList.add('is-shown'), reduce ? 0 : 250 + i * 320));
    const done = () => { window.PokerUI?.flashNext?.(fresh ? `В коллекции +${fresh}` : 'Все карты пака уже были в коллекции', 'success'); location.reload(); };
    root.querySelector('[data-reveal-close]').addEventListener('click', done);
    root.querySelector('[data-reveal-close]').focus();
  };

  window.PokerCards = {html, back, pick, request};

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('[data-pack-open]')?.addEventListener('click', event => openPack(event.currentTarget));
  });
})();
