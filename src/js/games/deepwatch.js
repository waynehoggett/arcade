'use strict';
/* Deepwatch: a submarine rescue shooter. Pick up stranded crew, fight off what lives down there,
   and surface before the oxygen runs out. A full hold of four delivered at once is a clean sweep. */
(function () {
  const { clamp, rand, randi, pick, chance, TAU, damp, lerp } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;

  const C = {
    sub: '#ffc247', light: '#bff6ff', ray: '#ff5fa2', hunter: '#ff4d4d', mine: '#ff9f1c',
    crew: '#8affc1', torp: '#e8fbff', water: '#39d7ff', skim: '#ff7b54'
  };
  const SURF = 178, FLOOR = 1012, HOLD = 4;
  const LANES = [330, 470, 610, 750, 890];

  let seabed = null;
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
        c.fillStyle = layer ? '#030a18' : '#06162b'; c.fill();
        c.strokeStyle = layer ? 'rgba(57,215,255,0.5)' : 'rgba(57,215,255,0.22)'; c.lineWidth = 3; c.stroke();
      }
      // glowing coral
      for (let i = 0; i < 46; i++) {
        const x = r() * w, y = h - 16 - r() * 46;
        c.fillStyle = pick(['rgba(255,95,162,0.8)', 'rgba(138,255,193,0.8)', 'rgba(255,194,71,0.8)']);
        c.beginPath(); c.arc(x, y, 2 + r() * 4, 0, TAU); c.fill();
      }
    });
  }

  function create() {
    backdrops();
    const parts = new AG.Particles(700), pops = new AG.Popups(), banner = new AG.Banner();
    const plankton = [];
    for (let i = 0; i < 90; i++) plankton.push({ x: rand(W), y: rand(SURF, FLOOR), z: rand(0.3, 1), ph: rand(TAU) });
    const kelp = [];
    for (let i = 0; i < 16; i++) kelp.push({ x: rand(40, W - 40), h: rand(70, 190), ph: rand(TAU) });

    const g = {
      score: 0, over: false, lives: 3, round: 1, time: 0, phase: 'play', phaseT: 0,
      enemies: [], incoming: [], torps: [], shots: [], crew: [], mines: [], skimmer: null, skimWarn: 0, skimDir: 1,
      laneT: LANES.map((_, i) => 1 + i * 0.7), crewT: 1, mineT: 9, surfT: 0, deliverT: 0, fullLoad: false, delivered: 0,
      alarmT: 0, nextLife: 5000,
      p: { x: W / 2, y: SURF + 10, vx: 0, vy: 0, face: 1, alive: true, respawn: 0, inv: 2, cool: 0, o2: 1, crew: 0, prop: 0 }
    };
    const p = g.p;
    banner.show('DEEPWATCH', 'Bring the crew home', C.sub, 2);

    function addScore(n, x, y, color) {
      const v = n * g.round;
      g.score += v;
      if (x !== undefined) pops.add(x, y, v, color || '#fff');
      if (g.score >= g.nextLife) { g.nextLife += 10000; g.lives++; sfx.extra(); banner.show('EXTRA SUB', '', C.sub, 1.2); }
    }
    function bubbles(x, y, n, spread) {
      for (let i = 0; i < n; i++) parts.add({ x: x + rand(-spread, spread), y: y + rand(-spread, spread), vx: rand(-30, 30), vy: rand(-60, -160), g: -120, drag: 1, color: C.light, life: rand(0.6, 1.4), size: rand(3, 8), kind: 'bubble', minY: SURF + 6 });
    }

    /* every arrival is announced at the edge of its lane a moment before it swims in */
    function spawnLane(i) { g.incoming.push({ lane: i, dir: chance(0.5) ? 1 : -1, t: 0.9 }); }
    function arrive(i, dir) {
      const y = LANES[i];
      const hunterOdds = clamp(0.12 + g.round * 0.07, 0, 0.5);
      if (chance(hunterOdds)) {
        g.enemies.push({ kind: 'hunter', x: dir > 0 ? -110 : W + 110, y, dir, speed: 160 + Math.min(g.round, 9) * 11, hw: 58, hh: 22, pts: 50, cool: rand(0.6, 1.6), ph: rand(TAU) });
      } else {
        const n = randi(1, Math.min(3, 1 + Math.floor(g.round / 2)));
        const speed = Math.min(440, 220 + g.round * 15 + rand(40));
        for (let k = 0; k < n; k++) g.enemies.push({ kind: 'ray', x: (dir > 0 ? -90 : W + 90) - dir * k * 140, y, y0: y, dir, speed, hw: 40, hh: 20, pts: 20, ph: rand(TAU) + k });
      }
    }
    function spawnCrew() {
      const dir = chance(0.5) ? 1 : -1;
      g.crew.push({ x: dir > 0 ? -40 : W + 40, y: pick(LANES) + pick([-70, 70]) * (chance(0.5) ? 1 : 0), dir, t: rand(9), turn: 0 });
    }

    function killEnemy(e, silent) {
      e.dead = true;
      const col = e.kind === 'ray' ? C.ray : e.kind === 'hunter' ? C.hunter : C.skim;
      parts.burst(e.x, e.y, col, 20, 480, { life: 0.6, size: 5, drag: 3 });
      parts.ring(e.x, e.y, col, 80, 0.4, 5);
      bubbles(e.x, e.y, 10, 30);
      if (!silent) { addScore(e.pts, e.x, e.y - 34, col); sfx.boom((e.x / W) * 1.4 - 0.7); fx.shake(0.1); AG.input.rumble(0.15, 0.4, 60); }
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

    function killPlayer(why) {
      if (!p.alive || p.inv > 0) return;
      p.alive = false; p.respawn = 1.9; g.lives--;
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

    function update(dt, ctl) {
      g.time += dt; g.phaseT += dt;
      parts.update(dt); pops.update(dt); banner.update(dt);
      const surfaced = p.alive && p.y < SURF + 34;

      /* ---- player ---- */
      if (p.alive) {
        p.vx = damp(p.vx, ctl.mx * 650, 7, dt); p.vy = damp(p.vy, ctl.my * 480, 7, dt);
        p.x = clamp(p.x + p.vx * dt, 72, W - 72);
        p.y = clamp(p.y + p.vy * dt, SURF + 8, FLOOR - 62);
        if (Math.abs(ctl.mx) > 0.25) p.face = ctl.mx > 0 ? 1 : -1;
        p.cool -= dt; p.inv -= dt; p.prop += dt * (8 + Math.abs(p.vx) * 0.04);
        if (chance(dt * (4 + Math.abs(p.vx) * 0.02))) bubbles(p.x - p.face * 62, p.y, 1, 6);

        if (ctl.fire && p.cool <= 0 && g.shots.length < 2 && g.phase !== 'gameover') {
          p.cool = 0.3;
          g.shots.push({ x: p.x + p.face * 60, y: p.y + 6, dir: p.face, t: 0 });
          sfx.shootSoft((p.x / W) * 1.2 - 0.6); AG.input.rumble(0, 0.25, 40);
        }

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
          p.o2 -= dt / (34 - Math.min(g.round, 8) * 1.6);
          if (p.o2 < 0.25) {
            g.alarmT -= dt;
            if (g.alarmT <= 0) { g.alarmT = 0.35 + p.o2 * 2; sfx.alarm(); AG.input.rumble(0.5, 0.2, 110); }
          }
          if (p.o2 <= 0) { p.o2 = 0; p.inv = 0; killPlayer('Out of oxygen'); }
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
        for (const w of g.incoming) { w.t -= dt; if (w.t <= 0) arrive(w.lane, w.dir); }
        g.incoming = g.incoming.filter(w => w.t > 0);
        g.crewT -= dt;
        if (g.crewT <= 0) { if (g.crew.length < 3) spawnCrew(); g.crewT = rand(2.8, 5); }
        if (g.round >= 2) {
          g.mineT -= dt;
          if (g.mineT <= 0) {
            if (g.mines.length < 3) g.mines.push({ x: rand(160, W - 160), y: FLOOR + 30, hover: rand(360, 860), t: 0, ph: rand(TAU) });
            g.mineT = rand(7, 12) * Math.max(0.5, 1 - g.round * 0.05);
          }
        }
        // loitering at the surface draws a skimmer
        if (!g.skimmer && g.skimWarn <= 0 && g.surfT > 3.2) { g.skimWarn = 1.3; g.skimDir = p.x > W / 2 ? 1 : -1; g.surfT = 0; AG.audio.tone({ type: 'square', f: 300, f2: 600, dur: 0.3, vol: 0.12 }); }
        if (g.skimWarn > 0) {
          g.skimWarn -= dt;
          if (g.skimWarn <= 0) g.skimmer = { kind: 'skimmer', x: g.skimDir > 0 ? -120 : W + 120, y: SURF - 4, dir: g.skimDir, hw: 70, hh: 20, pts: 150 };
        }
      }

      /* ---- enemies ---- */
      for (const e of g.enemies) {
        e.x += e.dir * e.speed * dt;
        if (e.kind === 'ray') e.y = e.y0 + Math.sin(g.time * 3 + e.ph) * 14;
        else {
          e.cool -= dt;
          const ahead = (p.x - e.x) * e.dir;
          if (p.alive && e.cool <= 0 && Math.abs(p.y - e.y) < 56 && ahead > 80 && ahead < 1100 && e.x > 0 && e.x < W) {
            e.cool = Math.max(1.3, 2.6 - g.round * 0.12);
            g.torps.push({ x: e.x + e.dir * 60, y: e.y, dir: e.dir, speed: Math.min(820, 500 + g.round * 24) });
            AG.audio.tone({ type: 'sawtooth', f: 240, f2: 110, dur: 0.22, vol: 0.12, pan: (e.x / W) * 1.6 - 0.8 });
          }
          if (chance(dt * 6)) bubbles(e.x - e.dir * 60, e.y, 1, 5);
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
        s.x += s.dir * 1500 * dt; s.t += dt;
        if (chance(dt * 50)) parts.add({ x: s.x - s.dir * 20, y: s.y + rand(-3, 3), vx: -s.dir * 60, vy: -30, color: C.light, life: 0.4, size: 3, kind: 'bubble' });
        if (s.x < -60 || s.x > W + 60) s.dead = true;
        for (const e of g.enemies) if (!e.dead && !s.dead && Math.abs(e.x - s.x) < e.hw + 20 && Math.abs(e.y - s.y) < e.hh + 12) { killEnemy(e); s.dead = true; }
        for (const m of g.mines) if (!m.dead && !s.dead && Math.hypot(m.x - s.x, m.y - s.y) < 44) { s.dead = true; explodeMine(m, true); }
        if (k && !s.dead && g.skimmer && s.y < SURF + 44 && Math.abs(k.x - s.x) < 84) { s.dead = true; killEnemy(k); g.skimmer = null; }
        for (const t of g.torps) if (!t.dead && !s.dead && Math.abs(t.x - s.x) < 40 && Math.abs(t.y - s.y) < 18) { t.dead = s.dead = true; parts.burst(t.x, t.y, C.hunter, 12, 320, { life: 0.4, size: 4 }); sfx.hit(0); addScore(10, t.x, t.y - 24, '#fff'); }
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

      g.enemies = g.enemies.filter(e => !e.dead && !e.gone);
      g.shots = g.shots.filter(s => !s.dead); g.torps = g.torps.filter(t => !t.dead);
      g.crew = g.crew.filter(d => !d.dead); g.mines = g.mines.filter(m => !m.dead);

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

    function draw(c) {
      // sky and water
      const sky = c.createLinearGradient(0, 0, 0, SURF);
      sky.addColorStop(0, '#0a0624'); sky.addColorStop(1, '#3b1d5e');
      c.fillStyle = sky; c.fillRect(-60, -60, W + 120, SURF + 60);
      gfx.glow(c, 1500, 96, 150, '#ffd9a0', 0.5);
      c.fillStyle = '#ffe9c4'; c.beginPath(); c.arc(1500, 96, 34, 0, TAU); c.fill();
      const sea = c.createLinearGradient(0, SURF, 0, H);
      sea.addColorStop(0, '#0f5d86'); sea.addColorStop(0.35, '#07305a'); sea.addColorStop(1, '#020818');
      c.fillStyle = sea; c.fillRect(-60, SURF, W + 120, H - SURF + 60);

      // light shafts
      c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = C.water;
      for (let i = 0; i < 7; i++) {
        const x = 140 + i * 290 + Math.sin(g.time * 0.25 + i * 1.7) * 60, w = 70 + (i % 3) * 40;
        c.globalAlpha = 0.035 + 0.02 * Math.sin(g.time * 0.6 + i);
        c.beginPath(); c.moveTo(x, SURF); c.lineTo(x + w, SURF); c.lineTo(x + w - 260, FLOOR); c.lineTo(x - 320, FLOOR); c.closePath(); c.fill();
      }
      c.restore();

      // plankton
      c.fillStyle = C.light;
      for (const s of plankton) {
        c.globalAlpha = 0.12 + 0.25 * s.z * (0.5 + 0.5 * Math.sin(g.time * 1.3 + s.ph));
        const x = (s.x + g.time * 12 * s.z) % W, y = s.y + Math.sin(g.time * 0.5 + s.ph) * 10;
        c.fillRect(x, y, 2 + s.z * 2, 2 + s.z * 2);
      }
      c.globalAlpha = 1;

      // kelp and seabed
      c.strokeStyle = 'rgba(40,170,130,0.55)'; c.lineWidth = 6; c.lineCap = 'round';
      for (const kp of kelp) {
        const sway = Math.sin(g.time * 0.9 + kp.ph) * 26;
        c.beginPath(); c.moveTo(kp.x, H - 30); c.quadraticCurveTo(kp.x + sway * 0.4, H - 30 - kp.h * 0.5, kp.x + sway, H - 30 - kp.h); c.stroke();
      }
      c.drawImage(seabed, 0, H - 190);

      // surface line
      c.beginPath();
      for (let x = -60; x <= W + 60; x += 30) { const y = SURF + Math.sin(x * 0.012 + g.time * 1.6) * 5 + Math.sin(x * 0.031 - g.time * 2.1) * 3; if (x === -60) c.moveTo(x, y); else c.lineTo(x, y); }
      c.strokeStyle = C.water; c.lineWidth = 4; c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.5; c.stroke();

      // skimmer warning and skimmer
      if (g.skimWarn > 0 && Math.sin(g.time * 22) > 0) {
        const x = g.skimDir > 0 ? 60 : W - 60;
        gfx.text(c, g.skimDir > 0 ? '\u25b6' : '\u25c0', x, SURF - 34, 50, C.skim, 'center', 'ui');
        gfx.text(c, 'DIVE', x + g.skimDir * 90, SURF - 34, 30, C.skim, 'center', 'ui');
      }
      if (g.skimmer) {
        const k = g.skimmer;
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

      // crew
      for (const d of g.crew) {
        drawCrew(c, d.x, d.y + Math.sin(d.t * 2) * 6, d.t, d.dir, 1);
        if (Math.sin(d.t * 5) > 0.2) gfx.glow(c, d.x, d.y - 16, 26, C.crew, 0.8);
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
        c.save(); c.translate(e.x, e.y); c.scale(e.dir, 1);
        if (e.kind === 'ray') {
          const flap = Math.sin(g.time * 7 + e.ph) * 14;
          c.beginPath();
          c.moveTo(42, 0); c.quadraticCurveTo(10, -10, -6, -26 - flap); c.lineTo(-22, -4); c.lineTo(-58, 0); c.lineTo(-22, 4); c.lineTo(-6, 26 + flap); c.quadraticCurveTo(10, 10, 42, 0); c.closePath();
          gfx.neon(c, C.ray, 4, 0.22);
          c.fillStyle = '#fff'; c.beginPath(); c.arc(22, -2, 4, 0, TAU); c.fill();
        } else {
          c.beginPath();
          c.moveTo(62, 0); c.lineTo(40, -18); c.lineTo(8, -18); c.lineTo(2, -36); c.lineTo(-18, -36); c.lineTo(-22, -18); c.lineTo(-48, -18); c.lineTo(-62, 0); c.lineTo(-48, 18); c.lineTo(40, 18); c.closePath();
          c.moveTo(-62, 0); c.lineTo(-76, -14); c.moveTo(-62, 0); c.lineTo(-76, 14);
          gfx.neon(c, C.hunter, 4, 0.22);
          c.fillStyle = e.cool < 0.5 ? '#fff' : C.hunter; c.fillRect(30, -5, 14, 8);
        }
        c.restore();
      }

      // torpedoes
      for (const t of g.torps) {
        gfx.glow(c, t.x, t.y, 30, C.hunter, 0.7);
        c.fillStyle = '#ffd0d0'; c.beginPath(); c.roundRect(t.x - 20, t.y - 5, 40, 10, 5); c.fill();
      }
      for (const s of g.shots) {
        gfx.glow(c, s.x, s.y, 36, C.water, 0.8);
        c.fillStyle = '#fff'; c.beginPath(); c.roundRect(s.x - 22, s.y - 4, 44, 8, 4); c.fill();
      }

      // the sub
      if (p.alive && (p.inv <= 0 || Math.sin(g.time * 30) > -0.3)) {
        const bob = Math.sin(g.time * 2.2) * 3, tilt = clamp(p.vy / 480, -1, 1) * 0.14;
        // headlight cone, clipped so it never shines above the waterline
        c.save();
        c.beginPath(); c.rect(-60, SURF + 4, W + 120, H); c.clip();
        c.translate(p.x, p.y + bob); c.scale(p.face, 1); c.rotate(tilt);
        const cone = c.createLinearGradient(60, 0, 520, 0);
        cone.addColorStop(0, 'rgba(191,246,255,0.26)'); cone.addColorStop(1, 'rgba(191,246,255,0)');
        c.globalCompositeOperation = 'lighter'; c.fillStyle = cone;
        c.beginPath(); c.moveTo(58, -6); c.lineTo(520, -110); c.lineTo(520, 120); c.lineTo(58, 8); c.closePath(); c.fill();
        c.restore();
        c.save(); c.translate(p.x, p.y + bob); c.scale(p.face, 1); c.rotate(tilt);
        subPath(c); gfx.neon(c, C.sub, 4, 0.25);
        c.fillStyle = C.light; c.beginPath(); c.arc(30, -2, 7, 0, TAU); c.arc(8, -2, 6, 0, TAU); c.arc(-14, -2, 6, 0, TAU); c.fill();
        c.strokeStyle = '#fff'; c.lineWidth = 3; const pr = Math.sin(p.prop) * 16;
        c.beginPath(); c.moveTo(-72, -pr); c.lineTo(-72, pr); c.stroke();
        c.restore();
        gfx.glow(c, p.x, p.y, 110, C.sub, 0.22);
      }

      parts.draw(c); pops.draw(c);
      if (AG.demo) return;

      AG.hud(c, {
        score: g.score, best: AG.scores.get('deep'), lives: g.lives, label: 'DEPTH ROUND ' + g.round, accent: C.sub,
        mult: g.round,
        lifeIcon(k) { k.scale(0.34, 0.34); subPath(k); k.fillStyle = C.sub; k.fill(); }
      });
      AG.gauge(c, 700, H - 62, 520, 22, p.o2, C.water, 'OXYGEN', p.o2 < 0.25 && p.alive);
      for (let i = 0; i < HOLD; i++) drawCrew(c, 1290 + i * 62, H - 50, i < p.crew ? g.time : 0, 1, i < p.crew ? 1 : 0.22);
      banner.draw(c);
    }

    /* attract-mode pilot: fetch crew, avoid what is coming down the lane, surface for air */
    function ai(ctl) {
      ctl.mx = 0; ctl.my = 0; ctl.fire = false;
      if (!p.alive) return;
      const surfaced = p.y < SURF + 34;
      let tx = p.x, ty = p.y, urgent = false;
      if (p.o2 < 0.4 || p.crew >= HOLD || (surfaced && (p.o2 < 0.97 || p.crew > 0))) { ty = SURF; urgent = true; }
      else {
        let best = 1e9, tgt = null;
        for (const d of g.crew) { const dd = Math.abs(d.x - p.x) + Math.abs(d.y - p.y) * 1.5; if (dd < best && d.x > 80 && d.x < W - 80) { best = dd; tgt = d; } }
        if (tgt) { tx = tgt.x; ty = tgt.y; }
        else { tx = W / 2 + Math.sin(g.time * 0.5) * 560; ty = 400; }
      }
      ctl.mx = clamp((tx - p.x) / 90, -1, 1); ctl.my = clamp((ty - p.y) / 60, -1, 1);
      // threats: step out of a lane something is coming down, and shoot what is in front
      let push = 0;
      const threats = g.enemies.concat(g.torps.map(t => ({ x: t.x, y: t.y, dir: t.dir, hh: 12 })));
      for (const e of threats) {
        const dy = e.y - p.y, closing = (p.x - e.x) * e.dir;
        if (Math.abs(dy) < 74 && closing > -60 && closing < 420) {
          if (!e.speed || closing < 300) push += (dy > 0 ? -1 : 1) * (1.4 - Math.abs(dy) / 74);
          if (Math.abs(dy) < 34 && e.hw) { ctl.fire = true; if ((e.x - p.x) * p.face < 0 && !urgent) ctl.mx = e.x > p.x ? 1 : -1; }
        }
      }
      for (const m of g.mines) { const d = Math.hypot(m.x - p.x, m.y - p.y); if (d < 190) { ctl.mx = clamp(ctl.mx + (p.x - m.x) / d * 1.5, -1, 1); push += (p.y - m.y) / d * 1.5; } }
      if (g.skimmer && p.y < SURF + 120) push += 2;
      if (g.skimWarn > 0 && surfaced) push += 2;
      if (push) ctl.my = clamp(ctl.my * 0.4 + push, -1, 1);
    }

    return { update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; }, summary: () => 'Depth round ' + g.round + ' \u00b7 ' + g.delivered + ' crew home' };
  }

  AG.games.push({
    id: 'deep', title: 'Deepwatch', music: 'deep',
    genre: 'Submarine rescue',
    tagline: 'Crew are stranded in the dark. Bring four home at a time, and surface before the oxygen runs out.',
    accent: '#ffc247', accent2: '#39d7ff',
    controls: [['Steer', 'stick'], ['Torpedo', 'A']],
    tips: 'Shooting a mine takes out everything near it.',
    create
  });
})();
