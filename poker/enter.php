<?php
declare(strict_types=1);

/**
 * Вход в игру откуда угодно (меню RefSale, закладка, истёкшая сессия): аккаунт
 * RefSale входит сам, без нажатий. Игра — раздел RefSale (refsale.ru/poker).
 *
 * Страница берёт токен RefSale из браузера (сайт и игра на одном адресе),
 * получает по нему пропуск в игру (sso.token_url) и отправляет его в sso.php.
 * Аккаунта в браузере нет — откроется вход RefSale и вернёт игрока сюда.
 */
require_once __DIR__ . '/includes/bootstrap.php';

if (current_user()) {
    redirect('/lobby.php');
}

$base = rtrim((string)(app_config()['app']['base_url'] ?? '/poker'), '/');
$tokenUrl = (string)(app_config()['sso']['token_url'] ?? '/kokonkoop/api/poker/token');
$ssoUrl = $base . '/sso.php';
$back = $base . '/';
// Пришёл по приглашению друга — скорее всего, аккаунта ещё нет: открываем сразу регистрацию
$invited = referral_clean_code($_COOKIE[REFERRAL_COOKIE] ?? '') !== '' && empty($_COOKIE[REFERRAL_SEEN_COOKIE]);
$login = '/?auth=' . ($invited ? 'register' : 'login') . '&next=' . rawurlencode($back);

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
?><!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Вход в игру</title>
<?php loader_head(); foreach (['css/base.css', 'css/club.css', 'css/cards.css', 'js/app.js', 'js/cards.js'] as $next): /* лобби откроется сразу после входа */ ?>
<link rel="prefetch" href="<?= e(asset_url('/assets/' . $next)) ?>">
<?php endforeach; ?>
<style>
body{font-family:system-ui,-apple-system,sans-serif;background:radial-gradient(90vmax 70vmax at 50% 42%,#10231c 0%,#0a1411 46%,#070b0a 100%) fixed;color:#f3efe4;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px;box-sizing:border-box;text-align:center}
.box{max-width:420px}h1{font-size:20px;margin:0 0 8px}p{color:#f7f4eac0;font-size:15px;line-height:1.5}#actions{margin-top:18px}
a.btn{display:inline-block;margin:6px;padding:12px 20px;border-radius:12px;background:linear-gradient(180deg,#f0d088,#d6a548);color:#1a1405;font-weight:700;text-decoration:none}
a.alt{background:transparent;color:#f7f4ea;border:1px solid #ffffff2a}
</style>
</head>
<body>
<?php loader_body('enter'); ?>
<div class="box">
  <h1 id="title">Входим в игру аккаунтом RefSale…</h1>
  <p id="text">Секунду.</p>
  <div id="actions"></div>
</div>
<form id="sso" method="POST" action="<?= e($ssoUrl) ?>" style="display:none">
  <input type="hidden" name="token" id="t">
</form>
<script>
(function () {
  var tokenUrl = <?= json_encode($tokenUrl) ?>, login = <?= json_encode($login) ?>;
  function show(title, text, links) {
    window.PokerLoader.fail();
    document.getElementById('title').textContent = title;
    document.getElementById('text').textContent = text;
    var box = document.getElementById('actions');
    (links || []).forEach(function (l, i) {
      var a = document.createElement('a'); a.href = l[1]; a.textContent = l[0]; a.className = 'btn' + (i ? ' alt' : ''); box.appendChild(a);
    });
  }
  // To RefSale's sign-in, which brings the player back here. Twice within a
  // minute and still no way in: stop and say so, rather than bounce the page
  // between the two sites.
  function toLogin() {
    var now = Date.now(), seen = [];
    try { seen = JSON.parse(sessionStorage.getItem('poker_enter_login') || '[]'); } catch (e) {}
    seen = (Array.isArray(seen) ? seen : []).filter(function (t) { return now - t < 60000; });
    if (seen.length >= 2) {
      try { sessionStorage.removeItem('poker_enter_login'); } catch (e) {}
      show('Не получилось войти автоматически', 'Войдите в аккаунт RefSale ещё раз — и игра откроется.', [['Войти', login], ['На RefSale', '/']]);
      return;
    }
    seen.push(now);
    try { sessionStorage.setItem('poker_enter_login', JSON.stringify(seen)); } catch (e) {}
    location.replace(login);
  }
  var token = null;
  try { token = localStorage.getItem('coop_token'); } catch (e) {}
  if (!token) { toLogin(); return; }
  fetch(tokenUrl, { method: 'POST', headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' }, body: '{}' })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); })
    .then(function (res) {
      if (res.ok && res.d.token) {
        try { sessionStorage.removeItem('poker_enter_login'); } catch (e) {}
        document.getElementById('t').value = res.d.token;
        document.getElementById('sso').submit();
        return;
      }
      if (res.status === 401) {
        // The RefSale sign-in in this browser has run out (30 days, or the
        // password changed). Forget it, or RefSale would still take the player
        // for signed in and send them straight back here.
        try { localStorage.removeItem('coop_token'); localStorage.removeItem('refsale_user'); } catch (e) {}
        toLogin();
        return;
      }
      show('Не получилось войти в игру', res.d.error || 'Попробуйте ещё раз чуть позже.', [['Попробовать снова', location.href], ['На RefSale', '/']]);
    })
    .catch(function () { show('Нет связи с сайтом', 'Проверьте интернет и попробуйте ещё раз.', [['Попробовать снова', location.href]]); });
})();
</script>
</body>
</html>
