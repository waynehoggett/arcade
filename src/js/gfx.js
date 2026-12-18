'use strict';
/* Afterglow Arcade: rendering. One canvas scaled to a 1920x1080 world, a cheap bloom pass,
   screen shake / flash / hit-stop, and the particle, popup and HUD helpers the games share. */
(function () {
  const { clamp, rand, TAU } = AG.u;
  const W = AG.W, H = AG.H;
  const FONT_UI = '"Chakra Petch", "Trebuchet MS", "Segoe UI", sans-serif';
  const FONT_DISPLAY = '"Unbounded", "Arial Black", "Segoe UI", sans-serif';

  let canvas, ctx, scale = 1;
  const mips = [];                 // progressively halved copies of the frame, for bloom
  let vignette = null;

  const gfx = AG.gfx = {
    FONT_UI, FONT_DISPLAY,
    bloomK: 1,           // per-game bloom strength: the bright daylight 3D games turn it down
    get ctx() { return ctx; },
    get scale() { return scale; },

    init(el) {
      canvas = el;
      ctx = canvas.getContext('2d', { alpha: false });
      for (let i = 0; i < 4; i++) { const c = document.createElement('canvas'); mips.push({ c, x: c.getContext('2d') }); }
    },

    /* cssW x cssH is the 16:9 stage in CSS pixels. Backing store follows the device pixel ratio, capped for speed. */
    resize(cssW, cssH) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      let bw = Math.round(cssW * dpr);
      if (bw > 2560) bw = 2560;
      if (bw < 320) bw = 320;
      const bh = Math.round(bw * H / W);
      if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
      scale = bw / W;
      let w = bw, h = bh;
      for (const m of mips) {
        w = Math.max(2, w >> 1); h = Math.max(2, h >> 1);
        m.c.width = w; m.c.height = h;
        m.x.imageSmoothingEnabled = true; m.x.imageSmoothingQuality = 'high';
      }
      vignette = null;
    },

    /* frame wrapper: begin() sets the world transform (with shake); end() adds flash, bloom and vignette */
    begin() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      const s = fx.shakeOffset();
      ctx.setTransform(scale, 0, 0, scale, s.x * scale, s.y * scale);
      return ctx;
    },
    end() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      const cw = canvas.width, ch = canvas.height;
      if (fx.flashA > 0.004) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(0.85, fx.flashA); ctx.fillStyle = fx.flashColor; ctx.fillRect(0, 0, cw, ch);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      }
      if (AG.settings.bloom && gfx.bloomK > 0.01) {
        // halve the frame four times, darken the copies so only bright things survive, add them back on top
        let src = canvas;
        for (let i = 0; i < mips.length; i++) {
          const m = mips[i];
          m.x.globalCompositeOperation = 'copy';
          m.x.drawImage(src, 0, 0, m.c.width, m.c.height);
          if (i === 0) { m.x.globalCompositeOperation = 'multiply'; m.x.drawImage(m.c, 0, 0); }
          src = m.c;
        }
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.globalCompositeOperation = 'lighter';
        const bk = gfx.bloomK;
        ctx.globalAlpha = 0.5 * bk; ctx.drawImage(mips[1].c, 0, 0, cw, ch);
        ctx.globalAlpha = 0.5 * bk; ctx.drawImage(mips[2].c, 0, 0, cw, ch);
        ctx.globalAlpha = 0.45 * bk; ctx.drawImage(mips[3].c, 0, 0, cw, ch);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      }
      if (!vignette) {
        vignette = ctx.createRadialGradient(cw / 2, ch / 2, ch * 0.72, cw / 2, ch / 2, ch * 1.2);
        vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(0,0,0,0.3)');
      }
      ctx.fillStyle = vignette; ctx.fillRect(0, 0, cw, ch);
    },

    /* text in world units. font: 'ui' (Chakra Petch) or 'display' (Unbounded) */
    text(c, str, x, y, size, color, align, font, weight) {
      c.font = (weight || (font === 'display' ? 800 : 700)) + ' ' + size + 'px ' + (font === 'display' ? FONT_DISPLAY : FONT_UI);
      c.textAlign = align || 'left'; c.textBaseline = 'middle';
      c.fillStyle = color || '#fff';
      c.fillText(str, x, y);
    },

    /* soft additive glow blob, drawn from a cached sprite per colour */
    glow(c, x, y, r, color, alpha) {
      const sp = glowSprite(color);
      const pa = c.globalAlpha, po = c.globalCompositeOperation;
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = pa * (alpha === undefined ? 1 : alpha);
      c.drawImage(sp, x - r, y - r, r * 2, r * 2);
      c.globalAlpha = pa; c.globalCompositeOperation = po;
    },

    /* neon outline: translucent fill, coloured stroke, thin white-hot core */
    neon(c, color, lw, fillAlpha) {
      if (fillAlpha) { c.globalAlpha *= fillAlpha; c.fillStyle = color; c.fill(); c.globalAlpha /= fillAlpha; }
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.strokeStyle = color; c.lineWidth = lw; c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = Math.max(1, lw * 0.34); c.stroke();
    },

    /* offscreen canvas helper for pre-rendered backdrops */
    layer(w, h, draw) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      return c;
    }
  };

  const glowCache = new Map();
  function glowSprite(color) {
    let s = glowCache.get(color);
    if (!s) {
      s = gfx.layer(96, 96, (c) => {
        const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
        g.addColorStop(0, color); g.addColorStop(0.25, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.globalAlpha = 0.9; c.fillStyle = g; c.fillRect(0, 0, 96, 96);
        // fade the plateau so the blob is soft
        c.globalCompositeOperation = 'destination-in';
        const a = c.createRadialGradient(48, 48, 0, 48, 48, 48);
        a.addColorStop(0, 'rgba(0,0,0,1)'); a.addColorStop(0.3, 'rgba(0,0,0,0.5)'); a.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = a; c.fillRect(0, 0, 96, 96);
      });
      glowCache.set(color, s);
    }
    return s;
  }

  /* ---- screen effects ---- */
  const fx = AG.fx = {
    trauma: 0, flashA: 0, flashColor: '#fff', freeze: 0, t: 0,
    reset() { fx.trauma = 0; fx.flashA = 0; fx.freeze = 0; },
    shake(amount) { if (!AG.settings.shake) return; fx.trauma = Math.min(1, fx.trauma + amount * (AG.demo ? 0.35 : 1)); },
    flash(color, alpha) { fx.flashColor = color || '#fff'; fx.flashA = Math.max(fx.flashA, (alpha || 0.4) * (AG.demo ? 0.4 : 1)); },
    hitstop(sec) { if (!AG.demo) fx.freeze = Math.max(fx.freeze, sec); },
    update(dt) {
      fx.t += dt;
      fx.trauma = Math.max(0, fx.trauma - dt * 1.7);
      fx.flashA *= Math.exp(-dt * 9);
    },
    shakeOffset() {
      const p = fx.trauma * fx.trauma * 26;
      if (p < 0.05) return ZERO;
      const t = fx.t * 53;
      OFF.x = (Math.sin(t * 1.3) + Math.sin(t * 2.9 + 1.7)) * 0.5 * p;
      OFF.y = (Math.sin(t * 1.7 + 4.1) + Math.sin(t * 3.3 + 0.4)) * 0.5 * p;
      return OFF;
    }
  };
  const ZERO = { x: 0, y: 0 }, OFF = { x: 0, y: 0 };

  /* ---- particles: sparks (streaks), dots, rings ---- */
  AG.Particles = class {
    constructor(max) { this.p = []; this.max = max || 900; }
    add(o) {
      if (this.p.length >= this.max) this.p.shift();
      o.t = 0; o.life = o.life || 0.5; o.size = o.size || 4; o.drag = o.drag === undefined ? 2 : o.drag;
      o.vx = o.vx || 0; o.vy = o.vy || 0; o.g = o.g || 0; o.kind = o.kind || 'spark';
      this.p.push(o);
    }
    burst(x, y, color, n, speed, o) {
      o = o || {};
      for (let i = 0; i < n; i++) {
        const a = rand(TAU), s = speed * rand(0.25, 1);
        this.add({
          x, y, vx: Math.cos(a) * s + (o.vx || 0), vy: Math.sin(a) * s + (o.vy || 0), color: o.colors ? o.colors[i % o.colors.length] : color,
          life: (o.life || 0.6) * rand(0.5, 1), size: (o.size || 4) * rand(0.6, 1.3), kind: o.kind || 'spark', drag: o.drag, g: o.g
        });
      }
    }
    ring(x, y, color, r, life, lw) { this.add({ x, y, color, kind: 'ring', r0: r * 0.15, r1: r, life: life || 0.45, size: lw || 6, drag: 0 }); }
    update(dt) {
      const p = this.p;
      for (let i = p.length - 1; i >= 0; i--) {
        const q = p[i];
        q.t += dt;
        if (q.t >= q.life || (q.minY !== undefined && q.y < q.minY)) { p[i] = p[p.length - 1]; p.pop(); continue; }
        const d = Math.exp(-q.drag * dt);
        q.vx *= d; q.vy = q.vy * d + q.g * dt;
        q.x += q.vx * dt; q.y += q.vy * dt;
      }
    }
    draw(c) {
      const p = this.p;
      if (!p.length) return;
      c.save();
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      for (let i = 0; i < p.length; i++) {
        const q = p[i], k = 1 - q.t / q.life;
        if (q.kind === 'ring') {
          const e = 1 - k * k;
          c.globalAlpha = k; c.strokeStyle = q.color; c.lineWidth = q.size * k + 1;
          c.beginPath(); c.arc(q.x, q.y, q.r0 + (q.r1 - q.r0) * e, 0, TAU); c.stroke();
        } else if (q.kind === 'dot') {
          c.globalAlpha = k; c.fillStyle = q.color;
          const s = q.size * (0.4 + 0.6 * k);
          c.beginPath(); c.arc(q.x, q.y, s, 0, TAU); c.fill();
        } else if (q.kind === 'bubble') {
          c.globalAlpha = k * 0.7; c.strokeStyle = q.color; c.lineWidth = 2;
          c.beginPath(); c.arc(q.x, q.y, q.size, 0, TAU); c.stroke();
        } else {
          c.globalAlpha = k; c.strokeStyle = q.color; c.lineWidth = q.size * k + 0.5;
          c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * 0.045, q.y - q.vy * 0.045); c.stroke();
        }
      }
      c.restore();
    }
  };

  /* ---- floating score popups ---- */
  AG.Popups = class {
    constructor() { this.p = []; }
    add(x, y, str, color, size) { this.p.push({ x, y, str: String(str), color: color || '#fff', size: size || 34, t: 0 }); if (this.p.length > 40) this.p.shift(); }
    update(dt) { for (let i = this.p.length - 1; i >= 0; i--) { const q = this.p[i]; q.t += dt; q.y -= 70 * dt; if (q.t > 0.9) this.p.splice(i, 1); } }
    draw(c) {
      for (const q of this.p) {
        c.globalAlpha = clamp((0.9 - q.t) * 3, 0, 1);
        const pop = 1 + Math.max(0, 0.12 - q.t) * 4;
        gfx.text(c, q.str, q.x, q.y, q.size * pop, q.color, 'center', 'ui', 700);
      }
      c.globalAlpha = 1;
    }
  };

  /* ---- big centre-screen announcements ("WAVE 3", "CLEAN SWEEP") ---- */
  AG.Banner = class {
    constructor() { this.t = 9; this.dur = 0; this.title = ''; this.sub = ''; this.color = '#fff'; }
    show(title, sub, color, dur) { this.title = title; this.sub = sub || ''; this.color = color || '#fff'; this.dur = dur || 2; this.t = 0; }
    update(dt) { this.t += dt; }
    get active() { return this.t < this.dur; }
    draw(c) {
      if (this.t >= this.dur || AG.demo) return;      // the attract mode stays clean behind the menu
      const a = clamp(Math.min(this.t * 5, (this.dur - this.t) * 3), 0, 1);
      const slide = (1 - Math.min(1, this.t * 4)) * 60;
      c.globalAlpha = a;
      // afterimage trail under the headline, the arcade's signature
      for (let i = 3; i >= 1; i--) { c.globalAlpha = a * 0.16 * (4 - i) / 3; gfx.text(c, this.title, W / 2 - slide, H * 0.42 + i * 9, 92, this.color, 'center', 'display'); }
      c.globalAlpha = a;
      gfx.text(c, this.title, W / 2 - slide, H * 0.42, 92, '#fff', 'center', 'display');
      if (this.sub) gfx.text(c, this.sub, W / 2 + slide, H * 0.42 + 84, 38, this.color, 'center', 'ui', 700);
      c.globalAlpha = 1;
    }
  };

  /* ---- shared HUD strip: score left, label centre, best and lives right ---- */
  AG.hud = function (c, o) {
    if (AG.demo) return;
    const accent = o.accent || '#fff';
    c.save();
    c.globalAlpha = 0.85;
    gfx.text(c, 'SCORE', 64, 44, 24, accent, 'left', 'ui', 700);
    c.globalAlpha = 1;
    gfx.text(c, AG.u.fmt(o.score), 64, 86, 54, '#fff', 'left', 'display');
    if (o.mult && o.mult > 1) {
      c.font = '800 54px ' + FONT_DISPLAY;
      const w = c.measureText(AG.u.fmt(o.score)).width;
      gfx.text(c, 'x' + o.mult, 64 + w + 22, 90, 36, accent, 'left', 'ui', 700);
    }
    if (o.label) {
      c.globalAlpha = 0.9;
      gfx.text(c, o.label, W / 2, 50, 30, '#fff', 'center', 'ui', 700);
      if (o.sub) { c.globalAlpha = 0.7; gfx.text(c, o.sub, W / 2, 86, 24, accent, 'center', 'ui', 500); }
    }
    c.globalAlpha = 0.7;
    gfx.text(c, 'BEST ' + AG.u.fmt(Math.max(o.best || 0, o.score)), W - 64, 44, 24, '#fff', 'right', 'ui', 700);
    c.globalAlpha = 1;
    // lives as small markers, drawn by the game's own icon function
    const n = Math.min(o.lives, 6);
    for (let i = 0; i < n; i++) {
      c.save(); c.translate(W - 84 - i * 54, 88);
      if (o.lifeIcon) o.lifeIcon(c); else { c.fillStyle = accent; c.fillRect(-14, -8, 28, 16); }
      c.restore();
    }
    c.restore();
  };

  /* horizontal gauge used for oxygen and fuel */
  AG.gauge = function (c, x, y, w, h, frac, color, label, warn) {
    if (AG.demo) return;
    c.save();
    c.globalAlpha = 0.5; c.fillStyle = '#000'; c.fillRect(x - 6, y - 6, w + 12, h + 12);
    c.globalAlpha = 0.9; c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2; c.strokeRect(x - 6, y - 6, w + 12, h + 12);
    const col = warn ? (Math.sin(fx.t * 14) > 0 ? '#ff3b5c' : '#ffd0d8') : color;
    c.globalAlpha = 1; c.fillStyle = col; c.fillRect(x, y, w * clamp(frac, 0, 1), h);
    c.globalAlpha = 0.35; c.fillStyle = '#fff'; c.fillRect(x, y, w * clamp(frac, 0, 1), h * 0.3);
    c.globalAlpha = 1;
    gfx.text(c, label, x - 22, y + h / 2 + 1, 26, warn ? col : '#fff', 'right', 'ui', 700);
    c.restore();
  };
})();
