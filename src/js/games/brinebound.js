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
    { name: 'Noon', fog: '#7fc4e0', deep: '#0e4f7a', water: '#2498cf', sun: [0.5, 0.75, 0.42], sunCol: '#fff4d6', amb: '#2c3a4c', sky: '#7fa2c4', map: '#1c6f9e' },
    { name: 'Sundown', fog: '#e89a70', deep: '#1a3a66', water: '#3a78b0', sun: [0.8, 0.45, 0.3], sunCol: '#ffb070', amb: '#3c2d4c', sky: '#8a6a94', map: '#2a5a86' },
    { name: 'Moonrise', fog: '#1d2d5e', deep: '#0a1c40', water: '#1f5590', sun: [-0.4, 0.75, 0.4], sunCol: '#b9d0ff', amb: '#1d2644', sky: '#3a4f8a', map: '#173a66' }
  ];
  const KINDS = {
    sloop: { hp: 2, r: 3.4, speed: 11.5, turn: 1.5, keep: 20, range: 38, rate: 2.7, balls: 1, score: 300, sail: '#3a3344', scale: 0.86 },
    galleon: { hp: 6, r: 4.8, speed: 7.5, turn: 0.9, keep: 24, range: 42, rate: 3.6, balls: 3, score: 800, sail: '#a3243b', scale: 1.22 },
    boss: { hp: 18, r: 6.2, speed: 6.5, turn: 0.75, keep: 27, range: 48, rate: 3.1, balls: 5, score: 3000, sail: '#1a1a22', scale: 1.6 }
  };

  /* ---------- meshes shared by every voyage, built on first use ---------- */
  let M = null;
  function shipGeo(g, L, B, masts, castle) {
    const wood = '#7a4a2a', dark = '#5c351d', trim = '#e0b04a', deck = '#c79a62', iron = '#2b2d36';
    const st = [[-L * 0.5, B * 0.66, 1.55], [-L * 0.3, B * 0.92, 1.15], [0, B, 1.0], [L * 0.28, B * 0.8, 1.08], [L * 0.5, 0.03, 1.5]];
    for (let i = 0; i < st.length - 1; i++) {
      const a = st[i], b = st[i + 1];
      for (const s of [1, -1]) {
        g.quad([a[0], a[2], s * a[1]], [b[0], b[2], s * b[1]], [b[0], -0.8, s * b[1] * 0.32], [a[0], -0.8, s * a[1] * 0.32], i % 2 ? wood : dark);
        g.quad([a[0], a[2] + 0.3, s * a[1]], [b[0], b[2] + 0.3, s * b[1]], [b[0], b[2], s * b[1]], [a[0], a[2], s * a[1]], trim);
      }
      g.quad([a[0], a[2], a[1]], [b[0], b[2], b[1]], [b[0], b[2], -b[1]], [a[0], a[2], -a[1]], deck);
    }
    const s0 = st[0];
    g.quad([s0[0], s0[2] + 0.3, s0[1]], [s0[0], s0[2] + 0.3, -s0[1]], [s0[0], -0.8, -s0[1] * 0.32], [s0[0], -0.8, s0[1] * 0.32], dark);
    if (castle) g.box(-L * 0.38, 2.0, 0, L * 0.2, 1.1, B * 1.5, wood, 1, 1, deck);
    g.rod(L * 0.56, 1.75, 0, 0.1, L * 0.24, 4, dark);
    for (const cx of [-L * 0.14, L * 0.12]) for (const s of [1, -1]) g.rodZ(cx, 1.42, s * B * 0.95, 0.2, 1.0, 5, iron);
    const mh = 7.6 + (masts > 1 ? 1.4 : 0);
    const mast = (mx, h, sw) => {
      g.cyl(mx, 0.9, 0, 0.17, h, 5, dark, 0.1);
      g.rodZ(mx + 0.1, h * 0.92, 0, 0.1, sw * 2.1, 4, dark);
      g.paint = 1;
      // a billowing square sail: three strips, the middle pushed forward
      const y0 = 2.9, y1 = h * 0.9, bow = 0.9;
      const col = [-sw, -sw * 0.35, sw * 0.35, sw], px = [0.25, bow, bow, 0.25];
      for (let k = 0; k < 3; k++) {
        const ym = (y0 + y1) / 2;
        g.quad([mx + px[k] * 0.5, y1, col[k]], [mx + px[k + 1] * 0.5, y1, col[k + 1]], [mx + px[k + 1] + 0.2, ym, col[k + 1]], [mx + px[k] + 0.2, ym, col[k]], k === 1 ? '#f2f2f2' : '#ffffff');
        g.quad([mx + px[k] + 0.2, ym, col[k]], [mx + px[k + 1] + 0.2, ym, col[k + 1]], [mx + px[k + 1] * 0.6, y0, col[k + 1]], [mx + px[k] * 0.6, y0, col[k]], k === 1 ? '#e2e2e2' : '#ededed');
      }
      g.tri([mx, 0.9 + h, 0], [mx - 1.5, 0.9 + h - 0.35, 0.1], [mx, 0.9 + h - 0.7, 0], '#ffffff');
      g.paint = 0;
    };
    if (masts > 1) { mast(L * 0.2, mh * 0.86, B * 1.35); mast(-L * 0.16, mh, B * 1.6); }
    else mast(L * 0.05, mh, B * 1.55);
  }
  function buildMeshes() {
    M = {};
    let g = G3.geo(); g.jit = 0.05; shipGeo(g, 9.6, 1.9, 1, false); M.sloop = g.build();
    g = G3.geo(); g.jit = 0.05; shipGeo(g, 10.4, 2.1, 2, true); M.galleon = g.build();
    // shore fort: a stone drum with battlements and one long gun
    g = G3.geo(); g.jit = 0.07;
    g.cyl(0, 0, 0, 3.0, 4.2, 8, '#9aa0aa', 2.6, '#7d838d');
    for (let i = 0; i < 8; i += 2) { const a = (i + 0.5) / 8 * TAU; g.box(Math.cos(a) * 2.3, 4.6, Math.sin(a) * 2.3, 0.9, 0.9, 0.9, '#a9afb9'); }
    g.cyl(0, 4.2, 0, 1.2, 1.3, 6, '#6d727c', 0.9);
    g.rod(2.4, 5.0, 0, 0.42, 3.6, 6, '#2b2d36', 0.32);
    g.cyl(-0.9, 5.5, 0, 0.08, 3.2, 4, '#5c351d');
    g.paint = 1; g.quad([-0.9, 8.7, 0], [-2.8, 8.4, 0.2], [-2.8, 7.5, 0.2], [-0.9, 7.6, 0], '#ffffff'); g.paint = 0;
    M.fort = g.build();
    g = G3.geo(); g.jit = 0.12;
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, r = 1.2 + (i % 3) * 0.7; g.box(Math.cos(a) * r, 0.5 + (i % 2) * 0.4, Math.sin(a) * r, 1.3, 1 + (i % 3) * 0.5, 1.2, i % 2 ? '#6d727c' : '#868c96', 0.7); }
    g.cyl(0, 0, 0, 0.1, 6.2, 4, '#5c351d');
    g.paint = 1; g.quad([0, 6.2, 0], [-2.4, 5.9, 0.2], [-2.4, 4.8, 0.2], [0, 4.9, 0], '#ffffff'); g.paint = 0;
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
    M.terrain = null;
  }

  function create() {
    if (G3.ok && !M) buildMeshes();
    const pops = [], banner = new AG.Banner(), parts = new AG.Particles3(520);
    const hg = new Float32Array(NC * NC), nav = new Uint8Array(N * N);
    const fieldP = new Int16Array(N * N), fieldT = new Int16Array(N * N), queue = new Int32Array(N * N);
    const g = {
      score: 0, over: false, voyage: 0, lives: 3, t: 0, phase: 'sail', phaseT: 0, theme: THEMES[0], seed: randi(1, 99999),
      foes: [], forts: [], shots: [], picks: [], mines: [], kegs: [], sunk: 0, taken: 0, gold: 0, exit: null, exitOpen: false, fieldT: 0, mini: null,
      p: { x: 0, z: 0, a: -Math.PI / 2, speed: 0, hp: HULL, inv: 2, cool: 0, level: 1, kegs: 2, kegCool: 0, bumpT: 0, turn: 0, bob: 0, dead: false, sx: 0, sz: 0, wake: 0 },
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
        g.forts.push({ x, z, y: hAt(x, z) - 0.3, hp: 4 + Math.min(4, v), max: 4 + Math.min(4, v), a: 0, cool: 2 + R() * 2, alive: true, hitT: 0, near: c.near, r: 3.4, smoke: 0 });
      }
      // enemy ships, mines and plunder
      g.foes.length = 0; g.mines.length = 0; g.picks.length = 0; g.shots.length = 0; g.kegs.length = 0; g.huntT = 26;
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

      p.x = (si + 0.5) * TILE; p.z = (sj + 0.5) * TILE; p.sx = p.x; p.sz = p.z; p.a = -Math.PI / 2; p.speed = 0; p.inv = 2.5;
      g.camX = p.x; g.camZ = p.z; g.exitOpen = false; g.fieldT = 0;
      g.theme = THEMES[(v - 1) % THEMES.length];
      buildTerrain(R);
    }

    function landCol(h) {
      return h < -1.6 ? '#0f3f66' : h < -0.25 ? '#cdbb84' : h < 0.9 ? '#e2cf98' : h < 3 ? '#57a34a' : h < 5.4 ? '#3a8443' : h < 8 ? '#858a94' : '#9da2ab';
    }
    function buildTerrain(R) {
      // 2D chart for the corner map
      g.mini = gfx.layer(N * 5, N * 5, (c) => {
        c.fillStyle = g.theme.map; c.fillRect(0, 0, N * 5, N * 5);
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const h = hAt((i + 0.5) * TILE, (j + 0.5) * TILE);
          if (h > -0.3) { c.fillStyle = h < 0.9 ? '#e3d29a' : h < 5.4 ? '#4f9d4d' : '#8d929c'; c.fillRect(i * 5, j * 5, 5, 5); }
        }
      });
      if (!G3.ok) return;
      const t = G3.geo(); t.jit = 0.06;
      const S = 2, HN = N * S, hh = new Float32Array((HN + 1) * (HN + 1)), cs = TILE / S;
      for (let j = 0; j <= HN; j++) for (let i = 0; i <= HN; i++) {
        let h = hAt(Math.min(i * cs, SIZE - 0.01), Math.min(j * cs, SIZE - 0.01));
        if (h > 0.4 && (i % S || j % S)) h += (R() - 0.5) * Math.min(1.4, h * 0.45);
        hh[j * (HN + 1) + i] = h;
      }
      for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
        const h00 = hh[j * (HN + 1) + i], h10 = hh[j * (HN + 1) + i + 1], h01 = hh[(j + 1) * (HN + 1) + i], h11 = hh[(j + 1) * (HN + 1) + i + 1];
        const x = i * cs, z = j * cs, a = [x, h00, z], b = [x + cs, h10, z], c = [x + cs, h11, z + cs], d = [x, h01, z + cs];
        if ((i + j) & 1) { t.tri(a, b, c, landCol((h00 + h10 + h11) / 3)); t.tri(a, c, d, landCol((h00 + h11 + h01) / 3)); }
        else { t.tri(a, b, d, landCol((h00 + h10 + h01) / 3)); t.tri(b, c, d, landCol((h10 + h11 + h01) / 3)); }
      }
      // palms, rocks and huts
      for (let n = 0; n < 420; n++) {
        const x = (2 + R() * (N - 4)) * TILE, z = (2 + R() * (N - 4)) * TILE, h = hAt(x, z);
        if (h > 0.7 && h < 5 && R() < 0.7) {
          const th = 3.2 + R() * 2.4, lean = (R() - 0.5) * 1.2;
          t.at(x, h - 0.2, z, R() * TAU, 0.8 + R() * 0.5);
          t.quad([-0.22, 0, 0], [0.22, 0, 0], [lean + 0.14, th, 0], [lean - 0.14, th, 0], '#8a6a3c'); t.quad([0, 0, -0.22], [0, 0, 0.22], [lean, th, 0.14], [lean, th, -0.14], '#75572f');
          for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.3; t.tri([lean, th, 0], [lean + Math.cos(a) * 2.3, th - 0.7, Math.sin(a) * 2.3], [lean + Math.cos(a + 0.6) * 1.6, th + 0.25, Math.sin(a + 0.6) * 1.6], k % 2 ? '#2f8f45' : '#3fae55'); }
          t.at(0, 0, 0, 0, 1);
        } else if (h > -1.4 && h < 0.2 && R() < 0.35) {
          t.at(x, h - 0.5, z, R() * TAU, 0.8 + R() * 1.4); t.box(0, 0.7, 0, 1.8, 1.6, 1.5, '#7d838d', 0.55, 0.6); t.at(0, 0, 0, 0, 1);
        } else if (h > 1 && h < 2.6 && R() < 0.1) {
          t.at(x, h - 0.2, z, R() * TAU, 1); t.box(0, 0.9, 0, 2.6, 1.8, 2.2, '#d8b98a'); t.box(0, 2.4, 0, 3.2, 1.3, 2.8, '#b5533c', 0.1, 0.9); t.at(0, 0, 0, 0, 1);
        }
      }
      M.terrain = t.build(M.terrain);
    }

    /* ---------- helpers ---------- */
    function addScore(n, x, z, label, col) { g.score += n; if (x !== undefined) pops.push({ x, y: 3, z, str: (label ? label + ' ' : '') + '+' + AG.u.fmt(n), color: col || '#fff', t: 0 }); if (pops.length > 30) pops.shift(); }
    function splash(x, z, big) {
      parts.burst(x, 0.3, z, C.foam, big ? 22 : 12, big ? 13 : 9, { up: 1.3, life: 0.8, size: big ? 0.7 : 0.5, g: -26 });
      parts.add({ x, y: 0.3, z, color: C.foam, life: 0.7, size: 0.8, grow: big ? 7 : 4, alpha: 0.35, drag: 0 });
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
        if (m > 0.2) {
          turnTo(p, Math.atan2(ctl.my, ctl.mx), 2.7 * (0.45 + 0.55 * Math.min(1, p.speed / 8 + 0.3)), dt);
          p.speed = damp(p.speed, MAXS * Math.min(1, m), 1.6, dt);
        } else { p.speed = damp(p.speed, 0, 0.9, dt); p.turn = damp(p.turn, 0, 4, dt); }
        p.x += Math.cos(p.a) * p.speed * dt; p.z += Math.sin(p.a) * p.speed * dt;
        if (shore(p, 3.2)) { if (p.speed > 9) { sfx.bump(); AG.input.rumble(0.5, 0.3, 120); fx.shake(0.15); } p.speed *= Math.exp(-4 * dt); }
        // wake
        p.wake -= dt * p.speed;
        if (p.wake <= 0) { p.wake = 0.55; for (const s of [1, -1]) parts.add({ x: p.x - Math.cos(p.a) * 4.4 + Math.sin(p.a) * s * 1.1, y: 0.25, z: p.z - Math.sin(p.a) * 4.4 - Math.cos(p.a) * s * 1.1, vx: Math.sin(p.a) * s * 1.8, vz: -Math.cos(p.a) * s * 1.8, color: C.foam, life: 1.6, size: 0.28, grow: 0.45, alpha: 0.3, drag: 0.5 }); }

        // cannons: nearest target in range, led by its motion; straight ahead otherwise
        if (ctl.fire && p.cool <= 0) {
          let best = null, bd = RANGE, bvx = 0, bvz = 0, ty = 1;
          for (const e of g.foes) { if (e.sink) continue; const d = Math.hypot(e.x - p.x, e.z - p.z) - e.K.r; if (d < bd) { bd = d; best = e; bvx = Math.cos(e.a) * e.speed; bvz = Math.sin(e.a) * e.speed; } }
          for (const f of g.forts) { if (!f.alive) continue; const d = Math.hypot(f.x - p.x, f.z - p.z) - 2; if (d < bd) { bd = d; best = f; bvx = bvz = 0; ty = f.y + 3.2; } }
          for (const mn of g.mines) { if (mn.dead) continue; const d = Math.hypot(mn.x - p.x, mn.z - p.z) + 14; if (d < bd && d < 34) { bd = d; best = mn; bvx = bvz = 0; ty = 0.6; } }
          let tx, tz;
          if (best) { const t = clamp(Math.hypot(best.x - p.x, best.z - p.z) / 40, 0.4, 1.9); tx = best.x + bvx * t * 0.9; tz = best.z + bvz * t * 0.9; }
          else { tx = p.x + Math.cos(p.a) * 30; tz = p.z + Math.sin(p.a) * 30; }
          const aim = Math.atan2(tz - p.z, tx - p.x), dist = Math.hypot(tx - p.x, tz - p.z);
          for (let k = 0; k < p.level; k++) {
            const off = (k - (p.level - 1) / 2) * 0.09, a = aim + off;
            lob(p.x + Math.cos(aim) * 2, 2, p.z + Math.sin(aim) * 2, p.x + Math.cos(a) * dist, p.z + Math.sin(a) * dist, true, 1, 40, ty);
          }
          parts.burst(p.x + Math.cos(aim) * 2.6, 2, p.z + Math.sin(aim) * 2.6, '#ffd166', 6, 6, { life: 0.25, size: 0.6, add: true, g: 0 });
          parts.add({ x: p.x + Math.cos(aim) * 2.6, y: 2.2, z: p.z + Math.sin(aim) * 2.6, vx: Math.cos(aim) * 3, vy: 1.5, vz: Math.sin(aim) * 3, color: '#d8d8e0', life: 0.7, size: 0.6, grow: 1.6, alpha: 0.5 });
          p.cool = 0.52; sfx.shootSoft(); AG.input.rumble(0.25, 0.5, 70);
          if (!AG.demo) AG.audio.noise({ f: 900, f2: 120, dur: 0.22, vol: 0.2 });
        }
        // powder kegs roll off the stern
        if (ctl.altHit && p.kegs > 0 && p.kegCool <= 0) {
          p.kegs--; p.kegCool = 0.6;
          g.kegs.push({ x: p.x - Math.cos(p.a) * 5.5, z: p.z - Math.sin(p.a) * 5.5, t: 0, ph: rand(TAU) });
          sfx.splash(); AG.input.rumble(0.3, 0.2, 90);
        } else if (ctl.altHit && p.kegs <= 0) sfx.tick(300);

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
          if (chance(dt * 14)) parts.add({ x: e.x + rand(-2, 2), y: 0.3, z: e.z + rand(-2, 2), vy: 2, color: C.foam, life: 0.8, size: 0.4, grow: 1, alpha: 0.5 });
          if (e.sink > 2) g.foes.splice(i, 1);
          continue;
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
          turnTo(e, want, K.turn, dt);
          e.speed = damp(e.speed, K.speed * (g.voyage > 4 ? 1.12 : 1), 1.2, dt);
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
          if (s.y < 3.2) for (const e of g.foes) if (!e.sink && Math.hypot(e.x - s.x, e.z - s.z) < e.K.r) { hitFoe(e, s.dmg); boom(s.x, s.y, s.z, false); done = true; break; }
          if (!done) for (const f of g.forts) if (f.alive && s.y < f.y + 6 && Math.hypot(f.x - s.x, f.z - s.z) < f.r) { hitFort(f, s.dmg); boom(s.x, s.y, s.z, false); done = true; break; }
          if (!done && s.y < 1.6) for (const mn of g.mines) if (!mn.dead && Math.hypot(mn.x - s.x, mn.z - s.z) < 2.2) { mn.dead = true; blast(mn.x, mn.z, 7, 2, true); addScore(100, mn.x, mn.z); done = true; break; }
        } else if (s.y < 2.6 && !p.dead && Math.hypot(p.x - s.x, p.z - s.z) < 2.7) { hurtPlayer(s.dmg, s.x, s.z); done = true; }
        if (!done) {
          const h = hAt(s.x, s.z);
          if (s.y <= Math.max(0.2, h)) {
            done = true;
            if (h > 0.1) parts.burst(s.x, h + 0.2, s.z, '#cdbb86', 8, 7, { life: 0.5, size: 0.4 });
            else { splash(s.x, s.z, s.dmg > 1); if (!AG.demo && Math.hypot(s.x - p.x, s.z - p.z) < 40) AG.audio.noise({ type: 'bandpass', f: 900, f2: 2200, q: 0.7, dur: 0.2, vol: 0.07 }); }
            if (!s.mine && s.dmg > 1 && !p.dead && Math.hypot(p.x - s.x, p.z - s.z) < 5.5) hurtPlayer(1, s.x, s.z);
          }
        }
        if (done || s.t > 4) g.shots.splice(i, 1);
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
        if (k.kind === 'chest') { g.gold++; addScore(500, k.x, k.z, 'PLUNDER', C.gold); sfx.coin(g.gold % 8); AG.input.rumble(0.2, 0.5, 90); }
        else if (k.kind === 'repair') { p.hp = Math.min(HULL, p.hp + 2); addScore(100, k.x, k.z, 'REPAIRS', '#7dffb0'); sfx.power(); }
        else if (k.kind === 'keg') { p.kegs = Math.min(9, p.kegs + 2); addScore(100, k.x, k.z, 'KEGS', '#ff9f1c'); sfx.pickup(); }
        else if (p.level < 3) { p.level++; addScore(200, k.x, k.z, 'MORE CANNON', '#ff9f1c'); sfx.power(); AG.input.rumble(0.4, 0.6, 200); }
        else { addScore(1000, k.x, k.z, 'POWDER', '#ff9f1c'); sfx.pickup(); }
      }

      g.camX = damp(g.camX, p.x + Math.cos(p.a) * p.speed * 0.35, 3.5, dt);
      g.camZ = damp(g.camZ, p.z + Math.sin(p.a) * p.speed * 0.35, 3.5, dt);
    }

    /* ---------- drawing ---------- */
    function drawShip(mesh, o, scale, sail, sinkT, flash) {
      const bob = Math.sin(g.t * 1.7 + (o.ph || 0)) * 0.16, roll = Math.sin(g.t * 1.3 + (o.ph || 0)) * 0.05 + (o.turn || 0) * 0.16;
      let y = 0.25 + bob, r = roll, pitch = Math.sin(g.t * 1.1 + (o.ph || 0) * 2) * 0.03;
      if (sinkT) { y -= sinkT * 2.6; r += sinkT * 0.55; pitch += sinkT * 0.2; }
      G3.draw(mesh, G3.at(o.x, y, o.z, o.a, pitch, r, scale), { tint: flash ? '#ffffff' : sail, emis: flash ? 0.7 : 0 });
    }
    const RING = { tint: C.red, emis: 1, alpha: 0.8 }, SHADOW = { alpha: 0.3, emis: 1 }, WATER = { tint: '#fff', wave: 0.24, spec: 0.5, alpha: 0.78 }, GLOW = { tint: C.gold, emis: 1, alpha: 0.9 };

    function draw(c) {
      const th = g.theme;
      c.fillStyle = th.deep; c.fillRect(0, 0, W, H);
      if (!G3.ok) { G3.unavailable(c); return; }
      eye[0] = g.camX; eye[1] = 60; eye[2] = g.camZ + 45; tgt[0] = g.camX; tgt[1] = 0; tgt[2] = g.camZ - 3;
      if (!G3.begin({ eye, target: tgt, fov: 42, near: 2, far: 400, sun: th.sun, sunCol: th.sunCol, amb: th.amb, sky: th.sky, fog: th.fog, fogNear: 95, fogFar: 185, time: g.t })) return;
      G3.draw(M.terrain, null);
      for (const f of g.forts) {
        if (f.alive) G3.draw(M.fort, G3.at(f.x, f.y, f.z, f.a, 0, 0, 1.15), { tint: C.red, emis: f.hitT > 0 ? 0.7 : 0 });
        else G3.draw(M.rubble, G3.at(f.x, f.y, f.z, 0.4, 0, 0, 1.15), { tint: C.me });
      }
      for (const e of g.foes) drawShip(e.kind === 'sloop' ? M.sloop : M.galleon, e, e.K.scale, e.K.sail, e.sink, e.hitT > 0.12);
      if (!p.dead && (p.inv <= 0 || Math.sin(g.t * 30) > -0.3)) drawShip(M.sloop, p, 1, C.me, 0, false);
      else if (p.dead && g.phaseT < 2) drawShip(M.sloop, p, 1, C.me, g.phaseT * 0.8, false);
      for (const k of g.picks) {
        const y = 0.2 + Math.sin(g.t * 2 + k.ph) * 0.2, m = k.kind === 'chest' ? M.chest : k.kind === 'repair' ? M.repair : k.kind === 'powder' ? M.powder : M.keg;
        G3.draw(m, G3.at(k.x, y, k.z, g.t * 0.8 + k.ph, 0, Math.sin(g.t * 1.6 + k.ph) * 0.12, 1.25), { tint: '#3a3a44', emis: 0.15 });
      }
      for (const mn of g.mines) G3.draw(M.mine, G3.at(mn.x, 0.15 + Math.sin(g.t * 1.4 + mn.ph) * 0.2, mn.z, mn.ph, 0, 0, 1.15));
      for (const k of g.kegs) G3.draw(M.keg, G3.at(k.x, 0.1 + Math.sin(g.t * 3 + k.ph) * 0.15, k.z, k.ph, 0, 0.3, 1.2), { tint: Math.sin(k.t * (6 + k.t * 4)) > 0 ? '#ff4d5e' : '#3a3a44', emis: 0.3 });
      for (const s of g.shots) G3.draw(M.ball, G3.at(s.x, s.y, s.z, 0, 0, 0, s.dmg > 1 ? 1.5 : 1));
      if (g.exit) {
        G3.draw(M.beacon, G3.at(g.exit.x, 0.2 + Math.sin(g.t * 1.5) * 0.15, g.exit.z, 0, 0, Math.sin(g.t * 1.2) * 0.06, 1.3), { emis: g.exitOpen ? 0.5 : 0 });
        if (g.exitOpen) { GLOW.alpha = 0.55 + Math.sin(g.t * 5) * 0.3; G3.draw(M.ring, G3.at(g.exit.x, 0.5, g.exit.z, g.t, 0, 0, 7), GLOW); }
      }
      WATER.tint = th.water;
      G3.draw(M.water, G3.at(Math.round(g.camX / 9) * 9, 0, Math.round(g.camZ / 9) * 9), WATER);
      // marks on the water: shadows under shot in flight, rings where enemy shot will land
      for (const s of g.shots) {
        G3.draw(M.shadow, G3.at(s.x, 0.55, s.z, 0, 0, 0, 0.5 + s.y * 0.05), SHADOW);
        if (!s.mine) { const k = clamp(s.t / s.life, 0, 1); RING.alpha = 0.35 + k * 0.6; G3.draw(M.ring, G3.at(s.tx, 0.6, s.tz, 0, 0, 0, (s.dmg > 1 ? 5 : 2.7) * (1.5 - k * 0.5)), RING); }
      }
      G3.blit(c);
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
      gfx.text(c, 'CANNON', 64, H - 62, 24, C.gold, 'left', 'ui', 700);
      for (let k = 0; k < 3; k++) { c.fillStyle = k < p.level ? '#fff' : 'rgba(255,255,255,0.22)'; c.beginPath(); c.arc(184 + k * 34, H - 62, 11, 0, TAU); c.fill(); }
      gfx.text(c, 'KEGS', 330, H - 62, 24, C.gold, 'left', 'ui', 700);
      gfx.text(c, String(p.kegs), 410, H - 62, 40, p.kegs ? '#fff' : 'rgba(255,255,255,0.4)', 'left', 'display');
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
        for (const k of g.picks) { const need = k.kind === 'repair' ? (p.hp < HULL - 1 ? -60 : 40) : 10; if (Math.hypot(k.x - p.x, k.z - p.z) < 60) consider(k.x, k.z, 'pick', need); }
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
      for (const e of g.foes) if (!e.sink && Math.hypot(e.x - p.x, e.z - p.z) < RANGE) { inRange = true; if (Math.hypot(e.x - p.x, e.z - p.z) < 12 && p.kegs > 0 && chance(dt * 1.5)) ctl.altHit = true; }
      for (const f of g.forts) if (f.alive && Math.hypot(f.x - p.x, f.z - p.z) < RANGE) inRange = true;
      ctl.fire = inRange;
    }

    nextVoyage();
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => 'Voyage ' + g.voyage + ' \u00b7 ' + g.taken + (g.taken === 1 ? ' fort' : ' forts') + ' taken \u00b7 ' + g.sunk + ' sunk'
    };
  }

  AG.games.push({
    id: 'brine', title: 'Brinebound', music: 'brine', volume: 3, bloom: 0.3,
    genre: 'Ship combat adventure',
    tagline: 'Take a sloop into island bays bristling with shore guns. Silence every fort, sink what hunts you, haul in the plunder, then run for the beacon.',
    accent: '#3fd0e0', accent2: '#ffd166',
    controls: [['Sail', 'stick'], ['Fire cannon', 'A'], ['Drop keg', 'B']],
    tips: 'Red rings show where enemy shot will land. Keep moving and they miss.',
    create
  });
})();
