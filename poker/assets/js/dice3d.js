/*
 * Объёмные кости: честный скруглённый куб с вырезанными точками, бликами и материалом скина.
 * Один скрытый WebGL-холст рисует все кости, готовая картинка копируется в холст каждой кости,
 * поэтому кнопки, удержание, замок и доступность остаются обычным HTML.
 * Кадры считаются только во время броска. Нет WebGL — остаются кости на CSS (table.css).
 */
window.Dice3D = (() => {
  'use strict';
  const SPAN = 1.9;      // холст шире кости: в полёте углы куба выходят за её квадрат
  const FIT = .93;       // размер куба относительно кнопки
  const TILT = 13;       // камера чуть сверху: на столе видна верхняя грань и ближний бок
  const TILES = 6;
  const DEG = Math.PI / 180;
  const KINDS = {classic: 0, obsidian: 1, gold: 2, emerald: 3, ruby: 3, amethyst: 3, sapphire: 3, frost: 4, magma: 5, galaxy: 6};
  // Поворот, при котором грань с этим числом смотрит на игрока
  const SHOW = {1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [-90, 0], 4: [90, 0]};

  const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}';
  const FRAG = `
precision highp float;
varying vec2 v;
uniform mat3 uM; uniform float uSpan, uPx; uniform vec3 uFace, uPip, uEdge, uGlow; uniform int uKind;
const float RAD = .30; const float CORE = .70; const float CAM = 11.;
const vec3 L = vec3(-.42, -.62, .66);

// Луч и скруглённый куб (точное решение, без шагов)
float hitBox(vec3 ro, vec3 rd) {
  vec3 m = 1. / rd, n = m * ro, k = abs(m) * (CORE + RAD);
  vec3 t1 = -n - k, t2 = -n + k;
  float tN = max(max(t1.x, t1.y), t1.z), tF = min(min(t2.x, t2.y), t2.z);
  if (tN > tF || tF < 0.) return -1.;
  float t = tN;
  vec3 pos = ro + t * rd, s = sign(pos);
  ro *= s; rd *= s; pos *= s;
  pos -= CORE; pos = max(pos.xyz, pos.yzx);
  if (min(min(pos.x, pos.y), pos.z) < 0.) return t;
  vec3 oc = ro - CORE, dd = rd * rd, oo = oc * oc, od = oc * rd;
  float ra2 = RAD * RAD; t = 1e20;
  float b = od.x + od.y + od.z, c = oo.x + oo.y + oo.z - ra2, h = b * b - c;
  if (h > 0.) t = -b - sqrt(h);
  float a = dd.y + dd.z; b = od.y + od.z; c = oo.y + oo.z - ra2; h = b * b - a * c;
  if (h > 0.) { h = (-b - sqrt(h)) / a; if (h > 0. && h < t && abs(ro.x + rd.x * h) < CORE) t = h; }
  a = dd.z + dd.x; b = od.z + od.x; c = oo.z + oo.x - ra2; h = b * b - a * c;
  if (h > 0.) { h = (-b - sqrt(h)) / a; if (h > 0. && h < t && abs(ro.y + rd.y * h) < CORE) t = h; }
  a = dd.x + dd.y; b = od.x + od.y; c = oo.x + oo.y - ra2; h = b * b - a * c;
  if (h > 0.) { h = (-b - sqrt(h)) / a; if (h > 0. && h < t && abs(ro.z + rd.z * h) < CORE) t = h; }
  return t > 1e19 ? -1. : t;
}
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Студийный свет: тёплое окно сверху-слева, слабая подсветка справа, зелёное сукно снизу
vec3 studio(vec3 r, float rough) {
  vec3 c = mix(vec3(.018, .04, .032), vec3(.2, .21, .22), smoothstep(-.5, .9, -r.y * .75 + r.z * .3));
  vec3 lx = normalize(cross(vec3(0., 1., 0.), L)), ly = cross(L, lx);
  float z = dot(r, L), e = .05 + rough * .5;
  vec2 q = vec2(dot(r, lx), dot(r, ly) * .9) / max(z, .001);
  float win = z > 0. ? smoothstep(.3 + e, .3 - e, abs(q.x)) * smoothstep(.2 + e, .2 - e, abs(q.y)) : 0.;
  c += vec3(1.25, 1.18, 1.05) * win * (1.9 - rough * 1.2);
  c += vec3(.3, .36, .42) * smoothstep(.8, .98, dot(r, normalize(vec3(.8, -.15, .45)))) * .8;
  return c;
}
float pipAt(vec2 uv, vec2 c, inout vec2 q, float r) { vec2 d = (uv - c) / r; if (dot(d, d) < dot(q, q)) q = d; return 0.; }

vec4 shade(vec2 p) {
  vec3 ro = vec3(0., 0., CAM), rd = normalize(vec3(p, 0.) - ro);
  vec3 o = ro * uM, d = rd * uM;
  float t = hitBox(o, d);
  if (t < 0.) return vec4(0.);
  vec3 pos = o + d * t, a = abs(pos);
  vec3 n = sign(pos) * normalize(max(a - CORE, 0.) + 1e-5);
  // Какая грань: число, её оси и центры точек
  vec3 fn, fu, fv; float val;
  if (a.z >= a.x && a.z >= a.y) { fn = vec3(0,0,sign(pos.z)); fv = vec3(0,1,0); if (pos.z > 0.) { val = 1.; fu = vec3(1,0,0); } else { val = 6.; fu = vec3(-1,0,0); } }
  else if (a.x >= a.y) { fn = vec3(sign(pos.x),0,0); fv = vec3(0,1,0); if (pos.x > 0.) { val = 2.; fu = vec3(0,0,-1); } else { val = 5.; fu = vec3(0,0,1); } }
  else { fn = vec3(0,sign(pos.y),0); fu = vec3(1,0,0); if (pos.y < 0.) { val = 3.; fv = vec3(0,0,1); } else { val = 4.; fv = vec3(0,0,-1); } }
  vec2 uv = vec2(dot(pos, fu), dot(pos, fv)), q = vec2(9.);
  const float S = .47; float r = val < 1.5 ? .235 : .182;
  if (val < 1.5 || (val > 2.5 && val < 3.5) || (val > 4.5 && val < 5.5)) pipAt(uv, vec2(0.), q, r);
  if (val > 1.5) { pipAt(uv, vec2(-S), q, r); pipAt(uv, vec2(S), q, r); }
  if (val > 3.5) { pipAt(uv, vec2(S, -S), q, r); pipAt(uv, vec2(-S, S), q, r); }
  if (val > 5.5) { pipAt(uv, vec2(-S, 0.), q, r); pipAt(uv, vec2(S, 0.), q, r); }
  float ql = length(q), aa = uPx / r;
  float pip = 1. - smoothstep(1. - aa, 1. + aa, ql);
  float rim = (1. - pip) * (1. - smoothstep(1., 1.17, ql));
  vec3 dir = ql > .001 && ql < 2. ? (fu * q.x + fv * q.y) / ql : vec3(0.);
  // Лунка: стенки смотрят к центру; кромка скруглена наружу
  float slope = ql * ql * .95;
  // Грань чуть выпуклая, как у отполированной кости: по ней перетекает блик
  n = normalize(n + (fu * uv.x + fv * uv.y) * .2 * (1. - pip) * (1. - smoothstep(.5, .74, max(abs(uv.x), abs(uv.y)))) - dir * slope * pip + dir * rim * .55);
  float quiet = smoothstep(1., 1.7, ql);             // узор не подходит к точкам вплотную

  vec3 N = normalize(uM * n), V = -rd, P = uM * pos;
  float up = dot(P, vec3(0., -.33, .944));           // высота над столом
  float ao = mix(.3, 1., smoothstep(-1.1, .55, up));
  float nl = dot(N, L), nv = max(dot(N, V), 0.);
  float fres = pow(1. - nv, 5.);
  vec3 R = reflect(rd, N), base = uFace, col;
  float key = max(nl, 0.), soft = max(nl * .6 + .4, 0.);

  if (uKind == 2) {                                     // золото: цвет живёт в отражениях
    vec3 g = mix(base, vec3(1., .78, .36), .35);
    float br = noise(pos * vec3(9., 70., 9.)) * .1;
    col = g * (studio(R, .32 + br) * 1.55 + .1 + key * .5) * ao + g * fres * .5;
  } else if (uKind == 3) {                              // самоцвет: свет проходит насквозь
    vec3 T = refract(rd, N, .7);
    float deep = noise(pos * 2.3 + 4.), back = max(dot(T, normalize(vec3(.4, .65, -.45))), 0.);
    float facet = abs(sin(dot(pos, vec3(3.1, 4.3, 2.2)) + deep * 2.6));
    col = base * (soft * .62 + .06) + mix(base, uGlow, .4) * (pow(back, 3.) * .5 + pow(1. - nv, 2.) * .35 + facet * .035 + deep * .045);
    col = col * mix(.6, 1., ao) + studio(R, .06) * (.05 + fres * .8);
  } else if (uKind == 4) {                              // лёд
    float cr = smoothstep(.06, .0, abs(noise(pos * 3.2) - .5)) * .3;
    col = base * (soft * .72 + .2) * mix(vec3(.62, .82, .95), vec3(1.), soft) + uGlow * (pow(1. - nv, 2.) * .22) + cr * .35;
    col = col * ao + studio(R, .1) * (.07 + fres * .6);
  } else if (uKind == 5) {                              // магма: остывшая корка и раскалённые трещины
    float w = noise(pos * 2.1 + 3.) * .65 + noise(pos * 4.6) * .35, hot = smoothstep(.04, .0, abs(w - .5)) * quiet;
    float crust = noise(pos * 9.);
    col = base * (soft * (.8 + crust * .7)) * ao + studio(R, .45) * (.04 + fres * .3);
    col += (vec3(1., .2, .03) * hot + vec3(1., .72, .25) * hot * hot * hot) * 1.1;
  } else if (uKind == 6) {                              // галактика: туманность и звёзды под стеклом
    vec3 in_ = pos + refract(d, n, .75) * .35;
    float neb = noise(in_ * 1.9) * .6 + noise(in_ * 4.) * .4;
    vec3 sp = pos * 5.5 + 2.7, cell = floor(sp), f; float h = hash(cell + 7.); f = sp - cell - .5 - (vec3(hash(cell + 1.), hash(cell + 2.), hash(cell + 3.)) - .5) * .62;
    float star = h > .62 ? smoothstep(.15, .0, length(f - fn * dot(f, fn))) * (h - .5) * 2.2 * quiet : 0.;
    col = base * (soft * .7 + .25) + mix(uGlow, vec3(.2, .5, 1.), noise(in_ * 2.6 + 9.)) * smoothstep(.42, .85, neb) * .5 + vec3(.9, .92, 1.) * star;
    col = col * mix(.8, 1., ao) + studio(R, .06) * (.05 + fres * .7);
  } else if (uKind == 1) {                              // обсидиан: чёрное зеркало
    col = base * soft * .9 * ao + studio(R, .05) * (.075 + fres * .85) + uGlow * fres * .15;
  } else {                                              // слоновая кость / смола: мягкая, чуть просвечивает
    vec3 warm = mix(base * base, base * uEdge, .35);
    float vein = noise(pos * vec3(1.6, 7., 1.6)) * .05;
    col = mix(warm * .5, base * vec3(1.06, 1.02, .95), smoothstep(-.2, .8, nl)) * (1. - vein) * mix(vec3(.62, .55, .46), vec3(1.), ao);
    col += studio(R, .12) * (.06 + fres * .4) * ao;
  }
  // Точка: краска в лунке, верхняя стенка в тени, нижняя ловит свет
  vec3 ink = uPip * (soft * .7 + .12) * mix(.32, 1.05, smoothstep(-.95, .1, dot(uM * dir, vec3(.56, .83, 0.)) * ql));
  ink += studio(R, .1) * (.05 + fres * .2);
  if (uKind == 5) ink += uPip * .5;
  col = mix(col, ink, pip);
  col *= 1. - rim * .12;
  col = col / (1. + max(col - .75, 0.) * .55);
  return vec4(pow(clamp(col, 0., 1.), vec3(1. / 2.2)), 1.);
}
void main() {
  vec2 p = vec2(v.x, -v.y) * uSpan; vec4 c = vec4(0.);
  c += shade(p + vec2(-.375, -.125) * uPx); c += shade(p + vec2(.125, -.375) * uPx);
  c += shade(p + vec2(.375, .125) * uPx); c += shade(p + vec2(-.125, .375) * uPx);
  gl_FragColor = c * .25;
}`;

  const canvas = document.createElement('canvas');
  let gl = null, U = null, lost = false;
  const items = new Map();

  function init() {
    try { gl = canvas.getContext('webgl', {alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power'}); } catch (_) { gl = null; }
    if (!gl) return false;
    const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (!precision || precision.precision < 23) { gl = null; return false; }
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const program = gl.createProgram();
    const fragment = make(gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(program, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, fragment);
    gl.bindAttribLocation(program, 0, 'a');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) console.warn('dice3d:', gl.getShaderInfoLog(fragment) || gl.getProgramInfoLog(program));
      gl = null;
      return false;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    U = {};
    ['uM', 'uSpan', 'uPx', 'uFace', 'uPip', 'uEdge', 'uGlow', 'uKind'].forEach(name => { U[name] = gl.getUniformLocation(program, name); });
    gl.enable(gl.SCISSOR_TEST);
    return true;
  }

  const linear = c => Math.pow(c / 255, 2.2);
  const color = (value, fallback) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(value || '').trim()) || /^#?([0-9a-f]{6})$/i.exec(fallback);
    const n = parseInt(m[1], 16);
    return [linear(n >> 16), linear(n >> 8 & 255), linear(n & 255)];
  };
  function skinOf(el) {
    const css = getComputedStyle(el);
    const host = el.closest('[class*="material-"]');
    const material = host ? (/material-([a-z0-9_-]+)/i.exec(host.className) || [])[1] : 'classic';
    return {
      face: color(css.getPropertyValue('--die-face'), '#f3e9d4'), pip: color(css.getPropertyValue('--die-pip'), '#17130e'),
      edge: color(css.getPropertyValue('--die-edge'), '#c8a566'), glow: color(css.getPropertyValue('--die-glow'), '#ddba68'),
      kind: KINDS[material] ?? 0,
    };
  }

  /** CSS-порядок rotateX(tilt) rotateZ rotateX rotateY, по столбцам для WebGL. */
  function matrix(rx, ry, rz, tilt = TILT) {
    const [a, b, c, t] = [rx, ry, rz, tilt].map(d => d * DEG);
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c), ct = Math.cos(t), st = Math.sin(t);
    const axis = (x, y, z) => {
      const x1 = x * cb + z * sb, z1 = -x * sb + z * cb;
      const y2 = y * ca - z1 * sa, z2 = y * sa + z1 * ca;
      const x3 = x1 * cc - y2 * sc, y3 = x1 * sc + y2 * cc;
      return [x3, y3 * ct - z2 * st, y3 * st + z2 * ct];
    };
    return [...axis(1, 0, 0), ...axis(0, 1, 0), ...axis(0, 0, 1)];
  }

  /** Рисует пачку костей: [{item, rx, ry, rz}]. Копируем сразу же, пока кадр WebGL жив. */
  function draw(list) {
    if (!gl || lost) return;
    for (let from = 0; from < list.length; from += TILES) {
      const part = list.slice(from, from + TILES);
      const tile = Math.max(...part.map(x => x.item.px));
      if (canvas.width < tile * part.length || canvas.height < tile) {
        canvas.width = Math.max(canvas.width, tile * part.length);
        canvas.height = Math.max(canvas.height, tile);
      }
      part.forEach(({item, rx, ry, rz}, i) => {
        const s = item.skin, half = SPAN / FIT;
        gl.viewport(i * tile, 0, item.px, item.px);
        gl.scissor(i * tile, 0, tile, tile);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniformMatrix3fv(U.uM, false, matrix(rx, ry, rz));
        gl.uniform1f(U.uSpan, half);
        gl.uniform1f(U.uPx, half * 2 / item.px);
        gl.uniform3fv(U.uFace, s.face); gl.uniform3fv(U.uPip, s.pip); gl.uniform3fv(U.uEdge, s.edge); gl.uniform3fv(U.uGlow, s.glow);
        gl.uniform1i(U.uKind, s.kind);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      });
      part.forEach(({item}, i) => {
        const ctx = item.ctx;
        ctx.globalCompositeOperation = 'copy';
        ctx.drawImage(canvas, i * tile, canvas.height - item.px, item.px, item.px, 0, 0, item.px, item.px);
      });
    }
  }

  function fit(item) {
    const size = item.host.offsetWidth;
    if (!size) return false;
    const px = Math.round(size * SPAN * Math.min(2.5, Math.max(1, window.devicePixelRatio || 1)));
    if (item.px !== px) { item.px = item.canvas.width = item.canvas.height = px; }
    return true;
  }
  const valueOf = item => Number(item.host.dataset.value) || 0;
  function rest(list) {
    const ready = list.filter(item => !item.busy && valueOf(item) && fit(item));
    draw(ready.map(item => { const [rx, ry] = SHOW[valueOf(item)] || SHOW[1]; return {item, rx, ry, rz: item.turn}; }));
  }
  let queued = 0;
  const dirty = new Set();
  function refresh(list) {
    list.forEach(item => dirty.add(item));
    // Микрозадача, а не кадр: новое значение и новая картинка появляются одновременно
    if (!queued) { queued = 1; queueMicrotask(() => { queued = 0; const all = [...dirty]; dirty.clear(); rest(all); }); }
  }

  function attach(host, {turn = 0} = {}) {
    if (!gl) return null;
    if (items.has(host)) return items.get(host);
    const el = document.createElement('canvas');
    el.className = 'gt-die-3d';
    el.setAttribute('aria-hidden', 'true');
    const shadow = document.createElement('span');
    shadow.className = 'gt-die-ground';
    shadow.setAttribute('aria-hidden', 'true');
    host.prepend(shadow, el);
    const item = {host, canvas: el, ground: shadow, ctx: el.getContext('2d'), px: 0, busy: false, turn, skin: skinOf(host)};
    items.set(host, item);
    host.classList.add('has-3d');
    return item;
  }

  function mount(tray, selector) {
    if (!gl || !tray) return;
    const list = [...tray.querySelectorAll(selector)].map(host => attach(host));
    if (!list.length) return;
    const watchValue = new MutationObserver(records => refresh(records.map(r => items.get(r.target)).filter(Boolean)));
    list.forEach(item => watchValue.observe(item.host, {attributes: true, attributeFilter: ['data-value']}));
    new MutationObserver(() => {
      const next = skinOf(tray), key = JSON.stringify(next);
      if (key === tray.dataset3d) return;
      tray.dataset3d = key;
      list.forEach(item => { item.skin = next; });
      refresh(list);
    }).observe(tray, {attributes: true, attributeFilter: ['style', 'class']});
    if (window.ResizeObserver) new ResizeObserver(() => refresh(list)).observe(list[0].host);
    refresh(list);
  }

  /** Превью скинов в магазине, инвентаре и профиле: те же кости, что на столе. */
  function preview(root) {
    if (!gl) return;
    const list = [];
    root.querySelectorAll('.dice-skin-preview').forEach(box => [...box.children].slice(0, 3).forEach((el, i) => {
      if (items.has(el)) return;
      el.dataset.value = String([5, 6, 3][i]);
      list.push(attach(el));
    }));
    // Скрытые вкладки: рисуем, когда у костей появится размер
    const later = window.IntersectionObserver ? new IntersectionObserver(entries => entries.forEach(e => {
      if (!e.isIntersecting) return;
      later.unobserve(e.target);
      refresh([items.get(e.target)]);
    }), {rootMargin: '200px'}) : null;
    list.forEach(item => (later ? later.observe(item.host) : refresh([item])));
  }

  const ok = init();
  if (ok) {
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { lost = !init(); if (!lost) refresh([...items.values()]); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh([...items.values()]); });
    const start = () => {
      document.querySelectorAll('.gt-dice').forEach(tray => mount(tray, '.gt-die'));
      preview(document);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  }
  return {ok, mount, preview, attach, draw, fit, refresh, SHOW, of: host => (lost ? null : items.get(host) || null)};
})();
