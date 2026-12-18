'use strict';
/* Apex Drift: a low-poly circuit racer. Three laps against seven rivals on a new circuit every race.
   Tap the brake while turning to kick the tail out, hold the slide, and straighten up for a burst of speed. */
(function () {
  const { clamp, rand, pick, chance, TAU, lerp, damp } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx, G3 = AG.gl3d;

  const HALF = 7, WALL = 10.6, DS = 4, LAPS = 3, VMAX = 62, CENT = 0.34, RIVALS = 7;
  const grip = v => 5 + v * 0.2;      // sideways speed the steering can hold at speed v
  const C = { me: '#ff3d6e', gold: '#ffd166', cyan: '#7df9ff' };
  const PAINT = ['#3d8bff', '#ffd23f', '#7be25b', '#b48cff', '#ff9f1c', '#f4f1ff', '#2fd6c3'];
  const PLACE = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
  const PRIZE = [6000, 4000, 2500, 1500, 1000, 600, 300, 100];
  const THEMES = [
    { name: 'Palm Coast', tree: 'palm', water: 1, lamp: 0, shade: 0.4, wet: 0.06, stripe: 0.085, stars: 0, head: 0,
      top: '#1d5aa8', mid: '#62a6dc', hor: '#d5e6ee', fog: '#c5dbe6', cloud: '#ffffff', cloudSh: '#a3b7cc', cloudAmt: 0.5,
      sun: [0.62, 0.4, 0.36], sunCol: '#fff1d2', amb: '#3a475c', skyl: '#93b3d2', lampCol: '#ffd9a0',
      ground: '#4c7a3a', verge: '#5a8a40', skirt: '#517f3c', sand: '#dccb9a', rock: '#8d877a', road: '#3c3e44', far: '#4a7558',
      deep: '#0b4468', shallow: '#3db3ad', wall: '#d2d5da', trim: '#d8394f', kerb: '#d8394f', fogNear: 150, fogFar: 1500 },
    { name: 'Amber Ridge', tree: 'pine', water: 0, lamp: 0.4, shade: 0.22, wet: 0.12, stripe: 0, stars: 0.3, head: 0.35,
      top: '#272350', mid: '#b3566e', hor: '#ffc88a', fog: '#e3a583', cloud: '#ffd2a0', cloudSh: '#86486a', cloudAmt: 0.56,
      sun: [0.92, 0.2, 0.26], sunCol: '#ffb070', amb: '#3b2f4a', skyl: '#8f6f92', lampCol: '#ffd9a0',
      ground: '#9a6a3e', verge: '#a8773f', skirt: '#96663a', sand: '#c99a62', rock: '#8a4f3a', road: '#39343c', far: '#9c5a42',
      deep: '#000000', shallow: '#000000', wall: '#d6cfc9', trim: '#ff9f1c', kerb: '#e86a2a', fogNear: 150, fogFar: 1400 },
    { name: 'Neon Harbour', tree: 'tower', water: 1, lamp: 1, shade: 0, wet: 0.75, stripe: 0, stars: 1, head: 1,
      top: '#02040f', mid: '#0a1840', hor: '#253f7a', fog: '#132650', cloud: '#2c3f72', cloudSh: '#0a1230', cloudAmt: 0.46,
      sun: [-0.45, 0.33, 0.5], sunCol: '#aebfff', amb: '#1c2340', skyl: '#33477e', lampCol: '#ffc98a',
      ground: '#1c2836', verge: '#243446', skirt: '#202e3e', sand: '#2a3442', rock: '#2c3644', road: '#262a33', far: '#0c1630',
      deep: '#040a1c', shallow: '#0e2c4c', wall: '#3a4256', trim: '#7df9ff', kerb: '#ff3d6e', fogNear: 120, fogFar: 1100 }
  ];

  /* ---------- surfaces: the road, the land, the sea and the sky are shaded per pixel ---------- */
  const SHARED = `
  uniform float uShade;
  float cloudShade() { return 1.0 - uShade * smoothstep(0.42, 0.7, fbm(vW.xz * 0.0045 + uTime * 0.012)); }
  vec3 faceN(vec3 v) { vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); return dot(n, v) < 0.0 ? -n : n; }
  vec3 lightOn(vec3 n, float sh) { return uAmb + uSunCol * max(dot(n, uSun), 0.0) * 0.72 * sh + uSkyCol * (n.y * 0.5 + 0.5) * 0.36; }
  vec3 turf(vec3 base, float near) {
    vec3 c = mix(base, base * vec3(1.28, 1.1, 0.66), smoothstep(0.45, 0.75, fbm(vW.xz * 0.03 + 7.0)) * 0.5);
    return c * (0.78 + 0.4 * fbm(vW.xz * 0.09) + (fbm(vW.xz * 1.4) - 0.47) * 0.36 * near + (noise(vW.xz * 7.0) - 0.5) * 0.24 * near * near);
  }
  float band(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
  `;
  /* the road mesh carries its own coordinates where other meshes carry a colour: metres across, metres along, bend or straight */
  const ROAD = G3.material(SHARED + `
  uniform vec3 uRoad, uVerge, uKerb, uLampCol; uniform vec4 uHead; uniform float uLampGap, uLamp, uWet, uHeadI;
  void main() {
    float u = vCol.r, s = vCol.g, au = abs(u);
    vec3 toEye = uEye - vW; float dist = length(toEye); vec3 v = toEye / dist, n = faceN(v);
    float near = clamp(1.0 - dist / 150.0, 0.0, 1.0), ws = fwidth(s) + 0.0001, wu = fwidth(u) * 0.75 + 0.0001;
    float grain = fbm(vW.xz * 1.9), worn = fbm(vW.xz * 0.06 + 31.0);
    float close = clamp(1.0 - dist / 55.0, 0.0, 1.0);
    vec3 col = uRoad * (0.92 + (grain - 0.47) * 0.3 * near + (worn - 0.47) * 0.3 + (noise(vW.xz * 9.0) - 0.5) * 0.3 * close + (noise(vW.xz * 23.0) - 0.5) * 0.16 * close * close);
    // rubber on the racing line, and the streaks of locked wheels
    col *= 1.0 - exp(-pow((u - sin(s * 0.011) * 2.6) / 2.6, 2.0)) * 0.18;
    float streak = smoothstep(0.6, 0.8, noise(vec2(u * 2.4, s * 0.03))) * smoothstep(0.45, 0.7, noise(vec2(u * 0.35 + 3.0, s * 0.011)));
    col *= 1.0 - streak * 0.3 * near;
    vec3 paint = vec3(0.84, 0.84, 0.82) * (0.82 + grain * 0.3);
    float mark = band(au, 6.25, 6.6, wu) + band(au, -1.0, 0.16, wu) * band(fract(s / 16.0), 0.03, 0.5, ws / 16.0);
    if (s < 4.0) {
      float q = mix(mod(floor(u + 7.0) + floor(s), 2.0), 0.5, clamp(ws * 0.9, 0.0, 1.0));
      col = mix(vec3(0.05), paint, q); mark = 0.0;
    }
    if (au > 7.0) {
      float k = smoothstep(0.5 - ws / 4.0, 0.5 + ws / 4.0, abs(fract(s / 8.0) - 0.5) * 2.0);
      col = mix(turf(uVerge, near), mix(vec3(0.86), uKerb, k) * (0.85 + grain * 0.25), smoothstep(0.3, 0.7, vCol.b));
      mark = 0.0;
    }
    col = mix(col, paint, clamp(mark, 0.0, 1.0));
    float sh = cloudShade();
    vec3 lit = lightOn(n, sh);
    // pools of lamplight, and the car's own lamps
    float ls = (fract(s / uLampGap) - 0.5) * uLampGap;
    lit += uLampCol * exp(-(ls * ls * 0.006 + (u + 6.5) * (u + 6.5) * 0.014)) * uLamp * 1.7;
    vec2 d = vW.xz - uHead.xy; float f = dot(d, uHead.zw), l = dot(d, vec2(-uHead.w, uHead.z));
    lit += vec3(1.0, 0.94, 0.8) * smoothstep(1.0, 7.0, f) * exp(-f / 34.0) * exp(-l * l / (5.0 + f * f * 0.03)) * uHeadI * 2.2;
    col *= lit;
    // a wet sheen: the sky at a glancing angle, and a glint of the sun or moon
    float wet = uWet * (0.35 + 0.65 * smoothstep(0.35, 0.6, worn));
    col = mix(col, uFog, pow(1.0 - max(dot(n, v), 0.0), 5.0) * wet * 0.7);
    col += uSunCol * pow(max(dot(reflect(-uSun, n), v), 0.0), 48.0) * wet * sh * 0.8;
    col += uLampCol * exp(-ls * ls * 0.02) * exp(-(u + 9.0) * (u + 9.0) * 0.004) * wet * uLamp * 0.25 * pow(1.0 - max(dot(n, v), 0.0), 2.0);
    o = vec4(mix(col, uFog, fogAt()), 1.0);
  }`);
  const LAND = G3.material(SHARED + `
  uniform vec3 uSand, uRock; uniform float uStripe, uSea;
  void main() {
    vec3 toEye = uEye - vW; float dist = length(toEye); vec3 v = toEye / dist, n = faceN(v);
    float near = clamp(1.0 - dist / 160.0, 0.0, 1.0);
    vec3 col = turf(vCol, near);
    col *= 1.0 + (smoothstep(-0.25, 0.25, sin((vW.x + vW.z) * 0.2)) - 0.5) * 2.0 * uStripe * clamp(1.0 - dist / 420.0, 0.0, 1.0);
    float strata = fbm(vec2(vW.y * 0.55, (vW.x + vW.z) * 0.02));
    col = mix(col, uRock * (0.7 + 0.6 * strata), smoothstep(0.84, 0.66, n.y));
    col = mix(col, uSand * (0.88 + 0.24 * fbm(vW.xz * 0.5)), smoothstep(-0.74, -1.0, vW.y) * uSea);
    col *= 1.0 - smoothstep(-1.45, -1.85, vW.y) * 0.3 * uSea;
    o = vec4(mix(col * lightOn(n, cloudShade()), uFog, fogAt()), 1.0);
  }`);
  /* the sea mesh carries how far out from the shore it is, which gives the depth */
  const SEA = G3.material(`
  uniform vec3 uDeep, uShallow, uTop;
  void main() {
    float depth = vCol.r * 4.8 - 1.0;
    vec3 toEye = uEye - vW; float dist = length(toEye); vec3 v = toEye / dist; vec2 p = vW.xz;
    float e = 0.2 / (1.0 + dist * 0.012);
    vec3 n = normalize(vec3(
      (cos(p.x * 0.31 + uTime * 1.3) * 0.5 + cos((p.x + p.y) * 0.53 - uTime * 1.7) * 0.35 + (fbm(p * 0.33 + uTime * 0.2) - 0.47) * 1.7) * e, 1.0,
      (cos(p.y * 0.27 - uTime * 1.1) * 0.5 + cos((p.x - p.y) * 0.47 + uTime * 1.5) * 0.35 + (fbm(p * 0.33 + 9.0 - uTime * 0.17) - 0.47) * 1.7) * e));
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    vec3 body = mix(uShallow, uDeep, smoothstep(0.0, 4.5, depth)) * (uAmb + uSunCol * max(uSun.y, 0.0) * 0.6 + uSkyCol * 0.5);
    vec3 r = reflect(-v, n); r.y = abs(r.y);
    vec3 col = mix(body, mix(uFog, uTop, clamp(r.y * 1.7, 0.0, 1.0)), fres * 0.85);
    float glint = max(dot(r, uSun), 0.0);
    col += uSunCol * (pow(glint, 260.0) * 1.6 + pow(glint, 22.0) * 0.16);
    float lap = sin(uTime * 0.8 + fbm(p * 0.05) * 6.0) * 0.5 + 0.5;
    float foam = smoothstep(0.3 + lap * 0.35, 0.0, depth) * (0.55 + 0.45 * noise(p * 1.3 + uTime * 0.3));
    col = mix(col, (uAmb + uSunCol * 0.7 + uSkyCol * 0.4) * 0.92, foam * 0.85);
    float a = max(max(clamp(0.3 + depth * 0.2, 0.0, 0.95), fres), foam);
    float hz = clamp((dist - uFogR.x) / (2300.0 - uFogR.x), 0.0, 1.0); hz = 1.0 - (1.0 - hz) * (1.0 - hz);
    a = mix(a, 1.0, hz);
    o = vec4(mix(col, uFog, hz) * a, a);
  }`);
  const SKY = G3.material(`
  uniform vec3 uTop, uMid, uHor, uCloud, uCloudSh; uniform float uCloudAmt, uStars;
  void main() {
    vec3 d = normalize(vW - uEye); float h = d.y;
    vec3 col = mix(uHor, uMid, smoothstep(0.0, 0.2, h)); col = mix(col, uTop, smoothstep(0.14, 0.7, h));
    float sd = max(dot(d, uSun), 0.0);
    if (uStars > 0.0 && h > 0.0) {
      vec2 sp = d.xz / (h + 0.4) * 70.0, c = floor(sp);
      float r = hash(c), tw = 0.7 + 0.3 * sin(uTime * 2.0 + r * 40.0);
      float star = smoothstep(0.14, 0.0, length(fract(sp) - 0.5 - (vec2(hash(c + 3.0), hash(c + 7.0)) - 0.5) * 0.6)) * step(0.86, r);
      col += vec3(0.9, 0.95, 1.0) * star * tw * uStars * smoothstep(0.03, 0.3, h);
    }
    col += uSunCol * (pow(sd, 6.0) * 0.16 + pow(sd, 48.0) * 0.4);
    col = mix(col, uSunCol * 1.25, smoothstep(0.9989, 0.9993, sd));
    if (h > 0.0) {
      vec2 cp = d.xz / (h + 0.16) * 1.3 + uTime * vec2(0.006, 0.0025);
      float c1 = fbm(cp * 1.2), c2 = fbm(cp * 3.1 + 5.0);
      float f = c1 * 0.78 + c2 * 0.26 + noise(cp * 8.0 + 2.0) * 0.07, t0 = 1.02 - uCloudAmt;
      float dens = smoothstep(t0, t0 + 0.26, f);
      vec3 cc = mix(uCloud, uCloudSh, clamp(smoothstep(t0 + 0.08, t0 + 0.42, f) * 0.85 + (0.5 - c2) * 0.5, 0.0, 1.0));
      cc += uSunCol * pow(sd, 4.0) * 0.4 * (1.0 - dens * 0.5);
      col = mix(col, cc, dens * smoothstep(0.0, 0.1, h) * 0.94);
    }
    col = mix(col, uFog, smoothstep(0.035, -0.02, h));
    o = vec4(col, 1.0);
  }`);
  const BLOB = G3.material(`void main() { float a = smoothstep(0.0, 1.0, vCol.r); o = vec4(0.0, 0.0, 0.0, a * uAlpha * (1.0 - fogAt())); }`);

  /* ---------- the circuit: a wobbly closed loop, resampled to even steps ---------- */
  function buildTrack(seed) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const R = AG.u.rng(seed + attempt * 101);
      const amp = [0, 0, 62, 48, 30, 20, 13, 8], ph = [], am = [];
      for (let k = 2; k <= 7; k++) { am[k] = (R() * 0.7 + 0.3) * amp[k] * (R() < 0.5 ? 1 : -1); ph[k] = R() * TAU; }
      const e1 = R() * TAU, e2 = R() * TAU, ea = 5 + R() * 4, eb = 2 + R() * 3, sx = 1.05 + R() * 0.25, sz = 0.8 + R() * 0.2;
      const raw = [], NP = 1440;
      for (let i = 0; i <= NP; i++) {
        const th = i / NP * TAU;
        let r = 300; for (let k = 2; k <= 7; k++) r += am[k] * Math.sin(k * th + ph[k]);
        raw.push([Math.cos(th) * r * sx, ea + eb + 1.5 + ea * Math.sin(th * 2 + e1) + eb * Math.sin(th * 3 + e2), Math.sin(th) * r * sz]);
      }
      let len = 0; const cum = [0];
      for (let i = 1; i <= NP; i++) { len += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][2] - raw[i - 1][2]); cum.push(len); }
      const n = Math.round(len / DS), step = len / n;
      const T = { n, L: n * step, step, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), tx: new Float32Array(n), tz: new Float32Array(n), curv: new Float32Array(n) };
      let j = 0;
      for (let i = 0; i < n; i++) {
        const d = i * step;
        while (cum[j + 1] < d) j++;
        const f = (d - cum[j]) / (cum[j + 1] - cum[j]);
        T.x[i] = lerp(raw[j][0], raw[j + 1][0], f); T.y[i] = lerp(raw[j][1], raw[j + 1][1], f); T.z[i] = lerp(raw[j][2], raw[j + 1][2], f);
      }
      const head = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = (i + n - 1) % n, b = (i + 1) % n, dx = T.x[b] - T.x[a], dz = T.z[b] - T.z[a], l = Math.hypot(dx, dz) || 1;
        T.tx[i] = dx / l; T.tz[i] = dz / l; head[i] = Math.atan2(dz, dx);
      }
      let maxC = 0;
      for (let i = 0; i < n; i++) {
        // curvature averaged over a short window: positive bends to the right
        let d = head[(i + 3) % n] - head[(i + n - 3) % n]; d = Math.atan2(Math.sin(d), Math.cos(d));
        T.curv[i] = d / (6 * step); maxC = Math.max(maxC, Math.abs(T.curv[i]));
      }
      T.maxC = maxC;
      if (maxC < 0.0215 && maxC > 0.0135) return T;
      if (attempt === 29) return T;
    }
  }

  /* ---------- meshes ---------- */
  let M = null;
  const SKN = 360, SK = new Float32Array(SKN * 42);      // tyre marks: a ring of quads rewritten as the car slides
  function buildMeshes() {
    M = {};
    let g = G3.geo(); g.jit = 0.03;
    const glass = '#10151f', dark = '#131419', trim = '#22242c';
    /* a body from a side profile: [x, top, half width] from nose to tail, closed down to the sill */
    const hull = (pts, yb, col) => {
      for (let q = 0; q < pts.length - 1; q++) {
        const [x0, y0, w0] = pts[q], [x1, y1, w1] = pts[q + 1];
        g.quad([x0, y0, -w0], [x0, y0, w0], [x1, y1, w1], [x1, y1, -w1], col);
        for (const s of [1, -1]) g.quad([x0, yb, s * w0], [x1, yb, s * w1], [x1, y1, s * w1], [x0, y0, s * w0], col);
      }
      for (const e of [pts[0], pts[pts.length - 1]]) g.quad([e[0], yb, -e[2]], [e[0], yb, e[2]], [e[0], e[1], e[2]], [e[0], e[1], -e[2]], col);
    };
    g.paint = 1;
    hull([[2.25, 0.5, 0.78], [2.02, 0.66, 0.9], [0.78, 0.84, 0.95], [-1.3, 0.9, 0.95], [-2.02, 0.93, 0.92], [-2.25, 0.8, 0.86]], 0.3, '#ffffff');
    const cab = [[0.78, 0.84, 0.86], [0.12, 1.33, 0.64], [-0.95, 1.31, 0.64], [-1.72, 0.92, 0.84]];
    g.quad([cab[1][0], cab[1][1], -cab[1][2]], [cab[1][0], cab[1][1], cab[1][2]], [cab[2][0], cab[2][1], cab[2][2]], [cab[2][0], cab[2][1], -cab[2][2]], '#f2f2f2');
    for (const s of [1, -1]) g.box(-1.95, 1.12, s * 0.74, 0.1, 0.4, 0.08, '#dddddd');
    g.box(-2.02, 1.36, 0, 0.52, 0.07, 1.86, '#ffffff');
    for (const s of [1, -1]) g.box(0.62, 0.98, s * 1.0, 0.22, 0.12, 0.16, '#eeeeee');
    g.paint = 0;
    g.quad([cab[0][0], cab[0][1], -cab[0][2]], [cab[0][0], cab[0][1], cab[0][2]], [cab[1][0], cab[1][1], cab[1][2]], [cab[1][0], cab[1][1], -cab[1][2]], glass);
    g.quad([cab[2][0], cab[2][1], -cab[2][2]], [cab[2][0], cab[2][1], cab[2][2]], [cab[3][0], cab[3][1], cab[3][2]], [cab[3][0], cab[3][1], -cab[3][2]], glass);
    for (const s of [1, -1]) g.quad([cab[0][0], cab[0][1], s * cab[0][2]], [cab[1][0], cab[1][1], s * cab[1][2]], [cab[2][0], cab[2][1], s * cab[2][2]], [cab[3][0], cab[3][1], s * cab[3][2]], '#18202e');
    g.box(0, 0.27, 0, 4.56, 0.1, 1.98, trim);
    g.box(-2.27, 0.46, 0, 0.05, 0.3, 1.62, dark); g.box(2.27, 0.42, 0, 0.05, 0.16, 1.2, dark);
    for (const s of [1, -1]) g.box(0, 0.37, s * 0.965, 2.1, 0.14, 0.05, trim);
    // a stripe from nose to tail
    { const st = '#f4f1ea', w = 0.2, e = 0.014, run = [[2.02, 0.66], [0.78, 0.84], [0.12, 1.33], [-0.95, 1.31], [-1.72, 0.92], [-2.02, 0.93]];
      for (let q = 0; q < run.length - 1; q++) if (q !== 1 && q !== 3) g.quad([run[q][0], run[q][1] + e, -w], [run[q][0], run[q][1] + e, w], [run[q + 1][0], run[q + 1][1] + e, w], [run[q + 1][0], run[q + 1][1] + e, -w], st); }
    g.box(2.2, 0.36, 0, 0.14, 0.12, 1.5, dark);
    for (const wx of [1.42, -1.42]) for (const s of [1, -1]) { g.rodZ(wx, 0.4, s * 0.9, 0.41, 0.36, 10, dark); g.rodZ(wx, 0.4, s * 0.93, 0.22, 0.34, 6, '#7d8290'); }
    M.car = g.build();
    // lamps glow on their own, whatever the light
    g = G3.geo();
    for (const s of [1, -1]) { g.box(2.2, 0.6, s * 0.6, 0.1, 0.13, 0.42, '#fff3c9'); g.box(-2.27, 0.74, s * 0.55, 0.06, 0.12, 0.6, '#ff2445'); }
    M.lamps = g.build();
    g = G3.geo(); g.disc(0, 0, 0, 1, 12, '#000000'); M.shadow = g.build();
    g = G3.geo();
    for (let q = 0; q < 18; q++) { const a0 = q / 18 * TAU, a1 = (q + 1) / 18 * TAU; g._p(0, 0, 0, [1, 1, 1], 1); g._p(Math.cos(a0), 0, Math.sin(a0), [0, 0, 0], 1); g._p(Math.cos(a1), 0, Math.sin(a1), [0, 0, 0], 1); }
    M.blob = g.build();
    g = G3.geo(); g.paint = 1; g.cyl(0, 0, 0, 0.5, 2.4, 6, '#ffffff', 0); M.flame = g.build();
    g = G3.geo(); g.ball(0, 0, 0, 1, '#ffffff', 14); M.dome = g.build();
    M.skid = { buf: null, vao: null, n: 0, gen: -1, data: SK, sent: null };
    M.world = M.road = M.land = M.sea = M.glow = M.flat = null;
  }

  const along = T => (i, off, up, fwd) => { const n = T.n; i = ((i % n) + n) % n; fwd = fwd || 0; return [T.x[i] - T.tz[i] * off + T.tx[i] * fwd, T.y[i] + (up || 0), T.z[i] + T.tx[i] * off + T.tz[i] * fwd]; };
  /* the plain road, for a machine that cannot run the road's own shading */
  function flatRoad(T, th) {
    const g = G3.geo(), P = along(T);
    for (let i = 0; i < T.n; i++) {
      const j = i + 1;
      g.quad(P(i, -HALF), P(i, HALF), P(j, HALF), P(j, -HALF), th.road);
      for (const s of [1, -1]) {
        g.quad(P(i, s * (HALF - 0.75), 0.03), P(i, s * (HALF - 0.4), 0.03), P(j, s * (HALF - 0.4), 0.03), P(j, s * (HALF - 0.75), 0.03), '#d6d6d1');
        g.quad(P(i, s * HALF, 0.04), P(i, s * (HALF + 1.4), 0.1), P(j, s * (HALF + 1.4), 0.1), P(j, s * HALF, 0.04), Math.abs(T.curv[i]) > 0.0038 ? (i & 1 ? th.kerb : '#dbdbdb') : th.verge);
      }
      if (i % 4 < 2) g.quad(P(i, -0.16, 0.03), P(i, 0.16, 0.03), P(j, 0.16, 0.03), P(j, -0.16, 0.03), '#d6d6d1');
    }
    return g.build(M.flat);
  }

  const SIGNS = ['#c8364a', '#2f6fb8', '#e2ad36', '#e8e6df', '#2a9d8f', '#7a4fb8'], CRATES = ['#8a3b2e', '#2f5d8a', '#3c7a52', '#b0762c', '#6a6f7a', '#7a2f4a'];
  function buildWorld(T, th, R) {
    const n = T.n, step = T.step, P = along(T), night = th.lamp >= 1;
    const groundY = (i, off) => { const d = Math.abs(off) - WALL, y = T.y[((i % n) + n) % n]; return d < 18 ? lerp(y, y * 0.45, d / 18) : lerp(y * 0.45, -0.6, Math.min(1, (d - 18) / 34)); };
    const Q = (i, off) => { const k = ((i % n) + n) % n; return [T.x[k] - T.tz[k] * off, groundY(i, off), T.z[k] + T.tx[k] * off]; };
    const bend = new Uint8Array(n + 1);
    for (let i = 0; i <= n; i++) { let m = 0; for (let k = -1; k <= 1; k++) m = Math.max(m, Math.abs(T.curv[((i + k) % n + n) % n])); bend[i] = m > 0.0038 ? 1 : 0; }
    let minR = 1e9, maxR = 0;
    for (let i = 0; i < n; i++) { const r = Math.hypot(T.x[i], T.z[i]); minR = Math.min(minR, r); maxR = Math.max(maxR, r); }

    /* road and kerbs */
    let g = G3.geo();
    const rp = (p, u, s, b) => g._p(p[0], p[1], p[2], [u, s, b], 1);
    const strip = (i, u0, y0, u1, y1) => {
      const j = i + 1, s0 = i * step, s1 = j * step, a = P(i, u0, y0), b = P(i, u1, y1), c = P(j, u1, y1), d = P(j, u0, y0);
      rp(a, u0, s0, bend[i]); rp(b, u1, s0, bend[i]); rp(c, u1, s1, bend[j]); rp(a, u0, s0, bend[i]); rp(c, u1, s1, bend[j]); rp(d, u0, s1, bend[j]);
    };
    for (let i = 0; i < n; i++) { strip(i, -HALF, 0, HALF, 0); strip(i, HALF, 0.04, HALF + 1.4, 0.1); strip(i, -HALF - 1.4, 0.1, -HALF, 0.04); }
    M.road = g.build(M.road);

    /* the land: verges, banks, and the ground they stand on */
    g = G3.geo(); g.jit = 0.025;
    for (let i = 0; i < n; i++) {
      const j = i + 1;
      for (const s of [1, -1]) {
        g.quad(P(i, s * (HALF + 1.4), 0.1), P(i, s * WALL, 0.1), P(j, s * WALL, 0.1), P(j, s * (HALF + 1.4), 0.1), th.verge);
        g.quad(P(i, s * (WALL + 0.5), 1.25), P(j, s * (WALL + 0.5), 1.25), Q(j, s * (WALL + 18)), Q(i, s * (WALL + 18)), th.skirt);
        g.quad(Q(i, s * (WALL + 18)), Q(j, s * (WALL + 18)), Q(j, s * (WALL + 52)), Q(i, s * (WALL + 52)), th.ground);
      }
    }
    g.jit = 0;
    const BINS = 96, shore = new Float32Array(BINS), lag = th.water && minR > 150 ? Math.min(120, minR - 78) : 0;
    if (th.water) {
      // an island: the shore follows the circuit a little way out, and a lagoon lies in the middle
      const raw = new Float32Array(BINS);
      for (let i = 0; i < n; i++) { const b = Math.floor((Math.atan2(T.z[i], T.x[i]) / TAU + 1) % 1 * BINS) % BINS; raw[b] = Math.max(raw[b], Math.hypot(T.x[i], T.z[i])); }
      for (let b = 0; b < BINS; b++) { let m = 0; for (let k = -4; k <= 4; k++) m = Math.max(m, raw[(b + k + BINS) % BINS]); shore[b] = m + 108; }
      for (let pass = 0; pass < 3; pass++) { const old = shore.slice(); for (let b = 0; b < BINS; b++) shore[b] = (old[(b + BINS - 1) % BINS] + old[b] * 2 + old[(b + 1) % BINS]) / 4; }
      const ring = (b, dr, y) => { const a = (b % BINS) / BINS * TAU, r = shore[b % BINS] + dr; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
      const circ = (b, r, y) => { const a = (b % BINS) / BINS * TAU; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
      const w = G3.geo(), wp = (p, t) => w._p(p[0], -1.7, p[2], [t, 0, 0], 1);
      const wq = (a, ta, b, tb, c, tc, d, td) => { wp(a, ta); wp(b, tb); wp(c, tc); wp(a, ta); wp(c, tc); wp(d, td); };
      for (let b = 0; b < BINS; b++) {
        if (lag) {
          g.tri([0, -0.7 - 4.8 * lag / 40, 0], circ(b, lag, -0.7), circ(b + 1, lag, -0.7), th.ground);
          g.quad(circ(b, lag, -0.7), circ(b + 1, lag, -0.7), ring(b + 1, -30, -0.7), ring(b, -30, -0.7), th.ground);
          wp([0, 0, 0], lag / 40); wp(circ(b, lag, 0), 0); wp(circ(b + 1, lag, 0), 0);
        } else g.tri([0, -0.7, 0], ring(b, -30, -0.7), ring(b + 1, -30, -0.7), th.ground);
        g.quad(ring(b, -30, -0.7), ring(b + 1, -30, -0.7), ring(b + 1, 50, -5.5), ring(b, 50, -5.5), th.ground);
        wq(ring(b, -30, 0), 0, ring(b + 1, -30, 0), 0, ring(b + 1, 50, 0), 1, ring(b, 50, 0), 1);
        wq(ring(b, 50, 0), 1, ring(b + 1, 50, 0), 1, circ(b + 1, 3000, 0), 30, circ(b, 3000, 0), 30);
      }
      M.sea = w.build(M.sea);
    } else g.disc(0, -0.7, 0, 3000, 48, th.ground);
    // far country: islands off the coast, mesas across the plain
    g.jit = 0.05;
    if (th.tree === 'palm') for (let k = 0; k < 9; k++) {
      const a = (k + R() * 0.7) / 9 * TAU, r = maxR + 700 + R() * 450, rad = 130 + R() * 150, hgt = 40 + R() * 70, x = Math.cos(a) * r, z = Math.sin(a) * r;
      g.ball(x, -6, z, rad, th.far, 14, hgt);
      for (let q = 0; q < 3; q++) { const f = 0.35 + R() * 0.4, b2 = R() * TAU; g.ball(x + Math.cos(b2) * rad * 0.8, -6, z + Math.sin(b2) * rad * 0.8, rad * f, th.far, 10, hgt * (0.3 + R() * 0.5)); }
    }
    if (th.tree === 'pine') {
      for (let k = 0; k < 20; k++) {
        const a = (k + R() * 0.8) / 20 * TAU, rad = 60 + R() * 110, r = maxR + 110 + rad * 1.7 + R() * 520, hgt = 50 + R() * 110, x = Math.cos(a) * r, z = Math.sin(a) * r;
        g.cyl(x, -0.7, z, rad * 1.7, hgt * 0.4, 9, th.ground, rad * 1.02);
        g.cyl(x, -0.7, z, rad, hgt, 9, th.far, rad * 0.8, th.ground);
        if (R() < 0.5) g.cyl(x + rad * 0.25, hgt - 0.7, z, rad * 0.45, hgt * 0.3, 7, th.far, rad * 0.34, th.ground);
      }
      if (minR > 170) { const rad = Math.min(90, (minR - 70) / 1.6); g.cyl(0, -0.7, 0, rad * 1.6, 16, 9, th.ground, rad); g.cyl(0, -0.7, 0, rad, 46, 9, th.far, rad * 0.8, th.ground); }
    }
    M.land = g.build(M.land);

    /* everything built: walls, arches, stands, trees and signs. Lit things go in a second mesh that ignores the light. */
    g = G3.geo(); g.jit = 0.035;
    const gw = G3.geo();
    for (let i = 0; i < n; i++) {
      const j = i + 1;
      for (const s of [1, -1]) {
        if (night) {
          g.quad(P(i, s * WALL, 0), P(j, s * WALL, 0), P(j, s * WALL, 1.25), P(i, s * WALL, 1.25), bend[i] && (i >> 1) & 1 ? '#4a5470' : th.wall);
          gw.quad(P(i, s * (WALL - 0.02), 0.98), P(j, s * (WALL - 0.02), 0.98), P(j, s * (WALL - 0.02), 1.14), P(i, s * (WALL - 0.02), 1.14), bend[i] ? th.kerb : th.trim);
        } else {
          g.quad(P(i, s * WALL, 0), P(j, s * WALL, 0), P(j, s * WALL, 0.95), P(i, s * WALL, 0.95), bend[i] ? ((i >> 1) & 1 ? th.trim : '#e4e4e8') : th.wall);
          g.quad(P(i, s * WALL, 0.95), P(j, s * WALL, 0.95), P(j, s * WALL, 1.25), P(i, s * WALL, 1.25), bend[i] ? '#e4e4e8' : th.trim);
        }
        g.quad(P(i, s * WALL, 1.25), P(j, s * WALL, 1.25), P(j, s * (WALL + 0.5), 1.25), P(i, s * (WALL + 0.5), 1.25), night ? '#2c3344' : '#a9adb6');
      }
    }
    const arch = (i, col, tall) => {
      for (const s of [1, -1]) { const b = P(i, s * (WALL + 0.25)); g.cyl(b[0], b[1], b[2], 0.4, tall, 6, '#5d6270'); }
      const a0 = P(i, -(WALL + 0.25), tall), a1 = P(i, WALL + 0.25, tall), b0 = P(i, -(WALL + 0.25), tall - 1.6), b1 = P(i, WALL + 0.25, tall - 1.6);
      const c0 = P(i, -(WALL + 0.25), tall, 0.8), c1 = P(i, WALL + 0.25, tall, 0.8), f0_ = P(i, -(WALL + 0.25), tall, -0.06), f1_ = P(i, WALL + 0.25, tall, -0.06);
      g.quad(a0, a1, b1, b0, col); g.quad(a0, a1, c1, c0, '#5d6270'); g.quad(c0, c1, P(i, WALL + 0.25, tall - 1.6, 0.8), P(i, -(WALL + 0.25), tall - 1.6, 0.8), '#4a4e5a');
      for (let k = 0; k < 5; k++) { const f0 = 0.1 + k * 0.17, f1 = f0 + 0.09; const L = (p, q, f, dy) => [lerp(p[0], q[0], f), p[1] + dy, lerp(p[2], q[2], f)]; gw.quad(L(f0_, f1_, f0, -0.4), L(f0_, f1_, f1, -0.4), L(f0_, f1_, f1, -1.2), L(f0_, f1_, f0, -1.2), '#f4f1ff'); }
    };
    arch(2, C.me, 8.5);
    for (let i = Math.floor(n / 4); i < n - 20; i += Math.floor(n / 4)) arch(i, th.trim, 7.5);
    // grandstand beside the grid, under a canopy
    { const b = Q(8, WALL + 9), a = Math.atan2(T.tz[8], T.tx[8]);
      g.at(b[0], b[1], b[2], a, 1);
      g.box(0, -7.5, 4, 46, 16, 12.5, '#6a6f7a');
      for (let k = 0; k < 4; k++) { g.box(0, 1 + k * 1.1, k * 2.6, 44, 1.1, 2.6, k & 1 ? '#7f8593' : '#9aa0ac'); for (let q = -9; q <= 9; q++) g.box(q * 2.2 + (k & 1), 1.95 + k * 1.1, k * 2.6, 0.8, 0.9, 0.8, PAINT[(q * 3 + 40 + k * 5) % PAINT.length]); }
      for (const q of [-21, -7, 7, 21]) g.box(q, 5, 9.6, 0.5, 10, 0.5, '#5d6270');
      g.quad([-23, 10, 9.9], [23, 10, 9.9], [23, 8.6, -2.5], [-23, 8.6, -2.5], '#d9dbe0'); g.box(0, 8.4, -2.5, 46, 0.5, 0.3, th.trim);
      g.at(0, 0, 0, 0, 1); }
    // hoardings on the straights
    for (let i = 20; i < n - 6; i += 7) {
      if (bend[i] || bend[i + 2] || bend[i - 2] || R() < 0.35) continue;
      const s = R() < 0.5 ? 1 : -1, b = P(i, s * (WALL + 2.2)), col = SIGNS[Math.floor(R() * SIGNS.length)], pale = col === '#e8e6df';
      const m = night ? gw : g;
      m.at(b[0], b[1] + 1.25, b[2], Math.atan2(T.tz[i], T.tx[i]), 1);
      m.box(0, 1.9, 0, 9, 2.2, 0.25, col); m.box(0, 1.9, -s * 0.16, 6.4, 0.5, 0.06, pale ? '#c8364a' : '#f4f1ea'); m.box(-3.4, 1.9, -s * 0.16, 0.9, 1.2, 0.06, pale ? '#2f6fb8' : '#f4f1ea');
      m.at(0, 0, 0, 0, 1);
      g.at(b[0], b[1] + 1.25, b[2], Math.atan2(T.tz[i], T.tx[i]), 1); for (const q of [-3.6, 3.6]) g.box(q, 0.4, s * 0.2, 0.25, 0.8, 0.25, '#5d6270'); g.at(0, 0, 0, 0, 1);
    }
    // scenery on the banks
    const LEAF = ['#2c7239', '#378544', '#256236'];
    const palm = () => {
      const hgt = 6.5 + R() * 4.5, lean = (R() - 0.5) * 3.4;
      for (let q = 0; q < 4; q++) {
        const f0 = q / 4, f1 = (q + 1) / 4, x0 = lean * f0 * f0, x1 = lean * f1 * f1, y0 = hgt * f0, y1 = hgt * f1, w0 = 0.32 - f0 * 0.14, w1 = 0.32 - f1 * 0.14;
        g.quad([x0 - w0, y0, 0], [x0 + w0, y0, 0], [x1 + w1, y1, 0], [x1 - w1, y1, 0], q & 1 ? '#7d6240' : '#8a6c46'); g.quad([x0, y0, -w0], [x0, y0, w0], [x1, y1, w1], [x1, y1, -w1], q & 1 ? '#6b5436' : '#75593a');
      }
      for (let q = 0; q < 8; q++) {
        const a = q / 8 * TAU + R() * 0.4, ca = Math.cos(a), sa = Math.sin(a), len = 3.3 + R() * 1.2, wd = 0.8, up = 0.5 + R() * 0.5;
        const base = [lean, hgt, 0], tip = [lean + ca * len, hgt - 1.3 + up * 0.5, sa * len], mx = lean + ca * len * 0.5, mz = sa * len * 0.5;
        g.tri(base, [mx - sa * wd, hgt + up - 0.25, mz + ca * wd], tip, LEAF[q % 3]); g.tri(base, tip, [mx + sa * wd, hgt + up - 0.25, mz - ca * wd], LEAF[(q + 1) % 3]);
        g.tri(base, [mx, hgt + up + 0.1, mz], tip, LEAF[(q + 2) % 3]);
      }
      g.ball(lean, hgt - 0.15, 0, 0.42, '#5a4a2c', 5);
    };
    const pine = () => {
      const k = 0.8 + R() * 0.7, c0 = R() < 0.3 ? '#3d6a3c' : '#2c5f3f';
      g.cyl(0, 0, 0, 0.32, 1.8, 5, '#553622');
      g.cyl(0, 1.3, 0, 2.4 * k, 3.6, 7, c0, 0); g.cyl(0, 3.3, 0, 1.8 * k, 3.2, 7, '#356f48', 0); g.cyl(0, 5.2, 0, 1.15 * k, 2.8, 6, '#40804f', 0);
    };
    const tower = () => {
      const hgt = 10 + R() * 30, w = 5 + R() * 6, d = 5 + R() * 6;
      g.box(0, hgt / 2, 0, w, hgt, d, ['#1a2744', '#20304f', '#16213a'][Math.floor(R() * 3)]);
      const lit = ['#7df9ff', '#ffd166', '#ff8fb0', '#cfe0ff'][Math.floor(R() * 4)];
      for (let q = 1; q < hgt / 3 - 0.5; q++) if (R() < 0.75) gw.box(0, q * 3, 0, w + 0.12, 0.7, d + 0.12, lit);
      g.box(0, hgt + 0.6, 0, w * 0.5, 1.2, d * 0.5, '#2a3856'); gw.box(0, hgt + 1.5, 0, 0.35, 0.35, 0.35, '#ff3d4e');
    };
    const stack = () => {
      const rows = 1 + Math.floor(R() * 3);
      for (let q = 0; q < rows; q++) for (let h = 0, hh = 1 + Math.floor(R() * 3); h < hh; h++) g.box(0, 1.3 + h * 2.6, q * 2.6, 6.1, 2.5, 2.44, CRATES[Math.floor(R() * CRATES.length)]);
    };
    const count = th.tree === 'tower' ? 130 : 330;
    for (let k = 0; k < count; k++) {
      const i = Math.floor(R() * n), s = R() < 0.5 ? 1 : -1, off = s * (WALL + 4 + R() * 44), b = Q(i, off), a = R() * TAU, sc = 0.8 + R() * 0.7;
      g.at(b[0], b[1] - 0.2, b[2], a, sc); gw.at(b[0], b[1] - 0.2, b[2], a, sc);
      if (th.tree === 'palm') { if (R() < 0.72) palm(); else g.ball(0, 0.5, 0, 1.1 + R() * 0.9, LEAF[k % 3], 6, 0.8 + R() * 0.4); }
      else if (th.tree === 'pine') { if (R() < 0.7) pine(); else g.ball(0, 0.2, 0, 0.9 + R() * 1.6, R() < 0.5 ? '#8a5a44' : '#7a4a3a', 5, 0.7 + R()); }
      else if (R() < 0.45) tower(); else stack();
    }
    g.at(0, 0, 0, 0, 1); gw.at(0, 0, 0, 0, 1);
    // craft out on the water, and the city across it
    if (th.tree === 'palm') for (let k = 0; k < 9; k++) {
      const a = R() * TAU, r = maxR + 190 + R() * 260;
      g.at(Math.cos(a) * r, -1.7, Math.sin(a) * r, R() * TAU, 1.5 + R());
      g.box(0, 0.4, 0, 5.4, 0.9, 1.7, '#f1eee6', 0.8); g.tri([0.5, 0.8, 0], [0.5, 8.4, 0], [-2.4, 1.3, 0], '#ffffff'); g.tri([0.8, 0.9, 0], [0.8, 7, 0], [2.7, 1.1, 0], k % 3 ? '#f4ead6' : '#e2574c');
      g.at(0, 0, 0, 0, 1);
    }
    if (th.tree === 'tower') for (let k = 0; k < 70; k++) {
      const a = R() * TAU, r = maxR + 300 + R() * 520, w = 26 + R() * 40, hgt = 50 + R() * R() * 260, x = Math.cos(a) * r, z = Math.sin(a) * r;
      g.box(x, hgt / 2 - 2, z, w, hgt, w, ['#0e1730', '#121d3a', '#0b1328'][k % 3]);
      const lit = ['#7df9ff', '#ffd166', '#ff8fb0', '#cfe0ff', '#9f8cff'][Math.floor(R() * 5)];
      for (let q = 1; q < hgt / 9; q++) if (R() < 0.6) gw.box(x, q * 9, z, w + 0.5, 2.4, w + 0.5, lit);
      gw.box(x, hgt, z, 2, 2, 2, '#ff3d4e');
    }
    // lamp posts on the outside of the loop, evenly spaced so the road can light itself beneath them
    const lamps = Math.max(8, Math.floor(n / 14)), gap = T.L / lamps;
    for (let k = 0; k < lamps; k++) {
      const i = Math.round((k + 0.5) * gap / step), b = P(i, -(WALL + 1));
      g.cyl(b[0], b[1], b[2], 0.14, 6.6, 4, '#5d6270');
      const t = P(i, -(WALL - 0.6), 6.55); g.quad(P(i, -(WALL + 1), 6.6, -0.08), P(i, -(WALL + 1), 6.6, 0.08), P(i, -(WALL - 0.6), 6.6, 0.08), P(i, -(WALL - 0.6), 6.6, -0.08), '#5d6270');
      (th.lamp > 0 ? gw : g).box(t[0], t[1] - 0.12, t[2], 0.9, 0.22, 0.9, th.lamp > 0 ? '#ffe2b0' : '#e8e6df');
    }
    T.lampGap = gap;
    M.world = g.build(M.world); M.glow = gw.build(M.glow); M.flat = null; M.flatFor = null;
  }

  function create() {
    if (G3.ok && !M) buildMeshes();
    const pops = new AG.Popups(), banner = new AG.Banner(), parts = new AG.Particles3(300);
    parts.puffs = true;
    const g = {
      score: 0, over: false, race: 0, t: 0, phase: 'grid', phaseT: 0, theme: THEMES[0], T: null, seed: Math.floor(rand(1, 99999)),
      s: 0, lat: 0, v: 0, steer: 0, slip: 0, drift: 0, charge: 0, boost: 0, lap: 0, dist: 0, pos: 8, place: 8, raceT: 0, scrape: 0, bumpT: 0, loose: 0,
      cars: [], camA: 0, camX: 0, camY: 0, camZ: 0, wins: 0, best: 8, fin: false, overtakes: 0, mini: null, count: 3, skidT: 0
    };
    const HEAD = new Float32Array(4), RU = { uHead: HEAD }, LU = {}, WU = {}, SU = {};
    const RO = { u: RU }, LO = { u: LU }, WO = { u: WU, soft: true }, SO = { u: SU }, BO = { alpha: 0.62, soft: true }, GLOW = { emis: 1 }, SKID = { alpha: 0.5, emis: 1, nodepth: true };
    const wheel = [[0, 0, 0, false], [0, 0, 0, false]];
    let skI = 0, skN = 0, skQ = 0, res = 1, slow = 0, quick = 0, lastDraw = 0, raises = 2;
    const PT = { x: 0, y: 0, s: 0, vis: false }, eye = [0, 0, 0], tgt = [0, 0, 0], O = { x: 0, y: 0, z: 0, a: 0, pitch: 0, curv: 0 };

    /* world position, heading and slope at distance s along the track and lat metres right of the centre line */
    function at(s, lat, o) {
      const T = g.T, f0 = (((s % T.L) + T.L) % T.L) / T.step, i = Math.floor(f0) % T.n, j = (i + 1) % T.n, f = f0 - Math.floor(f0);
      const tx = lerp(T.tx[i], T.tx[j], f), tz = lerp(T.tz[i], T.tz[j], f), l = Math.hypot(tx, tz) || 1;
      o.x = lerp(T.x[i], T.x[j], f) - tz / l * lat; o.z = lerp(T.z[i], T.z[j], f) + tx / l * lat; o.y = lerp(T.y[i], T.y[j], f);
      o.a = Math.atan2(tz, tx); o.pitch = Math.atan2(T.y[j] - T.y[i], T.step); o.curv = lerp(T.curv[i], T.curv[j], f);
      return o;
    }
    const curvAt = s => { const T = g.T; return T.curv[Math.floor((((s % T.L) + T.L) % T.L) / T.step) % T.n]; };

    function startRace() {
      g.race++;
      g.theme = THEMES[(g.race - 1) % THEMES.length];
      const R = AG.u.rng(g.seed + g.race * 977);
      g.T = buildTrack(g.seed + g.race * 977);
      if (G3.ok) buildWorld(g.T, g.theme, R);
      g.s = 0; g.lat = 2.5; g.v = 0; g.steer = 0; g.slip = 0; g.drift = 0; g.charge = 0; g.boost = 0; g.lap = 0; g.dist = 0; g.raceT = 0; g.pos = RIVALS + 1; g.count = 3;
      g.cars.length = 0;
      for (let k = 0; k < RIVALS; k++) {
        const pace = 0.91 + (k / (RIVALS - 1)) * 0.09 + Math.min(0.06, (g.race - 1) * 0.012);
        g.cars.push({ s: 14 + k * 9, lat: k & 1 ? 2.6 : -2.6, v: 0, lap: 0, dist: 14 + k * 9, pace, col: PAINT[k], line: (R() - 0.5) * 3, steer: 0, hitT: 0, wob: R() * TAU });
      }
      at(0, 0, O); g.camA = O.a; g.camX = O.x - Math.cos(O.a) * 12; g.camZ = O.z - Math.sin(O.a) * 12; g.camY = O.y + 5;
      // chart of the circuit for the corner of the screen
      const T = g.T; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = 0; i < T.n; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); }
      const k = 230 / Math.max(x1 - x0, z1 - z0);
      g.mini = { k, x0, z0, w: (x1 - x0) * k, h: (z1 - z0) * k };
      const th = g.theme;
      skI = skN = 0; wheel[0][3] = wheel[1][3] = false; if (M) M.skid.n = 0;
      Object.assign(RU, { uShade: th.shade, uRoad: th.road, uVerge: th.verge, uKerb: th.kerb, uLampCol: th.lampCol, uLampGap: g.T.lampGap || 56, uLamp: th.lamp, uWet: th.wet, uHeadI: th.head });
      Object.assign(LU, { uShade: th.shade, uSand: th.sand, uRock: th.rock, uStripe: th.stripe, uSea: th.water });
      Object.assign(WU, { uDeep: th.deep, uShallow: th.shallow, uTop: th.mid });
      Object.assign(SU, { uTop: th.top, uMid: th.mid, uHor: th.hor, uCloud: th.cloud, uCloudSh: th.cloudSh, uCloudAmt: th.cloudAmt, uStars: th.stars });
      g.phase = 'grid'; g.phaseT = 0;
      banner.show('RACE ' + g.race, th.name + ' \u00b7 ' + LAPS + ' laps \u00b7 finish in the top three', C.me, 2.4);
    }

    function addScore(n, label, col) { g.score += n; if (label) pops.add(W / 2, H * 0.6, label + ' +' + AG.u.fmt(n), col || '#fff', 40); }

    /* rubber laid behind the rear wheels while the car slides or brakes hard */
    function put(x, y, z) { SK[skQ] = x; SK[skQ + 1] = y; SK[skQ + 2] = z; SK[skQ + 3] = 0.02; SK[skQ + 4] = 0.02; SK[skQ + 5] = 0.024; SK[skQ + 6] = 0; skQ += 7; }
    function skid(on) {
      at(g.s, g.lat, O);
      const a = O.a + g.slip, ca = Math.cos(a), sa = Math.sin(a);
      for (let k = 0; k < 2; k++) {
        const w = wheel[k], sd = k ? 0.9 : -0.9, x = O.x - ca * 1.42 - sa * sd, z = O.z - sa * 1.42 + ca * sd, y = O.y + 0.045;
        if (on && w[3]) {
          const dx = x - w[0], dz = z - w[2], l = Math.hypot(dx, dz);
          if (l < 0.7) continue;
          if (l < 7) {
            const px = -dz / l * 0.17, pz = dx / l * 0.17;
            skQ = skI * 42;
            put(w[0] - px, w[1], w[2] - pz); put(w[0] + px, w[1], w[2] + pz); put(x + px, y, z + pz);
            put(w[0] - px, w[1], w[2] - pz); put(x + px, y, z + pz); put(x - px, y, z - pz);
            skI = (skI + 1) % SKN; skN = Math.min(SKN, skN + 1); M.skid.n = skN * 6; M.skid.sent = null;
          }
        }
        w[0] = x; w[1] = y; w[2] = z; w[3] = on;
      }
    }

    /* ---------- update ---------- */
    function update(dt, ctl) {
      g.t += dt; g.phaseT += dt;
      pops.update(dt); banner.update(dt); parts.update(dt);
      const T = g.T;

      if (g.phase === 'grid') {
        const left = 3.4 - g.phaseT, c = Math.ceil(left - 0.4);
        if (c < g.count && c >= 0) { g.count = c; if (c > 0) sfx.tick(700); }
        AG.audio.engine(ctl.fire ? 0.35 + Math.sin(g.t * 20) * 0.05 : 0.08, ctl.fire ? 1 : 0);
        if (left <= 0.4) { g.phase = 'race'; g.phaseT = 0; sfx.start(); AG.input.rumble(0.5, 0.7, 200); }
      }
      const racing = g.phase === 'race';
      const sp = g.v / VMAX;

      /* ---- the player's car ---- */
      g.steer = damp(g.steer, racing ? ctl.mx : 0, 9, dt);
      const curv = curvAt(g.s + 2);
      if (racing) {
        g.raceT += dt;
        const drifting = g.drift !== 0;
        // start a slide: brake tap while turning hard at speed
        if (!drifting && ctl.altHit && Math.abs(ctl.mx) > 0.45 && g.v > 28) { g.drift = Math.sign(ctl.mx); g.charge = 0; g.loose = 0; sfx.skid(); AG.input.rumble(0.3, 0.6, 160); }
        const vmax = VMAX + (g.boost > 0 ? 13 : 0);
        if (ctl.alt && !drifting) g.v -= 58 * dt;
        else if (ctl.fire) g.v += (g.boost > 0 ? 34 : 23) * Math.max(0, 1 - (g.v / vmax) * (g.v / vmax)) * dt + (g.v < vmax ? 2 * dt : 0);
        else g.v -= 9 * dt;
        if (g.v > vmax) g.v = damp(g.v, vmax, 2, dt);
        const authority = grip(g.v) * (drifting ? 1.5 : 1);
        g.lat += g.steer * authority * dt * Math.min(1, g.v / 12);
        g.lat -= curv * g.v * g.v * CENT * (drifting ? 0.6 : 1) * dt;
        if (drifting) {
          g.charge += dt * (0.5 + 0.5 * Math.abs(g.steer));
          g.v -= 3.5 * dt;
          g.loose = Math.sign(g.steer) !== g.drift || Math.abs(ctl.mx) < 0.2 ? g.loose + dt : 0;
          g.skidT -= dt;
          if (g.skidT <= 0) { g.skidT = 0.11; sfx.skid(); AG.input.rumble(0.12, 0.3, 90); }
          if (g.loose > 0.16 || g.v < 20) {
            if (g.charge > 0.55 && g.v >= 20) { g.boost = Math.min(2.2, 0.5 + g.charge * 0.8); addScore(Math.round(g.charge * 30) * 10, 'DRIFT', C.gold); sfx.power(); AG.input.rumble(0.6, 0.8, 260); fx.flash(C.gold, 0.12); }
            g.drift = 0; g.charge = 0;
          }
        }
        g.boost = Math.max(0, g.boost - dt);
      } else { g.v = damp(g.v, g.phase === 'done' ? 22 : 0, 1.2, dt); g.drift = 0; if (g.phase === 'done') g.lat = damp(g.lat, 0, 1, dt); }
      // grass slows, the wall scrapes
      const off = Math.abs(g.lat) > HALF + 0.7;
      if (off && g.v > 30) { g.v -= 34 * dt; if (chance(dt * 30)) { at(g.s, g.lat, O); parts.add({ x: O.x, y: O.y + 0.3, z: O.z, vx: rand(-3, 3), vy: rand(2, 5), vz: rand(-3, 3), color: g.theme.verge, life: 0.5, size: 0.3, g: -14 }); AG.input.rumble(0.25, 0.4, 70); } }
      const lim = WALL - 1.15;
      if (Math.abs(g.lat) > lim) {
        g.lat = Math.sign(g.lat) * lim;
        if (g.v > 12) {
          g.v -= (26 + g.v * 0.5) * dt; g.scrape -= dt;
          if (g.scrape <= 0) { g.scrape = 0.12; sfx.bump(); AG.input.rumble(0.7, 0.5, 130); fx.shake(0.16); at(g.s, g.lat, O); parts.burst(O.x, O.y + 0.6, O.z, C.gold, 8, 9, { life: 0.35, size: 0.22, add: true, hard: true }); }
          if (g.drift) { g.drift = 0; g.charge = 0; }
        }
      }
      g.v = clamp(g.v, 0, VMAX + 14);
      const adv = g.v * dt / clamp(1 - g.lat * curv, 0.8, 1.25);
      g.s += adv; g.dist += adv;
      if (racing) g.score += adv * 0.45;
      const slipT = g.drift ? g.drift * (0.42 + 0.14 * Math.abs(g.steer)) : g.steer * 0.1 * sp;
      g.slip = damp(g.slip, slipT, g.drift ? 7 : 5, dt);
      AG.audio.engine(g.phase === 'grid' ? 0.2 : clamp(sp, 0, 1.15), racing && ctl.fire ? 1 : 0);
      if (M) skid(g.drift !== 0 || (racing && ctl.alt && g.v > 26 && !off));
      // tyre smoke and boost flame
      if ((g.drift || (off && g.v > 25)) && chance(dt * 40)) {
        at(g.s - 1.6, g.lat, O);
        parts.add({ x: O.x + rand(-0.9, 0.9), y: O.y + 0.3, z: O.z + rand(-0.9, 0.9), vy: rand(0.5, 1.5), color: off ? g.theme.verge : '#e9e9f2', life: 0.7, size: 0.5, grow: 1.6, alpha: 0.35, drag: 0.6 });
      }

      if (racing && g.s >= T.L) {
        g.s -= T.L; g.lap++;
        if (g.lap >= LAPS) {
          g.phase = 'done'; g.phaseT = 0; g.place = g.pos; g.best = Math.min(g.best, g.place); g.fin = true;
          const prize = PRIZE[g.place - 1] * g.race, bonus = Math.max(0, Math.round((150 - g.raceT) * 20)) * 5;
          g.score += prize + bonus;
          if (g.place <= 3) { g.wins++; sfx.clear(); fx.flash(C.gold, 0.3); AG.input.rumble(0.7, 0.9, 500); banner.show(g.place === 1 ? 'VICTORY' : 'FINISHED ' + PLACE[g.place - 1].toUpperCase(), 'Prize +' + AG.u.fmt(prize + bonus) + ' \u00b7 next circuit coming up', C.gold, 3.2); }
          else { sfx.over(); banner.show('FINISHED ' + PLACE[g.place - 1].toUpperCase(), 'Only the top three go through', C.me, 3.2); }
        } else { sfx.extra(); banner.show(g.lap === LAPS - 1 ? 'FINAL LAP' : 'LAP ' + (g.lap + 1), '', C.cyan, 1.5); }
      }
      if (g.phase === 'done' && g.phaseT > 3.4) { if (g.place <= 3) startRace(); else g.over = true; }
      if (racing && g.raceT > 300) { g.over = true; }

      /* ---- rivals ---- */
      let ahead = 0;
      g.bumpT -= dt;
      for (const r of g.cars) {
        r.hitT = Math.max(0, r.hitT - dt);
        if (g.phase !== 'grid') {
          const c0 = curvAt(r.s + 4), c1 = curvAt(r.s + 30), cm = Math.max(Math.abs(c0), Math.abs(c1));
          let gap = r.dist - g.dist;
          let target = VMAX * r.pace * clamp(1 - cm * 11, 0.8, 1);
          if (gap > 140) target *= 0.94; else if (gap < -140) target *= 1.05;
          r.v = damp(r.v, target, r.v < target ? 0.55 : 1.6, dt);
          let line = clamp(c1 * 420, -4, 4) + r.line + Math.sin(g.t * 0.4 + r.wob) * 0.6;
          // do not turn in on the player when side by side
          if (Math.abs(gap) < 7 && Math.abs(r.lat - g.lat) < 3.2) line = r.lat + Math.sign(r.lat - g.lat || 1) * 2.5;
          const prev = r.lat;
          r.lat = clamp(damp(r.lat, line, 1.1, dt), -HALF + 1.2, HALF - 1.2);
          r.steer = damp(r.steer, clamp((r.lat - prev) / dt * 0.12, -1, 1), 6, dt);
          const adv2 = r.v * dt;
          r.s += adv2; r.dist += adv2;
          if (r.s >= T.L) { r.s -= T.L; r.lap++; }
          // contact with the player
          gap = r.dist - g.dist;
          if (Math.abs(gap) < 4.5 && Math.abs(r.lat - g.lat) < 2.05 && g.bumpT <= 0) {
            g.bumpT = 0.35; r.hitT = 0.3;
            const side = Math.sign(g.lat - r.lat || 1);
            if (gap > 0 && g.v > r.v) { g.v = Math.max(r.v * 0.9, g.v - 9); r.v += 3; }
            else if (gap <= 0 && r.v > g.v) { r.v = Math.max(g.v * 0.9, r.v - 6); g.v += 2; }
            g.lat += side * 0.7; r.lat -= side * 0.5;
            sfx.bump(); fx.shake(0.25); AG.input.rumble(0.8, 0.5, 180);
            at(g.s, (g.lat + r.lat) / 2, O); parts.burst(O.x, O.y + 0.7, O.z, C.gold, 8, 8, { life: 0.3, size: 0.2, add: true, hard: true });
          }
        }
        if (r.dist > g.dist) ahead++;
      }
      const pos = ahead + 1;
      if (racing && pos < g.pos && g.raceT > 1) { g.overtakes++; addScore(300, pos === 1 ? 'INTO THE LEAD' : 'UP TO ' + PLACE[pos - 1].toUpperCase(), C.cyan); sfx.pickup(); AG.input.rumble(0.2, 0.5, 100); }
      if (g.phase !== 'done') g.pos = pos;

      // chase camera swings with the track, a touch slower than the car
      at(g.s, g.lat, O);
      let da = (O.a + g.slip * 0.25) - g.camA; da = Math.atan2(Math.sin(da), Math.cos(da));
      g.camA += da * (1 - Math.exp(-5.5 * dt));
      const back = 9.2 - sp * 1.2 + (g.boost > 0 ? 1.4 : 0);
      g.camX = O.x - Math.cos(g.camA) * back; g.camZ = O.z - Math.sin(g.camA) * back;
      g.camY = damp(g.camY, O.y + 3.5, 8, dt);
    }

    /* ---------- drawing ---------- */
    const TINT = { tint: '#fff', emis: 0, spec: 0.5 }, SH = { alpha: 0.34, emis: 1 }, FL = { tint: '#ffd166', emis: 1, add: true, alpha: 0.9 };
    function drawCar(s, lat, slip, steer, col, hit) {
      at(s, lat, O);
      const yaw = O.a + slip;
      if (!G3.drawWith(BLOB, M.blob, G3.at(O.x, O.y + 0.06, O.z, yaw, O.pitch, 0, 3.4, 1, 1.95), BO)) G3.draw(M.shadow, G3.at(O.x, O.y + 0.07, O.z, yaw, O.pitch, 0, 2.7, 1, 1.35), SH);
      TINT.tint = col; TINT.emis = hit ? 0.6 : 0;
      const m = G3.at(O.x, O.y + 0.05, O.z, yaw, O.pitch, clamp(steer * 0.07 + slip * 0.12, -0.14, 0.14), 1);
      G3.draw(M.car, m, TINT); G3.draw(M.lamps, m, GLOW);
    }
    function draw(c) {
      const th = g.theme, sp = g.v / VMAX;
      if (!G3.ok) { G3.unavailable(c); return; }
      at(g.s, g.lat, O);
      const px = O.x, py = O.y, pz = O.z, pa = O.a + g.slip;
      eye[0] = g.camX; eye[1] = g.camY + (g.phase === 'grid' ? Math.max(0, 2.4 - g.phaseT) * 2 : 0); eye[2] = g.camZ;
      tgt[0] = px + Math.cos(g.camA) * 9; tgt[1] = py + 1.2; tgt[2] = pz + Math.sin(g.camA) * 9;
      // if the frames are coming slowly, draw the scene a little smaller and let the screen scale it up
      const now = performance.now(), ft = now - lastDraw; lastDraw = now;
      if (ft < 250 && !navigator.webdriver) {
        if (ft > 21) { slow++; quick = 0; } else { quick++; if (slow > 0 && quick % 4 === 0) slow--; }
        if (slow > 45 && res > 0.5) { res -= 0.125; slow = 0; }
        else if (quick > 900 && res < 1 && raises > 0) { res += 0.125; quick = 0; raises--; }
      }
      const okGl = G3.begin({ eye, target: tgt, fov: 60 + sp * 9 + (g.boost > 0 ? 6 : 0), near: 0.7, far: 3300, sun: th.sun, sunCol: th.sunCol, amb: th.amb, sky: th.skyl, fog: th.fog, fogNear: th.fogNear, fogFar: th.fogFar, time: g.t, res });
      c.fillStyle = th.fog; c.fillRect(0, 0, W, H);
      if (!okGl) return;
      if (!G3.drawWith(SKY, M.dome, G3.at(eye[0], eye[1], eye[2], 0, 0, 0, 3000), SO)) {
        // a plain painted sky, lined up with the horizon
        G3.project(eye[0] + Math.cos(g.camA) * 4000, 0, eye[2] + Math.sin(g.camA) * 4000, PT);
        const hy = clamp(PT.vis ? PT.y : H * 0.45, 120, H - 200), sky = c.createLinearGradient(0, 0, 0, hy);
        sky.addColorStop(0, th.top); sky.addColorStop(0.6, th.mid); sky.addColorStop(1, th.hor);
        c.fillStyle = sky; c.fillRect(0, 0, W, hy + 2);
      }
      if (!G3.drawWith(LAND, M.land, null, LO)) G3.draw(M.land, null);
      HEAD[0] = px + Math.cos(pa) * 1.6; HEAD[1] = pz + Math.sin(pa) * 1.6; HEAD[2] = Math.cos(pa); HEAD[3] = Math.sin(pa);
      if (!G3.drawWith(ROAD, M.road, null, RO)) { if (M.flatFor !== g.T) { M.flat = flatRoad(g.T, th); M.flatFor = g.T; } G3.draw(M.flat, null); }
      G3.draw(M.world, null);
      G3.draw(M.glow, null, GLOW);
      if (th.water) G3.drawWith(SEA, M.sea, null, WO);
      G3.draw(M.skid, null, SKID);
      for (const r of g.cars) drawCar(r.s, r.lat, r.steer * 0.1, r.steer, r.col, r.hitT > 0.15);
      drawCar(g.s, g.lat, g.slip, g.steer, C.me, false);
      if (g.boost > 0) {
        at(g.s, g.lat, O);
        for (const s of [1, -1]) {
          const bx = O.x - Math.cos(O.a + g.slip) * 2.2 - Math.sin(O.a + g.slip) * s * 0.55, bz = O.z - Math.sin(O.a + g.slip) * 2.2 + Math.cos(O.a + g.slip) * s * 0.55;
          G3.draw(M.flame, G3.at(bx, O.y + 0.5, bz, O.a + g.slip, Math.PI / 2, 0, 0.5, 0.7 + Math.sin(g.t * 60 + s) * 0.25, 0.5), FL);
        }
      }
      G3.blit(c);
      parts.draw(c);
      // speed streaks while boosting
      if (g.boost > 0 && !AG.demo) {
        c.globalAlpha = 0.35; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath();
        for (let k = 0; k < 14; k++) { const a = (k * 0.449 + g.t * 0.9) % TAU, r0 = 520 + ((g.t * 1100 + k * 173) % 360); c.moveTo(W / 2 + Math.cos(a) * r0 * 1.5, H / 2 + Math.sin(a) * r0 * 0.8); c.lineTo(W / 2 + Math.cos(a) * (r0 + 110) * 1.5, H / 2 + Math.sin(a) * (r0 + 110) * 0.8); }
        c.stroke(); c.globalAlpha = 1;
      }
      pops.draw(c);
      if (AG.demo) return;

      const band = c.createLinearGradient(0, 0, 0, 170); band.addColorStop(0, 'rgba(5,3,15,0.6)'); band.addColorStop(1, 'rgba(5,3,15,0)');
      c.fillStyle = band; c.fillRect(0, 0, W, 170);
      AG.hud(c, { score: g.score, best: AG.scores.get('apex'), lives: 0, label: 'RACE ' + g.race + ' \u00b7 LAP ' + Math.min(LAPS, g.lap + 1) + ' / ' + LAPS, sub: th.name.toUpperCase(), accent: C.me });
      // position, large, under the best score
      c.fillStyle = 'rgba(5,3,15,0.6)'; c.fillRect(W - 330, 104, 290, 130);
      gfx.text(c, PLACE[g.pos - 1], W - 180, 172, 96, g.pos <= 3 ? C.gold : '#fff', 'right', 'display');
      gfx.text(c, '/ ' + (RIVALS + 1), W - 70, 186, 40, '#fff', 'right', 'ui', 700);
      // speed and slide meter
      c.fillStyle = 'rgba(5,3,15,0.62)'; c.fillRect(W - 500, H - 176, 460, 158);
      gfx.text(c, String(Math.round(g.v * 4.4)), W - 190, H - 118, 84, g.boost > 0 ? C.gold : '#fff', 'right', 'display');
      gfx.text(c, 'KM/H', W - 70, H - 104, 28, C.gold, 'right', 'ui', 700);
      gfx.text(c, g.boost > 0 ? 'BOOST' : 'SLIDE', W - 470, H - 48, 24, C.gold, 'left', 'ui', 700);
      c.globalAlpha = 0.3; c.fillStyle = '#fff'; c.fillRect(W - 370, H - 56, 300, 16);
      c.globalAlpha = 1; c.fillStyle = g.boost > 0 ? C.gold : g.charge > 0.55 ? C.cyan : '#fff';
      c.fillRect(W - 370, H - 56, 300 * clamp(g.boost > 0 ? g.boost / 2.2 : g.charge / 2.1, 0, 1), 16);
      // circuit chart
      const m = g.mini, T = g.T, ox = 64, oy = H - 44 - m.h;
      c.fillStyle = 'rgba(5,3,15,0.6)'; c.fillRect(ox - 20, oy - 20, m.w + 40, m.h + 40);
      c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 6; c.lineJoin = 'round'; c.beginPath();
      for (let i = 0; i < T.n; i += 3) { const x = ox + (T.x[i] - m.x0) * m.k, y = oy + (T.z[i] - m.z0) * m.k; if (i) c.lineTo(x, y); else c.moveTo(x, y); }
      c.closePath(); c.stroke();
      const dot = (s, col, r) => { at(s, 0, O); c.fillStyle = col; c.beginPath(); c.arc(ox + (O.x - m.x0) * m.k, oy + (O.z - m.z0) * m.k, r, 0, TAU); c.fill(); };
      for (const r of g.cars) dot(r.s, r.col, 7);
      dot(g.s, '#05030f', 13); dot(g.s, C.me, 10);
      if (g.phase === 'grid' && g.phaseT > 0.4) {
        const left = 3.4 - g.phaseT, n = Math.ceil(left - 0.4), f = (left - 0.4) % 1;
        if (n > 0) gfx.text(c, String(n), W / 2, H * 0.4, 220 + f * 80, '#fff', 'center', 'display');
      } else if (g.phase === 'race' && g.raceT < 0.9) gfx.text(c, 'GO', W / 2, H * 0.4, 240, C.gold, 'center', 'display');
      banner.draw(c);
    }

    /* ---------- attract-mode driver ---------- */
    function ai(ctl) {
      if (g.phase !== 'race') { ctl.fire = g.phase === 'grid' && g.phaseT > 2.6; return; }
      const c0 = curvAt(g.s + 4), c1 = curvAt(g.s + 26), c2 = curvAt(g.s + 50);
      let target = clamp(c1 * 520, -4.6, 4.6);
      for (const r of g.cars) { const gap = r.dist - g.dist; if (gap > 0 && gap < 22 && Math.abs(r.lat - target) < 2.6) target = r.lat + (r.lat > 0 ? -3.2 : 3.2); }
      const authority = grip(g.v);
      const ff = c0 * g.v * g.v * CENT * (g.drift ? 0.6 : 1) / (authority * (g.drift ? 1.5 : 1));
      ctl.mx = clamp((target - g.lat) * 0.22 + ff, -1, 1);
      if (g.drift) { ctl.mx = Math.abs(c0) > 0.006 && Math.sign(c0) === g.drift ? clamp(Math.max(Math.abs(ctl.mx), 0.5) * g.drift, -1, 1) : 0; }
      const need = Math.abs(c2) * g.v * g.v * CENT / authority;
      ctl.fire = true; ctl.alt = false;
      if (need > 1.02 && !g.drift) { ctl.alt = true; ctl.fire = false; }
      if (!g.drift && Math.abs(c1) > 0.0085 && Math.sign(c1) === Math.sign(c0) && g.v > 40 && Math.abs(g.lat) < 5) { ctl.mx = Math.sign(c1); ctl.altHit = true; }
    }

    startRace();
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => 'Race ' + g.race + ' \u00b7 best finish ' + (g.fin ? PLACE[g.best - 1] : 'none yet') + ' \u00b7 ' + g.overtakes + ' overtakes'
    };
  }

  AG.games.push({
    id: 'apex', title: 'Apex Drift', music: 'apex', volume: 3, bloom: 0.22,
    genre: 'Circuit drift racer',
    tagline: 'Three laps, seven rivals and a new circuit every race. Tap the brake in a bend to throw the tail out, hold the slide, then fire out of the corner on a burst of boost.',
    accent: '#ff3d6e', accent2: '#ffd166',
    controls: [['Steer', 'stick'], ['Accelerate', 'RT'], ['Brake / drift', 'LT']],
    tips: 'Start a slide early, steer into it, and let go when the road straightens.',
    create
  });
})();
