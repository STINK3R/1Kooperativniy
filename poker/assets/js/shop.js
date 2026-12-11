(() => {
  const buttons = document.querySelectorAll('[data-buy-package]');
  if (!buttons.length) return;
  const csrf = document.querySelector('meta[name="csrf-token"]').content;
  const base = window.APP_BASE || '';

  function submitProviderForm(action, fields) {
    const form = document.createElement('form');
    form.method = 'POST'; form.action = action; form.style.display = 'none';
    Object.entries(fields || {}).forEach(([name, value]) => {
      const input = document.createElement('input'); input.type = 'hidden'; input.name = name; input.value = value; form.appendChild(input);
    });
    document.body.appendChild(form); form.submit();
  }

  buttons.forEach(button => button.addEventListener('click', async () => {
    const packageCard = button.closest('.cl-product, .pw-currency-product-grid article, .package-card');
    packageCard?.querySelectorAll('[data-buy-package]').forEach(item => item.disabled = true);
    try {
      const response = await fetch(base + '/api/payment_create.php', {
        method:'POST',
        headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},
        body:JSON.stringify({package_id:Number(button.dataset.buyPackage), provider:button.dataset.provider})
      });
      const data = await response.json().catch(() => ({ok:false,error:'Сервер вернул неверный ответ.'}));
      if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось создать заказ.');
      if (data.redirect_url) { location.href = data.redirect_url; return; }
      if (data.form_action && data.form_fields) { submitProviderForm(data.form_action, data.form_fields); return; }
      window.PokerUI.toast((data.message || 'Заказ создан.') + ' Номер заказа: ' + data.order_no, 'success');
    } catch (error) {
      window.PokerUI.toast(error.message, 'error');
    } finally {
      packageCard?.querySelectorAll('[data-buy-package]').forEach(item => item.disabled = false);
    }
  }));
})();
