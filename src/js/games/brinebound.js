'use strict';
/* Brinebound: low-poly ship combat. Sail a sloop through an island bay, silence every shore fort,
   sink what chases you, scoop up the plunder, then run for the beacon to reach the next voyage. */
(function () {
  const { clamp, rand, randi, pick, chance, TAU, lerp, damp } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx, G3 = AG.gl3d;

  const N = 46, TILE = 10, SIZE = N * TILE, NC = N + 1, LIM = -0.6, GRAV = 30;
  const MAXS = 17, RANGE = 44, HULL = 6;
  const C = { gold: '#ffd166', red: '#ff4d5e', foam: '#eaf7ff', hull: '#7a4a2a', me: '#f6efe0', sea: '#3fd0e0' };
  const THEMES = [
    { name: 'Jade Shallows', spray: '#e6f6f0', fog: '#5d8f8c', deep: '#0a3338', shallow: '#3fae8c', foam: '#eafaf0', sun: [0.45, 0.8, 0.36], sunCol: '#ffe8c2', amb: '#22313a', sky: '#5f8088', map: '#14565a' },
    { name: 'Sundown', spray: '#f6d9c8', fog: '#8a6468', deep: '#11304c', shallow: '#4a9c9e', foam: '#ffeadb', sun: [0.8, 0.42, 0.3], sunCol: '#f2b48c', amb: '#2c2738', sky: '#84627c', map: '#1f4a6a' },
    { name: 'Moonrise', spray: '#93a9da', fog: '#16264e', deep: '#081a3a', shallow: '#2a7092', foam: '#cfe2ff', sun: [-0.4, 0.75, 0.4], sunCol: '#b4c8ff', amb: '#1a2444', sky: '#32487c', map: '#12305a' }
  ];
  const KINDS = {
    sloop: { hp: 2, r: 3.4, speed: 11.5, turn: 1.5, keep: 20, range: 38, rate: 2.7, balls: 1, score: 300, sail: '#3a3344', scale: 0.86 },
    galleon: { hp: 6, r: 4.8, speed: 7.5, turn: 0.9, keep: 24, range: 42, rate: 3.6, balls: 3, score: 800, sail: '#a3243b', scale: 1.22 },
    boss: { hp: 18, r: 6.2, speed: 6.5, turn: 0.75, keep: 27, range: 48, rate: 3.1, balls: 5, score: 3000, sail: '#1a1a22', scale: 1.6 }
  };

  /* the armoury: the cannon never runs dry, everything else is found in crates and chosen from the wheel (hold LB) */
  const ARMS = [
    { id: 'cannon', name: 'CANNON', col: '#f6efe0', give: 0, cap: 0, tip: 'Never runs dry' },
    { id: 'chain', name: 'CHAIN SHOT', col: '#9fd3ff', give: 8, cap: 24, tip: 'Tears sails: slows what it hits' },
    { id: 'rocket', name: 'ROCKETS', col: '#ff8a5c', give: 5, cap: 15, tip: 'A volley of three that seek' },
    { id: 'mortar', name: 'MORTAR', col: '#ffd166', give: 5, cap: 15, tip: 'Long reach, wide blast: fort breaker' },
    { id: 'fire', name: 'FIRE LANCE', col: '#ff5a3c', give: 60, cap: 180, tip: 'Hold to pour flame: sets ships alight' },
    { id: 'whirl', name: 'MAELSTROM', col: '#7df0d0', give: 2, cap: 6, tip: 'Opens a whirlpool that drags ships in' }
  ];
  function armIcon(c, id, x, y, s, col) {
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = c.strokeStyle = col; c.lineWidth = 0.14; c.lineCap = 'round'; c.lineJoin = 'round';
    if (id === 'cannon') { c.beginPath(); c.arc(0, 0, 0.62, 0, TAU); c.fill(); }
    else if (id === 'chain') { c.beginPath(); c.arc(-0.55, 0.3, 0.36, 0, TAU); c.arc(0.55, -0.3, 0.36, 0, TAU); c.fill(); c.beginPath(); c.moveTo(-0.3, 0.16); c.lineTo(0.3, -0.16); c.stroke(); }
    else if (id === 'rocket') { c.rotate(-0.6); c.beginPath(); c.moveTo(0.9, 0); c.lineTo(0.35, -0.26); c.lineTo(-0.6, -0.26); c.lineTo(-0.9, -0.55); c.lineTo(-0.72, 0); c.lineTo(-0.9, 0.55); c.lineTo(-0.6, 0.26); c.lineTo(0.35, 0.26); c.closePath(); c.fill(); }
    else if (id === 'mortar') { c.beginPath(); c.arc(0, 0.9, 1.25, Math.PI * 1.18, Math.PI * 1.82); c.stroke(); c.beginPath(); c.arc(0.78, 0.2, 0.36, 0, TAU); c.fill(); for (let i = 0; i < 5; i++) { const a = -0.4 + i * 0.75; c.beginPath(); c.moveTo(0.78 + Math.cos(a) * 0.5, 0.2 + Math.sin(a) * 0.5); c.lineTo(0.78 + Math.cos(a) * 0.74, 0.2 + Math.sin(a) * 0.74); c.stroke(); } }
    else if (id === 'fire') { c.beginPath(); c.moveTo(0, -0.95); c.bezierCurveTo(0.2, -0.4, 0.75, -0.1, 0.6, 0.45); c.bezierCurveTo(0.5, 0.9, -0.5, 0.9, -0.6, 0.45); c.bezierCurveTo(-0.7, 0.05, -0.3, -0.1, -0.25, -0.45); c.bezierCurveTo(-0.1, -0.3, 0, -0.5, 0, -0.95); c.fill(); }
    else { c.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU * 1.9, r = 0.1 + i / 40 * 0.82; if (i) c.lineTo(Math.cos(a) * r, Math.sin(a) * r); else c.moveTo(Math.cos(a) * r, Math.sin(a) * r); } c.stroke(); }
    c.restore();
  }

  /* ---------- surfaces shaded per pixel: the ground (above and below the waterline) and the sea ----------
     Both read the bay's height map (uTex), so the shore, the shallows and the depths line up exactly. */
  const SURF = `
  uniform vec3 uDeep, uShallow, uFoam; uniform vec2 uMap;      // uMap: world units per texel, texels across
  float H(vec2 p) { return texture(uTex, (p / uMap.x + 0.5) / uMap.y).r; }
  `;
  const GROUND = G3.material(SURF + `
  void main() {
    vec2 p = vW.xz; float e = 1.4, h = H(p);
    vec3 n = normalize(vec3(H(p - vec2(e, 0.0)) - H(p + vec2(e, 0.0)), 2.0 * e, H(p - vec2(0.0, e)) - H(p + vec2(0.0, e))));
    float slope = 1.0 - n.y, n1 = fbm(p * 0.33), n2 = fbm(p.yx * 0.83 + 3.0), n3 = fbm(p * 0.07 + 31.0);
    vec3 sand = mix(vec3(0.60, 0.51, 0.35), vec3(0.74, 0.65, 0.46), n1) * (0.9 + 0.2 * n2);
    sand *= 0.95 + 0.05 * sin(p.x * 1.1 + p.y * 0.8 + n1 * 7.0);
    vec3 grass = mix(vec3(0.10, 0.25, 0.10), vec3(0.24, 0.40, 0.14), n1);
    grass = mix(grass, vec3(0.33, 0.38, 0.13), smoothstep(0.5, 0.75, n3) * 0.6) * (0.62 + 0.76 * n2);
    vec3 rock = mix(vec3(0.22, 0.22, 0.25), vec3(0.42, 0.40, 0.40), n1) * (0.6 + 0.8 * n2);
    vec3 col = mix(sand, grass, smoothstep(0.9, 1.8, h + (n1 - 0.5) * 1.1));
    col = mix(col, rock, smoothstep(0.24, 0.42, slope + (n3 - 0.5) * 0.14) * smoothstep(0.8, 2.0, h));
    col = mix(col, rock * 1.1, smoothstep(5.6, 7.6, h + n1 * 1.6));
    col *= mix(0.6, 1.0, smoothstep(0.0, 0.5, h));                 // wet sand at the waterline
    float d = max(dot(n, uSun), 0.0);
    vec3 lit = col * (uAmb + uSunCol * d * 0.8 + uSkyCol * (n.y * 0.5 + 0.5) * 0.4);
    if (h < 0.05) {
      // the seabed: pale sand with dark weed, rippling light, and colour lost with depth
      float dep = -h;
      vec2 wp = p + 14.0 * vec2(noise(p * 0.045 + 2.0), noise(p * 0.045 + 13.0));
      float weed = smoothstep(0.4, 0.58, noise(wp * 0.07 + 7.0) * 0.62 + noise(wp.yx * 0.16 + 3.0) * 0.38) * smoothstep(0.7, 2.2, dep);
      vec3 bed = mix(vec3(0.62, 0.57, 0.41), vec3(0.11, 0.22, 0.17), weed) * (0.8 + 0.4 * n2);
      bed *= 0.94 + 0.06 * sin((p.x + p.y * 0.4) * 2.3 + n1 * 9.0);                    // ripples in the sand
      vec2 q = p * 0.42; float t = uTime * 0.45;
      vec2 w2 = 1.7 * vec2(noise(q * 0.7 + t * 0.3), noise(q * 0.7 + 9.0 - t * 0.25));
      float c1 = noise(q + vec2(t, t * 0.6) + w2), c2 = noise(q * 1.7 - vec2(t * 0.8, t) - w2 * 0.6);
      float ca = pow(1.0 - abs(c1 - 0.5) * 2.0, 8.0) * 0.7 + pow(1.0 - abs(c2 - 0.5) * 2.0, 10.0) * 0.4;
      ca *= smoothstep(0.1, 1.0, dep) * exp(-dep * 0.28);
      vec3 under = bed * (uAmb + uSunCol * (0.5 * max(n.y, 0.0) + ca * 0.62) + uSkyCol * 0.3);
      under = mix(under * mix(vec3(1.0), uShallow * 1.9, smoothstep(0.0, 1.3, dep)), uDeep, 1.0 - exp(-dep * 0.3));
      lit = mix(lit, under, smoothstep(-0.05, 0.3, dep));
    }
    o = vec4(mix(lit, uFog, fogAt()), 1.0);
  }`);
  const SEA = G3.material(SURF + `
  uniform vec4 uWake[32]; uniform float uWakeN; uniform vec4 uWhirl;      // a whirlpool: x, z, radius, strength                 // ship trails: x, z, age 0..1, strength (0 starts a trail)
  float swell(vec2 p, float t) {
    // five trains of waves crossing, bent a little so they never line up
    vec2 q = p + 3.0 * vec2(noise(p * 0.05 + t * 0.02), noise(p * 0.05 + 7.0 - t * 0.02));
    float s = sin(dot(q, vec2(0.21, 0.12)) + t * 0.9) * 0.30 + sin(dot(q, vec2(-0.13, 0.31)) + t * 1.1) * 0.22 + sin(dot(q, vec2(0.42, -0.27)) + t * 1.5) * 0.16
            + sin(dot(q, vec2(0.71, 0.52)) + t * 2.1) * 0.10 + sin(dot(q, vec2(-0.93, 0.64)) + t * 2.6) * 0.07;
    return 0.5 + s * 0.588;
  }
  float wakeAt(vec2 p, float gr) {
    float f = 0.0; int n = int(uWakeN);
    for (int i = 1; i < 32; i++) {
      if (i >= n) break;
      vec4 b = uWake[i]; if (b.w <= 0.0) continue;
      vec4 a = uWake[i - 1];
      vec2 ab = b.xy - a.xy, ap = p - a.xy;
      float hu = dot(ap, ab) / max(dot(ab, ab), 0.0001);
      if (hu < -0.22 || hu > 1.22) continue;                     // only beside this stretch of the trail (a little overlap closes the bends)
      float h = clamp(hu, 0.0, 1.0), d = length(ap - ab * hu), age = mix(a.z, b.z, h), fade = 1.0 - age;
      float arm = smoothstep(0.3 + age * 1.1, 0.0, abs(d - (0.8 + age * 5.4))) * fade * fade * 0.8;
      float churn = smoothstep(1.05 + age * 1.6, 0.0, d) * fade * fade;
      f = max(f, (arm * (0.4 + 0.6 * smoothstep(0.3, 0.55, gr)) + churn * (0.2 + 0.8 * smoothstep(0.36, 0.6, gr))) * b.w);
    }
    return f;
  }
  void main() {
    vec2 p = vW.xz; float t = uTime, dep = -H(p);
    if (dep < -0.3) discard;
    float e = 0.4, a = swell(p, t);
    vec2 rp = mat2(0.8, 0.6, -0.6, 0.8) * p * 1.1 + vec2(t * 0.5, -t * 0.42);
    float r0 = noise(rp), rx = noise(rp + vec2(0.6, 0.0)), rz = noise(rp + vec2(0.0, 0.6));
    vec3 n = normalize(vec3((a - swell(p + vec2(e, 0.0), t)) * 3.4 + (r0 - rx) * 0.3, 1.0, (a - swell(p + vec2(0.0, e), t)) * 3.4 + (r0 - rz) * 0.3));
    vec3 v = normalize(uEye - vW);
    float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0), k = 1.0 - exp(-max(dep, 0.0) * 0.36);
    vec3 light = uAmb * 1.3 + uSunCol * (0.28 + 0.5 * max(dot(n, uSun), 0.0)) + uSkyCol * 0.4;
    vec3 col = mix(uShallow, uDeep * 1.5, k) * light * (0.82 + 0.36 * a);
    float alpha = mix(0.12, 0.6, k);
    vec2 cp = p * 0.02 + vec2(t * 0.008, 0.0);
    float sky = fres * 0.7 + 0.07 * smoothstep(0.3, 0.8, noise(cp) * 0.7 + noise(cp.yx * 2.3 + 8.0) * 0.3);   // the sky, and drifting cloud, in the surface
    col = mix(col, uSkyCol * 1.25 + 0.05, sky); alpha = mix(alpha, 1.0, sky * 0.8);
    float sp = pow(max(dot(reflect(-uSun, n), v), 0.0), 90.0);
    col += uSunCol * sp * 0.7; alpha = max(alpha, sp * 0.9);
    float crest = smoothstep(0.74, 0.97, a + (r0 - 0.5) * 0.16);
    col += (uSkyCol * 0.2 + uSunCol * 0.12) * crest; alpha = max(alpha, crest * 0.5);
    // foam where the water meets the land: a lapping edge and a broken band just outside it; and the ships' wakes
    float lap = sin(t * 1.2 + noise(p * 0.21) * 9.0) * 0.5 + 0.5, gr = fbm(p * 0.62 + vec2(t * 0.22, -t * 0.16)) * 1.07;
    float edge = smoothstep(0.42 + lap * 0.3, 0.05, dep + (gr - 0.5) * 0.4) * (0.72 + 0.28 * smoothstep(0.3, 0.6, gr));
    float band = smoothstep(0.3, 0.0, abs(dep - (0.95 + lap * 0.55))) * smoothstep(0.44, 0.62, gr) * 0.55;
    float foam = clamp(edge + band + wakeAt(p, fbm(p.yx * 0.95 + vec2(-t * 0.25, t * 0.2)) * 1.07) * 0.85, 0.0, 1.0);
    foam *= foam * (3.0 - 2.0 * foam) * 0.25 + 0.75;
    if (uWhirl.w > 0.0) {
      vec2 wd = p - uWhirl.xy; float wl = length(wd), wk = smoothstep(uWhirl.z, 0.0, wl) * uWhirl.w;
      if (wk > 0.0) {
        float arms = sin(atan(wd.y, wd.x) * 3.0 + log(wl + 0.6) * 5.5 - t * 5.0);
        col *= 1.0 - 0.6 * wk * wk; alpha = mix(alpha, 0.92, wk * wk * 0.8);
        foam = max(foam, smoothstep(0.05, 0.8, arms) * min(1.0, wk * 1.8) * (0.55 + 0.45 * gr));
      }
    }
    col = mix(col, uFoam * (uAmb + uSunCol * 0.5 + uSkyCol * 0.3 + 0.1), foam); alpha = mix(alpha, 0.94, foam);
    col = mix(col, uFog, fogAt());
    o = vec4(col * alpha * uAlpha, alpha * uAlpha);
  }`);

  /* ---------- meshes shared by every voyage, built on first use ---------- */
  let M = null;
  function shipGeo(g, L, B, masts, castle) {
    const wood = '#5b3520', dark = '#38200f', plank = '#4a2a18', trim = '#b8862f', deck = '#8c6a44', deck2 = '#7a5a38', iron = '#1d1f26', rope = '#2e2117';
    // hull: stations from stern to bow as [x, half beam, height of the rail]
    const st = [[-0.5, 0.56, 1.78], [-0.4, 0.84, 1.42], [-0.22, 1.0, 1.14], [0.04, 1.0, 1.02], [0.24, 0.86, 1.08], [0.39, 0.54, 1.28], [0.5, 0.03, 1.66]].map(q => [q[0] * L, q[1] * B, q[2]]);
    for (let i = 0; i < st.length - 1; i++) {
      const a = st[i], b = st[i + 1];
      for (const s of [1, -1]) {
        // strakes: rail cap, upper planking, a painted wale, lower planking, then the turn of the bilge down to the keel
        g.quad([a[0], a[2] + 0.34, s * a[1]], [b[0], b[2] + 0.34, s * b[1]], [b[0], b[2], s * b[1]], [a[0], a[2], s * a[1]], trim);
        g.quad([a[0], a[2], s * a[1]], [b[0], b[2], s * b[1]], [b[0], b[2] - 0.45, s * b[1] * 1.02], [a[0], a[2] - 0.45, s * a[1] * 1.02], i % 2 ? wood : plank);
        g.paint = 1; g.quad([a[0], a[2] - 0.45, s * a[1] * 1.02], [b[0], b[2] - 0.45, s * b[1] * 1.02], [b[0], b[2] - 0.72, s * b[1] * 1.0], [a[0], a[2] - 0.72, s * a[1] * 1.0], '#c9c9c9'); g.paint = 0;
        g.quad([a[0], a[2] - 0.72, s * a[1]], [b[0], b[2] - 0.72, s * b[1]], [b[0], 0.0, s * b[1] * 0.82], [a[0], 0.0, s * a[1] * 0.82], i % 2 ? plank : dark);
        g.quad([a[0], 0.0, s * a[1] * 0.82], [b[0], 0.0, s * b[1] * 0.82], [b[0], -0.95, s * b[1] * 0.2], [a[0], -0.95, s * a[1] * 0.2], dark);
      }
      g.quad([a[0], a[2] - 0.06, a[1]], [b[0], b[2] - 0.06, b[1]], [b[0], b[2] - 0.06, -b[1]], [a[0], a[2] - 0.06, -a[1]], i % 2 ? deck : deck2);
    }
    const s0 = st[0];
    g.quad([s0[0], s0[2] + 0.34, s0[1]], [s0[0], s0[2] + 0.34, -s0[1]], [s0[0], -0.95, -s0[1] * 0.2], [s0[0], -0.95, s0[1] * 0.2], plank);
    for (const s of [-0.5, 0, 0.5]) g.box(s0[0] - 0.03, 1.05, s * s0[1] * 1.1, 0.06, 0.4, 0.34, '#ffd98a');      // stern lights
    g.box(s0[0] - 0.25, -0.2, 0, 0.5, 1.5, 0.12, dark);                                                         // rudder
    if (castle) {
      g.box(-L * 0.39, 2.25, 0, L * 0.2, 1.15, B * 1.55, wood, 1, 1, deck);
      for (const s of [1, -1]) g.box(-L * 0.39, 2.35, s * B * 0.79, L * 0.13, 0.34, 0.05, '#ffd98a');
      g.box(-L * 0.39, 3.0, 0, L * 0.21, 0.3, B * 1.62, trim);
      g.cyl(-L * 0.5, 2.9, 0, 0.05, 1.0, 4, iron); g.box(-L * 0.5, 4.05, 0, 0.3, 0.36, 0.3, '#ffe9a6');           // stern lantern
    }
    g.box(L * 0.02, 1.24, 0, 1.1, 0.3, 0.9, dark, 0.9, 0.9, '#2a1a10');                                          // deck hatch
    for (const s of [1, -1]) {
      for (const cx of [-0.3, -0.18, -0.02, 0.12, 0.26]) g.box(cx * L, 0.62, s * B * 0.985, 0.42, 0.34, 0.08, '#120c08');   // gun ports
      for (let i = 0; i < 7; i++) { const cx = -0.36 + i * 0.105; g.box(cx * L, 1.52, s * B * (0.98 - Math.abs(cx) * 0.75), 0.09, 0.5, 0.09, dark); }   // rail posts
    }
    g.box(-L * 0.3, 1.5, 0, 0.16, 0.9, 0.16, dark); g.cyl(-L * 0.3, 1.85, 0, 0.4, 0.1, 8, trim);                 // the wheel
    g.box(L * 0.3, 1.3, 0, 0.5, 0.36, 0.7, plank); g.rodZ(L * 0.3, 1.55, 0, 0.13, 1.5, 5, dark);                 // windlass
    for (const q of [[-0.06, 0.5], [0.16, -0.45], [-0.2, -0.3]]) g.cyl(q[0] * L, 1.1, q[1] * B, 0.3, 0.55, 6, '#6a4526', 0.26, '#4a2f1a');   // casks
    g.rod(L * 0.6, 1.95, 0, 0.1, L * 0.3, 4, dark, 0.05);                                                         // bowsprit
    const guns = castle ? [-0.24, -0.08, 0.08, 0.22] : [-0.14, 0.1];
    for (const cx of guns) for (const s of [1, -1]) { g.rodZ(cx * L, 1.36, s * B * 0.96, 0.19, 1.05, 5, iron); g.box(cx * L, 1.2, s * B * 0.62, 0.5, 0.28, 0.5, plank); }
    const mh = 7.8 + (masts > 1 ? 1.6 : 0);
    const sail = (mx, y0, y1, sw, bow, shade) => {
      // a billowing square sail: three strips across, two down, the middle pushed forward
      const col = [-sw, -sw * 0.36, sw * 0.36, sw], px = [0.2, bow, bow, 0.2], ym = (y0 + y1) / 2;
      for (let k = 0; k < 3; k++) {
        g.quad([mx + px[k] * 0.45, y1, col[k] * 0.94], [mx + px[k + 1] * 0.45, y1, col[k + 1] * 0.94], [mx + px[k + 1] + 0.18, ym, col[k + 1]], [mx + px[k] + 0.18, ym, col[k]], k === 1 ? shade[1] : shade[0]);
        g.quad([mx + px[k] + 0.18, ym, col[k]], [mx + px[k + 1] + 0.18, ym, col[k + 1]], [mx + px[k + 1] * 0.55, y0, col[k + 1] * 0.97], [mx + px[k] * 0.55, y0, col[k] * 0.97], k === 1 ? shade[3] : shade[2]);
      }
    };
    const mast = (mx, h, sw) => {
      g.cyl(mx, 0.9, 0, 0.19, h, 6, dark, 0.1);
      g.rodZ(mx + 0.1, 0.9 + h * 0.5, 0, 0.1, sw * 2.15, 4, rope); g.rodZ(mx + 0.1, 0.9 + h * 0.86, 0, 0.08, sw * 1.5, 4, rope);
      g.cyl(mx, 0.9 + h * 0.54, 0, 0.42, 0.28, 6, plank, 0.5);                                                    // fighting top
      for (const s of [1, -1]) for (const dx of [-0.9, 0.7]) {                                                     // shrouds
        const x0 = mx + dx, z0 = s * B * 0.92, y0 = 1.4, x1 = mx, z1 = s * 0.2, y1 = 0.9 + h * 0.54;
        g.quad([x0 - 0.04, y0, z0], [x0 + 0.04, y0, z0], [x1 + 0.04, y1, z1], [x1 - 0.04, y1, z1], rope);
      }
      g.paint = 1;
      sail(mx, 2.7, 0.9 + h * 0.5, sw, 0.95, ['#f2f2f2', '#e0e0e0', '#d6d6d6', '#c6c6c6']);
      sail(mx, 0.9 + h * 0.56, 0.9 + h * 0.86, sw * 0.7, 0.6, ['#eaeaea', '#dadada', '#d0d0d0', '#c0c0c0']);
      g.tri([mx, 0.9 + h, 0], [mx - 1.7, 0.9 + h - 0.3, 0.12], [mx, 0.9 + h - 0.75, 0], '#ffffff');
      g.paint = 0;
    };
    if (masts > 1) { mast(L * 0.21, mh * 0.86, B * 1.35); mast(-L * 0.15, mh, B * 1.6); }
    else mast(L * 0.04, mh, B * 1.55);
    // jib between the foremast and the bowsprit
    const fx_ = masts > 1 ? L * 0.21 : L * 0.04, fh = masts > 1 ? mh * 0.86 : mh;
    g.paint = 1; g.tri([fx_ + 0.3, 0.9 + fh * 0.8, 0], [L * 0.72, 2.0, 0], [fx_ + 0.9, 2.5, 0.5], '#e6e6e6'); g.paint = 0;
  }
  function buildMeshes() {
    M = {};
    let g = G3.geo(); g.jit = 0.05; shipGeo(g, 9.6, 1.9, 1, false); M.sloop = g.build();
    g = G3.geo(); g.jit = 0.05; shipGeo(g, 10.4, 2.1, 2, true); M.galleon = g.build();
    // shore fort: a coursed stone drum on a rock footing, battlements, a door, slits, and one long gun
    g = G3.geo(); g.jit = 0.1;
    const stone = ['#7b7f88', '#6c7079', '#868a93', '#73777f'];
    g.cyl(0, -1.2, 0, 4.1, 1.7, 9, '#55585f', 3.5, '#62656d');
    for (let r = 0; r < 5; r++) g.cyl(0, 0.5 + r * 0.9, 0, 3.1 - r * 0.08, 0.9, 12, stone[r % 4], 3.02 - r * 0.08, stone[(r + 1) % 4]);
    g.cyl(0, 5.0, 0, 3.25, 0.45, 12, '#8d9199', 3.25, '#5d6068');
    for (let i = 0; i < 12; i += 2) { const a = (i + 0.5) / 12 * TAU; g.at(Math.cos(a) * 2.85, 5.45, Math.sin(a) * 2.85, -a, 1); g.box(0, 0.42, 0, 0.75, 0.85, 1.15, '#9a9ea6'); }
    g.at(0, 0, 0, 0, 1);
    g.box(-3.0, 1.5, 0, 0.3, 2.0, 1.2, '#2c1c12'); g.box(-3.08, 2.65, 0, 0.3, 0.3, 1.5, '#8d9199');
    for (const a of [1.2, -1.2, 2.4, -2.4]) { g.at(Math.cos(a) * 2.98, 3.2, Math.sin(a) * 2.98, -a, 1); g.box(0, 0, 0, 0.2, 0.95, 0.26, '#15161b'); }
    g.at(0, 0, 0, 0, 1);
    g.cyl(0, 5.45, 0, 1.25, 0.9, 8, '#5d6068', 1.0, '#494c53');
    g.box(1.2, 5.75, 0, 1.5, 0.5, 1.2, '#4a2a17'); g.rod(2.7, 6.2, 0, 0.46, 3.9, 7, '#1f2128', 0.33); g.rod(4.55, 6.2, 0, 0.42, 0.3, 7, '#34363f');
    g.cyl(-1.0, 6.3, 0, 0.09, 3.6, 4, '#4a2a17');
    g.paint = 1; g.quad([-1.0, 9.9, 0], [-3.2, 9.55, 0.25], [-3.2, 8.5, 0.25], [-1.0, 8.6, 0], '#ffffff'); g.tri([-3.2, 9.55, 0.25], [-3.9, 9.0, 0.1], [-3.2, 8.5, 0.25], '#e4e4e4'); g.paint = 0;
    M.fort = g.build();
    g = G3.geo(); g.jit = 0.14;
    g.cyl(0, -1.2, 0, 4.1, 1.7, 9, '#55585f', 3.5, '#4b4e55');
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, r = 2.9, hgt = 0.6 + ((i * 7) % 5) * 0.55; g.at(Math.cos(a) * r, 0.5, Math.sin(a) * r, -a, 1); g.box(0, hgt / 2, 0, 0.8, hgt, 1.6, stone[i % 4], 0.85); }
    g.at(0, 0, 0, 0, 1);
    for (let i = 0; i < 8; i++) { const a = i * 2.4, r = 0.5 + (i % 4) * 0.55; g.box(Math.cos(a) * r, 0.75 + (i % 3) * 0.3, Math.sin(a) * r, 1.2, 0.8 + (i % 2) * 0.5, 1.0, i % 2 ? '#3f4148' : '#5d6068', 0.7); }
    g.cyl(0.4, 0.5, 0.3, 0.1, 5.4, 4, '#4a2a17');
    g.paint = 1; g.quad([0.4, 5.9, 0.3], [-2.0, 5.6, 0.5], [-2.0, 4.5, 0.5], [0.4, 4.6, 0.3], '#ffffff'); g.paint = 0;
    M.rubble = g.build();
    g = G3.geo(); g.ball(0, 0, 0, 0.55, '#1d1f27', 6); M.ball = g.build();
    g = G3.geo(); g.disc(0, 0, 0, 1, 10, '#000000'); M.shadow = g.build();
    g = G3.geo(); g.paint = 1; g.disc(0, 0, 0, 1, 20, '#ffffff', 0.8); M.ring = g.build();
    g = G3.geo(); g.jit = 0.05;
    g.box(0, 0.55, 0, 2.2, 1.3, 1.5, '#8a5a2e'); g.box(0, 1.35, 0, 2.3, 0.5, 1.6, '#a66f38', 0.9, 0.7);
    g.box(0, 0.6, 0, 0.34, 1.5, 1.62, '#ffd166'); g.box(0, 0.95, 0.78, 0.5, 0.5, 0.1, '#ffe9a6');
    M.chest = g.build();
    g = G3.geo(); g.jit = 0.05;
    g.box(0, 0.6, 0, 1.7, 1.5, 1.7, '#d9d2c0'); g.box(0, 0.6, 0, 1.76, 0.42, 0.42, '#e23d4f'); g.box(0, 0.6, 0, 0.42, 1.56, 0.42, '#e23d4f'); g.box(0, 0.6, 0, 0.42, 0.42, 1.76, '#e23d4f');
    M.repair = g.build();
    g = G3.geo(); g.jit = 0.05;
    g.cyl(0, -0.2, 0, 0.9, 1.9, 7, '#7a4a2a', 0.9, '#5c351d'); g.cyl(0, 0.2, 0, 0.96, 0.2, 7, '#2b2d36'); g.cyl(0, 1.1, 0, 0.96, 0.2, 7, '#2b2d36');
    g.paint = 1; g.cyl(0, 1.7, 0, 0.22, 0.5, 4, '#ffffff'); g.paint = 0;
    M.keg = g.build();
    g = G3.geo(); g.jit = 0.05;
    g.box(0, 0.45, 0, 2.0, 1.1, 1.6, '#3a3f52'); g.rod(0.2, 1.45, 0, 0.42, 2.6, 6, '#ffb347', 0.3); g.box(-0.5, 1.1, 0, 0.9, 0.3, 1.0, '#5c351d');
    M.powder = g.build();
    g = G3.geo(); g.jit = 0.06;
    g.ball(0, 0.3, 0, 1.25, '#32353f', 7);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.cyl(Math.cos(a) * 1.1, 0.3, Math.sin(a) * 1.1, 0.2, 0.01, 4, '#c0392b'); g.box(Math.cos(a) * 1.45, 0.3, Math.sin(a) * 1.45, 0.5, 0.3, 0.3, '#c0392b'); }
    g.cyl(0, 1.4, 0, 0.22, 0.6, 4, '#c0392b', 0);
    M.mine = g.build();
    // a weapon crate: slatted box with a painted band (tinted with the weapon's colour) riding on a float
    g = G3.geo(); g.jit = 0.04;
    g.cyl(0, -0.35, 0, 1.5, 0.5, 8, '#3d2a1b', 1.3, '#59402a');
    g.box(0, 0.9, 0, 1.9, 1.7, 1.9, '#6a4a2c'); g.box(0, 0.9, 0, 1.96, 0.12, 1.96, '#3d2a1b'); g.box(0, 1.5, 0, 1.96, 0.12, 1.96, '#3d2a1b'); g.box(0, 0.3, 0, 1.96, 0.12, 1.96, '#3d2a1b');
    for (const s of [1, -1]) { g.box(s * 0.98, 0.9, 0, 0.1, 1.76, 0.3, '#2a2c35'); g.box(0, 0.9, s * 0.98, 0.3, 1.76, 0.1, '#2a2c35'); }
    g.paint = 1; g.box(0, 1.85, 0, 1.5, 0.22, 1.5, '#ffffff'); g.box(0, 2.25, 0, 0.5, 0.6, 0.5, '#ffffff', 0.6); g.paint = 0;
    M.crate = g.build();
    g = G3.geo(); g.jit = 0.02;
    g.rod(0, 0, 0, 0.24, 1.7, 6, '#d8d8e0'); g.rod(1.1, 0, 0, 0.24, 0.5, 6, '#c0392b', 0.03);
    g.box(-0.8, 0, 0, 0.4, 0.05, 0.9, '#8d2a22'); g.box(-0.8, 0, 0, 0.4, 0.9, 0.05, '#8d2a22');
    M.rocket = g.build();
    g = G3.geo(); g.jit = 0.03;
    g.cyl(0, -0.4, 0, 0.75, 1.3, 8, '#2f6f66', 0.75, '#3f8f84'); g.cyl(0, -0.1, 0, 0.8, 0.14, 8, '#1f2128'); g.cyl(0, 0.55, 0, 0.8, 0.14, 8, '#1f2128');
    M.cask = g.build();
    g = G3.geo(); g.jit = 0.04;
    g.cyl(0, -0.3, 0, 1.3, 1.2, 8, '#d94a3d', 1.0, '#f2f2f2'); g.cyl(0, 0.9, 0, 0.22, 4.4, 5, '#f2f2f2');
    g.ball(0, 5.6, 0, 0.7, '#ffe9a6', 6);
    M.beacon = g.build();
    // the sea: a grid that follows the camera, lifted into swells by the vertex shader
    g = G3.geo(); g.paint = 1; g.jit = 0.03;
    const WS = 4.5, WN = 40;
    for (let j = -WN; j < WN; j++) for (let i = -WN; i < WN; i++) {
      const x = i * WS, z = j * WS;
      if ((i + j) & 1) { g.tri([x, 0, z], [x + WS, 0, z], [x + WS, 0, z + WS], '#ffffff'); g.tri([x, 0, z], [x + WS, 0, z + WS], [x, 0, z + WS], '#f6f6f6'); }
      else { g.tri([x, 0, z], [x + WS, 0, z], [x, 0, z + WS], '#ffffff'); g.tri([x + WS, 0, z], [x + WS, 0, z + WS], [x, 0, z + WS], '#f6f6f6'); }
    }
    M.water = g.build();
    M.terrain = null; M.props = null; M.hmap = null;
  }

  function create() {
    if (G3.ok && !M) buildMeshes();
    const pops = [], banner = new AG.Banner(), parts = new AG.Particles3(520);
    parts.puffs = true;
    const hg = new Float32Array(NC * NC), nav = new Uint8Array(N * N);
    const fieldP = new Int16Array(N * N), fieldT = new Int16Array(N * N), queue = new Int32Array(N * N);
    const g = {
      score: 0, over: false, voyage: 0, lives: 3, t: 0, phase: 'sail', phaseT: 0, theme: THEMES[0], seed: randi(1, 99999),
      foes: [], forts: [], shots: [], picks: [], mines: [], kegs: [], rockets: [], whirls: [], radial: { open: false, k: 0, sel: -1 }, hintT: 0, sunk: 0, taken: 0, gold: 0, exit: null, exitOpen: false, fieldT: 0, mini: null,
      p: { x: 0, z: 0, a: -Math.PI / 2, speed: 0, hp: HULL, inv: 2, cool: 0, level: 1, w: 0, ammo: [0, 0, 0, 0, 0, 0], volley: 0, volleyT: 0, flameT: 0, kegs: 2, kegCool: 0, bumpT: 0, turn: 0, bob: 0, dead: false, sx: 0, sz: 0, wake: 0 },
      camX: 0, camZ: 0
    };
    const p = g.p;
    const PT = { x: 0, y: 0, s: 0, vis: false }, eye = [0, 0, 0], tgt = [0, 0, 0];

    /* ---------- the bay ---------- */
    const tl = v => clamp(Math.floor(v / TILE), 0, N - 1);
    function hAt(x, z) {
      const fx_ = clamp(x / TILE, 0, N - 0.001), fz = clamp(z / TILE, 0, N - 0.001), i = Math.floor(fx_), j = Math.floor(fz), u = fx_ - i, v = fz - j;
      const a = hg[j * NC + i], b = hg[j * NC + i + 1], c = hg[(j + 1) * NC + i], d = hg[(j + 1) * NC + i + 1];
      return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
    }
    function bfs(field, ti, tj) {
      field.fill(30000);
      if (!nav[tj * N + ti]) {
        // start from the nearest open water instead
        let best = 1e9, bi = ti, bj = tj;
        for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const i = ti + di, j = tj + dj; if (i >= 0 && j >= 0 && i < N && j < N && nav[j * N + i] && di * di + dj * dj < best) { best = di * di + dj * dj; bi = i; bj = j; } }
        ti = bi; tj = bj;
        if (!nav[tj * N + ti]) return;
      }
      let head = 0, tail = 0;
      field[tj * N + ti] = 0; queue[tail++] = tj * N + ti;
      while (head < tail) {
        const k = queue[head++], i = k % N, j = (k - i) / N, d = field[k] + 1;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = i + di, nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
          const nk = nj * N + ni;
          if (!nav[nk] || field[nk] <= d) continue;
          if (di && dj && (!nav[j * N + ni] || !nav[nj * N + i])) continue;
          field[nk] = d; queue[tail++] = nk;
        }
      }
    }
    /* heading that leads downhill through a distance field; false when there is no way */
    function flow(field, x, z, o) {
      const ti = tl(x), tj = tl(z);
      let best = nav[tj * N + ti] ? field[tj * N + ti] : 30001, bi = ti, bj = tj;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ni = ti + di, nj = tj + dj;
        if (ni < 0 || nj < 0 || ni >= N || nj >= N || !nav[nj * N + ni]) continue;
        if (di && dj && (!nav[tj * N + ni] || !nav[nj * N + ti])) continue;
        if (field[nj * N + ni] < best) { best = field[nj * N + ni]; bi = ni; bj = nj; }
      }
      if (best >= 30000) return false;
      o.a = Math.atan2((bj + 0.5) * TILE - z, (bi + 0.5) * TILE - x); o.d = best;
      return bi !== ti || bj !== tj;
    }

    function buildBay() {
      const R = AG.u.rng(g.seed + g.voyage * 7919), v = g.voyage;
      const si = N >> 1, sj = N - 5;
      for (let tries = 0; tries < 6; tries++) {
        hg.fill(-3);
        const count = 11 + Math.min(6, v);
        for (let n = 0; n < count; n++) {
          const cx = 5 + R() * (N - 10), cz = 5 + R() * (N - 15), rad = 2.2 + R() * 3, peak = 2.6 + R() * 4.6, ph = R() * TAU, lobes = 2 + Math.floor(R() * 3);
          if (Math.hypot(cx - si, cz - sj) < rad + 7) continue;
          for (let j = Math.max(0, Math.floor(cz - rad * 1.6)); j <= Math.min(N, Math.ceil(cz + rad * 1.6)); j++)
            for (let i = Math.max(0, Math.floor(cx - rad * 1.6)); i <= Math.min(N, Math.ceil(cx + rad * 1.6)); i++) {
              const dx = i - cx, dz = j - cz, d = Math.hypot(dx, dz) / (rad * (1 + 0.22 * Math.sin(Math.atan2(dz, dx) * lobes + ph)));
              if (d < 1.3) { const h = peak * (1 - d * d); if (h > hg[j * NC + i]) hg[j * NC + i] = h; }
            }
        }
        for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
          const e = Math.min(i, j, N - i, N - j), k = j * NC + i;
          if (e < 1.5) hg[k] = Math.max(hg[k], 6 + R() * 6); else if (e < 2.5) hg[k] = Math.max(hg[k], 1.5 + R() * 3.5);
          else if (hg[k] > 0.3) hg[k] += (R() - 0.5) * 0.7;
        }
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++)
          nav[j * N + i] = Math.max(hg[j * NC + i], hg[j * NC + i + 1], hg[(j + 1) * NC + i], hg[(j + 1) * NC + i + 1]) < LIM ? 1 : 0;
        bfs(fieldT, si, sj);
        // only water the ship can actually reach counts
        let open = 0;
        for (let k = 0; k < N * N; k++) { if (fieldT[k] >= 30000) nav[k] = 0; else open++; }
        if (open > N * N * 0.42) break;
      }
      // furthest reachable water from the start holds the beacon
      let far = 0, fk = sj * N + si;
      for (let k = 0; k < N * N; k++) if (nav[k] && fieldT[k] > far) { far = fieldT[k]; fk = k; }
      g.exit = { x: (fk % N + 0.5) * TILE, z: (Math.floor(fk / N) + 0.5) * TILE };
      const spawnDist = fieldT.slice();
      const waterSpots = (minD) => { const out = []; for (let k = 0; k < N * N; k++) if (nav[k] && spawnDist[k] >= minD) out.push(k); return out; };
      const takeSpot = (list) => { const k = list.splice(Math.floor(R() * list.length), 1)[0]; return { x: (k % N + 0.5) * TILE, z: (Math.floor(k / N) + 0.5) * TILE }; };

      // forts: on low ground beside open water, spread out
      g.forts.length = 0;
      const cand = [];
      for (let j = 3; j < N - 3; j++) for (let i = 3; i < N - 3; i++) {
        const h = hAt((i + 0.5) * TILE, (j + 0.5) * TILE);
        if (h < 0.9 || h > 4.6) continue;
        let near = -1;
        for (let dj = -2; dj <= 2 && near < 0; dj++) for (let di = -2; di <= 2; di++) { const k = (j + dj) * N + i + di; if (nav[k] && spawnDist[k] > 11) { near = k; break; } }
        if (near >= 0) cand.push({ i, j, near });
      }
      const want = Math.min(6, 2 + v);
      for (let n = 0; n < 400 && g.forts.length < want && cand.length; n++) {
        const c = cand[Math.floor(R() * cand.length)], x = (c.i + 0.5) * TILE, z = (c.j + 0.5) * TILE;
        if (g.forts.some(f => Math.hypot(f.x - x, f.z - z) < 85 - n * 0.15)) continue;
        g.forts.push({ x, z, y: hAt(x, z) - 0.3, vy: 0, hp: 4 + Math.min(4, v), max: 4 + Math.min(4, v), a: 0, cool: 2 + R() * 2, alive: true, hitT: 0, near: c.near, r: 3.4, smoke: 0 });
      }
      // enemy ships, mines and plunder
      g.foes.length = 0; g.mines.length = 0; g.picks.length = 0; g.shots.length = 0; g.kegs.length = 0; g.rockets.length = 0; g.whirls.length = 0; g.huntT = 26;
      const spots = waterSpots(9);
      const addFoe = (kind, at) => {
        const K = KINDS[kind];
        g.foes.push({ kind, K, x: at.x, z: at.z, a: R() * TAU, speed: 0, hp: K.hp + (kind === 'sloop' ? (v >= 3 ? 1 : 0) : Math.floor(v / 2)), max: K.hp + (kind === 'sloop' ? (v >= 3 ? 1 : 0) : Math.floor(v / 2)), cool: 1 + R() * 2, side: R() < 0.5 ? 1 : -1, awake: false, hitT: 0, sink: 0, ph: R() * TAU, turn: 0, stuck: 0 });
      };
      for (let n = 0; n < Math.min(10, 3 + v) && spots.length; n++) addFoe('sloop', takeSpot(spots));
      for (let n = 0; n < Math.min(4, v - 1) && spots.length; n++) addFoe('galleon', takeSpot(spots));
      if (v % 3 === 0) addFoe('boss', { x: g.exit.x, z: g.exit.z });
      for (let n = 0; n < Math.min(18, 2 + v * 3) && spots.length; n++) { const s = takeSpot(spots); g.mines.push({ x: s.x + (R() - 0.5) * 5, z: s.z + (R() - 0.5) * 5, ph: R() * TAU }); }
      const loot = waterSpots(4);
      const addPick = (kind) => { if (!loot.length) return; const s = takeSpot(loot); g.picks.push({ kind, x: s.x, z: s.z, ph: R() * TAU, t: 0 }); };
      for (let n = 0; n < 8; n++) addPick('chest');
      addPick('repair'); addPick('repair'); addPick('powder'); addPick('keg');
      // weapon crates: the deeper the voyage, the more of the armoury turns up
      const kinds = v === 1 ? [1, 2] : v === 2 ? [1, 2, 3, 4] : [1, 2, 3, 4, 5];
      for (let n = 0; n < 3 + Math.min(3, v); n++) { if (!loot.length) break; const sp = takeSpot(loot); g.picks.push({ kind: 'arm', arm: n < kinds.length ? kinds[n] : kinds[Math.floor(R() * kinds.length)], x: sp.x, z: sp.z, ph: R() * TAU, t: 0 }); }

      p.x = (si + 0.5) * TILE; p.z = (sj + 0.5) * TILE; p.sx = p.x; p.sz = p.z; p.a = -Math.PI / 2; p.speed = 0; p.inv = 2.5;
      g.camX = p.x; g.camZ = p.z; g.exitOpen = false; g.fieldT = 0;
      g.theme = THEMES[(v - 1) % THEMES.length];
      buildTerrain(R);
    }

    function landCol(h) {
      return h < -1.6 ? '#0c3a40' : h < -0.25 ? '#a8996a' : h < 0.9 ? '#b9a877' : h < 3 ? '#3f7a38' : h < 5.4 ? '#2f6435' : h < 8 ? '#6a6e77' : '#7e828b';
    }
    /* the bay as it is drawn: the playable height grid with wandering shores, rolling ground and deeper basins.
       Ships still run aground on hAt; this only shapes what is seen. */
    let vseed = 1;
    const vn = (x, z, k) => {
      const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
      const hsh = (p, q) => { let n = Math.imul(p * 374761393 + q * 668265263 + (vseed + k) * 982451653, 1274126177); n ^= n >>> 13; n = Math.imul(n, 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
      return (hsh(i, j) * (1 - a) + hsh(i + 1, j) * a) * (1 - b) + (hsh(i, j + 1) * (1 - a) + hsh(i + 1, j + 1) * a) * b;
    };
    function hView(x, z) {
      const wx = x + (vn(x * 0.075, z * 0.075, 1) - 0.5) * 4.4, wz = z + (vn(x * 0.075 + 40, z * 0.075 + 40, 2) - 0.5) * 4.4;
      let h = hAt(clamp(wx, 0, SIZE - 0.01), clamp(wz, 0, SIZE - 0.01));
      if (h > 0.5) h += (vn(x * 0.12, z * 0.12, 3) + vn(x * 0.3, z * 0.3, 4) * 0.5 - 0.75) * Math.min(2.6, (h - 0.5) * 0.9);
      else if (h < -1.3) h -= clamp((-1.3 - h) / 1.2, 0, 1) * (0.2 + Math.pow(vn(x * 0.028, z * 0.028, 5), 1.6) * 5 + vn(x * 0.11, z * 0.11, 6) * 0.9);
      return h;
    }
    const TS = 5, TN = N * TS + 1, TCELL = TILE / TS;
    function buildTerrain(R) {
      vseed = (g.seed + g.voyage * 131) | 0;
      // 2D chart for the corner map
      g.mini = gfx.layer(N * 5, N * 5, (c) => {
        c.fillStyle = g.theme.map; c.fillRect(0, 0, N * 5, N * 5);
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const h = hAt((i + 0.5) * TILE, (j + 0.5) * TILE);
          if (h > -0.3) { c.fillStyle = h < 0.9 ? '#c9b983' : h < 5.4 ? '#3f8340' : '#7c818b'; c.fillRect(i * 5, j * 5, 5, 5); }
        }
      });
      if (!G3.ok) return;
      // the height map the ground and the sea are shaded from
      const hm = new Float32Array(TN * TN);
      for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) hm[j * TN + i] = hView(i * TCELL, j * TCELL);
      M.hmap = G3.texture(TN, TN, hm, M.hmap);
      const hv = (x, z) => {
        const fx_ = clamp(x / TCELL, 0, TN - 1.001), fz = clamp(z / TCELL, 0, TN - 1.001), i = Math.floor(fx_), j = Math.floor(fz), u = fx_ - i, v = fz - j, k = j * TN + i;
        return (hm[k] + (hm[k + 1] - hm[k]) * u) * (1 - v) + (hm[k + TN] + (hm[k + TN + 1] - hm[k + TN]) * u) * v;
      };
      g.hv = hv;
      const t = G3.geo();
      const S = 3, HN = N * S, cs = TILE / S, hh = new Float32Array((HN + 1) * (HN + 1));
      for (let j = 0; j <= HN; j++) for (let i = 0; i <= HN; i++) hh[j * (HN + 1) + i] = hv(i * cs, j * cs);
      for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
        const h00 = hh[j * (HN + 1) + i], h10 = hh[j * (HN + 1) + i + 1], h01 = hh[(j + 1) * (HN + 1) + i], h11 = hh[(j + 1) * (HN + 1) + i + 1];
        const x = i * cs, z = j * cs, a = [x, h00, z], b = [x + cs, h10, z], c = [x + cs, h11, z + cs], d = [x, h01, z + cs];
        if ((i + j) & 1) { t.tri(a, b, c, landCol((h00 + h10 + h11) / 3)); t.tri(a, c, d, landCol((h00 + h11 + h01) / 3)); }
        else { t.tri(a, b, d, landCol((h00 + h10 + h01) / 3)); t.tri(b, c, d, landCol((h10 + h11 + h01) / 3)); }
      }
      M.terrain = t.build(M.terrain);
      // what stands on it: palms, broadleaf trees, boulders, huts, and wrecks lying in the deeper water
      const q = G3.geo(); q.jit = 0.1;
      for (let n = 0; n < 900; n++) {
        const x = (2 + R() * (N - 4)) * TILE, z = (2 + R() * (N - 4)) * TILE, h = hv(x, z), roll = R();
        if (h > 0.7 && h < 2.6 && roll < 0.55) {
          const th = 3.4 + R() * 2.6, lean = (R() - 0.5) * 1.4;
          q.at(x, h - 0.2, z, R() * TAU, 0.8 + R() * 0.5);
          for (let k = 0; k < 3; k++) { const y0 = th * k / 3, y1 = th * (k + 1) / 3, l0 = lean * (k / 3) * (k / 3), l1 = lean * ((k + 1) / 3) * ((k + 1) / 3); q.quad([l0 - 0.2, y0, 0], [l0 + 0.2, y0, 0], [l1 + 0.15, y1, 0], [l1 - 0.15, y1, 0], k % 2 ? '#6b5230' : '#7a5f38'); q.quad([l0, y0, -0.2], [l0, y0, 0.2], [l1, y1, 0.15], [l1, y1, -0.15], '#5c4628'); }
          for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + 0.3, r = 2.5, c0 = Math.cos(a), s0 = Math.sin(a), c1 = Math.cos(a + 0.42), s1 = Math.sin(a + 0.42); q.tri([lean, th, 0], [lean + c0 * r * 0.55, th + 0.35, s0 * r * 0.55], [lean + c1 * r * 0.55, th + 0.2, s1 * r * 0.55], k % 2 ? '#2a7a3a' : '#33903f'); q.tri([lean + c0 * r * 0.55, th + 0.35, s0 * r * 0.55], [lean + c0 * r, th - 0.9, s0 * r], [lean + c1 * r * 0.55, th + 0.2, s1 * r * 0.55], k % 2 ? '#226a31' : '#2b7f38'); }
          q.at(0, 0, 0, 0, 1);
        } else if (h > 1.6 && h < 5.2 && roll < 0.7) {
          const sc = 0.9 + R() * 0.9;
          q.at(x, h - 0.2, z, R() * TAU, sc);
          q.cyl(0, 0, 0, 0.28, 1.6, 5, '#4d3a22', 0.2);
          q.ball(0, 2.5, 0, 1.7, R() < 0.5 ? '#1f5a2c' : '#276b30', 6, 1.3); q.ball(0.9, 2.0, 0.5, 1.1, '#2d7636', 5, 0.9); q.ball(-0.7, 2.1, -0.6, 1.0, '#1b4f27', 5, 0.8);
          q.at(0, 0, 0, 0, 1);
        } else if (h > -1.6 && h < 0.3 && roll < 0.3) {
          q.at(x, h - 0.5, z, R() * TAU, 0.8 + R() * 1.5); q.box(0, 0.7, 0, 1.8, 1.6, 1.5, '#5d6068', 0.55, 0.6, '#6f737b'); q.box(1.1, 0.4, 0.5, 1.0, 0.9, 0.9, '#4b4e55', 0.6); q.at(0, 0, 0, 0, 1);
        } else if (h > 1 && h < 2.4 && roll < 0.06) {
          q.at(x, h - 0.2, z, R() * TAU, 1); q.box(0, 0.9, 0, 2.6, 1.8, 2.2, '#b99c72'); q.box(0, 2.4, 0, 3.3, 1.3, 2.9, '#8f4433', 0.1, 0.92); q.box(1.32, 0.7, 0, 0.06, 1.2, 0.7, '#2c1c12'); q.at(0, 0, 0, 0, 1);
        } else if (h < -3.4 && roll < 0.035) {
          // a wreck on the seabed, heeled over
          q.at(x, h + 0.5, z, R() * TAU, 1.1 + R() * 0.5);
          q.box(0, 0.3, 0, 8, 1.4, 2.6, '#2e2118', 0.7, 0.5, '#3a2a1e'); q.box(-3.2, 1.1, 0, 1.6, 1.0, 2.2, '#32241a');
          q.quad([0.5, 0.9, 0], [0.8, 0.9, 0], [3.4, 3.2, 1.6], [3.1, 3.2, 1.6], '#241a12'); q.at(0, 0, 0, 0, 1);
        }
      }
      M.props = q.build(M.props);
    }

    /* ---------- helpers ---------- */
    function addScore(n, x, z, label, col) { g.score += n; if (x !== undefined) pops.push({ x, y: 3, z, str: (label ? label + ' ' : '') + '+' + AG.u.fmt(n), color: col || '#fff', t: 0 }); if (pops.length > 30) pops.shift(); }
    function splash(x, z, big) {
      parts.burst(x, 0.3, z, g.theme.spray, big ? 22 : 12, big ? 13 : 9, { up: 1.3, life: 0.8, size: big ? 0.7 : 0.5, g: -26 });
      parts.add({ x, y: 0.3, z, color: g.theme.spray, life: 0.7, size: 0.8, grow: big ? 7 : 4, alpha: 0.3, drag: 0 });
    }
    function boom(x, y, z, big) {
      parts.burst(x, y, z, '#ffb347', big ? 26 : 14, big ? 18 : 12, { colors: ['#ffd166', '#ff7a3d', '#fff1c1'], life: 0.55, size: big ? 0.9 : 0.6, add: true, g: -8 });
      for (let i = 0; i < (big ? 9 : 4); i++) parts.add({ x: x + rand(-1.5, 1.5), y: y + rand(0, 1.5), z: z + rand(-1.5, 1.5), vx: rand(-2, 2), vy: rand(3, 7), vz: rand(-2, 2), color: '#3a3a44', life: rand(0.8, 1.5), size: 0.8, grow: 1.6, alpha: 0.55, drag: 1 });
      parts.burst(x, y, z, '#5c351d', big ? 12 : 5, 14, { up: 1.2, life: 0.9, size: 0.3, g: -30 });
    }
    function lob(x, y, z, tx, tz, mine, dmg, speed, ty) {
      const d = Math.hypot(tx - x, tz - z), t = clamp(d / speed, 0.4, 1.9);
      g.shots.push({ x, y, z, vx: (tx - x) / t, vz: (tz - z) / t, vy: ((ty || 0.4) - y) / t + GRAV * t / 2, mine, dmg, tx, tz, t: 0, life: t });
    }
    /* where the guns point: the nearest thing worth shooting within reach, led by its motion; dead ahead otherwise */
    const AIM = { best: null, tx: 0, tz: 0, ty: 1, a: 0, d: 0 };
    function aimAt(reach, lead) {
      let best = null, bd = reach, bvx = 0, bvz = 0, ty = 1;
      for (const e of g.foes) { if (e.sink) continue; const d = Math.hypot(e.x - p.x, e.z - p.z) - e.K.r; if (d < bd) { bd = d; best = e; bvx = Math.cos(e.a) * e.speed; bvz = Math.sin(e.a) * e.speed; } }
      for (const f of g.forts) { if (!f.alive) continue; const d = Math.hypot(f.x - p.x, f.z - p.z) - 2; if (d < bd) { bd = d; best = f; bvx = bvz = 0; ty = f.y + 3.2; } }
      for (const mn of g.mines) { if (mn.dead) continue; const d = Math.hypot(mn.x - p.x, mn.z - p.z) + 14; if (d < bd && d < 34) { bd = d; best = mn; bvx = bvz = 0; ty = 0.6; } }
      if (best) { const t = clamp(Math.hypot(best.x - p.x, best.z - p.z) / lead, 0.4, 2.6); AIM.tx = best.x + bvx * t * 0.9; AIM.tz = best.z + bvz * t * 0.9; }
      else { AIM.tx = p.x + Math.cos(p.a) * Math.min(30, reach); AIM.tz = p.z + Math.sin(p.a) * Math.min(30, reach); }
      AIM.best = best; AIM.ty = ty; AIM.a = Math.atan2(AIM.tz - p.z, AIM.tx - p.x); AIM.d = Math.hypot(AIM.tx - p.x, AIM.tz - p.z);
    }
    function spend(n) {
      p.ammo[p.w] -= n;
      if (p.ammo[p.w] <= 0) { p.ammo[p.w] = 0; pops.push({ x: p.x, y: 6, z: p.z, str: ARMS[p.w].name + ' SPENT', color: '#fff', t: 0 }); p.w = 0; sfx.tick(260); }
    }
    /* push a ship off the land; true when it touched */
    function shore(o, r) {
      let hit = false;
      for (let n = 0; n < 2; n++) {
        const bx = o.x + Math.cos(o.a) * r * 0.75, bz = o.z + Math.sin(o.a) * r * 0.75;
        const hc = hAt(o.x, o.z), hb = hAt(bx, bz), x = hb > hc ? bx : o.x, z = hb > hc ? bz : o.z, h = Math.max(hc, hb);
        if (h <= LIM) break;
        const gx = hAt(x + 1.5, z) - hAt(x - 1.5, z), gz = hAt(x, z + 1.5) - hAt(x, z - 1.5), l = Math.hypot(gx, gz) || 1, k = Math.min(2.5, (h - LIM) * 1.6 + 0.25);
        o.x -= gx / l * k; o.z -= gz / l * k; hit = true;
      }
      o.x = clamp(o.x, 12, SIZE - 12); o.z = clamp(o.z, 12, SIZE - 12);
      return hit;
    }
    function turnTo(o, target, rate, dt) {
      let d = target - o.a; d = Math.atan2(Math.sin(d), Math.cos(d));
      const step = clamp(d, -rate * dt, rate * dt);
      o.a += step; o.turn = damp(o.turn, clamp(d * 2, -1, 1), 5, dt);
      return d;
    }

    function hurtPlayer(n, x, z) {
      if (p.inv > 0 || p.dead || g.phase !== 'sail') return;
      p.hp -= n; p.inv = 1.3;
      fx.shake(0.55); fx.flash('#ff4d5e', 0.25); fx.hitstop(0.05); sfx.hurt(); AG.input.rumble(1, 0.7, 320);
      boom(x === undefined ? p.x : x, 1.5, z === undefined ? p.z : z, false);
      if (p.hp <= 0) {
        p.dead = true; p.hp = 0; g.lives--; g.phase = 'sunk'; g.phaseT = 0;
        boom(p.x, 2, p.z, true); sfx.bigBoom(); fx.shake(1); AG.input.rumble(1, 1, 700);
        banner.show(g.lives > 0 ? 'SHIP LOST' : 'LOST AT SEA', g.lives > 0 ? g.lives + (g.lives === 1 ? ' ship left' : ' ships left') : 'Voyage ' + g.voyage, C.red, 2.2);
      }
    }
    function hitFoe(e, dmg) {
      if (e.sink) return;
      e.hp -= dmg; e.hitT = 0.25; e.awake = true;
      if (e.hp <= 0) {
        e.sink = 0.001; g.sunk++;
        boom(e.x, 2, e.z, true); sfx.boom(); fx.shake(e.kind === 'sloop' ? 0.35 : 0.7); AG.input.rumble(0.7, 0.6, e.kind === 'sloop' ? 200 : 420);
        if (e.kind === 'boss') { sfx.bigBoom(); fx.flash('#ffd166', 0.35); fx.hitstop(0.12); }
        addScore(e.K.score * g.voyage, e.x, e.z, e.kind === 'boss' ? 'FLAGSHIP' : '', C.gold);
        const drop = e.kind === 'sloop' ? (chance(0.45) ? pick(['chest', 'chest', 'repair', 'keg']) : null) : e.kind === 'boss' ? 'powder' : pick(['chest', 'powder', 'repair']);
        if (drop) g.picks.push({ kind: drop, x: e.x, z: e.z, ph: rand(TAU), t: 0 });
        if (e.kind !== 'sloop') g.picks.push({ kind: 'chest', x: e.x + rand(-4, 4), z: e.z + rand(-4, 4), ph: rand(TAU), t: 0 });
        if (chance(e.kind === 'sloop' ? 0.18 : 0.7)) g.picks.push({ kind: 'arm', arm: randi(1, g.voyage === 1 ? 2 : g.voyage === 2 ? 4 : 5), x: e.x + rand(-3, 3), z: e.z + rand(-3, 3), ph: rand(TAU), t: 0 });
      } else { sfx.hit(); }
    }
    function hitFort(f, dmg) {
      if (!f.alive) return;
      f.hp -= dmg; f.hitT = 0.25;
      if (f.hp <= 0) {
        f.alive = false; g.taken++;
        boom(f.x, f.y + 4, f.z, true); sfx.bigBoom(); fx.shake(0.8); fx.hitstop(0.08); AG.input.rumble(0.9, 0.8, 480);
        addScore(1000 * g.voyage, f.x, f.z, 'FORT TAKEN', C.gold);
        const left = g.forts.filter(q => q.alive).length;
        if (!left) { g.exitOpen = true; sfx.clear(); banner.show('BEACON LIT', 'The way out is open: follow the gold arrow', C.gold, 2.6); }
        else banner.show('FORT TAKEN', left + (left === 1 ? ' fort left' : ' forts left'), C.gold, 1.6);
      } else sfx.hit();
    }
    function blast(x, z, r, dmg, mine) {
      boom(x, 0.8, z, true); splash(x, z, true); sfx.boom(); fx.shake(0.5);
      for (const e of g.foes) if (!e.sink && Math.hypot(e.x - x, e.z - z) < r + e.K.r) hitFoe(e, dmg);
      for (const f of g.forts) if (f.alive && Math.hypot(f.x - x, f.z - z) < r + 2) hitFort(f, dmg);
      for (const m of g.mines) if (!m.dead && Math.hypot(m.x - x, m.z - z) < r) { m.dead = true; boom(m.x, 0.5, m.z, false); addScore(100, m.x, m.z); }
      if (Math.hypot(p.x - x, p.z - z) < (mine ? 5 : r * 0.6) + 2) hurtPlayer(mine ? 1 : 2, x, z);
    }

    function nextVoyage() {
      g.voyage++;
      buildBay();
      g.phase = 'sail'; g.phaseT = 0; p.dead = false;
      p.hp = Math.min(HULL, p.hp + 2);
      banner.show('VOYAGE ' + g.voyage, g.forts.length + ' forts guard this bay \u00b7 ' + g.theme.name, C.sea, 2.6);
    }

    /* ---------- update ---------- */
    const FL = { a: 0, d: 0 };
    function update(dt, ctl) {
      // the weapon wheel: hold LB (or Y) and the sea slows to a crawl while a stick picks
      const rad = g.radial, hold = g.phase === 'sail' && !p.dead && (ctl.pad.lb || ctl.pad.y);
      if (hold && !rad.open) { rad.open = true; rad.sel = -1; sfx.move(); }
      if (rad.open) {
        let sx = ctl.rx, sy = ctl.ry; if (Math.hypot(sx, sy) < 0.45) { sx = ctl.mx; sy = ctl.my; }
        if (Math.hypot(sx, sy) > 0.45) { const k = ((Math.round((Math.atan2(sy, sx) + Math.PI / 2) / TAU * 6) % 6) + 6) % 6; if (k !== rad.sel) { rad.sel = k; sfx.tick(520 + k * 60); } }
        if (!hold) { rad.open = false; if (rad.sel >= 0 && (rad.sel === 0 || p.ammo[rad.sel] > 0)) { p.w = rad.sel; sfx.select(); } else if (rad.sel > 0) sfx.tick(240); }
      }
      rad.k = damp(rad.k, rad.open ? 1 : 0, 16, dt);
      if (ctl.hit.rb && !rad.open && g.phase === 'sail') { for (let n = 1; n <= 6; n++) { const k = (p.w + n) % 6; if (k === 0 || p.ammo[k] > 0) { if (k !== p.w) { p.w = k; sfx.select(); } break; } } }
      g.hintT = Math.max(0, g.hintT - dt);
      if (rad.open) dt *= 0.1;
      g.t += dt; g.phaseT += dt;
      banner.update(dt); parts.update(dt);
      for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; pops[i].y += dt * 2.5; if (pops[i].t > 1) pops.splice(i, 1); }

      if (g.phase === 'sunk') {
        if (g.phaseT > 2.4) {
          if (g.lives <= 0) { g.over = true; return; }
          p.dead = false; p.hp = HULL; p.inv = 3; p.x = p.sx; p.z = p.sz; p.a = -Math.PI / 2; p.speed = 0; p.level = Math.max(1, p.level - 1);
          g.phase = 'sail'; g.phaseT = 0;
          for (const e of g.foes) e.awake = false;
          g.huntT = 26;
        }
      } else if (g.phase === 'clear') {
        if (g.phaseT > 2.6) nextVoyage();
      }
      const sailing = g.phase === 'sail';

      /* ---- the player's ship ---- */
      p.inv = Math.max(0, p.inv - dt); p.cool -= dt; p.kegCool -= dt; p.bumpT -= dt;
      if (sailing) {
        const m = Math.hypot(ctl.mx, ctl.my);
        if (m > 0.2 && !(rad.open && Math.hypot(ctl.rx, ctl.ry) < 0.45)) {
          turnTo(p, Math.atan2(ctl.my, ctl.mx), 2.7 * (0.45 + 0.55 * Math.min(1, p.speed / 8 + 0.3)), dt);
          p.speed = damp(p.speed, MAXS * Math.min(1, m), 1.6, dt);
        } else if (!rad.open) { p.speed = damp(p.speed, 0, 0.9, dt); p.turn = damp(p.turn, 0, 4, dt); }
        p.x += Math.cos(p.a) * p.speed * dt; p.z += Math.sin(p.a) * p.speed * dt;
        if (shore(p, 3.2)) { if (p.speed > 9) { sfx.bump(); AG.input.rumble(0.5, 0.3, 120); fx.shake(0.15); } p.speed *= Math.exp(-4 * dt); }
        // wake
        p.wake -= dt * p.speed;
        if (p.wake <= 0 && g.flat) { p.wake = 0.55; for (const s of [1, -1]) parts.add({ x: p.x - Math.cos(p.a) * 4.4 + Math.sin(p.a) * s * 1.1, y: 0.25, z: p.z - Math.sin(p.a) * 4.4 - Math.cos(p.a) * s * 1.1, vx: Math.sin(p.a) * s * 1.8, vz: -Math.cos(p.a) * s * 1.8, color: C.foam, life: 1.6, size: 0.28, grow: 0.45, alpha: 0.3, drag: 0.5 }); }

        // the guns
        const arm = ARMS[p.w], firing = !rad.open && (ctl.pad.a || ctl.pad.x || ctl.rt > 0.3);
        if (arm.id === 'fire') {
          if (firing && p.ammo[p.w] > 0) {
            aimAt(24, 40);
            const ca = Math.cos(AIM.a), sa = Math.sin(AIM.a);
            p.flameT -= dt;
            if (p.flameT <= 0) {
              p.flameT = 0.03;
              for (let n = 0; n < 2; n++) { const sp = rand(22, 30), q = AIM.a + rand(-0.13, 0.13); parts.add({ x: p.x + ca * 3, y: 2.2, z: p.z + sa * 3, vx: Math.cos(q) * sp + Math.cos(p.a) * p.speed, vy: rand(0, 2.5), vz: Math.sin(q) * sp + Math.sin(p.a) * p.speed, color: pick(['#ffd166', '#ff7a3d', '#ff4d2e', '#fff1c1']), life: rand(0.5, 0.8), size: 0.7, grow: 2.6, add: true, drag: 1.1 }); }
              if (chance(0.3)) parts.add({ x: p.x + ca * 16, y: 2.5, z: p.z + sa * 16, vx: ca * 5, vy: 4, vz: sa * 5, color: '#2c2c34', life: 1.1, size: 1, grow: 2, alpha: 0.35, drag: 1 });
              if (!AG.demo && chance(0.5)) AG.audio.noise({ type: 'bandpass', f: 500, f2: 900, q: 0.5, dur: 0.16, vol: 0.09 });
              AG.input.rumble(0.12, 0.3, 60);
            }
            for (const e of g.foes) { if (e.sink) continue; const d = Math.hypot(e.x - p.x, e.z - p.z) - e.K.r, da = Math.atan2(e.z - p.z, e.x - p.x) - AIM.a; if (d < 22 && Math.abs(Math.atan2(Math.sin(da), Math.cos(da))) < 0.4) { if (!(e.burn > 0)) { e.burnT = 0.5; pops.push({ x: e.x, y: 7, z: e.z, str: 'ALIGHT', color: '#ff7a3d', t: 0 }); } e.burn = 3.4; e.awake = true; } }
            for (const f of g.forts) { if (!f.alive) continue; const d = Math.hypot(f.x - p.x, f.z - p.z), da = Math.atan2(f.z - p.z, f.x - p.x) - AIM.a; if (d < 24 && Math.abs(Math.atan2(Math.sin(da), Math.cos(da))) < 0.4) { f.scorch = (f.scorch || 0) + dt; if (f.scorch > 0.7) { f.scorch = 0; hitFort(f, 1); } } }
            spend(12 * dt);
          }
        } else if (firing && p.cool <= 0) {
          aimAt(arm.id === 'mortar' ? 74 : arm.id === 'rocket' ? 58 : RANGE, arm.id === 'mortar' ? 27 : 40);
          const aim = AIM.a, dist = AIM.d, ty = AIM.ty, mx = p.x + Math.cos(aim) * 2.6, mz = p.z + Math.sin(aim) * 2.6;
          let flash = 6, kick = 0.25;
          if (arm.id === 'cannon') {
            for (let k = 0; k < p.level; k++) {
              const off = (k - (p.level - 1) / 2) * 0.09, a = aim + off;
              lob(p.x + Math.cos(aim) * 2, 2, p.z + Math.sin(aim) * 2, p.x + Math.cos(a) * dist, p.z + Math.sin(a) * dist, true, 1, 40, ty);
            }
            p.cool = 0.52; sfx.shootSoft();
          } else if (arm.id === 'chain') {
            lob(mx, 2, mz, AIM.tx, AIM.tz, true, 1, 40, ty); g.shots[g.shots.length - 1].chain = true;
            p.cool = 0.7; sfx.shootSoft(); spend(1);
          } else if (arm.id === 'mortar') {
            lob(mx, 2.4, mz, AIM.tx, AIM.tz, true, 3, 27, AIM.best ? ty : 0.4); g.shots[g.shots.length - 1].blast = 8;
            p.cool = 1.35; sfx.boom(); flash = 14; kick = 0.6; fx.shake(0.2); spend(1);
          } else if (arm.id === 'whirl') {
            lob(mx, 2.2, mz, AIM.tx, AIM.tz, true, 0, 26, 0.3); g.shots[g.shots.length - 1].whirl = true;
            p.cool = 1.2; sfx.shootSoft(); spend(1);
          } else { p.volley = 3; p.volleyT = 0; p.cool = 1.0; kick = 0.4; spend(1); }
          if (arm.id !== 'rocket') {
            parts.burst(mx, 2, mz, '#ffd166', flash, 6, { life: 0.25, size: 0.6, add: true, g: 0 });
            parts.add({ x: mx, y: 2.2, z: mz, vx: Math.cos(aim) * 3, vy: 1.5, vz: Math.sin(aim) * 3, color: '#d8d8e0', life: 0.7, size: 0.6, grow: 1.6, alpha: 0.5 });
            if (!AG.demo) AG.audio.noise({ f: 900, f2: 120, dur: 0.22, vol: 0.2 });
          }
          AG.input.rumble(kick, 0.5, 70 + kick * 120);
        }
        // a rocket volley leaves the rail one at a time
        if (p.volley > 0) {
          p.volleyT -= dt;
          if (p.volleyT <= 0) {
            p.volleyT = 0.11; p.volley--;
            aimAt(58, 46);
            const side = (p.volley - 1) * 0.16;
            g.rockets.push({ x: p.x + Math.cos(AIM.a) * 2.4, y: 2.2, z: p.z + Math.sin(AIM.a) * 2.4, a: AIM.a + side, t: 0, tgt: AIM.best });
            sfx.shoot(); if (!AG.demo) AG.audio.noise({ type: 'bandpass', f: 1800, f2: 500, q: 0.6, dur: 0.3, vol: 0.12 });
            parts.burst(p.x + Math.cos(AIM.a) * 2.4, 2.2, p.z + Math.sin(AIM.a) * 2.4, '#ffb347', 4, 5, { life: 0.2, size: 0.5, add: true, g: 0 });
          }
        }
        // powder kegs roll off the stern
        const kegHit = !rad.open && (ctl.hit.b || ctl.hit.lt);
        if (kegHit && p.kegs > 0 && p.kegCool <= 0) {
          p.kegs--; p.kegCool = 0.6;
          g.kegs.push({ x: p.x - Math.cos(p.a) * 5.5, z: p.z - Math.sin(p.a) * 5.5, t: 0, ph: rand(TAU) });
          sfx.splash(); AG.input.rumble(0.3, 0.2, 90);
        } else if (kegHit && p.kegs <= 0) sfx.tick(300);

        // through the beacon ring
        if (g.exitOpen && Math.hypot(p.x - g.exit.x, p.z - g.exit.z) < 7) {
          g.phase = 'clear'; g.phaseT = 0;
          const bonus = 2000 * g.voyage + p.hp * 250;
          g.score += bonus; sfx.clear(); fx.flash('#ffd166', 0.3); AG.input.rumble(0.6, 0.8, 400);
          banner.show('VOYAGE CLEAR', 'Bonus +' + AG.u.fmt(bonus), C.gold, 2.4);
        }
      } else p.speed = damp(p.speed, 0, 2, dt);

      /* ---- enemy ships ---- */
      g.fieldT -= dt;
      if (g.fieldT <= 0) { g.fieldT = 0.5; bfs(fieldP, tl(p.x), tl(p.z)); }
      // the bay does not stay quiet: every so often the nearest idle ship comes looking
      if (sailing) {
        g.huntT = (g.huntT === undefined ? 26 : g.huntT) - dt;
        if (g.huntT <= 0) {
          g.huntT = Math.max(11, 24 - g.voyage * 1.5);
          let best = null, bd = 1e9;
          for (const e of g.foes) { if (e.sink || e.awake) continue; const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd) { bd = d; best = e; } }
          if (best) best.awake = true;
        }
      }
      for (let i = g.foes.length - 1; i >= 0; i--) {
        const e = g.foes[i], K = e.K;
        e.hitT = Math.max(0, e.hitT - dt);
        if (e.sink) {
          e.sink += dt;
          if (chance(dt * 14)) parts.add({ x: e.x + rand(-2, 2), y: 0.3, z: e.z + rand(-2, 2), vy: 2, color: g.theme.spray, life: 0.8, size: 0.4, grow: 1, alpha: 0.5 });
          if (e.sink > 2) g.foes.splice(i, 1);
          continue;
        }
        if (e.slow > 0) e.slow -= dt;
        if (e.burn > 0) {
          e.burn -= dt; e.burnT -= dt;
          if (chance(dt * 26)) parts.add({ x: e.x + rand(-2.2, 2.2) * e.K.scale, y: rand(1.5, 4), z: e.z + rand(-1.2, 1.2), vx: rand(-1, 1), vy: rand(3, 6), vz: rand(-1, 1), color: pick(['#ffd166', '#ff7a3d', '#ff4d2e']), life: rand(0.35, 0.6), size: 0.6, grow: 1.4, add: true, drag: 0.5 });
          if (chance(dt * 7)) parts.add({ x: e.x + rand(-2, 2), y: 4, z: e.z + rand(-1, 1), vy: rand(3, 5), color: '#26262c', life: 1.3, size: 0.8, grow: 1.6, alpha: 0.4, drag: 0.6 });
          if (e.burnT <= 0) { e.burnT = 0.95; hitFoe(e, 1); if (e.sink) continue; }
        }
        const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz);
        if (!e.awake && d < 78 && sailing) e.awake = true;
        if (!e.awake || !sailing) { e.a += 0.25 * dt * e.side; e.speed = damp(e.speed, 2.5, 1, dt); }
        else {
          let want;
          if (d > K.keep + 7) { want = flow(fieldP, e.x, e.z, FL) ? FL.a : Math.atan2(dz, dx); }
          else if (d < K.keep - 8) want = Math.atan2(-dz, -dx) + 0.6 * e.side;
          else want = Math.atan2(dz, dx) + (Math.PI / 2) * e.side;
          // look ahead for land and veer back toward open water
          const ax = e.x + Math.cos(e.a) * 11, az = e.z + Math.sin(e.a) * 11;
          if (hAt(ax, az) > LIM - 0.3) {
            if (flow(fieldP, e.x, e.z, FL)) want = FL.a; else want = e.a + 1.5 * e.side;
            e.stuck += dt; if (e.stuck > 1.2) { e.side = -e.side; e.stuck = 0; }
          } else e.stuck = Math.max(0, e.stuck - dt * 0.5);
          turnTo(e, want, K.turn * (e.slow > 0 ? 0.6 : 1), dt);
          e.speed = damp(e.speed, K.speed * (g.voyage > 4 ? 1.12 : 1) * (e.slow > 0 ? 0.42 : 1), e.slow > 0 ? 3 : 1.2, dt);
          e.cool -= dt;
          if (d < K.range && e.cool <= 0 && !p.dead) {
            e.cool = K.rate * rand(0.85, 1.2) * Math.max(0.6, 1 - g.voyage * 0.05);
            const t = clamp(d / 29, 0.8, 1.7), lead = Math.min(1, 0.8 + g.voyage * 0.04), px = p.x + Math.cos(p.a) * p.speed * t * lead, pz = p.z + Math.sin(p.a) * p.speed * t * lead;
            const base = Math.atan2(pz - e.z, px - e.x), dd = Math.hypot(px - e.x, pz - e.z);
            for (let k = 0; k < K.balls; k++) {
              const a = base + (k - (K.balls - 1) / 2) * 0.16 + rand(-0.05, 0.05);
              lob(e.x + Math.cos(base) * 2, 2.2, e.z + Math.sin(base) * 2, e.x + Math.cos(a) * dd + rand(-1.5, 1.5), e.z + Math.sin(a) * dd + rand(-1.5, 1.5), false, 1, 29);
            }
            parts.burst(e.x + Math.cos(base) * 3, 2.2, e.z + Math.sin(base) * 3, '#ffd166', 5, 6, { life: 0.25, size: 0.6, add: true, g: 0 });
            if (!AG.demo && d < 60) AG.audio.noise({ f: 600, f2: 90, dur: 0.25, vol: 0.14 });
          }
        }
        e.x += Math.cos(e.a) * e.speed * dt; e.z += Math.sin(e.a) * e.speed * dt;
        if (shore(e, K.r)) e.speed *= Math.exp(-3 * dt);
        // hulls shoulder each other aside
        const rr = K.r + 3;
        if (!p.dead && d < rr && d > 0.01) {
          const k = (rr - d) / d * 0.5;
          e.x -= dx * k; e.z -= dz * k; p.x += dx * k; p.z += dz * k;
          if (p.speed > 8 && p.bumpT <= 0) { p.bumpT = 0.6; sfx.bump(); AG.input.rumble(0.6, 0.3, 140); fx.shake(0.2); p.speed *= 0.6; }
        }
      }

      /* ---- forts ---- */
      for (const f of g.forts) {
        f.hitT = Math.max(0, f.hitT - dt);
        if (!f.alive) { f.smoke -= dt; if (f.smoke <= 0) { f.smoke = 0.35; parts.add({ x: f.x + rand(-1, 1), y: f.y + 2, z: f.z + rand(-1, 1), vx: rand(-0.5, 0.5), vy: rand(2, 4), vz: rand(-0.5, 0.5), color: '#3a3a44', life: 1.8, size: 0.7, grow: 1.1, alpha: 0.4, drag: 0.4 }); } continue; }
        const dx = p.x - f.x, dz = p.z - f.z, d = Math.hypot(dx, dz);
        if (d < 70) { let da = Math.atan2(dz, dx) - f.a; da = Math.atan2(Math.sin(da), Math.cos(da)); f.a += clamp(da, -1.6 * dt, 1.6 * dt); }
        f.cool -= dt;
        if (d < 56 && f.cool <= 0 && sailing) {
          f.cool = Math.max(1.6, 3.1 - g.voyage * 0.2) * rand(0.9, 1.15);
          const t = 1.5, px = p.x + Math.cos(p.a) * p.speed * t * 0.95, pz = p.z + Math.sin(p.a) * p.speed * t * 0.95;
          lob(f.x + Math.cos(f.a) * 4, f.y + 5, f.z + Math.sin(f.a) * 4, px + rand(-1.5, 1.5), pz + rand(-1.5, 1.5), false, 2, Math.hypot(px - f.x, pz - f.z) / t);
          parts.burst(f.x + Math.cos(f.a) * 4.4, f.y + 5, f.z + Math.sin(f.a) * 4.4, '#ffd166', 8, 7, { life: 0.3, size: 0.8, add: true, g: 0 });
          if (!AG.demo) AG.audio.noise({ f: 500, f2: 70, dur: 0.35, vol: 0.2 });
        }
      }

      /* ---- cannonballs ---- */
      for (let i = g.shots.length - 1; i >= 0; i--) {
        const s = g.shots[i];
        s.t += dt; s.vy -= GRAV * dt;
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        let done = false;
        if (s.mine) {
          if (s.y < 3.2 && !s.whirl) for (const e of g.foes) if (!e.sink && Math.hypot(e.x - s.x, e.z - s.z) < e.K.r) {
            if (s.blast) blast(s.x, s.z, s.blast, s.dmg, true);
            else { if (s.chain && e.kind !== 'boss') { e.slow = 6.5; pops.push({ x: e.x, y: 7, z: e.z, str: 'SAILS TORN', color: '#9fd3ff', t: 0 }); } else if (s.chain) e.slow = 3; hitFoe(e, s.dmg); boom(s.x, s.y, s.z, false); }
            done = true; break;
          }
          if (!done && !s.whirl) for (const f of g.forts) if (f.alive && s.y < f.y + 6 && Math.hypot(f.x - s.x, f.z - s.z) < f.r) { if (s.blast) blast(s.x, s.z, s.blast, s.dmg, true); else { hitFort(f, s.dmg); boom(s.x, s.y, s.z, false); } done = true; break; }
          if (!done && s.y < 1.6) for (const mn of g.mines) if (!mn.dead && Math.hypot(mn.x - s.x, mn.z - s.z) < 2.2) { mn.dead = true; blast(mn.x, mn.z, 7, 2, true); addScore(100, mn.x, mn.z); done = true; break; }
        } else if (s.y < 2.6 && !p.dead && Math.hypot(p.x - s.x, p.z - s.z) < 2.7) { hurtPlayer(s.dmg, s.x, s.z); done = true; }
        if (!done) {
          const h = hAt(s.x, s.z);
          if (s.y <= Math.max(0.2, h)) {
            done = true;
            if (s.blast) blast(s.x, s.z, s.blast, s.dmg, true);
            else if (s.whirl && h <= 0.1) { g.whirls.push({ x: s.x, z: s.z, t: 0, life: 7, r: 16, tick: 0.6 }); splash(s.x, s.z, true); sfx.power(); fx.shake(0.25); AG.input.rumble(0.5, 0.4, 260); }
            if (s.blast || (s.whirl && h <= 0.1)) { g.shots.splice(i, 1); continue; }
            if (h > 0.1) parts.burst(s.x, h + 0.2, s.z, '#cdbb86', 8, 7, { life: 0.5, size: 0.4 });
            else { splash(s.x, s.z, s.dmg > 1); if (!AG.demo && Math.hypot(s.x - p.x, s.z - p.z) < 40) AG.audio.noise({ type: 'bandpass', f: 900, f2: 2200, q: 0.7, dur: 0.2, vol: 0.07 }); }
            if (!s.mine && s.dmg > 1 && !p.dead && Math.hypot(p.x - s.x, p.z - s.z) < 5.5) hurtPlayer(1, s.x, s.z);
          }
        }
        if (done || s.t > 4) g.shots.splice(i, 1);
      }

      /* ---- rockets ---- */
      for (let i = g.rockets.length - 1; i >= 0; i--) {
        const r = g.rockets[i]; r.t += dt;
        const tg = r.tgt;
        if (tg && !tg.sink && tg.alive !== false && !tg.dead) { let d = Math.atan2(tg.z - r.z, tg.x - r.x) - r.a; d = Math.atan2(Math.sin(d), Math.cos(d)); r.a += clamp(d, -3.2 * dt, 3.2 * dt); r.y = damp(r.y, tg.y !== undefined && tg.r ? tg.y + 3 : 1.8, 4, dt); }
        const sp = 30 + Math.min(1, r.t * 2.5) * 24;
        r.x += Math.cos(r.a) * sp * dt; r.z += Math.sin(r.a) * sp * dt;
        r.sm = (r.sm || 0) - dt;
        if (r.sm <= 0) { r.sm = 0.025; parts.add({ x: r.x - Math.cos(r.a) * 1.2, y: r.y, z: r.z - Math.sin(r.a) * 1.2, vy: 0.6, color: '#cfd0d8', life: 0.6, size: 0.35, grow: 1.5, alpha: 0.4, drag: 2 }); parts.add({ x: r.x - Math.cos(r.a), y: r.y, z: r.z - Math.sin(r.a), color: '#ffb347', life: 0.12, size: 0.5, grow: 0.01, add: true }); }
        let done = r.t > 1.9;
        for (const e of g.foes) if (!done && !e.sink && Math.hypot(e.x - r.x, e.z - r.z) < e.K.r) { hitFoe(e, 1); done = true; }
        for (const f of g.forts) if (!done && f.alive && Math.hypot(f.x - r.x, f.z - r.z) < f.r + 0.6) { hitFort(f, 1); done = true; }
        for (const mn of g.mines) if (!done && !mn.dead && Math.hypot(mn.x - r.x, mn.z - r.z) < 2.4) { mn.dead = true; blast(mn.x, mn.z, 7, 2, true); addScore(100, mn.x, mn.z); done = true; }
        if (!done && hAt(r.x, r.z) > r.y - 0.4) done = true;
        if (done) { boom(r.x, r.y, r.z, false); if (r.t > 1.9) splash(r.x, r.z, false); else sfx.hit(); g.rockets.splice(i, 1); }
      }
      /* ---- whirlpools drag in whatever floats ---- */
      for (let i = g.whirls.length - 1; i >= 0; i--) {
        const w = g.whirls[i]; w.t += dt; w.tick -= dt;
        if (w.t > w.life) { g.whirls.splice(i, 1); continue; }
        const str = Math.min(1, w.t * 2) * Math.min(1, (w.life - w.t) * 1.2), bite = w.tick <= 0;
        if (bite) w.tick = 1.1;
        for (const e of g.foes) {
          if (e.sink) continue;
          const dx = w.x - e.x, dz = w.z - e.z, d = Math.hypot(dx, dz);
          if (d > w.r + e.K.r) continue;
          const pull = (e.kind === 'boss' ? 3 : 8.5) * str * dt / Math.max(d, 0.5);
          e.x += dx * pull - dz * pull * 0.7; e.z += dz * pull + dx * pull * 0.7; e.a += 1.5 * str * dt; e.slow = Math.max(e.slow || 0, 0.4); e.awake = true;
          if (bite && d < w.r * 0.62) hitFoe(e, 1);
        }
        for (const mn of g.mines) { if (mn.dead) continue; const dx = w.x - mn.x, dz = w.z - mn.z, d = Math.hypot(dx, dz); if (d < w.r) { mn.x += dx / Math.max(d, 0.5) * 6 * str * dt; mn.z += dz / Math.max(d, 0.5) * 6 * str * dt; if (d < 2.2) { mn.dead = true; boom(mn.x, 0.5, mn.z, false); sfx.boom(); addScore(100, mn.x, mn.z); } } }
        if (chance(dt * 20)) { const q = rand(TAU), rr = rand(2, w.r * 0.8); parts.add({ x: w.x + Math.cos(q) * rr, y: 0.3, z: w.z + Math.sin(q) * rr, vx: -Math.sin(q) * 6, vz: Math.cos(q) * 6, vy: 1, color: g.theme.spray, life: 0.6, size: 0.3, grow: 0.8, alpha: 0.4, drag: 1 }); }
        if (!AG.demo && chance(dt * 3)) AG.audio.noise({ type: 'lowpass', f: 300, f2: 180, dur: 0.5, vol: 0.06 });
      }

      /* ---- kegs, mines, plunder ---- */
      for (let i = g.kegs.length - 1; i >= 0; i--) {
        const k = g.kegs[i]; k.t += dt;
        let go = k.t > 5;
        if (k.t > 0.7) for (const e of g.foes) if (!e.sink && Math.hypot(e.x - k.x, e.z - k.z) < e.K.r + 3.5) { go = true; break; }
        if (go) { g.kegs.splice(i, 1); blast(k.x, k.z, 10, 4, false); AG.input.rumble(0.8, 0.6, 300); }
      }
      for (let i = g.mines.length - 1; i >= 0; i--) {
        const mn = g.mines[i];
        if (mn.dead) { g.mines.splice(i, 1); continue; }
        if (!p.dead && sailing && Math.hypot(p.x - mn.x, p.z - mn.z) < 3.4) { g.mines.splice(i, 1); boom(mn.x, 0.6, mn.z, true); splash(mn.x, mn.z, true); sfx.boom(); hurtPlayer(2, mn.x, mn.z); }
      }
      for (let i = g.picks.length - 1; i >= 0; i--) {
        const k = g.picks[i]; k.t += dt;
        if (p.dead || Math.hypot(p.x - k.x, p.z - k.z) > 4.6) continue;
        g.picks.splice(i, 1);
        if (k.kind === 'arm') {
          const A = ARMS[k.arm], had = p.ammo[k.arm];
          p.ammo[k.arm] = Math.min(A.cap, had + A.give);
          pops.push({ x: k.x, y: 4, z: k.z, str: A.name, color: A.col, t: 0 }); g.score += 150;
          sfx.power(); AG.input.rumble(0.4, 0.6, 180);
          if (p.w === 0) p.w = k.arm;
          if (!g.hinted && !AG.demo) { g.hinted = true; g.hintT = 7; }
        }
        else if (k.kind === 'chest') { g.gold++; addScore(500, k.x, k.z, 'PLUNDER', C.gold); sfx.coin(g.gold % 8); AG.input.rumble(0.2, 0.5, 90); }
        else if (k.kind === 'repair') { p.hp = Math.min(HULL, p.hp + 2); addScore(100, k.x, k.z, 'REPAIRS', '#7dffb0'); sfx.power(); }
        else if (k.kind === 'keg') { p.kegs = Math.min(9, p.kegs + 2); addScore(100, k.x, k.z, 'KEGS', '#ff9f1c'); sfx.pickup(); }
        else if (p.level < 3) { p.level++; addScore(200, k.x, k.z, 'MORE CANNON', '#ff9f1c'); sfx.power(); AG.input.rumble(0.4, 0.6, 200); }
        else { addScore(1000, k.x, k.z, 'POWDER', '#ff9f1c'); sfx.pickup(); }
      }

      g.camX = damp(g.camX, p.x + Math.cos(p.a) * p.speed * 0.35, 3.5, dt);
      g.camZ = damp(g.camZ, p.z + Math.sin(p.a) * p.speed * 0.35, 3.5, dt);
      wakes(dt);
    }

    /* ---------- wakes: each ship leaves a trail of points the sea shader turns into foam ---------- */
    const WAKE = new Float32Array(128); let wakeN = 0;
    function trail(o, dt, gap, life, max, stern) {
      const tr = o.trail || (o.trail = []), sx = o.x - Math.cos(o.a) * stern, sz = o.z - Math.sin(o.a) * stern;
      for (const q of tr) q.t += dt / life;
      while (tr.length && tr[tr.length - 1].t >= 1) tr.pop();
      const h = tr[0];
      if (h && Math.hypot(h.x - sx, h.z - sz) > 30) tr.length = 0;
      if (!tr.length || Math.hypot(tr[0].x - sx, tr[0].z - sz) > gap) { tr.unshift({ x: sx, z: sz, t: 0, k: clamp(Math.abs(o.speed) / 9, 0, 1) }); if (tr.length > max) tr.pop(); }
      o.sx_ = sx; o.sz_ = sz;
    }
    function packWake(o) {
      const tr = o.trail; if (!tr || !tr.length || wakeN + tr.length + 1 > 32) return;
      let i = wakeN * 4;
      WAKE[i] = o.sx_; WAKE[i + 1] = o.sz_; WAKE[i + 2] = 0; WAKE[i + 3] = 0; i += 4;
      for (const q of tr) { WAKE[i] = q.x; WAKE[i + 1] = q.z; WAKE[i + 2] = q.t; WAKE[i + 3] = Math.max(0.02, q.k); i += 4; }
      wakeN += tr.length + 1;
    }
    function wakes(dt) {
      wakeN = 0;
      if (!p.dead) { trail(p, dt, 3.6, 3.0, 13, 4.2); packWake(p); } else if (p.trail) p.trail.length = 0;
      for (const e of g.foes) {
        if (e.sink) { if (e.trail) e.trail.length = 0; continue; }
        trail(e, dt, 4.5, 2.4, 5, 4.2 * e.K.scale);
        if (Math.abs(e.x - g.camX) < 75 && Math.abs(e.z - g.camZ) < 60) packWake(e);
      }
    }

    /* ---------- drawing ---------- */
    function drawShip(mesh, o, scale, sail, sinkT, flash) {
      const bob = Math.sin(g.t * 1.7 + (o.ph || 0)) * 0.16, roll = Math.sin(g.t * 1.3 + (o.ph || 0)) * 0.05 + (o.turn || 0) * 0.16;
      let y = 0.25 + bob, r = roll, pitch = Math.sin(g.t * 1.1 + (o.ph || 0) * 2) * 0.03;
      if (sinkT) { y -= sinkT * 2.6; r += sinkT * 0.55; pitch += sinkT * 0.2; }
      G3.draw(mesh, G3.at(o.x, y, o.z, o.a, pitch, r, scale), { tint: flash ? '#ffffff' : sail, emis: flash ? 0.7 : 0 });
    }
    const RING = { tint: C.red, emis: 1, alpha: 0.8 }, SHADOW = { alpha: 0.3, emis: 1 }, HULLSHADE = { alpha: 0.2, emis: 1, nodepth: true }, WATER = { tint: '#fff', wave: 0.24, spec: 0.5, alpha: 0.78 }, GLOW = { tint: C.gold, emis: 1, alpha: 0.9 };
    const SU = { uDeep: '#000', uShallow: '#000', uFoam: '#fff', uMap: [TCELL, TN] }, GROUND_O = { u: SU, tex: null }, SEA_O = { u: SU, tex: null, wave: 0.1, soft: true, alpha: 1 };
    SU.uWake = WAKE; SU.uWakeN = 0; SU.uWhirl = [0, 0, 1, 0];
    let vig = null, res = 1, slow = 0, quick = 0, lastDraw = 0, raises = 2;

    function draw(c) {
      const th = g.theme;
      c.fillStyle = th.fog; c.fillRect(0, 0, W, H);
      if (!G3.ok) { G3.unavailable(c); return; }
      eye[0] = g.camX; eye[1] = 60; eye[2] = g.camZ + 45; tgt[0] = g.camX; tgt[1] = 0; tgt[2] = g.camZ - 3;
      // if the frames are coming slowly, draw the bay a little smaller and let the screen scale it up
      const now = performance.now(), ft = now - lastDraw; lastDraw = now;
      if (ft < 250 && !navigator.webdriver) {
        if (ft > 21) { slow++; quick = 0; } else { quick++; if (slow > 0 && quick % 4 === 0) slow--; }
        if (slow > 45 && res > 0.5) { res -= 0.125; slow = 0; }
        else if (quick > 900 && res < 1 && raises > 0) { res += 0.125; quick = 0; raises--; }
      }
      if (!G3.begin({ eye, target: tgt, fov: 42, near: 2, far: 400, sun: th.sun, sunCol: th.sunCol, amb: th.amb, sky: th.sky, fog: th.fog, fogNear: 95, fogFar: 185, time: g.t, res })) return;
      SU.uDeep = th.deep; SU.uShallow = th.shallow; SU.uFoam = th.foam; GROUND_O.tex = SEA_O.tex = M.hmap;
      SU.uWakeN = wakeN;
      { const w = g.whirls[g.whirls.length - 1], q = SU.uWhirl; if (w) { q[0] = w.x; q[1] = w.z; q[2] = w.r; q[3] = Math.min(1, w.t * 2) * Math.min(1, (w.life - w.t) * 1.2); } else q[3] = 0; }
      const fine = G3.drawWith(GROUND, M.terrain, null, GROUND_O);
      g.flat = !fine;
      if (!fine) G3.draw(M.terrain, null);
      G3.draw(M.props, null);
      for (const f of g.forts) {
        if (!f.vy) f.vy = (g.hv ? g.hv(f.x, f.z) : f.y + 0.3) - 0.2;
        if (f.alive) G3.draw(M.fort, G3.at(f.x, f.vy, f.z, f.a, 0, 0, 1.15), { tint: C.red, emis: f.hitT > 0 ? 0.7 : 0 });
        else G3.draw(M.rubble, G3.at(f.x, f.vy, f.z, 0.4, 0, 0, 1.15), { tint: C.me });
      }
      for (const e of g.foes) drawShip(e.kind === 'sloop' ? M.sloop : M.galleon, e, e.K.scale, e.K.sail, e.sink, e.hitT > 0.12);
      if (!p.dead && (p.inv <= 0 || Math.sin(g.t * 30) > -0.3)) drawShip(M.sloop, p, 1, C.me, 0, false);
      else if (p.dead && g.phaseT < 2) drawShip(M.sloop, p, 1, C.me, g.phaseT * 0.8, false);
      for (const k of g.picks) {
        if (k.kind === 'arm') { G3.draw(M.crate, G3.at(k.x, 0.2 + Math.sin(g.t * 2 + k.ph) * 0.2, k.z, g.t * 0.6 + k.ph, 0, Math.sin(g.t * 1.6 + k.ph) * 0.1, 1.3), { tint: ARMS[k.arm].col, emis: 0.22 }); continue; }
        const y = 0.2 + Math.sin(g.t * 2 + k.ph) * 0.2, m = k.kind === 'chest' ? M.chest : k.kind === 'repair' ? M.repair : k.kind === 'powder' ? M.powder : M.keg;
        G3.draw(m, G3.at(k.x, y, k.z, g.t * 0.8 + k.ph, 0, Math.sin(g.t * 1.6 + k.ph) * 0.12, 1.25), { tint: '#3a3a44', emis: 0.15 });
      }
      for (const mn of g.mines) G3.draw(M.mine, G3.at(mn.x, 0.15 + Math.sin(g.t * 1.4 + mn.ph) * 0.2, mn.z, mn.ph, 0, 0, 1.15));
      for (const k of g.kegs) G3.draw(M.keg, G3.at(k.x, 0.1 + Math.sin(g.t * 3 + k.ph) * 0.15, k.z, k.ph, 0, 0.3, 1.2), { tint: Math.sin(k.t * (6 + k.t * 4)) > 0 ? '#ff4d5e' : '#3a3a44', emis: 0.3 });
      for (const s of g.shots) {
        if (s.chain) { const q = s.t * 14, ox = Math.cos(q) * 0.8, oz = Math.sin(q) * 0.8; G3.draw(M.ball, G3.at(s.x + ox, s.y, s.z + oz, 0, 0, 0, 0.8)); G3.draw(M.ball, G3.at(s.x - ox, s.y, s.z - oz, 0, 0, 0, 0.8)); }
        else if (s.whirl) G3.draw(M.cask, G3.at(s.x, s.y, s.z, s.t * 5, s.t * 7, 0, 1.2));
        else G3.draw(M.ball, G3.at(s.x, s.y, s.z, 0, 0, 0, s.blast ? 1.9 : s.dmg > 1 ? 1.5 : 1));
      }
      for (const r of g.rockets) G3.draw(M.rocket, G3.at(r.x, r.y, r.z, r.a, 0, r.t * 9, 1.1), { emis: 0.2 });
      if (g.exit) {
        G3.draw(M.beacon, G3.at(g.exit.x, 0.2 + Math.sin(g.t * 1.5) * 0.15, g.exit.z, 0, 0, Math.sin(g.t * 1.2) * 0.06, 1.3), { emis: g.exitOpen ? 0.5 : 0 });
        if (g.exitOpen) { GLOW.alpha = 0.55 + Math.sin(g.t * 5) * 0.3; G3.draw(M.ring, G3.at(g.exit.x, 0.5, g.exit.z, g.t, 0, 0, 7), GLOW); }
      }
      if (!fine || !G3.drawWith(SEA, M.water, G3.at(Math.round(g.camX / 9) * 9, 0, Math.round(g.camZ / 9) * 9), SEA_O)) {
        WATER.tint = th.shallow;
        G3.draw(M.water, G3.at(Math.round(g.camX / 9) * 9, 0, Math.round(g.camZ / 9) * 9), WATER);
      }
      // each hull darkens the water beside it
      for (const e of g.foes) if (!e.sink) G3.draw(M.shadow, G3.at(e.x + 1.0, 0.5, e.z + 0.8, e.a, 0, 0, 5.0 * e.K.scale, 1, 1.9 * e.K.scale), HULLSHADE);
      if (!p.dead) G3.draw(M.shadow, G3.at(p.x + 1.0, 0.5, p.z + 0.8, p.a, 0, 0, 5.0, 1, 1.9), HULLSHADE);
      // marks on the water: shadows under shot in flight, rings where enemy shot will land
      for (const s of g.shots) {
        G3.draw(M.shadow, G3.at(s.x, 0.55, s.z, 0, 0, 0, 0.5 + s.y * 0.05), SHADOW);
        if (!s.mine) { const k = clamp(s.t / s.life, 0, 1); RING.alpha = 0.35 + k * 0.6; G3.draw(M.ring, G3.at(s.tx, 0.6, s.tz, 0, 0, 0, (s.dmg > 1 ? 5 : 2.7) * (1.5 - k * 0.5)), RING); }
      }
      G3.blit(c);
      // the corners fall away into shade
      if (!vig) vig = gfx.layer(480, 270, (v) => { const gr = v.createRadialGradient(240, 135, 120, 240, 135, 300); gr.addColorStop(0, 'rgba(4,10,16,0)'); gr.addColorStop(1, 'rgba(4,10,16,0.5)'); v.fillStyle = gr; v.fillRect(0, 0, 480, 270); });
      c.drawImage(vig, 0, 0, W, H);
      parts.draw(c);

      // health pips over damaged enemies and forts
      const bar = (x, y, z, frac, w) => {
        G3.project(x, y, z, PT); if (!PT.vis) return;
        c.fillStyle = 'rgba(5,3,15,0.7)'; c.fillRect(PT.x - w / 2 - 3, PT.y - 3, w + 6, 16);
        c.fillStyle = C.red; c.fillRect(PT.x - w / 2, PT.y, w * clamp(frac, 0, 1), 10);
      };
      for (const e of g.foes) if (!e.sink && (e.hp < e.max || e.kind === 'boss')) bar(e.x, 11 * e.K.scale, e.z, e.hp / e.max, e.kind === 'boss' ? 180 : 90);
      for (const f of g.forts) if (f.alive && f.hp < f.max) bar(f.x, f.y + 11, f.z, f.hp / f.max, 100);
      for (const q of pops) {
        G3.project(q.x, q.y, q.z, PT); if (!PT.vis) continue;
        c.globalAlpha = clamp((1 - q.t) * 3, 0, 1);
        gfx.text(c, q.str, PT.x, PT.y, 36, q.color, 'center', 'ui', 700);
      }
      c.globalAlpha = 1;
      // what each weapon crate holds
      for (const k of g.picks) {
        if (k.kind !== 'arm') continue;
        G3.project(k.x, 5.2 + Math.sin(g.t * 2 + k.ph) * 0.3, k.z, PT); if (!PT.vis) continue;
        c.fillStyle = 'rgba(5,3,15,0.62)'; c.beginPath(); c.arc(PT.x, PT.y, 25, 0, TAU); c.fill();
        c.strokeStyle = ARMS[k.arm].col; c.lineWidth = 3; c.stroke();
        armIcon(c, ARMS[k.arm].id, PT.x, PT.y, 15, ARMS[k.arm].col);
      }
      if (AG.demo) return;

      // a gold chevron circles the ship, pointing at the next fort or the open beacon
      if (g.phase === 'sail') {
        let tx = 0, tz = 0, bd = 1e9;
        if (g.exitOpen) { tx = g.exit.x; tz = g.exit.z; bd = Math.hypot(tx - p.x, tz - p.z); }
        else for (const f of g.forts) { if (!f.alive) continue; const d = Math.hypot(f.x - p.x, f.z - p.z); if (d < bd) { bd = d; tx = f.x; tz = f.z; } }
        if (bd < 1e9 && bd > 30) {
          G3.project(p.x, 1, p.z, PT);
          const a = Math.atan2(tz - p.z, tx - p.x), r = 170 + Math.sin(g.t * 5) * 8;
          c.save(); c.translate(PT.x + Math.cos(a) * r, PT.y + Math.sin(a) * r * 0.78); c.rotate(a);
          c.fillStyle = 'rgba(5,3,15,0.55)'; c.beginPath(); c.moveTo(34, 0); c.lineTo(-18, -27); c.lineTo(-6, 0); c.lineTo(-18, 27); c.closePath(); c.fill();
          c.fillStyle = C.gold; c.beginPath(); c.moveTo(28, 0); c.lineTo(-12, -20); c.lineTo(-2, 0); c.lineTo(-12, 20); c.closePath(); c.fill();
          c.restore();
          gfx.text(c, Math.round(bd / 10) * 10 + ' m', PT.x + Math.cos(a) * (r + 62), PT.y + Math.sin(a) * (r + 62) * 0.78, 26, C.gold, 'center', 'ui', 700);
        }
      }

      const left = g.forts.filter(f => f.alive).length;
      const band = c.createLinearGradient(0, 0, 0, 170); band.addColorStop(0, 'rgba(5,3,15,0.62)'); band.addColorStop(1, 'rgba(5,3,15,0)');
      c.fillStyle = band; c.fillRect(0, 0, W, 170);
      AG.hud(c, {
        score: g.score, best: AG.scores.get('brine'), lives: g.lives, label: 'VOYAGE ' + g.voyage, sub: g.exitOpen ? 'REACH THE BEACON' : left + (left === 1 ? ' FORT LEFT' : ' FORTS LEFT'), accent: C.sea,
        lifeIcon: (k) => { k.fillStyle = C.me; k.beginPath(); k.moveTo(-18, 2); k.lineTo(18, 2); k.lineTo(11, 12); k.lineTo(-11, 12); k.closePath(); k.fill(); k.fillRect(-2, -16, 3, 18); k.beginPath(); k.moveTo(3, -15); k.lineTo(15, -2); k.lineTo(3, -2); k.closePath(); k.fill(); }
      });
      // hull, guns and kegs
      c.fillStyle = 'rgba(5,3,15,0.6)'; c.fillRect(40, H - 150, 520, 118);
      AG.gauge(c, 170, H - 126, 360, 26, p.hp / HULL, p.hp <= 2 ? C.red : '#7dffb0', 'HULL', p.hp <= 2);
      { const A = ARMS[p.w];
        c.fillStyle = 'rgba(255,255,255,0.08)'; c.beginPath(); c.arc(84, H - 64, 24, 0, TAU); c.fill();
        armIcon(c, A.id, 84, H - 64, 15, A.col);
        gfx.text(c, A.name, 120, H - 62, 24, A.col, 'left', 'ui', 700);
        if (p.w === 0) for (let k = 0; k < 3; k++) { c.fillStyle = k < p.level ? '#fff' : 'rgba(255,255,255,0.22)'; c.beginPath(); c.arc(246 + k * 30, H - 62, 10, 0, TAU); c.fill(); }
        else gfx.text(c, String(Math.ceil(p.w === 4 ? p.ammo[4] / 12 : p.ammo[p.w])), 120 + c.measureText(A.name).width + 22, H - 62, 38, '#fff', 'left', 'display'); }
      gfx.text(c, 'KEGS', 404, H - 62, 24, C.gold, 'left', 'ui', 700);
      gfx.text(c, String(p.kegs), 484, H - 62, 40, p.kegs ? '#fff' : 'rgba(255,255,255,0.4)', 'left', 'display');
      if (g.hintT > 0) { c.globalAlpha = clamp(g.hintT, 0, 1) * clamp((7 - g.hintT) * 3, 0, 1); c.fillStyle = 'rgba(5,3,15,0.7)'; c.fillRect(W / 2 - 330, H - 210, 660, 60); gfx.text(c, AG.settings.prompts === 'keys' ? 'HOLD Q: CHOOSE A WEAPON' : 'HOLD LB: CHOOSE A WEAPON', W / 2, H - 180, 30, C.gold, 'center', 'ui', 700); c.globalAlpha = 1; }
      // chart
      const ms = 240, mx0 = W - ms - 44, my0 = H - ms - 40, k = ms / SIZE;
      c.fillStyle = 'rgba(5,3,15,0.6)'; c.fillRect(mx0 - 8, my0 - 8, ms + 16, ms + 16);
      c.globalAlpha = 0.92; c.drawImage(g.mini, mx0, my0, ms, ms); c.globalAlpha = 1;
      for (const f of g.forts) { c.fillStyle = f.alive ? C.red : C.me; c.fillRect(mx0 + f.x * k - 6, my0 + f.z * k - 6, 12, 12); }
      c.fillStyle = '#ff9aa5';
      for (const e of g.foes) if (!e.sink && e.awake) { c.beginPath(); c.arc(mx0 + e.x * k, my0 + e.z * k, e.kind === 'sloop' ? 4 : 6, 0, TAU); c.fill(); }
      if (g.exit) { c.fillStyle = g.exitOpen ? C.gold : 'rgba(255,209,102,0.4)'; c.beginPath(); c.arc(mx0 + g.exit.x * k, my0 + g.exit.z * k, g.exitOpen ? 7 + Math.sin(g.t * 6) * 2 : 5, 0, TAU); c.fill(); }
      c.save(); c.translate(mx0 + p.x * k, my0 + p.z * k); c.rotate(p.a); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(11, 0); c.lineTo(-7, -7); c.lineTo(-3, 0); c.lineTo(-7, 7); c.closePath(); c.fill(); c.restore();
      banner.draw(c);
      // the weapon wheel
      if (g.radial.k > 0.02) {
        const k = g.radial.k, R0 = 250 * (0.7 + 0.3 * k);
        G3.project(p.x, 2, p.z, PT);
        const cx = clamp(PT.x, 330, W - 330), cy = clamp(PT.y, 330, H - 330);
        c.fillStyle = 'rgba(4,8,14,' + (0.45 * k) + ')'; c.fillRect(0, 0, W, H);
        c.globalAlpha = k;
        for (let i = 0; i < 6; i++) {
          const A = ARMS[i], a0 = -Math.PI / 2 + (i - 0.5) * TAU / 6 + 0.03, a1 = a0 + TAU / 6 - 0.06, am = (a0 + a1) / 2, on = g.radial.sel === i, have = i === 0 || p.ammo[i] > 0;
          c.beginPath(); c.arc(cx, cy, R0 + (on ? 16 : 0), a0, a1); c.arc(cx, cy, 104, a1, a0, true); c.closePath();
          c.fillStyle = on && have ? 'rgba(' + (parseInt(A.col.slice(1, 3), 16)) + ',' + (parseInt(A.col.slice(3, 5), 16)) + ',' + (parseInt(A.col.slice(5, 7), 16)) + ',0.3)' : 'rgba(8,12,22,0.86)'; c.fill();
          c.lineWidth = on ? 5 : 2; c.strokeStyle = have ? A.col : 'rgba(255,255,255,0.16)'; c.stroke();
          const ix = cx + Math.cos(am) * (R0 + 104) / 2, iy = cy + Math.sin(am) * (R0 + 104) / 2;
          armIcon(c, A.id, ix, iy - 14, on ? 30 : 25, have ? A.col : 'rgba(255,255,255,0.22)');
          gfx.text(c, i === 0 ? '\u221e' : String(Math.ceil(i === 4 ? p.ammo[4] / 12 : p.ammo[i])), ix, iy + 38, 28, have ? '#fff' : 'rgba(255,255,255,0.3)', 'center', 'ui', 700);
          if (p.w === i) { c.beginPath(); c.arc(cx + Math.cos(am) * (R0 + 34), cy + Math.sin(am) * (R0 + 34), 7, 0, TAU); c.fillStyle = A.col; c.fill(); }
        }
        c.beginPath(); c.arc(cx, cy, 96, 0, TAU); c.fillStyle = 'rgba(8,12,22,0.9)'; c.fill();
        const S = ARMS[g.radial.sel >= 0 ? g.radial.sel : p.w], ok = S === ARMS[0] || p.ammo[ARMS.indexOf(S)] > 0;
        gfx.text(c, S.name, cx, cy - 12, 24, ok ? S.col : 'rgba(255,255,255,0.4)', 'center', 'ui', 700);
        gfx.text(c, ok ? 'RELEASE' : 'EMPTY', cx, cy + 22, 20, 'rgba(255,255,255,0.6)', 'center', 'ui', 700);
        gfx.text(c, S.tip, cx, cy + R0 + 52, 28, '#fff', 'center', 'ui', 700);
        c.globalAlpha = 1;
      }
    }

    /* ---------- attract-mode helmsman ---------- */
    const bot = { t: 0, tx: 0, tz: 0, kind: '', side: 1, sideT: 0 };
    function ai(ctl, dt) {
      if (g.phase !== 'sail') return;
      dt = dt || 0.016;
      bot.t -= dt; bot.sideT -= dt;
      if (bot.sideT <= 0) { bot.sideT = rand(2, 4.5); bot.side = -bot.side; }
      if (bot.t <= 0) {
        bot.t = 0.6;
        let bd = 1e9; bot.kind = '';
        const consider = (x, z, kind, bias) => { const d = Math.hypot(x - p.x, z - p.z) + bias; if (d < bd) { bd = d; bot.tx = x; bot.tz = z; bot.kind = kind; } };
        if (g.exitOpen) consider(g.exit.x, g.exit.z, 'exit', 0);
        else for (const f of g.forts) if (f.alive) consider((f.near % N + 0.5) * TILE, (Math.floor(f.near / N) + 0.5) * TILE, 'fort', 0);
        for (const e of g.foes) if (!e.sink && e.awake) consider(e.x, e.z, 'foe', -30);
        for (const k of g.picks) { const need = k.kind === 'repair' ? (p.hp < HULL - 1 ? -60 : 40) : k.kind === 'arm' ? -25 : 10; if (Math.hypot(k.x - p.x, k.z - p.z) < 60) consider(k.x, k.z, 'pick', need); }
        bfs(fieldT, tl(bot.tx), tl(bot.tz));
      }
      const d = Math.hypot(bot.tx - p.x, bot.tz - p.z);
      let a;
      if (bot.kind === 'foe' && d < 24) a = Math.atan2(bot.tz - p.z, bot.tx - p.x) + (Math.PI / 2 + (d < 14 ? 0.5 : -0.2)) * bot.side;
      else if (bot.kind === 'fort' && d < 12) a = p.a + 0.9 * bot.side;
      else if (flow(fieldT, p.x, p.z, FL)) a = FL.a;
      else a = Math.atan2(bot.tz - p.z, bot.tx - p.x);
      // steer clear of mines and of land the circling would run into
      for (const mn of g.mines) { const md = Math.hypot(mn.x - p.x, mn.z - p.z); if (md < 13) { const away = Math.atan2(p.z - mn.z, p.x - mn.x); a = away + 0.7 * bot.side; } }
      if (hAt(p.x + Math.cos(a) * 9, p.z + Math.sin(a) * 9) > LIM - 0.2 && flow(fieldT, p.x, p.z, FL)) a = FL.a;
      ctl.mx = Math.cos(a); ctl.my = Math.sin(a);
      let inRange = false;
      for (const e of g.foes) if (!e.sink && Math.hypot(e.x - p.x, e.z - p.z) < RANGE) { inRange = true; if (Math.hypot(e.x - p.x, e.z - p.z) < 12 && p.kegs > 0 && chance(dt * 1.5)) ctl.hit.b = true; }
      for (const f of g.forts) if (f.alive && Math.hypot(f.x - p.x, f.z - p.z) < RANGE) inRange = true;
      ctl.pad.a = inRange; ctl.fire = inRange;
      // work through whatever the crates gave it
      if (p.w === 0 && chance(dt * 0.25)) for (let k = 5; k > 0; k--) if (p.ammo[k] > 0) { p.w = k; break; }
    }

    nextVoyage();
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => 'Voyage ' + g.voyage + ' \u00b7 ' + g.taken + (g.taken === 1 ? ' fort' : ' forts') + ' taken \u00b7 ' + g.sunk + ' sunk'
    };
  }

  AG.games.push({
    id: 'brine', title: 'Brinebound', music: 'brine', volume: 3, bloom: 0.14,
    genre: 'Ship combat adventure',
    tagline: 'Take a sloop into island bays bristling with shore guns. Silence every fort, sink what hunts you, haul in the plunder, then run for the beacon.',
    accent: '#3fd0e0', accent2: '#ffd166',
    controls: [['Sail', 'stick'], ['Fire', 'A'], ['Drop keg', 'B'], ['Weapon wheel (hold)', 'LB'], ['Next weapon', 'RB']],
    tips: 'Red rings show where enemy shot will land. Keep moving and they miss. Crates hold chain shot, rockets, mortars, fire and worse.',
    create
  });
})();
