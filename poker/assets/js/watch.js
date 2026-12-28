/**
 * «Сейчас играют»: список идущих партий. Одна и та же строка — в лобби (первые
 * несколько) и на странице просмотра (все, с фильтром).
 */
(() => {
  const base = window.APP_BASE || '';
  const icon = name => `<svg class="game-icon" aria-hidden="true"><use href="${base}/assets/icons.svg#icon-${name}"></use></svg>`;
  const num = value => Number(value || 0).toLocaleString('ru-RU').replace('-', '\u2212');
  const seen = new Set();

  const kindLabel = room => {
    if (room.kind === 'tournament') return `${room.stage} · ${room.title}`;
    if (room.training) return 'Тренировка на картах';
    if (room.cards) return 'Бой на карты';
    if (room.kind === 'ai') return 'С ИИ';
    return Number(room.entry_fee) ? `Ставка ${num(room.entry_fee)}` : 'Без ставки';
  };

  function row(room, index) {
    const link = document.createElement('a');
    link.href = `${base}/game.php?room=${Number(room.id)}`;
    link.className = `wt-row is-${room.kind}${room.cards && room.kind !== 'tournament' ? ' is-cards' : ''}${seen.has(room.id) ? '' : ' is-new'}`;
    link.style.setProperty('--i', String(Math.min(index, 8)));
    seen.add(room.id);
    const top = Math.max(...room.players.map(player => Number(player.score)));
    link.innerHTML = `<div class="wt-players"></div>
      <div class="wt-meta"><span class="is-kind"></span><span>раунд ${Math.min(Number(room.round), Number(room.rounds))} из ${Number(room.rounds)}</span>${room.viewers ? `<span title="Смотрят">${icon('eye')}${Number(room.viewers)}</span>` : ''}</div>
      <span class="wt-go cl-btn">Смотреть</span>`;
    link.querySelector('.is-kind').textContent = kindLabel(room);
    const box = link.querySelector('.wt-players');
    room.players.forEach(player => {
      const line = document.createElement('div');
      line.className = `wt-player${Number(player.score) === top ? ' is-top' : ''}`;
      const name = document.createElement('span'), score = document.createElement('b');
      name.textContent = player.name;
      score.textContent = num(player.score);
      window.applyNicknameStyle?.(name, player.style || {});
      line.append(name, score);
      box.append(line);
    });
    link.setAttribute('aria-label', `Смотреть: ${room.players.map(player => `${player.name} ${player.score}`).join(', ')}`);
    return link;
  }

  /** Перерисовать список, только если он изменился: фокус и нажатия не сбиваются. */
  function paint(box, rooms) {
    const signature = JSON.stringify(rooms);
    if (box.dataset.signature === signature) return;
    box.dataset.signature = signature;
    const focused = box.contains(document.activeElement) ? document.activeElement.getAttribute('href') : '';
    box.replaceChildren(...rooms.map(row));
    if (focused) box.querySelector(`a[href="${CSS.escape ? focused.replace(/"/g, '') : focused}"]`)?.focus({preventScroll: true});
  }

  window.PokerWatch = {paint};

  const page = document.querySelector('[data-watch-page]');
  if (!page) return;
  const list = page.querySelector('[data-watch-list]');
  const empty = page.querySelector('[data-watch-empty]');
  const tabs = [...page.querySelectorAll('[data-watch-filter]')];
  let filter = 'all', rooms = null;

  const show = () => {
    if (!rooms) return;
    // Фильтр, под который сейчас ничего нет, не показываем: пустых вкладок не бывает
    const kinds = new Set(rooms.map(room => room.kind));
    if (filter !== 'all' && !kinds.has(filter)) filter = 'all';
    tabs.forEach(tab => {
      const kind = tab.dataset.watchFilter;
      tab.hidden = kind !== 'all' && !kinds.has(kind);
      tab.classList.toggle('is-active', kind === filter);
      tab.setAttribute('aria-pressed', String(kind === filter));
    });
    tabs[0].parentElement.hidden = kinds.size < 2;
    const shown = rooms.filter(room => filter === 'all' || room.kind === filter);
    empty.hidden = shown.length > 0;
    paint(list, shown);
  };
  tabs.forEach(tab => tab.addEventListener('click', () => { filter = tab.dataset.watchFilter; show(); }));

  async function load() {
    const response = await fetch(base + '/api/watch_list.php', {cache: 'no-store'});
    const data = await response.json();
    if (!data.ok) return;
    rooms = data.rooms;
    show();
  }
  window.PokerWarsScheduler(load, 6000, 60000);
})();
