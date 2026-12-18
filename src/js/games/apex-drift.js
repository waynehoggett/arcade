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
    { name: 'Palm Coast', sky: ['#1b6fd1', '#5fb4f0', '#bfe6ff'], fog: '#bfe1f5', ground: '#3f9a52', verge: '#58b35c', skirt: '#4aa655', road1: '#3a3d48', road2: '#424652', sun: [0.5, 0.7, 0.3], sunCol: '#fff4d6', amb: '#2c3848', skyl: '#86a8c8', hill: '#3f7fb0', hill2: '#2f9a6a', tree: 'palm', wall1: '#f2f2f2', wall2: '#e0364f' },
    { name: 'Amber Ridge', sky: ['#3a1c5c', '#c2506e', '#ffc27a'], fog: '#f0b48a', ground: '#b9783e', verge: '#c98b4c', skirt: '#b57a42', road1: '#3b3540', road2: '#443d49', sun: [0.85, 0.36, 0.2], sunCol: '#ffbf80', amb: '#3a2c48', skyl: '#8c6c90', hill: '#7a3f6a', hill2: '#a85a4a', tree: 'pine', wall1: '#f2f2f2', wall2: '#ff9f1c' },
    { name: 'Neon Harbour', sky: ['#03061a', '#0c1f52', '#28518f'], fog: '#16305c', ground: '#12283e', verge: '#1c3a52', skirt: '#173248', road1: '#23263a', road2: '#2a2e44', sun: [-0.4, 0.7, 0.45], sunCol: '#b8ccff', amb: '#1d2440', skyl: '#3a4f8a', hill: '#0a1638', hill2: '#102a5a', tree: 'tower', wall1: '#7df9ff', wall2: '#ff3d6e' }
  ];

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
  function buildMeshes() {
    M = {};
    let g = G3.geo(); g.jit = 0.03;
    const glass = '#141a2a', dark = '#15161c', trim = '#262832';
    g.paint = 1;
    g.box(0, 0.56, 0, 4.4, 0.5, 1.9, '#ffffff', 0.94);
    g.quad([2.2, 0.8, -0.9], [2.2, 0.8, 0.9], [0.7, 0.98, 0.84], [0.7, 0.98, -0.84], '#f0f0f0');
    g.quad([-2.2, 0.82, -0.9], [-2.2, 0.82, 0.9], [-1.3, 0.98, 0.84], [-1.3, 0.98, -0.84], '#e6e6e6');
    g.box(-0.3, 1.5, 0, 1.3, 0.1, 1.3, '#ffffff');
    g.box(-2.1, 1.42, 0, 0.5, 0.08, 1.9, '#ffffff');
    g.paint = 0;
    // cabin glass as a tapered block under the roof
    g.quad([0.7, 0.98, -0.82], [0.7, 0.98, 0.82], [0.3, 1.46, 0.64], [0.3, 1.46, -0.64], glass);
    g.quad([-1.3, 0.98, -0.82], [-1.3, 0.98, 0.82], [-0.92, 1.46, 0.64], [-0.92, 1.46, -0.64], glass);
    for (const s of [1, -1]) g.quad([0.7, 0.98, s * 0.82], [-1.3, 0.98, s * 0.82], [-0.92, 1.46, s * 0.64], [0.3, 1.46, s * 0.64], '#1c2438');
    for (const s of [1, -1]) { g.box(-2.05, 1.2, s * 0.75, 0.12, 0.4, 0.1, trim); }
    g.box(0, 0.3, 0, 4.5, 0.14, 1.96, trim);
    for (const wx of [1.42, -1.42]) for (const s of [1, -1]) g.rodZ(wx, 0.4, s * 0.92, 0.4, 0.34, 8, dark);
    for (const s of [1, -1]) { g.box(2.21, 0.62, s * 0.62, 0.06, 0.16, 0.42, '#fff6c9'); g.box(-2.21, 0.66, s * 0.6, 0.06, 0.16, 0.5, '#ff2d55'); }
    M.car = g.build();
    g = G3.geo(); g.disc(0, 0, 0, 1, 12, '#000000'); M.shadow = g.build();
    g = G3.geo(); g.paint = 1; g.cyl(0, 0, 0, 0.5, 2.4, 6, '#ffffff', 0); M.flame = g.build();
    M.world = null;
  }

  function buildWorld(T, th, R) {
    const g = G3.geo(); g.jit = 0.035;
    const n = T.n;
    const P = (i, off, up, fwd) => { i = ((i % n) + n) % n; fwd = fwd || 0; return [T.x[i] - T.tz[i] * off + T.tx[i] * fwd, T.y[i] + (up || 0), T.z[i] + T.tx[i] * off + T.tz[i] * fwd]; };
    const groundY = (i, off) => { const d = Math.abs(off) - WALL, y = T.y[((i % n) + n) % n]; return d < 18 ? lerp(y, y * 0.45, d / 18) : lerp(y * 0.45, -0.6, Math.min(1, (d - 18) / 34)); };
    const Q = (i, off) => { const k = ((i % n) + n) % n; return [T.x[k] - T.tz[k] * off, groundY(i, off), T.z[k] + T.tx[k] * off]; };
    g.disc(0, -0.7, 0, 1700, 28, th.ground);
    for (let i = 0; i < n; i++) {
      const j = i + 1, bend = Math.abs(T.curv[i]) > 0.0038;
      g.quad(P(i, -HALF), P(i, HALF), P(j, HALF), P(j, -HALF), (i >> 1) & 1 ? th.road1 : th.road2);
      for (const s of [1, -1]) {
        g.quad(P(i, s * (HALF - 0.75), 0.03), P(i, s * (HALF - 0.4), 0.03), P(j, s * (HALF - 0.4), 0.03), P(j, s * (HALF - 0.75), 0.03), '#e8e8ee');
        g.quad(P(i, s * HALF, 0.04), P(i, s * (HALF + 1.4), 0.1), P(j, s * (HALF + 1.4), 0.1), P(j, s * HALF, 0.04), bend ? (i & 1 ? '#e0364f' : '#f2f2f2') : th.verge);
        g.quad(P(i, s * (HALF + 1.4), 0.1), P(i, s * WALL, 0.1), P(j, s * WALL, 0.1), P(j, s * (HALF + 1.4), 0.1), th.verge);
        g.quad(P(i, s * WALL, 0), P(j, s * WALL, 0), P(j, s * WALL, 1.25), P(i, s * WALL, 1.25), (i >> 1) & 1 ? th.wall1 : th.wall2);
        g.quad(P(i, s * WALL, 1.25), P(j, s * WALL, 1.25), P(j, s * (WALL + 0.5), 1.25), P(i, s * (WALL + 0.5), 1.25), '#cfd3da');
        g.quad(P(i, s * (WALL + 0.5), 1.25), P(j, s * (WALL + 0.5), 1.25), Q(j, s * (WALL + 18)), Q(i, s * (WALL + 18)), th.skirt);
        g.quad(Q(i, s * (WALL + 18)), Q(j, s * (WALL + 18)), Q(j, s * (WALL + 52)), Q(i, s * (WALL + 52)), th.ground);
      }
      if (i % 4 < 2) g.quad(P(i, -0.16, 0.03), P(i, 0.16, 0.03), P(j, 0.16, 0.03), P(j, -0.16, 0.03), '#e8e8ee');
    }
    // start line, gantry and timing arches
    for (let k = 0; k < 14; k++) for (let r = 0; r < 2; r++) {
      const a = -HALF + k, f0 = r * 0.5, f1 = f0 + 0.5, p0 = P(0, a, 0.05), p1 = P(0, a + 1, 0.05), q0 = P(1, a, 0.05), q1 = P(1, a + 1, 0.05);
      const L = (p, q, f) => [lerp(p[0], q[0], f), lerp(p[1], q[1], f), lerp(p[2], q[2], f)];
      g.quad(L(p0, q0, f0), L(p1, q1, f0), L(p1, q1, f1), L(p0, q0, f1), (k + r) & 1 ? '#f2f2f2' : '#15161c');
    }
    const arch = (i, col, tall) => {
      for (const s of [1, -1]) { const b = P(i, s * (WALL + 0.25)); g.cyl(b[0], b[1], b[2], 0.4, tall, 6, '#5d6270'); }
      const a0 = P(i, -(WALL + 0.25), tall), a1 = P(i, WALL + 0.25, tall), b0 = P(i, -(WALL + 0.25), tall - 1.6), b1 = P(i, WALL + 0.25, tall - 1.6);
      const c0 = P(i, -(WALL + 0.25), tall, 0.8), c1 = P(i, WALL + 0.25, tall, 0.8), f0_ = P(i, -(WALL + 0.25), tall, -0.06), f1_ = P(i, WALL + 0.25, tall, -0.06);
      g.quad(a0, a1, b1, b0, col); g.quad(a0, a1, c1, c0, '#5d6270');
      for (let k = 0; k < 5; k++) { const f0 = 0.1 + k * 0.17, f1 = f0 + 0.09; const L = (p, q, f, dy) => [lerp(p[0], q[0], f), p[1] + dy, lerp(p[2], q[2], f)]; g.quad(L(f0_, f1_, f0, -0.4), L(f0_, f1_, f1, -0.4), L(f0_, f1_, f1, -1.2), L(f0_, f1_, f0, -1.2), '#f4f1ff'); }
    };
    arch(2, C.me, 8.5);
    for (let i = Math.floor(n / 4); i < n - 20; i += Math.floor(n / 4)) arch(i, th.wall2, 7.5);
    // grandstand beside the grid
    for (let k = 0; k < 4; k++) { const b = Q(8, WALL + 9 + k * 2.6); g.at(b[0], b[1], b[2], Math.atan2(T.tz[8], T.tx[8]), 1); g.box(0, 1 + k * 1.1, 0, 44, 1.1, 2.6, k & 1 ? '#8d93a1' : '#a9afbb'); for (let q = -9; q <= 9; q++) g.box(q * 2.2, 1.9 + k * 1.1, 0, 0.9, 0.9, 0.9, PAINT[(q + 20 + k) % PAINT.length]); g.at(0, 0, 0, 0, 1); }
    // scenery on the banks
    const count = th.tree === 'tower' ? 150 : 300;
    for (let k = 0; k < count; k++) {
      const i = Math.floor(R() * n), s = R() < 0.5 ? 1 : -1, off = s * (WALL + 4 + R() * 42), b = Q(i, off);
      g.at(b[0], b[1] - 0.2, b[2], R() * TAU, 0.8 + R() * 0.7);
      if (th.tree === 'palm') {
        const hgt = 6 + R() * 3, lean = (R() - 0.5) * 2;
        g.quad([-0.25, 0, 0], [0.25, 0, 0], [lean + 0.15, hgt, 0], [lean - 0.15, hgt, 0], '#8a6a3c'); g.quad([0, 0, -0.25], [0, 0, 0.25], [lean, hgt, 0.15], [lean, hgt, -0.15], '#75572f');
        for (let q = 0; q < 6; q++) { const a = q / 6 * TAU; g.tri([lean, hgt, 0], [lean + Math.cos(a) * 3, hgt - 1, Math.sin(a) * 3], [lean + Math.cos(a + 0.6) * 2, hgt + 0.3, Math.sin(a + 0.6) * 2], q & 1 ? '#2f8f45' : '#3fae55'); }
      } else if (th.tree === 'pine') {
        g.cyl(0, 0, 0, 0.3, 1.6, 5, '#5c3a24'); g.cyl(0, 1.2, 0, 2.2, 3.4, 6, '#2f6a45', 0); g.cyl(0, 3.2, 0, 1.6, 3, 6, '#3a7d50', 0); g.cyl(0, 5, 0, 1, 2.4, 6, '#4a9060', 0);
      } else {
        const hgt = 8 + R() * 26, w = 4 + R() * 5;
        g.box(0, hgt / 2, 0, w, hgt, w, pick(['#1c2c50', '#22335c', '#182644']));
        for (let q = 1; q < hgt / 3; q++) g.box(0, q * 3, 0, w + 0.1, 0.5, w + 0.1, q % 2 ? '#7df9ff' : '#ffd166');
      }
      g.at(0, 0, 0, 0, 1);
    }
    // lamp posts on the outside of the loop
    for (let i = 6; i < n; i += 14) { const b = P(i, -(WALL + 1)); g.cyl(b[0], b[1], b[2], 0.14, 6.5, 4, '#5d6270'); const t = P(i, -(WALL - 1), 6.5); g.box(t[0], t[1], t[2], 0.9, 0.3, 0.9, '#fff3c4'); }
    M.world = g.build(M.world);
  }

  function create() {
    if (G3.ok && !M) buildMeshes();
    const pops = new AG.Popups(), banner = new AG.Banner(), parts = new AG.Particles3(300);
    const g = {
      score: 0, over: false, race: 0, t: 0, phase: 'grid', phaseT: 0, theme: THEMES[0], T: null, seed: Math.floor(rand(1, 99999)),
      s: 0, lat: 0, v: 0, steer: 0, slip: 0, drift: 0, charge: 0, boost: 0, lap: 0, dist: 0, pos: 8, place: 8, raceT: 0, scrape: 0, bumpT: 0, loose: 0,
      cars: [], camA: 0, camX: 0, camY: 0, camZ: 0, wins: 0, best: 8, fin: false, overtakes: 0, mini: null, mtn: null, count: 3, skidT: 0
    };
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
      const th = g.theme, r2 = AG.u.rng(g.race * 31 + 5);
      g.mtn = gfx.layer(2048, 300, (c, w, h) => {
        for (let layer = 0; layer < 2; layer++) {
          c.beginPath(); c.moveTo(0, h);
          const base = layer ? 200 : 110; let y = base; const pts = [];
          for (let x = 0; x <= w; x += 64) { y = clamp(y + (r2() - 0.5) * (layer ? 50 : 120), base - 100, base + 60); pts.push(y); }
          pts[pts.length - 1] = pts[0];
          pts.forEach((py, q) => c.lineTo(q * 64, py)); c.lineTo(w, h); c.closePath();
          c.fillStyle = layer ? th.hill2 : th.hill; c.fill();
        }
      });
      g.phase = 'grid'; g.phaseT = 0;
      banner.show('RACE ' + g.race, th.name + ' \u00b7 ' + LAPS + ' laps \u00b7 finish in the top three', C.me, 2.4);
    }

    function addScore(n, label, col) { g.score += n; if (label) pops.add(W / 2, H * 0.6, label + ' +' + AG.u.fmt(n), col || '#fff', 40); }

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
          if (g.scrape <= 0) { g.scrape = 0.12; sfx.bump(); AG.input.rumble(0.7, 0.5, 130); fx.shake(0.16); at(g.s, g.lat, O); parts.burst(O.x, O.y + 0.6, O.z, C.gold, 8, 9, { life: 0.35, size: 0.22, add: true }); }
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
            at(g.s, (g.lat + r.lat) / 2, O); parts.burst(O.x, O.y + 0.7, O.z, C.gold, 8, 8, { life: 0.3, size: 0.2, add: true });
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
    const TINT = { tint: '#fff', emis: 0 }, SH = { alpha: 0.34, emis: 1 }, FL = { tint: '#ffd166', emis: 1, add: true, alpha: 0.9 };
    function drawCar(s, lat, slip, steer, col, hit) {
      at(s, lat, O);
      G3.draw(M.shadow, G3.at(O.x, O.y + 0.07, O.z, O.a + slip, O.pitch, 0, 2.7, 1, 1.35), SH);
      TINT.tint = col; TINT.emis = hit ? 0.6 : 0;
      G3.draw(M.car, G3.at(O.x, O.y + 0.05, O.z, O.a + slip, O.pitch, clamp(steer * 0.07 + slip * 0.12, -0.14, 0.14), 1), TINT);
    }
    function draw(c) {
      const th = g.theme, sp = g.v / VMAX;
      if (!G3.ok) { G3.unavailable(c); return; }
      at(g.s, g.lat, O);
      const px = O.x, py = O.y, pz = O.z;
      eye[0] = g.camX; eye[1] = g.camY + (g.phase === 'grid' ? Math.max(0, 2.4 - g.phaseT) * 2 : 0); eye[2] = g.camZ;
      tgt[0] = px + Math.cos(g.camA) * 9; tgt[1] = py + 1.2; tgt[2] = pz + Math.sin(g.camA) * 9;
      const okGl = G3.begin({ eye, target: tgt, fov: 60 + sp * 9 + (g.boost > 0 ? 6 : 0), near: 0.6, far: 1500, sun: th.sun, sunCol: th.sunCol, amb: th.amb, sky: th.skyl, fog: th.fog, fogNear: 160, fogFar: 760, time: g.t });
      // sky, sun and far hills sit behind the 3D frame, lined up with its horizon
      G3.project(eye[0] + Math.cos(g.camA) * 4000, 0, eye[2] + Math.sin(g.camA) * 4000, PT);
      const hy = clamp(PT.vis ? PT.y : H * 0.45, 120, H - 200);
      const sky = c.createLinearGradient(0, 0, 0, hy);
      sky.addColorStop(0, th.sky[0]); sky.addColorStop(0.6, th.sky[1]); sky.addColorStop(1, th.sky[2]);
      c.fillStyle = sky; c.fillRect(0, 0, W, hy + 2);
      c.fillStyle = th.fog; c.fillRect(0, hy, W, H - hy);
      const pan = ((g.camA / TAU) % 1 + 1) % 1;
      const sunX = ((0.3 - pan + 1.5) % 1) * W * 2 - W * 0.5;
      gfx.glow(c, sunX, hy - 210, 260, th.sunCol, 0.8);
      c.fillStyle = th.sunCol; c.beginPath(); c.arc(sunX, hy - 210, 66, 0, TAU); c.fill();
      const mx = -pan * 4096 % 2048;
      for (let k = 0; k < 3; k++) c.drawImage(g.mtn, mx + k * 2048, hy - 298);
      if (!okGl) return;
      G3.draw(M.world, null);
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
    id: 'apex', title: 'Apex Drift', music: 'apex', volume: 3, bloom: 0.3,
    genre: 'Circuit drift racer',
    tagline: 'Three laps, seven rivals and a new circuit every race. Tap the brake in a bend to throw the tail out, hold the slide, then fire out of the corner on a burst of boost.',
    accent: '#ff3d6e', accent2: '#ffd166',
    controls: [['Steer', 'stick'], ['Accelerate', 'RT'], ['Brake / drift', 'LT']],
    tips: 'Start a slide early, steer into it, and let go when the road straightens.',
    create
  });
})();
