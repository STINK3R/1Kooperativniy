/*
 * Объёмный пак карт: фольгированный пакет с заломами, рифлёными швами и отражениями.
 * Полоска сверху рвётся и закручивается за пальцем, пак раскрывается, изнутри идёт свет.
 *
 * Два холста: задний (изнанка пака и свет) и передний (лицо и полоска). Между ними
 * лежат обычные карты на HTML, поэтому они по-настоящему выезжают ИЗ пака.
 * Картинку рисует WebGL; сценарий и время ведёт cards.js. Нет WebGL — остаётся пак на CSS.
 */
window.Pack3D = (() => {
  'use strict';
  const H = 1.45;                 // половина высоты при половине ширины 1
  const TEAR = 1.14;              // линия отрыва
  const CAM = 7.5;
  // Что видит холст, в единицах пака: по бокам и сверху место для полоски и света
  const VIEW = {x: 2.1, top: 3.1, bottom: 1.95};
  const DEG = Math.PI / 180;

  const VERT = `
attribute vec2 a;
uniform mat3 uR; uniform vec3 uPos; uniform vec4 uView; // x: полуширина, y: центр, z: полувысота, w: камера
uniform float uPart, uOpen, uTear, uCurl;
uniform mat3 uFlyR; uniform vec3 uFly;
varying vec2 v; varying vec3 vN, vT, vB, vP;
const float H = 1.45; const float TEAR = 1.14;
float sq(float x) { return x * x; }
// Подушка: внутри колода карт, поэтому середина почти плоская, а к краям фольга спадает
float puff(vec2 p) {
  float sx = max(1. - pow(abs(p.x), 5.), 0.), sy = max(1. - pow(abs(p.y) / 1.3, 9.), 0.);
  return .17 * pow(sx * sy, .62);
}
vec3 body(vec2 p, float side) {
  float z = puff(p) * side;
  float up = smoothstep(-.35, TEAR, p.y), w = 1. - sq(p.x);
  z += side * uOpen * up * up * w * (side > 0. ? .42 : .2);
  float x = p.x * (1. - .03 * smoothstep(1.4, .9, abs(p.y))) * (1. - uOpen * up * up * .05);
  return vec3(x, p.y, z);
}
// Полоска: оторванная часть (слева от uTear) закручивается вверх и к игроку
vec3 strip(vec2 p) {
  vec3 q = body(p, 1.);
  float front = uTear * 2.3 - 1.15, d = max(front - p.x, 0.);
  if (d > 0.) {
    float k = uCurl * (1. + .35 * (p.y - TEAR)), an = k * d;
    vec3 outv = normalize(vec3(0., .55, .84));
    float along = sin(an) / k, off = (1. - cos(an)) / k;
    vec3 base = body(vec2(front, p.y), 1.);
    q = base + vec3(-along, 0., 0.) + outv * off;
    q.y += .1 * an * (p.y - TEAR);
  }
  return uFlyR * (q - vec3(0., 1.29, 0.)) + vec3(0., 1.29, 0.) + uFly;
}
vec3 at(vec2 p) { return uPart < .5 ? body(p, 1.) : uPart < 1.5 ? body(p, -1.) : strip(p); }
void main() {
  v = vec2(a.x, a.y);
  float e = .01;
  vec3 q = at(v), tx = at(v + vec2(e, 0.)) - q, ty = at(v + vec2(0., e)) - q;
  vT = uR * normalize(tx); vB = uR * normalize(ty); vN = normalize(cross(vT, vB));
  vec3 w = uR * q + uPos; vP = w;
  float pw = uView.w - w.z;
  gl_Position = vec4(w.x * uView.w / uView.x, (w.y - uView.y) * uView.w / uView.z, -w.z * .25 * pw, pw);
}`;

  const FRAG = `
precision highp float;
varying vec2 v; varying vec3 vN, vT, vB, vP;
uniform sampler2D uArt; uniform vec3 uTease; uniform float uPart, uTear, uGlow, uOpen, uTime, uPx, uAlpha, uCam, uLit;
const float H = 1.45; const float TEAR = 1.14;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
// Мелкий рельеф фольги: складки у швов, заломы и рифление на швах
float relief(vec2 p) {
  float ds = 1.3 - abs(p.y), h = 0.;
  float inn = smoothstep(0., .06, ds);
  float fold = sin(p.x * 15. + noise(vec2(p.x * 3., p.y * 2.)) * 7.) * .5 + sin(p.x * 27. + 2. + noise(p * 3.) * 5.) * .3;
  h += fold * .012 * exp(-max(ds, 0.) * 5.5) * inn;
  float n1 = noise(p * 2.1 + 3.), n2 = noise(p * vec2(4.2, 3.4) + 11.);
  h += (abs(n1 - .5) * .026 + abs(n2 - .5) * .009) * inn;
  float side = 1. - abs(p.x);
  h += sin(p.y * 17. + noise(p * 4.) * 6.) * .006 * exp(-side * 9.) * inn;
  h += (1. - inn) * sin(p.y * 150.) * .0042;
  return h;
}
float window_(vec3 r, vec3 L, vec2 s, float soft) {
  vec3 lx = normalize(cross(vec3(0., 1., 0.), L)), ly = cross(L, lx); float z = dot(r, L);
  vec2 q = vec2(dot(r, lx), dot(r, ly)) / max(z, .001);
  return z > 0. ? smoothstep(s.x + soft, s.x - soft, abs(q.x)) * smoothstep(s.y + soft, s.y - soft, abs(q.y)) : 0.;
}
// Студия: большое окно слева сверху, узкая лампа справа, тёплый пол
vec3 studio(vec3 r) {
  vec3 c = mix(vec3(.03, .035, .035), vec3(.2, .23, .24), smoothstep(-.7, .9, r.y));
  c += vec3(1.5, 1.42, 1.25) * window_(r, normalize(vec3(-.55, .62, .56)), vec2(.42, .3), .16);
  c += vec3(.75, .9, 1.) * window_(r, normalize(vec3(.86, .1, .5)), vec2(.1, .9), .1) * .9;
  c += vec3(.35, .24, .1) * smoothstep(-.2, -.9, r.y) * .6;
  return c;
}
float tri(float x) { return abs(fract(x) - .5) * 2.; }
void main() {
  float alpha = 1., x = v.x, y = v.y;
  // Зубчатый край сверху и снизу
  float edge = H - .045 * tri(x * 11.) - abs(y);
  alpha *= smoothstep(-uPx, uPx, edge);
  // Рваная линия отрыва
  float jag = TEAR + (noise(vec2(x * 9., 3.)) - .5) * .05 + (noise(vec2(x * 38., 7.)) - .5) * .022;
  float dj = y - jag;
  // Там, где полоска ещё держится, корпус заходит под неё — без просвета по шву
  float hold = smoothstep(uTear * 2.3 - 1.16, uTear * 2.3 - 1.1, x) * .03;
  alpha *= uPart < .5 ? smoothstep(uPx, -uPx, dj - hold) : uPart < 1.5 ? smoothstep(uPx, -uPx, dj) : smoothstep(-uPx, uPx, dj);
  if (alpha < .01) discard;

  float e = .006, h0 = relief(v);
  vec2 g = vec2(relief(v + vec2(e, 0.)) - h0, relief(v + vec2(0., e)) - h0) / e;
  bool inner = uPart > .5 && uPart < 1.5;
  vec3 V = normalize(vec3(0., 0., uCam) - vP), Ng = normalize(vN);
  bool back = dot(Ng, V) < 0.;
  vec3 N = normalize(Ng - vT * g.x - vB * g.y); if (back) N = -N;
  vec3 R = reflect(-V, N); float nv = max(dot(N, V), 0.), fres = pow(1. - nv, 4.);
  vec3 env = studio(R), col;
  float key = max(dot(N, normalize(vec3(-.42, .6, .68))), 0.);
  float torn = uTear * 2.3 - 1.15;

  if (inner || back) {
    // Изнанка: матовое серебро, подсвеченное светом из глубины пака
    col = vec3(.5, .52, .54) * (env * .6 + .06 + key * .22);
    if (inner) {
      float deep = clamp((TEAR - y) / .9, 0., 1.);
      col = mix(col, col * .16, deep * .9);
      col += uTease * uGlow * (1.1 + 1.5 * deep) * (1. - .5 * abs(x));
    } else col += uTease * uGlow * .25;
  } else {
    vec3 art = texture2D(uArt, vec2(x * .5 + .5, .5 - y / (2. * H))).rgb; art = pow(art, vec3(2.2));
    float gold = smoothstep(.06, .32, art.r - art.b) * smoothstep(.02, .2, art.r);
    // Голографическая фольга: радуга живёт в отражении и бежит при наклоне
    float ph = dot(R, vec3(1.7, 1.1, .4)) * 1.1 + (x * .5 + y * .32) * .7 + noise(v * 1.2) * .25;
    vec3 rain = .5 + .5 * cos(6.2831 * (ph + vec3(0., .33, .67)));
    vec2 dv = vec2(x + y * .577, x - y * .577) * 9.;
    float cells = hash(floor(dv)), glint = pow(max(0., 1. - abs(cells * 2. - 1. - sin(dot(R, vec3(3., 2.4, 0.)) * 2. + cells * 3.))), 6.);
    vec3 foil = art * (env * 1.5 + key * .8 + .22) + env * env * .1 + env * (.025 + fres * .6);
    vec3 tint = mix(vec3(.25, .9, .6), rain, .62);
    foil += tint * .17 * smoothstep(.12, 1.1, dot(env, vec3(.33))) + rain * glint * .07 * (1. - gold);
    vec3 metal = mix(art, vec3(1., .74, .32), .3) * (env * 1.7 + .2 + key * .75) + env * env * .16;
    col = mix(foil, metal, gold);
    // Свет пробивается сквозь фольгу у разрыва
    float lit = smoothstep(torn + .05, torn - .35, x);
    col += uTease * uGlow * exp(-max(TEAR - y, 0.) * 2.6) * .5 * uOpen;
    // Белые волокна рваного края и свечение линии
    float dl = abs(dj), on = uPart > 1.5 ? smoothstep(torn + .02, torn - .02, x) : smoothstep(torn + .02, torn - .02, x);
    col = mix(col, vec3(.85, .84, .8), smoothstep(.022, .008, dl) * on * .85);
    if (uPart < .5) col += uTease * exp(-dl * 16.) * on * (.25 + uGlow) * .8;
    // Пока не порвано: линия отрыва пунктиром, бегущая искра подсказывает направление
    float dash = smoothstep(.2, .3, tri(x * 8.)) * smoothstep(.016, .007, abs(y - TEAR)) * smoothstep(torn - .02, torn + .02, x);
    col += vec3(1., .82, .45) * dash * .5;
    float run = fract(uTime * .42) * 3.4 - 1.5;
    col += vec3(1., .8, .4) * exp(-abs(y - TEAR) * 26.) * exp(-(x - run) * (x - run) * 14.) * uLit * 1.6;
  }
  float ao = inner ? 1. : mix(.55, 1., smoothstep(0., .16, 1. - abs(x))) * mix(.7, 1., smoothstep(0., .05, abs(abs(y) - 1.3)));
  col *= ao;
  col = col / (1. + max(col - .7, 0.) * .55);
  gl_FragColor = vec4(pow(clamp(col, 0., 1.), vec3(1. / 2.2)), 1.) * alpha * uAlpha;
}`;

  // Свет из горловины: мягкий объёмный веер, а не полосы
  const LVERT = 'attribute vec2 a;uniform vec4 uView;varying vec2 v;void main(){v=vec2(a.x*uView.x,a.y*uView.z+uView.y);gl_Position=vec4(a,0.,1.);}';
  const LFRAG = `
precision highp float;
varying vec2 v; uniform vec2 uMouth; uniform vec3 uTease; uniform float uGlow, uTime, uWide;
float hash(float n) { return fract(sin(n) * 43758.5453); }
float noise(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(hash(i), hash(i + 1.), f); }
void main() {
  vec2 p = v - uMouth; float up = max(p.y, 0.);
  float half_ = .8 + up * uWide, side = p.x / half_;
  float an = p.x / (up + 1.1);
  float ray = .5 + .5 * noise(an * 11. + uTime * .35) * noise(an * 23. - uTime * .22 + 9.) * 2.4;
  float cone = exp(-side * side * 2.6) * smoothstep(-.28, .12, p.y) * exp(-up * .95) * ray;
  float core = exp(-dot(p * vec2(.95, 2.6), p * vec2(.95, 2.6)) * 1.8);
  float halo = exp(-dot(v * vec2(.8, .62), v * vec2(.8, .62)) * 1.7) * .26;
  float top = smoothstep(${VIEW.top.toFixed(2)}, ${(VIEW.top - 1).toFixed(2)}, v.y) * smoothstep(${VIEW.x.toFixed(2)}, ${(VIEW.x - .8).toFixed(2)}, abs(v.x)) * smoothstep(-${VIEW.bottom.toFixed(2)}, -${(VIEW.bottom - .8).toFixed(2)}, v.y);
  vec3 c = (uTease * (cone * 1.15 + halo) + mix(uTease, vec3(1.), .6) * core * .9) * uGlow * top;
  c = 1. - exp(-c * 1.5);
  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));
}`;

  const linear = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255].map(c => Math.pow(c / 255, 2.2)); };

  /* ── Рисунок на паке ── */
  let artCanvas = null;
  async function art() {
    if (artCanvas) return artCanvas;
    const SERIF = '"Club Display", "Playfair Display", Georgia, serif';
    try {
      await Promise.race([Promise.all([document.fonts.load('900 90px "Club Display"', 'ПАК'), document.fonts.load('900 90px "Club Display"', 'R')]), new Promise(r => setTimeout(r, 1200))]);
    } catch (_) { /* без шрифта — Georgia */ }
    const w = 1024, h = Math.round(w * H), c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    const cx = w / 2, cy = h * .455;
    const bg = x.createRadialGradient(cx, cy, 40, cx, cy, h * .62);
    bg.addColorStop(0, '#1f8a62'); bg.addColorStop(.42, '#0d5039'); bg.addColorStop(1, '#04211a');
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    const goldOf = (y0, y1) => { const g = x.createLinearGradient(0, y0, 0, y1); [['0', '#fff0bd'], ['.35', '#f0c25a'], ['.55', '#c98a26'], ['.75', '#f6d27a'], ['1', '#a86d18']].forEach(s => g.addColorStop(+s[0], s[1])); return g; };
    // Солнце ар-деко
    x.save(); x.beginPath(); x.rect(62, h * .125, w - 124, h * .775); x.clip(); x.translate(cx, cy);
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * Math.PI * 2, wide = i % 2 ? .012 : .026;
      const g = x.createRadialGradient(0, 0, 250, 0, 0, 900);
      g.addColorStop(0, i % 2 ? 'rgba(240,194,90,.55)' : 'rgba(240,194,90,.8)'); g.addColorStop(1, 'rgba(240,194,90,.1)');
      x.fillStyle = g; x.beginPath(); x.moveTo(Math.cos(a - wide * .25) * 262, Math.sin(a - wide * .25) * 262);
      x.lineTo(Math.cos(a - wide) * 1000, Math.sin(a - wide) * 1000); x.lineTo(Math.cos(a + wide) * 1000, Math.sin(a + wide) * 1000);
      x.lineTo(Math.cos(a + wide * .25) * 262, Math.sin(a + wide * .25) * 262); x.fill();
    }
    x.restore();
    // Рамка со скошенными углами
    const frame = (m, t, b, k, lw) => {
      x.beginPath(); x.moveTo(m + k, t); x.lineTo(w - m - k, t); x.lineTo(w - m, t + k); x.lineTo(w - m, b - k); x.lineTo(w - m - k, b); x.lineTo(m + k, b); x.lineTo(m, b - k); x.lineTo(m, t + k); x.closePath();
      x.lineWidth = lw; x.strokeStyle = goldOf(t, b); x.stroke();
    };
    const t = h * .128, b = h * .905;
    frame(62, t, b, 58, 9); frame(84, t + 22, b - 22, 50, 3);
    const gem = (gx, gy, r, color) => {
      x.save(); x.translate(gx, gy);
      const facets = [[-1, 0, 0, -1.25, '#ffffff66'], [0, -1.25, 1, 0, '#ffffff22'], [1, 0, 0, 1.25, '#00000055'], [0, 1.25, -1, 0, '#00000022']];
      facets.forEach(([ax, ay, bx, by, s]) => { x.beginPath(); x.moveTo(0, 0); x.lineTo(ax * r, ay * r); x.lineTo(bx * r, by * r); x.closePath(); x.fillStyle = color; x.fill(); x.fillStyle = s; x.fill(); });
      x.beginPath(); x.moveTo(-r, 0); x.lineTo(0, -1.25 * r); x.lineTo(r, 0); x.lineTo(0, 1.25 * r); x.closePath(); x.lineWidth = 4; x.strokeStyle = '#f0c25a'; x.stroke(); x.restore();
    };
    // Веер карт за медалью
    [-2, 2, -1, 1, 0].forEach(i => {
      x.save(); x.translate(cx, cy + 250); x.rotate(i * 15 * DEG); x.translate(0, -300);
      const cw = 230, ch = 322;
      x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 30; x.shadowOffsetY = 8;
      x.beginPath(); x.roundRect(-cw / 2, -ch / 2, cw, ch, 24); const g = x.createLinearGradient(0, -ch / 2, 0, ch / 2); g.addColorStop(0, '#136349'); g.addColorStop(1, '#052a20'); x.fillStyle = g; x.fill();
      x.shadowColor = 'transparent'; x.lineWidth = 8; x.strokeStyle = goldOf(-ch / 2, ch / 2); x.stroke();
      x.beginPath(); x.roundRect(-cw / 2 + 16, -ch / 2 + 16, cw - 32, ch - 32, 14); x.lineWidth = 2.5; x.stroke();
      gem(0, -ch / 2 + 58, 17, {'-2': '#c3ccc8', '-1': '#3f97ff', 0: '#ffcf5c', 1: '#9a63ff', 2: '#c3ccc8'}[i]);
      x.restore();
    });
    // Медаль
    x.save(); x.translate(cx, cy + 40); x.shadowColor = 'rgba(0,0,0,.65)'; x.shadowBlur = 46; x.shadowOffsetY = 14;
    x.beginPath(); for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, r = i % 2 ? 168 : 178; x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.fillStyle = goldOf(-178, 178); x.fill();
    x.shadowColor = 'transparent';
    x.beginPath(); x.arc(0, 0, 146, 0, 7); const m = x.createRadialGradient(-30, -50, 10, 0, 0, 150); m.addColorStop(0, '#126149'); m.addColorStop(1, '#03231b'); x.fillStyle = m; x.fill(); x.lineWidth = 5; x.strokeStyle = '#ffe6a3'; x.stroke();
    x.beginPath(); x.arc(0, 0, 130, 0, 7); x.lineWidth = 2; x.strokeStyle = '#d9a441'; x.stroke();
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.font = `900 210px ${SERIF}`; x.fillStyle = goldOf(-80, 80); x.fillText('R', 0, 73);
    x.restore();
    // Надписи
    const label = (text, y, size, spacing, font = SERIF) => {
      x.font = `900 ${size}px ${font}`; if ('letterSpacing' in x) x.letterSpacing = `${spacing}px`;
      while (x.measureText(text).width > w - 230 && size > 30) { size -= 4; x.font = `900 ${size}px ${font}`; }
      x.textAlign = 'center'; x.textBaseline = 'alphabetic';
      x.lineJoin = 'round'; x.lineWidth = size * .14; x.strokeStyle = '#03201799'; x.strokeText(text, cx + spacing / 2, y);
      x.fillStyle = goldOf(y - size * .75, y); x.fillText(text, cx + spacing / 2, y);
    };
    label('РЕФСЕЙЛ', h * .2, 62, 16, 'Inter, "Segoe UI", system-ui, sans-serif');
    label('ПАК НЕДЕЛИ', h * .775, 118, 5);
    label('КАРТЫ ГЕРОЕВ', h * .822, 46, 9, 'Inter, "Segoe UI", system-ui, sans-serif');
    ['#c3ccc8', '#3f97ff', '#9a63ff', '#ffcf5c'].forEach((color, i) => gem(cx + (i - 1.5) * 62, h * .861, 17, color));
    // Швы: рифлёное золото
    [[0, h * .053], [h * .947, h]].forEach(([y0, y1]) => { x.fillStyle = goldOf(y0, y1); x.fillRect(0, y0, w, y1 - y0); });
    // Стороны — степени двойки: WebGL 1 строит мипы только для таких, без них мелкий текст рябит
    const pot = document.createElement('canvas'); pot.width = 1024; pot.height = 2048;
    const px = pot.getContext('2d'); px.imageSmoothingQuality = 'high'; px.drawImage(c, 0, 0, 1024, 2048);
    artCanvas = pot;
    return pot;
  }

  const mul = (A, B) => { const o = []; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o.push(A[r] * B[c * 3] + A[3 + r] * B[c * 3 + 1] + A[6 + r] * B[c * 3 + 2]); return o; };
  const rotation = (rx, ry, rz) => {
    const [a, b, c] = [rx * DEG, ry * DEG, rz * DEG], [sa, ca, sb, cb, sc, cc] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
    return mul(mul([cc, sc, 0, -sc, cc, 0, 0, 0, 1], [1, 0, 0, 0, ca, sa, 0, -sa, ca]), [cb, 0, -sb, 0, 1, 0, sb, 0, cb]);
  };

  /**
   * host — элемент размером с пак; холсты выходят за его края.
   * Возвращает null, если WebGL недоступен. state меняет cards.js, draw() рисует кадр.
   */
  async function create(host, {dprMax = 2} = {}) {
    const front = document.createElement('canvas'), rear = document.createElement('canvas');
    let gl = null;
    try { gl = front.getContext('webgl', {alpha: true, premultipliedAlpha: true, antialias: true, depth: true, powerPreference: 'high-performance'}); } catch (_) { /* нет WebGL */ }
    if (!gl) return null;
    const fp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!fp || fp.precision < 23) return null;
    const program = (vs, fs, names) => {
      const p = gl.createProgram();
      const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
      gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { if (!gl.isContextLost()) console.warn('pack3d:', shaders.map(s => gl.getShaderInfoLog(s)).join(' ') || gl.getProgramInfoLog(p)); return null; }
      const u = {}; names.forEach(n => { u[n] = gl.getUniformLocation(p, n); });
      return {p, u};
    };
    const main = program(VERT, FRAG, ['uR', 'uPos', 'uView', 'uPart', 'uOpen', 'uTear', 'uCurl', 'uFlyR', 'uFly', 'uArt', 'uTease', 'uGlow', 'uTime', 'uPx', 'uAlpha', 'uCam', 'uLit']);
    const light = main && program(LVERT, LFRAG, ['uView', 'uMouth', 'uTease', 'uGlow', 'uTime', 'uWide']);
    if (!light) return null;
    const picture = await art();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(([k, val]) => gl.texParameteri(gl.TEXTURE_2D, k, val));
    // Сетки: корпус и полоска (у полоски больше делений вдоль — она сгибается)
    const mesh = (nx, ny, y0, y1) => {
      const d = [], pt = (i, j) => d.push(i / nx * 2 - 1, y0 + (y1 - y0) * j / ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { pt(i, j); pt(i + 1, j); pt(i, j + 1); pt(i, j + 1); pt(i + 1, j); pt(i + 1, j + 1); }
      const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
      return {buffer, n: d.length / 2};
    };
    const bodyMesh = mesh(40, 56, -H, TEAR + .06), stripMesh = mesh(80, 8, TEAR - .06, H), quad = mesh(1, 1, -1, 1);
    gl.enableVertexAttribArray(0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    gl.depthFunc(gl.LEQUAL);

    front.className = 'pk-gl pk-gl-front'; rear.className = 'pk-gl pk-gl-rear';
    [front, rear].forEach(c => c.setAttribute('aria-hidden', 'true'));
    const rearCtx = rear.getContext('2d');
    const view = [VIEW.x, (VIEW.top - VIEW.bottom) / 2, (VIEW.top + VIEW.bottom) / 2, CAM];
    let unit = 0;
    const fit = () => {
      const w = host.offsetWidth; if (!w) return false;
      unit = w / 2;
      const cssW = VIEW.x * w, cssH = (VIEW.top + VIEW.bottom) * unit;
      const dpr = Math.min(dprMax, window.devicePixelRatio || 1);
      const pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
      if (front.width !== pw || front.height !== ph) {
        [front, rear].forEach(c => {
          c.width = pw; c.height = ph;
          c.style.cssText = `width:${cssW}px;height:${cssH}px;left:${(w - cssW) / 2}px;top:${(H - VIEW.top) * unit + (host.offsetHeight / 2 - H * unit)}px`;
        });
      }
      return true;
    };
    const state = {
      rx: 0, ry: 0, rz: 0, x: 0, y: 0, z: 0,            // поза (градусы и единицы пака)
      tear: 0, curl: 1.35, open: 0, glow: 0, lit: 1,      // разрыв, завиток, раскрытие, свет, подсказка
      fly: null, stripAlpha: 1, alpha: 1, wide: .35, tease: [1, .68, .16],
    };
    const from = performance.now();
    let lost = false;
    front.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; api.lost = true; });

    const part = (U, id, m, alpha) => {
      gl.uniform1f(U.uPart, id); gl.uniform1f(U.uAlpha, alpha);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.buffer); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, m.n);
    };
    const project = (px, py, pz) => {
      const r = rotation(state.rx, state.ry, state.rz);
      const w = [0, 1, 2].map(i => r[i] * px + r[3 + i] * py + r[6 + i] * pz + [state.x, state.y, state.z][i]);
      const k = CAM / (CAM - w[2]);
      return [w[0] * k, w[1] * k];
    };
    const draw = () => {
      if (lost || !fit()) return;
      const time = (performance.now() - from) / 1000, s = state;
      gl.viewport(0, 0, front.width, front.height);
      const setup = () => {
        const U = main.u; gl.useProgram(main.p);
        gl.uniformMatrix3fv(U.uR, false, rotation(s.rx, s.ry, s.rz)); gl.uniform3f(U.uPos, s.x, s.y, s.z); gl.uniform4fv(U.uView, view);
        gl.uniform1f(U.uOpen, s.open); gl.uniform1f(U.uTear, s.tear); gl.uniform1f(U.uCurl, Math.max(.05, s.curl));
        const f = s.fly || [0, 0, 0, 0, 0, 0];
        gl.uniformMatrix3fv(U.uFlyR, false, rotation(f[3], f[4], f[5])); gl.uniform3f(U.uFly, f[0], f[1], f[2]);
        gl.uniform3fv(U.uTease, s.tease); gl.uniform1f(U.uGlow, s.glow); gl.uniform1f(U.uTime, time); gl.uniform1f(U.uPx, VIEW.x * 2 / front.width);
        gl.uniform1f(U.uCam, CAM); gl.uniform1f(U.uLit, s.lit);
        return U;
      };
      // Задний слой нужен, только когда пак раскрыт или светится
      const deep = s.open > .001 || s.glow > .001;
      if (deep || rear.dataset.on) {
        gl.disable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (deep) {
          const U = setup(); part(U, 1, bodyMesh, s.alpha);
          gl.useProgram(light.p);
          const [mx, my] = project(0, TEAR - .05, 0);
          gl.uniform4fv(light.u.uView, view); gl.uniform2f(light.u.uMouth, mx, my); gl.uniform3fv(light.u.uTease, s.tease);
          gl.uniform1f(light.u.uGlow, s.glow); gl.uniform1f(light.u.uTime, time); gl.uniform1f(light.u.uWide, s.wide);
          gl.bindBuffer(gl.ARRAY_BUFFER, quad.buffer); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, quad.n);
        }
        rearCtx.globalCompositeOperation = 'copy'; rearCtx.drawImage(front, 0, 0);
        rear.dataset.on = deep ? '1' : '';
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
      const U = setup();
      if (s.alpha > .003) part(U, 0, bodyMesh, s.alpha);
      if (s.stripAlpha > .003) part(U, 2, stripMesh, s.stripAlpha * s.alpha);
    };
    const api = {
      state, draw, front, rear, lost: false,
      /** Точка пака (единицы) → координаты окна. */
      toClient(px, py, pz = 0) {
        const r = host.getBoundingClientRect(), u = r.width / 2, [ax, ay] = project(px, py, pz);
        return [r.left + r.width / 2 + ax * u, r.top + r.height / 2 - ay * u];
      },
      linear,
      /** Слабый телефон: рисуем мельче, зато без рывков. */
      quality(dpr) { dprMax = dpr; },
      destroy() { front.remove(); rear.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    };
    if (fit()) {
      // Бывает, что WebGL «есть», но ничего не рисует: проверяем середину пака, иначе остаётся пак на CSS
      draw();
      const px = new Uint8Array(4);
      gl.readPixels(front.width >> 1, Math.round((1 - view[1] / view[2]) * front.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (lost || gl.isContextLost() || px[3] < 200) { api.destroy(); return null; }
    }
    return api;
  }

  /** Неподвижная картинка пака — для карточки «Пак готов». */
  async function still(host) {
    const box = await create(host, {dprMax: 2});
    if (!box) return false;
    Object.assign(box.state, {rx: 4, ry: -16, rz: 5, lit: 0});
    box.draw();
    const img = document.createElement('canvas');
    img.width = box.front.width; img.height = box.front.height; img.className = 'pk-gl'; img.style.cssText = box.front.style.cssText;
    img.setAttribute('aria-hidden', 'true');
    img.getContext('2d').drawImage(box.front, 0, 0);
    box.destroy();
    host.append(img);
    host.classList.add('has-3d');
    return true;
  }
  return {create, still, art, H, TEAR};
})();
