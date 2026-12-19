'use strict';
/* Pocket Brigades: turn-based tactics on a diorama table. Two toy armies, the Cobalt Accord and the Ember Foundry,
   take turns moving over terrain, fighting, capturing towns for income, building at their barracks, factories and
   airfields, and sending engineers to raise defences and new production buildings. Hills lend range, hollows
   shelter, woods and ridges block a straight shot and tall grass hides troops; aircraft and field guns ignore all
   of that. Take the enemy headquarters or destroy every enemy unit to win.

   Every unit, building, tree and ridge is a small voxel model authored in code and drawn by sprite stacking: the
   model's horizontal slices are stacked one art pixel apart under a squashed camera. Units are baked lazily into a
   turntable of 48 yaw frames (shaded against a light fixed in screen space, then outlined once), so a frame is one
   blit and a unit can turn to face wherever it moves or shoots; scenery is baked once. The camera is fixed: the
   whole 18 x 12 board is on screen at two screen pixels per art pixel, and a fight cuts to a battle scene that shows
   the same models at twice the size. One map, nine unit types and one gun tower per army; every number sits in
   the tables below so more maps, units and armies can be added. */
(function () {
  const { clamp, lerp, TAU, damp } = AG.u;
  const gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx, W = AG.W, H = AG.H;
  const ID = 'brigade';
  const TILE = 52, HT = TILE / 2, SQ = 0.75, YAWS = 48;     // art px per tile, half a tile, camera squash, turntable frames
  const S = 2;                                              // screen px per art px on the table
  const BX = 24, BY = 72;                                   // where the board's top-left corner sits on screen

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
  function hash2(x, y) { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v); }

  /* palette: every entry bakes to four hue-shifted tones, cool in shadow and warm in light. kind 1 glows, kind 2 is glass. */
  const PAL = [null], PI = {};
  function ink(name, hex, kind) { const c = hexv(hex); PI[name] = PAL.length; PAL.push({ r: c[0], g: c[1], b: c[2], kind: kind || 0, hex }); }
  // shared metals and kit
  ink('tyre', '#2b2a31'); ink('steel', '#5d6470'); ink('steelL', '#8e96a0'); ink('gun', '#3c4250'); ink('soot', '#211c20');
  ink('wood', '#86643f'); ink('woodD', '#5d422c'); ink('woodL', '#ab8a5c'); ink('skin', '#dba780'); ink('hair', '#4a3528'); ink('boot', '#2f2b31'); ink('base', '#5a5a3b');
  ink('tarp', '#7d8a63'); ink('tarpD', '#5f6b4e'); ink('sb1', '#bba97e'); ink('sb2', '#968660'); ink('dirt', '#80684a'); ink('dirtD', '#5e4a36'); ink('hz', '#dcb640'); ink('rope', '#cdb98a');
  // Cobalt Accord: blue-grey plate, pale panels, cyan lamps
  ink('c1', '#5b7da3'); ink('c2', '#3e5878'); ink('c3', '#8fafcd'); ink('c4', '#e3ebf2'); ink('c5', '#2a3b56'); ink('cu', '#4a6688');
  ink('cg', '#6fc6de', 2); ink('ce', '#b4f6ff', 1);
  // Ember Foundry: rust red, brass, copper coils, furnace glow
  ink('e1', '#a9482d'); ink('e2', '#742f20'); ink('e3', '#c9913a'); ink('e4', '#ecd596'); ink('e5', '#4b2019'); ink('eu', '#8f3a2b');
  ink('eo', '#d56d2c'); ink('ee', '#ffbe55', 1);
  // nature
  ink('l1', '#5f7b3a'); ink('l2', '#48652f'); ink('l3', '#7f9042'); ink('l4', '#b08a36'); ink('l5', '#8d5e2c'); ink('l6', '#a9692f'); ink('l7', '#9aa64e'); ink('l8', '#c9a544');
  ink('p1', '#3b5d41'); ink('p2', '#2c4936'); ink('p3', '#4f7248'); ink('p4', '#6a8a55'); ink('trunk', '#4c392c'); ink('trunkL', '#6e5641'); ink('birch', '#cfc8b4');
  ink('r1', '#7f766a'); ink('r2', '#625952'); ink('r3', '#9a907c'); ink('r4', '#4b4441'); ink('r5', '#b3a88f'); ink('g1', '#6c8042'); ink('g2', '#59703a'); ink('g3', '#8a9a4a');
  // buildings: ro, ro2 (roof) and tr (trim) are recoloured for whoever owns the building
  ink('w1', '#cfbf9f'); ink('w2', '#ad9c80'); ink('w3', '#e2d6ba'); ink('b1', '#93604a'); ink('b2', '#7a4d3d'); ink('b3', '#a9745a'); ink('cn', '#918c85'); ink('cnD', '#6e6a68'); ink('cnL', '#aca79d');
  ink('ro', '#7d776f'); ink('ro2', '#69635d'); ink('tr', '#a59d90'); ink('roC', '#4d7cb0'); ink('ro2C', '#3d6594'); ink('trC', '#a9c6e2'); ink('roE', '#b9502f'); ink('ro2E', '#9a3f26'); ink('trE', '#d9a445');
  ink('win', '#ffd98a', 1); ink('dr', '#33272a'); ink('drL', '#5c4338'); ink('gl', '#86b9c8', 2);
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
    o0: { key: 'o0', tab: TONE, map: remapOf({ ro: 'roC', ro2: 'ro2C', tr: 'trC' }) }, o1: { key: 'o1', tab: TONE, map: remapOf({ ro: 'roE', ro2: 'ro2E', tr: 'trE' }) }
  };
  const ownVar = o => (o === 0 ? VAR.o0 : o === 1 ? VAR.o1 : VAR.n);

  /* ---- a small voxel builder. x runs along the model's length (its front faces +x), y across, z up ---- */
  function Vox(w, l, h) { this.w = w; this.l = l; this.h = h; this.d = new Uint8Array(w * l * h); }
  const VP = Vox.prototype;
  VP.get = function (x, y, z) { return x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.l || z >= this.h ? 0 : this.d[(z * this.l + y) * this.w + x]; };
  VP.set = function (x, y, z, c) {
    if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.l || z >= this.h) return;
    let ci = 0; if (c) { ci = PI[c]; if (!ci) throw new Error('no ink called ' + c); }
    this.d[(z * this.l + y) * this.w + x] = ci;
  };
  VP.box = function (x0, y0, z0, x1, y1, z1, c) { for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, z, c); return this; };
  VP.ell = function (cx, cy, cz, rx, ry, rz, c, zmin) {
    for (let z = Math.max(zmin || 0, Math.floor(cz - rz)); z <= Math.ceil(cz + rz); z++) for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const a = (x - cx) / rx, b = (y - cy) / ry, e = (z - cz) / rz;
      if (a * a + b * b + e * e <= 1) this.set(x, y, z, c);
    }
    return this;
  };
  VP.cyl = function (cx, cy, z0, z1, r, c) { return this.cone(cx, cy, z0, z1, r, r, c); };     // upright cylinder
  VP.cone = function (cx, cy, z0, z1, r0, r1, c) {     // upright, radius r0 at z0 tapering to r1 at z1
    for (let z = z0; z <= z1; z++) {
      const r = z1 > z0 ? lerp(r0, r1, (z - z0) / (z1 - z0)) : r0;
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) this.set(x, y, z, c);
    }
    return this;
  };
  VP.oct = function (cx, cy, z0, z1, r, c, cut) {      // upright eight-sided prism (cut: how much of each corner comes off, 0.3 = regular)
    const k = r * (2 - (cut === undefined ? 0.6 : cut * 2));
    for (let z = z0; z <= z1; z++) for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const ax = Math.abs(x - cx), ay = Math.abs(y - cy);
      if (ax <= r && ay <= r && ax + ay <= k) this.set(x, y, z, c);
    }
    return this;
  };
  VP.rod = function (axis, a0, a1, cb, cz, r, c, zmin) {     // lying cylinder along 'x' or 'y'; cb is its centre on the other ground axis
    for (let a = a0; a <= a1; a++) for (let b = Math.floor(cb - r); b <= Math.ceil(cb + r); b++) for (let z = Math.max(zmin || 0, Math.floor(cz - r)); z <= Math.ceil(cz + r); z++)
      if ((b - cb) * (b - cb) + (z - cz) * (z - cz) <= r * r) { if (axis === 'x') this.set(a, b, z, c); else this.set(b, a, z, c); }
    return this;
  };
  VP.line = function (x0, y0, z0, x1, y1, z1, r, c) {       // a straight bar of radius r between two points
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)) * 2) || 1, q = Math.ceil(r);
    for (let i = 0; i <= n; i++) {
      const t = i / n, px = lerp(x0, x1, t), py = lerp(y0, y1, t), pz = lerp(z0, z1, t);
      if (r < 0.75) { this.set(Math.round(px), Math.round(py), Math.round(pz), c); continue; }
      for (let z = Math.round(pz) - q; z <= Math.round(pz) + q; z++) for (let y = Math.round(py) - q; y <= Math.round(py) + q; y++) for (let x = Math.round(px) - q; x <= Math.round(px) + q; x++)
        if ((x - px) * (x - px) + (y - py) * (y - py) + (z - pz) * (z - pz) <= r * r) this.set(x, y, z, c);
    }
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
  VP.gable = function (x0, y0, z0, x1, y1, rise, axis, c, c2) {   // pitched roof with its ridge along 'x' or 'y'; c2 stripes every other course
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = axis === 'x' ? 1 - Math.abs(y - (y0 + y1) / 2) / ((y1 - y0) / 2 + 0.5) : 1 - Math.abs(x - (x0 + x1) / 2) / ((x1 - x0) / 2 + 0.5);
      const top = z0 + Math.floor(t * rise);
      for (let z = z0; z <= top; z++) this.set(x, y, z, c2 && (z - z0) % 3 === 2 ? c2 : c);
    }
    return this;
  };
  VP.mirror = function () {     // copy the y < half side across, for vehicles built one side at a time
    const { w, l, h, d } = this;
    for (let z = 0; z < h; z++) for (let y = 0; y < (l >> 1); y++) for (let x = 0; x < w; x++) { const c = d[(z * l + y) * w + x]; if (c) d[(z * l + (l - 1 - y)) * w + x] = c; }
    return this;
  };
  VP.paint = function (fn, c) {    // recolour the occupied voxels that fn picks
    const { w, l, h, d } = this, ci = PI[c]; if (!ci) throw new Error('no ink called ' + c);
    for (let z = 0; z < h; z++) for (let y = 0; y < l; y++) for (let x = 0; x < w; x++) { const i = (z * l + y) * w + x; if (d[i] && fn(x, y, z, d[i])) d[i] = ci; }
    return this;
  };
  VP.carve = function (fn) { const { w, l, h, d } = this; for (let z = 0; z < h; z++) for (let y = 0; y < l; y++) for (let x = 0; x < w; x++) { const i = (z * l + y) * w + x; if (d[i] && fn(x, y, z, d[i])) d[i] = 0; } return this; };
  VP.skin = function (x, y, z) { return !this.get(x - 1, y, z) || !this.get(x + 1, y, z) || !this.get(x, y - 1, z) || !this.get(x, y + 1, z); };
  VP.open = function (x, y, z) { return !this.get(x, y, z + 1); };
  VP.half = function (front) {     // a copy holding only the far (y < middle) or the near half: for things a unit stands inside
    const o = new Vox(this.w, this.l, this.h), m = this.l / 2;
    for (let z = 0; z < this.h; z++) for (let y = 0; y < this.l; y++) if ((y >= m) === !!front) for (let x = 0; x < this.w; x++) o.d[(z * this.l + y) * this.w + x] = this.d[(z * this.l + y) * this.w + x];
    return o;
  };

  /* ---- baking ---- */
  const LX = -0.6, LY = 0.22, LZ = 0.77;      // the light, fixed in SCREEN space: from the left, a little in front, high
  const SHX = 0.7, SHY = -0.2;                // where one slice of height throws its shadow, in art px (long afternoon shadows)
  const OUTLINE = rgb32(28, 21, 32), SHADOW = ((118 << 24) | (40 << 16) | (18 << 8) | 24) >>> 0;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  /* o.zb: how high the model's base sits (a turret on its hull). o.solo: scenery that is only ever seen from a yaw or
     two, so each frame gets its own small canvas instead of a place in a 48-frame atlas. */
  function makeModel(v, o) {
    o = o || {};
    const { w, l, h, d } = v, n = w * l * h, wl = w * l;
    const nx = new Float32Array(n), ny = new Float32Array(n), nz = new Float32Array(n), top = new Uint8Array(n);
    let tall = 0;
    // a normal per surface voxel: the sum of the directions that lead to empty cells (the ground counts as solid)
    for (let z = 0; z < h; z++) for (let y = 0; y < l; y++) for (let x = 0; x < w; x++) {
      const i = (z * l + y) * w + x;
      if (!d[i]) continue;
      if (z + 1 > tall) tall = z + 1;
      if (x > 0 && y > 0 && x < w - 1 && y < l - 1 && z < h - 1 && d[i - 1] && d[i + 1] && d[i - w] && d[i + w] && d[i + wl]) { nz[i] = 1; continue; }      // buried: never drawn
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
    const R = Math.ceil(Math.hypot(w, l) / 2) + 1, ry = Math.ceil(R * SQ), zb = o.zb || 0;
    const ex = Math.ceil((tall + zb) * SHX) + 1, ey = Math.ceil((tall + zb) * -SHY) + 1;
    return {
      v, nx, ny, nz, top, R, ry, tall, zb, solo: !!o.solo,
      cw: R * 2 + 3, ch: ry * 2 + tall + 3, ocx: R + 1, ocy: tall + ry,              // frame cell and where the ground centre sits in it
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
  const FR = { c: null, x: 0, y: 0 };       // where the frame that was just asked for lives
  function bakeFrame(M, V, x2, k, ox, oy) {
    const a = k * TAU / YAWS, ca = Math.cos(a), sa = Math.sin(a), cw = M.cw, ch = M.ch;
    if (!M.img) { M.img = new ImageData(cw, ch); M.b32 = new Uint32Array(M.img.data.buffer); M.mark = new Uint8Array(cw * ch); }
    const b = M.b32, mark = M.mark;
    b.fill(0);
    for (let z = 0; z < M.tall; z++) rasterSlice(M, V, ca, sa, z, b, cw, M.ocx, M.ocy - z);
    // one dark outline around the finished silhouette
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const i = y * cw + x;
      mark[i] = !b[i] && ((x > 0 && b[i - 1]) || (x < cw - 1 && b[i + 1]) || (y > 0 && b[i - cw]) || (y < ch - 1 && b[i + cw])) ? 1 : 0;
    }
    for (let i = 0; i < b.length; i++) if (mark[i]) b[i] = OUTLINE;
    x2.putImageData(M.img, ox, oy);
  }
  /* the baked frame k of a model in one colouring (baked on first use); the answer is left in FR */
  function frame(M, V, k) {
    let A = M.atl[V.key];
    if (M.solo) {
      if (!A) A = M.atl[V.key] = {};
      let f = A[k];
      if (!f) { f = A[k] = mk(M.cw, M.ch); bakeFrame(M, V, f.getContext('2d'), k, 0, 0); }
      FR.c = f; FR.x = 0; FR.y = 0; return FR;
    }
    if (!A) { const c = mk(M.cw * 8, M.ch * 6); A = M.atl[V.key] = { c, x: c.getContext('2d'), done: new Uint8Array(YAWS) }; }
    if (!A.done[k]) { bakeFrame(M, V, A.x, k, (k % 8) * M.cw, (k >> 3) * M.ch); A.done[k] = 1; }
    FR.c = A.c; FR.x = (k % 8) * M.cw; FR.y = (k >> 3) * M.ch; return FR;
  }
  /* ground shadow: every slice's footprint thrown along the light and merged, with a dithered rim */
  function shadowFrame(M, k) {
    let A = M.sh;
    if (!A) { A = M.sh = { solo: {}, c: null, x: null, done: new Uint8Array(YAWS), img: new ImageData(M.scw, M.sch), m: new Uint8Array(M.scw * M.sch) }; A.b = new Uint32Array(A.img.data.buffer); if (!M.solo) { A.c = mk(M.scw * 8, M.sch * 6); A.x = A.c.getContext('2d'); } }
    if (M.solo ? A.solo[k] : A.done[k]) { if (M.solo) { FR.c = A.solo[k]; FR.x = 0; FR.y = 0; } else { FR.c = A.c; FR.x = (k % 8) * M.scw; FR.y = (k >> 3) * M.sch; } return FR; }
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
    if (M.solo) { const c = A.solo[k] = mk(bw, bh); c.getContext('2d').putImageData(A.img, 0, 0); FR.c = c; FR.x = 0; FR.y = 0; }
    else { A.x.putImageData(A.img, (k % 8) * bw, (k >> 3) * bh); A.done[k] = 1; FR.c = A.c; FR.x = (k % 8) * bw; FR.y = (k >> 3) * bh; }
    return FR;
  }
  /* the separate slices of one frame, stacked down a strip: used when something is assembled or blown apart */
  function sliceStrip(M, V, k) {
    const a = k * TAU / YAWS, ca = Math.cos(a), sa = Math.sin(a), sh = M.ry * 2 + 1, cw = M.cw, n = M.tall;
    const img = new ImageData(cw, sh * n), b = new Uint32Array(img.data.buffer);
    for (let z = 0; z < n; z++) rasterSlice(M, V, ca, sa, z, b, cw, M.ocx, z * sh + M.ry);
    const c = mk(cw, sh * n); c.getContext('2d').putImageData(img, 0, 0);
    return { c, sh, n, k, V };
  }

  /* ====================================================================================================
     THE MODELS. Units face +x. Two-part units keep the turret in its own grid, centred on its pivot.
     Everything is authored at two screen pixels per voxel: a tile is 52 voxels across.
     ==================================================================================================== */
  const KIT = [
    { coat: 'c1', legs: 'c2', belt: 'c5', trim: 'c3', helm: 'c4', hat: 0 },
    { coat: 'e1', legs: 'e2', belt: 'e5', trim: 'e3', helm: 'e3', hat: 1 }
  ];
  /* a toy soldier facing +x, about twenty slices tall and chunky enough to read at a glance: boots, dark legs, a
     belt, a coat with arms, a bare face, and the army's headgear (Cobalt: a pale domed helmet over a cyan visor; Ember:
     a wide brass hat, eyes under the brim and an orange neckerchief). (x, y) is the back of the torso on its centre
     line; the torso is three deep and five wide. o.aim: rifle length. o.kneel, o.pack, o.stripe, o.carry. */
  function figure(v, x, y, z, K, o) {
    o = o || {};
    let zt;                                        // the belt line
    if (o.kneel) {
      v.box(x, y - 2, z + 1, x + 2, y + 2, z + 2, K.legs);                                                               // hips
      v.box(x + 3, y - 2, z + 1, x + 4, y - 1, z + 3, K.legs); v.box(x + 3, y - 2, z, x + 5, y - 1, z, 'boot');           // front leg, knee up
      v.box(x - 3, y + 1, z, x - 1, y + 2, z + 1, K.legs); v.box(x - 3, y + 1, z, x - 2, y + 2, z + 1, 'boot');           // rear shin on the ground
      v.box(x, y + 1, z, x + 1, y + 2, z, K.legs);
      zt = z + 3;
    } else {
      for (const s of [-2, 1]) { v.box(x, y + s, z, x + 3, y + s + 1, z, 'boot'); v.box(x, y + s, z + 1, x + 2, y + s + 1, z + 1, 'boot'); v.box(x, y + s, z + 2, x + 2, y + s + 1, z + 4, K.legs); }
      v.box(x, y - 2, z + 5, x + 2, y + 2, z + 5, K.legs);
      zt = z + 6;
    }
    v.box(x, y - 2, zt, x + 2, y + 2, zt, K.belt); v.set(x + 2, y, zt, K.trim);
    v.box(x, y - 2, zt + 1, x + 2, y + 2, zt + 5, K.coat);
    v.box(x + 2, y, zt + 1, x + 2, y, zt + 4, K.trim);                               // the buttoned front
    v.box(x, y - 3, zt + 5, x + 2, y + 3, zt + 5, K.coat);                           // shoulders
    v.box(x + 2, y - 1, zt + 5, x + 2, y + 1, zt + 5, K.hat ? 'eo' : K.trim);        // collar or neckerchief
    if (o.pack) { v.box(x - 2, y - 2, zt + 1, x - 1, y + 2, zt + 5, o.pack); v.box(x - 2, y - 2, zt + 6, x - 1, y + 2, zt + 6, 'tarp'); }
    if (o.aim) {       // rifle at the right shoulder, the left hand under the barrel
      v.box(x + 1, y + 3, zt + 4, x + 4, y + 3, zt + 4, K.coat); v.set(x + 5, y + 3, zt + 4, 'skin');
      v.box(x + 1, y - 3, zt + 3, x + 1, y - 3, zt + 4, K.coat); v.box(x + 2, y - 3, zt + 4, x + 4, y - 3, zt + 4, K.coat); v.box(x + 5, y - 2, zt + 4, x + 5, y, zt + 4, K.coat); v.box(x + 6, y + 1, zt + 4, x + 6, y + 2, zt + 4, 'skin');
      v.box(x + 1, y + 3, zt + 5, x + 3 + o.aim, y + 3, zt + 5, 'gun'); v.box(x, y + 3, zt + 5, x + 4, y + 3, zt + 5, 'woodD'); v.set(x, y + 3, zt + 4, 'woodD');
      if (o.tip) v.set(x + 3 + o.aim, y + 3, zt + 5, o.tip);
    } else if (o.carry) {     // both arms forward around a load
      for (const s of [-3, 3]) { v.box(x + 1, y + s, zt + 3, x + 4, y + s, zt + 3, K.coat); v.set(x + 1, y + s, zt + 4, K.coat); v.set(x + 5, y + s, zt + 3, 'skin'); }
      v.box(x + 3, y - 2, zt + 2, x + 6, y + 2, zt + 4, o.carry); v.box(x + 6, y - 2, zt + 2, x + 6, y + 2, zt + 4, o.cap || o.carry);
    } else for (const s of [-3, 3]) { v.box(x + 1, y + s, zt + 1, x + 1, y + s, zt + 4, K.coat); v.set(x + 1, y + s, zt, 'skin'); }
    const zh = zt + 6;
    v.box(x, y - 2, zh, x + 3, y + 2, zh + 3, 'skin'); v.box(x, y - 2, zh, x, y + 2, zh + 3, 'hair'); v.box(x + 1, y - 2, zh + 2, x + 1, y + 2, zh + 3, 'hair');
    if (K.hat) {
      v.set(x + 3, y - 1, zh + 1, 'soot'); v.set(x + 3, y + 1, zh + 1, 'soot');                                          // eyes under the brim
      v.cyl(x + 1.5, y, zh + 3, zh + 3, 4.1, K.helm);
      v.cyl(x + 1.5, y, zh + 4, zh + 4, 2.7, 'e4'); v.cyl(x + 1.5, y, zh + 5, zh + 5, 2.7, K.helm); v.cyl(x + 1.5, y, zh + 6, zh + 6, 1.6, K.helm);
      if (o.stripe) { v.set(x + 1, y, zh + 6, 'ee'); v.set(x + 2, y, zh + 6, 'ee'); v.set(x + 3, y, zh + 4, 'ee'); }
    } else {
      v.box(x + 3, y - 2, zh + 2, x + 3, y + 2, zh + 2, 'cg'); v.set(x + 3, y, zh + 2, 'ce');                            // the visor
      v.box(x, y - 2, zh + 3, x + 3, y + 2, zh + 3, 'c3'); v.box(x, y - 2, zh + 4, x + 3, y + 2, zh + 4, K.helm); v.box(x - 1, y - 2, zh + 2, x - 1, y + 2, zh + 3, 'c3'); v.box(x, y - 2, zh + 2, x + 1, y - 2, zh + 2, 'c3'); v.box(x, y + 2, zh + 2, x + 1, y + 2, zh + 2, 'c3');
      v.box(x + 1, y - 1, zh + 5, x + 2, y + 1, zh + 5, K.helm); v.box(x + 4, y - 1, zh + 3, x + 4, y + 1, zh + 3, 'c3');
      if (o.stripe) v.box(x - 1, y, zh + 3, x + 3, y, zh + 5, 'ce');
    }
    return zt;
  }
  /* the round stand a squad is glued to: a rim in the army's colour around flocked ground */
  function stand(v, cx, cy, rx, ry, rim) {
    v.ell(cx, cy, 0, rx, ry, 0.9, rim); v.ell(cx, cy, 1, rx - 0.6, ry - 0.6, 0.9, rim);
    v.ell(cx, cy, 1, rx - 2.2, ry - 2.2, 0.9, 'base');
    v.paint((x, y, z, c) => z === 1 && c === PI.base && hash2(x * 3 + 7, y * 5 + 1) < 0.2, 'g1');
    v.paint((x, y, z, c) => z === 1 && c === PI.base && hash2(x * 7 + 2, y * 3 + 9) < 0.07, 'g3');
  }
  /* engineers' stands are ringed in warning stripes so they are never mistaken for a rifle squad */
  function hazardRim(v, cx, cy, rim) { v.paint((x, y, z, c) => z <= 1 && c === PI[rim] && Math.floor((Math.atan2(y - cy, x - cx) + Math.PI) * 11 / Math.PI) % 2 === 0, 'hz'); }
  /* one track along x on the y < half side (mirror copies it): a belt with rounded ends and cleats, a dark well with
     road wheels on its outer face */
  function track(v, x0, x1, wd, ht, wheel, hub, step) {
    const r = (ht - 1) / 2, c0 = x0 + r, c1 = x1 - r;
    for (let x = x0; x <= x1; x++) for (let z = 0; z < ht; z++) {
      const dx = x < c0 ? c0 - x : x > c1 ? x - c1 : 0, dz = z - r;
      if (dx * dx + dz * dz > (r + 0.4) * (r + 0.4)) continue;
      const rim = dx * dx + dz * dz > (r - 0.8) * (r - 0.8) || z === 0 || z === ht - 1;
      for (let y = 0; y < wd; y++) v.set(x, y, z, rim ? ((x & 1) ? 'tyre' : 'steel') : y === 0 ? 'soot' : 'tyre');
    }
    for (let cx = x0 + r + 0.5; cx <= x1 - r + 0.5; cx += step) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const q = dx * dx + dz * dz; if (q > 5) continue;
      v.set(Math.round(cx + dx), 0, Math.round(r + dz - 0.4), q === 0 ? hub : wheel);
    }
  }
  /* a wheel standing on the ground, its axle along y: tyre, a hub colour on the outer face (y0 side), spokes if asked */
  function wheel(v, cx, y0, y1, r, hub, spokes) {
    v.rod('y', y0, y1, cx, r, r, 'tyre');
    for (let dz = -Math.ceil(r); dz <= Math.ceil(r); dz++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
      const q = Math.hypot(dx, dz);
      if (q > r - 1.6) continue;
      const on = spokes ? (q < 1.2 || dx === 0 || dz === 0 || Math.abs(dx) === Math.abs(dz) && spokes > 4) : true;
      v.set(Math.round(cx + dx), y0, Math.round(r + dz), on ? hub : 'soot');
    }
  }
  const oct = (dx, dy, r, k) => Math.abs(dx) <= r && Math.abs(dy) <= r * 0.92 && Math.abs(dx) + Math.abs(dy) <= r * k;

  const BUILD = {
    /* ---------- Cobalt Accord: crisp plate, long guns, aerials and dishes ---------- */
    c_rifle() {
      const v = new Vox(42, 36, 30), K = KIT[0];
      stand(v, 20.5, 17.5, 19.8, 16.8, 'c1');
      figure(v, 24, 16, 2, K, { aim: 7, stripe: 1 });                                // the sergeant leads
      figure(v, 11, 7, 2, K, { aim: 6 });
      const zt = figure(v, 12, 27, 2, K, { aim: 6, kneel: 1, pack: 'steel' });       // the signaller kneels with the radio
      v.box(10, 29, zt + 7, 10, 29, zt + 19, 'gun'); v.set(10, 29, zt + 20, 'ce');
      v.box(25, 26, 2, 29, 29, 3, 'c2'); v.box(25, 27, 4, 29, 28, 4, 'c4'); v.set(27, 26, 3, 'ce');       // ammunition box
      return { hull: makeModel(v), muz: [14, 13], muzs: [[14, 1.5, 13], [0, -7.5, 13], [1, 12.5, 10]] };
    },
    c_heavy() {
      const v = new Vox(46, 36, 26), K = KIT[0];
      stand(v, 22.5, 17.5, 21.8, 16.8, 'c1');
      for (const [fx, fy] of [[31, 12], [31, 23], [19, 17.5]]) v.line(25, 17.5, 8, fx, fy, 2, 0.6, 'gun');   // tripod
      v.rod('x', 13, 38, 17.5, 10.5, 1.7, 'c3'); v.rod('x', 31, 32, 17.5, 10.5, 2.3, 'c4'); v.rod('x', 22, 22, 17.5, 10.5, 2.3, 'c2');   // the lance tube
      v.rod('x', 38, 39, 17.5, 10.5, 2.3, 'c5'); v.box(40, 17, 10, 40, 18, 11, 'ce');
      v.rod('x', 10, 12, 17.5, 10.5, 2.6, 'gun'); v.rod('x', 9, 9, 17.5, 10.5, 3.2, 'gun');                 // blast cone
      v.box(24, 15, 12, 27, 16, 13, 'c4'); v.box(28, 15, 12, 28, 16, 13, 'cg'); v.box(24, 17, 9, 25, 18, 12, 'c2');   // sight
      figure(v, 13, 11, 2, K, { kneel: 1, stripe: 1 });                              // the gunner, eye to the sight
      v.box(15, 14, 9, 20, 14, 9, 'c1'); v.box(21, 14, 9, 21, 15, 10, 'skin');
      figure(v, 12, 26, 2, K, { carry: 'c4', cap: 'ce', pack: 'c2' });               // the loader brings the next lance
      v.box(27, 26, 2, 35, 30, 4, 'c2'); v.box(27, 26, 5, 35, 30, 5, 'c5');
      for (const y of [27, 29]) { v.box(28, y, 5, 33, y, 5, 'c4'); v.set(34, y, 5, 'ce'); }
      return { hull: makeModel(v), muz: [17, 11], muzs: [[17.5, 0, 11]] };
    },
    c_scout() {
      const v = new Vox(40, 24, 22);
      wheel(v, 8, 0, 3, 4.3, 'steelL', 0); wheel(v, 30, 0, 3, 4.3, 'steelL', 0);
      v.set(8, 0, 4, 'c5'); v.set(30, 0, 4, 'c5');
      v.box(2, 4, 3, 36, 11, 8, 'c2');                                             // the tub between the wheels
      v.box(1, 2, 9, 31, 11, 11, 'c1'); v.box(1, 2, 9, 31, 2, 9, 'c5');            // upper body, with a shadow line under its lip
      v.wedge(32, 3, 9, 38, 11, 11, '+x', 'c1'); v.box(32, 4, 5, 38, 11, 8, 'c2'); // bonnet and nose
      v.box(39, 3, 4, 39, 11, 5, 'steel'); v.box(38, 4, 7, 39, 6, 8, 'ce');        // bumper, headlamp
      v.box(3, 2, 10, 13, 2, 10, 'c3'); v.box(25, 2, 10, 30, 2, 10, 'c3');         // pale flashes down the flank
      v.box(18, 2, 9, 18, 2, 11, 'c5');                                            // door seam
      v.box(10, 3, 12, 24, 11, 15, 'c1');                                          // cabin
      v.box(12, 3, 13, 16, 3, 14, 'cg'); v.box(18, 3, 13, 22, 3, 14, 'cg');        // side glass
      v.box(25, 4, 12, 25, 11, 13, 'c1'); v.box(25, 5, 13, 25, 11, 14, 'cg'); v.box(24, 5, 14, 24, 11, 15, 'cg');     // raked windscreen
      v.box(10, 5, 13, 10, 11, 14, 'cg');                                          // rear glass
      v.box(1, 3, 12, 9, 11, 12, 'c2'); v.box(2, 4, 13, 3, 6, 14, 'c5'); v.box(5, 4, 13, 6, 6, 14, 'c5');           // rear deck with fuel cans
      v.mirror();
      v.box(10, 3, 16, 24, 20, 16, 'c3'); v.box(10, 10, 16, 24, 13, 16, 'c4'); v.box(10, 3, 16, 10, 20, 16, 'c2');    // roof with a pale stripe
      v.cyl(16.5, 11.5, 17, 17, 3, 'c2'); v.cyl(16.5, 11.5, 18, 18, 2, 'c5');                                        // the gun ring
      v.box(15, 11, 19, 27, 12, 19, 'gun'); v.box(16, 10, 19, 19, 13, 19, 'steel'); v.box(17, 13, 18, 19, 14, 19, 'c5'); v.box(27, 11, 19, 28, 12, 19, 'soot');
      v.cyl(5, 11.5, 13, 14, 3.2, 'tyre'); v.cyl(5, 11.5, 14, 14, 1.4, 'steelL');                                    // spare wheel
      v.box(3, 19, 13, 3, 19, 20, 'gun'); v.set(3, 19, 21, 'ce');                                                    // whip aerial
      return { hull: makeModel(v), muz: [9, 19] };
    },
    c_tank() {
      const v = new Vox(46, 28, 12);
      track(v, 1, 44, 6, 8, 'steel', 'steelL', 6);
      v.box(3, 0, 8, 41, 6, 8, 'c2'); v.box(40, 0, 7, 42, 6, 7, 'c2');             // track guard and mud flap
      v.box(19, 0, 8, 22, 6, 8, 'c4');                                             // pale recognition band
      v.box(7, 1, 9, 14, 4, 10, 'c2'); v.box(7, 1, 10, 14, 4, 10, 'c5'); v.box(10, 1, 10, 11, 4, 10, 'c3');      // stowage bin
      v.box(26, 2, 9, 33, 2, 9, 'wood'); v.box(34, 2, 9, 35, 2, 9, 'steelL');      // pioneer tools
      v.box(41, 2, 9, 41, 4, 9, 'steel'); v.box(42, 2, 9, 42, 4, 9, 'ce');         // lamp
      v.mirror();
      v.box(2, 6, 2, 43, 21, 7, 'c2');                                             // lower hull
      v.box(3, 5, 8, 37, 22, 10, 'c1');                                            // upper hull
      v.wedge(38, 5, 7, 45, 22, 10, '+x', 'c1'); v.box(44, 7, 4, 45, 20, 6, 'c2'); // glacis and nose plate
      v.paint((x, y, z) => z >= 8 && x >= 38 && (y === 9 || y === 18) && v.open(x, y, z), 'c2');                 // glacis seams
      v.box(40, 12, 8, 41, 15, 8, 'c3');
      v.box(3, 7, 10, 12, 20, 10, 'c2'); v.paint((x, y, z) => z === 10 && x >= 4 && x <= 11 && y >= 8 && y <= 19 && y % 2 === 0, 'c5');   // engine grilles
      v.box(13, 5, 10, 13, 22, 10, 'c5'); v.box(31, 5, 10, 31, 22, 10, 'c2');      // panel lines
      v.cyl(34.5, 9.5, 11, 11, 2.3, 'c3'); v.box(36, 9, 11, 37, 10, 11, 'cg');     // driver's hatch and periscope
      v.rod('x', 0, 3, 9.5, 8.5, 1.3, 'gun'); v.rod('x', 0, 3, 18.5, 8.5, 1.3, 'gun'); v.set(0, 9, 8, 'soot'); v.set(0, 18, 8, 'soot');   // exhausts
      v.box(1, 12, 5, 1, 15, 8, 'c5');
      const t = new Vox(68, 22, 15), cy = 10.5;
      for (let y = 0; y < 22; y++) for (let x = 22; x < 46; x++) if (oct(x - 33.5, y - cy, 10, 1.45)) { for (let z = 0; z <= 5; z++) t.set(x, y, z, z === 0 ? 'c2' : 'c1'); }
      t.wedge(41, 5, 1, 46, 16, 5, '+x', 'c1');
      for (let y = 0; y < 22; y++) for (let x = 22; x < 44; x++) if (oct(x - 32.5, y - cy, 8, 1.4)) t.set(x, y, 6, 'c3');
      t.box(21, 5, 1, 23, 16, 4, 'c2'); t.box(21, 8, 5, 23, 8, 5, 'c5'); t.box(21, 13, 5, 23, 13, 5, 'c5'); t.box(21, 5, 5, 23, 16, 5, 'tarp');   // bustle bin under a tarpaulin
      t.cyl(29.5, 14.5, 7, 8, 2.7, 'c2'); t.paint((x, y, z) => z === 7 && Math.hypot(x - 29.5, y - 14.5) > 1.8 && (x + y) % 2 === 0, 'cg'); t.cyl(29.5, 14.5, 9, 9, 2, 'c3');   // cupola
      t.cyl(31.5, 6.5, 7, 7, 2.2, 'c2'); t.box(31, 6, 7, 32, 7, 7, 'c5');                                         // loader's hatch
      t.box(38, 3, 6, 41, 5, 8, 'c4'); t.box(42, 3, 7, 42, 5, 8, 'cg');                                           // sight box
      t.box(45, 6, 1, 47, 15, 5, 'c2'); t.box(47, 8, 2, 48, 13, 4, 'c5');                                         // mantlet
      t.rod('x', 48, 63, cy, 3, 1.25, 'c3'); t.rod('x', 48, 51, cy, 3, 1.9, 'c2'); t.rod('x', 56, 57, cy, 3, 1.7, 'c4');   // the long gun
      t.rod('x', 62, 66, cy, 3, 2.1, 'gun'); t.box(63, 8, 3, 64, 13, 3, 'soot');                                  // muzzle brake
      t.box(46, 16, 3, 50, 16, 3, 'gun');
      t.box(36, 1, 3, 38, 2, 4, 'gun'); t.box(36, 19, 3, 38, 20, 4, 'gun');                                       // smoke dischargers
      t.box(24, 4, 7, 24, 4, 13, 'gun'); t.set(24, 4, 14, 'ce');                                                  // aerial
      return { hull: makeModel(v), tur: makeModel(t, { zb: 11 }), piv: [-1.5, 0, 11], muz: [33, 14] };
    },
    c_gun() {
      const v = new Vox(46, 28, 20);
      track(v, 1, 44, 6, 8, 'steel', 'steelL', 6);
      v.box(3, 0, 8, 41, 6, 8, 'c2'); v.box(40, 0, 7, 42, 6, 7, 'c2');
      v.box(41, 2, 9, 41, 4, 9, 'steel'); v.box(42, 2, 9, 42, 4, 9, 'ce');
      v.mirror();
      v.box(2, 6, 2, 43, 21, 7, 'c2'); v.box(3, 5, 8, 42, 22, 9, 'c1');
      v.wedge(40, 5, 7, 45, 22, 9, '+x', 'c1');
      v.box(3, 5, 9, 3, 22, 9, 'c5'); v.box(28, 5, 9, 28, 22, 9, 'c5');
      v.box(0, 6, 1, 1, 21, 6, 'gun'); v.box(0, 6, 0, 0, 21, 1, 'steel'); v.box(0, 11, 1, 1, 16, 6, 0);              // recoil spades
      v.box(31, 3, 10, 40, 12, 14, 'c1'); v.box(31, 3, 15, 40, 12, 15, 'c3'); v.box(33, 5, 15, 38, 10, 15, 'c4');    // offset cab
      v.box(41, 4, 12, 41, 11, 13, 'cg'); v.box(33, 2, 12, 38, 2, 13, 'cg'); v.box(33, 13, 12, 38, 13, 13, 'cg'); v.box(31, 3, 10, 40, 3, 10, 'c5');
      v.box(31, 15, 10, 40, 23, 10, 'c2'); v.box(31, 15, 11, 31, 23, 12, 'c5'); v.box(40, 15, 11, 40, 23, 12, 'c5');  // shell rack
      for (const sx of [33, 36, 39]) for (const sy of [17, 21]) { v.cyl(sx - 0.5, sy - 0.5, 11, 13, 1.2, 'c4'); v.set(sx - 1, sy - 1, 14, 'hz'); v.set(sx, sy, 14, 'hz'); v.set(sx - 1, sy, 14, 'hz'); v.set(sx, sy - 1, 14, 'hz'); }
      v.cyl(16.5, 13.5, 10, 10, 7, 'c2'); v.cyl(16.5, 13.5, 10, 10, 5, 'c5');                                         // traverse ring
      v.box(6, 23, 10, 7, 24, 15, 'steel'); v.ell(6.5, 23.5, 16.5, 3.6, 3.6, 1.3, 'c4'); v.set(6, 23, 18, 'ce'); v.set(7, 24, 18, 'ce');   // range dish
      v.box(5, 4, 10, 12, 8, 11, 'c2'); v.box(5, 4, 12, 12, 8, 12, 'tarp'); v.box(8, 4, 12, 8, 8, 12, 'tarpD');
      const t = new Vox(74, 18, 24), cy = 8.5;
      t.box(30, 2, 0, 42, 15, 2, 'c2'); t.box(32, 2, 3, 40, 3, 9, 'c1'); t.box(32, 14, 3, 40, 15, 9, 'c1');             // cradle and trunnion cheeks
      t.box(34, 2, 8, 37, 3, 8, 'c4'); t.box(34, 14, 8, 37, 15, 8, 'c4');
      t.box(29, 5, 3, 34, 12, 8, 'gun'); t.box(27, 7, 5, 29, 10, 7, 'steel');                                         // breech
      t.line(34, cy, 6, 66, cy, 18.5, 1.6, 'c3');                                                                      // the barrel, laid high
      t.paint((x, y, z, c) => c === PI.c3 && x > 36 && x % 9 < 2, 'c4');
      t.line(35, cy, 4, 47, cy, 8.6, 1.1, 'c2');                                                                       // recuperator
      t.line(64, cy, 17.8, 68, cy, 19.3, 2.4, 'gun'); t.set(69, 8, 20, 'soot'); t.set(69, 9, 20, 'soot');
      t.box(41, 1, 2, 42, 16, 10, 'c1'); t.box(41, 6, 5, 42, 11, 10, 0); t.box(41, 1, 10, 42, 5, 10, 'c4'); t.box(41, 12, 10, 42, 16, 10, 'c4');   // gun shield
      t.box(33, 4, 9, 34, 4, 12, 'gun'); t.set(34, 4, 13, 'cg');
      return { hull: makeModel(v), tur: makeModel(t, { zb: 10 }), piv: [-6, 0, 10], muz: [30, 29] };
    },
    c_tower() {
      const v = new Vox(36, 36, 18), c = 17.5;
      v.oct(c, c, 0, 1, 17, 'cnD'); v.oct(c, c, 2, 4, 16, 'cn'); v.oct(c, c, 5, 5, 15, 'cnL');
      v.oct(c, c, 6, 13, 12.5, 'c2');
      v.paint((x, y, z) => z >= 6 && z <= 13 && v.skin(x, y, z) && (Math.abs(x - c) === 5.5 || Math.abs(y - c) === 5.5), 'c5');
      v.paint((x, y, z) => (z === 10 || z === 9) && v.skin(x, y, z) && (Math.abs(x - c) < 2 || Math.abs(y - c) < 2), 'ce');     // firing slits
      v.box(15, 29, 6, 20, 30, 11, 'c5'); v.box(16, 30, 6, 19, 30, 10, 'dr'); v.box(15, 5, 6, 20, 6, 11, 'c5'); v.box(16, 5, 6, 19, 5, 10, 'dr');
      v.oct(c, c, 14, 14, 14, 'c1'); v.oct(c, c, 15, 15, 14.5, 'c3'); v.oct(c, c, 15, 15, 12.5, 'c2');
      v.paint((x, y, z) => z === 15 && Math.hypot(x - c, y - c) < 9.5, 'c5');
      for (const [x, y] of [[4, 12], [4, 22], [31, 12], [31, 22], [12, 4], [22, 4], [12, 31], [22, 31]]) v.box(x, y, 16, x, y, 17, 'steel');
      for (const a of [0.5, 1.3, 2.4, 3.6, 4.4, 5.5]) { const x = Math.round(c + Math.cos(a) * 15.5), y = Math.round(c + Math.sin(a) * 15.5); v.ell(x, y, 2.6, 2.6, 2, 1.4, 'sb1'); v.set(x, y, 4, 'sb2'); }
      const t = new Vox(58, 22, 14), cy = 10.5;
      for (let y = 0; y < 22; y++) for (let x = 18; x < 40; x++) if (oct(x - 28.5, y - cy, 9, 1.4)) { for (let z = 0; z <= 5; z++) t.set(x, y, z, z === 0 ? 'c5' : z === 5 ? 'c3' : 'c1'); }
      t.box(22, 4, 6, 33, 17, 6, 'c3'); t.box(24, 6, 6, 31, 15, 6, 'c2'); t.cyl(26.5, 10.5, 7, 7, 2.6, 'c5');
      t.box(37, 4, 1, 39, 17, 4, 'c2');
      for (const y of [6.5, 14.5]) { t.rod('x', 39, 52, y, 3, 1.2, 'c3'); t.rod('x', 39, 42, y, 3, 1.8, 'c2'); t.rod('x', 51, 54, y, 3, 1.8, 'gun'); }
      t.box(20, 16, 6, 20, 16, 12, 'steel'); t.set(20, 16, 13, 'ce');
      t.box(31, 3, 6, 34, 5, 8, 'c4'); t.box(35, 3, 7, 35, 5, 8, 'ce');                                               // searchlight
      return { hull: makeModel(v), tur: makeModel(t, { zb: 16 }), piv: [0, 0, 16], muz: [26, 19] };
    },
    c_engineer() {       // sappers: yellow hard hats on a striped stand, a cable drum, a survey lamp and a toolbox
      const v = new Vox(42, 36, 30), K = Object.assign({}, KIT[0], { helm: 'hz', belt: 'hz' });
      stand(v, 20.5, 17.5, 19.8, 16.8, 'c1'); hazardRim(v, 20.5, 17.5, 'c1');
      figure(v, 22, 8, 2, K, { carry: 'steel', cap: 'hz', stripe: 1 });               // the foreman brings the toolbox
      const zt = figure(v, 9, 25, 2, K, { kneel: 1, pack: 'c2' });                    // the linesman kneels at the drum
      v.box(11, 28, zt + 3, 15, 28, zt + 3, 'c1'); v.set(16, 28, zt + 3, 'skin');
      v.rod('y', 21, 21, 23, 7.5, 5.6, 'woodL'); v.rod('y', 29, 29, 23, 7.5, 5.6, 'woodL'); v.rod('y', 22, 28, 23, 7.5, 3.8, 'soot');     // cable drum
      v.paint((x, y, z, c) => c === PI.soot && y % 2 === 0 && y >= 22 && y <= 28 && x >= 18 && x <= 28, 'gun');
      v.box(22, 21, 7, 24, 21, 8, 'steel'); v.box(22, 29, 7, 24, 29, 8, 'steel');
      v.box(19, 20, 2, 20, 30, 3, 'c2'); v.box(26, 20, 2, 27, 30, 3, 'c2');                                         // its cradle
      v.line(18, 26, 6, 16, 28, zt + 3, 0.5, 'soot');
      for (const [fx, fy] of [[36, 13], [30, 12], [33, 18]]) v.line(33, 14.5, 12, fx, fy, 2, 0.5, 'gun');           // survey lamp on a tripod
      v.box(32, 14, 12, 34, 15, 14, 'c4'); v.box(35, 14, 13, 35, 15, 14, 'ce'); v.set(33, 14, 15, 'ce');
      v.box(31, 25, 2, 31, 25, 11, 'woodD'); v.box(30, 25, 2, 32, 25, 4, 'steelL');                                 // a spade left standing
      v.box(8, 9, 2, 14, 13, 4, 'c2'); v.box(8, 9, 5, 14, 13, 5, 'hz'); v.box(11, 9, 5, 11, 13, 5, 'soot');          // crate of charges
      return { hull: makeModel(v), muz: [10, 12], muzs: [[8, -9.5, 12], [-5, 7.5, 10]] };
    },
    c_flak() {           // a low tracked carriage under four long barrels and a ring aerial
      const v = new Vox(46, 28, 14);
      track(v, 1, 44, 6, 8, 'steel', 'steelL', 6);
      v.box(3, 0, 8, 41, 6, 8, 'c2'); v.box(40, 0, 7, 42, 6, 7, 'c2');
      v.box(41, 2, 9, 41, 4, 9, 'steel'); v.box(42, 2, 9, 42, 4, 9, 'ce');
      v.box(5, 1, 9, 12, 4, 10, 'c2'); v.box(5, 1, 11, 12, 4, 11, 'c5'); v.box(7, 1, 11, 7, 4, 11, 'hz'); v.box(10, 1, 11, 10, 4, 11, 'hz');     // ready-use ammunition
      v.mirror();
      v.box(2, 6, 2, 43, 21, 7, 'c2'); v.box(3, 5, 8, 41, 22, 9, 'c1');
      v.wedge(40, 5, 7, 45, 22, 9, '+x', 'c1'); v.box(44, 7, 4, 45, 20, 6, 'c2');
      v.box(3, 5, 9, 3, 22, 9, 'c5'); v.box(30, 5, 9, 30, 22, 9, 'c5');
      v.box(32, 8, 10, 39, 19, 12, 'c1'); v.box(32, 8, 13, 39, 19, 13, 'c3'); v.box(40, 9, 11, 40, 18, 12, 'cg'); v.box(34, 7, 11, 37, 7, 12, 'cg'); v.box(34, 20, 11, 37, 20, 12, 'cg');   // cab
      v.cyl(17.5, 13.5, 10, 10, 9.4, 'c2'); v.cyl(17.5, 13.5, 10, 10, 7.4, 'c5');                                   // traverse ring
      v.rod('x', 0, 2, 9.5, 8.5, 1.2, 'gun'); v.rod('x', 0, 2, 18.5, 8.5, 1.2, 'gun');
      const t = new Vox(52, 24, 24), cy = 11.5;
      t.cyl(25.5, cy, 0, 2, 8.4, 'c1'); t.cyl(25.5, cy, 3, 3, 8.4, 'c3'); t.cyl(25.5, cy, 3, 3, 6.4, 'c2');
      t.box(21, 1, 3, 29, 3, 10, 'c1'); t.box(21, 20, 3, 29, 22, 10, 'c1'); t.box(23, 1, 10, 27, 3, 10, 'c4'); t.box(23, 20, 10, 27, 22, 10, 'c4');   // trunnion cheeks
      t.box(19, 5, 4, 27, 18, 8, 'gun'); t.box(17, 7, 5, 18, 16, 7, 'steel');                                       // breeches
      for (const y of [6.5, 9.5, 13.5, 16.5]) { t.line(25, y, 7, 43, y, 19, 0.9, 'c3'); t.line(41, y, 17.7, 45, y, 20.3, 1.3, 'gun'); t.line(27, y, 8.3, 31, y, 11, 1.3, 'c2'); }
      t.box(14, 9, 3, 17, 14, 6, 'c2'); t.box(14, 10, 7, 15, 13, 9, 'c5');                                          // gunner's seat
      t.box(12, 11, 3, 12, 12, 17, 'steel');                                                                         // the halo: a ring aerial on a mast
      for (let a = 0; a < 24; a++) { const x = 12.5 + Math.cos(a * TAU / 24) * 5, y = cy + Math.sin(a * TAU / 24) * 5; t.set(Math.round(x), Math.round(y), 18, a % 6 === 0 ? 'ce' : 'c4'); }
      t.box(8, 11, 18, 17, 12, 18, 'c4'); t.set(12, 11, 19, 'ce'); t.set(12, 12, 19, 'ce');
      return { hull: makeModel(v), tur: makeModel(t, { zb: 11 }), piv: [-5, 0, 11], muz: [19, 31] };
    },
    c_gunship() {        // a slim rotor craft: glass nose, stub wings with rocket pods, a long tail boom
      const v = new Vox(52, 28, 19), cy = 13.5;
      for (const y of [8, 19]) { v.box(17, y, 0, 37, y, 0, 'steel'); v.set(38, y, 1, 'steel'); v.set(16, y, 1, 'steel'); v.box(21, y, 1, 21, y, 3, 'gun'); v.box(33, y, 1, 33, y, 3, 'gun'); }     // skids
      v.ell(29, cy, 8.5, 13, 5.4, 5.4, 'c1', 3);                                    // fuselage
      v.paint((x, y, z, c) => c === PI.c1 && z <= 5, 'c2');
      v.paint((x, y, z, c) => c === PI.c1 && (x === 22 || x === 23) && (v.skin(x, y, z) || v.open(x, y, z)), 'c4');                 // recognition band
      v.ell(38, cy, 9.5, 6.4, 4.4, 4, 'cg', 7); v.paint((x, y, z, c) => c === PI.cg && (x === 37 || (y === 13 || y === 14) && z >= 12), 'c5');   // canopy and its frame
      v.ell(42, cy, 6.5, 4.6, 3.4, 3, 'c2', 4); v.box(45, 13, 4, 49, 14, 5, 'gun'); v.box(44, 12, 3, 45, 15, 5, 'c5');                // nose and chin gun
      v.rod('x', 2, 18, cy, 9.5, 1.9, 'c2'); v.rod('x', 10, 18, cy, 9.5, 2.5, 'c1'); v.box(2, 13, 11, 12, 14, 11, 'c3');             // tail boom
      for (let z = 9; z <= 17; z++) v.box(1 + Math.max(0, z - 13), 13, z, 6 + Math.floor((z - 9) / 3), 14, z, z >= 16 ? 'c4' : 'c1');   // fin
      v.box(0, 11, 9, 4, 16, 9, 'c2');                                                                                               // tailplane
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.5; v.line(3, 11, 13, 3 + Math.cos(a) * 3.4, 11, 13 + Math.sin(a) * 3.4, 0.5, 'steelL'); } v.set(3, 11, 13, 'gun');     // tail rotor
      v.box(24, 3, 7, 31, 24, 7, 'c2'); v.box(25, 4, 8, 30, 23, 8, 'c1');                                                            // stub wings
      for (const y of [3.5, 23.5]) { v.rod('x', 22, 33, y, 5.5, 2, 'c3'); v.rod('x', 34, 34, y, 5.5, 2, 'soot'); v.rod('x', 28, 28, y, 5.5, 2.3, 'c5'); v.set(34, Math.round(y), 5, 'ce'); }
      v.box(21, 10, 13, 32, 17, 14, 'c2'); v.box(21, 11, 15, 31, 16, 15, 'c3'); v.box(20, 11, 13, 20, 12, 14, 'soot'); v.box(20, 15, 13, 20, 16, 14, 'soot');     // engine housing
      v.cyl(27.5, cy, 16, 17, 1.3, 'steel');                                                                                         // mast
      const t = new Vox(50, 50, 3), c = 24.5;
      t.cyl(c, c, 0, 1, 2.4, 'steel'); t.cyl(c, c, 2, 2, 1.4, 'c4');
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4; for (let q = 2; q <= 24; q++) for (let s = -1; s <= 1; s++) { const x = Math.round(c + Math.cos(a) * q - Math.sin(a) * s * 0.9), y = Math.round(c + Math.sin(a) * q + Math.cos(a) * s * 0.9); t.set(x, y, 1, q >= 22 ? 'hz' : q < 5 ? 'steel' : 'gun'); } }
      return { hull: makeModel(v), rot: makeModel(t, { zb: 18 }), rpiv: [2, 0, 18], spin: 12, muz: [10, 6], muzs: [[9, -10, 5], [9, 10, 5]] };
    },
    c_fighter() {        // a dart: needle nose, swept wings, twin fins and a cyan jet
      const v = new Vox(50, 40, 13), cy = 19.5;
      for (let x = 5; x <= 48; x++) { const r = x > 34 ? 2.9 * Math.sqrt(Math.max(0, 1 - (x - 34) / 15)) : x < 9 ? 2.2 : 2.9; if (r > 0.3) v.rod('x', x, x, cy, 4.5, Math.max(0.6, r), x > 44 ? 'c5' : 'c1'); }
      v.paint((x, y, z, c) => c === PI.c1 && z <= 3, 'c2');
      v.ell(33, cy, 7, 6, 1.8, 1.7, 'cg', 7); v.box(27, 19, 7, 30, 20, 8, 'c3');                                    // canopy and spine
      for (let x = 7; x <= 31; x++) { const sp = Math.round((31 - x) * 0.74) + 2, tip = x <= 9; v.box(x, Math.round(cy - 0.5 - sp), 4, x, Math.round(cy + 0.5 + sp), 4, 'c1'); if (!tip) { v.set(x, Math.round(cy - 0.5 - sp), 4, 'c4'); v.set(x, Math.round(cy + 0.5 + sp), 4, 'c4'); } }      // swept wings, pale leading edges
      v.paint((x, y, z, c) => z === 4 && c === PI.c1 && Math.abs(y - cy) > 3 && (x === 12 || x === 13), 'c2');     // flap line
      v.paint((x, y, z, c) => z === 4 && c === PI.c1 && Math.abs(Math.abs(y - cy) - 10) < 1.6 && x >= 14 && x <= 18, 'c4');   // wing flashes
      v.box(7, 1, 4, 9, 2, 5, 'ce'); v.box(7, 37, 4, 9, 38, 5, 'ce');                                                // wingtip lamps
      for (const y of [16, 23]) for (let z = 6; z <= 11; z++) v.box(5 + Math.max(0, z - 8), y, z, 11 - Math.floor((z - 6) / 2), y, z, z >= 10 ? 'c4' : 'c2');     // twin fins
      v.box(3, 15, 4, 8, 24, 4, 'c2');                                                                                // tailplane
      v.box(3, 18, 3, 4, 21, 6, 'c5'); v.box(2, 18, 3, 2, 21, 6, 'ce');                                               // the jet pipe
      v.box(20, 12, 3, 27, 13, 3, 'gun'); v.box(20, 26, 3, 27, 27, 3, 'gun'); v.set(28, 12, 3, 'ce'); v.set(28, 27, 3, 'ce');     // wing guns
      return { hull: makeModel(v), muz: [14, 3], muzs: [[4, -7, 3], [4, 7, 3]] };
    },

    /* ---------- Ember Foundry: riveted round hulls, smokestacks, coil emitters ---------- */
    e_rifle() {
      const v = new Vox(42, 36, 31), K = KIT[1];
      stand(v, 20.5, 17.5, 19.8, 16.8, 'e1');
      figure(v, 24, 16, 2, K, { aim: 6, tip: 'ee', stripe: 1 });
      figure(v, 12, 7, 2, K, { aim: 6, tip: 'ee', pack: 'woodD' });
      figure(v, 10, 26, 2, K, {});                                                   // the standard bearer
      v.box(12, 30, 2, 12, 30, 28, 'woodD'); v.set(12, 30, 29, 'e3'); v.set(11, 29, 9, 'skin');
      v.box(5, 30, 22, 11, 30, 27, 'e1'); v.box(5, 30, 22, 11, 30, 22, 'e3'); v.box(5, 30, 27, 11, 30, 27, 'e3'); v.box(7, 30, 24, 9, 30, 25, 'ee'); v.box(3, 30, 26, 4, 30, 27, 'e3'); v.box(3, 30, 22, 4, 30, 23, 'e3');
      v.cyl(24.5, 27.5, 2, 4, 2.2, 'woodD'); v.cyl(24.5, 27.5, 3, 3, 2.4, 'e3'); v.cyl(24.5, 27.5, 5, 5, 1.6, 'soot'); v.set(24, 27, 5, 'ee');   // a little brazier barrel
      return { hull: makeModel(v), muz: [13, 13], muzs: [[12.5, 1.5, 13], [0.5, -7.5, 13], [-6, 9, 13]] };
    },
    e_heavy() {
      const v = new Vox(46, 36, 26), K = KIT[1];
      stand(v, 22.5, 17.5, 21.8, 16.8, 'e1');
      wheel(v, 26, 7, 9, 5.2, 'e3', 8); wheel(v, 26, 26, 28, 5.2, 'e3', 8);
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { const q = Math.hypot(dx, dz); if (q <= 3.6) v.set(26 + dx, 28, Math.round(5.2 + dz), q < 1.2 || dx === 0 || dz === 0 || Math.abs(dx) === Math.abs(dz) ? 'e3' : 'soot'); }
      v.rod('y', 10, 25, 26, 5.2, 1, 'e5');
      v.line(25, 17.5, 5, 9, 17.5, 2.4, 1.1, 'e2'); v.box(7, 15, 2, 9, 20, 3, 'e5');                                  // trail and spade
      v.box(29, 8, 3, 30, 27, 13, 'e1'); v.box(29, 15, 6, 30, 20, 11, 0); v.box(29, 8, 13, 30, 10, 14, 'e1'); v.box(29, 25, 13, 30, 27, 14, 'e1');   // gun shield
      v.paint((x, y, z, c) => c === PI.e1 && x >= 29 && x <= 30 && y >= 8 && y <= 27 && z >= 3 && (y === 8 || y === 27 || z === 13 || z === 3) && (y + z) % 2 === 0, 'e3');
      v.box(19, 15, 6, 23, 20, 11, 'e2'); v.box(18, 16, 7, 18, 19, 10, 'e5');                                          // breech
      v.rod('x', 23, 39, 17.5, 8.5, 2.1, 'e3'); v.rod('x', 33, 33, 17.5, 8.5, 3.1, 'eo'); v.rod('x', 36, 36, 17.5, 8.5, 3.1, 'eo');   // the rivet cannon
      v.rod('x', 39, 41, 17.5, 8.5, 2.7, 'e5'); v.rod('x', 42, 42, 17.5, 8.5, 1.5, 'ee');
      figure(v, 12, 9, 2, K, { stripe: 1 });
      v.box(14, 12, 12, 18, 12, 12, 'e1'); v.box(19, 12, 11, 19, 13, 12, 'skin');
      figure(v, 11, 25, 2, K, { kneel: 1, carry: 'e2', cap: 'ee' });
      v.box(17, 28, 2, 22, 31, 4, 'woodD'); v.box(17, 28, 5, 22, 31, 5, 'soot'); v.set(18, 29, 5, 'ee'); v.set(20, 30, 5, 'ee'); v.set(21, 28, 5, 'ee');   // a crate of hot rivets
      return { hull: makeModel(v), muz: [20, 9], muzs: [[20, 0, 9]] };
    },
    e_scout() {
      const v = new Vox(40, 26, 24);
      wheel(v, 10, 0, 3, 5.7, 'e3', 8);                                             // big rear wheels
      v.rod('y', 4, 12, 10, 5.7, 1, 'e5');
      v.rod('y', 11, 12, 33, 3.8, 3.8, 'tyre');                                     // single front wheel
      v.line(33, 9, 4, 28, 9, 12, 0.6, 'e5'); v.line(33, 10, 4, 28, 10, 12, 0.6, 'e5'); v.set(33, 9, 4, 'e3'); v.set(33, 10, 4, 'e3');   // fork
      v.box(9, 8, 4, 30, 9, 5, 'e5');                                               // frame rail
      v.mirror();
      v.rod('x', 4, 26, 12.5, 9.5, 5.2, 'e1', 4); v.ell(27, 12.5, 9.5, 3, 5.2, 5.2, 'e2', 4);                         // the boiler
      for (const bx of [6, 14, 24]) v.rod('x', bx, bx, 12.5, 9.5, 5.6, 'e3', 5);
      v.paint((x, y, z, c) => c === PI.e1 && (x === 7 || x === 13 || x === 15 || x === 23) && (y + z) % 3 === 0 && (v.skin(x, y, z) || v.open(x, y, z)), 'e3');
      v.box(1, 6, 6, 4, 19, 12, 'e2'); v.box(1, 7, 13, 4, 18, 13, 'soot'); v.set(2, 9, 13, 'ee'); v.set(3, 15, 13, 'ee'); v.box(0, 10, 7, 0, 15, 10, 'ee'); v.box(0, 12, 7, 0, 13, 10, 'e5');   // coal bunker and firebox door
      v.box(16, 9, 11, 22, 16, 15, 0); v.box(16, 9, 10, 22, 16, 10, 'e5');                                             // open cockpit
      v.box(17, 11, 11, 18, 14, 13, 'e1'); v.box(17, 11, 14, 19, 14, 16, 'skin'); v.box(17, 11, 14, 17, 14, 16, 'hair'); v.box(19, 11, 14, 19, 14, 14, 'eo');
      v.cyl(18, 12.5, 17, 17, 2.7, 'e3'); v.box(17, 11, 18, 19, 14, 18, 'e4'); v.box(17, 11, 19, 19, 14, 19, 'e3');     // the driver
      v.box(23, 10, 12, 23, 15, 15, 'cg'); v.box(23, 9, 11, 23, 16, 11, 'e3');                                         // windscreen
      v.cyl(7, 12.5, 14, 21, 1.7, 'e2'); v.cyl(7, 12.5, 18, 18, 2.1, 'e3'); v.cyl(7, 12.5, 22, 22, 2.3, 'e2'); v.cyl(7, 12.5, 23, 23, 1.5, 'soot');   // smokestack
      v.box(25, 11, 13, 28, 14, 15, 'e2'); v.rod('x', 28, 37, 12.5, 14.5, 0.9, 'gun'); v.box(31, 12, 13, 32, 13, 13, 'e3'); v.set(38, 12, 14, 'ee'); v.set(38, 13, 15, 'ee');   // nose gun
      v.box(29, 10, 7, 30, 15, 10, 'e3'); v.box(31, 11, 8, 31, 14, 10, 'ee');                                          // lamp
      return { hull: makeModel(v), muz: [18, 15] };
    },
    e_tank() {
      const v = new Vox(46, 30, 22);
      v.ell(22.5, 14.5, 6.5, 21.6, 10.2, 6.9, 'e1', 2);                             // the boiler hull
      v.paint((x, y, z) => x % 12 === 9, 'e2');
      v.paint((x, y, z, c) => c === PI.e1 && (x % 12 === 8 || x % 12 === 10) && (y + z) % 2 === 0 && (v.skin(x, y, z) || v.open(x, y, z)), 'e3');
      v.paint((x, y, z) => x >= 40, 'e3'); v.paint((x, y, z, c) => c === PI.e3 && x === 40, 'e5');
      v.wedge(41, 10, 2, 45, 19, 6, '+x', 'e3');                                    // brass prow
      v.paint((x, y, z) => z === 6 && (x === 16 || x === 18 || x === 28 || x === 30) && v.skin(x, y, z), 'ee');       // furnace vents
      const hull = [];
      for (let i = 0; i < v.d.length; i++) hull.push(v.d[i]);
      v.d.fill(0);
      track(v, 1, 44, 6, 8, 'e2', 'e3', 7);
      v.box(4, 0, 8, 41, 5, 8, 'e2'); v.paint((x, y, z) => z === 8 && y === 0 && x % 3 === 1, 'e3');
      v.mirror();
      for (let i = 0; i < v.d.length; i++) if (hull[i]) v.d[i] = hull[i];
      v.box(0, 11, 3, 1, 18, 8, 'e5'); v.box(0, 12, 4, 0, 17, 7, 'ee'); v.box(0, 14, 4, 0, 15, 7, 'e5');              // firebox door
      v.cyl(7.5, 8.5, 9, 19, 1.9, 'e2'); v.cyl(7.5, 8.5, 15, 15, 2.3, 'e3'); v.cyl(7.5, 8.5, 20, 20, 2.5, 'e2'); v.cyl(7.5, 8.5, 21, 21, 1.6, 'soot');
      v.cyl(7.5, 20.5, 9, 16, 1.9, 'e2'); v.cyl(7.5, 20.5, 13, 13, 2.3, 'e3'); v.cyl(7.5, 20.5, 17, 17, 2.5, 'e2'); v.cyl(7.5, 20.5, 18, 18, 1.6, 'soot');
      v.cyl(35.5, 9.5, 12, 12, 1.8, 'e3'); v.set(35, 9, 13, 'e5');                                                    // driver's port
      const t = new Vox(58, 22, 14), cy = 10.5;
      t.ell(27.5, cy, 0, 9, 8.8, 8.2, 'e1'); t.ell(27.5, cy, 7, 4.2, 4.2, 2.4, 'e3');
      t.paint((x, y, z, c) => c === PI.e1 && z === 2 && (x + y) % 2 === 0 && t.skin(x, y, z), 'e3');
      t.paint((x, y, z, c) => c === PI.e1 && z === 0, 'e5');
      t.box(26, 15, 5, 29, 17, 5, 'e5'); t.set(27, 16, 6, 'e3');                                                      // hatch
      t.ell(36, cy, 3.5, 3, 4.2, 3.6, 'e2');
      t.rod('x', 37, 51, cy, 3.5, 1.7, 'e2'); for (const cx of [40, 43, 46]) t.rod('x', cx, cx, cy, 3.5, 3, 'eo');     // coil cannon
      t.rod('x', 50, 52, cy, 3.5, 2.4, 'e3'); t.rod('x', 53, 53, cy, 3.5, 1.3, 'ee');
      t.cyl(21.5, 6.5, 5, 10, 1.3, 'e5'); t.cyl(21.5, 6.5, 11, 11, 1.7, 'soot');                                     // vent pipe
      t.box(33, 8, 6, 34, 13, 6, 'ee');                                                                              // sight slit
      return { hull: makeModel(v), tur: makeModel(t, { zb: 11 }), piv: [-1, 0, 11], muz: [26, 15] };
    },
    e_gun() {
      const v = new Vox(44, 28, 22);
      track(v, 1, 42, 6, 8, 'e2', 'e3', 7);
      v.box(3, 0, 8, 40, 5, 8, 'e2'); v.paint((x, y, z) => z === 8 && y === 0 && x % 3 === 1, 'e3');
      v.mirror();
      v.box(2, 6, 2, 41, 21, 8, 'e1'); v.box(2, 5, 9, 40, 22, 10, 'e1'); v.box(2, 5, 10, 40, 22, 10, 'e3'); v.box(4, 7, 10, 38, 20, 10, 'e2');
      v.paint((x, y, z, c) => c === PI.e1 && z === 9 && x % 3 === 0 && (y === 5 || y === 22), 'e3');
      v.wedge(38, 6, 3, 43, 21, 9, '+x', 'e3'); v.paint((x, y, z, c) => c === PI.e3 && x >= 38 && z < 10 && (y === 10 || y === 17), 'e5');
      v.box(4, 8, 11, 10, 19, 13, 'e2'); v.box(5, 9, 14, 9, 18, 14, 'soot'); v.set(6, 11, 14, 'ee'); v.set(8, 16, 14, 'ee'); v.set(7, 13, 14, 'ee');   // coal bunker
      v.cyl(3.5, 8.5, 11, 18, 1.8, 'e2'); v.cyl(3.5, 8.5, 15, 15, 2.2, 'e3'); v.cyl(3.5, 8.5, 19, 19, 2.4, 'e2'); v.cyl(3.5, 8.5, 20, 20, 1.5, 'soot');
      v.cyl(3.5, 19.5, 11, 18, 1.8, 'e2'); v.cyl(3.5, 19.5, 15, 15, 2.2, 'e3'); v.cyl(3.5, 19.5, 19, 19, 2.4, 'e2'); v.cyl(3.5, 19.5, 20, 20, 1.5, 'soot');
      v.box(0, 11, 3, 1, 16, 7, 'e5'); v.box(0, 12, 4, 0, 15, 6, 'ee');
      v.box(33, 7, 11, 36, 11, 12, 'e2'); v.box(33, 7, 13, 36, 11, 13, 'e3'); v.box(37, 8, 12, 37, 10, 12, 'ee');     // driver's cupola
      const t = new Vox(34, 24, 22), cy = 11.5;
      t.cyl(15.5, cy, 0, 0, 10, 'e3'); t.cyl(15.5, cy, 0, 0, 8.4, 'e5');
      t.box(10, 2, 1, 20, 3, 9, 'e2'); t.box(10, 20, 1, 20, 21, 9, 'e2');             // elevation cheeks
      t.paint((x, y, z, c) => c === PI.e2 && (y <= 3 || y >= 20) && (z === 9 || x === 10 || x === 20) && (x + z) % 2 === 0, 'e3');
      for (let z = 1; z <= 18; z++) {       // the mortar: a fat banded barrel leaning forward
        const cx = 13 + z * 0.62, rad = z < 4 ? 7 : z > 15 ? 6.2 : 5.6, band = z === 6 || z === 10 || z === 14;
        t.cyl(cx, cy, z, z, band ? rad + 1 : rad, band ? 'eo' : z > 15 ? 'e3' : z < 4 ? 'e5' : 'e2');
        if (z >= 17) t.cyl(cx, cy, z, z, 4.2, z === 18 ? 'ee' : 'soot');
      }
      t.paint((x, y, z, c) => c === PI.e2 && z > 3 && (z % 4 === 0) && (x + y) % 2 === 0 && t.skin(x, y, z), 'e3');
      return { hull: makeModel(v), tur: makeModel(t, { zb: 11 }), piv: [2, 0, 11], muz: [10, 31] };
    },
    e_tower() {
      const v = new Vox(36, 36, 24), c = 17.5;
      v.cyl(c, c, 0, 1, 17, 'e5'); v.cyl(c, c, 2, 13, 14, 'e1'); v.cyl(c, c, 5, 5, 14.5, 'e3'); v.cyl(c, c, 12, 12, 14.5, 'e3');
      v.paint((x, y, z, cc) => cc === PI.e1 && (z === 4 || z === 6 || z === 11) && (x + y) % 2 === 0 && v.skin(x, y, z), 'e3');
      v.paint((x, y, z) => z >= 7 && z <= 9 && v.skin(x, y, z) && (Math.abs(x - c) < 3 || Math.abs(y - c) < 3) && (x + y) % 2 === 0, 'ee');     // furnace grates
      v.paint((x, y, z) => z >= 7 && z <= 9 && v.skin(x, y, z) && (Math.abs(x - c) < 3 || Math.abs(y - c) < 3) && (x + y) % 2 !== 0, 'e5');
      v.cyl(c, c, 14, 14, 15.5, 'e3'); v.cyl(c, c, 15, 15, 15.5, 'e2'); v.cyl(c, c, 15, 15, 13.5, 'e5');
      v.carve((x, y, z) => z === 15 && Math.hypot(x - c, y - c) > 14 && (Math.round(Math.atan2(y - c, x - c) * 5) & 1));       // crenellated rim
      for (const [x, y, hgt] of [[5.5, 7.5, 21], [8.5, 28.5, 18]]) { v.cyl(x, y, 2, hgt, 2, 'e2'); v.cyl(x, y, hgt - 4, hgt - 4, 2.4, 'e3'); v.cyl(x, y, hgt + 1, hgt + 1, 2.6, 'e2'); v.cyl(x, y, hgt + 2, hgt + 2, 1.6, 'soot'); }
      const t = new Vox(56, 22, 14), cy = 10.5;
      t.ell(27.5, cy, 0, 9, 9, 8, 'e3'); t.paint((x, y, z) => z <= 1, 'e1'); t.paint((x, y, z, cc) => cc === PI.e1 && z === 1 && (x + y) % 2 === 0 && t.skin(x, y, z), 'e3');
      t.ell(27.5, cy, 7.5, 3, 3, 1.6, 'e2'); t.set(27, 10, 9, 'ee'); t.set(28, 11, 9, 'ee');
      t.paint((x, y, z, cc) => cc === PI.e3 && (Math.abs(y - cy) < 1) && z > 2 && t.open(x, y, z), 'e4');
      t.ell(36, cy, 3.5, 3, 4.2, 3.6, 'e2');
      t.rod('x', 37, 50, cy, 3.5, 1.7, 'e2'); for (const cx of [40, 43, 46]) t.rod('x', cx, cx, cy, 3.5, 3, 'eo');
      t.rod('x', 49, 51, cy, 3.5, 2.4, 'e3'); t.rod('x', 52, 52, cy, 3.5, 1.3, 'ee');
      return { hull: makeModel(v), tur: makeModel(t, { zb: 16 }), piv: [0, 0, 16], muz: [25, 20] };
    },
    e_engineer() {       // tinkers: a smith with a sledge, a mate with a girder, an anvil, a forge barrel
      const v = new Vox(42, 36, 30), K = Object.assign({}, KIT[1], { belt: 'hz', coat: 'wood', trim: 'e3' });
      stand(v, 20.5, 17.5, 19.8, 16.8, 'e1'); hazardRim(v, 20.5, 17.5, 'e1');
      const zt = figure(v, 21, 9, 2, K, { stripe: 1 });                               // the smith, sledge over the shoulder
      v.line(23, 12, zt + 4, 17, 12, zt + 11, 0.5, 'woodD'); v.box(15, 11, zt + 11, 18, 13, zt + 13, 'steel'); v.box(15, 11, zt + 13, 18, 13, zt + 13, 'steelL');
      figure(v, 9, 25, 2, K, { carry: 'e2', cap: 'e3', pack: 'woodD' });              // the mate carries a girder
      v.box(13, 20, 10, 14, 31, 11, 'steel'); v.box(13, 20, 12, 14, 31, 12, 'steelL');
      v.box(29, 20, 2, 34, 25, 3, 'gun'); v.box(30, 21, 4, 33, 24, 5, 'gun'); v.box(28, 20, 6, 36, 25, 7, 'steel'); v.box(37, 22, 7, 38, 23, 7, 'steel'); v.box(28, 20, 7, 36, 25, 7, 'steelL');   // anvil
      v.set(31, 22, 8, 'ee'); v.set(32, 23, 8, 'ee');
      v.cyl(31.5, 9.5, 2, 6, 3, 'woodD'); v.cyl(31.5, 9.5, 4, 4, 3.3, 'e3'); v.cyl(31.5, 9.5, 7, 7, 2.2, 'soot'); v.set(31, 9, 7, 'ee'); v.set(32, 10, 7, 'ee'); v.set(32, 9, 8, 'eo');      // forge barrel
      v.box(22, 28, 2, 30, 31, 3, 'steel'); v.box(23, 28, 4, 29, 30, 4, 'steelL'); v.box(22, 29, 2, 30, 29, 3, 'gun');        // girders
      return { hull: makeModel(v), muz: [10, 12], muzs: [[6, -8.5, 12], [-6, 7.5, 12]] };
    },
    e_flak() {           // a boiler wagon under a riveted drum and two fat coil barrels
      const v = new Vox(44, 28, 22);
      track(v, 1, 42, 6, 8, 'e2', 'e3', 7);
      v.box(3, 0, 8, 40, 5, 8, 'e2'); v.paint((x, y, z) => z === 8 && y === 0 && x % 3 === 1, 'e3');
      v.mirror();
      v.box(2, 6, 2, 41, 21, 8, 'e1'); v.box(2, 5, 9, 40, 22, 10, 'e1'); v.box(2, 5, 10, 40, 22, 10, 'e3'); v.box(4, 7, 10, 38, 20, 10, 'e2');
      v.paint((x, y, z, c) => c === PI.e1 && z === 9 && x % 3 === 0 && (y === 5 || y === 22), 'e3');
      v.wedge(38, 6, 3, 43, 21, 9, '+x', 'e3'); v.paint((x, y, z, c) => c === PI.e3 && x >= 38 && z < 10 && (y === 10 || y === 17), 'e5');
      v.cyl(4.5, 13.5, 11, 18, 2, 'e2'); v.cyl(4.5, 13.5, 15, 15, 2.4, 'e3'); v.cyl(4.5, 13.5, 19, 19, 2.6, 'e2'); v.cyl(4.5, 13.5, 20, 20, 1.6, 'soot');      // one tall stack
      v.box(0, 11, 3, 1, 16, 7, 'e5'); v.box(0, 12, 4, 0, 15, 6, 'ee');
      v.box(33, 9, 11, 37, 18, 12, 'e2'); v.box(33, 9, 13, 37, 18, 13, 'e3'); v.box(38, 11, 12, 38, 16, 12, 'ee');            // driver's hood
      v.cyl(19.5, 13.5, 11, 11, 9, 'e3'); v.cyl(19.5, 13.5, 11, 11, 7.4, 'e5');
      const t = new Vox(50, 24, 26), cy = 11.5;
      t.cyl(24.5, cy, 0, 6, 8, 'e1'); t.cyl(24.5, cy, 2, 2, 8.5, 'e3'); t.cyl(24.5, cy, 6, 6, 8.5, 'e3'); t.cyl(24.5, cy, 7, 7, 6.6, 'e2');
      t.paint((x, y, z, c) => c === PI.e1 && (z === 1 || z === 4) && (x + y) % 2 === 0 && t.skin(x, y, z), 'e3');
      for (const y of [6.5, 16.5]) {
        t.line(24, y, 7, 40, y, 21, 1.8, 'e2');
        for (const k of [0.3, 0.52, 0.74]) t.line(24 + 16 * k - 0.4, y, 7 + 14 * k - 0.4, 24 + 16 * k + 0.4, y, 7 + 14 * k + 0.4, 2.9, 'eo');
        t.line(39.5, y, 20.5, 41.5, y, 22.3, 2.3, 'e3'); t.set(42, Math.round(y), 23, 'ee'); t.set(42, Math.floor(y), 23, 'ee'); t.set(43, Math.round(y), 24, 'ee');
      }
      t.box(19, 9, 7, 24, 14, 10, 'e5'); t.box(20, 10, 11, 23, 13, 11, 'e3');                                               // breech box
      t.cyl(15.5, cy, 7, 8, 3, 'e3'); t.cyl(15.5, cy, 9, 9, 1.4, 'e5'); t.box(13, 11, 9, 18, 12, 9, 'e5');                    // hand wheel
      return { hull: makeModel(v), tur: makeModel(t, { zb: 12 }), piv: [-2.5, 0, 12], muz: [17, 35] };
    },
    e_gunship() {        // a flying boiler: a fat riveted body, a brass nose with a porthole, three broad blades
      const v = new Vox(50, 30, 21), cy = 14.5;
      for (const y of [8, 21]) { v.box(14, y, 0, 36, y, 0, 'e3'); v.set(37, y, 1, 'e3'); v.set(38, y, 2, 'e3'); v.set(13, y, 1, 'e3'); v.box(19, y, 1, 19, y, 3, 'e5'); v.box(31, y, 1, 31, y, 3, 'e5'); }     // brass runners
      v.rod('x', 13, 35, cy, 9.5, 6.6, 'e1', 3); v.ell(36, cy, 9.5, 6, 6.6, 6.6, 'e3', 3); v.ell(13, cy, 9.5, 3.4, 6.6, 6.6, 'e2', 3);            // the boiler
      for (const bx of [16, 24, 32]) v.rod('x', bx, bx, cy, 9.5, 7, 'e3', 4);
      v.paint((x, y, z, c) => c === PI.e1 && (x === 17 || x === 23 || x === 25 || x === 31) && (y + z) % 3 === 0 && (v.skin(x, y, z) || v.open(x, y, z)), 'e3');
      v.paint((x, y, z, c) => c === PI.e3 && x >= 39 && Math.hypot(y - cy, z - 10) < 2.6, 'cg'); v.paint((x, y, z, c) => c === PI.e3 && x >= 38 && Math.abs(Math.hypot(y - cy, z - 10) - 3.2) < 0.6, 'e5');     // porthole
      v.box(9, 12, 6, 10, 17, 12, 'e5'); v.box(9, 13, 7, 9, 16, 11, 'ee'); v.box(9, 14, 7, 9, 15, 11, 'e5');                                    // firebox at the back
      v.rod('x', 2, 10, cy, 10.5, 1.6, 'e2'); v.box(2, 14, 12, 6, 15, 12, 'e3');                                                               // short tail
      for (let z = 8; z <= 18; z++) v.box(0, 14, z, 4 - Math.floor(Math.abs(z - 13) / 2), 15, z, z % 4 === 0 ? 'e4' : 'e3');                    // brass vane
      v.box(0, 9, 10, 3, 20, 10, 'e2');
      v.cyl(16.5, 10.5, 15, 19, 1.6, 'e2'); v.cyl(16.5, 10.5, 18, 18, 2, 'e3'); v.cyl(16.5, 10.5, 20, 20, 1.3, 'soot');                          // smokestack
      for (const y of [4, 23]) { v.box(20, y, 5, 31, y + 2, 8, 'e2'); v.box(20, y, 8, 31, y + 2, 8, 'e5'); v.box(32, y, 6, 32, y + 2, 7, 'ee'); v.box(26, y, 5, 26, y + 2, 8, 'e3'); }     // rocket boxes
      v.box(24, 7, 8, 28, 22, 8, 'e5');
      v.cyl(26.5, cy, 16, 18, 1.6, 'e5'); v.cyl(26.5, cy, 17, 17, 2.4, 'e3');                                                                   // mast
      v.box(40, 13, 4, 44, 16, 5, 'e5'); v.set(45, 14, 5, 'ee'); v.set(45, 15, 5, 'ee');                                                        // chin nozzle
      const t = new Vox(50, 50, 3), c = 24.5;
      t.cyl(c, c, 0, 1, 2.8, 'e3'); t.cyl(c, c, 2, 2, 1.6, 'e4');
      for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + 0.3; for (let q = 2; q <= 24; q++) { const hw = q < 6 ? 0.8 : 1.3 + (q - 6) * 0.05; for (let s = -2; s <= 2; s++) { if (Math.abs(s) > hw) continue; const x = Math.round(c + Math.cos(a) * q - Math.sin(a) * s), y = Math.round(c + Math.sin(a) * q + Math.cos(a) * s); t.set(x, y, 1, q >= 22 ? 'e4' : q < 6 ? 'e5' : s === 0 ? 'e3' : 'e2'); } } }
      return { hull: makeModel(v), rot: makeModel(t, { zb: 19 }), rpiv: [2, 0, 19], spin: 10, muz: [10, 6], muzs: [[9, -9.5, 6], [9, 9.5, 6]], smoke: [[16.5, 10.5, 21]] };
    },
    e_fighter() {        // a stubby biplane: brass cowl, wooden propeller, struts and a pilot in the open
      const v = new Vox(48, 40, 16), cy = 19.5;
      v.rod('x', 6, 36, cy, 5.5, 3.3, 'e1', 2); v.ell(8, cy, 5.5, 5, 2.6, 2.8, 'e2', 2);                             // fuselage
      v.paint((x, y, z, c) => c === PI.e1 && (x === 14 || x === 30) && (v.skin(x, y, z) || v.open(x, y, z)), 'e3');
      v.rod('x', 37, 40, cy, 5.5, 3.7, 'e3', 1); v.rod('x', 41, 41, cy, 5.5, 2, 'e5');                                 // cowl
      v.box(42, 19, 5, 43, 20, 6, 'e3'); for (let i = -5; i <= 5; i++) { v.set(43, Math.round(cy + i * 0.9), Math.round(5.5 + i * 0.45), 'woodL'); v.set(43, Math.round(cy - i * 0.45), Math.round(5.5 + i * 0.9), 'woodL'); }     // propeller
      v.box(24, 2, 3, 32, 37, 3, 'e2'); v.box(24, 2, 3, 24, 37, 3, 'e5'); v.box(26, 2, 3, 30, 4, 3, 'e3'); v.box(26, 35, 3, 30, 37, 3, 'e3');     // lower wing
      v.box(26, 1, 12, 35, 38, 12, 'e1'); v.box(35, 1, 12, 35, 38, 12, 'e3'); v.box(29, 1, 12, 31, 38, 12, 'e4'); v.box(26, 17, 12, 35, 22, 12, 'e2');      // upper wing with a pale stripe
      v.paint((x, y, z, c) => z === 12 && c === PI.e4 && Math.abs(y - cy) < 4, 'e2');
      for (const y of [7, 32]) for (const x of [27, 32]) v.box(x, y, 4, x, y, 11, 'woodD');                           // struts
      for (const y of [17, 22]) v.box(30, y, 9, 30, y, 11, 'woodD');
      v.box(20, 18, 8, 23, 21, 8, 0); v.box(20, 18, 7, 23, 21, 7, 'e5'); v.box(21, 18, 8, 22, 21, 10, 'skin'); v.box(21, 18, 8, 21, 21, 10, 'hair'); v.box(20, 17, 11, 23, 22, 11, 'e3'); v.box(21, 18, 12, 22, 21, 12, 'e4'); v.box(23, 18, 9, 23, 21, 9, 'eo');     // the pilot
      v.box(24, 18, 9, 24, 21, 10, 'cg');
      v.box(2, 13, 6, 7, 26, 6, 'e2'); v.box(2, 13, 6, 2, 26, 6, 'e3');                                                // tailplane
      for (let z = 7; z <= 12; z++) v.box(1, 19, z, 6 - Math.floor((z - 7) * 0.7), 20, z, z >= 11 ? 'e4' : 'e3');      // rudder
      for (const y of [16, 23]) { v.box(31, y, 8, 36, y, 8, 'e5'); v.set(30, y, 8, 'soot'); v.set(29, y, 9, 'ee'); }   // exhaust stacks
      v.box(33, 17, 9, 37, 17, 9, 'gun'); v.box(33, 22, 9, 37, 22, 9, 'gun');                                          // cowl guns
      v.box(26, 14, 0, 28, 15, 2, 'tyre'); v.box(26, 24, 0, 28, 25, 2, 'tyre'); v.box(27, 14, 2, 27, 15, 3, 'e5'); v.box(27, 24, 2, 27, 25, 3, 'e5');       // wheels
      return { hull: makeModel(v), muz: [14, 9], muzs: [[14, -2.5, 9], [14, 2.5, 9]] };
    },

    /* ---------- buildings. Only the top and the two faces along y are ever seen (they are set down facing east or
       west), so doors and windows go on both of those. 'ro', 'ro2' and 'tr' take the owner's colours ---------- */
    town() {
      const v = new Vox(48, 48, 32);
      const windows = (xs, ys, z0, z1) => { for (const x of xs) for (const y of ys) { v.box(x - 1, y, z0 - 1, x + 2, y, z1 + 1, 'woodD'); v.box(x, y, z0, x + 1, y, z1, 'win'); } };
      // a half-timbered house under a tiled gable
      v.box(4, 5, 0, 22, 18, 9, 'w1'); v.box(4, 5, 0, 22, 18, 1, 'cn');
      for (const y of [5, 18]) { for (const x of [4, 10, 16, 22]) v.box(x, y, 2, x, y, 9, 'woodD'); v.box(4, y, 9, 22, y, 9, 'woodD'); v.box(4, y, 5, 22, y, 5, 'woodD'); }
      windows([6, 18], [5, 18], 6, 7); windows([12], [5], 6, 7);
      v.box(12, 18, 2, 14, 18, 7, 'woodD'); v.box(12, 18, 2, 13, 18, 6, 'dr'); v.set(14, 18, 4, 'e3'); v.box(11, 19, 0, 15, 19, 0, 'cn');
      v.gable(3, 4, 10, 23, 19, 8, 'x', 'ro', 'ro2'); v.box(3, 11, 18, 23, 12, 18, 'tr');
      v.box(7, 8, 10, 9, 10, 21, 'b1'); v.box(7, 8, 14, 9, 10, 14, 'b2'); v.box(6, 7, 22, 10, 11, 22, 'cnD'); v.box(8, 9, 23, 8, 9, 24, 'soot');
      v.box(15, 16, 13, 18, 19, 16, 'w1'); v.box(16, 19, 14, 17, 19, 15, 'win'); v.gable(14, 15, 17, 19, 19, 2, 'y', 'ro', 'ro2');          // dormer
      // a tall house with a hipped roof
      v.box(28, 8, 0, 41, 21, 16, 'w2'); v.box(28, 8, 0, 41, 21, 1, 'cn'); v.box(28, 8, 8, 41, 21, 8, 'tr');
      for (const [x, y] of [[28, 8], [41, 8], [28, 21], [41, 21]]) for (let z = 2; z <= 16; z += 2) v.set(x, y, z, 'cn');
      windows([30, 37], [8, 21], 4, 6); windows([30, 37], [8, 21], 11, 13); windows([34], [8], 11, 13);
      v.box(33, 21, 2, 36, 21, 6, 'woodD'); v.box(34, 21, 2, 35, 21, 5, 'dr'); v.box(33, 22, 0, 36, 22, 0, 'cn');
      for (let i = 0; i < 7; i++) v.box(27 + i, 7 + i, 17 + i, 42 - i, 22 - i, 17 + i, i % 3 === 2 ? 'ro2' : 'ro');
      v.box(34, 14, 24, 35, 15, 25, 'tr'); v.box(27, 7, 17, 42, 22, 17, 'tr'); v.box(28, 8, 17, 41, 21, 17, 'ro');
      v.box(38, 11, 18, 39, 12, 24, 'b1'); v.box(38, 11, 25, 39, 12, 25, 'soot');
      // a low shop with a striped awning
      v.box(5, 29, 0, 25, 41, 7, 'w3'); v.box(5, 29, 0, 25, 41, 0, 'cn');
      v.box(4, 28, 8, 26, 42, 8, 'tr'); v.box(6, 30, 8, 24, 40, 8, 'ro'); v.box(4, 28, 9, 26, 28, 9, 'tr'); v.box(4, 42, 9, 26, 42, 9, 'tr'); v.box(4, 28, 9, 4, 42, 9, 'tr'); v.box(26, 28, 9, 26, 42, 9, 'tr');
      v.box(9, 33, 9, 13, 36, 9, 'gl'); v.cyl(20.5, 35.5, 9, 10, 1.4, 'steel'); v.box(17, 31, 9, 18, 32, 10, 'wood');
      v.box(7, 41, 2, 13, 41, 5, 'win'); v.box(10, 41, 2, 10, 41, 5, 'woodD'); v.box(16, 41, 1, 18, 41, 5, 'dr'); v.box(21, 41, 3, 23, 41, 5, 'win');
      windows([8, 14, 20], [29], 3, 5);
      for (let x = 6; x <= 24; x++) { v.set(x, 42, 7, x % 4 < 2 ? 'tr' : 'w3'); v.set(x, 43, 7, x % 4 < 2 ? 'tr' : 'w3'); v.set(x, 44, 6, x % 4 < 2 ? 'tr' : 'w3'); }
      // the square: a tree, a lamp, a well, a low wall
      v.cone(37.5, 35.5, 0, 6, 1.6, 1, 'trunk'); v.ell(37.5, 35.5, 11, 5.6, 5.6, 5, 'l1'); v.ell(35.5, 37, 9, 3.4, 3.4, 2.6, 'l1');
      v.paint((x, y, z, c) => c === PI.l1 && z < 10, 'l2'); v.paint((x, y, z, c) => c === PI.l1 && hash2(x * 5 + z, y * 3 + z * 7) < 0.25, 'l3');
      v.box(29, 44, 0, 29, 44, 8, 'gun'); v.box(28, 44, 9, 30, 44, 9, 'gun'); v.set(29, 44, 10, 'win'); v.set(28, 44, 10, 'win'); v.set(30, 44, 10, 'win');
      v.cyl(31.5, 29.5, 0, 2, 2.6, 'cn'); v.cyl(31.5, 29.5, 2, 2, 1.5, 'gl'); v.box(29, 29, 3, 29, 30, 6, 'woodD'); v.box(34, 29, 3, 34, 30, 6, 'woodD'); v.box(29, 29, 7, 34, 30, 7, 'ro');
      for (let x = 32; x <= 45; x++) if (x % 5 !== 0) v.box(x, 45, 0, x, 45, x % 5 === 1 || x % 5 === 4 ? 2 : 1, 'cn');
      return { hull: makeModel(v, { solo: 1 }), pole: [34.5, 14.5, 26] };
    },
    factory() {
      const v = new Vox(48, 48, 42);
      v.box(3, 6, 0, 34, 40, 13, 'b1'); v.box(3, 6, 0, 34, 40, 1, 'b2');
      v.paint((x, y, z, c) => c === PI.b1 && z % 3 === 0 && (y === 6 || y === 40), 'b2');                              // brick courses
      v.paint((x, y, z, c) => c === PI.b1 && (y === 6 || y === 40) && hash2(x * 3 + z, z * 7 + y) < 0.12, 'b3');
      for (const y of [6, 40]) {
        for (const x of [3, 13, 25, 34]) v.box(x, y, 0, x, y, 13, 'b2');                                               // pilasters
        for (const x of [6, 9, 28, 31]) { v.box(x, y, 4, x + 1, y, 10, 'win'); v.box(x, y, 7, x + 1, y, 7, 'dr'); v.box(x - 1, y, 11, x + 2, y, 11, 'cn'); }
        v.box(15, y, 1, 23, y, 10, 'tr'); v.box(16, y, 1, 22, y, 9, 'dr'); v.box(16, y, 3, 22, y, 3, 'drL'); v.box(16, y, 6, 22, y, 6, 'drL');   // the big door
        for (let x = 15; x <= 23; x++) v.set(x, y, 11, x % 2 ? 'hz' : 'soot');
        v.box(3, y, 13, 34, y, 13, 'cn');
      }
      for (let b = 0; b < 4; b++) {      // saw-tooth roof with a strip of glazing along each ridge
        const x0 = 3 + b * 8;
        v.wedge(x0, 6, 14, x0 + 7, 40, 18, '+x', 'ro');
        v.paint((x, y, z) => x === x0 + 4 && z >= 14 && v.open(x, y, z), 'ro2');
        v.paint((x, y, z) => (x === x0 || x === x0 + 1) && z >= 17 && y > 7 && y < 39 && v.open(x, y, z), 'win');
        v.paint((x, y, z, c) => c === PI.win && z >= 17 && y % 5 === 3, 'tr');
      }
      v.cyl(9.5, 23.5, 16, 20, 1.3, 'steel'); v.cyl(9.5, 23.5, 21, 21, 1.9, 'steelL'); v.cyl(25.5, 15.5, 16, 19, 1.3, 'steel'); v.cyl(25.5, 15.5, 20, 20, 1.9, 'steelL');
      v.box(36, 18, 0, 45, 30, 8, 'b2'); v.box(35, 17, 9, 46, 31, 9, 'cn'); v.box(37, 19, 9, 44, 29, 9, 'ro'); v.box(38, 30, 3, 40, 30, 6, 'win'); v.box(42, 30, 1, 44, 30, 5, 'dr'); v.box(38, 18, 3, 43, 18, 6, 'win');   // boiler house
      v.cone(40.5, 11.5, 0, 36, 3.8, 2.5, 'b1'); v.paint((x, y, z, c) => c === PI.b1 && x > 34 && y < 17 && z % 4 === 0, 'b2');                                                // the stack
      v.cyl(40.5, 11.5, 22, 22, 3.6, 'tr'); v.cyl(40.5, 11.5, 30, 30, 3.2, 'tr'); v.cyl(40.5, 11.5, 37, 38, 3.1, 'cnD'); v.cyl(40.5, 11.5, 38, 38, 1.9, 'soot');
      v.rod('x', 34, 39, 20.5, 11.5, 1.1, 'steel'); v.box(40, 15, 10, 41, 20, 11, 'steel');
      v.cyl(40.5, 38.5, 0, 12, 4.6, 'steel'); v.cyl(40.5, 38.5, 6, 6, 4.9, 'tr'); v.ell(40.5, 38.5, 13, 4.6, 4.6, 2.2, 'steelL'); v.box(40, 43, 0, 40, 43, 12, 'gun'); v.cyl(40.5, 38.5, 15, 15, 1, 'gun');   // tank
      v.box(26, 42, 0, 30, 45, 3, 'wood'); v.box(26, 42, 4, 30, 45, 4, 'woodL'); v.box(28, 42, 0, 28, 45, 4, 'woodD'); v.box(27, 43, 5, 29, 45, 7, 'wood'); v.box(27, 43, 8, 29, 45, 8, 'woodL');
      v.cyl(33.5, 43.5, 0, 4, 1.6, 'tr'); v.cyl(33.5, 43.5, 5, 5, 1.6, 'steelL'); v.cyl(8.5, 43.5, 0, 4, 1.6, 'steel'); v.cyl(8.5, 43.5, 5, 5, 1.6, 'steelL'); v.cyl(5.5, 43.5, 0, 4, 1.6, 'tr'); v.cyl(5.5, 43.5, 5, 5, 1.6, 'steelL');
      return { hull: makeModel(v, { solo: 1 }), pole: [3.5, 38.5, 19], smoke: [[40.5, 11.5, 40]] };
    },
    hq0() {       // Cobalt command tower: a concrete bastion, stepped plate, a glass band, dish and mast
      const v = new Vox(48, 48, 58), c = 23.5;
      v.oct(c, c, 0, 1, 22, 'cnD'); v.oct(c, c, 2, 7, 21, 'cn');
      v.paint((x, y, z, cc) => cc === PI.cn && z === 4 && v.skin(x, y, z), 'cnD');
      for (const [x, y] of [[3, 3], [39, 3], [3, 39], [39, 39]]) { v.box(x, y, 0, x + 5, y + 5, 10, 'cnD'); v.box(x, y, 11, x + 5, y + 5, 11, 'cnL'); v.box(x + 2, y + 2, 12, x + 3, y + 3, 12, 'ce'); }
      for (const y of [2, 45]) { v.box(19, y, 1, 28, y, 7, 'c3'); v.box(20, y, 1, 27, y, 6, 'dr'); v.box(23, y, 1, 24, y, 6, 'drL'); v.set(18, y, 6, 'ce'); v.set(29, y, 6, 'ce'); }
      v.oct(c, c, 8, 9, 21.5, 'c2'); v.oct(c, c, 10, 10, 20, 'cnL');
      v.oct(c, c, 11, 24, 15, 'c1');
      v.paint((x, y, z) => z >= 11 && z <= 24 && v.skin(x, y, z) && (Math.round(Math.atan2(y - c, x - c) * 6.4) % 3 === 0), 'c2');   // plate seams
      v.paint((x, y, z) => z >= 17 && z <= 20 && v.skin(x, y, z), 'cg'); v.paint((x, y, z) => (z === 16 || z === 21) && v.skin(x, y, z), 'c3');
      v.paint((x, y, z, cc) => cc === PI.cg && (x + y) % 6 === 0, 'c5');
      v.oct(c, c, 25, 25, 16.5, 'c3'); v.oct(c, c, 25, 25, 14.5, 'c2');
      for (const a of [0.4, 2, 3.5, 5.1]) { const x = Math.round(c + Math.cos(a) * 14.5), y = Math.round(c + Math.sin(a) * 14.5); v.box(x, y, 26, x + 1, y + 1, 27, 'c4'); v.set(x + (Math.cos(a) > 0 ? 1 : 0), y + (Math.sin(a) > 0 ? 1 : 0), 28, 'ce'); }
      v.oct(c, c, 26, 37, 10, 'c2'); v.oct(c, c, 30, 30, 10.4, 'c1');
      v.paint((x, y, z) => (z === 33 || z === 34) && v.skin(x, y, z) && (Math.abs(x - c) < 3 || Math.abs(y - c) < 3), 'ce');
      v.oct(c, c, 38, 38, 12, 'c3'); v.oct(c, c, 38, 38, 10, 'c5'); v.oct(c, c, 39, 41, 6, 'c1'); v.oct(c, c, 42, 42, 6.5, 'c4');
      v.box(23, 23, 43, 24, 24, 53, 'steel'); v.box(21, 23, 48, 26, 23, 48, 'steel'); v.box(23, 21, 51, 23, 26, 51, 'steel'); v.box(23, 23, 54, 24, 24, 55, 'ce');     // mast
      v.box(32, 15, 26, 33, 16, 31, 'steel'); v.ell(32.5, 15.5, 33.4, 5.2, 5.2, 1.8, 'c4'); v.ell(32.5, 15.5, 34.2, 3.8, 3.8, 1.2, 'c3'); v.box(32, 15, 35, 33, 16, 36, 'ce');   // dish
      return { hull: makeModel(v, { solo: 1 }), pole: [12.5, 34.5, 27] };
    },
    hq1() {       // Ember furnace keep: a banded drum, a brass dome and three stacks
      const v = new Vox(48, 48, 58), c = 23.5;
      v.cyl(c, c, 0, 1, 21.5, 'e5'); v.cyl(c, c, 2, 18, 19.5, 'e1');
      for (const z of [6, 13, 18]) v.cyl(c, c, z, z, 20, 'e3');
      v.paint((x, y, z, cc) => cc === PI.e1 && (z === 5 || z === 7 || z === 12 || z === 14) && (x + y) % 2 === 0 && v.skin(x, y, z), 'e3');
      v.paint((x, y, z, cc) => cc === PI.e1 && v.skin(x, y, z) && (Math.round(Math.atan2(y - c, x - c) * 5.1) % 4 === 0), 'e2');
      for (const y of [3, 4, 43, 44]) { v.box(18, y, 1, 29, y, 10, 'e5'); v.box(19, y, 2, 28, y, 9, 'ee'); for (const x of [21, 24, 27]) v.box(x, y, 2, x, y, 9, 'e5'); v.box(19, y, 5, 28, y, 5, 'e5'); }
      for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + 0.4, x = c + Math.cos(a) * 20.6, y = c + Math.sin(a) * 20.6; v.cyl(x, y, 0, 15, 1.5, 'e2'); v.cyl(x, y, 16, 16, 1.9, 'e3'); }
      v.cyl(c, c, 19, 30, 14, 'e2'); v.cyl(c, c, 30, 30, 14.6, 'e3'); v.cyl(c, c, 20, 20, 14.6, 'e3');
      v.paint((x, y, z) => z >= 24 && z <= 26 && v.skin(x, y, z) && (Math.round(Math.atan2(y - c, x - c) * 3.8) % 2 === 0), 'ee');     // furnace slits
      v.ell(c, c, 31, 12.6, 12.6, 10, 'e3', 31);
      v.paint((x, y, z, cc) => cc === PI.e3 && z > 31 && (Math.abs(x - c) < 1 || Math.abs(y - c) < 1 || Math.abs(Math.abs(x - c) - Math.abs(y - c)) < 1) && (v.open(x, y, z) || v.skin(x, y, z)), 'e4');
      v.cyl(c, c, 41, 43, 2, 'e2'); v.cyl(c, c, 44, 45, 1.6, 'ee'); v.cyl(c, c, 46, 46, 2.2, 'e3');
      for (const [x, y, hgt] of [[8.5, 8.5, 51], [8.5, 38.5, 44], [38.5, 8.5, 37]]) {
        v.cone(x, y, 4, hgt, 3.6, 2.5, 'e2'); v.cyl(x, y, hgt - 10, hgt - 10, 3.4, 'e3'); v.cyl(x, y, hgt - 20, hgt - 20, 3.7, 'e3'); v.cyl(x, y, hgt + 1, hgt + 1, 3.1, 'e5'); v.cyl(x, y, hgt + 2, hgt + 2, 2, 'soot');
      }
      v.box(34, 34, 19, 42, 42, 21, 'e2'); v.box(35, 35, 22, 41, 41, 22, 'e5'); v.box(37, 37, 22, 39, 39, 22, 'ee');
      return { hull: makeModel(v, { solo: 1 }), pole: [38.5, 38.5, 23], smoke: [[8.5, 8.5, 54], [8.5, 38.5, 47]] };
    },
    depot() {     // a supply yard: a barrel-roofed store, crates under tarpaulin, drums and a hoist
      const v = new Vox(48, 48, 24);
      v.box(5, 7, 0, 30, 24, 8, 'wood'); v.box(5, 7, 0, 30, 24, 0, 'cn');
      v.paint((x, y, z, c) => c === PI.wood && x % 3 === 2 && (y === 7 || y === 24), 'woodD');
      for (const y of [7, 24]) { v.box(13, y, 1, 22, y, 7, 'tr'); v.box(14, y, 1, 21, y, 6, 'dr'); v.box(17, y, 1, 18, y, 6, 'drL'); v.box(7, y, 4, 9, y, 6, 'win'); v.box(26, y, 4, 28, y, 6, 'win'); }
      v.rod('x', 4, 31, 15.5, 8, 10, 'ro', 9); v.paint((x, y, z, c) => c === PI.ro && x % 4 === 0, 'ro2'); v.paint((x, y, z, c) => (c === PI.ro || c === PI.ro2) && (x === 4 || x === 31), 'tr');
      v.box(34, 8, 0, 43, 18, 5, 'tarp'); v.box(35, 9, 6, 42, 17, 6, 'tarp'); v.paint((x, y, z, c) => c === PI.tarp && (x === 38 || y === 13) && (v.open(x, y, z) || v.skin(x, y, z)), 'tarpD');
      v.box(33, 7, 0, 44, 7, 1, 'rope'); v.box(33, 19, 0, 44, 19, 1, 'rope');
      v.box(34, 22, 0, 39, 27, 4, 'wood'); v.box(34, 22, 5, 39, 27, 5, 'woodL'); v.box(34, 24, 5, 39, 25, 5, 'woodD'); v.box(41, 23, 0, 44, 26, 3, 'wood'); v.box(41, 23, 4, 44, 26, 4, 'woodL');
      for (const [x, y, k] of [[36.5, 33.5, 'tr'], [41.5, 34.5, 'steel'], [38.5, 38.5, 'tr'], [43.5, 39.5, 'tr']]) { v.cyl(x, y, 0, 5, 2.1, k); v.cyl(x, y, 3, 3, 2.3, 'cnD'); v.cyl(x, y, 6, 6, 2.1, 'steelL'); v.cyl(x, y, 6, 6, 1, 'cnD'); }
      v.box(9, 35, 0, 10, 36, 15, 'steel'); v.line(9.5, 35.5, 15, 22, 35.5, 13, 0.8, 'steel'); v.line(9.5, 35.5, 9, 16, 35.5, 14, 0.5, 'gun'); v.box(22, 35, 8, 22, 35, 12, 'rope'); v.box(21, 34, 5, 23, 36, 7, 'wood');   // the hoist
      v.ell(12.5, 42.5, 1, 5.5, 3.6, 2.6, 'sb1'); v.paint((x, y, z, c) => c === PI.sb1 && y > 36 && (x + z * 2) % 4 === 0, 'sb2');
      v.ell(22.5, 42.5, 0.5, 4.5, 3, 2.2, 'sb1');
      for (let x = 4; x <= 44; x += 8) v.box(x, 46, 0, x, 46, 4, 'woodD'); v.box(4, 46, 3, 44, 46, 3, 'wood'); v.box(20, 46, 3, 28, 46, 3, 0);
      return { hull: makeModel(v, { solo: 1 }), pole: [44.5, 4.5, 2] };
    },
    barracks() {  // a long low bunkhouse, a bell tent, a sandbagged yard with a flagpole and a rifle rack
      const v = new Vox(48, 48, 22);
      v.box(3, 7, 0, 35, 23, 7, 'w2'); v.box(3, 7, 0, 35, 23, 0, 'cn');
      v.paint((x, y, z, c) => c === PI.w2 && z % 2 === 1 && (y === 7 || y === 23), 'w1');                               // weatherboards
      for (const y of [7, 23]) {
        for (const x of [6, 12, 24, 30]) { v.box(x - 1, y, 2, x + 3, y, 6, 'woodD'); v.box(x, y, 3, x + 2, y, 5, 'win'); v.set(x + 1, y, 4, 'woodD'); }
        v.box(16, y, 1, 21, y, 7, 'tr'); v.box(17, y, 1, 20, y, 6, 'dr'); v.set(20, y, 3, 'e3');
        for (const x of [3, 35]) v.box(x, y, 0, x, y, 7, 'woodD');
      }
      v.box(16, 24, 0, 21, 25, 0, 'cn');
      v.gable(2, 6, 8, 36, 24, 5, 'x', 'ro', 'ro2'); v.box(2, 15, 13, 36, 15, 13, 'tr'); v.box(2, 6, 8, 2, 24, 8, 'tr'); v.box(36, 6, 8, 36, 24, 8, 'tr');
      v.box(28, 10, 9, 30, 12, 15, 'b1'); v.box(28, 10, 12, 30, 12, 12, 'b2'); v.box(27, 9, 16, 31, 13, 16, 'cnD'); v.box(29, 11, 17, 29, 11, 17, 'soot');     // stove chimney
      v.cone(41.5, 14.5, 0, 9, 5.6, 0.8, 'tarp'); v.paint((x, y, z, c) => c === PI.tarp && (Math.round(Math.atan2(y - 14.5, x - 41.5) * 2.6) & 1) === 0, 'tarpD'); v.box(41, 14, 10, 42, 15, 11, 'woodD'); v.box(40, 19, 0, 43, 20, 4, 'dr');     // bell tent
      for (let x = 3; x <= 45; x += 5) {      // the sandbag wall across the front, with a gate
        if (x >= 17 && x <= 26) continue;
        v.ell(x + 2, 43, 0.8, 2.9, 2.2, 1.5, 'sb1'); v.ell(x + 4.5, 43, 2.6, 2.6, 2, 1.3, x % 2 ? 'sb2' : 'sb1');
      }
      v.paint((x, y, z, c) => c === PI.sb1 && y > 40 && (x + z) % 5 === 0, 'sb2');
      for (const x of [15, 28]) { v.box(x, 43, 0, x, 43, 7, 'woodD'); v.set(x, 43, 8, 'tr'); }                          // gate posts
      v.cyl(40.5, 33.5, 0, 1, 2.2, 'cn'); v.cyl(40.5, 33.5, 2, 2, 1.2, 'cnD');                                           // flagpole footing
      v.box(6, 31, 0, 6, 31, 6, 'woodD'); v.box(14, 31, 0, 14, 31, 6, 'woodD'); v.box(6, 31, 6, 14, 31, 6, 'wood');       // rifle rack
      for (const x of [8, 10, 12]) v.line(x, 32, 0, x, 31, 8, 0.4, 'gun');
      v.box(21, 30, 0, 26, 34, 3, 'wood'); v.box(21, 30, 4, 26, 34, 4, 'woodL'); v.box(21, 32, 4, 26, 32, 4, 'woodD'); v.box(27, 31, 0, 30, 34, 1, 'tarp');     // crates and a bedroll
      v.cyl(33.5, 37.5, 0, 6, 0.6, 'woodD'); v.cyl(33.5, 37.5, 7, 9, 3, 'w3'); v.cyl(33.5, 37.5, 8, 8, 2, 'roE'); v.cyl(33.5, 37.5, 8, 8, 0.9, 'w3');          // practice target
      return { hull: makeModel(v, { solo: 1 }), pole: [40.5, 33.5, 3], smoke: [[29, 11, 18]] };
    },
    airfield() {  // a hangar and a watch hut at the back of the strip, a windsock and fuel at the side
      const v = new Vox(48, 48, 24);
      v.box(2, 3, 0, 27, 19, 5, 'cn'); v.box(2, 3, 0, 27, 19, 0, 'cnD');
      v.rod('x', 2, 27, 11, 5, 9.2, 'ro', 6); v.paint((x, y, z, c) => c === PI.ro && x % 5 === 2, 'ro2'); v.paint((x, y, z, c) => (c === PI.ro || c === PI.ro2) && (x === 2 || x === 27), 'tr');     // barrel roof
      for (const y of [3, 19]) { v.box(7, y, 1, 22, y, 5, 'dr'); for (const x of [10, 14, 18]) v.box(x, y, 1, x, y, 5, 'drL'); v.box(6, y, 6, 23, y, 6, 'tr'); for (let x = 6; x <= 23; x++) if (x % 2) v.set(x, y, 5, 'hz'); }
      v.box(12, 10, 14, 17, 12, 14, 'gl');                                                                               // skylight
      v.box(32, 4, 0, 41, 12, 9, 'w3'); v.box(32, 4, 0, 41, 12, 0, 'cn'); v.box(31, 3, 10, 42, 13, 10, 'tr');            // watch hut
      v.box(32, 4, 11, 41, 12, 13, 'gl'); for (const [x, y] of [[32, 4], [41, 4], [32, 12], [41, 12], [36, 4], [37, 12], [36, 12], [37, 4]]) v.box(x, y, 11, x, y, 13, 'gun');
      v.box(31, 3, 14, 42, 13, 14, 'ro'); v.box(33, 5, 15, 40, 11, 15, 'ro2');
      v.box(36, 8, 16, 37, 9, 19, 'steel'); v.box(36, 8, 20, 37, 9, 21, 'win'); v.set(36, 8, 22, 'steelL');             // beacon
      v.box(35, 12, 1, 37, 12, 6, 'dr'); v.box(39, 12, 4, 40, 12, 6, 'win'); v.box(33, 4, 4, 35, 4, 6, 'win');
      v.box(44, 40, 0, 44, 40, 15, 'steelL'); v.cyl(44, 40, 0, 0, 1.6, 'cn');                                            // windsock
      for (let i = 0; i < 9; i++) { const r = 2 - i * 0.16; v.rod('x', 43 - i, 43 - i, 40, 13.6 - i * 0.22, r, Math.floor(i / 2) % 2 ? 'w3' : 'eo'); }
      for (const [x, y, k] of [[33.5, 18.5, 'tr'], [37.5, 19.5, 'steel'], [35.5, 22.5, 'tr']]) { v.cyl(x, y, 0, 5, 2, k); v.cyl(x, y, 3, 3, 2.2, 'cnD'); v.cyl(x, y, 6, 6, 2, 'steelL'); }     // fuel drums
      v.rod('x', 39, 45, 26.5, 3.5, 2.6, 'steel', 1); v.box(40, 25, 0, 41, 28, 1, 'tyre'); v.box(44, 25, 0, 45, 28, 1, 'tyre'); v.box(39, 26, 6, 45, 27, 6, 'hz');      // bowser
      for (const x of [3, 14, 25, 36]) { v.set(x, 45, 0, 'win'); v.set(x, 28, 0, 'win'); }                               // strip lamps
      return { hull: makeModel(v, { solo: 1 }), pole: [3.5, 20.5, 4] };
    },
    bridge() {
      const v = new Vox(56, 36, 10);
      for (const x of [9, 10, 11, 12, 43, 44, 45, 46]) { v.box(x, 3, 0, x, 32, 2, 'r2'); v.box(x, 1, 0, x, 2, 1, 'r1'); v.box(x, 33, 0, x, 34, 1, 'r1'); }     // stone piers
      v.box(0, 3, 2, 55, 4, 3, 'woodD'); v.box(0, 31, 2, 55, 32, 3, 'woodD'); v.box(0, 17, 2, 55, 18, 2, 'woodD');                                           // beams
      for (let x = 0; x < 56; x++) { const p = Math.floor(x / 4), k = hash2(p, 7); for (let y = 3; y <= 32; y++) v.set(x, y, 4, x % 4 === 3 ? 'woodD' : k < 0.3 ? 'woodL' : 'wood'); }   // planks
      v.paint((x, y, z, c) => z === 4 && c !== PI.woodD && (y === 6 || y === 29) && x % 4 === 1, 'gun');                                                    // nail heads
      v.paint((x, y, z, c) => z === 4 && c !== PI.woodD && hash2(x * 3, y * 5) < 0.04, 'woodD');
      for (const y of [3, 32]) { v.box(0, y, 5, 55, y, 5, 'woodD'); for (let x = 1; x < 56; x += 9) { v.box(x, y, 5, x + 1, y, 9, 'wood'); v.set(x, y, 9, 'woodL'); v.set(x + 1, y, 9, 'woodL'); } v.box(0, y, 8, 55, y, 8, 'woodL'); v.box(0, y, 6, 55, y, 6, 'rope'); }
      return { hull: makeModel(v, { solo: 1 }) };
    }
  };
  /* earthworks a unit stands inside: a berm with a sandbag crest, an opening at the back, stakes at the front */
  function buildRedoubt() {
    const v = new Vox(50, 50, 10), c = 24.5;
    for (let y = 0; y < 50; y++) for (let x = 0; x < 50; x++) {
      const dx = (x - c) / 24, dy = (y - c) / 23.5, q = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      if (q > 1 || q < 0.6) continue;
      if (Math.abs(a + Math.PI / 2) < 0.34) continue;                         // the way in, on the far side
      const wob = (vnoise(x * 0.3, y * 0.3) - 0.5) * 0.06, e = q + wob;
      let hgt = e > 0.84 ? (1 - e) / 0.16 * 5.4 : e > 0.7 ? 5 : (e - 0.6) / 0.1 * 5;
      hgt = clamp(Math.round(hgt), 0, 5);
      for (let z = 0; z < hgt; z++) v.set(x, y, z, z < 1 ? 'dirtD' : (x * 3 + y * 5 + z) % 7 < 2 ? 'dirtD' : 'dirt');
      if (e > 0.68 && e < 0.86 && hgt >= 4) {                                  // two courses of sandbags along the crest
        const seg = Math.floor(a * 9.5 + 40), odd = Math.abs((a * 9.5 + 40) - seg - 0.5) > 0.42;
        v.set(x, y, hgt, odd ? 'sb2' : 'sb1');
        if (e > 0.72 && e < 0.82) { const s2 = a * 9.5 + 40.5, o2 = Math.abs(s2 - Math.floor(s2) - 0.5) > 0.42; v.set(x, y, hgt + 1, o2 ? 'sb2' : 'sb1'); }
      }
    }
    v.paint((x, y, z, cc) => cc === PI.dirt && z >= 1 && hash2(x * 5, y * 7) < 0.1 && v.open(x, y, z), 'g2');
    for (const a of [0.5, 0.9, 1.3, 1.85, 2.25, 2.65]) { const x = c + Math.cos(a) * 24.5, y = c + Math.sin(a) * 24; v.line(x - Math.cos(a) * 4, y - Math.sin(a) * 4, 1, x + Math.cos(a) * 1.5, y + Math.sin(a) * 1.5, 6, 0.6, 'woodD'); }
    return [{ hull: makeModel(v.half(0), { solo: 1 }) }, { hull: makeModel(v.half(1), { solo: 1 }) }];
  }
  /* a building site: scaffold at the back, a low barrier at the front, timber, crates and a spoil heap. 'ro' takes the builder's colour */
  function buildSite() {
    const v = new Vox(50, 50, 26);
    for (const [x, y, hgt] of [[7, 6, 22], [24, 5, 22], [42, 6, 22]]) v.box(x, y, 0, x + 1, y + 1, hgt, 'wood');
    for (const z of [9, 16, 21]) { v.box(7, 6, z, 43, 6, z, 'woodL'); v.box(7, 7, z, 43, 7, z, z === 21 ? 'woodL' : 0); }
    v.box(8, 5, 17, 23, 8, 17, 'woodL'); v.box(9, 5, 10, 14, 8, 10, 'woodL');                                       // planks to stand on
    v.line(9, 6, 0, 23, 6, 9, 0.5, 'woodD'); v.line(26, 6, 9, 41, 6, 0, 0.5, 'woodD'); v.line(9, 6, 16, 23, 6, 9, 0.5, 'woodD');
    v.box(15, 4, 0, 15, 4, 16, 'woodD'); for (let z = 2; z < 16; z += 3) v.box(14, 4, z, 16, 4, z, 'woodD');          // ladder
    v.ell(40, 15, 0, 6.5, 5, 5.2, 'dirt'); v.paint((x, y, z, c) => c === PI.dirt && (x * 3 + y * 5 + z * 7) % 6 < 2, 'dirtD'); v.box(37, 16, 3, 37, 16, 8, 'woodD'); v.box(36, 16, 8, 38, 16, 9, 'steelL');   // spoil heap and a spade
    for (const [x, y] of [[4, 44], [45, 44]]) v.box(x, y, 0, x, y, 6, 'woodD');
    for (let x = 4; x <= 45; x++) { v.set(x, 44, 5, Math.floor(x / 3) % 2 ? 'hz' : 'soot'); v.set(x, 44, 4, Math.floor(x / 3) % 2 ? 'soot' : 'hz'); }
    v.box(20, 44, 4, 30, 44, 5, 0);
    v.box(4, 12, 0, 4, 43, 0, 'rope'); v.box(45, 22, 0, 45, 43, 0, 'rope'); for (const y of [20, 32]) { v.box(4, y, 0, 4, y, 3, 'woodD'); v.box(45, y + 2, 0, 45, y + 2, 3, 'woodD'); }
    v.box(6, 37, 0, 16, 41, 1, 'woodL'); v.box(6, 39, 0, 16, 39, 1, 'woodD'); v.box(7, 38, 2, 15, 40, 2, 'woodL'); v.box(11, 38, 2, 11, 40, 2, 'woodD');               // timber stack
    v.box(34, 36, 0, 39, 41, 4, 'wood'); v.box(34, 36, 5, 39, 41, 5, 'woodL'); v.box(34, 38, 5, 39, 39, 5, 'woodD'); v.box(40, 37, 0, 43, 40, 2, 'wood'); v.box(40, 37, 3, 43, 40, 3, 'woodL');
    v.box(30, 9, 0, 34, 12, 3, 'sb1'); v.box(31, 10, 4, 33, 11, 4, 'sb2');
    return [{ hull: makeModel(v.half(0), { solo: 1 }), pole: [8.5, 12.5, 2] }, { hull: makeModel(v.half(1), { solo: 1 }) }];
  }
  /* trees and ridges come in seeded variants */
  function buildTree(kind, seed) {
    const r = AG.u.rng(seed), v = new Vox(26, 26, 34), c = 12.5;
    if (kind === 3) {      // a conifer: ragged skirts, darker underneath, lit tips
      v.cone(c, c, 0, 9, 1.8, 1.2, 'trunk'); v.set(11, 12, 0, 'trunk'); v.set(14, 13, 0, 'trunk');
      const tiers = [[9.4, 6], [8.2, 11], [6.8, 16], [5.3, 21], [3.6, 26]], ph = r() * 6;
      tiers.forEach(([rad, z0], i) => {
        for (let dz = 0; dz < 6; dz++) {
          const rr = rad * (1 - dz / 6.4);
          for (let y = 0; y < 26; y++) for (let x = 0; x < 26; x++) {
            const a = Math.atan2(y - c, x - c), q = Math.hypot(x - c, y - c), edge = rr * (0.84 + 0.16 * Math.cos(a * (7 - i) + ph + i * 1.7));
            if (q <= edge) v.set(x, y, z0 + dz, dz === 0 ? 'p2' : q > edge - 1.3 ? (hash2(x + z0, y + dz) < 0.5 ? 'p3' : 'p1') : 'p1');
          }
        }
      });
      v.box(12, 12, 31, 13, 13, 32, 'p3'); v.set(12, 12, 33, 'p4');
      v.paint((x, y, z, cc) => cc === PI.p1 && hash2(x * 3 + z, y * 5 - z) < 0.1, 'p3');
      v.paint((x, y, z, cc) => cc === PI.p3 && x + y < 24 && hash2(x * 7 + z, y * 3) < 0.25 && v.open(x, y, z), 'p4');
    } else {
      const A = kind === 0 ? ['l1', 'l2', 'l3', 'l7'] : kind === 1 ? ['l3', 'l1', 'l7', 'l8'] : ['l4', 'l5', 'l6', 'l8'];
      const bark = kind === 1 ? 'birch' : 'trunk';
      v.cone(c, c, 0, 14, 2.3, 1.3, bark); v.set(10, 12, 0, bark); v.set(15, 13, 0, bark); v.set(12, 15, 0, bark); v.set(13, 10, 0, bark);
      v.paint((x, y, z, cc) => cc === PI[bark] && (kind === 1 ? hash2(x + z * 3, y) < 0.22 : x === 12 && z % 3 !== 0), kind === 1 ? 'trunk' : 'trunkL');
      const cx = c + (r() - 0.5) * 2, cy = c + (r() - 0.5) * 2, n = 5 + Math.floor(r() * 3);
      v.ell(cx, cy, 19.5, 7.6, 7.6, 6.2, A[0]);
      for (let i = 0; i < n; i++) { const a = i / n * TAU + r(), d = 4.2 + r() * 2.6, rr = 3.8 + r() * 1.8; v.ell(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 16.5 + r() * 6, rr, rr, rr * 0.82, A[0]); }
      v.ell(cx + (r() - 0.5) * 4, cy + (r() - 0.5) * 4, 25 + r() * 2, 4.6, 4.6, 3.4, A[0]);
      const a0 = PI[A[0]];
      v.carve((x, y, z, cc) => cc === a0 && (v.skin(x, y, z) || v.open(x, y, z)) && hash2(x * 5 + z * 3, y * 7 + z) < 0.1);           // ragged edges
      v.paint((x, y, z, cc) => cc === a0 && (z < 17 || vnoise(x * 0.45 + seed, y * 0.45 + z * 0.4) < 0.36), A[1]);                    // shade under and between the clumps
      v.paint((x, y, z, cc) => cc === a0 && vnoise(x * 0.5 + 9, y * 0.5 + z * 0.45 + seed) > 0.6, A[2]);                               // lit clumps
      v.paint((x, y, z, cc) => cc === PI[A[2]] && v.open(x, y, z) && hash2(x * 3 + z, y * 5) < 0.3, A[3]);                             // leaf glints
      if (kind === 2) v.paint((x, y, z, cc) => cc === PI[A[1]] && hash2(x * 9, y * 5 + z) < 0.08, 'l1');
    }
    return { hull: makeModel(v, { solo: 1 }) };
  }
  function buildRidge(seed) {
    const r = AG.u.rng(seed), v = new Vox(48, 48, 22), c = 23.5, ph = r() * 6, qx = 0.25 + r() * 0.15, qy = 0.25 + r() * 0.15;
    const px = c + (r() - 0.5) * 9, py = c + (r() - 0.5) * 9, p2x = c + (r() - 0.5) * 20, p2y = c + (r() - 0.5) * 20;
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
      const dx = (x - c) / 24, dy = (y - c) / 23.6, e = 1 - (dx * dx + dy * dy) - (vnoise(x * 0.2 + seed, y * 0.2) - 0.5) * 0.25;
      if (e <= 0) continue;
      const peak = Math.max(0, 1 - Math.hypot(x - px, y - py) / 17), peak2 = Math.max(0, 1 - Math.hypot(x - p2x, y - p2y) / 10);
      let hgt = Math.pow(e, 0.55) * 9.5 + peak * 7 + peak2 * 3.5 + Math.sin(x * qx + ph) * 1.2 + Math.cos(y * qy + ph * 2) * 1.2;
      hgt = Math.round(hgt / 2 + vnoise(x * 0.5, y * 0.5 + seed) * 0.9) * 2;           // terraces: the strata step in pairs of slices
      hgt = clamp(hgt + (hash2(x >> 1, y >> 1) < 0.25 ? 1 : 0), 0, 21);
      for (let z = 0; z < hgt; z++) {
        const band = Math.floor((z + vnoise(x * 0.12, y * 0.12 + seed) * 3) / 2) % 3;
        v.set(x, y, z, z === hgt - 1 ? (hgt >= 15 ? 'r5' : hgt >= 11 ? 'r3' : hgt <= 5 ? 'g2' : vnoise(x * 0.3 + seed, y * 0.3) > 0.5 ? 'g1' : 'r1') : band === 0 ? 'r2' : band === 1 ? 'r1' : 'r3');
      }
    }
    v.paint((x, y, z, cc) => (cc === PI.r1 || cc === PI.r3) && !v.open(x, y, z) && hash2(x * 7 + z, y * 3 + z * 5) < 0.07, 'r4');     // cracks in the faces
    v.paint((x, y, z, cc) => cc === PI.g1 && hash2(x * 5, y * 9) < 0.14, 'g3');
    return { hull: makeModel(v, { solo: 1 }) };
  }
  /* a hill: a grassy mound with a flat top eight slices up, where a unit stands. The baker's light gives it a bright
     flank on the left and a dark one on the right; the paint adds a pale brow and an earth bank at the foot */
  function buildHill(seed) {
    const v = new Vox(52, 52, 9), c = 25.5;
    for (let y = 0; y < 52; y++) for (let x = 0; x < 52; x++) {
      const dx = (x - c) / 26, dy = (y - c) / 25.6, e = 1 - Math.hypot(dx, dy) - (vnoise(x * 0.13 + seed, y * 0.13) - 0.5) * 0.14;
      if (e <= 0.02) continue;
      const hgt = clamp(Math.round(e / 0.3 * 8 + (vnoise(x * 0.4, y * 0.4 + seed) - 0.5) * 0.9), 1, 8), n = vnoise(x * 0.22 + seed * 3, y * 0.22);
      for (let z = 0; z < hgt; z++) {
        const top = z === hgt - 1;
        v.set(x, y, z, !top ? (z < 2 ? 'dirtD' : 'dirt') : hgt >= 8 ? (n > 0.62 ? 'g3' : n < 0.36 ? 'g2' : 'g1') : hgt >= 6 ? 'l7' : hgt >= 3 ? 'g1' : 'g2');
      }
    }
    v.paint((x, y, z, cc) => z === 7 && cc !== PI.l7 && hash2(x * 5 + seed, y * 7) < 0.05, 'l7');
    v.paint((x, y, z, cc) => z === 7 && hash2(x * 3, y * 11 + seed) < 0.012, 'l8');
    v.paint((x, y, z, cc) => z < 6 && z > 0 && v.open(x, y, z) && hash2(x * 9 + seed, y * 5) < 0.06, 'dirt');
    return { hull: makeModel(v, { solo: 1 }) };
  }
  /* tall grass: clumps of blades a unit stands in, as a far half and a near half */
  function buildGrass(seed) {
    const r = AG.u.rng(seed), v = new Vox(52, 52, 13), cols = ['l7', 'l3', 'l8', 'l7', 'g3'];
    for (let gy = 0; gy < 6; gy++) for (let gx = 0; gx < 6; gx++) {
      if (r() < 0.12) continue;
      const x = 5 + gx * 8.4 + (gy & 1) * 3 + (r() - 0.5) * 5, y = 4 + gy * 8.6 + (r() - 0.5) * 5, hgt = 6 + Math.floor(r() * 5), col = cols[Math.floor(r() * cols.length)];
      v.cone(x, y, 0, hgt, 2.3, 0.5, col);
      for (let b = 0; b < 3; b++) { const a = r() * TAU, d = 1.5 + r() * 1.5, h2 = hgt - 1 - Math.floor(r() * 3); v.line(x + Math.cos(a) * 0.8, y + Math.sin(a) * 0.8, 0, x + Math.cos(a) * d, y + Math.sin(a) * d, h2, 0.5, cols[Math.floor(r() * cols.length)]); }
      if (r() < 0.3) { v.set(Math.round(x), Math.round(y), hgt + 1, 'l8'); v.set(Math.round(x), Math.round(y), hgt + 2, 'l5'); }      // a seed head
    }
    v.paint((x, y, z) => z <= 1, 'g2'); v.paint((x, y, z, cc) => z === 2 && cc !== PI.l8, 'l1');
    return [{ hull: makeModel(v.half(0), { solo: 1 }) }, { hull: makeModel(v.half(1), { solo: 1 }) }];
  }
  const MODELS = {};
  function model(id) {
    let m = MODELS[id];
    if (!m) {
      if (id.startsWith('tree')) m = buildTree(+id[4], 11 + (+id[5]) * 7 + (+id[4]) * 3);
      else if (id.startsWith('ridge')) m = buildRidge(31 + (+id[5]) * 13);
      else if (id.startsWith('redoubt')) { const p = buildRedoubt(); MODELS.redoubt0 = p[0]; MODELS.redoubt1 = p[1]; m = MODELS[id]; }
      else if (id.startsWith('site')) { const p = buildSite(); MODELS.site0 = p[0]; MODELS.site1 = p[1]; m = MODELS[id]; }
      else if (id.startsWith('hill')) m = buildHill(5 + (+id[4]) * 17);
      else if (id.startsWith('grass')) { const k = id[5], p = buildGrass(41 + (+k) * 23); MODELS['grass' + k + '0'] = p[0]; MODELS['grass' + k + '1'] = p[1]; m = MODELS[id]; }
      else m = BUILD[id]();
      MODELS[id] = m;
      m.top = Math.max(m.hull.tall, m.tur ? m.tur.zb + m.tur.tall : 0, m.rot ? m.rot.zb + m.rot.tall : 0);
    }
    return m;
  }
  const unitModel = (team, type) => model((team ? 'e_' : 'c_') + type);
  const yawFrame = a => (((Math.round(a / TAU * YAWS) % YAWS) + YAWS) % YAWS);
  /* draw one baked frame with its ground centre at (sx, sy) screen px; scale is whole screen px per art px */
  function blit(c, M, V, k, sx, sy, scale) {
    const s = scale || S; frame(M, V, k);
    c.drawImage(FR.c, FR.x, FR.y, M.cw, M.ch, Math.round(sx - (M.ocx + 0.5) * s), Math.round(sy - (M.ocy + 0.5) * s), M.cw * s, M.ch * s);
  }
  function blitShadow(c, M, k, sx, sy, scale) {
    const s = scale || S; shadowFrame(M, k);
    c.drawImage(FR.c, FR.x, FR.y, M.scw, M.sch, Math.round(sx - (M.socx + 0.5) * s), Math.round(sy - (M.socy + 0.5) * s), M.scw * s, M.sch * s);
  }
  let CLOCK = 0;                       // the scene's time, for rotors
  /* a whole unit (hull plus turret, or hull plus a turning rotor) at a heading; ta is the turret's own heading, rec
     its recoil in art px */
  function blitUnit(c, m, V, a, ta, sx, sy, scale, rec) {
    const s = scale || S, k = yawFrame(a);
    blit(c, m.hull, V, k, sx, sy, s);
    if (m.tur) {
      const q = k * TAU / YAWS, ca = Math.cos(q), sa = Math.sin(q), p = m.piv, r = rec || 0;
      blit(c, m.tur, V, yawFrame(ta), sx + (p[0] * ca - p[1] * sa - Math.cos(ta) * r) * s, sy + ((p[0] * sa + p[1] * ca - Math.sin(ta) * r) * SQ - p[2]) * s, s);
    }
    if (m.rot) { const q = k * TAU / YAWS, p = m.rpiv; blit(c, m.rot, V, yawFrame(CLOCK * m.spin), sx + (p[0] * Math.cos(q) - p[1] * Math.sin(q)) * s, sy + ((p[0] * Math.sin(q) + p[1] * Math.cos(q)) * SQ - p[2]) * s, s); }
  }
  /* air: how far above the ground the model flies, in art px; its shadow is thrown that much further along the light */
  function blitUnitShadow(c, m, a, ta, sx, sy, scale, air) {
    const s = scale || S, k = yawFrame(a);
    if (air) { sx += Math.round(air * SHX * 0.5) * s; sy += Math.round(air * SHY * 0.5) * s; }
    blitShadow(c, m.hull, k, sx, sy, s);
    if (m.tur) { const q = k * TAU / YAWS, p = m.piv; blitShadow(c, m.tur, yawFrame(ta), sx + (p[0] * Math.cos(q) - p[1] * Math.sin(q)) * s, sy + (p[0] * Math.sin(q) + p[1] * Math.cos(q)) * SQ * s, s); }
    if (m.rot) { const q = k * TAU / YAWS, p = m.rpiv; blitShadow(c, m.rot, yawFrame(CLOCK * m.spin), sx + (p[0] * Math.cos(q) - p[1] * Math.sin(q)) * s, sy + (p[0] * Math.sin(q) + p[1] * Math.cos(q)) * SQ * s, s); }
  }
  const ALT = { gunship: 24, fighter: 30 };      // how high aircraft fly over the table, in art px
  const isAir = u => UNITS[u.type].mt === 'air';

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
     THE TABLE: ground painted once per map, straight into the fixed camera's squashed art pixels, with props
     placed on it. A tile can be painted again when a structure is raised on it.
     ==================================================================================================== */
  const hx32 = h => { const a = hexv(h); return rgb32(a[0], a[1], a[2]); };
  const mul32 = (c, k) => rgb32((c & 255) * k, ((c >> 8) & 255) * k, ((c >> 16) & 255) * k);
  function chamfer(d, w, h) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let v = d[i]; if (x > 0) v = Math.min(v, d[i - 1] + 1); if (y > 0) { v = Math.min(v, d[i - w] + 1); if (x > 0) v = Math.min(v, d[i - w - 1] + 1.4); if (x < w - 1) v = Math.min(v, d[i - w + 1] + 1.4); } d[i] = v; }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let v = d[i]; if (x < w - 1) v = Math.min(v, d[i + 1] + 1); if (y < h - 1) { v = Math.min(v, d[i + w] + 1); if (x > 0) v = Math.min(v, d[i + w - 1] + 1.4); if (x < w - 1) v = Math.min(v, d[i + w + 1] + 1.4); } d[i] = v; }
  }
  /* ground colours: four-tone ramps that shift hue as they darken; the painters below only ever pick from these */
  let GC = null;
  function groundInks() {
    if (GC) return GC;
    const R = a => a.map(hx32);
    GC = {
      GR: R(['#4f6633', '#5a7037', '#66793b', '#74843f']), GRT: R(['#3f5a30', '#8a9645', '#a3a650']),
      WD: R(['#3a4f2b', '#43582e', '#4c6131', '#566a34']), LEAF: R(['#7a5a2e', '#96682c', '#5a4a2a']),
      RG: R(['#5f603c', '#6b6844', '#77724c', '#847d56']), STONE: R(['#9a927e', '#5a5448', '#b3aa93']),
      SAND: R(['#8f7f5a', '#a8966a', '#c2ae7c', '#d2c08e']), BANK: hx32('#3c4a2c'),
      WAT: R(['#2f5266', '#366071', '#40707f', '#5a9097']), FOAM: hx32('#b9d6cc'), RIP: R(['#4d8290', '#2b4b5e']),
      ROAD: R(['#8a7452', '#a48b64', '#b39970', '#c2aa80']), RUT: hx32('#927b58'),
      PAD: R(['#6c665b', '#847d6f', '#9b9383', '#a9a190']), YARD: R(['#665540', '#77634a', '#867153', '#94805f']),
      PLANK: R(['#4f3927', '#74553a', '#86643f', '#a07c52']),
      TG: R(['#66783a', '#768640', '#879245', '#989d4b']), STRAW: R(['#5a6c34', '#b0a850', '#c9b45a']),
      HILL: R(['#566e36', '#627a3a', '#6f853e', '#7d8f42']),
      SKY: R(['#4f7fa6', '#6a9bbd', '#8cb7cf', '#b3d2dc']), CLOUD: R(['#e6eef0', '#f7fbfb', '#a9c3cf']),
      TAR: R(['#3f3f44', '#4b4b50', '#57575b', '#646467']), LINE: hx32('#d9d2ba'), LINEY: hx32('#d2b048'),
      FLOWER: R(['#e9dfa0', '#e6c8c0', '#d9d9e2'])
    };
    return GC;
  }
  /* the shared pieces of ground: each takes the art pixel (px, py), its place in the world (wx, wy) and a dither value */
  function grassPx(kind, px, py, wx, wy, bay) {
    const C = GC, P3 = kind === 1 ? C.WD : kind === 2 ? C.RG : kind === 3 ? C.TG : kind === 4 ? C.HILL : C.GR;
    const nz = vnoise(wx * 0.025, wy * 0.025) * 0.62 + vnoise(wx * 0.085 + 9, wy * 0.085) * 0.38 + bay * 0.14;
    const idx = clamp(Math.floor(nz * 4.6 - 0.3), 0, 3);
    let c = P3[idx];
    const gx = Math.floor(px / 7), gy = Math.floor(py / 6), hh = hash2(gx * 5 + 3, gy * 11 + 1);
    if (hh < 0.62) {       // a tuft, a stone or a flower somewhere in this little cell
      const dx = px - (gx * 7 + 1 + Math.floor(hash2(gx, gy * 3) * 4)), dy = py - (gy * 6 + 2 + Math.floor(hash2(gx * 7, gy) * 3));
      if (kind === 2) { if (hh < 0.34) { if (dy === 0 && (dx === 0 || dx === 1)) c = C.STONE[hh < 0.1 ? 2 : 0]; else if (dy === 1 && (dx === 0 || dx === 1)) c = C.STONE[1]; } else if ((dx === 0 && dy === 0) || (dx === 1 && dy === -1)) c = C.RG[Math.max(0, idx - 1)]; }
      else if (kind === 1) { if (hh < 0.2) { if (dx === 0 && dy === 0) c = C.LEAF[hh < 0.07 ? 1 : 0]; else if (dx === 1 && dy === 0 && hh < 0.12) c = C.LEAF[2]; } else if ((dx === 0 && dy === 0) || (dx === 1 && dy === -1) || (dx === 2 && dy === 0)) c = hh < 0.42 ? C.GRT[0] : C.WD[Math.min(3, idx + 1)]; }
      else if (kind === 3) { if ((dx === 0 && (dy === 0 || dy === -1)) || (dx === 2 && (dy === 0 || dy === 1)) || (dx === 1 && dy === -2 && hh < 0.4)) c = hh < 0.2 ? C.STRAW[0] : hh < 0.44 ? C.STRAW[1] : C.STRAW[2]; else if (dx === 1 && dy === 0) c = C.STRAW[0]; }
      else if (hh < 0.035) { if (dx === 1 && dy === 0) c = C.FLOWER[Math.floor(hh * 85) % 3]; else if (dx === 1 && dy === 1) c = C.GRT[0]; }
      else if ((dx === 0 && dy === 0) || (dx === 1 && dy === -1) || (dx === 2 && dy === 0)) c = hh < 0.3 ? C.GRT[0] : hh < 0.52 ? C.GRT[1] : C.GRT[2];
      else if (dx === 1 && dy === 0 && hh < 0.3) c = C.GR[0];
    }
    return c;
  }
  function roadPx(rd, rw, px, py, wx, wy, bay) {
    const C = GC, h1 = hash2(px, py);
    if (rd > rw - 2.4 + bay * 2) return h1 < 0.3 ? C.GR[0] : C.ROAD[0];
    if (Math.abs(rd - 4.4) < 1 && vnoise(wx * 0.22, wy * 0.22) > 0.34) return C.RUT;
    if (rd < 1.3 && h1 < 0.4) return C.ROAD[3];
    return h1 < 0.07 ? C.ROAD[1] : h1 > 0.985 ? C.ROAD[3] : h1 > 0.975 ? C.ROAD[0] : C.ROAD[2];
  }
  /* an airfield's tile: tarmac, a runway across the front with a broken centre line, a painted ring at the back */
  function stripPx(lx, ly, px, py) {
    const C = GC, k = hash2(px * 3 + 1, py * 7), e = Math.max(Math.abs(lx), Math.abs(ly));
    if (e > 21.4) return C.TAR[0];
    if (ly > -1 && ly < 21) {
      if (Math.abs(ly - 10) < 0.8 && Math.floor((lx + 26) / 5) % 2 === 0) return C.LINE;
      if ((ly < 0.4 || ly > 19.6) && Math.abs(lx) < 21) return C.LINEY;
      if (Math.abs(lx) > 17.5 && Math.abs(lx) < 19.5 && Math.floor(ly / 2.6) % 2 === 0 && ly > 2 && ly < 18) return C.LINE;
      return k < 0.1 ? C.TAR[0] : k > 0.93 ? C.TAR[2] : C.TAR[1];
    }
    return k < 0.12 ? C.TAR[1] : k > 0.9 ? C.TAR[3] : C.TAR[2];
  }
  function padPx(e, px, py, yard) {
    const C = GC, P3 = yard ? C.YARD : C.PAD, row = Math.floor(py / 5), col = Math.floor((px + (row & 1) * 4) / 8), k = hash2(col * 3 + 1, row * 7);
    if (e > 21.2) return P3[0];
    if (yard) return hash2(px * 3, py * 5) < 0.12 ? P3[1] : (py % 7 === 3 && vnoise(px * 0.2, py) > 0.55) ? P3[1] : k < 0.3 ? P3[3] : P3[2];
    if (py % 5 === 0 || (px + (row & 1) * 4) % 8 === 0) return k < 0.85 ? P3[1] : P3[2];
    return k < 0.22 ? P3[3] : k > 0.9 ? P3[1] : P3[2];
  }
  function waterPx(d, px, py, bay) {
    const C = GC, q = d + bay * 2.4;
    if (q < 2.2) return C.FOAM;
    if (q < 6) return C.WAT[3];
    const rr = vnoise(px * 0.1, py * 0.45 + 7);
    if (q < 12.5) return py % 3 === 0 && rr > 0.7 ? C.WAT[3] : C.WAT[2];
    if (py % 3 === 0 && rr > 0.66) return C.RIP[0];
    if (py % 3 === 2 && rr < 0.3) return C.RIP[1];
    return C.WAT[vnoise(px * 0.03, py * 0.1) + bay * 0.25 > 0.5 ? 1 : 0];
  }
  function shorePx(dw, px, py, bay) {       // the strip of land beside water; null further in
    const C = GC, q = dw + bay * 2;
    if (dw < 1.6) return C.SAND[0];
    if (q < 4.2) return C.SAND[1];
    if (q < 8.6) return hash2(px * 3, py * 7) < 0.05 ? C.SAND[0] : hash2(px, py) < 0.1 ? C.SAND[3] : C.SAND[2];
    if (q < 10.4) return C.BANK;
    return 0;
  }
  /* a hollow: a bowl sunk into the ground. The floor sits lower, so more of the far wall shows than of the near one;
     the wall on the light's side lies in shadow and the wall facing the light is bright */
  function hollowPx(c, lx, ly, bay) {
    const q = Math.hypot(lx, ly) / 23.5 + bay * 0.05;
    if (q > 1.1) return c;
    const a = Math.atan2(ly, lx), lit = 0.94 * Math.cos(a) - 0.34 * Math.sin(a), f = Math.hypot(lx, (ly - 5) * 1.12) / 16.5 + bay * 0.08;
    if (q > 1) return lit < -0.15 ? mul32(c, 1.2) : lit > 0.5 ? mul32(c, 0.8) : mul32(c, 1.06);            // the lip
    if (f < 1) return mul32(c, f > 0.84 && lit < 0 ? 0.56 : 0.72);                              // the floor, darker under the shaded wall
    const k = hash2(Math.round(lx * 7 + 191), Math.round(ly * 13 + 77)), Y = GC.YARD;            // the wall: bare earth with tufts hanging on
    if (k < 0.22) return mul32(c, lit > 0.3 ? 1.05 : lit < -0.25 ? 0.5 : 0.76);
    return lit > 0.3 + bay * 0.3 ? (k < 0.6 ? Y[3] : Y[2]) : lit < -0.25 + bay * 0.3 ? mul32(Y[0], k < 0.6 ? 0.62 : 0.74) : (k < 0.6 ? Y[1] : Y[0]);
  }
  const GROUNDS = {};
  function makeGround(B) {
    groundInks();
    const gw = B.w * TILE, gh = Math.round(B.h * TILE * SQ), n = gw * gh;
    const tileAt = (x, y) => B.tiles[clamp(Math.floor(y / TILE), 0, B.h - 1) * B.w + clamp(Math.floor(x / TILE), 0, B.w - 1)];
    const paved = t => t && (t.t === 'road' || t.t === 'bridge' || t.T.building);
    let K = GROUNDS[B.mi];
    if (!K) {       // what never changes: where the water is, and what kind of ground lies under each pixel
      K = GROUNDS[B.mi] = { wet: new Uint8Array(n), kind: new Uint8Array(n), dl: new Float32Array(n), dw: new Float32Array(n), base: null };
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const i = y * gw + x, ux = x + 0.5, uy = (y + 0.5) / SQ, wx = ux + (vnoise(ux * 0.045, uy * 0.045) - 0.5) * 18, wy = uy + (vnoise(ux * 0.045 + 31, uy * 0.045 + 57) - 0.5) * 18, t = tileAt(wx, wy).t;
        K.wet[i] = t === 'water' || t === 'bridge' ? 1 : 0; K.kind[i] = t === 'woods' ? 1 : t === 'ridge' ? 2 : t === 'grass' ? 3 : t === 'hill' ? 4 : 0;
        K.dl[i] = K.wet[i] ? 99 : 0; K.dw[i] = K.wet[i] ? 0 : 99;
      }
      chamfer(K.dl, gw, gh); chamfer(K.dw, gw, gh);
    }
    const { wet, kind, dl, dw } = K;
    const img = new ImageData(gw, gh), b = new Uint32Array(img.data.buffer), C = GC;
    const cv = mk(gw, gh), cx2 = cv.getContext('2d');
    function paint(x0, y0, x1, y1) {
      x0 = clamp(x0, 0, gw); x1 = clamp(x1, 0, gw); y0 = clamp(y0, 0, gh); y1 = clamp(y1, 0, gh);
      for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
        const i = py * gw + px, wx = px + 0.5, wy = (py + 0.5) / SQ, t = tileAt(wx, wy), bay = (BAYER[(px & 3) + (py & 3) * 4] - 7.5) / 16;
        const lx = wx - (t.x * TILE + HT), ly = wy - (t.y * TILE + HT);
        // roads and paved pads follow the tile grid exactly so they always join up
        let rd = 99;
        if (paved(t)) {
          rd = Math.hypot(lx, ly);
          for (const d of DIRS) { const nt = t.x + d[0] >= 0 && t.x + d[0] < B.w && t.y + d[1] >= 0 && t.y + d[1] < B.h ? B.tiles[(t.y + d[1]) * B.w + t.x + d[0]] : null; if (!paved(nt)) continue; const al = lx * d[0] + ly * d[1], ac = Math.abs(lx * d[1] - ly * d[0]); if (al >= 0) rd = Math.min(rd, ac); }
        }
        const rw = 9.6 + (vnoise(wx * 0.15, wy * 0.15) - 0.5) * 3.4, e = Math.max(Math.abs(lx), Math.abs(ly));
        let c, sh;
        if (t.T.building && e < 22.4 && Math.abs(lx) + Math.abs(ly) < 40) c = t.t === 'airfield' ? stripPx(lx, ly, px, py) : padPx(e, px, py, t.t === 'depot' || t.t === 'barracks');
        else if (rd < rw && (!wet[i] || t.t !== 'bridge')) c = roadPx(rd, rw, px, py, wx, wy, bay);
        else if (wet[i]) c = waterPx(dl[i], px, py, bay);
        else if ((sh = shorePx(dw[i], px, py, bay))) c = sh;
        else if (t.t === 'redoubt' && Math.hypot(lx, ly) < 25.5 + bay * 3) c = hash2(px * 3, py * 5) < 0.2 ? C.YARD[0] : hash2(px, py) < 0.3 ? C.YARD[2] : C.YARD[1];      // trodden earth
        else c = grassPx(kind[i], px, py, wx, wy, bay);
        if (t.t === 'hollow' && !wet[i] && rd >= rw) c = hollowPx(c, lx, ly, bay);
        // faint ticks where four tiles meet, so distances can be counted without a full grid
        if (!wet[i]) { const gx = px % TILE, gy = py % (TILE * SQ), nx = Math.min(gx, TILE - gx), ny = Math.min(gy, TILE * SQ - gy); if ((gx === 0 && ny < 5) || (gy === 0 && nx < 6)) c = mul32(c, 0.8); }
        b[i] = c;
      }
      cx2.putImageData(img, 0, 0, x0, y0, x1 - x0, y1 - y0);
    }
    if (K.base) { b.set(K.base); cx2.putImageData(img, 0, 0); } else { paint(0, 0, gw, gh); K.base = b.slice(); }
    if (!K.glint) {
      // two layers of glints that drift against each other: the river's slow shimmer
      K.glint = [0, 1].map(k => {
        const im = new ImageData(gw, gh), q = new Uint32Array(im.data.buffer), G1 = ((150 << 24) | (212 << 16) | (220 << 8) | 176) >>> 0;
        for (let y = 0; y < gh; y++) for (let x = 0; x < gw - 4; x++) if (wet[y * gw + x] && dl[y * gw + x] > 8 && dl[y * gw + x + 4] > 8 && hash2(x * 3 + k * 71, y * 5 + k * 13) < 0.006) { const o = y * gw + x; q[o] = q[o + 1] = q[o + 2] = G1; if (hash2(x, y) < 0.5) q[o + 3] = q[o + 4] = G1; }
        const g = mk(gw, gh); g.getContext('2d').putImageData(im, 0, 0); return g;
      });
    }
    const dec = mk(gw, gh);
    /* paint the tile at (tx, ty) and its neighbours again, after its terrain has changed */
    const repaint = (tx, ty) => paint((tx - 1) * TILE, Math.floor((ty - 1) * TILE * SQ), (tx + 2) * TILE, Math.ceil((ty + 2) * TILE * SQ));
    return { c: cv, glint: K.glint, dec, dx: dec.getContext('2d'), gw, gh, repaint };
  }
  /* a patch of one kind of ground for a battle scene, in the same inks. dir: which way the far side lies (+1 right) */
  const PATCHES = {};
  function groundPatch(kind, w, h, ax0, ay0) {
    const key = kind + ':' + ax0;
    if (PATCHES[key]) return PATCHES[key];
    groundInks();
    const img = new ImageData(w, h), b = new Uint32Array(img.data.buffer), C = GC, mid = 200;
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const wx = ax0 + px + 0.5, wy = ay0 + (py + 0.5) / SQ, bay = (BAYER[(px & 3) + (py & 3) * 4] - 7.5) / 16, X = px + ax0 * 3, Y = py + 400;
      let c;
      if (kind === 'town' || kind === 'factory' || kind === 'hq') c = padPx(0, X, Y, false);
      else if (kind === 'depot' || kind === 'barracks') c = padPx(0, X, Y, true);
      else if (kind === 'airfield') { const d = Math.abs(wy - mid), k = hash2(X * 3 + 1, Y * 7); c = d < 1.6 && Math.floor(wx / 14) % 2 === 0 ? C.LINE : Math.abs(d - 62) < 1.4 ? C.LINEY : d < 62 ? (k < 0.1 ? C.TAR[0] : k > 0.93 ? C.TAR[2] : C.TAR[1]) : (k < 0.12 ? C.TAR[1] : k > 0.9 ? C.TAR[3] : C.TAR[2]); }
      else if (kind === 'sky') { const q = py / h + bay * 0.1 + (vnoise(px * 0.02 + ax0, py * 0.05) - 0.5) * 0.16; c = C.SKY[q < 0.3 ? 0 : q < 0.58 ? 1 : q < 0.82 ? 2 : 3]; const cl = vnoise(px * 0.035 + ax0 * 0.01, py * 0.11 + 3) * 0.7 + vnoise(px * 0.09, py * 0.25 + ax0) * 0.3 + bay * 0.06; if (cl > 0.66) c = C.CLOUD[cl > 0.76 ? 1 : 0]; else if (cl > 0.63) c = C.CLOUD[2]; }
      else if (kind === 'hollow') c = hollowPx(grassPx(0, X, Y, wx, wy, bay), (px - 118) / 150 * 23.5, (py - 100) / 112 * 23.5, bay);      // the whole panel sits in the bowl: floor underfoot, the far wall behind
      else if (kind === 'road') { const rd = Math.abs(wy - mid) * 0.36, rw = 13 + (vnoise(wx * 0.08, wy * 0.08) - 0.5) * 3; c = rd < rw ? roadPx(rd * 0.74, 9.6, X, Y, wx, wy, bay) : grassPx(0, X, Y, wx, wy, bay); }
      else if (kind === 'bridge') {
        const d = Math.abs(wy - mid);
        if (d < 66) { const beam = d > 61 || Math.abs(d - 30) < 1.5; c = beam ? C.PLANK[0] : X % 7 === 0 ? C.PLANK[0] : hash2(Math.floor(X / 7), 3) < 0.3 ? C.PLANK[3] : hash2(X * 3, Y * 5) < 0.04 ? C.PLANK[1] : C.PLANK[2]; }
        else if (d < 69) c = C.PLANK[0];
        else c = waterPx(Math.min(20, (d - 66) * 0.5 + 5), X, Y, bay);
      }
      else if (kind === 'redoubt') c = vnoise(wx * 0.06, wy * 0.06) + bay * 0.3 > 0.52 ? (hash2(X * 3, Y * 5) < 0.2 ? C.YARD[0] : hash2(X, Y) < 0.3 ? C.YARD[2] : C.YARD[1]) : grassPx(0, X, Y, wx, wy, bay);
      else c = grassPx(kind === 'woods' ? 1 : kind === 'ridge' ? 2 : kind === 'grass' ? 3 : kind === 'hill' ? 4 : 0, X, Y, wx, wy, bay);
      b[py * w + px] = c;
    }
    const cv = mk(w, h); cv.getContext('2d').putImageData(img, 0, 0);
    return (PATCHES[key] = cv);
  }
  /* what stands on one tile. Things a unit can stand inside come as a far half and a near half */
  function tileProps(B, t, r) {
    const out = [], cx = t.x * TILE + HT, cy = t.y * TILE + HT;
    const isWay = (x, y) => x >= 0 && y >= 0 && x < B.w && y < B.h && (B.tiles[y * B.w + x].t === 'road' || B.tiles[y * B.w + x].t === 'bridge' || B.tiles[y * B.w + x].T.building);
    if (t.t === 'woods') {
      const pine = vnoise(t.x * 0.4 + 3, t.y * 0.4) > 0.55;
      for (const [ox, oy] of [[-13, -14], [13, -13], [-13, 12], [13, 13], [0, -1]]) {
        if (ox === 0 && r() < 0.4) continue;
        const kind = pine ? (r() < 0.75 ? 3 : 0) : (r() < 0.55 ? 0 : r() < 0.6 ? 1 : r() < 0.6 ? 2 : 3);
        out.push({ m: model('tree' + kind + Math.floor(r() * 3)), x: cx + ox + (r() - 0.5) * 8, y: cy + oy + (r() - 0.5) * 8, a: Math.floor(r() * 8) * TAU / 8, bias: 0, t });
      }
    } else if (t.t === 'ridge') out.push({ m: model('ridge' + Math.floor(r() * 3)), x: cx, y: cy, a: Math.floor(r() * 4) * TAU / 4, bias: -4, t });
    else if (t.t === 'hill') out.push({ m: model('hill' + Math.floor(r() * 3)), x: cx, y: cy, a: 0, bias: -4, t });
    else if (t.t === 'grass') { const k = Math.floor(r() * 3); out.push({ m: model('grass' + k + '0'), x: cx, y: cy, a: 0, bias: -30, t }); out.push({ m: model('grass' + k + '1'), x: cx, y: cy, a: 0, bias: 30, t }); }
    else if (t.t === 'bridge') out.push({ m: model('bridge'), x: cx, y: cy, a: isWay(t.x - 1, t.y) || isWay(t.x + 1, t.y) ? 0 : TAU / 4, bias: -60, t, flat: true });
    else if (t.t === 'redoubt') { out.push({ m: model('redoubt0'), x: cx, y: cy, a: 0, bias: -30, t }); out.push({ m: model('redoubt1'), x: cx, y: cy, a: 0, bias: 30, t }); }
    else if (t.T.building) out.push({ m: model(t.T.hq ? 'hq' + t.owner : t.t), x: cx, y: cy, a: t.x < B.w / 2 || t.t === 'airfield' || t.t === 'barracks' ? 0 : Math.PI, bias: -2, t, bld: true });
    return out;
  }
  function makeProps(B) {
    const props = [], r = AG.u.rng(977 + B.mi * 31);
    for (const t of B.tiles) for (const p of tileProps(B, t, r)) props.push(p);
    return props;
  }
  const TOPS = { hq: 58, factory: 42, town: 32, depot: 24, barracks: 22, airfield: 24, woods: 32, ridge: 20, hill: 10, grass: 12, redoubt: 9, bridge: 10 };      // how high the cursor's marker floats over each kind of tile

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
      const g = c.createRadialGradient(w * 0.42, h * 0.4, 20, w / 2, h / 2, w * 0.7); g.addColorStop(0, '#3a2b2a'); g.addColorStop(0.6, '#261c22'); g.addColorStop(1, '#151018');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 30) { c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(0, y, w, 1); c.fillStyle = 'rgba(255,220,180,0.03)'; c.fillRect(0, y + 1, w, 1); }
    });
    gradeC = gfx.layer(480, 270, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, h * 0.62, w / 2, h / 2, w * 0.74); g.addColorStop(0, 'rgba(20,10,28,0)'); g.addColorStop(1, 'rgba(14,8,22,0.5)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      const s = c.createRadialGradient(w * 0.12, h * 0.05, 0, w * 0.12, h * 0.05, w * 0.7); s.addColorStop(0, 'rgba(255,196,120,0.11)'); s.addColorStop(1, 'rgba(255,196,120,0)');
      c.fillStyle = s; c.fillRect(0, 0, w, h);
    });
  }

  /* ====================================================================================================
     EFFECTS: debris, smoke, sparks, shots and stacks blown apart slice by slice. One set lives on the table and
     one in each battle scene; a view says where an art pixel lands on screen and how big it is.
     ==================================================================================================== */
  const CSS = {};
  const css32 = v => CSS[v] || (CSS[v] = 'rgb(' + (v & 255) + ',' + ((v >> 8) & 255) + ',' + ((v >> 16) & 255) + ')');
  const rnd = (a, b) => a + Math.random() * (b - a);
  function turnTo(a, b, step) { let d = ((b - a) % TAU + TAU * 1.5) % TAU - Math.PI; return Math.abs(d) <= step ? b : a + Math.sign(d) * step; }
  let PX = 0, PY = 0;
  function pj(V, ax, ay) { PX = V.ox + ax * V.s; PY = V.oy + ay * V.s * SQ; }
  const newFx = () => ({ parts: [], shots: [], wrecks: [] });
  /* particle kinds: 0 a tumbling chip of the model, 1 a puff of smoke or dust, 2 a muzzle flash, 3 a spark */
  function puff(F, x, y, z, n, cols, o) {
    o = o || {};
    for (let i = 0; i < n; i++) F.parts.push({ kind: 1, x: x + rnd(-1, 1) * (o.spread || 0), y: y + rnd(-1, 1) * (o.spread || 0), z: z + rnd(0, o.rise || 0), vx: (o.vx || 0) + rnd(-1, 1) * (o.sp || 8), vy: (o.vy || 0) + rnd(-1, 1) * (o.sp || 8), vz: rnd(o.up || 6, (o.up || 6) * 2.4), t: -(o.lag || 0) * i, life: rnd(o.life || 0.4, (o.life || 0.4) * 1.8), c1: cols[i % cols.length], size: rnd(o.size || 2, (o.size || 2) * 1.8), grow: o.grow || 6, soft: o.soft });
  }
  function sparks(F, x, y, z, n, cols, sp) { for (let i = 0; i < n; i++) F.parts.push({ kind: 3, x, y, z, vx: rnd(-sp, sp), vy: rnd(-sp, sp), vz: rnd(sp * 0.5, sp * 1.8), t: 0, life: rnd(0.3, 0.7), c1: cols[i % cols.length], size: 1 }); }
  function flashAt(F, x, y, z, size) { F.parts.push({ kind: 2, x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.1, c1: '#fff3c4', size }); }
  /* a model comes apart: every slice is thrown up and outwards on its own, tumbles down and lies there for a moment,
     among chips in its own colours, fire and smoke */
  function explode(F, m, ax, ay, lz, face, tf, id) {
    const hk = yawFrame(face), hq = hk * TAU / YAWS, out = rnd(0, TAU);
    for (const M of [m.hull, m.tur, m.rot]) {
      if (!M) continue;
      const isT = M !== m.hull, pv = M === m.tur ? m.piv : m.rpiv, st = sliceStrip(M, VAR.n, M === m.tur ? yawFrame(tf) : M === m.rot ? yawFrame(CLOCK * m.spin) : hk), sl = [];
      let px = 0, py = 0, pz = 0;
      if (isT) { const p = pv; px = p[0] * Math.cos(hq) - p[1] * Math.sin(hq); py = p[0] * Math.sin(hq) + p[1] * Math.cos(hq); pz = p[2]; }
      for (let z = 0; z < st.n; z++) {
        const an = out + z * 2.4 + rnd(-0.5, 0.5), sp = (isT ? 22 : 10) + z * 1.5 + rnd(0, 12);
        sl.push({ x: 0, y: 0, h: z + pz + lz, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, vz: (isT ? 140 : 84) + z * 7 + rnd(0, 52), down: false, d: z * 0.006 });
      }
      F.wrecks.push({ M, st, x: ax, y: ay, px, py, sl, t: 0, life: 1.7 });
      const v = M.v, a = M === m.tur ? tf : face, ca = Math.cos(a), sa = Math.sin(a);
      for (let z = 0; z < v.h; z += 2) for (let y = 0; y < v.l; y += 2) for (let x = 0; x < v.w; x += 2) {
        const i = (z * v.l + y) * v.w + x, cc = v.d[i];
        if (!cc || hash2(i, id) > 0.07) continue;
        const lx = x - (v.w - 1) / 2, ly = y - (v.l - 1) / 2, ox = lx * ca - ly * sa, oy = lx * sa + ly * ca, sp = rnd(2.5, 6);
        F.parts.push({ kind: 0, x: ax + ox, y: ay + oy, z: z + M.zb + lz, vx: ox * sp + rnd(-28, 28), vy: oy * sp + rnd(-28, 28), vz: rnd(68, 160) + z * 4, t: 0, life: rnd(0.8, 1.5), c1: css32(TONE[cc * 4 + 3]), c2: css32(TONE[cc * 4 + 1]), size: hash2(i, 3) < 0.35 ? 3 : 2 });
      }
    }
    puff(F, ax, ay, 4, 9, ['#fff0b0', '#ffb347', '#ffb347'], { spread: 12, rise: 12, sp: 20, up: 20, life: 0.3, size: 5, grow: 10, lag: 0.02 });
    puff(F, ax, ay, 8, 9, ['#6b6468', '#4a4448'], { spread: 12, rise: 12, sp: 14, up: 20, life: 0.9, size: 5, grow: 8, lag: 0.05 });
    sparks(F, ax, ay, 10, 16, ['#ff9a3c', '#ffe9a8'], 120);
  }
  function fxStep(F, dt, quick) {
    const W2 = F.wrecks, PA = F.parts, SH = F.shots;
    for (let i = W2.length - 1; i >= 0; i--) {
      const wk = W2[i]; wk.t += dt;
      if (wk.t >= wk.life) { W2.splice(i, 1); continue; }
      for (const q of wk.sl) {
        if (q.down || wk.t < q.d) continue;
        q.x += q.vx * dt; q.y += q.vy * dt; q.h += q.vz * dt; q.vz -= 460 * dt;
        if (q.h <= 0) { q.h = 0; if (q.vz < -120) { q.vz = -q.vz * 0.3; q.vx *= 0.5; q.vy *= 0.5; } else q.down = true; }
      }
    }
    for (let i = PA.length - 1; i >= 0; i--) {
      const p = PA[i]; p.t += dt;
      if (p.t < 0) continue;
      if (p.t >= p.life) { PA[i] = PA[PA.length - 1]; PA.pop(); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.kind === 0 || p.kind === 3) { p.vz -= 380 * dt; if (p.z < 0) { p.z = 0; p.vz = -p.vz * 0.35; p.vx *= 0.5; p.vy *= 0.5; } }
      else if (p.kind === 1) { p.vx *= 1 - 2 * dt; p.vy *= 1 - 2 * dt; }
    }
    for (let i = SH.length - 1; i >= 0; i--) {
      const s = SH[i]; s.t += dt * quick;
      if (s.kind === 2 && s.t > 0 && Math.random() < 0.6) { const k = clamp(s.t / s.dur, 0, 1); PA.push({ kind: 1, x: lerp(s.x0, s.x1, k), y: lerp(s.y0, s.y1, k), z: lerp(s.z0, s.z1, k) + s.arc * 4 * k * (1 - k), vx: 0, vy: 0, vz: 6, t: 0, life: 0.35, c1: '#cfc8be', size: 2.4, grow: 4 }); }
      if (s.t >= s.dur) { SH[i] = SH[SH.length - 1]; SH.pop(); }
    }
  }
  function fxDraw(c, F, V) {
    const s = V.s, u = s / 2;
    for (const wk of F.wrecks) {
      const M = wk.M, st = wk.st, left = wk.life - wk.t;
      if (left < 0.45 && ((wk.t * 24) | 0) % 2) continue;            // blink away
      for (let z = 0; z < st.n; z++) {
        const q = wk.sl[z];
        pj(V, wk.x + q.x, wk.y + q.y);
        c.drawImage(st.c, 0, z * st.sh, M.cw, st.sh, Math.round(PX + wk.px * s - (M.ocx + 0.5) * s), Math.round(PY + wk.py * SQ * s - (q.h + M.ry + 0.5) * s), M.cw * s, st.sh * s);
      }
    }
    for (const p of F.parts) {
      if (p.t < 0) continue;
      pj(V, p.x, p.y); const X = PX, Y = PY - p.z * s, k = p.t / p.life;
      if (p.kind === 0) { const q = p.size * s; if (k > 0.8 && ((p.t * 30) | 0) % 2) continue; c.fillStyle = '#1c161e'; c.fillRect(Math.round(X - q / 2) - s, Math.round(Y - q) - s, q + s * 2, q * 1.75 + s * 2); c.fillStyle = p.c2; c.fillRect(Math.round(X - q / 2), Math.round(Y - q * 0.25), q, q); c.fillStyle = p.c1; c.fillRect(Math.round(X - q / 2), Math.round(Y - q), q, q * 0.75); }
      else if (p.kind === 1) {
        const r = Math.max(1, Math.round(p.size + p.grow * k)) * s; c.globalAlpha = (k < 0.5 ? 1 : k < 0.7 ? 0.7 : k < 0.85 ? 0.45 : 0.22) * (p.soft || 1); c.fillStyle = p.c1;
        const x0 = Math.round(X / s) * s, y0 = Math.round(Y / s) * s, h2 = Math.round(r / 2 / s) * s; c.fillRect(x0 - r, y0 - h2, r * 2, h2 * 2); c.fillRect(x0 - h2, y0 - r, h2 * 2, r * 2);
      } else if (p.kind === 2) { const r = p.size * s * (1 - k * 0.5); c.globalCompositeOperation = 'lighter'; c.fillStyle = p.c1; c.fillRect(X - r, Y - r / 3, r * 2, r * 0.66); c.fillRect(X - r / 3, Y - r, r * 0.66, r * 2); c.fillStyle = '#ffb347'; c.fillRect(X - r * 0.6, Y - r * 0.6, r * 1.2, r * 1.2); c.globalCompositeOperation = 'source-over'; gfx.glow(c, X, Y, r * 5, '#ffb347', 0.5); }
      else { c.fillStyle = p.c1; c.fillRect(Math.round(X) - s, Math.round(Y) - s, s * 2, s * 2); }
      c.globalAlpha = 1;
    }
    for (const q of F.shots) {
      if (q.t < 0) continue;
      const k = clamp(q.t / q.dur, 0, 1), at = e => { pj(V, lerp(q.x0, q.x1, e), lerp(q.y0, q.y1, e)); return [PX, PY - (lerp(q.z0, q.z1, e) + q.arc * 4 * e * (1 - e)) * s]; };
      const a = at(Math.max(0, k - (q.kind === 2 ? 0.06 : q.tail || 0.3))), b = at(k);
      if (q.kind === 2) { c.fillStyle = '#1c161e'; c.fillRect(Math.round(b[0]) - 6 * u, Math.round(b[1]) - 6 * u, 12 * u, 12 * u); c.fillStyle = q.col; c.fillRect(Math.round(b[0]) - 4 * u, Math.round(b[1]) - 4 * u, 8 * u, 8 * u); c.fillStyle = '#fff'; c.fillRect(Math.round(b[0]) - 2 * u, Math.round(b[1]) - 4 * u, 4 * u, 4 * u); }
      else { c.lineCap = 'butt'; c.strokeStyle = 'rgba(30,20,20,0.6)'; c.lineWidth = (q.kind ? 10 : 6) * u; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.strokeStyle = q.col; c.lineWidth = (q.kind ? 6 : 3) * u; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
    }
  }
  /* a stack rising slice by slice, each one dropping into place (grow runs 0 to 1); g0 and span let a turret follow its hull */
  function drawGrowing(c, M, st, x, y, s, grow, g0, span) {
    for (let z = 0; z < st.n; z++) {
      const p = clamp((grow - g0 - (z / st.n) * span * 0.8) / (span * 0.2), 0, 1); if (p <= 0) break;
      c.drawImage(st.c, 0, z * st.sh, M.cw, st.sh, Math.round(x - (M.ocx + 0.5) * s), Math.round(y - (z + M.ry + 0.5) * s - (1 - p) * (1 - p) * 44), M.cw * s, st.sh * s);
    }
  }

  /* ---------- how to play: five short pages. The tables are drawn straight from the rules data above ---------- */
  const HELP_PAGES = ['Basics', 'Units', 'Terrain', 'Engineers', 'Buildings'];
  const HELP_ROWS = [['LS', 'Move the cursor'], ['A', 'Select, confirm, open menus'], ['B', 'Cancel, step back'], ['X', 'Next unit that can act'], ['LB', 'Previous unit'], ['RB', 'Next unit'], ['Y', 'End your turn'], ['RT', 'Hold to fast-forward']];
  const HELP_TEXT = {
    Basics: [
      'Move each unit once a turn, then attack, capture, repair, build or wait. The forecast shows the damage before you confirm.',
      'Rifle squads and heavy teams capture: stand on a building and choose Capture. It takes two turns at full strength; walking off starts it again.',
      'Towns, depots and headquarters pay 100 credits a turn. The army that moves first is paid half on day 1.',
      'New units come from barracks (troops), factories (vehicles) and airfields (aircraft), one a turn each, while the building\'s tile is empty.',
      'Win by capturing the enemy headquarters or destroying every enemy unit. If neither happens by the last day, the army holding more wins.',
      'While you choose a move, red brackets mark the enemies you could really hit from the tile under the cursor. Point at an enemy you cannot attack to see why.'
    ],
    Units: [
      'A unit hits less hard as it loses strength. Field guns shell from a distance, cannot fire after moving and are never answered.',
      'Heavy teams, tanks, flak tracks and gun towers reach 2 tiles with direct fire, which needs a clear line. Aircraft fly over everything and get no cover.'
    ],
    Terrain: [
      'Cover: each point takes 10% off the damage a unit at full strength takes. Troops on foot and vehicles count differently; aircraft never get any.',
      'High ground (hills and ridges): a ranged shot reaches one tile further, hits 10% harder downhill and passes over woods and buildings.',
      'Hollows: direct fire from 2 or more tiles away cannot reach in unless it comes from high ground. Firing out of one reaches a tile less.',
      'Hiding: troops on foot in woods or tall grass cannot be picked out by direct fire from 2 or more tiles away. Step next to them.',
      'Line of fire: direct fire at 2 tiles or more is stopped by woods, hills, ridges and buildings in between.',
      'Field guns and aircraft ignore height, hollows, hiding and line of fire, and nothing hides from them.'
    ],
    Engineers: [
      'Engineers come from a barracks. On open ground or tall grass they can Build: the money is spent at once and the structure stands at the start of your next turn, if they are still on the tile.',
      'Beside a damaged friendly unit they can Repair it: 3 strength back for their action. They are weak in a fight, but their charges wreck gun towers.'
    ],
    Buildings: [
      'Buildings change hands when a rifle squad or heavy team captures them. Take the enemy\'s barracks, factory or airfield and it builds for you.',
      'A unit standing on a production building blocks it: keep your own doors clear, and park on the enemy\'s.',
      'Your towns and depots mend the ground unit standing on them by 2 strength a turn; airfields do the same for aircraft.'
    ]
  };
  let HELP_PAGE = 0;
  function helpTurn(ctl, nv) {
    const d = (ctl.hit.rb || nv.x > 0 ? 1 : 0) - (ctl.hit.lb || nv.x < 0 ? 1 : 0);
    if (d) { HELP_PAGE = (HELP_PAGE + d + HELP_PAGES.length) % HELP_PAGES.length; if (!AG.demo) sfx.tick(); }
  }
  function helpBullets(c, list, x, y, maxW, size) {
    for (const s of list) { c.fillStyle = '#ffcf8a'; c.fillRect(x, y - 5, 10, 10); y += wrap(c, s, x + 28, y, maxW - 28, size + 8, size, '#f4ead8', 500) * (size + 8) + 14; }
    return y;
  }
  function helpPips(c, x, y, n) { for (let i = 0; i < 4; i++) { c.fillStyle = i < n ? '#b9d98a' : 'rgba(255,255,255,0.14)'; c.fillRect(x + i * 17, y - 7, 12, 14); } }
  function helpArt(c, id, x, y, wdt, hgt, s, dy) {       // a model in a little window: a unit type, a building or a structure
    rr(c, x, y, wdt, hgt, 8); c.fillStyle = 'rgba(64,74,44,0.9)'; c.fill();
    c.save(); rr(c, x, y, wdt, hgt, 8); c.clip(); c.imageSmoothingEnabled = false;
    const sx = x + wdt / 2, sy = y + hgt - (dy || 14);
    if (UNITS[id]) { const m = unitModel(0, id); blitUnit(c, m, VAR.n, 0.5, 0.5, sx, sy, s, 0); }
    else if (id === 'redoubt') { blit(c, model('redoubt0').hull, VAR.n, 0, sx, sy, s); blit(c, model('redoubt1').hull, VAR.n, 0, sx, sy, s); }
    else blit(c, model(id === 'hq' ? 'hq0' : id).hull, VAR.o0, 0, sx, sy, s);
    c.restore();
  }
  function drawHelp(c) {
    const page = HELP_PAGES[HELP_PAGE], X0 = 170, X1 = 1750, head = (s, x, y) => gfx.text(c, s, x, y, 21, '#ffcf8a', 'left', 'ui', 700);
    c.fillStyle = 'rgba(10,8,14,0.72)'; c.fillRect(0, 0, W, H);
    panel(c, 110, 40, 1700, 1000, 0.96, 22);
    gfx.text(c, 'HOW TO PLAY', X0, 100, 44, '#ffe9bf', 'left', 'display');
    let tx = X1;       // the page tabs, right to left
    for (let i = HELP_PAGES.length - 1; i >= 0; i--) {
      const lab = (i + 1) + '  ' + HELP_PAGES[i], on = i === HELP_PAGE; c.font = '700 22px ' + gfx.FONT_UI; const tw = c.measureText(lab).width + 32;
      rr(c, tx - tw, 78, tw, 44, 10); c.fillStyle = on ? 'rgba(127,180,230,0.3)' : 'rgba(255,255,255,0.05)'; c.fill(); if (on) { c.strokeStyle = '#cfe6ff'; c.lineWidth = 2; c.stroke(); }
      gfx.text(c, lab, tx - tw / 2, 101, 22, on ? '#fff' : '#cfc3b0', 'center', 'ui', 700); tx -= tw + 10;
    }
    c.fillStyle = 'rgba(255,226,180,0.18)'; c.fillRect(X0, 140, X1 - X0, 2);
    const T = HELP_TEXT[page];
    if (page === 'Basics') {
      gfx.text(c, 'Controls', X0, 190, 30, '#ffcf8a', 'left', 'ui', 700);
      HELP_ROWS.forEach((r, i) => { const y = 246 + i * 56; const gw = glyph(c, r[0], X0, y, 1.1); gfx.text(c, r[1], X0 + Math.max(gw, 76) + 22, y + 1, 26, '#f4ead8', 'left', 'ui', 500); });
      wrap(c, 'Battle scenes can be switched on and off from the title menu and from the menu you get by pressing A on empty ground.', X0, 740, 440, 30, 22, '#cfc3b0', 500);
      gfx.text(c, 'The rules', 700, 190, 30, '#ffcf8a', 'left', 'ui', 700);
      helpBullets(c, T, 700, 240, 1040, 24);
    } else if (page === 'Units') {
      const cx = [X0, 500, 590, 790, 890, 1325], y0 = 178;
      ['Unit', 'Cost', 'Moves', 'Range', 'Beats', 'Loses to'].forEach((s, i) => head(s, cx[i] + (i === 0 ? 86 : 0), y0));
      TYPES.forEach((k, i) => {
        const U = UNITS[k], y = y0 + 22 + i * 64, mu = matchups(k);
        if (i % 2 === 0) { c.fillStyle = 'rgba(255,255,255,0.035)'; c.fillRect(X0 - 10, y, X1 - X0 + 20, 64); }
        helpArt(c, k, X0, y + 3, 74, 58, 1, k === 'gunship' || k === 'fighter' ? 22 : 12);
        gfx.text(c, U.label, cx[0] + 86, y + 22, 23, '#ffe9bf', 'left', 'ui', 700);
        gfx.text(c, ARMY[0].units[k] + ' / ' + ARMY[1].units[k], cx[0] + 86, y + 46, 17, '#a99f90', 'left', 'ui', 500);
        gfx.text(c, k === 'tower' ? STRUCTS.tower.cost + '' : U.cost + '', cx[1], y + 32, 22, '#ffe2a0', 'left', 'ui', 700);
        gfx.text(c, U.fixed ? 'fixed' : U.move + ' ' + MOVES[U.mt].toLowerCase(), cx[2], y + 32, 21, '#f4ead8', 'left', 'ui', 500);
        gfx.text(c, (U.rmin === U.rmax ? '' + U.rmin : U.rmin + '-' + U.rmax) + (U.indirect ? ' arc' : ''), cx[3], y + 32, 21, '#f4ead8', 'left', 'ui', 500);
        c.font = '500 19px ' + gfx.FONT_UI; const one = s => c.measureText(s).width <= 420;
        if (one(mu.beats || '\u2013')) gfx.text(c, mu.beats || '\u2013', cx[4], y + 32, 19, '#b9e6a0', 'left', 'ui', 500); else wrap(c, mu.beats, cx[4], y + 21, 420, 23, 19, '#b9e6a0', 500);
        if (one(mu.fears || '\u2013')) gfx.text(c, mu.fears || '\u2013', cx[5], y + 32, 19, '#f0a090', 'left', 'ui', 500); else wrap(c, mu.fears, cx[5], y + 21, 420, 23, 19, '#f0a090', 500);
      });
      helpBullets(c, T, X0, y0 + 22 + TYPES.length * 64 + 34, X1 - X0, 21);
    } else if (page === 'Terrain') {
      const cx = [X0, 370, 470, 590, 740], y0 = 178, list = Object.keys(TERRAIN);
      ['Ground', 'Troops', 'Vehicles', 'Move cost', 'What it does'].forEach((s, i) => head(s, cx[i], y0));
      gfx.text(c, 'foot wheels tracks', cx[3], y0 + 22, 13, '#a99f90', 'left', 'ui', 500);
      list.forEach((k, i) => {
        const Q = TERRAIN[k], y = y0 + 38 + i * 46, tags = [];
        if (i % 2 === 0) { c.fillStyle = 'rgba(255,255,255,0.035)'; c.fillRect(X0 - 10, y, 890, 46); }
        if (Q.high) tags.push('high ground'); if (Q.low) tags.push('shelters'); if (Q.hide) tags.push('hides troops'); if (Q.blocks) tags.push('blocks fire');
        if (Q.income) tags.push('pays ' + Q.income); if (Q.builds) tags.push('builds'); if (Q.repair) tags.push(Q.repairAir ? 'mends aircraft' : 'mends');
        gfx.text(c, Q.name, cx[0], y + 23, 22, '#ffe9bf', 'left', 'ui', 700);
        helpPips(c, cx[1], y + 23, Q.cover); helpPips(c, cx[2], y + 23, Q.coverV);
        ['foot', 'wheels', 'tracks'].forEach((m, j) => gfx.text(c, Q.cost[m] ? '' + Q.cost[m] : '\u2013', cx[3] + 12 + j * 34, y + 23, 21, Q.cost[m] ? '#f4ead8' : '#8f877c', 'center', 'ui', 500));
        gfx.text(c, tags.join(', '), cx[4], y + 23, 19, '#cfc3b0', 'left', 'ui', 500);
      });
      helpBullets(c, T, 1090, 196, X1 - 1090, 21);
    } else {
      const rows = page === 'Engineers' ? STRUCT_ORDER : ['town', 'depot', 'hq', 'barracks', 'factory', 'airfield'], y0 = helpBullets(c, T, X0, 186, X1 - X0, 22) + 4, rh = Math.min(112, Math.floor((960 - y0) / rows.length));
      rows.forEach((k, i) => {
        const y = y0 + i * rh, Q = TERRAIN[k], col = i % 2, x = X0 + col * 0;
        if (i % 2 === 0) { c.fillStyle = 'rgba(255,255,255,0.035)'; c.fillRect(X0 - 10, y, X1 - X0 + 20, rh); }
        helpArt(c, k, x, y + 4, 150, rh - 8, k === 'hq' ? 1 : 2, k === 'tower' ? 18 : k === 'redoubt' ? 40 : k === 'hq' ? 26 : k === 'town' || k === 'factory' ? 34 : 44);
        if (page === 'Engineers') {
          const Sx = STRUCTS[k];
          gfx.text(c, Sx.label, x + 176, y + rh / 2 - 14, 26, '#ffe9bf', 'left', 'ui', 700);
          gfx.text(c, Sx.cost + ' cr', x + 176, y + rh / 2 + 18, 22, '#ffe2a0', 'left', 'ui', 700);
          gfx.text(c, Sx.role, 560, y + rh / 2 - 14, 22, '#f4ead8', 'left', 'ui', 500);
          gfx.text(c, Sx.near ? 'Must go up on a tile next to a building you own. Can be captured.' : k === 'tower' ? 'The engineers step out to the next tile when it stands. Beats ' + matchups('tower').beats.toLowerCase() + '.' : k === 'depot' ? 'Can be captured like a town.' : 'Cover ' + TERRAIN.redoubt.cover + ' for troops, ' + TERRAIN.redoubt.coverV + ' for vehicles.', 560, y + rh / 2 + 18, 20, '#cfc3b0', 'left', 'ui', 500);
        } else {
          gfx.text(c, Q.name, x + 176, y + rh / 2 - 14, 26, '#ffe9bf', 'left', 'ui', 700);
          gfx.text(c, Q.income ? 'Pays ' + Q.income + ' cr a turn' : 'No income', x + 176, y + rh / 2 + 18, 22, Q.income ? '#ffe2a0' : '#a99f90', 'left', 'ui', 700);
          gfx.text(c, Q.builds ? 'Builds ' + Q.builds.map(u => UNITS[u].label.toLowerCase() + ' (' + UNITS[u].cost + ')').join(', ') : Q.hq ? 'Lose it and the battle is lost.' : 'Captured for income.', 560, y + rh / 2 - 14, 22, '#f4ead8', 'left', 'ui', 500);
          gfx.text(c, (Q.repair ? (Q.repairAir ? 'Mends the aircraft over it by ' : 'Mends the ground unit on it by ') + Q.repair + ' a turn. ' : '') + 'Cover ' + Q.cover + ' for troops, ' + Q.coverV + ' for vehicles.' + (STRUCTS[k] ? ' Engineers can raise one for ' + STRUCTS[k].cost + '.' : ''), 560, y + rh / 2 + 18, 20, '#cfc3b0', 'left', 'ui', 500);
        }
      });
    }
    hints(c, X0, 1000, [['LB', 'Previous page'], ['RB', 'Next page'], ['B', 'Back']]);
  }

  /* ====================================================================================================
     THE SCENE: one battle on the table, with its animation queue, effects, battle scenes, input and HUD
     ==================================================================================================== */
  /* battle scenes are staged in their own art space, four screen px to the art px: x runs 0..480 across the screen,
     y 0..360 down it. Cobalt always holds the left panel and Ember the right. */
  const BV = { ox: 0, oy: 0, s: 4 };
  const PANEL = [[[40, 150], [972, 150], [912, 930], [40, 930]], [[996, 150], [1880, 150], [1880, 930], [936, 930]]];
  const FORM = { 1: [[160, 204]], 2: [[176, 168], [140, 246]], 3: [[184, 204], [130, 148], [130, 264]], 4: [[182, 162], [182, 250], [108, 178], [108, 266]], 5: [[186, 204], [146, 142], [146, 268], [84, 174], [84, 238]] };
  const modelCount = (type, hp) => (hp <= 0 ? 0 : UNITS[type].fixed ? 1 : Math.ceil(strength(hp) / 2));

  function makeScene(mi, o) {
    o = o || {};
    backdrop();
    const B = makeBattle(mi, !!o.demo), G = makeGround(B), props = makeProps(B), w = B.w, h = B.h, N = w * h;
    const opts = o.opts || { scenes: true };
    const seq = [], ghosts = [], pops = [], items = [], pool = [], nav = makeNav();
    const F = newFx(), MV = { ox: BX, oy: BY, s: S };
    const cur = { x: B.hq[0].x, y: B.hq[0].y, vx: B.hq[0].x, vy: B.hq[0].y };
    const P = { B, cur, seq, opts, F, props, pops, cam: { yaw: 0, q: 0 }, auto: o.auto || [false, true], t: 0, mode: 'idle', sel: null, menu: null, insp: null, banner: null, done: false, started: false, quiet: !!o.demo, fast: false, help: false, focus: null, note: '', noteT: 0, smokeT: 0, bs: null, lastBs: -99 };
    let ai = { built: false };
    const snd = (n, a) => { if (!AG.demo) sfx[n](a); };
    const buzz = (a, b, ms) => { if (!AG.demo) AG.input.rumble(a, b, ms); };
    const human = () => !P.auto[B.turn];
    const proj = (ax, ay) => pj(MV, ax, ay);
    const ux = u => u.vx * TILE + HT, uy = u => u.vy * TILE + HT;
    const liftOf = t => (t.T.low ? -2 : t.T.lift || 0) * 2;      // the rules give heights in the old, coarser art pixels; a hollow sinks a little
    const standZ = u => (isAir(u) ? (u.grow < 1 ? 0 : ALT[u.type]) : liftOf(B.tiles[clamp(Math.round(u.vy), 0, h - 1) * w + clamp(Math.round(u.vx), 0, w - 1)]));
    function pop(u, str, col) { pops.push({ x: ux(u), y: uy(u), z: 32, str, col, t: 0 }); }
    function say(s) { P.note = s; P.noteT = 2.2; }
    function decal(wx, wy, fn) { const d = G.dx; d.save(); d.translate(wx, wy * SQ); d.scale(1, SQ); fn(d); d.restore(); }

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
      const end = path[path.length - 1], n = path.length - 1, U = UNITS[u.type];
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
            const wx = ux(u), wy = uy(u), tt = B.tiles[Math.round(u.vy) * w + Math.round(u.vx)].t;
            if (U.mt === 'tracks' && tt !== 'bridge' && tt !== 'road') decal(wx, wy, d => { d.rotate(u.face); d.fillStyle = 'rgba(38,28,22,0.2)'; d.fillRect(-2, -12, 3, 5); d.fillRect(-2, 7, 3, 5); });
            else if (U.mt === 'wheels') puff(F, wx - Math.cos(u.face) * 14, wy - Math.sin(u.face) * 14, 2, 1, ['#c9b78c'], { sp: 6, up: 6, life: 0.35, size: 2, grow: 6 });
          }
        },
        off() { u.vx = u.x; u.vy = u.y; }
      });
    }
    function muzzle(u, ang) {      // where a unit's shot leaves it, in world art px and height
      const m = unitModel(u.team, u.type), p = m.piv || [0, 0, 0], ca = Math.cos(u.face), sa = Math.sin(u.face);
      return [ux(u) + p[0] * ca - p[1] * sa + Math.cos(ang) * m.muz[0], uy(u) + p[0] * sa + p[1] * ca + Math.sin(ang) * m.muz[0], m.muz[1] + u.lz];
    }
    /* one side shoots: flash, smoke and whatever flies, from (mz) to (tx, ty, tz) in the effect set F2 */
    function fireShot(F2, kind, mz, ang, tx, ty, tz, fly, team) {
      const tcol = team ? '#ffb45a' : '#bff4ff', big = kind === 'cannon' || kind === 'shell';
      flashAt(F2, mz[0], mz[1], mz[2], big ? 8 : 4.8);
      puff(F2, mz[0], mz[1], mz[2], 4, ['#d8d2c8'], { vx: Math.cos(ang) * 20, vy: Math.sin(ang) * 20, sp: 10, up: 4, life: 0.3, size: 2, grow: 6 });
      if (kind === 'rifle' || kind === 'mg') { const n = kind === 'mg' ? 6 : 3; for (let i = 0; i < n; i++) F2.shots.push({ x0: mz[0], y0: mz[1], z0: mz[2], x1: tx + rnd(-8, 8), y1: ty + rnd(-8, 8), z1: tz + rnd(-4, 6), t: -i * (fly - 0.12) / n, dur: 0.12, kind: 0, arc: 0, col: tcol }); }
      else F2.shots.push({ x0: mz[0], y0: mz[1], z0: mz[2], x1: tx, y1: ty, z1: tz, t: 0, dur: fly, kind: kind === 'cannon' ? 1 : 2, arc: kind === 'shell' ? 68 : kind === 'charge' ? 34 : kind === 'rocket' ? 10 : 0, col: tcol });
    }
    const flyTime = kind => (kind === 'shell' ? 0.75 : kind === 'charge' ? 0.5 : kind === 'rocket' ? 0.4 : kind === 'cannon' ? 0.16 : 0.34);
    const shotKind = (a, d) => (a.type === 'engineer' && UNITS[d.type].fixed ? 'charge' : UNITS[a.type].shot);      // engineers throw demolition charges at gun towers
    function chargeFx(F2, tx, ty, tz) { flashAt(F2, tx, ty, tz + 4, 13); puff(F2, tx, ty, tz + 2, 8, ['#4a4448', '#6b6468', '#8a8480'], { spread: 12, sp: 22, up: 26, life: 0.7, size: 4, grow: 10 }); for (let i = 0; i < 8; i++) F2.parts.push({ kind: 3, x: tx, y: ty, z: tz + 4, vx: rnd(-90, 90), vy: rnd(-90, 90), vz: rnd(60, 170), t: 0, life: rnd(0.3, 0.6), c1: i % 2 ? '#ffe9a8' : '#8a8480', size: 1 }); }
    function shotSound(kind) { if (kind === 'rifle' || kind === 'mg') snd('shoot'); else if (kind === 'charge') snd('dash'); else { snd(kind === 'rocket' ? 'dash' : 'bump'); fx.shake(kind === 'rocket' ? 0.06 : 0.14); } }
    function hitFx(F2, tx, ty, tz) {
      for (let i = 0; i < 10; i++) F2.parts.push({ kind: 3, x: tx + rnd(-6, 6), y: ty + rnd(-6, 6), z: tz, vx: rnd(-68, 68), vy: rnd(-68, 68), vz: rnd(40, 140), t: 0, life: rnd(0.25, 0.5), c1: i % 2 ? '#ffe9a8' : '#ffb04a', size: 1 });
      puff(F2, tx, ty, tz + 2, 3, ['#8a8480'], { spread: 8, sp: 10, up: 16, life: 0.4, size: 3, grow: 8 });
    }
    /* the on-table version of a shot, used when battle scenes are off */
    function shotSteps(a, d, dmg, hpAfter, dead) {
      const ang = Math.atan2(d.y - a.y, d.x - a.x), kind = shotKind(a, d), m = unitModel(a.team, a.type), fly = flyTime(kind);
      seq.push({ dur: 0.24, on() { P.focus = a; if (m.tur) a.taim = ang; else a.aim = ang; } });
      seq.push({ dur: fly, on() { a.rec = kind === 'cannon' || kind === 'shell' ? 6 : 2; fireShot(F, kind, muzzle(a, ang), ang, ux(d), uy(d), 8 + d.lz, fly, a.team); shotSound(kind); } });
      seq.push({
        dur: dead ? 0.5 : 0.34, on() {
          d.shp = hpAfter; d.hurt = 0.25;
          hitFx(F, ux(d), uy(d), 8 + d.lz);
          if (kind === 'charge') { chargeFx(F, ux(d), uy(d), d.lz); fx.shake(0.25); }
          else if (a.type === 'flak' && isAir(d)) for (let i = 0; i < 3; i++) puff(F, ux(d) + rnd(-12, 12), uy(d) + rnd(-10, 10), d.lz + rnd(0, 12), 2, ['#3a3438', '#5a5458'], { spread: 4, sp: 8, up: 4, life: 0.55, size: 3, grow: 8 });
          pop(d, dmg >= 10 ? '-' + (Math.round(dmg) / 10).toFixed(1).replace('.0', '') : '0', dmg >= 10 ? '#ffd27a' : '#cfc7bb');
          if (dead) boom(d); else { snd('hit'); buzz(0.35, 0.5, 110); fx.shake(0.1); }
        }
      });
    }
    function scorch(ax, ay) { decal(ax, ay, d => { d.fillStyle = 'rgba(24,16,18,0.42)'; for (let i = 0; i < 30; i++) { const an = rnd(0, TAU), q = Math.sqrt(Math.random()) * 16; d.fillRect(Math.round(Math.cos(an) * q - 2), Math.round(Math.sin(an) * q - 2), 3 + (i % 3), 4); } }); }
    function boom(u) {
      const gi = ghosts.indexOf(u); if (gi >= 0) ghosts.splice(gi, 1);
      explode(F, unitModel(u.team, u.type), ux(u), uy(u), u.lz, u.face, u.tf, u.id);
      scorch(ux(u), uy(u));
      fx.shake(0.5); fx.flash('#ffd9a0', 0.16); snd('boom'); buzz(0.9, 0.7, 280);
    }

    /* ---------- battle scenes ---------- */
    function sceneProps(side, t) {
      const out = [], mx = x => (side ? 480 - x : x), kind = t.t, r = AG.u.rng(t.n * 7 + 3), V = t.T.building ? ownVar(t.owner) : VAR.n;
      const put = (id, x, y, a, bias) => out.push({ m: model(id), x: mx(x), y, a: side ? Math.PI - (a || 0) : (a || 0), bias: bias || 0, V });
      if (kind === 'woods') {
        const pine = vnoise(t.x * 0.4 + 3, t.y * 0.4) > 0.55, tree = () => 'tree' + (pine ? (r() < 0.75 ? 3 : 0) : (r() < 0.5 ? 0 : r() < 0.5 ? 1 : r() < 0.6 ? 2 : 3)) + Math.floor(r() * 3);
        for (const x of [20, 56, 92, 130, 170, 208]) put(tree(), x + r() * 10 - 5, 96 + r() * 14, Math.floor(r() * 8) * TAU / 8);
        for (const [x, y] of [[38, 150], [30, 214], [226, 128], [24, 300], [70, 306], [206, 304]]) put(tree(), x + r() * 8 - 4, y + r() * 6 - 3, Math.floor(r() * 8) * TAU / 8);
      } else if (kind === 'ridge') {
        for (const [x, y] of [[36, 96], [104, 104], [184, 94], [26, 306], [214, 310]]) put('ridge' + Math.floor(r() * 3), x, y, Math.floor(r() * 4) * TAU / 4);
      } else if (kind === 'town') { put('town', 62, 92, 0); put('town', 172, 98, Math.PI); }
      else if (kind === 'factory' || kind === 'depot') put(kind, 118, 96, 0);
      else if (kind === 'barracks') { put('barracks', 70, 92, 0); put('barracks', 186, 100, 0); }
      else if (kind === 'airfield') put('airfield', 150, 96, 0);
      else if (kind === 'hq') put('hq' + t.owner, 118, 102, 0);
      else if (kind === 'hill') { for (const [x, y] of [[30, 92], [86, 100], [150, 92], [212, 100]]) put('hill' + Math.floor(r() * 3), x, y, 0, -8); }
      else if (kind === 'grass') { for (const [x, y] of [[30, 96], [84, 102], [140, 94], [200, 100], [26, 300], [84, 310], [150, 304], [214, 310], [22, 160], [226, 236]]) { const k = Math.floor(r() * 3); put('grass' + k + '0', x, y, 0, -30); put('grass' + k + '1', x, y, 0, 30); } }
      return out;
    }
    function buildBattle(a, d, r, aHp, dHp) {
      const mkSide = (u, hp0, role) => {
        const t = B.tiles[u.y * w + u.x], side = u.team, m = unitModel(u.team, u.type), n0 = modelCount(u.type, hp0), n1 = modelCount(u.type, u.hp);
        const air = isAir(u), zs = air ? [34, 46, 26, 40, 30] : null;
        const face = side ? Math.PI - 0.22 : 0.22, models = FORM[n0].map((q, i) => ({ i, x: side ? 480 - q[0] : q[0], y: q[1] + (air ? 26 : 0), z: air ? zs[i] : t.t === 'hill' ? 8 : t.T.low ? -2 : 0, alive: true, doomed: false, hurt: 0, rec: 0, face, tf: face, taim: face, m }));
        const sp = air ? [] : sceneProps(side, t);
        if (!air && t.t === 'redoubt') for (const q of models) { sp.push({ m: model('redoubt0'), x: q.x, y: q.y, a: 0, bias: -30, V: VAR.n }); sp.push({ m: model('redoubt1'), x: q.x, y: q.y, a: 0, bias: 30, V: VAR.n }); }
        if (!air && t.t === 'grass') for (const q of models) { sp.push({ m: model('grass00'), x: q.x, y: q.y, a: 0, bias: -30, V: VAR.n }); sp.push({ m: model('grass01'), x: q.x, y: q.y, a: 0, bias: 30, V: VAR.n }); }
        if (!air && t.t === 'hill') for (const q of models) sp.push({ m: model('hill' + (q.i % 3)), x: q.x, y: q.y, a: 0, bias: -4, V: VAR.n });
        return { u, t, side, role, m, air, U: UNITS[u.type], hp0, hp1: Math.max(0, u.hp), show: hp0, n0, n1, models, props: sp, ground: null, items: [], bump: 0 };
      };
      const A = mkSide(a, aHp, 'Attacking'), D = mkSide(d, dHp, 'Defending'), bs = { a, d, r, A, D, sides: a.team === 0 ? [A, D] : [D, A], F: newFx(), ev: [], ei: 0, t: 0, tasks: [], skipped: false, step: null };
      const ev = (at, fn) => bs.ev.push({ at, fn });
      /* one side fires with everything it has left; the other loses `kills` models as its strength ticks from h0 to h1 */
      const volley = (from, to, t0, shooters, kills, h0, h1) => {
        const kind = shotKind(from.u, to.u), H = shooters.length, gap = Math.min(0.1, 0.42 / H), dir = from.side ? -1 : 1;
        const fly = kind === 'shell' ? 0.72 : kind === 'charge' ? 0.55 : kind === 'rocket' ? 0.36 : kind === 'cannon' ? 0.15 : 0.3;
        const lx = from.air ? dir * 24 : 0, lz = from.air ? -9 : 0;      // aircraft dip into a strafing run and fire at the bottom of it
        const alive = to.models.filter(q => !q.doomed), victims = alive.slice(alive.length - kills), others = alive.slice(0, alive.length - kills);
        for (const q of victims) q.doomed = true;
        const dieAt = victims.map((q, j) => Math.min(H - 1, Math.floor((j + 1) * H / kills) - 1));
        ev(t0 - 0.26, () => { for (const q of shooters) q.taim = from.side ? Math.PI : 0; });
        shooters.forEach((sh, i) => {
          const dying = victims.filter((q, j) => dieAt[j] === i), tg = dying[0] || others[i % (others.length || 1)] || victims[victims.length - 1], tf = t0 + i * gap;
          if (from.air) sh.dv = tf - 0.3;
          ev(tf, () => {
            const ang = from.side ? Math.PI : 0, m = sh.m, p = m.piv || [0, 0, 0], ca = Math.cos(sh.face), sa = Math.sin(sh.face);
            const pts = m.muzs ? m.muzs.map(q => [sh.x + lx + q[0] * ca - q[1] * sa, sh.y + q[0] * sa + q[1] * ca, q[2] + sh.z + lz]) : [[sh.x + lx + p[0] * ca - p[1] * sa + Math.cos(ang) * m.muz[0], sh.y + p[0] * sa + p[1] * ca + Math.sin(ang) * m.muz[0], m.muz[1] + sh.z + lz]];
            sh.rec = kind === 'cannon' || kind === 'shell' ? 6 : 2;
            pts.forEach((mz, j) => {
              if (kind === 'shell') {      // lobbed: out through the top of one panel, down into the other
                flashAt(bs.F, mz[0], mz[1], mz[2], 8); puff(bs.F, mz[0], mz[1], mz[2], 5, ['#d8d2c8'], { vx: dir * 24, sp: 12, up: 10, life: 0.4, size: 3, grow: 7 });
                bs.F.shots.push({ x0: mz[0], y0: mz[1], z0: mz[2], x1: mz[0] + dir * 90, y1: mz[1], z1: 330, t: 0, dur: 0.34, kind: 2, arc: 0, col: from.side ? '#ffb45a' : '#bff4ff' });
                bs.F.shots.push({ x0: tg.x - dir * 70, y0: tg.y, z0: 340, x1: tg.x, y1: tg.y, z1: 6 + tg.z, t: -0.36, dur: fly - 0.36, kind: 2, arc: 0, col: from.side ? '#ffb45a' : '#bff4ff' });
              } else if (kind === 'charge') { if (j < 2) bs.F.shots.push({ x0: mz[0], y0: mz[1], z0: mz[2] + 6, x1: tg.x + (j ? 10 : -8), y1: tg.y + (j ? 8 : -6), z1: 5 + tg.z, t: -j * 0.08, dur: fly - 0.08, kind: 2, arc: 60, col: '#ffd27a' }); }
              else fireShot(bs.F, kind === 'rifle' ? 'mg' : kind, mz, ang, tg.x + (j - (pts.length - 1) / 2) * 6, tg.y, 9 + tg.z, fly, from.side);
            });
            if (i % 2 === 0 || kind !== 'rifle') shotSound(kind);
            buzz(0.2, 0.3, 60);
          });
          ev(tf + fly, () => {
            hitFx(bs.F, tg.x, tg.y, 9 + tg.z);
            if (kind === 'charge') { chargeFx(bs.F, tg.x, tg.y, tg.z); fx.shake(0.3); snd('bump'); }
            else if (from.u.type === 'flak' && to.air) for (let b = 0; b < 3; b++) puff(bs.F, tg.x + rnd(-18, 18), tg.y + rnd(-12, 12), tg.z + rnd(-2, 14), 2, ['#3a3438', '#5a5458'], { spread: 4, sp: 8, up: 4, life: 0.6, size: 3, grow: 9 });
            to.show = Math.round(lerp(h0, h1, (i + 1) / H)); to.bump = 1;
            if (dying.length) { for (const q of dying) { q.alive = false; explode(bs.F, q.m, q.x, q.y, q.z, q.face, q.tf, q.i + 7); } fx.shake(0.4); fx.flash('#ffd9a0', 0.12); snd('boom'); buzz(0.9, 0.7, 240); }
            else { tg.hurt = 0.25; if (kind === 'shell' || kind === 'cannon' || kind === 'rocket') { puff(bs.F, tg.x, tg.y, 6 + tg.z, 5, ['#6b6468', '#8a8480'], { spread: 10, sp: 14, up: 18, life: 0.5, size: 4, grow: 8 }); fx.shake(0.15); } snd('hit'); buzz(0.35, 0.5, 100); }
          });
        });
        return t0 + (H - 1) * gap + fly;
      };
      let t = 0.66;
      t = volley(A, D, t, A.models.slice(), D.n0 - D.n1, D.hp0, D.hp1) + 0.42;
      if (r.countered && D.n1 > 0) t = volley(D, A, t + 0.3, D.models.filter(q => !q.doomed), A.n0 - A.n1, A.hp0, A.hp1) + 0.42;
      bs.ev.sort((p, q) => p.at - q.at);
      bs.tOut = t + 0.3; bs.dur = bs.tOut + 0.3;
      // everything the scene will draw is baked or painted a little at a time before it opens
      for (const sd of bs.sides) {
        const x0 = sd.side ? 233 : 10;
        bs.tasks.push(() => { sd.ground = groundPatch(sd.air ? 'sky' : sd.t.t, 236, 195, x0, 50); });
        for (const p of sd.props) bs.tasks.push(() => { frame(p.m.hull, p.V, yawFrame(p.a)); shadowFrame(p.m.hull, yawFrame(p.a)); });
        for (const ang of [sd.models[0].face, sd.side ? Math.PI : 0]) { bs.tasks.push(() => frame(sd.m.hull, VAR.n, yawFrame(ang))); if (sd.m.tur) bs.tasks.push(() => frame(sd.m.tur, VAR.n, yawFrame(ang))); }
      }
      return bs;
    }
    function prepBattle(bs, ms) { const t0 = performance.now(); while (bs.tasks.length && performance.now() - t0 < ms) bs.tasks.shift()(); }
    function battleSteps(a, d, r, aHp, dHp) {
      const bs = buildBattle(a, d, r, aHp, dHp), rate = P.quiet ? 1.6 : 1, ang = Math.atan2(d.y - a.y, d.x - a.x), m = unitModel(a.team, a.type);
      seq.push({ dur: 0.2, on() { P.focus = a; if (m.tur) a.taim = ang; else a.aim = ang; }, tick() { prepBattle(bs, 3); }, off() { prepBattle(bs, 1e9); } });
      seq.push({
        dur: bs.dur / rate, on() { P.bs = bs; bs.step = this; bs.rate = rate; snd('move'); },
        tick(k) { bs.t = k * bs.dur; while (bs.ei < bs.ev.length && bs.ev[bs.ei].at <= bs.t) bs.ev[bs.ei++].fn(); },
        off() {      // back to the table, which now shows what the scene decided
          P.bs = null; P.lastBs = P.t;
          for (const u of [d, a]) {
            const dmg = u === d ? r.deal : r.take;
            if (u === d || r.countered) pop(u, dmg >= 10 ? '-' + (Math.round(dmg) / 10).toFixed(1).replace('.0', '') : '0', dmg >= 10 ? '#ffd27a' : '#cfc7bb');
            u.shp = Math.max(0, u.hp);
            if (u.dead) { const gi = ghosts.indexOf(u); if (gi >= 0) ghosts.splice(gi, 1); scorch(ux(u), uy(u)); puff(F, ux(u), uy(u), 6, 7, ['#6b6468', '#4a4448'], { spread: 12, sp: 12, up: 18, life: 0.8, size: 4, grow: 8, lag: 0.04 }); }
          }
        }
      });
      seq.push({ dur: 0.12, off() { a.taim = null; d.taim = null; } });
    }
    function skipBattle() {
      const bs = P.bs; if (!bs || bs.skipped || bs.t >= bs.tOut) return;
      bs.skipped = true; bs.ei = bs.ev.length; bs.step.t = Math.max(bs.step.t, bs.tOut / bs.rate);
      bs.F.shots.length = 0;
      for (const sd of bs.sides) { sd.show = sd.hp1; for (const q of sd.models) if (q.doomed) q.alive = false; }
      snd('back');
    }
    const wantScene = () => opts.scenes && (!P.quiet || P.t - P.lastBs > 22);
    function animAttack(a, d) {
      const aHp = a.hp, dHp = d.hp, r = doAttack(B, a, d);
      if (r.dDead) ghosts.push(d);
      if (r.aDead) ghosts.push(a);
      if (wantScene()) return battleSteps(a, d, r, aHp, dHp);
      shotSteps(a, d, r.deal, d.hp, r.dDead);
      if (!r.dDead && r.countered) shotSteps(d, a, r.take, a.hp, r.aDead);
      seq.push({ dur: 0.12, off() { a.taim = null; d.taim = null; } });
    }

    /* ---------- capturing, building, raising ---------- */
    function animCapture(u) {
      const r = doCapture(B, u), t = r.t;
      seq.push({
        dur: 0.6, on() {
          P.focus = u; t.flash = 1;
          if (r.done) { snd('power'); buzz(0.5, 0.7, 220); pop(u, t.T.hq ? 'Headquarters taken!' : 'Captured!', ARMY[u.team].pale); sparks(F, t.x * TILE + HT, t.y * TILE + HT, 24, 14, [ARMY[u.team].pale], 80); }
          else { snd('coin'); buzz(0.2, 0.3, 90); pop(u, 'Capturing ' + (RULES.capture - t.cap) + '/' + RULES.capture, ARMY[u.team].pale); }
        }
      });
    }
    const dust = (t, n) => puff(F, t.x * TILE + HT, t.y * TILE + HT, 2, n, ['#d8d2c8', '#c9b78c'], { spread: 18, sp: 16, up: 6, life: 0.35, size: 2.4, grow: 6 });
    function animBuild(team, type, t) {
      const u = doBuild(B, team, type, t); u.grow = 0; u.dim = false;
      seq.push({ dur: 0.75, on() { P.focus = u; snd('spring'); }, tick(k) { u.grow = k; }, off() { u.grow = 1; snd('pickup'); dust(t, 5); } });
    }
    /* a building site is two props (far and near half) that remember which site they stand for */
    function showSite(t) {
      const cx = t.x * TILE + HT, cy = t.y * TILE + HT, V = ownVar(t.site.team);
      props.push({ m: model('site0'), x: cx, y: cy, a: 0, bias: -30, t, site: t.site, V, flag: t.site.team });
      props.push({ m: model('site1'), x: cx, y: cy, a: 0, bias: 30, t, site: t.site, V });
      decal(cx, cy, d => { for (let i = 0; i < 46; i++) { const an = rnd(0, TAU), q = Math.sqrt(Math.random()) * 22; d.fillStyle = i % 3 ? 'rgba(94,74,54,0.5)' : 'rgba(128,104,74,0.5)'; d.fillRect(Math.round(Math.cos(an) * q - 2), Math.round(Math.sin(an) * q - 2), 4, 3); } });
      dust(t, 6);
    }
    function clearSite(t, quiet) {
      let had = false;
      for (let i = props.length - 1; i >= 0; i--) if (props[i].site && props[i].t === t) { props.splice(i, 1); had = true; }
      if (had && !quiet) { dust(t, 8); pops.push({ x: t.x * TILE + HT, y: t.y * TILE + HT, z: 30, str: 'Site abandoned', col: '#e0b8a0', t: 0 }); snd('back'); }
    }
    /* once the table has caught up with the rules: a site whose squad left or fell is gone */
    function syncSites() { let gone = null; for (const p of props) if (p.site && p.t.site !== p.site && !(gone && gone.includes(p.t))) (gone || (gone = [])).push(p.t); if (gone) for (const t of gone) clearSite(t, false); }
    function animConstruct(u, kind) {
      const r = doConstruct(B, u, kind);
      seq.push({ dur: 0.55, on() { P.focus = u; showSite(r.t); pop(u, STRUCTS[kind].label + ' started', ARMY[u.team].pale); snd('coin'); buzz(0.3, 0.4, 120); } });
    }
    /* engineers mend the unit beside them: a shower of sparks, then the strength comes back */
    function animRepair(u, d) {
      const r = doRepair(B, u, d), ang = Math.atan2(d.y - u.y, d.x - u.x);
      seq.push({ dur: 0.22, on() { P.focus = u; u.aim = ang; } });
      seq.push({
        dur: 0.8, on() { snd('spring'); buzz(0.25, 0.4, 140); this.n = 0; },
        tick(k) {
          if (k * 9 < this.n) return; this.n++;
          const x = ux(d) + rnd(-12, 12), y = uy(d) + rnd(-9, 9), z = d.lz + rnd(4, 16);
          sparks(F, x, y, z, 3, ['#fff3c4', '#ffd27a', '#9fe8ff'], 46); flashAt(F, x, y, z, 2.4);
          if (this.n % 3 === 0) snd('tick');
        },
        off() { d.shp = d.hp; pop(d, '+' + r.healed, '#a8e6a0'); snd('pickup'); buzz(0.45, 0.3, 130); puff(F, ux(d), uy(d), d.lz + 4, 5, ['#d8f0c8', '#a8e6a0'], { spread: 12, sp: 8, up: 16, life: 0.5, size: 2, grow: 4, soft: 0.8 }); }
      });
      seq.push({ dur: 0.25 });
    }
    /* a finished structure drops into place slice by slice. A gun tower's builders hop out to the tile beside it */
    function raiseSteps(r) {
      const t = r.t, A = ARMY[r.unit.team], mv = r.kind === 'tower' ? r.moved : null, tx = mv ? mv.to % w : 0, ty = mv ? (mv.to / w) | 0 : 0;
      if (r.kind === 'tower') { r.unit.grow = 0; r.unit.dim = false; if (mv) { mv.u.vx = t.x; mv.u.vy = t.y; } }
      let mine = [];
      seq.push({
        dur: 0.95, on() {
          P.focus = r.unit; clearSite(t, true); snd('spring'); buzz(0.4, 0.3, 160);
          if (mv) mv.u.aim = Math.atan2(ty - t.y, tx - t.x);
          if (r.kind !== 'tower') { G.repaint(t.x, t.y); mine = tileProps(B, t, Math.random); for (const p of mine) { p.grow = 0; props.push(p); } }
        },
        tick(k) {
          if (r.kind === 'tower') r.unit.grow = k; else for (const p of mine) p.grow = k;
          if (mv) { const q = Math.min(1, k / 0.5); mv.u.vx = lerp(t.x, tx, q); mv.u.vy = lerp(t.y, ty, q); mv.u.hop = Math.sin(q * Math.PI) * 9; }
        },
        off() {
          if (mv) { mv.u.vx = mv.u.x; mv.u.vy = mv.u.y; mv.u.hop = 0; }
          if (r.kind === 'tower') r.unit.grow = 1; else for (const p of mine) { p.grow = 1; p.strip = null; }
          dust(t, 9); snd('pickup'); buzz(0.6, 0.5, 180); fx.shake(0.12);
          pops.push({ x: t.x * TILE + HT, y: t.y * TILE + HT, z: 44, str: (r.kind === 'tower' ? A.units.tower : STRUCTS[r.kind].label) + ' raised', col: A.pale, t: 0 });
        }
      });
      seq.push({ dur: 0.35 });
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
      for (const r of info.raised || []) raiseSteps(r);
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
      if (a.act === 'attack' && a.e && !a.e.dead && canHit(B, u, u.x, u.y, a.e)) animAttack(u, a.e);
      else if (a.act === 'capture') animCapture(u);
      else if (a.act === 'construct' && canConstruct(B, u).includes(a.kind)) animConstruct(u, a.kind);
      else if (a.act === 'repair' && a.e && !a.e.dead && repairTargets(B, u, u.x, u.y).includes(a.e)) animRepair(u, a.e);
      else u.ready = false;
      seq.push({ dur: 0.1 });
    }
    P.begin = function () { if (P.started) return; P.started = true; turnBanner(startTurn(B)); };
    P.turn = function () { };          // the table used to turn; kept so old test scripts still run

    /* ---------- the player's hand ---------- */
    /* could u, firing from (fx, fy), hit something standing on tile n? An enemy there is put to the real test; an
       empty tile is judged as if a vehicle stood on it (range with height, hollows, line of fire) */
    function hitsTile(u, fx, fy, n) {
      const e = B.occ[n]; if (e && e.team !== u.team) return canHit(B, u, fx, fy, e);
      const U = UNITS[u.type], x = n % w, y = (n / w) | 0, d = dist(fx, fy, x, y);
      if (d < U.rmin || d > rmaxAt(B, u, fx, fy)) return false;
      if (d <= 1 || U.indirect || U.mt === 'air') return true;
      const ft = B.tiles[fy * w + fx].T;
      return !(B.tiles[n].T.low && !ft.high) && lineClear(B, fx, fy, x, y, !!ft.high);
    }
    function rangeOf(u) {       // where a unit can stop, and what it could really hit from there
      const R = reach(B, u), mv = new Uint8Array(N), atk = new Uint8Array(N), U = UNITS[u.type];
      for (let n = 0; n < N; n++) if (R.cost[n] >= 0 && canStop(B, u, n)) mv[n] = 1;
      const from = U.indirect ? u.y * w + u.x : -1;
      for (let n = 0; n < N; n++) {
        if (from >= 0 ? n !== from : !mv[n]) continue;
        const x0 = n % w, y0 = (n / w) | 0, rm = rmaxAt(B, u, x0, y0);
        for (let dy = -rm; dy <= rm; dy++) for (let dx = -rm; dx <= rm; dx++) { const q = Math.abs(dx) + Math.abs(dy), x = x0 + dx, y = y0 + dy; if (q >= U.rmin && q <= rm && x >= 0 && y >= 0 && x < w && y < h && !atk[y * w + x] && hitsTile(u, x0, y0, y * w + x)) atk[y * w + x] = 1; }
      }
      return { u, R, mv, atk };
    }
    /* while a move is being chosen: which enemies could be hit from the tile under the cursor, and, with the cursor
       on an enemy that cannot be attacked, the reason why */
    function hover() {
      const s = P.sel; if (!s || P.mode !== 'move') return;
      const u = s.u, U = UNITS[u.type], n = cur.y * w + cur.x, e = B.occ[n];
      s.hot = null; s.why = '';
      if (s.mv[n] && (!U.indirect || n === s.from)) s.hot = targetsFrom(B, u, cur.x, cur.y);
      else if (e && e.team !== u.team) {
        if (attackFrom(s, e) >= 0) s.hot = [e];
        else s.why = blockedWhy(s, e);
      }
    }
    /* the enemy e is near enough to shoot at from somewhere the unit can stop, yet cannot be hit: the rule in the way */
    function blockedWhy(s, e) {
      const u = s.u, U = UNITS[u.type], rm = U.rmax + 1;
      if (!DMG[u.type][e.type]) return whyNot(B, u, u.x, u.y, e);
      for (let dy = -rm; dy <= rm; dy++) for (let dx = -rm; dx <= rm; dx++) {
        const x = e.x + dx, y = e.y + dy; if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const n = y * w + x; if (U.indirect ? n !== s.from : !s.mv[n]) continue;
        const q = whyNot(B, u, x, y, e); if (q && q !== 'Out of range') return q;
      }
      return U.indirect && dist(u.x, u.y, e.x, e.y) < U.rmin ? 'Too close for a field gun' : 'Out of reach';
    }
    /* for a unit that stays where it is: the first enemy within range that cannot be hit, and why */
    function nearMiss(u, skip) {
      const U = UNITS[u.type], rm = rmaxAt(B, u, u.x, u.y);
      for (const q of B.units) { if (q.team === u.team || (skip && skip.includes(q))) continue; const d = dist(u.x, u.y, q.x, q.y); if (d < U.rmin || d > rm) continue; const why = whyNot(B, u, u.x, u.y, q); if (why) return ARMY[q.team].units[q.type] + ': ' + why.toLowerCase(); }
      return '';
    }
    /* can this unit still do something this turn? A gun tower with nothing in range cannot */
    const canAct = u => u.ready && (!UNITS[u.type].fixed || targetsFrom(B, u, u.x, u.y).length > 0);
    function select(u) {
      const s = rangeOf(u); s.from = u.y * w + u.x; s.path = [s.from]; s.face0 = u.face;
      if (UNITS[u.type].fixed) {      // a tower cannot move: straight to its targets
        s.targets = targetsFrom(B, u, u.x, u.y);
        if (!s.targets.length) { P.insp = s; snd('back'); return say(nearMiss(u) || 'No target in range'); }
        P.sel = s; P.insp = null; s.direct = true; s.fixed = true; snd('select'); return aimAt(0);
      }
      P.sel = s; P.insp = null; P.mode = 'move'; snd('select'); updatePath(); hover();
    }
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
    /* the tile to attack e from: where the path already ends if that works, else the cheapest good firing position */
    function attackFrom(s, e) {
      const u = s.u, U = UNITS[u.type];
      if (U.indirect) return canHit(B, u, u.x, u.y, e) ? s.from : -1;
      const last = s.path[s.path.length - 1];
      if (s.mv[last] && canHit(B, u, last % w, (last / w) | 0, e)) return last;
      let best = -1, bv = 1e9; const rm = U.rmax + 1;
      for (let dy = -rm; dy <= rm; dy++) for (let dx = -rm; dx <= rm; dx++) {
        const x = e.x + dx, y = e.y + dy; if (x < 0 || y < 0 || x >= w || y >= h || Math.abs(dx) + Math.abs(dy) > rm) continue;
        const n = y * w + x; if (!s.mv[n] || !canHit(B, u, x, y, e)) continue;
        const T = B.tiles[n].T, v = s.R.cost[n] - coverOf(T, u.type) * 0.6 - (Math.abs(dx) + Math.abs(dy) > 1 ? 2.5 : 0) - (T.high ? 1.5 : 0);
        if (v < bv) { bv = v; best = n; }
      }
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
      s.direct = false; s.mend = false; s.hot = null; s.why = '';
      if (e && s.targets.includes(e)) { s.direct = true; return aimAt(s.targets.indexOf(e)); }
      const it = [];
      if (s.targets.length) it.push({ id: 'attack', label: 'Attack' });
      if (U.capture && t.T.building && t.owner !== u.team) it.push({ id: 'capture', label: 'Capture' });
      if (repairTargets(B, u, u.x, u.y).length) it.push({ id: 'repair', label: 'Repair' });
      const lead = it.length;
      if (constructOptions(B, u).length) it.push({ id: 'raise', label: 'Build' });
      it.push({ id: 'wait', label: 'Wait' });
      // an enemy close enough to shoot at that still cannot be hit: say why
      const note = U.indirect && moved ? '' : nearMiss(u, s.targets);
      P.mode = 'action'; P.menu = { kind: 'action', items: it, idx: lead ? 0 : it.length - 1, u, note };
    }
    function aimAt(i) { const s = P.sel, e = s.targets[i]; s.ti = i; s.fc = s.mend ? null : forecast(B, s.u, s.u.x, s.u.y, e); P.mode = 'target'; P.menu = null; cur.x = e.x; cur.y = e.y; }
    function undoMove() {
      const s = P.sel, u = s.u;
      moveUnit(B, u, s.from % w, (s.from / w) | 0); u.vx = u.x; u.vy = u.y; u.aim = s.face0; u.face = s.face0;
      P.menu = null; P.mode = 'move'; s.path = [s.from]; cur.x = u.x; cur.y = u.y; snd('back'); hover();
    }
    function finishUnit() { const s = P.sel; settle(B, s.u, s.from); P.sel = null; P.menu = null; P.mode = 'idle'; cur.x = s.u.x; cur.y = s.u.y; }
    const scenesLabel = () => 'Battle scenes: ' + (opts.scenes ? 'On' : 'Off');
    function openField() { P.menu = { kind: 'field', items: [{ id: 'end', label: 'End turn' }, { id: 'scenes', label: scenesLabel() }, { id: 'help', label: 'How to play' }, { id: 'no', label: 'Back' }], idx: 0 }; snd('select'); }
    function askEnd() {
      let left = 0; for (const u of B.units) if (u.team === B.turn && canAct(u)) left++;
      if (!left) { snd('select'); return doEnd(); }
      P.menu = { kind: 'confirm', items: [{ id: 'end', label: 'End turn' }, { id: 'no', label: 'Keep playing' }], idx: 1, note: left + (left === 1 ? ' unit' : ' units') + ' can still act' }; snd('select');
    }
    function menuPick(it) {
      const m = P.menu;
      if (m.kind === 'build') {
        if (B.funds[B.turn] < UNITS[it.id].cost) { snd('back'); return say('Not enough credits'); }
        P.menu = null; snd('select'); return animBuild(B.turn, it.id, m.tile);
      }
      if (m.kind === 'raise') {
        const op = constructOptions(B, P.sel.u).find(q => q.kind === it.id);
        if (!op || !op.ok) { snd('back'); return say(op ? op.why : 'Cannot build here'); }
        const u = P.sel.u; snd('select'); finishUnit(); return animConstruct(u, it.id);
      }
      snd('select');
      if (it.id === 'end') return doEnd();
      if (it.id === 'scenes') { opts.scenes = !opts.scenes; it.label = scenesLabel(); if (o.onOpts) o.onOpts(); return; }
      if (it.id === 'help') { P.menu = null; P.help = true; HELP_PAGE = 0; return; }
      if (it.id === 'no') { P.menu = null; return; }
      if (it.id === 'attack') return aimAt(0);
      if (it.id === 'repair') { const s = P.sel; s.mend = true; s.targets = repairTargets(B, s.u, s.u.x, s.u.y); return aimAt(0); }
      if (it.id === 'raise') { P.menu = { kind: 'raise', items: constructOptions(B, m.u).map(q => ({ id: q.kind, ok: q.ok, why: q.why })), idx: 0, u: m.u, back: m }; return; }
      if (it.id === 'capture') { const u = P.sel.u; finishUnit(); return animCapture(u); }
      if (it.id === 'wait') { const u = P.sel.u; finishUnit(); u.ready = false; }
    }
    function cycle(dir) {      // jump the cursor to the next (or previous) unit that can still act
      const list = B.units.filter(u => u.team === B.turn && canAct(u));
      if (!list.length) { snd('back'); return say('No unit left to move'); }
      const i = list.indexOf(B.occ[cur.y * w + cur.x]), u = list[i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length];
      cur.x = u.x; cur.y = u.y; snd('move');
      if (P.mode === 'move') { P.sel = null; P.mode = 'idle'; }
    }
    function input(ctl, dt) {
      const nv = nav(ctl, dt);
      if (P.help) { helpTurn(ctl, nv); if (ctl.hit.a || ctl.hit.b) { P.help = false; snd('back'); } return; }
      if (P.menu) {
        const m = P.menu;
        if (nv.y) { m.idx = (m.idx + nv.y + m.items.length) % m.items.length; snd('tick'); }
        if (ctl.hit.a) menuPick(m.items[m.idx]);
        else if (ctl.hit.b) { if (m.kind === 'action') undoMove(); else if (m.back) { P.menu = m.back; snd('back'); } else { P.menu = null; snd('back'); } }
        return;
      }
      if (P.mode === 'target') {
        const s = P.sel;
        if ((nv.x || nv.y) && s.targets.length > 1) { aimAt((s.ti + (nv.x > 0 || nv.y > 0 ? 1 : s.targets.length - 1)) % s.targets.length); snd('tick'); }
        if (ctl.hit.a) { const u = s.u, e = s.targets[s.ti], mend = s.mend; finishUnit(); snd('select'); if (mend) animRepair(u, e); else animAttack(u, e); }
        else if (ctl.hit.b) {
          if (s.fixed) { P.sel = null; P.mode = 'idle'; cur.x = s.u.x; cur.y = s.u.y; snd('back'); }
          else if (s.direct) undoMove(); else { cur.x = s.u.x; cur.y = s.u.y; openAction(null); snd('back'); }
        }
        return;
      }
      if (nv.x || nv.y) {
        const nx = clamp(cur.x + nv.x, 0, w - 1), ny = clamp(cur.y + nv.y, 0, h - 1);
        if (nx !== cur.x || ny !== cur.y) { cur.x = nx; cur.y = ny; snd('tick'); if (P.mode === 'move') { updatePath(); hover(); } }
      }
      const n = cur.y * w + cur.x, occ = B.occ[n], t = B.tiles[n];
      if (ctl.hit.x || ctl.hit.rb) cycle(1);
      else if (ctl.hit.lb) cycle(-1);
      else if (ctl.hit.y) { if (P.mode === 'move') { P.sel = null; P.mode = 'idle'; } askEnd(); }
      else if (ctl.hit.a) {
        if (P.mode === 'move') {
          const s = P.sel, u = s.u;
          if (occ && occ.team !== u.team) { const from = attackFrom(s, occ); if (from < 0) { hover(); snd('back'); say(s.why || 'Out of reach'); } else go(from, occ); }
          else if (s.mv[n]) go(n, null);
          else if (occ && occ.team === u.team && occ.ready) select(occ);
          else { snd('back'); say(occ ? 'That tile is taken' : 'Too far'); }
        } else if (occ && occ.team === B.turn) { if (occ.ready) select(occ); else openField(); }
        else if (occ) { P.insp = P.insp && P.insp.u === occ ? null : rangeOf(occ); snd('select'); }
        else if (t.T.builds && t.owner === B.turn) { P.menu = { kind: 'build', items: t.T.builds.map(k => ({ id: k })), idx: 0, tile: t }; snd('select'); }
        else openField();
      } else if (ctl.hit.b) {
        if (P.mode === 'move') { cur.x = P.sel.u.x; cur.y = P.sel.u.y; P.sel = null; P.mode = 'idle'; snd('back'); }
        else if (P.insp) { P.insp = null; snd('back'); }
      }
    }

    /* ---------- per-frame ---------- */
    P.update = function (dt, ctl) {
      P.t += dt; CLOCK = P.t; if (P.noteT > 0) P.noteT -= dt;
      const quick = (ctl && ctl.rt > 0.4) || P.fast ? 4 : 1;
      if (P.bs && ctl && (ctl.hit.a || ctl.hit.b)) skipBattle();
      runSeq(dt * quick);
      if (B.over && !P.ending) { P.ending = true; P.sel = null; P.menu = null; P.insp = null; P.mode = 'idle'; seq.push({ dur: 1.5, off() { P.done = true; } }); }
      if (!seq.length && !B.over && P.started) {
        syncSites();
        for (const u of B.units) u.dim = u.team === B.turn && !u.ready;
        if (P.auto[B.turn]) aiAct(); else if (ctl) input(ctl, dt);
      }
      // units ease towards where the rules say they are facing and standing
      for (let g = 0; g < 2; g++) for (const u of g ? ghosts : B.units) {
        const f0 = u.face;
        if (u.aim !== undefined && u.aim !== null) u.face = turnTo(u.face, u.aim, dt * 11 * quick);
        if (u.type === 'fighter') { let df = u.face - f0; df -= Math.round(df / TAU) * TAU; u.bank = damp(u.bank || 0, clamp(df / Math.max(dt, 1e-3) * 0.09, -0.42, 0.42), df ? 14 : 4, dt); }      // fighters roll into their turns
        u.tf = turnTo(u.tf, u.taim !== undefined && u.taim !== null ? u.taim : u.face, dt * 9 * quick);
        u.rec = Math.max(0, u.rec - dt * 18);
        if (u.hurt > 0) u.hurt -= dt;
        const t = B.tiles[clamp(Math.round(u.vy), 0, h - 1) * w + clamp(Math.round(u.vx), 0, w - 1)], air = isAir(u);
        u.lz = damp(u.lz, standZ(u), air ? 5 : 12, dt); u.bo = damp(u.bo, t.T.building && !air ? 1 : 0, 12, dt);
      }
      for (const t of B.tiles) if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 2);
      cur.vx = damp(cur.vx, cur.x, 22, dt); cur.vy = damp(cur.vy, cur.y, 22, dt);
      fxStep(F, dt, quick);
      if (P.bs) {
        const bs = P.bs, q = quick * bs.rate;
        fxStep(bs.F, dt * q, 1);
        for (const sd of bs.sides) {
          if (sd.bump > 0) sd.bump = Math.max(0, sd.bump - dt * q * 4);
          for (const m of sd.models) { m.tf = turnTo(m.tf, m.taim, dt * 7 * q); m.rec = Math.max(0, m.rec - dt * 16 * q); if (m.hurt > 0) m.hurt -= dt * q; }
        }
      }
      for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; if (pops[i].t > 1.3) pops.splice(i, 1); }
      // chimneys
      P.smokeT -= dt;
      if (P.smokeT <= 0) {
        P.smokeT = 0.32;
        for (const p of props) if (p.m.smoke && p.t.owner >= 0) for (const sm of p.m.smoke) {
          if (Math.random() < 0.45) continue;
          const v = p.m.hull.v, lx = sm[0] - (v.w - 1) / 2, ly = sm[1] - (v.l - 1) / 2, ca = Math.cos(p.a), sa = Math.sin(p.a);
          F.parts.push({ kind: 1, x: p.x + lx * ca - ly * sa, y: p.y + lx * sa + ly * ca, z: sm[2], vx: rnd(2, 8), vy: rnd(-3, 1), vz: rnd(10, 18), t: 0, life: rnd(1.4, 2.4), c1: Math.random() < 0.5 ? '#a9a39c' : '#8d8782', size: rnd(2, 3.2), grow: 4.8, soft: 0.7 });
        }
      }
    };

    /* ---------- drawing ---------- */
    function tileSet(c, set, fill, edge) {
      c.fillStyle = fill;
      for (let n = 0; n < N; n++) if (set[n]) c.fillRect((n % w) * TILE + 2, ((n / w) | 0) * TILE + 2, TILE - 4, TILE - 4);
      c.fillStyle = edge;
      for (let n = 0; n < N; n++) {
        if (!set[n]) continue;
        const x = n % w, y = (n / w) | 0, X = x * TILE, Y = y * TILE;
        if (x === 0 || !set[n - 1]) c.fillRect(X, Y, 2, TILE);
        if (x === w - 1 || !set[n + 1]) c.fillRect(X + TILE - 2, Y, 2, TILE);
        if (y === 0 || !set[n - w]) c.fillRect(X, Y, TILE, 2);
        if (y === h - 1 || !set[n + w]) c.fillRect(X, Y + TILE - 2, TILE, 2);
      }
    }
    function brackets(c, X, Y, g2, col, L) {      // four corner marks around a tile, in ground space
      const a = -g2, b2 = TILE + g2;
      for (let pass = 0; pass < 2; pass++) {
        const th = pass ? 3.2 : 6.4, off = pass ? 0 : -1.6; c.fillStyle = pass ? col : 'rgba(34,20,22,0.9)';
        for (const [px, py, sx, sy] of [[a, a, 1, 1], [b2, a, -1, 1], [a, b2, 1, -1], [b2, b2, -1, -1]]) {
          c.fillRect(X + px + (sx > 0 ? off : -L - off - (pass ? 0 : 1.6)), Y + py + (sy > 0 ? off : -th - off), L + (pass ? 0 : 3.2), th);
          c.fillRect(X + px + (sx > 0 ? off : -th - off), Y + py + (sy > 0 ? off : -L - off - (pass ? 0 : 1.6)), th, L + (pass ? 0 : 3.2));
        }
      }
    }
    function drawGround(c) {
      const bw = G.gw * S, bh = G.gh * S;
      c.imageSmoothingEnabled = true; c.drawImage(tableC, 0, 0, W, H); c.imageSmoothingEnabled = false;
      // the board's shadow on the table, its thin dark edge, then its painted top
      c.fillStyle = 'rgba(8,5,10,0.45)'; c.fillRect(BX - 8, BY - 2, bw + 16, bh + 12);
      c.fillStyle = '#1a1210'; c.fillRect(BX - 4, BY - 4, bw + 8, bh + 8); c.fillStyle = '#4a352b'; c.fillRect(BX - 2, BY - 2, bw + 4, bh + 4);
      c.drawImage(G.c, BX, BY, bw, bh);
      const g = P.t * 0.5;
      c.globalAlpha = 0.35 + 0.3 * Math.sin(g); c.drawImage(G.glint[0], BX + Math.round(Math.sin(g * 0.7) * 1.5) * S, BY, bw, bh);
      c.globalAlpha = 0.35 + 0.3 * Math.sin(g + Math.PI); c.drawImage(G.glint[1], BX - Math.round(Math.sin(g * 0.6 + 1) * 1.5) * S, BY, bw, bh);
      c.globalAlpha = 1; c.drawImage(G.dec, BX, BY, bw, bh);
      c.save(); c.translate(BX, BY); c.scale(S, S * SQ);
      if (P.hudOn) {
        const pulse = 0.5 + 0.5 * Math.sin(P.t * 4);
        if (P.insp) { tileSet(c, P.insp.atk, 'rgba(226,70,54,0.2)', 'rgba(255,120,96,0.75)'); tileSet(c, P.insp.mv, rgba(ARMY[P.insp.u.team].col, 0.22), rgba(ARMY[P.insp.u.team].pale, 0.7)); }
        const s = P.sel;
        if (s && (P.mode === 'move' || P.mode === 'busy')) {
          const only = new Uint8Array(N); for (let n = 0; n < N; n++) only[n] = s.atk[n] && (!s.mv[n] || (B.occ[n] && B.occ[n].team !== s.u.team)) ? 1 : 0;
          tileSet(c, only, 'rgba(226,70,54,' + (0.2 + pulse * 0.08) + ')', 'rgba(255,128,100,0.85)');
          tileSet(c, s.mv, 'rgba(255,236,170,' + (0.2 + pulse * 0.08) + ')', 'rgba(255,244,200,0.9)');
          if (s.path.length > 1 && P.mode === 'move') {
            const pt = i => [(s.path[i] % w) * TILE + HT, ((s.path[i] / w) | 0) * TILE + HT], L = s.path.length, a = pt(L - 2), e = pt(L - 1), ang = Math.atan2(e[1] - a[1], e[0] - a[0]);
            for (let pass = 0; pass < 2; pass++) {
              c.lineJoin = 'round'; c.lineCap = 'round'; c.lineWidth = pass ? 8 : 14; c.strokeStyle = c.fillStyle = pass ? '#fff6d8' : 'rgba(40,24,20,0.9)';
              c.beginPath(); c.moveTo(pt(0)[0], pt(0)[1]); for (let i = 1; i < L - 1; i++) c.lineTo(pt(i)[0], pt(i)[1]); c.lineTo(e[0] - Math.cos(ang) * 10, e[1] - Math.sin(ang) * 10); c.stroke();
              const r = pass ? 14 : 19; c.beginPath(); c.moveTo(e[0] + Math.cos(ang) * (pass ? 8 : 12), e[1] + Math.sin(ang) * (pass ? 8 : 12)); c.lineTo(e[0] - Math.cos(ang) * 10 + Math.cos(ang + 1.57) * r, e[1] - Math.sin(ang) * 10 + Math.sin(ang + 1.57) * r); c.lineTo(e[0] - Math.cos(ang) * 10 + Math.cos(ang - 1.57) * r, e[1] - Math.sin(ang) * 10 + Math.sin(ang - 1.57) * r); c.closePath(); c.fill();
            }
          }
        }
        if (s && P.mode === 'target') {
          if (s.fixed) tileSet(c, s.atk, 'rgba(226,70,54,0.12)', 'rgba(255,128,100,0.6)');
          const only = new Uint8Array(N); for (const e of s.targets) only[e.y * w + e.x] = 1;
          if (s.mend) tileSet(c, only, 'rgba(110,200,120,' + (0.25 + pulse * 0.15) + ')', 'rgba(190,240,170,0.95)'); else tileSet(c, only, 'rgba(226,70,54,' + (0.25 + pulse * 0.15) + ')', 'rgba(255,140,110,0.95)');
        }
        // what could really be hit from the tile the cursor is on
        if (s && P.mode === 'move' && s.hot) for (const e of s.hot) brackets(c, e.x * TILE, e.y * TILE, -3 + pulse * 2, '#ff8e6e', 10);
      }
      // capture rings on the ground
      for (const t of B.tiles) {
        if (!t.T.building) continue;
        const X = t.x * TILE + HT, Y = t.y * TILE + HT;
        if (t.cap < RULES.capture && t.by) { const u = B.units.find(q => q.id === t.by); if (u) { c.lineWidth = 5; c.strokeStyle = 'rgba(20,14,18,0.8)'; c.beginPath(); c.arc(X, Y, 23.5, 0, TAU); c.stroke(); c.lineWidth = 3.4; c.strokeStyle = ARMY[u.team].pale; c.beginPath(); c.arc(X, Y, 23.5, -Math.PI / 2, -Math.PI / 2 + TAU * (RULES.capture - t.cap) / RULES.capture); c.stroke(); } }
        if (t.flash > 0) { c.fillStyle = 'rgba(255,244,210,' + t.flash * 0.5 + ')'; c.fillRect(t.x * TILE, t.y * TILE, TILE, TILE); }
      }
      // whoever the computer is moving, so the eye can follow its turn
      if (P.hudOn && !human() && P.focus && !P.focus.dead && !P.banner && !P.bs) brackets(c, P.focus.vx * TILE, P.focus.vy * TILE, 1.2, ARMY[B.turn].pale, 9);
      // cursor brackets
      if (P.hudOn && human() && P.started && !B.over && !P.menu) brackets(c, cur.vx * TILE, cur.vy * TILE, 1.2 + Math.sin(P.t * 5) * 1.2, P.mode === 'target' ? (P.sel && P.sel.mend ? '#b4f0a4' : '#ff9a7a') : '#fff2c4', 14);
      c.restore();
    }
    function drawUnit(c, u, x, y) {
      const m = unitModel(u.team, u.type), V = u.dim && !u.dead ? VAR.d : VAR.n, a = u.face, ta = u.tf;
      y -= Math.round(u.lz + (u.hop || 0) + (isAir(u) && u.grow >= 1 ? Math.sin(P.t * 2.2 + u.id * 1.3) * 1.4 : 0)) * S;
      if (u.ready && u.team === B.turn && human() && !seq.length && P.started && canAct(u)) y -= Math.sin(P.t * 4.5 + u.id * 1.7) > 0.3 ? 2 : 0;
      const rx = x, ry = y;
      if (u.grow < 1) {      // assembled slice by slice, each one dropping into place
        for (const M of m.tur ? [m.hull, m.tur] : [m.hull]) {
          const isT = M === m.tur, k = yawFrame(isT ? ta : a), key = isT ? 'st' : 'sh';
          if (!u[key] || u[key].k !== k) u[key] = sliceStrip(M, VAR.n, k);
          let ox = 0, oy = 0;
          if (isT) { const q = yawFrame(a) * TAU / YAWS, p = m.piv; ox = (p[0] * Math.cos(q) - p[1] * Math.sin(q)) * S; oy = ((p[0] * Math.sin(q) + p[1] * Math.cos(q)) * SQ - p[2]) * S; }
          drawGrowing(c, M, u[key], x + ox, y + oy, S, u.grow, isT ? 0.55 : 0, isT ? 0.45 : 0.7);
        }
        return;
      }
      const roll = u.bank && Math.abs(u.bank) > 0.03 ? u.bank : 0;      // a banking fighter: the wing inside the turn dips
      if (roll) { c.save(); c.translate(Math.round(x), Math.round(y)); c.transform(1, -roll * Math.sin(a), 0, 1 + roll * Math.cos(a) / SQ, 0, 0); x = 0; y = 0; }
      blitUnit(c, m, V, a, ta, x, y, S, u.rec);
      if (u.hurt > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, u.hurt * 4) * 0.55; blitUnit(c, m, VAR.n, a, ta, x, y, S, u.rec); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
      if (roll) { c.restore(); x = rx; y = ry; }
      const st = strength(u.shp);
      if (st < 10 && !u.dead && P.hudOn) {
        const bx = Math.round(x + 18), by = Math.round(y - 2);
        c.fillStyle = 'rgba(22,16,22,0.95)'; c.fillRect(bx - 2, by - 2, 32, 32); c.fillStyle = ARMY[u.team].deep; c.fillRect(bx, by, 28, 28);
        c.fillStyle = ARMY[u.team].col; c.fillRect(bx, by, 28, 3);
        gfx.text(c, String(Math.max(1, st)), bx + 14, by + 16, 24, '#fff', 'center', 'ui', 700);
      }
    }
    function drawFlag(c, fx2, fy, A, ph) {
      c.fillStyle = '#1c161e'; c.fillRect(fx2 - 2, fy - 36, 4, 38); c.fillStyle = '#d9d2c4'; c.fillRect(fx2 - 1, fy - 35, 2, 35);
      for (let i = 0; i < 4; i++) { const wv = Math.round(Math.sin(P.t * 5 - i * 0.9 + ph) * 2); c.fillStyle = '#1c161e'; c.fillRect(fx2 + 1 + i * 5, fy - 37 + wv, 7, 17); c.fillStyle = i % 2 ? A.col : A.pale; c.fillRect(fx2 + 2 + i * 5, fy - 36 + wv, 5, 15); c.fillStyle = A.deep; c.fillRect(fx2 + 2 + i * 5, fy - 27 + wv, 5, 3); }
    }
    function drawProp(c, p, x, y) {
      const k = yawFrame(p.a), M = p.m.hull, V = p.V || (p.bld ? ownVar(p.t.owner) : VAR.n);
      if (p.grow !== undefined && p.grow < 1) { if (!p.strip) p.strip = sliceStrip(M, V, k); drawGrowing(c, M, p.strip, x, y, S, p.grow, 0, 1); return; }
      if (p.t.t === 'woods' && B.occ[p.t.n] && !isAir(B.occ[p.t.n])) { const u = B.occ[p.t.n]; proj(ux(u), uy(u)); if (y > PY - 6 && Math.abs(x - PX) < 76) c.globalAlpha = 0.38; }
      blit(c, M, V, k, x, y, S);
      c.globalAlpha = 1;
      const team = p.flag !== undefined ? p.flag : p.bld ? p.t.owner : -1;
      if (team >= 0 && p.m.pole) {       // the owner's flag
        const v = M.v, q = k * TAU / YAWS, pl = p.m.pole, ox = pl[0] - (v.w - 1) / 2, oy = pl[1] - (v.l - 1) / 2;
        drawFlag(c, Math.round(x + (ox * Math.cos(q) - oy * Math.sin(q)) * S), Math.round(y + ((ox * Math.sin(q) + oy * Math.cos(q)) * SQ - pl[2]) * S), ARMY[team], p.x);
      }
    }
    function drawPops(c) {
      for (const q of pops) {
        proj(q.x, q.y); const y = PY - (q.z + q.t * 28) * S, a = clamp((1.3 - q.t) * 3, 0, 1), sz = q.str.length > 5 ? 28 : 38;
        c.globalAlpha = a; c.font = '700 ' + sz + 'px ' + gfx.FONT_UI; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 7; c.lineJoin = 'round'; c.strokeStyle = 'rgba(26,18,24,0.95)';
        const X = clamp(PX, BX + 110, W - BX - 110); c.strokeText(q.str, X, y); c.fillStyle = q.col; c.fillText(q.str, X, y); c.globalAlpha = 1;
      }
    }
    P.draw = function (c, hud) {
      P.hudOn = hud !== false && !P.quiet;
      drawGround(c);
      // gather everything that stands on the table, then shadows, then the stacks back to front
      let n = 0;
      const put = (key, kind, ref, x, y) => { let it = pool[n]; if (!it) it = pool[n] = { key: 0, kind: 0, ref: null, x: 0, y: 0 }; it.key = key; it.kind = kind; it.ref = ref; it.x = x; it.y = y; n++; };
      for (const p of props) { proj(p.x, p.y); const y = PY - (p.bld ? 8 : 0); put(y + p.bias, 0, p, PX, y); }
      // aircraft fly over everything on the table: they sort after all that stands on the ground, far to near
      for (let g = 0; g < 2; g++) for (const u of g ? ghosts : B.units) { proj(ux(u), uy(u)); const y = PY + u.bo * 18; put(y + 1 + (isAir(u) ? 1e5 : 0), 1, u, PX, y); }
      items.length = 0; for (let i = 0; i < n; i++) items.push(pool[i]);
      items.sort((a, b) => a.key - b.key);
      c.save(); c.beginPath(); c.rect(BX, BY - 4, G.gw * S, G.gh * S + 8); c.clip();      // shadows stay on the board
      for (const it of items) {
        if (it.kind === 0) { if (it.ref.grow === undefined || it.ref.grow >= 1) blitShadow(c, it.ref.m.hull, yawFrame(it.ref.a), it.x, it.y, S); }
        else { const u = it.ref; if (u.grow < 1) continue; if (isAir(u)) blitUnitShadow(c, unitModel(u.team, u.type), u.face, u.tf, it.x, it.y, S, u.lz); else blitUnitShadow(c, unitModel(u.team, u.type), u.face, u.tf, it.x, it.y - u.lz * S, S); }
      }
      c.restore();
      for (const it of items) { if (it.kind === 0) drawProp(c, it.ref, it.x, it.y); else drawUnit(c, it.ref, it.x, it.y); }
      fxDraw(c, F, MV);
      drawPops(c);
      // a marker floating over the cursor's tile, so it is never lost behind a building
      if (P.hudOn && human() && P.started && !B.over && !seq.length && !P.menu) {
        proj(cur.vx * TILE + HT, cur.vy * TILE + HT);
        const t = B.tiles[cur.y * w + cur.x], u = B.occ[cur.y * w + cur.x], top = u ? unitModel(u.team, u.type).top + Math.max(0, u.lz) : t.T.hq ? TOPS.hq : TOPS[t.t] || (t.site ? 24 : 4);
        const X = Math.round(PX), Y = Math.max(BY - 30, Math.round(PY + (u && t.T.building && !isAir(u) ? 18 : 0) - (top + 8) * S - Math.abs(Math.sin(P.t * 4)) * 8));
        c.fillStyle = 'rgba(30,18,22,0.95)'; c.beginPath(); c.moveTo(X - 15, Y - 19); c.lineTo(X + 15, Y - 19); c.lineTo(X, Y + 3); c.closePath(); c.fill();
        c.fillStyle = P.mode === 'target' ? '#ff9a7a' : '#fff2c4'; c.beginPath(); c.moveTo(X - 10, Y - 16); c.lineTo(X + 10, Y - 16); c.lineTo(X, Y - 2); c.closePath(); c.fill();
      }
      c.imageSmoothingEnabled = true; c.drawImage(gradeC, 0, 0, W, H); c.imageSmoothingEnabled = false;
      if (P.hudOn) drawHud(c);
      else if (P.quiet && P.started) { const A = ARMY[B.turn]; c.fillStyle = 'rgba(14,10,16,0.7)'; c.fillRect(W - 470, H - 60, 470, 60); gfx.text(c, 'DAY ' + B.day + '  \u00b7  ' + A.name, W - 36, H - 30, 24, A.pale, 'right', 'ui', 700); }
      if (P.bs) drawBattle(c);
      if (P.hudOn && P.help) drawHelp(c);
    };

    /* ---------- the battle scene ---------- */
    function panelPath(c, side) { const q = PANEL[side]; c.beginPath(); c.moveTo(q[0][0], q[0][1]); for (let i = 1; i < 4; i++) c.lineTo(q[i][0], q[i][1]); c.closePath(); }
    function drawBattle(c) {
      const bs = P.bs, e0 = clamp(Math.min(bs.t / 0.3, (bs.dur - bs.t) / 0.3), 0, 1), e = e0 * e0 * (3 - 2 * e0);
      c.fillStyle = 'rgba(10,7,14,' + 0.62 * e + ')'; c.fillRect(0, 0, W, H);
      c.imageSmoothingEnabled = false;
      for (const sd of bs.sides) {
        const side = sd.side, off = Math.round((side ? 1 : -1) * (1 - e) * 1010), A = ARMY[sd.u.team], x0 = side ? 932 : 40;
        BV.ox = off;
        c.save(); c.translate(off, 0);
        panelPath(c, side); c.fillStyle = 'rgba(8,5,10,0.5)'; c.save(); c.translate(0, 10); c.fill(); c.restore();
        c.save(); panelPath(c, side); c.clip(); c.translate(-off, 0);
        if (sd.ground) c.drawImage(sd.ground, x0 + off, 150, 236 * 4, 195 * 4);
        // everything on this side, far to near: shadows first, then the stacks
        const it = sd.items; it.length = 0;
        for (const p of sd.props) it.push(p);
        for (const m of sd.models) if (m.alive) it.push(m);
        it.sort((p, q) => (p.y + (p.bias || 0) / 3) - (q.y + (q.bias || 0) / 3));
        if (!sd.air) for (const p of it) { pj(BV, p.x, p.y); if (p.alive) blitUnitShadow(c, p.m, p.face, p.tf, PX, PY - p.z * 4, 4); else blitShadow(c, p.m.hull, yawFrame(p.a), PX, PY, 4); }
        for (const p of it) {
          pj(BV, p.x, p.y);
          if (!p.alive) { blit(c, p.m.hull, p.V, yawFrame(p.a), PX, PY, 4); continue; }
          PY -= (p.z + (sd.air ? Math.round(Math.sin(bs.t * 2.4 + p.i * 1.9) * 1.5) : 0)) * 4;
          if (p.dv !== undefined) { const dk = (bs.t - p.dv) / 0.75; if (dk > 0 && dk < 1) { const ds = Math.sin(dk * Math.PI); PX += Math.round((side ? -1 : 1) * ds * 24) * 4; PY += Math.round(ds * 9) * 4; } }
          const jx = p.hurt > 0 ? Math.round(Math.sin(bs.t * 90 + p.i) * 3) : 0;
          blitUnit(c, p.m, VAR.n, p.face, p.tf, PX + jx, PY, 4, p.rec);
          if (p.hurt > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, p.hurt * 4) * 0.6; blitUnit(c, p.m, VAR.n, p.face, p.tf, PX + jx, PY, 4, p.rec); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
        }
        c.restore();
        // name plate along the top, in the army's colours
        c.save(); panelPath(c, side); c.clip();
        c.fillStyle = 'rgba(16,12,18,0.86)'; c.fillRect(0, 150, W, 88); c.fillStyle = A.col; c.fillRect(0, 150, W, 6); c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, 238, W, 4);
        const U = sd.U, tx = side ? 1850 : 70, al = side ? 'right' : 'left', sx = side ? 1040 : 840, st = sd.show <= 0 ? 0 : strength(sd.show), st0 = strength(sd.hp0);
        gfx.text(c, A.units[sd.u.type], tx, 186, 34, A.pale, al, 'ui', 700);
        gfx.text(c, sd.role + '  \u00b7  ' + U.label + '  \u00b7  ' + (sd.air ? 'In the air' : (sd.t.T.building ? (sd.t.owner < 0 ? 'Neutral ' : ARMY[sd.t.owner].short + ' ') : '') + sd.t.T.name), tx, 220, 21, '#d6cbb9', al, 'ui', 500);
        const cvx = side ? 1300 : 520;
        gfx.text(c, sd.air ? 'No cover' : 'Cover', cvx, 186, 21, '#cfc3b0', 'left', 'ui', 500); if (!sd.air) pips(c, cvx + 70, 186, coverOf(sd.t.T, sd.u.type), 4, '#b9d98a');
        const bw = 92, bh = 64, by = 164 - sd.bump * 4;
        c.fillStyle = 'rgba(22,16,22,0.95)'; c.fillRect(sx - 3, by - 3, bw + 6, bh + 6); c.fillStyle = sd.bump > 0.4 ? '#f4ead8' : A.deep; c.fillRect(sx, by, bw, bh); c.fillStyle = A.col; c.fillRect(sx, by, bw, 5);
        gfx.text(c, String(st), sx + bw / 2, by + 37, 46, sd.bump > 0.4 ? '#2a1c1c' : '#fff', 'center', 'ui', 700);
        if (st !== st0) gfx.text(c, 'was ' + st0, side ? sx + bw + 16 : sx - 16, by + 34, 22, '#ffb7a6', side ? 'left' : 'right', 'ui', 700);
        else gfx.text(c, 'strength', side ? sx + bw + 16 : sx - 16, by + 34, 21, '#cfc3b0', side ? 'left' : 'right', 'ui', 500);
        c.restore();
        panelPath(c, side); c.lineWidth = 4; c.strokeStyle = 'rgba(20,14,18,0.95)'; c.stroke(); c.lineWidth = 2; c.strokeStyle = rgba(A.pale, 0.55); c.stroke();
        c.restore();
      }
      BV.ox = 0;
      if (e >= 1) {      // what flies and bursts crosses from one panel to the other
        c.save(); c.beginPath();
        for (const q of PANEL) { c.moveTo(q[0][0], q[0][1] + 92); c.lineTo(q[1][0] - 7, q[1][1] + 92); c.lineTo(q[2][0], q[2][1]); c.lineTo(q[3][0], q[3][1]); c.closePath(); }
        c.clip(); fxDraw(c, bs.F, BV); c.restore();
      }
      if (P.hudOn && e >= 1 && !bs.skipped) hints(c, W / 2, 980, [['A', 'Skip'], ['RT', 'Hold to speed up']], 'center');
    }

    /* ---------- HUD ---------- */
    function drawHud(c) {
      const A = ARMY[B.turn], me = human();
      // top strip: whose day it is, the player's purse, both armies at a glance
      c.fillStyle = 'rgba(14,11,17,0.9)'; c.fillRect(0, 0, W, BY - 6); c.fillStyle = A.col; c.fillRect(0, BY - 8, W, 2);
      c.fillStyle = A.col; rr(c, 24, 14, 10, 40, 5); c.fill();
      gfx.text(c, 'DAY ' + B.day, 48, 35, 32, '#fff3d6', 'left', 'display');
      c.font = '800 32px ' + gfx.FONT_DISPLAY; const dw = c.measureText('DAY ' + B.day).width;
      gfx.text(c, A.name, 48 + dw + 28, 36, 24, A.pale, 'left', 'ui', 700);
      gfx.text(c, 'Funds', 610, 36, 21, '#cfc3b0', 'left', 'ui', 500);
      gfx.text(c, B.funds[0] + ' cr', 680, 35, 30, '#ffe2a0', 'left', 'ui', 700);
      c.font = '700 30px ' + gfx.FONT_UI; const fw = c.measureText(B.funds[0] + ' cr').width;
      gfx.text(c, '+' + income(B, 0) + ' a day', 680 + fw + 18, 36, 21, '#cfc3b0', 'left', 'ui', 500);
      let x = W - 24;
      for (let t = 1; t >= 0; t--) {
        const R = ARMY[t], str = countBuildings(B, t) + ' buildings  \u00b7  ' + countUnits(B, t) + ' units';
        c.font = '500 21px ' + gfx.FONT_UI; const w1 = c.measureText(str).width; gfx.text(c, str, x, 36, 21, '#e9dfcf', 'right', 'ui', 500); x -= w1 + 14;
        c.font = '700 24px ' + gfx.FONT_UI; const w2 = c.measureText(R.short).width; gfx.text(c, R.short, x, 36, 24, t === B.turn ? '#fff' : '#cfc3b0', 'right', 'ui', 700); x -= w2 + 12;
        c.fillStyle = R.col; c.fillRect(x - 20, 25, 20, 20); c.strokeStyle = 'rgba(20,14,18,0.9)'; c.lineWidth = 2; c.strokeRect(x - 20, 25, 20, 20); x -= 20 + 44;
      }
      // bottom strip for the prompts
      c.fillStyle = 'rgba(14,11,17,0.9)'; c.fillRect(0, BY + G.gh * S + 6, W, H);
      if (!P.started) return;
      // what is under the cursor
      if (me && !B.over && !P.banner && !P.bs && !(P.menu && (P.menu.kind === 'build' || P.menu.kind === 'raise'))) drawInfo(c);
      // menus
      if (P.menu) {
        const m = P.menu;
        if (m.kind === 'build') drawBuild(c, m);
        else if (m.kind === 'raise') drawRaise(c, m);
        else {
          c.font = '700 22px ' + gfx.FONT_UI;
          let x2, y; const mw2 = m.kind === 'confirm' ? 380 : m.kind === 'field' ? 340 : Math.max(270, m.note ? c.measureText(m.note).width + 48 : 0), mh2 = m.items.length * 56 + 24 + (m.note ? 44 : 0);
          if (m.kind === 'action') { proj(ux(m.u), uy(m.u)); x2 = PX + 76; y = PY - 60 - mh2 / 2; if (x2 + mw2 > W - 30) x2 = PX - 76 - mw2; } else { x2 = W / 2 - mw2 / 2; y = H / 2 - mh2 / 2 - 40; }
          x2 = clamp(x2, 30, W - mw2 - 30); y = clamp(y, BY + 10, H - mh2 - 90);
          panel(c, x2, y, mw2, mh2, 0.93);
          if (m.note) gfx.text(c, m.note, x2 + mw2 / 2, y + 34, m.kind === 'action' ? 22 : 24, '#ffd9a0', 'center', 'ui', 700);
          m.items.forEach((it, i) => {
            const yy = y + 12 + (m.note ? 44 : 0) + i * 56, on = i === m.idx;
            if (on) { rr(c, x2 + 10, yy, mw2 - 20, 52, 9); c.fillStyle = rgba(A.col, 0.3); c.fill(); c.strokeStyle = A.pale; c.lineWidth = 2; c.stroke(); }
            gfx.text(c, it.label, x2 + 30, yy + 27, 28, on ? '#fff' : '#d6cbb9', 'left', 'ui', 700);
          });
        }
      }
      if (P.mode === 'target' && P.sel && !P.bs) drawForecast(c);
      if (P.mode === 'move' && P.sel && P.sel.why && me && !P.menu) {      // why the enemy under the cursor cannot be attacked
        proj(cur.vx * TILE + HT, cur.vy * TILE + HT);
        c.font = '700 22px ' + gfx.FONT_UI; const tw = c.measureText(P.sel.why).width + 40, x0 = clamp(PX - tw / 2, 30, W - tw - 30), y0 = clamp(PY + 58, BY + 10, H - 150);
        panel(c, x0, y0, tw, 44, 0.92, 10); gfx.text(c, P.sel.why, x0 + tw / 2, y0 + 23, 22, '#ffb7a6', 'center', 'ui', 700);
      }
      // turn banner
      if (P.banner) {
        const b = P.banner, R = ARMY[b.team], k = b.k, a = clamp(Math.min(k * 6, (1 - k) * 5), 0, 1), slide = (1 - Math.min(1, k * 5)) * 120;
        c.globalAlpha = a; c.fillStyle = 'rgba(16,12,18,0.86)'; c.fillRect(0, 430, W, 190); c.fillStyle = R.col; c.fillRect(0, 430, W, 6); c.fillRect(0, 614, W, 6);
        gfx.text(c, 'DAY ' + b.day, W / 2 - 40 - slide, 496, 76, '#fff3d6', 'right', 'display');
        gfx.text(c, R.name, W / 2 + 20 + slide, 482, 44, R.pale, 'left', 'ui', 700);
        gfx.text(c, 'Income +' + Math.round(b.inc * clamp((k - 0.15) / 0.45, 0, 1)) + ' cr' + (b.half ? '  (half pay for moving first)' : ''), W / 2 + 20 + slide, 532, 30, '#ffe2a0', 'left', 'ui', 700);
        gfx.text(c, b.team === 0 && me ? 'Your orders' : P.auto[b.team] && !P.auto[1 - b.team] ? 'The enemy is moving' : '', W / 2, 586, 24, '#cfc3b0', 'center', 'ui', 500);
        c.globalAlpha = 1;
      }
      if (P.noteT > 0) { c.font = '700 26px ' + gfx.FONT_UI; const nw = Math.max(440, c.measureText(P.note).width + 60); c.globalAlpha = clamp(P.noteT * 3, 0, 1); panel(c, W / 2 - nw / 2, BY + 20, nw, 56, 0.9); gfx.text(c, P.note, W / 2, BY + 49, 26, '#ffd9a0', 'center', 'ui', 700); c.globalAlpha = 1; }
      // prompts
      const Y0 = H - 34;
      if (P.help || P.bs) return;
      if (!me) hints(c, W / 2, Y0, [['RT', 'Hold to fast-forward']], 'center');
      else if (P.menu) hints(c, W / 2, Y0, [['A', 'Choose'], ['B', 'Back']], 'center');
      else if (P.mode === 'target') hints(c, W / 2, Y0, P.sel && P.sel.mend ? [['A', 'Repair'], ['B', 'Back'], ['LS', 'Other units']] : [['A', 'Fire'], ['B', 'Back'], ['LS', 'Other targets']], 'center');
      else if (P.mode === 'move') hints(c, W / 2, Y0, [['A', 'Move here'], ['B', 'Cancel']], 'center');
      else hints(c, W / 2, Y0, [['A', 'Select'], ['LB', 'Previous unit'], ['RB', 'Next unit'], ['Y', 'End turn'], ['RT', 'Faster']], 'center');
    }
    function pips(c, x, y, n, of, col) { const st = of > 5 ? 17 : 20; for (let i = 0; i < of; i++) { c.fillStyle = i < n ? col : 'rgba(255,255,255,0.14)'; c.fillRect(x + i * st, y - 8, st - 5, 16); } }
    const TAGS = [['high', 'High ground: +1 range, fires over woods and buildings', '#ffe2a0'], ['low', 'Hollow: safe from distant direct fire', '#a8d8e6'], ['hide', 'Hides troops on foot', '#b9e6a0'], ['blocks', 'Blocks line of fire', '#f0b090']];
    function drawInfo(c) {
      const n = cur.y * w + cur.x, u = B.occ[n], t = B.tiles[n], tags = TAGS.filter(q => t.T[q[0]]);
      proj(cur.vx * TILE + HT, cur.vy * TILE + HT);
      const pw = 640, ph = (u ? 292 : 150) + tags.length * 28 + (tags.length ? 4 : 0) + (t.site ? 64 : 0), left = !(PX < 740 && PY > BY + G.gh * S - ph - 110), x = left ? BX + 10 : W - BX - 10 - pw, y = BY + G.gh * S - 10 - ph;
      panel(c, x, y, pw, ph);
      let ty = y + 34;
      if (u) {
        const U = UNITS[u.type], R = ARMY[u.team], m = unitModel(u.team, u.type), rm = rmaxAt(B, u, u.x, u.y);
        rr(c, x + 16, y + 16, 150, 150, 10); c.fillStyle = 'rgba(64,74,44,0.9)'; c.fill(); c.strokeStyle = rgba(R.col, 0.8); c.lineWidth = 2; c.stroke();
        c.save(); rr(c, x + 17, y + 17, 148, 148, 9); c.clip(); c.imageSmoothingEnabled = false; blitUnit(c, m, VAR.n, P.t * 0.7, P.t * 0.7, x + 91, y + 112 + (m.top > 26 ? 18 : 0), 3, 0); c.restore();
        const tx = x + 184;
        gfx.text(c, R.units[u.type], tx, ty, 28, R.pale, 'left', 'ui', 700);
        gfx.text(c, U.label + '  \u00b7  ' + R.short, tx, ty + 34, 21, '#cfc3b0', 'left', 'ui', 500);
        gfx.text(c, 'Strength', tx, ty + 70, 21, '#e9dfcf', 'left', 'ui', 500); pips(c, tx + 92, ty + 70, strength(u.hp), 10, R.col);
        gfx.text(c, (U.fixed ? 'Fixed gun' : MOVES[U.mt] + ', move ' + U.move) + (rm > 1 ? ', range ' + U.rmin + '-' + rm + (rm > U.rmax ? ' from this height' : rm < U.rmax ? ' from this hollow' : '') : ''), tx, ty + 104, 21, rm > U.rmax ? '#ffe2a0' : '#e9dfcf', 'left', 'ui', 500);
        const mu = matchups(u.type);
        gfx.text(c, 'Beats ' + mu.beats, tx, ty + 136, 21, '#b9e6a0', 'left', 'ui', 500);
        gfx.text(c, 'Loses to ' + mu.fears, tx, ty + 166, 21, '#f0a090', 'left', 'ui', 500);
        ty = y + 226;
      }
      const own = t.T.building ? (t.owner < 0 ? 'Neutral ' : ARMY[t.owner].short + ' ') : '', air = u && isAir(u), foot = u && UNITS[u.type].mt === 'foot';
      gfx.text(c, own + t.T.name, x + 22, ty, 26, '#fff3d6', 'left', 'ui', 700);
      // cover, for troops on foot and for vehicles; the row that counts for the unit standing here is the bright one
      gfx.text(c, 'Cover', x + 22, ty + 38, 21, '#cfc3b0', 'left', 'ui', 500);
      gfx.text(c, 'troops', x + 92, ty + 38, 19, !u || foot ? '#e9dfcf' : '#8f877c', 'left', 'ui', 500); pips(c, x + 156, ty + 38, t.T.cover, 4, !u || foot ? '#b9d98a' : '#73835c');
      gfx.text(c, 'vehicles', x + 252, ty + 38, 19, !u || (!foot && !air) ? '#e9dfcf' : '#8f877c', 'left', 'ui', 500); pips(c, x + 334, ty + 38, t.T.coverV, 4, !u || (!foot && !air) ? '#b9d98a' : '#73835c');
      if (air) gfx.text(c, 'none in the air', x + 430, ty + 38, 19, '#e9dfcf', 'left', 'ui', 500);
      const cs = ['foot', 'wheels', 'tracks'].map(k => MOVES[k].replace('On foot', 'Foot') + ' ' + (t.T.cost[k] || '\u2013')).join('  ');
      const does = t.T.builds ? 'Builds ' + t.T.builds.map(k => PLURAL[k].toLowerCase()).join(', ') + (t.T.repairAir ? '; repairs aircraft' : '') : 'Pays ' + t.T.income + ' cr a day' + (t.T.repair ? ', repairs ground units' : '');
      if (!u) gfx.text(c, t.T.building && t.cap < RULES.capture ? 'Being captured: ' + (RULES.capture - t.cap) + ' of ' + RULES.capture : t.T.building ? does : 'Move cost:  ' + cs, x + 22, ty + 76, 21, '#e9dfcf', 'left', 'ui', 500);
      else gfx.text(c, t.T.building && t.cap < RULES.capture ? 'Capture ' + (RULES.capture - t.cap) + ' of ' + RULES.capture : '', x + pw - 22, ty + 38, 21, '#ffd9a0', 'right', 'ui', 700);
      tags.forEach((q, i) => { const yy = ty + (u ? 74 : 112) + i * 28; c.fillStyle = q[2]; c.fillRect(x + 22, yy - 6, 10, 10); gfx.text(c, q[1], x + 42, yy, 20, q[2], 'left', 'ui', 500); });
      if (t.site) wrap(c, STRUCTS[t.site.kind].label + ' under construction: stands at the start of ' + (t.site.team === 0 && !P.auto[0] ? 'your' : ARMY[t.site.team].short + "'s") + ' next turn if the engineers are still here.', x + 22, y + ph - 60, pw - 44, 27, 21, '#ffd9a0', 700);
    }
    function drawForecast(c) {
      const s = P.sel, e = s.targets[s.ti], u = s.u, f = s.fc;
      proj(ux(e), uy(e));
      const pw = 380, ph = s.mend ? 132 : 190; let x = PX + 84, y = PY - ph - 40;
      if (x + pw > W - 30) x = PX - 84 - pw; x = clamp(x, 30, W - pw - 30); y = clamp(y, BY + 10, H - ph - 100);
      panel(c, x, y, pw, ph, 0.94);
      if (s.mend) {
        const st = strength(e.hp), to = Math.min(10, st + RULES.repair);
        gfx.text(c, 'REPAIR', x + 22, y + 30, 21, '#a8e6a0', 'left', 'ui', 700);
        gfx.text(c, ARMY[e.team].units[e.type], x + 22, y + 70, 24, ARMY[e.team].pale, 'left', 'ui', 700);
        gfx.text(c, 'Strength ' + st + '  \u2192  ' + to, x + 22, y + 104, 24, '#e9dfcf', 'left', 'ui', 500);
        return;
      }
      gfx.text(c, 'ATTACK FORECAST', x + 22, y + 30, 21, '#ffcf8a', 'left', 'ui', 700);
      const at = B.tiles[u.y * w + u.x].T, dt = B.tiles[e.y * w + e.x].T;
      if (at.high && !dt.high && !isAir(u) && !isAir(e)) gfx.text(c, 'firing down +10%', x + pw - 22, y + 30, 19, '#ffe2a0', 'right', 'ui', 700);
      gfx.text(c, 'You deal', x + 22, y + 76, 24, '#e9dfcf', 'left', 'ui', 500);
      gfx.text(c, (f.deal / 10).toFixed(1), x + pw - 150, y + 76, 36, f.deal >= e.hp ? '#ffe27a' : '#fff', 'right', 'ui', 700);
      gfx.text(c, f.deal >= e.hp ? 'destroyed' : 'of ' + strength(e.hp), x + pw - 138, y + 78, 21, '#cfc3b0', 'left', 'ui', 500);
      gfx.text(c, 'You take', x + 22, y + 124, 24, '#e9dfcf', 'left', 'ui', 500);
      gfx.text(c, (f.take / 10).toFixed(1), x + pw - 150, y + 124, 36, f.take > 0 ? '#ff9a7a' : '#a8e6a0', 'right', 'ui', 700);
      gfx.text(c, f.take > 0 ? 'of ' + strength(u.hp) : 'no return fire', x + pw - 138, y + 126, 21, '#cfc3b0', 'left', 'ui', 500);
      gfx.text(c, ARMY[e.team].units[e.type] + (isAir(e) ? ' in the air' : ' in ' + dt.name.toLowerCase()), x + 22, y + 164, 21, ARMY[e.team].pale, 'left', 'ui', 500);
    }
    /* a big turning model in a framed window */
    function showcase(c, x, y, pw, ph, R, draw) {
      rr(c, x, y, pw, ph, 14); c.fillStyle = 'rgba(64,74,44,0.9)'; c.fill(); c.strokeStyle = rgba(R.col, 0.7); c.lineWidth = 2; c.stroke();
      c.save(); rr(c, x + 1, y + 1, pw - 2, ph - 2, 13); c.clip(); c.imageSmoothingEnabled = false; draw(); c.restore();
    }
    function drawBuild(c, m) {
      const team = B.turn, R = ARMY[team], x = 330, y = 200, pw = 1260, ph = 640, funds = B.funds[team];
      c.fillStyle = 'rgba(10,8,14,0.45)'; c.fillRect(0, 0, W, H);
      panel(c, x, y, pw, ph, 0.95, 20);
      gfx.text(c, m.tile.T.name.toUpperCase(), x + 40, y + 54, 38, '#ffe9bf', 'left', 'display');
      gfx.text(c, 'Funds ' + funds + ' cr', x + pw - 40, y + 54, 30, '#ffe2a0', 'right', 'ui', 700);
      m.items.forEach((it, i) => {
        const U = UNITS[it.id], yy = y + 104 + i * 98, on = i === m.idx, ok = funds >= U.cost;
        rr(c, x + 30, yy, 560, 88, 12); c.fillStyle = on ? rgba(R.col, 0.28) : 'rgba(255,255,255,0.04)'; c.fill(); if (on) { c.strokeStyle = R.pale; c.lineWidth = 2.5; c.stroke(); }
        c.globalAlpha = ok ? 1 : 0.45;
        c.save(); rr(c, x + 32, yy + 2, 130, 84, 10); c.clip(); c.imageSmoothingEnabled = false; const um = unitModel(team, it.id); blitUnit(c, um, VAR.n, 0.5, 0.5, x + 92, yy + 60 + (um.top > 24 ? 10 : 0), 2, 0); c.restore();
        gfx.text(c, R.units[it.id], x + 172, yy + 30, 28, '#fff', 'left', 'ui', 700);
        gfx.text(c, U.label, x + 172, yy + 62, 21, '#cfc3b0', 'left', 'ui', 500);
        gfx.text(c, U.cost + ' cr', x + 566, yy + 44, 30, ok ? '#ffe2a0' : '#e08a7a', 'right', 'ui', 700);
        c.globalAlpha = 1;
      });
      const it = m.items[m.idx], U = UNITS[it.id], px = x + 640, um = unitModel(team, it.id);
      showcase(c, px, y + 104, 580, 300, R, () => { blitUnitShadow(c, um, P.t * 0.6, P.t * 0.6, px + 290, y + 310, 5); blitUnit(c, um, VAR.n, P.t * 0.6, P.t * 0.6, px + 290, y + 310, 5, 0); });
      gfx.text(c, R.units[it.id], px, y + 446, 34, R.pale, 'left', 'ui', 700);
      gfx.text(c, MOVES[U.mt] + ', move ' + U.move + '   \u00b7   Range ' + (U.rmin === U.rmax ? U.rmin : U.rmin + '-' + U.rmax) + (U.capture ? '   \u00b7   Captures buildings' : U.build ? '   \u00b7   Builds and repairs' : ''), px, y + 490, 24, '#e9dfcf', 'left', 'ui', 500);
      const mu = matchups(it.id);
      gfx.text(c, 'Beats ' + (mu.beats || 'nothing outright'), px, y + 526, 24, '#b9e6a0', 'left', 'ui', 500);
      gfx.text(c, 'Loses to ' + mu.fears, px, y + 558, 24, '#f0a090', 'left', 'ui', 500);
      wrap(c, U.role, px, y + 594, 570, 30, 22, '#e9dfcf', 500);
    }
    /* what engineers can raise where they stand */
    function structArt(c, kind, team, sx, sy, s, a) {
      if (kind === 'tower') { const um = unitModel(team, 'tower'); blitUnitShadow(c, um, 0, a, sx, sy, s); blitUnit(c, um, VAR.n, 0, a, sx, sy, s, 0); }
      else if (kind === 'redoubt') { blitShadow(c, model('redoubt1').hull, 0, sx, sy, s); blit(c, model('redoubt0').hull, VAR.n, 0, sx, sy, s); const um = unitModel(team, 'rifle'); blitUnit(c, um, VAR.n, team ? Math.PI : 0, 0, sx, sy, s, 0); blit(c, model('redoubt1').hull, VAR.n, 0, sx, sy, s); }
      else { const M = model(kind).hull; blitShadow(c, M, 0, sx, sy, s); blit(c, M, ownVar(team), 0, sx, sy, s); }
    }
    const STRUCT_SUB = { redoubt: 'Earthworks', tower: 'Gun tower', depot: 'Supply yard', barracks: 'Trains troops', factory: 'Builds vehicles', airfield: 'Builds aircraft' };
    function drawRaise(c, m) {
      const team = B.turn, R = ARMY[team], x = 330, y = 136, pw = 1260, ph = 800, funds = B.funds[team];
      c.fillStyle = 'rgba(10,8,14,0.45)'; c.fillRect(0, 0, W, H);
      panel(c, x, y, pw, ph, 0.95, 20);
      gfx.text(c, 'BUILD', x + 40, y + 54, 38, '#ffe9bf', 'left', 'display');
      gfx.text(c, R.units[m.u.type] + ' on ' + B.tiles[m.u.y * w + m.u.x].T.name.toLowerCase(), x + 200, y + 56, 24, '#cfc3b0', 'left', 'ui', 500);
      gfx.text(c, 'Funds ' + funds + ' cr', x + pw - 40, y + 54, 30, '#ffe2a0', 'right', 'ui', 700);
      m.items.forEach((it, i) => {
        const Sx = STRUCTS[it.id], yy = y + 100 + i * 92, on = i === m.idx, big = it.id !== 'redoubt' && it.id !== 'tower';
        rr(c, x + 30, yy, 560, 84, 12); c.fillStyle = on ? rgba(R.col, 0.28) : 'rgba(255,255,255,0.04)'; c.fill(); if (on) { c.strokeStyle = R.pale; c.lineWidth = 2.5; c.stroke(); }
        c.globalAlpha = it.ok ? 1 : 0.45;
        c.save(); rr(c, x + 32, yy + 2, 124, 80, 10); c.clip(); c.imageSmoothingEnabled = false; structArt(c, it.id, team, x + 94, yy + (big ? 40 : it.id === 'redoubt' ? 48 : 66), 2, team ? Math.PI : 0); c.restore();
        gfx.text(c, it.id === 'tower' ? R.units.tower : Sx.label, x + 172, yy + 28, 28, '#fff', 'left', 'ui', 700);
        gfx.text(c, STRUCT_SUB[it.id], x + 172, yy + 60, 21, '#cfc3b0', 'left', 'ui', 500);
        gfx.text(c, Sx.cost + ' cr', x + 566, yy + 42, 30, funds >= Sx.cost ? '#ffe2a0' : '#e08a7a', 'right', 'ui', 700);
        c.globalAlpha = 1;
      });
      const it = m.items[m.idx], Sx = STRUCTS[it.id], px = x + 640, big = it.id !== 'redoubt' && it.id !== 'tower';
      showcase(c, px, y + 100, 580, 300, R, () => structArt(c, it.id, team, px + 290, y + (it.id === 'redoubt' ? 270 : big ? 318 : 330), 4, P.t * 0.6));
      gfx.text(c, it.id === 'tower' ? R.units.tower + '  \u00b7  ' + Sx.label : Sx.label, px, y + 440, 32, R.pale, 'left', 'ui', 700);
      let ly = y + 480; ly += wrap(c, Sx.role, px, ly, 570, 30, 23, '#e9dfcf', 500) * 30 + 4;
      if (it.id === 'tower') { const mu = matchups('tower'); gfx.text(c, 'Beats ' + mu.beats, px, ly, 22, '#b9e6a0', 'left', 'ui', 500); gfx.text(c, 'Loses to ' + mu.fears, px, ly + 30, 22, '#f0a090', 'left', 'ui', 500); ly += 64; }
      else if (TERRAIN[it.id].builds) { ly += wrap(c, 'Turns out ' + TERRAIN[it.id].builds.map(k => R.units[k]).join(', ') + '. Goes up beside a building you own, and can be captured.', px, ly, 570, 30, 22, '#cfc3b0', 500) * 30 + 4; }
      else if (it.id === 'redoubt') { gfx.text(c, 'Cover 4 for troops, 3 for vehicles.', px, ly, 22, '#cfc3b0', 'left', 'ui', 500); ly += 34; }
      if (!it.ok) gfx.text(c, it.why, px, ly + 6, 24, '#ff9a7a', 'left', 'ui', 700);
      wrap(c, 'The engineers start work now and can do nothing else this turn. The structure stands at the start of your next turn, as long as they are still on the tile. If they are destroyed first, the site and the money are lost.', x + 40, y + ph - 96, pw - 80, 28, 22, '#ffd9a0', 500);
    }
    P.result = function () {
      const ov = B.over || { winner: -1, why: 'none' }, win = ov.winner === 0, st = B.stats[0], blds = countBuildings(B, 0);
      const score = Math.max(0, win ? 2000 + Math.max(0, B.dayLimit - B.day) * 50 + st.kills * 30 + blds * 40 - st.lost * 15 : st.kills * 30 + blds * 20);
      return { winner: ov.winner, why: ov.why, win, day: B.day, lost: st.lost, kills: st.kills, blds, score };
    };
    return P;
  }

  /* ====================================================================================================
     THE SESSION: title, battle, result
     ==================================================================================================== */
  function create() {
    const blank = { won: 0, played: 0, best: 0, scenes: true };
    const save = AG.demo ? blank : Object.assign({}, blank, AG.store.get(ID, blank));
    if (save.scenes === undefined) save.scenes = true;
    const opts = { scenes: save.scenes !== false };
    const onOpts = () => { if (AG.demo) return; save.scenes = opts.scenes; AG.store.set(ID, save); };
    const nav = makeNav();
    const G = { mode: AG.demo ? 'battle' : 'title', sel: 0, t: 0, lock: 0.3, score: 0, over: false, res: null, endT: 0, won: 0, played: 0 };
    let P = makeScene(0, { demo: AG.demo, auto: AG.demo ? [true, true] : [false, true], opts, onOpts });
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
    const title = () => ['Start battle', 'Battle scenes: ' + (opts.scenes ? 'On' : 'Off'), 'How to play', 'End session'], RES = ['Play again', 'End session'];
    function update(dt, ctl) {
      G.t += dt; if (G.lock > 0) G.lock -= dt;
      if (AG.demo) {
        P.update(dt, null);
        if (P.done) { G.endT += dt; if (G.endT > 3) G.over = true; }
        if (G.t > 300) G.over = true;
        return;
      }
      if (G.mode === 'battle') { P.update(dt, ctl); if (P.done) finish(); return; }
      P.update(dt, null);
      const nv = nav(ctl, dt), ok = G.lock <= 0;
      if (G.mode === 'help') { helpTurn(ctl, nv); if (ok && (ctl.hit.a || ctl.hit.b)) { G.mode = 'title'; G.lock = 0.15; snd('back'); } return; }
      const list = G.mode === 'title' ? title() : RES;
      if (nv.y) { G.sel = (G.sel + nv.y + list.length) % list.length; snd('tick'); }
      if (G.mode === 'title' && G.sel === 1 && ok && nv.x) { opts.scenes = !opts.scenes; onOpts(); snd('tick'); return; }
      if (!ok || !ctl.hit.a) return;
      snd('select');
      if (G.mode === 'title') {
        if (G.sel === 0) { P.begin(); G.mode = 'battle'; }
        else if (G.sel === 1) { opts.scenes = !opts.scenes; onOpts(); }
        else if (G.sel === 2) { G.mode = 'help'; G.lock = 0.15; HELP_PAGE = 0; }
        else G.over = true;
      } else if (G.sel === 0) { P = makeScene(0, { auto: [false, true], opts, onOpts }); P.begin(); G.mode = 'battle'; }
      else G.over = true;
    }
    function drawMenu(c, x, y, list, wdt) {
      list.forEach((s, i) => {
        const yy = y + i * 70, on = i === G.sel;
        rr(c, x, yy, wdt, 60, 12); c.fillStyle = on ? 'rgba(127,180,230,0.26)' : 'rgba(255,255,255,0.05)'; c.fill();
        if (on) { c.strokeStyle = '#cfe6ff'; c.lineWidth = 2.5; c.stroke(); }
        gfx.text(c, s, x + 28, yy + 31, 30, on ? '#fff' : '#d6cbb9', 'left', 'ui', 700);
      });
    }
    function draw(c) {
      if (AG.demo) return P.draw(c, false);
      P.draw(c, G.mode === 'battle');
      if (G.mode === 'title' || G.mode === 'help') {
        c.fillStyle = 'rgba(12,9,16,0.38)'; c.fillRect(0, 0, W, H);
        panel(c, 90, 130, 700, 820, 0.9, 24);
        gfx.text(c, 'POCKET', 140, 224, 78, '#cfe6ff', 'left', 'display');
        gfx.text(c, 'BRIGADES', 140, 314, 78, '#ffd9b0', 'left', 'display');
        wrap(c, 'Two toy armies, one table. Move, fight, take towns, dig in and bring down the enemy headquarters.', 142, 388, 600, 34, 25, '#e9dfcf', 500);
        drawMenu(c, 140, 480, title(), 600);
        gfx.text(c, 'Millrace Crossing  \u00b7  you command the Cobalt Accord', 142, 800, 22, '#cfc3b0', 'left', 'ui', 500);
        gfx.text(c, 'Battles won ' + save.won + ' of ' + save.played + (save.best ? '   \u00b7   Fastest win: day ' + save.best : ''), 142, 836, 22, '#cfc3b0', 'left', 'ui', 500);
        hints(c, 142, 900, [['A', 'Choose'], ['LS', 'Up / down']]);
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
      yaw() { /* the table no longer turns */ }, get scale() { return S; },
      opts(o) { if (o) Object.assign(opts, o); return opts; },
      spawn(team, type, x, y, str) { return addUnit(P.B, team, type, x, y, (str || 10) * 10, true); },
      kill(u) { removeUnit(P.B, u); checkOver(P.B); },
      win(team) { P.B.over = { winner: team, why: 'hq' }; },
      cursor(x, y) { P.cur.x = x; P.cur.y = y; },
      /* a contact sheet: every model at eight yaws */
      sheet(scale, ids) {
        scale = scale || 3;
        const list = ids || ['c_rifle', 'e_rifle', 'c_heavy', 'e_heavy', 'c_engineer', 'e_engineer', 'c_scout', 'e_scout', 'c_tank', 'e_tank', 'c_gun', 'e_gun', 'c_flak', 'e_flak', 'c_gunship', 'e_gunship', 'c_fighter', 'e_fighter', 'c_tower', 'e_tower',
          'town@o0', 'town@o1', 'factory@o0', 'factory@o1', 'barracks@o0', 'barracks@o1', 'airfield@o0', 'airfield@o1', 'hq0', 'hq1', 'depot@o0', 'depot@o1', 'redoubt', 'site', 'grass0', 'hill0', 'hill1', 'tree00', 'tree11', 'tree20', 'tree30', 'ridge0', 'ridge1', 'bridge'];
        const cw = 62 * scale + 8, ch = 76 * scale + 8, c = mk(cw * 8 + 170, ch * list.length + 20), x = c.getContext('2d');
        x.imageSmoothingEnabled = false; x.fillStyle = '#66773b'; x.fillRect(0, 0, c.width, c.height);
        list.forEach((id, r) => {
          const pr = id.split('@'), V = VAR[pr[1] || 'n'];
          x.fillStyle = '#fff'; x.font = '700 20px sans-serif'; x.fillText(id, 8, r * ch + 30);
          for (let k = 0; k < 8; k++) {
            const a = k * TAU / 8 + 0.001, sx = 170 + k * cw + cw / 2, sy = r * ch + ch * 0.8;
            if (pr[0] === 'redoubt' || pr[0] === 'site' || pr[0] === 'grass0') { for (let hf = 0; hf < 2; hf++) { const M = model(pr[0] + hf).hull; if (!hf) blitShadow(x, model(pr[0] + 1).hull, yawFrame(a), sx, sy, scale); blit(x, M, V, yawFrame(a), sx, sy, scale); } continue; }
            const m = model(pr[0]);
            blitUnitShadow(x, m, a, a, sx, sy, scale); blitUnit(x, m, V, a, a, sx, sy, scale, 0);
          }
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
    tagline: 'Two toy armies on a diorama table. Use hills and cover, capture towns for income, build troops, vehicles and aircraft, and take the enemy headquarters.',
    accent: '#7fb4e6', accent2: '#f08a4b',
    controls: [['Move the cursor', 'stick'], ['Select / confirm', 'A'], ['Cancel', 'B'], ['Next unit', 'X'], ['End turn', 'Y'], ['Previous unit / help page', 'LB'], ['Next unit / help page', 'RB'], ['Fast-forward (hold)', 'RT2']],
    tips: 'Every unit has one enemy it beats and one it should avoid: the How to play pages list them. Shoot from a hill for extra range, shelter in hollows, and remember woods and ridges block a straight shot. Engineers repair, raise defences and build new barracks, factories and airfields next to buildings you own.',
    create
  });
})();
