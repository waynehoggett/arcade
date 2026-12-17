'use strict';
/* Emberkeep: top-down dungeon action. Clear each chamber with sword and dash, take the door, go deeper.
   Every fifth chamber holds a warden. The chain multiplier grows with each kill and breaks when you are hit. */
(function () {
  const { clamp, rand, randi, pick, chance, TAU, damp } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;

  const X0 = 130, X1 = W - 130, Y0 = 190, Y1 = H - 80, DOOR = 110, SC = 1.4, PR = 24 * SC;
  const C = { hero: '#b48cff', blade: '#ffe9c4', wisp: '#ff7a3d', spitter: '#7dffb0', charger: '#ff4d6d', brute: '#ffd166', boss: '#ff5fa2', orb: '#9dffcf', ember: '#ffb347', heart: '#ff5d7a' };
  const KIND = { wisp: { r: 22, hp: 1, pts: 100 }, spitter: { r: 26, hp: 2, pts: 200 }, charger: { r: 30, hp: 3, pts: 300 }, brute: { r: 42, hp: 6, pts: 450 }, boss: { r: 78, hp: 26, pts: 3000 } };
  const TINTS = ['#b48cff', '#3df2ff', '#ff9a5c', '#7dffb0'];
  const LAYOUTS = [
    () => [],
    () => [[520, 400], [1280, 400], [520, 720], [1280, 720]].map(([x, y]) => ({ x, y, w: 120, h: 120 })),
    () => [{ x: W / 2 - 170, y: 520, w: 340, h: 130 }],
    () => [{ x: 420, y: 470, w: 380, h: 70 }, { x: 1120, y: 470, w: 380, h: 70 }, { x: 770, y: 760, w: 380, h: 70 }],
    () => [{ x: 380, y: 400, w: 80, h: 360 }, { x: 1460, y: 400, w: 80, h: 360 }, { x: W / 2 - 60, y: 520, w: 120, h: 120 }]
  ];
  const TORCHES = [[400, Y0 - 40], [760, Y0 - 40], [1160, Y0 - 40], [1520, Y0 - 40], [X0 - 44, 440], [X0 - 44, 800], [X1 + 44, 440], [X1 + 44, 800]];

  function heartPath(c, s) {
    c.beginPath(); c.moveTo(0, s * 0.9);
    c.bezierCurveTo(-s * 1.5, -s * 0.2, -s * 0.7, -s * 1.2, 0, -s * 0.4);
    c.bezierCurveTo(s * 0.7, -s * 1.2, s * 1.5, -s * 0.2, 0, s * 0.9);
  }
  const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

  function create() {
    const parts = new AG.Particles(700), pops = new AG.Popups(), banner = new AG.Banner();
    const g = {
      score: 0, over: false, room: 0, hearts: 5, maxHearts: 5, mult: 1, phase: 'fight', phaseT: 0, t: 0, fade: 1, tier: 0, tint: TINTS[0],
      foes: [], spawns: [], orbs: [], embers: [], pillars: [], waves: [], rings: [], heart: null, flawless: true, kills: 0, emberStep: 0, emberT: 0,
      p: { x: W / 2, y: Y1 - 70, vx: 0, vy: 0, fa: -Math.PI / 2, slash: 0, dur: 0.17, cool: 0, combo: 0, comboT: 0, hit: [], swing: 1, dash: 0, dashCool: 0, dx: 0, dy: -1, inv: 0, lunge: 0 }
    };
    const p = g.p;
    let floor = null, floorTint = '';

    function buildFloor() {
      if (floorTint === g.tint) return;
      floorTint = g.tint;
      const r = AG.u.rng(g.tier * 91 + 7);
      floor = gfx.layer(W, H, (c) => {
        c.fillStyle = '#0d0a1c'; c.fillRect(0, 0, W, H);
        // wall courses
        c.strokeStyle = 'rgba(255,255,255,0.06)'; c.lineWidth = 2;
        for (let y = 20; y < H; y += 44) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); for (let x = (y / 44 % 2) * 60; x < W; x += 120) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 44); c.stroke(); } }
        // the chamber floor
        c.fillStyle = '#07050f'; c.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
        for (let x = X0; x < X1; x += 104) for (let y = Y0; y < Y1; y += 104) {
          c.globalAlpha = 0.04 + r() * 0.1; c.fillStyle = g.tint; c.fillRect(x + 4, y + 4, Math.min(96, X1 - x - 8), Math.min(96, Y1 - y - 8));
        }
        // a worn sigil set into the middle of the floor
        c.globalAlpha = 0.2; c.strokeStyle = g.tint; c.lineWidth = 4;
        const cx = W / 2, cy = (Y0 + Y1) / 2;
        for (const rad of [300, 220]) { c.beginPath(); c.arc(cx, cy, rad, 0, TAU); c.stroke(); }
        c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16; c.moveTo(cx + Math.cos(a) * 220, cy + Math.sin(a) * 220); c.lineTo(cx + Math.cos(a + TAU * 3 / 8) * 220, cy + Math.sin(a + TAU * 3 / 8) * 220); }
        c.stroke();
        c.globalAlpha = 1;
        c.strokeStyle = g.tint; c.lineWidth = 5;
        c.beginPath(); c.moveTo(W / 2 - DOOR, Y0); c.lineTo(X0, Y0); c.lineTo(X0, Y1); c.lineTo(X1, Y1); c.lineTo(X1, Y0); c.lineTo(W / 2 + DOOR, Y0); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1.6; c.stroke();
      });
    }

    const inPillar = (x, y, m) => g.pillars.some(b => x > b.x - m && x < b.x + b.w + m && y > b.y - m && y < b.y + b.h + m);
    /* keep a circle inside the walls and out of the pillars; true if it touched something */
    function contain(o, r, doorOpen) {
      let hit = false;
      for (const b of g.pillars) {
        const nx = clamp(o.x, b.x, b.x + b.w), ny = clamp(o.y, b.y, b.y + b.h);
        let dx = o.x - nx, dy = o.y - ny;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        hit = true;
        if (d2 > 0.01) { const d = Math.sqrt(d2); o.x = nx + dx / d * r; o.y = ny + dy / d * r; }
        else {            // centre is inside: leave by the nearest face
          const l = o.x - b.x, rr = b.x + b.w - o.x, t = o.y - b.y, bt = b.y + b.h - o.y, m = Math.min(l, rr, t, bt);
          if (m === l) o.x = b.x - r; else if (m === rr) o.x = b.x + b.w + r; else if (m === t) o.y = b.y - r; else o.y = b.y + b.h + r;
        }
      }
      if (o.x < X0 + r) { o.x = X0 + r; hit = true; } else if (o.x > X1 - r) { o.x = X1 - r; hit = true; }
      const top = doorOpen && Math.abs(o.x - W / 2) < DOOR - r ? Y0 - 60 : Y0 + r;
      if (o.y < top) { o.y = top; hit = true; } else if (o.y > Y1 - r) { o.y = Y1 - r; hit = true; }
      return hit;
    }

    function buildRoom(n) {
      g.room = n; g.tier = Math.floor((n - 1) / 5); g.tint = TINTS[g.tier % TINTS.length];
      g.foes.length = 0; g.spawns.length = 0; g.orbs.length = 0; g.embers.length = 0; g.rings.length = 0;
      g.heart = null; g.flawless = true; g.waves = [];
      const boss = n % 5 === 0;
      g.pillars = boss || n === 1 ? [] : pick(LAYOUTS)();
      if (boss) g.waves.push(['boss']);
      else {
        const pool = ['wisp', 'wisp', 'wisp'];
        if (n >= 2) pool.push('spitter');
        if (n >= 3) pool.push('charger', 'spitter');
        if (n >= 7) pool.push('brute', 'charger');
        const total = Math.min(4 + n, 16), nW = n < 3 ? 1 : n < 7 ? 2 : 3, per = Math.ceil(total / nW);
        for (let w = 0; w < nW; w++) { const wave = []; for (let i = 0; i < per; i++) wave.push(pick(pool)); g.waves.push(wave); }
      }
      p.x = W / 2; p.y = Y1 - 70; p.vx = p.vy = 0; p.fa = -Math.PI / 2; p.dx = 0; p.dy = -1; p.dash = 0; p.slash = 0;
      g.phase = 'fight'; g.phaseT = 0; g.fade = 1;
      buildFloor();
      nextWave();
      banner.show(boss ? 'THE WARDEN' : 'CHAMBER ' + n, boss ? 'Strike when it tires' : (n === 1 ? 'Clear the room' : ''), boss ? C.boss : g.tint, 1.6);
    }
    function nextWave() {
      const wave = g.waves.shift();
      if (!wave) return;
      wave.forEach((kind, i) => {
        let x = W / 2, y = Y0 + 240;
        if (kind !== 'boss') for (let tries = 0; tries < 40; tries++) {
          x = rand(X0 + 90, X1 - 90); y = rand(Y0 + 90, Y1 - 90);
          if (Math.hypot(x - p.x, y - p.y) > 420 && !inPillar(x, y, 70)) break;
        }
        g.spawns.push({ kind, x, y, t: 0.9 + i * 0.13 });
      });
    }
    function makeFoe(kind, x, y) {
      const k = KIND[kind];
      let hp = k.hp;
      if (kind === 'wisp' && g.room >= 6) hp = 2;
      if (kind === 'boss') hp = 26 + g.tier * 10;
      g.foes.push({ kind, x, y, vx: 0, vy: 0, r: k.r * SC, br: k.r, hp, hp0: hp, t: rand(6), state: 'move', st: rand(0.8, 1.6), cool: rand(1.2, 2.4), flash: 0, dx: 0, dy: 1, step: 0, spin: 0 });
    }
    function shoot(f, ang, speed) { g.orbs.push({ x: f.x + Math.cos(ang) * f.r, y: f.y + Math.sin(ang) * f.r, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, r: 15, t: 0 }); }

    function hurtPlayer(fromX, fromY) {
      if (p.inv > 0 || p.dash > 0 || g.phase === 'dead') return;
      g.hearts--; p.inv = 1.3; g.mult = 1; g.flawless = false;
      const d = Math.hypot(p.x - fromX, p.y - fromY) || 1;
      p.vx = (p.x - fromX) / d * 620; p.vy = (p.y - fromY) / d * 620; p.lunge = 0.16;
      sfx.hurt(); fx.shake(0.6); fx.flash('#ff4d6d', 0.28); fx.hitstop(0.08); AG.input.rumble(1, 0.8, 320);
      parts.burst(p.x, p.y, C.hero, 24, 600, { life: 0.5, size: 5 });
      if (g.hearts <= 0) {
        g.phase = 'dead'; g.phaseT = 0;
        parts.burst(p.x, p.y, C.hero, 70, 900, { life: 1, size: 6, colors: [C.hero, '#fff', C.ember] });
        parts.ring(p.x, p.y, C.hero, 260, 0.7, 10);
        sfx.bigBoom(); banner.show('THE KEEP HOLDS', 'Chamber ' + g.room, C.charger, 2.4);
      }
    }
    function slay(f) {
      f.dead = true; g.kills++;
      const col = C[f.kind], boss = f.kind === 'boss';
      const pts = KIND[f.kind].pts * g.mult * (boss ? g.tier + 1 : 1);
      g.score += pts; pops.add(f.x, f.y - f.r - 10, AG.u.fmt(pts), col, boss ? 54 : 34);
      g.mult = Math.min(8, g.mult + 1);
      parts.burst(f.x, f.y, col, boss ? 90 : 22, boss ? 1000 : 560, { life: boss ? 1.1 : 0.55, size: boss ? 7 : 5, colors: [col, '#fff', C.ember] });
      parts.ring(f.x, f.y, col, boss ? 380 : 100, boss ? 0.8 : 0.35, boss ? 12 : 6);
      const n = boss ? 24 : randi(1, 3);
      for (let i = 0; i < n; i++) { const a = rand(TAU), s = rand(120, boss ? 620 : 320); g.embers.push({ x: f.x, y: f.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0 }); }
      if (boss) {
        sfx.bigBoom(); fx.shake(0.9); fx.flash(col, 0.35); fx.hitstop(0.12); AG.input.rumble(1, 1, 600);
        g.orbs.length = 0; for (const o of g.foes) if (!o.dead && o !== f) { o.hp = 0; slay(o); }
        g.spawns.length = 0;
        if (g.hearts < g.maxHearts) g.hearts++;
      } else { sfx.boom((f.x / W) * 1.4 - 0.7); fx.shake(0.16); AG.input.rumble(0.3, 0.6, 100); }
    }
    function strike(f, dmg, ux, uy) {
      f.hp -= dmg; f.flash = 0.12;
      const kb = f.kind === 'boss' ? 50 : f.kind === 'brute' ? 130 : f.state === 'charge' ? 0 : 400;
      f.vx += ux * kb; f.vy += uy * kb;
      parts.burst(f.x - ux * f.r * 0.5, f.y - uy * f.r * 0.5, C.blade, 9, 420, { life: 0.3, size: 4 });
      sfx.hit((f.x / W) * 1.4 - 0.7); fx.hitstop(0.04); AG.input.rumble(0.25, 0.5, 70);
      if (f.hp <= 0) slay(f);
    }

    function update(dt, ctl) {
      g.t += dt; g.phaseT += dt;
      parts.update(dt); pops.update(dt); banner.update(dt);
      g.emberT = Math.max(0, g.emberT - dt);
      for (let i = g.rings.length - 1; i >= 0; i--) { g.rings[i].t -= dt; if (g.rings[i].t <= 0) g.rings.splice(i, 1); }

      if (g.phase === 'dead') { if (g.phaseT > 2.5) g.over = true; return; }
      if (g.phase === 'travel') {
        g.fade = Math.min(1, g.fade + dt * 3.4);
        p.y -= 260 * dt;
        if (g.phaseT > 0.36) buildRoom(g.room + 1);
        return;
      }
      g.fade = Math.max(0, g.fade - dt * 2.6);

      /* ---- the knight: move, slash, dash ---- */
      p.inv = Math.max(0, p.inv - dt); p.cool = Math.max(0, p.cool - dt); p.dashCool = Math.max(0, p.dashCool - dt);
      p.comboT = Math.max(0, p.comboT - dt); if (p.comboT <= 0) p.combo = 0;
      p.lunge = Math.max(0, p.lunge - dt);
      const mag = Math.hypot(ctl.mx, ctl.my);
      if (mag > 0.25 && p.slash <= 0) { p.dx = ctl.mx / mag; p.dy = ctl.my / mag; p.fa = Math.atan2(p.dy, p.dx); }
      if (ctl.altHit && p.dash <= 0 && p.dashCool <= 0) {
        p.dash = 0.19; p.dashCool = 0.6; p.slash = 0;
        if (mag > 0.25) { p.dx = ctl.mx / mag; p.dy = ctl.my / mag; p.fa = Math.atan2(p.dy, p.dx); }
        sfx.dash(); AG.input.rumble(0.2, 0.5, 110);
        parts.ring(p.x, p.y, C.hero, 70, 0.3, 5);
      }
      if ((ctl.fireHit || (ctl.fire && p.combo > 0)) && p.cool <= 0 && p.dash <= 0) {
        p.combo = p.combo % 3 + 1; p.comboT = 0.55;
        const big = p.combo === 3;
        p.dur = big ? 0.24 : 0.16; p.slash = p.dur; p.cool = big ? 0.42 : 0.24; p.hit.length = 0; p.swing = p.combo === 2 ? -1 : 1;
        p.vx = p.dx * (big ? 120 : 300); p.vy = p.dy * (big ? 120 : 300); p.lunge = 0.1;
        sfx.slash(); if (big) sfx.dash();
      }
      if (p.dash > 0) {
        p.dash -= dt; p.x += p.dx * 1180 * dt; p.y += p.dy * 1180 * dt; p.vx = p.dx * 300; p.vy = p.dy * 300;
        parts.add({ x: p.x + rand(-14, 14), y: p.y + rand(-14, 14), color: C.hero, life: 0.3, size: 5, kind: 'dot', drag: 0 });
      } else if (p.lunge > 0 || p.slash > 0) {
        p.vx = damp(p.vx, ctl.mx * 150, 9, dt); p.vy = damp(p.vy, ctl.my * 150, 9, dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
      } else {
        p.vx = damp(p.vx, ctl.mx * 440, 16, dt); p.vy = damp(p.vy, ctl.my * 440, 16, dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      contain(p, PR, g.phase === 'clear');

      /* ---- the blade ---- */
      if (p.slash > 0) {
        p.slash -= dt;
        const big = p.combo === 3, reach = big ? 235 : 205, half = big ? Math.PI : 1.25;
        for (const f of g.foes) {
          if (f.dead || p.hit.indexOf(f) >= 0) continue;
          const dx = f.x - p.x, dy = f.y - p.y, d = Math.hypot(dx, dy) || 1;
          if (d > reach + f.r) continue;
          if (!big && d > f.r + 40 && Math.abs(angDiff(Math.atan2(dy, dx), p.fa)) > half) continue;
          p.hit.push(f);
          strike(f, big ? 2 : 1, dx / d, dy / d);
        }
        for (let i = g.orbs.length - 1; i >= 0; i--) {
          const o = g.orbs[i], dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy);
          if (d < reach + 10 && (big || Math.abs(angDiff(Math.atan2(dy, dx), p.fa)) < half)) {
            g.orbs.splice(i, 1); g.score += 25; parts.burst(o.x, o.y, C.orb, 8, 300, { life: 0.3, size: 3 }); sfx.tick(1500);
          }
        }
      }

      /* ---- arrivals ---- */
      for (let i = g.spawns.length - 1; i >= 0; i--) {
        const s = g.spawns[i]; s.t -= dt;
        if (s.t <= 0) { g.spawns.splice(i, 1); makeFoe(s.kind, s.x, s.y); parts.ring(s.x, s.y, C[s.kind], 90, 0.3, 6); }
      }

      /* ---- the keep's defenders ---- */
      const room = g.room;
      for (const f of g.foes) {
        if (f.dead) continue;
        f.t += dt; f.flash = Math.max(0, f.flash - dt); f.st -= dt;
        const dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
        let tx = 0, ty = 0, harmful = true;
        if (f.kind === 'wisp') {
          const s = Math.min(350, 195 + room * 9), w = Math.sin(f.t * 2.3) * 90;
          tx = ux * s - uy * w; ty = uy * s + ux * w;
        } else if (f.kind === 'spitter') {
          if (f.state === 'aim') {
            if (f.st <= 0) {
              const a = Math.atan2(dy, dx), sp = Math.min(540, 380 + room * 9);
              shoot(f, a, sp); if (room >= 5) { shoot(f, a + 0.3, sp); shoot(f, a - 0.3, sp); }
              sfx.shootSoft((f.x / W) * 1.4 - 0.7); f.state = 'move'; f.cool = 2.4 - Math.min(1.1, room * 0.07);
            }
          } else {
            const side = Math.sin(f.t * 0.7) > 0 ? 1 : -1, s = 125;
            if (d < 420) { tx = -ux * s; ty = -uy * s; } else if (d > 640) { tx = ux * s; ty = uy * s; } else { tx = -uy * s * side; ty = ux * s * side; }
            f.cool -= dt; if (f.cool <= 0) { f.state = 'aim'; f.st = 0.5; }
          }
        } else if (f.kind === 'charger' || f.kind === 'boss') {
          const boss = f.kind === 'boss';
          if (f.state === 'move') {
            const s = boss ? 120 : 125;
            if (boss) { const orbit = d > 420 ? 1 : d < 300 ? -1 : 0; tx = ux * s * orbit - uy * s * 0.8; ty = uy * s * orbit + ux * s * 0.8; }
            else { tx = ux * s; ty = uy * s; }
            if (f.st <= 0) {
              if (!boss) { if (d < 800) { f.state = 'wind'; f.st = 0.7; } }
              else {
                f.step = (f.step + 1) % 3;
                if (f.step === 1) { f.state = 'burst'; f.st = 1.5; f.shots = 0; }
                else if (f.step === 2) {
                  const n = Math.min(4, 2 + g.tier);
                  for (let i = 0; i < n; i++) { const a = rand(TAU); let sx = clamp(f.x + Math.cos(a) * 160, X0 + 60, X1 - 60), sy = clamp(f.y + Math.sin(a) * 160, Y0 + 60, Y1 - 60); g.spawns.push({ kind: 'wisp', x: sx, y: sy, t: 0.6 + i * 0.1 }); }
                  sfx.alarm(); f.st = 1.8;
                } else { f.state = 'wind'; f.st = 0.8; f.runs = 2; }
              }
            }
          } else if (f.state === 'burst') {
            const due = Math.floor((1.5 - f.st) / 0.45);
            if (due > f.shots && f.shots < 3) {
              f.shots++;
              const n = 12 + g.tier * 2, off = f.shots * 0.26 + f.t;
              for (let i = 0; i < n; i++) shoot(f, off + i * TAU / n, 300 + g.tier * 20);
              sfx.shootSoft(0); fx.shake(0.1);
            }
            if (f.st <= 0) { f.state = 'move'; f.st = 1.5; }
          } else if (f.state === 'wind') {
            if (f.st > 0.18) { f.dx = ux; f.dy = uy; }
            if (f.st <= 0) { f.state = 'charge'; f.st = boss ? 0.95 : 1.1; sfx.dash(); }
          } else if (f.state === 'charge') {
            const s = boss ? 940 : 1040;
            f.vx = f.dx * s; f.vy = f.dy * s;
            if (f.st <= 0) { f.state = 'stun'; f.st = 0.5; }
          } else if (f.state === 'stun') {
            harmful = boss;
            if (f.st <= 0) {
              if (boss && --f.runs > 0) { f.state = 'wind'; f.st = 0.6; }
              else { f.state = 'move'; f.st = boss ? 1.6 : rand(0.9, 1.7); }
            }
          }
        } else if (f.kind === 'brute') {
          if (f.state === 'move') { tx = ux * 135; ty = uy * 135; if (d < 230) { f.state = 'wind'; f.st = 0.6; g.rings.push({ x: f.x, y: f.y, r: 270, t: 0.6, d: 0.6, f }); } }
          else if (f.state === 'wind') {
            if (f.st <= 0) {
              f.state = 'rest'; f.st = 0.9;
              parts.ring(f.x, f.y, C.brute, 280, 0.4, 12); parts.burst(f.x, f.y, C.brute, 26, 700, { life: 0.45, size: 5 });
              sfx.boom(0); fx.shake(0.4); AG.input.rumble(0.6, 0.4, 160);
              if (d < 270 + PR * 0.5) hurtPlayer(f.x, f.y);
            }
          } else if (f.st <= 0) f.state = 'move';
        }
        if (f.state !== 'charge') { f.vx = damp(f.vx, tx, 5, dt); f.vy = damp(f.vy, ty, 5, dt); }
        f.x += f.vx * dt; f.y += f.vy * dt;
        const bumped = contain(f, f.r, false);
        if (bumped && f.state === 'charge') {
          f.state = 'stun'; f.st = f.kind === 'boss' ? 1.2 : 1.1; f.vx = -f.dx * 140; f.vy = -f.dy * 140;
          sfx.bump(); fx.shake(0.35); AG.input.rumble(0.5, 0.3, 140);
          parts.burst(f.x + f.dx * f.r, f.y + f.dy * f.r, '#fff', 16, 520, { life: 0.4, size: 4 });
        }
        if (harmful && d < f.r + PR - 10) hurtPlayer(f.x, f.y);
      }
      // keep them from stacking on one another
      for (let i = 0; i < g.foes.length; i++) for (let j = i + 1; j < g.foes.length; j++) {
        const a = g.foes[i], b = g.foes[j];
        if (a.dead || b.dead) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, min = a.r + b.r;
        if (d < min) { const push = (min - d) / 2, ka = a.kind === 'boss' ? 0 : 1, kb = b.kind === 'boss' ? 0 : 1; a.x -= dx / d * push * ka; a.y -= dy / d * push * ka; b.x += dx / d * push * kb; b.y += dy / d * push * kb; }
      }
      for (let i = g.foes.length - 1; i >= 0; i--) if (g.foes[i].dead) g.foes.splice(i, 1);

      /* ---- orbs ---- */
      for (let i = g.orbs.length - 1; i >= 0; i--) {
        const o = g.orbs[i];
        o.t += dt; o.x += o.vx * dt; o.y += o.vy * dt;
        if (o.x < X0 + 8 || o.x > X1 - 8 || o.y < Y0 + 8 || o.y > Y1 - 8 || inPillar(o.x, o.y, 4) || o.t > 8) {
          parts.burst(o.x, o.y, C.orb, 5, 200, { life: 0.25, size: 3 }); g.orbs.splice(i, 1); continue;
        }
        if (Math.hypot(o.x - p.x, o.y - p.y) < o.r + PR - 8 && p.inv <= 0 && p.dash <= 0) { g.orbs.splice(i, 1); hurtPlayer(o.x - o.vx, o.y - o.vy); if (g.phase === 'dead') return; }
      }

      /* ---- embers and hearts ---- */
      for (let i = g.embers.length - 1; i >= 0; i--) {
        const e = g.embers[i];
        e.t += dt;
        const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
        if (e.t > 0.3 && (d < 300 || g.phase === 'clear')) { e.vx += dx / d * 3200 * dt; e.vy += dy / d * 3200 * dt; }
        e.vx *= Math.exp(-3 * dt); e.vy *= Math.exp(-3 * dt);
        e.x += e.vx * dt; e.y += e.vy * dt;
        if (d < 50 && e.t > 0.2) {
          g.embers.splice(i, 1); g.score += 20 * g.mult;
          g.emberStep = g.emberT > 0 ? Math.min(12, g.emberStep + 1) : 0; g.emberT = 0.5; sfx.coin(g.emberStep);
        } else if (e.t > 10) g.embers.splice(i, 1);
      }
      if (g.heart && Math.hypot(g.heart.x - p.x, g.heart.y - p.y) < 62) {
        g.heart = null; if (g.hearts < g.maxHearts) g.hearts++;
        sfx.power(); parts.burst(p.x, p.y, C.heart, 20, 400, { life: 0.5, size: 4 }); pops.add(p.x, p.y - 50, '+1', C.heart, 40);
      }

      /* ---- waves, the door, the way on ---- */
      if (g.phase === 'fight') {
        if (g.waves.length && !g.spawns.length && g.foes.length <= 1) nextWave();
        else if (!g.waves.length && !g.spawns.length && !g.foes.length) {
          g.phase = 'clear'; g.phaseT = 0; g.orbs.length = 0;
          const bonus = 250 * room * (g.flawless ? 2 : 1);
          g.score += bonus;
          sfx.clear(); AG.input.rumble(0.4, 0.6, 220);
          banner.show(g.flawless ? 'FLAWLESS' : 'CHAMBER CLEAR', '+' + AG.u.fmt(bonus) + ' \u00b7 take the door', g.flawless ? C.brute : g.tint, 1.6);
          if (g.hearts < g.maxHearts && (room % 3 === 0 || g.hearts <= 2)) g.heart = { x: W / 2, y: Y0 + 170 };
        }
      } else if (g.phase === 'clear' && p.y < Y0 - 10) { g.phase = 'travel'; g.phaseT = 0; sfx.select(); }
    }

    /* ---------- drawing ---------- */
    function poly(c, n, r, rot) { c.beginPath(); for (let i = 0; i < n; i++) { const a = rot + i * TAU / n; if (i) c.lineTo(Math.cos(a) * r, Math.sin(a) * r); else c.moveTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); }

    function drawFoe(c, f) {
      const col = f.flash > 0 ? '#ffffff' : C[f.kind];
      c.save(); c.translate(f.x, f.y); c.scale(SC, SC);
      if (f.kind === 'wisp') {
        const a = Math.atan2(f.vy, f.vx); c.rotate(a);
        const fl = Math.sin(f.t * 18) * 5;
        c.beginPath(); c.moveTo(24, 0); c.quadraticCurveTo(8, -22, -14, -14); c.lineTo(-34 - fl, 0); c.lineTo(-14, 14); c.quadraticCurveTo(8, 22, 24, 0); c.closePath();
        gfx.neon(c, col, 4, 0.35);
        c.fillStyle = '#fff'; c.beginPath(); c.arc(8, 0, 6, 0, TAU); c.fill();
      } else if (f.kind === 'spitter') {
        poly(c, 6, f.br, f.t * 0.6); gfx.neon(c, col, 4, 0.25);
        const a = Math.atan2(p.y - f.y, p.x - f.x), aim = f.state === 'aim';
        c.fillStyle = aim ? '#fff' : col; c.beginPath(); c.arc(Math.cos(a) * 9, Math.sin(a) * 9, aim ? 10 : 7, 0, TAU); c.fill();
      } else if (f.kind === 'charger') {
        const a = f.state === 'move' ? Math.atan2(p.y - f.y, p.x - f.x) : Math.atan2(f.dy, f.dx);
        c.rotate(a + (f.state === 'stun' ? Math.sin(f.t * 30) * 0.2 : 0));
        if (f.state === 'wind') c.translate(-10 + rand(-2, 2), rand(-2, 2));
        c.beginPath(); c.moveTo(36, 0); c.lineTo(-22, -28); c.lineTo(-10, 0); c.lineTo(-22, 28); c.closePath();
        gfx.neon(c, col, 5, 0.3);
        c.beginPath(); c.moveTo(18, -12); c.lineTo(40, -26); c.moveTo(18, 12); c.lineTo(40, 26); gfx.neon(c, '#fff', 3);
      } else if (f.kind === 'brute') {
        const s = f.state === 'wind' ? 1 + (0.6 - f.st) * 0.3 : 1; c.scale(s, s);
        poly(c, 8, f.br, TAU / 16); gfx.neon(c, col, 6, 0.3);
        poly(c, 8, f.br * 0.5, TAU / 16); gfx.neon(c, col, 3);
      } else {
        poly(c, 10, f.br, f.t * 0.5); gfx.neon(c, col, 7, 0.22);
        poly(c, 5, f.br * 0.62, -f.t * 0.9); gfx.neon(c, f.state === 'stun' ? '#fff' : col, 5, 0.3);
        c.fillStyle = f.state === 'burst' || f.state === 'wind' ? '#fff' : col; c.beginPath(); c.arc(0, 0, 16 + Math.sin(f.t * 8) * 3, 0, TAU); c.fill();
      }
      c.restore();
      gfx.glow(c, f.x, f.y, f.r * 2.6, C[f.kind], 0.3);
      // a charge shows its line before it comes
      if (f.state === 'wind' && (f.kind === 'charger' || f.kind === 'boss')) {
        c.save(); c.globalAlpha = 0.25 + 0.4 * (1 - clamp(f.st / 0.7, 0, 1)); c.strokeStyle = C[f.kind]; c.lineWidth = f.r * 1.4; c.lineCap = 'butt'; c.setLineDash([26, 18]);
        c.beginPath(); c.moveTo(f.x + f.dx * f.r, f.y + f.dy * f.r); c.lineTo(f.x + f.dx * 900, f.y + f.dy * 900); c.stroke(); c.restore();
      }
    }

    function draw(c) {
      c.drawImage(floor, 0, 0);
      // the door in the north wall
      const open = g.phase === 'clear' || g.phase === 'travel';
      if (open) {
        const pulse = 0.6 + 0.4 * Math.sin(g.t * 5);
        c.fillStyle = g.tint; c.globalAlpha = 0.25 + pulse * 0.2; c.fillRect(W / 2 - DOOR, Y0 - 70, DOOR * 2, 74); c.globalAlpha = 1;
        gfx.glow(c, W / 2, Y0 - 20, 240, g.tint, 0.7);
        if (!AG.demo) { const b = Math.sin(g.t * 6) * 8; c.beginPath(); c.moveTo(W / 2 - 26, Y0 + 86 + b); c.lineTo(W / 2, Y0 + 56 + b); c.lineTo(W / 2 + 26, Y0 + 86 + b); gfx.neon(c, '#fff', 6); }
      } else {
        c.beginPath();
        for (let i = 0; i <= 5; i++) { const x = W / 2 - DOOR + i * DOOR * 0.4; c.moveTo(x, Y0 - 64); c.lineTo(x, Y0 + 2); }
        c.moveTo(W / 2 - DOOR, Y0 + 2); c.lineTo(W / 2 + DOOR, Y0 + 2);
        gfx.neon(c, C.charger, 5);
      }
      for (const [tx, ty] of TORCHES) {
        const fl = Math.sin(g.t * 11 + tx) * 0.5 + Math.sin(g.t * 17 + ty) * 0.5;
        c.fillStyle = C.ember; c.beginPath(); c.moveTo(tx - 9, ty + 12); c.quadraticCurveTo(tx - 12, ty - 6, tx + fl * 3, ty - 22 - fl * 5); c.quadraticCurveTo(tx + 12, ty - 6, tx + 9, ty + 12); c.closePath(); c.fill();
        gfx.glow(c, tx, ty, 150 + fl * 16, C.ember, 0.5);
      }

      for (const b of g.pillars) {
        c.fillStyle = '#120e26'; c.fillRect(b.x, b.y, b.w, b.h);
        c.beginPath(); c.rect(b.x, b.y, b.w, b.h); gfx.neon(c, g.tint, 4);
        c.globalAlpha = 0.2; c.fillStyle = g.tint; c.fillRect(b.x + 10, b.y + 10, b.w - 20, 8); c.globalAlpha = 1;
      }
      for (const r of g.rings) {
        const k = 1 - r.t / r.d;
        c.globalAlpha = 0.16 + k * 0.2; c.fillStyle = C.brute; c.beginPath(); c.arc(r.f.x, r.f.y, r.r * k, 0, TAU); c.fill();
        c.globalAlpha = 0.9; c.strokeStyle = C.brute; c.lineWidth = 4; c.beginPath(); c.arc(r.f.x, r.f.y, r.r, 0, TAU); c.stroke(); c.globalAlpha = 1;
      }
      for (const s of g.spawns) {
        const k = clamp(1 - s.t / 0.9, 0, 1), col = C[s.kind], r = KIND[s.kind].r * SC + 16;
        c.globalAlpha = 0.4 + k * 0.5; c.strokeStyle = col; c.lineWidth = 4; c.setLineDash([12, 10]); c.lineDashOffset = g.t * 60;
        c.beginPath(); c.arc(s.x, s.y, r * (1.6 - k * 0.6), 0, TAU); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
        gfx.glow(c, s.x, s.y, r * 2 * k, col, 0.5);
      }
      for (const e of g.embers) { c.fillStyle = C.ember; c.beginPath(); c.arc(e.x, e.y, 6 + Math.sin(g.t * 10 + e.x) * 1.5, 0, TAU); c.fill(); gfx.glow(c, e.x, e.y, 26, C.ember, 0.6); }
      if (g.heart) {
        const b = Math.sin(g.t * 4) * 6;
        c.save(); c.translate(g.heart.x, g.heart.y + b); heartPath(c, 26); gfx.neon(c, C.heart, 4, 0.5); c.restore();
        gfx.glow(c, g.heart.x, g.heart.y, 80, C.heart, 0.5);
      }
      for (const f of g.foes) if (!f.dead) drawFoe(c, f);
      for (const o of g.orbs) {
        c.fillStyle = '#fff'; c.beginPath(); c.arc(o.x, o.y, 8, 0, TAU); c.fill();
        c.strokeStyle = C.orb; c.lineWidth = 4; c.beginPath(); c.arc(o.x, o.y, o.r, 0, TAU); c.stroke();
        gfx.glow(c, o.x, o.y, 40, C.orb, 0.6);
      }

      // the knight
      if (g.phase !== 'dead' && !(p.inv > 0 && Math.floor(g.t * 20) % 2)) {
        const big = p.combo === 3 && p.slash > 0;
        let sword = p.fa + 0.9;
        if (p.slash > 0) {
          const k = 1 - p.slash / p.dur, reach = big ? 235 : 205, span = big ? TAU : 2.5;
          const a0 = p.fa - p.swing * span / 2, a = a0 + p.swing * span * k;
          sword = a;
          c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
          for (let i = 0; i < 5; i++) {
            const tail = a - p.swing * Math.min(span * k, 0.3 + i * 0.22);
            c.globalAlpha = 0.34 - i * 0.055; c.strokeStyle = i ? C.hero : C.blade; c.lineWidth = 64 - i * 6;
            c.beginPath(); c.arc(p.x, p.y, reach - 44, Math.min(a, tail), Math.max(a, tail)); c.stroke();
          }
          c.globalAlpha = 0.9; c.strokeStyle = '#fff'; c.lineWidth = 4;
          c.beginPath(); c.arc(p.x, p.y, reach - 8, Math.min(a, a - p.swing * Math.min(span * k, 0.9)), Math.max(a, a - p.swing * Math.min(span * k, 0.9))); c.stroke();
          c.restore();
        }
        if (p.dash > 0) for (let i = 1; i <= 3; i++) { c.globalAlpha = 0.4 - i * 0.1; c.fillStyle = C.hero; c.beginPath(); c.arc(p.x - p.dx * i * 44, p.y - p.dy * i * 44, PR, 0, TAU); c.fill(); c.globalAlpha = 1; }
        // sword
        c.beginPath(); c.moveTo(p.x + Math.cos(sword) * 28, p.y + Math.sin(sword) * 28); c.lineTo(p.x + Math.cos(sword) * (p.slash > 0 ? 195 : 84), p.y + Math.sin(sword) * (p.slash > 0 ? 195 : 84));
        gfx.neon(c, C.blade, 6);
        c.save(); c.translate(p.x, p.y); c.rotate(p.fa); c.scale(SC, SC);
        c.beginPath(); c.arc(0, 0, 24, 0, TAU); gfx.neon(c, C.hero, 5, 0.4);
        c.fillStyle = '#fff'; c.fillRect(8, -9, 9, 18);
        c.beginPath(); c.arc(0, 0, 33, -2.3, -0.9); c.strokeStyle = g.tint; c.lineWidth = 7; c.lineCap = 'round'; c.stroke();
        c.restore();
        gfx.glow(c, p.x, p.y, 220, C.hero, 0.32);
      }
      parts.draw(c); pops.draw(c);
      if (g.fade > 0) { c.globalAlpha = g.fade; c.fillStyle = '#05030f'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
      if (AG.demo) return;

      AG.hud(c, {
        score: g.score, best: AG.scores.get('ember'), lives: g.hearts, label: 'CHAMBER ' + g.room, sub: g.room % 5 === 0 ? 'WARDEN' : 'DEPTH ' + (g.tier + 1), accent: C.hero, mult: g.mult,
        lifeIcon(k) { heartPath(k, 13); k.fillStyle = C.heart; k.fill(); }
      });
      const boss = g.foes.find(f => f.kind === 'boss');
      if (boss) {
        const k = clamp(boss.hp / boss.hp0, 0, 1);
        gfx.text(c, 'THE WARDEN', W / 2, H - 58, 24, C.boss, 'center', 'ui', 700);
        c.globalAlpha = 0.35; c.fillStyle = '#fff'; c.fillRect(W / 2 - 400, H - 38, 800, 12);
        c.globalAlpha = 1; c.fillStyle = C.boss; c.fillRect(W / 2 - 400, H - 38, 800 * k, 12);
      }
      banner.draw(c);
    }

    /* attract-mode knight: close on the nearest defender, step out of the way of what is coming */
    const bot = { side: 1, sideT: 0, lx: 0, ly: 0, stuck: 0 };
    function ai(ctl, dt) {
      dt = dt || 1 / 60;
      ctl.mx = 0; ctl.my = 0; ctl.fire = false; ctl.alt = false;
      if (g.phase === 'dead' || g.phase === 'travel') return;
      let mx = 0, my = 0;
      if (g.phase === 'clear') {
        const t = g.heart || (Math.abs(p.x - W / 2) > 50 && p.y < Y0 + 200 ? { x: W / 2, y: Y0 + 220 } : { x: W / 2, y: Y0 - 80 });
        const d = Math.hypot(t.x - p.x, t.y - p.y) || 1; mx = (t.x - p.x) / d; my = (t.y - p.y) / d;
      } else {
        let near = null, nd = 1e9;
        for (const f of g.foes) { const d = Math.hypot(f.x - p.x, f.y - p.y) - f.r; if (d < nd) { nd = d; near = f; } }
        if (near) {
          const dx = near.x - p.x, dy = near.y - p.y, d = Math.hypot(dx, dy) || 1;
          const danger = (near.kind === 'brute' && near.state === 'wind') || (near.kind === 'boss' && nd < 70);
          if (danger) { mx = -dx / d; my = -dy / d; }
          else if (nd > 130) { mx = dx / d; my = dy / d; }
          else { mx = dx / d * 0.3; my = dy / d * 0.3; }
          if (nd < 165 && !danger) ctl.fireHit = true;
        } else if (g.spawns.length) { const s = g.spawns[0], d = Math.hypot(s.x - p.x, s.y - p.y) || 1; if (d > 260) { mx = (s.x - p.x) / d * 0.6; my = (s.y - p.y) / d * 0.6; } }
        // sidestep charges and orbs
        for (const f of g.foes) if ((f.state === 'wind' || f.state === 'charge') && f.kind !== 'brute') {
          const rx = p.x - f.x, ry = p.y - f.y, along = rx * f.dx + ry * f.dy, across = rx * -f.dy + ry * f.dx;
          if (along > 0 && Math.abs(across) < 140) { const s = across >= 0 ? 1 : -1; mx = -f.dy * s; my = f.dx * s; if (f.state === 'charge' && along < 420) ctl.altHit = true; }
        }
        for (const o of g.orbs) {
          const rx = p.x - o.x, ry = p.y - o.y, sp = Math.hypot(o.vx, o.vy) || 1, ux = o.vx / sp, uy = o.vy / sp, along = rx * ux + ry * uy, across = rx * -uy + ry * ux;
          if (along > 0 && along < 300 && Math.abs(across) < 80) { const s = across >= 0 ? 1 : -1; mx += -uy * s * 1.4; my += ux * s * 1.4; }
        }
      }
      // slide round pillars when blocked
      if (Math.hypot(p.x - bot.lx, p.y - bot.ly) < 40 * dt && Math.hypot(mx, my) > 0.5) bot.stuck += dt; else bot.stuck = Math.max(0, bot.stuck - dt);
      bot.lx = p.x; bot.ly = p.y;
      if (bot.stuck > 0.25) { bot.sideT = 0.5; bot.side = -bot.side; bot.stuck = 0; }
      if (bot.sideT > 0) { bot.sideT -= dt; const ox = mx; mx = -my * bot.side + mx * 0.2; my = ox * bot.side + my * 0.2; }
      const m = Math.hypot(mx, my);
      if (m > 1) { mx /= m; my /= m; }
      ctl.mx = mx; ctl.my = my;
    }

    buildRoom(1);
    banner.show('EMBERKEEP', 'Clear the chamber, take the door', C.hero, 2);
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => 'Reached chamber ' + g.room + ' \u00b7 ' + g.kills + ' felled'
    };
  }

  AG.games.push({
    id: 'ember', title: 'Emberkeep', music: 'ember', volume: 2,
    genre: 'Dungeon action',
    tagline: 'Fight down through the keep one chamber at a time. Three-swing combos, a dash that passes through anything, and a warden every fifth door.',
    accent: '#b48cff', accent2: '#ffb347',
    controls: [['Move', 'stick'], ['Sword \u00b7 hold to combo', 'A'], ['Dash', 'B']],
    tips: 'Every kill raises the chain to x8. Getting hit resets it.',
    create
  });
})();
