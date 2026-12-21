/*
 * Собирает картинки костей для игры: poker/assets/dice/<скин>-rest.webp и -roll.webp
 * и список скинов в poker/assets/js/dice3d.js. Запуск: node scripts/build-poker-dice.js
 * (нужен Playwright). Скины берутся из poker/includes/migrations.php.
 */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const poker = path.join(__dirname, '../poker'), out = path.join(poker, 'assets/dice');

const hex = '\'#([0-9A-Fa-f]{6})\'';
const row = new RegExp(`\\['([a-z0-9-]+)',(?:'(?:[^'\\\\]|\\\\.)*',){3}${hex},${hex},${hex},${hex},'([a-z]+)',`, 'g');
const skins = [...fs.readFileSync(path.join(poker, 'includes/migrations.php'), 'utf8').matchAll(row)]
  .map(([, slug, face, pip, edge, glow, material]) => ({slug, material, face, pip, edge, glow}));

(async () => {
  if (!skins.length) throw new Error('скины не найдены');
  fs.mkdirSync(out, {recursive: true});
  const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const queue = [...skins];
  await Promise.all([0, 1, 2].map(async () => {
    const page = await browser.newPage();
    await page.addScriptTag({path: path.join(poker, 'assets/js/dice-render.js')});
    for (let skin; (skin = queue.shift());) {
      const files = await page.evaluate(s => {
        const a = DiceRender.atlas(s);
        return a && {rest: a.rest.toDataURL('image/webp', .9), roll: a.roll.toDataURL('image/webp', .82)};
      }, skin);
      if (!files) throw new Error('не нарисовалось: ' + skin.slug);
      for (const [name, url] of Object.entries(files)) fs.writeFileSync(path.join(out, `${skin.slug}-${name}.webp`), Buffer.from(url.split(',')[1], 'base64'));
      console.log(skin.slug, Object.values(files).map(u => Math.round(u.length * .75 / 1024) + ' КБ').join(' + '));
    }
  }));
  await browser.close();
  const file = path.join(poker, 'assets/js/dice3d.js');
  const list = skins.map(s => `    '${[s.material, s.face, s.pip, s.edge, s.glow].join('|').toLowerCase()}': '${s.slug}',`).join('\n');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/(\/\* скины:начало \*\/\n)[\s\S]*?( *\/\* скины:конец \*\/)/, (_, a, b) => a + list + '\n' + b));
})().catch(e => { console.error(e); process.exit(1); });
