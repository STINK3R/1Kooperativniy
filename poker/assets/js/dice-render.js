/*
 * Отрисовка костей в набор картинок (dice3d.js их только показывает): скруглённый куб с
 * вырезанными точками, бликами и материалом скина. Готовые наборы лежат в assets/dice и собраны
 * этим же кодом (scripts/build-poker-dice.js). В игре файл нужен только скину, которого там нет.
 */
window.DiceRender = (() => {
  'use strict';
  const SPAN = 1.9, FIT = .93, TILT = 13, DEG = Math.PI / 180;
  const KINDS = {classic: 0, obsidian: 1, gold: 2, emerald: 3, ruby: 3, amethyst: 3, sapphire: 3, frost: 4, magma: 5, galaxy: 6};
  const SHOW = {1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [-90, 0], 4: [90, 0]};
  // Кадры качения: сколько градусов осталось до грани. К остановке — чаще
  const STEPS = [0, 1.2, 3, 5.5, 9, 13.5, 19, 25.5, 33, 41, 50, 60, 70, 80];

  const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}';
  const FRAG = `
precision highp float;
varying vec2 v;
uniform mat3 uM; uniform float uSpan, uPx; uniform vec3 uFace, uPip, uEdge, uGlow; uniform int uKind; uniform float uInk;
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
  float rim = (1. - pip) * (1. - smoothstep(1., 1.17, ql)) * uInk; pip *= uInk;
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

  const linear = c => Math.pow(c / 255, 2.2);
  const color = hex => { const n = parseInt(hex, 16); return [linear(n >> 16), linear(n >> 8 & 255), linear(n & 255)]; };
  const turnX = d => { const c = Math.cos(d * DEG), s = Math.sin(d * DEG); return ([x, y, z]) => [x, y * c - z * s, y * s + z * c]; };
  const turnY = d => { const c = Math.cos(d * DEG), s = Math.sin(d * DEG); return ([x, y, z]) => [x * c + z * s, y, -x * s + z * c]; };
  /** Поза: грань value докатывается до игрока, осталось angle градусов вокруг оси. */
  const pose = (value, axis, angle, tilt = TILT) => {
    const [sx, sy] = SHOW[value];
    const chain = [turnY(sy), turnX(sx), (axis === 'y' ? turnY : turnX)(angle), turnX(tilt)];
    return [[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap(v => chain.reduce((p, f) => f(p), v));
  };

  /** skin: {material, face, pip, edge, glow}, цвета — hex без решётки. Возвращает {rest, roll} или null. */
  function atlas(skin, {rest = 320, roll = 160} = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.max(rest, roll);
    let gl = null;
    try { gl = canvas.getContext('webgl', {alpha: true, premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: true}); } catch (_) { /* нет WebGL */ }
    if (!gl) return null;
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const program = gl.createProgram();
    gl.attachShader(program, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, make(gl.FRAGMENT_SHADER, FRAG));
    gl.bindAttribLocation(program, 0, 'a');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const U = name => gl.getUniformLocation(program, name), half = SPAN / FIT;
    gl.uniform1f(U('uSpan'), half);
    [['uFace', skin.face], ['uPip', skin.pip], ['uEdge', skin.edge], ['uGlow', skin.glow]].forEach(([n, c]) => gl.uniform3fv(U(n), color(c)));
    gl.uniform1i(U('uKind'), KINDS[skin.material] ?? 0);
    const uM = U('uM'), uPx = U('uPx'), uInk = U('uInk');
    let ok = true;
    const sheet = (size, cols, rows, cells) => {
      const out = document.createElement('canvas');
      out.width = size * cols; out.height = size * rows;
      const ctx = out.getContext('2d', {willReadFrequently: true});
      gl.viewport(0, 0, size, size);
      gl.uniform1f(uPx, half * 2 / size);
      cells.forEach(([col, row, value, axis, angle]) => {
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniformMatrix3fv(uM, false, pose(value || 1, axis, angle));
        gl.uniform1f(uInk, value ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        ctx.drawImage(canvas, 0, canvas.height - size, size, size, col * size, row * size, size, size);
        // Видеокарта могла «нарисовать» пустоту: такой набор не нужен
        if (ctx.getImageData((col + .5) * size, (row + .5) * size, 1, 1).data[3] < 250) ok = false;
      });
      return out;
    };
    const faces = [1, 2, 3, 4, 5, 6];
    const result = {
      rest: sheet(rest, 4, 2, [0, ...faces].map((v, i) => [i % 4, i >> 2, v, 'x', 0])),
      roll: sheet(roll, STEPS.length, 12, ['x', 'y'].flatMap((axis, a) => faces.flatMap((v, i) => STEPS.map((angle, c) => [c, a * 6 + i, v, axis, angle])))),
    };
    if (gl.isContextLost()) ok = false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return ok ? result : null;
  }
  return {atlas, pose, STEPS};
})();
