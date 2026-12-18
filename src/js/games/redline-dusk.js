'use strict';
/* Redline Dusk: a checkpoint road racer. The road is a strip of segments projected toward the horizon;
   hold the throttle, thread the traffic, and reach each gate before the clock runs out. */
(function () {
  const { clamp, rand, randi, pick, chance, TAU, lerp, damp } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;

  const SEG = 200, ROAD = 2000, CAM_H = 1000, DEPTH = 1 / Math.tan(50 * Math.PI / 180), DRAW = 170;
  const MAX = SEG * 60, ACCEL = MAX / 4.2, BRAKE = MAX * 1.1, DECEL = MAX / 5, OFF_DECEL = MAX / 2.6, OFF_LIMIT = MAX / 2.3;
  const PLAYER_Z = CAM_H * DEPTH, CARW = 0.3, CP = 1200, LEN = 3600, CENTRIFUGAL = 0.2;
  const LANES = [-0.66, 0, 0.66];
  const C = { car: '#ff3d6e', lamp: '#ffd166', lane: '#7df9ff', chev: '#ffd166' };
  const TRAFFIC = ['#7df9ff', '#ffd166', '#b48cff', '#7dffb0', '#ff9f1c'];
  const THEMES = [
    { name: 'Dusk', sky: ['#0b0524', '#3b0f5a', '#c2356e', '#ffb36b'], sun: '#ffd166', sun2: '#ff3d6e', fog: '#4a1650', g1: '#0b0620', g2: '#10082c', grid: 'rgba(255,61,110,0.38)', road1: '#15121f', road2: '#1b1728', r1: '#ff3d6e', r2: '#f4f1ff', hill: '#1c0b3a', hill2: '#0e0626', tree: '#ff5fa2' },
    { name: 'Midnight', sky: ['#01030f', '#06123a', '#123a7a', '#3df2ff'], sun: '#e8fbff', sun2: '#7df9ff', fog: '#0a2350', g1: '#020716', g2: '#040b22', grid: 'rgba(61,242,255,0.32)', road1: '#0d1018', road2: '#121622', r1: '#3df2ff', r2: '#f4f1ff', hill: '#07173c', hill2: '#030a20', tree: '#7dffb0' },
    { name: 'First light', sky: ['#160a2c', '#5a2a6b', '#ff7a5c', '#ffe3a1'], sun: '#fff3c4', sun2: '#ff9f1c', fog: '#6b3554', g1: '#140a1c', g2: '#1a0d24', grid: 'rgba(255,179,71,0.36)', road1: '#17131c', road2: '#1e1924', r1: '#ffb347', r2: '#f4f1ff', hill: '#33153f', hill2: '#1a0a24', tree: '#ffd166' }
  ];

  /* ---------- the track: one closed loop of curves and hills, new every run ---------- */
  function buildTrack() {
    const segs = [];
    let lastY = 0;
    const add = (curve, y) => { segs.push({ i: segs.length, wy1: lastY, wy2: y, curve, things: [], cars: [], gate: false, sx1: 0, sy1: 0, sw1: 0, sc1: 0, sx2: 0, sy2: 0, sw2: 0, sc2: 0, clip: 0 }); lastY = y; };
    const easeIn = (a, b, t) => a + (b - a) * t * t;
    const easeIO = (a, b, t) => a + (b - a) * (0.5 - Math.cos(t * Math.PI) / 2);
    const road = (enter, hold, leave, curve, hill) => {
      const y0 = lastY, y1 = y0 + hill * SEG, total = enter + hold + leave;
      for (let n = 0; n < enter; n++) add(easeIn(0, curve, n / enter), easeIO(y0, y1, n / total));
      for (let n = 0; n < hold; n++) add(curve, easeIO(y0, y1, (enter + n) / total));
      for (let n = 0; n < leave; n++) add(easeIO(curve, 0, n / leave), easeIO(y0, y1, (enter + hold + n) / total));
    };
    const hill = () => { const h = pick([0, 0, 18, 30, 45, -18, -30, -45]); return lastY / SEG > 70 ? -Math.abs(h) : lastY / SEG < -70 ? Math.abs(h) : h; };
    road(20, 50, 20, 0, 0);
    while (segs.length < 3200) {
      const roll = Math.random(), dir = chance(0.5) ? 1 : -1;
      if (roll < 0.22) road(15, randi(15, 50), 15, 0, hill());
      else if (roll < 0.75) road(35, randi(25, 70), 35, dir * pick([1.6, 2.4, 3.2, 4.2]), hill());
      else { const k = pick([2.2, 3, 3.8]); road(30, randi(18, 30), 30, dir * k, hill()); road(30, randi(18, 30), 30, -dir * k, 0); }
    }
    road(60, 60, 60, 0, -lastY / SEG);
    while (segs.length < LEN) add(0, 0);
    segs.length = LEN; segs[LEN - 1].wy2 = 0;
    // furniture: lamp pylons, chevrons on the outside of bends, trees and boards further out
    for (const s of segs) {
      const i = s.i;
      if (i % CP === 0) s.gate = true;
      if (i % 8 === 0) { s.things.push({ kind: 'pylon', off: -1.42, w: 0.06 }); s.things.push({ kind: 'pylon', off: 1.42, w: 0.06 }); }
      if (Math.abs(s.curve) > 1.5 && i % 7 === 3) s.things.push({ kind: 'chev', off: -Math.sign(s.curve) * 1.62, w: 0.26, dir: Math.sign(s.curve) });
      if (chance(0.3)) s.things.push({ kind: 'tree', off: (chance(0.5) ? 1 : -1) * rand(1.9, 6), w: 0.22, v: Math.random() });
      if (i % 150 === 75) s.things.push({ kind: 'board', off: (chance(0.5) ? 1 : -1) * 2.3, w: 0.5, v: randi(0, 2) });
    }
    return segs;
  }

  /* ---------- sprites, all drawn from paths. x, y = bottom centre; u = pixels per world unit ---------- */
  function drawCar(c, x, y, u, col, braking, steer) {
    const w = 600 * u, h = w * 0.52;
    if (w < 9) { c.fillStyle = col; c.fillRect(x - w / 2, y - h, w, h); return; }
    c.save(); c.translate(x, y);
    if (steer) c.rotate(steer * 0.05);
    c.fillStyle = 'rgba(0,0,0,0.55)'; c.beginPath(); c.ellipse(0, 0, w * 0.56, h * 0.12, 0, 0, TAU); c.fill();
    c.fillStyle = '#05030f';
    c.fillRect(-w * 0.5, -h * 0.34, w * 0.17, h * 0.34); c.fillRect(w * 0.33, -h * 0.34, w * 0.17, h * 0.34);
    const lw = clamp(w * 0.014, 1.2, 6);
    // cabin
    c.beginPath(); c.moveTo(-w * 0.34, -h * 0.56); c.lineTo(-w * 0.25, -h * 0.98); c.lineTo(w * 0.25, -h * 0.98); c.lineTo(w * 0.34, -h * 0.56); c.closePath();
    c.fillStyle = '#0d0a1f'; c.fill(); c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = 'round'; c.stroke();
    c.beginPath(); c.moveTo(-w * 0.28, -h * 0.6); c.lineTo(-w * 0.21, -h * 0.9); c.lineTo(w * 0.21, -h * 0.9); c.lineTo(w * 0.28, -h * 0.6); c.closePath();
    c.fillStyle = 'rgba(125,249,255,0.2)'; c.fill();
    // body
    c.beginPath(); c.moveTo(-w * 0.5, -h * 0.16); c.lineTo(-w * 0.47, -h * 0.58); c.lineTo(w * 0.47, -h * 0.58); c.lineTo(w * 0.5, -h * 0.16); c.lineTo(w * 0.44, -h * 0.08); c.lineTo(-w * 0.44, -h * 0.08); c.closePath();
    c.fillStyle = '#120d26'; c.fill(); c.strokeStyle = col; c.lineWidth = lw; c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = lw * 0.35; c.stroke();
    // tail-light bar
    c.fillStyle = braking ? '#ffffff' : '#ff2d55';
    c.fillRect(-w * 0.42, -h * 0.47, w * 0.84, h * 0.085);
    c.fillStyle = col; c.fillRect(-w * 0.1, -h * 0.3, w * 0.2, h * 0.1);
    c.restore();
    if (w > 40) gfx.glow(c, x, y - h * 0.43, w * (braking ? 0.7 : 0.5), '#ff2d55', braking ? 0.7 : 0.4);
  }
  function drawThing(c, t, x, y, u, th) {
    if (t.kind === 'pylon') {
      const h = 950 * u, arm = -Math.sign(t.off) * 330 * u;
      if (h < 5) return;
      c.strokeStyle = '#2a2350'; c.lineWidth = Math.max(1, 46 * u); c.lineCap = 'butt';
      c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - h); c.lineTo(x + arm, y - h); c.stroke();
      c.fillStyle = C.lamp; c.fillRect(x + arm - 60 * u, y - h - 20 * u, 120 * u, 40 * u);
      if (h > 60) gfx.glow(c, x + arm, y - h, 260 * u, C.lamp, 0.55);
    } else if (t.kind === 'tree') {
      const w = (440 + t.v * 240) * u, h = (900 + t.v * 600) * u;
      if (h < 4) return;
      c.fillStyle = th.hill2; c.strokeStyle = th.tree; c.lineWidth = clamp(18 * u, 1, 4); c.lineJoin = 'round';
      c.fillRect(x - 30 * u, y - h * 0.2, 60 * u, h * 0.2);
      for (let k = 0; k < 3; k++) {
        const by = y - h * (0.16 + k * 0.26), ww = w * (1 - k * 0.24);
        c.beginPath(); c.moveTo(x - ww / 2, by); c.lineTo(x, by - h * 0.36); c.lineTo(x + ww / 2, by); c.closePath(); c.fill(); c.stroke();
      }
    } else if (t.kind === 'chev') {
      const w = 520 * u, h = 380 * u, by = y - 300 * u;
      if (w < 5) return;
      c.fillStyle = '#2a2350'; c.fillRect(x - w * 0.36, by, w * 0.08, 300 * u); c.fillRect(x + w * 0.28, by, w * 0.08, 300 * u);
      c.fillStyle = '#0d0a1f'; c.fillRect(x - w / 2, by - h, w, h);
      c.strokeStyle = C.chev; c.lineWidth = clamp(22 * u, 1, 5); c.strokeRect(x - w / 2, by - h, w, h);
      c.lineWidth = clamp(54 * u, 1.5, 12); c.lineJoin = 'miter';
      c.beginPath();
      for (let k = -1; k <= 1; k += 2) { const cx = x + k * w * 0.2 - t.dir * w * 0.08; c.moveTo(cx, by - h * 0.82); c.lineTo(cx + t.dir * w * 0.18, by - h * 0.5); c.lineTo(cx, by - h * 0.18); }
      c.stroke();
    } else {
      const w = 1200 * u, h = 560 * u, by = y - 620 * u;
      if (w < 6) return;
      c.fillStyle = '#2a2350'; c.fillRect(x - w * 0.3, by, w * 0.05, 620 * u); c.fillRect(x + w * 0.25, by, w * 0.05, 620 * u);
      c.fillStyle = '#0d0a1f'; c.fillRect(x - w / 2, by - h, w, h);
      const cols = [th.r1, C.lane, th.sun];
      c.strokeStyle = cols[t.v]; c.lineWidth = clamp(20 * u, 1, 5); c.strokeRect(x - w / 2, by - h, w, h);
      // an abstract sunrise: stacked bars
      c.fillStyle = cols[(t.v + 1) % 3];
      for (let k = 0; k < 4; k++) { const bw = w * (0.7 - k * 0.14); c.fillRect(x - bw / 2, by - h * (0.2 + k * 0.17), bw, h * 0.09); }
      if (w > 120) gfx.glow(c, x, by - h / 2, w * 0.6, cols[t.v], 0.25);
    }
  }

  function create() {
    const pops = new AG.Popups(), banner = new AG.Banner(), parts = new AG.Particles(200);
    const segs = buildTrack(), TRACK = LEN * SEG;
    const g = {
      score: 0, over: false, stage: 1, time: 38, pos: 0, total: 0, speed: 0, x: 0, steer: 0, sky: 0, phase: 'go', phaseT: 0,
      cars: [], nextCp: CP * SEG - PLAYER_Z, passed: 0, close: 0, offT: 0, skidT: 0, tickT: 0, bump: 0, braking: false, t: 0, theme: THEMES[0]
    };
    let skyL = null, hillL = null;

    function backdrops() {
      const th = g.theme, r = AG.u.rng(g.stage * 13 + 3);
      skyL = gfx.layer(W, H, (c) => {
        const s = c.createLinearGradient(0, 0, 0, H * 0.5);
        s.addColorStop(0, th.sky[0]); s.addColorStop(0.5, th.sky[1]); s.addColorStop(0.86, th.sky[2]); s.addColorStop(1, th.sky[3]);
        c.fillStyle = s; c.fillRect(0, 0, W, H * 0.5);
        c.fillStyle = th.fog; c.fillRect(0, H * 0.5, W, H * 0.5);
        for (let i = 0; i < 140; i++) { c.globalAlpha = 0.2 + r() * 0.6; c.fillStyle = '#fff'; c.fillRect(r() * W, r() * H * 0.3, 2 + r() * 2, 2 + r() * 2); }
        c.globalAlpha = 1;
        // the sun, cut by widening bands toward the horizon
        const sx = W / 2, sy = H * 0.5 - 60, sr = 230;
        const sg = c.createLinearGradient(0, sy - sr, 0, sy + sr);
        sg.addColorStop(0, th.sun); sg.addColorStop(0.75, th.sun2);
        c.save(); c.beginPath(); c.rect(0, 0, W, H * 0.5); c.clip();
        c.fillStyle = sg; c.beginPath(); c.arc(sx, sy, sr, 0, TAU); c.fill();
        c.fillStyle = th.sky[2];
        for (let k = 0; k < 6; k++) c.fillRect(sx - sr, sy - 30 + k * 40, sr * 2, 5 + k * 4);
        c.restore();
      });
      hillL = gfx.layer(W, 300, (c, w, h) => {
        for (let layer = 0; layer < 2; layer++) {
          c.beginPath(); c.moveTo(0, h);
          const base = layer ? 190 : 110;
          let y = base;
          const pts = [];
          for (let x = 0; x <= w; x += 60) { y = clamp(y + (r() - 0.5) * (layer ? 60 : 110), base - 90, base + 70); pts.push(y); }
          pts[pts.length - 1] = pts[0];
          pts.forEach((py, k) => c.lineTo(k * 60, py));
          c.lineTo(w, h); c.closePath();
          c.fillStyle = layer ? th.hill2 : th.hill; c.fill();
          c.strokeStyle = layer ? th.grid : 'rgba(255,255,255,0.16)'; c.lineWidth = 3; c.stroke();
        }
      });
    }

    const segAt = z => segs[Math.floor((((z % TRACK) + TRACK) % TRACK) / SEG) % LEN];
    /* distance along the track from the player's car to z, positive ahead */
    function ahead(z) { let d = z - (g.pos + PLAYER_Z); d = ((d % TRACK) + TRACK) % TRACK; return d > TRACK / 2 ? d - TRACK : d; }
    function placeCar(car, minSeg, maxSeg) {
      car.z = (g.pos + PLAYER_Z + rand(minSeg, maxSeg) * SEG) % TRACK;
      car.lane = pick(LANES); car.off = car.lane; car.speed = MAX * rand(0.3, 0.6); car.col = pick(TRAFFIC);
      car.weave = g.stage >= 3 && chance(0.3) ? rand(0.12, 0.24) : 0; car.ph = rand(TAU); car.hitT = 0; car.passed = false; car.rel = 1;
    }
    function fleet() {
      const want = Math.min(20, 7 + g.stage * 2);
      while (g.cars.length < want) { const car = {}; placeCar(car, g.cars.length ? DRAW : 40, DRAW + 260); g.cars.push(car); }
    }
    function addScore(n, label, col) { g.score += n; if (label) pops.add(W / 2, H * 0.56, label + ' +' + AG.u.fmt(n), col || '#fff', 38); }
    const overlap = (x1, w1, x2, w2) => Math.abs(x1 - x2) < (w1 + w2) / 2;

    function crashInto(newSpeed, strong) {
      g.speed = Math.min(g.speed, newSpeed);
      g.bump = 1; sfx.bump(); fx.shake(strong ? 0.6 : 0.4); fx.hitstop(0.05); AG.input.rumble(1, 0.8, strong ? 380 : 260);
      parts.burst(W / 2, H - 170, '#ffd166', 22, 800, { life: 0.5, size: 5, vy: -300 });
    }

    function update(dt, ctl) {
      g.t += dt; g.phaseT += dt;
      pops.update(dt); banner.update(dt); parts.update(dt);
      const sp = g.speed / MAX, ps = segAt(g.pos + PLAYER_Z);
      const out = g.phase === 'out';

      // steering eases in so a flick of the stick does not twitch the car
      g.steer = damp(g.steer, out ? 0 : ctl.mx, 11, dt);
      const dx = dt * 2.3 * sp;
      // the wheel keeps most of its bite at low speed, so a slow car can still be put back on the road
      g.x += dt * 2.3 * Math.min(1, 0.12 + sp * 1.15) * (sp > 0.02 ? 1 : 0) * g.steer;
      g.x -= dx * sp * ps.curve * CENTRIFUGAL;
      // the last of the tarmac is grippy: a car drifting wide is nudged back before it leaves the road
      if (!out && Math.abs(g.x) > 0.86 && Math.abs(g.x) < 1.08 && g.steer * g.x <= 0.05) g.x -= Math.sign(g.x) * dt * 0.5 * sp;
      g.braking = !out && ctl.alt;
      if (g.braking) g.speed -= BRAKE * dt;
      else if (ctl.fire && !out) g.speed += ACCEL * (1 - sp * 0.35) * dt;
      else g.speed -= DECEL * dt;

      // off the road: drag, a rough ride, and solid roadside furniture
      const off = Math.abs(g.x) > 1.08;
      if (off) {
        if (g.speed > OFF_LIMIT) g.speed -= OFF_DECEL * dt;
        g.offT -= dt;
        if (g.offT <= 0 && g.speed > 600) { g.offT = 0.09; AG.input.rumble(0.3, 0.5, 90); fx.shake(0.05); parts.add({ x: W / 2 + rand(-200, 200), y: H - 40, vx: rand(-200, 200), vy: -rand(200, 500), color: g.theme.r1, life: 0.4, size: 5, g: 900 }); }
        for (const t of ps.things) if (overlap(g.x, CARW, t.off, t.w) && g.speed > MAX / 6) { crashInto(MAX / 7, true); g.x += g.x > t.off ? 0.12 : -0.12; }
      }
      g.x = clamp(g.x, -2.6, 2.6);
      g.speed = clamp(g.speed, 0, MAX);
      g.pos = (g.pos + g.speed * dt) % TRACK; g.total += g.speed * dt;
      g.sky += ps.curve * sp * dt * 46;
      g.bump = Math.max(0, g.bump - dt * 3);

      // tyres complain in hard corners
      g.skidT -= dt;
      if (Math.abs(g.steer) > 0.6 && Math.abs(ps.curve) > 2 && sp > 0.62 && !off && g.skidT <= 0) { g.skidT = 0.12; sfx.skid(); AG.input.rumble(0, 0.22, 80); }
      AG.audio.engine(sp, ctl.fire && !out ? 1 : 0);

      /* ---- traffic ---- */
      for (const car of g.cars) {
        car.z = (car.z + car.speed * dt) % TRACK;
        car.hitT = Math.max(0, car.hitT - dt);
        if (car.weave) car.off = car.lane + Math.sin(g.t * 0.9 + car.ph) * car.weave;
        const d = ahead(car.z);
        if (d < -18 * SEG || d > 700 * SEG) { placeCar(car, DRAW, DRAW + 200); continue; }
        if (car.rel > 0 && d <= 0 && !car.passed) {
          car.passed = true; g.passed++;
          const gap = Math.abs(car.off - g.x);
          if (gap < 0.52 && sp > 0.7 && car.hitT <= 0) { g.close++; addScore(300, 'CLOSE PASS', C.lane); sfx.pickup(); AG.input.rumble(0.2, 0.5, 90); }
          else addScore(100);
        }
        car.rel = d;
        if (d > -SEG * 0.5 && d < SEG * 1.4 && g.speed > car.speed && car.hitT <= 0 && overlap(g.x, CARW * 0.86, car.off, CARW * 0.86)) {
          car.hitT = 1; crashInto(car.speed * 0.55, false);
          car.speed = Math.min(MAX * 0.75, car.speed + MAX * 0.08);
        }
      }

      /* ---- clock and checkpoints ---- */
      if (g.phase === 'go') {
        g.score += g.speed * dt * 0.012;
        g.time -= dt;
        if (g.time < 6) { g.tickT -= dt; if (g.tickT <= 0) { g.tickT = g.time < 3 ? 0.5 : 1; sfx.alarm(); AG.input.rumble(0.3, 0.2, 80); } }
        if (g.total >= g.nextCp) {
          g.nextCp += CP * SEG;
          const left = Math.max(0, g.time), bonus = 1000 * g.stage + Math.floor(left) * 50;
          g.stage++;
          g.time = left + Math.max(19.5, 27 - g.stage);
          g.score += bonus;
          g.theme = THEMES[(g.stage - 1) % THEMES.length]; backdrops(); fleet();
          sfx.clear(); fx.flash(g.theme.r1, 0.2); AG.input.rumble(0.5, 0.7, 260);
          banner.show('CHECKPOINT', 'Stage ' + g.stage + ' \u00b7 ' + g.theme.name + ' \u00b7 +' + AG.u.fmt(bonus), C.lamp, 2);
        }
        if (g.time <= 0) { g.time = 0; g.phase = 'out'; g.phaseT = 0; banner.show('TIME UP', 'Stage ' + g.stage, C.car, 2.6); sfx.over(); }
      } else if (g.phaseT > 2.8 || (g.speed < 200 && g.phaseT > 1.6)) g.over = true;
    }

    /* ---------- drawing ---------- */
    function quad(c, x1, y1, x2, y2, x3, y3, x4, y4, col) { c.fillStyle = col; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.lineTo(x3, y3); c.lineTo(x4, y4); c.fill(); }
    function clipped(c, clipY, fn) { c.save(); c.beginPath(); c.rect(0, 0, W, clipY); c.clip(); fn(); c.restore(); }

    function draw(c) {
      const th = g.theme;
      c.drawImage(skyL, 0, 0);
      const hx = -((((g.sky * 0.6) % W) + W) % W);
      c.drawImage(hillL, hx, H * 0.5 - 250); c.drawImage(hillL, hx + W, H * 0.5 - 250);

      const base = segAt(g.pos), bp = (g.pos % SEG) / SEG;
      const ps = segAt(g.pos + PLAYER_Z), pp = ((g.pos + PLAYER_Z) % SEG) / SEG;
      const camY = lerp(ps.wy1, ps.wy2, pp) + CAM_H, camX = g.x * ROAD;
      let maxy = H, x = 0, dx = -(base.curve * bp);
      for (const car of g.cars) { const cs = segAt(car.z), n = (cs.i - base.i + LEN) % LEN; if (n > 0 && n < DRAW) cs.cars.push(car); }

      for (let n = 0; n < DRAW; n++) {
        const s = segs[(base.i + n) % LEN];
        const camZ = g.pos - (s.i < base.i ? TRACK : 0);
        const z1 = s.i * SEG - camZ, z2 = z1 + SEG;
        s.sc1 = DEPTH / z1; s.sc2 = DEPTH / z2;
        s.sx1 = W / 2 + s.sc1 * (-camX - x) * W / 2; s.sx2 = W / 2 + s.sc2 * (-camX - x - dx) * W / 2;
        s.sy1 = H / 2 - s.sc1 * (s.wy1 - camY) * H / 2; s.sy2 = H / 2 - s.sc2 * (s.wy2 - camY) * H / 2;
        s.sw1 = s.sc1 * ROAD * W / 2; s.sw2 = s.sc2 * ROAD * W / 2;
        s.vis = n; s.clip = maxy; s.near = z1 > DEPTH;
        x += dx; dx += s.curve;
        if (z1 <= DEPTH || s.sy2 >= s.sy1 || s.sy2 >= maxy) continue;
        const alt = Math.floor(s.i / 3) % 2, y1 = s.sy1, y2 = s.sy2;
        c.fillStyle = alt ? th.g1 : th.g2; c.fillRect(0, y2, W, y1 - y2 + 1);
        if (s.i % 3 === 0) { c.fillStyle = th.grid; c.fillRect(0, y1 - Math.max(1, (y1 - y2) * 0.14), W, Math.max(1, (y1 - y2) * 0.14)); }
        const r1 = s.sw1 * 0.085, r2 = s.sw2 * 0.085;
        quad(c, s.sx1 - s.sw1 - r1, y1, s.sx1 + s.sw1 + r1, y1, s.sx2 + s.sw2 + r2, y2, s.sx2 - s.sw2 - r2, y2, alt ? th.r1 : th.r2);
        quad(c, s.sx1 - s.sw1, y1, s.sx1 + s.sw1, y1, s.sx2 + s.sw2, y2, s.sx2 - s.sw2, y2, alt ? th.road1 : th.road2);
        if (alt) {
          const l1 = s.sw1 * 0.022, l2 = s.sw2 * 0.022;
          for (let k = 1; k <= 2; k++) {
            const a = s.sx1 - s.sw1 + s.sw1 * 2 * k / 3, b = s.sx2 - s.sw2 + s.sw2 * 2 * k / 3;
            quad(c, a - l1, y1, a + l1, y1, b + l2, y2, b - l2, y2, C.lane);
          }
        }
        if (s.gate) quad(c, s.sx1 - s.sw1, y1, s.sx1 + s.sw1, y1, s.sx2 + s.sw2, y2, s.sx2 - s.sw2, y2, 'rgba(255,255,255,0.85)');
        const fog = clamp((n / DRAW - 0.3) / 0.7, 0, 1);
        if (fog > 0) { c.globalAlpha = fog * fog * 0.92; c.fillStyle = th.fog; c.fillRect(0, y2, W, y1 - y2 + 1); c.globalAlpha = 1; }
        maxy = y2;
      }

      // furniture and traffic, far to near, hidden where a crest is in the way
      for (let n = DRAW - 1; n > 0; n--) {
        const s = segs[(base.i + n) % LEN];
        if (!s.near) { s.cars.length = 0; continue; }
        const u = s.sc1 * W / 2, fade = clamp((1 - n / DRAW) * 3, 0, 1);
        if (s.gate || s.things.length || s.cars.length) {
          c.globalAlpha = fade;
          const hide = s.sy1 > s.clip;
          const paint = () => {
            for (const t of s.things) drawThing(c, t, s.sx1 + u * t.off * ROAD, s.sy1, u, th);
            if (s.gate) {
              const gw = s.sw1 * 1.16, gh = 1500 * u, bar = 230 * u;
              c.fillStyle = '#2a2350'; c.fillRect(s.sx1 - gw - 60 * u, s.sy1 - gh, 120 * u, gh); c.fillRect(s.sx1 + gw - 60 * u, s.sy1 - gh, 120 * u, gh);
              c.fillStyle = '#0d0a1f'; c.fillRect(s.sx1 - gw, s.sy1 - gh - bar, gw * 2, bar);
              c.strokeStyle = C.lamp; c.lineWidth = clamp(24 * u, 1, 6); c.strokeRect(s.sx1 - gw, s.sy1 - gh - bar, gw * 2, bar);
              if (bar > 14) gfx.text(c, 'CHECKPOINT', s.sx1, s.sy1 - gh - bar / 2, bar * 0.6, C.lamp, 'center', 'display');
            }
            for (const car of s.cars) {
              const k = ((car.z % SEG) + SEG) % SEG / SEG, sc = lerp(s.sc1, s.sc2, k), cu = sc * W / 2;
              drawCar(c, lerp(s.sx1, s.sx2, k) + cu * car.off * ROAD, lerp(s.sy1, s.sy2, k), cu, car.col, false, 0);
            }
          };
          if (hide) clipped(c, s.clip, paint); else paint();
          c.globalAlpha = 1;
        }
        s.cars.length = 0;
      }

      // the player's car, leaning with the wheel
      const sp = g.speed / MAX;
      const bob = Math.sin(g.t * 46) * sp * 2.2 + (Math.abs(g.x) > 1.08 ? Math.sin(g.t * 70) * 6 * Math.min(1, sp * 3) : 0) - g.bump * 14;
      if (sp > 0.55 && !AG.demo) {
        // speed streaks at the edge of vision
        c.globalAlpha = (sp - 0.55) * 0.5; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath();
        for (let k = 0; k < 10; k++) { const a = (k * 0.628 + g.t * 0.7) % TAU, r0 = 620 + ((g.t * 900 + k * 173) % 340); c.moveTo(W / 2 + Math.cos(a) * r0 * 1.5, H / 2 + Math.sin(a) * r0 * 0.8); c.lineTo(W / 2 + Math.cos(a) * (r0 + 90) * 1.5, H / 2 + Math.sin(a) * (r0 + 90) * 0.8); }
        c.stroke(); c.globalAlpha = 1;
      }
      drawCar(c, W / 2 + g.steer * 26, H - 30 + bob, 0.8, C.car, g.braking, g.steer);
      parts.draw(c); pops.draw(c);
      if (AG.demo) return;

      AG.hud(c, { score: g.score, best: AG.scores.get('dusk'), lives: 0, label: 'STAGE ' + g.stage, sub: g.theme.name.toUpperCase(), accent: C.car });
      const low = g.time < 6 && g.phase === 'go';
      gfx.text(c, 'TIME', W / 2, 136, 24, low ? '#ff3b5c' : C.lamp, 'center', 'ui', 700);
      gfx.text(c, String(Math.ceil(g.time)), W / 2, 196, low ? 96 + Math.sin(g.t * 12) * 6 : 88, low ? '#ff3b5c' : '#fff', 'center', 'display');
      // dark plates keep the corner read-outs legible over the road
      c.fillStyle = 'rgba(5,3,15,0.62)'; c.fillRect(W - 500, H - 150, 460, 132); c.fillRect(40, H - 112, 450, 94);
      // speedometer
      gfx.text(c, String(Math.round(sp * 296)), W - 190, H - 98, 80, '#fff', 'right', 'display');
      gfx.text(c, 'KM/H', W - 70, H - 84, 28, C.lamp, 'right', 'ui', 700);
      c.globalAlpha = 0.35; c.fillStyle = '#fff'; c.fillRect(W - 470, H - 42, 400, 10);
      c.globalAlpha = 1; c.fillStyle = sp > 0.92 ? C.car : C.lane; c.fillRect(W - 470, H - 42, 400 * sp, 10);
      // distance to the next gate
      const k = clamp(1 - (g.nextCp - g.total) / (CP * SEG), 0, 1);
      gfx.text(c, 'NEXT GATE', 64, H - 84, 24, C.lamp, 'left', 'ui', 700);
      c.globalAlpha = 0.35; c.fillStyle = '#fff'; c.fillRect(64, H - 42, 400, 10);
      c.globalAlpha = 1; c.fillStyle = C.lamp; c.fillRect(64, H - 42, 400 * k, 10);
      banner.draw(c);
    }

    /* attract-mode driver: pick the clearest lane, ease off for sharp bends */
    const bot = { lane: 0, t: 0 };
    function ai(ctl, dt) {
      const ps = segAt(g.pos + PLAYER_Z), sp = g.speed / MAX;
      bot.t -= dt || 0.016;
      if (bot.t <= 0) {
        bot.t = 0.25;
        let best = bot.lane, bestD = -1;
        for (const lane of LANES) {
          let d = 60 * SEG;
          for (const car of g.cars) { const a = ahead(car.z); if (a > -SEG && a < d && Math.abs(car.off - lane) < 0.45) d = a; }
          d -= Math.abs(lane - g.x) * SEG * 4;
          if (lane === bot.lane) d += SEG * 5;
          if (d > bestD) { bestD = d; best = lane; }
        }
        bot.lane = best;
      }
      const look = segAt(g.pos + PLAYER_Z + 14 * SEG);
      ctl.mx = clamp((bot.lane - g.x) * 3.2 + ps.curve * sp * 0.15, -1, 1);
      const sharp = Math.max(Math.abs(look.curve), Math.abs(ps.curve));
      ctl.fire = sp < 1 - Math.max(0, sharp - 2.6) * 0.09;
      ctl.alt = false;
    }

    backdrops(); fleet();
    banner.show('REDLINE DUSK', 'Reach the gate before the clock runs out', C.car, 2);
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => 'Reached stage ' + g.stage + ' \u00b7 ' + g.passed + ' cars passed'
    };
  }

  AG.games.push({
    id: 'dusk', title: 'Redline Dusk', music: 'dusk', volume: 2,
    genre: 'Checkpoint road racer',
    tagline: 'Flat out through the hills as the sun goes down. Slip past the traffic, shave it close for a bonus, and beat the clock to every gate.',
    accent: '#ff3d6e', accent2: '#ffd166',
    controls: [['Steer', 'stick'], ['Accelerate', 'RT'], ['Brake', 'LT']],
    tips: 'Pass within a whisker at speed for a close-pass bonus.',
    create
  });
})();
