(() => {
  const root = document.querySelector('[data-profile-page]');
  if (!root) return;
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const base = window.APP_BASE || '';
  const editor = document.querySelector('[data-profile-editor]');
  root.querySelectorAll('[data-profile-edit]').forEach(button => button.addEventListener('click', () => {
    if (!editor) return;
    editor.hidden = !editor.hidden;
    if (!editor.hidden) {
      editor.scrollIntoView({behavior:'smooth', block:'center'});
      editor.querySelector('textarea')?.focus({preventScroll:true});
    }
  }));

  root.querySelector('[data-profile-block]')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    const blocked = button.dataset.blocked === '1';
    try {
      const response = await fetch(base + '/api/player_action.php', {
        method:'POST', headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},
        body:JSON.stringify({action: blocked ? 'unblock' : 'block', target_user_id:Number(root.dataset.profileId)})
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось выполнить действие.');
      location.reload();
    } catch (error) { window.PokerUI.toast(error.message, 'error'); }
  });
})();
