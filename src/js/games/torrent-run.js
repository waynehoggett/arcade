'use strict';
/* Torrent Run: a river-run shooter. Thread the canyon at speed, shoot what blocks the water,
   and fly over fuel pontoons to top up. Each sector ends at a floodgate you have to break.
   Supply skiffs (and the odd raider or shore gun) spill power capsules that drift on the current. */
(function () {
  const { clamp, rand, randi, pick, chance, TAU, damp, lerp, smooth } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;

  const C = {
    jet: '#7dfcff', shot: '#f4ffff', bank: '#ff4fa0', land0: '#170a2c', land1: '#0a0419', water0: '#04102c', water1: '#082454',
    flow: '#3fb8ff', fuel: '#c8ff3d', barge: '#ffb347', rotor: '#ff6ad5', jetE: '#ff4d4d', turret: '#b78bff', gate: '#ffe066', pine: '#2fe0b0',
    skiff: '#fff3b0'
  };
  const SEG = 260, PER = 80;              // river control points every SEG pixels; PER segments per sector
  const SLOPE = 235;                      // the most a bank may move sideways per segment, so every bend can be flown
  const CP = 20 * SEG;                    // a checkpoint line every twenty segments; floodgates sit on every fourth
  const PY = 850;                         // the jet's fixed height on screen
  const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  /* power capsules. Three run on a timer (the gun pattern, the rate of fire, the fuel burn); two are held until used
     (the deflector takes one hit, surge charges are spent with the secondary button). */
  const POWERS = {
    twin: { name: 'TWIN LANCE', sub: 'Two shots abreast', color: '#6fe9ff', time: 14 },
    fan: { name: 'FAN BURST', sub: 'Three shots in a fan', color: '#ff9a4d', time: 12 },
    rapid: { name: 'OVERDRIVE', sub: 'Guns cycle twice as fast', color: '#ffe45c', time: 10 },
    lean: { name: 'LEAN BURN', sub: 'Fuel lasts twice as long', color: '#5dffa8', time: 16 },
    shield: { name: 'DEFLECTOR', sub: 'Takes one hit for you', color: '#a596ff', time: 0 },
    surge: { name: 'SURGE CHARGE', sub: 'Clears the river ahead', color: '#ff6ad5', time: 0 }
  };
  const TYPES = ['twin', 'rapid', 'lean', 'shield', 'fan', 'surge'];
  const WEIGHT = [0, 0, 0, 0, 0, 0];
  const DASH = [13, 11], CPDASH = [26, 22], NODASH = [];
  const MAX_SURGE = 2;

  /* a capsule's glyph, drawn in a 32 pixel box around the origin */
  function icon(c, type, col) {
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 4; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    if (type === 'twin') {
      c.moveTo(-8, 13); c.lineTo(-8, -12); c.moveTo(-13, -6); c.lineTo(-8, -13); c.lineTo(-3, -6);
      c.moveTo(8, 13); c.lineTo(8, -12); c.moveTo(3, -6); c.lineTo(8, -13); c.lineTo(13, -6); c.stroke();
    } else if (type === 'fan') {
      c.moveTo(0, 3); c.lineTo(0, -14); c.moveTo(-6, 5); c.lineTo(-14, -8); c.moveTo(6, 5); c.lineTo(14, -8); c.stroke();
      c.beginPath(); c.arc(0, 12, 4, 0, TAU); c.fill();
    }
    else if (type === 'rapid') { c.moveTo(-11, -1); c.lineTo(0, -12); c.lineTo(11, -1); c.moveTo(-11, 12); c.lineTo(0, 1); c.lineTo(11, 12); c.stroke(); }
    else if (type === 'lean') {
      c.moveTo(0, -15); c.bezierCurveTo(4, -6, 11, -1, 11, 5); c.arc(0, 5, 11, 0, Math.PI); c.bezierCurveTo(-11, -1, -4, -6, 0, -15); c.closePath(); c.stroke();
      c.beginPath(); c.arc(0, 6, 4, 0, TAU); c.fill();
    } else if (type === 'shield') {
      c.moveTo(0, -14); c.lineTo(12, -9); c.lineTo(12, 1); c.quadraticCurveTo(11, 10, 0, 15); c.quadraticCurveTo(-11, 10, -12, 1); c.lineTo(-12, -9); c.closePath(); c.stroke();
    } else {
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, r0 = 8, r1 = i % 2 ? 12 : 16; c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); }
      c.stroke(); c.beginPath(); c.arc(0, 0, 4, 0, TAU); c.fill();
    }
  }
  function hexPath(c, r) {
    c.beginPath();
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; if (i) c.lineTo(Math.cos(a) * r, Math.sin(a) * r); else c.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    c.closePath();
  }

  function create() {
    const parts = new AG.Particles(800), pops = new AG.Popups(), banner = new AG.Banner();
    const g = {
      score: 0, over: false, lives: 3, time: 0, phase: 'play', phaseT: 0,
      dist: 0, speed: 560, checkpoint: 0, sector: 1, best: 0,
      cx: [], hw: [], isles: [], ents: [], gates: [], shots: [], orbs: [], caps: [], sinceFuel: 2, made: -1, lastIsle: -9,
      sinceCap: 22, capGap: 32, lastCap: '', dropCool: 0, surgeCool: 0, pickFx: 0, pickCol: '#fff', stats: {},
      call: { t: 9, name: '', sub: '', color: '#fff' },
      fuelTick: 0, alarmT: 0, nextLife: 6000, distScore: 0,
      p: { x: W / 2, vx: 0, alive: true, respawn: 0, inv: 2, cool: 0, fuel: 1, refuel: false, gun: '', gunT: 0, rapid: 0, lean: 0, shield: false, shieldFx: 0, surge: 0 }
    };
    const p = g.p;
    const rows = [];                         // river edges sampled down the screen, reused every frame
    for (let y = -80; y <= H + 80; y += 26) rows.push({ y, l: 0, r: 0 });
    const isleW = new Float32Array(21);
    const CH = { c: 0, h: 0 };

    /* ---- the river: built one segment at a time, a random walk that narrows with each sector ---- */
    function ensure(i) {
      while (g.made < i) {
        const k = ++g.made, n = Math.floor(k / PER), m = k % PER;
        let cx, hw;
        if (k < 4 || m >= PER - 2 || m <= 1) { cx = W / 2; hw = k < 4 ? 400 : 240; }       // straight neck at the start and at gates
        else {
          const prev = g.cx[k - 1];
          cx = clamp(prev + rand(-210, 210), 540, W - 540);
          hw = rand(Math.max(175, 260 - n * 12), 440);
          if (m === PER - 3 || m === 2) { cx = lerp(cx, W / 2, 0.6); hw = 300; }
          // keep each bank within reach of the last one
          const pl = prev - g.hw[k - 1], pr = prev + g.hw[k - 1];
          const l = clamp(cx - hw, pl - SLOPE, pl + SLOPE), r = clamp(cx + hw, pr - SLOPE, pr + SLOPE);
          cx = (l + r) / 2; hw = Math.max(170, (r - l) / 2);
        }
        g.cx.push(cx); g.hw.push(hw);
        if (m === 0 && k > 0) g.gates.push({ wy: k * SEG, hp: 4, hp0: 4, dead: false, flash: 0, n });
        if (k >= 5 && m >= 3 && m <= PER - 4) populate(k, n, cx, hw);
      }
    }
    function populate(k, n, cx, hw) {
      const wy = k * SEG + rand(40, 200);
      const add = e => { e.x0 = e.x; e.hp0 = e.hp; e.vx0 = e.vx || 0; e.dead = false; e.t = rand(9); g.ents.push(e); };
      const inChannel = m => cx + rand(-(hw - m), hw - m);
      // islands split the channel; never two in a row, and whatever spawns beside one keeps to the open water
      let isle = null;
      if (n >= 1 && hw > 350 && k - g.lastIsle >= 3 && chance(0.34)) {
        isle = { y0: k * SEG - 90, y1: k * SEG + SEG + 90, cx, iw: hw * rand(0.28, 0.4) };
        g.isles.push(isle); g.lastIsle = k;
      } else {
        const prev = g.isles[g.isles.length - 1];
        if (prev && wy < prev.y1 + 80) isle = prev;
      }
      const side = () => (chance(0.5) ? 1 : -1);
      const lane = m => (isle ? isle.cx + side() * (isle.iw + Math.max(110, (hw - Math.abs(cx - isle.cx) - isle.iw) / 2)) : inChannel(m));
      g.sinceFuel++; g.sinceCap++;
      if (g.sinceFuel >= 4 + (chance(0.4) ? 1 : 0)) {
        g.sinceFuel = 0;
        add({ kind: 'fuel', x: lane(110), wy, hw: 46, hh: 70, hp: 1, pts: 80 });
        return;
      }
      // a supply skiff every so often: it carries a power capsule and takes the place of whatever would have been here
      if (g.sinceCap >= g.capGap) {
        g.sinceCap = 0; g.capGap = randi(34, 48);
        add({ kind: 'skiff', x: lane(120), wy, vx: isle ? 0 : side() * rand(140, 200), hw: 48, hh: 26, hp: 1, pts: 120 });
        return;
      }
      const roll = Math.random();
      const pBarge = 0.36 + n * 0.03, pRotor = n >= 0 ? 0.16 + n * 0.04 : 0, pJet = n >= 1 ? 0.1 + n * 0.02 : 0, pTurret = n >= 2 ? 0.1 + n * 0.02 : 0;
      if (roll < pBarge) add({ kind: 'barge', x: lane(120), wy, vx: isle ? 0 : side() * rand(0, 60 + n * 14), hw: 62, hh: 30, hp: 1, pts: 30 });
      else if (roll < pBarge + pRotor) add({ kind: 'rotor', x: lane(90), wy, vx: isle ? 0 : side() * (170 + n * 22), hw: 40, hh: 34, hp: 1, pts: 60 });
      else if (roll < pBarge + pRotor + pJet) { const d = side(); add({ kind: 'jetE', x: d > 0 ? -120 : W + 120, wy: wy + 300, vx: d * 640, hw: 56, hh: 24, hp: 1, pts: 100, armed: false }); }
      else if (roll < pBarge + pRotor + pJet + pTurret) { const d = side(); add({ kind: 'turret', x: cx + d * (hw - 10), wy, hw: 38, hh: 38, hp: 2, pts: 150, cool: 1 }); }
    }
    /* channel centre and half-width at a world height */
    function channel(wy) {
      const f = Math.max(0, wy / SEG), i = Math.floor(f);
      ensure(i + 1);
      const t = smooth(f - i);
      return { c: lerp(g.cx[i], g.cx[i + 1], t), h: lerp(g.hw[i], g.hw[i + 1], t) };
    }
    /* the same, written into a shared object: for the loops that ask many times a frame */
    function chan(wy) {
      const f = Math.max(0, wy / SEG), i = Math.floor(f);
      ensure(i + 1);
      const t = smooth(f - i);
      CH.c = lerp(g.cx[i], g.cx[i + 1], t); CH.h = lerp(g.hw[i], g.hw[i + 1], t);
      return CH;
    }
    /* half-width of the island at a world height (0 if none), given the channel's half-width there; its centre goes in isleC */
    let isleC = 0;
    function isleHalf(wy, h) {
      for (const s of g.isles) if (wy > s.y0 && wy < s.y1) {
        const t = (wy - s.y0) / (s.y1 - s.y0);
        // an island never squeezes the water either side of it below a flyable width
        const w = Math.min(s.iw * Math.pow(Math.sin(Math.PI * t), 0.7), h - 200);
        isleC = s.cx;
        return w > 4 ? w : 0;
      }
      return 0;
    }
    function isleAt(wy) {
      const w = isleHalf(wy, chan(wy).h);
      return w ? { c: isleC, w } : null;
    }
    function onLand(x, wy, margin) {
      const ch = chan(wy);
      if (Math.abs(x - ch.c) > ch.h - margin) return true;
      const w = isleHalf(wy, ch.h);
      return w > 0 && Math.abs(x - isleC) < w + margin;
    }
    const sy = wy => PY - (wy - g.dist);
    /* drop the dead from a list without making a new one */
    function sweep(a) { let n = 0; for (let i = 0; i < a.length; i++) if (!a[i].dead) a[n++] = a[i]; a.length = n; }

    function addScore(n, x, y, color) {
      const v = n * (g.speed > 780 ? 2 : 1);
      g.score += v;
      if (x !== undefined) pops.add(x, y, v, color || '#fff');
      if (g.score >= g.nextLife) { g.nextLife += 12000; g.lives++; sfx.extra(); banner.show('EXTRA JET', '', C.jet, 1.2); }
    }

    /* ---- power capsules ---- */
    function tally(k) { g.stats[k] = (g.stats[k] || 0) + 1; }      // what was picked up and used, for testing
    function rollPower() {
      // the gun and engine capsules are common from the start; the fan, the deflector and the surge turn up more in later sectors
      const n = g.sector - 1;
      WEIGHT[0] = 3; WEIGHT[1] = 3; WEIGHT[2] = 2.2; WEIGHT[3] = 1 + Math.min(n, 2) * 0.5; WEIGHT[4] = n >= 1 ? 2.4 : 0.5; WEIGHT[5] = n >= 1 ? 1.3 + Math.min(n, 3) * 0.2 : 0.3;
      let sum = 0;
      for (let i = 0; i < TYPES.length; i++) { if (TYPES[i] === g.lastCap) WEIGHT[i] = 0; sum += WEIGHT[i]; }
      let r = Math.random() * sum;
      for (let i = 0; i < TYPES.length; i++) { r -= WEIGHT[i]; if (r <= 0) return TYPES[i]; }
      return TYPES[0];
    }
    function dropCapsule(x, wy, type) {
      if (g.caps.length >= 3) return;
      type = POWERS[type] ? type : rollPower();
      g.lastCap = type; g.dropCool = 9;
      g.caps.push({ type, x, wy, vx: (chance(0.5) ? 1 : -1) * rand(70, 120), t: rand(TAU), dead: false });
    }
    function grant(type) {
      const pw = POWERS[type];
      if (!pw) return;
      let spare = false;
      if (type === 'twin' || type === 'fan') { p.gun = type; p.gunT = pw.time; }        // one gun pattern at a time: a new one replaces the old
      else if (type === 'rapid') p.rapid = pw.time;                                     // the same capsule again tops its timer back up
      else if (type === 'lean') { p.lean = pw.time; p.fuel = Math.min(1, p.fuel + 0.15); }
      else if (type === 'shield') { spare = p.shield; p.shield = true; p.shieldFx = 1; }
      else if (type === 'surge') { spare = p.surge >= MAX_SURGE; p.surge = Math.min(MAX_SURGE, p.surge + 1); }
      tally(type);
      g.call.name = pw.name; g.call.sub = spare ? 'Already carried: bonus points' : pw.sub; g.call.color = pw.color; g.call.t = 0;
      g.pickFx = 1; g.pickCol = pw.color;
      pops.add(p.x, PY - 100, pw.name, pw.color, 36);
      parts.ring(p.x, PY, pw.color, 180, 0.5, 9); parts.ring(p.x, PY, '#ffffff', 96, 0.3, 5);
      parts.burst(p.x, PY, pw.color, 18, 460, { life: 0.5, size: 4 });
      sfx.power(); fx.flash(pw.color, 0.14); AG.input.rumble(0.3, 0.7, 180);
      addScore(spare ? 300 : 50);
    }
    function expire(type) {
      const pw = POWERS[type];
      pops.add(p.x, PY - 96, pw.name + ' SPENT', '#d8dcf0', 26);
      parts.ring(p.x, PY, pw.color, 90, 0.35, 4);
      if (!AG.demo) sfx.back();
    }
    /* count a timer down, tick through its last three seconds, and say when it has run out */
    function runDown(v, dt) {
      const n = v - dt;
      if (n > 0 && n < 3 && Math.ceil(n) !== Math.ceil(v)) sfx.tick(980);
      return n;
    }
    function dropPowers() { p.gun = ''; p.gunT = p.rapid = p.lean = 0; p.shield = false; }

    function breakGate(gt) {
      gt.dead = true; g.checkpoint = gt.wy + 60;
      const ch = channel(gt.wy), gy = sy(gt.wy);
      for (let x = ch.c - ch.h; x <= ch.c + ch.h; x += 60) parts.burst(x, gy, C.gate, 10, 620, { life: 0.9, size: 5 });
      parts.ring(ch.c, gy, C.gate, 420, 0.7, 12);
      addScore(500, ch.c, gy - 50, C.gate);
      banner.show('SECTOR ' + (gt.n + 1), 'Floodgate down \u00b7 checkpoint', C.gate, 2);
      sfx.bigBoom(); sfx.clear(); fx.shake(0.5); fx.flash(C.gate, 0.2); AG.input.rumble(0.8, 0.8, 380);
    }

    /* the deflector takes the hit: it bursts, shoves the jet back over open water and leaves a moment's grace */
    function deflect() {
      const col = POWERS.shield.color;
      p.shield = false; p.inv = 1.4; tally('deflected');
      const ch = channel(g.dist), s = isleAt(g.dist);
      let nx = clamp(p.x, ch.c - ch.h + 70, ch.c + ch.h - 70);
      if (s && Math.abs(nx - s.c) < s.w + 70) nx = s.c + (p.x >= s.c ? 1 : -1) * (s.w + 70);
      if (nx !== p.x) { p.vx = (nx > p.x ? 1 : -1) * 260; p.x = nx; }
      parts.ring(p.x, PY, col, 200, 0.5, 10); parts.ring(p.x, PY, '#ffffff', 110, 0.3, 5);
      parts.burst(p.x, PY, col, 30, 620, { life: 0.6, size: 5 });
      pops.add(p.x, PY - 96, 'DEFLECTOR SPENT', col, 30);
      sfx.hit(0); sfx.dash(); fx.shake(0.35); fx.flash(col, 0.14); AG.input.rumble(0.7, 0.6, 220);
    }
    /* hard: nothing can absorb it (an empty tank) */
    function crash(why, hard) {
      if (!p.alive || p.inv > 0) return;
      if (p.shield && !hard) { deflect(); return; }
      p.alive = false; p.respawn = 1.8; g.lives--; g.speed = 0;
      dropPowers();
      parts.burst(p.x, PY, C.jet, 60, 900, { life: 1, size: 6 });
      parts.burst(p.x, PY, '#ffb347', 30, 600, { life: 0.8, size: 5 });
      parts.ring(p.x, PY, C.jet, 260, 0.7, 10);
      sfx.bigBoom(); fx.shake(0.9); fx.flash('#ff4d4d', 0.3); fx.hitstop(0.09); AG.input.rumble(1, 0.9, 560);
      pops.add(p.x, PY - 80, why, '#fff', 34);
      g.orbs.length = 0; g.shots.length = 0; g.caps.length = 0;
      if (g.lives <= 0) { g.phase = 'gameover'; g.phaseT = 0; banner.show('RUN OVER', 'Sector ' + g.sector, C.jetE, 2.4); }
    }
    function respawn() {
      p.alive = true; p.inv = 2.4; p.fuel = 1; p.vx = 0;
      g.dist = g.checkpoint; g.speed = 420;
      p.x = channel(g.dist).c;
      for (const e of g.ents) if (e.wy > g.checkpoint) { e.dead = false; e.hp = e.hp0; e.x = e.x0; e.vx = e.vx0; e.armed = false; }
    }
    function destroy(e, quiet) {
      e.dead = true;
      const col = C[e.kind] || '#fff', y = sy(e.wy);
      parts.burst(e.x, y, col, 22, 560, { life: 0.6, size: 5 });
      parts.burst(e.x, y, '#ffffff', 8, 320, { life: 0.35, size: 3 });
      parts.ring(e.x, y, col, 90, 0.4, 6);
      addScore(e.pts, e.x, y - 40, col);
      if (!quiet) { sfx.boom((e.x / W) * 1.4 - 0.7); fx.shake(e.kind === 'fuel' ? 0.2 : 0.12); AG.input.rumble(0.2, 0.45, 70); }
      // skiffs always carry a capsule; a raider or a shore gun sometimes leaves one, but never straight after another
      if (e.kind === 'skiff' || (g.dropCool <= 0 && ((e.kind === 'jetE' && chance(0.4)) || (e.kind === 'turret' && chance(0.3))))) {
        const ch = chan(e.wy);
        dropCapsule(clamp(e.x, ch.c - ch.h + 80, ch.c + ch.h - 80), e.wy);
      }
    }
    /* the surge charge: one ring that takes everything hostile off the screen and cracks a floodgate */
    function surge() {
      const col = POWERS.surge.color;
      p.surge--; g.surgeCool = 0.7; tally('surged');
      let n = 0;
      for (const e of g.ents) {
        if (e.dead || e.kind === 'fuel') continue;
        const y = sy(e.wy);
        if (y < -120 || y > H + 60 || e.x < -80 || e.x > W + 80) continue;
        destroy(e, true); n++;
      }
      for (const o of g.orbs) parts.burst(o.x, o.y, C.turret, 8, 280, { life: 0.3, size: 3 });
      g.orbs.length = 0;
      for (const gt of g.gates) {
        const y = sy(gt.wy);
        if (gt.dead || y < -60 || y > PY) continue;
        gt.hp -= 2; gt.flash = 1;
        if (gt.hp <= 0) breakGate(gt);
      }
      parts.ring(p.x, PY, col, 1300, 0.75, 18); parts.ring(p.x, PY, '#ffffff', 900, 0.55, 8); parts.ring(p.x, PY, col, 420, 0.4, 10);
      parts.burst(p.x, PY, col, 40, 1100, { life: 0.7, size: 6 });
      if (n >= 3) pops.add(p.x, PY - 130, 'CLEAN RIVER x' + n, col, 40);
      sfx.bigBoom(); sfx.dash(); fx.shake(0.55); fx.flash(col, 0.3); AG.input.rumble(0.9, 0.9, 420);
    }

    function fireShot(dx, vx, kind) { g.shots.push({ x: p.x + dx, wy: g.dist + 44, vx, kind, dead: false }); }

    function update(dt, ctl) {
      g.time += dt; g.phaseT += dt;
      parts.update(dt); pops.update(dt); banner.update(dt);
      g.call.t += dt; g.pickFx = Math.max(0, g.pickFx - dt * 2.2); g.surgeCool -= dt; g.dropCool -= dt;
      p.shieldFx = Math.max(0, p.shieldFx - dt * 2.5);

      /* ---- player ---- */
      if (p.alive) {
        p.vx = damp(p.vx, ctl.mx * 780, 12, dt);
        p.x += p.vx * dt;
        const target = ctl.my < -0.2 ? lerp(560, 920, -ctl.my) : ctl.my > 0.2 ? lerp(560, 290, ctl.my) : 560;
        g.speed = damp(g.speed, target, 2.6, dt);
        g.dist += g.speed * dt;
        g.distScore += g.speed * dt / 12;
        if (g.distScore >= 1) { const n = Math.floor(g.distScore); g.distScore -= n; g.score += n; }
        p.cool -= dt; p.inv -= dt;
        const cp = Math.floor(g.dist / CP) * CP;
        if (cp > g.checkpoint) { g.checkpoint = cp; pops.add(p.x, PY - 96, 'CHECKPOINT', C.gate, 30); sfx.tick(1500); sfx.tick(2000); }

        // timed capsules run down
        if (p.gunT > 0) { p.gunT = runDown(p.gunT, dt); if (p.gunT <= 0) { p.gunT = 0; expire(p.gun); p.gun = ''; } }
        if (p.rapid > 0) { p.rapid = runDown(p.rapid, dt); if (p.rapid <= 0) { p.rapid = 0; expire('rapid'); } }
        if (p.lean > 0) { p.lean = runDown(p.lean, dt); if (p.lean <= 0) { p.lean = 0; expire('lean'); } }

        const per = p.gun === 'twin' ? 2 : p.gun === 'fan' ? 3 : 1, volleys = p.rapid > 0 ? 5 : 3;
        if (ctl.fire && p.cool <= 0 && g.shots.length < volleys * per && g.phase !== 'gameover') {
          p.cool = p.rapid > 0 ? 0.08 : 0.15;
          if (p.gun === 'twin') { fireShot(-21, 0, 'twin'); fireShot(21, 0, 'twin'); }
          else if (p.gun === 'fan') { fireShot(0, 0, 'fan'); fireShot(-12, -300, 'fan'); fireShot(12, 300, 'fan'); }
          else fireShot(0, 0, '');
          sfx.shoot((p.x / W) * 1.2 - 0.6);
        }
        if (ctl.altHit && p.surge > 0 && g.surgeCool <= 0 && g.phase !== 'gameover') surge();
        // fuel
        p.fuel -= dt / (28 - Math.min(g.sector, 7)) * (p.lean > 0 ? 0.5 : 1);
        p.refuel = false;
        if (p.fuel < 0.22) { g.alarmT -= dt; if (g.alarmT <= 0) { g.alarmT = 0.3 + p.fuel * 2.5; sfx.alarm(); AG.input.rumble(0.45, 0.2, 110); } }
        if (p.fuel <= 0) { p.fuel = 0; p.inv = 0; crash('Out of fuel', true); }
        // banks and islands
        if (p.alive && onLand(p.x, g.dist, 26)) crash('Hit the bank');
        // wake
        if (chance(dt * 60)) parts.add({ x: p.x + rand(-10, 10), y: PY + 44, vx: rand(-40, 40), vy: g.speed * 0.9, color: p.lean > 0 ? POWERS.lean.color : g.speed > 780 ? '#ffb347' : C.jet, life: 0.35, size: 4, kind: 'dot', drag: 1 });
        if (p.rapid > 0 && chance(dt * 40)) parts.add({ x: p.x + (chance(0.5) ? 15 : -15), y: PY + 34, vx: rand(-20, 20), vy: g.speed * 0.7 + 160, color: POWERS.rapid.color, life: 0.25, size: 3, kind: 'spark', drag: 1 });
      } else if (g.phase !== 'gameover') {
        p.respawn -= dt;
        if (p.respawn <= 0) respawn();
      }
      const view = g.dist + PY + 120;          // world height of the top of the screen, plus a margin
      ensure(Math.floor(view / SEG) + 2);
      g.sector = Math.floor((g.dist + 60) / (SEG * PER)) + 1;

      /* ---- things on the river ---- */
      for (const e of g.ents) {
        if (e.dead || e.wy > view + 400 || e.wy < g.dist - 400) continue;
        e.t += dt;
        const ch = chan(e.wy);
        if (e.kind === 'barge' || e.kind === 'rotor' || e.kind === 'skiff') {
          e.x += e.vx * dt;
          if (e.x > ch.c + ch.h - e.hw - 14) { e.x = ch.c + ch.h - e.hw - 14; e.vx = -Math.abs(e.vx); }
          if (e.x < ch.c - ch.h + e.hw + 14) { e.x = ch.c - ch.h + e.hw + 14; e.vx = Math.abs(e.vx); }
        } else if (e.kind === 'jetE') {
          if (!e.armed && e.wy - g.dist < 980) { e.armed = true; AG.audio.noise({ type: 'bandpass', f: 500, f2: 2400, q: 2, dur: 0.6, vol: 0.14 }); }
          if (e.armed) e.x += e.vx * dt;
        } else if (e.kind === 'turret') {
          e.cool -= dt;
          const y = sy(e.wy);
          if (p.alive && e.cool <= 0 && y > 60 && y < PY - 160) {
            e.cool = Math.max(1.1, 2.1 - g.sector * 0.1);
            const dx = p.x - e.x, dy = PY - y, d = Math.hypot(dx, dy) || 1, v = 430 + g.sector * 12;
            g.orbs.push({ x: e.x, y, vx: dx / d * v, vy: dy / d * v, dead: false });
            AG.audio.tone({ type: 'square', f: 300, f2: 140, dur: 0.14, vol: 0.1, pan: (e.x / W) * 1.6 - 0.8 });
          }
        }
        // touching the jet
        if (p.alive && Math.abs(e.x - p.x) < e.hw + 28 && Math.abs(e.wy - g.dist) < e.hh + 34) {
          if (e.kind === 'fuel') {
            p.refuel = true; p.fuel = Math.min(1, p.fuel + dt * 0.62);
            g.fuelTick -= dt;
            if (g.fuelTick <= 0) { g.fuelTick = 0.07; sfx.tick(700 + p.fuel * 900); AG.input.rumble(0, 0.3, 50); if (p.fuel < 1) g.score += 2; }
          } else if (p.inv <= 0) { if (e.kind !== 'turret') destroy(e); crash('Collision'); }
        }
      }
      for (const gt of g.gates) {
        gt.flash = Math.max(0, gt.flash - dt * 5);
        if (!gt.dead && p.alive && Math.abs(gt.wy - g.dist) < 40) {
          if (p.shield) { deflect(); breakGate(gt); }          // a deflector is strong enough to ram the gate, once
          else { p.inv = 0; crash('Hit the floodgate', true); }
        }
      }

      /* ---- capsules: carried along by the current, a little slower than the jet, wandering from bank to bank ---- */
      for (const k of g.caps) {
        k.t += dt; k.wy += 240 * dt; k.x += k.vx * dt;
        const ch = chan(k.wy), lo = ch.c - ch.h + 72, hi = ch.c + ch.h - 72;
        if (k.x > hi) { k.x = hi; k.vx = -Math.abs(k.vx); } else if (k.x < lo) { k.x = lo; k.vx = Math.abs(k.vx); }
        const iw = isleHalf(k.wy, ch.h);
        if (iw && Math.abs(k.x - isleC) < iw + 62) { const d = k.x >= isleC ? 1 : -1; k.x = isleC + d * (iw + 62); k.vx = d * Math.abs(k.vx); }
        if (sy(k.wy) > H + 90) k.dead = true;
        else if (p.alive && Math.abs(k.x - p.x) < 64 && Math.abs(k.wy - g.dist) < 66) { k.dead = true; grant(k.type); }
      }
      sweep(g.caps);

      /* ---- shots ---- */
      for (const s of g.shots) {
        const prev = s.wy;
        s.wy += (g.speed + 1750) * dt; s.x += s.vx * dt;
        const y = sy(s.wy);
        if (y < -60) { s.dead = true; continue; }
        for (const e of g.ents) {
          if (e.dead || Math.abs(e.x - s.x) > e.hw + 8 || e.wy < prev - e.hh - 10 || e.wy > s.wy + e.hh + 10) continue;
          s.dead = true; e.hp--;
          if (e.hp <= 0) destroy(e); else { sfx.hit(0); parts.burst(s.x, y, C[e.kind], 8, 300, { life: 0.3, size: 3 }); }
          break;
        }
        if (!s.dead && onLand(s.x, s.wy, 0)) { s.dead = true; parts.burst(s.x, y, C.bank, 6, 240, { life: 0.25, size: 3 }); }
        if (!s.dead) for (const gt of g.gates) {
          if (gt.dead || gt.wy < prev - 20 || gt.wy > s.wy + 20) continue;
          s.dead = true; gt.hp--; gt.flash = 1;
          parts.burst(s.x, sy(gt.wy), C.gate, 10, 360, { life: 0.35, size: 4 });
          if (gt.hp <= 0) breakGate(gt);
          else { sfx.hit(0); AG.input.rumble(0.2, 0.3, 60); }
          break;
        }
      }
      sweep(g.shots);

      /* ---- turret orbs, in screen space so they scroll with the river ---- */
      for (const o of g.orbs) {
        o.x += o.vx * dt; o.y += (o.vy + g.speed * 0.35) * dt;
        if (o.y > H + 60 || o.x < -60 || o.x > W + 60) o.dead = true;
        if (!o.dead && p.alive && Math.abs(o.x - p.x) < 34 && Math.abs(o.y - PY) < 40) { o.dead = true; crash('Shot down'); }
      }
      sweep(g.orbs);

      // forget what is well behind the last checkpoint
      if (g.ents.length > 140) g.ents = g.ents.filter(e => e.wy > g.checkpoint - 300);
      if (g.isles.length > 30) g.isles = g.isles.filter(s => s.y1 > g.checkpoint - 300);

      if (g.phase === 'gameover' && g.phaseT > 2.4) g.over = true;
    }

    /* ---- drawing ---- */
    function jetPath(c) {
      c.beginPath();
      c.moveTo(0, -46); c.lineTo(11, -12); c.lineTo(44, 22); c.lineTo(44, 32); c.lineTo(14, 26); c.lineTo(18, 42); c.lineTo(0, 36);
      c.lineTo(-18, 42); c.lineTo(-14, 26); c.lineTo(-44, 32); c.lineTo(-44, 22); c.lineTo(-11, -12); c.closePath();
    }
    function bankPath(c, right, off) {
      c.beginPath();
      for (let i = 0; i < rows.length; i++) { const r = rows[i], x = right ? r.r + off : r.l - off; if (i) c.lineTo(x, r.y); else c.moveTo(x, r.y); }
    }
    function drawCapsule(c, type, t) {
      const pw = POWERS[type], bob = 1 + Math.sin(t * 5) * 0.06;
      gfx.glow(c, 0, 0, 84 + Math.sin(t * 4) * 10, pw.color, 0.55);
      c.save(); c.scale(bob, bob);
      c.save(); c.rotate(t * 1.3); c.setLineDash(DASH); c.strokeStyle = pw.color; c.lineWidth = 3; c.globalAlpha *= 0.8;
      c.beginPath(); c.arc(0, 0, 43, 0, TAU); c.stroke(); c.setLineDash(NODASH); c.restore();
      hexPath(c, 32); c.fillStyle = 'rgba(5,8,26,0.9)'; c.fill();
      gfx.neon(c, pw.color, 4, 0.22);
      icon(c, type, '#ffffff');
      c.restore();
    }
    /* one cell of the power strip: what is running and how long it has left */
    function chip(c, x, y, type, left, total) {
      const pw = POWERS[type], low = left < 3;
      c.save();
      if (low && Math.sin(g.time * 16) > 0.2) c.globalAlpha = 0.45;
      c.beginPath(); c.roundRect(x, y, 200, 48, 10); c.fillStyle = 'rgba(4,7,22,0.72)'; c.fill();
      c.strokeStyle = pw.color; c.lineWidth = 2; c.globalAlpha *= 0.7; c.stroke(); c.globalAlpha /= 0.7;
      c.save(); c.translate(x + 25, y + 24); c.scale(0.78, 0.78); icon(c, type, pw.color); c.restore();
      gfx.text(c, pw.name, x + 48, y + 17, 18, pw.color, 'left', 'ui', 700);
      gfx.text(c, Math.ceil(left) + 's', x + 190, y + 17, 18, '#fff', 'right', 'ui', 700);
      c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(x + 48, y + 31, 142, 6);
      c.fillStyle = low ? '#ffffff' : pw.color; c.fillRect(x + 48, y + 31, 142 * clamp(left / total, 0, 1), 6);
      c.restore();
    }
    /* a held capsule: the deflector, or the surge charges with the button that spends them */
    function heldChip(c, x, y, type, label, key) {
      const pw = POWERS[type];
      c.save();
      c.beginPath(); c.roundRect(x, y, 128, 48, 10); c.fillStyle = 'rgba(4,7,22,0.72)'; c.fill();
      c.strokeStyle = pw.color; c.lineWidth = 2; c.globalAlpha = 0.7; c.stroke(); c.globalAlpha = 1;
      c.save(); c.translate(x + 25, y + 24); c.scale(0.78, 0.78); icon(c, type, pw.color); c.restore();
      gfx.text(c, label, x + 48, y + 25, 22, '#fff', 'left', 'ui', 700);
      if (key) {
        c.beginPath(); c.arc(x + 104, y + 24, 15, 0, TAU); c.fillStyle = pw.color; c.globalAlpha = 0.9 + 0.1 * Math.sin(g.time * 5); c.fill(); c.globalAlpha = 1;
        gfx.text(c, key, x + 104, y + 25, 20, '#12061c', 'center', 'ui', 700);
      }
      c.restore();
    }

    function draw(c) {
      // water: deep in the middle of the channel, paler where it shoals against the banks
      const wg = c.createLinearGradient(0, 0, 0, H);
      wg.addColorStop(0, C.water1); wg.addColorStop(1, C.water0);
      c.fillStyle = wg; c.fillRect(-60, -60, W + 120, H + 120);

      // sample the river edges down the screen
      for (let i = 0; i < rows.length; i++) { const r = rows[i], ch = chan(g.dist + (PY - r.y)); r.l = ch.c - ch.h; r.r = ch.c + ch.h; }

      c.lineJoin = 'round'; c.lineCap = 'round';
      for (let side = 0; side < 2; side++) {
        bankPath(c, side === 1, 0);
        c.strokeStyle = 'rgba(63,184,255,0.07)'; c.lineWidth = 150; c.stroke();
        c.strokeStyle = 'rgba(90,210,255,0.09)'; c.lineWidth = 64; c.stroke();
        c.strokeStyle = 'rgba(160,240,255,0.1)'; c.lineWidth = 22; c.stroke();
      }

      // flow lines: short streaks pinned to the world, so they rush past with speed
      c.strokeStyle = C.flow; c.lineWidth = 3; c.lineCap = 'round';
      const base = Math.floor((g.dist - 200) / 170);
      for (let k = 0; k < 9; k++) for (let lane = -3; lane <= 3; lane++) {
        const row = base + k, wy = row * 170 + hash(row, lane) * 120, y = sy(wy);
        if (y < -60 || y > H + 60) continue;
        const ch = chan(wy), x = ch.c + (lane / 3.6 + (hash(lane, row) - 0.5) * 0.2) * ch.h;
        c.globalAlpha = 0.1 + hash(row * 3, lane) * 0.2;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 50 + g.speed * 0.05); c.stroke();
      }
      // ripples: faint chevrons riding the current between the streaks
      c.lineWidth = 2; c.strokeStyle = '#9fe6ff';
      const rb = Math.floor((g.dist - 200) / 230);
      for (let k = 0; k < 7; k++) for (let lane = -2; lane <= 2; lane++) {
        const row = rb + k, wy = row * 230 + hash(row + 11, lane) * 180, y = sy(wy);
        if (y < -40 || y > H + 40) continue;
        const ch = chan(wy), x = ch.c + (lane / 2.6 + (hash(lane + 5, row) - 0.5) * 0.3) * ch.h, w = 16 + hash(row, lane + 3) * 18;
        c.globalAlpha = 0.05 + 0.06 * (0.5 + 0.5 * Math.sin(g.time * 2 + row + lane));
        c.beginPath(); c.moveTo(x - w, y - 5); c.quadraticCurveTo(x, y + 7, x + w, y - 5); c.stroke();
      }
      c.globalAlpha = 1;

      // banks
      const land = c.createLinearGradient(0, 0, W, 0);
      land.addColorStop(0, C.land1); land.addColorStop(0.5, C.land0); land.addColorStop(1, C.land1);
      c.fillStyle = land;
      const r0 = rows[0], r1 = rows[rows.length - 1];
      c.beginPath(); c.moveTo(-80, r0.y); for (let i = 0; i < rows.length; i++) c.lineTo(rows[i].l, rows[i].y); c.lineTo(-80, r1.y); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(W + 80, r0.y); for (let i = 0; i < rows.length; i++) c.lineTo(rows[i].r, rows[i].y); c.lineTo(W + 80, r1.y); c.closePath(); c.fill();
      // the canyon steps up away from the water: a lit rim, then fainter terraces
      for (let side = 0; side < 2; side++) {
        bankPath(c, side === 1, 20); c.strokeStyle = 'rgba(150,52,170,0.2)'; c.lineWidth = 38; c.stroke();
        bankPath(c, side === 1, 62); c.strokeStyle = 'rgba(255,79,160,0.16)'; c.lineWidth = 2; c.stroke();
        bankPath(c, side === 1, 128); c.strokeStyle = 'rgba(255,79,160,0.09)'; c.lineWidth = 2; c.stroke();
        bankPath(c, side === 1, 220); c.strokeStyle = 'rgba(183,139,255,0.06)'; c.lineWidth = 2; c.stroke();
      }
      // islands, each its own closed shape
      for (const s of g.isles) {
        const y0 = sy(s.y0), y1 = sy(s.y1);
        if (y1 > H + 80 || y0 < -80) continue;
        for (let i = 0; i <= 20; i++) { const wy = lerp(s.y0, s.y1, clamp(i / 20, 0.001, 0.999)); isleW[i] = isleHalf(wy, chan(wy).h); }
        c.beginPath();
        for (let i = 0; i <= 20; i++) c.lineTo(s.cx - isleW[i], lerp(y0, y1, i / 20));
        for (let i = 20; i >= 0; i--) c.lineTo(s.cx + isleW[i], lerp(y0, y1, i / 20));
        c.closePath();
        c.strokeStyle = 'rgba(120,225,255,0.1)'; c.lineWidth = 40; c.stroke();
        c.fillStyle = C.land0; c.fill();
        gfx.neon(c, C.bank, 4, 0);
        // a smaller terrace inside it
        c.beginPath();
        for (let i = 2; i <= 18; i++) c.lineTo(s.cx - isleW[i] * 0.55, lerp(y0, y1, i / 20));
        for (let i = 18; i >= 2; i--) c.lineTo(s.cx + isleW[i] * 0.55, lerp(y0, y1, i / 20));
        c.closePath(); c.strokeStyle = 'rgba(255,79,160,0.16)'; c.lineWidth = 2; c.stroke();
      }
      // shoreline glow
      bankPath(c, false, 0); gfx.neon(c, C.bank, 5, 0);
      bankPath(c, true, 0); gfx.neon(c, C.bank, 5, 0);

      // pines and lights on the banks, placed by hash so they never need storing
      const seg0 = Math.floor((g.dist - 300) / 130);
      for (let k = 0; k < 12; k++) {
        const row = seg0 + k;
        for (let j = 0; j < 4; j++) {
          const wy = row * 130 + hash(row, j + 9) * 110, y = sy(wy);
          if (y < -70 || y > H + 70) continue;
          const ch = chan(wy), sideR = j % 2 === 0, off = 46 + hash(row + 5, j) * 420;
          const x = sideR ? ch.c + ch.h + off : ch.c - ch.h - off;
          if (x < -30 || x > W + 30) continue;
          const s = 16 + hash(j, row) * 16;
          if (hash(row, j + 40) < 0.7) {
            // a fir in two tiers, with its shadow thrown down-river
            c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(x + s * 0.5, y + s * 0.75, s * 0.95, s * 0.36, 0, 0, TAU); c.fill();
            c.beginPath(); c.moveTo(x, y - s * 0.5); c.lineTo(x + s, y + s * 0.6); c.lineTo(x - s, y + s * 0.6); c.closePath();
            c.fillStyle = 'rgba(14,80,74,0.85)'; c.fill(); c.strokeStyle = 'rgba(47,224,176,0.45)'; c.lineWidth = 2; c.stroke();
            c.beginPath(); c.moveTo(x, y - s * 1.5); c.lineTo(x + s * 0.68, y - s * 0.12); c.lineTo(x - s * 0.68, y - s * 0.12); c.closePath();
            c.fillStyle = 'rgba(22,112,98,0.9)'; c.fill(); c.strokeStyle = 'rgba(47,224,176,0.8)'; c.lineWidth = 2; c.stroke();
          } else {
            gfx.glow(c, x, y, 26, '#ffd27a', 0.5 + 0.2 * Math.sin(g.time * 3 + row + j));
            c.fillStyle = 'rgba(255,236,170,0.95)'; c.fillRect(x - 3, y - 3, 6, 6);
          }
        }
      }

      // checkpoint lines
      c.strokeStyle = C.gate; c.lineWidth = 4; c.setLineDash(CPDASH);
      for (let wy = Math.ceil((g.dist - 200) / CP) * CP; wy < g.dist + PY + 100; wy += CP) {
        if (wy <= 0 || wy % (SEG * PER) === 0) continue;
        const ch = chan(wy), y = sy(wy);
        c.globalAlpha = wy <= g.checkpoint ? 0.2 : 0.6;
        c.beginPath(); c.moveTo(ch.c - ch.h, y); c.lineTo(ch.c + ch.h, y); c.stroke();
      }
      c.setLineDash(NODASH); c.globalAlpha = 1;

      // floodgates
      for (const gt of g.gates) {
        const y = sy(gt.wy);
        if (gt.dead || y < -80 || y > H + 80) continue;
        const ch = chan(gt.wy), l = ch.c - ch.h, r = ch.c + ch.h;
        gfx.glow(c, l, y, 120, C.gate, 0.3); gfx.glow(c, r, y, 120, C.gate, 0.3);
        for (let i = 0; i < gt.hp; i++) {
          const yy = y - 21 + i * 14;
          c.globalAlpha = 0.7 + 0.3 * Math.sin(g.time * 20 + i);
          c.strokeStyle = gt.flash > 0.5 ? '#fff' : C.gate; c.lineWidth = 6; c.beginPath(); c.moveTo(l, yy); c.lineTo(r, yy); c.stroke();
        }
        c.globalAlpha = 1;
        c.beginPath(); c.rect(l - 22, y - 44, 44, 88); gfx.neon(c, C.gate, 4, 0.35);
        c.beginPath(); c.rect(r - 22, y - 44, 44, 88); gfx.neon(c, C.gate, 4, 0.35);
      }

      // entities
      for (const e of g.ents) {
        const y = sy(e.wy);
        if (e.dead || y < -110 || y > H + 110) continue;
        c.save(); c.translate(e.x, y);
        if (e.kind === 'fuel') {
          const pulse = 0.5 + 0.5 * Math.sin(g.time * 5 + e.t);
          gfx.glow(c, 0, 0, 90 + pulse * 20, C.fuel, 0.3);
          c.beginPath(); c.roundRect(-40, -64, 80, 128, 14); c.fillStyle = 'rgba(8,18,10,0.55)'; c.fill(); gfx.neon(c, C.fuel, 4, 0.2);
          c.fillStyle = C.fuel; for (let i = -2; i <= 2; i++) if (i) c.fillRect(-26, i * 24 - 3, 52, 6);
          gfx.text(c, 'FUEL', 0, 1, 26, '#fff', 'center', 'ui', 700);
        } else if (e.kind === 'barge') {
          // a bow wave on the water, then the hull
          c.strokeStyle = 'rgba(170,235,255,0.22)'; c.lineWidth = 3; c.lineCap = 'round';
          c.beginPath(); c.moveTo(-76, 26); c.quadraticCurveTo(0, 52 + Math.sin(e.t * 3) * 4, 76, 26); c.stroke();
          gfx.glow(c, 0, 0, 80, C.barge, 0.18);
          c.beginPath(); c.moveTo(-64, 0); c.lineTo(-44, -28); c.lineTo(44, -28); c.lineTo(64, 0); c.lineTo(44, 28); c.lineTo(-44, 28); c.closePath();
          c.fillStyle = 'rgba(30,14,6,0.6)'; c.fill();
          c.rect(-24, -12, 48, 24);
          gfx.neon(c, C.barge, 4, 0.22);
        } else if (e.kind === 'rotor') {
          c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.ellipse(16, 24, 30, 16, 0, 0, TAU); c.fill();
          gfx.glow(c, 0, 0, 70, C.rotor, 0.2);
          c.beginPath(); c.arc(0, 0, 22, 0, TAU); c.moveTo(0, 22); c.lineTo(0, 46);
          gfx.neon(c, C.rotor, 4, 0.25);
          c.globalAlpha = 0.1; c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 42, 0, TAU); c.fill();
          c.rotate(e.t * 22); c.strokeStyle = '#fff'; c.lineWidth = 3; c.globalAlpha = 0.8;
          c.beginPath(); c.moveTo(-42, 0); c.lineTo(42, 0); c.moveTo(0, -42); c.lineTo(0, 42); c.stroke();
        } else if (e.kind === 'jetE') {
          c.scale(e.vx > 0 ? 1 : -1, 1);
          c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.ellipse(10, 26, 54, 14, 0, 0, TAU); c.fill();
          gfx.glow(c, -50, 0, 50, '#ff9b4a', 0.6);
          c.beginPath(); c.moveTo(60, 0); c.lineTo(10, -12); c.lineTo(-30, -30); c.lineTo(-40, -30); c.lineTo(-30, -6); c.lineTo(-56, 0); c.lineTo(-30, 6); c.lineTo(-40, 30); c.lineTo(-30, 30); c.lineTo(10, 12); c.closePath();
          gfx.neon(c, C.jetE, 4, 0.25);
        } else if (e.kind === 'turret') {
          gfx.glow(c, 0, 0, 76, C.turret, e.cool < 0.35 ? 0.5 : 0.2);
          c.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + Math.PI / 8; if (i) c.lineTo(Math.cos(a) * 36, Math.sin(a) * 36); else c.moveTo(Math.cos(a) * 36, Math.sin(a) * 36); } c.closePath();
          c.fillStyle = 'rgba(14,8,30,0.7)'; c.fill();
          gfx.neon(c, C.turret, 4, 0.3);
          c.rotate(Math.atan2(PY - y, p.x - e.x));
          c.fillStyle = e.cool < 0.35 ? '#fff' : C.turret; c.fillRect(0, -6, 50, 12);
        } else if (e.kind === 'skiff') {
          // the supply skiff: a pale gold hull with its cargo pod blinking amidships and a beacon ring turning round it
          const d = e.vx < 0 ? -1 : 1, blink = 0.5 + 0.5 * Math.sin(e.t * 9);
          gfx.glow(c, 0, 0, 96, C.skiff, 0.26 + blink * 0.14);
          c.save(); c.rotate(-e.t * 1.6); c.setLineDash(DASH); c.strokeStyle = C.skiff; c.lineWidth = 3; c.globalAlpha = 0.75;
          c.beginPath(); c.arc(0, 0, 62, 0, TAU); c.stroke(); c.setLineDash(NODASH); c.restore();
          c.strokeStyle = 'rgba(170,235,255,0.22)'; c.lineWidth = 3; c.lineCap = 'round';
          c.beginPath(); c.moveTo(-d * 66, -22); c.lineTo(-d * 46, 0); c.lineTo(-d * 66, 22); c.stroke();
          c.scale(d, 1);
          c.beginPath(); c.moveTo(52, 0); c.quadraticCurveTo(26, -26, -30, -22); c.lineTo(-44, -10); c.lineTo(-44, 10); c.lineTo(-30, 22); c.quadraticCurveTo(26, 26, 52, 0); c.closePath();
          c.fillStyle = 'rgba(34,26,8,0.7)'; c.fill();
          gfx.neon(c, C.skiff, 4, 0.2);
          hexPath(c, 13); c.fillStyle = blink > 0.5 ? '#ffffff' : C.skiff; c.fill();
        }
        c.restore();
      }

      // capsules
      for (const k of g.caps) {
        const y = sy(k.wy);
        if (y < -90 || y > H + 90) continue;
        c.save(); c.translate(k.x, y + Math.sin(k.t * 3) * 5); drawCapsule(c, k.type, k.t); c.restore();
      }

      // orbs and shots
      for (const o of g.orbs) { gfx.glow(c, o.x, o.y, 40, C.turret, 0.9); c.fillStyle = '#fff'; c.beginPath(); c.arc(o.x, o.y, 9, 0, TAU); c.fill(); }
      for (const s of g.shots) {
        const y = sy(s.wy);
        gfx.glow(c, s.x, y, 34, s.kind ? POWERS[s.kind].color : C.jet, 0.8);
        c.fillStyle = '#fff';
        if (s.vx) { c.save(); c.translate(s.x, y); c.rotate(Math.atan2(s.vx, g.speed + 1750)); c.fillRect(-3, -22, 6, 44); c.restore(); }
        else c.fillRect(s.x - 3, y - 22, 6, 44);
      }

      // the jet
      if (p.alive && (p.inv <= 0 || Math.sin(g.time * 30) > -0.3)) {
        const bank = clamp(p.vx / 780, -1, 1);
        // its shadow on the water, a little down-river: the jet is flying, not floating
        c.save(); c.translate(p.x + 20 + bank * 8, PY + 34); c.scale(0.78 - Math.abs(bank) * 0.16, 0.78); c.globalAlpha = 0.3;
        jetPath(c); c.fillStyle = '#000'; c.fill(); c.restore();
        if (g.pickFx > 0) gfx.glow(c, p.x, PY, 120 + (1 - g.pickFx) * 150, g.pickCol, g.pickFx * 0.8);
        c.save(); c.translate(p.x, PY); c.rotate(bank * 0.1); c.scale(1 - Math.abs(bank) * 0.22, 1);
        const hot = p.rapid > 0, fl = 14 + (g.speed - 290) * 0.07 + rand(10) + (hot ? 12 : 0);
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = p.lean > 0 ? POWERS.lean.color : g.speed > 780 ? '#ffd27a' : '#ff9b4a';
        c.beginPath(); c.moveTo(-10, 36); c.lineTo(0, 38 + fl); c.lineTo(10, 36); c.fill();
        c.fillStyle = '#fff'; c.globalAlpha = 0.7;
        c.beginPath(); c.moveTo(-5, 36); c.lineTo(0, 38 + fl * 0.5); c.lineTo(5, 36); c.fill();
        c.globalAlpha = 1;
        if (hot) {            // overdrive: the wing vents light up
          c.fillStyle = POWERS.rapid.color;
          c.beginPath(); c.moveTo(-19, 28); c.lineTo(-15, 30 + fl * 0.6); c.lineTo(-11, 28); c.fill();
          c.beginPath(); c.moveTo(19, 28); c.lineTo(15, 30 + fl * 0.6); c.lineTo(11, 28); c.fill();
        }
        c.globalCompositeOperation = 'source-over';
        jetPath(c); c.fillStyle = 'rgba(6,22,40,0.55)'; c.fill();
        gfx.neon(c, C.jet, 4, 0.22);
        c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -30); c.lineTo(6, -8); c.lineTo(-6, -8); c.fill();
        if (p.gun === 'twin') {                 // a barrel on each wing
          c.fillStyle = POWERS.twin.color; c.fillRect(-25, -14, 8, 34); c.fillRect(17, -14, 8, 34);
          c.fillStyle = '#fff'; c.fillRect(-24, -22, 6, 10); c.fillRect(18, -22, 6, 10);
        } else if (p.gun === 'fan') {           // three prongs at the nose
          c.strokeStyle = POWERS.fan.color; c.lineWidth = 5; c.lineCap = 'round';
          c.beginPath(); c.moveTo(-6, -34); c.lineTo(-19, -54); c.moveTo(6, -34); c.lineTo(19, -54); c.moveTo(0, -44); c.lineTo(0, -62); c.stroke();
          c.fillStyle = '#fff'; c.beginPath(); c.arc(-19, -54, 3.5, 0, TAU); c.arc(19, -54, 3.5, 0, TAU); c.arc(0, -62, 3.5, 0, TAU); c.fill();
        }
        c.restore();
        gfx.glow(c, p.x, PY, 100, p.refuel ? C.fuel : C.jet, p.refuel ? 0.5 : 0.22);
        if (p.gun) gfx.glow(c, p.x, PY - 30, 56, POWERS[p.gun].color, 0.4);
        if (p.shield) {
          const col = POWERS.shield.color, r = 74 + Math.sin(g.time * 6) * 3 + p.shieldFx * 26;
          gfx.glow(c, p.x, PY, r * 1.5, col, 0.22);
          c.save(); c.translate(p.x, PY);
          c.globalAlpha = 0.1; c.fillStyle = col; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
          c.globalAlpha = 0.85; c.strokeStyle = col; c.lineWidth = 4; c.stroke();
          c.rotate(g.time * 2.2); c.strokeStyle = '#fff'; c.lineWidth = 3; c.globalAlpha = 0.8;
          c.beginPath(); c.arc(0, 0, r, 0, 0.9); c.stroke(); c.beginPath(); c.arc(0, 0, r, Math.PI, Math.PI + 0.9); c.stroke();
          c.restore();
        }
        for (let i = 0; i < p.surge; i++) {       // surge charges ride in orbit until they are spent
          const a = g.time * 2.6 + i * Math.PI, x = p.x + Math.cos(a) * 64, y = PY + 4 + Math.sin(a) * 26;
          gfx.glow(c, x, y, 30, POWERS.surge.color, 0.8);
          c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 5, 0, TAU); c.fill();
        }
      }

      parts.draw(c); pops.draw(c);
      if (AG.demo) return;

      // soft shade behind the read-outs, top and bottom
      const top = c.createLinearGradient(0, 0, 0, 150);
      top.addColorStop(0, 'rgba(3,2,14,0.6)'); top.addColorStop(1, 'rgba(3,2,14,0)');
      c.fillStyle = top; c.fillRect(-60, -60, W + 120, 210);
      const bot = c.createLinearGradient(0, H - 140, 0, H);
      bot.addColorStop(0, 'rgba(3,2,14,0)'); bot.addColorStop(1, 'rgba(3,2,14,0.72)');
      c.fillStyle = bot; c.fillRect(-60, H - 140, W + 120, 200);

      AG.hud(c, {
        score: g.score, best: AG.scores.get('torrent'), lives: g.lives, label: 'SECTOR ' + g.sector, accent: C.jet,
        mult: g.speed > 780 ? 2 : 1,
        lifeIcon(k) { k.scale(0.36, 0.36); jetPath(k); k.fillStyle = C.jet; k.fill(); }
      });
      AG.gauge(c, 780, H - 62, 440, 22, p.fuel, p.refuel ? '#ffffff' : p.lean > 0 ? POWERS.lean.color : C.fuel, 'FUEL', p.fuel < 0.22 && p.alive);
      gfx.text(c, Math.round(g.speed * 0.9) + ' KT', 1250, H - 50, 28, g.speed > 780 ? C.gate : '#fff', 'left', 'ui', 700);
      if (g.speed > 780) gfx.text(c, 'BOOST x2', 1380, H - 50, 28, C.gate, 'left', 'ui', 700);

      // the power strip: timed capsules on the left with their clocks, held ones on the right
      let px = 64;
      if (p.gun) { chip(c, px, H - 76, p.gun, p.gunT, POWERS[p.gun].time); px += 208; }
      if (p.rapid > 0) { chip(c, px, H - 76, 'rapid', p.rapid, POWERS.rapid.time); px += 208; }
      if (p.lean > 0) { chip(c, px, H - 76, 'lean', p.lean, POWERS.lean.time); px += 208; }
      let hx = W - 64 - 128;
      if (p.surge > 0) { heldChip(c, hx, H - 76, 'surge', 'x' + p.surge, AG.settings.prompts === 'keys' ? 'X' : 'B'); hx -= 136; }
      if (p.shield) heldChip(c, hx, H - 76, 'shield', 'READY', '');

      // the callout that names a capsule as it is picked up
      const q = g.call;
      if (q.t < 1.9) {
        const a = clamp(Math.min(q.t * 7, (1.9 - q.t) * 3), 0, 1), pop = 1 + Math.max(0, 0.14 - q.t) * 2.4;
        c.globalAlpha = a * 0.3; gfx.text(c, q.name, W / 2, 158, 46 * pop, q.color, 'center', 'display');
        c.globalAlpha = a; gfx.text(c, q.name, W / 2, 152, 46 * pop, '#fff', 'center', 'display');
        gfx.text(c, q.sub, W / 2, 198, 26, q.color, 'center', 'ui', 700);
        c.globalAlpha = 1;
      }
      banner.draw(c);
    }

    /* attract-mode pilot: follow the channel, refuel when low, shoot what is ahead, fetch a capsule when the water to it is open */
    function ai(ctl) {
      ctl.mx = 0; ctl.my = 0; ctl.fire = false;
      if (!p.alive) return;
      const look = g.dist + 260, ch = channel(look), far = channel(g.dist + 520), here = channel(g.dist);
      let tx = lerp(ch.c, far.c, 0.4), slow = ch.h < 250 || far.h < 230;
      const s = isleAt(look) || isleAt(g.dist + 520) || isleAt(g.dist + 120);
      if (s) { const side = p.x >= s.c ? 1 : -1; tx = s.c + side * (s.w + (ch.h - s.w) / 2); slow = true; }
      let hold = false, targ = null, td = 1e9, dodge = 0, hostile = 0;
      for (const e of g.ents) {
        if (e.dead) continue;
        const ahead = e.wy - g.dist;
        if (ahead < -60 || ahead > 760) continue;
        if (e.kind === 'fuel') {
          if (p.fuel < 0.7 && !onLand(e.x, e.wy, 60)) { tx = e.x; targ = null; td = -1; if (Math.abs(e.x - p.x) < 70) hold = true; if (ahead < 300) slow = true; }
          else if (Math.abs(e.x - p.x) < 60 && ahead > 0) hold = true;
          continue;
        }
        if (ahead > 0 && ahead < 620) hostile++;
        // line up on the nearest thing we can shoot; swerve only if it gets close
        if (e.kind !== 'jetE' && ahead > 60 && ahead < td) { targ = e; td = ahead; }
        if (ahead < 250 && ahead > -50 && Math.abs(e.x - p.x) < e.hw + 100) { dodge = (p.x >= e.x ? 1 : -1) * (e.hw + 150); tx = e.x + dodge; slow = true; }
        if (e.kind === 'jetE' && e.armed && ahead < 620) slow = true;
      }
      if (targ && !dodge && td > 0) { tx = targ.x + (targ.vx || 0) * (td / 2300); if (td < 420) slow = true; }
      // a capsule is worth a detour if nothing needs dodging, the tank is not the worry, and it sits over open water
      if (!dodge && td !== -1) for (const k of g.caps) {
        const ahead = k.wy - g.dist;
        if (ahead < -30 || ahead > 640 || onLand(k.x, k.wy, 66)) continue;
        tx = k.x + k.vx * Math.min(0.5, ahead / Math.max(160, g.speed - 240) * 0.5);
        if (ahead < 360) slow = true;
        break;
      }
      for (const o of g.orbs) if (o.y < PY && PY - o.y < 300 && Math.abs(o.x - p.x) < 90) { tx = p.x + (p.x >= o.x ? 160 : -160); hostile += 2; }
      for (const gt of g.gates) if (!gt.dead && gt.wy - g.dist < 700 && gt.wy > g.dist) { slow = true; hold = false; }
      // stay off the banks, both where we are and where we are going
      const m = 84;
      for (let i = 0; i < 4; i++) { const k = i === 0 ? channel(g.dist + 400) : i === 1 ? ch : i === 2 ? channel(g.dist + 130) : here; tx = clamp(tx, k.c - k.h + m, k.c + k.h - m); }
      const near = isleAt(g.dist + 60) || isleAt(g.dist);
      if (near && Math.abs(tx - near.c) < near.w + m) tx = near.c + (p.x >= near.c ? 1 : -1) * (near.w + m);
      ctl.mx = clamp((tx - p.x) / 60, -1, 1);
      ctl.my = slow ? 0.7 : -0.25;
      ctl.fire = !hold;
      // spend a surge charge when the river ahead is crowded
      if (p.surge > 0 && hostile >= 3) { ctl.alt = true; ctl.altHit = true; }
    }

    // for testing: hand the jet a capsule's effect, or float one down the river ahead
    g.give = grant;
    g.floatCapsule = (type, x, ahead) => { const wy = g.dist + (ahead || 400), ch = channel(wy); dropCapsule(x === undefined ? ch.c : x, wy, type); };
    g.powers = POWERS;

    ensure(8);
    banner.show('TORRENT RUN', 'Sector 1', C.jet, 1.8);
    return { update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; }, summary: () => 'Reached sector ' + g.sector };
  }

  AG.games.push({
    id: 'torrent', title: 'Torrent Run', music: 'torrent',
    genre: 'River-run shooter',
    tagline: 'Thread the canyon, break the floodgates and fly over the fuel pontoons. Faster flying doubles every score.',
    accent: '#ff7a3d', accent2: '#7dfcff',
    controls: [['Steer', 'stick'], ['Throttle', 'stickY'], ['Fire', 'A'], ['Surge charge', 'B']],
    tips: 'Push up to boost: kills score double above 700 knots. Sink a gold supply skiff and fly through the capsule it spills.',
    create
  });
})();
