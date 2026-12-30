// Рисует картинки наград и загрузчика (poker/assets/fx): коробки, монету, кость.
// Запуск: cd scripts/poker-fx && npm i && node art.js [что] [папка]. Нужен Playwright.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
(async () => {
  const only = process.argv[2] || 'all'; const out = process.argv[3] || __dirname + '/out'; fs.mkdirSync(out, {recursive: true});
  const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']}); const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => m.type() === 'error' && console.log('C', m.text()));
  await p.route('http://art.local/**', r => { const f = path.join(__dirname, new URL(r.request().url()).pathname); fs.existsSync(f) ? r.fulfill({body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : 'text/javascript'}) : r.abort(); });
  await p.goto('http://art.local/art.html'); await p.waitForFunction('window.ready', null, {timeout: 30000});
  const save = (n, u) => { const d = Buffer.from(u.split(',')[1], 'base64'); fs.writeFileSync(path.join(out, n + '.webp'), d); console.log(n, Math.round(d.length / 1024) + ' КБ'); };
  const pal = {green: {box: 0x064c33, lid: 0x086041, rib: 0xffb53a, ins: 0x5a3a0c}, ruby: {box: 0x780818, lid: 0x980d24, rib: 0xffbb48, ins: 0x5a3010}, violet: {box: 0x35168c, lid: 0x4520ab, rib: 0xffc566, ins: 0x4a2c50}};
  if (/all|die/.test(only)) save('loader-die', await p.evaluate(() => loaderDie(128, 48, 8)));
  if (/all|coin/.test(only)) { save('coin-spin', await p.evaluate(() => coinSpin(104, 24, 6))); save('dice-spin', await p.evaluate(() => diceCoin(104, 24, 6))); }
  if (/all|gift/.test(only)) for (const [n, c] of Object.entries(pal)) for (const part of ['body', 'lid']) save(`gift-${n}-${part}`, await p.evaluate(([c, part]) => gift(640, c, part), [c, part]));
  await b.close();
})();
