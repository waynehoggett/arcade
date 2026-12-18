'use strict';
/* Vesper Patrol: a patrol gunship over the delta city of Calder Reach. Twelve missions in three acts, flown low
   between the towers of Lantern Quay, the cranes of Greywater Docks and the canals of Halden Terraces.
   Everything here is this game's own: the city generator, its surfaces (window lights, wet streets, water, sky,
   searchlights, smoke), the flight model, the mission script and the front end. */
(function () {
  const { clamp, rand, pick, chance, TAU, lerp, damp, rng, fmt } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx, G3 = AG.gl3d;
  const ID = 'vesper', CELL = 4, SLOT = 28;
  const C = { amber: '#f2a65a', cyan: '#5ad1e6', red: '#ff5a4d', green: '#7be0a2', ink: 'rgba(6,10,18,0.78)', line: 'rgba(120,170,200,0.35)', white: '#eef4f8', dim: '#8fa3b5', gold: '#ffd27a' };
  const mod = (a, b) => ((a % b) + b) % b;
  const angd = (a, b) => { const d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); };
  const snap = v => Math.round(v / CELL) * CELL;
  const css = c => 'rgb(' + Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255) + ')';

  /* ---------- time of day and weather ---------- */
  const THEMES = {
    dusk: { label: 'Dusk', zen: [0.06, 0.08, 0.19], hor: [0.60, 0.31, 0.21], fog: [0.30, 0.19, 0.20], sun: [-0.72, 0.34, 0.42], sunCol: [1.0, 0.56, 0.33], amb: [0.10, 0.095, 0.15], sky: [0.25, 0.23, 0.37],
      orb: [-0.86, 0.085, 0.50], orbCol: [1.0, 0.60, 0.28], orbSize: 0.9993, stars: 0.3, cloud: 0.46, cloudCol: [0.27, 0.17, 0.23], night: 0.66, wet: 0, rain: 0, fogNear: 150, fogFar: 980, glow: [1.0, 0.58, 0.30], lamp: [1.0, 0.70, 0.40], deep: [0.05, 0.06, 0.10], smoke: [0.36, 0.30, 0.32], bolt: 0, grade: 'rgba(255,150,90,0.05)' },
    night: { label: 'Night', zen: [0.012, 0.02, 0.055], hor: [0.075, 0.095, 0.18], fog: [0.042, 0.058, 0.115], sun: [0.35, 0.75, 0.4], sunCol: [0.40, 0.50, 0.74], amb: [0.045, 0.055, 0.09], sky: [0.10, 0.14, 0.26],
      orb: [0.30, 0.50, -0.81], orbCol: [0.86, 0.91, 1.0], orbSize: 0.9996, stars: 1, cloud: 0.34, cloudCol: [0.055, 0.07, 0.12], night: 1, wet: 0.12, rain: 0, fogNear: 170, fogFar: 1050, glow: [1.0, 0.60, 0.30], lamp: [1.0, 0.70, 0.40], deep: [0.02, 0.035, 0.06], smoke: [0.20, 0.22, 0.27], bolt: 0, grade: 'rgba(60,110,200,0.04)' },
    dawn: { label: 'Dawn', zen: [0.13, 0.20, 0.34], hor: [0.72, 0.48, 0.40], fog: [0.42, 0.34, 0.35], sun: [0.75, 0.30, -0.35], sunCol: [1.0, 0.70, 0.50], amb: [0.14, 0.14, 0.18], sky: [0.33, 0.37, 0.50],
      orb: [0.88, 0.075, -0.46], orbCol: [1.0, 0.74, 0.48], orbSize: 0.9993, stars: 0.05, cloud: 0.5, cloudCol: [0.52, 0.38, 0.38], night: 0.36, wet: 0.1, rain: 0, fogNear: 130, fogFar: 860, glow: [1.0, 0.66, 0.42], lamp: [1.0, 0.74, 0.46], deep: [0.07, 0.09, 0.12], smoke: [0.46, 0.40, 0.40], bolt: 0, grade: 'rgba(255,170,130,0.04)' },
    rain: { label: 'Rain', zen: [0.02, 0.025, 0.045], hor: [0.085, 0.10, 0.145], fog: [0.062, 0.076, 0.108], sun: [0.2, 0.8, 0.3], sunCol: [0.28, 0.34, 0.46], amb: [0.055, 0.062, 0.088], sky: [0.12, 0.15, 0.22],
      orb: [0.2, 0.8, 0.3], orbCol: [0, 0, 0], orbSize: 2, stars: 0, cloud: 0.97, cloudCol: [0.05, 0.06, 0.085], night: 1, wet: 1, rain: 1, fogNear: 70, fogFar: 640, glow: [1.0, 0.60, 0.32], lamp: [1.0, 0.72, 0.44], deep: [0.025, 0.035, 0.05], smoke: [0.22, 0.24, 0.28], bolt: 0.35, grade: 'rgba(70,120,170,0.05)' },
    fog: { label: 'Fog', zen: [0.20, 0.23, 0.28], hor: [0.31, 0.33, 0.36], fog: [0.27, 0.29, 0.325], sun: [0.6, 0.38, 0.4], sunCol: [0.50, 0.49, 0.47], amb: [0.13, 0.14, 0.165], sky: [0.28, 0.30, 0.35],
      orb: [0.74, 0.16, 0.65], orbCol: [0.75, 0.72, 0.66], orbSize: 0.9990, stars: 0, cloud: 0.8, cloudCol: [0.29, 0.31, 0.35], night: 0.58, wet: 0.4, rain: 0, fogNear: 30, fogFar: 430, glow: [0.95, 0.70, 0.46], lamp: [1.0, 0.76, 0.50], deep: [0.07, 0.085, 0.10], smoke: [0.36, 0.38, 0.42], bolt: 0, grade: 'rgba(150,170,190,0.05)' },
    storm: { label: 'Storm', zen: [0.012, 0.016, 0.03], hor: [0.065, 0.078, 0.115], fog: [0.048, 0.058, 0.085], sun: [0.1, 0.85, 0.25], sunCol: [0.24, 0.29, 0.42], amb: [0.05, 0.056, 0.08], sky: [0.10, 0.125, 0.19],
      orb: [0.2, 0.8, 0.3], orbCol: [0, 0, 0], orbSize: 2, stars: 0, cloud: 1.0, cloudCol: [0.04, 0.048, 0.07], night: 1, wet: 1, rain: 1.7, fogNear: 60, fogFar: 560, glow: [1.0, 0.58, 0.30], lamp: [1.0, 0.70, 0.42], deep: [0.02, 0.028, 0.042], smoke: [0.20, 0.22, 0.26], bolt: 1.2, grade: 'rgba(60,100,160,0.06)' }
  };

  /* ---------- surfaces ---------- */
  /* light every city surface shares: the craft's searchlight and the nearest explosion */
  const LIGHTS = `
  uniform float uNight, uWet, uSpotK; uniform vec3 uGlow, uLamp, uSpotP, uSpotD, uBlastC; uniform vec4 uBlast;
  vec3 moving(vec3 n) {
    vec3 L = vW - uSpotP; float dl = length(L); L /= max(dl, 0.01);
    float sp = smoothstep(0.80, 0.95, dot(L, uSpotD)) * uSpotK / (1.0 + dl * dl * 0.00025) * (0.35 + 0.65 * max(dot(n, -L), 0.0));
    vec3 B = uBlast.xyz - vW;
    return vec3(0.80, 0.90, 1.0) * sp + uBlastC * uBlast.w / (1.0 + dot(B, B) * 0.003);
  }
  `;
  /* walls and roofs. A building's colour carries three numbers: wall tone, share of windows lit, and style
     (0 punched windows, 1 ribbon windows, 2 curtain glass; the fraction picks its own pattern). */
  const FACADE = G3.material(LIGHTS + `
  void main() {
    vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
    vec3 toEye = uEye - vW; float dist = length(toEye); vec3 v = toEye / dist;
    if (dot(n, v) < 0.0) n = -n;
    float tone = vCol.r, litK = vCol.g, sb = vCol.b * 3.0 + 0.004, kind = floor(sb), id = floor(fract(sb) * 48.0) / 48.0;
    vec3 light = uAmb + uSunCol * max(dot(n, uSun), 0.0) * 0.72 + uSkyCol * (n.y * 0.5 + 0.5) * 0.36;
    vec3 col, emi = vec3(0.0);
    if (n.y > 0.6) {
      float r = noise(vW.xz * 0.31) * 0.55 + noise(vW.xz * 1.9) * 0.45;
      vec3 roof = mix(vec3(0.075, 0.08, 0.09), vec3(0.17, 0.17, 0.175), r) * (0.75 + 0.5 * tone);
      roof *= 0.86 + 0.14 * step(0.06, fract(vW.x / 6.0)) * step(0.06, fract(vW.z / 6.0));
      col = roof * (light + moving(n)) + roof * uGlow * 0.03 * uNight;
    } else {
      vec2 an = abs(n.xz); float u = max(an.x, an.y) > 0.97 ? (an.x > an.y ? vW.z : vW.x) : dot(vW.xz, normalize(floor(vec2(-n.z, n.x) * 24.0 + 0.5))), y = vW.y;
      float fw = kind < 0.5 ? 3.0 + id * 1.4 : kind < 1.5 ? 4.0 : 2.4 + id * 0.9, fh = kind > 1.5 ? 3.8 : 3.5;
      vec2 q = vec2(u / fw, y / fh), ci = floor(q), cf = fract(q), aa = fwidth(q) * 1.1;
      vec2 lo = kind < 0.5 ? vec2(0.20, 0.24) : kind < 1.5 ? vec2(-1.0, 0.36) : vec2(0.05, 0.08);
      vec2 hi = kind < 0.5 ? vec2(0.80, 0.80) : kind < 1.5 ? vec2(2.0, 0.84) : vec2(0.95, 0.90);
      float wx = smoothstep(lo.x - aa.x, lo.x + aa.x, cf.x) * smoothstep(hi.x + aa.x, hi.x - aa.x, cf.x);
      float wy = smoothstep(lo.y - aa.y, lo.y + aa.y, cf.y) * smoothstep(hi.y + aa.y, hi.y - aa.y, cf.y);
      float cover = (min(hi.x, 1.0) - max(lo.x, 0.0)) * (hi.y - lo.y);
      float far = clamp(max(aa.x, aa.y) * 1.5 - 0.15, 0.0, 1.0);
      float win = mix(wx * wy, cover, far);
      vec2 lc = kind < 0.5 ? ci : kind < 1.5 ? vec2(floor(ci.x / 3.0), ci.y) : vec2(floor(ci.x / 2.0), ci.y);
      vec2 fc = step(vec2(0.5), n.xz) - step(vec2(0.5), -n.xz);
      lc += fc * 7.0;
      float hsh = hash(lc + id * 57.0), level = hash(vec2(ci.y, id * 91.0) + fc);
      float p = clamp(litK * uNight * (0.35 + 1.3 * level * level), 0.0, 0.92);
      float on = mix(step(hsh, p), p, far);
      float hue = hash(lc * 1.7 + 4.0 + id);
      vec3 wc = hue < 0.60 ? vec3(1.0, 0.72, 0.40) : hue < 0.92 ? vec3(0.70, 0.84, 1.0) : vec3(0.36, 0.88, 0.84);
      wc = mix(wc, vec3(0.92, 0.78, 0.58), far * 0.8);
      float bright = mix((0.30 + 0.70 * hash(lc + 9.0)) * (0.62 + 0.38 * cf.y), 0.62, far);
      vec3 wall = mix(vec3(0.075, 0.08, 0.095), vec3(0.34, 0.32, 0.31), tone);
      if (kind < 0.5) wall = mix(wall, wall * vec3(1.30, 0.86, 0.72), step(0.55, id) * 0.7);
      if (kind > 1.5) wall = mix(vec3(0.045, 0.06, 0.08), vec3(0.13, 0.17, 0.21), tone);
      wall *= 0.86 + 0.28 * noise(vec2(u * 0.35, y * 0.11));
      float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
      vec3 glass = mix(vec3(0.016, 0.024, 0.036), uSkyCol * 0.6, fr * 0.8 + 0.06);
      col = mix(wall * (light + moving(n)), glass, win);
      emi = wc * bright * on * win * 1.05;
      /* up close a lit window shows a mullion, a sill shadow and sometimes a half-drawn blind */
      float wyN = (cf.y - lo.y) / (hi.y - lo.y), bl = hash(ci * 1.37 + id * 23.0 + fc);
      float blind = bl < 0.42 ? smoothstep(0.80 - bl * 1.3 - aa.y * 3.0, 0.80 - bl * 1.3 + aa.y * 3.0, wyN) : 0.0;
      float mull = 1.0 - 0.6 * smoothstep(0.035 + aa.x, 0.035, abs(cf.x - 0.5));
      emi *= mix(1.0, (1.0 - 0.55 * blind) * mull * (0.7 + 0.3 * smoothstep(0.04, 0.22, wyN)), 1.0 - far);
      float sh = hash(vec2(floor(u / 8.0), id * 13.0 + fc.x));
      float su = fract(u / 8.0), shop = smoothstep(4.3, 3.9, y) * smoothstep(0.9, 1.2, y) * step(0.42, sh) * step(0.16, su) * step(su, 0.9) * (0.75 + 0.25 * step(0.06, fract(su * 4.0))) * step(0.02, litK);
      vec3 sc = sh < 0.74 ? vec3(1.0, 0.80, 0.54) : sh < 0.90 ? vec3(0.56, 0.84, 0.96) : vec3(0.96, 0.52, 0.56);
      emi = mix(emi, sc * 0.5, shop * min(1.0, uNight * 1.4));
      col += wall * uGlow * exp(-max(y, 0.0) / 15.0) * 0.5 * uNight;
      col += uSkyCol * uWet * fr * 0.10;
    }
    float fog = clamp((dist - uFogR.x) / (uFogR.y - uFogR.x), 0.0, 1.0); fog *= fog;
    o = vec4(mix(col, uFog, fog) + emi * (1.0 - fog * 0.72), 1.0);
  }`);

  /* streets, pavements, plazas, parks and dock aprons. The colour's red says which; lane paint, lamp pools,
     the lights of passing traffic and the wet sheen are all worked out from where the pixel is on the grid. */
  const STREET = G3.material(LIGHTS + `
  uniform float uP, uRW, uL, uDens; uniform vec2 uLane;
  float lampAx(float al, float ac, float kl, float r2) {
    float n = floor(al / uL), g = 0.0, sgn = fract(al / uL) < 0.5 ? -1.0 : 1.0;
    for (int i = 0; i < 2; i++) {
      float m = n + float(i) * sgn, side = mod(m + kl, 2.0) < 0.5 ? 1.0 : -1.0;
      vec2 d = vec2(al - (m + 0.5) * uL, ac - side * (uRW * 0.5 + 0.8));
      g += exp(-dot(d, d) / r2);
    }
    return g;
  }
  float lamps(vec2 p, float r2) {
    float kz = floor(p.y / uP + 0.5), kx = floor(p.x / uP + 0.5);
    return lampAx(p.x, p.y - kz * uP, kz, r2) + lampAx(p.y, p.x - kx * uP, kx, r2);
  }
  float pat(float n, float lane) { float h = mod(n * 17.0 + lane * 31.0, 64.0); return step(mod(h * h * 7.0 + h * 13.0, 11.0), uDens); }
  vec3 carsOn(float al, float ac, float kl, float axis) {
    vec3 e = vec3(0.0); float up = step(6.0, vW.y);
    for (int s = 0; s < 4; s++) {
      float lo = s < 2 ? uLane.x : uLane.y; if (lo <= 0.0) break;
      float dir = (s == 0 || s == 2) ? 1.0 : -1.0, side = axis < 0.5 ? dir : -dir;
      float lane = kl * 4.0 + float(s) + axis * 100.0 + up * 50.0;
      float spd = 11.0 + mod(lane * 7.0, 5.0) + up * 7.0, ph = mod(lane * 13.0, ${SLOT}.0);
      float w = al * dir - uTime * spd - ph, n = floor(w / ${SLOT}.0), f = w - (n + 0.5) * ${SLOT}.0, da = ac - side * lo;
      e += pat(n, lane) * (vec3(1.0, 0.92, 0.76) * exp(-da * da / 3.4) * smoothstep(1.5, 4.5, f) * smoothstep(14.0, 6.0, f) * 0.42
         + vec3(1.0, 0.10, 0.06) * exp(-(da * da + (f + 3.4) * (f + 3.4)) / 2.2) * 0.40);
    }
    return e;
  }
  float stripe(float d, float w, float aw) { return smoothstep(w + aw, w - aw, abs(d)); }
  void main() {
    vec2 p = vW.xz; float t = vCol.r;
    vec3 toEye = uEye - vW; float dist = length(toEye); vec3 v = toEye / dist, n = vec3(0.0, 1.0, 0.0);
    float gr = noise(p * 0.9) * 0.5 + noise(p * 4.3) * 0.5, lg = lamps(p, 80.0) * uNight, gloss = 0.5;
    float fade = clamp(1.6 - dist / 260.0, 0.0, 1.0);
    vec3 col, emi = vec3(0.0);
    if (t < 0.3) {
      col = vec3(0.044, 0.047, 0.054) * (0.78 + 0.44 * gr);
      col *= 0.90 + 0.10 * smoothstep(0.35, 0.65, noise(p * 0.21 + 11.0));
      float kz = floor(p.y / uP + 0.5), kx = floor(p.x / uP + 0.5);
      if (t < 0.2) {
        float ac = t < 0.1 ? p.y - kz * uP : p.x - kx * uP, al = t < 0.1 ? p.x : p.y, aw = fwidth(ac) * 0.8 + 0.03;
        float am = al - floor(al / uP + 0.5) * uP, dk = step(fract(t * 10.0), 0.5);
        float paint = stripe(abs(ac) - uRW * 0.5 + 1.1, 0.10, aw) * 0.8;
        paint = max(paint, stripe(abs(ac) - (uLane.x + uLane.y) * 0.5 - step(uLane.y, 0.01) * 100.0, 0.09, aw) * step(0.5, fract(al / 10.0)) * 0.7);
        float walk = step(uRW * 0.5 + 1.2, abs(am)) * step(abs(am), uRW * 0.5 + 5.0) * step(abs(ac), uRW * 0.5 - 1.6) * smoothstep(0.42, 0.5, abs(fract(ac / 1.8) - 0.5) * 2.0) * (1.0 - dk);
        paint = max(paint, walk * 0.62);
        paint = max(paint, stripe(abs(am) - uRW * 0.5 - 6.0, 0.22, aw) * step(abs(ac), uRW * 0.5 - 1.6) * step(0.0, ac * am * (t < 0.1 ? -1.0 : 1.0)) * 0.7 * (1.0 - dk));
        col = mix(col, vec3(0.34, 0.34, 0.32), paint * fade);
        float mid = max(stripe(ac - 0.3, 0.09, aw), stripe(ac + 0.3, 0.09, aw));
        col = mix(col, vec3(0.40, 0.29, 0.08), mid * fade * 0.9);
        emi = carsOn(al, ac, t < 0.1 ? kz : kx, t < 0.1 ? 0.0 : 1.0);
      } else {
        emi = carsOn(p.x, p.y - kz * uP, kz, 0.0) + carsOn(p.y, p.x - kx * uP, kx, 1.0);
      }
      gloss = 1.0;
    } else if (t < 0.4) {
      vec2 tf = abs(fract(p / 2.0) - 0.5);
      col = vec3(0.105, 0.105, 0.11) * (0.82 + 0.36 * gr) * (1.0 - 0.22 * smoothstep(0.44, 0.5, max(tf.x, tf.y)) * fade);
      gloss = 0.55;
    } else if (t < 0.5) {
      vec2 c = p - (floor(p / uP) + 0.5) * uP; float rr = length(c);
      vec2 tf = abs(fract(p / 4.0) - 0.5);
      col = mix(vec3(0.13, 0.125, 0.12), vec3(0.19, 0.18, 0.165), step(0.5, fract(rr / 9.0))) * (0.82 + 0.36 * gr);
      col *= 1.0 - 0.25 * smoothstep(0.46, 0.5, max(tf.x, tf.y)) * fade;
      lg = lg * 0.5 + exp(-rr * rr / 500.0) * uNight * 0.5;
      gloss = 0.8;
    } else if (t < 0.6) {
      float f1 = fbm(p * 0.11), path = smoothstep(0.035, 0.0, abs(noise(p * 0.018 + 5.0) - 0.5));
      col = mix(vec3(0.030, 0.062, 0.034), vec3(0.070, 0.112, 0.045), f1) * (0.75 + 0.5 * gr);
      col = mix(col, vec3(0.16, 0.14, 0.11), path * 0.8);
      lg = lg * 0.25 + path * 0.12 * uNight; gloss = 0.12;
    } else {
      vec2 tf = abs(fract(p / 8.0) - 0.5);
      col = vec3(0.125, 0.123, 0.118) * (0.66 + 0.6 * fbm(p * 0.07)) * (0.85 + 0.3 * gr);
      col *= 1.0 - 0.2 * smoothstep(0.47, 0.5, max(tf.x, tf.y)) * fade;
      float hz = stripe(fract(p.x / 32.0) - 0.5, 0.012, 0.004) + stripe(fract(p.y / 32.0) - 0.5, 0.012, 0.004);
      col = mix(col, vec3(0.42, 0.33, 0.08), min(hz, 1.0) * 0.55 * fade * step(0.4, noise(p * 0.03 + 2.0)));
      gloss = 0.7;
    }
    vec3 light = uAmb + uSunCol * max(uSun.y, 0.0) * 0.72 + uSkyCol * 0.36;
    vec3 lit = col * (light + uLamp * lg * 1.5 + moving(n)) + emi * (0.5 + uNight * 0.5);
    float pud = smoothstep(0.38, 0.6, fbm(p * 0.06 + 3.0)), wet = uWet * gloss * (0.3 + 0.7 * pud);
    if (wet > 0.01) {
      float fres = pow(1.0 - max(v.y, 0.0), 4.0);
      vec2 rip = vec2(noise(p * 1.3 + uTime * 0.7), noise(p.yx * 1.3 - uTime * 0.6)) - 0.5;
      vec2 rp = p - v.xz / max(v.y, 0.09) * 7.5 + rip * 2.2;
      float glint = lamps(rp, 14.0) * uNight;
      float strk = noise(vec2(dot(p, vec2(v.z, -v.x)) * 0.22, dot(p, v.xz) * 0.02) + rip * 0.6);
      vec3 refl = uSkyCol * 0.55 + uFog * 0.3 + uLamp * glint * 1.6 + uGlow * smoothstep(0.45, 0.85, strk) * uNight * 0.55;
      lit = mix(lit, refl, wet * (0.05 + 0.80 * fres));
      lit += uLamp * glint * wet * 0.35;
    }
    float fog = clamp((dist - uFogR.x) / (uFogR.y - uFogR.x), 0.0, 1.0); fog *= fog;
    o = vec4(mix(lit, uFog, fog), 1.0);
  }`);

  const WATER = G3.material(LIGHTS + `
  uniform vec3 uDeep;
  void main() {
    vec2 p = vW.xz; float t = uTime;
    vec3 toEye = uEye - vW; float dist = length(toEye); vec3 v = toEye / dist;
    vec2 q = p * 0.085 + vec2(t * 0.05, -t * 0.04);
    float a = fbm(q), ax = fbm(q + vec2(0.06, 0.0)), az = fbm(q + vec2(0.0, 0.06));
    float r0 = noise(p * 0.9 + vec2(t * 0.8, t * 0.5));
    vec3 n = normalize(vec3((a - ax) * 3.0 + (r0 - 0.5) * 0.12, 1.0, (a - az) * 3.0 + (noise(p * 0.9 + 7.0 - t * 0.6) - 0.5) * 0.12));
    float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
    vec3 col = uDeep * (0.55 + 0.9 * a) + uSkyCol * 0.06;
    col = mix(col, uSkyCol * 0.75 + uFog * 0.35, fres * 0.8);
    float gl = smoothstep(0.60, 0.92, noise(p * 0.42 + n.xz * 5.0 + vec2(t * 0.15, 0.0)));
    float hue = noise(p * 0.035 + 9.0);
    col += mix(uGlow, vec3(0.45, 0.78, 1.0), step(0.66, hue)) * gl * uNight * (0.05 + 0.5 * fres);
    col += uGlow * fres * fres * uNight * 0.20;
    col += uSunCol * pow(max(dot(reflect(-uSun, n), v), 0.0), 70.0) * 0.6;
    if (uWet > 0.5) { vec2 rc = fract(p * 0.9 + noise(p * 2.0) * 0.5) - 0.5; col += uSkyCol * 0.12 * smoothstep(0.05, 0.0, abs(length(rc) - fract(t * 1.7 + hash(floor(p * 0.9))) * 0.45)); }
    col += col * moving(n) * 4.0;
    float fog = clamp((dist - uFogR.x) / (uFogR.y - uFogR.x), 0.0, 1.0); fog *= fog;
    o = vec4(mix(col, uFog, fog), 1.0);
  }`);

  /* the sky is a dome that travels with the camera */
  const SKY = G3.material(`
  uniform vec3 uZen, uHor, uOrbDir, uOrbCol, uCloudCol, uGlow; uniform float uStars, uCloud, uFlash, uOrbSize, uNight;
  void main() {
    vec3 d = normalize(vW - uEye); float h = max(d.y, 0.0);
    vec3 col = mix(uHor, uZen, pow(h, 0.42));
    col += uGlow * exp(-h * 11.0) * 0.10 * uNight;
    float od = max(dot(d, normalize(uOrbDir)), 0.0);
    col += uOrbCol * (smoothstep(uOrbSize, uOrbSize + 0.0003, od) * 0.9 + pow(od, 220.0) * 0.30 + pow(od, 12.0) * 0.10);
    vec2 sp = d.xz / (d.y + 0.3) * 70.0; float sh = hash(floor(sp));
    col += vec3(0.80, 0.86, 1.0) * step(0.988, sh) * smoothstep(0.45, 0.1, length(fract(sp) - 0.5)) * uStars * smoothstep(0.04, 0.35, d.y) * (0.55 + 0.45 * sin(uTime * 1.6 + sh * 90.0));
    vec2 cp = d.xz / (d.y + 0.14) * 1.5 + vec2(uTime * 0.006, uTime * 0.0025);
    float cl = smoothstep(1.02 - uCloud, 1.34 - uCloud, fbm(cp) + 0.4 * fbm(cp * 3.1 + 5.0));
    vec3 cc = mix(uCloudCol, mix(uHor, uGlow * 0.25, 0.3 * uNight), exp(-h * 5.5)) * (0.8 + 0.4 * fbm(cp * 2.0 + 9.0)) + uFlash * vec3(0.55, 0.62, 0.8) * (0.4 + fbm(cp * 1.4 + uTime));
    col = mix(col, cc, cl * smoothstep(0.0, 0.10, d.y) * 0.9);
    col = mix(uFog, col, smoothstep(-0.015, 0.075, d.y));
    o = vec4(col, 1.0);
  }`);

  /* a searchlight: a cone drawn twice over itself, bright where you look along its skin */
  const BEAM = G3.material(`
  uniform vec3 uCol, uA; uniform float uLen;
  void main() {
    vec3 n = normalize(cross(dFdx(vW), dFdy(vW))), v = normalize(uEye - vW);
    float f = abs(dot(n, v)), t = clamp(length(vW - uA) / uLen, 0.0, 1.0);
    float a = f * f * (1.0 - t) * (1.0 - t) * uAlpha * (0.75 + 0.25 * noise(vW.xz * 0.15 + uTime * 0.5)) * (1.0 - fogAt() * 0.6);
    o = vec4(uCol * a, 0.0);
  }`);

  /* soft smoke and fire: each puff is a square facing the camera whose colour carries where the pixel is on it,
     how hot it is and how solid */
  const PUFF = G3.material(`
  uniform vec3 uSmoke;
  void main() {
    vec2 q = vCol.rg * 2.0 - 1.0; float r = length(q); if (r > 1.0) discard;
    float pk = vCol.b * 16.0, heat = floor(pk) / 15.0, al = fract(pk) / 0.96;
    float nz = noise(vW.xy * 0.33 + vW.z * 0.19 + 3.0);
    float a = smoothstep(1.0, 0.12, r + (nz - 0.5) * 0.55) * al;
    vec3 smoke = uSmoke * (0.55 + 0.45 * (1.0 - r)) * (0.75 + 0.5 * nz);
    vec3 fire = mix(vec3(1.0, 0.30, 0.05), vec3(1.0, 0.90, 0.62), heat * heat) * (1.1 + heat);
    float hot = smoothstep(0.0, 0.5, heat), add = smoothstep(0.3, 0.75, heat), fg = fogAt();
    vec3 col = mix(mix(smoke, uFog, fg * 0.8), fire, hot);
    a *= 1.0 - fg * 0.5;
    o = vec4(col * a, a * (1.0 - add));
  }`);

  /* small round lights (headlamps, tail lamps, muzzle flashes, pad beacons): the colour carries which lamp and how bright */
  const SPOTM = G3.material(`
  void main() {
    vec2 q = vCol.rg * 2.0 - 1.0; float r2 = dot(q, q); if (r2 > 1.0) discard;
    float pk = vCol.b * 8.0, id = floor(pk), k = fract(pk) / 0.9;
    vec3 c = id < 0.5 ? vec3(1.0, 0.90, 0.70) : id < 1.5 ? vec3(1.0, 0.11, 0.06) : id < 2.5 ? vec3(1.0, 0.60, 0.22) : id < 3.5 ? vec3(0.36, 0.82, 1.0) : id < 4.5 ? vec3(0.45, 1.0, 0.60) : vec3(1.0);
    float a = (exp(-r2 * 5.0) - 0.0067) * k * (1.0 - fogAt() * 0.7);
    o = vec4(c * a * 1.5, 0.0);
  }`);

  /* ---------- geometry that changes every frame (traffic, tracers, smoke): one buffer, refilled in place ---------- */
  class Dyn {
    constructor(maxVerts) { this.a = new Float32Array(maxVerts * 7); this.max = maxVerts * 7; this.n = 0; this.mesh = { buf: null, vao: null, n: 0, gen: -1, data: this.a, sent: null }; }
    reset() { this.n = 0; }
    v(x, y, z, r, g, b) { const a = this.a, n = this.n; if (n >= this.max) return; a[n] = x; a[n + 1] = y; a[n + 2] = z; a[n + 3] = r; a[n + 4] = g; a[n + 5] = b; a[n + 6] = 0; this.n = n + 7; }
    quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, r, g, b) { this.v(ax, ay, az, r, g, b); this.v(bx, by, bz, r, g, b); this.v(cx, cy, cz, r, g, b); this.v(ax, ay, az, r, g, b); this.v(cx, cy, cz, r, g, b); this.v(dx, dy, dz, r, g, b); }
    /* an upright box turned by heading (c, s): five faces, no underside */
    box(x, y, z, hx, hy, hz, c, s, r, g, b) {
      const ax = x + (-hx) * c - (-hz) * s, az = z + (-hx) * s + (-hz) * c, bx = x + hx * c - (-hz) * s, bz = z + hx * s + (-hz) * c;
      const cx = x + hx * c - hz * s, cz = z + hx * s + hz * c, dx = x + (-hx) * c - hz * s, dz = z + (-hx) * s + hz * c, y0 = y, y1 = y + hy;
      this.quad(ax, y1, az, bx, y1, bz, cx, y1, cz, dx, y1, dz, r * 1.1, g * 1.1, b * 1.1);
      this.quad(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az, r, g, b); this.quad(bx, y0, bz, cx, y0, cz, cx, y1, cz, bx, y1, bz, r, g, b);
      this.quad(cx, y0, cz, dx, y0, dz, dx, y1, dz, cx, y1, cz, r, g, b); this.quad(dx, y0, dz, ax, y0, az, ax, y1, az, dx, y1, dz, r, g, b);
    }
    done() { this.mesh.data = this.a.subarray(0, this.n); this.mesh.n = this.n / 7; return this.mesh; }
  }

  /* ---------- the three districts of Calder Reach ----------
     Each is a grid of blocks. A letter per block says what stands there; roads run on the grid lines.
     T tower, M mid-rise, L low-rise, A terrace, Z plaza, P park, W water, H service pad, S landmark, C civic records,
     Y container yard, K warehouse, N tank farm, R refinery, G crane apron, F factory, V moored ship, B tide barrier. */
  const DIST = {
    quay: { name: 'Lantern Quay', P: 96, RW: 24, L: 32, lane: 2.9, lane2: 7.6, dens: 3.5, seed: 4107, sea: '', core: [5.5, 3.5, 6.5], dock: '',
      map: ['MMMTTMMMTMHLL', 'MTTTTTMTTTMML', 'MTTZTTTTTTMML', 'MTTTTSTTCTTML', 'MMTTTTTZTTMML', 'LMTTPTTTTMMHL', 'LMMTTTTTMMMML', 'LHMMTTMMMMMLL', 'LLMMMMMMMLLLL', 'LLLZLLMLLZLLL', 'WWWWWWWWWWWWW', 'WWWWWWWWWWWWW', 'LLLMLLLHLLLLL'],
      bridges: [[1, 3, 10], [1, 3, 11], [1, 6, 10], [1, 6, 11], [1, 10, 10], [1, 10, 11]],
      elev: [{ ax: 0, k: 8, a: 0, b: 13, y: 15, kind: 'road' }, { ax: 1, k: 10, a: 0, b: 8, y: 15, kind: 'road' }],
      places: { spindle: [5, 3], records: [8, 3], plaza: [7, 4], river: [3, 9] }, view: [7.4, 6.6, 150, 5.6, 3.4] },
    docks: { name: 'Greywater Docks', P: 128, RW: 24, L: 32, lane: 3.2, lane2: 0, dens: 2.5, seed: 977, sea: 'S', core: [4, 1, 9], dock: 'YKNRGFH',
      map: ['FFKKHLKNNR', 'FKKYYKKNRR', 'KKYYYYHNNR', 'LKYYYYYKKL', 'HGGGGGGGGL', 'GWWWWWWWWG', 'GWVWWWWVWG', 'GWWWWWWWWG', 'KGBBBBBBGH', 'LKWWWWWWKK'],
      bridges: [],
      elev: [{ ax: 0, k: 3, a: 0, b: 10, y: 14, kind: 'road' }],
      places: { wh9: [0, 8], flare: [9, 1], control: [8, 8], yard: [3, 2], basin: [4, 6] }, view: [4.6, 7.4, 120, 4.5, 4.2] },
    terr: { name: 'Halden Terraces', P: 80, RW: 16, L: 40, lane: 2.6, lane2: 0, dens: 2.5, seed: 2203, sea: '', core: [7, 5, 12], dock: '',
      map: ['LLAALLAAALLAALLL', 'LAAMAAAMAAAMAALL', 'LAMMALLLLLAMMAAL', 'AAMALPPPPPLAMHAL', 'AMAALPWWWPLAAAAL', 'AAALLPWWWPLLASSL', 'LAHALPPPPPLAASSL', 'LAAALPPZPPLAMAAL', 'LLAAALLLLLAAMALL', 'AAAMAAAZAAAMAAAL', 'WWWWWWWWWWWWWWWW', 'LAAALAAMAALAAHAL', 'LAMAAAMMAAAAMAAL', 'AAMMAHAAALAMMALL', 'LAAALLLALLAAALLL', 'LLLALLLLLLLALLLL'],
      bridges: [[1, 2, 10], [1, 5, 10], [1, 8, 10], [1, 11, 10], [1, 14, 10]],
      elev: [{ ax: 0, k: 9, a: 0, b: 16, y: 13, kind: 'rail' }],
      places: { bowl: [13.5, 5.5], park: [7, 5], market: [7, 9], precinct: [14, 12] }, locks: [1, 4, 7, 10, 13], view: [9.5, 8.6, 110, 7.2, 5.0] }
  };
  const FONT = { A: '010101111101101', C: '011100100100011', D: '110101101101110', E: '111100110100111', G: '011100101101011', H: '101101111101101', I: '111010010010111', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010', R: '110101110101101', S: '011100010001110', T: '111010010010010', V: '101101101101010', W: '101101111111101', Y: '101101010010010' };
  const WORDS = ['ASHGROVE', 'CALDER', 'HALDEN', 'ORRIN', 'TARNE', 'VELM', 'DRAYA', 'SOLEN', 'MARLOW', 'ISK', 'ASHGROVE'];
  const NEON = [[1.0, 0.62, 0.26], [0.30, 0.82, 0.90], [0.95, 0.93, 0.85], [0.95, 0.34, 0.46], [0.42, 0.90, 0.62]];

  const CITY = {};
  function getCity(id) { return CITY[id] || (CITY[id] = buildCity(id)); }
  function buildCity(id) {
    const d = DIST[id], P = d.P, RW = d.RW, N = d.map.length, size = N * P, HN = size / CELL, R = rng(d.seed), LN = 2 * N + 1;
    const hm = new Float32Array(HN * HN);
    const gd = G3.geo(), gb = G3.geo(), gp = G3.geo(), gg = G3.geo(), gk = G3.geo();   // ground, buildings, props, lights, blinking beacons
    gp.jit = 0.05;
    const city = { id, d, name: d.name, P, RW, L: d.L, N, size, HN, hm, lane: d.lane, lane2: d.lane2, dens: d.dens, pads: [], beams: [], smokes: [], slabs: [], places: {}, mesh: {}, elev: d.elev };
    const zc = (i, j) => (i < 0 || j < 0 || i >= N || j >= N) ? (d.sea.indexOf(j >= N ? 'S' : j < 0 ? 'N' : i < 0 ? 'W' : 'E') >= 0 ? 'W' : 'O') : d.map[j][i];
    const wetC = c => c === 'W' || c === 'B' || c === 'V', softC = c => wetC(c) || c === 'P';
    const joined = (a, b) => (softC(a) && softC(b)) || (a === 'S' && b === 'S') || (wetC(a) && b === 'O') || (wetC(b) && a === 'O');
    const isBridge = (ax, k, s) => d.bridges.some(b => b[0] === ax && b[1] === k && b[2] === s);
    /* rx[k][i]: is there a road on line z = k*P between columns i and i+1; rz[k][j] the same for lines x = k*P */
    const rx = [], rz = [];
    for (let k = 0; k <= N; k++) {
      rx.push([]); rz.push([]);
      for (let s = 0; s < N; s++) { rx[k].push(isBridge(0, k, s) || !joined(zc(s, k - 1), zc(s, k))); rz[k].push(isBridge(1, k, s) || !joined(zc(k - 1, s), zc(k, s))); }
    }
    city.rx = rx; city.rz = rz;
    const gt = c => wetC(c) ? 0 : c === 'P' ? 6 : (c === 'Z' || c === 'S') ? 5 : d.dock.indexOf(c) >= 0 ? 7 : 4;
    const fill = (...cs) => { let t = 0; for (const c of cs) { const q = gt(c); if (q === 6) return 6; if (q && c !== 'O') t = Math.max(t, q === 5 ? 5 : q); } return t; };
    const lat = new Uint8Array(LN * LN);
    for (let b = 0; b < LN; b++) for (let a = 0; a < LN; a++) {
      const i = a >> 1, j = b >> 1; let t;
      if (a & 1 && b & 1) t = gt(zc(i, j));
      else if (a & 1) t = rx[j][i] ? 1 : fill(zc(i, j - 1), zc(i, j));
      else if (b & 1) t = rz[i][j] ? 2 : fill(zc(i - 1, j), zc(i, j));
      else t = ((i > 0 && rx[j][i - 1]) || (i < N && rx[j][i]) || (j > 0 && rz[i][j - 1]) || (j < N && rz[i][j])) ? 3 : fill(zc(i - 1, j - 1), zc(i, j - 1), zc(i - 1, j), zc(i, j));
      lat[b * LN + a] = t;
    }
    const lb0 = a => (a & 1) ? (a >> 1) * P + RW / 2 : (a >> 1) * P - RW / 2, lb1 = a => (a & 1) ? ((a >> 1) + 1) * P - RW / 2 : (a >> 1) * P + RW / 2;
    const latIx = v => { const i = Math.floor((v + RW / 2) / P), off = v + RW / 2 - i * P; return clamp(off < RW ? 2 * i : 2 * i + 1, 0, LN - 1); };
    city.surf = (x, z) => lat[latIx(z) * LN + latIx(x)];
    const CODE = [0, 0.07, 0.17, 0.25, 0.35, 0.45, 0.55, 0.65];
    const wall = '#23262c';
    for (let b = 0; b < LN; b++) for (let a = 0; a < LN; a++) {
      const t = lat[b * LN + a], x0 = lb0(a), x1 = lb1(a), z0 = lb0(b), z1 = lb1(b);
      if (!t) {
        const i0 = Math.max(0, Math.round(x0 / CELL)), i1 = Math.min(HN, Math.round(x1 / CELL)), j0 = Math.max(0, Math.round(z0 / CELL)), j1 = Math.min(HN, Math.round(z1 / CELL));
        for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) hm[j * HN + i] = -1.2;
        continue;
      }
      gd.quad([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], [CODE[t], 0, 0]);
      // a quay wall wherever the land stops at water
      if (a > 0 && !lat[b * LN + a - 1]) gp.quad([x0, 0, z0], [x0, 0, z1], [x0, -1.7, z1], [x0, -1.7, z0], wall);
      if (a < LN - 1 && !lat[b * LN + a + 1]) gp.quad([x1, 0, z0], [x1, 0, z1], [x1, -1.7, z1], [x1, -1.7, z0], wall);
      if (b > 0 && !lat[(b - 1) * LN + a]) gp.quad([x0, 0, z0], [x1, 0, z0], [x1, -1.7, z0], [x0, -1.7, z0], wall);
      if (b < LN - 1 && !lat[(b + 1) * LN + a]) gp.quad([x0, 0, z1], [x1, 0, z1], [x1, -1.7, z1], [x0, -1.7, z1], wall);
    }

    /* ---- building blocks ---- */
    const raster = (x0, z0, x1, z1, y) => {
      const i0 = Math.max(0, Math.round(x0 / CELL)), i1 = Math.min(HN, Math.round(x1 / CELL)), j0 = Math.max(0, Math.round(z0 / CELL)), j1 = Math.min(HN, Math.round(z1 / CELL));
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (hm[j * HN + i] < y) hm[j * HN + i] = y;
    };
    const rasterDisc = (x, z, r, y) => { for (let dz = -r; dz <= r; dz += CELL) for (let dx = -r; dx <= r; dx += CELL) if (dx * dx + dz * dz <= r * r + 8) raster(x + dx - 2, z + dz - 2, x + dx + 2, z + dz + 2, y); };
    const bld = (x0, z0, x1, z1, y0, y1, c) => { gb.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, c); raster(x0, z0, x1, z1, y1); };
    const style = (kind, lit, tone) => [tone === undefined ? 0.12 + R() * 0.88 : tone, lit, (kind + R() * 0.98) / 3];
    const glowBox = (x, y, z, sx, sy, sz, c, k) => gg.box(x, y, z, sx, sy, sz, [c[0] * (k || 1), c[1] * (k || 1), c[2] * (k || 1)]);
    const beacon = (x, y, z) => gk.box(x, y, z, 0.9, 0.9, 0.9, [1.0, 0.16, 0.10]);
    /* lettering made of lit squares on a wall facing f (0 +x, 1 -x, 2 +z, 3 -z), centred on (x, y, z) */
    const sign = (text, x, y, z, f, hgt, col) => {
      const s = hgt / 5, adv = [[0, -1], [0, 1], [1, 0], [-1, 0]][f], nrm = [[1, 0], [-1, 0], [0, 1], [0, -1]][f], len = text.length * 4 * s - s;
      const ox = x - adv[0] * len / 2 + nrm[0] * 0.3, oz = z - adv[1] * len / 2 + nrm[1] * 0.3;
      gp.box(x + nrm[0] * 0.12, y, z + nrm[1] * 0.12, Math.abs(adv[0]) * (len + 2 * s) + 0.2, hgt + 2 * s, Math.abs(adv[1]) * (len + 2 * s) + 0.2, '#0c0e12');
      for (let n = 0; n < text.length; n++) {
        const bits = FONT[text[n]]; if (!bits) continue;
        for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) {
          if (bits[r * 3 + q] !== '1') continue;
          const u0 = (n * 4 + q) * s, u1 = u0 + s * 0.92, v1 = y + hgt / 2 - r * s, v0 = v1 - s * 0.92;
          gg.quad([ox + adv[0] * u0, v0, oz + adv[1] * u0], [ox + adv[0] * u1, v0, oz + adv[1] * u1], [ox + adv[0] * u1, v1, oz + adv[1] * u1], [ox + adv[0] * u0, v1, oz + adv[1] * u0], col);
        }
      }
    };
    const tree = (x, z, s) => {
      const c = ['#12261a', '#183020', '#1c3a24', '#16301e'][(R() * 4) | 0];
      gp.cyl(x, 0, z, 0.32 * s, 2.4 * s, 5, '#241c14', 0.22 * s);
      gp.ball(x, 4.0 * s, z, 2.3 * s, c, 6, 2.0 * s); gp.ball(x + 1.1 * s, 3.2 * s, z + 0.6 * s, 1.5 * s, c, 5, 1.2 * s);
    };
    const prism = (x0, z0, x1, z1, y, h, col) => {      // a pitched roof, ridge along the longer side
      if (x1 - x0 >= z1 - z0) { const m = (z0 + z1) / 2; gp.quad([x0, y, z0], [x1, y, z0], [x1, y + h, m], [x0, y + h, m], col); gp.quad([x0, y, z1], [x1, y, z1], [x1, y + h, m], [x0, y + h, m], col); gp.tri([x0, y, z0], [x0, y, z1], [x0, y + h, m], col); gp.tri([x1, y, z0], [x1, y, z1], [x1, y + h, m], col); }
      else { const m = (x0 + x1) / 2; gp.quad([x0, y, z0], [x0, y, z1], [m, y + h, z1], [m, y + h, z0], col); gp.quad([x1, y, z0], [x1, y, z1], [m, y + h, z1], [m, y + h, z0], col); gp.tri([x0, y, z0], [x1, y, z0], [m, y + h, z0], col); gp.tri([x0, y, z1], [x1, y, z1], [m, y + h, z1], col); }
    };
    const roofKit = (x0, z0, x1, z1, y, tall) => {
      const pc = '#191b20', cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, dp = z1 - z0;
      gp.box(cx, y + 0.4, z0 + 0.3, w, 0.8, 0.6, pc); gp.box(cx, y + 0.4, z1 - 0.3, w, 0.8, 0.6, pc); gp.box(x0 + 0.3, y + 0.4, cz, 0.6, 0.8, dp, pc); gp.box(x1 - 0.3, y + 0.4, cz, 0.6, 0.8, dp, pc);
      const n = 1 + ((R() * 3) | 0);
      for (let k = 0; k < n; k++) gp.box(x0 + 3 + R() * (w - 6), y + 0.9, z0 + 3 + R() * (dp - 6), 2.4 + R() * 2, 1.8, 2 + R() * 2, '#2b2f36');
      if (R() < 0.3) { const tx = x0 + 4 + R() * (w - 8), tz = z0 + 4 + R() * (dp - 8); gp.cyl(tx, y + 1.6, tz, 1.7, 3.2, 7, '#3a332b', 1.7); gp.cyl(tx, y + 4.8, tz, 1.8, 1.0, 7, '#2c2620', 0); gp.box(tx, y + 0.8, tz, 2.4, 1.6, 2.4, '#1c1e22'); }
      if (tall) {
        const mh = 8 + R() * 16; gp.box(cx, y + mh / 2, cz, 0.5, mh, 0.5, '#2a2d33'); beacon(cx, y + mh + 0.5, cz);
        if (R() < 0.45) { const c = NEON[(R() * NEON.length) | 0], k = 0.6; glowBox(cx, y + 1.1, z0, w, 0.5, 0.35, c, k); glowBox(cx, y + 1.1, z1, w, 0.5, 0.35, c, k); glowBox(x0, y + 1.1, cz, 0.35, 0.5, dp, c, k); glowBox(x1, y + 1.1, cz, 0.35, 0.5, dp, c, k); }
      }
    };
    const tower = (x0, z0, x1, z1, y0, h, kind, lit) => {
      const c = style(kind, lit), tiers = h - y0 > 96 ? 3 : h - y0 > 40 ? 2 : 1;
      let y = y0;
      for (let t = 0; t < tiers; t++) {
        const top = t === tiers - 1 ? h : Math.round(y0 + (h - y0) * (t === 0 ? 0.44 + R() * 0.2 : 0.78 + R() * 0.1));
        bld(x0, z0, x1, z1, y, top, c); y = top;
        if (t < tiers - 1) {
          if (x1 - x0 > 20) { if (R() < 0.6) x0 += CELL; if (R() < 0.6) x1 -= CELL; if (x1 - x0 > 28 && R() < 0.4) x0 += CELL; }
          if (z1 - z0 > 20) { if (R() < 0.6) z0 += CELL; if (R() < 0.6) z1 -= CELL; if (z1 - z0 > 28 && R() < 0.4) z1 -= CELL; }
        }
      }
      roofKit(x0, z0, x1, z1, h, h > 60);
      if (h > 30 && R() < 0.34) {
        const f = (R() * 4) | 0, word = WORDS[(R() * WORDS.length) | 0], col = NEON[(R() * NEON.length) | 0], hg = 2.6 + R() * 2.2;
        const wide = (f < 2 ? z1 - z0 : x1 - x0); if (word.length * 0.8 * hg < wide - 2) { const sy = y0 + 12 + R() * Math.max(2, (h - y0) * 0.35); sign(word, f === 0 ? x1 : f === 1 ? x0 : (x0 + x1) / 2, sy, f === 2 ? z1 : f === 3 ? z0 : (z0 + z1) / 2, f, hg, col); }
      }
      return c;
    };
    const lampPost = (x, z, dx, dz) => { gp.box(x, 4.1, z, 0.28, 8.2, 0.28, '#2b2e35'); gp.box(x + dx * 0.9, 8.2, z + dz * 0.9, 0.3 + Math.abs(dx) * 1.8, 0.2, 0.3 + Math.abs(dz) * 1.8, '#2b2e35'); glowBox(x + dx * 1.7, 8.0, z + dz * 1.7, 0.7, 0.22, 0.7, [1.0, 0.76, 0.44]); };
    const mast = (x, z, h) => { gp.box(x, h / 2, z, 0.6, h, 0.6, '#30343a'); gp.box(x, h, z, 5, 0.5, 1.2, '#30343a'); glowBox(x - 1.6, h - 0.4, z, 1.2, 0.4, 1.0, [1.0, 0.86, 0.62]); glowBox(x + 1.6, h - 0.4, z, 1.2, 0.4, 1.0, [1.0, 0.86, 0.62]); };
    const pad = (x, y, z, kind) => {
      const c = kind === 'arm' ? [0.35, 0.82, 0.92] : [0.45, 0.90, 0.60];
      gp.disc(x, y + 0.12, z, 12, 20, '#14171c'); gp.disc(x, y + 0.16, z, 12, 20, '#3c4048', 11.2);
      for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; glowBox(x + Math.cos(a) * 12.6, y + 0.3, z + Math.sin(a) * 12.6, 0.7, 0.4, 0.7, c, 0.9); }
      if (kind === 'arm') for (let k = -1; k <= 1; k++) { gg.quad([x - 3.5, y + 0.2, z + k * 3 + 1.2], [x, y + 0.2, z + k * 3 - 1.0], [x, y + 0.2, z + k * 3 - 0.1], [x - 3.5, y + 0.2, z + k * 3 + 2.1], c); gg.quad([x + 3.5, y + 0.2, z + k * 3 + 1.2], [x, y + 0.2, z + k * 3 - 1.0], [x, y + 0.2, z + k * 3 - 0.1], [x + 3.5, y + 0.2, z + k * 3 + 2.1], c); }
      else { gg.quad([x - 4.5, y + 0.2, z - 1.2], [x + 4.5, y + 0.2, z - 1.2], [x + 4.5, y + 0.2, z + 1.2], [x - 4.5, y + 0.2, z + 1.2], c); gg.quad([x - 1.2, y + 0.2, z - 4.5], [x + 1.2, y + 0.2, z - 4.5], [x + 1.2, y + 0.2, z + 4.5], [x - 1.2, y + 0.2, z + 4.5], c); }
      city.pads.push({ x, y: y + 0.2, z, kind });
    };

    /* ---- what stands on each block ---- */
    const YARD = ['#5a2a26', '#27405a', '#2f4a38', '#5a4a26', '#3a3d44', '#4a2f4a', '#6a6258'];
    let padN = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const z = zc(i, j), x0 = i * P + RW / 2, z0 = j * P + RW / 2, x1 = (i + 1) * P - RW / 2, z1 = (j + 1) * P - RW / 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, BS = P - RW;
      const central = 1 - clamp(Math.hypot(i + 0.5 - d.core[0], j + 0.5 - d.core[1]) / d.core[2], 0, 1);
      if (z === 'T') {
        const h = Math.round(44 + central * 104 + R() * 36);
        if (R() < 0.42) { const pc = style(1, 0.5); bld(x0 + 4, z0 + 4, x1 - 4, z1 - 4, 0, 10, pc); tower(x0 + 12, z0 + 12, x1 - 12, z1 - 12, 10, h + 14, R() < 0.7 ? 2 : 1, 0.26 + R() * 0.3); }
        else if (R() < 0.5) { tower(x0 + 4, z0 + 4, cx - 4, z1 - 4, 0, h, R() < 0.6 ? 2 : 1, 0.22 + R() * 0.3); tower(cx + 4, z0 + 4, x1 - 4, z1 - 4, 0, Math.round(h * (0.55 + R() * 0.35)), (R() * 3) | 0, 0.25 + R() * 0.35); }
        else { tower(x0 + 4, z0 + 4, x1 - 4, cz - 4, 0, Math.round(h * (0.6 + R() * 0.4)), (R() * 3) | 0, 0.25 + R() * 0.35); tower(x0 + 4, cz + 4, x1 - 4, z1 - 4, 0, h, R() < 0.6 ? 2 : 1, 0.22 + R() * 0.3); }
      } else if (z === 'M') {
        const base = id === 'terr' ? 26 : 22, span = id === 'terr' ? 22 : 34;
        if (R() < 0.3) { tower(x0 + 4, z0 + 4, x1 - 4, cz - 4, 0, Math.round(base + R() * span + central * 14), (R() * 2) | 0, 0.3 + R() * 0.35); tower(x0 + 4, cz + 4, x1 - 4, z1 - 4, 0, Math.round(base + R() * span), (R() * 3) | 0, 0.3 + R() * 0.3); }
        else for (let q = 0; q < 4; q++) { if (R() < 0.1) continue; const ax = q & 1 ? cx + 4 : x0 + 4, az = q & 2 ? cz + 4 : z0 + 4; tower(ax, az, ax + BS / 2 - 8, az + BS / 2 - 8, 0, Math.round(base + R() * span + central * 12), (R() * 3) | 0, 0.3 + R() * 0.35); }
      } else if (z === 'L' && id === 'terr') {
        // two rows of houses with pitched roofs and gardens between
        for (let r = 0; r < 2; r++) for (let hx = x0 + 2; hx + 12 <= x1; hx += 12) {
          if (R() < 0.08) continue;
          const hz0 = r ? z1 - 16 : z0 + 4, hh = 7 + ((R() * 2) | 0) * 3, sx = snap(hx), c = style(0, 0.5 + R() * 0.3, 0.3 + R() * 0.5);
          bld(sx, snap(hz0), sx + 12, snap(hz0) + 12, 0, hh, c); prism(sx - 0.4, snap(hz0) - 0.4, sx + 12.4, snap(hz0) + 12.4, hh, 3.2, R() < 0.5 ? '#2a1d1a' : '#1f2227');
        }
        for (let k = 0; k < 6; k++) tree(x0 + 6 + R() * (BS - 12), cz - 6 + R() * 12, 0.7 + R() * 0.5);
      } else if (z === 'L') {
        for (let q = 0; q < 4; q++) {
          const ax = q & 1 ? cx + 4 : x0 + 4, az = q & 2 ? cz + 4 : z0 + 4, w = BS / 2 - 8;
          if (R() < 0.22) { for (let k = 0; k < 3; k++) tree(ax + 4 + R() * (w - 8), az + 4 + R() * (w - 8), 0.8 + R() * 0.4); continue; }
          tower(ax, az, ax + w, az + w, 0, Math.round(8 + R() * 13), (R() * 2) | 0, id === 'docks' ? 0.12 + R() * 0.2 : 0.3 + R() * 0.35);
        }
      } else if (z === 'A') {
        // a terrace wrapped round a courtyard, stepping down along each side
        const h = Math.round(20 + R() * 16 + central * 6), c = style(0, 0.5 + R() * 0.25, 0.25 + R() * 0.55), open = (R() * 4) | 0;
        const bar = (ax0, az0, ax1, az1, along) => { for (let s = 0; s < 3; s++) { const f0 = s / 3, f1 = (s + 1) / 3, hh = h - s * 6; if (hh < 9) continue; const bx0 = along ? snap(lerp(ax0, ax1, f0)) : ax0, bx1 = along ? snap(lerp(ax0, ax1, f1)) : ax1, bz0 = along ? az0 : snap(lerp(az0, az1, f0)), bz1 = along ? az1 : snap(lerp(az0, az1, f1)); bld(bx0, bz0, bx1, bz1, 0, hh, c); if (s === 0) roofKit(bx0, bz0, bx1, bz1, hh, false); else gp.box((bx0 + bx1) / 2, hh + 0.4, (bz0 + bz1) / 2, bx1 - bx0, 0.8, bz1 - bz0, '#15221a'); } };
        if (open !== 0) bar(x0 + 4, z0 + 4, x1 - 4, z0 + 16, true);
        if (open !== 1) bar(x0 + 4, z1 - 16, x1 - 4, z1 - 4, true);
        if (open !== 2) bar(x0 + 4, z0 + 16, x0 + 16, z1 - 16, false);
        if (open !== 3) bar(x1 - 16, z0 + 16, x1 - 4, z1 - 16, false);
        for (let k = 0; k < 4; k++) tree(cx - 8 + R() * 16, cz - 8 + R() * 16, 0.8 + R() * 0.5);
      } else if (z === 'P') {
        for (let k = 0; k < 13; k++) tree(x0 + R() * BS, z0 + R() * BS, 0.9 + R() * 0.9);
        if (R() < 0.6) { const lx = x0 + R() * BS, lz = z0 + R() * BS; gp.box(lx, 2, lz, 0.2, 4, 0.2, '#2b2e35'); glowBox(lx, 4.1, lz, 0.6, 0.5, 0.6, [1.0, 0.82, 0.56]); }
      } else if (z === 'Z') {
        gp.cyl(cx, 0, cz, 9, 0.9, 14, '#34373d', 9, '#1a2530'); gp.cyl(cx, 0.9, cz, 2, 2.6, 8, '#3a3d44', 1.2);
        for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; glowBox(cx + Math.cos(a) * 9.4, 0.5, cz + Math.sin(a) * 9.4, 0.5, 0.3, 0.5, [0.45, 0.82, 1.0], 0.8); }
        for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + 0.4; tree(cx + Math.cos(a) * (BS * 0.4), cz + Math.sin(a) * (BS * 0.4), 0.9); }
        for (let k = 0; k < 4; k++) { const kx = cx + (k & 1 ? 1 : -1) * BS * 0.27, kz = cz + (k & 2 ? 1 : -1) * BS * 0.27; gp.box(kx, 1.6, kz, 5, 3.2, 4, '#262a33'); glowBox(kx, 3.4, kz, 5.4, 0.35, 4.4, NEON[k % NEON.length], 0.7); }
        if (R() < 0.7) city.beams.push({ x: cx - 14, y: 1, z: cz + 12, ph: R() * 9 }, { x: cx + 14, y: 1, z: cz - 12, ph: R() * 9 });
      } else if (z === 'H') {
        const h = 12 + ((R() * 3) | 0) * 4, c = style(1, 0.4);
        bld(cx - 20, cz - 20, cx + 20, cz + 20, 0, h, c); pad(cx, h, cz, padN++ % 2 ? 'fix' : 'arm');
        for (let k = 0; k < 4; k++) tree(cx + (k & 1 ? 1 : -1) * (BS / 2 - 5), cz + (k & 2 ? 1 : -1) * (BS / 2 - 5), 0.9);
      } else if (z === 'S' && id === 'quay') {
        // the Spindle: a needle with a lit collar two thirds of the way up
        const c = style(2, 0.5, 0.6);
        gb.cyl(cx, 0, cz, 30, 9, 16, style(1, 0.55, 0.5)); rasterDisc(cx, cz, 30, 9);
        gb.cyl(cx, 9, cz, 8, 176, 12, c); rasterDisc(cx, cz, 8, 185);
        gb.cyl(cx, 128, cz, 8, 12, 12, c, 19); gb.cyl(cx, 140, cz, 19, 10, 12, style(2, 0.8, 0.7)); gb.cyl(cx, 150, cz, 19, 6, 12, c, 9); rasterDisc(cx, cz, 18, 156);
        gp.cyl(cx, 185, cz, 2.2, 34, 6, '#2a2d33', 0.4); beacon(cx, 220, cz); rasterDisc(cx, cz, 2, 219);
        for (let k = 0; k < 12; k++) { const a = (k + 0.5) / 12 * TAU, a2 = (k + 1.5) / 12 * TAU; gg.quad([cx + Math.cos(a) * 19.3, 139.4, cz + Math.sin(a) * 19.3], [cx + Math.cos(a2) * 19.3, 139.4, cz + Math.sin(a2) * 19.3], [cx + Math.cos(a2) * 19.3, 140.6, cz + Math.sin(a2) * 19.3], [cx + Math.cos(a) * 19.3, 140.6, cz + Math.sin(a) * 19.3], [0.30, 0.86, 0.92]); gg.quad([cx + Math.cos(a) * 19.3, 149.6, cz + Math.sin(a) * 19.3], [cx + Math.cos(a2) * 19.3, 149.6, cz + Math.sin(a2) * 19.3], [cx + Math.cos(a2) * 19.3, 150.5, cz + Math.sin(a2) * 19.3], [cx + Math.cos(a) * 19.3, 150.5, cz + Math.sin(a) * 19.3], [1.0, 0.62, 0.26]); }
        city.beams.push({ x: cx + 24, y: 9.5, z: cz + 8, ph: 1 }, { x: cx - 22, y: 9.5, z: cz - 12, ph: 4 });
      } else if (z === 'C') {
        // civic records: a pale stepped block under a copper lantern
        const c = style(0, 0.42, 0.92); let y = 0;
        for (let t = 0; t < 4; t++) { const ins = 4 + t * 8, top = [26, 52, 70, 82][t]; bld(x0 + ins, z0 + ins, x1 - ins, z1 - ins, y, top, c); y = top; gp.box(cx, top + 0.5, cz, BS - ins * 2 + 1.5, 1, BS - ins * 2 + 1.5, '#3a3c40'); }
        gp.box(cx, 87, cz, 8, 9, 8, '#1f3a34', 0.1); glowBox(cx, 83.5, cz, 9, 1.2, 9, [0.45, 0.95, 0.80], 0.8); beacon(cx, 92.5, cz); raster(cx - 4, cz - 4, cx + 4, cz + 4, 91);
        city.beams.push({ x: x0 + 8, y: 1, z: z1 - 6, ph: 2.2 });
      } else if (z === 'S') {
        // Halden Bowl: built once, from its north-west block
        if (zc(i - 1, j) === 'S' || zc(i, j - 1) === 'S') continue;
        const bx = (i + 1) * P, bz = (j + 1) * P, c = style(1, 0.5, 0.55);
        for (let k = 0; k < 20; k++) {
          const a = k / 20 * TAU, rx_ = 62, rz_ = 54, px = bx + Math.cos(a) * rx_, pz = bz + Math.sin(a) * rz_, ta = Math.atan2(Math.cos(a) * rz_, -Math.sin(a) * rx_);
          gb.at(px, 0, pz, ta, 1); gb.box(0, 9, 0, 20.5, 18, 9, c); gb.box(0, 5, -7, 20.5, 10, 7, c); gb.at(0, 0, 0, 0, 1);
          gp.at(px, 0, pz, ta, 1); gp.box(0, 18.6, 0, 21, 1.2, 10, '#262a31'); gp.at(0, 0, 0, 0, 1);
          for (let q = -1; q <= 1; q++) raster(snap(px + Math.cos(ta) * q * 7) - 6, snap(pz + Math.sin(ta) * q * 7) - 6, snap(px + Math.cos(ta) * q * 7) + 6, snap(pz + Math.sin(ta) * q * 7) + 6, 19);
        }
        gg.quad([bx - 40, 0.15, bz - 27], [bx + 40, 0.15, bz - 27], [bx + 40, 0.15, bz + 27], [bx - 40, 0.15, bz + 27], [0.06, 0.20, 0.09]);
        for (const lx of [-40, 0, 40]) gg.quad([bx + lx - 0.35, 0.2, bz - 27], [bx + lx + 0.35, 0.2, bz - 27], [bx + lx + 0.35, 0.2, bz + 27], [bx + lx - 0.35, 0.2, bz + 27], [0.5, 0.6, 0.5]);
        for (const lz of [-27, 27]) gg.quad([bx - 40, 0.2, bz + lz - 0.35], [bx + 40, 0.2, bz + lz - 0.35], [bx + 40, 0.2, bz + lz + 0.35], [bx - 40, 0.2, bz + lz + 0.35], [0.5, 0.6, 0.5]);
        for (let k = 0; k < 4; k++) { const mx_ = bx + (k & 1 ? 1 : -1) * 66, mz_ = bz + (k & 2 ? 1 : -1) * 58; gp.box(mx_, 21, mz_, 1.2, 42, 1.2, '#2a2d33'); glowBox(mx_ - (k & 1 ? 1 : -1) * 1.2, 41, mz_ - (k & 2 ? 1 : -1) * 1.2, 6, 3.5, 6, [1.0, 0.96, 0.86], 0.9); raster(snap(mx_) - 2, snap(mz_) - 2, snap(mx_) + 2, snap(mz_) + 2, 43); city.beams.push({ x: mx_, y: 42, z: mz_, ph: k * 1.7, fix: [bx, bz] }); }
        sign('HALDEN', bx, 14, bz + 59.2, 2, 5, NEON[0]);
      } else if (z === 'Y') {
        for (let rz_ = z0 + 4; rz_ + 4 <= z1 - 4; rz_ += 12) for (let sx = x0 + 4; sx + 12 <= x1 - 4; sx += 16) {
          const lv = R() < 0.16 ? 0 : 1 + ((R() * 4.4) | 0);
          for (let l = 0; l < lv; l++) gp.box(sx + 6, 1.3 + l * 2.6, rz_ + 2, 12, 2.5, 3.3, YARD[(R() * YARD.length) | 0]);
          if (lv) raster(sx, rz_, sx + 12, rz_ + 4, lv * 2.6);
        }
        mast(x0 + 2, z0 + 2, 30); mast(x1 - 2, z1 - 2, 30);
      } else if (z === 'K') {
        const two = R() < 0.6, nine = d.places.wh9 && d.places.wh9[0] === i && d.places.wh9[1] === j;
        for (let s = 0; s < (two ? 2 : 1); s++) {
          const az0 = two ? (s ? cz + 4 : z0 + 8) : z0 + 12, az1 = two ? (s ? z1 - 8 : cz - 4) : z1 - 12, h = 11 + ((R() * 2) | 0) * 2;
          bld(x0 + 8, az0, x1 - 8, az1, 0, h, style(1, 0.07, 0.25 + R() * 0.4)); prism(x0 + 7, az0 - 1, x1 - 7, az1 + 1, h, 4.5, R() < 0.5 ? '#22262c' : '#2a2422'); raster(x0 + 8, snap((az0 + az1) / 2) - 4, x1 - 8, snap((az0 + az1) / 2) + 4, h + 4);
          for (let k = 0; k < 4; k++) { gp.box(x0 + 22 + k * 20, 2.4, az0 - 0.2, 7, 4.8, 0.4, '#14161a'); glowBox(x0 + 22 + k * 20, 5.6, az0 - 0.5, 1.2, 0.4, 0.4, [1.0, 0.80, 0.50]); }
          if (nine && s === 0) sign('NINE', cx, h - 3.5, az0, 3, 4.5, NEON[0]);
        }
        mast(x1 - 3, z0 + 3, 24);
      } else if (z === 'N') {
        for (let q = 0; q < 4; q++) { const tx = snap(cx + (q & 1 ? 26 : -26)), tz = snap(cz + (q & 2 ? 26 : -26)), h = 14 + ((R() * 3) | 0) * 3; gp.cyl(tx, 0, tz, 18, h, 16, q % 2 ? '#585c62' : '#4c5057', 18, '#3a3d42'); gp.cyl(tx, h, tz, 18.5, 0.8, 16, '#2a2d33', 18.5); rasterDisc(tx, tz, 18, h + 0.8); glowBox(tx + 18.4, h - 1, tz, 0.4, 0.5, 0.8, [1.0, 0.82, 0.56]); }
        gp.box(cx, 2.2, cz, BS - 6, 0.8, 1.4, '#3c3f45'); gp.box(cx, 2.2, cz, 1.4, 0.8, BS - 6, '#3c3f45');
      } else if (z === 'R') {
        const flare = d.places.flare && d.places.flare[0] === i && d.places.flare[1] === j;
        for (let k = 0; k < 6; k++) {
          const tx = snap(x0 + 12 + R() * (BS - 24)), tz = snap(z0 + 12 + R() * (BS - 24)), h = 28 + R() * 34, r = 2.4 + R() * 1.6;
          gp.cyl(tx, 0, tz, r, h, 8, '#565a60', r * 0.9); gp.cyl(tx, h, tz, r * 0.9, 2.5, 8, '#44484e', 0.3);
          for (let y = 8; y < h; y += 9) { gp.cyl(tx, y, tz, r + 1.5, 0.4, 8, '#2a2d33', r + 1.5); glowBox(tx + r + 1.4, y + 1.2, tz, 0.4, 0.4, 0.4, [1.0, 0.86, 0.62], 0.9); glowBox(tx - r - 1.4, y + 1.2, tz, 0.4, 0.4, 0.4, [1.0, 0.86, 0.62], 0.9); }
          raster(tx - 4, tz - 4, tx + 4, tz + 4, h + 2); if (h > 48) beacon(tx, h + 3.2, tz);
        }
        for (let k = 0; k < 2; k++) { const tx = x0 + 18 + k * (BS - 36), tz = z1 - 16; gp.ball(tx, 10, tz, 9, '#5e6268', 10); gp.box(tx, 2.5, tz, 10, 5, 10, '#33363c', 0.6); rasterDisc(snap(tx), snap(tz), 8, 19); }
        for (let k = 0; k < 3; k++) { gp.box(cx, 6 + k * 1.2, z0 + 20 + k * 22, BS - 8, 0.7, 1.6, '#474a50'); for (let q = 0; q < 5; q++) gp.box(x0 + 10 + q * (BS - 20) / 4, 3, z0 + 20 + k * 22, 0.5, 6, 0.5, '#33363c'); }
        if (flare) { const fx_ = snap(cx), fz_ = snap(z0 + 8); gp.cyl(fx_, 0, fz_, 1.6, 88, 6, '#4a4d53', 1.0); raster(fx_ - 2, fz_ - 2, fx_ + 2, fz_ + 2, 88); city.smokes.push({ x: fx_, y: 89, z: fz_, kind: 'flare' }); city.places.flareTop = { x: fx_, y: 89, z: fz_ }; }
      } else if (z === 'F') {
        const h = 18 + ((R() * 2) | 0) * 4;
        bld(x0 + 8, z0 + 8, x1 - 8, cz + 8, 0, h, style(0, 0.13, 0.3 + R() * 0.3));
        for (let k = 0; k < 4; k++) { const a0 = x0 + 8 + k * (BS - 16) / 4, a1 = a0 + (BS - 16) / 4; gp.quad([a0, h, z0 + 8], [a0, h, cz + 8], [a1, h + 0.2, cz + 8], [a1, h + 0.2, z0 + 8], '#22252b'); gp.quad([a0, h, z0 + 8], [a0, h, cz + 8], [a0 + 3, h + 5, cz + 8], [a0 + 3, h + 5, z0 + 8], '#2c3037'); gp.quad([a0 + 3, h + 5, z0 + 8], [a0 + 3, h + 5, cz + 8], [a1, h + 0.2, cz + 8], [a1, h + 0.2, z0 + 8], '#1c1f24'); }
        raster(x0 + 8, z0 + 8, x1 - 8, cz + 8, h + 5);
        for (let k = 0; k < 2; k++) { const tx = snap(x0 + 24 + k * 44), tz = snap(z1 - 20), ch = 62 + R() * 24; gp.cyl(tx, 0, tz, 3.6, ch - 8, 9, '#5a5550', 2.9); gp.cyl(tx, ch - 8, tz, 2.9, 4, 9, '#8a3a30', 2.8); gp.cyl(tx, ch - 4, tz, 2.8, 4, 9, '#b8b2a8', 2.7); raster(tx - 4, tz - 4, tx + 4, tz + 4, ch); beacon(tx + 3, ch - 1, tz); city.smokes.push({ x: tx, y: ch + 1, z: tz, kind: 'stack' }); }
        mast(x0 + 4, z1 - 4, 26);
      } else if (z === 'G') {
        // gantry cranes reach out over whichever side is water
        const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]].filter(q => wetC(zc(i + q[0], j + q[1])));
        const control = d.places.control && d.places.control[0] === i && d.places.control[1] === j;
        if (control) { bld(cx - 12, cz - 12, cx + 12, cz + 12, 0, 16, style(1, 0.7, 0.55)); gp.box(cx, 26, cz, 0.6, 20, 0.6, '#2a2d33'); beacon(cx, 36.6, cz); glowBox(cx, 16.4, cz - 12.2, 24, 0.6, 0.4, [0.35, 0.82, 0.92]); raster(cx - 2, cz - 2, cx + 2, cz + 2, 36); city.places.controlTop = { x: cx, y: 16, z: cz }; }
        else if (dirs.length) {
          const q = dirs[0];
          for (const off of [-26, 26]) {
            const gx = cx + q[0] * (BS / 2 - 15) + Math.abs(q[1]) * off, gz = cz + q[1] * (BS / 2 - 15) + Math.abs(q[0]) * off, a = Math.atan2(q[1], q[0]), col = R() < 0.5 ? '#6a5326' : '#3d4f5e';
            gp.at(gx, 0, gz, a, 1);
            for (const lx of [-7, 7]) for (const lz of [-9, 9]) gp.box(lx, 18, lz, 1.6, 36, 1.6, col);
            gp.box(0, 36.5, 0, 17, 2.4, 21, col); gp.box(12, 40, 0, 62, 3, 3.4, col); gp.box(-6, 42.5, 0, 8, 4.5, 6, '#2b2e35'); gp.box(18, 37.2, 0, 4, 2.6, 3, '#23262b'); gp.box(0, 48, 0, 1.2, 14, 1.2, col);
            gp.quad([0, 55, -0.3], [0, 55, 0.3], [40, 41.6, 0.3], [40, 41.6, -0.3], '#23262b'); gp.quad([0, 55, -0.3], [0, 55, 0.3], [-18, 41.6, 0.3], [-18, 41.6, -0.3], '#23262b');
            gp.at(0, 0, 0, 0, 1);
            const ca = Math.cos(a), sa = Math.sin(a);
            glowBox(gx + ca * 18, 36, gz + sa * 18, 1.4, 0.5, 1.4, [1.0, 0.86, 0.62]); glowBox(gx + ca * 34, 38.2, gz + sa * 34, 1.2, 0.4, 1.2, [1.0, 0.86, 0.62]); beacon(gx, 55.6, gz);
            city.slabs.push({ x0: Math.min(gx - ca * 19, gx + ca * 43) - 2, x1: Math.max(gx - ca * 19, gx + ca * 43) + 2, z0: Math.min(gz - sa * 19, gz + sa * 43) - 2, z1: Math.max(gz - sa * 19, gz + sa * 43) + 2, y0: 35, y1: 45 });
          }
          for (let k = 0; k < 5; k++) gp.box(x0 + 10 + R() * (BS - 20), 1.3, z0 + 10 + R() * (BS - 20), 12, 2.5, 3.3, YARD[(R() * YARD.length) | 0]);
        } else { mast(cx, cz, 28); for (let k = 0; k < 6; k++) gp.box(x0 + 10 + R() * (BS - 20), 1.3, z0 + 10 + R() * (BS - 20), 12, 2.5, 3.3, YARD[(R() * YARD.length) | 0]); }
      } else if (z === 'V') {
        // a freighter at anchor
        const sx = i * P + 16, sz = (j + 0.5) * P, Ls = 104, hull = R() < 0.5 ? '#3a1c1a' : '#1c2a3a';
        const st = [[0, 5, 9], [8, 8, 8], [84, 8, 8], [96, 6, 9], [Ls, 0.6, 10.5]];
        for (let k = 0; k < st.length - 1; k++) { const a = st[k], b = st[k + 1]; for (const s of [1, -1]) { gp.quad([sx + a[0], a[2], sz + s * a[1]], [sx + b[0], b[2], sz + s * b[1]], [sx + b[0], -1.4, sz + s * b[1] * 0.8], [sx + a[0], -1.4, sz + s * a[1] * 0.8], hull); gp.quad([sx + a[0], a[2], sz + s * a[1]], [sx + b[0], b[2], sz + s * b[1]], [sx + b[0], b[2] - 1, sz + s * b[1]], [sx + a[0], a[2] - 1, sz + s * a[1]], '#15171b'); } gp.quad([sx + a[0], a[2] - 0.8, sz - a[1]], [sx + b[0], b[2] - 0.8, sz - b[1]], [sx + b[0], b[2] - 0.8, sz + b[1]], [sx + a[0], a[2] - 0.8, sz + a[1]], '#2c2f35'); }
        gp.quad([sx, 9, sz - 5], [sx, 9, sz + 5], [sx, -1.4, sz + 4], [sx, -1.4, sz - 4], hull);
        gp.box(sx + 12, 15, sz, 12, 14, 13, '#c9c5ba'); gp.box(sx + 12, 23, sz, 9, 2.4, 16, '#b9b5aa'); gp.cyl(sx + 7, 22, sz, 2, 7, 8, '#8a3a30', 1.8); gp.box(sx + 14, 28, sz, 0.4, 8, 0.4, '#2a2d33');
        glowBox(sx + 18.1, 17, sz, 0.3, 0.9, 11, [1.0, 0.84, 0.58], 0.9); glowBox(sx + 18.1, 13, sz, 0.3, 0.9, 11, [1.0, 0.84, 0.58], 0.7); glowBox(sx + 16.6, 23.2, sz, 0.3, 1.0, 14, [0.62, 0.86, 1.0], 0.9); beacon(sx + 14, 32.4, sz);
        for (let cxn = sx + 24; cxn + 12 <= sx + 86; cxn += 14) for (let r = -1; r <= 1; r++) { const lv = (R() * 3.6) | 0; for (let l = 0; l < lv; l++) gp.box(cxn + 6, 8.6 + l * 2.6, sz + r * 4.4, 12, 2.5, 3.6, YARD[(R() * YARD.length) | 0]); }
        raster(snap(sx), snap(sz) - 8, snap(sx) + 104, snap(sz) + 8, 8.5); raster(snap(sx) + 24, snap(sz) - 8, snap(sx) + 88, snap(sz) + 8, 16); raster(snap(sx) + 4, snap(sz) - 8, snap(sx) + 20, snap(sz) + 8, 25);
      } else if (z === 'B') {
        // the Tidewall: piers with gate leaves hung between them
        const pz = (j + 0.5) * P, piers = zc(i - 1, j) === 'B' ? [i + 1] : [i, i + 1];
        for (const pi of piers) {
          const px = pi * P;
          gp.box(px, 16, pz, 24, 35.4, 40, '#3c4046', 0.9, 0.94, '#2c2f34'); gp.box(px, 36, pz, 14, 5, 18, '#33363c'); raster(px - 12, pz - 20, px + 12, pz + 20, 34); raster(px - 8, pz - 8, px + 8, pz + 8, 38.5);
          glowBox(px, 30, pz - 19.2, 16, 0.5, 0.4, [1.0, 0.68, 0.34], 0.9); glowBox(px, 30, pz + 19.2, 16, 0.5, 0.4, [1.0, 0.68, 0.34], 0.9); beacon(px - 6, 39.2, pz); beacon(px + 6, 39.2, pz);
          (city.places.piers || (city.places.piers = [])).push({ x: px, y: 38.5, z: pz });
        }
        gp.box((i + 0.5) * P, 9, pz, P - 24, 14, 5, '#4a4e55'); for (let k = 0; k < 5; k++) gp.box(i * P + 22 + k * 21, 9, pz, 1.2, 14.4, 5.6, '#33363c');
        gp.box((i + 0.5) * P, 31, pz + 10, P - 22, 1.6, 4, '#2c2f34');
        city.slabs.push({ x0: i * P + 12, x1: (i + 1) * P - 12, z0: pz - 3, z1: pz + 3, y0: 1.5, y1: 16.5 }, { x0: i * P + 12, x1: (i + 1) * P - 12, z0: pz + 8, z1: pz + 12, y0: 30, y1: 32.2 });
      }
    }
    /* lock houses stand in the canal beside the north bank */
    if (d.locks) { city.places.locks = []; const j = d.map.findIndex(r => r[0] === 'W' && r[r.length - 1] === 'W'); for (const i of d.locks) { const lx = snap((i + 0.5) * P), lz = snap(j * P + RW / 2 + 10); gp.box(lx, -0.2, lz, 14, 2, 14, '#33363c'); bld(lx - 4, lz - 4, lx + 4, lz + 4, 0, 7, style(0, 0.7, 0.6)); prism(lx - 4.6, lz - 4.6, lx + 4.6, lz + 4.6, 7, 2.6, '#2a1d1a'); gp.box(lx, 0.4, lz - 9, 3, 0.5, 6, '#3c3f45'); glowBox(lx, 5.2, lz + 4.2, 1.6, 0.5, 0.3, [1.0, 0.80, 0.50]); city.places.locks.push({ x: lx, y: 7, z: lz }); } }

    /* ---- street lamps, on alternate sides, exactly where the street surface puts their pools of light ---- */
    const L = d.L;
    for (let k = 0; k <= N; k++) for (let s = 0; s < N; s++) {
      for (let ax = 0; ax < 2; ax++) {
        if (!(ax ? rz : rx)[k][s]) continue;
        for (let m = Math.ceil((s * P + RW / 2 + 2) / L - 0.5); (m + 0.5) * L < (s + 1) * P - RW / 2 - 2; m++) {
          const side = mod(m + k, 2) < 0.5 ? 1 : -1, al = (m + 0.5) * L, ac = k * P + side * (RW / 2 + 0.8);
          if (ax) lampPost(ac, al, -side, 0); else lampPost(al, ac, 0, -side);
        }
      }
    }
    /* ---- elevated lines: an expressway deck or a rail beam on pylons ---- */
    for (const e of d.elev) {
      const c0 = e.k * P, a0 = e.a * P, a1 = e.b * P, hw = e.kind === 'road' ? RW * 0.42 : 1.4, y = e.y, col = '#2b2e34';
      const bx = (u0, u1, v0, v1, yy, hh, cc) => e.ax ? gp.box((v0 + v1) / 2 + c0, yy, (u0 + u1) / 2, v1 - v0, hh, u1 - u0, cc) : gp.box((u0 + u1) / 2, yy, (v0 + v1) / 2 + c0, u1 - u0, hh, v1 - v0, cc);
      if (e.kind === 'road') {
        if (e.ax) gd.quad([c0 - hw, y, a0], [c0 + hw, y, a0], [c0 + hw, y, a1], [c0 - hw, y, a1], [0.13, 0, 0]); else gd.quad([a0, y, c0 - hw], [a1, y, c0 - hw], [a1, y, c0 + hw], [a0, y, c0 + hw], [0.03, 0, 0]);
        bx(a0, a1, -hw, hw, y - 0.75, 1.4, col); bx(a0, a1, -hw - 0.3, -hw + 0.3, y + 0.5, 1.2, '#3a3d44'); bx(a0, a1, hw - 0.3, hw + 0.3, y + 0.5, 1.2, '#3a3d44');
        for (let u = a0 + 16; u < a1; u += 32) { bx(u - 1, u + 1, -1, 1, (y - 1.4) / 2, y - 1.4, '#30333a'); bx(u - 1.6, u + 1.6, -hw * 0.8, hw * 0.8, y - 1.9, 1.0, '#30333a'); }
        for (let u = a0 + 8; u < a1; u += 16) for (const s of [-1, 1]) { const gx = e.ax ? c0 + s * (hw + 0.05) : u, gz = e.ax ? u : c0 + s * (hw + 0.05); glowBox(gx, y + 1.25, gz, 0.4, 0.25, 0.4, [1.0, 0.74, 0.42], 0.9); }
      } else {
        bx(a0, a1, -hw, hw, y - 0.8, 1.6, '#3a3d44');
        for (let u = a0 + 20; u < a1; u += 40) { bx(u - 0.9, u + 0.9, -0.9, 0.9, (y - 1.6) / 2, y - 1.6, '#30333a'); bx(u - 1.4, u + 1.4, -2.4, 2.4, y - 1.9, 0.8, '#30333a'); }
      }
      const s = e.ax ? { x0: c0 - hw - 0.5, x1: c0 + hw + 0.5, z0: a0, z1: a1 } : { x0: a0, x1: a1, z0: c0 - hw - 0.5, z1: c0 + hw + 0.5 };
      s.y0 = y - 1.6; s.y1 = y + (e.kind === 'road' ? 1.3 : 4.2); city.slabs.push(s);
    }
    /* bridges get rails and piers */
    for (const b of d.bridges) { const c0 = b[1] * P, u0 = b[2] * P + RW / 2, u1 = (b[2] + 1) * P - RW / 2; for (const s of [-1, 1]) { if (b[0]) gp.box(c0 + s * (RW / 2 - 0.3), 0.6, (u0 + u1) / 2, 0.5, 1.2, u1 - u0 + RW, '#3a3d44'); else gp.box((u0 + u1) / 2, 0.6, c0 + s * (RW / 2 - 0.3), u1 - u0 + RW, 1.2, 0.5, '#3a3d44'); } for (const u of [u0 + 12, u1 - 12]) { if (b[0]) gp.box(c0, -1.5, u, RW - 4, 3, 5, '#2a2d33'); else gp.box(u, -1.5, c0, 5, 3, RW - 4, '#2a2d33'); } if (b[0]) gp.box(c0, -0.4, (u0 + u1) / 2, RW, 0.8, u1 - u0 + RW, '#30333a'); else gp.box((u0 + u1) / 2, -0.4, c0, u1 - u0 + RW, 0.8, RW, '#30333a'); }

    /* ---- beyond the district: more city fading into the haze, and open water where the map says sea ---- */
    const EXT = 1500, frame = (x0, z0, x1, z1) => gd.quad([x0, -0.02, z0], [x1, -0.02, z0], [x1, -0.02, z1], [x0, -0.02, z1], [0.35, 0, 0]);
    for (let s = 0; s < N; s++) {
      const lo = s * P - (s === 0 ? RW / 2 : 0), hi = (s + 1) * P + (s === N - 1 ? RW / 2 : 0);
      if (!wetC(zc(-1, s)) && !wetC(zc(0, s))) frame(-EXT, lo, -RW / 2, hi);
      if (!wetC(zc(N, s)) && !wetC(zc(N - 1, s))) frame(size + RW / 2, lo, size + EXT, hi);
      if (!wetC(zc(s, -1)) && !wetC(zc(s, 0))) frame(lo, -EXT, hi, -RW / 2);
      if (!wetC(zc(s, N)) && !wetC(zc(s, N - 1))) frame(lo, size + RW / 2, hi, size + EXT);
    }
    const seaN = d.sea.indexOf('N') >= 0, seaS = d.sea.indexOf('S') >= 0, seaW = d.sea.indexOf('W') >= 0, seaE = d.sea.indexOf('E') >= 0;
    if (!seaN && !seaW) frame(-EXT, -EXT, -RW / 2, -RW / 2); if (!seaN && !seaE) frame(size + RW / 2, -EXT, size + EXT, -RW / 2);
    if (!seaS && !seaW) frame(-EXT, size + RW / 2, -RW / 2, size + EXT); if (!seaS && !seaE) frame(size + RW / 2, size + RW / 2, size + EXT, size + EXT);
    for (let k = 0; k < 420; k++) {
      const side = (R() * 4) | 0, u = -300 + R() * (size + 600), far = 26 + Math.pow(R(), 1.6) * 520, w = 16 + R() * 30, dp = 16 + R() * 30;
      const x = side === 0 ? -far - w : side === 1 ? size + far : u, z = side === 2 ? -far - dp : side === 3 ? size + far : u;
      const edge = side < 2 ? zc(side === 0 ? 0 : N - 1, clamp(Math.floor(z / P), 0, N - 1)) : zc(clamp(Math.floor(x / P), 0, N - 1), side === 2 ? 0 : N - 1);
      if ((side === 0 && seaW) || (side === 1 && seaE) || (side === 2 && seaN) || (side === 3 && seaS) || wetC(edge)) continue;
      const tall = id === 'quay' ? 20 + R() * 70 * (1 - far / 700) : id === 'docks' ? 10 + R() * 22 : 12 + R() * 30;
      gb.box(x + w / 2, tall / 2, z + dp / 2, w, tall, dp, style((R() * 3) | 0, 0.2 + R() * 0.3)); if (tall > 60) beacon(x + w / 2, tall + 1, z + dp / 2);
    }

    /* ---- the chart: one pixel per four metres ---- */
    city.mini = gfx.layer(HN, HN, (c) => {
      const img = c.createImageData(HN, HN), px = img.data, base = [[8, 22, 40], [26, 31, 42], [26, 31, 42], [30, 35, 47], [18, 23, 32], [28, 31, 38], [14, 34, 24], [24, 26, 31]];
      for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
        const h = hm[j * HN + i], k = (j * HN + i) * 4; let r, g, b;
        if (h > 2.5) { const s = 0.42 + Math.min(1, h / 120) * 0.58; r = 62 * s; g = 86 * s; b = 108 * s; } else { const q = base[lat[latIx(j * CELL + 2) * LN + latIx(i * CELL + 2)]]; r = q[0]; g = q[1]; b = q[2]; }
        px[k] = r; px[k + 1] = g; px[k + 2] = b; px[k + 3] = 255;
      }
      c.putImageData(img, 0, 0);
    });
    for (const k in d.places) { const q = d.places[k], x = (q[0] + 0.5) * P, z = (q[1] + 0.5) * P; if (!city.places[k]) city.places[k] = { x, z, y: Math.max(0, hm[clamp(Math.floor(z / CELL), 0, HN - 1) * HN + clamp(Math.floor(x / CELL), 0, HN - 1)]) }; }
    city.mesh.ground = gd.build(); city.mesh.bld = gb.build(); city.mesh.props = gp.build(); city.mesh.glow = gg.build(); city.mesh.blink = gk.build();
    city.tris = (gd.v.length + gb.v.length + gp.v.length + gg.v.length + gk.v.length) / 21;
    return city;
  }
  /* height of whatever stands at (x, z): roof, deck of a ship, the ground, or the water */
  function hAt(city, x, z) { if (x < 0 || z < 0 || x >= city.size || z >= city.size) return 0; return city.hm[((z / CELL) | 0) * city.HN + ((x / CELL) | 0)]; }
  /* the road grid as a graph: shortest run of junctions from one to another */
  function roadPath(city, a, b) {
    const N1 = city.N + 1, from = new Int16Array(N1 * N1).fill(-1), q = [a[1] * N1 + a[0]], goal = b[1] * N1 + b[0];
    from[q[0]] = q[0];
    for (let h = 0; h < q.length; h++) {
      const n = q[h], i = n % N1, j = (n / N1) | 0;
      if (n === goal) break;
      const tryN = (ni, nj, ok) => { if (!ok) return; const m = nj * N1 + ni; if (from[m] < 0) { from[m] = n; q.push(m); } };
      tryN(i + 1, j, i < city.N && city.rx[j][i]); tryN(i - 1, j, i > 0 && city.rx[j][i - 1]); tryN(i, j + 1, j < city.N && city.rz[i][j]); tryN(i, j - 1, j > 0 && city.rz[i][j - 1]);
    }
    if (from[goal] < 0) return null;
    const out = []; for (let n = goal; ; n = from[n]) { out.push([n % N1, (n / N1) | 0]); if (from[n] === n) break; }
    return out.reverse();
  }
  /* a drive through the given junctions, as a flat list of points in metres */
  function routeVia(city, nodes) {
    const pts = [];
    for (let k = 0; k < nodes.length - 1; k++) { const leg = roadPath(city, nodes[k], nodes[k + 1]) || [nodes[k], nodes[k + 1]]; for (let n = k ? 1 : 0; n < leg.length; n++) pts.push(leg[n][0] * city.P, leg[n][1] * city.P); }
    return pts;
  }

  /* ---------- models (nose toward +x) ---------- */
  let M = null;
  /* an eight-sided hull through sections [x, half width, bottom, top] */
  function loft(g, st, top, side, belly, stripe) {
    const ring = s => { const x = s[0], w = s[1], y0 = s[2], y1 = s[3], h = y1 - y0; return [[x, y1, -w * 0.5], [x, y1, w * 0.5], [x, y1 - h * 0.28, w], [x, y0 + h * 0.3, w], [x, y0, w * 0.5], [x, y0, -w * 0.5], [x, y0 + h * 0.3, -w], [x, y1 - h * 0.28, -w]]; };
    const cols = [top, side, stripe === true ? '#ffffff' : stripe || side, belly, belly, belly, stripe === true ? '#ffffff' : stripe || side, side];
    for (let i = 0; i < st.length - 1; i++) {
      const a = ring(st[i]), b = ring(st[i + 1]);
      for (let k = 0; k < 8; k++) { const k2 = (k + 1) % 8; g.paint = stripe === true && (k === 2 || k === 6) ? 1 : 0; g.quad(a[k], b[k], b[k2], a[k2], cols[k]); }
    }
    g.paint = 0;
    for (const s of [st[0], st[st.length - 1]]) { const r = ring(s), c = [s[0], (s[2] + s[3]) / 2, 0]; for (let k = 0; k < 8; k++) g.tri(c, r[k], r[(k + 1) % 8], side); }
  }
  function duct(g, x, y, z, r, col) { g.cyl(x, y - 0.4, z, r, 0.8, 10, col, r * 1.04); g.cyl(x, y - 0.42, z, r * 0.22, 0.9, 6, '#101216', r * 0.16); for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + 0.4; g.quad([x + Math.cos(a) * r, y - 0.1, z + Math.sin(a) * r], [x + Math.cos(a + 0.12) * r, y - 0.1, z + Math.sin(a + 0.12) * r], [x, y - 0.05, z], [x, y - 0.12, z], '#1a1d22'); } }
  function wheels(g, xs, w, r) { for (const x of xs) for (const s of [-1, 1]) g.rodZ(x, r, s * w, r, 0.5, 7, '#0c0d10'); }
  function gunshipGeo(g, L, wing) {
    const a = '#24272e', b = '#1b1d23', bel = '#101216';
    loft(g, [[-5.6, 0.3, 0.1, 0.9], [-3.2, 0.7, -0.4, 1.1], [-0.8, 1.2, -0.9, 1.2], [1.6, 1.15, -0.95, 1.0], [3.4, 0.8, -0.8, 0.55], [5.0, 0.3, -0.5, 0.0]], a, b, bel, true);
    g.box(2.3, 0.86, 0, 1.9, 0.5, 1.5, '#0a0d12', 0.55);                                   // canopy slab
    for (const s of [-1, 1]) {
      g.quad([-0.6, 0.3, s * 1.1], [1.4, 0.2, s * 1.1], [0.2, 0.05, s * (3.6 + wing)], [-1.4, 0.15, s * (3.6 + wing)], b); g.quad([-0.6, 0.1, s * 1.1], [1.4, 0.0, s * 1.1], [0.2, -0.1, s * (3.6 + wing)], [-1.4, 0.0, s * (3.6 + wing)], bel);
      duct(g, -2.6, 0.5, s * 2.1, 1.25, '#15171c');
      g.box(-3.9, 0.6, s * 2.1, 2.6, 0.3, 0.3, a); g.quad([-4.6, 0.7, s * 2.1], [-5.6, 0.7, s * 2.1], [-6.0, 2.3, s * 2.5], [-5.2, 2.3, s * 2.5], b);                           // boom and fin
      g.rod(0.6, -0.35, s * 2.6, 0.14, 2.0, 5, '#8a8d92', 0.05); g.rod(0.2, -0.35, s * 3.3, 0.26, 1.5, 6, '#2e3138');
      g.box(0.3, -1.3, s * 0.85, 3.0, 0.12, 0.14, '#0d0e11'); g.box(1.2, -1.05, s * 0.85, 0.12, 0.5, 0.12, '#0d0e11'); g.box(-0.8, -1.05, s * 0.85, 0.12, 0.5, 0.12, '#0d0e11');
    }
    g.ball(3.6, -0.85, 0, 0.42, '#0d0e11', 6); g.rod(4.5, -0.9, 0, 0.1, 1.7, 5, '#0d0e11');
    void L;
  }
  function buildModels() {
    M = {};
    let g = G3.geo(); g.jit = 0.04;
    /* the Nightjar: Vesper Flight's patrol craft */
    const hullA = '#333b46', hullB = '#272d36', bel = '#14171c';
    loft(g, [[-5.4, 0.16, 0.3, 0.8], [-3.2, 0.42, -0.05, 0.95], [-1.3, 0.98, -0.8, 1.08], [1.3, 1.06, -0.88, 1.06], [2.9, 0.86, -0.78, 0.74], [4.3, 0.44, -0.5, 0.22], [5.1, 0.12, -0.3, -0.04]], hullA, hullB, bel, true);
    g.box(2.25, 0.98, 0, 1.9, 0.62, 1.34, '#0b1820', 0.62); g.box(3.45, 0.5, 0, 0.9, 0.5, 1.0, '#0b1820', 0.5);
    g.box(0.2, 1.2, 0, 2.2, 0.34, 1.1, hullB, 0.8);                                         // engine hump
    for (const s of [-1, 1]) {
      g.quad([-1.0, 0.62, s * 0.9], [0.9, 0.62, s * 0.9], [0.5, 0.66, s * 2.3], [-0.9, 0.66, s * 2.3], hullA); g.quad([-1.0, 0.42, s * 0.9], [0.9, 0.42, s * 0.9], [0.5, 0.5, s * 2.3], [-0.9, 0.5, s * 2.3], bel);
      g.quad([0.9, 0.62, s * 0.9], [0.5, 0.66, s * 2.3], [0.5, 0.5, s * 2.3], [0.9, 0.42, s * 0.9], hullB);
      duct(g, -0.2, 0.6, s * 3.45, 1.32, '#1a1e24'); g.paint = 1; g.cyl(-0.2, 0.52, s * 3.45, 1.37, 0.14, 10, '#ffffff', 1.37); g.paint = 0;
      g.quad([-4.4, 0.7, s * 0.2], [-5.4, 0.7, s * 0.15], [-6.0, 2.2, s * 1.35], [-5.1, 2.2, s * 1.35], hullB); g.quad([-4.4, 0.72, s * 0.2], [-5.4, 0.72, s * 0.15], [-6.0, 2.22, s * 1.35], [-5.1, 2.22, s * 1.35], hullA);
      g.box(0.5, -0.18, s * 1.55, 1.3, 0.12, 1.0, hullB); g.rod(0.8, -0.44, s * 1.35, 0.13, 2.0, 5, '#c5c8cc', 0.05); g.rod(0.8, -0.44, s * 1.8, 0.13, 2.0, 5, '#c5c8cc', 0.05);
      g.rod(0.4, -0.5, s * 2.4, 0.3, 1.5, 7, '#3b4049'); g.rod(1.16, -0.5, s * 2.4, 0.24, 0.06, 7, '#0c0d10');
      g.box(0.4, -1.32, s * 0.82, 3.3, 0.12, 0.15, '#0e1013'); g.box(1.4, -1.08, s * 0.82, 0.12, 0.5, 0.12, '#0e1013'); g.box(-0.7, -1.08, s * 0.82, 0.12, 0.5, 0.12, '#0e1013');
    }
    g.ball(3.5, -0.82, 0, 0.4, '#0e1013', 6); g.rod(4.5, -0.86, 0, 0.09, 1.9, 5, '#0e1013'); g.cyl(2.0, -1.0, 0, 0.3, 0.3, 6, '#0e1013', 0.36);
    M.craft = g.build();
    g = G3.geo();
    g.box(-0.2, 0.62, -4.8, 0.3, 0.14, 0.14, [1.0, 0.15, 0.10]); g.box(-0.2, 0.62, 4.8, 0.3, 0.14, 0.14, [0.2, 1.0, 0.35]); g.box(-5.6, 2.25, 0, 0.2, 0.14, 0.14, [0.9, 0.95, 1.0]);
    g.box(2.25, 1.08, 0, 1.5, 0.36, 1.0, [0.07, 0.16, 0.19]); g.box(2.0, -1.06, 0, 0.3, 0.12, 0.3, [0.85, 0.95, 1.0]);
    M.craftL = g.build();
    g = G3.geo(); g.disc(0, 0, 0, 1, 14, '#9fb2c2'); M.rotor = g.build();
    /* Ashgrove machines */
    g = G3.geo(); g.jit = 0.04; gunshipGeo(g, 1, 0); M.gunship = g.build();
    g = G3.geo(); g.box(2.3, 0.98, 0, 1.6, 0.2, 1.2, [1.0, 0.16, 0.10]); for (const s of [-1, 1]) g.box(-2.6, 0.08, s * 2.1, 1.2, 0.08, 1.2, [1.0, 0.45, 0.14]); g.box(-5.9, 2.35, 2.5, 0.2, 0.12, 0.12, [1.0, 0.15, 0.1]); g.box(-5.9, 2.35, -2.5, 0.2, 0.12, 0.12, [1.0, 0.15, 0.1]); M.gunshipL = g.build();
    g = G3.geo(); g.jit = 0.04; gunshipGeo(g, 1, 2.2);
    for (const s of [-1, 1]) { duct(g, 0.2, 0.2, s * 5.2, 1.45, '#15171c'); g.box(-1.0, 1.0, s * 0.9, 3.4, 0.5, 0.5, '#2a2d34'); g.quad([1.4, 0.1, s * 3.0], [3.0, 0.0, s * 1.0], [3.0, -0.2, s * 1.0], [1.4, -0.1, s * 3.0], '#101216'); }
    g.box(-1.6, 1.5, 0, 2.6, 0.4, 0.9, '#1b1d23', 0.7); M.cormorant = g.build();
    g = G3.geo(); g.box(2.3, 0.98, 0, 1.6, 0.2, 1.2, [1.0, 0.16, 0.10]); for (const s of [-1, 1]) { g.box(-2.6, 0.08, s * 2.1, 1.2, 0.08, 1.2, [1.0, 0.45, 0.14]); g.box(0.2, -0.22, s * 5.2, 1.4, 0.08, 1.4, [1.0, 0.45, 0.14]); g.box(0.1, 0.1, s * 5.9, 1.6, 0.1, 0.1, [1.0, 0.2, 0.12]); } M.cormorantL = g.build();
    g = G3.geo(); g.jit = 0.05;
    g.ball(0, 0, 0, 0.95, '#23262c', 8, 0.7); g.box(0.2, -0.5, 0, 0.9, 0.5, 0.7, '#15171b');
    for (let k = 0; k < 4; k++) { const sx = k & 1 ? 1 : -1, sz = k & 2 ? 1 : -1; g.quad([0.3 * sx, 0.1, 0.3 * sz], [1.7 * sx, 0.25, 1.7 * sz], [1.7 * sx, 0.1, 1.7 * sz], [0.3 * sx, -0.1, 0.3 * sz], '#2c3037'); g.cyl(1.7 * sx, 0.1, 1.7 * sz, 0.95, 0.28, 8, '#191b20', 0.98); g.cyl(1.7 * sx, 0.1, 1.7 * sz, 0.16, 0.34, 5, '#0c0d10', 0.12); }
    g.rod(1.1, -0.45, 0, 0.09, 1.0, 5, '#0c0d10'); M.drone = g.build();
    g = G3.geo(); g.box(0.86, 0.06, 0, 0.14, 0.2, 0.62, [1.0, 0.16, 0.10]); g.box(-0.9, 0.3, 0, 0.12, 0.1, 0.1, [1.0, 0.4, 0.2]); M.droneL = g.build();
    g = G3.geo(); g.jit = 0.04;
    g.box(0, 0, 0, 7.5, 2.4, 5.0, '#2a2d34', 0.9); g.box(0, -2.4, 0, 5.4, 2.6, 3.8, '#4a3a24'); g.box(0, -2.4, 0, 5.6, 0.3, 4.0, '#15171b'); g.box(3.9, 0.2, 0, 0.6, 1.0, 2.6, '#0b1820');
    for (let k = 0; k < 4; k++) { const sx = k & 1 ? 1 : -1, sz = k & 2 ? 1 : -1; g.box(3.9 * sx, 0.3, 3.2 * sz, 2.2, 0.4, 2.2, '#22252b'); duct(g, 4.6 * sx, 0.6, 4.2 * sz, 2.2, '#17191e'); }
    M.lifter = g.build();
    g = G3.geo(); for (let k = 0; k < 4; k++) { const sx = k & 1 ? 1 : -1, sz = k & 2 ? 1 : -1; g.box(4.6 * sx, 0.05, 4.2 * sz, 1.8, 0.08, 1.8, [1.0, 0.55, 0.16]); } g.box(4.24, 0.2, 0, 0.1, 0.5, 2.2, [1.0, 0.7, 0.3]); M.lifterL = g.build();
    g = G3.geo(); g.jit = 0.04;
    g.cyl(0, 0, 0, 2.4, 1.0, 8, '#2b2e35', 2.0); g.box(0, 1.9, 0, 2.6, 1.8, 2.4, '#33373f', 0.85); g.rod(2.3, 2.2, 0.5, 0.14, 3.0, 5, '#0e1013'); g.rod(2.3, 2.2, -0.5, 0.14, 3.0, 5, '#0e1013'); g.box(-1.0, 3.2, 0, 0.2, 1.0, 1.6, '#23262b'); g.paint = 1; g.box(0, 1.3, 0, 2.7, 0.3, 2.5, '#ffffff'); g.paint = 0;
    M.turret = g.build();
    g = G3.geo(); g.box(1.32, 2.1, 0, 0.1, 0.4, 1.2, [1.0, 0.16, 0.10]); M.turretL = g.build();
    /* road vehicles: wheels on y = 0 */
    const veh = (len, wid, hgt, cab, kind) => {
      const q = G3.geo(); q.jit = 0.03;
      const xs = kind === 'truck' ? [len * 0.38, -len * 0.05, -len * 0.36] : kind === 'apc' ? [len * 0.32, 0, -len * 0.32] : [len * 0.3, -len * 0.3];
      wheels(q, xs, wid / 2 - 0.1, kind === 'car' ? 0.42 : 0.6);
      if (kind === 'truck') {
        q.paint = 1; q.box(len * 0.36, 1.75, 0, len * 0.22, 2.3, wid, '#ffffff', 0.9); q.paint = 0; q.box(len * 0.42, 2.25, 0, len * 0.1, 0.9, wid * 0.9, '#0a1319');
        q.box(-len * 0.12, 2.25, 0, len * 0.72, 3.1, wid, '#8a8c8f'); q.box(-len * 0.12, 0.75, 0, len * 0.74, 0.3, wid * 0.8, '#15171b'); q.box(-len * 0.12, 2.25, 0, len * 0.722, 0.25, wid * 1.01, '#5c5e62');
      } else if (kind === 'apc') {
        q.paint = 1; q.box(0, 1.5, 0, len, 1.6, wid, '#ffffff', 0.9, 0.82); q.paint = 0; q.box(len * 0.2, 2.5, 0, len * 0.4, 0.6, wid * 0.7, '#2a2d33', 0.8); q.box(len * 0.42, 1.9, 0, 0.3, 0.5, wid * 0.7, '#0a1319'); q.box(-len * 0.2, 2.45, 0, len * 0.3, 0.3, wid * 0.5, '#1c1e22'); q.box(0, 0.85, 0, len * 0.96, 0.5, wid * 0.96, '#15171b');
      } else if (kind === 'gun') {
        q.paint = 1; q.box(len * 0.2, 1.3, 0, len * 0.55, 1.2, wid, '#ffffff', 0.92); q.paint = 0; q.box(len * 0.16, 2.2, 0, len * 0.3, 0.8, wid * 0.9, '#0a1319', 0.8); q.box(-len * 0.28, 1.0, 0, len * 0.44, 0.7, wid, '#2a2d33');
        q.cyl(-len * 0.28, 1.35, 0, 0.7, 0.9, 7, '#1c1e22', 0.5); q.rod(-len * 0.28 + 1.3, 2.5, 0.25, 0.1, 2.6, 5, '#0e1013'); q.rod(-len * 0.28 + 1.3, 2.5, -0.25, 0.1, 2.6, 5, '#0e1013'); q.box(-len * 0.28, 2.5, 0, 0.9, 0.6, 1.0, '#23262b');
      } else {
        q.paint = 1; q.box(0, hgt * 0.42, 0, len, hgt * 0.5, wid, '#ffffff', 0.96); q.box(-len * (kind === 'van' ? 0.08 : 0.06), hgt * 0.82, 0, len * cab, hgt * 0.36, wid * 0.92, '#ffffff', 0.84); q.paint = 0;
        q.box(-len * (kind === 'van' ? 0.08 : 0.06) + len * cab * 0.46, hgt * 0.82, 0, 0.14, hgt * 0.26, wid * 0.8, '#0a1319'); q.box(0, hgt * 0.18, 0, len * 0.98, 0.2, wid * 0.98, '#111317');
      }
      return q.build();
    };
    const vehL = (len, wid, y) => { const q = G3.geo(); for (const s of [-1, 1]) { q.box(len / 2 + 0.03, y, s * wid * 0.34, 0.08, 0.24, 0.42, [1.0, 0.93, 0.72]); q.box(-len / 2 - 0.03, y, s * wid * 0.36, 0.08, 0.2, 0.36, [1.0, 0.10, 0.06]); } return q.build(); };
    M.car = veh(4.6, 1.9, 1.5, 0.5, 'car'); M.carL = vehL(4.6, 1.9, 0.75);
    M.van = veh(5.8, 2.1, 2.3, 0.82, 'van'); M.vanL = vehL(5.8, 2.1, 0.95);
    M.truck = veh(13, 2.6, 3.6, 0, 'truck'); M.truckL = vehL(13, 2.6, 1.0);
    M.apc = veh(7.6, 2.9, 2.6, 0, 'apc'); M.apcL = vehL(7.6, 2.9, 1.5);
    M.guntruck = veh(6.2, 2.3, 2.2, 0, 'gun'); M.guntruckL = vehL(6.2, 2.3, 1.2);
    /* Drayhorse: the heavy lifter. Its four engine pods are separate so they can be shot away. */
    g = G3.geo(); g.jit = 0.04;
    loft(g, [[-22, 1.6, 0.5, 3.6], [-16, 3.0, -1.2, 4.6], [-4, 3.6, -1.8, 5.0], [10, 3.6, -1.8, 5.0], [18, 2.8, -1.4, 4.2], [23, 1.2, -0.4, 2.2]], '#3a3d43', '#2a2d33', '#15171b', true);
    g.box(19, 3.2, 0, 4.4, 1.6, 4.2, '#0b1820', 0.6); g.box(-2, -4.6, 0, 26, 5.6, 6.4, '#5a4a30'); g.box(-2, -4.6, 0, 26.4, 0.5, 6.8, '#15171b'); g.box(-2, -1.9, 0, 27, 0.6, 7.2, '#22252b');
    for (let k = 0; k < 5; k++) g.box(-12.5 + k * 5.2, -4.6, 0, 0.4, 5.8, 6.6, '#3a2f20');
    for (const sx of [-12, 10]) for (const s of [-1, 1]) { g.quad([sx - 2, 3.2, s * 3], [sx + 2, 3.2, s * 3], [sx + 1.2, 2.2, s * 11], [sx - 1.2, 2.2, s * 11], '#2a2d33'); g.quad([sx - 2, 2.2, s * 3], [sx + 2, 2.2, s * 3], [sx + 1.2, 1.6, s * 11], [sx - 1.2, 1.6, s * 11], '#15171b'); }
    g.quad([-18, 4.4, 0.2], [-22, 3.6, 0.2], [-25, 9.5, 0.2], [-21.5, 9.5, 0.2], '#2a2d33'); g.quad([-18, 4.4, -0.2], [-22, 3.6, -0.2], [-25, 9.5, -0.2], [-21.5, 9.5, -0.2], '#3a3d43'); g.box(-23.2, 9.5, 0, 3.6, 0.3, 9, '#2a2d33');
    M.dray = g.build();
    g = G3.geo(); g.box(19, 3.7, 0, 3.6, 0.5, 3.4, [0.10, 0.22, 0.26]); for (let k = 0; k < 5; k++) for (const s of [-1, 1]) g.box(-12.5 + k * 5.2 + 2.6, -2.3, s * 3.3, 1.6, 0.25, 0.15, [1.0, 0.76, 0.42]); g.box(-25, 9.8, 0, 0.3, 0.3, 0.3, [1.0, 0.15, 0.1]); g.box(23, 0.4, 0, 0.3, 0.3, 1.6, [0.9, 0.95, 1.0]); M.drayL = g.build();
    g = G3.geo(); g.jit = 0.04; g.cyl(0, -1.6, 0, 4.6, 3.2, 12, '#2a2d33', 4.8); g.cyl(0, -1.7, 0, 1.2, 3.4, 8, '#15171b', 0.9); for (let k = 0; k < 4; k++) { const a = k / 4 * TAU; g.quad([Math.cos(a) * 4.6, 0.6, Math.sin(a) * 4.6], [Math.cos(a + 0.2) * 4.6, 0.6, Math.sin(a + 0.2) * 4.6], [0, 0.8, 0], [0, 0.4, 0], '#1c1e22'); } g.paint = 1; g.cyl(0, 1.6, 0, 4.9, 0.3, 12, '#ffffff', 4.9); g.paint = 0; M.pod = g.build();
    g = G3.geo(); g.disc(0, -1.75, 0, 3.9, 12, [1.0, 0.55, 0.18]); M.podL = g.build();
    /* Palisade: the jamming platform */
    g = G3.geo(); g.jit = 0.04;
    g.cyl(0, -3, 0, 11, 6, 14, '#2c2f36', 9.5, '#22252b'); g.cyl(0, 3, 0, 9.5, 2.4, 14, '#383c44', 5, '#15171b'); g.cyl(0, -6, 0, 6, 3, 10, '#1c1e22', 11);
    for (let k = 0; k < 18; k++) { const a = k / 18 * TAU; g.at(Math.cos(a) * 25, 0, Math.sin(a) * 25, a + Math.PI / 2, 1); g.box(0, 0, 0, 9.2, 2.6, 3.4, k % 2 ? '#2a2d33' : '#33373e'); g.paint = 1; g.box(0, 1.4, 0, 9.2, 0.25, 3.5, '#ffffff'); g.paint = 0; }
    for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.785; g.at(0, 0, 0, a, 1); g.box(20, 0.2, 0, 22, 1.6, 2.4, '#22252b'); g.box(32.5, -0.6, 0, 3.4, 3.4, 3.4, '#2a2d33'); }
    g.at(0, 0, 0, 0, 1); g.cyl(0, 5.4, 0, 0.5, 12, 5, '#2a2d33', 0.2); M.palisade = g.build();
    g = G3.geo(); for (let k = 0; k < 18; k++) { const a = k / 18 * TAU; g.at(Math.cos(a) * 26.8, 0, Math.sin(a) * 26.8, a + Math.PI / 2, 1); g.paint = 1; g.box(0, 0, 0, 6, 0.5, 0.2, '#ffffff'); g.paint = 0; } g.at(0, 0, 0, 0, 1); g.box(0, 17.6, 0, 0.5, 0.5, 0.5, [1.0, 0.15, 0.1]); M.palisadeL = g.build();
    g = G3.geo(); g.jit = 0.04; g.cyl(0, -1.6, 0, 2.2, 3.2, 8, '#2a2d33', 1.6); g.cyl(0, 1.6, 0, 0.5, 5.5, 6, '#3a3d44', 0.3); for (let k = 0; k < 4; k++) g.cyl(0, 2.4 + k * 1.2, 0, 1.9 - k * 0.3, 0.3, 8, '#15171b', 1.9 - k * 0.3); M.emitter = g.build();
    g = G3.geo(); for (let k = 0; k < 4; k++) { g.paint = 1; g.cyl(0, 2.7 + k * 1.2, 0, 1.5 - k * 0.3, 0.2, 8, '#ffffff', 1.5 - k * 0.3); g.paint = 0; } g.paint = 1; g.ball(0, 7.4, 0, 0.7, '#ffffff', 6); g.paint = 0; M.emitterL = g.build();
    g = G3.geo(); g.jit = 0.05; g.ball(0, 0, 0, 4.6, '#33373e', 10); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; g.box(Math.cos(a) * 4.4, 0, Math.sin(a) * 4.4, 1.2, 5.6, 1.2, '#1c1e22'); } M.core = g.build();
    g = G3.geo(); g.paint = 1; g.ball(0, 0, 0, 3.9, '#ffffff', 8); g.paint = 0; M.coreL = g.build();
    /* small things */
    g = G3.geo(); g.jit = 0.04; g.box(0, 1.2, 0, 3.2, 2.4, 3.2, '#2a2d33', 0.85); g.cyl(0, 2.4, 0, 0.3, 3.4, 5, '#3a3d44', 0.2); g.cyl(0.9, 2.4, 0.9, 1.1, 0.5, 8, '#44484f', 0.2); g.box(-1.0, 2.9, -0.8, 0.8, 1.0, 0.8, '#1c1e22'); M.relay = g.build();
    g = G3.geo(); g.paint = 1; g.box(0, 1.4, 1.62, 2.2, 0.5, 0.1, '#ffffff'); g.box(1.62, 1.4, 0, 0.1, 0.5, 2.2, '#ffffff'); g.box(0, 1.4, -1.62, 2.2, 0.5, 0.1, '#ffffff'); g.box(-1.62, 1.4, 0, 0.1, 0.5, 2.2, '#ffffff'); g.ball(0, 6.0, 0, 0.45, '#ffffff', 6); g.paint = 0; M.relayL = g.build();
    g = G3.geo(); g.rod(0, 0, 0, 0.16, 2.2, 6, '#c5c8cc', 0.04); for (let k = 0; k < 4; k++) { const a = k / 4 * TAU; g.tri([-1.1, 0, 0], [-0.5, 0, 0], [-1.1, Math.cos(a) * 0.5, Math.sin(a) * 0.5], '#3a3d44'); } M.missile = g.build();
    g = G3.geo(); g.disc(0, 0, 0, 1, 16, '#000000'); M.shadow = g.build();
    g = G3.geo(); g.paint = 1; g.disc(0, 0, 0, 1, 28, '#ffffff', 0.88); M.ring = g.build();
    g = G3.geo(); for (let k = 0; k < 14; k++) { const a0 = k / 14 * TAU, a1 = (k + 1) / 14 * TAU; g.tri([0, 0, 0], [1, Math.cos(a0), Math.sin(a0)], [1, Math.cos(a1), Math.sin(a1)], '#ffffff'); } M.cone = g.build();
    g = G3.geo(); g.ball(0, 0, 0, 1, '#ffffff', 16); M.dome = g.build();
    g = G3.geo(); g.paint = 1; g.ball(0, 0, 0, 1, '#ffffff', 10); M.bubble = g.build();
    g = G3.geo(); g.quad([-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1], '#ffffff'); M.plane = g.build();
    /* the tram on the Halden rail */
    g = G3.geo(); g.jit = 0.03; for (let k = -1; k <= 1; k++) { g.paint = 1; g.box(k * 9.4, 1.5, 0, 9, 2.6, 2.6, '#ffffff', 0.92); g.paint = 0; g.box(k * 9.4, 0.1, 0, 8.6, 0.3, 2.2, '#15171b'); } M.tram = g.build();
    g = G3.geo(); for (let k = -1; k <= 1; k++) for (const s of [-1, 1]) g.box(k * 9.4, 1.9, s * 1.32, 7.6, 0.8, 0.06, [1.0, 0.86, 0.60]); g.box(14.2, 1.0, 0, 0.1, 0.3, 1.6, [1.0, 0.95, 0.8]); M.tramL = g.build();
  }

  /* ---------- the script: every spoken line (kept in step with src/voice/vesper.json) ---------- */
  /*VOICE*/
  const LINES = {
    'vesper': ['announcer', 'Vesper Patrol. Night shift over a restless city.'],
    'vp-b01': ['narrator', 'Calder Reach, nineteen hundred hours. Vesper Flight takes the night shift over Lantern Quay. Customs has flagged three freight haulers. Scan each one, and stay off the rooftops.'],
    'vp-r01a': ['dispatch', 'Vesper One, Lamplight. Flagged haulers are on your scope. Hold the scanner on each one.'],
    'vp-r01b': ['wing', 'First one\'s clean. Nothing in there but frozen fish.'],
    'vp-r01c': ['dispatch', 'That manifest is forged. He\'s running. Tether him.'],
    'vp-r01d': ['wing', 'Hauler\'s dead in the road. Nice work.'],
    'vp-d01': ['dispatch', 'Ground units have the driver. Those crates hold guidance cores. Not fish.'],
    'vp-b02': ['narrator', 'The seized guidance cores go to the Halden precinct vault tonight, by road. Somebody wants them back. Fly cover for the convoy and keep both trucks rolling.'],
    'vp-r02a': ['dispatch', 'Convoy is rolling. Stay close, Vesper One.'],
    'vp-r02b': ['wing', 'Drones, low, coming off the park. They want the trucks.'],
    'vp-r02c': ['dispatch', 'Convoy is at the canal bridge. Halfway home.'],
    'vp-r02d': ['wing', 'More of them. Somebody paid for a lot of drones.'],
    'vp-d02': ['dispatch', 'Convoy is inside the wire. The drone signal came from the docks.'],
    'vp-b03': ['narrator', 'A courier van leaves the precinct every dawn, and nobody logs where it goes. Tail it through the Greywater fog. Stay high, and do not let the driver see you.'],
    'vp-r03a': ['dispatch', 'The van is moving. Keep your distance. Weapons cold.'],
    'vp-r03b': ['dispatch', 'He\'s checking his mirrors. Back off.'],
    'vp-r03c': ['dispatch', 'He\'s on the quay road. I still have you both.'],
    'vp-r03d': ['dispatch', 'He\'s stopped at warehouse nine. Scan the building.'],
    'vp-d03': ['dispatch', 'That\'s a workshop, not a warehouse. The lease belongs to Ashgrove Security, the port\'s own contractor.'],
    'vp-b04': ['narrator', 'Ashgrove knows we found the workshop. A heavy lifter, call sign Drayhorse, is hauling the whole operation out to sea. Kill its four engine pods before it clears the Tidewall.'],
    'vp-r04a': ['dispatch', 'Drayhorse is airborne over the basin. Go for the engines.'],
    'vp-r04b': ['wing', 'One pod burning. It\'s slowing down.'],
    'vp-r04c': ['dispatch', 'Two engines left, and it\'s still making for the gate.'],
    'vp-r04d': ['wing', 'It\'s settling on the water. Cargo\'s intact.'],
    'vp-d04': ['rival', 'Vesper One. I taught half your flight to hover. Walk away from this.'],
    'vp-b05': ['narrator', 'That voice was Marek Thorne, who led Vesper Flight before Ashgrove bought his contract. The cores sit in the Civic Records tower, and he is sending drones to burn them. Hold the tower until the vault is sealed.'],
    'vp-r05a': ['dispatch', 'Records tower is on your scope. Nothing gets through.'],
    'vp-r05b': ['wing', 'Second wave, from the river. Low and fast.'],
    'vp-r05c': ['wing', 'Gunships this time. Ashgrove paint.'],
    'vp-r05d': ['dispatch', 'The vault is sealed. They\'re pulling back.'],
    'vp-d05': ['rival', 'You held one building. I hold the port. Ask which of us this city needs.'],
    'vp-b06': ['narrator', 'Three Ashgrove couriers are running ledgers out of the city before the warrant lands. They split at Halden Bowl. Tether all three before they cross the district line.'],
    'vp-r06a': ['dispatch', 'Three runners, three roads. The nearest is marked.'],
    'vp-r06b': ['wing', 'One stopped. Two to go. Move.'],
    'vp-r06c': ['dispatch', 'Second courier is down. One left.'],
    'vp-d06': ['dispatch', 'All three stopped. These ledgers show payments inside Harbour Command. This goes up, not out.'],
    'vp-b07': ['narrator', 'A Guard raid team went into warehouse nine an hour ago and has not come out. Gun trucks have them pinned on the quay. Cover their carrier to the pickup point. Then listen to your radio very carefully.'],
    'vp-r07a': ['dispatch', 'Raid team is in the grey carrier. Break those guns and they can move.'],
    'vp-r07b': ['wing', 'They\'re rolling. Stay on them.'],
    'vp-r07c': ['dispatch', 'Vesper One. Harbour Command just handed port airspace to Ashgrove. I\'m ordered to ground you.'],
    'vp-r07d': ['rival', 'You heard your orders. Land, and nobody else gets hurt.'],
    'vp-r07e': ['wing', 'I\'m hit. Losing lift. Putting down on the quay. Go. Don\'t wait for me.'],
    'vp-r07f': ['dispatch', 'I didn\'t log that order. Stay on my channel. You\'re all I have in the air.'],
    'vp-d07': ['narrator', 'Vesper Flight is grounded by order of Harbour Command. One craft did not land.'],
    'vp-b08': ['narrator', 'Ashgrove has raised a jamming platform over Lantern Quay. While Palisade flies, no warrant, no broadcast and no missile lock gets through. You are alone, and officially grounded. Break its four emitters, then the core.'],
    'vp-r08a': ['dispatch', 'Missile locks are jammed while those emitters stand. Guns and rockets only.'],
    'vp-r08b': ['dispatch', 'One emitter dark. I can hear the city again.'],
    'vp-r08c': ['dispatch', 'Jamming is down. You have missile lock. Finish it.'],
    'vp-r08d': ['rival', 'That platform cost more than your whole flight.'],
    'vp-d08': ['wing', 'Lamplight patched me in from the infirmary. Heard you broke his toy. Save me a seat.'],
    'vp-b09': ['narrator', 'With the channels open, the ledgers went public. Thorne has one play left. Divers found charges on the Halden canal locks. Scan the lock houses, then kill the live ones with the tether.'],
    'vp-r09a': ['dispatch', 'Five lock houses. Some are decoys. Scan first.'],
    'vp-r09b': ['dispatch', 'That one is live. Tether the detonator.'],
    'vp-r09c': ['dispatch', 'Ashgrove drones inbound. They want those charges to blow.'],
    'vp-r09d': ['dispatch', 'Last charge is cold. The locks will hold.'],
    'vp-d09': ['narrator', 'The canal charges were a rehearsal. The same detonators were signed out for the Tidewall.'],
    'vp-b10': ['narrator', 'A storm surge reaches Calder Reach tomorrow night. If the Tidewall stands open, half the city floods while Ashgrove lifts the bonded vault out. Escort the engineers\' crawler to the control house.'],
    'vp-r10a': ['dispatch', 'Engineers are rolling. Guns on the container stacks, marked red.'],
    'vp-r10b': ['dispatch', 'Gunships from the sea side. Keep them off the crawler.'],
    'vp-r10c': ['dispatch', 'Engineers are inside. They need a day to lock the gates by hand.'],
    'vp-r10d': ['rival', 'A day. You should have brought more than one aircraft.'],
    'vp-d10': ['wing', 'Wick here. They signed me fit to fly. Their mistake. Tomorrow I\'m on your wing.'],
    'vp-b11': ['narrator', 'Thorne\'s paymaster leaves the Spindle tonight in an armoured car, to meet the vault lifters. Tail the car unseen. When the lifters show themselves, stop every one before it leaves the Quay.'],
    'vp-r11a': ['wing', 'Good to be back. I\'ll hang high and quiet.'],
    'vp-r11b': ['dispatch', 'The car is under the expressway. Stay behind the towers.'],
    'vp-r11c': ['wing', 'There. Three lifters on the river plaza, rotors turning.'],
    'vp-r11d': ['dispatch', 'Weapons free. None of them leave.'],
    'vp-d11': ['rival', 'Then nobody gets the vault. The gates open at high water. Come and stop me.'],
    'vp-b12': ['narrator', 'High water in ten minutes. Thorne\'s gunship, the Cormorant, is over the Tidewall with the gate charges armed. Break the three relays on the wall, then bring the Cormorant down. Everything behind that wall is counting on you.'],
    'vp-r12a': ['dispatch', 'The surge is at the outer buoys. Relays first. They\'re marked.'],
    'vp-r12b': ['wing', 'Relay\'s gone. I\'ll keep his escorts busy.'],
    'vp-r12c': ['dispatch', 'All relays are dead. The gates are ours. Now him.'],
    'vp-r12d': ['rival', 'I built Vesper Flight to keep this city safe. You\'re what\'s left of it.'],
    'vp-r12e': ['rival', 'The city sold us both. I just read the contract.'],
    'vp-r12f': ['wing', 'He\'s trailing smoke. Stay on him.'],
    'vp-d12': ['dispatch', 'Cormorant is in the water. Guard boats have the pilot. He\'s alive.'],
    'vp-end1': ['narrator', 'The surge broke against a closed wall. By morning the water was back in its channel, and Harbour Command was answering questions.'],
    'vp-end2': ['dispatch', 'Vesper One, Lamplight. Night shift is over. Come home.'],
    'vp-g-hull': ['dispatch', 'Your hull is critical. Find a repair pad.'],
    'vp-g-ammo': ['dispatch', 'You\'re running dry. Rearm pads are on your scope.'],
    'vp-g-down': ['dispatch', 'Vesper One is down. Get crash crews moving.'],
    'vp-g-fail': ['dispatch', 'We\'ve lost it. Return to base, Vesper One.']
  };
  /*END*/
  const WHO = {
    narrator: { name: 'NIGHT LOG', sub: 'Calder Reach Civic Guard', col: C.amber },
    dispatch: { name: 'LAMPLIGHT', sub: 'Dispatch \u00b7 Odile Marsh', col: C.cyan },
    wing: { name: 'WICK', sub: 'Vesper Two \u00b7 Tamsin Arlo', col: C.green },
    rival: { name: 'UNDERTOW', sub: 'Marek Thorne \u00b7 Ashgrove', col: C.red },
    announcer: { name: 'ARCADE', sub: '', col: C.white }
  };

  /* ---------- the campaign ----------
     Places are given in blocks: [column, row] of the district map. m is the running mission (see create). */
  const ACTS = ['', 'ACT I \u00b7 NIGHT SHIFT', 'ACT II \u00b7 UNDERTOW', 'ACT III \u00b7 FLOODLINE'];
  const GUARD = '#8fa6b8', ASH = '#3a2326', HAUL = '#6e7f8c', AMBER = '#c88a3a';
  const MISSIONS = [
    { name: 'First Light', act: 1, city: 'quay', theme: 'dusk', start: [1.5, 8.6, 58, -0.5], wing: true, par: 200, kind: 'Patrol and scan', brief: 'vp-b01', deb: 'vp-d01',
      opt: [{ k: 'clean', t: 'No hard knocks against buildings' }, { k: 'time', v: 200, t: 'Wrap up inside 3:20' }],
      stages: m => {
        const info = ['FROZEN FISH \u00b7 18 T', 'MACHINE PARTS \u00b7 11 T', 'DRY GOODS \u00b7 9 T'];
        const loops = [[[1, 7], [1, 9], [8, 9], [8, 7]], [[2, 1], [11, 1], [11, 5], [2, 5]], [[4, 2], [9, 2], [9, 6], [4, 6]]];
        const hs = loops.map((l, k) => m.car('truck', l, { loop: true, speed: 12 + k, tint: HAUL, scan: true, name: 'HAULER ' + (k + 1), info: info[k], off: 40 + k * 130 }));
        let runner = null;
        return [
          m.S.scan({ label: 'Scan the three flagged haulers', targets: hs, need: 3, say: { start: 'vp-r01a', first: 'vp-r01b' }, onScan: (e, n) => { if (n === 3) { runner = e; e.info = 'MANIFEST FORGED'; e.dirty = true; } } }),
          m.S.capture({ label: 'Stop the runner with the tether', targets: () => { m.flee(runner, [13, 6], 21); return [runner]; }, say: { start: 'vp-r01c', done: 'vp-r01d' }, lost: 'The hauler left the district' })
        ];
      } },
    { name: 'Paper Trail', act: 1, city: 'terr', theme: 'night', start: [1.2, 2.6, 52, 0.4], wing: true, par: 230, kind: 'Convoy escort', brief: 'vp-b02', deb: 'vp-d02',
      opt: [{ k: 'noLoss', t: 'Both evidence trucks arrive' }, { k: 'kills', v: 12, t: 'Destroy 12 drones' }],
      stages: m => {
        const route = [[2, 2], [2, 4], [4, 4], [4, 8], [8, 8], [8, 11], [12, 11], [12, 13], [14, 13]];
        const lead = m.car('car', route, { speed: 12, tint: GUARD, team: 0, name: 'ESCORT CAR', hp: 60, off: 40 });
        const t1 = m.car('truck', route, { speed: 12, tint: GUARD, team: 0, name: 'EVIDENCE 1', hp: 90, off: 21 }), t2 = m.car('truck', route, { speed: 12, tint: GUARD, team: 0, name: 'EVIDENCE 2', hp: 90, off: 0 });
        const conv = [lead, t1, t2], prey = () => pick([t1, t2].filter(e => e.alive).concat(lead.alive ? [lead] : []));
        return [m.S.escort({ label: 'Cover the convoy to Halden precinct', convoy: conv, need: [t1, t2], say: { start: 'vp-r02a' }, lost: 'The evidence convoy was destroyed', events: [
          [0.10, () => { m.say('vp-r02b'); m.wave({ drone: 4 }, m.c(7, 5), prey); }],
          [0.40, () => { m.say('vp-r02d'); m.wave({ drone: 5 }, m.c(12, 6), prey); }],
          [0.60, () => m.say('vp-r02c')],
          [0.74, () => m.wave({ drone: 6 }, m.c(11, 14), prey)]] })];
      } },
    { name: 'Cold Trail', act: 1, city: 'docks', theme: 'fog', start: [5.6, 0.4, 70, 1.4], wing: false, par: 210, kind: 'Covert tail', brief: 'vp-b03', deb: 'vp-d03',
      opt: [{ k: 'unseen', t: 'Suspicion never passes half' }, { k: 'intel', v: 2, t: 'Scan both trucks at the warehouse' }],
      stages: m => {
        const van = m.car('van', [[5, 0], [5, 3], [2, 3], [2, 4], [0, 4], [0, 8]], { speed: 12, tint: '#c9c4b4', name: 'COURIER VAN', off: 170 });
        m.sentry(m.n(5, 2), 62, 0.5); m.sentry(m.n(2.6, 3.6), 58, 2.4); m.sentry(m.n(0.6, 6), 56, 4.0);
        const w = m.city.places.wh9;
        return [
          m.S.tail({ label: 'Tail the courier van unseen', target: van, near: 65, far: 290, say: { start: 'vp-r03a', wary: 'vp-r03b', mid: 'vp-r03c' } }),
          m.S.scan({ label: 'Scan warehouse nine', need: 1, say: { start: 'vp-r03d' }, targets: () => {
            m.car('truck', [[0, 8]], { park: [w.x + 44, w.z - 40, 0.3], tint: ASH, scan: true, bonus: true, name: 'ASHGROVE TRUCK', info: 'DRONE AIRFRAMES \u00b7 40' });
            m.car('truck', [[0, 8]], { park: [w.x + 44, w.z + 34, -0.2], tint: ASH, scan: true, bonus: true, name: 'ASHGROVE TRUCK', info: 'GUIDANCE CORES \u00b7 CRATED' });
            return [m.site('WAREHOUSE NINE', w.x, w.y + 6, w.z, { info: 'HEAT: 30+ WORKERS \u00b7 MACHINE SHOP' })];
          } })
        ];
      } },
    { name: 'Drayhorse', act: 1, city: 'docks', theme: 'rain', start: [2.4, 4.3, 60, 0.3], wing: true, par: 170, kind: 'Heavy lifter intercept', boss: 'DRAYHORSE', brief: 'vp-b04', deb: 'vp-d04', debWho: { name: 'UNKNOWN', sub: 'Unlisted channel' },
      opt: [{ k: 'time', v: 150, t: 'Ground it inside 2:30' }, { k: 'hull', v: 50, t: 'Finish with half your hull' }],
      stages: m => {
        const d = m.boss('dray', m.c(3, 2), 68, { path: [m.c(4, 3.7), m.c(4.5, 7.6), m.c(4.5, 9.2)] });
        return [m.S.kill({ label: 'Destroy Drayhorse\'s four engine pods', targets: d.parts, mode: 'boss', boss: d, say: { start: 'vp-r04a', first: 'vp-r04b', half: 'vp-r04c', done: 'vp-r04d' }, lost: 'Drayhorse cleared the Tidewall',
          onKill: n => { if (n === 1) m.wave({ drone: 3 }, [d.x, d.z], null); else if (n === 2) m.wave({ gunship: 2 }, [d.x, d.z + 160], null); else if (n === 3) m.wave({ drone: 4 }, [d.x, d.z], null); } })];
      } },
    { name: 'Glass Rain', act: 2, city: 'quay', theme: 'rain', start: [6.5, 6.6, 70, -1.2], wing: true, par: 230, kind: 'Area defence', brief: 'vp-b05', deb: 'vp-d05',
      opt: [{ k: 'asset', v: 60, t: 'Records tower above 60% integrity' }, { k: 'hull', v: 50, t: 'Finish with half your hull' }],
      stages: m => {
        const r = m.city.places.records, tower = m.asset('RECORDS TOWER', r.x, 46, r.z, 320, 36);
        const at = () => tower;
        return [m.S.kill({ label: 'Hold the Civic Records tower', mode: 'defend', asset: tower, say: { start: 'vp-r05a', wave2: 'vp-r05b', wave3: 'vp-r05c', done: 'vp-r05d' }, lost: 'The Records tower was gutted', waves: [
          () => m.wave({ drone: 6 }, m.c(12, 3), at), () => m.wave({ drone: 8 }, m.c(8, 10), at), () => m.wave({ gunship: 2, drone: 5 }, m.c(3, 0.5), at), () => m.wave({ gunship: 3, drone: 6 }, m.c(11, 9), at), () => m.wave({ gunship: 2, drone: 8 }, m.c(2, 6), at)] })];
      } },
    { name: 'Dead Reckoning', act: 2, city: 'terr', theme: 'dusk', start: [7.4, 6.4, 60, 0], wing: true, par: 110, kind: 'Timed interception', brief: 'vp-b06', deb: 'vp-d06',
      opt: [{ k: 'time', v: 95, t: 'All three stopped inside 1:35' }, { k: 'hull', v: 60, t: 'Finish above 60% hull' }],
      stages: m => {
        const mk = (r, s, n) => { const e = m.car('van', r, { speed: s, tint: '#5a2622', name: 'COURIER ' + n, off: 20, flee: true }); m.wave({ drone: 3 }, [e.x, e.z], null); return e; };
        const cs = [mk([[13, 5], [10, 5], [10, 2], [5, 2], [5, 0]], 15, 'A'), mk([[14, 7], [14, 9], [11, 9], [11, 13], [8, 13], [8, 16]], 14, 'B'), mk([[13, 7], [10, 7], [10, 9], [5, 9], [5, 12], [0, 12]], 16, 'C')];
        return [m.S.capture({ label: 'Tether all three couriers', targets: cs, say: { start: 'vp-r06a', first: 'vp-r06b', second: 'vp-r06c' }, lost: 'A courier crossed the district line' })];
      } },
    { name: 'Stand Down', act: 2, city: 'docks', theme: 'night', start: [2.6, 6.6, 55, 2.6], wing: true, par: 260, kind: 'Ground cover', brief: 'vp-b07', deb: 'vp-d07',
      opt: [{ k: 'asset', v: 60, t: 'Carrier above 60% integrity' }, { k: 'kills', v: 2, kind: 'gunship', t: 'Down two Ashgrove gunships' }],
      stages: m => {
        const apc = m.car('apc', [[1, 8], [1, 4], [9, 4], [9, 3]], { speed: 10, tint: GUARD, team: 0, name: 'RAID CARRIER', hp: 150, off: 20, cautious: true });
        for (const q of [[1, 6.2, 1.57], [2.6, 4, 3.14], [5.4, 4, 3.14], [8.2, 4, 3.14]]) m.gun(m.n(q[0], q[1]), q[2]);
        m.turret(m.c(3, 3.2), apc); m.turret(m.c(6, 3.2), apc);
        let ships = [];
        return [
          m.S.escort({ label: 'Cover the raid carrier to the pickup', convoy: [apc], need: [apc], say: { start: 'vp-r07a', moving: 'vp-r07b' }, lost: 'The raid team was lost', events: [[0.5, () => m.wave({ drone: 5 }, m.c(4, 6), () => apc)]] }),
          m.S.wait({ label: 'Stand by', t: 17, seq: [[0.6, () => m.say('vp-r07c')], [6, () => { ships = m.wave({ gunship: 3 }, m.c(5, 8.6), null); m.say('vp-r07d'); }], [10.5, () => { m.wingDown(); m.say('vp-r07e'); }], [15, () => m.say('vp-r07f')]] }),
          m.S.reach({ label: 'Break contact: reach the north marker', at: m.c(2, 0.3), r: 60, alt: 70, or: () => ships.length && ships.every(e => !e.alive) })
        ];
      } },
    { name: 'Palisade', act: 2, city: 'quay', theme: 'fog', start: [7.5, 8.4, 80, -1.57], wing: false, par: 220, kind: 'Jamming platform', boss: 'PALISADE', brief: 'vp-b08', deb: 'vp-d08',
      opt: [{ k: 'time', v: 210, t: 'Bring it down inside 3:30' }, { k: 'hull', v: 50, t: 'Finish with half your hull' }],
      stages: m => {
        const b = m.boss('palisade', m.c(7, 4), 136, {});
        return [
          m.S.kill({ label: 'Destroy the four emitters', targets: b.parts, mode: 'boss', boss: b, say: { start: 'vp-r08a', first: 'vp-r08b', done: 'vp-r08c' } }),
          m.S.kill({ label: 'Destroy Palisade\'s core', targets: () => [m.core(b)], mode: 'boss', boss: b, say: { start: 'vp-r08d' } })
        ];
      } },
    { name: 'Low Tide', act: 3, city: 'terr', theme: 'fog', start: [6.5, 8.6, 55, 1.57], wing: false, par: 180, kind: 'Search and disarm', brief: 'vp-b09', deb: 'vp-d09',
      opt: [{ k: 'left', v: 45, t: 'Finish with 45 seconds on the clock' }, { k: 'kills', v: 9, t: 'Destroy every drone' }],
      stages: m => [m.S.disarm({ label: 'Find and disarm the canal charges', sites: m.city.places.locks, live: [0, 2, 3], limit: 170, say: { start: 'vp-r09a', live: 'vp-r09b', ambush: 'vp-r09c', done: 'vp-r09d' }, lost: 'The canal locks were blown',
        onDisarm: n => { if (n === 1) m.wave({ drone: 4 }, m.c(7, 12), null); else if (n === 2) m.wave({ drone: 5 }, m.c(9, 8), null); } })] },
    { name: 'Breakwater', act: 3, city: 'docks', theme: 'dusk', start: [3.4, 0.6, 60, 0.9], wing: false, par: 240, kind: 'Escort under fire', brief: 'vp-b10', deb: 'vp-d10',
      opt: [{ k: 'asset', v: 70, t: 'Crawler above 70% integrity' }, { k: 'hull', v: 50, t: 'Finish with half your hull' }],
      stages: m => {
        const cr = m.car('apc', [[4, 1], [4, 3], [9, 3], [9, 8]], { speed: 10, tint: AMBER, team: 0, name: 'ENGINEERS', hp: 170, scale: 1.25, off: 20, cautious: true });
        m.turret(m.c(4, 2), cr); m.turret(m.c(6, 3.2), cr); m.turret(m.c(8, 3), cr); m.turret(m.c(9, 5.4), cr); m.gun(m.n(9, 7.2), -1.57);
        return [m.S.escort({ label: 'Escort the crawler to the Tidewall control house', convoy: [cr], need: [cr], say: { start: 'vp-r10a', done: 'vp-r10c' }, after: 'vp-r10d', lost: 'The engineers never reached the wall', events: [
          [0.28, () => m.wave({ drone: 4 }, m.c(7, 5.5), () => cr)], [0.55, () => { m.say('vp-r10b'); m.wave({ gunship: 3 }, m.c(6, 8.8), () => cr); }]] })];
      } },
    { name: 'Black Ledger', act: 3, city: 'quay', theme: 'night', start: [5.5, 7.3, 110, -1.57], wing: true, par: 260, kind: 'Tail and intercept', brief: 'vp-b11', deb: 'vp-d11',
      opt: [{ k: 'unseen', t: 'Suspicion never passes half' }, { k: 'hull', v: 50, t: 'Finish with half your hull' }],
      stages: m => {
        const car = m.car('car', [[5, 4], [5, 6], [9, 6], [9, 8], [4, 8], [4, 10]], { speed: 12.5, tint: '#17181c', name: 'PAYMASTER', off: 30 });
        m.sentry(m.n(7, 6), 70, 1.0); m.sentry(m.n(9, 7.2), 64, 3.0); m.sentry(m.n(5.6, 8.6), 60, 5.0);
        const pz = m.city.places.river;
        return [
          m.S.tail({ label: 'Tail the paymaster\'s car unseen', target: car, near: 65, far: 330, say: { start: 'vp-r11a', mid: 'vp-r11b' } }),
          m.S.kill({ label: 'Stop all three vault lifters', mode: 'chase', say: { start: 'vp-r11c', go: 'vp-r11d' }, lost: 'A lifter left the Quay', targets: () => {
            m.wave({ drone: 4 }, [pz.x, pz.z - 60], null);
            return [m.lifter(pz.x - 24, pz.z - 10, [-1, -0.2]), m.lifter(pz.x + 6, pz.z + 16, [0.5, -1]), m.lifter(pz.x + 30, pz.z - 14, [1, 0.15])];
          } })
        ];
      } },
    { name: 'Floodline', act: 3, city: 'docks', theme: 'storm', start: [4.5, 5.2, 60, 1.57], wing: true, par: 300, kind: 'The Cormorant', boss: 'CORMORANT', brief: 'vp-b12', deb: 'vp-d12',
      opt: [{ k: 'left', v: 40, t: 'Relays down with 40 seconds to spare' }, { k: 'hull', v: 40, t: 'Finish above 40% hull' }],
      stages: m => {
        const ps = m.city.places.piers, rel = [1, 3, 5].map(k => m.relay(ps[k]));
        m.turretAt(ps[2]); m.turretAt(ps[4]); m.wave({ gunship: 2 }, m.c(4.5, 9.4), null);
        let b = null;
        return [
          m.S.kill({ label: 'Destroy the three charge relays', targets: rel, mode: 'kill', limit: 175, clock: 'HIGH WATER', say: { start: 'vp-r12a', first: 'vp-r12b', done: 'vp-r12c' }, lost: 'The Tidewall opened to the surge' }),
          m.S.kill({ label: 'Bring down the Cormorant', mode: 'boss', say: { start: 'vp-r12d', half: 'vp-r12e', low: 'vp-r12f' }, targets: () => { b = m.boss('cormorant', m.c(4.5, 9.6), 80, {}); return [b]; }, boss: () => b })
        ];
      } }
  ];
  const DEMO = { name: 'Night Patrol', act: 0, city: 'quay', theme: 'rain', start: [6.4, 7.4, 78, -1.9], wing: true, par: 999, kind: 'Patrol', opt: [],
    stages: m => { const any = () => null; const waves = []; for (let k = 0; k < 12; k++) waves.push(() => m.wave(k % 3 === 2 ? { gunship: 2, drone: 3 } : { drone: 5 }, m.c(3 + (k * 5) % 8, 6.6 + (k * 3) % 4), any)); return [m.S.kill({ label: 'Patrol', mode: 'kill', waves })]; } };
  const UPG = [
    { k: 'armour', name: 'Armour plating', tip: 'More armour to soak up hits before the hull suffers' },
    { k: 'hull', name: 'Airframe', tip: 'A stronger hull and gentler knocks against buildings' },
    { k: 'cannon', name: 'Rivet autocannon', tip: 'Harder hits and a deeper magazine' },
    { k: 'ordnance', name: 'Ordnance racks', tip: 'More Lancets and Hail rockets, faster missile lock' },
    { k: 'engine', name: 'Engines', tip: 'Top speed, climb rate and a quicker boost' },
    { k: 'systems', name: 'Systems', tip: 'Faster scanner and tether, extra flares' }
  ];
  const COST = [500, 1100, 2000];
  const DIFF = [{ name: 'Cadet', hp: 0.8, dmg: 0.55, score: 0.8, clock: 1.25 }, { name: 'Officer', hp: 1, dmg: 1, score: 1, clock: 1 }, { name: 'Veteran', hp: 1.3, dmg: 1.5, score: 1.35, clock: 0.9 }];
  const RATING = ['', 'LOGGED', 'COMMENDED', 'DISTINGUISHED', 'EXEMPLARY'];
  const WEAPONS = [
    { name: 'RIVET', full: 'Rivet autocannon', tip: 'Rapid fire, steered onto the locked target' },
    { name: 'LANCET', full: 'Lancet guided missile', tip: 'Needs a lock. Heavy hit, limited stock' },
    { name: 'HAIL', full: 'Hail rocket pods', tip: 'Unguided pairs with blast. Best on big targets' },
    { name: 'TETHER', full: 'Tether pulse', tip: 'Stalls engines for a capture, stuns drones' },
    { name: 'LENS', full: 'Lens scanner', tip: 'Hold on a target to read what it carries' },
    { name: 'FLARES', full: 'Flare dispenser', tip: 'Throws off a missile that has you locked' }
  ];
  const KIND = {
    drone: { hp: 6, r: 3.4, speed: 30, ring: 60, above: 16, range: 170, rate: 1.9, burst: 1, dmg: 3.2, score: 100, mesh: 'drone', s: 1.5, air: 1, armed: 1 },
    gunship: { hp: 40, r: 5.4, speed: 34, ring: 105, above: 10, range: 250, rate: 2.8, burst: 4, dmg: 3.4, score: 400, mesh: 'gunship', s: 1.3, air: 1, armed: 1, msl: 11 },
    cormorant: { hp: 720, r: 8.5, speed: 40, ring: 130, above: 12, range: 300, rate: 2.0, burst: 5, dmg: 4, score: 4000, mesh: 'cormorant', s: 1.75, air: 1, armed: 1, msl: 7 },
    lifter: { hp: 70, r: 6.5, speed: 17, score: 600, mesh: 'lifter', s: 1.25, air: 1 },
    sentry: { hp: 6, r: 3.4, speed: 0, score: 0, mesh: 'drone', s: 1.7, air: 1 },
    turret: { hp: 30, r: 4.2, range: 260, rate: 2.4, burst: 3, dmg: 3.6, score: 250, mesh: 'turret', s: 1.5, armed: 1 },
    guntruck: { hp: 26, r: 4.4, range: 220, rate: 2.6, burst: 3, dmg: 3.4, score: 250, mesh: 'guntruck', s: 1.35, armed: 1, veh: 1 },
    car: { hp: 40, r: 3.6, mesh: 'car', s: 1.35, veh: 1 }, van: { hp: 40, r: 4.0, mesh: 'van', s: 1.35, veh: 1 }, truck: { hp: 60, r: 6.5, mesh: 'truck', s: 1.2, veh: 1 }, apc: { hp: 120, r: 5.0, mesh: 'apc', s: 1.3, veh: 1 },
    relay: { hp: 60, r: 4.6, score: 500, mesh: 'relay', s: 1.6 }, charge: { hp: 1, r: 4.5, mesh: 'relay', s: 1.0 }, site: { hp: 1, r: 9 }, asset: { hp: 300, r: 30 },
    wing: { hp: 200, r: 4, speed: 44, mesh: 'craft', s: 1.2, air: 1 },
    dray: { hp: 1, r: 20, speed: 6.5, range: 250, rate: 2.4, burst: 3, dmg: 3.4, score: 3000, mesh: 'dray', s: 1, air: 1 }, pod: { hp: 175, r: 6, score: 500, mesh: 'pod', s: 1 },
    palisade: { hp: 1, r: 26, speed: 0, range: 330, rate: 2.6, burst: 4, dmg: 3.6, score: 3500, mesh: 'palisade', s: 1, air: 1 }, emitter: { hp: 135, r: 5.4, score: 500, mesh: 'emitter', s: 1.3 }, core: { hp: 430, r: 7, score: 1500, mesh: 'core', s: 1.3 }
  };

  /* ---------- saved progress ---------- */
  const BLANK = { v: 1, next: 0, rating: [], best: [], credits: 0, up: { armour: 0, hull: 0, cannon: 0, ordnance: 0, engine: 0, systems: 0 }, diff: 1, ended: false };
  function loadSave() {
    const out = JSON.parse(JSON.stringify(BLANK));
    let s = null; try { s = AG.store.get(ID, null); } catch (e) { s = null; }
    if (s && typeof s === 'object') {
      out.next = clamp(Math.floor(+s.next || 0), 0, MISSIONS.length); out.credits = Math.max(0, Math.floor(+s.credits || 0)); out.diff = clamp(Math.floor(s.diff === undefined ? 1 : +s.diff), 0, 2); out.ended = !!s.ended;
      if (Array.isArray(s.rating)) out.rating = s.rating.slice(0, MISSIONS.length).map(v => clamp(Math.floor(+v || 0), 0, 4));
      if (Array.isArray(s.best)) out.best = s.best.slice(0, MISSIONS.length).map(v => Math.max(0, Math.floor(+v || 0)));
      if (s.up && typeof s.up === 'object') for (const k in out.up) out.up[k] = clamp(Math.floor(+s.up[k] || 0), 0, 3);
    }
    return out;
  }
  let DB = null, DG = null, DP = null, DS = null;       // traffic bodies, everything that glows, smoke

  function create() {
    if (G3.ok && !M) buildModels();
    if (!DB) { DB = new Dyn(7800); DG = new Dyn(7200); DP = new Dyn(2100); DS = new Dyn(3000); }
    const demo = AG.demo, save = loadSave();
    const E = [], shots = [], msls = [], puffs = [], sparks = [], pops = [], radioQ = [];
    const RP = { x: 0, z: 0, a: 0 }, PT = { x: 0, y: 0, s: 0, vis: false }, PT2 = { x: 0, y: 0, s: 0, vis: false };
    const g = { mode: 'menu', modeT: 0, t: 0, over: false, score: 0, craft: 3, flown: 0, wins: 0, cur: 0, sel: 0, list: 0, res: null, endT: 0, briefT: 0, hint: '', hintT: 0, navT: 0, debug: { god: false, auto: false, said: {}, shown: {}, log: [] } };
    const p = { r: 3, team: 0, K: null, cy: 0, x: 0, y: 60, z: 0, a: 0, pitch: 0, vx: 0, vy: 0, vz: 0, va: 0, hull: 100, armour: 60, ammo: 0, msl: 0, rkt: 0, flares: 0, energy: 1, boost: 1, boostT: 0, sel: 0, fireT: 0, subT: 0, lock: null, lockT: 0, lockK: 0, scanE: null, hitT: 0, hitA: 0, bumpT: 0, alive: true, roll: 0, tilt: 0, padT: 0, pad: null, flareT: 0, mslWarn: 0, tether: null, muzzle: 0, firedT: 9, S: null, low: false, dry: false, spin: 0, jam: false, edge: 0 };
    let ms = null, city = null, theme = THEMES.night, line = null, lineHush = false;
    const cam = { ex: 0, ey: 90, ez: 0, tx: 0, ty: 0, tz: 0, fov: 60, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0, shake: 0, a: 0 };

    function stats() {
      const u = save.up;
      return { armourMax: 60 + u.armour * 25, hullMax: 100 + u.hull * 20, bump: 1 - u.hull * 0.2, cannonDmg: 1 + u.cannon * 0.22, ammoMax: 900 + u.cannon * 200, mslMax: 6 + u.ordnance * 2, rktMax: 24 + u.ordnance * 8, lockTime: 0.8 - u.ordnance * 0.13,
        vmax: 42 + u.engine * 4, boostCool: 6 - u.engine * 0.9, climb: 15 + u.engine * 1.5, scanTime: 1.7 - u.systems * 0.25, snare: 0.34 + u.systems * 0.09, flareMax: 6 + u.systems * 2 };
    }
    function persist() { if (!AG.demo) { save.diff = g.diff; AG.store.set(ID, save); } }
    g.diff = save.diff;
    const at = (x, z) => hAt(city, x, z);

    /* ---------- radio ---------- */
    function radio(id, who) {
      if (!id || !LINES[id]) return;
      g.debug.said[id] = 1; if (ms) ms.said[id] = 1;
      if (AG.demo) return;
      if (radioQ.length >= 2) radioQ.shift();
      radioQ.push({ id, who });
    }
    function tickRadio(dt) {
      if (line) {
        line.t += dt;
        if (!line.real && line.t < 1 && AG.audio.lastSaid === line.id) line.real = true;
        const busy = line.real && AG.audio.speaking();
        if (line.t > line.dur && (!busy || line.t > line.dur * 2 + 3)) { if (!line.real && line.tried) AG.audio.hush(); line = null; }
      }
      if (!line && radioQ.length) {
        const q = radioQ.shift(), L = LINES[q.id]; g.debug.shown[q.id] = 1;
        line = { id: q.id, who: L[0], label: q.who || WHO[L[0]], text: L[1], t: 0, dur: 1.5 + L[1].split(' ').length * 0.34, real: false, tried: false };
        try { line.tried = !!AG.audio.speak(q.id); } catch (e) { line.tried = false; }
        AG.audio.tone({ type: 'square', f: 1250, dur: 0.05, vol: 0.06 }); AG.audio.noise({ type: 'bandpass', f: 2400, q: 2, dur: 0.09, vol: 0.05, delay: 0.05 });
      }
    }
    function hushRadio() { radioQ.length = 0; line = null; try { AG.audio.hush(); } catch (e) { /* ignore */ } }

    /* ---------- things in the world ---------- */
    function spawn(kind, o) {
      const K = KIND[kind];
      const e = { kind, K, team: 1, x: 0, y: 0, z: 0, a: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, hp: K.hp, max: K.hp, r: K.r, alive: true, t: 0, hitT: 0, cool: rand(1, 2.5), bt: 0, burst: 0, mslT: rand(4, 8), orb: rand(TAU), orbW: (chance(0.5) ? 1 : -1) * rand(0.25, 0.45), ringK: rand(0.8, 1.2),
        stunT: 0, stall: 0, scanP: 0, name: '', lockable: true, aggro: 0, smokeT: 0, scale: K.s || 1, tint: ASH, cy: K.veh ? 1.4 : (kind === 'turret' || kind === 'relay' || kind === 'charge') ? 2 : 0 };
      Object.assign(e, o);
      if (e.team === 1 && !o.keepHp) { e.hp = e.max = Math.ceil(e.max * DIFF[g.diff].hp); }
      E.push(e);
      return e;
    }
    function mkRouteP(pts, loop) { const cum = [0]; for (let k = 2; k < pts.length; k += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1])); return { pts, cum, len: cum[cum.length - 1], loop: !!loop }; }
    function mkRoute(nodes, loop) { return mkRouteP(routeVia(city, loop ? nodes.concat([nodes[0]]) : nodes), loop); }
    function routePos(rt, s, off, out) {
      s = rt.loop ? mod(s, rt.len) : clamp(s, 0, rt.len);
      let k = 0; while (k < rt.cum.length - 2 && rt.cum[k + 1] < s) k++;
      const x0 = rt.pts[k * 2], z0 = rt.pts[k * 2 + 1], x1 = rt.pts[k * 2 + 2], z1 = rt.pts[k * 2 + 3], f = (s - rt.cum[k]) / ((rt.cum[k + 1] - rt.cum[k]) || 1), a = Math.atan2(z1 - z0, x1 - x0);
      out.x = lerp(x0, x1, f) - Math.sin(a) * off; out.z = lerp(z0, z1, f) + Math.cos(a) * off; out.a = a; out.k = k;
      return out;
    }
    function car(kind, nodes, o) {
      const e = spawn(kind, Object.assign({ team: 2, lockable: false, speed: 12, v: 0, s: 0, haltT: 0, supp: 0, prog: 0, tint: '#555' }, o));
      if (o.hp) e.hp = e.max = o.hp;
      if (o.scale) e.scale = (e.K.s || 1) * o.scale;
      if (o.park) { e.x = o.park[0]; e.z = o.park[1]; e.a = o.park[2]; e.y = 0; e.park = true; }
      else { e.rt = mkRoute(nodes, o.loop); e.s = o.off || 0; routePos(e.rt, e.s, city.lane + 0.3, RP); e.x = RP.x; e.z = RP.z; e.a = RP.a; e.v = e.speed; }
      return e;
    }
    function flee(e, exit, speed) {
      if (!e || !e.rt) return;
      routePos(e.rt, e.s, 0, RP);
      const k = RP.k, nx = Math.round(e.rt.pts[k * 2 + 2] / city.P), nz = Math.round(e.rt.pts[k * 2 + 3] / city.P);
      e.rt = mkRouteP([RP.x, RP.z].concat(routeVia(city, [[nx, nz], exit])), false); e.s = 0; e.speed = speed; e.flee = true;
    }
    function wave(spec, pos, tgtFn) {
      const out = [];
      for (const kind in spec) for (let n = 0; n < spec[kind]; n++) {
        const x = clamp(pos[0] + rand(-50, 50), -200, city.size + 200), z = clamp(pos[1] + rand(-50, 50), -200, city.size + 200);
        out.push(spawn(kind, { x, z, y: Math.max(at(x, z) + 18, rand(62, 96)), tgtFn, a: rand(TAU) }));
      }
      return out;
    }
    const sentry = (pos, alt, ph) => spawn('sentry', { x: pos[0], z: pos[1], y: Math.max(alt, at(pos[0], pos[1]) + 16), ba: ph, team: 2, lockable: false, spot: 0, hy: 0 });
    const site = (name, x, y, z, o) => spawn('site', Object.assign({ x, y, z, team: 2, scan: true, lockable: false, name, still: true }, o));
    function asset(name, x, y, z, hp, r) { const e = spawn('asset', { x, y, z, team: 0, name, hp, max: hp, r, still: true, lockable: false }); ms.prot.push(e); return e; }
    function part(kind, parent, off, o) { return spawn(kind, Object.assign({ parent, off, x: parent.x + off[0], y: parent.y + off[1], z: parent.z + off[2], still: true }, o)); }
    function boss(kind, pos, alt, o) {
      const b = spawn(kind, Object.assign({ x: pos[0], z: pos[1], y: alt, alt0: alt, boss: true, pi: 0, parts: [], phase: 0, dashT: rand(6, 9), spawnT: 14 }, o));
      if (kind === 'dray') { b.inv = true; b.lockable = false; b.a = Math.PI / 2; for (const q of [[-12, 2, -12.5], [-12, 2, 12.5], [10, 2, -12.5], [10, 2, 12.5]]) b.parts.push(part('pod', b, q, { name: 'ENGINE POD' })); }
      else if (kind === 'palisade') { b.inv = true; b.lockable = false; for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.785; b.parts.push(part('emitter', b, [Math.cos(a) * 32.5, 1.4, Math.sin(a) * 32.5], { name: 'EMITTER' })); } }
      else { b.name = 'CORMORANT'; b.orbW = 0.3; b.ringK = 1; }
      ms.boss = b;
      return b;
    }
    const core = b => { b.cored = true; return part('core', b, [0, -9.5, 0], { name: 'CORE' }); };
    const gun = (pos, a) => spawn('guntruck', { x: pos[0], z: pos[1], y: 0, a, block: true, still: true, name: 'GUN TRUCK' });
    const turretAt = (q, pref) => spawn('turret', { x: q.x, z: q.z, y: q.y, block: true, still: true, pref, name: 'TURRET' });
    const turret = (pos, pref) => turretAt({ x: pos[0], z: pos[1], y: Math.max(0, at(pos[0], pos[1])) }, pref);
    const relay = q => spawn('relay', { x: q.x, y: q.y, z: q.z, still: true, name: 'CHARGE RELAY' });
    const lifter = (x, z, dir) => { const l = Math.hypot(dir[0], dir[1]) || 1; return spawn('lifter', { x, z, y: 3.5, dir: [dir[0] / l, dir[1] / l], spool: 7 + E.length % 3 * 2.5, flee: true, name: 'VAULT LIFTER' }); };
    function wingDown() { if (ms.wing) { ms.wing.down = true; boom(ms.wing.x, ms.wing.y, ms.wing.z, 0.7); } }

    /* ---------- objectives ---------- */
    const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    const nearest = (list, ok) => { let b = null, bd = 1e9; for (const e of list) { if (!ok(e)) continue; const d = dist2(e, p); if (d < bd) { bd = d; b = e; } } return b; };
    const resolve = t => (typeof t === 'function' ? t() : t) || [];
    function stageEvent(name) { const st = ms && ms.st; if (!st || st.ev[name]) return; st.ev[name] = 1; if (st.say && st.say[name]) radio(st.say[name]); }
    const S = {
      scan(o) {
        return { label: o.label, say: o.say, mode: 'scan', n: 0, T: null,
          begin() { this.T = resolve(o.targets); for (const e of this.T) { e.scan = true; e.obj = !e.bonus; } },
          tick() { for (const e of E) { if (!e.scan || !e.scanned || e.counted) continue; e.counted = true; e.obj = false; if (this.T.indexOf(e) < 0 || e.bonus) continue; this.n++; if (o.onScan) o.onScan(e, this.n); stageEvent(this.n === 1 ? 'first' : 'scan' + this.n); } return this.n >= o.need ? 1 : 0; },
          focus() { return nearest(this.T, e => !e.scanned && !e.bonus); }, prog() { return this.n + ' / ' + o.need; } };
      },
      capture(o) {
        return { label: o.label, say: o.say, mode: 'cap', n: 0, T: null, limit: o.limit, lost: o.lost,
          begin() { this.T = resolve(o.targets); for (const e of this.T) { e.cap = true; e.obj = true; e.lockable = true; } if (p.sel !== 3) { p.sel = 3; hint('TETHER SELECTED \u00b7 hold LT on the target'); } },
          tick() { let n = 0; for (const e of this.T) { if (e.stalled) n++; else if (e.escaped) return o.lost || 'The target escaped'; } if (n > this.n) { this.n = n; stageEvent(n === 1 ? 'first' : n === 2 ? 'second' : 'more'); } return n >= this.T.length ? 1 : 0; },
          focus() { let b = null, bt = 1e9; for (const e of this.T) { if (e.stalled) continue; const left = e.rt ? (e.rt.len - e.s) / Math.max(4, e.speed) : 999; if (left < bt) { bt = left; b = e; } } return b; },
          prog() { return this.n + ' / ' + this.T.length; }, list() { return this.T; } };
      },
      kill(o) {
        return { label: o.label, say: o.say, mode: o.mode || 'kill', T: null, W: null, wi: -1, wt: 0, n: 0, limit: o.limit, clock: o.clock, asset: o.asset, lost: o.lost,
          get boss() { return typeof o.boss === 'function' ? o.boss() : o.boss; },
          begin() { this.T = resolve(o.targets).slice(); for (const e of this.T) e.obj = true; if (o.waves) this.next(); if (o.mode === 'chase') stageEvent('go'); },
          next() { this.wi++; this.W = o.waves[this.wi](); this.wt = 0; if (this.wi > 0) stageEvent('wave' + (this.wi + 1)); },
          tick(dt) {
            let dead = 0; for (const e of this.T) { if (!e.alive) dead++; else if (e.escaped) return o.lost || 'A target escaped'; }
            if (dead > this.n) { this.n = dead; if (o.onKill) o.onKill(dead); stageEvent(dead === 1 ? 'first' : 'kill' + dead); if (dead * 2 >= this.T.length && this.T.length > 1) stageEvent('half'); }
            if (this.T.length === 1 && this.T[0].alive) { const f = this.T[0].hp / this.T[0].max; if (f < 0.55) stageEvent('half'); if (f < 0.24) stageEvent('low'); }
            if (o.boss && this.boss && this.boss.escaped) return o.lost || 'The target escaped';
            if (o.waves) {
              if (this.W.every(e => !e.alive)) { this.wt += dt; if (this.wi >= o.waves.length - 1) return dead >= this.T.length ? 1 : 0; if (this.wt > 4) this.next(); }
              return 0;
            }
            return dead >= this.T.length ? 1 : 0;
          },
          focus() {
            if (this.mode === 'chase') { let b = null, bd = -1; for (const e of this.T) if (e.alive) { const d = Math.hypot(e.x - city.size / 2, e.z - city.size / 2); if (d > bd) { bd = d; b = e; } } return b; }
            const t = nearest(this.T, e => e.alive); if (t) return t;
            const a = this.asset; if (a && this.W) { let b = null, bd = 1e9; for (const e of this.W) if (e.alive) { const d = dist2(e, a); if (d < bd) { bd = d; b = e; } } return b; }
            return this.W ? nearest(this.W, e => e.alive) : null;
          },
          prog() { if (o.waves) return 'WAVE ' + (this.wi + 1) + ' / ' + o.waves.length; return this.T.length > 1 ? this.n + ' / ' + this.T.length : ''; } };
      },
      escort(o) {
        return { label: o.label, say: o.say, mode: 'escort', ei: 0, convoy: o.convoy, after: o.after,
          begin() { for (const e of o.need) { ms.prot.push(e); } ms.convoy = o.convoy; },
          tick() {
            const alive = o.need.filter(e => e.alive); let lost = 0; for (const e of o.convoy) if (!e.alive) lost++; ms.losses = lost;
            if (!alive.length) return o.lost || 'The convoy was lost';
            let pr = 0; for (const e of alive) pr = Math.max(pr, e.prog);
            this.pr = pr;
            while (this.ei < o.events.length && pr >= o.events[this.ei][0]) { o.events[this.ei][1](); this.ei++; }
            if (alive.some(e => e.arrived)) return 1;
            return 0;
          },
          focus() { return o.need.find(e => e.alive) || null; }, prog() { return Math.round((this.pr || 0) * 100) + '%'; } };
      },
      tail(o) {
        return { label: o.label, say: o.say, mode: 'tail', near: o.near, far: o.far, target: o.target, age: 0,
          begin() { o.target.obj = true; ms.sus = 0; ms.lostT = 0; ms.tail = this; },
          tick(dt) {
            const e = o.target, d = dist2(e, p), agl = p.y - at(p.x, p.z);
            let up = 0; this.age += dt;
            /* a few seconds of grace at the start, so nobody is caught before they have the stick */
            if (this.age > 5) { if (d < o.near) up += 26; else if (d < o.near * 2.1 && agl < 26) up += 12; }
            if (p.firedT < 0.6 && d < 260) up += 60;
            ms.sus = clamp(ms.sus + (up ? up : -9) * dt + ms.susAdd, 0, 100); ms.susAdd = 0;
            ms.maxSus = Math.max(ms.maxSus, ms.sus);
            if (ms.sus > 55) stageEvent('wary');
            if (e.prog > 0.52) stageEvent('mid');
            ms.lostT = d > o.far ? ms.lostT + dt : Math.max(0, ms.lostT - dt * 2);
            if (ms.sus >= 100) return 'You were spotted';
            if (ms.lostT > 8) return 'You lost the target';
            if (e.arrived) { ms.tail = null; e.obj = false; return 1; }
            return 0;
          },
          focus() { return o.target; }, prog() { return Math.round(o.target.prog * 100) + '%'; } };
      },
      wait(o) { return { label: o.label, mode: 'hold', si: 0, begin() { }, tick() { while (this.si < o.seq.length && this.t >= o.seq[this.si][0]) { o.seq[this.si][1](); this.si++; } return this.t >= o.t ? 1 : 0; }, focus() { return null; }, prog() { return ''; } }; },
      reach(o) {
        const pt = { x: o.at[0], y: o.alt || 60, z: o.at[1], point: true };
        return { label: o.label, say: o.say, mode: 'goto', begin() { }, tick() { return (Math.hypot(p.x - pt.x, p.z - pt.z) < o.r || (o.or && o.or())) ? 1 : 0; }, focus() { return pt; }, prog() { return Math.round(Math.hypot(p.x - pt.x, p.z - pt.z)) + ' m'; } };
      },
      disarm(o) {
        return { label: o.label, say: o.say, mode: 'scan', limit: o.limit, lost: o.lost, clock: 'DETONATION', n: 0, sites: null, charges: [],
          begin() { this.sites = o.sites.map((q, k) => site('LOCK HOUSE ' + (k + 1), q.x, q.y + 1, q.z, { live: o.live.indexOf(k) >= 0, obj: true, info: o.live.indexOf(k) >= 0 ? 'CHARGE ARMED \u00b7 TETHER IT' : 'CLEAR \u00b7 DECOY' })); },
          tick() {
            for (const s of this.sites) if (s.scanned && s.live && !s.charge) { s.charge = spawn('charge', { x: s.x, y: s.y - 1, z: s.z, team: 2, cap: true, obj: true, still: true, name: 'DETONATOR', rate: 0.75 }); this.charges.push(s.charge); stageEvent('live'); if (p.sel !== 3) { p.sel = 3; hint('TETHER SELECTED \u00b7 hold LT on the detonator'); } }
            for (const s of this.sites) if (s.scanned) s.obj = false;
            let n = 0; for (const c of this.charges) if (c.stalled) n++;
            if (n > this.n) { this.n = n; if (o.onDisarm) o.onDisarm(n); if (n === 1) stageEvent('ambush'); }
            return n >= o.live.length ? 1 : 0;
          },
          focus() { return nearest(this.charges, e => !e.stalled) || nearest(this.sites, e => !e.scanned); }, prog() { return this.n + ' / ' + o.live.length + ' DISARMED'; } };
      }
    };
    const API = { get city() { return city; }, c: (i, j) => [(i + 0.5) * city.P, (j + 0.5) * city.P], n: (i, j) => [i * city.P, j * city.P], say: radio, S, car, flee, wave, sentry, site, asset, boss, core, gun, turret, turretAt, relay, lifter, wingDown };

    function hint(text) { g.hint = text; g.hintT = 3.6; }
    function startStage(i) {
      ms.stageI = i; const st = ms.st = ms.stages[i]; st.t = 0; st.ev = {};
      if (st.limit) st.limit = Math.round(st.limit * DIFF[g.diff].clock);
      st.begin(); stageEvent('start');
      if (!AG.demo) { g.objT = 0; sfx.tick(900); }
    }
    function addScore(n, x, y, z, label, col) {
      n = Math.round(n * DIFF[g.diff].score); ms.score += n;
      if (x !== undefined) { pops.push({ x, y, z, str: (label ? label + '  ' : '') + '+' + fmt(n), color: col || C.white, t: 0 }); if (pops.length > 24) pops.shift(); }
    }
    function resetPlayer(st) {
      const S_ = p.S = stats();
      p.x = st[0] * city.P; p.z = st[1] * city.P; p.a = st[3]; p.y = Math.max(st[2], at(p.x, p.z) + 14); p.pitch = -0.1; p.vx = Math.cos(p.a) * 20; p.vz = Math.sin(p.a) * 20; p.vy = 0; p.va = 0;
      p.hull = S_.hullMax; p.armour = S_.armourMax; p.ammo = S_.ammoMax; p.msl = S_.mslMax; p.rkt = S_.rktMax; p.flares = S_.flareMax; p.energy = 1; p.boost = 1; p.boostT = 0; p.sel = 1; p.fireT = 0; p.subT = 0;
      p.lock = null; p.lockT = 0; p.scanE = null; p.hitT = 0; p.bumpT = 0; p.alive = true; p.roll = 0; p.tilt = 0; p.padT = 0; p.hurtT = 9; p.pad = null; p.flareT = 0; p.mslWarn = 0; p.tether = null; p.firedT = 9; p.low = false; p.dry = false; p.spin = 0; p.jam = false;
    }
    function startMission(idx) {
      const def = idx < 0 ? DEMO : MISSIONS[idx];
      city = getCity(def.city); theme = THEMES[def.theme];
      E.length = 0; shots.length = 0; msls.length = 0; puffs.length = 0; sparks.length = 0; pops.length = 0; hushRadio();
      ms = { def, idx, t: 0, phase: 'intro', phaseT: 0, stageI: -1, st: null, stages: null, kills: 0, killsBy: {}, bumps: 0, sus: 0, susAdd: 0, maxSus: 0, lostT: 0, losses: 0, bonus: 0, left: -1, said: {}, score: 0, convoy: null, prot: [], wing: null, boss: null, tail: null,
        why: '', blast: [0, 0, 0, 0], flash: 0, boltT: rand(5, 10), opt: [], rating: 0, total: 0, pay: 0, minHull: 1, smokeT: 0, atkT: 0 };
      resetPlayer(def.start);
      if (def.wing) ms.wing = spawn('wing', { team: 0, x: p.x - Math.cos(p.a) * 16 + Math.sin(p.a) * 12, y: p.y + 3, z: p.z - Math.sin(p.a) * 16 - Math.cos(p.a) * 12, a: p.a, lockable: false, name: 'WICK', tint: '#3fae8c', fireT: 0, tgt: null });
      ms.stages = def.stages(API);
      g.mode = 'fly'; g.modeT = 0; g.hintT = 0; g.objT = 9;
      camSnap();
      if (!AG.demo) { g.flown++; AG.audio.music.play(def.boss ? 'vesper-boss' : 'vesper'); }
      else { ms.phase = 'play'; startStage(0); }
    }
    function evalOpt(o) {
      switch (o.k) {
        case 'clean': return ms.bumps === 0;
        case 'time': return ms.t <= o.v;
        case 'hull': return p.hull / p.S.hullMax * 100 >= o.v;
        case 'asset': return ms.prot.length > 0 && ms.prot.every(e => e.alive && e.hp / e.max * 100 >= o.v);
        case 'noLoss': return ms.losses === 0;
        case 'kills': return (o.kind ? (ms.killsBy[o.kind] || 0) : ms.kills) >= o.v;
        case 'unseen': return ms.maxSus < 50;
        case 'intel': return ms.bonus >= o.v;
        case 'left': return ms.left >= o.v;
      }
      return false;
    }
    function winMission() {
      if (ms.phase !== 'play') return;
      ms.phase = 'won'; ms.phaseT = 0;
      const def = ms.def, D = DIFF[g.diff];
      ms.opt = def.opt.map(evalOpt);
      const timeB = Math.round(Math.max(0, def.par - ms.t) * 10 * D.score), hullB = Math.round(p.hull / p.S.hullMax * 800 * D.score), optB = ms.opt.filter(Boolean).length * Math.round(1200 * D.score), base = Math.round((1500 + ms.idx * 150) * D.score);
      ms.parts = [['Mission complete', base], ['Targets and objectives', ms.score], ['Time', timeB], ['Hull condition', hullB], ['Optional objectives', optB]];
      ms.total = base + ms.score + timeB + hullB + optB;
      ms.rating = 1 + ms.opt.filter(Boolean).length + (ms.minHull > 0.35 ? 1 : 0);
      ms.rating = clamp(ms.rating, 1, 4);
      if (AG.demo) return;
      const first = !(save.rating[ms.idx] > 0);
      ms.pay = Math.round(ms.total / (first ? 8 : 20)); ms.first = first; ms.record = ms.total > (save.best[ms.idx] || 0);
      save.credits += ms.pay; save.rating[ms.idx] = Math.max(save.rating[ms.idx] || 0, ms.rating); save.best[ms.idx] = Math.max(save.best[ms.idx] || 0, ms.total);
      for (let k = 0; k < MISSIONS.length; k++) { if (save.rating[k] === undefined || save.rating[k] === null) save.rating[k] = 0; if (save.best[k] === undefined || save.best[k] === null) save.best[k] = 0; }
      if (ms.idx + 1 > save.next) save.next = ms.idx + 1;
      if (ms.idx === MISSIONS.length - 1) save.ended = true;
      persist();
      g.score += ms.total; g.wins++;
      sfx.clear(); AG.input.rumble(0.4, 0.7, 260);
    }
    function failMission(why) {
      if (ms.phase !== 'play') return;
      ms.phase = 'lost'; ms.phaseT = 0; ms.why = why; hushRadio();
      if (AG.demo) return;
      g.craft--; radio(p.alive ? 'vp-g-fail' : 'vp-g-down');
    }

    /* ---------- smoke, sparks, blasts, shots ---------- */
    const take = (pool, max) => { let q; if (pool.length < max) { q = { t: 0, life: 0 }; pool.push(q); } else { pool.i = ((pool.i || 0) + 1) % max; q = pool[pool.i]; } return q; };
    function puff(x, y, z, vx, vy, vz, r, grow, life, heat, a) { const q = take(puffs, 340); q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.r = r; q.grow = grow; q.t = 0; q.life = life; q.heat = heat; q.a = a; q.d = 0; }
    function spark(x, y, z, vx, vy, vz, life, cr, cg, cb) { const q = take(sparks, 240); q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.t = 0; q.life = life; q.r = cr; q.g = cg; q.b = cb; }
    function boom(x, y, z, k) {
      const n = Math.round(4 + k * 5);
      for (let i = 0; i < n; i++) puff(x + rand(-2, 2) * k, y + rand(-1, 2) * k, z + rand(-2, 2) * k, rand(-6, 6) * k, rand(0, 7) * k, rand(-6, 6) * k, (2.2 + rand(2.4)) * k, 7 * k, rand(0.35, 0.75), 1, 0.95);
      for (let i = 0; i < n; i++) puff(x + rand(-3, 3) * k, y + rand(0, 3) * k, z + rand(-3, 3) * k, rand(-3, 3), rand(2, 5.5), rand(-3, 3), (3 + rand(3)) * k, 3.2 * k, rand(1.6, 3.4), 0, 0.5);
      for (let i = 0; i < n * 2; i++) { const a = rand(TAU), u = rand(-0.4, 1), s = rand(12, 34) * Math.sqrt(k); spark(x, y, z, Math.cos(a) * s, u * s, Math.sin(a) * s, rand(0.35, 0.95), 1, 0.62, 0.22); }
      if (!ms) return;
      const d = Math.hypot(x - p.x, y - p.y, z - p.z), near = clamp(1 - d / 340, 0, 1);
      if (k * near * 1.6 >= ms.blast[3]) { ms.blast[0] = x; ms.blast[1] = y; ms.blast[2] = z; ms.blast[3] = Math.max(0.4, k * 1.7); }
      cam.shake = Math.max(cam.shake, k * near * 0.9);
      if (near > 0.05) { if (k > 1.1) sfx.bigBoom(); else if (near > 0.25) sfx.boom(clamp((x - p.x) / 200, -1, 1)); else AG.audio.noise({ f: 900, f2: 90, dur: 0.4, vol: 0.12 * near + 0.03 }); }
      if (!AG.demo && near > 0.3) AG.input.rumble(Math.min(1, k * near), Math.min(1, k * near * 0.6), 160 + k * 120);
    }
    function shoot(x, y, z, dx, dy, dz, speed, dmg, team, own, tg, kind) {
      const s = take(shots, 320); s.x = s.px = x; s.y = s.py = y; s.z = s.pz = z; s.vx = dx * speed; s.vy = dy * speed; s.vz = dz * speed; s.t = 0; s.life = kind ? 2.6 : team ? 2.3 : 1.15; s.dmg = dmg; s.team = team; s.own = own; s.tg = tg; s.kind = kind;
    }
    function missile(x, y, z, dx, dy, dz, tg, team, dmg) { msls.push({ x, y, z, dx, dy, dz, speed: team ? 55 : 70, tg, team, dmg, t: 0, life: team ? 7 : 5, lost: false, smoke: 0 }); }
    const wrecks = [];
    function kill(e, byPlayer) {
      if (!e.alive) return;
      e.alive = false; e.hp = 0;
      const big = e.boss || e.kind === 'core' ? 2.2 : e.r > 5 ? 1.25 : e.r > 4 ? 0.85 : 0.55;
      boom(e.x, e.y + e.cy, e.z, big);
      if (e.team === 1) { ms.kills++; ms.killsBy[e.kind] = (ms.killsBy[e.kind] || 0) + 1; if (e.K.score) addScore(e.K.score, e.x, e.y + e.r + 2, e.z, '', C.amber); }
      if (e.parts) for (const q of e.parts) kill(q, false);
      if (e.kind === 'core' && e.parent) e.parent.dying = 0.01;
      if (e.kind === 'gunship' || e.kind === 'cormorant' || e.kind === 'lifter') { if (wrecks.length > 5) wrecks.shift(); wrecks.push({ kind: e.kind, x: e.x, y: e.y, z: e.z, a: e.a, roll: 0, pitch: 0, vx: e.vx * 0.7, vy: 2, vz: e.vz * 0.7, spin: rand(-2.4, 2.4), scale: e.scale, tint: e.tint, t: 0 }); }
      if (p.lock === e) { p.lock = null; p.lockT = 0; }
      if (p.tether === e) p.tether = null;
      if (!AG.demo && big > 2) fx.flash('#ffd9a0', 0.22);
    }
    function damage(e, d, byPlayer) {
      if (!e.alive || e.inv) return;
      if (byPlayer && g.debug.assist) d *= 8;
      if (!byPlayer && e.team === 0 && g.debug.assist) return;
      e.hp -= d; e.hitT = 0.14; if (byPlayer) e.aggro = 7;
      if (e.hp <= 0) kill(e, byPlayer);
    }
    function hurtPlayer(d, sx, sz) {
      if (!p.alive || !ms || ms.phase !== 'play') return;
      d *= DIFF[g.diff].dmg * (AG.demo ? 0.3 : 1);
      if (g.debug.god) d = 0;
      const a = Math.min(p.armour, d * 0.8); p.armour -= a; p.hull -= d - a;
      p.hitT = 0.45; p.hurtT = 0; p.hitA = Math.atan2(sz - p.z, sx - p.x);
      ms.minHull = Math.min(ms.minHull, p.hull / p.S.hullMax);
      if (d > 0) { cam.shake = Math.max(cam.shake, 0.35 + d * 0.03); sfx.hit(); if (!AG.demo) AG.input.rumble(0.5, 0.3, 120); }
      if (p.hull <= 0) { p.hull = 0; p.alive = false; boom(p.x, p.y, p.z, 1.6); failMission('Vesper One went down'); }
      else if (p.hull < p.S.hullMax * 0.3 && !ms.said['vp-g-hull']) radio('vp-g-hull');
    }

    /* ---------- the craft ---------- */
    function solidAt(x, z) { let h = at(x, z), q = at(x + 3, z); if (q > h) h = q; q = at(x - 3, z); if (q > h) h = q; q = at(x, z + 3); if (q > h) h = q; q = at(x, z - 3); if (q > h) h = q; return h; }
    function knock(speed, nx, nz) {
      if (p.bumpT > 0 || !ms || ms.phase !== 'play') return;
      p.bumpT = 0.5;
      if (speed > 10) ms.bumps++;
      for (let k = 0; k < 6; k++) spark(p.x + nx * 3, p.y, p.z + nz * 3, rand(-12, 12), rand(-4, 10), rand(-12, 12), rand(0.2, 0.5), 1, 0.8, 0.5);
      sfx.bump();
      hurtPlayer(Math.max(0, speed - 6) * 0.55 * p.S.bump, p.x + nx, p.z + nz);
    }
    function flyPlayer(dt, ctl) {
      const S_ = p.S, pad = ctl.pad, hit = ctl.hit, on = p.alive && ms.phase === 'play';
      let mx = ctl.mx, my = ctl.my;
      if ((pad.dl || pad.dr) && Math.abs(mx) === 1) mx = 0;
      if ((pad.du || pad.dd) && Math.abs(my) === 1) my = 0;
      if (!on) { mx = 0; my = p.alive && ms.phase === 'intro' ? -0.55 : 0; }
      const rx = on ? ctl.rx : 0, ry = on ? ctl.ry : 0;
      if (p.bumpT > 0) p.bumpT -= dt; if (p.hitT > 0) p.hitT -= dt;
      /* armour cells recharge once the craft has been out of fire for a few seconds; the hull never does */
      p.hurtT += dt; if (p.hurtT > 4.5 && p.armour < p.S.armourMax && p.alive) p.armour = Math.min(p.S.armourMax, p.armour + (g.diff === 0 ? 8 : g.diff === 2 ? 4 : 6) * dt); if (p.mslWarn > 0) p.mslWarn -= dt; if (p.flareT > 0) p.flareT -= dt;
      p.spin += dt * 40;
      if (!p.alive) { p.vy -= 12 * dt; p.y = Math.max(Math.max(0, at(p.x, p.z)) + 1, p.y + p.vy * dt); p.x += p.vx * dt * 0.5; p.z += p.vz * dt * 0.5; if (chance(dt * 14)) puff(p.x, p.y + 1, p.z, rand(-1, 1), rand(2, 4), rand(-1, 1), 2.5, 3, 2.2, 0, 0.6); return; }
      p.boost = Math.min(1, p.boost + dt / S_.boostCool);
      if (on && hit.l3 && p.boost >= 1) { p.boost = 0; p.boostT = 1.7; sfx.dash(); }
      if (p.boostT > 0) p.boostT -= dt;
      const vmax = S_.vmax * (p.boostT > 0 ? 1.75 : 1);
      p.va = damp(p.va, rx * 1.95, 9, dt); p.a += p.va * dt;
      if (Math.abs(ry) > 0.12) p.pitch = clamp(p.pitch - ry * 1.1 * dt, -0.9, 0.55);
      else {
        let want = -0.1; const L = p.lock;
        if (L && L.alive) want = clamp(Math.atan2(L.y + L.cy - p.y, Math.hypot(L.x - p.x, L.z - p.z)), -0.9, 0.55);
        p.pitch = damp(p.pitch, want, L ? 3.4 : 1.3, dt);
      }
      const ca = Math.cos(p.a), sa = Math.sin(p.a), f = -my, s = mx;
      p.vx = damp(p.vx, (ca * f - sa * s * 0.8) * vmax, 2.4, dt); p.vz = damp(p.vz, (sa * f + ca * s * 0.8) * vmax, 2.4, dt);
      p.vy = damp(p.vy, on ? ((pad.rb ? 1 : 0) - (pad.lb ? 1 : 0)) * S_.climb : 0, 5, dt);
      p.roll = damp(p.roll, clamp(p.va * 0.3 + s * 0.32, -0.7, 0.7), 6, dt); p.tilt = damp(p.tilt, -f * 0.15, 4, dt);
      /* buildings: slide along them, lose a little hull for a hard knock, hop a low lip without harm */
      const B = 2.2;
      let n = p.x + p.vx * dt, h = solidAt(n, p.z);
      if (h > p.y - B) { if (h - p.y + B < 4.5) { p.y += Math.min(h - p.y + B + 0.3, 40 * dt); p.vx *= 0.9; } else { knock(Math.abs(p.vx), Math.sign(p.vx), 0); p.vx *= -0.35; } } else p.x = n;
      n = p.z + p.vz * dt; h = solidAt(p.x, n);
      if (h > p.y - B) { if (h - p.y + B < 4.5) { p.y += Math.min(h - p.y + B + 0.3, 40 * dt); p.vz *= 0.9; } else { knock(Math.abs(p.vz), 0, Math.sign(p.vz)); p.vz *= -0.35; } } else p.z = n;
      n = p.y + p.vy * dt; h = Math.max(0, solidAt(p.x, p.z)) + B + 0.8;
      if (n < h) { if (p.vy < -10) knock(-p.vy, 0, 0); n = Math.min(h, n + 40 * dt + (h - n > 6 ? h - n : 0)); if (p.vy < 0) p.vy = 0; }
      p.y = Math.min(n, 290);
      for (const q of city.slabs) {
        if (p.x < q.x0 - 3 || p.x > q.x1 + 3 || p.z < q.z0 - 3 || p.z > q.z1 + 3 || p.y < q.y0 - B || p.y > q.y1 + 2.4) continue;
        const up = q.y1 + 2.4 - p.y, dn = p.y - q.y0 + B, l = p.x - q.x0 + 3, r = q.x1 + 3 - p.x, nr = p.z - q.z0 + 3, fr = q.z1 + 3 - p.z, m = Math.min(up, dn, l, r, nr, fr);
        if (m === up) { p.y += up; if (p.vy < -10) knock(-p.vy, 0, 0); if (p.vy < 0) p.vy = 0; }
        else if (m === dn) { p.y -= dn; if (p.vy > 10) knock(p.vy, 0, 0); if (p.vy > 0) p.vy = 0; }
        else if (m === l) { p.x -= l; knock(Math.abs(p.vx), 1, 0); p.vx = -Math.abs(p.vx) * 0.35; }
        else if (m === r) { p.x += r; knock(Math.abs(p.vx), -1, 0); p.vx = Math.abs(p.vx) * 0.35; }
        else if (m === nr) { p.z -= nr; knock(Math.abs(p.vz), 0, 1); p.vz = -Math.abs(p.vz) * 0.35; }
        else { p.z += fr; knock(Math.abs(p.vz), 0, -1); p.vz = Math.abs(p.vz) * 0.35; }
      }
      const lo = -180, hi = city.size + 180;
      p.edge = (p.x < lo || p.x > hi || p.z < lo || p.z > hi) ? 1 : 0;
      if (p.x < lo) p.vx += (lo - p.x) * 3 * dt; if (p.x > hi) p.vx -= (p.x - hi) * 3 * dt; if (p.z < lo) p.vz += (lo - p.z) * 3 * dt; if (p.z > hi) p.vz -= (p.z - hi) * 3 * dt;
      if (p.hull < S_.hullMax * 0.35 && chance(dt * 9)) puff(p.x - ca * 3, p.y + 0.6, p.z - sa * 3, rand(-1, 1), rand(1, 3), rand(-1, 1), 1.4, 2.6, 1.4, 0, 0.5);
      /* service pads */
      p.pad = null; p.over = null;
      for (const q of city.pads) { if (Math.hypot(q.x - p.x, q.z - p.z) > 15 || p.y < q.y - 1) continue; if (p.y - q.y < 15) p.pad = q; else if (p.y - q.y < 70) p.over = q; }
      p.serv = false;
      if (p.pad && Math.hypot(p.vx, p.vz) < 22) {
        const q = p.pad; p.padT += dt; let tick = false; if (p.padT > 0.4) { p.padT = 0; tick = true; }
        if (q.kind === 'arm') {
          if (p.ammo < S_.ammoMax) { p.ammo = Math.min(S_.ammoMax, p.ammo + 240 * dt); p.serv = true; }
          if (tick) { if (p.msl < S_.mslMax) { p.msl++; p.serv = true; } if (p.rkt < S_.rktMax) { p.rkt = Math.min(S_.rktMax, p.rkt + 4); p.serv = true; } if (p.flares < S_.flareMax) { p.flares++; p.serv = true; } }
          if (p.ammo > S_.ammoMax * 0.5) p.dry = false;
        } else {
          if (p.hull < S_.hullMax) { p.hull = Math.min(S_.hullMax, p.hull + 17 * dt); p.serv = true; }
          if (p.armour < S_.armourMax) { p.armour = Math.min(S_.armourMax, p.armour + 22 * dt); p.serv = true; }
        }
        if (tick && p.serv) sfx.tick(q.kind === 'arm' ? 1400 : 1000);
      }
    }
    function pickLock(dt, ctl) {
      if (p.skipT > 0) p.skipT -= dt; else p.skip = null;
      if (ctl.hit.du || ctl.hit.r3) { p.skip = p.lock; p.skipT = 2.5; p.lock = null; sfx.tick(1300); }
      let best = null, bs = 1e9;
      for (let i = 0; i < E.length; i++) {
        const e = E[i];
        if (!e.alive || !e.lockable || e.inv || e === p.skip || !(e.team === 1 || (e.cap && !e.stalled))) continue;
        const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
        if (d > 440) continue;
        const an = Math.abs(angd(Math.atan2(dz, dx), p.a));
        if (an > 0.8) continue;
        const sc = an + d / 650 - (e === p.lock ? 0.3 : 0) - (e.obj ? 0.14 : 0);
        if (sc < bs) { bs = sc; best = e; }
      }
      if (best !== p.lock) { p.lock = best; p.lockT = 0; if (best) sfx.tick(1700); }
      const L = p.lock;
      if (L && L.team === 1 && !p.jam) { const was = p.lockK; p.lockT += dt; p.lockK = clamp(p.lockT / p.S.lockTime, 0, 1); if (was < 1 && p.lockK >= 1) AG.audio.tone({ type: 'square', f: 1900, dur: 0.09, vol: 0.07 }); } else { p.lockT = 0; p.lockK = 0; }
    }
    function fireWeapons(dt, ctl) {
      const S_ = p.S, pad = ctl.pad, hit = ctl.hit, as = g.debug.assist ? 6 : 1;
      const cp = Math.cos(p.pitch), ca = Math.cos(p.a), sa = Math.sin(p.a), fx_ = ca * cp, fy = Math.sin(p.pitch), fz = sa * cp, L = p.lock;
      p.firedT += dt; p.fireT -= dt; p.subT -= dt; if (p.muzzle > 0) p.muzzle -= dt * 10;
      if (hit.y || hit.dr) { p.sel = p.sel % 3 + 1; sfx.tick(1000); }
      if (hit.dl) { p.sel = (p.sel + 1) % 3 + 1; sfx.tick(1000); }
      /* where the guns point: at the locked target if it is near the nose, leading it */
      let ax = fx_, ay = fy, az = fz, near = 0;
      if (L && L.alive) {
        const d = dist3(L, p), tt = d / 430, lx = L.x + L.vx * tt - p.x, ly = L.y + L.cy + (L.vy || 0) * tt - p.y + 0.6, lz = L.z + L.vz * tt - p.z, l = Math.hypot(lx, ly, lz) || 1;
        near = (lx * fx_ + ly * fy + lz * fz) / l;
        if (near > 0.92) { ax = lx / l; ay = ly / l; az = lz / l; }
      }
      if ((ctl.rt > 0.3 || pad.rt || pad.a) && p.fireT <= 0) {
        const dry = p.ammo < 1;
        p.fireT = dry ? 0.3 : 0.075; if (!dry) p.ammo--;
        p.side = -(p.side || 1);
        shoot(p.x + fx_ * 4 - sa * p.side * 1.5, p.y - 0.5 + fy * 4, p.z + fz * 4 + ca * p.side * 1.5, ax + rand(-0.006, 0.006), ay + rand(-0.006, 0.006), az + rand(-0.006, 0.006), 430, S_.cannonDmg, 0, 1, null, 0);
        p.muzzle = 1; p.firedT = 0;
        AG.audio.noise({ type: 'bandpass', f: 1500, f2: 700, q: 0.8, dur: 0.06, vol: 0.085 }); AG.audio.tone({ type: 'square', f: 170, f2: 70, dur: 0.05, vol: 0.05 });
        if (dry && !p.dry) { p.dry = true; if (!ms.said['vp-g-ammo']) radio('vp-g-ammo'); }
      }
      const lt = ctl.lt > 0.3 || pad.lt;
      p.tether = null;
      if (p.sel === 1) {
        if (lt && p.subT <= 0) {
          if (p.msl < 1) { if (hit.lt) { hint('LANCETS EMPTY \u00b7 find a rearm pad'); sfx.tick(300); } }
          else if (p.jam) { if (hit.lt) { hint('MISSILE LOCK JAMMED'); sfx.tick(300); } }
          else if (!L || L.team !== 1 || p.lockK < 1) { if (hit.lt) { hint(L && L.team === 1 ? 'LOCKING\u2026' : 'NO LOCK'); sfx.tick(300); } }
          else { p.msl--; p.subT = 0.85; p.firedT = 0; missile(p.x + fx_ * 2, p.y - 1.2, p.z + fz * 2, fx_, fy - 0.05, fz, L, 0, 22); sfx.shootSoft(); AG.audio.noise({ type: 'bandpass', f: 500, f2: 2200, q: 0.7, dur: 0.5, vol: 0.12 }); }
        }
      } else if (p.sel === 2) {
        if (lt && p.subT <= 0) {
          if (p.rkt < 2) { if (hit.lt) { hint('HAIL PODS EMPTY \u00b7 find a rearm pad'); sfx.tick(300); } }
          else {
            p.rkt -= 2; p.subT = 0.3; p.firedT = 0;
            const g2 = near > 0.975;
            for (const sd of [-1, 1]) shoot(p.x + fx_ * 2 - sa * sd * 2.4, p.y - 0.8, p.z + fz * 2 + ca * sd * 2.4, (g2 ? ax : fx_) + rand(-0.012, 0.012), (g2 ? ay : fy) + rand(-0.012, 0.012), (g2 ? az : fz) + rand(-0.012, 0.012), 175, 5, 0, 1, null, 1);
            AG.audio.noise({ type: 'bandpass', f: 700, f2: 2400, q: 0.8, dur: 0.22, vol: 0.13 });
          }
        }
      } else if (lt) {
        const T = L && (L.cap || (L.K.air && !L.boss && !L.parent)) && dist3(L, p) < 180 ? L : null;
        if (!T) { if (hit.lt) { hint(L ? 'TETHER: CLOSE TO 180 M' : 'TETHER: NO TARGET'); sfx.tick(300); } }
        else if (p.energy > 0.02) {
          p.tether = T; p.energy = Math.max(0, p.energy - 0.16 * dt);
          if (T.cap) {
            T.stall = Math.min(1, T.stall + S_.snare * (T.rate || 1) * dt * as);
            if (T.stall >= 1 && !T.stalled) { T.stalled = true; T.obj = false; T.lockable = false; addScore(600, T.x, T.y + T.r + 3, T.z, 'STALLED', C.cyan); sfx.power(); for (let k = 0; k < 14; k++) spark(T.x, T.y + 2, T.z, rand(-10, 10), rand(2, 14), rand(-10, 10), rand(0.3, 0.8), 0.4, 0.85, 1); }
          } else { T.snare = (T.snare || 0) + dt; if (T.snare > 0.45) { T.snare = 0; T.stunT = 3.2; T.aggro = 5; } }
          if ((p.humT = (p.humT || 0) - dt) <= 0) { p.humT = 0.09; AG.audio.tone({ type: 'sawtooth', f: 90 + T.stall * 260, dur: 0.1, vol: 0.05 }); }
        }
      }
      if (!p.tether) p.energy = Math.min(1, p.energy + 0.22 * dt);
      /* the Lens: hold on a target to read it */
      p.scanE = null;
      if (pad.x) {
        let best = null, bs = 1e9;
        for (let i = 0; i < E.length; i++) {
          const e = E[i]; if (!e.alive || !e.scan || e.scanned) continue;
          const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz); if (d > (e.kind === 'site' ? 300 : 240)) continue;
          const an = Math.abs(angd(Math.atan2(dz, dx), p.a)); if (an > 0.85 && d > 40) continue;
          const sc = an + d / 500; if (sc < bs) { bs = sc; best = e; }
        }
        if (best) {
          p.scanE = best; best.scanP += dt / S_.scanTime * as;
          if ((p.humT = (p.humT || 0) - dt) <= 0) { p.humT = 0.12; AG.audio.tone({ type: 'sine', f: 900 + best.scanP * 900, dur: 0.06, vol: 0.05 }); }
          if (best.scanP >= 1) { best.scanned = true; best.scanP = 1; best.readT = 5; addScore(250, best.x, best.y + best.r + 4, best.z, 'SCANNED', C.cyan); if (best.bonus) ms.bonus++; sfx.pickup(); }
        } else if (hit.x) { hint('LENS: NOTHING TO READ IN RANGE'); sfx.tick(300); }
      }
      if (hit.b) {
        if (p.flares < 1) { hint('FLARES EMPTY'); sfx.tick(300); }
        else {
          p.flares--; p.flareT = 1.8; sfx.dash();
          for (let k = 0; k < 6; k++) { const sd = k % 2 ? 1 : -1; puff(p.x - ca * 3, p.y - 1, p.z - sa * 3, -ca * 14 - sa * sd * rand(8, 20) + p.vx, rand(-9, -2), -sa * 14 + ca * sd * rand(8, 20) + p.vz, 1.2, 1.2, rand(1.1, 1.8), 1, 1); }
          for (const m of msls) if (m.team === 1 && (g.debug.assist || chance(0.85))) m.lost = true;
        }
      }
    }

    /* ---------- everything else that moves ---------- */
    function fireAt(e, t, dist) {
      const sp = 150, tt = dist / sp * 0.8, err = t === p ? 0.03 + Math.hypot(p.vx, p.vz) * 0.0007 : 0.02, oy = e.cy + (e.K.air ? -0.6 : 1.2);
      let dx = t.x + t.vx * tt - e.x, dy = t.y + t.cy - e.y - oy, dz = t.z + t.vz * tt - e.z; const l = Math.hypot(dx, dy, dz) || 1;
      dx = dx / l + rand(-err, err); dy = dy / l + rand(-err, err); dz = dz / l + rand(-err, err);
      shoot(e.x + dx * 3, e.y + oy + dy * 3, e.z + dz * 3, dx, dy, dz, sp, e.K.dmg, 1, 0, t, 0);
      e.flashT = 0.06;
      const d = dist3(e, p); if (d < 260) AG.audio.noise({ type: 'bandpass', f: 1000, f2: 500, q: 1, dur: 0.05, vol: 0.05 * (1 - d / 260) });
    }
    function gunFire(e, t, dist, dt) {
      if (e.flashT > 0) e.flashT -= dt;
      if (e.burst > 0) { e.bt -= dt; if (e.bt <= 0) { e.bt = 0.11; e.burst--; fireAt(e, t, dist); } return; }
      e.cool -= dt;
      if (e.cool <= 0 && dist < e.K.range && t.alive) {
        /* foes take turns on the player rather than all firing at once */
        if (t === p) { if (ms.t < ms.atkT) { e.cool = rand(0.15, 0.4); return; } ms.atkT = ms.t + (0.42 + 0.2 * e.K.burst) * (g.diff === 0 ? 1.35 : g.diff === 2 ? 0.7 : 1); }
        e.cool = e.K.rate * rand(0.8, 1.3); e.burst = e.K.burst; e.bt = 0;
      }
    }
    function flyer(e, dt) {
      const K = e.K, boss = e.kind === 'cormorant';
      e.tgtT = (e.tgtT || 0) - dt;
      if (e.tgtT <= 0 || !e.tgt || !e.tgt.alive) { e.tgtT = rand(3, 5); const t = e.aggro <= 0 && e.tgtFn ? e.tgtFn() : null; e.tgt = t && t.alive ? t : p; }
      if (e.aggro > 0) e.tgt = p;
      const t = e.tgt;
      let speed = K.speed;
      if (boss) { const f = e.hp / e.max; e.phase = f < 0.33 ? 2 : f < 0.66 ? 1 : 0; speed *= 1 + e.phase * 0.16; }
      if (e.stunT > 0) {
        e.vx *= 1 - Math.min(1, 2 * dt); e.vz *= 1 - Math.min(1, 2 * dt); e.a += 3 * dt; e.y = Math.max(at(e.x, e.z) + 4, e.y - 3 * dt);
        if (chance(dt * 12)) spark(e.x, e.y, e.z, rand(-8, 8), rand(-2, 8), rand(-8, 8), 0.4, 0.4, 0.85, 1);
      } else {
        e.orb += e.orbW * dt * speed / 30;
        const ring = K.ring * e.ringK, tx = t.x + Math.cos(e.orb) * ring, tz = t.z + Math.sin(e.orb) * ring, dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz) || 1, sp = Math.min(speed, d * 1.2);
        e.vx = damp(e.vx, dx / d * sp, 1.6, dt); e.vz = damp(e.vz, dz / d * sp, 1.6, dt);
        e.x += e.vx * dt; e.z += e.vz * dt;
        const fl = Math.max(at(e.x, e.z), at(e.x + e.vx * 1.2, e.z + e.vz * 1.2));
        const ty = Math.max(Math.min(t.y + K.above + (t === p ? 0 : 24), fl + 85, 175), fl + 9);
        e.vy = damp(e.vy, clamp((ty - e.y) * 1.4, -14, 24), 4, dt); e.y += e.vy * dt; if (e.y < fl + 3) e.y = fl + 3;
        e.a += angd(Math.atan2(t.z - e.z, t.x - e.x), e.a) * Math.min(1, 4 * dt);
        e.roll = damp(e.roll, clamp(e.orbW * 1.1, -0.45, 0.45), 3, dt);
      }
      const dist = dist3(t, e);
      if (e.stunT <= 0) {
        gunFire(e, t, dist, dt);
        if (K.msl && t === p && p.alive) { e.mslT -= dt; if (e.mslT <= 0 && dist < 340 && dist > 70 && ms.phase === 'play') { e.mslT = K.msl * rand(0.8, 1.3) * (boss && e.phase ? 0.75 : 1); const l = dist || 1; missile(e.x, e.y - 1.2, e.z, (p.x - e.x) / l, (p.y - e.y) / l, (p.z - e.z) / l, p, 1, 13); p.mslWarn = 1.2; sfx.alarm(); } }
      }
      if (boss) {
        e.spawnT -= dt;
        if (e.phase >= 1 && e.spawnT <= 0) { e.spawnT = 17; let n = 0; for (const q of E) if (q.alive && q.kind === 'drone') n++; if (n < 4) wave({ drone: 2 }, [e.x, e.z], null); }
        if (e.phase === 2) { e.dashT -= dt; if (e.dashT <= 0) { e.dashT = rand(7, 10); e.orb += Math.PI * 0.8; } }
      }
      if (e.hp < e.max * 0.45 && K.r > 5 && chance(dt * (boss ? 14 : 8))) puff(e.x - Math.cos(e.a) * 4, e.y + 0.5, e.z - Math.sin(e.a) * 4, rand(-1, 1), rand(1, 3), rand(-1, 1), 1.6, 3, 1.6, e.hp < e.max * 0.2 ? 0.5 : 0, 0.55);
    }
    function drive(e, dt) {
      if (e.park || !e.rt) return;
      let want = e.speed;
      if (e.stalled) want = 0; else if (e.stall > 0) { want *= 1 - e.stall * 0.7; if (p.tether !== e) e.stall = Math.max(0, e.stall - 0.07 * dt); }
      if (e.cautious) {
        let halt = false; for (const q of E) if (q.alive && q.block && Math.hypot(q.x - e.x, q.z - e.z) < 225) { halt = true; q.obj = true; break; }
        if (halt) { want = 0; e.halted = true; } else if (e.halted) { e.halted = false; stageEvent('moving'); }
      }
      if (e.arrived) want = 0;
      e.v = damp(e.v, want, 1.5, dt); e.s += e.v * dt;
      if (!e.rt.loop && e.s >= e.rt.len - 0.5) { e.s = e.rt.len; if (!e.arrived) { e.arrived = true; if (e.flee && !e.stalled) e.escaped = true; } }
      routePos(e.rt, e.s, city.lane + 0.3, RP);
      const k = Math.min(1, 7 * dt); e.x += (RP.x - e.x) * k; e.z += (RP.z - e.z) * k; e.a += angd(RP.a, e.a) * Math.min(1, 5 * dt);
      e.vx = Math.cos(e.a) * e.v; e.vz = Math.sin(e.a) * e.v; e.prog = e.rt.loop ? 0 : e.s / e.rt.len;
      if (e.stalled && chance(dt * 5)) puff(e.x + Math.cos(e.a) * 2, 1.5, e.z + Math.sin(e.a) * 2, rand(-0.5, 0.5), rand(1, 2.5), rand(-0.5, 0.5), 0.9, 1.6, 1.3, 0, 0.4);
      if (e.hp < e.max * 0.5 && chance(dt * 6)) puff(e.x, 2.5, e.z, rand(-0.5, 0.5), rand(1.5, 3), rand(-0.5, 0.5), 1.2, 2.2, 1.5, 0, 0.5);
    }
    function wingTick(e, dt) {
      if (e.down) {
        if (e.landed) { if (chance(dt * 3)) puff(e.x, e.y + 1.5, e.z, rand(-0.5, 0.5), rand(1, 2.5), rand(-0.5, 0.5), 1.2, 2, 2, 0, 0.45); return; }
        e.vy = damp(e.vy, -8, 1, dt); e.a += 1.3 * dt; e.x += Math.cos(e.a) * 7 * dt; e.z += Math.sin(e.a) * 7 * dt; e.y += e.vy * dt; e.roll = 0.25;
        const fl = Math.max(0, at(e.x, e.z)) + 1.5; if (e.y <= fl) { e.y = fl; e.landed = true; e.roll = 0.12; }
        if (chance(dt * 16)) puff(e.x, e.y + 1, e.z, rand(-1, 1), rand(1, 3), rand(-1, 1), 1.6, 3, 1.8, chance(0.3) ? 0.5 : 0, 0.55);
        return;
      }
      e.tgtT = (e.tgtT || 0) - dt;
      if (e.tgtT <= 0 || (e.tgt && !e.tgt.alive)) { e.tgtT = 1.2; let t = null, bd = 340; for (const q of E) if (q.alive && q.team === 1 && !q.inv) { const d = dist2(q, p); if (d < bd) { bd = d; t = q; } } e.tgt = t; }
      const t = ms.tail ? null : e.tgt;
      let gx, gz, gy, face;
      if (t) { e.orb += 0.45 * dt; gx = t.x + Math.cos(e.orb) * 95; gz = t.z + Math.sin(e.orb) * 95; gy = t.y + t.cy + 16; face = Math.atan2(t.z - e.z, t.x - e.x); }
      else { const ca = Math.cos(p.a), sa = Math.sin(p.a); gx = p.x - ca * 20 + sa * 17; gz = p.z - sa * 20 - ca * 17; gy = p.y + 4; face = p.a; }
      const dx = gx - e.x, dz = gz - e.z, d = Math.hypot(dx, dz) || 1, sp = Math.min(56, d * 1.6);
      e.vx = damp(e.vx, dx / d * sp, 2.5, dt); e.vz = damp(e.vz, dz / d * sp, 2.5, dt); e.x += e.vx * dt; e.z += e.vz * dt;
      const fl = Math.max(at(e.x, e.z), at(e.x + e.vx, e.z + e.vz)) + 8; if (gy < fl) gy = fl;
      e.vy = damp(e.vy, clamp((gy - e.y) * 1.6, -14, 24), 4, dt); e.y += e.vy * dt; if (e.y < fl - 4) e.y = fl - 4;
      const da = angd(face, e.a); e.a += da * Math.min(1, 4 * dt); e.roll = damp(e.roll, clamp(da * 0.8, -0.5, 0.5), 4, dt);
      if (t) { e.fireT -= dt; const dd = dist3(t, e); if (e.fireT <= 0 && dd < 270 && ms.phase === 'play') { e.fireT = 0.28; const tt = dd / 430, lx = t.x + t.vx * tt - e.x, ly = t.y + t.cy - e.y, lz = t.z + t.vz * tt - e.z, l = Math.hypot(lx, ly, lz) || 1; shoot(e.x + lx / l * 4, e.y - 0.5, e.z + lz / l * 4, lx / l + rand(-0.012, 0.012), ly / l + rand(-0.012, 0.012), lz / l + rand(-0.012, 0.012), 430, 1.1, 0, 0, null, 0); e.flashT = 0.05; } }
      if (e.flashT > 0) e.flashT -= dt;
    }
    function tickEntities(dt) {
      let jam = false;
      for (let i = 0; i < E.length; i++) {
        const e = E[i]; if (!e.alive) continue;
        e.t += dt; if (e.hitT > 0) e.hitT -= dt; if (e.aggro > 0) e.aggro -= dt; if (e.stunT > 0) e.stunT -= dt; if (e.readT > 0) e.readT -= dt;
        const K = e.K;
        if (e.parent) {
          const b = e.parent, c = Math.cos(b.a), s = Math.sin(b.a);
          e.x = b.x + e.off[0] * c - e.off[2] * s; e.z = b.z + e.off[0] * s + e.off[2] * c; e.y = b.y + e.off[1]; e.vx = b.vx; e.vz = b.vz; e.a = b.a;
          if (e.kind === 'emitter') jam = true;
          continue;
        }
        switch (e.kind) {
          case 'drone': case 'gunship': case 'cormorant': flyer(e, dt); break;
          case 'wing': wingTick(e, dt); break;
          case 'sentry': {
            e.ba += 0.42 * dt; e.a = e.ba;
            const bx = Math.cos(e.ba) * 0.62, bz = Math.sin(e.ba) * 0.62, dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z, d = Math.hypot(dx, dy, dz) || 1, seen = (dx * bx - dy * 0.78 + dz * bz) / d > 0.955 && d < 190;
            e.spot = damp(e.spot, seen ? 1 : 0, 8, dt);
            if (seen && ms.tail && !g.debug.assist) ms.susAdd += 48 * dt;
            break;
          }
          case 'turret': case 'guntruck': {
            const t = e.pref && e.pref.alive && e.aggro <= 0 && dist3(e.pref, e) < K.range ? e.pref : p, d = dist3(t, e);
            const fa = Math.atan2(t.z - e.z, t.x - e.x);
            if (e.kind === 'turret') e.a += angd(fa, e.a) * Math.min(1, 3 * dt);
            if (t.alive && d < K.range && ms.phase === 'play') gunFire(e, t, d, dt);
            break;
          }
          case 'lifter': {
            if (e.spool > 0) { e.spool -= dt; break; }
            const sp = e.stunT > 0 ? 2 : K.speed, k = clamp((e.y - 5) / 30, 0.12, 1);
            e.vx = damp(e.vx, e.dir[0] * sp * k, 0.9, dt); e.vz = damp(e.vz, e.dir[1] * sp * k, 0.9, dt);
            const want = Math.max(74, at(e.x, e.z) + 14, at(e.x + e.vx * 2.5, e.z + e.vz * 2.5) + 14);
            e.vy = damp(e.vy, clamp(want - e.y, -4, 9), 2, dt);
            e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; e.a += angd(Math.atan2(e.dir[1], e.dir[0]), e.a) * Math.min(1, dt);
            if (e.x < -130 || e.z < -130 || e.x > city.size + 130 || e.z > city.size + 130) e.escaped = true;
            if (e.hp < e.max * 0.5 && chance(dt * 8)) puff(e.x, e.y + 1, e.z, rand(-1, 1), rand(1, 3), rand(-1, 1), 1.6, 3, 1.6, 0, 0.55);
            break;
          }
          case 'dray': {
            let n = 0; for (const q of e.parts) { if (q.alive) n++; else if (chance(dt * 7)) { const c = Math.cos(e.a), s = Math.sin(e.a); puff(e.x + q.off[0] * c - q.off[2] * s, e.y + 3, e.z + q.off[0] * s + q.off[2] * c, rand(-1, 1), rand(2, 4), rand(-1, 1), 2.2, 4, 2.2, chance(0.25) ? 0.6 : 0, 0.6); } }
            if (!n) { e.vy = damp(e.vy, -2.6, 1, dt); e.y = Math.max(8.5, e.y + e.vy * dt); e.vx *= 1 - Math.min(1, dt); e.vz *= 1 - Math.min(1, dt); e.x += e.vx * dt; e.z += e.vz * dt; break; }
            const sp = K.speed * (0.4 + 0.15 * n), pt = e.path[e.pi], dx = pt[0] - e.x, dz = pt[1] - e.z, d = Math.hypot(dx, dz) || 1;
            if (d < 16) { if (e.pi < e.path.length - 1) e.pi++; else e.escaped = true; }
            e.vx = damp(e.vx, dx / d * sp, 0.8, dt); e.vz = damp(e.vz, dz / d * sp, 0.8, dt); e.x += e.vx * dt; e.z += e.vz * dt;
            e.a += angd(Math.atan2(dz, dx), e.a) * Math.min(1, 0.7 * dt);
            e.y = damp(e.y, Math.max(e.alt0, at(e.x, e.z) + 18), 0.6, dt);
            const dd = dist3(p, e); if (p.alive && ms.phase === 'play') gunFire(e, p, dd, dt);
            break;
          }
          case 'palisade': {
            if (e.dying) {
              e.dying += dt; e.y -= e.dying * 3.2 * dt; e.a += 0.5 * dt;
              if (chance(dt * 7)) boom(e.x + rand(-26, 26), e.y + rand(-4, 6), e.z + rand(-26, 26), rand(0.5, 1.2));
              if (e.dying > 3.4) { e.inv = false; kill(e, true); }
              break;
            }
            e.a += 0.1 * dt; e.spawnT -= dt; e.cool -= dt;
            const d = dist3(p, e);
            if (e.cool <= 0 && d < K.range && p.alive && ms.phase === 'play') {
              e.cool = 1.1; let src = null, n = 0;
              for (const q of e.parts) if (q.alive && chance(1 / ++n)) src = q;
              if (!src) for (const q of E) if (q.alive && q.parent === e) src = q;
              if (src) { src.K = K; fireAt(src, p, dist3(p, src)); src.K = KIND[src.kind]; }
            }
            if (e.spawnT <= 0) { e.spawnT = 18; let n = 0; for (const q of E) if (q.alive && q.kind === 'drone') n++; if (n < 4 && ms.phase === 'play') wave({ drone: 2 }, [e.x, e.z], null); }
            break;
          }
          case 'charge': if (!e.stalled && chance(dt * 2)) spark(e.x, e.y + 6, e.z, rand(-3, 3), rand(2, 6), rand(-3, 3), 0.4, 1, 0.3, 0.2); break;
          default: if (K.veh) drive(e, dt);
        }
      }
      p.jam = jam;
      for (let i = wrecks.length - 1; i >= 0; i--) {
        const w = wrecks[i]; w.t += dt; w.vy -= 16 * dt; w.x += w.vx * dt; w.y += w.vy * dt; w.z += w.vz * dt; w.a += w.spin * dt; w.roll += w.spin * 0.6 * dt; w.pitch = Math.max(-0.9, w.pitch - 0.5 * dt);
        if (chance(dt * 26)) puff(w.x, w.y, w.z, rand(-1, 1), rand(0, 2), rand(-1, 1), 1.8, 3.5, 1.5, chance(0.4) ? 0.7 : 0, 0.6);
        if (w.y < Math.max(0, at(w.x, w.z)) + 1 || w.t > 9) { boom(w.x, w.y + 1, w.z, w.kind === 'cormorant' ? 1.8 : 1); wrecks.splice(i, 1); }
      }
    }
    function impact(s) {
      for (let k = 0; k < 3; k++) spark(s.x, s.y, s.z, rand(-9, 9) - s.vx * 0.02, rand(0, 10), rand(-9, 9) - s.vz * 0.02, rand(0.15, 0.4), 1, 0.8, 0.45);
      if (s.kind === 1) {
        boom(s.x, s.y, s.z, 0.55);
        for (let j = 0; j < E.length; j++) { const e = E[j]; if (!e.alive || e.team !== 1 || e.inv) continue; const d = Math.hypot(e.x - s.x, e.y + e.cy - s.y, e.z - s.z); if (d < 10 + e.r) damage(e, 3 * (1 - d / (10 + e.r)), true); }
      } else if (chance(0.4)) puff(s.x, s.y, s.z, 0, 1.5, 0, 0.5, 1.6, 0.5, 0, 0.35);
      s.t = s.life;
    }
    function tickShots(dt) {
      for (let i = 0; i < shots.length; i++) {
        const s = shots[i]; if (s.t >= s.life) continue;
        s.t += dt; s.px = s.x; s.py = s.y; s.pz = s.z;
        const sx = s.vx * dt, sy = s.vy * dt, sz = s.vz * dt;
        s.x += sx; s.y += sy; s.z += sz;
        if (s.kind === 1 && chance(dt * 40)) puff(s.px, s.py, s.pz, 0, 0.4, 0, 0.5, 1.7, 0.55, 0, 0.4);
        if (s.t >= s.life) { if (s.kind === 1) impact(s); continue; }
        if (s.y < 0.2 || at(s.x, s.z) > s.y) {
          const t = s.tg;
          if (s.team === 1 && t && t.kind === 'asset' && t.alive && Math.hypot(s.x - t.x, s.z - t.z) < t.r + 10) damage(t, s.dmg * 0.35, false);
          impact(s); continue;
        }
        const l2 = sx * sx + sy * sy + sz * sz || 1;
        if (s.team === 0) {
          for (let j = 0; j < E.length; j++) {
            const e = E[j]; if (!e.alive || e.team !== 1 || e.inv) continue;
            const ex = e.x - s.px, ey = e.y + e.cy - s.py, ez = e.z - s.pz, u = clamp((ex * sx + ey * sy + ez * sz) / l2, 0, 1), dx = ex - sx * u, dy = ey - sy * u, dz = ez - sz * u, r = e.r + 1.5;
            if (dx * dx + dy * dy + dz * dz < r * r) { s.x = s.px + sx * u; s.y = s.py + sy * u; s.z = s.pz + sz * u; damage(e, s.dmg, s.own === 1); if (s.own && !AG.demo) p.hitMark = 0.12; impact(s); break; }
          }
        } else {
          let ex = p.x - s.px, ey = p.y - s.py, ez = p.z - s.pz, u = clamp((ex * sx + ey * sy + ez * sz) / l2, 0, 1), dx = ex - sx * u, dy = ey - sy * u, dz = ez - sz * u;
          if (p.alive && dx * dx + dy * dy + dz * dz < 11) { hurtPlayer(s.dmg, s.px, s.pz); impact(s); continue; }
          const t = s.tg;
          if (t && t !== p && t.alive && t.kind !== 'asset') {
            ex = t.x - s.px; ey = t.y + t.cy - s.py; ez = t.z - s.pz; u = clamp((ex * sx + ey * sy + ez * sz) / l2, 0, 1); dx = ex - sx * u; dy = ey - sy * u; dz = ez - sz * u;
            if (dx * dx + dy * dy + dz * dz < (t.r + 1.5) * (t.r + 1.5)) { damage(t, s.dmg * 0.35, false); impact(s); }
          }
        }
      }
    }
    function tickMissiles(dt) {
      for (let i = msls.length - 1; i >= 0; i--) {
        const m = msls[i], t = m.tg; m.t += dt;
        let dead = m.t > m.life;
        m.speed = Math.min(m.team ? 92 : 200, m.speed + 150 * dt);
        if (t && t.alive && !m.lost) {
          const dx = t.x - m.x, dy = t.y + t.cy - m.y, dz = t.z - m.z, d = Math.hypot(dx, dy, dz) || 1, k = Math.min(1, (m.team ? 1.5 : 5) * dt);
          m.dx += (dx / d - m.dx) * k; m.dy += (dy / d - m.dy) * k; m.dz += (dz / d - m.dz) * k;
          const l = Math.hypot(m.dx, m.dy, m.dz) || 1; m.dx /= l; m.dy /= l; m.dz /= l;
          if (d < t.r + 2 + m.speed * dt) { if (t === p) hurtPlayer(m.dmg, m.x, m.z); else damage(t, m.dmg, m.team === 0); boom(m.x, m.y, m.z, 0.6); dead = true; }
          if (m.team === 1 && t === p) p.mslWarn = Math.max(p.mslWarn, 0.25);
        }
        m.x += m.dx * m.speed * dt; m.y += m.dy * m.speed * dt; m.z += m.dz * m.speed * dt;
        if (!dead && (m.y < 0.3 || at(m.x, m.z) > m.y)) { boom(m.x, m.y, m.z, 0.5); dead = true; }
        if ((m.smoke -= dt) <= 0) { m.smoke = 0.028; puff(m.x - m.dx * 1.5, m.y - m.dy * 1.5, m.z - m.dz * 1.5, rand(-0.5, 0.5), rand(0, 0.8), rand(-0.5, 0.5), 0.7, 2.4, 0.8, 0, 0.45); }
        if (dead) msls.splice(i, 1);
      }
    }
    let smokeT = 0;
    function tickFx(dt) {
      for (let i = 0; i < puffs.length; i++) { const q = puffs[i]; if (q.t >= q.life) continue; q.t += dt; const k = 1 - Math.min(1, 1.6 * dt); q.vx *= k; q.vz *= k; q.vy = q.vy * k + (q.heat > 0.5 ? 2 : 0.6) * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; }
      for (let i = 0; i < sparks.length; i++) { const q = sparks[i]; if (q.t >= q.life) continue; q.t += dt; q.vy -= 22 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; }
      for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > 1.5) pops.splice(i, 1); }
      smokeT -= dt;
      if (smokeT <= 0 && city) {
        smokeT = 0.22;
        for (const q of city.smokes) {
          if (Math.hypot(q.x - cam.ex, q.z - cam.ez) > 720) continue;
          if (q.kind === 'flare') { puff(q.x + rand(-0.6, 0.6), q.y + 1, q.z + rand(-0.6, 0.6), rand(1, 3), rand(7, 11), rand(-1, 1), 2.2, 2.4, rand(0.7, 1.1), 1, 0.9); puff(q.x, q.y + 9, q.z, rand(2, 4), rand(5, 8), rand(-1, 1), 3, 4, 3.4, 0, 0.35); }
          else puff(q.x, q.y, q.z, rand(1.5, 3.5), rand(4, 7), rand(-0.8, 0.8), 2.6, 3.4, rand(3.2, 4.4), 0, 0.42);
        }
      }
      if (cam.shake > 0) cam.shake = Math.max(0, cam.shake - dt * 2.2);
    }

    /* ---------- the mission clock and its stages ---------- */
    function tickMission(dt) {
      const st = ms.st; st.t += dt;
      if (st.limit) { ms.left = st.limit - st.t; if (ms.left <= 0) { ms.left = 0; failMission(st.lost || 'Out of time'); return; } if (ms.left < 10 && Math.floor(ms.left) !== Math.floor(ms.left + dt)) sfx.tick(700); }
      if (st.asset && !st.asset.alive) { failMission(st.lost || 'The asset was lost'); return; }
      const r = st.tick(dt);
      if (typeof r === 'string') { failMission(r); return; }
      if (r === 1) {
        stageEvent('done'); if (st.after) radio(st.after);
        addScore(400);
        if (ms.stageI >= ms.stages.length - 1) winMission(); else startStage(ms.stageI + 1);
      }
    }

    /* ---------- camera ---------- */
    function camGoal(o, swing, dist) {
      const cp = Math.cos(p.pitch * 0.55), a = cam.a + swing;
      o[0] = p.x - Math.cos(a) * dist * cp; o[1] = p.y + 6.2 - p.pitch * 9 + (dist - 21) * 0.2; o[2] = p.z - Math.sin(a) * dist * cp;
    }
    const CG = [0, 0, 0];
    function camSnap() { cam.a = p.a; camGoal(CG, 0, 21); cam.ex = CG[0]; cam.ey = CG[1]; cam.ez = CG[2]; cam.tx = p.x; cam.ty = p.y; cam.tz = p.z; cam.shake = 0; cam.fov = 60; }
    function camTick(dt) {
      let swing = 0, dist = 21, rate = 9;
      if (ms.phase === 'intro') { const k = clamp(ms.phaseT / 2.6, 0, 1), e = 1 - k * k * (3 - 2 * k); swing = e * 2.5; dist = 21 + e * 16; rate = 30; }
      else if (ms.phase === 'won') { swing = Math.min(ms.phaseT, 12) * 0.32; dist = 21 + Math.min(ms.phaseT, 4) * 5; rate = 4; }
      else if (ms.phase === 'lost') { swing = ms.phaseT * 0.25; dist = 30; rate = 3; }
      else if (g.mode === 'debrief') { swing = 3.84 + g.modeT * 0.08; dist = 41; rate = 3; }
      cam.a += angd(p.a, cam.a) * Math.min(1, 6.5 * dt);
      camGoal(CG, swing, dist);
      const k = Math.min(1, rate * dt);
      cam.ex += (CG[0] - cam.ex) * k; cam.ey += (CG[1] - cam.ey) * k; cam.ez += (CG[2] - cam.ez) * k;
      const h = at(cam.ex, cam.ez) + 2.5; if (cam.ey < h) cam.ey += (h - cam.ey) * Math.min(1, 14 * dt);
      const cp = Math.cos(p.pitch), look = swing ? 0 : 60;
      const tx = p.x + Math.cos(cam.a) * cp * look, ty = p.y + 2 + Math.sin(p.pitch) * look, tz = p.z + Math.sin(cam.a) * cp * look, kt = Math.min(1, 12 * dt);
      cam.tx += (tx - cam.tx) * kt; cam.ty += (ty - cam.ty) * kt; cam.tz += (tz - cam.tz) * kt;
      cam.fov = damp(cam.fov, 60 + (p.boostT > 0 ? 9 : 0) + clamp(Math.hypot(p.vx, p.vz) / 60, 0, 1) * 4, 4, dt);
    }
    /* the front end looks down on the district of the mission in hand */
    function setScene(idx) {
      const def = MISSIONS[clamp(idx, 0, MISSIONS.length - 1)];
      if (ms || !city || city.id !== def.city || theme !== THEMES[def.theme]) {
        city = getCity(def.city); theme = THEMES[def.theme]; ms = null;
        E.length = 0; shots.length = 0; msls.length = 0; puffs.length = 0; sparks.length = 0; pops.length = 0; wrecks.length = 0;
      }
    }
    function sceneCam(dt) {
      const v = city.d.view, P = city.P, a = g.t * 0.035 + (g.mode === 'ending' ? 2 : 0), tx = v[3] * P, tz = v[4] * P, r = Math.hypot(v[0] - v[3], v[1] - v[4]) * P;
      cam.ex = tx + Math.cos(a) * r; cam.ez = tz + Math.sin(a) * r; cam.ey = Math.max(v[2], at(cam.ex, cam.ez) + 20); cam.tx = tx; cam.ty = 30; cam.tz = tz; cam.fov = 52; cam.a = a + Math.PI; cam.shake = 0;
      void dt;
    }

    /* ---------- front end ---------- */
    function nav(ctl, dt) {
      const v = ctl.hit.du ? -1 : ctl.hit.dd ? 1 : ctl.my < -0.55 ? -1 : ctl.my > 0.55 ? 1 : 0, h = ctl.hit.dl ? -1 : ctl.hit.dr ? 1 : ctl.mx < -0.55 ? -1 : ctl.mx > 0.55 ? 1 : 0, key = v * 3 + h;
      g.navY = g.navX = 0;
      if (!key) { g.navHeld = 0; return; }
      if (key !== g.navHeld) { g.navHeld = key; g.navT = 0.34; } else { g.navT -= dt; if (g.navT > 0) return; g.navT = 0.14; }
      g.navY = v; g.navX = h; sfx.move();
    }
    const yes = ctl => ctl.hit.a || ctl.fireHit, no = ctl => ctl.hit.b || ctl.altHit;
    const nextIdx = () => Math.min(save.next, MISSIONS.length - 1);
    function tune(id) { if (AG.demo || g.track === id) return; g.track = id; AG.audio.music.play(id); }
    function toMenu() { g.mode = 'menu'; g.modeT = 0; g.hintT = 0; g.sel = 0; hushRadio(); setScene(nextIdx()); tune('vesper-brief'); }
    function openBrief(idx) {
      g.cur = idx; g.mode = 'brief'; g.modeT = 0; g.briefT = 0; g.launching = false; g.launchT = 0; hushRadio(); setScene(idx); tune('vesper-brief');
      radio(MISSIONS[idx].brief);
    }
    function toDebrief() {
      g.mode = 'debrief'; g.modeT = 0; g.sel = 0; tune('vesper-brief');
      if (ms.phase === 'won') { hushRadio(); radio(ms.def.deb, ms.def.debWho); }
    }
    function debriefItems() {
      if (ms.phase === 'won') return [ms.idx >= MISSIONS.length - 1 ? 'Epilogue' : 'Next mission: ' + MISSIONS[ms.idx + 1].name, 'Fly it again', 'Hangar', 'Main menu'];
      return g.craft > 0 ? ['Retry mission', 'Main menu'] : ['End session'];
    }
    function tickFront(dt, ctl) {
      nav(ctl, dt);
      if (g.mode === 'menu') {
        g.sel = mod(g.sel + g.navY, 5);
        if (g.sel === 3 && g.navX) { g.diff = mod(g.diff + g.navX, 3); persist(); }
        if (yes(ctl)) {
          sfx.select();
          if (g.sel === 0) openBrief(nextIdx());
          else if (g.sel === 1) { g.mode = 'select'; g.modeT = 0; g.hintT = 0; g.list = nextIdx(); }
          else if (g.sel === 2) { g.mode = 'hangar'; g.modeT = 0; g.hintT = 0; g.hsel = 0; }
          else if (g.sel === 3) { g.diff = (g.diff + 1) % 3; persist(); }
          else g.over = true;
        }
      } else if (g.mode === 'select') {
        if (g.navY) g.list = clamp(g.list + g.navY * 4, 0, MISSIONS.length - 1);
        if (g.navX) g.list = clamp(g.list + g.navX, 0, MISSIONS.length - 1);
        if (g.navY || g.navX) setScene(Math.min(g.list, save.next));
        if (no(ctl)) { sfx.back(); toMenu(); }
        else if (yes(ctl)) { if (g.list <= save.next) { sfx.select(); openBrief(g.list); } else { sfx.back(); hint('LOCKED \u00b7 finish ' + MISSIONS[g.list - 1].name + ' first'); } }
      } else if (g.mode === 'hangar') {
        g.hsel = mod(g.hsel + g.navY, UPG.length);
        if (no(ctl)) { sfx.back(); toMenu(); }
        else if (yes(ctl)) {
          const u = UPG[g.hsel], lv = save.up[u.k];
          if (lv >= 3) { sfx.back(); hint('FULLY UPGRADED'); }
          else if (save.credits < COST[lv]) { sfx.back(); hint('NOT ENOUGH CREDITS'); }
          else { save.credits -= COST[lv]; save.up[u.k] = lv + 1; persist(); sfx.power(); }
        }
      } else if (g.mode === 'brief') {
        g.briefT += dt;
        if (no(ctl)) { sfx.back(); toMenu(); return; }
        if (!g.launching && g.briefT > 2 && !line && !radioQ.length) { g.launching = true; g.launchT = 1.1; }
        if (g.launching) g.launchT -= dt;
        if ((yes(ctl) && g.briefT > 0.3) || (g.launching && g.launchT <= 0)) { sfx.start(); startMission(g.cur); }
      } else if (g.mode === 'debrief') {
        const items = debriefItems();
        g.sel = mod(g.sel + g.navY, items.length);
        if (yes(ctl) && g.modeT > 0.5) {
          sfx.select();
          if (ms.phase === 'won') {
            if (g.sel === 0) { if (ms.idx >= MISSIONS.length - 1) { g.mode = 'ending'; g.modeT = 0; g.endT = 0; hushRadio(); city = getCity('docks'); theme = THEMES.dawn; ms = null; E.length = 0; shots.length = 0; msls.length = 0; puffs.length = 0; sparks.length = 0; wrecks.length = 0; radio('vp-end1'); radio('vp-end2'); } else openBrief(ms.idx + 1); }
            else if (g.sel === 1) openBrief(ms.idx);
            else if (g.sel === 2) { hushRadio(); setScene(nextIdx()); g.mode = 'hangar'; g.modeT = 0; g.hsel = 0; }
            else toMenu();
          } else if (g.craft <= 0) g.over = true;
          else if (g.sel === 0) { hushRadio(); startMission(ms.idx); }
          else toMenu();
        }
      } else if (g.mode === 'ending') {
        g.endT += dt;
        if ((g.endT > 7 && !line && !radioQ.length) || (yes(ctl) && g.endT > 1) || g.endT > 40) { g.mode = 'credits'; g.modeT = 0; hushRadio(); }
      } else if (g.mode === 'credits') {
        if (g.modeT > 27 || (yes(ctl) && g.modeT > 1)) g.over = true;
      }
    }
    function tickFly(dt, ctl) {
      ms.phaseT += dt;
      if (ms.phase === 'intro' && ms.phaseT > 2.6) { ms.phase = 'play'; ms.phaseT = 0; startStage(0); }
      if (ms.phase === 'play') ms.t += dt;
      flyPlayer(dt, ctl);
      if (p.alive && ms.phase === 'play') { pickLock(dt, ctl); fireWeapons(dt, ctl); } else { p.tether = null; p.scanE = null; }
      tickEntities(dt); tickShots(dt); tickMissiles(dt);
      if (ms.phase === 'play') tickMission(dt);
      camTick(dt);
      ms.blast[3] *= Math.exp(-dt * 5);
      if (theme.bolt) { ms.boltT -= dt; if (ms.boltT <= 0) { ms.boltT = rand(5, 14) / theme.bolt; ms.flash = 1; AG.audio.noise({ f: 300, f2: 40, dur: 1.6, vol: 0.2, delay: rand(0.2, 0.9) }); } }
      ms.flash *= Math.exp(-dt * 5);
      if (p.hitMark > 0) p.hitMark -= dt;
      if (ms.phase === 'won' && ((ms.phaseT > 4 && !line && !radioQ.length) || ms.phaseT > 15 || AG.demo)) { if (AG.demo) g.over = true; else toDebrief(); }
      else if (ms.phase === 'lost' && ms.phaseT > 3.4) { if (AG.demo) g.over = true; else toDebrief(); }
    }
    function update(dt, ctl) {
      dt = Math.min(dt, 0.05);
      g.t += dt; g.modeT += dt; g.objT += dt; if (g.hintT > 0) g.hintT -= dt;
      if (g.over) return;
      if (!AG.demo) tickRadio(dt);
      if (g.mode === 'fly') tickFly(dt, ctl);
      else {
        tickFront(dt, ctl);
        if (g.mode === 'fly' || g.over) return;
        if (g.mode === 'debrief' && ms) { tickEntities(dt); tickShots(dt); tickMissiles(dt); camTick(dt); ms.blast[3] *= Math.exp(-dt * 5); ms.flash *= Math.exp(-dt * 5); }
        else if (city) sceneCam(dt);
      }
      tickFx(dt);
    }

    /* ---------- drawing: the world ---------- */
    const EYE = [0, 0, 0], TGT = [0, 0, 0], AMB = [0, 0, 0], ZERO4 = [0, 0, 0, 0];
    const U = { uNight: 1, uWet: 0, uSpotK: 0, uGlow: THEMES.night.glow, uLamp: THEMES.night.lamp, uSpotP: [0, 0, 0], uSpotD: [0, -1, 0], uBlastC: [1.0, 0.62, 0.30], uBlast: ZERO4, uP: 96, uRW: 24, uL: 32, uDens: 3, uLane: [3, 7],
      uDeep: THEMES.night.deep, uZen: THEMES.night.zen, uHor: THEMES.night.hor, uOrbDir: THEMES.night.orb, uOrbCol: THEMES.night.orbCol, uCloudCol: THEMES.night.cloudCol, uStars: 0, uCloud: 0, uFlash: 0, uOrbSize: 1, uSmoke: THEMES.night.smoke };
    const MAT_O = { u: U }, SOFT_O = { u: U, soft: true };
    const BU = { uCol: [1, 1, 1], uA: [0, 0, 0], uLen: 100 }, BEAM_O = { u: BU, alpha: 1, soft: true };
    const EMIS = { emis: 1 }, GLOW = { emis: 1, add: true }, TINT = { tint: '#ffffff' }, LIT = { emis: 1, tint: '#ffffff' }, ROT = { alpha: 0.24 }, BLINK = { emis: 1, add: true, alpha: 1 };
    const BEGIN = { eye: EYE, target: TGT, fov: 60, near: 1.5, far: 2800, sun: null, sunCol: null, amb: AMB, sky: null, fog: null, fogNear: 100, fogFar: 900, time: 0, res: 1 };
    let res = 1, lastDraw = 0, slow = 0, quick = 0, raises = 2;
    let RX = 1, RY = 0, RZ = 0, UX = 0, UY = 1, UZ = 0, FX = 1, FZ = 0;
    const CARCOL = [[0.30, 0.32, 0.36], [0.09, 0.10, 0.12], [0.40, 0.38, 0.34], [0.30, 0.11, 0.10], [0.11, 0.19, 0.29], [0.44, 0.44, 0.46], [0.34, 0.28, 0.14]];
    const WCOL = [[0.25, 0.80, 0.95], [1.0, 0.72, 0.36], [1.0, 0.25, 0.18]];

    function quadUV(D, x, y, z, r, b) {
      const ax = RX * r, ay = RY * r, az = RZ * r, bx = UX * r, by = UY * r, bz = UZ * r;
      D.v(x - ax - bx, y - ay - by, z - az - bz, 0, 0, b); D.v(x + ax - bx, y + ay - by, z + az - bz, 1, 0, b); D.v(x + ax + bx, y + ay + by, z + az + bz, 1, 1, b);
      D.v(x - ax - bx, y - ay - by, z - az - bz, 0, 0, b); D.v(x + ax + bx, y + ay + by, z + az + bz, 1, 1, b); D.v(x - ax + bx, y - ay + by, z - az + bz, 0, 1, b);
    }
    /* a round additive light: id 0 warm white, 1 red, 2 flame, 3 cyan, 4 green, 5 white */
    const spot = (x, y, z, r, id, k) => quadUV(DS, x, y, z, r, (id + clamp(k, 0, 1) * 0.9) / 8);
    function ribbon(ax, ay, az, bx, by, bz, w, cr, cg, cb) {
      const dx = bx - ax, dy = by - ay, dz = bz - az, ex = EYE[0] - ax, ey = EYE[1] - ay, ez = EYE[2] - az;
      let sx = dy * ez - dz * ey, sy = dz * ex - dx * ez, sz = dx * ey - dy * ex; const l = w / (Math.hypot(sx, sy, sz) || 1); sx *= l; sy *= l; sz *= l;
      DG.quad(ax - sx, ay - sy, az - sz, ax + sx, ay + sy, az + sz, bx + sx, by + sy, bz + sz, bx - sx, by - sy, bz - sz, cr, cg, cb);
    }
    function beam(x, y, z, dx, dy, dz, len, rad, col, alpha) {
      BU.uA[0] = x; BU.uA[1] = y; BU.uA[2] = z; BU.uLen = len; BU.uCol = col; BEAM_O.alpha = alpha;
      G3.drawWith(BEAM, M.cone, G3.at(x, y, z, Math.atan2(dz, dx), Math.asin(clamp(dy, -1, 1)), 0, len, rad, rad), BEAM_O);
    }
    function trafficLine(axis, kl, a0, a1, y, up, cx, cz, R) {
      const lanes = city.lane2 > 0 ? 4 : 2, c0 = kl * city.P, t = g.t;
      for (let s = 0; s < lanes; s++) {
        const lo = s < 2 ? city.lane : city.lane2, dir = (s === 0 || s === 2) ? 1 : -1, side = axis ? -dir : dir;
        const lane = kl * 4 + s + axis * 100 + up * 50, base = t * (11 + mod(lane * 7, 5) + up * 7) + mod(lane * 13, SLOT);
        const w0 = (dir > 0 ? a0 : -a1) - base, w1 = (dir > 0 ? a1 : -a0) - base;
        for (let n = Math.floor(w0 / SLOT); n <= Math.floor(w1 / SLOT); n++) {
          const h = mod(n * 17 + lane * 31, 64); if (mod(h * h * 7 + h * 13, 11) > city.dens) continue;
          const al = dir * ((n + 0.5) * SLOT + base); if (al < a0 || al > a1) continue;
          const x = axis ? c0 + side * lo : al, z = axis ? al : c0 + side * lo, dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
          if (d2 > R * R || (x - EYE[0]) * FX + (z - EYE[2]) * FZ < -20) continue;
          if (!up) { const sf = city.surf(x, z); if (sf !== 3 && sf !== (axis ? 2 : 1)) continue; }
          const hv = mod(n * 7 + lane * 3, 13), big = hv === 0, col = CARCOL[hv % 7], len = big ? 7.6 : 4.4, hh = big ? 2.7 : 1.25, c = axis ? 0 : dir, sn = axis ? dir : 0;
          DB.box(x, y + 0.3, z, len / 2, hh * 0.58, 0.95, c, sn, col[0], col[1], col[2]);
          if (d2 < 170 * 170 && !big) DB.box(x - c * len * 0.07, y + 0.3 + hh * 0.58, z - sn * len * 0.07, len * 0.27, hh * 0.42, 0.84, c, sn, 0.03, 0.04, 0.05);
          if ((EYE[0] - x) * c + (EYE[2] - z) * sn > 0) spot(x + c * len * 0.5, y + 0.8, z + sn * len * 0.5, 1.7, 0, 0.9); else spot(x - c * len * 0.5, y + 0.85, z - sn * len * 0.5, 1.15, 1, 0.9);
        }
      }
    }
    function rotorAt(m, lx, ly, lz, r, e) {
      const x = m[0] * lx + m[4] * ly + m[8] * lz + m[12], y = m[1] * lx + m[5] * ly + m[9] * lz + m[13], z = m[2] * lx + m[6] * ly + m[10] * lz + m[14];
      G3.draw(M.rotor, G3.at(x, y, z, e.a + p.spin, 0, e.roll || 0, r), ROT);
    }
    const MX = new Float32Array(16);
    function craftAt(mesh, light, x, y, z, a, pitch, roll, s, tint, rot, lightTint) {
      const m = G3.at(x, y, z, a, pitch, roll, s);
      TINT.tint = tint; G3.draw(mesh, m, TINT);
      if (light) { LIT.tint = lightTint || tint; G3.draw(light, m, LIT); }
      if (rot) { MX.set(m); return MX; }
      return null;
    }
    const ROTORS = { craft: [[-0.2, 1.0, 3.45, 1.3], [-0.2, 1.0, -3.45, 1.3]], gunship: [[-2.6, 0.95, 2.1, 1.22], [-2.6, 0.95, -2.1, 1.22]], cormorant: [[-2.6, 0.95, 2.1, 1.22], [-2.6, 0.95, -2.1, 1.22], [0.2, 0.65, 5.2, 1.42], [0.2, 0.65, -5.2, 1.42]],
      drone: [[1.7, 0.42, 1.7, 0.93], [-1.7, 0.42, 1.7, 0.93], [1.7, 0.42, -1.7, 0.93], [-1.7, 0.42, -1.7, 0.93]], lifter: [[4.6, 1.05, 4.2, 2.15], [-4.6, 1.05, 4.2, 2.15], [4.6, 1.05, -4.2, 2.15], [-4.6, 1.05, -4.2, 2.15]], pod: [[0, 1.85, 0, 4.5]] };
    const SPIN = { a: 0, roll: 0 };
    function draw3d() {
      const th = theme, fl = ms ? ms.flash : 0, sh = cam.shake * 0.45;
      EYE[0] = cam.ex + (sh ? rand(-sh, sh) : 0); EYE[1] = cam.ey + (sh ? rand(-sh, sh) : 0); EYE[2] = cam.ez + (sh ? rand(-sh, sh) : 0);
      TGT[0] = cam.tx; TGT[1] = cam.ty; TGT[2] = cam.tz;
      const now = performance.now(), ft = now - lastDraw; lastDraw = now;
      if (ft < 250 && !navigator.webdriver) {
        if (ft > 21) { slow++; quick = 0; } else { quick++; if (slow > 0 && quick % 4 === 0) slow--; }
        if (slow > 45 && res > 0.5) { res -= 0.125; slow = 0; } else if (quick > 900 && res < 1 && raises > 0) { res += 0.125; quick = 0; raises--; }
      }
      AMB[0] = th.amb[0] + fl * 0.2; AMB[1] = th.amb[1] + fl * 0.22; AMB[2] = th.amb[2] + fl * 0.28;
      BEGIN.fov = cam.fov; BEGIN.sun = th.sun; BEGIN.sunCol = th.sunCol; BEGIN.sky = th.sky; BEGIN.fog = th.fog; BEGIN.fogNear = th.fogNear; BEGIN.fogFar = th.fogFar; BEGIN.time = g.t; BEGIN.res = res;
      if (!G3.begin(BEGIN)) return false;
      let fx_ = TGT[0] - EYE[0], fy = TGT[1] - EYE[1], fz = TGT[2] - EYE[2], l = Math.hypot(fx_, fy, fz) || 1; fx_ /= l; fy /= l; fz /= l;
      l = Math.hypot(fx_, fz) || 1; RX = -fz / l; RY = 0; RZ = fx_ / l; UX = -RZ * fy; UY = RZ * fx_ - RX * fz; UZ = RX * fy; FX = fx_ / l; FZ = fz / l;
      U.uNight = th.night; U.uWet = th.wet; U.uGlow = th.glow; U.uLamp = th.lamp; U.uDeep = th.deep; U.uZen = th.zen; U.uHor = th.hor; U.uOrbDir = th.orb; U.uOrbCol = th.orbCol; U.uCloudCol = th.cloudCol;
      U.uStars = th.stars; U.uCloud = th.cloud; U.uFlash = fl; U.uOrbSize = th.orbSize; U.uSmoke = th.smoke;
      U.uP = city.P; U.uRW = city.RW; U.uL = city.L; U.uDens = city.dens; U.uLane[0] = city.lane; U.uLane[1] = city.lane2;
      const flying = !!ms, ca = Math.cos(p.a), sa = Math.sin(p.a);
      if (flying && p.alive) {
        const cp = Math.cos(p.pitch - 0.5), sp = Math.sin(p.pitch - 0.5);
        U.uSpotK = th.night * 1.15; U.uSpotP[0] = p.x + ca * 3; U.uSpotP[1] = p.y - 1; U.uSpotP[2] = p.z + sa * 3; U.uSpotD[0] = ca * cp; U.uSpotD[1] = sp; U.uSpotD[2] = sa * cp;
      } else U.uSpotK = 0;
      U.uBlast = flying ? ms.blast : ZERO4;
      G3.drawWith(SKY, M.dome, G3.at(EYE[0], EYE[1], EYE[2], 0, 0, 0, 2300), SOFT_O);
      G3.drawWith(WATER, M.plane, G3.at(city.size / 2, -1.2, city.size / 2, 0, 0, 0, city.size / 2 + 1700), MAT_O);
      G3.drawWith(STREET, city.mesh.ground, null, MAT_O);
      G3.drawWith(FACADE, city.mesh.bld, null, MAT_O);
      G3.draw(city.mesh.props, null);
      G3.draw(city.mesh.glow, null, EMIS);
      BLINK.alpha = Math.sin(g.t * 2.6) > 0.2 ? 1 : 0.18; G3.draw(city.mesh.blink, null, BLINK);

      DB.reset(); DG.reset(); DP.reset(); DS.reset();
      /* traffic: the same cars whose lights the street surface paints, given bodies near the camera */
      const cx = flying ? p.x + ca * 70 : cam.tx, cz = flying ? p.z + sa * 70 : cam.tz, R = 300, P = city.P, N = city.N;
      for (let k = Math.max(0, Math.floor((cz - R) / P)); k <= Math.min(N, Math.ceil((cz + R) / P)); k++) trafficLine(0, k, Math.max(0, cx - R), Math.min(city.size, cx + R), 0, 0, cx, cz, R);
      for (let k = Math.max(0, Math.floor((cx - R) / P)); k <= Math.min(N, Math.ceil((cx + R) / P)); k++) trafficLine(1, k, Math.max(0, cz - R), Math.min(city.size, cz + R), 0, 0, cx, cz, R);
      for (const e of city.elev) {
        if (e.kind === 'road') { const c = e.ax ? cz : cx; trafficLine(e.ax, e.k, Math.max(e.a * P, c - R), Math.min(e.b * P, c + R), e.y + 0.05, 1, cx, cz, R); }
        else { const len = (e.b - e.a) * P - 80, u = mod(g.t * 15, len * 2), al = e.a * P + 40 + (u < len ? u : 2 * len - u), tx = e.ax ? e.k * P : al, tz = e.ax ? al : e.k * P, m = G3.at(tx, e.y + 0.1, tz, e.ax ? Math.PI / 2 : 0, 0, 0, 1); TINT.tint = '#8fa0a8'; G3.draw(M.tram, m, TINT); G3.draw(M.tramL, m, EMIS); }
      }
      G3.draw(DB.done(), null);

      const far2 = (th.fogFar + 160) * (th.fogFar + 160), night = th.night;
      if (flying) {
        for (let i = 0; i < E.length; i++) {
          const e = E[i], K = e.K; if (!e.alive || !K.mesh) continue;
          const dx = e.x - EYE[0], dz = e.z - EYE[2], d2 = dx * dx + dz * dz; if (d2 > far2) continue;
          const kind = e.kind, hostile = e.team === 1;
          let lt = hostile ? '#ff5a3a' : e.tint;
          if (kind === 'emitter') lt = Math.sin(g.t * 9 + i) > 0 ? '#9fe8ff' : '#3aa0c8'; else if (kind === 'core') lt = Math.sin(g.t * 12) > 0 ? '#ffb060' : '#ff5a30'; else if (kind === 'charge') lt = e.stalled ? '#7be0a2' : (Math.sin(g.t * 10) > 0 ? '#ff4a3a' : '#5a1410'); else if (kind === 'relay') lt = Math.sin(g.t * 6 + i) > -0.3 ? '#ff5a4d' : '#6a1a14'; else if (kind === 'palisade') lt = '#ffb060'; else if (kind === 'pod') lt = '#b8402f';
          const m = craftAt(M[K.mesh], M[K.mesh + 'L'], e.x, e.y, e.z, e.a, e.pitch, e.roll, e.scale, K.air && hostile && kind !== 'pod' ? '#b8402f' : kind === 'turret' ? '#b8402f' : kind === 'wing' ? e.tint : (kind === 'pod' || kind === 'emitter' || kind === 'core' || kind === 'relay' || kind === 'charge') ? lt : e.tint, true, lt);
          const rs = ROTORS[K.mesh];
          if (rs && d2 < 420 * 420 && !(e.landed || (kind === 'lifter' && e.spool > 6))) { SPIN.a = e.a; SPIN.roll = e.roll; for (let k = 0; k < rs.length; k++) rotorAt(m, rs[k][0], rs[k][1], rs[k][2], rs[k][3], SPIN); }
          if (e.hitT > 0) spot(e.x, e.y + e.cy, e.z, e.r * 1.3, 2, e.hitT * 7);
          if (e.flashT > 0) spot(e.x + Math.cos(e.a) * e.r * 0.7, e.y + e.cy, e.z + Math.sin(e.a) * e.r * 0.7, 2.2, 2, 1);
          if (e.stunT > 0) spot(e.x, e.y, e.z, e.r * 1.6, 3, 0.5 + 0.4 * Math.sin(g.t * 30));
          if (kind === 'core' || kind === 'emitter') spot(e.x, e.y + (kind === 'core' ? 0 : 7.4 * e.scale), e.z, kind === 'core' ? 9 : 3.4, kind === 'core' ? 2 : 3, 0.5 + 0.3 * Math.sin(g.t * 9 + i));
          if (kind === 'pod') spot(e.x, e.y - 2.4, e.z, 5.5, 2, 0.55);
          else if (kind === 'dray') { const c_ = Math.cos(e.a), s_ = Math.sin(e.a); for (let k = -1; k <= 1; k++) spot(e.x + c_ * k * 13, e.y + 6.5, e.z + s_ * k * 13, 4.2, 0, 0.3); if (Math.sin(g.t * 5) > 0.5) spot(e.x - c_ * 25, e.y + 10.4, e.z - s_ * 25, 2.2, 1, 0.9); }
          else if (kind === 'cormorant') { const c_ = Math.cos(e.a), s_ = Math.sin(e.a); spot(e.x + c_ * 5, e.y + 1.6, e.z + s_ * 5, 2.6, 1, 0.55 + 0.35 * Math.sin(g.t * 8)); spot(e.x - c_ * 7, e.y + 1, e.z - s_ * 7, 3.2, 2, 0.5); }
          else if (kind === 'gunship') spot(e.x - Math.cos(e.a) * 3.6, e.y + 0.8, e.z - Math.sin(e.a) * 3.6, 1.7, 2, 0.45);
        }
        for (const w of wrecks) craftAt(M[w.kind], null, w.x, w.y, w.z, w.a, w.pitch, w.roll, w.scale, '#3a2326', false);
        for (const q of msls) { G3.draw(M.missile, G3.at(q.x, q.y, q.z, Math.atan2(q.dz, q.dx), Math.asin(clamp(q.dy, -1, 1)), 0, 1.7)); spot(q.x - q.dx * 2, q.y - q.dy * 2, q.z - q.dz * 2, 2.2, 2, 1); }
        if (p.alive || ms.phaseT < 2.5) {
          const m = craftAt(M.craft, M.craftL, p.x, p.y, p.z, p.a, p.alive ? p.pitch * 0.35 + p.tilt : -0.5, p.alive ? p.roll : ms.phaseT * 3, 1.15, '#d8a04a', true);
          SPIN.a = p.a; SPIN.roll = p.roll; rotorAt(m, -0.2, 1.0, 3.45, 1.3, SPIN); rotorAt(m, -0.2, 1.0, -3.45, 1.3, SPIN);
          if (p.alive) { const bl = Math.sin(g.t * 7) > 0.7 ? 1 : 0.25; spot(m[12] + m[8] * 4.2, m[13] + m[9] * 4.2 + 0.5, m[14] + m[10] * 4.2, 0.8, 4, 0.8); spot(m[12] - m[8] * 4.2, m[13] - m[9] * 4.2 + 0.5, m[14] - m[10] * 4.2, 0.8, 1, 0.8); spot(m[12] - m[0] * 5.6, m[13] - m[1] * 5.6 + 2.4, m[14] - m[2] * 5.6, 0.4, 5, bl * 0.6); }
          if (p.muzzle > 0) spot(p.x + ca * 6.2, p.y - 0.6 + Math.sin(p.pitch) * 5, p.z + sa * 6.2, 1.9, 2, p.muzzle);
          if (p.boostT > 0) { spot(p.x - ca * 6.5 - sa * 1.1, p.y + 0.5, p.z - sa * 6.5 + ca * 1.1, 1.5, 3, 0.6); spot(p.x - ca * 6.5 + sa * 1.1, p.y + 0.5, p.z - sa * 6.5 - ca * 1.1, 1.5, 3, 0.6); }
          if (p.flareT > 0.9) spot(p.x - ca * 8, p.y - 3, p.z - sa * 8, 9, 5, (p.flareT - 0.9));
        }
        /* pads you can use show a soft column of their colour */
        for (const q of city.pads) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < 520) spot(q.x, q.y + 2.5, q.z, 5 + d * 0.012, q.kind === 'arm' ? 3 : 4, 0.35 + 0.15 * Math.sin(g.t * 3)); }
      }
      /* searchlights */
      if (night > 0.5) {
        for (const b of city.beams) {
          const dx = b.x - EYE[0], dz = b.z - EYE[2]; if (dx * dx + dz * dz > 810000) continue;
          if (b.fix) { const ex = b.fix[0] - b.x, ez = b.fix[1] - b.z, l2 = Math.hypot(ex, b.y, ez); beam(b.x, b.y, b.z, ex / l2, -b.y / l2, ez / l2, l2 * 1.05, 30, th.lamp, 0.5 * night); }
          else { const ph = g.t * 0.22 + b.ph, tl = 0.42 + 0.2 * Math.sin(g.t * 0.31 + b.ph * 2), st = Math.sin(tl); beam(b.x, b.y, b.z, Math.cos(ph) * st, Math.cos(tl), Math.sin(ph) * st, 330, 17, WCOL[0], 0.3 * night); }
        }
      }
      if (flying) {
        for (let i = 0; i < E.length; i++) { const e = E[i]; if (e.alive && e.kind === 'sentry') { const L = e.y / 0.78 + 6; beam(e.x, e.y - 0.5, e.z, Math.cos(e.ba) * 0.62, -0.78, Math.sin(e.ba) * 0.62, L, L * 0.31, e.spot > 0.3 ? WCOL[2] : WCOL[1], 0.5 + e.spot * 0.4); } }
        if (p.alive && night > 0.3) beam(U.uSpotP[0], U.uSpotP[1], U.uSpotP[2], U.uSpotD[0], U.uSpotD[1], U.uSpotD[2], 95, 26, WCOL[0], 0.1 * night);
        /* tether and lens */
        const T = p.tether;
        if (T) {
          let ax = p.x + ca * 3, ay = p.y - 1, az = p.z + sa * 3; const n = 7;
          for (let k = 1; k <= n; k++) { const f = k / n, j = k < n ? 1.6 : 0, bx = lerp(p.x + ca * 3, T.x, f) + rand(-j, j), by = lerp(p.y - 1, T.y + T.cy + 1, f) + rand(-j, j), bz = lerp(p.z + sa * 3, T.z, f) + rand(-j, j); ribbon(ax, ay, az, bx, by, bz, 0.35, 0.3, 0.85, 1.0); ax = bx; ay = by; az = bz; }
          spot(T.x, T.y + T.cy + 1, T.z, T.r * (1 + T.stall), 3, 0.8);
        }
        const sc = p.scanE;
        if (sc) { const w = sc.r * 0.9, sw = Math.sin(g.t * 5) * w; ribbon(p.x + ca * 3, p.y - 1, p.z + sa * 3, sc.x - sa * sw, sc.y + sc.cy + 1, sc.z + ca * sw, 0.25, 0.3, 1.0, 0.7); ribbon(p.x + ca * 3, p.y - 1, p.z + sa * 3, sc.x + sa * w, sc.y + sc.cy + 1, sc.z - ca * w, 0.1, 0.15, 0.5, 0.35); ribbon(p.x + ca * 3, p.y - 1, p.z + sa * 3, sc.x - sa * w, sc.y + sc.cy + 1, sc.z + ca * w, 0.1, 0.15, 0.5, 0.35); }
        for (let i = 0; i < shots.length; i++) {
          const s = shots[i]; if (s.t >= s.life) continue;
          const d = Math.hypot(s.x - EYE[0], s.y - EYE[1], s.z - EYE[2]), k = s.team ? 0.05 : 0.03, w = Math.min((s.team ? 0.12 : 0.11) + d * 0.0017, 0.02 + d * 0.0042);
          if (s.kind) { ribbon(s.x, s.y, s.z, s.x - s.vx * 0.03, s.y - s.vy * 0.03, s.z - s.vz * 0.03, w * 1.4, 1, 0.7, 0.35); spot(s.x, s.y, s.z, 1.6, 2, 1); }
          else if (s.team) { ribbon(s.x, s.y, s.z, s.x - s.vx * k, s.y - s.vy * k, s.z - s.vz * k, w, 1.0, 0.34, 0.16); if (d < 260) spot(s.x, s.y, s.z, Math.min(1.1, 0.25 + d * 0.012), 1, 0.7); }
          else ribbon(s.x, s.y, s.z, s.x - s.vx * k, s.y - s.vy * k, s.z - s.vz * k, w, 1.0, 0.86, 0.52);
        }
      }
      for (let i = 0; i < sparks.length; i++) { const q = sparks[i]; if (q.t >= q.life) continue; const k = 1 - q.t / q.life, d = Math.hypot(q.x - EYE[0], q.z - EYE[2]); ribbon(q.x, q.y, q.z, q.x - q.vx * 0.045, q.y - q.vy * 0.045, q.z - q.vz * 0.045, 0.09 + d * 0.0016, q.r * k, q.g * k, q.b * k); }
      /* smoke and fire, far ones first */
      for (let i = 0; i < puffs.length; i++) { const q = puffs[i]; if (q.t >= q.life) { q.d = -1; continue; } const dx = q.x - EYE[0], dy = q.y - EYE[1], dz = q.z - EYE[2]; q.d = dx * dx + dy * dy + dz * dz; }
      puffs.sort(byDepth);
      for (let i = 0; i < puffs.length; i++) {
        const q = puffs[i]; if (q.d < 0) break;
        const k = q.t / q.life, heat = q.heat * Math.max(0, 1 - k * 1.25), al = q.a * (1 - k) * Math.min(1, k * 9 + 0.15);
        quadUV(DP, q.x, q.y, q.z, q.r + q.grow * q.t, (Math.floor(heat * 15) + clamp(al, 0, 1) * 0.96) / 16);
      }
      G3.drawWith(PUFF, DP.done(), null, SOFT_O);
      G3.draw(DG.done(), null, GLOW);
      G3.drawWith(SPOTM, DS.done(), null, SOFT_O);
      return true;
    }
    function byDepth(a, b) { return b.d - a.d; }

    /* ---------- drawing: instruments and screens ---------- */
    const T2 = (c, s, x, y, size, col, align, w) => gfx.text(c, s, x, y, size, col, align || 'left', 'ui', w || 600);
    const TD = (c, s, x, y, size, col, align) => gfx.text(c, s, x, y, size, col, align || 'left', 'display');
    const mmss = t => { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + (t % 60); };
    function panel(c, x, y, w, h, accent) {
      c.fillStyle = C.ink; c.fillRect(x, y, w, h);
      c.strokeStyle = C.line; c.lineWidth = 1.5; c.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
      c.fillStyle = accent || C.amber; c.fillRect(x, y, 5, h);
    }
    function bar(c, x, y, w, h, f, col, back) {
      c.fillStyle = back || 'rgba(255,255,255,0.10)'; c.fillRect(x, y, w, h);
      c.fillStyle = col; c.fillRect(x, y, w * clamp(f, 0, 1), h);
      c.fillStyle = 'rgba(0,0,0,0.45)'; for (let k = 1; k < 10; k++) c.fillRect(x + w * k / 10 - 1, y, 2, h);
    }
    function bracket(c, x, y, r, col, lw, gap) {
      const g2 = r * (gap || 0.45);
      c.strokeStyle = col; c.lineWidth = lw || 3; c.beginPath();
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) { c.moveTo(x + sx * r, y + sy * (r - g2)); c.lineTo(x + sx * r, y + sy * r); c.lineTo(x + sx * (r - g2), y + sy * r); }
      c.stroke();
    }
    function diamond(c, x, y, r, col, fill) { c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath(); if (fill) { c.fillStyle = col; c.fill(); } else { c.strokeStyle = col; c.lineWidth = 3; c.stroke(); } }
    function chevrons(c, x, y, n, s) {
      for (let k = 0; k < 4; k++) {
        const cx = x + k * s * 1.25; c.beginPath(); c.moveTo(cx, y + s * 0.5); c.lineTo(cx + s * 0.5, y - s * 0.1); c.lineTo(cx + s, y + s * 0.5); c.lineTo(cx + s, y + s * 0.05); c.lineTo(cx + s * 0.5, y - s * 0.55); c.lineTo(cx, y + s * 0.05); c.closePath();
        if (k < n) { c.fillStyle = C.gold; c.fill(); } else { c.strokeStyle = 'rgba(143,163,181,0.5)'; c.lineWidth = 2; c.stroke(); }
      }
    }
    const KEYS = { A: 'Space', B: 'X', X: 'C', Y: 'V', LB: 'Q', RB: 'E', LT: 'R', RT: 'T', L3: 'G' };
    function cap(c, x, y, tok, label, right) {
      const s = AG.input && AG.input.device === 'keys' ? KEYS[tok] || tok : tok, w = Math.max(40, s.length * 15 + 20), lw = label.length * 12.4 + 14;
      if (right) x -= w + lw;
      c.fillStyle = 'rgba(238,244,248,0.12)'; c.fillRect(x, y - 18, w, 36); c.strokeStyle = 'rgba(238,244,248,0.6)'; c.lineWidth = 2; c.strokeRect(x + 1, y - 17, w - 2, 34);
      T2(c, s, x + w / 2, y + 1, 22, C.white, 'center', 700); T2(c, label, x + w + 12, y + 1, 23, C.dim, 'left', 500);
      return w + lw + 26;
    }
    function wrap(c, text, maxW, size) {
      gfx.text(c, '', 0, 0, size, '#fff', 'left', 'ui', 500);
      const words = text.split(' '), rows = []; let cur = '';
      for (const w of words) { const t = cur ? cur + ' ' + w : w; if (c.measureText(t).width > maxW && cur) { rows.push(cur); cur = w; } else cur = t; }
      if (cur) rows.push(cur);
      return rows;
    }
    /* who is talking: a small drawn badge per voice */
    function portrait(c, x, y, s, who, col, talk) {
      c.save(); c.beginPath(); c.rect(x, y, s, s); c.clip();
      const gr = c.createLinearGradient(x, y, x, y + s); gr.addColorStop(0, 'rgba(20,28,40,1)'); gr.addColorStop(1, 'rgba(8,12,20,1)'); c.fillStyle = gr; c.fillRect(x, y, s, s);
      c.globalAlpha = 0.16; c.fillStyle = col; for (let k = 0; k < s; k += 6) c.fillRect(x, y + k + (g.t * 20 % 6), s, 1.5); c.globalAlpha = 1;
      const cx = x + s / 2;
      if (who === 'narrator' || who === 'announcer') {
        c.strokeStyle = col; c.lineWidth = 4; c.beginPath(); c.moveTo(cx, y + s * 0.16); c.lineTo(x + s * 0.80, y + s * 0.30); c.lineTo(x + s * 0.80, y + s * 0.56); c.quadraticCurveTo(x + s * 0.78, y + s * 0.76, cx, y + s * 0.88); c.quadraticCurveTo(x + s * 0.22, y + s * 0.76, x + s * 0.20, y + s * 0.56); c.lineTo(x + s * 0.20, y + s * 0.30); c.closePath(); c.stroke();
        c.beginPath(); c.moveTo(x + s * 0.34, y + s * 0.42); c.lineTo(cx, y + s * 0.62); c.lineTo(x + s * 0.66, y + s * 0.42); c.stroke(); c.beginPath(); c.moveTo(x + s * 0.34, y + s * 0.56); c.lineTo(cx, y + s * 0.76); c.lineTo(x + s * 0.66, y + s * 0.56); c.stroke();
      } else {
        c.fillStyle = 'rgba(30,40,54,1)'; c.beginPath(); c.ellipse(cx, y + s * 1.02, s * 0.44, s * 0.36, 0, 0, TAU); c.fill();
        c.fillStyle = who === 'rival' ? 'rgba(44,30,34,1)' : 'rgba(42,54,70,1)'; c.beginPath(); c.ellipse(cx, y + s * 0.44, s * 0.19, s * 0.23, 0, 0, TAU); c.fill();
        c.strokeStyle = col; c.lineWidth = 4; c.lineCap = 'round';
        if (who === 'dispatch') { c.beginPath(); c.arc(cx, y + s * 0.42, s * 0.24, Math.PI * 1.08, Math.PI * 1.92); c.stroke(); c.fillStyle = col; c.fillRect(cx - s * 0.27, y + s * 0.38, s * 0.07, s * 0.14); c.beginPath(); c.moveTo(cx - s * 0.24, y + s * 0.5); c.quadraticCurveTo(cx - s * 0.2, y + s * 0.62, cx - s * 0.05, y + s * 0.6); c.stroke(); }
        else if (who === 'wing') { c.beginPath(); c.arc(cx, y + s * 0.42, s * 0.25, Math.PI * 0.95, Math.PI * 2.05); c.stroke(); c.globalAlpha = 0.75; c.fillStyle = col; c.beginPath(); c.ellipse(cx, y + s * 0.43, s * 0.17, s * 0.07, 0, 0, TAU); c.fill(); c.globalAlpha = 1; }
        else { c.beginPath(); c.moveTo(cx - s * 0.2, y + s * 0.36); c.lineTo(cx - s * 0.03, y + s * 0.43); c.moveTo(cx + s * 0.2, y + s * 0.36); c.lineTo(cx + s * 0.03, y + s * 0.43); c.stroke(); c.beginPath(); c.moveTo(cx - s * 0.3, y + s * 0.74); c.lineTo(cx, y + s * 0.86); c.lineTo(cx + s * 0.3, y + s * 0.74); c.stroke(); }
      }
      if (talk) { c.fillStyle = col; for (let k = 0; k < 5; k++) { const h = 3 + Math.abs(Math.sin(g.t * (9 + k * 2.3) + k)) * 12; c.fillRect(x + s - 34 + k * 6, y + s - 8 - h, 3, h); } }
      c.restore();
      c.strokeStyle = col; c.lineWidth = 2; c.strokeRect(x + 1, y + 1, s - 2, s - 2);
    }
    function radioPanel(c, y) {
      if (!line) return;
      const who = WHO[line.who], lab = line.label || who, col = who.col, w = 1040, x = W / 2 - w / 2, k = clamp(line.t * 6, 0, 1);
      if (!line.rows) line.rows = wrap(c, line.text, w - 190, 30);
      const h = Math.max(128, 66 + line.rows.length * 38);
      c.save(); c.globalAlpha = k; c.translate(0, (1 - k) * 14);
      panel(c, x, y - h, w, h, col);
      portrait(c, x + 20, y - h + 14, 100, line.who, col, line.t < line.dur - 0.4);
      T2(c, lab.name, x + 140, y - h + 28, 24, col, 'left', 700);
      if (lab.sub) T2(c, lab.sub, x + 152 + lab.name.length * 15.5, y - h + 29, 20, C.dim, 'left', 500);
      for (let i = 0; i < line.rows.length; i++) T2(c, line.rows[i], x + 140, y - h + 66 + i * 38, 30, C.white, 'left', 500);
      c.restore();
    }
    function marker(c, x, y, z, col, label, big) {
      G3.project(x, y, z, PT);
      const mx = 110, on = PT.vis && PT.x > mx && PT.x < W - mx && PT.y > 90 && PT.y < H - 150, d = Math.hypot(x - p.x, z - p.z);
      if (on) {
        const r = big ? 13 : 9; diamond(c, PT.x, PT.y - 4, r, col, false);
        T2(c, (label ? label + '  ' : '') + Math.round(d) + ' m', PT.x, PT.y - r - 22, big ? 22 : 19, col, 'center', 600);
      } else {
        let dx, dy;
        if (PT.vis) { dx = PT.x - W / 2; dy = PT.y - H / 2; } else { const rel = angd(Math.atan2(z - p.z, x - p.x), cam.a); dx = Math.sin(rel); dy = Math.max(0.25, -Math.cos(rel) + 0.6); }
        const l = Math.hypot(dx, dy) || 1, k = Math.min((W / 2 - 150) / Math.abs(dx / l || 1e-6), (H / 2 - 170) / Math.abs(dy / l || 1e-6)), ax = W / 2 + dx / l * k, ay = H / 2 + dy / l * k, a = Math.atan2(dy, dx);
        c.save(); c.translate(ax, ay); c.rotate(a); c.fillStyle = col; c.beginPath(); c.moveTo(big ? 24 : 17, 0); c.lineTo(-8, big ? -14 : -10); c.lineTo(-2, 0); c.lineTo(-8, big ? 14 : 10); c.closePath(); c.fill(); c.restore();
        if (big) T2(c, Math.round(d) + ' m', ax - Math.cos(a) * 40, ay - Math.sin(a) * 34, 20, col, 'center', 600);
      }
    }
    function radar(c) {
      const cx = 200, cy = 872, R = 136, sc = R / 330, sa = Math.sin(cam.a), ca = Math.cos(cam.a);
      c.save(); c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.clip();
      c.fillStyle = 'rgba(4,8,14,0.86)'; c.fillRect(cx - R, cy - R, R * 2, R * 2);
      c.translate(cx, cy); c.rotate(-Math.PI / 2 - cam.a); c.scale(sc * CELL, sc * CELL); c.globalAlpha = 0.9; c.drawImage(city.mini, -p.x / CELL, -p.z / CELL);
      c.restore();
      c.strokeStyle = 'rgba(120,170,200,0.28)'; c.lineWidth = 1.5; c.beginPath(); c.arc(cx, cy, R * 0.5, 0, TAU); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();
      c.strokeStyle = C.line; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.stroke();
      const blip = (x, z, col, s, edge, sq) => {
        let bx = (-(x - p.x) * sa + (z - p.z) * ca) * sc, by = (-(x - p.x) * ca - (z - p.z) * sa) * sc; const d = Math.hypot(bx, by);
        if (d > R - 7) { if (!edge) return; bx *= (R - 7) / d; by *= (R - 7) / d; }
        c.fillStyle = col; if (sq) c.fillRect(cx + bx - s, cy + by - s, s * 2, s * 2); else { c.beginPath(); c.arc(cx + bx, cy + by, s, 0, TAU); c.fill(); }
      };
      for (const q of city.pads) blip(q.x, q.z, q.kind === 'arm' ? C.cyan : C.green, 4, false, true);
      if (ms) {
        for (let i = 0; i < E.length; i++) { const e = E[i]; if (!e.alive || e.kind === 'pod' || e.kind === 'emitter') continue; if (e.obj) blip(e.x, e.z, C.amber, 5.5, true, false); else if (e.team === 1) blip(e.x, e.z, C.red, e.boss ? 7 : 4, false, false); else if (e.team === 0) blip(e.x, e.z, C.green, 4.5, true, false); else if (e.kind === 'sentry') blip(e.x, e.z, '#ffd27a', 3.5, false, true); }
        for (const q of msls) if (q.team === 1) blip(q.x, q.z, '#ffffff', 2.6, false, false);
        const f = ms.st && ms.st.focus(); if (f && f.point) blip(f.x, f.z, C.amber, 6, true, false);
      }
      c.fillStyle = C.white; c.beginPath(); c.moveTo(cx, cy - 10); c.lineTo(cx + 7, cy + 8); c.lineTo(cx, cy + 4); c.lineTo(cx - 7, cy + 8); c.closePath(); c.fill();
      T2(c, 'N', cx - ca * (R + 16), cy - sa * (R + 16) + 1, 20, C.dim, 'center', 700);
    }
    const HINTS = ['RT', 'Rivet', 'LT', 'Weapon', 'Y', 'Next weapon', 'X', 'Scan', 'RB', 'Up', 'LB', 'Down'];
    function drawHUD(c) {
      const def = ms.def, st = ms.st, S_ = p.S, play = ms.phase === 'play';
      /* marks in the world */
      if (play || ms.phase === 'won') {
        for (let i = 0; i < E.length; i++) {
          const e = E[i]; if (!e.alive) continue;
          if (e.readT > 0 && e.info) { G3.project(e.x, e.y + e.cy + e.r + 5, e.z, PT); if (PT.vis) { const w = e.info.length * 12.5 + 30; c.globalAlpha = Math.min(1, e.readT); c.fillStyle = C.ink; c.fillRect(PT.x - w / 2, PT.y - 58, w, 34); T2(c, e.info, PT.x, PT.y - 40, 21, e.dirty ? C.red : C.cyan, 'center', 600); c.globalAlpha = 1; } }
          if (e.obj && e !== p.lock && !AG.demo) marker(c, e.x, e.y + e.cy + e.r + 3, e.z, C.amber, e.name, e === (st && st.focus()));
          else if (e.team === 0 && e.kind !== 'wing' && !AG.demo) { G3.project(e.x, e.y + e.cy + e.r + 3, e.z, PT); if (PT.vis && PT.x > 60 && PT.x < W - 60 && PT.y > 60 && PT.y < H - 60) { T2(c, e.name, PT.x, PT.y - 22, 19, C.green, 'center', 600); bar(c, PT.x - 40, PT.y - 10, 80, 6, e.hp / e.max, C.green); } }
          else if (e.team === 1 && e !== p.lock && e.lockable && !e.inv) { G3.project(e.x, e.y + e.cy, e.z, PT); if (PT.vis && PT.x > 0 && PT.x < W && PT.y > 0 && PT.y < H) { const r = clamp(e.r * PT.s * 0.9, 9, 60); bracket(c, PT.x, PT.y, r, 'rgba(255,90,77,0.55)', 2, 0.35); } }
        }
        if (!AG.demo) { const f = st && st.focus(); if (f && f.point) marker(c, f.x, f.y, f.z, C.amber, 'MARKER', true); }
      }
      /* reticle and lock */
      if (play && p.alive) {
        const cp = Math.cos(p.pitch), L = p.lock;
        G3.project(p.x + Math.cos(p.a) * cp * 160, p.y + Math.sin(p.pitch) * 160, p.z + Math.sin(p.a) * cp * 160, PT2);
        if (PT2.vis) {
          const x = PT2.x, y = PT2.y; c.strokeStyle = p.hitMark > 0 ? C.white : 'rgba(238,244,248,0.85)'; c.lineWidth = 2.5; c.beginPath(); c.arc(x, y, 15, 0, TAU);
          for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; c.moveTo(x + Math.cos(a) * 22, y + Math.sin(a) * 22); c.lineTo(x + Math.cos(a) * 34, y + Math.sin(a) * 34); } c.stroke();
          c.fillStyle = C.white; c.fillRect(x - 1.5, y - 1.5, 3, 3);
          if (p.hitMark > 0) { c.strokeStyle = C.amber; c.lineWidth = 3; c.beginPath(); for (const a of [0.785, 2.356, 3.927, 5.498]) { c.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); c.lineTo(x + Math.cos(a) * 19, y + Math.sin(a) * 19); } c.stroke(); }
          if (!AG.demo) { T2(c, 'ALT ' + Math.round(p.y), x - 190, y, 20, C.dim, 'right', 600); T2(c, 'SPD ' + Math.round(Math.hypot(p.vx, p.vz) * 3.6), x + 190, y, 20, C.dim, 'left', 600); }
        }
        if (L && L.alive) {
          G3.project(L.x, L.y + L.cy, L.z, PT);
          if (PT.vis) {
            const cap_ = L.team !== 1, col = cap_ ? C.cyan : C.red, r = clamp(L.r * PT.s * 1.15, 26, 150), full = cap_ || p.lockK >= 1, rr = r * (full ? 1 : 1.6 - p.lockK * 0.6);
            bracket(c, PT.x, PT.y, rr, col, full ? 4 : 3, 0.4);
            if (full && !cap_) diamond(c, PT.x, PT.y, 7, col, true);
            if (PT2.vis) { c.strokeStyle = 'rgba(238,244,248,0.25)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(PT2.x, PT2.y); c.lineTo(PT.x, PT.y); c.stroke(); }
            if (!AG.demo) {
              const d = Math.round(dist3(L, p));
              T2(c, (L.name || L.kind.toUpperCase()) + '  ' + d + ' m', PT.x, PT.y + rr + 22, 21, col, 'center', 600);
              if (cap_) { bar(c, PT.x - 60, PT.y + rr + 38, 120, 8, L.stall, C.cyan); if (L.stall <= 0 && p.sel === 3) T2(c, 'TETHER', PT.x, PT.y - rr - 18, 20, C.cyan, 'center', 700); }
              else { bar(c, PT.x - 60, PT.y + rr + 38, 120, 8, L.hp / L.max, C.red); T2(c, p.jam ? 'LOCK JAMMED' : full ? 'LOCK' : 'LOCKING', PT.x, PT.y - rr - 18, 20, p.jam ? C.amber : col, 'center', 700); }
            }
          }
        }
        const sc = p.scanE;
        if (sc) { G3.project(sc.x, sc.y + sc.cy, sc.z, PT); if (PT.vis) { const r = clamp(sc.r * PT.s * 1.2, 34, 170); c.strokeStyle = C.green; c.lineWidth = 5; c.beginPath(); c.arc(PT.x, PT.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * sc.scanP); c.stroke(); c.strokeStyle = 'rgba(123,224,162,0.3)'; c.lineWidth = 2; c.beginPath(); c.arc(PT.x, PT.y, r, 0, TAU); c.stroke(); T2(c, 'READING ' + Math.round(sc.scanP * 100) + '%', PT.x, PT.y + r + 24, 21, C.green, 'center', 600); } }
      }
      for (const q of pops) { G3.project(q.x, q.y + q.t * 6, q.z, PT); if (PT.vis) { c.globalAlpha = clamp(1.5 - q.t, 0, 1); T2(c, q.str, PT.x, PT.y, 24, q.color, 'center', 700); c.globalAlpha = 1; } }
      if (AG.demo) return;
      /* hits */
      if (p.hitT > 0 && p.alive) { const rel = angd(p.hitA, cam.a), a = rel - Math.PI / 2; c.strokeStyle = 'rgba(255,90,77,' + clamp(p.hitT * 2.2, 0, 0.9).toFixed(2) + ')'; c.lineWidth = 10; c.beginPath(); c.arc(W / 2, H / 2, 210, a - 0.3, a + 0.3); c.stroke(); }
      radar(c);
      /* objective */
      const fresh = g.objT < 2.5 && Math.sin(g.objT * 14) > 0;
      panel(c, 48, 44, 560, 118 + def.opt.length * 30, fresh ? C.white : C.amber);
      T2(c, (ms.idx + 1 < 10 ? '0' : '') + (ms.idx + 1) + ' \u00b7 ' + def.name.toUpperCase(), 72, 68, 21, C.amber, 'left', 700);
      if (st) { T2(c, st.label, 72, 102, 26, C.white, 'left', 600); const pr = st.prog(); if (pr) T2(c, pr, 72, 136, 22, C.cyan, 'left', 600); } else T2(c, ms.phase === 'won' ? 'All objectives complete' : ms.phase === 'lost' ? 'Mission failed' : 'Stand by for tasking', 72, 102, 26, C.dim, 'left', 600);
      for (let k = 0; k < def.opt.length; k++) { c.strokeStyle = C.dim; c.lineWidth = 2; c.strokeRect(74, 160 + k * 30, 14, 14); T2(c, def.opt[k].t, 100, 168 + k * 30, 20, C.dim, 'left', 500); }
      /* top centre: clock, suspicion, the big target */
      let ty = 60;
      if (st && st.limit && play) { const low = ms.left < 20; panel(c, W / 2 - 170, 40, 340, 66, low ? C.red : C.amber); T2(c, st.clock || 'TIME', W / 2 - 150, 74, 21, C.dim, 'left', 600); TD(c, mmss(ms.left), W / 2 + 150, 75, 34, low && Math.sin(g.t * 10) > 0 ? C.red : C.white, 'right'); ty = 128; }
      if (ms.tail && play) { const hot = ms.sus > 55; panel(c, W / 2 - 230, ty - 20, 460, 62, hot ? C.red : C.amber); T2(c, 'SUSPICION', W / 2 - 208, ty + 11, 21, hot ? C.red : C.dim, 'left', 700); bar(c, W / 2 - 60, ty + 2, 266, 18, ms.sus / 100, hot ? C.red : C.amber); ty += 70; if (ms.lostT > 1.5) T2(c, 'LOSING THE TARGET \u00b7 CLOSE IN', W / 2, ty + 6, 24, Math.sin(g.t * 9) > 0 ? C.red : C.white, 'center', 700); }
      const b = ms.boss;
      if (b && play && (b.alive || b.dying)) {
        let hp = 0, mx = 0; if (b.inv) { for (const e of E) if (e.parent === b) { mx += e.max; hp += e.alive ? e.hp : 0; } } else { hp = b.hp; mx = b.max; }
        if (mx) { T2(c, def.boss || 'TARGET', W / 2, ty, 22, C.red, 'center', 700); bar(c, W / 2 - 300, ty + 16, 600, 14, hp / mx, C.red); ty += 50; }
      }
      /* friends to keep alive */
      let ay = 60; for (const e of ms.prot) { panel(c, W - 420, ay - 16, 372, 58, e.alive && e.hp / e.max > 0.35 ? C.green : C.red); T2(c, e.name, W - 398, ay + 2, 20, C.white, 'left', 600); T2(c, Math.round(clamp(e.hp / e.max, 0, 1) * 100) + '%', W - 66, ay + 2, 20, C.white, 'right', 600); bar(c, W - 398, ay + 20, 332, 9, e.hp / e.max, e.hp / e.max > 0.35 ? C.green : C.red); ay += 68; }
      /* hull and armour */
      const hx = W / 2 - 270, hy = H - 76, hf = p.hull / S_.hullMax;
      panel(c, hx - 24, hy - 24, 588, 72, hf < 0.3 ? C.red : C.amber);
      T2(c, 'ARMOUR', hx, hy - 4, 19, C.dim, 'left', 600); bar(c, hx + 96, hy - 11, 380, 13, p.armour / S_.armourMax, C.cyan); T2(c, '' + Math.round(p.armour), hx + 540, hy - 4, 20, C.white, 'right', 600);
      T2(c, 'HULL', hx, hy + 24, 19, C.dim, 'left', 600); bar(c, hx + 96, hy + 17, 380, 13, hf, hf < 0.3 ? C.red : C.amber); T2(c, '' + Math.round(p.hull), hx + 540, hy + 24, 20, C.white, 'right', 600);
      /* weapons */
      const wx = W - 420, wy = H - 262;
      panel(c, wx, wy, 372, 214, C.amber);
      T2(c, 'RIVET', wx + 24, wy + 28, 22, C.white, 'left', 700); T2(c, p.ammo < 1 ? 'RESERVE FEED' : '' + Math.floor(p.ammo), wx + 348, wy + 28, 22, p.ammo < S_.ammoMax * 0.15 ? C.red : C.white, 'right', 600); bar(c, wx + 24, wy + 44, 324, 7, p.ammo / S_.ammoMax, C.amber);
      const rows = [['LANCET', p.msl + ' / ' + S_.mslMax, p.msl / S_.mslMax], ['HAIL', p.rkt + ' / ' + S_.rktMax, p.rkt / S_.rktMax], ['TETHER', Math.round(p.energy * 100) + '%', p.energy]];
      for (let k = 0; k < 3; k++) {
        const y = wy + 78 + k * 34, on = p.sel === k + 1;
        if (on) { c.fillStyle = 'rgba(242,166,90,0.20)'; c.fillRect(wx + 12, y - 16, 348, 32); c.fillStyle = C.amber; c.fillRect(wx + 12, y - 16, 4, 32); }
        T2(c, rows[k][0], wx + 24, y + 1, 21, on ? C.white : C.dim, 'left', on ? 700 : 500); T2(c, rows[k][1], wx + 348, y + 1, 21, rows[k][2] <= 0.01 ? C.red : on ? C.white : C.dim, 'right', 600);
      }
      T2(c, 'FLARES ' + p.flares, wx + 24, wy + 190, 20, p.flares ? C.dim : C.red, 'left', 600); T2(c, 'BOOST', wx + 196, wy + 190, 20, C.dim, 'left', 600); bar(c, wx + 268, wy + 183, 80, 12, p.boost, p.boost >= 1 ? C.cyan : C.dim);
      /* messages */
      let my = H * 0.66;
      if (p.mslWarn > 0 && Math.sin(g.t * 16) > 0) T2(c, 'MISSILE \u00b7 FLARES', W / 2, H * 0.3, 34, C.red, 'center', 700);
      if (p.serv) { T2(c, p.pad.kind === 'arm' ? 'REARMING' : 'REPAIRING', W / 2, my, 28, p.pad.kind === 'arm' ? C.cyan : C.green, 'center', 700); my += 36; }
      else if (p.pad) { T2(c, p.pad.kind === 'arm' ? 'REARM PAD \u00b7 STOCKS FULL' : 'REPAIR PAD \u00b7 ALL GOOD', W / 2, my, 24, C.dim, 'center', 600); my += 36; }
      else if (p.over && Math.hypot(p.vx, p.vz) < 30) { T2(c, 'DESCEND TO USE THE ' + (p.over.kind === 'arm' ? 'REARM' : 'REPAIR') + ' PAD', W / 2, my, 24, C.white, 'center', 600); my += 36; }
      if (p.edge) { T2(c, 'LEAVING THE PATROL AREA \u00b7 TURN BACK', W / 2, my, 26, Math.sin(g.t * 9) > 0 ? C.red : C.white, 'center', 700); my += 36; }
      if (g.hintT > 0) { c.globalAlpha = clamp(g.hintT * 2, 0, 1); T2(c, g.hint, W / 2, my, 24, C.white, 'center', 600); c.globalAlpha = 1; }
      if (ms.t < 14 && ms.idx === 0 && play) {
        const y = 150; let w = 0, x;
        for (let k = 0; k < HINTS.length; k += 2) w += cap(c, -4000, y, HINTS[k], HINTS[k + 1]);
        x = W / 2 - 300; c.globalAlpha = clamp((14 - ms.t) * 2, 0, 1); c.fillStyle = 'rgba(6,9,15,0.74)'; c.fillRect(x - 22, y - 30, w + 16, 60); c.fillStyle = C.amber; c.fillRect(x - 22, y - 30, 4, 60);
        for (let k = 0; k < HINTS.length; k += 2) x += cap(c, x, y, HINTS[k], HINTS[k + 1]);
        c.globalAlpha = 1;
      }
      radioPanel(c, H - 116);
      /* cards */
      if (ms.phase === 'intro') { const k = clamp(Math.min(ms.phaseT * 2, (2.6 - ms.phaseT) * 2.5), 0, 1); c.globalAlpha = k; c.fillStyle = 'rgba(4,7,12,0.55)'; c.fillRect(0, H / 2 - 110, W, 220); T2(c, ACTS[def.act] + '  \u00b7  ' + city.name.toUpperCase() + '  \u00b7  ' + theme.label.toUpperCase(), W / 2, H / 2 - 54, 26, C.amber, 'center', 700); TD(c, def.name.toUpperCase(), W / 2, H / 2 + 12, 84, C.white, 'center'); T2(c, def.kind, W / 2, H / 2 + 74, 26, C.dim, 'center', 500); c.globalAlpha = 1; }
      else if (ms.phase === 'won') { const k = clamp(ms.phaseT * 2, 0, 1); c.globalAlpha = k; TD(c, 'MISSION COMPLETE', W / 2, H * 0.3, 70, C.white, 'center'); c.fillStyle = C.amber; c.fillRect(W / 2 - 260 * k, H * 0.3 + 50, 520 * k, 4); c.globalAlpha = 1; }
      else if (ms.phase === 'lost') { const k = clamp(ms.phaseT * 2, 0, 1); c.globalAlpha = k; TD(c, 'MISSION FAILED', W / 2, H * 0.3, 70, C.red, 'center'); T2(c, ms.why, W / 2, H * 0.3 + 62, 30, C.white, 'center', 500); c.globalAlpha = 1; }
    }
    function shade(c, a) { c.fillStyle = 'rgba(4,7,12,' + a + ')'; c.fillRect(0, 0, W, H); }
    function footer(c, a, b) { let x = W - 80; if (b) x -= cap(c, x, H - 58, 'B', b, true); if (a) cap(c, x, H - 58, 'A', a, true); }
    function drawMenu(c) {
      const gr = c.createLinearGradient(0, 0, W * 0.62, 0); gr.addColorStop(0, 'rgba(4,7,12,0.90)'); gr.addColorStop(0.6, 'rgba(4,7,12,0.55)'); gr.addColorStop(1, 'rgba(4,7,12,0)'); c.fillStyle = gr; c.fillRect(0, 0, W, H);
      T2(c, 'CALDER REACH CIVIC GUARD  \u00b7  VESPER FLIGHT', 124, 190, 24, C.amber, 'left', 700);
      TD(c, 'VESPER', 118, 284, 120, C.white); TD(c, 'PATROL', 118, 398, 120, C.white);
      c.fillStyle = C.amber; c.fillRect(124, 470, 150, 5);
      const done = save.next >= MISSIONS.length, ni = nextIdx();
      const items = [(done ? 'Continue: ' + MISSIONS[ni].name + ' (replay)' : 'Continue: ' + MISSIONS[ni].name), 'Missions', 'Hangar', 'Difficulty: ' + DIFF[g.diff].name, 'End session'];
      for (let k = 0; k < items.length; k++) {
        const y = 560 + k * 74, on = g.sel === k;
        if (on) { c.fillStyle = 'rgba(242,166,90,0.16)'; c.fillRect(110, y - 32, 720, 64); c.fillStyle = C.amber; c.fillRect(110, y - 32, 6, 64); }
        T2(c, items[k], 146, y + 1, on ? 38 : 34, on ? C.white : C.dim, 'left', on ? 700 : 500);
        if (k === 0) T2(c, (ni + 1 < 10 ? '0' : '') + (ni + 1) + ' / ' + MISSIONS.length + '  \u00b7  ' + ACTS[MISSIONS[ni].act], 850, y + 2, 21, on ? C.amber : C.dim, 'left', 600);
        if (k === 3 && on) T2(c, '\u25c0  \u25b6', 760, y + 1, 22, C.amber, 'right', 600);
      }
      panel(c, W - 520, H - 250, 440, 150, C.amber);
      T2(c, 'SESSION', W - 492, H - 220, 20, C.dim, 'left', 700); for (let k = 0; k < 3; k++) { c.fillStyle = k < g.craft ? C.amber : 'rgba(143,163,181,0.25)'; c.beginPath(); c.moveTo(W - 380 + k * 44, H - 232); c.lineTo(W - 352 + k * 44, H - 220); c.lineTo(W - 380 + k * 44, H - 208); c.lineTo(W - 372 + k * 44, H - 220); c.closePath(); c.fill(); } T2(c, 'craft', W - 244, H - 220, 20, C.dim, 'left', 500);
      T2(c, 'CREDITS', W - 492, H - 180, 20, C.dim, 'left', 700); T2(c, fmt(save.credits), W - 104, H - 180, 24, C.white, 'right', 700);
      T2(c, 'SESSION SCORE', W - 492, H - 140, 20, C.dim, 'left', 700); T2(c, fmt(g.score), W - 104, H - 140, 24, C.white, 'right', 700);
      T2(c, city.name.toUpperCase() + '  \u00b7  ' + theme.label.toUpperCase(), W - 80, 80, 22, C.dim, 'right', 600);
      footer(c, 'Select', '');
      if (g.hintT > 0) T2(c, g.hint, 146, 950, 24, C.amber, 'left', 600);
    }
    function drawSelect(c) {
      shade(c, 0.74);
      T2(c, 'VESPER FLIGHT  \u00b7  MISSION LOG', 100, 92, 24, C.amber, 'left', 700); T2(c, 'CREDITS  ' + fmt(save.credits), W - 100, 92, 24, C.white, 'right', 700);
      const cw = 412, ch = 220, x0 = 100, y0 = 190;
      for (let r = 0; r < 3; r++) {
        T2(c, ACTS[r + 1], x0, y0 + r * (ch + 62) - 26, 22, C.dim, 'left', 700);
        for (let q = 0; q < 4; q++) {
          const i = r * 4 + q, d = MISSIONS[i], x = x0 + q * (cw + 24), y = y0 + r * (ch + 62), open = i <= save.next, on = g.list === i, rt = save.rating[i] || 0;
          c.fillStyle = on ? 'rgba(30,40,56,0.95)' : 'rgba(8,12,20,0.86)'; c.fillRect(x, y, cw, ch);
          c.strokeStyle = on ? C.amber : C.line; c.lineWidth = on ? 4 : 1.5; c.strokeRect(x + 1, y + 1, cw - 2, ch - 2);
          TD(c, (i + 1 < 10 ? '0' : '') + (i + 1), x + 22, y + 44, 40, open ? (on ? C.amber : C.white) : 'rgba(143,163,181,0.35)');
          if (!open) { T2(c, 'LOCKED', x + cw - 22, y + 44, 22, 'rgba(143,163,181,0.5)', 'right', 700); T2(c, d.name, x + 22, y + 104, 30, 'rgba(143,163,181,0.45)', 'left', 600); continue; }
          T2(c, d.name, x + 22, y + 102, 32, C.white, 'left', 700); T2(c, d.kind, x + 22, y + 138, 21, C.dim, 'left', 500);
          T2(c, DIST[d.city].name + ' \u00b7 ' + THEMES[d.theme].label, x + 22, y + 166, 20, C.dim, 'left', 500);
          chevrons(c, x + 22, y + 194, rt, 17);
          if (rt) T2(c, fmt(save.best[i] || 0), x + cw - 22, y + 196, 22, C.gold, 'right', 700); else T2(c, i === save.next ? 'NEXT' : '', x + cw - 22, y + 44, 22, C.cyan, 'right', 700);
        }
      }
      footer(c, 'Briefing', 'Back');
      if (g.hintT > 0) T2(c, g.hint, 100, H - 58, 24, C.amber, 'left', 600);
    }
    function drawHangar(c) {
      shade(c, 0.74);
      T2(c, 'VESPER FLIGHT  \u00b7  HANGAR', 100, 92, 24, C.amber, 'left', 700); T2(c, 'CREDITS  ' + fmt(save.credits), W - 100, 92, 26, C.white, 'right', 700);
      TD(c, 'NIGHTJAR', 100, 168, 60, C.white);
      for (let k = 0; k < UPG.length; k++) {
        const u = UPG[k], lv = save.up[u.k], y = 250 + k * 104, on = g.hsel === k;
        c.fillStyle = on ? 'rgba(30,40,56,0.95)' : 'rgba(8,12,20,0.86)'; c.fillRect(100, y, 1060, 88); c.strokeStyle = on ? C.amber : C.line; c.lineWidth = on ? 4 : 1.5; c.strokeRect(101, y + 1, 1058, 86);
        T2(c, u.name, 128, y + 30, 30, C.white, 'left', 700); T2(c, u.tip, 128, y + 62, 21, C.dim, 'left', 500);
        for (let q = 0; q < 3; q++) { c.fillStyle = q < lv ? C.amber : 'rgba(143,163,181,0.22)'; c.fillRect(800 + q * 46, y + 32, 36, 24); }
        T2(c, lv >= 3 ? 'MAX' : fmt(COST[lv]), 1136, y + 45, 26, lv >= 3 ? C.dim : save.credits >= COST[lv] ? C.gold : C.red, 'right', 700);
      }
      const S_ = stats(); panel(c, 1220, 250, 600, 608, C.cyan);
      T2(c, 'AIRFRAME', 1250, 286, 22, C.cyan, 'left', 700);
      const rows = [['Armour', S_.armourMax, 135], ['Hull', S_.hullMax, 160], ['Top speed', Math.round(S_.vmax * 3.6), 195], ['Climb', S_.climb.toFixed(1), 19.5], ['Rivet rounds', S_.ammoMax, 1180], ['Rivet damage', Math.round(S_.cannonDmg * 100), 166], ['Lancets', S_.mslMax, 12], ['Hail rockets', S_.rktMax, 48], ['Flares', S_.flareMax, 12], ['Lens read', S_.scanTime.toFixed(2) + ' s', 0]];
      for (let k = 0; k < rows.length; k++) { const y = 334 + k * 52; T2(c, rows[k][0], 1250, y, 23, C.dim, 'left', 500); T2(c, '' + rows[k][1], 1790, y, 23, C.white, 'right', 700); if (rows[k][2]) bar(c, 1470, y + 16, 320, 5, parseFloat(rows[k][1]) / rows[k][2], C.cyan); }
      footer(c, 'Fit upgrade', 'Back');
      if (g.hintT > 0) T2(c, g.hint, 100, H - 58, 24, C.amber, 'left', 600);
    }
    function drawBrief(c) {
      const i = g.cur, d = MISSIONS[i], S_ = stats();
      shade(c, 0.80);
      T2(c, 'VESPER FLIGHT  \u00b7  MISSION BRIEFING', 100, 80, 24, C.amber, 'left', 700); T2(c, DIFF[g.diff].name.toUpperCase() + '  \u00b7  PAR ' + mmss(d.par), W - 100, 80, 22, C.dim, 'right', 600);
      /* the chart */
      const mx = 100, my = 130, sz = 580, k = sz / city.size;
      panel(c, mx - 14, my - 14, sz + 28, sz + 74, C.cyan);
      c.save(); c.beginPath(); c.rect(mx, my, sz, sz); c.clip(); c.imageSmoothingEnabled = false; c.drawImage(city.mini, mx, my, sz, sz); c.imageSmoothingEnabled = true;
      c.strokeStyle = 'rgba(90,209,230,0.13)'; c.lineWidth = 1; c.beginPath(); for (let q = 1; q < 8; q++) { c.moveTo(mx + q * sz / 8, my); c.lineTo(mx + q * sz / 8, my + sz); c.moveTo(mx, my + q * sz / 8); c.lineTo(mx + sz, my + q * sz / 8); } c.stroke();
      const sw = (g.t * 0.35) % 1; c.fillStyle = 'rgba(90,209,230,0.10)'; c.fillRect(mx, my + sw * sz - 30, sz, 30); c.fillStyle = 'rgba(90,209,230,0.45)'; c.fillRect(mx, my + sw * sz, sz, 2);
      for (const q of city.pads) { c.fillStyle = q.kind === 'arm' ? C.cyan : C.green; c.fillRect(mx + q.x * k - 5, my + q.z * k - 5, 10, 10); }
      c.restore();
      const marks = MARKS[i];
      for (let q = 0; q < marks.length; q++) { const x = mx + marks[q][0] * city.P * k, y = my + marks[q][1] * city.P * k, pulse = 1 + 0.25 * Math.sin(g.t * 4 + q); diamond(c, x, y, 11 * pulse, C.amber, false); diamond(c, x, y, 4, C.amber, true); const left = x > mx + sz - 190, w = marks[q][2].length * 12 + 18; c.fillStyle = C.ink; c.fillRect(left ? x - 22 - w : x + 20, y - 15, w, 30); T2(c, marks[q][2], left ? x - 30 : x + 28, y + 1, 20, C.amber, left ? 'right' : 'left', 700); }
      { const x = mx + d.start[0] * city.P * k, y = my + d.start[1] * city.P * k, a = d.start[3]; c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = C.white; c.beginPath(); c.moveTo(14, 0); c.lineTo(-9, -9); c.lineTo(-4, 0); c.lineTo(-9, 9); c.closePath(); c.fill(); c.restore(); T2(c, 'VESPER ONE', x, y + 26, 18, C.white, 'center', 700); }
      T2(c, city.name.toUpperCase(), mx + 6, my + sz + 30, 24, C.white, 'left', 700); T2(c, theme.label.toUpperCase(), mx + sz - 6, my + sz + 30, 22, C.cyan, 'right', 600);
      c.fillStyle = C.cyan; c.fillRect(mx + 300, my + sz + 24, 10, 10); T2(c, 'rearm', mx + 318, my + sz + 30, 19, C.dim, 'left', 500); c.fillStyle = C.green; c.fillRect(mx + 392, my + sz + 24, 10, 10); T2(c, 'repair', mx + 410, my + sz + 30, 19, C.dim, 'left', 500);
      /* the orders */
      const rx = 820;
      T2(c, ACTS[d.act], rx, 150, 24, C.amber, 'left', 700);
      TD(c, (i + 1 < 10 ? '0' : '') + (i + 1), rx, 222, 70, 'rgba(242,166,90,0.9)'); TD(c, d.name.toUpperCase(), rx + 130, 222, 70, C.white);
      T2(c, d.kind + (d.boss ? '  \u00b7  target ' + d.boss : ''), rx, 286, 26, C.dim, 'left', 500);
      c.fillStyle = C.line; c.fillRect(rx, 318, 1000, 2);
      T2(c, 'OBJECTIVES', rx, 352, 21, C.cyan, 'left', 700);
      let y = 394;
      for (const s of OBJ[i]) { diamond(c, rx + 10, y, 8, C.amber, true); T2(c, s, rx + 36, y + 1, 28, C.white, 'left', 600); y += 40; }
      for (const o of d.opt) { c.strokeStyle = C.dim; c.lineWidth = 2; c.strokeRect(rx + 3, y - 7, 14, 14); T2(c, o.t, rx + 36, y + 1, 24, C.dim, 'left', 500); T2(c, 'OPTIONAL', rx + 1000, y + 1, 18, 'rgba(143,163,181,0.6)', 'right', 700); y += 34; }
      y = 588; T2(c, 'LOADOUT', rx, y, 21, C.cyan, 'left', 700);
      const cnt = ['' + S_.ammoMax, '' + S_.mslMax, '' + S_.rktMax, 'charge', 'ready', '' + S_.flareMax];
      for (let q = 0; q < 6; q++) { const x = rx + (q % 3) * 340, yy = y + 26 + Math.floor(q / 3) * 82; c.fillStyle = 'rgba(8,12,20,0.86)'; c.fillRect(x, yy, 320, 72); c.strokeStyle = C.line; c.lineWidth = 1.5; c.strokeRect(x + 1, yy + 1, 318, 70); T2(c, WEAPONS[q].name, x + 18, yy + 25, 24, C.white, 'left', 700); T2(c, cnt[q], x + 302, yy + 25, 22, C.amber, 'right', 700); T2(c, WEAPONS[q].full, x + 18, yy + 52, 19, C.dim, 'left', 500); }
      const rt = save.rating[i] || 0; if (rt) { T2(c, 'BEST', rx + 720, 150, 20, C.dim, 'left', 700); chevrons(c, rx + 786, 142, rt, 16); T2(c, fmt(save.best[i] || 0), rx + 1000, 150, 22, C.gold, 'right', 700); }
      c.save(); c.translate(-100, 0); radioPanel(c, H - 50); c.restore();
      if (!line && g.launching) { T2(c, 'LAUNCHING', W / 2, H - 150, 26, C.amber, 'center', 700); bar(c, W / 2 - 160, H - 128, 320, 6, 1 - Math.max(0, g.launchT) / 1.1, C.amber); }
      footer(c, 'Launch now', 'Back');
    }
    function drawDebrief(c) {
      const d = ms.def, won = ms.phase === 'won', items = debriefItems();
      const gr = c.createLinearGradient(0, 0, W * 0.7, 0); gr.addColorStop(0, 'rgba(4,7,12,0.92)'); gr.addColorStop(0.7, 'rgba(4,7,12,0.66)'); gr.addColorStop(1, 'rgba(4,7,12,0.1)'); c.fillStyle = gr; c.fillRect(0, 0, W, H);
      T2(c, (ms.idx + 1 < 10 ? '0' : '') + (ms.idx + 1) + '  \u00b7  ' + d.name.toUpperCase() + '  \u00b7  ' + DIFF[g.diff].name.toUpperCase(), 110, 92, 24, C.amber, 'left', 700);
      TD(c, won ? 'MISSION COMPLETE' : 'MISSION FAILED', 106, 166, 66, won ? C.white : C.red);
      let y = 250;
      if (won) {
        const show = Math.floor(g.modeT * 5);
        chevrons(c, 114, y - 8, Math.min(ms.rating, Math.max(0, show - 5)), 30); if (show > 9) T2(c, RATING[ms.rating], 300, y + 2, 34, C.gold, 'left', 700);
        y += 62;
        for (let k = 0; k < ms.parts.length; k++) { if (show < k) break; T2(c, ms.parts[k][0], 114, y, 26, C.dim, 'left', 500); T2(c, fmt(ms.parts[k][1]), 760, y, 26, C.white, 'right', 700); y += 38; }
        c.fillStyle = C.line; c.fillRect(114, y - 12, 646, 2); y += 16;
        T2(c, 'TOTAL', 114, y, 28, C.white, 'left', 700); TD(c, fmt(ms.total), 760, y, 34, C.gold, 'right'); if (ms.record) T2(c, 'NEW BEST', 790, y, 22, C.cyan, 'left', 700); y += 44;
        T2(c, 'Credits paid' + (ms.first ? '' : ' (replay rate)'), 114, y, 24, C.dim, 'left', 500); T2(c, '+' + fmt(ms.pay), 760, y, 26, C.amber, 'right', 700); y += 50;
        for (let k = 0; k < d.opt.length; k++) { const ok = ms.opt[k]; c.strokeStyle = ok ? C.green : C.dim; c.lineWidth = 2; c.strokeRect(116, y - 9, 18, 18); if (ok) { c.fillStyle = C.green; c.fillRect(120, y - 5, 10, 10); } T2(c, d.opt[k].t, 150, y + 1, 24, ok ? C.white : C.dim, 'left', 500); y += 36; }
        T2(c, 'Flight time ' + mmss(ms.t) + '   \u00b7   par ' + mmss(d.par) + '   \u00b7   targets destroyed ' + ms.kills, 114, y + 8, 21, C.dim, 'left', 500); y += 66;
      } else {
        T2(c, ms.why, 114, y, 34, C.white, 'left', 600); y += 70;
        T2(c, 'CRAFT LEFT THIS SESSION', 114, y, 22, C.dim, 'left', 700); for (let k = 0; k < 3; k++) { c.fillStyle = k < g.craft ? C.amber : 'rgba(143,163,181,0.25)'; c.beginPath(); c.moveTo(430 + k * 50, y - 14); c.lineTo(462 + k * 50, y); c.lineTo(430 + k * 50, y + 14); c.lineTo(440 + k * 50, y); c.closePath(); c.fill(); }
        y += 60; if (g.craft <= 0) { T2(c, 'No craft left. The night shift ends here.', 114, y, 26, C.dim, 'left', 500); y += 50; }
        y += 40;
      }
      y = Math.max(y, won ? 690 : 480);
      for (let k = 0; k < items.length; k++) { const on = g.sel === k, yy = y + k * 60; if (on) { c.fillStyle = 'rgba(242,166,90,0.16)'; c.fillRect(100, yy - 27, 640, 54); c.fillStyle = C.amber; c.fillRect(100, yy - 27, 6, 54); } T2(c, items[k], 130, yy + 1, on ? 32 : 28, on ? C.white : C.dim, 'left', on ? 700 : 500); }
      radioPanel(c, H - 40);
    }
    const CREDITS = [['VESPER PATROL', 2], ['A Calder Reach story in three acts', 0], ['', 0], ['VESPER ONE', 1], ['You, flying the Nightjar', 0], ['', 0], ['LAMPLIGHT', 1], ['Odile Marsh, dispatch', 0], ['', 0], ['WICK', 1], ['Tamsin Arlo, Vesper Two', 0], ['', 0], ['UNDERTOW', 1], ['Marek Thorne, Ashgrove Security', 0], ['', 0], ['THE CITY', 1], ['Lantern Quay, Greywater Docks, Halden Terraces', 0], ['and everyone behind the Tidewall', 0], ['', 0], ['', 0], ['Night shift is over.', 1], ['Thank you for flying.', 0]];
    function drawEnding(c) {
      c.fillStyle = '#04070c'; c.fillRect(0, 0, W, 120); c.fillRect(0, H - 120, W, 120);
      if (g.mode === 'ending') { const k = clamp(g.endT - 1, 0, 1); c.globalAlpha = k; T2(c, 'CALDER REACH  \u00b7  MORNING', W / 2, 60, 26, C.amber, 'center', 700); c.globalAlpha = 1; radioPanel(c, H - 150); if (g.endT > 2) footer(c, 'Continue', ''); return; }
      shade(c, clamp(g.modeT * 0.5, 0, 0.6));
      let y = H - g.modeT * 62 + 40; let n = 0; for (const r of save.rating) if (r >= 4) n++;
      for (const row of CREDITS) { if (y > -60 && y < H + 60) { if (row[1] === 2) TD(c, row[0], W / 2, y, 76, C.white, 'center'); else T2(c, row[0], W / 2, y, row[1] ? 30 : 26, row[1] ? C.amber : C.white, 'center', row[1] ? 700 : 500); } y += row[1] === 2 ? 96 : row[0] ? 46 : 30; }
      if (y > -60 && y < H + 60) T2(c, 'Missions rated Exemplary: ' + n + ' of ' + MISSIONS.length + '   \u00b7   Session score ' + fmt(g.score), W / 2, y + 60, 24, C.dim, 'center', 500);
      c.fillStyle = '#04070c'; c.fillRect(0, 0, W, 120); c.fillRect(0, H - 120, W, 120);
      footer(c, 'Finish', '');
    }
    function drawRain(c) {
      const k = theme.rain; if (!k) return;
      const n = Math.round(110 * k), lean = ms ? clamp(-(p.vx * RX + p.vz * RZ) * 0.6, -26, 26) : 6;
      c.strokeStyle = 'rgba(170,195,225,0.20)'; c.lineWidth = 1.6; c.beginPath();
      for (let i = 0; i < n; i++) { const x = rand(W), y = rand(H), l = rand(40, 110); c.moveTo(x, y); c.lineTo(x + lean * l / 80, y + l); }
      c.stroke();
    }
    function draw(c) {
      if (!G3.ok) { G3.unavailable(c); return; }
      if (!city || !draw3d()) { c.fillStyle = '#05070c'; c.fillRect(0, 0, W, H); } else G3.blit(c);
      drawRain(c);
      if (theme.grade) { c.fillStyle = theme.grade; c.fillRect(0, 0, W, H); }
      if (ms && ms.flash > 0.02) { c.fillStyle = 'rgba(200,215,255,' + (ms.flash * 0.14).toFixed(3) + ')'; c.fillRect(0, 0, W, H); }
      if (ms && p.hitT > 0.2 && !AG.demo) { c.fillStyle = 'rgba(255,60,40,' + ((p.hitT - 0.2) * 0.5).toFixed(3) + ')'; c.fillRect(0, 0, W, H); }
      if (g.mode === 'fly') drawHUD(c);
      else if (g.mode === 'menu') drawMenu(c);
      else if (g.mode === 'select') drawSelect(c);
      else if (g.mode === 'hangar') drawHangar(c);
      else if (g.mode === 'brief') drawBrief(c);
      else if (g.mode === 'debrief') drawDebrief(c);
      else drawEnding(c);
    }

    /* ---------- the pilot who flies the attract mode (and the test flights) ---------- */
    const AI = { yT: 0, ltT: 0, stuck: 0, t: 0, climb: 0, T: null, hp: 0, noHit: 0, side: 0, sideT: -99 };
    function ai(ctl, dt) {
      if (g.mode !== 'fly') { AI.t += dt; if (AI.t > 0.7) { AI.t = 0; ctl.hit.a = true; } return; }
      if (!ms || ms.phase !== 'play' || !p.alive) return;
      const st = ms.st, f = st.focus(), mode = st.mode, S_ = p.S, pad = ctl.pad, hit = ctl.hit;
      AI.yT -= dt; AI.ltT -= dt;
      let gx = p.x, gz = p.z, gy = p.y, stand = 0, T = null, face = null, sel = 0, hold = false;
      /* the nearest thing shooting at whatever matters */
      const ref = mode === 'escort' && f ? f : st.asset && st.asset.alive ? st.asset : p;
      let thr = null, bd = mode === 'escort' ? 430 : 330;
      for (let i = 0; i < E.length; i++) { const e = E[i]; if (!e.alive || e.team !== 1 || e.inv || !e.lockable) continue; const d = dist2(e, ref) - (e.aggro > 0 ? 60 : 0); if (d < bd) { bd = d; thr = e; } }
      const svc = !st.limit && mode !== 'tail' && mode !== 'cap' && mode !== 'chase' && mode !== 'escort' ? (p.hull < S_.hullMax * 0.45 ? 'fix' : p.ammo < 40 && !thr ? 'arm' : '') : p.ammo < 30 && mode !== 'tail' ? 'arm' : '';
      if (mode === 'tail') {
        const e = f, D = Math.min(st.far * 0.55, st.near * 2.1 + 30);
        if (e.rt) { routePos(e.rt, Math.max(0, e.s - D), 0, RP); gx = RP.x; gz = RP.z; } else { gx = e.x; gz = e.z; }
        gy = 112; face = Math.atan2(e.z - p.z, e.x - p.x);
      } else if (svc && nearestPad(svc)) {
        const q = nearestPad(svc); gx = q.x; gz = q.z; gy = Math.hypot(q.x - p.x, q.z - p.z) < 12 ? q.y + 6 : Math.max(q.y + 30, p.y); hold = true; if (thr && dist2(thr, p) < 240 && p.ammo >= 30) T = thr;
      } else if (f && f.point) { gx = f.x; gz = f.z; gy = f.y; if (thr && dist2(thr, p) < 200) T = thr; }
      else if (f && (f.scan && !f.scanned) && !f.cap) { gx = f.x; gz = f.z; stand = 110; gy = Math.max(f.y + f.cy + 28, 46); face = Math.atan2(f.z - p.z, f.x - p.x); if (dist2(f, p) < (f.kind === 'site' ? 280 : 225)) pad.x = true; }
      else if (f && f.cap) {
        gx = f.x + f.vx * 1.5; gz = f.z + f.vz * 1.5; stand = 70; gy = f.y + 40; face = Math.atan2(f.z - p.z, f.x - p.x); sel = 3;
        if (p.lock === f) { if (dist3(f, p) < 176 && p.sel === 3) pad.lt = true; } else if (p.lock && p.lock.team === 1) T = p.lock;
      } else if (mode === 'escort') { if (thr) T = thr; else if (f) { gx = f.x + Math.cos(f.a) * 40; gz = f.z + Math.sin(f.a) * 40; gy = 56; } }
      else if (f && f.alive !== false && f.team === 1) T = thr && thr !== f && thr.max <= 12 && dist2(thr, p) < 150 ? thr : f;
      else if (thr) T = thr;
      else if (st.asset) { gx = st.asset.x + 70; gz = st.asset.z; gy = st.asset.y + 40; }
      if (T) {
        const air = T.K.air || T.parent, d = dist2(T, p);
        gx = T.x; gz = T.z; stand = T.boss || T.parent ? 150 : air ? 105 : 125; gy = air ? T.y + T.cy + 5 : T.y + T.cy + 44; face = Math.atan2(T.z - p.z, T.x - p.x);
        const off = Math.abs(angd(face, p.a));
        if (off < 0.3 && dist3(T, p) < 390) pad.rt = true;
        /* firing without effect means something is in the way: work round to another side of the target */
        if (AI.T !== T) { AI.T = T; AI.hp = T.hp; AI.noHit = 0; AI.sideT = -99; }
        if (T.hp < AI.hp - 0.01) { AI.hp = T.hp; AI.noHit = 0; } else if (pad.rt) AI.noHit += dt;
        if (AI.noHit > 3.5) { AI.noHit = 0; AI.side = (AI.sideT > -6 ? AI.side : Math.atan2(p.z - T.z, p.x - T.x)) + 1.25; AI.sideT = 7; }
        if (AI.sideT > 0) { gx = T.x + Math.cos(AI.side) * stand * 0.85; gz = T.z + Math.sin(AI.side) * stand * 0.85; stand = 0; gy += 16; }
        AI.sideT -= dt;
        if (p.lock && p.lock.team === 1 && p.lockK >= 1 && p.msl > 0 && p.lock.max >= 10 && !p.jam) { sel = 1; if (p.sel === 1 && AI.ltT <= 0) { AI.ltT = 0.7; pad.lt = hit.lt = true; } }
        else if (T.r >= 5 && d < 230 && off < 0.12 && p.rkt >= 2 && p.sel === 2) pad.lt = true;
        else if (T.r >= 5 && p.rkt >= 2 && !sel) sel = 2;
      }
      if (sel && p.sel !== sel && AI.yT <= 0) { AI.yT = 0.3; hit.y = true; }
      /* steer */
      const dx = gx - p.x, dz = gz - p.z, d = Math.hypot(dx, dz), brg = Math.atan2(dz, dx);
      if (face === null) face = d > 12 ? brg : p.a;
      ctl.rx = clamp(angd(face, p.a) * 2.4, -1, 1);
      let fw = 0, sd = 0;
      if (d > 1) { const want = clamp((d - stand) / 45, -0.7, 1), rel = angd(brg, p.a); fw = Math.cos(rel) * want; sd = Math.sin(rel) * want; }
      if (T && d < stand * 1.7) sd += (Math.sin(g.t * 0.45 + 1) > 0 ? 0.85 : -0.85);
      if (hold && d < 14) { fw *= 0.3; sd *= 0.3; }
      /* keep clear of what is ahead */
      const sp = Math.hypot(p.vx, p.vz), h0 = at(p.x, p.z), h1 = at(p.x + p.vx * 0.6, p.z + p.vz * 0.6), h2 = at(p.x + p.vx * 1.4, p.z + p.vz * 1.4), h3 = at(p.x + Math.cos(brg) * 14, p.z + Math.sin(brg) * 14), hm_ = Math.max(h0, h1, h2, h3);
      if (!(hold && d < 12)) gy = Math.max(gy, hm_ + 10);
      if (Math.max(h1, h3) > p.y - 5) { const k = clamp(1 - (Math.max(h1, h3) + 6 - p.y) / 30, 0.05, 1); fw *= k; sd *= k; }
      if (sp < 2.5 && d > stand + 30 && !hold) { AI.stuck += dt; if (AI.stuck > 2) AI.climb = 1.6; } else AI.stuck = 0;
      if (AI.climb > 0) { AI.climb -= dt; gy = p.y + 30; }
      ctl.my = -clamp(fw, -1, 1); ctl.mx = clamp(sd, -1, 1);
      if (gy > p.y + 1.5) pad.rb = true; else if (gy < p.y - 2.5) pad.lb = true;
      if (p.mslWarn > 0.6 && p.flares > 0 && p.flareT <= 0) hit.b = true;
      if (p.boost >= 1 && d > stand + 220 && fw > 0.8) hit.l3 = true;
    }
    function nearestPad(kind) { let b = null, bd = 1e9; for (const q of city.pads) { if (q.kind !== kind) continue; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; b = q; } } return b; }

    /* ---------- start up ---------- */
    Object.assign(g.debug, {
      start(i, diff) { if (diff !== undefined) g.diff = diff; hushRadio(); startMission(i); ms.phase = 'play'; ms.phaseT = 0; startStage(0); },
      p, save, E, lines: LINES, say: radio, brief: openBrief, menu: toMenu, cam,
      info() { return ms ? { idx: ms.idx, phase: ms.phase, stage: ms.stageI, stages: ms.stages.length, label: ms.st ? ms.st.label : '', prog: ms.st ? ms.st.prog() : '', t: Math.round(ms.t), hull: Math.round(p.hull), kills: ms.kills, why: ms.why, sus: Math.round(ms.sus), rating: ms.rating, total: ms.total, x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) } : { mode: g.mode }; }
    });
    Object.defineProperty(g.debug, 'ms', { get: () => ms }); Object.defineProperty(g.debug, 'line', { get: () => line });
    if (!G3.ok) { g.mode = 'none'; }
    else if (demo) startMission(-1);
    else { setScene(nextIdx()); sceneCam(0); g.track = 'vesper'; }
    return {
      update, draw, ai, state: g,
      get over() { return g.over; }, get score() { return AG.demo && ms ? ms.score : g.score; },
      summary() { if (AG.demo) return ''; let n = 0; for (const r of save.rating) if (r > 0) n++; return g.wins + (g.wins === 1 ? ' mission' : ' missions') + ' flown this session \u00b7 campaign ' + n + ' / ' + MISSIONS.length + (save.ended ? ' \u00b7 Calder Reach held' : ''); }
    };
  }

  const OBJ = [['Scan the three flagged haulers', 'Stop the runner with the tether'], ['Cover the convoy to Halden precinct'], ['Tail the courier van unseen', 'Scan warehouse nine'], ['Destroy Drayhorse\'s four engine pods'], ['Hold the Civic Records tower through five waves'], ['Tether all three couriers before they leave'],
    ['Cover the raid carrier to the pickup', 'Stand by for orders'], ['Destroy the four emitters', 'Destroy Palisade\'s core'], ['Scan the five lock houses', 'Tether every live detonator'], ['Escort the crawler to the control house'], ['Tail the paymaster\'s car unseen', 'Stop all three vault lifters'], ['Destroy the three charge relays', 'Bring down the Cormorant']];
  const MARKS = [[[5.5, 3.5, 'PATROL SECTOR']], [[2, 2, 'CONVOY'], [14, 13, 'PRECINCT']], [[5, 0.5, 'COURIER'], [0.5, 8.5, 'WAREHOUSE 9']], [[3.5, 2.5, 'DRAYHORSE'], [5, 8.5, 'TIDEWALL']], [[8.5, 3.5, 'RECORDS TOWER']], [[13.5, 6, 'HALDEN BOWL']],
    [[1, 7.8, 'RAID TEAM'], [9, 3, 'PICKUP']], [[7.5, 4.5, 'PALISADE']], [[7.5, 10.2, 'CANAL LOCKS']], [[4, 1, 'ENGINEERS'], [8.5, 8.5, 'CONTROL HOUSE']], [[5.5, 3.5, 'SPINDLE'], [3.5, 9.5, 'RIVER PLAZA']], [[5, 8.5, 'TIDEWALL']]];

  AG.games.push({
    id: ID, title: 'Vesper Patrol', music: 'vesper', tracks: ['vesper-boss', 'vesper-brief'], voices: Object.keys(LINES), volume: 3, bloom: 0.34,
    genre: '3D patrol gunship',
    tagline: 'Fly the night shift over Calder Reach. Scan, escort, tail and fight through twelve missions as a port contractor turns on the city it guards.',
    accent: C.amber, accent2: C.cyan,
    controls: [['Fly and strafe', 'stick'], ['Turn and tilt', 'RS'], ['Climb', 'RB'], ['Descend', 'LB'], ['Rivet autocannon', 'RT2'], ['Selected weapon', 'LT2'], ['Next weapon', 'Y'], ['Lens scanner (hold)', 'X'], ['Flares', 'B'], ['Boost', 'L3'], ['Next target', 'DPAD']],
    tips: 'Guns steer onto the bracketed target. Cyan pads rearm, green pads repair: hover low over one. Stay high and well back when you tail.',
    create
  });
})();
