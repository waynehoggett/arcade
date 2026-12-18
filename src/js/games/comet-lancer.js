'use strict';
/* Comet Lancer: a side-scrolling shooter. Hold fire, thread the shot patterns and spend the lance,
   a piercing beam fed by the shards that wrecks leave behind. Every stage is a run of scripted waves
   from a seeded generator and ends at a warden with two attack phases. */
(function () {
  const { clamp, rand, chance, TAU, damp, approach, fmt } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;
  const tone = o => AG.audio.tone(o), noise = o => AG.audio.noise(o);
  const pan = x => (x / W) * 1.4 - 0.7;

  const C = {
    ship: '#8fd0ff', shot: '#dff6ff', lance: '#ffe066', shard: '#ffe066', bullet: '#ff3b6b',
    dart: '#ffb347', weaver: '#7dffb0', diver: '#c59bff', turret: '#cfd8ff', rock: '#9fb0d8', bruiser: '#ff7a3d', carrier: '#b6ff3d',
    W: '#ffd84d', D: '#7df9ff', S: '#7dffb0', B: '#ffffff'
  };
  const KIND = {
    dart: { r: 36, hp: 1, pts: 100, shards: 1 }, weaver: { r: 38, hp: 2, pts: 150, shards: 1 }, diver: { r: 40, hp: 2, pts: 200, shards: 2 },
    turret: { r: 40, hp: 3, pts: 250, shards: 2 }, rock: { r: 58, hp: 6, pts: 150, shards: 2 },
    bruiser: { r: 92, hp: 90, pts: 1500, shards: 10 }, carrier: { r: 46, hp: 5, pts: 300, shards: 3 }
  };
  const THEMES = [
    { name: 'GLASS TIDE', sky0: '#05030f', sky1: '#1a0b3d', neb0: '#5a3dff', neb1: '#c83dff', planet: '#8fb8ff', ring: '#ffd0f0', far: '#140b36', mid: '#0e0728', ground: '#080418', edge: '#8a6bff', style: 'peaks', gp: 0.7, step: 0 },
    { name: 'AMBER SHOALS', sky0: '#03080f', sky1: '#0a2a33', neb0: '#ff9a3d', neb1: '#3dc8ff', planet: '#ffb36b', ring: '#fff0c0', far: '#0c2630', mid: '#081b24', ground: '#050f15', edge: '#ffb347', style: 'dunes', gp: 2.1, step: 0 },
    { name: 'VIRIDIAN DEEP', sky0: '#020a08', sky1: '#06281f', neb0: '#2fe0b0', neb1: '#3d7bff', planet: '#9dffcf', ring: '#d0fff0', far: '#07261f', mid: '#051a16', ground: '#030f0d', edge: '#2fe0b0', style: 'spires', gp: 3.9, step: 0 },
    { name: 'PALE MESA', sky0: '#04060f', sky1: '#16203f', neb0: '#6ea8ff', neb1: '#b8c8ff', planet: '#e6ecff', ring: '#9fb8ff', far: '#141d3a', mid: '#0e152c', ground: '#080c1c', edge: '#cfe0ff', style: 'mesa', gp: 5.3, step: 3 },
    { name: 'NULL HARBOR', sky0: '#07020c', sky1: '#220a33', neb0: '#a04fff', neb1: '#ff4fd8', planet: '#d9a8ff', ring: '#ffe0f5', far: '#1c0a2c', mid: '#140720', ground: '#0b0413', edge: '#b06bff', style: 'city', gp: 6.6, step: 4 }
  ];
  const BOSSES = [
    { id: 0, name: 'IRON ORCHID', color: '#ff9a3d', p1: ['fan', 'curtain', 'minions'], p2: ['ring', 'beam', 'fan', 'curtain'] },
    { id: 1, name: 'BASTION WASP', color: '#3dffd8', p1: ['curtain', 'fan', 'beam'], p2: ['spiral', 'beam', 'fan', 'minions'] },
    { id: 2, name: 'THE ORRERY', color: '#d58bff', p1: ['ring', 'fan', 'minions'], p2: ['spiral', 'curtain', 'beam', 'ring'] }
  ];
  const BOT_DELAY = 0.15, BOT_LAPSE = 0.04, BOT_BLIND = 0.3;     // how human the attract pilot is: slow to react, late now and then, and it misses the odd shot
  const TOP = 150, SCROLL = 240;           // top of the flying area; how fast the ground passes
  const X0 = 90, X1 = W * 0.72;            // how far the ship may range left and right
  const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  function shipPath(c) {
    c.beginPath();
    c.moveTo(72, 4); c.lineTo(34, -6); c.lineTo(16, -18); c.lineTo(-12, -20); c.lineTo(-24, -11);
    c.lineTo(-44, -36); c.lineTo(-60, -36); c.lineTo(-50, -8); c.lineTo(-62, -4); c.lineTo(-62, 10);
    c.lineTo(-42, 14); c.lineTo(-30, 28); c.lineTo(8, 26); c.lineTo(28, 14); c.closePath();
  }
  function poly(c, n, r, rot) { c.beginPath(); for (let i = 0; i < n; i++) { const a = rot + i * TAU / n; if (i) c.lineTo(Math.cos(a) * r, Math.sin(a) * r); else c.moveTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); }

  /* ---------- backdrops: each stage's sky, planet and two ridge lines are drawn once and scrolled ---------- */
  function buildSky(th, r) {
    return gfx.layer(W, H, c => {
      const gr = c.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, th.sky0); gr.addColorStop(1, th.sky1);
      c.fillStyle = gr; c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 9; i++) {
        const x = r() * W, y = 140 + r() * 640, rad = 240 + r() * 360, a = 0.1 + r() * 0.1, col = i % 2 ? th.neb1 : th.neb0;
        for (const ox of [-W, 0, W]) {            // repeat across the seam so the layer tiles
          if (x + ox + rad < 0 || x + ox - rad > W) continue;
          const rg = c.createRadialGradient(x + ox, y, 0, x + ox, y, rad);
          rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
          c.globalAlpha = a; c.fillStyle = rg; c.fillRect(x + ox - rad, y - rad, rad * 2, rad * 2);
        }
      }
      c.fillStyle = '#fff';
      for (let i = 0; i < 240; i++) { const s = 1.5 + r() * 1.8; c.globalAlpha = 0.15 + r() * 0.45; c.fillRect(r() * W, r() * (H - 160), s, s); }
    });
  }
  function buildPlanet(th) {
    return gfx.layer(440, 440, c => {
      const R = 124, cx = 220, cy = 220;
      const ring = front => {
        c.save(); c.translate(cx, cy); c.rotate(-0.42); c.strokeStyle = th.ring;
        c.globalAlpha = 0.45; c.lineWidth = 8; c.beginPath(); c.ellipse(0, 0, R * 1.6, R * 0.34, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); c.stroke();
        c.globalAlpha = 0.85; c.lineWidth = 2; c.beginPath(); c.ellipse(0, 0, R * 1.4, R * 0.29, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); c.stroke();
        c.restore();
      };
      ring(false);
      c.fillStyle = '#06040f'; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill();
      const lit = c.createRadialGradient(cx - 55, cy - 62, 8, cx - 20, cy - 20, R * 1.25);
      lit.addColorStop(0, th.planet); lit.addColorStop(1, 'rgba(0,0,0,0)');
      c.save(); c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.clip();
      c.globalAlpha = 0.8; c.fillStyle = lit; c.fillRect(cx - R, cy - R, R * 2, R * 2);
      c.globalAlpha = 0.16; c.strokeStyle = th.ring; c.lineWidth = 5;
      for (let i = -3; i <= 3; i++) { c.beginPath(); c.ellipse(cx, cy + i * 33, R * 1.1, 18, -0.42, 0, Math.PI); c.stroke(); }
      c.restore();
      c.globalAlpha = 0.7; c.strokeStyle = th.planet; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.stroke();
      ring(true);
    });
  }
  const RH = 300;
  function buildRidge(th, r, tier) {
    const n = 160, amp = tier ? 170 : 240, dx = W / n;
    const ph = [r() * TAU, r() * TAU, r() * TAU], seed = Math.floor(r() * 1000) + 1;
    const hs = [];
    for (let i = 0; i <= n; i++) {
      const k = i % n, u = k / n * TAU;
      let h;
      if (th.style === 'peaks') h = (1 - Math.abs(Math.sin(u * 2.5 + ph[0]))) * 0.58 + (1 - Math.abs(Math.sin(u * 5.5 + ph[1]))) * 0.3 + Math.sin(u * 13 + ph[2]) * 0.05 + 0.06;
      else if (th.style === 'dunes') h = 0.45 + Math.sin(u * 2 + ph[0]) * 0.3 + Math.sin(u * 5 + ph[1]) * 0.15 + Math.sin(u * 11 + ph[2]) * 0.05;
      else if (th.style === 'spires') h = 0.16 + Math.sin(u * 3 + ph[0]) * 0.09 + (hash(k, seed) > 0.86 ? 0.25 + hash(seed, k) * 0.55 : 0);
      else if (th.style === 'mesa') h = Math.round((0.5 + Math.sin(u * 3 + ph[0]) * 0.3 + Math.sin(u * 7 + ph[1]) * 0.2) * 4) / 4 * 0.9 + 0.05;
      else h = 0.14 + hash(Math.floor(k / 4), seed) * 0.82;
      hs.push(RH - 24 - h * amp);
    }
    const stepped = th.style === 'mesa' || th.style === 'city';
    const trace = c => {
      c.moveTo(0, hs[0]);
      for (let i = 1; i <= n; i++) { if (stepped) c.lineTo(i * dx, hs[i - 1]); c.lineTo(i * dx, hs[i]); }
    };
    return gfx.layer(W, RH, c => {
      c.beginPath(); trace(c); c.lineTo(W, RH); c.lineTo(0, RH); c.closePath();
      c.fillStyle = tier ? th.mid : th.far; c.fill();
      if (th.style === 'city') {                 // lit windows
        c.fillStyle = th.edge;
        for (let b = 0; b < n / 4; b++) for (let j = 0; j < 7; j++) {
          const x = b * 4 * dx + 8 + (j % 2) * 20, y = hs[b * 4] + 16 + Math.floor(j / 2) * 30;
          if (hash(b * 9 + j, seed) > 0.55 && y < RH - 30) { c.globalAlpha = tier ? 0.5 : 0.28; c.fillRect(x, y, 10, 14); }
        }
      }
      c.globalAlpha = tier ? 0.5 : 0.24; c.strokeStyle = th.edge; c.lineWidth = 3; c.lineJoin = 'round';
      c.beginPath(); trace(c); c.stroke();
    });
  }

  /* ---------- a stage's script: timed waves from a seeded generator, the warden last ---------- */
  const SIDE = ['turrets', 'rocks', 'dive', 'column'];
  function buildStage(n) {
    const r = AG.u.rng(n * 7919 + 101), d = Math.min(n - 1, 8);
    const pool = ['line', 'vee', 'weave', 'column', 'turrets', 'rocks', 'dive'];
    if (n >= 2) pool.push('swarm', 'dive', 'weave');
    const count = 12 + Math.min(n, 6), mid = Math.floor(count / 2), ev = [];
    let t = 2.6, last = '';
    for (let i = 0; i < count; i++) {
      let kind = 'line';
      if (i === mid) kind = 'bruiser';
      else if (i > 0) do { kind = pool[Math.floor(r() * pool.length)]; } while (kind === last);
      last = kind;
      ev.push({ t, kind, a: r(), b: r() });
      if (i === 1 || i === mid + 2 || (n >= 3 && i === count - 1)) ev.push({ t: t + 1.3, kind: 'carrier', a: r(), b: r() });
      else if (n >= 2 && kind !== 'bruiser' && r() < 0.25 + d * 0.08) ev.push({ t: t + 1.7, kind: SIDE[Math.floor(r() * SIDE.length)], a: r(), b: r() });
      t += kind === 'bruiser' ? 6 : 3.4 - d * 0.2;
    }
    ev.push({ t: t + 1.5, kind: 'boss', a: 0, b: 0 });
    return ev;
  }

  function create() {
    const parts = new AG.Particles(700), pops = new AG.Popups(), banner = new AG.Banner();
    const g = {
      score: 0, over: false, lives: 3, stage: 1, t: 0, phase: 'play', phaseT: 0, stageT: 0, scroll: 0, speed: SCROLL,
      events: [], evi: 0, queue: [], ents: [], shots: [], bullets: [], shards: [], caps: [], boss: null, bossWarn: 0, swapped: false,
      chain: 0, chainT: 0, mult: 1, kills: 0, nextLife: 30000, lifeStep: 60000, fade: 0, theme: THEMES[0], shardStep: 0, shardT: 0, hitSnd: 0,
      p: { x: 240, y: 520, vx: 0, vy: 0, alive: true, respawn: 0, inv: 2, cool: 0, weapon: 1, drones: 0, shield: false, energy: 0.5, lance: 0, lanceT: 0, tick: 0, flip: 0, full: 0 }
    };
    const p = g.p;
    const L = { sky: null, planet: null, far: null, mid: null };
    const stars = [], dust = [];
    for (let i = 0; i < 70; i++) stars.push({ x: rand(W), y: rand(H - 220), z: rand(0.05, 0.3), s: rand(2, 4.5) });
    for (let i = 0; i < 12; i++) dust.push({ x: rand(W), y: rand(TOP, H - 120), z: rand(1.5, 2.6) });
    // the ship's recent path, which the drones follow
    const HN = 48, hx = new Float32Array(HN), hy = new Float32Array(HN);
    let hi = 0;
    function resetTrail() { for (let i = 0; i < HN; i++) { hx[i] = p.x - (HN - i) * 7; hy[i] = p.y; } hi = 0; }
    const droneX = k => hx[(hi - 1 - (k + 1) * 11 + HN * 4) % HN], droneY = k => hy[(hi - 1 - (k + 1) * 11 + HN * 4) % HN];

    function groundY(wx) {
      const th = g.theme;
      let h = Math.sin(wx * 0.0023 + th.gp) * 0.5 + Math.sin(wx * 0.0061 + th.gp * 2.3) * 0.32 + Math.sin(wx * 0.0147 + 1.1) * 0.18;
      if (th.step) h = Math.round(h * th.step) / th.step;
      return H - 134 - h * 44;         // always above the strip the gauges sit in
    }

    function startStage(n) {
      g.stage = n; g.theme = THEMES[(n - 1) % THEMES.length];
      const r = AG.u.rng(n * 131 + 7);
      L.sky = buildSky(g.theme, r); L.planet = buildPlanet(g.theme); L.far = buildRidge(g.theme, r, 0); L.mid = buildRidge(g.theme, r, 1);
      g.events = buildStage(n); g.evi = 0; g.stageT = 0; g.stage0 = g.scroll;
      g.queue.length = 0; g.ents.length = 0; g.bullets.length = 0; g.boss = null; g.bossWarn = 0;
    }

    function addScore(n) {
      g.score += n;
      if (g.score >= g.nextLife) {
        g.nextLife += g.lifeStep; g.lifeStep += 30000;
        if (g.lives < 6) { g.lives++; sfx.extra(); pops.add(p.x, p.y - 90, 'EXTRA SHIP', C.ship, 40); }
      }
    }

    /* ---------- waves ---------- */
    function spawn(kind, x, y, o) {
      if (g.ents.length >= 70) return null;
      const k = KIND[kind], d = Math.min(g.stage - 1, 10);
      const hp = Math.ceil(k.hp * (1 + d * 0.22));
      const e = {
        kind, x, y, vx: 0, vy: 0, r: k.r, hp, hp0: hp, t: 0, flash: 0, state: 0, st: 0, cool: rand(0.7, 2.2), burst: 0, bt: 0, dead: false,
        y0: y, amp: 0, w: 0, ph: 0, ang: Math.PI, sp: 300, loop: 0, turnX: 0, turned: 0, gun: false, rot: rand(TAU), spin: 0, vy0: 0, wx: 0, seed: 1
      };
      if (o) Object.assign(e, o);
      if (kind === 'dart' && d === 0 && chance(0.4)) e.cool = 99;        // first stage: not all of them shoot
      g.ents.push(e);
      return e;
    }
    function launch(ev) {
      const r = AG.u.rng(Math.floor(ev.a * 1e9) + g.stage), d = Math.min(g.stage - 1, 10), X = W + 90;
      const q = (t, kind, x, y, o) => g.queue.push({ t, kind, x, y, o });
      switch (ev.kind) {
        case 'line': {
          const y = 230 + ev.a * 560, n = 5 + Math.min(3, d >> 1), loop = ev.b > 0.45 ? (y > 520 ? 1 : -1) : 0;
          for (let i = 0; i < n; i++) q(i * 0.27, 'dart', X, y, { sp: 360 + d * 18, loop, turnX: 520 + ev.b * 320, amp: loop ? 0 : 55, w: 3 });
          break;
        }
        case 'vee': {
          const y = 330 + ev.a * 380;
          for (let i = 0; i < 5; i++) { const k = (i + 1) >> 1, s = i % 2 ? -1 : 1; q(0, 'dart', X + k * 78, y + (i ? s * k * 84 : 0), { sp: 320 + d * 18 }); }
          break;
        }
        case 'column': {
          const n = 4 + (d >= 2 ? 1 : 0) + (d >= 5 ? 1 : 0);
          for (let i = 0; i < n; i++) q(i * 0.12, 'dart', X, 220 + i * (560 / (n - 1)), { sp: 300 + d * 16, amp: 70, w: 2.4, ph: i * 1.3 });
          break;
        }
        case 'weave': {
          const y = 420 + ev.a * 200, n = 4 + (d >= 3 ? 1 : 0);
          for (let i = 0; i < n; i++) q(i * 0.5, 'weaver', X, y, { amp: 220, w: 2.3, sp: 250 + d * 8 });
          break;
        }
        case 'dive': {
          const n = 2 + (d >= 2 ? 1 : 0) + (d >= 5 ? 1 : 0), flip = ev.a > 0.5 ? 1 : 0;
          for (let i = 0; i < n; i++) q(i * 0.75, 'diver', X, (i + flip) % 2 ? 820 : 190, { st: 1.3 });
          break;
        }
        case 'turrets': {
          const n = 3 + (d >= 4 ? 1 : 0);
          for (let i = 0; i < n; i++) spawn('turret', X + i * 330, 0, { wx: g.scroll + X + i * 330 + r() * 80, cool: 1 + i * 0.5 });
          break;
        }
        case 'rocks': {
          const n = 3 + (d >= 2 ? 1 : 0);
          for (let i = 0; i < n; i++) q(i * 0.9, 'rock', X + 20, 220 + r() * 560, { sp: 170 + r() * 80, vy0: (r() - 0.5) * 50, spin: (r() - 0.5) * 1.6, gun: i % 2 === 0 && (d >= 1 || i === 0), seed: 1 + Math.floor(r() * 999) });
          break;
        }
        case 'swarm':
          for (let i = 0; i < 8 + Math.min(4, d); i++) { const top = i % 2 === 0; q(i * 0.17, 'dart', X, top ? 250 + ev.a * 120 : 800 - ev.a * 120, { sp: 470 + d * 10, loop: top ? -1 : 1, turnX: 480 + (i >> 1) * 70 }); }
          break;
        case 'bruiser': q(0, 'bruiser', W + 160, 300 + ev.a * 440, { cool: 1 }); break;
        case 'carrier': q(0, 'carrier', X, 280 + ev.a * 480, null); break;
        case 'boss':
          g.bossWarn = 2.4;
          banner.show('WARNING', BOSSES[(g.stage - 1) % BOSSES.length].name + ' inbound', C.bullet, 2.3);
          break;
      }
    }
    function runStage(dt) {
      for (let i = g.queue.length - 1; i >= 0; i--) {
        const q = g.queue[i]; q.t -= dt;
        if (q.t <= 0) { g.queue.splice(i, 1); spawn(q.kind, q.x, q.y, q.o); }
      }
      if (g.bossWarn > 0) {
        const before = g.bossWarn; g.bossWarn -= dt;
        if (Math.floor(before / 0.45) !== Math.floor(g.bossWarn / 0.45)) sfx.alarm();
        if (g.bossWarn <= 0) spawnBoss();
        return;
      }
      if (g.boss) return;
      let rate = 1;
      for (const e of g.ents) if (e.kind === 'bruiser') rate = 0.3;       // the bruiser gets the stage to itself
      g.stageT += dt * rate;
      const ev = g.events[g.evi];
      if (!ev) return;
      if (!g.ents.length && !g.queue.length && ev.t - g.stageT > 1) g.stageT = ev.t - 1;   // nothing left to shoot: bring the next wave forward
      if (g.stageT >= ev.t) { g.evi++; launch(ev); }
    }

    /* ---------- enemy fire ---------- */
    function bullet(x, y, a, s) { if (g.bullets.length < 260) g.bullets.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, dead: false, unseen: Math.random() < BOT_BLIND }); }
    const aim = (x, y) => Math.atan2(p.y - y, p.x - x);
    function fireFrom(e, mode, s) {
      const a = aim(e.x, e.y), x = e.x - e.r * 0.5;
      if (mode === 1) bullet(x, e.y, a, s);
      else if (mode === 2) { bullet(x, e.y, a - 0.12, s); bullet(x, e.y, a + 0.12, s); }
      else if (mode === 3) { const n = e.kind === 'bruiser' ? 5 : 3; for (let k = 0; k < n; k++) bullet(x, e.y, a + (k - (n - 1) / 2) * 0.2, s); }
      else for (let k = 0; k < 11; k++) bullet(x, e.y, Math.PI - 1.25 + k * 0.25, s * 0.85);
      parts.burst(x, e.y, C.bullet, 5, 220, { life: 0.22, size: 3 });
      tone({ type: 'square', f: 420, f2: 170, dur: 0.1, vol: mode > 2 ? 0.1 : 0.06, pan: pan(e.x) });
    }
    function clearBullets(toShards) {
      for (const b of g.bullets) {
        if (b.dead) continue;
        b.dead = true;
        if (toShards && g.shards.length < 90) g.shards.push({ x: b.x, y: b.y, vx: rand(-80, 80), vy: rand(-80, 80), t: 0 });
        else parts.burst(b.x, b.y, C.bullet, 3, 180, { life: 0.25, size: 3 });
      }
    }

    /* ---------- damage both ways ---------- */
    function hurt() {
      if (!p.alive || p.inv > 0 || g.phase === 'gameover') return;
      if (p.shield) {
        p.shield = false; p.inv = 1.3;
        parts.ring(p.x, p.y, C.S, 220, 0.5, 10); parts.burst(p.x, p.y, C.S, 26, 620, { life: 0.5, size: 5 });
        for (const b of g.bullets) if (Math.hypot(b.x - p.x, b.y - p.y) < 300) { b.dead = true; parts.burst(b.x, b.y, C.bullet, 3, 180, { life: 0.25, size: 3 }); }
        sfx.bump(); fx.shake(0.4); fx.flash(C.S, 0.2); AG.input.rumble(0.7, 0.5, 200);
        pops.add(p.x, p.y - 70, 'SHIELD DOWN', C.S, 32);
        return;
      }
      p.alive = false; p.respawn = 1.5; g.lives--; p.lance = 0; g.chain = 0; g.mult = 1;
      if (p.weapon > 1) p.weapon--;
      parts.burst(p.x, p.y, C.ship, 60, 900, { life: 1, size: 6, colors: [C.ship, '#ffffff', C.lance] });
      parts.ring(p.x, p.y, C.ship, 280, 0.7, 10); parts.ring(p.x, p.y, '#ffffff', 150, 0.45, 6);
      sfx.bigBoom(); fx.shake(0.9); fx.flash(C.bullet, 0.3); fx.hitstop(0.09); AG.input.rumble(1, 0.9, 560);
      if (g.lives <= 0) { g.phase = 'gameover'; g.phaseT = 0; banner.show('SIGNAL LOST', 'Stage ' + g.stage + ' \u00b7 ' + g.theme.name, C.bullet, 2.6); }
    }
    function respawn() {
      p.alive = true; p.inv = 2.8; p.x = 220; p.y = 520; p.vx = 420; p.vy = 0; p.cool = 0.3;
      p.energy = Math.max(p.energy, 0.25);
      clearBullets(false); resetTrail();
    }
    function dropCapsule(x, y) {
      const kinds = [];
      if (p.weapon < 3) kinds.push('W');
      if (p.drones < 2) kinds.push('D');
      if (!p.shield) kinds.push('S');
      if (!kinds.length) kinds.push('B');
      g.caps.push({ x, y, y0: clamp(y, TOP + 70, 800), t: 0, kinds });
    }
    function destroy(e) {
      e.dead = true; g.kills++;
      const k = KIND[e.kind], col = C[e.kind], big = e.kind === 'bruiser';
      g.chain++; g.chainT = 2.8; g.mult = Math.min(8, 1 + Math.floor(g.chain / 4));
      const pts = k.pts * g.mult * (big ? g.stage : 1);
      addScore(pts); pops.add(e.x, e.y - e.r - 8, fmt(pts), col, big ? 48 : 32);
      parts.burst(e.x, e.y, col, big ? 60 : 16, big ? 900 : 520, { life: big ? 0.9 : 0.5, size: big ? 6 : 5, colors: [col, '#ffffff', col] });
      parts.ring(e.x, e.y, col, big ? 300 : e.r * 2.6, big ? 0.6 : 0.36, big ? 10 : 6);
      for (let i = 0; i < k.shards && g.shards.length < 90; i++) g.shards.push({ x: e.x, y: e.y, vx: rand(-60, 260), vy: rand(-230, 230), t: 0 });
      if (e.kind === 'carrier') dropCapsule(e.x, e.y);
      if (big) { sfx.bigBoom(); fx.shake(0.6); fx.flash(col, 0.22); fx.hitstop(0.07); AG.input.rumble(0.9, 0.8, 360); }
      else { sfx.boom(pan(e.x)); fx.shake(0.12); AG.input.rumble(0.2, 0.45, 70); }
    }
    function damage(e, dmg) {
      if (e.dead) return;
      e.hp -= dmg; e.flash = 0.07;
      if (e.hp <= 0) destroy(e);
      else if (g.hitSnd <= 0) { g.hitSnd = 0.07; sfx.hit(pan(e.x)); }
    }

    /* ---------- the warden ---------- */
    function spawnBoss() {
      const v = BOSSES[(g.stage - 1) % BOSSES.length], d = Math.min(g.stage - 1, 12);
      const hp = Math.round(420 * (1 + d * 0.35));
      g.boss = { v, x: W + 330, y: 520, vx: 0, vy: 0, r: 135, hp, hp0: hp, phase: 1, state: 'enter', st: 0, t: 0, flash: 0, seq: 0, n: 0, tick: 0, gap: 520, a: 0, boomT: 0 };
    }
    const bossOpen = b => b && b.state !== 'enter' && b.state !== 'shift' && b.state !== 'dying';
    function hitBoss(dmg) {
      const b = g.boss;
      if (!bossOpen(b)) return;
      b.hp -= dmg; b.flash = 0.06;
      if (g.hitSnd <= 0) { g.hitSnd = 0.07; sfx.hit(pan(b.x)); }
      if (b.hp <= 0) {
        b.hp = 0; b.state = 'dying'; b.st = 1.7;
        clearBullets(true);
        for (const e of g.ents) if (!e.dead && e.kind !== 'turret') destroy(e);
        g.queue.length = 0;
        sfx.boom(0); fx.shake(0.5); fx.hitstop(0.12); AG.input.rumble(0.8, 0.6, 300);
      } else if (b.phase === 1 && b.hp <= b.hp0 * 0.5) {
        b.phase = 2; b.state = 'shift'; b.st = 1.3; b.seq = 0;
        clearBullets(false);
        parts.ring(b.x, b.y, b.v.color, 420, 0.7, 12); parts.burst(b.x, b.y, '#ffffff', 40, 800, { life: 0.7, size: 5 });
        pops.add(b.x - 40, b.y - 190, 'PHASE 2', '#ffffff', 46);
        sfx.bump(); sfx.alarm(); fx.shake(0.5); fx.flash(b.v.color, 0.25); fx.hitstop(0.08); AG.input.rumble(0.8, 0.8, 320);
      }
    }
    function bossAttack(b) {
      const list = b.phase === 2 ? b.v.p2 : b.v.p1, p2 = b.phase === 2, d = Math.min(g.stage - 1, 10);
      const name = list[b.seq++ % list.length];
      b.state = name; b.tick = 0.25;
      if (name === 'fan') b.n = p2 ? 4 : 3;
      else if (name === 'curtain') { b.n = p2 ? 6 : 4; b.gap = clamp(p.y, 320, 780); }
      else if (name === 'ring') b.n = p2 ? 4 : 3;
      else if (name === 'spiral') { b.st = 2.6 + Math.min(d, 4) * 0.2; b.tick = 0; b.a = rand(TAU); }
      else if (name === 'beam') { b.n = 2; b.st = 1.15; tone({ type: 'sawtooth', f: 160, f2: 900, dur: 1.1, vol: 0.12 }); }
      else if (name === 'minions') {
        const n = p2 ? 5 : 4;
        for (let i = 0; i < n; i++) g.queue.push({ t: i * 0.22, kind: 'dart', x: b.x - 60, y: b.y + (i % 2 ? 70 : -70), o: { sp: 420, loop: i % 2 ? 1 : -1, turnX: 430 + i * 60 } });
        b.st = 1.7; sfx.alarm();
      }
    }
    function updateBoss(dt) {
      const b = g.boss;
      if (!b) return;
      b.t += dt; if (b.flash > 0) b.flash -= dt;
      const ox = b.x, oy = b.y, d = Math.min(g.stage - 1, 10), sp = 330 + Math.min(d, 8) * 22, p2 = b.phase === 2, quick = Math.max(0.7, 1 - d * 0.04);
      const idle = () => { b.state = 'idle'; b.st = Math.max(0.45, (p2 ? 0.75 : 1.15) - d * 0.04); };
      if (b.state === 'dying') {
        b.st -= dt; b.boomT -= dt; b.y += 46 * dt; b.x += 24 * dt;
        if (b.boomT <= 0) {
          b.boomT = 0.13;
          const x = b.x + rand(-150, 150), y = b.y + rand(-130, 130);
          parts.burst(x, y, b.v.color, 16, 600, { life: 0.5, size: 5, colors: [b.v.color, '#ffffff'] }); parts.ring(x, y, '#ffffff', 110, 0.3, 5);
          sfx.boom(pan(x)); fx.shake(0.2); AG.input.rumble(0.4, 0.5, 100);
        }
        if (b.st <= 0) {
          const pts = 4000 + g.stage * 1000, bonus = g.stage * 1000 + g.lives * 500;
          addScore(pts + bonus); pops.add(b.x, b.y - 60, fmt(pts), b.v.color, 60);
          parts.burst(b.x, b.y, b.v.color, 110, 1200, { life: 1.2, size: 7, colors: [b.v.color, '#ffffff', C.lance] });
          parts.ring(b.x, b.y, b.v.color, 520, 0.9, 14); parts.ring(b.x, b.y, '#ffffff', 300, 0.6, 8);
          for (let i = 0; i < 26 && g.shards.length < 90; i++) { const a = rand(TAU), s = rand(120, 620); g.shards.push({ x: b.x, y: b.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0 }); }
          sfx.bigBoom(); sfx.clear(); fx.shake(1); fx.flash(b.v.color, 0.4); fx.hitstop(0.12); AG.input.rumble(1, 1, 700);
          g.boss = null;
          if (g.phase !== 'gameover') { g.phase = 'clear'; g.phaseT = 0; banner.show('STAGE CLEAR', '+' + fmt(bonus) + ' bonus \u00b7 ' + b.v.name + ' down', b.v.color, 2.4); }
        }
        return;
      }
      if (b.state === 'enter') {
        b.x = damp(b.x, 1500, 1.7, dt);
        if (b.x < 1530) { b.state = 'idle'; b.st = 0.9; }
      } else if (b.state === 'shift') {
        b.st -= dt;
        if (b.st <= 0) idle();
      } else {
        if (b.state !== 'beam' && b.state !== 'curtain') {
          const k = p2 ? 1.25 : 0.8;
          b.x = damp(b.x, 1500 + Math.sin(b.t * 0.5) * 70, 1.5, dt);
          b.y = damp(b.y, 520 + Math.sin(b.t * k) * 250, 1.5, dt);
        }
        b.st -= dt; b.tick -= dt;
        const fireOk = p.alive && g.phase === 'play';
        switch (b.state) {
          case 'idle': if (b.st <= 0 && fireOk) bossAttack(b); break;
          case 'fan':
            if (b.tick <= 0) {
              if (b.n-- <= 0) { idle(); break; }
              b.tick = (p2 ? 0.6 : 0.8) * quick;
              const n = (p2 ? 7 : 5) + (d >= 3 ? 2 : 0), a = aim(b.x - 110, b.y);
              if (fireOk) for (let k = 0; k < n; k++) bullet(b.x - 110, b.y, a + (k - (n - 1) / 2) * 0.17, sp);
              tone({ type: 'square', f: 360, f2: 150, dur: 0.14, vol: 0.1, pan: 0.5 });
            }
            break;
          case 'curtain':
            b.y = damp(b.y, 520, 1.5, dt);
            if (b.tick <= 0) {
              if (b.n-- <= 0) { idle(); break; }
              b.tick = (p2 ? 0.66 : 0.78) * quick;
              b.gap = clamp(b.gap + rand(-210, 210), 320, 780);
              const half = (p2 ? 132 : 150) - Math.min(d, 5) * 4;
              if (fireOk) for (let y = TOP + 20; y < 1000; y += 88) if (Math.abs(y - b.gap) >= half) bullet(W + 24, y, Math.PI, sp * 0.95);
              noise({ type: 'bandpass', f: 1400, f2: 500, q: 2, dur: 0.2, vol: 0.12, pan: 0.7 });
            }
            break;
          case 'ring':
            if (b.tick <= 0) {
              if (b.n-- <= 0) { idle(); break; }
              b.tick = 0.78 * quick;
              const n = 18 + Math.min(d, 5) * 2, off = b.n % 2 ? Math.PI / n : 0;
              if (fireOk) for (let k = 0; k < n; k++) bullet(b.x, b.y, off + k * TAU / n, sp * 0.82);
              tone({ type: 'triangle', f: 520, f2: 130, dur: 0.22, vol: 0.14, pan: 0.5 });
            }
            break;
          case 'spiral':
            if (b.tick <= 0) {
              b.tick = 0.07; b.a += 0.33;
              if (fireOk) { bullet(b.x, b.y, b.a, sp * 0.8); bullet(b.x, b.y, b.a + Math.PI, sp * 0.8); }
            }
            if (b.st <= 0) idle();
            break;
          case 'beam':
            if (b.n === 2) {                     // taking aim: the line shows where it will fire
              if (b.st > 0.42) b.y = approach(b.y, clamp(p.y, TOP, 990), (270 + Math.min(d, 8) * 20) * dt);
              if (b.st <= 0) { b.n = 1; b.st = 0.85; noise({ type: 'bandpass', f: 900, f2: 300, q: 1.5, dur: 0.85, vol: 0.3 }); tone({ type: 'sawtooth', f: 110, f2: 70, dur: 0.85, vol: 0.2 }); fx.shake(0.35); AG.input.rumble(0.6, 0.6, 500); }
            } else {
              if (p.alive && p.x < b.x && Math.abs(p.y - b.y) < 50) hurt();
              if (b.st <= 0) idle();
            }
            break;
          case 'minions': if (b.st <= 0) idle(); break;
        }
      }
      b.vx = (b.x - ox) / dt; b.vy = (b.y - oy) / dt;
      if (p.alive && p.inv <= 0 && Math.hypot(b.x - p.x, b.y - p.y) < b.r * 0.85 + 14) hurt();
    }

    /* ---------- one frame ---------- */
    function updatePlayer(dt, ctl) {
      p.inv -= dt; p.cool -= dt; p.full = Math.max(0, p.full - dt);
      if (!p.alive) {
        if (g.phase !== 'gameover') { p.respawn -= dt; if (p.respawn <= 0) respawn(); }
        return;
      }
      let mx = ctl.mx, my = ctl.my;
      const m = Math.hypot(mx, my);
      if (m > 1) { mx /= m; my /= m; }
      p.vx = damp(p.vx, mx * 640, 14, dt); p.vy = damp(p.vy, my * 640, 14, dt);
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.x < X0) { p.x = X0; if (p.vx < 0) p.vx = 0; } else if (p.x > X1) { p.x = X1; if (p.vx > 0) p.vx = 0; }
      const floor = groundY(p.x + g.scroll) - 40;
      if (p.y < TOP) { p.y = TOP; if (p.vy < 0) p.vy = 0; } else if (p.y > floor) { p.y = floor; if (p.vy > 0) p.vy = 0; }
      const lx = hx[(hi - 1 + HN) % HN], ly = hy[(hi - 1 + HN) % HN];
      if (Math.abs(p.x - lx) + Math.abs(p.y - ly) > 7) { hx[hi] = p.x; hy[hi] = p.y; hi = (hi + 1) % HN; }

      // main gun: single, twin, then twin with two angled shots
      if (ctl.fire && p.cool <= 0 && g.phase !== 'gameover') {
        p.cool = 0.12; p.flip ^= 1;
        const nx = p.x + 60, V = 1700;
        const shot = (x, y, vx, vy, dmg) => { if (g.shots.length < 90) g.shots.push({ x, y, vx, vy, dmg }); };
        if (p.weapon === 1) shot(nx, p.y + 4, V, 0, 1.5);
        else { shot(nx - 8, p.y - 10, V, 0, 1); shot(nx - 8, p.y + 18, V, 0, 1); }
        if (p.weapon >= 3) { shot(nx - 24, p.y - 14, V * 0.975, -V * 0.21, 0.7); shot(nx - 24, p.y + 22, V * 0.975, V * 0.21, 0.7); }
        if (p.flip) for (let k = 0; k < p.drones; k++) shot(droneX(k) + 26, droneY(k), V, 0, 1);
        tone({ type: 'square', f: 1020, f2: 380, dur: 0.06, vol: 0.05, pan: pan(p.x) });
      }

      // the lance: a short charge, then a beam through everything ahead for as long as B is held and the meter lasts
      if (p.lance === 0 && ctl.altHit) {
        if (p.energy >= 0.2) { p.lance = 1; p.lanceT = 0; tone({ type: 'sawtooth', f: 180, f2: 1100, dur: 0.22, vol: 0.14 }); }
        else { sfx.tick(260); pops.add(p.x + 20, p.y - 60, 'LANCE EMPTY', '#ffffff', 26); }
      }
      if (p.lance === 1) {
        p.lanceT += dt;
        if (p.lanceT >= 0.2) { p.lance = 2; p.lanceT = 0; p.tick = 0; fx.shake(0.3); sfx.dash(); }
      } else if (p.lance === 2) {
        p.lanceT += dt; p.energy -= 0.36 * dt; p.tick -= dt;
        const x0 = p.x + 70, by = p.y + 4;
        for (const e of g.ents) {
          if (e.dead || e.x + e.r < x0 || e.x > W + 40 || Math.abs(e.y - by) > e.r * 0.8 + 30) continue;
          damage(e, 40 * dt);
          if (chance(dt * 30)) parts.burst(e.x - e.r * 0.6, by, C.lance, 2, 420, { life: 0.3, size: 4 });
        }
        const b = g.boss;
        if (b && b.x + b.r > x0 && Math.abs(b.y - by) < b.r + 20) {
          hitBoss(40 * dt);
          if (chance(dt * 40)) parts.burst(b.x - b.r * 0.8, by, C.lance, 2, 520, { life: 0.3, size: 5 });
        }
        for (const s of g.bullets) if (!s.dead && s.x > x0 && Math.abs(s.y - by) < 42) { s.dead = true; g.score += 10; parts.burst(s.x, s.y, C.lance, 4, 260, { life: 0.25, size: 3 }); }
        if (p.tick <= 0) {
          p.tick = 0.14;
          tone({ type: 'sawtooth', f: 200 + rand(20), f2: 190, dur: 0.2, vol: 0.1 }); noise({ type: 'bandpass', f: 2600, q: 3, dur: 0.2, vol: 0.09 });
          fx.shake(0.1); AG.input.rumble(0.3, 0.7, 160);
        }
        if (p.energy <= 0 || (!ctl.alt && p.lanceT > 0.45)) { p.lance = 0; p.energy = Math.max(0, p.energy); }
      }
      if (chance(dt * 45)) parts.add({ x: p.x - 64, y: p.y + 3 + rand(-5, 5), vx: -g.speed - rand(80, 260), vy: rand(-30, 30), color: C.ship, life: 0.3, size: 4, kind: 'dot', drag: 1 });
    }

    function updateEnts(dt) {
      const d = Math.min(g.stage - 1, 10), fr = Math.max(0.42, 1 - d * 0.09), bs = 350 + Math.min(d, 8) * 24;
      const canFire = p.alive && g.phase === 'play';
      for (let i = g.ents.length - 1; i >= 0; i--) {
        const e = g.ents[i];
        if (e.dead) { g.ents[i] = g.ents[g.ents.length - 1]; g.ents.pop(); continue; }
        const ox = e.x, oy = e.y;
        e.t += dt; if (e.flash > 0) e.flash -= dt;
        let fire = 0;
        switch (e.kind) {
          case 'dart':
            if (e.loop && !e.turned && e.x < e.turnX) e.turned = 0.0001;
            if (e.turned > 0 && e.turned < Math.PI) { const da = Math.min(2.8 * dt, Math.PI - e.turned); e.turned += da; e.ang += da * e.loop; }
            e.x += Math.cos(e.ang) * e.sp * dt;
            e.y += Math.sin(e.ang) * e.sp * dt + Math.cos(e.t * e.w + e.ph) * e.amp * e.w * dt;
            e.cool -= dt; if (e.cool <= 0) { e.cool = rand(2.2, 4) * fr; fire = d >= 4 ? 2 : 1; }
            break;
          case 'weaver':
            e.x -= e.sp * dt; e.y = e.y0 + Math.sin(e.t * e.w + e.ph) * e.amp;
            e.cool -= dt; if (e.cool <= 0) { e.cool = rand(1.8, 3.2) * fr; fire = d >= 1 ? 3 : 1; }
            break;
          case 'diver':
            if (e.state === 0) {                 // lines up on the ship, then commits
              e.x = damp(e.x, W - 170, 4, dt); e.y = damp(e.y, clamp(p.y, TOP + 20, 940), 2.6, dt);
              e.st -= dt;
              if (e.st <= 0) { e.state = 1; e.sp = 0; noise({ type: 'bandpass', f: 500, f2: 2600, q: 2, dur: 0.4, vol: 0.12, pan: 0.6 }); }
            } else { e.sp = Math.min(1250 + d * 40, e.sp + 5200 * dt); e.x -= e.sp * dt; }
            break;
          case 'turret':
            e.x = e.wx - g.scroll; e.y = groundY(e.wx) - 40;
            if (e.x < W - 60) { e.cool -= dt; if (e.cool <= 0) { e.cool = 2.4 * fr + 0.4; e.burst = 2 + Math.min(2, d >> 1); e.bt = 0; } }
            break;
          case 'rock':
            e.x -= e.sp * dt; e.y += e.vy0 * dt; e.rot += e.spin * dt;
            if ((e.y < TOP + 50 && e.vy0 < 0) || (e.y > 810 && e.vy0 > 0)) e.vy0 = -e.vy0;
            if (e.gun) { e.cool -= dt; if (e.cool <= 0) { e.cool = 2.6 * fr + 0.4; e.burst = 2 + Math.min(2, d >> 1); e.bt = 0; } }
            break;
          case 'bruiser':
            e.x = damp(e.x, 1470 + Math.sin(e.t * 0.6) * 60, 2, dt);
            e.y = approach(e.y, clamp(p.y, 280, 800), 80 * dt);
            if (e.x < 1600) { e.cool -= dt; if (e.cool <= 0) { e.cool = 1.8 * fr; e.state ^= 1; fire = e.state ? 3 : 4; } }
            break;
          case 'carrier':
            e.x -= 185 * dt; e.y = e.y0 + Math.sin(e.t * 1.7) * 80;
            break;
        }
        if (e.burst > 0) { e.bt -= dt; if (e.bt <= 0) { e.burst--; e.bt = 0.17; fire = 1; } }      // turrets fire in short streams
        e.vx = (e.x - ox) / dt; e.vy = (e.y - oy) / dt;
        if (e.x < -170 || e.y < -260 || e.y > H + 260 || (e.turned && e.x > W + 170)) { g.ents[i] = g.ents[g.ents.length - 1]; g.ents.pop(); continue; }
        if (fire && canFire && e.x > p.x + 240 && e.x < W - 30) fireFrom(e, fire, bs);
        if (p.alive && p.inv <= 0) {
          const dx = e.x - (p.x + 4), dy = e.y - p.y, rr = e.r * 0.78 + 14;
          if (dx * dx + dy * dy < rr * rr) { if (e.kind !== 'bruiser') damage(e, 4); hurt(); }
        }
      }
    }

    function updateShots(dt) {
      const b = g.boss;
      for (let i = g.shots.length - 1; i >= 0; i--) {
        const s = g.shots[i];
        s.x += s.vx * dt; s.y += s.vy * dt;
        let dead = s.x > W + 40 || s.y < -20;
        if (!dead && s.y > groundY(s.x + g.scroll)) { dead = true; parts.burst(s.x, s.y, g.theme.edge, 3, 220, { life: 0.2, size: 3 }); }
        if (!dead) for (const e of g.ents) {
          if (e.dead || e.x > W + 20) continue;
          if (Math.abs(e.x - s.x) < e.r + 16 && Math.abs(e.y - s.y) < e.r * 0.85 + 6) {
            dead = true; damage(e, s.dmg);
            parts.burst(s.x, s.y, C.shot, 3, 300, { life: 0.2, size: 3 });
            break;
          }
        }
        if (!dead && b && b.state !== 'dying') {
          const dx = b.x - s.x, dy = b.y - s.y;
          if (dx * dx + dy * dy < (b.r + 8) * (b.r + 8)) {
            dead = true; hitBoss(s.dmg);
            parts.burst(s.x, s.y, bossOpen(b) ? b.v.color : '#8890a8', 3, 320, { life: 0.22, size: 3 });
          }
        }
        if (dead) { g.shots[i] = g.shots[g.shots.length - 1]; g.shots.pop(); }
      }
    }

    function updateBullets(dt) {
      const hx0 = p.x + 4;
      for (let i = g.bullets.length - 1; i >= 0; i--) {
        const b = g.bullets[i];
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.dead || b.x < -40 || b.x > W + 60 || b.y < -40 || b.y > H + 40) { g.bullets[i] = g.bullets[g.bullets.length - 1]; g.bullets.pop(); continue; }
        if (p.alive && p.inv <= 0) {
          const dx = b.x - hx0, dy = b.y - p.y;
          if (dx * dx + dy * dy < 400) { b.dead = true; hurt(); }
        }
      }
    }

    function collect(kind) {
      if (kind === 'W' && p.weapon >= 3) kind = 'B';
      if (kind === 'D' && p.drones >= 2) kind = 'B';
      if (kind === 'S' && p.shield) kind = 'B';
      let label;
      if (kind === 'W') { p.weapon++; label = p.weapon === 2 ? 'TWIN SHOT' : 'SPREAD SHOT'; }
      else if (kind === 'D') { p.drones++; label = 'DRONE ONLINE'; }
      else if (kind === 'S') { p.shield = true; label = 'SHIELD UP'; }
      else { addScore(2000); p.energy = 1; label = 'BONUS 2,000'; }
      pops.add(p.x + 30, p.y - 80, label, C[kind], 40);
      parts.ring(p.x, p.y, C[kind], 200, 0.5, 8); parts.burst(p.x, p.y, C[kind], 24, 520, { life: 0.5, size: 5 });
      sfx.power(); fx.flash(C[kind], 0.14); AG.input.rumble(0.4, 0.7, 200);
    }
    function updatePickups(dt) {
      for (let i = g.shards.length - 1; i >= 0; i--) {
        const s = g.shards[i];
        s.t += dt;
        const dx = p.x - s.x, dy = p.y - s.y, dd = Math.hypot(dx, dy) || 1;
        if (p.alive && s.t > 0.25 && (dd < 330 || g.phase === 'clear' || g.phase === 'warp')) {
          s.vx += dx / dd * 4600 * dt; s.vy += dy / dd * 4600 * dt;
          const k = Math.exp(-3.5 * dt); s.vx *= k; s.vy *= k;
        } else { s.vx = damp(s.vx, -170, 2.2, dt); s.vy = damp(s.vy, 0, 2.2, dt); }
        s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.y < TOP - 20) { s.y = TOP - 20; s.vy = Math.abs(s.vy); } else if (s.y > 880) { s.y = 880; s.vy = -Math.abs(s.vy); }
        if (p.alive && dd < 58 && s.t > 0.2) {
          g.shards[i] = g.shards[g.shards.length - 1]; g.shards.pop();
          const was = p.energy;
          p.energy = Math.min(1, p.energy + 0.045); addScore(10 * g.mult);
          if (was < 1 && p.energy >= 1) { p.full = 1; pops.add(p.x + 20, p.y - 60, 'LANCE FULL', C.lance, 30); }
          g.shardStep = g.shardT > 0 ? Math.min(12, g.shardStep + 1) : 0; g.shardT = 0.5; sfx.coin(g.shardStep);
        } else if (s.x < -40 || s.t > 14) { g.shards[i] = g.shards[g.shards.length - 1]; g.shards.pop(); }
      }
      for (let i = g.caps.length - 1; i >= 0; i--) {
        const k = g.caps[i];
        k.t += dt; k.x -= 150 * dt; k.y = k.y0 + Math.sin(k.t * 2.4) * 26;
        if (p.alive && Math.hypot(k.x - p.x, k.y - p.y) < 82) { g.caps.splice(i, 1); collect(k.kinds[Math.floor(k.t / 1.5) % k.kinds.length]); }
        else if (k.x < -80) g.caps.splice(i, 1);
      }
    }

    function update(dt, ctl) {
      g.t += dt; g.phaseT += dt;
      parts.update(dt); pops.update(dt); banner.update(dt);
      g.speed = damp(g.speed, g.phase === 'warp' ? SCROLL * 6 : SCROLL, 2.5, dt);
      g.scroll += g.speed * dt;
      g.shardT -= dt; g.hitSnd -= dt;
      if (g.chain) { g.chainT -= dt; if (g.chainT <= 0) { g.chain = 0; g.mult = 1; } }

      updatePlayer(dt, ctl);
      if (g.phase === 'play') runStage(dt);
      updateEnts(dt); updateBoss(dt); updateShots(dt); updateBullets(dt); updatePickups(dt);

      if (g.phase === 'clear' && g.phaseT > 2.6) { g.phase = 'warp'; g.phaseT = 0; g.swapped = false; noise({ type: 'bandpass', f: 300, f2: 3000, q: 1.2, dur: 1.3, vol: 0.2 }); }
      else if (g.phase === 'warp') {
        g.fade = clamp(1 - Math.abs(g.phaseT - 1.3) / 0.5, 0, 1);
        if (!g.swapped && g.phaseT >= 1.3) { g.swapped = true; startStage(g.stage + 1); }
        if (g.phaseT > 2.2) { g.phase = 'play'; g.phaseT = 0; g.fade = 0; banner.show('STAGE ' + g.stage, g.theme.name, g.theme.edge, 2); }
      } else if (g.phase === 'gameover' && g.phaseT > 2.6) g.over = true;
    }

    /* ---------- drawing ---------- */
    function tile(c, img, f, y) {
      const ox = -Math.round((g.scroll * f) % W);        // whole pixels: crisp, and far cheaper to blit
      c.drawImage(img, ox, y); c.drawImage(img, ox + W, y);
    }
    function drawBackdrop(c) {
      const th = g.theme, fast = Math.max(0, g.speed - SCROLL);
      tile(c, L.sky, 0.03, 0);
      c.fillStyle = '#fff';
      for (const s of stars) {
        const x = ((s.x - g.scroll * s.z) % W + W) % W;
        c.globalAlpha = 0.35 + s.z * 2;
        c.fillRect(x, s.y, s.s + fast * s.z * 0.5, s.s);
      }
      c.globalAlpha = 0.5;
      c.drawImage(L.planet, Math.round(1330 - (g.scroll - g.stage0) * 0.016), 60);
      c.globalAlpha = 1;
      tile(c, L.far, 0.14, H - RH - 120);
      c.fillStyle = th.far; c.fillRect(-40, H - 121, W + 80, 160);
      tile(c, L.mid, 0.34, H - RH - 40);
      c.fillStyle = th.mid; c.fillRect(-40, H - 41, W + 80, 80);
      // the ground the turrets ride: sampled at fixed world positions so it never shimmers
      const w0 = Math.floor(g.scroll / 24) * 24;
      c.beginPath(); c.moveTo(-60, H + 80);
      for (let wx = w0 - 48; wx <= w0 + W + 72; wx += 24) c.lineTo(wx - g.scroll, groundY(wx));
      c.lineTo(W + 60, H + 80); c.closePath();
      c.fillStyle = th.ground; c.fill();
      c.beginPath();
      for (let wx = w0 - 48; wx <= w0 + W + 72; wx += 24) c.lineTo(wx - g.scroll, groundY(wx));
      gfx.neon(c, th.edge, 4);
      // marker lights along it
      const k0 = Math.floor(g.scroll / 230);
      c.strokeStyle = th.edge; c.fillStyle = th.edge; c.lineWidth = 3;
      for (let k = k0 - 1; k <= k0 + 9; k++) {
        const wx = k * 230 + hash(k, 3) * 150, x = wx - g.scroll, y = groundY(wx), hgt = 22 + hash(k, 7) * 44;
        c.globalAlpha = 0.55; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - hgt); c.stroke();
        c.globalAlpha = 0.6 + 0.4 * Math.sin(g.t * 4 + k); c.fillRect(x - 5, y - hgt - 5, 10, 10);
      }
      c.globalAlpha = 1;
    }

    function drawEnt(c, e) {
      const col = e.flash > 0 && ((g.t * 30) & 1) ? '#ffffff' : C[e.kind];      // a hit strobes it white
      gfx.glow(c, e.x, e.y, e.r * 2.3, C[e.kind], 0.26);
      c.save(); c.translate(e.x, e.y);
      switch (e.kind) {
        case 'dart':
          c.rotate(e.ang);
          c.beginPath(); c.moveTo(42, 0); c.lineTo(-6, -22); c.lineTo(-38, -34); c.lineTo(-24, -8); c.lineTo(-40, 0); c.lineTo(-24, 8); c.lineTo(-38, 34); c.lineTo(-6, 22); c.closePath();
          gfx.neon(c, col, 4, 0.28);
          c.fillStyle = '#fff'; c.beginPath(); c.arc(8, 0, 6, 0, TAU); c.fill();
          break;
        case 'weaver': {
          c.rotate(clamp(e.vy / 900, -0.5, 0.5) * -1);
          const f = Math.sin(e.t * 9) * 6;
          c.beginPath(); c.moveTo(-46, 0); c.quadraticCurveTo(-12, -38 - f, 30, -16); c.lineTo(46, 0); c.lineTo(30, 16); c.quadraticCurveTo(-12, 38 + f, -46, 0); c.closePath();
          gfx.neon(c, col, 4, 0.26);
          c.beginPath(); c.moveTo(34, -18); c.lineTo(52, -34 - f); c.moveTo(34, 18); c.lineTo(52, 34 + f); gfx.neon(c, col, 3);
          c.fillStyle = '#fff'; c.beginPath(); c.arc(-14, 0, 8, 0, TAU); c.fill();
          break;
        }
        case 'diver':
          if (e.state === 0) c.translate(rand(-2, 2) * (1.3 - e.st), rand(-2, 2) * (1.3 - e.st));
          c.beginPath(); c.moveTo(-54, 0); c.lineTo(-10, -12); c.lineTo(32, -32); c.lineTo(22, -10); c.lineTo(50, -6); c.lineTo(50, 6); c.lineTo(22, 10); c.lineTo(32, 32); c.lineTo(-10, 12); c.closePath();
          gfx.neon(c, e.state === 0 && Math.sin(e.t * 26) > 0 ? '#ffffff' : col, 4, 0.3);
          if (e.state === 1) { c.globalCompositeOperation = 'lighter'; c.fillStyle = col; c.globalAlpha = 0.6; c.beginPath(); c.moveTo(50, -6); c.lineTo(50 + e.sp * 0.12, 0); c.lineTo(50, 6); c.fill(); }
          break;
        case 'turret': {
          c.beginPath(); c.moveTo(-42, 40); c.lineTo(-22, 6); c.lineTo(22, 6); c.lineTo(42, 40); c.closePath(); gfx.neon(c, col, 4, 0.3);
          c.beginPath(); c.arc(0, 4, 26, Math.PI, 0); c.closePath(); gfx.neon(c, col, 4, 0.3);
          c.rotate(aim(e.x, e.y));
          c.fillStyle = e.cool < 0.35 ? '#fff' : C.bullet; c.fillRect(8, -7, 46, 14);
          break;
        }
        case 'rock': {
          c.save(); c.rotate(e.rot);
          c.beginPath();
          for (let i = 0; i < 9; i++) { const a = i * TAU / 9, rr = e.r * (0.78 + hash(e.seed, i) * 0.36); if (i) c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
          c.closePath(); gfx.neon(c, col, 4, 0.22);
          c.beginPath(); c.moveTo(-20, -14); c.lineTo(4, -4); c.lineTo(-6, 18); c.strokeStyle = col; c.globalAlpha = 0.5; c.lineWidth = 3; c.stroke(); c.globalAlpha = 1;
          c.restore();
          if (e.gun) {
            c.beginPath(); c.arc(0, 0, 22, 0, TAU); gfx.neon(c, e.flash > 0 ? '#ffffff' : C.turret, 4, 0.4);
            c.rotate(aim(e.x, e.y)); c.fillStyle = e.cool < 0.35 ? '#fff' : C.bullet; c.fillRect(6, -6, 40, 12);
          }
          break;
        }
        case 'bruiser': {
          c.beginPath(); c.moveTo(-104, -14); c.lineTo(-40, -52); c.lineTo(30, -72); c.lineTo(92, -44); c.lineTo(104, 0); c.lineTo(92, 44); c.lineTo(30, 72); c.lineTo(-40, 52); c.lineTo(-104, 14); c.lineTo(-64, 0); c.closePath();
          gfx.neon(c, col, 6, 0.24);
          c.beginPath(); c.moveTo(-40, -52); c.lineTo(-8, 0); c.lineTo(-40, 52); c.moveTo(30, -72); c.lineTo(48, 0); c.lineTo(30, 72); gfx.neon(c, col, 3);
          c.fillStyle = e.cool < 0.4 ? '#fff' : C.bullet; c.beginPath(); c.arc(-34, 0, 13 + Math.sin(e.t * 8) * 3, 0, TAU); c.fill();
          if (e.hp < e.hp0) { c.globalAlpha = 0.35; c.fillStyle = '#fff'; c.fillRect(-70, -104, 140, 8); c.globalAlpha = 1; c.fillStyle = C.bruiser; c.fillRect(-70, -104, 140 * clamp(e.hp / e.hp0, 0, 1), 8); }
          break;
        }
        case 'carrier': {
          const pulse = 0.5 + 0.5 * Math.sin(e.t * 6);
          c.save(); c.rotate(e.t * 1.4); c.setLineDash([20, 14]); c.strokeStyle = C.W; c.lineWidth = 4; c.globalAlpha = 0.6 + pulse * 0.4;
          c.beginPath(); c.arc(0, 0, 66, 0, TAU); c.stroke(); c.restore();
          c.beginPath(); c.roundRect(-48, -28, 96, 56, 24); gfx.neon(c, col, 5, 0.26);
          c.rotate(Math.PI / 4); c.fillStyle = e.flash > 0 ? '#fff' : C.W; c.fillRect(-13 - pulse * 2, -13 - pulse * 2, 26 + pulse * 4, 26 + pulse * 4);
          break;
        }
      }
      c.restore();
    }

    function drawBoss(c, b) {
      const v = b.v, p2 = b.phase === 2, col = b.flash > 0 && ((g.t * 30) & 1) ? '#ffffff' : v.color;
      const j = b.state === 'shift' || b.state === 'dying' ? 7 : 0;
      c.save(); c.translate(b.x + rand(-j, j), b.y + rand(-j, j));
      gfx.glow(c, 0, 0, 340, v.color, p2 ? 0.4 : 0.26);
      if (v.id === 0) {                              // a core ringed by six blades
        const rot = b.t * (p2 ? 0.9 : 0.4), reach = p2 ? 214 : 178;
        for (let i = 0; i < 6; i++) {
          c.save(); c.rotate(rot + i * TAU / 6);
          c.beginPath(); c.moveTo(58, 0); c.lineTo(112, -40); c.lineTo(reach, 0); c.lineTo(112, 40); c.closePath();
          gfx.neon(c, col, 5, 0.2); c.restore();
        }
        c.beginPath(); c.arc(0, 0, 64, 0, TAU); gfx.neon(c, col, 6, 0.3);
        poly(c, 6, 40, -rot * 2); gfx.neon(c, col, 3);
      } else if (v.id === 1) {                       // wedge head, beating wings, a tail that sways
        for (let i = 4; i >= 1; i--) {
          const sx = 76 + i * 60, sy = Math.sin(b.t * 3 - i * 0.7) * (p2 ? 34 : 20), rr = 52 - i * 7;
          c.beginPath(); c.ellipse(sx, sy, rr, rr * 0.8, 0, 0, TAU); gfx.neon(c, col, 4, 0.22);
        }
        const flap = Math.sin(b.t * (p2 ? 26 : 15)) * 0.22;
        for (const s of [-1, 1]) {
          c.save(); c.rotate(s * (0.95 + flap)); c.globalAlpha = 0.7;
          c.beginPath(); c.moveTo(20, 0); c.lineTo(236, -28); c.lineTo(256, 10); c.closePath(); gfx.neon(c, col, 3, 0.14); c.restore();
        }
        c.beginPath(); c.moveTo(-150, 0); c.lineTo(-60, -70); c.lineTo(50, -88); c.lineTo(98, -30); c.lineTo(98, 30); c.lineTo(50, 88); c.lineTo(-60, 70); c.closePath();
        gfx.neon(c, col, 6, 0.25);
        const m = 0.2 + (Math.sin(b.t * 4) * 0.5 + 0.5) * (p2 ? 0.5 : 0.25);
        for (const s of [-1, 1]) {
          c.save(); c.translate(-112, s * 34); c.rotate(s * m);
          c.beginPath(); c.moveTo(0, 0); c.lineTo(-56, s * 14); c.lineTo(-96, 0); c.lineTo(-52, s * -4); c.closePath(); gfx.neon(c, col, 4, 0.3); c.restore();
        }
        c.beginPath(); c.moveTo(-60, -70); c.lineTo(-20, 0); c.lineTo(-60, 70); gfx.neon(c, col, 3);
      } else {                                       // a core with moons on two tilted orbits
        const sp = p2 ? 1.9 : 1;
        for (const o of [[186, 66, 0.5, 1.3], [158, 60, -0.7, -1.7]]) {
          c.save(); c.rotate(o[2]);
          c.globalAlpha = 0.6; c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); c.ellipse(0, 0, o[0], o[1], 0, 0, TAU); c.stroke(); c.globalAlpha = 1;
          for (let k = 0; k < 3; k++) {
            const a = b.t * o[3] * sp + k * TAU / 3;
            c.save(); c.translate(Math.cos(a) * o[0], Math.sin(a) * o[1]); poly(c, 4, 26, a); gfx.neon(c, col, 4, 0.4); c.restore();
          }
          c.restore();
        }
        poly(c, 8, 78, b.t * 0.5); gfx.neon(c, col, 6, 0.26);
        poly(c, 4, 50, -b.t * 0.9); gfx.neon(c, col, 4, 0.2);
      }
      // the eye: white while it rests, red once it is angry, and it swells before each attack
      const busy = b.state !== 'idle' && b.state !== 'enter' && b.state !== 'shift';
      c.fillStyle = p2 ? C.bullet : '#ffffff';
      c.beginPath(); c.arc(0, 0, (busy ? 26 : 20) + Math.sin(b.t * 9) * 4, 0, TAU); c.fill();
      if (p2) { c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 9, 0, TAU); c.fill(); }
      c.restore();
      if (b.state === 'beam') {
        c.save(); c.globalCompositeOperation = 'lighter';
        if (b.n === 2) {
          const k = 1 - clamp(b.st / 1.15, 0, 1), locked = b.st <= 0.42;
          c.globalAlpha = 0.25 + 0.5 * k * (0.6 + 0.4 * Math.sin(b.t * 40)); c.strokeStyle = C.bullet; c.lineWidth = 4 + k * 10;
          if (!locked) { c.setLineDash([36, 22]); c.lineDashOffset = b.t * 300; }
          c.beginPath(); c.moveTo(b.x - 60, b.y); c.lineTo(-20, b.y); c.stroke();
          c.setLineDash([]); c.globalAlpha = locked ? 0.2 + 0.12 * Math.sin(b.t * 50) : 0.08 + k * 0.06; c.fillStyle = C.bullet; c.fillRect(-20, b.y - 50, b.x, 100);
          if (locked) { c.globalAlpha = 0.8; c.lineWidth = 3; c.beginPath(); c.moveTo(-20, b.y - 50); c.lineTo(b.x - 60, b.y - 50); c.moveTo(-20, b.y + 50); c.lineTo(b.x - 60, b.y + 50); c.stroke(); }
        } else {
          const fl = 1 + Math.sin(b.t * 60) * 0.1, k = Math.min(1, b.st * 6);
          c.globalAlpha = 0.4 * k; c.fillStyle = C.bullet; c.fillRect(-20, b.y - 72 * fl, b.x - 20, 144 * fl);
          c.globalAlpha = 0.85 * k; c.fillRect(-20, b.y - 46 * fl, b.x - 20, 92 * fl);
          c.globalAlpha = k; c.fillStyle = '#fff'; c.fillRect(-20, b.y - 24 * fl, b.x - 20, 48 * fl);
        }
        c.restore();
      }
    }

    function drawShip(c) {
      const tilt = clamp(p.vy / 640, -1, 1) * 0.16;
      gfx.glow(c, p.x, p.y, 130, C.ship, 0.3);
      c.save(); c.translate(p.x, p.y); c.rotate(tilt);
      const fl = 26 + rand(18) + Math.max(0, p.vx) * 0.04;
      c.globalCompositeOperation = 'lighter'; c.fillStyle = '#ffb35a';
      c.beginPath(); c.moveTo(-62, -5); c.lineTo(-62 - fl, 3); c.lineTo(-62, 11); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-62, -1); c.lineTo(-62 - fl * 0.5, 3); c.lineTo(-62, 7); c.fill();
      c.globalCompositeOperation = 'source-over';
      shipPath(c); gfx.neon(c, C.ship, 4, 0.28);
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(22, -7); c.lineTo(12, -15); c.lineTo(-8, -16); c.lineTo(-2, -7); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(-34, 19); c.lineTo(56, 9); gfx.neon(c, p.energy >= 0.2 ? C.lance : '#6a7a99', 3);
      c.restore();
      // the one spot that can be hit
      c.fillStyle = '#fff'; c.beginPath(); c.arc(p.x + 4, p.y, 5, 0, TAU); c.fill();
      if (p.shield) {
        const pulse = Math.sin(g.t * 6) * 4;
        c.globalAlpha = 0.14; c.fillStyle = C.S; c.beginPath(); c.ellipse(p.x, p.y, 96 + pulse, 62 + pulse, 0, 0, TAU); c.fill();
        c.globalAlpha = 0.9; c.strokeStyle = C.S; c.lineWidth = 4; c.stroke(); c.globalAlpha = 1;
      }
    }

    function draw(c) {
      drawBackdrop(c);
      // streaks in front of everything far away sell the speed
      c.strokeStyle = '#fff'; c.lineWidth = 2;
      for (const s of dust) {
        const x = ((s.x - g.scroll * s.z) % (W + 200) + W + 200) % (W + 200) - 100;
        c.globalAlpha = 0.1; c.beginPath(); c.moveTo(x, s.y); c.lineTo(x + 30 + g.speed * 0.12 * s.z, s.y); c.stroke();
      }
      c.globalAlpha = 1;

      // a diver shows its lane before it comes
      for (const e of g.ents) if (e.kind === 'diver' && e.state === 0 && e.st < 1) {
        c.save(); c.globalAlpha = 0.18 + 0.3 * (1 - e.st); c.strokeStyle = C.diver; c.lineWidth = 5; c.setLineDash([30, 24]); c.lineDashOffset = g.t * 260;
        c.beginPath(); c.moveTo(e.x - 60, e.y); c.lineTo(0, e.y); c.stroke(); c.restore();
      }
      for (const e of g.ents) if (!e.dead && e.x < W + 130) drawEnt(c, e);
      if (g.boss) drawBoss(c, g.boss);

      // shards and capsules
      for (const s of g.shards) {
        const r = 11 + Math.sin(g.t * 10 + s.x * 0.05) * 2;
        gfx.glow(c, s.x, s.y, 30, C.shard, 0.6);
        c.fillStyle = C.shard; c.beginPath(); c.moveTo(s.x, s.y - r); c.lineTo(s.x + r * 0.7, s.y); c.lineTo(s.x, s.y + r); c.lineTo(s.x - r * 0.7, s.y); c.closePath(); c.fill();
      }
      for (const k of g.caps) {
        const kind = k.kinds[Math.floor(k.t / 1.5) % k.kinds.length], col = C[kind];
        gfx.glow(c, k.x, k.y, 120, col, 0.5);
        c.save(); c.translate(k.x, k.y);
        c.save(); c.rotate(-k.t * 2); c.setLineDash([16, 12]); c.strokeStyle = col; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 54, 0, TAU); c.stroke(); c.restore();
        c.beginPath(); c.arc(0, 0, 38, 0, TAU); c.fillStyle = '#0a0818'; c.fill(); gfx.neon(c, col, 5, 0.3);
        gfx.text(c, kind === 'B' ? '\u2605' : kind, 0, 3, 44, '#fff', 'center', 'display');
        c.restore();
      }

      // the ship's fire
      for (const s of g.shots) {
        gfx.glow(c, s.x, s.y, 30, C.ship, 0.7);
        c.save(); c.translate(s.x, s.y); if (s.vy) c.rotate(Math.atan2(s.vy, s.vx));
        c.fillStyle = C.shot; c.fillRect(-22, -4, 44, 8); c.restore();
      }
      if (p.alive && p.lance) {
        const x0 = p.x + 70, y = p.y + 4;
        c.save(); c.globalCompositeOperation = 'lighter';
        if (p.lance === 1) gfx.glow(c, x0, y, 70 + p.lanceT / 0.2 * 110, C.lance, 0.9);
        else {
          const h = 30 * Math.min(1, p.lanceT * 9) * (1 + Math.sin(g.t * 70) * 0.12);
          c.fillStyle = C.lance;
          c.globalAlpha = 0.26; c.fillRect(x0, y - h * 1.6, W - x0 + 60, h * 3.2);
          c.globalAlpha = 0.7; c.fillRect(x0, y - h * 0.85, W - x0 + 60, h * 1.7);
          c.globalAlpha = 1; c.fillStyle = '#fff'; c.fillRect(x0, y - h * 0.36, W - x0 + 60, h * 0.72);
          gfx.glow(c, x0, y, 160, C.lance, 1);
        }
        c.restore();
      }
      if (p.alive) {
        for (let k = 0; k < p.drones; k++) {
          const x = droneX(k), y = droneY(k) + Math.sin(g.t * 5 + k * 2) * 4;
          gfx.glow(c, x, y, 54, C.D, 0.5);
          c.save(); c.translate(x, y); poly(c, 4, 22, g.t * 2 + k); gfx.neon(c, C.D, 4, 0.35);
          c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 6, 0, TAU); c.fill(); c.restore();
        }
        if (p.inv <= 0 || Math.sin(g.t * 30) > -0.3) drawShip(c);
      }

      // enemy fire goes on last, so it is never lost in the scenery
      if (g.bullets.length) {
        const r = 15 * (1 + Math.sin(g.t * 16) * 0.1);
        for (const b of g.bullets) gfx.glow(c, b.x, b.y, 46, C.bullet, 0.8);
        c.fillStyle = C.bullet; c.beginPath();
        for (const b of g.bullets) { c.moveTo(b.x + r, b.y); c.arc(b.x, b.y, r, 0, TAU); }
        c.fill();
        c.fillStyle = '#fff'; c.beginPath();
        for (const b of g.bullets) { c.moveTo(b.x + 8, b.y); c.arc(b.x, b.y, 8, 0, TAU); }
        c.fill();
      }
      parts.draw(c); pops.draw(c);
      if (g.bossWarn > 0) { c.globalAlpha = 0.1 + 0.08 * Math.sin(g.t * 14); c.fillStyle = C.bullet; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
      if (g.fade > 0) { c.globalAlpha = g.fade; c.fillStyle = '#05030f'; c.fillRect(-40, -40, W + 80, H + 80); c.globalAlpha = 1; }
      if (AG.demo) return;

      const b = g.boss;
      AG.hud(c, {
        score: g.score, best: AG.scores.get('lancer'), lives: g.lives, label: 'STAGE ' + g.stage, sub: b ? 'WARDEN' : g.theme.name, accent: C.ship, mult: g.mult,
        lifeIcon(k) { k.scale(0.36, 0.36); shipPath(k); k.fillStyle = C.ship; k.fill(); }
      });
      const ready = p.energy >= 0.2;
      AG.gauge(c, 170, H - 60, 330, 22, p.energy, p.lance === 2 || p.full > 0 ? '#ffffff' : ready ? C.lance : '#8a7a4a', 'LANCE', false);
      c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillRect(170 + 330 * 0.2 - 1, H - 66, 2, 34);
      // what the ship is carrying
      c.globalAlpha = 0.5; c.fillStyle = '#000'; c.fillRect(W - 624, H - 76, 564, 54);
      c.globalAlpha = 1;
      const pips = (x, n, have, col) => {
        for (let i = 0; i < n; i++) { c.fillStyle = i < have ? col : 'rgba(255,255,255,0.18)'; c.fillRect(x + i * 30, H - 60, 22, 22); }
      };
      gfx.text(c, 'SHOT', W - 606, H - 48, 26, '#fff', 'left', 'ui', 700); pips(W - 528, 3, p.weapon, C.W);
      gfx.text(c, 'DRONE', W - 416, H - 48, 26, '#fff', 'left', 'ui', 700); pips(W - 320, 2, p.drones, C.D);
      gfx.text(c, 'SHIELD', W - 236, H - 48, 26, '#fff', 'left', 'ui', 700); pips(W - 132, 1, p.shield ? 1 : 0, C.S);
      if (b) {
        const k = clamp(b.hp / b.hp0, 0, 1);
        c.globalAlpha = 0.5; c.fillStyle = '#000'; c.fillRect(W / 2 - 346, H - 90, 692, 68);
        c.globalAlpha = 1; gfx.text(c, b.v.name, W / 2, H - 68, 26, b.v.color, 'center', 'ui', 700);
        c.globalAlpha = 0.3; c.fillStyle = '#fff'; c.fillRect(W / 2 - 340, H - 46, 680, 14);
        c.globalAlpha = 1; c.fillStyle = b.phase === 2 ? C.bullet : b.v.color; c.fillRect(W / 2 - 340, H - 46, 680 * k, 14);
        c.fillStyle = '#fff'; c.fillRect(W / 2 - 1, H - 50, 2, 22);
      }
      banner.draw(c);
    }

    /* ---------- attract-mode pilot: scores every direction it could fly by how close things would come ---------- */
    const bot = { mx: 0, my: 0, think: 0, hold: 0, dir: 0, lapse: 0, nx: 0, ny: 0 };
    const DIRS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.71, 0.71], [0.71, -0.71], [-0.71, 0.71], [-0.71, -0.71]];
    const SEE = 0.85;                               // how far ahead it reads the screen, in seconds
    /* closest approach of something at (rx, ry) from the ship, closing at (wx, wy): cost if it passes inside rad */
    function pass(rx, ry, wx, wy, rad, graze) {
      const ww = wx * wx + wy * wy, t = ww > 1 ? clamp(-(rx * wx + ry * wy) / ww, 0, SEE) : 0;
      const dx = rx + wx * t, dy = ry + wy * t, d2 = dx * dx + dy * dy;
      if (d2 >= graze * graze) return 0;
      return (d2 < rad * rad ? 40 : 6) * (1.6 - t);
    }
    function risk(sx, sy, vx, vy) {
      let c = 0;
      for (let i = 0; i < g.bullets.length; i++) {
        const b = g.bullets[i];
        if (!b.unseen) c += pass(b.x + b.vx * BOT_DELAY - sx, b.y + b.vy * BOT_DELAY - sy, b.vx - vx, b.vy - vy, 36, 62);
      }
      const y4 = sy + vy * 0.4;
      for (let i = 0; i < g.ents.length; i++) {
        const e = g.ents[i];
        c += pass(e.x + e.vx * BOT_DELAY - sx, e.y + e.vy * BOT_DELAY - sy, e.vx - vx, e.vy - vy, e.r + 40, e.r + 70);
        if (e.kind === 'diver' && e.state === 0 && sx < e.x && Math.abs(e.y - y4) < 80) c += 14;
      }
      const b = g.boss;
      if (b) {
        c += pass(b.x - sx, b.y - sy, b.vx - vx, b.vy - vy, b.r + 60, b.r + 110) * 1.5;
        if (b.state === 'beam' && sx < b.x) {         // keep out of its lane, and never cross it late
          const o0 = sy - b.y, o1 = y4 - b.y, cross = o0 * o1 < 0, off = Math.abs(o1);
          if (b.n === 1) { if (cross || off < 110) c += 80; }
          else {
            if (off < 110) c += b.st < 0.5 ? 70 : 20; else if (off < 200) c += 6;
            if (cross && b.st < 0.3) c += 40;
          }
        }
      }
      return c;
    }
    function ai(ctl, dt) {
      dt = dt || 1 / 60;
      ctl.mx = 0; ctl.my = 0; ctl.fire = true; ctl.alt = false; ctl.altHit = false;
      if (!p.alive) return;
      bot.think -= dt; bot.lapse -= dt;
      if (bot.think <= 0 && bot.lapse <= 0) {
        bot.think = BOT_DELAY;
        bot.mx = bot.nx; bot.my = bot.ny;                 // the hands follow the eyes a moment later
        if (chance(BOT_LAPSE)) bot.lapse = 0.3;          // now and then it is a beat late, as a person is
        // line up on the best thing to shoot, unless there is something worth collecting
        let tx = 420, ty = 520, best = 1e9, tgt = null;
        for (const e of g.ents) {
          if (e.x < p.x + 80 || e.x > W + 30) continue;
          let s = Math.abs(e.y - p.y) + (e.x - p.x) * 0.25;
          if (e.kind === 'carrier') s -= 500;
          if (e.kind === 'rock' && !e.gun) s += 300;
          if (s < best) { best = s; tgt = e; }
        }
        if (tgt) ty = tgt.y + tgt.vy * (tgt.x - p.x) / 1700;
        else if (g.boss) ty = g.boss.y;
        let want = null, wd = 320;
        for (const s of g.shards) { const dd = Math.hypot(s.x - p.x, s.y - p.y); if (s.x < 850 && dd < wd) { wd = dd; want = s; } }
        if (g.caps.length && g.caps[0].x < 1050) want = g.caps[0];
        if (want) { tx = want.x; ty = want.y; }
        // plan from where the ship will be once this choice takes hold: until then it flies the last one
        const floor = groundY(p.x + g.scroll) - 44;
        const sx = clamp(p.x + (p.vx * 0.48 + bot.mx * 333) * BOT_DELAY, X0, X1), sy = clamp(p.y + (p.vy * 0.48 + bot.my * 333) * BOT_DELAY, TOP, floor);
        let pickCost = 1e9, pickDir = 0;
        for (let i = 0; i < DIRS.length; i++) {
          const dir = DIRS[i];
          // a direction that only pushes against the edge of the screen goes nowhere
          let vx = dir[0] * 620, vy = dir[1] * 620;
          if ((vx < 0 && sx <= X0 + 4) || (vx > 0 && sx >= X1 - 4)) vx = 0;
          if ((vy < 0 && sy <= TOP + 4) || (vy > 0 && sy >= floor - 4)) vy = 0;
          const x1 = sx + vx * 0.1;
          const cost = risk(sx, sy, vx, vy) + Math.abs(sy + vy * 0.1 - ty) * 0.05 + Math.abs(x1 - tx) * 0.03 + (x1 < 230 ? (230 - x1) * 0.08 : 0) - (i === bot.dir ? 0.8 : 0);
          if (cost < pickCost) { pickCost = cost; pickDir = i; }
        }
        bot.dir = pickDir; bot.nx = DIRS[pickDir][0]; bot.ny = DIRS[pickDir][1];
      }
      ctl.mx = bot.mx; ctl.my = bot.my;
      // spend the lance on a crowd, a bruiser or the warden
      bot.hold -= dt;
      if (p.lance === 0 && bot.hold <= 0 && p.energy > 0.4) {
        let n = 0;
        for (const e of g.ents) if (e.x > p.x + 60 && e.x < W && Math.abs(e.y - p.y) < e.r + 26) n += e.kind === 'bruiser' ? 3 : 1;
        if (bossOpen(g.boss) && Math.abs(g.boss.y - p.y) < 120) n += 3;
        if (n >= 3) { ctl.altHit = true; bot.hold = 1.3; }
      }
      ctl.alt = bot.hold > 0.2;
    }

    startStage(1);
    resetTrail();
    banner.show('COMET LANCER', 'Stage 1 \u00b7 ' + g.theme.name, C.ship, 2);
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => 'Reached stage ' + g.stage + ' \u00b7 ' + g.kills + ' kills'
    };
  }

  AG.games.push({
    id: 'lancer', title: 'Comet Lancer', music: 'lancer', volume: 2,
    genre: 'Side-scrolling shooter',
    tagline: 'Fly the gauntlet, feed the lance with shards from every wreck, and break the two-phase warden that guards each stage.',
    accent: '#6ea8ff', accent2: '#ffd84d',
    controls: [['Fly', 'stick'], ['Fire', 'A'], ['Lance \u00b7 hold', 'B']],
    tips: 'The lance pierces everything and burns away enemy shots. Carriers with the gold ring drop upgrades.',
    create
  });
})();
