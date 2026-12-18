'use strict';
/* Beatline: a block-sweep puzzler. Two-by-two blocks in two colours fall into a wide well and their halves
   drop apart. Any two-by-two of one colour fuses into a square. A line crosses the well in time, two bars a
   pass, and clears every square whose leading edge it meets. Its own ideas: flare cells that burn their row
   and column, a surge meter that doubles two passes, and echo passes that come back the other way. */
(function () {
  const { clamp, rand, randi, chance, TAU, damp, fmt } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;

  const COLS = 16, VIS = 10, HID = 2, ROWS = VIS + HID, N = COLS * ROWS, CELL = 74;   // two entry rows sit above the rim
  const WW = COLS * CELL, WH = VIS * CELL, WX = (W - WW) / 2, WY = 270;
  const SPAWN_X = 7, BPM = 120, BEATS = 8;                   // one pass of the line is two bars
  const PER_LEVEL = 10, SURGE_MAX = 16, SURGE_PASSES = 2, ECHO_EVERY = 4, ECHO_LEVEL = 3, FLARE_LEVEL = 2, FLARE_ODDS = 0.17;
  const LOCK_T = 0.45, GRAV = 5200, BASE_SPEED = 0.9, MAX_SPEED = 14, SOFT_SPEED = 24;
  const SQUARE_PTS = 40, STREAK_STEP = 0.1, STREAK_CAP = 10, BURN_PTS = 10, EMPTY_PTS = 1000;
  const DANGER = '#ff4d6d', GOLD = '#ffd23d';
  const passMult = n => (n < 4 ? 1 : Math.min(5, 1 + (n >> 2)));       // 4 squares x2, 8 x3, 12 x4, 16 x5
  const levelSpeed = lv => Math.min(MAX_SPEED, BASE_SPEED * Math.pow(1.2, lv - 1));

  /* Each set is two colours, the line's own colour, a backdrop and a tempo. Colour one is always a solid tile
     with a dark mark, colour two a hollow tile with a bright mark, and every set has its own pair of marks. */
  const PAL = [
    { name: 'NEON DUSK', a: '#ff4fa3', b: '#35e0ff', line: '#fff27a', ga: 0, gb: 1, bg: ['#080420', '#1a0a3c', '#3a1050'], tempo: 1 },
    { name: 'CITRUS VOLT', a: '#ffc93d', b: '#9a7bff', line: '#5cffd0', ga: 2, gb: 3, bg: ['#0a0616', '#1d1034', '#3c2414'], tempo: 1.05 },
    { name: 'REEF SIGNAL', a: '#3dffb0', b: '#ff7a55', line: '#e6a8ff', ga: 4, gb: 5, bg: ['#021018', '#062a3c', '#0c403c'], tempo: 0.95 },
    { name: 'EMBER GLASS', a: '#ff8a3d', b: '#7f9dff', line: '#e8f4ff', ga: 6, gb: 7, bg: ['#120408', '#2e0b14', '#4c1c10'], tempo: 1.1 },
    { name: 'ULTRAVIOLET', a: '#b6ff3d', b: '#c58bff', line: '#ff7ad1', ga: 8, gb: 9, bg: ['#06041a', '#150a3a', '#2a1054'], tempo: 1 },
    { name: 'POLAR ROSE', a: '#ff7fd8', b: '#4d9bff', line: '#b8ff6b', ga: 10, gb: 11, bg: ['#040a1c', '#0a1c40', '#123a56'], tempo: 1.15 }
  ];
  const DEMO_K = 0.64, DEMO_X = 1880 - (WX + WW) * DEMO_K, DEMO_Y = 716 - (WY + WH) * DEMO_K;       // where the attract mode shows the well
  const cx = x => WX + x * CELL + CELL / 2, cy = y => WY + (y - HID) * CELL + CELL / 2;

  function rgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) { const p = rgb(a), q = rgb(b); return 'rgb(' + Math.round(p[0] + (q[0] - p[0]) * t) + ',' + Math.round(p[1] + (q[1] - p[1]) * t) + ',' + Math.round(p[2] + (q[2] - p[2]) * t) + ')'; }
  function fade(h, a) { const p = rgb(h); return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + a + ')'; }
  function rr(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  /* ---------- tiles and backdrops: painted once per set at the screen's own pixel size, so a frame is mostly
     plain one-to-one image copies (a scaled copy costs many times more where the canvas is not accelerated) ---------- */
  let SS = 1, seenScale = 0;                                   // device pixels per world unit the images were made for
  function glyph(c, id, r) {
    c.lineWidth = r * 0.34; c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath();
    if (id === 0) { c.arc(0, 0, r * 0.66, 0, TAU); c.fill(); }                                                             // disc
    else if (id === 1) { c.moveTo(0, -r); c.lineTo(r, 0); c.lineTo(0, r); c.lineTo(-r, 0); c.closePath(); c.stroke(); }      // open diamond
    else if (id === 2) { for (let i = -1; i <= 1; i++) c.rect(-r * 0.86, i * r * 0.6 - r * 0.16, r * 1.72, r * 0.32); c.fill(); }   // three bars
    else if (id === 3) { c.arc(0, 0, r * 0.78, 0, TAU); c.stroke(); }                                                       // ring
    else if (id === 4) { c.moveTo(0, -r * 0.9); c.lineTo(r * 0.96, r * 0.72); c.lineTo(-r * 0.96, r * 0.72); c.closePath(); c.fill(); }   // wedge
    else if (id === 5) { c.moveTo(-r * 0.84, 0); c.lineTo(r * 0.84, 0); c.moveTo(0, -r * 0.84); c.lineTo(0, r * 0.84); c.stroke(); }      // plus
    else if (id === 6) {                                                                                                  // twin chevrons
      c.moveTo(-r * 0.84, -r * 0.08); c.lineTo(0, -r * 0.8); c.lineTo(r * 0.84, -r * 0.08);
      c.moveTo(-r * 0.84, r * 0.74); c.lineTo(0, r * 0.02); c.lineTo(r * 0.84, r * 0.74); c.stroke();
    } else if (id === 7) {                                                                                                // four dots
      for (let i = 0; i < 4; i++) { const x = (i & 1 ? 1 : -1) * r * 0.5, y = (i & 2 ? 1 : -1) * r * 0.5; c.moveTo(x + r * 0.28, y); c.arc(x, y, r * 0.28, 0, TAU); }
      c.fill();
    } else if (id === 8) { c.rect(-r * 0.86, -r * 0.86, r * 1.72, r * 1.72); c.rect(r * 0.4, -r * 0.4, -r * 0.8, r * 0.8); c.fill(); }   // window
    else if (id === 9) { c.moveTo(-r * 0.84, r * 0.14); c.lineTo(r * 0.14, -r * 0.84); c.moveTo(-r * 0.14, r * 0.84); c.lineTo(r * 0.84, -r * 0.14); c.stroke(); }   // slashes
    else if (id === 10) {                                                                                                 // four-point star
      for (let i = 0; i < 8; i++) { const a = i * TAU / 8 - TAU / 4, q = i & 1 ? r * 0.36 : r * 1.02; if (i) c.lineTo(Math.cos(a) * q, Math.sin(a) * q); else c.moveTo(Math.cos(a) * q, Math.sin(a) * q); }
      c.closePath(); c.fill();
    } else { c.arc(0, 0, r * 0.8, 0, TAU); c.stroke(); c.beginPath(); c.arc(0, 0, r * 0.26, 0, TAU); c.fill(); }             // target
  }
  function tile(col, gid, solid, lit) {
    return gfx.layer(Math.ceil(CELL * SS), Math.ceil(CELL * SS), (c) => {
      c.scale(SS, SS);
      const m = 3, s = CELL - m * 2;
      rr(c, m, m, s, s, 12);
      if (solid) {
        const gr = c.createLinearGradient(0, m, 0, m + s);
        gr.addColorStop(0, mix(col, '#ffffff', lit ? 0.45 : 0.28)); gr.addColorStop(0.5, mix(col, '#ffffff', lit ? 0.08 : 0)); gr.addColorStop(1, mix(col, '#05030f', lit ? 0.05 : 0.34));
        c.fillStyle = gr; c.fill();
        c.fillStyle = c.strokeStyle = 'rgba(8,5,22,' + (lit ? 0.95 : 0.84) + ')';
      } else {
        c.fillStyle = mix(col, '#0a0718', lit ? 0.58 : 0.86); c.fill();
        rr(c, m + 2.5, m + 2.5, s - 5, s - 5, 10); c.strokeStyle = lit ? mix(col, '#ffffff', 0.55) : col; c.lineWidth = 5; c.stroke();
        c.fillStyle = c.strokeStyle = lit ? '#ffffff' : col;
      }
      c.save(); c.translate(CELL / 2, CELL / 2); glyph(c, gid, 16.5); c.restore();
      if (lit) { rr(c, m + 1.5, m + 1.5, s - 3, s - 3, 11); c.strokeStyle = '#fff'; c.lineWidth = 3; c.stroke(); }
    });
  }
  function blob(c, x, y, r, col, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, fade(col, a)); g.addColorStop(1, fade(col, 0));
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  /* a backdrop covers the screen, so it is an opaque canvas: copying one is far cheaper than blending one */
  function backdrop(p) {
    const P = PAL[p], r = AG.u.rng(911 + p * 77), w = W / 2, h = H / 2;
    const cv = document.createElement('canvas');
    cv.width = Math.round(W * SS); cv.height = Math.round(H * SS);
    const c = cv.getContext('2d', { alpha: false });
    {
      c.scale(SS * 2, SS * 2);
      const s = c.createLinearGradient(0, 0, 0, h);
      s.addColorStop(0, P.bg[0]); s.addColorStop(0.55, P.bg[1]); s.addColorStop(1, P.bg[2]);
      c.fillStyle = s; c.fillRect(0, 0, w, h);
      blob(c, w * 0.08, h * 0.82, h * 0.75, P.a, 0.22); blob(c, w * 0.94, h * 0.2, h * 0.75, P.b, 0.2);
      c.strokeStyle = c.fillStyle = P.line; c.lineWidth = 1.5; c.lineCap = 'round';
      for (let i = 0; i < 70; i++) { c.globalAlpha = 0.08 + r() * 0.3; const z = 1 + r() * 1.6; c.fillRect(r() * w, r() * h * 0.7, z, z); }
      if (p === 0) {                                // a floor of light running to the horizon
        const hy = h * 0.66;
        for (let i = 0; i < 12; i++) { const y = hy + Math.pow(i / 11, 2.2) * (h - hy); c.globalAlpha = 0.07 + i * 0.012; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
        c.globalAlpha = 0.1;
        for (let i = -14; i <= 14; i++) { c.beginPath(); c.moveTo(w / 2 + i * 14, hy); c.lineTo(w / 2 + i * 150, h); c.stroke(); }
      } else if (p === 1) {                         // slanted shafts
        for (let i = 0; i < 11; i++) { const x = r() * w * 1.2 - w * 0.1, k = 20 + r() * 60; c.globalAlpha = 0.03 + r() * 0.04; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + k, 0); c.lineTo(x + k - h * 0.5, h); c.lineTo(x - h * 0.5, h); c.closePath(); c.fill(); }
      } else if (p === 2) {                         // ripples from two corners
        for (let i = 1; i < 12; i++) { c.globalAlpha = 0.14 - i * 0.009; c.beginPath(); c.arc(w * 0.04, h * 1.02, i * 46, 0, TAU); c.stroke(); c.beginPath(); c.arc(w * 0.98, h * 0.1, i * 38, 0, TAU); c.stroke(); }
      } else if (p === 3) {                         // ridges under a rain of sparks
        for (let k = 0; k < 2; k++) {
          c.globalAlpha = 0.5; c.fillStyle = mix(P.bg[2], '#000000', 0.35 + k * 0.25); c.beginPath(); c.moveTo(0, h);
          for (let x = 0; x <= w; x += 40) c.lineTo(x, h * (0.74 + k * 0.1) - r() * 60);
          c.lineTo(w, h); c.closePath(); c.fill();
        }
        c.fillStyle = P.a;
        for (let i = 0; i < 50; i++) { c.globalAlpha = 0.15 + r() * 0.35; const x = r() * w, y = r() * h; c.fillRect(x, y, 1.5, 3 + r() * 6); }
      } else if (p === 4) {                         // rings round an unseen world
        for (let i = 0; i < 6; i++) { c.globalAlpha = 0.16 - i * 0.02; c.beginPath(); c.ellipse(w * 0.5, h * 1.1, w * (0.5 + i * 0.07), h * (0.5 + i * 0.07), -0.12, Math.PI, TAU); c.stroke(); }
      } else {                                      // curtains of polar light
        for (let i = 0; i < 26; i++) { const x = r() * w, k = 10 + r() * 26, y = h * (0.2 + r() * 0.5); const g = c.createLinearGradient(0, 0, 0, y); g.addColorStop(0, fade(i & 1 ? P.line : P.b, 0.11)); g.addColorStop(1, fade(P.line, 0)); c.globalAlpha = 1; c.fillStyle = g; c.fillRect(x, 0, k, y); }
      }
      c.globalAlpha = 1;
    }
    return cv;
  }
  const skins = [];
  function skin(p) {
    let s = skins[p];
    if (!s) {
      const P = PAL[p], trail = (col, flip) => gfx.layer(96, 2, (c, w, h) => {
        const g = c.createLinearGradient(flip ? w : 0, 0, flip ? 0 : w, 0);
        g.addColorStop(0, fade(col, 0)); g.addColorStop(0.6, fade(col, 0.07)); g.addColorStop(1, fade(col, 0.3));
        c.fillStyle = g; c.fillRect(0, 0, w, h);
      });
      s = skins[p] = {
        base: [null, tile(P.a, P.ga, true, false), tile(P.b, P.gb, false, false)],
        lit: [null, tile(P.a, P.ga, true, true), tile(P.b, P.gb, false, true)],
        bg: null, trail: [trail(P.line, false), trail(P.line, true)]
      };
    }
    if (!s.bg) s.bg = backdrop(p);
    return s;
  }
  /* a backdrop is a screen-sized image: keep only the sets in use and the one coming next */
  function keepBackdrops(a, b, d) { for (let p = 0; p < PAL.length; p++) if (skins[p] && p !== a && p !== b && p !== d) skins[p].bg = null; }
  let whiteTile = null, flareSpr = null, surgeTrail = null;
  /* the empty well is a few flat rectangles, cheaper to fill each frame than to copy as an image */
  function wellFloor(c) {
    c.fillStyle = 'rgba(6,4,18,0.9)'; c.fillRect(WX - 10, WY, WW + 20, WH + 10);
    c.fillStyle = 'rgba(150,170,255,0.035)';
    for (let x = 0; x < COLS; x += 2) c.fillRect(WX + x * CELL, WY, CELL, WH);
    c.fillStyle = 'rgba(255,255,255,0.05)';
    for (let y = 1; y < VIS; y++) c.fillRect(WX, WY + y * CELL - 1, WW, 2);
    for (let x = 1; x < COLS; x++) c.fillRect(WX + x * CELL - 1, WY, 2, WH);
    c.fillStyle = 'rgba(255,255,255,0.4)';
    for (let x = 0; x <= COLS; x += 2) c.fillRect(WX + x * CELL - 1.5, WY + WH + 14, 3, x % 8 === 0 ? 18 : 10);      // one tick a beat
  }
  function buildStatic() {
    whiteTile = gfx.layer(Math.ceil(CELL * SS), Math.ceil(CELL * SS), (c) => { c.scale(SS, SS); rr(c, 2, 2, CELL - 4, CELL - 4, 12); c.fillStyle = '#fff'; c.fill(); });
    flareSpr = gfx.layer(Math.ceil(CELL * SS), Math.ceil(CELL * SS), (c) => {
      c.scale(SS, SS); c.translate(CELL / 2, CELL / 2);
      c.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * TAU / 8, q = i & 1 ? 7 : 31; if (i) c.lineTo(Math.cos(a) * q, Math.sin(a) * q); else c.moveTo(Math.cos(a) * q, Math.sin(a) * q); }
      c.closePath(); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = 'rgba(8,5,22,0.9)'; c.lineWidth = 2.5; c.lineJoin = 'round'; c.stroke();
      c.beginPath(); c.arc(0, 0, 5, 0, TAU); c.fillStyle = 'rgba(8,5,22,0.9)'; c.fill();
    });
    surgeTrail = [0, 1].map(flip => gfx.layer(96, 2, (c, w, h) => {
      const g = c.createLinearGradient(flip ? w : 0, 0, flip ? 0 : w, 0);
      g.addColorStop(0, fade(GOLD, 0)); g.addColorStop(0.5, fade(GOLD, 0.1)); g.addColorStop(1, fade(GOLD, 0.42));
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }));
  }
  const MOTES = [];
  { const r = AG.u.rng(4242); for (let i = 0; i < 24; i++) MOTES.push({ x: r() * W, y: r() * H, z: 0.35 + r() * 0.65, ph: r() * TAU }); }

  /* ---------- sounds this game adds to the shared set ---------- */
  const tone = o => AG.audio.tone(o), noise = o => AG.audio.noise(o);
  const PENT = [0, 2, 4, 7, 9];
  const pitch = n => 392 * Math.pow(2, (PENT[n % 5] + 12 * Math.floor(n / 5)) / 12);
  const snd = {
    rotate(dir) { tone({ type: 'triangle', f: dir > 0 ? 620 : 830, f2: dir > 0 ? 830 : 620, dur: 0.05, vol: 0.11 }); },
    lock() { noise({ f: 800, f2: 160, dur: 0.08, vol: 0.18 }); tone({ type: 'sine', f: 140, f2: 60, dur: 0.11, vol: 0.24 }); },
    slam() { noise({ f: 1700, f2: 130, dur: 0.15, vol: 0.24 }); tone({ type: 'sine', f: 180, f2: 44, dur: 0.19, vol: 0.32 }); },
    land() { tone({ type: 'sine', f: 210, f2: 105, dur: 0.06, vol: 0.1 }); },
    fuse() { tone({ type: 'triangle', f: 784, dur: 0.07, vol: 0.1 }); tone({ type: 'triangle', f: 1175, dur: 0.11, vol: 0.1, delay: 0.05 }); },
    /* every square the line picks up is the next note of a climbing scale */
    grab(n) { const f = pitch(Math.min(n - 1, 12)); tone({ type: 'square', f, dur: 0.1, vol: 0.08 }); tone({ type: 'triangle', f: f * 2, dur: 0.16, vol: 0.09 }); },
    erase(n) {
      const f = pitch(Math.min(n, 12)) / 2;
      noise({ type: 'highpass', f: 2200 + n * 240, dur: 0.18, vol: 0.12 });
      for (let i = 0; i < 3; i++) tone({ type: 'triangle', f: f * Math.pow(2, [0, 7, 12][i] / 12), dur: 0.2, vol: 0.13, delay: i * 0.035 });
    },
    flare() { tone({ type: 'sawtooth', f: 1500, f2: 170, dur: 0.3, vol: 0.13 }); noise({ type: 'bandpass', f: 3200, f2: 600, q: 2, dur: 0.3, vol: 0.16 }); },
    bigPass(m) { for (let i = 0; i <= m + 1; i++) tone({ type: 'square', f: 523 * Math.pow(2, [0, 4, 7, 12, 16, 19, 24][i] / 12), dur: 0.14, vol: 0.11, delay: i * 0.055 }); },
    echo() { noise({ type: 'bandpass', f: 500, f2: 2800, q: 3, dur: 0.32, vol: 0.12 }); tone({ type: 'triangle', f: 880, f2: 440, dur: 0.22, vol: 0.09 }); },
    surge() { tone({ type: 'sawtooth', f: 220, f2: 880, dur: 0.4, vol: 0.12 }); for (let i = 0; i < 4; i++) tone({ type: 'triangle', f: 659 * Math.pow(2, [0, 5, 7, 12][i] / 12), dur: 0.16, vol: 0.13, delay: 0.1 + i * 0.07 }); },
    fall(i) { tone({ type: 'sawtooth', f: 300 * Math.pow(2, -i / 5), f2: 270 * Math.pow(2, -i / 5), dur: 0.14, vol: 0.1, delay: i * 0.11 }); }
  };

  /* the images follow the canvas: if its size settles on a new scale they are painted again */
  function fitScale() {
    const want = clamp(gfx.scale || 1, 0.5, 2), settled = want === seenScale;
    seenScale = want;
    if (whiteTile && (!settled || Math.abs(want - SS) < 0.01)) return;
    SS = want; skins.length = 0; buildStatic();
  }

  function create() {
    fitScale();
    skin(0);
    const parts = new AG.Particles(520), banner = new AG.Banner();
    const grid = new Array(N).fill(null);                       // settled cells: { k, fl, oy, vy, sq, fu, pf, ft, mk }
    const sqList = new Int16Array(N), kill = new Uint8Array(N), caught = [], pops = [], beams = [], calls = [];
    let sqN = 0;
    const pc = { id: 0, live: false, x: SPAWN_X, y: 0, c: [1, 1, 1, 1], fl: -1, fy: 0, hold: 0, lockT: 0, resets: 0, vx: SPAWN_X, vy: 0, ang: 0 };
    const line = { u: 0, dir: 1, j: 0, n: 0, burn: 0, reach: 0, dur: BEATS * 60 / BPM, echo: false, surge: false };
    const g = {
      score: 0, over: false, level: 1, pal: 0, palFrom: 0, palT: 9, levelT: 9, squares: 0, blocks: 0, passes: 0,
      bestPass: 0, streak: 0, bestStreak: 0, surge: 0, surgeLeft: 0, speed: BASE_SPEED, phase: 'play', phaseT: 0, wait: 0.9, t: 0,
      maxH: 0, rev: 0, pre: 2, lastPass: 0, grid, piece: pc, line, next: [], caught, dim: { cols: COLS, rows: ROWS, hid: HID }
    };
    const inp = { dir: 0, rep: 0, up: false, softWait: false };
    const note = { str: '', sub: '', t: 9 };

    /* ---- blocks ---- */
    function roll() {
      const c = [randi(1, 2), randi(1, 2), randi(1, 2), randi(1, 2)];
      if (c[0] === c[2] && c[1] === c[3] && c[0] !== c[1] && chance(0.5)) c[randi(0, 3)] ^= 3;       // fewer pure chequers
      return { c, fl: g.level >= FLARE_LEVEL && chance(FLARE_ODDS) ? randi(0, 3) : -1 };
    }
    for (let i = 0; i < 3; i++) g.next.push(roll());
    const colTop = x => { let y = ROWS - 1; while (y >= 0 && grid[y * COLS + x]) y--; return y; };     // lowest empty row
    const canFall = () => pc.y + 2 < ROWS && !grid[(pc.y + 2) * COLS + pc.x] && !grid[(pc.y + 2) * COLS + pc.x + 1];
    function spawn() {
      for (let i = 0; i < 4; i++) if (grid[(i >> 1) * COLS + SPAWN_X + (i & 1)]) return die();
      const n = g.next.shift();
      pc.id++; pc.live = true; pc.x = SPAWN_X; pc.y = 0; pc.c = n.c; pc.fl = n.fl;
      pc.fy = 0; pc.lockT = 0; pc.resets = 0; pc.vx = pc.x; pc.vy = -0.7; pc.ang = 0;
      pc.hold = Math.max(0.12, 0.42 - g.level * 0.03);          // it hangs a moment before it starts to fall
      g.next.push(roll());
      inp.softWait = true;                                      // a held soft drop does not carry over to the new block
    }
    function touched() { if (pc.lockT > 0 && pc.resets < 8) { pc.lockT = 0; pc.resets++; } if (!canFall()) pc.fy = 0; }
    function shift(dir) {
      const nx = pc.x + dir, col = dir > 0 ? nx + 1 : nx;
      if (nx < 0 || nx > COLS - 2 || grid[pc.y * COLS + col] || grid[(pc.y + 1) * COLS + col]) return false;
      pc.x = nx; touched(); sfx.tick(940);
      return true;
    }
    function rotate(dir) {
      const c = pc.c;
      if (dir > 0) { const t = c[3]; c[3] = c[2]; c[2] = c[1]; c[1] = c[0]; c[0] = t; if (pc.fl >= 0) pc.fl = (pc.fl + 1) % 4; }
      else { const t = c[0]; c[0] = c[1]; c[1] = c[2]; c[2] = c[3]; c[3] = t; if (pc.fl >= 0) pc.fl = (pc.fl + 3) % 4; }
      pc.ang -= dir * Math.PI / 2;
      touched(); snd.rotate(dir);
    }
    function put(x, y, i) { grid[y * COLS + x] = { k: pc.c[i], fl: pc.fl === i, oy: 0, vy: 0, sq: 1, fu: false, pf: false, ft: -9, mk: false }; }
    function lockPiece(hard) {
      put(pc.x, pc.y + 1, 3); put(pc.x + 1, pc.y + 1, 2); put(pc.x, pc.y, 0); put(pc.x + 1, pc.y, 1);
      pc.live = false; g.blocks++; g.wait = 0.14;
      if (hard) { snd.slam(); fx.shake(0.14); AG.input.rumble(0.5, 0.3, 90); } else { snd.lock(); AG.input.rumble(0.15, 0.3, 50); }
      settle();
      if (refuse()) snd.fuse();
    }
    function hardDrop() {
      const y0 = pc.y + pc.fy;
      let n = 0;
      while (canFall()) { pc.y++; n++; }
      g.score += n * 2; pc.fy = 0;
      for (let y = y0; y < pc.y; y += 0.6) for (let i = 0; i < 2; i++) parts.add({ x: cx(pc.x + i) + rand(-24, 24), y: cy(y), vy: -90, color: '#fff', kind: 'dot', life: 0.26, size: 3.5, drag: 1 });
      lockPiece(true);
    }

    /* ---- gravity and fusing ---- */
    function settle() {
      for (let x = 0; x < COLS; x++) {
        let w = ROWS - 1;
        for (let y = ROWS - 1; y >= 0; y--) {
          const q = grid[y * COLS + x];
          if (!q) continue;
          if (w !== y) { grid[w * COLS + x] = q; grid[y * COLS + x] = null; if (q.oy === 0) q.vy = 240; q.oy -= (w - y) * CELL; q.sq = 0; }
          w--;
        }
      }
    }
    /* finds every two-by-two of one colour inside the well; true if a cell fused that was not fused before */
    function refuse() {
      let fresh = false;
      for (let i = 0; i < N; i++) { const q = grid[i]; if (q) { q.pf = q.fu; q.fu = false; } }
      sqN = 0;
      for (let y = HID; y < ROWS - 1; y++) for (let x = 0; x < COLS - 1; x++) {
        const i = y * COLS + x, a = grid[i];
        if (!a) continue;
        const b = grid[i + 1], d = grid[i + COLS], e = grid[i + COLS + 1];
        if (b && d && e && b.k === a.k && d.k === a.k && e.k === a.k) { a.fu = b.fu = d.fu = e.fu = true; sqList[sqN++] = i; }
      }
      for (let i = 0; i < N; i++) { const q = grid[i]; if (q && q.fu && !q.pf) { q.ft = g.t; fresh = true; } }
      g.maxH = 0;
      for (let x = SPAWN_X - 2; x <= SPAWN_X + 3; x++) g.maxH = Math.max(g.maxH, ROWS - 1 - colTop(x));
      return fresh;
    }

    /* ---- the line ----
       u runs 0..16 along the direction of travel. Entering a column, the line takes every square whose leading
       edge is there; once it is clear of the last square it took (or at the wall) they are all erased. */
    function lineEvent(j) {
      if (j < COLS - 1) {
        const x0 = line.dir > 0 ? j : COLS - 2 - j;
        let got = 0;
        for (let y = HID; y < ROWS - 1; y++) {
          const i = y * COLS + x0, a = grid[i];
          if (!a || !a.fu) continue;
          const b = grid[i + 1], d = grid[i + COLS], e = grid[i + COLS + 1];
          if (!(b && d && e && b.k === a.k && d.k === a.k && e.k === a.k)) continue;
          a.mk = b.mk = d.mk = e.mk = true; caught.push(i); got++;
          parts.ring(cx(x0) + CELL / 2, cy(y) + CELL / 2, '#fff', CELL * 1.15, 0.28, 4);
        }
        if (got) { line.n += got; line.reach = j + 2; snd.grab(line.n); }
      }
      if (caught.length && j >= line.reach) erase();
    }
    function fire(i, stack) {
      const k = grid[i].k, x = i % COLS, y = (i / COLS) | 0;
      let n = 0;
      for (let q = 0; q < COLS + ROWS; q++) {
        const m = q < COLS ? y * COLS + q : (q - COLS) * COLS + x, o = grid[m];
        if (!o || o.k !== k || kill[m]) continue;
        kill[m] = 2; n++;
        if (o.fl) stack.push(m);
      }
      beams.push({ x, y, k, t: 0 });
      return n;
    }
    function erase() {
      const nSq = caught.length, P = PAL[g.pal], stack = [];
      let burned = 0, cells = 0, sx = 0, sy = 0;
      kill.fill(0);
      for (let i = 0; i < N; i++) if (grid[i] && grid[i].mk) { kill[i] = 1; if (grid[i].fl) stack.push(i); }
      const flares = stack.length;
      while (stack.length) burned += fire(stack.pop(), stack);
      for (let i = 0; i < N; i++) {
        if (!kill[i]) continue;
        const q = grid[i], x = cx(i % COLS), y = cy((i / COLS) | 0), col = q.k === 1 ? P.a : P.b;
        cells++; sx += x; sy += y;
        pops.push({ x, y, t: 0 });
        parts.burst(x, y, col, kill[i] === 1 ? 4 : 3, 520, { life: 0.5, size: 5, colors: [col, '#fff'] });
        grid[i] = null;
      }
      caught.length = 0;
      g.squares += nSq; line.burn += burned; g.rev++;
      if (g.surgeLeft === 0) g.surge = Math.min(SURGE_MAX, g.surge + nSq);
      settle(); refuse();
      snd.erase(line.n);
      if (flares) { snd.flare(); fx.flash(P.line, 0.14); AG.input.rumble(0.7, 0.7, 220); }
      fx.shake(Math.min(0.5, 0.06 + 0.03 * cells / 4));
      AG.input.rumble(Math.min(1, 0.2 + 0.07 * nSq), Math.min(1, 0.3 + 0.06 * nSq), 100 + 20 * Math.min(nSq, 8));
      let empty = true;
      for (let i = 0; i < N && empty; i++) if (grid[i]) empty = false;
      if (empty) {
        const bonus = EMPTY_PTS * g.level;
        g.score += bonus; say('EMPTY WELL', '+' + fmt(bonus)); sfx.extra();
      }
      const lv = 1 + Math.floor(g.squares / PER_LEVEL);
      if (lv > g.level) {
        g.level = lv; g.levelT = 0; g.speed = levelSpeed(lv);
        g.palFrom = g.pal; g.pal = (lv - 1) % PAL.length; g.palT = 0; g.pre = 1.5;
        skin(g.pal); keepBackdrops(g.pal, g.palFrom, (g.pal + 1) % PAL.length);
        say('LEVEL ' + lv + ' \u00b7 ' + PAL[g.pal].name, lv === FLARE_LEVEL ? 'FLARE CELLS JOIN THE BLOCKS' : lv === ECHO_LEVEL ? 'EVERY FOURTH PASS ECHOES BACK' : 'FASTER');
        sfx.power(); fx.flash(PAL[g.pal].line, 0.16);
      }
    }
    function say(str, sub) { note.str = str; note.sub = sub || ''; note.t = 0; }
    /* what the squares taken in this pass are worth; paid when the line reaches the wall */
    function bank(streak) {
      const n = line.n;
      if (!n) return 0;
      const mult = passMult(n), lv = g.level;
      let pts = lv * (SQUARE_PTS * n * mult + BURN_PTS * line.burn) * (1 + STREAK_STEP * Math.min(streak - 1, STREAK_CAP));
      if (line.surge) pts *= 2;
      pts = Math.round(pts);
      g.score += pts;
      return pts;
    }
    function endPass() {
      const n = line.n;
      g.lastPass = n;
      if (n) {
        g.streak++; if (g.streak > g.bestStreak) g.bestStreak = g.streak;
        if (n > g.bestPass) g.bestPass = n;
        const mult = passMult(n), pts = bank(g.streak);
        calls.push({
          str: '+' + fmt(pts), sub: n + (n === 1 ? ' SQUARE' : ' SQUARES') + (mult > 1 ? ' \u00b7 \u00d7' + mult : '') + (line.surge ? ' \u00b7 SURGE' : ''),
          x: line.dir > 0 ? WX + WW - 190 : WX + 190, y: WY + 110, t: 0, big: mult > 1, col: line.surge ? GOLD : PAL[g.pal].line
        });
        if (mult > 1) { snd.bigPass(mult); fx.flash(PAL[g.pal].line, 0.1 + 0.04 * mult); fx.shake(0.2 + 0.08 * mult); AG.input.rumble(0.6, 0.9, 200 + 40 * mult); }
      } else g.streak = 0;
      if (g.surgeLeft > 0) g.surgeLeft--;
      else if (g.surge >= SURGE_MAX) { g.surgeLeft = SURGE_PASSES; g.surge = 0; say('SURGE', 'THE NEXT ' + SURGE_PASSES + ' PASSES SCORE \u00d72'); snd.surge(); fx.flash(GOLD, 0.2); }
      startPass();
    }
    function startPass() {
      g.passes++;
      line.echo = g.level >= ECHO_LEVEL && g.passes % ECHO_EVERY === 0;
      line.dir = line.echo ? -1 : 1; line.u = 0; line.j = 0; line.n = 0; line.burn = 0; line.reach = 0;
      line.surge = g.surgeLeft > 0;
      line.dur = BEATS * 60 / (BPM * PAL[g.pal].tempo);
      if (line.echo) snd.echo();
    }
    function stepLine(dt) {
      line.u += dt * COLS / line.dur;
      for (;;) {
        while (line.j <= COLS && line.u >= line.j) lineEvent(line.j++);
        if (line.j <= COLS) break;
        const over = line.u - COLS;
        endPass(); line.u = over;
      }
    }
    function die() {
      g.phase = 'dying'; g.phaseT = 0; pc.live = false;
      bank(g.streak + 1); if (line.n > g.bestPass) g.bestPass = line.n;
      sfx.bigBoom(); fx.shake(0.8); fx.flash(DANGER, 0.3); AG.input.rumble(1, 1, 500);
      for (let i = 0; i < 5; i++) snd.fall(i);
      banner.show('JAMMED', 'Level ' + g.level + ' \u00b7 ' + g.squares + ' squares', DANGER, 2.4);
      if (!AG.demo) AG.audio.music.rate = 1;
    }

    function stepCells(dt) {
      let landed = false;
      for (let i = 0; i < N; i++) {
        const q = grid[i];
        if (!q) continue;
        if (q.sq > 0) q.sq = Math.max(0, q.sq - dt * 5);
        if (q.oy < 0) { q.vy += GRAV * dt; q.oy += q.vy * dt; if (q.oy >= 0) { q.oy = 0; q.vy = 0; q.sq = 1; landed = true; } }
      }
      if (landed) snd.land();
      for (let i = pops.length - 1; i >= 0; i--) if ((pops[i].t += dt) > 0.22) pops.splice(i, 1);
      for (let i = beams.length - 1; i >= 0; i--) if ((beams[i].t += dt) > 0.4) beams.splice(i, 1);
      for (let i = calls.length - 1; i >= 0; i--) if ((calls[i].t += dt) > 1.4) calls.splice(i, 1);
    }

    function update(dt, ctl) {
      g.t += dt; g.phaseT += dt; g.palT += dt; g.levelT += dt; note.t += dt;
      parts.update(dt); banner.update(dt);
      stepCells(dt);
      if (g.pre > 0 && (g.pre -= dt) <= 0) skin((g.pal + 1) % PAL.length);     // paint the next set ahead of its level
      // a firm flick up, within about thirty degrees of straight, is the hard drop; holding it does nothing more
      const ax = Math.abs(ctl.mx);
      let upHit = false;
      if (ctl.my > -0.35) inp.up = false;
      else if (ctl.my < -0.7 && ax < -ctl.my * 0.58 && !inp.up) { inp.up = true; upHit = true; }
      if (ctl.my < 0.35) inp.softWait = false;
      if (g.phase === 'dying') { if (g.phaseT > 2.4) g.over = true; return; }

      if (pc.live) {
        const dir = ax > 0.5 ? (ctl.mx > 0 ? 1 : -1) : ax < 0.3 ? 0 : inp.dir;
        if (dir !== inp.dir) { inp.dir = dir; inp.rep = 0.17; if (dir) shift(dir); }
        else if (dir) { inp.rep -= dt; while (inp.rep <= 0) { inp.rep += 0.055; if (!shift(dir)) { inp.rep = 0.055; break; } } }
        if (ctl.fireHit) rotate(1);
        if (ctl.altHit) rotate(-1);
        if (upHit) hardDrop();
        else {
          const soft = ctl.my > 0.55 && !inp.softWait;
          if (pc.hold > 0 && !soft) pc.hold -= dt;
          else if (canFall()) {
            pc.fy += (soft ? Math.max(g.speed, SOFT_SPEED) : g.speed) * dt;
            while (pc.fy >= 1) {
              pc.y++; pc.fy -= 1; if (soft) g.score += 1;
              if (!canFall()) { pc.fy = 0; break; }
            }
          } else {
            pc.fy = 0; pc.lockT += dt * (soft ? 6 : 1);
            if (pc.lockT >= LOCK_T) lockPiece(false);
          }
        }
        pc.vx = damp(pc.vx, pc.x, 38, dt); pc.vy = damp(pc.vy, pc.y + pc.fy, 46, dt);
        pc.ang *= Math.exp(-28 * dt);
      } else {
        inp.dir = 0;
        if ((g.wait -= dt) <= 0) spawn();
      }
      if (g.phase === 'play') stepLine(dt);
      if (!AG.demo && g.phase === 'play') AG.audio.music.rate = PAL[g.pal].tempo;
    }

    /* ---------- drawing ---------- */
    function outlined(c, str, x, y, size, color, font) {
      c.font = (font === 'display' ? '800 ' : '700 ') + size + 'px ' + (font === 'display' ? gfx.FONT_DISPLAY : gfx.FONT_UI);
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.strokeStyle = 'rgba(5,3,15,0.9)'; c.lineWidth = Math.max(6, size * 0.2); c.strokeText(str, x, y);
      c.fillStyle = color; c.fillText(str, x, y);
    }
    function slab(c, x, y, w, h, title, col) {
      c.fillStyle = 'rgba(7,5,20,0.82)'; c.fillRect(x, y, w, h);
      c.fillStyle = col; c.fillRect(x, y, w, 5); c.fillRect(x, y + h - 14, 5, 14); c.fillRect(x + w - 5, y + h - 14, 5, 14);
      c.globalAlpha = 0.3; c.fillRect(x, y + h - 2, w, 2); c.globalAlpha = 1;
      gfx.text(c, title, x + 22, y + 40, 25, col, 'left', 'ui', 700);
    }
    function drawBlock(c, sk, b, x, y, s) {
      for (let i = 0; i < 4; i++) {
        const px = x + ((i === 1 || i === 2) ? 0 : -s), py = y + (i >= 2 ? 0 : -s);
        c.drawImage(sk.base[b.c[i]], px, py, s, s);
        if (b.fl === i) c.drawImage(flareSpr, px, py, s, s);
      }
    }
    function flareAt(c, x, y, s) {
      const k = s * (0.9 + 0.12 * Math.sin(g.t * 7 + x * 0.05));
      c.drawImage(flareSpr, x - k / 2, y - k / 2, k, k);
    }

    function drawCells(c, sk, dying) {
      const t = g.t, P = PAL[g.pal];
      // a slab of colour under every fused square closes the seams between its four cells
      if (!dying) for (let k = 1; k <= 2; k++) {
        let any = false;
        c.beginPath();
        for (let s = 0; s < sqN; s++) {
          const i = sqList[s], a = grid[i];
          if (a.k !== k || a.oy || grid[i + 1].oy || grid[i + COLS].oy || grid[i + COLS + 1].oy) continue;
          c.rect(WX + (i % COLS) * CELL + 6, WY + (((i / COLS) | 0) - HID) * CELL + 6, CELL * 2 - 12, CELL * 2 - 12); any = true;
        }
        if (any) { c.fillStyle = k === 1 ? mix(P.a, '#ffffff', 0.2) : mix(P.b, '#0a0718', 0.3); c.fill(); }
      }
      const pulse = 0.5 + 0.5 * Math.sin(t * 20);
      for (let i = 0; i < N; i++) {
        const q = grid[i];
        if (!q) continue;
        const x = i % COLS, y = (i / COLS) | 0;
        let px = WX + x * CELL, py = WY + (y - HID) * CELL + q.oy, w = CELL, h = CELL;
        if (dying) {
          // the stack dims from the top, then powers down row by row from the floor
          const k = g.phaseT - y * 0.05, off = g.phaseT - 1 - (ROWS - 1 - y) * 0.06;
          if (off > 0.25) continue;
          if (off > 0) { const z = 1 - off / 0.25; px += CELL * (1 - z) / 2; py += CELL * (1 - z) / 2; w = h = CELL * z; }
          c.globalAlpha = k > 0 ? 0.34 : 1;
          c.drawImage(sk.base[q.k], px, py, w, h);
          if (k > 0 && k < 0.1) { c.globalAlpha = 0.5; c.drawImage(whiteTile, px, py, w, h); }
          c.globalAlpha = 1;
          continue;
        }
        if (q.sq > 0) { const a = Math.sin(q.sq * Math.PI) * 0.13; w = CELL * (1 + a); h = CELL * (1 - a); px -= (w - CELL) / 2; py += CELL - h; }
        if (q.mk) { const z = 0.86 + 0.06 * pulse; px += w * (1 - z) / 2; py += h * (1 - z) / 2; w *= z; h *= z; }     // taken by the line: it shivers until the line lets go
        c.drawImage(q.fu ? sk.lit[q.k] : sk.base[q.k], px, py, w, h);
        if (q.fl) flareAt(c, px + w / 2, py + h / 2, CELL);
        if (q.mk) { c.globalAlpha = 0.08 + 0.16 * pulse; c.drawImage(whiteTile, px, py, w, h); c.globalAlpha = 1; }
        else if (q.fu && t - q.ft < 0.3) { c.globalAlpha = (0.3 - (t - q.ft)) * 1.5; c.drawImage(whiteTile, px, py, w, h); c.globalAlpha = 1; }
      }
      if (dying) return;
      // and a bright frame round each one, so squares read at a glance in either colour
      const beat = 1 - ((line.u / 2) % 1);
      for (let k = 1; k <= 2; k++) {
        let any = false;
        c.beginPath();
        for (let s = 0; s < sqN; s++) {
          const i = sqList[s], a = grid[i];
          if (a.k !== k || a.oy || grid[i + 1].oy || grid[i + COLS].oy || grid[i + COLS + 1].oy) continue;
          c.rect(WX + (i % COLS) * CELL + 3, WY + (((i / COLS) | 0) - HID) * CELL + 3, CELL * 2 - 6, CELL * 2 - 6); any = true;
        }
        if (!any) continue;
        c.lineJoin = 'round';
        c.globalAlpha = 0.45 + 0.3 * beat * beat; c.strokeStyle = k === 1 ? P.a : P.b; c.lineWidth = 9; c.stroke();
        c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = 3; c.stroke();
      }
    }
    function drawPiece(c, sk) {
      // where each half will come to rest once the block lets go
      c.fillStyle = 'rgba(255,255,255,0.05)'; c.fillRect(WX + pc.x * CELL, WY, CELL * 2, WH);
      for (let i = 0; i < 2; i++) {
        const x = pc.x + i, top = colTop(x);
        if (top - 1 <= pc.y + 1) continue;
        const px = WX + x * CELL;
        c.globalAlpha = 0.3;
        c.drawImage(sk.base[pc.c[i ? 2 : 3]], px, WY + (top - HID) * CELL, CELL, CELL);
        c.drawImage(sk.base[pc.c[i ? 1 : 0]], px, WY + (top - 1 - HID) * CELL, CELL, CELL);
        c.globalAlpha = 0.75; c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.setLineDash([9, 8]); c.lineDashOffset = -g.t * 24;
        c.strokeRect(px + 4, WY + (top - 1 - HID) * CELL + 4, CELL - 8, CELL * 2 - 8);
        c.setLineDash([]); c.globalAlpha = 1;
      }
      const ox = WX + (pc.vx + 1) * CELL, oy = WY + (pc.vy - HID + 1) * CELL, h = CELL / 2;
      const cs = Math.cos(pc.ang), sn = Math.sin(pc.ang);
      for (let i = 0; i < 4; i++) {
        const dx = (i === 1 || i === 2) ? h : -h, dy = i >= 2 ? h : -h;
        const x = ox + dx * cs - dy * sn, y = oy + dx * sn + dy * cs;
        c.drawImage(sk.base[pc.c[i]], x - h, y - h, CELL, CELL);
        if (pc.fl === i) flareAt(c, x, y, CELL);
      }
      c.save(); c.translate(ox, oy); c.rotate(pc.ang);
      rr(c, -CELL - 3, -CELL - 3, CELL * 2 + 6, CELL * 2 + 6, 15);
      c.globalAlpha = pc.lockT > 0 ? 0.6 + 0.4 * Math.sin(g.t * 30) : 0.85; c.strokeStyle = '#fff'; c.lineWidth = 3; c.stroke();
      c.restore(); c.globalAlpha = 1;
    }
    function drawLine(c, sk, P) {
      const pos = line.dir > 0 ? line.u : COLS - line.u, x = WX + clamp(pos, 0, COLS) * CELL;
      const col = line.surge ? GOLD : P.line, tw = line.surge ? 230 : 170;
      const tr = (line.surge ? surgeTrail : sk.trail)[line.dir > 0 ? 0 : 1];
      c.globalCompositeOperation = 'lighter';
      c.drawImage(tr, line.dir > 0 ? Math.max(WX, x - tw) : x, WY, line.dir > 0 ? Math.min(tw, x - WX) : Math.min(tw, WX + WW - x), WH);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 0.6; c.fillStyle = col; c.fillRect(x - 7, WY - 18, 14, WH + 30);
      if (line.surge) { c.fillRect(x - 15, WY - 18, 4, WH + 30); c.fillRect(x + 11, WY - 18, 4, WH + 30); }
      c.globalAlpha = 1; c.fillStyle = '#fff'; c.fillRect(x - 2.5, WY - 18, 5, WH + 30);
      c.beginPath(); c.moveTo(x - 13, WY - 34); c.lineTo(x + 13, WY - 34); c.lineTo(x, WY - 14); c.closePath(); c.fillStyle = col; c.fill();
      // the count of squares taken this pass rides under the line
      const n = line.n, mult = passMult(n) * (line.surge ? 2 : 1), str = String(n) + (mult > 1 && n ? ' \u00d7' + mult : '');
      const tw2 = str.length > 2 ? 132 : 76, tx = clamp(x, WX + tw2 / 2 - 8, WX + WW - tw2 / 2 + 8), ty = WY + WH + 14;
      rr(c, tx - tw2 / 2, ty, tw2, 46, 12);
      c.fillStyle = 'rgba(9,6,24,0.94)'; c.fill();
      c.strokeStyle = col; c.lineWidth = n ? 5 : 3; c.stroke();
      gfx.text(c, str, tx, ty + 24, n ? 32 : 28, n ? '#fff' : col, 'center', 'ui', 700);
      if (line.echo) { c.beginPath(); c.moveTo(tx - tw2 / 2 - 10, ty + 10); c.lineTo(tx - tw2 / 2 - 28, ty + 23); c.lineTo(tx - tw2 / 2 - 10, ty + 36); c.closePath(); c.fillStyle = col; c.fill(); }
    }
    function drawWell(c, sk, P) {
      const t = g.t, dying = g.phase === 'dying', danger = g.maxH >= VIS - 1 && !dying, pulse = 0.5 + 0.5 * Math.sin(t * 11);
      wellFloor(c);
      // the well breathes with the beat: a faint spectrum behind the cells
      if (!dying) {
        const beat = Math.floor(line.u / 2), ph = 1 - (line.u / 2 - beat), k = ph * ph;
        c.fillStyle = P.line; c.globalAlpha = 0.07;
        for (let x = 0; x < COLS; x++) {
          const r = Math.sin((x + 1) * 12.9898 + (beat + g.passes * 8) * 78.233) * 43758.5453, hh = WH * (0.06 + 0.5 * (r - Math.floor(r)) * k);
          c.fillRect(WX + x * CELL + 5, WY + WH - hh, CELL - 10, hh);
        }
        c.globalAlpha = 1;
      }
      drawCells(c, sk, dying);
      if (pc.live) drawPiece(c, sk);
      for (let i = 0; i < pops.length; i++) {
        const q = pops[i], k = q.t / 0.22, s = CELL * (1 - k * 0.7);
        c.globalAlpha = (1 - k) * 0.6; c.drawImage(whiteTile, q.x - s / 2, q.y - s / 2, s, s);
      }
      c.globalAlpha = 1;
      if (beams.length) {
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < beams.length; i++) {
          const q = beams[i], k = 1 - q.t / 0.4, wd = CELL * (0.2 + 0.7 * k);
          c.globalAlpha = k * 0.75; c.fillStyle = q.k === 1 ? P.a : P.b;
          c.fillRect(WX, cy(q.y) - wd / 2, WW, wd); c.fillRect(cx(q.x) - wd / 2, WY - HID * CELL, wd, WH + HID * CELL);
          c.globalAlpha = k; c.fillStyle = '#fff';
          c.fillRect(WX, cy(q.y) - wd / 8, WW, wd / 4); c.fillRect(cx(q.x) - wd / 8, WY - HID * CELL, wd / 4, WH + HID * CELL);
        }
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      }
      if (!dying) drawLine(c, sk, P);
      // open-topped cabinet: walls and floor, a dashed rim, and the chute the blocks come down
      const col = dying ? DANGER : danger && pulse > 0.5 ? DANGER : P.line;
      c.beginPath(); c.moveTo(WX - 7, WY - 46); c.lineTo(WX - 7, WY + WH + 7); c.lineTo(WX + WW + 7, WY + WH + 7); c.lineTo(WX + WW + 7, WY - 46);
      gfx.neon(c, col, 6);
      c.globalAlpha = danger ? 0.5 + 0.5 * pulse : 0.4; c.strokeStyle = danger ? DANGER : '#fff'; c.lineWidth = danger ? 4 : 2;
      c.setLineDash([14, 12]); c.beginPath(); c.moveTo(WX, WY); c.lineTo(WX + WW, WY); c.stroke(); c.setLineDash([]);
      c.globalAlpha = danger ? 0.5 + 0.5 * pulse : 0.5; c.fillStyle = danger ? DANGER : col;
      for (let i = 0; i < 2; i++) { const x = WX + (SPAWN_X + i * 2) * CELL + (i ? 6 : -10); c.fillRect(x, WY - HID * CELL - 4, 4, 40); c.fillRect(i ? x - 14 : x, WY - HID * CELL - 4, 18, 4); }
      c.globalAlpha = 1;
    }

    function drawPanels(c, sk, P) {
      const LX = 39, RX = 1591, PW = 290, col = P.line;
      // level and set
      slab(c, LX, 122, PW, 268, 'LEVEL', col);
      const pop = 1 + Math.max(0, 0.4 - g.levelT) * 0.5;
      gfx.text(c, String(g.level), LX + 22, 226, 100 * pop, g.levelT < 0.6 ? col : '#fff', 'left', 'display');
      gfx.text(c, P.name, LX + 22, 300, 26, '#fff', 'left', 'ui', 700);
      const into = g.squares % PER_LEVEL;
      c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(LX + 22, 324, PW - 44, 12);
      c.fillStyle = col; c.fillRect(LX + 22, 324, (PW - 44) * into / PER_LEVEL, 12);
      c.globalAlpha = 0.8; gfx.text(c, 'NEXT IN ' + (PER_LEVEL - into) + ' SQUARES', LX + 22, 362, 24, '#fff', 'left', 'ui', 500); c.globalAlpha = 1;
      slab(c, LX, 410, PW, 150, 'SQUARES', col);
      gfx.text(c, fmt(g.squares), LX + 22, 510, 58, '#fff', 'left', 'display');
      slab(c, LX, 580, PW, 150, 'BEST PASS', col);
      gfx.text(c, String(g.bestPass), LX + 22, 680, 58, g.bestPass >= 4 ? col : '#fff', 'left', 'display');
      // what a pass is worth, lit as the line gathers squares
      slab(c, LX, 750, PW, 312, 'PASS BONUS', col);
      const m = passMult(line.n);
      for (let i = 0; i < 4; i++) {
        const y = 824 + i * 42, lit = m === i + 2;
        if (lit) { c.globalAlpha = 0.24; c.fillStyle = col; c.fillRect(LX + 12, y - 19, PW - 24, 38); c.globalAlpha = 1; c.fillRect(LX + 12, y - 19, 5, 38); }
        c.globalAlpha = lit ? 1 : 0.75;
        gfx.text(c, (i + 1) * 4 + '+ SQUARES', LX + 26, y, 25, '#fff', 'left', 'ui', 700);
        gfx.text(c, '\u00d7' + (i + 2), LX + PW - 22, y, lit ? 31 : 27, col, 'right', 'ui', 700);
      }
      c.globalAlpha = 1;
      gfx.text(c, 'STREAK ' + g.streak, LX + 22, 1008, 27, g.streak > 1 ? col : '#fff', 'left', 'ui', 700);
      c.globalAlpha = 0.8; gfx.text(c, 'NEXT PASS +' + Math.round(100 * STREAK_STEP * Math.min(g.streak, STREAK_CAP)) + '%', LX + 22, 1040, 23, '#fff', 'left', 'ui', 500); c.globalAlpha = 1;

      // the next three blocks
      slab(c, RX, 122, PW, 420, 'NEXT', col);
      const bob = Math.sin(g.t * 2.2) * 3;
      drawBlock(c, sk, g.next[0], RX + PW / 2, 262 + bob, 58);
      c.globalAlpha = 0.85; drawBlock(c, sk, g.next[1], RX + PW / 2, 392, 38);
      c.globalAlpha = 0.6; drawBlock(c, sk, g.next[2], RX + PW / 2, 484, 38); c.globalAlpha = 1;
      // surge meter
      const on = g.surgeLeft > 0, scol = on ? GOLD : col, segs = on ? Math.ceil(SURGE_MAX * g.surgeLeft / SURGE_PASSES) : g.surge;
      slab(c, RX, 562, PW, 190, 'SURGE', scol);
      for (let i = 0; i < SURGE_MAX; i++) {
        c.fillStyle = i < segs ? scol : 'rgba(255,255,255,0.14)';
        c.fillRect(RX + 22 + i * 15.5, 626, 12, 28);
      }
      if (on) {
        gfx.text(c, 'SCORING \u00d72', RX + 22, 690, 27, Math.sin(g.t * 9) > 0 ? GOLD : '#fff', 'left', 'ui', 700);
        c.globalAlpha = 0.85; gfx.text(c, g.surgeLeft + (g.surgeLeft === 1 ? ' PASS LEFT' : ' PASSES LEFT'), RX + 22, 722, 23, '#fff', 'left', 'ui', 500);
      } else {
        c.globalAlpha = 0.85; gfx.text(c, 'FILL IT WITH SQUARES:', RX + 22, 690, 23, '#fff', 'left', 'ui', 500);
        gfx.text(c, SURGE_PASSES + ' PASSES SCORE \u00d72', RX + 22, 720, 23, '#fff', 'left', 'ui', 500);
      }
      c.globalAlpha = 1;
      // the line: tempo, and when the next echo comes
      slab(c, RX, 772, PW, 290, 'THE LINE', col);
      gfx.text(c, Math.round(BPM * P.tempo) + '', RX + 22, 858, 52, '#fff', 'left', 'display');
      c.font = '800 52px ' + gfx.FONT_DISPLAY;
      gfx.text(c, 'BPM', RX + 34 + c.measureText(Math.round(BPM * P.tempo) + '').width, 866, 25, col, 'left', 'ui', 700);
      const echoOn = g.level >= ECHO_LEVEL, at = g.passes % ECHO_EVERY;
      for (let i = 0; i < ECHO_EVERY; i++) {
        const x = RX + 22 + i * 62, last = i === ECHO_EVERY - 1, cur = (at + ECHO_EVERY - 1) % ECHO_EVERY === i;
        c.globalAlpha = cur ? 1 : 0.4; c.fillStyle = cur ? col : '#fff'; c.fillRect(x, 908, 52, 10);
        if (last && echoOn) { c.beginPath(); c.moveTo(x + 36, 930); c.lineTo(x + 16, 941); c.lineTo(x + 36, 952); c.closePath(); c.fill(); }
        else { c.beginPath(); c.moveTo(x + 16, 930); c.lineTo(x + 36, 941); c.lineTo(x + 16, 952); c.closePath(); c.fill(); }
      }
      c.globalAlpha = 0.85;
      const left = (ECHO_EVERY - at) % ECHO_EVERY;
      gfx.text(c, !echoOn ? 'ECHO FROM LEVEL ' + ECHO_LEVEL : line.echo ? 'ECHO PASS' : left === 1 ? 'ECHO NEXT PASS' : 'ECHO IN ' + left + ' PASSES', RX + 22, 986, 23, line.echo ? col : '#fff', 'left', 'ui', line.echo ? 700 : 500);
      gfx.text(c, '\u2193 FASTER \u00b7 \u2191 DROP', RX + 22, 1030, 23, '#fff', 'left', 'ui', 500);
      c.globalAlpha = 1;
    }

    function draw(c) {
      fitScale();
      c.imageSmoothingQuality = 'low';                          // the few scaled copies here do not need the bloom pass's filter
      const t = g.t, P = PAL[g.pal], sk = skin(g.pal);
      c.drawImage(sk.bg, 0, 0, W, H);
      if (g.palT < 0.8) { c.globalAlpha = 1 - g.palT / 0.8; c.drawImage(skin(g.palFrom).bg, 0, 0, W, H); c.globalAlpha = 1; }
      c.fillStyle = P.line;
      for (const m of MOTES) {
        const y = H - ((m.y + t * 22 * m.z) % (H + 40)), x = m.x + Math.sin(t * 0.6 + m.ph) * 24;
        c.globalAlpha = (0.2 + 0.3 * (0.5 + 0.5 * Math.sin(t * 1.5 + m.ph))) * m.z;
        c.fillRect(x, y, 2 + m.z * 3, 2 + m.z * 3);
      }
      c.globalAlpha = 1;
      if (AG.demo) {
        // behind the menu the well is drawn smaller, up in the clear corner beside the title and above the game cards
        c.save(); c.translate(DEMO_X, DEMO_Y); c.scale(DEMO_K, DEMO_K);
        drawWell(c, sk, P); parts.draw(c);
        c.restore();
        return;
      }
      drawWell(c, sk, P);
      drawPanels(c, sk, P);
      parts.draw(c);
      for (let i = 0; i < calls.length; i++) {
        const q = calls[i], a = clamp((1.4 - q.t) * 3.5, 0, 1), pop = 1 + Math.max(0, 0.16 - q.t) * 3, y = q.y - q.t * 34;
        c.globalAlpha = a;
        outlined(c, q.str, q.x, y, (q.big ? 58 : 42) * pop, q.big ? q.col : '#fff', 'display');
        outlined(c, q.sub, q.x, y + (q.big ? 54 : 44), 27, q.big ? '#fff' : q.col, 'ui');
      }
      if (note.t < 1.9) {
        const a = clamp(Math.min(note.t * 6, (1.9 - note.t) * 3), 0, 1);
        c.globalAlpha = a;
        outlined(c, note.str, W / 2, WY + WH * 0.36, 50, '#fff', 'display');
        if (note.sub) outlined(c, note.sub, W / 2, WY + WH * 0.36 + 54, 30, P.line, 'ui');
      }
      c.globalAlpha = 1;
      AG.hud(c, {
        score: g.score, best: AG.scores.get('beat'), lives: 0, label: 'LEVEL ' + g.level,
        sub: P.name + ' \u00b7 ' + Math.round(BPM * P.tempo) + ' BPM', accent: line.surge ? GOLD : P.line, mult: line.surge ? 2 : 0
      });
      banner.draw(c);
    }

    /* ---------- attract-mode player: try the block in every column and turn, score the well that would leave,
       then steer there the way a person would: a pause to think, taps or a held stick, then the drop ---------- */
    const b0 = new Int8Array(N), tops = new Int8Array(COLS);
    const bot = { id: -1, rev: -1, tx: SPAWN_X, rot: 0, think: 0, act: 0, hard: true, holdDir: 0, lastX: -1, stuck: 0, tapX: -1, noise: 16, slip: 0.08, slow: 1 };
    g.bot = bot;
    function evalAt(x, c0, c1, c2, c3) {
      const tl = tops[x], tr = tops[x + 1];
      if (tl < 1 || tr < 1) return -1e9;
      const i0 = tl * COLS + x, i1 = tr * COLS + x + 1;
      b0[i0] = c3; b0[i0 - COLS] = c0; b0[i1] = c2; b0[i1 - COLS] = c1;
      let sq = 0, adj = 0, v = 0;
      for (let y = HID; y < ROWS; y++) for (let q = 0; q < COLS; q++) {
        const i = y * COLS + q, k = b0[i];
        if (!k) continue;
        const r = q < COLS - 1 ? b0[i + 1] : 0, d = y < ROWS - 1 ? b0[i + COLS] : 0;
        if (r) adj += r === k ? 1 : -0.7;
        if (d) adj += d === k ? 1 : -0.7;
        if (r === k && d === k && b0[i + COLS + 1] === k) sq++;
      }
      b0[i0] = b0[i0 - COLS] = b0[i1] = b0[i1 - COLS] = 0;
      let prev = -1;
      for (let q = 0; q < COLS; q++) {
        const h = ROWS - 1 - tops[q] + (q === x || q === x + 1 ? 2 : 0), mid = q >= SPAWN_X - 1 && q <= SPAWN_X + 2;
        v -= h * h * (mid ? 0.8 : 0.3);
        if (h > VIS) v -= 300 * (h - VIS);
        if (mid && h >= VIS) v -= 3000;
        if (prev >= 0) v -= Math.abs(h - prev) * 0.5;
        prev = h;
      }
      return v + 24 * sq + 2 * adj;
    }
    function plan() {
      for (let i = 0; i < N; i++) b0[i] = grid[i] ? grid[i].k : 0;
      for (let x = 0; x < COLS; x++) tops[x] = colTop(x);
      const need = pc.y + 1 + Math.ceil(g.speed * 0.5), seen = [];
      let best = -1e9, c = pc.c.slice();
      bot.tx = pc.x; bot.rot = 0;
      for (let r = 0; r < 4; r++) {
        if (r) c = [c[3], c[0], c[1], c[2]];
        const sig = c.join('');
        if (seen.indexOf(sig) >= 0) continue;
        seen.push(sig);
        for (let x = 0; x < COLS - 1; x++) {
          let ok = true;                                        // can it slide there at the height it is at now?
          if (x > pc.x) { for (let q = pc.x + 2; q <= x + 1; q++) if (tops[q] < need) { ok = false; break; } }
          else for (let q = x; q < pc.x; q++) if (tops[q] < need) { ok = false; break; }
          if (!ok) continue;
          const v = evalAt(x, c[0], c[1], c[2], c[3]) + rand(bot.noise) - Math.abs(x - pc.x) * 0.15 - (r ? 0.2 : 0);
          if (v > best) { best = v; bot.tx = x; bot.rot = r === 3 ? -1 : r; }
        }
      }
      if (chance(bot.slip)) bot.tx = clamp(bot.tx + (chance(0.5) ? 1 : -1), 0, COLS - 2);     // now and then it is a column out
    }
    function ai(ctl, dt) {
      dt = dt || 1 / 60;
      ctl.mx = 0; ctl.my = 0; ctl.fire = false; ctl.alt = false; ctl.fireHit = false; ctl.altHit = false;
      if (!pc.live || g.phase !== 'play') { bot.holdDir = 0; return; }
      if (bot.id !== pc.id) {
        bot.id = pc.id; bot.rev = g.rev; plan();
        bot.think = rand(0.45, 0.95) * bot.slow; bot.act = 0; bot.holdDir = 0; bot.tapX = -1; bot.hard = chance(0.7);
      } else if (bot.rev !== g.rev) {                           // the line changed the well under it: look again
        bot.rev = g.rev; plan(); bot.think = Math.max(bot.think, 0.14); bot.holdDir = 0; bot.tapX = -1;
      }
      if ((bot.think -= dt) > 0) return;
      if ((bot.act -= dt) > 0) return;                          // stick back to centre between taps
      if (bot.rot) {
        if (bot.rot > 0) { ctl.fireHit = true; bot.rot--; } else { ctl.altHit = true; bot.rot++; }
        bot.act = rand(0.13, 0.18);
        return;
      }
      const d = bot.tx - pc.x;
      if (d) {
        const s = d > 0 ? 1 : -1;
        if (bot.holdDir === s || Math.abs(d) >= 3) {            // a long way: hold the stick and let it repeat
          if (bot.holdDir !== s) { bot.holdDir = s; bot.lastX = pc.x; bot.stuck = 0; }
          if (pc.x !== bot.lastX) { bot.lastX = pc.x; bot.stuck = 0; }
          else if ((bot.stuck += dt) > 0.45) { plan(); bot.holdDir = 0; bot.act = 0.12; return; }
          ctl.mx = s;
          return;
        }
        if (bot.tapX === pc.x) { bot.tapX = -1; plan(); bot.act = 0.1; return; }     // the last tap did nothing: boxed in
        bot.tapX = pc.x; ctl.mx = s; bot.act = rand(0.13, 0.17);
        return;
      }
      if (bot.holdDir) { bot.holdDir = 0; bot.act = 0.09; return; }
      if (bot.hard) { ctl.my = -1; bot.act = 0.2; } else ctl.my = 1;                 // lined up: let it go
    }

    startPass();
    banner.show('BEATLINE', 'Build squares of one colour before the line arrives', PAL[0].line, 2.2);
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => 'Level ' + g.level + ' \u00b7 ' + g.squares + ' squares \u00b7 best pass ' + g.bestPass
    };
  }

  AG.games.push({
    id: 'beat', title: 'Beatline', music: 'beat', volume: 4,
    genre: 'Block-sweep puzzler',
    tagline: 'Drop two-colour blocks into the well and build squares of a single colour. The line crosses in time with the music and clears every square it meets.',
    accent: '#fff27a', accent2: '#ff4fa3',
    controls: [['Move', 'stick'], ['Rotate', 'A'], ['Rotate back', 'B']],
    tips: 'Flick the stick up to drop a block at once. Four or more squares in one pass multiply it, and a flare cell cleared in a square burns its whole row and column.',
    create
  });
})();
