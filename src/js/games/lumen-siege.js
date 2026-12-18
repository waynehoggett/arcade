'use strict';
/* Lumen Siege: a formation shooter. Glyph swarms march down on the city; hold the line.
   Fire: A / RT. Barriers erode from both sides. Couriers crossing the top drop power capsules. */
(function () {
  const { clamp, rand, randi, pick, chance, TAU, damp, smooth } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;

  const C = {
    player: '#7df9ff', shot: '#d9ffff', mote: '#ff4fd8', prism: '#a678ff', warden: '#ffb347',
    bolt: '#ff5577', barrier: '#39e6c0', courier: '#fff06a', sky0: '#07031a', sky1: '#1d0a3d'
  };
  const COLS = 11, ROWS = 5, SPX = 118, SPY = 84;
  const PLAYER_Y = 968, LINE_Y = 890;                 // formation crossing LINE_Y means the city is overrun
  const BC = 11, BR = 6, CS = 16;                     // barrier cells
  const TYPES = [
    { kind: 'warden', hp: 2, pts: 40, color: C.warden },
    { kind: 'prism', hp: 1, pts: 20, color: C.prism },
    { kind: 'prism', hp: 1, pts: 20, color: C.prism },
    { kind: 'mote', hp: 1, pts: 10, color: C.mote },
    { kind: 'mote', hp: 1, pts: 10, color: C.mote }
  ];
  const LAYOUTS = [
    () => true,
    (c) => c !== 3 && c !== 7,
    (c, r) => Math.abs(c - 5) + Math.abs(r - 2) * 1.7 <= 5.6,
    (c, r) => r === 0 || r === 4 || c < 2 || c > 8 || c === 5,
    (c, r) => (c + r) % 3 !== 0
  ];
  const POWERS = {
    twin: { color: '#7df9ff', name: 'TWIN SHOT', letter: 'T', time: 12 },
    rapid: { color: '#ffe066', name: 'RAPID FIRE', letter: 'R', time: 10 },
    pierce: { color: '#ff7ad9', name: 'PIERCING', letter: 'P', time: 10 },
    aegis: { color: '#8affc1', name: 'AEGIS SHIELD', letter: 'A', time: 0 },
    mend: { color: '#39e6c0', name: 'BARRIERS MENDED', letter: 'M', time: 0 }
  };

  /* backdrops are painted once and reused by every session */
  let nebula = null, skyline = null;
  function backdrops() {
    if (nebula) return;
    nebula = gfx.layer(960, 540, (c, w, h) => {
      const blobs = [[200, 150, 320, '#5b1e9e'], [700, 110, 280, '#a01d7a'], [520, 330, 360, '#22308f'], [880, 420, 240, '#6d1fa8'], [90, 430, 260, '#1b4a8a']];
      c.globalCompositeOperation = 'lighter';
      for (const [x, y, r, col] of blobs) {
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.globalAlpha = 0.34; c.fillStyle = g; c.fillRect(0, 0, w, h);
      }
    });
    skyline = gfx.layer(W, 150, (c, w, h) => {
      let x = -10;
      const r = AG.u.rng(7);
      c.fillStyle = '#120a2e';
      const tops = [];
      while (x < w) {
        const bw = 44 + r() * 80, bh = 34 + r() * 96;
        c.fillRect(x, h - bh, bw, bh);
        tops.push([x, h - bh, bw]);
        // lit windows
        for (let wy = h - bh + 12; wy < h - 14; wy += 16) for (let wx = x + 8; wx < x + bw - 10; wx += 14) {
          if (r() < 0.3) { c.fillStyle = r() < 0.5 ? 'rgba(125,249,255,0.55)' : 'rgba(255,79,216,0.5)'; c.fillRect(wx, wy, 6, 8); c.fillStyle = '#120a2e'; }
        }
        x += bw + 3;
      }
      c.strokeStyle = 'rgba(166,120,255,0.8)'; c.lineWidth = 2;
      for (const [tx, ty, tw] of tops) { c.beginPath(); c.moveTo(tx, ty); c.lineTo(tx + tw, ty); c.stroke(); }
    });
  }

  function create() {
    backdrops();
    const parts = new AG.Particles(900), pops = new AG.Popups(), banner = new AG.Banner();
    const stars = [];
    for (let i = 0; i < 150; i++) stars.push({ x: rand(W), y: rand(H - 120), z: rand(0.3, 1), ph: rand(TAU) });

    const g = {
      score: 0, over: false, lives: 3, wave: 0, time: 0, phase: 'intro', phaseT: 0,
      enemies: [], total: 0, alive: 0, fx: 0, fy: 0, dir: 1, drop: 0, beat: 0, speed: 0,
      shots: [], bolts: [], caps: [], barriers: [], courier: null, courierT: rand(9, 14),
      fireT: 1.5, diveT: 6, chain: 0, chainT: 0, nextLife: 3000, cityHit: 0,
      p: { x: W / 2, vx: 0, alive: true, respawn: 0, inv: 2, cool: 0, aegis: false, twin: 0, rapid: 0, pierce: 0, recoil: 0 }
    };
    const p = g.p;

    function buildBarriers() {
      g.barriers = [];
      for (let i = 0; i < 4; i++) {
        const cx = W * (i + 1) / 5, cells = new Uint8Array(BC * BR);
        for (let r = 0; r < BR; r++) for (let c = 0; c < BC; c++) {
          let on = true;
          if (r === 0 && (c < 2 || c > BC - 3)) on = false;
          if (r === 1 && (c < 1 || c > BC - 2)) on = false;
          if (r >= 4 && c >= 4 && c <= 6) on = false;
          cells[r * BC + c] = on ? 1 : 0;
        }
        g.barriers.push({ x0: cx - BC * CS / 2, y0: 770, cells, shape: cells.slice() });
      }
    }
    function mendBarriers(frac) {
      for (const b of g.barriers) for (let i = 0; i < b.cells.length; i++) if (b.shape[i] && !b.cells[i] && Math.random() < frac) b.cells[i] = 1;
    }
    /* erode the barrier around a point; true if something solid was there */
    function hitBarrier(x, y, blast) {
      for (const b of g.barriers) {
        const c = Math.floor((x - b.x0) / CS), r = Math.floor((y - b.y0) / CS);
        if (c < 0 || c >= BC || r < 0 || r >= BR || !b.cells[r * BC + c]) continue;
        for (let rr = r - blast; rr <= r + blast; rr++) for (let cc = c - blast; cc <= c + blast; cc++) {
          if (rr < 0 || rr >= BR || cc < 0 || cc >= BC) continue;
          if ((rr === r && cc === c) || Math.random() < 0.55) b.cells[rr * BC + cc] = 0;
        }
        parts.burst(x, y, C.barrier, 7, 260, { life: 0.35, size: 3 });
        return true;
      }
      return false;
    }
    function solidAbove(x) {     // would a shot from x chew through our own barrier?
      for (const b of g.barriers) {
        const c = Math.floor((x - b.x0) / CS);
        if (c < 0 || c >= BC) continue;
        for (let r = 0; r < BR; r++) if (b.cells[r * BC + c]) return true;
      }
      return false;
    }

    function startWave() {
      g.wave++;
      g.enemies = [];
      const layout = LAYOUTS[(g.wave - 1) % LAYOUTS.length];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        if (!layout(c, r)) continue;
        const t = TYPES[r];
        g.enemies.push({ col: c, row: r, kind: t.kind, color: t.color, pts: t.pts, hp: t.hp + (t.kind === 'warden' && g.wave > 6 ? 1 : 0), alive: true, state: 'grid', x: 0, y: 0, ox: 0, oy: -900, delay: c * 0.04 + (ROWS - r) * 0.06, hitT: 0, ph: rand(TAU), vx: 0, vy: 0, shots: 0 });
      }
      g.total = g.alive = g.enemies.length;
      g.fx = (W - (COLS - 1) * SPX) / 2; g.fy = 190 + Math.min(g.wave - 1, 6) * 20;
      g.dir = chance(0.5) ? 1 : -1; g.drop = 0;
      g.phase = 'intro'; g.phaseT = 0; g.fireT = 1.2; g.diveT = rand(4, 7);
      g.bolts.length = 0;
      if (g.wave === 1) buildBarriers(); else mendBarriers(0.35);
      banner.show('WAVE ' + g.wave, g.wave === 1 ? 'Hold the line' : pick(['They are faster now', 'Watch for divers', 'Keep the chain alive', 'Guard the barriers']), C.player, 1.7);
      AG.audio.music.rate = 1;
    }

    function addScore(n, x, y, color) {
      const mult = 1 + Math.min(4, Math.floor(g.chain / 4));
      const v = n * mult;
      g.score += v;
      if (x !== undefined) pops.add(x, y, v, color || '#fff', mult > 1 ? 40 : 32);
      if (g.score >= g.nextLife) {
        g.nextLife += 8000; g.lives++;
        sfx.extra(); banner.show('EXTRA SHIP', '', C.player, 1.2);
      }
    }

    function killEnemy(e, byShot) {
      e.alive = false; g.alive--;
      g.chain++; g.chainT = 1.7;
      addScore(e.pts * (e.state === 'dive' ? 2 : 1), e.x, e.y - 30, e.color);
      parts.burst(e.x, e.y, e.color, 18, 520, { life: 0.55, size: 5 });
      parts.burst(e.x, e.y, '#ffffff', 6, 300, { life: 0.3, size: 3 });
      parts.ring(e.x, e.y, e.color, 70, 0.35, 5);
      fx.shake(e.kind === 'warden' ? 0.16 : 0.08);
      sfx.boom((e.x / W) * 1.4 - 0.7);
      AG.input.rumble(0.1, 0.35, 50);
      if (byShot && e.kind === 'warden' && chance(0.12)) dropCapsule(e.x, e.y);
    }
    function dropCapsule(x, y) {
      const pool = ['twin', 'rapid', 'pierce', 'aegis', 'mend'];
      g.caps.push({ x, y, type: pick(pool), t: 0 });
    }

    function hurtPlayer() {
      if (!p.alive || p.inv > 0) return;
      if (p.aegis) {
        p.aegis = false; p.inv = 1.2;
        parts.ring(p.x, PLAYER_Y, POWERS.aegis.color, 150, 0.5, 8);
        sfx.hit(0); fx.shake(0.25); AG.input.rumble(0.5, 0.5, 160);
        return;
      }
      p.alive = false; p.respawn = 1.6; g.lives--; g.chain = 0;
      p.twin = p.rapid = p.pierce = 0;
      g.bolts.length = 0;
      parts.burst(p.x, PLAYER_Y, C.player, 60, 900, { life: 1, size: 6 });
      parts.burst(p.x, PLAYER_Y, '#ffffff', 24, 500, { life: 0.6, size: 4 });
      parts.ring(p.x, PLAYER_Y, C.player, 260, 0.7, 10);
      sfx.bigBoom(); fx.shake(0.8); fx.flash('#ff5577', 0.35); fx.hitstop(0.09);
      AG.input.rumble(1, 0.8, 520);
      if (g.lives <= 0) { g.phase = 'gameover'; g.phaseT = 0; banner.show('CITY LOST', 'Wave ' + g.wave, C.bolt, 2.4); }
    }

    function fire() {
      const maxShots = p.rapid > 0 ? 5 : 2;
      const groups = new Set(g.shots.map(s => s.id)).size;
      if (p.cool > 0 || groups >= maxShots) return;
      p.cool = p.rapid > 0 ? 0.13 : 0.27;
      p.recoil = 1;
      const id = Math.random();
      const mk = dx => g.shots.push({ x: p.x + dx, y: PLAYER_Y - 36, py: PLAYER_Y - 36, pierce: p.pierce > 0, id });
      if (p.twin > 0) { mk(-22); mk(22); } else mk(0);
      sfx.shoot((p.x / W) * 1.2 - 0.6);
      parts.burst(p.x, PLAYER_Y - 38, C.shot, 4, 200, { life: 0.18, size: 3, vy: -200 });
    }

    function slot(e) { return { x: g.fx + e.col * SPX, y: g.fy + e.row * SPY }; }

    function update(dt, ctl) {
      g.time += dt; g.phaseT += dt;
      parts.update(dt); pops.update(dt); banner.update(dt);
      g.cityHit = Math.max(0, g.cityHit - dt * 2);
      if (g.chainT > 0) { g.chainT -= dt; if (g.chainT <= 0) g.chain = 0; }

      /* ---- player ---- */
      if (p.alive) {
        p.vx = damp(p.vx, ctl.mx * 940, 16, dt);
        p.x = clamp(p.x + p.vx * dt, 70, W - 70);
        p.cool -= dt; p.inv -= dt; p.recoil = Math.max(0, p.recoil - dt * 8);
        p.twin -= dt; p.rapid -= dt; p.pierce -= dt;
        if (ctl.fire && g.phase !== 'gameover') fire();
      } else if (g.phase !== 'gameover') {
        p.respawn -= dt;
        if (p.respawn <= 0) { p.alive = true; p.inv = 2.4; p.x = W / 2; p.vx = 0; }
      }

      /* ---- formation ---- */
      const frac = g.total ? g.alive / g.total : 1;
      if (g.phase === 'intro') {
        if (g.phaseT > 1.7) { g.phase = 'play'; g.phaseT = 0; }
      } else if (g.phase === 'play') {
        g.speed = (44 + g.wave * 7) * (1 + 4.4 * (1 - frac) * (1 - frac));
        if (!AG.demo) AG.audio.music.rate = 1 + 0.32 * (1 - frac);
        let minC = COLS, maxC = -1, low = 0;
        for (const e of g.enemies) if (e.alive && e.state !== 'dive') { if (e.col < minC) minC = e.col; if (e.col > maxC) maxC = e.col; if (e.row > low) low = e.row; }
        if (maxC >= 0) {
          g.fx += g.dir * g.speed * dt;
          if (g.dir > 0 && g.fx + maxC * SPX + 44 > W - 60) { g.dir = -1; g.drop += 36; }
          else if (g.dir < 0 && g.fx + minC * SPX - 44 < 60) { g.dir = 1; g.drop += 36; }
          const d = Math.min(g.drop, 240 * dt); g.fy += d; g.drop -= d;
          if (g.fy + low * SPY + 26 > LINE_Y && p.alive) {         // overrun: the swarm reached the line
            g.lives = 1; p.inv = 0; p.aegis = false; hurtPlayer();
          }
        }
      }
      g.beat += dt * (2.2 + g.speed / 36);

      /* ---- enemies ---- */
      for (const e of g.enemies) {
        if (!e.alive) continue;
        e.hitT = Math.max(0, e.hitT - dt * 6);
        const s = slot(e);
        if (e.state === 'grid') {
          if (e.oy !== 0) {      // fly-in at wave start
            const k = clamp((g.phaseT - e.delay) / 0.9, 0, 1);
            e.oy = g.phase === 'intro' && k < 1 ? -900 * (1 - smooth(k)) : 0;
          }
          e.x = s.x; e.y = s.y + e.oy;
        } else if (e.state === 'dive') {
          const tx = p.alive ? p.x : e.x;
          e.vx = damp(e.vx, clamp((tx - e.x) * 2.2, -420, 420), 3, dt);
          e.vy = Math.min(e.vy + 620 * dt, 520 + g.wave * 14);
          e.x += e.vx * dt; e.y += e.vy * dt;
          if (e.shots > 0 && e.y > 420 && e.y < 700 && chance(dt * 2.2)) { e.shots--; spawnBolt(e); }
          if (chance(dt * 30)) parts.add({ x: e.x, y: e.y - 20, vx: rand(-30, 30), vy: -120, color: e.color, life: 0.3, size: 4, kind: 'dot' });
          if (e.y > H + 70) { e.y = -80; e.x = s.x; e.state = 'return'; }
        } else {                 // returning to its slot from above
          const dx = s.x - e.x, dy = s.y - e.y, d = Math.hypot(dx, dy);
          if (d < 14) { e.state = 'grid'; e.oy = 0; }
          else { const v = Math.min(d, 720 * dt); e.x += dx / d * v; e.y += dy / d * v; }
        }
        // touching the player or a barrier
        if (p.alive && Math.abs(e.x - p.x) < 62 && Math.abs(e.y - PLAYER_Y) < 44) { if (e.state === 'dive') killEnemy(e, false); hurtPlayer(); }
        if (e.alive && e.y > 740 && e.y < 880) hitBarrier(e.x + rand(-26, 26), e.y + 18, 1);
      }

      /* ---- enemy fire and dives ---- */
      if (g.phase === 'play' && p.alive) {
        g.fireT -= dt;
        if (g.fireT <= 0 && g.bolts.length < Math.min(9, 3 + g.wave)) {
          const lowest = {};
          for (const e of g.enemies) if (e.alive && e.state === 'grid' && (!lowest[e.col] || lowest[e.col].row < e.row)) lowest[e.col] = e;
          const cols = Object.values(lowest);
          if (cols.length) {
            // half the time, the column nearest the player takes the shot
            let shooter = pick(cols);
            if (chance(0.45)) shooter = cols.reduce((a, b) => (Math.abs(a.x - p.x) < Math.abs(b.x - p.x) ? a : b));
            spawnBolt(shooter);
          }
          g.fireT = rand(0.5, 1.15) * Math.max(0.4, 1 - g.wave * 0.06) * (0.6 + 0.4 * frac);
        }
        if (g.wave >= 2) {
          g.diveT -= dt;
          if (g.diveT <= 0) {
            const cands = g.enemies.filter(e => e.alive && e.state === 'grid' && e.kind !== 'warden');
            if (cands.length > 3) {
              const e = pick(cands);
              e.state = 'dive'; e.vx = (e.x < p.x ? 1 : -1) * 120; e.vy = -260; e.shots = g.wave >= 4 ? 2 : 1;
              AG.audio.tone({ type: 'sawtooth', f: 900, f2: 180, dur: 0.5, vol: 0.12 });
            }
            g.diveT = rand(3.5, 6.5) * Math.max(0.45, 1 - g.wave * 0.05);
          }
        }
      }

      /* ---- courier ---- */
      if (!g.courier) {
        if (g.phase === 'play') { g.courierT -= dt; if (g.courierT <= 0) { const d = chance(0.5) ? 1 : -1; g.courier = { x: d > 0 ? -90 : W + 90, y: 128, dir: d, t: 0 }; } }
      } else {
        const k = g.courier; k.x += k.dir * 310 * dt; k.t += dt;
        if (chance(dt * 40)) parts.add({ x: k.x - k.dir * 44, y: k.y + rand(-6, 6), vx: -k.dir * 160, vy: 0, color: C.courier, life: 0.35, size: 4, kind: 'dot' });
        if (Math.floor(k.t * 7) !== Math.floor((k.t - dt) * 7)) AG.audio.tone({ type: 'square', f: 760 + 180 * Math.sin(k.t * 9), dur: 0.06, vol: 0.05, pan: (k.x / W) * 1.6 - 0.8 });
        if (k.x < -120 || k.x > W + 120) { g.courier = null; g.courierT = rand(14, 22); }
      }

      /* ---- player shots ---- */
      for (let i = g.shots.length - 1; i >= 0; i--) {
        const s = g.shots[i];
        s.py = s.y; s.y -= 1560 * dt;
        let dead = s.y < -40;
        // barriers: sample along the path so a fast shot cannot skip a cell
        for (let y = s.py; !dead && y > s.y; y -= 10) if (hitBarrier(s.x, y, 0)) dead = true;
        if (!dead) for (const e of g.enemies) {
          if (!e.alive || Math.abs(e.x - s.x) > 38 || e.y < s.y - 30 || e.y > s.py + 30) continue;
          if (s.hitSet && s.hitSet.has(e)) continue;
          e.hp--; e.hitT = 1;
          if (e.hp <= 0) killEnemy(e, true);
          else { sfx.hit((e.x / W) * 1.4 - 0.7); parts.burst(s.x, e.y + 20, e.color, 8, 300, { life: 0.3, size: 3 }); }
          if (s.pierce) { (s.hitSet || (s.hitSet = new Set())).add(e); } else { dead = true; break; }
        }
        const k = g.courier;
        if (!dead && k && Math.abs(k.x - s.x) < 60 && Math.abs(k.y - s.y) < 46) {
          dead = true;
          addScore(pick([100, 150, 200, 300]), k.x, k.y - 34, C.courier);
          parts.burst(k.x, k.y, C.courier, 34, 620, { life: 0.8, size: 5 }); parts.ring(k.x, k.y, C.courier, 140, 0.5, 8);
          sfx.boom(0); sfx.power(); fx.shake(0.25); AG.input.rumble(0.4, 0.6, 140);
          dropCapsule(k.x, k.y);
          g.courier = null; g.courierT = rand(15, 24);
        }
        if (!dead) for (let j = g.bolts.length - 1; j >= 0; j--) {      // shots can pick bolts out of the air
          const b = g.bolts[j];
          if (Math.abs(b.x - s.x) < 16 && b.y > s.y - 20 && b.y < s.py + 20) {
            g.bolts.splice(j, 1); parts.burst(b.x, b.y, C.bolt, 8, 260, { life: 0.3, size: 3 });
            AG.audio.tone({ type: 'triangle', f: 1400, f2: 700, dur: 0.05, vol: 0.1 });
            if (!s.pierce) dead = true;
            break;
          }
        }
        if (dead) g.shots.splice(i, 1);
      }

      /* ---- enemy bolts ---- */
      for (let i = g.bolts.length - 1; i >= 0; i--) {
        const b = g.bolts[i];
        const py = b.y; b.y += b.vy * dt; b.t += dt;
        b.x = b.x0 + Math.sin(b.t * 7 + b.ph) * b.wob;
        let dead = b.y > H - 34;
        if (dead) { g.cityHit = 1; parts.burst(b.x, H - 40, C.bolt, 8, 240, { life: 0.3, size: 3, vy: -160 }); }
        if (!dead && (hitBarrier(b.x, b.y, 1) || hitBarrier(b.x, (py + b.y) / 2, 1))) dead = true;
        if (!dead && p.alive && Math.abs(b.x - p.x) < 36 && Math.abs(b.y - PLAYER_Y) < 28) {
          hurtPlayer();
          if (!g.bolts.length) break;      // losing a ship clears every bolt
          dead = true;
        }
        if (dead) g.bolts.splice(i, 1);
      }

      /* ---- capsules ---- */
      for (let i = g.caps.length - 1; i >= 0; i--) {
        const k = g.caps[i]; k.y += 230 * dt; k.t += dt;
        if (p.alive && Math.abs(k.x - p.x) < 60 && Math.abs(k.y - PLAYER_Y) < 46) {
          const pw = POWERS[k.type];
          if (k.type === 'aegis') p.aegis = true;
          else if (k.type === 'mend') mendBarriers(0.8);
          else p[k.type] = pw.time;
          pops.add(p.x, PLAYER_Y - 80, pw.name, pw.color, 34);
          parts.ring(p.x, PLAYER_Y, pw.color, 130, 0.5, 8);
          sfx.power(); AG.input.rumble(0.2, 0.6, 160);
          addScore(50);
          g.caps.splice(i, 1);
        } else if (k.y > H + 40) g.caps.splice(i, 1);
      }

      /* ---- wave flow ---- */
      if (g.phase === 'play' && g.alive <= 0) {
        g.phase = 'clear'; g.phaseT = 0;
        const bonus = 250 * g.wave;
        g.score += bonus;
        banner.show('WAVE CLEAR', 'Bonus ' + AG.u.fmt(bonus), C.barrier, 2);
        sfx.clear(); AG.input.rumble(0.3, 0.7, 260);
        AG.audio.music.rate = 1;
      }
      if (g.phase === 'clear' && g.phaseT > 2.1) startWave();
      if (g.phase === 'gameover' && g.phaseT > 2.4) g.over = true;
    }

    function spawnBolt(e) {
      const wavy = e.kind === 'prism';
      g.bolts.push({ x: e.x, x0: e.x, y: e.y + 26, vy: Math.min(720, 400 + g.wave * 20) * (wavy ? 0.82 : 1), wob: wavy ? 26 : 0, ph: rand(TAU), t: 0 });
      AG.audio.tone({ type: 'square', f: 420, f2: 160, dur: 0.1, vol: 0.06, pan: (e.x / W) * 1.6 - 0.8 });
    }

    /* ---- drawing ---- */
    function drawEnemy(c, e) {
      const wig = Math.sin(g.beat + e.col * 0.6), flap = Math.sin(g.beat * 2 + e.ph);
      c.save(); c.translate(e.x, e.y);
      if (e.state === 'dive') c.rotate(clamp(e.vx / 500, -0.6, 0.6));
      const col = e.hitT > 0.4 ? '#ffffff' : e.color;
      c.beginPath();
      if (e.kind === 'mote') {
        c.moveTo(0, -22); c.lineTo(24, 0); c.lineTo(0, 22); c.lineTo(-24, 0); c.closePath();
        c.moveTo(14, 12); c.lineTo(26 + wig * 5, 30); c.moveTo(-14, 12); c.lineTo(-26 - wig * 5, 30);
        c.moveTo(9, -14); c.lineTo(18, -30 + wig * 4); c.moveTo(-9, -14); c.lineTo(-18, -30 + wig * 4);
      } else if (e.kind === 'prism') {
        c.moveTo(-28, -18); c.lineTo(28, -18); c.lineTo(0, 26); c.closePath();
        c.moveTo(28, -18); c.lineTo(44, -18 + flap * 16); c.lineTo(22, -4);
        c.moveTo(-28, -18); c.lineTo(-44, -18 + flap * 16); c.lineTo(-22, -4);
      } else {
        for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; const x = Math.cos(a) * 34, y = Math.sin(a) * 27; if (i) c.lineTo(x, y); else c.moveTo(x, y); }
        c.closePath();
      }
      gfx.neon(c, col, 4, 0.2);
      // core
      if (e.kind === 'warden') {
        c.rotate(g.time * 2 + e.ph);
        c.beginPath(); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; if (i) c.lineTo(Math.cos(a) * 13, Math.sin(a) * 13); else c.moveTo(13, 0); } c.closePath();
        c.fillStyle = e.hp > 1 ? '#fff' : 'rgba(255,255,255,0.35)'; c.fill();
      } else {
        c.fillStyle = '#fff'; c.beginPath();
        if (e.kind === 'mote') c.arc(0, 0, 5 + wig, 0, TAU); else c.rect(-10, -9, 20, 4);
        c.fill();
      }
      c.restore();
    }
    function shipPath(c) {
      c.beginPath();
      c.moveTo(0, -36); c.lineTo(13, -8); c.lineTo(42, 14); c.lineTo(42, 25); c.lineTo(13, 18); c.lineTo(0, 27);
      c.lineTo(-13, 18); c.lineTo(-42, 25); c.lineTo(-42, 14); c.lineTo(-13, -8); c.closePath();
    }

    function draw(c) {
      // sky
      const sky = c.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, C.sky0); sky.addColorStop(1, C.sky1);
      c.fillStyle = sky; c.fillRect(-60, -60, W + 120, H + 120);
      c.drawImage(nebula, -60 + Math.sin(g.time * 0.05) * 30, -40, W + 120, H + 80);
      c.fillStyle = '#fff';
      for (const s of stars) {
        c.globalAlpha = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(g.time * (1 + s.z) + s.ph))) * s.z;
        const y = (s.y + g.time * 14 * s.z) % (H - 120);
        c.fillRect(s.x, y, 2 + s.z * 2, 2 + s.z * 2);
      }
      c.globalAlpha = 1;
      // the city we are defending
      c.drawImage(skyline, 0, H - 150);
      c.fillStyle = g.cityHit > 0 ? 'rgba(255,85,119,' + (0.5 + g.cityHit * 0.5) + ')' : 'rgba(166,120,255,0.9)';
      c.fillRect(-60, H - 34, W + 120, 4);
      // danger line, brighter as the swarm closes in
      const low = g.enemies.reduce((m, e) => (e.alive && e.state === 'grid' && e.y > m ? e.y : m), 0);
      const danger = clamp((low - 560) / 300, 0, 1);
      if (danger > 0) {
        c.globalAlpha = danger * (0.5 + 0.4 * Math.sin(g.time * 10)); c.fillStyle = C.bolt;
        for (let x = 0; x < W; x += 60) c.fillRect(x, LINE_Y + 26, 30, 3);
        c.globalAlpha = 1;
      }

      // barriers
      c.fillStyle = C.barrier;
      for (const b of g.barriers) {
        c.beginPath();
        for (let r = 0; r < BR; r++) for (let k = 0; k < BC; k++) if (b.cells[r * BC + k]) c.rect(b.x0 + k * CS + 1, b.y0 + r * CS + 1, CS - 3, CS - 3);
        c.globalAlpha = 0.85; c.fill();
      }
      c.globalAlpha = 1;

      for (const e of g.enemies) if (e.alive) drawEnemy(c, e);

      // courier
      if (g.courier) {
        const k = g.courier;
        c.save(); c.translate(k.x, k.y + Math.sin(k.t * 6) * 5);
        c.beginPath(); c.ellipse(0, 4, 52, 15, 0, 0, TAU);
        c.moveTo(-24, -2); c.quadraticCurveTo(0, -34, 24, -2);
        gfx.neon(c, C.courier, 4, 0.25);
        c.fillStyle = '#fff'; for (let i = -2; i <= 2; i++) if ((Math.floor(k.t * 8) + i) % 2) c.fillRect(i * 16 - 3, 2, 6, 5);
        c.restore();
      }

      // capsules
      for (const k of g.caps) {
        const pw = POWERS[k.type];
        gfx.glow(c, k.x, k.y, 54, pw.color, 0.6);
        c.save(); c.translate(k.x, k.y); c.rotate(Math.sin(k.t * 4) * 0.2);
        c.beginPath(); c.roundRect(-20, -26, 40, 52, 14); gfx.neon(c, pw.color, 4, 0.35);
        gfx.text(c, pw.letter, 0, 2, 30, '#fff', 'center', 'ui', 700);
        c.restore();
      }

      // bolts
      for (const b of g.bolts) {
        gfx.glow(c, b.x, b.y, 30, C.bolt, 0.7);
        c.beginPath(); c.moveTo(b.x, b.y - 18); c.lineTo(b.x + 7, b.y - 4); c.lineTo(b.x - 5, b.y + 2); c.lineTo(b.x + 3, b.y + 18);
        c.strokeStyle = '#ffd3dc'; c.lineWidth = 4; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke();
      }
      // player shots
      for (const s of g.shots) {
        gfx.glow(c, s.x, s.y + 10, 34, s.pierce ? POWERS.pierce.color : C.player, 0.8);
        c.fillStyle = '#fff'; c.fillRect(s.x - 3, s.y - 18, 6, 40);
      }

      // player
      if (p.alive && (p.inv <= 0 || Math.sin(g.time * 30) > -0.3)) {
        c.save(); c.translate(p.x, PLAYER_Y + p.recoil * 5); c.rotate(clamp(p.vx / 940, -1, 1) * 0.16);
        const fl = 14 + rand(10);
        c.globalCompositeOperation = 'lighter'; c.fillStyle = '#ff9b4a';
        c.beginPath(); c.moveTo(-9, 22); c.lineTo(0, 24 + fl); c.lineTo(9, 22); c.fill();
        c.globalCompositeOperation = 'source-over';
        shipPath(c); gfx.neon(c, C.player, 4, 0.22);
        c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -20); c.lineTo(6, -2); c.lineTo(-6, -2); c.fill();
        if (p.aegis) { c.beginPath(); c.arc(0, 0, 62 + Math.sin(g.time * 6) * 3, 0, TAU); c.strokeStyle = POWERS.aegis.color; c.lineWidth = 4; c.globalAlpha = 0.8; c.stroke(); c.globalAlpha = 1; }
        c.restore();
        gfx.glow(c, p.x, PLAYER_Y, 90, C.player, 0.25);
      }

      parts.draw(c); pops.draw(c);

      // HUD
      AG.hud(c, {
        score: g.score, best: AG.scores.get('lumen'), lives: g.lives, label: 'WAVE ' + g.wave, accent: C.player,
        mult: 1 + Math.min(4, Math.floor(g.chain / 4)),
        lifeIcon(k) { k.scale(0.42, 0.42); shipPath(k); k.fillStyle = C.player; k.fill(); }
      });
      let px = 64;
      for (const key of ['twin', 'rapid', 'pierce']) {
        if (p[key] <= 0) continue;
        const pw = POWERS[key];
        gfx.text(c, pw.name, px, H - 86, 22, pw.color, 'left', 'ui', 700);
        c.fillStyle = 'rgba(255,255,255,0.2)'; c.fillRect(px, H - 68, 150, 6);
        c.fillStyle = pw.color; c.fillRect(px, H - 68, 150 * clamp(p[key] / pw.time, 0, 1), 6);
        px += 190;
      }
      banner.draw(c);
    }

    /* attract-mode pilot: dodge what is falling, line up under the nearest column, shoot */
    function ai(ctl) {
      ctl.mx = 0; ctl.fire = false;
      if (!p.alive) return;
      let dodge = 0;
      for (const b of g.bolts) {
        const dy = PLAYER_Y - b.y;
        if (dy > -10 && dy < 380 && Math.abs(b.x - p.x) < 80) dodge += (p.x >= b.x ? 1 : -1) * (1.2 - dy / 380);
      }
      for (const e of g.enemies) if (e.alive && e.state === 'dive' && e.y > 500 && Math.abs(e.x - p.x) < 130) dodge += (p.x >= e.x ? 1 : -1);
      let tx = null, best = 1e9;
      for (const k of g.caps) if (k.y > 500) tx = k.x;
      if (tx === null) for (const e of g.enemies) {
        if (!e.alive || e.state !== 'grid') continue;
        const lead = e.x + g.dir * g.speed * ((PLAYER_Y - e.y) / 1560);
        const d = Math.abs(lead - p.x) - e.row * 30;
        if (d < best) { best = d; tx = lead; }
      }
      if (tx === null && g.courier) tx = g.courier.x;
      if (Math.abs(dodge) > 0.25) ctl.mx = clamp(dodge * 2, -1, 1);
      else if (tx !== null) ctl.mx = clamp((tx - p.x) / 50, -1, 1);
      ctl.fire = tx !== null && Math.abs(tx - p.x) < 30 && (!solidAbove(p.x) || chance(0.02));
    }

    startWave();
    return { update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; }, summary: () => 'Reached wave ' + g.wave };
  }

  AG.games.push({
    id: 'lumen', title: 'Lumen Siege', music: 'lumen',
    genre: 'Formation shooter',
    tagline: 'Glyph swarms are marching on the city. Hold the line, guard your barriers, and keep the chain alive.',
    accent: '#ff4fd8', accent2: '#7df9ff',
    controls: [['Move', 'stick'], ['Fire', 'A']],
    tips: 'Shoot the courier crossing the top for a power capsule.',
    create
  });
})();
