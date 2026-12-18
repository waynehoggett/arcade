'use strict';
/* Comet Lancer: a side-scrolling shooter with a campaign. Eight sectors, each with its own scenery, terrain, hazards,
   enemy mix, a set piece and a warden with several phases. Shards from wrecks feed the lance (hold, then release) and
   are spent between sectors in the armoury. Progress, medals, credits, upgrades and ships are kept with AG.store.
   Everything on screen is drawn here: sprites and backdrop layers are painted once to offscreen canvases and reused. */
(function () {
  const { clamp, rand, chance, TAU, damp, lerp, fmt, smooth } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;
  const ID = 'lancer';
  const tone = o => AG.audio.tone(o), noise = o => AG.audio.noise(o);
  const pan = x => clamp((x / W) * 1.4 - 0.7, -1, 1);
  const hash = (a, b) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const TOP = 112, BOT = H - 92;             // the band the ship may fly in (the HUD sits outside it)
  const X0 = 120, X1 = W * 0.8;
  const txt = gfx.text;

  /* ---------- colour ---------- */
  const C = {
    shot: '#bfeaff', gold: '#ffd070', lance: '#ffe2a0', shard: '#ffcf5a', hurt: '#ff4a6a',
    rose: '#ff4f78', amber: '#ffab4a', violet: '#b98cff', spore: '#9be070', ice: '#8fe4ff',
    ui: '#d6e6f5', dim: 'rgba(206,224,242,0.6)', faint: 'rgba(206,224,242,0.32)', line: 'rgba(160,200,235,0.2)',
    ok: '#7de0b0', warn: '#ffb44a'
  };
  const TH = { hull: '#4e4c5b', plate: '#73363f', dark: '#24222b', trim: '#918e9d', eye: '#ffb44a', hot: '#ff5a4a' };   // the Tithe's machines
  function hexc(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function ha(h, a) { const c = hexc(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  /* k < 0 darkens toward black, k > 0 lightens toward white */
  function tint(h, k, a) { const c = hexc(h), t = k < 0 ? 0 : 255, m = Math.abs(k); return 'rgba(' + Math.round(c[0] + (t - c[0]) * m) + ',' + Math.round(c[1] + (t - c[1]) * m) + ',' + Math.round(c[2] + (t - c[2]) * m) + ',' + (a === undefined ? 1 : a) + ')'; }
  function mixc(h1, h2, t, a) { const p = hexc(h1), q = hexc(h2); return 'rgba(' + Math.round(p[0] + (q[0] - p[0]) * t) + ',' + Math.round(p[1] + (q[1] - p[1]) * t) + ',' + Math.round(p[2] + (q[2] - p[2]) * t) + ',' + (a === undefined ? 1 : a) + ')'; }

  /* ---------- sprite toolkit: plated hulls, glass, lamps ---------- */
  function poly(c, p) { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath(); }
  /* a hull section: shaded fill, a rim of light inside the top edges, shadow inside the belly, engraved seams, dark outline */
  function hull(c, p, col, o) {
    o = o || {};
    let y0 = 1e9, y1 = -1e9;
    for (let i = 1; i < p.length; i += 2) { if (p[i] < y0) y0 = p[i]; if (p[i] > y1) y1 = p[i]; }
    const g = c.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, tint(col, o.hi === undefined ? 0.3 : o.hi)); g.addColorStop(0.5, col); g.addColorStop(1, tint(col, -0.62));
    poly(c, p); c.fillStyle = g; c.fill();
    c.save(); c.clip();
    c.lineJoin = 'round'; c.lineWidth = o.rim || 2.6;
    c.translate(0, 2.3); poly(c, p); c.strokeStyle = 'rgba(255,255,255,' + (o.lit === undefined ? 0.34 : o.lit) + ')'; c.stroke();
    c.translate(0, -4.6); poly(c, p); c.strokeStyle = 'rgba(0,0,0,0.45)'; c.stroke();
    c.translate(0, 2.3);
    if (o.seams) for (const s of o.seams) {
      c.lineWidth = 1.3; c.strokeStyle = 'rgba(0,0,0,0.55)'; c.beginPath(); c.moveTo(s[0], s[1]); c.lineTo(s[2], s[3]); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.14)'; c.beginPath(); c.moveTo(s[0] + 0.8, s[1] + 1.3); c.lineTo(s[2] + 0.8, s[3] + 1.3); c.stroke();
    }
    if (o.band) { c.fillStyle = o.band[4]; c.fillRect(o.band[0], o.band[1], o.band[2], o.band[3]); c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(o.band[0], o.band[1], o.band[2], 1.5); }
    c.restore();
    poly(c, p); c.lineWidth = o.lw || 2; c.lineJoin = 'round'; c.strokeStyle = tint(col, -0.84); c.stroke();
  }
  function glass(c, p, col) {
    let y0 = 1e9, y1 = -1e9, x0 = 1e9, x1 = -1e9;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    const g = c.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, tint(col, 0.55)); g.addColorStop(0.45, col); g.addColorStop(1, tint(col, -0.7));
    poly(c, p); c.fillStyle = g; c.fill();
    c.save(); c.clip();
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.ellipse(lerp(x0, x1, 0.35), y0 + (y1 - y0) * 0.22, (x1 - x0) * 0.3, Math.max(1.2, (y1 - y0) * 0.1), -0.15, 0, TAU); c.fill();
    c.restore();
    poly(c, p); c.lineWidth = 1.6; c.strokeStyle = 'rgba(8,10,18,0.9)'; c.stroke();
  }
  /* a small light with its glow painted in */
  function lamp(c, x, y, r, col, k) {
    const R = r * (k || 3.2), g = c.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, '#ffffff'); g.addColorStop(r / R * 0.9, col); g.addColorStop(r / R * 1.3, ha(col, 0.35)); g.addColorStop(1, ha(col, 0));
    c.fillStyle = g; c.fillRect(x - R, y - R, R * 2, R * 2);
  }
  function nozzle(c, x, y, w, h) {       // engine bell opening to the right (flip the context for the player's ships)
    hull(c, [x, y - h * 0.36, x + w, y - h / 2, x + w, y + h / 2, x, y + h * 0.36], '#3a3a44', { lit: 0.2 });
    c.fillStyle = '#0b0b10'; c.fillRect(x + w - 3, y - h / 2 + 2, 3, h - 4);
  }
  function barrel(c, x, y, len, th, col) {  // a gun barrel pointing left from x
    hull(c, [x - len, y - th / 2, x, y - th / 2, x, y + th / 2, x - len, y + th / 2], col || '#3c3b46', { lit: 0.25, lw: 1.5 });
    c.fillStyle = '#0c0c12'; c.fillRect(x - len - 1, y - th / 2 + 1, 3, th - 2);
    c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(x - len * 0.55, y - th / 2, 3, th);
  }
  function rivets(c, pts) { for (let i = 0; i < pts.length; i += 2) { c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(pts[i], pts[i + 1], 2, 2); c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(pts[i], pts[i + 1] - 1, 2, 1); } }
  function hazard(c, x, y, w, h, col) {     // warning stripes, clipped to a rectangle
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.fillStyle = '#1a1a1f'; c.fillRect(x, y, w, h);
    c.strokeStyle = col || '#e0a23a'; c.lineWidth = h * 0.42; c.globalAlpha = 0.85;
    for (let k = -h; k < w + h; k += h * 1.2) { c.beginPath(); c.moveTo(x + k, y + h + 2); c.lineTo(x + k + h, y - 2); c.stroke(); }
    c.restore();
  }

  function sprite(w, h, draw, sc) {
    sc = sc || 1;
    const img = gfx.layer(Math.ceil(w * sc), Math.ceil(h * sc), c => { c.scale(sc, sc); c.translate(w / 2, h / 2); draw(c); });
    return { img, w, h, white: null, dmg: null };
  }
  function whiteOf(s) {
    if (!s.white) s.white = gfx.layer(s.img.width, s.img.height, c => { c.drawImage(s.img, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#fff'; c.fillRect(0, 0, s.img.width, s.img.height); });
    return s.white;
  }
  /* scorch, cracks and glowing breaches cut to the sprite's own outline: faded in as the thing takes damage */
  function dmgOf(s, seed) {
    if (!s.dmg) s.dmg = gfx.layer(s.img.width, s.img.height, c => {
      const r = AG.u.rng(seed || 7), w = s.img.width, h = s.img.height, n = Math.max(5, Math.round(w * h / 5200));
      for (let i = 0; i < n; i++) {
        const x = w * (0.12 + r() * 0.76), y = h * (0.15 + r() * 0.7), rad = 10 + r() * Math.min(w, h) * 0.16;
        let g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(0.6, 'rgba(10,6,4,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        c.strokeStyle = 'rgba(0,0,0,0.8)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x, y);
        let a = r() * TAU, px = x, py = y;
        for (let k = 0; k < 4; k++) { a += (r() - 0.5) * 1.4; px += Math.cos(a) * rad * 0.5; py += Math.sin(a) * rad * 0.5; c.lineTo(px, py); }
        c.stroke();
        if (i % 2 === 0) { g = c.createRadialGradient(x, y, 0, x, y, rad * 0.42); g.addColorStop(0, 'rgba(255,220,160,0.95)'); g.addColorStop(0.4, 'rgba(255,120,40,0.7)'); g.addColorStop(1, 'rgba(255,80,20,0)'); c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
      }
      c.globalCompositeOperation = 'destination-in'; c.drawImage(s.img, 0, 0);
    });
    return s.dmg;
  }
  /* draw a sprite centred on x, y */
  function put(c, s, x, y, rot, sx, sy) {
    if (rot || sx !== undefined) {
      c.save(); c.translate(x, y); if (rot) c.rotate(rot); if (sx !== undefined) c.scale(sx, sy === undefined ? sx : sy);
      c.drawImage(s.img, -s.w / 2, -s.h / 2, s.w, s.h); c.restore();
    } else c.drawImage(s.img, x - s.w / 2, y - s.h / 2, s.w, s.h);
  }
  function putImg(c, img, s, x, y, rot, sx, sy) {
    c.save(); c.translate(x, y); if (rot) c.rotate(rot); if (sx !== undefined) c.scale(sx, sy === undefined ? sx : sy);
    c.drawImage(img, -s.w / 2, -s.h / 2, s.w, s.h); c.restore();
  }

  /* ---------- the player's ships (nose to the right). Each: hull colour, trim colour, engine spots, a painter ---------- */
  const SHIPS = [
    { id: 'kestrel', name: 'KESTREL', role: 'All-rounder', hull: 3, speed: 1, lance: 1, hit: 9, drones: 0, bombs: 0, power: 0, aegis: 1, col: '#c3cfdd', trim: '#e8a23a', eng: [[-66, 0, 1]],
      note: 'The line fighter of the Lantern Worlds. No weakness, no surprises.', unlock: null, stats: [3, 3, 3, 2] },
    { id: 'pike', name: 'PIKE', role: 'Interceptor', hull: 2, speed: 1.2, lance: 1.4, hit: 7, drones: 0, bombs: 0, power: 0, aegis: 1, col: '#e0dccd', trim: '#3fd6c0', eng: [[-70, 0, 0.9]],
      note: 'Fast, small and thin-skinned. Its lance charges quicker and bites harder.', unlock: [2, 'Clear sector 2'], stats: [2, 5, 5, 2] },
    { id: 'bulwark', name: 'BULWARK', role: 'Assault ship', hull: 5, speed: 0.86, lance: 1, hit: 11, drones: 0, bombs: 1, power: 0, aegis: 0.7, col: '#8b94a4', trim: '#ff8a3d', eng: [[-70, -11, 0.85], [-70, 11, 0.85]],
      note: 'Slow and broad, with the thickest hull, a spare bomb and a quick-charging aegis.', unlock: [4, 'Clear sector 4'], stats: [5, 2, 3, 4] },
    { id: 'seraph', name: 'SERAPH', role: 'Drone tender', hull: 3, speed: 1.06, lance: 0.9, hit: 8, drones: 1, bombs: 0, power: 1, aegis: 1, col: '#d9d3ee', trim: '#7de8ff', eng: [[-58, -7, 0.7], [-58, 7, 0.7]],
      note: 'Carries one more drone than any other ship and launches with a warmer gun.', unlock: [6, 'Clear sector 6'], stats: [3, 3, 2, 5] }
  ];
  function paintShip(c, k) {
    const S = SHIPS[k], col = S.col, tr = S.trim, dk = '#3b4252';
    c.save(); c.scale(-1, 1); for (const e of S.eng) nozzle(c, -e[0] - 12, e[1], 12, 15 * e[2] + 3); c.restore();
    if (k === 0) {
      hull(c, [-8, -12, -34, -38, -54, -38, -44, -11], tint2(col, -0.18), { seams: [[-30, -30, -22, -13]] });
      hull(c, [-42, -9, -60, -11, -66, 0, -60, 11, -42, 9], dk, {});
      hull(c, [74, 2, 46, -7, 14, -13, -22, -14, -46, -9, -56, -1, -54, 9, -30, 14, 16, 13, 48, 9], col, { seams: [[18, -12, 18, 13], [-18, -14, -18, 14], [-40, -9, -36, 12]], band: [-18, 4, 36, 4, tr] });
      hull(c, [12, 8, -18, 32, -46, 32, -32, 10], tint2(col, -0.1), { seams: [[-20, 14, -30, 30]], band: [-44, 27, 26, 3, tr] });
      glass(c, [44, -6, 24, -12, 4, -12, 12, -4], '#58c8f2');
      hull(c, [74, 2, 56, -4, 56, 6], '#2c3140', {});
      rivets(c, [-10, -10, 2, -10, 26, -9, -28, 8, -8, 10]);
    } else if (k === 1) {
      hull(c, [-34, -6, -58, -24, -68, -24, -56, -5], tint2(col, -0.2), {});
      hull(c, [-34, 6, -58, 22, -68, 22, -56, 5], tint2(col, -0.3), {});
      hull(c, [90, 1, 44, -5, -8, -10, -50, -8, -62, 0, -50, 8, -8, 10, 44, 6], col, { seams: [[30, -6, 30, 7], [-4, -10, -4, 10], [-36, -9, -36, 9]], band: [-4, -2, 34, 3, tr] });
      hull(c, [8, -8, 30, -27, 42, -27, 24, -7], tint2(col, -0.1), { band: [26, -26, 12, 3, tr] });
      hull(c, [8, 8, 30, 25, 42, 25, 24, 7], tint2(col, -0.22), {});
      glass(c, [52, -3, 34, -8, 16, -9, 22, -3], '#58e0d8');
      hull(c, [90, 1, 70, -2, 70, 4], '#2c3140', {});
    } else if (k === 2) {
      hull(c, [-30, -20, -44, -36, -62, -36, -58, -18], tint2(col, -0.25), {});
      hull(c, [-44, -20, -64, -22, -70, -11, -70, 11, -64, 22, -44, 20], dk, {});
      hull(c, [58, 6, 46, -12, 12, -23, -40, -23, -60, -12, -62, 12, -44, 25, 22, 25, 48, 16], col, { seams: [[26, -17, 26, 24], [-6, -23, -6, 25], [-34, -23, -34, 25], [-60, 0, 54, 0]], band: [-4, 6, 28, 5, tr] });
      hull(c, [40, -14, 12, -27, -30, -27, -36, -16, 30, -10], tint2(col, -0.28), { seams: [[4, -26, 2, -14]] });
      hull(c, [26, 16, 8, 34, -30, 34, -36, 22], tint2(col, -0.35), { band: [-28, 29, 30, 3, tr] });
      glass(c, [46, -4, 36, -10, 18, -9, 24, -1], '#6fd0f0');
      c.save(); c.scale(-1, 1); barrel(c, -40, 12, 24, 6); c.restore();
      rivets(c, [-50, -8, -50, 8, -20, -18, 10, -18, -20, 18, 10, 18, 36, 8]);
    } else {
      c.lineCap = 'round';
      for (const q of [[9, 'rgba(20,22,34,0.95)'], [6, tint(col, -0.1)], [2, tint(tr, 0.2)]]) { c.strokeStyle = q[1]; c.lineWidth = q[0]; c.beginPath(); c.arc(-26, 0, 34, 1.25, TAU - 1.25); c.stroke(); }
      hull(c, [-4, -8, -40, -30, -30, -8], tint2(col, -0.2), {});
      hull(c, [-4, 8, -40, 30, -30, 8], tint2(col, -0.32), {});
      hull(c, [78, 0, 40, -8, 0, -12, -40, -9, -54, 0, -40, 9, 0, 12, 40, 7], col, { seams: [[22, -10, 22, 9], [-14, -11, -14, 11]], band: [-12, -2, 32, 3, tr] });
      hull(c, [30, -6, 54, -20, 66, -18, 46, -5], tint2(col, -0.08), {});
      hull(c, [30, 6, 54, 19, 66, 17, 46, 5], tint2(col, -0.25), {});
      glass(c, [50, -3, 34, -9, 14, -9, 22, -2], '#8ce8ff');
      lamp(c, -26, -34, 2.2, tr); lamp(c, -26, 34, 2.2, tr);
    }
  }
  /* tint() gives rgba text; the hull painter wants hex, so this one returns hex */
  function tint2(h, k) { const c = hexc(h), t = k < 0 ? 0 : 255, m = Math.abs(k); return '#' + ((1 << 24) + (Math.round(c[0] + (t - c[0]) * m) << 16) + (Math.round(c[1] + (t - c[1]) * m) << 8) + Math.round(c[2] + (t - c[2]) * m)).toString(16).slice(1); }

  /* ---------- the Tithe (nose to the left) ---------- */
  const SPR = { ok: false };
  function arcPts(cx, cy, r, a0, a1, n) { const p = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } return p; }
  function ball(c, x, y, r, light, dark) {
    const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, light); g.addColorStop(1, dark);
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.lineWidth = 2; c.strokeStyle = 'rgba(8,8,14,0.9)'; c.stroke();
  }
  function rockSprite(style, R, seed) {
    const rd = AG.u.rng(seed), n = 11, pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * TAU, q = R * (0.74 + rd() * 0.3); pts.push(Math.cos(a) * q, Math.sin(a) * q * 0.9); }
    const PAL = { rock: ['#7a6f62', '#2e2926'], ice: ['#9fd0ea', '#274c6c'], hull: ['#66736f', '#232b2a'], slag: ['#7a4a3c', '#241210'], bio: ['#5f7a4c', '#1c2a1c'], forge: ['#5a4f78', '#1a1628'] }[style] || ['#7a6f62', '#2e2926'];
    return sprite(R * 2.3, R * 2.3, c => {
      const g = c.createLinearGradient(-R, -R, R, R); g.addColorStop(0, tint(PAL[0], 0.22)); g.addColorStop(0.5, PAL[0]); g.addColorStop(1, PAL[1]);
      poly(c, pts); c.fillStyle = g; c.fill(); c.save(); c.clip();
      const cx = (rd() - 0.6) * R * 0.3, cy = (rd() - 0.6) * R * 0.3;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, a = Math.atan2((pts[i * 2 + 1] + pts[j * 2 + 1]) / 2 - cy, (pts[i * 2] + pts[j * 2]) / 2 - cx), lit = Math.cos(a + 2.3);
        c.beginPath(); c.moveTo(cx, cy); c.lineTo(pts[i * 2], pts[i * 2 + 1]); c.lineTo(pts[j * 2], pts[j * 2 + 1]); c.closePath();
        c.fillStyle = lit > 0 ? 'rgba(255,255,255,' + (lit * 0.17).toFixed(3) + ')' : 'rgba(0,0,0,' + (-lit * 0.34).toFixed(3) + ')'; c.fill();
      }
      for (let i = 0; i < 5 + R / 10; i++) {
        const x = (rd() - 0.5) * R * 1.5, y = (rd() - 0.5) * R * 1.5, q = 3 + rd() * R * 0.16;
        if (style === 'hull') { c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 1.5; c.strokeRect(x, y, q * 4, q * 2.4); c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(x, y, q * 4, q * 2.4); }
        else if (style === 'ice') { c.strokeStyle = 'rgba(255,255,255,0.32)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + q * 2.6, y + q * 1.4); c.lineTo(x + q * 1.2, y + q * 3.4); c.stroke(); }
        else { c.fillStyle = 'rgba(0,0,0,0.32)'; c.beginPath(); c.ellipse(x, y, q, q * 0.7, rd() * 3, 0, TAU); c.fill(); c.strokeStyle = 'rgba(255,255,255,0.14)'; c.lineWidth = 1; c.beginPath(); c.ellipse(x + 1, y + 1.4, q, q * 0.7, 0, 0.3, 2.2); c.stroke(); }
      }
      if (style === 'slag' || style === 'forge') for (let i = 0; i < 3; i++) { const x = (rd() - 0.5) * R, y = (rd() - 0.5) * R; c.strokeStyle = style === 'slag' ? 'rgba(255,150,60,0.75)' : 'rgba(190,140,255,0.75)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (rd() - 0.5) * R * 0.7, y + (rd() - 0.5) * R * 0.7); c.lineTo(x + (rd() - 0.5) * R, y + (rd() - 0.5) * R); c.stroke(); }
      c.translate(2.4, 3); poly(c, pts); c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,0.3)'; c.stroke();
      c.restore();
      poly(c, pts); c.strokeStyle = tint(PAL[1], -0.55); c.lineWidth = 2.5; c.lineJoin = 'round'; c.stroke();
    });
  }
  function orbSprite(col, r) {
    const s = Math.ceil(r * 3.3);
    return gfx.layer(s * 2, s * 2, c => {
      let g = c.createRadialGradient(s, s, r * 0.8, s, s, s); g.addColorStop(0, 'rgba(0,0,0,0.62)'); g.addColorStop(0.55, 'rgba(0,0,0,0.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(0, 0, s * 2, s * 2);
      g = c.createRadialGradient(s, s, 0, s, s, r * 2); g.addColorStop(0, '#fff'); g.addColorStop(0.3, '#fff'); g.addColorStop(0.5, col); g.addColorStop(0.62, ha(col, 0.55)); g.addColorStop(1, ha(col, 0));
      c.fillStyle = g; c.fillRect(0, 0, s * 2, s * 2);
    });
  }
  /* a streak with a soft tail: tracers, needles */
  function boltSprite(len, th, col, core) {
    const h = Math.ceil(th * 3.4);
    return gfx.layer(len, h, c => {
      const y = h / 2; c.lineCap = 'round';
      const g = c.createLinearGradient(0, 0, len, 0); g.addColorStop(0, ha(col, 0)); g.addColorStop(0.6, ha(col, 0.7)); g.addColorStop(1, ha(col, 1));
      c.strokeStyle = g; c.globalAlpha = 0.3; c.lineWidth = th * 3; c.beginPath(); c.moveTo(th * 2, y); c.lineTo(len - th * 1.6, y); c.stroke();
      c.globalAlpha = 1; c.lineWidth = th * 1.3; c.beginPath(); c.moveTo(th, y); c.lineTo(len - th, y); c.stroke();
      const g2 = c.createLinearGradient(0, 0, len, 0); g2.addColorStop(0.3, 'rgba(255,255,255,0)'); g2.addColorStop(1, core || '#ffffff');
      c.strokeStyle = g2; c.lineWidth = th * 0.55; c.beginPath(); c.moveTo(len * 0.3, y); c.lineTo(len - th, y); c.stroke();
    });
  }
  function puff(col, mid) {
    return gfx.layer(64, 64, c => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, ha(col, 1)); g.addColorStop(mid || 0.4, ha(col, 0.5)); g.addColorStop(1, ha(col, 0)); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
  }
  function beamSprite(col) {
    return gfx.layer(64, 96, c => {
      const g = c.createLinearGradient(0, 0, 0, 96);
      g.addColorStop(0, ha(col, 0)); g.addColorStop(0.3, ha(col, 0.35)); g.addColorStop(0.43, ha(col, 0.95)); g.addColorStop(0.47, '#ffffff'); g.addColorStop(0.53, '#ffffff'); g.addColorStop(0.57, ha(col, 0.95)); g.addColorStop(0.7, ha(col, 0.35)); g.addColorStop(1, ha(col, 0));
      c.fillStyle = g; c.fillRect(0, 0, 64, 96);
    });
  }
  function capsuleSprite(col, glyph) {
    return sprite(84, 84, c => {
      const hexp = arcPts(0, 0, 34, -Math.PI / 2, TAU - Math.PI / 2, 6); hexp.length = 12;
      hull(c, hexp, '#2a3140', { lit: 0.4 });
      const g = c.createRadialGradient(-6, -8, 2, 0, 0, 26); g.addColorStop(0, tint(col, 0.6)); g.addColorStop(0.5, col); g.addColorStop(1, tint(col, -0.65));
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, 24, 0, TAU); c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(8,10,16,0.9)'; c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.45)'; c.beginPath(); c.ellipse(-7, -12, 11, 5, -0.5, 0, TAU); c.fill();
      txt(c, glyph, 0, 2, 30, '#0c1018', 'center', 'display', 800);
    });
  }
  const GUNCOL = ['#bfeaff', '#ffe08a', '#e8f4ff', '#7df0d0', '#c9a8ff'];
  function buildSprites() {
    if (SPR.ok) return;
    SPR.ok = true;
    SPR.ships = SHIPS.map((s, k) => sprite(210, 110, c => paintShip(c, k)));
    SPR.shipsBig = null;                    // painted on demand for the hangar
    SPR.dart = sprite(100, 64, c => {
      nozzle(c, 30, 0, 10, 14);
      hull(c, [2, -10, 20, -27, 34, -26, 26, -8], TH.hull, {});
      hull(c, [-44, 2, -20, -8, 10, -13, 30, -10, 36, -2, 30, 9, 6, 12, -18, 9], TH.hull, { seams: [[4, -12, 4, 11], [20, -11, 20, 10]] });
      hull(c, [-16, -5, 10, -10, 24, -7, 16, 2, -10, 4], TH.plate, {});
      hull(c, [-4, 8, 12, 23, 26, 23, 20, 9], tint2(TH.hull, -0.25), {});
      lamp(c, -27, 0, 2.6, TH.eye);
    });
    SPR.weaver = sprite(124, 100, c => {
      nozzle(c, 34, -24, 10, 12); nozzle(c, 34, 24, 10, 12);
      barrel(c, -18, -25, 26, 5); barrel(c, -18, 25, 26, 5);
      hull(c, [-6, -18, 14, -18, 14, 18, -6, 18], TH.dark, {});
      hull(c, [-22, -31, 30, -33, 37, -25, 34, -17, -20, -18], TH.hull, { seams: [[6, -32, 6, -18]] });
      hull(c, [-22, 31, 30, 33, 37, 25, 34, 17, -20, 18], tint2(TH.hull, -0.2), { seams: [[6, 32, 6, 18]] });
      hull(c, [-36, 0, -18, -12, 12, -14, 26, -6, 26, 6, 12, 14, -18, 12], TH.plate, { seams: [[-2, -13, -2, 13]] });
      glass(c, [-29, 0, -17, -7, -6, -6, -6, 6, -17, 7], '#ffb44a');
      rivets(c, [4, -8, 4, 6, 16, -4, 16, 3]);
    });
    SPR.diver = sprite(128, 76, c => {
      nozzle(c, 40, -7, 12, 12); nozzle(c, 40, 8, 12, 12);
      hull(c, [-4, -16, 24, -33, 42, -31, 30, -14], TH.plate, { seams: [[18, -28, 20, -16]] });
      hull(c, [-4, 14, 24, 31, 42, 29, 30, 13], tint2(TH.plate, -0.3), {});
      hull(c, [-52, 0, -20, -14, 20, -18, 40, -12, 44, 0, 40, 13, 20, 18, -20, 12], TH.hull, { seams: [[0, -17, 0, 15], [22, -18, 22, 17]] });
      hull(c, [-58, 0, -26, -10, -8, -10, -18, 0, -8, 9, -26, 8], '#2e2c36', { lit: 0.5 });
      lamp(c, -12, -1, 3.2, TH.hot);
    });
    SPR.turret = sprite(104, 68, c => {
      hull(c, [-40, 24, -30, 5, 30, 5, 40, 24], TH.hull, { seams: [[-13, 6, -15, 24], [13, 6, 15, 24]] });
      hazard(c, -24, 16, 48, 6);
      hull(c, arcPts(0, 6, 23, Math.PI, TAU, 10), TH.plate, {});
      lamp(c, 6, -6, 2.4, TH.eye);
    });
    SPR.turretGun = sprite(100, 24, c => { barrel(c, 6, 0, 46, 9); hull(c, [-48, -6, -38, -6, -38, 6, -48, 6], '#2e2c36', {}); });
    SPR.carrier = sprite(116, 88, c => {
      nozzle(c, 38, 0, 10, 18);
      hull(c, [-42, -6, -28, -25, 22, -27, 40, -13, 40, 13, 22, 27, -28, 25, -42, 6], '#5b6370', { seams: [[-8, -26, -8, 26], [16, -27, 16, 27]] });
      hull(c, [-30, -25, 22, -27, 28, -19, -32, -17], '#b4882e', {}); hull(c, [-30, 25, 22, 27, 28, 19, -32, 17], '#8a6420', {});
      glass(c, [-32, -8, -14, -10, -14, 10, -32, 8], '#ffd070');
      lamp(c, 4, 0, 5, '#ffd070', 2.6);
    });
    SPR.bruiser = sprite(232, 172, c => {
      nozzle(c, 88, -30, 16, 26); nozzle(c, 88, 30, 16, 26);
      barrel(c, -52, -36, 44, 9); barrel(c, -64, 0, 52, 12); barrel(c, -52, 36, 44, 9);
      hull(c, [34, -72, 66, -72, 76, -46, 30, -52], TH.dark, { seams: [[50, -70, 50, -50]] });
      hull(c, [34, 72, 66, 72, 76, 46, 30, 52], TH.dark, {});
      hull(c, [-72, -14, -40, -44, 30, -58, 82, -44, 94, -16, 94, 16, 82, 44, 30, 58, -40, 44, -72, 14], TH.hull, { seams: [[-20, -50, -20, 50], [30, -58, 30, 58], [62, -50, 62, 50], [-70, 0, 94, 0]] });
      hull(c, [-62, -18, -36, -41, 26, -53, 42, -30, -10, -20], TH.plate, { seams: [[-10, -45, -4, -22]] });
      hull(c, [-62, 18, -36, 41, 26, 53, 42, 30, -10, 20], tint2(TH.plate, -0.25), { seams: [[-10, 45, -4, 22]] });
      glass(c, [-46, -9, -22, -13, -8, -9, -8, 8, -22, 12, -46, 8], '#ffb44a');
      hazard(c, 44, -7, 38, 12);
      rivets(c, [-30, -30, -10, -36, 10, -42, 50, -30, 70, -24, -30, 28, -10, 34, 10, 40, 50, 28, 70, 22]);
      lamp(c, 52, -64, 2.4, TH.hot); lamp(c, 52, 64, 2.4, TH.hot);
    });
    SPR.mine = sprite(72, 72, c => {
      for (let i = 0; i < 8; i++) { const a = i * TAU / 8; hull(c, [Math.cos(a - 0.24) * 15, Math.sin(a - 0.24) * 15, Math.cos(a) * 31, Math.sin(a) * 31, Math.cos(a + 0.24) * 15, Math.sin(a + 0.24) * 15], '#55525f', { lw: 1.5 }); }
      ball(c, 0, 0, 18, '#8a8698', '#22202a');
      c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, 9, 0, TAU); c.stroke();
    });
    SPR.lobber = sprite(116, 92, c => {
      hull(c, [-36, 34, -28, 8, -17, 8, -21, 34], TH.dark, {}); hull(c, [36, 34, 28, 8, 17, 8, 21, 34], TH.dark, {});
      c.save(); c.translate(-6, -10); c.rotate(0.95); barrel(c, 2, 0, 38, 13); c.restore();
      hull(c, [-38, 10, -30, -12, 24, -14, 38, 6, 30, 16, -30, 16], TH.hull, { seams: [[-4, -13, -4, 16], [18, -13, 20, 15]] });
      hull(c, [-12, -12, 14, -13, 18, -3, -16, -2], TH.plate, {});
      hazard(c, -26, 9, 30, 5);
      lamp(c, 26, 2, 2.4, TH.eye);
    });
    SPR.sniper = sprite(156, 62, c => {
      nozzle(c, 46, 0, 10, 12);
      barrel(c, -10, 0, 54, 6);
      hull(c, [8, -12, 30, -27, 44, -25, 38, -10], TH.plate, {});
      hull(c, [-18, -8, 14, -14, 46, -10, 50, 8, 14, 12, -18, 7], TH.hull, { seams: [[10, -13, 10, 11], [30, -12, 30, 10]] });
      hull(c, [-70, -5, -58, -8, -58, 8, -70, 5], '#2e2c36', {});
      lamp(c, -22, 0, 3.6, TH.hot);
    });
    SPR.aegis = sprite(100, 72, c => {
      nozzle(c, 36, 0, 10, 16);
      hull(c, [-40, -4, -18, -6, -18, 6, -40, 4], TH.dark, {});
      hull(c, [-20, -16, 16, -23, 38, -12, 38, 12, 16, 23, -20, 16], TH.hull, { seams: [[4, -20, 4, 20], [24, -18, 24, 18]] });
      hull(c, [-12, -14, 12, -19, 20, -8, -8, -5], TH.plate, {});
      lamp(c, -8, 3, 3, TH.eye);
    });
    SPR.aegisShield = sprite(40, 124, c => {
      hull(c, [-10, -54, 6, -46, 12, -20, 12, 20, 6, 46, -10, 54, -3, 20, -3, -20], '#7d8ea8', { seams: [[-3, -20, 12, -20], [-3, 20, 12, 20]], lit: 0.5 });
      c.strokeStyle = 'rgba(190,230,255,0.9)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-10, -52); c.lineTo(-4, -20); c.lineTo(-4, 20); c.lineTo(-10, 52); c.stroke();
    });
    SPR.splitter = sprite(124, 116, c => {
      hull(c, [-6, -6, 14, -22, 22, -18, 6, 0, 22, 18, 14, 22, -6, 6], TH.dark, {});
      for (const q of [[18, -28, TH.hull], [18, 28, tint2(TH.hull, -0.2)], [-18, 0, TH.plate]]) {
        const o = arcPts(q[0], q[1], 22, 0.39, TAU + 0.39, 8); o.length = 16; hull(c, o, q[2], {});
        lamp(c, q[0] - 6, q[1], 3, TH.eye);
      }
    });
    SPR.spark = sprite(44, 36, c => { hull(c, [-18, 0, -2, -11, 16, -8, 10, 0, 16, 8, -2, 11], TH.plate, {}); lamp(c, -6, 0, 2.4, TH.eye); });
    SPR.gnat = sprite(48, 36, c => { hull(c, [-20, 0, 2, -10, 18, -12, 12, 0, 18, 12, 2, 10], '#5d4a58', {}); hull(c, [-10, 0, 2, -5, 8, 0, 2, 5], TH.plate, { lw: 1 }); lamp(c, -9, 0, 1.8, TH.hot); });
    SPR.spinner = sprite(120, 120, c => {
      for (let i = 0; i < 3; i++) { c.save(); c.rotate(i * TAU / 3); hull(c, [-8, -14, -8, -46, 8, -50, 12, -14], TH.hull, { seams: [[-8, -30, 10, -31]] }); lamp(c, 2, -44, 3.2, TH.hot); c.restore(); }
      ball(c, 0, 0, 22, '#8d6068', '#2a1a20');
      c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 12, 0, TAU); c.stroke();
      lamp(c, 0, 0, 4, TH.eye);
    });
    SPR.flanker = sprite(120, 64, c => {
      nozzle(c, 38, 0, 12, 12);
      hull(c, [0, -8, 30, -28, 46, -28, 34, -6], TH.plate, {});
      hull(c, [0, 8, 30, 26, 46, 26, 34, 6], tint2(TH.plate, -0.3), {});
      hull(c, [-50, 0, -22, -9, 20, -11, 42, -5, 42, 6, 20, 11, -22, 8], '#5a5868', { seams: [[2, -10, 2, 9], [24, -10, 24, 10]] });
      glass(c, [-34, -1, -20, -6, -6, -6, -10, 0], '#ff8a5a');
    });
    SPR.pods = {
      bio: sprite(84, 84, c => {
        hull(c, [-10, 34, -6, 12, 6, 12, 10, 34], '#33402c', {});
        ball(c, 0, -4, 26, '#b8d870', '#2c4a2a');
        for (const q of [[-10, -12, 5], [8, -2, 6], [-4, 8, 4], [12, -16, 3]]) lamp(c, q[0], q[1], q[2] * 0.6, '#e070c8', 2.4);
        c.strokeStyle = 'rgba(20,40,20,0.7)'; c.lineWidth = 1.5; for (let i = -1; i <= 1; i++) { c.beginPath(); c.ellipse(0, -4, 26 - Math.abs(i) * 12, 26, 0, -1.2, 1.2); c.stroke(); }
      }),
      ice: sprite(84, 84, c => {
        for (const q of [[-14, 0.5, 40], [0, 0, 54], [14, -0.45, 38], [-4, -0.2, 30]]) { c.save(); c.translate(q[0], 34); c.rotate(q[1] * 0.6); hull(c, [-9, 0, -5, -q[2] * 0.7, 0, -q[2], 6, -q[2] * 0.6, 9, 0], '#7cc0e4', { lit: 0.6 }); c.restore(); }
        lamp(c, 0, 8, 4, '#c8f4ff', 3);
      }),
      yard: sprite(84, 84, c => {
        hull(c, [-26, 34, -22, 6, 22, 6, 26, 34], TH.hull, {}); hazard(c, -20, 24, 40, 6);
        ball(c, 0, -6, 22, '#ffb86a', '#5a2a18'); c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 3; c.beginPath(); c.moveTo(-22, -6); c.lineTo(22, -6); c.moveTo(0, -28); c.lineTo(0, 16); c.stroke();
      })
    };
    SPR.icicle = sprite(48, 132, c => {
      hull(c, [-20, -62, 20, -62, 12, -20, 4, 30, 0, 64, -5, 24, -13, -22], '#8cc8ea', { lit: 0.6, seams: [[-4, -60, 0, 30], [8, -60, 4, 0]] });
      c.fillStyle = 'rgba(255,255,255,0.4)'; c.beginPath(); c.moveTo(-12, -58); c.lineTo(-6, -58); c.lineTo(-3, 10); c.closePath(); c.fill();
    });
    SPR.vine = sprite(64, 48, c => {
      hull(c, [-13, -24, 13, -24, 16, 0, 13, 24, -13, 24, -16, 0], '#3f6a3a', { seams: [[-14, 0, 14, 0]] });
      hull(c, [14, -10, 30, -4, 14, 2], '#2c4a2a', { lw: 1.2 }); hull(c, [-14, 6, -30, 12, -14, 18], '#2c4a2a', { lw: 1.2 });
      lamp(c, -4, -10, 2, '#e070c8', 2.6);
    });
    SPR.vineTip = sprite(72, 72, c => {
      hull(c, [-13, 30, -18, 4, -8, -18, 0, -30, 8, -18, 18, 4, 13, 30], '#4c7a40', {});
      hull(c, [-18, 4, -32, -8, -12, -8], '#2c4a2a', { lw: 1.2 }); hull(c, [18, 4, 32, -8, 12, -8], '#2c4a2a', { lw: 1.2 });
      lamp(c, 0, -6, 4.5, '#e070c8', 2.6);
    });
    SPR.gate = sprite(92, 72, c => {
      hull(c, [-40, 30, -34, -6, -16, -22, 16, -22, 34, -6, 40, 30], TH.hull, { seams: [[-16, -22, -18, 30], [16, -22, 18, 30]] });
      hazard(c, -30, 16, 60, 7);
      hull(c, [-12, -22, -8, -34, 8, -34, 12, -22], TH.dark, {});
      lamp(c, 0, -30, 4, TH.hot, 2.6);
    });
    SPR.well = gfx.layer(360, 360, c => {
      c.translate(180, 180);
      let g = c.createRadialGradient(0, 0, 20, 0, 0, 180); g.addColorStop(0, 'rgba(0,0,0,0.96)'); g.addColorStop(0.25, 'rgba(6,2,16,0.88)'); g.addColorStop(0.55, 'rgba(40,16,80,0.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(-180, -180, 360, 360);
      c.lineCap = 'round';
      for (let i = 0; i < 9; i++) { const r = 54 + i * 13, a = i * 1.9; c.strokeStyle = 'rgba(190,150,255,' + (0.5 - i * 0.045) + ')'; c.lineWidth = 3.4 - i * 0.26; c.beginPath(); c.arc(0, 0, r, a, a + 2.2 - i * 0.12); c.stroke(); }
      g = c.createRadialGradient(0, 0, 30, 0, 0, 52); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.75, 'rgba(230,210,255,0.85)'); g.addColorStop(1, 'rgba(160,110,255,0)');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, 54, 0, TAU); c.fill();
      c.fillStyle = '#020104'; c.beginPath(); c.arc(0, 0, 36, 0, TAU); c.fill();
    });
    SPR.rocks = {};
    /* enemy fire: a dark halo keeps it readable over bright scenery */
    SPR.orb = [orbSprite(C.rose, 9), orbSprite(C.amber, 8), orbSprite(C.violet, 13), orbSprite(C.spore, 10), orbSprite(C.ice, 8)];
    SPR.orbR = [9, 8, 13, 10, 8];
    SPR.needle = boltSprite(54, 7, C.amber, '#fff6d8');
    SPR.shot = [boltSprite(64, 5, GUNCOL[0]), boltSprite(40, 5.5, GUNCOL[1], '#fffbe6'), boltSprite(150, 4.4, GUNCOL[2]), boltSprite(46, 5, GUNCOL[3]), null];
    SPR.wave = gfx.layer(40, 80, c => {
      c.lineCap = 'round';
      for (const q of [[13, 0.22], [7, 0.7], [2.6, 1]]) { c.strokeStyle = q[0] < 3 ? '#ffffff' : GUNCOL[4]; c.globalAlpha = q[1]; c.lineWidth = q[0]; c.beginPath(); c.arc(-14, 40, 36, -0.85, 0.85); c.stroke(); }
    });
    SPR.droneShot = boltSprite(40, 3.6, '#9fe8ff');
    SPR.beam = beamSprite(C.lance); SPR.beamRed = beamSprite(C.rose); SPR.beamCyan = beamSprite('#8fdcff');
    SPR.fire = [puff('#fff4d0', 0.3), puff('#ffb04a', 0.4), puff('#e0502a', 0.45), puff('#7a2418', 0.5)];
    SPR.smoke = puff('#2a2830', 0.55);
    SPR.soft = puff('#ffffff', 0.35);
    SPR.flame = gfx.layer(96, 32, c => {
      const g = c.createLinearGradient(0, 0, 96, 0); g.addColorStop(0, 'rgba(120,200,255,0)'); g.addColorStop(0.55, 'rgba(120,210,255,0.55)'); g.addColorStop(0.9, 'rgba(235,250,255,1)'); g.addColorStop(1, 'rgba(255,255,255,1)');
      c.fillStyle = g; c.beginPath(); c.moveTo(96, 6); c.quadraticCurveTo(40, 8, 0, 16); c.quadraticCurveTo(40, 24, 96, 26); c.closePath(); c.fill();
    });
    SPR.flameRed = gfx.layer(96, 32, c => {
      const g = c.createLinearGradient(0, 0, 96, 0); g.addColorStop(0, 'rgba(255,220,160,1)'); g.addColorStop(0.3, 'rgba(255,150,70,0.7)'); g.addColorStop(1, 'rgba(255,90,40,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(0, 6); c.quadraticCurveTo(56, 8, 96, 16); c.quadraticCurveTo(56, 24, 0, 26); c.closePath(); c.fill();
    });
    SPR.shard = sprite(26, 34, c => {
      hull(c, [0, -14, 9, -2, 0, 14, -9, -2], '#f0b840', { lit: 0.7, lw: 1.5 });
      c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.moveTo(0, -12); c.lineTo(5, -2); c.lineTo(0, 1); c.closePath(); c.fill();
    });
    SPR.caps = { P: capsuleSprite('#ffd070', 'P'), S: capsuleSprite('#6fe0c0', 'S'), B: capsuleSprite('#ff7a8a', 'B'), C: capsuleSprite('#c9a8ff', 'C') };
    SPR.drone = sprite(56, 40, c => {
      hull(c, [20, 0, 6, -9, -14, -9, -20, 0, -14, 9, 6, 9], '#c3cfdd', { seams: [[-4, -9, -4, 9]] });
      hull(c, [-6, -9, -14, -17, -20, -17, -16, -9], '#8b94a4', { lw: 1.2 }); hull(c, [-6, 9, -14, 17, -20, 17, -16, 9], '#7a8494', { lw: 1.2 });
      lamp(c, 8, 0, 3, '#7de8ff', 2.6);
    });
    SPR.bomb = sprite(30, 30, c => { ball(c, 0, 1, 10, '#ffb0b8', '#8a2438'); c.fillStyle = '#2a2a34'; c.fillRect(-3, -13, 6, 5); });
  }
  function rockOf(style, big, v) {
    const key = style + (big ? 'B' : 'S') + v;
    if (!SPR.rocks[key]) SPR.rocks[key] = rockSprite(style, big ? 54 : 26, 31 + v * 17 + style.length * 5 + (big ? 100 : 0));
    return SPR.rocks[key];
  }

  /* ---------- wardens and set pieces: large sprites, painted the first time their sector is flown ---------- */
  const BIG = {
    quarry: [540, 400, c => {
      nozzle(c, 196, -62, 28, 52); nozzle(c, 196, 62, 28, 52);
      hull(c, [-250, 0, -92, -78, -92, 78], '#8f8878', { seams: [[-214, -14, -196, 24], [-180, -30, -158, 44], [-146, -46, -122, 58], [-114, -62, -96, 70]], lit: 0.5 });
      hull(c, [-98, -88, -70, -94, -70, 94, -98, 88], '#33313a', {});
      hull(c, [58, -168, 132, -168, 152, -112, 48, -128], '#4a463e', {});
      glass(c, [66, -158, 124, -158, 136, -126, 60, -134], '#ffcf7a');
      hull(c, [-72, -98, 40, -132, 150, -112, 202, -60, 202, 60, 150, 112, 40, 132, -72, 98], '#5e584a', { seams: [[-10, -118, -10, 118], [70, -128, 70, 128], [140, -114, 140, 114], [-72, -42, 202, -42], [-72, 42, 202, 42]] });
      hull(c, [-62, -90, 36, -122, 60, -72, -52, -52], '#a8782c', { seams: [[-8, -104, 0, -62]] });
      hull(c, [-62, 90, 36, 122, 60, 72, -52, 52], '#7c5820', { seams: [[-8, 104, 0, 62]] });
      hazard(c, -66, -16, 96, 32);
      ball(c, 84, 0, 34, '#ffe0a8', '#7a3a10'); c.strokeStyle = 'rgba(20,10,4,0.7)'; c.lineWidth = 3; c.beginPath(); c.arc(84, 0, 20, 0, TAU); c.stroke();
      rivets(c, [0, -110, 30, -120, 100, -116, 170, -86, 0, 108, 30, 118, 100, 114, 170, 84, 160, -20, 160, 18, 120, -30, 120, 28]);
      lamp(c, 96, -176, 3, C.amber); lamp(c, -84, -96, 3, TH.hot); lamp(c, -84, 96, 3, TH.hot);
    }],
    thunder: [580, 360, c => {
      nozzle(c, 246, -30, 24, 30); nozzle(c, 246, 30, 24, 30);
      for (let i = 0; i < 6; i++) { const x = -160 + i * 64, t = 150 - (i % 2) * 26; hull(c, [x - 6, -66, x, -t, x + 6, -66], '#9a9cae', { lw: 1.4 }); hull(c, [x - 6, 66, x, t, x + 6, 66], '#74768a', { lw: 1.4 }); lamp(c, x, -t, 2.6, '#fff0b0'); lamp(c, x, t, 2.6, '#fff0b0'); }
      hull(c, [-124, 70, 84, 76, 62, 114, -102, 110], '#333a52', {});
      for (let i = 0; i < 6; i++) glass(c, [-96 + i * 28, 84, -76 + i * 28, 84, -78 + i * 28, 98, -94 + i * 28, 98], '#ffe9a0');
      hull(c, [-256, 0, -204, -46, -100, -76, 60, -82, 192, -62, 254, -22, 254, 22, 192, 62, 60, 82, -100, 76, -204, 46], '#4b5874', { seams: [[-160, -62, -160, 62], [-100, -76, -100, 76], [-40, -80, -40, 80], [20, -82, 20, 82], [80, -80, 80, 80], [140, -72, 140, 72], [200, -58, 200, 58]] });
      hull(c, [-244, 0, -200, -36, -110, -60, -110, -30, -190, -8], '#2f3850', {});
      for (const x of [-120, 0, 120]) { ball(c, x, -2, 32, '#fff4c0', '#7a6428'); c.strokeStyle = 'rgba(30,24,8,0.65)'; c.lineWidth = 2.5; for (const q of [12, 22]) { c.beginPath(); c.arc(x, -2, q, 0, TAU); c.stroke(); } }
      rivets(c, [-180, -30, -180, 30, -70, -50, -70, 46, 50, -56, 50, 52, 170, -40, 170, 36]);
    }],
    widow: [580, 420, c => {
      nozzle(c, 226, 10, 26, 44);
      for (const y of [-46, -14, 18, 50]) barrel(c, -170 + Math.abs(y) * 0.4, y + 20, 60, 12);
      hull(c, [-44, -88, -24, -158, 30, -158, 44, -100], '#46504a', { seams: [[-30, -130, 36, -130]] });
      glass(c, [-20, -150, 24, -150, 30, -134, -26, -134], '#8fe0b0');
      hull(c, [-236, 14, -184, -50, -60, -92, 80, -112, 184, -72, 244, -20, 234, 52, 152, 102, 20, 124, -120, 92, -204, 52], '#56645e', { seams: [[-140, -64, -140, 84], [-60, -92, -60, 108], [20, -106, 20, 124], [100, -106, 100, 112], [180, -72, 180, 84], [-220, 20, 240, 20]] });
      hull(c, [56, -110, 176, -74, 156, -22, 66, -44], '#141a18', { lit: 0.1 });
      c.strokeStyle = '#7d8f84'; c.lineWidth = 4; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(74 + i * 17, -102 + i * 6); c.lineTo(72 + i * 16, -42 + i * 4); c.stroke(); }
      hull(c, [-180, -40, -70, -80, -50, -30, -150, -6], '#7a4a34', { seams: [[-110, -62, -100, -20]] });
      hull(c, [-90, 50, 30, 60, 40, 108, -80, 92], '#6a5a3c', {});
      hull(c, [-236, 14, -200, -20, -150, -10, -160, 40, -204, 52], '#2c3430', {});
      for (const q of [[-190, 14], [120, 60], [200, 10], [-20, -70], [60, 90]]) lamp(c, q[0], q[1], 2.6, '#7dffb0');
      ball(c, 10, 6, 34, '#c8ffd8', '#1c5a3a'); c.strokeStyle = 'rgba(6,20,12,0.7)'; c.lineWidth = 3; c.beginPath(); c.arc(10, 6, 20, 0, TAU); c.stroke();
      rivets(c, [-120, -50, -100, 70, -20, 90, 60, 104, 140, 80, 210, -30, 130, -60]);
    }],
    rime: [460, 460, c => {
      for (let i = 0; i < 6; i++) { c.save(); c.rotate(i * TAU / 6 + TAU / 12); hull(c, [-34, -206, 34, -206, 24, -124, -24, -124], i % 2 ? '#56607c' : '#465068', { seams: [[-28, -170, 28, -170]] }); hull(c, [-14, -212, 0, -228, 14, -212], '#bfe8ff', { lw: 1.2 }); c.restore(); }
      c.lineWidth = 16; c.strokeStyle = '#2a3144'; c.beginPath(); c.arc(0, 0, 132, 0, TAU); c.stroke();
      c.lineWidth = 9; c.strokeStyle = '#6a7694'; c.beginPath(); c.arc(0, 0, 132, 0, TAU); c.stroke();
      c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.arc(0, 0, 135, 3.4, 5.6); c.stroke();
      hull(c, [0, -112, 72, -32, 52, 72, 0, 122, -52, 72, -72, -32], '#8fd8fa', { lit: 0.75, hi: 0.6, seams: [[0, -112, 0, 122], [-72, -32, 72, -32], [-52, 72, 52, 72], [-72, -32, 0, 122], [72, -32, 0, 122]] });
      lamp(c, 0, 4, 20, '#e0faff', 3.4);
      for (let i = 0; i < 12; i++) { const a = i * TAU / 12; lamp(c, Math.cos(a) * 132, Math.sin(a) * 132, 2, '#8fe4ff'); }
    }],
    bloom: [540, 500, c => {
      hull(c, [70, -34, 262, -70, 262, 70, 70, 34], '#2c4a2a', { seams: [[120, -44, 124, 44], [190, -58, 194, 58]] });
      for (let i = 0; i < 7; i++) { c.save(); c.rotate(-1.74 + i * 0.58); hull(c, [10, -34, -150, -52, -214, 0, -150, 52, 10, 34], i % 2 ? '#8e3c7c' : '#a64e90', { seams: [[-10, 0, -200, 0], [-60, -40, -120, 0], [-60, 40, -120, 0]] }); lamp(c, -196, 0, 3, '#ffd0f0'); c.restore(); }
      for (let i = 0; i < 6; i++) { c.save(); c.rotate(-1.45 + i * 0.58); hull(c, [0, -24, -96, -30, -128, 0, -96, 30, 0, 24], '#3f6a3a', { seams: [[0, 0, -120, 0]] }); c.restore(); }
      ball(c, -6, 0, 76, '#ffe6a8', '#7a3a18');
      ball(c, -26, 0, 38, '#ff9ad6', '#4a1038');
      c.fillStyle = '#12040e'; c.beginPath(); c.ellipse(-34, 0, 9, 26, 0, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.ellipse(-40, -16, 8, 5, -0.5, 0, TAU); c.fill();
      for (let i = 0; i < 9; i++) { const a = 0.9 + i * 0.56; lamp(c, -6 + Math.cos(a) * 60, Math.sin(a) * 60, 3, '#e070c8'); }
    }],
    helio: [580, 480, c => {
      nozzle(c, 216, -26, 22, 34); nozzle(c, 216, 26, 22, 34);
      for (let i = -2; i <= 2; i++) {
        const y = i * 88;
        hull(c, [-126, y - 5, 60, y * 0.42 - 7, 60, y * 0.42 + 7, -126, y + 5], '#4a3e2c', { lw: 1.4 });
        hull(c, [-200, y - 36, -122, y - 31, -122, y + 31, -200, y + 36], '#c8a050', { lit: 0.7 });
        glass(c, [-196, y - 31, -128, y - 27, -128, y + 27, -196, y + 31], '#ffe6a0');
      }
      hull(c, [40, -74, 150, -94, 222, -42, 222, 42, 150, 94, 40, 74], '#6c5c42', { seams: [[90, -84, 90, 84], [160, -88, 160, 88], [40, -30, 222, -30], [40, 30, 222, 30]] });
      hull(c, [50, -66, 140, -84, 160, -40, 60, -34], '#9a7430', {}); hull(c, [50, 66, 140, 84, 160, 40, 60, 34], '#74561f', {});
      ball(c, 96, 0, 42, '#fff6cc', '#a0601a'); c.strokeStyle = 'rgba(50,24,4,0.7)'; c.lineWidth = 3; c.beginPath(); c.arc(96, 0, 26, 0, TAU); c.stroke();
      rivets(c, [60, -50, 130, -70, 190, -44, 60, 46, 130, 66, 190, 40]);
    }],
    dock: [440, 560, c => {
      hull(c, [40, -264, 112, -264, 112, 264, 40, 264], '#484a5e', { seams: [[40, -200, 112, -200], [40, -130, 112, -130], [40, 130, 112, 130], [40, 200, 112, 200]] });
      c.strokeStyle = 'rgba(10,10,18,0.8)'; c.lineWidth = 5; for (const y of [-262, -198, 132, 198]) { c.beginPath(); c.moveTo(44, y); c.lineTo(108, y + 64); c.moveTo(108, y); c.lineTo(44, y + 64); c.stroke(); }
      hazard(c, 42, -134, 68, 10, '#e0a23a'); hazard(c, 42, 124, 68, 10, '#e0a23a');
      nozzle(c, 126, -30, 26, 34); nozzle(c, 126, 30, 26, 34);
      barrel(c, -96, 0, 60, 16);
      hull(c, [-112, -12, -72, -72, 60, -92, 132, -52, 132, 52, 60, 92, -72, 72, -112, 12], '#5d5f7a', { seams: [[-20, -82, -20, 82], [60, -92, 60, 92], [-112, 0, 132, 0]] });
      hull(c, [-98, -16, -64, -62, 40, -76, 60, -32, -20, -22], '#8c3a42', {});
      hull(c, [-98, 16, -64, 62, 40, 76, 60, 32, -20, 22], '#6a2a32', {});
      glass(c, [-92, -7, -52, -13, -32, -7, -32, 8, -52, 14, -92, 8], '#ff8a78');
      ball(c, 84, 0, 30, '#ffc0b0', '#6a1a20');
      for (const y of [-250, 250]) lamp(c, 76, y, 3.4, TH.hot);
      rivets(c, [-40, -60, 0, -70, 40, -78, 100, -50, -40, 56, 0, 66, 40, 74, 100, 46]);
    }],
    dockArm: [230, 120, c => {
      barrel(c, -30, -14, 70, 11); barrel(c, -30, 14, 70, 11);
      hull(c, [-40, -30, 40, -38, 92, -22, 100, 22, 40, 38, -40, 30], '#565874', { seams: [[10, -36, 10, 36], [60, -32, 60, 32]] });
      hull(c, [-30, -24, 30, -30, 40, -10, -26, -8], '#8c3a42', {});
      hazard(c, 46, -6, 40, 12); lamp(c, -14, 10, 3, TH.eye);
    }],
    heart: [400, 400, c => {
      for (let i = 0; i < 8; i++) { c.save(); c.rotate(i * TAU / 8); hull(c, [-18, -184, 18, -184, 11, -104, -11, -104], i % 2 ? '#3d3558' : '#2c2742', { seams: [[-14, -150, 14, -150]] }); lamp(c, 0, -176, 2.4, C.violet); c.restore(); }
      let g = c.createRadialGradient(0, 0, 40, 0, 0, 150); g.addColorStop(0, 'rgba(200,160,255,0.55)'); g.addColorStop(1, 'rgba(120,80,220,0)'); c.fillStyle = g; c.fillRect(-160, -160, 320, 320);
      ball(c, 0, 0, 88, '#ffffff', '#5228b0');
      c.strokeStyle = 'rgba(40,16,90,0.55)'; c.lineWidth = 3; for (const q of [34, 58, 76]) { c.beginPath(); c.arc(0, 0, q, 0, TAU); c.stroke(); }
      lamp(c, 0, 0, 22, '#f0e4ff', 3.2);
    }],
    heartRing: [600, 600, c => {
      c.lineCap = 'butt';
      for (const q of [[262, 30, 3, 0.2], [204, 22, 2, 1.1]]) for (let i = 0; i < q[2]; i++) {
        const a0 = q[3] + i * TAU / q[2], a1 = a0 + TAU / q[2] - 0.5;
        c.strokeStyle = '#141020'; c.lineWidth = q[1] + 5; c.beginPath(); c.arc(0, 0, q[0], a0, a1); c.stroke();
        c.strokeStyle = '#3d3558'; c.lineWidth = q[1]; c.beginPath(); c.arc(0, 0, q[0], a0, a1); c.stroke();
        c.strokeStyle = 'rgba(210,180,255,0.5)'; c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, q[0] - q[1] / 2 + 3, a0, a1); c.stroke();
        c.strokeStyle = 'rgba(185,140,255,0.9)'; c.lineWidth = 3; c.setLineDash([4, 26]); c.beginPath(); c.arc(0, 0, q[0], a0, a1); c.stroke(); c.setLineDash([]);
      }
    }],
    hauler: [560, 250, c => {
      nozzle(c, 244, -24, 22, 30); nozzle(c, 244, 26, 22, 30);
      hull(c, [-110, 60, 250, 60, 250, 84, -110, 84], '#2e2c34', {});
      for (let i = 0; i < 3; i++) {
        const x = -96 + i * 114;
        hull(c, [x, -44, x + 104, -44, x + 98, 60, x + 6, 60], i % 2 ? '#6a6252' : '#5a5346', { seams: [[x + 34, -44, x + 36, 60], [x + 68, -44, x + 66, 60]] });
        hull(c, [x + 6, -44, x + 20, -66, x + 50, -74, x + 84, -62, x + 98, -44], '#7a6f62', { lit: 0.5 });
        hazard(c, x + 10, 40, 84, 9);
      }
      hull(c, [-258, 16, -230, -40, -150, -70, -104, -60, -104, 70, -200, 70], '#a8782c', { seams: [[-150, -68, -150, 70], [-256, 16, -104, 16]] });
      glass(c, [-240, 4, -220, -34, -166, -56, -166, 4], '#ffcf7a');
      barrel(c, -230, 40, 44, 10);
      lamp(c, -120, -66, 3, C.amber); lamp(c, 236, -50, 3, TH.hot);
      rivets(c, [-190, 30, -190, 56, -130, 30, -130, 56]);
    }],
    shrike: [250, 130, c => {
      nozzle(c, 84, -10, 16, 13); nozzle(c, 84, 10, 16, 13);
      hull(c, [20, -10, 78, -50, 98, -48, 66, -8], '#8e2434', { seams: [[60, -36, 64, -12]] });
      hull(c, [20, 10, 78, 48, 98, 46, 66, 8], '#6a1a28', {});
      hull(c, [-104, 0, -40, -13, 40, -17, 86, -10, 90, 10, 40, 16, -40, 11], '#2c2832', { seams: [[0, -16, 0, 14], [44, -17, 44, 16]], lit: 0.45 });
      hull(c, [-56, -9, 30, -15, 50, -6, -20, -2], '#b02c40', {});
      hull(c, [-30, -12, -64, -34, -50, -10], '#8e2434', { lw: 1.4 }); hull(c, [-30, 10, -64, 30, -50, 8], '#6a1a28', { lw: 1.4 });
      glass(c, [-72, -2, -48, -9, -24, -9, -30, -1], '#ff6a5a');
      lamp(c, 92, -52, 2.2, TH.hot); lamp(c, 92, 50, 2.2, TH.hot);
    }],
    claw: [460, 340, c => {
      nozzle(c, 200, -20, 24, 34); nozzle(c, 200, 24, 24, 34);
      hull(c, [-60, -12, 60, -26, 60, 26, -60, 12], '#3a4440', { seams: [[0, -18, 0, 18]] });
      for (const q of [[-1, '#77867c'], [1, '#5c6a62']]) { hull(c, [-56, q[0] * 6, -120, q[0] * 70, -214, q[0] * 96, -226, q[0] * 78, -140, q[0] * 44, -90, q[0] * 6], q[1], { seams: [[-120, q[0] * 66, -130, q[0] * 40]] }); hull(c, [-214, q[0] * 96, -232, q[0] * 30, -214, q[0] * 34, -206, q[0] * 80], '#c8d2cc', { lw: 1.4 }); }
      hull(c, [-90, -8, -200, -5, -224, 0, -200, 5, -90, 8], '#c8d2cc', { lw: 1.4 });
      hull(c, [40, -66, 150, -86, 206, -50, 206, 56, 150, 90, 40, 70], '#56645e', { seams: [[96, -76, 96, 80], [150, -86, 150, 90], [40, 0, 206, 0]] });
      hull(c, [50, -58, 140, -76, 150, -36, 56, -30], '#7a4a34', {});
      glass(c, [48, -10, 80, -14, 80, 14, 48, 10], '#8fe0b0');
      hazard(c, 110, 52, 70, 12, '#c8d23a');
      ball(c, 128, 8, 28, '#c8ffd8', '#1c5a3a');
      lamp(c, 60, -74, 3, '#7dffb0');
    }],
    borer: [500, 250, c => {
      for (let i = 2; i >= 0; i--) { const x = 20 + i * 96, r = 96 - i * 10; hull(c, [x - 40, -r, x + 46, -r * 0.92, x + 62, 0, x + 46, r * 0.92, x - 40, r], i % 2 ? '#4a5c72' : '#5a6e88', { seams: [[x, -r, x, r], [x - 40, -r * 0.4, x + 56, -r * 0.4], [x - 40, r * 0.4, x + 56, r * 0.4]] }); for (const s of [-1, 1]) hull(c, [x - 10, s * r, x + 6, s * (r + 26), x + 22, s * r], '#bfe8ff', { lw: 1.2 }); }
      hull(c, [-244, 0, -60, -92, -60, 92], '#9fb8cc', { lit: 0.6, seams: [[-200, -18, -180, 28], [-160, -38, -138, 50], [-120, -58, -98, 68], [-84, -76, -68, 84]] });
      hull(c, [-66, -102, -30, -106, -30, 106, -66, 102], '#2a3444', {});
      for (const y of [-46, 46]) { ball(c, -6, y, 16, '#e0faff', '#2a6a90'); }
      lamp(c, 60, 0, 10, '#8fe4ff', 3);
    }],
    brood: [400, 400, c => {
      for (let i = 0; i < 7; i++) { c.save(); c.rotate(i * TAU / 7 + 0.3); hull(c, [-16, -120, -8, -178, 0, -192, 8, -178, 16, -120], '#3f6a3a', { lw: 1.4 }); lamp(c, 0, -184, 2.4, '#e070c8'); c.restore(); }
      ball(c, 0, 0, 132, '#7f9a52', '#1c2e1a');
      c.strokeStyle = 'rgba(16,30,14,0.55)'; c.lineWidth = 3; for (let i = -2; i <= 2; i++) { c.beginPath(); c.ellipse(0, 0, 132 - Math.abs(i) * 34, 132, 0, -1.3, 1.3); c.stroke(); }
      for (const q of [[-62, -30, 24], [-30, 44, 28], [-74, 40, 16], [-10, -66, 20], [36, 6, 22], [-96, -4, 14]]) { c.fillStyle = '#0a0f08'; c.beginPath(); c.ellipse(q[0], q[1], q[2], q[2] * 0.78, 0.2, 0, TAU); c.fill(); c.strokeStyle = 'rgba(200,240,150,0.5)'; c.lineWidth = 2; c.beginPath(); c.ellipse(q[0], q[1], q[2], q[2] * 0.78, 0.2, 3.4, 5.6); c.stroke(); lamp(c, q[0] + 2, q[1] + 2, q[2] * 0.2, '#e070c8', 2.6); }
    }],
    lock: [200, 900, c => {
      hull(c, [-30, -440, 70, -440, 70, 440, -30, 440], '#484a5e', { seams: [[-30, -300, 70, -300], [-30, -150, 70, -150], [-30, 0, 70, 0], [-30, 150, 70, 150], [-30, 300, 70, 300]] });
      for (let y = -430; y < 430; y += 150) { hull(c, [-64, y + 20, -30, y + 8, -30, y + 132, -64, y + 120], '#5d5f7a', { seams: [[-64, y + 70, -30, y + 70]] }); hazard(c, -58, y + 60, 26, 20, '#e0a23a'); lamp(c, -48, y + 34, 3, TH.hot); }
      c.strokeStyle = 'rgba(10,10,18,0.8)'; c.lineWidth = 6; for (let y = -440; y < 440; y += 100) { c.beginPath(); c.moveTo(-26, y); c.lineTo(66, y + 100); c.moveTo(66, y); c.lineTo(-26, y + 100); c.stroke(); }
    }],
    lockGen: [130, 130, c => {
      const o = arcPts(0, 0, 54, 0.39, TAU + 0.39, 8); o.length = 16; hull(c, o, '#5d5f7a', { seams: [[-50, 0, 50, 0], [0, -50, 0, 50]] });
      ball(c, 0, 0, 30, '#ffc0b0', '#7a1a20'); c.strokeStyle = 'rgba(40,6,8,0.7)'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 18, 0, TAU); c.stroke();
      hazard(c, -40, 40, 80, 8);
    }],
    rimePlate: [70, 150, c => { hull(c, [-18, -64, 10, -70, 22, -30, 22, 30, 10, 70, -18, 64, -10, 0], '#9fd8f4', { lit: 0.7, seams: [[-12, -30, 22, -30], [-12, 30, 22, 30]] }); }]
  };
  function big(id) {
    if (!SPR.big) SPR.big = {};
    if (!SPR.big[id]) { const q = BIG[id]; SPR.big[id] = sprite(q[0], q[1], q[2]); }
    return SPR.big[id];
  }

  /* ---------- voices: who says what. The same text is in src/voice/lancer.json for recording ---------- */
  const WHO = { command: ['MARSHAL ORIEL', '#8fc4f0'], wing: ['PELL', '#7de0c0'], rival: ['VANE', '#ff7a6a'] };
  const LINES = {
    'lancer-brief-1': ['command', 'Lancer, the Tithe is stripping the Karst Belt for ore. Break their mining line and find out what they are building.'],
    'lancer-brief-2': ['command', 'Their ore lifts through the Stormveil. Stay clear of the lightning, and watch for a red ship. That is Vane.'],
    'lancer-brief-3': ['command', 'This graveyard was our Third Fleet. The Tithe salvages the hulls. Fly through the wrecks and deny them the steel.'],
    'lancer-brief-4': ['command', 'Coolant for their forge comes from the Glacier Vaults. The caverns are tight, so mind the ceiling and the falling ice.'],
    'lancer-brief-5': ['command', 'Verdant Hollow is alive, and none of it is friendly. Burn the spore pods before they bloom around you.'],
    'lancer-brief-6': ['command', 'We skim the sun to slip past their pickets. Flares rise from below. When the surface brightens, move.'],
    'lancer-brief-7': ['command', 'There it is: the Anvil Yards. Time the laser gates, break the lock, and tear the yard apart.'],
    'lancer-brief-8': ['command', 'The Crucible is lit. Its gravity will drag at you. Reach the heart and put your lance through it.'],
    'lancer-after-1': ['wing', 'Nice flying, Lancer. That ore was headed sunward. Whatever they are forging, it is hungry.'],
    'lancer-after-2': ['rival', 'You fly well for a courier. Enjoy the sky while it lasts, little comet.'],
    'lancer-after-3': ['command', 'The Third Fleet can rest. Their wrecks will not be turned into guns against us.'],
    'lancer-after-4': ['wing', 'Forge coolant is venting into the dark. They will be running hot now. Good.'],
    'lancer-after-5': ['command', 'We decoded the hauler logs. The Tithe is building a Crucible, a forge that drinks a star.'],
    'lancer-after-6': ['rival', 'Twice now. I am starting to take you personally. The yards are mine to guard.'],
    'lancer-after-7': ['command', 'The yard is burning, but the Crucible already launched. One sector left, Lancer. Everything we have rides with you.'],
    'lancer-end-1': ['command', 'The Crucible is dark and the sun still burns. Come home, Lancer. The Lantern Worlds are watching the sky for you.'],
    'lancer-end-2': ['wing', 'I will say it since the Marshal will not. That was the finest flying I have ever seen.'],
    'lancer-wing-check': ['wing', 'Checkpoint beacon set. If it goes wrong, we pick you up here.'],
    'lancer-wing-boss': ['wing', 'Big contact ahead. That is the sector warden. Watch its tells.'],
    'lancer-wing-low': ['wing', 'Your hull is thin, Lancer. Fly careful.'],
    'lancer-wing-gate': ['wing', 'The way is locked. Break the generators and the gate comes down.'],
    'lancer-wing-well': ['wing', 'Gravity wells. Do not fight them head on, slide around.'],
    'lancer-rival-1': ['rival', 'So you are the one breaking my supply line. Let me see you fly.'],
    'lancer-rival-1x': ['rival', 'Not bad. Another day, comet.'],
    'lancer-rival-2': ['rival', 'Sun at your belly and me at your nose. Nowhere to run this time.'],
    'lancer-rival-2x': ['rival', 'My engines... This is not finished!'],
    'lancer-rival-3': ['rival', 'Last gate, last ship. The Crucible will burn with or without you. Come on, then.'],
    'lancer-rival-3x': ['rival', 'Well flown... Finish it. Before it finishes all of us.'],
    'lancer-down': ['command', 'We have lost your signal. Recovery is inbound. Rearm and go again.'],
    'lancer-crucible': ['command', 'It is coming apart! Everything you have, now!']
  };
  function portrait(who) {
    if (!SPR.face) SPR.face = {};
    if (SPR.face[who]) return SPR.face[who];
    const col = WHO[who][1];
    return SPR.face[who] = gfx.layer(160, 160, c => {
      const g = c.createLinearGradient(0, 0, 0, 160); g.addColorStop(0, tint(col, -0.72)); g.addColorStop(1, tint(col, -0.9));
      c.fillStyle = g; c.fillRect(0, 0, 160, 160);
      c.strokeStyle = ha(col, 0.12); c.lineWidth = 1; for (let i = 0; i < 160; i += 20) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 160); c.moveTo(0, i); c.lineTo(160, i); c.stroke(); }
      c.translate(80, 84);
      if (who === 'command') {
        hull(c, [-66, 80, -56, 40, -22, 26, 22, 26, 56, 40, 66, 80], '#26344e', { seams: [[0, 28, 0, 80]] });
        hull(c, [-58, 44, -30, 32, -26, 40, -54, 52], '#c8a040', { lw: 1 }); hull(c, [58, 44, 30, 32, 26, 40, 54, 52], '#a07c2c', { lw: 1 });
        hull(c, [-12, 10, 12, 10, 14, 30, -14, 30], '#a8846c', { lw: 1 });
        hull(c, [-24, -34, 24, -34, 27, -2, 16, 16, -16, 16, -27, -2], '#c49a80', { lit: 0.2 });
        c.fillStyle = 'rgba(40,20,16,0.85)'; c.fillRect(-17, -12, 11, 3.2); c.fillRect(6, -12, 11, 3.2); c.fillRect(-8, 6, 16, 2.2);
        c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.moveTo(0, -30); c.lineTo(27, -30); c.lineTo(27, 0); c.lineTo(16, 16); c.lineTo(0, 16); c.closePath(); c.fill();
        hull(c, [-32, -36, -26, -58, 26, -58, 32, -36], '#26344e', {});
        hull(c, [-36, -36, 36, -36, 40, -29, -40, -29], '#141c2c', {});
        c.fillStyle = '#c8a040'; c.fillRect(-27, -44, 54, 4); lamp(c, 0, -50, 3, '#ffe0a0', 2);
      } else if (who === 'wing') {
        hull(c, [-64, 80, -52, 42, -20, 28, 20, 28, 52, 42, 64, 80], '#2c5a54', { seams: [[-20, 30, -28, 80], [20, 30, 28, 80]] });
        hull(c, [-36, -52, -18, -66, 18, -66, 36, -52, 40, -10, 30, 20, -30, 20, -40, -10], '#d8d4c8', { seams: [[0, -66, 0, -44]], band: [-4, -66, 8, 24, '#3fd6c0'] });
        glass(c, [-30, -36, 30, -36, 32, -12, 22, 0, -22, 0, -32, -12], '#3fb8c8');
        hull(c, [-14, 2, 14, 2, 18, 22, -18, 22], '#3a3e48', { seams: [[-8, 10, 8, 10], [-8, 15, 8, 15]] });
        c.strokeStyle = '#22252c'; c.lineWidth = 5; c.beginPath(); c.moveTo(14, 18); c.quadraticCurveTo(40, 30, 34, 60); c.stroke();
      } else {
        hull(c, [-66, 80, -50, 40, -24, 22, 24, 22, 50, 40, 66, 80], '#2a1c22', { seams: [[0, 24, 0, 80]] });
        hull(c, [-30, 40, -18, 14, -10, 40], '#8e2434', { lw: 1 }); hull(c, [30, 40, 18, 14, 10, 40], '#6a1a28', { lw: 1 });
        hull(c, [0, -70, 26, -56, 38, -20, 28, 14, 0, 26, -28, 14, -38, -20, -26, -56], '#2c2832', { lit: 0.5, seams: [[0, -70, 0, -30]] });
        hull(c, [-4, -70, 4, -70, 6, -34, -6, -34], '#b02c40', { lw: 1 });
        hull(c, [-34, -22, 34, -22, 30, -8, 0, -2, -30, -8], '#120c10', { lit: 0.1 });
        c.fillStyle = '#ff5a4a'; c.beginPath(); c.moveTo(-30, -18); c.lineTo(30, -18); c.lineTo(27, -11); c.lineTo(0, -7); c.lineTo(-27, -11); c.closePath(); c.fill();
        c.fillStyle = 'rgba(255,220,200,0.85)'; c.fillRect(-22, -17, 18, 2);
        hull(c, [-20, 4, 20, 4, 12, 22, -12, 22], '#1c181e', { seams: [[-8, 10, 8, 10], [-6, 15, 6, 15]] });
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = 'rgba(0,0,0,0.16)'; for (let y = 0; y < 160; y += 4) c.fillRect(0, y, 160, 1.5);
      const v = c.createRadialGradient(80, 80, 50, 80, 80, 120); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)'); c.fillStyle = v; c.fillRect(0, 0, 160, 160);
    });
  }

  /* ---------- scenery: every sector paints a sky and three scrolling strips once, then only moves them ---------- */
  const LW = 2400;                          // every strip tiles over this width
  function vgrad(c, stops, y0, y1) { const g = c.createLinearGradient(0, y0 || 0, 0, y1 === undefined ? H : y1); for (const s of stops) g.addColorStop(s[0], s[1]); return g; }
  function blob(c, x, y, R, col, a) { const g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, ha(col, a)); g.addColorStop(1, ha(col, 0)); c.fillStyle = g; c.fillRect(x - R, y - R, R * 2, R * 2); }
  function nebula(c, r, cols, n, y0, y1, rad, a, w) {
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) blob(c, r() * (w || W), y0 + r() * (y1 - y0), rad * (0.5 + r()), cols[i % cols.length], a * (0.4 + r() * 0.6));
    c.globalCompositeOperation = 'source-over';
  }
  function starfield(c, r, n, y1, warm) {
    for (let i = 0; i < n; i++) {
      const big = r() > 0.93, s = big ? 2 + r() * 1.6 : 0.8 + r() * 1.3, x = r() * W, y = r() * y1, a = 0.18 + r() * (big ? 0.7 : 0.45);
      c.fillStyle = r() < 0.25 ? ha(warm || '#ffe0b0', a) : 'rgba(225,235,255,' + a.toFixed(2) + ')';
      c.fillRect(x, y, s, s);
      if (big && r() > 0.5) { c.globalAlpha = a * 0.35; c.fillRect(x - 5, y + s / 2 - 0.5, 10 + s, 1); c.fillRect(x + s / 2 - 0.5, y - 5, 1, 10 + s); c.globalAlpha = 1; }
    }
  }
  function planet(c, r, x, y, R, o) {
    const ring = front => {
      if (!o.ring) return;
      c.save(); c.translate(x, y); c.rotate(o.tilt || -0.3);
      for (let k = 0; k < 5; k++) { c.strokeStyle = ha(o.ring, 0.1 + 0.11 * ((k * 3) % 5)); c.lineWidth = R * 0.05; c.beginPath(); c.ellipse(0, 0, R * (1.45 + k * 0.11), R * (0.3 + k * 0.024), 0, front ? 0 : Math.PI, front ? Math.PI : TAU); c.stroke(); }
      c.restore();
    };
    ring(false);
    if (o.atmo) { const g = c.createRadialGradient(x, y, R * 0.92, x, y, R * 1.22); g.addColorStop(0, ha(o.atmo, 0.35)); g.addColorStop(1, ha(o.atmo, 0)); c.fillStyle = g; c.beginPath(); c.arc(x, y, R * 1.22, 0, TAU); c.fill(); }
    c.save(); c.beginPath(); c.arc(x, y, R, 0, TAU); c.clip();
    c.fillStyle = o.base; c.fillRect(x - R, y - R, R * 2, R * 2);
    const nb = o.bands || 0;
    for (let i = 0; i < nb; i++) { c.fillStyle = ha(i % 2 ? o.band : (o.band2 || o.band), 0.2 + r() * 0.35); c.beginPath(); c.ellipse(x, y - R + (i + 0.5) / nb * 2 * R, R * 1.2, R / nb * (0.35 + r() * 0.6), o.tilt || -0.3, 0, TAU); c.fill(); }
    for (let i = 0; i < (o.craters || 0); i++) { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.85, q = R * (0.04 + r() * 0.1), cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d; c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.ellipse(cx, cy, q, q * 0.8, 0, 0, TAU); c.fill(); c.strokeStyle = 'rgba(255,255,255,0.1)'; c.lineWidth = 1.5; c.beginPath(); c.ellipse(cx + 1, cy + 1.5, q, q * 0.8, 0, 0.4, 2.4); c.stroke(); }
    let g = c.createRadialGradient(x - R * 0.5, y - R * 0.55, R * 0.05, x - R * 0.25, y - R * 0.3, R * 1.3); g.addColorStop(0, ha(o.lit, 0.6)); g.addColorStop(0.6, ha(o.lit, 0.06)); g.addColorStop(1, ha(o.lit, 0));
    c.fillStyle = g; c.fillRect(x - R, y - R, R * 2, R * 2);
    g = c.createLinearGradient(x - R * 0.7, y - R * 0.7, x + R * 0.75, y + R * 0.75); g.addColorStop(0.3, 'rgba(0,0,0,0)'); g.addColorStop(0.95, 'rgba(2,2,6,' + (o.dark === undefined ? 0.93 : o.dark) + ')');
    c.fillStyle = g; c.fillRect(x - R, y - R, R * 2, R * 2);
    c.restore();
    ring(true);
  }
  /* a height function that tiles over LW: whole-number harmonics, optionally folded into peaks */
  function wave(r, harm, peaky) {
    const ks = harm.map(h => [h[0], h[1], r() * TAU]);
    return x => { let v = 0; const u = x / LW * TAU; for (const k of ks) { const s = Math.sin(u * k[0] + k[2]); v += (peaky ? 1 - Math.abs(s) * 2 : s) * k[1]; } return v; };
  }
  /* a filled range of hills (or, flipped, a hanging ceiling) with a lit rim. fn gives the height in pixels */
  function ridge(c, LH, fn, o) {
    const ys = [], n = LW / 6;
    for (let i = 0; i <= n; i++) { let h = fn(i * 6); if (o.step) h = Math.round(h / o.step) * o.step; ys.push(o.flip ? h : LH - h); }
    const trace = dy => { c.moveTo(0, ys[0] + dy); for (let i = 1; i <= n; i++) { if (o.step) c.lineTo(i * 6, ys[i - 1] + dy); c.lineTo(i * 6, ys[i] + dy); } };
    c.beginPath(); trace(0); c.lineTo(LW, o.flip ? 0 : LH); c.lineTo(0, o.flip ? 0 : LH); c.closePath();
    c.fillStyle = vgrad(c, [[0, o.flip ? o.bot : o.top], [1, o.flip ? o.top : o.bot]], 0, LH); c.fill();
    if (o.inner) { c.save(); c.clip(); o.inner(c, ys); c.restore(); }
    c.lineJoin = 'round';
    c.beginPath(); trace(o.flip ? -1 : 1); c.strokeStyle = ha(o.rim, o.rimA === undefined ? 0.5 : o.rimA); c.lineWidth = o.rimW || 2; c.stroke();
    return ys;
  }
  function strip(LH, draw) { return gfx.layer(LW, LH, c => draw(c, LH)); }
  /* scatter things along a strip at seeded intervals; draws each twice at the seam so the strip still tiles */
  function scatter(r, n, each) { for (let i = 0; i < n; i++) { const x = (i + r() * 0.8) / n * LW, a = r(), b = r(); each(x, a, b, i); if (x < 260) each(x + LW, a, b, i); if (x > LW - 260) each(x - LW, a, b, i); } }
  function tower(c, x, y, h, w, col, lampCol) {
    c.fillStyle = col; c.fillRect(x - w / 2, y - h, w, h + 40);
    c.fillRect(x - w * 1.4, y - h * 0.62, w * 2.8, 4); c.fillRect(x - w, y - h * 0.3, w * 2, 3);
    c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.moveTo(x - w * 2, y); c.lineTo(x, y - h * 0.9); c.lineTo(x + w * 2, y); c.stroke();
    if (lampCol) { lamp(c, x, y - h, 1.6, lampCol, 3.6); lamp(c, x - w * 1.4, y - h * 0.62, 1.1, lampCol, 3); }
  }
  function crane(c, x, y, h, col, lampCol, dir) {
    c.fillStyle = col; c.fillRect(x - 7, y - h, 14, h + 40);
    c.strokeStyle = col; c.lineWidth = 2;
    for (let k = 0; k < h; k += 26) { c.beginPath(); c.moveTo(x - 7, y - k); c.lineTo(x + 7, y - k - 26); c.moveTo(x + 7, y - k); c.lineTo(x - 7, y - k - 26); c.stroke(); }
    c.lineWidth = 7; c.beginPath(); c.moveTo(x - dir * 50, y - h + 4); c.lineTo(x + dir * 170, y - h - 14); c.stroke();
    c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y - h - 46); c.lineTo(x + dir * 170, y - h - 14); c.moveTo(x, y - h - 46); c.lineTo(x - dir * 50, y - h + 4); c.moveTo(x + dir * 130, y - h - 12); c.lineTo(x + dir * 130, y - h + 70); c.stroke();
    c.fillRect(x - 3, y - h - 48, 6, 50); c.fillRect(x + dir * 130 - 9, y - h + 70, 18, 12);
    if (lampCol) { lamp(c, x, y - h - 48, 1.8, lampCol, 3.6); lamp(c, x + dir * 168, y - h - 14, 1.2, lampCol, 3); }
  }
  function cloudBank(c, r, LH, n, light, dark, o) {
    o = o || {};
    for (let i = 0; i < n; i++) {
      const x = r() * LW, depth = r(), R = (o.r0 || 60) + r() * (o.r1 || 110), y = o.flip ? depth * LH * 0.55 - R * 0.3 : LH - depth * LH * 0.6 + R * 0.3;
      for (const ox of [-LW, 0, LW]) {
        if (x + ox + R < 0 || x + ox - R > LW) continue;
        const g = c.createRadialGradient(x + ox - R * 0.3, y - R * (o.flip ? -0.35 : 0.35), R * 0.1, x + ox, y, R);
        g.addColorStop(0, light); g.addColorStop(0.55, dark); g.addColorStop(1, ha(o.edge || '#0a0b14', 0));
        c.fillStyle = g; c.beginPath(); c.arc(x + ox, y, R, 0, TAU); c.fill();
      }
    }
  }
  const SCENE = [
    /* 1 Karst Belt: a mined-out asteroid field under a banded giant */
    r => ({
      sky: c => {
        c.fillStyle = vgrad(c, [[0, '#04070a'], [0.55, '#0b1418'], [1, '#161d1f']]); c.fillRect(0, 0, W, H);
        nebula(c, r, ['#5a3a1c', '#1c3f44', '#3a2c1a'], 10, 100, 800, 420, 0.2);
        starfield(c, r, 300, H - 200);
        planet(c, r, 1480, 330, 280, { base: '#6a4a30', band: '#2c4a4c', band2: '#a07848', bands: 11, lit: '#ffd8a0', ring: '#c9a880', tilt: -0.34, atmo: '#c08850' });
        planet(c, r, 520, 210, 46, { base: '#5a6468', lit: '#e0f0f0', craters: 7 });
      },
      layers: [
        [0.05, H - 620, strip(620, (c, LH) => { scatter(r, 70, (x, a, b) => { const R = 5 + a * a * 44, y = 60 + b * (LH - 200); c.save(); c.translate(x, y); c.rotate(a * 6); const p = arcPts(0, 0, R, 0, TAU, 7); for (let i = 0; i < p.length; i++) p[i] *= 0.75 + hash(i, (x | 0)) * 0.4; poly(c, p); c.fillStyle = '#10191c'; c.fill(); c.clip(); c.fillStyle = 'rgba(200,170,120,0.2)'; c.fillRect(-R, -R, R * 2, R * 0.7); c.restore(); }); })],
        [0.14, H - 470, strip(470, (c, LH) => { const f = wave(r, [[2, 0.5], [5, 0.3], [11, 0.2]], true); ridge(c, LH, x => 250 + f(x) * 150, { top: '#132024', bot: '#0a1215', rim: '#5a8284', rimA: 0.45 }); scatter(r, 12, (x, a, b) => tower(c, x, LH - 250 - f(((x % LW) + LW) % LW) * 150 + 14, 50 + a * 70, 5, '#0c1518', '#ffb44a')); })],
        [0.32, H - 330, strip(330, (c, LH) => { const f = wave(r, [[3, 0.5], [7, 0.3], [13, 0.2]], true); ridge(c, LH, x => 150 + f(x) * 100, { top: '#0e1719', bot: '#070c0e', rim: '#a8844c', rimA: 0.4 }); scatter(r, 9, (x, a, b) => { const y = LH - 150 - f(((x % LW) + LW) % LW) * 100 + 12; if (a > 0.5) crane(c, x, y, 70 + b * 60, '#090f11', '#ffb44a', b > 0.5 ? 1 : -1); else { c.fillStyle = '#090f11'; c.fillRect(x - 40, y - 34, 80, 60); c.beginPath(); c.arc(x, y - 34, 40, Math.PI, 0); c.fill(); lamp(c, x - 26, y - 20, 1.6, '#ffb44a', 3.4); lamp(c, x + 20, y - 8, 1.2, '#ffb44a', 3); } }); })]
      ],
      fg: ['rock', '#05080a', '#3a3026'], weather: 'dust', wcol: '#c8b89a'
    }),
    /* 2 Stormveil: the cloud tops of a storm world */
    r => ({
      sky: c => {
        c.fillStyle = vgrad(c, [[0, '#05060c'], [0.4, '#10121f'], [0.75, '#252538'], [1, '#42384a']]); c.fillRect(0, 0, W, H);
        starfield(c, r, 120, 380);
        nebula(c, r, ['#3a3a6a', '#5a4a5c'], 7, 400, 900, 520, 0.16);
        planet(c, r, 330, 230, 92, { base: '#8a8ca0', lit: '#fffbe6', craters: 9, dark: 0.97, atmo: '#c8c8e8' });
        c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 5; i++) blob(c, 200 + r() * 1600, 560 + r() * 300, 260 + r() * 200, '#c8b8ff', 0.07); c.globalCompositeOperation = 'source-over';
      },
      layers: [
        [0.04, H - 760, strip(760, (c, LH) => { cloudBank(c, r, LH, 46, '#3c3d5a', '#191a2b', { r0: 110, r1: 220 }); })],
        [0.12, H - 480, strip(480, (c, LH) => { cloudBank(c, r, LH, 60, '#4a4860', '#141522', { r0: 70, r1: 150 }); })],
        [0.12, 0, strip(300, (c, LH) => { cloudBank(c, r, LH, 40, '#2c2d44', '#0e0f1a', { r0: 70, r1: 130, flip: true }); })],
        [0.3, H - 300, strip(300, (c, LH) => { cloudBank(c, r, LH, 56, '#5a566c', '#0c0d17', { r0: 50, r1: 110 }); })]
      ],
      fg: ['cloud', '#0a0b14', '#4a4860'], weather: 'rain', wcol: '#b8c4e8', storm: true
    }),
    /* 3 Ossuary Reach: the wreck of a fleet */
    r => ({
      sky: c => {
        c.fillStyle = vgrad(c, [[0, '#030706'], [0.6, '#0a1512'], [1, '#13201a']]); c.fillRect(0, 0, W, H);
        nebula(c, r, ['#1c4a38', '#4a2c1a', '#1c3a3a'], 9, 80, 800, 420, 0.18);
        starfield(c, r, 260, H - 160, '#c8ffd8');
        planet(c, r, 1380, 260, 150, { base: '#5a6a62', lit: '#e0ffe8', craters: 14, atmo: '#5a8a70' });
        c.fillStyle = '#0a1512'; c.beginPath(); c.moveTo(1440, 190); c.lineTo(1560, 150); c.lineTo(1540, 300); c.lineTo(1470, 270); c.closePath(); c.fill();
        for (let i = 0; i < 26; i++) { const a = -0.5 + r() * 0.9, d = 170 + r() * 150, q = 2 + r() * 9; c.fillStyle = 'rgba(120,150,134,' + (0.3 + r() * 0.4) + ')'; c.fillRect(1380 + Math.cos(a) * d, 260 + Math.sin(a) * d, q, q * 0.7); }
      },
      layers: [
        [0.05, H - 760, strip(760, (c, LH) => { scatter(r, 5, (x, a, b) => { const y = 150 + b * 380, L = 300 + a * 260, t = 26 + a * 30; c.save(); c.translate(x, y); c.rotate((a - 0.5) * 0.5); c.fillStyle = '#0c1815'; c.beginPath(); c.moveTo(-L / 2, 0); c.lineTo(-L * 0.3, -t); c.lineTo(L * 0.1, -t * 1.2); c.lineTo(L * 0.14, -t * 0.2); c.lineTo(L * 0.22, -t * 0.9); c.lineTo(L / 2, -t * 0.4); c.lineTo(L / 2, t * 0.6); c.lineTo(L * 0.1, t); c.lineTo(-L * 0.36, t * 0.8); c.closePath(); c.fill(); c.strokeStyle = 'rgba(90,140,116,0.4)'; c.lineWidth = 1.5; c.stroke(); c.strokeStyle = 'rgba(90,140,116,0.35)'; for (let k = 0; k < 6; k++) { c.beginPath(); c.moveTo(L * 0.1 + k * 6, -t * 1.1); c.lineTo(L * 0.1 + k * 6, t * 0.2); c.stroke(); } for (let k = 0; k < 5; k++) lamp(c, -L * 0.4 + hash(k, x | 0) * L * 0.8, (hash(x | 0, k) - 0.5) * t, 0.9, k % 2 ? '#ff9a5a' : '#7dffb0', 3); c.restore(); }); })],
        [0.15, H - 500, strip(500, (c, LH) => { const f = wave(r, [[2, 0.5], [5, 0.3], [9, 0.2]]); ridge(c, LH, x => 210 + f(x) * 120, { top: '#0f1b18', bot: '#070d0b', rim: '#5a8470', rimA: 0.5, step: 46, inner: (k, ys) => { k.strokeStyle = 'rgba(100,150,126,0.13)'; k.lineWidth = 2; for (let x = 0; x < LW; x += 40) { k.beginPath(); k.moveTo(x, 0); k.lineTo(x, LH); k.stroke(); } for (let y = 40; y < LH; y += 70) { k.beginPath(); k.moveTo(0, y); k.lineTo(LW, y); k.stroke(); } } }); scatter(r, 10, (x, a, b) => { const y = LH - 210 - f(((x % LW) + LW) % LW) * 120; c.strokeStyle = '#0a1310'; c.lineWidth = 6; c.beginPath(); c.moveTo(x, y + 30); c.lineTo(x + (a - 0.5) * 90, y - 60 - b * 90); c.stroke(); if (b > 0.5) lamp(c, x + (a - 0.5) * 90, y - 60 - b * 90, 1.4, '#ff9a5a', 3.4); }); })],
        [0.34, H - 300, strip(300, (c, LH) => { const f = wave(r, [[3, 0.6], [8, 0.4]]); ridge(c, LH, x => 120 + f(x) * 70, { top: '#0a1310', bot: '#050908', rim: '#8ab8a0', rimA: 0.35, step: 34 }); scatter(r, 14, (x, a, b) => { const y = LH - 120 - f(((x % LW) + LW) % LW) * 70; c.strokeStyle = '#060b09'; c.lineWidth = 5 + a * 6; c.beginPath(); c.moveTo(x, y + 40); c.lineTo(x + (b - 0.5) * 160, y - 30 - a * 110); c.stroke(); }); })]
      ],
      fg: ['girder', '#040807', '#2c3a34'], weather: 'debris', wcol: '#9ab8a8'
    }),
    /* 4 Glacier Vaults: caverns under the ice */
    r => ({
      sky: c => {
        c.fillStyle = vgrad(c, [[0, '#03060d'], [0.5, '#081428'], [1, '#0c2440']]); c.fillRect(0, 0, W, H);
        nebula(c, r, ['#1c4a7a', '#143a5a'], 8, 200, 900, 460, 0.2);
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 5; i++) { const x = 150 + i * 400 + r() * 160, w = 60 + r() * 120; const g = c.createLinearGradient(x, 0, x - 260, H); g.addColorStop(0, 'rgba(160,220,255,0.16)'); g.addColorStop(1, 'rgba(160,220,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + w, 0); c.lineTo(x + w * 2 - 300, H); c.lineTo(x - 300 - w, H); c.closePath(); c.fill(); }
        c.globalCompositeOperation = 'source-over';
        for (let i = 0; i < 140; i++) { c.fillStyle = 'rgba(190,235,255,' + (0.1 + r() * 0.35) + ')'; const s = 1 + r() * 1.6; c.fillRect(r() * W, r() * H, s, s); }
      },
      layers: [
        [0.06, 0, strip(H, (c, LH) => { scatter(r, 13, (x, a, b) => { const w = 50 + a * 150, g = c.createLinearGradient(x - w / 2, 0, x + w / 2, 0); g.addColorStop(0, '#234e70'); g.addColorStop(0.18, '#122c46'); g.addColorStop(1, '#0a1a2c'); c.fillStyle = g; c.beginPath(); c.moveTo(x - w * 0.8, 0); c.quadraticCurveTo(x - w * 0.3, LH * 0.5, x - w * 0.9, LH); c.lineTo(x + w * 0.9, LH); c.quadraticCurveTo(x + w * 0.3, LH * 0.5, x + w * 0.8, 0); c.closePath(); c.globalAlpha = 0.75; c.fill(); c.globalAlpha = 1; }); })],
        [0.16, H - 460, strip(460, (c, LH) => { const f = wave(r, [[3, 0.5], [7, 0.3], [15, 0.2]], true); const ys = ridge(c, LH, x => 190 + f(x) * 170, { top: '#17385a', bot: '#091828', rim: '#8fdcff', rimA: 0.6, inner: (k, q) => { for (let i = 0; i < 90; i++) { const x = r() * LW, y = q[Math.round(x / 6)]; k.fillStyle = 'rgba(160,220,255,' + (0.05 + r() * 0.1) + ')'; k.beginPath(); k.moveTo(x, y); k.lineTo(x + 30 + r() * 50, y + 60 + r() * 100); k.lineTo(x - 20 - r() * 30, y + 80 + r() * 120); k.closePath(); k.fill(); } } }); })],
        [0.16, 0, strip(360, (c, LH) => { const f = wave(r, [[4, 0.5], [9, 0.3], [17, 0.2]], true); ridge(c, LH, x => 130 + f(x) * 130, { top: '#081626', bot: '#153454', rim: '#8fdcff', rimA: 0.5, flip: true }); })],
        [0.34, H - 260, strip(260, (c, LH) => { const f = wave(r, [[4, 0.6], [11, 0.4]], true); ridge(c, LH, x => 90 + f(x) * 90, { top: '#0d2238', bot: '#060f1c', rim: '#c8f2ff', rimA: 0.5 }); })]
      ],
      fg: ['ice', '#050c16', '#4a8ab0'], weather: 'snow', wcol: '#e0f4ff'
    }),
    /* 5 Verdant Hollow: a hollow moon grown over */
    r => ({
      sky: c => {
        c.fillStyle = vgrad(c, [[0, '#020705'], [0.5, '#06140e'], [1, '#0c2216']]); c.fillRect(0, 0, W, H);
        nebula(c, r, ['#1c5a44', '#3a1c44', '#1c4a2c'], 10, 100, 950, 440, 0.2);
        for (let i = 0; i < 190; i++) { c.fillStyle = r() < 0.4 ? 'rgba(224,112,200,' + (0.15 + r() * 0.4) + ')' : 'rgba(160,230,140,' + (0.12 + r() * 0.35) + ')'; const s = 1 + r() * 1.8; c.fillRect(r() * W, r() * H, s, s); }
      },
      layers: [
        [0.05, 0, strip(H, (c, LH) => { scatter(r, 9, (x, a, b) => { const w = 30 + a * 60, top = 120 + b * 380; c.fillStyle = '#081a12'; c.beginPath(); c.moveTo(x - w * 0.5, top); c.quadraticCurveTo(x - w * 0.2, LH * 0.7, x - w, LH); c.lineTo(x + w, LH); c.quadraticCurveTo(x + w * 0.2, LH * 0.7, x + w * 0.5, top); c.closePath(); c.fill(); const cw = w * (3 + b * 2); const g = c.createLinearGradient(0, top - cw * 0.4, 0, top + 20); g.addColorStop(0, '#14382a'); g.addColorStop(1, '#081a12'); c.fillStyle = g; c.beginPath(); c.ellipse(x, top, cw, cw * 0.4, 0, Math.PI, 0); c.closePath(); c.fill(); c.strokeStyle = 'rgba(224,112,200,0.35)'; c.lineWidth = 1.5; for (let k = -4; k <= 4; k++) { c.beginPath(); c.moveTo(x + k * cw * 0.2, top + 2); c.lineTo(x + k * cw * 0.16, top + 14 + (4 - Math.abs(k)) * 3); c.stroke(); } }); })],
        [0.15, H - 440, strip(440, (c, LH) => { const f = wave(r, [[2, 0.5], [6, 0.3], [13, 0.2]]); ridge(c, LH, x => 150 + f(x) * 70, { top: '#0c2418', bot: '#05100a', rim: '#3a9a60', rimA: 0.45 }); scatter(r, 22, (x, a, b) => { const y = LH - 150 - f(((x % LW) + LW) % LW) * 70 + 10, h = 40 + a * 150, cw = 20 + b * 50; c.fillStyle = '#09190f'; c.fillRect(x - 3 - a * 4, y - h, 6 + a * 8, h + 30); c.beginPath(); c.ellipse(x, y - h, cw, cw * 0.5, 0, Math.PI, 0); c.closePath(); c.fill(); c.strokeStyle = 'rgba(90,200,120,0.4)'; c.lineWidth = 1.5; c.beginPath(); c.ellipse(x, y - h, cw, cw * 0.5, 0, Math.PI + 0.3, -0.9); c.stroke(); if (b > 0.4) for (let k = 0; k < 3; k++) lamp(c, x - cw * 0.6 + k * cw * 0.6, y - h + 5, 1.2, '#e070c8', 3.2); }); })],
        [0.15, 0, strip(340, (c, LH) => { const f = wave(r, [[3, 0.6], [8, 0.4]]); ridge(c, LH, x => 70 + f(x) * 50, { top: '#05100a', bot: '#0a1e14', rim: '#3a9a60', rimA: 0.35, flip: true }); scatter(r, 40, (x, a, b) => { const y = 70 + f(((x % LW) + LW) % LW) * 50 - 6, L = 40 + a * 220; c.strokeStyle = '#07160d'; c.lineWidth = 2 + b * 3; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + (b - 0.5) * 60, y + L * 0.6, x + (a - 0.5) * 30, y + L); c.stroke(); if (a > 0.6) lamp(c, x + (a - 0.5) * 30, y + L, 1.3, '#9be070', 3); }); })],
        [0.33, H - 230, strip(230, (c, LH) => { const f = wave(r, [[4, 0.6], [9, 0.4]]); ridge(c, LH, x => 70 + f(x) * 40, { top: '#07160d', bot: '#030906', rim: '#9be070', rimA: 0.3 }); scatter(r, 30, (x, a, b) => { const y = LH - 70 - f(((x % LW) + LW) % LW) * 40 + 8; c.strokeStyle = '#040c07'; c.lineWidth = 4; for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + k * 16, y - 50 - a * 50, x + k * 34, y - 30 - a * 70); c.stroke(); } if (b > 0.5) lamp(c, x, y - 60 - a * 50, 1.6, '#e070c8', 3.2); }); })]
      ],
      fg: ['frond', '#030806', '#2c5a34'], weather: 'spore', wcol: '#e070c8'
    }),
    /* 6 Corona Run: skimming a star */
    r => ({
      sky: c => {
        c.fillStyle = vgrad(c, [[0, '#040203'], [0.45, '#120604'], [0.8, '#3a1206'], [1, '#6a2408']]); c.fillRect(0, 0, W, H);
        starfield(c, r, 130, 420, '#ffd0a0');
        const cx = W * 0.5, cy = H + 2380, R = 2560;
        let g = c.createRadialGradient(cx, cy, R, cx, cy, R + 460); g.addColorStop(0, 'rgba(255,140,50,0.5)'); g.addColorStop(0.3, 'rgba(220,80,20,0.2)'); g.addColorStop(1, 'rgba(160,40,10,0)');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        g = c.createRadialGradient(cx, cy, R - 320, cx, cy, R); g.addColorStop(0, '#d8601a'); g.addColorStop(0.75, '#b8440f'); g.addColorStop(1, '#8a2a08');
        c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill();
        c.save(); c.clip();
        for (let i = 0; i < 260; i++) { const x = r() * W, y = H - 260 + r() * 280, q = 10 + r() * 34; c.fillStyle = r() < 0.5 ? 'rgba(255,190,90,0.16)' : 'rgba(70,14,4,0.3)'; c.beginPath(); c.ellipse(x, y, q * 1.6, q * 0.5, 0, 0, TAU); c.fill(); }
        c.restore();
        c.strokeStyle = 'rgba(255,200,120,0.5)'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.stroke();
        planet(c, r, 1500, 200, 30, { base: '#1c0c08', lit: '#ff9a4a', dark: 0.6 });
      },
      layers: [
        [0.05, H - 640, strip(640, (c, LH) => { c.lineCap = 'round'; scatter(r, 7, (x, a, b) => { const w = 120 + a * 240, h = 120 + b * 240; for (const q of [[26, 0.07], [12, 0.14], [4, 0.4]]) { c.strokeStyle = 'rgba(255,150,60,' + q[1] + ')'; c.lineWidth = q[0]; c.beginPath(); c.ellipse(x, LH - 150, w, h, 0, Math.PI, TAU); c.stroke(); } }); })],
        [0.16, H - 600, strip(600, (c, LH) => { scatter(r, 8, (x, a, b) => { const y = 80 + b * 300, s = 0.6 + a * 0.9; c.save(); c.translate(x, y); c.rotate((a - 0.5) * 0.7); c.scale(s, s); c.fillStyle = '#140907'; c.fillRect(-110, -8, 220, 16); for (const k of [-1, 1]) { c.fillRect(k * 70 - 40, -60, 80, 44); c.fillRect(k * 70 - 40, 16, 80, 44); } c.strokeStyle = 'rgba(255,150,70,0.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-110, 8); c.lineTo(110, 8); for (const k of [-1, 1]) { c.moveTo(k * 70 - 40, 60); c.lineTo(k * 70 + 40, 60); c.moveTo(k * 70 - 40, -16); c.lineTo(k * 70 + 40, -16); } c.stroke(); c.restore(); }); })],
        [0.36, H - 420, strip(420, (c, LH) => { scatter(r, 16, (x, a, b) => { const y = 60 + b * 260, R = 12 + a * 40; c.save(); c.translate(x, y); c.rotate(a * 6); c.fillStyle = '#0c0504'; c.fillRect(-R, -R * 0.5, R * 2, R); c.strokeStyle = 'rgba(255,160,80,0.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-R, R * 0.5); c.lineTo(R, R * 0.5); c.stroke(); c.restore(); }); })]
      ],
      fg: ['panel', '#080303', '#a8501c'], weather: 'ember', wcol: '#ffb060'
    }),
    /* 7 Anvil Yards: the shipyard */
    r => ({
      sky: c => {
        c.fillStyle = vgrad(c, [[0, '#05050b'], [0.6, '#0f0f1c'], [1, '#1b192a']]); c.fillRect(0, 0, W, H);
        nebula(c, r, ['#2c2c5a', '#4a1c2c'], 8, 100, 800, 420, 0.16);
        starfield(c, r, 240, H - 200);
        planet(c, r, 360, 360, 330, { base: '#1c2238', lit: '#a8c4ff', band: '#0e1220', bands: 6, dark: 0.99, atmo: '#5a7ac8' });
        c.lineCap = 'round';
        for (const q of [[7, 'rgba(20,20,36,1)'], [2, 'rgba(130,130,180,0.5)']]) { c.strokeStyle = q[1]; c.lineWidth = q[0]; c.beginPath(); c.ellipse(1300, 420, 520, 150, -0.2, 2.6, 6.0); c.stroke(); }
        for (let i = 0; i < 30; i++) { const a = 2.6 + i / 30 * 3.4; lamp(c, 1300 + Math.cos(a) * 520 * Math.cos(-0.2) - Math.sin(a) * 150 * Math.sin(-0.2), 420 + Math.cos(a) * 520 * Math.sin(-0.2) + Math.sin(a) * 150 * Math.cos(-0.2), 0.9, i % 5 ? '#ffe0a0' : '#ff6a5a', 3); }
      },
      layers: [
        [0.05, H - 700, strip(700, (c, LH) => { scatter(r, 4, (x, a, b) => { const y = 180 + b * 300, L = 380 + a * 200, t = 50 + a * 40; c.strokeStyle = '#11111f'; c.lineWidth = 10; c.beginPath(); c.moveTo(x - L / 2, y); c.lineTo(x + L / 2, y); c.stroke(); c.lineWidth = 3; for (let k = 0; k <= 12; k++) { const u = k / 12, px = x - L / 2 + u * L, hh = t * Math.sin(u * Math.PI) + 8; c.beginPath(); c.moveTo(px, y - hh); c.quadraticCurveTo(px + 10, y, px, y + hh); c.stroke(); } c.strokeStyle = 'rgba(100,100,150,0.35)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x - L / 2, y - 3); c.lineTo(x + L / 2, y - 3); c.stroke(); c.fillStyle = '#0c0c18'; c.fillRect(x - L / 2 - 20, y - t - 40, L + 40, 5); for (let k = 0; k < 14; k++) lamp(c, x - L / 2 + k / 13 * L, y - t - 38, 0.8, k % 4 ? '#ffe0a0' : '#ff6a5a', 3); }); })],
        [0.15, H - 520, strip(520, (c, LH) => { const f = wave(r, [[2, 0.6], [5, 0.4]]); ridge(c, LH, x => 170 + f(x) * 80, { top: '#121222', bot: '#080810', rim: '#6a6a9a', rimA: 0.5, step: 40 }); scatter(r, 9, (x, a, b) => crane(c, x, LH - 150 - f(((x % LW) + LW) % LW) * 80, 110 + a * 150, '#0b0b17', '#ff6a5a', b > 0.5 ? 1 : -1)); })],
        [0.15, 0, strip(260, (c, LH) => { const f = wave(r, [[3, 0.6], [7, 0.4]]); ridge(c, LH, x => 70 + f(x) * 40, { top: '#07070e', bot: '#101020', rim: '#6a6a9a', rimA: 0.4, flip: true, step: 30 }); scatter(r, 26, (x, a, b) => { const y = 60 + f(((x % LW) + LW) % LW) * 40; c.strokeStyle = '#0a0a15'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 40 + a * 120); c.stroke(); if (b > 0.5) lamp(c, x, y + 40 + a * 120, 1.5, '#ffc46a', 3.4); }); })],
        [0.34, H - 260, strip(260, (c, LH) => { const f = wave(r, [[3, 0.6], [8, 0.4]]); ridge(c, LH, x => 100 + f(x) * 50, { top: '#0c0c18', bot: '#05050b', rim: '#b8bcd8', rimA: 0.35, step: 26, inner: k => { k.strokeStyle = 'rgba(0,0,0,0.5)'; k.lineWidth = 6; for (let y = 60; y < LH; y += 46) { k.beginPath(); k.moveTo(0, y); k.lineTo(LW, y); k.stroke(); } } }); scatter(r, 18, (x, a, b) => { const y = LH - 100 - f(((x % LW) + LW) % LW) * 50; c.fillStyle = '#07070f'; c.fillRect(x - 2, y - 50 - a * 40, 4, 60 + a * 40); lamp(c, x, y - 50 - a * 40, 1.8, '#ffc46a', 3.6); }); })]
      ],
      fg: ['girder', '#040409', '#3a3a5a'], weather: 'spark', wcol: '#ffc46a'
    }),
    /* 8 The Crucible: inside the star-forge */
    r => ({
      sky: c => {
        c.fillStyle = vgrad(c, [[0, '#020106'], [0.5, '#080514'], [1, '#0e0920']]); c.fillRect(0, 0, W, H);
        starfield(c, r, 120, H, '#d8c0ff');
        const cx = W * 0.7, cy = H * 0.46;
        c.globalCompositeOperation = 'lighter';
        blob(c, cx, cy, 900, '#6a3ad0', 0.32); blob(c, cx, cy, 420, '#b98cff', 0.4); blob(c, cx, cy, 150, '#ffffff', 0.75);
        c.lineCap = 'round';
        for (let i = 0; i < 26; i++) { const a = r() * TAU, d0 = 180 + r() * 200, d1 = d0 + 300 + r() * 500, tw = (r() - 0.5) * 1.2; c.strokeStyle = 'rgba(190,150,255,' + (0.05 + r() * 0.12) + ')'; c.lineWidth = 1 + r() * 3; c.beginPath(); c.moveTo(cx + Math.cos(a) * d0, cy + Math.sin(a) * d0 * 0.7); c.quadraticCurveTo(cx + Math.cos(a + tw) * (d0 + d1) / 2, cy + Math.sin(a + tw) * (d0 + d1) / 2 * 0.7, cx + Math.cos(a + tw * 1.6) * d1, cy + Math.sin(a + tw * 1.6) * d1 * 0.7); c.stroke(); }
        c.globalCompositeOperation = 'source-over';
        for (let i = 0; i < 5; i++) { const rx = 250 + i * 150, ry = rx * (0.3 + i * 0.03); for (const q of [[9 - i, 'rgba(14,10,28,0.95)'], [1.6, 'rgba(200,170,255,' + (0.55 - i * 0.08) + ')']]) { c.strokeStyle = q[1]; c.lineWidth = q[0]; c.beginPath(); c.ellipse(cx, cy, rx, ry, -0.35 + i * 0.07, 0.4 + i, 0.4 + i + 4.6); c.stroke(); } }
      },
      layers: [
        [0.04, 0, strip(H, (c, LH) => { scatter(r, 5, (x, a, b) => { const R = 500 + a * 500; for (const q of [[46 + b * 30, '#0b0818'], [3, 'rgba(160,130,230,0.4)']]) { c.strokeStyle = q[1]; c.lineWidth = q[0]; c.beginPath(); c.arc(x, LH * 0.5 + (b - 0.5) * 300 + (q[0] < 5 ? 0 : 0), R, -0.5 - a * 0.5, 0.5 + b * 0.5); c.stroke(); } }); })],
        [0.14, H - 520, strip(520, (c, LH) => { const f = wave(r, [[2, 0.6], [5, 0.4]]); ridge(c, LH, x => 130 + f(x) * 60, { top: '#120e26', bot: '#07050f', rim: '#8a6ad0', rimA: 0.5, step: 44 }); scatter(r, 12, (x, a, b) => { const y = LH - 110 - f(((x % LW) + LW) % LW) * 60, h = 120 + a * 220, w = 22 + b * 26; c.fillStyle = '#0d0a1e'; c.beginPath(); c.moveTo(x - w, y + 30); c.lineTo(x - w * 0.5, y - h); c.lineTo(x + w * 0.5, y - h); c.lineTo(x + w, y + 30); c.closePath(); c.fill(); c.strokeStyle = 'rgba(185,140,255,0.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y + 30); c.lineTo(x, y - h + 8); c.stroke(); lamp(c, x, y - h, 2, '#b98cff', 3.6); }); })],
        [0.14, 0, strip(300, (c, LH) => { const f = wave(r, [[3, 0.6], [7, 0.4]]); ridge(c, LH, x => 80 + f(x) * 50, { top: '#06040e', bot: '#120e26', rim: '#8a6ad0', rimA: 0.45, flip: true, step: 36 }); scatter(r, 12, (x, a, b) => { const y = 70 + f(((x % LW) + LW) % LW) * 50, h = 60 + a * 150; c.fillStyle = '#0b0819'; c.beginPath(); c.moveTo(x - 18, y - 20); c.lineTo(x - 8, y + h); c.lineTo(x + 8, y + h); c.lineTo(x + 18, y - 20); c.closePath(); c.fill(); lamp(c, x, y + h, 1.8, '#b98cff', 3.6); }); })],
        [0.32, H - 250, strip(250, (c, LH) => { const f = wave(r, [[3, 0.6], [8, 0.4]]); ridge(c, LH, x => 90 + f(x) * 50, { top: '#0b0819', bot: '#04030a', rim: '#c8a8ff', rimA: 0.35, step: 30, inner: k => { k.strokeStyle = 'rgba(185,140,255,0.22)'; k.lineWidth = 2; for (let x = 0; x < LW; x += 120) { k.beginPath(); k.moveTo(x, 0); k.lineTo(x, LH); k.stroke(); } for (let y = 50; y < LH; y += 60) { k.beginPath(); k.moveTo(0, y); k.lineTo(LW, y); k.stroke(); } } }); })]
      ],
      fg: ['pylon', '#030208', '#5a3aa0'], weather: 'ash', wcol: '#c8a8ff'
    })
  ];
  /* things that pass in front of the action, close to the camera: three variants per sector, drawn as dark shapes with one lit edge */
  function fgSprites(kind, dark, lit, r) {
    const out = [];
    for (let v = 0; v < 3; v++) out.push(gfx.layer(420, 240, c => {
      c.fillStyle = dark; c.strokeStyle = ha(lit, 0.55); c.lineWidth = 2.5; c.lineJoin = 'round';
      if (kind === 'rock' || kind === 'ice') {
        const n = kind === 'ice' ? 5 : 9, p = [0, 240];
        for (let i = 0; i <= n; i++) p.push(i / n * 420, 240 - (i === 0 || i === n ? 0 : kind === 'ice' ? (i % 2 ? 60 + r() * 170 : 10 + r() * 30) : 40 + r() * 150 * Math.sin(i / n * Math.PI)));
        p.push(420, 240); poly(c, p); c.fill(); c.stroke();
      } else if (kind === 'cloud') {
        for (let i = 0; i < 9; i++) { const x = 60 + r() * 300, R = 50 + r() * 60, g = c.createRadialGradient(x - R * 0.3, 200 - R * 0.3, 4, x, 200, R); g.addColorStop(0, ha(lit, 0.5)); g.addColorStop(0.5, ha(dark, 0.8)); g.addColorStop(1, ha(dark, 0)); c.fillStyle = g; c.beginPath(); c.arc(x, 200, R, 0, TAU); c.fill(); }
      } else if (kind === 'girder' || kind === 'pylon') {
        const x = 120 + r() * 100, w = kind === 'pylon' ? 60 : 34, lean = (r() - 0.5) * 120;
        poly(c, [x, 240, x + lean, 0, x + lean + w, 0, x + w, 240]); c.fill(); c.stroke();
        c.lineWidth = 6; c.strokeStyle = dark; for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(x + lean * (1 - k / 4), k * 60); c.lineTo(x + w + lean * (1 - (k + 1) / 4), k * 60 + 60); c.stroke(); }
        if (kind === 'pylon') lamp(c, x + lean + w / 2, 12, 4, '#b98cff', 3); else { c.fillStyle = dark; c.fillRect(x - 120, 150 + r() * 40, 300, 16); }
      } else if (kind === 'frond') {
        c.lineCap = 'round';
        for (let i = 0; i < 7; i++) { const x = 60 + i * 50, h = 80 + r() * 150, b = (r() - 0.5) * 120; c.strokeStyle = dark; c.lineWidth = 16 - i % 3 * 4; c.beginPath(); c.moveTo(x, 240); c.quadraticCurveTo(x + b * 0.2, 240 - h * 0.7, x + b, 240 - h); c.stroke(); c.strokeStyle = ha(lit, 0.5); c.lineWidth = 2; c.beginPath(); c.moveTo(x - 6, 236); c.quadraticCurveTo(x + b * 0.2 - 6, 240 - h * 0.7, x + b, 240 - h); c.stroke(); }
      } else {
        c.save(); c.translate(210, 150); c.rotate((r() - 0.5) * 0.8); c.fillRect(-180, -50, 360, 100); c.strokeRect(-180, -50, 360, 100);
        c.strokeStyle = ha(lit, 0.25); for (let k = -3; k <= 3; k++) { c.beginPath(); c.moveTo(k * 50, -50); c.lineTo(k * 50, 50); c.stroke(); } c.restore();
      }
    }));
    return out;
  }

  /* ---------- terrain: the floor and ceiling are painted in chunks as they scroll into view ---------- */
  const CW = 480;
  const TEX = {
    rock(c, x0, ys, T) {
      for (let k = 1; k <= 5; k++) {
        const d = k * 30 + k * k * 4;
        for (const q of [[0, 'rgba(0,0,0,0.3)', 3], [3, 'rgba(255,230,190,0.06)', 1.5]]) { c.beginPath(); for (let i = 0; i < ys.length; i++) { const wx = x0 + (i - 1) * 8, y = ys[i] * 0.8 + d + Math.sin(wx * 0.006 + k * 1.7) * 9 + q[0] + (H - 300) * 0.2; if (i) c.lineTo((i - 1) * 8, y); else c.moveTo(-8, y); } c.strokeStyle = q[1]; c.lineWidth = q[2]; c.stroke(); }
      }
      for (let cell = Math.floor((x0 - 60) / 40); cell * 40 < x0 + CW + 60; cell++) for (let j = 0; j < 3; j++) {
        const h1 = hash(cell, j * 7 + 1), h2 = hash(cell, j * 7 + 2), h3 = hash(cell, j * 7 + 3), x = cell * 40 + h1 * 40 - x0, y = ys[clamp(Math.round(x / 8) + 1, 0, ys.length - 1)] + 10 + h2 * h2 * 260, q = 5 + h3 * 20;
        c.fillStyle = h3 > 0.5 ? 'rgba(0,0,0,0.2)' : 'rgba(255,230,190,0.05)'; c.beginPath(); c.ellipse(x, y, q * 1.5, q * 0.7, h1 * 3, 0, TAU); c.fill();
        if (h2 < 0.25) { c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x + q, y + q * 0.8); c.lineTo(x + q * 0.4, y + q * 2); c.stroke(); }
      }
    },
    ice(c, x0, ys, T) {
      for (let cell = Math.floor((x0 - 140) / 56); cell * 56 < x0 + CW + 140; cell++) {
        const h1 = hash(cell, 11), h2 = hash(cell, 12), h3 = hash(cell, 13), x = cell * 56 + h1 * 56 - x0, y = ys[clamp(Math.round(x / 8) + 1, 0, ys.length - 1)];
        c.fillStyle = 'rgba(200,240,255,' + (0.05 + h2 * 0.12) + ')'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 30 + h2 * 70, y + 50 + h3 * 130); c.lineTo(x - 20 - h3 * 60, y + 80 + h1 * 150); c.closePath(); c.fill();
        c.fillStyle = 'rgba(4,16,36,' + (0.1 + h3 * 0.16) + ')'; c.beginPath(); c.moveTo(x + 28, y + 10); c.lineTo(x + 70 + h1 * 40, y + 120 + h2 * 100); c.lineTo(x + 10, y + 170 + h3 * 80); c.closePath(); c.fill();
        if (h3 > 0.6) { c.strokeStyle = 'rgba(220,245,255,0.2)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(x, y + 4); c.lineTo(x + (h1 - 0.5) * 40, y + 90); c.lineTo(x + (h2 - 0.5) * 70, y + 200); c.stroke(); }
      }
      c.beginPath(); for (let i = 0; i < ys.length; i++) { if (i) c.lineTo((i - 1) * 8, ys[i] + 12); else c.moveTo(-8, ys[i] + 12); } c.strokeStyle = ha(T.rim, 0.2); c.lineWidth = 22; c.stroke();
    },
    hull(c, x0, ys, T) {
      for (let cx = Math.floor(x0 / 120) * 120; cx < x0 + CW; cx += 120) for (let cy = 0; cy < H; cy += 60) {
        const h = hash(cx / 120, cy / 60 + 99), x = cx - x0;
        if (h > 0.7) { c.fillStyle = 'rgba(255,255,255,0.045)'; c.fillRect(x, cy, 120, 60); } else if (h < 0.24) { c.fillStyle = 'rgba(0,0,0,0.2)'; c.fillRect(x, cy, 120, 60); }
        if (h > 0.93) { c.fillStyle = '#0a0f0e'; c.fillRect(x + 30, cy + 20, 44, 18); c.fillStyle = h > 0.965 ? 'rgba(255,154,90,0.7)' : 'rgba(125,255,176,0.45)'; c.fillRect(x + 34, cy + 24, 14, 10); }
        if (h > 0.4 && h < 0.5) { c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x + 12, cy + 12, 96, 36); c.strokeStyle = 'rgba(160,200,180,0.22)'; c.lineWidth = 3; for (let k = 0; k < 6; k++) { c.beginPath(); c.moveTo(x + 20 + k * 16, cy + 12); c.lineTo(x + 20 + k * 16, cy + 48); c.stroke(); } }
        c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 2; c.strokeRect(x, cy, 120, 60);
        c.strokeStyle = 'rgba(255,255,255,0.07)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 2, cy + 59); c.lineTo(x + 2, cy + 2); c.lineTo(x + 119, cy + 2); c.stroke();
        c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(x + 6, cy + 6, 3, 3); c.fillRect(x + 110, cy + 6, 3, 3); c.fillRect(x + 6, cy + 50, 3, 3); c.fillRect(x + 110, cy + 50, 3, 3);
      }
    },
    bio(c, x0, ys, T) {
      for (let cell = Math.floor((x0 - 80) / 36); cell * 36 < x0 + CW + 80; cell++) for (let j = 0; j < 3; j++) {
        const h1 = hash(cell, j * 5 + 21), h2 = hash(cell, j * 5 + 22), h3 = hash(cell, j * 5 + 23), x = cell * 36 + h1 * 36 - x0, y = ys[clamp(Math.round(x / 8) + 1, 0, ys.length - 1)] + 8 + h2 * h2 * 240, q = 8 + h3 * 26;
        c.fillStyle = h3 > 0.45 ? 'rgba(0,0,0,0.22)' : 'rgba(170,230,120,0.07)'; c.beginPath(); c.ellipse(x, y, q, q * 0.8, 0, 0, TAU); c.fill();
        if (h2 > 0.82) lamp(c, x, y, 2, '#e070c8', 3.4);
      }
      c.lineCap = 'round';
      for (let cell = Math.floor((x0 - 200) / 150); cell * 150 < x0 + CW + 200; cell++) {
        const h1 = hash(cell, 31), h2 = hash(cell, 32), x = cell * 150 + h1 * 150 - x0, y = ys[clamp(Math.round(x / 8) + 1, 0, ys.length - 1)];
        c.strokeStyle = 'rgba(224,112,200,0.3)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y + 6); c.bezierCurveTo(x + 40, y + 60, x - 50 + h2 * 100, y + 120, x + (h1 - 0.5) * 160, y + 220); c.stroke();
      }
      c.beginPath(); for (let i = 0; i < ys.length; i++) { if (i) c.lineTo((i - 1) * 8, ys[i] + 9); else c.moveTo(-8, ys[i] + 9); } c.strokeStyle = ha(T.rim, 0.22); c.lineWidth = 16; c.stroke();
    },
    yard(c, x0, ys, T) {
      c.beginPath(); for (let i = 0; i < ys.length; i++) { if (i) c.lineTo((i - 1) * 8, ys[i] + 13); else c.moveTo(-8, ys[i] + 13); } c.strokeStyle = 'rgba(190,196,230,0.16)'; c.lineWidth = 26; c.lineJoin = 'miter'; c.stroke();
      for (let cx = Math.floor(x0 / 96) * 96; cx < x0 + CW; cx += 96) {
        const x = cx - x0, y = ys[clamp(Math.round((x + 48) / 8) + 1, 0, ys.length - 1)] + 28, h = hash(cx / 96, 41);
        for (const q of [[7, 'rgba(0,0,0,0.55)'], [2, 'rgba(190,196,230,0.2)']]) { c.strokeStyle = q[1]; c.lineWidth = q[0]; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 96, y + 96); c.moveTo(x + 96, y); c.lineTo(x, y + 96); c.moveTo(x, y); c.lineTo(x, y + 400); c.moveTo(x, y + 96); c.lineTo(x + 96, y + 96); c.stroke(); }
        if (h > 0.62) hazard(c, x + 14, y - 24, 68, 12, '#c8962e');
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x, y + 130, 96, 14); c.fillStyle = 'rgba(190,196,230,0.12)'; c.fillRect(x, y + 130, 96, 2);
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x, y + 190, 96, 22); c.fillStyle = 'rgba(190,196,230,0.1)'; c.fillRect(x, y + 190, 96, 2);
        if (h < 0.3) { c.fillStyle = '#07070c'; c.fillRect(x + 30, y + 150, 30, 14); c.fillStyle = 'rgba(255,196,106,0.75)'; c.fillRect(x + 33, y + 153, 9, 8); }
      }
    },
    forge(c, x0, ys, T) {
      for (let cx = Math.floor(x0 / 110) * 110; cx < x0 + CW; cx += 110) for (let cy = 0; cy < H; cy += 70) {
        const h = hash(cx / 110, cy / 70 + 55), x = cx - x0 + ((cy / 70) & 1) * 55 - 55;
        if (h > 0.66) { c.fillStyle = 'rgba(200,170,255,0.05)'; c.fillRect(x, cy, 110, 70); } else if (h < 0.25) { c.fillStyle = 'rgba(0,0,0,0.26)'; c.fillRect(x, cy, 110, 70); }
        c.strokeStyle = 'rgba(185,140,255,0.1)'; c.lineWidth = 8; c.strokeRect(x, cy, 110, 70);
        c.strokeStyle = h > 0.5 ? 'rgba(200,160,255,0.55)' : 'rgba(120,90,190,0.35)'; c.lineWidth = 1.6; c.strokeRect(x, cy, 110, 70);
        if (h > 0.9) lamp(c, x + 55, cy + 35, 3, '#b98cff', 3.6);
      }
      c.beginPath(); for (let i = 0; i < ys.length; i++) { if (i) c.lineTo((i - 1) * 8, ys[i] + 10); else c.moveTo(-8, ys[i] + 10); } c.strokeStyle = ha(T.rim, 0.2); c.lineWidth = 18; c.stroke();
    },
    sun(c, x0, ys, T) {
      for (let cell = Math.floor((x0 - 80) / 30); cell * 30 < x0 + CW + 80; cell++) for (let j = 0; j < 4; j++) {
        const h1 = hash(cell, j * 3 + 61), h2 = hash(cell, j * 3 + 62), h3 = hash(cell, j * 3 + 63), x = cell * 30 + h1 * 30 - x0, y = ys[clamp(Math.round(x / 8) + 1, 0, ys.length - 1)] + 14 + h2 * 150, q = 8 + h3 * 22;
        c.fillStyle = h3 > 0.5 ? 'rgba(255,214,130,0.22)' : 'rgba(90,20,6,0.3)'; c.beginPath(); c.ellipse(x, y, q * 1.7, q * 0.6, 0, 0, TAU); c.fill();
      }
      c.beginPath(); for (let i = 0; i < ys.length; i++) { if (i) c.lineTo((i - 1) * 8, ys[i] + 12); else c.moveTo(-8, ys[i] + 12); } c.strokeStyle = 'rgba(255,220,150,0.3)'; c.lineWidth = 30; c.stroke();
    }
  };
  /* small fixtures that stand on (or hang from) the surface: lamps, masts, crystals, fungus */
  function decor(c, kind, x, y, h1, h2, T) {
    if (kind === 'rock') {
      if (h1 > 0.6) { c.fillStyle = '#14110f'; c.fillRect(x - 2, y - 44, 4, 48); c.fillRect(x - 9, y - 46, 18, 4); lamp(c, x, y - 40, 2.6, T.lamp, 4.2); }
      else if (h1 < 0.22) { c.strokeStyle = '#14110f'; c.lineWidth = 3; c.beginPath(); c.moveTo(x - 22, y + 4); c.lineTo(x, y - 54 - h2 * 30); c.lineTo(x + 22, y + 4); c.moveTo(x - 12, y - 22); c.lineTo(x + 12, y - 22); c.stroke(); lamp(c, x, y - 54 - h2 * 30, 1.6, '#ff6a4a', 3.6); }
      else if (h1 < 0.4) { c.fillStyle = '#1a1613'; c.fillRect(x - 30, y - 10, 60, 14); c.fillStyle = 'rgba(255,220,170,0.25)'; c.fillRect(x - 30, y - 10, 60, 2); }
    } else if (kind === 'ice') {
      if (h1 > 0.35) for (let k = 0; k < 3; k++) { const q = 16 + hash(k, (h1 * 1e4) | 0) * 34, a = (k - 1) * 0.42 + (h2 - 0.5) * 0.3; c.save(); c.translate(x + (k - 1) * 9, y + 3); c.rotate(a); c.fillStyle = 'rgba(150,215,245,0.85)'; c.beginPath(); c.moveTo(-6, 0); c.lineTo(0, -q); c.lineTo(6, 0); c.closePath(); c.fill(); c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); c.moveTo(-6, 0); c.lineTo(0, -q); c.lineTo(-1.5, 0); c.closePath(); c.fill(); c.restore(); }
    } else if (kind === 'hull') {
      if (h1 > 0.62) { c.strokeStyle = '#0c1211'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y + 4); c.lineTo(x + (h2 - 0.5) * 30, y - 40 - h2 * 44); c.stroke(); lamp(c, x + (h2 - 0.5) * 30, y - 40 - h2 * 44, 1.6, h2 > 0.5 ? '#ff9a5a' : '#7dffb0', 3.6); }
      else if (h1 < 0.3) { c.strokeStyle = '#141c1a'; c.lineWidth = 5; c.beginPath(); c.moveTo(x - 20, y + 4); c.lineTo(x - 6, y - 26 - h2 * 20); c.moveTo(x + 4, y + 4); c.lineTo(x + 22, y - 18 - h2 * 26); c.stroke(); }
    } else if (kind === 'bio') {
      if (h1 > 0.45) { const hgt = 18 + h2 * 40, cw = 12 + h1 * 18; c.fillStyle = '#132a18'; c.fillRect(x - 2.5, y - hgt, 5, hgt + 4); c.fillStyle = '#4a2a4a'; c.beginPath(); c.ellipse(x, y - hgt, cw, cw * 0.55, 0, Math.PI, 0); c.closePath(); c.fill(); c.strokeStyle = 'rgba(240,150,220,0.7)'; c.lineWidth = 1.6; c.beginPath(); c.ellipse(x, y - hgt, cw, cw * 0.55, 0, Math.PI + 0.25, -0.8); c.stroke(); lamp(c, x, y - hgt + 4, 1.8, '#e070c8', 4); }
      else { c.strokeStyle = '#1c3a20'; c.lineWidth = 3; c.lineCap = 'round'; for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(x, y + 2); c.quadraticCurveTo(x + k * 10, y - 22, x + k * 24, y - 16 - h2 * 22); c.stroke(); } }
    } else if (kind === 'yard') {
      if (h1 > 0.55) { c.fillStyle = '#0c0c14'; c.fillRect(x - 2, y - 52, 4, 56); c.fillRect(x - 2, y - 54, 22, 4); lamp(c, x + 18, y - 49, 2.8, T.lamp, 4.4); }
      else if (h1 < 0.3) { c.strokeStyle = '#0c0c14'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x - 44, y - 16); c.lineTo(x + 44, y - 16); for (let k = -2; k <= 2; k++) { c.moveTo(x + k * 22, y - 16); c.lineTo(x + k * 22, y + 2); } c.stroke(); }
      else if (h1 < 0.4) { c.fillStyle = '#0c0c14'; c.fillRect(x - 3, y - 30, 6, 34); lamp(c, x, y - 32, 2.2, '#ff5a4a', 4); }
    } else if (kind === 'forge') {
      if (h1 > 0.5) { const hgt = 26 + h2 * 34; c.fillStyle = '#100c20'; c.beginPath(); c.moveTo(x - 14, y + 4); c.lineTo(x - 7, y - hgt); c.lineTo(x + 7, y - hgt); c.lineTo(x + 14, y + 4); c.closePath(); c.fill(); c.strokeStyle = 'rgba(200,160,255,0.6)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x, y + 2); c.lineTo(x, y - hgt + 6); c.stroke(); lamp(c, x, y - hgt, 2.6, '#b98cff', 4.2); }
    }
  }
  function paintTerrain(c, x0, T, floorAt, ceilAt, seed) {
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, CW, H);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    for (let side = 0; side < 2; side++) {
      const ys = []; let any = false, ymin = 1e9;
      for (let i = -1; i <= CW / 8 + 1; i++) { let y = side ? H - ceilAt(x0 + i * 8) : floorAt(x0 + i * 8); ys.push(y); if (y < H + 4) any = true; if (y < ymin) ymin = y; }
      if (!any) continue;
      c.save();
      if (side) { c.translate(0, H); c.scale(1, -1); }
      const trace = dy => { c.moveTo(-8, ys[0] + dy); for (let i = 1; i < ys.length; i++) c.lineTo((i - 1) * 8, ys[i] + dy); };
      c.beginPath(); trace(0); c.lineTo(CW + 8, H + 10); c.lineTo(-8, H + 10); c.closePath();
      const gr = c.createLinearGradient(0, ymin, 0, ymin + 320); gr.addColorStop(0, T.top); gr.addColorStop(0.3, T.mid); gr.addColorStop(1, T.deep);
      c.fillStyle = gr; c.fill();
      c.save(); c.clip(); TEX[T.kind](c, x0, ys, T); c.restore();
      c.lineJoin = 'round'; c.lineCap = 'butt';
      c.beginPath(); trace(-1.5); c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 4; c.stroke();
      c.beginPath(); trace(1.2); c.strokeStyle = ha(T.rim, T.rimA || 0.8); c.lineWidth = 2.6; c.stroke();
      for (let cell = Math.floor(x0 / 150); cell * 150 < x0 + CW + 60; cell++) {
        const h1 = hash(cell, seed + side * 7), h2 = hash(cell, seed + 3 + side * 7), x = cell * 150 + 30 + h2 * 90 - x0;
        if (x < -60 || x > CW + 60) continue;
        const y = ys[clamp(Math.round(x / 8) + 1, 0, ys.length - 1)];
        if (y < H - 6) decor(c, T.kind, x, y, h1, h2, T);
      }
      c.restore();
    }
  }

  /* ---------- the campaign: eight sectors. Each script lays out terrain, waves, hazards, checkpoints, a set piece and the warden ---------- */
  const ALL = ['line', 'swarm', 'weave', 'dive', 'gnats', 'flank', 'snipers', 'aegis', 'splitters', 'spinner', 'mines', 'lobbers', 'turrets', 'gate'];
  const SECTORS = [
    { name: 'KARST BELT', sub: 'Asteroid mine', accent: '#e8a23a', speed: 260, rocks: 'rock', pod: 'yard', boss: 'quarry',
      T: { kind: 'rock', top: '#51473a', mid: '#2c2620', deep: '#100e0c', rim: '#dcb47c', rimA: 0.85, lamp: '#ffb44a', rough: 44 },
      script(b) {
        b.t(90, 0); b.gap(900);
        b.w('line', { y: 0.3 }); b.gap(800); b.w('line', { y: 0.7 }); b.gap(800); b.w('vee'); b.gap(700);
        b.w('carrier'); b.gap(500); b.w('rocks', { n: 3 }); b.gap(900);
        b.t(190, 0); b.w('turrets', { side: 'f', n: 2 }); b.gap(800); b.w('weave'); b.gap(900); b.w('column'); b.gap(800);
        b.cp(); b.t(150, 150); b.gap(500);
        b.w('turrets', { side: 'c', n: 2 }); b.gap(600); b.w('line', { y: 0.5 }); b.gap(700); b.w('rocks', { n: 3 }); b.gap(700); b.w('turrets', { side: 'both', n: 3 }); b.gap(800);
        b.t(100, 0); b.gap(600); b.w('carrier'); b.gap(300);
        b.mid('hauler'); b.gap(700);
        b.cp(); b.run(['line', 'vee', 'weave', 'rocks', 'column'], 5, 750);
        b.t(210, 190); b.w('turrets', { side: 'both', n: 4 }); b.gap(800); b.w('weave'); b.gap(700); b.w('swarm'); b.gap(800);
        b.t(110, 0); b.w('carrier'); b.gap(700); b.cp(); b.boss('quarry');
      } },
    { name: 'STORMVEIL', sub: 'Storm world skies', accent: '#f0e0a0', speed: 270, rocks: 'rock', pod: 'yard', boss: 'thunder',
      T: { kind: 'none', rough: 0 },
      script(b) {
        b.t(0, 0); b.gap(800);
        b.w('line', { y: 0.25, loop: 1 }); b.gap(700); b.w('gnats', { n: 8 }); b.gap(700); b.w('line', { y: 0.75, loop: -1 }); b.gap(600); b.w('carrier'); b.gap(500);
        b.w('storm', { dur: 7 }); b.gap(900); b.w('weave'); b.gap(800); b.w('dive'); b.gap(800); b.w('gust', { dir: 1 }); b.w('swarm'); b.gap(900);
        b.cp(); b.w('snipers', { n: 1 }); b.gap(700); b.w('flank', { n: 2 }); b.gap(800); b.w('storm', { dur: 8 }); b.w('gnats', { n: 10 }); b.gap(900); b.w('dive'); b.gap(600); b.w('carrier'); b.gap(400);
        b.mid('vane1'); b.gap(600);
        b.cp(); b.w('gust', { dir: -1 }); b.run(['line', 'gnats', 'weave', 'flank', 'dive', 'swarm'], 4, 760);
        b.w('storm', { dur: 9 }); b.w('snipers', { n: 2 }); b.gap(900); b.w('bruiser'); b.gap(900); b.w('swarm'); b.gap(700); b.w('carrier'); b.gap(700); b.cp(); b.boss('thunder');
      } },
    { name: 'OSSUARY REACH', sub: 'Fleet graveyard', accent: '#8fd0a8', speed: 250, rocks: 'hull', pod: 'yard', boss: 'widow',
      T: { kind: 'hull', top: '#46544e', mid: '#27312e', deep: '#0c1110', rim: '#a8c8b4', rimA: 0.75, lamp: '#ff9a5a', rough: 60, step: [120, 30] },
      script(b) {
        b.t(120, 0); b.gap(800); b.w('rocks', { n: 3 }); b.gap(700); b.w('line', { y: 0.4 }); b.gap(600); b.w('mines', { n: 3 }); b.gap(800);
        b.t(170, 170); b.w('turrets', { side: 'f', n: 2 }); b.gap(700); b.w('carrier'); b.gap(500); b.w('dive'); b.gap(700); b.w('mines', { n: 4 }); b.gap(800); b.w('turrets', { side: 'c', n: 2 }); b.gap(600); b.w('splitters', { n: 1 }); b.gap(800);
        b.cp(); b.t(90, 230); b.w('aegis', { n: 1 }); b.gap(900); b.w('rocks', { n: 4 }); b.gap(700); b.w('weave'); b.gap(700); b.t(230, 90); b.w('turrets', { side: 'f', n: 3 }); b.gap(800); b.w('mines', { n: 4 }); b.gap(600); b.w('carrier'); b.gap(400);
        b.mid('claw'); b.gap(600);
        b.cp(); b.t(180, 180); b.run(['mines', 'rocks', 'dive', 'splitters', 'line', 'aegis', 'weave'], 5, 760);
        b.w('turrets', { side: 'both', n: 4 }); b.gap(800); b.w('bruiser'); b.gap(900); b.t(130, 110); b.w('carrier'); b.gap(700); b.cp(); b.boss('widow');
      } },
    { name: 'GLACIER VAULTS', sub: 'Ice caverns', accent: '#8fe4ff', speed: 240, rocks: 'ice', pod: 'ice', boss: 'rime',
      T: { kind: 'ice', top: '#4a8cb6', mid: '#1f4a70', deep: '#0a1c30', rim: '#d0f4ff', rimA: 0.9, lamp: '#8fe4ff', rough: 54 },
      script(b) {
        b.t(150, 150); b.gap(800); b.w('weave'); b.gap(700); b.w('icicles', { n: 4 }); b.gap(800); b.w('pods', { side: 'f', n: 2 }); b.gap(600); b.w('gnats', { n: 8 }); b.gap(700); b.w('carrier'); b.gap(500);
        b.t(210, 120); b.w('lobbers', { n: 2 }); b.gap(800); b.w('icicles', { n: 5 }); b.gap(700); b.w('turrets', { side: 'c', n: 2 }); b.gap(700); b.w('rocks', { n: 3 }); b.gap(800);
        b.cp(); b.t(120, 230); b.w('snipers', { n: 1 }); b.gap(700); b.w('pods', { side: 'both', n: 3 }); b.gap(700); b.w('icicles', { n: 5 }); b.gap(600); b.w('dive'); b.gap(700); b.t(190, 190); b.w('lobbers', { n: 2 }); b.gap(600); b.w('carrier'); b.gap(400);
        b.mid('borer'); b.gap(600);
        b.cp(); b.run(['icicles', 'weave', 'gnats', 'lobbers', 'rocks', 'pods', 'snipers', 'splitters'], 5, 740);
        b.t(230, 200); b.w('icicles', { n: 6 }); b.w('turrets', { side: 'both', n: 4 }); b.gap(900); b.w('aegis', { n: 2 }); b.gap(900); b.t(140, 130); b.w('carrier'); b.gap(700); b.cp(); b.boss('rime');
      } },
    { name: 'VERDANT HOLLOW', sub: 'Overgrown moon', accent: '#9be070', speed: 240, rocks: 'bio', pod: 'bio', boss: 'bloom',
      T: { kind: 'bio', top: '#3f6238', mid: '#1d3322', deep: '#09130d', rim: '#b4e884', rimA: 0.8, lamp: '#e070c8', rough: 56 },
      script(b) {
        b.t(130, 110); b.gap(800); b.w('gnats', { n: 10 }); b.gap(700); b.w('pods', { side: 'f', n: 2 }); b.gap(700); b.w('tendrils', { n: 2 }); b.gap(800); b.w('weave'); b.gap(600); b.w('carrier'); b.gap(500);
        b.t(180, 170); b.w('spinner'); b.gap(900); b.w('pods', { side: 'both', n: 3 }); b.gap(700); b.w('splitters', { n: 2 }); b.gap(800); b.w('tendrils', { n: 3 }); b.gap(800);
        b.cp(); b.t(110, 240); b.w('lobbers', { n: 2 }); b.gap(700); b.w('gnats', { n: 12 }); b.gap(600); b.w('spinner'); b.gap(800); b.t(240, 110); b.w('tendrils', { n: 3 }); b.gap(700); b.w('dive'); b.gap(600); b.w('carrier'); b.gap(400);
        b.mid('brood'); b.gap(600);
        b.cp(); b.t(170, 170); b.run(['gnats', 'pods', 'tendrils', 'splitters', 'spinner', 'weave', 'lobbers', 'dive'], 6, 730);
        b.w('bruiser'); b.gap(900); b.t(130, 120); b.w('carrier'); b.gap(700); b.cp(); b.boss('bloom');
      } },
    { name: 'CORONA RUN', sub: 'Sun-skimming pass', accent: '#ff9a4a', speed: 320, rocks: 'slag', pod: 'yard', boss: 'helio', pull: 46,
      T: { kind: 'sun', top: '#ffb85a', mid: '#d8601a', deep: '#7a2408', rim: '#fff0c0', rimA: 0.9, lamp: '#ffb060', rough: 16 },
      script(b) {
        b.t(124, 0); b.gap(900); b.w('line', { y: 0.3, loop: 1 }); b.gap(700); b.w('flares', { n: 2 }); b.gap(800); b.w('swarm'); b.gap(800); b.w('flank', { n: 2 }); b.gap(600); b.w('carrier'); b.gap(600);
        b.w('flares', { n: 3 }); b.w('spinner'); b.gap(1000); b.w('aegis', { n: 2 }); b.gap(900); b.w('snipers', { n: 2 }); b.gap(800); b.w('flares', { n: 3 }); b.w('gnats', { n: 12 }); b.gap(900);
        b.cp(); b.w('bruiser'); b.gap(1000); b.w('flares', { n: 4 }); b.w('dive'); b.gap(800); b.w('rocks', { n: 4 }); b.gap(700); b.w('splitters', { n: 2 }); b.gap(700); b.w('carrier'); b.gap(400);
        b.mid('vane2'); b.gap(700);
        b.cp(); b.run(['line', 'swarm', 'flank', 'spinner', 'aegis', 'snipers', 'gnats', 'weave', 'flares', 'flares'], 7, 780);
        b.w('flares', { n: 4 }); b.w('bruiser'); b.gap(1000); b.w('carrier'); b.gap(800); b.cp(); b.boss('helio');
      } },
    { name: 'ANVIL YARDS', sub: 'The Tithe shipyard', accent: '#ff6a5a', speed: 250, rocks: 'hull', pod: 'yard', boss: 'dock',
      T: { kind: 'yard', top: '#50536a', mid: '#2b2d3e', deep: '#0e0e16', rim: '#c4c8e4', rimA: 0.8, lamp: '#ffc46a', rough: 50, step: [96, 24] },
      script(b) {
        b.t(140, 120); b.gap(800); b.w('line', { y: 0.5 }); b.gap(600); b.w('turrets', { side: 'both', n: 2 }); b.gap(700); b.w('gate'); b.gap(900); b.w('lobbers', { n: 2 }); b.gap(700); b.w('carrier'); b.gap(500);
        b.t(200, 160); b.w('gate'); b.gap(500); b.w('aegis', { n: 2 }); b.gap(900); b.w('pods', { side: 'f', n: 3 }); b.w('mines', { n: 3 }); b.gap(800); b.w('snipers', { n: 2 }); b.gap(700); b.w('gate'); b.gap(420); b.w('gate', { ph: 1.4 }); b.gap(900);
        b.cp(); b.t(120, 220); b.w('splitters', { n: 2 }); b.gap(800); b.w('turrets', { side: 'c', n: 3 }); b.gap(600); b.w('gate'); b.gap(700); b.w('bruiser'); b.gap(900); b.t(170, 170); b.w('carrier'); b.gap(400);
        b.mid('lock'); b.gap(600);
        b.cp(); b.run(['gate', 'turrets', 'lobbers', 'aegis', 'snipers', 'line', 'mines', 'splitters', 'swarm', 'flank'], 7, 720);
        b.w('gate'); b.gap(400); b.w('gate', { ph: 1.2 }); b.gap(400); b.w('gate', { ph: 2.4 }); b.gap(900); b.t(140, 130); b.w('carrier'); b.gap(700); b.cp(); b.boss('dock');
      } },
    { name: 'THE CRUCIBLE', sub: 'Heart of the star-forge', accent: '#b98cff', speed: 260, rocks: 'forge', pod: 'yard', boss: 'heart',
      T: { kind: 'forge', top: '#40385e', mid: '#1e1a34', deep: '#090712', rim: '#d0b4ff', rimA: 0.85, lamp: '#b98cff', rough: 52, step: [110, 26] },
      script(b) {
        b.t(140, 130); b.gap(800); b.w('swarm'); b.gap(600); b.w('wells', { n: 1 }); b.gap(900); b.w('spinner'); b.gap(700); b.w('gate'); b.gap(700); b.w('carrier'); b.gap(500);
        b.t(200, 180); b.w('wells', { n: 2 }); b.w('gnats', { n: 12 }); b.gap(1000); b.w('aegis', { n: 2 }); b.gap(800); b.w('turrets', { side: 'both', n: 4 }); b.gap(700); b.w('snipers', { n: 2 }); b.gap(700); b.w('gate'); b.gap(420); b.w('gate', { ph: 1.5 }); b.gap(800);
        b.cp(); b.t(110, 110); b.w('bruiser'); b.gap(900); b.w('wells', { n: 2 }); b.w('splitters', { n: 2 }); b.gap(900); b.w('lobbers', { n: 3 }); b.gap(600); b.w('mines', { n: 4 }); b.gap(700); b.w('carrier'); b.gap(400);
        b.mid('vane3'); b.gap(600);
        b.cp(); b.t(180, 180); b.run(ALL.concat(['wells']), 7, 720);
        b.w('wells', { n: 2 }); b.w('bruiser'); b.gap(1000); b.t(130, 130); b.w('carrier'); b.gap(700); b.cp(); b.boss('heart');
      } }
  ];
  function buildScript(i) {
    const r = AG.u.rng(i * 7919 + 101), ev = [], keys = [];
    let d = 0, f = 0, cc = 0, first = true, last = '';
    const b = {
      gap(px) { d += px; },
      t(nf, nc, len) { if (first) { first = false; f = nf; cc = nc; keys.push([0, nf, nc]); return; } keys.push([d, f, cc]); keys.push([d + (len || 700), nf, nc]); f = nf; cc = nc; },
      w(k, o) { ev.push(Object.assign({ d, k, a: r(), b: r() }, o)); },
      run(pool, n, gap) { for (let j = 0; j < n; j++) { let k; do { k = pool[Math.floor(r() * pool.length)]; } while (k === last); last = k; const o = k === 'turrets' || k === 'pods' ? { side: r() < 0.5 ? 'f' : 'both', n: 3 } : k === 'flares' ? { n: 3 } : k === 'icicles' ? { n: 5 } : k === 'wells' ? { n: 1 } : {}; b.w(k, o); if (j === (n >> 1)) b.w('carrier'); b.gap(gap); } },
      cp() { ev.push({ d, k: 'cp' }); },
      mid(id) { ev.push({ d, k: 'mid', id }); },
      boss(id) { ev.push({ d, k: 'boss', id }); }
    };
    SECTORS[i].script(b);
    keys.push([d + 4000, f, cc]);
    return { ev, keys, L: d };
  }
  const MIDSAY = { vane1: 'lancer-rival-1', vane2: 'lancer-rival-2', vane3: 'lancer-rival-3', lock: 'lancer-wing-gate' };

  /* wardens and set pieces: size (an ellipse), strength, and the attack patterns of each phase */
  const BOSSES = {
    quarry: { name: 'QUARRYMASTER', spr: 'quarry', rx: 200, ry: 112, hp: 1500, col: '#e8a23a', core: [84, 0], phases: [['fan', 'rocks', 'charge'], ['charge', 'mortar', 'fan', 'rocks', 'charge']] },
    thunder: { name: 'THUNDERHEAD', spr: 'thunder', rx: 240, ry: 78, hp: 1500, col: '#f0e0a0', core: [0, -2], phases: [['bolts', 'rain', 'fan'], ['bolts', 'ring', 'rain', 'spiral']] },
    widow: { name: 'WIDOW HULL', spr: 'widow', rx: 220, ry: 104, hp: 1900, col: '#8fd0a8', core: [10, 6], phases: [['curtain', 'mines', 'fan'], ['beam', 'curtain', 'mines', 'ring'], ['beam', 'spiral', 'curtain', 'minions']] },
    rime: { name: 'RIME ENGINE', spr: 'rime', rx: 128, ry: 128, hp: 1900, col: '#8fe4ff', core: [0, 4], plates: 4, phases: [['spiral', 'icerain', 'fan'], ['ring', 'icerain', 'beam', 'spiral']] },
    bloom: { name: 'MOTHER BLOOM', spr: 'bloom', rx: 150, ry: 150, hp: 2100, col: '#e070c8', core: [-26, 0], phases: [['spores', 'gnats', 'fan'], ['spiral', 'spores', 'gnats', 'ring'], ['spores', 'spiral', 'curtain', 'gnats']] },
    helio: { name: 'HELIOGRAPH', spr: 'helio', rx: 200, ry: 170, hp: 2200, col: '#ffcf7a', core: [96, 0], phases: [['lanes', 'fan', 'flares'], ['lanes', 'ring', 'flares', 'lanes', 'spiral']] },
    dock: { name: 'DOCKMASTER', spr: 'dock', rx: 120, ry: 96, hp: 2000, col: '#ff6a5a', core: [84, 0], arms: true, phases: [['mortar', 'curtain', 'minions'], ['beam', 'mortar', 'ring', 'curtain'], ['beam', 'spiral', 'mortar', 'minions']] },
    heart: { name: 'CRUCIBLE HEART', spr: 'heart', rx: 104, ry: 104, hp: 3000, col: '#b98cff', core: [0, 0], ring: true, phases: [['pull', 'ring', 'fan'], ['lanes', 'spiral', 'pull', 'curtain'], ['spiral', 'lanes', 'ring', 'pull', 'beam']] },
    hauler: { name: 'ORE HAULER', spr: 'hauler', rx: 250, ry: 74, hp: 450, col: '#e8a23a', core: [-200, 0], mid: true, phases: [['fan', 'rocks']] },
    vane1: { name: 'VANE', spr: 'shrike', rx: 92, ry: 34, hp: 420, col: '#ff6a5a', core: [-60, 0], mid: true, vane: 1, phases: [['needles', 'dash', 'fan']] },
    vane2: { name: 'VANE', spr: 'shrike', rx: 92, ry: 34, hp: 700, col: '#ff6a5a', core: [-60, 0], mid: true, vane: 2, phases: [['dash', 'needles', 'fan', 'dash', 'ring']] },
    vane3: { name: 'VANE', spr: 'shrike', rx: 92, ry: 34, hp: 900, col: '#ff6a5a', core: [-60, 0], mid: true, vane: 3, phases: [['dash', 'needles', 'spiral', 'dash', 'fan']] },
    claw: { name: 'SALVAGE CLAW', spr: 'claw', rx: 210, ry: 92, hp: 600, col: '#8fd0a8', core: [128, 8], mid: true, phases: [['charge', 'mines', 'fan']] },
    borer: { name: 'FROST BORER', spr: 'borer', rx: 230, ry: 92, hp: 650, col: '#8fe4ff', core: [60, 0], mid: true, phases: [['charge', 'icerain', 'charge', 'ring']] },
    brood: { name: 'BROOD POD', spr: 'brood', rx: 132, ry: 132, hp: 700, col: '#9be070', core: [-30, 10], mid: true, phases: [['gnats', 'spores', 'ring']] },
    lock: { name: 'LOCK GATE', spr: 'lock', rx: 70, ry: 440, hp: 300, col: '#ff6a5a', core: [-48, 0], mid: true, gens: 3, wall: true, phases: [['mortar', 'fan']] }
  };

  /* ---------- armoury ---------- */
  const GUNS = [
    { id: 'pulse', name: 'PULSE', cost: 0, note: 'Twin bolts straight ahead. Fast and dependable.' },
    { id: 'spread', name: 'SPREAD', cost: 350, note: 'A widening fan. Covers the screen, weaker at range. Focus narrows it.' },
    { id: 'pierce', name: 'PIERCE', cost: 450, note: 'Heavy rails that pass through everything in line, shields included.' },
    { id: 'homing', name: 'HOMING', cost: 550, note: 'Seeker darts that find their own targets. Lower damage.' },
    { id: 'wave', name: 'WAVE', cost: 650, note: 'Wide crescents that weave and pass through terrain.' }
  ];
  const UPS = [
    { id: 'lance', name: 'LANCE CORE', cost: [250, 500, 900], note: ['The lance, a piercing beam fed by shards. Hold to charge, release to loose.', 'A wider, hotter beam.', 'Wider again, and it burns away more enemy fire.', 'A trident: two more beams ride beside the first.'] },
    { id: 'drones', name: 'DRONES', cost: [400, 800], note: ['No drones.', 'One drone follows your path and fires with you.', 'Two drones.'] },
    { id: 'aegis', name: 'AEGIS', cost: [300, 550, 900], note: ['No shield.', 'A shield that takes one hit, then recharges in 16 seconds.', 'Recharges in 11 seconds.', 'Recharges in 7 seconds.'] },
    { id: 'thrust', name: 'THRUSTERS', cost: [200, 400, 700], note: ['Standard engines.', 'Eight percent faster.', 'Sixteen percent faster.', 'A quarter faster.'] },
    { id: 'bombs', name: 'BOMB RACK', cost: [300, 600], note: ['Two bombs per sortie.', 'Three bombs per sortie.', 'Four bombs per sortie.'] },
    { id: 'core', name: 'GUN CORE', cost: [450, 900], note: ['Guns launch at power 1.', 'Guns launch at power 2.', 'Guns launch at power 3.'] }
  ];
  const DIFFS = [
    { name: 'CADET', lives: 4, bs: 0.82, rate: 0.72, hp: 0.82, cr: 0.8, sc: 0.7, note: 'Slower fire, softer hulls, four ships.' },
    { name: 'PILOT', lives: 3, bs: 1, rate: 1, hp: 1, cr: 1, sc: 1, note: 'The campaign as intended. Three ships.' },
    { name: 'ACE', lives: 2, bs: 1.16, rate: 1.3, hp: 1.2, cr: 1.3, sc: 1.5, note: 'Faster, denser fire. Two ships. More credits and score.' }
  ];
  const MEDAL = ['', 'BRONZE', 'SILVER', 'GOLD'], MEDCOL = ['#3a4250', '#c88a5a', '#cfd8e4', '#ffd070'];
  function loadSave() {
    const d = { v: 1, reached: 0, medals: [0, 0, 0, 0, 0, 0, 0, 0], best: [0, 0, 0, 0, 0, 0, 0, 0], credits: 0, guns: [1, 0, 0, 0, 0], gun: 0, up: { lance: 0, drones: 0, aegis: 0, thrust: 0, bombs: 0, core: 0 }, ship: 0, diff: 1, done: false, kills: 0 };
    let s = null;
    try { s = AG.store.get(ID, null); } catch (e) { s = null; }
    if (s && typeof s === 'object') {
      d.reached = clamp(s.reached | 0, 0, 7); d.credits = Math.max(0, s.credits | 0); d.gun = clamp(s.gun | 0, 0, 4); d.ship = clamp(s.ship | 0, 0, 3); d.diff = clamp(s.diff === undefined ? 1 : s.diff | 0, 0, 2); d.done = !!s.done; d.kills = Math.max(0, s.kills | 0);
      for (let i = 0; i < 8; i++) { if (s.medals) d.medals[i] = clamp(s.medals[i] | 0, 0, 3); if (s.best) d.best[i] = Math.max(0, s.best[i] | 0); }
      for (let i = 1; i < 5; i++) if (s.guns && s.guns[i]) d.guns[i] = 1;
      for (const u of UPS) if (s.up) d.up[u.id] = clamp(s.up[u.id] | 0, 0, u.cost.length);
      if (!d.guns[d.gun]) d.gun = 0;
    }
    return d;
  }

  function create() {
    buildSprites();
    const demo = AG.demo;
    const save = loadSave();
    if (demo) { save.guns = [1, 1, 1, 1, 1]; save.gun = Math.floor(rand(5)); save.up = { lance: 2, drones: 2, aegis: 2, thrust: 1, bombs: 1, core: 2 }; save.ship = Math.floor(rand(4)); save.diff = 0; }
    const persist = () => { if (!demo && !AG.demo) { try { AG.store.set(ID, save); } catch (e) { /* storage closed: play on */ } } };
    const banner = new AG.Banner(), pops = new AG.Popups();
    const g = {
      mode: demo ? 'play' : 'hangar', over: false, score: 0, t: 0, sec: 0, S: SECTORS[0], scene: null, D: DIFFS[save.diff],
      dist: 0, u: 0, speed: 260, stretch: [], hold: null, ev: [], evi: 0, L: 0, queue: [], ents: [], zones: [], gates: [], wells: [], caps: [], boss: null, warnT: 0, pend: null,
      phase: 'fly', phaseT: 0, secScore: 0, kills: 0, spawned: 0, lost: 0, shardsGot: 0, lives: 3, cp: null, cpN: 0, chain: 0, chainT: 0, mult: 1,
      storm: 0, stormT: 0, flashBg: 0, gust: 0, gustT: 0, seedF: 1, seedC: 2, lowSaid: false, hitSnd: 0, shotSnd: 0, fade: 0, god: false, sessKills: 0, sessSectors: 0, result: null,
      p: { x: 260, y: 540, vx: 0, vy: 0, alive: true, respawn: 0, inv: 2, cool: 0, gun: 0, power: 1, hull: 3, hull0: 3, shield: false, shieldT: 0, bombs: 2, energy: 0.4, charge: 0, lanceT: 0, lanceP: 0, lanceD: 0, focus: 0, flash: 0, muzzle: 0, tilt: 0, full: 0, bombT: 0 },
      comm: null, commQ: [], menu: { screen: 'main', idx: 0, lock: 0.25, sub: 0, t: 0, msg: '', msgT: 0 }, story: null, auto: false
    };
    const p = g.p;
    let ship = SHIPS[save.ship], owned = [0];
    /* ---------- pools: enemy fire, the ship's shots, shards and particles are never allocated in play ---------- */
    const B = [], SH = [], SD = [], FX = [];
    let nB = 0, nS = 0, nD = 0, nF = 0, shotId = 0;
    for (let i = 0; i < 420; i++) B.push({ x: 0, y: 0, vx: 0, vy: 0, ty: 0, r: 9, g: 0, t: 0, drag: 0, fuse: 0, unseen: false });
    for (let i = 0; i < 200; i++) SH.push({ x: 0, y: 0, vx: 0, vy: 0, k: 0, dmg: 1, t: 0, id: 0, y0: 0, amp: 0, tg: null });
    for (let i = 0; i < 140; i++) SD.push({ x: 0, y: 0, vx: 0, vy: 0, t: 0 });
    for (let i = 0; i < 900; i++) FX.push({ k: 0, x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 1, s: 1, gr: 0, col: '#fff', rot: 0, spin: 0, drag: 2, g: 0 });
    const HN = 64, hx = new Float32Array(HN), hy = new Float32Array(HN);
    let hi = 0;
    function resetTrail() { for (let i = 0; i < HN; i++) { hx[i] = p.x - (HN - i) * 6; hy[i] = p.y; } hi = 0; }
    const droneX = k => hx[(hi - 1 - (k + 1) * 12 + HN * 4) % HN], droneY = k => hy[(hi - 1 - (k + 1) * 12 + HN * 4) % HN];
    const drones = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
    let nDrone = 0;

    /* ---------- particles ---------- */
    function fxAdd(k, x, y, vx, vy, life, s, gr, col) {
      const f = nF < FX.length ? FX[nF++] : FX[(Math.random() * nF) | 0];
      f.k = k; f.x = x; f.y = y; f.vx = vx; f.vy = vy; f.t = 0; f.life = life; f.s = s; f.gr = gr || 0; f.col = col || '#fff'; f.rot = Math.random() * TAU; f.spin = (Math.random() - 0.5) * 9; f.drag = k === 0 ? 2.4 : k === 4 ? 0.6 : 1.6; f.g = k === 4 ? 260 : 0;
      return f;
    }
    function sparks(x, y, col, n, sp, life) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = sp * (0.3 + Math.random() * 0.7); fxAdd(0, x, y, Math.cos(a) * s, Math.sin(a) * s, (life || 0.4) * (0.5 + Math.random() * 0.5), 2 + Math.random() * 2.5, 0, col); } }
    function ring(x, y, col, r, life, lw) { const f = fxAdd(3, x, y, 0, 0, life || 0.45, r, lw || 5, col); f.drag = 0; }
    /* a layered blast: white flash, rolling fire, smoke, sparks, tumbling plating and a shock ring. size 1 (dart) to 4 (warden) */
    function boom(x, y, sz, col, quiet) {
      const R = 26 + sz * 22;
      fxAdd(5, x, y, 0, 0, 0.16 + sz * 0.04, R * 3.4, 0, '#fff2d8');
      for (let i = 0; i < 3 + sz * 3; i++) { const a = Math.random() * TAU, s = (40 + Math.random() * 130) * (0.6 + sz * 0.3); fxAdd(1, x + Math.cos(a) * R * 0.25, y + Math.sin(a) * R * 0.25, Math.cos(a) * s - g.speed * 0.3, Math.sin(a) * s, 0.34 + Math.random() * 0.3 + sz * 0.06, R * (0.7 + Math.random() * 0.6), R * 1.5); }
      for (let i = 0; i < 1 + sz * 2; i++) { const a = Math.random() * TAU, s = 30 + Math.random() * 60; fxAdd(2, x, y, Math.cos(a) * s - g.speed * 0.5, Math.sin(a) * s - 20, 0.8 + Math.random() * 0.6 + sz * 0.1, R * 0.9, R * 1.3); }
      sparks(x, y, col || '#ffc070', 5 + sz * 5, 380 + sz * 130, 0.5);
      for (let i = 0; i < sz * 2; i++) { const a = Math.random() * TAU, s = 120 + Math.random() * 260; fxAdd(4, x, y, Math.cos(a) * s, Math.sin(a) * s - 60, 0.7 + Math.random() * 0.6, 4 + Math.random() * 5 + sz, 0, '#1c1a22'); }
      ring(x, y, col || '#ffd9a0', R * (1.6 + sz * 0.5), 0.34 + sz * 0.07, 3 + sz * 1.5);
      if (quiet) return;
      if (sz >= 3) { sfx.bigBoom(); fx.shake(0.5 + sz * 0.1); AG.input.rumble(0.8, 0.7, 320); }
      else { sfx.boom(pan(x)); if (sz === 2) { fx.shake(0.16); AG.input.rumble(0.3, 0.3, 90); } }
    }

    /* ---------- terrain ---------- */
    let PF = new Float32Array(4), PC = new Float32Array(4);
    function buildProfile(keys, L) {
      const n = Math.ceil((L + 5000) / 16) + 2; PF = new Float32Array(n); PC = new Float32Array(n);
      let k = 0;
      for (let i = 0; i < n; i++) {
        const u = i * 16;
        while (k < keys.length - 2 && keys[k + 1][0] <= u) k++;
        const a = keys[k], b2 = keys[Math.min(k + 1, keys.length - 1)], t = b2[0] > a[0] ? smooth(clamp((u - a[0]) / (b2[0] - a[0]), 0, 1)) : 1;
        PF[i] = lerp(a[1], b2[1], t); PC[i] = lerp(a[2], b2[2], t);
      }
    }
    /* scenery distance to script distance: while a set piece or warden holds the screen the terrain keeps rolling but the script waits */
    function uOf(tx) { let u = tx; const st = g.stretch; for (let i = 0; i < st.length; i++) { const s = st[i]; if (tx <= s.a) break; u -= Math.min(tx - s.a, s.len); } return u; }
    const tn = (x, s) => Math.sin(x * 0.0031 + s) * 0.5 + Math.sin(x * 0.0083 + s * 2.3) * 0.32 + Math.sin(x * 0.021 + s * 4.1) * 0.18;
    function surf(arr, tx, s) {
      const T = g.S.T;
      if (T.step) tx = Math.floor(tx / T.step[0]) * T.step[0] + 1;
      const k = uOf(tx) / 16, i = k | 0;
      const b = i < 0 ? arr[0] : i >= arr.length - 1 ? arr[arr.length - 1] : arr[i] + (arr[i + 1] - arr[i]) * (k - i);
      if (b < 2) return -1;
      const h = b + tn(tx, s) * Math.min(T.rough, b * 0.6);
      return Math.max(6, T.step ? Math.round(h / T.step[1]) * T.step[1] : h);
    }
    function floorAt(tx) { const h = surf(PF, tx, g.seedF); return h < 0 ? H + 400 : H - h; }
    function ceilAt(tx) { const h = surf(PC, tx, g.seedC); return h < 0 ? -400 : h; }
    const chunks = new Map(), freeC = [];
    function drawTerrain(c) {
      if (g.S.T.kind === 'none') return;
      const i0 = Math.floor(g.dist / CW), i1 = Math.floor((g.dist + W) / CW);
      for (const k of chunks.keys()) if (k < i0 || k > i1 + 1) { freeC.push(chunks.get(k)); chunks.delete(k); }
      for (let i = i0; i <= i1; i++) {
        let cv = chunks.get(i);
        if (!cv) { cv = freeC.pop() || document.createElement('canvas'); if (cv.width !== CW || cv.height !== H) { cv.width = CW; cv.height = H; } paintTerrain(cv.getContext('2d'), i * CW, g.S.T, floorAt, ceilAt, g.sec * 13 + 5); chunks.set(i, cv); }
        c.drawImage(cv, Math.round(i * CW - g.dist), 0);
      }
    }
    function holdOn() { if (g.hold) return; const a = (Math.floor((g.dist + W) / CW) + 1) * CW; g.hold = { a, len: 0 }; g.stretch.push(g.hold); }
    function holdOff() { if (!g.hold) return; g.hold.len = Math.max(0, (Math.floor((g.dist + W) / CW) + 1) * CW - g.hold.a); g.hold = null; }
    /* the open band between ceiling and floor at a screen x */
    const bandLo = x => Math.max(TOP, ceilAt(g.dist + x)), bandHi = x => Math.min(BOT, floorAt(g.dist + x));

    /* ---------- radio: lines are spoken if the voice is on and always shown as subtitles ---------- */
    function say(id) { if (demo || !LINES[id]) return; for (const q of g.commQ) if (q === id) return; if (g.comm && g.comm.id === id) return; g.commQ.push(id); }
    function hush() { g.commQ.length = 0; g.comm = null; if (!demo) AG.audio.hush(); }
    function updComm(dt) {
      if (g.comm) {
        g.comm.t += dt;
        if (g.comm.t > g.comm.dur && (!AG.audio.speaking() || g.comm.t > g.comm.dur + 5)) g.comm = null;
      } else if (g.commQ.length) {
        const id = g.commQ.shift(), L = LINES[id];
        g.comm = { id, who: L[0], text: L[1], t: 0, dur: 1.8 + L[1].split(' ').length * 0.34 };
        AG.audio.speak(id);
        tone({ type: 'triangle', f: 1400, f2: 1800, dur: 0.05, vol: 0.06 });
      }
    }

    /* ---------- starting a sector ---------- */
    function loadout() {
      ship = SHIPS[save.ship]; owned = []; for (let i = 0; i < 5; i++) if (save.guns[i]) owned.push(i);
      g.D = DIFFS[save.diff];
      p.gun = Math.max(0, owned.indexOf(save.gun));
      p.hull0 = ship.hull; nDrone = Math.min(3, save.up.drones + ship.drones);
      g.spd = ship.speed * (1 + [0, 0.08, 0.16, 0.25][save.up.thrust]);
      g.aegisT = save.up.aegis ? [0, 16, 11, 7][save.up.aegis] * ship.aegis : 0;
      g.bombs0 = 2 + save.up.bombs + ship.bombs;
      g.power0 = Math.min(4, 1 + save.up.core + ship.power);
    }
    function freshShip(full) {
      p.alive = true; p.hull = p.hull0; p.inv = 2.6; p.x = 240; p.y = clamp(540, bandLo(240) + 60, bandHi(240) - 60); p.vx = 0; p.vy = 0; p.cool = 0.3; p.charge = 0; p.lanceT = 0; p.flash = 0;
      p.shield = g.aegisT > 0; p.shieldT = 0;
      if (full) { p.power = g.power0; p.bombs = g.bombs0; p.energy = 0.4; } else { p.bombs = Math.max(p.bombs, 1); p.energy = Math.max(p.energy, 0.3); }
      resetTrail();
    }
    function clearField() { g.ents.length = 0; g.zones.length = 0; g.gates.length = 0; g.wells.length = 0; g.caps.length = 0; g.queue.length = 0; nB = nS = nD = 0; g.boss = null; g.warnT = 0; g.pend = null; g.storm = 0; g.gust = 0; }
    function buildScene(i) {
      const r = AG.u.rng(i * 131 + 7), sc = SCENE[i](r);
      const sky = gfx.layer(W, H, sc.sky);
      return { sky, layers: sc.layers, fg: fgSprites(sc.fg[0], sc.fg[1], sc.fg[2], r), fgK: sc.fg[0], weather: sc.weather, wcol: sc.wcol, storm: !!sc.storm };
    }
    const fgs = [], wx = [];
    function startSector(i, at) {
      g.sec = i; g.S = SECTORS[i];
      if (!g.scene || g.scene.i !== i) { g.scene = buildScene(i); g.scene.i = i; }
      const sc = buildScript(i);
      g.ev = sc.ev; g.L = sc.L; buildProfile(sc.keys, sc.L);
      g.seedF = i * 3.7 + 1; g.seedC = i * 5.3 + 2.4;
      for (const k of chunks.keys()) freeC.push(chunks.get(k)); chunks.clear();
      g.stretch = []; g.hold = null; clearField(); nF = 0; fgs.length = 0;
      loadout();
      g.dist = 0; g.evi = 0; g.speed = g.S.speed; g.secScore = 0; g.kills = 0; g.spawned = 0; g.lost = 0; g.shardsGot = 0; g.lives = g.D.lives; g.cpN = 0;
      g.cp = { u: 0, score: 0, kills: 0, spawned: 0, shards: 0, n: 0 };
      g.chain = 0; g.mult = 1; g.phase = 'fly'; g.phaseT = 0; g.lowSaid = false; g.fade = 1;
      if (at) jump(at);
      freshShip(true);
      g.mode = 'play';
      weatherInit();
      if (!demo) { banner.show('SECTOR ' + (i + 1), g.S.name + ' \u00b7 ' + g.S.sub, g.S.accent, 2.6); if (!at) say('lancer-brief-' + (i + 1)); }
    }
    /* move to a script distance (checkpoints, tests): events before it are skipped */
    function jump(u) {
      g.dist = Math.max(0, u - W); g.stretch = []; g.hold = null;
      g.evi = 0; while (g.evi < g.ev.length && g.ev[g.evi].d < u - 1) g.evi++;
      for (const k of chunks.keys()) freeC.push(chunks.get(k)); chunks.clear();
    }
    function retry() {
      const cp = g.cp;
      clearField(); nF = 0;
      jump(cp.u); g.cpN = cp.n;
      g.secScore = cp.score; g.kills = cp.kills; g.spawned = cp.spawned; g.shardsGot = cp.shards;
      g.lives = g.D.lives; g.chain = 0; g.mult = 1; g.phase = 'fly'; g.phaseT = 0; g.speed = g.S.speed; g.fade = 1;
      loadout(); freshShip(true); g.mode = 'play';
      banner.show('CHECKPOINT', g.S.name, g.S.accent, 1.8);
    }
    function addScore(n) { g.secScore += Math.round(n * g.D.sc); }

    /* ---------- weather: a fixed set of motes that wrap around the screen ---------- */
    function weatherInit() {
      wx.length = 0;
      const k = g.scene.weather, n = k === 'rain' ? 110 : k === 'snow' ? 120 : 80;
      for (let i = 0; i < n; i++) wx.push({ x: rand(W), y: rand(H), z: rand(0.4, 1), ph: rand(TAU) });
    }

    /* ---------- enemy fire ---------- */
    function bullet(x, y, a, s, ty) {
      if (nB >= B.length) return null;
      const b = B[nB++]; ty = ty || 0;
      s *= g.D.bs * (1 + g.sec * 0.025);
      b.x = x; b.y = y; b.vx = Math.cos(a) * s; b.vy = Math.sin(a) * s; b.ty = ty; b.r = SPR.orbR[ty > 4 ? 1 : ty]; b.g = 0; b.t = 0; b.drag = 0; b.fuse = 0; b.unseen = Math.random() < 0.22;
      return b;
    }
    const aim = (x, y) => Math.atan2(p.y - y, p.x - x);
    function fan(x, y, n, spread, s, ty, a0) { const a = a0 === undefined ? aim(x, y) : a0; for (let k = 0; k < n; k++) bullet(x, y, a + (k - (n - 1) / 2) * spread, s, ty); }
    function muzzle(x, y, col) { fxAdd(5, x, y, 0, 0, 0.12, 70, 0, col || C.rose); sparks(x, y, col || C.rose, 3, 200, 0.2); }
    function fireSnd(x, heavy) { if (g.shotSnd > 0) return; g.shotSnd = 0.07; tone({ type: 'square', f: heavy ? 300 : 440, f2: heavy ? 110 : 180, dur: 0.1, vol: heavy ? 0.1 : 0.06, pan: pan(x) }); }
    function clearBullets(toShards) {
      for (let i = 0; i < nB; i++) { const b = B[i]; if (toShards && i % 3 === 0) shard(b.x, b.y); else fxAdd(5, b.x, b.y, 0, 0, 0.25, 30, 0, C.rose); }
      nB = 0;
    }
    function shard(x, y) { if (nD >= SD.length) return; const s = SD[nD++]; s.x = x; s.y = y; s.vx = rand(-140, 140); s.vy = rand(-140, 140); s.t = 0; }

    /* ---------- the ship: damage, shield, loss ---------- */
    function hurt() {
      if (!p.alive || p.inv > 0 || g.phase !== 'fly' || g.god) return;
      if (p.shield) {
        p.shield = false; p.shieldT = g.aegisT; p.inv = 1.1;
        ring(p.x, p.y, '#8fdcff', 240, 0.5, 9); sparks(p.x, p.y, '#8fdcff', 22, 620, 0.5);
        g.nova = 270;
        sfx.bump(); fx.shake(0.35); fx.flash('#8fdcff', 0.16); AG.input.rumble(0.6, 0.5, 180);
        pops.add(p.x, p.y - 70, 'AEGIS DOWN', '#8fdcff', 30);
        return;
      }
      p.hull--; g.chain = 0; g.mult = 1;
      if (p.hull > 0) {
        p.inv = 1.5; p.flash = 1;
        boom(p.x, p.y, 1, '#bfeaff', true); sfx.hurt(); fx.shake(0.5); fx.flash(C.hurt, 0.22); fx.hitstop(0.05); AG.input.rumble(0.9, 0.6, 240);
        if (p.hull === 1 && !g.lowSaid) { g.lowSaid = true; say('lancer-wing-low'); }
        return;
      }
      p.alive = false; p.respawn = 1.7; g.lives--; g.lost++; p.charge = 0; p.lanceT = 0;
      if (p.power > 1) p.power--;
      boom(p.x, p.y, 3, '#bfeaff'); ring(p.x, p.y, '#ffffff', 300, 0.7, 8);
      fx.flash(C.hurt, 0.3); fx.hitstop(0.1); AG.input.rumble(1, 0.9, 560);
      if (g.lives <= 0) { g.phase = 'lost'; g.phaseT = 0; banner.show('SHIP LOST', g.S.name, C.hurt, 2.4); say('lancer-down'); }
    }
    function respawn() {
      freshShip(false);
      for (let i = 0; i < nB; i++) fxAdd(5, B[i].x, B[i].y, 0, 0, 0.25, 30, 0, C.rose);
      nB = 0;
      ring(p.x, p.y, '#bfeaff', 200, 0.5, 6);
    }

    /* ---------- guns ---------- */
    function shot(x, y, vx, vy, k, dmg) {
      if (nS >= SH.length) return null;
      const s = SH[nS++]; s.x = x; s.y = y; s.vx = vx; s.vy = vy; s.k = k; s.dmg = dmg; s.t = 0; s.id = ++shotId; s.y0 = y; s.amp = 0; s.tg = null;
      return s;
    }
    function fireGun() {
      const L = p.power, k = owned[p.gun], x = p.x + 60, y = p.y + 2, f = p.focus;
      if (k === 0) { const n = L >= 4 ? 4 : L >= 3 ? 3 : 2, d = L === 2 ? 1.3 : L >= 3 ? 1.15 : 1; for (let i = 0; i < n; i++) { const o = i - (n - 1) / 2; shot(x, y + o * 14, 1500, o * 30 * (1 - f), 0, d); } p.cool = 0.11; }
      else if (k === 1) { const n = L >= 4 ? 7 : L >= 2 ? 5 : 3, d = L === 3 ? 1.2 : L === 4 ? 1.1 : 0.95, sp = 0.13 * (1 - f * 0.65); for (let i = 0; i < n; i++) { const a = (i - (n - 1) / 2) * sp; shot(x, y, Math.cos(a) * 1300, Math.sin(a) * 1300, 1, d); } p.cool = 0.16; }
      else if (k === 2) { const n = L >= 3 ? 2 : 1, d = [0, 4.2, 5.6, 3.7, 4.8][L]; for (let i = 0; i < n; i++) shot(x + 30, y + (i - (n - 1) / 2) * 24, 2300, 0, 2, d); p.cool = 0.24; }
      else if (k === 3) { const n = L + 1; for (let i = 0; i < n; i++) { const a = (i - (n - 1) / 2) * 0.5; shot(x - 20, y, Math.cos(a) * 760, Math.sin(a) * 760, 3, 2.2); } p.cool = 0.3; }
      else { const d = [0, 1.6, 2.1, 1.9, 2.5][L]; for (const s of L >= 3 ? [-1, 0, 1] : [-1, 1]) { const q = shot(x, y, 1050, 0, 4, d); if (q) q.amp = s * 90 * (1 - f * 0.6); } p.cool = 0.2; }
      for (let i = 0; i < nDrone; i++) if (((shotId + i) & 1) === 0 || k >= 2) shot(drones[i].x + 24, drones[i].y, 1500, 0, 5, 0.6);
      p.muzzle = 0.05;
      if (g.shotSnd <= 0) { g.shotSnd = 0.085; tone({ type: k === 2 ? 'sawtooth' : 'triangle', f: k === 2 ? 900 : k === 4 ? 520 : 1250, f2: k === 3 ? 700 : 260, dur: 0.07, vol: 0.05, pan: pan(p.x) }); }
    }
    function fireLance(ch) {
      const lv = save.up.lance;
      p.energy = Math.max(0, p.energy - ch); p.charge = 0;
      p.lanceT = 0.32 + ch * 1.05; p.lanceD = p.lanceT; p.lanceP = ch;
      sfx.dash(); tone({ type: 'sawtooth', f: 180, f2: 1400, dur: 0.3, vol: 0.14 }); noise({ type: 'bandpass', f: 2400, f2: 600, dur: p.lanceT, vol: 0.12, q: 1.2 });
      fx.shake(0.3 + ch * 0.3); fx.flash(C.lance, 0.14); AG.input.rumble(0.5, 0.9, 200 + ch * 500);
      ring(p.x + 60, p.y, C.lance, 150 + lv * 20, 0.35, 6);
    }
    function bomb() {
      p.bombs--; p.inv = Math.max(p.inv, 1.4); p.bombT = 0.6;
      clearBullets(true);
      for (const e of g.ents) if (!e.dead && e.x < W + 40) dmgEnt(e, 60, e.x, e.y, true);
      if (g.boss && g.boss.state !== 'enter' && g.boss.state !== 'dying') dmgBoss(Math.min(160, g.boss.hp0 * 0.07), g.boss.x, g.boss.y, true);
      for (const z of g.zones) if (z.t < z.warn && z.ty !== 'gust') z.dead = true;
      ring(p.x, p.y, '#ffffff', 1300, 0.7, 16); ring(p.x, p.y, C.rose, 900, 0.55, 10); fxAdd(5, p.x, p.y, 0, 0, 0.4, 900, 0, '#ffd0d8');
      sfx.bigBoom(); fx.shake(0.8); fx.flash('#ffffff', 0.4); AG.input.rumble(1, 1, 480);
    }
    function grab(kind, x, y) {
      let label = '';
      if (kind === 'P') { if (p.power < 4) { p.power++; label = 'POWER ' + p.power; } else { addScore(2000); label = '+2,000'; } }
      else if (kind === 'S') { if (p.hull < p.hull0) { p.hull++; label = 'HULL REPAIRED'; } else label = g.aegisT ? 'AEGIS CHARGED' : '+1,000'; if (g.aegisT) { p.shield = true; p.shieldT = 0; } else if (p.hull >= p.hull0 && label === '+1,000') addScore(1000); }
      else if (kind === 'B') { if (p.bombs < g.bombs0 + 1) { p.bombs++; label = 'BOMB'; } else { addScore(1500); label = '+1,500'; } }
      else { g.shardsGot += 25; p.energy = Math.min(1, p.energy + 0.3); label = '+25 SHARDS'; }
      sfx.power(); pops.add(x, y - 50, label, C.gold, 34); ring(x, y, C.gold, 120, 0.4, 5); AG.input.rumble(0.3, 0.5, 120);
    }

    /* ---------- the Tithe: [radius, hull, points, shards, blast size, counts toward the kill tally] ---------- */
    const KIND = {
      dart: [26, 2, 100, 1, 1, 1], weaver: [30, 5, 160, 2, 1, 1], diver: [30, 5, 200, 2, 1, 1], turret: [30, 8, 250, 2, 2, 1], rock: [48, 14, 120, 2, 2, 0], pebble: [23, 4, 40, 1, 1, 0],
      carrier: [36, 9, 300, 3, 2, 1], bruiser: [80, 85, 1500, 12, 3, 1], mine: [22, 3, 120, 1, 2, 0], lobber: [34, 10, 260, 2, 2, 1], sniper: [28, 8, 280, 2, 1, 1],
      aegis: [32, 11, 320, 3, 2, 1], splitter: [36, 9, 240, 2, 2, 1], spark: [14, 2, 60, 0, 1, 0], gnat: [14, 1, 40, 0, 1, 1], spinner: [34, 16, 380, 3, 2, 1], flanker: [28, 6, 220, 2, 1, 1],
      pod: [28, 6, 150, 2, 2, 1], icicle: [18, 3, 60, 0, 1, 0], vine: [24, 12, 200, 2, 2, 1], gen: [50, 110, 800, 8, 3, 1], arm: [58, 260, 2000, 12, 3, 1], plate: [38, 1e9, 0, 0, 1, 0]
    };
    function spawn(kind, x, y, o) {
      if (g.ents.length >= 90) return null;
      const K = KIND[kind], hp = Math.max(1, Math.round(K[1] * g.D.hp * (1 + g.sec * 0.1)));
      const e = { kind, x, y, vx: 0, vy: 0, r: K[0], hp, hp0: hp, t: 0, flash: 0, state: 0, st: 0, cool: rand(0.8, 2), dead: false, gone: false, y0: y, amp: 0, w: 0, ph: 0, ang: Math.PI, sp: 300, loop: 0, turnX: 0, turned: false,
        rot: 0, spin: 0, wx: null, side: 0, armor: false, h2: 0, pid: 0, v: 0, len: 0, big: false, count: K[5], tx: 0, n: 0, zone: null, open: 0, ga: Math.PI };
      if (o) Object.assign(e, o);
      if (e.count) g.spawned++;
      g.ents.push(e);
      return e;
    }
    function zone(ty, o) { const z = { ty, x: 0, y: 0, w: 100, h: 60, wx: null, t: 0, warn: 1, lock: 0, dur: 0.4, owner: null, dead: false, top: 0, fired: false, ox: 40 }; Object.assign(z, o); g.zones.push(z); return z; }
    function flare(wxx, delay) { zone('flare', { wx: wxx, w: 130, warn: 1.2 + (delay || 0), dur: 1.1 }); }
    function bolt(x, delay) { zone('bolt', { x: clamp(x, 80, W - 80), w: 96, warn: 0.9 + (delay || 0), dur: 0.22 }); }
    function checkpoint(ev) {
      g.cpN++;
      g.cp = { u: ev.d, score: g.secScore, kills: g.kills, spawned: g.spawned, shards: g.shardsGot, n: g.cpN };
      if (demo) return;
      pops.add(W / 2, 250, 'CHECKPOINT', g.S.accent, 40); sfx.coin(4);
      if (g.cpN === 1 && g.sec === 0) say('lancer-wing-check');
    }
    function launch(ev) {
      const X = W + 90, lo = bandLo(W) + 56, hi = Math.max(lo + 80, bandHi(W) - 56), by = f => lerp(lo, hi, f), d = g.sec, mid = (lo + hi) / 2;
      const q = (t, kind, x, y, o) => g.queue.push({ t, kind, x, y, o });
      const r = AG.u.rng(Math.floor(ev.a * 1e9) + 3), n0 = ev.n || 2;
      const anchored = (kind, i, gap, o) => {
        let side = ev.side === 'both' ? i % 2 : ev.side === 'c' ? 1 : 0; const tx = g.dist + X + 60 + i * gap + r() * 50;
        if (side ? ceilAt(tx) < 0 : floorAt(tx) > H) side = 1 - side;
        if (side ? ceilAt(tx) < 0 : floorAt(tx) > H) { q(i * 0.5, 'weaver', X, by(0.3 + r() * 0.4), { amp: 120, w: 2.2, sp: 250 }); return; }
        spawn(kind, X + 200, 0, Object.assign({ wx: tx, side, cool: 1 + i * 0.5 }, o));
      };
      switch (ev.k) {
        case 'line': { const y = by(ev.y === undefined ? ev.a : ev.y), n = 5 + Math.min(3, d >> 1), loop = ev.loop || ev.b > 0.6 ? (y > mid ? 1 : -1) : 0; for (let i = 0; i < n; i++) q(i * 0.26, 'dart', X, y, { sp: 380 + d * 14, loop, turnX: 520 + ev.b * 300, amp: loop ? 0 : 50, w: 3 }); break; }
        case 'vee': { const y = by(0.3 + ev.a * 0.4); for (let i = 0; i < 5; i++) { const k = (i + 1) >> 1, s = i % 2 ? -1 : 1; q(0, 'dart', X + k * 78, clamp(y + (i ? s * k * 80 : 0), lo, hi), { sp: 330 + d * 12 }); } break; }
        case 'column': { const n = 4 + (d >= 3 ? 1 : 0); for (let i = 0; i < n; i++) q(i * 0.12, 'dart', X, lo + (hi - lo) * i / (n - 1), { sp: 300 + d * 12, amp: 54, w: 2.4, ph: i * 1.3 }); break; }
        case 'swarm': for (let i = 0; i < 8 + Math.min(4, d); i++) { const top = i % 2 === 0; q(i * 0.17, 'dart', X, top ? by(0.1 + ev.a * 0.15) : by(0.9 - ev.a * 0.15), { sp: 470 + d * 8, loop: top ? -1 : 1, turnX: 480 + (i >> 1) * 70 }); } break;
        case 'weave': { const y = by(0.35 + ev.a * 0.3), n = 3 + (d >= 3 ? 1 : 0), amp = Math.min(190, (hi - lo) * 0.3); for (let i = 0; i < n; i++) q(i * 0.55, 'weaver', X, y, { amp, w: 2.2, sp: 240 + d * 6 }); break; }
        case 'dive': { const n = 2 + (d >= 2 ? 1 : 0) + (d >= 5 ? 1 : 0); for (let i = 0; i < n; i++) q(i * 0.7, 'diver', X, by((i + (ev.a > 0.5 ? 1 : 0)) % 2 ? 0.86 : 0.14), { st: 1.3 }); break; }
        case 'turrets': for (let i = 0; i < n0; i++) anchored('turret', i, 300, null); break;
        case 'pods': for (let i = 0; i < n0; i++) anchored('pod', i, 240, { cool: 1.5 + i * 0.6 }); break;
        case 'lobbers': for (let i = 0; i < n0; i++) { const tx = g.dist + X + 80 + i * 340; if (floorAt(tx) > H) q(i * 0.5, 'weaver', X, by(0.5), { amp: 120, w: 2.2, sp: 250 }); else spawn('lobber', X + 200, 0, { wx: tx, cool: 1.4 + i * 0.7 }); } break;
        case 'rocks': for (let i = 0; i < n0 + 1; i++) q(i * 0.8, 'rock', X + 30, by(r()), { sp: 150 + r() * 90, vy: (r() - 0.5) * 60, spin: (r() - 0.5) * 1.2, v: i % 3, big: true, rot: r() * 6 }); break;
        case 'carrier': q(0, 'carrier', X, by(0.25 + ev.a * 0.5), null); break;
        case 'bruiser': q(0, 'bruiser', W + 160, by(0.3 + ev.a * 0.4), { cool: 1.2 }); break;
        case 'mines': for (let i = 0; i < n0 + 1; i++) q(i * 0.35, 'mine', X + r() * 120, by(r()), { sp: 110 + r() * 50, vy: (r() - 0.5) * 40 }); break;
        case 'snipers': for (let i = 0; i < (ev.n || 1); i++) q(i * 0.9, 'sniper', X, by(i ? 0.8 : 0.2), { tx: W - 170 - i * 90 }); break;
        case 'aegis': for (let i = 0; i < (ev.n || 1); i++) q(i * 0.6, 'aegis', X, by(ev.n > 1 ? 0.25 + i * 0.5 : 0.3 + ev.a * 0.4), { tx: W - 340 - i * 70, armor: true }); break;
        case 'splitters': for (let i = 0; i < (ev.n || 1); i++) q(i * 0.9, 'splitter', X, by(0.25 + ((ev.a + i * 0.45) % 1) * 0.5), {}); break;
        case 'gnats': { const y = by(0.2 + ev.a * 0.6); for (let i = 0; i < (ev.n || 8); i++) q(i * 0.09, 'gnat', X, y + (r() - 0.5) * 120, { sp: 400 + r() * 80, amp: 50 + r() * 60, w: 3 + r() * 2, ph: r() * 6 }); break; }
        case 'spinner': q(0, 'spinner', X, by(0.3 + ev.a * 0.4), {}); break;
        case 'flank': for (let i = 0; i < n0; i++) { const y = by(i ? 0.8 : 0.2); zone('edge', { x: 0, y, warn: 1.2 + i * 0.3, dur: 0.05 }); q(1.2 + i * 0.3, 'flanker', -80, y, {}); } break;
        case 'icicles': for (let i = 0; i < (ev.n || 4); i++) { const tx = g.dist + X + i * 150 + r() * 50; if (ceilAt(tx) > 0) spawn('icicle', X + 200, 0, { wx: tx }); } break;
        case 'tendrils': for (let i = 0; i < n0; i++) { let side = (i + (ev.a > 0.5 ? 1 : 0)) % 2; const tx = g.dist + X + 80 + i * 280; if (side ? ceilAt(tx) < 0 : floorAt(tx) > H) side = 1 - side; if (!(side ? ceilAt(tx) < 0 : floorAt(tx) > H)) spawn('vine', X + 200, 0, { wx: tx, side }); } break;
        case 'storm': g.storm = ev.dur || 7; g.stormT = 1.2; if (!demo) pops.add(W / 2, 250, 'STORM FRONT', g.S.accent, 38); break;
        case 'gust': g.gust = ev.dir || 1; g.gustT = 3.8; if (!demo) pops.add(W / 2, 250, 'CROSSWIND', g.S.accent, 38); break;
        case 'flares': for (let i = 0; i < n0; i++) flare(g.dist + W * (0.4 + r() * 0.7) + i * 150, i * 0.5); break;
        case 'gate': g.gates.push({ wx: g.dist + X + 40, per: 3.3, ph: ev.ph || 0, t0: g.t, on: false }); break;
        case 'wells': for (let i = 0; i < (ev.n || 1); i++) g.wells.push({ wx: g.dist + X + 220 + i * 560, y: by((i + (ev.a > 0.5 ? 1 : 0)) % 2 ? 0.72 : 0.28), rot: r() * 6 }); if (g.sec === 7 && !g.wellSaid) { g.wellSaid = true; say('lancer-wing-well'); } break;
        case 'cp': checkpoint(ev); break;
        case 'mid': g.pend = ev.id; g.warnT = 1.5; holdOn(); if (MIDSAY[ev.id]) say(MIDSAY[ev.id]); break;
        case 'boss': g.pend = ev.id; g.warnT = 2.6; holdOn(); banner.show('WARNING', BOSSES[ev.id].name + ' inbound', C.hurt, 2.4); say('lancer-wing-boss'); break;
      }
    }
    function dropCapsule(x, y) {
      const need = [];
      if (p.power < 4) need.push('P', 'P', 'P');
      if (p.hull < p.hull0 || (g.aegisT && !p.shield)) need.push('S', 'S');
      if (p.bombs < g.bombs0) need.push('B');
      need.push('C');
      g.caps.push({ x, y, y0: clamp(y, bandLo(x) + 70, bandHi(x) - 70), t: 0, kind: need[Math.floor(rand(need.length))] });
    }
    function dmgEnt(e, d, x, y, pierce) {
      if (e.dead) return false;
      if (e.kind === 'plate' || (e.armor && !pierce)) {
        if (g.hitSnd <= 0) { g.hitSnd = 0.07; tone({ type: 'triangle', f: 1900, f2: 1300, dur: 0.04, vol: 0.05, pan: pan(x) }); }
        sparks(x, y, '#cfe8ff', 2, 240, 0.2); return false;
      }
      e.hp -= d; e.flash = 0.07;
      if (e.hp <= 0) destroy(e);
      else { sparks(x, y, '#ffd9a0', 1, 260, 0.2); if (g.hitSnd <= 0) { g.hitSnd = 0.06; tone({ type: 'square', f: 260, f2: 120, dur: 0.05, vol: 0.06, pan: pan(x) }); } }
      return true;
    }
    function destroy(e) {
      if (e.dead) return;
      e.dead = true;
      const K = KIND[e.kind];
      if (e.count) { g.kills++; g.sessKills++; }
      g.chain++; g.chainT = 3; g.mult = Math.min(8, 1 + Math.floor(g.chain / 5));
      if (K[2]) { addScore(K[2] * g.mult); if (K[2] >= 150 && !demo) pops.add(e.x, e.y - e.r - 6, fmt(Math.round(K[2] * g.mult * g.D.sc)), '#ffe9c0', K[4] >= 3 ? 44 : 28); }
      boom(e.x, e.y, K[4], e.kind === 'icicle' || (e.kind === 'pod' && g.S.pod === 'ice') ? '#bfeaff' : e.kind === 'vine' || (e.kind === 'pod' && g.S.pod === 'bio') ? '#c8f08a' : '#ffc070');
      for (let i = 0; i < K[3]; i++) shard(e.x + rand(-e.r, e.r) * 0.6, e.y + rand(-e.r, e.r) * 0.6);
      if (e.kind === 'carrier') dropCapsule(e.x, e.y);
      else if (e.kind === 'rock' && e.big) for (const s of [-1, 1]) spawn('pebble', e.x, e.y + s * 16, { sp: 200 + rand(80), vy: s * (60 + rand(80)), spin: rand(-2, 2), v: (e.v + (s > 0 ? 1 : 2)) % 3, rot: rand(6) });
      else if (e.kind === 'splitter') for (let i = 0; i < 3; i++) spawn('spark', e.x, e.y, { ang: Math.PI + (i - 1) * 1.1, sp: 320 });
      else if (e.kind === 'pod') {
        if (g.S.pod === 'ice') for (let i = 0; i < 8; i++) bullet(e.x, e.y, i * TAU / 8 + 0.39, 230, 4);
        else if (g.S.pod === 'yard') { ring(e.x, e.y, '#ffb86a', 230, 0.45, 9); for (const o of g.ents) if (!o.dead && o !== e && Math.hypot(o.x - e.x, o.y - e.y) < 230) dmgEnt(o, 30, o.x, o.y, true); }
      } else if ((e.kind === 'gen' || e.kind === 'arm') && g.boss) { g.boss.guards--; if (e.kind === 'gen' && g.boss.guards <= 0) g.boss.hp = 0; }
    }
    function updEnt(e, dt) {
      e.t += dt; if (e.flash > 0) e.flash -= dt;
      const rate = g.D.rate, on = e.x < W - 30 && e.x > 60;
      switch (e.kind) {
        case 'dart':
          if (e.turned) e.x += e.sp * dt;
          else if (e.loop && e.x < e.turnX) { e.ang += e.loop * 2.7 * dt; if (Math.abs(e.ang - Math.PI) >= Math.PI) e.turned = true; e.x += Math.cos(e.ang) * e.sp * dt; e.y += Math.sin(e.ang) * e.sp * dt; }
          else { e.x -= e.sp * dt; if (e.amp) e.y = e.y0 + Math.sin(e.t * e.w + e.ph) * e.amp; }
          e.cool -= dt * rate;
          if (e.cool <= 0 && on && e.x > p.x + 180 && !e.turned) { e.cool = 2.6 + rand(1.6); if (g.sec > 0 || chance(0.5)) { bullet(e.x - 24, e.y, aim(e.x, e.y), 330); muzzle(e.x - 26, e.y); fireSnd(e.x); } }
          if (e.x < -90 || (e.turned && e.x > W + 130) || e.y < -90 || e.y > H + 90) e.dead = e.gone = true;
          break;
        case 'weaver':
          e.x -= e.sp * dt; e.y = e.y0 + Math.sin(e.t * e.w) * e.amp; e.cool -= dt * rate;
          if (e.cool <= 0 && on && e.x > p.x + 120) { e.cool = 2.1; const a = aim(e.x, e.y); bullet(e.x - 30, e.y - 24, a - 0.07, 340); bullet(e.x - 30, e.y + 24, a + 0.07, 340); muzzle(e.x - 40, e.y); fireSnd(e.x); }
          if (e.x < -90) e.dead = e.gone = true;
          break;
        case 'diver':
          if (e.state === 0) { e.x = damp(e.x, W - 170, 4, dt); e.y += clamp(p.y - e.y, -1, 1) * 110 * dt; e.st -= dt; if (e.st <= 0) { e.state = 1; e.vx = -1150 - g.sec * 30; e.vy = clamp((p.y - e.y) * 1.3, -280, 280); sfx.dash(); } }
          else { e.x += e.vx * dt; e.y += e.vy * dt; if (Math.random() < dt * 40) fxAdd(5, e.x + 50, e.y, 0, 0, 0.25, 40, 0, '#ff8a5a'); if (e.x < -120) e.dead = e.gone = true; }
          break;
        case 'turret': {
          e.x = e.wx - g.dist; e.y = e.side ? ceilAt(e.wx) + 20 : floorAt(e.wx) - 20;
          let a = Math.atan2(p.y - e.y, p.x - e.x);
          if (e.side) a = a < 0 ? (a < -Math.PI / 2 ? Math.PI - 0.15 : 0.15) : clamp(a, 0.15, Math.PI - 0.15);
          else a = a > 0 ? (a > Math.PI / 2 ? -Math.PI + 0.15 : -0.15) : clamp(a, -Math.PI + 0.15, -0.15);
          e.ga = a; e.cool -= dt * rate;
          if (e.cool <= 0 && on) { e.cool = 2.3; const bx = e.x + Math.cos(a) * 46, byy = e.y + (e.side ? 6 : -6) + Math.sin(a) * 46; bullet(bx, byy, a, 350); if (g.sec >= 3) bullet(bx, byy, a, 300); muzzle(bx, byy); fireSnd(e.x); }
          if (e.x < -100) e.dead = e.gone = true;
          break;
        }
        case 'lobber':
          e.x = e.wx - g.dist; e.y = floorAt(e.wx) - 32; e.cool -= dt * rate;
          if (e.cool <= 0 && on && e.x > p.x - 100) {
            e.cool = 2.7; const T = 1.35, gr = 620, b = bullet(e.x - 26, e.y - 40, 0, 0, 2);
            if (b) { b.vx = (p.x - b.x) / T; b.vy = (p.y - b.y) / T - gr * T / 2; b.g = gr; }
            muzzle(e.x - 28, e.y - 44, C.violet); fireSnd(e.x, true);
          }
          if (e.x < -100) e.dead = e.gone = true;
          break;
        case 'pod':
          e.x = e.wx - g.dist; e.y = e.side ? ceilAt(e.wx) + 28 : floorAt(e.wx) - 28; e.cool -= dt * rate;
          if (g.S.pod === 'bio' && e.cool <= 0 && on) { e.cool = 3; for (let i = 0; i < 5; i++) { const b = bullet(e.x, e.y + (e.side ? 20 : -20), (e.side ? 1 : -1) * (Math.PI / 2 + (i - 2) * 0.32) , 170 + rand(110), 3); if (b) b.drag = 0.9; } ring(e.x, e.y, C.spore, 80, 0.4, 4); }
          if (e.x < -100) e.dead = e.gone = true;
          break;
        case 'icicle':
          if (e.state < 2) { e.x = e.wx - g.dist; e.y = ceilAt(e.wx) + 56; if (e.state === 0 && e.x - p.x < 330 && e.x > p.x - 60) { e.state = 1; e.st = 0.6; } else if (e.state === 1) { e.st -= dt; if (e.st <= 0) { e.state = 2; e.vy = 60; tone({ type: 'triangle', f: 1600, f2: 500, dur: 0.18, vol: 0.07, pan: pan(e.x) }); } } }
          else { e.x -= g.speed * dt; e.vy += 1500 * dt; e.y += e.vy * dt; if (e.y > floorAt(g.dist + e.x) - 30 || e.y > H + 80) { e.dead = e.gone = true; boom(e.x, e.y, 1, '#bfeaff', true); } }
          if (e.x < -100) e.dead = e.gone = true;
          break;
        case 'vine': {
          e.x = e.wx - g.dist;
          const base = e.side ? ceilAt(e.wx) : floorAt(e.wx), gap = Math.abs(floorAt(e.wx) - Math.max(TOP, ceilAt(e.wx))), want = e.x < W - 60 ? Math.min(gap * 0.56, 420) : 0;
          e.len = Math.min(want, e.len + dt * 260); e.h2 = e.len / 2; e.y = base + (e.side ? 1 : -1) * e.len / 2; e.base = base;
          if (e.x < -100) e.dead = e.gone = true;
          break;
        }
        case 'rock': case 'pebble': {
          e.x -= e.sp * dt; e.y += e.vy * dt; e.rot += e.spin * dt;
          const tx = g.dist + e.x; if (e.y > Math.min(H + 60, floorAt(tx)) - e.r && e.vy > 0) e.vy = -e.vy; else if (e.y < Math.max(-60, ceilAt(tx)) + e.r && e.vy < 0) e.vy = -e.vy;
          if (e.x < -110) e.dead = e.gone = true;
          break;
        }
        case 'carrier': e.x -= 190 * dt; e.y = e.y0 + Math.sin(e.t * 1.6) * 50; if (e.x < -90) e.dead = e.gone = true; break;
        case 'bruiser':
          if (e.state === 0) { e.x = damp(e.x, W - 270, 2.2, dt); if (e.x < W - 250) e.state = 1; }
          else if (e.state === 1) { e.y = damp(e.y, clamp(p.y, bandLo(e.x) + 110, bandHi(e.x) - 110), 0.7, dt); if (e.t > 15) e.state = 2; }
          else { e.x -= 250 * dt; if (e.x < -160) e.dead = e.gone = true; }
          e.cool -= dt * rate;
          if (e.cool <= 0 && on) { e.n++; e.cool = 1.9; if (e.n % 3 === 0) { for (let k = 0; k < 9; k++) bullet(e.x - 70, e.y, Math.PI - 0.96 + k * 0.24, 270); } else fan(e.x - 76, e.y, 5, 0.17, 330); muzzle(e.x - 80, e.y); fireSnd(e.x, true); }
          break;
        case 'mine':
          e.x -= e.sp * dt; e.y += e.vy * dt; e.rot += dt * 0.8;
          if (e.state === 0) { if (Math.hypot(p.x - e.x, p.y - e.y) < 230 && p.alive) { e.state = 1; e.st = 0.8; } }
          else { e.st -= dt; if (e.st <= 0) { e.dead = e.gone = true; boom(e.x, e.y, 2, C.rose); for (let i = 0; i < 10; i++) bullet(e.x, e.y, i * TAU / 10, 250); } }
          if (e.x < -90) e.dead = e.gone = true;
          break;
        case 'sniper':
          if (e.state === 0) { e.x = damp(e.x, e.tx, 3, dt); if (e.x < e.tx + 20) { e.state = 1; e.st = 0.7; } }
          else if (e.state === 1) { e.st -= dt * rate; if (e.st <= 0) { e.state = 2; e.zone = zone('beam', { owner: e, y: e.y, h: 22, warn: 1.25, lock: 0.32, dur: 0.3, ox: 66 }); } }
          else if (e.state === 2) { const z = e.zone; if (z.t < z.warn - z.lock) e.y += clamp(p.y - e.y, -1, 1) * Math.min(230, Math.abs(p.y - e.y) * 6) * dt; if (z.dead) { e.n++; e.state = e.n >= 3 ? 3 : 1; e.st = 1.9; } }
          else { e.x += 320 * dt; if (e.x > W + 120) e.dead = e.gone = true; }
          break;
        case 'aegis': {
          if (e.t < 17) e.x = damp(e.x, e.tx, 2.6, dt); else { e.x -= 240 * dt; if (e.x < -90) e.dead = e.gone = true; }
          e.y = e.y0 + Math.sin(e.t * 1.1) * 60;
          const cyc = e.t % 4.2, was = e.armor; e.armor = cyc < 2.6 || e.t >= 17; e.open = damp(e.open, e.armor ? 0 : 1, 9, dt);
          if (!e.armor && on) { const q = Math.floor((cyc - 2.6) / 0.55); if (was) e.n = -1; if (q > e.n && q < 2) { e.n = q; fan(e.x - 40, e.y, 3, 0.2, 330); muzzle(e.x - 44, e.y); fireSnd(e.x); } }
          break;
        }
        case 'splitter':
          e.x -= 170 * dt; e.y = e.y0 + Math.sin(e.t * 1.3) * 70; e.rot += dt * 0.6; e.cool -= dt * rate;
          if (e.cool <= 0 && on && e.x > p.x + 150) { e.cool = 2.6; bullet(e.x - 30, e.y, aim(e.x, e.y), 320); muzzle(e.x - 32, e.y); fireSnd(e.x); }
          if (e.x < -90) e.dead = e.gone = true;
          break;
        case 'spark': {
          if (e.t < 2.4) { const want = aim(e.x, e.y); let da = want - e.ang; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU; e.ang += clamp(da, -2.4 * dt, 2.4 * dt); }
          e.x += Math.cos(e.ang) * e.sp * dt; e.y += Math.sin(e.ang) * e.sp * dt;
          if (e.t > 7 || e.x < -60 || e.x > W + 200 || e.y < -60 || e.y > H + 60) e.dead = e.gone = true;
          break;
        }
        case 'gnat': e.x -= e.sp * dt; e.y0 += clamp(p.y - e.y0, -1, 1) * 55 * dt; e.y = e.y0 + Math.sin(e.t * e.w + e.ph) * e.amp; if (e.x < -60) e.dead = e.gone = true; break;
        case 'spinner':
          e.x -= 105 * dt; e.y = e.y0 + Math.sin(e.t * 0.8) * 40; e.rot += 1.7 * dt; e.cool -= dt * rate;
          if (e.cool <= 0 && on && e.t % 3.6 < 2) { e.cool = 0.25; for (let i = 0; i < 3; i++) { const a = e.rot + i * TAU / 3 - Math.PI / 2; bullet(e.x + Math.cos(a) * 44, e.y + Math.sin(a) * 44, a, 215); } fireSnd(e.x); }
          if (e.x < -90) e.dead = e.gone = true;
          break;
        case 'flanker':
          if (e.state === 0) { e.x += 660 * dt; if (e.x > W * 0.66) { e.state = 1; e.cool = 0.5; } }
          else { e.x -= 230 * dt; e.y = e.y0 + Math.sin(e.t * 2) * 40; e.cool -= dt * rate; if (e.cool <= 0 && e.x > p.x + 120) { e.cool = 1.6; const a = aim(e.x, e.y); bullet(e.x - 30, e.y, a - 0.08, 340); bullet(e.x - 30, e.y, a + 0.08, 340); muzzle(e.x - 34, e.y); fireSnd(e.x); } if (e.x < -100) e.dead = e.gone = true; }
          break;
        case 'gen': { const b = g.boss; if (!b) { e.dead = e.gone = true; break; } e.x = b.x - 150; e.cool -= dt * rate; if (e.cool <= 0 && b.state !== 'enter') { e.cool = 3.4; for (let i = 0; i < 8; i++) bullet(e.x, e.y, i * TAU / 8 + e.t, 200); ring(e.x, e.y, C.rose, 90, 0.3, 4); fireSnd(e.x, true); } break; }
        case 'arm': {
          const b = g.boss; if (!b) { e.dead = e.gone = true; break; }
          e.x = b.x - 36; e.y = b.y + e.side * 200; const a = Math.atan2(p.y - e.y, p.x - e.x); e.ga = (a > 0 ? Math.max(a, Math.PI * 0.74) : Math.min(a, -Math.PI * 0.74));
          e.cool -= dt * rate;
          if (e.cool <= 0 && b.state !== 'enter' && b.state !== 'shift') { e.n++; if (e.n % 4 === 3) e.cool = 2.2; else e.cool = 0.16; bullet(e.x + Math.cos(e.ga) * 80, e.y + Math.sin(e.ga) * 80, e.ga, 520, 5); muzzle(e.x + Math.cos(e.ga) * 84, e.y + Math.sin(e.ga) * 84, C.amber); fireSnd(e.x); }
          break;
        }
        case 'plate': { const b = g.boss; if (!b || b.state === 'dying') { e.dead = e.gone = true; break; } e.ang += (b.ph ? 1.5 : 0.95) * dt; e.x = b.x + Math.cos(e.ang) * 214; e.y = b.y + Math.sin(e.ang) * 214; break; }
      }
    }

    /* ---------- wardens and set pieces ---------- */
    function spawnBoss(id) {
      const d = BOSSES[id], lo = bandLo(W - 300), hi = bandHi(W - 300), cy = (lo + hi) / 2;
      const hp = Math.round(d.hp * g.D.hp * (demo ? 0.55 : 1));
      const b = g.boss = { id, d, spr: big(d.spr), x: W + d.rx + 140, y: cy, hp, hp0: hp, ph: 0, state: 'enter', st: 0, n: 0, pi: 0, flash: 0, t: 0, tx: d.wall ? W - 96 : W - d.rx - 150, ty: cy, guards: 0, rot: 0, gapY: cy, acc: 0, own: false, back: false, lane: 2, shake: 0 };
      if (d.plates) for (let i = 0; i < d.plates; i++) spawn('plate', b.x, b.y, { ang: i * TAU / d.plates });
      if (d.arms) for (const s of [-1, 1]) { spawn('arm', b.x, b.y, { side: s }); b.guards++; }
      if (d.gens) for (let i = 0; i < d.gens; i++) { spawn('gen', b.x, lerp(lo + 130, hi - 130, i / (d.gens - 1)), {}); b.guards++; }
    }
    const at = (b, k, t) => b.n === k && b.st >= t && (b.n++, true);
    const PAT = {
      fan(b) { const d = b.d, mx = b.x - d.rx * 0.72; for (let k = 0; k < 3; k++) if (at(b, k, 0.3 + k * 0.6)) { fan(mx, b.y, 5 + b.ph * 2, 0.15, 335, 0); muzzle(mx, b.y); fireSnd(b.x, true); } return b.st > 2.1; },
      ring(b) { const d = b.d, cx = b.x + d.core[0], cy = b.y + d.core[1]; for (let k = 0; k < 2; k++) if (at(b, k, 0.35 + k * 0.7)) { const n = 16 + b.ph * 4; for (let i = 0; i < n; i++) bullet(cx, cy, i * TAU / n + k * 0.2, 250); ring(cx, cy, C.rose, 140, 0.35, 6); fireSnd(b.x, true); } return b.st > 1.9; },
      spiral(b, dt) { const d = b.d, cx = b.x + d.core[0], cy = b.y + d.core[1]; if (b.st > 0.3 && b.st < 2.7) { b.acc += dt; while (b.acc > 0.085) { b.acc -= 0.085; const arms = 2 + (b.ph > 0 ? 1 : 0); for (let i = 0; i < arms; i++) bullet(cx, cy, b.st * 2.4 + i * TAU / arms, 232); fireSnd(b.x); } } return b.st > 3; },
      curtain(b) {
        const lo = bandLo(b.x - 200) + 24, hi = bandHi(b.x - 200) - 16;
        for (let k = 0; k < 3; k++) if (at(b, k, 0.2 + k * 1.15)) { const gh = 236 - b.ph * 14; b.gapY = clamp(b.gapY + rand(-300, 300), lo + gh / 2, hi - gh / 2); for (let y = lo; y < hi; y += 56) if (Math.abs(y - b.gapY) > gh / 2) bullet(b.x - (b.d.wall ? 100 : b.d.rx * 0.5), y, Math.PI, 265); fireSnd(b.x, true); }
        return b.st > 3.3;
      },
      beam(b, dt, lo, hi) {
        const k = Math.floor(b.st / 2.5), tt = b.st - k * 2.5, cycles = 1 + (b.ph > 0 ? 1 : 0);
        if (k < cycles && at(b, k, k * 2.5 + 0.05)) zone('beam', { owner: b, y: b.y, h: 64, warn: 1.3, lock: 0.35, dur: 0.9, ox: b.d.rx * 0.8 });
        b.own = true; if (k < cycles && tt < 0.95) b.y = damp(b.y, clamp(p.y, lo, hi), 3.6, dt);
        return b.st > cycles * 2.5;
      },
      lanes(b) {
        const lo = bandLo(600) + 10, hi = bandHi(600) - 10, lh = (hi - lo) / 5;
        for (let k = 0; k < 2; k++) if (at(b, k, 0.1 + k * 2.3)) { b.lane = clamp(b.lane + (chance(0.5) ? 1 : -1) * (1 + Math.floor(rand(2))), 0, 4); const free2 = b.ph === 0 ? (b.lane < 4 ? b.lane + 1 : b.lane - 1) : -1; for (let i = 0; i < 5; i++) if (i !== b.lane && i !== free2) zone('lane', { y: lo + (i + 0.5) * lh, h: lh - 16, warn: 1.3, dur: 0.75 }); }
        return b.st > 4.8;
      },
      minions(b) { if (at(b, 0, 0.3)) for (let i = 0; i < 5; i++) g.queue.push({ t: i * 0.18, kind: 'dart', x: b.x - b.d.rx * 0.6, y: b.y + (i - 2) * 36, o: { sp: 430, loop: i % 2 ? 1 : -1, turnX: 500 + i * 60 } }); return b.st > 1.4; },
      gnats(b) { if (at(b, 0, 0.3)) for (let i = 0; i < 10; i++) g.queue.push({ t: i * 0.08, kind: 'gnat', x: b.x - b.d.rx * 0.5, y: b.y + rand(-60, 60), o: { sp: 380 + rand(90), amp: 50 + rand(70), w: 3 + rand(2), ph: rand(6) } }); return b.st > 1.3; },
      mortar(b, dt, lo, hi) {
        const mx = b.x - b.d.rx * 0.6, my = b.y;
        for (let k = 0; k < 5; k++) if (at(b, k, 0.3 + k * 0.42)) {
          const tx = clamp(p.x + rand(-280, 280), 140, W * 0.7), ty = clamp(p.y + rand(-170, 170), bandLo(tx) + 50, bandHi(tx) - 50), T = 1.25, s = bullet(mx, my, 0, 0, 2);
          if (s) { s.vx = (tx - mx) / T; s.vy = (ty - my) / T - 600 * T / 2; s.g = 600; s.fuse = T; zone('mark', { x: tx, y: ty, warn: T, dur: 0.05 }); }
          muzzle(mx, my, C.violet); fireSnd(b.x, true);
        }
        return b.st > 3.3;
      },
      charge(b, dt, lo, hi) {
        const d = b.d; b.own = true;
        if (b.st < 1.0) { if (at(b, 0, 0.02)) zone('charge', { owner: b, y: b.y, h: d.ry * 1.5, warn: 1.2, lock: 0.2, dur: 0.02 }); b.y = damp(b.y, clamp(p.y, lo, hi), 3.4, dt); b.x = damp(b.x, b.tx + 50, 3, dt); }
        else if (b.st < 1.2) b.shake = 1;
        else if (!b.back) { if (at(b, 1, 1.2)) { sfx.dash(); fx.shake(0.3); } b.x -= 2100 * dt; fxAdd(2, b.x + d.rx, b.y + rand(-d.ry, d.ry) * 0.6, 200, 0, 0.6, 60, 80); if (b.x < d.rx + 70) { b.back = true; fx.shake(0.45); AG.input.rumble(0.7, 0.4, 200); } }
        else { b.x = damp(b.x, b.tx, 1.9, dt); if (Math.abs(b.x - b.tx) < 24) { b.back = false; return true; } }
        return false;
      },
      dash(b, dt, lo, hi) {
        const d = b.d; b.own = true;
        if (b.st < 0.7) { if (at(b, 0, 0.02)) zone('charge', { owner: b, y: b.y, h: 84, warn: 0.85, lock: 0.15, dur: 0.02 }); b.y = damp(b.y, clamp(p.y, lo, hi), 5, dt); b.x = damp(b.x, b.tx + 40, 4, dt); }
        else if (b.st < 0.85) b.shake = 1;
        else if (!b.back) { if (at(b, 1, 0.85)) sfx.dash(); b.x -= 2700 * dt; b.acc += dt; while (b.acc > 0.035) { b.acc -= 0.035; bullet(b.x + 60, b.y, Math.PI / 2, 230, 5); bullet(b.x + 60, b.y, -Math.PI / 2, 230, 5); } fxAdd(5, b.x + 80, b.y, 0, 0, 0.3, 70, 0, '#ff6a5a'); if (b.x < 150) b.back = true; }
        else { b.x = damp(b.x, b.tx, 2.6, dt); b.y = damp(b.y, clamp(p.y, lo, hi), 1.5, dt); if (Math.abs(b.x - b.tx) < 30) { b.back = false; return true; } }
        return false;
      },
      needles(b) { const mx = b.x - b.d.rx * 0.8; for (let k = 0; k < 3; k++) if (at(b, k, 0.25 + k * 0.55)) { const a = aim(mx, b.y); for (let i = 0; i < 4; i++) bullet(mx, b.y, a + (i - 1.5) * 0.045, 540 + i * 24, 5); muzzle(mx, b.y, C.amber); fireSnd(b.x); } return b.st > 1.9; },
      rain(b, dt) { if (b.st > 0.3 && b.st < 2.6) { b.acc += dt; while (b.acc > 0.11) { b.acc -= 0.11; const x = rand(140, W - 380); bullet(x, bandLo(x) + 8, Math.PI / 2 + rand(-0.12, 0.12), 245); } } return b.st > 2.9; },
      icerain(b, dt) { if (b.st > 0.3 && b.st < 2.6) { b.acc += dt; while (b.acc > 0.075) { b.acc -= 0.075; const u = (b.st - 0.3) / 2.3, x = 160 + (b.pi % 2 ? 1 - u : u) * (W - 700) + rand(-50, 50); bullet(x, bandLo(x) + 8, Math.PI / 2, 300, 4); } } return b.st > 2.9; },
      bolts(b) { for (let k = 0; k < 4; k++) if (at(b, k, 0.2 + k * 0.5)) bolt(k < 2 ? p.x + rand(-130, 130) : rand(160, W * 0.75), 0); return b.st > 3.1; },
      flares(b) { for (let k = 0; k < 3; k++) if (at(b, k, 0.2 + k * 0.45)) flare(g.dist + (k === 0 ? p.x : rand(160, W * 0.72)), 0); return b.st > 3.3; },
      mines(b, dt, lo, hi) { if (at(b, 0, 0.3)) for (let i = 0; i < 4; i++) g.queue.push({ t: i * 0.2, kind: 'mine', x: b.x - b.d.rx * 0.6, y: clamp(b.y + (i - 1.5) * 120, lo - 60, hi + 60), o: { sp: 200 + rand(60), vy: (i - 1.5) * 26 } }); return b.st > 1.5; },
      rocks(b, dt, lo, hi) { if (at(b, 0, 0.3)) for (let i = 0; i < 3; i++) g.queue.push({ t: i * 0.3, kind: 'rock', x: b.x - b.d.rx * 0.6, y: clamp(b.y + (i - 1) * 170, lo - 40, hi + 40), o: { sp: 300 + rand(120), vy: (i - 1) * 50 + rand(-30, 30), spin: rand(-1.5, 1.5), v: i, big: true } }); return b.st > 1.6; },
      spores(b) { const d = b.d, cx = b.x + d.core[0] - 40, cy = b.y + d.core[1]; if (at(b, 0, 0.3)) { for (let i = 0; i < 14; i++) { const q = bullet(cx, cy, Math.PI + rand(-1.15, 1.15), 250 + rand(280), 3); if (q) q.drag = 0.8; } ring(cx, cy, C.spore, 160, 0.4, 6); fireSnd(b.x, true); } return b.st > 1.8; },
      pull(b, dt) {
        const d = b.d, cx = b.x + d.core[0], cy = b.y + d.core[1]; g.tug = 250;
        for (let k = 0; k < 3; k++) if (at(b, k, 0.6 + k * 0.8)) { for (let i = 0; i < 12; i++) bullet(cx, cy, i * TAU / 12 + k * 0.26, 185, 2); fireSnd(b.x, true); }
        if (Math.random() < dt * 60) { const a = rand(TAU), r = 500 + rand(500); fxAdd(0, cx + Math.cos(a) * r, cy + Math.sin(a) * r, -Math.cos(a) * 900, -Math.sin(a) * 900, 0.5, 3, 0, '#c8a8ff'); }
        return b.st > 3.1;
      }
    };
    function bossHit(x, y, pad) { const b = g.boss, d = b.d; if (d.wall) return x > b.x - 74 - pad; const dx = (x - b.x) / (d.rx + pad), dy = (y - b.y) / (d.ry + pad); return dx * dx + dy * dy < 1; }
    function dmgBoss(dm, x, y) {
      const b = g.boss;
      if (!b || b.state === 'enter' || b.state === 'dying' || b.state === 'flee' || b.state === 'shift') return;
      if (b.d.wall) { if (g.hitSnd <= 0) { g.hitSnd = 0.07; tone({ type: 'triangle', f: 1900, f2: 1300, dur: 0.04, vol: 0.05, pan: pan(x) }); } sparks(x, y, '#cfe8ff', 1, 240, 0.2); return; }
      if (b.guards > 0) dm *= 0.25;
      b.hp -= dm; b.flash = 0.06;
      sparks(x, y, '#ffd9a0', 1, 300, 0.22);
      if (g.hitSnd <= 0) { g.hitSnd = 0.06; tone({ type: 'square', f: 220, f2: 100, dur: 0.05, vol: 0.06, pan: pan(x) }); }
    }
    function killBoss() {
      const b = g.boss, d = b.d;
      b.hp = 0; clearBullets(true);
      for (const z of g.zones) z.dead = true;
      for (const e of g.ents) if (e.kind === 'plate' || e.kind === 'arm' || e.kind === 'gen' || e.kind === 'gnat' || e.kind === 'mine') { if (!e.dead) { boom(e.x, e.y, 2, d.col, true); e.dead = e.gone = true; } }
      g.queue.length = 0;
      addScore(d.mid ? 3000 * (g.sec + 1) : 10000 * (g.sec + 1));
      if (d.vane && d.vane < 3) { b.state = 'flee'; b.st = 0; say('lancer-rival-' + d.vane + 'x'); boom(b.x + 60, b.y, 2, C.hurt); }
      else { b.state = 'dying'; b.st = 0; b.acc = 0; if (d.vane) say('lancer-rival-3x'); fx.hitstop(0.12); }
      if (!demo) pops.add(b.x - 60, b.y - d.ry - 30, fmt(Math.round((d.mid ? 3000 : 10000) * (g.sec + 1) * g.D.sc)), C.gold, 52);
    }
    function bossDone() {
      const d = g.boss.d;
      g.boss = null;
      if (d.mid) { holdOff(); return; }
      g.phase = 'clear'; g.phaseT = 0;
      if (!demo) { banner.show('SECTOR CLEAR', g.S.name, g.S.accent, 3); sfx.clear(); }
    }
    function updBoss(dt) {
      const b = g.boss, d = b.d;
      b.t += dt; b.st += dt; if (b.flash > 0) b.flash -= dt;
      b.shake = Math.max(0, b.shake - dt * 4);
      const ry = Math.min(d.ry, 150), lo = bandLo(b.tx) + ry + 14, hi = Math.max(lo + 10, bandHi(b.tx) - ry - 14), cy = (lo + hi) / 2;
      if (b.state === 'dying') {
        const end = d.mid ? 1.3 : 2.8;
        b.acc += dt; b.x += 30 * dt; b.y += 24 * dt; b.shake = 1;
        while (b.acc > 0.11) { b.acc -= 0.11; const a = rand(TAU), q = Math.sqrt(rand(1)); boom(b.x + Math.cos(a) * d.rx * q * (d.wall ? 0.6 : 1), b.y + Math.sin(a) * d.ry * q, chance(0.3) ? 3 : 2, d.col, !chance(0.3)); }
        if (b.st > end) {
          boom(b.x, b.y, 4, d.col); boom(b.x - d.rx * 0.5, b.y, 3, '#ffffff', true); boom(b.x + d.rx * 0.4, b.y + d.ry * 0.3, 3, d.col, true);
          ring(b.x, b.y, '#ffffff', 900, 0.8, 14); fx.flash('#ffffff', 0.45); fx.shake(1); AG.input.rumble(1, 1, 700);
          for (let i = 0; i < (d.mid ? 16 : 40); i++) shard(b.x + rand(-d.rx, d.rx) * 0.7, b.y + rand(-ry, ry) * 0.8);
          if (d.mid && !d.vane) dropCapsule(b.x - 60, b.y);
          bossDone();
        }
        return;
      }
      if (b.state === 'flee') {
        b.x += (200 + b.st * 900) * dt; b.y -= 160 * dt;
        if (Math.random() < dt * 30) fxAdd(2, b.x + 60, b.y, -80, rand(-30, 30), 0.9, 40, 70);
        if (b.x > W + 320) { dropCapsule(W - 200, clamp(b.y + 200, bandLo(W - 200) + 80, bandHi(W - 200) - 80)); bossDone(); }
        return;
      }
      if (b.state === 'enter') { b.x = damp(b.x, b.tx, 2.2, dt); b.y = damp(b.y, cy, 2, dt); if (Math.abs(b.x - b.tx) < 14) { b.state = 'idle'; b.st = 0; } return; }
      if (b.hp <= 0) { killBoss(); return; }
      const nPh = d.phases.length;
      if (b.ph < nPh - 1 && b.hp <= b.hp0 * (1 - (b.ph + 1) / nPh)) {
        b.ph++; b.pi = 0; b.state = 'shift'; b.st = 0; b.back = false; clearBullets(true);
        for (const z of g.zones) z.dead = true;
        boom(b.x - d.rx * 0.4, b.y, 3, d.col); ring(b.x, b.y, d.col, 600, 0.6, 10);
        if (!demo) pops.add(W / 2, 250, 'PHASE ' + (b.ph + 1), d.col, 44);
        if (b.id === 'heart' && b.ph === nPh - 1) say('lancer-crucible');
      }
      b.own = false;
      if (b.state === 'idle') { if (b.st > (d.vane ? 0.45 : 0.85) / g.D.rate) { const list = d.phases[b.ph]; b.state = list[b.pi++ % list.length]; b.st = 0; b.n = 0; b.acc = 0; } }
      else if (b.state === 'shift') { b.shake = 1; if (b.st > 1.5) { b.state = 'idle'; b.st = 0; } }
      else if (PAT[b.state](b, dt, lo, hi)) { b.state = 'idle'; b.st = 0; }
      if (!b.own) {
        b.ty = d.wall ? cy : d.vane ? clamp(p.y + Math.sin(b.t * 2.3) * 130, lo, hi) : cy + Math.sin(b.t * 0.7) * (hi - lo) * 0.42;
        b.x = damp(b.x, b.tx + (d.vane ? Math.sin(b.t * 1.3) * 90 : 0), 3, dt); b.y = damp(b.y, b.ty, d.vane ? 3 : 1.6, dt);
      }
      if (d.ring) b.rot += dt * (0.5 + b.ph * 0.5);
      if (b.hp < b.hp0 * 0.5 && Math.random() < dt * (b.hp < b.hp0 * 0.25 ? 14 : 6)) fxAdd(2, b.x + rand(-d.rx, d.rx) * 0.6, b.y + rand(-ry, ry) * 0.6, -g.speed * 0.6, rand(-40, -10), 1, 36, 70);
    }

    /* ---------- one frame of flight ---------- */
    let trailAcc = 0, engAcc = 0, fgT = 1.5, coinStep = 0;
    function updPlayer(dt, ctl) {
      if (!p.alive) { p.respawn -= dt; if (p.respawn <= 0 && g.lives > 0 && g.phase === 'fly') respawn(); return; }
      if (p.inv > 0) p.inv -= dt;
      if (p.flash > 0) p.flash -= dt * 2.5;
      if (p.muzzle > 0) p.muzzle -= dt;
      if (p.bombT > 0) p.bombT -= dt;
      if (p.full > 0) p.full -= dt;
      const focus = !!(ctl.pad.x || ctl.pad.lt);
      p.focus = damp(p.focus, focus ? 1 : 0, 14, dt);
      const auto = g.phase === 'clear';
      let mx = auto ? 0 : ctl.mx, my = auto ? 0 : ctl.my; const m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; }
      const sp = 600 * g.spd * (focus ? 0.45 : 1);
      p.vx = damp(p.vx, mx * sp, 16, dt); p.vy = damp(p.vy, my * sp, 16, dt);
      let ex = 0, ey = g.S.pull || 0;
      if (g.gustT > 0) ey += g.gust * 210 * Math.min(1, g.gustT, 3.8 - g.gustT + 0.3);
      if (g.tug) { ex += g.tug; g.tug = 0; }
      for (const w of g.wells) { const dx = w.wx - g.dist - p.x, dy = w.y - p.y, d = Math.hypot(dx, dy); if (d < 380 && d > 1) { const f = 330 * (1 - d / 380); ex += dx / d * f; ey += dy / d * f; if (d < 34) hurt(); } }
      p.x += (p.vx + ex) * dt; p.y += (p.vy + ey) * dt;
      if (auto) { p.x += (g.phaseT > 2 ? 1400 : 60) * dt; p.y = damp(p.y, (bandLo(p.x) + bandHi(p.x)) / 2, 1.5, dt); }
      else p.x = clamp(p.x, X0, g.boss && g.boss.d.wall ? Math.min(X1, g.boss.x - 220) : X1);
      p.tilt = damp(p.tilt, clamp(p.vy / 600, -1, 1) * 0.16, 10, dt);
      // terrain: the hull scrapes, the ship is pushed back out
      if (!auto) {
        const tx = g.dist + p.x, fl = Math.min(floorAt(tx) - 17, floorAt(tx + 38) - 10, floorAt(tx - 30) - 13), ce = Math.max(ceilAt(tx) + 17, ceilAt(tx + 38) + 10, ceilAt(tx - 30) + 13);
        if (fl < BOT && p.y > fl) { p.y = fl; if (p.vy > 0) p.vy = -160; if (p.inv <= 0) { sparks(p.x, p.y + 16, '#ffd9a0', 10, 420, 0.4); hurt(); } }
        if (ce > TOP && p.y < ce) { p.y = ce; if (p.vy < 0) p.vy = 160; if (p.inv <= 0) { sparks(p.x, p.y - 16, '#ffd9a0', 10, 420, 0.4); hurt(); } }
        p.y = clamp(p.y, TOP, BOT);
      }
      if (!p.alive) return;
      // aegis
      if (g.aegisT && !p.shield) { p.shieldT -= dt; if (p.shieldT <= 0) { p.shield = true; ring(p.x, p.y, '#8fdcff', 110, 0.35, 4); tone({ type: 'triangle', f: 700, f2: 1400, dur: 0.14, vol: 0.08 }); } }
      // guns
      p.cool -= dt;
      if (!auto) {
        if (ctl.hit.lb || ctl.hit.rb) { if (owned.length > 1) { p.gun = (p.gun + (ctl.hit.rb ? 1 : owned.length - 1)) % owned.length; save.gun = owned[p.gun]; sfx.tick(1500); pops.add(p.x + 40, p.y - 60, GUNS[owned[p.gun]].name, GUNCOL[owned[p.gun]], 28); } }
        if (ctl.pad.a && p.cool <= 0) fireGun();
        const lanceBtn = !!(ctl.pad.rt || ctl.pad.y || ctl.rt > 0.4);
        if (p.lanceT <= 0) {
          if (lanceBtn && (p.energy >= 0.2 || p.charge > 0)) {
            if (p.charge === 0) tone({ type: 'sine', f: 200, f2: 900, dur: 0.9, vol: 0.07 });
            p.charge = Math.min(p.energy, p.charge + dt * 0.95 * ship.lance);
            if (Math.random() < dt * 50) { const a = rand(TAU); fxAdd(0, p.x + 62 + Math.cos(a) * 60, p.y + Math.sin(a) * 60, -Math.cos(a) * 320, -Math.sin(a) * 320, 0.2, 2.5, 0, C.lance); }
          } else if (p.charge > 0) { if (p.charge >= 0.2) fireLance(p.charge); else p.charge = 0; }
          else if (lanceBtn && (ctl.hit.rt || ctl.hit.y)) tone({ type: 'square', f: 160, f2: 120, dur: 0.08, vol: 0.06 });
        }
        if (ctl.hit.b && p.bombs > 0 && p.bombT <= 0) bomb();
      }
      if (p.lanceT > 0) {
        p.lanceT -= dt;
        const lv = save.up.lance, hw = 24 + lv * 8, dps = (230 + lv * 55) * ship.lance * (0.7 + p.lanceP * 0.6), x0 = p.x + 50;
        const lanes = lv >= 3 ? [[0, hw, 1], [-84, hw * 0.5, 0.4], [84, hw * 0.5, 0.4]] : [[0, hw, 1]];
        for (const L of lanes) {
          const y = p.y + L[0];
          for (const e of g.ents) if (!e.dead && e.x > x0 - e.r && e.x < W + 40 && Math.abs(e.y - y) < L[1] + (e.h2 || e.r)) dmgEnt(e, dps * L[2] * dt, Math.max(x0, e.x - e.r), y + rand(-8, 8), true);
          if (g.boss && (bossHit(g.boss.x, y, L[1]) || (Math.abs(g.boss.y - y) < g.boss.d.ry + L[1] && g.boss.x > x0))) dmgBoss(dps * L[2] * dt, g.boss.x - (g.boss.d.wall ? 74 : g.boss.d.rx * 0.8), y + rand(-10, 10));
          for (let i = nB - 1; i >= 0; i--) { const b = B[i]; if (b.x > x0 && Math.abs(b.y - y) < L[1] + 8 + lv * 8) { fxAdd(5, b.x, b.y, 0, 0, 0.2, 26, 0, C.lance); B[i] = B[--nB]; B[nB] = b; } }
        }
        fx.shake(0.04);
      }
      // drones trail the ship's path, or tuck in ahead while focusing
      trailAcc += dt; while (trailAcc > 1 / 60) { trailAcc -= 1 / 60; hx[hi] = p.x; hy[hi] = p.y; hi = (hi + 1) % HN; }
      for (let i = 0; i < nDrone; i++) { const fxo = i === 2 ? 86 : 26, fyo = i === 0 ? -50 : i === 1 ? 50 : 0, tx = lerp(droneX(i), p.x + fxo, p.focus), ty = lerp(droneY(i) + (i % 2 ? 26 : -26), p.y + fyo, p.focus); drones[i].x = damp(drones[i].x, tx, 18, dt); drones[i].y = damp(drones[i].y, ty, 18, dt); }
      engAcc += dt; while (engAcc > 0.028) { engAcc -= 0.028; for (const e of ship.eng) fxAdd(5, p.x + e[0] - 8, p.y + e[1], -260 - rand(120), rand(-14, 14), 0.2 + rand(0.1), 20 * e[2], 0, '#6fc8ff'); if (p.hull === 1 && chance(0.4)) fxAdd(2, p.x - 30, p.y, -200, rand(-40, 10), 0.7, 22, 50); }
    }
    function updShots(dt) {
      for (let i = nS - 1; i >= 0; i--) {
        const s = SH[i]; s.t += dt;
        let kill = false;
        if (s.k === 3) {
          if (!s.tg || s.tg.dead) { let best = 1e9; s.tg = null; for (const e of g.ents) { if (e.dead || e.kind === 'plate' || e.x > W + 20 || e.x < 0) continue; const dd = Math.abs(e.x - s.x) + Math.abs(e.y - s.y) * 1.4 + (e.x < s.x ? 500 : 0); if (dd < best) { best = dd; s.tg = e; } } }
          let tx = s.x + 300, ty = s.y; if (s.tg) { tx = s.tg.x; ty = s.tg.y; } else if (g.boss && g.boss.state !== 'enter') { tx = g.boss.x; ty = g.boss.y; }
          const want = Math.atan2(ty - s.y, tx - s.x), cur = Math.atan2(s.vy, s.vx); let da = want - cur; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
          const na = cur + clamp(da, -7 * dt, 7 * dt), v = Math.min(1100, 760 + s.t * 900); s.vx = Math.cos(na) * v; s.vy = Math.sin(na) * v;
          s.x += s.vx * dt; s.y += s.vy * dt; if (s.t > 1.8) kill = true;
        } else if (s.k === 4) { s.x += s.vx * dt; s.y = s.y0 + Math.sin(s.t * 9) * s.amp; }
        else { s.x += s.vx * dt; s.y += s.vy * dt; }
        if (s.x > W + 70 || s.x < -70 || s.y < -50 || s.y > H + 50) kill = true;
        if (!kill && s.k !== 4) { const tx = g.dist + s.x; if (s.y > floorAt(tx) || s.y < ceilAt(tx)) { kill = true; sparks(s.x, s.y, '#ffd9a0', 2, 200, 0.18); } }
        if (!kill) {
          const pad = s.k === 4 ? 26 : 8, ents = g.ents;
          for (let j = 0; j < ents.length; j++) {
            const e = ents[j]; if (e.dead) continue;
            const dx = e.x - s.x, dy = e.y - s.y;
            if (e.h2 ? (Math.abs(dx) < e.r + pad && Math.abs(dy) < e.h2 + pad) : (dx * dx + dy * dy < (e.r + pad) * (e.r + pad))) {
              if (s.k === 2) { if (e.pid !== s.id) { e.pid = s.id; dmgEnt(e, s.dmg, s.x, s.y, true); if (e.kind === 'plate') { kill = true; break; } } }
              else { dmgEnt(e, s.dmg, s.x, s.y, false); kill = true; break; }
            }
          }
          const b = g.boss;
          if (!kill && b && bossHit(s.x, s.y, pad)) { if (s.k === 2) { if (b.pid !== s.id) { b.pid = s.id; dmgBoss(s.dmg, s.x, s.y); } if (b.d.wall) kill = true; } else { dmgBoss(s.dmg, s.x, s.y); kill = true; } }
        }
        if (kill) { SH[i] = SH[--nS]; SH[nS] = s; }
      }
    }
    function updBullets(dt) {
      if (g.nova) { for (let i = nB - 1; i >= 0; i--) { const b = B[i]; if (Math.hypot(b.x - p.x, b.y - p.y) < g.nova) { fxAdd(5, b.x, b.y, 0, 0, 0.25, 30, 0, C.rose); B[i] = B[--nB]; B[nB] = b; } } g.nova = 0; }
      const px = p.x, py = p.y, hr = ship.hit;
      for (let i = nB - 1; i >= 0; i--) {
        const b = B[i]; b.t += dt;
        if (b.g) b.vy += b.g * dt;
        if (b.drag) { const k = Math.exp(-b.drag * dt); b.vx = b.vx * k - g.speed * 0.25 * (1 - k); b.vy *= k; }
        for (let w = 0; w < g.wells.length; w++) { const q = g.wells[w], dx = q.wx - g.dist - b.x, dy = q.y - b.y, d2 = dx * dx + dy * dy; if (d2 < 90000 && d2 > 1) { const d = Math.sqrt(d2), f = 520 * (1 - d / 300) * dt; b.vx += dx / d * f; b.vy += dy / d * f; } }
        b.x += b.vx * dt; b.y += b.vy * dt;
        let kill = b.x < -40 || b.x > W + 60 || b.y < -60 || b.y > H + 60 || b.t > (b.drag ? 5.5 : 9);
        if (!kill && b.fuse > 0) { b.fuse -= dt; if (b.fuse <= 0) { kill = true; boom(b.x, b.y, 1, C.violet, true); const bx = b.x, by = b.y; B[i] = B[--nB]; B[nB] = b; for (let k = 0; k < 8; k++) bullet(bx, by, k * TAU / 8 + 0.3, 210); continue; } }
        if (!kill && !b.g) { const tx = g.dist + b.x; if (b.y > floorAt(tx) + 6 || b.y < ceilAt(tx) - 6) kill = true; }
        if (!kill && p.alive && p.inv <= 0) { const dx = b.x - px, dy = b.y - py, rr = b.r * 0.7 + hr; if (dx * dx + dy * dy < rr * rr) { kill = true; hurt(); } }
        if (kill) { B[i] = B[--nB]; B[nB] = b; }
      }
    }
    function updZones(dt) {
      for (let i = g.zones.length - 1; i >= 0; i--) {
        const z = g.zones[i]; z.t += dt;
        if (z.wx !== null) z.x = z.wx - g.dist;
        if (z.owner) { if (z.owner.dead && z.t < z.warn) z.dead = true; if (z.t < z.warn - z.lock) z.y = z.owner.y; if (z.ty === 'beam') z.x = z.owner.x - z.ox; }
        const on = z.t >= z.warn && z.t < z.warn + z.dur;
        if (on && !z.fired && !z.dead) {
          z.fired = true;
          if (z.ty === 'bolt') { g.flashBg = 1; noise({ f: 5000, f2: 300, dur: 0.35, vol: 0.3 }); tone({ type: 'sawtooth', f: 90, f2: 40, dur: 0.4, vol: 0.16 }); fx.shake(0.25); sparks(z.x, bandHi(z.x) - 10, '#fff4c8', 10, 500, 0.4); AG.input.rumble(0.4, 0.6, 120); }
          else if (z.ty === 'flare') { z.top = lerp(bandLo(z.x), bandHi(z.x), 0.16); noise({ f: 500, f2: 2400, dur: 0.6, vol: 0.2 }); fx.shake(0.2); }
          else if (z.ty === 'beam' || z.ty === 'lane') { noise({ type: 'bandpass', f: 2600, f2: 700, dur: z.dur, vol: 0.16, q: 1.4 }); tone({ type: 'sawtooth', f: 520, f2: 140, dur: 0.3, vol: 0.1 }); fx.shake(0.22); }
        }
        if (on && p.alive && !z.dead) {
          let hit = false;
          if (z.ty === 'bolt') hit = Math.abs(p.x - z.x) < z.w / 2 - 6;
          else if (z.ty === 'flare') { hit = Math.abs(p.x - z.x) < z.w / 2 - 8 && p.y > z.top; if (Math.random() < dt * 40) fxAdd(1, z.x + rand(-40, 40), rand(z.top, bandHi(z.x)), rand(-60, 60) - g.speed * 0.4, -200 - rand(200), 0.5, 50, 60); }
          else if (z.ty === 'beam') hit = Math.abs(p.y - z.y) < z.h / 2 - 2 && p.x < z.x;
          else if (z.ty === 'lane') hit = Math.abs(p.y - z.y) < z.h / 2 - 4;
          if (hit) hurt();
        }
        if (z.dead || z.t > z.warn + z.dur + 0.18) g.zones.splice(i, 1);
      }
      for (let i = g.gates.length - 1; i >= 0; i--) {
        const q = g.gates[i], x = q.wx - g.dist, cyc = ((g.t - q.t0 + q.ph) % q.per) / q.per, on = cyc >= 0.62;
        q.x = x; q.cyc = cyc;
        if (on && !q.on && x > 0 && x < W) { noise({ type: 'bandpass', f: 3000, f2: 900, dur: 0.25, vol: 0.1, q: 2, pan: pan(x) }); }
        q.on = on;
        if (on && p.alive && Math.abs(p.x - x) < 20) hurt();
        if (x < -90) g.gates.splice(i, 1);
      }
      for (let i = g.wells.length - 1; i >= 0; i--) { const w = g.wells[i]; w.rot += dt * 1.4; if (w.wx - g.dist < -400) g.wells.splice(i, 1); }
    }
    function updField(dt, ctl) {
      if (g.fade > 0) g.fade = Math.max(0, g.fade - dt * 1.6);
      g.hitSnd -= dt; g.shotSnd -= dt;
      const want = g.boss && !g.boss.d.mid ? Math.min(g.S.speed, 210) : g.boss && g.boss.d.wall ? 0 : g.S.speed;
      g.speed = damp(g.speed, want, 1.2, dt);
      g.dist += g.speed * dt;
      if (g.hold) g.hold.len = g.dist + W + CW * 2 - g.hold.a;
      g.u = uOf(g.dist + W);
      if (!g.hold && g.phase === 'fly') while (g.evi < g.ev.length && g.ev[g.evi].d <= g.u) launch(g.ev[g.evi++]);
      for (let i = g.queue.length - 1; i >= 0; i--) { const q = g.queue[i]; q.t -= dt; if (q.t <= 0) { g.queue.splice(i, 1); spawn(q.kind, q.x, q.y, q.o); } }
      if (g.warnT > 0) {
        const before = g.warnT; g.warnT -= dt;
        if (!BOSSES[g.pend].mid && Math.floor(before / 0.45) !== Math.floor(g.warnT / 0.45)) sfx.alarm();
        if (g.warnT <= 0) spawnBoss(g.pend);
      }
      // weather that bites
      if (g.storm > 0) { g.storm -= dt; g.stormT -= dt * g.D.rate; if (g.stormT <= 0) { g.stormT = 1.15; bolt(p.x + rand(-240, 240), 0); if (chance(0.5)) bolt(rand(120, W - 300), 0.25); } }
      if (g.gustT > 0) g.gustT -= dt;
      if (g.flashBg > 0) g.flashBg = Math.max(0, g.flashBg - dt * 4);
      if (g.scene.storm && Math.random() < dt * 0.35) g.flashBg = Math.max(g.flashBg, 0.5);
      // enemies
      const ents = g.ents, live = p.alive && p.inv <= 0;
      for (let i = 0; i < ents.length; i++) {
        const e = ents[i]; if (e.dead) continue;
        const ox = e.x, oy = e.y;
        updEnt(e, dt);
        e.vx2 = (e.x - ox) / dt; e.vy2 = (e.y - oy) / dt;
        if (e.dead || !live) continue;
        const dx = e.x - p.x, dy = e.y - p.y;
        if (e.h2 ? (Math.abs(dx) < e.r * 0.8 + 8 && Math.abs(dy) < e.h2 + 4) : (dx * dx + dy * dy < (e.r * 0.72 + 12) * (e.r * 0.72 + 12))) { hurt(); if (e.kind === 'gnat' || e.kind === 'spark' || e.kind === 'pebble') destroy(e); }
      }
      for (let i = ents.length - 1; i >= 0; i--) if (ents[i].dead) { ents[i] = ents[ents.length - 1]; ents.pop(); }
      if (g.boss) { updBoss(dt); if (g.boss && p.alive && p.inv <= 0 && g.boss.state !== 'dying' && g.boss.state !== 'flee' && bossHit(p.x, p.y, -8)) hurt(); }
      updZones(dt);
      updPlayer(dt, ctl);
      updShots(dt);
      updBullets(dt);
      // shards drift toward the ship and feed the lance
      for (let i = nD - 1; i >= 0; i--) {
        const s = SD[i]; s.t += dt;
        const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy) || 1, k = Math.exp(-2.2 * dt);
        s.vx = s.vx * k; s.vy = s.vy * k;
        if (p.alive && (d < 300 || g.phase === 'clear')) { const f = (g.phase === 'clear' ? 2600 : 1700) * dt * (1 - Math.min(0.8, d / 400)); s.vx += dx / d * f; s.vy += dy / d * f; }
        s.x += (s.vx - g.speed * 0.45) * dt; s.y += s.vy * dt;
        if (p.alive && d < 46) {
          g.shardsGot++; addScore(10 * g.mult);
          const was = p.energy; p.energy = Math.min(1, p.energy + 0.03); if (was < 1 && p.energy >= 1) { p.full = 0.6; tone({ type: 'triangle', f: 880, f2: 1760, dur: 0.2, vol: 0.1 }); }
          if (g.hitSnd <= 0.02) { coinStep = (coinStep + 1) % 8; tone({ type: 'triangle', f: 1200 * Math.pow(2, coinStep / 12), dur: 0.04, vol: 0.05 }); }
          SD[i] = SD[--nD]; SD[nD] = s;
        } else if (s.x < -40 || s.t > 14) { SD[i] = SD[--nD]; SD[nD] = s; }
      }
      for (let i = g.caps.length - 1; i >= 0; i--) {
        const q = g.caps[i]; q.t += dt; q.x -= 150 * dt; q.y = q.y0 + Math.sin(q.t * 2.4) * 34;
        if (p.alive && Math.hypot(q.x - p.x, q.y - p.y) < 64) { grab(q.kind, q.x, q.y); g.caps.splice(i, 1); }
        else if (q.x < -70) g.caps.splice(i, 1);
      }
      // particles
      for (let i = nF - 1; i >= 0; i--) {
        const f = FX[i]; f.t += dt;
        if (f.t >= f.life) { FX[i] = FX[--nF]; FX[nF] = f; continue; }
        const k = Math.exp(-f.drag * dt); f.vx *= k; f.vy = f.vy * k + f.g * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.spin * dt;
      }
      // things passing close to the camera
      fgT -= dt * g.speed / 260;
      if (fgT <= 0 && fgs.length < 4) { fgT = rand(2.2, 5); const top = g.scene.fgK === 'ice' || g.scene.fgK === 'panel' ? chance(0.6) : g.scene.fgK === 'frond' || g.scene.fgK === 'rock' ? chance(0.2) : chance(0.45); fgs.push({ x: W + 60, v: Math.floor(rand(3)), top, s: rand(0.9, 1.3) }); }
      for (let i = fgs.length - 1; i >= 0; i--) { fgs[i].x -= g.speed * 1.75 * dt; if (fgs[i].x < -560) fgs.splice(i, 1); }
      const wk = g.scene.weather;
      for (let i = 0; i < wx.length; i++) {
        const q = wx[i];
        if (wk === 'rain') { q.x -= (500 + q.z * 700) * dt; q.y += (900 + q.z * 900) * dt; }
        else if (wk === 'snow') { q.x -= (150 + q.z * 170) * dt; q.y += (50 + q.z * 70) * dt + Math.sin(g.t * 2 + q.ph) * 20 * dt; }
        else if (wk === 'spore') { q.x -= (70 + q.z * 110) * dt; q.y -= (16 + q.z * 30) * dt - Math.sin(g.t * 1.4 + q.ph) * 16 * dt; }
        else if (wk === 'ember') { q.x -= (200 + q.z * 260) * dt; q.y -= (50 + q.z * 100) * dt; }
        else if (wk === 'spark') { q.x -= (140 + q.z * 160) * dt; q.y += (90 + q.z * 220) * dt; }
        else { q.x -= (50 + q.z * 130) * dt * (g.speed / 260 + 0.3); q.y += Math.sin(g.t * 0.8 + q.ph) * 12 * dt; }
        if (q.x < -20) { q.x += W + 40; q.y = rand(H); } if (q.y > H + 20) { q.y -= H + 40; q.x = rand(W + 300); } else if (q.y < -20) { q.y += H + 40; q.x = rand(W + 300); }
      }
      if (g.chainT > 0) { g.chainT -= dt; if (g.chainT <= 0) { g.chain = 0; g.mult = 1; } }
      // endings
      if (g.phase === 'clear') { g.phaseT += dt; if (g.phaseT > 3.4) endSector(); }
      else if (g.phase === 'lost') { g.phaseT += dt; if (g.phaseT > 2.6) { if (demo) g.over = true; else openFail(); } }
    }
    function endSector() {
      const pct = g.spawned ? clamp(g.kills / g.spawned, 0, 1) : 1, sec = g.sec;
      const medal = g.lost === 0 && pct >= 0.85 ? 3 : g.lost <= 1 && pct >= 0.65 ? 2 : 1;
      const bonus = Math.round((2000 * (sec + 1) + g.lives * 1000 + (medal - 1) * 1500) * g.D.sc), total = g.secScore + bonus, old = save.medals[sec];
      const credits = Math.round((g.shardsGot + 100 + 50 * sec + Math.max(0, medal - old) * 80) * g.D.cr);
      const flown = g.secScore; g.score += total; g.secScore = 0; g.sessSectors++;
      if (demo) { g.over = true; return; }
      const had = SHIPS.map((s, k) => shipOpen(k));
      save.credits += credits; save.medals[sec] = Math.max(old, medal); save.best[sec] = Math.max(save.best[sec], total); save.kills += g.kills;
      if (sec < 7) save.reached = Math.max(save.reached, sec + 1); else save.done = true;
      persist();
      const ships = []; SHIPS.forEach((s, k) => { if (!had[k] && shipOpen(k)) ships.push(s.name); });
      g.result = { medal, pct, bonus, total, credits, lost: g.lost, ships, score: flown, sec, best: total >= save.best[sec] };
      hush(); clearField();
      g.mode = 'debrief'; g.menu.t = 0; g.menu.lock = 1.2;
      AG.input.rumble(0.4, 0.6, 200);
    }
    const shipOpen = k => !SHIPS[k].unlock || save.medals[SHIPS[k].unlock[0] - 1] > 0;
    function openFail() { g.mode = 'fail'; g.menu.idx = 0; g.menu.t = 0; g.menu.lock = 0.6; }
    function bankPartial() { save.credits += Math.round(g.shardsGot * g.D.cr * 0.5); g.score += g.secScore; g.secScore = 0; g.shardsGot = 0; persist(); }

    /* ---------- drawing the field ---------- */
    function tile(c, img, off, y) { const w = img.width; let x = -(off % w); if (x > 0) x -= w; x = Math.round(x); for (; x < W; x += w) c.drawImage(img, x, y); }
    function drawSpr(c, s, x, y, rot, sx, sy, flash, dmgA) {
      c.save(); c.translate(x, y); if (rot) c.rotate(rot); if (sx !== undefined && (sx !== 1 || sy !== 1)) c.scale(sx, sy === undefined ? sx : sy);
      c.drawImage(s.img, -s.w / 2, -s.h / 2, s.w, s.h);
      if (dmgA > 0.03) { c.globalAlpha = Math.min(1, dmgA); c.drawImage(dmgOf(s, s.w * 7 + s.h), -s.w / 2, -s.h / 2, s.w, s.h); c.globalAlpha = 1; }
      if (flash > 0) { c.globalAlpha = 0.72; c.drawImage(whiteOf(s), -s.w / 2, -s.h / 2, s.w, s.h); c.globalAlpha = 1; }
      c.restore();
    }
    /* a beam painted along a column (bolts, flares, gates) */
    function column(c, img, x, y0, y1, w, a) { c.save(); c.translate(x, y0); c.rotate(Math.PI / 2); c.globalCompositeOperation = 'lighter'; c.globalAlpha = a; c.drawImage(img, 0, -w, y1 - y0, w * 2); c.restore(); }
    const JET = { dart: [[42, 0, 0.7]], weaver: [[46, -24, 0.6], [46, 24, 0.6]], diver: [[54, -7, 0.7], [54, 8, 0.7]], carrier: [[50, 0, 0.8]], bruiser: [[106, -30, 1.4], [106, 30, 1.4]], sniper: [[58, 0, 0.6]], aegis: [[48, 0, 0.8]], flanker: [[52, 0, 0.7]], gnat: [[20, 0, 0.4]], spark: [[18, 0, 0.4]] };
    function jets(c, list, x, y, dir, k) {
      c.globalCompositeOperation = 'lighter';
      for (const j of list) { const len = (34 + Math.random() * 12) * j[2] * (k || 1), h = 16 * j[2]; if (dir > 0) c.drawImage(SPR.flameRed, x + j[0] - 4, y + j[1] - h / 2, len, h); else { c.save(); c.translate(x - j[0] + 4, y + j[1]); c.scale(-1, 1); c.drawImage(SPR.flameRed, 0, -h / 2, len, h); c.restore(); } }
      c.globalCompositeOperation = 'source-over';
    }
    function drawEnt(c, e) {
      const fl = e.flash > 0 ? 1 : 0;
      switch (e.kind) {
        case 'dart': { const back = e.turned; if (JET.dart) jets(c, JET.dart, e.x, e.y, back ? -1 : 1); drawSpr(c, SPR.dart, e.x, e.y, !back && e.loop && e.x < e.turnX ? e.ang - Math.PI : 0, back ? -1 : 1, 1, fl); break; }
        case 'weaver': case 'carrier': case 'gnat': case 'sniper':
          jets(c, JET[e.kind], e.x, e.y, 1); drawSpr(c, SPR[e.kind], e.x, e.y, 0, 1, 1, fl);
          if (e.kind === 'carrier') { c.save(); c.translate(e.x, e.y); c.rotate(e.t * 1.6); c.strokeStyle = 'rgba(255,208,112,0.8)'; c.lineWidth = 2.5; c.setLineDash([12, 12]); c.beginPath(); c.arc(0, 0, 58, 0, TAU); c.stroke(); c.setLineDash([]); c.restore(); }
          if (e.kind === 'sniper' && e.state === 2) gfx.glow(c, e.x - 22, e.y, 26 + e.zone.t * 20, C.hurt, 0.8);
          break;
        case 'diver': { const tell = e.state === 0 && e.st < 0.5; jets(c, JET.diver, e.x, e.y, 1, e.state ? 2.2 : 1); drawSpr(c, SPR.diver, e.x + (tell ? rand(-3, 3) : 0), e.y + (tell ? rand(-3, 3) : 0), 0, 1, 1, fl); if (tell) gfx.glow(c, e.x - 12, e.y, 40, C.hurt, 0.8); break; }
        case 'turret': drawSpr(c, SPR.turretGun, e.x, e.y + (e.side ? 6 : -6), e.ga - Math.PI, 1, 1, fl); drawSpr(c, SPR.turret, e.x, e.y, 0, 1, e.side ? -1 : 1, fl); break;
        case 'lobber': drawSpr(c, SPR.lobber, e.x, e.y, 0, 1, 1, fl); break;
        case 'pod': { const s = SPR.pods[g.S.pod]; drawSpr(c, s, e.x, e.y + (e.side ? -8 : 8), 0, 1 + (g.S.pod === 'bio' ? Math.sin(e.t * 3) * 0.05 : 0), e.side ? -1 : 1, fl); if (g.S.pod === 'bio' && e.cool < 0.6) gfx.glow(c, e.x, e.y, 50, C.spore, 0.5); break; }
        case 'icicle': drawSpr(c, SPR.icicle, e.x + (e.state === 1 ? rand(-3, 3) : 0), e.y, 0, 1, 1, fl); break;
        case 'vine': {
          const dir = e.side ? 1 : -1, n = Math.floor(e.len / 44);
          for (let i = 0; i < n; i++) drawSpr(c, SPR.vine, e.x + Math.sin(e.t * 2 + i * 0.8) * 5, e.base + dir * (i * 44 + 22), 0, i % 2 ? -1 : 1, 1, fl);
          if (e.len > 30) drawSpr(c, SPR.vineTip, e.x + Math.sin(e.t * 2 + n * 0.8) * 7, e.base + dir * (e.len - 12), 0, 1, e.side ? -1 : 1, fl);
          break;
        }
        case 'rock': case 'pebble': drawSpr(c, rockOf(g.S.rocks, e.kind === 'rock', e.v), e.x, e.y, e.rot, 1, 1, fl); break;
        case 'bruiser': jets(c, JET.bruiser, e.x, e.y, 1); drawSpr(c, SPR.bruiser, e.x, e.y, 0, 1, 1, fl, (1 - e.hp / e.hp0) * 1.1); break;
        case 'mine': drawSpr(c, SPR.mine, e.x, e.y, e.rot, 1, 1, fl); gfx.glow(c, e.x, e.y, e.state ? 30 + Math.sin(e.st * 40) * 14 : 14, C.hurt, e.state ? 1 : 0.75); if (e.state) { c.strokeStyle = 'rgba(255,74,106,' + (0.25 + 0.25 * Math.sin(e.st * 40)) + ')'; c.lineWidth = 2; c.beginPath(); c.arc(e.x, e.y, 60 + (0.8 - e.st) * 60, 0, TAU); c.stroke(); } break;
        case 'aegis': jets(c, JET.aegis, e.x, e.y, 1); drawSpr(c, SPR.aegis, e.x, e.y, 0, 1, 1, fl); drawSpr(c, SPR.aegisShield, e.x - 50 + e.open * 14, e.y - e.open * 58, -e.open * 0.9, 1, 1, 0); if (e.armor) gfx.glow(c, e.x - 56, e.y, 40, '#8fc8ff', 0.25); break;
        case 'splitter': drawSpr(c, SPR.splitter, e.x, e.y, e.rot, 1, 1, fl); break;
        case 'spark': jets(c, JET.spark, e.x, e.y, 1); drawSpr(c, SPR.spark, e.x, e.y, e.ang - Math.PI, 1, 1, fl); break;
        case 'spinner': drawSpr(c, SPR.spinner, e.x, e.y, e.rot, 1, 1, fl); break;
        case 'flanker': jets(c, JET.flanker, e.x, e.y, e.state ? 1 : -1, e.state ? 1 : 2); drawSpr(c, SPR.flanker, e.x, e.y, 0, e.state ? 1 : -1, 1, fl); break;
        case 'gen': drawSpr(c, big('lockGen'), e.x, e.y, 0, 1, 1, fl, 1 - e.hp / e.hp0); gfx.glow(c, e.x, e.y, 60 + Math.sin(e.t * 5) * 8, C.hurt, 0.35); break;
        case 'arm': drawSpr(c, big('dockArm'), e.x, e.y, e.ga - Math.PI, 1, 1, fl, 1 - e.hp / e.hp0); break;
        case 'plate': drawSpr(c, big('rimePlate'), e.x, e.y, e.ang - Math.PI, 1, 1, 0); break;
      }
    }
    function drawBoss(c) {
      const b = g.boss, d = b.d, sx = b.shake > 0 ? rand(-5, 5) * b.shake : 0, sy = b.shake > 0 ? rand(-5, 5) * b.shake : 0, x = b.x + sx, y = b.y + sy;
      const cx = x + d.core[0], cy = y + d.core[1], dying = b.state === 'dying';
      if (d.ring) { const rs = big('heartRing'); c.save(); c.translate(x, y); c.rotate(b.rot); c.drawImage(rs.img, -300, -300); c.rotate(-b.rot * 2.3); c.scale(0.62, 0.62); c.drawImage(rs.img, -300, -300); c.restore(); }
      if (d.wall) { column(c, SPR.beamRed, x - 86, bandLo(x) - 40, bandHi(x) + 40, 26, 0.5 + Math.sin(g.t * 9) * 0.15); }
      if (d.vane) { jets(c, [[98, -10, 1], [98, 10, 1]], x, y, 1, b.state === 'dash' && !b.back && b.st > 0.85 ? 3 : 1); }
      drawSpr(c, b.spr, x, y, d.vane ? clamp((b.ty - b.y) * 0.0006, -0.12, 0.12) : 0, 1, 1, b.flash > 0 ? 1 : 0, Math.min(1, (1 - b.hp / b.hp0) * 1.15));
      if (!d.wall) gfx.glow(c, cx, cy, (d.mid ? 70 : 110) + Math.sin(b.t * 4) * 10, d.col, dying ? 0.8 : 0.3);
      if (b.state !== 'idle' && b.state !== 'enter' && !dying && b.st < 0.4 && PAT[b.state]) gfx.glow(c, x - d.rx * 0.7, y, 60 + b.st * 260, '#ffffff', 0.7 * (1 - b.st / 0.4));
      if (b.guards > 0 && !d.wall) { c.strokeStyle = ha(d.col, 0.45 + Math.sin(g.t * 8) * 0.15); c.lineWidth = 3; c.setLineDash([18, 14]); c.beginPath(); c.ellipse(x, y, d.rx + 26, d.ry + 26, 0, 0, TAU); c.stroke(); c.setLineDash([]); }
    }
    function drawShip(c) {
      if (!p.alive) return;
      const sp = SPR.ships[save.ship], cool = '#6fc8ff';
      for (let i = 0; i < nDrone; i++) { const q = drones[i]; gfx.glow(c, q.x - 22, q.y, 16, cool, 0.7); put(c, SPR.drone, q.x, q.y + Math.sin(g.t * 5 + i * 2) * 2); }
      c.globalCompositeOperation = 'lighter';
      for (const e of ship.eng) { const len = (50 + clamp(p.vx, -300, 600) * 0.06 + Math.random() * 12) * e[2], h = 20 * e[2]; c.drawImage(SPR.flame, p.x + e[0] - len + 8, p.y + e[1] - h / 2, len, h); }
      c.globalCompositeOperation = 'source-over';
      for (const e of ship.eng) gfx.glow(c, p.x + e[0] - 4, p.y + e[1], 30 * e[2], cool, 0.55);
      if (p.inv > 0 && Math.floor(g.t * 16) % 2 === 0) c.globalAlpha = 0.45;
      drawSpr(c, sp, p.x, p.y, p.tilt, 1, 1, p.flash > 0.5 ? 1 : 0, (1 - p.hull / p.hull0) * 0.9);
      c.globalAlpha = 1;
      if (p.muzzle > 0) gfx.glow(c, p.x + 74, p.y + 2, 36, GUNCOL[owned[p.gun]], 0.9);
      if (p.shield) { c.strokeStyle = 'rgba(143,220,255,' + (0.5 + 0.2 * Math.sin(g.t * 6)) + ')'; c.lineWidth = 2.5; c.beginPath(); c.ellipse(p.x + 6, p.y, 96, 54, 0, 0, TAU); c.stroke(); gfx.glow(c, p.x + 6, p.y, 120, '#4fb8ff', 0.13); }
      if (p.inv > 1.3) { c.strokeStyle = 'rgba(255,255,255,' + Math.min(0.7, (p.inv - 1.3)) + ')'; c.lineWidth = 3; c.beginPath(); c.ellipse(p.x + 6, p.y, 104 + Math.sin(g.t * 12) * 4, 62, 0, 0, TAU); c.stroke(); }
      if (p.charge > 0) { const k = p.charge; gfx.glow(c, p.x + 70, p.y, 30 + k * 80, C.lance, 0.5 + k * 0.4); c.strokeStyle = C.lance; c.lineWidth = 3.5; c.beginPath(); c.arc(p.x + 70, p.y, 24 + (1 - k) * 44, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, k / Math.max(0.2, p.energy))); c.stroke(); }
      // the part of the ship that can be hit
      c.fillStyle = '#ffffff'; c.globalAlpha = 0.5 + p.focus * 0.5; c.beginPath(); c.arc(p.x, p.y, ship.hit * 0.55, 0, TAU); c.fill();
      c.strokeStyle = '#7de8ff'; c.lineWidth = 2; c.globalAlpha = 0.3 + p.focus * 0.7; c.beginPath(); c.arc(p.x, p.y, ship.hit + 3 + p.focus * 3, 0, TAU); c.stroke(); c.globalAlpha = 1;
    }
    function drawZones(c) {
      for (const z of g.zones) {
        if (z.dead) continue;
        const on = z.t >= z.warn && z.t < z.warn + z.dur, k = clamp(z.t / z.warn, 0, 1), fl = 0.5 + 0.5 * Math.sin(z.t * 38);
        if (z.ty === 'bolt') {
          const y0 = bandLo(z.x) - 30, y1 = bandHi(z.x) + 30;
          if (on) { column(c, SPR.beam, z.x, y0, y1, z.w * 0.9, 1); c.strokeStyle = '#ffffff'; c.lineWidth = 5; c.beginPath(); c.moveTo(z.x, y0); for (let y = y0 + 60; y < y1; y += 60) c.lineTo(z.x + rand(-26, 26), y); c.lineTo(z.x, y1); c.stroke(); }
          else if (z.t > z.warn - 0.9) { c.globalAlpha = 0.25 + k * 0.5 * fl; c.fillStyle = '#fff0b0'; c.fillRect(z.x - 1.5, y0, 3, y1 - y0); c.globalAlpha = 0.1 + 0.12 * k; c.fillRect(z.x - z.w / 2, y0, z.w, y1 - y0); c.globalAlpha = 1; gfx.glow(c, z.x, y0 + 40, 60 + k * 50, '#fff0b0', 0.5 * k); }
        } else if (z.ty === 'flare') {
          const y1 = Math.min(H, bandHi(z.x) + 30);
          if (on) { const kk = Math.min(1, (z.t - z.warn) * 6, (z.warn + z.dur - z.t) * 5); column(c, SPR.beam, z.x, z.top - 40, y1, z.w * 0.95 * kk, 1); gfx.glow(c, z.x, z.top, 110, '#ffb060', 0.7 * kk); }
          else if (z.t > z.warn - 1.2) { const q = 1 - (z.warn - z.t) / 1.2; gfx.glow(c, z.x, y1 - 10, 90 + q * 90, '#fff0c0', 0.4 + q * 0.5 * fl); c.globalAlpha = 0.08 + q * 0.14; c.fillStyle = '#ffd9a0'; c.fillRect(z.x - z.w / 2, lerp(bandLo(z.x), y1, 0.16), z.w, y1); c.globalAlpha = 0.3 + q * 0.5; c.fillRect(z.x - 1.5, lerp(y1, lerp(bandLo(z.x), y1, 0.16), q), 3, y1); c.globalAlpha = 1; }
        } else if (z.ty === 'beam') {
          if (on) { c.globalCompositeOperation = 'lighter'; c.drawImage(SPR.beamRed, -20, z.y - z.h * 1.1, z.x + 20, z.h * 2.2); c.globalCompositeOperation = 'source-over'; gfx.glow(c, z.x, z.y, z.h * 1.6, C.rose, 0.9); }
          else { const locked = z.t >= z.warn - z.lock; c.globalAlpha = locked ? 0.9 : 0.3 + 0.3 * fl; c.fillStyle = locked ? '#ffffff' : C.rose; c.fillRect(0, z.y - (locked ? 2 : 1), z.x, locked ? 4 : 2); c.globalAlpha = locked ? 0.2 : 0.07; c.fillStyle = C.rose; c.fillRect(0, z.y - z.h / 2, z.x, z.h); c.globalAlpha = 1; }
        } else if (z.ty === 'lane') {
          if (on) { c.globalCompositeOperation = 'lighter'; c.drawImage(SPR.beamRed, -20, z.y - z.h * 1.05, W + 40, z.h * 2.1); c.globalCompositeOperation = 'source-over'; }
          else { c.globalAlpha = 0.08 + k * 0.14 + (k > 0.75 ? 0.1 * fl : 0); c.fillStyle = C.rose; c.fillRect(0, z.y - z.h / 2, W, z.h); c.globalAlpha = 0.5 + 0.4 * k; c.fillRect(0, z.y - z.h / 2, W, 2); c.fillRect(0, z.y + z.h / 2 - 2, W, 2); c.fillStyle = '#ffffff'; c.fillRect(W * (1 - k) * 0.5, z.y - 1, W * k, 2); c.globalAlpha = 1; }
        } else if (z.ty === 'charge') {
          c.globalAlpha = 0.1 + 0.14 * k; c.fillStyle = C.amber; c.fillRect(0, z.y - z.h / 2, z.owner.x, z.h); c.globalAlpha = 0.6;
          for (let x = (z.owner.x - (z.t * 900) % 160); x > 0; x -= 160) { c.beginPath(); c.moveTo(x, z.y - 22); c.lineTo(x - 30, z.y); c.lineTo(x, z.y + 22); c.lineTo(x - 12, z.y); c.closePath(); c.fill(); }
          c.globalAlpha = 1;
        } else if (z.ty === 'edge') {
          c.globalAlpha = 0.5 + 0.5 * fl; c.fillStyle = C.amber;
          for (let i = 0; i < 2; i++) { const x = 30 + i * 30; c.beginPath(); c.moveTo(x, z.y - 26); c.lineTo(x + 26, z.y); c.lineTo(x, z.y + 26); c.lineTo(x + 10, z.y); c.closePath(); c.fill(); }
          c.globalAlpha = 1;
        } else if (z.ty === 'mark') {
          c.strokeStyle = ha(C.violet, 0.5 + 0.4 * k); c.lineWidth = 2.5; c.beginPath(); c.arc(z.x, z.y, 34 + (1 - k) * 70, 0, TAU); c.moveTo(z.x - 16, z.y); c.lineTo(z.x + 16, z.y); c.moveTo(z.x, z.y - 16); c.lineTo(z.x, z.y + 16); c.stroke();
        }
      }
    }
    function drawFx(c, back) {
      if (back) {
        for (let i = 0; i < nF; i++) { const f = FX[i]; if (f.k !== 2) continue; const u = f.t / f.life, s = f.s + f.gr * u; c.globalAlpha = (1 - u) * 0.55; c.drawImage(SPR.smoke, f.x - s / 2, f.y - s / 2, s, s); }
        c.globalAlpha = 1; return;
      }
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      for (let i = 0; i < nF; i++) {
        const f = FX[i], u = f.t / f.life;
        if (f.k === 1) { const s = f.s + f.gr * u; c.globalAlpha = (1 - u) * (1 - u) * 0.95; c.drawImage(SPR.fire[Math.min(3, (u * 4.4) | 0)], f.x - s / 2, f.y - s / 2, s, s); }
        else if (f.k === 0) { c.globalAlpha = 1 - u; c.strokeStyle = f.col; c.lineWidth = f.s * (1 - u) + 0.5; c.beginPath(); c.moveTo(f.x, f.y); c.lineTo(f.x - f.vx * 0.04, f.y - f.vy * 0.04); c.stroke(); }
        else if (f.k === 3) { const e = 1 - (1 - u) * (1 - u); c.globalAlpha = (1 - u) * 0.9; c.strokeStyle = f.col; c.lineWidth = f.gr * (1 - u) + 1; c.beginPath(); c.arc(f.x, f.y, f.s * (0.12 + 0.88 * e), 0, TAU); c.stroke(); }
        else if (f.k === 5) { c.globalAlpha = 1; gfx.glow(c, f.x, f.y, f.s * (0.6 + 0.4 * u), f.col, (1 - u) * (1 - u)); c.globalCompositeOperation = 'lighter'; }
      }
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      for (let i = 0; i < nF; i++) { const f = FX[i]; if (f.k !== 4) continue; const u = f.t / f.life; c.save(); c.translate(f.x, f.y); c.rotate(f.rot); c.globalAlpha = Math.min(1, (1 - u) * 3); c.fillStyle = f.col; c.fillRect(-f.s, -f.s * 0.6, f.s * 2, f.s * 1.2); c.fillStyle = 'rgba(255,200,140,0.5)'; c.fillRect(-f.s, -f.s * 0.6, f.s * 2, 1.5); c.restore(); }
      c.globalAlpha = 1;
    }
    function drawWeather(c, a) {
      const k = g.scene.weather, col = g.scene.wcol;
      if (k === 'rain') { c.strokeStyle = col; c.lineWidth = 1.5; c.globalAlpha = 0.3 * a; c.beginPath(); for (const q of wx) { c.moveTo(q.x, q.y); c.lineTo(q.x + 9 + q.z * 12, q.y - 16 - q.z * 22); } c.stroke(); }
      else {
        const add = k === 'spore' || k === 'ember' || k === 'spark';
        if (add) c.globalCompositeOperation = 'lighter';
        c.fillStyle = col;
        for (let b = 0; b < 3; b++) {
          c.globalAlpha = (add ? 0.3 + b * 0.25 : 0.14 + b * 0.16) * a;
          for (let i = b; i < wx.length; i += 3) { const q = wx[i], s = k === 'snow' ? 2 + q.z * 3 : k === 'spark' ? 1.5 + q.z * 2 : 1.5 + q.z * 2.5; if (k === 'spark' || k === 'ember') c.fillRect(q.x, q.y, s * 2.4, s * 0.8); else c.fillRect(q.x, q.y, s, s); }
        }
        if (k === 'spore') { c.globalAlpha = a; for (let i = 0; i < wx.length; i += 4) gfx.glow(c, wx[i].x, wx[i].y, 12, i % 8 ? '#e070c8' : '#9be070', 0.5); }
        c.globalCompositeOperation = 'source-over';
      }
      c.globalAlpha = 1;
    }
    function drawBackdrop(c, off) {
      const sc = g.scene;
      c.drawImage(sc.sky, 0, 0);
      for (let i = 0; i < sc.layers.length; i++) {
        const L = sc.layers[i];
        if (i === 1 && g.flashBg > 0.02) { c.globalAlpha = g.flashBg * 0.14; c.fillStyle = '#d8dcff'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
        tile(c, L[2], off * L[0], L[1]);
      }
    }
    function drawField(c) {
      drawBackdrop(c, g.dist);
      drawTerrain(c);
      for (const w of g.wells) { const x = w.wx - g.dist; c.save(); c.translate(x, w.y); c.rotate(w.rot); c.drawImage(SPR.well, -180, -180); c.restore(); gfx.glow(c, x, w.y, 90, C.violet, 0.3); }
      for (const q of g.gates) {
        const y0 = Math.max(TOP - 60, ceilAt(q.wx)), y1 = Math.min(BOT + 60, floorAt(q.wx));
        if (q.on) { column(c, SPR.beamRed, q.x, y0 + 30, y1 - 30, 30, 0.9 + Math.sin(g.t * 40) * 0.1); }
        else if (q.cyc >= 0.44) { c.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(g.t * 26)); c.fillStyle = '#ffd0d0'; c.fillRect(q.x - 1.5, y0 + 30, 3, y1 - y0 - 60); c.globalAlpha = 1; }
        else { c.globalAlpha = 0.25; c.fillStyle = C.rose; for (let y = y0 + 40; y < y1 - 40; y += 26) c.fillRect(q.x - 1, y, 2, 10); c.globalAlpha = 1; }
        put(c, SPR.gate, q.x, y1 - 26); drawSpr(c, SPR.gate, q.x, y0 + 26, 0, 1, -1, 0);
        gfx.glow(c, q.x, y1 - 56, q.on ? 40 : 18, C.hurt, q.on ? 0.9 : 0.5); gfx.glow(c, q.x, y0 + 56, q.on ? 40 : 18, C.hurt, q.on ? 0.9 : 0.5);
      }
      drawFx(c, true);
      for (let i = 0; i < nD; i++) { const s = SD[i]; gfx.glow(c, s.x, s.y, 15, C.shard, 0.45); put(c, SPR.shard, s.x, s.y, s.t * 3 + i, 0.8 + 0.2 * Math.sin(s.t * 9 + i), 1); }
      for (const q of g.caps) { gfx.glow(c, q.x, q.y, 70, C.gold, 0.28); c.save(); c.translate(q.x, q.y); c.rotate(-q.t * 1.8); c.strokeStyle = 'rgba(255,224,160,0.8)'; c.lineWidth = 2.5; c.setLineDash([10, 10]); c.beginPath(); c.arc(0, 0, 46, 0, TAU); c.stroke(); c.setLineDash([]); c.restore(); put(c, SPR.caps[q.kind], q.x, q.y); }
      for (const e of g.ents) if (!e.dead && e.x > -200 && e.x < W + 300) drawEnt(c, e);
      if (g.boss) drawBoss(c);
      drawZones(c);
      drawShip(c);
      // the ship's fire
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < nS; i++) {
        const s = SH[i];
        if (s.k === 4) c.drawImage(SPR.wave, s.x - 20, s.y - 40);
        else if (s.k === 5) c.drawImage(SPR.droneShot, s.x - 34, s.y - 6);
        else { const im = SPR.shot[s.k]; if (Math.abs(s.vy) > 50) { c.save(); c.translate(s.x, s.y); c.rotate(Math.atan2(s.vy, s.vx)); c.drawImage(im, -im.width + 8, -im.height / 2); c.restore(); } else c.drawImage(im, s.x - im.width + 8, s.y - im.height / 2); }
      }
      if (p.lanceT > 0 && p.alive) {
        const lv = save.up.lance, hw = (24 + lv * 8) * Math.min(1, p.lanceT / 0.12, (p.lanceD - p.lanceT) / 0.05 + 0.2) * (1 + Math.sin(g.t * 60) * 0.06), x0 = p.x + 56;
        c.drawImage(SPR.beam, x0, p.y - hw * 2.2, W - x0 + 30, hw * 4.4);
        if (lv >= 3) for (const o of [-84, 84]) c.drawImage(SPR.beam, x0 - 10, p.y + o - hw * 1.1, W - x0 + 40, hw * 2.2);
        gfx.glow(c, x0 + 10, p.y, hw * 4, C.lance, 1);
      }
      c.globalCompositeOperation = 'source-over';
      drawFx(c, false);
      // close-up silhouettes pass over the ships but never over enemy fire
      for (const f of fgs) { const im = g.scene.fg[f.v]; c.globalAlpha = g.scene.fgK === 'cloud' ? 0.6 : 0.94; c.save(); if (f.top) { c.translate(f.x, 150 * f.s); c.scale(f.s, -f.s); } else { c.translate(f.x, H - 150 * f.s); c.scale(f.s, f.s); } c.drawImage(im, 0, -90); c.restore(); }
      c.globalAlpha = 1;
      if (!demo) drawComm(c, H - 148);
      for (let i = 0; i < nB; i++) {
        const b = B[i];
        if (b.ty === 5) { c.save(); c.translate(b.x, b.y); c.rotate(Math.atan2(b.vy, b.vx)); c.drawImage(SPR.needle, -44, -12); c.restore(); }
        else { const im = SPR.orb[b.ty], s = im.width / 2; c.drawImage(im, b.x - s, b.y - s); }
      }
      if (g.gustT > 0) {
        const a = Math.min(1, g.gustT, 3.8 - g.gustT + 0.2); c.strokeStyle = '#dfe6ff'; c.lineWidth = 2; c.globalAlpha = 0.22 * a; c.beginPath();
        for (let i = 0; i < 26; i++) { const x = (i * 197 + g.t * 90) % W, y = ((i * 331 + g.t * 900 * g.gust) % H + H) % H; c.moveTo(x, y); c.lineTo(x - 8, y - 90 * g.gust); }
        c.stroke(); c.globalAlpha = 1;
      }
      drawWeather(c, 1);
      pops.draw(c);
      if (g.warnT > 0 && g.pend && !BOSSES[g.pend].mid) { c.globalAlpha = 0.07 + 0.06 * Math.sin(g.t * 14); c.fillStyle = C.hurt; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
      if (p.alive && p.hull === 1 && p.hull0 > 1 && !demo) { c.globalAlpha = 0.1 + 0.06 * Math.sin(g.t * 6); c.strokeStyle = C.hurt; c.lineWidth = 26; c.strokeRect(0, 0, W, H); c.globalAlpha = 1; }
    }

    /* ---------- interface pieces ---------- */
    const KEYNAME = { A: 'Space', B: 'X', X: 'C', Y: 'V', LB: 'Q', RB: 'E', RT: 'T', LT: 'R', stick: 'Arrows' };
    const keyOf = k => (AG.settings && AG.settings.prompts === 'keys' ? KEYNAME[k] || k : k === 'stick' ? 'L' : k);
    function panel(c, x, y, w, h, accent, a) {
      rr(c, x, y, w, h, 10); c.fillStyle = 'rgba(7,10,18,' + (a === undefined ? 0.78 : a) + ')'; c.fill();
      c.strokeStyle = C.line; c.lineWidth = 1.5; c.stroke();
      if (accent) { c.fillStyle = accent; c.fillRect(x + 14, y, 46, 3); }
    }
    function chip(c, key, x, y, size) {
      const s = size || 22; c.font = '700 ' + s + 'px ' + gfx.FONT_UI; const kw = Math.max(s * 1.7, c.measureText(key).width + s);
      rr(c, x, y - s * 0.85, kw, s * 1.7, 8); c.fillStyle = 'rgba(255,255,255,0.1)'; c.fill(); c.strokeStyle = 'rgba(255,255,255,0.32)'; c.lineWidth = 1.5; c.stroke();
      txt(c, key, x + kw / 2, y + 1, s, '#ffffff', 'center', 'ui', 700);
      return kw;
    }
    function hints(c, list, x, y) {
      x = x === undefined ? 96 : x; y = y === undefined ? H - 62 : y;
      for (const [key, label] of list) {
        x += chip(c, keyOf(key), x, y) + 12;
        txt(c, label, x, y + 1, 22, C.dim, 'left', 'ui', 600);
        c.font = '600 22px ' + gfx.FONT_UI; x += c.measureText(label).width + 34;
      }
    }
    function bar(c, x, y, w, h, k, col, back) {
      c.fillStyle = back || 'rgba(255,255,255,0.1)'; c.fillRect(x, y, w, h);
      if (k > 0) { c.fillStyle = col; c.fillRect(x, y, w * clamp(k, 0, 1), h); c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x, y, w * clamp(k, 0, 1), Math.max(1, h * 0.22)); }
    }
    function wrapLines(c, str, maxW, size) {
      c.font = '600 ' + size + 'px ' + gfx.FONT_UI;
      const out = []; let line = '';
      for (const w of str.split(' ')) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
      if (line) out.push(line);
      return out;
    }
    function wrap(c, str, x, y, maxW, size, col, lh, align) {
      const L = wrapLines(c, str, maxW, size);
      for (let i = 0; i < L.length; i++) txt(c, L[i], x, y + i * lh, size, col, align || 'left', 'ui', 600);
      return L.length;
    }
    function medalIcon(c, x, y, r, m) {
      const col = MEDCOL[m];
      if (!m) { c.strokeStyle = 'rgba(206,224,242,0.25)'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, r * 0.8, 0, TAU); c.stroke(); return; }
      c.fillStyle = tint(col, -0.45); c.beginPath(); c.moveTo(x - r * 0.55, y + r * 0.3); c.lineTo(x - r * 0.75, y + r * 1.5); c.lineTo(x - r * 0.2, y + r * 1.15); c.lineTo(x, y + r * 1.5); c.lineTo(x, y); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(x + r * 0.55, y + r * 0.3); c.lineTo(x + r * 0.75, y + r * 1.5); c.lineTo(x + r * 0.2, y + r * 1.15); c.lineTo(x, y + r * 1.5); c.lineTo(x, y); c.closePath(); c.fill();
      c.fillStyle = tint(col, -0.35); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      c.fillStyle = col; c.beginPath(); c.arc(x, y - r * 0.06, r * 0.86, 0, TAU); c.fill();
      c.fillStyle = tint(col, 0.5, 0.8); c.beginPath(); c.arc(x - r * 0.2, y - r * 0.28, r * 0.42, 0, TAU); c.fill();
      c.fillStyle = col; c.beginPath(); c.arc(x - r * 0.1, y - r * 0.16, r * 0.42, 0, TAU); c.fill();
      c.fillStyle = tint(col, -0.5); c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * TAU / 10, q = (i % 2 ? 0.2 : 0.48) * r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); c.fill();
    }

    /* ---------- the flight HUD: two slim strips outside the flying band ---------- */
    function drawHud(c) {
      const S = g.S, acc = S.accent;
      // score and chain
      panel(c, 40, 22, 470, 78, acc);
      txt(c, 'SCORE', 64, 46, 20, C.dim, 'left', 'ui', 700);
      txt(c, fmt(g.score + g.secScore), 64, 76, 38, '#ffffff', 'left', 'display');
      const mcol = g.mult >= 6 ? C.rose : g.mult >= 3 ? C.gold : C.ui;
      txt(c, 'x' + g.mult, 486, 58, 40, mcol, 'right', 'display');
      bar(c, 400, 84, 86, 5, g.mult > 1 ? g.chainT / 3.2 : 0, mcol);
      // sector progress, or the warden's hull
      const b = g.boss, bx = 560, bw = 800;
      panel(c, bx - 20, 22, bw + 40, 78, b && b.state !== 'flee' ? b.d.col : null);
      if (b && !b.d.wall && b.state !== 'flee') {
        txt(c, b.d.name, bx, 46, 22, b.d.col, 'left', 'ui', 700);
        const n = b.d.phases.length;
        if (n > 1) txt(c, 'PHASE ' + (b.ph + 1) + ' / ' + n, bx + bw, 46, 20, C.dim, 'right', 'ui', 700);
        bar(c, bx, 66, bw, 16, b.hp / b.hp0, b.flash > 0 ? '#ffffff' : b.d.col);
        c.fillStyle = 'rgba(7,10,18,0.9)'; for (let i = 1; i < n; i++) c.fillRect(bx + bw * (1 - i / n) - 2, 64, 4, 20);
        if (b.guards > 0) txt(c, 'SHIELDED \u00b7 destroy the ' + (b.d.arms ? 'arms' : 'guards'), bx + bw / 2, 46, 20, '#ffffff', 'center', 'ui', 700);
      } else if (b && b.d.wall) {
        txt(c, b.d.name, bx, 46, 22, b.d.col, 'left', 'ui', 700);
        txt(c, 'GENERATORS', bx + bw - 130, 46, 20, C.dim, 'right', 'ui', 700);
        for (let i = 0; i < 3; i++) { c.fillStyle = i < b.guards ? b.d.col : 'rgba(255,255,255,0.12)'; c.fillRect(bx + bw - 112 + i * 40, 36, 30, 18); }
        bar(c, bx, 66, bw, 16, b.guards / 3, b.d.col);
      } else {
        txt(c, 'SECTOR ' + (g.sec + 1) + '  ' + S.name, bx, 46, 22, acc, 'left', 'ui', 700);
        txt(c, DIFFS[save.diff].name, bx + bw, 46, 20, C.dim, 'right', 'ui', 700);
        const k = clamp(g.u / g.L, 0, 1);
        bar(c, bx, 72, bw, 6, k, acc);
        for (const ev of g.ev) if (ev.k === 'cp' || ev.k === 'mid') { const x = bx + bw * ev.d / g.L; if (ev.k === 'cp') { c.fillStyle = ev.d <= g.cp.u ? '#ffffff' : 'rgba(255,255,255,0.4)'; c.fillRect(x - 1.5, 66, 3, 18); } else { c.fillStyle = ev.d <= g.u ? acc : 'rgba(255,255,255,0.5)'; c.beginPath(); c.moveTo(x, 64); c.lineTo(x + 8, 75); c.lineTo(x, 86); c.lineTo(x - 8, 75); c.closePath(); c.fill(); } }
        c.fillStyle = C.hurt; c.beginPath(); c.moveTo(bx + bw, 62); c.lineTo(bx + bw + 11, 75); c.lineTo(bx + bw, 88); c.lineTo(bx + bw - 11, 75); c.closePath(); c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(bx + bw * k + 9, 75); c.lineTo(bx + bw * k - 7, 67); c.lineTo(bx + bw * k - 7, 83); c.closePath(); c.fill();
      }
      // ships, hull, aegis
      panel(c, 1410, 22, 470, 78, acc);
      txt(c, 'SHIPS', 1434, 46, 20, C.dim, 'left', 'ui', 700);
      const mini = SPR.ships[save.ship];
      for (let i = 0; i < Math.max(0, g.lives - (p.alive ? 1 : 0)); i++) c.drawImage(mini.img, 1430 + i * 50, 62, 50, 26);
      if (g.lives <= 1 && p.alive) txt(c, 'LAST', 1434, 76, 20, C.hurt, 'left', 'ui', 700);
      txt(c, 'HULL', 1640, 46, 20, C.dim, 'left', 'ui', 700);
      for (let i = 0; i < p.hull0; i++) { c.fillStyle = i < p.hull ? (p.hull === 1 ? C.hurt : C.ok) : 'rgba(255,255,255,0.12)'; c.fillRect(1640 + i * 26, 64, 20, 22); }
      if (g.aegisT) { const k = p.shield ? 1 : 1 - clamp(p.shieldT / g.aegisT, 0, 1); txt(c, 'AEGIS', 1856, 46, 20, p.shield ? '#8fdcff' : C.dim, 'right', 'ui', 700); bar(c, 1786, 70, 70, 10, k, p.shield ? '#8fdcff' : 'rgba(143,220,255,0.45)'); }
      // lance and bombs
      const y0 = H - 82;
      panel(c, 40, y0, 560, 62, C.lance);
      txt(c, 'LANCE', 64, y0 + 32, 20, p.energy >= 0.2 ? C.lance : C.dim, 'left', 'ui', 700);
      bar(c, 140, y0 + 22, 250, 18, p.energy, p.full > 0 ? '#ffffff' : p.energy >= 0.2 ? C.lance : '#8a7a5a');
      if (p.charge > 0) { c.fillStyle = '#ffffff'; c.fillRect(140 + 250 * (p.energy - p.charge), y0 + 22, 250 * p.charge, 18); }
      c.fillStyle = 'rgba(7,10,18,0.9)'; c.fillRect(140 + 250 * 0.2 - 1, y0 + 20, 2, 22);
      if (p.energy >= 1 && Math.floor(g.t * 3) % 2) txt(c, 'FULL', 265, y0 + 32, 16, '#1a1408', 'center', 'ui', 700);
      txt(c, 'BOMB', 420, y0 + 32, 20, p.bombs ? C.rose : C.dim, 'left', 'ui', 700);
      for (let i = 0; i < Math.min(5, p.bombs); i++) put(c, SPR.bomb, 500 + i * 24, y0 + 32);
      // gun, power, shards
      panel(c, 1320, y0, 560, 62, GUNCOL[owned[p.gun]]);
      txt(c, GUNS[owned[p.gun]].name, 1344, y0 + 32, 24, GUNCOL[owned[p.gun]], 'left', 'ui', 700);
      for (let i = 0; i < 4; i++) { c.fillStyle = i < p.power ? GUNCOL[owned[p.gun]] : 'rgba(255,255,255,0.12)'; c.fillRect(1470 + i * 22, y0 + 21, 16, 22); }
      if (owned.length > 1) { c.globalAlpha = 0.7; for (let i = 0; i < owned.length; i++) { c.fillStyle = i === p.gun ? '#ffffff' : GUNCOL[owned[i]]; c.fillRect(1580 + i * 16, y0 + (i === p.gun ? 24 : 28), 11, i === p.gun ? 16 : 8); } c.globalAlpha = 1; }
      put(c, SPR.shard, 1770, y0 + 31, 0, 0.8, 0.8);
      txt(c, fmt(g.shardsGot), 1856, y0 + 32, 28, C.shard, 'right', 'ui', 700);
      // first sortie: what the buttons do
      if (g.sec === 0 && !save.medals[0] && g.dist < 2300 && g.cpN === 0) { c.globalAlpha = clamp((2300 - g.dist) / 300, 0, 1) * clamp(g.dist / 200, 0, 1); panel(c, 420, 114, 1080, 64, null, 0.6); hints(c, [['stick', 'Fly'], ['A', 'Fire'], ['RT', 'Lance: hold, release'], ['B', 'Bomb'], ['X', 'Focus'], ['RB', 'Gun']], 446, 146); c.globalAlpha = 1; }
    }
    /* radio: a portrait and the line, always shown whether or not the voice plays */
    function drawComm(c, y) {
      const q = g.comm; if (!q) return;
      const a = clamp(Math.min(q.t * 6, (q.dur + 0.4 - q.t) * 3), 0, 1), w = 708, x = W / 2 - w / 2, col = WHO[q.who][1];
      if (a <= 0) return;
      c.globalAlpha = a;
      panel(c, x, y, w, 128, col, 0.8);
      c.drawImage(portrait(q.who), x + 12, y + 14, 100, 100);
      c.strokeStyle = ha(col, 0.7); c.lineWidth = 2; c.strokeRect(x + 12, y + 14, 100, 100);
      txt(c, WHO[q.who][0], x + 128, y + 24, 18, col, 'left', 'ui', 700);
      if (!q.lines) q.lines = wrapLines(c, q.text, w - 150, 22);
      let left = Math.floor(q.t * 70);
      for (let i = 0; i < q.lines.length && left > 0; i++) { txt(c, q.lines[i].slice(0, left), x + 128, y + 52 + i * 26, 22, '#f2f6fb', 'left', 'ui', 600); left -= q.lines[i].length + 1; }
      c.globalAlpha = 1;
    }

    /* ---------- between sorties: hangar, sector map, armoury, ships ---------- */
    const NO = [0, 0], MAIN = ['CONTINUE', 'SECTOR SELECT', 'ARMOURY', 'SHIPS', 'DIFFICULTY', 'END SESSION'];
    let navK = 0, navT = 0, thumbT = 0.6;
    const thumbs = [];
    function nav(ctl, dt) {
      const x = ctl.mx > 0.55 ? 1 : ctl.mx < -0.55 ? -1 : 0, y = ctl.my > 0.55 ? 1 : ctl.my < -0.55 ? -1 : 0, k = x + y * 3;
      if (k !== navK) { navK = k; navT = 0.36; return k ? [x, y] : NO; }
      if (k) { navT -= dt; if (navT <= 0) { navT = 0.13; return [x, y]; } }
      return NO;
    }
    const nextSec = () => Math.min(7, save.reached);
    function note(s, bad) { g.menu.msg = s; g.menu.msgT = 2.2; g.menu.bad = !!bad; if (bad) sfx.bump(); }
    function goHangar() {
      hush(); clearField(); nF = 0;
      g.mode = 'hangar'; g.menu.screen = 'main'; g.menu.idx = 0; g.menu.lock = 0.35; g.menu.t = 0; g.story = null;
      const i = nextSec(); if (!g.scene || g.scene.i !== i) { g.scene = buildScene(i); g.scene.i = i; }
      loadout();
    }
    function fly(i) { sfx.start(); AG.input.rumble(0.3, 0.5, 160); startSector(i); }
    function thumb(i) {
      const sc = g.scene && g.scene.i === i ? g.scene : buildScene(i), T = SECTORS[i].T;
      thumbs[i] = gfx.layer(416, 234, c => {
        c.scale(416 / W, 234 / H); c.drawImage(sc.sky, 0, 0);
        for (const L of sc.layers) c.drawImage(L[2], -260, L[1]);
        if (T.kind !== 'none') {
          const roof = i === 2 || i === 3 || i === 4 || i === 6 || i === 7;
          c.fillStyle = T.mid; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 40) c.lineTo(x, H - 150 - tn(x * 3 + i * 900, i) * 70); c.lineTo(W, H); c.closePath(); c.fill();
          c.strokeStyle = T.rim; c.lineWidth = 7; c.beginPath(); for (let x = 0; x <= W; x += 40) c.lineTo(x, H - 150 - tn(x * 3 + i * 900, i) * 70); c.stroke();
          if (roof) { c.fillStyle = T.mid; c.beginPath(); c.moveTo(0, 0); for (let x = 0; x <= W; x += 40) c.lineTo(x, 130 + tn(x * 3 + i * 500, i + 3) * 70); c.lineTo(W, 0); c.closePath(); c.fill(); }
        }
      });
    }
    function updHangar(dt, ctl) {
      const m = g.menu; m.t += dt; if (m.msgT > 0) m.msgT -= dt;
      thumbT -= dt; if (thumbT <= 0) { thumbT = 0.25; for (let i = 0; i < 8; i++) if (!thumbs[i]) { thumb(i); break; } }
      const d = nav(ctl, dt);
      if (m.lock > 0) { m.lock -= dt; return; }
      const dx = d[0], dy = d[1], ok = !!ctl.hit.a, back = !!ctl.hit.b;
      if (m.screen === 'main') {
        if (dy) { m.idx = (m.idx + dy + MAIN.length) % MAIN.length; sfx.move(); }
        if (m.idx === 4 && (dx || ok)) { save.diff = (save.diff + (dx || 1) + 3) % 3; g.D = DIFFS[save.diff]; persist(); sfx.tick(1200); }
        else if (ok) {
          if (m.idx === 0) fly(nextSec());
          else if (m.idx === 5) { sfx.back(); g.over = true; }
          else { sfx.select(); m.screen = ['', 'map', 'arm', 'ships'][m.idx]; m.sub = m.idx === 1 ? nextSec() : m.idx === 3 ? save.ship : 0; m.lock = 0.15; }
        }
        return;
      }
      if (back) { sfx.back(); m.screen = 'main'; m.lock = 0.15; return; }
      if (m.screen === 'map') {
        if (dx || dy) { const n = clamp(m.sub + dx + dy * 4, 0, 7); if (n !== m.sub) { m.sub = n; sfx.move(); } }
        if (ok) { if (m.sub <= save.reached) fly(m.sub); else note('Clear sector ' + m.sub + ' to open this one', true); }
      } else if (m.screen === 'arm') {
        if (dy) { if (m.sub < 5) m.sub = (m.sub + dy + 5) % 5; else m.sub = 5 + (m.sub - 5 + dy + 6) % 6; sfx.move(); }
        if (dx) { m.sub = m.sub < 5 ? 5 + Math.min(5, m.sub) : Math.min(4, m.sub - 5); sfx.move(); }
        if (ok) {
          if (m.sub < 5) {
            const G = GUNS[m.sub];
            if (save.guns[m.sub]) { save.gun = m.sub; sfx.select(); note(G.name + ' fitted'); }
            else if (save.credits >= G.cost) { save.credits -= G.cost; save.guns[m.sub] = 1; save.gun = m.sub; sfx.power(); note(G.name + ' bought and fitted'); }
            else note('Not enough credits: ' + (G.cost - save.credits) + ' short', true);
          } else {
            const U = UPS[m.sub - 5], lv = save.up[U.id];
            if (lv >= U.cost.length) note(U.name + ' is fully upgraded', true);
            else if (save.credits >= U.cost[lv]) { save.credits -= U.cost[lv]; save.up[U.id] = lv + 1; sfx.power(); note(U.name + ' upgraded'); }
            else note('Not enough credits: ' + (U.cost[lv] - save.credits) + ' short', true);
          }
          persist(); loadout();
        }
      } else if (m.screen === 'ships') {
        if (dx) { m.sub = (m.sub + dx + 4) % 4; sfx.move(); }
        if (ok) { if (shipOpen(m.sub)) { save.ship = m.sub; persist(); loadout(); sfx.select(); note(SHIPS[m.sub].name + ' is on the catapult'); } else note(SHIPS[m.sub].unlock[1] + ' to fly the ' + SHIPS[m.sub].name, true); }
      }
    }
    function bigShip(k) { if (!SPR.shipsBig) SPR.shipsBig = []; return SPR.shipsBig[k] || (SPR.shipsBig[k] = sprite(210, 110, c => paintShip(c, k), 3.2)); }
    function drawBigShip(c, k, x, y, sc, bob) {
      const s = bigShip(k), w = 210 * sc, h = 110 * sc, yy = y + Math.sin(g.t * 1.3) * (bob || 0), S = SHIPS[k];
      c.globalCompositeOperation = 'lighter';
      for (const e of S.eng) { const len = (70 + Math.random() * 14) * e[2] * sc, hh = 22 * e[2] * sc; c.drawImage(SPR.flame, x + e[0] * sc - len + 10 * sc, yy + e[1] * sc - hh / 2, len, hh); }
      c.globalCompositeOperation = 'source-over';
      for (const e of S.eng) gfx.glow(c, x + e[0] * sc, yy + e[1] * sc, 40 * sc * e[2], '#6fc8ff', 0.5);
      c.drawImage(s.img, x - w / 2, yy - h / 2, w, h);
    }
    function heading(c, small, bigT, col) {
      c.fillStyle = col; c.fillRect(96, 84, 54, 4);
      txt(c, small, 96, 118, 24, col, 'left', 'ui', 700);
      txt(c, bigT, 94, 178, 62, '#ffffff', 'left', 'display');
    }
    function credits(c) {
      panel(c, 1500, 80, 324, 76, C.shard);
      txt(c, 'CREDITS', 1524, 118, 20, C.dim, 'left', 'ui', 700);
      txt(c, fmt(save.credits), 1800, 119, 36, C.shard, 'right', 'display');
    }
    function pips(c, x, y, n, max, col) { for (let i = 0; i < max; i++) { c.fillStyle = i < n ? col : 'rgba(255,255,255,0.13)'; c.fillRect(x + i * 20, y - 9, 14, 18); } }
    function toast(c) {
      const m = g.menu; if (m.msgT <= 0) return;
      c.globalAlpha = clamp(m.msgT * 3, 0, 1); c.font = '700 26px ' + gfx.FONT_UI; const w = c.measureText(m.msg).width + 70;
      panel(c, W / 2 - w / 2, H - 170, w, 56, m.bad ? C.hurt : C.ok, 0.92); txt(c, m.msg, W / 2, H - 141, 26, m.bad ? '#ffc0c8' : '#d8ffe8', 'center', 'ui', 700); c.globalAlpha = 1;
    }
    function dim(c, a) { c.fillStyle = 'rgba(5,7,13,' + a + ')'; c.fillRect(0, 0, W, H); }
    function drawHangar(c) {
      const m = g.menu, acc = '#6ea8ff';
      drawBackdrop(c, g.t * 26); dim(c, m.screen === 'main' ? 0.5 : 0.72);
      if (m.screen === 'main') {
        const ns = nextSec(), NS = SECTORS[ns];
        heading(c, 'COMET LANCER', 'HANGAR', acc); credits(c);
        for (let i = 0; i < MAIN.length; i++) {
          const y = 262 + i * 92, sel = i === m.idx;
          panel(c, 96, y, 700, 76, sel ? acc : null, sel ? 0.9 : 0.55);
          if (sel) { c.fillStyle = ha(acc, 0.16); c.fillRect(98, y + 2, 696, 72); c.fillStyle = acc; c.fillRect(96, y + 10, 5, 56); }
          txt(c, MAIN[i], 130, y + 39, 30, sel ? '#ffffff' : C.dim, 'left', 'ui', 700);
          const sub = i === 0 ? (save.done ? 'Fly again \u00b7 ' : '') + 'Sector ' + (ns + 1) + ' \u00b7 ' + NS.name : i === 1 ? (save.reached + 1) + ' of 8 open' : i === 2 ? GUNS[save.gun].name + ' fitted' : i === 3 ? SHIPS[save.ship].name : i === 4 ? '\u2039  ' + DIFFS[save.diff].name + '  \u203a' : 'Bank the score';
          txt(c, sub, 772, y + 39, 22, sel ? (i === 0 ? NS.accent : '#ffffff') : C.faint, 'right', 'ui', 600);
        }
        txt(c, m.idx === 4 ? DIFFS[save.diff].note : m.idx === 0 ? NS.sub + '. One press and you are flying.' : m.idx === 2 ? 'Spend credits on guns and ship systems.' : m.idx === 3 ? 'Four hulls. Three are earned in the campaign.' : m.idx === 1 ? 'Replay any open sector for a better medal.' : 'Leave the hangar. Your progress is saved.', 100, 840, 24, C.dim, 'left', 'ui', 600);
        // the ship on the catapult and its fit
        panel(c, 880, 262, 944, 536, SHIPS[save.ship].trim, 0.55);
        drawBigShip(c, save.ship, 1352, 440, 2.6, 8);
        txt(c, SHIPS[save.ship].name, 916, 306, 34, '#ffffff', 'left', 'display'); txt(c, SHIPS[save.ship].role, 916, 344, 22, SHIPS[save.ship].trim, 'left', 'ui', 700);
        let x = 916; const y = 640;
        for (const U of UPS) { txt(c, U.name, x, y, 17, C.dim, 'left', 'ui', 700); pips(c, x, y + 28, save.up[U.id], U.cost.length, C.gold); x += 150; }
        txt(c, 'MEDALS', 916, 728, 17, C.dim, 'left', 'ui', 700);
        for (let i = 0; i < 8; i++) { medalIcon(c, 1040 + i * 62, 742, 17, save.medals[i]); txt(c, String(i + 1), 1040 + i * 62, 780, 15, i <= save.reached ? C.dim : C.faint, 'center', 'ui', 700); }
        if (save.done) txt(c, 'CAMPAIGN COMPLETE', 1790, 742, 20, C.gold, 'right', 'ui', 700);
        hints(c, m.idx === 4 ? [['stick', 'Choose'], ['A', 'Change']] : [['stick', 'Choose'], ['A', m.idx === 0 ? 'Launch' : 'Select']]);
      } else if (m.screen === 'map') {
        heading(c, 'CAMPAIGN', 'SECTOR SELECT', acc); credits(c);
        for (let i = 0; i < 8; i++) {
          const x = 96 + (i % 4) * 436, y = 250 + (i >> 2) * 348, sel = i === m.sub, open = i <= save.reached, S = SECTORS[i];
          panel(c, x, y, 416, 322, sel ? S.accent : null, 0.85);
          if (thumbs[i]) { c.globalAlpha = open ? 1 : 0.25; c.drawImage(thumbs[i], x, y + 4, 416, 230); c.globalAlpha = 1; }
          c.fillStyle = 'rgba(7,10,18,0.5)'; c.fillRect(x, y + 190, 416, 44);
          txt(c, (i + 1) + '  ' + S.name, x + 18, y + 213, 24, open ? '#ffffff' : C.faint, 'left', 'ui', 700);
          txt(c, open ? S.sub : 'LOCKED', x + 18, y + 262, 20, open ? S.accent : C.faint, 'left', 'ui', 700);
          txt(c, open ? 'Warden: ' + BOSSES[S.boss].name : '', x + 18, y + 292, 18, C.dim, 'left', 'ui', 600);
          if (save.best[i]) txt(c, fmt(save.best[i]), x + 340, y + 262, 20, C.ui, 'right', 'ui', 700);
          medalIcon(c, x + 378, y + 264, 17, save.medals[i]);
          if (sel) { c.strokeStyle = S.accent; c.lineWidth = 4; rr(c, x - 3, y - 3, 422, 328, 12); c.stroke(); }
        }
        hints(c, [['stick', 'Choose'], ['A', 'Launch'], ['B', 'Back']]);
      } else if (m.screen === 'arm') {
        heading(c, 'SPEND YOUR SHARDS', 'ARMOURY', acc); credits(c);
        txt(c, 'GUN LINES', 96, 252, 20, C.dim, 'left', 'ui', 700); txt(c, 'SHIP SYSTEMS', 700, 252, 20, C.dim, 'left', 'ui', 700);
        for (let i = 0; i < 11; i++) {
          const gun = i < 5, x = gun ? 96 : 700, y = 274 + (gun ? i : i - 5) * 88, sel = i === m.sub, col = gun ? GUNCOL[i] : C.gold;
          panel(c, x, y, 574, 74, sel ? col : null, sel ? 0.92 : 0.6);
          if (sel) { c.fillStyle = ha(gun ? GUNCOL[i] : '#ffd070', 0.13); c.fillRect(x + 2, y + 2, 570, 70); c.fillStyle = col; c.fillRect(x, y + 10, 5, 54); }
          if (gun) {
            const G = GUNS[i], own = save.guns[i];
            c.fillStyle = col; c.globalAlpha = own ? 1 : 0.45; c.fillRect(x + 26, y + 27, 20, 20); c.globalAlpha = 1;
            txt(c, G.name, x + 64, y + 38, 28, own ? '#ffffff' : C.dim, 'left', 'ui', 700);
            txt(c, save.gun === i ? 'FITTED' : own ? 'OWNED' : fmt(G.cost), x + 548, y + 38, 22, save.gun === i ? C.ok : own ? C.dim : save.credits >= G.cost ? C.shard : C.hurt, 'right', 'ui', 700);
          } else {
            const U = UPS[i - 5], lv = save.up[U.id], max = U.cost.length;
            txt(c, U.name, x + 26, y + 38, 26, '#ffffff', 'left', 'ui', 700);
            pips(c, x + 270, y + 38, lv, max, C.gold);
            txt(c, lv >= max ? 'MAX' : fmt(U.cost[lv]), x + 548, y + 38, 22, lv >= max ? C.dim : save.credits >= U.cost[lv] ? C.shard : C.hurt, 'right', 'ui', 700);
          }
        }
        // what the highlighted item does
        panel(c, 1304, 274, 520, 514, m.sub < 5 ? GUNCOL[m.sub] : C.gold, 0.7);
        if (m.sub < 5) {
          const G = GUNS[m.sub];
          txt(c, G.name, 1334, 322, 34, GUNCOL[m.sub], 'left', 'display');
          wrap(c, G.note, 1334, 378, 460, 24, C.ui, 32);
          txt(c, 'Capsules marked P raise a gun to power 4 in flight.', 1334, 520, 19, C.dim, 'left', 'ui', 600);
          txt(c, 'Swap fitted guns in flight with ' + keyOf('LB') + ' and ' + keyOf('RB') + '.', 1334, 550, 19, C.dim, 'left', 'ui', 600);
          c.save(); c.beginPath(); c.rect(1334, 590, 460, 170); c.clip(); c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(1334, 590, 460, 170);
          put(c, SPR.ships[save.ship], 1420, 675, 0, 0.9, 0.9); c.globalCompositeOperation = 'lighter';
          const ph = (g.t * 1.6) % 1;
          for (let k = 0; k < 3; k++) { const u = (ph + k / 3) % 1, bx = 1500 + u * 300; if (m.sub === 0) { c.drawImage(SPR.shot[0], bx, 662); c.drawImage(SPR.shot[0], bx, 678); } else if (m.sub === 1) for (let j = -2; j <= 2; j++) c.drawImage(SPR.shot[1], bx, 670 + j * u * 34); else if (m.sub === 2) c.drawImage(SPR.shot[2], bx - 40, 675 - SPR.shot[2].height / 2); else if (m.sub === 3) for (const j of [-1, 1]) c.drawImage(SPR.shot[3], bx, 668 + j * Math.sin(u * 3.1) * 56); else for (const j of [-1, 1]) c.drawImage(SPR.wave, bx, 635 + j * Math.sin(u * 9) * 40); }
          c.restore();
        } else {
          const U = UPS[m.sub - 5], lv = save.up[U.id], max = U.cost.length;
          txt(c, U.name, 1334, 322, 34, C.gold, 'left', 'display');
          txt(c, 'NOW', 1334, 386, 18, C.dim, 'left', 'ui', 700); const n = wrap(c, U.note[lv], 1334, 418, 460, 24, C.ui, 32);
          if (lv < max) { txt(c, 'NEXT', 1334, 440 + n * 32, 18, C.shard, 'left', 'ui', 700); wrap(c, U.note[lv + 1], 1334, 472 + n * 32, 460, 24, '#ffffff', 32); }
          else txt(c, 'Fully upgraded.', 1334, 440 + n * 32, 22, C.ok, 'left', 'ui', 700);
        }
        hints(c, [['stick', 'Choose'], ['A', m.sub < 5 && save.guns[m.sub] ? 'Fit' : 'Buy'], ['B', 'Back']]);
      } else {
        heading(c, 'THE FLIGHT LINE', 'SHIPS', acc); credits(c);
        for (let k = 0; k < 4; k++) {
          const S = SHIPS[k], x = 96 + k * 436, y = 262, sel = k === m.sub, open = shipOpen(k);
          panel(c, x, y, 416, 560, sel ? S.trim : null, sel ? 0.9 : 0.6);
          if (sel) { c.strokeStyle = S.trim; c.lineWidth = 4; rr(c, x - 3, y - 3, 422, 566, 12); c.stroke(); }
          c.globalAlpha = open ? 1 : 0.3; drawBigShip(c, k, x + 214, y + 130, sel ? 1.7 : 1.5, sel ? 6 : 0); c.globalAlpha = 1;
          txt(c, S.name, x + 26, y + 250, 30, open ? '#ffffff' : C.dim, 'left', 'display'); txt(c, S.role, x + 26, y + 286, 20, S.trim, 'left', 'ui', 700);
          const names = ['HULL', 'SPEED', 'LANCE', 'SUPPORT'];
          for (let i = 0; i < 4; i++) { txt(c, names[i], x + 26, y + 330 + i * 30, 17, C.dim, 'left', 'ui', 700); pips(c, x + 130, y + 330 + i * 30, S.stats[i], 5, open ? S.trim : 'rgba(255,255,255,0.3)'); }
          wrap(c, open ? S.note : S.unlock[1] + ' to earn this ship.', x + 26, y + 462, 366, 19, open ? C.ui : C.warn, 25);
          txt(c, save.ship === k ? 'ON THE CATAPULT' : open ? '' : 'LOCKED', x + 390, y + 536, 18, save.ship === k ? C.ok : C.faint, 'right', 'ui', 700);
        }
        hints(c, [['stick', 'Choose'], ['A', 'Fly this ship'], ['B', 'Back']]);
      }
      toast(c);
    }

    /* ---------- after a sector: the tally, a word from the radio, and the last page ---------- */
    function openStory(ids, then) { hush(); g.mode = 'story'; g.story = { ids, i: 0, t: 0, then, lines: null }; g.menu.lock = 0.4; AG.audio.speak(ids[0]); }
    function updStory(dt, ctl) {
      const s = g.story, m = g.menu; s.t += dt;
      if (m.lock > 0) { m.lock -= dt; return; }
      if (!ctl.hit.a) return;
      const L = LINES[s.ids[s.i]][1];
      if (s.t * 46 < L.length) { s.t = 99; return; }
      AG.audio.hush(); sfx.tick(1000);
      if (++s.i >= s.ids.length) { const f = s.then; g.story = null; f(); }
      else { s.t = 0; s.lines = null; m.lock = 0.25; AG.audio.speak(s.ids[s.i]); }
    }
    function drawStory(c) {
      const s = g.story, id = s.ids[s.i], L = LINES[id], col = WHO[L[0]][1];
      drawBackdrop(c, g.t * 40); dim(c, 0.62);
      if (s.end) { drawBigShip(c, save.ship, 620 + Math.sin(g.t * 0.5) * 30, 330, 1.8, 10); }
      panel(c, 260, 560, 1400, 300, col, 0.9);
      c.drawImage(portrait(L[0]), 292, 592, 236, 236); c.strokeStyle = ha(col, 0.7); c.lineWidth = 3; c.strokeRect(292, 592, 236, 236);
      txt(c, WHO[L[0]][0], 566, 618, 24, col, 'left', 'ui', 700);
      txt(c, s.end ? 'THE CRUCIBLE IS DARK' : 'SECTOR ' + (g.sec + 1) + ' \u00b7 ' + g.S.name + ' \u00b7 CLEAR', 1630, 618, 20, C.dim, 'right', 'ui', 700);
      if (!s.lines) s.lines = wrapLines(c, L[1], 1040, 34);
      let left = Math.floor(s.t * 46);
      for (let i = 0; i < s.lines.length && left > 0; i++) { txt(c, s.lines[i].slice(0, left), 566, 682 + i * 46, 34, '#f4f8fc', 'left', 'ui', 600); left -= s.lines[i].length + 1; }
      if (s.t * 46 >= L[1].length && Math.floor(g.t * 2) % 2) { c.fillStyle = col; c.beginPath(); c.moveTo(1610, 822); c.lineTo(1630, 822); c.lineTo(1620, 836); c.closePath(); c.fill(); }
      hints(c, [['A', s.t * 46 < L[1].length ? 'Skip' : 'Continue']]);
    }
    function updDebrief(dt, ctl) {
      const m = g.menu; m.t += dt;
      if (m.lock > 0) { m.lock -= dt; return; }
      if (!ctl.hit.a) return;
      if (m.t < 2.4) { m.t = 9; m.lock = 0.2; return; }
      sfx.select();
      const sec = g.result.sec;
      if (sec === 7) { openStory(['lancer-end-1', 'lancer-end-2'], () => { g.mode = 'ending'; g.menu.t = 0; g.menu.lock = 1.5; }); g.story.end = true; }
      else openStory(['lancer-after-' + (sec + 1)], goHangar);
    }
    function drawDebrief(c) {
      const r = g.result, m = g.menu, S = SECTORS[r.sec], t = m.t;
      drawBackdrop(c, g.dist + g.t * 60); dim(c, 0.66);
      c.fillStyle = S.accent; c.fillRect(W / 2 - 27, 150, 54, 4);
      txt(c, 'SECTOR ' + (r.sec + 1) + ' \u00b7 ' + S.name, W / 2, 186, 26, S.accent, 'center', 'ui', 700);
      txt(c, 'SECTOR CLEAR', W / 2, 252, 66, '#ffffff', 'center', 'display');
      panel(c, 360, 330, 720, 470, S.accent, 0.82);
      const rows = [['Sector score', fmt(r.score)], ['Tithe destroyed', Math.round(r.pct * 100) + '%'], ['Ships lost', String(r.lost)], ['Clear bonus', '+' + fmt(r.bonus)], ['Total', fmt(r.total)]];
      for (let i = 0; i < rows.length; i++) {
        if (t < 0.3 + i * 0.3) break;
        const y = 390 + i * 76, last = i === 4;
        if (last) { c.fillStyle = C.line; c.fillRect(396, y - 40, 648, 2); }
        txt(c, rows[i][0], 396, y, last ? 30 : 26, last ? '#ffffff' : C.dim, 'left', 'ui', 700);
        txt(c, rows[i][1], 1044, y, last ? 44 : 30, last ? S.accent : '#ffffff', 'right', last ? 'display' : 'ui', 700);
      }
      if (r.best && t > 1.8) txt(c, 'SECTOR BEST', 1044, 752, 20, C.gold, 'right', 'ui', 700);
      panel(c, 1120, 330, 440, 470, MEDCOL[r.medal], 0.82);
      if (t > 1.5) {
        const k = clamp((t - 1.5) * 4, 0, 1), sc = 1 + (1 - k) * 0.8;
        c.globalAlpha = k; gfx.glow(c, 1340, 452, 170, MEDCOL[r.medal], 0.35); medalIcon(c, 1340, 440, 74 * sc, r.medal); c.globalAlpha = 1;
        txt(c, MEDAL[r.medal] + ' MEDAL', 1340, 604, 32, MEDCOL[r.medal], 'center', 'display');
        txt(c, r.medal === 3 ? 'No ships lost, 85% or more destroyed' : r.medal === 2 ? 'Gold: lose no ships, destroy 85%' : 'Silver: lose one ship at most, destroy 65%', 1340, 646, 18, C.dim, 'center', 'ui', 600);
      }
      if (t > 2.1) {
        put(c, SPR.shard, 1238, 716, 0, 1.2, 1.2); txt(c, '+' + fmt(r.credits) + ' credits', 1266, 717, 30, C.shard, 'left', 'ui', 700);
        if (r.ships.length) txt(c, 'NEW SHIP: ' + r.ships.join(', '), 1340, 766, 22, C.ok, 'center', 'ui', 700);
      }
      if (t > 2.4) hints(c, [['A', 'Continue']]);
    }
    function updFail(dt, ctl) {
      const m = g.menu; m.t += dt;
      const d = nav(ctl, dt);
      if (m.lock > 0) { m.lock -= dt; return; }
      if (d[1]) { m.idx = (m.idx + d[1] + 3) % 3; sfx.move(); }
      if (!ctl.hit.a) return;
      if (m.idx === 0) { sfx.start(); hush(); retry(); }
      else if (m.idx === 1) { sfx.back(); bankPartial(); goHangar(); }
      else { sfx.back(); bankPartial(); g.over = true; }
    }
    function drawFail(c) {
      const m = g.menu, opts = ['RETRY FROM CHECKPOINT', 'RETURN TO HANGAR', 'END SESSION'], subs = [g.cp.n ? 'Beacon ' + g.cp.n + ' \u00b7 full ships and bombs' : 'From the start of the sector', 'Keep half the shards you gathered', 'Bank the score'];
      dim(c, 0.72);
      c.fillStyle = C.hurt; c.fillRect(W / 2 - 27, 250, 54, 4);
      txt(c, 'SECTOR ' + (g.sec + 1) + ' \u00b7 ' + g.S.name, W / 2, 286, 26, C.hurt, 'center', 'ui', 700);
      txt(c, 'SHIP LOST', W / 2, 352, 66, '#ffffff', 'center', 'display');
      for (let i = 0; i < 3; i++) {
        const y = 450 + i * 96, sel = i === m.idx;
        panel(c, W / 2 - 400, y, 800, 78, sel ? C.hurt : null, sel ? 0.92 : 0.6);
        if (sel) { c.fillStyle = 'rgba(255,74,106,0.14)'; c.fillRect(W / 2 - 398, y + 2, 796, 74); }
        txt(c, opts[i], W / 2 - 366, y + 40, 28, sel ? '#ffffff' : C.dim, 'left', 'ui', 700);
        txt(c, subs[i], W / 2 + 372, y + 40, 20, sel ? '#ffc0c8' : C.faint, 'right', 'ui', 600);
      }
      hints(c, [['stick', 'Choose'], ['A', 'Select']]);
    }
    function updEnding(dt, ctl) {
      const m = g.menu; m.t += dt;
      if (m.lock > 0) { m.lock -= dt; return; }
      if (ctl.hit.a && m.t > 3) { sfx.select(); g.over = true; }
    }
    function drawEnding(c) {
      const t = g.menu.t, gold = save.medals.filter(x => x === 3).length;
      drawBackdrop(c, g.t * 70);
      c.fillStyle = 'rgba(255,190,120,' + (0.1 + 0.05 * Math.sin(g.t)) + ')'; c.fillRect(0, 0, W, H); dim(c, 0.3);
      drawBigShip(c, save.ship, 560 + Math.sin(g.t * 0.6) * 40, 600, 2, 14);
      drawWeather(c, 0.6);
      c.globalAlpha = clamp(t * 0.8, 0, 1);
      c.fillStyle = C.gold; c.fillRect(1010, 250, 54, 4);
      txt(c, 'THE LANTERN WORLDS ENDURE', 1010, 288, 26, C.gold, 'left', 'ui', 700);
      txt(c, 'CAMPAIGN', 1008, 356, 64, '#ffffff', 'left', 'display'); txt(c, 'COMPLETE', 1008, 430, 64, '#ffffff', 'left', 'display');
      c.globalAlpha = clamp((t - 1) * 0.8, 0, 1);
      panel(c, 1010, 500, 720, 300, C.gold, 0.7);
      const rows = [['Difficulty', DIFFS[save.diff].name], ['Session score', fmt(g.score)], ['Tithe destroyed, all sorties', fmt(save.kills)], ['Gold medals', gold + ' of 8']];
      for (let i = 0; i < 4; i++) { txt(c, rows[i][0], 1044, 552 + i * 62, 24, C.dim, 'left', 'ui', 700); txt(c, rows[i][1], 1696, 552 + i * 62, 28, '#ffffff', 'right', 'ui', 700); }
      for (let i = 0; i < 8; i++) medalIcon(c, 1052 + i * 56, 850, 17, save.medals[i]);
      txt(c, gold < 8 ? 'Every sector can still be flown for gold, on any difficulty.' : 'Every medal gold. Nothing left to prove.', 1010, 920, 22, C.dim, 'left', 'ui', 600);
      c.globalAlpha = 1;
      if (t > 3) hints(c, [['A', 'The end']]);
    }

    /* ---------- music: the stage theme, a warden theme and a hangar theme. A track that is not there falls back to the stage theme ---------- */
    const noTrack = {};
    function tune() {
      const m = AG.audio.music; if (!m || !m.id) return;
      let want = g.mode === 'play' || g.mode === 'fail' ? ((g.boss && !g.boss.d.mid) || (g.warnT > 0 && g.pend && !BOSSES[g.pend].mid) ? 'lancer-boss' : 'lancer') : 'lancer-hangar';
      if (noTrack[want]) want = 'lancer';
      if (m.id !== want) m.play(want);
      else if (m.synth && want !== 'lancer') noTrack[want] = true;
    }

    /* ---------- frame ---------- */
    function update(dt, ctl) {
      if (g.over) return;
      dt = Math.min(dt, 0.05); if (!(dt > 0)) return;
      g.t += dt;
      banner.update(dt); pops.update(dt);
      if (!demo) { updComm(dt); tune(); }
      if (g.mode === 'play') updField(dt, ctl);
      else if (g.mode === 'hangar') updHangar(dt, ctl);
      else if (g.mode === 'debrief') updDebrief(dt, ctl);
      else if (g.mode === 'story') updStory(dt, ctl);
      else if (g.mode === 'fail') updFail(dt, ctl);
      else if (g.mode === 'ending') updEnding(dt, ctl);
    }
    function draw(c) {
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      if (g.mode === 'play' || g.mode === 'fail') {
        drawField(c);
        if (g.mode === 'fail') drawFail(c);
        else if (!demo) {
          drawHud(c);
          if (g.fade > 0) { c.globalAlpha = g.fade; c.fillStyle = '#05070d'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
          if (g.phase === 'clear' && g.phaseT > 2.6) { c.globalAlpha = clamp((g.phaseT - 2.6) / 0.8, 0, 1); c.fillStyle = '#05070d'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
          banner.draw(c);
        }
      }
      else if (g.mode === 'hangar') drawHangar(c);
      else if (g.mode === 'debrief') drawDebrief(c);
      else if (g.mode === 'story') drawStory(c);
      else if (g.mode === 'ending') drawEnding(c);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    }

    /* ---------- the pilot that flies the attract mode (and the tests): it scores every heading by what it would fly into ---------- */
    const DIRS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.71, 0.71], [0.71, -0.71], [-0.71, 0.71], [-0.71, -0.71]];
    const near = []; let autoT = 0, botLance = false, swapT = 9, botDir = 0, botFocus = false;
    function riskAt(qx, qy, t) {
      let cost = 0;
      const hr = ship.hit + 15;
      for (let i = 0; i < near.length; i++) { const b = near[i], dx = b.x + b.vx * t - qx, dy = b.y + (b.vy + b.g * t * 0.5) * t - qy, d2 = dx * dx + dy * dy, r = b.r * 0.7 + hr; if (d2 < r * r) cost += 900; else if (d2 < (r + 34) * (r + 34)) cost += 40; }
      const ents = g.ents;
      for (let i = 0; i < ents.length; i++) {
        const e = ents[i]; if (e.dead) continue;
        const ex = e.x + (e.vx2 || 0) * t, ey = e.y + (e.vy2 || 0) * t, dx = ex - qx, dy = ey - qy;
        if (e.h2) { if (Math.abs(dx) < e.r + 34 && Math.abs(dy) < e.h2 + 30) cost += 900; continue; }
        const r = e.r * 0.72 + 44; const d2 = dx * dx + dy * dy;
        if (d2 < r * r) cost += 900; else if (d2 < (r + 50) * (r + 50)) cost += 30;
        if (e.kind === 'mine' && d2 < 190 * 190) cost += 200;
        if (e.kind === 'diver' && e.state === 0 && Math.abs(dy) < 70 && dx > 0) cost += 60;
      }
      const b = g.boss;
      if (b && b.state !== 'dying' && b.state !== 'flee') {
        if (b.d.wall) { if (qx > b.x - 330) cost += 900; }
        else { const dx = (qx - b.x) / (b.d.rx + 70), dy = (qy - b.y) / (b.d.ry + 60); if (dx * dx + dy * dy < 1) cost += 900; else if (qx > b.x - b.d.rx - 260) cost += 60; }
      }
      for (let i = 0; i < g.zones.length; i++) {
        const z = g.zones[i]; if (z.dead) continue;
        const zt = z.t + t, live = zt > z.warn - 0.22 && zt < z.warn + z.dur + 0.1;
        if (z.ty === 'bolt' || z.ty === 'flare') { const zx = z.wx !== null ? z.x - g.speed * t : z.x, dx = Math.abs(qx - zx); if (dx < z.w / 2 + 34) cost += live ? 900 : zt > z.warn - 0.7 ? 120 : 14; }
        else if (z.ty === 'beam') { if (Math.abs(qy - z.y) < z.h / 2 + 34 && qx < z.x) cost += live ? 900 : 60; }
        else if (z.ty === 'lane') { if (Math.abs(qy - z.y) < z.h / 2 + 22) cost += live ? 900 : zt > z.warn - 0.8 ? 200 : 20; }
        else if (z.ty === 'charge') { if (Math.abs(qy - z.y) < z.h / 2 + 40) cost += zt > z.warn - 0.5 ? 900 : 150; }
        else if (z.ty === 'mark') { const dx = qx - z.x, dy = qy - z.y; if (dx * dx + dy * dy < 150 * 150) cost += zt > z.warn - 0.4 ? 500 : 60; }
        else if (z.ty === 'edge') { if (Math.abs(qy - z.y) < 70 && qx < 520) cost += 300; }
      }
      for (let i = 0; i < g.gates.length; i++) {
        const q = g.gates[i], gx = q.wx - g.dist - g.speed * t, cyc = ((g.t + t - q.t0 + q.ph) % q.per) / q.per, dx = qx - gx;
        if (cyc >= 0.56 && Math.abs(dx) < 54) cost += 900;
        else if (dx > -260 && dx < 0) cost += cyc > 0.3 && cyc < 0.97 ? 240 : -30;         // wait back while it is live or about to be; go when it has just gone dark
      }
      for (let i = 0; i < g.wells.length; i++) { const w = g.wells[i], dx = w.wx - g.dist - g.speed * t - qx, dy = w.y - qy, d2 = dx * dx + dy * dy; if (d2 < 110 * 110) cost += 900; else if (d2 < 260 * 260) cost += 160 * (1 - Math.sqrt(d2) / 260); }
      const tx = g.dist + g.speed * t + qx, fl = Math.min(floorAt(tx), floorAt(tx + 60), floorAt(tx + 130)), ce = Math.max(ceilAt(tx), ceilAt(tx + 60), ceilAt(tx + 130));
      if (qy > fl - 34 || qy < ce + 34) cost += 900; else if (qy > fl - 74 || qy < ce + 74) cost += 50;
      if (qy < TOP + 30 || qy > BOT - 30) cost += 25;
      return cost;
    }
    function ai(ctl, dt) {
      if (g.over) return;
      if (g.mode !== 'play') { autoT += dt; if (autoT > 0.55) { autoT = 0; ctl.hit.a = true; ctl.pad.a = true; } return; }
      if (!p.alive || g.phase !== 'fly') return;
      near.length = 0;
      for (let i = 0; i < nB; i++) { const b = B[i]; if (Math.abs(b.x - p.x) < 520 && Math.abs(b.y - p.y) < 520) near.push(b); }
      // something to shoot at: the warden's level, a capsule, or the nearest machine ahead
      let ty = (bandLo(p.x) + bandHi(p.x)) / 2, txw = 360, best = 1e9, ahead = 0;
      for (const e of g.ents) { if (e.dead || e.kind === 'plate' || e.x < p.x + 60 || e.x > W + 40) continue; if (Math.abs(e.y - p.y) < 60) ahead++; const d = (e.x - p.x) * 0.4 + Math.abs(e.y - p.y) + (e.count ? 0 : 160); if (d < best) { best = d; ty = e.y; } }
      const b = g.boss;
      if (b && b.state !== 'enter' && b.state !== 'dying' && b.state !== 'flee') { if (b.guards > 0 && best < 1e9) { /* guards first */ } else ty = b.d.wall ? ty : b.y + b.d.core[1] * 0.5; txw = b.d.wall ? 420 : 330; }
      for (const q of g.caps) if (q.x > 120 && q.x < W * 0.75) { ty = q.y; txw = clamp(q.x, X0 + 40, X1 - 40); }
      const sp = 600 * g.spd;
      let bi = 0, bf = false, bc = 1e9, worst = 0;
      for (let f = 0; f < 2; f++) {
        const v = sp * (f ? 0.45 : 1);
        for (let k = 0; k < DIRS.length; k++) {
          const d = DIRS[k]; let cost = f ? 6 : 0, qx = p.x, qy = p.y;
          for (let s = 1; s <= 6; s++) {
            const t = s * 0.11;
            qx = clamp(p.x + d[0] * v * t, X0, X1); qy = clamp(p.y + d[1] * v * t, TOP, BOT);
            cost += riskAt(qx, qy, t) * (s <= 2 ? 1.6 : s <= 4 ? 1 : 0.6);
          }
          cost += Math.abs(qx - txw) * 0.05 + Math.abs(qy - ty) * 0.11 + (k === botDir && f === (botFocus ? 1 : 0) ? -4 : 0);
          if (cost < bc) { bc = cost; bi = k; bf = !!f; }
          if (cost > worst) worst = cost;
        }
      }
      botDir = bi; botFocus = bf;
      ctl.mx = DIRS[bi][0]; ctl.my = DIRS[bi][1];
      if (bf) ctl.pad.x = true;
      ctl.pad.a = true;
      // bomb when every way out is bad
      if (bc > 1400 && p.bombs > 0 && p.inv <= 0 && p.bombT <= 0) { ctl.hit.b = true; ctl.pad.b = true; }
      // the lance: charge when there is a line of targets or a warden in front
      const lined = b && b.state !== 'enter' && b.state !== 'dying' && b.state !== 'flee' && !b.d.wall && Math.abs(b.y - p.y) < b.d.ry + 30;
      if (!botLance && p.lanceT <= 0 && p.energy >= 0.5 && (lined || ahead >= 3)) botLance = true;
      if (botLance) { if (p.lanceT > 0 || p.energy < 0.2) botLance = false; else if (p.charge < Math.min(p.energy, 0.95) - 0.03) { ctl.pad.rt = true; ctl.rt = 1; } else botLance = false; }
      swapT -= dt; if (swapT <= 0 && owned.length > 1) { swapT = demo ? 11 : 40; ctl.hit.rb = true; ctl.pad.rb = true; }
    }

    /* ---------- for the tests ---------- */
    g.debug = {
      get save() { return save; }, get counts() { return { bullets: nB, shots: nS, shards: nD, fx: nF, ents: g.ents.length, zones: g.zones.length }; },
      start(i, at) { const sc = buildScript(i); let u = 0; if (typeof at === 'number') u = at; else if (at) { const ev = sc.ev.filter(e => e.k === (at === 'boss' ? 'boss' : at === 'mid' ? 'mid' : 'cp')); if (ev.length) u = Math.max(0, ev[at === 'boss' || at === 'mid' ? 0 : Math.min(ev.length - 1, parseInt(at.slice(2), 10) - 1 || 0)].d - (at === 'boss' || at === 'mid' ? 500 : 0)); } startSector(i, u || 0); },
      god(on) { g.god = on !== false; }, credits(n) { save.credits += n; }, hangar() { goHangar(); }, menu(screen, sub) { g.mode = 'hangar'; g.menu.screen = screen; g.menu.sub = sub || 0; g.menu.lock = 0; },
      hurtBoss(k) { if (g.boss) g.boss.hp = Math.min(g.boss.hp, g.boss.hp0 * k); }, say(id) { say(id); }, fail() { g.lives = 1; p.hull = 1; p.shield = false; p.inv = 0; hurt(); }, thumbs() { for (let i = 0; i < 8; i++) if (!thumbs[i]) thumb(i); },
      get player() { return p; }, get pos() { return { dist: g.dist, u: g.u, L: g.L }; }
    };

    if (demo) {
      const i = Math.floor(rand(8)), sc = buildScript(i), cps = sc.ev.filter(e => e.k === 'cp');
      startSector(i, chance(0.3) ? 0 : cps[Math.floor(rand(Math.max(1, cps.length - 1)))].d);
      g.fade = 0;
    } else { g.scene = buildScene(nextSec()); g.scene.i = nextSec(); loadout(); }

    return {
      update, draw, ai, state: g,
      get over() { return g.over; },
      get score() { return g.score + g.secScore; },
      summary: () => (g.sessSectors ? g.sessSectors + (g.sessSectors === 1 ? ' sector cleared' : ' sectors cleared') : 'No sector cleared') + ' \u00b7 ' + (save.done ? 'campaign complete' : 'sector ' + (save.reached + 1) + ' open') + ' \u00b7 ' + DIFFS[save.diff].name
    };
  }

  AG.games.push({
    id: ID, title: 'Comet Lancer', music: 'lancer', tracks: ['lancer-boss', 'lancer-hangar'], voices: Object.keys(LINES), volume: 2, bloom: 0.42,
    genre: 'Side-scrolling shooter campaign',
    tagline: 'Eight sectors, eight wardens and one lance. Fly the caverns, storms and shipyards of the Tithe, bank shards in the armoury, earn new ships, and put out the Crucible.',
    accent: '#6ea8ff', accent2: '#ffd84d',
    controls: [['Fly', 'stick'], ['Fire', 'A'], ['Lance \u00b7 hold, release', 'RT2'], ['Bomb', 'B'], ['Focus', 'X'], ['Swap gun', 'LB'], ['Swap gun', 'RB']],
    tips: 'Shards from wrecks fill the lance and are the credits you spend in the armoury. Hold the lance to charge it, release to burn a line through everything. Focus slows the ship and shows exactly where it can be hit.',
    create
  });
})();
