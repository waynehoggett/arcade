'use strict';
/* Grove Wardens: a tower defence in which you walk the map. A small lantern-bearing warden plants living
   towers on the plots beside a trail, carries them, gathers the dew that fallen creatures leave behind and
   keeps the Heartseed at the trail's end alive. Towers standing in the lantern's light are kindled and work faster,
   so where the warden stands is always a decision. Staying on a planted ring nurtures it towards a free growth,
   quickly while the trail is empty, and a few trees on every map hide dew, sap, glowmoths or a petal. Eighteen maps in three regions, eight towers with four
   growths each, a lore tree bought with the glimmers that good defences earn, three difficulties and an ending. */
(function () {
  const { clamp, lerp, rand, TAU, damp, smooth } = AG.u;
  const gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx, W = AG.W, H = AG.H;
  const ID = 'grove', CELL = 60, INK = 'rgba(34,20,26,0.9)';

  /* ---------- colour helpers ---------- */
  function hexv(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) {
    const A = hexv(a), B = hexv(b);
    const v = (Math.round(A[0] + (B[0] - A[0]) * t) << 16) | (Math.round(A[1] + (B[1] - A[1]) * t) << 8) | Math.round(A[2] + (B[2] - A[2]) * t);
    return '#' + v.toString(16).padStart(6, '0');
  }
  function rgba(h, a) { const A = hexv(h); return 'rgba(' + A[0] + ',' + A[1] + ',' + A[2] + ',' + a + ')'; }
  const lite = (h, t) => mix(h, '#ffffff', t), dark = (h, t) => mix(h, '#120a18', t);

  /* ---------- regions ---------- */
  const REG = [
    {
      name: 'Emberleaf Vale', tag: 'A golden afternoon in the autumn wood', kind: 'vale',
      g: ['#5a6539', '#4a5b34', '#73703b', '#3e5030', '#817a41'], path: '#ad8a62', pathD: '#5e4432', pathL: '#cbab7f',
      water: '#3d6f77', waterD: '#244a57', waterL: '#b4dcd0',
      leaf: ['#a34726', '#bd6f27', '#c99a33', '#74302b', '#566a3a', '#ad552a', '#7d3c3c', '#8f7a2f'], trunk: '#453024',
      amb: [204, 184, 178], lamp: 0.62, accent: '#ffb85c', ui: '#ffd9a0', mist: 'rgba(255,214,150,', vign: 'rgba(40,18,30,'
    },
    {
      name: 'Mirewater Hollow', tag: 'Dusk over the drowned boardwalks', kind: 'mire',
      g: ['#37524a', '#2e4642', '#46604c', '#28403f', '#55664a'], path: '#8c7659', pathD: '#3d3229', pathL: '#b09a78',
      water: '#28505c', waterD: '#17323f', waterL: '#8fd2c6',
      leaf: ['#5d8464', '#47705a', '#7a9a6c', '#335548', '#8aa66e', '#3f6658'], trunk: '#3a3028',
      amb: [150, 158, 190], lamp: 0.85, accent: '#8fe6c8', ui: '#bff2dc', mist: 'rgba(150,220,210,', vign: 'rgba(8,16,34,'
    },
    {
      name: 'Frostlight Heights', tag: 'Snow under the aurora, where the long night began', kind: 'frost',
      g: ['#8fa1c2', '#8094b8', '#9fafcc', '#7286ae', '#afbdd6'], path: '#63759c', pathD: '#3a4666', pathL: '#8b9cbe',
      water: '#6f9cc4', waterD: '#4c74a4', waterL: '#e6f4ff',
      leaf: ['#24454c', '#2d5560', '#1d3a44', '#356470', '#27505a', '#1f4048'], trunk: '#3a2f33',
      amb: [114, 126, 174], lamp: 0.85, accent: '#9fe8ff', ui: '#cfeeff', mist: 'rgba(170,220,255,', vign: 'rgba(10,12,40,'
    }
  ];

  /* ---------- creatures ----------
     hp/sp (pixels a second)/b bounty in dew/r body radius/cost lives taken at the Heartseed.
     arm: flat armour against thorns and spores. shield: charges that each swallow one hit and grow back.
     fly: follows an air lane. heal, split, snuff: see the battle code. */
  const CR = {
    husk: { name: 'Huskling', hp: 34, sp: 60, b: 4, r: 18, cost: 1, note: 'Plain bark and bad temper.' },
    skit: { name: 'Skitter', hp: 20, sp: 126, b: 3, r: 14, cost: 1, note: 'Fast. Slow it or lose it.' },
    bram: { name: 'Bramblehide', hp: 120, sp: 40, arm: 5, b: 11, r: 24, cost: 2, note: 'Armoured. Small hits glance off.' },
    gnat: { name: 'Mitelings', hp: 8, sp: 92, b: 1, r: 8, cost: 1, note: 'A swarm. Answer with a blast.' },
    wing: { name: 'Duskwing', hp: 30, sp: 92, b: 6, r: 16, cost: 1, fly: 1, note: 'Flies its own lane.' },
    shell: { name: 'Shellback', hp: 62, sp: 54, shield: 4, b: 8, r: 20, cost: 1, note: 'Each shield charge eats one hit.' },
    mend: { name: 'Mender', hp: 74, sp: 54, heal: 1, b: 9, r: 17, cost: 1, note: 'Heals the pack. Burn it or drop it first.' },
    pod: { name: 'Podbelly', hp: 110, sp: 47, split: 3, b: 6, r: 23, cost: 2, note: 'Bursts into three podlings.' },
    podl: { name: 'Podling', hp: 18, sp: 108, b: 2, r: 10, cost: 1, note: '' },
    snuf: { name: 'Snuffer', hp: 86, sp: 57, snuff: 150, b: 9, r: 19, cost: 1, note: 'Puts towers to sleep. Your lantern wakes them.' },
    brute: { name: 'Oxroot', hp: 420, sp: 34, arm: 2, b: 26, r: 34, cost: 3, note: 'A walking stump. Very hard to stop.' },
    hawk: { name: 'Gloamhawk', hp: 140, sp: 66, arm: 3, b: 18, r: 26, cost: 2, fly: 1, note: 'Plated flyer.' },
    boss1: { name: 'The Rotstag', hp: 5200, sp: 26, arm: 3, b: 120, r: 62, cost: 99, boss: 1, note: 'Its stamp puts towers to sleep.' },
    boss2: { name: 'The Mire Matron', hp: 4800, sp: 21, arm: 2, shield: 5, b: 160, r: 70, cost: 99, boss: 2, note: 'Spawns mitelings and mends herself unless burning.' },
    boss3: { name: 'The Umbral Moth', hp: 5600, sp: 16, arm: 3, b: 220, r: 80, cost: 99, boss: 3, fly: 1, snuff: 170, note: 'The long night itself, on the wing.' }
  };
  for (const k in CR) CR[k].id = k;

  /* ---------- towers ----------
     One row per growth. dmg, rate (shots a second), rng (range). air: 0 ground only, 1 both, 2 air only. */
  const TW = {
    thorn: {
      name: 'Thornling', role: 'Quick darts, ground and air', cost: 50, up: [45, 85, 150], col: '#e0566e', air: 1, unlock: 0,
      lv: [{ dmg: 6, rate: 2.0, rng: 200 }, { dmg: 8, rate: 2.6, rng: 215 }, { dmg: 9, rate: 2.6, rng: 225, twin: 1 }, { dmg: 13, rate: 3.0, rng: 240, twin: 1, pierce: 1 }],
      tip: ['A steady stream of darts.', 'Faster, sharper darts.', 'A second head: two darts a volley.', 'Darts punch through and soften armour.']
    },
    puff: {
      name: 'Puffcap', role: 'Lobbed spores that burst', cost: 80, up: [70, 125, 200], col: '#d9944e', air: 0, unlock: 1,
      lv: [{ dmg: 11, rate: 0.55, rng: 235, blast: 62 }, { dmg: 16, rate: 0.62, rng: 245, blast: 74 }, { dmg: 19, rate: 0.66, rng: 255, blast: 80, cloud: 8 }, { dmg: 21, rate: 0.7, rng: 265, blast: 80, cloud: 11, multi: 3 }],
      tip: ['A spore ball that bursts on landing.', 'A wider, heavier burst.', 'The burst leaves a stinging cloud.', 'Three spore balls at a time.']
    },
    tangle: {
      name: 'Tanglevine', role: 'Slows everything on the ground nearby', cost: 70, up: [60, 105, 170], col: '#7fbf5a', air: 0, unlock: 2,
      lv: [{ slow: 0.3, rng: 135 }, { slow: 0.4, rng: 152 }, { slow: 0.45, rng: 164, dps: 6 }, { slow: 0.5, rng: 176, dps: 10, root: 1.3 }],
      tip: ['Creepers slow whatever walks by.', 'A stronger grip, a wider reach.', 'Thorns scratch through armour.', 'Now and then it roots them to the spot.']
    },
    gale: {
      name: 'Gale Reed', role: 'Hunts flyers only, at long range', cost: 70, up: [60, 105, 170], col: '#8fd8e8', air: 2, unlock: 3,
      lv: [{ dmg: 18, rate: 1.5, rng: 290, n: 1 }, { dmg: 20, rate: 1.6, rng: 305, n: 2 }, { dmg: 25, rate: 1.6, rng: 315, n: 2, knock: 34 }, { dmg: 31, rate: 1.8, rng: 335, n: 3, knock: 34, chill: 0.3 }],
      tip: ['Wind darts for anything on the wing.', 'Two flyers at a time.', 'Harder darts that shove flyers back.', 'Three at a time, and they stay slowed.']
    },
    sun: {
      name: 'Sunstone', role: 'A slow, far, heavy beam that ignores armour', cost: 120, up: [100, 175, 270], col: '#ffc861', air: 1, unlock: 4,
      lv: [{ dmg: 55, rate: 0.4, rng: 380 }, { dmg: 86, rate: 0.42, rng: 400 }, { dmg: 112, rate: 0.45, rng: 420, line: 1 }, { dmg: 150, rate: 0.5, rng: 440, line: 1, nova: 72 }],
      tip: ['One bright beam at the strongest foe.', 'A larger crystal, a heavier beam.', 'The beam lances through a whole line.', 'Every third beam bursts and breaks shields.']
    },
    storm: {
      name: 'Stormcap', role: 'Lightning that leaps between foes', cost: 110, up: [90, 155, 235], col: '#8fa8ff', air: 1, unlock: 6,
      lv: [{ dmg: 12, rate: 0.9, rng: 200, jump: 2 }, { dmg: 16, rate: 0.95, rng: 210, jump: 3 }, { dmg: 20, rate: 1.0, rng: 220, jump: 4, shock: 0.3 }, { dmg: 26, rate: 1.15, rng: 235, jump: 6, shock: 0.35 }],
      tip: ['A bolt that leaps twice. Strips shields fast.', 'A third leap.', 'Four leaps, and each one staggers.', 'Six leaps. A storm of its own.']
    },
    chime: {
      name: 'Chimebloom', role: 'Strengthens the towers around it', cost: 100, up: [90, 150, 225], col: '#c9b8ff', air: 0, unlock: 7,
      lv: [{ buff: 0.15, rng: 300 }, { buff: 0.25, reach: 0.1, rng: 330 }, { buff: 0.25, reach: 0.1, rng: 360, dew: 6 }, { buff: 0.35, reach: 0.15, rng: 400, dew: 9, ward: 1 }],
      tip: ['Nearby towers hit harder.', 'They hit harder still and reach further.', 'Its bells shake loose dew for you to gather.', 'Nothing in its ring can be put to sleep.']
    },
    amber: {
      name: 'Amberpine', role: 'Sprays burning sap; burning foes cannot heal', cost: 90, up: [75, 130, 205], col: '#ff9a3d', air: 0, unlock: 8,
      lv: [{ burn: 9, rate: 0.85, rng: 150 }, { burn: 14, rate: 0.9, rng: 158 }, { burn: 19, rate: 0.95, rng: 166, spread: 1 }, { burn: 27, rate: 1.0, rng: 180, spread: 1, mark: 0.2 }],
      tip: ['Burning sap seeps under armour and shields.', 'Hotter sap.', 'The fire jumps when a burning foe falls.', 'Burning foes take more from everything.']
    }
  };
  const TORDER = ['thorn', 'puff', 'tangle', 'gale', 'sun', 'storm', 'chime', 'amber'];
  for (const k of TORDER) TW[k].id = k;

  /* ---------- maps ----------
     p: lanes in cells (60 px), '~' first marks an air lane. All ground lanes end at the Heartseed.
     w: waves, groups written "kind*count/gap@lane+delay"; lane x alternates the ground lanes, y the air lanes.
     hp scales every creature on the map, grow adds to it each wave, plots is how many build plots the map offers. */
  const MAPS = [
    /* --- Emberleaf Vale --- */
    {
      name: 'First Lantern', tip: 'Stand on a mossy ring and press A to plant. Walk over fallen dew to gather it.',
      p: [[[-1, 5], [7, 5], [7, 12], [15, 12], [15, 5], [23, 5], [23, 12], [28, 12]]], plots: 10, dew: 150, hp: 1.5, grow: 0.16, seed: 11,
      w: ['husk*6/1.4', 'husk*9/1.1', 'husk*8/1,skit*3/0.6+9', 'husk*12/0.8', 'skit*8/0.5,husk*8/0.9+5', 'husk*18/0.6,skit*6/0.5+10']
    },
    {
      name: 'Puffball Row', tip: 'Mitelings come in swarms. A Puffcap bursts a whole cluster at once.',
      p: [[[16, -1], [16, 4], [5, 4], [5, 13], [27, 13], [27, 6], [21, 6]]], plots: 11, dew: 170, hp: 1.5, grow: 0.15, seed: 23,
      w: ['husk*8/1.1', 'gnat*14/0.3', 'husk*8/0.9,gnat*12/0.3+8', 'gnat*24/0.25', 'husk*12/0.7,skit*6/0.5+6', 'gnat*20/0.22,husk*10/0.8+3', 'husk*16/0.6,gnat*26/0.2+8']
    },
    {
      name: 'The Quickening', tip: 'Skitters outrun your darts. Plant a Tanglevine where your towers overlap.',
      p: [[[-1, 14], [6, 14], [6, 4], [12, 4], [12, 14], [18, 14], [18, 4], [24, 4], [24, 13], [29, 13]]], plots: 12, dew: 190, hp: 1.5, grow: 0.15, seed: 37,
      w: ['husk*8/1,skit*4/0.5+8', 'skit*10/0.45', 'husk*12/0.8,gnat*12/0.3+6', 'skit*16/0.35', 'husk*14/0.7,skit*10/0.4+8', 'gnat*24/0.22,skit*12/0.4+5', 'skit*24/0.3,husk*14/0.6+4', 'husk*20/0.5,skit*16/0.35+8,gnat*20/0.2+14']
    },
    {
      name: 'Wings at Dusk', tip: 'Duskwings follow the pale wind lane, not the trail. Gale Reeds hunt only flyers.',
      p: [[[-1, 9], [9, 9], [9, 14], [20, 14], [20, 5], [28, 5]], ['~', [4, 19], [12, 9], [28, 5]]], plots: 11, dew: 200, hp: 1.2, grow: 0.15, seed: 41,
      w: ['husk*8/1', 'wing*5/1.2@1', 'husk*10/0.8,wing*5/1@1+6', 'skit*10/0.4,gnat*14/0.25+5', 'wing*10/0.7@1', 'husk*14/0.7,wing*8/0.8@1+4', 'gnat*24/0.2,wing*10/0.6@1+6', 'husk*18/0.5,skit*10/0.4+6,wing*14/0.5@1+8']
    },
    {
      name: 'Twin Trails', tip: 'Two trails, one Heartseed. Bramblehides shrug off darts: a Sunstone does not care.',
      p: [[[-1, 4], [8, 4], [14, 9], [27, 9]], [[-1, 14], [8, 14], [14, 9], [27, 9]]], plots: 11, dew: 230, hp: 0.9, grow: 0.15, seed: 53,
      w: ['husk*6/1.1@0,husk*6/1.1@1+4', 'bram*2/3@0', 'skit*8/0.5@1,husk*8/0.9@0', 'bram*3/2.5@1,husk*8/0.8@0+3', 'gnat*16/0.25@0,gnat*16/0.25@1+4', 'bram*4/2.2@x,skit*10/0.4@x+6', 'husk*14/0.6@x,bram*3/2@0+8', 'bram*6/1.8@x,husk*16/0.5@x+4,skit*12/0.35@x+12']
    },
    {
      name: 'The Rotstag', tip: 'The trail crosses itself: one good plot can strike twice. The Rotstag walks last.', finale: 1,
      p: [[[-1, 6], [20, 6], [20, 13], [10, 13], [10, 2.6], [26, 2.6], [26, 13.5]], ['~', [-1, 16], [12, 10.5], [26, 13.5]]], plots: 13, dew: 270, hp: 1.05, grow: 0.14, seed: 67,
      w: ['husk*10/0.9', 'skit*10/0.4,gnat*14/0.25+6', 'bram*3/2.5,husk*8/0.8+3', 'gnat*26/0.2,wing*6/0.9@1+4', 'husk*14/0.6,skit*12/0.35+6', 'bram*5/2,gnat*16/0.25+6,wing*8/0.7@1+3', 'skit*20/0.3,husk*12/0.6+4', 'brute*1,husk*14/0.6+3', 'bram*6/1.6,skit*14/0.35+6,wing*12/0.5@1+8', 'boss1*1,husk*10/1+6,bram*3/3+14']
    },
    /* --- Mirewater Hollow --- */
    {
      name: 'Reedgate', tip: 'A Shellback\'s shield eats one hit per charge. Many small hits or leaping lightning strip it.',
      p: [[[33, 4], [22, 4], [22, 10], [12, 10], [12, 4], [5, 4], [5, 14], [16, 14]]], plots: 11, dew: 250, hp: 1.25, grow: 0.14, seed: 71,
      w: ['husk*10/0.8', 'shell*3/2.2', 'husk*10/0.7,shell*3/2+5', 'gnat*20/0.22,skit*8/0.4+6', 'shell*6/1.6', 'bram*3/2.4,shell*4/1.8+4', 'skit*16/0.3,shell*5/1.5+5', 'shell*8/1.2,husk*16/0.5+4,gnat*20/0.2+12', 'brute*1,shell*6/1.4+4,skit*12/0.35+10']
    },
    {
      name: 'Chime Shallows', tip: 'Only seven plots here. Grow what you plant, and let a Chimebloom lift its neighbours.',
      p: [[[-1, 3], [27, 3], [27, 15], [6, 15], [6, 7.5], [20, 7.5], [20, 11.5], [12, 11.5]]], plots: 7, sp: 128, dew: 320, hp: 1.7, grow: 0.14, seed: 83,
      w: ['husk*10/0.8', 'skit*10/0.4,husk*8/0.8+5', 'bram*3/2.4', 'gnat*24/0.2,shell*3/2+6', 'husk*16/0.5,skit*10/0.35+6', 'bram*4/2,shell*4/1.8+4', 'gnat*30/0.18,skit*14/0.3+7', 'brute*2/5,husk*14/0.5+4', 'bram*6/1.5,shell*6/1.4+5,skit*16/0.3+12']
    },
    {
      name: 'Menders\' Ford', tip: 'Menders heal the pack. Burning foes cannot be healed, and a Sunstone picks menders first.',
      p: [[[-1, 9], [6, 9], [6, 4], [18, 4], [18, 9], [28, 9]], [[-1, 9], [6, 9], [6, 14], [18, 14], [18, 9], [28, 9]]], plots: 12, dew: 270, hp: 0.95, grow: 0.14, seed: 97,
      w: ['husk*8/0.9@0,husk*8/0.9@1+3', 'mend*1@0+3,husk*10/0.7@0', 'skit*10/0.4@1,mend*1@1+2,husk*8/0.8@1+1', 'bram*3/2.2@0,mend*2/3@0+2', 'gnat*20/0.2@x,shell*4/1.8@x+5', 'mend*2/2.5@0,husk*14/0.5@0,mend*2/2.5@1+6,husk*14/0.5@1+6', 'bram*5/1.8@x,mend*3/3@x+2,skit*12/0.35@x+8', 'brute*1@0,mend*2/2@0+1,shell*6/1.4@1+4,husk*18/0.45@x+8', 'mend*4/2@x,bram*6/1.5@x+2,gnat*24/0.18@x+10,skit*14/0.3@x+14']
    },
    {
      name: 'Podfall', tip: 'Podbellies burst into three. Drop them early, where a blast can catch the litter.',
      p: [[[4, -1], [4, 11], [24, 11], [24, 4.5], [11, 4.5], [11, 15], [21, 15]]], plots: 12, dew: 290, hp: 1.15, grow: 0.14, seed: 101,
      w: ['husk*10/0.8,gnat*12/0.25+6', 'pod*2/3', 'skit*12/0.4,pod*2/3+4', 'gnat*28/0.18', 'pod*4/2.2,husk*12/0.6+3', 'shell*5/1.5,mend*2/3+2,pod*2/3+8', 'pod*6/1.8,skit*14/0.3+5', 'bram*5/1.8,pod*4/2+3,gnat*24/0.18+10', 'brute*2/4,pod*6/1.6+3,mend*3/2.5+5,skit*16/0.3+12', 'pod*10/1.2,shell*6/1.3+6,gnat*30/0.15+12']
    },
    {
      name: 'Gloamwing Crossing', tip: 'Two wind lanes meet over the Heartseed. Gloamhawks are plated: bring a beam.',
      p: [[[33, 13], [24, 13], [24, 6], [14, 6], [14, 13], [5, 13], [5, 7]], ['~', [33, 2], [18, 3], [5, 7]], ['~', [20, 19], [11, 14], [5, 7]]], plots: 12, dew: 290, hp: 1, grow: 0.14, seed: 113,
      w: ['husk*10/0.8,wing*5/1@1+5', 'wing*8/0.7@2,skit*8/0.4+4', 'hawk*1@1,husk*12/0.6', 'wing*10/0.6@1,wing*10/0.6@2+3', 'bram*4/2,hawk*2/3@2+3,gnat*16/0.22+8', 'pod*4/2,wing*14/0.5@y+4', 'hawk*3/2.5@1,hawk*3/2.5@2+4,shell*5/1.5', 'skit*18/0.3,mend*2/3+2,wing*16/0.45@y+6', 'brute*1,hawk*6/1.8@y+3,pod*5/1.8+6,wing*14/0.4@y+12']
    },
    {
      name: 'The Mire Matron', tip: 'Three trails and a wind lane. The Matron mends herself unless she is burning.', finale: 1,
      p: [[[-1, 3.5], [10, 3.5], [10, 9], [26, 9]], [[-1, 14.5], [10, 14.5], [10, 9], [26, 9]], [[20, -1], [20, 4], [29.5, 4], [29.5, 14], [18, 14], [18, 9], [26, 9]], ['~', [33, 18.5], [21, 16.5], [26, 9]]], plots: 14, dew: 350, hp: 0.9, grow: 0.13, seed: 127,
      w: ['husk*8/0.8@0,husk*8/0.8@1+2,husk*8/0.8@2+4', 'shell*4/1.6@0,skit*10/0.4@1+3', 'gnat*20/0.2@2,wing*8/0.7@3+4', 'bram*4/2@1,mend*2/2.5@1+2,husk*12/0.6@0+3', 'pod*4/2@2,skit*14/0.3@0+4,wing*10/0.6@3+6', 'shell*6/1.3@x,gnat*24/0.18@x+6', 'brute*1@0,brute*1@1+3,mend*3/2@x+2,hawk*2/3@3+6', 'pod*6/1.6@x,bram*5/1.7@x+3,wing*14/0.45@3+8', 'skit*24/0.25@x,shell*8/1.1@x+5,hawk*4/2@3+6,mend*3/2@x+9', 'gnat*36/0.14@x,pod*6/1.4@x+6,bram*6/1.4@x+10', 'boss2*1@2,shell*6/1.5@1+5,mend*2/3@0+8,wing*12/0.5@3+10,brute*1@0+14']
    },
    /* --- Frostlight Heights --- */
    {
      name: 'Snuffer\'s Pass', tip: 'Snuffers put towers to sleep as they pass. Towers in your lantern light stay awake.',
      p: [[[-1, 12], [8, 12], [8, 5], [16, 5], [16, 12], [24, 12], [24, 5], [30, 5]]], plots: 12, dew: 310, hp: 1.05, grow: 0.13, seed: 131,
      w: ['husk*12/0.7', 'snuf*1+2,husk*10/0.7', 'skit*12/0.35,snuf*2/4+3', 'bram*4/2,shell*4/1.6+4', 'snuf*3/3,gnat*24/0.18+2', 'pod*5/1.8,mend*2/3+2,snuf*2/4+6', 'brute*1,snuf*3/2.5+1,skit*16/0.3+6', 'shell*8/1.1,snuf*4/2.5+3,bram*5/1.6+8', 'snuf*6/2,brute*2/4+3,pod*6/1.5+6,mend*3/2.5+8,gnat*24/0.15+14']
    },
    {
      name: 'Icefall Stair', tip: 'Seven plots and a long climb. Oxroots take three petals each: slow them and hit hard.',
      p: [[[-1, 3], [26, 3], [26, 8.5], [5, 8.5], [5, 14], [29, 14]]], plots: 7, sp: 190, dew: 400, hp: 1.05, grow: 0.13, seed: 139,
      w: ['husk*14/0.6', 'brute*1,skit*10/0.4+3', 'bram*5/1.8,gnat*20/0.2+4', 'brute*2/5,shell*4/1.5+2', 'snuf*2/4,pod*5/1.8+2', 'brute*3/4,mend*2/3+2,skit*16/0.3+8', 'bram*8/1.3,shell*6/1.2+5', 'brute*4/3.5,snuf*3/3+2,gnat*30/0.15+8', 'brute*6/3,mend*4/2.5+2,bram*6/1.4+8,pod*6/1.5+12']
    },
    {
      name: 'Aurora Fork', tip: 'The trail forks around the tarn and two wind lanes cross it. Cover both arms.',
      p: [[[16, -1], [16, 5], [6, 5], [6, 13], [16, 13]], [[16, -1], [16, 5], [26, 5], [26, 13], [16, 13]], ['~', [-1, 9], [16, 13]], ['~', [33, 9], [16, 13]]], plots: 12, dew: 430, hp: 0.8, grow: 0.13, seed: 149,
      w: ['husk*10/0.7@0,husk*10/0.7@1+2', 'wing*8/0.7@2,skit*10/0.4@1', 'shell*5/1.4@0,snuf*1@1+3,husk*10/0.6@1+3', 'hawk*2/3@3,pod*4/2@0,gnat*20/0.2@1+4', 'bram*5/1.7@x,wing*12/0.5@y+3', 'brute*1@0,brute*1@1+4,mend*2/3@x+2,snuf*2/4@x+5', 'hawk*3/2.4@y,skit*20/0.28@x+3,shell*6/1.2@x+8', 'pod*8/1.4@x,wing*16/0.45@y+4,bram*6/1.5@x+8', 'brute*3/3.5@x,hawk*4/2@y+3,snuf*4/2.5@x+4,mend*3/2.5@x+6,gnat*30/0.15@x+12']
    },
    {
      name: 'The Long Dark', tip: 'The trail crosses itself twice. Everything you have met comes together here.',
      p: [[[-1, 8], [28, 8], [28, 14], [20, 14], [20, 3], [12, 3], [12, 14], [5, 14]]], plots: 13, dew: 350, hp: 1.15, grow: 0.13, seed: 151,
      w: ['husk*14/0.6,skit*10/0.4+5', 'shell*6/1.3,mend*2/3+2', 'snuf*3/3,bram*5/1.7+2', 'pod*6/1.6,gnat*28/0.16+5', 'brute*2/4,shell*6/1.2+3,snuf*2/4+6', 'skit*26/0.24,mend*3/2.5+2,pod*5/1.6+8', 'bram*8/1.2,brute*2/4+4,snuf*3/3+6', 'shell*10/1,mend*4/2+3,gnat*36/0.14+8', 'brute*4/3,pod*8/1.3+4,snuf*5/2.2+6,skit*20/0.25+14', 'brute*5/2.6,bram*8/1.2+3,mend*5/2+5,shell*10/0.9+10,gnat*30/0.14+18']
    },
    {
      name: 'Hawk\'s Eyrie', tip: 'More comes by air than by trail. Reeds for the flock, beams for the plated hawks.',
      p: [[[-1, 14.5], [9, 14.5], [9, 8], [21, 8], [21, 14.5], [28, 14.5]], ['~', [6, -1], [16, 5], [28, 14.5]], ['~', [33, 0], [22, 3.5], [28, 14.5]]], plots: 12, dew: 420, hp: 1.15, grow: 0.13, seed: 163,
      w: ['wing*8/0.8@1,husk*12/0.6', 'hawk*1@2,skit*12/0.35', 'wing*9/0.7@1,wing*9/0.7@2+3,bram*3/2', 'hawk*3/2.6@y,pod*4/1.8,snuf*1+6', 'brute*1,wing*18/0.45@y+2', 'hawk*6/1.6@y,shell*8/1.1,mend*2/3+3', 'wing*24/0.3@y,hawk*3/2@1+4,brute*2/4,snuf*3/3+5', 'hawk*8/1.3@y,bram*8/1.2,gnat*30/0.15+6', 'hawk*10/1.1@y,wing*24/0.3@y+5,brute*4/3,pod*8/1.3+6,mend*4/2+8']
    },
    {
      name: 'Nightfall', tip: 'Two trails, two wind lanes and the Umbral Moth. Hold the light until dawn.', finale: 1,
      p: [[[-1, 4], [8, 4], [8, 14], [16, 14], [16, 9]], [[33, 14], [24, 14], [24, 4], [16, 4], [16, 9]], ['~', [-1, 16.5], [7, 15.5], [16, 9]], ['~', [33, 1.5], [25, 2.5], [16, 9]]], plots: 14, dew: 420, hp: 0.85, grow: 0.12, seed: 173,
      w: ['husk*12/0.6@0,husk*12/0.6@1+2', 'skit*14/0.3@x,wing*12/0.5@2+4', 'shell*6/1.2@0,bram*5/1.6@1,snuf*2/4@x+4', 'pod*6/1.6@x,hawk*3/2.2@3+3,gnat*24/0.16@x+8', 'brute*1@0,brute*1@1+3,mend*3/2.5@x+2,wing*16/0.4@y+6', 'snuf*4/2.5@x,shell*8/1@x+3,hawk*4/1.8@y+6', 'bram*8/1.2@x,pod*8/1.3@x+5,skit*20/0.25@x+10,wing*20/0.35@y+8', 'brute*4/3@x,mend*4/2@x+2,snuf*4/2.5@x+4,hawk*6/1.5@y+6', 'gnat*40/0.12@x,shell*10/0.9@x+5,pod*8/1.2@x+10,hawk*6/1.5@y+10', 'brute*4/2.8@x,bram*8/1.1@x+4,mend*4/2@x+6,snuf*5/2.2@x+8,wing*24/0.3@y+10', 'boss3*1@2,hawk*6/1.6@3+6,brute*2/4@x+4,snuf*4/3@x+8,shell*8/1.1@x+14,mend*3/3@x+16']
    }
  ];
  const PER_REGION = 6;
  MAPS.forEach((m, i) => { m.i = i; m.region = Math.floor(i / PER_REGION); });

  const DIFFS = [
    { name: 'Seedling', hp: 0.8, lives: 25, dew: 1.15, score: 0.7, note: 'Gentler creatures, more petals.' },
    { name: 'Warden', hp: 1, lives: 20, dew: 1, score: 1, note: 'The grove as it was meant.' },
    { name: 'Elder', hp: 1.25, lives: 14, dew: 0.92, score: 1.5, note: 'Tougher creatures. A win earns a crown, worth one more glimmer.' }
  ];

  /* ---------- the lore tree: permanent upgrades bought with glimmers ---------- */
  const TREE = [
    { id: 'boots', col: 0, row: 0, cost: 1, name: 'Fleet Boots', text: 'The warden walks 12% faster.' },
    { id: 'wick', col: 0, row: 1, cost: 2, name: 'Tall Wick', text: 'Lantern light reaches 20% further.' },
    { id: 'hands', col: 0, row: 2, cost: 2, name: 'Quick Hands', text: 'Flare and Snare return 20% sooner.' },
    { id: 'flame', col: 0, row: 3, cost: 3, name: 'Bright Flame', text: 'Kindled towers work 60% faster instead of 40%.' },
    { id: 'flare', col: 0, row: 4, cost: 4, name: 'Dawn Flare', text: 'Flare hits half as hard again and stuns longer.' },
    { id: 'roots', col: 1, row: 0, cost: 1, name: 'Deep Roots', text: 'Planting costs 6% less dew.' },
    { id: 'thorns', col: 1, row: 1, cost: 2, name: 'Keen Thorns', text: 'All towers deal 8% more.' },
    { id: 'sight', col: 1, row: 2, cost: 2, name: 'Far Sight', text: 'All towers reach 7% further.' },
    { id: 'lore', col: 1, row: 3, cost: 3, name: 'Elder Lore', text: 'Growths cost 10% less dew.' },
    { id: 'wake', col: 1, row: 4, cost: 4, name: 'Light Sleepers', text: 'Sleeping towers wake in half the time.' },
    { id: 'dawn', col: 2, row: 0, cost: 1, name: 'Morning Dew', text: 'Begin every map with 40 more dew.' },
    { id: 'linger', col: 2, row: 1, cost: 2, name: 'Lingering Dew', text: 'Dew lasts half as long again and is drawn from further.' },
    { id: 'bark', col: 2, row: 2, cost: 2, name: 'Thick Bark', text: 'The Heartseed has 4 more petals.' },
    { id: 'thrift', col: 2, row: 3, cost: 3, name: 'Thrift', text: 'Selling returns 85%, and calling a wave early pays half as much again.' },
    { id: 'last', col: 2, row: 4, cost: 4, name: 'Last Light', text: 'Once a map, the Heartseed bursts instead of falling and keeps one petal.' }
  ];
  const TREE_COLS = ['The Lantern', 'The Grove', 'The Heartseed'];

  /* ---------- spoken lines (always shown as subtitles too) ---------- */
  const LINES = {
    'grove-r1': 'The Heartseed stirs in Emberleaf Vale, and the Gloam has smelled it. Raise your lantern, warden. What you plant here will stand with you.',
    'grove-r2': 'Mirewater. The water remembers every lantern that sank here. Keep moving, keep your flame near the roots, and the mire will not keep you.',
    'grove-r3': 'The Frostlight Heights, where the long night was born. Its creatures snuff out what they pass. Stand close, and your grove stays awake.',
    'grove-end': 'Dawn. The Heartseed opens, and every root you planted answers. The Gloam has nowhere left to hide. Rest now, warden. The grove will keep the light.'
  };

  /* ---------- saved progress ---------- */
  function loadSave() {
    const s = AG.store.get(ID, null) || {};
    return { maps: s.maps || {}, tree: s.tree || {}, diff: s.diff === undefined ? 1 : s.diff, seen: s.seen || {}, ended: !!s.ended };
  }
  function writeSave(s) { if (!AG.demo) AG.store.set(ID, s); }
  const mapRec = (s, i) => s.maps[i] || { best: 0, crown: 0, score: 0 };
  function glimmers(s) { let n = 0; for (const k in s.maps) n += (s.maps[k].best || 0) + (s.maps[k].crown ? 1 : 0); return n; }
  function spent(s) { let n = 0; for (const t of TREE) if (s.tree[t.id]) n += t.cost; return n; }
  function frontier(s) { for (let i = 0; i < MAPS.length; i++) if (!mapRec(s, i).best) return i; return MAPS.length; }
  const unlockedTowers = upTo => TORDER.filter(k => TW[k].unlock <= upTo);

  /* =====================================================================================================
     ART. Everything is painted once into small offscreen canvases and then stamped.
     ===================================================================================================== */
  function mk(w, h, ax, ay, draw, ss) {
    ss = ss || 2;
    const c = document.createElement('canvas'); c.width = Math.ceil(w * ss); c.height = Math.ceil(h * ss);
    const x = c.getContext('2d'); x.scale(ss, ss); x.translate(ax, ay); x.lineJoin = 'round'; x.lineCap = 'round';
    draw(x);
    return { c, w, h, ax, ay };
  }
  function flip(s) {
    const c = document.createElement('canvas'); c.width = s.c.width; c.height = s.c.height;
    const x = c.getContext('2d'); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(s.c, 0, 0);
    return { c, w: s.w, h: s.h, ax: s.w - s.ax, ay: s.ay };
  }
  /* sprites are painted at twice their size for the big uses; at their own size they are drawn from a 1:1 copy on whole pixels, which is the cheapest blit there is */
  function own(s) { const q = document.createElement('canvas'); q.width = Math.ceil(s.w); q.height = Math.ceil(s.h); const x = q.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(s.c, 0, 0, s.w, s.h); return s.c1 = q; }
  function put(c, s, x, y, k) {
    if (k === undefined || (k > 0.999 && k < 1.001)) c.drawImage(s.c1 || own(s), Math.round(x - s.ax), Math.round(y - s.ay));
    else c.drawImage(s.c, x - s.ax * k, y - s.ay * k, s.w * k, s.h * k);
  }
  function E(c, x, y, rx, ry, rot) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, TAU); }
  function FS(c, fill, lw, ink) { c.fillStyle = fill; c.fill(); if (lw !== 0) { c.lineWidth = lw || 2; c.strokeStyle = ink || INK; c.stroke(); } }
  function RG(c, x, y, r, a, b, hx, hy) {
    const g = c.createRadialGradient(x + (hx === undefined ? -r * 0.35 : hx), y + (hy === undefined ? -r * 0.42 : hy), r * 0.06, x, y, r * 1.15);
    g.addColorStop(0, a); g.addColorStop(1, b); return g;
  }
  function LG(c, x0, y0, x1, y1, a, b, m) { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, a); if (m) g.addColorStop(0.5, m); g.addColorStop(1, b); return g; }
  function shadowBlob(c, x, y, rx, ry, a) {
    c.save(); c.translate(x, y); c.scale(1, ry / rx);
    const g = c.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx); g.addColorStop(0, 'rgba(24,12,34,' + a + ')'); g.addColorStop(1, 'rgba(24,12,34,0)');
    c.fillStyle = g; c.fillRect(-rx, -rx, rx * 2, rx * 2); c.restore();
  }
  function eyeGlow(c, x, y, r, col) {
    const g = c.createRadialGradient(x, y, 0, x, y, r * 3.2); g.addColorStop(0, rgba(col, 0.75)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.fillRect(x - r * 3.2, y - r * 3.2, r * 6.4, r * 6.4);
    E(c, x, y, r, r); c.fillStyle = col; c.fill(); E(c, x - r * 0.25, y - r * 0.3, r * 0.45, r * 0.45); c.fillStyle = '#fff'; c.fill();
  }
  function softGlow(c, x, y, r, col, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(col, a)); g.addColorStop(0.4, rgba(col, a * 0.45)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function limb(c, x0, y0, x1, y1, w, col, bend) {
    const mx = (x0 + x1) / 2 + (bend || 0), my = (y0 + y1) / 2;
    c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(mx, my, x1, y1);
    c.strokeStyle = INK; c.lineWidth = w + 2.6; c.stroke(); c.strokeStyle = col; c.lineWidth = w; c.stroke();
  }
  function leafShape(c, x, y, len, wid, rot) {
    c.save(); c.translate(x, y); c.rotate(rot);
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.45, -wid, len, 0); c.quadraticCurveTo(len * 0.45, wid, 0, 0); c.closePath();
    c.restore();
  }
  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  /* ---------- creatures: eight frames of a walk or a wing beat, facing right; the left set is mirrored ---------- */
  const CRP = {
    husk: {
      d: [30, 62, 12], paint(c, f) {
        const s = Math.sin(f * TAU), bob = Math.abs(s) * 2.6;
        shadowBlob(c, 0, 1, 21, 7, 0.42);
        limb(c, -6, -10, -6 + s * 6, -1, 6, '#3d2a1f'); limb(c, 6, -10, 6 - s * 6, -1, 6, '#3d2a1f');
        c.save(); c.translate(0, -23 - bob); c.rotate(s * 0.06);
        limb(c, -12, 2, -19, 7 - s * 4, 3.4, '#5a4030'); limb(c, 13, 3, 20, 8 + s * 4, 3.4, '#5a4030');
        E(c, 0, 0, 16, 17); FS(c, RG(c, 0, 0, 17, '#a9855a', '#4a3424'), 2.2);
        c.strokeStyle = 'rgba(46,26,18,0.5)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-9, -1); c.quadraticCurveTo(-10, 7, -6, 13); c.moveTo(-2, 5); c.lineTo(-1, 15); c.moveTo(-12, 4); c.lineTo(-11, 9); c.stroke();
        c.beginPath(); c.arc(0, -2, 16.4, Math.PI * 1.04, Math.PI * 1.96); c.quadraticCurveTo(9, -6, 3, -8); c.quadraticCurveTo(-2, -4, -7, -7); c.quadraticCurveTo(-12, -3, -16.2, -3.6); c.closePath();
        FS(c, RG(c, 0, -10, 16, '#9bb254', '#55702f'), 2);
        c.strokeStyle = INK; c.lineWidth = 4.4; c.beginPath(); c.moveTo(-2, -17); c.quadraticCurveTo(-5, -24, -1 + s * 2, -29); c.stroke();
        c.strokeStyle = '#5b7d33'; c.lineWidth = 2.2; c.stroke();
        leafShape(c, -1 + s * 2, -29, 12, 4.6, -0.45 + s * 0.2); FS(c, '#b1cc5a', 1.5);
        E(c, 5, 2, 3.7, 4.6); c.fillStyle = '#1b0f14'; c.fill(); E(c, 12, 2, 3, 4.1); c.fill();
        eyeGlow(c, 5.8, 2.4, 1.9, '#ffc552'); eyeGlow(c, 12.4, 2.4, 1.6, '#ffc552');
        c.strokeStyle = '#1b0f14'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(3, 10); c.lineTo(6, 12); c.lineTo(9, 9.6); c.lineTo(12, 11.4); c.stroke();
        c.restore();
      }
    },
    skit: {
      d: [36, 34, 10], paint(c, f) {
        const s = Math.sin(f * TAU), k = Math.cos(f * TAU);
        shadowBlob(c, 0, 1, 24, 6, 0.38);
        for (let i = 0; i < 3; i++) {
          const x = -12 + i * 11, a = i % 2 ? s : -s;
          limb(c, x, -8, x - 5 + a * 7, 0, 2.2, '#6d5226', -3); limb(c, x + 3, -8, x + 8 - a * 7, 0, 2.2, '#8a6a34', 3);
        }
        c.save(); c.translate(0, -10 - Math.abs(k) * 1.2);
        E(c, -13, 1, 9, 6, -0.15); FS(c, RG(c, -13, 1, 9, '#d9bf74', '#80622f'), 2);
        E(c, -2, 0, 10, 7); FS(c, RG(c, -2, 0, 10, '#e4cb80', '#8c6c34'), 2);
        E(c, 10, -1, 8, 6.4, 0.1); FS(c, RG(c, 10, -1, 8, '#ecd58c', '#94733a'), 2);
        c.strokeStyle = 'rgba(70,45,15,0.5)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-16, -3); c.lineTo(-9, 4); c.moveTo(-5, -5); c.lineTo(1, 5); c.stroke();
        c.strokeStyle = INK; c.lineWidth = 1.6; c.beginPath(); c.moveTo(14, -6); c.quadraticCurveTo(22, -16 + s * 3, 29, -13 + s * 4); c.moveTo(12, -6); c.quadraticCurveTo(17, -19 - s * 3, 24, -20 - s * 3); c.stroke();
        eyeGlow(c, 13.5, -2, 1.7, '#ff7a4a');
        c.restore();
      }
    },
    bram: {
      d: [40, 60, 14], paint(c, f) {
        const s = Math.sin(f * TAU), bob = Math.abs(s) * 1.6;
        shadowBlob(c, 0, 2, 30, 10, 0.46);
        limb(c, -14, -9, -14 + s * 5, 0, 8, '#2b2a20'); limb(c, 12, -9, 12 - s * 5, 0, 8, '#2b2a20');
        limb(c, -4, -9, -4 - s * 5, 1, 8, '#34332a'); limb(c, 20, -9, 20 + s * 5, 1, 8, '#34332a');
        c.save(); c.translate(0, -bob);
        E(c, 23, -15, 9, 8); FS(c, RG(c, 23, -15, 9, '#8a7a56', '#40382a'), 2);
        eyeGlow(c, 26.5, -16, 1.8, '#ff9a3a');
        c.beginPath(); c.moveTo(-28, -8); c.bezierCurveTo(-30, -44, 24, -46, 26, -10); c.quadraticCurveTo(0, -2, -28, -8); c.closePath();
        FS(c, RG(c, -2, -24, 30, '#74804a', '#2a2e22'), 2.4);
        c.strokeStyle = 'rgba(20,24,16,0.55)'; c.lineWidth = 1.6; c.beginPath();
        c.moveTo(-18, -9); c.quadraticCurveTo(-16, -28, -6, -39); c.moveTo(-4, -7); c.quadraticCurveTo(-1, -26, 4, -40); c.moveTo(10, -8); c.quadraticCurveTo(13, -24, 14, -35); c.moveTo(-25, -22); c.quadraticCurveTo(0, -17, 24, -22); c.stroke();
        const sp = [[-24, -24, -2.6], [-17, -35, -2.2], [-6, -41, -1.75], [6, -41, -1.4], [17, -35, -0.95], [23, -25, -0.6], [-10, -27, -2.0], [8, -28, -1.2]];
        for (const q of sp) {
          c.save(); c.translate(q[0], q[1]); c.rotate(q[2]);
          c.beginPath(); c.moveTo(-1, -4); c.lineTo(11, 0); c.lineTo(-1, 4); c.closePath(); FS(c, LG(c, 0, 0, 11, 0, '#5a5a3a', '#e8dcb0'), 1.6);
          c.restore();
        }
        c.restore();
      }
    },
    gnat: {
      d: [14, 28, 8], paint(c, f) {
        const s = Math.sin(f * TAU), hop = Math.abs(s) * 6;
        shadowBlob(c, 0, 1, 9 - hop * 0.3, 3.2, 0.36);
        limb(c, -3, -6 - hop, -4 - s * 2, -1 - hop * 0.6, 2, '#3a2c44'); limb(c, 3, -6 - hop, 4 + s * 2, -1 - hop * 0.6, 2, '#3a2c44');
        E(c, 0, -10 - hop, 7, 7 + (1 - Math.abs(s)) * 0.8); FS(c, RG(c, 0, -10 - hop, 7, '#a586b8', '#4a3558'), 1.8);
        leafShape(c, -3, -16 - hop, 8, 2.8, -2.2 + s * 0.3); FS(c, '#c9b0d8', 1.2);
        eyeGlow(c, 2.6, -10.5 - hop, 2.1, '#ffe07a');
      }
    },
    wing: {
      d: [42, 40, 40], fly: 1, paint(c, f) {
        const k = Math.cos(f * TAU), sp = 0.28 + 0.72 * (k * 0.5 + 0.5);
        const wing = up => {
          c.save(); c.translate(-2, up ? -3 : 3); c.scale(1, (up ? -1 : 1) * sp);
          c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-8, 22, -24, 30); c.quadraticCurveTo(-19, 22, -17, 17); c.quadraticCurveTo(-22, 17, -29, 20); c.quadraticCurveTo(-21, 11, -18, 6); c.quadraticCurveTo(-24, 5, -31, 5); c.quadraticCurveTo(-18, -3, 0, 0); c.closePath();
          FS(c, LG(c, 0, 0, -24, 26, up ? '#4a3c6a' : '#5d4c86', up ? '#241c36' : '#2e2444'), 2);
          c.strokeStyle = 'rgba(180,150,220,0.35)'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(-1, 1); c.lineTo(-22, 27); c.moveTo(-1, 1); c.lineTo(-27, 18); c.stroke();
          c.restore();
        };
        wing(true);
        E(c, 0, 0, 13, 9); FS(c, RG(c, 0, 0, 13, '#6a568e', '#2a2040'), 2.2);
        c.beginPath(); c.moveTo(7, -7); c.lineTo(11, -16); c.lineTo(14, -6); c.closePath(); FS(c, '#3a2c55', 1.6);
        c.beginPath(); c.moveTo(2, -8); c.lineTo(4, -16); c.lineTo(8, -8); c.closePath(); FS(c, '#3a2c55', 1.6);
        wing(false);
        eyeGlow(c, 8.5, -1.5, 2, '#ff8ad0');
        c.fillStyle = '#f4ecff'; c.beginPath(); c.moveTo(10, 3); c.lineTo(11.5, 7); c.lineTo(13, 3); c.closePath(); c.fill();
      }
    },
    shell: {
      d: [34, 50, 12], paint(c, f) {
        const s = Math.sin(f * TAU), bob = Math.abs(s) * 1.4;
        shadowBlob(c, 0, 1, 25, 8, 0.42);
        for (let i = 0; i < 3; i++) { const x = -12 + i * 11, a = i % 2 ? s : -s; limb(c, x, -7, x + a * 5, 0, 3.6, '#2a3a40'); }
        c.save(); c.translate(0, -bob);
        E(c, 15, -11, 10, 7.5); FS(c, RG(c, 15, -11, 10, '#4e6a72', '#1e2e36'), 2);
        eyeGlow(c, 20, -12.5, 1.8, '#9af4ff');
        c.strokeStyle = INK; c.lineWidth = 1.6; c.beginPath(); c.moveTo(22, -16); c.quadraticCurveTo(27, -24, 30, -22 + s * 2); c.stroke();
        const P = [[-24, -7], [-21, -24], [-9, -36], [6, -37], [17, -26], [19, -8]];
        c.beginPath(); c.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) c.lineTo(P[i][0], P[i][1]); c.quadraticCurveTo(-2, -2, P[0][0], P[0][1]); c.closePath();
        FS(c, LG(c, -20, -36, 16, -6, '#a8ece8', '#2c6470', '#5fb3bb'), 2.4);
        c.strokeStyle = 'rgba(230,255,255,0.6)'; c.lineWidth = 1.3; c.beginPath();
        c.moveTo(-21, -24); c.lineTo(-6, -19); c.lineTo(6, -37); c.moveTo(-6, -19); c.lineTo(17, -26); c.moveTo(-6, -19); c.lineTo(-4, -6); c.moveTo(-9, -36); c.lineTo(-6, -19); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.moveTo(-18, -24); c.lineTo(-10, -33); c.lineTo(-8, -22); c.closePath(); c.fill();
        c.restore();
      }
    },
    mend: {
      d: [28, 80, 12], paint(c, f) {
        const s = Math.sin(f * TAU), bob = Math.abs(s) * 2;
        shadowBlob(c, 0, 1, 17, 6, 0.38);
        limb(c, -4, -9, -4 + s * 5, -1, 4.6, '#4a6a48'); limb(c, 4, -9, 4 - s * 5, -1, 4.6, '#4a6a48');
        c.save(); c.translate(0, -bob); c.rotate(s * 0.04);
        softGlow(c, 13, -66, 26, '#b6ff8a', 0.55);
        c.strokeStyle = INK; c.lineWidth = 4.6; c.beginPath(); c.moveTo(-3, -44); c.bezierCurveTo(-8, -66, 4, -76, 12, -68); c.stroke(); c.strokeStyle = '#6f9a62'; c.lineWidth = 2.4; c.stroke();
        c.beginPath(); c.moveTo(-10, -8); c.bezierCurveTo(-14, -26, -9, -40, -4, -47); c.quadraticCurveTo(2, -51, 7, -45); c.bezierCurveTo(12, -34, 13, -22, 10, -8); c.quadraticCurveTo(0, -3, -10, -8); c.closePath();
        FS(c, LG(c, -12, 0, 12, 0, '#dcefc0', '#62895c', '#a9cf98'), 2.2);
        c.strokeStyle = 'rgba(60,100,60,0.45)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-5, -10); c.quadraticCurveTo(-7, -26, -2, -42); c.moveTo(4, -9); c.quadraticCurveTo(6, -24, 4, -40); c.stroke();
        E(c, 3, -37, 6, 5); c.fillStyle = '#1e2a22'; c.fill();
        eyeGlow(c, 1.5, -37, 1.5, '#d8ffb0'); eyeGlow(c, 6, -37, 1.3, '#d8ffb0');
        E(c, 13, -66, 7, 8); FS(c, RG(c, 13, -66, 8, '#f6ffe0', '#8fdc5a'), 1.8, 'rgba(40,80,30,0.9)');
        c.restore();
      }
    },
    pod: {
      d: [34, 62, 14], paint(c, f) {
        const s = Math.sin(f * TAU), q = 1 + s * 0.05;
        shadowBlob(c, 0, 2, 27, 9, 0.44);
        limb(c, -9, -9, -9 + s * 5, 0, 7, '#4a4a22'); limb(c, 9, -9, 9 - s * 5, 0, 7, '#4a4a22');
        c.save(); c.translate(0, -27); c.scale(q, 2 - q);
        E(c, 0, 0, 23, 21); FS(c, RG(c, 0, 0, 23, '#cfc86c', '#5e5e28'), 2.4);
        const b = [[-10, -6, 7], [3, -10, 6.5], [-3, 7, 6.5]];
        for (const p of b) { E(c, p[0], p[1], p[2], p[2]); c.fillStyle = 'rgba(60,56,20,0.55)'; c.fill(); c.strokeStyle = 'rgba(240,235,160,0.45)'; c.lineWidth = 1.2; c.stroke(); eyeGlow(c, p[0] + 1, p[1], 1.2, '#fff29a'); }
        E(c, 14, 2, 3, 3.6); c.fillStyle = '#20180c'; c.fill(); eyeGlow(c, 14.6, 2, 1.4, '#ffd24a');
        c.strokeStyle = '#20180c'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(10, 11); c.quadraticCurveTo(15, 14, 19, 9); c.stroke();
        c.restore();
        c.strokeStyle = INK; c.lineWidth = 3.6; c.beginPath(); c.moveTo(-2, -47); c.quadraticCurveTo(-6, -55, -1 + s * 2, -58); c.stroke(); c.strokeStyle = '#8a8a3a'; c.lineWidth = 1.8; c.stroke();
      }
    },
    podl: {
      d: [16, 30, 8], paint(c, f) {
        const s = Math.sin(f * TAU), hop = Math.abs(s) * 3;
        shadowBlob(c, 0, 1, 10, 3.6, 0.36);
        limb(c, -3, -5 - hop, -4 - s * 3, -1, 2.6, '#4a4a22'); limb(c, 3, -5 - hop, 4 + s * 3, -1, 2.6, '#4a4a22');
        E(c, 0, -11 - hop, 8.5, 8); FS(c, RG(c, 0, -11 - hop, 9, '#dcd67a', '#6a6a2c'), 1.8);
        eyeGlow(c, 3.4, -11.5 - hop, 1.7, '#fff29a');
      }
    },
    snuf: {
      d: [38, 68, 12], paint(c, f) {
        const s = Math.sin(f * TAU), k = Math.cos(f * TAU);
        shadowBlob(c, 0, 2, 23, 8, 0.5);
        softGlow(c, 0, -22, 40, '#1a1030', 0.5);
        c.save(); c.translate(0, -2 - Math.abs(s) * 1.5);
        c.beginPath(); c.moveTo(-3, -58); c.quadraticCurveTo(-8, -62, -12, -56 + s); c.quadraticCurveTo(-7, -56, -6, -50);
        c.bezierCurveTo(-16, -34, -20, -14, -19 + k * 1.5, -2); c.quadraticCurveTo(-13, 2 + s, -8, -2); c.quadraticCurveTo(-3, 2 - s, 2, -2); c.quadraticCurveTo(8, 2 + s, 13, -2); c.quadraticCurveTo(17, 1, 19 + k * 1.5, -3);
        c.bezierCurveTo(18, -18, 12, -40, 4, -54); c.quadraticCurveTo(1, -58, -3, -58); c.closePath();
        FS(c, LG(c, -18, 0, 18, 0, '#544670', '#17121f', '#322945'), 2.4);
        c.strokeStyle = INK; c.lineWidth = 9; c.beginPath(); c.moveTo(6, -40); c.quadraticCurveTo(20, -42, 28, -30 + s * 2); c.stroke();
        c.strokeStyle = '#2a2238'; c.lineWidth = 6.4; c.stroke();
        E(c, 29, -29 + s * 2, 5.4, 6.4, 0.5); FS(c, '#0c0810', 2);
        c.fillStyle = '#e9e2ff'; c.beginPath(); c.arc(4, -44, 4, Math.PI * 0.15, Math.PI * 0.95); c.closePath(); c.fill();
        softGlow(c, 4, -43, 9, '#cdbcff', 0.6);
        c.restore();
      }
    },
    brute: {
      d: [58, 90, 16], paint(c, f) {
        const s = Math.sin(f * TAU), bob = Math.abs(s) * 2;
        shadowBlob(c, 0, 3, 46, 13, 0.5);
        limb(c, -24, -16, -24 + s * 7, 0, 12, '#2e1b14'); limb(c, 16, -16, 16 - s * 7, 0, 12, '#2e1b14');
        limb(c, -10, -14, -10 - s * 7, 1, 13, '#412820'); limb(c, 28, -14, 28 + s * 7, 1, 13, '#412820');
        c.save(); c.translate(0, -bob);
        E(c, -2, -40, 36, 27); FS(c, RG(c, -2, -40, 36, '#99623f', '#371f16'), 2.8);
        c.strokeStyle = 'rgba(30,14,10,0.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-26, -34); c.quadraticCurveTo(-20, -20, -22, -16); c.moveTo(-8, -64); c.quadraticCurveTo(-12, -40, -6, -15); c.moveTo(10, -62); c.quadraticCurveTo(8, -40, 12, -18); c.stroke();
        E(c, -14, -66, 9, 5); FS(c, RG(c, -14, -67, 9, '#e9dcc0', '#a08a66'), 1.8); E(c, -1, -69, 7, 4); FS(c, RG(c, -1, -70, 7, '#e9dcc0', '#a08a66'), 1.8);
        E(c, -22, -58, 10, 5, -0.4); FS(c, RG(c, -22, -60, 10, '#93a650', '#4c6a2c'), 1.8);
        E(c, 34, -36, 17, 15); FS(c, RG(c, 34, -36, 17, '#8a563a', '#2e1a14'), 2.6);
        const horn = (y, up) => {
          c.beginPath(); c.moveTo(36, y); c.quadraticCurveTo(56, y + up * 4, 54, y + up * 22); c.quadraticCurveTo(46, y + up * 8, 30, y + up * 7); c.closePath();
          FS(c, LG(c, 34, y, 54, y + up * 20, '#b9a37c', '#fff4d4'), 2.2);
        };
        horn(-46, -1); horn(-30, 1);
        E(c, 41, -40, 3.4, 4); c.fillStyle = '#160a0a'; c.fill(); eyeGlow(c, 41.6, -40, 2.2, '#ff6a3a');
        c.strokeStyle = '#160a0a'; c.lineWidth = 2; c.beginPath(); c.moveTo(44, -28); c.lineTo(50, -27); c.stroke();
        c.restore();
      }
    },
    hawk: {
      d: [64, 60, 60], fly: 1, paint(c, f) {
        const k = Math.cos(f * TAU), sp = 0.3 + 0.7 * (k * 0.5 + 0.5);
        const wing = up => {
          c.save(); c.translate(-4, up ? -5 : 5); c.scale(1, (up ? -1 : 1) * sp);
          c.beginPath(); c.moveTo(6, 0); c.quadraticCurveTo(0, 30, -26, 50); c.lineTo(-25, 40); c.lineTo(-35, 42); c.lineTo(-31, 32); c.lineTo(-42, 31); c.lineTo(-36, 22); c.lineTo(-46, 18); c.quadraticCurveTo(-26, 0, 6, 0); c.closePath();
          FS(c, LG(c, 0, 0, -34, 40, up ? '#3d3a52' : '#55506e', up ? '#191622' : '#25202f'), 2.4);
          c.strokeStyle = 'rgba(210,200,170,0.4)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(0, 6); c.lineTo(-24, 42); c.moveTo(-2, 4); c.lineTo(-34, 32); c.moveTo(-4, 2); c.lineTo(-38, 21); c.stroke();
          c.restore();
        };
        wing(true);
        c.beginPath(); c.moveTo(-34, 0); c.quadraticCurveTo(-20, -6, -10, -4); c.lineTo(-10, 4); c.quadraticCurveTo(-20, 6, -34, 0); c.closePath(); FS(c, '#2c2838', 2);
        E(c, 2, 0, 21, 13); FS(c, RG(c, 2, 0, 21, '#5a5474', '#1e1a2a'), 2.6);
        for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-10 + i * 9, -11); c.quadraticCurveTo(-4 + i * 9, -15, 0 + i * 9, -10); c.lineTo(-3 + i * 9, -3); c.closePath(); FS(c, LG(c, 0, -14, 0, -3, '#f0e4c4', '#a8966c'), 1.6); }
        wing(false);
        E(c, 22, -2, 10, 8.4); FS(c, RG(c, 22, -2, 10, '#6a6486', '#2a2438'), 2.2);
        c.beginPath(); c.moveTo(29, -5); c.quadraticCurveTo(41, -2, 36, 6); c.quadraticCurveTo(33, 2, 28, 2); c.closePath(); FS(c, '#e8c26a', 1.8);
        eyeGlow(c, 24.5, -4, 2.2, '#ff5a6a');
      }
    },
    boss1: {
      d: [112, 196, 24], ss: 1.4, paint(c, f) {
        const s = Math.sin(f * TAU), bob = Math.abs(s) * 3;
        shadowBlob(c, 0, 4, 84, 22, 0.55);
        const legs = [[-44, s, '#241711'], [30, -s, '#241711'], [-26, -s, '#35231a'], [46, s, '#35231a']];
        for (const l of legs) { limb(c, l[0], -64, l[0] + l[1] * 10 - 4, -28, 13, l[2], l[1] * 6); limb(c, l[0] + l[1] * 10 - 4, -28, l[0] + l[1] * 16, 0, 9, l[2]); }
        c.save(); c.translate(0, -bob);
        E(c, -4, -82, 58, 36); FS(c, RG(c, -4, -82, 58, '#7a5a40', '#22150f'), 3.2);
        c.strokeStyle = 'rgba(14,8,6,0.55)'; c.lineWidth = 2.4; c.beginPath();
        for (let i = 0; i < 6; i++) { const x = -46 + i * 16; c.moveTo(x, -110 + Math.abs(i - 2.5) * 5); c.quadraticCurveTo(x + 6, -84, x + 1, -54 - Math.abs(i - 2.5) * 3); }
        c.stroke();
        softGlow(c, 16, -80, 44, '#7dffb0', 0.6);
        c.beginPath(); c.moveTo(8, -98); c.lineTo(20, -84); c.lineTo(12, -72); c.lineTo(24, -62); c.lineTo(16, -76); c.lineTo(27, -86); c.closePath(); FS(c, '#c8ffd8', 1.4, 'rgba(20,60,40,0.9)');
        const moss = [[-40, -104, 15, 7], [-16, -116, 18, 7], [-52, -84, 9, 14]];
        for (const m of moss) { E(c, m[0], m[1], m[2], m[3], -0.2); FS(c, RG(c, m[0], m[1] - 2, m[2], '#8fa24e', '#40582a'), 2); }
        c.strokeStyle = '#506a34'; c.lineWidth = 2.2; c.beginPath(); for (let i = 0; i < 6; i++) { const x = -48 + i * 13; c.moveTo(x, -56); c.quadraticCurveTo(x + s * 3, -46, x - 2, -36 - (i % 3) * 5); } c.stroke();
        // neck and head
        c.beginPath(); c.moveTo(34, -104); c.quadraticCurveTo(58, -128, 62, -150); c.lineTo(84, -140); c.quadraticCurveTo(74, -104, 46, -72); c.closePath(); FS(c, LG(c, 30, -100, 86, -140, '#5c4230', '#2c1c14'), 3);
        c.beginPath(); c.moveTo(56, -160); c.quadraticCurveTo(78, -170, 96, -150); c.quadraticCurveTo(106, -136, 100, -128); c.quadraticCurveTo(84, -128, 62, -140); c.closePath(); FS(c, RG(c, 76, -150, 26, '#84644a', '#2e1e16'), 3);
        E(c, 80, -151, 4.6, 5.4); c.fillStyle = '#0c0606'; c.fill(); eyeGlow(c, 81, -151, 3, '#8dffb8');
        // antlers
        const ant = (x, y, a, len, dep) => {
          const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len;
          c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + x1) / 2 - Math.sin(a) * 6, (y + y1) / 2 + Math.cos(a) * 6, x1, y1);
          c.strokeStyle = INK; c.lineWidth = dep * 2.4 + 3.4; c.stroke(); c.strokeStyle = dep > 1 ? '#cdbb98' : '#eee2c6'; c.lineWidth = dep * 2.4; c.stroke();
          if (dep > 0) { ant(x1, y1, a - 0.55, len * 0.62, dep - 1); ant(x + (x1 - x) * 0.55, y + (y1 - y) * 0.55, a + 0.7, len * 0.5, dep - 1); }
        };
        ant(64, -164, -1.9, 34, 2); ant(74, -168, -1.15, 36, 2);
        c.restore();
      }
    },
    boss2: {
      d: [112, 132, 26], ss: 1.4, paint(c, f) {
        const s = Math.sin(f * TAU), q = 1 + s * 0.035;
        shadowBlob(c, 0, 5, 96, 24, 0.55);
        limb(c, 44, -18, 62 + s * 8, 0, 16, '#22382f'); limb(c, 20, -16, 30 - s * 8, 2, 16, '#2a4438');
        limb(c, -50, -18, -64 - s * 6, 0, 18, '#22382f');
        c.save(); c.translate(0, -44); c.scale(q, 2 - q);
        E(c, 0, 0, 82, 50); FS(c, RG(c, 0, 0, 82, '#6f9a7a', '#16302c'), 3.4);
        E(c, 6, 22, 60, 24); c.fillStyle = 'rgba(220,235,190,0.28)'; c.fill();
        const spots = [[-46, -10, 12], [-22, -30, 15], [8, -36, 14], [-58, 12, 9], [-30, 2, 10], [34, -28, 11]];
        for (const p of spots) { softGlow(c, p[0], p[1], p[2] * 2, '#b8ff9a', 0.5); E(c, p[0], p[1], p[2], p[2] * 0.9); FS(c, RG(c, p[0], p[1], p[2], '#f4ffd0', '#7cc85a'), 1.8, 'rgba(20,50,30,0.9)'); E(c, p[0] + 2, p[1] + 1, p[2] * 0.35, p[2] * 0.35); c.fillStyle = 'rgba(30,60,30,0.6)'; c.fill(); }
        c.strokeStyle = '#0e1c18'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(30, 20); c.quadraticCurveTo(60, 30, 80, 6); c.stroke();
        E(c, 58, -22, 10, 9); FS(c, RG(c, 58, -22, 10, '#8cb890', '#2a4a3a'), 2.4); E(c, 60, -22, 4.4, 5); c.fillStyle = '#0a0f0c'; c.fill(); eyeGlow(c, 61, -22.5, 2.6, '#ffe07a');
        E(c, 36, -34, 8, 7); FS(c, RG(c, 36, -34, 8, '#8cb890', '#2a4a3a'), 2.2); eyeGlow(c, 38, -34, 2.2, '#ffe07a');
        c.restore();
      }
    },
    boss3: {
      d: [150, 130, 130], ss: 1.3, fly: 1, paint(c, f) {
        const k = Math.cos(f * TAU), sp = 0.42 + 0.58 * (k * 0.5 + 0.5);
        const wing = up => {
          c.save(); c.translate(-6, up ? -8 : 8); c.scale(1, (up ? -1 : 1) * sp);
          c.beginPath(); c.moveTo(14, 0); c.bezierCurveTo(30, 50, 0, 116, -60, 120); c.bezierCurveTo(-96, 116, -116, 86, -106, 52); c.bezierCurveTo(-98, 24, -40, 2, 14, 0); c.closePath();
          FS(c, LG(c, 10, 0, -90, 110, up ? '#3a2c66' : '#4b3a86', up ? '#0e0a1e' : '#150f2a', up ? '#231a44' : '#2e2258'), 3.2);
          c.strokeStyle = 'rgba(190,170,255,0.3)'; c.lineWidth = 1.6; c.beginPath(); for (let i = 0; i < 5; i++) { c.moveTo(6, 4); c.quadraticCurveTo(-20 - i * 8, 40, -40 - i * 14, 112 - i * 18); } c.stroke();
          softGlow(c, -52, 66, 44, '#ffd98a', 0.4);
          E(c, -52, 66, 24, 24); FS(c, '#120c22', 2); E(c, -52, 66, 18, 18); c.fillStyle = '#e9c66a'; c.fill(); E(c, -52, 66, 12, 12); c.fillStyle = '#7a4ab8'; c.fill(); E(c, -50, 64, 6, 6); c.fillStyle = '#0c0816'; c.fill(); E(c, -48, 62, 2, 2); c.fillStyle = '#fff'; c.fill();
          c.fillStyle = 'rgba(230,220,255,0.7)'; for (let i = 0; i < 9; i++) { E(c, -92 + i * 11, 104 - Math.abs(i - 4) * 4, 1.6, 1.6); c.fill(); }
          c.restore();
        };
        wing(true);
        c.beginPath(); c.moveTo(-58, 0); c.quadraticCurveTo(-30, -14, 0, -12); c.lineTo(0, 12); c.quadraticCurveTo(-30, 14, -58, 0); c.closePath(); FS(c, LG(c, -58, 0, 0, 0, '#1b1432', '#3a2c66'), 2.8);
        c.strokeStyle = 'rgba(190,170,255,0.3)'; c.lineWidth = 1.4; c.beginPath(); for (let i = 0; i < 5; i++) { c.moveTo(-48 + i * 10, -8); c.lineTo(-48 + i * 10, 8); } c.stroke();
        E(c, 12, 0, 26, 18); FS(c, RG(c, 12, 0, 26, '#6a58a8', '#1c1436'), 3);
        wing(false);
        E(c, 38, 0, 14, 12); FS(c, RG(c, 38, 0, 14, '#5a488e', '#1c1436'), 2.6);
        eyeGlow(c, 44, -5, 3, '#ffd98a'); eyeGlow(c, 44, 5, 3, '#ffd98a');
        c.strokeStyle = INK; c.lineWidth = 2.4; for (const sg of [-1, 1]) { c.beginPath(); c.moveTo(46, sg * 8); c.quadraticCurveTo(66, sg * 22, 84, sg * (14 + k * 4)); c.stroke(); for (let i = 0; i < 5; i++) { const t = 0.3 + i * 0.15, x = 46 + t * 38, y = sg * (8 + t * 12); c.beginPath(); c.moveTo(x, y); c.lineTo(x + 3, y + sg * 8); c.stroke(); } }
      }
    }
  };
  const crCache = {};
  function crSprite(kind) {
    let s = crCache[kind];
    if (s) return s;
    const P = CRP[kind], d = P.d, n = 8, ss = P.ss || 2;
    s = crCache[kind] = { r: [], l: [], fly: !!P.fly, hw: d[0], up: d[1] };
    for (let i = 0; i < n; i++) { const fr = mk(d[0] * 2, d[1] + d[2], d[0], d[1], c => P.paint(c, i / n), ss); s.r.push(fr); s.l.push(flip(fr)); }
    return s;
  }

  /* ---------- the warden ---------- */
  function paintWarden(c, f, idle) {
    const s = idle ? 0 : Math.sin(f * TAU), bob = idle ? Math.sin(f * TAU) * 0.9 : Math.abs(s) * 2.4, sw = idle ? Math.sin(f * TAU) * 0.1 : s * 0.26;
    shadowBlob(c, 0, 1, 19, 6.5, 0.45);
    limb(c, -5, -9, -5 + s * 7, -1, 6.6, '#3a2a22'); limb(c, 5, -9, 5 - s * 7, -1, 6.6, '#3a2a22');
    c.save(); c.translate(0, -bob);
    c.beginPath(); c.moveTo(-5, -42); c.quadraticCurveTo(-19, -42 + s * 3, -29, -34 - s * 5); c.lineTo(-27, -27 - s * 5); c.quadraticCurveTo(-17, -35, -6, -35); c.closePath(); FS(c, LG(c, -6, -40, -28, -30, '#e88a3a', '#b9501e'), 1.8);
    c.beginPath(); c.moveTo(-9, -45); c.bezierCurveTo(-20, -30, -18, -14, -16, -6); c.quadraticCurveTo(-8, -1, 0, -5); c.quadraticCurveTo(8, -1, 16, -6); c.bezierCurveTo(18, -14, 19, -30, 9, -45); c.closePath();
    FS(c, LG(c, -17, 0, 17, 0, '#458a6c', '#1c3d35', '#2f6451'), 2.3);
    c.strokeStyle = 'rgba(255,228,160,0.6)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-15, -11); c.quadraticCurveTo(-8, -6, 0, -10); c.quadraticCurveTo(8, -6, 15, -11); c.stroke();
    c.strokeStyle = 'rgba(16,34,30,0.45)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-6, -36); c.quadraticCurveTo(-9, -20, -8, -8); c.moveTo(5, -36); c.quadraticCurveTo(8, -20, 7, -8); c.stroke();
    // staff and lantern
    c.strokeStyle = INK; c.lineWidth = 5.6; c.beginPath(); c.moveTo(14, -4); c.lineTo(15, -66); c.quadraticCurveTo(16, -80, 26, -79); c.quadraticCurveTo(31, -78, 30, -72); c.stroke();
    c.strokeStyle = '#7b583a'; c.lineWidth = 3.2; c.stroke();
    E(c, 14.5, -30, 3.8, 3.8); FS(c, '#edcaa0', 1.6);
    c.save(); c.translate(30, -72); c.rotate(sw);
    softGlow(c, 0, 13, 26, '#ffcf70', 0.7);
    c.strokeStyle = '#4a3220'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 6); c.stroke();
    c.beginPath(); c.moveTo(-6, 7); c.lineTo(0, 3); c.lineTo(6, 7); c.closePath(); FS(c, '#5a3d24', 1.5);
    rr(c, -5.5, 7, 11, 13, 3); FS(c, RG(c, 0, 13, 8, '#fffbe0', '#ffad3a', 0, 0), 1.6, '#4a3220');
    c.strokeStyle = '#4a3220'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, 7); c.lineTo(0, 20); c.stroke();
    rr(c, -6.5, 19.5, 13, 3, 1.2); FS(c, '#5a3d24', 1.3);
    c.restore();
    // hood
    c.beginPath(); c.moveTo(-13, -44); c.bezierCurveTo(-17, -62, -6, -72, 4, -70); c.bezierCurveTo(-4, -76, -18, -74, -25, -66 + s * 2); c.quadraticCurveTo(-18, -68, -15, -62); c.closePath(); FS(c, '#2a5a48', 2);
    c.beginPath(); c.moveTo(-13, -44); c.bezierCurveTo(-16, -66, 8, -72, 14, -53); c.quadraticCurveTo(15, -44, 9, -40); c.quadraticCurveTo(-2, -36, -13, -44); c.closePath();
    FS(c, RG(c, 0, -55, 16, '#58a482', '#22483c'), 2.3);
    E(c, 4.5, -50.5, 8, 7.4); c.fillStyle = '#15111a'; c.fill();
    eyeGlow(c, 2.4, -50.5, 1.9, '#ffe9a8'); eyeGlow(c, 8.2, -50.5, 1.7, '#ffe9a8');
    c.restore();
  }
  let wardenSpr = null;
  function wardenSprites() {
    if (wardenSpr) return wardenSpr;
    const s = wardenSpr = { r: [], l: [], ir: [], il: [] };
    for (let i = 0; i < 8; i++) { const f = mk(84, 104, 40, 90, c => paintWarden(c, i / 8, false)); s.r.push(f); s.l.push(flip(f)); }
    for (let i = 0; i < 4; i++) { const f = mk(84, 104, 40, 90, c => paintWarden(c, i / 4, true)); s.ir.push(f); s.il.push(flip(f)); }
    return s;
  }

  /* ---------- towers: a still base and a moving top for each growth ---------- */
  const TWP = {
    thorn: {
      piv: L => [0, -46 - L * 5], mode: 'aim',
      base(c, L) {
        shadowBlob(c, 0, 3, 38, 12, 0.42);
        const n = 7 + L, ls = [];
        for (let i = 0; i < n; i++) ls.push(i / n * TAU + 0.3);
        ls.sort((a, b) => Math.sin(a) - Math.sin(b));
        for (const a of ls) { c.save(); c.scale(1, 0.5); leafShape(c, 0, 0, 34 + L * 3, 11, a); c.restore(); FS(c, LG(c, 0, -14, 0, 14, '#6ba04c', '#3c6a34'), 1.8); }
        const top = -46 - L * 5, twin = L >= 2;
        const stem = (x1, y1, bend) => { c.beginPath(); c.moveTo(0, -2); c.quadraticCurveTo(bend, y1 * 0.55, x1, y1); c.strokeStyle = INK; c.lineWidth = 9.6; c.stroke(); c.strokeStyle = '#4f8240'; c.lineWidth = 6.4; c.stroke(); c.strokeStyle = 'rgba(190,230,140,0.5)'; c.lineWidth = 1.6; c.stroke(); };
        if (twin) { stem(-12, top + 4, -16); stem(12, top - 3, 16); } else stem(0, top, -9);
        for (let i = 0; i < 3 + L; i++) { const y = -10 - i * 8, sg = i % 2 ? 1 : -1; c.beginPath(); c.moveTo(sg * 2 - 4, y); c.lineTo(sg * 9 - 3, y - 3); c.lineTo(sg * 2 - 4, y - 5); c.closePath(); FS(c, L >= 3 ? '#ffd76a' : '#d8e8a0', 1.3); }
        if (L >= 1) { leafShape(c, -3, -18, 20, 6.5, Math.PI + 0.5); FS(c, '#7db45a', 1.6); leafShape(c, 1, -24, 18, 6, -0.6); FS(c, '#7db45a', 1.6); }
        if (L >= 3) { softGlow(c, 0, -8, 26, '#ffd76a', 0.35); }
      },
      top(c, L) {
        const len = 22 + L * 2, w = 12 + L;
        for (const a of [2.5, -2.5, Math.PI]) { leafShape(c, -4, 0, 13 + L, 5, a); FS(c, '#5d9146', 1.5); }
        c.beginPath(); c.moveTo(-9, 0); c.bezierCurveTo(-9, -w - 2, len * 0.5, -w, len, -3.4); c.lineTo(len, 3.4); c.bezierCurveTo(len * 0.5, w, -9, w + 2, -9, 0); c.closePath();
        FS(c, RG(c, 2, 0, len * 0.8, L >= 3 ? '#ff8a9a' : '#ee6a80', L >= 3 ? '#a3243e' : '#8a2238'), 2.1);
        c.strokeStyle = 'rgba(90,10,30,0.5)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-6, -4); c.quadraticCurveTo(8, -w * 0.5, len - 3, -1.5); c.moveTo(-6, 4); c.quadraticCurveTo(8, w * 0.5, len - 3, 1.5); c.stroke();
        E(c, len, 0, 2.6, 3.6); c.fillStyle = '#2a0812'; c.fill();
        for (const sg of [-1, 1]) { c.beginPath(); c.moveTo(len - 3, sg * 3.6); c.lineTo(len + 5, sg * 6.5); c.lineTo(len - 1, sg * 1.2); c.closePath(); FS(c, L >= 3 ? '#ffd76a' : '#f4e4c0', 1.2); }
        c.fillStyle = 'rgba(255,255,255,0.4)'; E(c, 0, -w * 0.45, 5, 2.4, -0.2); c.fill();
      }
    },
    puff: {
      piv: L => [0, -38 - L * 4], mode: 'squash',
      base(c, L) {
        shadowBlob(c, 0, 3, 40, 12, 0.42);
        const side = (x, y, r, col) => { c.beginPath(); c.moveTo(x - r * 0.25, y); c.lineTo(x - r * 0.2, y - r * 0.9); c.lineTo(x + r * 0.2, y - r * 0.9); c.lineTo(x + r * 0.25, y); c.closePath(); FS(c, '#e6d9b8', 1.6); c.beginPath(); c.moveTo(x - r, y - r * 0.8); c.bezierCurveTo(x - r, y - r * 2, x + r, y - r * 2, x + r, y - r * 0.8); c.closePath(); FS(c, RG(c, x, y - r * 1.3, r, lite(col, 0.25), dark(col, 0.35)), 1.8); };
        const col = ['#c98d4b', '#b5533a', '#8d5fb0', '#b0468e'][L];
        if (L >= 1) side(-26, 1, 9 + L, col);
        if (L >= 2) side(27, 2, 8 + L, col);
        if (L >= 3) { side(-14, 5, 7, col); softGlow(c, 0, -6, 30, '#ff9ad8', 0.3); }
        const h = 38 + L * 4;
        c.beginPath(); c.moveTo(-12, 1); c.quadraticCurveTo(-7, -h * 0.5, -9, -h); c.lineTo(9, -h); c.quadraticCurveTo(7, -h * 0.5, 13, 1); c.quadraticCurveTo(0, 6, -12, 1); c.closePath();
        FS(c, LG(c, -12, 0, 13, 0, '#f4ead0', '#a8987a', '#e0d2b2'), 2.2);
        E(c, 0, -h * 0.55, 11, 3.6); FS(c, '#d8c8a4', 1.5);
        c.strokeStyle = '#5d8a40'; c.lineWidth = 2; c.beginPath(); for (let i = -3; i <= 3; i++) { c.moveTo(i * 6, 3); c.quadraticCurveTo(i * 7, -4, i * 8.5, -9 - (i & 1) * 3); } c.stroke();
      },
      top(c, L) {
        const R = 31 + L * 3, Hh = 27 + L * 2, col = ['#c98d4b', '#b5533a', '#8d5fb0', '#b0468e'][L];
        E(c, 0, 0, R, R * 0.26); FS(c, '#eadbba', 2);
        c.strokeStyle = 'rgba(120,96,60,0.5)'; c.lineWidth = 1; c.beginPath(); for (let i = -6; i <= 6; i++) { c.moveTo(i * 1.2, 0); c.lineTo(i * R / 7, R * 0.2 * Math.sqrt(1 - (i / 7) * (i / 7)) + 1); } c.stroke();
        c.beginPath(); c.moveTo(-R, 0); c.bezierCurveTo(-R, -Hh * 1.4, R, -Hh * 1.4, R, 0); c.quadraticCurveTo(0, -R * 0.2, -R, 0); c.closePath();
        FS(c, RG(c, 0, -Hh * 0.5, R, lite(col, 0.3), dark(col, 0.4)), 2.3);
        const sp = [[-R * 0.5, -Hh * 0.5, 6], [R * 0.1, -Hh * 0.8, 7], [R * 0.55, -Hh * 0.42, 5], [-R * 0.12, -Hh * 0.3, 4], [R * 0.3, -Hh * 0.2, 3.4], [-R * 0.75, -Hh * 0.2, 3.4]];
        for (let i = 0; i < 3 + L; i++) { const p = sp[i]; if (L >= 2) softGlow(c, p[0], p[1], p[2] * 2.4, '#ffd0ff', 0.5); E(c, p[0], p[1], p[2], p[2] * 0.8); c.fillStyle = L >= 2 ? '#ffe9ff' : '#f6ead0'; c.fill(); }
        c.fillStyle = 'rgba(255,255,255,0.3)'; E(c, -R * 0.35, -Hh * 0.75, R * 0.3, Hh * 0.16, -0.5); c.fill();
      }
    },
    tangle: {
      piv: () => [0, -16], mode: 'sway',
      base(c, L) {
        shadowBlob(c, 0, 3, 44, 14, 0.4);
        E(c, 0, 0, 34, 13); FS(c, RG(c, 0, 0, 34, '#6a5840', '#3a2e22'), 2);
        c.lineWidth = 3.4;
        for (let i = 0; i < 6 + L * 2; i++) {
          const a = i / (6 + L * 2) * TAU + 0.2, r = 34 + (i % 3) * 7, x = Math.cos(a) * r, y = Math.sin(a) * r * 0.42;
          c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(x * 0.5 - y * 0.5, y * 0.5 + x * 0.2, x, y); c.strokeStyle = INK; c.lineWidth = 5.6; c.stroke(); c.strokeStyle = i % 2 ? '#5d9442' : '#4b7c3a'; c.lineWidth = 3.2; c.stroke();
          leafShape(c, x, y, 9, 3.6, a); FS(c, '#8fc25a', 1.3);
        }
        E(c, 0, -11, 13, 14); FS(c, RG(c, 0, -11, 14, '#8c7450', '#3e2e20'), 2.2);
        c.strokeStyle = 'rgba(40,24,14,0.6)'; c.lineWidth = 1.6; c.beginPath(); c.arc(0, -11, 7, 0.4, 5); c.arc(0, -11, 3.4, 5, 8.6); c.stroke();
      },
      top(c, L) {
        const n = 3 + L;
        for (let i = 0; i < n; i++) {
          const a = i / n * TAU;
          c.save(); c.rotate(a);
          const len = 30 + L * 3 + (i % 2) * 6;
          c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(len * 0.4, -14, len * 0.9, -12, len, 2); c.bezierCurveTo(len * 1.02, 10, len * 0.82, 12, len * 0.78, 5);
          c.strokeStyle = INK; c.lineWidth = 7.4; c.stroke(); c.strokeStyle = L >= 2 ? '#3f7a3a' : '#57964a'; c.lineWidth = 4.6; c.stroke(); c.strokeStyle = 'rgba(200,240,150,0.45)'; c.lineWidth = 1.3; c.stroke();
          for (let k = 1; k <= 3; k++) { const t = k / 4, x = len * t, y = -11 * Math.sin(t * Math.PI) - 2; c.beginPath(); c.moveTo(x - 3, y); c.lineTo(x, y - (L >= 2 ? 9 : 6)); c.lineTo(x + 3, y); c.closePath(); FS(c, L >= 2 ? '#f2e6c0' : '#b8d88a', 1.2); }
          leafShape(c, len * 0.5, -9, 12, 4.4, -0.9); FS(c, '#8fc25a', 1.3);
          if (L >= 3) { softGlow(c, len * 0.8, 5, 14, '#ff9ad0', 0.6); for (let p = 0; p < 5; p++) { E(c, len * 0.8 + Math.cos(p * 1.256) * 4, 5 + Math.sin(p * 1.256) * 4, 3, 3); c.fillStyle = '#ffb8e0'; c.fill(); } E(c, len * 0.8, 5, 2, 2); c.fillStyle = '#fff2a0'; c.fill(); }
          c.restore();
        }
        E(c, 0, 0, 7, 7); FS(c, '#6a8a40', 1.8);
      }
    },
    gale: {
      piv: L => [3, -76 - L * 6], mode: 'spin',
      base(c, L) {
        shadowBlob(c, 0, 3, 30, 10, 0.4);
        c.strokeStyle = '#5d8a40'; c.lineWidth = 2.2; c.beginPath(); for (let i = -4; i <= 4; i++) { c.moveTo(i * 4, 3); c.quadraticCurveTo(i * 6, -8, i * 8, -14 - (i & 1) * 5); } c.stroke();
        const n = 3 + (L > 0 ? 1 : 0) + (L > 2 ? 1 : 0), top = -76 - L * 6;
        for (let i = 0; i < n; i++) {
          const x0 = (i - (n - 1) / 2) * 7, x1 = x0 * 0.5 + 3 + (i - (n - 1) / 2) * 3, y1 = top + 8 + Math.abs(i - (n - 1) / 2) * 12;
          c.beginPath(); c.moveTo(x0, 0); c.quadraticCurveTo(x0 - 2, y1 * 0.5, x1, y1);
          c.strokeStyle = INK; c.lineWidth = 7.6; c.stroke(); c.strokeStyle = i % 2 ? '#c6d294' : '#aebd7c'; c.lineWidth = 5; c.stroke(); c.strokeStyle = 'rgba(255,255,230,0.5)'; c.lineWidth = 1.3; c.stroke();
          c.strokeStyle = 'rgba(80,90,40,0.7)'; c.lineWidth = 1.5; for (let k = 1; k < 5; k++) { const t = k / 5, x = x0 + (x1 - x0) * t * t - 2 * t * (1 - t), y = y1 * t; c.beginPath(); c.moveTo(x - 3, y); c.lineTo(x + 3, y); c.stroke(); }
        }
        E(c, 0, -26, 12, 4); FS(c, '#9a5f3a', 1.8); E(c, 0, -30, 11, 3.6); FS(c, '#b9774a', 1.6);
        leafShape(c, 5, -30, 30, 4.5, -0.5); FS(c, '#9cb86a', 1.4); leafShape(c, -5, -34, 26, 4, Math.PI + 0.6); FS(c, '#8aa85c', 1.4);
        if (L >= 3) softGlow(c, 3, top + 6, 28, '#9af0ff', 0.4);
      },
      top(c, L) {
        const len = 25 + L * 3;
        for (let i = 0; i < 3; i++) {
          const a = i / 3 * TAU;
          leafShape(c, Math.cos(a) * 3, Math.sin(a) * 3, len, 8 + L, a + 0.25); FS(c, LG(c, 0, 0, Math.cos(a) * len, Math.sin(a) * len, '#fbf4dc', L >= 2 ? '#9adbe8' : '#d8cfa8'), 1.8);
          c.strokeStyle = 'rgba(70,130,150,0.6)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a + 0.2) * len * 0.85, Math.sin(a + 0.2) * len * 0.85); c.stroke();
        }
        E(c, 0, 0, 5.4, 5.4); FS(c, RG(c, 0, 0, 5.4, '#d8f6ff', '#4f9cb0'), 1.6);
      }
    },
    sun: {
      piv: L => [0, -90 - L * 7], mode: 'bob',
      base(c, L) {
        shadowBlob(c, 0, 3, 40, 12, 0.44);
        const st = (x, y, w, h) => { c.beginPath(); c.moveTo(x - w, y); c.lineTo(x - w * 0.8, y - h * 0.8); c.lineTo(x - w * 0.2, y - h); c.lineTo(x + w * 0.6, y - h * 0.9); c.lineTo(x + w, y); c.quadraticCurveTo(x, y + 4, x - w, y); c.closePath(); FS(c, LG(c, x - w, 0, x + w, 0, '#b6aea0', '#4c4648', '#8a8378'), 2.2); };
        if (L >= 2) { st(-32, 2, 9, 26); st(31, 3, 8, 22); }
        if (L >= 3) { st(-18, 7, 6, 12); st(20, 8, 6, 11); }
        const h = 60 + L * 5; st(0, 2, 16, h);
        c.strokeStyle = 'rgba(40,36,40,0.5)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-8, -6); c.lineTo(-5, -20); c.lineTo(-9, -30); c.moveTo(8, -h * 0.7); c.lineTo(5, -h * 0.5); c.stroke();
        const ry = -h * 0.52, glowc = L >= 1 ? '#ffd27a' : '#5a5250';
        if (L >= 1) softGlow(c, 0, ry, 18, '#ffc861', 0.55);
        c.strokeStyle = glowc; c.lineWidth = 1.9; c.beginPath(); c.arc(0, ry, 5, 0, TAU); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; c.moveTo(Math.cos(a) * 7.4, ry + Math.sin(a) * 7.4); c.lineTo(Math.cos(a) * 10.4, ry + Math.sin(a) * 10.4); } c.stroke();
        if (L >= 3) { c.strokeStyle = '#ffd27a'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-13, -h * 0.25); c.lineTo(13.6, -h * 0.25); c.moveTo(-12, -h * 0.8); c.lineTo(8, -h * 0.84); c.stroke(); }
        for (const m of [[-14, 0, 9], [10, 2, 8], [-2, 4, 7]]) { E(c, m[0], m[1], m[2], m[2] * 0.5); FS(c, RG(c, m[0], m[1] - 2, m[2], '#93a650', '#4c6a2c'), 1.5); }
      },
      top(c, L) {
        const a = 22 + L * 3, b = 11 + L * 1.4, d = 17 + L * 2;
        softGlow(c, 0, 0, a * 1.5, '#ffd27a', 0.5);
        const tri = (x0, y0, x1, y1, x2, y2, col) => { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x2, y2); c.closePath(); c.fillStyle = col; c.fill(); };
        tri(0, -a, -b, 0, 0, 2, '#fff3c4'); tri(0, -a, b, 0, 0, 2, '#ffcf6a'); tri(-b, 0, 0, d, 0, 2, '#ffb84a'); tri(b, 0, 0, d, 0, 2, '#e88a2a');
        c.beginPath(); c.moveTo(0, -a); c.lineTo(b, 0); c.lineTo(0, d); c.lineTo(-b, 0); c.closePath(); c.lineWidth = 2; c.strokeStyle = 'rgba(120,64,10,0.9)'; c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-b * 0.55, -a * 0.2); c.lineTo(-1, -a * 0.85); c.stroke();
      }
    },
    storm: {
      piv: L => [0, -64 - L * 5], mode: 'pulse',
      base(c, L) {
        shadowBlob(c, 0, 3, 36, 12, 0.44);
        const h = 62 + L * 5;
        const prong = (sg, hh, w) => {
          c.beginPath(); c.moveTo(sg * 3, 2); c.bezierCurveTo(sg * (w + 14), -hh * 0.3, sg * (w - 6), -hh * 0.62, sg * (w + 8), -hh - 6); c.lineTo(sg * (w + 1), -hh * 0.98);
          c.bezierCurveTo(sg * (w - 14), -hh * 0.6, sg * (w + 2), -hh * 0.3, sg * -6, 2); c.closePath();
          FS(c, LG(c, -18, 0, 18, 0, '#5a4f78', '#1c1628', '#3a3152'), 2.2);
        };
        if (L >= 3) { c.save(); c.translate(0, -4); prong(0.2, h + 10, 2); c.restore(); }
        prong(-1, h, 10); prong(1, h, 10);
        E(c, 0, 1, 18, 6); FS(c, RG(c, 0, 0, 18, '#4a4064', '#1c1628'), 2);
        const sh = [[-13, -18, -1], [13, -28, 1], [-12, -40, -1], [12, -50, 1], [-10, -58, -1]];
        for (let i = 0; i < 2 + L; i++) { const p = sh[i]; softGlow(c, p[0] + p[2] * 5, p[1], 13, '#8fa8ff', 0.5); c.beginPath(); c.moveTo(p[0], p[1] + 2); c.quadraticCurveTo(p[0] + p[2] * 13, p[1] + 1, p[0] + p[2] * 12, p[1] - 4); c.quadraticCurveTo(p[0] + p[2] * 5, p[1] - 6, p[0], p[1] - 2); c.closePath(); FS(c, LG(c, 0, p[1] - 6, 0, p[1] + 2, '#d6e2ff', '#5d76e0'), 1.6); }
      },
      top(c, L) {
        const r = 10 + L * 1.6;
        softGlow(c, 0, 0, r * 2.6, '#8fa8ff', 0.75);
        E(c, 0, 0, r, r); c.fillStyle = RG(c, 0, 0, r, '#ffffff', '#6f86ff', 0, 0); c.fill();
        c.strokeStyle = 'rgba(230,240,255,0.9)'; c.lineWidth = 1.4; c.beginPath(); c.arc(0, 0, r + 3, 0.3, 1.9); c.stroke(); c.beginPath(); c.arc(0, 0, r + 3, 3.3, 5.1); c.stroke();
      }
    },
    amber: {
      piv: L => [0, -50 - L * 4], mode: 'aim',
      base(c, L) {
        shadowBlob(c, 0, 3, 38, 12, 0.44);
        c.strokeStyle = '#2f5a3a'; c.lineWidth = 2.6; c.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; c.moveTo(Math.cos(a) * 10, Math.sin(a) * 4 + 1); c.lineTo(Math.cos(a) * (30 + (i % 3) * 4), Math.sin(a) * (11 + (i % 2) * 2) + 1 - (Math.sin(a) < 0 ? 4 : 0)); } c.stroke();
        const rx = 19 + L, ry = 24 + L * 2, cy = -ry + 2;
        E(c, 0, cy, rx, ry); FS(c, RG(c, 0, cy, ry, '#c98444', '#4a2412'), 2.4);
        c.strokeStyle = 'rgba(50,20,8,0.6)'; c.lineWidth = 1.5;
        for (let row = 0; row < 5; row++) { const y = cy - ry * 0.65 + row * ry * 0.34, w = rx * Math.sqrt(Math.max(0.05, 1 - Math.pow((y - cy) / ry, 2))); const n = 3 + (row % 2); for (let i = 0; i < n; i++) { const x = -w + (i + 0.5) * (2 * w / n); c.beginPath(); c.arc(x, y, w / n * 1.05, 0.15, Math.PI - 0.15); c.stroke(); } }
        if (L >= 2) { c.strokeStyle = '#ffb347'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(-8, cy + 12); c.lineTo(-4, cy + 2); c.lineTo(-9, cy - 8); c.moveTo(8, cy + 14); c.lineTo(11, cy + 3); c.stroke(); softGlow(c, 0, cy, 28, '#ff9a3d', 0.35); }
        const dr = [[-11, cy + 4, 5], [9, cy + 12, 4.4], [1, cy + 18, 4], [-4, cy - 6, 3.6], [13, cy - 2, 3.4]];
        for (let i = 0; i < 2 + L; i++) { const p = dr[i]; c.beginPath(); c.moveTo(p[0], p[1] - p[2] * 2.2); c.quadraticCurveTo(p[0] + p[2] * 1.3, p[1], p[0], p[1] + p[2]); c.quadraticCurveTo(p[0] - p[2] * 1.3, p[1], p[0], p[1] - p[2] * 2.2); c.closePath(); FS(c, RG(c, p[0], p[1], p[2] * 1.4, '#fff0a8', '#f08a1e'), 1.3, 'rgba(110,50,6,0.9)'); }
      },
      top(c, L) {
        const len = 16 + L * 2;
        softGlow(c, len, 0, 13, '#ffb347', 0.6);
        c.beginPath(); c.moveTo(-7, -9); c.lineTo(len, -5.5); c.lineTo(len, 5.5); c.lineTo(-7, 9); c.quadraticCurveTo(-12, 0, -7, -9); c.closePath(); FS(c, LG(c, 0, -9, 0, 9, '#d98a44', '#6a3418', '#b46a30'), 2);
        c.strokeStyle = 'rgba(50,20,8,0.55)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-1, -8); c.lineTo(-1, 8); c.moveTo(7, -7); c.lineTo(7, 7); c.stroke();
        E(c, len, 0, 3.4, 6); FS(c, RG(c, len, 0, 6, '#fff3b0', '#ff9a2a'), 1.6, 'rgba(110,50,6,0.9)');
      }
    },
    chime: {
      piv: L => [26, -74 - L * 6], mode: 'swing',
      hang: L => { const a = [[26, -74 - L * 6]]; if (L >= 1) a.push([-25, -58 - L * 5]); if (L >= 2) a.push([3, -52 - L * 4]); return a; },
      base(c, L) {
        shadowBlob(c, 0, 3, 36, 12, 0.4);
        for (const a of [0.3, 2.9, 1.6, 4.4]) { c.save(); c.scale(1, 0.5); leafShape(c, 0, 2, 32, 12, a); c.restore(); FS(c, LG(c, 0, -10, 0, 12, '#78aa74', '#3f6c50'), 1.8); }
        const top = -84 - L * 6;
        const crook = (pts, w) => { c.beginPath(); c.moveTo(pts[0], pts[1]); c.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]); c.strokeStyle = INK; c.lineWidth = w + 3; c.stroke(); c.strokeStyle = '#5f9068'; c.lineWidth = w; c.stroke(); c.strokeStyle = 'rgba(210,240,200,0.5)'; c.lineWidth = 1.2; c.stroke(); };
        crook([-3, 0, -14, top * 0.6, -6, top - 10, 14, top], 5.4);
        crook([14, top, 24, top + 2, 27, top + 6, 26, top + 10], 3.6);
        if (L >= 1) crook([-8, -40 - L * 3, -20, -62 - L * 4, -28, -72 - L * 5, -25, -58 - L * 5], 3.4);
        if (L >= 2) crook([-7, -52 - L * 4, 0, -66 - L * 4, 6, -62 - L * 4, 3, -52 - L * 4], 3.2);
        leafShape(c, -9, -30, 17, 5.4, Math.PI + 0.4); FS(c, '#8fc28a', 1.4); leafShape(c, -8, -46, 15, 5, -0.5); FS(c, '#8fc28a', 1.4);
        if (L >= 3) softGlow(c, 0, -50, 50, '#c9b8ff', 0.28);
      },
      top(c, L) {
        const k = 1 + L * 0.07;
        softGlow(c, 0, 20 * k, 26 * k, '#d6c8ff', 0.6);
        c.strokeStyle = '#4c6a50'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 7 * k); c.stroke();
        c.beginPath(); c.moveTo(-4 * k, 6 * k); c.bezierCurveTo(-5 * k, 16 * k, -13 * k, 20 * k, -14 * k, 29 * k); c.quadraticCurveTo(-9 * k, 26 * k, -7 * k, 31 * k); c.quadraticCurveTo(-3 * k, 27 * k, 0, 32 * k); c.quadraticCurveTo(3 * k, 27 * k, 7 * k, 31 * k); c.quadraticCurveTo(9 * k, 26 * k, 14 * k, 29 * k); c.bezierCurveTo(13 * k, 20 * k, 5 * k, 16 * k, 4 * k, 6 * k); c.closePath();
        FS(c, LG(c, -12 * k, 0, 12 * k, 0, '#f4eeff', '#8f7ad8', '#c9bcf6'), 1.9, 'rgba(50,36,90,0.9)');
        E(c, 0, 33 * k, 2.6, 2.6); FS(c, '#ffe27a', 1.2, 'rgba(110,80,10,0.9)');
        c.fillStyle = 'rgba(255,255,255,0.5)'; E(c, -4 * k, 17 * k, 2 * k, 6 * k, 0.25); c.fill();
      }
    }
  };
  const twCache = {};
  function twSprite(id, L) {
    const key = id + L;
    let s = twCache[key];
    if (s) return s;
    const P = TWP[id];
    s = twCache[key] = {
      base: mk(150, 190, 75, 160, c => P.base(c, L)),
      top: mk(120, 120, 60, 60, c => P.top(c, L)),
      piv: P.piv(L), mode: P.mode, hang: P.hang ? P.hang(L) : null
    };
    // an icon for the pickers: the whole plant, at rest
    s.icon = mk(150, 190, 75, 160, c => {
      put(c, s.base, 0, 0);
      const pv = s.hang || (id === 'thorn' && L >= 2 ? [[-12, s.piv[1] + 4], [12, s.piv[1] - 3]] : [s.piv]);
      for (const p of pv) { c.save(); c.translate(p[0], p[1]); if (id === 'gale') c.scale(1, 0.55); if (id === 'thorn' || id === 'amber') c.rotate(-0.5); put(c, s.top, 0, 0); c.restore(); }
    }, 1.5);
    return s;
  }

  /* ---------- small shared sprites ---------- */
  let MISC = null;
  function misc() {
    if (MISC) return MISC;
    const M = MISC = {};
    const soft = (col, core) => mk(64, 64, 32, 32, c => { const g = c.createRadialGradient(0, 0, 0, 0, 0, 32); g.addColorStop(0, rgba(col, core === undefined ? 0.9 : core)); g.addColorStop(0.35, rgba(col, 0.42)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(-32, -32, 64, 64); }, 1);
    M.soft = { white: soft('#ffffff'), warm: soft('#ffd28a'), ember: soft('#ff8a3a'), green: soft('#b6ff9a'), blue: soft('#9ab4ff'), cyan: soft('#a8f0ff'), violet: soft('#c8a8ff'), dark: soft('#1a1026'), spore: soft('#d8a8e8'), dust: soft('#c8b090'), snow: soft('#eef6ff'), pink: soft('#ff9ad0') };
    M.light = mk(128, 128, 64, 64, c => { const g = c.createRadialGradient(0, 0, 0, 0, 0, 64); g.addColorStop(0, 'rgba(255,236,200,1)'); g.addColorStop(0.3, 'rgba(255,220,170,0.6)'); g.addColorStop(0.65, 'rgba(255,200,150,0.2)'); g.addColorStop(1, 'rgba(255,190,140,0)'); c.fillStyle = g; c.fillRect(-64, -64, 128, 128); }, 1);
    M.lightCool = mk(128, 128, 64, 64, c => { const g = c.createRadialGradient(0, 0, 0, 0, 0, 64); g.addColorStop(0, 'rgba(210,230,255,0.9)'); g.addColorStop(0.35, 'rgba(180,210,255,0.45)'); g.addColorStop(1, 'rgba(160,200,255,0)'); c.fillStyle = g; c.fillRect(-64, -64, 128, 128); }, 1);
    M.mote = mk(30, 36, 15, 20, c => {
      softGlow(c, 0, 2, 15, '#d8ffe8', 0.55);
      c.beginPath(); c.moveTo(0, -13); c.bezierCurveTo(9, -2, 9, 9, 0, 10); c.bezierCurveTo(-9, 9, -9, -2, 0, -13); c.closePath();
      FS(c, RG(c, 0, 2, 10, '#ffffff', '#6fd8c8'), 1.6, 'rgba(20,70,80,0.85)');
      c.fillStyle = 'rgba(255,255,255,0.85)'; E(c, -2.6, 0, 1.8, 3.4, 0.4); c.fill();
    });
    M.dart = mk(26, 10, 18, 5, c => { c.beginPath(); c.moveTo(7, 0); c.lineTo(-6, -3); c.lineTo(-16, 0); c.lineTo(-6, 3); c.closePath(); FS(c, LG(c, -16, 0, 7, 0, 'rgba(255,220,200,0.2)', '#fff0d8'), 1.2, 'rgba(90,20,40,0.8)'); });
    M.spore = mk(30, 30, 15, 15, c => { softGlow(c, 0, 0, 15, '#f0d0ff', 0.5); E(c, 0, 0, 8, 8); FS(c, RG(c, 0, 0, 8, '#fff4e0', '#b88a5a'), 1.6); for (let i = 0; i < 5; i++) { E(c, Math.cos(i * 1.3) * 4, Math.sin(i * 1.3) * 4, 1.4, 1.4); c.fillStyle = 'rgba(110,70,40,0.6)'; c.fill(); } });
    M.gust = mk(34, 16, 22, 8, c => { c.strokeStyle = 'rgba(220,250,255,0.9)'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(-20, 3); c.quadraticCurveTo(-4, -8, 9, 0); c.stroke(); c.lineWidth = 1.4; c.beginPath(); c.moveTo(-16, -3); c.quadraticCurveTo(-4, 4, 6, 4); c.stroke(); softGlow(c, 6, 0, 8, '#c8f6ff', 0.8); });
    M.seedling = mk(40, 44, 20, 36, c => { c.strokeStyle = INK; c.lineWidth = 4.4; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-2, -10, 0, -18); c.stroke(); c.strokeStyle = '#6fa04e'; c.lineWidth = 2.4; c.stroke(); leafShape(c, 0, -17, 13, 5, -0.6); FS(c, '#a9d46a', 1.4); leafShape(c, 0, -15, 12, 4.6, Math.PI + 0.5); FS(c, '#8fc25a', 1.4); });
    M.bundle = mk(48, 50, 24, 40, c => { E(c, 0, -6, 13, 9); FS(c, RG(c, 0, -6, 13, '#9a7a56', '#4a3424'), 2); c.strokeStyle = '#e8d8b0'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-12, -6); c.quadraticCurveTo(0, -1, 12, -6); c.stroke(); for (const a of [-1.9, -1.57, -1.2]) { leafShape(c, 0, -13, 18, 5.4, a); FS(c, '#8fc25a', 1.5); } });
    M.snare = mk(170, 90, 85, 45, c => {
      c.save(); c.scale(1, 0.5);
      for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; c.save(); c.rotate(a); c.beginPath(); c.moveTo(8, 0); c.bezierCurveTo(30, -18, 56, 12, 74, -4); c.strokeStyle = INK; c.lineWidth = 9; c.stroke(); c.strokeStyle = i % 2 ? '#4f7a3a' : '#3d6832'; c.lineWidth = 5.4; c.stroke(); for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(26 + k * 16, -4); c.lineTo(30 + k * 16, -18); c.lineTo(34 + k * 16, -3); c.closePath(); FS(c, '#f0e6c0', 1.6); } c.restore(); }
      c.restore();
    });
    M.zzz = mk(30, 30, 15, 15, c => { c.strokeStyle = 'rgba(200,210,255,0.95)'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(-7, -7); c.lineTo(7, -7); c.lineTo(-7, 7); c.lineTo(7, 7); c.stroke(); });
    return M;
  }
  /* the Heartseed on its ring of stones */
  const heartCache = {};
  function heartSprite(kind) {
    if (heartCache[kind]) return heartCache[kind];
    return heartCache[kind] = mk(200, 210, 100, 170, c => {
      shadowBlob(c, 0, 4, 88, 28, 0.5);
      E(c, 0, 0, 72, 26); FS(c, LG(c, 0, -26, 0, 26, kind === 'frost' ? '#c8d4e6' : '#a8a096', kind === 'frost' ? '#6a7a98' : '#5a544e'), 2.6);
      E(c, 0, -3, 55, 18); FS(c, RG(c, 0, -3, 55, '#4a3a2c', '#241a16'), 2);
      for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.2, x = Math.cos(a) * 62, y = Math.sin(a) * 21; E(c, x, y, 9, 6, a); FS(c, RG(c, x, y - 2, 9, kind === 'frost' ? '#eef4ff' : '#c9c2b4', kind === 'frost' ? '#7c8cae' : '#6a645c'), 1.7); }
      c.lineWidth = 4;
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.5, x = Math.cos(a) * 46, y = Math.sin(a) * 15 - 3; c.beginPath(); c.moveTo(0, -12); c.quadraticCurveTo(x * 0.4 - y * 0.6, y * 0.4 + 2, x, y); c.strokeStyle = INK; c.lineWidth = 6.4; c.stroke(); c.strokeStyle = '#8a6a44'; c.lineWidth = 3.6; c.stroke(); }
      softGlow(c, 0, -56, 80, '#ffe9a8', 0.5);
      c.beginPath(); c.moveTo(0, -104); c.bezierCurveTo(38, -70, 36, -22, 0, -10); c.bezierCurveTo(-36, -22, -38, -70, 0, -104); c.closePath();
      FS(c, RG(c, 0, -50, 50, '#fffbe6', '#c98a34', -12, -22), 2.6, 'rgba(96,56,16,0.95)');
      c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(0, -96); c.quadraticCurveTo(-18, -62, -6, -20); c.moveTo(0, -96); c.quadraticCurveTo(18, -60, 8, -22); c.moveTo(0, -96); c.lineTo(1, -18); c.stroke();
      c.strokeStyle = INK; c.lineWidth = 5.4; c.beginPath(); c.moveTo(0, -102); c.quadraticCurveTo(-3, -116, 3, -126); c.stroke(); c.strokeStyle = '#7fb24e'; c.lineWidth = 3; c.stroke();
      leafShape(c, 3, -125, 24, 9, -0.5); FS(c, LG(c, 0, -140, 24, -120, '#d8f08a', '#7fb24e'), 1.8); leafShape(c, 3, -123, 21, 8, Math.PI + 0.45); FS(c, LG(c, -20, -140, 0, -120, '#7fb24e', '#c4e47a'), 1.8);
    });
  }

  /* ---------- trees ---------- */
  function paintLeafTree(c, r, pal, trunk, big) {
    const hgt = big ? 156 : 118, cw = big ? 76 : 56, ch = hgt * 0.4, cy = -hgt * 0.74;
    c.beginPath(); c.moveTo(-15, 2); c.quadraticCurveTo(-7, -26, -8, -hgt * 0.56); c.lineTo(8, -hgt * 0.56); c.quadraticCurveTo(7, -26, 16, 2); c.quadraticCurveTo(0, 7, -15, 2); c.closePath();
    FS(c, LG(c, -13, 0, 14, 0, lite(trunk, 0.22), dark(trunk, 0.35)), 2.4);
    c.strokeStyle = 'rgba(20,10,10,0.4)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-3, -4); c.quadraticCurveTo(-5, -30, -2, -hgt * 0.5); c.moveTo(5, -8); c.lineTo(4, -hgt * 0.4); c.stroke();
    const ca = pal[Math.floor(r() * pal.length)], cb = pal[Math.floor(r() * pal.length)];
    const blobs = [];
    for (let i = 0; i < (big ? 15 : 11); i++) { const a = r() * TAU, q = Math.sqrt(r()); blobs.push({ x: Math.cos(a) * cw * 0.78 * q, y: cy + Math.sin(a) * ch * 0.8 * q, r: (big ? 26 : 21) + r() * 15, col: mix(ca, cb, r()) }); }
    blobs.sort((a, b) => a.y - b.y);
    c.fillStyle = INK; for (const b of blobs) { E(c, b.x, b.y, b.r + 2.4, b.r + 2.4); c.fill(); }
    for (const b of blobs) { E(c, b.x, b.y + 3, b.r, b.r); c.fillStyle = dark(b.col, 0.42); c.fill(); }
    for (const b of blobs) { E(c, b.x - 1.5, b.y - 3, b.r - 3.5, b.r - 4); c.fillStyle = b.col; c.fill(); }
    for (const b of blobs) { E(c, b.x - b.r * 0.22, b.y - b.r * 0.3, b.r * 0.62, b.r * 0.52, -0.4); c.fillStyle = rgba(lite(b.col, 0.16), 0.4); c.fill(); }
    for (let i = 0; i < (big ? 230 : 150); i++) {
      const b = blobs[Math.floor(r() * blobs.length)], a = r() * TAU, q = Math.sqrt(r()) * (b.r - 5);
      const x = b.x + Math.cos(a) * q, y = b.y + Math.sin(a) * q - 2, t = r();
      const up = (y - b.y) < -b.r * 0.1 && x - b.x < b.r * 0.3;
      E(c, x, y, 3.4 + r() * 3.4, 1.9 + r() * 1.7, r() * 3); c.fillStyle = rgba(t < 0.42 ? lite(b.col, up ? 0.3 : 0.08) : t < 0.8 ? dark(pal[Math.floor(r() * pal.length)], up ? 0.08 : 0.3) : pal[Math.floor(r() * pal.length)], 0.55 + r() * 0.35); c.fill();
    }
  }
  function paintWillow(c, r, pal, trunk) {
    const lean = (r() - 0.5) * 18;
    c.beginPath(); c.moveTo(-16, 2); c.quadraticCurveTo(-8, -30, -9 + lean, -92); c.lineTo(9 + lean, -92); c.quadraticCurveTo(8, -34, 17, 2); c.quadraticCurveTo(0, 8, -16, 2); c.closePath();
    FS(c, LG(c, -14, 0, 15, 0, lite(trunk, 0.2), dark(trunk, 0.4)), 2.4);
    c.strokeStyle = INK; c.lineWidth = 5; for (const sg of [-1, 1]) { c.beginPath(); c.moveTo(sg * 8, 0); c.quadraticCurveTo(sg * 20, -2, sg * 26, 6); c.stroke(); }
    const ca = pal[Math.floor(r() * 3)], cx = lean, cy = -112;
    const blobs = []; for (let i = 0; i < 9; i++) { const a = r() * TAU, q = Math.sqrt(r()); blobs.push({ x: cx + Math.cos(a) * 54 * q, y: cy + Math.sin(a) * 24 * q, r: 24 + r() * 12 }); }
    c.fillStyle = INK; for (const b of blobs) { E(c, b.x, b.y, b.r + 2.4, b.r + 2.4); c.fill(); }
    for (const b of blobs) { E(c, b.x, b.y + 2, b.r, b.r); c.fillStyle = dark(ca, 0.38); c.fill(); }
    for (const b of blobs) { E(c, b.x - 1, b.y - 3, b.r - 3.5, b.r - 4); c.fillStyle = ca; c.fill(); }
    for (const b of blobs) { E(c, b.x - b.r * 0.24, b.y - b.r * 0.32, b.r * 0.6, b.r * 0.46, -0.4); c.fillStyle = rgba(lite(ca, 0.14), 0.4); c.fill(); }
    for (let i = 0; i < 46; i++) {
      const x = cx - 74 + i * 3.3 + r() * 3, top = cy + 6 + Math.sqrt(Math.max(0, 1 - Math.pow((x - cx) / 80, 2))) * 14, len = 40 + r() * 58 * (1 - Math.abs(x - cx) / 130);
      c.beginPath(); c.moveTo(x, top); c.quadraticCurveTo(x + (x - cx) * 0.06, top + len * 0.5, x + (r() - 0.5) * 8, top + len);
      c.strokeStyle = rgba(i % 3 ? mix(ca, pal[4], r() * 0.6) : dark(ca, 0.3), 0.9); c.lineWidth = 2.2 + r() * 1.6; c.stroke();
    }
  }
  function paintCypress(c, r, pal, trunk) {
    const h = 150 + r() * 40, w = 26 + r() * 8, col = pal[3];
    c.beginPath(); c.moveTo(-9, 2); c.lineTo(-5, -30); c.lineTo(5, -30); c.lineTo(10, 2); c.closePath(); FS(c, LG(c, -9, 0, 10, 0, lite(trunk, 0.2), dark(trunk, 0.4)), 2.2);
    c.beginPath(); c.moveTo(0, -h); c.bezierCurveTo(w * 1.3, -h * 0.6, w * 1.2, -34, 0, -20); c.bezierCurveTo(-w * 1.2, -34, -w * 1.3, -h * 0.6, 0, -h); c.closePath();
    FS(c, LG(c, -w, 0, w, 0, lite(col, 0.18), dark(col, 0.45), col), 2.4);
    for (let i = 0; i < 60; i++) { const t = r(), y = -26 - t * (h - 34), ww = w * Math.sin(Math.min(1, t * 1.25 + 0.1) * Math.PI) * 0.9, x = (r() * 2 - 1) * ww; E(c, x, y, 5 + r() * 4, 2.4, 0.6 + r()); c.fillStyle = rgba(x < 0 ? lite(col, 0.3) : dark(col, 0.3), 0.55); c.fill(); }
  }
  function paintPine(c, r, pal, trunk, big) {
    const tiers = big ? 5 : 4, h = big ? 178 : 132, w = big ? 62 : 48, col = pal[Math.floor(r() * pal.length)];
    c.beginPath(); c.moveTo(-8, 2); c.lineTo(-5, -26); c.lineTo(5, -26); c.lineTo(9, 2); c.closePath(); FS(c, LG(c, -8, 0, 9, 0, lite(trunk, 0.2), dark(trunk, 0.4)), 2.2);
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers, y0 = -18 - t * (h - 30), tw = w * (1 - t * 0.72), th = (h - 18) / tiers * 1.7;
      c.beginPath(); c.moveTo(0, y0 - th);
      const n = 5;
      for (let k = 0; k <= n; k++) { const x = tw * (k / n), y = y0 - th + th * Math.pow(k / n, 0.8); c.lineTo(x, y); c.lineTo(x - 5, y + 8 + r() * 4); }
      for (let k = n; k >= 0; k--) { const x = -tw * (k / n), y = y0 - th + th * Math.pow(k / n, 0.8); c.lineTo(x + 5, y + 8 + r() * 4); c.lineTo(x, y); }
      c.closePath(); FS(c, LG(c, -tw, 0, tw, 0, lite(col, 0.16), dark(col, 0.45), col), 2.3);
      // snow lying on the tier
      c.beginPath(); c.moveTo(0, y0 - th - 1); c.quadraticCurveTo(tw * 0.5, y0 - th * 0.62, tw * 0.74, y0 - th * 0.3); c.quadraticCurveTo(tw * 0.42, y0 - th * 0.42, tw * 0.3, y0 - th * 0.36);
      c.quadraticCurveTo(tw * 0.1, y0 - th * 0.56, -tw * 0.18, y0 - th * 0.42); c.quadraticCurveTo(-tw * 0.4, y0 - th * 0.5, -tw * 0.66, y0 - th * 0.32); c.quadraticCurveTo(-tw * 0.4, y0 - th * 0.66, 0, y0 - th - 1); c.closePath();
      FS(c, LG(c, -tw, 0, tw, 0, '#f4f8ff', '#a9bcdc'), 1.5, 'rgba(50,70,110,0.7)');
    }
  }
  function paintBirch(c, r) {
    const h = 130 + r() * 30;
    const br = (x, y, a, len, w) => { const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len; c.beginPath(); c.moveTo(x, y); c.lineTo(x1, y1); c.strokeStyle = INK; c.lineWidth = w + 2.2; c.stroke(); c.strokeStyle = w > 4 ? '#e4e8f0' : '#b9bfd0'; c.lineWidth = w; c.stroke(); if (len > 16) { br(x + (x1 - x) * 0.6, y + (y1 - y) * 0.6, a - 0.6 - r() * 0.3, len * 0.55, w * 0.6); br(x + (x1 - x) * 0.85, y + (y1 - y) * 0.85, a + 0.5 + r() * 0.3, len * 0.5, w * 0.55); } };
    br(0, 2, -Math.PI / 2 + (r() - 0.5) * 0.2, h, 8);
    c.fillStyle = 'rgba(40,40,60,0.7)'; for (let i = 0; i < 9; i++) { c.fillRect(-4 + r() * 3, -10 - i * (h / 11) - r() * 5, 4 + r() * 3, 1.8); }
  }
  const treeCache = {};
  function treeSprites(kind) {
    if (treeCache[kind]) return treeCache[kind];
    const R = REG.find(q => q.kind === kind), out = [], r = AG.u.rng(kind.length * 977 + 5);
    const add = (w, h, fn, rad) => out.push(Object.assign(mk(w, h, w / 2, h - 16, fn, 1.5), { rad, hgt: h - 16 }));
    if (kind === 'vale') { for (let i = 0; i < 4; i++) add(230, 240, c => paintLeafTree(c, r, R.leaf, R.trunk, true), 66); for (let i = 0; i < 4; i++) add(190, 190, c => paintLeafTree(c, r, R.leaf, R.trunk, false), 52); }
    else if (kind === 'mire') { for (let i = 0; i < 4; i++) add(240, 240, c => paintWillow(c, r, R.leaf, R.trunk), 70); for (let i = 0; i < 3; i++) add(120, 230, c => paintCypress(c, r, R.leaf, R.trunk), 30); }
    else { for (let i = 0; i < 3; i++) add(170, 230, c => paintPine(c, r, R.leaf, R.trunk, true), 50); for (let i = 0; i < 3; i++) add(140, 180, c => paintPine(c, r, R.leaf, R.trunk, false), 40); for (let i = 0; i < 2; i++) add(150, 200, c => paintBirch(c, r), 30); }
    return treeCache[kind] = out;
  }

  /* =====================================================================================================
     MAPS: lanes, plots, scenery and the painted ground
     ===================================================================================================== */
  const STEP = 6, PATH_W = 70;
  function buildLane(def) {
    const air = def[0] === '~', raw = (air ? def.slice(1) : def).map(q => [q[0] * CELL, q[1] * CELL]);
    const rad = air ? 280 : 80, pl = [raw[0]];
    for (let i = 1; i < raw.length - 1; i++) {
      const a = raw[i - 1], b = raw[i], d = raw[i + 1];
      const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(d[0] - b[0], d[1] - b[1]), r = Math.min(rad, l1 * 0.5, l2 * 0.5);
      const p0 = [b[0] + (a[0] - b[0]) / l1 * r, b[1] + (a[1] - b[1]) / l1 * r], p1 = [b[0] + (d[0] - b[0]) / l2 * r, b[1] + (d[1] - b[1]) / l2 * r];
      for (let k = 0; k <= 10; k++) { const t = k / 10, u = 1 - t; pl.push([u * u * p0[0] + 2 * u * t * b[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * b[1] + t * t * p1[1]]); }
    }
    pl.push(raw[raw.length - 1]);
    const xs = [pl[0][0]], ys = [pl[0][1]];
    let need = STEP;
    for (let i = 1; i < pl.length; i++) {
      let ax = pl[i - 1][0], ay = pl[i - 1][1];
      const bx = pl[i][0], by = pl[i][1];
      let seg = Math.hypot(bx - ax, by - ay);
      while (seg >= need) { const t = need / seg; ax += (bx - ax) * t; ay += (by - ay) * t; xs.push(ax); ys.push(ay); seg -= need; need = STEP; }
      need -= seg;
    }
    return { xs: new Float32Array(xs), ys: new Float32Array(ys), n: xs.length, len: (xs.length - 1) * STEP, air };
  }
  function lanePos(L, d, o) {
    let f = d / STEP; if (f < 0) f = 0; else if (f > L.n - 1.001) f = L.n - 1.001;
    const i = f | 0, t = f - i, x0 = L.xs[i], y0 = L.ys[i], x1 = L.xs[i + 1], y1 = L.ys[i + 1];
    o.x = x0 + (x1 - x0) * t; o.y = y0 + (y1 - y0) * t; o.dx = (x1 - x0) / STEP; o.dy = (y1 - y0) / STEP;
    return o;
  }
  function inPond(p, x, y, m) {
    const dx = x - p.x, dy = (y - p.y) / p.sq, th = Math.atan2(dy, dx);
    const rr0 = p.r * (1 + p.a[0] * Math.sin(th + p.p[0]) + p.a[1] * Math.sin(2 * th + p.p[1]) + p.a[2] * Math.sin(3 * th + p.p[2])) + (m || 0);
    return rr0 > 0 && dx * dx + dy * dy < rr0 * rr0;
  }
  function pondPath(c, p, grow) {
    c.beginPath();
    for (let i = 0; i <= 48; i++) {
      const th = i / 48 * TAU, q = p.r * (1 + p.a[0] * Math.sin(th + p.p[0]) + p.a[1] * Math.sin(2 * th + p.p[1]) + p.a[2] * Math.sin(3 * th + p.p[2])) + (grow || 0);
      const x = p.x + Math.cos(th) * q, y = p.y + Math.sin(th) * q * p.sq;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.closePath();
  }
  const inHud = (x, y) => (x < 440 && y < 190) || (x > 1460 && y < 240) || (x > 620 && x < 1300 && y < 150) || (y > 930 && x < 540) || y > 968;

  const mapCache = new Map();
  let noiseTile = null;
  function buildMap(idx) {
    if (mapCache.has(idx)) return mapCache.get(idx);
    const def = MAPS[idx], R = REG[def.region], kind = R.kind;
    const M = { def, idx, R, kind, lanes: def.p.map(buildLane), ground: [], air: [], plots: [], trees: [], ponds: [] };
    M.lanes.forEach((L, i) => (L.air ? M.air : M.ground).push(i));
    const g0 = M.lanes[M.ground[0]];
    M.heart = { x: g0.xs[g0.n - 1], y: g0.ys[g0.n - 1] };
    // a coarse grid of distance to the nearest trail, used by every placement test
    const GC = 12, gw = Math.ceil(W / GC) + 1, gh = Math.ceil((H + 60) / GC) + 1, grid = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      const x = gx * GC, y = gy * GC; let best = 1e9;
      for (const li of M.ground) { const L = M.lanes[li]; for (let k = 0; k < L.n; k += 2) { const dx = L.xs[k] - x, dy = L.ys[k] - y, d = dx * dx + dy * dy; if (d < best) best = d; } }
      grid[gy * gw + gx] = Math.sqrt(best);
    }
    M.pd = (x, y) => grid[clamp(Math.round(y / GC), 0, gh - 1) * gw + clamp(Math.round(x / GC), 0, gw - 1)];
    const cover = (x, y, rad, air) => {
      let n = 0; const r2 = rad * rad;
      for (const li of (air ? M.air : M.ground)) { const L = M.lanes[li]; for (let k = 0; k < L.n; k += 2) { const dx = L.xs[k] - x, dy = L.ys[k] - y; if (dx * dx + dy * dy < r2) n++; } }
      return n * STEP * 2;
    };
    M.cover = cover;
    // plots: the best-covering free spots beside the trail, spread out
    const cands = [], sp = def.sp || 122;
    for (let y = 150; y <= 962; y += 20) for (let x = 90; x <= 1830; x += 20) {
      const d = M.pd(x, y); if (d < 68 || d > 116) continue;
      if (Math.hypot(x - M.heart.x, y - M.heart.y) < 150 || inHud(x, y)) continue;
      const cv = cover(x, y, 205, false), ca = cover(x, y, 290, true);
      cands.push({ x, y, cov: cv, air: ca, far: cover(x, y, 390, false) + cover(x, y, 390, true), s: cv + ca * 0.5 });
    }
    while (M.plots.length < def.plots && cands.length) {
      let bi = 0; for (let i = 1; i < cands.length; i++) if (cands[i].s > cands[bi].s) bi = i;
      const b = cands[bi]; M.plots.push({ x: b.x, y: b.y, cov: b.cov, air: b.air, far: b.far, tower: null, i: M.plots.length });
      for (let i = cands.length - 1; i >= 0; i--) { const q = cands[i], d = Math.hypot(q.x - b.x, q.y - b.y); if (d < sp) cands.splice(i, 1); else if (d < 330) q.s *= 0.5 + 0.5 * (d - sp) / (330 - sp); }
    }
    const r = AG.u.rng(def.seed * 7919 + 3);
    const nearPlot = (x, y, d) => { for (const p of M.plots) if (Math.abs(p.x - x) < d && Math.abs(p.y - y) < d && Math.hypot(p.x - x, p.y - y) < d) return true; return false; };
    // ponds
    const wantP = kind === 'mire' ? 8 : kind === 'vale' ? 2 : 2;
    for (let t = 0; t < 500 && M.ponds.length < wantP; t++) {
      const rad = kind === 'mire' ? 70 + r() * 80 : 60 + r() * 50, x = 80 + r() * (W - 160), y = 190 + r() * (H - 330);
      const p = { x, y, r: rad, sq: 0.62 + r() * 0.12, a: [0.1 + r() * 0.08, 0.1 + r() * 0.1, 0.05 + r() * 0.06], p: [r() * TAU, r() * TAU, r() * TAU] };
      if (kind !== 'mire' && M.pd(x, y) < rad * 1.2 + 62) continue;
      if (Math.hypot(x - M.heart.x, y - M.heart.y) < rad * 1.2 + 130 || nearPlot(x, y, rad * 1.25 + 64)) continue;
      let ok = true; for (const q of M.ponds) if (Math.hypot(q.x - x, q.y - y) < q.r + rad + 40) ok = false;
      if (ok) M.ponds.push(p);
    }
    M.wet = (x, y) => { for (const p of M.ponds) if (inPond(p, x, y, 0)) return true; return false; };
    const wetM = (x, y, m) => { for (const p of M.ponds) if (inPond(p, x, y, m)) return true; return false; };
    // trees
    const spr = treeSprites(kind), want = kind === 'vale' ? 46 : kind === 'mire' ? 34 : 40;
    for (let t = 0; t < 2600 && M.trees.length < want; t++) {
      const x = 16 + r() * (W - 32), y = 150 + r() * (H - 100), s = spr[Math.floor(r() * spr.length)], pd = M.pd(x, y);
      if (pd < 98 || M.pd(x, y - s.hgt * 0.55) < s.rad + 30 || M.pd(x, y - s.hgt * 0.85) < s.rad * 0.7 + 24) continue;
      const edge = x < 130 || x > W - 130 || y > H - 110 || y < 210;
      if (!edge && r() > clamp((pd - 98) / 170, 0.1, 1)) continue;
      if (nearPlot(x, y, 86) || nearPlot(x, y - s.hgt * 0.6 + 40, s.rad + 50)) continue;
      if (Math.hypot(x - M.heart.x, y - M.heart.y) < 170 || Math.hypot(x - M.heart.x, y - s.hgt * 0.6 - M.heart.y + 50) < s.rad + 90) continue;
      if (wetM(x, y, 16)) continue;
      let ok = true; for (const q of M.trees) { const dx = q.x - x, dy = (q.y - y) * 1.7; if (dx * dx + dy * dy < 4600) { ok = false; break; } }
      if (ok) M.trees.push({ x, y, s, ph: r() * TAU, a: 1, kind: 9 });
    }
    M.trees.sort((a, b) => a.y - b.y);
    for (const L of M.lanes) if (L.air) { /* air lanes need nothing painted */ }
    M.bg = paintGround(M, r, nearPlot, wetM);
    M.mask = M.ponds.length && kind !== 'frost' ? gfx.layer(W / 2, H / 2, c => {
      c.scale(0.5, 0.5); c.fillStyle = '#fff';
      for (const p of M.ponds) { pondPath(c, p, -6); c.fill(); }
      c.globalCompositeOperation = 'destination-out'; c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = PATH_W + 10;
      for (const li of M.ground) laneStroke(c, M.lanes[li]);
    }) : null;
    if (mapCache.size >= 3) mapCache.delete(mapCache.keys().next().value);
    mapCache.set(idx, M);
    return M;
  }
  function laneStroke(c, L, from, to) {
    c.beginPath(); c.moveTo(L.xs[from || 0], L.ys[from || 0]);
    for (let i = (from || 0) + 1, n = to || L.n; i < n; i++) c.lineTo(L.xs[i], L.ys[i]);
    c.stroke();
  }

  function paintGround(M, r, nearPlot, wetM) {
    const R = M.R, kind = M.kind, G = R.g, P = { x: 0, y: 0, dx: 0, dy: 0 };
    const ground = M.ground.map(i => M.lanes[i]);
    const clear = (x, y, pathPad, plotPad) => M.pd(x, y) > pathPad && !nearPlot(x, y, plotPad) && Math.hypot(x - M.heart.x, y - M.heart.y) > 96;
    return gfx.layer(W, H, c => {
      c.lineCap = 'round'; c.lineJoin = 'round';
      const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, G[0]); g.addColorStop(0.55, G[1]); g.addColorStop(1, G[3]); c.fillStyle = g; c.fillRect(0, 0, W, H);
      // watercolour washes
      for (let i = 0; i < 260; i++) {
        const x = r() * W, y = r() * H, rad = 70 + r() * 230, col = G[Math.floor(r() * G.length)], a = 0.1 + r() * 0.2;
        const q = c.createRadialGradient(x, y, 0, x, y, rad); q.addColorStop(0, rgba(col, a)); q.addColorStop(0.6, rgba(col, a * 0.5)); q.addColorStop(1, rgba(col, 0));
        c.fillStyle = q; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      // darker forest floor under the trees
      for (const t of M.trees) { const q = c.createRadialGradient(t.x, t.y, 0, t.x, t.y, 150); q.addColorStop(0, rgba(dark(G[3], 0.45), 0.34)); q.addColorStop(1, rgba(dark(G[3], 0.45), 0)); c.fillStyle = q; c.fillRect(t.x - 150, t.y - 150, 300, 300); }
      // ground texture
      if (kind === 'frost') {
        for (let pass = 0; pass < 2; pass++) { c.beginPath(); c.strokeStyle = pass ? 'rgba(255,255,255,0.4)' : 'rgba(90,110,160,0.22)'; c.lineWidth = pass ? 2.4 : 3; for (let i = 0; i < 520; i++) { const x = r() * W, y = r() * H, l = 16 + r() * 50; c.moveTo(x, y); c.quadraticCurveTo(x + l * 0.5, y - 4 - r() * 5, x + l, y + (r() - 0.5) * 4); } c.stroke(); }
        c.fillStyle = 'rgba(255,255,255,0.75)'; for (let i = 0; i < 900; i++) { c.fillRect(r() * W, r() * H, 1.6, 1.6); }
      } else {
        const tones = kind === 'vale' ? [rgba(lite(G[0], 0.28), 0.4), rgba(dark(G[1], 0.3), 0.36), rgba('#b7a24a', 0.3), rgba(lite(G[3], 0.2), 0.36)] : [rgba(lite(G[0], 0.22), 0.34), rgba(dark(G[1], 0.35), 0.4), rgba('#7f9a6a', 0.26), rgba(dark(G[3], 0.2), 0.36)];
        for (const tone of tones) {
          c.beginPath(); c.strokeStyle = tone; c.lineWidth = 1.7;
          for (let i = 0; i < 1500; i++) { const x = r() * W, y = r() * H; if (M.pd(x, y) < 40) continue; const l = 5 + r() * 9, a = -1.57 + (r() - 0.5) * 1.1; c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 2, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); }
          c.stroke();
        }
      }
      // ponds
      for (const p of M.ponds) {
        pondPath(c, p, 10); c.fillStyle = rgba(dark(G[3], 0.5), 0.55); c.fill();
        pondPath(c, p, 3); c.fillStyle = kind === 'frost' ? '#dfe9f6' : dark(G[1], 0.3); c.fill();
        pondPath(c, p, -3);
        const q = c.createRadialGradient(p.x - p.r * 0.2, p.y - p.r * 0.2, p.r * 0.1, p.x, p.y, p.r * 1.3); q.addColorStop(0, kind === 'frost' ? R.waterL : R.water); q.addColorStop(1, kind === 'frost' ? R.water : R.waterD);
        c.fillStyle = q; c.fill();
        c.save(); c.clip();
        c.strokeStyle = rgba(R.waterL, kind === 'frost' ? 0.6 : 0.22); c.lineWidth = 10; c.stroke();
        if (kind === 'frost') {
          c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1.3;
          for (let i = 0; i < 7; i++) { let x = p.x + (r() - 0.5) * p.r * 1.4, y = p.y + (r() - 0.5) * p.r * 0.8; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 46; y += (r() - 0.5) * 30; c.lineTo(x, y); } c.stroke(); }
          c.fillStyle = 'rgba(255,255,255,0.22)'; for (let i = 0; i < 3; i++) { const x = p.x - p.r + r() * p.r * 1.6; c.beginPath(); c.moveTo(x, p.y - p.r); c.lineTo(x + 26, p.y - p.r); c.lineTo(x - 60, p.y + p.r); c.lineTo(x - 86, p.y + p.r); c.closePath(); c.fill(); }
        } else {
          for (let i = 0; i < 16; i++) { const x = p.x + (r() - 0.5) * p.r * 1.8, y = p.y + (r() - 0.5) * p.r * 1.1; softGlow(c, x, y, 20 + r() * 40, r() < 0.5 ? R.waterD : R.waterL, 0.16); }
        }
        c.restore();
        if (kind !== 'frost') {
          const pads = kind === 'mire' ? 6 : 3;
          for (let i = 0; i < pads; i++) {
            const a = r() * TAU, q2 = Math.sqrt(r()) * 0.72, x = p.x + Math.cos(a) * p.r * q2, y = p.y + Math.sin(a) * p.r * q2 * p.sq;
            if (M.pd(x, y) < 52) continue;
            const pr = 9 + r() * 9, na = r() * TAU;
            shadowBlob(c, x + 3, y + 4, pr * 1.2, pr * 0.6, 0.3);
            c.beginPath(); c.ellipse(x, y, pr, pr * 0.62, 0, na + 0.35, na + TAU - 0.1); c.lineTo(x, y); c.closePath(); FS(c, RG(c, x, y, pr, '#8fbf6a', '#3d6a46'), 1.4, 'rgba(16,40,30,0.8)');
            if (r() < 0.4) { for (let k = 0; k < 6; k++) { leafShape(c, x, y - 2, 7, 2.6, k / 6 * TAU); FS(c, k % 2 ? '#ffd0e8' : '#fff0f6', 0.8, 'rgba(120,50,90,0.7)'); } E(c, x, y - 2, 1.8, 1.8); c.fillStyle = '#ffe27a'; c.fill(); }
          }
        }
      }
      // the trail
      c.lineWidth = PATH_W + 34; c.strokeStyle = kind === 'frost' ? 'rgba(60,80,130,0.14)' : 'rgba(20,12,10,0.13)'; for (const L of ground) laneStroke(c, L);
      c.lineWidth = PATH_W + 18; c.strokeStyle = kind === 'frost' ? 'rgba(60,80,130,0.2)' : 'rgba(20,12,10,0.18)'; for (const L of ground) laneStroke(c, L);
      if (kind === 'mire') {
        c.lineWidth = PATH_W + 6; c.strokeStyle = 'rgba(10,18,24,0.6)'; for (const L of ground) laneStroke(c, L);
        for (const L of ground) for (let d = 4; d < L.len; d += 14.5) {
          lanePos(L, d, P); if (r() < 0.035) continue;
          c.save(); c.translate(P.x, P.y); c.rotate(Math.atan2(P.dy, P.dx) + (r() - 0.5) * 0.07);
          const hw = PATH_W / 2 + r() * 5 - 1, t = r();
          rr(c, -6.4, -hw, 12.8, hw * 2, 2.2); c.fillStyle = mix(mix(R.pathD, R.path, 0.55 + t * 0.45), R.pathL, t * t * 0.5); c.fill(); c.strokeStyle = 'rgba(24,18,14,0.75)'; c.lineWidth = 1.3; c.stroke();
          c.strokeStyle = 'rgba(255,240,210,0.16)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-3.6, -hw + 4); c.lineTo(-3.6, hw - 4); c.stroke();
          c.strokeStyle = 'rgba(30,20,14,0.25)'; c.beginPath(); c.moveTo(1 + r() * 3, -hw + 6 + r() * 20); c.lineTo(1 + r() * 3, hw - 8 - r() * 20); c.stroke();
          c.fillStyle = 'rgba(20,14,10,0.7)'; c.fillRect(-1, -hw + 5, 2, 2); c.fillRect(-1, hw - 7, 2, 2);
          c.restore();
        }
        // mooring posts and rope
        for (const L of ground) for (const sg of [-1, 1]) {
          let px = 0, py = 0, has = false;
          for (let d = 30; d < L.len - 20; d += 104) {
            lanePos(L, d, P); const x = P.x - P.dy * sg * (PATH_W / 2 + 8), y = P.y + P.dx * sg * (PATH_W / 2 + 8);
            if (M.pd(x, y) < PATH_W / 2 + 3) { has = false; continue; }
            if (has) { c.strokeStyle = 'rgba(214,196,150,0.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(px, py - 9); c.quadraticCurveTo((px + x) / 2, (py + y) / 2 + 5, x, y - 9); c.stroke(); }
            shadowBlob(c, x + 4, y + 3, 11, 5, 0.4);
            rr(c, x - 4.5, y - 14, 9, 16, 3); FS(c, LG(c, x - 5, 0, x + 5, 0, '#8a765a', '#3d3229'), 1.5); E(c, x, y - 14, 4.5, 2.4); FS(c, '#a8946e', 1.2);
            px = x; py = y; has = true;
          }
        }
      } else {
        c.lineWidth = PATH_W + 8; c.strokeStyle = R.pathD; for (const L of ground) laneStroke(c, L);
        c.lineWidth = PATH_W; c.strokeStyle = R.path; for (const L of ground) laneStroke(c, L);
        c.lineWidth = PATH_W - 22; c.strokeStyle = rgba(R.pathL, 0.42); for (const L of ground) laneStroke(c, L);
        c.lineWidth = PATH_W - 46; c.strokeStyle = rgba(R.pathL, 0.36); for (const L of ground) laneStroke(c, L);
        for (const L of ground) {
          // wheel ruts
          for (const off of [-14, 14]) { c.beginPath(); for (let d = 0; d < L.len; d += 12) { lanePos(L, d, P); const x = P.x - P.dy * off, y = P.y + P.dx * off; if ((d / 12) % 5 < 3) c.lineTo(x, y); else c.moveTo(x, y); } c.strokeStyle = rgba(R.pathD, 0.2); c.lineWidth = 3; c.stroke(); }
          for (let i = 0, n = L.len / 2.2; i < n; i++) {
            lanePos(L, r() * L.len, P); const off = (r() * 2 - 1) * (PATH_W / 2 - 3), x = P.x - P.dy * off, y = P.y + P.dx * off, t = r();
            c.fillStyle = t < 0.5 ? rgba(R.pathD, 0.2 + r() * 0.25) : rgba(lite(R.pathL, 0.3), 0.25 + r() * 0.3); E(c, x, y, 1 + r() * 2.4, 0.8 + r() * 1.6, r() * 3); c.fill();
          }
          for (let i = 0, n = L.len / (kind === 'frost' ? 30 : 70); i < n; i++) {
            lanePos(L, r() * L.len, P); const off = (r() * 2 - 1) * (PATH_W / 2 - 10), x = P.x - P.dy * off, y = P.y + P.dx * off, sx = (kind === 'frost' ? 9 : 4) + r() * 6, sy = sx * (0.55 + r() * 0.2), rot = r() * 3;
            shadowBlob(c, x + 2, y + 2, sx * 1.3, sy * 1.1, 0.25);
            E(c, x, y, sx, sy, rot); FS(c, kind === 'frost' ? mix('#6f7d98', '#9aa8c2', r()) : mix('#8a8074', '#b9ac98', r()), 1.2, 'rgba(30,24,30,0.55)');
            E(c, x - sx * 0.25, y - sy * 0.3, sx * 0.45, sy * 0.35, rot); c.fillStyle = 'rgba(255,255,255,0.3)'; c.fill();
          }
          // soften the edge with tufts or snow
          for (let i = 0, n = L.len / 9; i < n; i++) {
            lanePos(L, r() * L.len, P); const sg = r() < 0.5 ? -1 : 1, off = sg * (PATH_W / 2 + 1 + r() * 6), x = P.x - P.dy * off, y = P.y + P.dx * off;
            if (M.pd(x, y) < PATH_W / 2 - 2) continue;
            if (kind === 'frost') { E(c, x, y, 7 + r() * 9, 4 + r() * 4, r() * 3); c.fillStyle = rgba(r() < 0.6 ? '#eaf1fb' : G[2], 0.8); c.fill(); }
            else { c.strokeStyle = rgba(r() < 0.5 ? lite(G[0], 0.2) : dark(G[1], 0.2), 0.8); c.lineWidth = 2; c.beginPath(); for (let k = -1; k <= 1; k++) { c.moveTo(x, y); c.lineTo(x + k * 4 + (r() - 0.5) * 3, y - 6 - r() * 6); } c.stroke(); }
          }
        }
      }
      // plots: a ring of stones around turned soil
      for (const p of M.plots) {
        shadowBlob(c, p.x, p.y + 4, 56, 23, 0.3);
        E(c, p.x, p.y, 42, 18); FS(c, kind === 'frost' ? '#55627e' : kind === 'mire' ? '#34342c' : '#55412f', 2, 'rgba(20,12,14,0.6)');
        E(c, p.x - 2, p.y - 1.5, 31, 12); c.fillStyle = kind === 'frost' ? '#6a7896' : kind === 'mire' ? '#454438' : '#6a5238'; c.fill();
        for (let i = 0; i < 11; i++) {
          const a = i / 11 * TAU + r() * 0.2, x = p.x + Math.cos(a) * 45, y = p.y + Math.sin(a) * 19.5, sx = 6 + r() * 3;
          E(c, x, y, sx, sx * 0.68, a); FS(c, RG(c, x, y - 1, sx, kind === 'frost' ? '#f4f8ff' : '#cfc7b6', kind === 'frost' ? '#7a8aac' : '#6e675e'), 1.4, 'rgba(20,14,20,0.7)');
        }
        c.strokeStyle = rgba(kind === 'frost' ? '#dfe9f6' : '#7fa24e', 0.85); c.lineWidth = 2; c.beginPath(); for (let i = 0; i < 5; i++) { const a = r() * TAU, x = p.x + Math.cos(a) * 50, y = p.y + Math.sin(a) * 22; c.moveTo(x, y); c.lineTo(x - 3, y - 7); c.moveTo(x, y); c.lineTo(x + 3, y - 6); } c.stroke();
      }
      // small scenery
      const rock = (x, y, s, snow) => {
        shadowBlob(c, x + s * 0.3, y + s * 0.3, s * 1.5, s * 0.6, 0.35);
        c.beginPath(); c.moveTo(x - s, y); c.lineTo(x - s * 0.7, y - s * 0.7); c.lineTo(x - s * 0.1, y - s); c.lineTo(x + s * 0.7, y - s * 0.6); c.lineTo(x + s, y); c.quadraticCurveTo(x, y + s * 0.35, x - s, y); c.closePath();
        FS(c, LG(c, x - s, y - s, x + s, y, kind === 'mire' ? '#7a8a80' : '#b0a89c', kind === 'mire' ? '#2c3836' : '#4c4648'), 1.8);
        if (snow) { c.beginPath(); c.moveTo(x - s * 0.74, y - s * 0.62); c.lineTo(x - s * 0.1, y - s); c.lineTo(x + s * 0.7, y - s * 0.6); c.quadraticCurveTo(x + s * 0.2, y - s * 0.4, x - s * 0.1, y - s * 0.6); c.quadraticCurveTo(x - s * 0.4, y - s * 0.4, x - s * 0.74, y - s * 0.62); c.closePath(); FS(c, '#f2f6ff', 1.2, 'rgba(50,70,110,0.6)'); }
        else if (r() < 0.6) { E(c, x - s * 0.2, y - s * 0.8, s * 0.5, s * 0.22, -0.2); c.fillStyle = rgba('#7fa24e', 0.85); c.fill(); }
      };
      for (let i = 0; i < 34; i++) { const x = r() * W, y = 120 + r() * (H - 140); if (!clear(x, y, 50, 62) || wetM(x, y, 10)) continue; rock(x, y, 7 + r() * 12, kind === 'frost'); }
      if (kind === 'vale') {
        for (let i = 0; i < 620; i++) { const x = r() * W, y = r() * H, a = r() * TAU; leafShape(c, x, y, 5 + r() * 5, 2 + r() * 1.6, a); c.fillStyle = rgba(R.leaf[Math.floor(r() * 4)], M.pd(x, y) < 36 ? 0.55 : 0.8); c.fill(); }
        for (let i = 0; i < 46; i++) {
          const x = r() * W, y = 110 + r() * (H - 130); if (!clear(x, y, 46, 56)) continue;
          const col = ['#fff6e0', '#ffd76a', '#e8b0ff', '#ffb0a0'][Math.floor(r() * 4)];
          for (let k = 0; k < 3 + r() * 4; k++) { const fx2 = x + (r() - 0.5) * 34, fy = y + (r() - 0.5) * 20; c.strokeStyle = 'rgba(60,90,40,0.8)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(fx2, fy + 5); c.lineTo(fx2, fy); c.stroke(); for (let q = 0; q < 5; q++) { E(c, fx2 + Math.cos(q * 1.256) * 2.6, fy + Math.sin(q * 1.256) * 2.2, 1.9, 1.7); c.fillStyle = col; c.fill(); } E(c, fx2, fy, 1.3, 1.2); c.fillStyle = '#c9782a'; c.fill(); }
        }
        for (let i = 0; i < 20; i++) {
          const x = r() * W, y = 110 + r() * (H - 130); if (!clear(x, y, 50, 60) || wetM(x, y, 8)) continue;
          for (let k = 0; k < 1 + r() * 2.5; k++) { const mx = x + k * 9 - 6, my = y + (k % 2) * 4, s = 4 + r() * 3; shadowBlob(c, mx + 2, my + 2, s * 1.6, s * 0.6, 0.3); rr(c, mx - 1.6, my - s, 3.2, s + 1, 1.2); FS(c, '#f0e6cc', 1.1); c.beginPath(); c.moveTo(mx - s, my - s + 1); c.bezierCurveTo(mx - s, my - s * 2.4, mx + s, my - s * 2.4, mx + s, my - s + 1); c.closePath(); FS(c, r() < 0.5 ? '#c9483a' : '#d98a3a', 1.3); c.fillStyle = '#fff6e0'; E(c, mx - s * 0.3, my - s * 1.5, 1.1, 0.9); c.fill(); E(c, mx + s * 0.35, my - s * 1.3, 0.9, 0.8); c.fill(); }
        }
        for (let i = 0; i < 9; i++) {
          const x = 60 + r() * (W - 120), y = 140 + r() * (H - 200); if (!clear(x, y, 80, 90) || wetM(x, y, 30)) continue;
          const a = (r() - 0.5) * 1.2, l = 30 + r() * 22;
          c.save(); c.translate(x, y); c.rotate(a); shadowBlob(c, 3, 7, l * 1.15, 9, 0.38);
          rr(c, -l, -8, l * 2, 16, 7); FS(c, LG(c, 0, -8, 0, 8, lite(R.trunk, 0.25), dark(R.trunk, 0.3)), 2); E(c, l - 1, 0, 4.5, 7.4); FS(c, '#c9a878', 1.5); c.strokeStyle = 'rgba(90,60,30,0.6)'; c.lineWidth = 1; c.beginPath(); c.ellipse(l - 1, 0, 2, 3.6, 0, 0, TAU); c.stroke();
          E(c, -l * 0.3, -7, 10, 3.4); c.fillStyle = rgba('#7fa24e', 0.9); c.fill();
          c.restore();
        }
      } else if (kind === 'mire') {
        for (const p of M.ponds) for (let i = 0; i < 16; i++) {
          const th = r() * TAU, q = p.r * (1 + p.a[0] * Math.sin(th + p.p[0]) + p.a[1] * Math.sin(2 * th + p.p[1]) + p.a[2] * Math.sin(3 * th + p.p[2])) + (r() - 0.6) * 16, x = p.x + Math.cos(th) * q, y = p.y + Math.sin(th) * q * p.sq;
          if (!clear(x, y, 46, 54)) continue;
          for (let k = 0; k < 3 + r() * 3; k++) { const rx2 = x + (r() - 0.5) * 16, h2 = 16 + r() * 22, lean = (r() - 0.5) * 8; c.strokeStyle = rgba(r() < 0.5 ? '#7fa06a' : '#55785a', 0.95); c.lineWidth = 2; c.beginPath(); c.moveTo(rx2, y); c.quadraticCurveTo(rx2 + lean * 0.3, y - h2 * 0.6, rx2 + lean, y - h2); c.stroke(); if (r() < 0.45) { rr(c, rx2 + lean - 2.2, y - h2 - 7, 4.4, 10, 2); FS(c, '#6a4a30', 1, 'rgba(20,14,10,0.8)'); } }
        }
        for (let i = 0; i < 30; i++) { const x = r() * W, y = 110 + r() * (H - 130); if (!clear(x, y, 44, 56) || wetM(x, y, 6)) continue; softGlow(c, x, y - 4, 16, '#8ff0e0', 0.4); for (let k = 0; k < 2 + r() * 2; k++) { const mx = x + k * 7 - 5, s = 2.6 + r() * 2; rr(c, mx - 1, y - s, 2, s + 1, 1); c.fillStyle = '#cfeee0'; c.fill(); c.beginPath(); c.moveTo(mx - s, y - s); c.bezierCurveTo(mx - s, y - s * 2.3, mx + s, y - s * 2.3, mx + s, y - s); c.closePath(); FS(c, '#9af4e2', 1, 'rgba(10,50,50,0.8)'); } }
        for (let i = 0; i < 26; i++) { const x = r() * W, y = r() * H; if (M.pd(x, y) < 48 || nearPlot(x, y, 58)) continue; softGlow(c, x, y, 40 + r() * 50, '#1a2a28', 0.28); }
      } else {
        for (let i = 0; i < 60; i++) { const x = r() * W, y = 100 + r() * (H - 110); if (!clear(x, y, 50, 60)) continue; const w = 26 + r() * 40; E(c, x, y + 3, w, w * 0.3); c.fillStyle = 'rgba(80,100,150,0.2)'; c.fill(); E(c, x - 2, y, w, w * 0.28); c.fillStyle = 'rgba(244,248,255,0.7)'; c.fill(); }
        for (let i = 0; i < 9; i++) {
          const x = 80 + r() * (W - 160), y = 170 + r() * (H - 260); if (!clear(x, y, 76, 86) || wetM(x, y, 20)) continue;
          const h2 = 26 + r() * 14; shadowBlob(c, x + 5, y + 3, 22, 8, 0.4); softGlow(c, x, y - h2 * 0.5, 34, '#7fe6ff', 0.35);
          c.beginPath(); c.moveTo(x - 10, y); c.lineTo(x - 8, y - h2 * 0.85); c.lineTo(x - 1, y - h2); c.lineTo(x + 7, y - h2 * 0.8); c.lineTo(x + 10, y); c.closePath(); FS(c, LG(c, x - 10, 0, x + 10, 0, '#7a86a4', '#2c3248'), 1.8);
          c.strokeStyle = '#a8f2ff'; c.lineWidth = 1.7; c.beginPath(); c.arc(x, y - h2 * 0.52, 3.4, 0.5, 5.4); c.moveTo(x, y - h2 * 0.3); c.lineTo(x, y - h2 * 0.74); c.stroke();
          c.beginPath(); c.moveTo(x - 8.4, y - h2 * 0.82); c.lineTo(x - 1, y - h2); c.lineTo(x + 7, y - h2 * 0.8); c.quadraticCurveTo(x, y - h2 * 0.7, x - 8.4, y - h2 * 0.82); c.closePath(); c.fillStyle = '#f2f6ff'; c.fill();
        }
      }
      // tree shadows fall to the lower right
      for (const t of M.trees) shadowBlob(c, t.x + 26, t.y + 8, t.s.rad * 1.5, t.s.rad * 0.55, 0.4);
      // light from the upper left, a cool lower right, a darkened frame
      c.globalCompositeOperation = 'soft-light';
      const lg = c.createLinearGradient(0, 0, W, H); lg.addColorStop(0, kind === 'vale' ? 'rgba(255,214,140,0.5)' : kind === 'mire' ? 'rgba(140,230,220,0.3)' : 'rgba(190,230,255,0.4)'); lg.addColorStop(0.5, 'rgba(128,128,128,0)'); lg.addColorStop(1, 'rgba(30,20,70,0.45)');
      c.fillStyle = lg; c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'source-over';
      const vg = c.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.08); vg.addColorStop(0, R.vign + '0)'); vg.addColorStop(1, R.vign + '0.55)'); c.fillStyle = vg; c.fillRect(0, 0, W, H);
      // paper grain
      if (!noiseTile) noiseTile = gfx.layer(160, 160, n => { const im = n.createImageData(160, 160), d = im.data; for (let i = 0; i < d.length; i += 4) { const v = 96 + Math.random() * 64; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } n.putImageData(im, 0, 0); });
      c.globalCompositeOperation = 'overlay'; c.globalAlpha = 0.16; c.fillStyle = c.createPattern(noiseTile, 'repeat'); c.fillRect(0, 0, W, H);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    });
  }

  /* moving light: a tile of soft sun dapples (or aurora bands, or marsh mist) scrolled over the scene */
  const dappleCache = {};
  function dapple(kind) {
    if (dappleCache[kind]) return dappleCache[kind];
    const r = AG.u.rng(kind.length * 31 + 2);
    return dappleCache[kind] = gfx.layer(512, 512, c => {
      const blob = (x, y, rad, col, a) => { for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) { const X = x + ox, Y = y + oy; if (X < -rad || X > 512 + rad || Y < -rad || Y > 512 + rad) continue; const g = c.createRadialGradient(X, Y, 0, X, Y, rad); g.addColorStop(0, rgba(col, a)); g.addColorStop(0.5, rgba(col, a * 0.45)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(X - rad, Y - rad, rad * 2, rad * 2); } };
      if (kind === 'vale') for (let i = 0; i < 46; i++) blob(r() * 512, r() * 512, 22 + r() * 46, '#ffe2a0', 0.2 + r() * 0.22);
      else if (kind === 'mire') for (let i = 0; i < 20; i++) blob(r() * 512, r() * 512, 60 + r() * 90, r() < 0.5 ? '#9ae0d0' : '#c8f0e0', 0.1 + r() * 0.1);
      else for (let i = 0; i < 30; i++) { const y = r() * 512, col = ['#7dffc0', '#9a8aff', '#6fe0ff'][i % 3]; for (let k = 0; k < 6; k++) blob((i * 97 + k * 70) % 512, y + Math.sin(k * 0.9 + i) * 26, 50 + r() * 40, col, 0.07 + r() * 0.05); }
    });
  }
  let rippleTile = null;
  function ripples() {
    if (rippleTile) return rippleTile;
    const r = AG.u.rng(77);
    return rippleTile = gfx.layer(256, 128, c => {
      c.lineCap = 'round';
      for (let i = 0; i < 46; i++) { const x = r() * 256, y = r() * 128, l = 10 + r() * 30; c.strokeStyle = 'rgba(210,250,240,' + (0.25 + r() * 0.5) + ')'; c.lineWidth = 1 + r() * 1.2; for (const ox of [-256, 0, 256]) { c.beginPath(); c.moveTo(x + ox, y); c.quadraticCurveTo(x + ox + l * 0.5, y - 2.4, x + ox + l, y); c.stroke(); } }
    });
  }

  /* =====================================================================================================
     THE BATTLE
     ===================================================================================================== */
  let lmC = null, lmX = null, shC = null, shX = null;
  function workCanvases() {
    if (lmC) return;
    lmC = document.createElement('canvas'); lmC.width = 480; lmC.height = 270; lmX = lmC.getContext('2d');
    shC = document.createElement('canvas'); shC.width = 250; shC.height = 190; shX = shC.getContext('2d');
  }
  function parseWaves(def) {
    return def.w.map(s => s.split(',').map(g => {
      const m = /^(\w+)\*(\d+)(?:\/([\d.]+))?(?:@(\w))?(?:\+([\d.]+))?$/.exec(g.trim());
      return { kind: m[1], n: +m[2], gap: m[3] ? +m[3] : 1, lane: m[4] === undefined ? 0 : (m[4] === 'x' || m[4] === 'y') ? m[4] : +m[4], delay: m[5] ? +m[5] : 0 };
    }));
  }
  const KEYNAME = { A: 'Space', B: 'X', X: 'C', Y: 'V', LB: 'Q', RB: 'E', RT: 'T', R3: 'H', LS: 'Arrows' };
  const PADCOL = { A: '#6fbf73', B: '#d9685e', X: '#5f9fe0', Y: '#e0c050' };
  /* a button prompt drawn on the canvas; returns its width */
  function glyph(c, name, x, y, s) {
    s = s || 1;
    const keys = AG.settings.prompts === 'keys', label = keys ? KEYNAME[name] : name === 'LS' ? 'LS' : name;
    c.font = '700 ' + Math.round(22 * s) + 'px ' + gfx.FONT_UI;
    const round = !keys && PADCOL[name], w = round ? 36 * s : Math.max(40 * s, c.measureText(label).width + 20 * s), h = 36 * s;
    if (round) { E(c, x + w / 2, y, w / 2, h / 2); c.fillStyle = 'rgba(12,14,16,0.9)'; c.fill(); c.lineWidth = 2.4 * s; c.strokeStyle = PADCOL[name]; c.stroke(); }
    else { rr(c, x, y - h / 2, w, h, 8 * s); c.fillStyle = 'rgba(12,14,16,0.9)'; c.fill(); c.lineWidth = 2 * s; c.strokeStyle = 'rgba(255,240,210,0.6)'; c.stroke(); }
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = round ? PADCOL[name] : '#fff4dc'; c.fillText(label, x + w / 2, y + 1.5 * s);
    return w;
  }
  function panel(c, x, y, w, h, a, rad) {
    rr(c, x, y, w, h, rad || 16); c.fillStyle = 'rgba(14,18,20,' + (a === undefined ? 0.74 : a) + ')'; c.fill();
    c.strokeStyle = 'rgba(255,232,180,0.2)'; c.lineWidth = 2; c.stroke();
  }
  function dewIcon(c, x, y, s) {
    c.beginPath(); c.moveTo(x, y - 13 * s); c.bezierCurveTo(x + 9 * s, y - 2 * s, x + 9 * s, y + 9 * s, x, y + 10 * s); c.bezierCurveTo(x - 9 * s, y + 9 * s, x - 9 * s, y - 2 * s, x, y - 13 * s); c.closePath();
    c.fillStyle = '#8fe6d4'; c.fill(); c.lineWidth = 1.6 * s; c.strokeStyle = 'rgba(10,50,60,0.9)'; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.8)'; E(c, x - 2.6 * s, y + 1 * s, 1.8 * s, 3.4 * s, 0.4); c.fill();
  }
  function seedIcon(c, x, y, s) {
    c.beginPath(); c.moveTo(x, y - 14 * s); c.bezierCurveTo(x + 12 * s, y - 4 * s, x + 11 * s, y + 9 * s, x, y + 12 * s); c.bezierCurveTo(x - 11 * s, y + 9 * s, x - 12 * s, y - 4 * s, x, y - 14 * s); c.closePath();
    c.fillStyle = '#ffd98a'; c.fill(); c.lineWidth = 1.6 * s; c.strokeStyle = 'rgba(90,50,10,0.9)'; c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1.2 * s; c.beginPath(); c.moveTo(x, y - 10 * s); c.lineTo(x, y + 8 * s); c.stroke();
  }
  function leafIcon(c, x, y, s, on, col) {
    c.save(); c.translate(x, y); c.rotate(-0.6);
    c.beginPath(); c.moveTo(-15 * s, 0); c.quadraticCurveTo(-2 * s, -14 * s, 16 * s, 0); c.quadraticCurveTo(-2 * s, 14 * s, -15 * s, 0); c.closePath();
    c.fillStyle = on ? (col || '#ffd76a') : 'rgba(255,255,255,0.08)'; c.fill(); c.lineWidth = 2 * s; c.strokeStyle = on ? 'rgba(110,70,10,0.9)' : 'rgba(255,255,255,0.28)'; c.stroke();
    if (on) { c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.3 * s; c.beginPath(); c.moveTo(-11 * s, 0); c.lineTo(12 * s, 0); c.stroke(); }
    c.restore();
  }
  function starIcon(c, x, y, s, col) {
    c.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU - Math.PI / 2, q = i % 2 ? 4.4 * s : 12 * s; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath();
    c.fillStyle = col || '#bfe9ff'; c.fill(); c.lineWidth = 1.4 * s; c.strokeStyle = 'rgba(20,40,80,0.8)'; c.stroke();
  }
  function wrapText(c, str, x, y, maxW, lh, size, color, align, weight) {
    c.font = (weight || 500) + ' ' + size + 'px ' + gfx.FONT_UI; c.textAlign = align || 'left'; c.textBaseline = 'middle'; c.fillStyle = color;
    const words = str.split(' '); let line = '', n = 0;
    for (const w of words) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { c.fillText(line, x, y + n * lh); line = w; n++; } else line = t; }
    if (line) { c.fillText(line, x, y + n * lh); n++; }
    return n;
  }

  function makeBattle(idx, diffI, opts) {
    opts = opts || {};
    workCanvases();
    const M = buildMap(idx), def = M.def, R = M.R, D = DIFFS[diffI], MS = misc(), tree = opts.tree || {};
    const avail = opts.avail || unlockedTowers(idx);
    const waves = parseWaves(def);
    const parts = new AG.Particles(500), pops = new AG.Popups(), banner = new AG.Banner();
    const K = {
      speed: 300 * (tree.boots ? 1.12 : 1), kinR: 235 * (tree.wick ? 1.2 : 1), kin: tree.flame ? 1.6 : 1.4, cd: tree.hands ? 0.8 : 1,
      flare: tree.flare ? 1.5 : 1, build: tree.roots ? 0.94 : 1, dmg: tree.thorns ? 1.08 : 1, rng: tree.sight ? 1.07 : 1, up: tree.lore ? 0.9 : 1,
      wake: tree.wake ? 0.5 : 1, moteLife: 18 * (tree.linger ? 1.5 : 1), magnet: 105 * (tree.linger ? 1.4 : 1), sell: tree.thrift ? 0.85 : 0.7, early: tree.thrift ? 1.5 : 1
    };
    const livesMax = D.lives + (tree.bark ? 4 : 0);
    const B = {
      M, idx, def, R, diffI, t: 0, rt: 0, dew: Math.round(def.dew * D.dew) + (tree.dawn ? 40 : 0), lives: livesMax, livesMax,
      wave: 0, waves, phase: 'prep', nextT: AG.demo ? 2 : 24, nextMax: 24, spawns: [], left: [], cr: [], tw: [], shots: [], motes: [], zones: [], snares: [], bolts: [], beams: [],
      plots: M.plots.map(p => ({ x: p.x, y: p.y, cov: p.cov, air: p.air, far: p.far, tower: null, i: p.i })),
      wd: { x: clamp(M.heart.x - 110, 60, W - 60), y: clamp(M.heart.y + 70, 150, H - 80), vx: 0, vy: 0, face: 1, ph: 0, moving: false, carry: null, dashT: 0, dashCd: 0, flareCd: 0, snareCd: 0, dx: 1, dy: 0, wet: false, sellT: 0, mx: 0, my: 0 },
      pick: null, menu: null, near: null, lastSel: 0, hint: '', hintT: 0, fast: 0, lastLight: !!tree.last, heartHit: 0, heartPulse: 0,
      stats: { kills: 0, leaked: 0, earned: 0, early: 0, built: 0, used: {}, tended: 0, found: 0, grownFree: 0 }, score: 0, result: null, done: false, endT: 0, mute: !!opts.sim, tipT: 0,
      subtitle: '', subT: 0, avail, K, uid: 0, towersBuilt: 0, bossAlive: null, quit: null,
      sap: 0, surgeT: 0, taken: 0, quiet: false, nurT: null, nearTree: -1, finds: 0, told: {},
      tfx: M.trees.map(() => ({ sh: 0, cd: 0, first: true, find: null }))
    };
    M.trees.forEach((t, i) => { t.i = i; });
    const tell = opts.tell || (() => false), kinR = () => K.kinR * (B.surgeT > 0 ? 1.4 : 1);
    const wd = B.wd, P = { x: 0, y: 0, dx: 0, dy: 0 };
    for (let i = 0; i < waves.length; i++) B.left.push(0);
    // warm the sprites this map will need
    const kindsHere = {}; for (const w of waves) for (const g of w) kindsHere[g.kind] = 1;
    if (kindsHere.pod) kindsHere.podl = 1; if (kindsHere.boss1) kindsHere.husk = 1; if (kindsHere.boss2) kindsHere.gnat = 1; if (kindsHere.boss3) kindsHere.wing = 1;
    if (!opts.sim) { for (const k in kindsHere) crSprite(k); wardenSprites(); heartSprite(M.kind); for (const id of avail) twSprite(id, 0); }
    B.kinds = Object.keys(kindsHere);

    /* ---- effects ---- */
    const PN = 380, puffs = []; let pfi = 0;
    for (let i = 0; i < PN; i++) puffs.push({ t: 1, life: 0, x: 0, y: 0, vx: 0, vy: 0, s0: 0, s1: 0, a: 0, g: 0, spr: null, add: false });
    function puff(spr, x, y, vx, vy, life, s0, s1, a, add, g) {
      const p = puffs[pfi]; pfi = (pfi + 1) % PN;
      p.spr = spr; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.s0 = s0; p.s1 = s1; p.a = a; p.add = !!add; p.g = g || 0; p.t = 0;
    }
    const FN = 20, flashes = []; let fli = 0;
    for (let i = 0; i < FN; i++) flashes.push({ t: 1, life: 0, x: 0, y: 0, r: 0 });
    function lightAt(x, y, r, life) { const f = flashes[fli]; fli = (fli + 1) % FN; f.x = x; f.y = y; f.r = r; f.life = life; f.t = 0; }
    const sndT = {};
    function snd(name, gap, arg) { if (AG.demo || B.mute) return; if (sndT[name] !== undefined && B.rt - sndT[name] < gap) return; sndT[name] = B.rt; sfx[name](arg); }
    const pan = x => (x / W - 0.5) * 1.2;
    function say(msg, dur) { B.hint = msg; B.hintT = dur || 2.2; }
    function rumble(a, b, ms) { if (!AG.demo && !B.mute) AG.input.rumble(a, b, ms); }

    /* ---- economy ---- */
    const buildCost = id => Math.round(TW[id].cost * K.build);
    const fullUp = t => Math.round(t.P.up[t.L] * K.up);
    // what has been nurtured into a tower already comes off the price of its next growth
    const upCost = t => t.L >= 3 ? 0 : Math.max(1, fullUp(t) - Math.floor(t.nur));
    const refund = t => Math.floor(t.spent * K.sell);
    // creatures are 5% tougher than the waves were first tuned for: that pays for nurturing and for what the trees hide
    const hpK = w => def.hp * D.hp * 1.05 * (1 + def.grow * w) * (opts.hpMul || 1);

    /* ---- creatures ---- */
    function spawn(kind, laneI, d0, w) {
      const cd = CR[kind], L = M.lanes[laneI], hp = cd.hp * (cd.boss ? hpK(0) : hpK(w));
      const c = {
        kind: 2, k: kind, def: cd, L, d: d0 || 0, off: cd.boss ? 0 : (Math.random() * 2 - 1) * (cd.fly ? 22 : Math.max(4, 24 - cd.r * 0.55)), x: 0, y: 0, sy: 0,
        hp, max: hp, sp: cd.sp * (0.95 + Math.random() * 0.1), slowK: 1, slowT: 0, stun: 0, root: 0, burn: 0, burnT: 0, mark: 0, spread: 0,
        shield: cd.shield || 0, shMax: cd.shield || 0, shT: 0, shFlash: 0, spT: 2 + Math.random() * 2, flash: 0, ph: Math.random(), face: 1,
        fly: !!cd.fly, alt: cd.fly ? 54 + cd.r * 0.4 : 0, dead: false, snuffed: null, shredT: 0, id: ++B.uid, spr: opts.sim ? null : crSprite(kind), boss: cd.boss || 0, w, vnow: 0
      };
      lanePos(L, c.d, P); c.x = P.x - P.dy * c.off; c.y = P.y + P.dx * c.off; c.face = P.dx >= 0 ? 1 : -1;
      if (cd.boss) { B.bossAlive = c; banner.show(cd.name.toUpperCase(), cd.note, '#ff9a8a', 3.2); snd('alarm', 0.5); if (!AG.demo && !B.mute) AG.audio.music.play('grove-boss'); }
      B.cr.push(c); B.left[w]++;
      return c;
    }
    function hurt(c, dmg, kind, storm) {
      if (c.dead) return 0;
      if (kind !== 2 && c.shield > 0) { c.shield = Math.max(0, c.shield - (storm ? 2 : 1)); c.shT = 2.6; c.shFlash = 1; return 0; }
      if (kind === 0 && c.def.arm) { const arm = Math.max(0, c.def.arm - (c.shredT > 0 ? 2 : 0)); if (arm) dmg = Math.max(dmg * 0.3, dmg - arm); }
      if (c.mark && c.burnT > 0) dmg *= 1 + c.mark;
      c.hp -= dmg; if (kind !== 2) c.flash = 1;
      if (c.hp <= 0) kill(c);
      return dmg;
    }
    function burnOn(c, dps, dur, spread, mark) { if (dps > c.burn || c.burnT <= 0) c.burn = dps; c.burnT = Math.max(c.burnT, dur); if (spread) c.spread = 1; if (mark) c.mark = mark; }
    function dropMote(x, y, v) {
      for (const m of B.motes) if (m.t < 4 && Math.abs(m.x - x) < 40 && Math.abs(m.y - y) < 40 && m.v < 40) { m.v += v; m.pop = 1; return; }
      if (B.motes.length > 70) { B.motes[0].v += v; return; }
      B.motes.push({ kind: 5, x, y, sy: y, v, t: 0, z: 30, vz: 160, pop: 1, ph: Math.random() * TAU });
    }
    function kill(c) {
      if (c.dead) return;
      c.dead = true; B.stats.kills++; B.score += c.def.b * 10;
      dropMote(c.x + (Math.random() - 0.5) * 16, c.y + (Math.random() - 0.5) * 10, c.def.b);
      const big = c.def.r > 30, y = c.y - c.alt - c.def.r * 0.6;
      for (let i = 0; i < (big ? 9 : 4); i++) puff(c.def.fly ? MS.soft.violet : MS.soft.dust, c.x + (Math.random() - 0.5) * c.def.r, y, (Math.random() - 0.5) * 80, -20 - Math.random() * 50, 0.5 + Math.random() * 0.3, c.def.r * 0.8, c.def.r * 2.2, 0.5);
      parts.burst(c.x, y, '#ffd28a', big ? 16 : 6, big ? 320 : 200, { life: 0.4, size: 3, colors: ['#ffd28a', '#fff0c0', '#ff9a5a'] });
      if (c.boss) { parts.ring(c.x, y, '#fff0c0', 320, 0.8, 12); fx.shake(0.7); fx.flash('#ffe6b0', 0.4); snd('bigBoom', 0.2); rumble(1, 0.8, 420); lightAt(c.x, y, 500, 0.8); B.bossAlive = null; B.score += 2000; }
      else if (big) { snd('boom', 0.12, pan(c.x)); fx.shake(0.18); } else snd('hit', 0.07, pan(c.x));
      if (c.def.split) for (let i = 0; i < c.def.split; i++) { const q = spawn('podl', M.lanes.indexOf(c.L), Math.max(0, c.d - i * 12), c.w); q.off = clamp(c.off + (i - 1) * 12, -24, 24); }
      if (c.spread && c.burnT > 0) for (const o of B.cr) if (!o.dead && !o.fly && o !== c && Math.abs(o.x - c.x) < 80 && Math.abs(o.y - c.y) < 80) burnOn(o, c.burn, 3, 1, c.mark);
      waveDown(c.w);
    }
    function waveDown(w) {
      B.left[w]--;
      if (B.left[w] === 0 && w < B.wave) {
        let pending = false; for (const s of B.spawns) if (s.w === w) { pending = true; break; }
        if (!pending) { const bonus = 20 + w * 6; B.dew += bonus; B.stats.earned += bonus; pops.add(W / 2, 150, 'Wave ' + (w + 1) + ' cleared  +' + bonus, R.ui, 30); snd('coin', 0.1, 4); }
      }
    }
    function leak(c) {
      c.dead = true; B.stats.leaked++;
      { const n = Math.min(c.def.cost, B.lives); B.lives -= n; B.taken += n; } B.heartHit = 1;
      parts.burst(M.heart.x, M.heart.y - 50, '#ff8a9a', 18, 300, { life: 0.6, size: 4 }); parts.ring(M.heart.x, M.heart.y - 40, '#ff8a9a', 130, 0.5, 8);
      fx.shake(0.35); fx.flash('#ff5a6a', 0.22); snd('hurt', 0.15); rumble(0.8, 0.4, 220);
      if (c.boss) B.bossAlive = null;
      if (B.lives <= 0 && B.lastLight) {
        B.lastLight = false; B.lives = 1;
        for (const o of B.cr) if (!o.dead && !o.boss) hurt(o, 1e6, 2); else if (o.boss && !o.dead) hurt(o, o.max * 0.25, 2);
        parts.ring(M.heart.x, M.heart.y - 40, '#fff0c0', 900, 1.1, 16); fx.flash('#fff6d8', 0.7); banner.show('LAST LIGHT', 'The Heartseed holds on with one petal', '#ffe6a8', 2.6); snd('power', 0.2);
      }
      waveDown(c.w);
    }

    /* ---- towers ---- */
    function rebuff() {
      for (const t of B.tw) { t.buff = 0; t.reach = 0; t.ward = false; }
      for (const ch of B.tw) if (ch.id === 'chime') {
        const r2 = Math.pow(ch.lv.rng * K.rng, 2);
        for (const t of B.tw) if (t !== ch && t.id !== 'chime') { const dx = t.x - ch.x, dy = t.y - ch.y; if (dx * dx + dy * dy <= r2) { t.buff = Math.max(t.buff, ch.lv.buff); t.reach = Math.max(t.reach, ch.lv.reach || 0); if (ch.lv.ward) t.ward = true; } }
        if (ch.lv.ward) ch.ward = true;
      }
    }
    const rangeOf = t => t.lv.rng * (1 + t.reach) * K.rng;
    function plant(plot, id, free) {
      const cost = free ? 0 : buildCost(id);
      const t = { kind: 1, id, P: TW[id], L: 0, lv: TW[id].lv[0], plot, x: plot.x, y: plot.y, sy: plot.y + 1, cd: 0.3, aim: -0.5, spent: cost, sleep: 0, kin: false, kinA: 0, grow: free ? 1 : 0, recoil: 0, spin: Math.random() * TAU, shotsN: 0, buff: 0, reach: 0, ward: false, tick: Math.random() * 0.25, rootT: 3, dewT: 8, pulse: 0, nur: 0, ph: Math.random() * TAU, spr: opts.sim ? null : twSprite(id, 0), tg: null };
      plot.tower = t; B.tw.push(t); B.dew -= cost; B.stats.built++; B.stats.used[id] = (B.stats.used[id] || 0) + 1; rebuff();
      if (!free) { for (let i = 0; i < 8; i++) puff(MS.soft.dust, t.x + (Math.random() - 0.5) * 50, t.y, (Math.random() - 0.5) * 90, -30 - Math.random() * 40, 0.6, 14, 44, 0.55); parts.burst(t.x, t.y - 20, '#c8f09a', 10, 220, { life: 0.5, size: 3 }); snd('land', 0.05); snd('pickup', 0.05); rumble(0.3, 0.2, 90); }
      return t;
    }
    function grow(t, free, show) {
      if (t.L >= 3) return false;
      const cost = free ? 0 : upCost(t);
      t.L++; t.lv = t.P.lv[t.L]; t.spent += cost; B.dew -= cost; t.nur = 0; if (!opts.sim) t.spr = twSprite(t.id, t.L); t.grow = 0.55; rebuff();
      if (!free || show) { parts.ring(t.x, t.y - 30, t.P.col, 90, 0.5, 6); parts.burst(t.x, t.y - 40, t.P.col, 14, 260, { life: 0.6, size: 3 }); snd('power', 0.1); rumble(0.4, 0.3, 120); lightAt(t.x, t.y - 30, 220, 0.5); }
      return true;
    }
    function removeTower(t) { const i = B.tw.indexOf(t); if (i >= 0) B.tw.splice(i, 1); if (t.plot) t.plot.tower = null; t.plot = null; rebuff(); }
    function sell(t) {
      const v = refund(t); B.dew += v; pops.add(t.x, t.y - 60, '+' + v, '#8fe6d4', 34);
      for (let i = 0; i < 8; i++) puff(MS.soft.dust, t.x + (Math.random() - 0.5) * 40, t.y - 10, (Math.random() - 0.5) * 80, -40 - Math.random() * 40, 0.6, 14, 44, 0.5);
      snd('back', 0.05); removeTower(t);
    }
    function pickTarget(t, rng, strong, skip, skip2) {
      const r2 = rng * rng, air = t.P.air; let best = null, bv = -1e9;
      for (const c of B.cr) {
        if (c.dead || c === skip || c === skip2) continue;
        if (c.fly ? air === 0 : air === 2) continue;
        const dx = c.x - t.x, dy = c.y - t.y; if (dx * dx + dy * dy > r2) continue;
        const v = strong ? (c.def.heal ? 1e7 : 0) + c.hp : c.d - c.L.len + (c.boss ? 500 : 0);
        if (v > bv) { bv = v; best = c; }
      }
      return best;
    }
    function towerStep(t, dt) {
      if (t.grow < 1) { t.grow += dt * 0.9; if (t.grow < 0.5) return; }
      const dxw = t.x - wd.x, dyw = t.y - wd.y;
      { const kr = kinR(); t.kin = dxw * dxw + dyw * dyw < kr * kr && !wd.carry; }
      if (t.sleep > 0) { t.sleep -= dt * (t.kin ? 7 : 1); t.recoil *= 0.9; return; }
      if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - dt * 4);
      if (t.pulse > 0) t.pulse = Math.max(0, t.pulse - dt * 2.4);
      const lv = t.lv, rng = rangeOf(t), dmg = (lv.dmg || 0) * (1 + t.buff) * K.dmg, kk = t.kin ? K.kin : 1, id = t.id;
      t.cd -= dt * kk;
      if (id === 'chime') {
        if (lv.dew && (B.cr.length || B.spawns.length)) { t.dewT -= dt * kk; if (t.dewT <= 0) { t.dewT = 11; t.pulse = 1; dropMote(t.x + (Math.random() - 0.5) * 70, t.y + 26 + Math.random() * 20, lv.dew); snd('coin', 0.2, 7); } }
        return;
      }
      if (id === 'tangle') {
        t.tick -= dt; t.rootT -= dt * kk;
        if (t.tick > 0) return;
        t.tick = 0.25; const r2 = rng * rng; let any = false; const rootNow = lv.root && t.rootT <= 0;
        for (const c of B.cr) {
          if (c.dead || c.fly) continue; const dx = c.x - t.x, dy = c.y - t.y; if (dx * dx + dy * dy > r2) continue;
          any = true; const k = 1 - lv.slow * (c.boss ? 0.5 : 1) * (t.kin ? 1.15 : 1); if (k < c.slowK || c.slowT <= 0) c.slowK = Math.max(0.3, k); c.slowT = 0.45;
          if (lv.dps) hurt(c, lv.dps * 0.25 * (1 + t.buff) * K.dmg * kk, 2);
          if (rootNow && !c.dead) { if (c.boss) c.stun = Math.max(c.stun, 0.3); else c.root = Math.max(c.root, lv.root); }
        }
        if (any) { if (t.pulse < 0.3) t.pulse = 1; if (rootNow) { t.rootT = 7; parts.ring(t.x, t.y, '#b8f08a', rng, 0.5, 8); snd('dash', 0.2); } }
        return;
      }
      if (id === 'sun' && !opts.sim) t.tg = t.cd < 0.6 ? pickTarget(t, rng, true) : null;
      if (t.cd > 0) return;
      const tg = pickTarget(t, rng, id === 'sun');
      if (!tg) { t.cd = 0; return; }
      t.cd = 1 / lv.rate; t.recoil = 1; t.shotsN++;
      const pv = t.spr ? t.spr.piv : [0, -50], mx = t.x + pv[0], my = t.y + pv[1], ty = tg.y - tg.alt - tg.def.r * 0.7;
      t.aim = Math.atan2(ty - my, tg.x - mx);
      if (id === 'thorn') {
        B.shots.push({ k: 0, x: mx + Math.cos(t.aim) * 22, y: my + Math.sin(t.aim) * 22, tg, dmg, sp: 660, pierce: lv.pierce || 0, a: t.aim, src: t });
        if (lv.twin) { const t2 = pickTarget(t, rng, false, tg) || tg; B.shots.push({ k: 0, x: mx, y: my - 6, tg: t2, dmg, sp: 660, pierce: lv.pierce || 0, a: t.aim, src: t }); }
        snd('shootSoft', 0.09, pan(t.x));
      } else if (id === 'puff') {
        const n = lv.multi || 1, dist = Math.hypot(tg.x - t.x, tg.y - t.y), dur = 0.45 + dist / 520;
        for (let i = 0; i < n; i++) {
          lanePos(tg.L, tg.d + tg.vnow * dur + (i === 0 ? 0 : i === 1 ? -52 : 52), P);
          B.shots.push({ k: 1, x: mx, y: my - 14, x0: mx, y0: my - 14, x1: P.x - P.dy * tg.off, y1: P.y + P.dx * tg.off, t: 0, dur: dur + i * 0.07, dmg, blast: lv.blast, cloud: lv.cloud || 0, src: t });
        }
        for (let i = 0; i < 4; i++) puff(MS.soft.spore, mx + (Math.random() - 0.5) * 30, my - 10, (Math.random() - 0.5) * 60, -30 - Math.random() * 30, 0.5, 10, 30, 0.5);
        snd('jump', 0.12);
      } else if (id === 'gale') {
        let a = tg, b = null;
        for (let i = 0; i < lv.n; i++) {
          const q = i === 0 ? tg : pickTarget(t, rng, false, a, b); if (!q) break;
          B.shots.push({ k: 2, x: mx, y: my, tg: q, dmg, sp: 780, a: t.aim, knock: lv.knock || 0, chill: lv.chill || 0, src: t });
          if (i === 1) b = q;
        }
        snd('dash', 0.12);
      } else if (id === 'sun') {
        const nova = lv.nova && t.shotsN % 3 === 0;
        if (nova) tg.shield = 0;
        B.beams.push({ x0: mx, y0: my, x1: tg.x, y1: ty, t: 0, w: 6 + t.L * 2 });
        lightAt(tg.x, ty, 200, 0.3); parts.burst(tg.x, ty, '#ffe6a0', 8, 240, { life: 0.3, size: 3 });
        if (lv.line) {
          const ux = Math.cos(t.aim), uy = Math.sin(t.aim), reach = rng + 40;
          B.beams[B.beams.length - 1].x1 = mx + ux * reach; B.beams[B.beams.length - 1].y1 = my + uy * reach;
          for (const o of B.cr) { if (o.dead || o === tg) continue; const px = o.x - mx, py = o.y - o.alt - o.def.r * 0.7 - my, along = px * ux + py * uy; if (along < 0 || along > reach) continue; if (Math.abs(px * uy - py * ux) < 16 + o.def.r * 0.6) hurt(o, dmg * 0.5, 1); }
        }
        hurt(tg, dmg, 1);
        if (nova) { parts.ring(tg.x, ty, '#ffe6a0', lv.nova, 0.4, 8); for (const o of B.cr) if (!o.dead && o !== tg && Math.abs(o.x - tg.x) < lv.nova && Math.abs(o.y - tg.y) < lv.nova) { o.shield = 0; hurt(o, dmg * 0.4, 1); } }
        snd('shoot', 0.1, pan(t.x));
      } else if (id === 'storm') {
        let cur = tg, px = mx, py = my, d2 = dmg; const seen = [];
        for (let j = 0; j <= lv.jump && cur; j++) {
          const cy = cur.y - cur.alt - cur.def.r * 0.6;
          B.bolts.push({ x0: px, y0: py, x1: cur.x, y1: cy, t: 0, s: Math.random() * 100 });
          seen.push(cur); px = cur.x; py = cy;
          if (lv.shock) cur.stun = Math.max(cur.stun, lv.shock * (cur.boss ? 0.3 : 1));
          hurt(cur, d2, 0, true); d2 *= 0.8;
          let nx = null, nd = 140 * 140;
          for (const o of B.cr) { if (o.dead || seen.indexOf(o) >= 0) continue; const dx = o.x - px, dy = o.y - o.alt - py, q = dx * dx + dy * dy; if (q < nd) { nd = q; nx = o; } }
          cur = nx;
        }
        lightAt(mx, my, 240, 0.25); snd('slash', 0.1);
      } else if (id === 'amber') {
        const r2 = rng * rng;
        for (const c of B.cr) {
          if (c.dead || c.fly) continue; const dx = c.x - t.x, dy = c.y - t.y; if (dx * dx + dy * dy > r2) continue;
          let da = Math.atan2(c.y - c.def.r * 0.7 - my, c.x - mx) - t.aim; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
          if (Math.abs(da) < 0.62) burnOn(c, lv.burn * (1 + t.buff) * K.dmg, 4, lv.spread, lv.mark);
        }
        for (let i = 0; i < 9; i++) { const a = t.aim + (Math.random() - 0.5) * 1.0, v = rng * (1.2 + Math.random() * 0.8); puff(i % 3 ? MS.soft.ember : MS.soft.warm, mx + Math.cos(a) * 20, my + Math.sin(a) * 20, Math.cos(a) * v, Math.sin(a) * v, 0.5, 10, 34, 0.75, true); }
        lightAt(mx + Math.cos(t.aim) * 60, my + Math.sin(t.aim) * 60, 180, 0.3); snd('skid', 0.14);
      }
    }
    function shotStep(s, dt) {
      if (s.k === 1) {
        s.t += dt / s.dur; const u = Math.min(1, s.t);
        s.x = s.x0 + (s.x1 - s.x0) * u; s.y = s.y0 + (s.y1 - s.y0) * u; s.z = Math.sin(u * Math.PI) * (70 + Math.hypot(s.x1 - s.x0, s.y1 - s.y0) * 0.22);
        if (u < 1) return false;
        for (const c of B.cr) { if (c.dead || c.fly) continue; const dx = c.x - s.x1, dy = c.y - s.y1, rr2 = s.blast + c.def.r * 0.5; if (dx * dx + dy * dy < rr2 * rr2) hurt(c, s.dmg, 0); }
        if (s.cloud) B.zones.push({ x: s.x1, y: s.y1, r: s.blast, dps: s.cloud * (1 + s.src.buff) * K.dmg, t: 3, tick: 0 });
        for (let i = 0; i < 7; i++) { const a = Math.random() * TAU; puff(MS.soft.spore, s.x1, s.y1 - 8, Math.cos(a) * s.blast * 1.5, Math.sin(a) * s.blast * 0.9 - 20, 0.55, 18, s.blast * 1.1, 0.6); }
        parts.ring(s.x1, s.y1, 'rgba(240,214,255,0.5)', s.blast, 0.32, 3); lightAt(s.x1, s.y1, 150, 0.25); snd('land', 0.08);
        return true;
      }
      const tg = s.tg;
      if (tg.dead) {
        if (s.k !== 0 && s.k !== 2) return true;
        let nx = null, nd = 110 * 110; for (const o of B.cr) { if (o.dead || (s.k === 2 && !o.fly)) continue; const dx = o.x - s.x, dy = o.y - o.alt - s.y, q = dx * dx + dy * dy; if (q < nd) { nd = q; nx = o; } }
        if (!nx) return true; s.tg = nx; return false;
      }
      const ty = tg.y - tg.alt - tg.def.r * 0.7, dx = tg.x - s.x, dy = ty - s.y, d = Math.hypot(dx, dy), step = s.sp * dt;
      s.a = Math.atan2(dy, dx);
      if (d > step + tg.def.r * 0.5) { s.x += dx / d * step; s.y += dy / d * step; return false; }
      if (s.k === 0) {
        hurt(tg, s.dmg, 0);
        if (s.pierce) { tg.shredT = 3; let nx = null, nd = 100 * 100; for (const o of B.cr) { if (o.dead || o === tg) continue; const ex = o.x - tg.x, ey = o.y - o.alt - (tg.y - tg.alt), q = ex * ex + ey * ey; if (q < nd) { nd = q; nx = o; } } if (nx) B.shots.push({ k: 0, x: tg.x, y: ty, tg: nx, dmg: s.dmg * 0.6, sp: 660, pierce: 0, a: s.a, src: s.src }); }
        parts.burst(tg.x, ty, '#ffd0d8', 3, 140, { life: 0.22, size: 2.4 });
      } else {
        hurt(tg, s.dmg, 0);
        if (!tg.dead) { if (s.knock) tg.d = Math.max(0, tg.d - s.knock * (tg.boss ? 0.25 : 1)); if (s.chill) { tg.slowK = Math.min(tg.slowK, 1 - s.chill); tg.slowT = 1.5; } }
        puff(MS.soft.cyan, tg.x, ty, 0, 0, 0.3, 16, 46, 0.7, true);
      }
      return true;
    }

    /* ---- waves ---- */
    function airCheck() {
      B.airSoon = false;
      for (let w = Math.max(0, B.wave - 1); w <= B.wave && w < waves.length; w++) for (const g of waves[w]) if (CR[g.kind].fly) B.airSoon = true;
    }
    function startWave() {
      const w = B.wave, groups = waves[w];
      let gi = 0, ai = 0;
      for (const g of groups) for (let k = 0; k < g.n; k++) {
        let lane = g.lane;
        if (lane === 'x') lane = M.ground[(gi++) % M.ground.length]; else if (lane === 'y') lane = M.air[(ai++) % M.air.length];
        B.spawns.push({ t: B.t + g.delay + k * g.gap, kind: g.kind, lane, w });
      }
      B.spawns.sort((a, b) => a.t - b.t);
      B.wave++; B.phase = 'run'; B.nextT = 1e9; airCheck();
      if (!opts.lazy && B.wave >= 2 && B.finds < 3) {
        if (B.wave % 3 === 0) { const k = ['moth', 'sap', 'petal'][(B.wave / 3 - 1 + idx) % 3]; addFind(k, k === 'sap' ? 30 + 4 * B.wave : 0); }
        else addFind('dew', 5 + Math.round(1.5 * B.wave));
        if (!B.told.find && tell('find')) say('Something glints in a tree. Walk up to it and give it a shake.', 5);
        B.told.find = 1;
      }
      banner.show('WAVE ' + B.wave, B.wave === waves.length ? 'The last of them' : '', R.ui, 1.6); snd('alarm', 0.3);
    }
    function callEarly() {
      if (B.wave >= waves.length || B.spawns.length) { snd('tick', 0.1, 300); return; }
      const bonus = Math.round(Math.min(B.nextT, B.nextMax) * (1.4 + B.wave * 0.25) * K.early);
      if (bonus > 0 && B.wave > 0) { B.dew += bonus; B.stats.early += bonus; B.stats.earned += bonus; pops.add(W / 2, 130, 'Called early  +' + bonus, '#8fe6d4', 34); snd('coin', 0.1, 0); }
      startWave();
    }
    function waveInfo(w) {
      const out = [], by = {};
      if (w >= waves.length) return out;
      for (const g of waves[w]) {
        let e = by[g.kind]; if (!e) { e = by[g.kind] = { kind: g.kind, n: 0, lanes: [] }; out.push(e); }
        e.n += g.n;
        const ls = g.lane === 'x' ? M.ground : g.lane === 'y' ? M.air : [g.lane];
        for (const l of ls) if (e.lanes.indexOf(l) < 0) e.lanes.push(l);
      }
      return out;
    }
    B.waveInfo = waveInfo; airCheck();

    /* ---- the warden's abilities ---- */
    function flare() {
      if (wd.flareCd > 0) { snd('tick', 0.15, 300); return; }
      wd.flareCd = 24 * K.cd; const r = 265, dmg = (26 + B.wave * 8) * K.flare;
      for (const c of B.cr) { if (c.dead) continue; const dx = c.x - wd.x, dy = c.y - wd.y; if (dx * dx + dy * dy > r * r) continue; c.stun = Math.max(c.stun, (1.6 + (tree.flare ? 0.6 : 0)) * (c.boss ? 0.35 : 1)); hurt(c, dmg, 2); }
      for (const t of B.tw) { const dx = t.x - wd.x, dy = t.y - wd.y; if (dx * dx + dy * dy < r * r) t.sleep = 0; }
      parts.ring(wd.x, wd.y - 20, 'rgba(255,226,160,0.7)', r, 0.55, 6); parts.ring(wd.x, wd.y - 20, 'rgba(255,179,71,0.6)', r * 0.7, 0.4, 4); parts.burst(wd.x, wd.y - 40, '#ffe6a8', 26, 520, { life: 0.55, size: 4 });
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; puff(MS.soft.warm, wd.x, wd.y - 30, Math.cos(a) * 300, Math.sin(a) * 300, 0.6, 30, 110, 0.6, true); }
      lightAt(wd.x, wd.y - 30, 640, 0.7); fx.flash('#ffe6a8', 0.25); fx.shake(0.3); snd('power', 0.1); snd('boom', 0.1); rumble(0.7, 0.9, 260);
    }
    function snare() {
      if (wd.snareCd > 0) { snd('tick', 0.15, 300); return; }
      let bx = 0, by = 0, bd = 175 * 175;
      for (const li of M.ground) { const L = M.lanes[li]; for (let k = 0; k < L.n - 12; k += 2) { const dx = L.xs[k] - wd.x, dy = L.ys[k] - wd.y, q = dx * dx + dy * dy; if (q < bd) { bd = q; bx = L.xs[k]; by = L.ys[k]; } } }
      if (bd >= 175 * 175) { say('Stand closer to the trail to set a snare'); snd('tick', 0.15, 300); return; }
      wd.snareCd = 20 * K.cd; B.snares.push({ x: bx, y: by, t: 9, r: 76, hit: [], grow: 0 });
      parts.ring(bx, by, '#b8f08a', 90, 0.4, 6); for (let i = 0; i < 8; i++) puff(MS.soft.dust, bx + (Math.random() - 0.5) * 90, by, (Math.random() - 0.5) * 60, -30, 0.5, 14, 40, 0.5);
      snd('stomp', 0.1); rumble(0.3, 0.3, 100);
    }

    /* ---- nurturing: stay on a planted ring and the tower grows without dew ----
       Quick while the trail is empty, so the wait between waves is worth as much as calling the next one early;
       slow while creatures are about. Whatever has been nurtured comes off the price of the growth. */
    const NUR_R = 58;
    const nurRate = () => B.quiet ? 1.7 + 0.3 * B.wave : 0.25 + 0.04 * B.wave;
    function nurture(dt) {
      B.nurT = null;
      if (opts.lazy || wd.carry || B.phase === 'won' || B.phase === 'lost') return;
      let best = null, bd = NUR_R * NUR_R;
      for (const t of B.tw) { if (t.L >= 3 || t.grow < 1) continue; const dx = t.x - wd.x, dy = t.y - wd.y, q = dx * dx + dy * dy; if (q < bd) { bd = q; best = t; } }
      if (!best) return;
      B.nurT = best;
      let add = nurRate() * dt;
      if (B.sap > 0) { const pour = Math.min(B.sap, 16 * dt); B.sap -= pour; add += pour; }
      const full = fullUp(best), q0 = Math.floor(best.nur / full * 4);
      best.nur += add; B.stats.tended += add;
      if (best.nur >= full) {
        grow(best, true, true); B.stats.grownFree++; B.score += 60;
        pops.add(best.x, best.y - 104, 'Nurtured: a free growth', '#c8f09a', 30); snd('extra', 0.3);
      } else if (Math.floor(best.nur / full * 4) > q0) { snd('tick', 0.1, 520 + q0 * 110); rumble(0.15, 0.1, 50); best.pulse = Math.max(best.pulse, 0.6); }
      if (!opts.sim && Math.random() < dt * (B.sap > 0 ? 14 : 5)) puff(B.sap > 0 ? MS.soft.warm : MS.soft.green, wd.x + (Math.random() - 0.5) * 30, wd.y - 44, (best.x - wd.x) * 1.1 + (Math.random() - 0.5) * 30, (best.y - 50 - wd.y + 44) * 1.1 - 26, 0.8, 9, 22, 0.75, true);
    }

    /* ---- the trees: any tree can be shaken, and a few on every map are hiding something ---- */
    const LEAFS = M.kind === 'frost' ? ['#ffffff', '#dfeeff', R.leaf[3]] : [R.leaf[0], R.leaf[1], R.leaf[2]];
    // what the warden would act on from a spot: a plot, a tree, or neither. A plot under the feet always wins.
    function reach(x, y, out) {
      let near = null, nd = 84 * 84;
      for (const p of B.plots) { const dx = p.x - x, dy = p.y - y, q = dx * dx + dy * dy; if (q < nd) { nd = q; near = p; } }
      // of the trees within arm's length, one that is hiding something is the one that gets shaken
      let ti = -1, td = 66 * 66, fi = -1, fd = 66 * 66;
      for (const tr of M.trees) { const dx = x - tr.x, dy = (y - tr.y) * 1.5, q = dx * dx + dy * dy; if (q < td) { td = q; ti = tr.i; } if (q < fd && B.tfx[tr.i].find) { fd = q; fi = tr.i; } }
      if (fi >= 0) ti = fi;
      if (ti >= 0 && near) { const tr = M.trees[ti], dp = Math.sqrt(nd); if (dp < NUR_R || Math.hypot(tr.x - x, tr.y - y) > dp - 20) ti = -1; else near = null; }
      out.plot = near; out.tree = ti; return out;
    }
    const RCH = { plot: null, tree: -1 };
    function shake(i) {
      const f = B.tfx[i], tr = M.trees[i]; if (f.cd > 0) return false;
      f.cd = 0.8; f.sh = 1;
      const cy = tr.y - tr.s.hgt * 0.62, rad = tr.s.rad;
      parts.burst(tr.x, cy, LEAFS[0], 12, 230, { life: 1, size: 4, colors: LEAFS, g: 260 });
      for (let k = 0; k < 5; k++) puff(M.kind === 'frost' ? MS.soft.snow : MS.soft.dust, tr.x + (Math.random() - 0.5) * rad * 1.6, cy + (Math.random() - 0.5) * rad, (Math.random() - 0.5) * 60, 10, 0.9, 12, 30, 0.6, false, 220);
      snd('bump', 0.08); rumble(0.25, 0.15, 70);
      if (f.find) release(i);
      else if (f.first) { f.first = false; dropMote(tr.x + (Math.random() - 0.5) * 50, tr.y + 24, 1); }
      return true;
    }
    function release(i) {
      const f = B.tfx[i], tr = M.trees[i], fd = f.find, cy = tr.y - tr.s.hgt * 0.62;
      f.find = null; f.first = false; B.finds--; B.stats.found++; B.score += 50;
      parts.ring(tr.x, cy, '#fff0c0', 120, 0.5, 6); parts.burst(tr.x, cy, '#fff0c0', 14, 300, { life: 0.6, size: 3 }); lightAt(tr.x, cy, 300, 0.6); rumble(0.45, 0.3, 140);
      let kind = fd.kind, v = fd.v;
      if (kind === 'petal' && B.lives >= livesMax) { kind = 'dew'; v = 30; }
      if (kind === 'dew') {
        const each = Math.floor(v / 3);
        for (let k = 0; k < 3; k++) dropMote(tr.x + (k - 1) * 50, tr.y + 26 + (k === 1 ? 16 : 0), k === 1 ? v - each * 2 : each);
        pops.add(tr.x, cy - 30, 'Hidden dew  +' + v, '#aef4e0', 30); snd('pickup', 0.05);
      } else if (kind === 'petal') {
        B.lives++; B.heartPulse = 1; parts.ring(M.heart.x, M.heart.y - 40, '#ffb8c8', 200, 0.7, 8); lightAt(M.heart.x, M.heart.y - 40, 360, 0.7);
        pops.add(tr.x, cy - 30, 'A heartpetal: +1 petal', '#ffc0d0', 30); snd('extra', 0.05);
      } else if (kind === 'moth') {
        B.surgeT = 30; pops.add(tr.x, cy - 30, 'Glowmoths: your lantern burns wide', '#ffe6a8', 30); snd('power', 0.05);
      } else {
        B.sap += v; pops.add(tr.x, cy - 30, 'A sap gourd: nurturing pours fast', '#ffd28a', 30); snd('power', 0.05);
      }
    }
    function addFind(kind, v, rnd) {
      const ok = [];
      for (const tr of M.trees) if (!B.tfx[tr.i].find && tr.x > 70 && tr.x < W - 70 && tr.y > 330 && tr.y < H - 140 && !(tr.x > 1470 && tr.y < 500)) ok.push(tr.i);
      if (!ok.length) return;
      B.tfx[ok[Math.floor((rnd || Math.random)() * ok.length)]].find = { kind, v, t: 0 }; B.finds++;
    }
    if (!opts.lazy) { const fr = AG.u.rng(def.seed * 31 + 7); addFind('dew', 6 + def.region * 2, fr); addFind('dew', 6 + def.region * 2, fr); }

    /* ---- picker ---- */
    function openPick(plot) {
      if (plot.tower) { const t = plot.tower; B.pick = { kind: 'tower', tw: t, plot, opts: ['up', 'carry', 'sell'], sel: t.L >= 3 ? 1 : 0, t: 0, lock: 0.12 }; }
      else B.pick = { kind: 'build', plot, opts: avail, sel: Math.min(B.lastSel, avail.length - 1), t: 0, lock: 0.12 };
      snd('select', 0.05);
    }
    function pickUpdate(dt, ctl) {
      const p = B.pick, n = p.opts.length; p.t += dt;
      if (Math.hypot(ctl.mx, ctl.my) > 0.55) { const a = (Math.atan2(ctl.my, ctl.mx) + Math.PI / 2 + TAU) % TAU, s = Math.round(a / (TAU / n)) % n; if (s !== p.sel) { p.sel = s; snd('move', 0.04); } }
      if (ctl.hit.rb || ctl.hit.dr) { p.sel = (p.sel + 1) % n; snd('move', 0.04); }
      if (ctl.hit.lb || ctl.hit.dl) { p.sel = (p.sel + n - 1) % n; snd('move', 0.04); }
      if (p.t < p.lock) return;
      if (ctl.hit.b) { B.pick = null; snd('back', 0.05); return; }
      if (!ctl.hit.a) return;
      const o = p.opts[p.sel];
      if (p.kind === 'build') {
        const cost = buildCost(o);
        if (B.dew < cost) { say('Not enough dew'); snd('tick', 0.1, 300); return; }
        B.lastSel = p.sel; plant(p.plot, o); B.pick = null;
      } else {
        const t = p.tw;
        if (o === 'up') { if (t.L >= 3) { say('Fully grown'); snd('tick', 0.1, 300); return; } if (B.dew < upCost(t)) { say('Not enough dew'); snd('tick', 0.1, 300); return; } grow(t); B.pick = null; }
        else if (o === 'carry') { removeTower(t); wd.carry = t; B.pick = null; snd('jump', 0.05); say('Carrying the ' + t.P.name + ': press A on a free plot to replant'); }
        else { sell(t); B.pick = null; }
      }
    }
    B.plant = plant; B.grow = grow; B.startWave = startWave; B.spawn = spawn; B.buildCost = buildCost; B.upCost = upCost; B.rangeOf = rangeOf;

    /* ---- one step of the world ---- */
    function step(dt, ctl) {
      B.t += dt;
      // the warden
      const inX = wd.mx, inY = wd.my, im = Math.hypot(inX, inY);
      let spd = K.speed * (wd.carry ? 0.82 : 1);
      wd.wet = M.kind !== 'frost' && M.wet(wd.x, wd.y) && M.pd(wd.x, wd.y) > PATH_W / 2;
      if (wd.wet) spd *= 0.62;
      if (wd.dashT > 0) { wd.dashT -= dt; wd.vx = wd.dx * 820; wd.vy = wd.dy * 820; if (Math.random() < dt * 60) puff(MS.soft.warm, wd.x, wd.y - 30, 0, 0, 0.3, 30, 12, 0.4, true); }
      else { const k = im > 1 ? 1 / im : 1; wd.vx = damp(wd.vx, inX * k * spd, 16, dt); wd.vy = damp(wd.vy, inY * k * spd, 16, dt); }
      wd.x += wd.vx * dt; wd.y += wd.vy * dt;
      for (const tr of M.trees) { const dx = wd.x - tr.x, dy = (wd.y - tr.y) * 1.5, q = dx * dx + dy * dy; if (q < 26 * 26 && q > 0.01) { const d = Math.sqrt(q), k = (26 - d) / d; wd.x += dx * k; wd.y += dy * k / 1.5; if (wd.dashT > 0) shake(tr.i); } }
      { const dx = wd.x - M.heart.x, dy = (wd.y - M.heart.y) * 2, q = dx * dx + dy * dy; if (q < 64 * 64 && q > 0.01) { const d = Math.sqrt(q), k = (64 - d) / d; wd.x += dx * k; wd.y += dy * k / 2; } }
      wd.x = clamp(wd.x, 28, W - 28); wd.y = clamp(wd.y, 118, H - 36);
      const v = Math.hypot(wd.vx, wd.vy); wd.moving = v > 30;
      if (wd.moving) { wd.ph = (wd.ph + dt * v / 105) % 1; if (Math.abs(wd.vx) > 20) wd.face = wd.vx > 0 ? 1 : -1; if (im > 0.2) { wd.dx = inX / im; wd.dy = inY / im; } if (wd.wet && Math.random() < dt * 9) parts.ring(wd.x, wd.y, 'rgba(210,250,240,0.8)', 28, 0.5, 2); }
      else wd.ph = (wd.ph + dt * 0.5) % 1;
      if (wd.dashCd > 0) wd.dashCd -= dt; if (wd.flareCd > 0) wd.flareCd -= dt; if (wd.snareCd > 0) wd.snareCd -= dt;
      if (B.surgeT > 0) B.surgeT -= dt;
      B.quiet = !B.cr.length && !B.spawns.length && B.wave < waves.length;
      nurture(dt);
      if (B.quiet && B.wave > 0 && B.tw.length && !B.told.nur && B.hintT <= 0) { B.told.nur = 1; if (tell('nur')) say('Quiet trail: stay on a planted ring to nurture it. A full ring is a free growth.', 6); }
      // waves
      if (B.phase !== 'won' && B.phase !== 'lost') {
        if (B.nextT < 1e8) { B.nextT -= dt; if (B.nextT <= 0 && B.wave < waves.length) startWave(); }
        while (B.spawns.length && B.spawns[0].t <= B.t) { const s = B.spawns.shift(); spawn(s.kind, s.lane, 0, s.w); }
        if (!B.spawns.length && B.nextT > 1e8 && B.wave < waves.length) { B.nextT = B.nextMax = 20; }
      }
      // creatures
      const cr = B.cr;
      for (let i = 0; i < cr.length; i++) {
        const c = cr[i]; if (c.dead) continue;
        let sp = c.sp;
        if (c.slowT > 0) { c.slowT -= dt; sp *= c.slowK; } else c.slowK = 1;
        if (c.root > 0) { c.root -= dt; sp = 0; }
        if (c.stun > 0) { c.stun -= dt; sp = 0; }
        if (c.shredT > 0) c.shredT -= dt;
        if (c.flash > 0) c.flash = Math.max(0, c.flash - dt * 7);
        if (c.shFlash > 0) c.shFlash = Math.max(0, c.shFlash - dt * 4);
        if (c.burnT > 0) { c.burnT -= dt; hurt(c, c.burn * dt, 2); if (c.dead) continue; if (Math.random() < dt * 5) puff(MS.soft.ember, c.x + (Math.random() - 0.5) * c.def.r, c.y - c.alt - c.def.r, 0, -40, 0.4, 8, 22, 0.7, true); }
        if (c.shMax) { c.shT -= dt; if (c.shT <= 0 && c.shield < c.shMax && c.burnT <= 0) { c.shield++; c.shT = 1.5; } }
        const cd = c.def;
        if (cd.heal) {
          c.spT -= dt;
          if (c.spT <= 0) { c.spT = 3; let any = false; for (const o of cr) { if (o.dead || o === c || o.hp >= o.max || o.burnT > 0) continue; const dx = o.x - c.x, dy = o.y - c.y; if (dx * dx + dy * dy < 150 * 150) { o.hp = Math.min(o.max, o.hp + o.max * (o.boss ? 0.03 : 0.14)); any = true; puff(MS.soft.green, o.x, o.y - o.alt - o.def.r, 0, -30, 0.5, 14, 34, 0.6, true); } } if (any) parts.ring(c.x, c.y - 30, '#b6ff8a', 150, 0.5, 5); }
        }
        if (cd.snuff) {
          const r2 = cd.snuff * cd.snuff;
          for (const t of B.tw) {
            const dx = t.x - c.x, dy = t.y - c.y; if (dx * dx + dy * dy > r2 || t.kin || t.ward) continue;
            if (c.boss) { if (t.sleep < 1) t.sleep = 1; continue; }
            if (!c.snuffed) c.snuffed = []; if (c.snuffed.indexOf(t) >= 0) continue; c.snuffed.push(t);
            t.sleep = Math.max(t.sleep, 7 * K.wake); for (let k = 0; k < 5; k++) puff(MS.soft.dark, t.x + (Math.random() - 0.5) * 40, t.y - 40, 0, -30, 0.8, 30, 70, 0.7); snd('back', 0.2);
          }
        }
        if (c.boss) {
          c.spT -= dt;
          if (c.boss === 2 && c.burnT <= 0 && c.hp < c.max) c.hp = Math.min(c.max, c.hp + c.max * 0.003 * dt);
          if (c.spT <= 0) {
            const li = M.lanes.indexOf(c.L);
            if (c.boss === 1) { c.spT = 9; for (const t of B.tw) { const dx = t.x - c.x, dy = t.y - c.y; if (dx * dx + dy * dy < 270 * 270 && !t.kin && !t.ward) t.sleep = Math.max(t.sleep, 4.5 * K.wake); } for (let k = 0; k < 3; k++) spawn('husk', li, Math.max(0, c.d - 50 - k * 26), c.w); parts.ring(c.x, c.y, '#c8ffd8', 270, 0.6, 12); fx.shake(0.45); snd('bump', 0.2); rumble(0.9, 0.5, 240); for (let k = 0; k < 10; k++) puff(MS.soft.dust, c.x + (Math.random() - 0.5) * 120, c.y, (Math.random() - 0.5) * 160, -40, 0.7, 30, 90, 0.55); }
            else if (c.boss === 2) { c.spT = 7; for (let k = 0; k < 4; k++) spawn('gnat', li, c.d + 20 + k * 14, c.w); parts.ring(c.x, c.y, '#b8ff9a', 120, 0.4, 6); snd('splash', 0.2); }
            else { c.spT = 8; for (let k = 0; k < 2; k++) spawn('wing', li, c.d + 30 + k * 30, c.w); parts.ring(c.x, c.y - c.alt, '#c8a8ff', 160, 0.5, 6); snd('dash', 0.2); }
          }
        }
        c.vnow = sp; c.d += sp * dt;
        if (c.d >= c.L.len - 6) { leak(c); continue; }
        lanePos(c.L, c.d, P); c.x = P.x - P.dy * c.off; c.y = P.y + P.dx * c.off; c.sy = c.y;
        if (Math.abs(P.dx) > 0.3) c.face = P.dx > 0 ? 1 : -1;
        c.ph = (c.ph + dt * (c.fly ? 1.7 : sp / (cd.r * 2.4 + 16))) % 1;
      }
      for (let i = cr.length - 1; i >= 0; i--) if (cr[i].dead) { cr[i] = cr[cr.length - 1]; cr.pop(); }
      // towers, shots, zones, snares
      for (const t of B.tw) towerStep(t, dt);
      for (let i = B.shots.length - 1; i >= 0; i--) if (shotStep(B.shots[i], dt)) B.shots.splice(i, 1);
      for (let i = B.zones.length - 1; i >= 0; i--) {
        const z = B.zones[i]; z.t -= dt; z.tick -= dt;
        if (z.tick <= 0) { z.tick = 0.25; for (const c of cr) { if (c.dead || c.fly) continue; const dx = c.x - z.x, dy = c.y - z.y; if (dx * dx + dy * dy < z.r * z.r) hurt(c, z.dps * 0.25, 2); } if (Math.random() < 0.7) puff(MS.soft.spore, z.x + (Math.random() - 0.5) * z.r * 1.4, z.y + (Math.random() - 0.5) * z.r, 0, -14, 0.9, 20, 50, 0.4); }
        if (z.t <= 0) B.zones.splice(i, 1);
      }
      for (let i = B.snares.length - 1; i >= 0; i--) {
        const s = B.snares[i]; s.t -= dt; s.grow = Math.min(1, s.grow + dt * 5);
        for (const c of cr) { if (c.dead || c.fly || s.hit.indexOf(c.id) >= 0) continue; const dx = c.x - s.x, dy = c.y - s.y; if (dx * dx + dy * dy < s.r * s.r) { s.hit.push(c.id); if (c.boss) { c.slowK = 0.5; c.slowT = 2.4; } else c.root = Math.max(c.root, 2.4); hurt(c, 6 + B.wave * 2, 2); } }
        if (s.t <= 0) B.snares.splice(i, 1);
      }
      for (let i = B.bolts.length - 1; i >= 0; i--) { B.bolts[i].t += dt; if (B.bolts[i].t > 0.16) B.bolts.splice(i, 1); }
      for (let i = B.beams.length - 1; i >= 0; i--) { B.beams[i].t += dt; if (B.beams[i].t > 0.26) B.beams.splice(i, 1); }
      // dew
      const won = B.phase === 'won';
      for (let i = B.motes.length - 1; i >= 0; i--) {
        const m = B.motes[i]; m.t += dt; m.vz -= 700 * dt; m.z += m.vz * dt; if (m.z < 0) { m.z = 0; m.vz = m.vz < -60 ? -m.vz * 0.4 : 0; }
        if (m.pop > 0) m.pop = Math.max(0, m.pop - dt * 4);
        const dx = wd.x - m.x, dy = wd.y - 18 - m.y, d = Math.hypot(dx, dy);
        const mag = K.magnet * (B.surgeT > 0 ? 1.6 : 1);
        if (d < mag || won) { const pull = won ? 900 : 260 + (mag - d) * 6; m.x += dx / (d + 1) * pull * dt; m.y += dy / (d + 1) * pull * dt; }
        m.sy = m.y;
        if (d < 28) { B.dew += m.v; B.stats.earned += m.v; pops.add(m.x, m.y - 30, '+' + m.v, '#aef4e0', 24 + Math.min(14, m.v)); parts.burst(m.x, m.y - 10, '#aef4e0', 4, 120, { life: 0.3, size: 2.4 }); snd('coin', 0.045, Math.min(12, (B.rt * 3 | 0) % 8)); B.motes.splice(i, 1); continue; }
        if (m.t > K.moteLife) { puff(MS.soft.cyan, m.x, m.y - 8, 0, -20, 0.5, 20, 6, 0.5, true); B.motes.splice(i, 1); }
      }
      // endings
      if (B.phase === 'run' || B.phase === 'prep') {
        if (B.lives <= 0) { B.phase = 'lost'; B.endT = 0; banner.show('THE HEARTSEED FALLS', def.name, '#ff8a9a', 2.6); snd('over', 0.5); if (!AG.demo && !B.mute) AG.audio.music.play(ID); }
        else if (B.wave >= waves.length && !B.spawns.length && !cr.length) { B.phase = 'won'; B.endT = 0; banner.show('THE GROVE HOLDS', def.name, '#ffe6a8', 2.6); snd('clear', 0.5); if (!AG.demo && !B.mute) AG.audio.music.play(ID); parts.ring(M.heart.x, M.heart.y - 50, '#ffe6a8', 420, 1, 12); }
      } else {
        B.endT += dt;
        if (B.endT > 2.6 && !B.result) {
          const win = B.phase === 'won', lost = B.taken;
          const rating = !win ? 0 : lost === 0 ? 3 : lost <= Math.ceil(livesMax * 0.25) ? 2 : 1;
          if (win) B.score += B.lives * 40 + rating * 500 + B.stats.early * 2;
          B.score = Math.round(B.score * D.score);
          B.result = { win, lives: B.lives, lost, rating, score: B.score, kills: B.stats.kills, leaked: B.stats.leaked, early: B.stats.early, built: B.stats.built, used: B.stats.used, time: B.t, grownFree: B.stats.grownFree, found: B.stats.found };
          B.done = true;
        }
      }
    }

    /* ---- the player's hands ---- */
    function replant(plot) {
      const t = wd.carry; wd.carry = null; t.plot = plot; t.x = plot.x; t.y = plot.y; t.sy = plot.y + 1; plot.tower = t; B.tw.push(t); t.grow = -1.2; t.sleep = 0; rebuff();
      for (let i = 0; i < 8; i++) puff(MS.soft.dust, t.x + (Math.random() - 0.5) * 50, t.y, (Math.random() - 0.5) * 90, -30 - Math.random() * 40, 0.6, 14, 44, 0.55);
      snd('land', 0.05); rumble(0.3, 0.2, 90);
    }
    function control(dt, ctl) {
      wd.mx = ctl.mx; wd.my = ctl.my;
      reach(wd.x, wd.y, RCH);
      let near = RCH.plot, ti = RCH.tree;
      if (wd.carry && ti >= 0) { ti = -1; near = null; let nd = 84 * 84; for (const p of B.plots) { const dx = p.x - wd.x, dy = p.y - wd.y, q = dx * dx + dy * dy; if (q < nd) { nd = q; near = p; } } }
      B.near = near; B.nearTree = ti;
      if (B.phase === 'won' || B.phase === 'lost') return;
      if (ctl.hit.a) {
        if (wd.carry) { if (near && !near.tower) replant(near); else { say(near ? 'That plot is taken' : 'Carry it to a free plot'); snd('tick', 0.1, 300); } }
        else if (ti >= 0) shake(ti);
        else if (near) openPick(near);
        else { say('Stand on a ring of stones to plant, or beside a tree to shake it'); snd('tick', 0.1, 300); }
      }
      const st = wd.carry || (near && near.tower);
      if (ctl.pad.x && st) {
        wd.sellT += dt;
        if (wd.sellT > 0.55) { wd.sellT = -0.6; if (wd.carry) { const v = refund(wd.carry); B.dew += v; pops.add(wd.x, wd.y - 90, '+' + v, '#8fe6d4', 34); wd.carry = null; snd('back', 0.05); } else sell(near.tower); }
      } else if (!ctl.pad.x) wd.sellT = 0;
      if (ctl.hit.y) callEarly();
      if (ctl.hit.lb) flare();
      if (ctl.hit.rb) snare();
      if (ctl.hit.b && wd.dashCd <= 0 && wd.dashT <= 0) { wd.dashT = 0.2; wd.dashCd = 2.2; snd('dash', 0.05); for (let i = 0; i < 5; i++) puff(MS.soft.dust, wd.x, wd.y - 6, -wd.dx * 80 + (Math.random() - 0.5) * 50, -20, 0.4, 12, 34, 0.5); }
      if (ctl.hit.r3 || ctl.hit.l3) { B.menu = { sel: 0, nav: makeNav() }; snd('back', 0.05); }
    }
    const MENU = ['Resume', 'Restart map', 'Leave for the grove map'];
    const amb = [];
    for (let i = 0; i < (M.kind === 'frost' ? 90 : M.kind === 'mire' ? 46 : 34); i++) amb.push({ x: Math.random() * W, y: Math.random() * H, ph: Math.random() * TAU, v: 0.6 + Math.random() * 0.8, k: i % 3 });
    function update(dt, ctl) {
      B.rt += dt; banner.update(dt); pops.update(dt);
      if (B.hintT > 0) B.hintT -= dt; if (B.subT > 0) B.subT -= dt;
      B.heartHit = Math.max(0, B.heartHit - dt * 3);
      if (B.menu) {
        const nv = B.menu.nav(ctl, dt);
        if (nv.y) { B.menu.sel = (B.menu.sel + nv.y + 3) % 3; snd('move', 0.03); }
        if (ctl.hit.b || ctl.hit.r3) { B.menu = null; snd('back', 0.05); }
        else if (ctl.hit.a) { const s = B.menu.sel; B.menu = null; snd('select', 0.05); if (s === 1) B.quit = 'restart'; else if (s === 2) B.quit = 'leave'; }
        return;
      }
      if (B.done) return;
      let n = 1, sp = 1;
      if (B.pick) { pickUpdate(dt, ctl); wd.mx = wd.my = 0; sp = 0.08; }
      else { control(dt, ctl); if (ctl.rt > 0.35 || ctl.pad.rt) { n = 3; sp = 3; } }
      B.fast = damp(B.fast, n > 1 ? 1 : 0, 12, dt);
      for (let i = 0; i < n; i++) step(dt * sp / n);
      const fdt = dt * Math.min(sp, 1.6) + (B.pick ? dt * 0.3 : 0);
      parts.update(fdt);
      for (let i = 0; i < PN; i++) { const p = puffs[i]; if (p.t >= p.life) continue; p.t += fdt; p.x += p.vx * fdt; p.y += p.vy * fdt; p.vx *= 1 - Math.min(1, fdt * 2.2); p.vy = p.vy * (1 - Math.min(1, fdt * 2.2)) + p.g * fdt; }
      for (let i = 0; i < FN; i++) flashes[i].t += fdt;
      for (const t of B.tw) { t.kinA = damp(t.kinA, t.kin && t.sleep <= 0 ? 1 : 0, 8, dt); t.spin += dt * (2 + t.recoil * 14 + t.kinA * 2); if (t.tg) { const pv = t.spr.piv, a = Math.atan2(t.tg.y - t.tg.alt - t.y - pv[1], t.tg.x - t.x - pv[0]); let d = a - t.aim; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; t.aim += d * Math.min(1, dt * 10); } }
      for (const tr of M.trees) { const hid = Math.abs(wd.x - tr.x) < tr.s.rad + 14 && wd.y < tr.y - 4 && wd.y > tr.y - tr.s.hgt - 10; tr.a = damp(tr.a, hid ? 0.34 : 1, 9, dt); const f = B.tfx[tr.i]; if (f.cd > 0) f.cd -= dt; if (f.sh > 0) f.sh = Math.max(0, f.sh - dt * 1.5); if (f.find) f.find.t += dt; }
      for (const a of amb) {
        a.ph += dt * a.v;
        if (M.kind === 'vale') { a.x += (26 + Math.sin(a.ph) * 30) * dt; a.y += (22 + a.v * 16) * dt; }
        else if (M.kind === 'mire') { a.x += Math.cos(a.ph * 0.7 + a.k) * 22 * dt; a.y += Math.sin(a.ph * 0.9) * 16 * dt - 3 * dt; }
        else { a.x += (-34 - a.v * 18) * dt; a.y += (60 + a.v * 50) * dt; }
        if (a.x > W + 20) a.x = -20; else if (a.x < -20) a.x = W + 20; if (a.y > H + 20) a.y = -20; else if (a.y < -20) a.y = H + 20;
      }
    }

    /* ---- the computer's warden: plays the attract mode and the test runs through the same controls ---- */
    const EFF = {
      thorn: [1, 0.6, 0.35, 1, 1.2], puff: [1.2, 2.6, 0.5, 0, 0.5], sun: [0.8, 0.15, 1.7, 1, 0.25], storm: [1, 1.7, 0.6, 1, 1.7],
      gale: [0, 0, 0, 1.7, 0], amber: [1, 1.4, 1.3, 0, 1.3], tangle: [1, 1, 1, 0, 1], chime: [1, 1, 1, 1, 1]
    };
    function nominal(id, L) {
      const v = TW[id].lv[L];
      if (id === 'thorn') return v.dmg * v.rate * (v.twin ? 2 : 1) * (v.pierce ? 1.3 : 1);
      if (id === 'puff') return (v.dmg * 2.2 + (v.cloud || 0) * 3) * v.rate * (v.multi ? 2.2 : 1);
      if (id === 'sun') return v.dmg * v.rate * (v.line ? 1.4 : 1) * (v.nova ? 1.2 : 1);
      if (id === 'storm') return v.dmg * v.rate * (1 + Math.min(v.jump, 3) * 0.6);
      if (id === 'gale') return v.dmg * v.rate * v.n;
      if (id === 'amber') return v.burn * 2.4 * (v.mark ? 1.3 : 1) * (A.ambK || 1);
      if (id === 'tangle') return 13 + L * 9;
      return 12 + L * 9;
    }
    const A = { want: null, think: 0, pt: 0, wait: 0, W: [0.4, 0.2, 0.1, 0.1, 0.1], lastWave: -1, patience: 0, skip: {}, spotFor: -1, spot: null, spotT: 0 };
    function threat() {
      const w5 = [0.15, 0, 0, 0, 0]; let heal = 0, armAir = 0, softAir = 0;
      for (let w = Math.max(0, B.wave - 1); w < Math.min(waves.length, B.wave + 2); w++) for (const g of waves[w]) {
        const d = CR[g.kind], m = d.hp * g.n * (w >= B.wave ? 1 : 0.6) / 400;
        if (d.fly) { w5[3] += m * 1.3; if (d.arm) armAir += m; else softAir += m; } else if (d.arm) w5[2] += m; else if (d.shield) w5[4] += m * 1.3; else if (g.kind === 'gnat' || g.kind === 'pod') w5[1] += m * 1.6; else w5[0] += m;
        if (d.heal) heal += g.n;
      }
      let s = 0; for (const v of w5) s += v; for (let i = 0; i < 5; i++) A.W[i] = w5[i] / s;
      A.heal = heal; A.airArm = armAir / (armAir + softAir + 0.001);
    }
    function covOf(p, id, cat) {
      if (cat === 3) return clamp(p.air / (id === 'gale' ? 520 : id === 'sun' ? 640 : 400), 0, 1.5);
      if (id === 'sun') return clamp(p.far / 1100, 0.2, 1.5);
      if (id === 'puff') return clamp(p.cov / 400, 0.2, 1.6) * 1.05;
      return clamp(p.cov / 400, 0.15, 1.6);
    }
    function contrib(id, L, p, out, sign, nb) {
      const nom = nominal(id, L) * (id === 'tangle' || id === 'chime' ? clamp(nb / 2, 0.25, 2) : 1);
      const aa = A.airArm || 0, airK = id === 'thorn' ? 1 - (L >= 3 ? 0.25 : 0.7) * aa : id === 'storm' ? 1 - 0.35 * aa : id === 'gale' ? 1 - 0.15 * aa : id === 'sun' ? 1 + 0.6 * aa : 1;
      for (let cat = 0; cat < 5; cat++) out[cat] += sign * nom * EFF[id][cat] * (cat === 3 ? airK : 1) * covOf(p, id, cat) * (id === 'amber' && A.heal ? 1.4 : 1) * (id === 'sun' && A.heal ? 1.2 : 1);
    }
    const capNow = [0, 0, 0, 0, 0], capTry = [0, 0, 0, 0, 0];
    const neigh = p => { let n = 0; for (const t of B.tw) if (t.plot !== p && t.id !== 'chime' && t.id !== 'tangle' && Math.hypot(t.x - p.x, t.y - p.y) < 270) n++; return n; };
    function utility(cap) { let u = 0; for (let i = 0; i < 5; i++) u += A.W[i] * Math.log(1 + Math.max(0, cap[i]) / 18); return u; }
    function decide() {
      threat();
      let nAmb = 0; for (const t of B.tw) if (t.id === 'amber') nAmb++;
      A.ambK = 1 / (1 + 0.9 * Math.max(0, nAmb - 1));
      for (let i = 0; i < 5; i++) capNow[i] = 0;
      for (const t of B.tw) contrib(t.id, t.L, t.plot, capNow, 1, neigh(t.plot));
      const u0 = utility(capNow);
      let best = null, bv = 0, bestAff = null, bav = 0;
      const consider = (act, cost) => {
        const v = (utility(capTry) - u0) / cost;
        if (v > bv) { bv = v; best = act; }
        if (cost <= B.dew && v > bav) { bav = v; bestAff = act; }
      };
      for (const p of B.plots) {
        if (p.tower) {
          const t = p.tower; if (t.L >= 3) continue;
          for (let i = 0; i < 5; i++) capTry[i] = capNow[i];
          const nb = neigh(p); contrib(t.id, t.L, p, capTry, -1, nb); contrib(t.id, t.L + 1, p, capTry, 1, nb);
          consider({ plot: p, up: true, cost: upCost(t) }, upCost(t));
        } else {
          const nb = neigh(p);
          for (const id of avail) {
            if ((id === 'tangle' || id === 'chime') && nb < 2) continue;
            if (id === 'tangle') { let dup = false; for (const t of B.tw) if (t.id === 'tangle' && Math.hypot(t.x - p.x, t.y - p.y) < 200) dup = true; if (dup) continue; }
            if (id === 'chime') { let dup = false; for (const t of B.tw) if (t.id === 'chime' && Math.hypot(t.x - p.x, t.y - p.y) < 260) dup = true; if (dup) continue; }
            for (let i = 0; i < 5; i++) capTry[i] = capNow[i];
            const keepK = A.ambK; if (id === 'amber') A.ambK = 1 / (1 + 1.6 * nAmb);
            contrib(id, 0, p, capTry, 1, nb); A.ambK = keepK;
            consider({ plot: p, id, cost: buildCost(id) }, buildCost(id));
          }
        }
      }
      if (bestAff && (bav >= bv * (B.heartHit > 0 ? 0.3 : 0.75) || best.cost > B.dew + 150)) return bestAff;
      return best && best.cost <= B.dew ? best : (A.saving = best, null);
    }
    function nurtureTarget() {
      if (A.saving && A.saving.up && A.saving.plot.tower && A.saving.plot.tower.L < 3) return A.saving.plot.tower;
      let best = null, bv = 1e9; for (const t of B.tw) { if (t.L >= 3 || t.id === 'chime') continue; const v = upCost(t); if (v < bv) { bv = v; best = t; } }
      return best;
    }
    let bt2 = null;
    function ai(ctl, dt) {
      if (B.done || B.menu || B.phase === 'won' || B.phase === 'lost') return;
      if (B.pick) {
        const p = B.pick, want = A.want; A.pt += dt;
        if (!want || want.plot !== p.plot) { ctl.hit.b = true; return; }
        const target = p.kind === 'build' ? p.opts.indexOf(want.id) : 0;
        if ((p.kind === 'build') !== !want.up || target < 0) { ctl.hit.b = true; A.want = null; return; }
        if (A.pt < (AG.demo ? 0.3 : 0.04)) return;
        if (p.sel !== target) { A.pt = AG.demo ? 0.12 : 0; const n = p.opts.length, fw = (target - p.sel + n) % n; if (fw <= n / 2) ctl.hit.rb = true; else ctl.hit.lb = true; return; }
        if (p.t >= p.lock) { ctl.hit.a = true; A.want = null; A.think = 0; }
        return;
      }
      A.think -= dt;
      if (A.think <= 0) {
        A.think = 0.4;
        if (!A.want || A.want.cost > B.dew || (A.want.up ? !A.want.plot.tower || A.want.plot.tower.L >= 3 : !!A.want.plot.tower)) A.want = wd.carry ? null : decide();
      }
      let gx = wd.x, gy = wd.y, act = false, ft = -1, fd = 1e9;
      if (A.want) { gx = A.want.plot.x + 4; gy = A.want.plot.y + 30; act = true; }
      else {
        // gather dew, weighing value against the walk
        let bm = null, bs = 0;
        for (const m of B.motes) { const d = Math.hypot(m.x - wd.x, m.y - wd.y), s = (m.v + 2) / (d + 120) * (m.t > K.moteLife - 6 ? 1.6 : 1); if (s > bs) { bs = s; bm = m; } }
        if (!bm && !opts.lazy && B.finds > 0) {
          for (const tr of M.trees) { if (!B.tfx[tr.i].find || A.skip[tr.i]) continue; const d = Math.hypot(tr.x - wd.x, tr.y - wd.y); if (d < fd) { fd = d; ft = tr.i; } }
          if (ft >= 0 && B.cr.length && fd > 420) ft = -1;
        }
        if (bm) { gx = bm.x; gy = bm.y + 16; }
        else if (ft >= 0) {
          // walk to a spot from which that tree, and nothing else, is in reach
          const tr = M.trees[ft];
          if (A.spotFor !== ft) { A.spotFor = ft; A.spot = null; A.spotT = 0; for (let k = 0; k < 10 && !A.spot; k++) { const a = Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.6, x = tr.x + Math.cos(a) * 40, y = tr.y + Math.sin(a) * 27; if (y > 124 && y < H - 40 && reach(x, y, RCH).tree === ft) A.spot = [x, y]; } if (!A.spot) A.skip[ft] = 1; }
          if (A.spot) { gx = A.spot[0]; gy = A.spot[1]; A.spotT += dt; if (B.nearTree === ft) ctl.hit.a = true; if (A.spotT > 9) A.skip[ft] = 1; }
        }
        else if (B.quiet && !opts.lazy && B.tw.length && (bt2 = nurtureTarget())) { gx = bt2.x + 4; gy = bt2.y + 30; }
        else {
          // otherwise stand where the lantern does most good
          let bt = null, bn = 0;
          for (const t of B.tw) { if (t.id === 'chime') continue; const r = rangeOf(t); let n = t.sleep > 0 ? 3 : 0; for (const c of B.cr) if (!c.dead && Math.abs(c.x - t.x) < r && Math.abs(c.y - t.y) < r) n += c.def.cost; n *= 1 + t.L * 0.5; if (n > bn) { bn = n; bt = t; } }
          if (bt) { gx = bt.x + 10; gy = bt.y + 44; }
          else if (A.saving && A.saving.plot) { gx = A.saving.plot.x; gy = A.saving.plot.y + 34; }
        }
      }
      const dx = gx - wd.x, dy = gy - wd.y, d = Math.hypot(dx, dy);
      if (d > 14) { ctl.mx = dx / d; ctl.my = dy / d; if (d > 420 && wd.dashCd <= 0) { ctl.hit.b = true; } }
      if (act && d < 40) { A.pt = 0; ctl.hit.a = true; }
      // abilities
      let nearN = 0, nearG = 0;
      for (const c of B.cr) { if (c.dead) continue; const q = Math.hypot(c.x - wd.x, c.y - wd.y); if (q < 240) { nearN += c.boss ? 6 : c.def.cost; if (!c.fly) nearG += c.boss ? 4 : 1; } }
      if (nearN >= 6 && wd.flareCd <= 0) ctl.hit.lb = true;
      else if (nearG >= 4 && wd.snareCd <= 0 && M.pd(wd.x, wd.y) < 150 && !B.pick) ctl.hit.rb = true;
      if (!B.spawns.length && B.wave < waves.length && B.nextT < 1e8) {
        A.wait += dt;
        const held = !opts.lazy && (ft >= 0 || (opts.patient && B.wave > 0));
        if ((B.cr.length === 0 && A.wait > (AG.demo ? 1.5 : 0.6) && !B.motes.length && !held) || (B.wave === 0 && B.tw.length >= 2 && B.dew < 50)) { ctl.hit.y = true; A.wait = 0; }
      } else A.wait = 0;
    }

    /* ---- drawing ---- */
    const ord = [], bySy = (a, b) => a.sy - b.sy, heartObj = { kind: 4, sy: M.heart.y }, wardObj = { kind: 3, sy: 0 };
    for (const t of M.trees) t.sy = t.y;
    const ambStr = 'rgb(' + R.amb[0] + ',' + R.amb[1] + ',' + R.amb[2] + ')';
    const LEAFC = [R.leaf[0], R.leaf[1], R.leaf[2]];
    function drawTower(c, t, time) {
      const s = t.spr, g = clamp(t.grow, 0, 1), k = 0.35 + 0.65 * smooth(g) + (g > 0.55 && g < 1 ? Math.sin((g - 0.55) / 0.45 * Math.PI) * 0.08 : 0);
      const x = t.x, y = t.y, pv = s.piv, asleep = t.sleep > 0, m = s.mode;
      put(c, s.base, x, y, k);
      const px = x + pv[0] * k, py = y + pv[1] * k;
      if (m === 'aim') {
        const twin = t.id === 'thorn' && t.L >= 2;
        for (let i = 0; i < (twin ? 2 : 1); i++) {
          c.save(); c.translate(twin ? x + (i ? 12 : -12) * k : px, twin ? y + (pv[1] + (i ? -3 : 4)) * k : py); c.rotate(asleep ? 1.25 : t.aim + (i ? 0.12 : 0)); c.translate(-t.recoil * 7, 0); put(c, s.top, 0, 0, k); c.restore();
        }
      } else if (m === 'squash') {
        const q = t.recoil, sy = 1 + Math.sin(q * Math.PI) * (q > 0.5 ? 0.3 : -0.14);
        c.save(); c.translate(px, py); c.scale(k * (1 - (sy - 1) * 0.5), k * sy * (asleep ? 0.86 : 1)); put(c, s.top, 0, 0); c.restore();
      } else if (m === 'sway') {
        c.save(); c.translate(px, py); c.rotate(asleep ? 0 : Math.sin(time * 0.9 + t.ph) * 0.16 + t.pulse * 0.22); put(c, s.top, 0, 0, k * (1 + t.pulse * 0.07)); c.restore();
      } else if (m === 'spin') {
        if (t.L >= 1) { c.save(); c.translate(x - 9 * k, y + (pv[1] + 28) * k); c.scale(k * 0.66, k * 0.36); c.rotate(-t.spin * 1.3); put(c, s.top, 0, 0); c.restore(); }
        c.save(); c.translate(px, py); c.scale(k, k * 0.55); c.rotate(asleep ? 0.4 : t.spin); put(c, s.top, 0, 0); c.restore();
      } else if (m === 'bob') {
        const by = py + (asleep ? 14 : Math.sin(time * 2 + t.ph) * 4);
        if (t.L >= 3 && !asleep) { c.strokeStyle = 'rgba(255,226,150,0.7)'; c.lineWidth = 2.4; c.beginPath(); c.ellipse(px, by, 34 * k, 11 * k, 0, Math.PI, TAU); c.stroke(); }
        put(c, s.top, px, by, k);
        if (t.L >= 2 && !asleep) {
          c.fillStyle = '#ffdc8a'; c.strokeStyle = 'rgba(120,64,10,0.9)'; c.lineWidth = 1.2;
          for (let i = 0; i < 3; i++) { const a = time * 1.6 + i * 2.094 + t.ph, sx = px + Math.cos(a) * 28 * k, sy = by + Math.sin(a) * 9 * k; c.beginPath(); c.moveTo(sx, sy - 7); c.lineTo(sx + 3.6, sy); c.lineTo(sx, sy + 6); c.lineTo(sx - 3.6, sy); c.closePath(); c.fill(); c.stroke(); }
        }
        if (t.L >= 3 && !asleep) { c.strokeStyle = 'rgba(255,226,150,0.7)'; c.lineWidth = 2.4; c.beginPath(); c.ellipse(px, by, 34 * k, 11 * k, 0, 0, Math.PI); c.stroke(); }
      } else if (m === 'pulse') {
        put(c, s.top, px, py, asleep ? k * 0.6 : k * (1 + Math.sin(time * 5 + t.ph) * 0.08 + t.recoil * 0.35));
      } else if (m === 'swing') {
        const hg = s.hang;
        for (let i = 0; i < hg.length; i++) { c.save(); c.translate(x + hg[i][0] * k, y + hg[i][1] * k); c.rotate(Math.sin(time * 2.2 + i * 1.7 + t.ph) * (asleep ? 0.03 : 0.14 + t.pulse * 0.3)); put(c, s.top, 0, 0, k); c.restore(); }
      }
      if (asleep) {
        c.globalAlpha = 0.62; put(c, MS.soft.dark, x, y - 46, 2.5); c.globalAlpha = 1;
        const zt = (time * 0.7 + t.ph) % 1; c.globalAlpha = 1 - zt; put(c, MS.zzz, x + 20 + Math.sin(zt * 6) * 5, y - 92 - zt * 30, 0.6 + zt * 0.5); c.globalAlpha = 1;
      }
      for (let i = 0; i < t.L; i++) { E(c, x - (t.L - 1) * 7 + i * 14, y + 25, 4.4, 4.4); c.fillStyle = '#ffd76a'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = 'rgba(60,34,8,0.9)'; c.stroke(); }
    }
    function drawCreature(c, q, time) {
      const s = q.spr, fr = (q.face > 0 ? s.r : s.l)[(q.ph * 8) & 7], r = q.def.r;
      const y = q.y - q.alt + (q.fly ? Math.sin(time * 3 + q.id) * 4 : 0);
      if (q.slowT > 0 && !q.fly) { c.globalAlpha = 0.45; c.drawImage(MS.soft.green.c, q.x - r * 1.4, q.y - r * 0.5, r * 2.8, r); c.globalAlpha = 1; }
      if (q.root > 0) put(c, MS.snare, q.x, q.y, 0.3 + r * 0.007);
      put(c, fr, q.x, y);
      if (q.flash > 0.05) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = q.flash * 0.8; put(c, fr, q.x, y); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
      if (q.shield > 0) {
        const cy = y - (q.fly ? 0 : r * 0.95);
        c.beginPath(); c.ellipse(q.x, cy, r * 1.4, r * 1.22, 0, 0, TAU); c.fillStyle = 'rgba(150,240,255,' + (0.1 + q.shFlash * 0.25) + ')'; c.fill();
        c.strokeStyle = 'rgba(170,244,255,' + (0.5 + q.shFlash * 0.5) + ')'; c.lineWidth = 2.4 + q.shFlash * 3; c.stroke();
      }
      if (q.stun > 0) { c.fillStyle = '#fff2a0'; for (let i = 0; i < 3; i++) { const a = time * 7 + i * 2.094; c.beginPath(); c.arc(q.x + Math.cos(a) * r * 0.8, y - (q.fly ? r : s.up * 0.92) + Math.sin(a) * 4, 3, 0, TAU); c.fill(); } }
    }
    let shPat = null;
    function draw(c) {
      const time = B.rt, kind = M.kind, cr = B.cr, hx = M.heart.x, hy = M.heart.y;
      c.lineCap = 'round'; c.lineJoin = 'round';
      c.drawImage(M.bg, 0, 0);
      if (M.mask) {
        // moving glints on the water, worked out at half size and only inside each pond's own box
        if (!shPat) shPat = shX.createPattern(ripples(), 'repeat');
        if (!M.pbox) M.pbox = M.ponds.map(p => { const hw = Math.ceil((p.r * 1.5 + 8) / 2), hh = Math.ceil((p.r * 1.15 + 8) / 2), x = clamp(Math.floor(p.x / 2) - hw, 0, W / 2 - 2), y = clamp(Math.floor(p.y / 2) - hh, 0, H / 2 - 2); return { x, y, w: Math.min(hw * 2, W / 2 - x, 250), h: Math.min(hh * 2, H / 2 - y, 190) }; });
        const ox1 = (time * 13) % 256, oy1 = Math.sin(time * 0.5) * 7, ox2 = 256 - (time * 8) % 256, oy2 = 37 + Math.cos(time * 0.4) * 6;
        shX.fillStyle = shPat;
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = kind === 'mire' ? 0.5 : 0.4;
        for (const b of M.pbox) {
          shX.globalCompositeOperation = 'source-over'; shX.globalAlpha = 1; shX.clearRect(0, 0, b.w, b.h);
          shX.save(); shX.translate(ox1 - b.x, oy1 - b.y); shX.fillRect(b.x - ox1, b.y - oy1, b.w, b.h); shX.restore();
          shX.globalAlpha = 0.6; shX.save(); shX.translate(ox2 - b.x, oy2 - b.y); shX.fillRect(b.x - ox2, b.y - oy2, b.w, b.h); shX.restore();
          shX.globalAlpha = 1; shX.globalCompositeOperation = 'destination-in'; shX.drawImage(M.mask, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
          c.drawImage(shC, 0, 0, b.w, b.h, b.x * 2, b.y * 2, b.w * 2, b.h * 2);
        }
        c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      }
      // ---- marks on the ground ----
      if (M.air.length) {
        const hot = B.airSoon ? 0.5 : 0.24;
        for (const li of M.air) {
          const L = M.lanes[li];
          if (!L.p2) { L.p2 = new Path2D(); L.p2.moveTo(L.xs[0], L.ys[0]); for (let i = 3; i < L.n; i += 3) L.p2.lineTo(L.xs[i], L.ys[i]); }
          c.strokeStyle = 'rgba(220,240,255,0.045)'; c.lineWidth = 60; c.stroke(L.p2);
          c.setLineDash([12, 36]); c.lineDashOffset = -time * 80; c.strokeStyle = 'rgba(232,246,255,' + hot + ')'; c.lineWidth = 4; c.stroke(L.p2);
          c.lineDashOffset = -time * 80 - 20; c.strokeStyle = 'rgba(232,246,255,' + hot * 0.5 + ')'; c.lineWidth = 2; c.translate(0, 14); c.stroke(L.p2); c.translate(0, -14);
          c.setLineDash([]);
        }
      }
      const KR = kinR();
      if (!AG.demo || true) {
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = wd.carry ? 0.03 : kind === 'frost' ? 0.05 : 0.06 + R.lamp * 0.05; c.drawImage(MS.light.c, wd.x - KR, wd.y - KR, KR * 2, KR * 2); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
        c.setLineDash([16, 14]); c.lineDashOffset = time * 12; c.strokeStyle = 'rgba(255,214,140,' + (wd.carry ? 0.12 : 0.34) + ')'; c.lineWidth = 2.6; c.beginPath(); c.arc(wd.x, wd.y, KR, 0, TAU); c.stroke(); c.setLineDash([]);
      }
      const near = B.near;
      if (near && near.tower && !AG.demo) {
        const t = near.tower, rg = rangeOf(t);
        c.beginPath(); c.arc(t.x, t.y, rg, 0, TAU); c.fillStyle = rgba(t.P.col, 0.07); c.fill(); c.strokeStyle = rgba(t.P.col, 0.6); c.lineWidth = 2.6; c.stroke();
      }
      for (const p of B.plots) {
        if (!p.tower) { c.globalAlpha = 0.72; put(c, MS.seedling, p.x, p.y + 6 + Math.sin(time * 2 + p.i) * 1.5); c.globalAlpha = 1; }
        if (p === near && !AG.demo) { const pu = 0.6 + Math.sin(time * 6) * 0.25; c.strokeStyle = 'rgba(255,232,160,' + pu + ')'; c.lineWidth = 3.4; c.beginPath(); c.ellipse(p.x, p.y, 54 + pu * 3, 25 + pu * 1.5, 0, 0, TAU); c.stroke(); }
      }
      for (const t of B.tw) {
        if (t.L >= 3 || (t.nur <= 0 && t !== B.nurT)) continue;
        const f = clamp(t.nur / fullUp(t), 0, 1), on = t === B.nurT, pu = on ? 0.5 + 0.5 * Math.sin(time * 5) : 0;
        if (on) { c.strokeStyle = 'rgba(200,240,154,0.28)'; c.lineWidth = 7; c.beginPath(); c.ellipse(t.x, t.y, 64, 30, 0, 0, TAU); c.stroke(); }
        c.strokeStyle = 'rgba(20,30,16,0.55)'; c.lineWidth = on ? 10 : 7; c.beginPath(); c.ellipse(t.x, t.y, 64, 30, 0, -Math.PI / 2, -Math.PI / 2 + TAU * f); c.stroke();
        c.strokeStyle = on ? 'rgba(206,255,150,' + (0.85 + pu * 0.15) + ')' : 'rgba(190,236,150,0.6)'; c.lineWidth = on ? 6 : 4; c.stroke();
      }
      for (const t of B.tw) if (t.id === 'tangle' && t.pulse > 0.02) { c.strokeStyle = 'rgba(170,240,130,' + t.pulse * 0.45 + ')'; c.lineWidth = 4; c.beginPath(); c.arc(t.x, t.y, rangeOf(t) * (1 - t.pulse * 0.25), 0, TAU); c.stroke(); }
      for (const z of B.zones) { c.globalAlpha = Math.min(1, z.t) * 0.34; c.drawImage(MS.soft.spore.c, z.x - z.r * 1.3, z.y - z.r * 1.0, z.r * 2.6, z.r * 2.0); }
      c.globalAlpha = 1;
      for (const s of B.snares) put(c, MS.snare, s.x, s.y, s.grow * Math.min(1, s.t * 2));
      c.globalAlpha = 0.4;
      for (let i = 0; i < cr.length; i++) { const q = cr[i]; if (q.fly) { const r = q.def.r; c.drawImage(MS.soft.dark.c, q.x - r * 1.3, q.y - r * 0.5, r * 2.6, r); } }
      c.globalAlpha = 1;
      // ---- everything that stands up, back to front ----
      ord.length = 0;
      for (const t of M.trees) ord.push(t);
      for (const t of B.tw) ord.push(t);
      for (let i = 0; i < cr.length; i++) if (!cr[i].fly) ord.push(cr[i]);
      for (const m of B.motes) ord.push(m);
      ord.push(heartObj); wardObj.sy = wd.y; ord.push(wardObj);
      ord.sort(bySy);
      // trees sway while the scene is calm; in a crowd they hold still and become plain whole-pixel blits
      B.calm = damp(B.calm === undefined ? 1 : B.calm, cr.length > 70 ? 0 : 1, 2.5, 1 / 60);
      const sway = (kind === 'mire' ? 0.02 : kind === 'vale' ? 0.013 : 0.008) * B.calm;
      for (let i = 0; i < ord.length; i++) {
        const o = ord[i], kd = o.kind;
        if (kd === 9) { const sh = B.tfx[o.i].sh; if (sway < 0.0006 && sh <= 0) { if (o.a < 0.99) c.globalAlpha = o.a; put(c, o.s, o.x, o.y); c.globalAlpha = 1; } else { c.save(); c.translate(o.x, o.y); c.rotate(Math.sin(time * 0.8 + o.ph) * sway + Math.sin(sh * 20) * 0.075 * sh); if (o.a < 0.99) c.globalAlpha = o.a; put(c, o.s, 0, 0); c.restore(); } }
        else if (kd === 2) drawCreature(c, o, time);
        else if (kd === 1) drawTower(c, o, time);
        else if (kd === 5) { const blink = o.t > K.moteLife - 4 ? 0.45 + 0.55 * Math.abs(Math.sin(o.t * 8)) : 1; c.globalAlpha = blink; put(c, MS.mote, o.x, o.y - 8 - o.z - Math.sin(time * 3 + o.ph) * 2.5, (0.8 + Math.min(0.6, o.v * 0.02)) * (1 + o.pop * 0.4)); c.globalAlpha = 1; }
        else if (kd === 4) {
          const n = livesMax, pul = 1 + Math.sin(time * 2) * 0.012 + B.heartHit * 0.05;
          for (let pass = 0; pass < 2; pass++) {
            for (let k = 0; k < B.lives; k++) { const a = k / n * TAU + time * 0.35, sn = Math.sin(a); if ((sn < 0) !== (pass === 0)) continue; c.drawImage(MS.soft.pink.c, hx + Math.cos(a) * 86 - 9, hy - 44 + sn * 30 - 9, 18, 18); }
            if (pass === 0) put(c, heartSprite(kind), hx, hy, pul);
          }
        } else {
          const ws = wardenSprites(), fr = wd.moving ? (wd.face > 0 ? ws.r : ws.l)[(wd.ph * 8) & 7] : (wd.face > 0 ? ws.ir : ws.il)[(wd.ph * 4) & 3];
          if (wd.wet) { c.strokeStyle = 'rgba(210,250,240,0.6)'; c.lineWidth = 2; c.beginPath(); c.ellipse(wd.x, wd.y, 20 + Math.sin(time * 5) * 3, 8, 0, 0, TAU); c.stroke(); }
          put(c, fr, wd.x, wd.y - (wd.dashT > 0 ? 7 : B.nurT && !wd.moving ? Math.abs(Math.sin(time * 6)) * 5 : 0));
          if (wd.carry) put(c, MS.bundle, wd.x - wd.face * 6, wd.y - 76 + Math.sin(time * 9) * (wd.moving ? 2 : 0.5), 1.15);
        }
      }
      for (let i = 0; i < cr.length; i++) if (cr[i].fly) drawCreature(c, cr[i], time);
      // health bars
      for (let i = 0; i < cr.length; i++) {
        const q = cr[i]; if (q.hp >= q.max && !q.shMax) continue;
        const r = q.def.r, w = clamp(r * 1.9, 24, 130), x = q.x - w / 2, y = q.y - q.alt - (q.fly ? r + 14 : q.spr.up * 0.96 + 6), f = clamp(q.hp / q.max, 0, 1);
        c.fillStyle = 'rgba(14,10,16,0.75)'; c.fillRect(x - 1.5, y - 1.5, w + 3, 7);
        c.fillStyle = q.burnT > 0 ? '#ff9a3d' : f > 0.5 ? '#9be36a' : f > 0.25 ? '#f0c64a' : '#f0624a'; c.fillRect(x, y, w * f, 4);
        if (q.shMax) { c.fillStyle = '#a8f2ff'; for (let k = 0; k < q.shield; k++) c.fillRect(x + k * 7, y - 7, 5, 4); }
      }
      // shots
      for (const s of B.shots) {
        if (s.k === 1) { c.globalAlpha = 0.35; c.drawImage(MS.soft.dark.c, s.x - 12, s.y - 5 + 14, 24, 10); c.globalAlpha = 1; put(c, MS.spore, s.x, s.y - s.z, 1.1); }
        else { c.save(); c.translate(s.x, s.y); c.rotate(s.a); put(c, s.k === 0 ? MS.dart : MS.gust, 0, 0, s.k === 0 ? 1.15 : 1.2); c.restore(); }
      }
      for (let i = 0; i < PN; i++) { const p = puffs[i]; if (p.t >= p.life || p.add) continue; const u = p.t / p.life, sz = p.s0 + (p.s1 - p.s0) * u; c.globalAlpha = p.a * (1 - u); c.drawImage(p.spr.c, p.x - sz / 2, p.y - sz / 2, sz, sz); }
      c.globalAlpha = 1;
      // ---- light ----
      lmX.globalCompositeOperation = 'source-over'; lmX.globalAlpha = 1; lmX.fillStyle = ambStr; lmX.fillRect(0, 0, 480, 270);
      lmX.globalCompositeOperation = 'lighter';
      const lgt = MS.light.c, cool = MS.lightCool.c, flick = 1 + Math.sin(time * 11) * 0.03 + Math.sin(time * 17.3) * 0.02;
      const lx = wd.x + wd.face * 30, ly = wd.y - 60;
      let rr0 = KR * 1.45 * flick; lmX.globalAlpha = R.lamp; lmX.drawImage(lgt, (lx - rr0) / 4, (ly - rr0) / 4, rr0 / 2, rr0 / 2);
      rr0 = 340 + Math.sin(time * 2) * 14; lmX.globalAlpha = 0.8; lmX.drawImage(lgt, (hx - rr0) / 4, (hy - 50 - rr0) / 4, rr0 / 2, rr0 / 2);
      for (const t of B.tw) { if (t.sleep > 0) continue; rr0 = 130 + t.kinA * 50 + t.L * 12; lmX.globalAlpha = 0.24 + t.kinA * 0.26; lmX.drawImage(t.id === 'storm' || t.id === 'gale' || t.id === 'chime' ? cool : lgt, (t.x - rr0) / 4, (t.y - 44 - rr0) / 4, rr0 / 2, rr0 / 2); }
      lmX.globalAlpha = 0.3; for (let i = 0, n = Math.min(24, B.motes.length); i < n; i++) { const m = B.motes[i]; lmX.drawImage(cool, (m.x - 60) / 4, (m.y - 70) / 4, 30, 30); }
      for (let i = 0; i < FN; i++) { const f = flashes[i]; if (f.t >= f.life) continue; lmX.globalAlpha = 1 - f.t / f.life; lmX.drawImage(lgt, (f.x - f.r) / 4, (f.y - f.r) / 4, f.r / 2, f.r / 2); }
      {
        // drifting sun dapples, marsh mist or aurora bands are part of the light, so they cost one small pass
        const dp = dapple(kind), ts = kind === 'vale' ? 205 : kind === 'frost' ? 275 : 225, ox = (time * (kind === 'frost' ? 4 : 2.5)) % ts, oy = (time * 1.2) % ts;
        lmX.globalAlpha = kind === 'vale' ? 0.42 : kind === 'frost' ? 0.62 + Math.sin(time * 0.3) * 0.16 : 0.5;
        for (let y = -oy; y < 270; y += ts) for (let x = -ox; x < 480; x += ts) lmX.drawImage(dp, x, y, ts, ts);
      }
      lmX.globalAlpha = 1;
      c.globalCompositeOperation = 'multiply'; c.drawImage(lmC, 0, 0, W, H); c.globalCompositeOperation = 'source-over';
      // ---- things that glow ----
      gfx.glow(c, lx, ly, 74 * flick, '#ffcf70', 0.55);
      gfx.glow(c, hx, hy - 56, 130 + Math.sin(time * 2) * 10, '#ffe9a8', 0.3 + B.heartHit * 0.3);
      for (const t of B.tw) {
        if (t.sleep > 0 || t.grow < 0.6) continue;
        if (t.kinA > 0.03) gfx.glow(c, t.x, t.y - 34, 76, '#ffb347', 0.2 * t.kinA);
        const pv = t.spr.piv;
        if (t.id === 'sun') gfx.glow(c, t.x, t.y + pv[1], 30 + (1 - clamp(t.cd * t.lv.rate, 0, 1)) * 50, '#ffd27a', 0.3 + (1 - clamp(t.cd * t.lv.rate, 0, 1)) * 0.5);
        else if (t.id === 'storm') { gfx.glow(c, t.x, t.y + pv[1], 34 + t.recoil * 40, '#9ab4ff', 0.5); if (((time * 14 + t.ph * 9) | 0) % 3 === 0) { const sg = ((time * 14) | 0) % 2 ? 1 : -1; c.strokeStyle = 'rgba(210,225,255,0.85)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(t.x + sg * 16, t.y + pv[1] - 4); c.lineTo(t.x + sg * 8, t.y + pv[1] + 3 * sg); c.lineTo(t.x + sg * 4, t.y + pv[1] - 2); c.stroke(); } }
        else if (t.id === 'chime') gfx.glow(c, t.x + 10, t.y - 50, 60 + t.pulse * 40, '#c9b8ff', 0.2 + t.pulse * 0.4);
      }
      if (B.finds > 0) for (const tr of M.trees) {
        const f = B.tfx[tr.i]; if (!f.find) continue;
        const cyc = time * 0.42 + tr.ph, n = Math.floor(cyc), u = cyc - n, tw = u < 0.34 ? Math.sin(u / 0.34 * Math.PI) : 0, ap = clamp(f.find.t * 0.7, 0, 1);
        const gx2 = tr.x + Math.sin(n * 7.3 + tr.ph) * tr.s.rad * 0.5, gy2 = tr.y - tr.s.hgt * 0.62 + Math.cos(n * 4.1) * tr.s.rad * 0.3;
        gfx.glow(c, tr.x, tr.y - tr.s.hgt * 0.62, tr.s.rad * 0.9, '#fff2b8', 0.1 * ap);
        if (tw > 0.03) {
          gfx.glow(c, gx2, gy2, 20 + tw * 26, '#fff6c8', tw * 0.8 * ap);
          const r1 = (5 + tw * 13) * ap; c.fillStyle = 'rgba(255,252,230,' + tw * ap + ')';
          c.beginPath(); c.moveTo(gx2, gy2 - r1); c.quadraticCurveTo(gx2, gy2, gx2 + r1, gy2); c.quadraticCurveTo(gx2, gy2, gx2, gy2 + r1); c.quadraticCurveTo(gx2, gy2, gx2 - r1, gy2); c.quadraticCurveTo(gx2, gy2, gx2, gy2 - r1); c.fill();
        }
      }
      if (B.surgeT > 0) { const fa = clamp(B.surgeT * 0.5, 0, 1); for (let i = 0; i < 6; i++) { const a = time * (1.1 + i * 0.13) + i * 1.05, rr1 = 46 + 22 * Math.sin(time * 0.9 + i * 2); gfx.glow(c, wd.x + Math.cos(a) * rr1, wd.y - 58 + Math.sin(a * 1.3) * 26, 9 + 3 * Math.sin(time * 9 + i), '#ffe9a0', 0.85 * fa); } }
      if (B.nurT) { const t = B.nurT; gfx.glow(c, t.x, t.y - 34, 70 + Math.sin(time * 5) * 8, B.sap > 0 ? '#ffd28a' : '#c8f09a', 0.22); }
      c.globalCompositeOperation = 'lighter';
      for (const m of B.motes) { c.globalAlpha = 0.5; c.drawImage(MS.soft.cyan.c, m.x - 22, m.y - 30 - m.z, 44, 44); }
      for (let i = 0; i < PN; i++) { const p = puffs[i]; if (p.t >= p.life || !p.add) continue; const u = p.t / p.life, sz = p.s0 + (p.s1 - p.s0) * u; c.globalAlpha = p.a * (1 - u); c.drawImage(p.spr.c, p.x - sz / 2, p.y - sz / 2, sz, sz); }
      for (const b of B.beams) {
        const u = 1 - b.t / 0.26; c.globalAlpha = u * 0.5; c.strokeStyle = '#ffb84a'; c.lineWidth = b.w * 3; c.beginPath(); c.moveTo(b.x0, b.y0); c.lineTo(b.x1, b.y1); c.stroke();
        c.globalAlpha = u; c.strokeStyle = '#fff6d8'; c.lineWidth = b.w * u; c.stroke();
      }
      for (const b of B.bolts) {
        const u = 1 - b.t / 0.16, dx = b.x1 - b.x0, dy = b.y1 - b.y0, len = Math.hypot(dx, dy) + 0.01, nx = -dy / len, ny = dx / len;
        c.beginPath(); c.moveTo(b.x0, b.y0);
        for (let k = 1; k < 5; k++) { const f = k / 5, j = Math.sin(b.s + k * 12.9898 + ((b.t * 40) | 0) * 3.1) * 14; c.lineTo(b.x0 + dx * f + nx * j, b.y0 + dy * f + ny * j); }
        c.lineTo(b.x1, b.y1);
        c.globalAlpha = u * 0.6; c.strokeStyle = '#7f9cff'; c.lineWidth = 9; c.stroke(); c.globalAlpha = u; c.strokeStyle = '#f0f4ff'; c.lineWidth = 2.6; c.stroke();
      }
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      parts.draw(c);
      // drifting leaves, fireflies or snow
      if (kind === 'vale') {
        for (const a of amb) { c.save(); c.translate(a.x, a.y); c.rotate(a.ph * 1.4); c.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(a.ph * 2))); c.globalAlpha = 0.85; c.beginPath(); c.moveTo(-7, 0); c.quadraticCurveTo(0, -5, 8, 0); c.quadraticCurveTo(0, 5, -7, 0); c.fillStyle = LEAFC[a.k]; c.fill(); c.restore(); }
      } else if (kind === 'mire') {
        for (const a of amb) { const tw = 0.5 + 0.5 * Math.sin(a.ph * 2.6 + a.k * 2); if (tw > 0.15) gfx.glow(c, a.x, a.y, 9 + tw * 9, '#d8ff9a', tw * 0.8); }
      } else {
        c.globalAlpha = 0.8; for (const a of amb) { const s = 5 + a.v * 6; c.drawImage(MS.soft.snow.c, a.x + Math.sin(a.ph) * 10, a.y, s, s); } c.globalAlpha = 1;
      }
      c.globalAlpha = 1;
      if (!AG.demo && !B.noHud) drawHud(c, time);
      pops.draw(c); banner.draw(c);
    }

    /* ---- the head-up display ---- */
    function statLine(id, v) {
      if (id === 'thorn') return 'Dart ' + v.dmg + (v.twin ? ' x2' : '') + '  \u00b7  ' + v.rate.toFixed(1) + ' a second  \u00b7  reach ' + v.rng;
      if (id === 'puff') return 'Burst ' + v.dmg + (v.multi ? ' x3' : '') + '  \u00b7  width ' + v.blast * 2 + '  \u00b7  reach ' + v.rng;
      if (id === 'tangle') return 'Slows by ' + Math.round(v.slow * 100) + '%' + (v.dps ? '  \u00b7  thorns ' + v.dps : '') + '  \u00b7  reach ' + v.rng;
      if (id === 'gale') return 'Gust ' + v.dmg + ' x' + v.n + '  \u00b7  ' + v.rate.toFixed(1) + ' a second  \u00b7  reach ' + v.rng;
      if (id === 'sun') return 'Beam ' + v.dmg + '  \u00b7  every ' + (1 / v.rate).toFixed(1) + ' s  \u00b7  reach ' + v.rng;
      if (id === 'storm') return 'Bolt ' + v.dmg + '  \u00b7  ' + v.jump + ' leaps  \u00b7  reach ' + v.rng;
      if (id === 'chime') return '+' + Math.round(v.buff * 100) + '% strength' + (v.reach ? '  \u00b7  +' + Math.round(v.reach * 100) + '% reach' : '') + '  \u00b7  ring ' + v.rng;
      return 'Burn ' + v.burn + ' a second for 4 s  \u00b7  reach ' + v.rng;
    }
    function chip(c, x, y, w, name, label, cd, cdMax, lit) {
      panel(c, x, y, w, 64, lit ? 0.86 : 0.7, 14);
      if (lit) { rr(c, x, y, w, 64, 14); c.strokeStyle = rgba(R.accent, 0.8); c.lineWidth = 2.5; c.stroke(); }
      const gw = glyph(c, name, x + 14, y + 32, 0.95);
      gfx.text(c, label, x + 24 + gw, y + 33, 23, cd > 0 ? 'rgba(255,244,220,0.45)' : '#fff4dc', 'left', 'ui', 700);
      if (cd > 0) { c.fillStyle = 'rgba(255,220,150,0.8)'; rr(c, x + 12, y + 54, (w - 24) * (1 - cd / cdMax), 4, 2); c.fill(); }
    }
    function drawHud(c, time) {
      // Heartseed and dew
      panel(c, 28, 24, 384, 98);
      seedIcon(c, 68, 72, 1.7);
      gfx.text(c, String(B.lives), 100, 64, 40, B.lives <= 5 ? '#ff8a9a' : '#fff4dc', 'left', 'display');
      gfx.text(c, 'of ' + livesMax + ' petals', 101, 99, 18, 'rgba(255,244,220,0.6)', 'left', 'ui', 500);
      c.fillStyle = 'rgba(255,232,180,0.18)'; c.fillRect(226, 40, 2, 66);
      dewIcon(c, 258, 72, 1.6);
      gfx.text(c, String(B.dew), 284, 64, 40, '#aef4e0', 'left', 'display');
      gfx.text(c, 'dew', 285, 99, 18, 'rgba(255,244,220,0.6)', 'left', 'ui', 500);
      // wave
      const nW = waves.length, counting = B.nextT < 1e8 && B.wave < nW;
      panel(c, 700, 24, 520, 84);
      gfx.text(c, B.wave === 0 ? 'THE GLOAM GATHERS' : 'WAVE ' + B.wave + ' OF ' + nW, 960, 50, 26, '#fff4dc', 'center', 'ui', 700);
      if (counting) {
        const f = clamp(B.nextT / B.nextMax, 0, 1), bonus = B.wave > 0 ? Math.round(Math.min(B.nextT, B.nextMax) * (1.4 + B.wave * 0.25) * K.early) : 0;
        c.fillStyle = 'rgba(255,255,255,0.12)'; rr(c, 724, 97, 472, 5, 2.5); c.fill(); c.fillStyle = R.accent; rr(c, 724, 97, 472 * f, 5, 2.5); c.fill();
        const str = 'Next in ' + Math.ceil(B.nextT) + ' s', tail = bonus ? 'now  +' + bonus + ' dew' : 'start now';
        c.font = '500 22px ' + gfx.FONT_UI; const w1 = c.measureText(str).width, w2 = c.measureText(tail).width, tot = w1 + 24 + 36 + 10 + w2, x0 = 960 - tot / 2;
        gfx.text(c, str, x0, 78, 22, 'rgba(255,244,220,0.8)', 'left', 'ui', 500);
        glyph(c, 'Y', x0 + w1 + 24, 77, 0.85);
        gfx.text(c, tail, x0 + w1 + 24 + (AG.settings.prompts === 'keys' ? 44 : 36) + 6, 78, 22, '#aef4e0', 'left', 'ui', 700);
      } else gfx.text(c, B.wave >= nW && !B.spawns.length ? (B.cr.length + ' left on the trail') : (B.cr.length + B.spawns.length) + ' still to come', 960, 80, 22, 'rgba(255,244,220,0.8)', 'center', 'ui', 500);
      const boss = B.bossAlive;
      if (boss && !boss.dead) {
        panel(c, 660, 118, 600, 44, 0.8, 12); const f = clamp(boss.hp / boss.max, 0, 1);
        c.fillStyle = 'rgba(255,255,255,0.1)'; rr(c, 674, 146, 572, 7, 3); c.fill(); c.fillStyle = '#ff8a7a'; rr(c, 674, 146, 572 * f, 7, 3); c.fill();
        gfx.text(c, boss.def.name.toUpperCase(), 960, 133, 20, '#ffd0c8', 'center', 'ui', 700);
      }
      // what comes next
      const info = waveInfo(B.wave), ph = 52 + Math.max(1, info.length) * 46;
      panel(c, 1508, 24, 384, ph);
      gfx.text(c, B.wave >= nW ? 'NO MORE WAVES' : B.wave === nW - 1 ? 'NEXT  \u00b7  LAST WAVE' : 'NEXT  \u00b7  WAVE ' + (B.wave + 1), 1530, 50, 21, rgba(R.ui, 0.95), 'left', 'ui', 700);
      if (!info.length) gfx.text(c, 'Hold what you have.', 1530, 92, 21, 'rgba(255,244,220,0.7)', 'left', 'ui', 500);
      info.forEach((e, i) => {
        const y = 96 + i * 46, s = crSprite(e.kind), fr = s.r[2], k = Math.min(0.72, 46 / Math.max(fr.w, fr.h) * 1.25);
        put(c, fr, 1552, y + (s.fly ? 0 : s.up * k * 0.45), k);
        gfx.text(c, 'x' + e.n, 1590, y, 26, '#fff4dc', 'left', 'ui', 700);
        gfx.text(c, CR[e.kind].name, 1654, y, 21, 'rgba(255,244,220,0.8)', 'left', 'ui', 500);
        if (M.lanes.length > 1) e.lanes.forEach((l, j) => { const air = M.lanes[l].air, x = 1866 - j * 26; E(c, x, y, 10, 10); c.fillStyle = air ? 'rgba(200,236,255,0.9)' : rgba(R.path, 0.95); c.fill(); gfx.text(c, air ? '~' : String.fromCharCode(65 + M.ground.indexOf(l)), x, y + 1, 15, '#14181c', 'center', 'ui', 700); });
      });
      // lane tags at the trail heads
      if (M.lanes.length > 1) M.lanes.forEach((L, li) => {
        const x = clamp(L.xs[0], 36, W - 36), y = clamp(L.ys[0], 150, H - 110);
        let live = false; for (const e of info) if (e.lanes.indexOf(li) >= 0) live = true;
        const pu = live && counting ? 1 + Math.sin(time * 6) * 0.12 : 1;
        E(c, x, y, 17 * pu, 17 * pu); c.fillStyle = live ? (L.air ? 'rgba(200,236,255,0.95)' : rgba(R.pathL, 0.95)) : 'rgba(20,24,28,0.6)'; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(20,24,28,0.8)'; c.stroke();
        gfx.text(c, L.air ? '~' : String.fromCharCode(65 + M.ground.indexOf(li)), x, y + 1, 20, live ? '#14181c' : 'rgba(255,255,255,0.6)', 'center', 'ui', 700);
      });
      // abilities
      chip(c, 28, 988, 170, 'LB', 'Flare', wd.flareCd, 24 * K.cd, false);
      chip(c, 208, 988, 174, 'RB', 'Snare', wd.snareCd, 20 * K.cd, false);
      chip(c, 392, 988, 140, 'B', 'Dash', wd.dashCd, 2.2, false);
      chip(c, 1548, 988, 172, 'RT', 'Faster', 0, 1, B.fast > 0.5);
      chip(c, 1730, 988, 162, 'R3', 'Menu', 0, 1, false);
      // what the warden can do here
      const near = B.near; let line = null;
      if (wd.carry) line = [['A', near && !near.tower ? 'Replant the ' + wd.carry.P.name : 'Carry to a free plot'], ['X', 'hold: sell  +' + refund(wd.carry)]];
      else if (near && near.tower) { const t = near.tower; line = [['A', t.L >= 3 ? t.P.name + ' (fully grown)' : 'Tend the ' + t.P.name + '  \u00b7  grow ' + upCost(t)], ['X', 'hold: sell  +' + refund(t)]]; }
      else if (near) line = [['A', 'Plant here']];
      else if (B.nearTree >= 0) line = [['A', B.tfx[B.nearTree].find ? 'Shake the tree: something is in it' : 'Shake the tree']];
      if (line && !B.pick) {
        c.font = '700 24px ' + gfx.FONT_UI; let tot = 0; const ws2 = line.map(l => { const w = c.measureText(l[1]).width + 62; tot += w; return w; }); tot += (line.length - 1) * 26;
        let x = 960 - tot / 2; panel(c, x - 22, 990, tot + 44, 60);
        line.forEach((l, i) => { const gw = glyph(c, l[0], x, 1020); gfx.text(c, l[1], x + gw + 12, 1021, 24, '#fff4dc', 'left', 'ui', 700); x += ws2[i] + 26; });
        if (wd.sellT > 0) { c.fillStyle = '#ff8a7a'; rr(c, 960 - tot / 2 - 10, 1042, (tot + 20) * clamp(wd.sellT / 0.55, 0, 1), 4, 2); c.fill(); }
      }
      if (B.hintT > 0) { c.globalAlpha = clamp(B.hintT * 2, 0, 1); c.font = '700 24px ' + gfx.FONT_UI; const w = c.measureText(B.hint).width + 48; panel(c, 960 - w / 2, 928, w, 48, 0.8, 12); gfx.text(c, B.hint, 960, 953, 24, '#ffe0a8', 'center', 'ui', 700); c.globalAlpha = 1; }
      // nurturing, and what the trees have given
      if (B.nurT && !B.pick) {
        const t = B.nurT, pct = Math.floor(clamp(t.nur / fullUp(t), 0, 0.99) * 100), str = (B.sap > 0 ? 'Pouring sap  ' : B.quiet ? 'Nurturing  ' : 'Nurturing slowly  ') + pct + '%';
        c.font = '700 20px ' + gfx.FONT_UI; const w = c.measureText(str).width + 28, y = clamp(t.y + 52, 150, 960);
        panel(c, t.x - w / 2, y, w, 34, 0.78, 12); gfx.text(c, str, t.x, y + 18, 20, B.sap > 0 ? '#ffd9a0' : '#d8ffb0', 'center', 'ui', 700);
      }
      {
        let sx = 28;
        if (B.surgeT > 0) { panel(c, sx, 132, 214, 42, 0.74, 12); gfx.glow(c, sx + 24, 153, 12, '#ffe9a0', 0.9); gfx.text(c, 'Glowmoths  ' + Math.ceil(B.surgeT) + ' s', sx + 44, 154, 20, '#ffe6a8', 'left', 'ui', 700); sx += 224; }
        if (B.sap >= 1) { panel(c, sx, 132, 150, 42, 0.74, 12); gfx.glow(c, sx + 24, 153, 12, '#ffb060', 0.9); gfx.text(c, 'Sap  ' + Math.floor(B.sap), sx + 44, 154, 20, '#ffd9a0', 'left', 'ui', 700); }
      }
      // the map's lesson, until the first wave is under way
      B.tipT = damp(B.tipT, B.wave === 0 && !B.pick && B.subT <= 0 ? 1 : 0, 6, 1 / 60);
      if (B.tipT > 0.02) {
        c.globalAlpha = B.tipT; panel(c, 500, 800 + (1 - B.tipT) * 20, 920, 112, 0.8);
        gfx.text(c, def.name.toUpperCase(), 960, 832, 26, R.ui, 'center', 'display');
        wrapText(c, def.tip, 960, 866, 860, 28, 23, 'rgba(255,244,220,0.9)', 'center', 500);
        c.globalAlpha = 1;
      }
      if (B.subT > 0 && B.subtitle) {
        c.globalAlpha = clamp(Math.min(B.subT, 1) * 2, 0, 1); panel(c, 380, 770, 1160, 140, 0.84);
        gfx.text(c, 'THE OLD WARDEN', 960, 798, 18, rgba(R.ui, 0.8), 'center', 'ui', 700);
        wrapText(c, B.subtitle, 960, 832, 1090, 32, 25, '#fff4dc', 'center', 500);
        c.globalAlpha = 1;
      }
      if (B.pick) drawPick(c, time);
      if (B.menu) {
        c.fillStyle = 'rgba(8,10,14,0.6)'; c.fillRect(0, 0, W, H); panel(c, 660, 360, 600, 330, 0.92, 22);
        gfx.text(c, def.name.toUpperCase(), 960, 412, 30, R.ui, 'center', 'display');
        MENU.forEach((s, i) => { const on = i === B.menu.sel, y = 482 + i * 62; if (on) { rr(c, 700, y - 26, 520, 52, 12); c.fillStyle = rgba(R.accent, 0.2); c.fill(); c.strokeStyle = rgba(R.accent, 0.8); c.lineWidth = 2; c.stroke(); } gfx.text(c, s, 960, y + 1, 28, on ? '#fff4dc' : 'rgba(255,244,220,0.6)', 'center', 'ui', 700); });
      }
    }
    function drawPick(c, time) {
      const p = B.pick, n = p.opts.length, plot = p.plot, a = clamp(p.t * 9, 0, 1);
      c.fillStyle = 'rgba(8,10,16,' + 0.5 * a + ')'; c.fillRect(0, 0, W, H);
      const cx = clamp(plot.x, 250, W - 250), cy = clamp(plot.y - 30, 290, H - 300), rad = 168 * (0.7 + 0.3 * smooth(a));
      const o = p.opts[p.sel], isBuild = p.kind === 'build', t = p.tw;
      // reach of the choice
      let rg = 0, col = '#fff';
      if (isBuild) { rg = TW[o].lv[0].rng * K.rng; col = TW[o].col; } else if (o !== 'sell') { rg = (o === 'up' && t.L < 3 ? t.P.lv[t.L + 1].rng : t.lv.rng) * (1 + t.reach) * K.rng; col = t.P.col; }
      if (rg) { c.beginPath(); c.arc(plot.x, plot.y, rg, 0, TAU); c.fillStyle = rgba(col, 0.1); c.fill(); c.setLineDash([14, 10]); c.lineDashOffset = -time * 30; c.strokeStyle = rgba(col, 0.85); c.lineWidth = 3; c.stroke(); c.setLineDash([]); }
      c.strokeStyle = 'rgba(255,232,180,0.16)'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, rad, 0, TAU); c.stroke();
      for (let i = 0; i < n; i++) {
        const an = -Math.PI / 2 + i / n * TAU, x = cx + Math.cos(an) * rad, y = cy + Math.sin(an) * rad, on = i === p.sel, id = p.opts[i], r = on ? 64 : 52;
        const cost = isBuild ? buildCost(id) : id === 'up' ? upCost(t) : 0, poor = (isBuild || id === 'up') && cost > B.dew, dead = !isBuild && id === 'up' && t.L >= 3;
        E(c, x, y, r, r); c.fillStyle = on ? 'rgba(34,40,40,0.96)' : 'rgba(16,20,22,0.9)'; c.fill(); c.lineWidth = on ? 4 : 2; c.strokeStyle = on ? rgba(isBuild ? TW[id].col : R.accent, 0.95) : 'rgba(255,232,180,0.25)'; c.stroke();
        c.globalAlpha = poor || dead ? 0.4 : 1;
        if (isBuild) put(c, twSprite(id, 0).icon, x, y + (on ? 42 : 34), on ? 0.98 : 0.78);
        else if (id === 'up') put(c, twSprite(t.id, Math.min(3, t.L + 1)).icon, x, y + (on ? 42 : 34), on ? 0.92 : 0.74);
        else if (id === 'carry') put(c, MS.bundle, x, y + 22, on ? 1.5 : 1.2);
        else dewIcon(c, x, y - 4, on ? 2.4 : 1.9);
        c.globalAlpha = 1;
        if (isBuild || id === 'up') { const str = dead ? 'grown' : String(cost); c.font = '700 20px ' + gfx.FONT_UI; const w = c.measureText(str).width + 22; rr(c, x - w / 2, y + r - 12, w, 26, 13); c.fillStyle = 'rgba(10,12,14,0.95)'; c.fill(); gfx.text(c, str, x, y + r + 2, 20, poor ? '#ff8a7a' : '#aef4e0', 'center', 'ui', 700); }
        else gfx.text(c, id === 'carry' ? 'Carry' : '+' + refund(t), x, y + r + 2, 20, '#fff4dc', 'center', 'ui', 700);
      }
      // detail card beside the ring
      const left = cx > W / 2, px = left ? cx - rad - 100 - 470 : cx + rad + 100, py = clamp(cy - 130, 150, H - 420);
      panel(c, px, py, 470, 262, 0.92, 20);
      let name, role, stat, tip, cost = 0;
      if (isBuild) { const T = TW[o]; name = T.name; role = T.role; stat = statLine(o, T.lv[0]); tip = T.tip[0]; cost = buildCost(o); }
      else if (o === 'up') { const T = t.P, full = t.L >= 3; name = T.name; role = full ? 'Fully grown' : 'Growth ' + ['I', 'II', 'III', 'IV'][t.L] + '  \u2192  ' + ['I', 'II', 'III', 'IV'][t.L + 1] + (t.nur >= 1 ? '  \u00b7  ' + Math.floor(t.nur / fullUp(t) * 100) + '% nurtured' : ''); stat = statLine(t.id, T.lv[Math.min(3, t.L + 1)]); tip = full ? 'There is nothing more to teach it.' : T.tip[t.L + 1]; cost = full ? 0 : upCost(t); }
      else if (o === 'carry') { name = 'Carry'; role = 'Lift the ' + t.P.name + ' and walk'; stat = 'Replant it on any free plot.'; tip = 'It keeps its growth, but needs a moment to settle, and your lantern kindles nothing while your hands are full.'; }
      else { name = 'Sell'; role = 'Uproot the ' + t.P.name; stat = 'Returns ' + refund(t) + ' dew.'; tip = 'The plot is free again at once.'; }
      gfx.text(c, name.toUpperCase(), px + 28, py + 44, 30, '#fff4dc', 'left', 'display');
      if (cost) { c.font = '800 28px ' + gfx.FONT_DISPLAY; dewIcon(c, px + 470 - 42 - c.measureText(String(cost)).width - 20, py + 44, 1.2); gfx.text(c, String(cost), px + 442, py + 45, 28, cost > B.dew ? '#ff8a7a' : '#aef4e0', 'right', 'display'); }
      gfx.text(c, role, px + 28, py + 84, 21, rgba(R.ui, 0.95), 'left', 'ui', 700);
      const ln = wrapText(c, stat, px + 28, py + 122, 414, 26, 20, 'rgba(255,244,220,0.75)', 'left', 500);
      wrapText(c, tip, px + 28, py + 126 + ln * 26, 414, 27, 21, '#fff4dc', 'left', 500);
      let gx = px + 28; gx += glyph(c, 'A', gx, py + 228, 0.85) + 8; gfx.text(c, isBuild ? 'Plant' : 'Choose', gx, py + 229, 20, '#fff4dc', 'left', 'ui', 700); gx += 86;
      gx += glyph(c, 'B', gx, py + 228, 0.85) + 8; gfx.text(c, 'Back', gx, py + 229, 20, '#fff4dc', 'left', 'ui', 700); gx += 70;
      gx += glyph(c, 'LB', gx, py + 228, 0.85) + 4; gx += glyph(c, 'RB', gx, py + 228, 0.85) + 8; gfx.text(c, 'turn', gx, py + 229, 20, 'rgba(255,244,220,0.7)', 'left', 'ui', 500);
    }
    B.update = update; B.draw = draw; B.ai = ai; B.say = say; B.A = A; B.decide = decide; B.step = step;
    return B;
  }

  /* =====================================================================================================
     THE FRONT END: title, grove map, lore tree, results, ending
     ===================================================================================================== */
  function makeNav() {
    let px = 0, py = 0, tx = 0, ty = 0; const o = { x: 0, y: 0 };
    return function (ctl, dt) {
      const x = ctl.mx > 0.55 ? 1 : ctl.mx < -0.55 ? -1 : 0, y = ctl.my > 0.55 ? 1 : ctl.my < -0.55 ? -1 : 0;
      o.x = 0; o.y = 0;
      if (x !== px) { px = x; tx = 0.34; o.x = x; } else if (x) { tx -= dt; if (tx <= 0) { tx = 0.13; o.x = x; } }
      if (y !== py) { py = y; ty = 0.34; o.y = y; } else if (y) { ty -= dt; if (ty <= 0) { ty = 0.13; o.y = y; } }
      return o;
    };
  }
  const NODE = MAPS.map((m, i) => {
    const k = i % PER_REGION, r = m.region;
    return r === 0 ? { x: 150 + k * 200, y: 890 + Math.sin(k * 1.3) * 38 } : r === 1 ? { x: 1150 - k * 200, y: 600 + Math.sin(k * 1.7 + 1) * 36 } : { x: 150 + k * 200, y: 310 + Math.sin(k * 1.1 + 2) * 34 };
  });
  let worldC = null, menuC = null;
  function worldArt() {
    if (worldC) return worldC;
    const r = AG.u.rng(4242), trail = [];
    for (let i = 0; i < NODE.length - 1; i++) for (let k = 0; k < 16; k++) trail.push([lerp(NODE[i].x, NODE[i + 1].x, k / 16), lerp(NODE[i].y, NODE[i + 1].y, k / 16)]);
    const nearTrail = (x, y, d) => { for (const p of trail) if (Math.abs(p[0] - x) < d && Math.abs(p[1] - y) < d) return true; return false; };
    return worldC = gfx.layer(W, H, c => {
      c.lineCap = 'round'; c.lineJoin = 'round';
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#6e82b0'); g.addColorStop(0.16, '#a9bad6'); g.addColorStop(0.38, '#93a7c6'); g.addColorStop(0.47, '#3f5d58'); g.addColorStop(0.69, '#34504a'); g.addColorStop(0.78, '#5f6a3c'); g.addColorStop(1, '#6f6c3a');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 360; i++) {
        const x = r() * W, y = 150 + r() * (H - 150), b = y < 440 ? 2 : y < 740 ? 1 : 0, rad = 60 + r() * 170, col = REG[b].g[Math.floor(r() * 5)], a = 0.12 + r() * 0.2;
        const q = c.createRadialGradient(x, y, 0, x, y, rad); q.addColorStop(0, rgba(col, a)); q.addColorStop(1, rgba(col, 0)); c.fillStyle = q; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      // aurora and peaks along the top
      for (let i = 0; i < 26; i++) softGlow(c, r() * W, 20 + r() * 120, 120 + r() * 160, ['#7dffc0', '#9a8aff', '#6fe0ff'][i % 3], 0.16);
      for (let i = 0; i < 11; i++) {
        const x = -60 + i * 200 + r() * 60, h = 110 + r() * 90, w = 150 + r() * 70, by = 214;
        c.beginPath(); c.moveTo(x - w, by); c.lineTo(x - w * 0.3, by - h * 0.62); c.lineTo(x, by - h); c.lineTo(x + w * 0.36, by - h * 0.5); c.lineTo(x + w, by); c.closePath(); FS(c, LG(c, x - w, 0, x + w, 0, '#8494b8', '#3c4668', '#5c6a90'), 2.4);
        c.beginPath(); c.moveTo(x - w * 0.3, by - h * 0.62); c.lineTo(x, by - h); c.lineTo(x + w * 0.36, by - h * 0.5); c.lineTo(x + w * 0.12, by - h * 0.58); c.lineTo(x, by - h * 0.44); c.lineTo(x - w * 0.14, by - h * 0.6); c.closePath(); FS(c, '#f2f6ff', 1.6, 'rgba(50,70,110,0.7)');
      }
      // river and marsh pools
      const river = [[1280, 180], [1040, 330], [1010, 470], [760, 560], [700, 700], [470, 790], [330, 1090]];
      for (const pass of [[26, 'rgba(14,30,40,0.5)'], [18, '#2c5a66'], [7, 'rgba(160,220,214,0.4)']]) { c.beginPath(); c.moveTo(river[0][0], river[0][1]); for (let i = 1; i < river.length - 1; i++) c.quadraticCurveTo(river[i][0], river[i][1], (river[i][0] + river[i + 1][0]) / 2, (river[i][1] + river[i + 1][1]) / 2); c.lineWidth = pass[0]; c.strokeStyle = pass[1]; c.stroke(); }
      for (let i = 0; i < 14; i++) { const x = 60 + r() * (W - 120), y = 480 + r() * 230, w = 40 + r() * 70; if (nearTrail(x, y, 70)) continue; E(c, x, y, w + 5, w * 0.42 + 4); c.fillStyle = 'rgba(14,30,36,0.6)'; c.fill(); E(c, x, y, w, w * 0.42); c.fillStyle = RG(c, x, y, w, '#3a6e78', '#1c3c48'); c.fill(); c.strokeStyle = 'rgba(160,220,214,0.3)'; c.lineWidth = 2; c.beginPath(); c.ellipse(x - w * 0.1, y - 2, w * 0.6, w * 0.2, 0, 3.4, 5.6); c.stroke(); }
      // little trees, back to front
      const dots = [];
      for (let i = 0; i < 520; i++) { const x = 16 + r() * (W - 32), y = 236 + r() * (H - 226), b = y < 440 ? 2 : y < 740 ? 1 : 0; if (nearTrail(x, y, 54) || nearTrail(x, y - 36, 44)) continue; dots.push({ x, y, b, v: Math.floor(r() * 20) }); }
      dots.sort((a, b) => a.y - b.y);
      for (const d of dots) { const sp = treeSprites(REG[d.b].kind), s = sp[d.v % sp.length]; shadowBlob(c, d.x + 8, d.y + 2, 22, 8, 0.35); put(c, s, d.x, d.y, 0.3); }
      // the trail between the maps
      const tr = w => { c.beginPath(); c.moveTo(NODE[0].x, NODE[0].y); for (let i = 1; i < NODE.length; i++) { const a = NODE[i - 1], b = NODE[i]; if (Math.abs(a.x - b.x) < 10) c.bezierCurveTo(a.x + (a.x > 600 ? 150 : -150), a.y - 40, b.x + (a.x > 600 ? 150 : -150), b.y + 40, b.x, b.y); else c.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + (i % 2 ? 22 : -22), b.x, b.y); } c.lineWidth = w; c.stroke(); };
      c.strokeStyle = 'rgba(20,14,12,0.55)'; tr(15); c.strokeStyle = '#a58a62'; tr(10); c.setLineDash([3, 15]); c.strokeStyle = 'rgba(255,240,200,0.75)'; tr(3.4); c.setLineDash([]);
      c.globalCompositeOperation = 'soft-light'; const lg = c.createLinearGradient(0, 0, W, H); lg.addColorStop(0, 'rgba(255,230,180,0.4)'); lg.addColorStop(1, 'rgba(20,20,70,0.5)'); c.fillStyle = lg; c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'source-over';
      const vg = c.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 1.1); vg.addColorStop(0, 'rgba(10,10,30,0)'); vg.addColorStop(1, 'rgba(10,10,30,0.6)'); c.fillStyle = vg; c.fillRect(0, 0, W, H);
    });
  }
  function menuArt() {
    if (menuC) return menuC;
    const wa = worldArt();
    return menuC = gfx.layer(W, H, c => {
      c.filter = 'blur(7px)'; c.drawImage(wa, -20, -20, W + 40, H + 40); c.filter = 'none';
      const g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(8,12,18,0.92)'); g.addColorStop(0.42, 'rgba(8,12,18,0.62)'); g.addColorStop(1, 'rgba(8,12,18,0.12)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      const g2 = c.createLinearGradient(0, 0, 0, H); g2.addColorStop(0, 'rgba(8,10,24,0.5)'); g2.addColorStop(0.5, 'rgba(8,10,24,0)'); g2.addColorStop(1, 'rgba(8,10,24,0.6)'); c.fillStyle = g2; c.fillRect(0, 0, W, H);
      // a hill for the Heartseed to stand on
      c.beginPath(); c.moveTo(820, H); c.quadraticCurveTo(1100, 720, 1420, 790); c.quadraticCurveTo(1700, 830, W, 760); c.lineTo(W, H); c.closePath(); c.fillStyle = LG(c, 0, 760, 0, H, '#4f6238', '#1e2a1e'); c.fill(); c.strokeStyle = 'rgba(20,14,16,0.8)'; c.lineWidth = 3; c.stroke();
      softGlow(c, 1400, 640, 520, '#ffd98a', 0.3);
      const tv = treeSprites('vale'); put(c, tv[0], 1750, 830, 1.5); put(c, tv[5], 1050, 860, 1.25); put(c, tv[2], 1890, 900, 1.7);
      put(c, twSprite('sun', 3).icon, 1640, 870, 1.25); put(c, twSprite('puff', 2).icon, 1180, 900, 1.25); put(c, twSprite('chime', 3).icon, 1560, 940, 1.15); put(c, twSprite('thorn', 3).icon, 1250, 980, 1.2);
      put(c, heartSprite('vale'), 1400, 850, 1.9);
      put(c, wardenSprites().il[0], 1500, 1000, 2.1);
    });
  }
  const miniCache = {};
  function miniMap(i) {
    if (miniCache[i]) return miniCache[i];
    const def = MAPS[i], R = REG[def.region], lanes = def.p.map(buildLane), k = 500 / W;
    return miniCache[i] = gfx.layer(500, 282, c => {
      c.fillStyle = LG(c, 0, 0, 500, 282, R.g[0], R.g[3]); c.fillRect(0, 0, 500, 282);
      const r = AG.u.rng(def.seed);
      for (let q = 0; q < 40; q++) softGlow(c, r() * 500, r() * 282, 30 + r() * 50, R.g[Math.floor(r() * 5)], 0.25);
      c.scale(k, k); c.lineCap = 'round'; c.lineJoin = 'round';
      for (const L of lanes) if (!L.air) { c.strokeStyle = R.pathD; c.lineWidth = 86; laneStroke(c, L); }
      for (const L of lanes) if (!L.air) { c.strokeStyle = R.path; c.lineWidth = 62; laneStroke(c, L); }
      for (const L of lanes) if (L.air) { c.setLineDash([30, 40]); c.strokeStyle = 'rgba(235,246,255,0.8)'; c.lineWidth = 12; laneStroke(c, L); c.setLineDash([]); }
      const g0 = lanes.find(L => !L.air), hx = g0.xs[g0.n - 1], hy = g0.ys[g0.n - 1];
      softGlow(c, hx, hy, 200, '#ffe9a8', 0.8); E(c, hx, hy, 40, 40); FS(c, '#ffd98a', 8, 'rgba(90,50,10,0.9)');
      for (const L of lanes) { E(c, clamp(L.xs[0], 40, W - 40), clamp(L.ys[0], 40, H - 40), 30, 30); FS(c, L.air ? '#d8ecff' : '#f0d8b0', 8, 'rgba(20,20,30,0.9)'); }
      c.setTransform(1, 0, 0, 1, 0, 0);
      const vg = c.createRadialGradient(250, 141, 100, 250, 141, 300); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(8,8,20,0.5)'); c.fillStyle = vg; c.fillRect(0, 0, 500, 282);
    });
  }
  function hints(c, x, y, items, align) {
    c.font = '700 22px ' + gfx.FONT_UI;
    let tot = 0; const ws = items.map(it => { const w = (AG.settings.prompts === 'keys' ? Math.max(40, c.measureText(KEYNAME[it[0]] || it[0]).width + 20) : PADCOL[it[0]] ? 36 : Math.max(40, c.measureText(it[0]).width + 20)) + 10 + c.measureText(it[1]).width + 30; tot += w; return w; });
    let px = align === 'center' ? x - tot / 2 + 15 : align === 'right' ? x - tot + 30 : x;
    items.forEach((it, i) => { const gw = glyph(c, it[0], px, y); gfx.text(c, it[1], px + gw + 10, y + 1, 22, 'rgba(255,244,220,0.9)', 'left', 'ui', 700); px += ws[i]; });
  }
  function leaves(c, x, y, n, s, crown, t) {
    for (let i = 0; i < 3; i++) { const pop = t === undefined ? 1 : clamp((t - i * 0.35) * 4, 0, 1), k = i < n ? s * (pop < 1 ? pop * (1.5 - 0.5 * pop) : 1) : s; leafIcon(c, x + (i - 1) * 40 * s, y - (i === 1 ? 6 * s : 0), k, i < n && pop > 0, '#ffd76a'); }
    if (crown) { const cx = x + 72 * s; c.beginPath(); c.moveTo(cx - 12 * s, y + 8 * s); c.lineTo(cx - 14 * s, y - 8 * s); c.lineTo(cx - 6 * s, y - 1 * s); c.lineTo(cx, y - 12 * s); c.lineTo(cx + 6 * s, y - 1 * s); c.lineTo(cx + 14 * s, y - 8 * s); c.lineTo(cx + 12 * s, y + 8 * s); c.closePath(); c.fillStyle = '#ff9a8a'; c.fill(); c.lineWidth = 2 * s; c.strokeStyle = 'rgba(90,20,20,0.9)'; c.stroke(); }
  }

  const SHOW = [3, 8, 2, 12, 10, 14];
  function create() {
    misc();
    const save = loadSave(), nav = makeNav();
    const G = { mode: 'menu', t: 0, lock: 0.3, score: 0, over: false, cleared: 0, battle: null, sel: 0, wsel: Math.min(frontier(save), MAPS.length - 1), tsel: 0, res: null, endT: 0, note: '', noteT: 0, save, demoT: 0 };
    const sound = name => { if (!AG.demo) sfx[name](); };
    const front = () => frontier(save);
    function startMap(i) {
      // each new lesson is told on the first three maps it comes up in, then left alone
      const tell = key => { const n = save.seen[key] || 0; if (n >= 3) return false; save.seen[key] = n + 1; writeSave(save); return true; };
      const B = G.battle = makeBattle(i, save.diff, { tree: save.tree, avail: unlockedTowers(Math.max(front(), i)), tell });
      G.mode = 'battle'; G.t = 0;
      const key = 'r' + (MAPS[i].region + 1);
      if (!save.seen[key]) { save.seen[key] = 1; writeSave(save); B.subtitle = LINES['grove-' + key]; B.subT = 12; AG.audio.speak('grove-' + key); }
    }
    function finish() {
      const B = G.battle, res = B.result, i = B.idx, rec = mapRec(save, i), before = glimmers(save), f0 = front();
      G.score += res.score;
      if (res.win) { G.cleared++; rec.best = Math.max(rec.best || 0, res.rating); if (B.diffI === 2) rec.crown = 1; rec.score = Math.max(rec.score || 0, res.score); save.maps[i] = rec; }
      const f1 = front(); let newTower = null;
      if (f1 > f0) for (const k of TORDER) if (TW[k].unlock > f0 && TW[k].unlock <= f1) newTower = k;
      const ending = res.win && i === MAPS.length - 1 && !save.ended;
      if (ending) save.ended = true;
      writeSave(save);
      G.res = Object.assign({ gained: glimmers(save) - before, newTower, ending, idx: i, t: 0 }, res);
      B.noHud = true; G.mode = 'result'; G.lock = 1.2; G.wsel = Math.min(res.win ? Math.max(i + 1, 0) : i, MAPS.length - 1);
      if (res.win) sound('extra');
    }
    if (AG.demo) {
      const i = SHOW[Math.floor(Math.random() * SHOW.length)], B = G.battle = makeBattle(i, 1, { avail: unlockedTowers(i) });
      G.mode = 'battle';
      const w0 = Math.min(B.waves.length - 3, 3 + Math.floor(Math.random() * 2)); B.wave = w0; B.dew = 620 + i * 26;
      for (let n = 0; n < 40; n++) { const a = B.decide(); if (!a) break; if (a.up) B.grow(a.plot.tower); else B.plant(a.plot, a.id); const t = a.plot.tower; t.grow = 1; }
      B.dew = 90; B.nextT = 1.2; B.phase = 'run';
      for (let n = 0; n < 5; n++) B.motes.push({ kind: 5, x: 300 + Math.random() * 1300, y: 300 + Math.random() * 500, sy: 0, v: 6, t: 0, z: 0, vz: 0, pop: 0, ph: Math.random() * 6 });
    }
    const MENU_N = 5;
    function menuLabel(i) {
      const f = front();
      if (i === 0) return f >= MAPS.length ? ['Continue', 'Walk the grove again'] : ['Continue', String(f + 1).padStart(2, '0') + '  ' + MAPS[f].name + '  \u00b7  ' + REG[MAPS[f].region].name];
      if (i === 1) return ['Grove map', 'Choose any map you have reached'];
      if (i === 2) { const n = glimmers(save) - spent(save); return ['Lore tree', n ? n + ' glimmer' + (n === 1 ? '' : 's') + ' to spend' : 'Lasting gifts for the warden']; }
      if (i === 3) return ['Difficulty', DIFFS[save.diff].name + '  \u00b7  ' + DIFFS[save.diff].note];
      return ['End session', 'Bank the score and return to the arcade'];
    }
    function canBuy(t) { if (save.tree[t.id]) return false; if (t.row > 0) { const prev = TREE.find(q => q.col === t.col && q.row === t.row - 1); if (!save.tree[prev.id]) return false; } return glimmers(save) - spent(save) >= t.cost; }

    function update(dt, ctl) {
      G.t += dt; if (G.lock > 0) G.lock -= dt; if (G.noteT > 0) G.noteT -= dt;
      const B = G.battle;
      if (AG.demo) { B.update(dt, ctl); G.demoT += dt; if (B.done || G.demoT > 170) G.over = true; return; }
      const want = G.mode === 'battle' ? (B.bossAlive && !B.bossAlive.dead ? 'grove-boss' : ID) : G.mode === 'result' ? AG.audio.music.id : 'grove-map';
      if (want && AG.audio.music.id !== want) AG.audio.music.play(want);
      if (G.mode === 'battle') {
        B.update(dt, ctl);
        if (B.quit) { const q = B.quit, i = B.idx; G.score += Math.round(B.score * 0.5); if (q === 'restart') startMap(i); else { G.mode = 'world'; G.wsel = i; G.lock = 0.2; G.battle = null; } }
        else if (B.done) finish();
        return;
      }
      const nv = nav(ctl, dt), ok = G.lock <= 0;
      if (G.mode === 'menu') {
        if (nv.y) { G.sel = (G.sel + nv.y + MENU_N) % MENU_N; sound('move'); }
        if (G.sel === 3 && nv.x) { save.diff = (save.diff + nv.x + 3) % 3; writeSave(save); sound('move'); }
        if (ok && ctl.hit.a) {
          sound('select');
          if (G.sel === 0) { if (front() >= MAPS.length) { G.mode = 'world'; G.lock = 0.2; } else startMap(front()); }
          else if (G.sel === 1) { G.mode = 'world'; G.lock = 0.2; }
          else if (G.sel === 2) { G.mode = 'tree'; G.back = 'menu'; G.lock = 0.2; }
          else if (G.sel === 3) { save.diff = (save.diff + 1) % 3; writeSave(save); }
          else G.over = true;
        }
      } else if (G.mode === 'world') {
        const f = front();
        if (nv.x) { const s = clamp(G.wsel + (MAPS[G.wsel].region === 1 ? -nv.x : nv.x), 0, MAPS.length - 1); if (s !== G.wsel) { G.wsel = s; sound('move'); } }
        if (nv.y) { const k = G.wsel % PER_REGION, rg = MAPS[G.wsel].region, nr = rg - nv.y; if (nr >= 0 && nr < 3) { G.wsel = nr * PER_REGION + (PER_REGION - 1 - k); sound('move'); } }
        if (!ok) return;
        if (ctl.hit.a) { if (G.wsel <= f) { sound('select'); startMap(G.wsel); } else { G.note = 'Win ' + MAPS[f].name + ' first'; G.noteT = 2; sound('back'); } }
        else if (ctl.hit.b) { G.mode = 'menu'; G.lock = 0.2; sound('back'); }
        else if (ctl.hit.y) { G.mode = 'tree'; G.back = 'world'; G.lock = 0.2; sound('select'); }
        else if (ctl.hit.x) { save.diff = (save.diff + 1) % 3; writeSave(save); sound('move'); }
      } else if (G.mode === 'tree') {
        if (nv.x) { const col = clamp(Math.floor(G.tsel / 5) + nv.x, 0, 2); G.tsel = col * 5 + G.tsel % 5; sound('move'); }
        if (nv.y) { const row = clamp(G.tsel % 5 + nv.y, 0, 4); G.tsel = Math.floor(G.tsel / 5) * 5 + row; sound('move'); }
        if (!ok) return;
        const t = TREE[G.tsel];
        if (ctl.hit.a) {
          if (save.tree[t.id]) { G.note = 'Already learned'; G.noteT = 1.6; sound('back'); }
          else if (canBuy(t)) { save.tree[t.id] = 1; writeSave(save); sound('power'); AG.input.rumble(0.3, 0.4, 120); }
          else { G.note = glimmers(save) - spent(save) < t.cost ? 'Not enough glimmers: earn leaves on the maps' : 'Learn the gift above it first'; G.noteT = 2.2; sound('back'); }
        } else if (ctl.hit.x) { if (spent(save)) { save.tree = {}; writeSave(save); G.note = 'All glimmers returned'; G.noteT = 2; sound('back'); } }
        else if (ctl.hit.b) { G.mode = G.back || 'menu'; G.lock = 0.2; sound('back'); }
      } else if (G.mode === 'result') {
        B.update(dt, ctl); G.res.t += dt;
        if (!ok) return;
        if (ctl.hit.a) { sound('select'); if (G.res.ending) { G.mode = 'ending'; G.endT = 0; G.lock = 3; AG.audio.speak('grove-end'); } else { G.mode = 'world'; G.lock = 0.25; G.battle = null; } }
        else if (ctl.hit.x) { sound('select'); startMap(G.res.idx); }
      } else if (G.mode === 'ending') {
        G.endT += dt;
        if (ok && (ctl.hit.a || ctl.hit.b)) { G.mode = 'world'; G.lock = 0.3; G.battle = null; sound('select'); }
      }
    }

    /* ---- screens ---- */
    function drawMenu(c) {
      c.drawImage(menuArt(), 0, 0);
      const t = G.t, fl = 1 + Math.sin(t * 11) * 0.03;
      gfx.glow(c, 1400, 760, 240 + Math.sin(t * 2) * 16, '#ffe9a8', 0.4); gfx.glow(c, 1563, 892, 80 * fl, '#ffcf70', 0.6);
      for (let i = 0; i < 26; i++) { const ph = t * (0.4 + (i % 5) * 0.08) + i * 1.7, x = (i * 173 + t * 30 * (1 + (i % 3) * 0.4)) % (W + 80) - 40, y = (i * 97 + t * 26) % (H + 60) - 30; c.save(); c.translate(x, y); c.rotate(ph); c.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(ph * 1.6))); c.globalAlpha = 0.8; c.beginPath(); c.moveTo(-8, 0); c.quadraticCurveTo(0, -6, 9, 0); c.quadraticCurveTo(0, 6, -8, 0); c.fillStyle = REG[0].leaf[i % 3]; c.fill(); c.restore(); }
      gfx.text(c, 'GROVE', 120, 196, 112, '#fff4dc', 'left', 'display'); gfx.text(c, 'WARDENS', 120, 304, 112, '#ffd98a', 'left', 'display');
      gfx.text(c, 'Plant the grove. Carry the light. Keep the Heartseed.', 126, 384, 27, 'rgba(255,244,220,0.8)', 'left', 'ui', 500);
      for (let i = 0; i < MENU_N; i++) {
        const y = 490 + i * 94, on = i === G.sel, lb = menuLabel(i);
        if (on) { rr(c, 104, y - 40, 720, 82, 16); c.fillStyle = 'rgba(255,217,138,0.14)'; c.fill(); c.strokeStyle = 'rgba(255,217,138,0.85)'; c.lineWidth = 2.5; c.stroke(); c.fillStyle = '#ffd98a'; rr(c, 104, y - 40, 7, 82, 3); c.fill(); }
        gfx.text(c, lb[0], 140, y - 10, 34, on ? '#fff4dc' : 'rgba(255,244,220,0.62)', 'left', 'ui', 700);
        gfx.text(c, lb[1], 140, y + 22, 21, on ? 'rgba(255,217,138,0.95)' : 'rgba(255,244,220,0.42)', 'left', 'ui', 500);
        if (i === 3 && on) gfx.text(c, '\u25c0  \u25b6', 790, y - 8, 22, '#ffd98a', 'right', 'ui', 700);
      }
      const gl = glimmers(save), done = MAPS.filter((m, i) => mapRec(save, i).best).length;
      starIcon(c, 132, 990, 1.2); gfx.text(c, gl + ' of ' + MAPS.length * 4 + ' glimmers  \u00b7  ' + done + ' of ' + MAPS.length + ' maps held' + (G.score ? '  \u00b7  session ' + AG.u.fmt(G.score) : ''), 156, 991, 22, 'rgba(255,244,220,0.7)', 'left', 'ui', 500);
      hints(c, 120, 1036, [['LS', 'Choose'], ['A', 'Select']]);
    }
    function drawWorld(c) {
      c.drawImage(worldArt(), 0, 0);
      const t = G.t, f = front(), sel = G.wsel, def = MAPS[sel], R = REG[def.region], rec = mapRec(save, sel);
      const g = c.createLinearGradient(1180, 0, 1400, 0); g.addColorStop(0, 'rgba(8,10,18,0)'); g.addColorStop(1, 'rgba(8,10,18,0.55)'); c.fillStyle = g; c.fillRect(1180, 0, W - 1180, H);
      for (let b = 0; b < 3; b++) { const y = [776, 486, 196][b]; c.font = '800 25px ' + gfx.FONT_DISPLAY; let lw = c.measureText(REG[b].name.toUpperCase()).width; c.font = '500 19px ' + gfx.FONT_UI; lw = Math.max(lw, c.measureText(REG[b].tag).width + 4) + 48; rr(c, 22, y - 30, lw, 82, 16); c.fillStyle = 'rgba(10,14,22,0.5)'; c.fill(); gfx.text(c, REG[b].name.toUpperCase(), 44, y, 25, rgba(REG[b].ui, f >= b * PER_REGION ? 0.95 : 0.45), 'left', 'display'); gfx.text(c, REG[b].tag, 46, y + 30, 19, 'rgba(255,255,255,' + (f >= b * PER_REGION ? 0.7 : 0.35) + ')', 'left', 'ui', 500); }
      NODE.forEach((n, i) => {
        const open = i <= f, rc = mapRec(save, i), fin = MAPS[i].finale, r = fin ? 34 : 27, on = i === sel, RR = REG[MAPS[i].region];
        if (i === f) gfx.glow(c, n.x, n.y, 80 + Math.sin(t * 3) * 10, '#ffe9a8', 0.55);
        shadowBlobLive(c, n.x + 4, n.y + 8, r * 1.3, r * 0.6);
        E(c, n.x, n.y, r, r * 0.82); c.fillStyle = open ? (rc.best ? RR.ui : '#f0e4cc') : 'rgba(40,46,56,0.92)'; c.fill(); c.lineWidth = 3.4; c.strokeStyle = 'rgba(20,16,22,0.9)'; c.stroke();
        if (fin) { c.strokeStyle = open ? '#ff9a8a' : 'rgba(255,154,138,0.35)'; c.lineWidth = 2.6; c.beginPath(); c.ellipse(n.x, n.y, r + 7, (r + 7) * 0.82, 0, 0, TAU); c.stroke(); }
        gfx.text(c, String(i + 1), n.x, n.y + 1, fin ? 25 : 21, open ? '#1c1a22' : 'rgba(255,255,255,0.35)', 'center', 'ui', 700);
        if (rc.best) leaves(c, n.x - (rc.crown ? 14 : 0), n.y + r + 13, rc.best, 0.5, rc.crown);
        if (on) { const pu = 1 + Math.sin(t * 5) * 0.06; c.strokeStyle = '#fff4dc'; c.lineWidth = 3.4; c.beginPath(); c.ellipse(n.x, n.y, (r + 14) * pu, (r + 14) * 0.82 * pu, 0, 0, TAU); c.stroke(); }
      });
      const sn = NODE[sel], ws = wardenSprites(); gfx.glow(c, sn.x + 34, sn.y - 84, 46, '#ffcf70', 0.6); put(c, ws.ir[(t * 2 & 3)], sn.x, sn.y - 22, 1.15);
      // the card
      panel(c, 1340, 24, 552, 1032, 0.88, 22);
      gfx.text(c, R.name.toUpperCase(), 1372, 62, 20, rgba(R.ui, 0.95), 'left', 'ui', 700);
      gfx.text(c, String(sel + 1).padStart(2, '0'), 1860, 64, 30, 'rgba(255,244,220,0.35)', 'right', 'display');
      gfx.text(c, def.name.toUpperCase(), 1372, 106, def.name.length > 15 ? 30 : 36, '#fff4dc', 'left', 'display');
      c.save(); rr(c, 1366, 140, 500, 282, 14); c.clip(); c.drawImage(miniMap(sel), 1366, 140); c.restore(); rr(c, 1366, 140, 500, 282, 14); c.strokeStyle = 'rgba(255,232,180,0.3)'; c.lineWidth = 2; c.stroke();
      if (sel > f) { rr(c, 1366, 140, 500, 282, 14); c.fillStyle = 'rgba(8,10,16,0.72)'; c.fill(); gfx.text(c, 'NOT YET REACHED', 1616, 281, 26, 'rgba(255,244,220,0.8)', 'center', 'ui', 700); }
      else if (def.finale) { rr(c, 1380, 154, 110, 34, 10); c.fillStyle = 'rgba(140,30,30,0.9)'; c.fill(); gfx.text(c, 'FINALE', 1435, 172, 19, '#ffd8d0', 'center', 'ui', 700); }
      let y = 452 + wrapText(c, def.tip, 1372, 452, 490, 28, 22, 'rgba(255,244,220,0.9)', 'left', 500) * 28 + 16;
      const waves = parseWaves(def), kinds = []; for (const w of waves) for (const q of w) if (kinds.indexOf(q.kind) < 0) kinds.push(q.kind);
      gfx.text(c, waves.length + ' WAVES  \u00b7  ' + def.plots + ' PLOTS  \u00b7  ' + def.p.length + (def.p.length > 1 ? ' LANES' : ' LANE'), 1372, y, 19, rgba(R.ui, 0.9), 'left', 'ui', 700); y += 46;
      kinds.slice(0, 9).forEach((k, i) => { const s = crSprite(k), fr = s.r[2], sc = Math.min(0.8, 50 / Math.max(fr.w, fr.h) * 1.2), x = 1400 + i * 55; E(c, x, y + 4, 25, 25); c.fillStyle = 'rgba(255,255,255,0.07)'; c.fill(); put(c, fr, x, y + 4 + (s.fly ? 0 : s.up * sc * 0.45), sc); });
      y += 62;
      const av = unlockedTowers(Math.max(f, sel));
      gfx.text(c, 'YOUR TOWERS', 1372, y, 19, rgba(R.ui, 0.9), 'left', 'ui', 700); y += 50;
      av.forEach((k, i) => { const x = 1400 + i * 60, nw = TW[k].unlock === sel && sel > 0 && !rec.best; E(c, x, y, 27, 27); c.fillStyle = nw ? 'rgba(255,217,138,0.24)' : 'rgba(255,255,255,0.07)'; c.fill(); if (nw) { c.strokeStyle = '#ffd98a'; c.lineWidth = 2; c.stroke(); } put(c, twSprite(k, 0).icon, x, y + 22, 0.52); });
      y += 44;
      const nw = TORDER.find(k => TW[k].unlock === sel && sel > 0);
      if (nw && sel <= f) { gfx.text(c, 'New here: ' + TW[nw].name + '. ' + TW[nw].role + '.', 1372, y, 20, '#ffd98a', 'left', 'ui', 500); y += 34; }
      y = Math.max(y + 10, 792);
      c.fillStyle = 'rgba(255,232,180,0.16)'; c.fillRect(1372, y - 22, 488, 2);
      gfx.text(c, 'BEST', 1372, y + 14, 19, rgba(R.ui, 0.9), 'left', 'ui', 700); leaves(c, 1500, y + 16, rec.best || 0, 0.8, rec.crown);
      gfx.text(c, rec.score ? AG.u.fmt(rec.score) : '\u2014', 1860, y + 15, 26, '#fff4dc', 'right', 'ui', 700);
      gfx.text(c, 'DIFFICULTY', 1372, y + 66, 19, rgba(R.ui, 0.9), 'left', 'ui', 700);
      gfx.text(c, DIFFS[save.diff].name, 1860, y + 66, 26, save.diff === 2 ? '#ff9a8a' : '#fff4dc', 'right', 'ui', 700);
      gfx.text(c, DIFFS[save.diff].note, 1372, y + 98, 18, 'rgba(255,244,220,0.6)', 'left', 'ui', 500);
      hints(c, 1372, 968, [['A', sel <= f ? 'Enter' : 'Locked'], ['X', 'Difficulty']]);
      hints(c, 1372, 1018, [['Y', 'Lore tree (' + (glimmers(save) - spent(save)) + ')'], ['B', 'Back']]);
      if (G.noteT > 0) { c.globalAlpha = clamp(G.noteT * 2, 0, 1); panel(c, 420, 990, 520, 56, 0.86, 14); gfx.text(c, G.note, 680, 1019, 24, '#ffe0a8', 'center', 'ui', 700); c.globalAlpha = 1; }
    }
    function drawTree(c) {
      c.drawImage(menuArt(), 0, 0); c.fillStyle = 'rgba(8,10,18,0.72)'; c.fillRect(0, 0, W, H);
      const t = G.t, have = glimmers(save) - spent(save);
      gfx.text(c, 'LORE TREE', 120, 92, 56, '#fff4dc', 'left', 'display');
      gfx.text(c, 'Every leaf you earn on a map is a glimmer. Spend them on gifts that last. They can be taken back at any time.', 124, 150, 23, 'rgba(255,244,220,0.7)', 'left', 'ui', 500);
      panel(c, 1500, 52, 300, 84, 0.8); starIcon(c, 1546, 94, 1.9); gfx.text(c, String(have), 1582, 92, 44, '#bfe9ff', 'left', 'display'); gfx.text(c, 'of ' + glimmers(save) + ' free', 1660, 98, 20, 'rgba(255,244,220,0.6)', 'left', 'ui', 500);
      for (let col = 0; col < 3; col++) {
        const x = 120 + col * 572;
        gfx.text(c, TREE_COLS[col].toUpperCase(), x + 4, 214, 24, ['#ffd98a', '#b8e89a', '#ffb0c0'][col], 'left', 'ui', 700);
        c.strokeStyle = 'rgba(255,232,180,0.2)'; c.lineWidth = 3; c.beginPath(); c.moveTo(x + 46, 290); c.lineTo(x + 46, 290 + 4 * 138); c.stroke();
      }
      TREE.forEach((n, i) => {
        const x = 120 + n.col * 572, y = 246 + n.row * 138, on = i === G.tsel, own = !!save.tree[n.id], can = canBuy(n), col = ['#ffd98a', '#b8e89a', '#ffb0c0'][n.col];
        rr(c, x, y, 536, 118, 16); c.fillStyle = own ? rgba(col, 0.16) : 'rgba(14,18,20,0.82)'; c.fill(); c.lineWidth = on ? 3.4 : 2; c.strokeStyle = on ? '#fff4dc' : own ? rgba(col, 0.7) : 'rgba(255,232,180,0.16)'; c.stroke();
        E(c, x + 46, y + 59, 27, 27); c.fillStyle = own ? col : 'rgba(30,36,40,1)'; c.fill(); c.lineWidth = 2.4; c.strokeStyle = own || can ? col : 'rgba(255,255,255,0.2)'; c.stroke();
        if (own) { c.strokeStyle = '#1c1a22'; c.lineWidth = 4; c.beginPath(); c.moveTo(x + 35, y + 60); c.lineTo(x + 43, y + 69); c.lineTo(x + 58, y + 50); c.stroke(); }
        else { starIcon(c, x + 38, y + 59, 0.85, can ? '#bfe9ff' : 'rgba(190,220,255,0.3)'); gfx.text(c, String(n.cost), x + 56, y + 60, 22, can ? '#bfe9ff' : 'rgba(190,220,255,0.4)', 'center', 'ui', 700); }
        gfx.text(c, n.name, x + 92, y + 36, 27, own || can || on ? '#fff4dc' : 'rgba(255,244,220,0.5)', 'left', 'ui', 700);
        wrapText(c, n.text, x + 92, y + 68, 424, 25, 20, own || can || on ? 'rgba(255,244,220,0.8)' : 'rgba(255,244,220,0.4)', 'left', 500);
        if (on) { const pu = 0.5 + Math.sin(t * 5) * 0.3; rr(c, x - 5, y - 5, 546, 128, 20); c.strokeStyle = 'rgba(255,244,220,' + pu * 0.5 + ')'; c.lineWidth = 2; c.stroke(); }
      });
      hints(c, 120, 1000, [['LS', 'Move'], ['A', 'Learn'], ['X', 'Take all back'], ['B', 'Back']]);
      if (G.noteT > 0) { c.globalAlpha = clamp(G.noteT * 2, 0, 1); c.font = '700 24px ' + gfx.FONT_UI; const w = c.measureText(G.note).width + 60; panel(c, 1800 - w, 972, w, 56, 0.9, 14); gfx.text(c, G.note, 1800 - w / 2, 1001, 24, '#ffe0a8', 'center', 'ui', 700); c.globalAlpha = 1; }
    }
    function drawResult(c) {
      const r = G.res, t = r.t, a = clamp(t * 2.4, 0, 1), def = MAPS[r.idx], R = REG[def.region];
      c.fillStyle = 'rgba(8,10,18,' + 0.62 * a + ')'; c.fillRect(0, 0, W, H);
      const hgt = 684 + (r.newTower ? 152 : 0), y0 = (H - hgt) / 2 + (1 - smooth(a)) * 40;
      c.globalAlpha = a; panel(c, 560, y0, 800, hgt, 0.93, 26);
      gfx.text(c, R.name.toUpperCase() + '  \u00b7  ' + DIFFS[G.battle.diffI].name.toUpperCase(), 960, y0 + 52, 20, rgba(R.ui, 0.9), 'center', 'ui', 700);
      gfx.text(c, r.win ? 'THE GROVE HOLDS' : 'THE HEARTSEED FALLS', 960, y0 + 108, 46, r.win ? '#ffe6a8' : '#ff9a9a', 'center', 'display');
      gfx.text(c, def.name, 960, y0 + 160, 28, 'rgba(255,244,220,0.8)', 'center', 'ui', 500);
      leaves(c, 960 - (G.battle.diffI === 2 && r.win ? 20 : 0), y0 + 246, r.rating, 1.9, G.battle.diffI === 2 && r.win, t - 0.5);
      gfx.text(c, !r.win ? 'Nothing earned this time. Plant earlier, kindle more, try again.' : r.rating === 3 ? 'Flawless: nothing reached the Heartseed.' : r.rating === 2 ? 'A firm defence. Let nothing through for the third leaf.' : 'Held, barely. Lose fewer petals for more leaves.', 960, y0 + 322, 22, 'rgba(255,244,220,0.75)', 'center', 'ui', 500);
      const rows = [['Petals left', r.lives + ' of ' + G.battle.livesMax], ['Creatures felled', String(r.kills)], ['Dew from early calls', String(r.early)], ['Growths nurtured  \u00b7  finds shaken loose', (r.grownFree || 0) + '  \u00b7  ' + (r.found || 0)], ['Score', AG.u.fmt(r.score)]];
      rows.forEach((q, i) => { const y = y0 + 380 + i * 44; gfx.text(c, q[0], 640, y, 24, 'rgba(255,244,220,0.7)', 'left', 'ui', 500); gfx.text(c, q[1], 1280, y, 26, i === rows.length - 1 ? '#ffd98a' : '#fff4dc', 'right', 'ui', 700); c.fillStyle = 'rgba(255,232,180,0.1)'; c.fillRect(640, y + 21, 640, 1.5); });
      let y = y0 + 610;
      if (r.gained) { starIcon(c, 870, y, 1.3); gfx.text(c, '+' + r.gained + ' glimmer' + (r.gained === 1 ? '' : 's') + ' for the lore tree', 894, y + 1, 24, '#bfe9ff', 'left', 'ui', 700); }
      else if (r.win) gfx.text(c, 'No new glimmers: you have matched your best here.', 960, y + 1, 21, 'rgba(255,244,220,0.55)', 'center', 'ui', 500);
      if (r.newTower) { y += 46; rr(c, 610, y, 700, 96, 16); c.fillStyle = 'rgba(255,217,138,0.12)'; c.fill(); c.strokeStyle = 'rgba(255,217,138,0.6)'; c.lineWidth = 2; c.stroke(); put(c, twSprite(r.newTower, 0).icon, 670, y + 86, 0.92); gfx.text(c, 'NEW TOWER  \u00b7  ' + TW[r.newTower].name.toUpperCase(), 730, y + 34, 24, '#ffd98a', 'left', 'ui', 700); gfx.text(c, TW[r.newTower].role, 730, y + 66, 21, 'rgba(255,244,220,0.8)', 'left', 'ui', 500); y += 64; }
      if (G.lock <= 0) hints(c, 960, y0 + hgt - 44, [['A', r.ending ? 'Dawn' : 'Grove map'], ['X', r.win ? 'Play again' : 'Try again']], 'center');
      c.globalAlpha = 1;
    }
    function drawEnding(c) {
      const t = G.endT, a = clamp(t / 3, 0, 1);
      c.drawImage(menuArt(), 0, 0);
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,214,150,' + 0.5 * a + ')'); g.addColorStop(0.6, 'rgba(255,170,120,' + 0.26 * a + ')'); g.addColorStop(1, 'rgba(20,16,30,0.3)');
      c.globalCompositeOperation = 'screen'; c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over';
      const grow = smooth(clamp((t - 1) / 6, 0, 1)), tv = treeSprites('vale')[1];
      gfx.glow(c, 1400, 700, 300 + grow * 400, '#ffe9a8', 0.5 + grow * 0.3);
      for (let i = 0; i < 12; i++) { const an = i / 12 * TAU + t * 0.08; c.save(); c.translate(1400, 640); c.rotate(an); c.globalAlpha = 0.1 * grow; c.fillStyle = '#fff2c8'; c.beginPath(); c.moveTo(0, 0); c.lineTo(1300, -60); c.lineTo(1300, 60); c.closePath(); c.fill(); c.restore(); }
      c.globalAlpha = grow; put(c, tv, 1400, 850, 1.2 + grow * 2.6); c.globalAlpha = 1;
      put(c, heartSprite('vale'), 1400, 850, 1.9 * (1 - grow * 0.4));
      for (let i = 0; i < 40; i++) { const ph = t * (0.3 + (i % 7) * 0.05) + i * 2.1, x = 1400 + Math.cos(ph) * (120 + i * 16) * grow, y = 620 + Math.sin(ph * 1.3) * (90 + i * 7) - grow * 60; gfx.glow(c, x, y, 10 + (i % 4) * 4, i % 3 ? '#ffe9a8' : '#b8ffb0', 0.7 * grow); }
      c.fillStyle = 'rgba(8,10,18,0.5)'; c.fillRect(0, 0, 900, H);
      const g2 = c.createLinearGradient(900, 0, 1200, 0); g2.addColorStop(0, 'rgba(8,10,18,0.5)'); g2.addColorStop(1, 'rgba(8,10,18,0)'); c.fillStyle = g2; c.fillRect(900, 0, 300, H);
      gfx.text(c, 'THE GROVE', 120, 170, 84, '#ffe6a8', 'left', 'display'); gfx.text(c, 'WAKES', 120, 262, 84, '#ffe6a8', 'left', 'display');
      const words = LINES['grove-end'].split('. ').map((s, i, arr) => i < arr.length - 1 ? s + '.' : s);
      words.forEach((s, i) => { c.globalAlpha = clamp((t - 1.2 - i * 2.2) / 1.2, 0, 1); wrapText(c, s, 126, 340 + i * 84, 720, 36, 28, '#fff4dc', 'left', 500); });
      c.globalAlpha = clamp((t - 13) / 2, 0, 1);
      gfx.text(c, 'The grove is whole. ' + glimmers(save) + ' of ' + MAPS.length * 4 + ' glimmers gathered.', 126, 800, 26, '#ffd98a', 'left', 'ui', 700);
      gfx.text(c, 'Elder difficulty and every third leaf are still out there.', 126, 840, 22, 'rgba(255,244,220,0.7)', 'left', 'ui', 500);
      c.globalAlpha = 1;
      if (G.lock <= 0) hints(c, 126, 960, [['A', 'Return to the grove']]);
    }
    function draw(c) {
      c.lineCap = 'round'; c.lineJoin = 'round';
      if (G.mode === 'battle') G.battle.draw(c);
      else if (G.mode === 'result') { G.battle.draw(c); drawResult(c); }
      else if (G.mode === 'menu') drawMenu(c);
      else if (G.mode === 'world') drawWorld(c);
      else if (G.mode === 'tree') drawTree(c);
      else drawEnding(c);
    }
    function ai(ctl, dt) { if (G.battle && G.mode === 'battle') G.battle.ai(ctl, dt); }
    G.debug = {
      MAPS, TW, CR, TREE, REG, save, startMap, finish, makeBattle, buildMap, unlockedTowers, frontier: front, crSprite, twSprite, wardenSprites,
      go(mode) { G.mode = mode; G.lock = 0; }, win(i, rating, crown) { save.maps[i] = { best: rating || 3, crown: crown ? 1 : 0, score: 1000 }; }
    };
    return {
      update, draw, ai, state: G,
      get over() { return G.over; },
      get score() { return G.score; },
      summary() { const d = MAPS.filter((m, i) => mapRec(save, i).best).length; return (G.cleared ? G.cleared + ' map' + (G.cleared === 1 ? '' : 's') + ' held this session' : 'No map held this session') + ' \u00b7 ' + d + ' of ' + MAPS.length + ' in all \u00b7 ' + glimmers(save) + ' glimmers'; }
    };
  }
  /* a soft shadow that can be drawn every frame (no gradient is built) */
  function shadowBlobLive(c, x, y, rx, ry) { const s = misc().soft.dark; c.globalAlpha = 0.6; c.drawImage(s.c, x - rx, y - ry, rx * 2, ry * 2); c.globalAlpha = 1; }

  AG.games.push({
    id: ID, title: 'Grove Wardens', music: ID, tracks: ['grove-map', 'grove-boss'], volume: 5, bloom: 0.14,
    voices: ['grove-r1', 'grove-r2', 'grove-r3', 'grove-end'],
    genre: 'Tower defence on foot',
    tagline: 'Walk a lantern-bearing warden through eighteen painted maps. Plant living towers, carry them where they are needed, gather the dew the Gloam leaves behind and keep the Heartseed alive.',
    accent: '#ffd98a', accent2: '#8fe6c8',
    controls: [['Walk', 'stick'], ['Plant / tend / shake a tree', 'A'], ['Sell (hold)', 'X'], ['Call next wave', 'Y'], ['Flare', 'LB'], ['Snare', 'RB'], ['Dash / back', 'B'], ['Faster', 'RT2']],
    tips: 'Towers inside your lantern ring work faster and cannot be put to sleep. Between waves, stay on a planted ring to nurture it into a free growth, or call the next wave early for dew. A tree that glints is hiding something: shake it.',
    create
  });
})();
