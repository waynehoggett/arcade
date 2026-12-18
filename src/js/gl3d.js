'use strict';
/* Afterglow Arcade: a small low-poly 3D renderer for the 32-bit era games.
   Flat-shaded, vertex-coloured triangles with one sun, sky light and distance fog, drawn with WebGL 2 into an
   offscreen canvas that the game then lays onto the arcade's 2D canvas (so HUD, particles and bloom work as usual).
   Axes: x right, y up, z toward the viewer on a map seen from above. A heading angle a faces (cos a, 0, sin a),
   the same as the 2D games, and models are built nose toward +x. */
(function () {
  const W = AG.W, H = AG.H;
  const cv = document.createElement('canvas');
  let gl = null, prog = null, U = {}, gen = 0, lost = false;
  const VP = new Float32Array(16), V = new Float32Array(16), P = new Float32Array(16), M = new Float32Array(16), ID = new Float32Array(16);
  ID[0] = ID[5] = ID[10] = ID[15] = 1;
  const cam = { ex: 0, ey: 0, ez: 0, f: 1, far: 600 };
  const FR = { n: 0, sun: [0, 1, 0], sunCol: null, amb: null, sky: null, fog: null, fogNear: 80, fogFar: 400, time: 0 };   // this frame's light, for custom materials
  const WHITE = [1, 1, 1];

  const VS = `#version 300 es
  in vec3 aPos; in vec3 aCol; in float aPaint;
  uniform mat4 uVP, uM; uniform vec3 uTint; uniform float uTime, uWave;
  out vec3 vCol; out vec3 vW;
  void main() {
    vec4 w = uM * vec4(aPos, 1.0);
    if (uWave > 0.0) w.y += (sin(w.x * 0.21 + uTime * 1.4) + sin(w.z * 0.17 - uTime * 1.1 + 1.7) + sin((w.x + w.z) * 0.33 + uTime * 2.1) * 0.5) * uWave;
    vW = w.xyz;
    vCol = aCol * mix(vec3(1.0), uTint, aPaint);
    gl_Position = uVP * w;
  }`;
  const FS = `#version 300 es
  precision highp float;
  in vec3 vCol; in vec3 vW;
  uniform vec3 uEye, uSun, uSunCol, uAmb, uSkyCol, uFog; uniform vec2 uFogR;
  uniform float uAlpha, uEmis, uSpec, uAdd, uWave;
  out vec4 o;
  void main() {
    vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
    vec3 toEye = uEye - vW; float dist = length(toEye); vec3 v = toEye / dist;
    if (dot(n, v) < 0.0) n = -n;
    if (uWave > 0.0) n = normalize(vec3(n.x * 4.0, n.y, n.z * 4.0));   // swells are shallow: steepen them for the light
    float d = max(dot(n, uSun), 0.0);
    vec3 lit = vCol * (uAmb + uSunCol * d * 0.72 + uSkyCol * (n.y * 0.5 + 0.5) * 0.36);
    if (uSpec > 0.0) lit += uSunCol * pow(max(dot(reflect(-uSun, n), v), 0.0), 28.0) * uSpec;
    vec3 col = mix(lit, vCol, uEmis);
    float fog = clamp((dist - uFogR.x) / (uFogR.y - uFogR.x), 0.0, 1.0);
    col = mix(col, uFog, fog * fog * (1.0 - uEmis * 0.6));
    o = vec4(col * uAlpha, uAlpha * (1.0 - uAdd));
  }`;

  /* custom materials share the vertex shader and this preamble: the frame's light, one texture, and value noise */
  const FS_HEAD = `#version 300 es
  precision highp float;
  in vec3 vCol; in vec3 vW;
  uniform vec3 uEye, uSun, uSunCol, uAmb, uSkyCol, uFog; uniform vec2 uFogR;
  uniform float uTime, uAlpha;
  uniform sampler2D uTex;
  out vec4 o;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.62, 1.22, -1.22, 1.62) * p + 17.0; a *= 0.5; } return s; }
  float fogAt() { float f = clamp((length(uEye - vW) - uFogR.x) / (uFogR.y - uFogR.x), 0.0, 1.0); return f * f; }
  `;

  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function setup() {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(prog, 0, 'aPos'); gl.bindAttribLocation(prog, 1, 'aCol'); gl.bindAttribLocation(prog, 2, 'aPaint');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    U = {};
    for (const n of ['uVP', 'uM', 'uTint', 'uTime', 'uWave', 'uEye', 'uSun', 'uSunCol', 'uAmb', 'uSkyCol', 'uFog', 'uFogR', 'uAlpha', 'uEmis', 'uSpec', 'uAdd']) U[n] = gl.getUniformLocation(prog, n);
    gen++;
  }
  function init() {
    try {
      gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, powerPreference: 'high-performance' });
      if (!gl) return false;
      setup();
    } catch (e) { gl = null; return false; }
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
    cv.addEventListener('webglcontextrestored', () => { try { setup(); lost = false; } catch (e) { gl = null; } });
    return true;
  }

  /* ---- colours: '#rrggbb' or [r, g, b] in 0..1 ---- */
  const colCache = new Map();
  function rgb(c) {
    if (typeof c !== 'string') return c;
    let v = colCache.get(c);
    if (!v) { const n = parseInt(c.slice(1), 16); v = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; colCache.set(c, v); }
    return v;
  }

  /* ---- geometry builder: collect coloured triangles, then build() uploads them ---- */
  class Geo {
    constructor() { this.v = []; this.jit = 0; this.paint = 0; this.ox = 0; this.oy = 0; this.oz = 0; this.c = 1; this.s = 0; this.k = 1; this._r = AG.u.rng(7); }
    /* following shapes are placed at (x, y, z), turned by heading a and scaled by k */
    at(x, y, z, a, k) { this.ox = x || 0; this.oy = y || 0; this.oz = z || 0; this.c = Math.cos(a || 0); this.s = Math.sin(a || 0); this.k = k || 1; return this; }
    _p(x, y, z, col, sh) {
      const k = this.k, X = x * k, Z = z * k;
      this.v.push(this.ox + X * this.c - Z * this.s, this.oy + y * k, this.oz + X * this.s + Z * this.c, col[0] * sh, col[1] * sh, col[2] * sh, this.paint);
    }
    tri(a, b, c, col) {
      col = rgb(col);
      const sh = this.jit ? 1 + (this._r() - 0.5) * 2 * this.jit : 1;
      this._p(a[0], a[1], a[2], col, sh); this._p(b[0], b[1], b[2], col, sh); this._p(c[0], c[1], c[2], col, sh);
      return this;
    }
    quad(a, b, c, d, col) {
      col = rgb(col);
      const sh = this.jit ? 1 + (this._r() - 0.5) * 2 * this.jit : 1;
      this._p(a[0], a[1], a[2], col, sh); this._p(b[0], b[1], b[2], col, sh); this._p(c[0], c[1], c[2], col, sh);
      this._p(a[0], a[1], a[2], col, sh); this._p(c[0], c[1], c[2], col, sh); this._p(d[0], d[1], d[2], col, sh);
      return this;
    }
    /* box centred on (x, y, z). top / bottom shrink factors give tapered shapes (taper 0.6 = top is 60% of the base). */
    box(x, y, z, sx, sy, sz, col, taperX, taperZ, topCol) {
      const hx = sx / 2, hy = sy / 2, hz = sz / 2, tx = hx * (taperX === undefined ? 1 : taperX), tz = hz * (taperZ === undefined ? (taperX === undefined ? 1 : taperX) : taperZ);
      const a = [x - hx, y - hy, z - hz], b = [x + hx, y - hy, z - hz], c = [x + hx, y - hy, z + hz], d = [x - hx, y - hy, z + hz];
      const e = [x - tx, y + hy, z - tz], f = [x + tx, y + hy, z - tz], g = [x + tx, y + hy, z + tz], h = [x - tx, y + hy, z + tz];
      this.quad(e, f, g, h, topCol || col); this.quad(a, b, c, d, col);
      this.quad(a, b, f, e, col); this.quad(b, c, g, f, col); this.quad(c, d, h, g, col); this.quad(d, a, e, h, col);
      return this;
    }
    /* upright n-sided column from y to y + h, radius r at the base and r2 at the top (0 = cone) */
    cyl(x, y, z, r, h, n, col, r2, topCol) {
      if (r2 === undefined) r2 = r;
      const T = Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const a0 = i / n * T, a1 = (i + 1) / n * T, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const p0 = [x + c0 * r, y, z + s0 * r], p1 = [x + c1 * r, y, z + s1 * r];
        if (r2 > 0) {
          const q0 = [x + c0 * r2, y + h, z + s0 * r2], q1 = [x + c1 * r2, y + h, z + s1 * r2];
          this.quad(p0, p1, q1, q0, col); this.tri([x, y + h, z], q0, q1, topCol || col);
        } else this.tri(p0, p1, [x, y + h, z], col);
        this.tri([x, y, z], p1, p0, col);
      }
      return this;
    }
    /* column lying along x (wheels, cannon barrels): centre (x, y, z), length len */
    rod(x, y, z, r, len, n, col, r2) {
      if (r2 === undefined) r2 = r;
      const T = Math.PI * 2, x0 = x - len / 2, x1 = x + len / 2;
      for (let i = 0; i < n; i++) {
        const a0 = i / n * T, a1 = (i + 1) / n * T, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const p0 = [x0, y + c0 * r, z + s0 * r], p1 = [x0, y + c1 * r, z + s1 * r], q0 = [x1, y + c0 * r2, z + s0 * r2], q1 = [x1, y + c1 * r2, z + s1 * r2];
        this.quad(p0, p1, q1, q0, col); this.tri([x0, y, z], p1, p0, col); this.tri([x1, y, z], q0, q1, col);
      }
      return this;
    }
    /* column lying along z (axles seen from the side) */
    rodZ(x, y, z, r, len, n, col) {
      const T = Math.PI * 2, z0 = z - len / 2, z1 = z + len / 2;
      for (let i = 0; i < n; i++) {
        const a0 = i / n * T, a1 = (i + 1) / n * T, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const p0 = [x + c0 * r, y + s0 * r, z0], p1 = [x + c1 * r, y + s1 * r, z0], q0 = [x + c0 * r, y + s0 * r, z1], q1 = [x + c1 * r, y + s1 * r, z1];
        this.quad(p0, p1, q1, q0, col); this.tri([x, y, z0], p1, p0, col); this.tri([x, y, z1], q0, q1, col);
      }
      return this;
    }
    /* faceted ball */
    ball(x, y, z, r, col, seg, ry) {
      const n = seg || 6, m = Math.max(3, n >> 1), T = Math.PI * 2; ry = ry || r;
      const pt = (i, j) => { const th = j / m * Math.PI, ph = i / n * T, s = Math.sin(th); return [x + Math.cos(ph) * s * r, y + Math.cos(th) * ry, z + Math.sin(ph) * s * r]; };
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
        const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
        if (j === 0) this.tri(a, c, d, col); else if (j === m - 1) this.tri(a, b, d, col); else this.quad(a, b, c, d, col);
      }
      return this;
    }
    /* flat disc on the ground plane */
    disc(x, y, z, r, n, col, r0) {
      const T = Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const a0 = i / n * T, a1 = (i + 1) / n * T;
        const p0 = [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], p1 = [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r];
        if (r0) this.quad([x + Math.cos(a0) * r0, y, z + Math.sin(a0) * r0], p0, p1, [x + Math.cos(a1) * r0, y, z + Math.sin(a1) * r0], col);
        else this.tri([x, y, z], p0, p1, col);
      }
      return this;
    }
    /* upload. Pass the mesh this one replaces to reuse its buffer. */
    build(old) {
      const mesh = old || { buf: null, vao: null, n: 0, gen: -1, data: null, sent: null };
      mesh.data = new Float32Array(this.v); mesh.n = this.v.length / 7;
      return mesh;
    }
  }
  function upload(mesh) {
    if (mesh.gen !== gen) { mesh.buf = gl.createBuffer(); mesh.vao = gl.createVertexArray(); }
    gl.bindVertexArray(mesh.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
    mesh.gen = gen; mesh.sent = mesh.data;
  }

  /* ---- matrices (column-major) ---- */
  function perspective(out, fovY, aspect, near, far) {
    const f = 1 / Math.tan(fovY / 2), nf = 1 / (near - far);
    out.fill(0); out[0] = f / aspect; out[5] = f; out[10] = (far + near) * nf; out[11] = -1; out[14] = 2 * far * near * nf;
    return f;
  }
  function lookAt(out, ex, ey, ez, tx, ty, tz) {
    let zx = ex - tx, zy = ey - ty, zz = ez - tz, l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    let xx = zz, xy = 0, xz = -zx; l = Math.hypot(xx, xz) || 1; xx /= l; xz /= l;       // up (0,1,0) x z
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0; out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0; out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * ex + xy * ey + xz * ez); out[13] = -(yx * ex + yy * ey + yz * ez); out[14] = -(zx * ex + zy * ey + zz * ez); out[15] = 1;
  }
  function mul(out, a, b) {
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }

  const G3 = AG.gl3d = {
    ok: false, canvas: cv, Geo, rgb,
    geo: () => new Geo(),
    get lost() { return lost || !gl; },

    /* start a frame. o: { eye:[x,y,z], target:[x,y,z], fov (degrees), near, far, sun:[x,y,z], sunCol, amb, sky, fog, fogNear, fogFar, time, res (0.5..1: draw at a fraction of full size) } */
    begin(o) {
      if (!gl || lost) return false;
      const gc = AG.gfx.ctx.canvas;
      const w = Math.round(Math.min(1920, Math.max(640, gc.width)) * Math.min(1, Math.max(0.4, o.res || 1)) / 2) * 2, h = Math.round(w * H / W);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(prog);
      cam.far = o.far || 600;
      cam.f = perspective(P, (o.fov || 50) * Math.PI / 180, W / H, o.near || 0.5, cam.far);
      cam.ex = o.eye[0]; cam.ey = o.eye[1]; cam.ez = o.eye[2];
      lookAt(V, cam.ex, cam.ey, cam.ez, o.target[0], o.target[1], o.target[2]);
      mul(VP, P, V);
      gl.uniformMatrix4fv(U.uVP, false, VP);
      gl.uniform3f(U.uEye, cam.ex, cam.ey, cam.ez);
      const s = o.sun || [0.4, 0.8, 0.3], sl = Math.hypot(s[0], s[1], s[2]) || 1;
      gl.uniform3f(U.uSun, s[0] / sl, s[1] / sl, s[2] / sl);
      gl.uniform3fv(U.uSunCol, rgb(o.sunCol || '#fff2d6'));
      gl.uniform3fv(U.uAmb, rgb(o.amb || '#2a2f45'));
      gl.uniform3fv(U.uSkyCol, rgb(o.sky || '#3a4a66'));
      gl.uniform3fv(U.uFog, rgb(o.fog || '#8fb4d9'));
      gl.uniform2f(U.uFogR, o.fogNear || 80, o.fogFar || 400);
      gl.uniform1f(U.uTime, o.time || 0);
      FR.n++; FR.sun[0] = s[0] / sl; FR.sun[1] = s[1] / sl; FR.sun[2] = s[2] / sl;
      FR.sunCol = rgb(o.sunCol || '#fff2d6'); FR.amb = rgb(o.amb || '#2a2f45'); FR.sky = rgb(o.sky || '#3a4a66'); FR.fog = rgb(o.fog || '#8fb4d9');
      FR.fogNear = o.fogNear || 80; FR.fogFar = o.fogFar || 400; FR.time = o.time || 0;
      return true;
    },
    /* a custom surface: body is GLSL for the fragment shader (it must define main and write o, premultiplied).
       It can read vW (world position), vCol, the frame's light uniforms, uTex, and call noise(), fbm(), fogAt(). */
    material(body) { return { body, gen: -1, prog: null, U: null, frame: -1, bad: false }; },
    /* a single-channel float texture (heights and the like), smoothly filtered. Pass the old one to replace its data. */
    texture(w, h, data, old) { const t = old || { tex: null, gen: -1 }; t.w = w; t.h = h; t.data = data; t.sent = null; return t; },
    /* draw a mesh with a custom material. o: { u: { name: number | [..] }, tex, alpha, wave, tint, soft }. False if it cannot. */
    drawWith(mat, mesh, m, o) {
      if (!gl || lost || !mesh || !mesh.n || mat.bad) return false;
      if (mat.gen !== gen) {
        try {
          const p = gl.createProgram();
          gl.attachShader(p, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, FS_HEAD + mat.body));
          gl.bindAttribLocation(p, 0, 'aPos'); gl.bindAttribLocation(p, 1, 'aCol'); gl.bindAttribLocation(p, 2, 'aPaint');
          gl.linkProgram(p);
          if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
          mat.prog = p; mat.U = {}; mat.gen = gen; mat.frame = -1;
        } catch (e) { mat.bad = true; if (window.console) console.warn('material: ' + e.message); return false; }
      }
      const loc = n => (n in mat.U ? mat.U[n] : (mat.U[n] = gl.getUniformLocation(mat.prog, n)));
      gl.useProgram(mat.prog);
      if (mat.frame !== FR.n) {
        mat.frame = FR.n;
        gl.uniformMatrix4fv(loc('uVP'), false, VP); gl.uniform3f(loc('uEye'), cam.ex, cam.ey, cam.ez);
        gl.uniform3fv(loc('uSun'), FR.sun); gl.uniform3fv(loc('uSunCol'), FR.sunCol); gl.uniform3fv(loc('uAmb'), FR.amb);
        gl.uniform3fv(loc('uSkyCol'), FR.sky); gl.uniform3fv(loc('uFog'), FR.fog); gl.uniform2f(loc('uFogR'), FR.fogNear, FR.fogFar);
        gl.uniform1f(loc('uTime'), FR.time); gl.uniform1i(loc('uTex'), 0);
      }
      if (mesh.gen !== gen || mesh.sent !== mesh.data) upload(mesh); else gl.bindVertexArray(mesh.vao);
      gl.uniformMatrix4fv(loc('uM'), false, m || ID);
      gl.uniform3fv(loc('uTint'), o && o.tint ? rgb(o.tint) : WHITE);
      gl.uniform1f(loc('uAlpha'), o && o.alpha !== undefined ? o.alpha : 1);
      gl.uniform1f(loc('uWave'), o && o.wave ? o.wave : 0);
      if (o && o.u) for (const k in o.u) {
        const v = o.u[k], l = loc(k);
        if (l === null) continue;
        if (typeof v === 'number') gl.uniform1f(l, v); else if (typeof v === 'string') gl.uniform3fv(l, rgb(v));
        else if (v.length === 2) gl.uniform2fv(l, v); else if (v.length === 3) gl.uniform3fv(l, v); else gl.uniform4fv(l, v);
      }
      const t = o && o.tex;
      if (t) {
        gl.activeTexture(gl.TEXTURE0);
        if (t.gen !== gen) { t.tex = gl.createTexture(); t.gen = gen; t.sent = null; }
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        if (t.sent !== t.data) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, t.w, t.h, 0, gl.RED, gl.FLOAT, t.data);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          t.sent = t.data;
        }
      }
      gl.depthMask(!(o && o.soft));
      gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
      gl.useProgram(prog);
      return true;
    },
    /* model matrix for position, heading, pitch (nose up), roll (right side down) and scale */
    at(x, y, z, yaw, pitch, roll, sx, sy, sz) {
      const ca = Math.cos(yaw || 0), sa = Math.sin(yaw || 0), cp = Math.cos(pitch || 0), sp = Math.sin(pitch || 0), cr = Math.cos(roll || 0), sr = Math.sin(roll || 0);
      if (sx === undefined) sx = 1; if (sy === undefined) sy = sx; if (sz === undefined) sz = sx;
      M[0] = cp * ca * sx; M[1] = sp * sx; M[2] = cp * sa * sx; M[3] = 0;
      M[4] = (-cr * sp * ca - sr * sa) * sy; M[5] = cr * cp * sy; M[6] = (-cr * sp * sa + sr * ca) * sy; M[7] = 0;
      M[8] = (sr * sp * ca - cr * sa) * sz; M[9] = -sr * cp * sz; M[10] = (sr * sp * sa + cr * ca) * sz; M[11] = 0;
      M[12] = x; M[13] = y; M[14] = z; M[15] = 1;
      return M;
    },
    /* draw a mesh. o (all optional): tint (for painted faces), alpha, emis 0..1 (unlit), wave (water swell height), spec, add (additive glow), nodepth */
    draw(mesh, m, o) {
      if (!gl || lost || !mesh || !mesh.n) return;
      if (mesh.gen !== gen || mesh.sent !== mesh.data) upload(mesh); else gl.bindVertexArray(mesh.vao);
      gl.uniformMatrix4fv(U.uM, false, m || ID);
      gl.uniform3fv(U.uTint, o && o.tint ? rgb(o.tint) : WHITE);
      gl.uniform1f(U.uAlpha, o && o.alpha !== undefined ? o.alpha : 1);
      gl.uniform1f(U.uEmis, o && o.emis ? o.emis : 0);
      gl.uniform1f(U.uWave, o && o.wave ? o.wave : 0);
      gl.uniform1f(U.uSpec, o && o.spec ? o.spec : 0);
      gl.uniform1f(U.uAdd, o && o.add ? 1 : 0);
      const soft = o && (o.nodepth || o.add || (o.alpha !== undefined && o.alpha < 1));
      gl.depthMask(!soft);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
    },
    /* lay the finished 3D frame onto the arcade canvas */
    blit(c) { if (gl && !lost) c.drawImage(cv, 0, 0, W, H); },
    /* world point to arcade-canvas coordinates. out.s = canvas units per world unit there; out.vis false when behind the camera */
    project(x, y, z, out) {
      const cw = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
      out.vis = cw > 0.3;
      if (!out.vis) { out.x = -9999; out.y = -9999; out.s = 0; return out; }
      out.x = ((VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / cw * 0.5 + 0.5) * W;
      out.y = (0.5 - (VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / cw * 0.5) * H;
      out.s = H / 2 * cam.f / cw;
      return out;
    },
    /* shown instead of a game when the browser has no WebGL 2 */
    unavailable(c) {
      c.fillStyle = '#05030f'; c.fillRect(0, 0, W, H);
      AG.gfx.text(c, '3D is not available in this browser', W / 2, H / 2 - 20, 54, '#fff', 'center', 'display');
      AG.gfx.text(c, 'The 32-bit era games need WebGL 2. Try a current Edge or Chrome.', W / 2, H / 2 + 50, 32, '#b9b4d6', 'center', 'ui', 500);
    }
  };
  /* ---- two things most 3D games want: a sky to fill the view, and a soft round shadow ---- */
  const SKY = G3.material(`
  uniform vec3 uTop, uMid, uHor, uCloud, uCloudSh, uOrb, uOrbCol; uniform float uCloudAmt, uCloudLow, uStars, uOrbSize;
  void main() {
    vec3 d = normalize(vW - uEye); float h = d.y;
    vec3 col = mix(uHor, uMid, smoothstep(0.0, 0.2, h)); col = mix(col, uTop, smoothstep(0.14, 0.7, h));
    float sd = max(dot(d, uOrb), 0.0);
    if (uStars > 0.0 && h > 0.0) {
      vec2 sp = d.xz / (h + 0.4) * 70.0, c = floor(sp);
      float r = hash(c), tw = 0.7 + 0.3 * sin(uTime * 2.0 + r * 40.0);
      float star = smoothstep(0.14, 0.0, length(fract(sp) - 0.5 - (vec2(hash(c + 3.0), hash(c + 7.0)) - 0.5) * 0.6)) * step(0.86, r);
      col += vec3(0.9, 0.95, 1.0) * star * tw * uStars * smoothstep(0.03, 0.3, h);
    }
    col += uOrbCol * (pow(sd, 6.0) * 0.16 + pow(sd, 48.0) * 0.4);
    col = mix(col, uOrbCol * 1.25, smoothstep(1.0 - uOrbSize, 1.0 - uOrbSize * 0.64, sd));
    if (h > 0.0) {
      vec2 cp = d.xz / (h + 0.16) * 1.3 + uTime * vec2(0.006, 0.0025);
      float c1 = fbm(cp * 1.2), c2 = fbm(cp * 3.1 + 5.0);
      float f = c1 * 0.78 + c2 * 0.26 + noise(cp * 8.0 + 2.0) * 0.07, t0 = 1.02 - uCloudAmt;
      float dens = smoothstep(t0, t0 + 0.26, f);
      vec3 cc = mix(uCloud, uCloudSh, clamp(smoothstep(t0 + 0.08, t0 + 0.42, f) * 0.85 + (0.5 - c2) * 0.5, 0.0, 1.0));
      cc += uOrbCol * pow(sd, 4.0) * 0.4 * (1.0 - dens * 0.5);
      col = mix(col, cc, dens * smoothstep(0.0, uCloudLow, h) * 0.94);
    }
    col = mix(col, uFog, smoothstep(0.035, -0.02, h));
    o = vec4(col, 1.0);
  }`);
  const BLOB = G3.material(`void main() { float a = smoothstep(0.0, 1.0, vCol.r); o = vec4(0.0, 0.0, 0.0, a * uAlpha * (1.0 - fogAt())); }`);
  const ORB = new Float32Array(3), SKYU = { uOrb: ORB }, SKYO = { u: SKYU }, BLOBO = { alpha: 0.6, soft: true };
  let dome = null, blob = null;
  /* fill the view with sky; call it first after begin(). o: { top, mid, hor (zenith to horizon), cloud, cloudSh, cloudAmt 0..1,
     cloudLow (how near the horizon clouds reach, default 0.1), stars 0..1, orb: [x, y, z] where the sun or moon hangs (default: the light),
     orbCol (default: the light's colour), orbSize (default 0.0011) }. False if it cannot, so the game can paint its own. */
  G3.sky = function (o) {
    if (!gl || lost) return false;
    if (!dome) { const g = G3.geo(); g.ball(0, 0, 0, 1, '#ffffff', 14); dome = g.build(); }
    const q = o.orb || FR.sun, l = Math.hypot(q[0], q[1], q[2]) || 1;
    ORB[0] = q[0] / l; ORB[1] = q[1] / l; ORB[2] = q[2] / l;
    SKYU.uTop = o.top; SKYU.uMid = o.mid; SKYU.uHor = o.hor; SKYU.uCloud = o.cloud || '#ffffff'; SKYU.uCloudSh = o.cloudSh || '#8090a8';
    SKYU.uCloudAmt = o.cloudAmt || 0; SKYU.uCloudLow = o.cloudLow || 0.1; SKYU.uStars = o.stars || 0; SKYU.uOrbCol = o.orbCol || FR.sunCol; SKYU.uOrbSize = o.orbSize || 0.0011;
    return G3.drawWith(SKY, dome, G3.at(cam.ex, cam.ey, cam.ez, 0, 0, 0, cam.far * 0.9), SKYO);
  };
  /* a soft round shadow. m places a disc of radius 1 lying on the ground, as G3.at(x, y, z, yaw, pitch, 0, long, 1, wide). False if it cannot. */
  G3.blob = function (m, alpha) {
    if (!gl || lost) return false;
    if (!blob) { const g = G3.geo(), T = Math.PI * 2; for (let q = 0; q < 18; q++) { const a0 = q / 18 * T, a1 = (q + 1) / 18 * T; g._p(0, 0, 0, [1, 1, 1], 1); g._p(Math.cos(a0), 0, Math.sin(a0), [0, 0, 0], 1); g._p(Math.cos(a1), 0, Math.sin(a1), [0, 0, 0], 1); } blob = g.build(); }
    BLOBO.alpha = alpha === undefined ? 0.6 : alpha;
    return G3.drawWith(BLOB, blob, m, BLOBO);
  };
  G3.ok = init();
  AG.onShutdown(() => { try { const x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* ignore */ } gl = null; });

  /* ---- world-space particles, drawn on the 2D canvas over the 3D frame (spray, smoke, sparks, debris) ---- */
  const PT = { x: 0, y: 0, s: 0, vis: false };
  AG.Particles3 = class {
    constructor(max) { this.p = []; this.max = max || 500; this.puffs = false; this.sprites = {}; }
    /* a soft round puff in one colour, for smoke and spray (used when this.puffs is set and the particle grows) */
    puff(color) {
      let s = this.sprites[color];
      if (!s) {
        s = this.sprites[color] = document.createElement('canvas'); s.width = s.height = 64;
        const k = s.getContext('2d'), gr = k.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.62)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        k.fillStyle = gr; k.fillRect(0, 0, 64, 64);
        k.globalCompositeOperation = 'source-in'; k.fillStyle = color; k.fillRect(0, 0, 64, 64);
      }
      return s;
    }
    add(o) {
      if (this.p.length >= this.max) this.p.shift();
      o.t = 0; o.life = o.life || 0.6; o.size = o.size || 0.4; o.vx = o.vx || 0; o.vy = o.vy || 0; o.vz = o.vz || 0;
      o.g = o.g === undefined ? 0 : o.g; o.drag = o.drag === undefined ? 1.5 : o.drag; o.grow = o.grow || 0;
      this.p.push(o);
    }
    burst(x, y, z, color, n, speed, o) {
      o = o || {};
      const r = AG.u.rand;
      for (let i = 0; i < n; i++) {
        const a = r(Math.PI * 2), up = o.up === undefined ? r(0.2, 1) : o.up * r(0.5, 1), s = speed * r(0.3, 1);
        this.add({ x, y, z, vx: Math.cos(a) * s, vy: up * speed, vz: Math.sin(a) * s, color: o.colors ? o.colors[i % o.colors.length] : color, life: (o.life || 0.6) * r(0.5, 1), size: (o.size || 0.4) * r(0.6, 1.3), g: o.g === undefined ? -18 : o.g, drag: o.drag, grow: o.grow, add: o.add, hard: o.hard, floor: o.floor });
      }
    }
    update(dt) {
      const p = this.p;
      for (let i = p.length - 1; i >= 0; i--) {
        const q = p[i];
        q.t += dt;
        if (q.t >= q.life) { p[i] = p[p.length - 1]; p.pop(); continue; }
        const d = Math.exp(-q.drag * dt);
        q.vx *= d; q.vz *= d; q.vy = q.vy * d + q.g * dt;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        if (q.floor !== undefined && q.y < q.floor) { q.y = q.floor; q.vy = 0; }
      }
    }
    draw(c) {
      const p = this.p;
      if (!p.length) return;
      c.save();
      for (let i = 0; i < p.length; i++) {
        const q = p[i];
        G3.project(q.x, q.y, q.z, PT);
        if (!PT.vis) continue;
        const k = 1 - q.t / q.life, r = (q.size + q.grow * q.t) * PT.s * (q.add ? 0.5 + 0.5 * k : 1);
        if (r < 0.4 || PT.x < -r || PT.x > W + r || PT.y < -r || PT.y > H + r) continue;
        c.globalCompositeOperation = q.add ? 'lighter' : 'source-over';
        c.globalAlpha = (q.alpha || 1) * (q.add ? k : Math.min(1, k * 2));
        if (this.puffs && !q.hard && (q.grow || q.add)) { const R = r * (q.add ? 1.7 : 1.5); c.drawImage(this.puff(q.color), PT.x - R, PT.y - R, R * 2, R * 2); continue; }
        c.fillStyle = q.color;
        c.beginPath(); c.arc(PT.x, PT.y, r, 0, Math.PI * 2); c.fill();
      }
      c.restore();
    }
  };
})();
