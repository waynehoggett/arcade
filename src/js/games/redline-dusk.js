'use strict';
/* Redline Dusk: a road trip told in fourteen stages. The road is a strip of segments projected toward the horizon;
   everything beside it (trees, rocks, buildings, traffic, the player's own car) is a small flat-shaded model
   rendered once to an offscreen canvas and then drawn as a sprite. Five regions run from a coast at sunset
   through forest, a rain-soaked city and a moonlit desert to a mountain pass at dawn. */
(function () {
  const { clamp, rand, pick, chance, TAU, lerp, damp, rng, fmt, smooth } = AG.u;
  const W = AG.W, H = AG.H, HW = W / 2, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;
  const ID = 'dusk';

  /* ---------- the road's measurements ----------
     One world unit is the same number of pixels across and up the screen. The road is 2 * ROAD wide,
     a segment is SEG long, the eye sits CAM_H above the tarmac and the player's car PLAYER_Z ahead of it. */
  const SEG = 200, ROAD = 2000, CAM_H = 560, DEPTH = 0.84, DRAW = 190, HOR = 492, NEARZ = 70;
  const PLAYER_Z = 1040, MAXV = SEG * 60, CARW = 0.27, LANES = [-0.64, 0, 0.64];
  const WALLX = 1.2, KERB = 0.08, HILL = 56;
  const STEER = 2.3, CENTRIFUGAL = 0.2;

  /* ---------- colour: [r, g, b] in 0..255 ---------- */
  const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const css = c => 'rgb(' + clamp(c[0] | 0, 0, 255) + ',' + clamp(c[1] | 0, 0, 255) + ',' + clamp(c[2] | 0, 0, 255) + ')';
  const rgba = (c, a) => 'rgba(' + clamp(c[0] | 0, 0, 255) + ',' + clamp(c[1] | 0, 0, 255) + ',' + clamp(c[2] | 0, 0, 255) + ',' + a + ')';
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const canvas = (w, h) => { const cv = document.createElement('canvas'); cv.width = Math.max(2, Math.ceil(w)); cv.height = Math.max(2, Math.ceil(h)); return cv; };

  /* ---------- a very small model renderer ----------
     A model is a list of flat faces. sprite() turns it, lights each face once and paints them back to front
     into a canvas. It runs when a stage loads, never during play. */
  const mk = () => ({ f: [], glow: [] });
  function F(m, pts, col, o) { const f = { p: pts, c: col, e: 0, b: 0, two: false, gl: false, g: undefined }; if (o) { f.e = o.e || 0; f.b = o.b || 0; f.two = !!o.two; f.gl = !!o.gl; f.g = o.g; } m.f.push(f); return f; }
  /* wind a face so its normal points away from (cx, cy, cz) */
  function orient(pts, cx, cy, cz) {
    let nx = 0, ny = 0, nz = 0, mx = 0, my = 0, mz = 0; const n = pts.length;
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); mx += a[0]; my += a[1]; mz += a[2]; }
    if (nx * (mx / n - cx) + ny * (my / n - cy) + nz * (mz / n - cz) < 0) pts.reverse();
    return pts;
  }
  /* a box standing on (x, y, z): w across, h tall, d deep. o.tx / o.tz scale the top, o.sx / o.sz slide it */
  function box(m, x, y, z, w, h, d, col, o) {
    o = o || {};
    const tx = (o.tx === undefined ? 1 : o.tx) * w / 2, tz = (o.tz === undefined ? 1 : o.tz) * d / 2, sx = o.sx || 0, sz = o.sz || 0, bx = w / 2, bz = d / 2, y2 = y + h;
    const A = [x - bx, y, z - bz], B = [x + bx, y, z - bz], C = [x + bx, y, z + bz], D = [x - bx, y, z + bz];
    const E = [x + sx - tx, y2, z + sz - tz], G = [x + sx + tx, y2, z + sz - tz], I = [x + sx + tx, y2, z + sz + tz], J = [x + sx - tx, y2, z + sz + tz];
    const cx = x + sx / 2, cy = y + h / 2, cz = z + sz / 2;
    const add = (p, c) => F(m, orient(p, cx, cy, cz), c || col, o);
    add([A, B, G, E], o.front); add([B, C, I, G], o.right); add([C, D, J, I], o.back); add([D, A, E, J], o.left);
    if (tx > 0.001 && tz > 0.001) add([E, G, I, J], o.top);
    if (o.bottom) add([A, B, C, D], o.bottom === true ? col : o.bottom);
  }
  /* a tapered tube from a to b; rb = 0 makes a cone */
  function tube(m, a, b, ra, rb, n, col, o) {
    o = o || {};
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    let ux = 1, uy = 0, uz = 0; if (Math.abs(dx) > 0.8) { ux = 0; uy = 1; }
    let vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux; const vl = Math.hypot(vx, vy, vz) || 1; vx /= vl; vy /= vl; vz /= vl;
    ux = vy * dz - vz * dy; uy = vz * dx - vx * dz; uz = vx * dy - vy * dx;
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, cz = (a[2] + b[2]) / 2, ph = o.rot || 0, ra2 = [], rb2 = [];
    for (let i = 0; i < n; i++) {
      const t = ph + i / n * TAU, cs = Math.cos(t), sn = Math.sin(t), px = ux * cs + vx * sn, py = uy * cs + vy * sn, pz = uz * cs + vz * sn;
      ra2.push([a[0] + px * ra, a[1] + py * ra, a[2] + pz * ra]); rb2.push([b[0] + px * rb, b[1] + py * rb, b[2] + pz * rb]);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (rb < 0.001) F(m, orient([ra2[i], ra2[j], b.slice()], cx, cy, cz), col, o);
      else F(m, orient([ra2[i], ra2[j], rb2[j], rb2[i]], cx, cy, cz), col, o);
    }
    if (o.capA !== false && ra > 0.001) F(m, orient(ra2.slice(), cx, cy, cz), Array.isArray(o.capA) ? o.capA : col, o);
    if (o.capB !== false && rb > 0.001) F(m, orient(rb2.slice(), cx, cy, cz), Array.isArray(o.capB) ? o.capB : col, o);
  }
  /* a lumpy ball: a subdivided icosahedron with every corner pushed in or out a little */
  const ICO = (function () {
    const t = (1 + Math.sqrt(5)) / 2, v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const norm = p => { const l = Math.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l]; };
    const l0 = { v: v.map(norm), f };
    const v1 = l0.v.slice(), f1 = [], mid = {};
    const m = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (mid[k] === undefined) { mid[k] = v1.length; v1.push(norm([(v1[a][0] + v1[b][0]) / 2, (v1[a][1] + v1[b][1]) / 2, (v1[a][2] + v1[b][2]) / 2])); } return mid[k]; };
    for (const q of f) { const a = m(q[0], q[1]), b = m(q[1], q[2]), c = m(q[2], q[0]); f1.push([q[0], a, c], [q[1], b, a], [q[2], c, b], [a, b, c]); }
    return [l0, { v: v1, f: f1 }];
  })();
  function blob(m, x, y, z, rx, ry, rz, col, r, jit, o) {
    o = o || {};
    const ic = ICO[o.lvl === 0 ? 0 : 1], vs = ic.v.map(p => { const k = 1 + (r() - 0.5) * (jit || 0); return [x + p[0] * rx * k, y + p[1] * ry * k, z + p[2] * rz * k]; });
    const cj = o.cj === undefined ? 0.16 : o.cj;
    for (const q of ic.f) {
      const k = 1 - cj / 2 + r() * cj;
      const pts = orient([vs[q[0]], vs[q[1]], vs[q[2]]], x, y, z);
      if (o.floor !== undefined && pts[0][1] < o.floor && pts[1][1] < o.floor && pts[2][1] < o.floor) continue;
      let c0 = col;
      if (o.top) {   // faces that look upward take the top colour: snow, moss, sunlit leaves
        const a = pts[0], b = pts[1], d = pts[2], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const nl = Math.hypot(nx, ny, nz) || 1;
        if ((nx * (a[0] - x) + ny * (a[1] - y) + nz * (a[2] - z) < 0 ? -ny : ny) / nl > (o.topK || 0.45)) c0 = o.top;
      }
      F(m, pts, mul(c0, k), o);
    }
  }
  /* a flat two-sided shape (grass blades, fan blades, flags) */
  const leaf = (m, pts, col, o) => F(m, pts, col, Object.assign({ two: true }, o || {}));
  /* a quad pulled in from the edges of another: windows, lamps and plates sit on their host face */
  function inset(q, kx, ky, lift) {
    const L = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const a = L(L(q[0], q[1], kx), L(q[3], q[2], kx), ky), b = L(L(q[0], q[1], 1 - kx), L(q[3], q[2], 1 - kx), ky);
    const c = L(L(q[0], q[1], 1 - kx), L(q[3], q[2], 1 - kx), 1 - ky), d = L(L(q[0], q[1], kx), L(q[3], q[2], kx), 1 - ky);
    return [a, b, c, d];
  }
  /* a side profile pulled across the model's width: prof = [[z, y, halfWidth, colour?], ...] going round the outline */
  function extrude(m, prof, col, o) {
    o = o || {};
    let cy = 0, cz = 0; for (const p of prof) { cy += p[1]; cz += p[0]; } cy /= prof.length; cz /= prof.length;
    const n = prof.length, out = [];
    for (let i = 0; i < n; i++) {
      const a = prof[i], b = prof[(i + 1) % n];
      const q = orient([[-a[2], a[1], a[0]], [a[2], a[1], a[0]], [b[2], b[1], b[0]], [-b[2], b[1], b[0]]], 0, cy, cz);
      out.push(F(m, q, a[3] || col, o));
    }
    const sideCol = o.side || col;
    F(m, orient(prof.map(p => [-p[2], p[1], p[0]]), 0, cy, cz), sideCol, o);
    F(m, orient(prof.map(p => [p[2], p[1], p[0]]), 0, cy, cz), sideCol, o);
    return out;
  }

  /* Paint a model. o: s (pixels per unit), yaw, pitch, L (light), persp (eye distance, 0 = none), maxW / maxH,
     pad, post(ctx, project, s) for lettering. Returns { img, ww, wh, ax, ay }: world size and where the model's
     origin sits in the picture, so the road code can stand it on the ground. */
  function sprite(m, o) {
    const yaw = o.yaw || 0, pitch = o.pitch || 0, cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), D = o.persp || 0, L = o.L;
    const tf = v => {
      const x = v[0] * cyw + v[2] * syw, z = -v[0] * syw + v[2] * cyw, y = v[1] * cp + z * sp, z2 = -v[1] * sp + z * cp, k = D ? D / Math.max(D * 0.2, D + z2) : 1;
      return [x * k, y * k, z2, x, y];
    };
    const list = [];
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const f of m.f) {
      const n = f.p.length, P = new Array(n);
      let az = 0, nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < n; i++) { P[i] = tf(f.p[i]); az += P[i][2]; }
      for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; nx += (a[4] - b[4]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[3] + b[3]); nz += (a[3] - b[3]) * (a[4] + b[4]); }
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      // with perspective a face is seen when it faces the eye, not merely the picture plane
      let facing = nz;
      if (D) { const a = P[0]; facing = (nx * a[3] + ny * a[4] + nz * (a[2] + D)) / (Math.hypot(a[3], a[4], a[2] + D) || 1); }
      if (facing > 0.01) { if (!f.two) continue; nx = -nx; ny = -ny; nz = -nz; }
      for (let i = 0; i < n; i++) { const a = P[i]; if (a[0] < x0) x0 = a[0]; if (a[0] > x1) x1 = a[0]; if (a[1] < y0) y0 = a[1]; if (a[1] > y1) y1 = a[1]; }
      list.push({ f, P, z: az / n - f.b, nx, ny, nz });
    }
    for (const q of m.glow) { const a = tf(q.p), k = D ? D / (D + a[2]) : 1; q._a = a; x0 = Math.min(x0, a[0] - q.r * k); x1 = Math.max(x1, a[0] + q.r * k); y0 = Math.min(y0, a[1] - q.r * k); y1 = Math.max(y1, a[1] + q.r * k); }
    if (x0 > x1) { x0 = y0 = 0; x1 = y1 = 1; }
    if (o.sym) { const e = Math.max(-x0, x1); x0 = -e; x1 = e; }
    y0 = Math.min(y0, 0);
    let s = o.s || 0.3;
    const pad = o.pad === undefined ? 3 : o.pad;
    if (o.maxW) s = Math.min(s, (o.maxW - pad * 2) / (x1 - x0));
    if (o.maxH) s = Math.min(s, (o.maxH - pad * 2) / (y1 - y0));
    const cw = Math.ceil((x1 - x0) * s + pad * 2), ch = Math.ceil((y1 - y0) * s + pad * 2), ox = pad - x0 * s, oy = pad + y1 * s;
    const cv = canvas(cw, ch), c = cv.getContext('2d');
    list.sort((a, b) => b.z - a.z);
    c.lineJoin = 'round';
    const dir = L.dir, rimC = L.rim || [0, 0, 0];
    for (const q of list) {
      const f = q.f, P = q.P, n = P.length;
      c.beginPath();
      let ty = 1e9, by = -1e9;
      for (let i = 0; i < n; i++) { const px = ox + P[i][0] * s, py = oy - P[i][1] * s; if (i) c.lineTo(px, py); else c.moveTo(px, py); if (py < ty) ty = py; if (py > by) by = py; }
      c.closePath();
      let fill;
      if (f.gl) {
        const gr = c.createLinearGradient(0, ty, 0, by); gr.addColorStop(0, css(L.glassTop)); gr.addColorStop(1, css(L.glassBot)); fill = gr;
      } else {
        const d = Math.max(0, q.nx * dir[0] + q.ny * dir[1] + q.nz * dir[2]), up = q.ny * 0.5 + 0.5, rim = Math.pow(1 - Math.min(1, Math.abs(q.nz)), 2.5), e = Math.min(1, f.e), col = [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          const lit = f.c[k] * (L.amb[k] + L.sky[k] * up + L.key[k] * d) + rimC[k] * rim * (f.c[k] * 0.6 + 40);
          col[k] = lit * (1 - e) + f.c[k] * f.e;
        }
        const gk = f.g === undefined ? 0.84 : f.g;
        if (!f.e && by - ty > 16 && gk !== 1) { const gr = c.createLinearGradient(0, ty, 0, by); gr.addColorStop(0, css(col)); gr.addColorStop(1, css(mul(col, gk))); fill = gr; }
        else fill = css(col);
      }
      c.fillStyle = fill; c.fill();
      c.strokeStyle = fill; c.lineWidth = 0.9; c.stroke();
    }
    const proj = (x, y, z) => { const a = tf([x, y, z]); return [ox + a[0] * s, oy - a[1] * s]; };
    for (const q of m.glow) {
      const a = q._a, k = D ? D / (D + a[2]) : 1, px = ox + a[0] * s, py = oy - a[1] * s, rr = q.r * s * k;
      const gr = c.createRadialGradient(px, py, 0, px, py, rr);
      gr.addColorStop(0, rgba(q.c, q.a)); gr.addColorStop(0.25, rgba(q.c, q.a * 0.45)); gr.addColorStop(1, rgba(q.c, 0));
      c.fillStyle = gr; c.fillRect(px - rr, py - rr, rr * 2, rr * 2);
    }
    if (o.post) o.post(c, proj, s);
    const base = proj(0, 0, 0);
    return { img: cv, ww: cw / s, wh: ch / s, ax: base[0] / cw, ay: base[1] / ch, s };
  }
  function flipped(sp) {
    const cv = canvas(sp.img.width, sp.img.height), c = cv.getContext('2d');
    c.translate(cv.width, 0); c.scale(-1, 1); c.drawImage(sp.img, 0, 0);
    return { img: cv, ww: sp.ww, wh: sp.wh, ax: 1 - sp.ax, ay: sp.ay, s: sp.s };
  }

  /* ================= models ================= */
  const TRUNK = [104, 80, 62], BARK = [72, 58, 50], ROCK = [124, 118, 116], SAND = [164, 122, 94], CONC = [146, 146, 150], METAL = [58, 60, 68], PLANK = [128, 98, 74];
  const SNOW = [226, 231, 242], TYRE = [24, 24, 28], RIM = [150, 152, 160], GL = [40, 50, 62], WARM = [255, 196, 112], COOL = [196, 226, 255], REDL = [236, 44, 40];

  /* ---- vehicles, in metres: x across, y up, z along the car with the tail at -L ---- */
  function wheels(m, tw, zf, zr, r, wd) {
    for (const sx of [-1, 1]) for (const z of [zr, zf]) {
      tube(m, [sx * (tw - wd), r, z], [sx * tw, r, z], r, r, 12, TYRE, { g: 1 });
      const hub = []; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; hub.push([sx * (tw + 0.006), r + Math.sin(a) * r * 0.6, z + Math.cos(a) * r * 0.6]); }
      F(m, orient(hub, 0, r, z), RIM, { b: 0.05 });
    }
  }
  function tailLights(m, style, hw, z, y, brake) {
    const e = brake ? 1.7 : 0.9, col = brake ? [255, 78, 58] : REDL, o = { e, b: 0.08 }, q = (x0, x1, y0, y1, c, oo) => F(m, orient([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], 0, y, z + 1), c || col, oo || o);
    if (style === 'bar') { q(-hw * 0.88, hw * 0.88, y - 0.05, y + 0.05); q(-hw * 0.3, hw * 0.3, y - 0.035, y + 0.035, [120, 20, 22], { e: 0.3, b: 0.1 }); }
    else if (style === 'twin') for (const s of [-1, 1]) { q(s * hw * 0.44, s * hw * 0.9, y - 0.07, y + 0.07); q(s * hw * 0.3, s * hw * 0.42, y - 0.05, y + 0.05, [240, 170, 60], { e: 0.35, b: 0.08 }); }
    else if (style === 'tall') for (const s of [-1, 1]) q(s * hw * 0.8, s * hw * 0.95, y - 0.24, y + 0.2);
    else if (style === 'low') for (const s of [-1, 1]) q(s * hw * 0.62, s * hw * 0.94, y - 0.06, y + 0.06);
    else for (const s of [-1, 1]) for (const k of [0.56, 0.82]) { const d = []; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; d.push([s * hw * k + Math.cos(a) * 0.085, y + Math.sin(a) * 0.085, z]); } F(m, orient(d, 0, y, z + 1), k > 0.7 ? col : [250, 120, 60], o); }
    for (const s of [-1, 1]) m.glow.push({ p: [s * hw * 0.7, y, z - 0.02], r: brake ? 0.95 : 0.5, c: [255, 60, 40], a: brake ? 0.75 : 0.42 });
  }
  /* a car from a handful of measurements: lower body and cabin are side profiles pulled across the width */
  function carModel(P, paint, brake) {
    const m = mk(), L = P.L, hw = P.hw, sill = P.sill, dark = [22, 22, 26], p2 = P.two ? P.two : paint;
    const body = [[-L + 0.07, sill, hw * 0.92], [-L, sill + 0.2, hw], [-L + (P.rake || 0.05), P.deck, hw], [P.rw, P.belt, hw * 0.97], [P.wb, P.belt, hw * 0.97], [L - 0.12, P.nose, hw * 0.93], [L, sill + 0.16, hw * 0.9], [L - 0.08, sill, hw * 0.86]];
    extrude(m, body, paint);
    const cab = [[P.rw, P.belt - 0.02, hw * 0.93], [P.rr, P.roof, P.rhw], [P.rf, P.roof + 0.01, P.rhw], [P.wb, P.belt - 0.02, hw * 0.93]];
    const cf = extrude(m, cab, p2);
    F(m, inset(cf[0].p, 0.09, 0.13), GL, { gl: true, b: 0.06 });
    F(m, inset(cf[2].p, 0.09, 0.13), GL, { gl: true, b: 0.06 });
    for (const s of [-1, 1]) {
      const k = 1.012, sq = [[s * hw * 0.93 * k, P.belt, P.rw], [s * P.rhw * k, P.roof, P.rr], [s * P.rhw * k, P.roof, P.rf], [s * hw * 0.93 * k, P.belt, P.wb]];
      F(m, orient(inset(sq, 0.16, 0.1), 0, P.belt, 0), GL, { gl: true, b: 0.06 });
      // wheel arches and a sill shadow
      for (const z of [P.zr, P.zf]) { const a = [[s * hw * 1.004, sill, z - P.wr - 0.09]]; for (let i = 0; i <= 8; i++) { const t = Math.PI * i / 8; a.push([s * hw * 1.004, P.wr + Math.sin(t) * (P.wr + 0.08), z - Math.cos(t) * (P.wr + 0.08)]); } a.push([s * hw * 1.004, sill, z + P.wr + 0.09]); F(m, orient(a, 0, P.wr, z), dark, { b: 0.04, g: 1 }); }
      box(m, s * (hw + 0.07), P.belt - 0.02, P.wb - 0.2, 0.14, 0.1, 0.09, paint);
    }
    wheels(m, hw * 0.99, P.zf, P.zr, P.wr, 0.24);
    const zt = -L - 0.012;
    tailLights(m, P.lights, hw, zt, P.ly || (P.deck - 0.13), brake);
    const q = (x0, x1, y0, y1, c, o) => F(m, orient([[x0, y0, zt], [x1, y0, zt], [x1, y1, zt], [x0, y1, zt]], 0, y0, 0), c, o);
    q(-hw * 0.82, hw * 0.82, sill + 0.015, sill + 0.15, dark, { b: 0.07, g: 1 });
    q(-0.26, 0.26, sill + 0.2, sill + 0.33, [208, 202, 182], { e: 0.3, b: 0.09 });
    for (const x of P.exh || [-0.5]) tube(m, [x, sill + 0.07, -L + 0.25], [x, sill + 0.07, -L - 0.07], 0.06, 0.065, 8, [112, 112, 120], { capA: false, capB: [10, 10, 12] });
    if (P.spoiler === 1) { box(m, 0, P.deck + 0.14, -L + 0.2, hw * 1.9, 0.045, 0.3, p2 === paint ? mul(paint, 0.8) : p2); for (const s of [-1, 1]) box(m, s * hw * 0.6, P.deck - 0.01, -L + 0.22, 0.05, 0.16, 0.16, dark); }
    if (P.spoiler === 2) box(m, 0, P.deck, -L + 0.14, hw * 1.86, 0.07, 0.24, paint, { tz: 0.5, sz: -0.05 });
    if (P.rails) for (const s of [-1, 1]) box(m, s * P.rhw * 0.86, P.roof + 0.01, (P.rr + P.rf) / 2, 0.05, 0.06, (P.rf - P.rr) * 0.9, [70, 70, 76]);
    if (P.spare) tube(m, [0, P.belt - 0.12, -L - 0.02], [0, P.belt - 0.12, -L - 0.26], 0.36, 0.36, 12, TYRE, { capB: [40, 40, 46] });
    if (P.sign) { box(m, 0, P.roof + 0.01, 0, 0.5, 0.16, 0.2, [250, 200, 90], { e: 1 }); m.glow.push({ p: [0, P.roof + 0.1, 0], r: 0.5, c: WARM, a: 0.4 }); }
    if (P.stripe) for (const s of [-1, 1]) F(m, orient([[s * hw * 1.006, P.belt - 0.2, -L + 0.2], [s * hw * 1.006, P.belt - 0.2, L - 0.4], [s * hw * 1.006, P.belt - 0.09, L - 0.4], [s * hw * 1.006, P.belt - 0.09, -L + 0.2]], 0, 0.5, 0), P.stripe, { b: 0.05 });
    return m;
  }
  const SHAPE = {
    coupe: { L: 2.15, hw: 0.9, sill: 0.2, deck: 0.8, belt: 0.82, nose: 0.62, roof: 1.24, rw: -1.5, rr: -0.72, rf: 0.3, wb: 1.0, rhw: 0.62, zf: 1.32, zr: -1.3, wr: 0.33, lights: 'bar', spoiler: 2, exh: [-0.5, 0.5] },
    hatch: { L: 1.92, hw: 0.87, sill: 0.2, deck: 0.92, belt: 0.86, nose: 0.68, roof: 1.42, rw: -1.86, rr: -1.4, rf: 0.25, wb: 0.95, rhw: 0.68, zf: 1.22, zr: -1.2, wr: 0.31, lights: 'twin', spoiler: 0, exh: [0.45], rake: 0.02 },
    wagon: { L: 2.35, hw: 0.92, sill: 0.22, deck: 0.9, belt: 0.88, nose: 0.7, roof: 1.46, rw: -2.3, rr: -2.02, rf: 0.2, wb: 1.0, rhw: 0.72, zf: 1.45, zr: -1.4, wr: 0.33, lights: 'tall', ly: 1.0, rails: 1, exh: [-0.5], rake: 0.02 },
    wedge: { L: 2.2, hw: 0.98, sill: 0.15, deck: 0.74, belt: 0.72, nose: 0.46, roof: 1.08, rw: -1.2, rr: -0.5, rf: 0.25, wb: 1.15, rhw: 0.6, zf: 1.36, zr: -1.34, wr: 0.34, lights: 'round', spoiler: 1, exh: [-0.34, -0.2, 0.2, 0.34] },
    sedan: { L: 2.25, hw: 0.9, sill: 0.21, deck: 0.86, belt: 0.86, nose: 0.68, roof: 1.4, rw: -1.42, rr: -0.9, rf: 0.25, wb: 0.95, rhw: 0.68, zf: 1.4, zr: -1.35, wr: 0.32, lights: 'twin', exh: [-0.5] },
    suv: { L: 2.2, hw: 0.95, sill: 0.3, deck: 1.02, belt: 1.02, nose: 0.86, roof: 1.72, rw: -2.16, rr: -1.96, rf: 0.25, wb: 0.9, rhw: 0.8, zf: 1.36, zr: -1.32, wr: 0.39, lights: 'tall', ly: 1.1, spare: 1, rails: 1, exh: [0.5], rake: 0.01 },
    pickup: { L: 2.5, hw: 0.95, sill: 0.3, deck: 1.04, belt: 1.02, nose: 0.88, roof: 1.7, rw: 0.02, rr: 0.16, rf: 0.95, wb: 1.5, rhw: 0.78, zf: 1.6, zr: -1.5, wr: 0.39, lights: 'tall', ly: 0.86, exh: [0.55], rake: 0.01 }
  };
  function vanModel(paint, o) {
    const m = mk(), L = 2.4, hw = 0.98, sill = 0.26, top = o.h || 2.05;
    extrude(m, [[-L, sill, hw], [-L, top - 0.06, hw * 0.96], [-L + 0.2, top, hw * 0.92], [L - 1.3, top, hw * 0.92], [L - 0.5, 1.2, hw * 0.96], [L, 1.0, hw * 0.94], [L, sill, hw * 0.9]], paint);
    const z = -L - 0.012, q = (x0, x1, y0, y1, c, oo) => F(m, orient([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], 0, y0, 0), c, oo);
    for (const s of [-1, 1]) { q(s * 0.08, s * hw * 0.8, top * 0.56, top * 0.86, GL, { gl: true, b: 0.06 }); q(s * hw * 0.82, s * hw * 0.95, 0.72, 1.12, REDL, { e: 0.9, b: 0.08 }); m.glow.push({ p: [s * hw * 0.88, 0.92, z], r: 0.5, c: [255, 60, 40], a: 0.42 }); }
    q(-0.015, 0.015, sill + 0.2, top - 0.1, mul(paint, 0.55), { b: 0.07, g: 1 });
    q(-hw * 0.9, hw * 0.9, sill, sill + 0.18, [26, 26, 30], { b: 0.07, g: 1 });
    q(-0.26, 0.26, sill + 0.24, sill + 0.38, [208, 202, 182], { e: 0.3, b: 0.09 });
    if (o.stripe) for (const s of [-1, 1]) F(m, orient([[s * hw * 1.004, 1.0, -L + 0.1], [s * hw * 1.004, 1.0, L - 0.7], [s * hw * 1.004, 1.25, L - 0.7], [s * hw * 1.004, 1.25, -L + 0.1]], 0, 1, 0), o.stripe, { b: 0.05 });
    if (o.stripe) q(-hw * 0.99, hw * 0.99, 0.56, 0.7, o.stripe, { b: 0.065 });
    if (o.box) box(m, 0, top, -0.4, 1.5, 0.3, 2.2, [220, 216, 204], { tx: 0.9, tz: 0.9 });
    wheels(m, hw * 0.99, 1.5, -1.45, 0.36, 0.26);
    return m;
  }
  function truckModel(cargo, o) {
    const m = mk(), hw = 1.22, top = 3.5, L = 4.2, z = -L - 0.015;
    box(m, 0, 0.55, 0, 1.0, 0.35, L * 2 - 0.6, [34, 34, 40]);
    box(m, 0, 0.9, L - 1.0, hw * 1.9, 2.1, 1.9, o.cab || [200, 196, 186]);
    const q = (x0, x1, y0, y1, c, oo) => F(m, orient([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], 0, y0, 0), c, oo);
    if (o.logs) {
      box(m, 0, 0.9, -1.0, hw * 1.9, 0.16, L * 2 - 2.2, [50, 50, 56]);
      for (const s of [-1, 1]) for (const zz of [-L + 0.5, -0.6]) tube(m, [s * hw * 0.92, 1.0, zz], [s * hw * 0.92, 3.0, zz], 0.05, 0.05, 5, [60, 60, 66]);
      const rows = [[-0.78, -0.26, 0.26, 0.78], [-0.52, 0, 0.52], [-0.26, 0.26]];
      rows.forEach((row, ri) => row.forEach((x, k) => { const rr = 0.25, y = 1.32 + ri * 0.45, len = 5.6 + ((ri * 3 + k) % 3) * 0.3; tube(m, [x, y, -L - 0.15 + (k % 2) * 0.12], [x, y, -L + len], rr, rr * 0.94, 9, [96, 70, 52], { capA: [188, 150, 104], rot: 0.3 }); }));
      leaf(m, [[0.26, 1.77 + 0.25, -L - 0.16], [0.62, 1.9, -L - 0.16], [0.3, 1.6, -L - 0.16]], [220, 50, 40], { e: 0.5 });
    } else if (o.tank) {
      tube(m, [0, 2.15, -L + 0.1], [0, 2.15, L - 2.2], 1.18, 1.18, 14, cargo, { capA: mul(cargo, 0.92) });
      const rg = []; for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; rg.push([Math.cos(a) * 0.5, 2.15 + Math.sin(a) * 0.5, z + 0.1]); } F(m, orient(rg, 0, 2.15, 0), mul(cargo, 0.7), { b: 0.1 });
    } else {
      box(m, 0, 0.9, -1.0, hw * 2, top - 0.9, L * 2 - 2.1, cargo, { top: mul(cargo, 1.05) });
      for (let k = 1; k < 7; k++) q(-hw * 0.9, hw * 0.9, 0.98 + k * 0.34, 0.995 + k * 0.34, mul(cargo, 0.62), { b: 0.06, g: 1 });
      q(-hw * 0.93, hw * 0.93, 0.94, top - 0.06, mul(cargo, 0.9), { b: 0.05 });
    }
    box(m, 0, 0.42, -L + 0.06, hw * 2, 0.14, 0.1, [48, 48, 54]);
    for (const s of [-1, 1]) { q(s * hw * 0.62, s * hw * 0.96, 0.6, 0.74, REDL, { e: 0.9, b: 0.09 }); m.glow.push({ p: [s * hw * 0.8, 0.67, z], r: 0.55, c: [255, 60, 40], a: 0.42 }); q(s * hw * 0.55, s * hw * 0.98, 0.02, 0.4, [20, 20, 24], { b: 0.02, g: 1 }); }
    q(-0.26, 0.26, 0.56, 0.7, [208, 202, 182], { e: 0.3, b: 0.09 });
    for (const zz of [-L + 1.0, -L + 2.0, L - 1.1]) wheels(m, hw * 0.98, zz, zz, 0.48, 0.5);
    return m;
  }
  function busModel(paint, band) {
    const m = mk(), hw = 1.25, top = 3.15, L = 5.4, z = -L - 0.015;
    extrude(m, [[-L, 0.34, hw], [-L, top - 0.2, hw], [-L + 0.25, top, hw * 0.94], [L - 0.3, top, hw * 0.94], [L, top - 0.5, hw], [L, 0.34, hw]], paint);
    const q = (x0, x1, y0, y1, c, oo) => F(m, orient([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], 0, y0, 0), c, oo);
    q(-hw * 0.86, hw * 0.86, 1.8, 2.75, GL, { gl: true, b: 0.06 });
    q(-hw * 0.6, hw * 0.6, 2.8, 2.98, [250, 190, 90], { e: 0.9, b: 0.07 });
    q(-hw * 0.99, hw * 0.99, 1.3, 1.52, band, { b: 0.06 });
    for (let k = 0; k < 5; k++) q(-hw * 0.5, hw * 0.5, 0.6 + k * 0.11, 0.66 + k * 0.11, [28, 28, 32], { b: 0.07, g: 1 });
    for (const s of [-1, 1]) { q(s * hw * 0.74, s * hw * 0.95, 0.62, 1.2, REDL, { e: 0.9, b: 0.08 }); m.glow.push({ p: [s * hw * 0.85, 0.9, z], r: 0.6, c: [255, 60, 40], a: 0.42 }); F(m, orient([[s * hw * 1.004, 1.7, -L + 0.5], [s * hw * 1.004, 1.7, L - 0.6], [s * hw * 1.004, 2.7, L - 0.6], [s * hw * 1.004, 2.7, -L + 0.5]], 0, 2, 0), GL, { gl: true, b: 0.05 }); }
    m.glow.push({ p: [0, 2.89, z], r: 0.8, c: WARM, a: 0.3 });
    q(-0.26, 0.26, 0.4, 0.54, [208, 202, 182], { e: 0.3, b: 0.09 });
    for (const zz of [-L + 1.6, L - 1.7]) wheels(m, hw * 0.99, zz, zz, 0.5, 0.34);
    return m;
  }

  /* ---- scenery, in world units ---- */
  const jit = (col, r, k) => mul(col, 1 - (k || 0.14) / 2 + r() * (k || 0.14));
  function mFir(r, o) {
    const m = mk(), h = o.h, tiers = o.tiers || 5, tw = h * (o.fat || 0.21), col = o.col || [52, 84, 66];
    tube(m, [0, 0, 0], [0, h * 0.34, 0], h * 0.03, h * 0.02, 6, BARK);
    for (let k = 0; k < tiers; k++) {
      const t = k / tiers, y0 = h * (0.15 + t * 0.64), rad = tw * (1 - t * 0.74) * (0.9 + r() * 0.2), hh = h * (0.36 - t * 0.1), x = (r() - 0.5) * h * 0.02;
      tube(m, [x, y0, 0], [x, y0 + hh, 0], rad, 0, 7, jit(col, r), { rot: r() * TAU, capA: mul(col, 0.5) });
      if (o.snow) tube(m, [x, y0 + hh * 0.42, 0], [x, y0 + hh * 1.01, 0], rad * 0.6, 0, 7, SNOW, { rot: r() * TAU, capA: false, b: 0.02 });
    }
    return m;
  }
  function mCypress(r) {
    const m = mk(), h = 1500 + r() * 500, lean = 240 + r() * 220, c1 = [58, 86, 62], c2 = [86, 104, 62];
    tube(m, [0, 0, 0], [lean * 0.3, h * 0.45, 0], 64, 46, 6, TRUNK); tube(m, [lean * 0.3, h * 0.45, 0], [lean * 0.9, h * 0.8, 0], 46, 22, 6, TRUNK, { capA: false });
    for (let k = 0; k < 5; k++) blob(m, lean * 0.5 + (k - 1.6) * 250 + r() * 80, h * (0.8 + r() * 0.1) - Math.abs(k - 2) * 70, (r() - 0.5) * 220, 340 + r() * 120, 170 + r() * 60, 260, c1, r, 0.3, { top: c2, cj: 0.2 });
    return m;
  }
  function mRound(r, o) {
    const m = mk(), h = o.h || 1500, c1 = o.col || [70, 100, 66], c2 = o.col2 || [104, 122, 70];
    tube(m, [0, 0, 0], [0, h * 0.5, 0], h * 0.04, h * 0.028, 6, o.trunk || TRUNK);
    for (let k = 0; k < (o.n || 4); k++) { const a = r() * TAU, d = h * 0.14 * (k ? 1 : 0); blob(m, Math.cos(a) * d, h * (0.62 + r() * 0.16), Math.sin(a) * d, h * (0.2 + r() * 0.06), h * (0.17 + r() * 0.05), h * 0.2, c1, r, 0.32, { top: c2, cj: 0.2 }); }
    return m;
  }
  function mBirch(r) {
    const m = mk(), h = 1900 + r() * 400, lean = (r() - 0.5) * 160;
    tube(m, [0, 0, 0], [lean, h * 0.8, 0], 34, 16, 6, [206, 204, 194]);
    for (let k = 0; k < 6; k++) { const t = 0.1 + k * 0.11; box(m, lean * t - 26, h * 0.8 * t, -20, 34, 22, 24, [52, 50, 50]); }
    for (let k = 0; k < 5; k++) blob(m, lean + (r() - 0.5) * 420, h * (0.62 + r() * 0.34), (r() - 0.5) * 260, 200 + r() * 110, 170 + r() * 80, 180, [112, 124, 66], r, 0.4, { top: [156, 152, 78], cj: 0.24 });
    return m;
  }
  function mBush(r, col, col2, s) {
    const m = mk(); s = s || 1;
    for (let k = 0; k < 3; k++) blob(m, (k - 1) * 170 * s + r() * 50, (130 + r() * 50) * s, (r() - 0.5) * 120, (190 + r() * 70) * s, (140 + r() * 50) * s, 170 * s, col, r, 0.36, { top: col2, cj: 0.22, lvl: k === 1 ? 1 : 0 });
    return m;
  }
  function mTuft(r, col, col2, o) {
    const m = mk(), n = o.n || 14, h = o.h || 420, sp = o.sp || 200;
    for (let k = 0; k < n; k++) { const x = (r() - 0.5) * sp, z = (r() - 0.5) * 60, hh = h * (0.55 + r() * 0.5), ln = (r() - 0.5) * hh * 0.9 + (o.lean || 0); leaf(m, [[x - 16, 0, z], [x + 16, 0, z], [x + ln, hh, z]], jit(k % 3 ? col : col2, r, 0.2), { g: 1 }); }
    if (o.plume) for (let k = 0; k < 4; k++) { const x = (r() - 0.5) * sp * 0.7, hh = h * (1.2 + r() * 0.5), ln = (r() - 0.3) * 200; leaf(m, [[x - 6, 0, 0], [x + 6, 0, 0], [x + ln, hh, 0]], col, { g: 1 }); blob(m, x + ln * 1.08, hh * 1.06, 0, 34, 120, 34, o.plume, r, 0.3, { lvl: 0 }); }
    return m;
  }
  function mRock(r, col, rx, ry, rz, o) {
    const m = mk(); o = o || {};
    blob(m, 0, ry * 0.62, 0, rx, ry, rz || rx, col, r, o.jit || 0.42, { lvl: o.lvl || 0, top: o.top, topK: o.topK, cj: 0.2, floor: -1 });
    if (o.more) blob(m, rx * 0.9, ry * 0.3, -rx * 0.2, rx * 0.5, ry * 0.42, rx * 0.5, col, r, 0.42, { lvl: 0, top: o.top, cj: 0.2 });
    return m;
  }
  function mHut(r, o) {
    const m = mk(), w = o.w, d = o.d, h = o.h, y0 = o.stilts || 0, zf = -d / 2 - 3;
    if (y0) for (const sx of [-1, 1]) for (const sz of [-1, 1]) tube(m, [sx * w * 0.42, 0, sz * d * 0.42], [sx * w * 0.42, y0, sz * d * 0.42], 22, 22, 5, BARK);
    box(m, 0, y0, 0, w, h, d, o.wall);
    box(m, 0, y0 + h, 0, w * 1.14, h * 0.6, d * 1.12, o.roof, { tx: 0.02, top: o.roof });
    const q = (x0, x1, a, b, c, oo) => F(m, orient([[x0, a, zf], [x1, a, zf], [x1, b, zf], [x0, b, zf]], 0, a, 0), c, oo);
    q(-w * 0.34, -w * 0.08, y0 + h * 0.4, y0 + h * 0.78, o.lit ? WARM : GL, o.lit ? { e: 1.1, b: 4 } : { gl: true, b: 4 });
    q(w * 0.1, w * 0.3, y0, y0 + h * 0.72, mul(o.wall, 0.5), { b: 4 });
    const xs = -w / 2 - 3; F(m, orient([[xs, y0 + h * 0.42, -d * 0.2], [xs, y0 + h * 0.42, d * 0.2], [xs, y0 + h * 0.78, d * 0.2], [xs, y0 + h * 0.78, -d * 0.2]], 0, y0, 0), o.lit ? WARM : GL, o.lit ? { e: 1.1, b: 4 } : { gl: true, b: 4 });
    if (o.lit) { m.glow.push({ p: [-w * 0.2, y0 + h * 0.6, zf - 10], r: w * 0.5, c: WARM, a: 0.36 }); m.glow.push({ p: [xs - 10, y0 + h * 0.6, 0], r: w * 0.45, c: WARM, a: 0.3 }); }
    if (o.chimney) box(m, w * 0.24, y0 + h * 1.1, d * 0.1, w * 0.12, h * 0.6, w * 0.12, mul(o.wall, 0.8));
    return m;
  }
  function mLogs(r) {
    const m = mk(), rows = [[-330, -110, 110, 330], [-220, 0, 220], [-110, 110]];
    rows.forEach((row, ri) => row.forEach(x => { const rr = 104; tube(m, [x, rr + ri * 186, -500 - r() * 60], [x, rr + ri * 186, 600], rr, rr, 9, [104, 78, 58], { capA: [196, 158, 112], rot: r() }); }));
    return m;
  }
  function mLamp(o) {
    const m = mk(), h = o.h || 1900, arm = o.arm || 560;
    tube(m, [0, 0, 0], [0, h, 0], 34, 22, 6, METAL); tube(m, [0, h - 30, 0], [-arm, h + 60, 0], 20, 16, 5, METAL, { capA: false });
    box(m, -arm - 40, h + 20, 0, 190, 46, 90, [70, 72, 80], { bottom: o.on ? o.col : [200, 200, 190], e: 0 });
    if (o.on) { F(m, [[-arm - 130, h + 18, -40], [-arm + 50, h + 18, -40], [-arm + 50, h + 18, 40], [-arm - 130, h + 18, 40]], o.col, { e: 1.4, two: true, b: 30 }); m.glow.push({ p: [-arm - 40, h + 10, 0], r: 520, c: o.col, a: 0.6 }); m.glow.push({ p: [-arm - 40, h + 10, 0], r: 150, c: [255, 250, 235], a: 0.8 }); }
    return m;
  }
  function mPost(night) {
    const m = mk();
    box(m, 0, 0, 0, 54, 330, 40, [206, 204, 196], { tx: 0.8 });
    F(m, [[-18, 230, -22], [18, 230, -22], [18, 290, -22], [-18, 290, -22]], [240, 130, 50], { e: night ? 1.3 : 0.5, two: true, b: 6 });
    box(m, 0, 150, 0, 56, 40, 42, [30, 30, 34]);
    if (night) m.glow.push({ p: [0, 260, -24], r: 90, c: [255, 150, 60], a: 0.5 });
    return m;
  }
  function panelOn(m, w, h, y, col, o) { o = o || {}; for (const s of [-1, 1]) tube(m, [s * w * (o.legs || 0.3), 0, 10], [s * w * (o.legs || 0.3), y + h * 0.5, 10], o.leg || 24, o.leg || 24, 5, METAL); box(m, 0, y, 0, w, h, 26, col, o); }
  function mChevron(dir, night) {
    const m = mk(), w = 880, h = 520, y = 420; panelOn(m, w, h, y, [28, 28, 32]);
    for (let k = -1; k <= 1; k++) { const cx = k * w * 0.27 - dir * w * 0.05, a = dir * w * 0.13, t = w * 0.07, z = -15; F(m, orient([[cx - t, y + h * 0.86, z], [cx + t, y + h * 0.86, z], [cx + a + t, y + h * 0.5, z], [cx + t, y + h * 0.14, z], [cx - t, y + h * 0.14, z], [cx + a - t, y + h * 0.5, z]], 0, y, 100), [246, 196, 70], { e: night ? 1 : 0.55, b: 10 }); }
    return m;
  }
  function mGate(col, night) {
    const m = mk(), x = ROAD * 1.3, h = 2150;
    for (const s of [-1, 1]) { box(m, s * x, 0, 0, 220, h + 380, 220, [62, 64, 74], { tx: 0.8 }); box(m, s * x, 0, 0, 320, 160, 320, [96, 96, 104]); }
    box(m, 0, h - 70, 0, x * 2, 90, 120, [62, 64, 74]); box(m, 0, h + 330, 0, x * 2, 60, 120, [62, 64, 74]);
    for (let k = -9; k <= 9; k++) { const a = k * x / 9.5; tube(m, [a, h + 20, -40], [a + x / 19, h + 330, -40], 12, 12, 4, [80, 82, 92], { capA: false, capB: false }); }
    box(m, 0, h + 30, -66, x * 1.1, 290, 20, [22, 24, 30]);
    for (let k = -4; k <= 4; k++) { box(m, k * x * 0.2, h - 110, -40, 110, 40, 60, col, { e: 1.2 }); if (night) m.glow.push({ p: [k * x * 0.2, h - 100, -60], r: 260, c: col, a: 0.4 }); }
    return m;
  }
  function mPole(r) {
    const m = mk(), h = 2100;
    tube(m, [0, 0, 0], [0, h, 0], 36, 26, 6, [92, 74, 60]); box(m, 0, h - 260, 0, 620, 44, 44, [84, 68, 56]); box(m, 0, h - 520, 0, 420, 40, 40, [84, 68, 56]);
    for (const x of [-270, -130, 130, 270]) box(m, x, h - 216, 0, 30, 60, 30, [150, 170, 160]);
    return m;
  }
  function mPump(r) {
    const m = mk(), h = 1900;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) tube(m, [sx * 300, 0, sz * 300], [sx * 40, h, sz * 40], 16, 12, 4, [86, 84, 90], { capA: false });
    for (let k = 1; k < 4; k++) { const t = k / 4, e = 300 - 260 * t; for (const sz of [-1, 1]) tube(m, [-e, h * t, sz * e], [e, h * t, sz * e], 9, 9, 4, [86, 84, 90], { capA: false, capB: false }); }
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU, b = a + 0.3; leaf(m, [[0, h + 60, -70], [Math.cos(a) * 520, h + 60 + Math.sin(a) * 520, -70], [Math.cos(b) * 520, h + 60 + Math.sin(b) * 520, -70]], k % 2 ? [150, 150, 156] : [120, 120, 128], { g: 1 }); }
    leaf(m, [[0, h + 60, 60], [0, h + 200, 620], [0, h - 80, 620]], [150, 90, 70], { g: 1 });
    return m;
  }
  function mStation(r, night, sign) {
    const m = mk();
    box(m, 500, 0, 600, 2300, 760, 1300, [158, 140, 122]); box(m, 500, 760, 600, 2400, 90, 1400, [110, 70, 62]);
    F(m, orient([[-500, 240, -52], [1300, 240, -52], [1300, 620, -52], [-500, 620, -52]], 500, 400, 600), WARM, { e: night ? 1 : 0.4, b: 20 });
    if (night) m.glow.push({ p: [400, 430, -80], r: 1300, c: WARM, a: 0.3 });
    for (const x of [-900, 100]) for (const z of [-900, -300]) tube(m, [x, 0, z], [x, 900, z], 30, 30, 5, [190, 186, 176]);
    box(m, -400, 900, -600, 1500, 110, 1000, [196, 190, 176], { bottom: [232, 224, 200] });
    tube(m, [-1500, 0, -300], [-1500, 2100, -300], 36, 30, 6, METAL); box(m, -1500, 1650, -300, 620, 420, 50, sign, { e: night ? 0.95 : 0.5 });
    if (night) m.glow.push({ p: [-1500, 1860, -330], r: 620, c: sign, a: 0.4 });
    return m;
  }
  function mCactus(r) {
    const m = mk(), h = 1250 + r() * 600, c = [74, 108, 84];
    tube(m, [0, 0, 0], [0, h, 0], 105, 90, 8, c, { capB: false }); blob(m, 0, h, 0, 90, 80, 90, c, r, 0, { lvl: 0 });
    for (const s of [-1, 1]) if (r() < 0.8) { const y = h * (0.3 + r() * 0.25), e = 250 + r() * 120, up = h * (0.25 + r() * 0.25); tube(m, [0, y, 0], [s * e, y + 30, 0], 62, 62, 7, c, { capA: false }); tube(m, [s * e, y - 20, 0], [s * e, y + up, 0], 62, 54, 7, c, { capB: false }); blob(m, s * e, y + up, 0, 54, 50, 54, c, r, 0, { lvl: 0 }); }
    return m;
  }
  function mYucca(r) {
    const m = mk(), h = 800 + r() * 500, heads = [[0, h], [260 + r() * 100, h * 0.82]];
    tube(m, [0, 0, 0], [0, h, 0], 60, 44, 6, [96, 80, 66]); tube(m, [0, h * 0.5, 0], heads[1].concat(0), 40, 34, 5, [96, 80, 66], { capA: false });
    for (const hd of heads) for (let k = 0; k < 16; k++) { const a = r() * TAU, up = 0.2 + r() * 0.9, l = 330 + r() * 120, tx = hd[0] + Math.cos(a) * l * Math.cos(up), ty = hd[1] + Math.sin(up) * l, tz = Math.sin(a) * l * Math.cos(up); leaf(m, [[hd[0] - 22, hd[1], 0], [hd[0] + 22, hd[1], 0], [tx, ty, tz]], jit([98, 118, 84], r, 0.3), { g: 1 }); }
    return m;
  }
  function mDead(r) {
    const m = mk(), h = 1300 + r() * 500, c = [112, 100, 96];
    tube(m, [0, 0, 0], [60, h * 0.6, 0], 60, 34, 6, c); tube(m, [60, h * 0.6, 0], [-80, h, 0], 34, 8, 5, c, { capA: false });
    for (let k = 0; k < 4; k++) { const t = 0.35 + k * 0.14, s = k % 2 ? 1 : -1, l = 380 + r() * 260; tube(m, [60 * t, h * t, 0], [60 * t + s * l, h * t + l * (0.5 + r() * 0.5), (r() - 0.5) * 200], 24, 5, 4, c, { capA: false }); }
    return m;
  }
  function mTower(r, o) {
    const m = mk(), w = o.w, h = o.h, d = o.d, col = o.col, zf = -d / 2 - 4, xs = -w / 2 - 4, nx = Math.max(2, Math.round(w / 420)), ny = Math.max(3, Math.round(h / 520)), nz = Math.max(2, Math.round(d / 420));
    box(m, 0, 0, 0, w, h, d, col);
    const lit = () => { const k = r(); return k < o.lit ? [WARM, { e: 0.8 + r() * 0.5, b: 8 }] : k < o.lit * 1.4 ? [COOL, { e: 0.7, b: 8 }] : [[30, 36, 50], { b: 8, g: 1 }]; };
    for (let j = 1; j < ny; j++) {
      const y = h * j / ny + 60, wh = h / ny * 0.5;
      for (let i = 0; i < nx; i++) { const x = -w / 2 + w * (i + 0.2) / nx, ww = w / nx * 0.6, L2 = lit(); F(m, orient([[x, y, zf], [x + ww, y, zf], [x + ww, y + wh, zf], [x, y + wh, zf]], 0, y, 0), L2[0], L2[1]); }
      for (let i = 0; i < nz; i++) { const z = -d / 2 + d * (i + 0.2) / nz, ww = d / nz * 0.6, L2 = lit(); F(m, orient([[xs, y, z], [xs, y, z + ww], [xs, y + wh, z + ww], [xs, y + wh, z]], 0, y, 0), L2[0], L2[1]); }
    }
    if (o.shop) { F(m, orient([[-w * 0.44, 70, zf], [w * 0.44, 70, zf], [w * 0.44, 400, zf], [-w * 0.44, 400, zf]], 0, 0, 0), o.shop, { e: 0.8, b: 8 }); F(m, orient([[xs, 70, -d * 0.44], [xs, 70, d * 0.44], [xs, 400, d * 0.44], [xs, 400, -d * 0.44]], 0, 0, 0), o.shop, { e: 0.8, b: 8 }); m.glow.push({ p: [xs - 30, 240, 0], r: d * 0.7, c: o.shop, a: 0.3 }); m.glow.push({ p: [0, 240, zf - 30], r: w * 0.6, c: o.shop, a: 0.26 }); }
    if (o.roof) { box(m, w * 0.15, h, d * 0.1, w * 0.3, 160, d * 0.3, mul(col, 0.8)); tube(m, [-w * 0.2, h, 0], [-w * 0.2, h + 620, 0], 14, 8, 4, METAL); F(m, [[-w * 0.2 - 16, h + 600, -2], [-w * 0.2 + 16, h + 600, -2], [-w * 0.2 + 16, h + 632, -2], [-w * 0.2 - 16, h + 632, -2]], [255, 60, 50], { e: 1.5, two: true, b: 9 }); m.glow.push({ p: [-w * 0.2, h + 616, -4], r: 130, c: [255, 60, 50], a: 0.6 }); }
    return m;
  }
  function mCone() { const m = mk(); box(m, 0, 0, 0, 190, 26, 190, [36, 36, 40]); tube(m, [0, 26, 0], [0, 330, 0], 70, 16, 8, [226, 98, 44]); tube(m, [0, 150, 0], [0, 215, 0], 46, 35, 8, [236, 232, 220], { capA: false, capB: false, b: 6 }); return m; }
  function mPylon() {
    const m = mk(), x = ROAD * 1.34, h = 4300, c = [92, 96, 108];
    for (const s of [-1, 1]) box(m, s * x, 0, 0, 330, h, 330, c, { tx: 0.7, tz: 0.7 });
    box(m, 0, h - 420, 0, x * 2, 240, 220, c); box(m, 0, h * 0.62, 0, x * 2, 150, 180, c);
    for (const s of [-1, 1]) { F(m, [[s * x - 20, h + 30, -4], [s * x + 20, h + 30, -4], [s * x + 20, h + 70, -4], [s * x - 20, h + 70, -4]], [255, 60, 50], { e: 1.5, two: true, b: 9 }); m.glow.push({ p: [s * x, h + 50, -6], r: 170, c: [255, 60, 50], a: 0.55 }); }
    return m;
  }
  function mSnowPole() { const m = mk(); for (let k = 0; k < 6; k++) tube(m, [0, k * 170, 0], [0, k * 170 + 170, 0], 17, 17, 5, k % 2 ? [236, 232, 224] : [200, 56, 48], { g: 1 }); return m; }
  function mObservatory(r) {
    const m = mk();
    tube(m, [0, 0, 0], [0, 900, 0], 1000, 960, 14, [206, 200, 196]); blob(m, 0, 900, 0, 960, 900, 960, [222, 222, 226], r, 0, { cj: 0.06, floor: 880 });
    box(m, 0, 900, -700, 200, 900, 700, [70, 74, 86], { tz: 0.2, sz: 420 });
    box(m, 1500, 0, 200, 1500, 620, 1100, [188, 180, 176]); box(m, 1500, 620, 200, 1560, 60, 1160, [120, 96, 92]);
    for (let k = 0; k < 3; k++) F(m, orient([[1000 + k * 400, 250, -354], [1240 + k * 400, 250, -354], [1240 + k * 400, 460, -354], [1000 + k * 400, 460, -354]], 1500, 300, 200), WARM, { e: 1, b: 10 });
    tube(m, [2100, 620, 500], [2100, 1900, 500], 16, 8, 4, METAL);
    return m;
  }
  function mLighthouse(night) {
    const m = mk();
    box(m, 0, 0, 0, 900, 260, 900, [120, 114, 110]);
    tube(m, [0, 260, 0], [0, 1200, 0], 300, 255, 10, [222, 216, 204]); tube(m, [0, 1200, 0], [0, 1700, 0], 255, 232, 10, [176, 66, 54], { capA: false }); tube(m, [0, 1700, 0], [0, 2500, 0], 232, 196, 10, [222, 216, 204], { capA: false });
    tube(m, [0, 2500, 0], [0, 2560, 0], 300, 300, 10, [50, 52, 60]); tube(m, [0, 2560, 0], [0, 2820, 0], 170, 170, 8, WARM, { e: night ? 1.4 : 0.7 }); tube(m, [0, 2820, 0], [0, 3050, 0], 220, 0, 8, [60, 50, 54]);
    m.glow.push({ p: [0, 2690, -100], r: night ? 900 : 500, c: WARM, a: night ? 0.6 : 0.4 });
    return m;
  }
  function mCliff(r, col, top) { const m = mk(); blob(m, 0, 1000, 0, 1000, 1500, 700, col, r, 0.36, { cj: 0.2, top, topK: 0.42, floor: -1 }); blob(m, 500 - r() * 1000, 500, -300, 700, 800, 500, col, r, 0.4, { lvl: 0, cj: 0.2, top, topK: 0.42, floor: -1 }); return m; }
  function mSign(shape, col) {
    const m = mk(), y = 620;
    tube(m, [0, 0, 6], [0, y + 200, 6], 20, 20, 5, METAL);
    if (shape === 3) F(m, orient([[-260, y, -12], [260, y, -12], [0, y + 450, -12]], 0, y, 200), col, { e: 0.5 });
    else box(m, 0, y, 0, 520, 520, 24, col, { e: 0.35 });
    return m;
  }

  /* ================= the five regions ================= */
  const n3 = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
  const REG = [
    { id: 'coast', name: 'Saltmarsh Coast', sub: 'Sunset on the sea road',
      sky: ['#1b2444', '#3f3a63', '#8f586f', '#d98a66', '#f3c48a'], at: [0, 0.4, 0.72, 0.9, 1],
      orb: { kind: 1, x: 0.5, y: 40, r: 54, col: '#ffe6b4', halo: '#f09a5e' }, cloud: ['#3a3352', '#f0a27a', 15], stars: 0.2,
      fog: '#8c6672', fogK: 0.9, g: ['#3b3a2a', '#434130'], water: '#28444f', foam: '#b9aa9c', vo: '#6d5a6c',
      road: ['#38343a', '#3d393f'], sh: '#5a5040', kerb: ['#8c4034', '#c6bba2'], line: '#d2c6ac',
      walls: [['#8d8a8c', '#77757a'], ['#8a8480', '#7a7470'], ['#5c5252', '#52494a'], ['#4a4242', '#403a3b'], ['#6a6468', '#5c575c']], ceil: '#1c1a1e',
      L: { amb: [0.34, 0.30, 0.40], sky: [0.20, 0.19, 0.26], key: [1.15, 0.74, 0.44], dir: n3(-0.5, 0.34, 0.8), rim: [0.55, 0.32, 0.16], glassTop: [214, 140, 112], glassBot: [40, 36, 52] },
      night: 0.12, lamp: '#ffc98a', accent: '#f0a070' },
    { id: 'pines', name: 'Hollow Pines', sub: 'Blue hour under the firs',
      sky: ['#0d1526', '#1c3048', '#40607a', '#8fa9ae', '#c6c2a8'], at: [0, 0.4, 0.75, 0.93, 1],
      orb: { kind: 2, x: 0.68, y: 300, r: 24, col: '#e8eee6', halo: '#9fc0cc' }, cloud: ['#22344a', '#8fa6ac', 12], stars: 0.3,
      fog: '#5e7888', fogK: 0.93, g: ['#1e2c26', '#22322b'], water: '#22384a', foam: '#8fa0a8', vo: '#4a6474',
      road: ['#2a3037', '#2f353c'], sh: '#353c38', kerb: ['#99a2a0', '#3a4148'], line: '#c5cfcc',
      walls: [['#878f94', '#70787e'], ['#7a8286', '#6a7276'], ['#3e4a4c', '#364244'], ['#363c40', '#2e3438'], ['#56606a', '#4a545e']], ceil: '#14181c',
      L: { amb: [0.30, 0.36, 0.42], sky: [0.26, 0.32, 0.38], key: [0.50, 0.60, 0.66], dir: n3(-0.4, 0.7, 0.5), rim: [0.20, 0.28, 0.32], glassTop: [150, 178, 190], glassBot: [24, 32, 42] },
      night: 0.5, lamp: '#ffd9a0', accent: '#8fc0c4' },
    { id: 'city', name: 'Lanternside', sub: 'Rain on the night arterial',
      sky: ['#05070e', '#0c1322', '#1b2136', '#3b2c40', '#5a3c44'], at: [0, 0.45, 0.78, 0.94, 1],
      orb: { kind: 0 }, cloud: ['#10141f', '#4a3442', 12], stars: 0,
      fog: '#1b2233', fogK: 0.9, g: ['#1b1e26', '#1f222b'], water: '#0e1826', foam: '#4a5a70', vo: '#141a28', sheen: '#58434f',
      road: ['#15171c', '#191b21'], sh: '#2a2d36', kerb: ['#2e313a', '#4c505a'], line: '#a4abb4',
      walls: [['#6a7078', '#565c64'], ['#5e636c', '#50555e'], ['#2c3038', '#262a32'], ['#3a3632', '#322e2c'], ['#3c4250', '#323846']], ceil: '#141210',
      L: { amb: [0.26, 0.27, 0.36], sky: [0.14, 0.15, 0.22], key: [0.75, 0.56, 0.36], dir: n3(-0.45, 0.75, 0.3), rim: [0.30, 0.22, 0.14], glassTop: [90, 100, 130], glassBot: [14, 16, 26] },
      night: 1, wet: 1, lamp: '#ffb866', accent: '#e9a25e' },
    { id: 'desert', name: 'Cinder Flats', sub: 'Moonlight on the dry lake',
      sky: ['#080b1a', '#161a36', '#33294c', '#6a3f52', '#a85f52'], at: [0, 0.45, 0.8, 0.94, 1],
      orb: { kind: 2, x: 0.3, y: 270, r: 34, col: '#f2ecd8', halo: '#8f9ad0' }, cloud: ['#1a1a30', '#6a4a5c', 6], stars: 1, milky: 1,
      fog: '#3a2f48', fogK: 0.88, g: ['#4a3c40', '#514246'], water: '#1c2238', foam: '#6a6078', vo: '#33294c',
      road: ['#2b292f', '#302d34'], sh: '#5a4a48', kerb: ['#6a5750', '#5a4a48'], line: '#b0965a',
      walls: [['#7c7a84', '#66646e'], ['#77706e', '#67615f'], ['#5a4448', '#50393e'], ['#3a3236', '#322b2f'], ['#55505c', '#49444f']], ceil: '#18141a',
      L: { amb: [0.30, 0.30, 0.44], sky: [0.20, 0.22, 0.34], key: [0.52, 0.56, 0.74], dir: n3(0.5, 0.62, -0.4), rim: [0.36, 0.22, 0.2], glassTop: [120, 110, 150], glassBot: [20, 18, 34] },
      night: 0.85, lamp: '#ffc070', accent: '#c88a6a' },
    { id: 'peak', name: 'Skybreak Pass', sub: 'First light on the summit road',
      sky: ['#27324f', '#555c86', '#b98593', '#eeb394', '#f8dcae'], at: [0, 0.38, 0.7, 0.9, 1],
      orb: { kind: 1, x: 0.52, y: 26, r: 50, col: '#fff0c8', halo: '#f6b27a' }, cloud: ['#5c5878', '#f6b99a', 12], stars: 0.1,
      fog: '#b3a2ac', fogK: 0.84, g: ['#5d5960', '#666168'], water: '#4a5a78', foam: '#d0d0dc', vo: '#9a8fa6',
      road: ['#3c3b43', '#41404a'], sh: '#77737a', kerb: ['#a03c36', '#d6d1c9'], line: '#e2dac6',
      walls: [['#a09ca4', '#88848c'], ['#96918f', '#84807e'], ['#6a6268', '#5e575d'], ['#4a474c', '#403d42'], ['#77727c', '#69646e']], ceil: '#222026',
      L: { amb: [0.40, 0.38, 0.48], sky: [0.26, 0.26, 0.34], key: [1.1, 0.8, 0.58], dir: n3(0.5, 0.38, 0.78), rim: [0.5, 0.34, 0.22], glassTop: [240, 180, 150], glassBot: [44, 44, 64] },
      night: 0.08, lamp: '#ffd0a0', accent: '#f0b090' }
  ];
  const NIGHT = [14, 18, 40];
  /* a region's colours at one stage's hour: dark 0 is the region as written, 1 is full night */
  function themeFor(reg, st) {
    const d = st.dark || 0, sh = (c, k) => mix(mul(c, 1 - 0.6 * d * (k || 1)), NIGHT, 0.3 * d * (k || 1)), H2 = x => sh(hex(x)), L = reg.L, o = reg.orb;
    const th = {
      id: reg.id, reg, dark: d, sky: reg.sky.map(H2), at: reg.at, stars: Math.max(reg.stars, d * 0.9), milky: reg.milky,
      orb: o.kind ? { kind: o.kind, x: o.x, y: o.y - (o.kind === 1 ? d * 170 : 0), r: o.r, col: hex(o.col), halo: hex(o.halo), a: o.kind === 1 ? 1 - d * 0.7 : 1 } : { kind: 0 },
      cloud: [H2(reg.cloud[0]), mix(hex(reg.cloud[1]), H2(reg.cloud[0]), d * 0.8), reg.cloud[2]],
      fog: H2(reg.fog), fogK: reg.fogK, g: reg.g.map(H2), water: H2(reg.water), foam: H2(reg.foam), vo: H2(reg.vo), sheen: reg.sheen ? hex(reg.sheen) : null,
      road: reg.road.map(H2), sh: H2(reg.sh), kerb: reg.kerb.map(x => sh(hex(x), 0.8)), line: sh(hex(reg.line), 0.5),
      walls: reg.walls.map(p => p.map(H2)), ceil: H2(reg.ceil),
      L: { amb: mul(L.amb, 1 - 0.45 * d), sky: mul(L.sky, 1 - 0.5 * d), key: mul(L.key, 1 - 0.8 * d), dir: L.dir, rim: mul(L.rim, 1 - 0.6 * d), glassTop: sh(L.glassTop), glassBot: L.glassBot },
      night: clamp(Math.max(reg.night, d * 1.6), 0, 1), wet: reg.wet ? 1 : 0, lamp: hex(reg.lamp), accent: reg.accent,
      rain: st.rain || 0, dust: st.dust || 0, snow: st.snow || 0
    };
    th.lampsOn = th.night > 0.3;
    th.LV = Object.assign({}, th.L, { amb: mul(th.L.amb, 1.2) });
    return th;
  }

  /* ---------- painted backdrops ---------- */
  /* a height line that joins up with itself: sines whose periods divide the layer's width */
  function ridgeLine(r, n, oct, ridged) {
    const hs = oct.map(o => [o[0], o[1], r() * TAU]), out = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) { const t = i / n; let v = 0; for (const h of hs) { const s = Math.sin(t * TAU * h[0] * (ridged ? 0.5 : 1) + h[2]); v += h[1] * (ridged ? 1 - Math.abs(s) * 2 : s); } out[i] = v; }
    return out;
  }
  function paintSky(th, r) {
    const hgt = HOR + 220, cv = canvas(W, hgt), c = cv.getContext('2d'), hz = HOR + 110;
    const g = c.createLinearGradient(0, 0, 0, hz);
    th.sky.forEach((col, i) => g.addColorStop(th.at[i], css(col)));
    c.fillStyle = g; c.fillRect(0, 0, W, hz); c.fillStyle = css(th.sky[th.sky.length - 1]); c.fillRect(0, hz - 1, W, hgt - hz + 1);
    if (th.milky) {
      for (let i = 0; i < 2600; i++) { const t = r(), sp = (r() + r() + r() - 1.5) * 150, x = 200 + t * 1700 + sp * 0.5, y = 40 + t * 330 - sp; if (y < 0 || y > hz * 0.86) continue; c.globalAlpha = (0.1 + r() * 0.4) * (1 - y / hz); c.fillStyle = r() < 0.3 ? '#cfd8ff' : '#fff'; c.fillRect(x, y, 1.2 + r(), 1.2 + r()); }
      c.globalAlpha = 1;
    }
    if (th.stars > 0.05) {
      const n = Math.round(460 * th.stars);
      for (let i = 0; i < n; i++) {
        const y = Math.pow(r(), 1.5) * hz * 0.9, x = r() * W, a = (0.25 + r() * 0.75) * th.stars * (1 - y / hz), s = 1.3 + r() * 1.5;
        c.globalAlpha = a; c.fillStyle = r() < 0.2 ? '#ffe9c8' : r() < 0.4 ? '#cfe0ff' : '#fff'; c.fillRect(x, y, s, s);
        if (r() < 0.05) { c.globalAlpha = a * 0.35; c.fillRect(x - 3, y + s / 2 - 0.5, s + 6, 1); c.fillRect(x + s / 2 - 0.5, y - 3, 1, s + 6); }
      }
      c.globalAlpha = 1;
    }
    return cv;
  }
  /* sun or moon and the cloud banks, at half size: soft things lose nothing by being stretched */
  function paintCel(th, r) {
    const cw = 1920, ch = 330, hz = 300, cv = canvas(cw, ch), c = cv.getContext('2d'), o = th.orb;
    const puffs = [];
    for (let k = 0; k < th.cloud[2]; k++) {
      const cx = r() * cw, alt = Math.pow(r(), 1.5) * 230, cy = hz - 14 - alt, len = 70 + r() * 240, thick = 4 + alt * 0.06 + r() * 8, n = 8 + Math.floor(r() * 7);
      for (let i = 0; i < n; i++) { const t = (i + r() * 0.6) / n; puffs.push([cx + (t - 0.5) * len, cy + (r() - 0.5) * thick * 0.7, len * (0.1 + r() * 0.1), thick * (0.5 + r() * 0.6), alt]); }
    }
    for (const dx of [-cw, 0, cw]) {
      if (o.kind) {
        const x = o.x * cw + dx, y = hz - o.y / 2, R = o.r / 2;
        let gr = c.createRadialGradient(x, y, 0, x, y, R * 11); gr.addColorStop(0, rgba(o.halo, 0.6 * o.a)); gr.addColorStop(0.25, rgba(o.halo, 0.24 * o.a)); gr.addColorStop(1, rgba(o.halo, 0));
        c.fillStyle = gr; c.fillRect(x - R * 11, y - R * 11, R * 22, R * 22);
        if (y - R < hz) {
          c.save(); c.beginPath(); c.rect(x - R * 2, 0, R * 4, hz); c.clip();
          gr = c.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, '#fffdf2'); gr.addColorStop(0.7, css(o.col)); gr.addColorStop(1, rgba(o.col, 0.92));
          c.fillStyle = gr; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill();
          if (o.kind === 2) { c.fillStyle = 'rgba(120,124,150,0.22)'; for (const q of [[-0.3, -0.2, 0.3], [0.25, 0.3, 0.22], [0.2, -0.4, 0.16], [-0.35, 0.4, 0.14]]) { c.beginPath(); c.arc(x + q[0] * R, y + q[1] * R, q[2] * R, 0, TAU); c.fill(); } }
          c.restore();
        }
      }
    }
    try { c.filter = 'blur(2.5px)'; } catch (e) { /* hard-edged clouds where filters are missing */ }
    for (const dx of [-cw, 0, cw]) { c.fillStyle = rgba(th.cloud[0], 0.8); for (const p of puffs) { c.beginPath(); c.ellipse(p[0] + dx, p[1], p[2], p[3], 0, 0, TAU); c.fill(); } }
    for (const dx of [-cw, 0, cw]) for (const p of puffs) {
      const near = o.kind === 1 ? Math.max(0, 1 - Math.abs(p[0] + dx - o.x * cw) / 900) : 0.5;
      c.fillStyle = rgba(th.cloud[1], (0.25 + near * 0.6) * (1 - p[4] / 420)); c.beginPath(); c.ellipse(p[0] + dx, p[1] + p[3] * 0.5, p[2] * 0.9, p[3] * 0.42, 0, 0, TAU); c.fill();
    }
    try { c.filter = 'none'; } catch (e) { /* ignore */ }
    return cv;
  }
  /* a mountain or hill range with sunlit faces and optional snow. Returns its height function for planting on. */
  function paintRange(c, w, h, r, o) {
    const step = 4, n = Math.round(w / step), line = ridgeLine(r, n, o.oct, o.ridged), ys = new Float32Array(n);
    for (let i = 0; i < n; i++) { let v = line[i]; if (o.flat) v = clamp(v * o.flat, -1, 0.5) + line[(i * 7) % n] * 0.03; ys[i] = o.base - v * o.amp; }
    const Y = i => ys[((i % n) + n) % n];
    const gr = c.createLinearGradient(0, o.base - o.amp, 0, h); gr.addColorStop(0, css(o.col)); gr.addColorStop(1, css(o.col2 || o.col));
    c.fillStyle = gr; c.beginPath(); c.moveTo(0, h); for (let i = 0; i <= n; i++) c.lineTo(i * step, Y(i)); c.lineTo(w, h); c.closePath(); c.fill();
    const sd = o.side || 1;
    for (let i = 0; i < n; i++) {
      if (!(Y(i) < Y(i - 1) && Y(i) <= Y(i + 1))) continue;
      let j = i; while (Math.abs(j - i) < 110 && Y(j + sd) >= Y(j)) j += sd;
      const span = Math.abs(j - i), drop = Y(j) - Y(i);
      if (span < 4 || drop < 6) continue;
      const zig = []; for (let k = 1; k < 9; k++) zig.push((r() - 0.5) * Math.min(26, span * step * 0.3));
      for (const dx of [-w, 0, w]) {
        if (o.lit) {
          c.beginPath(); c.moveTo(i * step + dx, Y(i));
          for (let k = i; k !== j + sd; k += sd) c.lineTo(k * step + dx, Y(k));
          for (let k = 8; k >= 1; k--) { const t = k / 9; c.lineTo(i * step + dx + (j - i) * step * t * t + zig[k - 1], Y(i) + drop * t + (k % 2 ? 5 : -3)); }
          c.closePath();
          const lg = c.createLinearGradient(0, Y(i), 0, Y(j)); lg.addColorStop(0, rgba(o.lit, o.litA || 0.9)); lg.addColorStop(1, rgba(o.lit, 0.12));
          c.fillStyle = lg; c.fill();
        }
        if (o.snow && Y(i) < o.snowY) {
          const cap = Math.min(70, (o.snowY - Y(i)) * 0.9); let a = i, b = i;
          while (i - a < 60 && Y(a - 1) < Y(i) + cap) a--; while (b - i < 60 && Y(b + 1) < Y(i) + cap) b++;
          c.beginPath(); c.moveTo(a * step + dx, Y(a)); for (let k = a; k <= b; k++) c.lineTo(k * step + dx, Y(k));
          const m = Math.max(3, Math.round((b - a) / 3)); for (let k = 1; k < m; k++) { const t = k / m; c.lineTo(b * step + dx + (a - b) * step * t, Y(i) + cap * (k % 2 ? 0.55 : 1.1) + Math.sin(k * 7.3 + i) * 6); }
          c.closePath(); c.fillStyle = css(o.snow[0]); c.fill();
          c.beginPath(); c.moveTo(i * step + dx, Y(i)); const e = sd > 0 ? b : a; for (let k = i; k !== e + sd; k += sd) c.lineTo(k * step + dx, Y(k));
          c.lineTo(e * step + dx - sd * 14, Y(i) + cap * 0.8); c.lineTo(i * step + dx + sd * 6, Y(i) + cap * 0.5); c.closePath(); c.fillStyle = css(o.snow[1]); c.fill();
        }
      }
    }
    return x => Y(Math.round(x / step));
  }
  function paintTrees(c, w, r, o) {
    for (let x = 0; x < w; x += o.gap * (0.4 + r() * 1.2)) {
      const hh = lerp(o.hMin, o.hMax, r() * r()), by = (o.Y ? o.Y(x) : o.base) + 4, ww = hh * (0.3 + r() * 0.14), col = css(mul(o.col, 0.85 + r() * 0.3)), kind = o.kind === 'mix' ? (r() < 0.5 ? 'fir' : 'round') : o.kind;
      for (const dx of [-w, 0, w]) {
        c.fillStyle = col; const X = x + dx;
        if (kind === 'fir') { for (let k = 0; k < 4; k++) { const t = k / 4; c.beginPath(); c.moveTo(X - ww * (1 - t * 0.7) / 2, by - hh * t * 0.72); c.lineTo(X, by - hh * (t * 0.72 + 0.42)); c.lineTo(X + ww * (1 - t * 0.7) / 2, by - hh * t * 0.72); c.fill(); } if (o.snow) { c.fillStyle = css(o.snow); c.beginPath(); c.moveTo(X - ww * 0.12, by - hh * 0.82); c.lineTo(X, by - hh * 0.96); c.lineTo(X + ww * 0.14, by - hh * 0.8); c.fill(); } }
        else if (kind === 'round') { c.fillRect(X - 2, by - hh * 0.5, 4, hh * 0.5); c.beginPath(); c.ellipse(X, by - hh * 0.66, ww * 0.9, hh * 0.36, 0, 0, TAU); c.fill(); }
        else if (kind === 'cactus') { c.fillRect(X - 3, by - hh, 6, hh); c.fillRect(X - 12, by - hh * 0.62, 10, 4); c.fillRect(X - 13, by - hh * 0.8, 4, hh * 0.2); c.fillRect(X + 3, by - hh * 0.5, 10, 4); c.fillRect(X + 10, by - hh * 0.72, 4, hh * 0.24); }
        else { c.beginPath(); c.ellipse(X, by - hh * 0.4, ww * 1.6, hh * 0.5, 0, 0, TAU); c.fill(); }
      }
    }
  }
  function paintSkyline(c, w, r, o) {
    for (let x = 0; x < w;) {
      const bw = 46 + r() * (o.wide || 110), bh = lerp(o.hMin, o.hMax, r() * r());
      if (r() < (o.gapP || 0.1)) { x += bw * 0.6; continue; }
      const wins = [], step = o.cell || 9, top = o.base - bh;
      for (let wy = top + 8; wy < o.base - 8; wy += step + 3) for (let wx = 5; wx < bw - 7; wx += step) if (r() < o.lit) wins.push([wx, wy, r() < 0.72 ? 0 : 1, 0.35 + r() * 0.6]);
      const stepTop = r() < 0.3 ? bw * 0.25 : 0, mast = r() < 0.18, col = css(mul(o.col, 0.86 + r() * 0.28));
      for (const dx of [-w, 0, w]) {
        const X = x + dx; c.fillStyle = col; c.fillRect(X, top, bw, bh + 8);
        if (stepTop) c.fillRect(X + stepTop, top - 14, bw - stepTop * 2, 16);
        if (mast) { c.fillRect(X + bw * 0.5 - 1, top - 40, 2, 40); c.fillStyle = 'rgba(255,70,60,0.9)'; c.fillRect(X + bw * 0.5 - 2, top - 43, 4, 4); }
        for (const q of wins) { c.fillStyle = q[2] ? rgba(o.cool || [170, 200, 230], q[3] * o.winA) : rgba(o.warm || [255, 196, 120], q[3] * o.winA); c.fillRect(X + q[0], q[1], step - 4, 4); }
      }
      x += bw + r() * 5;
    }
  }
  function paintLayers(th, r) {
    const id = th.id, out = [], hzc = th.sky[th.sky.length - 1], dk = mix(th.g[0], [30, 28, 52], 0.45), TW = 2560;
    const layer = (h, k, fn) => { const cv = canvas(TW, h), c = cv.getContext('2d'); fn(c, h); out.push({ img: cv, h, k }); };
    const haze = (c, h, col, a0, a1) => { c.globalCompositeOperation = 'source-atop'; const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, rgba(col, a0)); g.addColorStop(1, rgba(col, a1)); c.fillStyle = g; c.fillRect(0, 0, TW, h); c.globalCompositeOperation = 'source-over'; };
    const warm = th.orb.kind === 1 ? mix(th.orb.col, th.orb.halo, 0.5) : [200, 210, 240];
    if (id === 'coast') {
      layer(220, 0.3, (c, h) => {
        const far = mix(dk, th.sky[2], 0.6);
        paintRange(c, TW, h, r, { base: 176, amp: 34, oct: [[1, 1], [2, 0.6], [5, 0.3], [11, 0.12]], col: far, lit: mix(far, warm, 0.4), side: -1 });
        for (let k = 0; k < 7; k++) { const x = r() * TW, hh = 26 + r() * 70, ww = 14 + r() * 26; for (const dx of [-TW, 0, TW]) { c.fillStyle = css(mul(far, 0.86)); c.beginPath(); c.moveTo(x + dx - ww, h); c.lineTo(x + dx - ww * 0.5, h - hh * 0.8); c.lineTo(x + dx + ww * 0.1, h - hh); c.lineTo(x + dx + ww * 0.7, h - hh * 0.6); c.lineTo(x + dx + ww, h); c.fill(); } }
        haze(c, h, th.sky[3], 0.04, 0.34);
        c.fillStyle = css(mul(far, 0.8)); c.fillRect(1500, 110, 7, 70); c.fillStyle = '#ffe2a8'; c.fillRect(1499, 104, 9, 6);
      });
      layer(150, 0.6, (c, h) => { const m = mix(dk, hzc, 0.3); paintRange(c, TW, h, r, { base: 112, amp: 24, oct: [[2, 1], [3, 0.7], [7, 0.4], [13, 0.2]], col: m, lit: mix(m, warm, 0.3), side: -1, litA: 0.6 }); haze(c, h, th.fog, 0, 0.45); });
      layer(90, 1, (c, h) => { const Y = paintRange(c, TW, h, r, { base: 66, amp: 12, oct: [[3, 1], [7, 0.6], [17, 0.3]], col: mul(dk, 0.9) }); paintTrees(c, TW, r, { Y, gap: 34, hMin: 10, hMax: 40, col: mul(dk, 0.8), kind: 'bush' }); paintTrees(c, TW, r, { Y, gap: 300, hMin: 40, hMax: 80, col: mul(dk, 0.7), kind: 'round' }); haze(c, h, th.fog, 0, 0.25); });
    } else if (id === 'pines') {
      layer(280, 0.3, (c, h) => { const cool = th.sky[3], a = mix(dk, cool, 0.6), b = mix(dk, cool, 0.42); paintRange(c, TW, h, r, { base: 150, amp: 84, oct: [[1, 1], [3, 0.5], [7, 0.25]], col: a, lit: mix(a, hzc, 0.3), litA: 0.5 }); paintRange(c, TW, h, r, { base: 210, amp: 54, oct: [[2, 1], [5, 0.5], [9, 0.25]], col: b }); haze(c, h, cool, 0, 0.4); });
      layer(230, 0.6, (c, h) => { const m = mix(dk, hzc, 0.34); const Y = paintRange(c, TW, h, r, { base: 150, amp: 50, oct: [[2, 1], [5, 0.5], [11, 0.25]], col: m }); paintTrees(c, TW, r, { Y, gap: 13, hMin: 16, hMax: 44, col: m, kind: 'fir' }); haze(c, h, th.fog, 0.05, 0.6); });
      layer(250, 1, (c, h) => { const n = mul(dk, 0.72); const Y = paintRange(c, TW, h, r, { base: 222, amp: 12, oct: [[3, 1], [8, 0.5]], col: n }); paintTrees(c, TW, r, { Y, gap: 30, hMin: 70, hMax: 210, col: n, kind: 'fir' }); haze(c, h, th.fog, 0, 0.3); });
    } else if (id === 'city') {
      layer(330, 0.3, (c, h) => { paintSkyline(c, TW, r, { base: h, hMin: 60, hMax: 290, col: mix([14, 16, 26], hzc, 0.5), lit: 0.07, winA: 0.5, gapP: 0.2 }); haze(c, h, hzc, 0, 0.5); });
      layer(280, 0.6, (c, h) => { paintSkyline(c, TW, r, { base: h, hMin: 50, hMax: 230, col: mix([14, 16, 26], hzc, 0.22), lit: 0.22, winA: 0.85, gapP: 0.12 }); haze(c, h, th.fog, 0, 0.35); });
      layer(150, 1, (c, h) => { paintSkyline(c, TW, r, { base: h, hMin: 26, hMax: 116, col: [12, 13, 20], lit: 0.14, winA: 1, gapP: 0.2, wide: 170 }); paintTrees(c, TW, r, { base: h - 4, gap: 150, hMin: 30, hMax: 64, col: [10, 14, 18], kind: 'round' }); });
    } else if (id === 'desert') {
      const cool = [150, 160, 210];
      layer(260, 0.3, (c, h) => { const a = mix(dk, hzc, 0.6); paintRange(c, TW, h, r, { base: 196, amp: 120, flat: 2.6, oct: [[1, 1], [2, 0.7], [4, 0.4]], col: a, col2: mix(a, hzc, 0.4), lit: mix(a, cool, 0.4), side: -1, litA: 0.7 }); haze(c, h, hzc, 0, 0.5); });
      layer(160, 0.6, (c, h) => { const m = mix(dk, hzc, 0.3); paintRange(c, TW, h, r, { base: 128, amp: 50, flat: 1.8, oct: [[2, 1], [3, 0.7], [7, 0.35]], col: m, lit: mix(m, cool, 0.3), side: -1, litA: 0.6 }); haze(c, h, th.fog, 0, 0.4); });
      layer(90, 1, (c, h) => { const n = mul(dk, 0.8); const Y = paintRange(c, TW, h, r, { base: 72, amp: 9, oct: [[3, 1], [7, 0.6]], col: n }); paintTrees(c, TW, r, { Y, gap: 50, hMin: 8, hMax: 20, col: n, kind: 'bush' }); paintTrees(c, TW, r, { Y, gap: 260, hMin: 30, hMax: 56, col: mul(n, 0.9), kind: 'cactus' }); });
    } else {
      const glow = mix([255, 176, 150], warm, 0.3);
      layer(400, 0.25, (c, h) => { const a = mix(mul(dk, 1.1), hzc, 0.5); paintRange(c, TW, h, r, { base: 250, amp: 150, ridged: true, oct: [[2, 1], [4, 0.6], [9, 0.3], [17, 0.14]], col: a, col2: mix(a, hzc, 0.5), lit: mix(a, glow, 0.6), snow: [mix([190, 196, 224], a, 0.3), mix([255, 226, 210], glow, 0.3)], snowY: 235 }); haze(c, h, hzc, 0, 0.6); });
      layer(240, 0.55, (c, h) => { const m = mix(dk, hzc, 0.26); paintRange(c, TW, h, r, { base: 166, amp: 76, ridged: true, oct: [[3, 1], [5, 0.6], [11, 0.3]], col: m, lit: mix(m, glow, 0.4), litA: 0.7, snow: [mix([170, 176, 204], m, 0.3), mix([240, 220, 214], m, 0.1)], snowY: 150 }); haze(c, h, th.fog, 0, 0.5); });
      layer(130, 1, (c, h) => { const n = mul(dk, 0.85); const Y = paintRange(c, TW, h, r, { base: 96, amp: 16, oct: [[3, 1], [8, 0.6], [15, 0.3]], col: n, lit: mix(n, [220, 220, 236], 0.5), litA: 0.5 }); paintTrees(c, TW, r, { Y, gap: 120, hMin: 30, hMax: 84, col: mul(n, 0.8), kind: 'fir', snow: [200, 204, 222] }); haze(c, h, th.fog, 0, 0.2); });
    }
    return out;
  }

  /* ---------- surface textures: translucent marks laid over the flat road and ground colours ---------- */
  const BAND = 32, BANDS = 8, RTW = 1024, GTW = 1024;
  /* draw fn at (x, y) and again wrapped, so the tile joins with itself */
  function wrapped(tw, thh, x, y, fn) { fn(x, y); fn(x - tw, y); fn(x, y - thh); fn(x - tw, y - thh); }
  function paintRoadTex(th, r) {
    const hh = BAND * BANDS, cv = canvas(RTW, hh), c = cv.getContext('2d'), id = th.id, wet = th.wet;
    for (let lane = 0; lane < 3; lane++) for (const k of [-0.2, 0.2]) { const x = RTW * ((lane + 0.5) / 3 + k / 3); const g = c.createLinearGradient(x - 34, 0, x + 34, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,' + (wet ? 0.1 : 0.17) + ')'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x - 34, 0, 68, hh); }
    for (let i = 0; i < 3400; i++) { const x = r() * RTW, y = r() * hh, d = r() < 0.62; c.fillStyle = d ? 'rgba(0,0,0,' + (0.08 + r() * 0.2) + ')' : 'rgba(255,255,255,' + (0.03 + r() * 0.1) + ')'; wrapped(RTW, hh, x, y, (a, b) => c.fillRect(a, b, 1 + r() * 2.5, 1 + r() * 1.5)); }
    try { c.filter = 'blur(3px)'; } catch (e) { /* ignore */ }
    for (let i = 0; i < 9; i++) { const x = r() * (RTW - 200), y = r() * hh, w = 60 + r() * 150, h2 = 20 + r() * 50; c.fillStyle = r() < 0.6 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.05)'; wrapped(RTW, hh, x, y, (a, b) => c.fillRect(a, b, w, h2)); }
    if (id === 'desert' || id === 'peak') for (const e of [0, 1]) { const g = c.createLinearGradient(e ? RTW : 0, 0, e ? RTW - 150 : 150, 0); g.addColorStop(0, id === 'peak' ? 'rgba(230,234,244,0.4)' : 'rgba(190,150,120,0.34)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(e ? RTW - 150 : 0, 0, 150, hh); }
    try { c.filter = 'none'; } catch (e) { /* ignore */ }
    const cracks = id === 'desert' ? 16 : id === 'city' ? 4 : 8;
    c.strokeStyle = 'rgba(0,0,0,0.34)'; c.lineWidth = 1.3;
    for (let i = 0; i < cracks; i++) { let x = r() * RTW, y = r() * hh * 0.5; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (r() - 0.5) * 60; y += 6 + r() * 14; c.lineTo(x, y); } c.stroke(); }
    if (id === 'city') for (let i = 0; i < 3; i++) { c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(RTW * (0.2 + r() * 0.6), r() * hh, 26, 7, 0, 0, TAU); c.fill(); }
    c.fillStyle = 'rgba(0,0,0,0.22)'; for (const k of [1, 2]) for (let y = 0; y < hh; y += 40) c.fillRect(RTW * k / 3 + 9, y + r() * 10, 1.5, 18 + r() * 14);
    // fade the outer edges so the overlay never shows a stepped edge against the kerb
    c.globalCompositeOperation = 'destination-out';
    for (const e of [0, 1]) { const g = c.createLinearGradient(e ? RTW : 0, 0, e ? RTW - 26 : 26, 0); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(e ? RTW - 26 : 0, 0, 26, hh); }
    return cv;
  }
  function paintGround(th, r, coarse) {
    const hh = BAND * BANDS, tile = canvas(GTW, hh), c = tile.getContext('2d'), id = th.id, k = coarse ? 2.2 : 1;
    const dab = (n, fn) => { for (let i = 0; i < n; i++) wrapped(GTW, hh, r() * GTW, r() * hh, fn); };
    try { c.filter = 'blur(' + (coarse ? 5 : 3) + 'px)'; } catch (e) { /* ignore */ }
    dab(coarse ? 30 : 46, (x, y) => { c.fillStyle = 'rgba(0,0,0,' + (0.1 + r() * 0.12) + ')'; c.beginPath(); c.ellipse(x, y, (20 + r() * 50) * k, (6 + r() * 14) * k, 0, 0, TAU); c.fill(); });
    dab(coarse ? 20 : 34, (x, y) => { c.fillStyle = 'rgba(255,255,255,' + (0.03 + r() * 0.05) + ')'; c.beginPath(); c.ellipse(x, y, (16 + r() * 40) * k, (5 + r() * 10) * k, 0, 0, TAU); c.fill(); });
    if (id === 'peak') dab(coarse ? 46 : 60, (x, y) => { c.fillStyle = 'rgba(226,230,244,' + (0.45 + r() * 0.4) + ')'; c.beginPath(); c.ellipse(x, y, (22 + r() * 70) * k, (6 + r() * 12) * k, 0, 0, TAU); c.fill(); });
    try { c.filter = 'none'; } catch (e) { /* ignore */ }
    if (id === 'coast' || id === 'pines') {
      const lightC = id === 'coast' ? '196,170,110' : '120,160,130';
      dab(coarse ? 2600 : 5200, (x, y) => { const d = r() < 0.6; c.fillStyle = d ? 'rgba(0,0,0,' + (0.12 + r() * 0.2) + ')' : 'rgba(' + lightC + ',' + (0.08 + r() * 0.16) + ')'; c.fillRect(x, y, (1 + r() * 1.6) * k, (2 + r() * 5) * k); });
      if (id === 'pines') dab(120, (x, y) => { c.fillStyle = 'rgba(150,120,80,0.16)'; c.fillRect(x, y, 5 * k, 2 * k); });
    } else if (id === 'city') {
      c.fillStyle = 'rgba(0,0,0,0.36)'; const cell = coarse ? 128 : 64;
      for (let x = 0; x < GTW; x += cell) c.fillRect(x, 0, coarse ? 3 : 2, hh);
      for (let y = 0; y < hh; y += BAND * (coarse ? 2 : 1)) c.fillRect(0, y, GTW, 2);
      dab(1500, (x, y) => { c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(170,190,230,0.07)'; c.fillRect(x, y, 1 + r() * 2, 1 + r() * 2); });
      for (let i = 0; i < 26; i++) { c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(Math.floor(r() * GTW / cell) * cell + 2, Math.floor(r() * BANDS) * BAND + 2, cell - 2, BAND - 2); }
    } else if (id === 'desert') {
      dab(coarse ? 1500 : 3000, (x, y) => { const d = r() < 0.5; c.fillStyle = d ? 'rgba(0,0,0,' + (0.1 + r() * 0.16) + ')' : 'rgba(230,190,150,' + (0.05 + r() * 0.1) + ')'; c.fillRect(x, y, (1 + r() * 3) * k, (1 + r() * 2) * k); });
      c.strokeStyle = 'rgba(230,196,160,0.1)'; c.lineWidth = 1.5 * k;
      dab(coarse ? 60 : 120, (x, y) => { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 30 * k, y - 5 * k, x + 60 * k, y); c.quadraticCurveTo(x + 90 * k, y + 5 * k, x + 120 * k, y); c.stroke(); });
      dab(coarse ? 30 : 60, (x, y) => { c.fillStyle = 'rgba(30,40,34,0.3)'; c.beginPath(); c.ellipse(x, y, 5 * k, 2.4 * k, 0, 0, TAU); c.fill(); });
    } else {
      dab(coarse ? 1400 : 2800, (x, y) => { const d = r() < 0.6; c.fillStyle = d ? 'rgba(0,0,0,' + (0.1 + r() * 0.2) + ')' : 'rgba(240,240,250,' + (0.08 + r() * 0.14) + ')'; c.fillRect(x, y, (1 + r() * 3) * k, (1 + r() * 2) * k); });
    }
    const cv = canvas(GTW * 2, hh), c2 = cv.getContext('2d'); c2.drawImage(tile, 0, 0); c2.drawImage(tile, GTW, 0);
    return cv;
  }
  /* colours for every distance from the eye, already carrying the haze: no per-frame mixing or strings */
  function buildTab(th, tunnel) {
    const T = { g1: [], g2: [], r1: [], r2: [], k1: [], k2: [], sh: [], ln: [], wa: [], vo: [], fm: [], cl: [], wl: [[[], []], [[], []], [[], []], [[], []], [[], []]], dash: [] };
    const tl = [255, 176, 96], fogc = tunnel ? mul(th.ceil, 0.8) : th.fog, roadFog = !tunnel && th.sheen ? th.sheen : fogc;
    for (let n = 0; n <= DRAW; n++) {
      const t = clamp((n / DRAW - 0.04) / 0.96, 0, 1), f = (tunnel ? 0.9 : th.fogK) * Math.pow(t, 1.25);
      const hl = th.night * Math.pow(Math.max(0, 1 - n / 34), 1.6) * 0.75;      // the player's own headlights
      const fogged = (c, fc, kf) => { let o = c; if (tunnel) o = mix(mul(c, 0.82), tl, 0.12); if (hl > 0) o = [o[0] * (1 + hl * 1.1) + hl * 22, o[1] * (1 + hl * 1.05) + hl * 20, o[2] * (1 + hl * 0.9) + hl * 14]; return css(mix(o, fc || fogc, Math.min(1, f * (kf || 1)))); };
      T.g1.push(fogged(th.g[0])); T.g2.push(fogged(th.g[1]));
      T.r1.push(fogged(th.road[0], roadFog)); T.r2.push(fogged(th.road[1], roadFog));
      T.k1.push(fogged(th.kerb[0])); T.k2.push(fogged(th.kerb[1])); T.sh.push(fogged(th.sh));
      T.ln.push(fogged(th.line, roadFog, 0.9)); T.dash.push(fogged(mix(th.line, th.road[0], 0.12), roadFog, 0.9));
      T.wa.push(fogged(th.water, th.orb.kind === 1 ? mix(fogc, th.orb.halo, 0.35) : fogc)); T.vo.push(css(mix(th.vo, fogc, f * 0.5))); T.fm.push(fogged(th.foam));
      T.cl.push(fogged(th.ceil));
      for (let k = 0; k < 5; k++) { T.wl[k][0].push(fogged(th.walls[k][0])); T.wl[k][1].push(fogged(th.walls[k][1])); }
    }
    return T;
  }

  /* ---------- small shared sprites ---------- */
  let SHADOW = null, POOL = null;
  const TINTS = {};
  function soft(col, a) {   // a soft round puff in one colour: smoke, dust, spray
    const key = css(col) + a; let s = TINTS[key];
    if (!s) { s = TINTS[key] = canvas(64, 64); const c = s.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, rgba(col, a)); g.addColorStop(0.5, rgba(col, a * 0.45)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
    return s;
  }
  function streak(col, a) {   // a light's long reflection on wet tarmac
    const key = 's' + css(col) + a; let s = TINTS[key];
    if (!s) { s = TINTS[key] = canvas(32, 128); const c = s.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, rgba(col, a)); g.addColorStop(0.3, rgba(col, a * 0.4)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(0, 0, 32, 128); c.globalCompositeOperation = 'destination-in'; const m = c.createLinearGradient(0, 0, 32, 0); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(0.5, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = m; c.fillRect(0, 0, 32, 128); }
    return s;
  }
  function shared() {
    if (SHADOW) return;
    SHADOW = canvas(256, 64); let c = SHADOW.getContext('2d'); c.scale(1, 0.25); let g = c.createRadialGradient(128, 128, 20, 128, 128, 128); g.addColorStop(0, 'rgba(0,0,0,0.6)'); g.addColorStop(0.6, 'rgba(0,0,0,0.4)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
    POOL = canvas(512, 256); c = POOL.getContext('2d'); c.scale(1, 0.5);
    for (const x of [200, 312]) { g = c.createRadialGradient(x, 300, 10, x, 256, 250); g.addColorStop(0, 'rgba(255,236,200,0.5)'); g.addColorStop(0.4, 'rgba(255,226,180,0.2)'); g.addColorStop(1, 'rgba(255,220,170,0)'); c.fillStyle = g; c.fillRect(0, 0, 512, 512); }
  }
  /* a tile of streaks for rain, snow or blown dust */
  function paintWeather(kind, r) {
    const cv = canvas(1024, 1024), c = cv.getContext('2d');
    if (kind === 'rain') { c.strokeStyle = 'rgba(200,216,240,0.5)'; c.lineCap = 'round'; for (let i = 0; i < 520; i++) { const x = r() * 1024, y = r() * 1024, l = 26 + r() * 50; c.globalAlpha = 0.25 + r() * 0.6; c.lineWidth = 1 + r() * 1.2; wrapped(1024, 1024, x, y, (a, b) => { c.beginPath(); c.moveTo(a, b); c.lineTo(a - l * 0.18, b + l); c.stroke(); }); } }
    else if (kind === 'snow') { for (let i = 0; i < 300; i++) { const x = r() * 1024, y = r() * 1024, s = 1.5 + r() * 3; c.fillStyle = 'rgba(240,244,255,' + (0.3 + r() * 0.6) + ')'; wrapped(1024, 1024, x, y, (a, b) => { c.beginPath(); c.arc(a, b, s, 0, TAU); c.fill(); }); } }
    else { c.lineCap = 'round'; for (let i = 0; i < 260; i++) { const x = r() * 1024, y = r() * 1024, l = 60 + r() * 160; c.strokeStyle = 'rgba(214,170,130,' + (0.08 + r() * 0.2) + ')'; c.lineWidth = 1 + r() * 3; wrapped(1024, 1024, x, y, (a, b) => { c.beginPath(); c.moveTo(a, b); c.lineTo(a + l, b + l * 0.06); c.stroke(); }); } }
    return cv;
  }
  function paintFog(col) {
    const cv = canvas(4, 270), c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 270), hz = HOR / H;
    g.addColorStop(0, rgba(col, 0.3)); g.addColorStop(Math.max(0, hz - 0.16), rgba(col, 0.7)); g.addColorStop(hz, rgba(col, 1)); g.addColorStop(Math.min(1, hz + 0.14), rgba(col, 0.86)); g.addColorStop(1, rgba(col, 0.1));
    c.fillStyle = g; c.fillRect(0, 0, 4, 270);
    return cv;
  }

  /* ================= cars ================= */
  const VU = 232;   // world units to a metre for vehicles
  const CARS = [
    { id: 'solane', name: 'Solane 2.0', kind: 'Coupe', shape: 'coupe', paint: '#b4492f', top: 1, acc: 1, grip: 1, boost: 1, need: 0, blurb: 'An honest coupe. Balanced and forgiving, happy on any road.' },
    { id: 'ardent', name: 'Ardent R', kind: 'Hot hatch', shape: 'hatch', paint: '#3a7c84', top: 0.965, acc: 1.22, grip: 1.28, boost: 0.9, need: 7, blurb: 'Short, eager and glued down. Loses a little at the very top end.' },
    { id: 'longreach', name: 'Longreach', kind: 'Grand tourer', shape: 'wagon', paint: '#c7b78c', two: '#5a4a44', top: 1.05, acc: 0.88, grip: 0.9, boost: 1.4, need: 18, blurb: 'Heavy and slow to turn, but it cruises faster and its boost lasts.' },
    { id: 'nocturne', name: 'Nocturne V12', kind: 'Wedge', shape: 'wedge', paint: '#30323e', stripe: '#d99a4a', top: 1.1, acc: 1.14, grip: 1.08, boost: 1.1, need: -1, blurb: 'The reward for the whole road. Fastest of all, and it knows it.' }
  ];
  const PAINTS = { ivory: [190, 182, 162], slate: [74, 94, 122], moss: [88, 106, 84], rust: [152, 76, 56], mustard: [178, 142, 72], coal: [70, 72, 80], teal: [62, 112, 114], wine: [122, 62, 72], white: [206, 206, 204], silver: [150, 154, 162] };
  const RIVALS = [['Vale', 'wedge', [198, 82, 60]], ['Okoro', 'coupe', [222, 176, 72]], ['Ines', 'hatch', [84, 142, 152]], ['Tamsin', 'sedan', [150, 98, 160]], ['Brandt', 'coupe', [210, 210, 204]]];
  function vsp(m, L, px, o) { const sp = sprite(m, Object.assign({ L, s: px, pitch: 0.17, persp: 13, sym: true, pad: 2 }, o || {})); sp.ww = sp.img.width / px * VU; sp.wh = sp.img.height / px * VU; return sp; }
  function buildTraffic(th) {
    const L = th.LV, P = PAINTS, car = (shape, paint, extra) => ({ sp: vsp(carModel(Object.assign({}, SHAPE[shape], extra || {}), paint, false), L, 150), w: 0.27, v: [0.34, 0.56] });
    const van = (paint, o) => ({ sp: vsp(vanModel(paint, o || {}), L, 140), w: 0.3, v: [0.32, 0.5] });
    const truck = (cargo, o) => ({ sp: vsp(truckModel(cargo, o || {}), L, 104), w: 0.37, v: [0.28, 0.42], big: 1 });
    const bus = (paint, band) => ({ sp: vsp(busModel(paint, band), L, 104), w: 0.38, v: [0.28, 0.4], big: 1 });
    const id = th.id;
    if (id === 'coast') return [car('sedan', P.ivory), car('hatch', P.teal), car('sedan', P.rust), van(P.ivory, { stripe: P.moss, box: 1 }), car('suv', P.moss), car('hatch', P.mustard), car('wagon', P.slate)];
    if (id === 'pines') return [car('suv', P.coal), car('pickup', P.rust), car('sedan', P.slate), car('hatch', P.ivory), truck(null, { logs: 1, cab: P.moss }), van(P.moss), truck(null, { logs: 1, cab: P.rust })];
    if (id === 'city') return [car('sedan', P.mustard, { sign: 1 }), car('sedan', P.coal), car('hatch', P.slate), bus(P.ivory, P.teal), truck([120, 124, 132], { cab: P.white }), van(P.white), car('sedan', P.wine), car('sedan', P.mustard, { sign: 1 }), car('wagon', P.silver)];
    if (id === 'desert') return [car('pickup', P.mustard), truck(P.silver, { tank: 1, cab: P.rust }), car('sedan', P.rust), car('suv', P.ivory), truck([150, 120, 100], { cab: P.ivory }), car('pickup', P.slate)];
    return [car('suv', P.slate), van(P.ivory, { stripe: P.wine, box: 1 }), car('hatch', P.wine), car('sedan', P.ivory), car('pickup', P.moss), bus(P.silver, P.wine), car('wagon', P.coal)];
  }
  function playerSprites(A, carDef) {
    let p = A.player[carDef.id];
    if (!p) {
      const P = Object.assign({}, SHAPE[carDef.shape]); if (carDef.two) P.two = hex(carDef.two); if (carDef.stripe) P.stripe = hex(carDef.stripe);
      p = A.player[carDef.id] = { run: [], brake: [] };
      for (const b of [0, 1]) { const m = carModel(P, hex(carDef.paint), !!b); for (let k = -2; k <= 2; k++) (b ? p.brake : p.run).push(sprite(m, { L: A.th.LV, s: 180, yaw: k * 0.1, pitch: 0.2, persp: 10, pad: 4 })); }
    }
    return p;
  }
  /* a studio-lit portrait of a car for the garage card */
  const PORTRAIT = {};
  function portrait(carDef) {
    if (!PORTRAIT[carDef.id]) {
      const P = Object.assign({}, SHAPE[carDef.shape]); if (carDef.two) P.two = hex(carDef.two); if (carDef.stripe) P.stripe = hex(carDef.stripe);
      PORTRAIT[carDef.id] = sprite(carModel(P, hex(carDef.paint), false), { L: { amb: [0.3, 0.3, 0.36], sky: [0.22, 0.22, 0.27], key: [0.62, 0.56, 0.48], dir: n3(-0.6, 0.6, -0.5), rim: [0.3, 0.26, 0.2], glassTop: [150, 170, 200], glassBot: [26, 30, 44] }, s: 128, yaw: 2.3, pitch: 0.24, persp: 14, pad: 4 });
    }
    return PORTRAIT[carDef.id];
  }

  /* ================= art sets: everything one hour of one region needs, built once and kept ================= */
  const ART = [];
  const fontsReady = () => { try { return document.fonts.check('700 20px "Chakra Petch"') && document.fonts.check('800 20px Unbounded'); } catch (e) { return true; } };
  function getArt(st) {
    const key = st.reg + '|' + (st.dark || 0);
    let A = ART.find(a => a.key === key);
    if (A) { ART.splice(ART.indexOf(A), 1); ART.push(A); }
    else { A = buildArt(st, key); ART.push(A); if (ART.length > 3) ART.shift(); }
    if (!A.fontOk) { textSprites(A); A.fontOk = fontsReady(); }
    return A;
  }
  function buildArt(st, key) {
    shared();
    const reg = REG[st.reg], th = themeFor(reg, st), r = rng(4000 + st.reg * 131), A = { key, th, reg, fontOk: false, player: {} };
    A.sky = paintSky(th, r); A.cel = paintCel(th, r); A.layers = paintLayers(th, r);
    A.tab = buildTab(th, false); A.tabT = buildTab(th, true);
    A.roadTex = paintRoadTex(th, r); A.gd = paintGround(th, r, false); A.gm = paintGround(th, r, true);
    A.fog = paintFog(th.id === 'desert' ? mix(th.fog, [150, 112, 90], 0.5) : mix(th.fog, th.sky[th.sky.length - 1], 0.25));
    A.sp = buildSprites(th, r); A.traffic = buildTraffic(th);
    A.glint = css(mix(typeof th.orb.halo === 'string' ? hex(th.orb.halo) : th.orb.halo || [255, 220, 170], [255, 240, 210], 0.5)); A.wire = rgba([20, 20, 26], 0.7);
    A.rivals = RIVALS.map(q => ({ sp: vsp(carModel(SHAPE[q[1]], q[2], false), th.LV, 150), w: 0.27, name: q[0] }));
    return A;
  }
  function buildSprites(th, r) {
    const L = th.L, id = th.id, on = th.lampsOn, S = (m, o) => sprite(m, Object.assign({ L, s: 0.3, maxH: 540, maxW: 720, pitch: 0.05 }, o || {})), both = s => [s, flipped(s)];
    const sp = { tree: [], bush: [], tuft: [], rock: [], big: [], hut: [], extra: [] };
    sp.post = both(S(mPost(th.night > 0.3), { s: 0.36 }));
    sp.lamp = both(S(mLamp({ on, col: th.lamp, h: id === 'city' ? 2300 : 1900, arm: id === 'city' ? 800 : 560 }), { yaw: -0.2, maxH: 620 }));
    sp.chev = [S(mChevron(1, th.night > 0.3)), S(mChevron(-1, th.night > 0.3))];
    sp.cone = S(mCone(), { s: 0.42 });
    sp.pylon = S(mPylon(), { maxH: 640, maxW: 1100, s: 0.2 });
    sp.roadRock = [S(mRock(r, id === 'desert' ? SAND : ROCK, 150, 120, 140), { s: 0.42 }), S(mRock(r, id === 'desert' ? SAND : ROCK, 110, 150, 120), { s: 0.42 })];
    if (id === 'coast') {
      for (let k = 0; k < 3; k++) sp.tree.push(S(mCypress(r)));
      for (let k = 0; k < 2; k++) sp.bush.push(S(mBush(r, [70, 88, 58], [112, 114, 66])));
      sp.tuft.push(S(mTuft(r, [122, 118, 72], [166, 144, 86], { n: 16, h: 460, sp: 260, plume: [216, 198, 162] })), S(mTuft(r, [116, 120, 74], [160, 150, 90], { n: 20, h: 300, sp: 320, lean: 80 })), S(mTuft(r, [122, 118, 72], [166, 144, 86], { n: 12, h: 520, sp: 200, plume: [222, 206, 172] })));
      sp.rock.push(S(mRock(r, [130, 118, 114], 270, 190, 240)), S(mRock(r, [122, 112, 110], 200, 240, 200, { more: 1 })));
      sp.big.push(S(mRock(r, [116, 104, 104], 430, 900, 420, { lvl: 1, jit: 0.36, more: 1 }), { maxH: 560 }), S(mRock(r, [110, 100, 102], 620, 520, 500, { lvl: 1, jit: 0.4 }), { maxH: 420 }));
      sp.hut.push(both(S(mHut(r, { w: 1100, d: 1300, h: 700, wall: PLANK, roof: [96, 66, 60], stilts: 260, lit: on }), { yaw: -0.5 })), both(S(mHut(r, { w: 760, d: 800, h: 640, wall: [146, 168, 170], roof: [198, 190, 172], lit: false }), { yaw: -0.5 })));
      sp.extra.push(S(mLighthouse(th.night > 0.2), { maxH: 640, s: 0.22 }));
    } else if (id === 'pines') {
      for (const h of [2300, 2900, 3300, 1800, 2600]) sp.tree.push(S(mFir(r, { h, tiers: h > 2500 ? 6 : 5 }), { maxH: 560 }));
      for (let k = 0; k < 2; k++) sp.tree.push(S(mBirch(r), { maxH: 520 }));
      for (let k = 0; k < 2; k++) sp.bush.push(S(mBush(r, [54, 86, 64], [88, 118, 78])));
      sp.tuft.push(S(mTuft(r, [62, 102, 68], [96, 130, 80], { n: 18, h: 300, sp: 320, lean: 60 })), S(mTuft(r, [70, 104, 66], [110, 132, 78], { n: 14, h: 360, sp: 240 })));
      sp.rock.push(S(mRock(r, [108, 110, 112], 300, 200, 280, { top: [84, 114, 76] })), S(mRock(r, [100, 104, 108], 220, 260, 220, { top: [84, 114, 76], more: 1 })));
      sp.hut.push(both(S(mHut(r, { w: 1200, d: 1100, h: 720, wall: [106, 80, 62], roof: [62, 58, 62], lit: true, chimney: true }), { yaw: -0.5 })));
      sp.extra.push(S(mLogs(r), { yaw: -0.4 }));
    } else if (id === 'city') {
      const T = (w, h, d, col, o) => both(S(mTower(r, Object.assign({ w, h, d, col, lit: 0.34 }, o || {})), { yaw: -0.52, maxH: 640, maxW: 560, s: 0.14, pitch: 0 }));
      sp.hut.push(T(2400, 5600, 2400, [96, 100, 116], { roof: 1 }), T(3000, 3400, 2600, [122, 108, 104], { shop: [96, 200, 190] }), T(2000, 7400, 2000, [84, 92, 112], { roof: 1, lit: 0.26 }), T(3400, 2500, 2800, [110, 112, 120], { shop: [226, 120, 150] }), T(2600, 4500, 2200, [124, 116, 100], { shop: [240, 180, 96], lit: 0.4 }), T(2200, 6200, 2400, [70, 86, 96], { lit: 0.2, roof: 1 }));
      for (let k = 0; k < 2; k++) sp.tree.push(S(mRound(r, { h: 1300, col: [50, 78, 64], col2: [84, 104, 76], n: 3 })));
      sp.bush.push(S(mBush(r, [50, 78, 64], [84, 104, 76], 0.7)));
    } else if (id === 'desert') {
      for (let k = 0; k < 3; k++) sp.tree.push(S(mCactus(r)));
      for (let k = 0; k < 2; k++) sp.tree.push(S(mYucca(r)));
      sp.tree.push(S(mDead(r)));
      for (let k = 0; k < 2; k++) sp.bush.push(S(mBush(r, [100, 106, 86], [134, 128, 98], 0.8)));
      sp.tuft.push(S(mTuft(r, [150, 130, 96], [176, 150, 108], { n: 14, h: 300, sp: 260 })), S(mTuft(r, [128, 122, 92], [166, 150, 108], { n: 10, h: 220, sp: 200 })));
      sp.rock.push(S(mRock(r, SAND, 300, 210, 260)), S(mRock(r, mul(SAND, 0.9), 230, 300, 220, { more: 1 })));
      sp.big.push(S(mRock(r, SAND, 900, 720, 800, { lvl: 1, more: 1, jit: 0.36 }), { maxH: 500 }));
      sp.pole = S(mPole(r));
      sp.extra.push(S(mPump(r), { yaw: 0.3 }));
      sp.hut.push(both(S(mStation(r, true, [240, 150, 90]), { yaw: -0.5, maxW: 760 })));
    } else {
      for (const h of [2100, 2700, 1700]) sp.tree.push(S(mFir(r, { h, snow: 1, col: [52, 76, 72] }), { maxH: 540 }));
      for (let k = 0; k < 2; k++) sp.bush.push(S(mRock(r, [116, 110, 116], 240, 150, 220, { top: SNOW, topK: 0.3 })));
      sp.rock.push(S(mRock(r, [118, 112, 118], 330, 260, 300, { top: SNOW, topK: 0.35 })), S(mRock(r, [110, 104, 112], 260, 330, 250, { top: SNOW, topK: 0.35, more: 1 })));
      for (let k = 0; k < 3; k++) sp.big.push(S(mCliff(r, [112, 104, 112], SNOW), { maxH: 640, s: 0.2 }));
      sp.hut.push(both(S(mHut(r, { w: 1100, d: 900, h: 640, wall: [124, 114, 114], roof: SNOW, lit: true, chimney: true }), { yaw: -0.5 })));
      sp.snowPole = S(mSnowPole(), { s: 0.36 });
      sp.extra.push(S(mObservatory(r), { maxH: 600, maxW: 900, s: 0.2, yaw: -0.3 }));
    }
    return sp;
  }
  /* sprites that carry lettering wait for the arcade's fonts */
  function textSprites(A) {
    const th = A.th, L = th.L, sp = A.sp, night = th.night > 0.3, S = (m, o) => sprite(m, Object.assign({ L, s: 0.3, maxH: 560, maxW: 1100, pitch: 0.03 }, o || {}));
    const set = (k, v) => { if (sp[k]) Object.assign(sp[k], v); else sp[k] = v; };
    const gateText = (txt, col, check) => (c, proj, s) => {
      const a = proj(-ROAD * 0.7, 2470, -78), b = proj(ROAD * 0.7, 2190, -78);
      if (check) { const n = 22, cw = (b[0] - a[0]) / n, chh = (b[1] - a[1]) / 3; for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { c.fillStyle = (i + j) & 1 ? '#e8e2d2' : '#1c1c22'; c.fillRect(a[0] + i * cw, a[1] + j * chh, cw + 0.5, chh + 0.5); } }
      else gfx.text(c, txt, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 2, 190 * s, col, 'center', 'display');
    };
    set('gate', S(mGate(hex('#f2c06a'), night), { post: gateText('CHECKPOINT', '#f2c06a') }));
    set('finish', S(mGate(hex('#e8e2d2'), night), { post: gateText('', '', true) }));
    set('gantry', S(mGate(hex('#8fd0c0'), night), { post: gateText(th.id === 'city' ? 'RING  \u2191   DOCKS  \u2197' : A.reg.name.toUpperCase(), '#bfe6dc') }));
    // a roadside board naming the region, and two hoardings
    const board = (lines, bg, fg) => { const m = mk(); panelOn(m, 1700, 820, 640, bg, { legs: 0.34, e: night ? 0.25 : 0 }); return S(m, { post: (c, proj, s) => { const a = proj(-850, 1460, -14), b = proj(850, 640, -14); c.strokeStyle = fg; c.lineWidth = 3; c.strokeRect(a[0] + 5, a[1] + 5, b[0] - a[0] - 10, b[1] - a[1] - 10); lines.forEach((t, i) => gfx.text(c, t, (a[0] + b[0]) / 2, a[1] + (b[1] - a[1]) * (i + 0.72) / (lines.length + 0.5), (i ? 150 : 190) * s, fg, 'center', 'ui', 700)); } }); };
    const next = REG[(A.reg === REG[4] ? 4 : REG.indexOf(A.reg) + 1)];
    set('board', board([A.reg === REG[4] ? 'SKYBREAK SUMMIT' : next.name.toUpperCase(), A.reg === REG[4] ? 'OBSERVATORY  \u2191' : 'AHEAD  \u2191'], [34, 74, 70], '#e6eee6'));
    const bill = paint => { const m = mk(); panelOn(m, 2700, 1250, 1000, [30, 30, 36], { legs: 0.36, leg: 44, e: night ? 0.3 : 0 }); if (night) m.glow.push({ p: [0, 1625, -40], r: 1500, c: [255, 220, 170], a: 0.16 }); return S(m, { maxW: 820, post: (c, proj, s) => { const a = proj(-1310, 2210, -14), b = proj(1310, 1040, -14); c.save(); c.beginPath(); c.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]); c.clip(); paint(c, a[0], a[1], b[0] - a[0], b[1] - a[1]); c.restore(); } }); };
    set('bill1', bill((c, x, y, w, h) => {
      const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#16303a'); g.addColorStop(1, '#3a2c44'); c.fillStyle = g; c.fillRect(x, y, w, h);
      c.fillStyle = '#e9a25e'; c.beginPath(); c.arc(x + w * 0.2, y + h * 0.56, h * 0.26, 0, TAU); c.fill(); c.fillStyle = '#16303a'; for (let k = 0; k < 4; k++) c.fillRect(x, y + h * (0.5 + k * 0.1), w * 0.4, h * 0.035);
      gfx.text(c, 'DUSK RADIO', x + w * 0.66, y + h * 0.34, h * 0.2, '#f1e6cc', 'center', 'display'); gfx.text(c, '98.3', x + w * 0.66, y + h * 0.62, h * 0.3, '#e9a25e', 'center', 'display'); gfx.text(c, 'all night, all road', x + w * 0.66, y + h * 0.86, h * 0.1, '#b9c9c6', 'center', 'ui', 500);
    }));
    set('bill2', bill((c, x, y, w, h) => {
      c.fillStyle = '#2a1d1a'; c.fillRect(x, y, w, h); c.fillStyle = '#d9b45a'; c.fillRect(x, y + h * 0.8, w, h * 0.04);
      gfx.text(c, 'HALFWAY', x + w * 0.4, y + h * 0.3, h * 0.24, '#f2dca6', 'center', 'display'); gfx.text(c, 'DINER', x + w * 0.4, y + h * 0.58, h * 0.24, '#e07a4a', 'center', 'display');
      c.strokeStyle = '#f2dca6'; c.lineWidth = h * 0.03; c.beginPath(); c.arc(x + w * 0.83, y + h * 0.5, h * 0.17, 0.2, Math.PI - 0.2); c.stroke(); c.beginPath(); c.moveTo(x + w * 0.74, y + h * 0.5); c.lineTo(x + w * 0.92, y + h * 0.5); c.stroke();
      for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(x + w * (0.79 + k * 0.04), y + h * 0.4); c.quadraticCurveTo(x + w * (0.8 + k * 0.04), y + h * 0.33, x + w * (0.79 + k * 0.04), y + h * 0.26); c.stroke(); }
      gfx.text(c, 'pie and coffee until sunrise', x + w * 0.5, y + h * 0.91, h * 0.09, '#b9a88a', 'center', 'ui', 500);
    }));
    // warning triangles
    const warn = kind => S(mSign(3, [232, 222, 196]), { s: 0.36, post: (c, proj, s) => {
      const a = proj(-260, 620, -14), b = proj(260, 620, -14), t = proj(0, 1070, -14), cx = t[0], cy = (a[1] * 2 + t[1]) / 3 + 2 * s, u = (b[0] - a[0]) / 520;
      c.strokeStyle = '#b8402e'; c.lineWidth = 34 * u; c.lineJoin = 'round'; c.beginPath(); c.moveTo(a[0] + 30 * u, a[1] - 16 * u); c.lineTo(b[0] - 30 * u, b[1] - 16 * u); c.lineTo(t[0], t[1] + 44 * u); c.closePath(); c.stroke();
      c.strokeStyle = c.fillStyle = '#22222a'; c.lineWidth = 20 * u; c.lineCap = 'round';
      if (kind === 'fog') for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(cx - (90 - k * 22) * u, cy + (36 - k * 44) * u); c.lineTo(cx + (90 - k * 22) * u, cy + (36 - k * 44) * u); c.stroke(); }
      else if (kind === 'wind') { c.beginPath(); c.moveTo(cx - 90 * u, cy + 20 * u); c.lineTo(cx + 70 * u, cy - 30 * u); c.lineTo(cx + 20 * u, cy - 50 * u); c.moveTo(cx + 70 * u, cy - 30 * u); c.lineTo(cx + 40 * u, cy + 16 * u); c.stroke(); }
      else if (kind === 'ice') for (let k = 0; k < 3; k++) { const an = k * Math.PI / 3; c.beginPath(); c.moveTo(cx - Math.cos(an) * 70 * u, cy - 8 * u - Math.sin(an) * 70 * u); c.lineTo(cx + Math.cos(an) * 70 * u, cy - 8 * u + Math.sin(an) * 70 * u); c.stroke(); }
      else { c.fillRect(cx - 11 * u, cy - 90 * u, 22 * u, 90 * u); c.beginPath(); c.arc(cx, cy + 34 * u, 14 * u, 0, TAU); c.fill(); }
    } });
    set('warnFog', warn('fog')); set('warnWind', warn('wind')); set('warnIce', warn('ice')); set('warn', warn('!'));
    const bar = mk(); panelOn(bar, 760, 220, 300, [230, 224, 206], { legs: 0.38, leg: 18 }); for (let k = -2; k <= 2; k++) F(bar, orient([[k * 150 - 60, 300, -15], [k * 150, 300, -15], [k * 150 + 60, 520, -15], [k * 150, 520, -15]], 0, 400, 100), [200, 70, 46], { b: 8 });
    set('barrier', S(bar, { s: 0.36 }));
  }

  /* ================= the trip: fourteen hand-shaped stages =================
     road: s straight, l / r bends (c = how tight), u / d climb and fall, k a checkpoint; then stretches laid over what
     follows: t tunnel, b bridge, f fog or dust, w / v crosswind, n roadworks. Lengths are in segments. */
  const RUNOFF = 240;
  const STAGES = [
    { name: 'Tideline', reg: 0, dark: 0, traffic: 0.55, pace: 0.6, blurb: 'A warm-up along the water. Wide bends, light traffic, the sun going down on your left.',
      road: 's90 r140c1.6 s60u24 l160c2 s50d24 r110c2.4u16 s70 l100c1.8d16 k b90 s110 r130c2.2 s40 l140c2.4u30 s60 r90c2d30 s80 l120c1.6 k s70u20 r150c2.6 s50d20 l110c2.2 r110c2.2 s90 l160c1.8u14 s60d14 k r120c2 l130c2.6u18 s60 r150c2.2d18 s80 l90c3 s150' },
    { name: 'Gull Causeway', reg: 0, dark: 0.14, traffic: 0.7, pace: 0.64, blurb: 'Long bridges over the inlets. The crosswind leans on you out there: steer into it.',
      road: 's80 l150c2.4 s50 r120c2.8u20 s60d20 b170 w160 s170 k l130c3 s40 r130c3 s70u26 l170c2.2d26 b210 v200 s210 r100c2.6 k s60 l120c3.2u18 r120c3.2d18 s90 b150 w140 s150 l150c2.4 s60 r170c2.8u22 s50d22 k l110c3 s70 r140c2.6 b130 s130 l130c2 s80 r120c2.8 l110c2.4 s150' },
    { name: 'Lighthouse Mile', reg: 0, dark: 0.34, kind: 1, traffic: 0.6, pace: 0.6, rivals: 0.86, blurb: 'Five locals fancy themselves on the last of the coast road. Finish ahead of them as the lamps come on.',
      road: 's130 r160c2.6 s60u30 l140c3d30 r140c3 s100 k l180c2.4u20 s50 r110c3.4d20 s80 b150 s150 l120c2.8 r150c2.2u30 s60d30 k t90 s110 l150c3 s50 r130c3.2 l130c3.2 s100u24 r170c2.6d24 k s80 l110c3.4 s60 r160c2.4 s70 l140c2.8u16 s50d16 r120c3 s170' },
    { name: 'Fernway', reg: 1, dark: 0, traffic: 0.6, pace: 0.66, blurb: 'The road folds into the forest. Linked bends over short, sharp rises.',
      road: 's80 l120c2.8u30 r120c2.8d20 l110c3.2u24 s50 r140c3d34 s70 k l100c3.4u40 r100c3.4 s60d40 l150c2.6 f200 s80 r130c3.2u30 l130c3.2d30 k s90 r110c3.6u44 s50 l110c3.6d44 r150c2.8 s70 l120c3u20 r120c3d20 k s60 l160c2.6u36 s60d36 r110c3.4 l110c3.4 s80 r140c2.8 s150' },
    { name: 'Mistfall Grade', reg: 1, dark: 0.16, traffic: 0.65, pace: 0.68, blurb: 'Fog pools in the hollows on the long grade. Read the reflector posts and trust the chevrons.',
      road: 's70 r130c3u50 f260 l130c3.2d30 s60 r110c3.6u44 l120c3d50 k s80 f300 l150c2.8u60 s50 r120c3.4d40 l120c3.4 s70u30 r160c3d50 k f240 s60 l110c3.8u50 r110c3.8d30 s80 l140c3u40 f200 r140c3.2d60 s70 k r120c3.4u34 l120c3.4d34 s90 f220 r150c3u50 s50 l130c3.6d50 s60 r110c3 l150c2.8 s140' },
    { name: 'Sawmill Run', reg: 1, dark: 0.32, kind: 1, traffic: 0.7, pace: 0.62, rivals: 0.89, blurb: 'Log lorries and a pack of five who know every bend. Use the lorries for a tow.',
      road: 's130 l150c3u30 s60 r150c3.2d30 s80 l110c3.6 r110c3.6u40 s70d40 k b120 s130 r170c2.8u30 l130c3.4d30 f220 s90 r120c3.8u50 s50 l120c3.8d50 k s100 l160c3 s60 r140c3.4u36 l140c3.4d36 s80 b100 s110 r110c4u30 s60d30 k l150c3.2 r150c3.2 s90u40 l120c3.6d40 s70 r170c2.8 s170' },
    { name: 'Canal Ring', reg: 2, dark: 0, rain: 0.5, traffic: 1.15, pace: 0.66, haz: { water: 0.5 }, blurb: 'Into the city as the rain starts. Long straights, square bends, standing water.',
      road: 's200 r110c4 s180 b120 s130 l110c4 s160 n140 s150 k r120c3.6 s220u20 s120d20 l130c3.8 b150 s170 r100c4.2 s200 n160 s170 k l120c3.8 s180 t140 s80d40 s80u40 r110c4 s210 b130 s140 l100c4.2 s170 k r130c3.6 n150 s190 l120c4 s160 r110c3.8 s220' },
    { name: 'Underline', reg: 2, dark: 0, rain: 0.9, traffic: 1.25, pace: 0.68, haz: { water: 0.8 }, blurb: 'The underpasses dip beneath the old town. Dry inside, a wall of spray on the way out.',
      road: 's160 t120 s60d50 s70u50 r120c3.8 s150 l110c4.2 t160 s80d60 l100c2.4 s80u60 s130 k r130c4 n140 s170 t200 s70d50 r140c2.6 s70u50 l120c4 s160 b120 s130 k r100c4.4 s120 t180 s60d60 l120c3 r120c3 s60u60 n150 s180 l130c3.8 k s140 t140 s70d40 s70u40 r110c4.2 s150 l110c4.2 s130 r140c3.4 s210' },
    { name: 'Midnight Arterial', reg: 2, dark: 0, rain: 0.7, kind: 1, traffic: 1.35, pace: 0.62, rivals: 0.88, haz: { water: 0.6 }, blurb: 'The whole city seems to be on this road. Thread it faster than the five ahead.',
      road: 's220 r130c3.6 s170 l120c4 n150 s190 b140 s150 r110c4.2 s160 k t170 s80d50 l130c2.8 s80u50 s140 r120c4 l120c4 s200 n150 s170 k l110c4.4 s150 b160 s170 r140c3.6 s130 t150 s70d50 s70u50 l120c4 s180 k r130c3.8 s160 n140 s160 l130c3.8 r110c4.2 s150 b120 s130 l140c3.4 s240' },
    { name: 'Dry Lake', reg: 3, dark: 0, traffic: 0.55, pace: 0.72, haz: { sand: 0.7 }, blurb: 'Flat out under the moon. The crests hide what is beyond them, and the sand drifts across the lanes.',
      road: 's300 r200c1.6 s260u30 s120d50 s140u20 l180c2 s320 k s100u60 s80d70 s100u40 s90d30 r220c2.2 s280 l150c2.8 s200 k s260 r160c2.6u30 s140d40 s120u50 l200c2 s110d40 s300 k l170c2.6 s180u40 s90d60 s90u60 s80d40 r190c2.4 s260 l140c3 s340' },
    { name: 'Dust Devil', reg: 3, dark: 0, dust: 1, kind: 1, traffic: 0.6, pace: 0.66, rivals: 0.9, haz: { sand: 1 }, blurb: 'A storm crosses the flats. Five tail lights vanish into it. Go and find them.',
      road: 's260 l170c2.6 f280 w200 s300 r190c2.4u30 s120d50 s110u40 k l150c3 s90d20 f320 v240 s280 r160c2.8 s140u50 s100d60 l210c2 k s240 f300 r150c3.2u30 l150c3.2d30 w220 s260 s110u50 s100d50 k r180c2.6 f260 s220 l160c3 s90u40 s90d40 r140c3.2 v180 s200 l190c2.4 s320' },
    { name: 'Larch Switchbacks', reg: 4, dark: 0.5, snow: 0.6, traffic: 0.6, pace: 0.7, haz: { ice: 0.5, rock: 0.3 }, blurb: 'The climb begins in the last of the dark. Hairpins stacked on hairpins: brake first, then turn.',
      road: 's110u30 r110c4.4u40 s50u10 l110c4.6u40 s60 r120c4.2u50 l100c4.8u30 s70d20 k r130c3.6u40 t130 s140u20 l110c4.6u40 s50 r110c4.6u40 l130c3.8u20 s80d30 k s60u30 r100c5u40 s50 l100c5u40 r140c3.4u30 f180 s90u20 l120c4.2u50 s60d20 k r110c4.6u40 l110c4.6u40 s70 r130c3.8u30 t110 s120u20 l140c3.4u40 s70d10 r100c4.4u30 s170u20' },
    { name: 'Gallery Road', reg: 4, dark: 0.24, snow: 0.3, traffic: 0.65, pace: 0.72, haz: { ice: 0.9, rock: 0.4 }, blurb: 'Avalanche galleries cut into the cliff, black ice between them, a long drop on the open side.',
      road: 's130u20 t160 s170u30 l130c3.8u30 s60 r150c3.2u40 t140 s150d20 l110c4.4u50 r110c4.4u30 k s80 b130 w130 s140u20 r130c4u40 t200 s90u20 l140c2.6u30 s60u10 r120c4.2d30 s70 l120c4.2u50 k t150 s160u30 r110c4.6u40 s50 l130c3.8u40 b110 v110 s120 r140c3.4u20 l110c4.6u40 k s70d20 t170 s180u40 r120c4u30 l120c4u30 s80 r150c3.2u50 s60d10 l130c3.8u30 s180u20' },
    { name: 'Skybreak Summit', reg: 4, dark: 0, traffic: 0.7, pace: 0.73, haz: { ice: 0.7, rock: 0.5 }, blurb: 'Everything the road has left, and the sun coming up over the top of it. The observatory is the end of the line.',
      road: 's140u30 r140c3.6u40 l120c4.2u40 s70 t140 s150u30 r110c4.8u50 l110c4.8u30 s60d20 k b150 w150 s160u20 l150c3.4u50 r130c4u40 s80 l100c5u40 r100c5u40 t170 s180u30 k s70 r160c3u50 f200 l140c3.8u40 s60d30 r120c4.4u50 l120c4.4u40 b120 v120 s130u20 k t150 s160u40 l110c4.8u40 s50 r110c4.8u50 l150c3.4u30 s90d10 r130c4u50 k l120c4.4u40 r120c4.4u40 s80u20 l160c3u40 s70 r110c4.6u50 s60u20 l140c3.4u30 s240u30' }
  ];
  const TOTAL_STARS = STAGES.length * 3;

  function newSeg(i, y1, y2, curve) {
    return { i, y1, y2, curve, tun: false, br: false, fogz: false, wind: 0, cone: 0, block: 9, lk: 0, rk: 0, shl: 3, shr: 3, wl: 0, wr: 0, hl: 0, hr: 0, kerb: false, cp: 0, haz: null, things: [], cars: [],
      sx1: 0, sy1: 0, sw1: 0, sc1: 0, sx2: 0, sy2: 0, sw2: 0, sc2: 0, xw: 0, dxw: 0, clip: 0, vis: false, f1: 0 };
  }
  /* turn a stage's road string into segments; returns { segs, cps (segment indices), fin } */
  function buildRoad(spec) {
    const segs = [], z = { t: 0, b: 0, f: 0, w: 0, v: 0, n: 0 }, cps = [];
    let y = 0;
    const add = (curve, ny) => { const s = newSeg(segs.length, y, ny, curve); s.tun = z.t > 0; s.br = z.b > 0 && !s.tun; s.fogz = z.f > 0; s.wind = z.w > 0 ? 1 : z.v > 0 ? -1 : 0; s.cone = z.n > 0 ? z.n : 0; segs.push(s); y = ny; for (const k in z) if (z[k] > 0) z[k]--; };
    const io = (a, b, t) => a + (b - a) * (0.5 - Math.cos(t * Math.PI) / 2);
    const piece = (len, curve, hill) => { const e = Math.max(1, Math.min(34, Math.floor(len * 0.3))), y0 = y, y1 = y + hill * HILL; for (let n = 0; n < len; n++) add(n < e ? curve * (n / e) * (n / e) : n >= len - e ? curve * io(1, 0, (n - (len - e)) / e) : curve, io(y0, y1, (n + 1) / len)); };
    for (const tok of spec.split(/\s+/)) {
      const m = /^([a-z])(\d+)?(?:c([\d.]+))?(?:([ud])(\d+))?$/.exec(tok); if (!m) continue;
      const len = +m[2] || 0, hill = m[5] ? (m[4] === 'u' ? 1 : -1) * +m[5] : 0;
      if (m[1] === 's') piece(len, 0, hill); else if (m[1] === 'l') piece(len, -(+m[3] || 2), hill); else if (m[1] === 'r') piece(len, +m[3] || 2, hill); else if (m[1] === 'k') cps.push(segs.length); else if (z[m[1]] !== undefined) z[m[1]] = len;
    }
    const fin = segs.length;
    piece(RUNOFF, 0, 0);
    return { segs, cps, fin };
  }
  /* a road for the open-ended cruise: one region's leg, rolled from a seed, in and out through a tunnel */
  function cruiseSpec(r, leg) {
    const out = ['t34 s60'], tight = 2 + Math.min(2.4, leg * 0.22);
    let len = 60;
    while (len < 1250) {
      const k = r(), L = 70 + Math.floor(r() * 110), hill = r() < 0.5 ? '' : (r() < 0.5 ? 'u' : 'd') + (14 + Math.floor(r() * 34)), c = (1.6 + r() * tight).toFixed(1);
      if (k < 0.24) out.push('s' + L + hill); else if (k < 0.62) out.push((r() < 0.5 ? 'l' : 'r') + L + 'c' + c + hill); else { const d = r() < 0.5; out.push((d ? 'l' : 'r') + L + 'c' + c, (d ? 'r' : 'l') + L + 'c' + c + hill); len += L; }
      len += L;
      if (r() < 0.1) out.push('b90'); else if (r() < 0.08) out.push('f160');
    }
    out.push('s50 k s30 t150 s110');
    return out.join(' ');
  }

  /* stand scenery, walls, hazards and gates along a built road */
  function decorate(R, st, A, seed, o) {
    const segs = R.segs, r = rng(seed), sp = A.sp, th = A.th, id = th.id, n = segs.length, lamps = th.lampsOn;
    const put = (s, sprite, off, opt) => { if (!sprite) return null; const t = { s: sprite, off, solid: 0, front: 0, wire: 0, hz: 0, gone: 0 }; if (opt) Object.assign(t, opt); s.things.push(t); return t; };
    const pk = a => a[Math.floor(r() * a.length)], side = () => (r() < 0.5 ? -1 : 1);
    const p1 = r() * 9, p2 = r() * 9, wave = i => Math.sin(i * 0.011 + p1) * 0.6 + Math.sin(i * 0.027 + p2) * 0.4;
    const haz = st.haz || {}, voidK = id === 'desert' || id === 'peak' ? 2 : 1;
    // which side the mountain stands on, in long stretches
    let hillSide = side(), hillLeft = 0, coneLane = 1, coneLen = 0;
    const sign = (i, sprite, sd) => { const k = Math.max(4, i - 46); if (!segs[k].tun) put(segs[k], sprite, sd * 1.55, { solid: 0.07 }); };
    for (let i = 0; i < n; i++) {
      const s = segs[i], prev = segs[i - 1], ac = Math.abs(s.curve), out = s.curve > 0 ? -1 : 1, open = !s.tun && !s.br;
      s.kerb = id === 'city' ? true : ac > 1.5;
      if (s.tun) { s.wl = s.wr = 4; s.hl = s.hr = 1500; if (i % 8 === 0) s.lit = 1; continue; }
      if (s.fogz && !(prev && prev.fogz)) sign(i, sp.warnFog, 1);
      if (s.wind && !(prev && prev.wind)) sign(i, sp.warnWind, 1);
      if (s.br) {
        s.lk = s.rk = voidK; s.wl = s.wr = 5; s.hl = s.hr = 330; s.shl = s.shr = 1.3;
        if (i % 18 === 9) put(s, sp.pylon, 0, { front: 1 });
        continue;
      }
      // roadworks: a coned-off outside lane with barrier boards in it
      if (s.cone) {
        if (!(prev && prev.cone)) { coneLane = side(); coneLen = s.cone; sign(i, sp.warn, coneLane); }
        const t = 1 - s.cone / coneLen, into = Math.min(1, t * 6, (1 - t) * 6 + 0.02), edge = coneLane * (1.02 - 0.7 * into);
        if (i % 3 === 0) put(s, sp.cone, edge, { front: 1, solid: 0.05, hz: 1 });
        if (into >= 1) { s.block = coneLane; if (i % 14 === 7) put(s, sp.barrier, coneLane * 0.66, { front: 1, solid: 0.2, hz: 2 }); }
      }
      // the furniture every road has
      const postSp = sp.snowPole ? [sp.snowPole, sp.snowPole] : sp.post;
      if (i % 5 === 0 && i > 6) { put(s, postSp[1], -1.3); put(s, postSp[0], 1.3); }
      if (ac >= 2.7 && i % 9 === 4) put(s, sp.chev[s.curve > 0 ? 0 : 1], out * 1.78, { solid: 0.16 });
      if (lamps && id !== 'pines' && id !== 'desert' && i % (id === 'city' ? 11 : 17) === 5) { const sd = id === 'city' ? (Math.floor(i / 11) % 2 ? 1 : -1) : 1; put(s, sp.lamp[sd > 0 ? 0 : 1], sd * 1.4, { solid: 0.05, lamp: 1 }); }
      if (i % 520 === 260) put(s, r() < 0.5 ? sp.bill1 : sp.bill2, side() * (id === 'city' ? 2.1 : 2.5), { solid: 0.3 });
      if (i === 40 && !o.cruise) put(s, sp.board, 1.9, { solid: 0.3 });
      if (id === 'city' && i % 430 === 300 && !s.cp) put(s, sp.gantry, 0, { front: 1 });
      if (id === 'coast') {
        const sh = 2.5 + wave(i) * 0.9;
        s.lk = 1; s.shl = sh;
        if (sh < 2.15 || ac > 2) { s.wl = 1; s.hl = 250; }
        if (r() < 0.05) put(s, pk(sp.big), -(sh + 1.2 + r() * 6));
        if (r() < 0.5) put(s, pk(sp.tuft), 1.45 + r() * 2.4);
        if (r() < 0.14 && sh > 2.2) put(s, pk(sp.tuft), -(1.42 + r() * (sh - 1.7)));
        if (r() < 0.16) put(s, pk(sp.bush), 1.9 + r() * 5);
        if (r() < 0.11) put(s, pk(sp.tree), 2.1 + r() * 7, { solid: 0.08 });
        if (r() < 0.035) put(s, pk(sp.rock), 1.7 + r() * 4, { solid: 0.12 });
        if (i % 310 === 150) put(s, pk(sp.hut)[0], 3.2 + r() * 1.5, { solid: 0.5 });
        if (i === Math.floor(R.fin * 0.62)) put(s, sp.extra[0], -(sh + 0.9), { solid: 0.2 });
      } else if (id === 'pines') {
        for (const sd of [-1, 1]) {
          if (r() < 0.5) put(s, pk(sp.tree), sd * (1.75 + Math.pow(r(), 1.6) * 8), { solid: 0.07 });
          if (r() < 0.22) put(s, pk(sp.tree), sd * (4 + r() * 6));
          if (r() < 0.3) put(s, pk(sp.tuft), sd * (1.42 + r() * 1.6));
          if (r() < 0.12) put(s, pk(sp.bush), sd * (1.6 + r() * 3));
          if (r() < 0.03) put(s, pk(sp.rock), sd * (1.6 + r() * 3), { solid: 0.12 });
        }
        if (ac > 3) { if (out < 0) { s.wl = 1; s.hl = 250; } else { s.wr = 1; s.hr = 250; } }
        if (i % 380 === 190) { const sd = side(); put(s, pk(sp.hut)[sd > 0 ? 0 : 1], sd * (3 + r()), { solid: 0.5 }); }
        if (i % 290 === 100) put(s, sp.extra[0], side() * 2.1, { solid: 0.3 });
      } else if (id === 'city') {
        if (i % 10 === 2) for (const sd of [-1, 1]) if (r() < 0.86) put(s, pk(sp.hut)[sd > 0 ? 0 : 1], sd * (3.3 + r() * 1.1));
        if (i % 7 === 3) put(s, pk(sp.tree), side() * (1.72 + r() * 0.2), { solid: 0.06 });
        if (ac > 2.5) { if (out < 0) { s.wl = 2; s.hl = 300; } else { s.wr = 2; s.hr = 300; } }
        else if (Math.floor(i / 260) % 3 === 1) { s.wl = 2; s.hl = 300; }
      } else if (id === 'desert') {
        for (const sd of [-1, 1]) {
          if (r() < 0.26) put(s, pk(sp.bush), sd * (1.5 + r() * 7));
          if (r() < 0.2) put(s, pk(sp.tuft), sd * (1.4 + r() * 4));
          if (r() < 0.07) put(s, pk(sp.tree), sd * (1.8 + r() * 7), { solid: 0.08 });
          if (r() < 0.035) put(s, pk(sp.rock), sd * (1.7 + r() * 5), { solid: 0.12 });
          if (r() < 0.007) put(s, pk(sp.big), sd * (4.5 + r() * 5));
        }
        if (i % 13 === 6) put(s, sp.pole, -1.95, { solid: 0.05, wire: 1 });
        if (i % 700 === 350) put(s, sp.hut[0][0], 3.4, { solid: 0.6 });
        if (i % 460 === 120) put(s, sp.extra[0], side() * 3, { solid: 0.2 });
      } else {
        if (hillLeft-- <= 0) { hillSide = -hillSide; hillLeft = 260 + Math.floor(r() * 300); }
        const gap = hillLeft < 26 || hillLeft > 9999;
        if (!gap) {
          if (hillSide < 0) { s.wl = 3; s.hl = 1; s.wr = 1; s.hr = 250; s.rk = 2; s.shr = 1.34; } else { s.wr = 3; s.hr = 1; s.wl = 1; s.hl = 250; s.lk = 2; s.shl = 1.34; }
          if (i % 3 === 0) put(s, pk(sp.big), hillSide * (1.75 + r() * 0.4));
          if (r() < 0.16) put(s, pk(sp.tree), hillSide * (2.6 + r() * 2));
        } else for (const sd of [-1, 1]) { if (r() < 0.4) put(s, pk(sp.tree), sd * (1.8 + r() * 5), { solid: 0.07 }); if (r() < 0.3) put(s, pk(sp.rock), sd * (1.6 + r() * 4), { solid: 0.12 }); }
        if (r() < 0.1) put(s, pk(sp.bush), -hillSide * 1.36);
        if (i % 520 === 400 && gap) put(s, sp.hut[0][0], 3, { solid: 0.5 });
      }
    }
    // rock wall heights wander
    for (let i = 0; i < n; i++) { const s = segs[i]; if (s.wl === 3) s.hl = 900 + (wave(i * 9) + 1) * 500; if (s.wr === 3) s.hr = 900 + (wave(i * 9 + 40) + 1) * 500; }
    // hazards on the tarmac: standing water, drifted sand, ice, fallen rock
    const kinds = Object.keys(haz);
    if (kinds.length) for (let i = 90; i < R.fin - 60; i++) {
      const s = segs[i];
      for (const kd of kinds) {
        if (r() >= haz[kd] * 0.012 || s.tun || s.cone || s.cp) continue;
        const lane = Math.floor(r() * 3) - 1;
        if (kd === 'rock') { put(s, pk(sp.roadRock), lane * 0.64 + (r() - 0.5) * 0.2, { front: 1, solid: 0.1, hz: 3 }); if (r() < 0.5) put(segs[i + 1], pk(sp.roadRock), lane * 0.64 + (r() - 0.5) * 0.5, { front: 1, solid: 0.08, hz: 3 }); sign(i, sp.warn, lane < 0 ? -1 : 1); }
        else { const len = 5 + Math.floor(r() * 7), off = lane * 0.64 + (r() - 0.5) * 0.14, w = 0.24 + r() * 0.12; for (let k = 0; k < len && i + k < R.fin; k++) { const q = segs[i + k]; if (q.tun || q.haz) break; const e = Math.sin((k + 0.5) / len * Math.PI); q.haz = { k: kd, off, w: w * (0.45 + 0.55 * e) }; } if (kd === 'ice') sign(i, sp.warnIce, lane < 0 ? -1 : 1); }
        i += 26; break;
      }
    }
    // gates
    R.cps.forEach((ci, k) => { const s = segs[ci]; s.cp = k + 1; put(s, sp.gate, 0, { front: 1 }); });
    if (!o.cruise) { segs[R.fin].cp = 99; put(segs[R.fin], sp.finish, 0, { front: 1 }); if (id === 'peak' && o.last) put(segs[R.fin + 70], sp.extra[0], 3.4); }
  }

  /* ================= the game ================= */
  const ACCEL = MAXV / 4.2, BRAKE = MAXV * 1.05, DECEL = MAXV / 5.5, OFF_DECEL = MAXV / 2.4, OFF_LIMIT = MAXV * 0.5;
  const VOICE = {
    'dusk-start': 'Engines warm, road\u2019s clear. Off you go.', 'dusk-check': 'Checkpoint. Time on the clock.', 'dusk-final': 'Final stretch. Bring it home.',
    'dusk-low': 'Clock\u2019s running down. Push!', 'dusk-record': 'New record. Beautiful driving.', 'dusk-three': 'Three stars. Not a wheel wrong.',
    'dusk-fail': 'Out of time. Shake it off and go again.', 'dusk-pack': 'Five cars ahead. Reel them in.', 'dusk-first': 'You\u2019re leading. Keep it tidy.',
    'dusk-pines': 'Hollow Pines. Mind the mist in the dips.', 'dusk-city': 'Lanternside. Wet roads, so easy on the brakes.', 'dusk-desert': 'Cinder Flats. Nothing out here but you and the moon.',
    'dusk-peak': 'Skybreak Pass. Last climb before the sun.', 'dusk-unlock': 'There\u2019s a new car waiting in the garage.', 'dusk-end': 'That\u2019s the whole road, driver. Enjoy the sunrise.'
  };
  const REG_VOICE = [null, 'dusk-pines', 'dusk-city', 'dusk-desert', 'dusk-peak'];
  const fmtTime = t => { if (!(t > 0) || !isFinite(t)) return '-:--.-'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };

  function create() {
    const demo = AG.demo, parts = new AG.Particles(140), pops = new AG.Popups();
    let save = null;
    try { save = AG.store.get(ID, null); } catch (e) { save = null; }
    save = Object.assign({ v: 1, stars: [], best: [], open: 0, car: 0, mode: 0, cruise: 0, ta: [], done: false }, save && typeof save === 'object' ? save : {});
    if (!Array.isArray(save.stars)) save.stars = []; if (!Array.isArray(save.best)) save.best = []; if (!Array.isArray(save.ta)) save.ta = [];
    save.open = clamp(save.open | 0, 0, STAGES.length - 1); save.car = clamp(save.car | 0, 0, CARS.length - 1); save.mode = clamp(save.mode | 0, 0, 2);
    const persist = () => { if (!AG.demo) { try { AG.store.set(ID, save); } catch (e) { /* storage closed: play on */ } } };
    const totalStars = () => { let n = 0; for (let i = 0; i < STAGES.length; i++) n += save.stars[i] || 0; return n; };
    const carOpen = i => (CARS[i].need < 0 ? !!save.done : totalStars() >= CARS[i].need);
    if (!carOpen(save.car)) save.car = 0;
    const snd = (name, a) => { if (!AG.demo && sfx[name]) sfx[name](a); };
    const rumble = (a, b, ms) => { if (!AG.demo) AG.input.rumble(a, b, ms); };

    const g = {
      score: 0, over: false, mode: 'map', t: 0, save,
      st: null, stIdx: 0, run: 0, leg: 0, A: null, R: null, segs: null, fin: 0, LEN: 0, cpZ: [], nextCp: 0,
      pos: 0, speed: 0, x: 0, steer: 0, lean: 0, sky: 0, bgY: 0, depth: DEPTH, phase: 'count', phaseT: 0, lastPi: 0,
      cars: [], time: 0, clock: 0, T3: 0, T2: 0, place: 1, nRiv: 0,
      boost: 0.34, boosting: false, slip: 0, slipT: 0, braking: false, bump: 0, cleanT: 0, off: false, offT: 0, skidT: 0, tickT: 0, scrapeT: 0, hitCd: 0,
      fogK: 0, grip: 1, surf: null, gear: 1, veil: 0, passed: 0, close: 0, stageScore: 0, hits: 0, dist: 0, lowSaid: false,
      car: CARS[0], psp: null, cap: { text: '', t: 0 }, ban: { title: '', sub: '', col: '#fff', t: 9, dur: 0 }, note: { text: '', t: 0 },
      menu: { idx: 0, lock: 0.35, arm: 0, t: 0, carT: 0 }, res: null, end: null, nx: 0, ny: 0, navT: 0, stagesDone: 0, bestStars: 0, debug: null, parts, pops,
      puffs: [], sessionStars: 0, count: 0, intro: null, inTun: 0, demoCar: 0, cruiseSeed: 0, legsDone: 0, held: false,
      dustImg: null, smokeImg: null, sprayImg: null, flameImg: null, redImg: null, wetRed: null, wetLamp: null, exh: null
    };
    for (let i = 0; i < 48; i++) g.puffs.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 1, r: 10, gr: 0, img: null, a: 1 });

    function say(id) { if (AG.demo || !VOICE[id]) return; g.cap.text = VOICE[id]; g.cap.t = 3.2; AG.audio.speak(id); }
    function banner(title, sub, col, dur) { const b = g.ban; b.title = title; b.sub = sub || ''; b.col = col || '#fff'; b.dur = dur || 2; b.t = 0; }
    function note(text) { g.note.text = text; g.note.t = 2.4; }
    function puff(x, y, vx, vy, r, gr, life, img, a) {
      for (const p of g.puffs) if (!p.on) { p.on = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.r = r; p.gr = gr; p.life = life; p.t = 0; p.img = img; p.a = a || 1; return; }
    }
    function addScore(n, label, col) { g.score += n; g.stageScore += n; if (label && !AG.demo) pops.add(HW, H * 0.6, label + '  +' + fmt(n), col || '#fff', 34); }

    /* ---------- a stage ---------- */
    const CRUISE_REG = [[0, 0.14], [1, 0], [2, 0], [3, 0], [4, 0.24]];
    function cruiseStage(leg) {
      const q = CRUISE_REG[leg % 5], reg = q[0];
      return { name: 'Leg ' + (leg + 1), reg, dark: q[1], rain: reg === 2 ? 0.6 : 0, dust: 0, snow: reg === 4 ? 0.3 : 0, traffic: Math.min(1.5, 0.7 + leg * 0.07), pace: Math.min(0.84, 0.64 + leg * 0.016),
        haz: reg === 2 ? { water: 0.4 } : reg === 3 ? { sand: 0.5 } : reg === 4 ? { ice: 0.4 } : null, road: cruiseSpec(rng(5150 + leg * 17 + (g.cruiseSeed | 0)), leg) };
    }
    function startStage(idx, run, leg) {
      leg = leg || 0;
      const st = run === 2 ? cruiseStage(leg) : STAGES[idx];
      g.st = st; g.stIdx = idx; g.run = run; g.leg = leg;
      const A = g.A = getArt(st), R = g.R = buildRoad(st.road);
      decorate(R, st, A, 9000 + idx * 97 + leg * 13 + run * 7, { cruise: run === 2, last: idx === STAGES.length - 1 });
      g.segs = R.segs; g.fin = R.fin; g.LEN = R.segs.length;
      g.car = CARS[demo ? g.demoCar | 0 : save.car]; g.psp = playerSprites(A, g.car);
      g.pos = 0; g.x = 0; g.steer = 0; g.lean = 0; g.lastPi = 0; g.fogK = 0; g.grip = 1; g.slip = 0; g.bump = 0; g.boosting = false; g.surf = null; g.depth = DEPTH; g.lowSaid = false;
      g.cpZ = R.cps.map(i => i * SEG); g.nextCp = 0;
      const th0 = A.th;
      g.dustImg = soft(mix(th0.g[1], [200, 170, 140], 0.35), 0.5); g.smokeImg = soft([210, 210, 216], 0.34); g.sprayImg = soft([190, 204, 226], 0.3); g.flameImg = soft([255, 170, 90], 0.9);
      g.redImg = soft([255, 50, 36], 0.8); g.wetRed = streak([255, 60, 44], 0.5); g.wetLamp = streak(th0.lamp, 0.42);
      g.exh = (SHAPE[g.car.shape].exh || [0]).map(v => v * 180 * 1.25);
      spawnTraffic(st, run);
      const secT = len => len / (60 * st.pace);
      const first = (R.cps.length ? R.cps[0] : R.fin);
      if (run === 2 && leg > 0) { g.phase = 'go'; g.veil = 1; }
      else {
        g.speed = 0; g.clock = 0; g.stageScore = 0; g.passed = 0; g.close = 0; g.hits = 0; g.cleanT = 0; g.boost = 0.34; g.sky = 0;
        g.time = run === 2 ? 36 : secT(first) + 4;
        g.phase = demo ? 'go' : 'count'; g.phaseT = 0;
        if (demo) g.speed = MAXV * 0.7;
      }
      g.T3 = R.fin / (60 * 0.93) + 1.5; g.T2 = R.fin / (60 * 0.82) + 2.5;
      g.nRiv = 0; g.place = 1;
      if (st.kind === 1 && run === 0) spawnRivals(st);
      g.mode = 'drive';
      if (!demo) {
        const first = idx === 0 || STAGES[idx - 1].reg !== st.reg;
        if (run !== 2 || leg === 0) { banner(run === 2 ? 'OPEN ROAD' : st.name.toUpperCase(), run === 2 ? 'Every gate buys more time' : A.reg.name + (run === 1 ? ' \u00b7 time attack' : ''), A.th.accent, 3); g.intro = run === 0 && first && REG_VOICE[st.reg] ? REG_VOICE[st.reg] : st.kind === 1 && run === 0 ? 'dusk-pack' : 'dusk-start'; }
      }
    }
    function spawnTraffic(st, run) {
      g.cars.length = 0;
      if (run === 1) return;
      const A = g.A, n = Math.round(g.fin / 100 * st.traffic), r = rng(777 + g.stIdx * 31 + g.leg * 7), segs = g.segs;
      const lastByLane = [0, 0, 0];
      for (let k = 0; k < n; k++) {
        const def = A.traffic[Math.floor(r() * A.traffic.length)], si = 46 + Math.floor((k + r()) / n * (g.fin + 140 - 46)), seg = segs[si];
        let lane = Math.floor(r() * 3);
        if (seg.block !== 9 && LANES[lane] * seg.block > 0) lane = 1;
        if (si - lastByLane[lane] < 14) lane = (lane + 1) % 3;
        if (seg.block !== 9 && LANES[lane] * seg.block > 0) continue;
        lastByLane[lane] = si;
        const v = MAXV * lerp(def.v[0], def.v[1], r());
        g.cars.push({ z: si * SEG + r() * SEG * 0.8, lane, off: LANES[lane], v, speed: v, sp: def.sp, w: def.w, big: !!def.big, rival: null, hitT: 0, passed: false, rel: 1, chg: 3 + r() * 9, dead: false, brk: 0 });
      }
    }
    function spawnRivals(st) {
      g.A.rivals.forEach((def, k) => {
        const lane = [0, 2, 1, 0, 2][k];
        g.cars.push({ z: PLAYER_Z + (k + 1) * 5.5 * SEG, lane, off: LANES[lane], v: 0, speed: 0, sp: def.sp, w: def.w, big: false, rival: { name: def.name, pace: st.rivals * (0.975 + k * 0.016), t: k * 0.07 }, hitT: 0, passed: false, rel: 1, chg: 9, dead: false, brk: 0 });
      });
      g.nRiv = g.A.rivals.length; g.place = g.nRiv + 1;
    }
    /* free road ahead in a lane, counting traffic, roadworks and anything lying on the tarmac */
    function clearAhead(lane, z, self, reach) {
      const lx = LANES[lane], segs = g.segs; let d = reach || 60 * SEG;
      for (const c of g.cars) { if (c === self || c.dead) continue; const a = c.z - z; if (a > -SEG * 1.2 && a < d && Math.abs(c.off - lx) < 0.3 + c.w * 0.6) d = Math.max(0, a); }
      if (self) { const a = g.pos + PLAYER_Z - z; if (a > -SEG * 1.2 && a < d && Math.abs(g.x - lx) < 0.46) d = Math.max(0, a); }
      const i0 = Math.floor(z / SEG), kmax = Math.min(46, Math.ceil(d / SEG));
      for (let k = 1; k < kmax; k++) {
        const s = segs[i0 + k]; if (!s) break;
        if ((s.block !== 9 && lx * s.block > 0) || (s.haz && Math.abs(s.haz.off - lx) < s.haz.w + 0.16)) { d = k * SEG; break; }
        let hit = false; for (const t of s.things) if (t.hz && !t.gone && Math.abs(t.off - lx) < 0.3) hit = true;
        if (hit) { d = k * SEG; break; }
      }
      return d;
    }
    function bestLane(cur, x, z, self) {
      let best = cur, bestD = -1e9;
      for (let l = 0; l < 3; l++) { let d = clearAhead(l, z, self); d -= Math.abs(LANES[l] - x) * SEG * 5; if (l === cur) d += SEG * 6; if (d > bestD) { bestD = d; best = l; } }
      return best;
    }
    function updateTraffic(dt) {
      const pz = g.pos + PLAYER_Z, segs = g.segs, endZ = (g.LEN - 8) * SEG, live = g.phase !== 'count';
      let ahead = 0;
      for (const car of g.cars) {
        if (car.dead) continue;
        const d = car.z - pz, near = d > -40 * SEG && d < (DRAW + 60) * SEG, rv = car.rival;
        car.hitT = Math.max(0, car.hitT - dt);
        if (rv) {
          if (d > 0) ahead++;
          if (!live) continue;
          const i0 = Math.floor(car.z / SEG); let sharp = 0; for (let k = 0; k < 12; k += 3) { const s = segs[i0 + k]; if (s) sharp = Math.max(sharp, Math.abs(s.curve)); }
          rv.t -= dt;
          if (rv.t <= 0) { rv.t = 0.3; car.lane = bestLane(car.lane, car.off, car.z, car); }
          const gap = clearAhead(car.lane, car.z, car, 18 * SEG), band = d > 50 * SEG ? 0.94 : d < -24 * SEG ? 1.06 : 1;
          let want = MAXV * rv.pace * band * (1 - Math.max(0, sharp - 3) * 0.07);
          if (gap < 10 * SEG) want = Math.min(want, MAXV * 0.45);
          car.speed += clamp(want - car.speed, -BRAKE * dt * 0.6, ACCEL * 0.9 * dt);
          car.off += clamp(LANES[car.lane] - car.off, -0.9 * dt, 0.9 * dt);
        } else if (near && live) {
          // ordinary traffic: hold a lane, ease off behind something slower, change lanes now and then
          const gap = clearAhead(car.lane, car.z, car, 15 * SEG);
          const want = gap < 9 * SEG ? car.v * 0.6 : car.v;
          car.brk = want < car.speed - 10 ? 0.3 : Math.max(0, car.brk - dt);
          car.speed += clamp(want - car.speed, -MAXV * 0.5 * dt, MAXV * 0.12 * dt);
          car.chg -= dt;
          const s = segs[Math.floor(car.z / SEG) + 14];
          if (s && s.block !== 9 && LANES[car.lane] * s.block > 0) car.lane = 1;
          else if (car.chg <= 0) { car.chg = 4 + Math.random() * 9; const nl = clamp(car.lane + (Math.random() < 0.5 ? -1 : 1), 0, 2); if (nl !== car.lane && gap < 14 * SEG && clearAhead(nl, car.z - 5 * SEG, car, 16 * SEG) >= 15 * SEG) car.lane = nl; }
          car.off += clamp(LANES[car.lane] - car.off, -0.5 * dt, 0.5 * dt);
        }
        car.z += car.speed * dt;
        if (car.z > endZ) { car.dead = true; continue; }
        // the player goes by
        if (car.rel > 0 && d <= 0 && !car.passed && g.phase === 'go') {
          car.passed = true; g.passed++;
          const gapX = Math.abs(car.off - g.x), sp = g.speed / MAXV;
          if (g.slipT > 0.5) { addScore(250, 'SLINGSHOT', '#9fd8e0'); g.boost = Math.min(1, g.boost + 0.1); }
          else if (gapX < car.w / 2 + CARW / 2 + 0.2 && sp > 0.62 && car.hitT <= 0) { g.close++; addScore(300, 'CLOSE PASS', '#f2c06a'); g.boost = Math.min(1, g.boost + 0.12); snd('pickup'); rumble(0.2, 0.5, 90); }
          else addScore(rv ? 400 : 60, rv ? 'PASSED ' + rv.name.toUpperCase() : '', '#fff');
        } else if (rv && car.rel <= 0 && d > 0) car.passed = false;
        car.rel = d;
        // a clip: it costs speed and the clean run, never the stage
        if (d > -SEG * 2 && d < SEG * (car.big ? 7 : 4.5) && g.speed > car.speed && car.hitT <= 0 && Math.abs(g.x - car.off) < (CARW + car.w) * 0.43) {
          car.hitT = 1; g.speed = Math.min(g.speed, car.speed * 0.82); car.speed = Math.min(MAXV * 0.9, car.speed + MAXV * 0.07);
          g.x += g.x >= car.off ? 0.07 : -0.07;
          knock(0.45, false);
        }
      }
      if (g.nRiv) { const was = g.place; g.place = ahead + 1; if (g.place === 1 && was > 1 && g.phase === 'go') say('dusk-first'); }
    }
    function knock(power, hard) {
      g.bump = 1; g.cleanT = 0; g.hits++; g.boost = Math.max(0, g.boost - 0.08); g.boosting = false;
      snd('bump'); fx.shake(power); if (hard) fx.hitstop(0.04); rumble(1, 0.8, hard ? 340 : 240);
      parts.burst(HW, H - 150, '#f2c06a', 16, 700, { life: 0.45, size: 4, vy: -260 });
    }

    /* ---------- driving ---------- */
    function drive(dt, ctl) {
      const car = g.car, segs = g.segs, live = g.phase === 'go';
      const pz = g.pos + PLAYER_Z, pi = Math.min(g.LEN - 1, Math.floor(pz / SEG)), ps = segs[pi];
      let thr = 0, brk = 0, bst = false, mx = 0;
      if (live) { thr = Math.max(ctl.rt || 0, ctl.pad.a ? 1 : 0); brk = Math.max(ctl.lt || 0, ctl.pad.b ? 1 : 0); bst = !!(ctl.pad.x || ctl.pad.rb || ctl.pad.y); mx = ctl.mx || 0; }
      else if (g.phase === 'fin') { thr = g.speed < MAXV * 0.45 ? 0.6 : 0; mx = clamp(-g.x * 2, -1, 1); }
      else if (g.phase === 'out') { brk = 0.25; }
      const sp = g.speed / MAXV;

      // what is under the wheels
      let surf = null;
      if (ps.haz && Math.abs(g.x - ps.haz.off) < ps.haz.w + CARW * 0.3) surf = ps.haz.k;
      const gk = surf === 'ice' ? 0.34 : surf === 'water' ? 0.6 : surf === 'sand' ? 0.7 : 1;
      g.grip = gk < g.grip ? damp(g.grip, gk, 16, dt) : damp(g.grip, 1, 1.5, dt);
      if (surf && surf !== g.surf && sp > 0.3 && live) { rumble(0.35, 0.5, 160); if (surf === 'water') snd('splash'); else if (surf === 'ice') snd('skid'); }
      if (surf === 'water' && g.speed > MAXV * 0.55) g.speed -= g.speed * 0.5 * dt;
      if (surf === 'sand' && g.speed > MAXV * 0.5) g.speed -= g.speed * 0.9 * dt;
      g.surf = surf;

      // steering eases in; the car keeps most of its bite at low speed so it can always be put back on the road
      g.steer = damp(g.steer, mx, 10, dt);
      g.lean = damp(g.lean, g.steer * Math.min(1, sp * 1.6), 7, dt);
      g.x += dt * STEER * Math.min(1, 0.12 + sp * 1.15) * (sp > 0.02 ? 1 : 0) * g.steer * (0.55 + 0.45 * g.grip) * (0.9 + 0.1 * car.grip);
      g.x -= dt * STEER * sp * sp * ps.curve * CENTRIFUGAL / (car.grip * (0.4 + 0.6 * g.grip));
      if (ps.wind) g.x += ps.wind * 0.4 * sp * dt * (0.65 + 0.35 * Math.sin(g.t * 1.9));
      // the last of the tarmac is grippy: a car drifting wide is nudged back before it leaves the road
      if (live && Math.abs(g.x) > 0.84 && Math.abs(g.x) < 1.08 && g.steer * g.x <= 0.05) g.x -= Math.sign(g.x) * dt * 0.5 * sp;

      // boost: earned by clean, quick driving; held to spend
      const canBoost = bst && thr > 0.1 && g.boost > (g.boosting ? 0 : 0.1);
      if (canBoost && !g.boosting) { snd('dash'); rumble(0.5, 0.9, 200); fx.shake(0.12); }
      g.boosting = canBoost;
      if (g.boosting) g.boost = Math.max(0, g.boost - dt / (3.2 * car.boost));
      const vmax = MAXV * car.top * (g.boosting ? 1.17 : 1) * (1 + g.slip * 0.06);
      g.braking = brk > 0.05;
      if (g.braking) g.speed -= BRAKE * brk * dt;
      else if (thr > 0.02) { if (g.speed < vmax) g.speed = Math.min(vmax, g.speed + ACCEL * car.acc * thr * (1 - g.speed / vmax * 0.4) * (g.boosting ? 2 : 1) * (1 + g.slip * 0.5) * dt); }
      else g.speed -= DECEL * dt;
      if (g.speed > vmax) g.speed = Math.max(vmax, g.speed - MAXV * 0.3 * dt);

      // off the tarmac: drag and a rough ride, no worse
      const off = Math.abs(g.x) > 1.09;
      g.off = off;
      if (off) {
        if (g.speed > OFF_LIMIT) g.speed -= OFF_DECEL * dt;
        g.cleanT = Math.min(g.cleanT, 1);
        g.offT -= dt;
        if (g.offT <= 0 && g.speed > 700) { g.offT = 0.1; rumble(0.3, 0.5, 100); fx.shake(0.04); }
      } else if (ps.kerb && Math.abs(g.x) > 0.97 && sp > 0.3) { g.offT -= dt; if (g.offT <= 0) { g.offT = 0.07; rumble(0.12, 0.4, 60); } }
      // walls and rails turn the car back with a scrape
      const lim = WALLX - CARW / 2 - 0.03;
      if ((ps.wl && g.x < -lim) || (ps.wr && g.x > lim)) {
        g.x = clamp(g.x, ps.wl ? -lim : -9, ps.wr ? lim : 9);
        if (g.speed > MAXV * 0.3) g.speed -= g.speed * 0.8 * dt;
        g.cleanT = 0; g.scrapeT -= dt;
        if (g.scrapeT <= 0 && sp > 0.15) { g.scrapeT = 0.09; rumble(0.5, 0.7, 110); snd('skid'); fx.shake(0.06); parts.burst(HW + Math.sign(g.x) * 250, H - 120, '#f2c06a', 5, 600, { life: 0.3, size: 3, vy: -200 }); }
      }
      if (ps.lk === 1 && g.x < -(ps.shl - 0.25)) g.x = -(ps.shl - 0.25);
      if (ps.rk === 1 && g.x > ps.shr - 0.25) g.x = ps.shr - 0.25;
      g.x = clamp(g.x, -3.2, 3.2);
      g.speed = clamp(g.speed, 0, MAXV * 1.4);
      const endPos = (g.LEN - 12) * SEG - PLAYER_Z;
      g.pos = Math.min(endPos, g.pos + g.speed * dt);
      if (g.pos >= endPos) g.speed = 0;
      g.dist += g.speed * dt;
      g.sky += ps.curve * sp * dt * 46;
      g.bump = Math.max(0, g.bump - dt * 3);
      g.hitCd = Math.max(0, g.hitCd - dt);
      g.cleanT += dt;

      // things standing on or beside the road, checked for every segment crossed this frame
      const pi2 = Math.min(g.LEN - 1, Math.floor((g.pos + PLAYER_Z) / SEG));
      for (let i = g.lastPi + 1; i <= pi2; i++) {
        for (const t of segs[i].things) {
          if (!t.solid || t.gone || Math.abs(g.x - t.off) > t.solid + CARW / 2) continue;
          if (t.hz === 1) { t.gone = 1; g.speed *= 0.96; g.cleanT = 0; snd('hit'); rumble(0.3, 0.4, 90); parts.burst(HW + (t.off - g.x) * 900, H - 130, '#e2683c', 8, 500, { life: 0.4, size: 5, vy: -300, g: 900 }); }
          else if (t.hz === 2) { t.gone = 1; g.speed *= 0.62; knock(0.4, true); }
          else if (t.hz === 3) { if (g.hitCd <= 0) { g.hitCd = 0.5; g.speed *= 0.6; knock(0.5, true); } }
          else if (g.speed > MAXV / 6 && g.hitCd <= 0) { g.hitCd = 0.6; g.speed = Math.min(g.speed, MAXV * 0.3); g.x += g.x > t.off ? 0.1 : -0.1; knock(0.5, true); }
        }
      }
      g.lastPi = pi2;

      // tyres complain in hard corners; smoke, dust and spray come off the back wheels
      g.skidT -= dt;
      const hard = Math.abs(g.steer) > 0.6 && Math.abs(ps.curve) > 2.4 && sp > 0.62 && !off;
      if (hard && g.skidT <= 0) { g.skidT = 0.12; snd('skid'); rumble(0, 0.22, 80); }
      const th = g.A.th, carX = HW + g.lean * 58, wy = H - 58;
      if (!ps.tun && (off || surf === 'sand') && sp > 0.12 && Math.random() < 0.7) puff(carX + rand(-190, 190), wy, rand(-120, 120), -rand(60, 200), 26, 170, 0.6, g.dustImg, 0.7);
      else if ((hard || (g.braking && sp > 0.5) || g.grip < 0.7) && Math.random() < 0.6) for (const sx of [-1, 1]) puff(carX + sx * 185, wy, sx * rand(20, 90), -rand(30, 90), 22, 150, 0.55, g.smokeImg, 0.5);
      if (th.rain > 0 && !ps.tun && sp > 0.3 && Math.random() < 0.8) puff(carX + rand(-200, 200), wy - 6, rand(-160, 160), -rand(80, 240), 24, 230, 0.5, g.sprayImg, 0.55 * th.rain + 0.2);
      if (surf === 'water' && sp > 0.3) for (let k = 0; k < 2; k++) puff(carX + rand(-220, 220), wy, rand(-300, 300), -rand(200, 460), 30, 300, 0.5, g.sprayImg, 0.9);
      if (g.boosting) for (const ex of g.exh) puff(carX + ex, wy - 26, rand(-30, 30), rand(10, 60), 12, 60, 0.22, g.flameImg, 0.9);
      else if (thr > 0.5 && sp < 0.35 && Math.random() < 0.4) puff(carX + g.exh[0], wy - 24, rand(-20, 20), -rand(10, 50), 12, 70, 0.5, g.smokeImg, 0.35);

      // slipstream: tuck in behind something and the air does some of the work
      let tow = false;
      if (live && sp > 0.45) for (const c of g.cars) { if (c.dead) continue; const d = c.z - (g.pos + PLAYER_Z); if (d > SEG * 4.6 && d < SEG * (c.big ? 26 : 20) && Math.abs(c.off - g.x) < 0.3 && c.speed < g.speed * 1.02) { tow = true; break; } }
      g.slip = damp(g.slip, tow ? 1 : 0, tow ? 2.2 : 3.5, dt);
      g.slipT = tow ? g.slipT + dt : Math.max(0, g.slipT - dt * 0.8);
      if (tow && g.slip > 0.4) g.boost = Math.min(1, g.boost + dt * 0.06);
      if (live && sp > 0.7 && !off && g.cleanT > 2.5) g.boost = Math.min(1, g.boost + dt * 0.04);

      // weather the car drives through
      g.fogK = damp(g.fogK, ps.fogz ? 1 : 0, 0.9, dt);
      g.depth = damp(g.depth, DEPTH * (g.boosting ? 0.9 : 1), 4, dt);
      const slope = (ps.y2 - ps.y1) / SEG;
      g.bgY = damp(g.bgY, clamp(slope * 260, -46, 46), 3, dt);
      g.gear = clamp(1 + Math.floor(sp * 5.2), 1, 6);
      const rev = clamp(sp * 5.2 - (g.gear - 1), 0, 1);
      AG.audio.engine(0.25 + rev * 0.5 + sp * 0.25, thr > 0.1 && live ? 1 : 0);
    }

    /* ---------- the clock, the gates and the end of a stage ---------- */
    function rules(dt) {
      const pz = g.pos + PLAYER_Z, st = g.st;
      if (g.phase === 'count') {
        g.phaseT += dt;
        if (g.intro && g.phaseT > 0.5) { say(g.intro); g.intro = null; }
        const n = Math.ceil(2.4 - g.phaseT);
        if (n !== g.count && n >= 0 && n <= 2) { g.count = n; if (n > 0) snd('tick', 700); }
        if (g.phaseT >= 2.4 || (g.phaseT > 0.9 && AG.demo)) { g.phase = 'go'; g.phaseT = 0; snd('start'); rumble(0.4, 0.6, 160); }
        return;
      }
      g.phaseT += dt;
      if (g.phase === 'go') {
        g.clock += dt;
        const pts = g.speed * dt * 0.012; g.score += pts; g.stageScore += pts;
        if (g.run !== 1) {
          g.time -= dt;
          if (g.time < 6) { g.tickT -= dt; if (g.tickT <= 0) { g.tickT = g.time < 3 ? 0.5 : 1; snd('alarm'); rumble(0.3, 0.2, 80); } if (!g.lowSaid && g.time < 5.5) { g.lowSaid = true; say('dusk-low'); } }
        }
        if (g.nextCp < g.cpZ.length && pz >= g.cpZ[g.nextCp]) {
          const R = g.R, k = g.nextCp, nextEnd = k + 1 < R.cps.length ? R.cps[k + 1] : R.fin, add = g.run === 2 ? 1250 / (60 * st.pace) : (nextEnd - R.cps[k]) / (60 * st.pace);
          g.nextCp++;
          if (g.run !== 1) g.time = Math.max(0, g.time) + add;
          g.lowSaid = false;
          const clean = g.cleanT > 12;
          addScore(500 + (clean ? 500 : 0), clean ? 'CLEAN SECTION' : '', '#9fd8e0');
          snd('clear'); fx.flash(g.A.th.accent, 0.12); rumble(0.5, 0.7, 240);
          banner('CHECKPOINT', g.run === 1 ? fmtTime(g.clock) : '+' + add.toFixed(1) + ' s', '#f2c06a', 1.6);
          say(g.run !== 2 && g.nextCp === g.cpZ.length ? 'dusk-final' : 'dusk-check');
          if (g.run === 2) { g.legsDone = (g.legsDone | 0) + 1; if (g.legsDone > save.cruise) { save.cruise = g.legsDone; persist(); } }
        }
        if (g.run === 2) { if (pz >= (g.fin - 45) * SEG) nextLeg(); }
        else if (pz >= g.fin * SEG) finishStage();
        if (g.phase === 'go' && g.run !== 1 && g.time <= 0) { g.time = 0; g.phase = 'out'; g.phaseT = 0; banner('OUT OF TIME', '', '#e0705a', 2.4); if (!AG.demo) { sfx.over(); say('dusk-fail'); } }
      } else if (g.phase === 'fin') { if (g.phaseT > 2.6 && g.mode === 'drive') { if (AG.demo) g.over = true; else openResult(); } }
      else if (g.phase === 'out') { if (g.mode === 'drive' && (g.phaseT > 2.8 || (g.speed < 200 && g.phaseT > 1.5))) { if (AG.demo) g.over = true; else { g.res = { ok: false, idx: 0, lock: 0.5, t: 0, pct: clamp((g.pos + PLAYER_Z) / (g.fin * SEG), 0, 1) }; if (g.run === 2) g.res.legs = g.legsDone | 0; g.mode = 'result'; } } }
    }
    function nextLeg() {
      // the swap happens in the dark of a tunnel: new region, new road, same car and speed
      const rel = g.cars.filter(c => !c.dead && c.z - g.pos > 0 && c.z - g.pos < 30 * SEG).map(c => ({ c, d: c.z - g.pos }));
      startStage(0, 2, g.leg + 1);
      for (const q of rel) { q.c.z = q.d; q.c.rel = 1; q.c.passed = false; g.cars.push(q.c); }
      g.pos = 0; g.lastPi = 0;
    }
    function finishStage() {
      const st = g.st, i = g.stIdx, t = g.clock;
      g.phase = 'fin'; g.phaseT = 0;
      if (AG.demo) return;
      const res = g.res = { ok: true, idx: 0, lock: 1.1, t: 0, time: t, stars: 0, rec: false, lines: [], unlock: null, place: g.place, shown: 0 };
      if (g.run === 1) {
        res.old = save.ta[i] || 0; res.rec = !res.old || t < res.old; if (res.rec) save.ta[i] = Math.round(t * 100) / 100;
        res.lines.push(['Previous best', res.old ? fmtTime(res.old) : 'none']);
      } else {
        res.stars = st.kind === 1 ? (g.place === 1 ? 3 : g.place <= 3 ? 2 : 1) : t <= g.T3 ? 3 : t <= g.T2 ? 2 : 1;
        const before = CARS.map((c, k) => carOpen(k)), left = Math.max(0, g.time), bonus = Math.round(left * 60) + res.stars * 1000 + (g.hits === 0 ? 1500 : 0);
        res.old = save.best[i] || 0; res.rec = !res.old || t < res.old; if (res.rec) save.best[i] = Math.round(t * 100) / 100;
        res.gain = Math.max(0, res.stars - (save.stars[i] || 0));
        save.stars[i] = Math.max(save.stars[i] || 0, res.stars);
        save.open = Math.max(save.open, Math.min(STAGES.length - 1, i + 1));
        if (i === STAGES.length - 1) { res.finale = true; save.done = true; }
        CARS.forEach((c, k) => { if (!before[k] && carOpen(k)) res.unlock = c; });
        res.lines.push(['Time left', left.toFixed(1) + ' s  \u00b7  +' + fmt(Math.round(left * 60))], ['Cars passed', g.passed + (g.close ? '  \u00b7  ' + g.close + ' close' : '')]);
        if (g.hits === 0) res.lines.push(['Untouched', '+1,500']);
        g.score += bonus; g.stageScore += bonus;
        res.lines.push(['Stage score', fmt(g.stageScore)]);
        g.stagesDone++; g.sessionStars += res.gain;
      }
      persist();
      snd('clear'); fx.flash('#fff', 0.14); rumble(0.6, 0.8, 320);
      banner(st.kind === 1 && g.run === 0 ? (['', '1ST', '2ND', '3RD', '4TH', '5TH', '6TH'][g.place] || '') + ' PLACE' : 'STAGE CLEAR', fmtTime(t), '#f2c06a', 2.4);
    }
    function openResult() { g.mode = 'result'; const r = g.res; r.t = 0; if (r.rec && r.old) say('dusk-record'); else if (r.stars === 3) say('dusk-three'); else if (r.unlock) say('dusk-unlock'); }

    /* ================= drawing ================= */
    function quad(c, x1, y1, x2, y2, x3, y3, x4, y4) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.lineTo(x3, y3); c.lineTo(x4, y4); c.fill(); }
    const mod = (a, m) => ((a % m) + m) % m;
    const HAZ = { water: 'rgba(120,146,190,0.34)', sand: 'rgba(176,136,104,0.82)', ice: 'rgba(206,230,248,0.46)' }, HAZ2 = { water: 'rgba(200,214,240,0.2)', sand: 'rgba(206,168,132,0.5)', ice: 'rgba(240,250,255,0.3)' };

    function wall(c, T, s, n, sd, type, h1, h2) {
      const xa = s.sx1 + sd * s.sw1 * WALLX, xb = s.sx2 + sd * s.sw2 * WALLX, ya = s.sy1, yb = s.sy2, u1 = s.sc1, u2 = s.sc2, alt = s.i & 1, col = T.wl[type - 1];
      if (type === 1 || type === 5) {
        const lo = type === 1 ? 150 : 210, hi = type === 1 ? 250 : 330;
        c.fillStyle = col[1][n];
        if (!alt) { const pw = Math.max(1, 34 * u1); c.fillRect(xa - pw / 2, ya - u1 * hi, pw, u1 * hi); }
        if (type === 5) quad(c, xa, ya - u1 * 70, xa, ya - u1 * 120, xb, yb - u2 * 120, xb, yb - u2 * 70);
        c.fillStyle = col[0][n];
        quad(c, xa, ya - u1 * lo, xa, ya - u1 * hi, xb, yb - u2 * hi, xb, yb - u2 * lo);
      } else {
        c.fillStyle = col[alt][n];
        quad(c, xa, ya + 1, xa, ya - u1 * h1, xb, yb - u2 * h2, xb, yb + 1);
        if (type === 2) { c.fillStyle = T.wl[0][0][n]; quad(c, xa, ya - u1 * (h1 - 34), xa, ya - u1 * h1, xb, yb - u2 * h2, xb, yb - u2 * (h2 - 34)); }
        else if (type === 4) { c.fillStyle = T.wl[0][1][n]; quad(c, xa, ya - u1 * 300, xa, ya - u1 * 360, xb, yb - u2 * 360, xb, yb - u2 * 300); }
      }
    }

    function drawWorld(c) {
      const A = g.A, th = A.th, tab = A.tab, tabT = A.tabT, segs = g.segs, LEN = g.LEN;
      const pos = g.pos, bi = Math.min(LEN - 2, Math.floor(pos / SEG)), bp = (pos - bi * SEG) / SEG;
      const pz = pos + PLAYER_Z, pi = Math.min(LEN - 1, Math.floor(pz / SEG)), ps = segs[pi], pp = (pz - pi * SEG) / SEG;
      const camY = lerp(ps.y1, ps.y2, pp) + CAM_H, camX = (g.x - g.lean * 0.03) * ROAD, depth = g.depth, bgY = g.bgY, K = depth * HW;
      const texA = AG.demo ? 0.85 : 1;

      // sky, sun and cloud, then the three ranges of the horizon
      c.drawImage(A.sky, 0, bgY - 110);
      let ox = -mod(g.sky * 0.12 + (th.orb.kind ? th.orb.x * 3840 - W * 0.4 : 0), 3840);
      c.drawImage(A.cel, ox, HOR + bgY - 600, 3840, 660); if (ox + 3840 < W) c.drawImage(A.cel, ox + 3840, HOR + bgY - 600, 3840, 660);
      c.fillStyle = tab.g1[DRAW]; c.fillRect(0, HOR + Math.min(0, bgY) - 2, W, H - HOR + 60);
      for (let k = 0; k < A.layers.length; k++) {
        const Ly = A.layers[k], y = HOR + bgY * (0.55 + 0.45 * Ly.k) + 6 - Ly.h;
        ox = -mod(g.sky * Ly.k + 300 * k, 2560);
        c.drawImage(Ly.img, ox, y); if (ox + 2560 < W) c.drawImage(Ly.img, ox + 2560, y);
      }

      // the road, near to far
      let maxy = H, x = 0, dx = -(segs[bi].curve * bp);
      const nEnd = Math.min(DRAW, LEN - bi - 1), roadTex = A.roadTex, gd = A.gd, gm = A.gm, night = th.night > 0.3, glint = th.orb.kind === 1 && th.id === 'coast';
      for (const car of g.cars) { if (car.dead) continue; const ci = Math.floor(car.z / SEG), n = ci - bi; if (n > 0 && n < nEnd) segs[ci].cars.push(car); }
      for (let n = 0; n < nEnd; n++) {
        const s = segs[bi + n], nx = segs[bi + n + 1];
        const z1 = s.i * SEG - pos, z2 = z1 + SEG, f1 = z1 < NEARZ ? (NEARZ - z1) / SEG : 0;
        s.xw = x; s.dxw = dx;
        if (f1 >= 1) { s.vis = false; x += dx; dx += s.curve; continue; }
        const za = z1 + f1 * SEG, u1 = K / za, u2 = K / z2;
        s.sc1 = u1; s.sc2 = u2;
        s.sx1 = HW + u1 * (x + dx * f1 - camX); s.sx2 = HW + u2 * (x + dx - camX);
        s.sy1 = HOR - u1 * (s.y1 + (s.y2 - s.y1) * f1 - camY); s.sy2 = HOR - u2 * (s.y2 - camY);
        s.sw1 = u1 * ROAD; s.sw2 = u2 * ROAD; s.clip = maxy; s.vis = true;
        x += dx; dx += s.curve;
        if (s.sy2 >= s.sy1 || s.sy2 >= maxy) continue;
        let X1 = s.sx1, Y1 = s.sy1, W1 = s.sw1, tA = 0; const X2 = s.sx2, Y2 = s.sy2, W2 = s.sw2;
        if (Y1 > maxy) { tA = (Y1 - maxy) / (Y1 - Y2); X1 += (X2 - X1) * tA; W1 += (W2 - W1) * tA; Y1 = maxy; }
        const T = s.tun ? tabT : tab, hgt = Y1 - Y2 + 1;
        const tex = n < 46 && !s.tun, m = tex ? Math.min(30, Math.ceil((Y1 - Y2) / 14)) : 0, ia = 1 / za, ib = 1 / z2, v0 = (BANDS - 1 - (s.i % BANDS)) * BAND;

        // ground: flat colour, then its texture in thin slices so the grain keeps its perspective
        if (s.lk && s.lk === s.rk) { c.fillStyle = (s.lk === 1 ? T.wa : T.vo)[n]; c.fillRect(0, Y2, W, hgt); }
        else {
          c.fillStyle = ((s.i >> 2) & 1 ? T.g1 : T.g2)[n]; c.fillRect(0, Y2, W, hgt);
          if (tex && n < 42) {
            const aD = clamp((8 - n) / 3, 0, 1), aM = (1 - aD) * clamp((42 - n) / 9, 0, 1);
            for (let j = 0; j < m; j++) {
              const ta = tA + (1 - tA) * j / m, tb = tA + (1 - tA) * (j + 1) / m, fa = clamp((1 / (ia + (ib - ia) * ta) - z1) / SEG, 0, 1), fb = clamp((1 / (ia + (ib - ia) * tb) - z1) / SEG, 0, 1);
              const ya = s.sy1 + (s.sy2 - s.sy1) * ta, yb = s.sy1 + (s.sy2 - s.sy1) * tb, um = K * (ia + (ib - ia) * (ta + tb) / 2), fm = (fa + fb) / 2;
              const left = camX - s.xw - s.dxw * fm - HW / um, span = W / um, sy = v0 + (1 - fb) * BAND, sh = Math.max(0.05, (fb - fa) * BAND);
              if (aD > 0 && span / 4 <= GTW) { c.globalAlpha = aD * texA; c.drawImage(gd, mod(left / 4, GTW), sy, span / 4, sh, 0, yb, W, ya - yb + 0.7); }
              if (aM > 0 && span / 20 <= GTW) { c.globalAlpha = aM * texA; c.drawImage(gm, mod(left / 20, GTW), sy, span / 20, sh, 0, yb, W, ya - yb + 0.7); }
            }
            c.globalAlpha = 1;
          }
          if (s.lk) {
            const e1 = X1 - W1 * s.shl, e2 = X2 - W2 * nx.shl;
            c.fillStyle = (s.lk === 1 ? T.wa : T.vo)[n]; quad(c, 0, Y1 + 0.6, e1, Y1 + 0.6, e2, Y2, 0, Y2);
            if (s.lk === 1) {
              c.fillStyle = T.fm[n]; quad(c, e1 - W1 * 0.07, Y1 + 0.6, e1, Y1 + 0.6, e2, Y2, e2 - W2 * 0.07, Y2);
              if (glint && n > 3 && n < 130) { const hsh = (s.i * 7919 + Math.floor(g.t * 2.4 + s.i * 0.37) * 104729) % 997 / 997; if (hsh < 0.7) { c.globalAlpha = 0.16 + hsh * 0.5; c.fillStyle = A.glint; c.fillRect(e2 * hsh * 1.3 - 20, Y2, 16 + 70 * hsh * u2 * 30, Math.max(1, hgt * 0.35)); c.globalAlpha = 1; } }
            }
          }
          if (s.rk) { const e1 = X1 + W1 * s.shr, e2 = X2 + W2 * nx.shr; c.fillStyle = (s.rk === 1 ? T.wa : T.vo)[n]; quad(c, W, Y1 + 0.6, e1, Y1 + 0.6, e2, Y2, W, Y2); }
        }
        // shoulder or kerb, the edge line, the tarmac
        const k1 = W1 * KERB, k2 = W2 * KERB;
        c.fillStyle = s.kerb ? ((s.i >> 1) & 1 ? T.k1 : T.k2)[n] : T.sh[n];
        const Yb = Y1 + 0.8;
        const inner = 1;
        // each band is painted once, side by side, so nothing pale lies under the tarmac to show through at the joins
        if (n < 130) { quad(c, X1 - W1 - k1, Yb, X1 - W1 * 0.99, Yb, X2 - W2 * 0.99, Y2, X2 - W2 - k2, Y2); quad(c, X1 + W1 + k1, Yb, X1 + W1 * 0.99, Yb, X2 + W2 * 0.99, Y2, X2 + W2 + k2, Y2); }
        else quad(c, X1 - W1 - k1, Yb, X1 + W1 + k1, Yb, X2 + W2 + k2, Y2, X2 - W2 - k2, Y2);
        c.fillStyle = ((s.i / 3 | 0) & 1 ? T.r1 : T.r2)[n];
        quad(c, X1 - W1, Yb, X1 + W1, Yb, X2 + W2, Y2, X2 - W2, Y2);
        if (n < 130) { c.fillStyle = T.ln[n]; quad(c, X1 - W1 * 0.962, Yb, X1 - W1 * 0.928, Yb, X2 - W2 * 0.928, Y2, X2 - W2 * 0.962, Y2); quad(c, X1 + W1 * 0.962, Yb, X1 + W1 * 0.928, Yb, X2 + W2 * 0.928, Y2, X2 + W2 * 0.962, Y2); }
        if (n < 120 && s.i % 6 < 3) {
          c.fillStyle = T.dash[n];
          for (let k = -1; k <= 1; k += 2) { const a = X1 + W1 * k / 3, b = X2 + W2 * k / 3, l1 = W1 * 0.016, l2 = W2 * 0.016; quad(c, a - l1, Y1, a + l1, Y1, b + l2, Y2, b - l2, Y2); }
        } else if (night && n < 64 && s.i % 6 === 4 && !s.tun) {
          c.globalAlpha = 1 - n / 64; c.fillStyle = '#ffe9c0';
          const sw = clamp(W1 * 0.009, 1.2, 7), shh = clamp((Y1 - Y2) * 0.2, 1, 5);
          c.fillRect(X1 - W1 / 3 - sw, Y1 - shh, sw * 2, shh); c.fillRect(X1 + W1 / 3 - sw, Y1 - shh, sw * 2, shh);
          c.fillStyle = '#ff6a4a'; c.fillRect(X1 - W1 * 0.962 - sw, Y1 - shh, sw * 2, shh); c.fillRect(X1 + W1 * 0.962 - sw, Y1 - shh, sw * 2, shh);
          c.globalAlpha = 1;
        }
        if (s.cp) {
          if (s.cp === 99) { for (let k = 0; k < 12; k++) { c.fillStyle = (k + (s.i & 1)) & 1 ? '#e8e2d2' : '#1c1c22'; const a0 = -inner + k * inner / 6, a1 = a0 + inner / 6; quad(c, X1 + W1 * a0, Y1, X1 + W1 * a1, Y1, X2 + W2 * a1, Y2, X2 + W2 * a0, Y2); } }
          else { c.fillStyle = 'rgba(242,192,106,0.75)'; quad(c, X1 - W1 * inner, Y1, X1 + W1 * inner, Y1, X2 + W2 * inner, Y2, X2 - W2 * inner, Y2); }
        }
        if (s.tun && s.lit) { c.fillStyle = 'rgba(255,190,110,0.09)'; quad(c, X1 - W1 * 0.9, Y1, X1 + W1 * 0.9, Y1, X2 + W2 * 0.9, Y2, X2 - W2 * 0.9, Y2); }
        if (m) {
          c.globalAlpha = clamp((46 - n) / 14, 0, 1) * 0.95 * texA;
          for (let j = 0; j < m; j++) {
            const ta = tA + (1 - tA) * j / m, tb = tA + (1 - tA) * (j + 1) / m, tm = (ta + tb) / 2, fa = clamp((1 / (ia + (ib - ia) * ta) - z1) / SEG, 0, 1), fb = clamp((1 / (ia + (ib - ia) * tb) - z1) / SEG, 0, 1);
            const ya = s.sy1 + (s.sy2 - s.sy1) * ta, yb = s.sy1 + (s.sy2 - s.sy1) * tb, cx = s.sx1 + (s.sx2 - s.sx1) * tm, hw = (s.sw1 + (s.sw2 - s.sw1) * tm) * inner;
            c.drawImage(roadTex, 0, v0 + (1 - fb) * BAND, RTW, Math.max(0.05, (fb - fa) * BAND), cx - hw, yb, hw * 2, ya - yb + 0.7);
          }
          c.globalAlpha = 1;
        }
        if (s.haz) {
          const hz = s.haz, w2 = nx.haz ? nx.haz.w : hz.w * 0.5;
          c.globalAlpha = clamp(1.2 - n / 110, 0, 1);
          c.fillStyle = HAZ[hz.k]; quad(c, X1 + W1 * (hz.off - hz.w), Y1, X1 + W1 * (hz.off + hz.w), Y1, X2 + W2 * (hz.off + w2), Y2, X2 + W2 * (hz.off - w2), Y2);
          c.fillStyle = HAZ2[hz.k]; quad(c, X1 + W1 * (hz.off - hz.w * 0.5), Y1, X1 + W1 * (hz.off + hz.w * 0.3), Y1, X2 + W2 * (hz.off + w2 * 0.3), Y2, X2 + W2 * (hz.off - w2 * 0.5), Y2);
          c.globalAlpha = 1;
        }
        maxy = Y2;
      }
      // the player's own lights on the road
      if (th.night > 0.25 && !ps.tun) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = th.night * 0.42; c.drawImage(POOL, HW + g.lean * 58 - 700, HOR + 56, 1400, H - HOR - 210); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }

      // everything that stands up, far to near: scenery, walls, gates, traffic
      let wireX = 0, wireY = 0, wireU = 0, wireN = -99;
      const wet = th.wet, showTag = !AG.demo;
      for (let n = nEnd - 1; n > 0; n--) {
        const s = segs[bi + n];
        if (!s.vis) { s.cars.length = 0; continue; }
        const nT = s.things.length, nC = s.cars.length, wl = s.wl, wr = s.wr;
        if (!wl && !wr && !nT && !nC) continue;
        const u = s.sc1, X = s.sx1, Y = s.sy1, hid = Y > s.clip + 0.5, nx = segs[bi + n + 1], T = s.tun ? tabT : tab;
        if (hid) { c.save(); c.beginPath(); c.rect(0, 0, W, s.clip); c.clip(); }
        const fade = n > DRAW - 40 ? (DRAW - n) / 40 : 1;
        if (fade < 1) c.globalAlpha = fade;
        for (let k = 0; k < nT; k++) {
          const t = s.things[k]; if (t.front || t.gone) continue;
          const q = t.s, w = q.ww * u, h = q.wh * u; if (h < 2.5) continue;
          const tx = X + u * t.off * ROAD, x0 = tx - w * q.ax;
          if (x0 > W || x0 + w < 0) { if (t.wire) wireN = -99; continue; }
          c.drawImage(q.img, x0, Y - h * q.ay, w, h);
          if (t.lamp && wet && n < 100) { c.globalCompositeOperation = 'lighter'; const rx = X + Math.sign(t.off) * s.sw1 * 0.62, rw = Math.max(6, 520 * u); c.drawImage(g.wetLamp, rx - rw / 2, Y, rw, Math.min(360, 2600 * u)); c.globalCompositeOperation = 'source-over'; }
          if (t.wire) {
            const ty = Y - 1850 * u;
            if (wireN - n < 16 && wireN > n) { c.strokeStyle = A.wire; c.lineWidth = Math.max(0.8, 5 * u); c.beginPath(); for (const e of [-250, 250]) { c.moveTo(wireX + e * wireU, wireY); c.quadraticCurveTo((wireX + tx) / 2 + e * (u + wireU) / 2, (wireY + ty) / 2 + 150 * (u + wireU) / 2, tx + e * u, ty); } c.stroke(); }
            wireX = tx; wireY = ty; wireU = u; wireN = n;
          }
        }
        if (s.tun) {
          const xa = X - s.sw1 * WALLX, xb = s.sx2 - s.sw2 * WALLX, xc = X + s.sw1 * WALLX, xd = s.sx2 + s.sw2 * WALLX, ya = Y - u * 1500, yb = s.sy2 - s.sc2 * 1500;
          wall(c, T, s, n, -1, 4, 1500, 1500); wall(c, T, s, n, 1, 4, 1500, 1500);
          c.fillStyle = T.cl[n]; quad(c, xa, ya, xc, ya, xd, yb, xb, yb);
          if (s.lit) { c.fillStyle = '#ffd6a0'; quad(c, X - s.sw1 * 0.2, ya, X + s.sw1 * 0.2, ya, s.sx2 + s.sw2 * 0.2, yb, s.sx2 - s.sw2 * 0.2, yb); }
          const pv = segs[bi + n - 1];
          if (pv && !pv.tun) {
            // the portal: an earth bank with a concrete mouth
            const sw = s.sw1; c.fillStyle = tab.g2[n];
            c.beginPath(); c.moveTo(X - sw * 6, Y + 2); c.lineTo(X - sw * 6, Y - u * 600); c.lineTo(X - sw * 2.2, Y - u * 2500); c.lineTo(X + sw * 2.2, Y - u * 2500); c.lineTo(X + sw * 6, Y - u * 600); c.lineTo(X + sw * 6, Y + 2);
            c.lineTo(xc, Y + 2); c.lineTo(xc, ya); c.lineTo(xa, ya); c.lineTo(xa, Y + 2); c.closePath(); c.fill();
            c.strokeStyle = tab.wl[1][0][n]; c.lineWidth = Math.max(1.5, u * 260); c.lineJoin = 'miter';
            c.beginPath(); c.moveTo(xa - u * 130, Y + 2); c.lineTo(xa - u * 130, ya - u * 130); c.lineTo(xc + u * 130, ya - u * 130); c.lineTo(xc + u * 130, Y + 2); c.stroke();
          }
        } else {
          if (wl) wall(c, T, s, n, -1, wl, s.hl, nx.wl === wl ? nx.hl : s.hl);
          if (wr) wall(c, T, s, n, 1, wr, s.hr, nx.wr === wr ? nx.hr : s.hr);
        }
        for (let k = 0; k < nT; k++) {
          const t = s.things[k]; if (!t.front || t.gone) continue;
          const q = t.s, w = q.ww * u, h = q.wh * u; if (h < 2.5) continue;
          c.drawImage(q.img, X + u * t.off * ROAD - w * q.ax, Y - h * q.ay, w, h);
        }
        for (let k = 0; k < nC; k++) {
          const car = s.cars[k], zc = car.z - pos, uu = K / zc, kf = (car.z - s.i * SEG) / SEG, q = car.sp, w = q.ww * uu, h = q.wh * uu;
          const cx = HW + uu * (s.xw + s.dxw * kf + car.off * ROAD - camX), cy = HOR - uu * (s.y1 + (s.y2 - s.y1) * kf - camY);
          if (h < 2 || cx + w < 0 || cx - w > W) continue;
          c.drawImage(SHADOW, cx - w * 0.6, cy - w * 0.1, w * 1.2, w * 0.2);
          if (wet && n < 80 && !s.tun) { c.globalCompositeOperation = 'lighter'; c.drawImage(g.wetRed, cx - w * 0.5, cy, w, w * 0.9); c.globalCompositeOperation = 'source-over'; }
          c.drawImage(q.img, cx - w * q.ax, cy - h * q.ay, w, h);
          if (car.brk > 0 && n < 90) { c.globalCompositeOperation = 'lighter'; c.drawImage(g.redImg, cx - w * 0.75, cy - h * 0.62, w * 1.5, h * 0.6); c.globalCompositeOperation = 'source-over'; }
          if (th.rain > 0 && n < 44 && !s.tun) { c.globalAlpha = 0.5 * fade; c.drawImage(g.sprayImg, cx - w * 0.8, cy - w * 0.4, w * 1.6, w * 0.56); c.globalAlpha = fade; }
          if (car.rival && showTag && n < 70 && n > 2) { const fs = clamp(30 * uu / 0.3, 15, 30); c.globalAlpha = 0.9 * fade; gfx.text(c, car.rival.name.toUpperCase(), cx, cy - h - fs * 0.8, fs, '#f4ead6', 'center', 'ui', 700); c.globalAlpha = fade; }
        }
        s.cars.length = 0;
        if (fade < 1) c.globalAlpha = 1;
        if (hid) c.restore();
      }
      if (segs[bi].cars.length) segs[bi].cars.length = 0;
      g.inTun = ps.tun;
    }

    function drawPlayer(c) {
      const sp = g.speed / MAXV, fr = clamp(Math.round(g.lean * 2.3) + 2, 0, 4), q = (g.braking && g.phase === 'go' ? g.psp.brake : g.psp.run)[fr];
      const bob = Math.sin(g.t * 46) * sp * 1.5 + (g.off ? Math.sin(g.t * 70) * 5 * Math.min(1, sp * 3) : 0) - g.bump * 12;
      const x = HW + g.lean * 58, y = H - 154 + bob, th = g.A.th;
      // slipstream: the air folding round the car ahead
      if (g.slip > 0.15 && !AG.demo) { c.globalAlpha = g.slip * 0.5; c.strokeStyle = '#cfe9ee'; c.lineWidth = 3; c.beginPath(); for (let k = 0; k < 8; k++) { const a = ((g.t * 2.6 + k * 0.37) % 1), sx = (k % 2 ? 1 : -1) * (150 + (k * 53 % 190)), yy = H - 520 + a * 380; c.moveTo(x + sx * (0.5 + a * 0.7), yy); c.lineTo(x + sx * (0.56 + a * 0.76), yy + 46 + a * 50); } c.stroke(); c.globalAlpha = 1; }
      c.drawImage(SHADOW, x - 290, y - 70, 580, 190);
      if (th.wet && !g.inTun) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = g.braking ? 1 : 0.6; c.drawImage(g.wetRed, x - 230, y + 88, 460, 80); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
      // smoke, dust, spray and exhaust flame
      for (const p of g.puffs) { if (!p.on) continue; const k = p.t / p.life, r = p.r + p.gr * k; c.globalAlpha = p.a * (1 - k) * (k < 0.15 ? k / 0.15 : 1); c.drawImage(p.img, p.x - r, p.y - r, r * 2, r * 2); }
      c.globalAlpha = 1;
      c.drawImage(q.img, x - q.img.width * q.ax, y - q.img.height * q.ay);
      if (g.boosting) { c.globalCompositeOperation = 'lighter'; for (const ex of g.exh) { const fl = 0.8 + Math.sin(g.t * 60 + ex) * 0.2; c.drawImage(g.flameImg, x + ex - 30 * fl, y + 44, 60 * fl, 60 * fl); } c.globalCompositeOperation = 'source-over'; }
    }

    function drawWeather(c) {
      const th = g.A.th, sp = g.speed / MAXV, tun = g.inTun;
      const fogA = clamp(g.fogK * (th.dust ? 0.86 : 0.8) + th.rain * 0.1 + th.dust * 0.12, 0, 0.92);
      if (fogA > 0.01 && !tun) { c.globalAlpha = fogA; c.drawImage(g.A.fog, 0, 0, W, H); c.globalAlpha = 1; }
      const tile = (img, ox, oy, size, a) => { if (a <= 0.01) return; c.globalAlpha = a; ox = -mod(ox, size); oy = mod(oy, size) - size; for (let yy = oy; yy < H; yy += size) for (let xx = ox; xx < W; xx += size) c.drawImage(img, xx, yy, size, size); c.globalAlpha = 1; };
      if (!tun) {
        if (th.rain > 0) { const im = weather('rain'); tile(im, g.t * 240 + g.sky * 3, g.t * (1700 + sp * 900), 1024, th.rain * 0.62); tile(im, g.t * 130 + g.sky * 2 + 300, g.t * (1100 + sp * 500), 1500, th.rain * 0.4); }
        if (th.snow > 0) { const im = weather('snow'); tile(im, Math.sin(g.t * 0.5) * 80 + g.sky * 3, g.t * (200 + sp * 500), 1024, th.snow * 0.8); tile(im, g.sky * 2 + 500 + Math.sin(g.t * 0.37) * 120, g.t * (300 + sp * 900), 1700, th.snow * 0.55); }
        if (th.dust > 0) { const im = weather('dust'); tile(im, g.t * 1500, g.t * 60, 1024, (0.14 + g.fogK * 0.6) * th.dust); }
      }
      // speed streaks at the edge of vision
      const k = clamp((sp - 0.96) * 3, 0, 0.3) + (g.boosting ? 0.5 : 0);
      if (k > 0.02 && !AG.demo) {
        c.globalAlpha = k * 0.5; c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath();
        for (let i = 0; i < 14; i++) { const a = (i * 0.449 + 0.3) % TAU, r0 = 600 + ((g.t * 1300 + i * 173) % 420), ca = Math.cos(a) * 1.55, sa = Math.sin(a) * 0.85; c.moveTo(HW + ca * r0, H * 0.48 + sa * r0); c.lineTo(HW + ca * (r0 + 70 + k * 120), H * 0.48 + sa * (r0 + 70 + k * 120)); }
        c.stroke(); c.globalAlpha = 1;
      }
      if (g.veil > 0.01) { c.globalAlpha = g.veil; c.fillStyle = '#06060a'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
    }
    const WEATHER = {};
    function weather(kind) { return WEATHER[kind] || (WEATHER[kind] = paintWeather(kind, rng(kind.length * 991))); }

    /* ---------- HUD ---------- */
    function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath(); }
    function panel(c, x, y, w, h, accent, a) { rr(c, x, y, w, h, 12); c.fillStyle = 'rgba(12,13,20,' + (a === undefined ? 0.62 : a) + ')'; c.fill(); c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 1.5; c.stroke(); if (accent) { c.fillStyle = accent; c.fillRect(x + 16, y, 54, 3); } }
    function star(c, x, y, r, on, col) {
      c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i & 1 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath();
      if (on) { c.fillStyle = col || '#f2c06a'; c.fill(); } else { c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 2; c.stroke(); }
    }
    const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];
    function drawHud(c) {
      const st = g.st, th = g.A.th, acc = th.accent, sp = g.speed / MAXV, trip = g.run === 0, pack = st.kind === 1 && trip;
      // stage card
      panel(c, 44, 36, 420, pack || !trip ? 122 : 176, acc);
      gfx.text(c, g.run === 2 ? 'OPEN ROAD \u00b7 LEG ' + (g.leg + 1) : 'STAGE ' + (g.stIdx + 1) + ' \u00b7 ' + (g.run === 1 ? 'TIME ATTACK' : pack ? 'PACK RACE' : 'SPRINT'), 66, 64, 22, acc, 'left', 'ui', 700);
      gfx.text(c, g.run === 2 ? g.A.reg.name : st.name, 66, 100, 34, '#f4efe6', 'left', 'display');
      if (pack) { gfx.text(c, 'POSITION', 66, 136, 20, 'rgba(255,255,255,0.6)', 'left', 'ui', 700); gfx.text(c, ORD[g.place] + ' of ' + (g.nRiv + 1), 190, 135, 26, g.place <= 1 ? '#f2c06a' : '#f4efe6', 'left', 'ui', 700); }
      else if (trip) for (let k = 0; k < 2; k++) { const tt = k ? g.T2 : g.T3, live = g.clock <= tt; c.globalAlpha = live ? 1 : 0.35; for (let i = 0; i < 3 - k; i++) star(c, 78 + i * 26, 142 + k * 32, 11, true); gfx.text(c, fmtTime(tt), 176, 143 + k * 32, 24, '#f4efe6', 'left', 'ui', 700); c.globalAlpha = 1; }
      else if (g.run === 1) { gfx.text(c, 'BEST  ' + fmtTime(save.ta[g.stIdx]), 66, 136, 22, 'rgba(255,255,255,0.7)', 'left', 'ui', 700); }
      else gfx.text(c, 'RECORD  ' + save.cruise + (save.cruise === 1 ? ' gate' : ' gates'), 66, 136, 22, 'rgba(255,255,255,0.7)', 'left', 'ui', 700);
      // the clock
      const low = g.time < 6 && g.phase === 'go' && g.run !== 1, big = g.run === 1 ? fmtTime(g.clock) : String(Math.ceil(Math.max(0, g.time)));
      panel(c, HW - 130, 30, 260, 136, null, 0.5);
      gfx.text(c, g.run === 1 ? 'ELAPSED' : 'TIME', HW, 56, 20, low ? '#ff6a5a' : acc, 'center', 'ui', 700);
      gfx.text(c, big, HW, 104, g.run === 1 ? 46 : low ? 70 + Math.sin(g.t * 12) * 4 : 66, low ? '#ff6a5a' : '#fff', 'center', 'display');
      if (g.run !== 1) gfx.text(c, fmtTime(g.clock), HW, 148, 20, 'rgba(255,255,255,0.6)', 'center', 'ui', 700);
      // score
      panel(c, W - 364, 36, 320, 96, null, 0.5);
      gfx.text(c, 'SCORE', W - 66, 60, 20, acc, 'right', 'ui', 700);
      gfx.text(c, fmt(g.score), W - 66, 98, 38, '#fff', 'right', 'display');
      // speed, gear and boost
      const px = W - 404, py = H - 196;
      panel(c, px, py, 360, 160, null, 0.6);
      gfx.text(c, String(Math.round(sp * 262)), px + 206, py + 62, 76, '#fff', 'right', 'display');
      gfx.text(c, 'KM/H', px + 216, py + 84, 18, 'rgba(255,255,255,0.6)', 'left', 'ui', 700);
      gfx.text(c, String(g.gear), px + 316, py + 44, 44, acc, 'center', 'display'); gfx.text(c, 'GEAR', px + 316, py + 84, 16, 'rgba(255,255,255,0.5)', 'center', 'ui', 700);
      c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(px + 24, py + 112, 312, 8);
      c.fillStyle = sp > 1.01 ? '#f2c06a' : '#e8e2d6'; c.fillRect(px + 24, py + 112, 312 * clamp(sp / 1.3, 0, 1), 8);
      c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(px + 86, py + 134, 250, 10);
      c.fillStyle = g.boosting ? '#ffd28a' : g.boost >= 0.1 ? '#e9944e' : '#7a5a44'; c.fillRect(px + 86, py + 134, 250 * g.boost, 10);
      gfx.text(c, 'BOOST', px + 24, py + 140, 16, g.boost >= 0.1 ? '#e9944e' : 'rgba(255,255,255,0.45)', 'left', 'ui', 700);
      // route progress with its gates
      const bx = 44, by = H - 108, bw = 520;
      panel(c, bx, by, bw, 72, null, 0.6);
      const x0 = bx + 26, x1 = bx + bw - 26, yy = by + 44, total = g.fin * SEG, pf = clamp((g.pos + PLAYER_Z) / total, 0, 1);
      gfx.text(c, g.run === 2 ? 'NEXT REGION' : 'ROUTE', x0, by + 20, 16, 'rgba(255,255,255,0.55)', 'left', 'ui', 700);
      gfx.text(c, Math.round(pf * 100) + '%', x1, by + 20, 16, 'rgba(255,255,255,0.55)', 'right', 'ui', 700);
      c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(x0, yy - 2, x1 - x0, 4);
      c.fillStyle = acc; c.fillRect(x0, yy - 2, (x1 - x0) * pf, 4);
      for (let k = 0; k < g.cpZ.length; k++) { const cx = x0 + (x1 - x0) * g.cpZ[k] / total; c.fillStyle = k < g.nextCp ? acc : 'rgba(255,255,255,0.6)'; c.fillRect(cx - 2, yy - 9, 4, 18); }
      c.fillStyle = '#e8e2d2'; c.fillRect(x1 - 2, yy - 11, 4, 22);
      if (pack) for (const car of g.cars) if (car.rival && !car.dead) { const cx = x0 + (x1 - x0) * clamp(car.z / total, 0, 1); c.fillStyle = '#d9705a'; c.beginPath(); c.arc(cx, yy, 5, 0, TAU); c.fill(); }
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(x0 + (x1 - x0) * pf, yy - 12); c.lineTo(x0 + (x1 - x0) * pf + 8, yy); c.lineTo(x0 + (x1 - x0) * pf, yy + 12); c.lineTo(x0 + (x1 - x0) * pf - 8, yy); c.fill();
      // state lights: slipstream, surface, wind
      let lab = null, lc = '#cfe9ee';
      if (g.slip > 0.4) lab = 'SLIPSTREAM'; else if (g.surf === 'ice') lab = 'ICE'; else if (g.surf === 'water') lab = 'STANDING WATER'; else if (g.surf === 'sand') { lab = 'SAND'; lc = '#e0b890'; } else if (g.segs[Math.min(g.LEN - 1, Math.floor((g.pos + PLAYER_Z) / SEG))].wind) lab = 'CROSSWIND';
      if (lab) { c.globalAlpha = 0.75 + Math.sin(g.t * 9) * 0.2; gfx.text(c, lab, HW, H * 0.7, 26, lc, 'center', 'ui', 700); c.globalAlpha = 1; }
    }
    function drawBanner(c) {
      const b = g.ban;
      if (b.t < b.dur) {
        const a = clamp(Math.min(b.t * 5, (b.dur - b.t) * 3), 0, 1), slide = (1 - Math.min(1, b.t * 4)) * 50;
        c.globalAlpha = a * 0.4; c.fillStyle = '#0a0a10'; c.fillRect(0, H * 0.3 - 66, W, b.sub ? 168 : 124);
        c.globalAlpha = a; c.fillStyle = b.col; c.fillRect(HW - 240 + slide, H * 0.3 - 66, 480, 3);
        gfx.text(c, b.title, HW - slide, H * 0.3, 78, '#fff', 'center', 'display');
        if (b.sub) gfx.text(c, b.sub, HW + slide, H * 0.3 + 66, 32, b.col, 'center', 'ui', 700);
        c.globalAlpha = 1;
      }
      if (g.phase === 'count' && g.mode === 'drive') { const n = Math.ceil(2.4 - g.phaseT), f = 1 - (2.4 - g.phaseT - (n - 1)) / 0.8; if (n > 0 && n <= 3) { c.globalAlpha = clamp(1.3 - f, 0, 1); gfx.text(c, String(n), HW, H * 0.55, 150 + f * 50, '#fff', 'center', 'display'); c.globalAlpha = 1; } }
      else if (g.phase === 'go' && g.phaseT < 0.8 && g.clock < 1 && g.mode === 'drive') { c.globalAlpha = clamp(1 - g.phaseT / 0.8, 0, 1); gfx.text(c, 'GO', HW, H * 0.55, 170 + g.phaseT * 80, '#f2c06a', 'center', 'display'); c.globalAlpha = 1; }
    }
    function drawCaption(c) {
      if (g.cap.t > 0) {
        const a = clamp(Math.min(g.cap.t * 3, (3.2 - g.cap.t) * 6), 0, 1); c.font = '500 30px ' + gfx.FONT_UI; const w = c.measureText(g.cap.text).width + 150;
        c.globalAlpha = a; rr(c, HW - w / 2, H - 172, w, 54, 27); c.fillStyle = 'rgba(10,10,16,0.72)'; c.fill();
        gfx.text(c, 'DUSK RADIO', HW - w / 2 + 24, H - 144, 15, '#e9a25e', 'left', 'ui', 700);
        gfx.text(c, g.cap.text, HW + 50, H - 144, 30, '#f4efe6', 'center', 'ui', 500); c.globalAlpha = 1;
      }
      if (g.note.t > 0) { c.globalAlpha = clamp(g.note.t * 2, 0, 1); gfx.text(c, g.note.text, HW, H - 208, 26, '#f2c06a', 'center', 'ui', 700); c.globalAlpha = 1; }
    }

    /* ================= the route map ================= */
    const NODE = [[96, 770], [214, 664], [150, 540], [292, 462], [410, 556], [528, 462], [604, 336], [730, 418], [828, 304], [912, 452], [1016, 560], [1048, 396], [944, 250], [1046, 112]];
    const MX = 70, MY = 150, MODES = ['ROAD TRIP', 'TIME ATTACK', 'OPEN ROAD'];
    const roadLen = spec => { let n = 0; for (const tok of spec.split(/\s+/)) { const m = /^([slr])(\d+)/.exec(tok); if (m) n += +m[2]; } return n; };
    const LENS = STAGES.map(s => roadLen(s.road));
    function routePath(c, upto) {
      c.beginPath(); c.moveTo(NODE[0][0], NODE[0][1]);
      for (let i = 0; i < upto; i++) { const p0 = NODE[Math.max(0, i - 1)], p1 = NODE[i], p2 = NODE[i + 1], p3 = NODE[Math.min(NODE.length - 1, i + 2)]; c.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 5, p1[1] + (p2[1] - p0[1]) / 5, p2[0] - (p3[0] - p1[0]) / 5, p2[1] - (p3[1] - p1[1]) / 5, p2[0], p2[1]); }
    }
    let MAP = null;
    function paintMap() {
      const cv = canvas(W, H), c = cv.getContext('2d'), r = rng(20261218);
      let gr = c.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#12141d'); gr.addColorStop(1, '#191822'); c.fillStyle = gr; c.fillRect(0, 0, W, H);
      c.save(); rr(c, MX - 20, MY - 20, 1160, 890, 18); c.clip(); c.translate(MX, MY);
      gr = c.createLinearGradient(0, 0, 1120, 850); gr.addColorStop(0, '#1d2630'); gr.addColorStop(0.5, '#232531'); gr.addColorStop(1, '#2a2632'); c.fillStyle = gr; c.fillRect(-20, -20, 1160, 890);
      // washes of colour for the five regions
      const wash = (x, y, rx, ry, col) => { const g2 = c.createRadialGradient(x, y, 0, x, y, 1); g2.addColorStop(0, col); g2.addColorStop(1, 'rgba(0,0,0,0)'); c.save(); c.translate(x, y); c.scale(rx, ry); c.fillStyle = g2; c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill(); c.restore(); };
      wash(410, 500, 250, 210, 'rgba(44,84,66,0.75)'); wash(720, 350, 230, 190, 'rgba(70,76,108,0.6)'); wash(960, 520, 220, 180, 'rgba(128,88,70,0.6)'); wash(1010, 220, 230, 230, 'rgba(120,112,140,0.62)'); wash(180, 640, 200, 240, 'rgba(96,84,64,0.5)');
      // the sea, with a shoreline that wanders
      c.beginPath(); c.moveTo(-20, 300); const shore = [[40, 380], [10, 470], [70, 560], [20, 660], [60, 760], [150, 830], [330, 870], [330, 900], [-20, 900]]; let px = -20, py = 300;
      for (const p of shore) { c.quadraticCurveTo(px + (p[0] - px) * 0.2 + 30, (py + p[1]) / 2, p[0], p[1]); px = p[0]; py = p[1]; }
      c.closePath(); gr = c.createLinearGradient(0, 300, 200, 900); gr.addColorStop(0, '#1c3540'); gr.addColorStop(1, '#234852'); c.fillStyle = gr; c.fill(); c.strokeStyle = 'rgba(200,190,160,0.5)'; c.lineWidth = 2.5; c.stroke();
      c.strokeStyle = 'rgba(150,190,196,0.22)'; c.lineWidth = 1.5; for (let i = 0; i < 46; i++) { const x = -10 + r() * 90 + (i > 30 ? r() * 200 : 0), y = i > 30 ? 800 + r() * 70 : 330 + r() * 500; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 7, y - 4, x + 14, y); c.quadraticCurveTo(x + 21, y + 4, x + 28, y); c.stroke(); }
      // little drawn features: firs, city blocks, dunes, peaks
      for (let i = 0; i < 150; i++) { const a = r() * TAU, d = Math.sqrt(r()), x = 410 + Math.cos(a) * d * 215, y = 500 + Math.sin(a) * d * 170, s = 7 + r() * 7; c.fillStyle = 'rgba(' + (40 + r() * 20 | 0) + ',' + (92 + r() * 30 | 0) + ',76,0.8)'; c.beginPath(); c.moveTo(x - s * 0.5, y); c.lineTo(x, y - s * 1.5); c.lineTo(x + s * 0.5, y); c.fill(); }
      for (let i = 0; i < 90; i++) { const x = 560 + Math.floor(r() * 16) * 20, y = 220 + Math.floor(r() * 13) * 20, d = Math.hypot((x - 720) / 210, (y - 350) / 170); if (d > 1) continue; c.fillStyle = 'rgba(92,98,128,' + (0.75 - d * 0.5) + ')'; c.fillRect(x, y, 14, 14); if (r() < 0.6) { c.fillStyle = 'rgba(242,192,106,0.75)'; c.fillRect(x + 3 + (r() * 6 | 0), y + 3 + (r() * 6 | 0), 3, 3); } }
      c.strokeStyle = 'rgba(214,170,130,0.4)'; c.lineWidth = 2; for (let i = 0; i < 34; i++) { const a = r() * TAU, d = Math.sqrt(r()), x = 960 + Math.cos(a) * d * 190, y = 520 + Math.sin(a) * d * 140, s = 14 + r() * 18; c.beginPath(); c.arc(x, y + s, s, Math.PI * 1.2, Math.PI * 1.8); c.stroke(); }
      for (let i = 0; i < 40; i++) { const a = r() * TAU, d = Math.sqrt(r()), x = 1010 + Math.cos(a) * d * 190, y = 230 + Math.sin(a) * d * 190, s = 16 + r() * 26; c.fillStyle = 'rgba(96,90,112,0.9)'; c.beginPath(); c.moveTo(x - s, y); c.lineTo(x, y - s * 1.25); c.lineTo(x + s, y); c.fill(); c.fillStyle = 'rgba(206,196,206,0.85)'; c.beginPath(); c.moveTo(x - s * 0.34, y - s * 0.82); c.lineTo(x, y - s * 1.25); c.lineTo(x + s * 0.4, y - s * 0.75); c.lineTo(x + s * 0.1, y - s * 0.9); c.lineTo(x - s * 0.1, y - s * 0.72); c.fill(); c.fillStyle = 'rgba(240,176,144,0.5)'; c.beginPath(); c.moveTo(x, y - s * 1.25); c.lineTo(x + s, y); c.lineTo(x + s * 0.3, y); c.fill(); }
      for (let i = 0; i < 60; i++) { const x = 100 + r() * 180, y = 480 + r() * 330; c.strokeStyle = 'rgba(170,160,110,0.5)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 3, y - 8); c.moveTo(x, y); c.lineTo(x + 3, y - 9); c.stroke(); }
      // grid and compass
      c.strokeStyle = 'rgba(255,255,255,0.035)'; c.lineWidth = 1; for (let x = 0; x < 1140; x += 80) { c.beginPath(); c.moveTo(x, -20); c.lineTo(x, 870); c.stroke(); } for (let y = 10; y < 870; y += 80) { c.beginPath(); c.moveTo(-20, y); c.lineTo(1140, y); c.stroke(); }
      c.save(); c.translate(120, 110); c.strokeStyle = 'rgba(255,255,255,0.3)'; c.fillStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, 34, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(0, -46); c.lineTo(7, 0); c.lineTo(0, 12); c.lineTo(-7, 0); c.closePath(); c.fill(); gfx.text(c, 'N', 0, -62, 18, 'rgba(255,255,255,0.5)', 'center', 'ui', 700); c.restore();
      // the whole road, faint, under the driven part
      c.lineCap = 'round'; c.lineJoin = 'round';
      routePath(c, NODE.length - 1); c.strokeStyle = 'rgba(10,10,16,0.75)'; c.lineWidth = 13; c.stroke(); c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 3; c.setLineDash([3, 12]); c.stroke(); c.setLineDash([]);
      const lab = (t, x, y, col) => { gfx.text(c, t, x, y, 19, col, 'center', 'ui', 700); };
      lab('SALTMARSH COAST', 250, 790, 'rgba(214,190,150,0.8)'); lab('HOLLOW PINES', 410, 650, 'rgba(140,190,160,0.8)'); lab('LANTERNSIDE', 720, 505, 'rgba(170,176,214,0.85)'); lab('CINDER FLATS', 950, 640, 'rgba(222,170,130,0.85)'); lab('SKYBREAK PASS', 860, 150, 'rgba(214,204,224,0.85)');
      c.restore();
      rr(c, MX - 20, MY - 20, 1160, 890, 18); c.strokeStyle = 'rgba(255,255,255,0.14)'; c.lineWidth = 2; c.stroke();
      return cv;
    }
    function glyph(c, x, y, k, label) {
      const keys = AG.settings.prompts === 'keys', txt = keys ? { A: 'Space', B: 'X', X: 'C', Y: 'V' }[k] : k;
      c.font = '700 22px ' + gfx.FONT_UI; const w = keys ? c.measureText(txt).width + 22 : 38;
      rr(c, x, y - 19, w, 38, keys ? 8 : 19); c.fillStyle = 'rgba(255,255,255,0.1)'; c.fill(); c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1.5; c.stroke();
      gfx.text(c, txt, x + w / 2, y + 1, 22, '#fff', 'center', 'ui', 700);
      gfx.text(c, label, x + w + 12, y + 1, 24, 'rgba(255,255,255,0.85)', 'left', 'ui', 500);
      return x + w + 12 + c.measureText(label).width * (24 / 22) + 40;
    }
    function wrapText(c, text, x, y, maxW, lh, size, col) {
      c.font = '500 ' + size + 'px ' + gfx.FONT_UI; let line = '';
      for (const w of text.split(' ')) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { gfx.text(c, line, x, y, size, col, 'left', 'ui', 500); y += lh; line = w; } else line = t; }
      if (line) gfx.text(c, line, x, y, size, col, 'left', 'ui', 500);
      return y + lh;
    }
    function openMap(idx) {
      g.mode = 'map'; const m = g.menu; m.lock = 0.35; m.arm = 0; m.t = 0;
      let cont = 0; while (cont < save.open && (save.stars[cont] || 0) > 0) cont++;
      m.idx = idx === undefined ? Math.min(cont, save.open) : clamp(idx, 0, save.open);
      if (!MAP || !MAP.ok) { MAP = paintMap(); MAP.ok = fontsReady(); }
      AG.audio.engine(0, 0);
    }
    function updateMap(dt, ctl) {
      const m = g.menu; m.lock = Math.max(0, m.lock - dt); m.t += dt; m.arm = Math.max(0, m.arm - dt); m.carT = Math.max(0, m.carT - dt);
      if (m.lock > 0) return;
      const step = g.nx || -g.ny;
      if (step) { const ni = clamp(m.idx + step, 0, save.open); if (ni !== m.idx) { m.idx = ni; snd('move'); } }
      if (ctl.hit.y) { save.mode = (save.mode + 1) % 3; snd('move'); persist(); }
      if (ctl.hit.x) { let k = save.car; for (let i = 0; i < CARS.length; i++) { k = (k + 1) % CARS.length; if (carOpen(k)) break; } if (k !== save.car) { save.car = k; m.carT = 0.3; snd('move'); persist(); } else { const nxt = CARS.find((cc, i) => !carOpen(i)); note(nxt ? (nxt.need < 0 ? nxt.name + ' unlocks when the trip is finished' : nxt.name + ' unlocks at ' + nxt.need + ' stars') : ''); snd('back'); } }
      if (ctl.hit.b) { if (m.arm > 0) { g.over = true; return; } m.arm = 2.5; snd('back'); }
      if (ctl.hit.a) {
        if (save.mode === 1 && !(save.stars[m.idx] > 0)) { note('Finish this stage on the road trip first'); snd('back'); return; }
        snd('select');
        if (save.mode === 2) { g.cruiseSeed = Math.floor(Math.random() * 1e6); g.legsDone = 0; startStage(0, 2, 0); }
        else startStage(m.idx, save.mode, 0);
      }
    }
    function drawMap(c) {
      const m = g.menu, acc = '#e9944e';
      c.drawImage(MAP, 0, 0);
      gfx.text(c, 'REDLINE DUSK', 54, 62, 44, '#f4efe6', 'left', 'display'); gfx.text(c, 'THE LONG WAY ROUND', 58, 104, 22, acc, 'left', 'ui', 700);
      const ts = totalStars(); star(c, 1124, 76, 17, true); gfx.text(c, ts + ' / ' + TOTAL_STARS, 1150, 78, 30, '#f4efe6', 'left', 'ui', 700);
      c.save(); c.translate(MX, MY); c.lineCap = 'round'; c.lineJoin = 'round';
      // the road as far as it has been opened
      routePath(c, save.open); c.strokeStyle = '#0c0c12'; c.lineWidth = 13; c.stroke(); c.strokeStyle = '#d9cfba'; c.lineWidth = 6; c.stroke();
      c.strokeStyle = '#b4492f'; c.lineWidth = 2; c.setLineDash([14, 14]); c.lineDashOffset = -m.t * 22; c.stroke(); c.setLineDash([]);
      for (let i = 0; i < NODE.length; i++) {
        const p = NODE[i], open = i <= save.open, sel = i === m.idx, st = save.stars[i] || 0, pack = STAGES[i].kind === 1;
        if (sel) { const pr = 24 + Math.sin(m.t * 5) * 3; c.strokeStyle = acc; c.lineWidth = 3; c.beginPath(); c.arc(p[0], p[1], pr, 0, TAU); c.stroke(); }
        c.fillStyle = open ? (st ? '#f2c06a' : '#f4efe6') : '#4a4a56'; c.strokeStyle = '#0c0c12'; c.lineWidth = 4;
        c.beginPath(); if (pack) { c.moveTo(p[0], p[1] - 14); c.lineTo(p[0] + 14, p[1]); c.lineTo(p[0], p[1] + 14); c.lineTo(p[0] - 14, p[1]); c.closePath(); } else c.arc(p[0], p[1], 11, 0, TAU); c.fill(); c.stroke();
        gfx.text(c, String(i + 1), p[0], p[1] + 1, 14, '#14141a', 'center', 'ui', 700);
        if (open) for (let k = 0; k < 3; k++) star(c, p[0] - 16 + k * 16, p[1] + 30, 6.5, k < st);
      }
      gfx.text(c, 'SUMMIT', NODE[13][0], NODE[13][1] - 34, 17, 'rgba(255,255,255,0.7)', 'center', 'ui', 700);
      c.restore();

      // the right-hand column: mode, stage, car
      const x = 1244, w = 620;
      MODES.forEach((t, i) => { const on = i === save.mode, tx = x + i * (w / 3); rr(c, tx, 150, w / 3 - 10, 46, 10); c.fillStyle = on ? acc : 'rgba(255,255,255,0.06)'; c.fill(); gfx.text(c, t, tx + (w / 3 - 10) / 2, 174, 20, on ? '#14141a' : 'rgba(255,255,255,0.6)', 'center', 'ui', 700); });
      panel(c, x, 212, w, 400, acc, 0.72);
      if (save.mode === 2) {
        gfx.text(c, 'NO MAP, NO FINISH LINE', x + 30, 250, 20, acc, 'left', 'ui', 700); gfx.text(c, 'Open Road', x + 30, 300, 46, '#f4efe6', 'left', 'display');
        wrapText(c, 'One region after another through the tunnels, for as long as the clock lasts. Every gate adds time; every leg asks for a little more.', x + 30, 356, w - 60, 34, 25, 'rgba(255,255,255,0.78)');
        gfx.text(c, 'Most gates in one run', x + 30, 510, 24, 'rgba(255,255,255,0.6)', 'left', 'ui', 500); gfx.text(c, String(save.cruise), x + w - 30, 508, 40, '#f4efe6', 'right', 'display');
      } else {
        const i = m.idx, st = STAGES[i], reg = REG[st.reg], len = LENS[i], t3 = g.debug.fins[i] / (60 * 0.93) + 1.5, t2 = g.debug.fins[i] / (60 * 0.82) + 2.5, ta = save.mode === 1;
        gfx.text(c, 'STAGE ' + (i + 1) + ' OF ' + STAGES.length + '  \u00b7  ' + reg.name.toUpperCase(), x + 30, 250, 20, reg.accent, 'left', 'ui', 700);
        gfx.text(c, st.name, x + 30, 300, 46, '#f4efe6', 'left', 'display');
        const y2 = wrapText(c, st.blurb, x + 30, 350, w - 60, 32, 24, 'rgba(255,255,255,0.78)');
        const row = (label, val, yy, col) => { gfx.text(c, label, x + 30, yy, 22, 'rgba(255,255,255,0.55)', 'left', 'ui', 500); gfx.text(c, val, x + w - 30, yy, 24, col || '#f4efe6', 'right', 'ui', 700); };
        const yb = Math.max(y2 + 10, 452);
        row(ta ? 'Time attack \u00b7 empty road, no clock' : st.kind === 1 ? 'Pack race \u00b7 five rivals' : 'Sprint \u00b7 beat the clock gate to gate', (len / 60 * 262 / 3600).toFixed(1) + ' km', yb, 'rgba(255,255,255,0.8)');
        row('Your best', fmtTime(ta ? save.ta[i] : save.best[i]), yb + 40);
        if (!ta) {
          if (st.kind === 1) { for (let k = 0; k < 3; k++) star(c, x + 42 + k * 26, yb + 82, 10, true); gfx.text(c, 'for first   \u00b7   two for the podium', x + 122, yb + 83, 22, 'rgba(255,255,255,0.7)', 'left', 'ui', 500); }
          else { for (let k = 0; k < 3; k++) star(c, x + 42 + k * 26, yb + 82, 10, true); gfx.text(c, fmtTime(t3), x + 122, yb + 83, 24, '#f4efe6', 'left', 'ui', 700); for (let k = 0; k < 2; k++) star(c, x + 300 + k * 26, yb + 82, 10, true); gfx.text(c, fmtTime(t2), x + 356, yb + 83, 24, '#f4efe6', 'left', 'ui', 700); }
          for (let k = 0; k < 3; k++) star(c, x + w - 100 + k * 30, yb + 82, 13, k < (save.stars[i] || 0));
        } else if (!(save.stars[i] > 0)) gfx.text(c, 'Finish it on the road trip to open it here', x + 30, yb + 82, 22, '#e0705a', 'left', 'ui', 500);
      }
      // the garage card
      panel(c, x, 630, w, 270, null, 0.72);
      const car = CARS[save.car], pt = portrait(car), sc = 1 - m.carT * 0.3;
      gfx.text(c, 'GARAGE  \u00b7  ' + car.kind.toUpperCase(), x + 30, 664, 20, acc, 'left', 'ui', 700); gfx.text(c, car.name, x + 30, 706, 36, '#f4efe6', 'left', 'display');
      const pk = Math.min(300 / pt.img.width, 150 / pt.img.height) * sc; c.globalAlpha = 1 - m.carT * 2; c.drawImage(pt.img, x + 175 - pt.img.width * pk / 2 + m.carT * 120, 812 - pt.img.height * pk / 2, pt.img.width * pk, pt.img.height * pk); c.globalAlpha = 1;
      [['TOP SPEED', (car.top - 0.9) / 0.22], ['ACCELERATION', (car.acc - 0.8) / 0.5], ['GRIP', (car.grip - 0.8) / 0.55], ['BOOST', (car.boost - 0.8) / 0.7]].forEach((q, k) => { const yy = 752 + k * 34; gfx.text(c, q[0], x + 350, yy, 17, 'rgba(255,255,255,0.55)', 'left', 'ui', 700); c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(x + 480, yy - 5, 110, 9); c.fillStyle = '#e8e2d6'; c.fillRect(x + 480, yy - 5, 110 * clamp(q[1], 0.08, 1), 9); });
      CARS.forEach((cc, k) => { const open = carOpen(k), cx = x + w - 30 - (CARS.length - 1 - k) * 26; c.fillStyle = k === save.car ? acc : open ? cc.paint : 'rgba(255,255,255,0.14)'; c.beginPath(); c.arc(cx, 664, k === save.car ? 9 : 7, 0, TAU); c.fill(); });
      // prompts
      let gx = 64; const gy = H - 44;
      gx = glyph(c, gx, gy, 'A', save.mode === 2 ? 'Drive' : m.idx === save.open && !(save.stars[m.idx] > 0) && save.mode === 0 ? 'Continue the trip' : 'Drive this stage'); gx = glyph(c, gx, gy, 'X', 'Next car'); gx = glyph(c, gx, gy, 'Y', 'Mode'); glyph(c, gx, gy, 'B', m.arm > 0 ? 'Press again to end the session' : 'End session');
      gfx.text(c, 'Stick or D-pad: choose a stage', W - 60, gy + 1, 22, 'rgba(255,255,255,0.5)', 'right', 'ui', 500);
    }

    /* ================= results and the ending ================= */
    function resOptions() { const r = g.res; if (!r.ok) return g.run === 2 ? ['Go again', 'Route map'] : ['Try again', 'Route map']; if (g.run === 1) return ['Drive it again', 'Route map']; return [r.finale ? 'Watch the sunrise' : 'Next stage', 'Drive it again', 'Route map']; }
    function updateResult(dt, ctl) {
      const r = g.res; r.t += dt; r.lock = Math.max(0, r.lock - dt);
      if (r.ok && r.stars) { const want = Math.min(r.stars, Math.floor((r.t - 0.5) / 0.4) + 1); if (r.t > 0.5 && r.shown < want) { r.shown = want; snd('coin', r.shown * 3); rumble(0.2, 0.4, 70); } }
      if (r.lock > 0) return;
      const opts = resOptions();
      if (g.ny) { r.idx = (r.idx + g.ny + opts.length) % opts.length; snd('move'); }
      if (ctl.hit.b) { snd('back'); openMap(g.run === 2 ? undefined : g.stIdx); return; }
      if (ctl.hit.a) {
        snd('select'); const o = opts[r.idx];
        if (o === 'Route map') openMap(g.run === 2 ? undefined : g.stIdx);
        else if (o === 'Next stage') startStage(Math.min(STAGES.length - 1, g.stIdx + 1), 0, 0);
        else if (o === 'Watch the sunrise') { g.mode = 'ending'; g.end = { t: 0 }; say('dusk-end'); }
        else if (g.run === 2) { g.cruiseSeed = Math.floor(Math.random() * 1e6); g.legsDone = 0; startStage(0, 2, 0); }
        else startStage(g.stIdx, g.run, 0);
      }
    }
    function drawResult(c) {
      const r = g.res, a = clamp(r.t * 3, 0, 1), opts = resOptions(), acc = g.A.th.accent, pw = 860, ph = r.ok ? 330 + (g.run !== 1 ? 56 : 0) + r.lines.length * 34 + (r.unlock ? 44 : 0) + opts.length * 50 + 40 : 420, x = HW - pw / 2, y = H / 2 - ph / 2 - 10 + (1 - a) * 30;
      c.globalAlpha = a * 0.5; c.fillStyle = '#07070c'; c.fillRect(0, 0, W, H); c.globalAlpha = a;
      panel(c, x, y, pw, ph, acc, 0.86);
      if (!r.ok) {
        gfx.text(c, g.run === 2 ? 'END OF THE ROAD' : 'OUT OF TIME', HW, y + 76, 52, '#f4efe6', 'center', 'display');
        gfx.text(c, g.run === 2 ? (r.legs || 0) + (r.legs === 1 ? ' gate reached' : ' gates reached') + '  \u00b7  record ' + save.cruise : g.st.name + '  \u00b7  ' + Math.round(r.pct * 100) + '% of the way there', HW, y + 136, 28, 'rgba(255,255,255,0.75)', 'center', 'ui', 500);
        gfx.text(c, g.run === 2 ? 'Score this run  ' + fmt(g.stageScore) : 'Clean laps of the throttle beat late braking. Boost on the straights.', HW, y + 184, 24, 'rgba(255,255,255,0.55)', 'center', 'ui', 500);
      } else {
        const pack = g.st.kind === 1 && g.run === 0;
        gfx.text(c, g.run === 1 ? 'TIME ATTACK' : pack ? 'FINISHED ' + ORD[r.place].toUpperCase() + ' OF ' + (g.nRiv + 1) : 'STAGE CLEAR', HW, y + 60, 24, acc, 'center', 'ui', 700);
        gfx.text(c, g.st.name, HW, y + 108, 44, '#f4efe6', 'center', 'display');
        gfx.text(c, fmtTime(r.time), HW, y + 190, 78, '#fff', 'center', 'display');
        if (r.rec) { const pu = 1 + Math.sin(r.t * 6) * 0.04; gfx.text(c, r.old ? 'NEW RECORD' : 'FIRST TIME SET', HW, y + 246, 24 * pu, '#f2c06a', 'center', 'ui', 700); } else gfx.text(c, 'Best  ' + fmtTime(r.old), HW, y + 246, 24, 'rgba(255,255,255,0.6)', 'center', 'ui', 700);
        let ly = y + 300;
        if (g.run !== 1) { for (let k = 0; k < 3; k++) { const on = k < r.shown, pop = on ? 1 + Math.max(0, 0.25 - (r.t - 0.5 - k * 0.4)) * 1.6 : 1; star(c, HW - 70 + k * 70, ly, 26 * pop, on); } ly += 56; }
        for (const q of r.lines) { gfx.text(c, q[0], x + 150, ly, 24, 'rgba(255,255,255,0.6)', 'left', 'ui', 500); gfx.text(c, q[1], x + pw - 150, ly, 24, '#f4efe6', 'right', 'ui', 700); ly += 34; }
        if (r.unlock) { gfx.text(c, 'NEW IN THE GARAGE  \u00b7  ' + r.unlock.name.toUpperCase(), HW, ly + 10, 24, '#f2c06a', 'center', 'ui', 700); }
      }
      const oy = y + ph - 40 - opts.length * 50;
      opts.forEach((o, i) => { const sel = i === r.idx, yy = oy + i * 50; if (sel) { rr(c, HW - 220, yy - 22, 440, 44, 10); c.fillStyle = acc; c.fill(); } gfx.text(c, o, HW, yy + 1, 26, sel ? '#14141a' : 'rgba(255,255,255,0.75)', 'center', 'ui', 700); });
      c.globalAlpha = 1;
    }
    function updateEnding(dt, ctl) {
      const e = g.end; e.t += dt;
      g.speed = damp(g.speed, 0, 2, dt); g.pos = Math.min((g.LEN - 12) * SEG - PLAYER_Z, g.pos + g.speed * dt); g.steer = damp(g.steer, 0, 4, dt); g.lean = damp(g.lean, 0, 4, dt);
      if (e.t > 3.5 && ctl.hit.a) { snd('select'); g.over = true; }
    }
    function drawEnding(c) {
      const e = g.end, t = e.t, a = clamp(t * 0.8, 0, 1);
      c.fillStyle = '#07070c'; c.globalAlpha = a; c.fillRect(0, 0, W, 130); c.fillRect(0, H - 150, W, 150);
      c.globalAlpha = a * 0.3; c.fillRect(0, 130, W, H - 280); c.globalAlpha = 1;
      let total = 0, n = 0; for (let i = 0; i < STAGES.length; i++) if (save.best[i]) { total += save.best[i]; n++; }
      const lines = [['SKYBREAK SUMMIT', 70, '#f4efe6', 'display', 0.6], ['The whole road, coast to sky, in one long night.', 32, '#f0b090', 'ui', 1.6], ['Fourteen stages  \u00b7  ' + fmtTime(total) + ' at the wheel  \u00b7  ' + totalStars() + ' of ' + TOTAL_STARS + ' stars', 28, 'rgba(255,255,255,0.85)', 'ui', 2.6], ['The Nocturne V12 is waiting in the garage. Every stage keeps its stars for the taking.', 26, 'rgba(255,255,255,0.7)', 'ui', 3.6]];
      let y = 300;
      for (const q of lines) { const la = clamp((t - q[4]) * 1.2, 0, 1); if (la > 0) { c.globalAlpha = la; gfx.text(c, q[0], HW, y + (1 - la) * 16, q[1], q[2], 'center', q[3], q[3] === 'ui' ? 500 : 800); } y += q[1] * 1.2 + 34; }
      c.globalAlpha = 1;
      if (t > 3.5) { c.globalAlpha = 0.6 + Math.sin(t * 4) * 0.3; const gx = glyph(c, HW - 130, H - 76, 'A', 'End the trip'); c.globalAlpha = 1; }
      gfx.text(c, 'REDLINE DUSK', HW, 66, 30, 'rgba(255,255,255,' + 0.7 * a + ')', 'center', 'display');
    }

    /* ================= frame ================= */
    function update(dt, ctl) {
      g.t += dt; pops.update(dt); parts.update(dt); g.ban.t += dt; g.cap.t = Math.max(0, g.cap.t - dt); g.note.t = Math.max(0, g.note.t - dt); g.veil = Math.max(0, g.veil - dt * 1.8);
      for (const p of g.puffs) { if (!p.on) continue; p.t += dt; if (p.t >= p.life) { p.on = false; continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 60 * dt; }
      // menu steps from the stick or the D-pad, one per push
      const sx = ctl.mx > 0.55 || ctl.hit.dr ? 1 : ctl.mx < -0.55 || ctl.hit.dl ? -1 : 0, sy = ctl.my > 0.55 || ctl.hit.dd ? 1 : ctl.my < -0.55 || ctl.hit.du ? -1 : 0;
      g.navT -= dt; g.nx = g.ny = 0;
      if (!sx && !sy) g.navT = 0; else if (g.navT <= 0) { g.nx = sx; g.ny = sy; g.navT = g.held ? 0.14 : 0.34; g.held = true; }
      if (!sx && !sy) g.held = false;
      if (!AG.demo && AG.audio.music) { const want = g.mode === 'map' || g.mode === 'ending' || (g.mode === 'result' && g.res && g.res.ok) ? 'dusk-menu' : g.A && (g.A.th.id === 'city' || g.A.th.id === 'desert') ? 'dusk-night' : 'dusk'; if (AG.audio.music.id !== want) AG.audio.music.play(want); }
      if (g.mode === 'map') { updateMap(dt, ctl); return; }
      if (g.mode === 'ending') { updateEnding(dt, ctl); return; }
      drive(dt, ctl); updateTraffic(dt); rules(dt);
      if (g.mode === 'result') updateResult(dt, ctl);
    }
    function draw(c) {
      if (g.mode === 'map') { drawMap(c); drawCaption(c); return; }
      drawWorld(c);
      drawWeather(c);
      drawPlayer(c);
      parts.draw(c);
      if (AG.demo) return;
      if (g.mode === 'ending') { drawEnding(c); drawCaption(c); return; }
      if (g.mode === 'drive') { drawHud(c); pops.draw(c); drawBanner(c); }
      else drawResult(c);
      drawCaption(c);
    }

    /* the attract-mode driver, also used to test every stage: clearest lane, ease off for what the tyres cannot hold */
    const bot = { lane: 1, t: 0, menuT: 0 };
    function ai(ctl, dt) {
      dt = dt || 1 / 60;
      if (g.mode !== 'drive') { bot.menuT += dt; if (bot.menuT > 0.9) { bot.menuT = 0; ctl.hit.a = true; ctl.pad.a = true; } return; }
      bot.menuT = 0;
      const pz = g.pos + PLAYER_Z, pi = Math.min(g.LEN - 1, Math.floor(pz / SEG)), ps = g.segs[pi], sp = g.speed / MAXV, grip = g.car.grip;
      bot.t -= dt;
      if (bot.t <= 0) { bot.t = 0.16; bot.lane = bestLane(bot.lane, g.x, pz, null); }
      let sharp = 0, wall = 0; for (let k = 0; k < 24; k += 2) { const s = g.segs[pi + k]; if (s) { sharp = Math.max(sharp, Math.abs(s.curve) * (k < 14 ? 1 : 0.9)); if (s.fogz) wall = 1; } }
      const tx = LANES[bot.lane], gap = clearAhead(bot.lane, pz, null, 16 * SEG);
      ctl.mx = clamp((tx - g.x) * 3.4 + ps.curve * sp * sp * 0.2 / (grip * (0.4 + 0.6 * g.grip)) - ps.wind * 0.17, -1, 1);
      let limit = sharp > 0.5 ? Math.sqrt(3.9 * grip / sharp) : 2;
      if (gap < 9 * SEG && Math.abs(g.x - tx) < 0.24) limit = Math.min(limit, 0.5);
      ctl.rt = sp < limit ? 1 : 0; ctl.lt = sp > limit + 0.1 ? 0.7 : 0;
      ctl.pad.x = g.boost > (g.boosting ? 0.03 : 0.45) && sharp < 2.7 && gap > 13 * SEG && !wall && Math.abs(g.x - tx) < 0.2;
    }

    g.debug = {
      STAGES, CARS, LENS, save, persist, fins: STAGES.map(s => buildRoad(s.road).fin),
      start(i, run) { startStage(i, run || 0, 0); }, map(i) { openMap(i); },
      skip() { g.phase = 'go'; g.phaseT = 0; }, warp(frac) { g.pos = g.fin * SEG * frac; g.lastPi = Math.floor((g.pos + PLAYER_Z) / SEG); while (g.nextCp < g.cpZ.length && g.cpZ[g.nextCp] < g.pos + PLAYER_Z) g.nextCp++; },
      ending() { g.mode = 'ending'; g.end = { t: 0 }; }, art: () => ART.map(a => a.key)
    };
    if (demo) {
      g.demoCar = Math.floor(rand(CARS.length));
      startStage(pick([0, 1, 3, 4, 6, 7, 9, 12, 13]), 0, 0);
      g.debug.warp(rand(0.05, 0.5)); g.time = 999;
      const pz = g.pos + PLAYER_Z; for (const car of g.cars) if (Math.abs(car.z - pz) < 9 * SEG) car.dead = true;
      g.sky = rand(0, 3000);
    } else openMap();
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary: () => (g.stagesDone ? g.stagesDone + (g.stagesDone === 1 ? ' stage' : ' stages') + ' driven \u00b7 ' : '') + totalStars() + ' of ' + TOTAL_STARS + ' stars' + (save.done ? ' \u00b7 trip complete' : ' \u00b7 stage ' + (save.open + 1) + ' of ' + STAGES.length + ' reached')
    };
  }

  AG.games.push({
    id: ID, title: 'Redline Dusk', music: 'dusk', tracks: ['dusk-menu', 'dusk-night'], voices: ['dusk'].concat(Object.keys(VOICE)), volume: 2, bloom: 0.4,
    genre: 'Road-trip racer',
    tagline: 'One long night at the wheel: fourteen stages from a sunset coast through forest, a rain-soaked city and a moonlit desert to a mountain pass at dawn. Beat the clock, outpace the locals, earn your stars.',
    accent: '#e9944e', accent2: '#8fc0c4',
    controls: [['Steer', 'stick'], ['Accelerate', 'RT2'], ['Accelerate', 'A'], ['Brake', 'LT2'], ['Brake', 'B'], ['Boost', 'X']],
    tips: 'Tuck in behind traffic for a tow, pass close for boost, and save the boost for the straights.',
    create
  });
})();
