'use strict';
/* Emberkeep: top-down dungeon action. Four depths under the keep (cinder crypt, flooded cistern, frost vault,
   molten forge), five chambers each, the fifth held by that depth's keeper. Sword combo, a dash that passes
   through anything, a kindled bolt, boons chosen one of three, and timed or held relics from the urns.
   Static art for each chamber is drawn once to offscreen canvases; light is a quarter-size darkness layer
   with holes punched in it by torches, the knight and anything that burns. */
(function () {
  const { clamp, rand, randi, pick, chance, TAU, damp, lerp } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;

  const X0 = 120, X1 = W - 120, Y0 = 204, Y1 = H - 76, CX = W / 2, CY = (Y0 + Y1) / 2;
  const DOOR = 104, WALLH = 96, PH = 38, SC = 1.4, PR = 32, ROOMS = 5, DEPTHS = 4;
  const C = { hero: '#b48cff', blade: '#ffe9c4', orb: '#9dffcf', ember: '#ffb347', heart: '#ff5d7a', gold: '#ffd166', ink: '#0b0712' };

  /* the four depths: palette, light, what lives there */
  const THEMES = [
    { id: 'crypt', name: 'CINDER CRYPT', line: 'Where the first fires were buried', stone: '#463a45', alt: '#513d40', grout: '#150f18', face: '#5a4653', top: '#2a202e', trim: '#77596a',
      accent: '#ff9a4d', light: '#ffb066', dark: [9, 5, 16], amb: 0.64, mote: '#ffb066', boss: 'warden', bossName: 'THE CINDER WARDEN', pool: ['wisp', 'caster', 'ram'] },
    { id: 'cistern', name: 'FLOODED CISTERN', line: 'The keep drinks what the hills forget', stone: '#31474a', alt: '#364c40', grout: '#0b1619', face: '#3f5c58', top: '#182a2d', trim: '#55786f',
      accent: '#5fe0c0', light: '#58d6aa', dark: [3, 10, 14], amb: 0.66, mote: '#9fffe0', boss: 'sump', bossName: 'THE SUMP KING', pool: ['leech', 'toad', 'shell'] },
    { id: 'frost', name: 'FROST VAULT', line: 'Cold keeps what fire could not', stone: '#3c4a68', alt: '#454f76', grout: '#111728', face: '#475a84', top: '#1c2740', trim: '#6c83b6',
      accent: '#9fd8ff', light: '#6fa8f0', dark: [4, 7, 20], amb: 0.66, mote: '#bcd8f5', boss: 'sentinel', bossName: 'THE RIME SENTINEL', pool: ['shard', 'lancer', 'golem'] },
    { id: 'forge', name: 'MOLTEN FORGE', line: 'The heart of the keep still burns', stone: '#40302b', alt: '#4b322a', grout: '#120a08', face: '#573d32', top: '#241815', trim: '#7f5238',
      accent: '#ff6a2a', light: '#ff8a40', dark: [14, 5, 3], amb: 0.64, mote: '#ff9a4d', boss: 'smith', bossName: 'THE FORGEMASTER', pool: ['imp', 'kiln', 'slag'] }
  ];
  const KIND = {
    wisp: { r: 22, hp: 1, pts: 100, col: '#ff7a3d' }, caster: { r: 25, hp: 2, pts: 200, col: '#b6ff9d' }, ram: { r: 30, hp: 3, pts: 300, col: '#ff4d6d' },
    leech: { r: 22, hp: 2, pts: 150, col: '#c98bff' }, toad: { r: 30, hp: 3, pts: 250, col: '#9be85a' }, shell: { r: 30, hp: 3, pts: 300, col: '#5fe0c0' },
    shard: { r: 24, hp: 2, pts: 200, col: '#9fd8ff' }, chip: { r: 14, hp: 1, pts: 60, col: '#cfeaff' }, lancer: { r: 25, hp: 2, pts: 300, col: '#7fb4ff' }, golem: { r: 42, hp: 6, pts: 450, col: '#bfe4ff' },
    imp: { r: 20, hp: 1, pts: 150, col: '#ff5a3a' }, kiln: { r: 32, hp: 4, pts: 350, col: '#ffb347' }, slag: { r: 44, hp: 7, pts: 500, col: '#ff7a2a' },
    warden: { r: 78, hp: 56, pts: 3000, col: '#ff5fa2', boss: 1 }, sump: { r: 84, hp: 78, pts: 4000, col: '#9be85a', boss: 1 },
    sentinel: { r: 70, hp: 96, pts: 5000, col: '#9fd8ff', boss: 1 }, smith: { r: 86, hp: 124, pts: 8000, col: '#ff7a2a', boss: 1 }
  };
  /* relics from the urns. Three run on a clock, two are held, one is spent the moment it is picked up. */
  const POWERS = {
    fury: { name: 'FURY', sub: 'Double damage, faster swings', color: '#ff5d5d', time: 10 },
    haste: { name: 'QUICKSILVER', sub: 'Swift feet, dash at will', color: '#ffe45c', time: 10 },
    storm: { name: 'STORMBRAND', sub: 'Every swing throws a spark', color: '#7fd4ff', time: 12 },
    aegis: { name: 'AEGIS', sub: 'Turns one blow aside', color: '#b9c4ff', time: 0 },
    nova: { name: 'NOVA SEAL', sub: 'Release it to clear the room around you', color: '#ff9a4d', time: 0 },
    flask: { name: 'KINDLE FLASK', sub: 'Every bolt rekindled', color: '#d08cff', time: 0 }
  };
  const PTYPES = ['fury', 'haste', 'storm', 'aegis', 'nova', 'flask'];
  /* boons: one of three after the second chamber and after the keeper of each depth. need = the keeper that must have fallen once. */
  const BOONS = [
    { id: 'edge', name: 'EMBER EDGE', text: ['Every sword stroke', 'bites one deeper'], color: '#ffb347', max: 2 },
    { id: 'reach', name: 'LONG REACH', text: ['A longer blade and', 'a wider sweep'], color: '#ffe9c4', max: 1 },
    { id: 'wake', name: 'FLAME WAKE', text: ['Your dash leaves a', 'burning trail'], color: '#ff7a3d', max: 1 },
    { id: 'step', name: 'PHASE STEP', text: ['Dash farther and', 'twice as often'], color: '#b48cff', max: 1 },
    { id: 'heart', name: 'STONEHEART', text: ['One more heart,', 'and all of them filled'], color: '#ff5d7a', max: 1 },
    { id: 'wave', name: 'KINDLED ARC', text: ['The third swing throws', 'a crescent of fire'], color: '#ff9a4d', max: 1 },
    { id: 'thorn', name: 'THORN WARD', text: ['Being struck bursts', 'back at everything near'], color: '#9be85a', max: 1 },
    { id: 'chain', name: 'ARC CHAIN', text: ['Each kill leaps as', 'lightning to the next'], color: '#7fd4ff', max: 2 },
    { id: 'tome', name: 'BOLT TOME', text: ['Bolts pierce, and embers', 'kindle them twice as fast'], color: '#d08cff', max: 1 },
    { id: 'wisp', name: 'WARD LIGHT', text: ['An ember circles you,', 'burning what it touches'], color: '#ffd166', max: 2 },
    { id: 'mirror', name: 'MIRROR GUARD', text: ['Shots you cut are', 'sent back where they came'], color: '#9dffcf', max: 1 },
    { id: 'feast', name: 'KEEPER\u2019S FEAST', text: ['Every twelfth kill', 'mends a heart'], color: '#ff8fb0', max: 1 },
    { id: 'brand', name: 'CINDER BRAND', text: ['Whatever you cut', 'keeps burning'], color: '#ff5a3a', max: 1, need: 0 },
    { id: 'tide', name: 'RIPTIDE', text: ['Your dash drags foes', 'along and stuns them'], color: '#5fe0c0', max: 1, need: 1 },
    { id: 'rime', name: 'RIME EDGE', text: ['The third swing', 'freezes what it hits'], color: '#9fd8ff', max: 1, need: 2 }
  ];
  const BOON = {}; for (const b of BOONS) BOON[b.id] = b;
  /* pillar sets, as offsets from the middle of the floor: x, y, w, h */
  const LAYOUTS = [
    [],
    [[-460, -230, 120, 110], [340, -230, 120, 110], [-460, 140, 120, 110], [340, 140, 120, 110]],
    [[-170, -50, 340, 120]],
    [[-560, -120, 360, 70], [200, -120, 360, 70], [-190, 170, 380, 70]],
    [[-600, -180, 80, 340], [520, -180, 80, 340], [-60, -40, 120, 110]],
    [[-320, -240, 110, 100], [210, -240, 110, 100], [-320, 160, 110, 100], [210, 160, 110, 100], [-55, -40, 110, 100]],
    [[-640, -20, 270, 80], [370, -20, 270, 80]],
    [[-420, -70, 110, 160], [310, -70, 110, 160]]
  ];
  const TORCHES = [[400, Y0 - 52, 0], [760, Y0 - 52, 0], [1160, Y0 - 52, 0], [1520, Y0 - 52, 0], [X0 - 34, 430, 1], [X0 - 34, 800, 1], [X1 + 34, 430, 2], [X1 + 34, 800, 2]];

  /* ---------- small helpers ---------- */
  function hex(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function shade(h, k) {
    const q = hex(h);
    for (let i = 0; i < 3; i++) q[i] = Math.round(k < 0 ? q[i] * (1 + k) : q[i] + (255 - q[i]) * k);
    return 'rgb(' + q[0] + ',' + q[1] + ',' + q[2] + ')';
  }
  function rgba(h, a) { const q = hex(h); return 'rgba(' + q[0] + ',' + q[1] + ',' + q[2] + ',' + a + ')'; }
  const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  function heartPath(c, s) {
    c.beginPath(); c.moveTo(0, s * 0.9);
    c.bezierCurveTo(-s * 1.5, -s * 0.2, -s * 0.7, -s * 1.2, 0, -s * 0.4);
    c.bezierCurveTo(s * 0.7, -s * 1.2, s * 1.5, -s * 0.2, 0, s * 0.9);
  }
  function ell(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU); }
  function poly(c, n, r, rot) { c.beginPath(); for (let i = 0; i < n; i++) { const a = rot + i * TAU / n; if (i) c.lineTo(Math.cos(a) * r, Math.sin(a) * r); else c.moveTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); }
  function rr(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); }
  /* distance from a point to the segment a-b */
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
    return Math.hypot(px - ax - dx * t, py - ay - dy * t);
  }

  /* sprites made once: a soft white light for the darkness layer, grain for the stone */
  let LIGHT = null, GRAIN = null;
  function sprites() {
    if (LIGHT) return;
    LIGHT = gfx.layer(128, 128, (c) => {
      const gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.72)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
    });
    GRAIN = gfx.layer(192, 192, (c) => {
      const r = AG.u.rng(77), im = c.createImageData(192, 192), d = im.data;
      for (let i = 0; i < d.length; i += 4) { const v = r(), w = v > 0.5 ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = w; d[i + 3] = Math.floor(Math.abs(v - 0.5) * 2 * (w ? 16 : 34)); }
      c.putImageData(im, 0, 0);
    });
  }

  /* line icons for relics and boons, kept as small sprites so the HUD costs one drawImage each */
  function iconPath(c, id) {
    const L = (a) => { c.beginPath(); c.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) c.lineTo(a[i], a[i + 1]); c.stroke(); };
    const O = (x, y, r, f) => { c.beginPath(); c.arc(x, y, r, 0, TAU); if (f) c.fill(); else c.stroke(); };
    const A = (x, y, r, a0, a1) => { c.beginPath(); c.arc(x, y, r, a0, a1); c.stroke(); };
    switch (id) {
      case 'edge': L([-13, 13, 13, -13]); L([13, -13, 6, -12]); L([13, -13, 12, -6]); L([-16, 4, -4, 16]); L([-15, 15, -19, 19]); break;
      case 'reach': A(-10, 10, 26, -1.5, -0.07); L([-10, 10, 8, -8]); L([-14, 2, -2, 14]); break;
      case 'wake': L([-18, 0, 2, 0]); L([8, -8, 16, 0, 8, 8]); c.beginPath(); c.moveTo(-14, 14); c.quadraticCurveTo(-18, 4, -10, 6); c.quadraticCurveTo(-8, 12, -2, 14); c.stroke(); c.beginPath(); c.moveTo(-14, -6); c.quadraticCurveTo(-10, -16, -4, -8); c.stroke(); break;
      case 'step': L([-16, -8, -4, -8]); L([-18, 0, -2, 0]); L([-16, 8, -4, 8]); L([4, -10, 16, 0, 4, 10]); break;
      case 'heart': c.save(); heartPath(c, 13); c.stroke(); c.restore(); break;
      case 'wave': A(-16, 0, 26, -0.95, 0.95); A(-16, 0, 16, -0.8, 0.8); L([-14, 0, -6, 0]); break;
      case 'thorn': O(0, 0, 8); for (let i = 0; i < 8; i++) { const a = i * TAU / 8; L([Math.cos(a) * 12, Math.sin(a) * 12, Math.cos(a) * 19, Math.sin(a) * 19]); } break;
      case 'chain': L([4, -18, -8, -2, 4, -2, -6, 18]); O(12, 8, 3, 1); O(-14, -10, 3, 1); break;
      case 'tome': L([-16, -12, 0, -8, 16, -12, 16, 12, 0, 16, -16, 12, -16, -12]); L([0, -8, 0, 16]); L([-10, -3, -5, -2]); L([5, -2, 10, -3]); break;
      case 'wisp': A(0, 0, 16, 0.4, 5.2); O(13, -9, 5, 1); O(0, 0, 4, 1); break;
      case 'mirror': L([-16, 12, 0, -2]); L([0, -2, -16, -14]); L([6, -16, 6, 16]); L([-16, -14, -9, -14]); L([-16, -14, -16, -7]); break;
      case 'feast': c.save(); c.translate(-4, 2); heartPath(c, 9); c.stroke(); c.restore(); L([10, -16, 10, -6]); L([5, -11, 15, -11]); break;
      case 'brand': c.beginPath(); c.moveTo(0, 18); c.bezierCurveTo(-16, 14, -14, -2, -4, -8); c.bezierCurveTo(-4, -2, 2, -2, 0, -18); c.bezierCurveTo(14, -8, 16, 12, 0, 18); c.stroke(); break;
      case 'tide': for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(-18, k * 10); c.quadraticCurveTo(-9, k * 10 - 8, 0, k * 10); c.quadraticCurveTo(9, k * 10 + 8, 18, k * 10); c.stroke(); } break;
      case 'rime': for (let i = 0; i < 3; i++) { const a = i * TAU / 6, x = Math.cos(a) * 18, y = Math.sin(a) * 18; L([-x, -y, x, y]); L([x * 0.6, y * 0.6, x * 0.6 + Math.cos(a + 1) * 6, y * 0.6 + Math.sin(a + 1) * 6]); L([-x * 0.6, -y * 0.6, -x * 0.6 - Math.cos(a + 1) * 6, -y * 0.6 - Math.sin(a + 1) * 6]); } break;
      case 'fury': L([-14, 14, 4, -4]); L([-4, 14, 14, -4]); L([2, -8, 10, -16]); L([10, -16, 16, -10]); L([-16, 6, -8, 14]); break;
      case 'haste': L([-4, -16, -12, 2, 0, 2, -6, 18]); L([6, -10, 16, -10]); L([8, 0, 18, 0]); L([6, 10, 14, 10]); break;
      case 'storm': L([6, -18, -8, 0, 4, 0, -8, 18]); L([10, -6, 16, -10]); L([10, 6, 16, 10]); break;
      case 'aegis': c.beginPath(); c.moveTo(0, -17); c.lineTo(15, -10); c.quadraticCurveTo(15, 10, 0, 18); c.quadraticCurveTo(-15, 10, -15, -10); c.closePath(); c.stroke(); L([0, -8, 0, 8]); L([-7, -2, 7, -2]); break;
      case 'nova': O(0, 0, 6, 1); O(0, 0, 13); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.78; L([Math.cos(a) * 16, Math.sin(a) * 16, Math.cos(a) * 21, Math.sin(a) * 21]); } break;
      case 'flask': L([-5, -16, 5, -16]); L([-4, -16, -4, -6, -13, 10, -9, 16, 9, 16, 13, 10, 4, -6, 4, -16]); L([-9, 6, 9, 6]); break;
      case 'depth': L([-14, -14, 14, -14]); L([-10, -2, 10, -2]); L([-6, 10, 6, 10]); L([0, 12, 0, 20]); break;
      default: O(0, 0, 12);
    }
  }
  const iconCache = new Map();
  function icon(c, id, color, x, y, size) {
    const key = id + color;
    let s = iconCache.get(key);
    if (!s) {
      s = gfx.layer(96, 96, (k) => { k.translate(48, 48); k.scale(2, 2); k.strokeStyle = color; k.fillStyle = color; k.lineWidth = 3.2; k.lineCap = 'round'; k.lineJoin = 'round'; iconPath(k, id); });
      iconCache.set(key, s);
    }
    c.drawImage(s, x - size / 2, y - size / 2, size, size);
  }

  function loadSave() {
    let s = null;
    try { s = AG.store.get('ember', null); } catch (e) { s = null; }
    s = s && typeof s === 'object' ? s : {};
    const b = Array.isArray(s.bosses) ? s.bosses : [];
    return { best: clamp(s.best | 0, 0, DEPTHS + 1), bosses: [b[0] | 0, b[1] | 0, b[2] | 0, b[3] | 0], wins: s.wins | 0 };
  }

  function create() {
    sprites();
    const parts = new AG.Particles(800), pops = new AG.Popups(), banner = new AG.Banner();
    const save = loadSave();
    const persist = () => { if (AG.demo) return; try { AG.store.set('ember', save); } catch (e) { /* play on without saving */ } };
    const g = {
      score: 0, over: false, depth: 0, room: 1, theme: THEMES[0], hearts: 5, maxHearts: 5, mult: 1, phase: 'fight', phaseT: 0, t: 0, time: 0, fade: 1,
      foes: [], spawns: [], orbs: [], lobs: [], bolts: [], zones: [], haz: [], shocks: [], beams: [], urns: [], picks: [], embers: [], pillars: [], waves: [], rings: [], arcs: [],
      flawless: true, kills: 0, wardens: 0, feast: 0, emberStep: 0, emberT: 0, gate: 0, boon: {}, boonN: 0, cards: null, after: null, pending: 0, boss: null, won: false, hurts: {},
      call: { t: 9, name: '', sub: '', color: '#fff' }, seed: randi(1, 99999), startDepth: 0, crown: save.bosses[3] > 0, save,
      p: { x: CX, y: Y1 - 70, vx: 0, vy: 0, fa: -Math.PI / 2, slash: 0, dur: 0.17, cool: 0, combo: 0, comboT: 0, hit: [], swing: 1, dash: 0, dashCool: 0, dx: 0, dy: -1, inv: 0, lunge: 0,
        walk: 0, aimT: 0, mana: 1, cast: 0, fury: 0, haste: 0, storm: 0, aegis: false, aegisFx: 0, nova: 0, slow: 0, ice: 0, wispA: 0, ghost: [], aim: 0, dry: 0, wakeD: 0, ghostT: 0, tide: 0, sy: 0, dk: 'hero' }
    };
    const p = g.p;

    /* ---------- static art: floor and walls, the pillars, the room's own darkness ---------- */
    const art = { floor: gfx.layer(W, H, () => {}), pillars: gfx.layer(W, H, () => {}), amb: gfx.layer(W / 4, H / 4, () => {}) };
    const dark = gfx.layer(W / 4, H / 4, () => {}), dctx = dark.getContext('2d');

    function blob(c, r, x, y, rx, ry, wob) {
      c.beginPath();
      const n = 14, ph = r() * TAU;
      for (let i = 0; i <= n; i++) {
        const a = i * TAU / n, k = 1 + Math.sin(a * 3 + ph) * wob + Math.sin(a * 5 + ph * 2) * wob * 0.6;
        const px = x + Math.cos(a) * rx * k, py = y + Math.sin(a) * ry * k;
        if (i) c.lineTo(px, py); else c.moveTo(px, py);
      }
      c.closePath();
    }
    function crack(c, r, x, y, len, a) {
      c.beginPath(); c.moveTo(x, y);
      const pts = [x, y];
      for (let i = 0; i < 4; i++) { a += (r() - 0.5) * 1.5; x += Math.cos(a) * len / 4; y += Math.sin(a) * len / 4; c.lineTo(x, y); pts.push(x, y); }
      c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 2.2; c.stroke();
      c.beginPath(); c.moveTo(pts[0] + 1.5, pts[1] + 1.5); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i] + 1.5, pts[i + 1] + 1.5);
      c.strokeStyle = 'rgba(255,255,255,0.07)'; c.lineWidth = 1; c.stroke();
    }
    function bone(c, r, x, y) {
      const a = r() * TAU, l = 14 + r() * 14, dx = Math.cos(a) * l, dy = Math.sin(a) * l;
      c.strokeStyle = 'rgba(214,200,178,0.8)'; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - dx, y - dy); c.lineTo(x + dx, y + dy); c.stroke();
      c.fillStyle = 'rgba(214,200,178,0.85)';
      for (const s of [-1, 1]) { c.beginPath(); c.arc(x + dx * s - dy * 0.14, y + dy * s + dx * 0.14, 3.4, 0, TAU); c.arc(x + dx * s + dy * 0.14, y + dy * s - dx * 0.14, 3.4, 0, TAU); c.fill(); }
    }
    function skull(c, x, y, s) {
      c.fillStyle = '#d9cdb8'; c.beginPath(); c.arc(x, y, 9 * s, 0, TAU); c.fill(); c.fillRect(x - 5 * s, y + 4 * s, 10 * s, 8 * s);
      c.fillStyle = '#1a1216'; c.beginPath(); c.arc(x - 3.6 * s, y + 1 * s, 2.6 * s, 0, TAU); c.arc(x + 3.6 * s, y + 1 * s, 2.6 * s, 0, TAU); c.fill();
      c.fillRect(x - 0.8 * s, y + 5 * s, 1.6 * s, 3 * s);
    }

    function hazardArt(c, r, h, th) {
      if (h.type === 'vent') {
        const gr = c.createRadialGradient(h.x, h.y, h.r * 0.5, h.x, h.y, h.r * 2);
        gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = gr; c.fillRect(h.x - h.r * 2, h.y - h.r * 2, h.r * 4, h.r * 4);
        c.fillStyle = '#0c080a'; c.beginPath(); c.arc(h.x, h.y, h.r * 0.8, 0, TAU); c.fill();
        c.strokeStyle = shade(th.trim, -0.35); c.lineWidth = 9; c.beginPath(); c.arc(h.x, h.y, h.r * 0.8, 0, TAU); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 2; c.beginPath(); c.arc(h.x, h.y, h.r * 0.8 + 4, 3.4, 5.4); c.stroke();
        c.strokeStyle = shade(th.trim, -0.45); c.lineWidth = 6;
        for (let i = -2; i <= 2; i++) { const xx = h.x + i * h.r * 0.3, hh = Math.sqrt(Math.max(0, 1 - Math.pow(i * 0.375, 2))) * h.r * 0.78; c.beginPath(); c.moveTo(xx, h.y - hh); c.lineTo(xx, h.y + hh); c.stroke(); }
        c.fillStyle = shade(th.trim, -0.1); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.3; c.beginPath(); c.arc(h.x + Math.cos(a) * h.r * 0.8, h.y + Math.sin(a) * h.r * 0.8, 3.4, 0, TAU); c.fill(); }
      } else if (h.type === 'pool') {
        c.fillStyle = 'rgba(0,0,0,0.3)'; blob(c, AG.u.rng(h.seed), h.x, h.y, h.rx + 22, h.ry + 18, 0.05); c.fill();
        blob(c, AG.u.rng(h.seed), h.x, h.y, h.rx, h.ry, 0.05);
        const gr = c.createRadialGradient(h.x - h.rx * 0.2, h.y - h.ry * 0.3, 10, h.x, h.y, h.rx);
        gr.addColorStop(0, '#1f6a68'); gr.addColorStop(0.6, '#103f44'); gr.addColorStop(1, '#0a262c');
        c.fillStyle = gr; c.fill();
        c.strokeStyle = 'rgba(170,255,232,0.28)'; c.lineWidth = 3; c.stroke();
        c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 2; blob(c, AG.u.rng(h.seed), h.x, h.y + 3, h.rx - 5, h.ry - 5, 0.05); c.stroke();
        c.fillStyle = 'rgba(96,150,70,0.7)'; for (let i = 0; i < 9; i++) { const a = r() * TAU; c.beginPath(); c.arc(h.x + Math.cos(a) * (h.rx + 6), h.y + Math.sin(a) * (h.ry + 6), 5 + r() * 7, 0, TAU); c.fill(); }
      } else if (h.type === 'ice') {
        c.save(); blob(c, AG.u.rng(h.seed), h.x, h.y, h.rx, h.ry, 0.07);
        const gr = c.createRadialGradient(h.x, h.y, 10, h.x, h.y, h.rx);
        gr.addColorStop(0, 'rgba(214,236,255,0.5)'); gr.addColorStop(1, 'rgba(150,196,245,0.3)');
        c.fillStyle = gr; c.fill(); c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 3; c.stroke(); c.clip();
        c.strokeStyle = 'rgba(255,255,255,0.3)'; c.lineWidth = 5; c.lineCap = 'round';
        for (let i = 0; i < 7; i++) { const x = h.x - h.rx + r() * h.rx * 2, y = h.y - h.ry + r() * h.ry * 2, l = 30 + r() * 70; c.beginPath(); c.moveTo(x, y); c.lineTo(x + l, y - l * 0.6); c.stroke(); }
        c.strokeStyle = 'rgba(40,70,130,0.4)'; c.lineWidth = 1.6;
        for (let i = 0; i < 4; i++) crackLine(c, r, h.x + (r() - 0.5) * h.rx, h.y + (r() - 0.5) * h.ry, 60);
        c.restore();
      } else if (h.type === 'lava') {
        c.fillStyle = 'rgba(0,0,0,0.5)'; rr(c, h.x - 16, h.y - 16, h.w + 32, h.h + 32, 34); c.fill();
        c.fillStyle = '#1c0d08'; rr(c, h.x - 8, h.y - 8, h.w + 16, h.h + 16, 28); c.fill();
        const gr = h.w > h.h ? c.createLinearGradient(0, h.y, 0, h.y + h.h) : c.createLinearGradient(h.x, 0, h.x + h.w, 0);
        gr.addColorStop(0, '#c9360c'); gr.addColorStop(0.5, '#ffb23a'); gr.addColorStop(1, '#c9360c');
        c.fillStyle = gr; rr(c, h.x, h.y, h.w, h.h, 22); c.fill();
        c.save(); c.clip(); c.fillStyle = 'rgba(48,16,6,0.85)';
        for (let i = 0; i < Math.max(4, (h.w + h.h) / 46); i++) { ell(c, h.x + r() * h.w, h.y + r() * h.h, 8 + r() * 20, 5 + r() * 9); c.fill(); }
        c.fillStyle = 'rgba(255,240,180,0.5)'; for (let i = 0; i < 6; i++) { ell(c, h.x + r() * h.w, h.y + r() * h.h, 4 + r() * 10, 2 + r() * 3); c.fill(); }
        c.restore();
        c.strokeStyle = '#3a1a0e'; c.lineWidth = 4; rr(c, h.x, h.y, h.w, h.h, 22); c.stroke();
      }
    }
    function crackLine(c, r, x, y, len) { let a = r() * TAU; c.beginPath(); c.moveTo(x, y); for (let i = 0; i < 3; i++) { a += (r() - 0.5) * 1.6; x += Math.cos(a) * len / 3; y += Math.sin(a) * len / 3; c.lineTo(x, y); } c.stroke(); }

    function wallDecor(c, r, th) {
      const top = Y0 - WALLH, id = th.id;
      for (const x of [250, 580, 1340, 1670]) {
        const inner = x === 580 || x === 1340;
        if (id === 'crypt') {
          if (inner) {          // a torn banner with the keep's flame
            c.fillStyle = '#3a2857'; c.beginPath(); c.moveTo(x - 30, top + 12); c.lineTo(x + 30, top + 12); c.lineTo(x + 30, top + 74); c.lineTo(x + 12, top + 62); c.lineTo(x, top + 80); c.lineTo(x - 14, top + 64); c.lineTo(x - 30, top + 76); c.closePath(); c.fill();
            c.fillStyle = 'rgba(255,255,255,0.07)'; c.fillRect(x - 30, top + 12, 8, 56);
            c.fillStyle = '#c98a3c'; c.fillRect(x - 34, top + 8, 68, 6);
            c.fillStyle = th.accent; c.beginPath(); c.moveTo(x, top + 52); c.bezierCurveTo(x - 14, top + 46, x - 8, top + 34, x - 2, top + 30); c.bezierCurveTo(x - 2, top + 36, x + 4, top + 34, x + 1, top + 22); c.bezierCurveTo(x + 12, top + 32, x + 14, top + 48, x, top + 52); c.fill();
          } else {              // a niche with someone still in it
            c.fillStyle = '#0d090f'; c.beginPath(); c.moveTo(x - 26, top + 78); c.lineTo(x - 26, top + 42); c.arc(x, top + 42, 26, Math.PI, 0); c.lineTo(x + 26, top + 78); c.closePath(); c.fill();
            c.strokeStyle = shade(th.trim, -0.2); c.lineWidth = 4; c.stroke();
            skull(c, x, top + 58, 1.3);
            c.fillStyle = '#e8d9b0'; c.fillRect(x - 20, top + 62, 5, 14); c.fillRect(x + 15, top + 66, 5, 10);
            c.fillStyle = th.accent; c.beginPath(); c.arc(x - 17.5, top + 59, 3, 0, TAU); c.arc(x + 17.5, top + 63, 3, 0, TAU); c.fill();
          }
        } else if (id === 'cistern') {
          if (inner) {          // an outfall pipe and what it has left on the wall
            c.fillStyle = 'rgba(70,130,84,0.55)'; c.beginPath(); c.moveTo(x - 20, top + 50); c.lineTo(x + 20, top + 50); c.lineTo(x + 10, Y0); c.lineTo(x - 12, Y0); c.closePath(); c.fill();
            c.fillStyle = '#152124'; c.beginPath(); c.arc(x, top + 42, 22, 0, TAU); c.fill();
            c.strokeStyle = '#5d7f79'; c.lineWidth = 7; c.stroke(); c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 2; c.beginPath(); c.arc(x, top + 42, 25, 3.6, 5.2); c.stroke();
            c.strokeStyle = '#33504c'; c.lineWidth = 3; for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(x + i * 10, top + 24); c.lineTo(x + i * 10, top + 60); c.stroke(); }
            c.fillStyle = 'rgba(150,255,230,0.3)'; c.fillRect(x - 3, top + 60, 6, WALLH - 60);
          } else {              // hanging chain and moss
            c.strokeStyle = '#4f6763'; c.lineWidth = 4; for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(x, top + 16 + i * 11, 4, 6.5, 0, 0, TAU); c.stroke(); }
            c.fillStyle = 'rgba(84,140,70,0.7)'; for (let i = 0; i < 12; i++) { c.beginPath(); c.arc(x - 60 + r() * 120, top + 6 + r() * 26, 5 + r() * 9, 0, TAU); c.fill(); }
          }
        } else if (id === 'frost') {
          if (inner) {          // a banner stiff with frost
            c.fillStyle = '#2c4270'; c.beginPath(); c.moveTo(x - 28, top + 12); c.lineTo(x + 28, top + 12); c.lineTo(x + 28, top + 70); c.lineTo(x, top + 82); c.lineTo(x - 28, top + 70); c.closePath(); c.fill();
            c.fillStyle = '#9fb7d8'; c.fillRect(x - 32, top + 8, 64, 6);
            c.strokeStyle = '#d6ecff'; c.lineWidth = 3; c.lineCap = 'round'; for (let i = 0; i < 3; i++) { const a = i * TAU / 6 + 0.52; c.beginPath(); c.moveTo(x - Math.cos(a) * 15, top + 42 - Math.sin(a) * 15); c.lineTo(x + Math.cos(a) * 15, top + 42 + Math.sin(a) * 15); c.stroke(); }
            c.fillStyle = 'rgba(230,244,255,0.35)'; c.beginPath(); c.moveTo(x - 28, top + 70); c.lineTo(x, top + 82); c.lineTo(x + 28, top + 70); c.lineTo(x + 28, top + 60); c.lineTo(x, top + 72); c.lineTo(x - 28, top + 60); c.closePath(); c.fill();
          } else {              // a sheet of ice over the brick
            c.fillStyle = 'rgba(200,228,255,0.22)'; c.beginPath(); c.moveTo(x - 50, top + 10); c.lineTo(x + 46, top + 10); c.lineTo(x + 30, top + 60); c.lineTo(x + 6, top + 84); c.lineTo(x - 22, top + 58); c.lineTo(x - 40, top + 70); c.closePath(); c.fill();
            c.strokeStyle = 'rgba(255,255,255,0.3)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 30, top + 18); c.lineTo(x - 6, top + 50); c.moveTo(x + 10, top + 16); c.lineTo(x + 20, top + 44); c.stroke();
          }
        } else {
          if (inner) {          // a furnace mouth behind bars
            const gr = c.createLinearGradient(0, top + 26, 0, top + 80); gr.addColorStop(0, '#ffcf5a'); gr.addColorStop(1, '#c9360c');
            c.fillStyle = '#120806'; rr(c, x - 40, top + 20, 80, 64, 8); c.fill();
            c.fillStyle = gr; rr(c, x - 32, top + 28, 64, 50, 5); c.fill();
            c.strokeStyle = '#1c100c'; c.lineWidth = 6; for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(x + i * 18, top + 24); c.lineTo(x + i * 18, top + 80); c.stroke(); }
            c.strokeStyle = '#6a4632'; c.lineWidth = 4; rr(c, x - 40, top + 20, 80, 64, 8); c.stroke();
          } else {              // chains and a hook
            c.strokeStyle = '#5a4034'; c.lineWidth = 4; for (const o of [-16, 16]) for (let i = 0; i < 5 + (o > 0 ? 1 : 0); i++) { c.beginPath(); c.ellipse(x + o, top + 16 + i * 11, 4, 6.5, 0, 0, TAU); c.stroke(); }
            c.lineWidth = 5; c.beginPath(); c.arc(x - 16, top + 78, 8, -0.4, Math.PI); c.stroke();
          }
        }
      }
      if (id === 'frost') {     // icicles under the coping
        for (let x = X0 + 12; x < X1 - 10; x += 14 + r() * 22) {
          if (Math.abs(x - CX) < DOOR + 26) continue;
          const l = 8 + r() * r() * 44, w = 4 + r() * 4;
          c.fillStyle = 'rgba(214,236,255,0.75)'; c.beginPath(); c.moveTo(x - w, top + 6); c.lineTo(x + w, top + 6); c.lineTo(x, top + 6 + l); c.closePath(); c.fill();
          c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillRect(x - w + 1, top + 6, 2, l * 0.5);
        }
      } else if (id === 'cistern') {   // green streaks down from the coping
        for (let i = 0; i < 22; i++) { const x = X0 + r() * (X1 - X0), l = 16 + r() * 60; if (Math.abs(x - CX) < DOOR + 26) continue; c.fillStyle = 'rgba(70,128,84,' + (0.2 + r() * 0.3) + ')'; c.fillRect(x, top + 6, 4 + r() * 8, l); }
      }
    }

    function floorDecor(c, r, th, free) {
      const id = th.id, fx0 = X0 + 40, fw = X1 - X0 - 80, fy0 = Y0 + 50, fh = Y1 - Y0 - 90;
      const edge = () => { const s = Math.floor(r() * 4), k = r(); return s === 0 ? [X0 + 30 + k * (X1 - X0 - 60), Y0 + 26 + r() * 40] : s === 1 ? [X0 + 30 + k * (X1 - X0 - 60), Y1 - 30 - r() * 30] : s === 2 ? [X0 + 26 + r() * 40, Y0 + 40 + k * (Y1 - Y0 - 80)] : [X1 - 26 - r() * 40, Y0 + 40 + k * (Y1 - Y0 - 80)]; };
      if (id === 'crypt') {
        for (let i = 0; i < 7; i++) { const x = fx0 + r() * fw, y = fy0 + r() * fh, rad = 50 + r() * 90, gr = c.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
          c.fillStyle = 'rgba(255,150,70,0.5)'; for (let k = 0; k < 6; k++) c.fillRect(x + (r() - 0.5) * rad, y + (r() - 0.5) * rad, 2.5, 2.5); }
        for (let i = 0; i < 9; i++) { const e = edge(); for (let k = 0; k < 2 + Math.floor(r() * 3); k++) bone(c, r, e[0] + (r() - 0.5) * 44, e[1] + (r() - 0.5) * 30); if (r() < 0.5) skull(c, e[0] + (r() - 0.5) * 30, e[1], 1); }
        c.strokeStyle = 'rgba(255,255,255,0.1)'; c.lineWidth = 1.5;     // cobwebs in the far corners
        for (const s of [-1, 1]) { const x = s < 0 ? X0 : X1, y = Y0; for (let k = 1; k <= 4; k++) { c.beginPath(); c.arc(x, y, k * 26, s < 0 ? 0 : Math.PI / 2, s < 0 ? Math.PI / 2 : Math.PI); c.stroke(); } for (let k = 0; k <= 3; k++) { const a = (s < 0 ? 0 : Math.PI / 2) + k * Math.PI / 6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 110, y + Math.sin(a) * 110); c.stroke(); } }
      } else if (id === 'cistern') {
        for (let i = 0; i < 20; i++) {
          const e = r() < 0.7 ? edge() : [fx0 + r() * fw, fy0 + r() * fh], n = 7 + Math.floor(r() * 9);
          for (let k = 0; k < n; k++) { c.fillStyle = r() < 0.5 ? 'rgba(62,104,60,0.6)' : 'rgba(96,150,70,0.6)'; c.beginPath(); c.arc(e[0] + (r() - 0.5) * 80, e[1] + (r() - 0.5) * 46, 5 + r() * 10, 0, TAU); c.fill(); }
        }
        for (let i = 0; i < 7; i++) { const x = fx0 + r() * fw, y = fy0 + r() * fh; c.fillStyle = 'rgba(150,255,232,0.05)'; blob(c, r, x, y, 50 + r() * 60, 26 + r() * 30, 0.08); c.fill(); c.strokeStyle = 'rgba(190,255,240,0.09)'; c.lineWidth = 2; c.stroke(); }
        for (let i = 0; i < 2; i++) {         // drains
          let x = 0, y = 0; for (let t = 0; t < 20; t++) { x = fx0 + 60 + r() * (fw - 120); y = fy0 + 40 + r() * (fh - 80); if (free(x, y, 90)) break; }
          c.fillStyle = '#070d0f'; rr(c, x - 44, y - 30, 88, 60, 6); c.fill(); c.strokeStyle = '#557570'; c.lineWidth = 5; c.stroke();
          c.strokeStyle = '#3c5753'; c.lineWidth = 6; for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(x + k * 15, y - 26); c.lineTo(x + k * 15, y + 26); c.stroke(); }
        }
      } else if (id === 'frost') {
        for (let i = 0; i < 12; i++) { const x = fx0 + r() * fw, y = fy0 + r() * fh, rad = 60 + r() * 120, gr = c.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(190,214,250,0.11)'); gr.addColorStop(1, 'rgba(190,214,250,0)'); c.fillStyle = gr; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
        for (let i = 0; i < 26; i++) { const e = edge(), n = 3 + Math.floor(r() * 4); c.fillStyle = 'rgba(150,178,224,0.3)'; for (let k = 0; k < n; k++) { ell(c, e[0] + (r() - 0.5) * 70, e[1] + (r() - 0.5) * 22, 16 + r() * 24, 8 + r() * 10); c.fill(); } }
        c.strokeStyle = 'rgba(235,246,255,0.22)'; c.lineWidth = 1.6;
        for (let i = 0; i < 14; i++) { const x = fx0 + r() * fw, y = fy0 + r() * fh, s = 10 + r() * 16; for (let k = 0; k < 3; k++) { const a = k * TAU / 6 + r(); c.beginPath(); c.moveTo(x - Math.cos(a) * s, y - Math.sin(a) * s); c.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); c.stroke(); } }
      } else {
        for (let i = 0; i < 6; i++) { const x = fx0 + r() * fw, y = fy0 + r() * fh, rad = 60 + r() * 100, gr = c.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
        for (let i = 0; i < 3; i++) {         // iron plates let into the floor
          let x = 0, y = 0; for (let t = 0; t < 20; t++) { x = fx0 + 80 + r() * (fw - 160); y = fy0 + 60 + r() * (fh - 120); if (free(x, y, 110)) break; }
          c.fillStyle = '#231b19'; rr(c, x - 70, y - 50, 140, 100, 6); c.fill(); c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 3; c.stroke();
          c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(x - 66, y - 46, 132, 3);
          c.strokeStyle = 'rgba(255,255,255,0.05)'; c.lineWidth = 2; for (let k = -3; k <= 3; k++) { c.beginPath(); c.moveTo(x + k * 18 - 12, y + 40); c.lineTo(x + k * 18 + 12, y - 40); c.stroke(); }
          c.fillStyle = '#5a463c'; for (const q of [[-60, -40], [60, -40], [-60, 40], [60, 40]]) { c.beginPath(); c.arc(x + q[0], y + q[1], 4, 0, TAU); c.fill(); }
        }
        for (let i = 0; i < 9; i++) {         // seams where the heat shows through
          let x = fx0 + r() * fw, y = fy0 + r() * fh, a = r() * TAU; const pts = [x, y];
          for (let k = 0; k < 5; k++) { a += (r() - 0.5) * 1.3; x += Math.cos(a) * 26; y += Math.sin(a) * 26; pts.push(x, y); }
          const path = () => { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let k = 2; k < pts.length; k += 2) c.lineTo(pts[k], pts[k + 1]); };
          c.lineCap = 'round'; c.lineJoin = 'round';
          path(); c.strokeStyle = 'rgba(255,106,42,0.12)'; c.lineWidth = 16; c.stroke();
          path(); c.strokeStyle = 'rgba(0,0,0,0.7)'; c.lineWidth = 6; c.stroke();
          path(); c.strokeStyle = '#ff7a2a'; c.lineWidth = 2.4; c.stroke();
          path(); c.strokeStyle = 'rgba(255,230,160,0.7)'; c.lineWidth = 0.9; c.stroke();
        }
      }
    }

    function pillarArt(c, r, b, th) {
      const ty = b.y - PH, fy = b.y + b.h - PH, id = th.id;
      const gr = c.createLinearGradient(0, fy, 0, fy + PH); gr.addColorStop(0, shade(th.face, -0.12)); gr.addColorStop(1, shade(th.face, -0.55));
      c.fillStyle = gr; c.fillRect(b.x, fy, b.w, PH);
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(b.x, fy + PH / 2 - 1, b.w, 2);
      for (let x = b.x + 30 + r() * 20; x < b.x + b.w - 10; x += 44 + r() * 14) { c.fillRect(x, fy, 2, PH / 2); c.fillRect(x - 22, fy + PH / 2, 2, PH / 2); }
      c.fillStyle = shade(th.trim, -0.3); c.fillRect(b.x, ty, b.w, b.h);
      c.fillStyle = shade(th.stone, 0.1); c.fillRect(b.x + 6, ty + 6, b.w - 12, b.h - 12);
      c.fillStyle = 'rgba(255,255,255,0.13)'; c.fillRect(b.x, ty, b.w, 3); c.fillRect(b.x, ty, 3, b.h);
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(b.x + 6, ty + b.h - 10, b.w - 12, 4); c.fillRect(b.x + b.w - 10, ty + 6, 4, b.h - 12);
      c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 2;
      if (b.w > b.h * 1.6) { for (let x = b.x + b.w / 3; x < b.x + b.w - 20; x += b.w / 3) { c.beginPath(); c.moveTo(x, ty + 6); c.lineTo(x, ty + b.h - 6); c.stroke(); } }
      else if (b.h > b.w * 1.6) { for (let y = ty + b.h / 3; y < ty + b.h - 20; y += b.h / 3) { c.beginPath(); c.moveTo(b.x + 6, y); c.lineTo(b.x + b.w - 6, y); c.stroke(); } }
      else { c.strokeRect(b.x + 20, ty + 20, b.w - 40, b.h - 40); c.strokeStyle = 'rgba(255,255,255,0.06)'; c.strokeRect(b.x + 22, ty + 22, b.w - 40, b.h - 40); }
      if (r() < 0.7) crack(c, r, b.x + 14 + r() * (b.w - 28), ty + 14 + r() * (b.h - 28), 40, r() * TAU);
      if (id === 'crypt') {
        for (let i = 0; i < 2; i++) { const x = b.x + 14 + r() * (b.w - 28), y = ty + 12 + r() * (b.h - 24); c.fillStyle = '#e8d9b0'; c.fillRect(x - 3, y - 8, 6, 12); c.fillStyle = 'rgba(232,217,176,0.5)'; ell(c, x, y + 5, 8, 4); c.fill(); c.fillStyle = '#ffd98a'; ell(c, x, y - 12, 2.6, 4.5); c.fill(); b.glow.push(x, y - 12); }
      } else if (id === 'cistern') {
        for (let i = 0; i < 16; i++) { const k = r(), x = b.x + k * b.w, top = r() < 0.6; c.fillStyle = r() < 0.5 ? 'rgba(62,104,60,0.85)' : 'rgba(96,150,70,0.85)'; c.beginPath(); c.arc(x, top ? ty + 4 + r() * 10 : fy + r() * 16, 5 + r() * 8, 0, TAU); c.fill(); }
      } else if (id === 'frost') {
        for (let i = 0; i < 5; i++) { const x = b.x + 8 + r() * (b.w - 16), y = ty + 6 + r() * (b.h - 12), s = 8 + r() * 12, a = r() * TAU; c.fillStyle = 'rgba(214,236,255,0.75)'; c.beginPath(); c.moveTo(x + Math.cos(a) * s, y + Math.sin(a) * s); c.lineTo(x + Math.cos(a + 2.2) * s * 0.5, y + Math.sin(a + 2.2) * s * 0.5); c.lineTo(x + Math.cos(a - 2.2) * s * 0.5, y + Math.sin(a - 2.2) * s * 0.5); c.closePath(); c.fill(); }
        c.fillStyle = 'rgba(230,244,255,0.55)'; c.fillRect(b.x, ty, b.w, 6);
        for (let x = b.x + 6; x < b.x + b.w - 4; x += 10 + r() * 16) { const l = 6 + r() * 20; c.fillStyle = 'rgba(214,236,255,0.8)'; c.beginPath(); c.moveTo(x - 4, fy); c.lineTo(x + 4, fy); c.lineTo(x, fy + l); c.closePath(); c.fill(); }
      } else {
        c.fillStyle = '#1f1715';
        if (b.w >= b.h) { for (const k of [0.2, 0.8]) { c.fillRect(b.x + b.w * k - 9, ty, 18, b.h); c.fillRect(b.x + b.w * k - 9, fy, 18, PH); } }
        else { for (const k of [0.2, 0.8]) c.fillRect(b.x, ty + b.h * k - 9, b.w, 18); }
        c.fillStyle = '#6a4632'; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(b.x + 8 + r() * (b.w - 16), ty + 8 + r() * (b.h - 16), 2.6, 0, TAU); c.fill(); }
        c.fillStyle = '#ff7a2a'; c.fillRect(b.x + 6, fy + PH - 7, b.w - 12, 2.5); c.fillStyle = 'rgba(255,106,42,0.2)'; c.fillRect(b.x + 2, fy + PH - 14, b.w - 4, 14);
      }
      c.strokeStyle = 'rgba(0,0,0,0.65)'; c.lineWidth = 2.5; c.strokeRect(b.x, ty, b.w, b.h + PH);
    }

    function buildArt() {
      const th = g.theme, r = AG.u.rng(g.seed + g.depth * 977 + g.room * 131), bossRoom = g.room === ROOMS;
      const free = (x, y, m) => !inPillar(x, y, m) && !inHaz(x, y, m);
      const c = art.floor.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      /* wall tops: wide slabs seen from above */
      c.fillStyle = shade(th.top, -0.5); c.fillRect(0, 0, W, H);
      for (let row = 0, y = -12; y < H; y += 56, row++) for (let x = -80 + (row % 2) * 76; x < W; x += 152) {
        if (x > X0 && x + 152 < X1 && y > Y0 && y + 56 < Y1) continue;
        c.fillStyle = shade(th.top, (r() - 0.45) * 0.13); c.fillRect(x + 2, y + 2, 148, 52);
        c.fillStyle = 'rgba(255,255,255,0.04)'; c.fillRect(x + 2, y + 2, 148, 2);
        c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(x + 2, y + 51, 148, 3);
      }
      /* the floor: flagstones in broken courses */
      c.save(); c.beginPath(); c.rect(X0, Y0, X1 - X0, Y1 - Y0); c.clip();
      c.fillStyle = th.grout; c.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
      const TH = (Y1 - Y0) / 8;
      for (let row = 0; row < 8; row++) {
        const y = Y0 + row * TH;
        for (let x = X0 - r() * 80; x < X1;) {
          const w = [96, 120, 150, 190][Math.floor(r() * 4)];
          c.fillStyle = shade(r() < 0.14 ? th.alt : th.stone, (r() - 0.5) * 0.15); c.fillRect(x + 2, y + 2, w - 4, TH - 4);
          c.fillStyle = 'rgba(255,255,255,0.075)'; c.fillRect(x + 2, y + 2, w - 4, 3); c.fillRect(x + 2, y + 2, 3, TH - 4);
          c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x + 2, y + TH - 6, w - 4, 4); c.fillRect(x + w - 6, y + 2, 4, TH - 4);
          for (let k = 0; k < 3; k++) { c.globalAlpha = 0.04 + r() * 0.06; c.fillStyle = r() < 0.55 ? '#000' : '#fff'; ell(c, x + 12 + r() * (w - 24), y + 12 + r() * (TH - 24), 8 + r() * 22, 6 + r() * 14); c.fill(); }
          c.globalAlpha = 1;
          if (r() < 0.2) crack(c, r, x + 12 + r() * (w - 24), y + 12 + r() * (TH - 24), 30 + r() * 50, r() * TAU);
          if (r() < 0.12) { c.fillStyle = th.grout; const cx = r() < 0.5 ? x + 2 : x + w - 2, cy = r() < 0.5 ? y + 2 : y + TH - 2, s = 10 + r() * 14; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + (cx < x + 10 ? s : -s), cy); c.lineTo(cx, cy + (cy < y + 10 ? s : -s)); c.closePath(); c.fill(); }
          x += w;
        }
      }
      /* the path generations of feet have worn from door to door */
      c.lineCap = 'butt'; c.strokeStyle = 'rgba(255,255,255,0.028)';
      for (const lw of [260, 170, 90]) { c.lineWidth = lw; c.beginPath(); c.moveTo(CX, Y1); c.lineTo(CX, Y0); c.stroke(); }
      /* a ring cut into the middle of the floor */
      const R1 = bossRoom ? 330 : 250, R2 = bossRoom ? 262 : 196;
      for (const rad of [R1, R2]) {
        c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 6; c.beginPath(); c.arc(CX, CY, rad, 0, TAU); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.07)'; c.lineWidth = 2; c.beginPath(); c.arc(CX, CY + 3, rad, 0, TAU); c.stroke();
        c.strokeStyle = rgba(th.accent, bossRoom ? 0.3 : 0.14); c.lineWidth = 2; c.beginPath(); c.arc(CX, CY, rad, 0, TAU); c.stroke();
      }
      c.lineCap = 'round';
      for (let i = 0; i < 16; i++) {
        const a = i * TAU / 16 + 0.2, rm = (R1 + R2) / 2, x = CX + Math.cos(a) * rm, y = CY + Math.sin(a) * rm;
        c.save(); c.translate(x, y); c.rotate(a + Math.PI / 2);
        c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 4; c.beginPath();
        const kind = Math.floor(r() * 4);
        if (kind === 0) { c.moveTo(-9, 12); c.lineTo(0, -12); c.lineTo(9, 12); } else if (kind === 1) { c.moveTo(-8, -12); c.lineTo(-8, 12); c.moveTo(8, -12); c.lineTo(8, 12); c.moveTo(-8, 0); c.lineTo(8, 0); }
        else if (kind === 2) { c.arc(0, 0, 9, 0, TAU); c.moveTo(0, -14); c.lineTo(0, 14); } else { c.moveTo(-9, -10); c.lineTo(9, -10); c.lineTo(-9, 10); c.lineTo(9, 10); }
        c.stroke(); c.strokeStyle = rgba(th.accent, bossRoom ? 0.4 : 0.16); c.lineWidth = 1.6; c.stroke(); c.restore();
      }
      if (bossRoom) {
        c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = 5; c.beginPath();
        for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16, b = a + TAU * 3 / 8; c.moveTo(CX + Math.cos(a) * R2, CY + Math.sin(a) * R2); c.lineTo(CX + Math.cos(b) * R2, CY + Math.sin(b) * R2); }
        c.stroke(); c.strokeStyle = rgba(th.accent, 0.2); c.lineWidth = 1.6; c.stroke();
      }
      floorDecor(c, r, th, free);
      for (const h of g.haz) hazardArt(c, r, h, th);
      /* what the walls and pillars throw onto the floor */
      let gr = c.createLinearGradient(0, Y0, 0, Y0 + 90); gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(X0, Y0, X1 - X0, 90);
      gr = c.createLinearGradient(X0, 0, X0 + 60, 0); gr.addColorStop(0, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(X0, Y0, 60, Y1 - Y0);
      gr = c.createLinearGradient(X1, 0, X1 - 60, 0); gr.addColorStop(0, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(X1 - 60, Y0, 60, Y1 - Y0);
      gr = c.createLinearGradient(0, Y1, 0, Y1 - 44); gr.addColorStop(0, 'rgba(0,0,0,0.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(X0, Y1 - 44, X1 - X0, 44);
      for (const b of g.pillars) { c.fillStyle = 'rgba(0,0,0,0.2)'; c.fillRect(b.x - 8, b.y + b.h - 8, b.w + 26, 26); c.fillStyle = 'rgba(0,0,0,0.24)'; c.fillRect(b.x - 2, b.y + b.h - 4, b.w + 12, 14); c.fillRect(b.x + b.w, b.y + 4, 14, b.h); }
      c.restore();

      /* north wall: its face in brick, a coping along the top, the way on in the middle */
      const top = Y0 - WALLH;
      c.fillStyle = th.grout; c.fillRect(X0, top, X1 - X0, WALLH);
      for (let row = 0; row < 4; row++) for (let x = X0 - (row % 2) * 34; x < X1; x += 68) {
        const x0 = Math.max(X0, x + 1), x1 = Math.min(X1, x + 67), y = top + row * 24;
        c.fillStyle = shade(th.face, (r() - 0.5) * 0.17); c.fillRect(x0, y + 1, x1 - x0, 22);
        c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(x0, y + 1, x1 - x0, 2);
        c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x0, y + 20, x1 - x0, 3);
      }
      gr = c.createLinearGradient(0, top, 0, Y0); gr.addColorStop(0, 'rgba(0,0,0,0.42)'); gr.addColorStop(0.2, 'rgba(0,0,0,0.05)'); gr.addColorStop(1, 'rgba(0,0,0,0.5)'); c.fillStyle = gr; c.fillRect(X0, top, X1 - X0, WALLH);
      c.fillStyle = shade(th.face, -0.5); c.fillRect(X0, Y0 - 9, X1 - X0, 9); c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(X0, Y0 - 9, X1 - X0, 2);
      wallDecor(c, r, th);
      // the gate's frame and the dark beyond it (the bars themselves are drawn live)
      c.fillStyle = shade(th.trim, -0.3); c.fillRect(CX - DOOR - 22, top + 2, DOOR * 2 + 44, WALLH - 2);
      c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 2; for (let y = top + 24; y < Y0; y += 24) { c.beginPath(); c.moveTo(CX - DOOR - 22, y); c.lineTo(CX - DOOR, y); c.moveTo(CX + DOOR, y); c.lineTo(CX + DOOR + 22, y); c.stroke(); }
      c.fillStyle = 'rgba(255,255,255,0.1)'; c.fillRect(CX - DOOR - 22, top + 2, 3, WALLH - 2); c.fillRect(CX - DOOR - 22, top + 2, DOOR * 2 + 44, 3);
      c.fillStyle = '#040206'; c.fillRect(CX - DOOR, top + 12, DOOR * 2, WALLH - 12);
      for (let i = 0; i < 4; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.05 - i * 0.01) + ')'; c.fillRect(CX - DOOR + 10 + i * 12, Y0 - 12 - i * 16, DOOR * 2 - 20 - i * 24, 3); }
      // coping: the lit top edge of the wall
      c.fillStyle = shade(th.trim, -0.25); c.fillRect(X0 - 14, top - 12, X1 - X0 + 28, 16);
      c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(X0 - 14, top - 12, X1 - X0 + 28, 3);
      c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(X0 - 14, top + 1, X1 - X0 + 28, 3);
      for (let x = X0 - 14 + 76; x < X1; x += 76) { c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x, top - 12, 2, 14); }
      /* side and south walls: an inner lip where the wall top ends */
      for (const s of [0, 1]) {
        const x = s ? X1 : X0 - 14;
        c.fillStyle = shade(th.trim, -0.4); c.fillRect(x, top - 12, 14, Y1 - top + 26);
        c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(s ? x : x + 11, top - 12, 3, Y1 - top + 26);
        c.fillStyle = 'rgba(0,0,0,0.3)'; for (let y = top + 50; y < Y1; y += 70) c.fillRect(x, y, 14, 2);
      }
      c.fillStyle = shade(th.trim, -0.36); c.fillRect(X0 - 14, Y1, X1 - X0 + 28, 14);
      c.fillStyle = 'rgba(255,255,255,0.09)'; c.fillRect(X0 - 14, Y1, X1 - X0 + 28, 3);
      c.fillStyle = 'rgba(0,0,0,0.3)'; for (let x = X0 + 60; x < X1; x += 76) c.fillRect(x, Y1, 2, 14);
      // the door we came in by, shut behind us
      c.fillStyle = '#17100e'; c.fillRect(CX - DOOR, Y1, DOOR * 2, 40);
      c.fillStyle = '#3a2a20'; for (let i = 0; i < 6; i++) c.fillRect(CX - DOOR + 4 + i * (DOOR * 2 - 8) / 6, Y1 + 3, (DOOR * 2 - 8) / 6 - 3, 34);
      c.fillStyle = '#5c5560'; c.fillRect(CX - DOOR, Y1 + 8, DOOR * 2, 6); c.fillRect(CX - DOOR, Y1 + 26, DOOR * 2, 6);
      c.fillStyle = '#8c8494'; for (let i = 0; i < 6; i++) { c.fillRect(CX - DOOR + 14 + i * 36, Y1 + 9, 4, 4); c.fillRect(CX - DOOR + 14 + i * 36, Y1 + 27, 4, 4); }
      /* torch brackets */
      for (const t of TORCHES) {
        c.fillStyle = '#17131a'; c.strokeStyle = '#6d6470'; c.lineWidth = 2;
        if (t[2] === 0) { c.fillRect(t[0] - 4, t[1] + 6, 8, 26); c.beginPath(); c.moveTo(t[0] - 13, t[1] + 4); c.lineTo(t[0] + 13, t[1] + 4); c.lineTo(t[0] + 8, t[1] + 16); c.lineTo(t[0] - 8, t[1] + 16); c.closePath(); c.fill(); c.stroke(); }
        else { const s = t[2] === 1 ? 1 : -1; c.fillRect(t[0] - (s > 0 ? 22 : 0), t[1] + 2, 22, 8); c.beginPath(); c.arc(t[0], t[1] + 6, 13, 0, TAU); c.fill(); c.stroke(); }
      }
      /* the dark outside the room, then grain over everything */
      gr = c.createLinearGradient(0, 0, 0, top - 12); gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)'); c.fillStyle = gr; c.fillRect(0, 0, W, top - 12);
      gr = c.createLinearGradient(0, H, 0, Y1 + 14); gr.addColorStop(0, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0.15)'); c.fillStyle = gr; c.fillRect(0, Y1 + 14, W, H - Y1 - 14);
      gr = c.createLinearGradient(0, 0, X0 - 14, 0); gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(1, 'rgba(0,0,0,0.12)'); c.fillStyle = gr; c.fillRect(0, top - 12, X0 - 14, Y1 - top + 26);
      gr = c.createLinearGradient(W, 0, X1 + 14, 0); gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(1, 'rgba(0,0,0,0.12)'); c.fillStyle = gr; c.fillRect(X1 + 14, top - 12, X0 - 14, Y1 - top + 26);
      /* the pool each torch throws on the floor: baked here, breathed on by the darkness pass */
      for (const t of TORCHES) gfx.glow(c, t[0] + (t[2] === 1 ? 90 : t[2] === 2 ? -90 : 0), t[1] + (t[2] === 0 ? 120 : 0), 320, th.light, 0.11);
      c.fillStyle = c.createPattern(GRAIN, 'repeat'); c.fillRect(0, 0, W, H);

      const pc = art.pillars.getContext('2d');
      pc.setTransform(1, 0, 0, 1, 0, 0); pc.clearRect(0, 0, W, H);
      for (const b of g.pillars) { b.glow = []; pillarArt(pc, r, b, th); }
      pc.save(); pc.globalCompositeOperation = 'source-atop'; pc.fillStyle = pc.createPattern(GRAIN, 'repeat'); pc.fillRect(0, 0, W, H); pc.restore();

      /* the room's standing darkness, with the torches already burning holes in it */
      const a = art.amb.getContext('2d');
      a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'source-over'; a.globalAlpha = 1; a.clearRect(0, 0, W / 4, H / 4);
      a.fillStyle = 'rgba(' + th.dark[0] + ',' + th.dark[1] + ',' + th.dark[2] + ',' + th.amb + ')'; a.fillRect(0, 0, W / 4, H / 4);
      a.globalCompositeOperation = 'destination-out';
      const hole = (x, y, rad, al) => { a.globalAlpha = al; a.drawImage(LIGHT, (x - rad) / 4, (y - rad) / 4, rad / 2, rad / 2); };
      for (const t of TORCHES) hole(t[0] + (t[2] === 1 ? 70 : t[2] === 2 ? -70 : 0), t[1] + (t[2] === 0 ? 110 : 0), 400, 0.72);
      hole(CX, CY, bossRoom ? 620 : 520, bossRoom ? 0.4 : 0.22);
      for (const h of g.haz) if (h.type === 'lava') { const n = Math.max(1, Math.round(Math.max(h.w, h.h) / 160)); for (let i = 0; i < n; i++) hole(h.x + h.w * (h.w > h.h ? (i + 0.5) / n : 0.5), h.y + h.h * (h.w > h.h ? 0.5 : (i + 0.5) / n), 240, 0.75); }
      for (const b of g.pillars) for (let i = 0; i < b.glow.length; i += 2) hole(b.glow[i], b.glow[i + 1], 120, 0.5);
      a.globalAlpha = 1; a.globalCompositeOperation = 'source-over';
    }

    /* ---------- the room: walls, pillars, hazards ---------- */
    const inPillar = (x, y, m) => { for (const b of g.pillars) if (x > b.x - m && x < b.x + b.w + m && y > b.y - m && y < b.y + b.h + m) return true; return false; };
    function inHaz(x, y, m, type) {
      for (const h of g.haz) {
        if (type && h.type !== type) continue;
        if (h.type === 'lava') { if (x > h.x - m && x < h.x + h.w + m && y > h.y - m && y < h.y + h.h + m) return h; }
        else { const rx = (h.rx || h.r) + m, ry = (h.ry || h.r) + m, dx = (x - h.x) / rx, dy = (y - h.y) / ry; if (dx * dx + dy * dy < 1) return h; }
      }
      return null;
    }
    /* keep a circle inside the walls and out of the pillars; true if it touched something */
    function contain(o, r, doorOpen) {
      let hit = false;
      for (const b of g.pillars) {
        const nx = clamp(o.x, b.x, b.x + b.w), ny = clamp(o.y, b.y, b.y + b.h);
        const dx = o.x - nx, dy = o.y - ny, d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        hit = true;
        if (d2 > 0.01) { const d = Math.sqrt(d2); o.x = nx + dx / d * r; o.y = ny + dy / d * r; }
        else {            // centre is inside: leave by the nearest face
          const l = o.x - b.x, rt = b.x + b.w - o.x, t = o.y - b.y, bt = b.y + b.h - o.y, m = Math.min(l, rt, t, bt);
          if (m === l) o.x = b.x - r; else if (m === rt) o.x = b.x + b.w + r; else if (m === t) o.y = b.y - r; else o.y = b.y + b.h + r;
        }
      }
      if (o.x < X0 + r) { o.x = X0 + r; hit = true; } else if (o.x > X1 - r) { o.x = X1 - r; hit = true; }
      const top = doorOpen && Math.abs(o.x - CX) < DOOR - r ? Y0 - 70 : Y0 + r;
      if (o.y < top) { o.y = top; hit = true; } else if (o.y > Y1 - r) { o.y = Y1 - r; hit = true; }
      return hit;
    }
    /* how far a ray runs before a wall or pillar stops it */
    function rayLen(x, y, dx, dy, max) {
      let t = max;
      if (dx > 0) t = Math.min(t, (X1 - x) / dx); else if (dx < 0) t = Math.min(t, (X0 - x) / dx);
      if (dy > 0) t = Math.min(t, (Y1 - y) / dy); else if (dy < 0) t = Math.min(t, (Y0 - y) / dy);
      for (const b of g.pillars) {
        let t0 = 0, t1 = t, ok = true;
        for (let ax = 0; ax < 2 && ok; ax++) {
          const o = ax ? y : x, d = ax ? dy : dx, lo = ax ? b.y : b.x, hi = lo + (ax ? b.h : b.w);
          if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) ok = false; }
          else { let a = (lo - o) / d, c2 = (hi - o) / d; if (a > c2) { const s = a; a = c2; c2 = s; } t0 = Math.max(t0, a); t1 = Math.min(t1, c2); if (t0 > t1) ok = false; }
        }
        if (ok && t0 > 0) t = Math.min(t, t0);
      }
      return Math.max(0, t);
    }

    function buildRoom(depth, room) {
      g.depth = depth; g.room = room; g.theme = THEMES[depth];
      for (const k of ['foes', 'spawns', 'orbs', 'lobs', 'bolts', 'zones', 'haz', 'shocks', 'beams', 'urns', 'picks', 'embers', 'rings', 'arcs']) g[k].length = 0;
      g.flawless = true; g.waves = []; g.boss = null; g.gate = 0;
      const boss = room === ROOMS, th = g.theme, r = AG.u.rng(g.seed + depth * 7919 + room * 104729);
      g.pillars = boss || (depth === 0 && room === 1) ? [] : LAYOUTS[1 + Math.floor(r() * (LAYOUTS.length - 1))].map(o => ({ x: CX + o[0], y: CY + o[1], w: o[2], h: o[3], glow: [], dk: 'pillar' }));
      /* hazards: each depth has its own */
      const place = (m, make) => {
        for (let tries = 0; tries < 40; tries++) {
          const x = X0 + m + r() * (X1 - X0 - m * 2), y = Y0 + m + r() * (Y1 - Y0 - m * 2);
          if (inPillar(x, y, m * 0.8) || inHaz(x, y, m) || Math.hypot(x - CX, y - (Y1 - 70)) < m + 170 || Math.hypot(x - CX, y - Y0) < m + 150) continue;
          g.haz.push(make(x, y)); return;
        }
      };
      const vent = (x, y) => ({ type: 'vent', x, y, r: 64, t: r() * 3, state: 'idle', st: 1 + r() * 3 });
      if (th.id === 'crypt') { const n = boss ? 4 : depth === 0 && room === 1 ? 0 : room; for (let i = 0; i < n; i++) place(150, vent); }
      else if (th.id === 'cistern') { const n = boss ? 2 : 2 + (room > 2 ? 1 : 0); for (let i = 0; i < n; i++) place(190, (x, y) => ({ type: 'pool', x, y, rx: 120 + r() * 60, ry: 76 + r() * 34, seed: Math.floor(r() * 9999) })); }
      else if (th.id === 'frost') { const n = boss ? 2 : 2 + (room > 2 ? 1 : 0); for (let i = 0; i < n; i++) place(230, (x, y) => ({ type: 'ice', x, y, rx: 160 + r() * 70, ry: 100 + r() * 40, seed: Math.floor(r() * 9999) })); }
      else {
        if (boss) { g.haz.push({ type: 'lava', x: X0 + 50, y: CY - 190, w: 64, h: 380 }, { type: 'lava', x: X1 - 114, y: CY - 190, w: 64, h: 380 }); }
        else for (let i = 0; i < 2 + (room > 2 ? 1 : 0); i++) { const horiz = r() < 0.5, w = horiz ? 240 + r() * 120 : 60, h = horiz ? 60 : 200 + r() * 100; place(Math.max(w, h) / 2 + 70, (x, y) => ({ type: 'lava', x: x - w / 2, y: y - h / 2, w, h })); }
        for (let i = 0; i < (boss ? 2 : 1 + (room > 3 ? 1 : 0)); i++) place(150, vent);
      }
      /* urns against the walls */
      const spots = [[X0 + 60, Y0 + 70], [X1 - 60, Y0 + 70], [X0 + 60, Y1 - 60], [X1 - 60, Y1 - 60], [X0 + 150, Y0 + 60], [X1 - 150, Y0 + 60], [X0 + 56, CY - 60], [X1 - 56, CY + 40], [X0 + 150, Y1 - 54], [X1 - 150, Y1 - 54], [CX - 420, Y0 + 56], [CX + 420, Y0 + 56]];
      const nU = boss ? 2 : 3 + Math.floor(r() * 3);
      for (let i = 0; i < nU; i++) { const k = Math.floor(r() * spots.length), s = spots.splice(k, 1)[0]; if (!inPillar(s[0], s[1], 40) && !inHaz(s[0], s[1], 40)) g.urns.push({ x: s[0] + (r() - 0.5) * 16, y: s[1] + (r() - 0.5) * 10, r: 25, gold: false, v: Math.floor(r() * 3), t: r() * 6, dk: 'urn' }); }
      if (g.urns.length && (boss || room === 2 || room === 4 || (depth === 0 && room === 1))) g.urns[0].gold = true;

      if (boss) g.waves.push([th.boss]);
      else {
        const pool = [th.pool[0], th.pool[0], th.pool[0]];
        if (room >= 2 || depth > 0) pool.push(th.pool[1], th.pool[1]);
        if (room >= 3) pool.push(th.pool[2]);
        if (room >= 4) pool.push(th.pool[2], th.pool[1]);
        if (depth > 0 && room >= 2) pool.push(THEMES[depth - 1].pool[0], THEMES[depth - 1].pool[1]);
        if (depth === 3 && room >= 3) pool.push('shard', 'caster');
        const total = Math.min(4 + room + depth * 2, 14), nW = depth === 0 && room === 1 ? 1 : total > 9 ? 3 : 2, per = Math.ceil(total / nW);
        for (let w = 0; w < nW; w++) {
          const wave = []; let heavy = 0;
          for (let i = 0; i < per; i++) { let k = pool[Math.floor(r() * pool.length)]; if (KIND[k].hp >= 4 && ++heavy > 2) k = th.pool[0]; wave.push(k); }
          g.waves.push(wave);
        }
      }
      p.x = CX; p.y = Y1 - 70; p.vx = p.vy = 0; p.fa = -Math.PI / 2; p.dx = 0; p.dy = -1; p.dash = 0; p.slash = 0; p.ghost.length = 0;
      g.phase = 'fight'; g.phaseT = 0; g.fade = 1;
      buildArt();
      seedMotes();
      nextWave();
      if (!AG.demo && depth + 1 > save.best) { save.best = depth + 1; persist(); }
      banner.show(boss ? th.bossName : 'CHAMBER ' + room, boss ? BOSSTIP[depth] : th.name, boss ? KIND[th.boss].col : th.accent, boss ? 2.2 : 1.6);
    }
    const BOSSTIP = ['Strike when it tires against the wall', 'Mind where it lands', 'Move with the light, or through it', 'Dash through the rings'];
    function nextWave() {
      const wave = g.waves.shift();
      if (!wave) return;
      wave.forEach((kind, i) => {
        let x = CX, y = CY - 60;
        if (!KIND[kind].boss) for (let tries = 0; tries < 40; tries++) {
          x = rand(X0 + 90, X1 - 90); y = rand(Y0 + 90, Y1 - 90);
          if (Math.hypot(x - p.x, y - p.y) > 420 && !inPillar(x, y, 70) && !inHaz(x, y, 30, 'lava')) break;
        }
        g.spawns.push({ kind, x, y, t: 0.9 + i * 0.13, d: 0.9 + i * 0.13 });
      });
    }
    function makeFoe(kind, x, y) {
      const k = KIND[kind];
      let hp = k.hp;
      if (!k.boss && kind !== 'chip' && g.theme.pool.indexOf(kind) < 0) hp += 1;          // visitors from the depth above come tougher
      if (kind === 'wisp' && g.room >= 4) hp += 1;
      if (k.boss) hp = Math.round(hp * (1 + 0.06 * Math.min(10, g.boonN)));              // keepers take the measure of what the knight carries
      const f = { kind, x, y, vx: 0, vy: 0, r: k.r * SC, br: k.r, hp, hp0: hp, t: rand(6), state: 'move', st: rand(0.8, 1.6), cool: rand(1.2, 2.4), flash: 0, dx: 0, dy: 1, fa: Math.PI / 2, step: 0, spin: 0,
        burn: 0, burnT: 0, freeze: 0, daze: 0, inv: 0, air: 0, wispCd: 0, phase: 1, boss: !!k.boss, col: k.col, dk: 'foe', shots: 0, runs: 0, ax: 0, ay: 0, bt: 0, hop: 0, hopT: 0, clang: 0, tideHit: 0, sy: 0, lx: x, ly: y, ox: x, oy: y, beamA: 0, beamN: 0, beamDir: 1 };
      if (k.boss) { g.boss = f; f.st = 1.6; }
      if (kind === 'shard' || kind === 'chip') { const a = rand(TAU); f.dx = Math.cos(a); f.dy = Math.sin(a); f.st = rand(1.2, 2.2); }
      g.foes.push(f);
      return f;
    }
    function shoot(f, ang, speed, o) {
      g.orbs.push({ x: f.x + Math.cos(ang) * f.r * 0.8, y: f.y + Math.sin(ang) * f.r * 0.8, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, r: (o && o.r) || 15, t: 0, col: (o && o.col) || f.col, friendly: false, life: (o && o.life) || 8 });
    }
    function lob(f, tx, ty, kind, dur) {
      tx = clamp(tx, X0 + 60, X1 - 60); ty = clamp(ty, Y0 + 60, Y1 - 60);
      g.lobs.push({ x0: f.x, y0: f.y, x1: tx, y1: ty, t: 0, d: dur || 0.95, kind, col: f.col });
    }
    function call(name, sub, color) { g.call.t = 0; g.call.name = name; g.call.sub = sub; g.call.color = color; }

    /* ---------- relics and boons ---------- */
    function grant(type) {
      const pw = POWERS[type];
      if (!pw) return;
      if (pw.time) p[type] = pw.time;
      else if (type === 'aegis') { p.aegis = true; p.aegisFx = 1; }
      else if (type === 'nova') p.nova = Math.min(2, p.nova + 1);
      else p.mana = 3;
      g.score += 150;
      call(pw.name, pw.sub, pw.color); sfx.power(); AG.input.rumble(0.3, 0.6, 160);
      parts.ring(p.x, p.y, pw.color, 170, 0.5, 8); parts.burst(p.x, p.y, pw.color, 26, 520, { life: 0.6, size: 5, colors: [pw.color, '#fff'] });
    }
    function rollPower() {
      const pool = PTYPES.filter(t => !(t === 'aegis' && p.aegis) && !(t === 'nova' && p.nova >= 2) && !(t === 'flask' && p.mana > 2.2) && !(POWERS[t].time && p[t] > 4));
      return pool.length ? pick(pool) : 'fury';
    }
    function takeBoon(id) {
      if (!BOON[id]) return;
      g.boon[id] = (g.boon[id] || 0) + 1; g.boonN++;
      if (id === 'heart') { g.maxHearts++; g.hearts = g.maxHearts; }
    }
    function boonChoices() {
      const pool = BOONS.filter(b => (g.boon[b.id] || 0) < b.max && (b.need === undefined || save.bosses[b.need] > 0 || AG.demo));
      const out = [];
      while (out.length < 3 && pool.length) out.push(pool.splice(randi(0, pool.length - 1), 1)[0]);
      return out;
    }
    function heal(n) { const was = g.hearts; g.hearts = Math.min(g.maxHearts, g.hearts + n); if (g.hearts > was) { pops.add(p.x, p.y - 60, '+' + (g.hearts - was), C.heart, 40); parts.burst(p.x, p.y, C.heart, 18, 380, { life: 0.5, size: 4 }); } }
    function dropPick(x, y, type) { g.picks.push({ x, y, type, t: 0, vy: -260, z: 0, dk: 'pick' }); }
    function breakUrn(u) {
      if (u.dead) return;
      u.dead = true;
      const th = g.theme;
      parts.burst(u.x, u.y - 10, shade(th.trim, 0.1), 16, 460, { life: 0.5, size: 5, g: 900, colors: [shade(th.trim, 0.2), shade(th.trim, -0.3), '#fff'] });
      sfx.land(); sfx.tick(520); fx.shake(0.08);
      if (u.gold) dropPick(u.x, u.y, rollPower());
      else if (chance(0.16)) dropPick(u.x, u.y, rollPower());
      else if (g.hearts < g.maxHearts && chance(0.26)) dropPick(u.x, u.y, 'heart');
      else for (let i = 0, n = randi(3, 5); i < n; i++) { const a = rand(TAU), s = rand(120, 320); g.embers.push({ x: u.x, y: u.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0 }); }
      g.score += 30;
    }

    /* ---------- giving and taking blows ---------- */
    function hurtPlayer(fromX, fromY, why) {
      if (p.inv > 0 || p.dash > 0 || (g.phase !== 'fight' && g.phase !== 'clear') || g.god) return false;
      g.hurts[why] = (g.hurts[why] || 0) + 1;         // what is doing the damage, for tuning
      if (p.aegis) {
        p.aegis = false; p.aegisFx = 1; p.inv = 0.9;
        sfx.bump(); sfx.tick(1800); fx.shake(0.3); fx.flash(POWERS.aegis.color, 0.2); AG.input.rumble(0.6, 0.4, 160);
        parts.ring(p.x, p.y, POWERS.aegis.color, 190, 0.5, 9); parts.burst(p.x, p.y, POWERS.aegis.color, 26, 620, { life: 0.5, size: 5, colors: [POWERS.aegis.color, '#fff'] });
        pops.add(p.x, p.y - 60, 'AEGIS', POWERS.aegis.color, 32);
        return false;
      }
      g.hearts--; p.inv = 1.3; g.mult = 1; g.flawless = false;
      const d = Math.hypot(p.x - fromX, p.y - fromY) || 1;
      p.vx = (p.x - fromX) / d * 620; p.vy = (p.y - fromY) / d * 620; p.lunge = 0.16;
      sfx.hurt(); fx.shake(0.6); fx.flash('#ff4d6d', 0.28); fx.hitstop(0.08); AG.input.rumble(1, 0.8, 320);
      parts.burst(p.x, p.y, C.hero, 24, 600, { life: 0.5, size: 5 });
      if (g.boon.thorn && g.hearts > 0) blast(p.x, p.y, 280, 2, '#9be85a', 300);
      if (g.hearts <= 0) {
        g.phase = 'dead'; g.phaseT = 0;
        parts.burst(p.x, p.y, C.hero, 70, 900, { life: 1, size: 6, colors: [C.hero, '#fff', C.ember] });
        parts.ring(p.x, p.y, C.hero, 260, 0.7, 10);
        sfx.bigBoom(); banner.show('THE KEEP HOLDS', g.theme.name + ' \u00b7 chamber ' + g.room, '#ff4d6d', 2.4);
        persist();
      }
      return true;
    }
    /* a burst that hurts every foe in reach and sweeps away their shots */
    function blast(x, y, rad, dmg, col, sweep) {
      parts.ring(x, y, col, rad, 0.45, 12); parts.ring(x, y, '#fff', rad * 0.7, 0.3, 5);
      parts.burst(x, y, col, 30, rad * 2.6, { life: 0.5, size: 5, colors: [col, '#fff'] });
      for (const f of g.foes) {
        if (f.dead) continue;
        const dx = f.x - x, dy = f.y - y, d = Math.hypot(dx, dy) || 1;
        if (d < rad + f.r) { if (!f.boss) f.daze = Math.max(f.daze, 1.1); strike(f, dmg, dx / d, dy / d, 'blast'); }
      }
      if (sweep) for (let i = g.orbs.length - 1; i >= 0; i--) { const o = g.orbs[i]; if (!o.friendly && Math.hypot(o.x - x, o.y - y) < sweep) { parts.burst(o.x, o.y, o.col, 5, 200, { life: 0.25, size: 3 }); g.orbs.splice(i, 1); } }
    }
    function slay(f) {
      if (f.dead) return;
      f.dead = true; g.kills++;
      const col = f.col, boss = f.boss;
      const pts = KIND[f.kind].pts * g.mult;
      g.score += pts; pops.add(f.x, f.y - f.r - 10, AG.u.fmt(pts), col, boss ? 54 : 34);
      g.mult = Math.min(8, g.mult + 1);
      parts.burst(f.x, f.y, col, boss ? 110 : 22, boss ? 1100 : 560, { life: boss ? 1.2 : 0.55, size: boss ? 7 : 5, colors: [col, '#fff', C.ember] });
      parts.burst(f.x, f.y, '#2a2230', boss ? 30 : 8, boss ? 420 : 240, { life: boss ? 1.4 : 0.7, size: boss ? 26 : 14, kind: 'dot', drag: 3 });
      parts.ring(f.x, f.y, col, boss ? 420 : 100, boss ? 0.9 : 0.35, boss ? 14 : 6);
      const n = boss ? 28 : f.kind === 'chip' ? 1 : randi(1, 3);
      for (let i = 0; i < n; i++) { const a = rand(TAU), s = rand(120, boss ? 680 : 320); g.embers.push({ x: f.x, y: f.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0 }); }
      if (g.boon.feast && ++g.feast >= 12) { g.feast = 0; heal(1); }
      if (boss) { slayBoss(f); return; }
      sfx.boom((f.x / W) * 1.4 - 0.7); fx.shake(0.16); AG.input.rumble(0.3, 0.6, 100);
      if (f.kind === 'shard') for (let i = 0; i < 2; i++) { const c2 = makeFoe('chip', f.x + rand(-20, 20), f.y + rand(-20, 20)); c2.inv = 0.25; }
      if (f.kind === 'imp') {           // its own powder goes off among its friends
        parts.ring(f.x, f.y, '#ffb347', 190, 0.4, 12); fx.shake(0.25);
        for (const o of g.foes) if (!o.dead && o !== f) { const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy) || 1; if (d < 190 + o.r) strike(o, 2, dx / d, dy / d, 'blast'); }
      }
      if (KIND[f.kind].hp >= 3 && chance(0.07)) dropPick(f.x, f.y, rollPower());
      if (g.boon.chain) {               // lightning to the nearest thing still standing
        let best = null, bd = 460;
        for (const o of g.foes) if (!o.dead && !o.air) { const d = Math.hypot(o.x - f.x, o.y - f.y); if (d < bd) { bd = d; best = o; } }
        if (best) { g.arcs.push({ x0: f.x, y0: f.y, x1: best.x, y1: best.y, t: 0.22, seed: rand(99) }); sfx.tick(2200); strike(best, g.boon.chain, (best.x - f.x) / (bd || 1), (best.y - f.y) / (bd || 1), 'arc'); }
      }
    }
    function slayBoss(f) {
      g.wardens++; g.boss = null;
      sfx.bigBoom(); fx.shake(1); fx.flash(f.col, 0.4); fx.hitstop(0.14); AG.input.rumble(1, 1, 700);
      g.orbs.length = 0; g.lobs.length = 0; g.shocks.length = 0; g.beams.length = 0; g.spawns.length = 0;
      for (let i = g.zones.length - 1; i >= 0; i--) if (!g.zones[i].friendly) g.zones.splice(i, 1);
      for (const o of g.foes) if (!o.dead && o !== f) { o.hp = 0; slay(o); }
      heal(2);
      if (!AG.demo) { save.bosses[g.depth]++; if (g.depth === DEPTHS - 1) { save.wins++; save.best = DEPTHS + 1; } persist(); }
    }
    function strike(f, dmg, ux, uy, src) {
      if (f.dead || f.inv > 0 || f.air > 0) return false;
      if (f.kind === 'shell' && src === 'sword' && f.state !== 'rest' && f.freeze <= 0 && f.daze <= 0 && Math.abs(angDiff(Math.atan2(-uy, -ux), f.fa)) < 1.05) {
        f.vx += ux * 160; f.vy += uy * 160; f.clang = 0.2;       // the shell turns it
        parts.burst(f.x - ux * f.r, f.y - uy * f.r, '#fff', 8, 420, { life: 0.25, size: 3 }); sfx.tick(640); sfx.bump();
        return false;
      }
      if (f.boss && (f.state === 'stun' || f.state === 'tired' || f.state === 'spent' || (f.state === 'after' && f.shots >= f.phase))) dmg *= 1.5;
      f.hp -= dmg; f.flash = 0.12;
      const kb = f.boss ? 30 : f.kind === 'golem' || f.kind === 'slag' ? 110 : f.state === 'charge' ? 0 : 400;
      f.vx += ux * kb; f.vy += uy * kb;
      parts.burst(f.x - ux * f.r * 0.5, f.y - uy * f.r * 0.5, src === 'sword' || src === 'big' ? C.blade : f.col, 9, 420, { life: 0.3, size: 4 });
      if (dmg >= 2 && f.hp > 0) pops.add(f.x + rand(-16, 16), f.y - f.r - 4, String(Math.round(dmg)), '#fff', 26);
      sfx.hit((f.x / W) * 1.4 - 0.7); if (src === 'sword' || src === 'big') { fx.hitstop(0.04); AG.input.rumble(0.25, 0.5, 70); }
      if (g.boon.brand && (src === 'sword' || src === 'big')) f.burn = 3;
      if (g.boon.rime && src === 'big' && !f.boss) f.freeze = 1.8;
      if (f.hp <= 0) slay(f);
      return true;
    }

    /* ---------- the knight ---------- */
    const NOB = {};
    function nearestFoe(x, y, max, cone, fa) {
      let best = null, bd = max;
      for (const f of g.foes) {
        if (f.dead || f.air > 0) continue;
        const d = Math.hypot(f.x - x, f.y - y) - f.r;
        if (d < bd && (!cone || Math.abs(angDiff(Math.atan2(f.y - y, f.x - x), fa)) < cone)) { bd = d; best = f; }
      }
      return best;
    }
    function heroUpdate(dt, ctl) {
      const hit = ctl.hit || NOB, pad = ctl.pad || NOB;
      const swordHit = hit.a || hit.rb || (ctl.fireHit && !hit.x && !hit.rt), swordHeld = pad.a || pad.rb || (ctl.fire && !pad.x && !pad.rt);
      const dashHit = hit.b || hit.lb || (ctl.altHit && !hit.y && !hit.lt), spellHit = hit.x || hit.rt, novaHit = hit.y || hit.lt;
      p.inv = Math.max(0, p.inv - dt); p.cool = Math.max(0, p.cool - dt); p.dashCool = Math.max(0, p.dashCool - dt);
      p.comboT = Math.max(0, p.comboT - dt); if (p.comboT <= 0) p.combo = 0;
      p.lunge = Math.max(0, p.lunge - dt); p.cast = Math.max(0, p.cast - dt); p.aimT = Math.max(0, p.aimT - dt); p.aegisFx = Math.max(0, p.aegisFx - dt * 2);
      for (const k of ['fury', 'haste', 'storm']) if (p[k] > 0) { p[k] -= dt; if (p[k] <= 0) { p[k] = 0; sfx.tick(500); } }
      p.mana = Math.min(3, p.mana + dt * 0.035);

      const mag = Math.hypot(ctl.mx, ctl.my), rmag = Math.hypot(ctl.rx || 0, ctl.ry || 0);
      if (rmag > 0.4) { p.aim = Math.atan2(ctl.ry, ctl.rx); p.aimT = 0.5; }
      if (p.slash <= 0) {
        if (p.aimT > 0) { p.fa = p.aim; if (mag <= 0.25) { p.dx = Math.cos(p.aim); p.dy = Math.sin(p.aim); } }
        if (mag > 0.25) { p.dx = ctl.mx / mag; p.dy = ctl.my / mag; if (p.aimT <= 0) p.fa = Math.atan2(p.dy, p.dx); }
      }
      /* what is underfoot */
      const hz = inHaz(p.x, p.y, -6);
      let slow = 1, grip = 16;
      if (hz && p.dash <= 0) {
        if (hz.type === 'pool') { slow = 0.56; if (mag > 0.3 && chance(dt * 9)) parts.add({ x: p.x + rand(-20, 20), y: p.y + rand(4, 22), color: '#aef5e6', kind: 'ring', r0: 4, r1: 30, life: 0.5, size: 3, drag: 0 }); }
        else if (hz.type === 'ice') grip = 2.3;
        else if (hz.type === 'lava') hurtPlayer(hz.x + hz.w / 2, hz.y + hz.h / 2, 'lava');
        else if (hz.type === 'vent' && hz.state === 'burst') hurtPlayer(hz.x, hz.y, 'vent');
      }
      for (const z of g.zones) if (z.type === 'slime' && Math.hypot(p.x - z.x, p.y - z.y) < z.r && p.dash <= 0) slow = 0.56;
      p.slow = slow; p.ice = grip < 10 ? 1 : 0;

      if (dashHit && p.dash <= 0 && p.dashCool <= 0 && g.phase !== 'dead') {
        p.dash = g.boon.step ? 0.24 : 0.19; p.dashCool = (g.boon.step ? 0.32 : 0.6) * (p.haste > 0 ? 0.45 : 1); p.slash = 0; p.wakeD = 0; p.tide = 0;
        if (mag > 0.25) { p.dx = ctl.mx / mag; p.dy = ctl.my / mag; p.fa = Math.atan2(p.dy, p.dx); }
        sfx.dash(); AG.input.rumble(0.2, 0.5, 110);
        parts.ring(p.x, p.y, C.hero, 70, 0.3, 5);
      }
      if ((swordHit || (swordHeld && p.combo > 0)) && p.cool <= 0 && p.dash <= 0) {
        p.combo = p.combo % 3 + 1; p.comboT = 0.55;
        const big = p.combo === 3, quick = p.fury > 0 ? 0.74 : 1;
        if (p.aimT <= 0 && mag <= 0.25) { const f = nearestFoe(p.x, p.y, 260, 1.9, p.fa); if (f) { p.fa = Math.atan2(f.y - p.y, f.x - p.x); p.dx = Math.cos(p.fa); p.dy = Math.sin(p.fa); } }
        p.dur = big ? 0.24 : 0.16; p.slash = p.dur; p.cool = (big ? 0.42 : 0.24) * quick; p.hit.length = 0; p.swing = p.combo === 2 ? -1 : 1;
        p.vx = Math.cos(p.fa) * (big ? 120 : 300); p.vy = Math.sin(p.fa) * (big ? 120 : 300); p.lunge = 0.1;
        sfx.slash(); if (big) sfx.dash();
        if (p.storm > 0) { const f = nearestFoe(p.x, p.y, 760), a = f ? Math.atan2(f.y - p.y, f.x - p.x) : p.fa; g.bolts.push({ kind: 'spark', x: p.x + Math.cos(a) * 40, y: p.y + Math.sin(a) * 40, vx: Math.cos(a) * 1350, vy: Math.sin(a) * 1350, r: 12, dmg: 1 + (g.boon.edge || 0), pierce: 0, t: 0, life: 0.8, hit: [] }); sfx.shoot((p.x / W) * 1.4 - 0.7); }
        if (big && g.boon.wave) g.bolts.push({ kind: 'wave', x: p.x + Math.cos(p.fa) * 60, y: p.y + Math.sin(p.fa) * 60, vx: Math.cos(p.fa) * 880, vy: Math.sin(p.fa) * 880, r: 62, dmg: 2 + (g.boon.edge || 0), pierce: 99, t: 0, life: 0.62, hit: [] });
      }
      if (spellHit && p.dash <= 0 && g.phase !== 'dead') {
        if (p.mana >= 1) {
          p.mana -= 1; p.cast = 0.3;
          let a = p.fa;
          if (p.aimT <= 0) { const f = nearestFoe(p.x, p.y, 900, 0.6, p.fa) || (mag <= 0.25 ? nearestFoe(p.x, p.y, 900) : null); if (f) a = Math.atan2(f.y - p.y, f.x - p.x); }
          if (p.slash <= 0) { p.fa = a; p.dx = Math.cos(a); p.dy = Math.sin(a); }
          g.bolts.push({ kind: 'fire', x: p.x + Math.cos(a) * 44, y: p.y + Math.sin(a) * 44, vx: Math.cos(a) * 1150, vy: Math.sin(a) * 1150, r: 18, dmg: 3, pierce: g.boon.tome ? 2 : 0, t: 0, life: 1.4, hit: [] });
          sfx.shoot((p.x / W) * 1.4 - 0.7); sfx.dash(); AG.input.rumble(0.3, 0.3, 90);
          parts.burst(p.x + Math.cos(a) * 44, p.y + Math.sin(a) * 44, C.ember, 10, 300, { life: 0.3, size: 4, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300 });
        } else { sfx.tick(300); p.dry = 0.4; }
      }
      p.dry = Math.max(0, (p.dry || 0) - dt);
      if (novaHit && p.nova > 0 && g.phase !== 'dead') {
        p.nova--; p.inv = Math.max(p.inv, 0.5);
        blast(p.x, p.y, 400, 3, POWERS.nova.color, 480);
        sfx.bigBoom(); fx.shake(0.6); fx.flash(POWERS.nova.color, 0.3); AG.input.rumble(0.9, 0.9, 300);
        g.novaFx = 0.5; g.novaX = p.x; g.novaY = p.y;
      }

      const sp = 440 * (p.haste > 0 ? 1.32 : 1) * slow;
      if (p.dash > 0) {
        p.dash -= dt; const step = 1180 * dt; p.x += p.dx * step; p.y += p.dy * step; p.vx = p.dx * 300; p.vy = p.dy * 300;
        parts.add({ x: p.x + rand(-14, 14), y: p.y + rand(-14, 14), color: C.hero, life: 0.3, size: 5, kind: 'dot', drag: 0 });
        if (g.boon.wake) { p.wakeD = (p.wakeD || 0) + step; if (p.wakeD > 46) { p.wakeD = 0; g.zones.push({ type: 'fire', x: p.x, y: p.y, r: 46, t: 0, life: 1.7, friendly: true, tick: 0 }); } }
        if (g.boon.tide) for (const f of g.foes) {
          if (f.dead || f.boss || f.air > 0) continue;
          if (Math.hypot(f.x - p.x, f.y - p.y) < f.r + 90) { f.x += p.dx * step * 0.85; f.y += p.dy * step * 0.85; f.daze = Math.max(f.daze, 1.3); if (f.state === 'charge') f.state = 'move'; if (!f.tideHit) { f.tideHit = 1; strike(f, 1, p.dx, p.dy, 'blast'); } }
        }
        if (p.dash <= 0) for (const f of g.foes) f.tideHit = 0;
      } else if (p.lunge > 0 || p.slash > 0) {
        p.vx = damp(p.vx, ctl.mx * 150 * slow, 9, dt); p.vy = damp(p.vy, ctl.my * 150 * slow, 9, dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
      } else {
        p.vx = damp(p.vx, ctl.mx * sp, grip, dt); p.vy = damp(p.vy, ctl.my * sp, grip, dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      const mv = Math.hypot(p.vx, p.vy);
      p.walk += dt * (mv > 40 ? 6 + mv * 0.016 : 0);
      contain(p, PR, g.phase === 'clear');
      for (const u of g.urns) {         // urns are solid until broken
        if (u.dead) continue;
        const dx = p.x - u.x, dy = p.y - u.y, d = Math.hypot(dx, dy) || 1, min = PR + u.r - 6;
        if (d < min) { if (p.dash > 0) breakUrn(u); else { p.x = u.x + dx / d * min; p.y = u.y + dy / d * min; } }
      }
      /* afterimages while dashing or quickened */
      p.ghostT = (p.ghostT || 0) - dt;
      if ((p.dash > 0 || (p.haste > 0 && mv > 200)) && p.ghostT <= 0) { p.ghostT = p.dash > 0 ? 0.025 : 0.05; p.ghost.push({ x: p.x, y: p.y, fa: p.fa, t: 0.28 }); if (p.ghost.length > 10) p.ghost.shift(); }
      for (let i = p.ghost.length - 1; i >= 0; i--) { p.ghost[i].t -= dt; if (p.ghost[i].t <= 0) p.ghost.splice(i, 1); }

      /* ---- the blade ---- */
      if (p.slash > 0) {
        p.slash -= dt;
        const big = p.combo === 3, k = g.boon.reach ? 1.2 : 1, reach = (big ? 235 : 205) * k, half = big ? Math.PI : g.boon.reach ? 1.55 : 1.25;
        const dmg = (1 + (g.boon.edge || 0)) * (big ? 2 : 1) * (p.fury > 0 ? 2 : 1);
        for (const f of g.foes) {
          if (f.dead || f.air > 0 || p.hit.indexOf(f) >= 0) continue;
          const dx = f.x - p.x, dy = f.y - p.y, d = Math.hypot(dx, dy) || 1;
          if (d > reach + f.r) continue;
          if (!big && d > f.r + 40 && Math.abs(angDiff(Math.atan2(dy, dx), p.fa)) > half) continue;
          p.hit.push(f);
          strike(f, dmg, dx / d, dy / d, big ? 'big' : 'sword');
        }
        for (let i = g.orbs.length - 1; i >= 0; i--) {
          const o = g.orbs[i]; if (o.friendly) continue;
          const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy);
          if (d < reach + 10 && (big || Math.abs(angDiff(Math.atan2(dy, dx), p.fa)) < half)) {
            g.score += 25; parts.burst(o.x, o.y, o.col, 8, 300, { life: 0.3, size: 3 }); sfx.tick(1500);
            if (g.boon.mirror) { o.friendly = true; o.vx = -o.vx * 1.4; o.vy = -o.vy * 1.4; o.t = 0; o.col = C.orb; } else g.orbs.splice(i, 1);
          }
        }
        for (const u of g.urns) { if (u.dead) continue; const dx = u.x - p.x, dy = u.y - p.y, d = Math.hypot(dx, dy); if (d < reach * 0.82 + u.r && (big || d < 70 || Math.abs(angDiff(Math.atan2(dy, dx), p.fa)) < half)) breakUrn(u); }
      }
      /* ---- ward lights: embers that circle and burn ---- */
      if (g.boon.wisp) {
        p.wispA += dt * 3.3;
        for (let i = 0; i < g.boon.wisp; i++) {
          const a = p.wispA + i * Math.PI, wx = p.x + Math.cos(a) * 96, wy = p.y + Math.sin(a) * 96;
          for (const f of g.foes) { if (f.dead || f.wispCd > 0 || f.air > 0) continue; const d = Math.hypot(f.x - wx, f.y - wy); if (d < f.r + 18) { f.wispCd = 0.55; strike(f, 1, (f.x - p.x) / (d + 60), (f.y - p.y) / (d + 60), 'wisp'); } }
          for (let k = g.orbs.length - 1; k >= 0; k--) { const o = g.orbs[k]; if (!o.friendly && Math.hypot(o.x - wx, o.y - wy) < o.r + 20) { parts.burst(o.x, o.y, C.gold, 6, 240, { life: 0.25, size: 3 }); g.orbs.splice(k, 1); } }
        }
      }
    }

    /* ---------- dust, embers, snow ---------- */
    const motes = [];
    function seedMotes() { motes.length = 0; for (let i = 0; i < 46; i++) motes.push({ x: rand(X0, X1), y: rand(Y0 - 60, Y1), s: rand(1.4, 3.4), ph: rand(TAU), sp: rand(0.5, 1.2) }); }
    function motesUpdate(dt) {
      const id = g.theme.id;
      for (const m of motes) {
        m.ph += dt * m.sp;
        if (id === 'crypt' || id === 'forge') { m.y -= (18 + m.s * 9) * dt * (id === 'forge' ? 1.8 : 1); m.x += Math.sin(m.ph * 1.7) * 14 * dt; if (m.y < Y0 - 80) { m.y = Y1; m.x = rand(X0, X1); } }
        else if (id === 'frost') { m.y += (26 + m.s * 12) * dt; m.x += (18 + Math.sin(m.ph) * 16) * dt; if (m.y > Y1) { m.y = Y0 - 70; m.x = rand(X0 - 100, X1); } }
        else { m.x += Math.sin(m.ph) * 8 * dt; m.y += Math.cos(m.ph * 0.7) * 6 * dt; }
      }
      if (id === 'cistern' && chance(dt * 2.2)) { const h = g.haz.length && chance(0.6) ? pick(g.haz) : null; parts.add({ x: h ? h.x + rand(-0.6, 0.6) * h.rx : rand(X0 + 40, X1 - 40), y: h ? h.y + rand(-0.6, 0.6) * h.ry : rand(Y0 + 40, Y1 - 40), color: '#7fd9c8', kind: 'ring', r0: 3, r1: h ? 44 : 22, life: 0.9, size: 2.5, drag: 0 }); }
    }

    /* ---------- the keepers of each depth ---------- */
    const mv = { tx: 0, ty: 0, harm: true };
    function shock(x, y, v, max, col) { g.shocks.push({ x, y, r: 70, v, max, w: 38, col, hit: false }); }
    function icicle(x, y, life) { g.zones.push({ type: 'icicle', x: clamp(x, X0 + 50, X1 - 50), y: clamp(y, Y0 + 50, Y1 - 50), r: 72, t: 0, life: life || 1.05 }); }
    function summon(f, kind, n) {
      let live = 0; for (const o of g.foes) if (!o.dead) live++;
      n = Math.min(n, 7 - live - g.spawns.length);
      for (let i = 0; i < n; i++) { const a = rand(TAU), sx = clamp(f.x + Math.cos(a) * (f.r + 110), X0 + 70, X1 - 70), sy = clamp(f.y + Math.sin(a) * (f.r + 110), Y0 + 70, Y1 - 70); g.spawns.push({ kind, x: sx, y: sy, t: 0.6 + i * 0.1, d: 0.6 + i * 0.1 }); }
      if (n > 0) sfx.alarm();
    }
    function chargeStates(f, dt, ux, uy, speed, windNext, stunT) {      // shared by the warden and the forgemaster
      if (f.state === 'wind') {
        if (f.st > 0.18) { f.dx = ux; f.dy = uy; f.fa = Math.atan2(uy, ux); }
        if (f.st <= 0) { f.state = 'charge'; f.st = 1.0; sfx.dash(); }
        return true;
      }
      if (f.state === 'charge') { f.vx = f.dx * speed; f.vy = f.dy * speed; if (f.st <= 0) { f.state = 'stun'; f.st = 0.5; } return true; }
      if (f.state === 'stun') {
        mv.harm = false;
        if (f.st <= 0) { if (--f.runs > 0) { f.state = 'wind'; f.st = windNext; } else { f.state = 'move'; f.st = 1.5; } }
        return true;
      }
      return false;
    }
    function bossUpdate(f, dt, d, ux, uy) {
      const ph = f.hp > f.hp0 * 0.66 ? 1 : f.hp > f.hp0 * 0.33 ? 2 : 3, th = g.theme;
      if (ph > f.phase) {
        f.phase = ph; f.inv = 1.3; f.state = 'rage'; f.st = 1.3; f.air = 0; f.vx = f.vy = 0;
        for (let i = g.orbs.length - 1; i >= 0; i--) if (!g.orbs[i].friendly) g.orbs.splice(i, 1);
        parts.ring(f.x, f.y, f.col, 460, 0.7, 14); parts.burst(f.x, f.y, f.col, 50, 900, { life: 0.8, size: 6, colors: [f.col, '#fff'] });
        fx.shake(0.6); fx.flash(f.col, 0.22); sfx.bigBoom(); AG.input.rumble(0.8, 0.8, 400);
        call(th.bossName, ph === 2 ? 'grows furious' : 'will not fall quietly', f.col);
        for (const h of g.haz) if (h.type === 'vent') { h.state = 'warn'; h.st = 1.1; }
      }
      mv.tx = 0; mv.ty = 0; mv.harm = true;
      if (f.state === 'rage') { if (f.st <= 0) { f.state = 'move'; f.st = 0.7; } return; }

      if (f.kind === 'warden') {
        if (chargeStates(f, dt, ux, uy, 900 + ph * 50, 0.6, 1.2)) return;
        if (f.state === 'move') {
          const s = 110 + ph * 16, orbit = d > 420 ? 1 : d < 300 ? -1 : 0;
          mv.tx = ux * s * orbit - uy * s * 0.8; mv.ty = uy * s * orbit + ux * s * 0.8; f.fa = Math.atan2(uy, ux);
          if (f.st <= 0) {
            f.step = (f.step + 1) % 3;
            if (f.step === 1) { f.state = 'burst'; f.st = 1.5 + (ph > 2 ? 0.45 : 0); f.bt = f.st; f.shots = 0; }
            else if (f.step === 2) { summon(f, 'wisp', 1 + ph); f.st = 1.7; }
            else { f.state = 'wind'; f.st = 0.8; f.runs = 1 + ph; }
          }
        } else if (f.state === 'burst') {
          const due = Math.floor((f.bt - f.st) / 0.45), vol = ph > 2 ? 4 : 3;
          if (due > f.shots && f.shots < vol) { f.shots++; const n = 10 + ph * 2, off = f.shots * 0.26 + f.t; for (let i = 0; i < n; i++) shoot(f, off + i * TAU / n, 290 + ph * 16); sfx.shootSoft(0); fx.shake(0.1); }
          if (f.st <= 0) { f.state = 'move'; f.st = 1.5; }
        }
      } else if (f.kind === 'sump') {
        if (f.state === 'move') {
          f.fa = Math.atan2(uy, ux);
          f.hopT = (f.hopT || 0) - dt;
          if (f.hopT <= 0) { f.hopT = 1.05 - ph * 0.1; const s = d > 260 ? 300 : 0; f.vx = ux * s; f.vy = uy * s; f.hop = 0.35; }
          if (f.st <= 0) {
            f.step = (f.step + 1) % 3;
            if (f.step === 1) { f.state = 'crouch'; f.st = 0.6; f.runs = ph; f.lx = p.x; f.ly = p.y; }
            else if (f.step === 2) { f.state = 'spit'; f.shots = 0; f.bt = 0; f.runs = 3 + ph * 2; }
            else { summon(f, 'leech', ph > 1 ? 3 : 2); if (ph > 2) { const gap = rand(TAU); for (let i = 0; i < 20; i++) { const a = i * TAU / 20; if (Math.abs(angDiff(a, gap)) > 0.5) shoot(f, a, 260); } } f.st = 1.6; }
          }
        } else if (f.state === 'crouch') {
          if (f.st > 0.25) { f.lx = clamp(p.x, X0 + 130, X1 - 130); f.ly = clamp(p.y, Y0 + 130, Y1 - 130); }
          if (f.st <= 0) { f.state = 'air'; f.st = 0.78; f.bt = 0.78; f.air = 1; f.ox = f.x; f.oy = f.y; sfx.jump(); }
        } else if (f.state === 'air') {
          const k = AG.u.smooth(clamp(1 - f.st / f.bt, 0, 1)); f.x = lerp(f.ox, f.lx, k); f.y = lerp(f.oy, f.ly, k); f.vx = f.vy = 0;
          if (f.st <= 0) {
            f.air = 0; f.x = f.lx; f.y = f.ly;
            shock(f.x, f.y, 480, 720, f.col); parts.burst(f.x, f.y, '#7fd9c8', 40, 800, { life: 0.6, size: 5 }); parts.ring(f.x, f.y, f.col, 260, 0.4, 12);
            sfx.boom(0); sfx.splash(); fx.shake(0.55); AG.input.rumble(0.8, 0.5, 220);
            if (Math.hypot(p.x - f.x, p.y - f.y) < f.r + 50) hurtPlayer(f.x, f.y, 'leap');
            if (--f.runs > 0) { f.state = 'crouch'; f.st = 0.62; } else { f.state = 'tired'; f.st = 1.7; }
          }
        } else if (f.state === 'tired') { mv.harm = false; if (f.st <= 0) { f.state = 'move'; f.st = 1.2; } }
        else if (f.state === 'spit') {
          f.bt -= dt;
          if (f.bt <= 0) { f.bt = 0.26; f.shots++; lob(f, p.x + rand(-190, 190) + p.vx * 0.4, p.y + rand(-190, 190) + p.vy * 0.4, 'glob', 0.9); sfx.shootSoft((f.x / W) * 1.4 - 0.7); if (f.shots >= f.runs) { f.state = 'move'; f.st = 1.4; } }
        }
      } else if (f.kind === 'sentinel') {
        const ax = CX + f.ax, ay = CY + f.ay;
        mv.tx = (ax - f.x) * 1.6; mv.ty = (ay - f.y) * 1.6; f.fa += dt * 0.5;
        const hop = () => { const a = rand(TAU), rad = rand(0, 260); f.ax = Math.cos(a) * rad * 1.6; f.ay = Math.sin(a) * rad * 0.7; };
        if (f.state === 'move') {
          if (f.st <= 0) {
            f.step = (f.step + 1) % 3;
            if (f.step === 1) { f.state = 'beamwarn'; f.st = 1.1; f.beamA = rand(TAU); f.beamN = 1 + ph; f.beamDir = chance(0.5) ? 1 : -1; f.ax = 0; f.ay = 0; sfx.alarm(); }
            else if (f.step === 2) { f.state = 'volley'; f.shots = 0; f.bt = 0.3; f.runs = 2 + ph; }
            else { const n = 5 + ph * 3; for (let i = 0; i < n; i++) { if (i < 3) icicle(p.x + rand(-120, 120) + p.vx * 0.5, p.y + rand(-120, 120) + p.vy * 0.5, 1 + i * 0.22); else icicle(rand(X0 + 80, X1 - 80), rand(Y0 + 80, Y1 - 80), 0.9 + i * 0.12); } if (ph > 1) summon(f, 'shard', ph - 1); f.st = 2.2; hop(); sfx.alarm(); }
          }
        } else if (f.state === 'beamwarn') { if (f.st <= 0) { f.state = 'beam'; f.st = 4 + ph * 0.5; sfx.shoot(0); } }
        else if (f.state === 'beam') {
          f.beamA += f.beamDir * (0.5 + ph * 0.09) * dt;
          if (chance(dt * 12)) sfx.tick(180 + rand(40));
          for (let i = 0; i < f.beamN; i++) {
            const a = f.beamA + i * TAU / f.beamN, bx = Math.cos(a), by = Math.sin(a), len = rayLen(f.x, f.y, bx, by, 2400);
            if (segDist(p.x, p.y, f.x + bx * f.r * 0.6, f.y + by * f.r * 0.6, f.x + bx * len, f.y + by * len) < PR - 4) hurtPlayer(p.x - bx * 10 + by * 30, p.y - by * 10 - bx * 30, 'beam');
            if (chance(dt * 20)) parts.add({ x: f.x + bx * len, y: f.y + by * len, vx: rand(-200, 200), vy: rand(-200, 200), color: f.col, life: 0.3, size: 4 });
          }
          if (f.st <= 0) { f.state = 'spent'; f.st = 2; sfx.tick(300); }
        } else if (f.state === 'spent') { mv.harm = false; if (f.st <= 0) { f.state = 'move'; f.st = 1.2; hop(); }
        } else if (f.state === 'volley') {
          f.bt -= dt;
          if (f.bt <= 0) { f.bt = 0.55; f.shots++; const a = Math.atan2(p.y - f.y, p.x - f.x), n = ph > 2 ? 7 : 5; for (let i = 0; i < n; i++) shoot(f, a + (i - (n - 1) / 2) * 0.2, 430 + ph * 20, { r: 13 }); sfx.shootSoft(0); if (f.shots >= f.runs) { f.state = 'move'; f.st = 1.3; hop(); } }
        }
      } else if (f.kind === 'smith') {
        if (chargeStates(f, dt, ux, uy, 880 + ph * 40, 0.6, 1.3)) return;
        if (f.state === 'move') {
          const s = 100 + ph * 22; mv.tx = ux * s; mv.ty = uy * s; f.fa = Math.atan2(uy, ux);
          if (f.st <= 0) {
            f.step = (f.step + 1) % 4;
            if (f.step === 1 || (d < 280 && f.step === 0)) { f.state = 'slam'; f.st = 0.8; g.rings.push({ x: f.x, y: f.y, r: 320, t: 0.8, d: 0.8, f }); }
            else if (f.step === 2) { f.state = 'spray'; f.st = 2.2 + ph * 0.2; f.bt = 0; f.spin = rand(TAU); }
            else if (f.step === 3) { f.state = 'wind'; f.st = 0.8; f.runs = ph > 1 ? 2 : 1; }
            else { summon(f, 'imp', 1 + ph); for (const h of g.haz) if (h.type === 'vent' && h.state === 'idle') { h.state = 'warn'; h.st = 1.1; } f.st = 1.6; }
          }
        } else if (f.state === 'slam') {
          if (f.st <= 0) {
            f.state = 'after'; f.st = 0.85 * ph + 0.9; f.shots = 0; f.bt = 0;
            parts.ring(f.x, f.y, f.col, 330, 0.4, 14); parts.burst(f.x, f.y, f.col, 40, 900, { life: 0.5, size: 6, colors: [f.col, '#ffd98a'] });
            sfx.boom(0); sfx.bump(); fx.shake(0.6); AG.input.rumble(0.9, 0.6, 240);
            if (d < 320 + PR * 0.5) hurtPlayer(f.x, f.y, 'slam');
          }
        } else if (f.state === 'after') {
          f.bt -= dt;
          if (f.shots < ph && f.bt <= 0) { f.bt = 0.85; f.shots++; shock(f.x, f.y, 540, 1200, f.col); sfx.dash(); }
          mv.harm = f.shots < ph;
          if (f.st <= 0) { f.state = 'move'; f.st = 1.2; }
        } else if (f.state === 'spray') {
          f.bt -= dt; f.fa += dt * 2.4;
          if (f.bt <= 0) { f.bt = 0.13; f.spin += 0.21; const arms = ph > 2 ? 4 : 3; for (let i = 0; i < arms; i++) shoot(f, f.spin + i * TAU / arms, 330, { r: 13, life: 5 }); if (chance(0.4)) sfx.shootSoft(0); }
          if (f.st <= 0) { f.state = 'move'; f.st = 1.4; }
        }
      }
    }

    function foesUpdate(dt) {
      const room = g.depth * 4 + g.room;
      for (const f of g.foes) {
        if (f.dead) continue;
        f.t += dt; f.flash = Math.max(0, f.flash - dt); f.inv = Math.max(0, f.inv - dt); f.wispCd -= dt; f.clang = Math.max(0, (f.clang || 0) - dt); f.hop = Math.max(0, (f.hop || 0) - dt);
        if (f.burn > 0) {
          f.burn -= dt; f.burnT -= dt;
          if (chance(dt * 14)) parts.add({ x: f.x + rand(-f.r, f.r) * 0.6, y: f.y + rand(-f.r, f.r) * 0.6, vx: rand(-20, 20), vy: -90, color: chance(0.5) ? '#ff7a3d' : '#ffd166', life: 0.4, size: 5, kind: 'dot', drag: 1 });
          if (f.burnT <= 0) { f.burnT = 0.5; strike(f, 0.5, 0, 0, 'burn'); if (f.dead) continue; }
        }
        if (f.freeze > 0 || f.daze > 0) {
          f.freeze -= dt; f.daze -= dt;
          f.vx = damp(f.vx, 0, 6, dt); f.vy = damp(f.vy, 0, 6, dt); f.x += f.vx * dt; f.y += f.vy * dt; contain(f, f.r, false);
          continue;
        }
        f.st -= dt;
        const dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, kind = f.kind;
        let tx = 0, ty = 0, harmful = true, free = false;
        if (f.boss) { bossUpdate(f, dt, d, ux, uy); tx = mv.tx; ty = mv.ty; harmful = mv.harm; free = f.state === 'charge' || f.state === 'air'; }
        else if (kind === 'wisp' || kind === 'chip') {
          const s = kind === 'chip' ? 310 : Math.min(340, 195 + room * 8), w = Math.sin(f.t * 2.3) * 90;
          tx = ux * s - uy * w; ty = uy * s + ux * w; f.fa = Math.atan2(f.vy, f.vx);
        } else if (kind === 'caster') {
          f.fa = Math.atan2(uy, ux);
          if (f.state === 'aim') {
            if (f.st <= 0) {
              const a = Math.atan2(dy, dx), sp = Math.min(520, 380 + room * 8);
              shoot(f, a, sp); if (room >= 4) { shoot(f, a + 0.3, sp); shoot(f, a - 0.3, sp); }
              sfx.shootSoft((f.x / W) * 1.4 - 0.7); f.state = 'move'; f.cool = 2.4 - Math.min(1, room * 0.06);
            }
          } else {
            const side = Math.sin(f.t * 0.7) > 0 ? 1 : -1, s = 125;
            if (d < 420) { tx = -ux * s; ty = -uy * s; } else if (d > 640) { tx = ux * s; ty = uy * s; } else { tx = -uy * s * side; ty = ux * s * side; }
            f.cool -= dt; if (f.cool <= 0) { f.state = 'aim'; f.st = 0.5; }
          }
        } else if (kind === 'ram') {
          if (f.state === 'move') { tx = ux * 125; ty = uy * 125; f.fa = Math.atan2(uy, ux); if (f.st <= 0 && d < 800) { f.state = 'wind'; f.st = 0.7; } }
          else if (f.state === 'wind') { if (f.st > 0.18) { f.dx = ux; f.dy = uy; f.fa = Math.atan2(uy, ux); } if (f.st <= 0) { f.state = 'charge'; f.st = 1.1; sfx.dash(); } }
          else if (f.state === 'charge') { f.vx = f.dx * 1040; f.vy = f.dy * 1040; free = true; if (f.st <= 0) { f.state = 'stun'; f.st = 0.5; } }
          else { harmful = false; if (f.st <= 0) { f.state = 'move'; f.st = rand(0.9, 1.7); } }
        } else if (kind === 'leech') {
          if (f.state === 'move') {
            const s = 130, w = Math.sin(f.t * 5) * 100; tx = ux * s - uy * w; ty = uy * s + ux * w; f.fa = Math.atan2(uy, ux) + Math.sin(f.t * 5) * 0.5;
            if (d < 370 && f.st <= 0) { f.state = 'coil'; f.st = 0.48; }
          } else if (f.state === 'coil') { if (f.st > 0.14) { f.dx = ux; f.dy = uy; f.fa = Math.atan2(uy, ux); } if (f.st <= 0) { f.state = 'lunge'; f.st = 0.34; sfx.dash(); } }
          else if (f.state === 'lunge') { f.vx = f.dx * 840; f.vy = f.dy * 840; free = true; if (f.st <= 0) { f.state = 'rest'; f.st = 0.75; } }
          else if (f.st <= 0) { f.state = 'move'; f.st = rand(0.3, 0.9); }
        } else if (kind === 'toad') {
          f.fa = Math.atan2(uy, ux);
          if (f.state === 'aim') { if (f.st <= 0) { lob(f, p.x + p.vx * 0.5, p.y + p.vy * 0.5, 'glob', 0.95); sfx.shootSoft((f.x / W) * 1.4 - 0.7); f.state = 'move'; f.cool = 3.3 - Math.min(1.2, room * 0.08); } }
          else {
            f.hopT = (f.hopT || rand(0.9)) - dt;
            if (f.hopT <= 0) { f.hopT = 0.95; const side = chance(0.5) ? 1 : -1, s = 360; if (d < 320) { f.vx = -ux * s; f.vy = -uy * s; } else if (d > 620) { f.vx = ux * s; f.vy = uy * s; } else { f.vx = -uy * s * side; f.vy = ux * s * side; } f.hop = 0.32; }
            f.cool -= dt; if (f.cool <= 0 && d < 950) { f.state = 'aim'; f.st = 0.55; }
          }
        } else if (kind === 'shell') {
          if (f.state !== 'snap') f.fa += clamp(angDiff(Math.atan2(uy, ux), f.fa), -2.3 * dt, 2.3 * dt);
          if (f.state === 'move') { const side = Math.sin(f.t * 0.9) > 0 ? 1 : -1, s = 150; tx = ux * s - uy * s * 0.5 * side; ty = uy * s + ux * s * 0.5 * side; if (d < f.r + 150 && f.st <= 0) { f.state = 'wind'; f.st = 0.45; } }
          else if (f.state === 'wind') { if (f.st <= 0) { f.state = 'snap'; f.st = 0.2; f.dx = Math.cos(f.fa); f.dy = Math.sin(f.fa); sfx.slash(); } }
          else if (f.state === 'snap') { f.vx = f.dx * 660; f.vy = f.dy * 660; free = true; if (f.st <= 0) { f.state = 'rest'; f.st = 0.95; } }
          else if (f.st <= 0) { f.state = 'move'; f.st = rand(0.6, 1.2); }
        } else if (kind === 'shard') {
          f.fa += dt * (f.state === 'aim' ? 14 : 4);
          if (f.state === 'move') { f.vx = f.dx * 430; f.vy = f.dy * 430; free = true; if (f.st <= 0) { f.state = 'aim'; f.st = 0.42; } }
          else { if (f.st > 0.1) { f.dx = ux; f.dy = uy; } if (f.st <= 0) { f.state = 'move'; f.st = rand(1.5, 2.5); } }
        } else if (kind === 'lancer') {
          if (f.state === 'aim') {
            if (f.st > 0.32) { const a = Math.atan2(f.dy, f.dx), na = a + clamp(angDiff(Math.atan2(uy, ux), a), -3 * dt, 3 * dt); f.dx = Math.cos(na); f.dy = Math.sin(na); }
            f.fa = Math.atan2(f.dy, f.dx);
            if (f.st <= 0) {
              const len = rayLen(f.x, f.y, f.dx, f.dy, 2400);
              g.beams.push({ x: f.x, y: f.y, dx: f.dx, dy: f.dy, len, t: 0.24, col: f.col });
              if (segDist(p.x, p.y, f.x, f.y, f.x + f.dx * len, f.y + f.dy * len) < PR + 4) hurtPlayer(p.x - f.dx * 40, p.y - f.dy * 40, 'lance');
              sfx.shoot((f.x / W) * 1.4 - 0.7); fx.shake(0.12); f.state = 'move'; f.cool = 3 - Math.min(1, room * 0.06);
            }
          } else {
            const side = Math.sin(f.t * 0.6) > 0 ? 1 : -1, s = 120; f.fa = Math.atan2(uy, ux);
            if (d < 460) { tx = -ux * s; ty = -uy * s; } else if (d > 760) { tx = ux * s; ty = uy * s; } else { tx = -uy * s * side; ty = ux * s * side; }
            f.cool -= dt; if (f.cool <= 0 && d < 1200) { f.state = 'aim'; f.st = 1.05; f.dx = ux; f.dy = uy; }
          }
        } else if (kind === 'golem' || kind === 'slag') {
          const rad = kind === 'slag' ? 250 : 270;
          if (f.state === 'move') { tx = ux * 135; ty = uy * 135; f.fa = Math.atan2(uy, ux); if (d < 230) { f.state = 'wind'; f.st = 0.62; g.rings.push({ x: f.x, y: f.y, r: rad, t: 0.62, d: 0.62, f }); } }
          else if (f.state === 'wind') {
            if (f.st <= 0) {
              f.state = 'rest'; f.st = 0.95;
              parts.ring(f.x, f.y, f.col, rad + 10, 0.4, 12); parts.burst(f.x, f.y, f.col, 26, 700, { life: 0.45, size: 5 });
              sfx.boom(0); fx.shake(0.4); AG.input.rumble(0.6, 0.4, 160);
              if (d < rad + PR * 0.5) hurtPlayer(f.x, f.y, 'slam');
              if (kind === 'slag') { const n = g.room >= 4 ? 10 : 8, off = rand(TAU); for (let i = 0; i < n; i++) shoot(f, off + i * TAU / n, 300); }
            }
          } else if (f.st <= 0) f.state = 'move';
        } else if (kind === 'imp') {
          f.fa = Math.atan2(uy, ux);
          if (f.state === 'move') { tx = ux * 295; ty = uy * 295; if (d < 175) { f.state = 'fuse'; f.st = 0.78; sfx.tick(900); } }
          else {
            tx = ux * 150; ty = uy * 150;
            if (f.st <= 0) {          // it goes up, and takes its neighbours with it
              f.dead = true;
              parts.ring(f.x, f.y, '#ffb347', 200, 0.4, 12); parts.burst(f.x, f.y, f.col, 34, 760, { life: 0.5, size: 6, colors: [f.col, '#ffd166', '#fff'] });
              sfx.boom((f.x / W) * 1.4 - 0.7); fx.shake(0.35); AG.input.rumble(0.6, 0.5, 160);
              if (d < 185 + PR * 0.5) hurtPlayer(f.x, f.y, 'imp');
              for (const o of g.foes) if (!o.dead && o !== f) { const ex = o.x - f.x, ey = o.y - f.y, ed = Math.hypot(ex, ey) || 1; if (ed < 185 + o.r) strike(o, 2, ex / ed, ey / ed, 'blast'); }
              continue;
            }
          }
        } else if (kind === 'kiln') {
          f.fa += dt * (f.state === 'burst' ? 3 : 0.6);
          if (f.state === 'burst') {
            const due = Math.floor((1.3 - f.st) / 0.3);
            if (due > f.shots && f.shots < 4) { f.shots++; f.spin += 0.4; for (let i = 0; i < 4; i++) shoot(f, f.spin + i * TAU / 4, 300 + room * 5); sfx.shootSoft((f.x / W) * 1.4 - 0.7); }
            if (f.st <= 0) { f.state = 'move'; f.cool = 2.7; }
          } else {
            const s = 75; if (d > 380) { tx = ux * s; ty = uy * s; } else if (d < 260) { tx = -ux * s; ty = -uy * s; }
            f.cool -= dt; if (f.cool <= 0) { f.state = 'burst'; f.st = 1.3; f.shots = 0; f.spin = rand(TAU); }
          }
        }
        if (!free) { const k = kind === 'toad' || kind === 'sump' ? 3.4 : 5; f.vx = damp(f.vx, tx, k, dt); f.vy = damp(f.vy, ty, k, dt); }
        const px = f.x + f.vx * dt, py = f.y + f.vy * dt;
        f.x = px; f.y = py;
        const bumped = f.air > 0 ? false : contain(f, f.r, false);
        if (bumped && kind === 'shard' && f.state === 'move') { if (Math.abs(f.x - px) > 0.01) f.dx = -f.dx; if (Math.abs(f.y - py) > 0.01) f.dy = -f.dy; sfx.tick(1900); }
        if (bumped && f.state === 'charge') {
          f.state = 'stun'; f.st = f.boss ? 1.25 : 1.1; f.vx = -f.dx * 140; f.vy = -f.dy * 140;
          sfx.bump(); fx.shake(0.35); AG.input.rumble(0.5, 0.3, 140);
          parts.burst(f.x + f.dx * f.r, f.y + f.dy * f.r, '#fff', 16, 520, { life: 0.4, size: 4 });
        }
        if (f.state === 'charge') for (const u of g.urns) if (!u.dead && Math.hypot(u.x - f.x, u.y - f.y) < f.r + u.r) breakUrn(u);
        if (harmful && f.air <= 0 && d < f.r + PR - 10) hurtPlayer(f.x, f.y, f.kind);
      }
      // keep them from stacking on one another
      for (let i = 0; i < g.foes.length; i++) for (let j = i + 1; j < g.foes.length; j++) {
        const a = g.foes[i], b = g.foes[j];
        if (a.dead || b.dead || a.air > 0 || b.air > 0) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, min = a.r + b.r;
        if (d < min) { const push = (min - d) / 2, ka = a.boss ? 0 : 1, kb = b.boss ? 0 : 1; a.x -= dx / d * push * ka; a.y -= dy / d * push * ka; b.x += dx / d * push * kb; b.y += dy / d * push * kb; }
      }
      for (let i = g.foes.length - 1; i >= 0; i--) if (g.foes[i].dead) g.foes.splice(i, 1);
    }

    /* ---------- everything that flies, pools or falls ---------- */
    function worldUpdate(dt) {
      /* shots from the keep */
      for (let i = g.orbs.length - 1; i >= 0; i--) {
        const o = g.orbs[i];
        if (!o) continue;                                  // a keeper's fall can sweep the air clean mid-loop
        o.t += dt; o.x += o.vx * dt; o.y += o.vy * dt;
        if (o.x < X0 + 8 || o.x > X1 - 8 || o.y < Y0 + 8 || o.y > Y1 - 8 || inPillar(o.x, o.y, 4) || o.t > o.life) { parts.burst(o.x, o.y, o.col, 5, 200, { life: 0.25, size: 3 }); g.orbs.splice(i, 1); continue; }
        if (o.friendly) {
          let gone = false;
          for (const f of g.foes) { if (f.dead || f.air > 0) continue; const d = Math.hypot(f.x - o.x, f.y - o.y); if (d < f.r + o.r) { strike(f, 2, o.vx / 600, o.vy / 600, 'bolt'); gone = true; break; } }
          if (gone) { g.orbs.splice(i, 1); continue; }
        } else if (Math.hypot(o.x - p.x, o.y - p.y) < o.r + PR - 8 && p.inv <= 0 && p.dash <= 0) { g.orbs.splice(i, 1); hurtPlayer(o.x - o.vx, o.y - o.vy, 'orb'); if (g.phase === 'dead') return; }
      }
      /* things thrown in an arc */
      for (let i = g.lobs.length - 1; i >= 0; i--) {
        const l = g.lobs[i]; if (!l) continue; l.t += dt;
        if (l.t < l.d) continue;
        g.lobs.splice(i, 1);
        parts.burst(l.x1, l.y1, l.col, 18, 420, { life: 0.4, size: 5 }); parts.ring(l.x1, l.y1, l.col, 100, 0.35, 7); sfx.splash();
        g.zones.push({ type: 'slime', x: l.x1, y: l.y1, r: 98, t: 0, life: 5.5, seed: randi(1, 9999) });
        if (Math.hypot(p.x - l.x1, p.y - l.y1) < 88) hurtPlayer(l.x1, l.y1, 'glob');
      }
      /* the knight's own: firebolts, sparks, the kindled arc */
      for (let i = g.bolts.length - 1; i >= 0; i--) {
        const b = g.bolts[i];
        if (!b) continue;
        b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt;
        let dead = b.t > b.life || b.x < X0 + 6 || b.x > X1 - 6 || b.y < Y0 + 6 || b.y > Y1 - 6 || (b.kind !== 'wave' && inPillar(b.x, b.y, 2));
        if (b.kind === 'fire' && chance(dt * 60)) parts.add({ x: b.x + rand(-6, 6), y: b.y + rand(-6, 6), vx: -b.vx * 0.08, vy: -b.vy * 0.08, color: chance(0.5) ? '#ff9a4d' : '#ffd166', life: 0.3, size: 6, kind: 'dot', drag: 2 });
        if (!dead) for (const f of g.foes) {
          if (f.dead || f.air > 0 || b.hit.indexOf(f) >= 0) continue;
          const dx = f.x - b.x, dy = f.y - b.y, d = Math.hypot(dx, dy) || 1;
          if (d > f.r + b.r) continue;
          b.hit.push(f); strike(f, b.dmg, b.vx / 1200, b.vy / 1200, 'bolt');
          if (b.pierce-- <= 0) { dead = true; break; }
        }
        if (b.kind === 'wave') for (let k = g.orbs.length - 1; k >= 0; k--) { const o = g.orbs[k]; if (!o.friendly && Math.hypot(o.x - b.x, o.y - b.y) < b.r + o.r) { parts.burst(o.x, o.y, o.col, 5, 200, { life: 0.25, size: 3 }); g.orbs.splice(k, 1); } }
        for (const u of g.urns) if (!u.dead && Math.hypot(u.x - b.x, u.y - b.y) < u.r + b.r) { breakUrn(u); if (b.kind !== 'wave') dead = true; }
        if (dead) {
          g.bolts.splice(i, 1);
          if (b.kind === 'fire') {          // it bursts where it stops
            parts.ring(b.x, b.y, '#ff9a4d', 130, 0.35, 9); parts.burst(b.x, b.y, '#ff9a4d', 22, 560, { life: 0.45, size: 5, colors: ['#ff9a4d', '#ffd166', '#fff'] });
            sfx.boom((b.x / W) * 1.4 - 0.7); fx.shake(0.14); g.flare = 0.25; g.flareX = b.x; g.flareY = b.y;
            for (const f of g.foes) { if (f.dead || f.air > 0 || b.hit.indexOf(f) >= 0) continue; const dx = f.x - b.x, dy = f.y - b.y, d = Math.hypot(dx, dy) || 1; if (d < 125 + f.r) strike(f, 1, dx / d, dy / d, 'blast'); }
          } else if (b.kind === 'spark') parts.burst(b.x, b.y, POWERS.storm.color, 8, 320, { life: 0.25, size: 3 });
        }
      }
      /* what lies on the floor for a while */
      for (let i = g.zones.length - 1; i >= 0; i--) {
        const z = g.zones[i]; if (!z) continue; z.t += dt;
        if (z.type === 'fire') {
          z.tick -= dt;
          if (chance(dt * 10)) parts.add({ x: z.x + rand(-z.r, z.r) * 0.6, y: z.y + rand(-z.r, z.r) * 0.5, vx: 0, vy: -110, color: chance(0.5) ? '#ff7a3d' : '#ffd166', life: 0.45, size: 6, kind: 'dot', drag: 1 });
          if (z.tick <= 0) { z.tick = 0.34; for (const f of g.foes) { if (f.dead || f.air > 0) continue; if (Math.hypot(f.x - z.x, f.y - z.y) < z.r + f.r * 0.6) strike(f, 1, 0, 0, 'burn'); } }
        }
        if (z.t < z.life) continue;
        if (g.zones[i] === z) g.zones.splice(i, 1);
        if (z.type === 'icicle') {
          parts.burst(z.x, z.y, '#d6ecff', 22, 620, { life: 0.45, size: 5, colors: ['#d6ecff', '#9fd8ff', '#fff'] }); parts.ring(z.x, z.y, '#9fd8ff', z.r + 20, 0.3, 7);
          sfx.land(); sfx.tick(2400); fx.shake(0.12);
          if (Math.hypot(p.x - z.x, p.y - z.y) < z.r - 6) hurtPlayer(z.x, z.y, 'icicle');
        }
      }
      /* vents breathe: quiet, a warning glow, then fire */
      const live = g.phase === 'fight';
      for (const h of g.haz) {
        if (h.type !== 'vent') continue;
        h.st -= dt;
        if (h.state === 'idle') { if (h.st <= 0 && live) { h.state = 'warn'; h.st = 1.1; } }
        else if (h.state === 'warn') { if (chance(dt * 14)) parts.add({ x: h.x + rand(-30, 30), y: h.y + rand(-20, 20), vx: rand(-30, 30), vy: -rand(80, 200), color: g.theme.accent, life: 0.4, size: 3 }); if (h.st <= 0) { h.state = 'burst'; h.st = 0.95; sfx.dash(); if (Math.hypot(p.x - h.x, p.y - h.y) < 700) sfx.boom((h.x / W) * 1.4 - 0.7); } }
        else {
          if (chance(dt * 50)) parts.add({ x: h.x + rand(-34, 34), y: h.y + rand(-24, 24), vx: rand(-60, 60), vy: -rand(200, 520), color: chance(0.4) ? '#ffd166' : g.theme.accent, life: 0.5, size: 8, kind: 'dot', drag: 1.5 });
          if (h.st <= 0) { h.state = 'idle'; h.st = rand(2.2, 3.6) - (g.boss ? g.boss.phase * 0.4 : 0); }
        }
      }
      /* rings that roll out across the floor */
      for (let i = g.shocks.length - 1; i >= 0; i--) {
        const s = g.shocks[i]; if (!s) continue; s.r += s.v * dt;
        if (s.r > s.max) { g.shocks.splice(i, 1); continue; }
        if (!s.hit && p.dash <= 0 && Math.abs(Math.hypot(p.x - s.x, p.y - s.y) - s.r) < s.w * 0.5 + PR * 0.45) { s.hit = true; hurtPlayer(s.x, s.y, 'ring'); }
      }
      for (let i = g.beams.length - 1; i >= 0; i--) { g.beams[i].t -= dt; if (g.beams[i].t <= 0) g.beams.splice(i, 1); }
      /* the frost vault drops its ceiling on whoever stands still */
      if (g.theme.id === 'frost' && live && !g.boss && g.foes.length) { g.icT = (g.icT || 2.5) - dt; if (g.icT <= 0) { g.icT = rand(2.6, 4.2) - g.room * 0.2; icicle(p.x + p.vx * 0.6 + rand(-60, 60), p.y + p.vy * 0.6 + rand(-60, 60)); if (g.room > 2) icicle(rand(X0 + 80, X1 - 80), rand(Y0 + 80, Y1 - 80), 1.3); } }

      /* embers, hearts and relics */
      for (let i = g.embers.length - 1; i >= 0; i--) {
        const e = g.embers[i];
        e.t += dt;
        const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
        if (e.t > 0.3 && (d < 300 || g.phase !== 'fight')) { e.vx += dx / d * 3200 * dt; e.vy += dy / d * 3200 * dt; }
        e.vx *= Math.exp(-3 * dt); e.vy *= Math.exp(-3 * dt);
        e.x += e.vx * dt; e.y += e.vy * dt;
        if (d < 50 && e.t > 0.2) {
          g.embers.splice(i, 1); g.score += 20 * g.mult; p.mana = Math.min(3, p.mana + (g.boon.tome ? 0.2 : 0.1));
          g.emberStep = g.emberT > 0 ? Math.min(12, g.emberStep + 1) : 0; g.emberT = 0.5; sfx.coin(g.emberStep);
        } else if (e.t > 12) g.embers.splice(i, 1);
      }
      for (let i = g.picks.length - 1; i >= 0; i--) {
        const k = g.picks[i]; k.t += dt;
        k.vy += 900 * dt; k.z += k.vy * dt; if (k.z > 0) { k.z = 0; k.vy = k.vy > 120 ? -k.vy * 0.4 : 0; }
        const dx = p.x - k.x, dy = p.y - k.y, d = Math.hypot(dx, dy) || 1;
        if (k.t > 0.35 && d < 150) { k.x += dx / d * 260 * dt; k.y += dy / d * 260 * dt; }
        if (k.t > 0.3 && d < 62) {
          if (k.type === 'heart') { if (g.hearts >= g.maxHearts) continue; heal(1); sfx.power(); }
          else grant(k.type);
          g.picks.splice(i, 1);
        }
      }
    }

    /* ---------- choosing: the three boon cards, and the stair to start from ---------- */
    function confirmHit(ctl) { const h = ctl.hit || NOB; return !!(ctl.fireHit || h.a); }
    function cardsUpdate(dt, ctl) {
      const cd = g.cards, h = ctl.hit || NOB;
      cd.t += dt;
      const dir = ctl.mx > 0.5 ? 1 : ctl.mx < -0.5 ? -1 : 0, n = cd.items.length;
      const move = (s) => { const was = cd.sel; cd.sel = clamp(cd.sel + s, 0, n - 1); if (cd.sel !== was) sfx.move(); };
      if (h.dl) move(-1); else if (h.dr) move(1);
      else if (!dir) cd.latch = false;
      else if (!cd.latch) { cd.latch = true; cd.rep = 0.34; move(dir); }
      else { cd.rep -= dt; if (cd.rep <= 0) { cd.rep = 0.2; move(dir); } }
      if (cd.t > 0.45 && confirmHit(ctl)) { sfx.select(); AG.input.rumble(0.3, 0.5, 120); const k = cd.sel; g.cards = null; cd.pick(k); }
    }
    function offerBoon(then, note, at) {
      const ch = boonChoices();
      if (!ch.length) { then(); return; }
      if (AG.demo) { takeBoon(pick(ch).id); then(); return; }
      g.phase = 'boon'; g.phaseT = 0; g.fade = 1;
      g.cards = {
        kind: 'boon', at: at || 0, title: 'CHOOSE A BOON', sub: note || 'One is yours for the rest of the descent', sel: Math.min(1, ch.length - 1), t: 0, latch: true, rep: 0,
        items: ch.map(b => ({ name: b.name, text: b.text, color: b.color, icon: b.id, tag: g.boon[b.id] ? 'RANK ' + (g.boon[b.id] + 1) : b.need !== undefined ? 'KEEPER\u2019S RELIC' : '' })),
        pick(i) { const b = ch[i]; takeBoon(b.id); call(b.name, b.text.join(' '), b.color); sfx.power(); then(); }
      };
    }
    function descend(d) {
      if (AG.demo) { buildRoom(d, 1); return; }
      g.phase = 'descend'; g.phaseT = 0; g.fade = 1; g.nextDepth = d; sfx.land();
    }
    function advance() {
      const next = () => { if (g.room === ROOMS) descend(g.depth + 1); else buildRoom(g.depth, g.room + 1); };
      if (g.room === 2 || g.room === ROOMS) offerBoon(next, '', g.room === ROOMS ? Math.min(DEPTHS - 1, g.depth + 1) : g.depth); else next();
    }
    /* start a descent at a depth already opened: one boon for every depth skipped */
    function begin(d) {
      g.startDepth = d; g.pending = d;
      const step = () => { if (g.pending > 0) { const k = d - g.pending + 1; g.pending--; offerBoon(step, 'Boon ' + k + ' of ' + d + ' for starting below', d); } else if (d > 0) descend(d); else buildRoom(0, 1); };
      step();
    }

    function update(dt, ctl) {
      g.t += dt; g.phaseT += dt;
      parts.update(dt); pops.update(dt); banner.update(dt); g.call.t += dt;
      motesUpdate(dt);
      g.emberT = Math.max(0, g.emberT - dt); g.flare = Math.max(0, (g.flare || 0) - dt); g.novaFx = Math.max(0, (g.novaFx || 0) - dt);
      for (let i = g.rings.length - 1; i >= 0; i--) { g.rings[i].t -= dt; if (g.rings[i].t <= 0 || g.rings[i].f.dead) g.rings.splice(i, 1); }
      for (let i = g.arcs.length - 1; i >= 0; i--) { g.arcs[i].t -= dt; if (g.arcs[i].t <= 0) g.arcs.splice(i, 1); }
      g.gate = damp(g.gate, g.phase === 'clear' || g.phase === 'travel' ? 1 : 0, 4.5, dt);

      if (g.cards) { cardsUpdate(dt, ctl); return; }
      if (g.phase === 'descend') { if (g.phaseT > 3 || (g.phaseT > 0.6 && confirmHit(ctl))) buildRoom(g.nextDepth, 1); return; }
      if (g.phase === 'won') { if ((g.phaseT > 1.5 && confirmHit(ctl)) || (AG.demo && g.phaseT > 2)) g.over = true; return; }
      if (g.phase === 'dead') { if (g.phaseT > 2.5) g.over = true; return; }
      if (g.phase === 'travel') {
        g.fade = Math.min(1, g.fade + dt * 3.4);
        p.y -= 260 * dt; p.walk += dt * 10;
        if (g.phaseT > 0.4) advance();
        return;
      }
      g.fade = Math.max(0, g.fade - dt * 2.6); g.time += dt;
      heroUpdate(dt, ctl);
      for (let i = g.spawns.length - 1; i >= 0; i--) {
        const s = g.spawns[i]; s.t -= dt;
        if (s.t <= 0) { g.spawns.splice(i, 1); makeFoe(s.kind, s.x, s.y); parts.ring(s.x, s.y, KIND[s.kind].col, 90, 0.3, 6); }
      }
      foesUpdate(dt);
      worldUpdate(dt);
      if (g.phase === 'dead') return;

      /* ---- waves, the gate, the way down ---- */
      if (g.phase === 'fight') {
        if (g.waves.length && !g.spawns.length && g.foes.length <= 1) nextWave();
        else if (!g.waves.length && !g.spawns.length && !g.foes.length) {
          const boss = g.room === ROOMS, last = boss && g.depth === DEPTHS - 1;
          g.orbs.length = 0; g.lobs.length = 0;
          for (let i = g.zones.length - 1; i >= 0; i--) if (g.zones[i].type === 'icicle') g.zones.splice(i, 1);
          const bonus = 250 * (g.depth * ROOMS + g.room) * (g.flawless ? 2 : 1);
          g.score += bonus;
          sfx.clear(); AG.input.rumble(0.4, 0.6, 220);
          if (last) { g.phase = 'finale'; g.phaseT = 0; g.won = true; banner.show('THE EMBER IS YOURS', 'The keep is quiet at last', C.gold, 3); }
          else {
            g.phase = 'clear'; g.phaseT = 0;
            banner.show(boss ? 'KEEPER FALLEN' : g.flawless ? 'FLAWLESS' : 'CHAMBER CLEAR', '+' + AG.u.fmt(bonus) + (boss ? ' \u00b7 take the stair down' : ' \u00b7 take the gate'), g.flawless || boss ? C.gold : g.theme.accent, 1.8);
            if (g.hearts < g.maxHearts && (g.room % 2 === 0 || g.hearts <= 2)) dropPick(CX, Y0 + 170, 'heart');
          }
        }
      } else if (g.phase === 'clear' && p.y < Y0 - 24) { g.phase = 'travel'; g.phaseT = 0; sfx.select(); }
      else if (g.phase === 'finale' && g.phaseT > 3.4) { g.phase = 'won'; g.phaseT = 0; if (!AG.demo) sfx.extra(); }
    }

    /* ---------- drawing: the knight and what he meets ---------- */
    const INK = 'rgba(10,6,14,0.9)';
    let FL = false, FLB = false;
    const tints = new Map();
    function tint(col) { let v = tints.get(col); if (!v) { v = col.charAt(0) === '#' && col.length === 7 ? shade(col, 0.5) : '#ffffff'; tints.set(col, v); } return v; }
    const F = col => (FL ? (FLB ? tint(col) : '#ffffff') : col);
    function fillStroke(c, col) { c.fillStyle = F(col); c.fill(); c.stroke(); }

    function drawHero(c, x, y, fa, ghost) {
      const mvs = Math.hypot(p.vx, p.vy), wk = Math.sin(p.walk), bob = ghost ? 0 : mvs > 60 ? Math.abs(wk) * 3 : Math.sin(g.t * 2.4) * 1.2;
      c.save(); c.translate(x, y - 6 - bob); c.rotate(fa); c.scale(SC, SC);
      c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = 2.4;
      if (ghost) { c.fillStyle = p.haste > 0 && p.dash <= 0 ? POWERS.haste.color : C.hero; c.beginPath(); c.moveTo(-4, -20); c.quadraticCurveTo(-36, -16, -40, 0); c.quadraticCurveTo(-36, 16, -4, 20); c.closePath(); c.fill(); ell(c, 0, 0, 15, 22); c.fill(); c.beginPath(); c.arc(3, 0, 12, 0, TAU); c.fill(); c.restore(); return; }
      // boots
      c.fillStyle = '#1b1424'; const st = mvs > 60 ? wk * 9 : 0;
      ell(c, 5 + st, -9, 8, 5.5); c.fill(); ell(c, 5 - st, 9, 8, 5.5); c.fill();
      if (p.haste > 0) { c.fillStyle = POWERS.haste.color; ell(c, 5 + st, -9, 4, 2.5); c.fill(); ell(c, 5 - st, 9, 4, 2.5); c.fill(); }
      // cloak, trailing behind and swaying with the stride
      const sw = Math.sin(g.t * 5 + p.walk * 0.5) * (mvs > 60 ? 5 : 1.6);
      c.beginPath(); c.moveTo(-2, -19); c.quadraticCurveTo(-30, -20 + sw, -42 - mvs * 0.012, sw * 1.6); c.quadraticCurveTo(-30, 20 + sw, -2, 19); c.closePath(); fillStroke(c, '#4f3688');
      c.fillStyle = 'rgba(255,255,255,0.1)'; c.beginPath(); c.moveTo(-4, -15); c.quadraticCurveTo(-24, -14 + sw, -34, sw * 1.4 - 4); c.quadraticCurveTo(-20, -8 + sw, -4, -8); c.closePath(); c.fill();
      // shield on the off arm
      c.save(); c.translate(7, -23); c.rotate(-0.25);
      c.beginPath(); c.moveTo(-11, -5); c.lineTo(11, -5); c.quadraticCurveTo(12, 6, 0, 9); c.quadraticCurveTo(-12, 6, -11, -5); c.closePath(); fillStroke(c, p.aegis ? '#8f9be0' : '#3a3152');
      c.fillStyle = p.aegis ? '#fff' : g.theme.accent; c.beginPath(); c.arc(0, 0, 3, 0, TAU); c.fill(); c.restore();
      // cuirass and pauldrons
      ell(c, 0, 0, 14.5, 21); fillStroke(c, '#7658c2');
      c.fillStyle = 'rgba(255,255,255,0.14)'; ell(c, 2, -6, 8, 9); c.fill();
      ell(c, 0, -17, 10, 7.5); fillStroke(c, '#a08ddf'); ell(c, 0, 17, 10, 7.5); fillStroke(c, '#a08ddf');
      // sword hand, or the hand that throws the bolt
      c.fillStyle = F('#e9dcc8'); c.beginPath(); c.arc(12, 19, 4.5, 0, TAU); c.fill(); c.stroke();
      if (p.cast > 0) { c.fillStyle = '#ffd98a'; c.beginPath(); c.arc(22, -4, 5 + p.cast * 14, 0, TAU); c.fill(); }
      // helm: a plume, a dark visor, a line of light in it
      c.beginPath(); c.arc(3, 0, 12, 0, TAU); fillStroke(c, '#b9abe8');
      c.fillStyle = 'rgba(255,255,255,0.4)'; ell(c, 0, -5, 5, 3.5); c.fill();
      c.fillStyle = g.crown ? C.gold : '#ff9a4d'; rr(c, -12, -2.5, 17, 5, 2.5); c.fill(); c.stroke();
      c.fillStyle = '#1a1226'; rr(c, 9, -7, 5, 14, 2); c.fill();
      c.fillStyle = p.fury > 0 ? '#ff8a6a' : '#ffe9c4'; c.fillRect(11, -5, 2, 10);
      c.restore();
    }
    function drawSword(c, x, y, ang, len) {
      c.save(); c.translate(x, y - 6); c.rotate(ang);
      c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = 2;
      c.fillStyle = '#5a3a22'; c.fillRect(16, -3.5, 12, 7);
      c.fillStyle = '#d9a441'; rr(c, 26, -13, 7, 26, 3); c.fill(); c.stroke(); c.beginPath(); c.arc(14, 0, 5, 0, TAU); c.fill(); c.stroke();
      const hot = p.fury > 0, st = p.storm > 0;
      c.beginPath(); c.moveTo(33, -6); c.lineTo(len - 16, -4.5); c.lineTo(len, 0); c.lineTo(len - 16, 4.5); c.lineTo(33, 6); c.closePath();
      c.fillStyle = hot ? '#ff8a5a' : st ? '#bfe2f5' : '#dcd3c2'; c.fill(); c.stroke();
      c.strokeStyle = hot ? '#fff0c0' : 'rgba(255,255,255,0.8)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(36, 0); c.lineTo(len - 14, 0); c.stroke();
      c.restore();
    }

    function drawFoe(c, f) {
      const k = f.kind, t = f.t;
      let lift = 0, sc = 1;
      if (f.air > 0 && f.bt) { const q = clamp(1 - f.st / f.bt, 0, 1), hgt = Math.sin(q * Math.PI); lift = hgt * 230; sc = 1 + hgt * 0.28; }
      else if (f.hop > 0) lift = Math.sin(clamp(f.hop / 0.34, 0, 1) * Math.PI) * (f.boss ? 30 : 18);
      else if (k === 'sentinel') lift = 14 + Math.sin(t * 2) * 6;
      c.fillStyle = 'rgba(0,0,0,' + (0.42 - Math.min(0.2, lift / 800)) + ')'; ell(c, f.x, f.y + f.r * 0.5, f.r * (0.95 - Math.min(0.3, lift / 700)), f.r * (0.42 - Math.min(0.14, lift / 1500))); c.fill();
      FL = f.flash > 0; FLB = !!f.boss;
      c.save(); c.translate(f.x, f.y - lift); c.scale(SC * sc, SC * sc);
      c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK; c.lineWidth = 2.2;
      const wind = f.state === 'wind';
      if (k === 'wisp') {
        c.rotate(f.fa);
        const fl = Math.sin(t * 18) * 4, f2 = Math.sin(t * 13 + 1) * 3;
        c.fillStyle = F('#c93f1a'); c.beginPath(); c.moveTo(22, 0); c.quadraticCurveTo(10, -22, -12, -15); c.quadraticCurveTo(-26, -10 + f2, -38 - fl, 0); c.quadraticCurveTo(-26, 10 - f2, -12, 15); c.quadraticCurveTo(10, 22, 22, 0); c.fill();
        c.fillStyle = F('#ff8a3d'); c.beginPath(); c.moveTo(18, 0); c.quadraticCurveTo(8, -15, -8, -10); c.quadraticCurveTo(-18, -5, -27 - fl * 0.6, 0); c.quadraticCurveTo(-18, 5, -8, 10); c.quadraticCurveTo(8, 15, 18, 0); c.fill();
        c.fillStyle = F('#ffe2a0'); ell(c, 4, 0, 10, 7); c.fill();
        c.fillStyle = '#3a1208'; ell(c, 10, -4, 2.3, 3.4); c.fill(); ell(c, 10, 4, 2.3, 3.4); c.fill();
      } else if (k === 'chip') {
        c.rotate(f.fa);
        c.beginPath(); c.moveTo(16, 0); c.lineTo(0, -9); c.lineTo(-12, 0); c.lineTo(0, 9); c.closePath(); fillStroke(c, '#9fc8f0');
        c.fillStyle = F('#e6f4ff'); c.beginPath(); c.moveTo(16, 0); c.lineTo(0, -9); c.lineTo(0, 0); c.closePath(); c.fill();
      } else if (k === 'caster') {
        c.rotate(f.fa);
        c.beginPath(); for (let i = 0; i < 12; i++) { const a = i * TAU / 12, q = 25 + (i % 2 ? -4 : 2) + Math.sin(t * 3 + i) * 1.5; if (i) c.lineTo(Math.cos(a) * q, Math.sin(a) * q); else c.moveTo(q, 0); } c.closePath(); fillStroke(c, '#372c47');
        c.fillStyle = F('#54446c'); ell(c, -3, 0, 14, 18); c.fill();
        c.beginPath(); c.arc(5, 0, 10, 0, TAU); fillStroke(c, '#e6dcc6');
        c.fillStyle = '#1a1216'; ell(c, 9, -4, 2.6, 3.2); c.fill(); ell(c, 9, 4, 2.6, 3.2); c.fill();
        const aim = f.state === 'aim', gl = aim ? clamp(1 - f.st / 0.5, 0, 1) : 0;
        c.fillStyle = F('#e6dcc6'); c.beginPath(); c.arc(20, -9 + gl * 3, 4, 0, TAU); c.arc(20, 9 - gl * 3, 4, 0, TAU); c.fill();
        c.fillStyle = aim ? '#ffffff' : f.col; c.beginPath(); c.arc(25, 0, 5 + gl * 6, 0, TAU); c.fill();
      } else if (k === 'ram') {
        c.rotate(f.fa + (f.state === 'stun' ? Math.sin(t * 30) * 0.2 : 0));
        if (wind) c.translate(-10 + rand(-2, 2), rand(-2, 2));
        c.fillStyle = F('#3a1a24'); const lg = Math.sin(t * 14) * 5 * (f.state === 'move' || f.state === 'charge' ? 1 : 0); ell(c, -18 + lg, -18, 8, 5); c.fill(); ell(c, -18 - lg, 18, 8, 5); c.fill(); ell(c, 6 - lg, -18, 8, 5); c.fill(); ell(c, 6 + lg, 18, 8, 5); c.fill();
        ell(c, -8, 0, 25, 19); fillStroke(c, '#6a2c3c');
        c.strokeStyle = F('#d9cdb8'); c.lineWidth = 3; for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(-10 + i * 10, -14); c.quadraticCurveTo(-5 + i * 10, 0, -10 + i * 10, 14); c.stroke(); }
        c.strokeStyle = INK; c.lineWidth = 2.2;
        c.beginPath(); c.moveTo(36, 0); c.lineTo(20, -14); c.lineTo(6, -10); c.lineTo(6, 10); c.lineTo(20, 14); c.closePath(); fillStroke(c, '#e6dcc6');
        c.strokeStyle = F('#f6efe0'); c.lineWidth = 5.5; c.beginPath(); c.moveTo(14, -12); c.quadraticCurveTo(24, -32, 44, -24); c.moveTo(14, 12); c.quadraticCurveTo(24, 32, 44, 24); c.stroke();
        c.fillStyle = wind || f.state === 'charge' ? '#ffffff' : f.col; c.beginPath(); c.arc(21, -6, 3.2, 0, TAU); c.arc(21, 6, 3.2, 0, TAU); c.fill();
      } else if (k === 'leech') {
        c.rotate(f.fa);
        const str = f.state === 'coil' ? 0.6 : f.state === 'lunge' ? 1.4 : 1, wig = f.state === 'lunge' ? 0.3 : 1;
        for (let i = 4; i >= 0; i--) { c.beginPath(); c.arc(-i * 11 * str, Math.sin(t * 9 - i * 0.9) * (2 + i * 1.7) * wig, 13.5 - i * 1.7, 0, TAU); fillStroke(c, i % 2 ? '#5f3380' : '#8650ad'); }
        c.fillStyle = F(f.col); for (let i = 1; i <= 3; i++) { c.beginPath(); c.arc(-i * 11 * str, Math.sin(t * 9 - i * 0.9) * (2 + i * 1.7) * wig, 2.6, 0, TAU); c.fill(); }
        c.fillStyle = '#2a0f1e'; c.beginPath(); c.arc(7, 0, 7.5, 0, TAU); c.fill();
        c.fillStyle = F(f.state === 'coil' ? '#ffffff' : '#f3d9e6'); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + t * 2; c.beginPath(); c.arc(7 + Math.cos(a) * 6, Math.sin(a) * 6, 1.9, 0, TAU); c.fill(); }
      } else if (k === 'toad') {
        c.rotate(f.fa);
        const aim = f.state === 'aim', gl = aim ? clamp(1 - f.st / 0.55, 0, 1) : 0, pf = 1 + gl * 0.16;
        ell(c, -15, -21, 13, 8); fillStroke(c, '#476f30'); ell(c, -15, 21, 13, 8); fillStroke(c, '#476f30');
        ell(c, 12, -20, 8, 6); fillStroke(c, '#476f30'); ell(c, 12, 20, 8, 6); fillStroke(c, '#476f30');
        ell(c, 0, 0, 26, 23 * pf); fillStroke(c, '#6b9642');
        c.fillStyle = F('#8dbd58'); ell(c, -5, 0, 15, 13); c.fill();
        c.fillStyle = F('#476f30'); for (const q of [[-13, -8, 3.5], [-7, 9, 3], [-17, 4, 2.6], [2, -12, 2.4]]) { c.beginPath(); c.arc(q[0], q[1], q[2], 0, TAU); c.fill(); }
        if (aim) { c.fillStyle = 'rgba(230,255,190,0.85)'; ell(c, 25, 0, 3 + gl * 8, 5 + gl * 9); c.fill(); }
        c.beginPath(); c.arc(15, -11, 7, 0, TAU); fillStroke(c, '#efe8a0'); c.beginPath(); c.arc(15, 11, 7, 0, TAU); fillStroke(c, '#efe8a0');
        c.fillStyle = '#1a1a0c'; ell(c, 17, -11, 2, 5); c.fill(); ell(c, 17, 11, 2, 5); c.fill();
      } else if (k === 'shell') {
        c.rotate(f.fa);
        const rest = f.state === 'rest', open = wind ? 0.75 : f.state === 'snap' ? -0.15 : rest ? 0.05 : 0.3;
        c.strokeStyle = F('#2b665e'); c.lineWidth = 4; for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) { const w = Math.sin(t * 12 + i * 2 + s) * 3; c.beginPath(); c.moveTo(i * 9 - 4, s * 16); c.lineTo(i * 14 - 6 + w, s * 31); c.stroke(); }
        c.strokeStyle = INK; c.lineWidth = 2.2;
        for (const s of [-1, 1]) { c.save(); c.translate(17, s * 15); c.rotate(s * open); ell(c, 11, 0, 12, 6.5); fillStroke(c, wind ? '#bff5e8' : '#3f958a'); c.restore(); }
        ell(c, -4, 0, 24, 22); fillStroke(c, '#2a5c66');
        c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 2; for (const q of [10, 17]) { c.beginPath(); c.arc(-4, 0, q, 2, 4.3); c.stroke(); }
        c.strokeStyle = F(rest ? '#3d6f70' : f.clang > 0 ? '#ffffff' : '#9ff0dc'); c.lineWidth = 6.5; c.beginPath(); c.arc(-4, 0, 23, -1.05, 1.05); c.stroke();
        c.fillStyle = '#ffe9a0'; c.beginPath(); c.arc(17, -5, 2.6, 0, TAU); c.arc(17, 5, 2.6, 0, TAU); c.fill();
      } else if (k === 'shard') {
        const aim = f.state === 'aim'; if (aim) c.scale(1.14, 1.14);
        c.rotate(f.fa);
        c.beginPath(); c.moveTo(0, -27); c.lineTo(15, 0); c.lineTo(0, 27); c.lineTo(-15, 0); c.closePath(); fillStroke(c, '#5d94d6');
        c.fillStyle = F('#bfe4ff'); c.beginPath(); c.moveTo(0, -27); c.lineTo(15, 0); c.lineTo(0, 0); c.closePath(); c.fill();
        c.fillStyle = F('#8fc0f0'); c.beginPath(); c.moveTo(0, 27); c.lineTo(15, 0); c.lineTo(0, 0); c.closePath(); c.fill();
        c.fillStyle = aim ? '#ffffff' : '#e9f6ff'; c.beginPath(); c.moveTo(0, -9); c.lineTo(5, 0); c.lineTo(0, 9); c.lineTo(-5, 0); c.closePath(); c.fill();
      } else if (k === 'lancer') {
        c.rotate(f.fa);
        const aim = f.state === 'aim';
        c.beginPath(); c.moveTo(15, 0); c.quadraticCurveTo(6, -21, -16, -17); c.quadraticCurveTo(-30, 0, -16, 17); c.quadraticCurveTo(6, 21, 15, 0); fillStroke(c, '#2c3a62');
        c.fillStyle = F('#4a609e'); ell(c, -3, 0, 11, 14); c.fill();
        c.beginPath(); c.arc(4, 0, 9.5, 0, TAU); fillStroke(c, '#18203a');
        c.fillStyle = f.col; c.beginPath(); c.arc(9, -3.4, 2, 0, TAU); c.arc(9, 3.4, 2, 0, TAU); c.fill();
        c.beginPath(); c.moveTo(8, 9); c.lineTo(46, 10); c.lineTo(60, 12); c.lineTo(46, 14); c.lineTo(8, 15); c.closePath(); fillStroke(c, aim ? '#ffffff' : '#bfe4ff');
        c.fillStyle = F('#e9dcc8'); c.beginPath(); c.arc(16, 12, 4, 0, TAU); c.fill();
      } else if (k === 'golem' || k === 'slag') {
        const ice = k === 'golem', s = wind ? 1 + (0.62 - f.st) * 0.3 : 1; c.scale(s, s); c.rotate(f.fa);
        const base = ice ? '#7aa3cf' : '#3d2c27', lite = ice ? '#b9d8f3' : '#5a3b30', dk = ice ? '#3d5884' : '#1f1512', out = wind ? 12 : f.state === 'rest' ? 16 : Math.sin(t * 5) * 3;
        for (const q of [-1, 1]) { ell(c, 16 + out, q * (br(f) * 0.8), 15, 13); fillStroke(c, lite); }
        poly(c, 8, f.br, TAU / 16); fillStroke(c, base);
        poly(c, 8, f.br * 0.64, TAU / 16); c.fillStyle = F(lite); c.fill();
        c.strokeStyle = ice ? 'rgba(255,255,255,0.7)' : '#ff7a2a'; c.lineWidth = ice ? 1.8 : 2.6;
        c.beginPath(); c.moveTo(-26, -14); c.lineTo(-10, -6); c.lineTo(-14, 10); c.lineTo(-30, 18); c.moveTo(-10, -6); c.lineTo(6, -20); c.moveTo(-14, 10); c.lineTo(2, 24); c.stroke();
        c.strokeStyle = INK; c.lineWidth = 2.2;
        rr(c, 12, -10, 17, 20, 5); fillStroke(c, dk);
        c.fillStyle = wind ? '#ffffff' : f.col; c.fillRect(23, -7, 3.5, 5); c.fillRect(23, 2, 3.5, 5);
      } else if (k === 'imp') {
        c.rotate(f.fa);
        const fuse = f.state === 'fuse', blink = fuse && Math.sin(t * 44) > 0, lg = Math.sin(t * 22) * 5;
        c.fillStyle = F('#4a1810'); ell(c, 2 + lg, -10, 6, 4); c.fill(); ell(c, 2 - lg, 10, 6, 4); c.fill();
        c.beginPath(); c.arc(-13, 0, 13, 0, TAU); fillStroke(c, blink ? '#ffffff' : '#1d1519');
        c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 2; c.beginPath(); c.arc(-13, 0, 9, 3.4, 4.6); c.stroke();
        c.strokeStyle = '#c9a070'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-21, -9); c.quadraticCurveTo(-28, -10, -29, -16); c.stroke();
        c.fillStyle = '#ffd166'; c.beginPath(); c.arc(-29, -16, 2.5 + Math.abs(Math.sin(t * 30)) * 2.5, 0, TAU); c.fill();
        c.strokeStyle = INK; c.lineWidth = 2.2;
        ell(c, 3, 0, 13, 12); fillStroke(c, '#93321f');
        c.fillStyle = F('#f3d9b0'); c.beginPath(); c.moveTo(6, -9); c.lineTo(17, -17); c.lineTo(12, -6); c.closePath(); c.fill(); c.beginPath(); c.moveTo(6, 9); c.lineTo(17, 17); c.lineTo(12, 6); c.closePath(); c.fill();
        c.fillStyle = '#ffe45c'; c.beginPath(); c.arc(11, -3.6, 2.2, 0, TAU); c.arc(11, 3.6, 2.2, 0, TAU); c.fill();
      } else if (k === 'kiln') {
        const burst = f.state === 'burst';
        c.fillStyle = F('#241a1a'); for (const q of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ell(c, q[0] * 22, q[1] * 22 + Math.sin(t * 8 + q[0] + q[1] * 2) * 1.5, 7.5, 6); c.fill(); }
        c.rotate(f.fa);
        for (let i = 0; i < 4; i++) { c.save(); c.rotate(i * TAU / 4); rr(c, 22, -6.5, 14, 13, 3); fillStroke(c, '#6c5449'); c.fillStyle = burst ? '#ffe9a0' : '#3a1a0e'; c.fillRect(32, -3.5, 4, 7); c.restore(); }
        c.beginPath(); c.arc(0, 0, 27, 0, TAU); fillStroke(c, '#4c3b36');
        c.fillStyle = 'rgba(255,255,255,0.1)'; c.beginPath(); c.arc(-4, -6, 20, 3.3, 5.3); c.lineTo(0, 0); c.fill();
        c.beginPath(); c.arc(0, 0, 18, 0, TAU); c.fillStyle = F('#2a201e'); c.fill();
        c.fillStyle = burst ? '#fff3c4' : '#ff8a2a'; c.beginPath(); c.arc(0, 0, 10 + (burst ? 3 : Math.sin(t * 6) * 1.5), 0, TAU); c.fill();
        c.strokeStyle = F('#2a201e'); c.lineWidth = 3; c.beginPath(); c.moveTo(-17, 0); c.lineTo(17, 0); c.moveTo(0, -17); c.lineTo(0, 17); c.stroke();
      } else if (k === 'warden') {
        const stun = f.state === 'stun';
        c.rotate(f.fa + (stun ? Math.sin(t * 30) * 0.12 : 0));
        if (wind) c.translate(-12 + rand(-3, 3), rand(-3, 3));
        c.lineWidth = 3;
        c.beginPath(); c.moveTo(-10, -52); for (let i = 0; i <= 7; i++) c.lineTo(-74 - (i % 2) * 16 + Math.sin(t * 3.2 + i * 1.3) * 5, -52 + i * 104 / 7); c.lineTo(-10, 52); c.closePath(); fillStroke(c, '#34142c');
        ell(c, 0, 0, 48, 58); fillStroke(c, '#4c2a46');
        c.fillStyle = F('#6d3c5f'); ell(c, 8, 0, 32, 38); c.fill();
        c.strokeStyle = F(f.col); c.lineWidth = 2.4; c.beginPath(); c.moveTo(-18, -22); c.lineTo(-4, -10); c.lineTo(-10, 6); c.lineTo(-26, 16); c.moveTo(-4, -10); c.lineTo(12, -14); c.stroke();
        c.fillStyle = stun ? '#ffffff' : f.col; c.beginPath(); c.arc(8, 0, (stun ? 15 : 10) + Math.sin(t * 8) * 2, 0, TAU); c.fill();
        c.strokeStyle = INK; c.lineWidth = 3;
        for (const s of [-1, 1]) {
          ell(c, 0, s * 56, 30, 22); fillStroke(c, '#7c5c84');
          c.fillStyle = 'rgba(255,255,255,0.14)'; ell(c, 4, s * 52, 16, 9); c.fill();
          for (const q of [-14, 4]) { c.beginPath(); c.moveTo(q - 8, s * 72); c.lineTo(q, s * 96); c.lineTo(q + 8, s * 72); c.closePath(); fillStroke(c, '#e6dcc6'); }
        }
        c.beginPath(); c.arc(24, 0, 25, 0, TAU); fillStroke(c, '#2a1626');
        c.strokeStyle = F('#efe6d2'); c.lineWidth = 8; c.beginPath(); c.moveTo(22, -21); c.quadraticCurveTo(46, -50, 72, -36); c.moveTo(22, 21); c.quadraticCurveTo(46, 50, 72, 36); c.stroke();
        c.fillStyle = f.state === 'burst' || wind || f.state === 'charge' ? '#ffffff' : f.col; rr(c, 38, -11, 7, 22, 3); c.fill();
        c.fillStyle = F('#c98a3c'); rr(c, 4, -4, 22, 8, 3); c.fill();
      } else if (k === 'sump') {
        c.rotate(f.fa);
        const tired = f.state === 'tired', cr = f.state === 'crouch', sq = cr ? 1.12 : 1; c.scale(cr ? 0.92 : 1, sq);
        c.lineWidth = 3;
        for (const s of [-1, 1]) {
          ell(c, -42, s * 56, 36, 21); fillStroke(c, '#3c682e'); ell(c, 30, s * 60, 24, 15); fillStroke(c, '#3c682e');
          c.fillStyle = F('#5a8a3a'); for (let i = -1; i <= 1; i++) { c.beginPath(); c.arc(50 + i * 4, s * (68 + Math.abs(i) * -4) + i * 7 * s, 6, 0, TAU); c.fill(); }
        }
        ell(c, 0, 0, 70, 64); fillStroke(c, '#578638');
        c.fillStyle = F('#7dae4a'); ell(c, -12, 0, 46, 40); c.fill();
        c.fillStyle = F('#3c682e'); for (const q of [[-34, -22, 8], [-18, 20, 7], [-46, 8, 6], [4, -34, 6], [-2, 36, 5], [-30, -2, 5]]) { c.beginPath(); c.arc(q[0], q[1], q[2], 0, TAU); c.fill(); }
        c.strokeStyle = F('#c98a3c'); c.lineWidth = 6; c.beginPath(); c.arc(-8, 0, 22, 0, TAU); c.stroke();
        c.fillStyle = F('#e0a44c'); for (let i = 0; i < 5; i++) { const a = i * TAU / 5; c.beginPath(); c.arc(-8 + Math.cos(a) * 22, Math.sin(a) * 22, 5, 0, TAU); c.fill(); }
        c.strokeStyle = INK; c.lineWidth = 3;
        if (f.state === 'spit') { c.fillStyle = 'rgba(230,255,190,0.9)'; ell(c, 62, 0, 12 + Math.sin(t * 20) * 4, 22); c.fill(); }
        c.strokeStyle = '#1e3814'; c.lineWidth = 4; c.beginPath(); c.arc(30, 0, 40, -0.7, 0.7); c.stroke();
        if (tired) { c.strokeStyle = '#ff8fb0'; c.lineWidth = 9; c.beginPath(); c.moveTo(66, 0); c.quadraticCurveTo(88, 4 + Math.sin(t * 6) * 6, 100, 14); c.stroke(); }
        c.strokeStyle = INK; c.lineWidth = 3;
        for (const s of [-1, 1]) {
          c.beginPath(); c.arc(42, s * 30, 17, 0, TAU); fillStroke(c, '#f0e9a0');
          if (tired) { c.fillStyle = F('#578638'); c.beginPath(); c.arc(42, s * 30, 17, -1.6, 1.6); c.fill(); c.strokeStyle = '#1a1a0c'; c.beginPath(); c.moveTo(42, s * 30 - 12); c.lineTo(42, s * 30 + 12); c.stroke(); c.strokeStyle = INK; }
          else { c.fillStyle = '#1a1a0c'; ell(c, 46, s * 30, 4, 12); c.fill(); c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.arc(38, s * 30 - 6, 3, 0, TAU); c.fill(); }
        }
      } else if (k === 'sentinel') {
        const beam = f.state === 'beam' || f.state === 'beamwarn';
        c.strokeStyle = rgba(f.col, 0.55); c.lineWidth = 3; c.setLineDash([14, 10]); c.lineDashOffset = -t * 30; c.beginPath(); c.arc(0, 0, 66, 0, TAU); c.stroke(); c.setLineDash([]);
        c.strokeStyle = INK; c.lineWidth = 2.6;
        for (let i = 0; i < 6; i++) {
          const a = f.fa + i * TAU / 6, q = 54 + Math.sin(t * 3 + i) * 4;
          c.save(); c.translate(Math.cos(a) * q, Math.sin(a) * q); c.rotate(a);
          c.beginPath(); c.moveTo(18, 0); c.lineTo(0, -8); c.lineTo(-8, 0); c.lineTo(0, 8); c.closePath(); fillStroke(c, '#7fb0e6');
          c.fillStyle = F('#dff0ff'); c.beginPath(); c.moveTo(18, 0); c.lineTo(0, -8); c.lineTo(0, 0); c.closePath(); c.fill(); c.restore();
        }
        poly(c, 6, 42, -f.fa * 0.5); fillStroke(c, '#3f68b0');
        c.fillStyle = F('#6f9fe0'); c.beginPath(); for (let i = 0; i < 3; i++) { const a = -f.fa * 0.5 + i * TAU / 6 - 0.5; if (i) c.lineTo(Math.cos(a) * 42, Math.sin(a) * 42); else c.moveTo(Math.cos(a) * 42, Math.sin(a) * 42); } c.lineTo(0, 0); c.closePath(); c.fill();
        poly(c, 6, 27, -f.fa * 0.5); c.fillStyle = F('#a8d4ff'); c.fill();
        poly(c, 3, 17, f.fa); c.fillStyle = F('#f2f9ff'); c.fill();
        c.fillStyle = beam ? '#ffffff' : '#14244f'; c.beginPath(); c.arc(0, 0, 8 + (beam ? Math.sin(t * 20) * 2 : 0), 0, TAU); c.fill();
      } else if (k === 'smith') {
        const stun = f.state === 'stun';
        c.rotate(f.fa + (stun ? Math.sin(t * 30) * 0.1 : 0));
        if (wind) c.translate(-12 + rand(-3, 3), rand(-3, 3));
        c.lineWidth = 3;
        const sl = f.state === 'slam' ? clamp(1 - f.st / 0.8, 0, 1) : 0, ha = f.state === 'slam' ? -0.3 - sl * 1.5 : f.state === 'after' ? 0.75 : -0.3 + Math.sin(t * 4) * 0.08;
        c.fillStyle = F('#241815'); const lg = Math.sin(t * 6) * 8 * (f.state === 'move' ? 1 : 0); ell(c, 10 + lg, -34, 22, 14); c.fill(); ell(c, 10 - lg, 34, 22, 14); c.fill();
        c.save(); c.translate(24, 62); c.rotate(ha);
        rr(c, 0, -6, 74, 12, 4); fillStroke(c, '#6a4a34'); rr(c, 62, -26, 36, 52, 6); fillStroke(c, '#7c727c');
        c.fillStyle = f.state === 'slam' || f.state === 'after' ? '#fff3c4' : f.col; c.fillRect(92, -22, 6, 44); c.restore();
        ell(c, 0, 0, 60, 68); fillStroke(c, '#3d2b26');
        c.fillStyle = F('#553a30'); ell(c, -8, 0, 40, 46); c.fill();
        rr(c, 18, -28, 38, 56, 9); c.fillStyle = '#160c0a'; c.fill(); c.stroke();
        const hot = f.state === 'spray' ? '#fff3c4' : f.phase > 2 ? '#ffb347' : '#ff7a2a';
        c.fillStyle = hot; for (let i = 0; i < 4; i++) c.fillRect(24, -22 + i * 12, 26, 7);
        for (const s of [-1, 1]) {
          ell(c, -2, s * 62, 31, 24); fillStroke(c, '#5d4239');
          c.beginPath(); c.arc(-10, s * 64, 10, 0, TAU); c.fillStyle = '#160c0a'; c.fill(); c.stroke();
          c.fillStyle = hot; c.beginPath(); c.arc(-10, s * 64, 4.5 + Math.sin(t * 9 + s) * 1.5, 0, TAU); c.fill();
          c.fillStyle = F('#8a6a56'); for (const q of [-18, 14]) { c.beginPath(); c.arc(q, s * 78, 3, 0, TAU); c.fill(); }
        }
        c.beginPath(); c.arc(14, 0, 23, 0, TAU); fillStroke(c, '#2a1b17');
        c.fillStyle = 'rgba(255,255,255,0.12)'; ell(c, 8, -8, 11, 7); c.fill();
        c.fillStyle = stun ? '#ffffff' : f.col; rr(c, 27, -10, 7, 20, 3); c.fill();
      }
      c.restore();
      FL = false;
      if (f.freeze > 0) {
        c.fillStyle = 'rgba(190,225,255,0.5)'; c.beginPath(); c.arc(f.x, f.y, f.r + 5, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(f.x - f.r * 0.5, f.y - f.r * 0.6); c.lineTo(f.x - f.r * 0.1, f.y - f.r * 0.1); c.moveTo(f.x + f.r * 0.2, f.y - f.r * 0.7); c.lineTo(f.x + f.r * 0.5, f.y - f.r * 0.2); c.stroke();
      } else if (f.daze > 0) {
        c.fillStyle = '#ffe45c'; for (let i = 0; i < 3; i++) { const a = t * 7 + i * TAU / 3; c.beginPath(); c.arc(f.x + Math.cos(a) * f.r * 0.7, f.y - f.r - 8 + Math.sin(a) * 6, 4, 0, TAU); c.fill(); }
      }
      if (!f.boss && f.hp < f.hp0 && f.hp0 > 1) {
        const w = 44; c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(f.x - w / 2 - 2, f.y - f.r - 18, w + 4, 8);
        c.fillStyle = f.col; c.fillRect(f.x - w / 2, f.y - f.r - 16, w * clamp(f.hp / f.hp0, 0, 1), 4);
      }
    }
    const br = f => f.br;

    /* warnings painted on the floor: lanes, rings, where something is about to land */
    function drawTelegraphs(c) {
      for (const f of g.foes) {
        if (f.dead) continue;
        const k = f.kind;
        if ((f.state === 'wind' && (k === 'ram' || k === 'warden' || k === 'smith')) || (f.state === 'coil' && k === 'leech')) {
          const len = k === 'leech' ? 300 : 900;
          c.save(); c.globalAlpha = 0.2 + 0.4 * (1 - clamp(f.st / 0.7, 0, 1)); c.strokeStyle = f.col; c.lineWidth = f.r * 1.4; c.lineCap = 'butt'; c.setLineDash([26, 18]); c.lineDashOffset = -g.t * 120;
          c.beginPath(); c.moveTo(f.x + f.dx * f.r, f.y + f.dy * f.r); c.lineTo(f.x + f.dx * len, f.y + f.dy * len); c.stroke(); c.restore();
        } else if (k === 'lancer' && f.state === 'aim') {
          const len = rayLen(f.x, f.y, f.dx, f.dy, 2400), q = clamp(1 - f.st / 1.05, 0, 1), lock = f.st < 0.32;
          c.save(); c.globalAlpha = 0.25 + q * 0.6; c.strokeStyle = lock ? '#ffffff' : f.col; c.lineWidth = lock ? 5 : 2 + q * 3; if (!lock) c.setLineDash([18, 12]);
          c.beginPath(); c.moveTo(f.x + f.dx * f.r, f.y + f.dy * f.r); c.lineTo(f.x + f.dx * len, f.y + f.dy * len); c.stroke(); c.restore();
        } else if (k === 'imp' && f.state === 'fuse') {
          const q = clamp(1 - f.st / 0.78, 0, 1);
          c.globalAlpha = 0.14 + q * 0.2; c.fillStyle = '#ff5a3a'; c.beginPath(); c.arc(f.x, f.y, 185 * q, 0, TAU); c.fill();
          c.globalAlpha = 0.85; c.strokeStyle = '#ff5a3a'; c.lineWidth = 3; c.beginPath(); c.arc(f.x, f.y, 185, 0, TAU); c.stroke(); c.globalAlpha = 1;
        } else if (k === 'sump' && (f.state === 'crouch' || f.state === 'air')) {
          const q = f.state === 'air' ? 1 : clamp(1 - f.st / 0.6, 0, 1), rad = f.r + 50;
          c.globalAlpha = 0.16 + q * 0.2; c.fillStyle = f.col; c.beginPath(); c.arc(f.lx, f.ly, rad * (f.state === 'air' ? clamp(1 - f.st / f.bt, 0, 1) : 0.2), 0, TAU); c.fill();
          c.globalAlpha = 0.9; c.strokeStyle = f.col; c.lineWidth = 4; c.setLineDash([16, 12]); c.lineDashOffset = g.t * 60; c.beginPath(); c.arc(f.lx, f.ly, rad, 0, TAU); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
        } else if (k === 'sentinel' && f.state === 'beamwarn') {
          c.save(); c.globalAlpha = 0.3 + 0.5 * (1 - clamp(f.st / 1.1, 0, 1)); c.strokeStyle = f.col; c.lineWidth = 3; c.setLineDash([20, 14]);
          for (let i = 0; i < f.beamN; i++) { const a = f.beamA + i * TAU / f.beamN, len = rayLen(f.x, f.y, Math.cos(a), Math.sin(a), 2400); c.beginPath(); c.moveTo(f.x, f.y); c.lineTo(f.x + Math.cos(a) * len, f.y + Math.sin(a) * len); c.stroke(); }
          c.restore();
        }
      }
      for (const r of g.rings) {
        const k = 1 - r.t / r.d;
        c.globalAlpha = 0.14 + k * 0.2; c.fillStyle = r.f.col; c.beginPath(); c.arc(r.f.x, r.f.y, r.r * k, 0, TAU); c.fill();
        c.globalAlpha = 0.9; c.strokeStyle = r.f.col; c.lineWidth = 4; c.beginPath(); c.arc(r.f.x, r.f.y, r.r, 0, TAU); c.stroke(); c.globalAlpha = 1;
      }
      for (const l of g.lobs) {
        const k = clamp(l.t / l.d, 0, 1);
        c.globalAlpha = 0.14 + k * 0.22; c.fillStyle = l.col; c.beginPath(); c.arc(l.x1, l.y1, 88 * k, 0, TAU); c.fill();
        c.globalAlpha = 0.85; c.strokeStyle = l.col; c.lineWidth = 3; c.beginPath(); c.arc(l.x1, l.y1, 88, 0, TAU); c.stroke(); c.globalAlpha = 1;
      }
      for (const z of g.zones) {
        const k = clamp(z.t / z.life, 0, 1);
        if (z.type === 'icicle') {
          c.globalAlpha = 0.12 + k * 0.26; c.fillStyle = '#9fd8ff'; c.beginPath(); c.arc(z.x, z.y, z.r * k, 0, TAU); c.fill();
          c.globalAlpha = 0.9; c.strokeStyle = '#d6ecff'; c.lineWidth = 3; c.beginPath(); c.arc(z.x, z.y, z.r, 0, TAU); c.stroke();
          c.globalAlpha = 0.35 * k; c.fillStyle = '#000'; ell(c, z.x, z.y, 26 * k, 12 * k); c.fill(); c.globalAlpha = 1;
        } else if (z.type === 'slime') {
          const a = Math.min(1, (z.life - z.t) / 0.8, z.t / 0.2);
          c.globalAlpha = 0.5 * a; c.fillStyle = '#3f7a2c'; blob(c, AG.u.rng(z.seed), z.x, z.y, z.r, z.r * 0.74, 0.08); c.fill();
          c.globalAlpha = 0.6 * a; c.strokeStyle = '#a5e06a'; c.lineWidth = 3; c.stroke();
          c.fillStyle = '#b8f07a'; for (let i = 0; i < 4; i++) { const q = (g.t * 0.5 + i * 0.27 + z.seed * 0.01) % 1; c.globalAlpha = 0.6 * a * (1 - q); c.beginPath(); c.arc(z.x + Math.cos(i * 2.4 + z.seed) * z.r * 0.5, z.y + Math.sin(i * 1.7 + z.seed) * z.r * 0.34, 3 + q * 9, 0, TAU); c.fill(); }
          c.globalAlpha = 1;
        } else if (z.type === 'fire') {
          const a = Math.min(1, (z.life - z.t) / 0.5);
          c.globalAlpha = 0.5 * a; c.fillStyle = '#1a0c08'; ell(c, z.x, z.y, z.r, z.r * 0.7); c.fill(); c.globalAlpha = 1;
        }
      }
      for (const s of g.spawns) {
        const k = clamp(1 - s.t / s.d, 0, 1), col = KIND[s.kind].col, r = KIND[s.kind].r * SC + 16;
        c.globalAlpha = 0.4 + k * 0.5; c.strokeStyle = col; c.lineWidth = 4; c.setLineDash([12, 10]); c.lineDashOffset = g.t * 60;
        c.beginPath(); c.arc(s.x, s.y, r * (1.6 - k * 0.6), 0, TAU); c.stroke(); c.setLineDash([]);
        c.globalAlpha = 0.25 + k * 0.4; c.lineWidth = 2; poly2(c, s.x, s.y, 3, r * k, g.t * 2); c.stroke(); poly2(c, s.x, s.y, 3, r * k, g.t * 2 + Math.PI); c.stroke(); c.globalAlpha = 1;
      }
    }
    function poly2(c, x, y, n, r, rot) { c.beginPath(); for (let i = 0; i < n; i++) { const a = rot + i * TAU / n; if (i) c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); }

    function drawUrn(c, u) {
      const th = g.theme, x = u.x, y = u.y, col = u.gold ? '#c9963c' : th.id === 'frost' ? '#7f98c4' : th.id === 'cistern' ? '#6a5a44' : th.id === 'forge' ? '#6a4a34' : '#8a6a58';
      c.fillStyle = 'rgba(0,0,0,0.4)'; ell(c, x, y + 14, 24, 10); c.fill();
      c.strokeStyle = INK; c.lineWidth = 2.2; c.lineJoin = 'round';
      if (th.id === 'cistern' && !u.gold) {          // a barrel
        rr(c, x - 20, y - 30, 40, 46, 8); c.fillStyle = col; c.fill(); c.stroke();
        c.fillStyle = 'rgba(0,0,0,0.25)'; for (let i = -1; i <= 1; i++) c.fillRect(x + i * 11 - 1, y - 29, 2, 44);
        c.fillStyle = '#8f9a98'; c.fillRect(x - 20, y - 22, 40, 5); c.fillRect(x - 20, y + 2, 40, 5);
        ell(c, x, y - 30, 20, 7); c.fillStyle = shade(col, 0.18); c.fill(); c.stroke();
      } else if (th.id === 'forge' && !u.gold) {     // an iron-bound crate
        c.fillStyle = col; c.fillRect(x - 22, y - 30, 44, 46); c.strokeRect(x - 22, y - 30, 44, 46);
        c.fillStyle = shade(col, 0.16); c.fillRect(x - 22, y - 30, 44, 12); c.strokeRect(x - 22, y - 30, 44, 12);
        c.strokeStyle = '#1f1715'; c.lineWidth = 4; c.beginPath(); c.moveTo(x - 20, y - 16); c.lineTo(x + 20, y + 14); c.moveTo(x + 20, y - 16); c.lineTo(x - 20, y + 14); c.stroke();
      } else {                                       // an urn
        c.beginPath(); c.moveTo(x - 9, y - 30); c.quadraticCurveTo(x - 27, y - 16, x - 20, y + 4); c.quadraticCurveTo(x - 14, y + 17, x, y + 17); c.quadraticCurveTo(x + 14, y + 17, x + 20, y + 4); c.quadraticCurveTo(x + 27, y - 16, x + 9, y - 30); c.closePath();
        c.fillStyle = col; c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.16)'; ell(c, x - 9, y - 10, 5, 12); c.fill();
        c.fillStyle = u.gold ? '#fff0b0' : shade(col, -0.35); c.fillRect(x - 19, y - 6, 38, 4);
        ell(c, x, y - 31, 12, 5); c.fillStyle = shade(col, 0.2); c.fill(); c.stroke(); ell(c, x, y - 31, 7, 2.5); c.fillStyle = '#0d090f'; c.fill();
        if (th.id === 'frost' && !u.gold) { c.fillStyle = 'rgba(230,244,255,0.7)'; ell(c, x, y - 33, 13, 4); c.fill(); }
      }
    }
    function drawPick(c, k) {
      const bobY = Math.sin(k.t * 3.4) * 6, x = k.x, y = k.y - 30 + k.z - bobY;
      c.fillStyle = 'rgba(0,0,0,0.35)'; ell(c, k.x, k.y + 8, 20 - bobY * 0.5, 8); c.fill();
      if (k.type === 'heart') {
        c.save(); c.translate(x, y); const s = 1 + Math.sin(k.t * 6) * 0.06; c.scale(s, s); heartPath(c, 24);
        c.fillStyle = C.heart; c.fill(); c.strokeStyle = INK; c.lineWidth = 2.4; c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.5)'; ell(c, -9, -9, 5, 3.4); c.fill(); c.restore();
      } else {
        const pw = POWERS[k.type];
        c.save(); c.translate(x, y); c.rotate(Math.sin(k.t * 2) * 0.12);
        c.beginPath(); c.moveTo(0, -32); c.lineTo(26, -8); c.lineTo(18, 26); c.lineTo(-18, 26); c.lineTo(-26, -8); c.closePath();
        c.fillStyle = '#17121f'; c.fill(); c.strokeStyle = pw.color; c.lineWidth = 3.5; c.lineJoin = 'round'; c.stroke();
        c.fillStyle = rgba(pw.color, 0.18); c.fill();
        c.restore();
        icon(c, k.type, '#ffffff', x, y + 2, 40);
      }
    }

    /* ---------- drawing: the chamber ---------- */
    const order = [];
    const bySy = (a, b) => a.sy - b.sy;
    function hole(x, y, rad, al) { if (al <= 0.01) return; dctx.globalAlpha = Math.min(1, al); dctx.drawImage(LIGHT, (x - rad) / 4, (y - rad) / 4, rad / 2, rad / 2); }

    function drawGate(c) {
      const th = g.theme, top = Y0 - WALLH + 12, hgt = WALLH - 12, k = g.gate;
      if (k > 0.02) {
        c.fillStyle = rgba(th.light, 0.16 * k); c.fillRect(CX - DOOR, top, DOOR * 2, hgt);
        for (let i = 0; i < 4; i++) { c.fillStyle = rgba(th.light, (0.3 - i * 0.06) * k); c.fillRect(CX - DOOR + 10 + i * 12, Y0 - 12 - i * 16, DOOR * 2 - 20 - i * 24, 3); }
      }
      c.save(); c.beginPath(); c.rect(CX - DOOR, top, DOOR * 2, hgt); c.clip(); c.translate(0, -k * (hgt - 10));
      for (let i = 0; i <= 6; i++) {
        const x = CX - DOOR + 14 + i * (DOOR * 2 - 28) / 6;
        c.fillStyle = '#211c26'; c.fillRect(x - 5, top - 4, 10, hgt - 6);
        c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(x - 5, top - 4, 2.5, hgt - 6);
        c.fillStyle = '#211c26'; c.beginPath(); c.moveTo(x - 6, top + hgt - 10); c.lineTo(x + 6, top + hgt - 10); c.lineTo(x, top + hgt + 2); c.closePath(); c.fill();
      }
      for (const y of [top + 16, top + 50]) { c.fillStyle = '#2c2632'; c.fillRect(CX - DOOR, y, DOOR * 2, 9); c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(CX - DOOR, y, DOOR * 2, 2); c.fillStyle = '#7d7488'; for (let i = 0; i <= 6; i++) c.fillRect(CX - DOOR + 12 + i * (DOOR * 2 - 28) / 6, y + 3, 4, 3); }
      c.restore();
    }

    function drawKnight(c) {
      const blink = p.inv > 0 && Math.floor(g.t * 20) % 2 && g.phase !== 'travel';
      for (const gh of p.ghost) { c.globalAlpha = clamp(gh.t / 0.28, 0, 1) * 0.36; drawHero(c, gh.x, gh.y, gh.fa, true); }
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(0,0,0,0.42)'; ell(c, p.x, p.y + PR * 0.55, PR * 0.95, PR * 0.4); c.fill();
      if (blink) c.globalAlpha = 0.4;
      const big = p.combo === 3 && p.slash > 0;
      let sword = p.fa + 0.95, len = 86;
      if (p.slash > 0) { const k = 1 - p.slash / p.dur, span = big ? TAU : g.boon.reach ? 3.1 : 2.5; sword = p.fa - p.swing * span / 2 + p.swing * span * k; len = g.boon.reach ? 172 : 150; }
      else if (p.cast > 0) sword = p.fa + 1.5;
      const behind = Math.sin(sword) < -0.2;
      if (behind) drawSword(c, p.x, p.y, sword, len);
      drawHero(c, p.x, p.y, p.fa, false);
      if (!behind) drawSword(c, p.x, p.y, sword, len);
      c.globalAlpha = 1;
      if (p.aegis || p.aegisFx > 0) {
        const col = POWERS.aegis.color, s = 1 + p.aegisFx * 0.5;
        c.save(); c.translate(p.x, p.y - 6); c.rotate(g.t * 0.9); c.globalAlpha = p.aegis ? 0.75 : p.aegisFx;
        c.strokeStyle = col; c.lineWidth = 3; c.setLineDash([30, 10]); poly(c, 6, 56 * s, 0); c.stroke(); c.setLineDash([]);
        c.globalAlpha *= 0.12; c.fillStyle = col; c.fill(); c.restore(); c.globalAlpha = 1;
      }
      for (let i = 0; i < p.nova; i++) {
        const a = -g.t * 1.6 + i * Math.PI, x = p.x + Math.cos(a) * 54, y = p.y - 8 + Math.sin(a) * 30;
        c.save(); c.translate(x, y); c.rotate(g.t * 2); c.fillStyle = '#1c1210'; c.strokeStyle = POWERS.nova.color; c.lineWidth = 2.5; poly(c, 4, 10, 0); c.fill(); c.stroke(); c.restore();
      }
    }

    function drawTorch(c, t, i) {
      const th = g.theme, x = t[0], y = t[1], fl = Math.sin(g.t * 11 + x) * 0.5 + Math.sin(g.t * 17 + y * 1.3) * 0.5;
      if (th.id === 'cistern') {            // a lantern of glow-moss
        c.fillStyle = '#a8f0d4'; c.beginPath(); c.arc(x, y - 6, 7 + fl * 0.8, 0, TAU); c.fill();
        c.strokeStyle = '#243a37'; c.lineWidth = 2.5; rr(c, x - 11, y - 18, 22, 24, 5); c.stroke(); c.beginPath(); c.moveTo(x, y - 18); c.lineTo(x, y + 6); c.stroke();
        gfx.glow(c, x, y - 6, 84 + fl * 6, th.light, 0.4);
      } else if (th.id === 'frost') {       // a cold crystal
        c.fillStyle = '#b8d8f8'; c.beginPath(); c.moveTo(x, y - 26); c.lineTo(x + 9, y - 8); c.lineTo(x, y + 6); c.lineTo(x - 9, y - 8); c.closePath(); c.fill();
        c.fillStyle = '#7fb0e8'; c.beginPath(); c.moveTo(x, y - 26); c.lineTo(x + 9, y - 8); c.lineTo(x, y - 8); c.closePath(); c.fill();
        gfx.glow(c, x, y - 8, 84 + Math.sin(g.t * 2 + i) * 8, th.light, 0.4);
      } else {
        c.fillStyle = th.id === 'forge' ? '#ff7a2a' : '#ff9a3d'; c.beginPath(); c.moveTo(x - 10, y + 6); c.quadraticCurveTo(x - 14, y - 10, x + fl * 4, y - 30 - fl * 6); c.quadraticCurveTo(x + 14, y - 10, x + 10, y + 6); c.closePath(); c.fill();
        c.fillStyle = '#ffd98a'; c.beginPath(); c.moveTo(x - 6, y + 5); c.quadraticCurveTo(x - 8, y - 6, x + fl * 2, y - 18 - fl * 4); c.quadraticCurveTo(x + 8, y - 6, x + 6, y + 5); c.closePath(); c.fill();
        c.fillStyle = '#fff6d8'; ell(c, x, y, 3.4, 5); c.fill();
        gfx.glow(c, x, y - 8, 100 + fl * 14, th.light, 0.48);
      }
    }

    function draw(c) {
      const th = g.theme, t = g.t;
      if (g.phase === 'descend') { drawDescend(c); return; }
      c.drawImage(art.floor, 0, 0);
      drawGate(c);
      /* hazards that move a little */
      for (const h of g.haz) {
        if (h.type === 'pool') {
          c.strokeStyle = '#bffff0'; c.lineWidth = 2;
          for (let i = 0; i < 3; i++) { const q = (t * 0.22 + i / 3 + h.seed * 0.137) % 1; c.globalAlpha = (1 - q) * 0.3; ell(c, h.x + Math.sin(h.seed + i) * 20, h.y, h.rx * q * 0.8, h.ry * q * 0.8); c.stroke(); }
          c.globalAlpha = 1;
        } else if (h.type === 'lava') {
          c.globalAlpha = 0.1 + 0.09 * Math.sin(t * 2.2 + h.x); c.fillStyle = '#fff0b0'; rr(c, h.x + 6, h.y + 6, h.w - 12, h.h - 12, 16); c.fill(); c.globalAlpha = 1;
        } else if (h.type === 'vent' && h.state !== 'idle') {
          const q = h.state === 'warn' ? clamp(1 - h.st / 1.1, 0, 1) : 1;
          c.globalAlpha = 0.25 + q * 0.6; c.fillStyle = h.state === 'burst' ? '#ffa64a' : th.accent; c.beginPath(); c.arc(h.x, h.y, h.r * 0.74, 0, TAU); c.fill();
          c.globalAlpha = 0.5 + q * 0.4; c.strokeStyle = th.accent; c.lineWidth = 3; c.setLineDash([10, 8]); c.lineDashOffset = t * 40; c.beginPath(); c.arc(h.x, h.y, h.r + 6, 0, TAU); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
        }
      }
      drawTelegraphs(c);

      /* everything that stands on the floor, far to near */
      order.length = 0;
      for (const b of g.pillars) { b.sy = b.y + b.h; order.push(b); }
      for (const u of g.urns) if (!u.dead) { u.sy = u.y + 12; order.push(u); }
      for (const k of g.picks) { k.sy = k.y; order.push(k); }
      for (const f of g.foes) if (!f.dead) { f.sy = f.air > 0 ? 5000 : f.y + f.r * 0.3; order.push(f); }
      if (g.phase !== 'dead') { p.sy = p.y + PR * 0.3; p.dk = 'hero'; order.push(p); }
      order.sort(bySy);
      for (const o of order) {
        if (o.dk === 'pillar') c.drawImage(art.pillars, o.x - 3, o.y - PH - 3, o.w + 6, o.h + PH + 6, o.x - 3, o.y - PH - 3, o.w + 6, o.h + PH + 6);
        else if (o.dk === 'urn') drawUrn(c, o);
        else if (o.dk === 'pick') drawPick(c, o);
        else if (o.dk === 'foe') drawFoe(c, o);
        else drawKnight(c);
      }
      /* shots and thrown things */
      for (const o of g.orbs) {
        c.fillStyle = 'rgba(0,0,0,0.3)'; ell(c, o.x, o.y + 18, o.r * 0.8, o.r * 0.34); c.fill();
        c.fillStyle = o.col; c.beginPath(); c.arc(o.x, o.y, o.r, 0, TAU); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(o.x, o.y, o.r * 0.52, 0, TAU); c.fill();
      }
      for (const l of g.lobs) {
        const k = clamp(l.t / l.d, 0, 1), x = lerp(l.x0, l.x1, k), y = lerp(l.y0, l.y1, k), hgt = Math.sin(k * Math.PI) * 190;
        c.fillStyle = 'rgba(0,0,0,0.35)'; ell(c, x, y + 10, 18 - hgt * 0.04, 8 - hgt * 0.02); c.fill();
        c.fillStyle = '#4f8a32'; c.beginPath(); c.arc(x, y - hgt, 17 + Math.sin(l.t * 20) * 2, 0, TAU); c.fill();
        c.fillStyle = '#c8f58a'; c.beginPath(); c.arc(x - 4, y - hgt - 5, 7, 0, TAU); c.fill();
      }

      /* darkness: the room's own, less every light now burning */
      dctx.globalCompositeOperation = 'copy'; dctx.globalAlpha = 1; dctx.drawImage(art.amb, 0, 0);
      dctx.globalCompositeOperation = 'destination-out';
      if (g.phase !== 'dead') hole(p.x, p.y, 340, 0.86);
      { const sp = g.theme.id === 'frost' ? 0.3 : 1; for (const q of TORCHES) { const fl = Math.sin(t * 5.3 * sp + q[0]) * 0.5 + Math.sin(t * 8.9 * sp + q[1] * 1.3) * 0.5; hole(q[0] + (q[2] === 1 ? 80 : q[2] === 2 ? -80 : 0), q[1] + (q[2] === 0 ? 115 : 0), 330, 0.2 + fl * 0.2); } }
      hole(CX, Y0 + 30, 460, 0.75 * g.gate);
      for (const b of g.bolts) hole(b.x, b.y, b.kind === 'fire' ? 300 : b.kind === 'wave' ? 230 : 130, b.kind === 'spark' ? 0.5 : 0.8);
      for (const o of g.orbs) hole(o.x, o.y, 84, 0.34);
      for (const f of g.foes) if (!f.dead) hole(f.x, f.y, f.r * (f.boss ? 3.4 : 2.7), f.boss ? 0.5 : 0.32);
      for (const k of g.picks) hole(k.x, k.y - 20, 130, 0.5);
      for (const z of g.zones) if (z.type === 'fire') hole(z.x, z.y, 150, 0.5);
      for (const h of g.haz) if (h.type === 'vent' && h.state !== 'idle') hole(h.x, h.y, h.state === 'burst' ? 330 : 200, h.state === 'burst' ? 0.85 : 0.4);
      for (const s of g.shocks) for (let i = 0; i < 8; i++) hole(s.x + Math.cos(i * TAU / 8) * s.r, s.y + Math.sin(i * TAU / 8) * s.r, 150, 0.3);
      if (g.boss && g.boss.state === 'beam') { const f = g.boss; for (let i = 0; i < f.beamN; i++) { const a = f.beamA + i * TAU / f.beamN; for (let q = 120; q < 1200; q += 180) hole(f.x + Math.cos(a) * q, f.y + Math.sin(a) * q, 170, 0.45); } }
      if (g.flare > 0) hole(g.flareX, g.flareY, 460, g.flare * 3.4);
      if (g.novaFx > 0) hole(g.novaX, g.novaY, 900, g.novaFx * 2);
      dctx.globalAlpha = 1;
      c.drawImage(dark, 0, 0, W, H);

      /* light: flames, glows, sparks */
      for (let i = 0; i < TORCHES.length; i++) drawTorch(c, TORCHES[i], i);
      if (th.id === 'forge') for (const x of [580, 1340]) gfx.glow(c, x, Y0 - 44, 150 + Math.sin(t * 5 + x) * 14, th.light, 0.5);
      for (const b of g.pillars) for (let i = 0; i < b.glow.length; i += 2) gfx.glow(c, b.glow[i], b.glow[i + 1], 44 + Math.sin(t * 9 + i + b.x) * 5, '#ffb066', 0.6);
      if (g.gate > 0.05) { gfx.glow(c, CX, Y0 - 30, 260, th.light, 0.5 * g.gate); gfx.glow(c, CX, Y0 + 60, 300, th.light, 0.16 * g.gate); }
      for (const h of g.haz) {
        if (h.type === 'lava') { const n = Math.max(1, Math.round(Math.max(h.w, h.h) / 150)); for (let i = 0; i < n; i++) gfx.glow(c, h.x + h.w * (h.w > h.h ? (i + 0.5) / n : 0.5), h.y + h.h * (h.w > h.h ? 0.5 : (i + 0.5) / n), 150, '#ff6a2a', 0.26 + 0.06 * Math.sin(t * 2 + i)); }
        else if (h.type === 'vent' && h.state !== 'idle') {
          const b = h.state === 'burst';
          gfx.glow(c, h.x, h.y, b ? 220 : 120, th.accent, b ? 0.5 : 0.4);
          if (b) for (let i = 0; i < 3; i++) { const fl = Math.sin(t * 22 + i * 2.1 + h.x) * 8, w = 46 - i * 13, hh = 150 - i * 36; c.fillStyle = i === 0 ? '#e8551c' : i === 1 ? '#ff9a36' : '#ffd77a'; c.beginPath(); c.moveTo(h.x - w, h.y + 10); c.quadraticCurveTo(h.x - w * 1.1, h.y - hh * 0.5, h.x + fl, h.y - hh - fl); c.quadraticCurveTo(h.x + w * 1.1, h.y - hh * 0.5, h.x + w, h.y + 10); c.closePath(); c.fill(); }
        }
      }
      for (const z of g.zones) if (z.type === 'fire') { const a = Math.min(1, (z.life - z.t) / 0.5), fl = Math.sin(t * 18 + z.x) * 5; c.globalAlpha = a; c.fillStyle = '#ff8a3d'; c.beginPath(); c.moveTo(z.x - 24, z.y + 8); c.quadraticCurveTo(z.x - 26, z.y - 20, z.x + fl, z.y - 52 - fl); c.quadraticCurveTo(z.x + 26, z.y - 20, z.x + 24, z.y + 8); c.closePath(); c.fill(); c.fillStyle = '#ffe2a0'; c.beginPath(); c.moveTo(z.x - 11, z.y + 6); c.quadraticCurveTo(z.x - 12, z.y - 10, z.x - fl * 0.5, z.y - 26); c.quadraticCurveTo(z.x + 12, z.y - 10, z.x + 11, z.y + 6); c.closePath(); c.fill(); c.globalAlpha = 1; gfx.glow(c, z.x, z.y - 10, 90, '#ff7a3d', 0.4 * a); }
      for (const f of g.foes) if (!f.dead) gfx.glow(c, f.x, f.y, f.r * (f.boss ? 2.6 : 2.3), f.col, f.boss ? 0.26 : 0.2);
      for (const o of g.orbs) gfx.glow(c, o.x, o.y, 40, o.col, 0.6);
      for (const k of g.picks) gfx.glow(c, k.x, k.y - 30, 76 + Math.sin(k.t * 3.6) * 8, k.type === 'heart' ? C.heart : POWERS[k.type].color, 0.5);
      for (const e of g.embers) { c.fillStyle = '#ffe2a0'; c.beginPath(); c.arc(e.x, e.y, 5 + Math.sin(t * 10 + e.x) * 1.5, 0, TAU); c.fill(); gfx.glow(c, e.x, e.y, 26, C.ember, 0.7); }
      /* beams and rings */
      c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      if (g.boss && g.boss.state === 'beam') {
        const f = g.boss;
        for (let i = 0; i < f.beamN; i++) {
          const a = f.beamA + i * TAU / f.beamN, bx = Math.cos(a), by = Math.sin(a), len = rayLen(f.x, f.y, bx, by, 2400), w = 1 + Math.sin(t * 40 + i) * 0.12;
          c.globalAlpha = 0.32; c.strokeStyle = f.col; c.lineWidth = 40 * w; c.beginPath(); c.moveTo(f.x + bx * 40, f.y - 14 + by * 40); c.lineTo(f.x + bx * len, f.y + by * len); c.stroke();
          c.globalAlpha = 0.8; c.lineWidth = 16 * w; c.stroke(); c.strokeStyle = '#fff'; c.globalAlpha = 1; c.lineWidth = 6; c.stroke();
        }
      }
      for (const b of g.beams) { const k = b.t / 0.24; c.globalAlpha = k * 0.5; c.strokeStyle = b.col; c.lineWidth = 34 * k; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x + b.dx * b.len, b.y + b.dy * b.len); c.stroke(); c.globalAlpha = k; c.strokeStyle = '#fff'; c.lineWidth = 8 * k; c.stroke(); }
      for (const s of g.shocks) { const k = 1 - s.r / s.max; c.globalAlpha = 0.25 + k * 0.4; c.strokeStyle = s.col; c.lineWidth = s.w; c.beginPath(); c.arc(s.x, s.y, s.r, 0, TAU); c.stroke(); c.globalAlpha = 0.7 + k * 0.3; c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke(); }
      for (const a of g.arcs) {
        const r = AG.u.rng(Math.floor(a.seed * 100 + t * 30)), n = 6, nx = -(a.y1 - a.y0), ny = a.x1 - a.x0, l = Math.hypot(nx, ny) || 1;
        c.globalAlpha = a.t / 0.22; c.strokeStyle = POWERS.storm.color; c.lineWidth = 7; c.beginPath(); c.moveTo(a.x0, a.y0);
        for (let i = 1; i < n; i++) { const q = i / n, j = (r() - 0.5) * 50; c.lineTo(lerp(a.x0, a.x1, q) + nx / l * j, lerp(a.y0, a.y1, q) + ny / l * j); }
        c.lineTo(a.x1, a.y1); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.stroke();
      }
      /* the knight's bolts */
      for (const b of g.bolts) {
        const a = Math.atan2(b.vy, b.vx);
        if (b.kind === 'wave') { const k = 1 - b.t / b.life; c.globalAlpha = 0.5 * k + 0.2; c.strokeStyle = '#ff8a3d'; c.lineWidth = 30; c.beginPath(); c.arc(b.x - Math.cos(a) * 70, b.y - Math.sin(a) * 70, 96, a - 0.85, a + 0.85); c.stroke(); c.globalAlpha = 0.9; c.strokeStyle = '#fff0c0'; c.lineWidth = 8; c.stroke(); }
        else if (b.kind === 'spark') { c.globalAlpha = 1; c.strokeStyle = POWERS.storm.color; c.lineWidth = 8; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x - b.vx * 0.04, b.y - b.vy * 0.04); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.stroke(); }
        else { c.globalAlpha = 0.7; c.strokeStyle = '#ff7a3d'; c.lineWidth = 20; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x - b.vx * 0.06, b.y - b.vy * 0.06); c.stroke(); c.globalAlpha = 1; c.fillStyle = '#fff3c4'; c.beginPath(); c.arc(b.x, b.y, 13, 0, TAU); c.fill(); }
      }
      c.restore();
      for (const b of g.bolts) gfx.glow(c, b.x, b.y, b.kind === 'fire' ? 130 : 80, b.kind === 'spark' ? POWERS.storm.color : '#ff8a3d', 0.7);
      if (g.flare > 0) gfx.glow(c, g.flareX, g.flareY, 300, '#ff9a4d', g.flare * 3);
      if (g.novaFx > 0) gfx.glow(c, g.novaX, g.novaY, 620, POWERS.nova.color, g.novaFx * 1.6);

      /* the blade's arc, the knight's own light, what he carries */
      if (g.phase !== 'dead') {
        if (p.slash > 0) {
          const big = p.combo === 3, k = 1 - p.slash / p.dur, rk = g.boon.reach ? 1.2 : 1, reach = (big ? 235 : 205) * rk, span = big ? TAU : g.boon.reach ? 3.1 : 2.5;
          const a = p.fa - p.swing * span / 2 + p.swing * span * k, col = p.fury > 0 ? POWERS.fury.color : p.storm > 0 ? POWERS.storm.color : C.hero;
          c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'butt';
          for (let i = 0; i < 9; i++) {
            const tail = a - p.swing * Math.min(span * k, 0.14 + i * 0.13);
            c.globalAlpha = 0.105 - i * 0.008; c.strokeStyle = i > 1 ? col : C.blade; c.lineWidth = 56 - i * 3.5;
            c.beginPath(); c.arc(p.x, p.y - 6, reach - 44, Math.min(a, tail), Math.max(a, tail)); c.stroke();
          }
          c.globalAlpha = 0.8; c.strokeStyle = '#fff'; c.lineWidth = 3.5; c.lineCap = 'round';
          const tl = a - p.swing * Math.min(span * k, 0.9);
          c.beginPath(); c.arc(p.x, p.y - 6, reach - 8, Math.min(a, tl), Math.max(a, tl)); c.stroke();
          c.restore();
        }
        gfx.glow(c, p.x, p.y, 190, p.fury > 0 ? POWERS.fury.color : C.hero, p.fury > 0 ? 0.26 : 0.13);
        if (p.storm > 0) for (let i = 0; i < 3; i++) { const a = t * 9 + i * 2.1, q = 44 + Math.sin(t * 13 + i) * 10; gfx.glow(c, p.x + Math.cos(a) * q, p.y - 6 + Math.sin(a) * q * 0.7, 16, POWERS.storm.color, 0.9); }
        if (p.cast > 0) gfx.glow(c, p.x + Math.cos(p.fa) * 34, p.y - 6 + Math.sin(p.fa) * 34, 90, '#ff9a4d', p.cast * 3);
        for (let i = 0; i < (g.boon.wisp || 0); i++) {
          const a = p.wispA + i * Math.PI, x = p.x + Math.cos(a) * 96, y = p.y + Math.sin(a) * 96;
          c.fillStyle = '#fff3c4'; c.beginPath(); c.arc(x, y, 8, 0, TAU); c.fill(); gfx.glow(c, x, y, 52, C.gold, 0.8);
          gfx.glow(c, p.x + Math.cos(a - 0.4) * 96, p.y + Math.sin(a - 0.4) * 96, 30, C.gold, 0.35);
        }
      }
      /* what hangs in the air */
      c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = th.mote;
      for (const m of motes) { c.globalAlpha = (0.22 + 0.3 * Math.abs(Math.sin(m.ph * 1.3))) * (th.id === 'frost' ? 1.2 : 1); c.fillRect(m.x, m.y, m.s, m.s); }
      c.restore();
      parts.draw(c); pops.draw(c);
      if (g.cards) drawCards(c);
      else if (g.fade > 0) { c.globalAlpha = g.fade; c.fillStyle = '#05030f'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
      if (AG.demo) return;
      if (g.cards) return;
      drawHud(c);
      if (g.phase === 'won') drawEnding(c);
    }

    /* ---------- HUD and screens ---------- */
    function chip(c, x, y, type, left, total) {
      const pw = POWERS[type], low = left < 3;
      c.save();
      if (low && Math.sin(g.t * 16) > 0.2) c.globalAlpha = 0.45;
      rr(c, x, y, 200, 48, 10); c.fillStyle = 'rgba(8,5,14,0.78)'; c.fill();
      c.strokeStyle = pw.color; c.lineWidth = 2; c.globalAlpha *= 0.7; c.stroke(); c.globalAlpha /= 0.7;
      icon(c, type, pw.color, x + 25, y + 24, 34);
      gfx.text(c, pw.name, x + 48, y + 17, pw.name.length > 9 ? 15 : 18, pw.color, 'left', 'ui', 700);
      gfx.text(c, Math.ceil(left) + 's', x + 190, y + 17, 18, '#fff', 'right', 'ui', 700);
      c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(x + 48, y + 31, 142, 6);
      c.fillStyle = low ? '#ffffff' : pw.color; c.fillRect(x + 48, y + 31, 142 * clamp(left / total, 0, 1), 6);
      c.restore();
    }
    function heldChip(c, x, y, type, label, key) {
      const pw = POWERS[type];
      c.save();
      rr(c, x, y, 128, 48, 10); c.fillStyle = 'rgba(8,5,14,0.78)'; c.fill();
      c.strokeStyle = pw.color; c.lineWidth = 2; c.globalAlpha = 0.7; c.stroke(); c.globalAlpha = 1;
      icon(c, type, pw.color, x + 25, y + 24, 34);
      gfx.text(c, label, x + 48, y + 25, label.length > 3 ? 18 : 22, '#fff', 'left', 'ui', 700);
      if (key) keycap(c, x + 104, y + 24, key, pw.color);
      c.restore();
    }
    function keycap(c, x, y, key, col) {
      c.beginPath(); c.arc(x, y, 15, 0, TAU); c.fillStyle = col; c.fill();
      gfx.text(c, key, x, y + 1, 20, '#0b0712', 'center', 'ui', 700);
    }
    const keys = () => AG.settings.prompts === 'keys';

    function drawHud(c) {
      const th = g.theme, boss = g.boss, bossRoom = g.room === ROOMS;
      AG.hud(c, { score: g.score, best: AG.scores.get('ember'), lives: 0, label: bossRoom ? th.bossName : th.name, sub: boss ? '' : 'DEPTH ' + (g.depth + 1) + ' \u00b7 ' + (bossRoom ? 'KEEPER\u2019S HALL' : 'CHAMBER ' + g.room + ' OF ' + (ROOMS - 1)), accent: C.hero, mult: g.mult });
      for (let i = 0; i < g.maxHearts; i++) {
        const slot = g.maxHearts - 1 - i;
        c.save(); c.translate(W - 84 - i * 46, 88); heartPath(c, 13);
        if (slot < g.hearts) { c.fillStyle = C.heart; c.fill(); } else { c.fillStyle = 'rgba(0,0,0,0.4)'; c.fill(); c.strokeStyle = 'rgba(255,93,122,0.5)'; c.lineWidth = 2; c.stroke(); }
        c.restore();
      }
      if (boss) {
        const k = clamp(boss.hp / boss.hp0, 0, 1), bw = 640, x = CX - bw / 2, y = 80;
        c.fillStyle = 'rgba(8,5,14,0.8)'; rr(c, x - 5, y - 5, bw + 10, 22, 6); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(x, y, bw, 12);
        c.fillStyle = boss.inv > 0 ? '#ffffff' : boss.col; c.fillRect(x, y, bw * k, 12);
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x, y, bw * k, 4);
        c.fillStyle = 'rgba(8,5,14,0.9)'; c.fillRect(x + bw * 0.33 - 1.5, y - 2, 3, 16); c.fillRect(x + bw * 0.66 - 1.5, y - 2, 3, 16);
      }
      /* bottom strip: timed relics left, the bolt and boons in the middle, held relics right */
      const y = H - 62;
      let px = 64;
      for (const k of ['fury', 'haste', 'storm']) if (p[k] > 0) { chip(c, px, y, k, p[k], POWERS[k].time); px += 208; }
      let hx = W - 64 - 128;
      if (p.nova > 0) { heldChip(c, hx, y, 'nova', 'x' + p.nova, keys() ? 'V' : 'Y'); hx -= 136; }
      if (p.aegis) heldChip(c, hx, y, 'aegis', 'READY', '');
      const bx = CX - 250;
      keycap(c, bx, y + 24, keys() ? 'C' : 'X', p.mana >= 1 ? '#ff9a4d' : 'rgba(255,255,255,0.3)');
      for (let i = 0; i < 3; i++) {
        const k = clamp(p.mana - i, 0, 1), x = bx + 42 + i * 34;
        c.save(); c.translate(x, y + 24 + (p.dry > 0 && k < 1 ? Math.sin(g.t * 60) * 2 : 0));
        c.beginPath(); c.moveTo(0, -15); c.lineTo(11, 0); c.lineTo(0, 15); c.lineTo(-11, 0); c.closePath();
        c.fillStyle = 'rgba(8,5,14,0.8)'; c.fill(); c.strokeStyle = k >= 1 ? '#ffb347' : 'rgba(255,179,71,0.45)'; c.lineWidth = 2; c.stroke();
        if (k > 0) { c.save(); c.clip(); c.fillStyle = k >= 1 ? '#ff9a4d' : 'rgba(255,154,77,0.55)'; c.fillRect(-12, 15 - 30 * k, 24, 30 * k); c.restore(); }
        c.restore();
      }
      let ix = bx + 170;
      for (const b of BOONS) { const n = g.boon[b.id]; if (!n) continue; icon(c, b.id, b.color, ix, y + 24, 34); if (n > 1) gfx.text(c, String(n), ix + 13, y + 36, 15, '#fff', 'center', 'ui', 700); ix += 40; }
      /* a relic or boon names itself as it is taken */
      const q = g.call;
      if (q.t < 2.1) {
        const a = clamp(Math.min(q.t * 7, (2.1 - q.t) * 3), 0, 1), pop = 1 + Math.max(0, 0.14 - q.t) * 2.4;
        c.globalAlpha = a * 0.72; c.fillStyle = 'rgba(8,5,14,1)'; rr(c, CX - 330, 118, 660, 78, 14); c.fill();
        c.globalAlpha = a; gfx.text(c, q.name, CX, 144, 34 * pop, q.color, 'center', 'display');
        gfx.text(c, q.sub, CX, 178, 21, '#fff', 'center', 'ui', 500);
        c.globalAlpha = 1;
      }
      if (g.phase === 'clear' && g.gate > 0.5) { const b = Math.sin(g.t * 6) * 8; c.beginPath(); c.moveTo(CX - 26, Y0 + 96 + b); c.lineTo(CX, Y0 + 66 + b); c.lineTo(CX + 26, Y0 + 96 + b); gfx.neon(c, '#fff', 6); }
      banner.draw(c);
    }

    function track(c, y, cur) {          // the four depths as a stair, where you stand lit
      for (let d = 0; d < DEPTHS; d++) {
        const x = CX - 330 + d * 220, th = THEMES[d], on = d === cur, done = d < cur;
        if (d) { c.fillStyle = done || on ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.14)'; c.fillRect(x - 172, y - 1.5, 124, 3); }
        c.save(); c.translate(x - 20, y); c.rotate(Math.PI / 4);
        c.fillStyle = on ? th.accent : done ? rgba(th.accent, 0.55) : 'rgba(255,255,255,0.08)'; c.fillRect(-13, -13, 26, 26);
        c.strokeStyle = on ? '#fff' : rgba(th.accent, 0.7); c.lineWidth = on ? 3 : 2; c.strokeRect(-13, -13, 26, 26); c.restore();
        gfx.text(c, th.name, x - 20, y + 44, 17, on ? '#fff' : 'rgba(255,255,255,0.5)', 'center', 'ui', 700);
      }
    }
    function drawCards(c) {
      const cd = g.cards, n = cd.items.length, cw = 400, ch = 470, gap = 44, total = n * cw + (n - 1) * gap, x0 = CX - total / 2, y0 = 300;
      c.fillStyle = 'rgba(5,3,10,0.86)'; c.fillRect(0, 0, W, H);
      const a = clamp(cd.t * 4, 0, 1);
      c.globalAlpha = a;
      gfx.text(c, cd.title, CX, 150, 60, '#fff', 'center', 'display');
      gfx.text(c, cd.sub, CX, 214, 26, 'rgba(255,255,255,0.72)', 'center', 'ui', 500);
      for (let i = 0; i < n; i++) {
        const it = cd.items[i], on = i === cd.sel, e = AG.u.smooth(clamp(cd.t * 3.2 - i * 0.22, 0, 1));
        const x = x0 + i * (cw + gap), y = y0 + (1 - e) * 80 - (on ? 16 : 0);
        c.globalAlpha = a * e * (on ? 1 : 0.62);
        if (on) gfx.glow(c, x + cw / 2, y + ch / 2, 380, it.color, 0.2);
        rr(c, x, y, cw, ch, 22); c.fillStyle = on ? '#171022' : '#0f0b17'; c.fill();
        c.fillStyle = rgba(it.color, on ? 0.13 : 0.06); c.fill();
        c.strokeStyle = on ? it.color : rgba(it.color, 0.45); c.lineWidth = on ? 4 : 2; c.stroke();
        if (on) { c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.5; rr(c, x + 7, y + 7, cw - 14, ch - 14, 16); c.stroke(); }
        c.beginPath(); c.arc(x + cw / 2, y + 122, 70, 0, TAU); c.fillStyle = 'rgba(0,0,0,0.42)'; c.fill(); c.strokeStyle = rgba(it.color, 0.8); c.lineWidth = 3; c.stroke();
        c.save(); c.setLineDash([6, 10]); c.lineDashOffset = -g.t * 14; c.beginPath(); c.arc(x + cw / 2, y + 122, 82, 0, TAU); c.strokeStyle = rgba(it.color, 0.4); c.lineWidth = 2; c.stroke(); c.restore();
        icon(c, it.icon, it.color, x + cw / 2, y + 122, 92);
        gfx.text(c, it.name, x + cw / 2, y + 250, it.name.length > 13 ? 27 : 31, on ? tint(it.color) : '#fff', 'center', 'display');
        for (let k = 0; k < it.text.length; k++) gfx.text(c, it.text[k], x + cw / 2, y + 312 + k * 36, 26, 'rgba(255,255,255,0.82)', 'center', 'ui', 500);
        if (it.tag) { c.font = '700 18px ' + gfx.FONT_UI; const tw = c.measureText(it.tag).width + 32; rr(c, x + cw / 2 - tw / 2, y + ch - 66, tw, 34, 17); c.fillStyle = rgba(it.color, 0.2); c.fill(); c.strokeStyle = rgba(it.color, 0.7); c.lineWidth = 1.5; c.stroke(); gfx.text(c, it.tag, x + cw / 2, y + ch - 48, 18, it.color, 'center', 'ui', 700); }
      }
      c.globalAlpha = a;
      track(c, 872, cd.kind === 'start' ? cd.sel : cd.at);
      const ky = 992, lab = cd.kind === 'start' ? 'Descend' : 'Take it';
      keycap(c, CX - 150, ky, keys() ? '\u2190' : '\u25c0', 'rgba(255,255,255,0.85)'); keycap(c, CX - 112, ky, keys() ? '\u2192' : '\u25b6', 'rgba(255,255,255,0.85)');
      gfx.text(c, 'Choose', CX - 86, ky + 1, 24, 'rgba(255,255,255,0.8)', 'left', 'ui', 700);
      if (keys()) { rr(c, CX + 34, ky - 16, 84, 32, 8); c.fillStyle = C.hero; c.fill(); gfx.text(c, 'SPACE', CX + 76, ky + 1, 18, '#0b0712', 'center', 'ui', 700); gfx.text(c, lab, CX + 130, ky + 1, 24, '#fff', 'left', 'ui', 700); }
      else { keycap(c, CX + 60, ky, 'A', C.hero); gfx.text(c, lab, CX + 86, ky + 1, 24, '#fff', 'left', 'ui', 700); }
      c.globalAlpha = 1;
    }
    function drawDescend(c) {
      const th = THEMES[g.nextDepth] || g.theme, t = g.phaseT, a = clamp(Math.min(t * 2.4, (3 - t) * 2.4), 0, 1);
      c.fillStyle = '#05030a'; c.fillRect(0, 0, W, H);
      c.fillStyle = 'rgb(' + th.dark[0] * 2 + ',' + th.dark[1] * 2 + ',' + th.dark[2] * 2 + ')'; c.fillRect(0, 0, W, H);
      gfx.glow(c, CX, 470, 760, th.accent, 0.1 * a);
      // steps going down into the dark
      for (let i = 0; i < 7; i++) { const w = 760 - i * 86, y = 700 + i * 34 + (1 - AG.u.smooth(clamp(t * 1.4 - i * 0.08, 0, 1))) * 40; c.globalAlpha = a * (0.5 - i * 0.065); c.fillStyle = th.face; c.fillRect(CX - w / 2, y, w, 22); c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(CX - w / 2, y, w, 3); }
      c.globalAlpha = a;
      gfx.text(c, 'DEPTH ' + (g.nextDepth + 1), CX, 336 - (1 - a) * 20, 34, th.accent, 'center', 'ui', 700);
      for (let i = 3; i >= 1; i--) { c.globalAlpha = a * 0.14 * (4 - i) / 3; gfx.text(c, th.name, CX, 440 + i * 9, 104, th.accent, 'center', 'display'); }
      c.globalAlpha = a; gfx.text(c, th.name, CX, 440, 104, '#fff', 'center', 'display');
      gfx.text(c, th.line, CX, 540, 32, 'rgba(255,255,255,0.75)', 'center', 'ui', 500);
      track(c, 620, g.nextDepth);
      c.globalAlpha = 1;
    }
    function drawEnding(c) {
      const a = clamp(g.phaseT * 1.6, 0, 1), first = save.wins <= 1, m = Math.floor(g.time / 60), s = Math.floor(g.time % 60);
      c.fillStyle = 'rgba(5,3,10,' + 0.72 * a + ')'; c.fillRect(0, 0, W, H);
      c.globalAlpha = a;
      gfx.glow(c, CX, 330, 620, C.gold, 0.16);
      rr(c, CX - 520, 200, 1040, 640, 26); c.fillStyle = 'rgba(15,10,22,0.92)'; c.fill(); c.strokeStyle = C.gold; c.lineWidth = 3; c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.3)'; c.lineWidth = 1.5; rr(c, CX - 510, 210, 1020, 620, 20); c.stroke();
      gfx.text(c, 'THE KEEP IS QUIET', CX, 280, 28, C.gold, 'center', 'ui', 700);
      for (let i = 3; i >= 1; i--) { c.globalAlpha = a * 0.14 * (4 - i) / 3; gfx.text(c, 'THE EMBER IS YOURS', CX, 356 + i * 8, 66, C.gold, 'center', 'display'); }
      c.globalAlpha = a; gfx.text(c, 'THE EMBER IS YOURS', CX, 356, 66, '#fff', 'center', 'display');
      const rows = [['Keepers felled', String(g.wardens)], ['Foes felled', String(g.kills)], ['Boons carried', String(g.boonN)], ['Time below', m + ':' + (s < 10 ? '0' : '') + s], ['Score', AG.u.fmt(g.score)]];
      rows.forEach((r, i) => { const y = 452 + i * 52; gfx.text(c, r[0], CX - 300, y, 30, 'rgba(255,255,255,0.7)', 'left', 'ui', 500); gfx.text(c, r[1], CX + 300, y, i === 4 ? 40 : 32, i === 4 ? C.gold : '#fff', 'right', i === 4 ? 'display' : 'ui', 700); c.fillStyle = 'rgba(255,255,255,0.1)'; c.fillRect(CX - 300, y + 24, 600, 1.5); });
      gfx.text(c, first ? 'Unlocked: the Keeper\u2019s Crown \u00b7 one more heart on every descent' : 'The crown is yours already. Descents won: ' + save.wins, CX, 740, 24, C.gold, 'center', 'ui', 700);
      if (g.phaseT > 1.5) { if (keys()) { rr(c, CX - 92, 776, 84, 32, 8); c.fillStyle = C.hero; c.fill(); gfx.text(c, 'SPACE', CX - 50, 793, 18, '#0b0712', 'center', 'ui', 700); } else keycap(c, CX - 34, 792, 'A', C.hero); gfx.text(c, 'Finish', CX + 4, 793, 26, '#fff', 'left', 'ui', 700); }
      c.globalAlpha = 1;
    }

    /* ---------- attract-mode knight ----------
       Closes on the nearest foe and cuts it down, throws a bolt at what keeps its distance, and steps or dashes out of
       whatever is marked on the floor. It also presses through the card screens when a test drives the real game. */
    const bot = { side: 1, sideT: 0, lx: 0, ly: 0, stuck: 0, cast: 0, ax: 0, ay: 0, ct: 0, force: 0, av: { x: 0, y: 0, n: 0 } };
    function away(x, y, w) { const d = Math.hypot(p.x - x, p.y - y) || 1; bot.av.x += (p.x - x) / d * w; bot.av.y += (p.y - y) / d * w; bot.av.n += w; }
    function ai(ctl, dt) {
      dt = dt || 1 / 60;
      ctl.mx = 0; ctl.my = 0; ctl.fire = false; ctl.alt = false; ctl.fireHit = false; ctl.altHit = false;
      const hit = ctl.hit || (ctl.hit = {}), pad = ctl.pad || (ctl.pad = {});
      hit.a = hit.b = hit.x = hit.y = false; pad.a = false;
      if (g.cards) { const cd = g.cards; if (!cd.bot) { cd.bot = 1; if (cd.kind === 'boon') cd.sel = randi(0, cd.items.length - 1); } if (cd.t > 0.9) hit.a = true; return; }
      if (g.phase === 'descend') { if (g.phaseT > 1.4) hit.a = true; return; }
      if (g.phase === 'won') { if (g.phaseT > 2.4) hit.a = true; return; }
      if (g.phase === 'dead' || g.phase === 'travel') return;
      if (p.dash > 0) { ctl.mx = p.dx; ctl.my = p.dy; return; }      // a dash is steered by the stick: hold the line it was begun on
      bot.cast -= dt;
      let mx = 0, my = 0, dash = false, ringDash = false, ringNear = false;
      const av = bot.av; av.x = av.y = av.n = 0;
      if (g.phase === 'clear' || g.phase === 'finale') {
        let t = null, td = 1e9;
        const late = g.phaseT > 14;
        if (!late) for (const k of g.picks) { if ((k.type === 'heart' && g.hearts >= g.maxHearts) || inHaz(k.x, k.y, 70, 'lava') || inPillar(k.x, k.y, 10)) continue; const d = Math.hypot(k.x - p.x, k.y - p.y); if (d < td) { td = d; t = k; } }
        if (!t && !late) for (const u of g.urns) { if (u.dead || inHaz(u.x, u.y, 90, 'lava')) continue; const d = Math.hypot(u.x - p.x, u.y - p.y); if (d < td) { td = d; t = u; } }
        if (t && t.dk === 'urn' && td < 150) hit.a = true;
        if (!t) t = g.phase === 'finale' ? { x: CX, y: CY + 120 } : Math.abs(p.x - CX) > 50 && p.y < Y0 + 200 ? { x: CX, y: Y0 + 220 } : { x: CX, y: Y0 - 90 };
        const d = Math.hypot(t.x - p.x, t.y - p.y) || 1;
        if (d > 12) { mx = (t.x - p.x) / d; my = (t.y - p.y) / d; }
        // penned in by lava with the gate open: stop skirting it and dash across
        bot.ct += dt;
        if (Math.hypot(p.x - bot.ax, p.y - bot.ay) > 70) { bot.ax = p.x; bot.ay = p.y; bot.ct = 0; }
        else if (bot.ct > 2.5 && d > 60) { bot.force = 1.2; bot.ct = 0; }
        if (bot.force > 0) { bot.force -= dt; dash = true; }
      } else {
        bot.ct = 0; bot.force = 0;
        let near = null, nd = 1e9, crowd = 0;
        for (const f of g.foes) { if (f.dead || f.air > 0) continue; const d = Math.hypot(f.x - p.x, f.y - p.y) - f.r; if (d < 330) crowd++; if (d < nd) { nd = d; near = f; } }
        if (near) {
          const dx = near.x - p.x, dy = near.y - p.y, d = Math.hypot(dx, dy) || 1, b = near.boss;
          const open = !b || near.state === 'stun' || near.state === 'tired' || near.state === 'rage' || (near.kind === 'smith' && near.state === 'after' && near.shots >= near.phase) || near.state === 'spent';
          const keep = b && !open ? 150 : 110;
          if (nd > keep + 20) { mx = dx / d; my = dy / d; } else if (nd < keep - 50) { mx = -dx / d * 0.6; my = -dy / d * 0.6; } else { mx = dx / d * 0.25 - dy / d * 0.5 * bot.side; my = dy / d * 0.25 + dx / d * 0.5 * bot.side; }
          if (nd < 170) { hit.a = true; pad.a = true; }
          if (p.mana >= 1 && bot.cast <= 0 && nd > 190 && nd < 900 && rayLen(p.x, p.y, dx / d, dy / d, d) >= d - near.r - 4) { hit.x = true; bot.cast = 0.7; }
          if (p.nova > 0 && (crowd >= 3 || (b && nd < 240) || (g.hearts <= 2 && crowd >= 1 && g.orbs.length > 5))) hit.y = true;
        } else if (g.spawns.length) { const s = g.spawns[0], d = Math.hypot(s.x - p.x, s.y - p.y) || 1; if (d > 260) { mx = (s.x - p.x) / d * 0.6; my = (s.y - p.y) / d * 0.6; } }
        /* what to get away from */
        for (const f of g.foes) {
          if (f.dead) continue;
          const k = f.kind, d = Math.hypot(f.x - p.x, f.y - p.y), rx = p.x - f.x, ry = p.y - f.y;
          if ((k === 'golem' || k === 'slag') && f.state === 'wind' && d < 350) away(f.x, f.y, 3);
          else if (k === 'imp' && f.state === 'fuse' && d < 260) away(f.x, f.y, 3);
          else if (k === 'smith' && f.state === 'slam' && d < 400) away(f.x, f.y, 4);
          else if (k === 'sump' && (f.state === 'crouch' || f.state === 'air') && Math.hypot(p.x - f.lx, p.y - f.ly) < f.r + 130) away(f.lx, f.ly, 4);
          else if (f.boss && f.state !== 'stun' && f.state !== 'tired' && f.state !== 'after' && d < f.r + 70) away(f.x, f.y, 2);
          if ((f.state === 'wind' || f.state === 'charge') && (k === 'ram' || k === 'warden' || k === 'smith') || ((f.state === 'coil' || f.state === 'lunge') && k === 'leech') || (k === 'shell' && (f.state === 'wind' || f.state === 'snap'))) {
            const fx2 = k === 'shell' ? Math.cos(f.fa) : f.dx, fy2 = k === 'shell' ? Math.sin(f.fa) : f.dy, along = rx * fx2 + ry * fy2, across = rx * -fy2 + ry * fx2, lane = f.r + 60;
            if (along > 0 && Math.abs(across) < lane && along < (k === 'leech' ? 340 : k === 'shell' ? 220 : 1000)) { const s = across >= 0 ? 1 : -1; av.x += -fy2 * s * 4; av.y += fx2 * s * 4; av.n += 4; if ((f.state === 'charge' || f.state === 'lunge' || f.state === 'snap') && along < 440) dash = true; }
          }
          if (k === 'lancer' && f.state === 'aim') {
            const along = rx * f.dx + ry * f.dy, across = rx * -f.dy + ry * f.dx;
            if (along > 0 && Math.abs(across) < 90) { const s = across >= 0 ? 1 : -1; av.x += -f.dy * s * 4; av.y += f.dx * s * 4; av.n += 4; if (f.st < 0.2 && Math.abs(across) < 50) dash = true; }
          }
          if (k === 'sentinel' && (f.state === 'beam' || f.state === 'beamwarn')) {
            // stand in the gap between two beams and turn with them
            const pa = Math.atan2(ry, rx), gapW = TAU / f.beamN; let best = 0, bd = 9;
            for (let i = 0; i < f.beamN; i++) { const ga = f.beamA + (i + 0.5) * gapW, df = Math.abs(angDiff(ga, pa)); if (df < bd) { bd = df; best = ga; } }
            const ta = best + f.beamDir * 0.2, tx = f.x + Math.cos(ta) * 250, ty = f.y + Math.sin(ta) * 250, td = Math.hypot(tx - p.x, ty - p.y) || 1;
            mx = (tx - p.x) / td * Math.min(1, td / 60); my = (ty - p.y) / td * Math.min(1, td / 60);
            let nb = 9; for (let i = 0; i < f.beamN; i++) nb = Math.min(nb, Math.abs(angDiff(f.beamA + i * gapW, pa)));
            if (f.state === 'beam' && nb * d < 60 && d > f.r) dash = true;
          }
        }
        for (const o of g.orbs) {
          if (o.friendly) continue;
          const rx = p.x - o.x, ry = p.y - o.y, sp = Math.hypot(o.vx, o.vy) || 1, ux = o.vx / sp, uy = o.vy / sp, along = rx * ux + ry * uy, across = rx * -uy + ry * ux;
          if (along > 0 && along < 300 && Math.abs(across) < 80) { const s = across >= 0 ? 1 : -1; av.x += -uy * s * 1.4; av.y += ux * s * 1.4; av.n += 1.4; }
        }
        for (const l of g.lobs) if (l.t > l.d * 0.25 && Math.hypot(p.x - l.x1, p.y - l.y1) < 150) away(l.x1, l.y1, 3);
        for (const z of g.zones) if (z.type === 'icicle' && Math.hypot(p.x - z.x, p.y - z.y) < z.r + 50) away(z.x, z.y, 3);
        for (const s of g.shocks) {
          const d = Math.hypot(p.x - s.x, p.y - s.y), gap = d - s.r;
          if (s.hit || gap < -30 || gap > 420) continue;
          ringNear = true;
          if (gap > 260) continue;
          if (gap < 96 && p.dashCool <= 0) { const k = d || 1; mx = (s.x - p.x) / k; my = (s.y - p.y) / k; av.n = 0; av.x = av.y = 0; dash = ringDash = true; break; }
          away(s.x, s.y, 3);
        }
      }
      for (const h of g.haz) {
        if (h.type === 'vent') { if (h.state !== 'idle' && Math.hypot(p.x - h.x, p.y - h.y) < h.r + 70) away(h.x, h.y, 4); }
        else if (h.type === 'lava' && bot.force <= 0) { const nx = clamp(p.x, h.x, h.x + h.w), ny = clamp(p.y, h.y, h.y + h.h), d = Math.hypot(p.x - nx, p.y - ny); if (d < 80) { if (d < 1) away(h.x + h.w / 2, h.y + h.h / 2, 6); else away(nx, ny, 5 * (1 - d / 80) + 1); } }
      }
      if (av.n > 0) { const k = Math.min(1, av.n / 3), al = Math.hypot(av.x, av.y) || 1; mx = mx * (1 - k) + av.x / al * (0.5 + k); my = my * (1 - k) + av.y / al * (0.5 + k); if (av.n >= 3) { hit.a = hit.a && av.n < 4; } }
      // slide round pillars when blocked
      if (Math.hypot(p.x - bot.lx, p.y - bot.ly) < 40 * dt && Math.hypot(mx, my) > 0.5) bot.stuck += dt; else bot.stuck = Math.max(0, bot.stuck - dt);
      bot.lx = p.x; bot.ly = p.y;
      if (bot.stuck > 0.25) { bot.sideT = 0.5; bot.side = -bot.side; bot.stuck = 0; }
      if (bot.sideT > 0) { bot.sideT -= dt; const ox = mx; mx = -my * bot.side + mx * 0.2; my = ox * bot.side + my * 0.2; }
      const m = Math.hypot(mx, my);
      if (m > 1) { mx /= m; my /= m; }
      ctl.mx = mx; ctl.my = my;
      if (dash && p.dashCool <= 0 && m > 0.2 && (ringDash || !ringNear)) hit.b = true;
    }

    /* ---------- begin ---------- */
    if (g.crown) { g.maxHearts = 6; g.hearts = 6; }
    g.debug = {
      jump(depth, room, boons) { depth = clamp(depth | 0, 0, DEPTHS - 1); room = clamp(room | 0, 1, ROOMS); g.cards = null; g.startDepth = Math.min(g.startDepth, depth); for (const id of boons || []) takeBoon(id); buildRoom(depth, room); },
      grant, boon: takeBoon, heal: () => { g.hearts = g.maxHearts; }, god: v => { g.god = !!v; }, kill: () => { for (const f of g.foes.slice()) { f.inv = 0; f.air = 0; f.hp = 0; slay(f); } },
      offer: () => offerBoon(() => buildRoom(g.depth, g.room), undefined, g.depth), win: () => { g.phase = 'won'; g.phaseT = 0; g.won = true; }
    };
    const opened = Math.min(DEPTHS - 1, save.bosses[0] > 0 ? (save.bosses[1] > 0 ? (save.bosses[2] > 0 ? 3 : 2) : 1) : 0);
    if (AG.demo) {
      const d = randi(0, DEPTHS - 1), bs = BOONS.slice();
      for (let i = 0; i < 2 + d; i++) takeBoon(bs.splice(randi(0, bs.length - 1), 1)[0].id);
      g.startDepth = d; buildRoom(d, randi(1, 4));
      if (chance(0.6)) grant(pick(['fury', 'haste', 'storm', 'aegis'])); g.score = 0; g.call.t = 9;
    } else if (opened > 0) {
      buildRoom(0, 1); g.fade = 0; g.phase = 'start';
      const items = [];
      for (let d = 0; d <= opened; d++) items.push({ name: 'DEPTH ' + (d + 1), text: [THEMES[d].name, d ? 'Begin with ' + d + (d > 1 ? ' boons' : ' boon') : 'The whole descent'], color: THEMES[d].accent, icon: 'depth', tag: save.bosses[d] ? 'KEEPER FELLED \u00d7' + save.bosses[d] : '' });
      g.cards = { kind: 'start', title: 'EMBERKEEP', sub: 'Where will you begin?  \u00b7  Deepest reached: ' + (save.best > DEPTHS ? 'the Ember' : 'Depth ' + Math.max(1, save.best)) + (save.wins ? '  \u00b7  Descents won: ' + save.wins : ''), items, sel: 0, t: 0, latch: true, rep: 0, at: 0, pick(i) { begin(i); } };
    } else {
      buildRoom(0, 1);
      banner.show('EMBERKEEP', 'Four depths down to the Ember', C.hero, 2.2);
    }
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => (g.won ? 'The Ember is yours' : g.theme.name.toLowerCase().replace(/\b\w/g, m => m.toUpperCase()) + (g.room === ROOMS ? ', the keeper\u2019s hall' : ', chamber ' + g.room)) + ' \u00b7 ' + g.kills + ' felled \u00b7 ' + g.wardens + (g.wardens === 1 ? ' keeper' : ' keepers')
    };
  }

  AG.games.push({
    id: 'ember', title: 'Emberkeep', music: 'ember', volume: 2,
    genre: 'Dungeon action',
    tagline: 'Fight down through four depths of the keep: crypt, cistern, frost vault and forge. Sword combos, a dash that slips through danger, a kindled bolt, boons to choose and a keeper at the foot of every stair.',
    accent: '#b48cff', accent2: '#ffb347',
    controls: [['Move', 'stick'], ['Sword \u00b7 hold to combo', 'A'], ['Dash', 'B'], ['Kindled bolt', 'X'], ['Nova seal', 'Y'], ['Aim', 'RS']],
    tips: 'Embers refill the bolt. Urns hide relics. Every kill raises the chain to x8; getting hit resets it.',
    create
  });
})();
