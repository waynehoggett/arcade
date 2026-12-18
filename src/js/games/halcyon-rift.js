'use strict';
/* Halcyon Rift: anti-gravity circuit racing. Eight circuits across four venues, three speed classes, seven rivals,
   pick-up weapons, a shield that walls and weapons wear down, championships, medals, records and a time trial.
   Everything a craft does happens in track space (distance along the circuit, metres right of the centre line,
   heading relative to the track), so nothing can leave the world; the same physics drives the player and the rivals. */
(function () {
  const { clamp, rand, pick, chance, TAU, lerp, damp } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx, G3 = AG.gl3d;
  const ID = 'rift', DS = 5, HOVER = 1.15, GRAV = 46, LAPS = 3, NCARS = 8;
  const PTS = [10, 8, 6, 5, 4, 3, 2, 1];
  const PLACE = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
  const C = { ink: '#060810', panel: 'rgba(8,11,20,0.72)', line: 'rgba(255,255,255,0.14)', text: '#e9edf5', dim: '#8f98ad', gold: '#f2c86b', silver: '#c9d2e0', bronze: '#d08a5a', warn: '#ff5a4d', good: '#6fe0b0', me: '#f4f1ea' };

  /* speed classes: top speed, thrust, how hard the rivals push, and which circuits make up the championship */
  const TIERS = [
    { name: 'Ember Class', short: 'EMBER', vmax: 64, acc: 25, pace: 0.915, margin: 0.80, err: 1.0, col: '#f09a5a', races: [0, 2, 4, 1] },
    { name: 'Gale Class', short: 'GALE', vmax: 80, acc: 30, pace: 0.945, margin: 0.86, err: 0.7, col: '#5fd0c0', races: [0, 2, 4, 6, 1, 3] },
    { name: 'Zenith Class', short: 'ZENITH', vmax: 96, acc: 35, pace: 0.962, margin: 0.91, err: 0.45, col: '#bfa2f5', races: [0, 2, 4, 6, 1, 3, 5, 7] }
  ];
  const TRACK_TIER = [0, 0, 0, 1, 0, 2, 1, 2];     // the class that first opens each circuit

  /* the four craft: top speed, thrust, turn rate, grip and shield, as multipliers */
  const CRAFT = [
    { name: 'Kestrel', blurb: 'Even-handed all-rounder. Forgives mistakes.', speed: 1.0, acc: 1.0, turn: 1.0, grip: 5.2, shield: 100, bars: [3, 3, 3, 3], lock: 0 },
    { name: 'Marlin', blurb: 'Light and darting. Turns on a coin, bruises easily.', speed: 0.975, acc: 1.14, turn: 1.14, grip: 6.2, shield: 82, bars: [2, 4, 5, 2], lock: 0 },
    { name: 'Bastion', blurb: 'Twin-hull bruiser. Shrugs off walls, slow to turn.', speed: 1.015, acc: 0.88, turn: 0.9, grip: 4.6, shield: 135, bars: [4, 2, 2, 5], lock: 1 },
    { name: 'Zephyr', blurb: 'A blade with an engine. Fastest thing on the grid.', speed: 1.045, acc: 1.0, turn: 0.97, grip: 5.0, shield: 86, bars: [5, 3, 3, 2], lock: 2 }
  ];
  const STAT = ['SPEED', 'THRUST', 'HANDLING', 'SHIELD'];

  /* rivals: name, craft, livery (primary, secondary, accent, pattern) and how good they are */
  const RIVALS = [
    { name: 'VARROW', craft: 3, liv: ['#b3262e', '#e9e4da', '#1b1d24', 1], skill: 1.0 },
    { name: 'OKEDE', craft: 0, liv: ['#e0a422', '#20242e', '#f2efe6', 0], skill: 0.988 },
    { name: 'TANSY', craft: 1, liv: ['#2f8f6a', '#e8e6dc', '#12261f', 2], skill: 0.976 },
    { name: 'BRILL', craft: 2, liv: ['#3a66c4', '#d7dbe6', '#0f1830', 1], skill: 0.964 },
    { name: 'QUAINE', craft: 0, liv: ['#7b4bb8', '#e6dff2', '#1c1230', 2], skill: 0.952 },
    { name: 'MOROZ', craft: 1, liv: ['#d9dde4', '#2b6f8a', '#10202a', 0], skill: 0.94 },
    { name: 'HALE', craft: 2, liv: ['#c4622a', '#2a2623', '#f0d9b8', 2], skill: 0.928 }
  ];
  const MY_LIV = ['#f1ede4', '#1f8f96', '#e8703a', 0];

  /* pick-ups: one held at a time. X uses it, Y feeds it to the shield instead. */
  const ITEMS = [null,
    { id: 'lance', name: 'LANCE', col: '#ffb45e', tip: 'Straight bolt' },
    { id: 'seeker', name: 'SEEKER', col: '#ff6a8a', tip: 'Hunts the craft ahead' },
    { id: 'snare', name: 'SNARE', col: '#c9e04a', tip: 'Dropped behind you' },
    { id: 'shock', name: 'SHOCKRING', col: '#7fc8ff', tip: 'Blast all around' },
    { id: 'aegis', name: 'AEGIS', col: '#8fe8d8', tip: 'Six seconds untouchable' },
    { id: 'surge', name: 'SURGE', col: '#fff0a8', tip: 'Raw thrust' },
    { id: 'leech', name: 'LEECH', col: '#c79bff', tip: 'Drains the craft ahead' }
  ];

  /* ---------- venues: sky, light, what lies below the deck, and the colours the builder uses ---------- */
  const VENUES = [
    { name: 'Saltmere Quay', mood: 'Dusk over a working harbour', ground: 0,
      zen: '#15233c', hor: '#c98a66', fog: '#84707a', sun: [0.84, 0.21, 0.5], sunC: '#ffb27a', sunCol: '#ffc493', amb: '#272c3e', sky: '#53617d',
      skyP: [0.22, 0.8, 0, 1.5], aur: '#000000', fogNear: 240, fogFar: 1700, g1: '#0c2733', g2: '#18404c',
      roadA: '#1b2029', roadB: '#252b37', edge: '#ffb15c', pad: '#ffcf6a', accent: '#55cdbf', wallA: '#3d4554', wallB: '#2d3441', trim: '#c9cdd6', pylon: '#3a4150', tun: ['#2a303c', '#333a48', '#20252f'], amb2D: '#ffd9b0' },
    { name: 'Cinder Maw', mood: 'Night inside a live caldera', ground: 1,
      zen: '#090607', hor: '#521c10', fog: '#2c1410', sun: [-0.3, 0.62, 0.4], sunC: '#000000', sunCol: '#ff9a62', amb: '#2a2226', sky: '#4a2a26',
      skyP: [0.35, 0.55, 0, 0], aur: '#000000', fogNear: 200, fogFar: 1500, g1: '#0b0809', g2: '#1c1312',
      roadA: '#1a181c', roadB: '#242127', edge: '#ff7a3c', pad: '#ffd070', accent: '#ffb35c', wallA: '#3a3336', wallB: '#2a2528', trim: '#b9aaa0', pylon: '#2c2729', tun: ['#2b2426', '#352c2e', '#1f1a1c'], amb2D: '#ff9a5a' },
    { name: 'Glacier Vault', mood: 'Polar night under the aurora', ground: 2,
      zen: '#040a1b', hor: '#14345a', fog: '#11294a', sun: [0.35, 0.7, -0.45], sunC: '#000000', sunCol: '#a9c8ff', amb: '#1d2740', sky: '#3c5a86',
      skyP: [1.0, 0.0, 1.0, 0], aur: '#3fe0a0', fogNear: 230, fogFar: 1700, g1: '#0b1f33', g2: '#5f7592',
      roadA: '#171d2a', roadB: '#202838', edge: '#7fe6d2', pad: '#ffe08a', accent: '#8fb8ff', wallA: '#3a4660', wallB: '#2a344a', trim: '#cfe0f0', pylon: '#33405a', tun: ['#26324a', '#30405c', '#1b2538'], amb2D: '#9fe8d8' },
    { name: 'Cirrus Reach', mood: 'First light above the cloud sea', ground: 3,
      zen: '#131f44', hor: '#b9797a', fog: '#6f5f7c', sun: [-0.78, 0.16, -0.58], sunC: '#ffc08a', sunCol: '#ffc9a0', amb: '#2a2e4a', sky: '#5d6a94',
      skyP: [0.3, 0.9, 0, 1.0], aur: '#000000', fogNear: 320, fogFar: 2300, g1: '#3c3a62', g2: '#b98f98',
      roadA: '#1e2230', roadB: '#282d3e', edge: '#ff9f7a', pad: '#ffd880', accent: '#7fb6ff', wallA: '#424a62', wallB: '#32394e', trim: '#e6dcd6', pylon: '#3d4560', tun: ['#2c3348', '#363e58', '#222838'], amb2D: '#ffd0b8' }
  ];

  /* ---------- circuits, written as a driver would describe them ----------
     S(length, climb, extras)   R / L(degrees, radius, climb, extras)
     extras: fit (the two straights the solver stretches to close the loop), sp speed pads, wp weapon pads (fractions
     along the piece, or [fraction, metres right]), ch recharge lane on that side, cov 1 tunnel / 2 open ribs,
     br [from, to] hard-light span, drop [fraction, height]. */
  const S = (len, dy, o) => ['S', len, 0, dy || 0, o || {}], R = (deg, r, dy, o) => ['R', deg, r, dy || 0, o || {}], L = (deg, r, dy, o) => ['L', deg, r, dy || 0, o || {}];
  const TRACKS = [
    { name: 'Tidewall Loop', venue: 0, hw: 14, y0: 20, blurb: 'Wide and flowing. Learn the air brakes here.', el: [
      S(210, 0, { sp: [0.55] }), R(90, 150, 5), S(180, 3, { fit: 1, wp: [0.5] }), R(60, 105, 2), L(45, 120, 0, { cov: 2 }), R(75, 95, -3),
      S(260, -5, { cov: 1, fit: 1, sp: [0.8] }), R(45, 130, 0), L(30, 160, 0), R(75, 115, -2, { wp: [0.5] }), S(170, 0, { drop: [0.4, 7] }), R(90, 110, 0), S(230, 0, { ch: 1 })] },
    { name: 'Breakwater Run', venue: 0, hw: 13, y0: 24, blurb: 'A hairpin at the sea wall and a long tunnel home.', el: [
      S(190, 0, { sp: [0.5] }), R(45, 130, 2), S(90, 2), L(45, 130, 2, { wp: [0.5] }), S(160, 4, { cov: 2 }), R(180, 54, 2),
      S(230, -6, { fit: 1, drop: [0.3, 8], sp: [0.75] }), L(60, 95, 0), R(60, 95, 0, { wp: [0.5] }), S(140, 0), L(40, 120, 0), R(40, 120, 0), R(90, 76, -2), S(170, -2, { cov: 1, fit: 1 }), R(90, 110, 0), S(200, 0, { ch: -1 })] },
    { name: 'Ashfall Ring', venue: 1, hw: 13.5, y0: 26, blurb: 'Fast and open, with a leap over the vents.', el: [
      S(220, 0, { sp: [0.5] }), L(90, 110, 4), S(130, 4, { fit: 1, wp: [0.4] }), L(45, 90, 0), R(45, 90, 0), L(90, 82, -2, { cov: 2 }),
      S(280, -6, { fit: 1, drop: [0.35, 9], br: [0.42, 0.6], sp: [0.85] }), L(60, 90, 0), R(60, 90, 0, { wp: [0.5] }), L(135, 75, 2), R(45, 120, 0), S(110, -2, { cov: 1 }), L(90, 96, 0), S(190, 0, { ch: 1 })] },
    { name: 'Magma Stair', venue: 1, hw: 12.5, y0: 62, blurb: 'Switchbacks down the crater wall, then the long climb out.', el: [
      S(160, 0, { sp: [0.5] }), R(90, 62, -4), S(90, -7, { wp: [0.5] }), L(180, 46, -5), S(110, -7, { fit: 1, drop: [0.3, 6] }), R(180, 46, -8), S(90, -8, { sp: [0.5] }),
      R(60, 90, -6), S(240, 22, { cov: 1, fit: 1, wp: [0.6] }), R(90, 74, 8), L(45, 95, 5), R(45, 95, 5, { cov: 2 }), R(120, 84, 8), S(180, 3, { ch: -1 })] },
    { name: 'Rimefall', venue: 2, hw: 13.5, y0: 22, blurb: 'One great banked sweep and an ice-cave sprint.', el: [
      S(220, 0, { sp: [0.5] }), R(180, 150, 10, { wp: [0.5] }), S(170, 0, { fit: 1, sp: [0.6] }), L(60, 86, -2), R(60, 86, -2), S(100, 0, { wp: [0.5] }), R(120, 76, -2),
      S(220, -4, { cov: 1, fit: 1, drop: [0.72, 6] }), L(30, 150, 0), R(90, 92, 0, { cov: 2 }), S(200, 0, { ch: 1 })] },
    { name: 'Aurora Cut', venue: 2, hw: 13, y0: 16, blurb: 'A figure of eight: the bridge crosses its own straight.', el: [
      S(220, 0, { sp: [0.3] }), R(90, 110, 2, { wp: [0.5] }), S(80, 2), R(90, 92, 4), S(60, 4), R(90, 104, 8, { cov: 2 }), S(300, 4, { fit: 1, sp: [0.25] }),
      L(90, 100, 0, { wp: [0.5] }), S(120, -4, { fit: 1, cov: 1 }), L(60, 84, -4), R(60, 84, -4), L(180, 64, -6), S(70, -6, { drop: [0.2, 6] }), L(60, 115, 0), R(60, 115, 0), S(240, 0, { ch: -1, sp: [0.2] })] },
    { name: 'Updraft', venue: 3, hw: 14, y0: 40, blurb: 'Long climbs, long falls, light bridges over open sky.', el: [
      S(240, 0, { sp: [0.5] }), L(100, 160, 12), S(140, 6, { fit: 1, wp: [0.5] }), R(40, 130, 2), L(120, 98, 4, { cov: 2 }),
      S(250, -10, { fit: 1, drop: [0.25, 10], br: [0.33, 0.58], sp: [0.9] }), L(90, 118, -4, { wp: [0.5] }), R(50, 105, -2), L(100, 86, -2), S(140, -4, { cov: 1 }), L(40, 170, 0), S(180, 0, { ch: 1 })] },
    { name: 'Halcyon Crown', venue: 3, hw: 13, y0: 44, blurb: 'The long one. Everything the Rift can throw at you.', el: [
      S(230, 0, { sp: [0.5] }), R(60, 150, 6), L(60, 150, 6, { wp: [0.5] }), S(130, 2, { cov: 2 }), R(150, 64, -4), S(200, -10, { fit: 1, drop: [0.3, 10], br: [0.38, 0.6], sp: [0.9] }),
      L(90, 86, -2), R(90, 86, 0, { wp: [0.5] }), R(90, 105, 4), S(180, 2, { cov: 1, fit: 1, sp: [0.6] }), L(45, 96, 0), R(45, 96, 0), R(120, 66, -2, { wp: [0.3] }), S(220, 0, { ch: -1 })] }
  ];

  /* turn a description into an evenly sampled closed loop with banking, pads and covered stretches */
  function buildTrack(ti) {
    const D = TRACKS[ti];
    if (D.T) return D.T;
    const els = D.el.map(e => ({ k: e[0], a: e[1], r: e[2], dy: e[3], o: e[4] }));
    let h = 0;
    for (const e of els) { e.h0 = h; if (e.k !== 'S') h += (e.k === 'R' ? 1 : -1) * e.a * Math.PI / 180; e.h1 = h; e.sg = e.k === 'R' ? 1 : -1; }
    // close the loop: stretch the two marked straights until the end meets the start
    const fits = els.filter(e => e.o.fit);
    let ex = 0, ez = 0;
    for (const e of els) {
      if (e.o.fit) continue;
      if (e.k === 'S') { ex += Math.cos(e.h0) * e.a; ez += Math.sin(e.h0) * e.a; }
      else { ex += e.r * e.sg * (Math.sin(e.h1) - Math.sin(e.h0)); ez -= e.r * e.sg * (Math.cos(e.h1) - Math.cos(e.h0)); }
    }
    if (fits.length === 2) {
      const a = fits[0], b = fits[1], ax = Math.cos(a.h0), az = Math.sin(a.h0), bx = Math.cos(b.h0), bz = Math.sin(b.h0), det = ax * bz - az * bx;
      if (Math.abs(det) > 0.05) { a.a = Math.max(30, (-ex * bz + ez * bx) / det); b.a = Math.max(30, (-ax * ez + az * ex) / det); }
    }
    // walk it at two-metre steps
    const px = [], pz = [], py = [], pe = [], RAW = 2;
    let x = 0, z = 0, y = 0;
    els.forEach((e, ei) => {
      const len = e.k === 'S' ? e.a : e.r * e.a * Math.PI / 180, m = Math.max(2, Math.round(len / RAW));
      e.raw0 = px.length; e.len = len;
      for (let q = 0; q < m; q++) {
        const f = q / m, ease = f * f * (3 - 2 * f);
        let X, Z;
        if (e.k === 'S') { X = x + Math.cos(e.h0) * len * f; Z = z + Math.sin(e.h0) * len * f; }
        else { const hh = e.h0 + (e.h1 - e.h0) * f; X = x + e.r * e.sg * (Math.sin(hh) - Math.sin(e.h0)); Z = z - e.r * e.sg * (Math.cos(hh) - Math.cos(e.h0)); }
        let Y = y + e.dy * ease;
        if (e.o.drop) { const d = (f - e.o.drop[0]) * len, k = clamp(d / 24, 0, 1), up = clamp((d + 30) / 30, 0, 1); Y += (d < 0 ? up * up * 1.4 : 1.4) - e.o.drop[1] * k * k * (3 - 2 * k) - (d > 0 ? Math.min(1.4, d * 0.2) : 0); }
        px.push(X); pz.push(Z); py.push(Y); pe.push(ei + f);
      }
      if (e.k === 'S') { x += Math.cos(e.h0) * len; z += Math.sin(e.h0) * len; }
      else { x += e.r * e.sg * (Math.sin(e.h1) - Math.sin(e.h0)); z -= e.r * e.sg * (Math.cos(e.h1) - Math.cos(e.h0)); }
      y += e.dy - (e.o.drop ? e.o.drop[1] : 0);
      e.raw1 = px.length;
    });
    const N = px.length;
    // whatever height is left over is shared round the lap; any gap the solver could not close is shared the same way
    for (let i = 0; i < N; i++) { const f = i / N; py[i] -= y * f; px[i] -= x * f; pz[i] -= z * f; }
    const smooth = (arr, passes) => { for (let p = 0; p < passes; p++) { let prev = arr[N - 1], first = arr[0]; for (let i = 0; i < N; i++) { const cur = arr[i], nx = i === N - 1 ? first : arr[i + 1]; arr[i] = (prev + cur * 2 + nx) / 4; prev = cur; } } };
    smooth(px, 60); smooth(pz, 60); smooth(py, 24);
    // resample to even steps
    const cum = [0]; let len = 0;
    for (let i = 1; i <= N; i++) { len += Math.hypot(px[i % N] - px[i - 1], pz[i % N] - pz[i - 1]); cum.push(len); }
    const n = Math.round(len / DS), step = len / n, F = () => new Float32Array(n);
    const T = { ti, n, L: len, step, hw: D.hw, x: F(), y: F(), z: F(), tx: F(), tz: F(), head: F(), curv: F(), bank: F(), slope: F(), need: F(), carry: F(), line: F(),
      Rx: F(), Ry: F(), Rz: F(), Nx: F(), Ny: F(), Nz: F(), cover: new Uint8Array(n), bridge: new Uint8Array(n), segPads: new Array(n).fill(null), pads: [], chargeMid: -1, chargeLat: 0, chargeLen: 0, lights: [], map: null };
    const rawAt = new Float32Array(n);
    let j = 0, ymin = 1e9;
    for (let i = 0; i < n; i++) {
      const d = i * step;
      while (cum[j + 1] < d) j++;
      const f = (d - cum[j]) / (cum[j + 1] - cum[j] || 1), a = j % N, b = (j + 1) % N;
      T.x[i] = lerp(px[a], px[b], f); T.z[i] = lerp(pz[a], pz[b], f); T.y[i] = lerp(py[a], py[b], f); rawAt[i] = j + f;
      ymin = Math.min(ymin, T.y[i]);
    }
    for (let i = 0; i < n; i++) T.y[i] += D.y0 - Math.min(0, ymin + D.y0 - 9);
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n, b = (i + 1) % n, dx = T.x[b] - T.x[a], dz = T.z[b] - T.z[a], l = Math.hypot(dx, dz) || 1;
      T.tx[i] = dx / l; T.tz[i] = dz / l; T.head[i] = Math.atan2(dz, dx); T.slope[i] = (T.y[b] - T.y[a]) / (2 * step);
    }
    const raw = F();
    for (let i = 0; i < n; i++) { let d = T.head[(i + 2) % n] - T.head[(i + n - 2) % n]; d = Math.atan2(Math.sin(d), Math.cos(d)); raw[i] = d / (4 * step); }
    let maxC = 0;
    for (let i = 0; i < n; i++) {
      let s1 = 0, s2 = 0, s3 = 0;
      for (let k = -1; k <= 1; k++) s1 += raw[(i + k + n) % n];
      for (let k = -6; k <= 6; k++) s2 += raw[(i + k + n) % n];
      for (let k = -5; k <= 11; k++) s3 += raw[(i + k + n) % n];
      T.curv[i] = s1 / 3; maxC = Math.max(maxC, Math.abs(T.curv[i]));
      T.bank[i] = clamp(s2 / 13 * 24, -0.42, 0.42);
      T.line[i] = clamp(s3 / 17 * 520, -(D.hw - 4.6), D.hw - 4.6);
    }
    T.maxC = maxC;
    for (let i = 0; i < n; i++) {
      const cb = Math.cos(T.bank[i]), sb = Math.sin(T.bank[i]);
      T.carry[i] = 0.15 + Math.abs(T.bank[i]) * 0.5; T.need[i] = Math.abs(T.curv[i]) * (1 - T.carry[i]);
      T.Rx[i] = -T.tz[i] * cb; T.Ry[i] = -sb; T.Rz[i] = T.tx[i] * cb; T.Nx[i] = -T.tz[i] * sb; T.Ny[i] = cb; T.Nz[i] = T.tx[i] * sb;
    }
    // features: find where each piece landed after smoothing
    const at = (e, f) => { const r = e.raw0 + (e.raw1 - e.raw0) * f; let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (rawAt[m] < r) lo = m + 1; else hi = m; } return lo % n; };
    const addPad = (i0, segs, l0, l1, kind) => {
      const p = { id: T.pads.length, kind, i0, segs, s0: i0 * step, len: segs * step, l0, l1, lat: (l0 + l1) / 2, s: (i0 + segs / 2) * step, cool: 0 };
      for (let k = 0; k < segs; k++) { const i = (i0 + k) % n; if (i === 0 || i === n - 1) return; const list = T.segPads[i]; if (list) for (const q of list) if (l0 < q.l1 && l1 > q.l0) return; }
      for (let k = 0; k < segs; k++) { const i = (i0 + k) % n; (T.segPads[i] || (T.segPads[i] = [])).push(p); T.segPads[i].sort((u, v) => u.l0 - v.l0); }
      T.pads.push(p);
    };
    for (const e of els) {
      const o = e.o;
      if (o.cov) { const a = at(e, 0.08), b = at(e, 0.92); for (let i = a; i !== b; i = (i + 1) % n) T.cover[i] = o.cov; }
      if (o.br) { const a = at(e, o.br[0]), b = at(e, o.br[1]); for (let i = a; i !== b; i = (i + 1) % n) T.bridge[i] = 1; }
      if (o.ch) { const a = at(e, 0.12), b = at(e, 0.88), segs = (b - a + n) % n; addPad(a, segs, o.ch > 0 ? D.hw - 7.2 : -(D.hw - 1.6), o.ch > 0 ? D.hw - 1.6 : -(D.hw - 7.2), 3); T.chargeMid = ((a + segs / 2) % n) * step; T.chargeLat = o.ch * (D.hw - 4.4); T.chargeLen = segs * step; }
      for (const q of o.sp || []) { const f = q.length ? q[0] : q, lat = q.length ? q[1] : 0; addPad(at(e, f), 3, lat - 2.7, lat + 2.7, 1); }
      for (const q of o.wp || []) { const i0 = at(e, q); for (const lat of [-D.hw * 0.52, 0, D.hw * 0.52]) addPad(i0, 2, lat - 2.2, lat + 2.2, 2); }
    }
    T.padS = T.pads.filter(p => p.kind !== 3).sort((u, v) => u.s - v.s);
    // a chart for the corner of the screen
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); }
    T.box = { x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 };
    D.T = T;
    return T;
  }
  /* centre-line height (smooth, so a craft's vertical speed is smooth too), slope, bend and banking at distance s */
  function trk(T, s, o) {
    const f0 = (((s % T.L) + T.L) % T.L) / T.step, i = Math.min(T.n - 1, Math.floor(f0)), j = (i + 1) % T.n, f = f0 - i, st = T.step;
    const f2 = f * f, f3 = f2 * f, m0 = T.slope[i] * st, m1 = T.slope[j] * st;
    o.i = i; o.f = f;
    o.y = (2 * f3 - 3 * f2 + 1) * T.y[i] + (f3 - 2 * f2 + f) * m0 + (-2 * f3 + 3 * f2) * T.y[j] + (f3 - f2) * m1;
    o.slope = ((6 * f2 - 6 * f) * T.y[i] + (3 * f2 - 4 * f + 1) * m0 + (-6 * f2 + 6 * f) * T.y[j] + (3 * f2 - 2 * f) * m1) / st;
    o.curv = lerp(T.curv[i], T.curv[j], f); o.bank = lerp(T.bank[i], T.bank[j], f); o.carry = lerp(T.carry[i], T.carry[j], f);
    return o;
  }
  /* world position of a point lat metres right of the centre line and up metres off the deck */
  function spot(T, s, lat, up, o) {
    trk(T, s, o);
    const i = o.i, j = (i + 1) % T.n, f = o.f;
    let tx = lerp(T.tx[i], T.tx[j], f), tz = lerp(T.tz[i], T.tz[j], f); const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const cb = Math.cos(o.bank), sb = Math.sin(o.bank);
    o.x = lerp(T.x[i], T.x[j], f) - tz * (lat * cb + up * sb); o.z = lerp(T.z[i], T.z[j], f) + tx * (lat * cb + up * sb); o.y += -lat * sb + up * cb;
    o.a = Math.atan2(tz, tx); o.pitch = Math.atan(o.slope);
    return o;
  }

  /* ---------- surfaces shaded per pixel ----------
     The deck mesh carries track coordinates where a colour would go (metres right, metres along, kind of surface),
     so the shader can draw seams, the luminous edge, moving chevrons and the hard-light spans exactly. */
  const mat = body => (G3.ok ? G3.material(body) : null);
  const SKYFN = `
  uniform vec3 uZen, uHor, uSunD, uSunC, uAur; uniform vec4 uSkyP;
  vec3 skyAt(vec3 d) { return mix(uHor, uZen, pow(clamp(d.y, 0.0, 1.0), 0.5)); }
  `;
  const SKY = mat(SKYFN + `
  void main() {
    vec3 d = normalize(vW - uEye); float h = d.y, t = uTime;
    vec3 col = skyAt(d);
    col = mix(col, uFog, smoothstep(0.1, -0.03, h));
    float sd = max(dot(d, uSunD), 0.0);
    col += uSunC * (pow(sd, 6.0) * 0.12 + pow(sd, 64.0) * 0.3) * uSkyP.w;
    col += uSunC * smoothstep(0.99935, 0.9996, sd) * uSkyP.w;
    vec2 q = normalize(d.xz + vec2(0.00001));
    if (uSkyP.x > 0.0 && h > 0.0) {
      vec2 sp = d.xz / (0.3 + h) * 70.0, ip = floor(sp); float r = hash(ip);
      vec2 fp = fract(sp) - 0.5 - (vec2(hash(ip + 3.1), hash(ip + 7.7)) - 0.5) * 0.7;
      float st = step(0.9, r) * smoothstep(0.1, 0.0, length(fp)) * (0.55 + 0.45 * sin(t * (1.0 + r * 3.0) + r * 40.0));
      col += vec3(0.8, 0.9, 1.0) * st * uSkyP.x * smoothstep(0.0, 0.3, h);
    }
    if (uSkyP.y > 0.0) {
      vec2 cp = d.xz / (0.2 + max(h, 0.0)) * 1.3 + vec2(t * 0.004, 0.0);
      float c = smoothstep(0.46, 0.82, fbm(cp * vec2(0.8, 2.4))) * smoothstep(0.0, 0.2, h);
      col = mix(col, mix(uHor * 1.05, uSunC * 0.8 + uHor * 0.3, pow(sd, 4.0) * 0.55) * (0.55 + 0.3 * min(uSkyP.w, 1.0)), c * uSkyP.y * 0.7);
    }
    if (uSkyP.z > 0.0 && h > 0.02) {
      float band = 0.0;
      for (int i = 0; i < 2; i++) {
        float fi = float(i);
        float cur = 0.2 + fi * 0.2 + 0.07 * sin(q.x * 3.1 + t * 0.11 + fi * 2.0) + 0.06 * sin(q.y * 4.3 - t * 0.07 + fi);
        float dh = h - cur, rays = 0.45 + 0.55 * noise(q * (26.0 + fi * 9.0) + vec2(t * 0.25, fi * 7.0));
        band += smoothstep(0.0, 0.025, dh) * exp(-dh * (8.0 - fi * 3.0)) * rays * (0.45 + 0.55 * noise(q * 2.2 + vec2(-t * 0.04, fi * 3.0)));
      }
      col += mix(uAur, vec3(0.45, 0.3, 0.85), clamp(h * 1.5, 0.0, 1.0)) * band * uSkyP.z * 0.8;
    }
    o = vec4(col, 1.0);
  }`);
  const ROAD = mat(SKYFN + `
  uniform vec3 uEdge, uPadC, uAcc, uRoadA, uRoadB; uniform float uHW;
  float ln(float d, float w) { float a = fwidth(d) * 1.2; return 1.0 - smoothstep(w - a, w + a, abs(d)); }
  void main() {
    vec3 toE = uEye - vW; float dist = length(toE); vec3 v = toE / dist, n = normalize(cross(dFdx(vW), dFdy(vW)));
    if (dot(n, v) < 0.0) n = -n;
    float kind = floor(vCol.z + 0.5), t = uTime, alpha = 1.0, gloss = 0.3;
    vec3 base, glow = vec3(0.0);
    if (kind < 0.5) {
      float lat = vCol.x, s = vCol.y;
      vec2 cell = vec2(lat / 4.6 + 0.5, s / 10.0), fc = abs(fract(cell) - 0.5);
      base = mix(uRoadA, uRoadB, hash(floor(cell)) * 0.7 + 0.3 * noise(vec2(lat, s) * 1.7));
      base *= 0.9 + 0.2 * noise(vec2(lat * 9.0, s * 0.5));
      base *= 1.0 - max(ln((0.5 - fc.x) * 4.6, 0.045), ln((0.5 - fc.y) * 10.0, 0.05)) * 0.5;
      base += vec3(0.3, 0.32, 0.36) * ln(lat, 0.13) * step(0.5, fract(s / 12.0)) * 0.5;
      float e = uHW - 1.15 - abs(lat), pulse = 0.55 + 0.45 * smoothstep(0.5, 1.0, sin(s * 0.09 - t * 5.0));
      glow += uEdge * (ln(e, 0.15) * pulse + exp(-abs(e) * 2.4) * 0.16);
      base = mix(base, mix(uRoadA * 0.6, uAcc * 0.42, step(0.5, fract(s / 5.0))), step(e, -0.3) * 0.6);
    } else if (kind < 1.5) {
      float u = vCol.x, c = fract((vCol.y - (1.0 - abs(u)) * 2.6) / 3.8 - t * 2.4);
      float band = smoothstep(0.0, 0.12, c) * smoothstep(0.62, 0.5, c);
      base = uRoadA * 0.55; gloss = 0.5;
      glow = uPadC * (band * 0.62 + 0.05 + ln(1.0 - abs(u), 0.07) * 0.75);
    } else if (kind < 2.5) {
      float d = abs(vCol.x) + abs(vCol.y);
      float ring = ln(d - 0.8, 0.06) + ln(d - 0.46 - 0.08 * sin(t * 3.0), 0.045);
      base = uRoadA * 0.5; gloss = 0.5;
      glow = uAcc * (ring + 0.07 + 0.35 * smoothstep(0.34, 0.0, d) * (0.6 + 0.4 * sin(t * 4.0)));
    } else if (kind < 3.5) {
      float u = vCol.x, c = fract(vCol.y / 5.0 - t * 0.8);
      float band = smoothstep(0.0, 0.1, c) * smoothstep(0.5, 0.4, c);
      base = uRoadA * 0.7;
      glow = vec3(0.25, 0.9, 0.62) * (band * 0.3 * (1.0 - abs(u) * 0.5) + ln(1.0 - abs(u), 0.05) * 0.85);
    } else if (kind < 4.5) {
      base = mix(vec3(0.045), vec3(0.72), mod(floor(vCol.x / 1.4) + floor(vCol.y / 1.25), 2.0)); gloss = 0.2;
      base *= 1.0 - step(uHW - 0.9, abs(vCol.x));
    } else {
      float lat = vCol.x, s = vCol.y; vec2 hp = vec2(lat, s) / 3.4;
      float g1 = abs(fract(hp.x) - 0.5), g2 = abs(fract(hp.x * 0.5 + hp.y * 0.866) - 0.5), g3 = abs(fract(hp.x * 0.5 - hp.y * 0.866) - 0.5);
      float m = max(ln((0.5 - g1) * 3.4, 0.07), max(ln((0.5 - g2) * 3.4, 0.07), ln((0.5 - g3) * 3.4, 0.07)));
      float sweep = 0.5 + 0.5 * sin(s * 0.2 - t * 6.0);
      base = uAcc * 0.06; gloss = 0.6;
      glow = uAcc * (m * (0.2 + 0.3 * sweep * sweep) + 0.035) + uEdge * ln(uHW - 1.15 - abs(lat), 0.15) * 0.9;
      alpha = 0.5 + m * 0.3;
    }
    vec3 lit = base * (uAmb * 1.25 + uSunCol * max(dot(n, uSun), 0.0) * 0.75 + uSkyCol * 0.42);
    vec3 r = reflect(-v, n); float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0), fg = fogAt();
    lit += skyAt(r) * fres * gloss + uSunCol * pow(max(dot(r, uSun), 0.0), 60.0) * gloss * 0.8;
    vec3 col = mix(lit, uFog, fg) + glow * (1.0 - fg * 0.75);
    o = vec4(col * alpha, alpha) * uAlpha;
  }`);
  const GROUNDS = [
    /* sea */ mat(SKYFN + `
    uniform vec3 uG1, uG2;
    float hgt(vec2 p, float t) { return fbm(p * 0.045 + vec2(t * 0.04, t * 0.025)) + 0.45 * noise(p * 0.27 + vec2(-t * 0.35, t * 0.28)); }
    void main() {
      vec2 p = vW.xz; float t = uTime; vec3 toE = uEye - vW; float dist = length(toE); vec3 v = toE / dist;
      float calm = 1.0 / (1.0 + dist * 0.003), a = hgt(p, t);
      vec3 n = normalize(vec3((a - hgt(p + vec2(0.7, 0.0), t)) * 2.6 * calm, 1.0, (a - hgt(p + vec2(0.0, 0.7), t)) * 2.6 * calm));
      vec3 r = reflect(-v, n); float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0), sd = max(dot(r, uSunD), 0.0);
      vec3 col = mix(mix(uG1, uG2, a * 0.7) * (0.6 + 0.5 * a), skyAt(r), 0.18 + 0.72 * fres);
      col += uSunC * (pow(sd, 140.0) * 0.6 + pow(sd, 14.0) * 0.09) * uSkyP.w;
      o = vec4(mix(col, uFog, fogAt()), 1.0);
    }`),
    /* lava */ mat(`
    uniform vec3 uG1, uG2;
    void main() {
      vec2 p = vW.xz * 0.011; float t = uTime * 0.025;
      vec2 w = vec2(fbm(p * 1.7 + t), fbm(p * 1.7 + 5.2 - t));
      float f = fbm(p * 2.6 + w * 1.7), crack = pow(1.0 - abs(f - 0.5) * 2.0, 8.0);
      float pool = smoothstep(0.6, 0.78, fbm(p * 0.8 - w * 0.6 + 3.0));
      float heat = clamp(crack * 1.25 + pool, 0.0, 1.0) * (0.78 + 0.22 * sin(uTime * 0.7 + f * 22.0));
      vec3 crust = mix(uG1, uG2, noise(vW.xz * 0.19) * 0.8 + 0.2 * noise(vW.xz * 0.9));
      vec3 hot = mix(vec3(0.62, 0.1, 0.015), vec3(1.0, 0.56, 0.14), heat * heat);
      float fg = fogAt();
      o = vec4(mix(mix(crust, hot, heat), uFog, fg * (1.0 - heat * 0.45)), 1.0);
    }`),
    /* ice field */ mat(SKYFN + `
    uniform vec3 uG1, uG2;
    void main() {
      vec2 p = vW.xz; vec3 toE = uEye - vW; float dist = length(toE); vec3 v = toE / dist;
      float n1 = fbm(p * 0.011), n2 = fbm(p * 0.05 + 7.0), m = smoothstep(0.4, 0.58, n1 + (n2 - 0.5) * 0.3);
      float rift = pow(1.0 - abs(fbm(p * 0.018 + vec2(3.1, 1.7)) - 0.5) * 2.0, 12.0);
      vec3 ice = mix(uG1, uG1 * 2.2 + vec3(0.0, 0.03, 0.05), n2), snow = uG2 * (0.82 + 0.3 * n2);
      vec3 col = mix(ice, snow, m);
      col = mix(col, uG1 * 0.25, rift * (1.0 - m * 0.5));
      vec3 lit = col * (uAmb * 1.5 + uSkyCol * 0.75 + uSunCol * 0.4);
      float fres = pow(1.0 - max(v.y, 0.0), 5.0);
      lit += (skyAt(reflect(-v, vec3(0.0, 1.0, 0.0))) * 0.7 + uAur * 0.1) * fres * (1.0 - m);
      lit += uAur * 0.05 * (1.0 - m) * (0.5 + 0.5 * sin(uTime * 0.3 + n1 * 12.0));
      o = vec4(mix(lit, uFog, fogAt()), 1.0);
    }`),
    /* cloud sea */ mat(`
    uniform vec3 uG1, uG2, uSunD;
    float hgt(vec2 p) { float a = fbm(p); return a * 0.62 + fbm(p * 2.9 + a * 1.4 + 4.0) * 0.38; }
    void main() {
      vec2 p = vW.xz * 0.0032 + vec2(uTime * 0.0035, 0.0);
      float h = hgt(p), hs = hgt(p + normalize(uSunD.xz) * 0.035);
      float lightK = clamp(0.55 + (h - hs) * 5.0, 0.0, 1.0), puff = smoothstep(0.28, 0.62, h);
      vec3 col = mix(uG1 * 0.72, mix(uG1, uG2, lightK), puff);
      col += uG2 * 0.12 * smoothstep(0.6, 0.8, h) * lightK;
      o = vec4(mix(col, uFog, fogAt()), 1.0);
    }`)
  ];

  /* ---------- models ---------- */
  let M = null;
  const liveries = new Map();
  /* a body lofted through cross-sections [x, half width, y bottom, y top, top width fraction] */
  function loft(g, secs, colf, zc) {
    zc = zc || 0;
    const ring = s => { const x = s[0], w = s[1], y0 = s[2], y1 = s[3], tw = s[4], ym = y0 + (y1 - y0) * 0.45; return [[x, y1, zc - w * tw], [x, y1, zc + w * tw], [x, ym, zc + w], [x, y0, zc + w * 0.55], [x, y0, zc - w * 0.55], [x, ym, zc - w]]; };
    for (let k = 0; k < secs.length - 1; k++) {
      const A = ring(secs[k]), B = ring(secs[k + 1]);
      g.quad(A[0], A[1], B[1], B[0], colf(k, 0));
      g.quad(A[1], A[2], B[2], B[1], colf(k, 1)); g.quad(A[5], A[0], B[0], B[5], colf(k, 1));
      g.quad(A[2], A[3], B[3], B[2], colf(k, 2)); g.quad(A[4], A[5], B[5], B[4], colf(k, 2));
      g.quad(A[3], A[4], B[4], B[3], colf(k, 3));
    }
    for (const k of [0, secs.length - 1]) { const A = ring(secs[k]), c = colf(Math.min(k, secs.length - 2), k ? 4 : 1); g.quad(A[0], A[1], A[2], A[5], c); g.quad(A[5], A[2], A[3], A[4], c); }
  }
  /* a flat slab from an outline [x, z] at height y, mirrored left and right */
  function wing(g, pts, y, t, top, edge, under) {
    for (const s of [1, -1]) {
      const a = pts.map(p => [p[0], y + t / 2, p[1] * s]), b = pts.map(p => [p[0], y - t / 2, p[1] * s]);
      g.quad(a[0], a[1], a[2], a[3], top); g.quad(b[0], b[1], b[2], b[3], under);
      for (let k = 0; k < 4; k++) { const q = (k + 1) % 4; g.quad(a[k], a[q], b[q], b[k], edge); }
    }
  }
  const ENGINES = [
    [[-2.75, 0.43, 1.95, 0.3], [-2.75, 0.43, -1.95, 0.3], [-2.3, 0.46, 0, 0.26]],
    [[-2.7, 0.48, 0, 0.36]],
    [[-2.5, 0.4, 1.25, 0.38], [-2.5, 0.4, -1.25, 0.38]],
    [[-2.6, 0.37, 0, 0.3], [-2.6, 0.36, 0.85, 0.22], [-2.6, 0.36, -0.85, 0.22]]
  ];
  function craftMesh(model, liv) {
    const key = model + liv.join('');
    let m = liveries.get(key);
    if (m) return m;
    const g = G3.geo(); g.jit = 0.03;
    const P = liv[0], S2 = liv[1], A = liv[2], pat = liv[3], dark = '#14161c', glass = '#0c121d', metal = '#3b404c', glint = '#39506e';
    const skin = n => (k, f) => {
      if (f >= 2) return f === 4 ? metal : dark;
      if (pat === 0) return f === 0 ? (k === 0 ? A : P) : S2;
      if (pat === 1) return k < n / 2 ? (f === 0 ? P : S2) : (f === 0 ? S2 : P);
      return f === 0 ? (k === n - 1 ? A : S2) : P;
    };
    const glassy = (k, f) => (f === 0 ? glint : f === 1 ? glass : dark);
    if (model === 0) {
      loft(g, [[2.9, 0.06, 0.3, 0.38, 0.6], [1.9, 0.34, 0.2, 0.55, 0.5], [0.6, 0.6, 0.12, 0.8, 0.42], [-1.0, 0.7, 0.1, 0.84, 0.5], [-2.2, 0.56, 0.18, 0.7, 0.62]], skin(4));
      loft(g, [[1.3, 0.16, 0.6, 0.7, 0.5], [0.5, 0.36, 0.7, 1.04, 0.4], [-0.7, 0.32, 0.76, 1.0, 0.4], [-1.3, 0.2, 0.78, 0.88, 0.5]], glassy);
      wing(g, [[0.7, 0.5], [-1.5, 0.5], [-2.0, 1.9], [-1.0, 1.9]], 0.42, 0.14, P, S2, dark);
      for (const s of [1, -1]) {
        loft(g, [[-0.2, 0.1, 0.3, 0.42, 0.6], [-0.9, 0.3, 0.2, 0.64, 0.5], [-2.3, 0.33, 0.2, 0.66, 0.6], [-2.7, 0.25, 0.26, 0.6, 0.7]], (k, f) => (f >= 2 ? (f === 4 ? metal : dark) : f === 0 ? A : P), s * 1.95);
        g.quad([-1.4, 0.62, s * 1.95], [-2.6, 0.62, s * 1.95], [-2.95, 1.4, s * 2.05], [-2.35, 1.34, s * 2.05], S2);
      }
      g.box(-2.2, 0.46, 0, 0.3, 0.42, 0.74, metal);
    } else if (model === 1) {
      loft(g, [[3.2, 0.04, 0.36, 0.42, 0.6], [2.0, 0.24, 0.26, 0.56, 0.5], [0.4, 0.42, 0.18, 0.82, 0.4], [-1.4, 0.46, 0.16, 0.86, 0.5], [-2.6, 0.34, 0.24, 0.7, 0.6]], skin(4));
      loft(g, [[1.5, 0.12, 0.6, 0.68, 0.5], [0.7, 0.26, 0.74, 1.02, 0.4], [-0.5, 0.24, 0.8, 1.0, 0.4], [-1.1, 0.14, 0.82, 0.9, 0.5]], glassy);
      wing(g, [[1.9, 0.25], [1.4, 0.25], [1.1, 1.05], [1.35, 1.05]], 0.4, 0.1, A, S2, dark);
      wing(g, [[-0.2, 0.4], [-1.8, 0.4], [-2.7, 1.75], [-2.2, 1.75]], 0.38, 0.12, P, S2, dark);
      for (const s of [1, -1]) g.quad([-2.15, 0.4, s * 1.72], [-2.7, 0.4, s * 1.74], [-2.95, 1.05, s * 1.86], [-2.55, 1.02, s * 1.84], A);
      g.quad([-1.0, 0.86, 0], [-2.5, 0.74, 0], [-2.95, 1.62, 0], [-2.2, 1.52, 0], S2);
      g.box(-2.62, 0.48, 0, 0.2, 0.5, 0.56, metal);
    } else if (model === 2) {
      for (const s of [1, -1]) {
        loft(g, [[2.6, 0.1, 0.2, 0.4, 0.6], [1.6, 0.42, 0.1, 0.62, 0.5], [-0.6, 0.52, 0.08, 0.72, 0.55], [-2.4, 0.5, 0.12, 0.7, 0.6]], skin(3), s * 1.25);
        g.box(0.4, 0.74, s * 1.25, 1.5, 0.1, 0.62, A); g.box(-2.3, 1.02, s * 1.25, 0.16, 0.6, 0.12, metal);
      }
      g.box(-0.3, 0.46, 0, 2.6, 0.24, 2.0, S2, 0.9, 1);
      loft(g, [[1.2, 0.3, 0.5, 0.7, 0.5], [0.2, 0.5, 0.5, 1.06, 0.45], [-1.4, 0.52, 0.5, 1.02, 0.5], [-2.0, 0.4, 0.5, 0.82, 0.6]], (k, f) => (k === 0 ? glassy(k, f) : f === 0 ? P : f === 1 ? S2 : dark));
      g.box(-2.3, 1.34, 0, 0.62, 0.1, 3.3, A);
    } else {
      loft(g, [[3.3, 0.04, 0.3, 0.36, 0.6], [1.8, 0.4, 0.22, 0.5, 0.5], [0.0, 1.0, 0.2, 0.56, 0.35], [-1.6, 1.7, 0.22, 0.5, 0.3], [-2.5, 1.5, 0.26, 0.46, 0.4]], skin(4));
      loft(g, [[1.7, 0.18, 0.46, 0.58, 0.5], [0.5, 0.34, 0.5, 0.88, 0.4], [-1.2, 0.36, 0.5, 0.9, 0.45], [-2.4, 0.3, 0.46, 0.74, 0.6]], (k, f) => (k === 0 ? glassy(k, f) : f === 0 ? A : f === 1 ? P : dark));
      for (const s of [1, -1]) { g.quad([-1.2, 0.5, s * 1.55], [-2.5, 0.48, s * 1.5], [-2.85, 1.2, s * 1.98], [-2.25, 1.15, s * 1.96], S2); g.box(-2.5, 0.36, s * 0.85, 0.18, 0.34, 0.42, metal); }
      g.box(-2.5, 0.38, 0, 0.18, 0.44, 0.56, metal);
    }
    m = g.build(); liveries.set(key, m);
    return m;
  }
  function buildMeshes() {
    M = {};
    let g = G3.geo(); g.disc(0, 0, 0, 1, 14, '#000000'); M.shadow = g.build();
    g = G3.geo(); g.paint = 1; g.rod(-0.5, 0, 0, 0, 1, 8, '#ffffff', 1); M.flame = g.build();
    g = G3.geo(); g.paint = 1; g.ball(0, 0, 0, 1, '#ffffff', 12); M.ball = g.build();
    g = G3.geo(); g.ball(0, 0, 0, 1, '#ffffff', 28); M.dome = g.build();
    g = G3.geo(); g.quad([-9000, 0, -9000], [9000, 0, -9000], [9000, 0, 9000], [-9000, 0, 9000], '#101418'); M.ground = g.build();
    g = G3.geo(); g.paint = 1; g.rod(0, 0, 0, 0.02, 3.4, 5, '#ffffff', 0.34); g.rod(1.9, 0, 0, 0.34, 0.5, 5, '#ffffff', 0.02); M.bolt = g.build();
    g = G3.geo(); g.paint = 1; g.rod(0.3, 0, 0, 0.3, 1.5, 6, '#ffffff', 0.04); g.paint = 0; for (let k = 0; k < 3; k++) { const a = k / 3 * TAU; g.tri([-0.2, 0, 0], [-0.9, Math.cos(a) * 0.7, Math.sin(a) * 0.7], [-0.6, 0, 0], '#2a2d36'); } M.seeker = g.build();
    g = G3.geo(); g.jit = 0.05; g.ball(0, 0.55, 0, 0.5, '#2c3038', 6); g.paint = 1; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; g.at(0, 0.55, 0, a, 1); g.rod(0.62, 0, 0, 0.14, 0.5, 4, '#ffffff', 0.01); } g.at(0, 0, 0, 0, 1); g.cyl(0, 0.9, 0, 0.14, 0.5, 4, '#ffffff', 0.01); M.snare = g.build();
    g = G3.geo(); g.paint = 1; g.disc(0, 0, 0, 1, 28, '#ffffff', 0.86); M.ring = g.build();
    g = G3.geo(); g.paint = 1; g.cyl(0, 0, 0, 0.62, 0.9, 4, '#ffffff', 0); g.cyl(0, 0, 0, 0.62, -0.9, 4, '#dddddd', 0); M.gem = g.build();
    g = G3.geo(); g.jit = 0.03;
    g.cyl(0, -1.4, 0, 6.4, 1.0, 20, '#262a34', 6.0, '#30343f'); g.cyl(0, -0.4, 0, 5.2, 0.4, 20, '#1b1e26', 5.0, '#23262f'); g.cyl(0, -6, 0, 2.2, 4.8, 10, '#1c1f27', 3.4);
    M.plinth = g.build();
    g = G3.geo(); g.paint = 1; g.disc(0, 0.02, 0, 5.05, 40, '#ffffff', 4.82); g.disc(0, -0.38, 0, 6.2, 40, '#ffffff', 6.05); M.plinthGlow = g.build();
    M.road = null; M.solid = null; M.glow = null; M.flat = null; M.trail = null;
  }

  /* ---------- the circuit and its surroundings ---------- */
  function buildWorld(T, V, ti) {
    const n = T.n, hw = T.hw, st = T.step, R = AG.u.rng(4000 + ti * 97), D = TRACKS[ti];
    const P = (i, lat, up, fwd) => { i = ((i % n) + n) % n; up = up || 0; fwd = fwd || 0; return [T.x[i] + T.Rx[i] * lat + T.Nx[i] * up + T.tx[i] * fwd, T.y[i] + T.Ry[i] * lat + T.Ny[i] * up + T.slope[i] * fwd, T.z[i] + T.Rz[i] * lat + T.Nz[i] * up + T.tz[i] * fwd]; };
    const road = [], flat = G3.geo(), g = G3.geo(), gl = G3.geo(); g.jit = 0.045;
    const AT = (x, y, z, a, k) => { g.at(x, y, z, a, k); gl.at(x, y, z, a, k); };
    const KCOL = [V.roadA, V.pad, V.accent, '#2fd8a0', '#9a9a9a', V.accent];
    const rq = (i, l0, l1, u0, u1, v0, v1, kind) => {
      const a = P(i, l0), b = P(i, l1), c = P(i + 1, l1), d = P(i + 1, l0);
      road.push(a[0], a[1], a[2], u0, v0, kind, 0, b[0], b[1], b[2], u1, v0, kind, 0, c[0], c[1], c[2], u1, v1, kind, 0, a[0], a[1], a[2], u0, v0, kind, 0, c[0], c[1], c[2], u1, v1, kind, 0, d[0], d[1], d[2], u0, v1, kind, 0);
      flat.quad(a, b, c, d, kind ? KCOL[kind] : (i >> 1) & 1 ? V.roadA : V.roadB);
    };
    const W1 = hw + 0.55, W2 = hw + 1.35, DK = -1.7;
    for (let i = 0; i < n; i++) {
      const j = i + 1, s0 = i * st, s1 = s0 + st, br = T.bridge[i];
      // the deck, cut where pads sit so each piece gets its own coordinates
      if (br) rq(i, -hw, hw, -hw, hw, s0, s1, 5);
      else if (i === 0) rq(i, -hw, hw, -hw, hw, 0, st, 4);
      else {
        let cur = -hw;
        for (const p of T.segPads[i] || []) {
          if (p.l0 > cur) rq(i, cur, p.l0, cur, p.l0, s0, s1, 0);
          const k = (i - p.i0 + n) % n;
          if (p.kind === 2) rq(i, p.l0, p.l1, -1, 1, -1 + 2 * k / p.segs, -1 + 2 * (k + 1) / p.segs, 2);
          else rq(i, p.l0, p.l1, -1, 1, k * st, (k + 1) * st, p.kind);
          cur = p.l1;
        }
        if (cur < hw) rq(i, cur, hw, cur, hw, s0, s1, 0);
      }
      const bend = Math.abs(T.curv[i]) > 0.0072, cov = T.cover[i];
      for (const s of [1, -1]) {
        if (br) {
          gl.quad(P(i, s * hw, 0.05), P(j, s * hw, 0.05), P(j, s * hw, 0.6), P(i, s * hw, 0.6), V.accent);
          continue;
        }
        const outside = bend && Math.sign(T.curv[i]) !== s;
        const inner = outside ? (i & 1 ? V.edge : V.trim) : (i >> 1) & 1 ? V.wallA : V.wallB;
        g.quad(P(i, s * hw, 0), P(j, s * hw, 0), P(j, s * W1, 1.25), P(i, s * W1, 1.25), inner);
        g.quad(P(i, s * W1, 1.25), P(j, s * W1, 1.25), P(j, s * W2, 1.25), P(i, s * W2, 1.25), V.wallB);
        g.quad(P(i, s * W2, 1.25), P(j, s * W2, 1.25), P(j, s * W2, DK), P(i, s * W2, DK), (i >> 2) & 1 ? V.wallA : V.wallB);
        gl.quad(P(i, s * W1, 1.3), P(j, s * W1, 1.3), P(j, s * (W1 + 0.26), 1.3), P(i, s * (W1 + 0.26), 1.3), V.edge);
        if (i % 6 === 0 && !cov) gl.quad(P(i, s * (W2 + 0.02), -0.5), P(i, s * (W2 + 0.02), -0.5, 2.2), P(i, s * (W2 + 0.02), -0.85, 2.2), P(i, s * (W2 + 0.02), -0.85), V.accent);
      }
      if (!br) g.quad(P(i, -W2, DK), P(i, W2, DK), P(j, W2, DK), P(j, -W2, DK), V.tun[2]);
      // covered stretches: a tunnel, or open ribs
      if (cov) {
        const pr = [[W2, 1.25], [W2, 6.0], [hw * 0.5, 9.6], [-hw * 0.5, 9.6], [-W2, 6.0], [-W2, 1.25]], po = [[W2 + 0.9, DK], [W2 + 0.9, 6.5], [hw * 0.5 + 0.5, 10.5], [-hw * 0.5 - 0.5, 10.5], [-W2 - 0.9, 6.5], [-W2 - 0.9, DK]];
        const first = T.cover[(i + n - 1) % n] !== cov, last = T.cover[(i + 1) % n] !== cov;
        if (cov === 1) {
          for (let k = 0; k < 5; k++) {
            g.quad(P(i, pr[k][0], pr[k][1]), P(j, pr[k][0], pr[k][1]), P(j, pr[k + 1][0], pr[k + 1][1]), P(i, pr[k + 1][0], pr[k + 1][1]), i % 4 === 0 ? V.tun[1] : V.tun[(k + (i >> 1)) & 1 ? 0 : 2]);
            g.quad(P(i, po[k][0], po[k][1]), P(j, po[k][0], po[k][1]), P(j, po[k + 1][0], po[k + 1][1]), P(i, po[k + 1][0], po[k + 1][1]), (i >> 2) & 1 ? V.wallA : V.wallB);
            if (first) g.quad(P(i, pr[k][0], pr[k][1]), P(i, pr[k + 1][0], pr[k + 1][1]), P(i, po[k + 1][0], po[k + 1][1]), P(i, po[k][0], po[k][1]), V.trim);
            if (last) g.quad(P(j, pr[k][0], pr[k][1]), P(j, pr[k + 1][0], pr[k + 1][1]), P(j, po[k + 1][0], po[k + 1][1]), P(j, po[k][0], po[k][1]), V.trim);
          }
          for (const s of [1, -1]) gl.quad(P(i, s * (W2 - 0.05), 5.3), P(j, s * (W2 - 0.05), 5.3), P(j, s * (W2 - 0.05), 5.75), P(i, s * (W2 - 0.05), 5.75), V.edge);
          if (i % 2 === 0) gl.quad(P(i, -0.5, 9.55), P(i, 0.5, 9.55), P(i, 0.5, 9.55, 3.2), P(i, -0.5, 9.55, 3.2), V.trim);
          if (i % 6 === 0) for (let k = 0; k < 5; k++) gl.quad(P(i, pr[k][0] * 0.995, pr[k][1] - 0.04), P(i, pr[k + 1][0] * 0.995, pr[k + 1][1] - 0.04), P(i, pr[k + 1][0] * 0.995, pr[k + 1][1] - 0.04, 0.35), P(i, pr[k][0] * 0.995, pr[k][1] - 0.04, 0.35), V.accent);
        } else if (i % 3 === 0) {
          for (let k = 0; k < 5; k++) {
            const a = pr[k], b = pr[k + 1], c = po[k + 1], d = po[k], e = k === 0 ? [W2 + 0.9, 1.25] : d, f2 = k === 4 ? [-W2 - 0.9, 1.25] : c;
            g.quad(P(i, a[0], a[1], -0.6), P(i, b[0], b[1], -0.6), P(i, b[0], b[1], 0.6), P(i, a[0], a[1], 0.6), V.tun[1]);
            g.quad(P(i, a[0], a[1], -0.6), P(i, b[0], b[1], -0.6), P(i, f2[0], f2[1], -0.6), P(i, e[0], e[1], -0.6), V.wallA);
            g.quad(P(i, a[0], a[1], 0.6), P(i, b[0], b[1], 0.6), P(i, f2[0], f2[1], 0.6), P(i, e[0], e[1], 0.6), V.wallB);
            g.quad(P(i, e[0], e[1], -0.6), P(i, f2[0], f2[1], -0.6), P(i, f2[0], f2[1], 0.6), P(i, e[0], e[1], 0.6), V.wallB);
            gl.quad(P(i, a[0] * 0.99, a[1] - 0.05, -0.2), P(i, b[0] * 0.99, b[1] - 0.05, -0.2), P(i, b[0] * 0.99, b[1] - 0.05, 0.2), P(i, a[0] * 0.99, a[1] - 0.05, 0.2), (i / 3) & 1 ? V.accent : V.edge);
          }
        }
      }
    }
    // what holds it up
    for (let i = 4; i < n; i += 8) {
      if (T.bridge[i] || T.bridge[(i + 2) % n] || T.bridge[(i + n - 2) % n]) continue;
      let ok = true;
      for (let k = 0; k < n && ok; k += 2) { const dd = Math.min((k - i + n) % n, (i - k + n) % n); if (dd > 14 && T.y[k] < T.y[i] - 4 && Math.hypot(T.x[k] - T.x[i], T.z[k] - T.z[i]) < hw + 6) ok = false; }
      const top = T.y[i] + DK - hw * Math.abs(Math.sin(T.bank[i])) - 0.1;
      AT(T.x[i], 0, T.z[i], T.head[i], 1);
      g.box(0, top - 1.0, 0, 3.4, 2.0, (hw + 1.2) * 2, V.pylon, 0.7, 1);
      if (ok) { g.box(0, top - 3.2, 0, 2.6, 2.6, 6.5, V.pylon, 0.8, 0.6); g.cyl(0, -8, 0, 2.3, top - 4.2 + 8, 8, V.pylon, 1.7); gl.box(0, top - 4.6, 0, 3.5, 0.22, 3.5, V.edge); }
      AT(0, 0, 0, 0, 1);
    }
    // start gantry, timing gates
    const gate = (i, col, tall, sign) => {
      const hx = T.head[i];
      AT(T.x[i], T.y[i], T.z[i], hx, 1);
      for (const s of [1, -1]) { g.box(0, tall / 2 - 0.8, s * (hw + 2.6), 1.3, tall + 1.6, 1.3, V.wallA, 0.8); gl.box(0.7, tall * 0.45, s * (hw + 2.6), 0.08, tall * 0.6, 0.5, col); }
      g.box(0, tall + 0.6, 0, 1.6, sign ? 2.6 : 1.3, (hw + 3.2) * 2, V.wallB);
      gl.box(-0.84, tall + 0.6, 0, 0.06, 0.3, (hw + 2.2) * 2, col);
      if (sign) {
        for (let k = -8; k <= 8; k++) for (let r = 0; r < 2; r++) if ((k + r) & 1) gl.box(-0.85, tall + 1.25 + r * 0.45 - 0.2, k * 1.1, 0.05, 0.42, 1.05, V.trim);
        g.box(0, tall + 2.6, 0, 0.5, 1.4, 9, V.wallA); gl.box(-0.3, tall + 2.6, 0, 0.05, 0.7, 7.6, V.accent);
      }
      AT(0, 0, 0, 0, 1);
    };
    gate(3, V.edge, 10.5, true);
    T.lights.length = 0;
    for (let k = -2; k <= 2; k++) { const p = P(3, k * 2.6, 9.9, -1.2); T.lights.push(p); }
    for (let q = 1; q < 6; q++) { const i = Math.floor(n * q / 6) + 5; if (!T.cover[i] && !T.bridge[i] && !T.cover[(i + 3) % n]) gate(i, q & 1 ? V.accent : V.edge, 9.2, false); }
    // grid boxes painted on the deck behind the line
    for (let k = 0; k < NCARS; k++) {
      const i = n - 2 - Math.floor((6 + k * 6.5) / st), lat = k & 1 ? 4.2 : -4.2;
      gl.quad(P(i, lat - 2.2, 0.07), P(i, lat + 2.2, 0.07), P(i, lat + 2.2, 0.07, 0.35), P(i, lat - 2.2, 0.07, 0.35), V.trim);
      for (const s of [1, -1]) gl.quad(P(i, lat + s * 2.2, 0.07), P(i, lat + s * 1.9, 0.07), P(i, lat + s * 1.9, 0.07, -2.4), P(i, lat + s * 2.2, 0.07, -2.4), V.trim);
    }
    scenery(T, V, D, g, gl, R, AT);
    M.solid = g.build(M.solid); M.glow = gl.build(M.glow); M.flat = flat.build(M.flat);
    const m = M.road || { buf: null, vao: null, n: 0, gen: -1, data: null, sent: null };
    m.data = new Float32Array(road); m.n = road.length / 7; M.road = m;
  }

  /* what stands around the circuit: each venue has its own furniture, placed by a seeded generator and kept off the deck */
  function scenery(T, V, D, g, gl, R, AT) {
    const b = T.box, n = T.n, hw = T.hw, rr = (a, c) => a + R() * (c - a);
    const clear = (x, z, r) => { for (let k = 0; k < n; k += 2) { const dx = T.x[k] - x, dz = T.z[k] - z; if (dx * dx + dz * dz < (hw + 5 + r) * (hw + 5 + r)) return false; } return true; };
    const place = (count, pad, r, fn, tries) => { let made = 0; for (let k = 0; k < (tries || count * 6) && made < count; k++) { const x = rr(b.x0 - pad, b.x1 + pad), z = rr(b.z0 - pad, b.z1 + pad); if (clear(x, z, r)) { fn(x, z); made++; } } };
    const ringOf = (count, r0, r1, fn) => { for (let k = 0; k < count; k++) { const a = (k + R() * 0.7) / count * TAU, d = b.r + rr(r0, r1); fn(b.cx + Math.cos(a) * d, b.cz + Math.sin(a) * d, a); } };
    const rock = (x, z, r, h, cols, y) => { AT(x, y || -3, z, R() * TAU, 1); g.cyl(0, 0, 0, r, h * 0.55, 6, cols[0], r * 0.74); g.cyl(rr(-0.2, 0.2) * r, h * 0.55, rr(-0.2, 0.2) * r, r * 0.72, h * 0.45, 5, cols[1], r * rr(0.18, 0.42), cols[2] || cols[1]); if (R() < 0.6) g.cyl(r * 0.8, 0, r * 0.3, r * 0.55, h * rr(0.3, 0.6), 5, cols[0], r * 0.2); AT(0, 0, 0, 0, 1); };
    if (D.venue === 0) {
      const rc = ['#3b3f4a', '#4a4d57', '#5c5a5e'];
      place(38, 420, 10, (x, z) => rock(x, z, rr(5, 14), rr(9, 44), rc));
      // cranes and stacked freight on piers near the circuit
      place(7, 120, 22, (x, z) => {
        const a = Math.floor(R() * 4) * Math.PI / 2 + rr(-0.2, 0.2);
        AT(x, 0, z, a, 1);
        g.box(0, 1.2, 0, 46, 5, 30, '#4b4f58', 0.96, 0.96, '#5a5e68');
        for (const sx of [-12, 12]) for (const sz of [-8, 8]) g.box(sx, 21, sz, 1.6, 36, 1.6, '#8a5a3a');
        g.box(0, 39.5, 0, 28, 2.4, 19, '#99623c'); g.box(8, 42.5, 0, 62, 2.2, 3.2, '#a86a3e'); g.box(-6, 44.5, 0, 9, 5, 7, '#6d4a34');
        g.box(30, 36, 0, 0.5, 11, 0.5, '#2a2c33'); g.box(30, 29.5, 0, 6, 2.6, 2.6, '#3f6f78');
        gl.box(39, 43.8, 0, 0.9, 0.9, 0.9, '#ff5040'); gl.box(-6, 44.5, 3.6, 5, 1.6, 0.1, '#ffd9a0');
        const cc = ['#7a4034', '#35606a', '#8a7440', '#4c5564', '#6a3f52'];
        for (let k = 0; k < 9; k++) { const cx = -18 + (k % 3) * 12.2, cz = k < 3 ? -11 : k < 6 ? 11 : 0, hgt = 1 + Math.floor(R() * 3); if (cz === 0 && k % 3 === 1) continue; for (let q = 0; q < hgt; q++) g.box(cx, 5.1 + q * 2.7, cz, 11.6, 2.6, 2.5, cc[Math.floor(R() * cc.length)]); }
        AT(0, 0, 0, 0, 1);
      }, 120);
      // a lighthouse, breakwaters with lamps, moored ships
      place(1, 260, 30, (x, z) => { AT(x, 0, z, 0, 1); g.cyl(0, -2, 0, 16, 8, 9, '#51545c', 13); g.cyl(0, 6, 0, 5.4, 52, 10, '#d8d2c6', 3.6); g.cyl(0, 22, 0, 4.9, 8, 10, '#9c3a30', 4.5); g.cyl(0, 58, 0, 4.6, 1, 10, '#2a2c33'); g.cyl(0, 63, 0, 3.8, 3.6, 8, '#2a2c33', 0); gl.cyl(0, 59, 0, 2.6, 4, 8, '#ffe2a6'); AT(0, 0, 0, 0, 1); }, 60);
      place(5, 380, 60, (x, z) => {
        const a = R() * TAU, len = rr(120, 230);
        AT(x, 0, z, a, 1); g.box(0, 0.6, 0, len, 4.4, 9, '#4a4d55', 1, 0.7, '#5b5e66');
        for (let k = -2; k <= 2; k++) { g.cyl(k * len / 5, 2.8, 0, 0.3, 7, 5, '#2f3138'); gl.box(k * len / 5, 10, 0, 1, 0.8, 1, '#ffc27a'); }
        AT(0, 0, 0, 0, 1);
      }, 80);
      place(4, 340, 34, (x, z) => {
        AT(x, 0, z, R() * TAU, 1);
        loft(g, [[34, 0.4, 0.5, 7, 0.8], [24, 5.2, -1, 7.4, 0.95], [-26, 5.6, -1, 7, 1], [-33, 4.4, 0.5, 7.4, 1]], (k, f) => (f === 0 ? '#5a4a44' : f === 1 ? '#3a4452' : '#6a2f2a'));
        g.box(-21, 12, 0, 10, 10, 8.4, '#d5d0c4', 0.92); g.box(-21, 18.2, 0, 6, 2.6, 9.4, '#bcb7ab'); g.cyl(-24, 19, 0, 1.3, 6, 6, '#8a3a30');
        for (let k = 0; k < 4; k++) g.box(-6 + k * 8.5, 9.2, 0, 7.6, 4.4, 8.6, ['#7a4034', '#35606a', '#8a7440'][k % 3]);
        for (let k = -1; k <= 1; k++) gl.box(-15.95, 13.5 + 0, k * 2.4, 0.1, 1.2, 1.5, '#ffdfa8');
        gl.box(33, 8.4, 0, 0.7, 0.7, 0.7, '#6fe0b0');
        AT(0, 0, 0, 0, 1);
      }, 60);
      ringOf(20, 900, 1500, (x, z) => { AT(x, 0, z, R() * TAU, 1); g.cyl(0, -4, 0, rr(240, 460), rr(50, 150), 7, '#5e5564', rr(40, 120)); AT(0, 0, 0, 0, 1); });
    } else if (D.venue === 1) {
      const rc = ['#231d1f', '#2e2526', '#3a2c29'];
      place(30, 380, 12, (x, z) => {   // basalt columns in steps
        AT(x, -3, z, R() * TAU, 1);
        const m = 5 + Math.floor(R() * 6), h0 = rr(10, 44);
        for (let k = 0; k < m; k++) { const a = k * 2.4, d = Math.sqrt(k) * 4.2, hh = h0 * (1 - k / m * 0.7) * rr(0.8, 1.1); g.cyl(Math.cos(a) * d, 0, Math.sin(a) * d, 3.3, hh, 6, k & 1 ? rc[0] : rc[1], 3.1, rc[2]); }
        AT(0, 0, 0, 0, 1);
      });
      place(26, 420, 9, (x, z) => rock(x, z, rr(4, 11), rr(14, 60), rc));
      place(5, 160, 18, (x, z) => {    // extractor rigs with a burning flare
        AT(x, 0, z, R() * TAU, 1);
        g.box(0, 2, 0, 26, 8, 26, '#2d2a2e', 0.9, 0.9, '#3b373c');
        for (const sx of [-6, 6]) for (const sz of [-6, 6]) g.quad([sx, 6, sz - 0.6], [sx, 6, sz + 0.6], [sx * 0.35, 62, sz * 0.35 + 0.4], [sx * 0.35, 62, sz * 0.35 - 0.4], '#5a4a40');
        for (let q = 0; q < 5; q++) { const yy = 12 + q * 11, w2 = 12 * (1 - q * 0.13); g.box(0, yy, 0, w2, 0.7, w2, '#4b3f3a'); }
        g.cyl(0, 62, 0, 1.2, 12, 6, '#3a3336'); gl.cyl(0, 74, 0, 1.4, 7, 6, '#ffb040', 0); gl.cyl(0, 74, 0, 0.8, 11, 5, '#fff0b0', 0);
        g.cyl(9, 6, 9, 3.6, 16, 8, '#40383a'); gl.box(9, 22.2, 9, 5.5, 0.3, 5.5, '#ff7a3c');
        AT(0, 0, 0, 0, 1);
      }, 100);
      ringOf(26, 700, 1250, (x, z, a) => {   // the crater wall, with lava running down some of it
        const r = rr(260, 460), h = rr(260, 560);
        AT(x, 0, z, R() * TAU, 1); g.cyl(0, -5, 0, r, h * 0.6, 7, '#1d1719', r * 0.6); g.cyl(rr(-40, 40), h * 0.6 - 5, rr(-40, 40), r * 0.6, h * 0.4, 6, '#261c1c', r * rr(0.12, 0.3)); AT(0, 0, 0, 0, 1);
        if (R() < 0.55) { const dx = b.cx - x, dz = b.cz - z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, w = rr(7, 16); let px = x + ux * r * 0.5, pz = z + uz * r * 0.5, py = h * 0.62; for (let q = 0; q < 6; q++) { const nx = px + ux * r * 0.09 + rr(-12, 12), nz = pz + uz * r * 0.09 + rr(-12, 12), ny = py - h * 0.103; gl.quad([px - uz * w, py, pz + ux * w], [px + uz * w, py, pz - ux * w], [nx + uz * w, ny, nz - ux * w], [nx - uz * w, ny, nz + ux * w], q & 1 ? '#ff7a2a' : '#e8521a'); px = nx; pz = nz; py = ny; } }
      });
    } else if (D.venue === 2) {
      const ic = ['#5f7896', '#86a3bd', '#c4d8e6'];
      place(44, 420, 8, (x, z) => {    // ice spires in clumps
        AT(x, -2, z, R() * TAU, 1);
        const m = 2 + Math.floor(R() * 4);
        for (let k = 0; k < m; k++) { const hh = rr(14, 58) * (k ? 0.6 : 1), r = hh * rr(0.12, 0.2); g.cyl(k * rr(3, 6), 0, (k % 2) * rr(-6, 6), r, hh, 5, k & 1 ? ic[0] : ic[1], 0, ic[2]); }
        AT(0, 0, 0, 0, 1);
      });
      place(22, 440, 16, (x, z) => { AT(x, -3, z, R() * TAU, 1); const w = rr(14, 34), hh = rr(8, 26); g.box(0, hh / 2, 0, w, hh, w * rr(0.5, 0.9), ic[0], rr(0.5, 0.8), rr(0.5, 0.8), ic[2]); g.box(w * 0.5, hh * 0.3, w * 0.2, w * 0.6, hh * 0.6, w * 0.5, ic[1], 0.6, 0.6, ic[2]); AT(0, 0, 0, 0, 1); });
      place(5, 170, 20, (x, z) => {    // a station: dome, lit windows, a mast with a beacon
        AT(x, 0, z, R() * TAU, 1);
        g.cyl(0, -2, 0, 17, 4, 12, '#39465c', 16); g.ball(0, 1.5, 0, 13, '#93a8bf', 12, 10.5);
        for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.3; gl.box(Math.cos(a) * 12.9, 4.4, Math.sin(a) * 12.9, 1.6, 1.4, 1.6, '#ffd79a'); }
        g.box(20, 2.5, 0, 16, 5.5, 7, '#44526a', 0.9); gl.box(20, 3.4, 3.55, 10, 1, 0.1, '#ffd79a');
        g.cyl(-17, 0, 9, 0.5, 44, 5, '#44526a', 0.2); gl.box(-17, 44.6, 9, 1.2, 1.2, 1.2, '#ff5040'); gl.box(-17, 30, 9, 0.9, 0.9, 0.9, '#ff5040');
        AT(0, 0, 0, 0, 1);
      }, 100);
      ringOf(28, 650, 1200, (x, z) => { AT(x, -6, z, R() * TAU, 1); const w = rr(280, 520), hh = rr(140, 380); g.box(0, hh / 2, 0, w, hh, w * rr(0.6, 1), '#33486a', rr(0.35, 0.7), rr(0.35, 0.7), '#a9c1d8'); g.box(w * 0.4, hh * 0.3, 0, w * 0.7, hh * 0.6, w * 0.6, '#2b3f5e', 0.5, 0.5, '#93aecb'); AT(0, 0, 0, 0, 1); });
    } else {
      place(13, 420, 16, (x, z) => {   // spires rising through the cloud, ringed with platforms
        const hh = rr(120, 320), r = rr(7, 13);
        AT(x, 0, z, R() * TAU, 1);
        g.cyl(0, -30, 0, r * 1.3, hh + 30, 10, '#4a4f6c', r * 0.5, '#6a6f8c');
        for (let q = 1; q < 5; q++) { const yy = hh * q / 5.2, rad = r * (1.3 - 0.8 * yy / hh); g.cyl(0, yy, 0, rad + 5, 1.6, 12, '#5a6080', rad + 5.6, '#7c82a2'); gl.cyl(0, yy - 0.5, 0, rad + 5.7, 0.4, 12, q & 1 ? '#ffd2a8' : '#9fc4ff', rad + 5.7); }
        g.cyl(0, hh, 0, 0.5, 30, 4, '#3a3f58', 0.1); gl.box(0, hh + 30, 0, 1.4, 1.4, 1.4, '#ff5a4d');
        AT(0, 0, 0, 0, 1);
      });
      place(12, 460, 14, (x, z) => {   // aerostats
        const y = rr(40, 170), cols = [['#d9c7b2', '#b6573f'], ['#c9d0dd', '#41628f'], ['#e2d3a8', '#6d7f4c']][Math.floor(R() * 3)];
        AT(x, y, z, R() * TAU, 1);
        g.ball(0, 0, 0, 12, cols[0], 10, 7.6); g.ball(0, 0, 0, 12.15, cols[1], 10, 2.2);
        g.box(0, -9.6, 0, 6, 2.4, 2.8, '#3a3440'); for (const s of [1, -1]) g.quad([s * 2.6, -8.4, 0], [s * 2.8, -8.4, 0], [s * 7, -3, 0], [s * 6.8, -3, 0], '#2a2630');
        g.quad([-10, 0, 0], [-16, 5, 0], [-16.5, -4, 0], [-11, -2, 0], cols[1]);
        gl.box(0, -9.6, 1.45, 4, 0.8, 0.08, '#ffe0b0'); gl.box(3.2, -10.9, 0, 0.6, 0.6, 0.6, '#6fe0b0');
        AT(0, 0, 0, 0, 1);
      });
      ringOf(18, 900, 1700, (x, z) => {   // peaks standing out of the cloud: a broken cone, a shoulder, snow on top
        const r = rr(240, 420), hh = rr(260, 620), ox = rr(-0.13, 0.13) * r, oz = rr(-0.13, 0.13) * r, a = R() * TAU, d = r * rr(0.6, 0.8), sh = hh * rr(0.35, 0.6);
        AT(x, -60, z, R() * TAU, 1);
        g.cyl(0, 0, 0, r, hh * 0.4, 7, '#45436a', r * 0.62, '#56537a');
        g.cyl(ox, hh * 0.4, oz, r * 0.62, hh * 0.34, 6, '#56537a', r * 0.27, '#716d94');
        g.cyl(ox * 1.7, hh * 0.74, oz * 1.7, r * 0.27, hh * 0.26, 5, '#b9a9b8', 0, '#d8c8cc');
        g.cyl(Math.cos(a) * d, 0, Math.sin(a) * d, r * 0.55, sh * 0.7, 6, '#413f64', r * 0.2, '#56537a');
        g.cyl(Math.cos(a) * d, sh * 0.7, Math.sin(a) * d, r * 0.2, sh * 0.3, 5, '#a999ac', 0, '#c9b9c2');
        AT(0, 0, 0, 0, 1);
      });
    }
  }

  /* ---------- the announcer's lines (recorded later from src/voice/rift.json; always shown as captions too) ---------- */
  const VOICE = {
    'rift-line': 'Pilots, to the line.', 'rift-three': 'Three.', 'rift-two': 'Two.', 'rift-one': 'One.', 'rift-go': 'Go!',
    'rift-final': 'Final lap.', 'rift-lance': 'Lance.', 'rift-seeker': 'Seeker.', 'rift-snare': 'Snare.', 'rift-shock': 'Shockring.',
    'rift-aegis': 'Aegis.', 'rift-surge': 'Surge.', 'rift-leech': 'Leech.', 'rift-crit': 'Shield critical.', 'rift-restored': 'Shield restored.',
    'rift-record': 'New lap record.', 'rift-wrong': 'Wrong way.', 'rift-first': 'First place. Outstanding.', 'rift-second': 'Second place.',
    'rift-third': 'Third place.', 'rift-done': 'Race complete.', 'rift-out': 'Craft lost. You are out.', 'rift-class': 'New class unlocked.',
    'rift-craft': 'New craft unlocked.', 'rift-champ': 'Champion of the Rift.'
  };

  function loadSave() {
    const d = { v: 1, tier: 0, craft: 0, champ: null, cups: [0, 0, 0], medals: {}, lap: {}, race: {}, ghost: {}, races: 0, ended: false };
    let s = null;
    try { s = AG.store.get(ID, null); } catch (e) { s = null; }
    if (s && typeof s === 'object') {
      for (const k of ['tier', 'craft', 'races']) if (typeof s[k] === 'number' && isFinite(s[k])) d[k] = Math.floor(s[k]);
      for (const k of ['medals', 'lap', 'race', 'ghost']) if (s[k] && typeof s[k] === 'object') d[k] = s[k];
      if (Array.isArray(s.cups) && s.cups.length === 3) d.cups = s.cups.map(x => (x > 0 && x < 9 ? Math.floor(x) : 0));
      d.ended = !!s.ended;
      const c = s.champ;
      if (c && typeof c === 'object' && Array.isArray(c.pts) && c.pts.length === NCARS && TIERS[c.tier] && c.race >= 0 && c.race < TIERS[c.tier].races.length) d.champ = { tier: c.tier, race: Math.floor(c.race), pts: c.pts.map(x => Math.max(0, Math.floor(x) || 0)), craft: c.craft | 0 };
    }
    d.tier = clamp(d.tier, 0, 2);
    if (!CRAFT[d.craft] || CRAFT[d.craft].lock > d.tier) d.craft = 0;
    if (d.champ && (d.champ.tier > d.tier || !CRAFT[d.champ.craft] || CRAFT[d.champ.craft].lock > d.tier)) d.champ = null;
    return d;
  }
  const fmtT = t => { if (!t || !isFinite(t)) return '-:--.--'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); };

  function create() {
    if (G3.ok && !M) buildMeshes();
    const parts = new AG.Particles3(560); parts.puffs = true;
    const save = loadSave();
    const persist = () => { if (!AG.demo) { try { AG.store.set(ID, save); } catch (e) { /* storage full or closed: play on */ } } };
    const O = { i: 0, f: 0, x: 0, y: 0, z: 0, a: 0, pitch: 0, slope: 0, curv: 0, bank: 0, carry: 0 }, O2 = Object.assign({}, O);
    const g = {
      score: 0, over: false, t: 0, mode: 'menu', T: null, V: VENUES[0], ti: 0, tier: 0, tierD: TIERS[0], kind: 'champ', laps: LAPS,
      cars: [], order: [], me: null, shots: [], rings: [], phase: 'intro', phaseT: 0, raceT: 0, cd: 3, count: 4, launch: -1,
      cam: { lat: 0, lift: 0, roll: 0, dir: 1, fov: 62, shake: 0, ex: 0, ey: 0, ez: 0, tx: 0, ty: 0, tz: 0 },
      cap: { text: '', t: 0 }, ban: { title: '', sub: '', col: '#fff', t: 9, dur: 0 }, pop: [], wrongT: 0, critT: 0, lapFlash: 0, lastLap: 0, lapDelta: 0, hudItemT: 0,
      res: null, flow: null, menu: null, races: 0, bestPlace: 9, wins: 0, ghost: null, rec: null, recT: 0, newUnlock: null, save, debug: null
    };

    /* ---------- small helpers ---------- */
    const idx = s => { const T = g.T; return Math.min(T.n - 1, Math.floor((((s % T.L) + T.L) % T.L) / T.step)); };
    const gapS = (a, b) => { const L = g.T.L; return ((((a - b) % L) + L * 1.5) % L) - L * 0.5; };
    function say(id, low) {
      if (AG.demo || !VOICE[id]) return;
      if (low && g.cap.t > 1.2) return;
      g.cap.text = VOICE[id]; g.cap.t = 2.6;
      AG.audio.speak(id);
    }
    function banner(title, sub, col, dur) { const b = g.ban; b.title = title; b.sub = sub || ''; b.col = col || '#fff'; b.dur = dur || 2; b.t = 0; }
    function popup(str, col) { if (AG.demo) return; g.pop.push({ str, col: col || '#fff', t: 0 }); if (g.pop.length > 4) g.pop.shift(); }
    const near = c => { const m = g.me; return !!m && (c === m || Math.abs(gapS(c.s, m.s)) < 220); };
    const rumble = (a, b, ms) => { if (!AG.demo) AG.input.rumble(a, b, ms); };

    /* ---------- a race ---------- */
    function makeCar(me, rv, craft, slot) {
      const K = CRAFT[craft], liv = me ? MY_LIV : rv.liv;
      return {
        me, name: me ? 'YOU' : rv.name, K, model: craft, liv, col: me ? '#ffffff' : liv[0], mesh: G3.ok ? craftMesh(craft, liv) : null, ai: null, slot, ent: me ? 0 : 1 + RIVALS.indexOf(rv),
        inp: { steer: 0, thr: 0, brk: 0, abl: false, abr: false, use: false, absorb: false },
        s: 0, lat: 0, a: 0, va: 0, v: 0, y: 0, vy: 0, gy: 0, air: false, airT: 0, steer: 0, abL: 0, abR: 0, thrV: 0, dist: 0, lapN: -1, lapStart: 0, laps: [], best: 0, fin: false, finT: 0, out: false,
        sh: K.shield, item: 0, itemT: 0, boostT: 0, padT: 0, lastPad: null, slipK: 0, aegisT: 0, leechT: 0, leechTgt: null, spinT: 0, wallT: 0, wallSide: 0, wallV: 0, hitT: 0, landT: 0, bumpT: 0, chargeT: 0, stuckT: 0,
        pos: slot + 1, pace: 1, base: 1, x: 0, py: 0, z: 0, yaw: 0, pitchV: 0, rollV: 0, ph: rand(TAU), sx: 0, sy: 0, sz: 0, sa: 0, sp: 0, sb: 0, hot: 0,
        ax: [1, 0, 0], ay: [0, 1, 0], az: [0, 0, 1], tr: new Float32Array(2 * 12 * 3), trN: 0, trT: 0
      };
    }
    function driver(skill, margin, human) {
      return { skill, margin, human: !!human, lineUse: human ? 0.9 : rand(0.7, 1), off: human ? 0 : rand(-1.6, 1.6), wob: human ? 0.2 : 0.3 + (1 - skill) * 7, wobF: rand(0.5, 1.4), ph: rand(TAU),
        errT: 0, errNext: rand(8, 26), useT: 0, heal: human ? 0.45 : rand(0.3, 0.5), reach: human ? 7 : rand(4, 7), launch: rand(0.03, 0.4), hop: chance(0.25 * skill) };
    }
    function startRace(o) {
      g.mode = 'race'; g.kind = o.kind; g.tier = o.tier; g.tierD = TIERS[o.tier]; g.ti = o.track;
      const T = g.T = buildTrack(o.track), demo = o.kind === 'demo';
      g.V = VENUES[TRACKS[o.track].venue];
      if (G3.ok && M.built !== o.track) { buildWorld(T, g.V, o.track); M.built = o.track; }
      g.laps = o.kind === 'trial' ? 5 : o.tier === 2 ? 4 : LAPS;
      for (const p of T.pads) p.cool = 0;
      g.cars.length = 0; g.order.length = 0; g.shots.length = 0; g.rings.length = 0; g.pop.length = 0; parts.p.length = 0;
      // grid: the quick ones toward the front with a little luck mixed in, the player sixth
      const rv = o.kind === 'trial' ? [] : RIVALS.map(r => ({ r, k: r.skill + rand(-0.03, 0.03) })).sort((a, b) => b.k - a.k).map(q => q.r);
      const mySlot = o.kind === 'trial' ? 0 : demo ? 4 : 5;
      let q = 0;
      for (let slot = 0; slot < (rv.length ? NCARS : 1); slot++) {
        const me = slot === mySlot, r = me ? null : rv[q++], c = makeCar(me, r, me ? o.craft : r.craft, slot);
        if (me) { g.me = c; if (demo || o.auto) c.ai = driver(1, 0.9, true); }
        else { c.ai = driver(r.skill, g.tierD.margin * r.skill); c.base = c.pace = g.tierD.pace * r.skill; }
        const back = 6 + slot * 6.5;
        c.s = demo ? (40 + (NCARS - slot) * 11) : T.L - back; c.dist = demo ? c.s : -back; c.lat = slot & 1 ? 4.2 : -4.2;
        if (demo) { c.v = g.tierD.vmax * 0.8; c.lapN = 0; }
        trk(T, c.s, O); c.y = c.gy = O.y - c.lat * Math.sin(O.bank) + HOVER;
        g.cars.push(c); g.order.push(c);
        place(c, 0.016);
      }
      g.phase = demo ? 'go' : 'intro'; g.phaseT = 0; g.raceT = 0; g.cd = 3; g.count = 4; g.launch = -1; g.wrongT = 0; g.critT = 0; g.lapFlash = 0; g.lastLap = 0; g.res = null; g.newRec = false;
      g.cam.lat = g.me.lat; g.cam.lift = 0; g.cam.dir = 1; g.cam.roll = 0;
      const key = o.tier + '_' + o.track;
      g.ghost = o.kind === 'trial' && save.ghost[key] && Array.isArray(save.ghost[key].d) ? save.ghost[key] : null;
      g.rec = []; g.recT = 0;
      if (!demo) { banner(TRACKS[o.track].name.toUpperCase(), g.V.name + ' \u00b7 ' + g.tierD.name + ' \u00b7 ' + g.laps + ' laps', g.V.edge, 2.6); say('rift-line'); AG.audio.music.play('rift'); }
      camera(0.016);
    }

    /* where a craft is in the world, and how it sits: bob, pitch with the slope, lean into the turn */
    function place(c, dt) {
      const T = g.T;
      spot(T, c.s, c.lat, 0.07, O);
      c.sx = O.x; c.sy = O.y; c.sz = O.z; c.sa = O.a + c.a; c.sp = O.pitch * Math.cos(c.a); c.sb = O.bank * Math.cos(c.a);
      const nx = -Math.sin(O.a) * Math.sin(O.bank), nz = Math.cos(O.a) * Math.sin(O.bank), vf = clamp(c.v / 90, 0, 1);
      const bob = c.out ? 0 : Math.sin(g.t * 2.4 + c.ph) * 0.07 + Math.sin(g.t * 3.9 + c.ph * 2) * 0.035;
      c.x = O.x + nx * HOVER; c.z = O.z + nz * HOVER;
      c.py = (c.out ? Math.max(O.y + 0.25, c.y - 0.9) : c.y) - 0.5 + bob - Math.max(0, c.landT - 0.12) * 1.6;
      let spin = 0;
      if (c.spinT > 0) { const k = c.spinT / 0.85; spin = k * k * (3 - 2 * k) * TAU; }
      c.yaw = O.a + c.a + spin;
      const pt = c.air ? clamp(Math.atan2(c.vy, Math.max(c.v, 24)), -0.5, 0.35) : c.sp + (c.thrV - c.inp.brk) * 0.02 * (1 - vf);
      const rt = c.sb + clamp(c.steer * (0.08 + 0.2 * vf) + (c.abR - c.abL) * 0.14 + clamp(c.a - c.va, -0.6, 0.6) * 0.32, -0.46, 0.46) + (c.out ? 0.3 : 0);
      c.pitchV = damp(c.pitchV, pt, 9, dt); c.rollV = damp(c.rollV, rt, 8, dt);
      // the craft's own axes, for engines and trails
      const ca = Math.cos(c.yaw), sa = Math.sin(c.yaw), cp = Math.cos(c.pitchV), sp = Math.sin(c.pitchV), cr = Math.cos(c.rollV), sr = Math.sin(c.rollV);
      c.ax[0] = cp * ca; c.ax[1] = sp; c.ax[2] = cp * sa;
      c.ay[0] = -cr * sp * ca - sr * sa; c.ay[1] = cr * cp; c.ay[2] = -cr * sp * sa + sr * ca;
      c.az[0] = sr * sp * ca - cr * sa; c.az[1] = -sr * cp; c.az[2] = sr * sp * sa + cr * ca;
      // light trails: a short history of the two wing tips
      c.trT -= dt;
      if (c.trT <= 0) {
        c.trT = 0.012;
        const tr = c.tr; tr.copyWithin(6, 0, 66);
        const e = ENGINES[c.model], lx = e[0][0] - 0.1, ly = e[0][1], lz = c.model === 1 ? 1.75 : c.model === 3 ? 1.6 : Math.abs(e[0][2]);
        for (let s = 0; s < 2; s++) { const z = s ? -lz : lz; tr[s * 3] = c.x + c.ax[0] * lx + c.ay[0] * ly + c.az[0] * z; tr[s * 3 + 1] = c.py + c.ax[1] * lx + c.ay[1] * ly + c.az[1] * z; tr[s * 3 + 2] = c.z + c.ax[2] * lx + c.ay[2] * ly + c.az[2] * z; }
        if (c.trN < 12) c.trN++;
      }
    }

    /* ---------- physics: one step for any craft from its inputs ---------- */
    function stepCraft(c, dt, live) {
      const T = g.T, tier = g.tierD, K = c.K, inp = c.inp;
      trk(T, c.s, O);
      const curv = O.curv, bank = O.bank, seg = O.i;
      c.boostT = Math.max(0, c.boostT - dt); c.padT = Math.max(0, c.padT - dt); c.aegisT = Math.max(0, c.aegisT - dt); c.spinT = Math.max(0, c.spinT - dt);
      c.wallT = Math.max(0, c.wallT - dt); c.hitT = Math.max(0, c.hitT - dt); c.landT = Math.max(0, c.landT - dt); c.bumpT = Math.max(0, c.bumpT - dt); c.chargeT = Math.max(0, c.chargeT - dt);
      if (c.item) c.itemT += dt;
      const go = live && !c.out;
      const thr = go ? inp.thr : 0, brk = go ? inp.brk : 0, sIn = go ? inp.steer : 0, abl = go && inp.abl ? 1 : 0, abr = go && inp.abr ? 1 : 0;
      // a pilot's stick held hard over leans on that side's air brake by itself, so the stick alone can take any bend at a price in speed
      const lean = !c.ai && Math.abs(sIn) > 0.8 && c.steer * sIn > 0.64 ? (Math.abs(c.steer) - 0.8) * 3.6 : 0;
      c.steer = damp(c.steer, sIn, 9, dt); c.abL = damp(c.abL, Math.max(abl, sIn < 0 ? lean : 0), 14, dt); c.abR = damp(c.abR, Math.max(abr, sIn > 0 ? lean : 0), 14, dt); c.thrV = damp(c.thrV, live ? thr : inp.thr * 0.5, 6, dt);
      const vf = clamp(c.v / 100, 0, 1), wb = K.turn * lerp(1.5, 0.55, vf), spin = c.spinT > 0;
      let w = c.steer * wb + (c.abR - c.abL) * 0.6 * K.turn * Math.min(1, c.v / 25);
      w *= clamp(c.v / 7, 0.3, 1) * (c.air ? 0.5 : 1) * (spin ? 0.3 : 1);
      let top = tier.vmax * K.speed * c.pace, acc = tier.acc * K.acc;
      if (c.boostT > 0) { top *= 1.28; acc *= 2.6; } else if (c.padT > 0) { top *= 1.16; acc *= 2.0; }
      top *= 1 + 0.06 * c.slipK; acc *= 1 + 0.5 * c.slipK;
      if (c.leechT > 0) {
        const t = c.leechTgt, gp = t ? gapS(t.s, c.s) : 0;
        if (!t || t.out || gp < -6 || gp > 200 || t.aegisT > 0) c.leechT = 0;
        else {
          c.leechT -= dt; top *= 1.1; acc *= 1.7;
          if (t.v > tier.vmax * 0.55) t.v -= 8 * dt;
          const d = Math.min(t.sh - 6, 5 * dt); if (d > 0) { t.sh -= d; c.sh = Math.min(K.shield, c.sh + d); }
        }
      }
      if (go) {
        const r = c.v / top;
        if (r < 1) c.v += acc * thr * (1 - r * r) * dt; else c.v = damp(c.v, top, 0.8, dt);
        c.v -= ((1 - thr) * (1.5 + c.v * 0.1) + brk * 52 + (c.abL + c.abR) * (2 + c.v * 0.075) + O.slope * 12) * dt;
      } else c.v = damp(c.v, 0, c.out ? 0.9 : 6, dt);
      if (c.v < 0) c.v = 0;
      // heading relative to the track; the velocity follows the nose with a little slide
      const ds = c.v * Math.cos(c.va) * dt / clamp(1 - c.lat * curv, 0.6, 1.5), turn = curv * ds * (1 - O.carry);
      c.a += w * dt - turn; c.va -= turn;
      if (!abl && !abr && Math.abs(c.a) < 0.8) c.a *= Math.exp(-(1 - Math.min(1, Math.abs(sIn) * 1.5)) * 1.2 * dt);
      let rel = c.va - c.a; if (rel > Math.PI) rel -= TAU; else if (rel < -Math.PI) rel += TAU;
      c.va = c.a + rel * Math.exp(-K.grip * (abl || abr ? 0.62 : 1) * (c.air ? 0.3 : 1) * dt);
      if (c.a > Math.PI) { c.a -= TAU; c.va -= TAU; } else if (c.a < -Math.PI) { c.a += TAU; c.va += TAU; }
      c.s += ds; c.dist += ds; c.lat += c.v * Math.sin(c.va) * dt;
      if (c.s >= T.L) c.s -= T.L; else if (c.s < 0) c.s += T.L;
      // the barrier: slide along it, pay in speed and shield
      const lim = T.hw - 1.55;
      if (Math.abs(c.lat) > lim) {
        const sg = c.lat > 0 ? 1 : -1; c.lat = sg * lim;
        const vn = c.v * Math.sin(c.va) * sg;
        if (vn > 0) {
          const nose = c.a - c.va;
          c.v = Math.max(0, c.v * (c.wallT <= 0 ? 0.95 : 1) - vn * 0.55 - (10 + c.v * 0.22) * dt);
          c.va = Math.cos(c.va) < 0 ? (c.va > 0 ? Math.PI : -Math.PI) + sg * 0.03 : -sg * 0.03;
          c.a = c.va + nose * 0.45;
          if (!c.out) {
            // a scrape can wear the pilot's shield down to its last few points but only a hard hit or a weapon finishes the job
            let dmg = (Math.min(14, vn > 4.5 ? (vn - 4.5) * 0.3 : 0) + 3 * dt) * (c.ai && !c.ai.human ? 0.7 : 1);
            if (c.me && vn < Math.max(9, c.v * 0.2)) dmg = Math.min(dmg, Math.max(0, c.sh - 8));
            if (dmg > 0) hurt(c, dmg);
          }
          c.wallSide = sg; c.wallV = vn; c.wallT = 0.14;
          if (vn > 6 && c.hitT <= 0) { c.hitT = 0.3; crash(c, vn); }
        }
      }
      // height: glued to the deck until it falls away faster than the craft can follow
      const gy = O.y - c.lat * Math.sin(bank) + HOVER;
      if (!c.air) {
        const vyN = dt > 0 ? (gy - c.gy) / dt : 0;
        if (dt > 0 && (vyN - c.vy) / dt < -GRAV * 1.7 && c.v > 22 && !c.out) { c.air = true; c.airT = 0; c.vy -= GRAV * dt; c.y = c.gy + c.vy * dt; if (c.y < gy) { c.y = gy; c.air = false; c.vy = vyN; } }
        else { c.vy = vyN; c.y = gy; }
      } else {
        c.airT += dt; c.vy -= GRAV * dt; c.y += c.vy * dt;
        if (c.y <= gy) {
          const hit = (gy - c.gy) / dt - c.vy;
          c.y = gy; c.air = false; c.vy = (gy - c.gy) / dt;
          if (c.airT > 0.22) { c.landT = 0.3; landed(c, hit); }
        }
      }
      c.gy = gy;
      // what is painted on the deck here
      let on = null;
      const pads = T.segPads[seg];
      if (pads && !c.air && !c.out) for (let k = 0; k < pads.length; k++) { const p = pads[k]; if (c.lat > p.l0 - 0.7 && c.lat < p.l1 + 0.7) { on = p; break; } }
      if (on && live) {
        if (on.kind === 1) { if (c.lastPad !== on) { c.padT = 1.25; c.v = Math.min(c.v + 7, tier.vmax * 1.32); if (c.me) { sfx.dash(); rumble(0.3, 0.7, 180); g.cam.shake = Math.max(g.cam.shake, 0.35); } } }
        else if (on.kind === 2) { if (!c.item && on.cool <= 0) { giveItem(c); on.cool = 3.2; } }
        else if (c.sh < K.shield) {
          const was = c.sh; c.sh = Math.min(K.shield, c.sh + 30 * dt); c.chargeT = 0.25;
          if (c.me && c.sh >= K.shield && was < K.shield) { sfx.power(); say('rift-restored', true); }
        }
      }
      c.lastPad = on;
      c.hot = damp(c.hot, c.boostT > 0 ? 1 : c.padT > 0 ? 0.7 : 0, 6, dt);
    }
    function hurt(c, dmg) {
      if (c.aegisT > 0 || c.out || (g.phase === 'done' && c.me)) return;
      const K = c.K, was = c.sh / K.shield;
      c.sh -= dmg;
      if (c.me && was >= 0.25 && c.sh / K.shield < 0.25 && c.sh > 0) { say('rift-crit'); sfx.alarm(); }
      if (c.sh <= 0) retire(c);
    }
    function retire(c) {
      c.sh = 0; c.out = true; c.item = 0; c.leechT = 0;
      spot(g.T, c.s, c.lat, 1, O2);
      if (near(c)) {
        parts.burst(O2.x, O2.y, O2.z, '#ffb45e', 26, 16, { life: 0.9, size: 0.34, add: true, colors: ['#ffb45e', '#fff0b0', '#ff6a3c'] });
        parts.burst(O2.x, O2.y, O2.z, '#3a3a40', 12, 6, { life: 1.6, size: 1.1, grow: 2.4, g: 2, alpha: 0.55 });
        sfx.bigBoom(); fx.shake(c.me ? 0.9 : 0.3);
      }
      if (c.me) { rumble(1, 1, 700); fx.flash('#ffb45e', 0.5); say('rift-out'); endRace(); }
      else if (g.me && !AG.demo && g.phase === 'go') popup(c.name + ' IS OUT', C.warn);
    }
    function crash(c, vn) {
      if (!near(c)) return;
      spot(g.T, c.s, c.lat + c.wallSide * 1.3, 0.9, O2);
      parts.burst(O2.x, O2.y, O2.z, '#ffd27a', Math.min(18, 6 + vn * 0.6), 9 + vn * 0.3, { life: 0.4, size: 0.2, add: true, colors: ['#ffd27a', '#fff3c8', '#ff8a3c'] });
      if (c.me) { sfx.bump(); rumble(clamp(0.4 + vn * 0.03, 0, 1), 0.5, 160 + vn * 6); fx.shake(clamp(0.12 + vn * 0.014, 0, 0.6)); }
    }
    function landed(c, hit) {
      if (!near(c)) return;
      spot(g.T, c.s, c.lat, 0.2, O2);
      for (const s of [1.2, -1.2]) parts.burst(O2.x - Math.sin(O2.a) * s, O2.y, O2.z + Math.cos(O2.a) * s, '#fff3c8', 5, 7, { life: 0.3, size: 0.16, add: true, up: 0.4 });
      if (c.me) { sfx.land(); rumble(clamp(hit * 0.02, 0.3, 0.9), 0.4, 180); fx.shake(clamp(hit * 0.008, 0.08, 0.4)); }
    }

    /* ---------- pick-ups ---------- */
    function giveItem(c) {
      const p = c.pos, n = g.cars.length;
      let k = 6;
      if (g.kind !== 'trial') {
        const w = [0, 3, p > 1 ? 3 : 0.3, p < n ? 2.4 : 0.5, 2, p <= 2 ? 2.6 : 1.6, p > 4 ? 3.4 : 2.2, p > 1 ? 1.8 : 0];
        let tot = 0; for (let i = 1; i < 8; i++) tot += w[i];
        let r = Math.random() * tot; k = 7;
        for (let i = 1; i < 8; i++) { r -= w[i]; if (r <= 0) { k = i; break; } }
      }
      c.item = k; c.itemT = 0;
      if (c.ai) c.ai.useT = rand(0.7, 3.2);
      if (c.me) { sfx.pickup(); rumble(0.15, 0.5, 90); g.hudItemT = 0; say('rift-' + ITEMS[k].id, true); }
    }
    function ahead(c, max) { let best = null, bg = max; for (const o of g.cars) { if (o === c || o.out) continue; const gp = gapS(o.s, c.s); if (gp > 1.5 && gp < bg) { bg = gp; best = o; } } return best; }
    function useItem(c) {
      const k = c.item, T = g.T; if (!k || c.out) return;
      c.item = 0;
      const loud = near(c);
      if (k === 1) { g.shots.push({ k, s: c.s + 3.2, lat: c.lat, v: c.v + 96, vl: Math.sin(c.va) * (c.v + 96) * 0.5, own: c, t: 0, life: 2.3, tgt: null }); if (loud) sfx.shoot(); }
      else if (k === 2) { g.shots.push({ k, s: c.s + 3.2, lat: c.lat, v: Math.max(c.v + 40, 80), vl: 0, own: c, t: 0, life: 7, tgt: ahead(c, 420) }); if (loud) sfx.shootSoft(); }
      else if (k === 3) { let nS = 0; for (const s of g.shots) if (s.k === 3) nS++; if (nS < 8) g.shots.push({ k, s: (c.s - 4.5 + T.L) % T.L, lat: c.lat, v: 0, vl: 0, own: c, t: 0, life: 50, tgt: null }); if (loud) sfx.tick(420); }
      else if (k === 4) {
        g.rings.push({ s: c.s, lat: c.lat, t: 0, own: c });
        let caught = 0; g.hush = true;
        for (const o of g.cars) { if (o === c || o.out) continue; const gp = gapS(o.s, c.s); if (Math.abs(gp) < 34) { if (o.aegisT <= 0) caught++; strike(o, 14, 0.72, c); o.va += clamp((o.lat - c.lat) * 0.04, -0.2, 0.2); } }
        g.hush = false;
        if (c.me) popup(caught ? 'SHOCKRING CAUGHT ' + caught : 'SHOCKRING MISSED', caught ? C.gold : C.dim);
        for (let i = g.shots.length - 1; i >= 0; i--) { const s = g.shots[i]; if (s.own !== c && Math.abs(gapS(s.s, c.s)) < 34) g.shots.splice(i, 1); }
        if (loud) { sfx.boom(); if (c.me) { rumble(0.8, 0.8, 320); fx.shake(0.35); } }
      }
      else if (k === 5) { c.aegisT = 6; if (loud) sfx.power(); }
      else if (k === 6) { c.boostT = 2.6; if (c.me) { sfx.dash(); rumble(0.5, 0.9, 420); g.cam.shake = 0.6; } }
      else if (k === 7) { const t = ahead(c, 150); if (t) { c.leechT = 3.4; c.leechTgt = t; if (t.me) { popup('LEECHED BY ' + c.name, ITEMS[7].col); sfx.alarm(); } } else c.boostT = Math.max(c.boostT, 0.9); if (loud) sfx.spring(); }
      if (c.me) g.hudItemT = 0;
    }
    function absorb(c) {
      if (!c.item || c.out) return;
      c.item = 0; c.sh = Math.min(c.K.shield, c.sh + 24); c.chargeT = 0.5;
      if (c.me) { sfx.coin(2); rumble(0.2, 0.4, 120); popup('ABSORBED +24 SHIELD', C.good); }
    }
    /* a weapon lands on craft t */
    function strike(t, dmg, slow, by) {
      spot(g.T, t.s, t.lat, 1, O2);
      const loud = near(t);
      if (t.aegisT > 0) {
        t.aegisT = Math.max(0.3, t.aegisT - 1.5);
        if (loud) { parts.burst(O2.x, O2.y, O2.z, '#8fe8d8', 12, 10, { life: 0.4, size: 0.22, add: true }); sfx.hit(); }
        if (t.me) popup('AEGIS HELD', ITEMS[5].col);
        return;
      }
      t.v *= slow; t.spinT = 0.85; t.hitT = 0.4;
      if (loud) {
        parts.burst(O2.x, O2.y, O2.z, '#ffb45e', 16, 13, { life: 0.5, size: 0.26, add: true, colors: ['#ffb45e', '#fff0b0', '#ff6a3c'] });
        parts.burst(O2.x, O2.y, O2.z, '#4a4a52', 5, 4, { life: 0.9, size: 0.8, grow: 1.8, g: 1, alpha: 0.4 });
        sfx.boom();
      }
      if (t.me) { rumble(1, 0.8, 380); fx.shake(0.55); fx.flash('#ff6a3c', 0.22); if (by && by !== t) popup('HIT BY ' + by.name, C.warn); }
      else if (by && by.me) { if (!g.hush) popup('HIT ' + t.name, C.gold); g.score += 150 * (g.tier + 1); rumble(0.3, 0.5, 140); }
      hurt(t, dmg * (t.ai && !t.ai.human ? 0.8 : 0.62 + g.tier * 0.19));
    }
    function updateShots(dt) {
      const T = g.T;
      for (let i = g.shots.length - 1; i >= 0; i--) {
        const s = g.shots[i];
        s.t += dt;
        if (s.k === 2) {
          if (!s.tgt || s.tgt.out) s.tgt = ahead(s, 300);
          s.v = Math.min(s.v + 40 * dt, g.tierD.vmax * 1.45);
          const want = s.tgt && gapS(s.tgt.s, s.s) < 140 ? s.tgt.lat : T.line[idx(s.s + 20)] * 0.6;
          s.lat += clamp(want - s.lat, -16 * dt, 16 * dt);
        }
        const step = s.v * dt;
        s.s += step; s.lat += s.vl * dt; if (s.s >= T.L) s.s -= T.L;
        let dead = s.t > s.life || Math.abs(s.lat) > T.hw - 0.6;
        if (!dead && (s.k !== 3 || s.t > 0.6)) for (const c of g.cars) {
          if (c.out || (c === s.own && (s.k !== 3 || s.t < 2.5))) continue;
          if (Math.abs(gapS(c.s, s.s)) < 3.3 + step && Math.abs(c.lat - s.lat) < 2.4 && (!c.air || c.y - c.gy < 2.5)) { strike(c, s.k === 1 ? 17 : s.k === 2 ? 21 : 19, s.k === 3 ? 0.55 : 0.64, s.own); dead = true; break; }
        }
        if (dead) {
          if (s.t <= s.life && near(s)) { spot(T, s.s, s.lat, 1, O2); parts.burst(O2.x, O2.y, O2.z, ITEMS[s.k].col, 8, 8, { life: 0.35, size: 0.2, add: true }); }
          g.shots.splice(i, 1);
        }
      }
      for (let i = g.rings.length - 1; i >= 0; i--) { g.rings[i].t += dt; if (g.rings[i].t > 0.6) g.rings.splice(i, 1); }
      for (const p of T.pads) if (p.cool > 0) p.cool -= dt;
    }

    /* ---------- the rivals' driver (and the player's stand-in for the attract mode) ---------- */
    function drive(c, dt) {
      const T = g.T, D = c.ai, K = c.K, inp = c.inp, v = c.v;
      inp.use = inp.absorb = false;
      const look = 10 + v * 0.42, iN = idx(c.s + v * 0.1), iL = idx(c.s + look);
      let latT = T.line[iL] * D.lineUse + D.off, healing = false;
      if (T.chargeMid >= 0 && c.sh < K.shield * D.heal) { const gp = gapS(T.chargeMid, c.s); if (gp > -T.chargeLen * 0.5 && gp < T.chargeLen * 0.5 + 60 + v) { latT = T.chargeLat; healing = true; } }
      if (!healing) for (let k = 0; k < T.padS.length; k++) {
        const p = T.padS[k], gp = gapS(p.s, c.s);
        if (gp > 6 && gp < 30 + v * 0.9 && (p.kind === 1 || (!c.item && p.cool <= 0)) && Math.abs(p.lat - latT) < D.reach) { latT = p.lat; break; }
      }
      let aheadC = null, aheadG = 1e9, behindG = 1e9, closeN = 0;
      for (const o of g.cars) {
        if (o === c || o.out) continue;
        const gp = gapS(o.s, c.s);
        if (gp > 0 && gp < aheadG) { aheadG = gp; aheadC = o; }
        if (gp < 0 && -gp < behindG) behindG = -gp;
        if (Math.abs(gp) < 28) closeN++;
        if (gp > 1 && gp < 10 + v * 0.3 && o.v < v + 3 && Math.abs(o.lat - latT) < 3.6) latT = o.lat + (o.lat > c.lat + 0.4 ? -4.4 : o.lat < c.lat - 0.4 ? 4.4 : o.lat > 0 ? -4.4 : 4.4);
        else if (Math.abs(gp) <= 5 && Math.abs(o.lat - c.lat) < 3.4) latT = c.lat + (c.lat > o.lat ? 1.4 : -1.4);
      }
      if (D.skill > 0.93) for (const s of g.shots) if (s.k === 3) { const gp = gapS(s.s, c.s); if (gp > 0 && gp < 20 + v * 0.5 && Math.abs(s.lat - latT) < 3.2) latT = s.lat + (s.lat > 0 ? -4.6 : 4.6); }
      const edge = T.hw - 3.4;
      latT = clamp(latT + Math.sin(g.t * D.wobF + D.ph) * D.wob, -edge, edge);
      const wb = K.turn * lerp(1.5, 0.55, clamp(v / 100, 0, 1));
      let st;
      if (Math.abs(c.a) > 1.25) st = c.a > 0 ? -1 : 1;
      else { const want = Math.atan2(latT - c.lat, look); st = (T.curv[iN] * v * (1 - T.carry[iN]) + (want - c.a) * 2.8 + (want - c.va) * 1.2) / wb; }
      inp.abl = st < -1.06; inp.abr = st > 1.06; inp.steer = clamp(st, -1, 1);
      // look down the road for the tightest bend and brake in time; now and then, misjudge it
      D.errT -= dt; D.errNext -= dt;
      if (D.errNext <= 0 && !D.human) { D.errNext = rand(10, 30) / g.tierD.err * (0.6 + (D.skill - 0.9) * 6); D.errT = rand(0.8, 1.5); }
      const m = D.margin * (D.errT > 0 ? 1.4 : 1), A = 2.04 * K.turn * m, B = 0.0095 * K.turn * m;
      let thr = 1, brk = 0;
      for (let d = 0; d < 190; d += 10) {
        const vAllow = A / (T.need[idx(c.s + d)] + B);
        if (vAllow < v) { const room = (v * v - vAllow * vAllow) / 60; if (room > d - 6) { thr = 0; brk = room > d + 14 ? 1 : room > d ? 0.5 : 0; break; } }
      }
      if (Math.abs(c.a) > 1.25) { thr = 0.5; brk = 0; }
      inp.thr = thr; inp.brk = brk;
      // wedged somewhere: point back down the track
      if (g.phase !== 'go' && g.phase !== 'done') { c.stuckT = 0; return; }
      c.stuckT = v < 4 ? c.stuckT + dt : 0;
      if (c.stuckT > 2.2) { c.a = c.va = 0; c.lat *= 0.7; c.stuckT = 0; }
      if (!c.item) return;
      D.useT -= dt;
      if (c.sh < K.shield * 0.28 && c.item !== 5) { inp.absorb = true; return; }
      if (D.useT > 0) return;
      const k = c.item, straight = T.need[iN] < 0.003 && T.need[idx(c.s + 50)] < 0.003 && T.need[idx(c.s + 100)] < 0.004;
      let fire = false;
      if (k === 1) fire = !!aheadC && aheadG < 75 && Math.abs(aheadC.lat - c.lat) < 2.4 && Math.abs(c.a) < 0.08 && T.need[iN] < 0.003;
      else if (k === 2) fire = !!aheadC && aheadG < 240;
      else if (k === 3) fire = behindG < 45 || c.itemT > 9;
      else if (k === 4) fire = closeN > 0;
      else if (k === 5) fire = c.sh < K.shield * 0.65 || c.itemT > 8;
      else if (k === 6) fire = straight && v > g.tierD.vmax * 0.5;
      else fire = !!aheadC && aheadG < 130 && aheadG > 8;
      if (!fire && c.itemT > 16) { if (k === 1 || k === 2 || k === 7) inp.absorb = true; else fire = true; }
      inp.use = fire;
    }

    /* ---------- one frame of racing ---------- */
    const cmp = (a, b) => (a.fin !== b.fin ? (a.fin ? -1 : 1) : a.fin ? a.finT - b.finT : a.out !== b.out ? (a.out ? 1 : -1) : b.dist - a.dist);
    function updateRace(dt, ctl) {
      const T = g.T, me = g.me, demo = g.kind === 'demo';
      g.phaseT += dt; g.ban.t += dt;
      if (g.phase === 'intro') {
        if (g.phaseT > 2.7 || (g.phaseT > 0.5 && ctl.hit.a)) { g.phase = 'count'; g.phaseT = 0; g.cd = 3.15; g.count = 4; }
      } else if (g.phase === 'count') {
        g.cd -= dt;
        const n = Math.ceil(g.cd);
        if (n < g.count && n >= 1 && n <= 3) { g.count = n; sfx.tick(n === 1 ? 760 : 620); say(['', 'rift-one', 'rift-two', 'rift-three'][n]); }
        if (g.cd <= 0) {
          g.phase = 'go'; g.phaseT = 0; g.count = 0; sfx.start(); say('rift-go'); rumble(0.5, 0.8, 220);
          for (const c of g.cars) {
            if (c.me && !c.ai) { if (g.launch >= 0 && g.launch < 0.42) { c.boostT = 1.5; popup('BOOST START', C.gold); sfx.dash(); g.score += 200; } }
            else if (c.ai.hop) c.boostT = 1.2;
          }
        }
      }
      const live = g.phase === 'go' || g.phase === 'done';
      if (live) g.raceT += dt;
      // inputs
      for (const c of g.cars) {
        if (c.ai && (c !== me || demo || c.ai.human)) {
          drive(c, dt);
          if (g.phase === 'go' && g.phaseT < c.ai.launch) c.inp.thr = 0;
          if (c.fin) { c.inp.thr *= 0.55; c.inp.use = false; }
        }
        if (c === me && !c.ai) {
          const inp = c.inp, sx = clamp(ctl.mx, -1, 1);
          inp.steer = Math.sign(sx) * Math.pow(Math.abs(sx), 1.35);
          inp.thr = Math.max(ctl.rt || 0, ctl.pad.a ? 1 : 0); inp.brk = Math.max(ctl.lt || 0, ctl.pad.b ? 1 : 0);
          inp.abl = !!ctl.pad.lb; inp.abr = !!ctl.pad.rb; inp.use = !!ctl.hit.x; inp.absorb = !!ctl.hit.y;
          if (g.phase === 'count') { if (inp.thr > 0.5) { if (g.launch < 0) g.launch = g.cd; } else g.launch = -1; }
        }
        if (live && !c.out) { if (c.inp.absorb) absorb(c); else if (c.inp.use) useItem(c); }
      }
      // motion
      for (const c of g.cars) {
        const was = c.lapN;
        stepCraft(c, dt, live);
        if (live && !c.fin) {
          const ln = Math.floor(c.dist / T.L);
          if (ln > c.lapN) { c.lapN = ln; if (was < 0) c.lapStart = g.raceT; else lapDone(c); }
        }
        place(c, dt);
      }
      if (live) {
        // contact, slipstream, the gentle hand that keeps the field together
        const cs = g.cars;
        for (let i = 0; i < cs.length; i++) {
          const a = cs[i]; if (a.out) continue;
          let best = 0;
          for (let j = 0; j < cs.length; j++) {
            if (j === i) continue;
            const b = cs[j]; if (b.out) continue;
            const gp = gapS(b.s, a.s), dl = a.lat - b.lat;
            if (gp > 5 && gp < 48 && Math.abs(dl) < 3 && b.v > 25) best = Math.max(best, 1 - (gp - 5) / 43);
            if (j > i && Math.abs(gp) < 4.5 && Math.abs(dl) < 2.7 && !a.air && !b.air) {
              const side = dl >= 0 ? 1 : -1, push = (2.7 - Math.abs(dl)) * 0.5;
              a.lat += side * push; b.lat -= side * push; a.va += side * 0.03; b.va -= side * 0.03;
              const front = gp > 0 ? b : a, rear = gp > 0 ? a : b;
              if (rear.v > front.v) { const mid = (rear.v + front.v) / 2; rear.v = mid - 1; front.v = mid + 1; }
              if (a.bumpT <= 0 && b.bumpT <= 0) {
                a.bumpT = b.bumpT = 0.45; hurt(a, 1.5); hurt(b, 1.5);
                if (a.me || b.me) { sfx.bump(); rumble(0.6, 0.4, 150); fx.shake(0.2); spot(T, a.s, (a.lat + b.lat) / 2, 1, O2); parts.burst(O2.x, O2.y, O2.z, '#ffd27a', 8, 8, { life: 0.3, size: 0.18, add: true }); }
              }
            }
          }
          a.slipK = damp(a.slipK, best > 0 ? 0.4 + 0.6 * best : 0, best > 0 ? 2.5 : 4, dt);
          if (a.ai && !a.ai.human && me && !demo) a.pace = damp(a.pace, a.base * (1 + clamp((me.dist - a.dist) / 1200, -0.035, 0.02)), 0.5, dt);
        }
        updateShots(dt);
        g.order.sort(cmp);
        for (let i = 0; i < g.order.length; i++) g.order[i].pos = i + 1;
        effects(dt);
        if (g.phase === 'go' && !me.out) {
          // facing the wrong way
          if (Math.cos(me.va) < -0.3 && me.v > 6) { g.wrongT += dt; if (g.wrongT > 0.8 && g.wrongT - dt <= 0.8) { say('rift-wrong'); sfx.alarm(); } } else g.wrongT = 0;
          if (me.sh < me.K.shield * 0.25) { g.critT += dt; if (g.critT > 1.1) { g.critT = 0; if (!demo) AG.audio.tone({ type: 'square', f: 520, dur: 0.07, vol: 0.07 }); } }
          // time-trial ghost: note where we are a few times a second
          if (g.kind === 'trial' && me.lapN >= 0) { g.recT += dt; if (g.recT >= 0.15) { g.recT -= 0.15; if (g.rec.length < 1200) g.rec.push(Math.round(me.s * 4), Math.round(me.lat * 8)); } }
          g.score += me.v * dt * 0.08 * (g.tier + 1);
        }
        if (g.phase === 'done' && g.phaseT > (me.out ? 3.2 : 4.2)) { if (demo) g.over = true; else if (g.mode === 'race') showResults(); }
        if (demo && g.raceT > 140) g.over = true;
      }
      for (let i = g.pop.length - 1; i >= 0; i--) { g.pop[i].t += dt; if (g.pop[i].t > 2.2) g.pop.splice(i, 1); }
      g.lapFlash = Math.max(0, g.lapFlash - dt); g.hudItemT += dt;
      camera(dt);
      if (!demo && g.mode === 'race') AG.audio.engine(clamp(me.v / (g.tierD.vmax * 1.1), 0.05, 1.2) * (me.out ? 0 : 1) + (g.phase === 'count' ? me.inp.thr * 0.3 : 0), me.inp.thr);
    }
    function lapDone(c) {
      const t = g.raceT - c.lapStart; c.lapStart = g.raceT; c.laps.push(t);
      if (!c.best || t < c.best) c.best = t;
      if (c.lapN >= g.laps) { c.fin = true; c.finT = g.raceT; }
      if (!c.me) return;
      const key = g.tier + '_' + g.ti, old = save.lap[key] || 0, demo = AG.demo;
      g.lastLap = t; g.lapDelta = old ? t - old : 0; g.lapFlash = 3.2; g.newLap = !demo && (!old || t < old);
      if (!demo && (!old || t < old)) {
        save.lap[key] = Math.round(t * 1000) / 1000; g.newRec = true; g.score += 500 * (g.tier + 1);
        if (g.kind === 'trial') { save.ghost[key] = { t: save.lap[key], d: g.rec.slice() }; g.ghost = save.ghost[key]; }
        persist(); if (!c.fin && c.lapN !== g.laps - 1) say('rift-record'); sfx.extra();
      } else if (g.kind === 'trial' && !demo && (!save.ghost[key] || t < save.ghost[key].t)) { save.ghost[key] = { t: Math.round(t * 1000) / 1000, d: g.rec.slice() }; g.ghost = save.ghost[key]; persist(); }
      g.rec.length = 0; g.recT = 0;
      if (c.fin) endRace();
      else if (c.lapN === g.laps - 1) { banner('FINAL LAP', g.newLap ? 'NEW LAP RECORD' : '', g.newLap ? C.gold : g.V.edge, 1.8); say('rift-final'); sfx.extra(); }
      else { banner('LAP ' + (c.lapN + 1), g.newLap ? 'NEW LAP RECORD' : '', g.newLap ? C.gold : '#ffffff', 1.5); sfx.coin(0); }
    }
    function endRace() {
      if (g.phase === 'done') return;
      g.phase = 'done'; g.phaseT = 0;
      const me = g.me;
      g.order.sort(cmp); for (let i = 0; i < g.order.length; i++) g.order[i].pos = i + 1;
      if (!me.out) { if (!me.ai) me.ai = driver(1, 0.8, true); sfx.clear(); rumble(0.6, 0.9, 500); fx.flash('#ffffff', 0.25); }
      if (AG.demo) return;
      banner(me.out ? 'RETIRED' : g.kind === 'trial' ? 'SESSION COMPLETE' : 'FINISHED ' + PLACE[me.pos - 1].toUpperCase(), me.out ? 'Shield exhausted' : fmtT(me.finT), me.out ? C.warn : me.pos <= 3 ? C.gold : '#ffffff', 3.4);
      if (!me.out && g.kind !== 'trial') say(me.pos === 1 ? 'rift-first' : me.pos === 2 ? 'rift-second' : me.pos === 3 ? 'rift-third' : 'rift-done');
      else if (!me.out) say('rift-done');
    }

    /* sparks, exhaust, weather: everything that is only for show */
    function effects(dt) {
      const T = g.T, me = g.me, V = g.V;
      for (const c of g.cars) {
        if (!near(c)) continue;
        if (c.wallT > 0 && c.v > 8 && chance(dt * 50)) {
          spot(T, c.s - 0.6, c.lat + c.wallSide * 1.35, 0.8, O2);
          parts.add({ x: O2.x, y: O2.y, z: O2.z, vx: -Math.cos(O2.a) * c.v * 0.25 + rand(-3, 3), vy: rand(1, 6), vz: -Math.sin(O2.a) * c.v * 0.25 + rand(-3, 3), color: chance(0.5) ? '#ffd27a' : '#fff3c8', life: rand(0.2, 0.45), size: 0.14, g: -16, add: true });
          if (c.me && chance(0.3)) { rumble(0.35, 0.5, 90); sfx.skid(); }
        }
        if (c.out && chance(dt * 14)) parts.add({ x: c.x + rand(-0.8, 0.8), y: c.py + 0.4, z: c.z + rand(-0.8, 0.8), vy: rand(1.5, 3), color: '#2c2c32', life: 1.4, size: 0.7, grow: 1.8, alpha: 0.5, drag: 0.4 });
        if (c.chargeT > 0 && chance(dt * 26)) parts.add({ x: c.x + rand(-1.4, 1.4), y: c.py - 0.6, z: c.z + rand(-1.4, 1.4), vy: rand(2, 5), color: '#6fe0b0', life: 0.5, size: 0.13, add: true, drag: 0.5 });
        if (c.sh < c.K.shield * 0.25 && !c.out && chance(dt * 9)) parts.add({ x: c.x, y: c.py + 0.5, z: c.z, vx: rand(-1, 1), vy: rand(1, 2.5), vz: rand(-1, 1), color: '#3a3a40', life: 0.9, size: 0.45, grow: 1.5, alpha: 0.4, drag: 0.5 });
      }
      // drifting motes ahead of the camera: embers, snow, salt spray, ice dust
      if (!AG.demo || chance(0.6)) {
        const venue = TRACKS[g.ti].venue, rate = venue === 1 ? 26 : venue === 2 ? 34 : 9;
        if (chance(dt * rate) && !T.cover[idx(me.s + 40)]) {
          spot(T, me.s + rand(30, 130), rand(-T.hw - 14, T.hw + 14), rand(0, 12), O2);
          if (venue === 1) parts.add({ x: O2.x, y: O2.y - 3, z: O2.z, vx: rand(-2, 2), vy: rand(3, 8), vz: rand(-2, 2), color: chance(0.5) ? '#ff8a3c' : '#ffc46a', life: rand(1.2, 2.4), size: 0.1, add: true, drag: 0.2, g: 1 });
          else if (venue === 2) parts.add({ x: O2.x, y: O2.y + 6, z: O2.z, vx: rand(-4, -1), vy: rand(-5, -2), vz: rand(-2, 2), color: '#dfeeff', life: rand(1.2, 2.2), size: 0.09, drag: 0, alpha: 0.8 });
          else parts.add({ x: O2.x, y: O2.y + 2, z: O2.z, vx: rand(-3, 3), vy: rand(0, 1), vz: rand(-3, 3), color: V.amb2D, life: rand(1, 2), size: 0.06, add: true, drag: 0.1 });
        }
      }
    }

    /* the chase camera rides the track itself: behind the craft along the circuit, looking down the road ahead */
    function camera(dt) {
      const T = g.T, me = g.me, cam = g.cam, vf = clamp(me.v / g.tierD.vmax, 0, 1.4);
      cam.dir = damp(cam.dir, Math.cos(me.va) < -0.25 ? -1 : 1, 3.5, dt);
      cam.lat = damp(cam.lat, me.lat * 0.9, 7, dt);
      cam.lift = damp(cam.lift, me.y - me.gy, 7, dt);
      cam.shake = Math.max(0, cam.shake - dt * 1.4);
      const back = (12.6 - vf * 1.0 + me.hot * 2.0) * cam.dir, lim = T.hw - 1.2;
      spot(T, me.s - back, clamp(cam.lat, -lim, lim), 4.1 + cam.lift * 0.85, O2);
      let ex = O2.x, ey = O2.y, ez = O2.z;
      spot(T, me.s + 20 * cam.dir, clamp(me.lat * 0.8, -lim, lim), 1.2 + cam.lift * 0.9, O2);
      let tx = O2.x, ty = O2.y, tz = O2.z;
      trk(T, me.s, O2);
      const rollT = -(O2.bank * 0.085 + me.steer * 0.012 * vf) * cam.dir;
      cam.roll = damp(cam.roll, clamp(rollT, -0.04, 0.04), 5, dt);
      cam.fov = damp(cam.fov, 60 + Math.min(1.1, vf) * 13 + me.hot * 9, 5, dt);
      if (g.phase === 'intro') {
        // a sweep round the grid before the lights
        const k = clamp(g.phaseT / 2.7, 0, 1), e = k * k * (3 - 2 * k), ang = me.sa + Math.PI + (1 - e) * 2.5, rad = 9.2 + (1 - e) * 20;
        ex = lerp(me.x + Math.cos(ang) * rad, ex, e * e); ez = lerp(me.z + Math.sin(ang) * rad, ez, e * e); ey = lerp(me.py + 2.2 + (1 - e) * 9, ey, e * e);
        tx = lerp(me.x, tx, e); ty = lerp(me.py + 0.6, ty, e); tz = lerp(me.z, tz, e);
      } else if (g.phase === 'done') {
        const k = clamp(g.phaseT / 3, 0, 1), e = k * k * (3 - 2 * k), ang = me.sa + Math.PI - e * 2.2 - Math.max(0, g.phaseT - 3) * 0.12, rad = 9.2 + e * 4;
        ex = lerp(ex, me.x + Math.cos(ang) * rad, e); ez = lerp(ez, me.z + Math.sin(ang) * rad, e); ey = lerp(ey, me.py + 2.6, e);
        tx = lerp(tx, me.x, e); ty = lerp(ty, me.py + 0.5, e); tz = lerp(tz, me.z, e);
      }
      const sh = cam.shake * cam.shake * 0.22;
      cam.ex = ex + Math.sin(g.t * 61) * sh; cam.ey = ey + Math.sin(g.t * 73 + 1) * sh; cam.ez = ez; cam.tx = tx; cam.ty = ty; cam.tz = tz;
    }

    /* ---------- drawing: the world ---------- */
    const eye = [0, 0, 0], tgt = [0, 0, 0], PT = { x: 0, y: 0, s: 0, vis: false }, PT2 = { x: 0, y: 0, s: 0, vis: false };
    const SU = { uZen: '#000000', uHor: '#000000', uSunD: [0, 1, 0], uSunC: '#000000', uAur: '#000000', uSkyP: [0, 0, 0, 0], uG1: '#000000', uG2: '#000000', uEdge: '#000000', uPadC: '#000000', uAcc: '#000000', uRoadA: '#000000', uRoadB: '#000000', uHW: 13 };
    const SKY_O = { u: SU, soft: true }, GR_O = { u: SU }, RD_O = { u: SU };
    const GLOW = { emis: 1 }, SHADE = { alpha: 0.4, emis: 1 }, BODY = { emis: 0, spec: 0.55, alpha: 1 }, FLAME = { tint: '#ffa24a', emis: 1, add: true, alpha: 0.9 }, HALO = { tint: '#ffffff', emis: 1, add: true, alpha: 0.5 },
      GEM = { tint: '#ffffff', emis: 0.85 }, SHOT = { tint: '#ffffff', emis: 1, add: true, alpha: 1 }, MINE = { tint: '#ffffff', emis: 0.25 }, BUB = { tint: '#8fe8d8', emis: 1, add: true, alpha: 0.2 }, LAMP = { tint: '#ffffff', emis: 1 }, TRAIL = { emis: 1, add: true, alpha: 1 }, GHOST = { emis: 0.4, alpha: 0.32 };
    const TA = new Float32Array(NCARS * 2 * 11 * 6 * 7), TB = new Float32Array(TA.length);
    let trailFlip = false, soft = null;
    function begin3D(V, fov) {
      const s = V.sun, l = Math.hypot(s[0], s[1], s[2]) || 1;
      SU.uZen = V.zen; SU.uHor = V.hor; SU.uSunD[0] = s[0] / l; SU.uSunD[1] = s[1] / l; SU.uSunD[2] = s[2] / l; SU.uSunC = V.sunC; SU.uAur = V.aur; SU.uSkyP = V.skyP;
      SU.uG1 = V.g1; SU.uG2 = V.g2; SU.uEdge = V.edge; SU.uPadC = V.pad; SU.uAcc = V.accent; SU.uRoadA = V.roadA; SU.uRoadB = V.roadB;
      if (!G3.begin({ eye, target: tgt, fov, near: 0.7, far: 5200, sun: V.sun, sunCol: V.sunCol, amb: V.amb, sky: V.sky, fog: V.fog, fogNear: V.fogNear, fogFar: V.fogFar, time: g.t })) return false;
      G3.drawWith(SKY, M.dome, G3.at(eye[0], eye[1], eye[2], 0, 0, 0, 700), SKY_O);
      if (!G3.drawWith(GROUNDS[V.ground], M.ground, null, GR_O)) G3.draw(M.ground, null);
      return true;
    }
    /* a soft additive disc: bright in the middle, nothing at the rim (hover glow, engine halos) */
    function softDisc() {
      if (soft) return soft;
      const v = [], n = 16;
      for (let i = 0; i < n; i++) { const a0 = i / n * TAU, a1 = (i + 1) / n * TAU; v.push(0, 0, 0, 1, 1, 1, 1, Math.cos(a0), 0, Math.sin(a0), 0, 0, 0, 1, Math.cos(a1), 0, Math.sin(a1), 0, 0, 0, 1); }
      soft = { buf: null, vao: null, n: v.length / 7, gen: -1, data: new Float32Array(v), sent: null };
      return soft;
    }
    function drawCraft(c, ghost) {
      const vf = clamp(c.v / g.tierD.vmax, 0, 1.3);
      if (!ghost) {
        const lift = clamp(c.y - c.gy, 0, 12);
        SHADE.alpha = 0.42 / (1 + lift * 0.3);
        G3.draw(M.shadow, G3.at(c.sx, c.sy, c.sz, c.sa, c.sp, c.sb, 2.9 + lift * 0.1, 1, 1.9 + lift * 0.1), SHADE);
        if (!c.out) { HALO.tint = c.hot > 0.3 ? '#9fd8ff' : g.V.edge; HALO.alpha = 0.16 + 0.1 * c.thrV; G3.draw(softDisc(), G3.at(c.sx, c.sy + 0.02, c.sz, c.sa, c.sp, c.sb, 3.4, 1, 2.3), HALO); }
      }
      const o = ghost ? GHOST : BODY;
      BODY.emis = c.hitT > 0.18 ? 0.55 : c.out ? 0 : 0.04;
      G3.draw(c.mesh, G3.at(c.x, c.py, c.z, c.yaw, c.pitchV, c.rollV, 1), o);
      if (ghost || c.out) return;
      // engines: a flame per nozzle, longer and bluer under boost
      const e = ENGINES[c.model], fl = 0.35 + c.thrV * 0.75 + c.hot * 1.5 + Math.sin(g.t * 47 + c.ph) * 0.1;
      FLAME.tint = c.hot > 0.3 ? '#9fd8ff' : '#ffa24a';
      for (let k = 0; k < e.length; k++) {
        const q = e[k], wx = c.x + c.ax[0] * q[0] + c.ay[0] * q[1] + c.az[0] * q[2], wy = c.py + c.ax[1] * q[0] + c.ay[1] * q[1] + c.az[1] * q[2], wz = c.z + c.ax[2] * q[0] + c.ay[2] * q[1] + c.az[2] * q[2];
        FLAME.alpha = 0.6; G3.draw(M.flame, G3.at(wx, wy, wz, c.yaw, c.pitchV, 0, fl * (0.7 + q[3]), q[3] * 0.9, q[3] * 0.9), FLAME);
        FLAME.alpha = 0.55; G3.draw(M.flame, G3.at(wx, wy, wz, c.yaw, c.pitchV, 0, fl * 0.4, q[3] * 0.5, q[3] * 0.5), FLAME);
      }
      if (c.aegisT > 0) { BUB.alpha = (c.me ? 0.07 : 0.11) * (1 + 0.4 * Math.sin(g.t * 9)) * Math.min(1, c.aegisT * 2); G3.draw(M.ball, G3.at(c.x, c.py + 0.5, c.z, g.t * 0.7, 0, 0, 3.7, 2.1, 3.0), BUB); }
    }
    let tD = TA, tN = 0, tC = null;
    function tput(x, y, z, i) { const d = tD; d[tN++] = x; d[tN++] = y; d[tN++] = z; d[tN++] = tC[0] * i; d[tN++] = tC[1] * i; d[tN++] = tC[2] * i; d[tN++] = 0; }
    function drawTrails() {
      tD = trailFlip ? TA : TB; trailFlip = !trailFlip; tN = 0;
      for (const c of g.cars) {
        if (c.out || c.trN < 3 || !near(c) || c.v < 12) continue;
        tC = G3.rgb(c.me ? (c.hot > 0.3 ? '#8fcaff' : '#ffc890') : c.liv[0]);
        const k0 = clamp(c.v / g.tierD.vmax, 0, 1) * (0.34 + c.hot * 0.5), w = 0.1;
        const rx = c.az[0] * w, ry = c.az[1] * w, rz = c.az[2] * w, tr = c.tr, LEN = 6.5 + c.hot * 5;
        for (let s = 0; s < 2; s++) for (let k = 0, run = 0; k < c.trN - 1; k++) {
          const a = k * 6 + s * 3, b = a + 6, f0 = 1 - run / LEN;
          if (f0 <= 0) break;
          const dx = tr[b] - tr[a], dy = tr[b + 1] - tr[a + 1], dz = tr[b + 2] - tr[a + 2];
          run += Math.sqrt(dx * dx + dy * dy + dz * dz);
          const f1 = Math.max(0, 1 - run / LEN), i0 = f0 * f0 * k0, i1 = f1 * f1 * k0, w0 = 0.2 + 0.8 * f0, w1 = 0.2 + 0.8 * f1;
          tput(tr[a] - rx * w0, tr[a + 1] - ry * w0, tr[a + 2] - rz * w0, i0); tput(tr[a] + rx * w0, tr[a + 1] + ry * w0, tr[a + 2] + rz * w0, i0); tput(tr[b] + rx * w1, tr[b + 1] + ry * w1, tr[b + 2] + rz * w1, i1);
          tput(tr[a] - rx * w0, tr[a + 1] - ry * w0, tr[a + 2] - rz * w0, i0); tput(tr[b] + rx * w1, tr[b + 1] + ry * w1, tr[b + 2] + rz * w1, i1); tput(tr[b] - rx * w1, tr[b + 1] - ry * w1, tr[b + 2] - rz * w1, i1);
        }
      }
      if (!tN) return;
      if (!M.trail) M.trail = { buf: null, vao: null, n: 0, gen: -1, data: null, sent: null };
      M.trail.data = tD; M.trail.sent = null; M.trail.n = tN / 7;
      G3.draw(M.trail, null, TRAIL);
    }
    function blit3D(c, roll) {
      c.save();
      c.translate(W / 2, H / 2); c.rotate(roll); c.scale(1.075, 1.075); c.translate(-W / 2, -H / 2);
      G3.blit(c); parts.draw(c);
    }
    function drawRace(c) {
      const T = g.T, V = g.V, me = g.me, cam = g.cam;
      c.fillStyle = V.fog; c.fillRect(0, 0, W, H);
      if (!G3.ok) { G3.unavailable(c); return; }
      eye[0] = cam.ex; eye[1] = cam.ey; eye[2] = cam.ez; tgt[0] = cam.tx; tgt[1] = cam.ty; tgt[2] = cam.tz;
      if (!begin3D(V, cam.fov)) return;
      G3.draw(M.solid, null); G3.draw(M.glow, null, GLOW);
      SU.uHW = T.hw;
      if (!G3.drawWith(ROAD, M.road, null, RD_O)) G3.draw(M.flat, null);
      // start lights
      if (Math.abs(gapS(me.s, 15)) < 260) {
        const lit = g.phase === 'count' ? (g.count === 3 ? 1 : g.count === 2 ? 3 : g.count === 1 ? 5 : 0) : 0, green = g.phase === 'go' && g.phaseT < 2.5;
        for (let k = 0; k < T.lights.length; k++) { const p = T.lights[k]; LAMP.tint = green ? '#5dffa0' : k < lit ? '#ffb040' : '#2a1614'; G3.draw(M.ball, G3.at(p[0], p[1], p[2], 0, 0, 0, 0.62), LAMP); }
      }
      // pick-up markers over live weapon pads
      for (const p of T.pads) {
        if (p.kind !== 2 || p.cool > 0) continue;
        const gp = gapS(p.s, me.s); if (gp < -30 || gp > 420) continue;
        spot(T, p.s, p.lat, 1.7 + Math.sin(g.t * 2.6 + p.id) * 0.22, O);
        GEM.tint = V.accent; G3.draw(M.gem, G3.at(O.x, O.y, O.z, g.t * 1.8 + p.id, 0, 0, 0.95), GEM);
      }
      for (const s of g.shots) {
        spot(T, s.s, s.lat, s.k === 3 ? 0.15 : 1.15, O);
        if (s.k === 1) { SHOT.tint = ITEMS[1].col; G3.draw(M.bolt, G3.at(O.x, O.y, O.z, O.a, O.pitch, 0, 1.3), SHOT); }
        else if (s.k === 2) { SHOT.tint = ITEMS[2].col; G3.draw(M.seeker, G3.at(O.x, O.y, O.z, O.a, O.pitch, g.t * 9, 1.25), SHOT); HALO.tint = ITEMS[2].col; HALO.alpha = 0.5; G3.draw(softDisc(), G3.at(O.x, O.y - 1.0, O.z, 0, 0, 0, 2.4), HALO); }
        else { MINE.tint = s.t > 0.6 && Math.sin(g.t * 9) > 0 ? '#e8ff5a' : '#6f7a2a'; MINE.emis = s.t > 0.6 ? 0.5 : 0.1; G3.draw(M.snare, G3.at(O.x, O.y, O.z, g.t * 1.4 + s.s, 0, 0, 1.25), MINE); }
      }
      if (g.ghost && g.kind === 'trial' && me.lapN >= 0 && g.phase === 'go') {
        const d = g.ghost.d, f = (g.raceT - me.lapStart) / 0.15, i = Math.floor(f) * 2;
        if (i + 3 < d.length) {
          const u = f - Math.floor(f); let s0 = d[i] / 4, s1 = d[i + 2] / 4; if (s1 < s0 - T.L / 2) s1 += T.L;
          spot(T, lerp(s0, s1, u), lerp(d[i + 1], d[i + 3], u) / 8, HOVER, O);
          G3.draw(me.mesh, G3.at(O.x, O.y - 0.5, O.z, O.a, O.pitch, O.bank, 1), GHOST);
        }
      }
      for (const k of g.cars) if (k !== me) drawCraft(k);
      drawCraft(me);
      for (const r of g.rings) {
        spot(T, r.s, r.lat, 0.7, O);
        const k = r.t / 0.6; SHOT.tint = ITEMS[4].col; SHOT.alpha = (1 - k) * 0.9;
        G3.draw(M.ring, G3.at(O.x, O.y, O.z, O.a, O.pitch, O.bank, 4 + k * 32), SHOT); SHOT.alpha = 1;
      }
      drawTrails();
      blit3D(c, cam.roll);
      // the leech tether
      for (const k of g.cars) if (k.leechT > 0 && k.leechTgt && near(k)) {
        const t = k.leechTgt;
        G3.project(k.x, k.py + 0.5, k.z, PT); G3.project(t.x, t.py + 0.5, t.z, PT2);
        if (PT.vis && PT2.vis) {
          c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
          const mx = (PT.x + PT2.x) / 2 + Math.sin(g.t * 20) * 8, my = (PT.y + PT2.y) / 2 + Math.cos(g.t * 17) * 8 - 14;
          for (const [lw, a] of [[9, 0.22], [3.5, 0.8]]) { c.globalAlpha = a; c.strokeStyle = lw > 5 ? ITEMS[7].col : '#f1e6ff'; c.lineWidth = lw; c.beginPath(); c.moveTo(PT.x, PT.y); c.quadraticCurveTo(mx, my, PT2.x, PT2.y); c.stroke(); }
          c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
        }
      }
      c.restore();
      // speed: streaks rushing past the edges of the frame
      const hot = Math.max(me.hot, clamp((me.v / g.tierD.vmax - 0.92) * 3, 0, 0.5));
      if (hot > 0.05 && g.phase !== 'intro') {
        c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = me.hot > 0.3 ? '#cfe8ff' : '#fff1dc'; c.lineCap = 'round';
        for (let k = 0; k < 22; k++) {
          const a = k * 2.399 + Math.floor(g.t * 7 + k * 0.37) * 1.7, f = (g.t * (2.2 + (k % 5) * 0.4) + k * 0.31) % 1, r0 = 330 + f * 700, len = 60 + f * 190;
          c.globalAlpha = hot * 0.34 * (1 - f) * (0.4 + f); c.lineWidth = 1.5 + f * 2.5;
          c.beginPath(); c.moveTo(W / 2 + Math.cos(a) * r0 * 1.45, H * 0.52 + Math.sin(a) * r0 * 0.82); c.lineTo(W / 2 + Math.cos(a) * (r0 + len) * 1.45, H * 0.52 + Math.sin(a) * (r0 + len) * 0.82); c.stroke();
        }
        c.restore();
      }
      vignette(c, me.out ? 0.5 : me.hitT > 0 ? me.hitT * 1.6 : me.sh < me.K.shield * 0.25 && g.phase === 'go' ? 0.25 + 0.15 * Math.sin(g.t * 6) : 0, T.cover[idx(me.s)] === 1 ? 0.5 : 0);
    }
    let vig = null, vigRed = null;
    function vignette(c, red, dark) {
      if (!vig && gfx.layer) {
        vig = gfx.layer(480, 270, v => { const gr = v.createRadialGradient(240, 135, 110, 240, 135, 300); gr.addColorStop(0, 'rgba(3,5,10,0)'); gr.addColorStop(1, 'rgba(3,5,10,0.62)'); v.fillStyle = gr; v.fillRect(0, 0, 480, 270); });
        vigRed = gfx.layer(480, 270, v => { const gr = v.createRadialGradient(240, 135, 90, 240, 135, 290); gr.addColorStop(0, 'rgba(255,60,40,0)'); gr.addColorStop(1, 'rgba(255,60,40,0.8)'); v.fillStyle = gr; v.fillRect(0, 0, 480, 270); });
      }
      if (!vig) return;
      c.globalAlpha = 0.75 + dark * 0.25; c.drawImage(vig, 0, 0, W, H);
      if (red > 0.01 && !AG.demo) { c.globalAlpha = clamp(red, 0, 0.7); c.drawImage(vigRed, 0, 0, W, H); }
      c.globalAlpha = 1;
    }

    /* ---------- drawing: panels, type and icons shared by the HUD and the front end ---------- */
    const txt = gfx.text;
    function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath(); }
    function panel(c, x, y, w, h, accent, a) {
      rr(c, x, y, w, h, 10); c.fillStyle = a ? 'rgba(8,11,20,' + a + ')' : C.panel; c.fill();
      c.strokeStyle = C.line; c.lineWidth = 1.5; c.stroke();
      if (accent) { c.fillStyle = accent; c.fillRect(x + 14, y, 46, 3); }
    }
    function icon(c, k, x, y, r, col) {
      c.save(); c.translate(x, y); c.strokeStyle = col; c.fillStyle = col; c.lineWidth = Math.max(2, r * 0.13); c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath();
      if (k === 1) { c.moveTo(0, -r); c.lineTo(r * 0.28, r * 0.2); c.lineTo(0, r * 0.75); c.lineTo(-r * 0.28, r * 0.2); c.closePath(); c.fill(); }
      else if (k === 2) { c.arc(0, 0, r * 0.62, 0, TAU); c.moveTo(0, -r); c.lineTo(0, -r * 0.3); c.moveTo(0, r); c.lineTo(0, r * 0.3); c.moveTo(-r, 0); c.lineTo(-r * 0.3, 0); c.moveTo(r, 0); c.lineTo(r * 0.3, 0); c.stroke(); c.beginPath(); c.arc(0, 0, r * 0.14, 0, TAU); c.fill(); }
      else if (k === 3) { for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, q = i & 1 ? r * 0.42 : r; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); c.fill(); }
      else if (k === 4) { c.arc(0, 0, r * 0.9, 0, TAU); c.moveTo(r * 0.55, 0); c.arc(0, 0, r * 0.55, 0, TAU); c.stroke(); c.beginPath(); c.arc(0, 0, r * 0.18, 0, TAU); c.fill(); }
      else if (k === 5) { c.moveTo(0, -r); c.lineTo(r * 0.8, -r * 0.6); c.lineTo(r * 0.7, r * 0.3); c.lineTo(0, r); c.lineTo(-r * 0.7, r * 0.3); c.lineTo(-r * 0.8, -r * 0.6); c.closePath(); c.stroke(); }
      else if (k === 6) { for (const o of [-0.45, 0.25]) { c.moveTo(-r * 0.7, r * (o + 0.55)); c.lineTo(0, r * (o - 0.15)); c.lineTo(r * 0.7, r * (o + 0.55)); } c.stroke(); }
      else { c.arc(-r * 0.5, r * 0.4, r * 0.28, 0, TAU); c.fill(); c.beginPath(); c.arc(r * 0.5, -r * 0.4, r * 0.28, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(-r * 0.3, r * 0.22); c.quadraticCurveTo(r * 0.1, r * 0.3, r * 0.3, -r * 0.2); c.stroke(); }
      c.restore();
    }
    function medal(c, x, y, r, m) {
      c.beginPath(); c.arc(x, y, r, 0, TAU);
      if (!m) { c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 2; c.stroke(); return; }
      c.fillStyle = m === 1 ? C.gold : m === 2 ? C.silver : C.bronze; c.fill();
      c.beginPath(); c.arc(x, y, r * 0.62, 0, TAU); c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 2; c.stroke();
    }
    function chart(c, T, x, y, w, h, lw, col) {
      const b = T.box, k = Math.min(w / (b.x1 - b.x0), h / (b.z1 - b.z0)), ox = x + (w - (b.x1 - b.x0) * k) / 2 - b.x0 * k, oy = y + (h - (b.z1 - b.z0) * k) / 2 - b.z0 * k;
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath(); for (let i = 0; i < T.n; i += 2) { if (i) c.lineTo(ox + T.x[i] * k, oy + T.z[i] * k); else c.moveTo(ox + T.x[i] * k, oy + T.z[i] * k); } c.closePath();
      c.strokeStyle = 'rgba(4,6,12,0.85)'; c.lineWidth = lw + 5; c.stroke(); c.strokeStyle = col; c.lineWidth = lw; c.stroke();
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(ox + T.x[0] * k, oy + T.z[0] * k, lw * 0.9, 0, TAU); c.fill();
      return { k, ox, oy };
    }
    function caption(c) {
      if (g.cap.t <= 0 || AG.demo) return;
      const a = clamp(Math.min(g.cap.t * 4, (2.6 - g.cap.t) * 8), 0, 1);
      c.globalAlpha = a; c.font = '600 30px ' + gfx.FONT_UI;
      const tw = c.measureText(g.cap.text).width; c.font = '700 17px ' + gfx.FONT_UI;
      const lw = c.measureText('RACE CONTROL').width, w = tw + lw + 72, x0 = W / 2 - w / 2;
      rr(c, x0, H - 262, w, 50, 25); c.fillStyle = 'rgba(6,8,16,0.8)'; c.fill();
      txt(c, 'RACE CONTROL', x0 + 26, H - 236, 17, C.dim, 'left', 'ui', 700);
      txt(c, g.cap.text, x0 + 26 + lw + 20, H - 236, 30, C.text, 'left', 'ui', 600);
      c.globalAlpha = 1;
    }
    function drawBanner(c) {
      const b = g.ban; if (b.t >= b.dur || AG.demo) return;
      const a = clamp(Math.min(b.t * 5, (b.dur - b.t) * 3), 0, 1), slide = (1 - Math.min(1, b.t * 4)) * 50;
      c.globalAlpha = a * 0.55; c.fillStyle = 'rgba(6,8,16,0.8)'; c.fillRect(0, H * 0.3 - 62, W, b.sub ? 150 : 124);
      c.globalAlpha = a; c.fillStyle = b.col; c.fillRect(W / 2 - 300 + slide, H * 0.3 - 62, 600 - slide * 2, 3);
      txt(c, b.title, W / 2 - slide, H * 0.3, 74, '#ffffff', 'center', 'display');
      if (b.sub) txt(c, b.sub, W / 2 + slide, H * 0.3 + 58, 30, b.col, 'center', 'ui', 600);
      c.globalAlpha = 1;
    }

    /* ---------- drawing: the race HUD ---------- */
    function drawHud(c) {
      const T = g.T, me = g.me, V = g.V, K = me.K, trial = g.kind === 'trial';
      if (AG.demo) return;
      if (g.phase === 'intro') { drawBanner(c); caption(c); return; }
      // position and lap
      panel(c, 48, 40, 300, 150, V.edge);
      if (trial) { txt(c, 'TIME TRIAL', 72, 84, 24, C.dim, 'left', 'ui', 700); txt(c, g.tierD.short, 72, 134, 30, g.tierD.col, 'left', 'display'); }
      else {
        txt(c, String(me.pos), 72, 118, 104, me.pos <= 3 ? C.gold : '#ffffff', 'left', 'display');
        c.font = '800 104px ' + gfx.FONT_DISPLAY; const pw = c.measureText(String(me.pos)).width;
        txt(c, PLACE[me.pos - 1].slice(1).toUpperCase(), 80 + pw, 88, 30, me.pos <= 3 ? C.gold : '#ffffff', 'left', 'ui', 700);
        txt(c, '/ ' + g.cars.length, 80 + pw, 132, 30, C.dim, 'left', 'ui', 600);
      }
      txt(c, 'LAP', 326, 84, 22, C.dim, 'right', 'ui', 700);
      txt(c, Math.min(g.laps, Math.max(1, me.lapN + 1)) + '/' + g.laps, 326, 132, 50, '#ffffff', 'right', 'display');
      // running order
      if (!trial) {
        panel(c, 48, 206, 300, 34 * g.order.length + 20);
        for (let i = 0; i < g.order.length; i++) {
          const k = g.order[i], y = 233 + i * 34;
          if (k.me) { c.fillStyle = 'rgba(255,255,255,0.1)'; c.fillRect(54, y - 16, 288, 32); }
          txt(c, String(i + 1), 76, y + 1, 22, C.dim, 'center', 'ui', 700);
          c.fillStyle = k.me ? '#ffffff' : k.liv[0]; c.fillRect(96, y - 10, 6, 20);
          c.globalAlpha = k.out ? 0.4 : 1; txt(c, k.name, 114, y + 1, 23, k.me ? '#ffffff' : C.text, 'left', 'ui', k.me ? 700 : 600); c.globalAlpha = 1;
          const gp = k.out ? 'OUT' : k.fin ? 'FIN' : k === me ? '' : (k.dist > me.dist ? '-' : '+') + Math.min(99.9, Math.abs(k.dist - me.dist) / Math.max(20, me.v)).toFixed(1);
          txt(c, gp, 330, y + 1, 20, k.out ? C.warn : C.dim, 'right', 'ui', 600);
          if (k.item && !k.me) icon(c, k.item, 250, y, 8, ITEMS[k.item].col);
        }
      }
      // timing
      panel(c, W - 388, 40, 340, 150, V.edge);
      txt(c, 'RACE', W - 364, 76, 20, C.dim, 'left', 'ui', 700); txt(c, fmtT(g.raceT), W - 72, 76, 30, '#ffffff', 'right', 'ui', 700);
      txt(c, 'LAP', W - 364, 116, 20, C.dim, 'left', 'ui', 700); txt(c, me.lapN >= 0 ? fmtT(g.raceT - me.lapStart) : '-:--.--', W - 72, 116, 30, '#ffffff', 'right', 'ui', 700);
      const rec = save.lap[g.tier + '_' + g.ti];
      txt(c, 'RECORD', W - 364, 156, 20, C.dim, 'left', 'ui', 700); txt(c, fmtT(rec), W - 72, 156, 30, C.gold, 'right', 'ui', 700);
      if (me.laps.length) {
        panel(c, W - 388, 204, 340, 24 + Math.min(4, me.laps.length) * 30);
        const from = Math.max(0, me.laps.length - 4);
        for (let i = from; i < me.laps.length; i++) { const y = 232 + (i - from) * 30; txt(c, 'L' + (i + 1), W - 364, y, 20, C.dim, 'left', 'ui', 700); txt(c, fmtT(me.laps[i]), W - 72, y, 24, me.laps[i] === me.best ? C.good : C.text, 'right', 'ui', 600); }
      }
      if (g.lapFlash > 0 && g.lastLap) {
        const a = clamp(g.lapFlash, 0, 1);
        c.globalAlpha = a; panel(c, W / 2 - 210, 150, 420, 66, g.lapDelta <= 0 ? C.good : C.warn, 0.8);
        txt(c, fmtT(g.lastLap), g.lapDelta ? W / 2 - 60 : W / 2, 184, 38, '#ffffff', 'center', 'display');
        if (g.lapDelta) txt(c, (g.lapDelta > 0 ? '+' : '') + g.lapDelta.toFixed(2), W / 2 + 180, 185, 28, g.lapDelta <= 0 ? C.good : C.warn, 'right', 'ui', 700);
        c.globalAlpha = 1;
      }
      // chart with everyone on it
      const mw = 300, mh = 220, mx = 48, my = H - 48 - mh;
      panel(c, mx, my, mw, mh);
      const mp = chart(c, T, mx + 22, my + 22, mw - 44, mh - 44, 5, 'rgba(233,237,245,0.85)');
      for (let i = g.order.length - 1; i >= 0; i--) {
        const k = g.order[i]; if (k.out && !k.me) continue;
        const px = mp.ox + (k.x) * mp.k, pz = mp.oy + (k.z) * mp.k;
        if (k.me) { c.fillStyle = '#05070c'; c.beginPath(); c.arc(px, pz, 10, 0, TAU); c.fill(); c.fillStyle = V.edge; c.beginPath(); c.arc(px, pz, 7.5, 0, TAU); c.fill(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(px, pz, 3.5, 0, TAU); c.fill(); }
        else { c.fillStyle = '#05070c'; c.beginPath(); c.arc(px, pz, 6.5, 0, TAU); c.fill(); c.fillStyle = k.liv[0]; c.beginPath(); c.arc(px, pz, 4.8, 0, TAU); c.fill(); }
      }
      // shield and the held pick-up
      const sw = 620, sx = W / 2 - sw / 2, sy = H - 96, frac = clamp(me.sh / K.shield, 0, 1), low = frac < 0.25;
      panel(c, sx - 24, sy - 24, sw + 48, 76, low ? C.warn : me.chargeT > 0 ? C.good : null);
      txt(c, 'SHIELD', sx, sy - 3, 19, low ? C.warn : C.dim, 'left', 'ui', 700);
      txt(c, String(Math.ceil(me.sh)), sx + sw, sy - 3, 22, low ? C.warn : '#ffffff', 'right', 'ui', 700);
      const segs = 24, gap = 4, bw = (sw - gap * (segs - 1)) / segs;
      for (let i = 0; i < segs; i++) {
        const f = clamp(frac * segs - i, 0, 1);
        c.fillStyle = 'rgba(255,255,255,0.1)'; c.fillRect(sx + i * (bw + gap), sy + 14, bw, 18);
        if (f > 0) { c.fillStyle = low ? (Math.sin(g.t * 12) > 0 ? C.warn : '#ffb0a8') : me.aegisT > 0 ? ITEMS[5].col : me.chargeT > 0 ? C.good : frac < 0.5 ? '#f2c86b' : '#8fd0e8'; c.fillRect(sx + i * (bw + gap), sy + 14, bw * f, 18); }
      }
      if (!trial || me.item) {
        const ix = W / 2, iy = H - 176, it = me.item ? ITEMS[me.item] : null, pop = it ? 1 + Math.max(0, 0.25 - g.hudItemT) * 1.6 : 1;
        c.save(); c.translate(ix - 150, iy); c.scale(pop, pop);
        rr(c, -34, -34, 68, 68, 14); c.fillStyle = 'rgba(8,11,20,0.78)'; c.fill(); c.strokeStyle = it ? it.col : C.line; c.lineWidth = it ? 3 : 1.5; c.stroke();
        if (it) icon(c, me.item, 0, 0, 20, it.col);
        c.restore();
        if (it) {
          txt(c, it.name, ix - 102, iy - 10, 30, '#ffffff', 'left', 'display', 700);
          txt(c, it.tip + '  \u00b7  X use  \u00b7  Y absorb', ix - 102, iy + 20, 20, C.dim, 'left', 'ui', 600);
        }
      }
      // speed
      panel(c, W - 388, H - 208, 340, 160, me.hot > 0.3 ? '#9fd8ff' : V.edge);
      const kmh = Math.round(me.v * 4.6);
      txt(c, String(kmh), W - 150, H - 134, 86, me.hot > 0.3 ? '#cfe8ff' : '#ffffff', 'right', 'display');
      txt(c, 'KM/H', W - 72, H - 118, 24, C.dim, 'right', 'ui', 700);
      const top = g.tierD.vmax * K.speed, sf = clamp(me.v / (top * 1.3), 0, 1);
      c.fillStyle = 'rgba(255,255,255,0.1)'; c.fillRect(W - 364, H - 80, 292, 10);
      c.fillStyle = me.hot > 0.3 ? '#9fd8ff' : V.edge; c.fillRect(W - 364, H - 80, 292 * sf, 10);
      c.fillStyle = '#ffffff'; c.fillRect(W - 364 + 292 / 1.3 - 1, H - 84, 2, 18);
      const tag = me.boostT > 0 ? 'SURGE' : me.padT > 0 ? 'BOOST' : me.leechT > 0 ? 'LEECHING' : me.slipK > 0.3 ? 'SLIPSTREAM' : me.air ? 'AIRBORNE' : '';
      if (tag) txt(c, tag, W - 364, H - 180, 20, me.slipK > 0.3 && me.boostT <= 0 && me.padT <= 0 ? C.good : '#cfe8ff', 'left', 'ui', 700);
      if (me.abL > 0.3 || me.abR > 0.3) { c.fillStyle = V.edge; if (me.abL > 0.3) c.fillRect(W - 364, H - 62, 60, 5); if (me.abR > 0.3) c.fillRect(W - 132, H - 62, 60, 5); }
      // centre: countdown, wrong way, messages
      if (g.phase === 'count') {
        const n = Math.ceil(g.cd), f = g.cd - Math.floor(g.cd);
        if (n >= 1 && n <= 3) { c.globalAlpha = clamp(f * 2.2, 0, 1); txt(c, String(n), W / 2, H * 0.34, 190 + f * 60, '#ffffff', 'center', 'display'); c.globalAlpha = 1; }
        if (g.kind !== 'trial') { rr(c, W / 2 - 360, 206, 720, 46, 23); c.fillStyle = 'rgba(6,8,16,0.72)'; c.fill(); txt(c, 'Squeeze the throttle just before GO for a boost start', W / 2, 230, 24, C.text, 'center', 'ui', 600); }
      } else if (g.phase === 'go' && g.phaseT < 1) { c.globalAlpha = clamp((1 - g.phaseT) * 2, 0, 1); txt(c, 'GO', W / 2, H * 0.34, 210 + g.phaseT * 60, C.good, 'center', 'display'); c.globalAlpha = 1; }
      if (g.wrongT > 0.8 && Math.sin(g.t * 9) > -0.3) { panel(c, W / 2 - 230, H * 0.42, 460, 84, C.warn, 0.85); txt(c, 'WRONG WAY', W / 2, H * 0.42 + 44, 50, C.warn, 'center', 'display'); }
      for (let i = 0; i < g.pop.length; i++) {
        const p = g.pop[i], a = clamp(Math.min(p.t * 6, (2.2 - p.t) * 3), 0, 1);
        c.globalAlpha = a; txt(c, p.str, W / 2, 486 - (g.pop.length - 1 - i) * 38 - Math.min(1, p.t * 5) * 8, 28, p.col, 'center', 'ui', 700);
      }
      c.globalAlpha = 1;
      drawBanner(c); caption(c);
    }

    /* ---------- front end: a showroom behind the menus ---------- */
    const NOCTL = { mx: 0, my: 0, rx: 0, ry: 0, lt: 0, rt: 0, pad: {}, hit: {} };
    const ZERO = () => [0, 0, 0, 0, 0, 0, 0, 0];
    let navY = 0, navX = 0, repY = 0, repX = 0;
    function readNav(dt, ctl) {
      const y = ctl.my > 0.55 || ctl.hit.dd ? 1 : ctl.my < -0.55 || ctl.hit.du ? -1 : 0, x = ctl.mx > 0.55 || ctl.hit.dr ? 1 : ctl.mx < -0.55 || ctl.hit.dl ? -1 : 0;
      g.ny = g.nx = 0;
      if (y !== navY) { navY = y; repY = 0.36; g.ny = y; } else if (y) { repY -= dt; if (repY <= 0) { repY = 0.13; g.ny = y; } }
      if (x !== navX) { navX = x; repX = 0.36; g.nx = x; } else if (x) { repX -= dt; if (repX <= 0) { repX = 0.16; g.nx = x; } }
    }
    const medalCount = () => { let n = 0, gold = 0; for (const k in save.medals) if (save.medals[k]) { n++; if (save.medals[k] === 1) gold++; } return [n, gold]; };
    const standing = pts => { const o = pts.map((p, i) => ({ p, i })).sort((a, b) => b.p - a.p || a.i - b.i); return o; };
    function openMenu(idx) {
      g.mode = 'menu';
      g.menu = { screen: 'main', idx: idx || 0, main: idx || 0, lock: 0.35, t: 0, selT: 0, tier: save.champ ? save.champ.tier : save.tier, track: 0, craft: save.craft, then: null };
    }
    function contChamp() {
      if (!save.champ) { save.champ = { tier: save.tier, race: 0, pts: ZERO(), craft: save.craft }; persist(); }
      const ch = save.champ;
      startRace({ kind: 'champ', tier: ch.tier, track: TIERS[ch.tier].races[ch.race], craft: save.craft, auto: g.auto });
    }
    function launch(kind) {
      const m = g.menu;
      if (kind === 'champ') { save.champ = { tier: m.tier, race: 0, pts: ZERO(), craft: save.craft }; persist(); contChamp(); }
      else startRace({ kind, tier: m.tier, track: m.track, craft: save.craft, auto: g.auto });
    }
    function updateMenu(dt, ctl) {
      const m = g.menu; m.t += dt; m.selT += dt; m.lock = Math.max(0, m.lock - dt);
      const ok = m.lock <= 0 && !!ctl.hit.a, back = m.lock <= 0 && !!ctl.hit.b, dy = g.ny, dx = g.nx;
      const move = n => { if (dy) { m.idx = (m.idx + dy + n) % n; m.selT = 0; sfx.move(); } };
      const go = (screen, idx) => { m.screen = screen; m.idx = idx || 0; m.selT = 0; m.lock = 0.12; };
      if (m.screen === 'main') {
        move(7); m.main = m.idx;
        if (ok) {
          sfx.select();
          if (m.idx === 0) contChamp();
          else if (m.idx === 1) go('tier', Math.min(save.tier, m.tier));
          else if (m.idx === 2 || m.idx === 3) { m.then = m.idx === 2 ? 'single' : 'trial'; m.tier = Math.min(m.tier, save.tier); go('track', m.track); }
          else if (m.idx === 4) { m.then = null; m.craft = save.craft; go('craft'); }
          else if (m.idx === 5) go('records');
          else g.over = true;
        }
      } else if (m.screen === 'tier') {
        move(3);
        if (back) { sfx.back(); go('main', m.main); }
        else if (ok) { if (m.idx <= save.tier) { sfx.select(); m.tier = m.idx; m.then = 'champ'; m.craft = save.craft; go('craft'); } else sfx.back(); }
      } else if (m.screen === 'track') {
        move(8); m.track = m.idx;
        if (dx) { const t = clamp(m.tier + dx, 0, save.tier); if (t !== m.tier) { m.tier = t; sfx.move(); } }
        if (back) { sfx.back(); go('main', m.main); }
        else if (ok) { if (TRACK_TIER[m.idx] <= save.tier) { sfx.select(); m.craft = save.craft; go('craft'); } else sfx.back(); }
      } else if (m.screen === 'craft') {
        if (dx) { m.craft = (m.craft + dx + CRAFT.length) % CRAFT.length; m.selT = 0; sfx.move(); }
        if (back) { sfx.back(); if (m.then === 'champ') go('tier', m.tier); else if (m.then) go('track', m.track); else go('main', m.main); }
        else if (ok) {
          if (CRAFT[m.craft].lock <= save.tier) { sfx.select(); save.craft = m.craft; persist(); if (m.then) launch(m.then); else go('main', m.main); }
          else sfx.back();
        }
      } else if (back || ok) { sfx.back(); go('main', m.main); }
    }
    const SHOW = [];
    function drawShow(c, V, list, orbit, dist, height, lookY, shift, fov) {
      c.fillStyle = V.fog; c.fillRect(0, 0, W, H);
      if (!G3.ok) { G3.unavailable(c); return false; }
      const cx = Math.cos(orbit), sz = Math.sin(orbit);
      eye[0] = cx * dist + sz * shift; eye[1] = height; eye[2] = sz * dist - cx * shift; tgt[0] = sz * shift; tgt[1] = lookY; tgt[2] = -cx * shift;
      if (!begin3D(V, fov || 40)) return false;
      for (const it of list) {
        const s = it.s || 1, ps = s * 0.6;
        G3.draw(M.plinth, G3.at(it.x, it.y, it.z, 0, 0, 0, ps));
        LAMP.tint = it.glow || V.edge; G3.draw(M.plinthGlow, G3.at(it.x, it.y, it.z, 0, 0, 0, ps), LAMP);
        const bob = Math.sin(g.t * 1.7 + it.x) * 0.09, e = ENGINES[it.model], ca = Math.cos(it.yaw), sa = Math.sin(it.yaw);
        SHADE.alpha = 0.4; G3.draw(M.shadow, G3.at(it.x, it.y + 0.03, it.z, it.yaw, 0, 0, 2.9 * s, 1, 1.9 * s), SHADE);
        HALO.tint = V.edge; HALO.alpha = 0.2; G3.draw(softDisc(), G3.at(it.x, it.y + 0.04, it.z, it.yaw, 0, 0, 3.6 * s, 1, 2.5 * s), HALO);
        BODY.emis = it.dark ? 0 : 0.14; BODY.alpha = 1;
        G3.draw(it.mesh, G3.at(it.x, it.y + 0.75 + bob, it.z, it.yaw, 0.02, Math.sin(g.t * 1.1 + it.x) * 0.03, s), it.dark ? DARK : BODY);
        if (!it.dark) for (let k = 0; k < e.length; k++) {
          const q = e[k]; FLAME.tint = '#ffa24a'; FLAME.alpha = 0.8;
          G3.draw(M.flame, G3.at(it.x + (ca * q[0] - sa * q[2]) * s, it.y + 0.75 + bob + q[1] * s, it.z + (sa * q[0] + ca * q[2]) * s, it.yaw, 0, 0, (0.55 + Math.sin(g.t * 40 + k) * 0.08) * s, q[3] * s, q[3] * s), FLAME);
        }
      }
      blit3D(c, 0); c.restore();
      return true;
    }
    const DARK = { tint: '#000000', emis: 0, alpha: 1, spec: 0 };
    function scrim(c, w, a) { const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(5,7,14,' + a + ')'); gr.addColorStop(0.6, 'rgba(5,7,14,' + a * 0.6 + ')'); gr.addColorStop(1, 'rgba(5,7,14,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, H); }
    function hints(c, list) {
      let x = 96;
      for (const [key, label] of list) {
        c.font = '700 22px ' + gfx.FONT_UI; const kw = Math.max(38, c.measureText(key).width + 22);
        rr(c, x, H - 84, kw, 38, 8); c.fillStyle = 'rgba(255,255,255,0.1)'; c.fill(); c.strokeStyle = 'rgba(255,255,255,0.3)'; c.lineWidth = 1.5; c.stroke();
        txt(c, key, x + kw / 2, H - 64, 22, '#ffffff', 'center', 'ui', 700);
        txt(c, label, x + kw + 12, H - 64, 22, C.dim, 'left', 'ui', 600);
        c.font = '600 22px ' + gfx.FONT_UI; x += kw + 12 + c.measureText(label).width + 34;
      }
    }
    function heading(c, small, big, col) {
      c.fillStyle = col; c.fillRect(96, 96, 54, 4);
      txt(c, small, 96, 132, 24, col, 'left', 'ui', 700);
      txt(c, big, 94, 196, 66, '#ffffff', 'left', 'display');
    }
    function statBars(c, x, y, K, col) {
      for (let i = 0; i < 4; i++) {
        txt(c, STAT[i], x, y + i * 40, 20, C.dim, 'left', 'ui', 700);
        for (let k = 0; k < 5; k++) { c.fillStyle = k < K.bars[i] ? col : 'rgba(255,255,255,0.12)'; c.fillRect(x + 150 + k * 46, y + i * 40 - 7, 40, 14); }
      }
    }
    function drawMenu(c) {
      const m = g.menu, ch = save.champ, nt = ch ? TIERS[ch.tier].races[ch.race] : TIERS[save.tier].races[0];
      const V = VENUES[TRACKS[m.screen === 'track' ? m.idx : nt].venue];
      const ci = m.screen === 'craft' ? m.craft : save.craft, locked = CRAFT[ci].lock > save.tier;
      SHOW.length = 0; SHOW.push({ mesh: craftMesh(ci, MY_LIV), model: ci, x: 0, y: 6, z: 0, yaw: g.t * 0.3 + 0.6, dark: locked });
      if (!drawShow(c, V, SHOW, 0.5 + Math.sin(g.t * 0.11) * 0.25, 11.2, 8.7, 6.7, -3.5, 40)) return;
      scrim(c, 1250, 0.9); vignette(c, 0, 0);
      const acc = V.edge;
      if (m.screen === 'main') {
        c.fillStyle = acc; c.fillRect(96, 110, 54, 4);
        txt(c, 'HALCYON', 92, 172, 84, '#ffffff', 'left', 'display'); txt(c, 'RIFT', 92, 252, 84, acc, 'left', 'display');
        txt(c, 'Anti-gravity racing league', 98, 310, 26, C.dim, 'left', 'ui', 600);
        const td = TIERS[ch ? ch.tier : save.tier], race = ch ? ch.race : 0, mc = medalCount();
        const items = [['Continue championship', td.name + '  \u00b7  Race ' + (race + 1) + ' of ' + td.races.length + '  \u00b7  ' + TRACKS[td.races[race]].name],
          ['New championship', 'Pick a class and start from the first race'], ['Single race', 'Any open circuit, any open class, seven rivals'],
          ['Time trial', 'Five laps alone against the ghost of your best'], ['Garage', CRAFT[save.craft].name + ' on the pad  \u00b7  ' + CRAFT.filter(k => k.lock <= save.tier).length + ' of 4 craft open'],
          ['Records', mc[0] + ' of 24 medals  \u00b7  ' + mc[1] + ' gold'], ['End session', 'Bank your score and return to the arcade']];
        for (let i = 0; i < items.length; i++) {
          const y = 398 + i * 66, sel = i === m.idx, e = sel ? 1 - Math.exp(-m.selT * 14) : 0;
          if (sel) { c.fillStyle = 'rgba(255,255,255,0.07)'; rr(c, 80, y - 30, 640, 60, 8); c.fill(); c.fillStyle = acc; c.fillRect(80, y - 30, 6, 60); }
          txt(c, items[i][0].toUpperCase(), 108 + e * 12, y + 1, sel ? 34 : 30, sel ? '#ffffff' : i === 6 ? '#7a8296' : C.dim, 'left', 'display', sel ? 700 : 500);
        }
        txt(c, items[m.idx][1], 108, 398 + 7 * 66 + 6, 25, C.text, 'left', 'ui', 500);
        // championship card
        const T = buildTrack(nt), x = 1250, y = 716, pts = ch ? ch.pts : null, st = pts ? standing(pts).findIndex(o => o.i === 0) + 1 : 0;
        panel(c, x, y, 574, 268, td.col);
        txt(c, td.name.toUpperCase(), x + 28, y + 46, 30, td.col, 'left', 'display', 700);
        txt(c, 'RACE ' + (race + 1) + ' OF ' + td.races.length, x + 28, y + 92, 22, C.dim, 'left', 'ui', 700);
        txt(c, TRACKS[nt].name, x + 28, y + 130, 34, '#ffffff', 'left', 'ui', 700);
        txt(c, VENUES[TRACKS[nt].venue].name, x + 28, y + 168, 23, C.dim, 'left', 'ui', 600);
        txt(c, pts && race ? 'You are ' + PLACE[st - 1] + ' on ' + pts[0] + ' points' : 'Top three in the table opens the next class', x + 28, y + 226, 22, C.text, 'left', 'ui', 500);
        chart(c, T, x + 360, y + 34, 186, 160, 4, 'rgba(233,237,245,0.9)');
        hints(c, [['A', 'Select'], ['Stick', 'Move']]);
      } else if (m.screen === 'tier') {
        heading(c, 'NEW CHAMPIONSHIP', 'Choose a class', acc);
        for (let i = 0; i < 3; i++) {
          const td = TIERS[i], y = 280 + i * 200, sel = i === m.idx, open = i <= save.tier, cup = save.cups[i];
          panel(c, 96, y, 760, 176, sel ? td.col : null, sel ? 0.86 : 0.5);
          if (sel) { c.strokeStyle = td.col; c.lineWidth = 2.5; rr(c, 96, y, 760, 176, 10); c.stroke(); }
          c.globalAlpha = open ? 1 : 0.45;
          txt(c, td.name.toUpperCase(), 128, y + 52, 40, open ? td.col : C.dim, 'left', 'display', 700);
          txt(c, Math.round(td.vmax * 4.6) + ' km/h  \u00b7  ' + td.races.length + ' races  \u00b7  ' + (i === 2 ? 4 : 3) + ' laps each', 128, y + 100, 25, C.text, 'left', 'ui', 600);
          txt(c, open ? (cup ? 'Best championship finish: ' + PLACE[cup - 1] : 'Not yet completed') : 'Locked  \u00b7  finish in the top three of ' + TIERS[i - 1].name, 128, y + 140, 22, C.dim, 'left', 'ui', 500);
          if (cup && cup <= 3) medal(c, 800, y + 60, 22, cup);
          c.globalAlpha = 1;
        }
        hints(c, [['A', 'Choose'], ['B', 'Back']]);
      } else if (m.screen === 'track') {
        heading(c, m.then === 'trial' ? 'TIME TRIAL' : 'SINGLE RACE', 'Choose a circuit', acc);
        for (let i = 0; i < 8; i++) {
          const y = 286 + i * 78, sel = i === m.idx, open = TRACK_TIER[i] <= save.tier, D = TRACKS[i];
          if (sel) { c.fillStyle = 'rgba(255,255,255,0.08)'; rr(c, 80, y - 34, 700, 68, 8); c.fill(); c.fillStyle = acc; c.fillRect(80, y - 34, 6, 68); }
          c.globalAlpha = open ? 1 : 0.4;
          txt(c, D.name, 112, y - 8, 31, sel ? '#ffffff' : C.text, 'left', 'ui', 700);
          txt(c, open ? VENUES[D.venue].name : 'Opens with ' + TIERS[TRACK_TIER[i]].name, 112, y + 20, 19, C.dim, 'left', 'ui', 600);
          for (let t = 0; t < 3; t++) medal(c, 660 + t * 38, y, 12, save.medals[t + '_' + i] || 0);
          c.globalAlpha = 1;
        }
        const D = TRACKS[m.idx], T = buildTrack(m.idx), td = TIERS[m.tier], key = m.tier + '_' + m.idx, x = 860, y = 286;
        panel(c, x, y, 560, 610, td.col, 0.82);
        chart(c, T, x + 40, y + 30, 480, 250, 6, 'rgba(233,237,245,0.92)');
        txt(c, D.blurb, x + 30, y + 322, 23, C.text, 'left', 'ui', 500);
        txt(c, (T.L * 2.2 / 1000).toFixed(2) + ' km  \u00b7  ' + VENUES[D.venue].mood, x + 30, y + 356, 21, C.dim, 'left', 'ui', 600);
        c.fillStyle = C.line; c.fillRect(x + 30, y + 384, 500, 1.5);
        txt(c, '\u25c4', x + 34, y + 426, 24, m.tier > 0 ? '#ffffff' : '#4a5060', 'left', 'ui', 700); txt(c, '\u25ba', x + 526, y + 426, 24, m.tier < save.tier ? '#ffffff' : '#4a5060', 'right', 'ui', 700);
        txt(c, td.name.toUpperCase(), x + 280, y + 426, 30, td.col, 'center', 'display', 700);
        const rows = [['LAP RECORD', fmtT(save.lap[key])], ['BEST RACE', fmtT(save.race[key])], [m.then === 'trial' ? 'GHOST LAP' : 'BEST FINISH', m.then === 'trial' ? (save.ghost[key] ? fmtT(save.ghost[key].t) : 'none yet') : (save.medals[key] ? PLACE[save.medals[key] - 1] : 'no medal yet')]];
        rows.forEach((r, i) => { txt(c, r[0], x + 30, y + 484 + i * 40, 21, C.dim, 'left', 'ui', 700); txt(c, r[1], x + 530, y + 484 + i * 40, 26, i === 0 ? C.gold : '#ffffff', 'right', 'ui', 700); });
        hints(c, [['A', 'Choose'], ['B', 'Back'], ['\u25c4 \u25ba', 'Class']]);
      } else if (m.screen === 'craft') {
        const K = CRAFT[ci];
        heading(c, m.then ? 'CHOOSE YOUR CRAFT' : 'GARAGE', K.name, acc);
        txt(c, K.blurb, 98, 262, 27, C.text, 'left', 'ui', 500);
        panel(c, 96, 320, 560, 250, acc, 0.78);
        statBars(c, 128, 366, K, locked ? '#5a6274' : acc);
        txt(c, locked ? 'LOCKED' : 'SHIELD ' + K.shield + '   \u00b7   TOP SPEED ' + Math.round(TIERS[save.tier].vmax * K.speed * 4.6) + ' KM/H', 128, 540, 20, locked ? C.warn : C.dim, 'left', 'ui', 700);
        if (locked) txt(c, 'Finish in the top three of the ' + TIERS[K.lock - 1].name + ' championship to open it.', 98, 612, 24, C.warn, 'left', 'ui', 600);
        for (let i = 0; i < CRAFT.length; i++) {
          const x = 96 + i * 142, sel = i === ci, open = CRAFT[i].lock <= save.tier;
          rr(c, x, 660, 130, 64, 8); c.fillStyle = sel ? 'rgba(255,255,255,0.14)' : 'rgba(8,11,20,0.6)'; c.fill(); c.strokeStyle = sel ? acc : C.line; c.lineWidth = sel ? 2.5 : 1.5; c.stroke();
          txt(c, CRAFT[i].name.toUpperCase(), x + 65, 684, 19, open ? '#ffffff' : '#6a7284', 'center', 'ui', 700);
          txt(c, i === save.craft ? 'ON THE PAD' : open ? 'OPEN' : 'LOCKED', x + 65, 708, 15, i === save.craft ? acc : C.dim, 'center', 'ui', 700);
        }
        hints(c, [['A', m.then ? 'Race' : 'Select'], ['B', 'Back'], ['\u25c4 \u25ba', 'Craft']]);
      } else {
        c.fillStyle = 'rgba(5,7,14,0.72)'; c.fillRect(0, 0, W, H);
        heading(c, 'RECORDS', 'Medals and best times', acc);
        const x0 = 96, cw = 470;
        for (let t = 0; t < 3; t++) {
          const td = TIERS[t], x = x0 + 330 + t * cw;
          txt(c, td.name.toUpperCase(), x, 270, 24, t <= save.tier ? td.col : '#4a5060', 'left', 'display', 700);
          txt(c, save.cups[t] ? 'Championship: ' + PLACE[save.cups[t] - 1] : t <= save.tier ? 'Championship: open' : 'Locked', x, 302, 19, C.dim, 'left', 'ui', 600);
          txt(c, 'LAP', x + 176, 340, 17, C.dim, 'right', 'ui', 700); txt(c, 'RACE', x + 330, 340, 17, C.dim, 'right', 'ui', 700);
        }
        for (let i = 0; i < 8; i++) {
          const y = 388 + i * 68;
          c.fillStyle = i & 1 ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.07)'; rr(c, x0 - 16, y - 28, 1760, 58, 8); c.fill();
          txt(c, TRACKS[i].name, x0, y - 6, 26, TRACK_TIER[i] <= save.tier ? '#ffffff' : '#5a6274', 'left', 'ui', 700);
          txt(c, VENUES[TRACKS[i].venue].name, x0, y + 16, 16, C.dim, 'left', 'ui', 600);
          for (let t = 0; t < 3; t++) {
            const x = x0 + 330 + t * cw, key = t + '_' + i;
            medal(c, x + 16, y, 13, save.medals[key] || 0);
            txt(c, fmtT(save.lap[key]), x + 176, y + 1, 23, save.lap[key] ? C.gold : '#4a5060', 'right', 'ui', 600);
            txt(c, fmtT(save.race[key]), x + 330, y + 1, 23, save.race[key] ? C.text : '#4a5060', 'right', 'ui', 600);
          }
        }
        hints(c, [['B', 'Back']]);
      }
    }

    /* ---------- after the flag: classification, the table, the podium, the ending ---------- */
    function showResults() {
      const me = g.me, T = g.T, key = g.tier + '_' + g.ti, n = g.cars.length, trial = g.kind === 'trial';
      g.order.sort(cmp);
      const win = g.order[0], rows = g.order.map((c, i) => ({
        name: c.name, col: c.me ? '#ffffff' : c.liv[0], craft: c.K.name, me: c.me, out: c.out, ent: c.ent, best: c.best,
        time: c.fin ? c.finT : c.out ? 0 : g.raceT + Math.max(0, g.laps * T.L - c.dist) / Math.max(30, g.tierD.vmax * 0.85), est: !c.fin,
        pts: g.kind === 'champ' && !c.out ? PTS[i] : 0
      }));
      const f = { t: 0, lock: 0.7, rows, place: me.out ? 0 : me.pos, medal: 0, rec: g.newRec, raceRec: false, laps: me.laps.slice(), best: me.best, wt: win.fin ? win.finT : rows[0].time, last: null };
      g.races++; save.races++;
      if (!me.out && !trial) {
        g.bestPlace = Math.min(g.bestPlace, me.pos); if (me.pos === 1) g.wins++;
        g.score += (n - me.pos + 1) * 500 * (g.tier + 1);
        if (me.pos <= 3) { f.medal = me.pos; if (!save.medals[key] || me.pos < save.medals[key]) save.medals[key] = me.pos; }
        if (me.fin && (!save.race[key] || me.finT < save.race[key])) { save.race[key] = Math.round(me.finT * 1000) / 1000; f.raceRec = true; }
      } else if (trial && g.newRec) g.score += 1000;
      if (g.kind === 'champ' && save.champ) {
        f.last = ZERO();
        for (const r of rows) { save.champ.pts[r.ent] += r.pts; f.last[r.ent] = r.pts; }
        save.champ.race++;
      }
      persist();
      g.flow = f; g.mode = 'results';
    }
    function finishChamp() {
      const ch = save.champ, tier = ch.tier, st = standing(ch.pts), place = st.findIndex(o => o.i === 0) + 1;
      const f = { t: 0, lock: 1.2, tier, st, place, unlock: [], ending: false, said: 0 };
      if (!save.cups[tier] || place < save.cups[tier]) save.cups[tier] = place;
      if (place <= 3 && tier < 2 && save.tier === tier) {
        save.tier = tier + 1;
        f.unlock.push(TIERS[tier + 1].name + ' is open');
        const names = TRACKS.filter((d, i) => TRACK_TIER[i] === tier + 1).map(d => d.name); if (names.length) f.unlock.push('New circuits: ' + names.join(', '));
        const cr = CRAFT.filter(k => k.lock === tier + 1).map(k => k.name); if (cr.length) f.unlock.push('New craft: ' + cr.join(', '));
      }
      if (tier === 2 && place === 1) { f.ending = true; save.ended = true; }
      g.score += (9 - place) * 1500 * (tier + 1);
      save.champ = null; persist();
      g.flow = f; g.mode = 'podium'; parts.p.length = 0;
      say(tier === 2 && place === 1 ? 'rift-champ' : place === 1 ? 'rift-first' : place === 2 ? 'rift-second' : place === 3 ? 'rift-third' : 'rift-done');
      if (place <= 3) sfx.clear();
    }
    function updateFlow(dt, ctl) {
      const f = g.flow; f.t += dt; f.lock = Math.max(0, f.lock - dt);
      const ok = f.lock <= 0 && !!ctl.hit.a;
      if (g.mode === 'results') {
        if (ok) { sfx.select(); if (g.kind === 'champ' && save.champ) { g.mode = 'table'; f.t = 0; f.lock = 0.5; f.st = standing(save.champ.pts); } else openMenu(g.kind === 'trial' ? 3 : 2); }
      } else if (g.mode === 'table') {
        if (ok) { sfx.select(); if (save.champ.race >= TIERS[save.champ.tier].races.length) finishChamp(); else contChamp(); }
      } else if (g.mode === 'podium') {
        if (f.unlock.length && f.said === 0 && f.t > 2.6) { f.said = 1; say('rift-class'); sfx.extra(); }
        if (f.unlock.length > 2 && f.said === 1 && f.t > 5) { f.said = 2; say('rift-craft'); }
        if (chance(dt * 5)) { const a = rand(TAU), col = pick([C.gold, '#ffffff', g.V.edge, g.V.accent]); parts.add({ x: Math.cos(a) * rand(2, 16), y: rand(16, 22), z: Math.sin(a) * rand(2, 12), vx: rand(-1, 1), vy: rand(-3, -1), vz: rand(-1, 1), color: col, life: rand(2, 3.4), size: 0.12, g: -1.2, drag: 0.3, add: true }); }
        if (ok) { sfx.select(); if (f.ending) { g.mode = 'ending'; f.t = 0; f.lock = 1.5; } else openMenu(0); }
      } else if (ok) { sfx.select(); openMenu(0); }
    }
    function drawResults(c) {
      const f = g.flow, trial = g.kind === 'trial', V = g.V, x = 360, w = 1200, y = 120;
      c.fillStyle = 'rgba(5,7,14,0.62)'; c.fillRect(0, 0, W, H);
      panel(c, x, y, w, 840, V.edge, 0.86);
      txt(c, trial ? 'TIME TRIAL' : 'RACE RESULT', x + 40, y + 52, 24, V.edge, 'left', 'ui', 700);
      txt(c, TRACKS[g.ti].name, x + 40, y + 104, 52, '#ffffff', 'left', 'display');
      txt(c, g.V.name + '  \u00b7  ' + g.tierD.name, x + w - 40, y + 104, 26, C.dim, 'right', 'ui', 600);
      if (trial) {
        f.laps.forEach((t, i) => {
          const ry = y + 200 + i * 62, a = clamp(f.t * 5 - i * 0.6, 0, 1);
          c.globalAlpha = a; c.fillStyle = t === f.best ? 'rgba(111,224,176,0.14)' : 'rgba(255,255,255,0.05)'; rr(c, x + 40, ry - 26, w - 80, 52, 8); c.fill();
          txt(c, 'LAP ' + (i + 1), x + 70, ry, 26, C.dim, 'left', 'ui', 700); txt(c, fmtT(t), x + w - 70, ry, 34, t === f.best ? C.good : '#ffffff', 'right', 'ui', 700);
        });
        c.globalAlpha = 1;
        txt(c, 'BEST LAP ' + fmtT(f.best), x + 40, y + 600, 40, C.gold, 'left', 'display', 700);
        txt(c, f.rec ? 'A new record. Your ghost has been replaced.' : 'Record to beat: ' + fmtT(save.lap[g.tier + '_' + g.ti]), x + 40, y + 656, 26, f.rec ? C.good : C.dim, 'left', 'ui', 600);
      } else {
        const hx = [x + 70, x + 150, x + 420, x + 760, x + 950, x + w - 60];
        ['POS', 'PILOT', 'CRAFT', 'TIME', 'BEST LAP', g.kind === 'champ' ? 'PTS' : ''].forEach((s, i) => txt(c, s, hx[i], y + 166, 18, C.dim, i >= 3 ? 'right' : i ? 'left' : 'center', 'ui', 700));
        f.rows.forEach((r, i) => {
          const ry = y + 216 + i * 58, a = clamp(f.t * 6 - i * 0.5, 0, 1), sl = (1 - a) * 30;
          c.globalAlpha = a;
          c.fillStyle = r.me ? 'rgba(255,255,255,0.13)' : i & 1 ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.06)'; rr(c, x + 40 + sl, ry - 25, w - 80, 50, 8); c.fill();
          if (r.me) { c.fillStyle = V.edge; c.fillRect(x + 40 + sl, ry - 25, 5, 50); }
          txt(c, String(i + 1), hx[0] + sl, ry + 1, 30, i < 3 && !r.out ? [C.gold, C.silver, C.bronze][i] : C.text, 'center', 'display', 700);
          c.fillStyle = r.col; c.fillRect(hx[1] - 20 + sl, ry - 13, 7, 26);
          txt(c, r.name, hx[1] + sl, ry + 1, 28, r.me ? '#ffffff' : C.text, 'left', 'ui', 700);
          txt(c, r.craft, hx[2] + sl, ry + 1, 24, C.dim, 'left', 'ui', 600);
          txt(c, r.out ? 'RETIRED' : i === 0 ? fmtT(r.time) : '+' + Math.max(0, r.time - f.wt).toFixed(2), hx[3] + sl, ry + 1, 26, r.out ? C.warn : C.text, 'right', 'ui', 600);
          txt(c, r.best ? fmtT(r.best) : '-', hx[4] + sl, ry + 1, 24, C.dim, 'right', 'ui', 600);
          if (g.kind === 'champ') txt(c, r.pts ? '+' + r.pts : '0', hx[5] + sl, ry + 1, 28, r.pts ? '#ffffff' : C.dim, 'right', 'ui', 700);
        });
        c.globalAlpha = 1;
        const by = y + 716;
        if (f.medal) { medal(c, x + 76, by + 20, 30, f.medal); txt(c, ['GOLD', 'SILVER', 'BRONZE'][f.medal - 1] + ' MEDAL', x + 126, by + 8, 30, [C.gold, C.silver, C.bronze][f.medal - 1], 'left', 'display', 700); txt(c, TRACKS[g.ti].name + ', ' + g.tierD.name, x + 126, by + 42, 22, C.dim, 'left', 'ui', 600); }
        else txt(c, f.place ? 'Finish in the top three for a medal.' : 'Your shield gave out. Use the recharge lane, or absorb a pick-up with Y.', x + 40, by + 20, 26, f.place ? C.dim : C.warn, 'left', 'ui', 600);
        if (f.rec || f.raceRec) txt(c, (f.rec ? 'NEW LAP RECORD ' + fmtT(save.lap[g.tier + '_' + g.ti]) : '') + (f.rec && f.raceRec ? '   \u00b7   ' : '') + (f.raceRec ? 'BEST RACE TIME' : ''), x + w - 40, by + 20, 24, C.gold, 'right', 'ui', 700);
      }
      if (f.lock <= 0) hintC(c, y + 806, 'Continue');
    }
    function hintC(c, y, label) {
      const a = 0.65 + 0.35 * Math.sin(g.t * 4);
      c.globalAlpha = a; rr(c, W / 2 - 96, y - 20, 40, 40, 20); c.fillStyle = 'rgba(255,255,255,0.14)'; c.fill(); c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.stroke();
      txt(c, 'A', W / 2 - 76, y + 1, 22, '#ffffff', 'center', 'ui', 700); txt(c, label, W / 2 - 40, y + 1, 26, '#ffffff', 'left', 'ui', 600); c.globalAlpha = 1;
    }
    function drawTable(c) {
      const f = g.flow, ch = save.champ, td = TIERS[ch.tier], x = 240, w = 860, y = 130, done = ch.race >= td.races.length;
      c.fillStyle = 'rgba(5,7,14,0.66)'; c.fillRect(0, 0, W, H);
      panel(c, x, y, w, 820, td.col, 0.86);
      txt(c, td.name.toUpperCase(), x + 40, y + 52, 24, td.col, 'left', 'ui', 700);
      txt(c, 'Standings', x + 40, y + 104, 52, '#ffffff', 'left', 'display');
      txt(c, 'After race ' + ch.race + ' of ' + td.races.length, x + w - 40, y + 104, 26, C.dim, 'right', 'ui', 600);
      f.st.forEach((o, i) => {
        const ry = y + 196 + i * 70, a = clamp(f.t * 6 - i * 0.5, 0, 1), me = o.i === 0, rv = RIVALS[o.i - 1];
        c.globalAlpha = a; c.fillStyle = me ? 'rgba(255,255,255,0.13)' : i & 1 ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.06)'; rr(c, x + 40, ry - 30, w - 80, 60, 8); c.fill();
        if (i === 2) { c.fillStyle = td.col; c.fillRect(x + 40, ry + 33, w - 80, 2); }
        txt(c, String(i + 1), x + 80, ry + 1, 32, i < 3 ? [C.gold, C.silver, C.bronze][i] : C.text, 'center', 'display', 700);
        c.fillStyle = me ? '#ffffff' : rv.liv[0]; c.fillRect(x + 130, ry - 15, 7, 30);
        txt(c, me ? 'YOU' : rv.name, x + 152, ry + 1, 30, me ? '#ffffff' : C.text, 'left', 'ui', 700);
        txt(c, me ? CRAFT[save.craft].name : CRAFT[rv.craft].name, x + 420, ry + 1, 24, C.dim, 'left', 'ui', 600);
        if (f.last && f.last[o.i]) txt(c, '+' + f.last[o.i], x + w - 190, ry + 1, 24, C.good, 'right', 'ui', 700);
        txt(c, String(o.p), x + w - 70, ry + 1, 36, '#ffffff', 'right', 'display', 700);
      });
      c.globalAlpha = 1;
      txt(c, 'The top three at the end go through.', x + 40, y + 780, 22, C.dim, 'left', 'ui', 600);
      const nx = 1150, nt = done ? -1 : td.races[ch.race];
      panel(c, nx, y, 530, 520, td.col, 0.86);
      if (done) { txt(c, 'SEASON OVER', nx + 36, y + 52, 24, td.col, 'left', 'ui', 700); txt(c, 'To the podium', nx + 36, y + 110, 44, '#ffffff', 'left', 'display'); txt(c, 'Every race is run. The table is final.', nx + 36, y + 170, 24, C.dim, 'left', 'ui', 600); }
      else {
        const D = TRACKS[nt];
        txt(c, 'NEXT  \u00b7  RACE ' + (ch.race + 1) + ' OF ' + td.races.length, nx + 36, y + 52, 24, td.col, 'left', 'ui', 700);
        txt(c, D.name, nx + 36, y + 108, 42, '#ffffff', 'left', 'display');
        txt(c, VENUES[D.venue].name + '  \u00b7  ' + VENUES[D.venue].mood, nx + 36, y + 156, 21, C.dim, 'left', 'ui', 600);
        chart(c, buildTrack(nt), nx + 50, y + 196, 430, 230, 6, 'rgba(233,237,245,0.92)');
        txt(c, D.blurb, nx + 36, y + 470, 22, C.text, 'left', 'ui', 500);
      }
      if (f.lock <= 0) hintC(c, y + 780, done ? 'Podium' : 'Next race');
    }
    function drawPodium(c) {
      const f = g.flow, td = TIERS[f.tier], V = VENUES[f.tier === 2 ? 3 : f.tier === 1 ? 2 : 0];
      g.V = V;
      SHOW.length = 0;
      const spots = [[0, 8.2, 0], [1.5, 6.9, 8.6], [1.5, 6.1, -8.6]];
      for (let k = 0; k < 3; k++) {
        const e = f.st[k].i, rv = e ? RIVALS[e - 1] : null, model = e ? rv.craft : save.craft;
        SHOW.push({ mesh: craftMesh(model, e ? rv.liv : MY_LIV), model, x: spots[k][0], y: spots[k][1], z: spots[k][2], yaw: Math.PI + 0.35 + Math.sin(g.t * 0.4 + k) * 0.25, glow: [C.gold, C.silver, C.bronze][k] });
      }
      if (!drawShow(c, V, SHOW, Math.PI + Math.sin(g.t * 0.13) * 0.16, 25, 11.4, 7.3, 0, 44)) return;
      c.save(); c.translate(W / 2, H / 2); c.scale(1.075, 1.075); c.translate(-W / 2, -H / 2);
      parts.draw(c);
      for (let k = 0; k < 3; k++) {
        const e = f.st[k].i, a = clamp(f.t * 1.5 - 0.4 - k * 0.3, 0, 1);
        G3.project(spots[k][0], spots[k][1] - 1.5, spots[k][2], PT); if (!PT.vis) continue;
        c.globalAlpha = a;
        rr(c, PT.x - 130, PT.y - 4, 260, 84, 10); c.fillStyle = 'rgba(6,8,16,0.8)'; c.fill(); c.fillStyle = [C.gold, C.silver, C.bronze][k]; c.fillRect(PT.x - 130, PT.y - 4, 260, 4);
        txt(c, PLACE[k].toUpperCase(), PT.x - 108, PT.y + 26, 22, [C.gold, C.silver, C.bronze][k], 'left', 'display', 700);
        txt(c, f.st[k].p + ' PTS', PT.x + 108, PT.y + 26, 20, C.dim, 'right', 'ui', 700);
        txt(c, e ? RIVALS[e - 1].name : 'YOU', PT.x, PT.y + 58, 30, '#ffffff', 'center', 'ui', 700);
      }
      c.globalAlpha = 1; c.restore();
      vignette(c, 0, 0);
      const gr = c.createLinearGradient(0, 0, 0, 260); gr.addColorStop(0, 'rgba(5,7,14,0.85)'); gr.addColorStop(1, 'rgba(5,7,14,0)'); c.fillStyle = gr; c.fillRect(0, 0, W, 260);
      c.fillStyle = td.col; c.fillRect(W / 2 - 27, 62, 54, 4);
      txt(c, td.name.toUpperCase() + '  \u00b7  FINAL STANDINGS', W / 2, 98, 24, td.col, 'center', 'ui', 700);
      txt(c, f.place === 1 ? 'Champion' : f.place <= 3 ? 'On the podium' : 'Finished ' + PLACE[f.place - 1], W / 2, 158, 62, '#ffffff', 'center', 'display');
      if (f.place > 3) txt(c, 'A top-three finish opens the next class. The season can be run again from the menu.', W / 2, 214, 24, C.dim, 'center', 'ui', 600);
      // the rest of the table
      panel(c, 60, 300, 330, 56 + 5 * 44, null, 0.7);
      txt(c, 'ALSO RAN', 84, 332, 18, C.dim, 'left', 'ui', 700);
      for (let k = 3; k < 8; k++) { const o = f.st[k], y = 376 + (k - 3) * 44; txt(c, String(k + 1), 96, y, 22, C.dim, 'center', 'ui', 700); txt(c, o.i ? RIVALS[o.i - 1].name : 'YOU', 124, y, 24, o.i ? C.text : '#ffffff', 'left', 'ui', 700); txt(c, String(o.p), 364, y, 24, C.text, 'right', 'ui', 700); }
      f.unlock.forEach((s, i) => {
        const a = clamp((f.t - 2.4 - i * 0.5) * 2.5, 0, 1); if (a <= 0) return;
        c.globalAlpha = a; panel(c, W - 620 + (1 - a) * 40, 770 + i * 84, 560, 68, C.gold, 0.84);
        txt(c, i === 0 ? 'UNLOCKED' : '', W - 590, 792 + i * 84, 15, C.gold, 'left', 'ui', 700); txt(c, s, W - 590 + (1 - a) * 40, 810 + i * 84 + (i === 0 ? 6 : 0), 25, '#ffffff', 'left', 'ui', 700);
      });
      c.globalAlpha = 1;
      if (f.lock <= 0) hintC(c, H - 70, 'Continue');
      caption(c);
    }
    function drawEnding(c) {
      const f = g.flow, V = VENUES[3], mc = medalCount();
      SHOW.length = 0; SHOW.push({ mesh: craftMesh(save.craft, MY_LIV), model: save.craft, x: 0, y: 6, z: 0, yaw: g.t * 0.25, glow: C.gold });
      if (!drawShow(c, V, SHOW, g.t * 0.12, 12.5, 8.9, 6.7, -4.1, 40)) return;
      scrim(c, 1300, 0.86); vignette(c, 0, 0);
      const a = k => clamp(f.t * 0.9 - k * 0.5, 0, 1);
      c.fillStyle = C.gold; c.fillRect(96, 150, 54, 4);
      c.globalAlpha = a(0); txt(c, 'ZENITH CLASS  \u00b7  CHAMPION', 96, 190, 26, C.gold, 'left', 'ui', 700);
      txt(c, 'Champion', 92, 272, 92, '#ffffff', 'left', 'display'); txt(c, 'of the Rift', 92, 368, 92, V.edge, 'left', 'display');
      const lines = ['Three classes, eight circuits, seven rivals: every table now ends with your name at the top.', 'The harbour lights, the caldera, the ice and the long climb above the clouds all know the sound of your engines.', 'The league will keep the gantry lit. The ghosts in Time Trial are still yours to beat, and there is gold left on the circuits.'];
      lines.forEach((s, i) => { c.globalAlpha = a(1.2 + i); wrap(c, s, 98, 460 + i * 92, 900, 30); });
      c.globalAlpha = a(4.4);
      panel(c, 96, 760, 860, 120, C.gold, 0.78);
      [['RACES RUN', String(save.races)], ['MEDALS', mc[0] + ' / 24'], ['GOLD', String(mc[1])], ['CRAFT', CRAFT[save.craft].name]].forEach((r, i) => { txt(c, r[0], 130 + i * 210, 800, 18, C.dim, 'left', 'ui', 700); txt(c, r[1], 130 + i * 210, 842, 34, '#ffffff', 'left', 'display', 700); });
      c.globalAlpha = 1;
      if (f.lock <= 0) hintC(c, H - 70, 'Return to the league');
      caption(c);
    }
    function wrap(c, s, x, y, w, size) {
      c.font = '500 ' + size + 'px ' + gfx.FONT_UI;
      let line = '', yy = y;
      for (const word of s.split(' ')) { if (c.measureText(line + word).width > w && line) { txt(c, line.trim(), x, yy, size, C.text, 'left', 'ui', 500); line = ''; yy += size * 1.32; } line += word + ' '; }
      if (line) txt(c, line.trim(), x, yy, size, C.text, 'left', 'ui', 500);
    }

    /* ---------- the game interface ---------- */
    const NOGL = !G3.ok && !G3.headless;
    function update(dt, ctl) {
      g.t += dt; g.cap.t = Math.max(0, g.cap.t - dt); parts.update(dt);
      if (NOGL) { if (!AG.demo && (ctl.hit.a || ctl.hit.b)) g.over = true; return; }
      readNav(dt, ctl);
      if (!AG.demo && AG.audio.music) { const want = g.mode === 'menu' || g.mode === 'ending' ? 'rift-menu' : g.mode === 'podium' ? 'rift-podium' : 'rift'; if (AG.audio.music.id !== want) AG.audio.music.play(want); }
      if (g.mode === 'race') updateRace(dt, ctl);
      else if (g.mode === 'menu') updateMenu(dt, ctl);
      else { if (g.mode === 'results' || g.mode === 'table') updateRace(dt, NOCTL); updateFlow(dt, ctl); }
    }
    function draw(c) {
      if (NOGL) { G3.unavailable(c); if (!AG.demo) txt(c, 'Press A to return to the arcade', W / 2, H / 2 + 120, 28, '#b9b4d6', 'center', 'ui', 500); return; }
      if (g.mode === 'race') { drawRace(c); if (G3.ok) drawHud(c); }
      else if (g.mode === 'results') { drawRace(c); if (G3.ok) drawResults(c); }
      else if (g.mode === 'table') { drawRace(c); if (G3.ok) drawTable(c); }
      else if (g.mode === 'menu') drawMenu(c);
      else if (g.mode === 'podium') drawPodium(c);
      else drawEnding(c);
    }
    /* attract mode: the stand-in driver already flies the player's craft; outside a race it just presses on */
    let aiT = 0;
    function ai(ctl, dt) {
      if (g.mode === 'race') { const me = g.me; if (me && me.ai) { ctl.mx = me.inp.steer; ctl.rt = me.inp.thr; } aiT = 0; if (g.phase === 'intro' && g.phaseT > 0.6) ctl.hit.a = true; return; }
      aiT += dt;
      if (aiT > 0.9) { aiT = 0; ctl.hit.a = true; ctl.pad.a = true; }
    }

    g.debug = {
      TRACKS, TIERS, CRAFT, buildTrack, save,
      auto(on) { g.auto = !!on; },
      start(o) { startRace(Object.assign({ kind: 'single', tier: 0, track: 0, craft: 0, auto: g.auto }, o)); },
      menu(screen, idx) { openMenu(0); if (screen) { g.menu.screen = screen; g.menu.idx = idx || 0; if (screen === 'track') g.menu.then = 'single'; } g.menu.lock = 0; },
      finish() { const me = g.me; if (me && g.mode === 'race') { me.dist = g.laps * g.T.L - 40; me.s = g.T.L - 40; me.lapN = g.laps - 1; g.phase = 'go'; } },
      podium(tier, pts) { save.champ = { tier, race: TIERS[tier].races.length, pts: pts || [58, 40, 52, 30, 26, 20, 14, 8], craft: save.craft }; finishChamp(); },
      ending() { g.flow = { t: 0, lock: 0.5 }; g.mode = 'ending'; }
    };
    g.auto = false; g.ny = g.nx = 0;
    if (AG.demo) startRace({ kind: 'demo', tier: 1, track: pick([0, 2, 4, 6, 1, 5]), craft: Math.floor(rand(4)) });
    else openMenu(0);
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => (g.races ? g.races + (g.races === 1 ? ' race' : ' races') + ' \u00b7 best finish ' + (g.bestPlace < 9 ? PLACE[g.bestPlace - 1] : 'none') + ' \u00b7 ' + g.wins + (g.wins === 1 ? ' win' : ' wins') : 'No races run') + ' \u00b7 ' + TIERS[save.tier].name
    };
  }

  AG.games.push({
    id: ID, title: 'Halcyon Rift', music: 'rift', tracks: ['rift-menu', 'rift-podium'], voices: ['rift'].concat(Object.keys(VOICE)), volume: 3, bloom: 0.3,
    genre: 'Anti-gravity circuit racer',
    tagline: 'Hover craft, eight circuits, seven rivals and three speed classes. Lean on the air brakes, ride the slipstream, guard your shield, and take the league one championship at a time.',
    accent: '#ffb15c', accent2: '#55cdbf',
    controls: [['Steer', 'stick'], ['Thrust', 'RT2'], ['Thrust', 'A'], ['Left air brake', 'LB'], ['Right air brake', 'RB'], ['Use pick-up', 'X'], ['Absorb for shield', 'Y'], ['Brake', 'B']],
    tips: 'Hold the air brake on the side you are turning toward. Low shield? Take the green lane.',
    create
  });
})();
