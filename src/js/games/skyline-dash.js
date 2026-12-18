'use strict';
/* Skyline Dash: an into-the-screen 3D platformer. A courier robot sprints across a neon skyline:
   leap the gaps, ride the lifts, spin through drones and crates, and reach the landing pad. */
(function () {
  const { clamp, rand, pick, chance, TAU, lerp, damp } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx, G3 = AG.gl3d;

  const RUN = 9.4, GRAV = 36, JUMP = 13.8, JUMP2 = 12.2, PR = 0.55, TALL = 1.7;
  const C = { me: '#ffb347', visor: '#7df9ff', chip: '#ffd166', bad: '#ff4d6e', good: '#7dffb0' };
  const THEMES = [
    { name: 'Midnight', sky: ['#070318', '#2a0f55', '#b0306e'], fog: '#5a1f58', wall: ['#1b1740', '#221c4e', '#171338'], top: '#3a3470', rim: '#ff3d9a', win: '#ffd166', sun: [0.3, 0.8, 0.5], sunCol: '#ffd9f0', amb: '#2a2550', skyl: '#5a4a90', moon: '#ffe9f6',
      win2: '#8fe9ff', glass: '#141033', lit: 0.3, cloud: '#7a2f7c', cloudSh: '#1c0c3a', cloudAmt: 0.5, stars: 1, orb: [0.3, 0.085, -1], rain: 0 },
    { name: 'First Light', sky: ['#0a1a3a', '#1f5a8a', '#ffb07a'], fog: '#c98a78', wall: ['#1d2f4a', '#243a5a', '#182840'], top: '#3f5f86', rim: '#3df2ff', win: '#fff1c1', sun: [0.7, 0.5, 0.4], sunCol: '#ffd9b0', amb: '#2a3550', skyl: '#6a86a8', moon: '#fff3d0',
      win2: '#ffc98a', glass: '#1a2c44', lit: 0.16, cloud: '#ffd0a8', cloudSh: '#6a5a86', cloudAmt: 0.55, stars: 0.15, orb: [0.3, 0.07, -1], rain: 0 },
    { name: 'Stormfront', sky: ['#05060f', '#141c3c', '#3a4a7a'], fog: '#253156', wall: ['#161b30', '#1c223c', '#12162a'], top: '#343c62', rim: '#b48cff', win: '#7df9ff', sun: [-0.4, 0.8, 0.4], sunCol: '#c8d4ff', amb: '#22283e', skyl: '#4a5a8a', moon: '#dfe8ff',
      win2: '#ffe2a8', glass: '#10152a', lit: 0.24, cloud: '#46557e', cloudSh: '#0c1020', cloudAmt: 0.85, stars: 0, orb: [0.3, 0.3, -1], rain: 1 }
  ];

  /* the city is shaded per pixel: walls get rows of windows, some lit; roofs are poured in panels; everything sinks into the haze below */
  const CITY = G3.material(`
  uniform vec3 uWin, uWin2, uGlass; uniform float uLit;
  float band(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
  void main() {
    vec3 toEye = uEye - vW; float dist = length(toEye); vec3 v = toEye / dist, n = normalize(cross(dFdx(vW), dFdy(vW)));
    if (dot(n, v) < 0.0) n = -n;
    vec3 light = uAmb + uSunCol * max(dot(n, uSun), 0.0) * 0.72 + uSkyCol * (n.y * 0.5 + 0.5) * 0.36, col;
    if (abs(n.y) > 0.6) {
      vec2 sd = abs(fract(vW.xz / 2.4) - 0.5) * 2.4;
      float seam = 1.0 - smoothstep(0.02, 0.07, 1.2 - max(sd.x, sd.y));
      float near = clamp(1.0 - dist / 60.0, 0.0, 1.0);
      col = vCol * (0.84 + 0.3 * fbm(vW.xz * 0.7) + (noise(vW.xz * 7.0) - 0.5) * 0.14 * near) * (1.0 - seam * 0.2 * near) * light;
    } else {
      bool xf = abs(n.x) > abs(n.z);
      float along = xf ? vW.z : vW.x, id = floor((xf ? vW.x : vW.z) * 2.3 + 0.37);
      vec2 cell = vec2(along / 1.15, vW.y / 2.1), ci = floor(cell), cf = fract(cell), fw = fwidth(cell);
      float win = band(cf.x, 0.16, 0.84, fw.x) * band(cf.y, 0.2, 0.8, fw.y);
      float on = step(1.0 - uLit * (0.4 + 1.2 * hash(vec2(ci.y, id))), hash(ci + id * 7.13));
      vec3 wc = mix(uWin, uWin2, step(0.72, hash(ci * 1.7 + id))) * (0.5 + 0.5 * hash(ci + 3.3));
      vec3 wall = vCol * (0.84 + 0.3 * fbm(vec2(along * 0.4, vW.y * 0.15))) * light;
      vec3 glass = mix(uGlass, uFog, pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.55);
      vec3 pane = mix(glass, wc * (0.62 + 0.38 * cf.y) * (1.0 - 0.3 * step(0.78, hash(ci + 11.0)) * step(cf.y, 0.5)), on);
      float fade = clamp(max(fw.x, fw.y) * 1.6 - 0.3, 0.0, 1.0);
      col = mix(mix(wall, pane, win), mix(wall, mix(glass, (uWin + uWin2) * 0.4, uLit * 0.7), 0.42), fade);
    }
    col = mix(col, uFog * 0.9, smoothstep(-6.0, -58.0, vW.y) * 0.88);
    o = vec4(mix(col, uFog, fogAt()), 1.0);
  }`);
  /* far below: avenues, and the lights of traffic running along them */
  const STREET = G3.material(`
  float beads(float along, float lane, float row) {
    float a = along / 3.4 + uTime * (1.6 + hash(vec2(row, lane)) * 1.2) * lane + hash(vec2(row, 9.0)) * 40.0;
    return step(0.5, hash(vec2(floor(a), row * 3.0 + lane))) * smoothstep(0.3, 0.08, abs(fract(a) - 0.5));
  }
  void main() {
    vec2 p = vW.xz, g = p / 24.0, q = abs(fract(g) - 0.5) * 24.0, row = floor(g), side = sign(fract(g) - 0.5);
    vec3 col = uFog * 0.3;
    float rz = 1.0 - smoothstep(2.6, 3.4, q.x), rx = 1.0 - smoothstep(2.6, 3.4, q.y);
    col += uFog * 0.22 * max(rz, rx);
    float lz = beads(p.y, side.x, row.x) * smoothstep(0.75, 0.25, abs(q.x - 1.3)), lx = beads(p.x, side.y, row.y + 50.0) * smoothstep(0.75, 0.25, abs(q.y - 1.3));
    vec3 lamp = (side.x > 0.0 ? vec3(1.0, 0.95, 0.8) : vec3(1.0, 0.2, 0.25)) * lz + (side.y > 0.0 ? vec3(1.0, 0.95, 0.8) : vec3(1.0, 0.2, 0.25)) * lx;
    col = mix(col, uFog, 0.45 + 0.45 * fogAt()) + lamp * (1.0 - fogAt()) * 0.9;
    o = vec4(col, 1.0);
  }`);

  /* ---------- meshes ---------- */
  let M = null;
  function buildMeshes() {
    M = {};
    let g = G3.geo(); g.jit = 0.03;
    // courier robot: nose toward +x, feet at y = 0
    g.paint = 1; g.box(0, 1.02, 0, 0.62, 0.72, 0.78, '#ffffff', 0.9); g.paint = 0;
    g.box(-0.42, 1.06, 0, 0.3, 0.56, 0.6, '#3a3f58');
    g.box(0.02, 1.66, 0, 0.6, 0.5, 0.66, '#e9ecf5', 0.92);
    g.box(0.3, 1.68, 0, 0.1, 0.22, 0.5, '#7df9ff');
    g.cyl(-0.1, 1.9, 0.16, 0.03, 0.42, 4, '#3a3f58'); g.ball(-0.1, 2.36, 0.16, 0.09, '#ff4d6e', 5);
    M.bot = g.build();
    g = G3.geo(); g.box(0, -0.3, 0, 0.24, 0.6, 0.24, '#3a3f58'); g.box(0.06, -0.62, 0, 0.36, 0.16, 0.28, '#e9ecf5'); M.limb = g.build();
    g = G3.geo(); g.disc(0, 0, 0, 1, 12, '#000000'); M.shadow = g.build();
    g = G3.geo(); g.paint = 1; g.disc(0, 0, 0, 1, 18, '#ffffff', 0.72); M.ring = g.build();
    // unit slab: top face at y = 0, one unit square, 0.7 deep; its glowing rim is a second mesh
    g = G3.geo(); g.jit = 0.03; g.box(0, -0.35, 0, 1, 0.7, 1, '#4a4f72', 0.86, 0.86, '#646a94'); M.slab = g.build();
    g = G3.geo(); g.paint = 1;
    for (const s of [1, -1]) { g.box(0, 0, s * 0.5, 1.02, 0.14, 0.05, '#ffffff'); g.box(s * 0.5, 0, 0, 0.05, 0.14, 1.02, '#ffffff'); }
    M.slabRim = g.build();
    g = G3.geo(); g.cyl(0, 0, 0, 0.5, 0.55, 4, '#ffd166', 0); g.cyl(0, 0, 0, 0.5, -0.55, 4, '#ffb347', 0); M.chip = g.build();
    g = G3.geo(); g.jit = 0.05; g.box(0, 0.6, 0, 1.2, 1.2, 1.2, '#8a6a3c'); g.box(0, 0.6, 0, 1.26, 0.2, 1.26, '#5c4526'); g.box(0, 0.6, 0, 0.2, 1.26, 1.26, '#5c4526'); g.box(0, 0.6, 0.62, 0.5, 0.5, 0.04, '#ffd166'); M.crate = g.build();
    g = G3.geo(); g.jit = 0.04;
    g.ball(0, 0, 0, 0.6, '#39405e', 8); g.cyl(0, -0.08, 0, 0.95, 0.16, 8, '#565e86', 0.95); g.box(0.52, 0.05, 0, 0.16, 0.26, 0.5, '#ff4d6e'); g.cyl(0, 0.55, 0, 0.05, 0.4, 4, '#565e86');
    M.drone = g.build();
    g = G3.geo(); g.paint = 1; g.box(0, 0.55, 0, 1, 0.14, 0.14, '#ffffff'); g.box(0, 1.15, 0, 1, 0.14, 0.14, '#ffffff'); M.beam = g.build();
    g = G3.geo(); g.cyl(0, 0, 0, 0.16, 3.6, 5, '#565e86'); g.cyl(0, 0, 0, 0.5, 0.2, 6, '#39405e'); g.paint = 1; g.ball(0, 3.9, 0, 0.36, '#ffffff', 6); g.paint = 0; M.mast = g.build();
    M.world = null; M.glow = null; M.street = null;
  }

  function create() {
    if (G3.ok && !M) buildMeshes();
    const pops = [], banner = new AG.Banner(), parts = new AG.Particles3(360);
    parts.puffs = true;
    const CU = {}, CO = { u: CU }, SKYO = { cloudLow: 0.03, orbSize: 0.0016 }, NOU = {};
    const g = {
      score: 0, over: false, stage: 0, lives: 4, chips: 0, total: 0, t: 0, phase: 'run', phaseT: 0, theme: THEMES[0], seed: Math.floor(rand(1, 99999)), stageT: 0,
      plats: [], route: [], drones: [], zaps: [], pick: [], crates: [], cps: [], goal: null, endZ: -100, farZ: 0, cp: { x: 0, y: 0, z: 0 }, smashed: 0, stars: null,
      p: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, face: -Math.PI / 2, ground: null, jumps: 0, coyote: 0, buffer: 0, spin: 0, spinCool: 0, inv: 0, run: 0, held: false, squash: 0 },
      camX: 0, camY: 0, camZ: 0
    };
    const p = g.p;
    const PT = { x: 0, y: 0, s: 0, vis: false }, eye = [0, 0, 0], tgt = [0, 0, 0];

    /* ---------- the course ---------- */
    function buildStage() {
      const R = AG.u.rng(g.seed + g.stage * 5171), st = g.stage, th = g.theme;
      const plats = g.plats, route = g.route;
      plats.length = 0; route.length = 0; g.drones.length = 0; g.zaps.length = 0; g.pick.length = 0; g.crates.length = 0; g.cps.length = 0;
      let edge = 8, x = 0, y = 0;                    // far edge of the last platform, its centre line and height
      const rr = (a, b) => a + R() * (b - a);
      const roof = (cx, top, w, d) => { const o = { kind: 'roof', x: cx, y: top, z: edge - d / 2, w, d, dx: 0, dy: 0, dz: 0, col: Math.floor(R() * 3) }; plats.push(o); route.push(o); edge -= d; x = cx; y = top; return o; };
      const slab = (kind, cx, top, cz, w, d, o) => { const q = Object.assign({ kind, x: cx, y: top, z: cz, w, d, bx: cx, by: top, bz: cz, ax: 0, ay: 0, az: 0, sp: 1, ph: 0, dx: 0, dy: 0, dz: 0, touch: 0, gone: 0 }, o); plats.push(q); route.push(q); return q; };
      const chip = (cx, cy, cz) => g.pick.push({ x: cx, y: cy, z: cz, got: false, ph: R() * TAU });
      const arc = (z0, z1, cx, y0, y1, n) => { for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; chip(cx, lerp(y0, y1, f) + 1.3 + Math.sin(f * Math.PI) * 1.5, lerp(z0, z1, f)); } };
      const dyPick = (up, down) => { let d = R() < 0.5 ? rr(0.4, up) : -rr(0.4, down); if (y + d > 12) d = -Math.abs(d); if (y + d < -5) d = Math.abs(d); return d; };
      const nx = (spread, half) => clamp(x + rr(-spread, spread), -8 + half, 8 - half);

      roof(0, 0, 11, 16);
      for (let i = -3; i <= 3; i += 2) chip(i * 0.9, 1.2, -2 - Math.abs(i));
      const count = Math.min(22, 9 + st * 2);
      let last = '';
      for (let c = 0; c < count; c++) {
        const dif = st + c / count;
        const opts = ['roof', 'roof', 'steps', 'bridge'];
        if (dif > 1.3) opts.push('mover', 'crumble');
        if (dif > 1.6) opts.push('lift', 'zap');
        if (dif > 2.5) opts.push('mover', 'zap', 'crumble', 'steps');
        let kind = pick(opts); if (kind === last && kind !== 'roof') kind = 'roof';
        if (c === 0) kind = 'roof'; if (c === 1 && st === 1) kind = 'steps';
        last = kind;
        const gap = clamp(rr(2.6, 4.4) + Math.min(1, dif * 0.12), 2.6, 5.3);
        if (kind === 'roof' || kind === 'zap') {
          const z0 = edge, y0 = y, w = kind === 'zap' ? rr(7, 9) : rr(7, 12), d = kind === 'zap' ? rr(18, 24) : rr(12, 20), cx = nx(4, w / 2), top = y + dyPick(1.5, 2.2);
          edge -= gap;
          arc(z0, edge, lerp(x, cx, 0.5), y0, top, 3);
          const o = roof(cx, top, w, d), near = o.z + d / 2;
          if (c % 4 === 3) g.cps.push({ x: cx, y: top, z: near - 2.4, got: false });
          if (kind === 'zap') {
            const n = 2 + (dif > 3 ? 1 : 0);
            for (let k = 0; k < n; k++) g.zaps.push({ x: cx, w, y: top, z: near - 5 - k * (d - 8) / n, per: Math.max(1.5, 2.6 - dif * 0.15), ph: k * 0.9 + R() });
            for (let k = 0; k < 5; k++) chip(cx + rr(-2, 2), top + 1.1, near - 3 - k * (d - 5) / 5);
          } else {
            const feat = R();
            if (feat < 0.4) { for (let k = 0; k < 6; k++) chip(cx + Math.sin(k * 1.1) * (w / 2 - 1.4), top + 1.1, near - 2.5 - k * (d - 4) / 6); }
            else if (feat < 0.75) { const n = 2 + Math.floor(R() * 3); for (let k = 0; k < n; k++) g.crates.push({ x: cx + rr(-w / 2 + 1.2, w / 2 - 1.2), y: top, z: near - rr(3.5, d - 2), broken: false }); }
            else for (let k = 0; k < 4; k++) chip(cx + (k - 1.5) * 1.3, top + 1.1, o.z);
            const nd = Math.min(3, Math.floor((dif - 0.6) * 0.7 + R() * 0.8));
            for (let k = 0; k < nd; k++) g.drones.push({ bx: cx, x: cx, y: top + 0.95, z: near - 4 - (k + R() * 0.6) * (d - 6) / Math.max(1, nd), range: w / 2 - 1, sp: rr(1, 1.6) + dif * 0.08, ph: R() * TAU, dead: false });
          }
        } else if (kind === 'steps') {
          const n = 3 + (R() < 0.5 ? 1 : 0), up = y < 6 && R() < 0.65 ? 1 : -1; let side = R() < 0.5 ? 1 : -1;
          for (let k = 0; k < n; k++) {
            const cx = clamp(x + side * rr(2.4, 3.6), -7, 7), top = y + up * rr(0.7, 1.2), z0 = edge; side = -side;
            edge -= rr(2.2, 3.2);
            const o = roof(cx, top, 4.4, 4.4);
            chip(cx, top + 1.2, o.z); if (k === 0) chip(lerp(x, cx, 0.5), top + 2, (z0 + edge) / 2 + 2);
          }
        } else if (kind === 'bridge') {
          const d = rr(15, 22), cx = nx(3, 1.5), top = y + dyPick(1, 1.2);
          edge -= gap * 0.8;
          const o = roof(cx, top, 2.5, d), near = o.z + d / 2;
          for (let k = 0; k < 7; k++) chip(cx, top + 1.1, near - 1.5 - k * (d - 3) / 7);
          if (dif > 1.8) g.drones.push({ bx: cx, x: cx, y: top + 0.95, z: o.z, range: 3.2, sp: rr(1.1, 1.5), ph: R() * TAU, dead: false });
        } else if (kind === 'mover') {
          const span = rr(11, 14), z0 = edge, mid = edge - span / 2, amp = (span - 4.6) / 2 - 0.9;
          slab('mover', x, y, mid, 4.6, 4.6, { az: amp, sp: rr(0.8, 1.05) + Math.min(0.3, dif * 0.04), ph: R() * TAU });
          arc(z0, z0 - span, x, y, y, 5);
          edge -= span;
          roof(nx(1.5, 4), y, rr(8, 10), rr(10, 14));
        } else if (kind === 'lift') {
          const rise = rr(4.6, 5.8), z0 = edge;
          slab('lift', x, y, edge - 2.4 - 2.3, 4.6, 4.6, { by: y + rise / 2, ay: rise / 2, sp: rr(0.75, 0.95), ph: R() * TAU });
          for (let k = 0; k < 4; k++) chip(x, y + 1.3 + k * rise / 4, z0 - 4.7);
          edge -= 2.4 + 4.6 + 2.2;
          y += rise;
          roof(nx(1.5, 4), y, rr(8, 10), rr(10, 14));
        } else if (kind === 'crumble') {
          const n = 4 + (dif > 3 ? 1 : 0); let side = R() < 0.5 ? 1 : -1;
          for (let k = 0; k < n; k++) {
            const cx = clamp(x + side * rr(0, 1.6), -7, 7); side = -side;
            edge -= 1.7;
            slab('crumble', cx, y, edge - 1.8, 3.6, 3.6, {});
            chip(cx, y + 1.2, edge - 1.8);
            edge -= 3.6; x = cx;
          }
          edge -= 2.6;
          roof(nx(1.5, 4), y, rr(8, 10), rr(10, 14));
        }
      }
      // landing pad
      edge -= 3.2;
      const pad = roof(clamp(x, -4, 4), y + 0.6, 13, 14);
      g.goal = { x: pad.x, y: pad.y, z: pad.z - 1 };
      g.endZ = pad.z; g.farZ = 0;
      g.cp.x = 0; g.cp.y = 0; g.cp.z = 2;

      if (!G3.ok) return;
      const m = G3.geo(), gl = G3.geo(); m.jit = 0.035;
      for (const o of plats) {
        if (o.kind !== 'roof') continue;
        const wall = th.wall[o.col];
        m.box(o.x, o.y - 42, o.z, o.w, 84, o.d, wall, 1, 1, o === pad ? '#5a6090' : th.top);
        // neon lip around the roof and window bands down the faces
        for (const s of [1, -1]) { gl.box(o.x, o.y - 0.08, o.z + s * o.d / 2, o.w + 0.1, 0.2, 0.12, th.rim); gl.box(o.x + s * o.w / 2, o.y - 0.08, o.z, 0.12, 0.2, o.d + 0.1, th.rim); }
        // rooftop plant: vents and a water tank on the bigger roofs, out of the runner's way
        if (o.w > 9 && o.d > 11 && o !== pad) {
          const sx = R() < 0.5 ? 1 : -1, bx = o.x + sx * (o.w / 2 - 0.9), bz = o.z - o.d / 2 + 1 + R() * 2;
          m.box(bx, o.y + 0.45, bz, 1.1, 0.9, 1.5, '#3a4060'); m.box(bx, o.y + 0.95, bz, 1.2, 0.1, 1.6, '#565e86');
        }
        // forward chevrons painted on the larger roofs
        if (o.d > 9 && o.w > 5) for (let k = 0; k < Math.floor(o.d / 6); k++) { const cz = o.z + o.d / 2 - 3 - k * 6; m.tri([o.x - 1.1, o.y + 0.03, cz], [o.x + 1.1, o.y + 0.03, cz], [o.x, o.y + 0.03, cz - 1.3], '#565c8c'); }
      }
      // pad markings
      gl.disc(pad.x, pad.y + 0.04, pad.z - 1, 4.4, 20, C.good, 3.9); gl.box(pad.x, pad.y + 0.04, pad.z - 1, 0.5, 0.02, 4.2, C.good); gl.box(pad.x - 1.4, pad.y + 0.04, pad.z - 1, 0.5, 0.02, 4.2, C.good); gl.box(pad.x + 1.4, pad.y + 0.04, pad.z - 1, 0.5, 0.02, 4.2, C.good); gl.box(pad.x, pad.y + 0.04, pad.z - 1, 3.2, 0.02, 0.5, C.good);
      // zapper posts
      for (const zp of g.zaps) for (const s of [1, -1]) m.cyl(zp.x + s * (zp.w / 2 - 0.2), zp.y, zp.z, 0.2, 1.7, 5, '#565e86');
      // the rest of the city: towers either side, lower near the route so nothing hides it
      for (let k = 0; k < 110; k++) {
        const side = R() < 0.5 ? 1 : -1, ax = 15 + R() * 70, cz = 30 + (edge - 110) * R(), w = 6 + R() * 12, top = ax < 26 ? -34 + R() * 26 : -30 + R() * 52;
        m.box(side * ax, top - 40, cz, w, 80, w, th.wall[k % 3], 1, 1, th.top);
        if (R() < 0.45) { const q = 1 + Math.floor(R() * 4); gl.box(side * ax, top - q * 4, cz + w / 2 + 0.06, w * 0.8, 0.7, 0.05, R() < 0.5 ? th.win : th.rim); gl.box(side * ax - side * (w / 2 + 0.06), top - q * 4 - 4, cz, 0.05, 0.7, w * 0.8, th.rim); }
        if (R() < 0.5) for (const e of [1, -1]) { gl.box(side * ax, top - 0.05, cz + e * w / 2, w + 0.1, 0.18, 0.1, th.rim); gl.box(side * ax + e * w / 2, top - 0.05, cz, 0.1, 0.18, w + 0.1, th.rim); }
        if (R() < 0.4) m.cyl(side * ax, top, cz, 0.15, 5 + R() * 6, 4, '#565e86');
      }
      { const s2 = G3.geo(), z0 = 60, z1 = edge - 190, X = 170, Y = -62; s2.quad([-X, Y, z0], [X, Y, z0], [X, Y, z1], [-X, Y, z1], '#000000'); M.street = s2.build(M.street); }
      Object.assign(CU, { uWin: th.win, uWin2: th.win2, uGlass: th.glass, uLit: th.lit });
      SKYO.top = th.sky[0]; SKYO.mid = th.sky[1]; SKYO.hor = th.sky[2]; SKYO.cloud = th.cloud; SKYO.cloudSh = th.cloudSh; SKYO.cloudAmt = th.cloudAmt; SKYO.stars = th.stars; SKYO.orb = th.orb; SKYO.orbCol = th.moon;
      M.world = m.build(M.world); M.glow = gl.build(M.glow);
    }

    function nextStage() {
      g.stage++;
      g.theme = THEMES[(g.stage - 1) % THEMES.length];
      buildStage();
      p.x = 0; p.y = 0; p.z = 2; p.vx = p.vy = p.vz = 0; p.inv = 1; p.ground = null; p.jumps = 0;
      g.camX = 0; g.camY = 0; g.camZ = 2; g.stageT = 0; g.phase = 'run'; g.phaseT = 0;
      const th = g.theme, r = AG.u.rng(g.stage * 17 + 3);
      g.stars = gfx.layer(W, 560, (c) => { for (let i = 0; i < 150; i++) { c.globalAlpha = 0.25 + r() * 0.6; c.fillStyle = '#fff'; c.fillRect(r() * W, r() * 520, 2 + r() * 2, 2 + r() * 2); } });
      banner.show('STAGE ' + g.stage, th.name + ' \u00b7 reach the landing pad', C.me, 2.4);
    }

    function addScore(n, x, y, z, label, col) { g.score += n; if (x !== undefined) { pops.push({ x, y, z, str: (label ? label + ' ' : '') + '+' + AG.u.fmt(n), color: col || '#fff', t: 0 }); if (pops.length > 24) pops.shift(); } }
    function gainChip(n, x, y, z) {
      g.chips += n; g.total += n; g.score += 50 * n;
      if (g.chips >= 100) { g.chips -= 100; g.lives++; sfx.extra(); banner.show('EXTRA LIFE', '100 chips banked', C.good, 1.6); }
      parts.burst(x, y, z, C.chip, 5, 4, { life: 0.35, size: 0.14, add: true, g: -6 });
    }
    function lose(fell) {
      if (g.phase !== 'run' || p.inv > 0) return;
      g.lives--; g.phase = 'down'; g.phaseT = 0;
      sfx.hurt(); fx.shake(0.5); fx.flash(C.bad, 0.22); AG.input.rumble(1, 0.7, 320);
      if (!fell) { parts.burst(p.x, p.y + 1, p.z, C.me, 16, 8, { colors: [C.me, '#fff', C.visor], life: 0.6, size: 0.2 }); p.vy = 9; p.vx *= -0.5; p.vz = 5; }
      if (g.lives <= 0) banner.show('SIGNAL LOST', 'Stage ' + g.stage, C.bad, 2.2);
    }
    function respawn() {
      p.x = g.cp.x; p.y = g.cp.y + 0.05; p.z = g.cp.z; p.vx = p.vy = p.vz = 0; p.inv = 1.6; p.jumps = 0; p.ground = null; p.spin = 0;
      for (const o of g.plats) if (o.kind === 'crumble') { o.gone = 0; o.touch = 0; o.y = o.by; }
      g.phase = 'run'; g.phaseT = 0;
    }

    /* ---------- update ---------- */
    function update(dt, ctl) {
      g.t += dt; g.phaseT += dt;
      banner.update(dt); parts.update(dt);
      for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; pops[i].y += dt * 1.6; if (pops[i].t > 0.9) pops.splice(i, 1); }

      // moving parts first, remembering how far each travelled this frame
      for (const o of g.plats) {
        if (o.kind === 'roof') continue;
        const px = o.x, py = o.y, pz = o.z;
        if (o.kind === 'crumble') {
          if (o.gone) { o.gone -= dt; if (o.gone <= 0) { o.gone = 0; o.touch = 0; o.y = o.by; } else o.y -= dt * 22; }
          else if (o.touch) { o.touch += dt; if (o.touch > 0.6) { o.gone = 3.5; parts.burst(o.x, o.y, o.z, '#8a90b8', 10, 5, { life: 0.5, size: 0.2 }); if (Math.abs(o.z - p.z) < 30) sfx.land(); } }
        } else {
          const s = Math.sin(g.t * o.sp + o.ph);
          o.x = o.bx + o.ax * s; o.y = o.by + o.ay * s; o.z = o.bz + o.az * s;
        }
        o.dx = o.x - px; o.dy = o.y - py; o.dz = o.z - pz;
      }

      const running = g.phase === 'run';
      p.inv = Math.max(0, p.inv - dt); p.spinCool -= dt; p.spin = Math.max(0, p.spin - dt); p.squash = damp(p.squash, 0, 10, dt);
      if (g.phase === 'down') {
        p.vy -= GRAV * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (g.phaseT > 1.1) { if (g.lives <= 0) { if (g.phaseT > 2.2) g.over = true; } else respawn(); }
      } else if (g.phase === 'clear') {
        p.vx = damp(p.vx, 0, 6, dt); p.vz = damp(p.vz, 0, 6, dt); p.face += dt * 9;
        if (g.phaseT > 2.8) nextStage();
      }
      if (running) {
        g.stageT += dt;
        // run: the stick sets a target velocity
        const onG = !!p.ground, acc = onG ? 70 : 34;
        const tx = ctl.mx * RUN, tz = ctl.my * RUN;
        p.vx += clamp(tx - p.vx, -acc * dt, acc * dt); p.vz += clamp(tz - p.vz, -acc * dt, acc * dt);
        const sp = Math.hypot(p.vx, p.vz);
        if (sp > 1) { let d = Math.atan2(p.vz, p.vx) - p.face; d = Math.atan2(Math.sin(d), Math.cos(d)); p.face += d * (1 - Math.exp(-14 * dt)); p.run += sp * dt * 1.5; }
        // jump: buffered press, a little coyote time, a second jump in the air, and a short hop if released early
        p.buffer = ctl.fireHit ? 0.13 : p.buffer - dt;
        p.coyote = onG ? 0.11 : p.coyote - dt;
        if (p.buffer > 0) {
          if (p.coyote > 0) { p.vy = JUMP + (p.ground ? Math.max(0, p.ground.dy / dt) : 0); p.jumps = 1; p.buffer = 0; p.coyote = 0; p.ground = null; p.squash = -0.25; sfx.jump(); }
          else if (p.jumps < 2) { p.vy = JUMP2; p.jumps = 2; p.buffer = 0; p.squash = -0.2; sfx.jump(); parts.burst(p.x, p.y, p.z, C.visor, 8, 4, { up: 0.1, life: 0.3, size: 0.16, add: true, g: 0 }); }
        }
        if (!ctl.fire && p.vy > 5 && !p.ground) p.vy -= 46 * dt;
        // spin: breaks crates, pops drones, and softens the fall for a moment
        if (ctl.altHit && p.spinCool <= 0) { p.spin = 0.42; p.spinCool = 0.62; sfx.dash(); AG.input.rumble(0.2, 0.5, 110); }
        p.vy -= GRAV * dt;
        if (p.spin > 0 && p.vy < -3) p.vy = damp(p.vy, -3, 12, dt);
        const prevY = p.y;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.ground && !p.ground.gone) { p.x += p.ground.dx; p.z += p.ground.dz; }
        p.x = clamp(p.x, -14, 14); if (p.z > 7.4) p.z = 7.4;

        // buildings are walls from the side and floors from above; slabs are floors only
        let ground = null, gy = -1e9;
        for (const o of g.plats) {
          if (o.gone || Math.abs(o.z - p.z) > o.d / 2 + 2) continue;
          const hx = o.w / 2, hz = o.d / 2, ix = Math.abs(p.x - o.x), iz = Math.abs(p.z - o.z);
          if (o.kind === 'roof' && ix < hx + PR && iz < hz + PR && p.y < o.y - 0.45) {
            const penX = hx + PR - ix, penZ = hz + PR - iz;
            if (penX < penZ) { p.x += Math.sign(p.x - o.x || 1) * penX; p.vx = 0; } else { p.z += Math.sign(p.z - o.z || 1) * penZ; p.vz = 0; }
            continue;
          }
          if (ix < hx + 0.22 && iz < hz + 0.22 && o.y > gy && ((p.vy <= o.dy / dt + 0.01 && prevY >= o.y - o.dy - 0.45 && p.y <= o.y + 0.02) || (p.ground === o && p.vy <= 0.01 && Math.abs(p.y - o.y) < 0.4))) { gy = o.y; ground = o; }
        }
        if (ground) {
          if (!p.ground && p.vy < -9) { sfx.land(); p.squash = 0.3; parts.burst(p.x, gy, p.z, '#b8bce0', 6, 3, { up: 0.3, life: 0.3, size: 0.16 }); AG.input.rumble(0.25, 0.2, 70); }
          p.y = gy; p.vy = 0; p.jumps = 0;
          if (ground.kind === 'crumble' && !ground.touch) { ground.touch = 0.001; sfx.tick(260); AG.input.rumble(0.2, 0.4, 120); }
        }
        p.ground = ground;

        // progress score, checkpoints and the pad
        if (-p.z > g.farZ) { g.score += (-p.z - g.farZ) * 10; g.farZ = -p.z; }
        for (const cpt of g.cps) if (!cpt.got && p.z < cpt.z && p.ground && Math.abs(p.y - cpt.y) < 0.5) {
          cpt.got = true; g.cp.x = cpt.x; g.cp.y = cpt.y; g.cp.z = cpt.z - 0.5;
          addScore(500, cpt.x, cpt.y + 3, cpt.z, 'CHECKPOINT', C.good); sfx.power(); AG.input.rumble(0.3, 0.5, 160);
        }
        if (p.ground && Math.hypot(p.x - g.goal.x, p.z - g.goal.z) < 4.2 && Math.abs(p.y - g.goal.y) < 0.3) {
          g.phase = 'clear'; g.phaseT = 0;
          const bonus = 2500 * g.stage + Math.max(0, Math.round(150 + g.stage * 25 - g.stageT)) * 40;
          g.score += bonus; sfx.clear(); fx.flash(C.good, 0.25); AG.input.rumble(0.6, 0.8, 420);
          banner.show('DELIVERED', 'Stage ' + g.stage + ' clear \u00b7 bonus +' + AG.u.fmt(bonus), C.good, 2.6);
          parts.burst(p.x, p.y + 1, p.z, C.good, 30, 9, { colors: [C.good, C.chip, '#fff'], life: 0.9, size: 0.2, add: true });
        }
        // off the skyline
        let floor = -30;
        for (const o of g.route) if (Math.abs(o.z - p.z) < o.d / 2 + 14) floor = Math.max(floor, (o.by === undefined ? o.y : Math.min(o.y, o.by - (o.ay || 0))) - 13);
        if (p.y < floor) { lose(true); p.vx = p.vz = 0; }
      }

      /* ---- chips, crates, drones, zappers ---- */
      const cy = p.y + 0.9, spinning = p.spin > 0.05;
      for (const k of g.pick) {
        if (k.got || Math.abs(k.z - p.z) > 3) continue;
        if (running && Math.hypot(k.x - p.x, k.y - cy, k.z - p.z) < 1.25) { k.got = true; gainChip(1, k.x, k.y, k.z); sfx.coin(g.total % 10); }
      }
      for (const k of g.crates) {
        if (k.broken || Math.abs(k.z - p.z) > 4 || !running) continue;
        const d = Math.hypot(k.x - p.x, k.z - p.z), stomp = d < 1.05 && p.vy < -1 && p.y > k.y + 0.5 && p.y < k.y + 1.5;
        if ((spinning && d < 1.9 && Math.abs(p.y - k.y) < 1.6) || stomp) {
          k.broken = true; g.smashed++;
          parts.burst(k.x, k.y + 0.6, k.z, '#8a6a3c', 14, 7, { colors: ['#8a6a3c', '#5c4526', '#ffd166'], life: 0.6, size: 0.24 });
          gainChip(5, k.x, k.y + 1, k.z); addScore(100, k.x, k.y + 1.6, k.z, '', C.chip); sfx.stomp(); AG.input.rumble(0.4, 0.4, 110); fx.shake(0.1);
          if (stomp) { p.vy = 10.5; p.jumps = 1; }
        } else if (d < 0.6 + PR && p.y < k.y + 0.9 && d > 0.01) { const push = 0.6 + PR - d; p.x += (p.x - k.x) / d * push; p.z += (p.z - k.z) / d * push; }
      }
      for (const dr of g.drones) {
        if (dr.dead) continue;
        dr.x = dr.bx + Math.sin(g.t * dr.sp + dr.ph) * dr.range;
        if (!running || Math.abs(dr.z - p.z) > 3) continue;
        const d = Math.hypot(dr.x - p.x, dr.z - p.z);
        if (d > 1.25 || p.y > dr.y + 0.9 || p.y + TALL < dr.y - 0.6) continue;
        const stomp = p.vy < -1 && p.y > dr.y - 0.05;
        if (spinning || stomp) {
          dr.dead = true; g.smashed++;
          parts.burst(dr.x, dr.y, dr.z, C.bad, 16, 8, { colors: [C.bad, '#ffd166', '#fff'], life: 0.5, size: 0.2, add: true });
          addScore(200, dr.x, dr.y + 1, dr.z, '', C.bad); sfx.boom(); fx.shake(0.2); fx.hitstop(0.04); AG.input.rumble(0.5, 0.5, 140);
          if (stomp) { p.vy = 11; p.jumps = 1; }
        } else lose(false);
      }
      for (const zp of g.zaps) {
        zp.on = ((g.t + zp.ph) % zp.per) < zp.per * 0.5;
        if (running && zp.on && Math.abs(zp.z - p.z) < 0.5 && Math.abs(p.x - zp.x) < zp.w / 2 && p.y < zp.y + 1.35 && p.y + TALL > zp.y + 0.4) lose(false);
      }

      g.camX = damp(g.camX, p.x * 0.55, 6, dt);
      g.camZ = damp(g.camZ, p.z, 12, dt);
      if (g.phase !== 'down') g.camY = damp(g.camY, p.ground ? p.y : Math.min(p.y, g.camY + 3), p.ground ? 5 : 2.2, dt);
    }

    /* ---------- drawing ---------- */
    const EM = { emis: 1 }, SH = { alpha: 0.4, emis: 1 }, RIM = { tint: '#fff', emis: 1 }, BODY = { tint: C.me, emis: 0 }, ADD = { tint: '#fff', emis: 1, add: true, alpha: 0.8 }, CP = { tint: '#fff', emis: 0.8 };
    function draw(c) {
      const th = g.theme;
      if (!G3.ok) { G3.unavailable(c); return; }
      eye[0] = g.camX; eye[1] = g.camY + 7.6; eye[2] = g.camZ + 12.5; tgt[0] = g.camX; tgt[1] = g.camY + 1.1; tgt[2] = g.camZ - 7;
      const okGl = G3.begin({ eye, target: tgt, fov: 52, near: 0.5, far: 420, sun: th.sun, sunCol: th.sunCol, amb: th.amb, sky: th.skyl, fog: th.fog, fogNear: 45, fogFar: 150, time: g.t });
      c.fillStyle = th.fog; c.fillRect(0, 0, W, H);
      if (!okGl) return;
      if (!G3.sky(SKYO)) {
        // a plain painted sky, lined up with the horizon
        G3.project(eye[0], eye[1], eye[2] - 3000, PT);
        const hy = clamp(PT.vis ? PT.y : 200, 60, H - 300), sky = c.createLinearGradient(0, 0, 0, hy + 160);
        sky.addColorStop(0, th.sky[0]); sky.addColorStop(0.55, th.sky[1]); sky.addColorStop(1, th.sky[2]);
        c.fillStyle = sky; c.fillRect(0, 0, W, hy + 160);
        c.drawImage(g.stars, 0, hy - 560);
        gfx.glow(c, W * 0.72 - g.camX * 6, hy - 150, 200, th.moon, 0.5);
        c.fillStyle = th.moon; c.beginPath(); c.arc(W * 0.72 - g.camX * 6, hy - 150, 58, 0, TAU); c.fill();
      }
      if (!G3.drawWith(CITY, M.world, null, CO)) G3.draw(M.world, null);
      G3.drawWith(STREET, M.street, null, NOU);
      G3.draw(M.glow, null, EM);
      const near = p.z + 16, far = p.z - 130;
      RIM.tint = th.rim;
      for (const o of g.plats) {
        if (o.kind === 'roof' || o.z > near || o.z < far || (o.gone && o.y < o.by - 40)) continue;
        const shake = o.kind === 'crumble' && o.touch && !o.gone ? Math.sin(g.t * 60) * 0.06 : 0;
        G3.draw(M.slab, G3.at(o.x + shake, o.y, o.z, 0, 0, 0, o.w, 1, o.d));
        RIM.tint = o.kind === 'crumble' ? (o.touch ? C.bad : '#ffb347') : o.kind === 'lift' ? C.good : th.rim;
        G3.draw(M.slabRim, G3.at(o.x + shake, o.y - 0.05, o.z, 0, 0, 0, o.w, 1, o.d), RIM);
      }
      for (const k of g.crates) if (!k.broken && k.z < near && k.z > far) G3.draw(M.crate, G3.at(k.x, k.y, k.z, 0.3));
      for (const k of g.pick) if (!k.got && k.z < near && k.z > far) G3.draw(M.chip, G3.at(k.x, k.y + Math.sin(g.t * 3 + k.ph) * 0.12, k.z, g.t * 3 + k.ph, 0, 0, 0.62), EM);
      for (const dr of g.drones) if (!dr.dead && dr.z < near && dr.z > far) {
        G3.draw(M.drone, G3.at(dr.x, dr.y + Math.sin(g.t * 4 + dr.ph) * 0.1, dr.z, Math.cos(g.t * dr.sp + dr.ph) > 0 ? 0 : Math.PI, 0, Math.sin(g.t * 6) * 0.08, 1.15));
        if (!G3.blob(G3.at(dr.x, dr.y - 0.9, dr.z, 0, 0, 0, 1.0), 0.5)) G3.draw(M.shadow, G3.at(dr.x, dr.y - 0.9, dr.z, 0, 0, 0, 0.7), SH);
      }
      for (const zp of g.zaps) if (zp.on && zp.z < near && zp.z > far) { ADD.tint = Math.sin(g.t * 50) > 0 ? '#ffffff' : C.visor; G3.draw(M.beam, G3.at(zp.x, zp.y, zp.z, 0, 0, 0, zp.w - 0.4, 1, 1), ADD); }
      for (const cpt of g.cps) if (cpt.z < near && cpt.z > far) { CP.tint = cpt.got ? C.good : '#ff9f1c'; G3.draw(M.mast, G3.at(cpt.x - 3.2, cpt.y, cpt.z), CP); G3.draw(M.mast, G3.at(cpt.x + 3.2, cpt.y, cpt.z), CP); }
      ADD.tint = C.good; ADD.alpha = 0.5 + Math.sin(g.t * 4) * 0.25;
      G3.draw(M.ring, G3.at(g.goal.x, g.goal.y + 1.5 + Math.sin(g.t * 2) * 0.3, g.goal.z, g.t, 0, 0, 3.2), ADD);
      ADD.alpha = 0.8;

      // the robot, with its shadow dropped straight down so jumps can be judged
      if (g.phase !== 'down' || g.phaseT < 1.1) {
        let sy = -1e9;
        for (const o of g.plats) if (!o.gone && Math.abs(p.x - o.x) < o.w / 2 + 0.2 && Math.abs(p.z - o.z) < o.d / 2 + 0.2 && o.y <= p.y + 0.3 && o.y > sy) sy = o.y;
        if (sy > -1e8) { const k = clamp(1 - (p.y - sy) / 9, 0.35, 1); if (!G3.blob(G3.at(p.x, sy + 0.06, p.z, 0, 0, 0, (0.75 * k + 0.2) * 1.45), 0.62 * k)) { SH.alpha = 0.45 * k; G3.draw(M.shadow, G3.at(p.x, sy + 0.06, p.z, 0, 0, 0, 0.75 * k + 0.2), SH); SH.alpha = 0.4; } }
        if (p.inv <= 0 || Math.sin(g.t * 34) > -0.2) {
          const face = p.spin > 0 ? p.face + (0.42 - p.spin) * 30 : p.face, sq = 1 - p.squash + clamp(p.vy * 0.008, -0.08, 0.12), k = 1.05;
          const moving = Math.hypot(p.vx, p.vz) > 1 && p.ground, sw = moving ? Math.sin(p.run * 2.2) : p.ground ? 0 : 0.5;
          const bobY = p.y + (moving ? Math.abs(Math.cos(p.run * 2.2)) * 0.1 : 0);
          BODY.emis = 0;
          G3.draw(M.bot, G3.at(p.x, bobY, p.z, face, moving ? -0.12 : 0, 0, k, k * sq, k), BODY);
          const rx = -Math.sin(face), rz = Math.cos(face);
          for (const s of [1, -1]) {
            G3.draw(M.limb, G3.at(p.x + rx * s * 0.22 * k, bobY + 0.72 * k, p.z + rz * s * 0.22 * k, face, sw * s * 0.95, 0, k));
            G3.draw(M.limb, G3.at(p.x + rx * s * 0.5 * k, bobY + 1.32 * k, p.z + rz * s * 0.5 * k, face, -sw * s * 0.8 + (p.ground ? 0 : 2.4), 0, k * 0.8));
          }
          if (p.spin > 0) { ADD.tint = C.visor; ADD.alpha = p.spin / 0.42; G3.draw(M.ring, G3.at(p.x, p.y + 0.9, p.z, g.t * 20, 0, 0, 1.9), ADD); ADD.alpha = 0.8; }
        }
      }
      G3.blit(c);
      parts.draw(c);
      if (th.rain) {
        // rain on the wind, and the odd flicker of far lightning
        c.strokeStyle = 'rgba(200,215,255,0.22)'; c.lineWidth = 2; c.beginPath();
        for (let k = 0; k < 70; k++) { const rx = ((k * 277.3 + g.t * (900 + (k % 5) * 90)) % (W + 300)) - 150, ry = ((k * 173.7 + g.t * (1900 + (k % 7) * 130)) % (H + 200)) - 100; c.moveTo(rx, ry); c.lineTo(rx - 14, ry + 46); }
        c.stroke();
        const lt = (g.t * 0.37) % 1, fl = (g.t * 0.37 | 0) % 4 === 1 && lt < 0.06 ? 1 - lt / 0.06 : 0;
        if (fl > 0) { c.fillStyle = 'rgba(190,205,255,' + (fl * 0.16).toFixed(3) + ')'; c.fillRect(0, 0, W, H); }
      }
      for (const q of pops) {
        G3.project(q.x, q.y, q.z, PT); if (!PT.vis) continue;
        c.globalAlpha = clamp((0.9 - q.t) * 3, 0, 1);
        gfx.text(c, q.str, PT.x, PT.y, 34, q.color, 'center', 'ui', 700);
      }
      c.globalAlpha = 1;
      if (AG.demo) return;

      const band = c.createLinearGradient(0, 0, 0, 170); band.addColorStop(0, 'rgba(5,3,15,0.6)'); band.addColorStop(1, 'rgba(5,3,15,0)');
      c.fillStyle = band; c.fillRect(0, 0, W, 170);
      AG.hud(c, {
        score: g.score, best: AG.scores.get('skyline'), lives: g.lives, label: 'STAGE ' + g.stage, sub: th.name.toUpperCase(), accent: C.me,
        lifeIcon: (k) => { k.fillStyle = C.me; k.fillRect(-12, -6, 24, 20); k.fillStyle = '#e9ecf5'; k.fillRect(-11, -20, 22, 13); k.fillStyle = C.visor; k.fillRect(-7, -16, 14, 5); }
      });
      // chips toward the next extra life
      c.fillStyle = 'rgba(5,3,15,0.6)'; c.fillRect(40, H - 112, 420, 80);
      c.save(); c.translate(84, H - 72); c.rotate(Math.PI / 4); c.fillStyle = C.chip; c.fillRect(-15, -15, 30, 30); c.restore();
      gfx.text(c, String(g.chips), 124, H - 70, 50, '#fff', 'left', 'display');
      gfx.text(c, '/ 100', 250, H - 64, 28, C.chip, 'left', 'ui', 700);
      c.globalAlpha = 0.3; c.fillStyle = '#fff'; c.fillRect(340, H - 80, 100, 14); c.globalAlpha = 1; c.fillStyle = C.chip; c.fillRect(340, H - 80, g.chips, 14);
      // how far along the course
      const bw = 620, bx = W / 2 - bw / 2, by = H - 62, prog = clamp(-p.z / -g.endZ, 0, 1);
      c.fillStyle = 'rgba(5,3,15,0.6)'; c.fillRect(bx - 20, by - 26, bw + 40, 52);
      c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(bx, by - 4, bw, 8);
      c.fillStyle = C.me; c.fillRect(bx, by - 4, bw * prog, 8);
      for (const cpt of g.cps) { c.fillStyle = cpt.got ? C.good : '#ff9f1c'; c.fillRect(bx + bw * clamp(cpt.z / g.endZ, 0, 1) - 3, by - 14, 6, 28); }
      c.fillStyle = C.good; c.fillRect(bx + bw - 5, by - 16, 10, 32);
      c.fillStyle = '#fff'; c.beginPath(); c.arc(bx + bw * prog, by, 11, 0, TAU); c.fill();
      banner.draw(c);
    }

    /* ---------- attract-mode runner ---------- */
    const bot = { idx: 0, wait: 0 };
    function ai(ctl, dt) {
      if (g.phase !== 'run') { bot.idx = -1; return; }
      const route = g.route;
      if (p.ground) { const k = route.indexOf(p.ground); if (k >= 0) bot.idx = k; }
      // after a respawn, wait to touch down before choosing where to go
      if (bot.idx < 0 || bot.idx >= route.length) return;
      const cur = route[bot.idx], next = route[Math.min(route.length - 1, bot.idx + 1)];
      for (const dr of g.drones) if (!dr.dead && Math.abs(dr.z - p.z) < 2.4 && Math.abs(dr.x - p.x) < 2.6 && Math.abs(dr.y - p.y) < 2.2) ctl.altHit = true;
      for (const k of g.crates) if (!k.broken && Math.hypot(k.x - p.x, k.z - p.z) < 1.7 && Math.abs(k.y - p.y) < 1) ctl.altHit = true;
      if (cur === next) { ctl.mx = clamp((g.goal.x - p.x) * 0.6, -1, 1); ctl.my = clamp((g.goal.z - p.z) * 0.6, -1, 1); return; }
      const ex = clamp(p.x, next.x - next.w / 2 + 0.9, next.x + next.w / 2 - 0.9);
      const over = (o, m) => Math.abs(p.x - o.x) < o.w / 2 - m && Math.abs(p.z - o.z) < o.d / 2 - m;
      if (p.ground) {
        const farEdge = cur.z - cur.d / 2, gapZ = farEdge - (next.z + next.d / 2), rise = next.y - cur.y;
        let tx = clamp(ex, cur.x - cur.w / 2 + 0.6, cur.x + cur.w / 2 - 0.6);
        // pick up chips and crates on wide roofs on the way
        if (cur.w > 6) { let bd = 9; for (const k of g.pick) if (!k.got && k.z < p.z - 0.5 && k.z > farEdge && Math.abs(k.y - p.y - 1) < 1 && p.z - k.z < bd) { bd = p.z - k.z; tx = k.x; } }
        let go = -1;
        for (const zp of g.zaps) if (zp.z < p.z - 0.5 && zp.z > p.z - 2.8 && Math.abs(zp.y - p.y) < 1 && (zp.on || ((g.t + zp.ph) % zp.per) > zp.per - 0.35)) go = 0;
        for (const dr of g.drones) if (!dr.dead && dr.z < p.z - 2 && dr.z > p.z - 4 && Math.abs(dr.y - p.y) < 2 && p.spinCool > 0.2) go = 0;
        const dEdge = p.z - farEdge;
        let ready = true;
        if (next.kind === 'mover' || next.kind === 'lift') ready = gapZ < 3.6 && gapZ > -1 && rise < 1.5 && rise > -3.5 && (next.kind !== 'mover' || next.dz >= 0 || gapZ < 2.2);
        if (next.kind === 'crumble' && next.gone) ready = false;
        if (cur.kind === 'lift' && rise > 1.6) { ready = false; }
        if (cur.kind === 'mover' && gapZ > 3.4) ready = false;
        if (!ready) {
          // hold a little back from the edge until the ride comes round
          const hold = cur.kind === 'roof' ? farEdge + 1.6 : cur.z;
          ctl.my = clamp((hold - p.z) * 1.2, -1, 1); ctl.mx = clamp(((cur.kind === 'roof' ? tx : cur.x) - p.x) * 1.2, -1, 1);
          return;
        }
        ctl.mx = clamp((tx - p.x) * 1.4, -1, 1); ctl.my = go;
        const needJump = gapZ > 0.35 || rise > 0.4;
        if (needJump && dEdge < (rise > 0.4 && gapZ < 0.35 ? 2.2 : 0.75) && Math.abs(p.x - ex) < 1.6) { ctl.fireHit = true; ctl.fire = true; }
      } else {
        // in the air: carry toward the next platform, hold for height, double jump if it is coming up short
        const target = over(next, -0.2) ? next : (p.z > next.z + next.d / 2 ? next : cur);
        ctl.mx = clamp((clamp(p.x, target.x - target.w / 2 + 0.8, target.x + target.w / 2 - 0.8) - p.x) * 1.5 + (ex - p.x) * 0.6, -1, 1);
        const inside = over(next, 0.3);
        ctl.my = inside ? clamp((next.z - p.z) * 0.5 - p.vz * 0.08, -1, 1) : -1;
        ctl.fire = p.vy > 0 && !inside;
        if (p.vy < -3 && p.jumps < 2 && !over(next, -0.1) && p.y < next.y + 1.4 && p.z > next.z - next.d / 2) { ctl.fireHit = true; ctl.fire = true; }
        if (p.vy < -3 && p.jumps < 2 && p.y < next.y - 0.2 && over(next, -0.3)) { ctl.fireHit = true; ctl.fire = true; }
      }
    }

    nextStage();
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => 'Stage ' + g.stage + ' \u00b7 ' + g.total + ' chips \u00b7 ' + g.smashed + ' smashed'
    };
  }

  AG.games.push({
    id: 'skyline', title: 'Skyline Dash', music: 'skyline', volume: 3, bloom: 0.3,
    genre: '3D rooftop platformer',
    tagline: 'A courier robot with a parcel to land and a city in the way. Sprint the rooftops, double-jump the gaps, ride the lifts and spin through anything that hums.',
    accent: '#ffb347', accent2: '#7df9ff',
    controls: [['Run', 'stick'], ['Jump / double jump', 'A'], ['Spin', 'B']],
    tips: 'Watch the round shadow under the robot to judge a landing. A spin in mid-air slows the fall.',
    create
  });
})();
