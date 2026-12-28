/**
 * «Пригласить друга»: окно с личной ссылкой. Открывается любой кнопкой
 * [data-invite-open]; данные берёт в момент открытия.
 */
(() => {
  const base = window.APP_BASE || '';
  const icon = name => `<svg class="game-icon" aria-hidden="true"><use href="${base}/assets/icons.svg#icon-${name}"></use></svg>`;
  const toast = (text, type) => window.PokerUI?.toast(text, type);
  let opening = false;

  async function copy(text, input) {
    try { await navigator.clipboard.writeText(text); }
    catch (_) {
      // Старые браузеры и встроенные окна мессенджеров
      input.focus(); input.select(); input.setSelectionRange(0, text.length);
      if (!document.execCommand('copy')) { toast('Скопируйте ссылку вручную: она выделена.', 'info'); return; }
    }
    toast('Ссылка скопирована', 'success');
  }

  function show(data, opener) {
    const link = location.origin + data.path;
    const text = 'Сыграем в покер на костях? Заходи по моей ссылке:';
    const canShare = typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;
    const modal = document.createElement('div');
    modal.className = 'cl-modal';
    modal.innerHTML = `<section class="cl-modal-card iv-sheet" role="dialog" aria-modal="true" aria-labelledby="ivTitle">
      <button class="cl-modal-close" type="button" aria-label="Закрыть">×</button>
      <div class="iv-packs" aria-hidden="true">${'<i></i>'.repeat(Math.min(2, data.reward))}</div>
      <h2 id="ivTitle">${data.reward_label} за друга</h2>
      <p>${data.after_game ? 'Друг входит в игру по вашей ссылке и доигрывает первую партию — паки карточек ваши.' : 'Друг входит в игру по вашей ссылке, и паки карточек сразу ваши.'}</p>
      <div class="iv-link"><input readonly aria-label="Ваша ссылка"><button class="cl-btn" type="button" data-copy aria-label="Скопировать ссылку" title="Скопировать">${icon('copy')}</button></div>
      ${canShare
        ? `<button class="cl-btn is-primary is-lg iv-main" type="button" data-share>${icon('share')}Отправить другу</button>`
        : `<a class="cl-btn is-primary is-lg iv-main" target="_blank" rel="noopener noreferrer">${icon('share')}Отправить в Telegram</a>`}
      <div class="iv-stats"${data.friends ? '' : ' hidden'}><b>Пришло друзей: ${Number(data.friends)} · получено: ${data.packs_label}</b><small></small><ul></ul></div>
    </section>`;
    const input = modal.querySelector('input');
    input.value = link;
    modal.querySelector('.iv-stats small').textContent = data.month_left ? `В этом месяце осталось наград: ${data.month_left}` : 'Награды за этот месяц закончились, новые — с первого числа.';
    modal.querySelector('.iv-stats ul').replaceChildren(...data.list.map(item => {
      const row = document.createElement('li'), name = document.createElement('span'), note = document.createElement('em');
      row.className = item.paid ? 'is-paid' : '';
      name.textContent = item.name; note.textContent = item.note;
      row.append(name, note);
      return row;
    }));
    const close = () => {
      document.removeEventListener('keydown', onKey, true);
      modal.remove();
      opener?.focus?.({preventScroll: true});
    };
    const onKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      if (event.key !== 'Tab') return;
      const items = [...modal.querySelectorAll('button, input, a[href]')];
      const edge = event.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge || !modal.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? items[items.length - 1] : items[0]).focus(); }
    };
    modal.addEventListener('click', event => { if (event.target === modal) close(); });
    modal.querySelector('.cl-modal-close').addEventListener('click', close);
    modal.querySelector('[data-copy]').addEventListener('click', () => copy(link, input));
    input.addEventListener('focus', () => input.select());
    modal.querySelector('[data-share]')?.addEventListener('click', async () => {
      try { await navigator.share({title: 'Покер на костях', text, url: link}); }
      catch (error) { if (error?.name !== 'AbortError') copy(link, input); }
    });
    const telegram = modal.querySelector('a.iv-main');
    if (telegram) telegram.href = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text.replace(/:$/, ''))}`;
    document.addEventListener('keydown', onKey, true);
    document.body.append(modal);
    modal.querySelector('.iv-main').focus({preventScroll: true});
  }

  async function open(opener) {
    if (opening) return;
    opening = true;
    try {
      const response = await fetch(base + '/api/referral.php', {cache: 'no-store', headers: {Accept: 'application/json'}});
      const data = await response.json();
      if (!data.ok) throw new Error(data.error);
      if (!data.enabled) { toast('Приглашения сейчас выключены.', 'info'); return; }
      show(data, opener);
    } catch (error) { toast(error.message || 'Не удалось получить ссылку. Попробуйте ещё раз.', 'error'); }
    finally { opening = false; }
  }

  document.addEventListener('click', event => {
    const opener = event.target.closest('[data-invite-open]');
    if (opener) open(opener);
  });
  const auto = document.querySelector('[data-invite-auto]');
  if (auto) open(auto);
})();
