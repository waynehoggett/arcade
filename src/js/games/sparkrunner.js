'use strict';
/* Sparkrunner: a side-scrolling platformer. Run, double jump and spark-dash across rooftops built fresh
   for every stage. Stomp or dash through what is in the way, collect cells, reach the beacon. */
(function () {
  const { clamp, rand, TAU, damp, lerp, approach } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;

  const T = 60, ROWS = 18;
  const Z = 1.5, VW = W / Z, VH = H / Z;      // the camera shows a 1280 x 720 window of the level
  const C = { p: '#b6ff3d', scarf: '#3df2ff', cell: '#ffe14d', crawler: '#ff5fa2', hopper: '#ff9f1c', drone: '#b48cff', burr: '#ff4d4d', spike: '#ff4d6d', spring: '#3df2ff', flag: '#ffffff' };
  const THEMES = [
    { sky: ['#0a0524', '#2a0f4f', '#5a1d6b'], edge: '#3df2ff', fill: '#0c0a26', far: '#1b1245', glow: '#ff5fa2' },
    { sky: ['#03121f', '#0b3350', '#136a6f'], edge: '#7dffb0', fill: '#061a24', far: '#0c2a44', glow: '#ffe14d' },
    { sky: ['#1a0512', '#4a1030', '#8a2a2a'], edge: '#ffb347', fill: '#1b0a16', far: '#35102c', glow: '#ff7a3d' },
    { sky: ['#050816', '#141f55', '#3a2a8a'], edge: '#b48cff', fill: '#0a0c26', far: '#161a4a', glow: '#3df2ff' }
  ];
  const GRAV = 2700, RUN = 540, JUMP = 1020, JUMP2 = 900, DASH = 1180, DASH_T = 0.17;
  const PW = 34, PH = 54;

  /* ---------- level builder: columns of ground with set pieces, always passable ---------- */
  function build(stage) {
    const r = AG.u.rng(stage * 7919 + 17);
    const ri = (a, b) => Math.floor(a + r() * (b - a + 1));
    const d = Math.min(1, (stage - 1) / 5);
    const len = Math.min(330, 190 + stage * 24);
    const t = new Uint8Array(len * ROWS);
    const L = { len, t, cells: [], foes: [], flags: [], springs: [], goal: 0, start: 0 };
    const set = (x, y, v) => { if (x >= 0 && x < len && y >= 0 && y < ROWS) t[x * ROWS + y] = v; };
    const top = h => ROWS - h;                      // row index of the ground surface for a ground height
    const col = (x, h) => { for (let y = top(h); y < ROWS; y++) set(x, y, 1); };
    const flat = (n, h) => { for (let i = 0; i < n; i++) col(x++, h); };
    const cell = (cx, cy) => L.cells.push({ x: cx * T + T / 2, y: cy * T + T / 2, got: false });
    const arc = (x0, n, h, lift) => { for (let i = 0; i < n; i++) cell(x0 + i, top(h) - 2 - Math.round(Math.sin((i + 0.5) / n * Math.PI) * lift)); };
    const foe = (kind, fx0, h, o) => L.foes.push(Object.assign({ kind, x: fx0 * T + T / 2, y: top(h) * T, h0: h }, o || {}));
    let x = 0, h = 4, sinceFlag = 0;
    flat(14, h); arc(8, 4, h, 0);
    while (x < len - 30) {
      const before = x, roll = r();
      if (sinceFlag > 52) { L.flags.push({ x: x + 2, y: top(h) }); flat(5, h); sinceFlag = 0; continue; }
      if (roll < 0.17) {                             // open ground with something walking on it
        const n = ri(6, 10);
        if (r() < 0.55 + d * 0.3) foe(stage >= 3 && r() < 0.25 + d * 0.2 ? 'burr' : 'crawler', x + ri(3, n - 2), h);
        if (r() < 0.6) arc(x + 1, Math.min(5, n - 2), h, 1);
        flat(n, h);
      } else if (roll < 0.31) {                      // a step up or down
        let dh = ri(1, 2) * (r() < 0.5 ? -1 : 1);
        if (h + dh < 2 || h + dh > 8) dh = -dh;
        h = clamp(h + dh, 2, 8);
        flat(ri(3, 5), h);
      } else if (roll < 0.5) {                       // a gap to clear
        const w = ri(2, 3 + Math.round(d * 2));
        arc(x, w, h, 2);
        x += w;
        h = clamp(h + ri(-1, 1), 2, 8);
        flat(3, h);
      } else if (roll < 0.62) {                      // spikes on the floor
        const n = ri(1, 1 + Math.round(d * 2));
        flat(2, h);
        for (let i = 0; i < n; i++) { set(x, top(h) - 1, 2); col(x, h); cell(x, top(h) - 4); x++; }
        flat(2, h);
      } else if (roll < 0.75) {                      // floating slabs over a drop
        const slabs = ri(2, 3);
        let sh = h;
        for (let s = 0; s < slabs; s++) {
          x += ri(2, 3);
          sh = clamp(sh + ri(-1, 1), 3, 9);
          const w = ri(2, 3);
          for (let i = 0; i < w; i++) { set(x + i, top(sh), 1); cell(x + i, top(sh) - 2); }
          x += w;
        }
        if (r() < 0.4 + d * 0.4) foe('drone', x - 1, sh + 4, { amp: 50 });
        x += 2;
        h = clamp(sh + ri(-1, 0), 2, 8);
        flat(3, h);
      } else if (roll < 0.84 && h <= 4) {            // a spring up to a high ledge
        flat(3, h);
        L.springs.push({ x: x - 1, y: top(h) - 1, t: 0 });
        for (let i = 1; i <= 4; i++) cell(x - 1, top(h) - 2 - i * 1.4);
        h += ri(4, 5);
        flat(ri(5, 7), h);
      } else if (roll < 0.93) {                      // something that hops
        const n = ri(7, 9);
        foe('hopper', x + ri(3, n - 2), h);
        flat(n, h);
      } else {                                       // a low wall with a drone over it
        flat(3, h);
        const wh = ri(1, 2);
        col(x, h + wh); arc(x - 1, 3, h + wh, 1); x++;
        if (r() < 0.5 + d * 0.3) foe('drone', x + 2, h + 3, { amp: 70 });
        flat(4, h);
      }
      sinceFlag += x - before;
    }
    flat(len - x, h);
    L.goal = len - 9; L.goalY = top(h);
    L.startY = top(4);
    return L;
  }

  function create() {
    const parts = new AG.Particles(600), pops = new AG.Popups(), banner = new AG.Banner();
    const g = {
      score: 0, over: false, lives: 4, stage: 1, time: 0, phase: 'play', phaseT: 0, bonus: 5000, cells: 0,
      cam: 0, camY: H - VH, L: null, theme: THEMES[0], spawn: { x: 5 * T, y: 0 }, chain: 0, trail: [], shots: [],
      p: { x: 0, y: 0, vx: 0, vy: 0, face: 1, ground: false, coyote: 0, buffer: 0, jumps: 0, dash: 0, dashCool: 0, airDash: true, inv: 0, run: 0, squash: 0, held: false, dead: 0 }
    };
    const p = g.p;
    let far = null, mid = null;

    function backdrops() {
      const th = g.theme, r = AG.u.rng(g.stage * 31 + 5);
      far = gfx.layer(W, H, (c) => {
        const s = c.createLinearGradient(0, 0, 0, H);
        s.addColorStop(0, th.sky[0]); s.addColorStop(0.6, th.sky[1]); s.addColorStop(1, th.sky[2]);
        c.fillStyle = s; c.fillRect(0, 0, W, H);
        for (let i = 0; i < 150; i++) { c.globalAlpha = 0.25 + r() * 0.6; c.fillStyle = '#fff'; c.fillRect(r() * W, r() * H * 0.6, 2 + r() * 2, 2 + r() * 2); }
        c.globalAlpha = 1;
        // a low moon behind the skyline
        const m = c.createRadialGradient(1380, 380, 20, 1380, 380, 210);
        m.addColorStop(0, '#fff'); m.addColorStop(0.5, th.glow); m.addColorStop(1, 'rgba(0,0,0,0)');
        c.globalAlpha = 0.55; c.fillStyle = m; c.beginPath(); c.arc(1380, 380, 210, 0, TAU); c.fill(); c.globalAlpha = 1;
      });
      mid = gfx.layer(W, 560, (c, w, hh) => {
        // two rows of towers; edges wrap so the layer tiles
        for (let layer = 0; layer < 2; layer++) {
          let x = 0;
          c.fillStyle = layer ? th.fill : th.far;
          while (x < w) {
            const bw = 70 + r() * 150, bh = (layer ? 120 : 220) + r() * (layer ? 190 : 280);
            c.globalAlpha = 1; c.fillStyle = layer ? th.fill : th.far;
            c.fillRect(x, hh - bh, bw, bh);
            c.globalAlpha = layer ? 0.5 : 0.28; c.fillStyle = th.edge; c.fillRect(x, hh - bh, bw, 3);
            c.fillStyle = layer ? th.glow : '#fff';
            for (let i = 0; i < 7; i++) { c.globalAlpha = 0.12 + r() * 0.3; c.fillRect(x + 10 + r() * (bw - 26), hh - bh + 16 + r() * (bh - 30), 8, 12); }
            x += bw + (r() < 0.3 ? 20 + r() * 50 : 0);
          }
        }
        c.globalAlpha = 1;
      });
    }

    function startStage(n) {
      g.stage = n; g.theme = THEMES[(n - 1) % THEMES.length];
      g.L = build(n);
      backdrops();
      g.spawn = { x: 5 * T, y: g.L.startY * T };
      g.bonus = 5000 + n * 500; g.phase = 'play'; g.phaseT = 0; g.shots.length = 0;
      for (const f of g.L.foes) { f.vx = f.kind === 'crawler' || f.kind === 'burr' ? -(80 + n * 10) : 0; f.vy = 0; f.t = rand(2); f.y0 = f.y; f.dead = false; f.ground = true; }
      place(); p.inv = 0;
      g.cam = 0; g.camY = clamp(p.y - VH * 0.64, 0, H - VH);
      banner.show('STAGE ' + n, n === 1 ? 'Reach the beacon' : 'Faster now', C.p, 1.8);
    }
    function place() {
      p.x = g.spawn.x; p.y = g.spawn.y; p.vx = p.vy = 0; p.dash = 0; p.jumps = 0; p.ground = false; p.dead = 0; p.inv = 2; g.trail.length = 0;
    }

    const solid = (tx, ty) => { const L = g.L; if (tx < 0 || tx >= L.len) return true; if (ty < 0 || ty >= ROWS) return false; return L.t[tx * ROWS + ty] === 1; };
    const tileAt = (tx, ty) => { const L = g.L; if (tx < 0 || tx >= L.len || ty < 0 || ty >= ROWS) return 0; return L.t[tx * ROWS + ty]; };
    /* the surface below a point, in tiles, or -1 over a drop */
    function floorBelow(px, py) {
      const tx = Math.floor(px / T);
      for (let ty = Math.max(0, Math.floor(py / T)); ty < ROWS; ty++) if (solid(tx, ty)) return ty;
      return -1;
    }

    /* move a box (x = centre, y = feet) through the tiles one axis at a time */
    function moveBox(o, hw, hh, dt) {
      o.x += o.vx * dt;
      let hitX = false;
      const y0 = Math.floor((o.y - hh + 1) / T), y1 = Math.floor((o.y - 1) / T);
      if (o.vx > 0) { const tx = Math.floor((o.x + hw) / T); for (let ty = y0; ty <= y1; ty++) if (solid(tx, ty)) { o.x = tx * T - hw - 0.01; hitX = true; } }
      else if (o.vx < 0) { const tx = Math.floor((o.x - hw) / T); for (let ty = y0; ty <= y1; ty++) if (solid(tx, ty)) { o.x = (tx + 1) * T + hw + 0.01; hitX = true; } }
      o.y += o.vy * dt;
      let ground = false, hitY = false;
      const x0 = Math.floor((o.x - hw + 1) / T), x1 = Math.floor((o.x + hw - 1) / T);
      if (o.vy >= 0) { const ty = Math.floor(o.y / T); for (let tx = x0; tx <= x1; tx++) if (solid(tx, ty)) { o.y = ty * T; ground = true; } }
      else { const ty = Math.floor((o.y - hh) / T); for (let tx = x0; tx <= x1; tx++) if (solid(tx, ty)) { o.y = (ty + 1) * T + hh + 0.01; hitY = true; } }
      if (ground || hitY) o.vy = 0;
      if (hitX) o.hitX = true;
      return ground;
    }

    function addScore(n, x, y, color) { g.score += n; if (x !== undefined) pops.add(x, y, n, color || '#fff', 26); }

    function hurt(pit) {
      if (p.dead > 0 || (!pit && (p.inv > 0 || p.dash > 0))) return;
      g.lives--; g.chain = 0;
      sfx.hurt(); fx.shake(0.55); fx.flash('#ff4d6d', 0.25); fx.hitstop(0.07); AG.input.rumble(0.9, 0.7, 320);
      parts.burst(p.x, p.y - PH / 2, C.p, 26, 620, { life: 0.6, size: 5 });
      if (g.lives <= 0) { p.dead = 9; g.phase = 'gameover'; g.phaseT = 0; banner.show('SPARK OUT', 'Stage ' + g.stage, C.burr, 2.2); return; }
      if (pit) { p.dead = 0.7; }
      else { p.inv = 1.6; p.vy = -620; p.vx = -p.face * 380; p.dash = 0; }
    }
    function kill(f, how) {
      f.dead = true;
      const sx = f.x;
      const pan = clamp((f.x - g.cam) / VW, 0, 1) * 1.4 - 0.7;
      parts.burst(sx, f.y - 20, C[f.kind], 20, 560, { life: 0.55, size: 5 });
      parts.ring(sx, f.y - 20, C[f.kind], 90, 0.35, 6);
      g.chain++;
      addScore((how === 'stomp' ? 200 : 150) * Math.min(g.chain, 8), f.x, f.y - 50, C[f.kind]);
      if (how === 'stomp') sfx.stomp(); else sfx.boom(pan);
      fx.shake(0.14); fx.hitstop(0.035); AG.input.rumble(0.35, 0.6, 90);
    }

    function update(dt, ctl) {
      g.time += dt; g.phaseT += dt;
      parts.update(dt); pops.update(dt); banner.update(dt);
      const L = g.L;
      for (const s of L.springs) s.t = Math.max(0, s.t - dt);

      if (g.phase === 'gameover') { if (g.phaseT > 2.4) g.over = true; return; }
      if (g.phase === 'clear') {
        // run on past the beacon while the bonus counts in
        p.vx = approach(p.vx, RUN * 0.7, 2600 * dt); p.vy += GRAV * dt; p.face = 1; p.run += dt * 12;
        p.ground = moveBox(p, PW / 2, PH, dt);
        if (g.bonus > 0) { const take = Math.min(g.bonus, Math.ceil(4200 * dt)); g.bonus -= take; g.score += take; if ((g.tick = (g.tick || 0) + dt) > 0.06) { g.tick = 0; sfx.tick(1400); } }
        if (g.phaseT > 2.6) startStage(g.stage + 1);
        return;
      }
      if (p.dead > 0) {            // fell into a drop: a beat, then back to the last flag
        p.dead -= dt;
        if (p.dead <= 0) place();
        return;
      }

      /* ---- run, jump, double jump, dash ---- */
      p.inv = Math.max(0, p.inv - dt); p.dashCool = Math.max(0, p.dashCool - dt);
      p.squash = damp(p.squash, 0, 12, dt);
      if (ctl.fireHit) p.buffer = 0.13; else p.buffer = Math.max(0, p.buffer - dt);
      if (ctl.altHit && p.dash <= 0 && p.dashCool <= 0 && (p.ground || p.airDash)) {
        p.dash = DASH_T; p.dashCool = 0.42; if (!p.ground) p.airDash = false;
        if (Math.abs(ctl.mx) > 0.3) p.face = ctl.mx > 0 ? 1 : -1;
        sfx.dash(); AG.input.rumble(0.2, 0.5, 110);
        parts.ring(p.x, p.y - PH / 2, C.scarf, 80, 0.3, 5);
      }
      if (p.dash > 0) {
        p.dash -= dt; p.vx = p.face * DASH; p.vy = 0;
        if (p.dash <= 0) p.vx = p.face * RUN;
      } else {
        const want = ctl.mx * RUN;
        const rate = p.ground ? (Math.abs(want) > 1 ? 4200 : 5200) : 2600;
        p.vx = approach(p.vx, want, rate * dt);
        if (Math.abs(ctl.mx) > 0.2) p.face = ctl.mx > 0 ? 1 : -1;
        p.vy = Math.min(1500, p.vy + GRAV * dt);
        if (!ctl.fire && p.vy < -320 && p.held) { p.vy = -320; p.held = false; }      // short hop on a quick tap
      }
      p.coyote = p.ground ? 0.1 : Math.max(0, p.coyote - dt);
      if (p.buffer > 0 && p.dash <= 0) {
        if (p.coyote > 0) { p.vy = -JUMP; p.jumps = 1; p.coyote = 0; p.buffer = 0; p.held = true; p.squash = -0.3; sfx.jump(); }
        else if (p.jumps < 2) {
          p.vy = -JUMP2; p.jumps = 2; p.buffer = 0; p.held = true; p.squash = -0.3; sfx.jump();
          parts.ring(p.x, p.y, C.p, 70, 0.3, 5);
          parts.burst(p.x, p.y, C.p, 8, 260, { life: 0.35, size: 3 });
        }
      }
      const wasGround = p.ground, vyIn = p.vy, prevY = p.y;
      p.hitX = false;
      p.ground = moveBox(p, PW / 2, PH, dt);
      if (p.x < g.cam + PW) p.x = g.cam + PW;
      if (p.ground) {
        if (!wasGround) { p.squash = clamp(vyIn / 2200, 0.1, 0.45); if (vyIn > 500) { sfx.land(); parts.burst(p.x, p.y, '#ffffff', 6, 200, { life: 0.3, size: 3 }); } g.chain = 0; }
        p.jumps = 0; p.airDash = true;
        if (Math.abs(p.vx) > 60) p.run += dt * Math.abs(p.vx) * 0.03;
      } else if (wasGround && p.jumps === 0) p.jumps = 1;   // walked off a ledge: one jump left
      g.trail.unshift({ x: p.x, y: p.y - PH * 0.62 }); if (g.trail.length > 12) g.trail.pop();
      if (p.dash > 0) parts.add({ x: p.x, y: p.y - rand(8, PH - 8), vx: -p.face * 200, color: C.scarf, life: 0.25, size: 4 });

      /* ---- hazards under and around the feet ---- */
      const ptx = Math.floor(p.x / T), pty = Math.floor((p.y - 6) / T);
      if (tileAt(ptx, pty) === 2 && p.y > (pty + 1) * T - 34) hurt(false);
      for (const s of L.springs) {
        if (Math.abs(p.x - (s.x * T + T / 2)) < 44 && p.y > s.y * T + 20 && p.y < (s.y + 1) * T + 6 && p.vy >= 0) {
          p.vy = -1560; p.jumps = 1; p.airDash = true; p.held = false; p.ground = false; p.coyote = 0; p.buffer = 0; s.t = 0.3;
          sfx.spring(); AG.input.rumble(0.3, 0.5, 120); parts.ring(p.x, p.y, C.spring, 110, 0.35, 6);
        }
      }
      if (p.y > H + 120) { hurt(true); return; }

      /* ---- cells ---- */
      for (const c of L.cells) {
        if (c.got) continue;
        const dx = c.x - p.x, dy = c.y - (p.y - PH / 2);
        if (dx * dx + dy * dy < 54 * 54) {
          c.got = true; g.cells++;
          g.cellStep = g.cellT > 0 ? Math.min(12, (g.cellStep || 0) + 1) : 0; g.cellT = 0.5;
          sfx.coin(g.cellStep); addScore(50);
          parts.burst(c.x, c.y, C.cell, 6, 240, { life: 0.3, size: 3 });
          if (g.cells % 50 === 0 && g.lives < 6) { g.lives++; sfx.extra(); banner.show('EXTRA SPARK', '', C.p, 1.1); }
        }
      }
      g.cellT = Math.max(0, (g.cellT || 0) - dt);

      /* ---- flags and the beacon ---- */
      for (const f of L.flags) {
        if (!f.on && p.x > f.x * T + T / 2 && Math.abs(p.y - f.y * T) < 200) {
          f.on = true; g.spawn = { x: f.x * T + T / 2, y: f.y * T };
          sfx.power(); pops.add(f.x * T + T / 2, f.y * T - 190, 'CHECKPOINT', '#fff', 24);
          parts.ring(f.x * T + T / 2, f.y * T - 80, C.flag, 140, 0.5, 6);
        }
      }
      if (p.x > L.goal * T) {
        g.phase = 'clear'; g.phaseT = 0; g.bonus = Math.floor(g.bonus);
        sfx.clear(); fx.flash(C.p, 0.22); AG.input.rumble(0.6, 0.8, 300);
        if (g.lives < 6) g.lives++;
        banner.show('STAGE CLEAR', 'Time bonus ' + AG.u.fmt(g.bonus), C.p, 2.4);
        parts.burst(L.goal * T, L.goalY * T - 200, C.p, 50, 800, { life: 1, size: 5, colors: [C.p, C.scarf, '#fff'] });
      }
      g.bonus = Math.max(0, g.bonus - 55 * dt);

      /* ---- the locals ---- */
      for (const f of L.foes) {
        if (f.dead || Math.abs(f.x - p.x) > W) continue;
        f.t += dt;
        if (f.kind === 'crawler' || f.kind === 'burr') {
          f.vy += GRAV * dt; f.hitX = false;
          const gnd = moveBox(f, 20, 34, dt);
          const ahead = Math.floor((f.x + Math.sign(f.vx) * 26) / T);
          if (f.hitX || (gnd && !solid(ahead, Math.floor((f.y + 4) / T))) || tileAt(ahead, Math.floor((f.y - 4) / T)) === 2) f.vx = -f.vx;
        } else if (f.kind === 'hopper') {
          f.vy += GRAV * dt; f.hitX = false;
          const gnd = moveBox(f, 20, 34, dt);
          if (gnd) {
            f.vx = 0; f.wait = (f.wait === undefined ? 0.8 : f.wait) - dt;
            if (f.wait <= 0) {
              f.wait = 1.1 + rand(0.5); f.vy = -900;
              // hop toward the runner, but never off the edge of its own ledge
              const dir = p.x > f.x ? 1 : -1, land = floorBelow(f.x + dir * 150, f.y - 200);
              f.vx = land >= 0 && Math.abs(land * T - f.y) < 200 && tileAt(Math.floor((f.x + dir * 150) / T), land - 1) !== 2 ? dir * 190 : 0;
            }
          }
          if (f.y > H + 200) f.dead = true;
        } else if (f.kind === 'drone') {
          f.y = f.y0 + Math.sin(f.t * 2.2) * (f.amp || 50);
        }
        // contact: stomp from above, dash through, or get stung
        const hw = 26, fh = f.kind === 'drone' ? 40 : 36, fy = f.kind === 'drone' ? f.y + 20 : f.y;
        if (Math.abs(f.x - p.x) < hw + PW / 2 && p.y > fy - fh - 4 && p.y - PH < fy) {
          if (p.dash > 0) kill(f, 'dash');
          else if (vyIn > 100 && prevY <= fy - fh * 0.4 && f.kind !== 'burr') {
            kill(f, 'stomp'); p.vy = ctl.fire ? -980 : -680; p.jumps = 1; p.airDash = true; p.held = ctl.fire;
          } else hurt(false);
        }
      }

      /* ---- camera leads the way the runner faces ---- */
      const target = clamp(p.x - VW * 0.4 + p.face * 90, 0, L.len * T - VW);
      g.cam = Math.max(g.cam > target ? damp(g.cam, target, 3, dt) : damp(g.cam, target, 6, dt), 0);
      g.camY = damp(g.camY, clamp(p.y - VH * 0.64, 0, H - VH), 4, dt);
    }

    /* ---------- drawing ---------- */
    function drawRunner(c, x, y, ghost) {
      const sq = p.squash, sx = 1 + sq * 0.5, sy = 1 - sq * 0.5;
      c.save(); c.translate(x, y); c.scale(p.face * sx, sy);
      if (p.dash > 0) c.scale(1.25, 0.82);
      const run = p.ground && Math.abs(p.vx) > 60 ? Math.sin(p.run) : 0, air = p.ground ? 0 : clamp(p.vy / 900, -1, 1);
      // legs
      c.strokeStyle = C.p; c.lineWidth = 7; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-7, -18); c.lineTo(-7 + run * 13 - air * 4, -2 + Math.min(0, run) * 7);
      c.moveTo(7, -18); c.lineTo(7 - run * 13 + air * 6, -2 + Math.min(0, -run) * 7);
      c.stroke();
      // body
      c.beginPath();
      if (c.roundRect) c.roundRect(-17, -PH, 34, 38, 12); else c.rect(-17, -PH, 34, 38);
      if (ghost) { c.globalAlpha *= 0.5; c.fillStyle = C.scarf; c.fill(); c.restore(); return; }
      gfx.neon(c, C.p, 4, 0.32);
      // visor
      c.fillStyle = '#06101a'; c.beginPath(); if (c.roundRect) c.roundRect(-9, -PH + 9, 24, 13, 6); else c.rect(-9, -PH + 9, 24, 13); c.fill();
      c.fillStyle = '#fff'; c.fillRect(4, -PH + 12, 7, 7);
      c.restore();
    }

    function draw(c) {
      const L = g.L, th = g.theme, cam = g.cam, camY = g.camY;
      c.drawImage(far, 0, 0);
      const ox = -((cam * 0.27) % W), oy = H - 620 + (H - VH - camY) * 0.25;
      c.drawImage(mid, ox, oy); c.drawImage(mid, ox + W, oy);

      c.save(); c.scale(Z, Z); c.translate(-cam, -camY);
      // drops fall away into the dark
      const pit = c.createLinearGradient(0, H - 330, 0, H);
      pit.addColorStop(0, 'rgba(3,2,10,0)'); pit.addColorStop(0.75, 'rgba(3,2,10,0.94)');
      c.fillStyle = pit; c.fillRect(cam - 4, H - 330, VW + 8, 334);
      const x0 = Math.max(0, Math.floor(cam / T) - 1), x1 = Math.min(L.len - 1, Math.floor((cam + VW) / T) + 1);
      // ground: dark blocks, then a neon line along every open top and side
      c.fillStyle = th.fill; c.beginPath();
      for (let tx = x0; tx <= x1; tx++) {
        let run = -1;
        for (let ty = 0; ty <= ROWS; ty++) {
          const s = ty < ROWS && L.t[tx * ROWS + ty] === 1;
          if (s && run < 0) run = ty;
          if (!s && run >= 0) { c.rect(tx * T, run * T, T + 0.5, (ty - run) * T); run = -1; }
        }
      }
      c.fill();
      c.beginPath();
      for (let tx = x0; tx <= x1; tx++) for (let ty = 0; ty < ROWS; ty++) {
        if (L.t[tx * ROWS + ty] !== 1) continue;
        const X = tx * T, Y = ty * T;
        if (!solid(tx, ty - 1)) { c.moveTo(X, Y); c.lineTo(X + T, Y); }
        if (tx > 0 && !solid(tx - 1, ty)) { c.moveTo(X, Y); c.lineTo(X, Y + T); }
        if (tx < L.len - 1 && !solid(tx + 1, ty)) { c.moveTo(X + T, Y); c.lineTo(X + T, Y + T); }
        if (ty < ROWS - 1 && !solid(tx, ty + 1)) { c.moveTo(X, Y + T); c.lineTo(X + T, Y + T); }
      }
      c.lineCap = 'round'; c.strokeStyle = th.edge; c.lineWidth = 5; c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1.6; c.stroke();
      // faint seams inside the blocks
      c.globalAlpha = 0.13; c.strokeStyle = th.edge; c.lineWidth = 2; c.beginPath();
      for (let tx = x0; tx <= x1; tx++) for (let ty = 0; ty < ROWS; ty++) if (L.t[tx * ROWS + ty] === 1 && solid(tx, ty - 1)) { c.moveTo(tx * T + 8, ty * T); c.lineTo(tx * T + T - 8, ty * T); }
      c.stroke(); c.globalAlpha = 1;

      // spikes
      c.beginPath();
      for (let tx = x0; tx <= x1; tx++) for (let ty = 0; ty < ROWS; ty++) if (L.t[tx * ROWS + ty] === 2) {
        const X = tx * T, Y = (ty + 1) * T;
        for (let i = 0; i < 3; i++) { c.moveTo(X + i * 20, Y); c.lineTo(X + i * 20 + 10, Y - 36); c.lineTo(X + i * 20 + 20, Y); }
      }
      gfx.neon(c, C.spike, 3, 0.3);

      for (const s of L.springs) {
        if (s.x < x0 - 1 || s.x > x1 + 1) continue;
        const X = s.x * T + T / 2, Y = (s.y + 1) * T, k = s.t > 0 ? 1.5 : 1;
        c.beginPath(); c.moveTo(X - 24, Y - 18 * k); c.lineTo(X + 24, Y - 18 * k);
        c.moveTo(X - 14, Y); c.lineTo(X + 14, Y - 9 * k); c.lineTo(X - 14, Y - 18 * k);
        gfx.neon(c, C.spring, 5);
        gfx.glow(c, X, Y - 14, 50, C.spring, 0.4);
      }
      for (const f of L.flags) {
        if (f.x < x0 - 2 || f.x > x1 + 2) continue;
        const X = f.x * T + T / 2, Y = f.y * T, col = f.on ? C.p : 'rgba(255,255,255,0.55)';
        c.beginPath(); c.moveTo(X, Y); c.lineTo(X, Y - 150);
        const wv = Math.sin(g.time * 5) * 6;
        c.moveTo(X, Y - 150); c.lineTo(X + 54, Y - 130 + wv); c.lineTo(X, Y - 108);
        gfx.neon(c, col, 4, f.on ? 0.4 : 0);
        if (f.on) gfx.glow(c, X + 20, Y - 130, 70, C.p, 0.5);
      }
      // the beacon at the end of the stage
      if (L.goal >= x0 - 4 && L.goal <= x1 + 4) {
        const X = L.goal * T, Y = L.goalY * T, pulse = 0.6 + 0.4 * Math.sin(g.time * 4);
        c.globalAlpha = 0.16 + 0.1 * pulse; c.fillStyle = C.p; c.fillRect(X - 30, 0, 60, Y); c.globalAlpha = 1;
        c.beginPath(); c.moveTo(X - 46, Y); c.lineTo(X, Y - 220); c.lineTo(X + 46, Y); c.closePath();
        gfx.neon(c, C.p, 5, 0.2);
        gfx.glow(c, X, Y - 220, 150 + pulse * 40, C.p, 0.8);
      }

      // cells
      c.fillStyle = C.cell;
      for (const q of L.cells) {
        if (q.got || q.x < cam - 40 || q.x > cam + W + 40) continue;
        const b = Math.sin(g.time * 4 + q.x * 0.02) * 5, w = 11 * Math.abs(Math.cos(g.time * 3 + q.x * 0.01)) + 3;
        c.beginPath(); c.ellipse(q.x, q.y + b, w, 14, 0, 0, TAU); c.fill();
        gfx.glow(c, q.x, q.y + b, 30, C.cell, 0.5);
      }

      // the locals
      for (const f of L.foes) {
        if (f.dead || f.x < cam - 80 || f.x > cam + W + 80) continue;
        const col = C[f.kind];
        c.save(); c.translate(f.x, f.y);
        if (f.kind === 'crawler' || f.kind === 'burr') {
          const wob = Math.sin(f.t * 12) * 3;
          c.beginPath(); c.moveTo(-24, 0); c.quadraticCurveTo(-26, -34 - wob, 0, -36 - wob); c.quadraticCurveTo(26, -34 - wob, 24, 0); c.closePath();
          gfx.neon(c, col, 4, 0.3);
          if (f.kind === 'burr') { c.beginPath(); for (let i = -2; i <= 2; i++) { c.moveTo(i * 9 - 5, -34 + Math.abs(i) * 4); c.lineTo(i * 9, -52 + Math.abs(i) * 5); c.lineTo(i * 9 + 5, -34 + Math.abs(i) * 4); } gfx.neon(c, '#fff', 2.5); }
          const d = f.vx > 0 ? 1 : -1;
          c.fillStyle = '#fff'; c.fillRect(d * 8 - 3, -24, 6, 8); c.fillRect(d * 8 + 7 * d - 3, -24, 6, 8);
        } else if (f.kind === 'hopper') {
          const sq = f.vy < -100 ? 1.2 : (f.wait !== undefined && f.wait < 0.25 ? 0.75 : 1);
          c.scale(1 / Math.sqrt(sq), sq);
          c.beginPath(); c.moveTo(-22, 0); c.lineTo(-16, -30); c.lineTo(0, -40); c.lineTo(16, -30); c.lineTo(22, 0); c.closePath();
          gfx.neon(c, col, 4, 0.3);
          c.fillStyle = '#fff'; c.fillRect(-9, -26, 6, 8); c.fillRect(4, -26, 6, 8);
        } else {
          c.beginPath(); c.ellipse(0, 0, 28, 18, 0, 0, TAU); gfx.neon(c, col, 4, 0.3);
          c.beginPath(); c.moveTo(-34, -22); c.lineTo(34, -22); c.strokeStyle = col; c.lineWidth = 3 + Math.sin(f.t * 40) * 1.5; c.stroke();
          c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 6, 0, TAU); c.fill();
        }
        c.restore();
        gfx.glow(c, f.x, f.y - 16, 54, col, 0.3);
      }

      // the runner: scarf first, then afterimages when dashing
      if (p.dead <= 0 && !(p.inv > 0 && g.phase === 'play' && Math.floor(g.time * 20) % 2)) {
        if (g.trail.length > 2) {
          c.beginPath(); c.moveTo(p.x - p.face * 12, p.y - PH * 0.62);
          for (let i = 1; i < g.trail.length; i++) c.lineTo(g.trail[i].x - p.face * 12, g.trail[i].y + Math.sin(g.time * 14 + i) * 3 + i * 1.2);
          c.strokeStyle = C.scarf; c.lineWidth = 7; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
        }
        if (p.dash > 0) for (let i = 1; i <= 3; i++) { c.globalAlpha = 0.5 - i * 0.12; drawRunner(c, p.x - p.face * i * 46, p.y, true); c.globalAlpha = 1; }
        drawRunner(c, p.x, p.y);
        gfx.glow(c, p.x, p.y - PH / 2, 90, C.p, 0.3);
      }
      parts.draw(c); pops.draw(c);
      c.restore();
      if (AG.demo) return;
      AG.hud(c, {
        score: g.score, best: AG.scores.get('spark'), lives: g.lives, label: 'STAGE ' + g.stage, sub: 'BONUS ' + AG.u.fmt(g.bonus), accent: C.p,
        mult: g.chain > 1 ? Math.min(g.chain, 8) : 0,
        lifeIcon(k) { k.fillStyle = C.p; k.beginPath(); if (k.roundRect) k.roundRect(-12, -14, 24, 28, 8); else k.rect(-12, -14, 24, 28); k.fill(); k.fillStyle = '#06101a'; k.fillRect(-5, -8, 14, 8); }
      });
      // cells and stage progress along the bottom
      c.fillStyle = C.cell; c.beginPath(); c.ellipse(80, H - 52, 10, 14, 0, 0, TAU); c.fill();
      gfx.text(c, String(g.cells), 104, H - 50, 32, '#fff', 'left', 'ui', 700);
      const k = clamp(p.x / (L.goal * T), 0, 1);
      c.globalAlpha = 0.35; c.fillStyle = '#fff'; c.fillRect(W / 2 - 300, H - 54, 600, 4);
      c.globalAlpha = 1; c.fillStyle = C.p; c.fillRect(W / 2 - 300, H - 56, 600 * k, 8);
      c.beginPath(); c.arc(W / 2 - 300 + 600 * k, H - 52, 9, 0, TAU); c.fill();
      banner.draw(c);
    }

    /* attract-mode runner: keep moving right, jump what is in the way */
    const bot = { hold: 0, stuck: 0, lastX: 0 };
    function ai(ctl, dt) {
      dt = dt || 1 / 60;
      ctl.mx = 1; ctl.my = 0; ctl.fire = false; ctl.alt = false;
      if (g.phase !== 'play' || p.dead > 0) return;
      bot.hold = Math.max(0, bot.hold - dt);
      const tx = Math.floor(p.x / T), ty = Math.floor((p.y - 4) / T);
      let jump = false;
      if (p.ground) {
        let spring = false;
        for (const s of g.L.springs) if (s.x >= tx && s.x <= tx + 4 && Math.abs(s.y - ty) <= 1) spring = true;
        const wall = solid(tx + 1, ty) || solid(tx + 2, ty);
        const gap = floorBelow(p.x + 70, p.y - 10) < 0 || floorBelow(p.x + 70, p.y - 10) > ty + 3;
        const spike = tileAt(tx + 1, ty) === 2 || tileAt(tx + 2, ty) === 2;
        let foe = false;
        for (const f of g.L.foes) if (!f.dead && f.x > p.x && f.x - p.x < 190 && Math.abs(f.y - p.y) < 90) foe = true;
        if (!spring && (wall || gap || spike || foe)) jump = true;
      } else {
        // over a drop and falling: spend the second jump, then the dash
        const below = floorBelow(p.x + 30, p.y), spikeBelow = below >= 0 && tileAt(Math.floor((p.x + 30) / T), below - 1) === 2;
        if (p.vy > 200 && (below < 0 || spikeBelow || solid(tx + 1, ty))) { if (p.jumps < 2) jump = true; else if (p.airDash && below < 0) ctl.altHit = true; }
        for (const f of g.L.foes) if (!f.dead && f.kind === 'burr' && Math.abs(f.x - p.x) < 80 && f.y > p.y && f.y - p.y < 160 && p.jumps < 2) jump = true;
      }
      if (Math.abs(p.x - bot.lastX) < 1) bot.stuck += dt; else bot.stuck = 0;
      bot.lastX = p.x;
      if (bot.stuck > 0.3) { jump = true; bot.stuck = 0; }
      if (jump && bot.hold <= 0) { ctl.fireHit = true; bot.hold = 0.34; }
      ctl.fire = bot.hold > 0;
    }

    startStage(1);
    banner.show('SPARKRUNNER', 'Reach the beacon', C.p, 1.8);
    return { update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; }, summary: () => 'Reached stage ' + g.stage + ' \u00b7 ' + g.cells + ' cells' };
  }

  AG.games.push({
    id: 'spark', title: 'Sparkrunner', music: 'spark', volume: 2,
    genre: 'Side-scrolling platformer',
    tagline: 'Sprint the neon rooftops. Double jump the gaps, dash straight through trouble and reach the beacon before the bonus runs dry.',
    accent: '#b6ff3d', accent2: '#3df2ff',
    controls: [['Run', 'stick'], ['Jump \u00b7 double jump', 'A'], ['Dash', 'B']],
    tips: 'Stomp one enemy after another without landing to build the chain.',
    create
  });
})();
