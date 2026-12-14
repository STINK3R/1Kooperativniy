<?php
declare(strict_types=1);

/**
 * The way into the game from anywhere (a link in RefSale's catalog, a
 * bookmark, an expired session): signs an approved member in with their
 * RefSale account without a click; anyone else is told to apply first.
 *
 * The page reads RefSale's token from the browser (refsale.ru and the game
 * share one origin), asks the cooperative for a game token
 * (/kokonkoop/api/poker/token) and posts it to sso.php — the same path the
 * cooperative's «Покер на костях» banner takes. No RefSale account in this
 * browser: RefSale's sign-in opens and brings the player back here.
 */
require_once __DIR__ . '/includes/bootstrap.php';

if (current_user()) {
    redirect('/lobby.php');
}

$base = rtrim((string)(app_config()['app']['base_url'] ?? '/poker'), '/');
// The cooperative lives one level up from the game: /kokonkoop/poker → /kokonkoop
$coop = preg_replace('~/poker$~', '', $base) ?? '';
$tokenUrl = $coop . '/api/poker/token';
$ssoUrl = $base . '/sso.php';
$back = $base . '/';
$login = '/?auth=login&next=' . rawurlencode($back);
$coopHome = ($coop !== '' ? $coop : '') . '/';

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
?><!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Вход в игру</title>
<style>
body{font-family:system-ui,-apple-system,sans-serif;background:radial-gradient(120% 80% at 50% 0%,#11201a 0%,#070b0a 60%);color:#f3efe4;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px;text-align:center}
.box{max-width:420px}.spin{width:34px;height:34px;border:3px solid #ffffff33;border-top-color:#e2b85c;border-radius:50%;margin:0 auto 18px;animation:s 0.9s linear infinite}
@keyframes s{to{transform:rotate(360deg)}}h1{font-size:19px;margin:0 0 8px}p{color:#f7f4eaaa;font-size:14px;line-height:1.5}
a.btn{display:inline-block;margin:6px;padding:11px 18px;border-radius:12px;background:linear-gradient(180deg,#f0d088,#d6a548);color:#1a1405;font-weight:700;text-decoration:none}
a.alt{background:transparent;color:#f7f4ea;border:1px solid #ffffff2a}
</style>
</head>
<body>
<div class="box">
  <div class="spin" id="spin"></div>
  <h1 id="title">Входим в игру аккаунтом RefSale…</h1>
  <p id="text">Секунду.</p>
  <div id="actions"></div>
</div>
<form id="sso" method="POST" action="<?= e($ssoUrl) ?>" style="display:none">
  <input type="hidden" name="token" id="t">
</form>
<script>
(function () {
  var tokenUrl = <?= json_encode($tokenUrl) ?>, login = <?= json_encode($login) ?>, coop = <?= json_encode($coopHome) ?>;
  function show(title, text, links) {
    document.getElementById('spin').style.display = 'none';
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
      if (res.d.need_approval) {
        show(res.d.applied ? 'Заявка на рассмотрении' : 'Игра — для участников кооператива', res.d.error,
          res.d.applied ? [['На сайт кооператива', coop], ['На RefSale', '/']] : [['Подать заявку', coop + '?join=1'], ['На RefSale', '/']]);
        return;
      }
      show('Не получилось войти в игру', res.d.error || 'Попробуйте ещё раз чуть позже.', [['Попробовать снова', location.href], ['На сайт кооператива', coop]]);
    })
    .catch(function () { show('Нет связи с сайтом', 'Проверьте интернет и попробуйте ещё раз.', [['Попробовать снова', location.href]]); });
})();
</script>
</body>
</html>
