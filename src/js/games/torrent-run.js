'use strict';
/* Torrent Run: a river-run shooter. Thread the canyon at speed, shoot what blocks the water,
   and fly over fuel pontoons to top up. Each sector ends at a floodgate you have to break. */
(function () {
  const { clamp, rand, randi, pick, chance, TAU, damp, lerp, smooth } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;

  const C = {
    jet: '#7dfcff', shot: '#f4ffff', bank: '#ff4fa0', land0: '#1a0930', land1: '#0d0420', water0: '#071a3d', water1: '#0b2c63',
    flow: '#3fb8ff', fuel: '#c8ff3d', barge: '#ffb347', rotor: '#ff6ad5', jetE: '#ff4d4d', turret: '#b78bff', gate: '#ffe066', pine: '#2fe0b0'
  };
  const SEG = 260, PER = 80;              // river control points every SEG pixels; PER segments per sector
  const SLOPE = 235;                      // the most a bank may move sideways per segment, so every bend can be flown
  const CP = 20 * SEG;                    // a checkpoint line every twenty segments; floodgates sit on every fourth
  const PY = 850;                         // the jet's fixed height on screen
  const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  function create() {
    const parts = new AG.Particles(800), pops = new AG.Popups(), banner = new AG.Banner();
    const g = {
      score: 0, over: false, lives: 3, time: 0, phase: 'play', phaseT: 0,
      dist: 0, speed: 560, checkpoint: 0, sector: 1, best: 0,
      cx: [], hw: [], isles: [], ents: [], gates: [], shots: [], orbs: [], sinceFuel: 2, made: -1, lastIsle: -9,
      fuelTick: 0, alarmT: 0, nextLife: 6000, distScore: 0,
      p: { x: W / 2, vx: 0, alive: true, respawn: 0, inv: 2, cool: 0, fuel: 1, refuel: false }
    };
    const p = g.p;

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
      g.sinceFuel++;
      if (g.sinceFuel >= 4 + (chance(0.4) ? 1 : 0)) {
        g.sinceFuel = 0;
        add({ kind: 'fuel', x: lane(110), wy, hw: 46, hh: 70, hp: 1, pts: 80 });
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
    function isleAt(wy) {
      for (const s of g.isles) if (wy > s.y0 && wy < s.y1) {
        const t = (wy - s.y0) / (s.y1 - s.y0);
        // an island never squeezes the water either side of it below a flyable width
        const w = Math.min(s.iw * Math.pow(Math.sin(Math.PI * t), 0.7), channel(wy).h - 200);
        return w > 4 ? { c: s.cx, w } : null;
      }
      return null;
    }
    function onLand(x, wy, margin) {
      const ch = channel(wy);
      if (Math.abs(x - ch.c) > ch.h - margin) return true;
      const s = isleAt(wy);
      return !!s && Math.abs(x - s.c) < s.w + margin;
    }
    const sy = wy => PY - (wy - g.dist);

    function addScore(n, x, y, color) {
      const v = n * (g.speed > 780 ? 2 : 1);
      g.score += v;
      if (x !== undefined) pops.add(x, y, v, color || '#fff');
      if (g.score >= g.nextLife) { g.nextLife += 12000; g.lives++; sfx.extra(); banner.show('EXTRA JET', '', C.jet, 1.2); }
    }

    function crash(why) {
      if (!p.alive || p.inv > 0) return;
      p.alive = false; p.respawn = 1.8; g.lives--; g.speed = 0;
      parts.burst(p.x, PY, C.jet, 60, 900, { life: 1, size: 6 });
      parts.burst(p.x, PY, '#ffb347', 30, 600, { life: 0.8, size: 5 });
      parts.ring(p.x, PY, C.jet, 260, 0.7, 10);
      sfx.bigBoom(); fx.shake(0.9); fx.flash('#ff4d4d', 0.3); fx.hitstop(0.09); AG.input.rumble(1, 0.9, 560);
      pops.add(p.x, PY - 80, why, '#fff', 34);
      g.orbs.length = 0; g.shots.length = 0;
      if (g.lives <= 0) { g.phase = 'gameover'; g.phaseT = 0; banner.show('RUN OVER', 'Sector ' + g.sector, C.jetE, 2.4); }
    }
    function respawn() {
      p.alive = true; p.inv = 2.4; p.fuel = 1; p.vx = 0;
      g.dist = g.checkpoint; g.speed = 420;
      p.x = channel(g.dist).c;
      for (const e of g.ents) if (e.wy > g.checkpoint) { e.dead = false; e.hp = e.hp0; e.x = e.x0; e.vx = e.vx0; e.armed = false; }
    }
    function destroy(e) {
      e.dead = true;
      const col = C[e.kind] || '#fff', y = sy(e.wy);
      parts.burst(e.x, y, col, 22, 560, { life: 0.6, size: 5 });
      parts.burst(e.x, y, '#ffffff', 8, 320, { life: 0.35, size: 3 });
      parts.ring(e.x, y, col, 90, 0.4, 6);
      addScore(e.pts, e.x, y - 40, col);
      sfx.boom((e.x / W) * 1.4 - 0.7); fx.shake(e.kind === 'fuel' ? 0.2 : 0.12); AG.input.rumble(0.2, 0.45, 70);
    }

    function update(dt, ctl) {
      g.time += dt; g.phaseT += dt;
      parts.update(dt); pops.update(dt); banner.update(dt);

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

        if (ctl.fire && p.cool <= 0 && g.shots.length < 3 && g.phase !== 'gameover') {
          p.cool = 0.15;
          g.shots.push({ x: p.x, wy: g.dist + 44 });
          sfx.shoot((p.x / W) * 1.2 - 0.6);
        }
        // fuel
        p.fuel -= dt / (28 - Math.min(g.sector, 7));
        p.refuel = false;
        if (p.fuel < 0.22) { g.alarmT -= dt; if (g.alarmT <= 0) { g.alarmT = 0.3 + p.fuel * 2.5; sfx.alarm(); AG.input.rumble(0.45, 0.2, 110); } }
        if (p.fuel <= 0) { p.fuel = 0; p.inv = 0; crash('Out of fuel'); }
        // banks and islands
        if (p.alive && onLand(p.x, g.dist, 26)) crash('Hit the bank');
        // wake
        if (chance(dt * 60)) parts.add({ x: p.x + rand(-10, 10), y: PY + 44, vx: rand(-40, 40), vy: g.speed * 0.9, color: g.speed > 780 ? '#ffb347' : C.jet, life: 0.35, size: 4, kind: 'dot', drag: 1 });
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
        const ch = channel(e.wy);
        if (e.kind === 'barge' || e.kind === 'rotor') {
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
            g.orbs.push({ x: e.x, y, vx: dx / d * v, vy: dy / d * v });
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
        if (!gt.dead && p.alive && Math.abs(gt.wy - g.dist) < 40) { p.inv = 0; crash('Hit the floodgate'); }
      }

      /* ---- shots ---- */
      for (const s of g.shots) {
        const prev = s.wy;
        s.wy += (g.speed + 1750) * dt;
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
          if (gt.hp <= 0) {
            gt.dead = true; g.checkpoint = gt.wy + 60;
            const ch = channel(gt.wy), gy = sy(gt.wy);
            for (let x = ch.c - ch.h; x <= ch.c + ch.h; x += 60) parts.burst(x, gy, C.gate, 10, 620, { life: 0.9, size: 5 });
            parts.ring(ch.c, gy, C.gate, 420, 0.7, 12);
            addScore(500, ch.c, gy - 50, C.gate);
            banner.show('SECTOR ' + (gt.n + 1), 'Floodgate down \u00b7 checkpoint', C.gate, 2);
            sfx.bigBoom(); sfx.clear(); fx.shake(0.5); fx.flash(C.gate, 0.2); AG.input.rumble(0.8, 0.8, 380);
          } else { sfx.hit(0); AG.input.rumble(0.2, 0.3, 60); }
          break;
        }
      }
      g.shots = g.shots.filter(s => !s.dead);

      /* ---- turret orbs, in screen space so they scroll with the river ---- */
      for (const o of g.orbs) {
        o.x += o.vx * dt; o.y += (o.vy + g.speed * 0.35) * dt;
        if (o.y > H + 60 || o.x < -60 || o.x > W + 60) o.dead = true;
        if (!o.dead && p.alive && Math.abs(o.x - p.x) < 34 && Math.abs(o.y - PY) < 40) { o.dead = true; crash('Shot down'); }
      }
      g.orbs = g.orbs.filter(o => !o.dead);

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
    function draw(c) {
      // water
      const wg = c.createLinearGradient(0, 0, 0, H);
      wg.addColorStop(0, C.water1); wg.addColorStop(1, C.water0);
      c.fillStyle = wg; c.fillRect(-60, -60, W + 120, H + 120);

      // sample the river edges down the screen
      const rows = [];
      for (let y = -80; y <= H + 80; y += 26) { const wy = g.dist + (PY - y); const ch = channel(wy); rows.push({ y, l: ch.c - ch.h, r: ch.c + ch.h }); }

      // flow lines: short streaks pinned to the world, so they rush past with speed
      c.strokeStyle = C.flow; c.lineWidth = 3; c.lineCap = 'round';
      const base = Math.floor((g.dist - 200) / 170);
      for (let k = 0; k < 9; k++) for (let lane = -3; lane <= 3; lane++) {
        const row = base + k, wy = row * 170 + hash(row, lane) * 120, y = sy(wy);
        if (y < -60 || y > H + 60) continue;
        const ch = channel(wy), x = ch.c + (lane / 3.6 + (hash(lane, row) - 0.5) * 0.2) * ch.h;
        c.globalAlpha = 0.16 + hash(row * 3, lane) * 0.22;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 50 + g.speed * 0.05); c.stroke();
      }
      c.globalAlpha = 1;

      // banks
      const land = c.createLinearGradient(0, 0, W, 0);
      land.addColorStop(0, C.land1); land.addColorStop(0.5, C.land0); land.addColorStop(1, C.land1);
      c.fillStyle = land;
      c.beginPath(); c.moveTo(-80, rows[0].y); for (const r of rows) c.lineTo(r.l, r.y); c.lineTo(-80, rows[rows.length - 1].y); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(W + 80, rows[0].y); for (const r of rows) c.lineTo(r.r, r.y); c.lineTo(W + 80, rows[rows.length - 1].y); c.closePath(); c.fill();
      // islands, each its own closed shape
      for (const s of g.isles) {
        const y0 = sy(s.y0), y1 = sy(s.y1);
        if (y1 > H + 80 || y0 < -80) continue;
        const ws = [];
        for (let i = 0; i <= 20; i++) { const a = isleAt(lerp(s.y0, s.y1, clamp(i / 20, 0.001, 0.999))); ws.push(a ? a.w : 0); }
        c.beginPath();
        for (let i = 0; i <= 20; i++) c.lineTo(s.cx - ws[i], lerp(y0, y1, i / 20));
        for (let i = 20; i >= 0; i--) c.lineTo(s.cx + ws[i], lerp(y0, y1, i / 20));
        c.closePath(); c.fillStyle = C.land0; c.fill();
        gfx.neon(c, C.bank, 4, 0);
      }
      // shoreline glow
      c.beginPath(); rows.forEach((r, i) => (i ? c.lineTo(r.l, r.y) : c.moveTo(r.l, r.y)));
      gfx.neon(c, C.bank, 5, 0);
      c.beginPath(); rows.forEach((r, i) => (i ? c.lineTo(r.r, r.y) : c.moveTo(r.r, r.y)));
      gfx.neon(c, C.bank, 5, 0);

      // pines and lights on the banks, placed by hash so they never need storing
      const seg0 = Math.floor((g.dist - 300) / 130);
      for (let k = 0; k < 12; k++) {
        const row = seg0 + k;
        for (let j = 0; j < 4; j++) {
          const wy = row * 130 + hash(row, j + 9) * 110, y = sy(wy);
          if (y < -70 || y > H + 70) continue;
          const ch = channel(wy), sideR = j % 2 === 0, off = 46 + hash(row + 5, j) * 420;
          const x = sideR ? ch.c + ch.h + off : ch.c - ch.h - off;
          if (x < -30 || x > W + 30) continue;
          const s = 16 + hash(j, row) * 16;
          if (hash(row, j + 40) < 0.7) {
            c.beginPath(); c.moveTo(x, y - s * 1.5); c.lineTo(x + s, y + s * 0.6); c.lineTo(x - s, y + s * 0.6); c.closePath();
            c.fillStyle = 'rgba(47,224,176,0.16)'; c.fill(); c.strokeStyle = 'rgba(47,224,176,0.75)'; c.lineWidth = 2.5; c.stroke();
          } else { c.fillStyle = 'rgba(255,224,102,0.8)'; c.fillRect(x - 3, y - 3, 6, 6); }
        }
      }

      // checkpoint lines
      c.strokeStyle = C.gate; c.lineWidth = 4; c.setLineDash([26, 22]);
      for (let wy = Math.ceil((g.dist - 200) / CP) * CP; wy < g.dist + PY + 100; wy += CP) {
        if (wy <= 0 || wy % (SEG * PER) === 0) continue;
        const ch = channel(wy), y = sy(wy);
        c.globalAlpha = wy <= g.checkpoint ? 0.2 : 0.6;
        c.beginPath(); c.moveTo(ch.c - ch.h, y); c.lineTo(ch.c + ch.h, y); c.stroke();
      }
      c.setLineDash([]); c.globalAlpha = 1;

      // floodgates
      for (const gt of g.gates) {
        const y = sy(gt.wy);
        if (gt.dead || y < -80 || y > H + 80) continue;
        const ch = channel(gt.wy), l = ch.c - ch.h, r = ch.c + ch.h;
        for (let i = 0; i < gt.hp; i++) {
          const yy = y - 21 + i * 14;
          c.globalAlpha = 0.7 + 0.3 * Math.sin(g.time * 20 + i);
          c.strokeStyle = gt.flash > 0.5 ? '#fff' : C.gate; c.lineWidth = 6; c.beginPath(); c.moveTo(l, yy); c.lineTo(r, yy); c.stroke();
        }
        c.globalAlpha = 1;
        for (const x of [l, r]) { c.beginPath(); c.rect(x - 22, y - 44, 44, 88); gfx.neon(c, C.gate, 4, 0.35); }
      }

      // entities
      for (const e of g.ents) {
        const y = sy(e.wy);
        if (e.dead || y < -110 || y > H + 110) continue;
        c.save(); c.translate(e.x, y);
        if (e.kind === 'fuel') {
          const pulse = 0.5 + 0.5 * Math.sin(g.time * 5 + e.t);
          gfx.glow(c, 0, 0, 90 + pulse * 20, C.fuel, 0.3);
          c.beginPath(); c.roundRect(-40, -64, 80, 128, 14); gfx.neon(c, C.fuel, 4, 0.2);
          c.fillStyle = C.fuel; for (let i = -2; i <= 2; i++) if (i) c.fillRect(-26, i * 24 - 3, 52, 6);
          gfx.text(c, 'FUEL', 0, 1, 26, '#fff', 'center', 'ui', 700);
        } else if (e.kind === 'barge') {
          c.beginPath(); c.moveTo(-64, 0); c.lineTo(-44, -28); c.lineTo(44, -28); c.lineTo(64, 0); c.lineTo(44, 28); c.lineTo(-44, 28); c.closePath();
          c.rect(-24, -12, 48, 24);
          gfx.neon(c, C.barge, 4, 0.22);
        } else if (e.kind === 'rotor') {
          c.beginPath(); c.arc(0, 0, 22, 0, TAU); c.moveTo(0, 22); c.lineTo(0, 46);
          gfx.neon(c, C.rotor, 4, 0.25);
          c.rotate(e.t * 22); c.strokeStyle = '#fff'; c.lineWidth = 3; c.globalAlpha = 0.8;
          c.beginPath(); c.moveTo(-42, 0); c.lineTo(42, 0); c.moveTo(0, -42); c.lineTo(0, 42); c.stroke();
        } else if (e.kind === 'jetE') {
          c.scale(e.vx > 0 ? 1 : -1, 1);
          c.beginPath(); c.moveTo(60, 0); c.lineTo(10, -12); c.lineTo(-30, -30); c.lineTo(-40, -30); c.lineTo(-30, -6); c.lineTo(-56, 0); c.lineTo(-30, 6); c.lineTo(-40, 30); c.lineTo(-30, 30); c.lineTo(10, 12); c.closePath();
          gfx.neon(c, C.jetE, 4, 0.25);
        } else if (e.kind === 'turret') {
          c.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + Math.PI / 8; if (i) c.lineTo(Math.cos(a) * 36, Math.sin(a) * 36); else c.moveTo(Math.cos(a) * 36, Math.sin(a) * 36); } c.closePath();
          gfx.neon(c, C.turret, 4, 0.3);
          c.rotate(Math.atan2(PY - y, p.x - e.x));
          c.fillStyle = e.cool < 0.35 ? '#fff' : C.turret; c.fillRect(0, -6, 50, 12);
        }
        c.restore();
      }

      // orbs and shots
      for (const o of g.orbs) { gfx.glow(c, o.x, o.y, 40, C.turret, 0.9); c.fillStyle = '#fff'; c.beginPath(); c.arc(o.x, o.y, 9, 0, TAU); c.fill(); }
      for (const s of g.shots) { const y = sy(s.wy); gfx.glow(c, s.x, y, 34, C.jet, 0.8); c.fillStyle = '#fff'; c.fillRect(s.x - 3, y - 22, 6, 44); }

      // the jet
      if (p.alive && (p.inv <= 0 || Math.sin(g.time * 30) > -0.3)) {
        const bank = clamp(p.vx / 780, -1, 1);
        c.save(); c.translate(p.x, PY); c.rotate(bank * 0.1); c.scale(1 - Math.abs(bank) * 0.22, 1);
        const fl = 14 + (g.speed - 290) * 0.07 + rand(10);
        c.globalCompositeOperation = 'lighter'; c.fillStyle = g.speed > 780 ? '#ffd27a' : '#ff9b4a';
        c.beginPath(); c.moveTo(-10, 36); c.lineTo(0, 38 + fl); c.lineTo(10, 36); c.fill();
        c.globalCompositeOperation = 'source-over';
        jetPath(c); gfx.neon(c, C.jet, 4, 0.22);
        c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -30); c.lineTo(6, -8); c.lineTo(-6, -8); c.fill();
        c.restore();
        gfx.glow(c, p.x, PY, 100, p.refuel ? C.fuel : C.jet, p.refuel ? 0.5 : 0.22);
      }

      parts.draw(c); pops.draw(c);
      if (AG.demo) return;

      AG.hud(c, {
        score: g.score, best: AG.scores.get('torrent'), lives: g.lives, label: 'SECTOR ' + g.sector, accent: C.jet,
        mult: g.speed > 780 ? 2 : 1,
        lifeIcon(k) { k.scale(0.36, 0.36); jetPath(k); k.fillStyle = C.jet; k.fill(); }
      });
      AG.gauge(c, 700, H - 62, 520, 22, p.fuel, p.refuel ? '#ffffff' : C.fuel, 'FUEL', p.fuel < 0.22 && p.alive);
      gfx.text(c, Math.round(g.speed * 0.9) + ' KT', 1250, H - 50, 28, g.speed > 780 ? C.gate : '#fff', 'left', 'ui', 700);
      if (g.speed > 780) gfx.text(c, 'BOOST x2', 1400, H - 50, 28, C.gate, 'left', 'ui', 700);
      banner.draw(c);
    }

    /* attract-mode pilot: follow the channel, refuel when low, shoot what is ahead */
    function ai(ctl) {
      ctl.mx = 0; ctl.my = 0; ctl.fire = false;
      if (!p.alive) return;
      const look = g.dist + 260, ch = channel(look), far = channel(g.dist + 520), here = channel(g.dist);
      let tx = lerp(ch.c, far.c, 0.4), slow = ch.h < 250 || far.h < 230;
      const s = isleAt(look) || isleAt(g.dist + 520) || isleAt(g.dist + 120);
      if (s) { const side = p.x >= s.c ? 1 : -1; tx = s.c + side * (s.w + (ch.h - s.w) / 2); slow = true; }
      let hold = false, targ = null, td = 1e9, dodge = 0;
      for (const e of g.ents) {
        if (e.dead) continue;
        const ahead = e.wy - g.dist;
        if (ahead < -60 || ahead > 760) continue;
        if (e.kind === 'fuel') {
          if (p.fuel < 0.7 && !onLand(e.x, e.wy, 60)) { tx = e.x; targ = null; td = -1; if (Math.abs(e.x - p.x) < 70) hold = true; if (ahead < 300) slow = true; }
          else if (Math.abs(e.x - p.x) < 60 && ahead > 0) hold = true;
          continue;
        }
        // line up on the nearest thing we can shoot; swerve only if it gets close
        if (e.kind !== 'jetE' && ahead > 60 && ahead < td) { targ = e; td = ahead; }
        if (ahead < 250 && ahead > -50 && Math.abs(e.x - p.x) < e.hw + 100) { dodge = (p.x >= e.x ? 1 : -1) * (e.hw + 150); tx = e.x + dodge; slow = true; }
        if (e.kind === 'jetE' && e.armed && ahead < 620) slow = true;
      }
      if (targ && !dodge && td > 0) { tx = targ.x + (targ.vx || 0) * (td / 2300); if (td < 420) slow = true; }
      for (const o of g.orbs) if (o.y < PY && PY - o.y < 300 && Math.abs(o.x - p.x) < 90) tx = p.x + (p.x >= o.x ? 160 : -160);
      for (const gt of g.gates) if (!gt.dead && gt.wy - g.dist < 700 && gt.wy > g.dist) { slow = true; hold = false; }
      // stay off the banks, both where we are and where we are going
      const m = 84;
      for (const d of [400, 260, 130, 0]) { const k = d === 260 ? ch : d === 0 ? here : channel(g.dist + d); tx = clamp(tx, k.c - k.h + m, k.c + k.h - m); }
      const near = isleAt(g.dist + 60) || isleAt(g.dist);
      if (near && Math.abs(tx - near.c) < near.w + m) tx = near.c + (p.x >= near.c ? 1 : -1) * (near.w + m);
      ctl.mx = clamp((tx - p.x) / 60, -1, 1);
      ctl.my = slow ? 0.7 : -0.25;
      ctl.fire = !hold;
    }

    ensure(8);
    banner.show('TORRENT RUN', 'Sector 1', C.jet, 1.8);
    return { update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; }, summary: () => 'Reached sector ' + g.sector };
  }

  AG.games.push({
    id: 'torrent', title: 'Torrent Run', music: 'torrent',
    genre: 'River-run shooter',
    tagline: 'Thread the canyon, break the floodgates and fly over the fuel pontoons. Faster flying doubles every score.',
    accent: '#ff7a3d', accent2: '#7dfcff',
    controls: [['Steer', 'stick'], ['Throttle', 'stickY'], ['Fire', 'A']],
    tips: 'Push up to boost: kills score double above 700 knots.',
    create
  });
})();
