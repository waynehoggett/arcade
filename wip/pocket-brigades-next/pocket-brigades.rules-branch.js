'use strict';
/* Pocket Brigades: turn-based tactics on a diorama table. Two toy armies, the Cobalt Accord and the Ember Foundry,
   take turns moving over terrain, fighting, capturing towns for income and building at their factories. Take the
   enemy headquarters or destroy every enemy unit to win.

   Every unit, building, tree and ridge is a small voxel model authored in code and drawn by sprite stacking: the
   model's horizontal slices are stacked one art pixel apart under a squashed, rotatable camera. Each model is baked
   lazily into a turntable of 48 yaw frames (shaded against a light fixed in screen space, then outlined once), so a
   frame is one blit and the whole battlefield can turn. First playable: one map, five unit types per army; every
   number sits in the tables below so more maps, units and armies can be added. */
(function () {
  const { clamp, lerp, TAU, damp, smooth } = AG.u;
  const gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx, W = AG.W, H = AG.H;
  const ID = 'brigade';
  const TILE = 24, SQ = 0.75, YAWS = 48;            // art px per tile, camera squash, turntable frames
  let S = 4;                                        // screen px per art px: 4 normally, 3 when the table is side-on and would not fit

  /* ====================================================================================================
     RULES DATA
     ==================================================================================================== */
  const MOVES = { foot: 'On foot', wheels: 'Wheels', tracks: 'Tracks', air: 'Flying', none: 'Fixed' };
  const ALL1 = { foot: 1, wheels: 1, tracks: 1, air: 1 };
  const OPEN = { foot: 1, wheels: 2, tracks: 1, air: 1 };
  /* cost: movement points to enter, per movement type (missing = cannot enter; aircraft cross everything).
     cover / coverV: each point takes 10% off incoming damage at full strength, for troops on foot / for vehicles
     (aircraft never get cover). lift: how high a unit stands there, in art px.
     high: raised ground. Units with a ranged shot reach one tile further from it, anything firing down from it hits
       10% harder, and direct fire from it passes over woods and buildings (only other high ground gets in the way).
     low: a hollow. Direct fire from two or more tiles away cannot reach into it unless it comes from high ground,
       and ranged units firing out of it reach one tile less.
     blocks: stops direct fire that has to pass through this tile.  hide: troops on foot standing here cannot be
       picked out by direct fire from two or more tiles away.
     Field guns (indirect fire) and aircraft ignore high, low, blocks and hide altogether. */
  const TERRAIN = {
    plain:   { name: 'Open ground', cover: 1, coverV: 1, cost: OPEN },
    road:    { name: 'Road', cover: 0, coverV: 0, cost: ALL1 },
    bridge:  { name: 'Bridge', cover: 0, coverV: 0, cost: ALL1, lift: 2 },
    grass:   { name: 'Tall grass', cover: 2, coverV: 1, cost: OPEN, hide: true },
    woods:   { name: 'Woods', cover: 3, coverV: 1, cost: { foot: 1, wheels: 3, tracks: 2, air: 1 }, hide: true, blocks: true },
    hill:    { name: 'Hill', cover: 2, coverV: 2, cost: { foot: 2, wheels: 3, tracks: 2, air: 1 }, high: true, blocks: true, lift: 4 },
    ridge:   { name: 'Ridge', cover: 4, coverV: 4, cost: { foot: 2, air: 1 }, high: true, blocks: true, lift: 6 },
    hollow:  { name: 'Hollow', cover: 3, coverV: 3, cost: OPEN, low: true },
    water:   { name: 'River', cover: 0, coverV: 0, cost: { air: 1 } },
    town:    { name: 'Town', cover: 3, coverV: 2, cost: ALL1, building: true, blocks: true, income: 100, repair: 2 },
    barracks: { name: 'Barracks', cover: 3, coverV: 2, cost: ALL1, building: true, blocks: true, income: 0, builds: ['rifle', 'heavy', 'engineer'] },
    factory: { name: 'Factory', cover: 3, coverV: 2, cost: ALL1, building: true, blocks: true, income: 0, builds: ['scout', 'tank', 'gun', 'flak'] },
    airfield: { name: 'Airfield', cover: 1, coverV: 1, cost: ALL1, building: true, income: 0, builds: ['gunship', 'fighter'], repair: 2, repairAir: true },
    hq:      { name: 'Headquarters', cover: 4, coverV: 3, cost: ALL1, building: true, blocks: true, income: 100, hq: true },
    redoubt: { name: 'Redoubt', cover: 4, coverV: 3, cost: OPEN, raised: true },
    depot:   { name: 'Depot', cover: 2, coverV: 2, cost: ALL1, building: true, blocks: true, income: 100, repair: 2, raised: true }
  };
  const RULES = { capture: 20, luckLo: 0.95, luckHi: 1.1, dayLimit: 40, openingPay: 0.5, construct: true, highHit: 1.1, repair: 3 };
  const ARMY = [
    {
      id: 'cobalt', name: 'Cobalt Accord', short: 'Cobalt', col: '#7fb4e6', deep: '#2c4a6e', pale: '#cfe6ff', face: 0,
      units: { rifle: 'Picket Squad', heavy: 'Lancet Team', engineer: 'Sapper Crew', scout: 'Skimmer', tank: 'Rampart', gun: 'Farcaster', flak: 'Halo Battery', gunship: 'Kestrel', fighter: 'Dart', tower: 'Sentinel' }
    },
    {
      id: 'ember', name: 'Ember Foundry', short: 'Ember', col: '#f08a4b', deep: '#7a2f1c', pale: '#ffd9b0', face: Math.PI,
      units: { rifle: 'Stoker Gang', heavy: 'Rivet Crew', engineer: 'Tinker Gang', scout: 'Cinder Trike', tank: 'Crucible', gun: 'Kiln Mortar', flak: 'Spark Wagon', gunship: 'Bellows', fighter: 'Cinderwing', tower: 'Brazier' }
    }
  ];
  /* strength is 10 for every unit (held as 100 hit points). rmin/rmax: attack range in tiles. indirect units cannot
     fire after moving, never counterattack and ignore line of fire. Direct-fire units with rmax 2 can move and
     fire, but need a clear line (see TERRAIN) to hit anything two tiles away. shot: which attack animation plays. */
  const UNITS = {
    rifle:    { label: 'Rifle squad', cost: 100, move: 3, mt: 'foot', rmin: 1, rmax: 1, capture: true, shot: 'rifle', role: 'Cheap and steady. Takes buildings.' },
    heavy:    { label: 'Heavy team', cost: 300, move: 2, mt: 'foot', rmin: 1, rmax: 2, capture: true, shot: 'rocket', role: 'Slow hunters of anything on wheels or tracks, out to 2 tiles. Can take buildings.' },
    engineer: { label: 'Engineers', cost: 200, move: 3, mt: 'foot', rmin: 1, rmax: 1, build: true, repair: true, shot: 'rifle', role: 'Raise structures and field defences, repair the unit beside them, and blow up gun towers.' },
    scout:    { label: 'Scout car', cost: 400, move: 8, mt: 'wheels', rmin: 1, rmax: 1, shot: 'mg', role: 'Fast on roads. Runs down troops in the open and field guns.' },
    tank:     { label: 'Battle tank', cost: 700, move: 5, mt: 'tracks', rmin: 1, rmax: 2, shot: 'cannon', role: 'Leads the push with a 2-tile gun. Crushes light vehicles and field guns.' },
    gun:      { label: 'Field gun', cost: 600, move: 4, mt: 'tracks', rmin: 2, rmax: 4, indirect: true, shot: 'shell', role: 'Shells targets 2 to 4 tiles away over any obstacle. Helpless up close.' },
    flak:     { label: 'Flak track', cost: 500, move: 5, mt: 'tracks', rmin: 1, rmax: 2, shot: 'mg', role: 'Sweeps aircraft out of the sky from 2 tiles. Fair against troops.' },
    gunship:  { label: 'Gunship', cost: 900, move: 6, mt: 'air', rmin: 1, rmax: 1, shot: 'rocket', role: 'Flies over everything and hunts armour, guns and heavy teams.' },
    fighter:  { label: 'Fighter', cost: 800, move: 9, mt: 'air', rmin: 1, rmax: 1, shot: 'mg', role: 'Rules the air. Tears up gunships; barely scratches the ground.' },
    tower:    { label: 'Gun tower', cost: 500, move: 0, mt: 'none', rmin: 1, rmax: 2, fixed: true, shot: 'cannon', role: 'A fixed gun, range 1 to 2. Raised by engineers.' }
  };
  const ORDER = ['rifle', 'heavy', 'engineer', 'scout', 'tank', 'gun', 'flak', 'gunship', 'fighter'];        // everything a production building can turn out
  const TYPES = ['rifle', 'heavy', 'engineer', 'scout', 'tank', 'gun', 'flak', 'gunship', 'fighter', 'tower'];
  /* base damage in percent of full strength: DMG[attacker][defender]; 0 means it cannot attack that unit at all.
     The table is built so that every unit has something it hard counters and something that hard counters it
     (see COUNTERS below, worked out from the table). */
  const DMG = {
    //          rifle heavy engin scout tank  gun   flak  gunsh fight tower
    rifle:    { rifle: 55, heavy: 75, engineer: 75, scout: 18, tank: 5,  gun: 35, flak: 15, gunship: 12, fighter: 0,  tower: 10 },
    heavy:    { rifle: 30, heavy: 50, engineer: 45, scout: 75, tank: 85, gun: 60, flak: 75, gunship: 0,  fighter: 0,  tower: 75 },
    engineer: { rifle: 25, heavy: 25, engineer: 30, scout: 8,  tank: 2,  gun: 15, flak: 8,  gunship: 0,  fighter: 0,  tower: 85 },
    scout:    { rifle: 85, heavy: 45, engineer: 85, scout: 40, tank: 8,  gun: 80, flak: 30, gunship: 15, fighter: 0,  tower: 12 },
    tank:     { rifle: 65, heavy: 40, engineer: 70, scout: 85, tank: 55, gun: 85, flak: 75, gunship: 10, fighter: 0,  tower: 50 },
    gun:      { rifle: 90, heavy: 85, engineer: 90, scout: 60, tank: 50, gun: 70, flak: 65, gunship: 0,  fighter: 0,  tower: 80 },
    flak:     { rifle: 60, heavy: 45, engineer: 65, scout: 45, tank: 12, gun: 40, flak: 40, gunship: 90, fighter: 80, tower: 20 },
    gunship:  { rifle: 60, heavy: 80, engineer: 75, scout: 60, tank: 80, gun: 85, flak: 20, gunship: 50, fighter: 15, tower: 60 },
    fighter:  { rifle: 10, heavy: 10, engineer: 10, scout: 20, tank: 5,  gun: 20, flak: 10, gunship: 90, fighter: 55, tower: 10 },
    tower:    { rifle: 80, heavy: 40, engineer: 40, scout: 85, tank: 45, gun: 55, flak: 50, gunship: 35, fighter: 20, tower: 30 }
  };
  /* a hard counter: a deals at least 75 to d, and d can answer with 45 or less (an indirect unit is never answered and never answers) */
  function hardCounter(a, d) { return DMG[a][d] >= 75 && (UNITS[a].indirect || UNITS[d].indirect ? 0 : DMG[d][a]) <= 45; }
  const COUNTERS = {};
  for (const a of TYPES) COUNTERS[a] = { beats: TYPES.filter(d => d !== a && hardCounter(a, d)), fears: TYPES.filter(d => d !== a && hardCounter(d, a)) };
  /* what engineers can raise. They start the work as their action, standing on open ground or tall grass; the
     structure stands at the start of their army's next turn if they are still on the tile (walking off abandons it
     and the money). near: a production building, which must go up beside a building the army already owns.
     A gun tower is a unit: when it stands, the engineers step out onto a free tile next to it. */
  const STRUCTS = {
    redoubt:  { label: 'Redoubt', cost: 200, role: 'Earthworks: heavy cover for whoever stands in them.' },
    tower:    { label: 'Gun tower', cost: 500, role: 'A fixed gun, range 1 to 2 (3 from a hill).' },
    depot:    { label: 'Depot', cost: 400, role: 'Pays 100 a day and repairs ground units like a town.' },
    barracks: { label: 'Barracks', cost: 600, near: true, role: 'Trains troops on foot.' },
    factory:  { label: 'Factory', cost: 900, near: true, role: 'Builds vehicles.' },
    airfield: { label: 'Airfield', cost: 1200, near: true, role: 'Builds and repairs aircraft.' }
  };
  const STRUCT_ORDER = ['redoubt', 'tower', 'depot', 'barracks', 'factory', 'airfield'];
  const PLURAL = { rifle: 'Rifles', heavy: 'Heavy teams', engineer: 'Engineers', scout: 'Scout cars', tank: 'Tanks', gun: 'Field guns', flak: 'Flak tracks', gunship: 'Gunships', fighter: 'Fighters', tower: 'Gun towers' };
  /* the words for a unit's match-ups, e.g. { beats: 'Scout cars, Field guns', fears: 'Heavy teams' } */
  function matchups(type) {
    const say = list => list.filter(k => k !== 'tower' || RULES.construct).map(k => PLURAL[k]).join(', ');
    return { beats: say(COUNTERS[type].beats), fears: say(COUNTERS[type].fears) };
  }
  /* maps: ASCII rows plus a legend. units: [team, type, x, y, strength?]. demo: a mid-battle set-up for the attract mode. */
  const LEGEND = {
    '.': ['plain'], '=': ['road'], '#': ['bridge'], '~': ['water'], 'w': ['woods'], '^': ['ridge'], 'g': ['grass'], 'h': ['hill'], 'u': ['hollow'],
    't': ['town', -1], 'c': ['town', 0], 'e': ['town', 1], 'f': ['factory', -1], 'F': ['factory', 0], 'G': ['factory', 1],
    'b': ['barracks', -1], 'B': ['barracks', 0], 'R': ['barracks', 1], 'a': ['airfield', -1], 'A': ['airfield', 0], 'Z': ['airfield', 1],
    'C': ['hq', 0], 'E': ['hq', 1]
  };
  const MAPS = [{
    name: 'Millrace Crossing',
    rows: [
      '..^....w.~~....^^.',
      '...ww..g.~~.e.gw..',
      '..t.u.t==##===G=E.',
      '.^^..a.w.~~wg=..R.',
      '.w.gw.^u~~~.h=w.e.',
      '.g.^.wht##====.w.g',
      'g.w.====##thw.^.g.',
      '.c.w=h.~~~u^.wg.w.',
      '.B..=gw~~.w.a..^^.',
      '.C=F===##==t.u.t..',
      '..wg.c.~~.g..ww...',
      '.^^....~~.w....^..'
    ],
    funds: [0, 0],
    units: [[0, 'rifle', 2, 8], [0, 'rifle', 4, 10], [0, 'engineer', 2, 10], [0, 'scout', 5, 9], [0, 'tank', 4, 8],
            [1, 'rifle', 15, 3], [1, 'rifle', 13, 1], [1, 'engineer', 15, 1], [1, 'scout', 12, 2], [1, 'tank', 13, 3]],
    demo: {
      funds: [500, 500], day: 6,
      own: [[2, 2, 0], [6, 2, 0], [7, 5, 0], [5, 3, 0], [15, 9, 1], [11, 9, 1], [10, 6, 1], [12, 8, 1]],
      units: [[0, 'tank', 7, 6, 9], [0, 'tank', 5, 4, 10], [0, 'scout', 5, 6, 8], [0, 'gun', 6, 5, 10], [0, 'rifle', 7, 5, 10], [0, 'heavy', 6, 6, 7], [0, 'rifle', 6, 9, 10], [0, 'scout', 7, 2, 10], [0, 'flak', 4, 6, 10], [0, 'engineer', 2, 10, 10], [0, 'gunship', 8, 4, 10],
              [1, 'tank', 10, 5, 10], [1, 'tank', 12, 7, 8], [1, 'scout', 12, 5, 9], [1, 'gun', 11, 6, 10], [1, 'rifle', 10, 6, 10], [1, 'heavy', 11, 5, 8], [1, 'rifle', 11, 2, 10], [1, 'scout', 10, 9, 10], [1, 'flak', 13, 5, 10], [1, 'engineer', 15, 1, 10], [1, 'gunship', 9, 7, 10]]
    }
  }];

  /* ====================================================================================================
     VOXEL MODELS AND THE SPRITE-STACK BAKER
     ==================================================================================================== */
  function hexv(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function rgba(h, a) { const A = hexv(h); return 'rgba(' + A[0] + ',' + A[1] + ',' + A[2] + ',' + a + ')'; }
  function rgb32(r, g, b) { return ((255 << 24) | (clamp(b | 0, 0, 255) << 16) | (clamp(g | 0, 0, 255) << 8) | clamp(r | 0, 0, 255)) >>> 0; }
  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  /* palette: every entry bakes to four hue-shifted tones, cool in shadow and warm in light. kind 1 glows, kind 2 is glass. */
  const PAL = [null], PI = {};
  function ink(name, hex, kind) { const c = hexv(hex); PI[name] = PAL.length; PAL.push({ r: c[0], g: c[1], b: c[2], kind: kind || 0, hex }); }
  // shared metals and kit
  ink('tyre', '#2b2a31'); ink('steel', '#5d6470'); ink('steelL', '#8e96a0'); ink('gun', '#3c4250'); ink('soot', '#211c20');
  ink('wood', '#86643f'); ink('woodD', '#5d422c'); ink('skin', '#d8a47c'); ink('boot', '#2f2b31'); ink('base', '#5a5a3b');
  // Cobalt Accord: blue-grey plate, pale panels, cyan lamps
  ink('c1', '#5b7da3'); ink('c2', '#3e5878'); ink('c3', '#8fafcd'); ink('c4', '#e3ebf2'); ink('cu', '#4a6688');
  ink('cg', '#6fc6de', 2); ink('ce', '#b4f6ff', 1);
  // Ember Foundry: rust red, brass, copper coils, furnace glow
  ink('e1', '#a9482d'); ink('e2', '#742f20'); ink('e3', '#c9913a'); ink('e4', '#ecd596'); ink('eu', '#8f3a2b');
  ink('eo', '#d56d2c'); ink('ee', '#ffbe55', 1);
  // nature
  ink('l1', '#5f7b3a'); ink('l2', '#48652f'); ink('l3', '#7f9042'); ink('l4', '#b08a36'); ink('l5', '#8d5e2c'); ink('l6', '#a9692f');
  ink('p1', '#3b5d41'); ink('p2', '#2c4936'); ink('p3', '#4f7248'); ink('trunk', '#4c392c');
  ink('r1', '#7f766a'); ink('r2', '#625952'); ink('r3', '#9a907c'); ink('g1', '#6c8042'); ink('g2', '#59703a');
  // buildings: ro (roof) and tr (trim) are recoloured for whoever owns the building
  ink('w1', '#cfbf9f'); ink('w2', '#ad9c80'); ink('b1', '#93604a'); ink('b2', '#7a4d3d'); ink('cn', '#918c85'); ink('cnD', '#6e6a68');
  ink('ro', '#7d776f'); ink('tr', '#a59d90'); ink('roC', '#4d7cb0'); ink('trC', '#a9c6e2'); ink('roE', '#b9502f'); ink('trE', '#d9a445');
  ink('win', '#ffd98a', 1); ink('dr', '#33272a');
  const NPAL = PAL.length;
  const KIND = new Uint8Array(NPAL); for (let i = 1; i < NPAL; i++) KIND[i] = PAL[i].kind;
  function toneTable(dim) {
    const T = [[0.5, 0.5, 0.66, -3, -2, 12], [0.74, 0.75, 0.84, 0, 0, 5], [1, 1, 1, 0, 0, 0], [1.13, 1.1, 0.98, 18, 13, 2]];
    const out = new Uint32Array(NPAL * 4);
    for (let i = 1; i < NPAL; i++) {
      const p = PAL[i];
      for (let t = 0; t < 4; t++) {
        const q = T[p.kind === 1 ? Math.max(2, t) : t];
        let r = p.r * q[0] + q[3], g = p.g * q[1] + q[4], b = p.b * q[2] + q[5];
        if (p.kind === 2 && t === 3) { r = 235; g = 250; b = 255; }
        if (dim) { const y = r * 0.3 + g * 0.55 + b * 0.15, k = p.kind === 1 ? 0.5 : 0.62; r = lerp(r, y, k) * 0.6 + 14; g = lerp(g, y, k) * 0.6 + 14; b = lerp(b, y, k) * 0.62 + 22; }
        out[i * 4 + t] = rgb32(r, g, b);
      }
    }
    return out;
  }
  const TONE = toneTable(false), TONE_DIM = toneTable(true);
  const IDENT = new Uint8Array(NPAL); for (let i = 0; i < NPAL; i++) IDENT[i] = i;
  function remapOf(pairs) { const m = IDENT.slice(); for (const k in pairs) m[PI[k]] = PI[pairs[k]]; return m; }
  /* how a model is coloured: plain, dimmed (a unit that has acted), or a building in its owner's colours */
  const VAR = {
    n: { key: 'n', tab: TONE, map: IDENT }, d: { key: 'd', tab: TONE_DIM, map: IDENT },
    o0: { key: 'o0', tab: TONE, map: remapOf({ ro: 'roC', tr: 'trC' }) }, o1: { key: 'o1', tab: TONE, map: remapOf({ ro: 'roE', tr: 'trE' }) }
  };
  const ownVar = o => (o === 0 ? VAR.o0 : o === 1 ? VAR.o1 : VAR.n);

  /* ---- a small voxel builder. x runs along the model's length (its front faces +x), y across, z up ---- */
  function Vox(w, l, h) { this.w = w; this.l = l; this.h = h; this.d = new Uint8Array(w * l * h); }
  const VP = Vox.prototype;
  VP.get = function (x, y, z) { return x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.l || z >= this.h ? 0 : this.d[(z * this.l + y) * this.w + x]; };
  VP.set = function (x, y, z, c) { if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.l || z >= this.h) return; this.d[(z * this.l + y) * this.w + x] = c ? PI[c] : 0; };
  VP.box = function (x0, y0, z0, x1, y1, z1, c) { for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, z, c); return this; };
  VP.ell = function (cx, cy, cz, rx, ry, rz, c) {
    for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++) for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const a = (x - cx) / rx, b = (y - cy) / ry, e = (z - cz) / rz;
      if (a * a + b * b + e * e <= 1) this.set(x, y, z, c);
    }
    return this;
  };
  VP.cyl = function (cx, cy, z0, z1, r, c) {     // upright cylinder
    for (let z = z0; z <= z1; z++) for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) this.set(x, y, z, c);
    return this;
  };
  VP.rod = function (axis, a0, a1, cb, cz, r, c) {     // lying cylinder along 'x' or 'y'; cb is its centre on the other ground axis
    for (let a = a0; a <= a1; a++) for (let b = Math.floor(cb - r); b <= Math.ceil(cb + r); b++) for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++)
      if ((b - cb) * (b - cb) + (z - cz) * (z - cz) <= r * r) { if (axis === 'x') this.set(a, b, z, c); else this.set(b, a, z, c); }
    return this;
  };
  VP.wedge = function (x0, y0, z0, x1, y1, z1, dir, c) {   // a ramp: full height on the side away from dir, falling to z0 towards it
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = dir === '+x' ? (x1 - x) / (x1 - x0 || 1) : dir === '-x' ? (x - x0) / (x1 - x0 || 1) : dir === '+y' ? (y1 - y) / (y1 - y0 || 1) : (y - y0) / (y1 - y0 || 1);
      const top = z0 + Math.round(t * (z1 - z0));
      for (let z = z0; z <= top; z++) this.set(x, y, z, c);
    }
    return this;
  };
  VP.gable = function (x0, y0, z0, x1, y1, rise, axis, c) {   // pitched roof with its ridge along 'x' or 'y'
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = axis === 'x' ? 1 - Math.abs(y - (y0 + y1) / 2) / ((y1 - y0) / 2 + 0.5) : 1 - Math.abs(x - (x0 + x1) / 2) / ((x1 - x0) / 2 + 0.5);
      const top = z0 + Math.floor(t * rise);
      for (let z = z0; z <= top; z++) this.set(x, y, z, c);
    }
    return this;
  };
  VP.mirror = function () {     // copy the y < half side across, for vehicles built one side at a time
    const { w, l, h, d } = this;
    for (let z = 0; z < h; z++) for (let y = 0; y < (l >> 1); y++) for (let x = 0; x < w; x++) { const c = d[(z * l + y) * w + x]; if (c) d[(z * l + (l - 1 - y)) * w + x] = c; }
    return this;
  };
  VP.paint = function (fn, c) {    // recolour the occupied voxels that fn picks
    const { w, l, h, d } = this, ci = PI[c];
    for (let z = 0; z < h; z++) for (let y = 0; y < l; y++) for (let x = 0; x < w; x++) { const i = (z * l + y) * w + x; if (d[i] && fn(x, y, z, d[i])) d[i] = ci; }
    return this;
  };
  VP.skin = function (x, y, z) { return !this.get(x - 1, y, z) || !this.get(x + 1, y, z) || !this.get(x, y - 1, z) || !this.get(x, y + 1, z); };

  /* ---- baking ---- */
  const LX = -0.6, LY = 0.22, LZ = 0.77;      // the light, fixed in SCREEN space: from the left, a little in front, high
  const SHX = 0.7, SHY = -0.2;                // where one slice of height throws its shadow, in art px (long afternoon shadows)
  const OUTLINE = rgb32(28, 21, 32), SHADOW = ((118 << 24) | (40 << 16) | (18 << 8) | 24) >>> 0;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  function makeModel(v, o) {
    o = o || {};
    const { w, l, h, d } = v, n = w * l * h;
    const nx = new Float32Array(n), ny = new Float32Array(n), nz = new Float32Array(n), top = new Uint8Array(n);
    // a normal per voxel: the sum of the directions that lead to empty cells (the ground counts as solid)
    for (let z = 0; z < h; z++) for (let y = 0; y < l; y++) for (let x = 0; x < w; x++) {
      const i = (z * l + y) * w + x;
      if (!d[i]) continue;
      let sx = 0, sy = 0, sz = 0;
      for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if (z + c < 0) continue;
        if (!v.get(x + a, y + b, z + c)) { sx += a; sy += b; sz += c; }
      }
      const m = Math.hypot(sx, sy, sz);
      if (m < 0.01) nz[i] = 1; else { nx[i] = sx / m; ny[i] = sy / m; nz[i] = sz / m; }
      // bit 0: open to the sky. bits 1-4: something stands one step up on that side (it shades this voxel when the light is behind it)
      top[i] = (v.get(x, y, z + 1) ? 0 : 1) | (v.get(x - 1, y, z + 1) ? 2 : 0) | (v.get(x + 1, y, z + 1) ? 4 : 0) | (v.get(x, y - 1, z + 1) ? 8 : 0) | (v.get(x, y + 1, z + 1) ? 16 : 0);
    }
    let tall = 0; for (let i = 0; i < n; i++) if (d[i]) tall = Math.max(tall, Math.floor(i / (w * l)) + 1);
    const R = Math.ceil(Math.hypot(w, l) / 2) + 1, ry = Math.ceil(R * SQ), zb = o.zb || 0;
    const ex = Math.ceil((h + zb) * SHX) + 1, ey = Math.ceil((h + zb) * -SHY) + 1;
    return {
      v, nx, ny, nz, top, R, ry, tall, zb,
      cw: R * 2 + 3, ch: ry * 2 + h + 3, ocx: R + 1, ocy: h + ry,              // frame cell and where the ground centre sits in it
      scw: R * 2 + 3 + ex, sch: ry * 2 + 3 + ey, socx: R + 1, socy: ry + 1 + ey,    // the same for its shadow
      atl: {}, sh: null, img: null, b32: null, mark: null
    };
  }
  /* one slice, inverse-mapped with nearest sampling around symmetric centres, shaded as it is written */
  function rasterSlice(M, V, ca, sa, z, buf, bw, ox, oy) {
    const v = M.v, w = v.w, l = v.l, d = v.d, hx = (w - 1) / 2, hy = (l - 1) / 2, R = M.R, ry = M.ry, tab = V.tab, map = V.map, tp = M.top;
    const lx = LX * ca + LY * sa, ly = -LX * sa + LY * ca;     // the screen light, turned into the model's frame
    const lbit = Math.abs(lx) > Math.abs(ly) ? (lx < 0 ? 2 : 4) : (ly < 0 ? 8 : 16), base = z * w * l;
    for (let py = -ry; py <= ry; py++) {
      const dy = py / SQ, row = (oy + py) * bw + ox;
      for (let px = -R; px <= R; px++) {
        const mx = Math.round(px * ca + dy * sa + hx), my = Math.round(-px * sa + dy * ca + hy);
        if (mx < 0 || my < 0 || mx >= w || my >= l) continue;
        const i = base + my * w + mx, c = d[i];
        if (!c) continue;
        const k = KIND[c], dl = M.nx[i] * lx + M.ny[i] * ly + M.nz[i] * LZ, t = tp[i];
        let tone;
        if (k === 1) tone = 3;
        else if (k === 2) tone = dl > 0.62 ? 3 : (t & 1) ? 2 : 1;
        else {
          const val = (t & 1) ? 0.55 + 0.45 * dl - ((t & lbit) ? 0.24 : 0) : 0.42 + 0.45 * dl;
          tone = val > 0.8 ? 3 : val > 0.52 ? 2 : val > 0.3 ? 1 : 0;
        }
        buf[row + px] = tab[map[c] * 4 + tone];
      }
    }
  }
  function bakeFrame(M, V, A, k) {
    const a = k * TAU / YAWS, ca = Math.cos(a), sa = Math.sin(a), cw = M.cw, ch = M.ch;
    if (!M.img) { M.img = new ImageData(cw, ch); M.b32 = new Uint32Array(M.img.data.buffer); M.mark = new Uint8Array(cw * ch); }
    const b = M.b32, mark = M.mark;
    b.fill(0);
    for (let z = 0; z < M.v.h; z++) rasterSlice(M, V, ca, sa, z, b, cw, M.ocx, M.ocy - z);
    // one dark outline around the finished silhouette
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const i = y * cw + x;
      mark[i] = !b[i] && ((x > 0 && b[i - 1]) || (x < cw - 1 && b[i + 1]) || (y > 0 && b[i - cw]) || (y < ch - 1 && b[i + cw])) ? 1 : 0;
    }
    for (let i = 0; i < b.length; i++) if (mark[i]) b[i] = OUTLINE;
    A.x.putImageData(M.img, (k % 8) * cw, (k >> 3) * ch);
    A.done[k] = 1;
  }
  /* the frame atlas for a model in one colouring; bakes frame k on first use */
  function frame(M, V, k) {
    let A = M.atl[V.key];
    if (!A) { const c = mk(M.cw * 8, M.ch * 6); A = M.atl[V.key] = { c, x: c.getContext('2d'), done: new Uint8Array(YAWS) }; }
    if (!A.done[k]) bakeFrame(M, V, A, k);
    return A.c;
  }
  /* ground shadow: every slice's footprint thrown along the light and merged, with a dithered rim */
  function shadowFrame(M, k) {
    let A = M.sh;
    if (!A) { const c = mk(M.scw * 8, M.sch * 6); A = M.sh = { c, x: c.getContext('2d'), done: new Uint8Array(YAWS), img: new ImageData(M.scw, M.sch), m: new Uint8Array(M.scw * M.sch) }; A.b = new Uint32Array(A.img.data.buffer); }
    if (A.done[k]) return A.c;
    const a = k * TAU / YAWS, ca = Math.cos(a), sa = Math.sin(a), v = M.v, w = v.w, l = v.l, d = v.d, hx = (w - 1) / 2, hy = (l - 1) / 2, R = M.R, ry = M.ry, bw = M.scw, bh = M.sch, m = A.m;
    m.fill(0);
    for (let z = 0; z < M.tall; z++) {
      const ox = M.socx + Math.round((z + M.zb) * SHX), oy = M.socy + Math.round((z + M.zb) * SHY), base = z * w * l;
      for (let py = -ry; py <= ry; py++) {
        const dy = py / SQ, row = (oy + py) * bw + ox;
        for (let px = -R; px <= R; px++) {
          const mx = Math.round(px * ca + dy * sa + hx), my = Math.round(-px * sa + dy * ca + hy);
          if (mx < 0 || my < 0 || mx >= w || my >= l) continue;
          if (d[base + my * w + mx]) m[row + px] = 1;
        }
      }
    }
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      if (!m[i]) { A.b[i] = 0; continue; }
      const inner = x > 0 && x < bw - 1 && y > 0 && y < bh - 1 && m[i - 1] && m[i + 1] && m[i - bw] && m[i + bw];
      A.b[i] = inner || BAYER[(x & 3) + (y & 3) * 4] < 8 ? SHADOW : 0;
    }
    A.x.putImageData(A.img, (k % 8) * bw, (k >> 3) * bh);
    A.done[k] = 1;
    return A.c;
  }
  /* the separate slices of one frame, stacked down a strip: used when a unit is assembled or blown apart */
  function sliceStrip(M, V, k) {
    const a = k * TAU / YAWS, ca = Math.cos(a), sa = Math.sin(a), sh = M.ry * 2 + 1, cw = M.cw, n = M.tall;
    const img = new ImageData(cw, sh * n), b = new Uint32Array(img.data.buffer);
    for (let z = 0; z < n; z++) rasterSlice(M, V, ca, sa, z, b, cw, M.ocx, z * sh + M.ry);
    const c = mk(cw, sh * n); c.getContext('2d').putImageData(img, 0, 0);
    return { c, sh, n, k };
  }

  /* ====================================================================================================
     THE MODELS. Units face +x. Two-part units keep the turret in its own grid, centred on its pivot.
     ==================================================================================================== */
  /* a little figure, 2x2 in plan, facing +x. Kept slim and banded (dark legs, coat, bare face,
     pale helmet) and seven slices tall, so that a squad still reads as separate soldiers once the stack is turned and outlined. */
  function figure(v, x, y, z, coat, helm, o) {
    o = o || {};
    v.box(x, y, z, x + 1, y + 1, z, 'boot');
    v.box(x, y, z + 1, x, y + 1, z + 1, o.legs || 'boot');             // legs, one voxel deep so the feet stick out
    v.box(x, y, z + 2, x + 1, y + 1, z + 4, coat);
    v.box(x, y - 1, z + 3, x, y - 1, z + 4, coat); v.box(x, y + 2, z + 3, x, y + 2, z + 4, coat);    // thin arms
    v.set(x + 1, y - 1, z + 3, 'skin'); v.set(x + 1, y + 2, z + 3, 'skin');                           // hands
    if (o.belt) v.box(x, y, z + 2, x + 1, y + 1, z + 2, o.belt);
    v.box(x, y, z + 5, x + 1, y + 1, z + 5, 'skin');                   // head
    v.box(x, y, z + 6, x + 1, y + 1, z + 6, helm);
    if (o.pack) v.box(x - 1, y, z + 3, x - 1, y + 1, z + 4, o.pack);
    if (o.gun) v.box(x + 1, y + 2, z + 4, x + 1 + o.gun, y + 2, z + 4, 'gun');
    if (o.brim) { v.box(x - 1, y - 1, z + 6, x + 2, y + 2, z + 6, helm); v.box(x, y, z + 7, x + 1, y + 1, z + 7, o.brim); }     // a wide hat with a crown
    if (o.stripe) v.box(x, y, z + 6, x + 1, y, z + 6, o.stripe);
  }
  function stand(v, cx, cy, rx, ry, rim) { v.ell(cx, cy, 0, rx, ry, 0.9, rim); v.ell(cx, cy, 0, rx - 1.3, ry - 1.3, 0.9, 'base'); }
  function tracks(v, len, belt, guard, hub, step) {
    v.box(0, 0, 0, len - 1, 2, 2, belt);
    for (let y = 0; y <= 2; y++) { v.set(0, y, 0, 0); v.set(len - 1, y, 0, 0); }
    v.box(1, 0, 3, len - 2, 2, 3, guard);
    for (let x = 2; x < len - 1; x += step) { v.set(x, 0, 1, hub); v.set(x, 0, 0, 'steel'); }
  }

  const BUILD = {
    /* ---------- Cobalt Accord: crisp plate, long guns, aerials and dishes ---------- */
    c_rifle() {
      const v = new Vox(16, 14, 12);
      stand(v, 7.5, 6.5, 7.6, 6.6, 'c1');
      figure(v, 10, 6, 1, 'c1', 'c4', { gun: 3, stripe: 'ce', legs: 'c2' });
      figure(v, 4, 2, 1, 'c1', 'c4', { gun: 2, legs: 'c2' });
      figure(v, 4, 10, 1, 'c1', 'c4', { gun: 2, pack: 'steel', legs: 'c2' });
      v.box(3, 11, 5, 3, 11, 10, 'gun'); v.set(3, 11, 11, 'ce');                   // the radio aerial
      return { hull: makeModel(v), muz: [6, 5], top: 9 };
    },
    c_heavy() {
      const v = new Vox(18, 14, 9);
      stand(v, 8.5, 6.5, 8.6, 6.6, 'c1');
      v.box(9, 6, 1, 10, 7, 3, 'gun'); v.set(8, 5, 1, 'gun'); v.set(11, 5, 1, 'gun'); v.set(8, 8, 1, 'gun'); v.set(11, 8, 1, 'gun');   // tripod
      v.box(5, 6, 4, 15, 7, 5, 'c3'); v.box(13, 6, 4, 14, 7, 5, 'c4'); v.box(15, 6, 4, 15, 7, 5, 'ce'); v.box(4, 5, 3, 5, 8, 6, 'gun');   // launch tube
      v.box(8, 5, 6, 9, 5, 6, 'cg');
      figure(v, 2, 6, 1, 'c1', 'c4', { stripe: 'ce', legs: 'c2' });
      figure(v, 7, 10, 1, 'c1', 'c4', { pack: 'steel', legs: 'c2' });
      v.box(11, 10, 1, 13, 12, 2, 'c2'); v.box(11, 11, 3, 13, 11, 3, 'c4');
      return { hull: makeModel(v), muz: [8, 6], top: 8 };
    },
    c_scout() {
      const v = new Vox(16, 10, 11);
      v.rod('y', 0, 1, 3.5, 1.5, 2, 'tyre'); v.rod('y', 0, 1, 11.5, 1.5, 2, 'tyre');
      v.box(3, 0, 1, 4, 0, 2, 'steelL'); v.box(11, 0, 1, 12, 0, 2, 'steelL');
      v.box(0, 2, 2, 13, 4, 4, 'c1'); v.box(0, 2, 1, 14, 4, 1, 'c2');
      v.wedge(12, 2, 2, 15, 4, 4, '+x', 'c1');
      v.box(4, 2, 5, 9, 4, 6, 'c1'); v.box(5, 2, 6, 8, 2, 6, 'cg');               // cabin and side glass
      v.box(0, 2, 5, 3, 4, 5, 'c2');
      v.box(15, 2, 2, 15, 3, 2, 'ce');                                             // headlamp
      v.mirror();
      v.box(10, 3, 5, 10, 6, 5, 'cg'); v.box(9, 3, 6, 9, 6, 6, 'cg');              // windscreen
      v.box(4, 2, 7, 8, 7, 7, 'c3'); v.box(4, 4, 7, 8, 5, 7, 'c4');                // roof with a pale stripe
      v.box(6, 4, 8, 11, 5, 8, 'gun'); v.box(5, 4, 8, 6, 5, 8, 'steel');           // roof gun
      v.box(1, 6, 6, 1, 7, 9, 'gun'); v.box(1, 6, 10, 1, 7, 10, 'ce');             // whip aerial
      v.box(1, 2, 6, 2, 3, 6, 'steelL');
      return { hull: makeModel(v), muz: [7, 9], top: 10 };
    },
    c_tank() {
      const v = new Vox(18, 12, 6);
      tracks(v, 18, 'tyre', 'c2', 'steelL', 3);
      v.box(7, 0, 3, 8, 2, 3, 'c4');                                               // pale recognition band
      v.mirror();
      v.box(1, 3, 1, 16, 8, 3, 'c2'); v.box(2, 2, 4, 13, 9, 4, 'c1');
      v.wedge(14, 2, 3, 17, 9, 4, '+x', 'c1');
      v.box(0, 3, 2, 1, 8, 4, 'c2'); v.box(2, 4, 5, 4, 7, 5, 'c2'); v.box(3, 4, 5, 3, 7, 5, 'gun');
      v.box(0, 2, 4, 0, 3, 4, 'gun'); v.box(0, 8, 4, 0, 9, 4, 'gun');
      v.set(17, 3, 3, 'ce'); v.set(17, 8, 3, 'ce');
      const t = new Vox(28, 8, 7);
      t.box(10, 1, 0, 16, 6, 1, 'c1'); t.wedge(17, 1, 0, 18, 6, 1, '+x', 'c1'); t.box(8, 2, 0, 9, 5, 1, 'c2');
      t.box(11, 2, 2, 14, 5, 2, 'c3'); t.box(12, 3, 2, 13, 4, 2, 'c2');
      t.box(17, 3, 1, 25, 4, 1, 'c3'); t.box(25, 2, 1, 26, 5, 1, 'gun'); t.box(17, 3, 1, 18, 4, 1, 'c2');   // the long gun and its brake
      t.box(9, 5, 2, 9, 6, 5, 'gun'); t.box(9, 5, 6, 9, 6, 6, 'ce'); t.box(10, 1, 2, 11, 2, 3, 'c4');       // aerial and sight box
      return { hull: makeModel(v), tur: makeModel(t, { zb: 5 }), piv: [0.5, 0, 5], muz: [13, 6], top: 9 };
    },
    c_gun() {
      const v = new Vox(18, 12, 9);
      tracks(v, 18, 'tyre', 'c2', 'steelL', 3);
      v.mirror();
      v.box(1, 3, 1, 16, 8, 2, 'c2'); v.box(1, 2, 3, 16, 9, 3, 'c1');
      v.box(12, 2, 4, 15, 5, 5, 'c1'); v.box(16, 2, 4, 16, 5, 4, 'cg'); v.box(12, 2, 6, 15, 5, 6, 'c3');    // offset cab
      v.box(12, 7, 4, 15, 9, 4, 'c2'); v.set(13, 8, 5, 'c4'); v.set(15, 8, 5, 'c4');                         // shell rack
      v.box(0, 2, 1, 0, 9, 3, 'gun');                                                                         // recoil spade
      v.box(2, 9, 4, 2, 10, 6, 'steel'); v.ell(2.5, 9.5, 7.4, 1.9, 1.9, 0.9, 'c4'); v.set(2, 9, 8, 'ce');   // range dish
      const t = new Vox(32, 6, 9);
      t.box(13, 0, 0, 18, 5, 1, 'c2'); t.box(14, 0, 2, 17, 0, 3, 'c1'); t.box(14, 5, 2, 17, 5, 3, 'c1'); t.box(12, 1, 1, 14, 4, 3, 'gun');
      for (let i = 0; i <= 14; i++) { const z = 2 + Math.floor(i / 3.6); t.box(14 + i, 2, z, 14 + i, 3, z + 1, i > 12 ? 'gun' : i % 5 === 4 ? 'c4' : 'c3'); }
      t.box(27, 1, 5, 28, 4, 6, 'gun');
      return { hull: makeModel(v), tur: makeModel(t, { zb: 4 }), piv: [-2, 0, 4], muz: [13, 11], top: 11 };
    },
    /* ---------- Ember Foundry: riveted round hulls, smokestacks, coil emitters ---------- */
    e_rifle() {
      const v = new Vox(16, 14, 12);
      stand(v, 7.5, 6.5, 7.6, 6.6, 'e1');
      figure(v, 8, 2, 1, 'e1', 'e3', { gun: 2, brim: 'e4', legs: 'e2' });
      figure(v, 10, 6, 1, 'e1', 'e3', { gun: 3, brim: 'e4', legs: 'e2' });
      figure(v, 8, 10, 1, 'e1', 'e3', { brim: 'e4', pack: 'woodD', legs: 'e2' });
      v.box(4, 6, 1, 5, 7, 10, 'woodD'); v.box(2, 6, 8, 3, 7, 10, 'e1'); v.box(1, 6, 9, 1, 7, 10, 'e3'); v.box(4, 6, 11, 5, 7, 11, 'e3');   // the gang's pennant
      return { hull: makeModel(v), muz: [6, 5], top: 11 };
    },
    e_heavy() {
      const v = new Vox(18, 14, 10);
      stand(v, 8.5, 6.5, 8.6, 6.6, 'e1');
      v.rod('y', 2, 3, 9, 2.5, 2.2, 'tyre'); v.rod('y', 10, 11, 9, 2.5, 2.2, 'tyre'); v.set(9, 2, 2, 'e3'); v.set(9, 11, 2, 'e3');
      v.box(8, 4, 2, 9, 9, 2, 'e2');
      v.box(7, 3, 2, 7, 10, 6, 'e1'); v.box(7, 3, 7, 7, 4, 7, 'e1'); v.box(7, 9, 7, 7, 10, 7, 'e1');                                          // gun shield
      v.set(7, 3, 6, 'e3'); v.set(7, 10, 6, 'e3'); v.set(7, 3, 3, 'e3'); v.set(7, 10, 3, 'e3');
      v.rod('x', 6, 13, 6.5, 4.5, 1.6, 'e3'); v.rod('x', 9, 9, 6.5, 4.5, 2.3, 'eo'); v.rod('x', 11, 11, 6.5, 4.5, 2.3, 'eo');                  // the rivet cannon
      v.rod('x', 14, 14, 6.5, 4.5, 1.6, 'soot'); v.box(14, 6, 4, 14, 7, 5, 'ee');
      figure(v, 3, 3, 1, 'e1', 'e3', { brim: 'e4', legs: 'e2' });
      figure(v, 3, 9, 1, 'e1', 'e3', { brim: 'e4', pack: 'woodD', legs: 'e2' });
      return { hull: makeModel(v), muz: [7, 5], top: 9 };
    },
    e_scout() {
      const v = new Vox(16, 10, 11);
      v.rod('y', 0, 1, 4, 2.5, 3, 'tyre'); v.box(3, 0, 2, 5, 0, 3, 'e3');           // big rear wheels
      v.rod('y', 1, 2, 12.5, 1.5, 2, 'tyre'); v.set(12, 1, 1, 'e3'); v.set(13, 1, 2, 'e3');
      v.mirror();
      v.ell(7.5, 4.5, 3.4, 7.6, 2.7, 2.7, 'e1');
      v.paint((x, y, z) => z === 3 && x % 2 === 0 && (y === 2 || y === 7), 'e3');   // rivet line
      v.rod('x', 1, 6, 4.5, 5.6, 1.6, 'e3'); v.rod('x', 2, 2, 4.5, 5.6, 2.1, 'eo'); v.rod('x', 5, 5, 4.5, 5.6, 2.1, 'eo');   // boiler
      v.cyl(1.5, 4.5, 6, 9, 1, 'e2'); v.cyl(1.5, 4.5, 10, 10, 1, 'soot');
      v.box(8, 3, 5, 10, 6, 6, 0); v.box(8, 3, 4, 10, 6, 4, 'e2');                 // open cockpit
      v.box(8, 4, 5, 9, 5, 6, 'e3'); v.box(9, 4, 5, 9, 5, 5, 'skin');              // the driver
      v.box(11, 3, 5, 11, 6, 6, 'cg');
      v.box(12, 4, 5, 15, 5, 5, 'gun');
      v.box(14, 3, 2, 14, 6, 4, 'e3'); v.box(15, 4, 3, 15, 5, 4, 'ee');            // lamp
      return { hull: makeModel(v), muz: [8, 6], top: 10 };
    },
    e_tank() {
      const v = new Vox(18, 12, 9);
      tracks(v, 18, 'tyre', 'e2', 'e3', 4);
      v.mirror();
      v.ell(8.5, 5.5, 2.4, 8.7, 4.6, 3.1, 'e1'); v.box(0, 0, 0, 17, 11, 0, 0);
      v.box(0, 0, 0, 17, 2, 0, 'tyre'); v.box(0, 9, 0, 17, 11, 0, 'tyre'); for (let y = 0; y < 12; y++) { v.set(0, y, 0, 0); v.set(17, y, 0, 0); }
      v.paint((x, y, z) => z === 4 && (x + y) % 2 === 0 && v.skin(x, y, z), 'e3');   // rivet ring
      v.wedge(15, 3, 1, 17, 8, 3, '+x', 'e3');                                       // brass prow
      v.cyl(2.5, 2.5, 3, 7, 1, 'e2'); v.cyl(2.5, 2.5, 8, 8, 1, 'soot'); v.cyl(2.5, 8.5, 3, 6, 1, 'e2'); v.cyl(2.5, 8.5, 7, 7, 1, 'soot');
      v.box(0, 5, 2, 0, 6, 3, 'ee');                                                 // firebox door
      const t = new Vox(24, 8, 6);
      t.ell(11.5, 3.5, 0.4, 4.4, 3.9, 3.5, 'e1'); t.ell(11.5, 3.5, 3.2, 2.1, 2.1, 1.2, 'e3');
      t.paint((x, y, z) => z === 1 && (x + y) % 2 === 0 && t.skin(x, y, z), 'e3');
      t.box(15, 3, 1, 21, 4, 2, 'e2'); t.box(16, 2, 0, 16, 5, 3, 'eo'); t.box(18, 2, 0, 18, 5, 3, 'eo'); t.box(20, 2, 0, 20, 5, 3, 'eo');   // coil cannon
      t.box(21, 3, 1, 21, 4, 2, 'ee');
      t.box(8, 3, 2, 8, 4, 4, 'gun');
      return { hull: makeModel(v), tur: makeModel(t, { zb: 5 }), piv: [0.5, 0, 5], muz: [10, 7], top: 10 };
    },
    e_gun() {
      const v = new Vox(16, 12, 9);
      tracks(v, 16, 'tyre', 'e2', 'e3', 4);
      v.mirror();
      v.box(1, 3, 1, 14, 8, 3, 'e1'); v.box(1, 2, 4, 14, 9, 4, 'e3'); v.box(2, 3, 4, 13, 8, 4, 'e2');
      v.paint((x, y, z) => z === 3 && x % 2 === 1 && (y === 3 || y === 8), 'e3');
      v.cyl(1.5, 3.5, 4, 7, 1, 'e2'); v.cyl(1.5, 3.5, 8, 8, 1, 'soot'); v.cyl(1.5, 7.5, 4, 7, 1, 'e2'); v.cyl(1.5, 7.5, 8, 8, 1, 'soot');
      v.wedge(13, 3, 1, 15, 8, 3, '+x', 'e3');
      const t = new Vox(14, 8, 9);
      t.cyl(6.5, 3.5, 0, 0, 3.6, 'e3');
      for (let z = 1; z <= 7; z++) { const cx = 6.5 + (z - 1) * 0.5; t.cyl(cx, 3.5, z, z, z === 3 || z === 5 ? 3.1 : 2.5, z === 3 || z === 5 ? 'eo' : z === 7 ? 'e3' : 'e2'); if (z === 7) t.cyl(cx, 3.5, z, z, 1.5, 'ee'); }
      return { hull: makeModel(v), tur: makeModel(t, { zb: 4 }), piv: [1, 0, 4], muz: [4, 12], top: 12 };
    },

    /* ---------- buildings (their fronts face +x); 'ro' and 'tr' take the owner's colours ---------- */
    town() {
      const v = new Vox(20, 20, 14);
      v.box(2, 2, 0, 9, 8, 4, 'w1'); v.gable(1, 1, 5, 10, 9, 4, 'x', 'ro');
      v.set(4, 8, 2, 'win'); v.set(7, 8, 2, 'win'); v.box(5, 8, 0, 6, 8, 1, 'dr'); v.set(9, 4, 2, 'win'); v.set(9, 6, 2, 'win'); v.set(2, 4, 2, 'win'); v.set(4, 2, 2, 'win'); v.set(7, 2, 2, 'win');
      v.box(12, 3, 0, 17, 8, 8, 'w2'); for (let i = 0; i < 4; i++) v.box(11 + i, 2 + i, 9 + i, 18 - i, 9 - i, 9 + i, 'ro');
      v.box(12, 3, 8, 17, 8, 8, 'tr');
      for (const z of [3, 6]) { v.set(14, 8, z, 'win'); v.set(15, 8, z, 'win'); v.set(17, 5, z, 'win'); v.set(17, 6, z, 'win'); v.set(12, 5, z, 'win'); v.set(14, 3, z, 'win'); }
      v.box(14, 8, 0, 15, 8, 1, 'dr');
      v.box(3, 12, 0, 13, 17, 3, 'w1'); v.box(2, 11, 4, 14, 18, 4, 'tr'); v.box(3, 12, 4, 13, 17, 4, 'ro');
      v.box(5, 17, 0, 6, 17, 1, 'dr'); v.set(8, 17, 2, 'win'); v.set(11, 17, 2, 'win'); v.set(13, 14, 2, 'win'); v.set(3, 14, 2, 'win');
      v.box(4, 13, 5, 5, 14, 6, 'b1'); v.box(7, 3, 7, 8, 4, 9, 'b1');
      v.box(16, 14, 0, 17, 15, 2, 'trunk'); v.ell(16.5, 14.5, 5, 2.6, 2.6, 2.6, 'l1'); v.paint((x, y, z, c) => c === PI.l1 && z < 5, 'l2');
      return { hull: makeModel(v), pole: [14.5, 5.5, 13], top: 14 };
    },
    factory() {
      const v = new Vox(22, 20, 18);
      v.box(1, 2, 0, 15, 17, 6, 'b1'); v.box(1, 2, 0, 15, 17, 0, 'b2');
      for (let b = 0; b < 3; b++) { const x0 = 1 + b * 5; v.wedge(x0, 2, 7, x0 + 4, 17, 9, '+x', 'ro'); v.paint((x, y, z) => x === x0 && z >= 8 && y > 2 && y < 17 && y % 3 !== 0, 'win'); }
      v.box(15, 6, 0, 15, 13, 5, 'tr'); v.box(15, 7, 0, 15, 12, 4, 'dr'); v.box(16, 7, 0, 19, 12, 0, 'cn');
      for (const x of [3, 6, 9, 12]) { v.box(x, 17, 2, x, 17, 3, 'win'); v.box(x, 2, 2, x, 2, 3, 'win'); }
      v.box(1, 5, 2, 1, 6, 3, 'win'); v.box(1, 12, 2, 1, 13, 3, 'win');
      v.cyl(4.5, 4.5, 7, 15, 1.6, 'b1'); v.cyl(4.5, 4.5, 13, 13, 1.6, 'tr'); v.cyl(4.5, 4.5, 16, 16, 1.6, 'soot');
      v.cyl(18.5, 3.5, 0, 5, 2.5, 'steel'); v.cyl(18.5, 3.5, 6, 6, 1.9, 'steelL'); v.cyl(18.5, 3.5, 3, 3, 2.5, 'tr');
      v.box(17, 15, 0, 19, 17, 1, 'wood'); v.box(18, 16, 2, 19, 17, 2, 'woodD'); v.box(17, 14, 0, 17, 14, 0, 'woodD');
      return { hull: makeModel(v), pole: [14, 16, 10], smoke: [[4.5, 4.5, 17]], top: 17 };
    },
    hq0() {       // Cobalt command tower: stepped plate, a glass band, dish and mast
      const v = new Vox(20, 20, 25);
      v.box(2, 2, 0, 17, 17, 4, 'cn'); v.box(2, 2, 3, 17, 17, 3, 'c2');
      for (const [x, y] of [[1, 1], [16, 1], [1, 16], [16, 16]]) v.box(x, y, 0, x + 2, y + 2, 5, 'cnD');
      v.box(17, 8, 0, 17, 11, 2, 'dr'); v.box(18, 7, 0, 19, 12, 0, 'cnD');
      v.box(4, 4, 5, 15, 15, 10, 'c1'); v.box(4, 4, 8, 15, 15, 8, 'cg'); v.box(4, 4, 11, 15, 15, 11, 'c3'); v.box(5, 5, 11, 14, 14, 11, 'c2');
      for (const [x, y] of [[4, 4], [15, 4], [4, 15], [15, 15]]) v.box(x, y, 5, x, y, 10, 'c2');
      v.box(6, 6, 12, 13, 13, 15, 'c2'); v.box(6, 6, 14, 13, 13, 14, 'c1');
      for (const [x, y] of [[9, 6], [10, 6], [9, 13], [10, 13], [6, 9], [6, 10], [13, 9], [13, 10]]) v.set(x, y, 13, 'ce');
      v.box(7, 7, 16, 12, 12, 16, 'c3');
      v.box(9, 9, 17, 10, 10, 22, 'steel'); v.box(9, 9, 23, 10, 10, 24, 'ce');
      v.box(13, 6, 12, 14, 7, 17, 'steel'); v.ell(13.5, 6.5, 18.6, 2.6, 2.6, 1.1, 'c4'); v.set(13, 6, 19, 'ce');
      return { hull: makeModel(v), pole: [5.5, 14.5, 12], top: 25 };
    },
    hq1() {       // Ember furnace keep: a banded drum, a brass dome and three stacks
      const v = new Vox(20, 20, 25);
      v.cyl(9.5, 9.5, 0, 8, 8.2, 'e1'); v.cyl(9.5, 9.5, 3, 3, 8.5, 'e3'); v.cyl(9.5, 9.5, 8, 8, 8.5, 'e3'); v.cyl(9.5, 9.5, 0, 0, 8.5, 'e2');
      v.paint((x, y, z) => z === 6 && (x + y) % 3 === 0 && v.skin(x, y, z), 'e3');
      v.box(16, 7, 0, 18, 12, 4, 'e2'); v.box(17, 8, 0, 18, 11, 3, 'ee');
      v.cyl(9.5, 9.5, 9, 14, 6, 'e2'); v.cyl(9.5, 9.5, 14, 14, 6.3, 'e3');
      v.paint((x, y, z) => (z === 11 || z === 12) && v.skin(x, y, z) && (Math.abs(x - 9.5) < 1 || Math.abs(y - 9.5) < 1), 'ee');
      v.ell(9.5, 9.5, 15, 5.4, 5.4, 4.2, 'e3'); v.box(9, 9, 19, 10, 10, 20, 'e2'); v.box(9, 9, 21, 10, 10, 21, 'ee');
      v.cyl(3.5, 3.5, 5, 21, 1.6, 'e2'); v.cyl(3.5, 3.5, 22, 22, 1.6, 'soot'); v.cyl(3.5, 3.5, 17, 17, 1.6, 'e3');
      v.cyl(3.5, 15.5, 5, 18, 1.6, 'e2'); v.cyl(3.5, 15.5, 19, 19, 1.6, 'soot'); v.cyl(3.5, 15.5, 14, 14, 1.6, 'e3');
      v.cyl(15.5, 3.5, 5, 15, 1.6, 'e2'); v.cyl(15.5, 3.5, 16, 16, 1.6, 'soot');
      return { hull: makeModel(v), pole: [14.5, 14.5, 9], smoke: [[3.5, 3.5, 23], [3.5, 15.5, 20]], top: 24 };
    },
    bridge() {
      const v = new Vox(24, 14, 5);
      for (const x of [3, 4, 5, 18, 19, 20]) v.box(x, 0, 0, x, 13, 0, 'r2');
      v.box(0, 1, 1, 23, 12, 1, 'wood'); v.paint((x, y, z) => z === 1 && x % 3 === 0, 'woodD');
      v.box(0, 1, 2, 23, 1, 2, 'woodD'); v.box(0, 12, 2, 23, 12, 2, 'woodD');
      for (let x = 1; x < 24; x += 5) { v.box(x, 1, 2, x + 1, 1, 3, 'wood'); v.box(x, 12, 2, x + 1, 12, 3, 'wood'); }
      return { hull: makeModel(v), top: 3 };
    }
  };
  /* trees and ridges come in seeded variants */
  function buildTree(kind, seed) {
    const r = AG.u.rng(seed), v = new Vox(12, 12, 16);
    if (kind === 3) {      // a conifer: stacked skirts
      v.box(5, 5, 0, 6, 6, 3, 'trunk');
      const tiers = [[4.6, 3], [3.8, 6], [3, 9], [2.1, 12]];
      tiers.forEach(([rad, z], i) => { v.cyl(5.5, 5.5, z, z, rad, 'p2'); v.cyl(5.5, 5.5, z + 1, z + 1, rad - 0.7, 'p1'); v.cyl(5.5, 5.5, z + 2, z + 2, rad - 1.5, i % 2 ? 'p3' : 'p1'); });
      v.box(5, 5, 14, 6, 6, 14, 'p3');
    } else {
      const A = kind === 0 ? ['l1', 'l2', 'l3'] : kind === 1 ? ['l3', 'l1', 'l4'] : ['l4', 'l5', 'l6'];
      v.box(5, 5, 0, 6, 6, 6, 'trunk');
      const cx = 5.5 + (r() - 0.5), cy = 5.5 + (r() - 0.5);
      v.ell(cx, cy, 9.5, 4.6, 4.6, 4.3, A[0]);
      v.ell(cx + (r() - 0.5) * 3, cy + (r() - 0.5) * 3, 11.5 + r(), 3, 3, 2.6, A[0]);
      v.ell(cx + (r() - 0.5) * 4, cy + (r() - 0.5) * 4, 8, 3.2, 3.2, 2.4, A[0]);
      const a0 = PI[A[0]];
      v.paint((x, y, z, c) => c === a0 && z < 8, A[1]);
      v.paint((x, y, z, c) => c === a0 && r() < 0.22, A[2]);
      v.paint((x, y, z, c) => c === PI[A[1]] && r() < 0.12, A[0]);
    }
    return { hull: makeModel(v), top: 15 };
  }
  function buildRidge(seed) {
    const r = AG.u.rng(seed), v = new Vox(22, 22, 10), ph = r() * 6, qx = 0.5 + r() * 0.3, qy = 0.5 + r() * 0.3;
    const px = 10.5 + (r() - 0.5) * 4, py = 10.5 + (r() - 0.5) * 4;
    for (let y = 0; y < 22; y++) for (let x = 0; x < 22; x++) {
      const dx = (x - 10.5) / 11.4, dy = (y - 10.5) / 11.4, e = 1 - (dx * dx + dy * dy);
      if (e <= 0) continue;
      const peak = Math.max(0, 1 - Math.hypot(x - px, y - py) / 9);
      let hgt = Math.pow(e, 0.6) * 5.2 + peak * 3 + Math.sin(x * qx + ph) * 0.7 + Math.cos(y * qy + ph * 2) * 0.7 + (r() - 0.5) * 0.7;
      hgt = clamp(Math.round(hgt), 0, 9);
      for (let z = 0; z < hgt; z++) v.set(x, y, z, z === hgt - 1 ? (hgt >= 7 ? 'r3' : hgt <= 3 ? 'g2' : (x * 3 + y * 5 + (seed & 7)) % 7 < 3 ? 'g1' : 'r1') : z < 2 ? 'r2' : (z + ((x + y) >> 2)) % 3 === 0 ? 'r2' : 'r1');
    }
    return { hull: makeModel(v), top: 8 };
  }
  const MODELS = {};
  function model(id) {
    let m = MODELS[id];
    if (!m) {
      if (id.startsWith('tree')) m = buildTree(+id[4], 11 + (+id[5]) * 7 + (+id[4]) * 3);
      else if (id.startsWith('ridge')) m = buildRidge(31 + (+id[5]) * 13);
      else m = BUILD[id]();
      MODELS[id] = m;
    }
    return m;
  }
  const unitModel = (team, type) => model((team ? 'e_' : 'c_') + type);
  const yawFrame = a => (((Math.round(a / TAU * YAWS) % YAWS) + YAWS) % YAWS);
  /* draw one baked frame with its ground centre at (sx, sy) screen px; scale is whole screen px per art px */
  function blit(c, M, V, k, sx, sy, scale) {
    const A = frame(M, V, k), s = scale || S;
    c.drawImage(A, (k % 8) * M.cw, (k >> 3) * M.ch, M.cw, M.ch, Math.round(sx - (M.ocx + 0.5) * s), Math.round(sy - (M.ocy + 0.5) * s), M.cw * s, M.ch * s);
  }
  function blitShadow(c, M, k, sx, sy) {
    const A = shadowFrame(M, k);
    c.drawImage(A, (k % 8) * M.scw, (k >> 3) * M.sch, M.scw, M.sch, Math.round(sx - (M.socx + 0.5) * S), Math.round(sy - (M.socy + 0.5) * S), M.scw * S, M.sch * S);
  }
  /* a whole unit (hull plus turret) at a heading; ta is the turret's own heading, rec its recoil in art px */
  function blitUnit(c, m, V, a, ta, sx, sy, scale, rec) {
    const s = scale || S, k = yawFrame(a);
    blit(c, m.hull, V, k, sx, sy, s);
    if (m.tur) {
      const q = k * TAU / YAWS, ca = Math.cos(q), sa = Math.sin(q), p = m.piv, r = rec || 0;
      blit(c, m.tur, V, yawFrame(ta), sx + (p[0] * ca - p[1] * sa - Math.cos(ta) * r) * s, sy + ((p[0] * sa + p[1] * ca - Math.sin(ta) * r) * SQ - p[2]) * s, s);
    }
  }

  /* ====================================================================================================
     BATTLE RULES (no drawing in here: the computer opponent and the tests run on this alone)
     ==================================================================================================== */
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const strength = hp => Math.ceil(hp / 10);
  function makeBattle(mi, demo) {
    const map = MAPS[mi], w = map.rows[0].length, h = map.rows.length, set = demo && map.demo ? map.demo : map;
    const B = {
      mi, map, w, h, tiles: [], occ: new Array(w * h).fill(null), units: [], day: set.day || 1, turn: 0, funds: set.funds.slice(), over: null, uid: 1,
      stats: [{ lost: 0, kills: 0, built: 0, raised: 0, towers: 0, depots: 0 }, { lost: 0, kills: 0, built: 0, raised: 0, towers: 0, depots: 0 }], hq: [null, null], fields: {}, dayLimit: map.dayLimit || RULES.dayLimit, opening: !(demo && map.demo)
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const L = LEGEND[map.rows[y][x]] || LEGEND['.'], t = { x, y, n: y * w + x, t: L[0], T: TERRAIN[L[0]], owner: L.length > 1 ? L[1] : -1, cap: RULES.capture, by: 0, flash: 0 };
      B.tiles.push(t);
      if (t.T.hq) B.hq[t.owner] = t;
    }
    if (set.own) for (const o of set.own) B.tiles[o[1] * w + o[0]].owner = o[2];
    for (const u of set.units) addUnit(B, u[0], u[1], u[2], u[3], (u[4] || 10) * 10, true);
    return B;
  }
  function addUnit(B, team, type, x, y, hp, ready) {
    const u = { id: B.uid++, team, type, x, y, hp: hp || 100, ready: !!ready, vx: x, vy: y, face: ARMY[team].face, tf: ARMY[team].face, shp: hp || 100, grow: 1, rec: 0, lz: 0, bo: 0, dead: false };
    B.units.push(u); B.occ[y * B.w + x] = u;
    return u;
  }
  function removeUnit(B, u) {
    const i = B.units.indexOf(u); if (i >= 0) B.units.splice(i, 1);
    if (B.occ[u.y * B.w + u.x] === u) B.occ[u.y * B.w + u.x] = null;
    const t = B.tiles[u.y * B.w + u.x]; if (t.by === u.id) { t.by = 0; t.cap = RULES.capture; }
    if (t.site && t.site.by === u.id) t.site = null;
    u.dead = true;
  }
  /* where a unit can get to this turn: cost[n] is -1 or the movement spent, from[n] the tile before */
  function reach(B, u, free) {
    const N = B.w * B.h, cost = new Int16Array(N).fill(-1), from = new Int16Array(N).fill(-1), U = UNITS[u.type], mt = U.mt, mv = free ? 999 : U.move;
    const s = u.y * B.w + u.x, open = [s]; cost[s] = 0;
    while (open.length) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (cost[open[i]] < cost[open[bi]]) bi = i;
      const c = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      const cx = c % B.w, cy = (c / B.w) | 0;
      for (const d of DIRS) {
        const nx = cx + d[0], ny = cy + d[1];
        if (nx < 0 || ny < 0 || nx >= B.w || ny >= B.h) continue;
        const n = ny * B.w + nx, tc = B.tiles[n].T.cost[mt];
        if (!tc) continue;
        const o = B.occ[n]; if (o && o.team !== u.team && !free) continue;
        const nc = cost[c] + tc;
        if (nc > mv) continue;
        if (cost[n] < 0) { cost[n] = nc; from[n] = c; open.push(n); } else if (nc < cost[n]) { cost[n] = nc; from[n] = c; }
      }
    }
    return { cost, from };
  }
  function pathFrom(R, n) { const p = []; while (n >= 0) { p.push(n); n = R.from[n]; } return p.reverse(); }
  const canStop = (B, u, n) => !B.occ[n] || B.occ[n] === u;
  /* travel cost to tile n from everywhere, ignoring units (cached): what the computer steers by */
  function field(B, mt, n) {
    const key = mt + n; let F = B.fields[key];
    if (F) return F;
    F = B.fields[key] = new Int16Array(B.w * B.h).fill(-1); F[n] = 0; const open = [n];
    while (open.length) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (F[open[i]] < F[open[bi]]) bi = i;
      const c = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      const cx = c % B.w, cy = (c / B.w) | 0, own = B.tiles[c].T.cost[mt] || 1;
      for (const d of DIRS) {
        const nx = cx + d[0], ny = cy + d[1];
        if (nx < 0 || ny < 0 || nx >= B.w || ny >= B.h) continue;
        const m = ny * B.w + nx; if (!B.tiles[m].T.cost[mt]) continue;
        const nc = F[c] + own;
        if (F[m] < 0) { F[m] = nc; open.push(m); } else if (nc < F[m]) F[m] = nc;
      }
    }
    return F;
  }
  const dist = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
  /* the plain distance test, before terrain: kept for callers that only want the base range */
  function inRange(u, fx, fy, e) { const U = UNITS[u.type], d = dist(fx, fy, e.x, e.y); return d >= U.rmin && d <= U.rmax; }
  const coverOf = (T, type) => { const mt = UNITS[type].mt; return mt === 'air' ? 0 : mt === 'foot' ? T.cover : T.coverV; };
  /* how far a unit reaches when it fires from (fx, fy): high ground adds a tile to a ranged shot, a hollow takes one away */
  function rmaxAt(B, u, fx, fy) {
    const U = UNITS[u.type], T = B.tiles[fy * B.w + fx].T;
    if (U.rmax < 2 || U.mt === 'air') return U.rmax;
    return T.high ? U.rmax + 1 : T.low ? Math.max(U.rmin, U.rmax - 1) : U.rmax;
  }
  /* is the straight line between two tile centres free of anything that stops direct fire? Tiles the line only
     grazes at a corner do not count. From high ground only other high ground is in the way. */
  function lineClear(B, ax, ay, bx, by, fromHigh) {
    const d = dist(ax, ay, bx, by), steps = d * 8;
    for (let i = 1; i < steps; i++) {
      const px = ax + (bx - ax) * i / steps, py = ay + (by - ay) * i / steps, tx = Math.round(px), ty = Math.round(py);
      if (Math.abs(px - tx) > 0.47 || Math.abs(py - ty) > 0.47) continue;
      if ((tx === ax && ty === ay) || (tx === bx && ty === by)) continue;
      const T = B.tiles[ty * B.w + tx].T;
      if (T.blocks && (!fromHigh || T.high)) return false;
    }
    return true;
  }
  /* can u, firing from (fx, fy), attack e (taken to stand at (ex, ey), by default where it is)? The whole of the
     targeting rules: damage table, range with height, concealment, hollows and line of fire. */
  function canHit(B, u, fx, fy, e, ex, ey) {
    if (ex === undefined) { ex = e.x; ey = e.y; }
    const U = UNITS[u.type], E = UNITS[e.type];
    if (!DMG[u.type][e.type]) return false;
    const d = dist(fx, fy, ex, ey);
    if (d < U.rmin || d > rmaxAt(B, u, fx, fy)) return false;
    if (d <= 1 || U.indirect || U.mt === 'air' || E.mt === 'air') return true;
    const ft = B.tiles[fy * B.w + fx].T, et = B.tiles[ey * B.w + ex].T;
    if (et.hide && E.mt === 'foot') return false;
    if (et.low && !ft.high) return false;
    return lineClear(B, fx, fy, ex, ey, !!ft.high);
  }
  /* why a unit in base range cannot be hit, for the table to tell the player: '' when it can */
  function whyNot(B, u, fx, fy, e) {
    if (canHit(B, u, fx, fy, e)) return '';
    const U = UNITS[u.type], E = UNITS[e.type], d = dist(fx, fy, e.x, e.y);
    if (!DMG[u.type][e.type]) return 'Cannot attack ' + PLURAL[e.type].toLowerCase();
    if (d < U.rmin || d > rmaxAt(B, u, fx, fy)) return 'Out of range';
    const ft = B.tiles[fy * B.w + fx].T, et = B.tiles[e.y * B.w + e.x].T;
    if (et.hide && E.mt === 'foot') return 'Hidden in ' + et.name.toLowerCase();
    if (et.low && !ft.high) return 'Sheltered in a hollow';
    return 'No clear line of fire';
  }
  function targetsFrom(B, u, fx, fy) { const out = []; for (const e of B.units) if (e.team !== u.team && canHit(B, u, fx, fy, e)) out.push(e); return out; }
  /* aTile is where the attacker fires from (leave it out for a rough estimate without the height bonus) */
  function dmgPct(a, aHp, d, dHp, dTile, luck, aTile) {
    const up = aTile && aTile.T.high && !dTile.T.high && UNITS[a.type].mt !== 'air' && UNITS[d.type].mt !== 'air' ? RULES.highHit : 1;
    return DMG[a.type][d.type] * up * (aHp / 100) * (1 - coverOf(dTile.T, d.type) * 0.1 * (dHp / 100)) * luck;
  }
  /* the defender answers if neither side fires indirectly and it could itself attack the attacker where that stands */
  const canCounter = (B, d, a, ax, ay) => !UNITS[d.type].indirect && !UNITS[a.type].indirect && canHit(B, d, d.x, d.y, a, ax, ay);
  function forecast(B, a, ax, ay, d, luck) {
    const at = B.tiles[ay * B.w + ax], dt = B.tiles[d.y * B.w + d.x];
    const L = luck || 1.02, deal = Math.min(d.hp, Math.round(dmgPct(a, a.hp, d, d.hp, dt, L, at)));
    let take = 0; const left = d.hp - deal;
    if (left > 0 && canCounter(B, d, a, ax, ay)) take = Math.min(a.hp, Math.round(dmgPct(d, left, a, a.hp, at, luck ? lerp(RULES.luckLo, RULES.luckHi, Math.random()) : 1.02, dt)));
    return { deal, take };
  }
  function moveUnit(B, u, x, y) { B.occ[u.y * B.w + u.x] = null; u.x = x; u.y = y; B.occ[y * B.w + x] = u; }
  /* once a move is final: walking off a building abandons its capture */
  function settle(B, u, from) { if (from !== u.y * B.w + u.x) { const t = B.tiles[from]; if (t.by === u.id) { t.by = 0; t.cap = RULES.capture; } if (t.site && t.site.by === u.id) t.site = null; } }
  function doAttack(B, a, d) {
    const f = forecast(B, a, a.x, a.y, d, lerp(RULES.luckLo, RULES.luckHi, Math.random()));
    d.hp -= f.deal; a.hp -= f.take;
    const r = { a, d, deal: f.deal, take: f.take, countered: d.hp > 0 && canCounter(B, d, a, a.x, a.y), dDead: d.hp <= 0, aDead: a.hp <= 0 };
    if (r.dDead) { removeUnit(B, d); B.stats[d.team].lost++; B.stats[a.team].kills++; }
    if (r.aDead) { removeUnit(B, a); B.stats[a.team].lost++; B.stats[d.team].kills++; }
    a.ready = false;
    checkOver(B);
    return r;
  }
  function doCapture(B, u) {
    const t = B.tiles[u.y * B.w + u.x];
    t.by = u.id; t.cap -= strength(u.hp); u.ready = false;
    const r = { u, t, done: t.cap <= 0, from: t.owner };
    if (r.done) {
      t.cap = RULES.capture; t.by = 0;
      if (t.T.hq) { B.over = { winner: u.team, why: 'hq' }; } else t.owner = u.team;
    }
    return r;
  }
  function doBuild(B, team, type, t) {
    B.funds[team] -= UNITS[type].cost; B.stats[team].built++;
    return addUnit(B, team, type, t.x, t.y, 100, false);
  }
  const ownedNextTo = (B, t, team) => DIRS.some(d => { const x = t.x + d[0], y = t.y + d[1]; if (x < 0 || y < 0 || x >= B.w || y >= B.h) return false; const q = B.tiles[y * B.w + x]; return q.T.building && q.owner === team; });
  /* everything in STRUCT_ORDER for the unit standing where it is: [{ kind, cost, ok, why }]. [] when it cannot build here at all. */
  function constructOptions(B, u) {
    const t = B.tiles[u.y * B.w + u.x];
    if (!RULES.construct || !UNITS[u.type].build || (t.t !== 'plain' && t.t !== 'grass') || t.site) return [];
    const near = ownedNextTo(B, t, u.team);
    return STRUCT_ORDER.map(kind => { const S2 = STRUCTS[kind], why = S2.near && !near ? 'Must stand next to one of your buildings' : S2.cost > B.funds[u.team] ? 'Not enough credits' : ''; return { kind, cost: S2.cost, ok: !why, why }; });
  }
  const canConstruct = (B, u) => constructOptions(B, u).filter(o => o.ok).map(o => o.kind);
  function doConstruct(B, u, kind) {
    const t = B.tiles[u.y * B.w + u.x];
    B.funds[u.team] -= STRUCTS[kind].cost; t.site = { kind, team: u.team, by: u.id }; u.ready = false;
    const st = B.stats[u.team]; st.raised++; if (kind === 'tower') st.towers++; else if (kind === 'depot') st.depots++;
    return { u, t, kind };
  }
  /* a finished site becomes the real thing; returns { t, kind, unit, moved } for the table to show, or null when a
     gun tower has to wait because its builders have nowhere to step out to */
  function raise(B, t) {
    const s = t.site, u = B.occ[t.n];
    if (s.kind === 'tower') {
      let to = null;
      for (const d of DIRS) { const x = t.x + d[0], y = t.y + d[1]; if (x < 0 || y < 0 || x >= B.w || y >= B.h) continue; const q = B.tiles[y * B.w + x]; if (q.T.cost.foot && !B.occ[q.n]) { to = q; break; } }
      if (!to) return null;
      t.site = null;
      const from = t.n; moveUnit(B, u, to.x, to.y); u.vx = to.x; u.vy = to.y;
      const tw = addUnit(B, s.team, 'tower', t.x, t.y, 100, true); tw.shp = tw.hp;
      return { t, kind: s.kind, unit: tw, moved: { u, from, to: to.n } };
    }
    t.site = null;
    t.t = s.kind; t.T = TERRAIN[s.kind]; B.fields = {};
    if (t.T.building) { t.owner = s.team; t.cap = RULES.capture; t.by = 0; }
    return { t, kind: s.kind, unit: u };
  }
  /* engineers mend a friendly unit on a tile next to where they stand (fx, fy) */
  function repairTargets(B, u, fx, fy) { const out = []; if (!UNITS[u.type].repair) return out; for (const e of B.units) if (e.team === u.team && e !== u && e.hp < 100 && dist(fx, fy, e.x, e.y) === 1) out.push(e); return out; }
  function doRepair(B, u, d) { const before = d.hp; d.hp = Math.min(100, (strength(d.hp) + RULES.repair) * 10); u.ready = false; return { u, d, healed: strength(d.hp) - strength(before) }; }
  function countUnits(B, team) { let n = 0; for (const u of B.units) if (u.team === team && !UNITS[u.type].fixed) n++; return n; }
  function countBuildings(B, team) { let n = 0; for (const t of B.tiles) if (t.T.building && t.owner === team) n++; return n; }
  function income(B, team) { let n = 0; for (const t of B.tiles) if (t.T.building && t.owner === team) n += t.T.income; return n; }
  function holdings(B, team) { let v = countBuildings(B, team) * 300; for (const u of B.units) if (u.team === team) v += UNITS[u.type].cost * u.hp / 100; return v; }
  function checkOver(B) {
    if (B.over) return;
    for (let t = 0; t < 2; t++) if (!countUnits(B, t)) { B.over = { winner: 1 - t, why: 'rout' }; return; }
  }
  /* hand the turn over: the next army is paid, repaired and made ready */
  function endTurn(B) {
    for (const u of B.units) u.ready = false;
    B.turn = 1 - B.turn;
    if (B.turn === 0) B.day++;
    if (B.day > B.dayLimit) { const a = holdings(B, 0), b = holdings(B, 1); B.over = { winner: a >= b ? 0 : 1, why: 'time' }; return null; }
    return startTurn(B);
  }
  function startTurn(B) {
    const team = B.turn, healed = [];
    let inc = income(B, team), half = false;
    // moving first is worth a lot, so the army that opens the battle is paid half on the first day
    if (B.opening) { B.opening = false; inc = Math.floor(inc * RULES.openingPay / 100) * 100; half = true; }
    B.funds[team] += inc;
    const raised = [];
    for (const t of B.tiles) if (t.site && t.site.team === team) { const u = B.occ[t.n]; if (u && u.id === t.site.by) { const r = raise(B, t); if (r) raised.push(r); } else t.site = null; }
    for (const u of B.units) if (u.team === team) {
      u.ready = true;
      const t = B.tiles[u.y * B.w + u.x];
      if (t.T.repair && t.owner === team && u.hp < 100 && (UNITS[u.type].mt === 'air') === !!t.T.repairAir) { u.hp = Math.min(100, (strength(u.hp) + t.T.repair) * 10); healed.push(u); }
    }
    return { team, inc, healed, half, raised };
  }

  /* ====================================================================================================
     THE COMPUTER OPPONENT: one unit at a time, every reachable tile, pick the best expected value
     ==================================================================================================== */
  /* what the computer keeps back when its engineers raise something, and the earliest day for the slow investments */
  const AI_SPARE = { depot: 700, tower: 200, redoubt: 400, barracks: 500, factory: 600, airfield: 400, depotDay: 4, airDay: 5 };
  const AI_ORDER = { tower: 0, gun: 1, fighter: 2, gunship: 3, flak: 4, tank: 5, scout: 6, heavy: 7, rifle: 8, engineer: 9 };
  const AI_PUSH = { goal: 1, block: 18, take: 25 };      // how much the computer cares about shutting down enemy production
  const AI_PROD = { airfield: 0, factory: 1, barracks: 2 };
  function threats(B, team) {      // for every tile, which enemy units could hit something standing there next turn (line of fire ignored: better safe)
    const N = B.w * B.h, T = new Array(N), stamp = new Int32Array(N);
    for (let i = 0; i < N; i++) T[i] = [];
    let s = 0;
    const mark = (e, cx, cy, lo, hi) => {
      for (let dy = -hi; dy <= hi; dy++) for (let dx = -hi; dx <= hi; dx++) {
        const d = Math.abs(dx) + Math.abs(dy), x = cx + dx, y = cy + dy;
        if (d < lo || d > hi || x < 0 || y < 0 || x >= B.w || y >= B.h) continue;
        const m = y * B.w + x; if (stamp[m] !== s) { stamp[m] = s; T[m].push(e); }
      }
    };
    for (const e of B.units) {
      if (e.team === team) continue;
      s++;
      const U = UNITS[e.type];
      if (U.indirect) { mark(e, e.x, e.y, U.rmin, rmaxAt(B, e, e.x, e.y)); continue; }
      const R = reach(B, e);
      for (let n = 0; n < N; n++) {
        if (R.cost[n] < 0 || !canStop(B, e, n)) continue;
        const x = n % B.w, y = (n / B.w) | 0;
        mark(e, x, y, 1, rmaxAt(B, e, x, y));
      }
    }
    return T;
  }
  function aiUnit(B, u, T) {
    const U = UNITS[u.type], R = reach(B, u), N = B.w * B.h, start = u.y * B.w + u.x, worth = 0.2 + U.cost / 1000, team = u.team;
    const funds = B.funds[team], myHq = B.hq[team], made = B.stats[team];
    // objectives: capturers want buildings, engineers stay among their own buildings and damaged friends,
    // fighters hunt aircraft (or wait at home), everything else wants the enemy and its headquarters
    const goals = [];
    if (U.capture) { for (const t of B.tiles) if (t.T.building && t.owner !== team && (!B.occ[t.n] || B.occ[t.n] === u || B.occ[t.n].team !== team)) goals.push([t.n, t.T.hq ? 3 : t.owner < 0 ? 0 : 1]); }
    else if (U.build) { for (const t of B.tiles) if (t.T.building && t.owner === team) goals.push([t.n, 1]); for (const f of B.units) if (f.team === team && f !== u && f.hp <= 70) goals.push([f.y * B.w + f.x, 1]); }
    else {
      for (const e of B.units) if (e.team !== team && DMG[u.type][e.type] >= (u.type === 'fighter' ? 50 : 1)) goals.push([e.y * B.w + e.x, 0]);
      if (u.type === 'fighter') { if (!goals.length) goals.push([myHq.n, 0]); }
      else { goals.push([B.hq[1 - team].n, 2]); for (const t of B.tiles) if (t.T.builds && t.owner === 1 - team && !B.occ[t.n]) goals.push([t.n, AI_PUSH.goal]); }     // and its production: a unit parked there stops it
    }
    const fields = goals.map(g => field(B, U.mt, g[0]));
    let best = null, bv = -1e9;
    const consider = (v, n, act, e, kind) => { v += Math.random() * 1.5; if (v > bv) { bv = v; best = { u, n, act, e, kind }; } };
    // engineers: what this army already has, and how close the enemy is to home
    const own = { depot: 0, tower: 0, redoubt: 0, barracks: 0, factory: 0, airfield: 0 }; let foeNear = 0;
    if (RULES.construct && U.build) {
      for (const t of B.tiles) { if (t.site && t.site.team === team) own[t.site.kind]++; if (t.T.building && t.owner === team && own[t.t] !== undefined) own[t.t]++; if (t.t === 'redoubt') own.redoubt++; }
      for (const q of B.units) { if (q.team === team && q.type === 'tower') own.tower++; if (q.team !== team && dist(q.x, q.y, myHq.x, myHq.y) <= 8) foeNear++; }
    }
    for (let n = 0; n < N; n++) {
      if (R.cost[n] < 0 || !canStop(B, u, n)) continue;
      const t = B.tiles[n], x = t.x, y = t.y;
      let th = 0; for (const e of T[n]) th += dmgPct(e, e.hp, u, u.hp, t, 1) * worth;
      let dmin = 99; for (let i = 0; i < goals.length; i++) { const f = fields[i][n]; if (f >= 0 && f + goals[i][1] < dmin) dmin = f + goals[i][1]; }
      let pv = -dmin * (U.capture ? 5 : 3) - th * (U.build ? 0.9 : 0.45) + coverOf(t.T, u.type) * (T[n].length ? 2.5 : 0.4);
      if (U.rmax > 1 && U.mt !== 'air') pv += t.T.high ? 4 : t.T.low ? -3 : 0;                 // ranged units like a height
      if (U.indirect) {
        let seen = 0; for (const e of B.units) if (e.team !== team && canHit(B, u, x, y, e)) seen++;
        pv = -dmin * 1.2 - th * 0.9 + (seen ? 10 + seen * 2 : 0) + (t.T.high ? 4 : 0);
      }
      if (t.T.builds && t.owner === team) pv -= 30;                          // keep the doors clear
      if (t.T.builds && t.owner === 1 - team && !U.capture && !U.build && U.mt !== 'air') pv += AI_PUSH.block;       // blockade
      if (t.by === u.id && n === start) pv += 20;
      if (t.site && t.site.by === u.id && n === start) pv += 70;             // stay and finish what was started
      consider(pv, n, 'wait');
      if (RULES.construct && U.build && (t.t === 'plain' || t.t === 'grass') && !t.site && B.day >= 2) {
        const near = dist(x, y, myHq.x, myHq.y), safe = !T[n].length, adj = ownedNextTo(B, t, team), can = k => funds >= STRUCTS[k].cost + AI_SPARE[k];
        if (adj && safe && !own.airfield && B.day >= AI_SPARE.airDay && can('airfield')) consider(pv * 0.25 + 40, n, 'construct', null, 'airfield');
        if (adj && safe && own.factory < 2 && can('factory')) consider(pv * 0.25 + 34, n, 'construct', null, 'factory');
        if (adj && safe && own.barracks < 2 && can('barracks')) consider(pv * 0.25 + 30, n, 'construct', null, 'barracks');
        if (own.depot < 2 && made.depots < 2 && B.day >= AI_SPARE.depotDay && safe && near <= 7 && can('depot')) consider(pv * 0.25 + 28, n, 'construct', null, 'depot');
        if (own.tower < 1 && made.towers < 2 && foeNear >= 2 && T[n].length <= 1 && near >= 2 && near <= 5 && can('tower')) consider(pv * 0.25 + 26 + T[n].length * 8 + (t.T.high ? 6 : 0), n, 'construct', null, 'tower');
        if (own.redoubt < 2 && made.raised < 6 && T[n].length >= 2 && near <= 5 && can('redoubt')) consider(pv * 0.25 + 18, n, 'construct', null, 'redoubt');
      }
      if (U.repair) for (const f of repairTargets(B, u, x, y)) consider(pv * 0.25 + 8 + (10 - strength(f.hp)) * 2.5 * Math.min(2, UNITS[f.type].cost / 400), n, 'repair', f);
      if (U.capture && t.T.building && t.owner !== team) {
        let v = 70 + (t.T.hq ? 160 : 0) + (t.owner >= 0 ? 15 : 0) + (t.T.builds ? AI_PUSH.take : 0);
        if (t.by === u.id) v += 40 + (RULES.capture - t.cap) * 2;
        if (strength(u.hp) >= (t.by === u.id ? t.cap : RULES.capture)) v += 50;
        consider(pv * 0.25 + v - th * 0.2, n, 'capture');
      }
      if (!U.indirect || n === start) for (const e of B.units) {
        if (e.team === team || !canHit(B, u, x, y, e)) continue;
        const f = forecast(B, u, x, y, e), E = UNITS[e.type], et = B.tiles[e.y * B.w + e.x];
        let v = f.deal * 0.25 + (f.deal * E.cost - f.take * U.cost * 0.85) / 1000 - f.take * 0.15;
        if (f.deal >= e.hp) v += 22 + E.cost / 40;
        if (et.by === e.id) v += 30 + (et.T.hq ? 140 : 0);                   // it is taking one of our buildings
        if (et.site && et.site.by === e.id) v += 12;                         // it is building something
        if (v > 2 || et.by === e.id) consider(pv * 0.3 + v, n, 'attack', e);
      }
    }
    return best || { u, n: start, act: 'wait' };
  }
  /* what the production building fac should turn out now, or null */
  function aiBuild(B, team, fac) {
    const list = fac.T.builds, have = {}, foe = {};
    for (const k of TYPES) { have[k] = 0; foe[k] = 0; }
    let total = 0, foeTotal = 0, foeAir = 0;
    for (const u of B.units) { if (u.team === team) { have[u.type]++; if (!UNITS[u.type].fixed) total++; } else { foe[u.type]++; foeTotal++; if (UNITS[u.type].mt === 'air') foeAir++; } }
    const funds = B.funds[team], inc = income(B, team);
    let open = 0; for (const t of B.tiles) if (t.T.building && t.owner !== team) open++;
    if (total >= 16) return null;
    const can = k => list.includes(k) && UNITS[k].cost <= funds;
    if (can('rifle') && have.rifle + have.heavy < (open > 3 ? 3 : 2)) return { fac, type: 'rifle' };
    if (can('engineer') && RULES.construct && !have.engineer && B.day >= 2 && total >= 4) return { fac, type: 'engineer' };
    const mix = { rifle: 0.2, heavy: 0.12, engineer: 0, scout: 0.12, tank: 0.24, gun: 0.14, flak: 0.02, gunship: 0.16, fighter: 0 };
    // lean towards what hard counters the enemy's army, and away from what it hard counters
    if (foeTotal) for (const k of ORDER) { if (k === 'engineer') continue; let e = 0; for (const f of TYPES) e += foe[f] * ((COUNTERS[k].beats.includes(f) ? 1 : 0) - (COUNTERS[k].fears.includes(f) ? 0.6 : 0)); mix[k] = Math.max(0.02, mix[k] + 0.22 * e / foeTotal); }
    // aircraft need answering in kind: flak tracks first, fighters once there are several gunships about
    if (!foeAir) { mix.flak = 0.02; mix.fighter = 0; } else { mix.flak += 0.7 * foeAir / foeTotal; mix.fighter += 0.5 * foe.gunship / foeTotal; }
    let pick = null, pv = -1e9, top = null, tv = -1e9;
    for (const k of list) {
      if (mix[k] <= 0) continue;
      const v = mix[k] * (total + 1) - have[k] + Math.random() * 0.3;
      if (v > tv) { tv = v; top = k; }
      if (UNITS[k].cost <= funds && v > pv) { pv = v; pick = k; }
    }
    if (pick && pv < -0.6) pick = null;                                      // already has plenty of everything this building makes
    if (top !== pick && top && total >= 4 && funds + inc >= UNITS[top].cost && UNITS[top].cost > funds) return null;     // save for what is really wanted
    return pick ? { fac, type: pick } : null;
  }
  /* the next thing the army whose turn it is should do: { u, n, act, e, kind } | { build } | { end } */
  function aiNext(B, state) {
    const team = B.turn;
    let pick = null;
    for (const u of B.units) if (u.team === team && u.ready && (!pick || AI_ORDER[u.type] < AI_ORDER[pick.type])) pick = u;
    if (pick) return aiUnit(B, pick, threats(B, team));
    const tried = state.tried || (state.tried = {});
    const prod = B.tiles.filter(t => t.T.builds && t.owner === team && !B.occ[t.n] && !tried[t.n]).sort((a, b) => AI_PROD[a.t] - AI_PROD[b.t]);
    for (const t of prod) { tried[t.n] = 1; const b = aiBuild(B, team, t); if (b) return { build: b }; }
    return { end: true };
  }
  /* apply a decision straight to the rules, no animation: used by the tests and to finish a turn that overran */
  function applyPlain(B, a) {
    if (a.end) return endTurn(B);
    if (a.build) return doBuild(B, B.turn, a.build.type, a.build.fac);
    const u = a.u, from = u.y * B.w + u.x; moveUnit(B, u, a.n % B.w, (a.n / B.w) | 0); settle(B, u, from);
    if (a.act === 'attack' && a.e && !a.e.dead) return doAttack(B, u, a.e);
    if (a.act === 'capture') return doCapture(B, u);
    if (a.act === 'construct') return doConstruct(B, u, a.kind);
    if (a.act === 'repair' && a.e && !a.e.dead) return doRepair(B, u, a.e);
    u.ready = false;
  }
  /* play a whole battle computer against computer in one go; returns how it ended */
  function simulate(mi, demo) {
    const B = makeBattle(mi, demo); let st = { built: false }, guard = 0;
    startTurn(B);
    while (!B.over && guard++ < 20000) { const a = aiNext(B, st); applyPlain(B, a); if (a.end) st = { built: false }; }
    return { winner: B.over ? B.over.winner : -1, why: B.over ? B.over.why : 'stuck', day: B.day, steps: guard, units: [countUnits(B, 0), countUnits(B, 1)], blds: [countBuildings(B, 0), countBuildings(B, 1)], stats: B.stats };
  }

  /* ====================================================================================================
     THE TABLE: ground painted once per map in art pixels, props placed on it
     ==================================================================================================== */
  const GM = 14;          // width of the board's wooden rim, art px
  function hash2(x, y) { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v); }
  const hx32 = h => { const a = hexv(h); return rgb32(a[0], a[1], a[2]); };
  const mul32 = (c, k) => rgb32((c & 255) * k, ((c >> 8) & 255) * k, ((c >> 16) & 255) * k);
  function chamfer(d, w, h) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let v = d[i]; if (x > 0) v = Math.min(v, d[i - 1] + 1); if (y > 0) { v = Math.min(v, d[i - w] + 1); if (x > 0) v = Math.min(v, d[i - w - 1] + 1.4); if (x < w - 1) v = Math.min(v, d[i - w + 1] + 1.4); } d[i] = v; }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let v = d[i]; if (x < w - 1) v = Math.min(v, d[i + 1] + 1); if (y < h - 1) { v = Math.min(v, d[i + w] + 1); if (x > 0) v = Math.min(v, d[i + w - 1] + 1.4); if (x < w - 1) v = Math.min(v, d[i + w + 1] + 1.4); } d[i] = v; }
  }
  function paintGround(B) {
    const mw = B.w * TILE, mh = B.h * TILE, gw = mw + GM * 2, gh = mh + GM * 2, n = mw * mh;
    const tileAt = (x, y) => B.tiles[clamp(Math.floor(y / TILE), 0, B.h - 1) * B.w + clamp(Math.floor(x / TILE), 0, B.w - 1)];
    const paved = t => t && (t.t === 'road' || t.t === 'bridge' || t.T.building);
    const wet = new Uint8Array(n), kind = new Uint8Array(n), dl = new Float32Array(n), dw = new Float32Array(n);
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      const i = y * mw + x, wx = x + (vnoise(x * 0.09, y * 0.09) - 0.5) * 9, wy = y + (vnoise(x * 0.09 + 31, y * 0.09 + 57) - 0.5) * 9, t = tileAt(wx, wy).t;
      wet[i] = t === 'water' || t === 'bridge' ? 1 : 0; kind[i] = t === 'woods' ? 1 : t === 'ridge' ? 2 : 0;
      dl[i] = wet[i] ? 99 : 0; dw[i] = wet[i] ? 0 : 99;
    }
    chamfer(dl, mw, mh); chamfer(dw, mw, mh);
    const GR = ['#566b35', '#61743a', '#6d7e3e', '#7a8743'].map(hx32), WD = ['#42562c', '#4a5d30', '#546732'].map(hx32), RG = ['#69683f', '#757048', '#7f7a52'].map(hx32);
    const SAND = hx32('#c2ae7c'), SANDW = hx32('#a18f64'), DEEP = [hx32('#32586b'), hx32('#376173')], MID = hx32('#407181'), SHAL = hx32('#588f96'), FOAM = hx32('#b4d2c9');
    const ROAD = hx32('#b39970'), ROAD2 = hx32('#a58b65'), ROADR = hx32('#86704f'), PAD = hx32('#9b9383'), PADL = hx32('#847d6f'), PADR = hx32('#6f685d');
    const WOODC = hx32('#4c3528'), WOODH = hx32('#745239'), WOODD = hx32('#2c1f19');
    const img = new ImageData(gw, gh), b = new Uint32Array(img.data.buffer);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const mx = x - GM, my = y - GM, o = y * gw + x;
      if (mx < 0 || my < 0 || mx >= mw || my >= mh) {       // the rim
        const e = Math.min(x, y, gw - 1 - x, gh - 1 - y);
        b[o] = e === GM - 1 ? WOODD : e === GM - 2 || e === 0 ? WOODH : (hash2(x >> 3, y) < 0.12 ? mul32(WOODC, 0.9) : WOODC);
        continue;
      }
      const i = my * mw + mx, t = tileAt(mx, my), bay = (BAYER[(mx & 3) + (my & 3) * 4] - 7.5) / 16;
      const cx = t.x * TILE + 11.5, cy = t.y * TILE + 11.5, lx = mx - cx, ly = my - cy;
      // roads and paved pads follow the tile grid exactly so they always join up
      let rd = 99;
      if (paved(t)) {
        rd = Math.hypot(lx, ly);
        for (const d of DIRS) { const nt = t.x + d[0] >= 0 && t.x + d[0] < B.w && t.y + d[1] >= 0 && t.y + d[1] < B.h ? B.tiles[(t.y + d[1]) * B.w + t.x + d[0]] : null; if (!paved(nt)) continue; const al = lx * d[0] + ly * d[1], ac = Math.abs(lx * d[1] - ly * d[0]); if (al >= 0) rd = Math.min(rd, ac); }
      }
      const rw = 4.4 + (vnoise(mx * 0.3, my * 0.3) - 0.5) * 1.6;
      let c;
      if (t.T.building && Math.max(Math.abs(lx), Math.abs(ly)) < 10.6 && Math.abs(lx) + Math.abs(ly) < 19) {
        const e = Math.max(Math.abs(lx), Math.abs(ly));
        c = e > 9.6 ? PADR : ((mx % 4 === 0) || (my % 4 === 0)) && hash2(mx >> 2, my >> 2) < 0.8 ? PADL : PAD;
      } else if (rd < rw && (!wet[i] || t.t !== 'bridge')) c = rd > rw - 1.1 ? ROADR : hash2(mx, my) < 0.13 ? ROAD2 : ROAD;
      else if (wet[i]) {
        const d = dl[i] + bay * 1.6;
        c = d < 1.6 ? FOAM : d < 4 ? SHAL : d < 7.5 ? MID : DEEP[vnoise(mx * 0.06, my * 0.16) + bay * 0.25 > 0.5 ? 1 : 0];
      } else if (dw[i] + bay * 1.5 < 2.2) c = SANDW;
      else if (dw[i] + bay * 2 < 4.4) c = SAND;
      else {
        const nz = vnoise(mx * 0.05, my * 0.05) * 0.65 + vnoise(mx * 0.17 + 9, my * 0.17) * 0.35 + bay * 0.14, P3 = kind[i] === 1 ? WD : kind[i] === 2 ? RG : GR;
        c = P3[clamp(Math.floor(nz * (P3.length + 0.6) - 0.3), 0, P3.length - 1)];
        if (hash2(mx * 7, my * 3) < 0.012) c = mul32(c, 1.14);
      }
      // faint ticks where four tiles meet, so distances can be counted without a full grid
      if (!wet[i]) { const gx = mx % TILE, gy = my % TILE, nx = Math.min(gx, TILE - gx), ny = Math.min(gy, TILE - gy); if ((gx === 0 && ny < 3) || (gy === 0 && nx < 3)) c = mul32(c, 0.8); }
      b[o] = c;
    }
    const c = mk(gw, gh); c.getContext('2d').putImageData(img, 0, 0);
    // two layers of glints that drift against each other: the river's slow shimmer
    const glint = [0, 1].map(k => {
      const im = new ImageData(gw, gh), q = new Uint32Array(im.data.buffer), G1 = ((150 << 24) | (212 << 16) | (220 << 8) | 176) >>> 0;
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw - 2; x++) if (wet[y * mw + x] && dl[y * mw + x] > 4.5 && dl[y * mw + x + 2] > 4.5 && hash2(x * 3 + k * 71, y * 5 + k * 13) < 0.016) { const o = (y + GM) * gw + x + GM; q[o] = q[o + 1] = G1; if (hash2(x, y) < 0.5) q[o + 2] = G1; }
      const g = mk(gw, gh); g.getContext('2d').putImageData(im, 0, 0); return g;
    });
    const dec = mk(gw, gh);
    return { c, glint, dec, dx: dec.getContext('2d'), gw, gh, mw, mh };
  }
  function makeProps(B) {
    const props = [], r = AG.u.rng(977 + B.mi * 31), isWay = (x, y) => x >= 0 && y >= 0 && x < B.w && y < B.h && (B.tiles[y * B.w + x].t === 'road' || B.tiles[y * B.w + x].t === 'bridge' || B.tiles[y * B.w + x].T.building);
    for (const t of B.tiles) {
      const cx = t.x * TILE + 12, cy = t.y * TILE + 12;
      if (t.t === 'woods') {
        const pine = vnoise(t.x * 0.4 + 3, t.y * 0.4) > 0.55;
        for (const [ox, oy] of [[-6.5, -6.5], [6.5, -6.5], [-6.5, 6.5], [6.5, 6.5], [0, -1]]) {
          if (ox === 0 && r() < 0.45) continue;
          const kind = pine ? (r() < 0.75 ? 3 : 0) : (r() < 0.55 ? 0 : r() < 0.6 ? 1 : r() < 0.6 ? 2 : 3);
          props.push({ m: model('tree' + kind + Math.floor(r() * 3)), x: cx + ox + (r() - 0.5) * 4, y: cy + oy + (r() - 0.5) * 4, a: Math.floor(r() * 8) * TAU / 8, bias: 0, t });
        }
      } else if (t.t === 'ridge') props.push({ m: model('ridge' + Math.floor(r() * 3)), x: cx, y: cy, a: Math.floor(r() * 4) * TAU / 4, bias: -2, t });
      else if (t.t === 'bridge') props.push({ m: model('bridge'), x: cx, y: cy, a: isWay(t.x - 1, t.y) || isWay(t.x + 1, t.y) ? 0 : TAU / 4, bias: -30, t, flat: true });
      else if (t.T.building) props.push({ m: model(t.T.hq ? 'hq' + t.owner : t.t), x: cx, y: cy, a: t.x < B.w / 2 ? 0 : Math.PI, bias: -1, t, bld: true });
    }
    return props;
  }

  /* ====================================================================================================
     HUD HELPERS
     ==================================================================================================== */
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function panel(c, x, y, w, h, a, rad) { rr(c, x, y, w, h, rad || 14); c.fillStyle = 'rgba(20,17,24,' + (a === undefined ? 0.84 : a) + ')'; c.fill(); c.strokeStyle = 'rgba(255,226,180,0.22)'; c.lineWidth = 2; c.stroke(); }
  const KEYNAME = { A: 'Space', B: 'X', X: 'C', Y: 'V', LB: 'Q', RB: 'E', RT: 'T', LS: 'Arrows', RS: 'I J K L' };
  const PADCOL = { A: '#79c77d', B: '#e0736a', X: '#6fa9e6', Y: '#e6c75a' };
  function glyph(c, name, x, y, s) {
    s = s || 1;
    const keys = AG.settings.prompts === 'keys', label = keys ? KEYNAME[name] || name : name;
    c.font = '700 ' + Math.round(22 * s) + 'px ' + gfx.FONT_UI;
    const round = !keys && PADCOL[name], w = round ? 36 * s : Math.max(40 * s, c.measureText(label).width + 20 * s), h = 36 * s;
    if (round) { c.beginPath(); c.arc(x + w / 2, y, w / 2, 0, TAU); c.fillStyle = 'rgba(12,12,16,0.92)'; c.fill(); c.lineWidth = 2.4 * s; c.strokeStyle = PADCOL[name]; c.stroke(); }
    else { rr(c, x, y - h / 2, w, h, 8 * s); c.fillStyle = 'rgba(12,12,16,0.92)'; c.fill(); c.lineWidth = 2 * s; c.strokeStyle = 'rgba(255,240,210,0.6)'; c.stroke(); }
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = round ? PADCOL[name] : '#fff4dc'; c.fillText(label, x + w / 2, y + 1.5 * s);
    return w;
  }
  function hints(c, x, y, items, align) {
    c.font = '700 22px ' + gfx.FONT_UI;
    let tot = 0; const keys = AG.settings.prompts === 'keys';
    const ws = items.map(it => { const lab = keys ? KEYNAME[it[0]] || it[0] : it[0], w = (!keys && PADCOL[it[0]] ? 36 : Math.max(40, c.measureText(lab).width + 20)) + 10 + c.measureText(it[1]).width + 28; tot += w; return w; });
    let px = align === 'center' ? x - tot / 2 + 14 : align === 'right' ? x - tot + 28 : x;
    items.forEach((it, i) => { const gw = glyph(c, it[0], px, y); gfx.text(c, it[1], px + gw + 10, y + 1, 22, 'rgba(255,244,220,0.92)', 'left', 'ui', 700); px += ws[i]; });
  }
  function wrap(c, str, x, y, maxW, lh, size, color, weight) {
    c.font = (weight || 500) + ' ' + size + 'px ' + gfx.FONT_UI; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = color;
    let line = '', n = 0;
    for (const w of str.split(' ')) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { c.fillText(line, x, y + n * lh); line = w; n++; } else line = t; }
    if (line) { c.fillText(line, x, y + n * lh); n++; }
    return n;
  }
  function makeNav() {       // first step at once, then auto-repeat
    let px = 0, py = 0, tx = 0, ty = 0; const o = { x: 0, y: 0 };
    return function (ctl, dt) {
      const x = ctl.mx > 0.5 ? 1 : ctl.mx < -0.5 ? -1 : 0, y = ctl.my > 0.5 ? 1 : ctl.my < -0.5 ? -1 : 0;
      o.x = 0; o.y = 0;
      // a D-pad tap shorter than a frame still counts as one step
      if (!x && !px && !y && !py && ctl.hit) { if (ctl.hit.dl || ctl.hit.dr) { o.x = ctl.hit.dr ? 1 : -1; return o; } if (ctl.hit.du || ctl.hit.dd) { o.y = ctl.hit.dd ? 1 : -1; return o; } }
      if (x !== px) { px = x; tx = 0.26; o.x = x; } else if (x) { tx -= dt; if (tx <= 0) { tx = 0.085; o.x = x; } }
      if (y !== py) { py = y; ty = 0.26; o.y = y; } else if (y) { ty -= dt; if (ty <= 0) { ty = 0.085; o.y = y; } }
      return o;
    };
  }
  let tableC = null, gradeC = null;
  function backdrop() {
    if (tableC) return;
    tableC = gfx.layer(480, 270, (c, w, h) => {
      const g = c.createRadialGradient(w * 0.42, h * 0.4, 20, w / 2, h / 2, w * 0.7); g.addColorStop(0, '#4a3630'); g.addColorStop(0.6, '#2c2026'); g.addColorStop(1, '#151018');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 30) { c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(0, y, w, 1); c.fillStyle = 'rgba(255,220,180,0.03)'; c.fillRect(0, y + 1, w, 1); }
    });
    gradeC = gfx.layer(480, 270, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, h * 0.55, w / 2, h / 2, w * 0.72); g.addColorStop(0, 'rgba(20,10,28,0)'); g.addColorStop(1, 'rgba(14,8,22,0.62)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      const s = c.createRadialGradient(w * 0.12, h * 0.05, 0, w * 0.12, h * 0.05, w * 0.7); s.addColorStop(0, 'rgba(255,196,120,0.13)'); s.addColorStop(1, 'rgba(255,196,120,0)');
      c.fillStyle = s; c.fillRect(0, 0, w, h);
    });
  }

  /* ====================================================================================================
     THE SCENE: one battle on the table, with its camera, animation queue, effects, input and HUD
     ==================================================================================================== */
  const CSS = {};
  const css32 = v => CSS[v] || (CSS[v] = 'rgb(' + (v & 255) + ',' + ((v >> 8) & 255) + ',' + ((v >> 16) & 255) + ')');
  const rnd = (a, b) => a + Math.random() * (b - a);
  function turnTo(a, b, step) { let d = ((b - a) % TAU + TAU * 1.5) % TAU - Math.PI; return Math.abs(d) <= step ? b : a + Math.sign(d) * step; }
  const HELP_ROWS = [['LS', 'Move the cursor'], ['A', 'Select, confirm, open menus'], ['B', 'Cancel, step back'], ['X', 'Next unit that can act'], ['Y', 'End your turn'], ['LB', 'Turn the table left'], ['RB', 'Turn the table right'], ['RT', 'Hold to fast-forward'], ['RS', 'Pan the view']];
  const HELP_RULES = [
    'Move each unit once a turn, then attack, capture or wait. The forecast shows damage before you confirm.',
    'Every unit beats something and loses to something: rifles beat heavy teams, heavy teams beat vehicles, scout cars beat rifles and field guns, tanks beat scout cars and field guns, field guns beat troops on foot from 2 to 4 tiles away.',
    'Rifle squads and heavy teams capture: stand on a town, factory or headquarters and choose Capture. It takes two turns at full strength; leaving resets it.',
    'Every building you hold pays 100 credits a turn. Build new units at your factory while its tile is empty. The army that moves first is paid half on day 1.',
    'Woods, towns and ridges give cover. Roads are fast. Only troops on foot can climb ridges. Your own towns repair the unit standing on them.',
    'Win by capturing the enemy headquarters or destroying every enemy unit.'
  ];
  function drawHelp(c) {
    c.fillStyle = 'rgba(10,8,14,0.72)'; c.fillRect(0, 0, W, H);
    panel(c, 150, 70, 1620, 940, 0.95, 22);
    gfx.text(c, 'HOW TO PLAY', 210, 138, 46, '#ffe9bf', 'left', 'display');
    gfx.text(c, 'Controls', 210, 216, 30, '#ffcf8a', 'left', 'ui', 700);
    HELP_ROWS.forEach((r, i) => { const y = 272 + i * 56; const gw = glyph(c, r[0], 210, y, 1.1); gfx.text(c, r[1], 210 + Math.max(gw, 76) + 22, y + 1, 26, '#f4ead8', 'left', 'ui', 500); });
    gfx.text(c, 'The rules', 800, 216, 30, '#ffcf8a', 'left', 'ui', 700);
    let y = 268;
    for (const s of HELP_RULES) { c.fillStyle = '#ffcf8a'; c.fillRect(800, y - 5, 10, 10); y += wrap(c, s, 828, y, 880, 34, 25, '#f4ead8', 500) * 34 + 18; }
    gfx.text(c, 'Units', 800, y + 18, 30, '#ffcf8a', 'left', 'ui', 700); y += 62;
    ORDER.forEach((k, i) => {
      const U = UNITS[k], yy = y + i * 40;
      gfx.text(c, U.label, 800, yy, 24, '#ffe9bf', 'left', 'ui', 700);
      gfx.text(c, U.cost + ' cr', 960, yy, 24, '#cfc3b0', 'left', 'ui', 500);
      gfx.text(c, 'move ' + U.move + ' ' + MOVES[U.mt].toLowerCase() + (U.indirect ? ', range ' + U.rmin + '-' + U.rmax : '') + '. ' + U.role, 1060, yy, 22, '#f4ead8', 'left', 'ui', 500);
    });
    hints(c, W / 2, 964, [['B', 'Back']], 'center');
  }

  function makeScene(mi, o) {
    o = o || {};
    backdrop();
    const B = makeBattle(mi, !!o.demo), G = paintGround(B), props = makeProps(B), w = B.w, h = B.h, N = w * h;
    const seq = [], ghosts = [], parts = [], shots = [], pops = [], wrecks = [], items = [], pool = [], nav = makeNav();
    const cam = { x: G.mw / 2, y: G.mh / 2, yaw: 0, q: 0, from: 0, k: 1, c: 1, s: 0, panx: 0, pany: 0, hold: false, z0: 4, z1: 4 };
    S = 4;
    const cur = { x: B.hq[0].x, y: B.hq[0].y, vx: B.hq[0].x, vy: B.hq[0].y };
    const P = { B, cam, cur, seq, auto: o.auto || [false, true], t: 0, mode: 'idle', sel: null, menu: null, insp: null, banner: null, done: false, started: false, quiet: !!o.demo, fast: false, help: false, focus: null, note: '', noteT: 0, smokeT: 0 };
    let ai = { built: false }, PX = 0, PY = 0;
    const VY = H / 2 + 26;
    const snd = (n, a) => { if (!AG.demo) sfx[n](a); };
    const buzz = (a, b, ms) => { if (!AG.demo) AG.input.rumble(a, b, ms); };
    const human = () => !P.auto[B.turn];
    function proj(ax, ay) { const dx = ax - cam.x, dy = ay - cam.y; PX = W / 2 + (dx * cam.c - dy * cam.s) * S; PY = VY + (dx * cam.s + dy * cam.c) * S * SQ; }
    function pop(u, str, col) { pops.push({ x: u.vx * TILE + 12, y: u.vy * TILE + 12, z: 16, str, col, t: 0 }); }
    function say(s) { P.note = s; P.noteT = 2.2; }

    /* ---------- the animation queue: rules are applied at once, these steps show what happened ---------- */
    function runSeq(dt) {
      let guard = 0;
      while (seq.length && guard++ < 40) {
        const s = seq[0];
        if (!s.go) { s.go = true; s.t = 0; if (s.on) s.on(); }
        s.t += dt;
        const k = s.dur > 0 ? Math.min(1, s.t / s.dur) : 1;
        if (s.tick) s.tick(k);
        if (k < 1) break;
        seq.shift(); if (s.off) s.off(); dt = 0;
      }
    }
    function animMove(u, path) {
      const from = path[0], end = path[path.length - 1], n = path.length - 1, U = UNITS[u.type];
      moveUnit(B, u, end % w, (end / w) | 0);
      if (!n) return;
      let stamp = 0;
      seq.push({
        dur: n * 0.115, on() { snd(U.mt === 'foot' ? 'land' : 'dash'); },
        tick(k) {
          const f = k * n, i = Math.min(n - 1, Math.floor(f)), r = f - i, a = path[i], b = path[i + 1], ax = a % w, ay = (a / w) | 0, bx = b % w, by = (b / w) | 0;
          u.vx = lerp(ax, bx, r); u.vy = lerp(ay, by, r); u.aim = Math.atan2(by - ay, bx - ax);
          if (f - stamp > 0.14 && U.mt !== 'foot') {
            stamp = f;
            const wx = u.vx * TILE + 12, wy = u.vy * TILE + 12, tt = B.tiles[Math.round(u.vy) * w + Math.round(u.vx)].t;
            if (U.mt === 'tracks' && tt !== 'bridge' && tt !== 'road') { const d = G.dx; d.save(); d.translate(wx + GM, wy + GM); d.rotate(u.face); d.fillStyle = 'rgba(38,28,22,0.2)'; d.fillRect(-1, -5.5, 2, 2); d.fillRect(-1, 3.5, 2, 2); d.restore(); }
            else if (U.mt === 'wheels') parts.push({ kind: 1, x: wx - Math.cos(u.face) * 7, y: wy - Math.sin(u.face) * 7, z: 1, vx: rnd(-3, 3), vy: rnd(-3, 3), vz: rnd(3, 8), t: 0, life: rnd(0.35, 0.6), c1: '#c9b78c', size: rnd(1, 1.8), grow: 3 });
          }
        },
        off() { u.vx = u.x; u.vy = u.y; }
      });
    }
    function muzzle(u, ang) {      // where a unit's shot leaves it, in world art px and height
      const m = unitModel(u.team, u.type), p = m.piv || [0, 0, 0], ca = Math.cos(u.face), sa = Math.sin(u.face);
      return [u.vx * TILE + 12 + p[0] * ca - p[1] * sa + Math.cos(ang) * m.muz[0], u.vy * TILE + 12 + p[0] * sa + p[1] * ca + Math.sin(ang) * m.muz[0], m.muz[1] + u.lz];
    }
    function shotSteps(a, d, dmg, hpAfter, dead) {
      const ang = Math.atan2(d.y - a.y, d.x - a.x), kind = UNITS[a.type].shot, m = unitModel(a.team, a.type), tcol = a.team ? '#ffb45a' : '#bff4ff';
      const fly = kind === 'shell' ? 0.75 : kind === 'rocket' ? 0.4 : kind === 'cannon' ? 0.16 : 0.34;
      seq.push({ dur: 0.24, on() { P.focus = a; if (m.tur) a.taim = ang; else a.aim = ang; } });
      seq.push({
        dur: fly, on() {
          const mz = muzzle(a, ang), tx = d.vx * TILE + 12, ty = d.vy * TILE + 12, tz = 4 + d.lz;
          a.rec = kind === 'cannon' || kind === 'shell' ? 3 : 1;
          parts.push({ kind: 2, x: mz[0], y: mz[1], z: mz[2], vx: 0, vy: 0, vz: 0, t: 0, life: 0.1, c1: '#fff3c4', size: kind === 'cannon' || kind === 'shell' ? 4 : 2.4 });
          for (let i = 0; i < 4; i++) parts.push({ kind: 1, x: mz[0], y: mz[1], z: mz[2], vx: Math.cos(ang) * rnd(4, 16) + rnd(-4, 4), vy: Math.sin(ang) * rnd(4, 16) + rnd(-4, 4), vz: rnd(2, 8), t: 0, life: rnd(0.3, 0.6), c1: '#d8d2c8', size: rnd(1, 2), grow: 3 });
          if (kind === 'rifle' || kind === 'mg') { const n = kind === 'mg' ? 6 : 4; for (let i = 0; i < n; i++) shots.push({ x0: mz[0], y0: mz[1], z0: mz[2], x1: tx + rnd(-4, 4), y1: ty + rnd(-4, 4), z1: tz + rnd(-2, 3), t: -i * (fly - 0.12) / n, dur: 0.12, kind: 0, arc: 0, col: tcol }); snd('shoot'); }
          else { shots.push({ x0: mz[0], y0: mz[1], z0: mz[2], x1: tx, y1: ty, z1: tz, t: 0, dur: fly, kind: kind === 'cannon' ? 1 : 2, arc: kind === 'shell' ? 34 : kind === 'rocket' ? 5 : 0, col: tcol }); snd(kind === 'rocket' ? 'dash' : 'bump'); fx.shake(kind === 'rocket' ? 0.06 : 0.14); }
        }
      });
      seq.push({
        dur: dead ? 0.5 : 0.34, on() {
          const tx = d.vx * TILE + 12, ty = d.vy * TILE + 12;
          d.shp = hpAfter; d.hurt = 0.25;
          for (let i = 0; i < 10; i++) parts.push({ kind: 3, x: tx + rnd(-3, 3), y: ty + rnd(-3, 3), z: 4 + d.lz, vx: rnd(-34, 34), vy: rnd(-34, 34), vz: rnd(20, 70), t: 0, life: rnd(0.25, 0.5), c1: i % 2 ? '#ffe9a8' : '#ffb04a', size: 1 });
          for (let i = 0; i < 3; i++) parts.push({ kind: 1, x: tx + rnd(-4, 4), y: ty + rnd(-4, 4), z: 5 + d.lz, vx: rnd(-5, 5), vy: rnd(-5, 5), vz: rnd(8, 16), t: 0, life: rnd(0.4, 0.8), c1: '#8a8480', size: rnd(1.5, 2.5), grow: 4 });
          pop(d, dmg >= 10 ? '-' + (Math.round(dmg) / 10).toFixed(1).replace('.0', '') : '0', dmg >= 10 ? '#ffd27a' : '#cfc7bb');
          if (dead) boom(d); else { snd('hit'); buzz(0.35, 0.5, 110); fx.shake(0.1); }
        }
      });
    }
    function animAttack(a, d) {
      const r = doAttack(B, a, d);
      if (r.dDead) ghosts.push(d);
      if (r.aDead) ghosts.push(a);
      shotSteps(a, d, r.deal, d.hp, r.dDead);
      if (!r.dDead && r.countered) shotSteps(d, a, r.take, a.hp, r.aDead);
      seq.push({ dur: 0.12, off() { a.taim = null; d.taim = null; } });
    }
    function boom(u) {
      const gi = ghosts.indexOf(u); if (gi >= 0) ghosts.splice(gi, 1);
      const m = unitModel(u.team, u.type), ax = u.vx * TILE + 12, ay = u.vy * TILE + 12;
      // the stack comes apart: every slice is thrown up and outwards on its own, tumbles down and lies on the table for a moment
      {
        const hk = yawFrame(u.face + cam.yaw), hq = hk * TAU / YAWS, out = rnd(0, TAU);
        for (const M of m.tur ? [m.hull, m.tur] : [m.hull]) {
          const isT = M === m.tur, st = sliceStrip(M, VAR.n, isT ? yawFrame(u.tf + cam.yaw) : hk), sl = [];
          let px = 0, py = 0, pz = 0;
          if (isT) { const p = m.piv; px = p[0] * Math.cos(hq) - p[1] * Math.sin(hq); py = p[0] * Math.sin(hq) + p[1] * Math.cos(hq); pz = p[2]; }
          for (let z = 0; z < st.n; z++) {
            const an = out + z * 2.4 + rnd(-0.5, 0.5), sp = (isT ? 11 : 5) + z * 1.5 + rnd(0, 6);
            sl.push({ x: 0, y: 0, h: z + pz + u.lz, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, vz: (isT ? 70 : 42) + z * 7 + rnd(0, 26), down: false, d: z * 0.012 });
          }
          wrecks.push({ M, st, x: ax, y: ay, px, py, sl, t: 0, life: 1.7 });
        }
      }
      for (const M of m.tur ? [m.hull, m.tur] : [m.hull]) {
        const v = M.v, a = M === m.tur ? u.tf : u.face, ca = Math.cos(a), sa = Math.sin(a);
        for (let z = 0; z < v.h; z++) for (let y = 0; y < v.l; y++) for (let x = 0; x < v.w; x++) {
          const i = (z * v.l + y) * v.w + x, cc = v.d[i];
          if (!cc || hash2(i, u.id) > 0.05) continue;
          const lx = x - (v.w - 1) / 2, ly = y - (v.l - 1) / 2, ox = lx * ca - ly * sa, oy = lx * sa + ly * ca, sp = rnd(2.5, 6);
          parts.push({ kind: 0, x: ax + ox, y: ay + oy, z: z + M.zb + u.lz, vx: ox * sp + rnd(-14, 14), vy: oy * sp + rnd(-14, 14), vz: rnd(34, 80) + z * 4, t: 0, life: rnd(0.8, 1.5), c1: css32(TONE[cc * 4 + 3]), c2: css32(TONE[cc * 4 + 1]), size: hash2(i, 3) < 0.35 ? 2 : 1 });
        }
      }
      for (let i = 0; i < 9; i++) parts.push({ kind: 1, x: ax + rnd(-6, 6), y: ay + rnd(-6, 6), z: rnd(2, 8), vx: rnd(-10, 10), vy: rnd(-10, 10), vz: rnd(10, 26), t: -i * 0.02, life: rnd(0.3, 0.55), c1: i % 3 ? '#ffb347' : '#fff0b0', size: rnd(2.5, 4.5), grow: 5 });
      for (let i = 0; i < 9; i++) parts.push({ kind: 1, x: ax + rnd(-6, 6), y: ay + rnd(-6, 6), z: rnd(4, 10), vx: rnd(-7, 7), vy: rnd(-7, 7), vz: rnd(10, 24), t: -0.12 - i * 0.05, life: rnd(0.9, 1.6), c1: i % 2 ? '#4a4448' : '#6b6468', size: rnd(2.5, 4), grow: 4 });
      for (let i = 0; i < 16; i++) parts.push({ kind: 3, x: ax, y: ay, z: 5, vx: rnd(-60, 60), vy: rnd(-60, 60), vz: rnd(30, 110), t: 0, life: rnd(0.4, 0.8), c1: i % 2 ? '#ffe9a8' : '#ff9a3c', size: 1 });
      const d = G.dx; d.fillStyle = 'rgba(24,16,18,0.42)';
      for (let i = 0; i < 26; i++) { const an = rnd(0, TAU), rr2 = Math.sqrt(Math.random()) * 8; d.fillRect(Math.round(ax + GM + Math.cos(an) * rr2 - 1), Math.round(ay + GM + Math.sin(an) * rr2 - 1), 2 + (i % 2), 2); }
      fx.shake(0.5); fx.flash('#ffd9a0', 0.16); snd('boom'); buzz(0.9, 0.7, 280);
    }
    function animCapture(u) {
      const r = doCapture(B, u), t = r.t;
      seq.push({
        dur: 0.6, on() {
          P.focus = u; t.flash = 1;
          if (r.done) { snd('power'); buzz(0.5, 0.7, 220); pop(u, t.T.hq ? 'Headquarters taken!' : 'Captured!', ARMY[u.team].pale); for (let i = 0; i < 14; i++) parts.push({ kind: 3, x: t.x * TILE + 12, y: t.y * TILE + 12, z: 12, vx: rnd(-40, 40), vy: rnd(-40, 40), vz: rnd(30, 90), t: 0, life: rnd(0.5, 0.9), c1: ARMY[u.team].pale, size: 1 }); }
          else { snd('coin'); buzz(0.2, 0.3, 90); pop(u, 'Capturing ' + (RULES.capture - t.cap) + '/' + RULES.capture, ARMY[u.team].pale); }
        }
      });
    }
    function animBuild(team, type, t) {
      const u = doBuild(B, team, type, t); u.grow = 0; u.dim = false;
      seq.push({ dur: 0.75, on() { P.focus = u; snd('spring'); }, tick(k) { u.grow = k; }, off() { u.grow = 1; snd('pickup'); for (let i = 0; i < 5; i++) parts.push({ kind: 1, x: t.x * TILE + 12 + rnd(-8, 8), y: t.y * TILE + 12 + rnd(-8, 8), z: 1, vx: rnd(-8, 8), vy: rnd(-8, 8), vz: rnd(3, 9), t: 0, life: rnd(0.3, 0.6), c1: '#d8d2c8', size: rnd(1, 2), grow: 3 }); } });
    }
    function turnBanner(info) {
      seq.push({
        dur: P.quiet ? 0.8 : 1.7, on() {
          P.banner = { team: info.team, day: B.day, inc: info.inc, half: info.half, k: 0 }; P.focus = null;
          for (const u of B.units) u.dim = false;
          for (const u of info.healed) { u.shp = u.hp; pop(u, '+' + TERRAIN.town.repair, '#a8e6a0'); }
          snd(info.team === 0 ? 'start' : 'alarm');
        }, tick(k) { P.banner.k = k; }, off() { P.banner = null; }
      });
    }
    function doEnd() {
      P.sel = null; P.insp = null; P.menu = null; P.mode = 'idle';
      const day0 = B.day, info = endTurn(B);
      if (B.day !== day0) { const d = G.dx; d.save(); d.globalCompositeOperation = 'destination-out'; d.fillStyle = 'rgba(0,0,0,0.3)'; d.fillRect(0, 0, G.gw, G.gh); d.restore(); }
      if (info) turnBanner(info);
    }
    function aiAct() {
      const a = aiNext(B, ai);
      if (a.end) { ai = { built: false }; return doEnd(); }
      if (a.build) return animBuild(B.turn, a.build.type, a.build.fac);
      const u = a.u, R = reach(B, u), path = pathFrom(R, a.n), from = u.y * w + u.x;
      seq.push({ dur: 0.3, on() { P.focus = u; } });
      animMove(u, path); settle(B, u, from);
      if (a.act === 'attack' && a.e && !a.e.dead && inRange(u, u.x, u.y, a.e)) animAttack(u, a.e);
      else if (a.act === 'capture') animCapture(u);
      else if (a.act === 'construct') doConstruct(B, u, a.kind);
      else u.ready = false;
      seq.push({ dur: 0.1 });
    }
    P.begin = function () { if (P.started) return; P.started = true; turnBanner(startTurn(B)); };
    /* the largest whole scale (4, else 3) at which the table fits the screen once it has turned to quarter q */
    function fitScale(q) {
      const side = ((q % 2) + 2) % 2, ex = (side ? G.mh : G.mw) / 2 + GM, ey = (side ? G.mw : G.mh) / 2 + GM;
      for (const z of [4, 3]) if (ex + 8 <= W / (2 * z) && ey + 6 <= H / (2 * z * SQ)) return z;
      return 4;
    }
    P.fit = fitScale;
    P.turn = function (d) { cam.q += d; cam.from = cam.yaw; cam.k = 0; cam.z0 = S; cam.z1 = fitScale(cam.q); };

    /* ---------- the player's hand ---------- */
    function rangeOf(u) {       // where a unit can stop, and what it could hit from there
      const R = reach(B, u), mv = new Uint8Array(N), atk = new Uint8Array(N), U = UNITS[u.type];
      for (let n = 0; n < N; n++) if (R.cost[n] >= 0 && canStop(B, u, n)) mv[n] = 1;
      if (U.indirect) { for (let n = 0; n < N; n++) { const d = dist(u.x, u.y, n % w, (n / w) | 0); if (d >= U.rmin && d <= U.rmax) atk[n] = 1; } }
      else for (let n = 0; n < N; n++) if (mv[n]) for (const d of DIRS) { const x = n % w + d[0], y = ((n / w) | 0) + d[1]; if (x >= 0 && y >= 0 && x < w && y < h) atk[y * w + x] = 1; }
      return { u, R, mv, atk };
    }
    function select(u) { const s = rangeOf(u); s.from = u.y * w + u.x; s.path = [s.from]; s.face0 = u.face; P.sel = s; P.insp = null; P.mode = 'move'; snd('select'); updatePath(); }
    function updatePath() {
      const s = P.sel, n = cur.y * w + cur.x, U = UNITS[s.u.type];
      if (!s.mv[n] && s.R.cost[n] < 0) return;
      const i = s.path.indexOf(n);
      if (i >= 0) { s.path.length = i + 1; return; }
      const last = s.path[s.path.length - 1];
      if (dist(last % w, (last / w) | 0, cur.x, cur.y) === 1) {
        let cost = B.tiles[n].T.cost[U.mt]; for (let k = 1; k < s.path.length; k++) cost += B.tiles[s.path[k]].T.cost[U.mt];
        if (cost <= U.move) { s.path.push(n); return; }
      }
      s.path = pathFrom(s.R, n);
    }
    function attackFrom(s, e) {
      const u = s.u, U = UNITS[u.type];
      if (U.indirect) return inRange(u, u.x, u.y, e) ? s.from : -1;
      const last = s.path[s.path.length - 1];
      if (s.mv[last] && dist(last % w, (last / w) | 0, e.x, e.y) === 1) return last;
      let best = -1, bv = 1e9;
      for (const d of DIRS) { const x = e.x + d[0], y = e.y + d[1]; if (x < 0 || y < 0 || x >= w || y >= h) continue; const n = y * w + x; if (!s.mv[n]) continue; const v = s.R.cost[n] - B.tiles[n].T.cover * 0.6; if (v < bv) { bv = v; best = n; } }
      return best;
    }
    function go(n, e) {
      const s = P.sel, u = s.u, path = s.path[s.path.length - 1] === n ? s.path.slice() : pathFrom(s.R, n);
      P.mode = 'busy'; snd('select');
      animMove(u, path);
      seq.push({ dur: 0, off() { openAction(e); } });
    }
    function openAction(e) {
      const s = P.sel, u = s.u, U = UNITS[u.type], moved = u.y * w + u.x !== s.from, t = B.tiles[u.y * w + u.x];
      s.targets = U.indirect && moved ? [] : targetsFrom(B, u, u.x, u.y);
      s.direct = false;
      if (e && s.targets.includes(e)) { s.direct = true; return aimAt(s.targets.indexOf(e)); }
      const it = [];
      if (s.targets.length) it.push({ id: 'attack', label: 'Attack' });
      if (U.capture && t.T.building && t.owner !== u.team) it.push({ id: 'capture', label: 'Capture' });
      it.push({ id: 'wait', label: 'Wait' });
      P.mode = 'action'; P.menu = { kind: 'action', items: it, idx: 0, u };
    }
    function aimAt(i) { const s = P.sel, e = s.targets[i]; s.ti = i; s.fc = forecast(B, s.u, s.u.x, s.u.y, e); P.mode = 'target'; P.menu = null; cur.x = e.x; cur.y = e.y; }
    function undoMove() {
      const s = P.sel, u = s.u;
      moveUnit(B, u, s.from % w, (s.from / w) | 0); u.vx = u.x; u.vy = u.y; u.aim = s.face0; u.face = s.face0;
      P.menu = null; P.mode = 'move'; s.path = [s.from]; cur.x = u.x; cur.y = u.y; snd('back');
    }
    function finishUnit() { const s = P.sel; settle(B, s.u, s.from); P.sel = null; P.menu = null; P.mode = 'idle'; cur.x = s.u.x; cur.y = s.u.y; }
    function openField() { P.menu = { kind: 'field', items: [{ id: 'end', label: 'End turn' }, { id: 'help', label: 'How to play' }, { id: 'no', label: 'Back' }], idx: 0 }; snd('select'); }
    function askEnd() {
      let left = 0; for (const u of B.units) if (u.team === B.turn && u.ready) left++;
      if (!left) { snd('select'); return doEnd(); }
      P.menu = { kind: 'confirm', items: [{ id: 'end', label: 'End turn' }, { id: 'no', label: 'Keep playing' }], idx: 1, note: left + (left === 1 ? ' unit' : ' units') + ' can still act' }; snd('select');
    }
    function menuPick(it) {
      const m = P.menu;
      if (m.kind === 'build') {
        if (B.funds[B.turn] < UNITS[it.id].cost) { snd('back'); return say('Not enough credits'); }
        P.menu = null; snd('select'); return animBuild(B.turn, it.id, m.tile);
      }
      snd('select');
      if (it.id === 'end') return doEnd();
      if (it.id === 'help') { P.menu = null; P.help = true; return; }
      if (it.id === 'no') { P.menu = null; return; }
      if (it.id === 'attack') return aimAt(0);
      if (it.id === 'capture') { const u = P.sel.u; finishUnit(); return animCapture(u); }
      if (it.id === 'wait') { const u = P.sel.u; finishUnit(); u.ready = false; }
    }
    function input(ctl, dt) {
      if (P.help) { if (ctl.hit.a || ctl.hit.b) { P.help = false; snd('back'); } return; }
      const nv = nav(ctl, dt);
      if (P.menu) {
        const m = P.menu;
        if (nv.y) { m.idx = (m.idx + nv.y + m.items.length) % m.items.length; snd('tick'); }
        if (ctl.hit.a) menuPick(m.items[m.idx]);
        else if (ctl.hit.b) { if (m.kind === 'action') undoMove(); else { P.menu = null; snd('back'); } }
        return;
      }
      if (P.mode === 'target') {
        const s = P.sel;
        if ((nv.x || nv.y) && s.targets.length > 1) { aimAt((s.ti + (nv.x > 0 || nv.y > 0 ? 1 : s.targets.length - 1)) % s.targets.length); snd('tick'); }
        if (ctl.hit.a) { const u = s.u, e = s.targets[s.ti]; finishUnit(); snd('select'); animAttack(u, e); }
        else if (ctl.hit.b) { if (s.direct) undoMove(); else { cur.x = s.u.x; cur.y = s.u.y; openAction(null); snd('back'); } }
        return;
      }
      if (nv.x || nv.y) {
        let dx = nv.x, dy = nv.y; const q = ((cam.q % 4) + 4) % 4;
        for (let i = 0; i < q; i++) { const t = dx; dx = dy; dy = -t; }       // screen direction to map direction under the current turn
        const nx = clamp(cur.x + dx, 0, w - 1), ny = clamp(cur.y + dy, 0, h - 1);
        if (nx !== cur.x || ny !== cur.y) { cur.x = nx; cur.y = ny; cam.hold = false; snd('tick'); if (P.mode === 'move') updatePath(); }
      }
      const n = cur.y * w + cur.x, occ = B.occ[n], t = B.tiles[n];
      if (ctl.hit.x) {
        const list = B.units.filter(u => u.team === B.turn && u.ready);
        if (list.length) { const i = list.indexOf(occ), u = list[(i + 1) % list.length]; cur.x = u.x; cur.y = u.y; cam.hold = false; snd('move'); if (P.mode === 'move') { P.sel = null; P.mode = 'idle'; } } else snd('back');
      } else if (ctl.hit.y) { if (P.mode === 'move') { P.sel = null; P.mode = 'idle'; } askEnd(); }
      else if (ctl.hit.a) {
        if (P.mode === 'move') {
          const s = P.sel, u = s.u;
          if (occ && occ.team !== u.team) { const from = attackFrom(s, occ); if (from < 0) { snd('back'); say('Out of reach'); } else go(from, occ); }
          else if (s.mv[n]) go(n, null);
          else if (occ && occ.team === u.team && occ.ready) select(occ);
          else { snd('back'); say(occ ? 'That tile is taken' : 'Too far'); }
        } else if (occ && occ.team === B.turn) { if (occ.ready) select(occ); else openField(); }
        else if (occ) { P.insp = P.insp && P.insp.u === occ ? null : rangeOf(occ); snd('select'); }
        else if (t.T.builds && t.owner === B.turn) { P.menu = { kind: 'build', items: ORDER.map(k => ({ id: k })), idx: 0, tile: t }; snd('select'); }
        else openField();
      } else if (ctl.hit.b) {
        if (P.mode === 'move') { cur.x = P.sel.u.x; cur.y = P.sel.u.y; P.sel = null; P.mode = 'idle'; snd('back'); }
        else if (P.insp) { P.insp = null; snd('back'); }
      }
    }

    /* ---------- per-frame ---------- */
    P.update = function (dt, ctl) {
      P.t += dt; if (P.noteT > 0) P.noteT -= dt;
      const quick = (ctl && ctl.rt > 0.4) || P.fast ? 4 : 1;
      if (ctl && !P.help) {
        if (ctl.hit.lb) { P.turn(-1); snd('move'); } if (ctl.hit.rb) { P.turn(1); snd('move'); }
        if (Math.abs(ctl.rx) + Math.abs(ctl.ry) > 0.1) { cam.panx = clamp(cam.panx + ctl.rx * 220 * dt, -110, 110); cam.pany = clamp(cam.pany + ctl.ry * 220 * dt, -110, 110); cam.hold = true; }
      }
      if (!cam.hold) { cam.panx = damp(cam.panx, 0, 6, dt); cam.pany = damp(cam.pany, 0, 6, dt); }
      if (cam.k < 1) { cam.k = Math.min(1, cam.k + dt / 0.5); const e = cam.k, sm = e * e * e * (e * (e * 6 - 15) + 10); cam.yaw = lerp(cam.from, cam.q * TAU / 4, sm); S = cam.k >= 1 ? cam.z1 : lerp(cam.z0, cam.z1, sm); }
      cam.c = Math.cos(cam.yaw); cam.s = Math.sin(cam.yaw);
      runSeq(dt * quick);
      if (B.over && !P.ending) { P.ending = true; P.sel = null; P.menu = null; P.insp = null; P.mode = 'idle'; seq.push({ dur: 1.5, off() { P.done = true; } }); }
      if (!seq.length && !B.over && P.started) {
        for (const u of B.units) u.dim = u.team === B.turn && !u.ready;
        if (P.auto[B.turn]) aiAct(); else if (ctl) input(ctl, dt);
      }
      // units ease towards where the rules say they are facing and standing
      for (let g = 0; g < 2; g++) for (const u of g ? ghosts : B.units) {
        if (u.aim !== undefined && u.aim !== null) u.face = turnTo(u.face, u.aim, dt * 11 * quick);
        u.tf = turnTo(u.tf, u.taim !== undefined && u.taim !== null ? u.taim : u.face, dt * 9 * quick);
        u.rec = Math.max(0, u.rec - dt * 9);
        if (u.hurt > 0) u.hurt -= dt;
        const t = B.tiles[clamp(Math.round(u.vy), 0, h - 1) * w + clamp(Math.round(u.vx), 0, w - 1)];
        u.lz = damp(u.lz, t.T.lift || 0, 12, dt); u.bo = damp(u.bo, t.T.building ? 1 : 0, 12, dt);
      }
      for (const t of B.tiles) if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 2);
      cur.vx = damp(cur.vx, cur.x, 22, dt); cur.vy = damp(cur.vy, cur.y, 22, dt);
      // the camera keeps the cursor (or whoever is acting) in view
      {
        const f = P.focus && (P.auto[B.turn] || seq.length) ? P.focus : cur, fx2 = f.vx * TILE + 12, fy2 = f.vy * TILE + 12, c = cam.c, s = cam.s, hw = G.mw / 2, hh = G.mh / 2;
        const ex = Math.abs(hw * c) + Math.abs(hh * s) + GM, ey = Math.abs(hw * s) + Math.abs(hh * c) + GM, vw = W / (2 * S), vh = H / (2 * S * SQ);
        const rx = (fx2 - hw) * c - (fy2 - hh) * s, ry = (fx2 - hw) * s + (fy2 - hh) * c;
        const tx = (ex + 8 <= vw ? 0 : clamp(rx, -(ex + 8 - vw), ex + 8 - vw)) + cam.panx, ty = (ey + 6 <= vh ? 0 : clamp(ry, -(ey + 30 - vh), ey + 14 - vh)) + cam.pany;
        cam.x = damp(cam.x, hw + tx * c + ty * s, 6, dt); cam.y = damp(cam.y, hh - tx * s + ty * c, 6, dt);
      }
      // effects
      for (let i = wrecks.length - 1; i >= 0; i--) {
        const wk = wrecks[i]; wk.t += dt;
        if (wk.t >= wk.life) { wrecks.splice(i, 1); continue; }
        for (const q of wk.sl) {
          if (q.down || wk.t < q.d) continue;
          q.x += q.vx * dt; q.y += q.vy * dt; q.h += q.vz * dt; q.vz -= 230 * dt;
          if (q.h <= 0) { q.h = 0; if (q.vz < -60) { q.vz = -q.vz * 0.3; q.vx *= 0.5; q.vy *= 0.5; } else q.down = true; }
        }
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]; p.t += dt;
        if (p.t < 0) continue;
        if (p.t >= p.life) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.kind === 0 || p.kind === 3) { p.vz -= 190 * dt; if (p.z < 0) { p.z = 0; p.vz = -p.vz * 0.35; p.vx *= 0.5; p.vy *= 0.5; } }
        else if (p.kind === 1) { p.vx *= 1 - 2 * dt; p.vy *= 1 - 2 * dt; }
      }
      for (let i = shots.length - 1; i >= 0; i--) {
        const s = shots[i]; s.t += dt * quick;
        if (s.kind === 2 && s.t > 0 && Math.random() < 0.6) { const k = clamp(s.t / s.dur, 0, 1); parts.push({ kind: 1, x: lerp(s.x0, s.x1, k), y: lerp(s.y0, s.y1, k), z: lerp(s.z0, s.z1, k) + s.arc * 4 * k * (1 - k), vx: 0, vy: 0, vz: 3, t: 0, life: 0.35, c1: '#cfc8be', size: 1.2, grow: 2 }); }
        if (s.t >= s.dur) { shots[i] = shots[shots.length - 1]; shots.pop(); }
      }
      for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > 1.3) pops.splice(i, 1); }
      // chimneys
      P.smokeT -= dt;
      if (P.smokeT <= 0) {
        P.smokeT = 0.32;
        for (const p of props) if (p.m.smoke && p.t.owner >= 0) for (const sm of p.m.smoke) {
          if (Math.random() < 0.45) continue;
          const v = p.m.hull.v, lx = sm[0] - (v.w - 1) / 2, ly = sm[1] - (v.l - 1) / 2, ca = Math.cos(p.a), sa = Math.sin(p.a);
          parts.push({ kind: 1, x: p.x + lx * ca - ly * sa, y: p.y + lx * sa + ly * ca, z: sm[2], vx: rnd(1, 4), vy: rnd(-1.5, 0.5), vz: rnd(5, 9), t: 0, life: rnd(1.4, 2.4), c1: Math.random() < 0.5 ? '#a9a39c' : '#8d8782', size: rnd(1, 1.6), grow: 2.4, soft: 0.7 });
        }
      }
    };

    /* ---------- drawing ---------- */
    function groundSpace(c, dy) { c.translate(W / 2, VY + (dy || 0)); c.scale(S, S * SQ); c.rotate(cam.yaw); c.translate(-cam.x, -cam.y); }
    function tileSet(c, set, fill, edge) {
      c.fillStyle = fill;
      for (let n = 0; n < N; n++) if (set[n]) c.fillRect((n % w) * TILE + 1, ((n / w) | 0) * TILE + 1, TILE - 2, TILE - 2);
      c.fillStyle = edge;
      for (let n = 0; n < N; n++) {
        if (!set[n]) continue;
        const x = n % w, y = (n / w) | 0, X = x * TILE, Y = y * TILE;
        if (x === 0 || !set[n - 1]) c.fillRect(X, Y, 1, TILE);
        if (x === w - 1 || !set[n + 1]) c.fillRect(X + TILE - 1, Y, 1, TILE);
        if (y === 0 || !set[n - w]) c.fillRect(X, Y, TILE, 1);
        if (y === h - 1 || !set[n + w]) c.fillRect(X, Y + TILE - 1, TILE, 1);
      }
    }
    function drawGround(c) {
      c.imageSmoothingEnabled = true; c.drawImage(tableC, 0, 0, W, H); c.imageSmoothingEnabled = false;
      // the board's shadow on the table, then its edge, then its painted top
      c.save(); groundSpace(c, 52); c.fillStyle = 'rgba(8,5,10,0.4)'; c.fillRect(-GM - 5, -GM - 5, G.gw + 10, G.gh + 10); c.restore();
      for (let dy = 28; dy >= 4; dy -= 4) { c.save(); groundSpace(c, dy); c.fillStyle = dy > 20 ? '#1e1512' : dy > 8 ? '#2f211b' : '#43302a'; c.fillRect(-GM, -GM, G.gw, G.gh); c.restore(); }
      c.save(); groundSpace(c, 0);
      c.drawImage(G.c, -GM, -GM);
      const g = P.t * 0.5;
      c.globalAlpha = 0.35 + 0.3 * Math.sin(g); c.drawImage(G.glint[0], -GM + Math.sin(g * 0.7) * 1.5, -GM);
      c.globalAlpha = 0.35 + 0.3 * Math.sin(g + Math.PI); c.drawImage(G.glint[1], -GM - Math.sin(g * 0.6 + 1) * 1.5, -GM);
      c.globalAlpha = 1; c.drawImage(G.dec, -GM, -GM);
      if (P.hudOn) {
        const pulse = 0.5 + 0.5 * Math.sin(P.t * 4);
        if (P.insp) { tileSet(c, P.insp.atk, 'rgba(226,70,54,0.2)', 'rgba(255,120,96,0.75)'); tileSet(c, P.insp.mv, rgba(ARMY[P.insp.u.team].col, 0.22), rgba(ARMY[P.insp.u.team].pale, 0.7)); }
        const s = P.sel;
        if (s && (P.mode === 'move' || P.mode === 'busy')) {
          const only = new Uint8Array(N); for (let n = 0; n < N; n++) only[n] = s.atk[n] && (!s.mv[n] || (B.occ[n] && B.occ[n].team !== s.u.team)) ? 1 : 0;
          tileSet(c, only, 'rgba(226,70,54,' + (0.2 + pulse * 0.08) + ')', 'rgba(255,128,100,0.85)');
          tileSet(c, s.mv, 'rgba(255,236,170,' + (0.2 + pulse * 0.08) + ')', 'rgba(255,244,200,0.9)');
          if (s.path.length > 1 && P.mode === 'move') {
            const pt = i => [(s.path[i] % w) * TILE + 12, ((s.path[i] / w) | 0) * TILE + 12], L = s.path.length, a = pt(L - 2), e = pt(L - 1), ang = Math.atan2(e[1] - a[1], e[0] - a[0]);
            for (let pass = 0; pass < 2; pass++) {
              c.lineJoin = 'round'; c.lineCap = 'round'; c.lineWidth = pass ? 4 : 7; c.strokeStyle = c.fillStyle = pass ? '#fff6d8' : 'rgba(40,24,20,0.9)';
              c.beginPath(); c.moveTo(pt(0)[0], pt(0)[1]); for (let i = 1; i < L - 1; i++) c.lineTo(pt(i)[0], pt(i)[1]); c.lineTo(e[0] - Math.cos(ang) * 5, e[1] - Math.sin(ang) * 5); c.stroke();
              const r = pass ? 7 : 9.5; c.beginPath(); c.moveTo(e[0] + Math.cos(ang) * (pass ? 4 : 6), e[1] + Math.sin(ang) * (pass ? 4 : 6)); c.lineTo(e[0] - Math.cos(ang) * 5 + Math.cos(ang + 1.57) * r, e[1] - Math.sin(ang) * 5 + Math.sin(ang + 1.57) * r); c.lineTo(e[0] - Math.cos(ang) * 5 + Math.cos(ang - 1.57) * r, e[1] - Math.sin(ang) * 5 + Math.sin(ang - 1.57) * r); c.closePath(); c.fill();
            }
          }
        }
        if (s && P.mode === 'target') { const only = new Uint8Array(N); for (const e of s.targets) only[e.y * w + e.x] = 1; tileSet(c, only, 'rgba(226,70,54,' + (0.25 + pulse * 0.15) + ')', 'rgba(255,140,110,0.95)'); }
      }
      // capture rings on the ground
      for (const t of B.tiles) {
        if (!t.T.building) continue;
        const X = t.x * TILE + 12, Y = t.y * TILE + 12;
        if (t.cap < RULES.capture && t.by) { const u = B.units.find(q => q.id === t.by); if (u) { c.lineWidth = 2.5; c.strokeStyle = 'rgba(20,14,18,0.8)'; c.beginPath(); c.arc(X, Y, 11.5, 0, TAU); c.stroke(); c.lineWidth = 1.8; c.strokeStyle = ARMY[u.team].pale; c.beginPath(); c.arc(X, Y, 11.5, -Math.PI / 2, -Math.PI / 2 + TAU * (RULES.capture - t.cap) / RULES.capture); c.stroke(); } }
        if (t.flash > 0) { c.fillStyle = 'rgba(255,244,210,' + t.flash * 0.5 + ')'; c.fillRect(t.x * TILE, t.y * TILE, TILE, TILE); }
      }
      // cursor brackets
      if (P.hudOn && human() && P.started && !B.over && !P.menu) {
        const X = cur.vx * TILE, Y = cur.vy * TILE, g2 = 0.6 + Math.sin(P.t * 5) * 0.6, a = -g2, b2 = TILE + g2, L = 7;
        for (let pass = 0; pass < 2; pass++) {
          const th = pass ? 1.6 : 3.2, off = pass ? 0 : -0.8; c.fillStyle = pass ? (P.mode === 'target' ? '#ff9a7a' : '#fff2c4') : 'rgba(34,20,22,0.9)';
          for (const [px, py, sx, sy] of [[a, a, 1, 1], [b2, a, -1, 1], [a, b2, 1, -1], [b2, b2, -1, -1]]) {
            c.fillRect(X + px + (sx > 0 ? off : -L - off - (pass ? 0 : 0.8)), Y + py + (sy > 0 ? off : -th - off), L + (pass ? 0 : 1.6), th);
            c.fillRect(X + px + (sx > 0 ? off : -th - off), Y + py + (sy > 0 ? off : -L - off - (pass ? 0 : 0.8)), th, L + (pass ? 0 : 1.6));
          }
        }
      }
      c.restore();
    }
    function drawUnit(c, u, x, y) {
      const m = unitModel(u.team, u.type), V = u.dim && !u.dead ? VAR.d : VAR.n, a = u.face + cam.yaw, ta = u.tf + cam.yaw;
      y -= u.lz * S;
      if (u.ready && u.team === B.turn && human() && !seq.length && P.started) y -= Math.sin(P.t * 4.5 + u.id * 1.7) > 0.3 ? 2 : 0;
      if (u.grow < 1) {      // assembled slice by slice, each one dropping into place
        for (const M of m.tur ? [m.hull, m.tur] : [m.hull]) {
          const isT = M === m.tur, k = yawFrame(isT ? ta : a), key = isT ? 'st' : 'sh';
          if (!u[key] || u[key].k !== k) u[key] = sliceStrip(M, VAR.n, k);
          const st = u[key], g0 = isT ? 0.55 : 0, span = isT ? 0.45 : 0.7;
          let ox = 0, oy = 0;
          if (isT) { const q = yawFrame(a) * TAU / YAWS, p = m.piv; ox = (p[0] * Math.cos(q) - p[1] * Math.sin(q)) * S; oy = ((p[0] * Math.sin(q) + p[1] * Math.cos(q)) * SQ - p[2]) * S; }
          for (let z = 0; z < st.n; z++) {
            const p = clamp((u.grow - g0 - (z / st.n) * span * 0.8) / (span * 0.2), 0, 1); if (p <= 0) break;
            c.drawImage(st.c, 0, z * st.sh, M.cw, st.sh, Math.round(x + ox - (M.ocx + 0.5) * S), Math.round(y + oy - (z + M.ry + 0.5) * S - (1 - p) * (1 - p) * 44), M.cw * S, st.sh * S);
          }
        }
        return;
      }
      blitUnit(c, m, V, a, ta, x, y, S, u.rec);
      if (u.hurt > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, u.hurt * 4) * 0.55; blitUnit(c, m, VAR.n, a, ta, x, y, S, u.rec); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
      const st = strength(u.shp);
      if (st < 10 && !u.dead && P.hudOn) {
        const bx = Math.round(x + 14), by = Math.round(y - 6);
        c.fillStyle = 'rgba(22,16,22,0.95)'; c.fillRect(bx - 2, by - 2, 32, 32); c.fillStyle = ARMY[u.team].deep; c.fillRect(bx, by, 28, 28);
        c.fillStyle = ARMY[u.team].col; c.fillRect(bx, by, 28, 3);
        gfx.text(c, String(Math.max(1, st)), bx + 14, by + 16, 24, '#fff', 'center', 'ui', 700);
      }
    }
    function drawProp(c, p, x, y) {
      const k = yawFrame(p.a + cam.yaw);
      if (p.t.t === 'woods' && B.occ[p.t.n]) { const u = B.occ[p.t.n]; proj(u.vx * TILE + 12, u.vy * TILE + 12); if (y > PY - 6 && Math.abs(x - PX) < 70) c.globalAlpha = 0.38; }
      blit(c, p.m.hull, p.bld ? ownVar(p.t.owner) : VAR.n, k, x, y, S);
      c.globalAlpha = 1;
      if (p.bld && p.t.owner >= 0 && p.m.pole) {       // the owner's flag
        const v = p.m.hull.v, q = k * TAU / YAWS, pl = p.m.pole, ox = pl[0] - (v.w - 1) / 2, oy = pl[1] - (v.l - 1) / 2;
        const fx2 = Math.round(x + (ox * Math.cos(q) - oy * Math.sin(q)) * S), fy = Math.round(y + ((ox * Math.sin(q) + oy * Math.cos(q)) * SQ - pl[2]) * S), A = ARMY[p.t.owner];
        c.fillStyle = '#1c161e'; c.fillRect(fx2 - 3, fy - 38, 6, 40); c.fillStyle = '#d9d2c4'; c.fillRect(fx2 - 1, fy - 36, 2, 36);
        for (let i = 0; i < 4; i++) { const wv = Math.round(Math.sin(P.t * 5 - i * 0.9 + p.x) * 2); c.fillStyle = '#1c161e'; c.fillRect(fx2 + 1 + i * 6, fy - 38 + wv, 8, 18); c.fillStyle = i % 2 ? A.col : A.pale; c.fillRect(fx2 + 3 + i * 6, fy - 36 + wv, 6, 14); c.fillStyle = A.deep; c.fillRect(fx2 + 3 + i * 6, fy - 26 + wv, 6, 4); }
      }
    }
    function drawWrecks(c) {
      for (const wk of wrecks) {
        const M = wk.M, st = wk.st, left = wk.life - wk.t;
        if (left < 0.45 && ((wk.t * 24) | 0) % 2) continue;            // blink away
        for (let z = 0; z < st.n; z++) {
          const q = wk.sl[z];
          proj(wk.x + q.x, wk.y + q.y);
          c.drawImage(st.c, 0, z * st.sh, M.cw, st.sh, Math.round(PX + wk.px * S - (M.ocx + 0.5) * S), Math.round(PY + wk.py * SQ * S - (q.h + M.ry + 0.5) * S), M.cw * S, st.sh * S);
        }
      }
    }
    function drawParts(c) {
      drawWrecks(c);
      for (const p of parts) {
        if (p.t < 0) continue;
        proj(p.x, p.y); const X = PX, Y = PY - p.z * S, k = p.t / p.life;
        if (p.kind === 0) { const s = p.size * S; if (k > 0.8 && ((p.t * 30) | 0) % 2) continue; c.fillStyle = '#1c161e'; c.fillRect(Math.round(X - s / 2) - 2, Math.round(Y - s) - 2, s + 4, s * 1.75 + 4); c.fillStyle = p.c2; c.fillRect(Math.round(X - s / 2), Math.round(Y - s * 0.25), s, s); c.fillStyle = p.c1; c.fillRect(Math.round(X - s / 2), Math.round(Y - s), s, s * 0.75); }
        else if (p.kind === 1) {
          const r = Math.max(1, Math.round(p.size + p.grow * k)) * S; c.globalAlpha = (k < 0.5 ? 1 : k < 0.7 ? 0.7 : k < 0.85 ? 0.45 : 0.22) * (p.soft || 1); c.fillStyle = p.c1;
          const x0 = Math.round(X / S) * S, y0 = Math.round(Y / S) * S; c.fillRect(x0 - r, y0 - r / 2, r * 2, r); c.fillRect(x0 - r / 2, y0 - r, r, r * 2);
        } else if (p.kind === 2) { const r = p.size * S * (1 - k * 0.5); c.globalCompositeOperation = 'lighter'; c.fillStyle = p.c1; c.fillRect(X - r, Y - r / 3, r * 2, r * 0.66); c.fillRect(X - r / 3, Y - r, r * 0.66, r * 2); c.fillStyle = '#ffb347'; c.fillRect(X - r * 0.6, Y - r * 0.6, r * 1.2, r * 1.2); c.globalCompositeOperation = 'source-over'; gfx.glow(c, X, Y, r * 5, '#ffb347', 0.5); }
        else { c.fillStyle = p.c1; c.fillRect(Math.round(X) - 2, Math.round(Y) - 2, 4, 4); }
        c.globalAlpha = 1;
      }
      for (const s of shots) {
        if (s.t < 0) continue;
        const k = clamp(s.t / s.dur, 0, 1), at = q => { proj(lerp(s.x0, s.x1, q), lerp(s.y0, s.y1, q)); return [PX, PY - (lerp(s.z0, s.z1, q) + s.arc * 4 * q * (1 - q)) * S]; };
        const a = at(Math.max(0, k - (s.kind === 2 ? 0.06 : 0.3))), b = at(k);
        if (s.kind === 2) { c.fillStyle = '#1c161e'; c.fillRect(Math.round(b[0]) - 6, Math.round(b[1]) - 6, 12, 12); c.fillStyle = s.col; c.fillRect(Math.round(b[0]) - 4, Math.round(b[1]) - 4, 8, 8); c.fillStyle = '#fff'; c.fillRect(Math.round(b[0]) - 2, Math.round(b[1]) - 4, 4, 4); }
        else { c.lineCap = 'butt'; c.strokeStyle = 'rgba(30,20,20,0.6)'; c.lineWidth = s.kind ? 10 : 6; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.strokeStyle = s.col; c.lineWidth = s.kind ? 6 : 3; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
      }
      for (const q of pops) {
        proj(q.x, q.y); const y = PY - (q.z + q.t * 14) * S, a = clamp((1.3 - q.t) * 3, 0, 1), sz = q.str.length > 5 ? 28 : 38;
        c.globalAlpha = a; c.font = '700 ' + sz + 'px ' + gfx.FONT_UI; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 7; c.lineJoin = 'round'; c.strokeStyle = 'rgba(26,18,24,0.95)'; c.strokeText(q.str, PX, y); c.fillStyle = q.col; c.fillText(q.str, PX, y); c.globalAlpha = 1;
      }
    }
    P.draw = function (c, hud) {
      P.hudOn = hud !== false && !P.quiet;
      drawGround(c);
      // gather everything that stands on the table, then shadows, then the stacks back to front
      let n = 0;
      const put = (key, kind, ref, x, y) => { let it = pool[n]; if (!it) it = pool[n] = { key: 0, kind: 0, ref: null, x: 0, y: 0 }; it.key = key; it.kind = kind; it.ref = ref; it.x = x; it.y = y; n++; };
      for (const p of props) { proj(p.x, p.y); if (PX < -160 || PX > W + 160 || PY < -80 || PY > H + 320) continue; const y = PY - (p.bld ? 6 : 0); put(y + p.bias, 0, p, PX, y); }
      for (let g = 0; g < 2; g++) for (const u of g ? ghosts : B.units) { proj(u.vx * TILE + 12, u.vy * TILE + 12); const y = PY + u.bo * 5 * S; put(y + 1, 1, u, PX, y); }
      items.length = 0; for (let i = 0; i < n; i++) items.push(pool[i]);
      items.sort((a, b) => a.key - b.key);
      for (const it of items) {
        if (it.kind === 0) blitShadow(c, it.ref.m.hull, yawFrame(it.ref.a + cam.yaw), it.x, it.y);
        else {
          const u = it.ref, m = unitModel(u.team, u.type), k = yawFrame(u.face + cam.yaw), y = it.y - u.lz * S;
          if (u.grow < 1) continue;
          blitShadow(c, m.hull, k, it.x, y);
          if (m.tur) { const q = k * TAU / YAWS, p = m.piv; blitShadow(c, m.tur, yawFrame(u.tf + cam.yaw), it.x + (p[0] * Math.cos(q) - p[1] * Math.sin(q)) * S, y + (p[0] * Math.sin(q) + p[1] * Math.cos(q)) * SQ * S); }
        }
      }
      for (const it of items) { if (it.kind === 0) drawProp(c, it.ref, it.x, it.y); else drawUnit(c, it.ref, it.x, it.y); }
      drawParts(c);
      // a marker floating over the cursor's tile, so it is never lost behind a building
      if (P.hudOn && human() && P.started && !B.over && !seq.length && !P.menu) {
        proj(cur.vx * TILE + 12, cur.vy * TILE + 12);
        const t = B.tiles[cur.y * w + cur.x], o = B.occ[cur.y * w + cur.x], top = o ? unitModel(o.team, o.type).top + (t.T.lift || 0) + (t.T.building ? 0 : 0) : t.T.building ? (t.T.hq ? 25 : 17) : t.t === 'woods' ? 15 : t.t === 'ridge' ? 9 : 2;
        const X = Math.round(PX), Y = Math.round(PY + (o && t.T.building ? 5 * S : 0) - (top + 5) * S - Math.abs(Math.sin(P.t * 4)) * 8);
        c.fillStyle = 'rgba(30,18,22,0.95)'; c.beginPath(); c.moveTo(X - 15, Y - 19); c.lineTo(X + 15, Y - 19); c.lineTo(X, Y + 3); c.closePath(); c.fill();
        c.fillStyle = P.mode === 'target' ? '#ff9a7a' : '#fff2c4'; c.beginPath(); c.moveTo(X - 10, Y - 16); c.lineTo(X + 10, Y - 16); c.lineTo(X, Y - 2); c.closePath(); c.fill();
      }
      c.imageSmoothingEnabled = true; c.drawImage(gradeC, 0, 0, W, H);
      if (P.hudOn) drawHud(c);
      else if (P.quiet && P.started) { const A = ARMY[B.turn]; c.globalAlpha = 0.85; gfx.text(c, 'DAY ' + B.day + '  \u00b7  ' + A.name, W - 60, H - 52, 24, A.pale, 'right', 'ui', 700); c.globalAlpha = 1; }
    };

    /* ---------- HUD ---------- */
    function drawHud(c) {
      const A = ARMY[B.turn], me = human();
      // whose day it is
      panel(c, 28, 22, 430, 104); c.fillStyle = A.col; rr(c, 28, 22, 10, 104, 5); c.fill();
      gfx.text(c, 'DAY ' + B.day, 58, 56, 34, '#fff3d6', 'left', 'display');
      gfx.text(c, A.name, 58, 98, 24, A.pale, 'left', 'ui', 700);
      gfx.text(c, B.funds[0] + ' cr', 438, 56, 32, '#ffe2a0', 'right', 'ui', 700);
      gfx.text(c, '+' + income(B, 0) + ' a day', 438, 98, 22, '#cfc3b0', 'right', 'ui', 500);
      // both armies at a glance
      panel(c, W - 458, 22, 430, 104);
      for (let t = 0; t < 2; t++) {
        const y = 52 + t * 44, R = ARMY[t];
        c.fillStyle = R.col; c.fillRect(W - 438, y - 11, 22, 22); c.strokeStyle = 'rgba(20,14,18,0.9)'; c.lineWidth = 2; c.strokeRect(W - 438, y - 11, 22, 22);
        gfx.text(c, R.short, W - 404, y + 1, 24, t === B.turn ? '#fff' : '#cfc3b0', 'left', 'ui', 700);
        gfx.text(c, countBuildings(B, t) + ' buildings  \u00b7  ' + countUnits(B, t) + ' units', W - 48, y + 1, 22, '#e9dfcf', 'right', 'ui', 500);
      }
      if (!P.started) return;
      // what is under the cursor
      if (me && !B.over && !P.banner && !(P.menu && P.menu.kind === 'build')) drawInfo(c);
      // menus
      if (P.menu) {
        const m = P.menu;
        if (m.kind === 'build') drawBuild(c, m);
        else {
          let x, y; const mw2 = m.kind === 'confirm' ? 380 : 270, mh2 = m.items.length * 56 + 24 + (m.note ? 44 : 0);
          if (m.kind === 'action') { proj(m.u.vx * TILE + 12, m.u.vy * TILE + 12); x = PX + 70; y = PY - 60 - mh2 / 2; if (x + mw2 > W - 30) x = PX - 70 - mw2; } else { x = W / 2 - mw2 / 2; y = H / 2 - mh2 / 2 - 40; }
          x = clamp(x, 30, W - mw2 - 30); y = clamp(y, 140, H - mh2 - 90);
          panel(c, x, y, mw2, mh2, 0.93);
          if (m.note) gfx.text(c, m.note, x + mw2 / 2, y + 34, 24, '#ffd9a0', 'center', 'ui', 700);
          m.items.forEach((it, i) => {
            const yy = y + 12 + (m.note ? 44 : 0) + i * 56, on = i === m.idx;
            if (on) { rr(c, x + 10, yy, mw2 - 20, 52, 9); c.fillStyle = rgba(A.col, 0.3); c.fill(); c.strokeStyle = A.pale; c.lineWidth = 2; c.stroke(); }
            gfx.text(c, it.label, x + 30, yy + 27, 28, on ? '#fff' : '#d6cbb9', 'left', 'ui', 700);
          });
        }
      }
      if (P.mode === 'target' && P.sel) drawForecast(c);
      // turn banner
      if (P.banner) {
        const b = P.banner, R = ARMY[b.team], k = b.k, a = clamp(Math.min(k * 6, (1 - k) * 5), 0, 1), slide = (1 - Math.min(1, k * 5)) * 120;
        c.globalAlpha = a; c.fillStyle = 'rgba(16,12,18,0.86)'; c.fillRect(0, 380, W, 190); c.fillStyle = R.col; c.fillRect(0, 380, W, 6); c.fillRect(0, 564, W, 6);
        gfx.text(c, 'DAY ' + b.day, W / 2 - 40 - slide, 446, 76, '#fff3d6', 'right', 'display');
        gfx.text(c, R.name, W / 2 + 20 + slide, 432, 44, R.pale, 'left', 'ui', 700);
        gfx.text(c, 'Income +' + Math.round(b.inc * clamp((k - 0.15) / 0.45, 0, 1)) + ' cr' + (b.half ? '  (half pay for moving first)' : ''), W / 2 + 20 + slide, 482, 30, '#ffe2a0', 'left', 'ui', 700);
        gfx.text(c, b.team === 0 && me ? 'Your orders' : P.auto[b.team] && !P.auto[1 - b.team] ? 'The enemy is moving' : '', W / 2, 536, 24, '#cfc3b0', 'center', 'ui', 500);
        c.globalAlpha = 1;
      }
      if (P.noteT > 0) { c.globalAlpha = clamp(P.noteT * 3, 0, 1); panel(c, W / 2 - 220, 150, 440, 56, 0.9); gfx.text(c, P.note, W / 2, 179, 26, '#ffd9a0', 'center', 'ui', 700); c.globalAlpha = 1; }
      // prompts
      const Y0 = H - 40;
      { const g = c.createLinearGradient(0, H - 96, 0, H); g.addColorStop(0, 'rgba(14,10,16,0)'); g.addColorStop(0.55, 'rgba(14,10,16,0.78)'); g.addColorStop(1, 'rgba(14,10,16,0.9)'); c.fillStyle = g; c.fillRect(0, H - 96, W, 96); }
      if (P.help) drawHelp(c);
      else if (!me) hints(c, W / 2, Y0, [['RT', 'Hold to fast-forward'], ['LB', 'Turn left'], ['RB', 'Turn right']], 'center');
      else if (P.menu) hints(c, W / 2, Y0, [['A', 'Choose'], ['B', 'Back']], 'center');
      else if (P.mode === 'target') hints(c, W / 2, Y0, [['A', 'Fire'], ['B', 'Back'], ['LS', 'Other targets']], 'center');
      else if (P.mode === 'move') hints(c, W / 2, Y0, [['A', 'Move here'], ['B', 'Cancel'], ['LB', 'Turn left'], ['RB', 'Turn right']], 'center');
      else hints(c, W / 2, Y0, [['A', 'Select'], ['X', 'Next unit'], ['Y', 'End turn'], ['LB', 'Turn left'], ['RB', 'Turn right'], ['RT', 'Faster']], 'center');
    }
    function pips(c, x, y, n, of, col) { const st = of > 5 ? 17 : 20; for (let i = 0; i < of; i++) { c.fillStyle = i < n ? col : 'rgba(255,255,255,0.14)'; c.fillRect(x + i * st, y - 8, st - 5, 16); } }
    function drawInfo(c) {
      const n = cur.y * w + cur.x, u = B.occ[n], t = B.tiles[n];
      proj(cur.vx * TILE + 12, cur.vy * TILE + 12);
      const left = !(PX < 620 && PY > 560), pw = 520, ph = u ? 292 : 150, x = left ? 28 : W - 28 - pw, y = H - 78 - ph;
      panel(c, x, y, pw, ph);
      let ty = y + 34;
      if (u) {
        const U = UNITS[u.type], R = ARMY[u.team], m = unitModel(u.team, u.type);
        rr(c, x + 16, y + 16, 150, 150, 10); c.fillStyle = 'rgba(64,74,44,0.9)'; c.fill(); c.strokeStyle = rgba(R.col, 0.8); c.lineWidth = 2; c.stroke();
        c.save(); rr(c, x + 17, y + 17, 148, 148, 9); c.clip(); c.imageSmoothingEnabled = false; blitUnit(c, m, VAR.n, P.t * 0.7, P.t * 0.7, x + 91, y + 118, 5, 0); c.restore();
        const tx = x + 184;
        gfx.text(c, R.units[u.type], tx, ty, 28, R.pale, 'left', 'ui', 700);
        gfx.text(c, U.label + '  \u00b7  ' + R.short, tx, ty + 34, 21, '#cfc3b0', 'left', 'ui', 500);
        gfx.text(c, 'Strength', tx, ty + 70, 21, '#e9dfcf', 'left', 'ui', 500); pips(c, tx + 92, ty + 70, strength(u.hp), 10, R.col);
        gfx.text(c, MOVES[U.mt] + ', move ' + U.move + (U.rmax > 1 ? ', range ' + U.rmin + '-' + U.rmax : ''), tx, ty + 104, 21, '#e9dfcf', 'left', 'ui', 500);
        const mu = matchups(u.type);
        gfx.text(c, 'Beats ' + mu.beats, tx, ty + 136, 21, '#b9e6a0', 'left', 'ui', 500);
        gfx.text(c, 'Loses to ' + mu.fears, tx, ty + 166, 21, '#f0a090', 'left', 'ui', 500);
        ty = y + 226;
      }
      const own = t.T.building ? (t.owner < 0 ? 'Neutral ' : ARMY[t.owner].short + ' ') : '';
      gfx.text(c, own + t.T.name, x + 22, ty, 26, '#fff3d6', 'left', 'ui', 700);
      gfx.text(c, 'Cover', x + 22, ty + 38, 21, '#cfc3b0', 'left', 'ui', 500); pips(c, x + 92, ty + 38, t.T.cover, 4, '#b9d98a');
      const cs = ['foot', 'wheels', 'tracks'].map(k => MOVES[k].replace('On foot', 'Foot') + ' ' + (t.T.cost[k] || '\u2013')).join('  ');
      if (!u) gfx.text(c, t.T.building && t.cap < RULES.capture ? 'Being captured: ' + (RULES.capture - t.cap) + ' of ' + RULES.capture : t.T.building ? 'Pays ' + t.T.income + ' cr a day' + (t.T.repair ? ', repairs units' : t.T.builds ? ', builds units' : '') : 'Move cost:  ' + cs, x + 22, ty + 76, 21, '#e9dfcf', 'left', 'ui', 500);
      else gfx.text(c, t.T.building && t.cap < RULES.capture ? 'Capture ' + (RULES.capture - t.cap) + ' of ' + RULES.capture : '', x + pw - 22, ty + 38, 21, '#ffd9a0', 'right', 'ui', 700);
    }
    function drawForecast(c) {
      const s = P.sel, e = s.targets[s.ti], u = s.u, f = s.fc;
      proj(e.vx * TILE + 12, e.vy * TILE + 12);
      const pw = 380, ph = 190; let x = PX + 80, y = PY - ph - 40;
      if (x + pw > W - 30) x = PX - 80 - pw; x = clamp(x, 30, W - pw - 30); y = clamp(y, 140, H - ph - 100);
      panel(c, x, y, pw, ph, 0.94);
      gfx.text(c, 'ATTACK FORECAST', x + 22, y + 30, 21, '#ffcf8a', 'left', 'ui', 700);
      gfx.text(c, 'You deal', x + 22, y + 76, 24, '#e9dfcf', 'left', 'ui', 500);
      gfx.text(c, (f.deal / 10).toFixed(1), x + pw - 150, y + 76, 36, f.deal >= e.hp ? '#ffe27a' : '#fff', 'right', 'ui', 700);
      gfx.text(c, f.deal >= e.hp ? 'destroyed' : 'of ' + strength(e.hp), x + pw - 138, y + 78, 21, '#cfc3b0', 'left', 'ui', 500);
      gfx.text(c, 'You take', x + 22, y + 124, 24, '#e9dfcf', 'left', 'ui', 500);
      gfx.text(c, (f.take / 10).toFixed(1), x + pw - 150, y + 124, 36, f.take > 0 ? '#ff9a7a' : '#a8e6a0', 'right', 'ui', 700);
      gfx.text(c, f.take > 0 ? 'of ' + strength(u.hp) : 'no return fire', x + pw - 138, y + 126, 21, '#cfc3b0', 'left', 'ui', 500);
      gfx.text(c, ARMY[e.team].units[e.type] + ' in ' + B.tiles[e.y * w + e.x].T.name.toLowerCase(), x + 22, y + 164, 21, ARMY[e.team].pale, 'left', 'ui', 500);
    }
    function drawBuild(c, m) {
      const team = B.turn, R = ARMY[team], x = 330, y = 190, pw = 1260, ph = 640, funds = B.funds[team];
      c.fillStyle = 'rgba(10,8,14,0.45)'; c.fillRect(0, 0, W, H);
      panel(c, x, y, pw, ph, 0.95, 20);
      gfx.text(c, 'FACTORY', x + 40, y + 54, 38, '#ffe9bf', 'left', 'display');
      gfx.text(c, 'Funds ' + funds + ' cr', x + pw - 40, y + 54, 30, '#ffe2a0', 'right', 'ui', 700);
      m.items.forEach((it, i) => {
        const U = UNITS[it.id], yy = y + 104 + i * 98, on = i === m.idx, ok = funds >= U.cost;
        rr(c, x + 30, yy, 560, 88, 12); c.fillStyle = on ? rgba(R.col, 0.28) : 'rgba(255,255,255,0.04)'; c.fill(); if (on) { c.strokeStyle = R.pale; c.lineWidth = 2.5; c.stroke(); }
        c.globalAlpha = ok ? 1 : 0.45;
        c.imageSmoothingEnabled = false; blitUnit(c, unitModel(team, it.id), VAR.n, 0.5, 0.5, x + 84, yy + 62, 3, 0);
        gfx.text(c, R.units[it.id], x + 146, yy + 30, 28, '#fff', 'left', 'ui', 700);
        gfx.text(c, U.label, x + 146, yy + 62, 21, '#cfc3b0', 'left', 'ui', 500);
        gfx.text(c, U.cost + ' cr', x + 566, yy + 44, 30, ok ? '#ffe2a0' : '#e08a7a', 'right', 'ui', 700);
        c.globalAlpha = 1;
      });
      const it = m.items[m.idx], U = UNITS[it.id], px = x + 640;
      rr(c, px, y + 104, 580, 300, 14); c.fillStyle = 'rgba(64,74,44,0.9)'; c.fill(); c.strokeStyle = rgba(R.col, 0.7); c.lineWidth = 2; c.stroke();
      c.save(); rr(c, px + 1, y + 105, 578, 298, 13); c.clip(); c.imageSmoothingEnabled = false;
      const um = unitModel(team, it.id); blitShadow8(c, um, P.t * 0.6, px + 290, y + 300); blitUnit(c, um, VAR.n, P.t * 0.6, P.t * 0.6, px + 290, y + 300, 8, 0); c.restore();
      gfx.text(c, R.units[it.id], px, y + 446, 34, R.pale, 'left', 'ui', 700);
      gfx.text(c, MOVES[U.mt] + ', move ' + U.move + '   \u00b7   Range ' + (U.rmin === U.rmax ? U.rmin : U.rmin + '-' + U.rmax) + (U.capture ? '   \u00b7   Captures' : ''), px, y + 490, 24, '#e9dfcf', 'left', 'ui', 500);
      const mu = matchups(it.id);
      gfx.text(c, 'Beats ' + mu.beats, px, y + 526, 24, '#b9e6a0', 'left', 'ui', 500);
      gfx.text(c, 'Loses to ' + mu.fears, px, y + 558, 24, '#f0a090', 'left', 'ui', 500);
      wrap(c, U.role, px, y + 594, 570, 30, 22, '#e9dfcf', 500);
    }
    function blitShadow8(c, m, a, sx, sy) { const M = m.hull, k = yawFrame(a), A = shadowFrame(M, k); c.drawImage(A, (k % 8) * M.scw, (k >> 3) * M.sch, M.scw, M.sch, Math.round(sx - (M.socx + 0.5) * 8), Math.round(sy - (M.socy + 0.5) * 8), M.scw * 8, M.sch * 8); }
    P.result = function () {
      const o = B.over || { winner: -1, why: 'none' }, win = o.winner === 0, st = B.stats[0], blds = countBuildings(B, 0);
      const score = Math.max(0, win ? 2000 + Math.max(0, B.dayLimit - B.day) * 50 + st.kills * 30 + blds * 40 - st.lost * 15 : st.kills * 30 + blds * 20);
      return { winner: o.winner, why: o.why, win, day: B.day, lost: st.lost, kills: st.kills, blds, score };
    };
    return P;
  }

  /* ====================================================================================================
     THE SESSION: title, battle, result
     ==================================================================================================== */
  function create() {
    const save = AG.demo ? { won: 0, played: 0, best: 0 } : AG.store.get(ID, { won: 0, played: 0, best: 0 });
    const nav = makeNav();
    const G = { mode: AG.demo ? 'battle' : 'title', sel: 0, t: 0, lock: 0.3, score: 0, over: false, res: null, turnT: 0, endT: 0, won: 0, played: 0 };
    let P = makeScene(0, { demo: AG.demo, auto: AG.demo ? [true, true] : [false, true] });
    if (AG.demo) P.begin();
    const snd = n => { if (!AG.demo) sfx[n](); };
    function finish() {
      const r = G.res = P.result();
      G.score += r.score; G.played++; if (r.win) G.won++;
      save.played++; if (r.win) { save.won++; if (!save.best || r.day < save.best) save.best = r.day; }
      AG.store.set(ID, save);
      G.mode = 'result'; G.sel = 0; G.lock = 0.9; G.t = 0;
      snd(r.win ? 'extra' : 'over');
    }
    const TITLE = ['Start battle', 'How to play', 'End session'], RES = ['Play again', 'End session'];
    function update(dt, ctl) {
      G.t += dt; if (G.lock > 0) G.lock -= dt;
      if (AG.demo) {
        P.update(dt, null);
        G.turnT += dt; if (G.turnT > 12) { G.turnT = 0; P.turn(1); }
        if (P.done) { G.endT += dt; if (G.endT > 3) G.over = true; }
        if (G.t > 300) G.over = true;
        return;
      }
      if (G.mode === 'battle') { P.update(dt, ctl); if (P.done) finish(); return; }
      P.update(dt, null);
      G.turnT += dt; if (G.turnT > 9) { G.turnT = 0; P.turn(1); }
      const nv = nav(ctl, dt), ok = G.lock <= 0;
      if (G.mode === 'help') { if (ok && (ctl.hit.a || ctl.hit.b)) { G.mode = 'title'; G.lock = 0.15; snd('back'); } return; }
      const list = G.mode === 'title' ? TITLE : RES;
      if (nv.y) { G.sel = (G.sel + nv.y + list.length) % list.length; snd('tick'); }
      if (!ok || !ctl.hit.a) return;
      snd('select');
      if (G.mode === 'title') {
        if (G.sel === 0) { while (((P.cam.q % 4) + 4) % 4) P.turn(1); P.begin(); G.mode = 'battle'; }
        else if (G.sel === 1) { G.mode = 'help'; G.lock = 0.15; }
        else G.over = true;
      } else if (G.sel === 0) { P = makeScene(0, { auto: [false, true] }); P.begin(); G.mode = 'battle'; }
      else G.over = true;
    }
    function drawMenu(c, x, y, list, wdt) {
      list.forEach((s, i) => {
        const yy = y + i * 74, on = i === G.sel;
        rr(c, x, yy, wdt, 62, 12); c.fillStyle = on ? 'rgba(127,180,230,0.26)' : 'rgba(255,255,255,0.05)'; c.fill();
        if (on) { c.strokeStyle = '#cfe6ff'; c.lineWidth = 2.5; c.stroke(); }
        gfx.text(c, s, x + 28, yy + 32, 30, on ? '#fff' : '#d6cbb9', 'left', 'ui', 700);
      });
    }
    function draw(c) {
      if (AG.demo) return P.draw(c, false);
      P.draw(c, G.mode === 'battle');
      if (G.mode === 'title' || G.mode === 'help') {
        c.fillStyle = 'rgba(12,9,16,0.38)'; c.fillRect(0, 0, W, H);
        panel(c, 90, 150, 700, 780, 0.9, 24);
        gfx.text(c, 'POCKET', 140, 244, 78, '#cfe6ff', 'left', 'display');
        gfx.text(c, 'BRIGADES', 140, 334, 78, '#ffd9b0', 'left', 'display');
        wrap(c, 'Two toy armies, one table. Move, fight, take towns and bring down the enemy headquarters.', 142, 408, 600, 34, 25, '#e9dfcf', 500);
        drawMenu(c, 140, 500, TITLE, 600);
        gfx.text(c, 'Millrace Crossing  \u00b7  you command the Cobalt Accord', 142, 760, 22, '#cfc3b0', 'left', 'ui', 500);
        gfx.text(c, 'Battles won ' + save.won + ' of ' + save.played + (save.best ? '   \u00b7   Fastest win: day ' + save.best : ''), 142, 796, 22, '#cfc3b0', 'left', 'ui', 500);
        hints(c, 142, 872, [['A', 'Choose'], ['LS', 'Up / down']]);
        if (G.mode === 'help') drawHelp(c);
      } else if (G.mode === 'result') {
        const r = G.res, R = ARMY[r.win ? 0 : 1];
        c.fillStyle = 'rgba(12,9,16,0.5)'; c.fillRect(0, 0, W, H);
        panel(c, W / 2 - 480, 150, 960, 780, 0.93, 24);
        c.fillStyle = R.col; c.fillRect(W / 2 - 440, 262, 880, 5);
        gfx.text(c, r.win ? 'VICTORY' : 'DEFEAT', W / 2, 214, 76, r.win ? '#ffe9bf' : '#ffb7a6', 'center', 'display');
        const why = r.why === 'hq' ? (r.win ? 'The Ember headquarters is yours.' : 'Your headquarters has fallen.') : r.why === 'rout' ? (r.win ? 'Every Ember unit is destroyed.' : 'Your last unit is gone.') : 'Time was called on day ' + (r.day - 1) + ': ' + (r.win ? 'you held more.' : 'the Ember Foundry held more.');
        gfx.text(c, why, W / 2, 308, 28, '#e9dfcf', 'center', 'ui', 500);
        const rows = [['Days taken', Math.min(r.day, 99)], ['Enemy units destroyed', r.kills], ['Your units lost', r.lost], ['Buildings held', r.blds], ['Score', AG.u.fmt(r.score)]];
        rows.forEach((q, i) => {
          const y = 378 + i * 58, show = G.t > 0.3 + i * 0.18;
          gfx.text(c, q[0], W / 2 - 380, y, 28, '#cfc3b0', 'left', 'ui', 500);
          if (show) gfx.text(c, String(q[1]), W / 2 + 380, y, i === 4 ? 40 : 32, i === 4 ? '#ffe2a0' : '#fff', 'right', 'ui', 700);
          c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(W / 2 - 380, y + 28, 760, 2);
        });
        drawMenu(c, W / 2 - 300, 700, RES, 600);
        hints(c, W / 2, 882, [['A', 'Choose'], ['LS', 'Up / down']], 'center');
      }
    }
    /* test hooks */
    const debug = {
      get scene() { return P; }, get B() { return P.B; }, get mode() { return G.mode; },
      auto(a, b) { P.auto[0] = !!a; P.auto[1] = !!b; }, fast(on) { P.fast = !!on; },
      simulate(n) { const out = []; for (let i = 0; i < (n || 1); i++) out.push(simulate(0, false)); return out; },
      yaw(q) { P.cam.q = q; P.cam.yaw = P.cam.from = q * TAU / 4; P.cam.k = 1; S = P.cam.z0 = P.cam.z1 = P.fit(q); }, get scale() { return S; },
      spawn(team, type, x, y, str) { return addUnit(P.B, team, type, x, y, (str || 10) * 10, true); },
      kill(u) { removeUnit(P.B, u); checkOver(P.B); },
      win(team) { P.B.over = { winner: team, why: 'hq' }; },
      cursor(x, y) { P.cur.x = x; P.cur.y = y; },
      sheet(scale, ids) {
        scale = scale || 5;
        const list = ids || ['c_rifle', 'e_rifle', 'c_heavy', 'e_heavy', 'c_scout', 'e_scout', 'c_tank', 'e_tank', 'c_gun', 'e_gun', 'town@o0', 'factory@o1', 'hq0', 'hq1', 'tree00', 'tree11', 'tree20', 'tree30', 'ridge0', 'ridge1', 'bridge'];
        const cw = 40 * scale + 8, ch = 46 * scale + 8, c = mk(cw * 8 + 160, ch * list.length + 20), x = c.getContext('2d');
        x.imageSmoothingEnabled = false; x.fillStyle = '#66773b'; x.fillRect(0, 0, c.width, c.height);
        list.forEach((id, r) => {
          const pr = id.split('@'), m = model(pr[0]), V = VAR[pr[1] || 'n'];
          x.fillStyle = '#fff'; x.font = '700 20px sans-serif'; x.fillText(id, 8, r * ch + 30);
          for (let k = 0; k < 8; k++) blitUnit(x, m, V, k * TAU / 8 + 0.001, k * TAU / 8 + 0.001, 160 + k * cw + cw / 2, r * ch + ch * 0.8, scale, 0);
        });
        return c;
      }
    };
    return {
      update, draw, ai() { /* the attract mode drives itself: both armies are played by the computer */ },
      state: { debug, get mode() { return G.mode; } },
      get over() { return G.over; }, get score() { return G.score; },
      summary() { return G.played ? 'Battles won ' + G.won + ' of ' + G.played : 'No battle finished'; }
    };
  }

  AG.games.push({
    id: ID, title: 'Pocket Brigades', music: ID, volume: 4, bloom: 0.1,
    voices: ['brigade'],
    genre: 'Turn-based tactics',
    tagline: 'Two toy armies on a diorama table you can turn. Move, fight, capture towns for income, build at your factory and take the enemy headquarters.',
    accent: '#7fb4e6', accent2: '#f08a4b',
    controls: [['Move the cursor', 'stick'], ['Select / confirm', 'A'], ['Cancel', 'B'], ['Next unit', 'X'], ['End turn', 'Y'], ['Turn the table', 'LB'], ['Turn the table', 'RB'], ['Fast-forward (hold)', 'RT2'], ['Pan', 'RS']],
    tips: 'Rifle squads and heavy teams capture buildings; every building pays each day. Field guns hit from two or three tiles away but cannot fire after moving.',
    create
  });
})();
