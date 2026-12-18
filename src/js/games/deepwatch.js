'use strict';
/* Deepwatch: a submarine rescue shooter. Pick up stranded crew, fight off what lives down there,
   and surface before the oxygen runs out. A full hold of four delivered at once is a clean sweep.
   Supply bubbles sink from the surface now and then, and a hunter sometimes leaves one behind. */
(function () {
  const { clamp, rand, randi, pick, chance, TAU, damp, lerp } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;

  const C = {
    sub: '#ffc247', light: '#bff6ff', ray: '#ff5fa2', hunter: '#ff4d4d', mine: '#ff9f1c',
    crew: '#8affc1', torp: '#e8fbff', water: '#39d7ff', skim: '#ff7b54'
  };
  const SURF = 178, FLOOR = 1012, HOLD = 4;
  const LANES = [330, 470, 610, 750, 890];

  /* supply bubbles. Three run on a timer (both tubes, the long lance, the swift screw); three are held:
     the air tank is a reserve that drains before the main tank, the hull plate takes one hit,
     and sonar bursts are spent with the secondary button. */
  const POWERS = {
    cross: { name: 'CROSSFIRE', sub: 'Tubes fire fore and aft', color: '#ff7ad9', time: 14 },
    lance: { name: 'LONG LANCE', sub: 'Faster, and runs straight through', color: '#b48cff', time: 12 },
    screw: { name: 'SWIFT SCREW', sub: 'Half as fast again', color: '#ffe45c', time: 12 },
    air: { name: 'AIR TANK', sub: 'Full tank and a reserve', color: '#7df0ff', time: 0 },
    plate: { name: 'HULL PLATE', sub: 'Takes one hit for you', color: '#6fa8ff', time: 0 },
    sonar: { name: 'SONAR BURST', sub: 'Stuns everything it sweeps', color: '#b6ff5c', time: 0 }
  };
  const TYPES = ['air', 'screw', 'cross', 'lance', 'plate', 'sonar'];
  const WEIGHT = [0, 0, 0, 0, 0, 0];
  const MAX_SONAR = 2, RESERVE = 0.5, STUN = 3.6;
  const PLATE_DASH = [34, 9], NODASH = [];

  /* a bubble's glyph, drawn in a 32 pixel box around the origin */
  function icon(c, type, col) {
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 4; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    if (type === 'cross') {
      c.moveTo(-14, 0); c.lineTo(14, 0); c.moveTo(-7, -7); c.lineTo(-14, 0); c.lineTo(-7, 7); c.moveTo(7, -7); c.lineTo(14, 0); c.lineTo(7, 7); c.stroke();
    } else if (type === 'lance') {
      c.moveTo(-15, 0); c.lineTo(15, 0); c.moveTo(8, -7); c.lineTo(15, 0); c.lineTo(8, 7);
      c.moveTo(-5, -13); c.lineTo(-5, -6); c.moveTo(-5, 6); c.lineTo(-5, 13); c.stroke();
    } else if (type === 'screw') {
      for (let i = 0; i < 3; i++) { const a = i / 3 * TAU - 0.5; c.moveTo(Math.cos(a) * 16, Math.sin(a) * 16); c.ellipse(Math.cos(a) * 8, Math.sin(a) * 8, 8, 4, a, 0, TAU); }
      c.lineWidth = 3; c.stroke(); c.beginPath(); c.arc(0, 0, 3.5, 0, TAU); c.fill();
    } else if (type === 'air') {
      c.lineWidth = 3.5; c.arc(-4, 4, 8, 0, TAU); c.moveTo(13, -7); c.arc(8, -7, 5, 0, TAU); c.stroke();
      c.beginPath(); c.arc(9, 9, 2.5, 0, TAU); c.fill();
    } else if (type === 'plate') {
      c.roundRect(-13, -11, 26, 22, 5); c.stroke();
      c.beginPath(); c.arc(-7, -5, 2, 0, TAU); c.arc(7, -5, 2, 0, TAU); c.arc(-7, 5, 2, 0, TAU); c.arc(7, 5, 2, 0, TAU); c.fill();
    } else {
      c.arc(-10, 9, 3.5, 0, TAU); c.fill();
      c.lineWidth = 3.5;
      for (let r = 10; r <= 24; r += 7) { c.beginPath(); c.arc(-10, 9, r, -1.4, -0.17); c.stroke(); }
    }
  }

  let seabed = null, spires = null, shore = null;
  function backdrops() {
    if (seabed) return;
    seabed = gfx.layer(W, 190, (c, w, h) => {
      const r = AG.u.rng(31);
      // two ridges of rock, the nearer one darker
      for (let layer = 0; layer < 2; layer++) {
        c.beginPath(); c.moveTo(0, h);
        let y = h - 60 - layer * -20;
        for (let x = 0; x <= w; x += 40) { y = clamp(y + (r() - 0.5) * 46, h - 150 + layer * 50, h - 34); c.lineTo(x, y); }
        c.lineTo(w, h); c.closePath();
        const rock = c.createLinearGradient(0, h - 150, 0, h);
        rock.addColorStop(0, layer ? '#06142a' : '#0a2444'); rock.addColorStop(1, layer ? '#01040c' : '#040e1e');
        c.fillStyle = rock; c.fill();
        c.strokeStyle = layer ? 'rgba(57,215,255,0.5)' : 'rgba(57,215,255,0.22)'; c.lineWidth = 3; c.stroke();
      }
      // glowing coral
      for (let i = 0; i < 46; i++) {
        const x = r() * w, y = h - 16 - r() * 46;
        c.fillStyle = pick(['rgba(255,95,162,0.8)', 'rgba(138,255,193,0.8)', 'rgba(255,194,71,0.8)']);
        c.beginPath(); c.arc(x, y, 2 + r() * 4, 0, TAU); c.fill();
      }
    });
    // far rock spires, hazy with distance: they give the water somewhere to go
    spires = gfx.layer(W, 520, (c, w, h) => {
      const r = AG.u.rng(77);
      for (let layer = 0; layer < 2; layer++) {
        c.fillStyle = layer ? 'rgba(4,22,48,0.6)' : 'rgba(6,34,66,0.42)';
        c.beginPath(); c.moveTo(0, h);
        let x = 0;
        while (x < w) {
          const bw = 70 + r() * 170, bh = (layer ? 90 : 170) + r() * (layer ? 190 : 300), lean = (r() - 0.5) * 40;
          c.lineTo(x, h - bh * 0.25); c.lineTo(x + bw * 0.3 + lean, h - bh); c.lineTo(x + bw * 0.52 + lean, h - bh * 0.92); c.lineTo(x + bw * 0.8, h - bh * 0.3);
          x += bw + r() * 60;
        }
        c.lineTo(w, h); c.closePath(); c.fill();
      }
      const haze = c.createLinearGradient(0, 0, 0, h);
      haze.addColorStop(0, 'rgba(0,0,0,1)'); haze.addColorStop(0.5, 'rgba(0,0,0,0.5)'); haze.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalCompositeOperation = 'destination-out'; c.fillStyle = haze; c.fillRect(0, 0, w, h * 0.55);
    });
    // the far shore under the night sky
    shore = gfx.layer(W, 80, (c, w, h) => {
      const r = AG.u.rng(5);
      c.fillStyle = '#120a2c';
      c.beginPath(); c.moveTo(0, h);
      let y = h - 16;
      for (let x = 0; x <= w; x += 30) { y = clamp(y + (r() - 0.5) * 16, h - 54, h - 6); c.lineTo(x, y); }
      c.lineTo(w, h); c.closePath(); c.fill();
      for (let i = 0; i < 26; i++) { c.fillStyle = r() < 0.5 ? 'rgba(255,214,150,0.7)' : 'rgba(255,122,217,0.6)'; c.fillRect(r() * w, h - 5 - r() * 10, 3, 3); }
    });
  }

  function create() {
    backdrops();
    const parts = new AG.Particles(700), pops = new AG.Popups(), banner = new AG.Banner();
    const plankton = [];
    for (let i = 0; i < 90; i++) plankton.push({ x: rand(W), y: rand(SURF, FLOOR), z: rand(0.3, 1), ph: rand(TAU) });
    const kelp = [];
    for (let i = 0; i < 16; i++) kelp.push({ x: rand(40, W - 40), h: rand(70, 190), ph: rand(TAU) });
    const stars = [];
    for (let i = 0; i < 46; i++) stars.push({ x: rand(W), y: rand(8, SURF - 40), z: rand(0.3, 1), ph: rand(TAU) });

    const g = {
      score: 0, over: false, lives: 3, round: 1, time: 0, phase: 'play', phaseT: 0,
      enemies: [], incoming: [], torps: [], shots: [], crew: [], mines: [], caps: [], skimmer: null, skimWarn: 0, skimDir: 1,
      laneT: LANES.map((_, i) => 1 + i * 0.7), crewT: 1, mineT: 9, surfT: 0, deliverT: 0, fullLoad: false, delivered: 0,
      capT: rand(10, 14), lastCap: '', dropCool: 0, sonarCool: 0, pickFx: 0, pickCol: '#fff', stats: {},
      ping: { on: false, x: 0, y: 0, r: 0, id: 0 },
      call: { t: 9, name: '', sub: '', color: '#fff' },
      alarmT: 0, nextLife: 5000,
      p: { x: W / 2, y: SURF + 10, vx: 0, vy: 0, face: 1, alive: true, respawn: 0, inv: 2, cool: 0, o2: 1, crew: 0, prop: 0,
        cross: 0, lance: 0, screw: 0, reserve: 0, plate: false, plateFx: 0, sonar: 0 }
    };
    const p = g.p;
    banner.show('DEEPWATCH', 'Bring the crew home', C.sub, 2);

    function addScore(n, x, y, color) {
      const v = n * g.round;
      g.score += v;
      if (x !== undefined) pops.add(x, y, v, color || '#fff');
      if (g.score >= g.nextLife) { g.nextLife += 10000; g.lives++; sfx.extra(); banner.show('EXTRA SUB', '', C.sub, 1.2); }
    }
    function bubbles(x, y, n, spread, color) {
      for (let i = 0; i < n; i++) parts.add({ x: x + rand(-spread, spread), y: y + rand(-spread, spread), vx: rand(-30, 30), vy: rand(-60, -160), g: -120, drag: 1, color: color || C.light, life: rand(0.6, 1.4), size: rand(3, 8), kind: 'bubble', minY: SURF + 6 });
    }
    /* drop the dead from a list without making a new one */
    function sweep(a) { let n = 0; for (let i = 0; i < a.length; i++) if (!a[i].dead && !a[i].gone) a[n++] = a[i]; a.length = n; }

    /* every arrival is announced at the edge of its lane a moment before it swims in */
    function spawnLane(i) { g.incoming.push({ lane: i, dir: chance(0.5) ? 1 : -1, t: 0.9 }); }
    function arrive(i, dir) {
      const y = LANES[i];
      const hunterOdds = clamp(0.12 + g.round * 0.07, 0, 0.5);
      if (chance(hunterOdds)) {
        g.enemies.push({ kind: 'hunter', x: dir > 0 ? -110 : W + 110, y, dir, speed: 160 + Math.min(g.round, 9) * 11, hw: 58, hh: 22, pts: 50, cool: rand(0.6, 1.6), ph: rand(TAU), stun: 0, ping: 0 });
      } else {
        const n = randi(1, Math.min(3, 1 + Math.floor(g.round / 2)));
        const speed = Math.min(440, 220 + g.round * 15 + rand(40));
        for (let k = 0; k < n; k++) g.enemies.push({ kind: 'ray', x: (dir > 0 ? -90 : W + 90) - dir * k * 140, y, y0: y, dir, speed, hw: 40, hh: 20, pts: 20, ph: rand(TAU) + k, stun: 0, ping: 0 });
      }
    }
    function spawnCrew() {
      const dir = chance(0.5) ? 1 : -1;
      g.crew.push({ x: dir > 0 ? -40 : W + 40, y: pick(LANES) + pick([-70, 70]) * (chance(0.5) ? 1 : 0), dir, t: rand(9), turn: 0 });
    }

    /* ---- supply bubbles ---- */
    function tally(k) { g.stats[k] = (g.stats[k] || 0) + 1; }      // what was picked up and used, for testing
    function rollPower() {
      // air, speed and the second tube from the start; the lance, the plate and the sonar are rarer until the later rounds
      const r = g.round;
      WEIGHT[0] = 3; WEIGHT[1] = 2.4; WEIGHT[2] = 2.4; WEIGHT[3] = r >= 2 ? 2.2 : 0.5; WEIGHT[4] = r >= 2 ? 1.2 + Math.min(r, 5) * 0.2 : 0.4; WEIGHT[5] = r >= 3 ? 1.6 : r === 2 ? 0.8 : 0.25;
      let sum = 0;
      for (let i = 0; i < TYPES.length; i++) { if (TYPES[i] === g.lastCap) WEIGHT[i] = 0; sum += WEIGHT[i]; }
      let roll = Math.random() * sum;
      for (let i = 0; i < TYPES.length; i++) { roll -= WEIGHT[i]; if (roll <= 0) return TYPES[i]; }
      return TYPES[0];
    }
    /* vy > 0 sinks from the surface to the sea bed, vy < 0 rises from a wreck and hangs under the surface */
    function dropCapsule(x, y, vy, type) {
      if (g.caps.length >= 3) return;
      type = POWERS[type] ? type : rollPower();
      g.lastCap = type; g.dropCool = 9;
      x = clamp(x, 140, W - 140);
      g.caps.push({ type, x, x0: x, y: clamp(y, SURF + 40, FLOOR - 70), vy, drift: (chance(0.5) ? 1 : -1) * rand(10, 22), t: 0, ph: rand(TAU), life: 17, dead: false });
    }
    function grant(type) {
      const pw = POWERS[type];
      if (!pw) return;
      let spare = false;
      if (type === 'cross' || type === 'lance' || type === 'screw') p[type] = pw.time;      // the same bubble again tops its timer back up
      else if (type === 'air') { p.o2 = 1; p.reserve = RESERVE; }
      else if (type === 'plate') { spare = p.plate; p.plate = true; p.plateFx = 1; }
      else if (type === 'sonar') { spare = p.sonar >= MAX_SONAR; p.sonar = Math.min(MAX_SONAR, p.sonar + 1); }
      tally(type);
      g.call.name = pw.name; g.call.sub = spare ? 'Already carried: bonus points' : pw.sub; g.call.color = pw.color; g.call.t = 0;
      g.pickFx = 1; g.pickCol = pw.color;
      pops.add(p.x, p.y - 84, pw.name, pw.color, 36);
      parts.ring(p.x, p.y, pw.color, 170, 0.5, 9); parts.ring(p.x, p.y, '#ffffff', 90, 0.3, 5);
      parts.burst(p.x, p.y, pw.color, 16, 420, { life: 0.5, size: 4, drag: 3 });
      bubbles(p.x, p.y, 10, 40, pw.color);
      sfx.power(); fx.flash(pw.color, 0.14); AG.input.rumble(0.3, 0.7, 180);
      addScore(spare ? 150 : 25);
    }
    function expire(type) {
      const pw = POWERS[type];
      pops.add(p.x, p.y - 80, pw.name + ' SPENT', '#d8e6f0', 26);
      parts.ring(p.x, p.y, pw.color, 90, 0.35, 4);
      if (!AG.demo) sfx.back();
    }
    /* count a timer down, ticking through its last three seconds */
    function runDown(v, dt) {
      const n = v - dt;
      if (n > 0 && n < 3 && Math.ceil(n) !== Math.ceil(v)) sfx.tick(980);
      return n;
    }
    /* the sonar burst: a ring that sweeps out from the sub, stuns what it passes, bursts torpedoes and turns the crew toward home */
    function sonar() {
      const col = POWERS.sonar.color, q = g.ping;
      p.sonar--; g.sonarCool = 0.8; tally('pinged');
      q.on = true; q.x = p.x; q.y = p.y; q.r = 40; q.id++;
      parts.ring(p.x, p.y, '#ffffff', 220, 0.4, 6);
      bubbles(p.x, p.y, 16, 50, col);
      AG.audio.tone({ type: 'sine', f: 1500, f2: 620, dur: 0.7, vol: 0.2 }); sfx.dash();
      fx.flash(col, 0.16); fx.shake(0.2); AG.input.rumble(0.6, 0.9, 320);
    }

    function killEnemy(e, silent) {
      e.dead = true;
      const col = e.kind === 'ray' ? C.ray : e.kind === 'hunter' ? C.hunter : C.skim;
      parts.burst(e.x, e.y, col, 20, 480, { life: 0.6, size: 5, drag: 3 });
      parts.ring(e.x, e.y, col, 80, 0.4, 5);
      bubbles(e.x, e.y, 10, 30);
      if (!silent) {
        addScore(e.pts, e.x, e.y - 34, col); sfx.boom((e.x / W) * 1.4 - 0.7); fx.shake(0.1); AG.input.rumble(0.15, 0.4, 60);
        // a skimmer always leaves its stores behind; a torpedoed hunter sometimes does, but never straight after another bubble
        if (e.kind === 'skimmer') dropCapsule(e.x, SURF + 60, 58);
        else if (e.kind === 'hunter' && g.dropCool <= 0 && chance(0.3)) dropCapsule(e.x, e.y, -42);
      }
    }
    function explodeMine(m, byPlayer) {
      m.dead = true;
      const R = 170;
      parts.burst(m.x, m.y, C.mine, 40, 760, { life: 0.8, size: 6, drag: 3 });
      parts.ring(m.x, m.y, C.mine, R, 0.5, 10); parts.ring(m.x, m.y, '#ffffff', R * 0.6, 0.3, 6);
      bubbles(m.x, m.y, 24, 60);
      sfx.bigBoom(); fx.shake(0.4); fx.flash(C.mine, 0.14); AG.input.rumble(0.7, 0.5, 260);
      if (byPlayer) addScore(30, m.x, m.y - 40, C.mine);
      let chain = 0;
      for (const e of g.enemies) if (!e.dead && Math.hypot(e.x - m.x, e.y - m.y) < R) { killEnemy(e, true); chain++; addScore(e.pts * 2, e.x, e.y - 34, C.mine); }
      for (const o of g.mines) if (!o.dead && o !== m && Math.hypot(o.x - m.x, o.y - m.y) < R) explodeMine(o, byPlayer);
      if (chain >= 2) pops.add(m.x, m.y - 90, 'CHAIN x' + chain, '#fff', 40);
      if (p.alive && Math.hypot(p.x - m.x, p.y - m.y) < 120) killPlayer('Caught in the blast');
    }

    /* hard: nothing can absorb it (an empty air tank) */
    function killPlayer(why, hard) {
      if (!p.alive || p.inv > 0) return;
      if (p.plate && !hard) {            // the hull plate takes it and is torn away
        const col = POWERS.plate.color;
        p.plate = false; p.inv = 1.5; tally('plated');
        parts.ring(p.x, p.y, col, 200, 0.5, 10); parts.ring(p.x, p.y, '#ffffff', 110, 0.3, 5);
        parts.burst(p.x, p.y, col, 30, 560, { life: 0.7, size: 5, drag: 3 });
        bubbles(p.x, p.y, 14, 44);
        pops.add(p.x, p.y - 80, 'HULL PLATE SPENT', col, 30);
        sfx.hit(0); sfx.bump(); fx.shake(0.35); fx.flash(col, 0.14); AG.input.rumble(0.7, 0.6, 220);
        return;
      }
      p.alive = false; p.respawn = 1.9; g.lives--;
      p.cross = p.lance = p.screw = 0; p.reserve = 0; p.plate = false;      // a lost sub takes its timed gear with it
      // anyone aboard swims free again
      for (let i = 0; i < p.crew; i++) g.crew.push({ x: p.x + rand(-40, 40), y: p.y + rand(-30, 30), dir: chance(0.5) ? 1 : -1, t: rand(9), turn: 0 });
      p.crew = 0; g.fullLoad = false;
      parts.burst(p.x, p.y, C.sub, 60, 820, { life: 1, size: 6, drag: 2.5 });
      parts.burst(p.x, p.y, '#ffffff', 20, 420, { life: 0.6, size: 4 });
      parts.ring(p.x, p.y, C.sub, 240, 0.7, 10);
      bubbles(p.x, p.y, 40, 50);
      sfx.bigBoom(); fx.shake(0.8); fx.flash('#ff4d4d', 0.3); fx.hitstop(0.09); AG.input.rumble(1, 0.8, 520);
      pops.add(p.x, p.y - 70, why, '#fff', 34);
      g.torps.length = 0;
      if (g.lives <= 0) { g.phase = 'gameover'; g.phaseT = 0; banner.show('SUB LOST', 'Depth round ' + g.round, C.hunter, 2.4); }
    }

    function fireShot(dir) {
      const lance = p.lance > 0;
      g.shots.push({ x: p.x + dir * 60, y: p.y + 6, dir, t: 0, lance, speed: lance ? 2400 : 1500, cross: p.cross > 0, dead: false });
    }

    function update(dt, ctl) {
      g.time += dt; g.phaseT += dt;
      parts.update(dt); pops.update(dt); banner.update(dt);
      g.call.t += dt; g.pickFx = Math.max(0, g.pickFx - dt * 2.2); g.sonarCool -= dt; g.dropCool -= dt;
      p.plateFx = Math.max(0, p.plateFx - dt * 2.5);
      const surfaced = p.alive && p.y < SURF + 34;

      /* ---- player ---- */
      if (p.alive) {
        const fast = p.screw > 0 ? 1.5 : 1;
        p.vx = damp(p.vx, ctl.mx * 650 * fast, fast > 1 ? 9 : 7, dt); p.vy = damp(p.vy, ctl.my * 480 * fast, fast > 1 ? 9 : 7, dt);
        p.x = clamp(p.x + p.vx * dt, 72, W - 72);
        p.y = clamp(p.y + p.vy * dt, SURF + 8, FLOOR - 62);
        if (Math.abs(ctl.mx) > 0.25) p.face = ctl.mx > 0 ? 1 : -1;
        p.cool -= dt; p.inv -= dt; p.prop += dt * (8 + Math.abs(p.vx) * 0.04) * fast;
        if (chance(dt * (4 + Math.abs(p.vx) * 0.02) * (fast > 1 ? 3 : 1))) bubbles(p.x - p.face * 62, p.y, 1, 6, fast > 1 ? POWERS.screw.color : undefined);

        // timed bubbles run down
        if (p.cross > 0) { p.cross = runDown(p.cross, dt); if (p.cross <= 0) { p.cross = 0; expire('cross'); } }
        if (p.lance > 0) { p.lance = runDown(p.lance, dt); if (p.lance <= 0) { p.lance = 0; expire('lance'); } }
        if (p.screw > 0) { p.screw = runDown(p.screw, dt); if (p.screw <= 0) { p.screw = 0; expire('screw'); } }

        if (ctl.fire && p.cool <= 0 && g.shots.length < (p.cross > 0 ? 4 : 2) && g.phase !== 'gameover') {
          p.cool = 0.3;
          fireShot(p.face);
          if (p.cross > 0) fireShot(-p.face);
          sfx.shootSoft((p.x / W) * 1.2 - 0.6); AG.input.rumble(0, 0.25, 40);
        }
        if (ctl.altHit && p.sonar > 0 && g.sonarCool <= 0 && g.phase !== 'gameover') sonar();

        // oxygen
        if (surfaced) {
          p.o2 = Math.min(1, p.o2 + dt * 0.85);
          g.surfT += dt;
          if (p.crew > 0) {
            g.deliverT -= dt;
            if (g.deliverT <= 0) {
              g.deliverT = 0.22; p.crew--; g.delivered++;
              addScore(200, p.x + rand(-30, 30), SURF - 30, C.crew);
              sfx.pickup(); AG.input.rumble(0.1, 0.4, 50);
              parts.burst(p.x, SURF, C.crew, 10, 300, { life: 0.5, size: 4, vy: -200 });
              if (p.crew === 0 && g.fullLoad) {
                g.fullLoad = false;
                const bonus = 1000 * g.round + Math.floor(p.o2 * 500);
                g.score += bonus; g.round++;
                banner.show('CLEAN SWEEP', 'Bonus ' + AG.u.fmt(bonus) + '  \u00b7  Depth round ' + g.round, C.crew, 2.4);
                sfx.clear(); AG.input.rumble(0.4, 0.8, 320); fx.flash(C.crew, 0.12);
              }
            }
          }
        } else {
          g.surfT = Math.max(0, g.surfT - dt * 0.5);
          const use = dt / (34 - Math.min(g.round, 8) * 1.6);
          if (p.reserve > 0) { p.reserve -= use; if (p.reserve <= 0) { p.reserve = 0; expire('air'); } }      // the reserve drains before the main tank
          else p.o2 -= use;
          if (p.o2 < 0.25) {
            g.alarmT -= dt;
            if (g.alarmT <= 0) { g.alarmT = 0.35 + p.o2 * 2; sfx.alarm(); AG.input.rumble(0.5, 0.2, 110); }
          }
          if (p.o2 <= 0) { p.o2 = 0; p.inv = 0; killPlayer('Out of oxygen', true); }
        }
      } else if (g.phase !== 'gameover') {
        p.respawn -= dt;
        if (p.respawn <= 0) {
          p.alive = true; p.inv = 2.6; p.x = W / 2; p.y = SURF + 10; p.vx = p.vy = 0; p.o2 = 1; g.surfT = 0;
          g.enemies.length = 0; g.incoming.length = 0; g.skimmer = null; g.skimWarn = 0;
        }
      }

      /* ---- spawning ---- */
      if (g.phase === 'play') {
        const gap = Math.max(1.5, 4.4 - g.round * 0.34);
        for (let i = 0; i < LANES.length; i++) {
          g.laneT[i] -= dt;
          if (g.laneT[i] <= 0) { spawnLane(i); g.laneT[i] = gap * rand(0.7, 1.4); }
        }
        for (const w of g.incoming) { w.t -= dt; if (w.t <= 0) { arrive(w.lane, w.dir); w.dead = true; } }
        sweep(g.incoming);
        g.crewT -= dt;
        if (g.crewT <= 0) { if (g.crew.length < 3) spawnCrew(); g.crewT = rand(2.8, 5); }
        if (g.round >= 2) {
          g.mineT -= dt;
          if (g.mineT <= 0) {
            if (g.mines.length < 3) g.mines.push({ x: rand(160, W - 160), y: FLOOR + 30, hover: rand(360, 860), t: 0, ph: rand(TAU) });
            g.mineT = rand(7, 12) * Math.max(0.5, 1 - g.round * 0.05);
          }
        }
        // a supply bubble is dropped through the surface every so often and sinks slowly across the lanes
        g.capT -= dt;
        if (g.capT <= 0) {
          g.capT = rand(21, 29);
          if (g.caps.length < 2) {
            const x = rand(240, W - 240);
            dropCapsule(x, SURF + 40, 58);
            parts.burst(x, SURF, '#ffffff', 14, 300, { life: 0.5, size: 4, vy: -160, g: 500 });
            bubbles(x, SURF + 50, 10, 24);
            sfx.splash();
          }
        }
        // loitering at the surface draws a skimmer
        if (!g.skimmer && g.skimWarn <= 0 && g.surfT > 3.2) { g.skimWarn = 1.3; g.skimDir = p.x > W / 2 ? 1 : -1; g.surfT = 0; AG.audio.tone({ type: 'square', f: 300, f2: 600, dur: 0.3, vol: 0.12 }); }
        if (g.skimWarn > 0) {
          g.skimWarn -= dt;
          if (g.skimWarn <= 0) g.skimmer = { kind: 'skimmer', x: g.skimDir > 0 ? -120 : W + 120, y: SURF - 4, dir: g.skimDir, hw: 70, hh: 20, pts: 150 };
        }
      }

      /* ---- the sonar ring ---- */
      const q = g.ping;
      if (q.on) {
        q.r += 1700 * dt;
        for (const e of g.enemies) if (!e.dead && e.ping !== q.id && Math.hypot(e.x - q.x, e.y - q.y) < q.r) {
          e.ping = q.id; e.stun = STUN;
          parts.ring(e.x, e.y, POWERS.sonar.color, 70, 0.4, 5);
        }
        for (const t of g.torps) if (!t.dead && Math.hypot(t.x - q.x, t.y - q.y) < q.r) { t.dead = true; parts.burst(t.x, t.y, C.hunter, 12, 320, { life: 0.4, size: 4 }); }
        for (const d of g.crew) if (d.ping !== q.id && Math.hypot(d.x - q.x, d.y - q.y) < q.r) { d.ping = q.id; d.dir = p.x >= d.x ? 1 : -1; d.turn = 2.6; d.called = 2.6; }
        if (q.r > 2300) q.on = false;
      }

      /* ---- enemies ---- */
      for (const e of g.enemies) {
        if (e.stun > 0) e.stun -= dt;          // stunned: it hangs where it is, and a hunter cannot fire
        else {
          e.x += e.dir * e.speed * dt;
          if (e.kind === 'ray') e.y = e.y0 + Math.sin(g.time * 3 + e.ph) * 14;
          else {
            e.cool -= dt;
            const ahead = (p.x - e.x) * e.dir;
            if (p.alive && e.cool <= 0 && Math.abs(p.y - e.y) < 56 && ahead > 80 && ahead < 1100 && e.x > 0 && e.x < W) {
              e.cool = Math.max(1.3, 2.6 - g.round * 0.12);
              g.torps.push({ x: e.x + e.dir * 60, y: e.y, dir: e.dir, speed: Math.min(820, 500 + g.round * 24), dead: false });
              AG.audio.tone({ type: 'sawtooth', f: 240, f2: 110, dur: 0.22, vol: 0.12, pan: (e.x / W) * 1.6 - 0.8 });
            }
            if (chance(dt * 6)) bubbles(e.x - e.dir * 60, e.y, 1, 5);
          }
        }
        if (e.x < -260 || e.x > W + 260) e.gone = true;
        if (p.alive && Math.abs(e.x - p.x) < e.hw + 46 && Math.abs(e.y - p.y) < e.hh + 18) { if (p.inv <= 0) { killEnemy(e, true); killPlayer(e.kind === 'ray' ? 'Rammed' : 'Collision'); } }
      }
      const k = g.skimmer;
      if (k) {
        k.x += k.dir * 430 * dt;
        if (chance(dt * 30)) parts.add({ x: k.x - k.dir * 60, y: SURF + rand(4), vx: -k.dir * 80, vy: rand(-90, -20), g: 300, color: '#ffffff', life: 0.4, size: 3, kind: 'dot' });
        if (p.alive && p.y < SURF + 52 && Math.abs(k.x - p.x) < 112) killPlayer('Run down at the surface');
        if (k.x < -200 || k.x > W + 200) g.skimmer = null;
      }
      for (const m of g.mines) {
        m.t += dt;
        if (m.y > m.hover) m.y -= 60 * dt;
        m.x += Math.sin(g.time * 0.8 + m.ph) * 14 * dt;
        if (m.t > 26) m.dead = true;
        if (!m.dead && p.alive && p.inv <= 0 && Math.hypot(m.x - p.x, m.y - p.y) < 62) explodeMine(m, false);
      }

      /* ---- player torpedoes ---- */
      for (const s of g.shots) {
        s.x += s.dir * s.speed * dt; s.t += dt;
        if (chance(dt * 50)) parts.add({ x: s.x - s.dir * 20, y: s.y + rand(-3, 3), vx: -s.dir * 60, vy: -30, color: s.lance ? POWERS.lance.color : C.light, life: 0.4, size: 3, kind: 'bubble' });
        if (s.x < -60 || s.x > W + 60) s.dead = true;
        // a lance carries on through whatever it hits; only a mine stops it
        for (const e of g.enemies) if (!e.dead && !s.dead && Math.abs(e.x - s.x) < e.hw + (s.lance ? 34 : 20) && Math.abs(e.y - s.y) < e.hh + 12) { killEnemy(e); if (!s.lance) s.dead = true; }
        for (const m of g.mines) if (!m.dead && !s.dead && Math.hypot(m.x - s.x, m.y - s.y) < 44) { s.dead = true; explodeMine(m, true); }
        if (k && !s.dead && g.skimmer && s.y < SURF + 44 && Math.abs(k.x - s.x) < 84) { if (!s.lance) s.dead = true; killEnemy(k); g.skimmer = null; }
        for (const t of g.torps) if (!t.dead && !s.dead && Math.abs(t.x - s.x) < 40 && Math.abs(t.y - s.y) < 18) { t.dead = true; if (!s.lance) s.dead = true; parts.burst(t.x, t.y, C.hunter, 12, 320, { life: 0.4, size: 4 }); sfx.hit(0); addScore(10, t.x, t.y - 24, '#fff'); }
      }
      /* ---- enemy torpedoes ---- */
      for (const t of g.torps) {
        t.x += t.dir * t.speed * dt;
        if (chance(dt * 40)) parts.add({ x: t.x - t.dir * 18, y: t.y, vx: 0, vy: -30, color: C.hunter, life: 0.35, size: 3, kind: 'dot' });
        if (t.x < -80 || t.x > W + 80) t.dead = true;
        if (!t.dead && p.alive && Math.abs(t.x - p.x) < 58 && Math.abs(t.y - p.y) < 24) { t.dead = true; killPlayer('Torpedoed'); }
      }

      /* ---- crew ---- */
      for (const d of g.crew) {
        d.t += dt; d.turn -= dt;
        if (d.called > 0) d.called -= dt;
        d.x += d.dir * 86 * dt;
        if (d.turn <= 0) for (const e of g.enemies) if (Math.abs(e.y - d.y) < 50 && Math.abs(e.x - d.x) < 110 && (e.x - d.x) * d.dir > 0) { d.dir = -d.dir; d.turn = 1.2; break; }
        if (d.x < -80 || d.x > W + 80) d.dead = true;
        if (p.alive && p.crew < HOLD && Math.abs(d.x - p.x) < 78 && Math.abs(d.y - p.y) < 46) {
          d.dead = true; p.crew++;
          sfx.pickup(); AG.input.rumble(0.1, 0.5, 70);
          parts.ring(d.x, d.y, C.crew, 70, 0.4, 5);
          addScore(50, d.x, d.y - 30, C.crew);
          if (p.crew === HOLD) { g.fullLoad = true; pops.add(p.x, p.y - 84, 'HOLD FULL: SURFACE', C.crew, 38); sfx.power(); }
        }
      }

      /* ---- supply bubbles: they sink or rise, sway on the current, and burst if nobody comes ---- */
      for (const b of g.caps) {
        b.t += dt;
        b.y += b.vy * dt;
        if (b.y > FLOOR - 70) { b.y = FLOOR - 70; b.vy = 0; } else if (b.y < SURF + 70 && b.vy < 0) { b.y = SURF + 70; b.vy = 0; }
        b.x0 += b.drift * dt;
        if (b.x0 < 140) { b.x0 = 140; b.drift = Math.abs(b.drift); } else if (b.x0 > W - 140) { b.x0 = W - 140; b.drift = -Math.abs(b.drift); }
        b.x = b.x0 + Math.sin(b.t * 1.2 + b.ph) * 54;
        if (chance(dt * 5)) parts.add({ x: b.x + rand(-14, 14), y: b.y - 34, vx: rand(-10, 10), vy: -70, g: -60, drag: 1, color: POWERS[b.type].color, life: 0.8, size: rand(2, 5), kind: 'bubble', minY: SURF + 6 });
        if (p.alive && Math.abs(b.x - p.x) < 84 && Math.abs(b.y - p.y) < 56) { b.dead = true; grant(b.type); }
        else if (b.t > b.life) { b.dead = true; bubbles(b.x, b.y, 14, 26, POWERS[b.type].color); parts.ring(b.x, b.y, POWERS[b.type].color, 60, 0.35, 4); }
      }

      sweep(g.enemies); sweep(g.shots); sweep(g.torps); sweep(g.crew); sweep(g.mines); sweep(g.caps);

      if (g.phase === 'gameover' && g.phaseT > 2.4) g.over = true;
    }

    /* ---- drawing ---- */
    function subPath(c) {
      c.beginPath();
      c.moveTo(-50, 0); c.quadraticCurveTo(-50, -22, -16, -22); c.lineTo(-8, -22); c.lineTo(-5, -40); c.lineTo(18, -40); c.lineTo(22, -22);
      c.quadraticCurveTo(56, -22, 62, 0); c.quadraticCurveTo(56, 22, 26, 22); c.lineTo(-16, 22); c.quadraticCurveTo(-50, 22, -50, 0); c.closePath();
      c.moveTo(-50, 0); c.lineTo(-68, -17); c.lineTo(-68, 17); c.closePath();
    }
    function drawCrew(c, x, y, t, dir, alpha) {
      c.save(); c.translate(x, y); c.scale(dir, 1); c.globalAlpha = alpha;
      const kick = Math.sin(t * 9) * 8;
      c.strokeStyle = C.crew; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(12, 0); c.lineTo(-10, 0); c.lineTo(-26, kick); c.moveTo(-10, 0); c.lineTo(-26, -kick); c.moveTo(6, 2); c.lineTo(18, 12); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(18, -2, 7, 0, TAU); c.fill();
      c.restore();
    }
    function drawCapsule(c, type, t, alpha) {
      const pw = POWERS[type], bob = 1 + Math.sin(t * 4.4) * 0.05;
      c.save(); c.globalAlpha = alpha;
      gfx.glow(c, 0, 0, 84 + Math.sin(t * 3.6) * 10, pw.color, 0.5);
      c.scale(bob, 2 - bob);
      // three arcs turning round the bubble
      c.save(); c.rotate(t * 1.1); c.strokeStyle = pw.color; c.lineWidth = 3; c.lineCap = 'round'; c.globalAlpha = alpha * 0.8;
      for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(0, 0, 45, i * TAU / 3, i * TAU / 3 + 1.1); c.stroke(); }
      c.restore();
      c.beginPath(); c.arc(0, 0, 34, 0, TAU); c.fillStyle = 'rgba(3,16,38,0.82)'; c.fill();
      gfx.neon(c, pw.color, 3.5, 0.2);
      // the sheen that makes it a bubble
      c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.arc(0, 0, 27, Math.PI * 1.08, Math.PI * 1.42); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.arc(19, 18, 3, 0, TAU); c.fill();
      icon(c, type, '#ffffff');
      c.restore();
    }
    /* one cell of the gear strip: what is running and how long it has left */
    function chip(c, x, y, type, left, total) {
      const pw = POWERS[type], low = left < 3;
      c.save();
      if (low && Math.sin(g.time * 16) > 0.2) c.globalAlpha = 0.45;
      c.beginPath(); c.roundRect(x, y, 200, 48, 10); c.fillStyle = 'rgba(2,8,22,0.74)'; c.fill();
      c.strokeStyle = pw.color; c.lineWidth = 2; c.globalAlpha *= 0.7; c.stroke(); c.globalAlpha /= 0.7;
      c.save(); c.translate(x + 25, y + 24); c.scale(0.78, 0.78); icon(c, type, pw.color); c.restore();
      gfx.text(c, pw.name, x + 48, y + 17, pw.name.length > 10 ? 16 : 18, pw.color, 'left', 'ui', 700);
      gfx.text(c, Math.ceil(left) + 's', x + 190, y + 17, 18, '#fff', 'right', 'ui', 700);
      c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(x + 48, y + 31, 142, 6);
      c.fillStyle = low ? '#ffffff' : pw.color; c.fillRect(x + 48, y + 31, 142 * clamp(left / total, 0, 1), 6);
      c.restore();
    }
    /* held gear: the hull plate, or the sonar bursts with the button that spends them */
    function heldChip(c, x, y, type, label, key) {
      const pw = POWERS[type];
      c.save();
      c.beginPath(); c.roundRect(x, y, 128, 48, 10); c.fillStyle = 'rgba(2,8,22,0.74)'; c.fill();
      c.strokeStyle = pw.color; c.lineWidth = 2; c.globalAlpha = 0.7; c.stroke(); c.globalAlpha = 1;
      c.save(); c.translate(x + 25, y + 24); c.scale(0.78, 0.78); icon(c, type, pw.color); c.restore();
      gfx.text(c, label, x + 48, y + 25, 22, '#fff', 'left', 'ui', 700);
      if (key) {
        c.beginPath(); c.arc(x + 104, y + 24, 15, 0, TAU); c.fillStyle = pw.color; c.globalAlpha = 0.9 + 0.1 * Math.sin(g.time * 5); c.fill(); c.globalAlpha = 1;
        gfx.text(c, key, x + 104, y + 25, 20, '#06140a', 'center', 'ui', 700);
      }
      c.restore();
    }

    function draw(c) {
      // night sky, stars, a low moon and the far shore
      const sky = c.createLinearGradient(0, 0, 0, SURF);
      sky.addColorStop(0, '#060318'); sky.addColorStop(0.7, '#24113f'); sky.addColorStop(1, '#3a1c58');
      c.fillStyle = sky; c.fillRect(-60, -60, W + 120, SURF + 60);
      c.fillStyle = '#fff';
      for (const s of stars) { c.globalAlpha = (0.25 + 0.5 * (0.5 + 0.5 * Math.sin(g.time * (0.8 + s.z) + s.ph))) * s.z; c.fillRect(s.x, s.y, 1.5 + s.z * 2, 1.5 + s.z * 2); }
      c.globalAlpha = 1;
      gfx.glow(c, 1500, 96, 170, '#ffcf96', 0.26);
      const moon = c.createRadialGradient(1488, 84, 4, 1500, 96, 36);
      moon.addColorStop(0, '#f2dcb4'); moon.addColorStop(0.65, '#d9ae78'); moon.addColorStop(1, '#a87a4c');
      c.fillStyle = moon; c.beginPath(); c.arc(1500, 96, 34, 0, TAU); c.fill();
      c.fillStyle = 'rgba(120,76,44,0.34)'; c.beginPath(); c.arc(1510, 106, 8, 0, TAU); c.fill(); c.beginPath(); c.arc(1490, 88, 5, 0, TAU); c.fill(); c.beginPath(); c.arc(1514, 84, 4, 0, TAU); c.fill();
      c.drawImage(shore, 0, SURF - 76);

      const sea = c.createLinearGradient(0, SURF, 0, H);
      sea.addColorStop(0, '#0a4166'); sea.addColorStop(0.3, '#052448'); sea.addColorStop(0.75, '#030d22'); sea.addColorStop(1, '#01050f');
      c.fillStyle = sea; c.fillRect(-60, SURF, W + 120, H - SURF + 60);
      // moonlight spilling into the water under the moon
      gfx.glow(c, 1500, SURF + 30, 330, '#ffcf96', 0.1);

      // light shafts
      c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = C.water;
      for (let i = 0; i < 7; i++) {
        const x = 140 + i * 290 + Math.sin(g.time * 0.25 + i * 1.7) * 60, w = 70 + (i % 3) * 40;
        c.globalAlpha = 0.028 + 0.016 * Math.sin(g.time * 0.6 + i);
        c.beginPath(); c.moveTo(x, SURF); c.lineTo(x + w, SURF); c.lineTo(x + w - 260, FLOOR); c.lineTo(x - 320, FLOOR); c.closePath(); c.fill();
      }
      c.restore();

      // far spires, then caustic light rippling just under the surface
      c.drawImage(spires, 0, H - 560);
      c.strokeStyle = 'rgba(160,236,255,0.09)'; c.lineWidth = 3; c.lineCap = 'round';
      for (let row = 0; row < 3; row++) {
        const y0 = SURF + 22 + row * 20;
        c.globalAlpha = 1 - row * 0.3;
        c.beginPath();
        for (let x = -60; x <= W + 60; x += 48) {
          const on = Math.sin(x * 0.021 + row * 2.1 + g.time * (0.7 + row * 0.2)) > 0.1;
          const y = y0 + Math.sin(x * 0.017 + g.time * 1.3 + row) * 6;
          if (on) { c.moveTo(x, y); c.lineTo(x + 34, y + Math.sin(x * 0.05 + g.time) * 3); }
        }
        c.stroke();
      }
      c.globalAlpha = 1;

      // plankton
      c.fillStyle = C.light;
      for (const s of plankton) {
        c.globalAlpha = 0.12 + 0.25 * s.z * (0.5 + 0.5 * Math.sin(g.time * 1.3 + s.ph));
        const x = (s.x + g.time * 12 * s.z) % W, y = s.y + Math.sin(g.time * 0.5 + s.ph) * 10;
        c.fillRect(x, y, 2 + s.z * 2, 2 + s.z * 2);
      }
      c.globalAlpha = 1;

      // kelp and seabed
      c.lineCap = 'round';
      for (const kp of kelp) {
        const sway = Math.sin(g.time * 0.9 + kp.ph) * 26;
        c.beginPath(); c.moveTo(kp.x, H - 30); c.quadraticCurveTo(kp.x + sway * 0.4, H - 30 - kp.h * 0.5, kp.x + sway, H - 30 - kp.h);
        c.strokeStyle = 'rgba(16,84,74,0.7)'; c.lineWidth = 9; c.stroke();
        c.strokeStyle = 'rgba(52,196,150,0.55)'; c.lineWidth = 3; c.stroke();
      }
      c.drawImage(seabed, 0, H - 190);

      // surface line
      c.beginPath();
      for (let x = -60; x <= W + 60; x += 30) { const y = SURF + Math.sin(x * 0.012 + g.time * 1.6) * 5 + Math.sin(x * 0.031 - g.time * 2.1) * 3; if (x === -60) c.moveTo(x, y); else c.lineTo(x, y); }
      c.strokeStyle = 'rgba(57,215,255,0.16)'; c.lineWidth = 16; c.stroke();
      c.strokeStyle = C.water; c.lineWidth = 4; c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.5; c.stroke();
      // the moon's glitter on the swell
      c.fillStyle = '#ffe2b8';
      for (let i = 0; i < 9; i++) { const x = 1500 + (i - 4) * 26 + Math.sin(g.time * 1.4 + i * 2.3) * 8; c.globalAlpha = 0.25 + 0.3 * (0.5 + 0.5 * Math.sin(g.time * 3 + i * 1.9)); c.fillRect(x - 8, SURF - 7 + Math.sin(x * 0.012 + g.time * 1.6) * 5, 16, 2.5); }
      c.globalAlpha = 1;

      // skimmer warning and skimmer
      if (g.skimWarn > 0 && Math.sin(g.time * 22) > 0) {
        const x = g.skimDir > 0 ? 60 : W - 60;
        gfx.text(c, g.skimDir > 0 ? '\u25b6' : '\u25c0', x, SURF - 34, 50, C.skim, 'center', 'ui');
        gfx.text(c, 'DIVE', x + g.skimDir * 90, SURF - 34, 30, C.skim, 'center', 'ui');
      }
      if (g.skimmer) {
        const k = g.skimmer;
        gfx.glow(c, k.x, k.y, 110, C.skim, 0.22);
        c.save(); c.translate(k.x, k.y); c.scale(k.dir, 1);
        c.beginPath(); c.moveTo(-70, -6); c.lineTo(46, -6); c.lineTo(74, -24); c.lineTo(56, 14); c.lineTo(-58, 14); c.closePath();
        c.moveTo(-30, -6); c.lineTo(-22, -30); c.lineTo(14, -30); c.lineTo(24, -6);
        gfx.neon(c, C.skim, 4, 0.3);
        c.restore();
      }

      // arrival warnings
      for (const w of g.incoming) {
        if (Math.sin(g.time * 26) < -0.2) continue;
        const x = w.dir > 0 ? 34 : W - 34, y = LANES[w.lane];
        c.beginPath(); c.moveTo(x - w.dir * 14, y - 20); c.lineTo(x + w.dir * 12, y); c.lineTo(x - w.dir * 14, y + 20);
        c.strokeStyle = C.ray; c.lineWidth = 6; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
      }

      // the sonar ring
      if (g.ping.on) {
        const q = g.ping, a = clamp(1 - q.r / 2300, 0, 1);
        c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = POWERS.sonar.color;
        c.globalAlpha = a * 0.9; c.lineWidth = 10; c.beginPath(); c.arc(q.x, q.y, q.r, 0, TAU); c.stroke();
        c.globalAlpha = a * 0.35; c.lineWidth = 34; c.stroke();
        if (q.r > 160) { c.globalAlpha = a * 0.5; c.lineWidth = 4; c.beginPath(); c.arc(q.x, q.y, q.r - 130, 0, TAU); c.stroke(); }
        c.restore();
      }

      // crew
      for (const d of g.crew) {
        drawCrew(c, d.x, d.y + Math.sin(d.t * 2) * 6, d.t, d.dir, 1);
        if (Math.sin(d.t * 5) > 0.2) gfx.glow(c, d.x, d.y - 16, 26, C.crew, 0.8);
        if (d.called > 0) { c.strokeStyle = POWERS.sonar.color; c.lineWidth = 3; c.globalAlpha = clamp(d.called, 0, 1) * 0.8; c.beginPath(); c.arc(d.x, d.y, 34 + Math.sin(d.t * 8) * 4, 0, TAU); c.stroke(); c.globalAlpha = 1; }
      }

      // supply bubbles
      for (const b of g.caps) {
        const left = b.life - b.t, a = left < 3 ? (Math.sin(g.time * 18) > 0 ? 0.35 : 0.9) : Math.min(1, b.t * 3);
        c.save(); c.translate(b.x, b.y); drawCapsule(c, b.type, b.t + b.ph, a); c.restore();
      }

      // mines
      for (const m of g.mines) {
        const pulse = 0.5 + 0.5 * Math.sin(g.time * 5 + m.ph), fade = clamp((26 - m.t) / 2, 0, 1);
        c.save(); c.translate(m.x, m.y); c.globalAlpha = fade;
        gfx.glow(c, 0, 0, 70 + pulse * 20, C.mine, 0.4);
        c.beginPath(); c.arc(0, 0, 26, 0, TAU);
        for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + g.time * 0.5; c.moveTo(Math.cos(a) * 26, Math.sin(a) * 26); c.lineTo(Math.cos(a) * 40, Math.sin(a) * 40); }
        gfx.neon(c, C.mine, 4, 0.25);
        c.fillStyle = pulse > 0.6 ? '#fff' : C.mine; c.beginPath(); c.arc(0, 0, 8, 0, TAU); c.fill();
        c.restore();
      }

      // enemies
      for (const e of g.enemies) {
        const stunned = e.stun > 0, base = e.kind === 'ray' ? C.ray : C.hunter;
        // a stunned one goes dull and flickers back toward its own colour as the stun wears off
        const col = stunned && (e.stun > 0.8 || Math.sin(g.time * 24) > 0) ? '#7f93a8' : base;
        gfx.glow(c, e.x, e.y, 70, base, stunned ? 0.06 : 0.16);
        c.save(); c.translate(e.x, e.y); c.scale(e.dir, 1);
        if (e.kind === 'ray') {
          const flap = stunned ? 4 : Math.sin(g.time * 7 + e.ph) * 14;
          c.beginPath();
          c.moveTo(42, 0); c.quadraticCurveTo(10, -10, -6, -26 - flap); c.lineTo(-22, -4); c.lineTo(-58, 0); c.lineTo(-22, 4); c.lineTo(-6, 26 + flap); c.quadraticCurveTo(10, 10, 42, 0); c.closePath();
          gfx.neon(c, col, 4, 0.22);
          c.fillStyle = '#fff'; c.beginPath(); c.arc(22, -2, 4, 0, TAU); c.fill();
        } else {
          c.beginPath();
          c.moveTo(62, 0); c.lineTo(40, -18); c.lineTo(8, -18); c.lineTo(2, -36); c.lineTo(-18, -36); c.lineTo(-22, -18); c.lineTo(-48, -18); c.lineTo(-62, 0); c.lineTo(-48, 18); c.lineTo(40, 18); c.closePath();
          c.moveTo(-62, 0); c.lineTo(-76, -14); c.moveTo(-62, 0); c.lineTo(-76, 14);
          gfx.neon(c, col, 4, 0.22);
          c.fillStyle = !stunned && e.cool < 0.5 ? '#fff' : col; c.fillRect(30, -5, 14, 8);
        }
        c.restore();
        if (stunned) {
          c.save(); c.translate(e.x, e.y - e.hh - 26); c.rotate(g.time * 5);
          c.strokeStyle = POWERS.sonar.color; c.lineWidth = 3; c.lineCap = 'round'; c.globalAlpha = clamp(e.stun, 0, 1);
          c.beginPath(); c.arc(0, 0, 11, 0, 2); c.stroke(); c.beginPath(); c.arc(0, 0, 11, Math.PI, Math.PI + 2); c.stroke();
          c.restore();
        }
      }

      // torpedoes
      for (const t of g.torps) {
        gfx.glow(c, t.x, t.y, 30, C.hunter, 0.7);
        c.fillStyle = '#ffd0d0'; c.beginPath(); c.roundRect(t.x - 20, t.y - 5, 40, 10, 5); c.fill();
      }
      for (const s of g.shots) {
        if (s.lance) {
          gfx.glow(c, s.x, s.y, 50, POWERS.lance.color, 0.9);
          c.fillStyle = POWERS.lance.color; c.globalAlpha = 0.5; c.beginPath(); c.roundRect(s.x - (s.dir > 0 ? 96 : 0), s.y - 3, 96, 6, 3); c.fill(); c.globalAlpha = 1;
          c.fillStyle = '#fff'; c.beginPath(); c.moveTo(s.x + s.dir * 34, s.y); c.lineTo(s.x - s.dir * 30, s.y - 5); c.lineTo(s.x - s.dir * 30, s.y + 5); c.closePath(); c.fill();
        } else {
          gfx.glow(c, s.x, s.y, 36, s.cross ? POWERS.cross.color : C.water, 0.8);
          c.fillStyle = '#fff'; c.beginPath(); c.roundRect(s.x - 22, s.y - 4, 44, 8, 4); c.fill();
        }
      }

      // the sub
      if (p.alive && (p.inv <= 0 || Math.sin(g.time * 30) > -0.3)) {
        const bob = Math.sin(g.time * 2.2) * 3, tilt = clamp(p.vy / 480, -1, 1) * 0.14, fast = p.screw > 0;
        // headlight cone, clipped so it never shines above the waterline
        c.save();
        c.beginPath(); c.rect(-60, SURF + 4, W + 120, H); c.clip();
        c.translate(p.x, p.y + bob); c.scale(p.face, 1); c.rotate(tilt);
        const cone = c.createLinearGradient(60, 0, 520, 0);
        cone.addColorStop(0, 'rgba(191,246,255,0.22)'); cone.addColorStop(1, 'rgba(191,246,255,0)');
        c.globalCompositeOperation = 'lighter'; c.fillStyle = cone;
        c.beginPath(); c.moveTo(58, -6); c.lineTo(520, -110); c.lineTo(520, 120); c.lineTo(58, 8); c.closePath(); c.fill();
        c.restore();
        if (g.pickFx > 0) gfx.glow(c, p.x, p.y, 120 + (1 - g.pickFx) * 150, g.pickCol, g.pickFx * 0.8);
        c.save(); c.translate(p.x, p.y + bob); c.scale(p.face, 1); c.rotate(tilt);
        if (fast) {            // the swift screw churns a bright wash behind
          c.strokeStyle = POWERS.screw.color; c.lineWidth = 3; c.lineCap = 'round';
          for (let i = 0; i < 4; i++) { const yy = -15 + i * 10, l = 30 + ((g.time * 260 + i * 37) % 60); c.globalAlpha = 0.55 - (l - 30) / 110; c.beginPath(); c.moveTo(-78 - l * 0.4, yy); c.lineTo(-78 - l * 1.4, yy); c.stroke(); }
          c.globalAlpha = 1;
        }
        if (p.reserve > 0) {   // the air tank slung under the hull, emptying as it is used
          c.beginPath(); c.roundRect(-30, 24, 54, 13, 6); c.fillStyle = 'rgba(3,16,38,0.8)'; c.fill();
          c.strokeStyle = POWERS.air.color; c.lineWidth = 3; c.stroke();
          c.fillStyle = POWERS.air.color; c.beginPath(); c.roundRect(-27, 27, 48 * clamp(p.reserve / RESERVE, 0, 1), 7, 3); c.fill();
        }
        subPath(c);
        const hull = c.createLinearGradient(0, -40, 0, 24);
        hull.addColorStop(0, 'rgba(120,84,20,0.75)'); hull.addColorStop(1, 'rgba(34,20,4,0.75)');
        c.fillStyle = hull; c.fill();
        gfx.neon(c, C.sub, 4, 0.12);
        c.strokeStyle = 'rgba(255,240,200,0.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-34, -15); c.quadraticCurveTo(10, -19, 44, -11); c.stroke();
        c.fillStyle = C.light; c.beginPath(); c.arc(30, -2, 7, 0, TAU); c.arc(8, -2, 6, 0, TAU); c.arc(-14, -2, 6, 0, TAU); c.fill();
        c.strokeStyle = fast ? POWERS.screw.color : '#fff'; c.lineWidth = fast ? 4 : 3; const pr = Math.sin(p.prop) * (fast ? 21 : 16);
        c.beginPath(); c.moveTo(-72, -pr); c.lineTo(-72, pr); c.stroke();
        if (p.cross > 0) {     // a second tube at the stern, lit like the bow
          c.fillStyle = POWERS.cross.color; c.fillRect(-66, 5, 22, 7); c.fillRect(44, 5, 20, 7);
          c.fillStyle = '#fff'; c.beginPath(); c.arc(-68, 8.5, 3.5, 0, TAU); c.arc(65, 8.5, 3.5, 0, TAU); c.fill();
        }
        if (p.lance > 0) {     // the lance rides on the bow
          c.beginPath(); c.moveTo(56, -6); c.lineTo(104, 0); c.lineTo(56, 6); c.closePath(); c.fillStyle = POWERS.lance.color; c.fill();
          c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(62, 0); c.lineTo(100, 0); c.stroke();
        }
        if (p.sonar > 0) {     // the sonar dish on the tower, one ring for each burst carried
          c.strokeStyle = POWERS.sonar.color; c.lineWidth = 3; c.lineCap = 'round';
          for (let i = 0; i < p.sonar; i++) { c.globalAlpha = 0.5 + 0.5 * Math.sin(g.time * 6 - i * 1.4); c.beginPath(); c.arc(6, -44, 9 + i * 8, Math.PI * 1.15, Math.PI * 1.85); c.stroke(); }
          c.globalAlpha = 1; c.fillStyle = POWERS.sonar.color; c.beginPath(); c.arc(6, -44, 4, 0, TAU); c.fill();
        }
        if (p.plate) {         // plating bolted round the hull
          const col = POWERS.plate.color, s = 1.16 + p.plateFx * 0.3;
          c.save(); c.scale(s, 1.3 + p.plateFx * 0.3);
          c.beginPath(); c.moveTo(-50, 0); c.quadraticCurveTo(-50, -22, -16, -22); c.lineTo(22, -22); c.quadraticCurveTo(56, -22, 62, 0); c.quadraticCurveTo(56, 22, 26, 22); c.lineTo(-16, 22); c.quadraticCurveTo(-50, 22, -50, 0); c.closePath();
          c.restore();
          c.globalAlpha = 0.1; c.fillStyle = col; c.fill();
          c.globalAlpha = 0.9; c.strokeStyle = col; c.lineWidth = 4; c.setLineDash(PLATE_DASH); c.lineDashOffset = -g.time * 30; c.stroke(); c.setLineDash(NODASH);
          c.globalAlpha = 1;
        }
        c.restore();
        gfx.glow(c, p.x, p.y, 110, C.sub, 0.2);
        if (p.plate) gfx.glow(c, p.x, p.y, 140, POWERS.plate.color, 0.2);
      }

      parts.draw(c); pops.draw(c);
      if (AG.demo) return;

      // soft shade behind the read-outs along the bottom
      const bot = c.createLinearGradient(0, H - 120, 0, H);
      bot.addColorStop(0, 'rgba(1,4,12,0)'); bot.addColorStop(1, 'rgba(1,4,12,0.72)');
      c.fillStyle = bot; c.fillRect(-60, H - 120, W + 120, 180);

      AG.hud(c, {
        score: g.score, best: AG.scores.get('deep'), lives: g.lives, label: 'DEPTH ROUND ' + g.round, accent: C.sub,
        mult: g.round,
        lifeIcon(k) { k.scale(0.34, 0.34); subPath(k); k.fillStyle = C.sub; k.fill(); }
      });
      AG.gauge(c, 810, H - 62, 410, 22, p.o2, C.water, 'OXYGEN', p.o2 < 0.25 && p.alive);
      if (p.reserve > 0) {     // the reserve sits on top of the main tank, to the same scale
        const w = 410 * p.reserve;
        c.fillStyle = 'rgba(2,8,22,0.7)'; c.fillRect(808, H - 86, 410 * RESERVE + 4, 12);
        c.fillStyle = POWERS.air.color; c.fillRect(810, H - 84, w, 8);
        gfx.text(c, 'RESERVE', 810 + 410 * RESERVE + 14, H - 79, 18, POWERS.air.color, 'left', 'ui', 700);
      }
      for (let i = 0; i < HOLD; i++) drawCrew(c, 1290 + i * 62, H - 50, i < p.crew ? g.time : 0, 1, i < p.crew ? 1 : 0.22);

      // the gear strip: timed bubbles on the left with their clocks, held gear on the right
      let px = 64;
      if (p.cross > 0) { chip(c, px, H - 76, 'cross', p.cross, POWERS.cross.time); px += 208; }
      if (p.lance > 0) { chip(c, px, H - 76, 'lance', p.lance, POWERS.lance.time); px += 208; }
      if (p.screw > 0) { chip(c, px, H - 76, 'screw', p.screw, POWERS.screw.time); px += 208; }
      let hx = W - 64 - 128;
      if (p.sonar > 0) { heldChip(c, hx, H - 76, 'sonar', 'x' + p.sonar, AG.settings.prompts === 'keys' ? 'X' : 'B'); hx -= 136; }
      if (p.plate) heldChip(c, hx, H - 76, 'plate', 'READY', '');

      // the callout that names a bubble as it is picked up, up in the sky where it covers nothing
      const q = g.call;
      if (q.t < 1.9) {
        const a = clamp(Math.min(q.t * 7, (1.9 - q.t) * 3), 0, 1), pop = 1 + Math.max(0, 0.14 - q.t) * 2.4;
        c.globalAlpha = a * 0.3; gfx.text(c, q.name, W / 2, 111, 40 * pop, q.color, 'center', 'display');
        c.globalAlpha = a; gfx.text(c, q.name, W / 2, 106, 40 * pop, '#fff', 'center', 'display');
        gfx.text(c, q.sub, W / 2, 146, 24, q.color, 'center', 'ui', 700);
        c.globalAlpha = 1;
      }
      banner.draw(c);
    }

    /* attract-mode pilot: fetch crew, avoid what is coming down the lane, surface for air, and take a supply bubble when there is air to spare */
    function ai(ctl) {
      ctl.mx = 0; ctl.my = 0; ctl.fire = false;
      if (!p.alive) return;
      const surfaced = p.y < SURF + 34;
      let tx = p.x, ty = p.y, urgent = false;
      if (p.o2 < 0.4 || p.crew >= HOLD || (surfaced && (p.o2 < 0.97 || p.crew > 0))) { ty = SURF; urgent = true; }
      else {
        let best = 1e9, tgt = null;
        for (const d of g.crew) { const dd = Math.abs(d.x - p.x) + Math.abs(d.y - p.y) * 1.5; if (dd < best && d.x > 80 && d.x < W - 80) { best = dd; tgt = d; } }
        // a bubble is worth the trip if it is no further than the nearest swimmer, or there is nobody to fetch
        if (p.o2 + p.reserve > 0.55) for (const b of g.caps) { const dd = Math.abs(b.x - p.x) + Math.abs(b.y - p.y) * 1.5 - 160; if (dd < best && b.life - b.t > 1.5) { best = dd; tgt = b; } }
        if (tgt) { tx = tgt.x; ty = tgt.y; }
        else { tx = W / 2 + Math.sin(g.time * 0.5) * 560; ty = 400; }
      }
      ctl.mx = clamp((tx - p.x) / 90, -1, 1); ctl.my = clamp((ty - p.y) / 60, -1, 1);
      // threats: step out of a lane something is coming down, and shoot what is in front
      let push = 0, close = 0;
      for (const e of g.enemies) {
        const dy = e.y - p.y, closing = (p.x - e.x) * e.dir;
        if (Math.abs(dy) < 74 && closing > -60 && closing < 420) {
          if (closing < 300) { push += (dy > 0 ? -1 : 1) * (1.4 - Math.abs(dy) / 74); if (e.stun <= 0) close++; }
          if (Math.abs(dy) < 34) { ctl.fire = true; if ((e.x - p.x) * p.face < 0 && !urgent && p.cross <= 0) ctl.mx = e.x > p.x ? 1 : -1; }
        }
      }
      for (const t of g.torps) {
        const dy = t.y - p.y, closing = (p.x - t.x) * t.dir;
        if (Math.abs(dy) < 74 && closing > -60 && closing < 420) { push += (dy > 0 ? -1 : 1) * (1.4 - Math.abs(dy) / 74); if (closing < 260 && Math.abs(dy) < 44) close += 2; }
      }
      for (const m of g.mines) { const d = Math.hypot(m.x - p.x, m.y - p.y); if (d < 190) { ctl.mx = clamp(ctl.mx + (p.x - m.x) / d * 1.5, -1, 1); push += (p.y - m.y) / d * 1.5; } }
      if (g.skimmer && p.y < SURF + 120) push += 2;
      if (g.skimWarn > 0 && surfaced) push += 2;
      if (push) ctl.my = clamp(ctl.my * 0.4 + push, -1, 1);
      // spend a sonar burst when the lane is closing in
      if (p.sonar > 0 && close >= 2) { ctl.alt = true; ctl.altHit = true; }
    }

    // for testing: hand the sub a bubble's effect, or put one in the water
    g.give = grant;
    g.floatCapsule = (type, x, y, vy) => dropCapsule(x === undefined ? W / 2 : x, y === undefined ? 500 : y, vy === undefined ? 58 : vy, type);
    g.powers = POWERS;

    return { update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; }, summary: () => 'Depth round ' + g.round + ' \u00b7 ' + g.delivered + ' crew home' };
  }

  AG.games.push({
    id: 'deep', title: 'Deepwatch', music: 'deep',
    genre: 'Submarine rescue',
    tagline: 'Crew are stranded in the dark. Bring four home at a time, and surface before the oxygen runs out.',
    accent: '#ffc247', accent2: '#39d7ff',
    controls: [['Steer', 'stick'], ['Torpedo', 'A'], ['Sonar burst', 'B']],
    tips: 'Shooting a mine takes out everything near it. Supply bubbles sink from the surface: swim through one before it bursts.',
    create
  });
})();
