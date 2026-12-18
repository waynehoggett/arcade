'use strict';
/* Prism Drop: a falling-gem puzzler. Pairs of gems drop into a six-wide well. Four or more of one colour
   touching shatter, whatever was resting on them falls, and anything that lines up on the way down is a chain.
   Slag rises from the floor on a clock and only breaks when gems shatter beside it. */
(function () {
  const { clamp, rand, randi, chance, TAU, damp } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;

  const COLS = 6, VIS = 12, HID = 2, ROWS = VIS + HID, N = COLS * ROWS, CELL = 78;   // two unseen rows sit above the rim
  const WW = COLS * CELL, WH = VIS * CELL, WX = (W - WW) / 2, WY = 118;
  const SLAG = 6, PER_LEVEL = 16, SPAWN_X = 2, SPAWN_Y = HID + 1;
  const LOCK_T = 0.5, SHATTER_T = 0.36, RISE_T = 0.26, GRAV = 5200, BASE_SPEED = 0.9;
  const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];                                       // where the second gem sits: up, right, down, left
  const COL = ['', '#ff4d6d', '#ffc93d', '#3dffa0', '#4db0ff', '#c58bff', '#8b93ad'];
  const C = { frame: '#5c9dff', warm: '#ff9de6', warn: '#ff8a3d', danger: '#ff4d6d', slag: '#8b93ad' };
  const MULT = ['x1', 'x4', 'x9', 'x16', 'x25'];
  const cx = x => WX + x * CELL + CELL / 2, cy = y => WY + (y - HID) * CELL + CELL / 2;
  const slagEvery = level => Math.max(3, 20 * Math.pow(0.87, level - 1));      // seconds between rises

  /* ---------- shapes: every colour has its own cut, so the well reads without relying on colour ---------- */
  const R = 33, SP = 100, SS = 2;
  function rrect(c, x, y, w, h, r) {
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function cutPath(c, k, r) {
    c.beginPath();
    if (k === 1) c.arc(0, 0, r * 0.96, 0, TAU);                                                        // orb
    else if (k === 2) { c.moveTo(0, -r * 0.98); c.lineTo(r * 1.05, r * 0.84); c.lineTo(-r * 1.05, r * 0.84); c.closePath(); }   // trillion
    else if (k === 3) rrect(c, -r * 0.87, -r * 0.87, r * 1.74, r * 1.74, r * 0.2);                     // square
    else if (k === 4) { c.moveTo(0, -r * 1.08); c.lineTo(r * 1.02, 0); c.lineTo(0, r * 1.08); c.lineTo(-r * 1.02, 0); c.closePath(); }   // lozenge
    else if (k === 5) { c.moveTo(-r * 0.62, -r * 0.88); c.lineTo(r * 0.62, -r * 0.88); c.lineTo(r * 1.06, -r * 0.12); c.lineTo(0, r * 1.02); c.lineTo(-r * 1.06, -r * 0.12); c.closePath(); }   // brilliant
    else rrect(c, -r * 0.93, -r * 0.93, r * 1.86, r * 1.86, r * 0.14);                                 // slag block
  }
  function facetPath(c, k, r) {
    c.beginPath();
    if (k === 1) c.arc(0, 0, r * 0.52, 0, TAU);
    else if (k === 2) { c.moveTo(-r * 0.52, -r * 0.07); c.lineTo(r * 0.52, -r * 0.07); c.lineTo(0, r * 0.84); c.closePath(); }
    else if (k === 3) {
      const s = r * 0.87, q = r * 0.4;
      c.rect(-q, -q, q * 2, q * 2);
      c.moveTo(-q, -q); c.lineTo(-s + 4, -s + 4); c.moveTo(q, -q); c.lineTo(s - 4, -s + 4);
      c.moveTo(q, q); c.lineTo(s - 4, s - 4); c.moveTo(-q, q); c.lineTo(-s + 4, s - 4);
    } else if (k === 4) { c.moveTo(-r * 1.02, 0); c.lineTo(r * 1.02, 0); c.moveTo(0, -r * 1.08); c.lineTo(0, r * 1.08); }
    else if (k === 5) {
      c.moveTo(-r * 1.06, -r * 0.12); c.lineTo(r * 1.06, -r * 0.12);
      c.moveTo(-r * 0.62, -r * 0.88); c.lineTo(-r * 0.36, -r * 0.12); c.lineTo(0, -r * 0.88); c.lineTo(r * 0.36, -r * 0.12); c.lineTo(r * 0.62, -r * 0.88);
      c.moveTo(-r * 0.36, -r * 0.12); c.lineTo(0, r * 1.02); c.lineTo(r * 0.36, -r * 0.12);
    } else {
      c.moveTo(-r * 0.6, r * 0.2); c.lineTo(-r * 0.1, -r * 0.6); c.moveTo(-r * 0.2, r * 0.62); c.lineTo(r * 0.6, -r * 0.5); c.moveTo(r * 0.3, r * 0.62); c.lineTo(r * 0.64, r * 0.18);
    }
  }
  let sprites = null, back = null, near = null, warnStrip = null, dangerStrip = null;
  function buildSprites() {
    sprites = [null];
    for (let k = 1; k <= 6; k++) {
      const col = COL[k];
      const gem = gfx.layer(SP * SS, SP * SS, (c) => {
        c.scale(SS, SS); c.translate(SP / 2, SP / 2);
        c.lineJoin = 'round'; c.lineCap = 'round';
        cutPath(c, k, R);
        if (k === SLAG) {
          c.fillStyle = '#171a28'; c.fill();
          c.strokeStyle = '#3b4055'; c.lineWidth = 5; facetPath(c, k, R); c.stroke();
          c.fillStyle = '#5d6480';
          for (const [x, y] of [[-21, -21], [21, -21], [21, 21], [-21, 21]]) { c.beginPath(); c.arc(x, y, 3.2, 0, TAU); c.fill(); }
          cutPath(c, k, R); c.strokeStyle = col; c.lineWidth = 4; c.stroke();
          return;
        }
        c.fillStyle = '#0b0818'; c.fill();
        c.save(); c.clip();
        c.globalAlpha = 0.6; c.fillStyle = col; c.fillRect(-SP / 2, -SP / 2, SP, SP);
        const sh = c.createLinearGradient(-R, -R, R, R);
        sh.addColorStop(0, 'rgba(255,255,255,0.4)'); sh.addColorStop(0.45, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(4,2,14,0.55)');
        c.globalAlpha = 1; c.fillStyle = sh; c.fillRect(-SP / 2, -SP / 2, SP, SP);
        c.restore();
        facetPath(c, k, R); c.strokeStyle = 'rgba(255,255,255,0.72)'; c.lineWidth = 2.6; c.stroke();
        if (k === 1) { c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, R * 0.2, 0, TAU); c.fill(); }
        cutPath(c, k, R); gfx.neon(c, col, 5);
      });
      const white = gfx.layer(SP * SS, SP * SS, (c) => { c.scale(SS, SS); c.translate(SP / 2, SP / 2); cutPath(c, k, R + 2); c.fillStyle = '#fff'; c.fill(); });
      sprites.push({ gem, white });
    }
  }
  function drawGem(c, k, x, y, sx, sy) { c.drawImage(sprites[k].gem, x - SP * sx / 2, y - SP * sy / 2, SP * sx, SP * sy); }

  /* ---------- backdrop: a crystal cavern in two drifting layers with a slow aurora between them ---------- */
  function shard(c, x, y, len, wid, ang, fill, edge, a) {
    c.save(); c.translate(x, y); c.rotate(ang);
    c.beginPath(); c.moveTo(-wid / 2, 0); c.lineTo(-wid / 2, -len * 0.74); c.lineTo(0, -len); c.lineTo(wid / 2, -len * 0.74); c.lineTo(wid / 2, 0); c.closePath();
    c.globalAlpha = 1; c.fillStyle = fill; c.fill();
    c.globalAlpha = a; c.strokeStyle = edge; c.lineWidth = 2; c.lineJoin = 'round'; c.stroke();
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -len); c.lineTo(wid / 2, -len * 0.74); c.lineTo(wid / 2, 0); c.closePath();
    c.globalAlpha = a * 0.2; c.fillStyle = edge; c.fill();
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -len); c.globalAlpha = a * 0.6; c.stroke();
    c.restore();
  }
  function cluster(c, seed, x, y, size, roof, fill, edge, a) {
    const r = AG.u.rng(seed), n = 3 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const ang = (r() - 0.5) * 1.05 + (roof ? Math.PI : 0);
      shard(c, x + (r() - 0.5) * size * 0.5, y, size * (0.42 + r() * 0.58), size * (0.11 + r() * 0.1), ang, fill, edge, a);
    }
  }
  function buildBackdrop() {
    const r = AG.u.rng(4177);
    // every cluster is drawn three times, a layer-width apart, so the layers tile as they drift
    const tiled = (h, y0, count, roofCount, lo, hi, fill, edges, a, under) => gfx.layer(W, h, (c) => {
      if (under) under(c);
      for (let i = 0; i < count + roofCount; i++) {
        const roof = i >= count, x = r() * W, size = (lo + r() * (hi - lo)) * (roof ? 0.72 : 1), seed = Math.floor(r() * 1e6), edge = edges[i % edges.length];
        for (let k = -1; k <= 1; k++) cluster(c, seed, x + k * W, roof ? y0 - 12 : y0 + H + 12, size, roof, fill, edge, a);
      }
    });
    back = tiled(H + 120, 60, 9, 7, 180, 380, '#100d36', ['#4a52c8'], 0.38, (c) => {
      const s = c.createLinearGradient(0, 0, 0, H + 120);
      s.addColorStop(0, '#05041a'); s.addColorStop(0.55, '#0d0b36'); s.addColorStop(1, '#081a36');
      c.fillStyle = s; c.fillRect(0, 0, W, H + 120);
      for (let i = 0; i < 130; i++) { c.globalAlpha = 0.1 + r() * 0.4; c.fillStyle = r() < 0.3 ? C.warm : '#bcd0ff'; const z = 1.5 + r() * 2; c.fillRect(r() * (W - 4), r() * (H + 120), z, z); }
    });
    near = tiled(H, 0, 5, 4, 300, 520, '#0a0824', [C.frame, COL[5], COL[3], C.warm], 0.42);
    const strip = (col, up) => gfx.layer(WW, 150, (c, w, h) => {
      const s = c.createLinearGradient(0, up ? h : 0, 0, up ? 0 : h);
      s.addColorStop(0, col); s.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = s; c.fillRect(0, 0, w, h);
    });
    warnStrip = strip(C.warn, true); dangerStrip = strip(C.danger, false);
  }
  const MOTES = [];
  { const r = AG.u.rng(977); for (let i = 0; i < 34; i++) MOTES.push({ x: r() * W, y: r() * H, z: 0.3 + r() * 0.7, ph: r() * TAU, col: r() < 0.5 ? '#bcd0ff' : COL[1 + Math.floor(r() * 5)] }); }
  function aurora(c, t) {
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.lineJoin = 'round';
    for (let k = 0; k < 2; k++) {
      c.beginPath();
      for (let x = -80; x <= W + 80; x += 80) {
        const y = (k ? 268 : 178) + Math.sin(x * 0.0042 + t * (k ? 0.21 : 0.16) + k * 2) * 46 + Math.sin(x * 0.011 - t * 0.33 + k) * 20;
        if (x === -80) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.strokeStyle = k ? COL[5] : COL[3];
      c.globalAlpha = 0.03; c.lineWidth = 130; c.stroke();
      c.globalAlpha = 0.05; c.lineWidth = 56; c.stroke();
      c.globalAlpha = 0.1; c.lineWidth = 5; c.stroke();
    }
    c.restore();
  }

  /* ---------- board rules, on a plain array of kinds so the attract-mode player can think ahead with them ---------- */
  const stack = new Int16Array(N), grp = new Int16Array(N), seen = new Uint8Array(N);
  const found = { gems: 0, groups: 0, slag: 0, pot: 0 };
  /* marks every gem in a group of four or more (1) and the slag touching them (2); sizes, if given, gets each gem's group size */
  function findMatches(b, mark, sizes) {
    seen.fill(0); mark.fill(0);
    found.gems = found.groups = found.slag = found.pot = 0;
    for (let i = 0; i < N; i++) {
      const k = b[i];
      if (!k || k === SLAG || seen[i]) continue;
      let n = 0, sp = 0;
      stack[sp++] = i; seen[i] = 1;
      while (sp) {
        const j = stack[--sp], x = j % COLS;
        grp[n++] = j;
        if (x > 0 && !seen[j - 1] && b[j - 1] === k) { seen[j - 1] = 1; stack[sp++] = j - 1; }
        if (x < COLS - 1 && !seen[j + 1] && b[j + 1] === k) { seen[j + 1] = 1; stack[sp++] = j + 1; }
        if (j >= COLS && !seen[j - COLS] && b[j - COLS] === k) { seen[j - COLS] = 1; stack[sp++] = j - COLS; }
        if (j < N - COLS && !seen[j + COLS] && b[j + COLS] === k) { seen[j + COLS] = 1; stack[sp++] = j + COLS; }
      }
      if (sizes) for (let q = 0; q < n; q++) sizes[grp[q]] = n;
      if (n >= 4) { found.groups++; found.gems += n; for (let q = 0; q < n; q++) mark[grp[q]] = 1; }
      else if (n === 3) found.pot += 12; else if (n === 2) found.pot += 4;
    }
    if (found.gems) for (let i = 0; i < N; i++) {
      if (b[i] !== SLAG) continue;
      const x = i % COLS;
      if ((x > 0 && mark[i - 1] === 1) || (x < COLS - 1 && mark[i + 1] === 1) || (i >= COLS && mark[i - COLS] === 1) || (i < N - COLS && mark[i + COLS] === 1)) { mark[i] = 2; found.slag++; }
    }
    return found.gems;
  }
  const topOf = (b, x) => { let y = ROWS - 1; while (y >= 0 && b[y * COLS + x]) y--; return y; };   // lowest empty row of a settled column
  function simFall(b) {
    for (let x = 0; x < COLS; x++) {
      let w = ROWS - 1;
      for (let y = ROWS - 1; y >= 0; y--) { const k = b[y * COLS + x]; if (k) { if (w !== y) { b[w * COLS + x] = k; b[y * COLS + x] = 0; } w--; } }
    }
  }
  function simPlace(b, x, o, ka, kb) {
    const sx = x + DX[o];
    if (sx < 0 || sx >= COLS) return false;
    if (o === 0 || o === 2) {
      const y = topOf(b, x);
      if (y < 1) return false;
      b[y * COLS + x] = o === 0 ? ka : kb; b[(y - 1) * COLS + x] = o === 0 ? kb : ka;
    } else {
      const y1 = topOf(b, x), y2 = topOf(b, sx);
      if (y1 < 0 || y2 < 0) return false;
      b[y1 * COLS + x] = ka; b[y2 * COLS + sx] = kb;
    }
    return true;
  }
  const simMark = new Uint8Array(N);
  /* plays out every shatter and fall; the return is what the clears were worth. found.pot then describes the settled board */
  function simResolve(b) {
    let chain = 0, val = 0;
    while (findMatches(b, simMark)) {
      chain++;
      val += (found.gems * 10 + found.slag * 16) * (chain > 1 ? chain * 2.4 : 1);
      for (let i = 0; i < N; i++) if (simMark[i]) b[i] = 0;
      simFall(b);
    }
    return val;
  }
  function boardValue(b) {
    let v = found.pot, maxH = 0;
    for (let x = 0; x < COLS; x++) {
      const h = ROWS - 1 - topOf(b, x);
      if (h > VIS || (x === SPAWN_X && h >= VIS - 1)) return -1e5 - h;      // that would end the game
      v -= h * h * (x === SPAWN_X ? 1.3 : 0.7);
      if (h > maxH) maxH = h;
    }
    if (maxH > 8) v -= (maxH - 8) * 45;
    for (let i = HID * COLS; i < N; i++) if (b[i] === SLAG) v -= 3;
    return v;
  }

  /* ---------- sounds this game adds to the shared set ---------- */
  const tone = o => AG.audio.tone(o), noise = o => AG.audio.noise(o);
  const ARP = [0, 4, 7, 12];
  const snd = {
    rotate(dir) { tone({ type: 'triangle', f: dir > 0 ? 540 : 780, f2: dir > 0 ? 810 : 500, dur: 0.06, vol: 0.12 }); },
    blocked() { tone({ type: 'square', f: 150, dur: 0.05, vol: 0.07 }); },
    lock() { noise({ f: 900, f2: 180, dur: 0.09, vol: 0.2 }); tone({ type: 'sine', f: 150, f2: 62, dur: 0.12, vol: 0.26 }); },
    slam() { noise({ f: 1800, f2: 140, dur: 0.16, vol: 0.26 }); tone({ type: 'sine', f: 190, f2: 46, dur: 0.2, vol: 0.34 }); },
    land() { tone({ type: 'sine', f: 230, f2: 110, dur: 0.06, vol: 0.12 }); },
    /* glass breaking over a little arpeggio that climbs a whole tone with every step of a chain */
    shatter(n) {
      const s = Math.min(n - 1, 9) * 2;
      noise({ type: 'highpass', f: 2400 + n * 500, dur: 0.22, vol: 0.15 });
      for (let i = 0; i < 4; i++) tone({ type: 'triangle', f: 523 * Math.pow(2, (s + ARP[i]) / 12), dur: 0.14, vol: 0.15, delay: i * 0.045 });
      if (n >= 2) tone({ type: 'square', f: 262 * Math.pow(2, s / 12), f2: 524 * Math.pow(2, s / 12), dur: 0.24, vol: 0.07 });
    },
    slagBreak() { noise({ type: 'bandpass', f: 700, f2: 240, q: 1.2, dur: 0.2, vol: 0.2 }); },
    rise() { noise({ f: 420, f2: 90, dur: 0.42, vol: 0.34 }); tone({ type: 'sawtooth', f: 62, f2: 112, dur: 0.36, vol: 0.2 }); },
    fall(i) { tone({ type: 'sawtooth', f: 330 * Math.pow(2, -i / 6), f2: 300 * Math.pow(2, -i / 6), dur: 0.12, vol: 0.1 }); }
  };

  function create() {
    if (!sprites) { buildSprites(); buildBackdrop(); }
    const parts = new AG.Particles(700), banner = new AG.Banner();
    const grid = new Array(N).fill(null);                     // settled gems: { k, oy, vy, sq, ph, die }
    const kinds = new Int8Array(N), mark = new Uint8Array(N), gsz = new Uint8Array(N);
    const pc = { id: 0, live: false, x: SPAWN_X, y: SPAWN_Y, o: 0, a: 1, b: 1, fy: 0, lockT: 0, resets: 0, vx: SPAWN_X, vy: SPAWN_Y, ang: 0 };
    const g = {
      score: 0, over: false, level: 1, gems: 0, pieces: 0, colours: 4, speed: BASE_SPEED,
      chain: 0, lastChain: 0, bestChain: 0, phase: 'spawn', phaseT: 0, wait: 0.7, t: 0,
      slagT: 20, slagMax: 20, gap: randi(0, COLS - 1), rose: false, warned: false, spilled: false, riseOff: 0, maxH: 0, levelT: 9,
      grid, piece: pc, next: [], dim: { cols: COLS, rows: ROWS, hid: HID, slag: SLAG }
    };
    const inp = { dir: 0, rep: 0, up: false };
    const cfx = { n: 0, pts: '', t: 9, x: 0, y: 0, col: '#fff' };   // the call-out over a shatter: points, and CHAIN xN from the second step
    const note = { str: '', sub: '', t: 9 };                    // quiet notices at the top of the well

    const roll = () => randi(1, g.colours);
    const newGem = k => ({ k, oy: 0, vy: 0, sq: 0, ph: rand(TAU), die: 0 });
    const free = (x, y) => x >= 0 && x < COLS && y >= -1 && y < ROWS && (y < 0 || !grid[y * COLS + x]);
    const canFall = () => free(pc.x, pc.y + 1) && free(pc.x + DX[pc.o], pc.y + DY[pc.o] + 1);
    const colTop = x => { let y = ROWS - 1; while (y >= 0 && grid[y * COLS + x]) y--; return y; };
    for (let i = 0; i < 2; i++) g.next.push({ a: roll(), b: roll() });

    /* ---- the falling pair ---- */
    function spawn() {
      if (grid[SPAWN_Y * COLS + SPAWN_X] || grid[(SPAWN_Y - 1) * COLS + SPAWN_X]) return die();
      const n = g.next.shift();
      pc.id++; pc.live = true; pc.x = SPAWN_X; pc.y = SPAWN_Y; pc.o = 0; pc.a = n.a; pc.b = n.b;
      pc.fy = 0; pc.lockT = 0; pc.resets = 0; pc.vx = pc.x; pc.vy = pc.y - 0.6; pc.ang = 0;
      n.a = roll(); n.b = roll(); g.next.push(n);
      g.phase = 'fall'; g.rose = false;
    }
    function touched() { if (pc.lockT > 0 && pc.resets < 8) { pc.lockT = 0; pc.resets++; } if (!canFall()) pc.fy = 0; }
    function shift(dir) {
      if (!free(pc.x + dir, pc.y) || !free(pc.x + DX[pc.o] + dir, pc.y + DY[pc.o])) return false;
      pc.x += dir; touched(); sfx.tick(980);
      return true;
    }
    /* where a quarter turn would leave the pair, with kicks off walls, floor and neighbours; null if it cannot turn */
    const rot = { x: 0, y: 0, o: 0 };
    function rotCalc(x, y, o, dir) {
      let no = (o + dir + 4) % 4, nx = x, ny = y;
      if (!free(nx + DX[no], ny + DY[no])) {
        nx -= DX[no]; ny -= DY[no];
        if (ny < 0 || !free(nx, ny)) {
          if (o !== 0 && o !== 2) return null;
          no = (o + 2) % 4; nx = x; ny = y;                 // upright in a one-wide shaft: flip end over end instead
          if (!free(nx + DX[no], ny + DY[no])) { ny -= DY[no]; if (ny < 0 || !free(nx, ny)) return null; }
        }
      }
      rot.x = nx; rot.y = ny; rot.o = no;
      return rot;
    }
    function rotate(dir) {
      const r = rotCalc(pc.x, pc.y, pc.o, dir);
      if (!r) { snd.blocked(); return; }
      if (r.y !== pc.y) pc.fy = 0;
      pc.x = r.x; pc.y = r.y; pc.o = r.o;
      touched(); snd.rotate(dir);
    }
    function put(x, y, k) { if (y < 0) { g.spilled = true; return; } const q = newGem(k); q.sq = 1; grid[y * COLS + x] = q; }
    function lockPiece(hard) {
      put(pc.x, pc.y, pc.a); put(pc.x + DX[pc.o], pc.y + DY[pc.o], pc.b);
      pc.live = false; g.chain = 0; g.pieces++;
      if (hard) { snd.slam(); fx.shake(0.16); AG.input.rumble(0.5, 0.3, 90); } else { snd.lock(); AG.input.rumble(0.15, 0.3, 50); }
      settle();
    }
    function hardDrop() {
      const y0 = pc.y + pc.fy;
      let n = 0;
      while (canFall()) { pc.y++; n++; }
      g.score += n * 2; pc.fy = 0;
      const x1 = cx(pc.x), x2 = cx(pc.x + DX[pc.o]);
      for (let y = y0; y < pc.y; y += 0.5) {
        parts.add({ x: x1 + rand(-20, 20), y: cy(y), vy: -90, color: COL[pc.a], kind: 'dot', life: 0.28, size: 4, drag: 1 });
        if (x2 !== x1) parts.add({ x: x2 + rand(-20, 20), y: cy(y), vy: -90, color: COL[pc.b], kind: 'dot', life: 0.28, size: 4, drag: 1 });
      }
      lockPiece(true);
    }

    /* ---- gravity, shattering, chains ---- */
    function settle() {
      for (let x = 0; x < COLS; x++) {
        let w = ROWS - 1;
        for (let y = ROWS - 1; y >= 0; y--) {
          const q = grid[y * COLS + x];
          if (!q) continue;
          if (w !== y) { grid[w * COLS + x] = q; grid[y * COLS + x] = null; if (q.oy === 0) q.vy = 260; q.oy -= (w - y) * CELL; q.sq = 0; }
          w--;
        }
      }
      gsz.fill(0);                                           // group sizes are stale until the board is still again
      g.phase = 'settle'; g.wait = 0.07;
    }
    function stepGems(dt) {
      let moving = false, landed = false;
      for (let i = 0; i < N; i++) {
        const q = grid[i];
        if (!q) continue;
        if (q.sq > 0) q.sq = Math.max(0, q.sq - dt * 4.5);
        if (q.oy < 0) {
          q.vy += GRAV * dt; q.oy += q.vy * dt;
          if (q.oy >= 0) { q.oy = 0; q.vy = 0; q.sq = 1; landed = true; } else moving = true;
        }
      }
      if (landed) snd.land();
      return moving;
    }
    function checkMatches() {
      for (let i = 0; i < N; i++) kinds[i] = grid[i] ? grid[i].k : 0;
      if (!findMatches(kinds, mark)) return endTurn();
      const n = ++g.chain;
      if (n > g.bestChain) g.bestChain = n;
      let sx = 0, sy = 0, lead = 0, top = 0;
      for (let i = N - 1; i >= 0; i--) if (mark[i]) { grid[i].die = mark[i]; if (mark[i] === 1) { sx += cx(i % COLS); sy += cy((i / COLS) | 0); lead = grid[i].k; top = cy((i / COLS) | 0); } }
      sx /= found.gems; sy = clamp(sy / found.gems, WY + 90, WY + WH - 60);
      const pts = 10 * g.level * (found.gems + Math.max(0, found.gems - 4) + found.slag) * n * n * (found.groups > 1 ? 1.5 : 1);
      g.score += pts;
      cfx.n = n; cfx.pts = '+' + AG.u.fmt(pts); cfx.t = 0; cfx.col = COL[lead];
      cfx.x = n > 1 ? W / 2 : clamp(sx, WX + 80, WX + WW - 80); cfx.y = clamp(top - (n > 1 ? 122 : 62), WY + 70, WY + WH - 240);
      if (n > 1) {
        g.slagT = Math.min(g.slagMax, g.slagT + 2.5);        // a chain buys time against the slag
        if (g.slagT > 2) g.warned = false;
        fx.flash(COL[lead], 0.07 + 0.04 * Math.min(n, 6));
        if (n > 2) fx.hitstop(0.04);
      }
      snd.shatter(n); if (found.slag) snd.slagBreak();
      fx.shake(Math.min(0.7, 0.08 + 0.1 * n));
      AG.input.rumble(Math.min(1, 0.2 + 0.16 * n), Math.min(1, 0.4 + 0.12 * n), 110 + 40 * Math.min(n, 6));
      g.phase = 'shatter'; g.phaseT = 0;
    }
    function shatter() {
      let n = 0;
      for (let i = 0; i < N; i++) {
        const q = grid[i];
        if (!q || !q.die) continue;
        const x = cx(i % COLS), y = cy((i / COLS) | 0), col = COL[q.k];
        if (q.k === SLAG) parts.burst(x, y, col, 8, 380, { life: 0.5, size: 5, kind: 'dot', g: 1400 });
        else {
          n++;
          parts.burst(x, y, col, 10, 560, { life: 0.5, size: 5, colors: [col, '#fff', col] });
          parts.ring(x, y, col, 62, 0.32, 5);
        }
        grid[i] = null;
      }
      g.gems += n;
      const lv = 1 + Math.floor(g.gems / PER_LEVEL);
      if (lv > g.level) {
        g.level = lv; g.levelT = 0;
        g.speed = Math.min(15, BASE_SPEED * Math.pow(1.24, lv - 1));
        note.str = 'LEVEL ' + lv; note.sub = 'FASTER'; note.t = 0;
        if (lv >= 5 && g.colours < 5) { g.colours = 5; note.sub = 'A FIFTH GEM JOINS'; }
        sfx.power(); fx.flash(C.frame, 0.16);
      }
      settle();
    }
    function refreshGroups() {
      gsz.fill(0); g.maxH = 0;
      for (let i = 0; i < N; i++) kinds[i] = grid[i] ? grid[i].k : 0;
      findMatches(kinds, mark, gsz);
      for (let x = 0; x < COLS; x++) g.maxH = Math.max(g.maxH, ROWS - 1 - colTop(x));
    }
    function endTurn() {
      refreshGroups();
      if (g.spilled) return die();
      for (let i = 0; i < HID * COLS; i++) if (grid[i]) return die();
      if (g.chain > 0 && !g.rose && g.maxH === 0) {
        const bonus = 1000 * g.level;
        g.score += bonus; note.str = 'WELL CLEARED'; note.sub = '+' + AG.u.fmt(bonus); note.t = 0; sfx.extra();
      }
      if (g.slagT <= 0 && !g.rose) return rise();
      g.lastChain = g.chain;
      g.phase = 'spawn'; g.wait = 0.14;
    }
    function rise() {
      g.rose = true;
      for (let i = 0; i < N - COLS; i++) grid[i] = grid[i + COLS];
      for (let x = 0; x < COLS; x++) grid[N - COLS + x] = x === g.gap ? null : newGem(SLAG);
      g.gap = (g.gap + randi(1, COLS - 1)) % COLS;
      g.slagMax = slagEvery(g.level); g.slagT = g.slagMax; g.warned = false;
      gsz.fill(0); g.riseOff = CELL; g.phase = 'rise'; g.phaseT = 0;
      snd.rise(); fx.shake(0.3); AG.input.rumble(0.6, 0.2, 260);
      for (let i = 0; i < 16; i++) parts.add({ x: WX + rand(WW), y: WY + WH - 6, vx: rand(-60, 60), vy: -rand(120, 420), color: C.warn, life: rand(0.3, 0.6), size: 4, drag: 2 });
    }
    function die() {
      g.phase = 'dying'; g.phaseT = 0; pc.live = false;
      sfx.bigBoom(); fx.shake(0.8); fx.flash(C.danger, 0.3); AG.input.rumble(1, 1, 500);
      for (let i = 0; i < 5; i++) snd.fall(i);
      banner.show('WELL FULL', 'Level ' + g.level + ' \u00b7 ' + g.gems + ' gems', C.danger, 2.4);
      if (!AG.demo) AG.audio.music.rate = 1;
    }

    function slagClock(dt) {
      if (g.slagT <= 0) return;
      const before = g.slagT;
      g.slagT = Math.max(0, g.slagT - dt);
      if (g.slagT < 2) {
        if (!g.warned) { g.warned = true; sfx.alarm(); }
        else if (Math.floor(before * 2) !== Math.floor(g.slagT * 2)) sfx.tick(520);
      }
    }

    function update(dt, ctl) {
      g.t += dt; g.phaseT += dt; g.levelT += dt; cfx.t += dt; note.t += dt;
      parts.update(dt); banner.update(dt);
      const moving = stepGems(dt);
      // a fresh push up is the hard drop; holding it does nothing more
      const ax = Math.abs(ctl.mx);
      let upHit = false;
      if (ctl.my > -0.35) inp.up = false;
      else if (ctl.my < -0.7 && ax < 0.5 && !inp.up) { inp.up = true; upHit = true; }

      if (g.phase === 'fall') {
        slagClock(dt);
        const dir = ax > 0.5 ? (ctl.mx > 0 ? 1 : -1) : ax < 0.3 ? 0 : inp.dir;
        if (dir !== inp.dir) { inp.dir = dir; inp.rep = 0.17; if (dir) shift(dir); }
        else if (dir) { inp.rep -= dt; while (inp.rep <= 0) { inp.rep += 0.055; if (!shift(dir)) { inp.rep = 0.055; break; } } }
        if (ctl.fireHit) rotate(1);
        if (ctl.altHit) rotate(-1);
        if (upHit) hardDrop();
        else {
          const soft = ctl.my > 0.55;
          if (canFall()) {
            pc.fy += (soft ? Math.max(g.speed, 24) : g.speed) * dt;
            while (pc.fy >= 1) {
              pc.y++; pc.fy -= 1; if (soft) g.score += 1;
              if (!canFall()) { pc.fy = 0; break; }
            }
          } else {
            pc.fy = 0; pc.lockT += dt * (soft ? 6 : 1);
            if (pc.lockT >= LOCK_T) lockPiece(false);
          }
        }
        // the drawn pair eases after the real one
        pc.vx = damp(pc.vx, pc.x, 38, dt); pc.vy = damp(pc.vy, pc.y + pc.fy, 46, dt);
        let d = (pc.o * Math.PI / 2 - pc.ang) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU;
        pc.ang += d * (1 - Math.exp(-30 * dt));
      } else if (g.phase === 'spawn') {
        slagClock(dt);
        if ((g.wait -= dt) <= 0) spawn();
      } else if (g.phase === 'settle') {
        if (!moving && (g.wait -= dt) <= 0) checkMatches();
      } else if (g.phase === 'shatter') {
        if (g.phaseT >= SHATTER_T) shatter();
      } else if (g.phase === 'rise') {
        const k = clamp(g.phaseT / RISE_T, 0, 1);
        g.riseOff = CELL * (1 - k * k * (3 - 2 * k));
        if (k >= 1) { g.riseOff = 0; settle(); }
      } else if (g.phase === 'dying') {
        if (g.phaseT > 2.4) g.over = true;
      }
      if (!AG.demo && g.phase !== 'dying') AG.audio.music.rate = g.maxH >= 9 ? 1.12 : 1;
    }

    /* ---------- drawing ---------- */
    function outlined(c, str, x, y, size, color, font) {
      c.font = (font === 'display' ? '800 ' : '700 ') + size + 'px ' + (font === 'display' ? gfx.FONT_DISPLAY : gfx.FONT_UI);
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.strokeStyle = 'rgba(5,3,15,0.9)'; c.lineWidth = Math.max(6, size * 0.2); c.strokeText(str, x, y);
      c.fillStyle = color; c.fillText(str, x, y);
    }
    function chamfer(c, x, y, w, h, k) {
      c.beginPath(); c.moveTo(x + k, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h - k); c.lineTo(x + w - k, y + h); c.lineTo(x, y + h); c.lineTo(x, y + k); c.closePath();
    }
    function panel(c, x, y, w, h, title, col) {
      chamfer(c, x, y, w, h, 20);
      c.fillStyle = 'rgba(7,5,20,0.82)'; c.fill();
      c.globalAlpha = 0.9; gfx.neon(c, col, 3); c.globalAlpha = 1;
      gfx.text(c, title, x + 28, y + 40, 26, col, 'left', 'ui', 700);
    }
    function bar(c, x, y, w, h, frac, col) {
      c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(x, y, w, h);
      c.fillStyle = col; c.fillRect(x, y, w * clamp(frac, 0, 1), h);
      c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x, y, w * clamp(frac, 0, 1), h * 0.3);
    }

    function drawLinks(c, dying) {
      if (dying) return;
      c.lineCap = 'butt';
      for (let k = 1; k <= 5; k++) {
        let any = false;
        c.beginPath();
        for (let i = HID * COLS; i < N; i++) {
          const q = grid[i];
          if (!q || q.k !== k || q.oy !== 0 || q.die) continue;
          const x = i % COLS, px = cx(x), py = cy((i / COLS) | 0);
          if (x < COLS - 1) { const r = grid[i + 1]; if (r && r.k === k && r.oy === 0 && !r.die) { c.moveTo(px, py); c.lineTo(px + CELL, py); any = true; } }
          if (i < N - COLS) { const d = grid[i + COLS]; if (d && d.k === k && d.oy === 0 && !d.die) { c.moveTo(px, py); c.lineTo(px, py + CELL); any = true; } }
        }
        if (!any) continue;
        c.strokeStyle = COL[k];
        c.globalAlpha = 0.5; c.lineWidth = 34; c.stroke();
        c.globalAlpha = 0.5; c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke();
      }
      c.globalAlpha = 1;
    }
    function drawGems(c, dying) {
      const t = g.t;
      for (let i = 0; i < N; i++) {
        const q = grid[i];
        if (!q) continue;
        const x = i % COLS, y = (i / COLS) | 0;
        let px = cx(x), py = cy(y) + q.oy, sx = 1, sy = 1, white = 0;
        if (dying) {
          // the stack goes dull from the top, then the floor gives way
          const dullAt = (y - HID) * 0.05, td = g.phaseT - 0.85 - (ROWS - 1 - y) * 0.035;
          if (td > 0) py += 1700 * td * td;
          if (py > WY + WH + CELL) continue;
          const k = g.phaseT - dullAt;
          c.globalAlpha = k > 0 ? 0.36 : 1; white = k > 0 && k < 0.12 ? 0.4 : 0;
        } else if (q.die) {
          const k = g.phaseT / SHATTER_T, s = 1 + 0.16 * Math.sin(k * Math.PI);
          sx = sy = s; white = 0.34 * Math.abs(Math.sin(k * 14));
          if (q.k === SLAG) { px += Math.sin(t * 90 + i) * 3; white *= 0.5; }
        } else {
          if (q.k !== SLAG) { const hot = gsz[i] === 3 && q.oy === 0; sx = sy = 1 + (hot ? 0.045 : 0.02) * Math.sin(t * (hot ? 7 : 2.6) + q.ph); }
          if (q.sq > 0) { const a = Math.sin(q.sq * Math.PI) * 0.17; sx *= 1 + a; sy *= 1 - a; py += a * CELL * 0.5; }
        }
        if (py < WY - CELL) { c.globalAlpha = 1; continue; }
        if (q.k !== SLAG && !dying) gfx.glow(c, px, py, 64, COL[q.k], 0.2 + 0.07 * Math.sin(t * 2.6 + q.ph));
        drawGem(c, q.k, px, py, sx, sy);
        if (white > 0) { c.globalAlpha = white; c.drawImage(sprites[q.k].white, px - SP * sx / 2, py - SP * sy / 2, SP * sx, SP * sy); }
        c.globalAlpha = 1;
      }
    }
    function drawPiece(c) {
      // where each gem will come to rest once the pair lets go
      const sx = pc.x + DX[pc.o], sy = pc.y + DY[pc.o];
      let ga, gb;
      if (pc.o === 0) { ga = colTop(pc.x); gb = ga - 1; } else if (pc.o === 2) { gb = colTop(pc.x); ga = gb - 1; } else { ga = colTop(pc.x); gb = colTop(sx); }
      c.fillStyle = 'rgba(255,255,255,0.045)';
      c.fillRect(WX + Math.min(pc.x, sx) * CELL, WY, (Math.abs(sx - pc.x) + 1) * CELL, WH);
      c.lineJoin = 'round'; c.lineWidth = 4;
      for (let i = 0; i < 2; i++) {
        const gx = i ? sx : pc.x, gy = i ? gb : ga, k = i ? pc.b : pc.a;
        if (gy <= (i ? sy : pc.y)) continue;
        c.save(); c.translate(cx(gx), cy(gy));
        cutPath(c, k, R - 3);
        c.globalAlpha = 0.16; c.fillStyle = COL[k]; c.fill();
        c.globalAlpha = 0.85; c.strokeStyle = COL[k]; c.setLineDash([9, 7]); c.lineDashOffset = -g.t * 26; c.stroke();
        c.setLineDash([]); c.globalAlpha = 0.6; c.fillStyle = COL[k]; c.beginPath(); c.arc(0, 0, 5, 0, TAU); c.fill();
        c.restore();
      }
      const px = WX + pc.vx * CELL + CELL / 2, py = WY + (pc.vy - HID) * CELL + CELL / 2;
      const qx = px + Math.sin(pc.ang) * CELL, qy = py - Math.cos(pc.ang) * CELL;
      const sq = pc.lockT > 0 ? 1 + 0.05 * Math.sin(g.t * 30) : 1;
      gfx.glow(c, px, py, 78, COL[pc.a], 0.34); gfx.glow(c, qx, qy, 78, COL[pc.b], 0.34);
      drawGem(c, pc.b, qx, qy, 1.03, 1.03);
      drawGem(c, pc.a, px, py, 1.03 * sq, 1.03 / sq);
      c.globalAlpha = 0.55; c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.arc(px, py, R + 9, 0, TAU); c.stroke(); c.globalAlpha = 1;
    }

    function drawWell(c) {
      const t = g.t, dying = g.phase === 'dying';
      const pending = g.slagT < 2, pulse = 0.5 + 0.5 * Math.sin(t * 11);
      c.fillStyle = 'rgba(6,4,18,0.9)'; c.fillRect(WX - 10, WY - 10, WW + 20, WH + 20);
      c.fillStyle = 'rgba(120,150,255,0.035)';
      for (let x = 0; x < COLS; x += 2) c.fillRect(WX + x * CELL, WY, CELL, WH);
      c.fillStyle = 'rgba(255,255,255,0.05)';
      for (let y = 1; y < VIS; y++) c.fillRect(WX, WY + y * CELL - 1, WW, 2);

      c.save(); c.beginPath(); c.rect(WX, WY, WW, WH); c.clip();
      if (g.maxH >= 9 && !dying) { c.globalAlpha = 0.16 + 0.2 * pulse; c.drawImage(dangerStrip, WX, WY); c.globalAlpha = 1; }
      if (pending && !dying) { c.globalAlpha = 0.22 + 0.3 * pulse; c.drawImage(warnStrip, WX, WY + WH - 150); c.globalAlpha = 1; }
      c.translate(0, g.riseOff);
      drawLinks(c, dying);
      drawGems(c, dying);
      if (pc.live && g.phase === 'fall') drawPiece(c);
      c.restore();

      // the slag about to come up: arrows under every column but the gap
      if (pending && !dying && g.phase !== 'rise') {
        const lift = (t * 2.2 % 1) * 12;
        c.beginPath();
        for (let x = 0; x < COLS; x++) {
          if (x === g.gap) continue;
          const px = cx(x), py = WY + WH - 16 - lift;
          c.moveTo(px - 20, py + 10); c.lineTo(px, py - 8); c.lineTo(px + 20, py + 10);
        }
        c.globalAlpha = 0.55 + 0.45 * pulse; gfx.neon(c, C.warn, 6); c.globalAlpha = 1;
      }
      // cabinet frame
      const col = dying ? C.danger : pending && pulse > 0.5 ? C.warn : C.frame;
      c.globalAlpha = 0.4; c.strokeStyle = col; c.lineWidth = 2; c.strokeRect(WX - 16, WY - 16, WW + 32, WH + 32); c.globalAlpha = 1;
      c.beginPath(); c.rect(WX - 7, WY - 7, WW + 14, WH + 14); gfx.neon(c, col, 6);
      c.fillStyle = col;
      for (let i = 0; i < 4; i++) c.fillRect((i & 1 ? WX + WW + 16 : WX - 16) - 5, (i & 2 ? WY + WH + 16 : WY - 16) - 5, 10, 10);
      if (g.maxH >= 9 && !dying) { c.globalAlpha = 0.5 + 0.5 * pulse; c.beginPath(); c.moveTo(WX - 7, WY - 7); c.lineTo(WX + WW + 7, WY - 7); gfx.neon(c, C.danger, 7); c.globalAlpha = 1; }
      gfx.glow(c, W / 2, WY + WH + 10, 420, col, 0.16);
    }

    function drawPanels(c) {
      const t = g.t, LX = WX - 60 - 420, RX = WX + WW + 60, PW = 420;
      // level
      panel(c, LX, 150, PW, 300, 'LEVEL', C.frame);
      const pop = 1 + Math.max(0, 0.4 - g.levelT) * 0.6;
      gfx.text(c, String(g.level), LX + 28, 272, 118 * pop, g.levelT < 0.6 ? C.frame : '#fff', 'left', 'display');
      gfx.text(c, g.colours + ' COLOURS', LX + PW - 28, 252, 26, '#fff', 'right', 'ui', 700);
      c.globalAlpha = 0.75; gfx.text(c, 'SPEED x' + (g.speed / BASE_SPEED).toFixed(1), LX + PW - 28, 292, 26, C.frame, 'right', 'ui', 700); c.globalAlpha = 1;
      const into = g.gems % PER_LEVEL;
      bar(c, LX + 28, 360, PW - 56, 16, into / PER_LEVEL, C.frame);
      c.globalAlpha = 0.8; gfx.text(c, 'NEXT LEVEL IN ' + (PER_LEVEL - into) + ' GEMS', LX + 28, 408, 24, '#fff', 'left', 'ui', 500); c.globalAlpha = 1;
      // totals
      panel(c, LX, 480, PW, 170, 'GEMS SHATTERED', C.frame);
      gfx.text(c, AG.u.fmt(g.gems), LX + 28, 590, 68, '#fff', 'left', 'display');
      panel(c, LX, 680, PW, 170, 'BEST CHAIN', C.frame);
      gfx.text(c, 'x' + g.bestChain, LX + 28, 790, 68, g.bestChain > 1 ? C.warm : '#fff', 'left', 'display');
      // which cuts are in play
      panel(c, LX, 880, PW, 178, 'MATCH 4 OR MORE', C.frame);
      for (let k = 1; k <= g.colours; k++) drawGem(c, k, LX + 54 + (k - 1) * 66, 972, 0.62, 0.62);
      c.globalAlpha = 0.8; gfx.text(c, '\u2193 FASTER \u00b7 \u2191 DROP AT ONCE', LX + 28, 1026, 24, '#fff', 'left', 'ui', 500); c.globalAlpha = 1;

      // next two pairs
      panel(c, RX, 150, PW, 400, 'NEXT', C.frame);
      const n0 = g.next[0], n1 = g.next[1], bob = Math.sin(t * 2.2) * 4;
      gfx.glow(c, RX + 140, 372 + bob, 170, COL[n0.a], 0.2);
      drawGem(c, n0.b, RX + 140, 325 + bob, 1.22, 1.22); drawGem(c, n0.a, RX + 140, 419 + bob, 1.22, 1.22);
      c.globalAlpha = 0.6; gfx.text(c, 'THEN', RX + 320, 292, 24, '#fff', 'center', 'ui', 700); c.globalAlpha = 1;
      drawGem(c, n1.b, RX + 320, 351, 0.76, 0.76); drawGem(c, n1.a, RX + 320, 411, 0.76, 0.76);
      c.globalAlpha = 0.5; c.strokeStyle = C.frame; c.lineWidth = 2; c.beginPath(); c.moveTo(RX + 240, 270); c.lineTo(RX + 240, 474); c.stroke(); c.globalAlpha = 1;

      // slag clock, with the row that is coming
      const warn = g.slagT < 2, blink = warn && Math.sin(t * 11) > 0, scol = warn ? (blink ? C.warn : '#ffd9c2') : C.slag;
      panel(c, RX, 580, PW, 230, warn ? 'SLAG RISING' : 'SLAG RISE', scol);
      gfx.text(c, g.slagT <= 0 ? 'NOW' : Math.ceil(g.slagT) + 's', RX + PW - 28, 622, 44, warn ? scol : '#fff', 'right', 'display');
      bar(c, RX + 28, 664, PW - 56, 16, 1 - g.slagT / g.slagMax, warn ? C.warn : C.slag);
      for (let x = 0; x < COLS; x++) {
        const bx = RX + 52 + x * 54, by = 706;
        if (x === g.gap) { c.globalAlpha = 0.6; c.strokeStyle = '#fff'; c.lineWidth = 2; c.setLineDash([6, 6]); c.strokeRect(bx + 1, by + 1, 44, 44); c.setLineDash([]); c.globalAlpha = 1; }
        else { c.fillStyle = '#23273a'; c.fillRect(bx, by, 46, 46); c.strokeStyle = warn ? scol : C.slag; c.lineWidth = 3; c.strokeRect(bx + 1.5, by + 1.5, 43, 43); }
      }
      c.globalAlpha = 0.8; gfx.text(c, 'INCOMING ROW', RX + 28, 782, 24, '#fff', 'left', 'ui', 500); c.globalAlpha = 1;

      // chain ladder: lights up a rung for every step
      panel(c, RX, 840, PW, 218, 'CHAIN BONUS', C.frame);
      const live = g.phase === 'settle' || g.phase === 'shatter' || g.phase === 'rise', lit = live ? g.chain : g.lastChain;
      for (let i = 0; i < 5; i++) {
        const bx = RX + 28 + i * 74, on = i < lit;
        c.globalAlpha = on ? (live ? 1 : 0.55) : 0.3;
        c.fillStyle = on ? C.warm : 'rgba(255,255,255,0.14)'; c.fillRect(bx, 906, 66, 58);
        gfx.text(c, MULT[i], bx + 33, 936, 26, on ? '#12071c' : '#fff', 'center', 'ui', 700);
      }
      c.globalAlpha = 0.8; gfx.text(c, lit > 5 ? 'CHAIN x' + lit + ' \u00b7 BONUS x' + lit * lit : 'CHAINS PUSH THE SLAG BACK', RX + 28, 1010, 24, lit > 5 ? C.warm : '#fff', 'left', 'ui', 500); c.globalAlpha = 1;
    }

    function draw(c) {
      const t = g.t;
      let ox = -60 - (t * 5) % W;
      for (let k = 0; k < 3; k++) c.drawImage(back, ox + k * W, -60);
      aurora(c, t);
      ox = -60 - (t * 13) % W;
      for (let k = 0; k < 3; k++) c.drawImage(near, ox + k * W, 0);
      for (const m of MOTES) {
        const y = H - ((m.y + t * 26 * m.z) % (H + 40)), x = m.x + Math.sin(t * 0.7 + m.ph) * 26;
        c.globalAlpha = (0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.7 + m.ph))) * m.z; c.fillStyle = m.col;
        c.fillRect(x, y, 2 + m.z * 3, 2 + m.z * 3);
      }
      c.globalAlpha = 1;

      drawWell(c);
      if (!AG.demo) drawPanels(c);
      parts.draw(c);
      if (cfx.t < 1.1) {
        // what the last shatter was worth, with the chain count over it
        const k = cfx.t, a = clamp((1.1 - k) * 4, 0, 1), pop = 1 + Math.max(0, 0.16 - k) * 3, y = cfx.y - k * 40;
        if (cfx.n > 1) {
          const s = Math.min(76, 50 + cfx.n * 5) * pop;
          c.globalAlpha = a * 0.3; gfx.text(c, 'CHAIN x' + cfx.n, cfx.x, y + 8, s, cfx.col, 'center', 'display');
          c.globalAlpha = a; outlined(c, 'CHAIN x' + cfx.n, cfx.x, y, s, '#fff', 'display');
        }
        c.globalAlpha = a; outlined(c, cfx.pts, cfx.x, y + (cfx.n > 1 ? 64 : 0), 40 * pop, cfx.n > 1 ? cfx.col : '#fff', 'ui');
        c.globalAlpha = 1;
      }
      if (AG.demo) return;
      if (note.t < 1.4) {
        const a = clamp(Math.min(note.t * 6, (1.4 - note.t) * 3), 0, 1);
        c.globalAlpha = a;
        outlined(c, note.str, W / 2, WY + 52, 46, '#fff', 'display');
        outlined(c, note.sub, W / 2, WY + 100, 28, C.frame, 'ui');
        c.globalAlpha = 1;
      }
      AG.hud(c, {
        score: g.score, best: AG.scores.get('prism'), lives: 0, label: 'LEVEL ' + g.level,
        sub: g.slagT <= 0 ? 'SLAG RISING' : 'SLAG IN ' + Math.ceil(g.slagT) + 's', accent: g.slagT < 2 ? C.warn : C.frame
      });
      banner.draw(c);
    }

    /* ---------- attract-mode player: try every column and turn for this pair and the next, play each one out,
       keep the best, then steer there with the same taps a person would use ---------- */
    const b0 = new Int8Array(N), b1 = new Int8Array(N), b2 = new Int8Array(N);
    const bot = { id: -1, tx: SPAWN_X, to: 0, think: 0, act: 0, hard: false, px: -1, po: 0 };
    /* can the pair get to this column and turn from where it is now? turn first, then slide */
    function reach(x, o) {
      let px = pc.x, py = pc.y, po = pc.o;
      for (let i = 0; i < 4 && po !== o; i++) {
        const r = rotCalc(px, py, po, (o - po + 4) % 4 === 3 ? -1 : 1);
        if (!r) return false;
        px = r.x; py = r.y; po = r.o;
      }
      if (po !== o) return false;
      while (px !== x) {
        const s = x > px ? 1 : -1;
        if (!free(px + s, py) || !free(px + s + DX[po], py + DY[po])) return false;
        px += s;
      }
      return true;
    }
    function plan() {
      for (let i = 0; i < N; i++) b0[i] = grid[i] ? grid[i].k : 0;
      const nx = g.next[0];
      let best = -1e9;
      bot.tx = pc.x; bot.to = pc.o;
      for (let o = 0; o < 4; o++) {
        if (pc.a === pc.b && o > 1) continue;                 // a matched pair lands the same either way up
        for (let x = 0; x < COLS; x++) {
          if (x + DX[o] < 0 || x + DX[o] >= COLS || !reach(x, o)) continue;
          b1.set(b0);
          if (!simPlace(b1, x, o, pc.a, pc.b)) continue;
          let v = simResolve(b1);
          const here = boardValue(b1);
          let ahead = -1e9;
          if (here > -1e4) for (let o2 = 0; o2 < 4; o2++) {
            if (nx.a === nx.b && o2 > 1) continue;
            for (let x2 = 0; x2 < COLS; x2++) {
              b2.set(b1);
              if (!simPlace(b2, x2, o2, nx.a, nx.b)) continue;
              const s = simResolve(b2), e = s + boardValue(b2);
              if (e > ahead) ahead = e;
            }
          }
          v += ahead > -1e9 ? here * 0.3 + ahead * 0.7 : here;
          v += rand(2 + g.speed * 6);                       // the faster it falls, the less sure the choice
          if (v > best) { best = v; bot.tx = x; bot.to = o; }
        }
      }
    }
    function ai(ctl, dt) {
      dt = dt || 1 / 60;
      ctl.mx = 0; ctl.my = 0; ctl.fire = false; ctl.alt = false; ctl.fireHit = false; ctl.altHit = false;
      if (g.phase !== 'fall') return;
      if (bot.id !== pc.id) {
        bot.id = pc.id; plan();
        bot.think = rand(0.4, 0.72); bot.act = 0; bot.px = -1; bot.hard = chance(0.3);
      }
      if ((bot.think -= dt) > 0) return;
      if ((bot.act -= dt) > 0) return;                        // stick back to centre between taps
      if (bot.px >= 0) {
        if (bot.px === pc.x && bot.po === pc.o) plan();       // the last tap did nothing: boxed in, think again from here
        bot.px = -1;
      }
      if (pc.o === bot.to && pc.x === bot.tx) { ctl.my = bot.hard ? -1 : 1; return; }   // lined up: let it go
      bot.px = pc.x; bot.po = pc.o;
      if (pc.o !== bot.to) {
        if ((bot.to - pc.o + 4) % 4 === 3) ctl.altHit = true; else ctl.fireHit = true;
        bot.act = 0.16;
      } else {
        ctl.mx = bot.tx > pc.x ? 1 : -1;
        bot.act = 0.14;
      }
    }

    banner.show('PRISM DROP', 'Match four or more of a colour', C.frame, 2);
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => 'Level ' + g.level + ' \u00b7 ' + g.gems + ' gems \u00b7 best chain x' + g.bestChain
    };
  }

  AG.games.push({
    id: 'prism', title: 'Prism Drop', music: 'prism', volume: 2,
    genre: 'Falling-gem puzzler',
    tagline: 'Drop pairs of gems into the well and bring four of a colour together to shatter them. Set up chains before the slag rising from below fills the well.',
    accent: '#5c9dff', accent2: '#ff9de6',
    controls: [['Move', 'stick'], ['Rotate', 'A'], ['Rotate back', 'B']],
    tips: 'Flick the stick up to drop a pair at once. Every chain pushes the next slag rise back.',
    create
  });
})();
