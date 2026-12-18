'use strict';
/* Lumen Siege: a formation shooter with a campaign.
   The Dusk Host comes for the lights of Lumen. Five districts, five waves each and a great engine of the Host at
   the end of every one; then the Long Night, which does not end. Bulwarks are real plate that chips and scorches,
   the district's windows go dark as shots get through, and salvage buys a better ship between sectors.

   Fire: A / RT (hold).  Lance: hold X, let go.  Flare: B.  Change gun line: Y, LB, RB. */
(function () {
  const { clamp, rand, randi, pick, chance, TAU, damp, smooth, lerp } = AG.u;
  const W = AG.W, H = AG.H, CX = W / 2, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;
  const NOB = {};
  const INK = '#04060b';

  const PLAYER_Y = 958, LINE_Y = 868, GROUND_Y = 1048;
  const BARS = 4, BC = 15, BR = 7, CS = 12, BAR_Y = 772, BAR_W = BC * CS, BAR_H = BR * CS, BPAD = 10;
  const SPX = 108, SPY = 76, CITY_H = 330;
  const SECTORS_N = 5, WAVES = 5;

  const C = {
    shot: '#bfeaff', shotHot: '#ffffff', gold: '#ffd27a', needle: '#c9a4ff', rail: '#9fe8ff',
    bolt: '#ff4f7a', boltHot: '#ffd6df', wave: '#c77dff', ember: '#ff9a3c', beam: '#ff5fd0',
    hull: '#e9eef5', engine: '#6fe3ff', salvage: '#ffd27a', good: '#7dffb0', warn: '#ff5d5d', panel: 'rgba(6,9,16,0.8)'
  };

  function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function mix(h1, h2, t) {
    const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16);
    const r = Math.round(lerp(a >> 16, b >> 16, t)), g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t)), bl = Math.round(lerp(a & 255, b & 255, t));
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
  }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

  /* ---------- the Host ---------- */
  const KINDS = {
    mote: { name: 'MOTE', hp: 1, pts: 10, sal: 1, r: 25, acc: '#ffb347', tip: 'The rank and file. Thin them before they reach the line.' },
    swoop: { name: 'SWOOP', hp: 1.5, pts: 20, sal: 2, r: 27, acc: '#b48cff', tip: 'Peels off and dives at you. Worth double on the wing.' },
    husk: { name: 'HUSK', hp: 4, pts: 40, sal: 3, r: 30, acc: '#5fe0d0', tip: 'Plated. Fires aimed darts in pairs.' },
    brood: { name: 'BROOD', hp: 9, pts: 120, sal: 8, r: 46, acc: '#b6ff5c', tip: 'Shielded carrier. Break the shell, then the body, before the mites pile up.' },
    mite: { name: 'MITE', hp: 0.5, pts: 5, sal: 0, r: 13, acc: '#b6ff5c' },
    twin: { name: 'TWIN', hp: 2, pts: 30, sal: 2, r: 28, acc: '#ff7ad9', tip: 'Splits into two drifting spores when it dies.' },
    spore: { name: 'SPORE', hp: 0.8, pts: 10, sal: 1, r: 15, acc: '#ff7ad9' },
    glare: { name: 'GLARE', hp: 2.5, pts: 50, sal: 3, r: 27, acc: '#ff5fd0', tip: 'Charges a beam down its column. Step aside or stand under plate.' },
    mortar: { name: 'MORTAR', hp: 3.5, pts: 50, sal: 3, r: 30, acc: '#ff9a3c', tip: 'Lobs shells that crater bulwarks. Shoot the shell or leave the ring.' },
    shade: { name: 'SHADE', hp: 2, pts: 60, sal: 3, r: 27, acc: '#6fd3ff', tip: 'Fades out of reach, then strikes as it returns.' },
    nucleus: { name: 'NUCLEUS', hp: 8, pts: 150, sal: 8, r: 34, acc: '#ffd166', tip: 'A core ringed by wardens. Kill it and the wardens come for you.' },
    warden: { name: 'WARDEN', hp: 2, pts: 15, sal: 1, r: 17, acc: '#ffd166' },
    tender: { name: 'TENDER', hp: 2.5, pts: 60, sal: 3, r: 26, acc: '#7dffb0', tip: 'Wards its neighbours against one hit. Take it first.' },
    leech: { name: 'LEECH', hp: 2, pts: 40, sal: 2, r: 22, acc: '#ff5d5d', tip: 'Latches onto a bulwark and eats it. Burn it off.' },
    mirror: { name: 'MIRROR', hp: 3, pts: 60, sal: 3, r: 28, acc: '#dfe9ff', tip: 'When its facets shut, your shots come back at you.' },
    cinder: { name: 'CINDER', hp: 1.5, pts: 80, sal: 3, r: 25, acc: '#ff7a2e', tip: 'Streaks across the top, shedding embers.' },
    wreck: { name: 'WRECKAGE', hp: 2, pts: 10, sal: 1, r: 26, acc: '#9aa7b8' }
  };
  const LETTER = { m: 'mote', s: 'swoop', h: 'husk', B: 'brood', t: 'twin', g: 'glare', o: 'mortar', c: 'shade', N: 'nucleus', e: 'tender', r: 'mirror' };

  /* ---------- the ship ---------- */
  const GUNS = {
    pulse: { name: 'PULSE', color: C.shot, cool: [0.25, 0.21, 0.18], dmg: [1, 1.1, 1.3] },
    twin: { name: 'TWIN', color: C.shot, cool: [0.26, 0.23, 0.2], dmg: [0.68, 0.76, 0.9] },
    spread: { name: 'FAN', color: C.gold, cool: [0.32, 0.3, 0.27], dmg: [0.62, 0.62, 0.74] },
    needle: { name: 'NEEDLE', color: C.needle, cool: [0.3, 0.27, 0.24], dmg: [0.85, 0.95, 1.1] },
    rail: { name: 'RAIL', color: C.rail, cool: [0.9, 0.78, 0.66], dmg: [3, 3.8, 4.8] }
  };
  const GUN_ORDER = ['pulse', 'twin', 'spread', 'needle', 'rail'];
  const SHOP = [
    { id: 'pulse', name: 'PULSE LINE', max: 3, cost: [0, 180, 340], text: ['The standard issue: one fast bolt.', 'Mk II: quicker cycling.', 'Mk III: quicker again, heavier bolts.'] },
    { id: 'twin', name: 'TWIN LINE', max: 3, cost: [160, 220, 380], text: ['Two bolts side by side. Good against plate.', 'Mk II: quicker cycling.', 'Mk III: heavier bolts.'] },
    { id: 'spread', name: 'FAN LINE', max: 3, cost: [220, 260, 420], text: ['Three bolts in a fan. Good against swarms.', 'Mk II: five bolts.', 'Mk III: heavier bolts.'] },
    { id: 'needle', name: 'NEEDLE LINE', max: 3, cost: [240, 280, 440], text: ['A needle that runs through three of the Host.', 'Mk II: through five.', 'Mk III: through everything, and heavier.'] },
    { id: 'rail', name: 'RAIL LINE', max: 3, cost: [320, 340, 520], text: ['Slow, instant, and straight through the whole column.', 'Mk II: quicker, heavier.', 'Mk III: quicker and heavier again.'] },
    { id: 'lance', name: 'LANCE CAPACITOR', max: 3, cost: [0, 240, 420], text: ['Hold to charge, let go: a beam up the column.', 'Mk II: charges faster, hits harder.', 'Mk III: a wider beam, faster again.'] },
    { id: 'drone', name: 'LAMPFLY DRONE', max: 3, cost: [260, 360, 480], text: ['A drone on your wing that fires with you.', 'Mk II: one on each wing.', 'Mk III: they pick shots out of the air.'] },
    { id: 'plate', name: 'BULWARK PLATING', max: 2, cost: [220, 400], text: ['Thicker plate: every cell takes a second hit.', 'Mk II: a third.'] },
    { id: 'repair', name: 'FIELD WELDERS', max: 2, cost: [180, 340], text: ['Bulwarks mend by a third between waves.', 'Mk II: by two thirds.'] },
    { id: 'rack', name: 'FLARE RACK', max: 2, cost: [200, 380], text: ['Carry two flares into each sector.', 'Mk II: three.'] },
    { id: 'hull', name: 'HULL LATTICE', max: 1, cost: [360], text: ['The ship takes three hits, not two.'] },
    { id: 'ship', name: 'RESERVE SHIP', max: 2, cost: [300, 520], text: ['One more ship in reserve.', 'Mk II: two more.'] }
  ];
  const SHOP_BY = {}; for (const s of SHOP) SHOP_BY[s.id] = s;

  /* capsules: four run on a timer and sit on the HUD strip, one is held, two act at once */
  const POWERS = {
    surge: { name: 'OVERCLOCK', sub: 'Guns cycle half as fast again', color: '#ffe066', time: 11 },
    prism: { name: 'PRISM', sub: 'Every volley throws two more bolts', color: '#ff8ad8', time: 11 },
    stasis: { name: 'STASIS', sub: 'The Host and its shots slow down', color: '#8ab4ff', time: 8 },
    echo: { name: 'ECHO', sub: 'Two ghost ships fire with you', color: '#7de8ff', time: 11 },
    aegis: { name: 'AEGIS', sub: 'Takes one hit for you', color: '#8affc1', time: 0 },
    mend: { name: 'MEND', sub: 'Bulwarks and hull repaired', color: '#5fe0d0', time: 0 },
    flare: { name: 'FLARE', sub: 'One more flare', color: '#ffb45c', time: 0 }
  };
  const TIMED = ['surge', 'prism', 'stasis', 'echo'];
  const CAP_POOL = ['surge', 'prism', 'stasis', 'echo', 'aegis', 'mend', 'flare'];

  const DIFFS = [
    { name: 'LAMPLIGHT', sub: 'A gentler siege', hp: 0.85, speed: 0.86, rate: 0.7, score: 0.8, sal: 0.9, ships: 1, color: '#7dffb0' },
    { name: 'SIEGE', sub: 'As it was meant', hp: 1, speed: 1, rate: 1, score: 1, sal: 1, ships: 0, color: '#ffd27a' },
    { name: 'BLACKOUT', sub: 'For the stubborn', hp: 1.2, speed: 1.14, rate: 1.3, score: 1.5, sal: 1.25, ships: 0, color: '#ff5d7a' }
  ];
  const MEDALS = [
    { name: 'HELD', text: 'Sector cleared' },
    { name: 'BULWARK', text: 'No bulwark lost' },
    { name: 'RADIANT', text: 'Four lights in five still burning' }
  ];

  /* ---------- the campaign ----------
     A wave is a pattern (how the formation moves) and rows of letters (who stands where). For 'wheel' the rows are
     rings from the hub outward, for 'eight' they are tracks, for 'morph' they are read in order into each shape. */
  const SECTORS = [
    {
      name: 'LANTERN QUAY', line: 'The harbour lamps are the first thing they see.', accent: '#ffb45c',
      waves: [
        { pat: 'march', rows: ['...sssssss...', '..mmmmmmmmm..', '..mmmmmmmmm..'] },
        { pat: 'sway', rows: ['.h..h...h..h.', '.sssssssssss.', '.mmmmmmmmmmm.', '.mmmmmmmmmmm.'] },
        { pat: 'chevron', rows: ['t....h.h....t', '.ss..t.t..ss.', '.mmsmmmmmsmm.', '..mmmmmmmmm..'] },
        { pat: 'morph', shapes: ['block', 'vee', 'ring'], rows: ['hhhhhh', 'tttt', 'ssssssssss', 'mmmmmmmmmmmmmmmm'] },
        { pat: 'piston', rows: ['...B.....B...', '.............', 'hsshsstsshssh', '.mmmmmmmmmmm.', '.mmm.mmm.mmm.'] }
      ]
    },
    {
      name: 'THE GLASSWORKS', line: 'Furnaces that never sleep. The Host likes the glow.', accent: '#ff8a3c',
      waves: [
        { pat: 'piston', rows: ['o...o...o...o', '.mmm.mmm.mmm.', 'smmmsmmmsmmms', '.mmm.mmm.mmm.'], leech: 11 },
        { pat: 'wheel', rows: ['hrhrhr', 'msmsmsmsmsms', 'mmtmmtmmtmmtmmtmmt'] },
        { pat: 'march', split: 1, rows: ['r.r.r...r.r.r', 'ooo.......ooo', 'sssss.h.sssss', 'mmmmm.h.mmmmm'], cinder: 13 },
        { pat: 'morph', shapes: ['pillars', 'block', 'cross'], rows: ['oooo', 'rrrr', 'hhhhhh', 'ssssssss', 'mmmmmmmmmmmmmm'], leech: 12, cinder: 16 },
        { pat: 'eight', rows: ['mmsmmtmmsmmtmmsmmt', 'hohrhohr', 'B'], leech: 13 }
      ]
    },
    {
      name: 'AURORA TERRACES', line: 'Cold air, long sight lines, and something you cannot see.', accent: '#5dffb0',
      waves: [
        { pat: 'sway', rows: ['g...g...g...g', '.cmcmcmcmcmc.', '.mmmmmmmmmmm.', '.smsmsmsmsms.'] },
        { pat: 'eight', rows: ['mmmemmmsmmmemmms', 'cccccccc', 'g'] },
        { pat: 'morph', shapes: ['arc', 'diamond', 'pillars'], rows: ['gggg', 'eee', 'hhhhhh', 'cccccc', 'ssssss', 'mmmmmmmmmmmm'], cinder: 15 },
        { pat: 'wheel', rows: ['egegeg', 'hchchchchchc', 'mmsmmsmmsmmsmmsmms'], leech: 14 },
        { pat: 'chevron', split: 1, rows: ['g..o..B..o..g', '.e.........e.', 'cctcc.h.cctcc', 'msmsm.h.msmsm', '.mmmm...mmmm.'], cinder: 14 }
      ]
    },
    {
      name: 'THE BROKEN RING', line: 'The old orbital. Half of it still falls.', accent: '#ffd98a',
      waves: [
        { pat: 'march', rows: ['..N.......N..', '.............', '.....hgh.....', 'mmmmmmmmmmmmm', 'smsmsmsmsmsms'], wreck: 7 },
        { pat: 'wheel', hubs: 2, rows: ['N', 'gtgtgt', 'mmsmmsmmsmms'], wreck: 9 },
        { pat: 'eight', rows: ['mmmBmmmsmmmBmmms', 'cgcecgce', 'N'], cinder: 12 },
        { pat: 'morph', shapes: ['cross', 'ring', 'block'], rows: ['rrrr', 'oooo', 'eeee', 'hhhhhh', 'ssssss', 'mmmmmmmmmmmmmm'], wreck: 6, leech: 13 },
        { pat: 'piston', rows: ['.N....B....N.', '.............', 'g.cchc.chcc.g', '.smsmsmsmsms.', '.mmmtmmmtmmm.'], wreck: 8, cinder: 15 }
      ]
    },
    {
      name: 'THE LUMEN SPIRE', line: 'The heart of the city. Everything they have left.', accent: '#ffcf6a',
      waves: [
        { pat: 'march', split: 1, rows: ['r.o.r.g.r.o.r', '.e....B....e.', 'hshsh...hshsh', 'mtmmm.c.mmmtm', 'mmmmm.c.mmmmm'], leech: 12 },
        { pat: 'wheel', rows: ['N', 'ecececec', 'hshshshshshshs', 'mmtmmgmmtmmgmmtmmg'], cinder: 12 },
        { pat: 'morph', shapes: ['diamond', 'pillars', 'arc', 'cross'], fast: 1, rows: ['gggggg', 'eeee', 'rrrr', 'oooo', 'hhhhhh', 'cccccc', 'ssssssss', 'mmmmmmmmmmmm'], leech: 11, cinder: 14 },
        { pat: 'eight', rows: ['mmsBmmsmmtmmsBmmsmmt', 'grcegrcegr', 'N'], leech: 12 },
        { pat: 'chevron', rows: ['.N..g.B.g..N.', '.............', 'r.eo.hch.oe.r', 'cstsmsmsmstsc', 'mmmmmmmmmmmmm', '..mmm.m.mmm..'], leech: 10, cinder: 12 }
      ]
    }
  ];
  /* ---------- saved progress ---------- */
  function freshSave() {
    return {
      v: 1, reached: 0, medals: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], best: [0, 0, 0, 0, 0], salvage: 0,
      up: { pulse: 1, twin: 0, spread: 0, needle: 0, rail: 0, lance: 1, drone: 0, plate: 0, repair: 0, rack: 0, hull: 0, ship: 0 },
      gun: 'pulse', diff: 1, won: 0, night: 0, seen: {}
    };
  }
  function loadSave() {
    const d = freshSave();
    let s = null;
    try { s = AG.store.get('lumen', null); } catch (e) { s = null; }
    if (!s || typeof s !== 'object') return d;
    const num = (v, lo, hi, f) => (typeof v === 'number' && isFinite(v) ? clamp(Math.floor(v), lo, hi) : f);
    d.reached = num(s.reached, 0, SECTORS_N, 0);
    d.salvage = num(s.salvage, 0, 999999, 0);
    d.diff = num(s.diff, 0, 2, 1); d.won = num(s.won, 0, 9999, 0); d.night = num(s.night, 0, 9999, 0);
    for (let i = 0; i < SECTORS_N; i++) {
      if (s.medals && Array.isArray(s.medals[i])) for (let k = 0; k < 3; k++) d.medals[i][k] = num(s.medals[i][k], 0, 3, 0);
      if (Array.isArray(s.best)) d.best[i] = num(s.best[i], 0, 1e9, 0);
    }
    if (s.up && typeof s.up === 'object') for (const it of SHOP) d.up[it.id] = num(s.up[it.id], it.cost[0] === 0 ? 1 : 0, it.max, d.up[it.id]);
    if (typeof s.gun === 'string' && GUNS[s.gun] && d.up[s.gun] > 0) d.gun = s.gun;
    if (s.seen && typeof s.seen === 'object') for (const k in KINDS) if (s.seen[k]) d.seen[k] = 1;
    return d;
  }

  /* ================= painting: everything below is drawn once into offscreen canvases ================= */
  function cv(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
  function sprite(w, h, fn, s) {
    s = s || 1;
    const c = cv(w * s, h * s), x = c.getContext('2d');
    x.translate(w * s / 2, h * s / 2); x.scale(s, s); x.lineJoin = 'round'; x.lineCap = 'round';
    fn(x);
    return c;
  }
  function poly(c, pts) { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); }
  /* a shaded solid: vertical gradient, a soft rim of light inside the edge, shadow gathering toward the bottom, ink outline */
  function solid(c, shape, top, bot, y0, y1, rim, line) {
    const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, top); g.addColorStop(1, bot);
    shape(c); c.fillStyle = g; c.fill();
    c.save(); c.clip();
    shape(c); c.lineWidth = 5; c.strokeStyle = rim || 'rgba(255,255,255,0.2)'; c.stroke();
    const sh = c.createLinearGradient(0, y0, 0, y1); sh.addColorStop(0.4, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.55)');
    c.fillStyle = sh; c.fillRect(-600, y0 - 20, 1200, y1 - y0 + 40);
    c.restore();
    shape(c); c.lineWidth = line === undefined ? 2 : line; c.strokeStyle = INK; c.stroke();
  }
  /* an emissive lamp: halo, colour, hot centre */
  function lamp(c, x, y, r, col, a) {
    a = a === undefined ? 1 : a;
    const g = c.createRadialGradient(x, y, 0, x, y, r * 3.4);
    g.addColorStop(0, rgba(col, 0.5 * a)); g.addColorStop(0.35, rgba(col, 0.16 * a)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 3.4, 0, TAU); c.fill();
    c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); c.arc(x - r * 0.2, y - r * 0.25, r * 0.48, 0, TAU); c.fill();
  }
  function softBlob(c, x, y, rx, ry, col, a) {
    c.save(); c.translate(x, y); c.scale(1, ry / rx);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, rgba(col, a)); g.addColorStop(0.5, rgba(col, a * 0.4)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx, 0, TAU); c.fill(); c.restore();
  }
  function whiteOf(s) {
    const c = cv(s.width, s.height), x = c.getContext('2d');
    x.drawImage(s, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  function line(c, x1, y1, x2, y2, col, w) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.strokeStyle = col; c.lineWidth = w; c.stroke(); }

  /* ---- the Host, each painted at three poses (a = -1, 0, 1) ---- */
  const PAINT = {
    mote(c, a) {
      for (const s of [-1, 1]) {
        solid(c, k => poly(k, [s * 13, -6, s * 33, -15 + a * 8, s * 31, 2 + a * 7, s * 14, 7]), '#8fa0bd', '#2c3548', -16, 10, 'rgba(255,255,255,0.3)', 1.5);
        line(c, s * 9, -17, s * 14, -26 - a * 2, '#1a2130', 2);
      }
      solid(c, k => { k.beginPath(); k.moveTo(-20, 3); k.bezierCurveTo(-21, -22, 21, -22, 20, 3); k.bezierCurveTo(14, 15, -14, 15, -20, 3); k.closePath(); }, '#7d8aa6', '#232a3a', -20, 15);
      line(c, 0, -17, 0, 12, 'rgba(4,6,11,0.55)', 1.5);
      line(c, -15, 4, 15, 4, 'rgba(4,6,11,0.4)', 1.5);
      for (const s of [-1, 1]) solid(c, k => poly(k, [s * 4, 12, s * 11, 14, s * (11 + a), 23, s * 5, 18]), '#3a4458', '#10141e', 12, 23, 'rgba(255,255,255,0.15)', 1.5);
      lamp(c, 0, -5, 5.2, '#ffb347');
    },
    swoop(c, a) {
      for (const s of [-1, 1]) {
        solid(c, k => poly(k, [s * 5, -8, s * 40, -20 - a * 11, s * 33, -4 - a * 6, s * 30, 6 - a * 4, s * 8, 13]), '#5b5a8e', '#1a1a36', -30, 14, 'rgba(200,180,255,0.3)', 1.5);
        line(c, s * 10, -3, s * 34, -12 - a * 9, 'rgba(180,140,255,0.5)', 1.5);
        line(c, s * 9, 4, s * 30, 1 - a * 5, 'rgba(4,6,11,0.5)', 1.2);
      }
      solid(c, k => poly(k, [0, -26, 8, -8, 7, 14, 0, 28, -7, 14, -8, -8]), '#b7b0c9', '#3a3550', -26, 28);
      line(c, 0, 2, 0, 24, 'rgba(4,6,11,0.5)', 1.5);
      line(c, -6, 4, 6, 4, 'rgba(4,6,11,0.4)', 1.2); line(c, -5, 11, 5, 11, 'rgba(4,6,11,0.4)', 1.2);
      lamp(c, -3.6, -11, 2.8, '#b48cff'); lamp(c, 3.6, -11, 2.8, '#b48cff');
    },
    husk(c, a) {
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) line(c, s * 22, -8 + i * 12, s * (34 + (i === 1 ? 1 : 0)), -3 + i * 12 + a * (i % 2 ? -3 : 3), '#1b2428', 3.5);
      solid(c, k => poly(k, [-17, -27, 17, -27, 30, -5, 23, 22, -23, 22, -30, -5]), '#6c8a8c', '#16262a', -27, 22, 'rgba(210,255,250,0.22)');
      c.strokeStyle = 'rgba(4,6,11,0.55)'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(-17, -27); c.lineTo(-9, -12); c.lineTo(9, -12); c.lineTo(17, -27); c.moveTo(-30, -5); c.lineTo(-14, 2); c.lineTo(-10, 22); c.moveTo(30, -5); c.lineTo(14, 2); c.lineTo(10, 22); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.3)'; for (const [x, y] of [[-21, -8], [21, -8], [-17, 14], [17, 14], [0, -21]]) { c.beginPath(); c.arc(x, y, 1.5, 0, TAU); c.fill(); }
      rr(c, -14, -8, 28, 8, 3); c.fillStyle = INK; c.fill();
      const g = c.createLinearGradient(-12, 0, 12, 0); g.addColorStop(0, 'rgba(95,224,208,0.2)'); g.addColorStop(0.5, '#b9fff5'); g.addColorStop(1, 'rgba(95,224,208,0.2)');
      c.fillStyle = g; c.fillRect(-12, -6, 24, 4);
      softBlob(c, 0, -4, 26, 12, '#5fe0d0', 0.35);
      solid(c, k => poly(k, [-10, 21, 10, 21, 6, 30, -6, 30]), '#3a4c50', '#0c1416', 21, 30, 'rgba(255,255,255,0.15)', 1.5);
    },
    brood(c, a) {
      for (const s of [-1, 1]) solid(c, k => poly(k, [s * 36, -8, s * 60, -14 + a * 9, s * 56, 6 + a * 8, s * 38, 12]), '#77855a', '#1c2414', -16, 14, 'rgba(230,255,180,0.25)', 1.5);
      for (const x of [-20, 0, 20]) solid(c, k => poly(k, [x - 5, -30, x, -44 - Math.abs(x) * 0.1, x + 5, -30]), '#4c5868', '#141a22', -44, -30, 'rgba(255,255,255,0.2)', 1.5);
      solid(c, k => { k.beginPath(); k.ellipse(0, 2, 44, 36, 0, 0, TAU); }, '#7f8d5c', '#161d10', -34, 38, 'rgba(230,255,180,0.22)');
      c.save(); c.beginPath(); c.ellipse(0, 2, 43, 35, 0, 0, TAU); c.clip();
      c.strokeStyle = 'rgba(4,6,11,0.4)'; c.lineWidth = 2;
      for (let i = -3; i <= 3; i++) { c.beginPath(); c.ellipse(0, 2, Math.abs(i) * 13 + 2, 36, 0, 0, TAU); c.stroke(); }
      c.restore();
      solid(c, k => { k.beginPath(); k.moveTo(-34, -18); k.quadraticCurveTo(0, -46, 34, -18); k.quadraticCurveTo(0, -26, -34, -18); k.closePath(); }, '#5d6a7c', '#1a212c', -40, -16, 'rgba(255,255,255,0.25)', 1.5);
      for (const [x, y] of [[-21, 19], [0, 26], [21, 19]]) { c.fillStyle = INK; c.beginPath(); c.arc(x, y, 8, 0, TAU); c.fill(); lamp(c, x, y, 5 + (x === 0 ? 0.5 : 0) + a * 0.5, '#b6ff5c'); }
    },
    mite(c, a) {
      for (const s of [-1, 1]) solid(c, k => poly(k, [s * 5, -3, s * 16, -8 + a * 5, s * 14, 3 + a * 3]), '#8a9a6a', '#283018', -9, 6, 'rgba(255,255,255,0.25)', 1.2);
      solid(c, k => { k.beginPath(); k.ellipse(0, 0, 8, 10, 0, 0, TAU); }, '#75825a', '#1a2012', -10, 10, 'rgba(255,255,255,0.22)', 1.5);
      lamp(c, 0, -2, 2.8, '#b6ff5c');
    },
    twin(c, a) {
      const o = 13 + a * 2.5;
      rr(c, -o + 4, -6, o * 2 - 8, 12, 4); c.fillStyle = '#1a1020'; c.fill(); c.strokeStyle = INK; c.lineWidth = 2; c.stroke();
      line(c, -o + 8, 0, o - 8, 0, 'rgba(255,122,217,0.7)', 2);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) { const an = (s > 0 ? 0 : Math.PI) + (i - 1) * 0.7; line(c, s * o + Math.cos(an) * 13, Math.sin(an) * 13, s * o + Math.cos(an) * (21 + a), Math.sin(an) * (21 + a), '#22141e', 3); }
        solid(c, k => { k.beginPath(); k.arc(s * o, 0, 15, 0, TAU); }, '#96648f', '#26142a', -15, 15, 'rgba(255,200,240,0.25)');
        c.strokeStyle = 'rgba(4,6,11,0.45)'; c.lineWidth = 1.5; c.beginPath(); c.arc(s * o, 0, 9.5, 0, TAU); c.stroke();
        lamp(c, s * o, 0, 4.4, '#ff7ad9');
      }
    },
    spore(c, a) {
      for (let i = 0; i < 6; i++) { const an = i / 6 * TAU + a * 0.2; line(c, Math.cos(an) * 9, Math.sin(an) * 9, Math.cos(an) * 16, Math.sin(an) * 16, '#22141e', 2.5); }
      solid(c, k => { k.beginPath(); k.arc(0, 0, 11, 0, TAU); }, '#96648f', '#26142a', -11, 11, 'rgba(255,200,240,0.25)', 1.5);
      lamp(c, 0, 0, 3.4, '#ff7ad9');
    },
    glare(c, a) {
      for (const s of [-1, 1]) {
        solid(c, k => poly(k, [s * 15, -12, s * 31, -30 - a * 3, s * 34, -22 - a * 3, s * 23, -3]), '#6a6684', '#1a1828', -32, -3, 'rgba(255,255,255,0.22)', 1.5);
        solid(c, k => poly(k, [s * 5, 19, s * 11, 19, s * 8, 33, s * 5, 33]), '#4a4660', '#14121e', 19, 33, 'rgba(255,255,255,0.18)', 1.5);
      }
      solid(c, k => { k.beginPath(); k.arc(0, 0, 23, 0, TAU); }, '#77728f', '#1c1a2a', -23, 23, 'rgba(255,220,250,0.22)');
      c.fillStyle = INK; c.beginPath(); c.arc(0, 0, 15, 0, TAU); c.fill();
      lamp(c, 0, 0, 8.5 + a * 1.2, '#ff5fd0');
      c.fillStyle = '#2a2638';
      for (let i = 0; i < 6; i++) { const an = i / 6 * TAU + a * 0.26; c.beginPath(); c.moveTo(Math.cos(an) * 15.5, Math.sin(an) * 15.5); c.lineTo(Math.cos(an + 0.5) * 15.5, Math.sin(an + 0.5) * 15.5); c.lineTo(Math.cos(an + 0.3) * (10.5 + a), Math.sin(an + 0.3) * (10.5 + a)); c.closePath(); c.fill(); }
      c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, 19, -2.4, -0.9); c.stroke();
    },
    mortar(c, a) {
      for (const s of [-1, 1]) {
        solid(c, k => poly(k, [s * 10, -24, s * 16, -24, s * 16, -35 - a, s * 10, -35 - a]), '#4a3a34', '#18100e', -36, -24, 'rgba(255,255,255,0.18)', 1.5);
        c.strokeStyle = '#1a100c'; c.lineWidth = 3; c.beginPath(); c.arc(s * 27, -2, 7, -1.4 * s + (s < 0 ? Math.PI : 0), 1.4 * s + (s < 0 ? Math.PI : 0), s < 0); c.stroke();
      }
      solid(c, k => poly(k, [-7, 14, 7, 14, 9, 32 + a * 2, -9, 32 + a * 2]), '#5a4a44', '#140c0a', 14, 34, 'rgba(255,255,255,0.2)');
      solid(c, k => { k.beginPath(); k.moveTo(-20, -22); k.lineTo(20, -22); k.quadraticCurveTo(33, -2, 18, 18); k.lineTo(-18, 18); k.quadraticCurveTo(-33, -2, -20, -22); k.closePath(); }, '#9a6e50', '#24140e', -22, 18, 'rgba(255,220,190,0.22)');
      c.fillStyle = 'rgba(4,6,11,0.45)'; c.fillRect(-26, -5, 52, 5);
      c.fillStyle = 'rgba(255,255,255,0.3)'; for (let x = -20; x <= 20; x += 10) { c.beginPath(); c.arc(x, -2.5, 1.4, 0, TAU); c.fill(); }
      solid(c, k => { k.beginPath(); k.ellipse(0, -22, 12, 5, 0, 0, TAU); }, '#6a5248', '#1c1210', -27, -17, 'rgba(255,255,255,0.25)', 1.5);
      lamp(c, 0, 31 + a * 2, 4.4, '#ff9a3c');
    },
    shade(c, a) {
      const w = -4 - a * 7;
      const shape = k => { k.beginPath(); k.moveTo(0, -15); k.quadraticCurveTo(22, -16, 41, w); k.quadraticCurveTo(32, 6, 25, 11); k.quadraticCurveTo(16, 4, 9, 7); k.lineTo(0, 20); k.lineTo(-9, 7); k.quadraticCurveTo(-16, 4, -25, 11); k.quadraticCurveTo(-32, 6, -41, w); k.quadraticCurveTo(-22, -16, 0, -15); k.closePath(); };
      solid(c, shape, '#34406a', '#0a0d1c', -16, 20, 'rgba(111,211,255,0.28)', 1.5);
      c.strokeStyle = 'rgba(111,211,255,0.8)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-41, w); c.quadraticCurveTo(-22, -16, 0, -15); c.quadraticCurveTo(22, -16, 41, w); c.stroke();
      line(c, 0, -8, 0, 14, 'rgba(4,6,11,0.5)', 1.4);
      for (const s of [-1, 1]) { c.fillStyle = '#6fd3ff'; poly(c, [s * 4, -5, s * 12, -7, s * 11, -3, s * 4, -2]); c.fill(); softBlob(c, s * 8, -4, 10, 6, '#6fd3ff', 0.5); }
    },
    nucleus(c, a) {
      c.save(); c.rotate(a * 0.26);
      for (let i = 0; i < 4; i++) { c.rotate(TAU / 4); solid(c, k => poly(k, [-9, -36, 9, -36, 6, -24, -6, -24]), '#5a5040', '#1a160e', -36, -24, 'rgba(255,255,255,0.2)', 1.5); }
      c.restore();
      solid(c, k => { k.beginPath(); k.arc(0, 0, 27, 0, TAU); }, '#b3945a', '#2a2010', -27, 27, 'rgba(255,240,200,0.25)');
      c.strokeStyle = 'rgba(4,6,11,0.5)'; c.lineWidth = 2;
      c.beginPath(); c.ellipse(0, 0, 27, 8, 0, 0, TAU); c.stroke(); c.beginPath(); c.ellipse(0, 0, 9, 27, 0, 0, TAU); c.stroke();
      c.fillStyle = INK; c.beginPath(); c.arc(0, 0, 13, 0, TAU); c.fill();
      lamp(c, 0, 0, 8 + a * 0.8, '#ffd166');
    },
    warden(c, a) {
      solid(c, k => poly(k, [0, -17, 14, -3, 9, 14, -9, 14, -14, -3]), '#a88a56', '#2a2010', -17, 14, 'rgba(255,240,200,0.3)', 1.5);
      line(c, 0, -12, 0, 10, 'rgba(4,6,11,0.4)', 1.3);
      lamp(c, 0, -2, 2.8 + a * 0.3, '#ffd166');
    },
    tender(c, a) {
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const ex = sx * (24 + a * 2), ey = sy * (17 + (sy > 0 ? a * 2 : -a));
        line(c, sx * 8, sy * 6, ex, ey, '#1c2428', 5); line(c, sx * 8, sy * 6, ex, ey, '#56666c', 2.4);
        solid(c, k => { k.beginPath(); k.arc(ex, ey, 6, 0, TAU); }, '#a4b4ba', '#2a3438', ey - 6, ey + 6, 'rgba(255,255,255,0.3)', 1.5);
      }
      solid(c, k => { k.beginPath(); k.arc(0, 0, 14, 0, TAU); }, '#aebcc2', '#283236', -14, 14, 'rgba(255,255,255,0.28)');
      c.fillStyle = INK; c.beginPath(); c.arc(0, 0, 8.5, 0, TAU); c.fill();
      lamp(c, 0, 0, 5.4, '#7dffb0');
      c.strokeStyle = 'rgba(125,255,176,0.6)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 21, -2.3, -0.84); c.stroke();
    },
    leech(c, a) {
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) line(c, s * 13, -8 + i * 8, s * (24 + (i === 1 ? 2 : 0)), -12 + i * 9 + a * (i % 2 ? 2 : -2), '#1c0c0a', 3);
        solid(c, k => poly(k, [s * 3, 13, s * 9, 12, s * (11 + a * 2.5), 27, s * 3, 19]), '#5a4a48', '#160c0a', 12, 27, 'rgba(255,255,255,0.2)', 1.5);
      }
      solid(c, k => { k.beginPath(); k.ellipse(0, -2, 16, 18, 0, 0, TAU); }, '#8a4a40', '#20100c', -20, 16, 'rgba(255,200,190,0.22)');
      c.strokeStyle = 'rgba(4,6,11,0.45)'; c.lineWidth = 1.5;
      for (const y of [-4, 4, 11]) { c.beginPath(); c.moveTo(-15, y); c.quadraticCurveTo(0, y + 4, 15, y); c.stroke(); }
      lamp(c, -5, -10, 2.6, '#ff5d5d'); lamp(c, 5, -10, 2.6, '#ff5d5d');
    },
    mirror(c, a) {                       // a = -1 open, 0 closing, 1 shut
      const o = (1 - a) * 3.2, shut = (a + 1) / 2;
      c.fillStyle = INK; poly(c, [0, -22, 22, 0, 0, 22, -22, 0]); c.fill();
      if (a < 1) lamp(c, 0, 0, 7 - shut * 4, '#9fc4ff');
      const top = mix('#8d98b2', '#f1f5ff', shut), bot = mix('#262c3c', '#8793b4', shut);
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        solid(c, k => poly(k, [sx * o, sy * (27 + o), sx * (27 + o), sy * o, sx * (4 + o), sy * (4 + o)]), sy < 0 ? top : mix(top, bot, 0.55), sy < 0 ? mix(top, bot, 0.6) : bot, -30, 30, 'rgba(255,255,255,' + (0.25 + shut * 0.35) + ')', 1.5);
      }
      if (a > 0) { c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-14, -10); c.lineTo(-4, -20); c.moveTo(-18, -4); c.lineTo(-12, -10); c.stroke(); }
    },
    cinder(c, a) {                       // flies to the right; mirrored when it comes the other way
      for (const s of [-1, 1]) solid(c, k => poly(k, [8, s * 3, -6, s * 4, -30, s * (19 + a * 4), -22, s * 5]), '#5a5058', '#18141a', -24, 24, 'rgba(255,200,160,0.25)', 1.5);
      solid(c, k => { k.beginPath(); k.moveTo(36, 0); k.quadraticCurveTo(14, -10, -28, -5); k.lineTo(-34, 0); k.lineTo(-28, 5); k.quadraticCurveTo(14, 10, 36, 0); k.closePath(); }, '#7a6a66', '#1e1616', -10, 10, 'rgba(255,220,200,0.25)');
      line(c, -20, 0, 12, 0, 'rgba(4,6,11,0.45)', 1.4);
      const g = c.createLinearGradient(8, 0, 36, 0); g.addColorStop(0, 'rgba(255,122,46,0)'); g.addColorStop(1, 'rgba(255,190,120,0.9)');
      c.save(); c.beginPath(); c.moveTo(36, 0); c.quadraticCurveTo(22, -7, 8, -6); c.lineTo(8, 6); c.quadraticCurveTo(22, 7, 36, 0); c.clip(); c.fillStyle = g; c.fillRect(8, -10, 30, 20); c.restore();
      lamp(c, 30, 0, 3.2, '#ff7a2e');
    },
    wreck(c, a) {
      const pts = a < 0 ? [-24, -10, -6, -24, 18, -18, 26, 2, 12, 22, -14, 18] : a === 0 ? [-20, -20, 10, -24, 26, -6, 16, 14, -4, 24, -26, 6] : [-26, -4, -10, -22, 22, -14, 20, 10, 2, 22, -20, 18];
      solid(c, k => poly(k, pts), '#7d8796', '#1c222c', -24, 24, 'rgba(255,255,255,0.22)');
      c.save(); poly(c, pts); c.clip();
      c.strokeStyle = 'rgba(4,6,11,0.5)'; c.lineWidth = 1.5;
      for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(-30, i * 11 + a * 3); c.lineTo(30, i * 11 - 6 + a * 3); c.stroke(); }
      c.beginPath(); c.moveTo(-6 + a * 4, -30); c.lineTo(4 + a * 4, 30); c.stroke();
      c.fillStyle = 'rgba(4,6,11,0.7)'; c.beginPath(); c.arc(8 - a * 6, -4, 5, 0, TAU); c.fill();
      c.restore();
      lamp(c, -10, 6 - a * 3, 1.8, '#ff5d5d', 0.7);
    },
    courier(c, a) {
      for (const s of [-1, 1]) {
        solid(c, k => { k.beginPath(); k.moveTo(s * 8, -6); k.quadraticCurveTo(s * 34, -18 - a * 7, s * 58, -8 - a * 12); k.quadraticCurveTo(s * 36, 0 - a * 5, s * 10, 6); k.closePath(); }, '#cfc4a4', '#4a4230', -22, 8, 'rgba(255,255,255,0.3)', 1.5);
        line(c, s * 14, -3, s * 48, -8 - a * 10, 'rgba(4,6,11,0.35)', 1.3);
      }
      solid(c, k => { k.beginPath(); k.ellipse(0, -2, 15, 10, 0, 0, TAU); }, '#e0d6b8', '#50482f', -12, 8, 'rgba(255,255,255,0.3)');
      rr(c, -8, -7, 16, 6, 3); c.fillStyle = '#122a34'; c.fill(); c.fillStyle = 'rgba(160,240,255,0.8)'; c.fillRect(-6, -6, 6, 2);
      line(c, -5, 7, -4, 14, '#2a2418', 2); line(c, 5, 7, 4, 14, '#2a2418', 2);
      rr(c, -8, 13, 16, 20, 6); c.fillStyle = '#2a2212'; c.fill(); c.strokeStyle = INK; c.lineWidth = 2; c.stroke();
      lamp(c, 0, 23, 5, '#ffd27a');
    }
  };
  const BOX = { mote: [80, 64], swoop: [96, 72], husk: [84, 76], brood: [136, 108], mite: [44, 36], twin: [84, 60], spore: [46, 46], glare: [88, 84], mortar: [84, 88], shade: [100, 60], nucleus: [96, 96], warden: [48, 48], tender: [76, 64], leech: [70, 70], mirror: [84, 84], cinder: [96, 64], wreck: [72, 72], courier: [140, 96] };

  /* ---- the ship: five bank poses, clean and scorched ---- */
  function paintShip(c, bank, hurt) {
    const wl = 44 * (1 + 0.2 * bank), wr = 44 * (1 - 0.2 * bank), sx = bank * 2.5;
    c.save(); c.translate(sx, 0);
    for (const s of [-1, 1]) {
      const wg = s < 0 ? wl : wr, lit = s * bank < 0 ? 0.12 : -0.08;
      solid(c, k => poly(k, [s * 8, -6, s * (wg - 4), 18, s * wg, 22, s * wg, 35, s * (wg - 8), 33, s * 12, 27]), mix('#cdd6e0', '#ffffff', 0.5 + lit * 2), '#566274', -6, 35, 'rgba(255,255,255,0.35)');
      c.fillStyle = '#35c7bf'; poly(c, [s * 10, -2, s * (wg - 5), 19, s * (wg - 2), 23, s * 10, 4]); c.fill();
      c.strokeStyle = 'rgba(4,6,11,0.4)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(s * 14, 20); c.lineTo(s * (wg - 6), 28); c.moveTo(s * (wg * 0.55), 13); c.lineTo(s * (wg * 0.55), 30); c.stroke();
      solid(c, k => { k.beginPath(); k.roundRect(s * 15 - 6.5, 8, 13, 28, 4); }, '#8793a6', '#1c2430', 8, 36, 'rgba(255,255,255,0.3)');
      c.fillStyle = '#0a1016'; c.fillRect(s * 15 - 4.5, 32, 9, 5);
      c.fillStyle = 'rgba(111,227,255,0.9)'; c.fillRect(s * 15 - 3.5, 34, 7, 2.5);
      solid(c, k => { k.beginPath(); k.roundRect(s * wg - 3, 16, 6, 22, 3); }, '#5c6880', '#141a26', 16, 38, 'rgba(255,255,255,0.3)', 1.5);
      c.fillStyle = '#ffd27a'; poly(c, [s * (wg * 0.42), 18, s * (wg * 0.6), 22.5, s * (wg * 0.42), 24]); c.fill();
    }
    solid(c, k => { k.beginPath(); k.moveTo(0, -46); k.quadraticCurveTo(8, -32, 10, -14); k.lineTo(11, 18); k.lineTo(6, 36); k.lineTo(-6, 36); k.lineTo(-11, 18); k.lineTo(-10, -14); k.quadraticCurveTo(-8, -32, 0, -46); k.closePath(); }, '#f6f8fb', '#737f92', -46, 36, 'rgba(255,255,255,0.45)');
    c.strokeStyle = 'rgba(4,6,11,0.35)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-10, 4); c.lineTo(10, 4); c.moveTo(-10, 20); c.lineTo(10, 20); c.moveTo(0, 6); c.lineTo(0, 34); c.stroke();
    c.fillStyle = '#1a2230'; poly(c, [-2.5, -46, 2.5, -46, 2, -38, -2, -38]); c.fill();
    const gl = c.createLinearGradient(0, -30, 0, -4); gl.addColorStop(0, '#c9f8ff'); gl.addColorStop(0.5, '#2f9cc0'); gl.addColorStop(1, '#0c3046');
    c.beginPath(); c.ellipse(-bank * 1.5, -17, 5.6, 12.5, 0, 0, TAU); c.fillStyle = gl; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.6; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.75)'; c.beginPath(); c.ellipse(-2 - bank * 2.5, -22, 1.5, 5, 0.25, 0, TAU); c.fill();
    if (hurt) {
      c.globalCompositeOperation = 'source-atop';
      for (const [x, y, r] of [[-24, 20, 20], [14, -6, 15], [30, 28, 13], [-4, 26, 10]]) softBlob(c, x, y, r, r, '#000000', 0.75);
      c.strokeStyle = 'rgba(0,0,0,0.75)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-30, 10); c.lineTo(-22, 20); c.lineTo(-27, 26); c.lineTo(-16, 31); c.moveTo(6, -18); c.lineTo(11, -6); c.lineTo(5, 2); c.stroke();
      c.strokeStyle = 'rgba(255,150,70,0.7)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-22, 20); c.lineTo(-27, 26); c.moveTo(11, -6); c.lineTo(5, 2); c.stroke();
      c.globalCompositeOperation = 'source-over';
    }
    c.restore();
  }
  function paintDrone(c) {
    for (const s of [-1, 1]) solid(c, k => poly(k, [s * 6, -2, s * 17, 5, s * 15, 10, s * 6, 7]), '#cdd6e0', '#566274', -2, 10, 'rgba(255,255,255,0.35)', 1.5);
    solid(c, k => { k.beginPath(); k.ellipse(0, 0, 8, 11, 0, 0, TAU); }, '#eef2f6', '#6a7688', -11, 11, 'rgba(255,255,255,0.4)', 1.5);
    lamp(c, 0, -2, 3.2, '#6fe3ff');
  }

  /* ---- shots, capsules, effects ---- */
  function shotSprite(w, h, col, core, cw, ch) {
    return sprite(w, h, c => {
      c.save(); c.scale(1, h / w);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, w / 2); g.addColorStop(0, rgba(col, 0.75)); g.addColorStop(0.4, rgba(col, 0.28)); g.addColorStop(1, rgba(col, 0));
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, w / 2, 0, TAU); c.fill(); c.restore();
      rr(c, -cw / 2 - 1.5, -ch / 2 - 1.5, cw + 3, ch + 3, cw); c.fillStyle = rgba(col, 0.9); c.fill();
      rr(c, -cw / 2, -ch / 2, cw, ch, cw); c.fillStyle = core; c.fill();
    });
  }
  function icon(c, id, col, x, y, size) {
    const s = size / 32;
    c.save(); c.translate(x, y); c.scale(s, s);
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 3; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    if (id === 'surge') { c.moveTo(3, -14); c.lineTo(-8, 2); c.lineTo(0, 2); c.lineTo(-3, 14); c.lineTo(8, -2); c.lineTo(0, -2); c.closePath(); c.fill(); }
    else if (id === 'prism') { c.moveTo(0, -12); c.lineTo(11, 8); c.lineTo(-11, 8); c.closePath(); c.stroke(); c.beginPath(); c.moveTo(0, -1); c.lineTo(-13, -11); c.moveTo(0, -1); c.lineTo(13, -11); c.moveTo(0, -1); c.lineTo(0, -15); c.lineWidth = 2; c.stroke(); }
    else if (id === 'stasis') { c.arc(0, 0, 12, 0, TAU); c.moveTo(0, -7); c.lineTo(0, 0); c.lineTo(5, 4); c.stroke(); }
    else if (id === 'echo') { c.moveTo(0, -12); c.lineTo(7, 9); c.lineTo(-7, 9); c.closePath(); c.fill(); c.globalAlpha = 0.5; c.beginPath(); c.moveTo(-12, -4); c.lineTo(-8, 10); c.lineTo(-15, 10); c.closePath(); c.moveTo(12, -4); c.lineTo(15, 10); c.lineTo(8, 10); c.closePath(); c.fill(); }
    else if (id === 'aegis') { c.moveTo(0, -13); c.lineTo(11, -8); c.lineTo(10, 3); c.quadraticCurveTo(7, 11, 0, 14); c.quadraticCurveTo(-7, 11, -10, 3); c.lineTo(-11, -8); c.closePath(); c.stroke(); }
    else if (id === 'mend') { c.moveTo(-3, -12); c.lineTo(3, -12); c.lineTo(3, -3); c.lineTo(12, -3); c.lineTo(12, 3); c.lineTo(3, 3); c.lineTo(3, 12); c.lineTo(-3, 12); c.lineTo(-3, 3); c.lineTo(-12, 3); c.lineTo(-12, -3); c.lineTo(-3, -3); c.closePath(); c.fill(); }
    else if (id === 'flare') { c.arc(0, 0, 5, 0, TAU); c.fill(); c.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; c.moveTo(Math.cos(a) * 9, Math.sin(a) * 9); c.lineTo(Math.cos(a) * 14, Math.sin(a) * 14); } c.lineWidth = 2.5; c.stroke(); }
    else if (id === 'pulse') { c.roundRect(-2.5, -13, 5, 26, 2.5); c.fill(); }
    else if (id === 'twin') { c.roundRect(-8, -12, 5, 24, 2.5); c.roundRect(3, -12, 5, 24, 2.5); c.fill(); }
    else if (id === 'spread') { c.moveTo(0, 12); c.lineTo(0, -13); c.moveTo(0, 12); c.lineTo(-11, -9); c.moveTo(0, 12); c.lineTo(11, -9); c.stroke(); }
    else if (id === 'needle') { c.moveTo(0, -14); c.lineTo(2.5, 12); c.lineTo(-2.5, 12); c.closePath(); c.fill(); c.beginPath(); c.moveTo(-9, -4); c.lineTo(9, -4); c.moveTo(-7, 3); c.lineTo(7, 3); c.lineWidth = 2; c.stroke(); }
    else if (id === 'rail') { c.moveTo(-6, -13); c.lineTo(-6, 13); c.moveTo(6, -13); c.lineTo(6, 13); c.lineWidth = 2; c.stroke(); c.beginPath(); c.roundRect(-1.5, -13, 3, 26, 1.5); c.fill(); }
    else if (id === 'lance') { c.moveTo(0, -14); c.lineTo(6, -3); c.lineTo(2, -3); c.lineTo(2, 13); c.lineTo(-2, 13); c.lineTo(-2, -3); c.lineTo(-6, -3); c.closePath(); c.fill(); c.beginPath(); c.arc(0, 4, 11, 0.5, Math.PI - 0.5); c.lineWidth = 2; c.stroke(); }
    else if (id === 'drone') { c.ellipse(0, 0, 5, 8, 0, 0, TAU); c.fill(); c.beginPath(); c.moveTo(-5, -1); c.lineTo(-13, 5); c.moveTo(5, -1); c.lineTo(13, 5); c.stroke(); }
    else if (id === 'plate') { c.roundRect(-12, -9, 24, 18, 3); c.stroke(); c.beginPath(); c.moveTo(-4, -9); c.lineTo(-4, 9); c.moveTo(4, -9); c.lineTo(4, 9); c.lineWidth = 2; c.stroke(); }
    else if (id === 'repair') { c.arc(-5, -5, 6, 0.8, TAU - 0.6); c.stroke(); c.beginPath(); c.moveTo(-1, -1); c.lineTo(11, 11); c.lineWidth = 4.5; c.stroke(); }
    else if (id === 'rack') { for (const dx of [-9, 0, 9]) { c.moveTo(dx + 3, 4); c.arc(dx, 4, 3, 0, TAU); } c.fill(); c.beginPath(); for (const dx of [-9, 0, 9]) { c.moveTo(dx, -2); c.lineTo(dx, -12); } c.lineWidth = 2; c.stroke(); }
    else if (id === 'hull') { c.moveTo(0, -13); c.lineTo(12, -4); c.lineTo(8, 12); c.lineTo(-8, 12); c.lineTo(-12, -4); c.closePath(); c.stroke(); c.beginPath(); c.moveTo(-6, 1); c.lineTo(6, 1); c.moveTo(0, -5); c.lineTo(0, 7); c.lineWidth = 2; c.stroke(); }
    else if (id === 'ship') { c.moveTo(0, -13); c.lineTo(4, 0); c.lineTo(13, 8); c.lineTo(13, 12); c.lineTo(4, 9); c.lineTo(0, 12); c.lineTo(-4, 9); c.lineTo(-13, 12); c.lineTo(-13, 8); c.lineTo(-4, 0); c.closePath(); c.fill(); }
    else if (id === 'salvage') { c.moveTo(0, -12); c.lineTo(10, -3); c.lineTo(6, 11); c.lineTo(-6, 11); c.lineTo(-10, -3); c.closePath(); c.fill(); }
    else if (id === 'city') { c.rect(-12, -2, 7, 14); c.rect(-3, -11, 7, 23); c.rect(6, 2, 6, 10); c.fill(); }
    else if (id === 'lock') { c.roundRect(-9, -2, 18, 14, 3); c.fill(); c.beginPath(); c.arc(0, -3, 6, Math.PI, 0); c.stroke(); }
    else if (id === 'medal0') { c.moveTo(-10, 2); c.lineTo(-3, 9); c.lineTo(11, -8); c.lineWidth = 4; c.stroke(); }
    else if (id === 'medal1') { c.roundRect(-11, -7, 22, 15, 3); c.stroke(); c.beginPath(); c.moveTo(-4, -7); c.lineTo(-4, 8); c.moveTo(4, -7); c.lineTo(4, 8); c.lineWidth = 2; c.stroke(); }
    else if (id === 'medal2') { c.arc(0, 0, 5, 0, TAU); c.fill(); c.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.39; c.moveTo(Math.cos(a) * 8, Math.sin(a) * 8); c.lineTo(Math.cos(a) * 13, Math.sin(a) * 13); } c.lineWidth = 2.5; c.stroke(); }
    c.restore();
  }

  /* bulwark plate, one texture per plating grade */
  function paintPlate(c, grade) {
    const top = ['#657585', '#77756a', '#5f7896'][grade], bot = ['#252d38', '#2c2a24', '#1f2a3c'][grade];
    const g = c.createLinearGradient(0, 0, 0, BAR_H); g.addColorStop(0, top); g.addColorStop(1, bot);
    c.fillStyle = g; c.fillRect(0, 0, BAR_W, BAR_H);
    const r = AG.u.rng(91 + grade);
    for (let i = 0; i < 70; i++) { c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)'; c.fillRect(r() * BAR_W, r() * BAR_H, 2 + r() * 14, 1 + r() * 2); }
    for (let x = 0; x <= BAR_W; x += 36) { c.fillStyle = 'rgba(4,6,11,0.55)'; c.fillRect(x - 1, 0, 2, BAR_H); c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(x + 1, 0, 1, BAR_H); }
    for (const y of [36, 60]) { c.fillStyle = 'rgba(4,6,11,0.5)'; c.fillRect(0, y - 1, BAR_W, 2); c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(0, y + 1, BAR_W, 1); }
    for (let x = 6; x < BAR_W; x += 36) for (const y of [6, 30, 42, 54]) for (const dx of [0, 24]) { c.fillStyle = 'rgba(4,6,11,0.6)'; c.beginPath(); c.arc(x + dx, y, 2, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.arc(x + dx - 0.5, y - 0.6, 0.9, 0, TAU); c.fill(); }
    // hazard band along the foot
    c.save(); c.beginPath(); c.rect(0, BAR_H - 14, BAR_W, 9); c.clip();
    c.fillStyle = 'rgba(4,6,11,0.7)'; c.fillRect(0, BAR_H - 14, BAR_W, 9);
    c.fillStyle = grade === 1 ? 'rgba(255,196,90,0.75)' : 'rgba(255,180,70,0.55)';
    for (let x = -20; x < BAR_W + 20; x += 18) { c.beginPath(); c.moveTo(x, BAR_H - 5); c.lineTo(x + 9, BAR_H - 14); c.lineTo(x + 18, BAR_H - 14); c.lineTo(x + 9, BAR_H - 5); c.closePath(); c.fill(); }
    c.restore();
    // the lumen strip
    const lc = ['#5fe0d0', '#ffd27a', '#8ad8ff'][grade];
    c.fillStyle = 'rgba(4,6,11,0.7)'; c.fillRect(0, 15, BAR_W, 7);
    c.fillStyle = rgba(lc, grade ? 0.95 : 0.75); c.fillRect(0, 17, BAR_W, 3);
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(0, 17.5, BAR_W, 1);
    if (grade === 2) { c.fillStyle = rgba(lc, 0.2); c.fillRect(0, 11, BAR_W, 15); }
    c.fillStyle = 'rgba(255,255,255,0.4)'; c.fillRect(0, 0, BAR_W, 2);
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, BAR_H - 4, BAR_W, 4);
  }
  function inShape(k, r) {
    if (r === 0 && (k < 2 || k > BC - 3)) return false;
    if (r === 1 && (k < 1 || k > BC - 2)) return false;
    if (r >= 5 && k >= 5 && k <= 9) return false;
    if (r === 4 && k >= 6 && k <= 8) return false;
    return true;
  }

  /* built on first use and shared by every session */
  let SPR = null;
  function sprites() {
    if (SPR) return SPR;
    const S = SPR = { inv: {}, ship: [[], []], blobs: new Map(), softs: new Map() };
    for (const k in PAINT) {
      const [w, h] = BOX[k], f = [], hit = [];
      for (let i = 0; i < 3; i++) { const s = sprite(w, h, c => PAINT[k](c, i - 1)); f.push(s); hit.push(whiteOf(s)); }
      S.inv[k] = { f, hit, w, h };
    }
    for (let d = 0; d < 2; d++) for (let b = 0; b < 5; b++) S.ship[d].push(sprite(128, 116, c => paintShip(c, (b - 2) / 2, d)));
    S.shipHit = whiteOf(S.ship[0][2]);
    S.hero = sprite(128, 116, c => paintShip(c, 0, 0), 3.4);
    S.life = sprite(128, 116, c => paintShip(c, 0, 0), 0.42);
    S.drone = sprite(44, 36, paintDrone);
    S.flame = [0.7, 1, 1.25].map(len => sprite(28, 64, c => {
      c.translate(0, -30);
      const g = c.createLinearGradient(0, 0, 0, 56 * len); g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.25, 'rgba(111,227,255,0.8)'); g.addColorStop(1, 'rgba(60,120,255,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(-6, 0); c.quadraticCurveTo(-9, 18 * len, 0, 56 * len); c.quadraticCurveTo(9, 18 * len, 6, 0); c.closePath(); c.fill();
    }));
    S.shot = {
      pulse: shotSprite(26, 60, C.shot, '#ffffff', 5, 30), twin: shotSprite(22, 52, C.shot, '#ffffff', 4, 26), spread: shotSprite(22, 44, C.gold, '#fff8e0', 4.5, 20),
      needle: shotSprite(18, 76, C.needle, '#ffffff', 3, 52), drone: shotSprite(18, 34, C.engine, '#ffffff', 3, 16), echo: shotSprite(22, 52, '#7de8ff', '#e8fbff', 4, 24)
    };
    S.bolt = {
      seed: shotSprite(34, 34, C.bolt, C.boltHot, 10, 10), dart: shotSprite(26, 54, C.bolt, '#ffffff', 5, 26), wave: shotSprite(34, 34, C.wave, '#f0dcff', 10, 10),
      ember: shotSprite(26, 30, C.ember, '#fff0c8', 7, 9), reflect: shotSprite(34, 34, '#ff5d5d', '#ffffff', 9, 9), shard: shotSprite(36, 84, '#8ad8ff', '#ffffff', 8, 50),
      bomb: sprite(48, 48, c => {
        softBlob(c, 0, 0, 24, 24, '#ff9a3c', 0.5);
        solid(c, k => { k.beginPath(); k.arc(0, 0, 12, 0, TAU); }, '#6a5a50', '#120c0a', -12, 12, 'rgba(255,220,180,0.3)');
        c.strokeStyle = 'rgba(4,6,11,0.6)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-11, -3); c.lineTo(11, -3); c.stroke();
        lamp(c, 0, 4, 3.4, '#ff9a3c');
      })
    };
    S.cap = {};
    for (const k in POWERS) S.cap[k] = sprite(84, 96, c => {
      const col = POWERS[k].color;
      softBlob(c, 0, 0, 42, 46, col, 0.4);
      rr(c, -19, -27, 38, 54, 15); const g = c.createLinearGradient(0, -27, 0, 27); g.addColorStop(0, '#1c2430'); g.addColorStop(1, '#080b12'); c.fillStyle = g; c.fill();
      c.strokeStyle = col; c.lineWidth = 3; c.stroke();
      c.fillStyle = rgba(col, 0.9); c.fillRect(-19, -19, 38, 3); c.fillRect(-19, 16, 38, 3);
      c.fillStyle = 'rgba(255,255,255,0.3)'; rr(c, -14, -24, 6, 44, 3); c.fill();
      icon(c, k, '#ffffff', 0, 0, 24);
    });
    S.smoke = [0, 1, 2].map(i => sprite(80, 80, c => { const r = AG.u.rng(40 + i); for (let k = 0; k < 7; k++) softBlob(c, (r() - 0.5) * 34, (r() - 0.5) * 34, 16 + r() * 14, 16 + r() * 14, k % 3 ? '#2a2630' : '#3c3640', 0.5); }));
    S.shard = [0, 1, 2, 3].map(i => sprite(20, 20, c => { const r = AG.u.rng(70 + i); const pts = []; const n = 3 + (i & 1); for (let k = 0; k < n; k++) { const a = k / n * TAU + r(); pts.push(Math.cos(a) * (5 + r() * 4), Math.sin(a) * (5 + r() * 4)); } solid(c, q => poly(q, pts), '#8a96a8', '#232a36', -8, 8, 'rgba(255,255,255,0.35)', 1.2); }));
    S.plate = [0, 1, 2].map(g => { const c = cv(BAR_W, BAR_H); paintPlate(c.getContext('2d'), g); return c; });
    S.scorch = sprite(44, 44, c => softBlob(c, 0, 0, 22, 22, '#000000', 0.8));
    S.dent = sprite(16, 16, c => { softBlob(c, 0, 0, 8, 8, '#000000', 0.55); c.strokeStyle = 'rgba(0,0,0,0.7)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-5, -3); c.lineTo(0, 1); c.lineTo(-2, 5); c.moveTo(0, 1); c.lineTo(5, -1); c.stroke(); c.strokeStyle = 'rgba(255,255,255,0.3)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-4, -4); c.lineTo(1, 0); c.stroke(); });
    S.foot = sprite(BAR_W + 40, 48, c => {
      for (const s of [-1, 1]) {
        solid(c, k => poly(k, [s * 58, -22, s * 84, -22, s * 78, 2, s * 64, 2]), '#4c5868', '#12161e', -22, 2, 'rgba(255,255,255,0.22)');
        softBlob(c, s * 71, 8, 26, 16, '#5fe0d0', 0.4); c.fillStyle = '#c8fff6'; c.fillRect(s * 71 - 6, 1, 12, 2.5);
      }
      c.fillStyle = 'rgba(4,6,11,0.8)'; c.fillRect(-84, -24, 168, 5);
    });
    S.strip = col => {
      let s = S.softs.get('strip' + col);
      if (!s) { s = cv(64, 4); const x = s.getContext('2d'), g = x.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, rgba(col, 0)); g.addColorStop(0.3, rgba(col, 0.55)); g.addColorStop(0.46, '#ffffff'); g.addColorStop(0.54, '#ffffff'); g.addColorStop(0.7, rgba(col, 0.55)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.fillRect(0, 0, 64, 4); S.softs.set('strip' + col, s); }
      return s;
    };
    S.blob = col => {
      let s = S.blobs.get(col);
      if (!s) { s = cv(64, 64); const x = s.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.18, rgba(col, 0.85)); g.addColorStop(0.5, rgba(col, 0.28)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.fillRect(0, 0, 64, 64); S.blobs.set(col, s); }
      return s;
    };
    S.soft = col => {
      let s = S.softs.get(col);
      if (!s) { s = cv(64, 64); const x = s.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, rgba(col, 0.7)); g.addColorStop(0.5, rgba(col, 0.25)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.fillRect(0, 0, 64, 64); S.softs.set(col, s); }
      return s;
    };
    S.wedge = sprite(640, 200, c => {             // a searchlight beam: apex at the left edge
      c.translate(-320, 0);
      for (let i = 0; i < 4; i++) {
        const hw = 90 - i * 20, g = c.createLinearGradient(0, 0, 640, 0); g.addColorStop(0, 'rgba(255,255,255,0.34)'); g.addColorStop(0.5, 'rgba(255,255,255,0.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.beginPath(); c.moveTo(0, -2); c.lineTo(640, -hw); c.lineTo(640, hw); c.lineTo(0, 2); c.closePath(); c.fill();
      }
    });
    S.shield = sprite(140, 120, c => {
      const g = c.createRadialGradient(0, 0, 30, 0, 0, 62); g.addColorStop(0, 'rgba(182,255,92,0)'); g.addColorStop(0.8, 'rgba(182,255,92,0.16)'); g.addColorStop(1, 'rgba(220,255,180,0.6)');
      c.save(); c.scale(1, 0.85); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 62, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(230,255,200,0.7)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 61, 0, TAU); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 54, -2.3, -1.3); c.stroke(); c.restore();
    });
    S.ward = sprite(80, 80, c => {
      c.strokeStyle = 'rgba(125,255,176,0.85)'; c.lineWidth = 2.5; c.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; if (i) c.lineTo(Math.cos(a) * 34, Math.sin(a) * 34); else c.moveTo(Math.cos(a) * 34, Math.sin(a) * 34); } c.closePath(); c.stroke();
      c.fillStyle = 'rgba(125,255,176,0.1)'; c.fill();
    });
    return S;
  }

  /* ================= the five districts: a painted backdrop, and the skyline twice (lit and dark) ================= */
  function grad(c, x0, y0, x1, y1, stops) { const g = c.createLinearGradient(x0, y0, x1, y1); for (const [o, col] of stops) g.addColorStop(o, col); return g; }
  function starField(c, r, n, yMax, tint) {
    for (let i = 0; i < n; i++) {
      const x = r() * W, y = r() * yMax, z = r();
      c.globalAlpha = (0.12 + z * z * 0.7) * (1 - y / yMax * 0.6); c.fillStyle = z > 0.9 ? tint : '#dfe8ff';
      const s = z > 0.86 ? 2.2 : z > 0.5 ? 1.5 : 1; c.fillRect(x, y, s, s);
      if (z > 0.972) { c.globalAlpha = 0.3; c.fillRect(x - 5, y + 0.6, 12, 1); c.fillRect(x + 0.6, y - 5, 1, 12); }
    }
    c.globalAlpha = 1;
  }
  function cloudBank(c, r, x0, x1, y, spread, n, col, a, size) {
    for (let i = 0; i < n; i++) softBlob(c, lerp(x0, x1, r()), y + (r() - 0.5) * spread, size * (0.6 + r()), size * (0.2 + r() * 0.22), col, a * (0.4 + r() * 0.6));
  }
  function ridge(c, r, y, amp, step, col, bottom) {
    c.beginPath(); c.moveTo(-10, bottom);
    let h = y;
    for (let x = -10; x <= W + step; x += step) { h = clamp(h + (r() - 0.5) * amp, y - amp * 1.6, y + amp * 1.2); c.lineTo(x, h); }
    c.lineTo(W + 10, bottom); c.closePath(); c.fillStyle = col; c.fill();
  }
  function farTowers(c, r, y, o) {
    let x = -10;
    while (x < W + 10) {
      const bw = lerp(o.w[0], o.w[1], r()), bh = lerp(o.h[0], o.h[1], r() * r());
      c.fillStyle = mix(o.body[0], o.body[1], r()); c.fillRect(x, y - bh, bw, bh + 4);
      c.fillStyle = 'rgba(255,255,255,0.04)'; c.fillRect(x, y - bh, 2, bh);
      for (let wy = y - bh + 6; wy < y - 5; wy += 7) for (let wx = x + 4; wx < x + bw - 4; wx += 6) if (r() < o.lit) { c.fillStyle = rgba(o.win[r() < 0.75 ? 0 : 1], 0.25 + r() * 0.45); c.fillRect(wx, wy, 2.4, 3); }
      x += bw + r() * o.gap;
    }
  }
  function genCity(r, o) {
    const out = []; let x = -30;
    while (x < W + 30) {
      const tall = r() < o.tallP, bw = Math.round(lerp(o.minW, o.maxW, r())), bh = Math.round(tall ? lerp(o.tall[0], o.tall[1], r()) : lerp(o.low[0], o.low[1], r()));
      const b = { x: Math.round(x), w: bw, h: bh, tone: r(), roof: Math.floor(r() * 3), k: r(), wins: [] };
      for (let wy = o.top || 14; wy < bh - 12; wy += o.gy) for (let wx = 8; wx < bw - o.cw - 5; wx += o.gx) if (r() < o.lit) b.wins.push([wx, wy, Math.floor(r() * 3), 0.4 + r() * 0.5]);
      out.push(b); x += bw + Math.round(r() * o.gap);
    }
    return out;
  }
  function paintCity(c, blds, o, lit) {
    for (const b of blds) {
      const top = CITY_H - b.h;
      c.fillStyle = mix(o.body[0], o.body[1], b.tone); c.fillRect(b.x, top, b.w, b.h);
      c.fillStyle = grad(c, 0, top, 0, CITY_H, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.45)']]); c.fillRect(b.x, top, b.w, b.h);
      c.fillStyle = rgba(o.edge, 0.16); c.fillRect(b.x, top, 3, b.h);
      c.fillStyle = 'rgba(0,0,0,0.32)'; c.fillRect(b.x + b.w - 6, top, 6, b.h);
      c.fillStyle = rgba(o.edge, 0.3); c.fillRect(b.x, top, b.w, 2);
      o.roof(c, b, top, lit);
      for (const [wx, wy, ci, a] of b.wins) {
        if (lit) { c.globalAlpha = a; c.fillStyle = o.win[ci]; c.fillRect(b.x + wx, top + wy, o.cw, o.ch); }
        else { c.globalAlpha = 0.5; c.fillStyle = '#04060b'; c.fillRect(b.x + wx, top + wy, o.cw, o.ch); }
      }
      c.globalAlpha = 1;
    }
    if (lit) {
      c.globalCompositeOperation = 'lighter';
      for (const b of blds) if (b.wins.length > 2) softBlob(c, b.x + b.w / 2, CITY_H - b.h * 0.5, b.w * 0.9, b.h * 0.7, o.win[0], 0.07);
      c.globalCompositeOperation = 'source-over';
    }
    if (o.front) o.front(c, lit);
    c.fillStyle = grad(c, 0, CITY_H - 60, 0, CITY_H, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.6)']]); c.fillRect(0, CITY_H - 60, W, 60);
  }
  function mast(c, x, y, h, lit, col) { line(c, x, y, x, y - h, '#0a0d14', 2.5); if (lit) lamp(c, x, y - h, 2.2, col, 0.8); }

  const CITY = [
    {   // Lantern Quay: warehouses, pitched roofs, lanterns along the quay
      body: ['#0b1219', '#131d26'], edge: '#9fd6d0', win: ['#ffc978', '#ffe2ae', '#8fd8d0'], lit: 0.3, cw: 6, ch: 8, gx: 15, gy: 18,
      minW: 60, maxW: 130, low: [56, 120], tall: [140, 196], tallP: 0.22, gap: 10,
      roof(c, b, top, lit) {
        c.fillStyle = '#0a1016';
        if (b.roof === 0 && b.h < 130) { poly(c, [b.x - 4, top, b.x + b.w / 2, top - 22, b.x + b.w + 4, top]); c.fill(); c.fillStyle = 'rgba(159,214,208,0.18)'; poly(c, [b.x - 4, top, b.x + b.w / 2, top - 22, b.x + b.w / 2, top - 19, b.x, top]); c.fill(); }
        else if (b.roof === 1) { c.fillRect(b.x + b.w * 0.2, top - 12, b.w * 0.3, 12); c.fillRect(b.x + b.w * 0.62, top - 20, 7, 20); }
        else mast(c, b.x + b.w * 0.7, top, 30, lit, '#ff5d5d');
      },
      front(c, lit) {
        c.fillStyle = '#070b10'; c.fillRect(0, CITY_H - 26, W, 26); c.fillStyle = 'rgba(159,214,208,0.14)'; c.fillRect(0, CITY_H - 26, W, 2);
        for (let x = 50; x < W; x += 152) { line(c, x, CITY_H - 26, x, CITY_H - 78, '#070b10', 3.5); line(c, x, CITY_H - 78, x + 12, CITY_H - 84, '#070b10', 3); if (lit) lamp(c, x + 13, CITY_H - 80, 3.4, '#ffb45c', 0.95); }
      }
    },
    {   // The Glassworks: sawtooth halls, stacks, furnace panes
      body: ['#100b0c', '#1c1314'], edge: '#ffb07a', win: ['#ff8a3c', '#ffc27a', '#ff6a2a'], lit: 0.34, cw: 15, ch: 8, gx: 22, gy: 19,
      minW: 90, maxW: 170, low: [64, 124], tall: [130, 170], tallP: 0.2, gap: 8, top: 18,
      roof(c, b, top, lit) {
        c.fillStyle = '#0c0809';
        if (b.roof === 0) { const n = Math.max(2, Math.round(b.w / 34)), tw = b.w / n; for (let i = 0; i < n; i++) { poly(c, [b.x + i * tw, top, b.x + i * tw, top - 18, b.x + (i + 1) * tw, top]); c.fill(); if (lit) { c.fillStyle = 'rgba(255,138,60,0.5)'; poly(c, [b.x + i * tw + 1, top - 1, b.x + i * tw + 1, top - 15, b.x + i * tw + 5, top - 12, b.x + i * tw + 5, top - 1]); c.fill(); c.fillStyle = '#0c0809'; } } }
        else if (b.roof === 1) { rr(c, b.x + b.w * 0.2, top - 26, b.w * 0.42, 30, 8); c.fill(); c.fillStyle = 'rgba(255,176,122,0.16)'; c.fillRect(b.x + b.w * 0.2, top - 20, 3, 18); }
        else { const sx = b.x + b.w * 0.5, sh = 70 + b.k * 70; poly(c, [sx - 9, top, sx - 6, top - sh, sx + 6, top - sh, sx + 9, top]); c.fill(); c.fillStyle = 'rgba(255,176,122,0.2)'; c.fillRect(sx - 7, top - sh, 2.5, sh); c.fillStyle = '#3a1612'; c.fillRect(sx - 7, top - sh + 8, 14, 5); if (lit) lamp(c, sx, top - sh - 2, 2, '#ff5d5d', 0.8); }
      },
      front(c, lit) {
        c.fillStyle = '#080506'; c.fillRect(0, CITY_H - 22, W, 22);
        for (let x = 0; x < W; x += 210) { c.fillStyle = '#080506'; c.fillRect(x + 30, CITY_H - 44, 120, 6); c.fillRect(x + 40, CITY_H - 44, 5, 22); c.fillRect(x + 136, CITY_H - 44, 5, 22); if (lit) { c.fillStyle = 'rgba(255,138,60,0.35)'; c.fillRect(x + 30, CITY_H - 44, 120, 1.5); } }
      }
    },
    {   // Aurora Terraces: snow on the roofs, domes, pines
      body: ['#0a121c', '#121d2a'], edge: '#b8e6ff', win: ['#ffd28a', '#9fe8d8', '#ffe9c0'], lit: 0.3, cw: 6, ch: 8, gx: 15, gy: 18,
      minW: 64, maxW: 128, low: [60, 130], tall: [140, 200], tallP: 0.25, gap: 26,
      roof(c, b, top, lit) {
        c.fillStyle = '#0a121c';
        if (b.roof === 0) { poly(c, [b.x - 5, top, b.x + b.w / 2, top - 26, b.x + b.w + 5, top]); c.fill(); c.fillStyle = 'rgba(214,236,255,0.6)'; poly(c, [b.x - 5, top, b.x + b.w / 2, top - 26, b.x + b.w / 2 + 6, top - 20, b.x + 6, top]); c.fill(); }
        else if (b.roof === 1) { c.beginPath(); c.arc(b.x + b.w / 2, top, b.w * 0.3, Math.PI, 0); c.fill(); c.strokeStyle = 'rgba(214,236,255,0.55)'; c.lineWidth = 3; c.beginPath(); c.arc(b.x + b.w / 2, top, b.w * 0.3 - 1, Math.PI + 0.2, Math.PI + 1.5); c.stroke(); mast(c, b.x + b.w / 2, top - b.w * 0.3, 16, lit, '#9fe8d8'); }
        c.fillStyle = 'rgba(214,236,255,0.62)'; c.beginPath(); c.moveTo(b.x - 2, top); c.lineTo(b.x + b.w + 2, top);
        for (let x = b.x + b.w + 2; x >= b.x - 2; x -= 9) c.lineTo(x, top + 3 + ((x * 7 + b.h) % 5)); c.closePath(); c.fill();
      },
      front(c, lit) {
        const r = AG.u.rng(303);
        for (let i = 0; i < 26; i++) { const x = r() * W, h = 34 + r() * 46, y = CITY_H - 8; c.fillStyle = '#060b10'; poly(c, [x, y - h, x + h * 0.28, y, x - h * 0.28, y]); c.fill(); c.fillStyle = 'rgba(214,236,255,0.34)'; poly(c, [x, y - h, x - h * 0.14, y - h * 0.5, x - h * 0.05, y - h * 0.52]); c.fill(); }
        c.fillStyle = '#0e1822'; c.fillRect(0, CITY_H - 14, W, 14); c.fillStyle = 'rgba(214,236,255,0.3)'; c.fillRect(0, CITY_H - 14, W, 2);
      }
    },
    {   // The Broken Ring: the uplink station's deck
      body: ['#0c1016', '#161c26'], edge: '#cfe4ff', win: ['#bfeaff', '#ffd98a', '#ffffff'], lit: 0.26, cw: 7, ch: 4, gx: 14, gy: 14,
      minW: 80, maxW: 170, low: [44, 96], tall: [110, 160], tallP: 0.18, gap: 34,
      roof(c, b, top, lit) {
        c.fillStyle = '#0c1016'; rr(c, b.x, top - 8, b.w, 16, 8); c.fill(); c.fillStyle = 'rgba(207,228,255,0.2)'; c.fillRect(b.x + 6, top - 8, b.w - 12, 1.5);
        if (b.roof === 0) { const dx = b.x + b.w * 0.5; line(c, dx, top - 8, dx, top - 26, '#0a0d14', 3); c.fillStyle = '#121822'; c.beginPath(); c.ellipse(dx, top - 30, 20, 8, -0.4, 0, TAU); c.fill(); c.strokeStyle = 'rgba(207,228,255,0.3)'; c.lineWidth = 1.5; c.beginPath(); c.ellipse(dx, top - 30, 20, 8, -0.4, Math.PI, TAU); c.stroke(); }
        else if (b.roof === 1) { const dx = b.x + b.w * 0.4; line(c, dx, top - 8, dx, top - 34, '#0a0d14', 3); c.fillStyle = '#0c1830'; c.fillRect(dx - 30, top - 46, 60, 14); c.strokeStyle = 'rgba(120,170,255,0.35)'; c.lineWidth = 1; for (let i = 0; i <= 6; i++) { c.beginPath(); c.moveTo(dx - 30 + i * 10, top - 46); c.lineTo(dx - 30 + i * 10, top - 32); c.stroke(); } c.strokeRect(dx - 30, top - 46, 60, 14); }
        else mast(c, b.x + b.w * 0.3, top - 8, 44, lit, '#ff5d5d');
      },
      front(c, lit) {
        c.fillStyle = '#080b10'; c.fillRect(0, CITY_H - 30, W, 30); c.fillStyle = 'rgba(207,228,255,0.22)'; c.fillRect(0, CITY_H - 30, W, 2);
        c.strokeStyle = '#0a0e14'; c.lineWidth = 3; c.beginPath();
        for (let x = -20; x < W; x += 44) { c.moveTo(x, CITY_H - 30); c.lineTo(x + 22, CITY_H - 54); c.lineTo(x + 44, CITY_H - 30); }
        c.moveTo(0, CITY_H - 54); c.lineTo(W, CITY_H - 54); c.stroke();
        c.strokeStyle = 'rgba(207,228,255,0.12)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, CITY_H - 55); c.lineTo(W, CITY_H - 55); c.stroke();
        if (lit) for (let x = 90; x < W; x += 220) lamp(c, x, CITY_H - 54, 2, '#ffd98a', 0.8);
      }
    },
    {   // The Lumen Spire: dense towers
      body: ['#0b0a14', '#15121f'], edge: '#d8c8ff', win: ['#ffd98a', '#ffeecb', '#c9b0ff'], lit: 0.36, cw: 5, ch: 7, gx: 11, gy: 14,
      minW: 56, maxW: 120, low: [90, 150], tall: [160, 232], tallP: 0.4, gap: 6,
      roof(c, b, top, lit) {
        c.fillStyle = '#0b0a14';
        if (b.roof === 0) { c.fillRect(b.x + b.w * 0.18, top - 12, b.w * 0.64, 12); c.fillRect(b.x + b.w * 0.34, top - 22, b.w * 0.32, 10); c.fillStyle = 'rgba(216,200,255,0.2)'; c.fillRect(b.x + b.w * 0.18, top - 12, b.w * 0.64, 1.5); }
        else if (b.roof === 1) mast(c, b.x + b.w * 0.5, top, 34, lit, '#ff5d5d');
        else if (lit) { c.fillStyle = 'rgba(255,207,106,0.8)'; c.fillRect(b.x + 8, top + 5, b.w - 16, 3); }
      },
      front(c) { c.fillStyle = '#07060c'; c.fillRect(0, CITY_H - 16, W, 16); }
    }
  ];

  const BACK = [
    function quay(c, an) {
      const r = AG.u.rng(11);
      c.fillStyle = grad(c, 0, 0, 0, H, [[0, '#04070c'], [0.4, '#08141d'], [0.68, '#0f2630'], [0.7, '#0a1b24'], [1, '#050d12']]); c.fillRect(0, 0, W, H);
      starField(c, r, 240, 640, '#ffe2b0');
      softBlob(c, 1470, 230, 420, 420, '#9fd6d0', 0.12); softBlob(c, 1470, 230, 150, 150, '#dff3ee', 0.22);
      c.fillStyle = grad(c, 1400, 160, 1540, 300, [[0, '#f2f6ea'], [1, '#aebfb8']]); c.beginPath(); c.arc(1470, 230, 66, 0, TAU); c.fill();
      for (const [x, y, q] of [[1450, 210, 16], [1492, 250, 11], [1462, 262, 7], [1500, 204, 8]]) softBlob(c, x, y, q, q, '#6f8a86', 0.3);
      cloudBank(c, r, 1100, 1900, 268, 60, 9, '#0a1820', 0.7, 150);
      cloudBank(c, r, -100, 2000, 470, 120, 26, '#0b1a23', 0.55, 230);
      cloudBank(c, r, -100, 2000, 420, 60, 12, '#2c4f56', 0.12, 200);
      softBlob(c, 960, 742, 1100, 90, '#ffb45c', 0.1);
      // the far shore and its lighthouse
      c.fillStyle = '#081119'; c.beginPath(); c.moveTo(-10, 742); c.lineTo(-10, 690); c.quadraticCurveTo(160, 640, 330, 668); c.quadraticCurveTo(520, 700, 700, 742); c.closePath(); c.fill();
      c.fillStyle = '#0a151d'; poly(c, [322, 668, 326, 596, 340, 596, 344, 668]); c.fill(); c.fillStyle = '#0d1b24'; c.fillRect(322, 590, 22, 8); c.fillStyle = '#0a151d'; poly(c, [326, 590, 333, 578, 340, 590]); c.fill();
      an.light = [333, 594];
      farTowers(c, r, 742, { w: [18, 46], h: [10, 60], gap: 4, body: ['#081119', '#0c1820'], win: ['#ffc978', '#8fd8d0'], lit: 0.2 });
      // gantry cranes
      an.beacons = [];
      for (const [x, s] of [[760, 1], [1180, -1], [1660, 1]]) {
        c.strokeStyle = '#070f15'; c.lineWidth = 4; c.beginPath(); c.moveTo(x - 22, 742); c.lineTo(x - 12, 590); c.moveTo(x + 22, 742); c.lineTo(x + 12, 590); c.moveTo(x - 110 * s, 590); c.lineTo(x + 150 * s, 578); c.stroke();
        c.lineWidth = 2; c.beginPath(); c.moveTo(x, 560); c.lineTo(x - 110 * s, 590); c.moveTo(x, 560); c.lineTo(x + 150 * s, 578); c.moveTo(x - 12, 590); c.lineTo(x, 560); c.lineTo(x + 12, 590); c.moveTo(x + 100 * s, 580); c.lineTo(x + 100 * s, 660); c.moveTo(x - 17, 660); c.lineTo(x + 17, 690); c.moveTo(x + 17, 660); c.lineTo(x - 17, 690); c.stroke();
        c.fillStyle = '#070f15'; c.fillRect(x + 100 * s - 9, 660, 18, 12);
        an.beacons.push([x, 558]);
      }
      // water
      c.fillStyle = grad(c, 0, 742, 0, H, [[0, '#0c222b'], [0.5, '#07151b'], [1, '#040a0e']]); c.fillRect(0, 742, W, H - 742);
      for (let i = 0; i < 520; i++) { const y = 746 + r() * r() * 330, x = r() * W, near = (y - 742) / 330; c.fillStyle = rgba('#9fd6d0', 0.03 + r() * 0.08); c.fillRect(x, y, 10 + near * 70 * r(), 1 + near * 1.5); }
      for (let i = 0; i < 90; i++) { const y = 746 + r() * 320, k = (y - 742) / 320; c.fillStyle = rgba('#e6f4ee', 0.05 + r() * 0.14 * (1 - k * 0.5)); c.fillRect(1470 + (r() - 0.5) * (50 + k * 200), y, 8 + r() * 40 * (0.3 + k), 1.5 + k * 1.5); }
      for (let i = 0; i < 60; i++) { const x = r() * W; c.fillStyle = rgba('#ffc978', 0.05 + r() * 0.1); c.fillRect(x, 744, 2, 14 + r() * 50); }
      c.fillStyle = 'rgba(159,214,208,0.12)'; c.fillRect(0, 741, W, 1.5);
    },
    function glassworks(c, an) {
      const r = AG.u.rng(23);
      c.fillStyle = grad(c, 0, 0, 0, H, [[0, '#070506'], [0.45, '#170d10'], [0.72, '#341a14'], [0.86, '#4a2414'], [1, '#1a0e0c']]); c.fillRect(0, 0, W, H);
      starField(c, r, 70, 300, '#ffd0a0');
      cloudBank(c, r, -100, 2000, 180, 240, 34, '#120a0d', 0.7, 260);
      cloudBank(c, r, -100, 2000, 470, 140, 22, '#1c0f10', 0.6, 240);
      cloudBank(c, r, -100, 2000, 560, 90, 16, '#ff7a2e', 0.06, 230);
      softBlob(c, 960, 800, 1200, 200, '#ff7a2e', 0.2);
      // cooling towers
      for (const [x, s] of [[250, 1.15], [520, 0.9], [1530, 1.05], [1760, 0.8]]) {
        const w = 120 * s, h = 250 * s, y = 800;
        const shape = k => { k.beginPath(); k.moveTo(x - w, y); k.quadraticCurveTo(x - w * 0.45, y - h * 0.6, x - w * 0.62, y - h); k.lineTo(x + w * 0.62, y - h); k.quadraticCurveTo(x + w * 0.45, y - h * 0.6, x + w, y); k.closePath(); };
        shape(c); c.fillStyle = grad(c, x - w, 0, x + w, 0, [[0, '#2a1612'], [0.3, '#150c0c'], [1, '#0c0708']]); c.fill();
        c.save(); shape(c); c.clip(); c.fillStyle = grad(c, 0, y - h, 0, y, [[0, 'rgba(0,0,0,0.3)'], [1, 'rgba(255,122,46,0.14)']]); c.fillRect(x - w, y - h, w * 2, h); c.restore();
        an.stacks.push([x, y - h - 4, 1.6 * s]);
      }
      // halls with skylights, and the thin stacks
      let x = -20;
      while (x < W + 20) {
        const bw = 120 + r() * 200, bh = 50 + r() * 90;
        c.fillStyle = mix('#0e090a', '#170e0e', r()); c.fillRect(x, 800 - bh, bw, bh + 10);
        for (let wx = x + 10; wx < x + bw - 22; wx += 26) if (r() < 0.55) { c.fillStyle = rgba('#ff8a3c', 0.25 + r() * 0.4); c.fillRect(wx, 800 - bh + 10, 16, 7); }
        if (r() < 0.7) { const sx = x + bw * r(), sh = 150 + r() * 190; c.fillStyle = '#0c0708'; poly(c, [sx - 8, 800, sx - 5, 800 - sh, sx + 5, 800 - sh, sx + 8, 800]); c.fill(); c.fillStyle = 'rgba(255,138,60,0.16)'; c.fillRect(sx - 6, 800 - sh, 2, sh); if (an.stacks.length < 9 && r() < 0.6) an.stacks.push([sx, 800 - sh - 2, 0.7]); }
        x += bw + r() * 30;
      }
      c.strokeStyle = '#0a0607'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, 716); c.lineTo(W, 716); c.moveTo(0, 728); c.lineTo(W, 728); c.stroke();
      for (let px = 40; px < W; px += 180) line(c, px, 716, px, 800, '#0a0607', 4);
      c.fillStyle = grad(c, 0, 780, 0, H, [[0, '#2a1410'], [0.3, '#140a0a'], [1, '#080506']]); c.fillRect(0, 800, W, H - 800);
      softBlob(c, 960, 810, 1100, 70, '#ff8a3c', 0.16);
    },
    function terraces(c, an) {
      const r = AG.u.rng(37);
      c.fillStyle = grad(c, 0, 0, 0, H, [[0, '#02050e'], [0.45, '#061426'], [0.75, '#0c2636'], [1, '#081820']]); c.fillRect(0, 0, W, H);
      starField(c, r, 460, 700, '#bfffe6');
      softBlob(c, 700, 260, 900, 200, '#3dffa0', 0.05); softBlob(c, 1300, 200, 700, 180, '#8a6cff', 0.05);
      c.fillStyle = '#e8f2ff'; c.beginPath(); c.arc(250, 170, 30, 0, TAU); c.fill(); c.fillStyle = '#03070f'; c.beginPath(); c.arc(264, 162, 28, 0, TAU); c.fill(); softBlob(c, 240, 172, 110, 110, '#bfd8ff', 0.1);
      // three ridges, snow on the faces that catch the light
      const peaks = (y, amp, col, snow, seed) => {
        const q = AG.u.rng(seed); const pts = []; let x = -40;
        while (x < W + 200) { const pw = 160 + q() * 260, ph = amp * (0.5 + q() * 0.8); pts.push([x, y], [x + pw * 0.5, y - ph], [x + pw, y]); x += pw * (0.6 + q() * 0.3); }
        c.fillStyle = col;
        for (let i = 0; i < pts.length; i += 3) { poly(c, [pts[i][0], y + 400, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], pts[i + 2][0], pts[i + 2][1], pts[i + 2][0], y + 400]); c.fill(); }
        c.fillStyle = snow;
        for (let i = 0; i < pts.length; i += 3) { const [ax, ay] = pts[i + 1], w = pts[i + 2][0] - pts[i][0], h = y - ay; poly(c, [ax, ay, ax - w * 0.2, ay + h * 0.4, ax - w * 0.1, ay + h * 0.36, ax - w * 0.04, ay + h * 0.5, ax + w * 0.03, ay + h * 0.3, ax + w * 0.08, ay + h * 0.2]); c.fill(); }
      };
      peaks(640, 250, '#0a1a2c', 'rgba(190,225,255,0.3)', 5);
      peaks(720, 190, '#081424', 'rgba(190,225,255,0.22)', 9);
      c.fillStyle = grad(c, 0, 560, 0, 760, [[0, 'rgba(12,38,54,0)'], [1, 'rgba(12,38,54,0.55)']]); c.fillRect(0, 560, W, 200);
      // the terraces climbing the right-hand slope
      c.fillStyle = '#07101c'; c.beginPath(); c.moveTo(W + 10, 500); c.quadraticCurveTo(1500, 610, 1100, 760); c.lineTo(600, 800); c.lineTo(W + 10, 800); c.closePath(); c.fill();
      for (let t = 0; t < 7; t++) {
        const y = 560 + t * 34, x0 = 1840 - t * 150 - r() * 40;
        c.fillStyle = 'rgba(190,225,255,0.16)'; c.fillRect(x0 - 20, y, W - x0 + 40, 2);
        for (let x = x0; x < W + 20; x += 20 + r() * 26) { const bh = 10 + r() * 22, bw = 12 + r() * 18; c.fillStyle = '#060d16'; c.fillRect(x, y - bh, bw, bh); c.fillStyle = 'rgba(214,236,255,0.4)'; c.fillRect(x, y - bh, bw, 1.6); if (r() < 0.6) { c.fillStyle = rgba(r() < 0.7 ? '#ffd28a' : '#9fe8d8', 0.4 + r() * 0.4); c.fillRect(x + 3 + r() * (bw - 8), y - bh + 4 + r() * (bh - 8), 2.4, 3); } }
      }
      c.fillStyle = grad(c, 0, 760, 0, H, [[0, '#0a1a26'], [0.4, '#06101a'], [1, '#04090f']]); c.fillRect(0, 790, W, H - 790);
      ridge(c, AG.u.rng(4), 790, 14, 60, '#07111b', H);
    },
    function ring(c, an) {
      const r = AG.u.rng(53);
      c.fillStyle = grad(c, 0, 0, 0, H, [[0, '#010206'], [0.6, '#04070f'], [1, '#080e1a']]); c.fillRect(0, 0, W, H);
      c.save(); c.translate(960, 420); c.rotate(-0.42); for (let i = 0; i < 26; i++) softBlob(c, (r() - 0.5) * 2200, (r() - 0.5) * 120, 240 + r() * 200, 70 + r() * 60, r() < 0.5 ? '#2c3a6a' : '#4a3a6a', 0.05);
      for (let i = 0; i < 500; i++) { const x = (r() - 0.5) * 2400, y = (r() - 0.5) * (r() * 260); c.globalAlpha = 0.1 + r() * 0.5; c.fillStyle = '#dfe8ff'; c.fillRect(x, y, 1.2, 1.2); }
      c.restore(); c.globalAlpha = 1;
      starField(c, r, 520, 900, '#ffe9c0');
      softBlob(c, 1570, 170, 90, 90, '#fff2d0', 0.5); softBlob(c, 1570, 170, 300, 300, '#ffd98a', 0.08);
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(1570, 170, 4, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,240,210,0.5)'; c.fillRect(1470, 169.3, 200, 1.4); c.fillRect(1569.3, 110, 1.4, 120);
      // the world below
      const px = 380, py = 1840, pr = 1180;
      c.save(); c.beginPath(); c.arc(px, py, pr, 0, TAU); c.clip();
      c.fillStyle = grad(c, 0, 640, 0, H, [[0, '#0e2038'], [0.4, '#091528'], [1, '#040a14']]); c.fillRect(0, 600, W, 500);
      for (let i = 0; i < 40; i++) softBlob(c, r() * 1500, 700 + r() * 380, 120 + r() * 220, 20 + r() * 30, '#6fa8d8', 0.05);
      for (let i = 0; i < 220; i++) { const a = -Math.PI / 2 + (r() - 0.5) * 1.1, d = pr - 30 - r() * r() * 380; c.fillStyle = rgba('#ffc978', 0.15 + r() * 0.5); c.fillRect(px + Math.cos(a) * d, py + Math.sin(a) * d, 1.6, 1.6); }
      softBlob(c, 1250, 760, 600, 300, '#000000', 0.55);
      c.restore();
      for (let i = 0; i < 6; i++) { c.strokeStyle = rgba('#7fc0ff', 0.2 - i * 0.03); c.lineWidth = 2 + i * 3; c.beginPath(); c.arc(px, py, pr + i * 2.5, -2.3, -0.7); c.stroke(); }
      // the ring itself, in pieces
      c.save(); c.translate(1080, 470); c.rotate(-0.2);
      const seg = (a0, a1, th, col) => { c.strokeStyle = col; c.lineWidth = th; c.beginPath(); c.ellipse(0, 0, 1040, 250, 0, a0, a1); c.stroke(); };
      let a = Math.PI * 1.02;
      while (a < TAU - 0.06) { const len = 0.05 + r() * 0.16, gap = r() < 0.35 ? 0.03 + r() * 0.07 : 0.006; seg(a, a + len, 13, '#141b28'); seg(a, a + len, 3, 'rgba(207,228,255,0.25)'); c.save(); c.translate(0, -5); seg(a, a + len, 1.2, 'rgba(255,255,255,0.35)'); c.restore(); a += len + gap; }
      for (let i = 0; i < 90; i++) { const q = Math.PI + r() * Math.PI, d = 1 + (r() - 0.5) * 0.08; c.fillStyle = rgba('#aab8cc', 0.2 + r() * 0.4); c.fillRect(Math.cos(q) * 1040 * d, Math.sin(q) * 250 * d, 1 + r() * 3, 1 + r() * 2); }
      for (let i = 0; i < 14; i++) { const q = Math.PI * 1.05 + r() * Math.PI * 0.9; c.fillStyle = rgba('#ffd98a', 0.7); c.fillRect(Math.cos(q) * 1040, Math.sin(q) * 250 - 1, 2, 2); }
      c.restore();
      c.fillStyle = grad(c, 0, 820, 0, H, [[0, 'rgba(4,7,14,0)'], [1, 'rgba(4,7,14,0.8)']]); c.fillRect(0, 820, W, 260);
    },
    function spire(c, an) {
      const r = AG.u.rng(71);
      c.fillStyle = grad(c, 0, 0, 0, H, [[0, '#05040a'], [0.4, '#110b1c'], [0.72, '#22142e'], [0.8, '#2a1830'], [1, '#0c0812']]); c.fillRect(0, 0, W, H);
      starField(c, r, 120, 380, '#e0d0ff');
      softBlob(c, 470, 210, 380, 240, '#8a7ab8', 0.22); softBlob(c, 470, 210, 90, 90, '#e8e0ff', 0.28);
      cloudBank(c, r, -100, 2000, 110, 160, 30, '#0b0814', 0.8, 280);
      cloudBank(c, r, 640, 2000, 250, 150, 22, '#0d0a18', 0.75, 260);
      cloudBank(c, r, -100, 360, 290, 120, 10, '#0d0a18', 0.75, 220);
      cloudBank(c, r, -100, 2000, 430, 110, 24, '#150f22', 0.6, 250);
      cloudBank(c, r, -100, 2000, 520, 80, 16, '#ffcf6a', 0.035, 240);
      softBlob(c, 960, 790, 1200, 170, '#ffcf6a', 0.12);
      farTowers(c, r, 790, { w: [26, 70], h: [60, 250], gap: 3, body: ['#0e0b18', '#151022'], win: ['#ffd98a', '#c9b0ff'], lit: 0.14 });
      // the Spire
      const sx = 960;
      const sp = k => poly(k, [sx - 52, 800, sx - 44, 600, sx - 30, 600, sx - 26, 440, sx - 14, 440, sx - 9, 300, sx - 3, 300, sx, 214, sx + 3, 300, sx + 9, 300, sx + 14, 440, sx + 26, 440, sx + 30, 600, sx + 44, 600, sx + 52, 800]);
      sp(c); c.fillStyle = grad(c, sx - 52, 0, sx + 52, 0, [[0, '#2a2038'], [0.4, '#140f20'], [1, '#0a0812']]); c.fill();
      for (const [y, w] of [[600, 50], [440, 32], [300, 16]]) { c.fillStyle = '#1c1628'; c.fillRect(sx - w, y - 5, w * 2, 8); c.fillStyle = rgba('#ffcf6a', 0.75); c.fillRect(sx - w, y - 1, w * 2, 1.6); }
      c.fillStyle = rgba('#ffcf6a', 0.5); c.fillRect(sx - 0.8, 226, 1.6, 570);
      for (let y = 320; y < 790; y += 12) { const w = y < 440 ? 7 : y < 600 ? 22 : 38; for (let x = sx - w; x < sx + w; x += 7) if (r() < 0.3) { c.fillStyle = rgba('#ffe9b8', 0.3 + r() * 0.5); c.fillRect(x, y, 2.4, 4); } }
      an.beacon = [sx, 212];
      an.lights = [[230, 800], [640, 800], [1290, 800], [1700, 800]];
      c.fillStyle = grad(c, 0, 780, 0, H, [[0, '#1c1226'], [0.3, '#0e0a16'], [1, '#07050c']]); c.fillRect(0, 800, W, H - 800);
      softBlob(c, 960, 806, 1100, 60, '#ffcf6a', 0.14);
    }
  ];

  const ART = [];
  function art(i) {
    if (ART[i]) return ART[i];
    const an = { stacks: [] }, o = CITY[i];
    const back = cv(W, H), bc = back.getContext('2d'); bc.lineJoin = 'round'; bc.lineCap = 'round';
    BACK[i](bc, an);
    // a darker band where the fighting happens, so shots and ships read against it
    bc.fillStyle = grad(bc, 0, 0, 0, H, [[0, 'rgba(2,3,6,0.34)'], [0.5, 'rgba(2,3,6,0.12)'], [0.8, 'rgba(2,3,6,0.3)'], [1, 'rgba(2,3,6,0.5)']]); bc.fillRect(0, 0, W, H);
    const blds = genCity(AG.u.rng(900 + i * 17), o);
    const lit = cv(W, CITY_H), dark = cv(W, CITY_H);
    const lc = lit.getContext('2d'), dc = dark.getContext('2d'); lc.lineCap = dc.lineCap = 'round';
    paintCity(lc, blds, o, true); paintCity(dc, blds, o, false);
    const blocks = [];
    for (const b of blds) { const x0 = Math.max(0, b.x - 4), x1 = Math.min(W, b.x + b.w + 4); if (x1 - x0 > 20) blocks.push({ x: x0, w: x1 - x0 }); }
    const r = AG.u.rng(500 + i);
    an.clouds = [0, 1, 2].map(k => { const s = cv(640, 200), x = s.getContext('2d'); const col = ['#0b1a23', '#1a0f10', '#0a1826', '#0a0e18', '#120c1c'][i]; for (let q = 0; q < 14; q++) softBlob(x, 320 + (r() - 0.5) * 420, 100 + (r() - 0.5) * 70, 90 + r() * 110, 26 + r() * 34, col, 0.34); return s; });
    if (i === 2) an.curtains = [0, 1, 2].map(k => {
      const s = cv(520, 460), x = s.getContext('2d'), q = AG.u.rng(80 + k);
      for (let ray = 0; ray < 80; ray++) { const rx = q() * 520, rw = 6 + q() * 26, top = 40 + Math.sin(rx * 0.012 + k) * 36 + q() * 50, len = 220 + q() * 190; const g = x.createLinearGradient(0, top, 0, top + len); g.addColorStop(0, 'rgba(160,110,255,0)'); g.addColorStop(0.25, 'rgba(120,150,255,0.07)'); g.addColorStop(0.7, 'rgba(70,255,170,0.12)'); g.addColorStop(1, 'rgba(70,255,170,0)'); x.fillStyle = g; x.fillRect(rx, top, rw, len); }
      x.globalCompositeOperation = 'destination-in'; const m = x.createLinearGradient(0, 0, 520, 0); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(0.25, '#000'); m.addColorStop(0.75, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = m; x.fillRect(0, 0, 520, 460);
      return s;
    });
    if (i === 3) an.hulks = [0, 1, 2].map(k => sprite(260, 160, x => {
      const q = AG.u.rng(120 + k), pts = []; const n = 7 + k; for (let j = 0; j < n; j++) { const a = j / n * TAU, d = 0.55 + q() * 0.45; pts.push(Math.cos(a) * 110 * d, Math.sin(a) * 52 * d); }
      solid(x, w => poly(w, pts), '#232c3a', '#080b12', -52, 52, 'rgba(207,228,255,0.16)', 1.5);
      x.save(); poly(x, pts); x.clip(); x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 1.5; for (let j = -5; j <= 5; j++) { x.beginPath(); x.moveTo(j * 24, -60); x.lineTo(j * 24 + 16, 60); x.stroke(); } for (let j = 0; j < 5; j++) { x.fillStyle = 'rgba(0,0,0,0.6)'; x.beginPath(); x.arc((q() - 0.5) * 150, (q() - 0.5) * 60, 4 + q() * 9, 0, TAU); x.fill(); } x.restore();
      for (let j = 0; j < 3; j++) x.fillRect((q() - 0.5) * 120, (q() - 0.5) * 50, 2, 2);
    }));
    if (i === 4) an.bolts = [0, 1].map(k => sprite(260, 460, x => {
      const q = AG.u.rng(150 + k); x.strokeStyle = 'rgba(230,220,255,0.9)'; x.lineWidth = 2.4; x.beginPath(); let px = (q() - 0.5) * 60, py = -220; x.moveTo(px, py);
      while (py < 200) { px += (q() - 0.5) * 64; py += 26 + q() * 30; x.lineTo(px, py); if (q() < 0.25) { x.moveTo(px, py); x.lineTo(px + (q() - 0.5) * 90, py + 40 + q() * 40); x.moveTo(px, py); } }
      x.stroke(); x.strokeStyle = 'rgba(200,180,255,0.25)'; x.lineWidth = 9; x.stroke();
    }));
    ART[i] = { back, lit, dark, blocks, an, accent: SECTORS[i].accent };
    return ART[i];
  }


  /* ================= the game ================= */
  class Pool {
    constructor() { this.a = []; this.n = 0; }
    add() { let o = this.a[this.n]; if (!o) o = this.a[this.n] = {}; this.n++; return o; }
    kill(i) { const a = this.a, l = --this.n, o = a[i]; a[i] = a[l]; a[l] = o; }
    clear() { this.n = 0; }
  }
  const FIRE = ['#ffffff', '#ffe9a8', '#ffb45c', '#ff7a2e'];

  function create() {
    const S = sprites();
    const save = loadSave();
    const persist = () => { if (AG.demo) return; try { AG.store.set('lumen', save); } catch (e) { /* play on without saving */ } };
    const banner = new AG.Banner(), pops = new AG.Popups();
    const demoUp = { pulse: 2, twin: 2, spread: 2, needle: 2, rail: 1, lance: 2, drone: randi(0, 2), plate: randi(0, 2), repair: 1, rack: 1, hull: 0, ship: 0 };
    /* the ship's fit grows with the sectors held: new gun lines, thicker plate, a stronger lance */
    const up = {};
    function outfit(announce) {
      const r = save.reached, w = save.won;
      const next = AG.demo ? demoUp : {
        pulse: 1 + (r >= 3 ? 1 : 0) + (w ? 1 : 0), twin: r >= 1 ? 1 + (r >= 4 ? 1 : 0) : 0, spread: r >= 2 ? 1 + (w ? 1 : 0) : 0, needle: r >= 3 ? 1 : 0, rail: r >= 4 ? 1 : 0,
        lance: 1 + (r >= 2 ? 1 : 0) + (r >= 5 ? 1 : 0), drone: 0, plate: r >= 5 ? 2 : r >= 2 ? 1 : 0, repair: r >= 1 ? 1 : 0, rack: r >= 3 ? 1 : 0, hull: w ? 1 : 0, ship: 0
      };
      for (const k in next) { if (announce && GUNS[k] && !up[k] && next[k]) call(GUNS[k].name + ' LINE UNLOCKED', 'Change gun line with Y', GUNS[k].color); up[k] = next[k]; }
    }
    outfit(false);

    const g = {
      score: 0, over: false, time: 0, mode: 'campaign', sector: 0, wave: 0, night: 0, diff: AG.demo ? 1 : save.diff,
      phase: 'idle', phaseT: 0, screen: null, scr: { sel: 0, t: 0, latch: true, rep: 0 },
      lives: 3, bombs: 1, chain: 0, chainT: 0, bank: 0, earned: 0, sectorScore0: 0, sectorSal: 0, barLost: 0, lights: 0, lightsMax: 1,
      en: [], boss: null, bars: [], courier: null, courierT: 12, fireT: 2, diveT: 5, leechT: 0, cinderT: 0, wreckT: 0, spec: null,
      F: { pat: 'march', ax: CX, ay: 176, dir: 1, drop: 0, speed: 40, t: 0, total: 0, alive: 0, minX: 0, maxX: W, lowY: 0, shapes: null, si: 0, sj: 0, mk: 0, mt: 0, spin: 0.5, split: 0, hubs: 1, hold: 5.5, entered: false, enterT: 0 },
      call: { t: 9, name: '', sub: '', color: '#fff', id: '' }, card: { t: 9, kind: '' }, gunCall: 9,
      flareFx: 0, dark: 0, wind: 0, windT: 0, lanceFx: { t: 9, x: 0, w: 0, top: 0 }, results: null, kills: 0, warn: 0, breachT: 0, lightning: 0, lightX: 0, nextLife: 20000,
      stats: { shots: 0, bossTime: 0 },
      debug: { god: false, err: null, frozen: false, auto: false }
    };
    const F = g.F;
    const p = g.p = {
      x: CX, vx: 0, alive: true, respawn: 0, inv: 2, cool: 0, hull: 2, hullMax: 2, aegis: false, recoil: 0, charge: 0, charging: false, lanceCool: 0,
      gun: AG.demo ? pick(['pulse', 'twin', 'spread', 'needle']) : save.gun, surge: 0, prism: 0, stasis: 0, echo: 0, hitT: 0, smokeT: 0, droneCool: 0, zapT: 0, d1: CX - 80, d2: CX + 80, flame: 0
    };
    const D = () => DIFFS[g.diff];
    let A = art(0), cityCv = cv(W, CITY_H), cityCx = cityCv.getContext('2d');

    /* ---------- pools ---------- */
    const shots = new Pool(), bolts = new Pool(), PT = new Pool(), beams = new Pool(), caps = new Pool(), links = new Pool(), rails = new Pool(), marks = new Pool();
    const PMAX = 620;

    /* ---------- particles ---------- */
    function spark(x, y, col, n, speed, life, grav) {
      for (let i = 0; i < n && PT.n < PMAX; i++) {
        const a = rand(TAU), s = speed * rand(0.25, 1), q = PT.add();
        q.k = 0; q.x = x; q.y = y; q.vx = Math.cos(a) * s; q.vy = Math.sin(a) * s; q.t = 0; q.life = life * rand(0.5, 1); q.size = rand(1.5, 3.2); q.col = col; q.g = grav === undefined ? 300 : grav; q.drag = 2;
      }
    }
    function glow(x, y, col, size, life, vx, vy, grow) {
      if (PT.n >= PMAX) return;
      const q = PT.add(); q.k = 1; q.x = x; q.y = y; q.vx = vx || 0; q.vy = vy || 0; q.t = 0; q.life = life; q.size = size; q.grow = grow || 0; q.img = S.blob(col); q.g = 0; q.drag = 2.5;
    }
    function light(x, y, col, size, life) {
      if (PT.n >= PMAX) return;
      const q = PT.add(); q.k = 5; q.x = x; q.y = y; q.vx = 0; q.vy = 0; q.t = 0; q.life = life; q.size = size; q.grow = 0; q.img = S.soft(col); q.g = 0; q.drag = 0;
    }
    function smoke(x, y, n, size, up2) {
      for (let i = 0; i < n && PT.n < PMAX; i++) {
        const q = PT.add(); q.k = 2; q.x = x + rand(-size, size) * 0.4; q.y = y + rand(-size, size) * 0.4; q.vx = rand(-40, 40); q.vy = rand(-70, -20) - (up2 || 0); q.t = 0; q.life = rand(0.7, 1.4); q.size = size * rand(0.7, 1.3); q.grow = size * 1.2; q.img = S.smoke[randi(0, 2)]; q.g = -20; q.drag = 1.2; q.rot = rand(TAU);
      }
    }
    function shards(x, y, n, speed) {
      for (let i = 0; i < n && PT.n < PMAX; i++) {
        const a = rand(TAU), s = speed * rand(0.3, 1), q = PT.add();
        q.k = 3; q.x = x; q.y = y; q.vx = Math.cos(a) * s; q.vy = Math.sin(a) * s - 80; q.t = 0; q.life = rand(0.6, 1.2); q.size = rand(0.7, 1.4); q.img = S.shard[randi(0, 3)]; q.g = 620; q.drag = 0.6; q.rot = rand(TAU); q.vr = rand(-9, 9);
      }
    }
    function ring(x, y, col, r, life, lw) {
      if (PT.n >= PMAX) return;
      const q = PT.add(); q.k = 4; q.x = x; q.y = y; q.vx = 0; q.vy = 0; q.t = 0; q.life = life || 0.4; q.size = lw || 4; q.r1 = r; q.col = col; q.g = 0; q.drag = 0;
    }
    /* an explosion in layers: a flash, a fireball that cools, sparks, plate shards, smoke, a shock ring, light on the scene */
    function boom(x, y, sz, col) {
      const n = Math.round(4 + sz * 4);
      glow(x, y, '#ffffff', 46 * sz, 0.14, 0, 0, 120 * sz);
      for (let i = 0; i < n; i++) { const a = rand(TAU), d = rand(60, 190) * sz; glow(x + Math.cos(a) * 6 * sz, y + Math.sin(a) * 6 * sz, FIRE[i % 4], rand(16, 30) * sz, rand(0.28, 0.5), Math.cos(a) * d, Math.sin(a) * d, 30 * sz); }
      glow(x, y, col, 34 * sz, 0.4, 0, 0, 60 * sz);
      spark(x, y, col, Math.round(6 + sz * 7), 420 + sz * 160, 0.6);
      spark(x, y, '#ffe9a8', Math.round(4 + sz * 4), 300 + sz * 120, 0.45);
      shards(x, y, Math.round(2 + sz * 2.5), 260 + sz * 80);
      smoke(x, y, Math.round(1 + sz * 1.6), 22 * sz);
      ring(x, y, col, 54 * sz, 0.32, 3 + sz);
      light(x, y, col, 130 * sz, 0.24);
    }
    function updateParticles(dt) {
      const a = PT.a;
      for (let i = PT.n - 1; i >= 0; i--) {
        const q = a[i]; q.t += dt;
        if (q.t >= q.life) { PT.kill(i); continue; }
        const d = Math.exp(-q.drag * dt); q.vx *= d; q.vy = q.vy * d + q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt;
        if (q.k === 3) q.rot += q.vr * dt;
      }
    }
    function drawParticles(c, under) {
      const a = PT.a, n = PT.n;
      if (!n) return;
      if (under) {
        for (let i = 0; i < n; i++) {
          const q = a[i];
          if (q.k === 2) { const k = q.t / q.life, s = q.size + q.grow * k; c.globalAlpha = (1 - k) * 0.55; c.drawImage(q.img, q.x - s, q.y - s, s * 2, s * 2); }
        }
        c.globalAlpha = 1; return;
      }
      for (let i = 0; i < n; i++) {
        const q = a[i];
        if (q.k !== 3) continue;
        const k = 1 - q.t / q.life, cs = Math.cos(q.rot) * q.size, sn = Math.sin(q.rot) * q.size;
        c.globalAlpha = Math.min(1, k * 3);
        c.save(); c.transform(cs, sn, -sn, cs, q.x, q.y); c.drawImage(q.img, -10, -10); c.restore();
      }
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const q = a[i], k = 1 - q.t / q.life;
        if (q.k === 1) { const s = q.size + q.grow * (1 - k); c.globalAlpha = k * k; c.drawImage(q.img, q.x - s, q.y - s, s * 2, s * 2); }
        else if (q.k === 5) { c.globalAlpha = k * 0.5; c.drawImage(q.img, q.x - q.size, q.y - q.size, q.size * 2, q.size * 2); }
        else if (q.k === 0) { c.globalAlpha = k; c.strokeStyle = q.col; c.lineWidth = q.size * k + 0.4; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * 0.04, q.y - q.vy * 0.04); c.stroke(); }
        else if (q.k === 4) { const e = 1 - k * k; c.globalAlpha = k; c.strokeStyle = q.col; c.lineWidth = q.size * k + 0.6; c.beginPath(); c.arc(q.x, q.y, q.r1 * (0.2 + 0.8 * e), 0, TAU); c.stroke(); }
      }
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    }

    /* ---------- sound helpers ---------- */
    const pan = x => clamp((x / W) * 1.6 - 0.8, -1, 1);
    const tone = o => AG.audio.tone(o);
    function call(name, sub, color, id) { g.call.t = 0; g.call.name = name; g.call.sub = sub || ''; g.call.color = color || '#fff'; g.call.id = id || ''; }

    /* ---------- the district's lights ---------- */
    function setArt(i) {
      A = art(i);
      cityCx.clearRect(0, 0, W, CITY_H); cityCx.drawImage(A.lit, 0, 0);
      for (const b of A.blocks) { b.on = true; b.hp = 2; }
      g.lights = g.lightsMax = A.blocks.length;
    }
    function darken(b) {
      if (!b || !b.on) return;
      b.on = false; g.lights--;
      cityCx.clearRect(b.x, 0, b.w, CITY_H); cityCx.drawImage(A.dark, b.x, 0, b.w, CITY_H, b.x, 0, b.w, CITY_H);
    }
    function cityHit(x, hard) {
      let best = null, bd = 1e9;
      for (const b of A.blocks) { if (!b.on) continue; const d = Math.abs(b.x + b.w / 2 - x); if (d < bd) { bd = d; best = b; } }
      if (!best || bd > 260) return;
      best.hp -= hard ? 2 : 1;
      if (best.hp <= 0) { darken(best); spark(best.x + best.w / 2, H - 90, '#ffd27a', 8, 220, 0.5); smoke(best.x + best.w / 2, H - 80, 2, 26, 30); }
    }

    /* ---------- bulwarks: a grid of cells over a painted plate; the plate is cut and scorched as cells go ---------- */
    function buildBars() {
      g.bars = [];
      const grade = up.plate, maxHp = 1 + grade;
      for (let i = 0; i < BARS; i++) {
        const cxm = W * (i + 1) / (BARS + 1);
        const canvas = cv(BAR_W + BPAD * 2, BAR_H + BPAD * 2), x = canvas.getContext('2d');
        const b = { x0: cxm - BAR_W / 2, y0: BAR_Y, cells: new Uint8Array(BC * BR), cv: canvas, cx: x, total: 0, alive: 0, lost: false, flash: 0, maxHp, grade };
        for (let r = 0; r < BR; r++) for (let k = 0; k < BC; k++) if (inShape(k, r)) {
          b.cells[r * BC + k] = maxHp; b.total++;
          x.drawImage(S.plate[grade], k * CS, r * CS, CS, CS, BPAD + k * CS, BPAD + r * CS, CS, CS);
        }
        b.alive = b.total;
        // a bevel along the cut corners
        x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(255,255,255,0.16)'; x.fillRect(BPAD, BPAD, BAR_W, 2); x.globalCompositeOperation = 'source-over';
        g.bars.push(b);
      }
    }
    function cellGone(b, k, r, quiet) {
      const x = b.cx, px = BPAD + k * CS + CS / 2, py = BPAD + r * CS + CS / 2;
      x.globalCompositeOperation = 'destination-out';
      x.beginPath(); x.arc(px + rand(-1.5, 1.5), py + rand(-1.5, 1.5), CS * 0.74, 0, TAU); x.fill();
      x.fillRect(px - CS / 2, py - CS / 2, CS, CS);
      x.globalCompositeOperation = 'source-atop';
      x.drawImage(S.scorch, px - 22, py - 22);
      x.globalCompositeOperation = 'source-over';
      b.alive--;
      if (!b.lost && b.alive < b.total * 0.12) {
        b.lost = true; g.barLost++;
        if (!quiet) { const wx = b.x0 + BAR_W / 2; boom(wx, b.y0 + BAR_H / 2, 2.2, '#5fe0d0'); call('BULWARK LOST', '', C.warn); sfx.bigBoom(); fx.shake(0.4); AG.input.rumble(0.7, 0.5, 260); }
      }
    }
    function cellHurt(b, k, r, dmg) {
      const i = r * BC + k, hp = b.cells[i];
      if (!hp) return false;
      if (hp <= dmg) { b.cells[i] = 0; cellGone(b, k, r); }
      else { b.cells[i] = hp - dmg; b.cx.globalCompositeOperation = 'source-atop'; b.cx.drawImage(S.dent, BPAD + k * CS - 2 + rand(-2, 2), BPAD + r * CS - 2 + rand(-2, 2)); b.cx.globalCompositeOperation = 'source-over'; }
      b.flash = 1;
      return true;
    }
    function barAt(x) { for (const b of g.bars) if (x >= b.x0 && x < b.x0 + BAR_W) return b; return null; }
    /* a shot arriving at x,y: chew the cell and some neighbours; true if it struck plate */
    function barHit(x, y, blast, dmg) {
      if (y < BAR_Y || y >= BAR_Y + BAR_H) return false;
      const b = barAt(x); if (!b) return false;
      const k = Math.floor((x - b.x0) / CS), r = Math.floor((y - b.y0) / CS);
      if (!b.cells[r * BC + k]) return false;
      cellHurt(b, k, r, dmg || 1);
      if (blast) for (let rr = r - 1; rr <= r + 1; rr++) for (let kk = k - 1; kk <= k + 1; kk++) {
        if (rr < 0 || rr >= BR || kk < 0 || kk >= BC || (rr === r && kk === k)) continue;
        if (Math.random() < blast) cellHurt(b, kk, rr, 1);
      }
      spark(x, y, '#ffd9a0', 5, 240, 0.35); spark(x, y, '#9fb4c8', 3, 160, 0.4); if (chance(0.5)) shards(x, y, 1, 160);
      return true;
    }
    function barCrater(x, y, rad, dmg) {
      for (const b of g.bars) {
        if (x < b.x0 - rad || x > b.x0 + BAR_W + rad) continue;
        for (let r = 0; r < BR; r++) for (let k = 0; k < BC; k++) {
          if (!b.cells[r * BC + k]) continue;
          const dx = b.x0 + k * CS + CS / 2 - x, dy = b.y0 + r * CS + CS / 2 - y;
          if (dx * dx + dy * dy < rad * rad) cellHurt(b, k, r, dmg || 3);
        }
      }
    }
    /* the first plate a beam meets coming down column x: its y, or GROUND_Y if the column is open */
    function plateTop(x) {
      const b = barAt(x); if (!b) return GROUND_Y;
      const k = Math.floor((x - b.x0) / CS);
      for (let r = 0; r < BR; r++) if (b.cells[r * BC + k]) return b.y0 + r * CS;
      return GROUND_Y;
    }
    function beamBurn(x, halfW) {
      const b = barAt(x); if (!b) return;
      for (let k = Math.floor((x - halfW - b.x0) / CS); k <= Math.floor((x + halfW - b.x0) / CS); k++) {
        if (k < 0 || k >= BC) continue;
        for (let r = 0; r < BR; r++) if (b.cells[r * BC + k]) { cellHurt(b, k, r, 1); spark(b.x0 + k * CS + 6, b.y0 + r * CS, '#ffd9a0', 2, 200, 0.3); break; }
      }
    }
    function mendBars(frac) {
      let n = 0;
      for (const b of g.bars) {
        for (let r = 0; r < BR; r++) for (let k = 0; k < BC; k++) {
          const i = r * BC + k;
          if (!inShape(k, r) || (b.cells[i] >= b.maxHp) || Math.random() > frac) continue;
          if (!b.cells[i]) b.alive++;
          b.cells[i] = b.maxHp; n++;
          b.cx.drawImage(S.plate[b.grade], k * CS, r * CS, CS, CS, BPAD + k * CS, BPAD + r * CS, CS, CS);
        }
        if (b.lost && b.alive > b.total * 0.3) b.lost = false;
        b.flash = 1;
      }
      return n;
    }
    function solidOver(x) { return plateTop(x) < GROUND_Y; }

    /* ---------- scoring ---------- */
    const mult = () => 1 + Math.min(4, Math.floor(g.chain / 5));
    function addScore(n, x, y, col, big) {
      const m = mult(), v = Math.round(n * m * D().score);
      g.score += v;
      if (x !== undefined && (big || n >= 30 || m > 2)) pops.add(x, y, v, col || '#fff', big ? 44 : m > 1 ? 34 : 28);
      if (g.score >= g.nextLife) {
        g.nextLife += 40000; g.lives++;
        sfx.extra(); call('EXTRA SHIP', '', C.good);
      }
    }
    function addSalvage(n) { const v = n * D().sal; g.bank += v; g.sectorSal += v; g.earned += v; }
    function commit() { if (AG.demo) return; const v = Math.floor(g.bank); if (v > 0) { save.salvage += v; g.bank -= v; } persist(); }

    /* ---------- the Host's shots ---------- */
    const bspeed = () => Math.min(640, (300 + 24 * g.tier) * D().speed);
    function bolt(type, x, y, vx, vy) {
      if (bolts.n >= 150) return null;
      const b = bolts.add();
      b.type = type; b.x = x; b.y = y; b.py = y; b.x0 = x; b.vx = vx; b.vy = vy; b.t = 0; b.ph = rand(TAU); b.hp = 1; b.tx = 0; b.g = 0; b.dead = false;
      b.r = type === 'bomb' ? 14 : type === 'shard' ? 12 : type === 'ember' ? 6 : 8; b.wob = type === 'wave' ? 26 : 0; b.img = S.bolt[type];
      b.small = type === 'seed' || type === 'wave' || type === 'ember' || type === 'reflect';
      return b;
    }
    function aimed(type, x, y, speedMul, off) {
      const a = Math.atan2(PLAYER_Y - y, p.x - x) + (off || 0), v = bspeed() * speedMul;
      return bolt(type, x, y, Math.cos(a) * v, Math.max(120, Math.sin(a) * v));
    }
    function fan(x, y, n, spread, speedMul, aim, type) {
      const base = aim ? clamp(Math.atan2(PLAYER_Y - y, p.x - x), 0.5, Math.PI - 0.5) : Math.PI / 2, v = bspeed() * speedMul;
      for (let i = 0; i < n; i++) { const a = base + (i - (n - 1) / 2) * spread; bolt(type || 'seed', x, y, Math.cos(a) * v, Math.sin(a) * v); }
    }
    function lob(x, y, tx) {
      const b = bolt('bomb', x, y, 0, 0); if (!b) return;
      const T = 1.75 / Math.sqrt(D().speed), gr = 700, ty = PLAYER_Y - 8;
      b.vx = (tx - x) / T; b.vy = (ty - y - 0.5 * gr * T * T) / T; b.g = gr; b.tx = tx; b.hp = 1.2;
      tone({ type: 'triangle', f: 240, f2: 90, dur: 0.22, vol: 0.14, pan: pan(x) });
    }
    function beam(src, isBoss, ox, oy, tele, dur, w, follow) {
      if (beams.n >= 12) return null;
      const q = beams.add();
      q.src = src; q.isBoss = isBoss; q.ox = ox; q.oy = oy; q.x = (src ? src.x : 0) + ox; q.y0 = (src ? src.y : 110) + oy; q.t = 0; q.tele = tele; q.dur = dur; q.w = w; q.follow = follow; q.fired = false; q.tick = 0; q.end = GROUND_Y; q.dead = false;
      tone({ type: 'sawtooth', f: 180, f2: 900, dur: tele, vol: 0.05, pan: pan(q.x) });
      return q;
    }
    function mark(kind, x, y, life, w, dir) {
      if (marks.n >= 40) return null;
      const m = marks.add(); m.kind = kind; m.x = x; m.y = y; m.t = 0; m.life = life; m.w = w || 60; m.dir = dir || 1; m.fn = null;
      return m;
    }

    /* ---------- the formation ---------- */
    function hpOf(kind) { const K = KINDS[kind]; return K.hp < 1.6 ? K.hp : K.hp * D().hp * (1 + 0.09 * g.tier); }
    function mk(kind) {
      const K = KINDS[kind], hp = hpOf(kind);
      const e = {
        kind, K, x: 0, y: -120, vx: 0, vy: 0, hp, hp0: hp, r: K.r, mode: 'free', form: false, alive: true, hitT: 0, t: rand(2, 5), st: 0, ct: 0, ph: rand(TAU),
        ward: 0, sh: 0, shMax: 0, shT: 0, cloak: 0, tx: 0, ty: 0, sx: 0, sy: 0, col: 0, row: 0, a: 0, ring: 0, hub: 0, dirR: 1, idx: 0, delay: 0, x0: 0, y0: 0,
        parent: null, dt: 0, shots: 0, dir: 1, kids: 0, tgt: null, bx: 0, beam: null, rot: 0, vr: 0, glow: 0
      };
      if (kind === 'brood') { e.sh = e.shMax = 4 * D().hp * (1 + 0.09 * g.tier); e.t = rand(3, 5); }
      g.en.push(e);
      return e;
    }
    function shapePts(name, n) {
      const P = [];
      if (name === 'block') {
        const cols = Math.min(13, Math.max(6, Math.ceil(Math.sqrt(n * 2.6)))), rws = Math.ceil(n / cols);
        for (let i = 0; i < n; i++) { const r = Math.floor(i / cols), inRow = r === rws - 1 ? n - r * cols : cols, k = i - r * cols; P.push([(k - (inRow - 1) / 2) * SPX, r * SPY]); }
      } else if (name === 'vee') {
        const arms = Math.ceil(n / 4), dx = Math.min(74, 640 / arms), dy = Math.min(38, 230 / arms);
        for (let i = 0; i < n; i++) { const side = i % 2 ? 1 : -1, layer = (i >> 1) & 1, k = i >> 2; P.push([side * (40 + k * dx), 300 - k * dy - layer * 68]); }
      } else if (name === 'ring') {
        const a1 = Math.round(n * 0.4), b1 = Math.round(n * 0.22), b2 = Math.round(n * 0.33);
        const caps2 = n <= 14 ? [n] : n <= 34 ? [a1, n - a1] : [b1, b2, n - b1 - b2], rad = caps2.length === 1 ? [230] : caps2.length === 2 ? [190, 330] : [150, 270, 390];
        caps2.forEach((cn, ri) => { for (let j = 0; j < cn; j++) { const a = j / cn * TAU + ri * 0.3; P.push([Math.cos(a) * rad[ri], 170 + Math.sin(a) * rad[ri] * 0.42]); } });
      } else if (name === 'diamond') {
        const R = n > 30 ? 7 : 5, mid = (R - 1) / 2, wts = []; let wsum = 0, left = n;
        for (let j = 0; j < R; j++) { const w = 1 - Math.abs(j - mid) / (mid + 0.6); wts.push(w); wsum += w; }
        for (let j = 0; j < R; j++) { const cnt = j === R - 1 ? left : Math.min(left, Math.max(1, Math.round(n * wts[j] / wsum))); left -= cnt; for (let k = 0; k < cnt; k++) P.push([(k - (cnt - 1) / 2) * SPX * 0.92, j * (R > 5 ? 54 : 72)]); }
      } else if (name === 'pillars') {
        const k = n > 26 ? 5 : 4;
        for (let i = 0; i < n; i++) { const pi = i % k, j = Math.floor(i / k); P.push([(pi - (k - 1) / 2) * 300 + ((j % 2) - 0.5) * 86, Math.floor(j / 2) * 70]); }
      } else if (name === 'arc') {
        const radii = n > 26 ? [520, 430, 340] : [500, 400], tot = radii.reduce((a, b) => a + b, 0); let left = n;
        radii.forEach((R, ri) => { const cnt = ri === radii.length - 1 ? left : Math.round(n * R / tot); left -= cnt; for (let j = 0; j < cnt; j++) { const a = -2.6 + (cnt > 1 ? j / (cnt - 1) : 0.5) * 2.06; P.push([Math.cos(a) * R * 1.15, 545 + Math.sin(a) * R]); } });
      } else {
        const m = Math.ceil(n / 2);
        for (let i = 0; i < n; i++) { const d = i % 2, k = i >> 1, t = m > 1 ? k / (m - 1) - 0.5 : 0; P.push([t * 1180 + (d ? 22 : -22), 150 + (d ? 1 : -1) * t * 290]); }
      }
      while (P.length < n) P.push([0, 150]);
      return P;
    }
    function slotPos(e) {
      const t = F.t;
      switch (F.pat) {
        case 'wheel': { const a = e.a + t * F.spin * e.dirR; e.tx = F.ax + e.hub + Math.cos(a) * e.ring; e.ty = F.ay + Math.sin(a) * e.ring * 0.62; break; }
        case 'eight': {
          if (e.ring < 0) { e.tx = F.ax; e.ty = F.ay - 178; break; }
          const s = e.a + t * F.spin * e.dirR, big = e.ring === 0;
          e.tx = F.ax + Math.sin(s) * (big ? 610 : 350); e.ty = F.ay + Math.sin(s * 2) * (big ? 150 : 78); break;
        }
        case 'morph': { const a = F.shapes[F.si][e.idx], b = F.shapes[F.sj][e.idx], k = smooth(F.mk); e.tx = F.ax + lerp(a[0], b[0], k); e.ty = F.ay + lerp(a[1], b[1], k); break; }
        default: {
          let x = e.sx, y = e.sy;
          if (F.split && x) x += Math.sign(x) * (0.5 - 0.5 * Math.cos(t * 0.7)) * 120;
          if (F.pat === 'sway') x += (e.row % 2 ? 1 : -1) * Math.sin(t * 0.8) * 160;
          else if (F.pat === 'chevron') y += Math.abs(e.sx) / SPX * Math.sin(t * 0.9) * 15;
          else if (F.pat === 'piston') y += Math.sin(t * 1.25 + e.col * 0.8) * 36;
          e.tx = F.ax + x; e.ty = F.ay + y;
        }
      }
    }
    function buildWave(spec) {
      g.en.length = 0; g.spec = spec;
      const pat = spec.pat, rows = spec.rows, list = [];
      F.pat = pat; F.ax = CX; F.dir = chance(0.5) ? 1 : -1; F.drop = 0; F.t = 0; F.si = 0; F.sj = 0; F.mk = 0; F.mt = 0; F.split = spec.split || 0; F.hubs = spec.hubs || 1; F.shapes = null;
      F.speed = (38 + g.tier * 5) * D().speed; F.sink = (3.2 + g.tier * 0.5) * D().speed; F.hold = spec.fast ? 3.6 : 5.5; F.minX = 0; F.maxX = W;
      const each = (s, fn) => { for (let j = 0; j < s.length; j++) { const kind = LETTER[s[j]]; if (kind) { const e = mk(kind); fn(e, j); list.push(e); } } };
      if (pat === 'wheel') {
        const radii = []; let multi = 0;
        for (const s of rows) radii.push(s.length === 1 ? 0 : 104 + 86 * multi++);
        F.spin = 0.4 + g.tier * 0.02; F.ay = 166 + radii[radii.length - 1] * 0.62;
        for (let h = 0; h < F.hubs; h++) rows.forEach((s, ri) => each(s, (e, j) => { e.ring = radii[ri]; e.a = j / s.length * TAU + ri * 0.4; e.hub = F.hubs === 1 ? 0 : (h ? 1 : -1) * 345; e.dirR = ri % 2 ? -1 : 1; }));
      } else if (pat === 'eight') {
        F.spin = 0.3 + g.tier * 0.012; F.ay = 340;
        rows.forEach((s, ri) => each(s, (e, j) => { e.ring = s.length === 1 ? -1 : ri; e.a = j / s.length * TAU; e.dirR = ri % 2 ? -1 : 1; }));
      } else if (pat === 'morph') {
        F.ay = 156;
        rows.forEach(s => each(s, () => {}));
        list.forEach((e, i) => { e.idx = i; });
        F.shapes = spec.shapes.map(nm => shapePts(nm, list.length)); F.sj = 1 % F.shapes.length;
      } else {
        const nc = rows[0].length; F.ay = rows.length > 5 ? 150 : 176;
        rows.forEach((s, r) => each(s, (e, k) => { e.sx = (k - (nc - 1) / 2) * SPX; e.sy = r * SPY; e.col = k; e.row = r; }));
      }
      let last = 0;
      list.forEach((e, i) => {
        e.form = true; e.mode = 'enter'; slotPos(e);
        const side = e.tx < CX ? -1 : 1;
        e.x0 = e.tx + side * rand(220, 460); e.y0 = -90 - rand(0, 180); e.x = e.x0; e.y = e.y0;
        e.delay = 0.1 + (i % 13) * 0.045 + Math.floor(i / 13) * 0.15; if (e.delay > last) last = e.delay;
      });
      for (const e of list) if (e.kind === 'nucleus') for (let j = 0; j < 5; j++) { const w = mk('warden'); w.mode = 'orbit'; w.parent = e; w.a = j / 5 * TAU; w.x = e.x; w.y = e.y; }
      F.total = F.alive = list.length; F.enterT = last + 0.95;
      g.leechT = (spec.leech || 0) * 0.6; g.cinderT = (spec.cinder || 0) * 0.7; g.wreckT = (spec.wreck || 0) * 0.5;
      g.fireT = 1.6; g.diveT = rand(4, 6.5);
    }
    function updateFormation(dt) {
      F.t += dt;
      if (g.phase !== 'play') return;
      const frac = F.total ? F.alive / F.total : 0, rush = 1 + 2.3 * (1 - frac) * (1 - frac), pat = F.pat;
      if (pat === 'wheel' || pat === 'eight') { F.ax = CX + Math.sin(F.t * 0.33) * (pat === 'wheel' ? (F.hubs > 1 ? 150 : 420) : 170); F.ay += F.sink * rush * dt; }
      else if (pat === 'sway') F.ay += F.sink * 1.2 * rush * dt;
      else {
        F.ax += F.dir * F.speed * rush * dt;
        if (F.dir > 0 && F.maxX > W - 64) { F.dir = -1; F.drop += 30; } else if (F.dir < 0 && F.minX < 64) { F.dir = 1; F.drop += 30; }
        const d = Math.min(F.drop, 190 * dt); F.ay += d; F.drop -= d;
      }
      if (pat === 'morph') { F.mt += dt; if (F.mt > F.hold) { F.mk += dt / 1.5; if (F.mk >= 1) { F.mk = 0; F.mt = 0; F.si = F.sj; F.sj = (F.sj + 1) % F.shapes.length; } } }
    }
    function breach() {
      g.breachT = 2.4;
      banner.show('BREACH', 'The Host is through the line', C.warn, 2);
      for (let i = 0; i < 5; i++) darken(pick(A.blocks));
      F.ay = Math.max(150, F.ay - 330); F.drop = 0;
      for (let i = bolts.n - 1; i >= 0; i--) bolts.kill(i);
      fx.flash(C.warn, 0.4); fx.shake(0.8); sfx.bigBoom();
      loseShip();
    }

    /* ---------- hurting the Host ---------- */
    let hitSnd = 0;
    function hurt(e, dmg) {
      e.hp -= dmg; e.hitT = 1;
      if (e.hp <= 0) kill(e);
      else if (hitSnd <= 0) { hitSnd = 0.05; sfx.hit(pan(e.x)); }
    }
    function kill(e, quiet) {
      if (!e.alive) return;
      e.alive = false;
      if (e.form) F.alive--;
      if (e.beam) { e.beam.dead = true; e.beam = null; }
      if (e.kind === 'mite' && e.parent) e.parent.kids--;
      const K = e.K, big = e.r > 40 ? 2.2 : e.r > 28 ? 1.4 : e.r > 20 ? 1.05 : 0.7;
      boom(e.x, e.y, quiet ? big * 0.7 : big, K.acc);
      if (quiet) return;
      g.kills++; g.chain++; g.chainT = 2.4;
      addScore(K.pts * (e.mode === 'dive' ? 2 : 1), e.x, e.y - 30, K.acc);
      addSalvage(K.sal);
      sfx.boom(pan(e.x)); fx.shake(0.04 + big * 0.05); AG.input.rumble(0.08 + big * 0.08, 0.3, 40 + big * 30);
      if (big > 2) { sfx.bigBoom(); fx.hitstop(0.04); }
      if (e.kind === 'twin') for (const s of [-1, 1]) { const q = mk('spore'); q.x = e.x + s * 14; q.y = e.y; q.vx = s * rand(120, 210); q.vy = -rand(60, 150); }
      if (e.kind === 'nucleus') for (const w of g.en) if (w.alive && w.parent === e && w.kind === 'warden') { w.mode = 'dive'; w.dt = rand(0, 0.3); w.vx = (w.x - e.x) * 3; w.vy = -180; w.shots = 0; }
      const dropP = DROPS[e.kind] || 0;
      if (dropP && chance(dropP)) dropCapsule(e.x, e.y);
    }
    const DROPS = { husk: 0.05, brood: 0.4, nucleus: 0.45, tender: 0.1, cinder: 0.3, mirror: 0.08, glare: 0.06, mortar: 0.06, shade: 0.06 };
    const SHOOTS = { mote: 1, swoop: 1, husk: 1, twin: 1 };

    /* touching the ship, and chewing plate on the way down */
    function contact(e, frail) {
      if (p.alive && Math.abs(e.x - p.x) < e.r + 30 && Math.abs(e.y - PLAYER_Y) < e.r + 22) { hitPlayer(); if (e.alive) kill(e, true); return; }
      if (e.y > BAR_Y - e.r * 0.5 && e.y < BAR_Y + BAR_H && barHit(e.x + rand(-e.r, e.r) * 0.5, e.y + e.r * 0.4, 0.3, 1) && frail) { e.hp -= 0.34; if (e.hp <= 0) kill(e, true); }
    }
    function diveStep(e, dt) {
      e.dt += dt;
      const tx = p.alive ? p.x : e.x;
      if (e.dt < 0.45) e.vy += 620 * dt;
      else { e.vx = damp(e.vx, clamp((tx - e.x) * 2.3, -380, 380), 2.8, dt); e.vy = Math.min(e.vy + 600 * dt, 430 + g.tier * 22); }
      e.x += (e.vx + Math.sin(e.dt * 5 + e.ph) * 60) * dt; e.y += e.vy * dt;
      e.rot = clamp(e.vx / 500, -0.6, 0.6);
      if (e.shots > 0 && e.dt > 0.5 && e.y > 360 && e.y < 660 && chance(dt * 2.4)) { e.shots--; aimed('dart', e.x, e.y + 20, 1.05); }
      if (chance(dt * 22)) glow(e.x, e.y - 16, e.K.acc, 9, 0.25, 0, -60);
      contact(e, false);
      if (e.alive && e.y > H + 60) {
        if (e.form) { e.y = -70; e.x = e.tx; e.mode = 'return'; e.rot = 0; }
        else { e.y = -60; e.x = rand(200, W - 200); e.dt = 0.5; e.vy = 200; e.vx = 0; }
      }
    }
    function pickBar() { let best = null; for (const b of g.bars) if (b.alive > 0 && (!best || b.alive * rand(0.6, 1) > best.alive * 0.8)) best = b; return best; }
    function freeStep(e, dt, play) {
      switch (e.kind) {
        case 'mite':
          e.dt += dt; e.vy = Math.min(e.vy + 300 * dt, 180 + g.tier * 12);
          e.x += (Math.sin(e.dt * 6 + e.ph) * 150 + clamp(p.x - e.x, -1, 1) * 46) * dt; e.y += e.vy * dt;
          contact(e, true); break;
        case 'spore':
          e.dt += dt; e.vx *= Math.exp(-1.6 * dt); e.vy = damp(e.vy, 76 + g.tier * 6, 2, dt);
          e.x += (e.vx + Math.sin(e.dt * 2.4 + e.ph) * 70) * dt; e.y += e.vy * dt;
          contact(e, true); break;
        case 'wreck':
          e.x += e.vx * dt; e.y += e.vy * dt; e.rot += e.vr * dt;
          if (p.alive && Math.abs(e.x - p.x) < e.r + 28 && Math.abs(e.y - PLAYER_Y) < e.r + 20) { hitPlayer(); kill(e, true); }
          else if (e.y > BAR_Y - 6 && e.y < BAR_Y + BAR_H && plateTop(e.x) <= e.y + 10) { barCrater(e.x, e.y + 14, 34, 2); kill(e, true); sfx.boom(pan(e.x)); }
          break;
        case 'cinder':
          e.dt += dt; e.x += e.dir * (480 + g.tier * 20) * dt; e.y = e.y0 + Math.sin(e.dt * 2.2) * 50; e.ct -= dt;
          if (e.ct <= 0 && e.x > 90 && e.x < W - 90) { e.ct = 0.44 / D().rate; bolt('ember', e.x, e.y + 14, e.dir * 60, bspeed() * 0.8); }
          if (chance(dt * 40)) glow(e.x - e.dir * 30, e.y + rand(-4, 4), '#ff7a2e', 10, 0.3, -e.dir * 80, 0);
          if ((e.dir > 0 && e.x > W + 90) || (e.dir < 0 && e.x < -90)) e.alive = false;
          break;
        case 'leech': {
          e.dt += dt;
          if (e.st === 0) {
            let b = e.tgt;
            if (!b || b.alive <= 0) { b = e.tgt = pickBar(); e.bx = rand(18, BAR_W - 18); }
            if (!b) { e.st = 2; break; }
            let top = plateTop(b.x0 + e.bx);
            if (top >= GROUND_Y) { for (let k = 0; k < BC; k++) { const xx = (k + 0.5) * CS; if (plateTop(b.x0 + xx) < GROUND_Y) { e.bx = xx; top = plateTop(b.x0 + xx); break; } } }
            const dx = b.x0 + e.bx - e.x, dy = top - 15 - e.y, d = Math.hypot(dx, dy) || 1, v = Math.min(d, (200 + g.tier * 12) * dt);
            e.x += dx / d * v + Math.sin(e.dt * 5 + e.ph) * 36 * dt; e.y += dy / d * v;
            if (d < 12) { e.st = 1; e.ct = 0; }
          } else if (e.st === 1) {
            e.ct += dt;
            const b = e.tgt, top = b ? plateTop(b.x0 + e.bx) : GROUND_Y;
            if (top >= GROUND_Y) e.st = 0;
            else { e.y = damp(e.y, top - 14, 8, dt); e.x = damp(e.x, b.x0 + e.bx, 8, dt); if (e.ct > 0.42) { e.ct = 0; barHit(b.x0 + e.bx, top + 2, 0.25, 1); } }
          } else { e.y += 250 * dt; }
          break;
        }
        default:           // summoned divers
          if (e.mode === 'dive') diveStep(e, dt);
      }
      if (e.alive && e.y > GROUND_Y - 24 && e.kind !== 'cinder' && e.mode !== 'dive') { cityHit(e.x, e.kind === 'wreck' || e.kind === 'leech'); kill(e, true); }
      if (e.x < 20) e.x = 20; else if (e.x > W - 20 && e.kind !== 'cinder') e.x = W - 20;
      if (e.kind === 'cinder' && e.x < 20 && e.dir > 0) e.x += 0;
    }
    function kindThink(e, dt) {
      switch (e.kind) {
        case 'brood':
          if (e.sh <= 0) { e.shT -= dt; if (e.shT <= 0) { e.sh = e.shMax; ring(e.x, e.y, '#b6ff5c', 74, 0.4, 3); } }
          e.t -= dt;
          if (e.t <= 0) {
            e.t = rand(4.5, 6.5) / D().rate;
            if (e.kids < 3) { const m = mk('mite'); m.x = e.x + rand(-22, 22); m.y = e.y + 34; m.parent = e; m.vy = 100; e.kids++; glow(e.x, e.y + 30, '#b6ff5c', 22, 0.3); tone({ type: 'square', f: 300, f2: 620, dur: 0.1, vol: 0.06, pan: pan(e.x) }); }
          }
          break;
        case 'glare':
          if (e.st === 0) { e.t -= dt; if (e.t <= 0 && beams.n < 2 + g.tier * 0.6) { const q = beam(e, false, 0, 26, 1.15 / D().speed, 0.42, 30, true); if (q) { e.st = 1; e.beam = q; } else e.t = 1; } }
          break;
        case 'mortar':
          e.t -= dt;
          if (e.t <= 0) { e.t = rand(4, 6.5) / D().rate; e.glow = 1; lob(e.x, e.y + 30, clamp(p.x + rand(-100, 100), 60, W - 60)); }
          break;
        case 'shade':
          e.ct += dt;
          if (e.st === 0) { e.cloak = Math.max(0, e.cloak - dt * 2.4); if (e.ct > 2.8) { e.st = 1; e.ct = 0; } }
          else if (e.st === 1) { e.cloak = Math.min(1, e.cloak + dt * 2.2); if (e.ct > 2.5 + (e.ph % 1.3)) { e.st = 2; e.ct = 0; } }
          else { e.cloak = Math.max(0, e.cloak - dt * 2.2); if (e.ct > 0.55) { e.st = 0; e.ct = 0; const v = bspeed() * 0.85; bolt('wave', e.x - 12, e.y + 14, 0, v); bolt('wave', e.x + 12, e.y + 14, 0, v); } }
          break;
        case 'nucleus':
          e.t -= dt; e.glow = e.t < 0.55 ? 1 - e.t / 0.55 : Math.max(0, e.glow - dt * 4);
          if (e.t <= 0) { e.t = rand(3.2, 4.4) / D().rate; fan(e.x, e.y + 22, 3, 0.2, 1, true, 'dart'); }
          break;
        case 'tender':
          e.t -= dt;
          if (e.t <= 0) {
            e.t = rand(3, 4.2);
            let best = null, bd = 300 * 300;
            for (const o of g.en) { if (!o.alive || o === e || o.ward || o.mode !== 'slot' || o.kind === 'tender') continue; const d = (o.x - e.x) * (o.x - e.x) + (o.y - e.y) * (o.y - e.y); if (d < bd) { bd = d; best = o; } }
            if (best) { best.ward = 1; const l = links.add(); l.a = e; l.b = best; l.t = 0; tone({ type: 'sine', f: 660, f2: 990, dur: 0.14, vol: 0.05, pan: pan(e.x) }); }
          }
          break;
        case 'mirror':
          e.ct += dt;
          if (e.st === 0 && e.ct > 3.2) { e.st = 1; e.ct = 0; tone({ type: 'triangle', f: 1600, f2: 2400, dur: 0.12, vol: 0.05, pan: pan(e.x) }); }
          else if (e.st === 1 && e.ct > 0.45) { e.st = 2; e.ct = 0; }
          else if (e.st === 2 && e.ct > 1.8) { e.st = 3; e.ct = 0; }
          else if (e.st === 3 && e.ct > 0.3) { e.st = 0; e.ct = 0; }
          break;
      }
    }
    function updateEnemies(dt, sdt) {
      let minX = 1e9, maxX = -1e9, lowY = 0, n = 0;
      const en = g.en, play = g.phase === 'play' || g.phase === 'boss';
      for (let i = 0; i < en.length; i++) {
        const e = en[i]; if (!e.alive) continue;
        n++;
        e.hitT = Math.max(0, e.hitT - dt * 7); if (e.kind !== 'nucleus') e.glow = Math.max(0, e.glow - dt * 4);
        if (e.form) {
          slotPos(e);
          if (e.mode === 'enter') {
            const k = clamp((F.t - e.delay) / 0.85, 0, 1), s = smooth(k);
            e.x = lerp(e.x0, e.tx, s) + Math.sin(k * Math.PI) * 90 * (e.x0 < e.tx ? 1 : -1); e.y = lerp(e.y0, e.ty, s);
            if (k >= 1) e.mode = 'slot';
          } else if (e.mode === 'slot') {
            const q = 1 - Math.exp(-10 * dt); e.x += (e.tx - e.x) * q; e.y += (e.ty - e.y) * q;
            if (e.tx - e.r < minX) minX = e.tx - e.r; if (e.tx + e.r > maxX) maxX = e.tx + e.r; if (e.y > lowY) lowY = e.y;
            if (play) kindThink(e, sdt);
            if (e.y + e.r * 0.5 > LINE_Y && g.phase === 'play' && p.alive && g.breachT <= 0) breach();
          } else if (e.mode === 'dive') diveStep(e, sdt);
          else if (e.mode === 'return') { const dx = e.tx - e.x, dy = e.ty - e.y, d = Math.hypot(dx, dy); if (d < 18) e.mode = 'slot'; else { const v = Math.min(d, 640 * sdt); e.x += dx / d * v; e.y += dy / d * v; } }
        } else if (e.mode === 'orbit') {
          const o = e.parent; e.a += sdt * 1.5;
          if (o && o.alive) { e.x = o.x + Math.cos(e.a) * 74; e.y = o.y + Math.sin(e.a) * 60; }
        } else if (e.mode === 'hover') {
          const q = 1 - Math.exp(-3 * dt); e.x += (e.tx + Math.sin(g.time * 0.8 + e.ph) * 60 - e.x) * q; e.y += (e.ty + Math.cos(g.time * 1.1 + e.ph) * 20 - e.y) * q;
          if (play) kindThink(e, sdt);
        } else freeStep(e, sdt, play);
      }
      if (minX < 1e8) { F.minX = minX; F.maxX = maxX; }
      F.lowY = lowY; g.alive = n;
      if (en.length > 40 && n < en.length * 0.5) { let w = 0; for (let i = 0; i < en.length; i++) if (en[i].alive) en[w++] = en[i]; en.length = w; }
    }

    /* formation fire, dives, and the things that come in from the edges */
    const bins = new Array(30), cand = [];
    function shoot(e) {
      const v = bspeed();
      if (e.kind === 'husk') { aimed('dart', e.x - 10, e.y + 24, 1.1, -0.05); aimed('dart', e.x + 10, e.y + 24, 1.1, 0.05); }
      else if (e.kind === 'swoop') bolt('wave', e.x, e.y + 22, 0, v * 0.85);
      else if (e.kind === 'twin') { bolt('seed', e.x - 14, e.y + 16, -30, v * 0.9); bolt('seed', e.x + 14, e.y + 16, 30, v * 0.9); }
      else bolt('seed', e.x, e.y + 20, 0, v);
      e.glow = 1;
      tone({ type: 'square', f: 420, f2: 160, dur: 0.09, vol: 0.05, pan: pan(e.x) });
    }
    function hostActs(sdt) {
      const frac = F.total ? F.alive / F.total : 0, rate = D().rate;
      g.fireT -= sdt;
      if (g.fireT <= 0) {
        g.fireT = rand(0.7, 1.35) / ((1 + 0.16 * g.tier) * rate) * (0.55 + 0.45 * frac);
        if (bolts.n < 4 + g.tier * 1.6 && p.alive) {
          bins.fill(null); cand.length = 0;
          for (const e of g.en) if (e.alive && e.form && e.mode === 'slot' && SHOOTS[e.kind]) { const bi = clamp(Math.floor(e.x / 64), 0, 29); if (!bins[bi] || bins[bi].y < e.y) bins[bi] = e; }
          for (let i = 0; i < 30; i++) if (bins[i]) cand.push(bins[i]);
          if (cand.length) {
            let s = cand[randi(0, cand.length - 1)];
            if (chance(0.4)) for (const e of cand) if (Math.abs(e.x - p.x) < Math.abs(s.x - p.x)) s = e;
            shoot(s);
          }
        }
      }
      g.diveT -= sdt;
      if (g.diveT <= 0) {
        g.diveT = rand(3.2, 6) / ((1 + 0.12 * g.tier) * rate);
        cand.length = 0;
        for (const e of g.en) if (e.alive && e.form && e.mode === 'slot' && e.kind === 'swoop') cand.push(e);
        let n = 1 + (g.tier > 1.5 && chance(0.45) ? 1 : 0) + (g.tier > 3.5 && chance(0.4) ? 1 : 0);
        while (n-- > 0 && cand.length && p.alive) {
          const e = cand.splice(randi(0, cand.length - 1), 1)[0];
          e.mode = 'dive'; e.dt = -n * 0.16; e.vx = (e.x < p.x ? 1 : -1) * 150; e.vy = -250; e.shots = g.tier >= 2 ? 2 : 1;
          tone({ type: 'sawtooth', f: 900, f2: 180, dur: 0.5, vol: 0.07, pan: pan(e.x) });
        }
      }
      const sp = g.spec;
      if (!sp || F.alive <= 0) return;
      if (sp.leech) {
        g.leechT -= sdt;
        if (g.leechT <= 0) {
          g.leechT = sp.leech * rand(0.8, 1.2) / rate;
          let n = 0; for (const e of g.en) if (e.alive && e.kind === 'leech') n++;
          if (n < 2 && pickBar()) { const e = mk('leech'); e.x = rand(200, W - 200); e.y = -40; mark('top', e.x, 120, 0.8); }
        }
      }
      if (sp.cinder) {
        g.cinderT -= sdt;
        if (g.cinderT <= 0) { g.cinderT = sp.cinder * rand(0.8, 1.2) / rate; cinderRun(); }
      }
      if (sp.wreck) {
        g.wreckT -= sdt;
        if (g.wreckT <= 0) { g.wreckT = sp.wreck * rand(0.7, 1.2) / rate; wreckFall(rand(120, W - 120)); if (chance(0.4)) wreckFall(rand(120, W - 120)); }
      }
    }
    function cinderRun() {
      const dir = chance(0.5) ? 1 : -1, y = rand(190, 400);
      const m = mark('edge', dir > 0 ? 34 : W - 34, y, 0.9, 0, dir);
      if (m) m.fn = () => { const e = mk('cinder'); e.dir = dir; e.x = dir > 0 ? -70 : W + 70; e.y = e.y0 = y; e.ct = 0.3; tone({ type: 'sawtooth', f: 300, f2: 700, dur: 0.6, vol: 0.06, pan: -dir * 0.6 }); };
    }
    function wreckFall(x) {
      const m = mark('top', x, 120, 0.8);
      if (m) m.fn = () => { const e = mk('wreck'); e.x = x; e.y = -50; e.vx = rand(-30, 30); e.vy = rand(170, 240) * D().speed; e.vr = rand(-1.5, 1.5); e.st = randi(0, 2); };
    }

    /* ---------- the ship ---------- */
    function ownedGuns() { return GUN_ORDER.filter(k => up[k] > 0); }
    function cycleGun(d) {
      const own = ownedGuns(); if (own.length < 2) return;
      p.gun = own[(own.indexOf(p.gun) + d + own.length) % own.length]; g.gunCall = 0;
      if (!AG.demo) save.gun = p.gun;
      sfx.tick(1000);
    }
    function shot(x, ang, dmg, kind, pierce) {
      if (shots.n >= 90) return;
      const s = shots.add();
      s.x = x; s.y = PLAYER_Y - 44; s.py = s.y; s.vx = Math.sin(ang) * 1500; s.vy = -Math.cos(ang) * 1500; s.dmg = dmg; s.pierce = pierce || 0; s.img = S.shot[kind]; s.last = null;
    }
    function fireGun() {
      const lv = Math.max(1, up[p.gun] || 1), G = GUNS[p.gun], d = G.dmg[lv - 1];
      p.cool = G.cool[lv - 1] * (p.surge > 0 ? 0.62 : 1); p.recoil = 1;
      if (p.gun === 'pulse') shot(p.x, 0, d, 'pulse');
      else if (p.gun === 'twin') { shot(p.x - 17, 0, d, 'twin'); shot(p.x + 17, 0, d, 'twin'); }
      else if (p.gun === 'spread') { const n = lv >= 2 ? 5 : 3; for (let i = 0; i < n; i++) shot(p.x, (i - (n - 1) / 2) * 0.13, d, 'spread'); }
      else if (p.gun === 'needle') shot(p.x, 0, d, 'needle', [3, 5, 99][lv - 1]);
      else { column(p.x, 9, d); const r = rails.add(); r.x = p.x; r.t = 0; r.w = 18; fx.shake(0.04); }
      if (p.prism > 0) { shot(p.x, -0.24, 0.6, 'spread'); shot(p.x, 0.24, 0.6, 'spread'); }
      if (p.echo > 0) { shot(clamp(p.x - 130, 30, W - 30), 0, 0.7, 'echo'); shot(clamp(p.x + 130, 30, W - 30), 0, 0.7, 'echo'); }
      sfx.shoot(pan(p.x));
      glow(p.x, PLAYER_Y - 46, G.color, 16, 0.1);
    }
    /* everything in a column takes the hit: the rail and the lance */
    function column(x, hw, dmg) {
      for (const e of g.en) {
        if (!e.alive || e.mode === 'enter' || Math.abs(e.x - x) > e.r * 0.8 + hw || e.y > PLAYER_Y - 30) continue;
        e.cloak = 0; if (e.kind === 'shade') { e.st = 0; e.ct = 0; }
        if (e.kind === 'mirror' && e.st === 2) { spark(e.x, e.y + 20, '#dfe9ff', 5, 260, 0.3); continue; }
        if (e.ward) { e.ward = 0; hurt(e, dmg * 0.5); continue; }
        if (e.sh > 0) { const over = dmg - e.sh; e.sh -= dmg; if (e.sh <= 0) { e.sh = 0; e.shT = 6; ring(e.x, e.y, '#b6ff5c', 80, 0.4, 4); if (over > 0) hurt(e, over); } continue; }
        hurt(e, dmg);
      }
      for (let i = bolts.n - 1; i >= 0; i--) { const b = bolts.a[i]; if (Math.abs(b.x - x) < hw + b.r) { glow(b.x, b.y, C.bolt, 14, 0.2); bolts.kill(i); } }
      const k = g.courier; if (k && Math.abs(k.x - x) < 56 + hw) courierHit();
    }
    function fireLance() {
      const lv = Math.max(1, up.lance), full = p.charge >= 1, w = [46, 54, 78][lv - 1] * (full ? 1 : 0.6), dmg = [6, 8.5, 11][lv - 1] * (full ? 1 : p.charge * 0.5);
      column(p.x, w / 2, dmg);
      g.lanceFx.t = 0; g.lanceFx.x = p.x; g.lanceFx.w = w;
      p.lanceCool = 0.5; p.recoil = 1.6;
      fx.shake(full ? 0.35 : 0.15); sfx.dash(); tone({ type: 'sawtooth', f: 900, f2: 120, dur: 0.35, vol: 0.14, pan: pan(p.x) });
      AG.input.rumble(0.5, 0.8, 180); light(p.x, PLAYER_Y - 200, C.engine, 260, 0.3);
    }
    function flare() {
      if (!p.alive || g.bombs <= 0) return;
      g.bombs--; g.flareFx = 1; p.inv = Math.max(p.inv, 1.2); g.fireT += 1.6;
      for (let i = bolts.n - 1; i >= 0; i--) { const b = bolts.a[i]; glow(b.x, b.y, '#ffd27a', 16, 0.3); bolts.kill(i); }
      for (let i = 0; i < beams.n; i++) beams.a[i].dead = true;
      for (const e of g.en) { if (!e.alive || e.mode === 'enter') continue; e.cloak = 0; e.ward = 0; if (e.sh > 0) e.sh = Math.max(0, e.sh - 3); else hurt(e, 2); }
      ring(p.x, PLAYER_Y, '#ffd27a', 1100, 0.8, 10); ring(p.x, PLAYER_Y, '#ffffff', 700, 0.6, 6); light(p.x, PLAYER_Y - 200, '#ffd27a', 900, 0.5);
      fx.flash('#ffd27a', 0.25); fx.shake(0.5); sfx.bigBoom(); AG.input.rumble(0.9, 0.9, 380);
    }
    function loseShip() {
      if (!p.alive) return;
      p.alive = false; p.respawn = 1.7; g.lives--; g.chain = 0; p.charge = 0;
      p.surge = p.prism = p.stasis = p.echo = 0; p.aegis = false;
      for (let i = bolts.n - 1; i >= 0; i--) bolts.kill(i);
      boom(p.x, PLAYER_Y, 3, C.engine); shards(p.x, PLAYER_Y, 8, 420); ring(p.x, PLAYER_Y, '#ffffff', 300, 0.6, 8);
      sfx.bigBoom(); fx.shake(0.8); fx.flash(C.warn, 0.3); fx.hitstop(0.09); AG.input.rumble(1, 0.8, 520);
      if (g.lives <= 0) { g.phase = 'dead'; g.phaseT = 0; banner.show('THE LINE HAS FALLEN', SECTORS[g.sector].name + ' goes dark', C.warn, 2.6); AG.audio.music.rate = 1; commit(); }
    }
    function hitPlayer() {
      if (!p.alive || p.inv > 0 || g.debug.god) return;
      g.chain = 0;
      if (p.aegis) { p.aegis = false; p.inv = 1.1; ring(p.x, PLAYER_Y, POWERS.aegis.color, 150, 0.5, 6); sfx.hit(0); fx.shake(0.25); AG.input.rumble(0.5, 0.5, 160); return; }
      p.hull--;
      if (p.hull > 0) { p.inv = 1.5; p.hitT = 1; boom(p.x, PLAYER_Y, 1.2, C.ember); sfx.hurt(); fx.shake(0.45); fx.flash(C.warn, 0.2); AG.input.rumble(0.8, 0.6, 260); call('HULL BREACHED', 'One more and she is lost', C.warn); return; }
      loseShip();
    }

    /* ---------- capsules and the courier ---------- */
    function dropCapsule(x, y) {
      if (caps.n >= 3) return;
      const k = caps.add(); k.x = clamp(x, 60, W - 60); k.y = y; k.t = 0;
      let type = pick(CAP_POOL);
      if (type === 'flare' && g.bombs >= 3) type = 'surge';
      k.type = type;
    }
    function takeCapsule(type) {
      const pw = POWERS[type];
      if (pw.time) p[type] = pw.time;
      else if (type === 'aegis') p.aegis = true;
      else if (type === 'mend') { mendBars(0.7); p.hull = p.hullMax; }
      else g.bombs = Math.min(3, g.bombs + 1);
      call(pw.name, pw.sub, pw.color);
      ring(p.x, PLAYER_Y, pw.color, 130, 0.5, 6); light(p.x, PLAYER_Y, pw.color, 200, 0.4);
      sfx.power(); AG.input.rumble(0.2, 0.6, 160); addScore(50);
    }
    function courierHit() {
      const k = g.courier; if (!k) return;
      addScore(300, k.x, k.y - 34, C.gold, true); addSalvage(10);
      boom(k.x, k.y, 1.8, C.gold); sfx.boom(pan(k.x)); fx.shake(0.2); AG.input.rumble(0.4, 0.6, 140);
      dropCapsule(k.x, k.y);
      g.courier = null; g.courierT = rand(15, 22);
    }

    /* ---------- flow: waves, sectors, the long night ---------- */
    function startWave() {
      const sec = SECTORS[g.sector];
      g.tier = g.sector + g.wave * 0.2 + g.loop * 1.5;
      buildWave(sec.waves[g.wave]);
      g.phase = 'intro'; g.phaseT = 0;
      for (let i = bolts.n - 1; i >= 0; i--) bolts.kill(i);
      beams.clear(); marks.clear();
      banner.show(g.wave === 0 ? sec.name : 'WAVE ' + (g.wave + 1), g.wave === 0 ? (g.loop ? 'The long night, round ' + (g.loop + 1) : sec.line) : 'Sector ' + (g.sector + 1) + ' of ' + SECTORS_N, sec.accent, g.wave === 0 ? 2.6 : 1.7);
      // a kind met for the first time introduces itself
      if (!AG.demo) for (const e of g.en) if (e.K.tip && !save.seen[e.kind]) { save.seen[e.kind] = 1; g.card.t = 0; g.card.kind = e.kind; break; }
      AG.audio.music.rate = 1;
    }
    function beginSector(i) {
      g.sector = i; g.wave = 0;
      setArt(i); buildBars(); g.barLost = 0;
      g.bombs = Math.max(g.bombs, 1 + up.rack); p.hull = p.hullMax;
      g.sectorScore0 = g.score; g.sectorSal = 0;
      startWave();
    }
    function waveCleared() {
      g.phase = 'clear'; g.phaseT = 0;
      const last = g.wave === WAVES - 1, bonus = Math.round((300 + 150 * g.tier) * D().score);
      g.score += bonus; addSalvage(8 + g.sector * 2);
      sfx.clear(); AG.input.rumble(0.3, 0.7, 260); AG.audio.music.rate = 1;
      if (last) {
        const pct = g.lights / g.lightsMax, held = g.barLost === 0, bright = pct >= 0.8;
        const sb = Math.round((1500 + 500 * g.sector + pct * 2000 + (held ? 1000 : 0)) * D().score);
        g.score += sb; addSalvage(40 + g.sector * 15 + Math.round(pct * 40));
        banner.show('SECTOR HELD', Math.round(pct * 100) + '% of the lights still burning  \u00b7  bonus ' + AG.u.fmt(sb + bonus), C.good, 3.4);
        if (!AG.demo) {
          const m = save.medals[g.sector], v = g.diff + 1;
          m[0] = Math.max(m[0], v); if (held) m[1] = Math.max(m[1], v); if (bright) m[2] = Math.max(m[2], v);
          save.best[g.sector] = Math.max(save.best[g.sector], Math.floor(g.score - g.sectorScore0));
          save.reached = Math.max(save.reached, Math.min(SECTORS_N, g.sector + 1));
          if (g.sector === SECTORS_N - 1) save.won++;
          outfit(true);
        }
      } else {
        banner.show('WAVE CLEAR', 'Bonus ' + AG.u.fmt(bonus), C.good, 1.8);
        if (up.repair) mendBars(up.repair * 0.33);
      }
      commit();
    }
    function nextWave() {
      if (g.wave < WAVES - 1) { g.wave++; startWave(); return; }
      if (g.sector === SECTORS_N - 1) g.loop++;
      beginSector((g.sector + 1) % SECTORS_N);
    }

    /* ---------- one frame ---------- */
    function update(dt, ctl) {
      if (g.debug.frozen) return;
      g.time += dt; g.phaseT += dt;
      banner.update(dt); pops.update(dt); updateParticles(dt);
      g.call.t += dt; g.card.t += dt; g.gunCall += dt; hitSnd -= dt; g.breachT -= dt;
      g.flareFx = Math.max(0, g.flareFx - dt * 1.6); g.lanceFx.t += dt;
      if (g.chainT > 0) { g.chainT -= dt; if (g.chainT <= 0) g.chain = 0; }
      const slow = p.stasis > 0 ? 0.5 : 1, sdt = dt * slow;
      const pad = ctl.pad || NOB, hit = ctl.hit || NOB;

      /* the ship */
      if (p.alive) {
        p.vx = damp(p.vx, ctl.mx * 900, 16, dt);
        p.x = clamp(p.x + p.vx * dt, 60, W - 60);
        p.cool -= dt; p.inv -= dt; p.lanceCool -= dt; p.recoil = Math.max(0, p.recoil - dt * 8); p.hitT = Math.max(0, p.hitT - dt * 3);
        p.surge -= dt; p.prism -= dt; p.stasis -= dt; p.echo -= dt;
        const live = g.phase !== 'dead';
        const charging = !!pad.x && p.lanceCool <= 0 && live;
        if (charging) { p.charge = Math.min(1, p.charge + dt / [1, 0.8, 0.62][Math.max(1, up.lance) - 1]); if (chance(dt * 30)) glow(p.x + rand(-30, 30), PLAYER_Y - 50 + rand(-20, 20), C.engine, 8, 0.2, 0, 0); }
        else if (p.charge > 0) { if (p.charge >= 0.35) fireLance(); p.charge = 0; }
        const fireHeld = pad.a || pad.rt || ctl.rt > 0.35 || (ctl.fire && !pad.x && !pad.rb && !pad.y);
        if (fireHeld && !charging && p.cool <= 0 && live) fireGun();
        if (hit.b && live) flare();
        if (hit.y || hit.rb) cycleGun(1); else if (hit.lb) cycleGun(-1);
        if (p.hull < p.hullMax && chance(dt * 14)) smoke(p.x + rand(-20, 20), PLAYER_Y + 10, 1, 12, 30);
      } else if (g.phase !== 'dead') {
        p.respawn -= dt;
        if (p.respawn <= 0) { p.alive = true; p.inv = 2.4; p.x = CX; p.vx = 0; p.hull = p.hullMax; p.cool = 0.3; }
      }

      /* the Host */
      updateFormation(sdt);
      updateEnemies(dt, sdt);
      if (g.phase === 'intro' && F.t > F.enterT) { g.phase = 'play'; g.phaseT = 0; }
      if (g.phase === 'play') {
        hostActs(sdt);
        if (!AG.demo) AG.audio.music.rate = 1 + 0.25 * (1 - (F.total ? F.alive / F.total : 1));
        g.courierT -= dt;
        if (!g.courier && g.courierT <= 0) { const d = chance(0.5) ? 1 : -1; g.courier = { x: d > 0 ? -90 : W + 90, y: 128, dir: d, t: 0 }; }
        if (g.alive <= 0 && g.phaseT > 0.5) waveCleared();
      } else if (g.phase === 'clear') { if (g.phaseT > (g.wave === WAVES - 1 ? 3.6 : 2.2)) nextWave(); }
      else if (g.phase === 'dead') { if (g.phaseT > 2.8) g.over = true; }
      if (g.courier) {
        const k = g.courier; k.x += k.dir * 300 * dt; k.t += dt;
        if (chance(dt * 30)) glow(k.x - k.dir * 50, k.y + rand(-4, 4), C.gold, 8, 0.3, -k.dir * 100, 0);
        if (k.x < -130 || k.x > W + 130) { g.courier = null; g.courierT = rand(14, 22); }
      }

      /* telegraphs */
      for (let i = marks.n - 1; i >= 0; i--) { const m = marks.a[i]; m.t += dt; if (m.t >= m.life) { const fn = m.fn; m.fn = null; marks.kill(i); if (fn && g.phase === 'play') fn(); } }
      for (let i = links.n - 1; i >= 0; i--) { const l = links.a[i]; l.t += dt; if (l.t > 0.5) links.kill(i); }
      for (let i = rails.n - 1; i >= 0; i--) { const r = rails.a[i]; r.t += dt; if (r.t > 0.16) rails.kill(i); }
      for (let i = beams.n - 1; i >= 0; i--) {
        const q = beams.a[i]; q.t += sdt;
        if (q.dead || (q.src && !q.src.alive)) { if (q.src && q.src.beam === q) q.src.beam = null; beams.kill(i); continue; }
        if (q.follow && q.src) { q.x = q.src.x + q.ox; q.y0 = q.src.y + q.oy; }
        if (q.t >= q.tele) {
          if (!q.fired) { q.fired = true; fx.shake(0.12); tone({ type: 'sawtooth', f: 1400, f2: 200, dur: q.dur, vol: 0.1, pan: pan(q.x) }); }
          q.tick -= sdt; if (q.tick <= 0) { q.tick = 0.09; beamBurn(q.x, q.w / 2); }
          q.end = plateTop(q.x);
          if (q.end >= GROUND_Y) { if (chance(dt * 2)) cityHit(q.x); if (p.alive && Math.abs(p.x - q.x) < q.w / 2 + 24) hitPlayer(); }
          if (q.t >= q.tele + q.dur) { if (q.src) { q.src.st = 0; q.src.t = rand(4, 7) / D().rate; q.src.beam = null; } beams.kill(i); }
        }
      }

      /* our shots */
      for (let i = shots.n - 1; i >= 0; i--) {
        const s = shots.a[i];
        s.py = s.y; s.x += s.vx * dt; s.y += s.vy * dt;
        let dead = s.y < -50 || s.x < -30 || s.x > W + 30;
        if (!dead) for (const e of g.en) {
          if (!e.alive || e === s.last || e.mode === 'enter' || Math.abs(e.x - s.x) > e.r * 0.85 + 6 || e.y + e.r * 0.8 < s.y || e.y - e.r * 0.8 > s.py) continue;
          if (e.cloak > 0.7) continue;
          if (e.kind === 'mirror' && e.st === 2) { const b = bolt('reflect', s.x, e.y + 24, rand(-60, 60), bspeed() * 0.9); spark(s.x, e.y + 20, '#dfe9ff', 4, 260, 0.3); if (hitSnd <= 0) { hitSnd = 0.06; tone({ type: 'triangle', f: 1800, f2: 1200, dur: 0.05, vol: 0.06, pan: pan(e.x) }); } dead = true; break; }
          if (e.sh > 0) { e.sh -= s.dmg; e.hitT = 0.5; spark(s.x, e.y + 40, '#b6ff5c', 3, 220, 0.3); if (e.sh <= 0) { e.sh = 0; e.shT = 6; ring(e.x, e.y, '#b6ff5c', 80, 0.4, 4); sfx.hit(pan(e.x)); } dead = true; break; }
          if (e.ward) { e.ward = 0; ring(e.x, e.y, '#7dffb0', 46, 0.3, 3); if (s.pierce > 0) { s.pierce--; s.last = e; continue; } dead = true; break; }
          spark(s.x, e.y + e.r * 0.5, e.K.acc, 3, 240, 0.3);
          hurt(e, s.dmg);
          if (s.pierce > 0) { s.pierce--; s.last = e; } else { dead = true; break; }
        }
        const k = g.courier;
        if (!dead && k && Math.abs(k.x - s.x) < 60 && Math.abs(k.y - s.y) < 44) { dead = true; courierHit(); }
        if (!dead) for (let j = bolts.n - 1; j >= 0; j--) {
          const b = bolts.a[j];
          if (Math.abs(b.x - s.x) > b.r + 9 || b.y < s.y - 16 || b.y > s.py + 16) continue;
          if (b.type === 'bomb') { b.hp -= s.dmg; if (b.hp > 0) { dead = true; break; } boom(b.x, b.y, 1.2, C.ember); sfx.boom(pan(b.x)); addScore(20); }
          else if (!b.small) continue;
          else glow(b.x, b.y, C.bolt, 14, 0.2);
          bolts.kill(j); if (!s.pierce) dead = true;
          break;
        }
        if (dead) shots.kill(i);
      }

      /* their shots */
      for (let i = bolts.n - 1; i >= 0; i--) {
        const b = bolts.a[i];
        b.t += sdt; b.py = b.y; b.vy += b.g * sdt; b.x0 += b.vx * sdt; b.y += b.vy * sdt;
        b.x = b.wob ? b.x0 + Math.sin(b.t * 7 + b.ph) * b.wob : b.x0;
        let dead = b.x < -40 || b.x > W + 40;
        if (!dead && b.y > GROUND_Y) { dead = true; cityHit(b.x, b.type === 'bomb'); spark(b.x, GROUND_Y - 6, C.bolt, 4, 200, 0.3); if (b.type === 'bomb') { boom(b.x, GROUND_Y - 20, 2, C.ember); sfx.boom(pan(b.x)); fx.shake(0.25); } }
        if (!dead && b.vy > 0 && (barHit(b.x, b.y, b.type === 'dart' ? 0.4 : 0.2, 1) || barHit(b.x, (b.y + b.py) / 2, 0.2, 1))) {
          dead = true;
          if (b.type === 'bomb') { barCrater(b.x, b.y + 10, 46, 3); boom(b.x, b.y, 2, C.ember); sfx.boom(pan(b.x)); fx.shake(0.3); AG.input.rumble(0.5, 0.4, 160); }
        }
        if (!dead && p.alive && Math.abs(b.x - p.x) < 28 + b.r * 0.5 && Math.abs(b.y - PLAYER_Y) < 26 + b.r * 0.5) {
          dead = true;
          if (b.type === 'bomb') { boom(b.x, b.y, 2, C.ember); sfx.boom(pan(b.x)); }
          hitPlayer();
          if (!bolts.n) break;
        }
        if (dead && i < bolts.n) bolts.kill(i);
      }

      /* capsules */
      for (let i = caps.n - 1; i >= 0; i--) {
        const k = caps.a[i]; k.y += 200 * dt; k.t += dt;
        if (p.alive && Math.abs(k.x - p.x) < 62 && Math.abs(k.y - PLAYER_Y) < 50) { const type = k.type; caps.kill(i); takeCapsule(type); }
        else if (k.y > H + 50) caps.kill(i);
      }
      for (const b of g.bars) b.flash = Math.max(0, b.flash - dt * 5);
    }

    /* ---------- drawing ---------- */
    const FR = [0, 1, 2, 1];
    function drawEnemy(c, e) {
      const sp = S.inv[e.kind];
      let f = FR[Math.floor(g.time * 7 + e.ph * 3) & 3];
      if (e.kind === 'mirror') f = e.st === 0 ? 0 : e.st === 2 ? 2 : 1;
      else if (e.kind === 'wreck') f = e.st % 3;
      const img = e.hitT > 0.45 ? sp.hit[f] : sp.f[f];
      if (e.cloak > 0.02) c.globalAlpha = 1 - e.cloak * 0.88;
      if (e.rot || e.kind === 'cinder') {
        c.save(); c.translate(e.x, e.y);
        if (e.kind === 'cinder') c.scale(e.dir, 1); else c.rotate(e.rot);
        c.drawImage(img, -sp.w / 2, -sp.h / 2); c.restore();
      } else c.drawImage(img, e.x - sp.w / 2, e.y - sp.h / 2);
      c.globalAlpha = 1;
      if (e.sh > 0) { c.globalAlpha = 0.55 + 0.25 * Math.sin(g.time * 5 + e.ph) + e.hitT * 0.3; c.drawImage(S.shield, e.x - 70, e.y - 60); c.globalAlpha = 1; }
      if (e.ward && e.cloak < 0.5) { c.globalAlpha = 0.7; c.drawImage(S.ward, e.x - 40, e.y - 40); c.globalAlpha = 1; }
      if (e.glow > 0.05) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = e.glow * 0.7; const s2 = 30 + e.r; c.drawImage(S.blob(e.K.acc), e.x - s2, e.y + e.r * 0.5 - s2, s2 * 2, s2 * 2); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
    }
    function drawBackdrop(c) {
      const an = A.an, t = g.time;
      c.drawImage(A.back, 0, 0);
      c.fillStyle = '#04060b'; c.fillRect(-60, -60, 60, H + 120); c.fillRect(W, -60, 60, H + 120); c.fillRect(-60, -60, W + 120, 60); c.fillRect(-60, H, W + 120, 60);
      c.globalCompositeOperation = 'lighter';
      if (g.sector === 0 && an.light) {
        const a = t * 0.5;
        for (const d of [0, Math.PI]) { const k = Math.cos(a + d); c.globalAlpha = 0.1 + 0.25 * Math.max(0, Math.abs(k)); c.save(); c.translate(an.light[0], an.light[1]); c.scale(k * 1.6, 0.5); c.drawImage(S.wedge, 0, -100); c.restore(); }
        c.globalAlpha = 0.8; c.drawImage(S.blob('#ffe2ae'), an.light[0] - 14, an.light[1] - 14, 28, 28);
        if (Math.sin(t * 3) > 0.2) for (const q of an.beacons) c.drawImage(S.blob('#ff5d5d'), q[0] - 9, q[1] - 9, 18, 18);
      } else if (g.sector === 2 && an.curtains) {
        for (let i = 0; i < 3; i++) { c.globalAlpha = 0.5 + 0.3 * Math.sin(t * 0.4 + i * 2.1); c.drawImage(an.curtains[i], 120 + i * 560 + Math.sin(t * 0.13 + i) * 90, 60 + Math.sin(t * 0.2 + i * 1.3) * 20, 640, 520); }
      } else if (g.sector === 4 && an.lights) {
        for (let i = 0; i < an.lights.length; i++) { const q = an.lights[i]; c.globalAlpha = 0.3; c.save(); c.translate(q[0], q[1]); c.rotate(-Math.PI / 2 + Math.sin(t * 0.35 + i * 1.7) * 0.6); c.scale(1.2, 0.5); c.drawImage(S.wedge, 0, -100); c.restore(); }
        c.globalAlpha = 0.6 + 0.4 * Math.sin(t * 2.2); c.drawImage(S.blob('#ffcf6a'), an.beacon[0] - 26, an.beacon[1] - 26, 52, 52);
      } else if (g.sector === 1) {
        c.globalAlpha = 0.12 + 0.05 * Math.sin(t * 1.7); c.drawImage(S.soft('#ff7a2e'), 0, 620, W, 380);
      }
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      if (g.sector === 3 && an.hulks) for (let i = 0; i < 3; i++) { const x = ((t * (5 + i * 3) + i * 700) % (W + 400)) - 200; c.save(); c.translate(x, 250 + i * 130); c.rotate(t * 0.03 * (i - 1) + i); c.globalAlpha = 0.8; c.drawImage(an.hulks[i], -130, -80); c.restore(); }
      if (g.sector === 1) for (let i = 0; i < an.stacks.length; i++) { const q = an.stacks[i]; for (let k = 0; k < 4; k++) { const u = (t * 0.13 + k / 4 + i * 0.17) % 1, s = (30 + u * 90) * q[2]; c.globalAlpha = (1 - u) * 0.5; c.drawImage(S.smoke[(i + k) % 3], q[0] - s + u * 60, q[1] - u * 190 - s, s * 2, s * 2); } }
      c.globalAlpha = 0.7;
      for (let i = 0; i < 3; i++) { const x = ((t * (7 + i * 4) + i * 800) % (W + 700)) - 660; c.drawImage(an.clouds[i], x, 250 + i * 120, 760, 240); }
      c.globalAlpha = 1;
      c.drawImage(cityCv, 0, H - CITY_H);
    }
    function chip(c, x, y, type, left, total) {
      const pw = POWERS[type], low = left < 3;
      c.save();
      if (low && Math.sin(g.time * 16) > 0.2) c.globalAlpha = 0.45;
      rr(c, x, y, 200, 48, 10); c.fillStyle = C.panel; c.fill();
      c.strokeStyle = pw.color; c.lineWidth = 2; c.globalAlpha *= 0.7; c.stroke(); c.globalAlpha /= 0.7;
      icon(c, type, pw.color, x + 25, y + 24, 30);
      gfx.text(c, pw.name, x + 48, y + 17, pw.name.length > 8 ? 15 : 18, pw.color, 'left', 'ui', 700);
      gfx.text(c, Math.ceil(left) + 's', x + 190, y + 17, 18, '#fff', 'right', 'ui', 700);
      c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(x + 48, y + 31, 142, 6);
      c.fillStyle = low ? '#ffffff' : pw.color; c.fillRect(x + 48, y + 31, 142 * clamp(left / total, 0, 1), 6);
      c.restore();
    }
    function box(c, x, y, w, col) { rr(c, x, y, w, 48, 10); c.fillStyle = C.panel; c.fill(); c.strokeStyle = rgba(col, 0.7); c.lineWidth = 2; c.stroke(); }
    function drawHud(c) {
      const sec = SECTORS[g.sector], keys = AG.settings.prompts === 'keys';
      AG.hud(c, { score: g.score, best: AG.scores.get('lumen'), lives: g.lives, label: sec.name, sub: 'SECTOR ' + (g.sector + 1) + '  \u00b7  WAVE ' + (g.wave + 1) + ' OF ' + WAVES + (g.loop ? '  \u00b7  LONG NIGHT ' + (g.loop + 1) : ''), accent: sec.accent, mult: mult(), lifeIcon(k) { k.drawImage(S.life, -S.life.width / 2, -S.life.height / 2); } });
      const y = H - 62;
      let px = 64;
      for (const k of TIMED) if (p[k] > 0) { chip(c, px, y, k, p[k], POWERS[k].time); px += 208; }
      // gun line, lance charge, flares
      const G = GUNS[p.gun], gx = CX - 250;
      box(c, gx, y, 210, G.color); icon(c, p.gun, G.color, gx + 25, y + 24, 30);
      gfx.text(c, G.name + ' LINE', gx + 48, y + 17, 17, G.color, 'left', 'ui', 700);
      c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(gx + 48, y + 31, 150, 6);
      c.fillStyle = p.charge >= 1 ? '#ffffff' : C.engine; c.fillRect(gx + 48, y + 31, 150 * p.charge, 6);
      box(c, gx + 220, y, 150, POWERS.flare.color); icon(c, 'flare', POWERS.flare.color, gx + 245, y + 24, 28);
      gfx.text(c, 'x' + g.bombs, gx + 270, y + 25, 22, '#fff', 'left', 'ui', 700);
      c.beginPath(); c.arc(gx + 340, y + 24, 15, 0, TAU); c.fillStyle = g.bombs ? POWERS.flare.color : 'rgba(255,255,255,0.25)'; c.fill(); gfx.text(c, keys ? 'X' : 'B', gx + 340, y + 25, 20, '#0b0712', 'center', 'ui', 700);
      box(c, gx + 380, y, 150, C.hull); gfx.text(c, 'HULL', gx + 394, y + 25, 17, '#fff', 'left', 'ui', 700);
      for (let i = 0; i < p.hullMax; i++) { c.fillStyle = i < p.hull ? (p.hull === 1 ? C.warn : C.good) : 'rgba(255,255,255,0.16)'; c.fillRect(gx + 448 + i * 26, y + 16, 20, 16); }
      // the district's lights, and the held shield
      const lx = W - 64 - 230, pct = g.lights / g.lightsMax;
      box(c, lx, y, 230, sec.accent); icon(c, 'city', sec.accent, lx + 25, y + 24, 28);
      gfx.text(c, 'LIGHTS', lx + 48, y + 17, 16, sec.accent, 'left', 'ui', 700); gfx.text(c, Math.round(pct * 100) + '%', lx + 218, y + 17, 18, '#fff', 'right', 'ui', 700);
      c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(lx + 48, y + 31, 170, 6); c.fillStyle = pct < 0.5 ? C.warn : sec.accent; c.fillRect(lx + 48, y + 31, 170 * pct, 6);
      if (p.aegis) { box(c, lx - 140, y, 130, POWERS.aegis.color); icon(c, 'aegis', POWERS.aegis.color, lx - 115, y + 24, 28); gfx.text(c, 'READY', lx - 92, y + 25, 18, '#fff', 'left', 'ui', 700); }
      const q = g.call;
      if (q.t < 2.1) {
        const a = clamp(Math.min(q.t * 7, (2.1 - q.t) * 3), 0, 1), pop = 1 + Math.max(0, 0.14 - q.t) * 2.4;
        c.globalAlpha = a * 0.72; c.fillStyle = 'rgba(6,9,16,1)'; rr(c, CX - 330, 118, 660, 78, 14); c.fill();
        c.globalAlpha = a; gfx.text(c, q.name, CX, 144, 34 * pop, q.color, 'center', 'display'); gfx.text(c, q.sub, CX, 178, 21, '#fff', 'center', 'ui', 500);
        c.globalAlpha = 1;
      }
      const cd = g.card;
      if (cd.t < 6 && cd.kind) {
        const K = KINDS[cd.kind], a = clamp(Math.min(cd.t * 4, (6 - cd.t) * 2), 0, 1), sp = S.inv[cd.kind], x = W - 64 - 470 + (1 - a) * 40, yy = 130;
        c.globalAlpha = a; rr(c, x, yy, 470, 104, 14); c.fillStyle = C.panel; c.fill(); c.strokeStyle = rgba(K.acc, 0.7); c.lineWidth = 2; c.stroke();
        c.drawImage(sp.f[1], x + 56 - sp.w / 2, yy + 52 - sp.h / 2);
        gfx.text(c, 'NEW CONTACT  \u00b7  ' + K.name, x + 116, yy + 28, 19, K.acc, 'left', 'ui', 700);
        const words = K.tip.split(' '); let ln = '', ly = yy + 56; c.font = '500 18px ' + gfx.FONT_UI;
        for (const w of words) { if (c.measureText(ln + w).width > 330) { gfx.text(c, ln, x + 116, ly, 18, '#fff', 'left', 'ui', 500); ln = ''; ly += 24; } ln += w + ' '; }
        gfx.text(c, ln, x + 116, ly, 18, '#fff', 'left', 'ui', 500);
        c.globalAlpha = 1;
      }
      banner.draw(c);
    }
    function draw(c) {
      const t = g.time;
      drawBackdrop(c);
      // the line they must not cross, brighter as they close
      const danger = clamp((F.lowY - 520) / 300, 0, 1);
      if (danger > 0 && g.phase === 'play') { c.globalAlpha = danger * (0.35 + 0.3 * Math.sin(t * 9)); c.fillStyle = C.warn; for (let x = 0; x < W; x += 60) c.fillRect(x, LINE_Y + 14, 30, 3); c.globalAlpha = 1; }
      drawParticles(c, true);
      // telegraphs
      c.lineCap = 'round';
      for (let i = 0; i < beams.n; i++) {
        const q = beams.a[i];
        if (q.t < q.tele) { const k = q.t / q.tele; c.globalAlpha = 0.25 + 0.5 * k * (0.6 + 0.4 * Math.sin(t * 40)); c.strokeStyle = C.beam; c.lineWidth = 2 + k * 3; c.setLineDash([14, 12]); c.lineDashOffset = -t * 120; c.beginPath(); c.moveTo(q.x, q.y0); c.lineTo(q.x, plateTop(q.x)); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }
      }
      for (let i = 0; i < marks.n; i++) {
        const m = marks.a[i], a = 0.5 + 0.5 * Math.sin(t * 22);
        c.globalAlpha = 0.4 + 0.6 * a; c.strokeStyle = C.warn; c.lineWidth = 5; c.beginPath();
        if (m.kind === 'edge') { for (let k = 0; k < 3; k++) { const x = m.x + m.dir * k * 16; c.moveTo(x, m.y - 16); c.lineTo(x + m.dir * 14, m.y); c.lineTo(x, m.y + 16); } }
        else { for (let k = 0; k < 2; k++) { const y = m.y + k * 16; c.moveTo(m.x - 16, y); c.lineTo(m.x, y + 14); c.lineTo(m.x + 16, y); } }
        c.stroke(); c.globalAlpha = 1;
      }
      // bulwarks
      for (const b of g.bars) {
        if (b.alive <= 0) continue;
        c.drawImage(S.foot, b.x0 - 20, b.y0 + BAR_H - 6);
        c.drawImage(b.cv, b.x0 - BPAD, b.y0 - BPAD);
        if (b.flash > 0.05) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = b.flash * 0.25; c.drawImage(b.cv, b.x0 - BPAD, b.y0 - BPAD); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
      }
      // the Host
      for (let i = 0; i < links.n; i++) { const l = links.a[i]; c.globalAlpha = 1 - l.t * 2; c.strokeStyle = '#7dffb0'; c.lineWidth = 3; c.beginPath(); c.moveTo(l.a.x, l.a.y); c.lineTo(l.b.x, l.b.y); c.stroke(); c.globalAlpha = 1; }
      for (const e of g.en) if (e.alive) drawEnemy(c, e);
      if (g.courier) { const k = g.courier, sp = S.inv.courier; c.drawImage(sp.f[FR[Math.floor(t * 6) & 3]], k.x - sp.w / 2, k.y - sp.h / 2 + Math.sin(k.t * 5) * 5); }
      for (let i = 0; i < caps.n; i++) { const k = caps.a[i], im = S.cap[k.type]; c.save(); c.translate(k.x, k.y); c.rotate(Math.sin(k.t * 4) * 0.18); c.drawImage(im, -42, -48); c.restore(); }
      // light: beams, shots
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < beams.n; i++) { const q = beams.a[i]; if (q.t >= q.tele) { const w = q.w * (1.6 + 0.3 * Math.sin(t * 60)); c.drawImage(S.strip(C.beam), q.x - w / 2, q.y0, w, q.end - q.y0); c.drawImage(S.blob(C.beam), q.x - 40, q.end - 40, 80, 80); } }
      for (let i = 0; i < rails.n; i++) { const r = rails.a[i], w = 44 * (1 - r.t / 0.16); c.globalAlpha = 1 - r.t / 0.16; c.drawImage(S.strip(C.rail), r.x - w / 2, 0, w, PLAYER_Y - 40); }
      c.globalAlpha = 1;
      if (g.lanceFx.t < 0.3) { const k = 1 - g.lanceFx.t / 0.3, w = g.lanceFx.w * (1.2 + k * 1.6); c.globalAlpha = k; c.drawImage(S.strip(C.engine), g.lanceFx.x - w / 2, 0, w, PLAYER_Y - 40); c.globalAlpha = 1; }
      for (let i = 0; i < bolts.n; i++) { const b = bolts.a[i], im = b.img; c.drawImage(im, b.x - im.width / 2, b.y - im.height / 2); }
      for (let i = 0; i < shots.n; i++) { const s = shots.a[i], im = s.img; if (s.vx) { c.save(); c.translate(s.x, s.y); c.rotate(Math.atan2(s.vx, -s.vy)); c.drawImage(im, -im.width / 2, -im.height / 2); c.restore(); } else c.drawImage(im, s.x - im.width / 2, s.y - im.height / 2); }
      c.globalCompositeOperation = 'source-over';
      // where a shell will land
      for (let i = 0; i < bolts.n; i++) { const b = bolts.a[i]; if (b.type !== 'bomb') continue; const yy = Math.min(plateTop(b.tx), PLAYER_Y + 26); c.globalAlpha = 0.5 + 0.4 * Math.sin(t * 20); c.strokeStyle = C.ember; c.lineWidth = 3; c.beginPath(); c.ellipse(b.tx, yy, 46, 12, 0, 0, TAU); c.stroke(); c.globalAlpha = 1; }
      // the ship
      if (p.alive && (p.inv <= 0 || Math.sin(t * 30) > -0.3)) {
        const bank = clamp(Math.round(p.vx / 900 * 2) + 2, 0, 4), y = PLAYER_Y + p.recoil * 4;
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = 0.3; c.drawImage(S.soft(C.engine), p.x - 120, y - 70, 240, 200); c.globalAlpha = 1;
        const fl = S.flame[Math.floor(t * 30) % 3];
        c.drawImage(fl, p.x - 15 - 14, y + 34); c.drawImage(fl, p.x + 15 - 14, y + 34);
        if (p.echo > 0) { c.globalAlpha = 0.35; for (const s of [-130, 130]) c.drawImage(S.ship[0][2], p.x + s - 64, y - 58); c.globalAlpha = 1; }
        c.globalCompositeOperation = 'source-over';
        c.drawImage(p.hitT > 0.6 ? S.shipHit : S.ship[p.hull < p.hullMax ? 1 : 0][bank], p.x - 64, y - 58);
        if (p.charge > 0) { c.globalCompositeOperation = 'lighter'; const s2 = 20 + p.charge * 50; c.globalAlpha = 0.5 + p.charge * 0.5; c.drawImage(S.blob(C.engine), p.x - s2, y - 50 - s2, s2 * 2, s2 * 2); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
        if (p.aegis) { c.beginPath(); c.arc(p.x, y, 66 + Math.sin(t * 6) * 3, 0, TAU); c.strokeStyle = POWERS.aegis.color; c.lineWidth = 3; c.globalAlpha = 0.75; c.stroke(); c.globalAlpha = 1; }
      }
      drawParticles(c, false);
      pops.draw(c);
      if (p.stasis > 0) { c.fillStyle = 'rgba(80,120,255,0.07)'; c.fillRect(0, 0, W, H); }
      if (AG.demo) return;
      drawHud(c);
    }

    /* ---------- attract-mode pilot ---------- */
    function ai(ctl) {
      ctl.mx = 0; ctl.fire = false;
      const pad = ctl.pad || (ctl.pad = {}), hit = ctl.hit || (ctl.hit = {});
      if (!p.alive) return;
      let best = 0, bestCost = 1e9;
      for (let dx = -280; dx <= 280; dx += 40) {
        const x = clamp(p.x + dx, 70, W - 70);
        let risk = 0;
        const cover = plateTop(x) < GROUND_Y;
        for (let i = 0; i < bolts.n; i++) {
          const b = bolts.a[i], dy = PLAYER_Y - b.y; if (dy < -30 || dy > 420 || b.vy <= 0) continue;
          const tt = dy / b.vy, bx = b.type === 'bomb' ? b.tx : b.x + b.vx * tt, d = Math.abs(bx - x);
          if (cover && b.type !== 'bomb' && b.y < BAR_Y) continue;
          if (d < (b.type === 'bomb' ? 90 : 62)) risk += (1.4 - Math.min(1.2, tt)) * (b.type === 'bomb' ? 3 : 1.5);
        }
        for (let i = 0; i < beams.n; i++) { const q = beams.a[i]; if (Math.abs(q.x - x) < q.w / 2 + 50 && !cover) risk += 4; }
        for (const e of g.en) if (e.alive && e.y > 560 && (e.mode === 'dive' || e.mode === 'free') && Math.abs(e.x - x) < e.r + 70) risk += 2.5;
        let want = 1e9;
        for (let i = 0; i < caps.n; i++) if (caps.a[i].y > 420) want = Math.min(want, Math.abs(caps.a[i].x - x) * 0.6);
        if (want > 1e8) for (const e of g.en) { if (!e.alive || e.mode === 'enter' || e.cloak > 0.7) continue; const d = Math.abs(e.x + (e.mode === 'slot' ? F.dir * 20 : 0) - x) - e.y * 0.25; if (d < want) want = d; }
        if (want > 1e8) want = Math.abs(CX - x);
        const cost = risk * 400 + want + Math.abs(dx) * 0.15;
        if (cost < bestCost) { bestCost = cost; best = x; }
      }
      ctl.mx = clamp((best - p.x) / 40, -1, 1);
      ctl.fire = true; pad.a = true;
      if (bestCost > 1500 && g.bombs > 0 && bolts.n > 5) hit.b = true;
    }

    /* ---------- start ---------- */
    g.loop = 0; g.tier = 0; g.alive = 0; g.windT = 0; g.darkT = 0;
    g.diff = AG.demo ? 1 : save.diff;
    if (!up[p.gun]) p.gun = 'pulse';
    p.hullMax = 2 + up.hull; p.hull = p.hullMax;
    g.lives = 3 + up.ship + D().ships;
    g.debug.jump = (s, w) => { g.loop = 0; g.wave = clamp(w || 0, 0, WAVES - 1); g.sector = clamp(s, 0, SECTORS_N - 1); setArt(g.sector); buildBars(); startWave(); };
    g.debug.counts = () => ({ en: g.en.length, alive: g.alive, bolts: bolts.n, shots: shots.n, parts: PT.n });
    if (AG.demo) { beginSector(randi(0, SECTORS_N - 1)); g.wave = randi(0, 3); startWave(); if (chance(0.5)) p[pick(TIMED)] = 12; }
    else beginSector(save.reached % SECTORS_N);
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => SECTORS[g.sector].name.toLowerCase().replace(/\b\w/g, m => m.toUpperCase()) + ', wave ' + (g.wave + 1) + ' \u00b7 ' + g.kills + ' of the Host destroyed' + (g.loop ? ' \u00b7 long night ' + (g.loop + 1) : '')
    };
  }

  AG.games.push({
    id: 'lumen', title: 'Lumen Siege', music: 'lumen', bloom: 0.6,
    genre: 'Formation shooter',
    tagline: 'The Dusk Host is coming for the lights of Lumen. Hold five districts, wave after wave, behind bulwarks that chip and scorch, and keep the windows burning.',
    accent: '#ffb45c', accent2: '#6fe3ff',
    controls: [['Move', 'stick'], ['Fire \u00b7 hold', 'A'], ['Lance \u00b7 hold and release', 'X'], ['Flare: clears shots', 'B'], ['Change gun line', 'Y']],
    tips: 'Shoot the courier crossing the top for a capsule. New gun lines open as you hold each sector. Shots that reach the ground put the lights out.',
    create
  });
})();
