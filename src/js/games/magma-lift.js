'use strict';
/* Magma Lift: a cave-flying rescue shooter built on a live fluid simulation. You fly a small lifter down through
   a waking volcano, dig, douse, freeze and blast a way to the stranded delvers, tether them aboard and carry them
   to the hoist. Water, lava, coolant, firedamp gas and a magnetic black fluid all flow on one cell grid and react
   with each other; heat is the thing that kills you.
   The cavern itself (rock, fluids, light) is drawn by one full-screen WebGL pass that thresholds the cell grid into
   smooth liquid shapes; everything else is ordinary 2D canvas. Without WebGL the cells are drawn as a soft bitmap. */
(function () {
  const { clamp, lerp, rand, TAU, damp } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;

  /* ---------- the grid ---------- */
  const CELL = 12, TILE = 4, TPX = CELL * TILE;          // a map character is a 4x4 block of cells, 48 units square
  const VW = W / CELL, VH = H / CELL, PAD = 8;           // cells on screen, and the margin drawn around them
  const TW = VW + PAD * 2, TH = VH + PAD * 2, HW = TW >> 1, HH = TH >> 1;   // window textures: cells, and half-size light
  const MAXW = 400, MAXH = 216, MAXN = MAXW * MAXH;
  const EMPTY = 0, WATER = 1, LAVA = 2, COOL = 3, GAS = 4, FERRO = 5, FIRE = 6;
  const HARD = 8, SOFT = 9, CRUST = 10, ICE = 11, PLUG = 12, METAL = 13, GATE = 14;
  const mat = new Uint8Array(MAXN), aux = new Uint8Array(MAXN), stamp = new Uint8Array(MAXN), agi = new Uint8Array(MAXN);
  const act = new Uint8Array(((MAXW >> 4) + 1) * ((MAXH >> 4) + 1)), live = new Uint8Array(act.length);
  let GW = 160, GH = 92, CW = 10, CH = 6, tick = 0, rs = 0x9e3779b9 | 0;
  const rnd = () => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) / 4294967296; };

  /* ---------- zones: palette and rules ---------- */
  const ZONES = [
    { name: 'Cinder Galleries', tag: 'Basalt, meltwater and open lava', track: 'magma', ambient: 0, drift: 0.16,
      rockA: [0.21, 0.15, 0.16], rockB: [0.35, 0.22, 0.18], soft: [0.56, 0.39, 0.24], amb: [0.2, 0.165, 0.2], haze: [0.3, 0.1, 0.06],
      ui: '#ff8a3d', ui2: '#ffd28a', bgA: '#1c0e12', bgB: '#3a1710', bgC: '#5a2414', crystal: '#ffb347' },
    { name: 'Rime Vaults', tag: 'Deep cold. Stay near something warm', track: 'magma-ice', ambient: -1, drift: 0.03,
      rockA: [0.15, 0.2, 0.28], rockB: [0.27, 0.34, 0.44], soft: [0.6, 0.68, 0.76], amb: [0.2, 0.25, 0.33], haze: [0.06, 0.14, 0.22],
      ui: '#7fd6ff', ui2: '#d8f4ff', bgA: '#0a1322', bgB: '#14304a', bgC: '#1f4d6b', crystal: '#8fe8ff' },
    { name: 'The Underforge', tag: 'Machines, firedamp and black tide', track: 'magma', ambient: 0.22, drift: 0.12,
      rockA: [0.2, 0.17, 0.17], rockB: [0.37, 0.28, 0.21], soft: [0.5, 0.36, 0.24], amb: [0.25, 0.21, 0.2], haze: [0.24, 0.11, 0.04],
      ui: '#ffb347', ui2: '#c9d2e6', bgA: '#0f0d10', bgB: '#2a1a12', bgC: '#4a2a14', crystal: '#b8ff6a' }
  ];

  /* ---------- the cavern renderer: one WebGL pass over five small textures of the cells on screen ---------- */
  const bufA = new Uint8Array(TW * TH * 4), bufB = new Uint8Array(TW * TH * 4), bufC = new Uint8Array(TW * TH * 4), bufD = new Uint8Array(TW * TH * 4);
  const A32 = new Uint32Array(bufA.buffer), B32 = new Uint32Array(bufB.buffer), C32 = new Uint32Array(bufC.buffer), D32 = new Uint32Array(bufD.buffer);
  const bufL = new Uint8Array(HW * HH * 4);
  const eR = new Float32Array(HW * HH), eG = new Float32Array(HW * HH), eB = new Float32Array(HW * HH), eS = new Float32Array(HW * HH), eT = new Float32Array(HW * HH);
  // what each material writes into the textures (little-endian RGBA) and how much light it gives off
  const LA = new Uint32Array(16), LB = new Uint32Array(16), LC = new Uint32Array(16), LD = new Uint32Array(16);
  const ER = new Float32Array(16), EG = new Float32Array(16), EB = new Float32Array(16);
  LA[WATER] = 0x0000ff00; LA[LAVA] = 0x00ff0000; LA[COOL] = 0xff000000;
  LB[GAS] = 0x000000ff; LB[FERRO] = 0x0000ff00; LB[FIRE] = 0x00ff0000;
  for (let m = HARD; m <= GATE; m++) LA[m] = 0x000000ff;
  LB[SOFT] = 0xff000000; LC[CRUST] = 0x000000ff; LC[ICE] = 0x0000ff00; LC[PLUG] = 0x00ff0000; LC[METAL] = 0xff000000; LC[GATE] = 0xff000000; LD[GATE] = 0x0000ff00;
  ER[LAVA] = 1.0; EG[LAVA] = 0.4; EB[LAVA] = 0.07;
  ER[FIRE] = 1.5; EG[FIRE] = 0.85; EB[FIRE] = 0.2;
  ER[COOL] = 0.1; EG[COOL] = 0.4; EB[COOL] = 0.5;
  ER[ICE] = 0.02; EG[ICE] = 0.06; EB[ICE] = 0.09;

  const VS = `#version 300 es
  in vec2 aPos; out vec2 vUV;
  void main() { vUV = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5); gl_Position = vec4(aPos, 0.0, 1.0); }`;
  const FS = `#version 300 es
  precision highp float;
  in vec2 vUV; out vec4 o;
  uniform sampler2D uA, uB, uC, uD, uL;
  uniform vec2 uCam, uWin, uTS;
  uniform float uT, uDark, uLampK, uMag;
  uniform vec3 uRockA, uRockB, uSoft, uAmb, uHaze;
  uniform vec4 uLamp;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 3; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.0; a *= 0.5; } return s; }
  void main() {
    vec2 wp = uCam + vUV * vec2(1920.0, 1080.0);
    vec2 cp = wp / 12.0 - uWin;
    vec4 L = texture(uL, cp / uTS);
    // heat shimmer: the picture wobbles where the light map is hot
    float heat = clamp(L.r * 1.5 - 0.3, 0.0, 1.0);
    vec2 wob = vec2(noise(wp * 0.03 + vec2(0.0, uT * 2.4)), noise(wp * 0.03 + vec2(9.1, -uT * 2.0))) - 0.5;
    vec2 uv = (cp + wob * heat * 0.6) / uTS;
    vec4 a = texture(uA, uv), b = texture(uB, uv), c = texture(uC, uv), d = texture(uD, uv);
    vec4 aV = (texture(uA, uv - vec2(0.0, 1.0) / uTS) + texture(uA, uv + vec2(0.0, 1.0) / uTS)) * 0.56;
    a.gba = max(a.gba, aV.gba);
    vec2 ld = wp - uLamp.xy; float dist = length(ld) + 0.001;
    float cone = smoothstep(0.6, 0.97, dot(ld / dist, uLamp.zw));
    float lampI = (cone * exp(-dist / 520.0) * 1.5 + exp(-dist * dist / 36000.0) * 0.8) * uLampK;
    vec3 light = L.rgb * 2.1 + vec3(1.0, 0.92, 0.78) * lampI;
    float n0 = noise(wp * 0.05), n1 = noise(wp * 0.017 + 3.7);
    float s = a.r + (n0 - 0.5) * 0.16 + (n1 - 0.5) * 0.1;
    float rock = smoothstep(0.47, 0.53, s);
    float free = 1.0 / max(1.0 - a.r, 0.04);

    // open air: darkness that the light eats away, and a warm haze around anything glowing
    float lum = dot(light + uAmb * 0.55, vec3(0.42, 0.4, 0.18));
    float al = clamp(1.0 - lum * 1.15, 0.0, uDark);
    vec3 col = uHaze * al * 0.1 + L.rgb * L.rgb * 0.5;

    // black tide
    float fe = b.g * free, fm = smoothstep(0.42, 0.56, fe + (noise(wp * 0.3 + uT * 3.0) - 0.5) * uMag * 0.5);
    if (fm > 0.001) {
      float feUp = texture(uB, uv - vec2(0.0, 1.3) / uTS).g * free;
      float rim = fm * (1.0 - smoothstep(0.2, 0.75, feUp));
      float sheen = pow(noise(wp * vec2(0.02, 0.07) + vec2(uT * 0.25, 0.0)), 5.0) * 2.5;
      vec3 fc = vec3(0.016, 0.014, 0.03) + vec3(0.5, 0.42, 0.85) * (rim * 0.75 + sheen * 0.35) * (0.35 + lum) + light * 0.03;
      col = mix(col, fc, fm); al = mix(al, 1.0, fm);
    }
    // lava: bright body, darker rafts of skin drifting on it, a white-hot lip
    float lv = a.b * free, lm = smoothstep(0.4, 0.56, lv + (n0 - 0.5) * 0.14);
    if (lm > 0.001) {
      float f = fbm(wp * 0.017 + vec2(uT * 0.07, uT * 0.035));
      float f2 = noise(wp * 0.06 - vec2(uT * 0.11, 0.0));
      float skin = smoothstep(0.46, 0.72, f + (f2 - 0.5) * 0.3) * smoothstep(0.55, 0.95, lv);
      vec3 hot = mix(vec3(1.0, 0.8, 0.3), vec3(1.0, 0.36, 0.06), smoothstep(0.2, 0.75, f));
      vec3 lc = mix(hot, vec3(0.26, 0.05, 0.03), skin * 0.82);
      lc += vec3(1.0, 0.75, 0.45) * (1.0 - smoothstep(0.5, 0.78, lv)) * 0.55 + vec3(1.0, 0.9, 0.6) * d.r * 0.25;
      col = mix(col, lc, lm); al = mix(al, 1.0, lm);
    }
    // water: translucent, lit by whatever is near, a bright line along the top, froth where it is moving
    float wt = a.g * free, wm = smoothstep(0.42, 0.56, wt);
    if (wm > 0.001) {
      float up = texture(uA, uv - vec2(0.0, 1.4) / uTS).g * free;
      float surf = 1.0 - smoothstep(0.15, 0.8, up);
      float ca = noise(wp * 0.028 + vec2(uT * 0.5, uT * 0.33)) * noise(wp * 0.045 - vec2(uT * 0.4, -uT * 0.2));
      float streak = noise(wp * vec2(0.09, 0.012) + vec2(0.0, -uT * 4.0));
      float froth = clamp(d.r * 1.3, 0.0, 1.0) * (0.45 + 0.55 * streak);
      vec3 wc = mix(vec3(0.03, 0.2, 0.32), vec3(0.12, 0.44, 0.56), surf * 0.7) * (0.5 + lum * 1.2) + light * vec3(0.16, 0.2, 0.22);
      wc += vec3(0.5, 0.8, 0.9) * ca * 0.3 * (0.4 + lum);
      float line = surf * (1.0 - smoothstep(0.5, 0.74, wt));
      wc = mix(wc, vec3(0.75, 0.93, 1.0) * (0.45 + lum), max(line * 0.8, froth * 0.6));
      float wa = clamp(0.5 + line * 0.4 + froth * 0.3 - surf * 0.08, 0.0, 0.95) * wm;
      col = col * (1.0 - wa) + wc * wa; al = al + (1.0 - al) * wa;
    }
    // coolant: milky, faintly glowing, with drifting frost
    float co = a.a * free, cm = smoothstep(0.42, 0.56, co);
    if (cm > 0.001) {
      float fr = noise(wp * 0.08 + vec2(uT * 0.3, -uT * 0.6));
      float cfl = noise(wp * vec2(0.012, 0.03) + vec2(uT * 0.2, uT * 0.1));
      vec3 cc = mix(vec3(0.42, 0.86, 0.74), vec3(0.88, 1.0, 0.95), cfl * 0.7 + fr * fr * 0.3) * 0.8;
      cc += vec3(0.6, 0.9, 1.0) * (1.0 - smoothstep(0.5, 0.8, co)) * 0.4;
      col = mix(col, cc, cm * 0.92); al = mix(al, 1.0, cm * 0.92);
    }
    // firedamp: a wispy haze
    float gs = b.r * free;
    if (gs > 0.01) {
      float wv = fbm(wp * 0.013 + vec2(uT * 0.12, -uT * 0.2));
      float ga = clamp(gs * (0.2 + wv * 0.62), 0.0, 0.7);
      vec3 gc = vec3(0.5, 0.72, 0.2) * (0.42 + lum * 0.8);
      col = col * (1.0 - ga) + gc * ga; al = al + (1.0 - al) * ga * 0.6;
    }
    // fire
    float fi = b.b;
    if (fi > 0.01) {
      float fl = fi * (0.55 + 0.9 * noise(wp * 0.05 + vec2(0.0, uT * 5.0)));
      col += vec3(1.0, 0.62, 0.16) * fl * 1.3 + vec3(1.0, 0.95, 0.7) * smoothstep(0.7, 1.2, fl) * 0.6;
    }

    if (rock > 0.001) {
      float inv = 1.0 / max(a.r, 0.05);
      float soft = clamp(b.a * inv, 0.0, 1.0), crust = clamp(c.r * inv, 0.0, 1.0), ice = clamp(c.g * inv, 0.0, 1.0);
      float plug = clamp(c.b * inv, 0.0, 1.0), metal = clamp(c.a * inv, 0.0, 1.0), gate = clamp(d.g * inv, 0.0, 1.0);
      float big = fbm(wp * 0.009);
      float strata = sin(wp.y * 0.034 + big * 7.0 + wp.x * 0.004) * 0.5 + 0.5;
      float grain = noise(wp * 0.11);
      vec3 rc = mix(uRockA, uRockB, clamp(big * 0.8 + strata * 0.35 - 0.1, 0.0, 1.0)) * (0.74 + 0.5 * grain);
      rc *= 1.0 - 0.28 * smoothstep(0.58, 0.62, noise(wp * vec2(0.012, 0.05) + 40.0));
      if (soft > 0.01) {
        float peb = noise(wp * 0.16) * noise(wp * 0.07 + 11.0);
        vec3 sc = uSoft * (0.62 + peb * 1.25) * (0.9 + 0.2 * strata);
        sc *= 1.0 - 0.3 * step(0.7, hash(floor(wp / 6.0)));
        rc = mix(rc, sc, soft);
      }
      vec3 emit = vec3(0.0);
      if (crust > 0.01) {
        float crk = 1.0 - smoothstep(0.0, 0.07, abs(noise(wp * 0.05 + 5.0) - 0.5));
        rc = mix(rc, vec3(0.105, 0.09, 0.1) * (0.7 + 0.6 * grain), crust);
        emit += vec3(0.95, 0.3, 0.05) * crk * crust * 0.5;
      }
      if (ice > 0.01) {
        float vein = noise(wp * vec2(0.035, 0.11) + 2.0), glint = pow(noise(wp * 0.21), 6.0);
        vec3 ic = mix(vec3(0.3, 0.55, 0.72), vec3(0.72, 0.9, 0.98), vein);
        rc = mix(rc, ic * 0.5, ice);
        emit += (vec3(0.03, 0.07, 0.1) + vec3(0.9, 0.97, 1.0) * glint * 0.7) * ice;
      }
      if (plug > 0.01) {
        float gr = sin(wp.x * 0.5 + noise(wp * 0.03) * 9.0) * 0.5 + 0.5;
        float band = step(0.82, fract(wp.y / 24.0));
        rc = mix(rc, mix(vec3(0.42, 0.25, 0.1), vec3(0.6, 0.4, 0.16), gr) * (1.0 - band * 0.5), plug);
      }
      if (metal > 0.01) {
        vec2 pl = fract(wp / 48.0);
        float seam = 1.0 - smoothstep(0.0, 0.05, min(min(pl.x, 1.0 - pl.x), min(pl.y, 1.0 - pl.y)));
        float riv = 1.0 - smoothstep(0.035, 0.06, length(abs(pl - 0.5) - 0.36));
        vec3 mc = vec3(0.25, 0.28, 0.34) * (0.8 + 0.3 * noise(wp * vec2(0.3, 0.02)));
        mc = mix(mc, vec3(0.08, 0.09, 0.11), seam * 0.8) + vec3(0.16) * riv;
        if (gate > 0.01) { float hz = step(0.5, fract((wp.x + wp.y) / 34.0)); mc = mix(mc, mix(vec3(0.75, 0.55, 0.1), vec3(0.09), hz), gate * 0.85); }
        rc = mix(rc, mc, metal);
      }
      // lit by the light map; dark deep inside, a catch of light along the lip
      float deep = smoothstep(0.5, 0.98, L.a);
      float lip = 1.0 - smoothstep(0.5, 0.8, s);
      vec3 lit = rc * (uAmb * 2.3 + light * 2.4) * mix(1.0, 0.45, deep);
      lit += rc * lip * (uAmb * 2.4 + light * 1.4) + emit;
      lit *= 1.0 - 0.5 * (1.0 - smoothstep(0.47, 0.56, s));
      col = mix(col, lit, rock); al = mix(al, 1.0, rock);
    }
    col = min(col, vec3(1.0));
    o = vec4(col, max(al, max(col.r, max(col.g, col.b))));
  }`;

  const R = { maxW: 1280, slow: 0, ok: false, tried: false, lost: false, cv: null, gl: null, prog: null, U: {}, tex: [], fb: null, fbx: null, fbImg: null, fb32: null };
  function glInit() {
    if (R.tried) return R.ok && !R.lost;
    R.tried = true;
    try {
      if (!R.cv) {
        R.cv = document.createElement('canvas');
        R.cv.addEventListener('webglcontextlost', e => { e.preventDefault(); R.lost = true; });
        R.cv.addEventListener('webglcontextrestored', () => { R.tried = false; R.lost = false; });
      }
      const gl = R.gl = R.cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance' });
      if (!gl) return false;
      const sh = (type, src) => {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const p = R.prog = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      for (const n of ['uA', 'uB', 'uC', 'uD', 'uL', 'uCam', 'uWin', 'uTS', 'uT', 'uDark', 'uLampK', 'uMag', 'uRockA', 'uRockB', 'uSoft', 'uAmb', 'uHaze', 'uLamp']) R.U[n] = gl.getUniformLocation(p, n);
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      R.tex = [];
      for (let i = 0; i < 5; i++) {
        const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, i < 4 ? TW : HW, i < 4 ? TH : HH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        R.tex.push(t);
      }
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      R.ok = true;
    } catch (e) { R.ok = false; R.gl = null; }
    return R.ok;
  }
  AG.onShutdown(() => { try { const x = R.gl && R.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* ignore */ } R.gl = null; R.ok = false; });

  // separable box blur with a running sum (edges clamp)
  function blur(src, dst, w, h, r, vertical) {
    const n = vertical ? h : w, m = vertical ? w : h, st = vertical ? w : 1, k = 1 / (r * 2 + 1);
    for (let j = 0; j < m; j++) {
      const o0 = vertical ? j : j * w;
      let acc = src[o0] * (r + 1);
      for (let i = 1; i <= r; i++) acc += src[o0 + Math.min(n - 1, i) * st];
      for (let i = 0; i < n; i++) {
        dst[o0 + i * st] = acc * k;
        acc += src[o0 + Math.min(n - 1, i + r + 1) * st] - src[o0 + Math.max(0, i - r) * st];
      }
    }
  }
  /* point lights for this frame (world units): bullets, beacons, blasts. Added to the light map before it is blurred. */
  const lights = { n: 0, x: new Float32Array(96), y: new Float32Array(96), r: new Float32Array(96), g: new Float32Array(96), b: new Float32Array(96) };
  function addLight(x, y, r, g, b) { const n = lights.n; if (n >= 96) return; lights.x[n] = x; lights.y[n] = y; lights.r[n] = r; lights.g[n] = g; lights.b[n] = b; lights.n = n + 1; }

  const win = { x0: 0, y0: 0 };
  /* copy the cells around the camera into the window textures and build the light map */
  function fillWindow(camX, camY) {
    const x0 = win.x0 = Math.floor(camX / CELL) - PAD, y0 = win.y0 = Math.floor(camY / CELL) - PAD;
    eR.fill(0); eG.fill(0); eB.fill(0); eS.fill(0);
    const hard = LA[HARD];
    for (let wy = 0; wy < TH; wy++) {
      const gy = y0 + wy, row = wy * TW, hrow = (wy >> 1) * HW;
      if (gy < 0 || gy >= GH) {
        for (let wx = 0; wx < TW; wx++) { A32[row + wx] = hard; B32[row + wx] = 0; C32[row + wx] = 0; D32[row + wx] = 0; eS[hrow + (wx >> 1)] += 1; }
        continue;
      }
      const g0 = gy * GW;
      for (let wx = 0; wx < TW; wx++) {
        const gx = x0 + wx, k = row + wx, hk = hrow + (wx >> 1);
        if (gx < 0 || gx >= GW) { A32[k] = hard; B32[k] = 0; C32[k] = 0; D32[k] = 0; eS[hk] += 1; continue; }
        const i = g0 + gx, m = mat[i];
        A32[k] = LA[m]; B32[k] = LB[m]; C32[k] = LC[m];
        const ag = agi[i];
        D32[k] = LD[m] | ag;
        if (ag) agi[i] = ag > 12 ? ag - 12 : 0;
        if (m >= HARD) eS[hk] += 1;
        else if (m) { eR[hk] += ER[m]; eG[hk] += EG[m]; eB[hk] += EB[m]; }
      }
    }
    // fluid in flight is drawn as fluid: splat each droplet into its channel
    for (let n = 0; n < drops.n; n++) {
      const fxp = drops.x[n] / CELL - x0 - 0.5, fyp = drops.y[n] / CELL - y0 - 0.5;
      const ix = Math.floor(fxp), iy = Math.floor(fyp);
      if (ix < 0 || iy < 0 || ix >= TW - 1 || iy >= TH - 1) continue;
      const u = fxp - ix, v = fyp - iy, m = drops.m[n], buf = m === FERRO ? bufB : bufA, ch = m === WATER ? 1 : m === LAVA ? 2 : m === COOL ? 3 : 1;
      const k = (iy * TW + ix) * 4 + ch, g = 330 * drops.s[n];
      buf[k] = Math.min(255, buf[k] + g * (1 - u) * (1 - v)); buf[k + 4] = Math.min(255, buf[k + 4] + g * u * (1 - v));
      buf[k + TW * 4] = Math.min(255, buf[k + TW * 4] + g * (1 - u) * v); buf[k + TW * 4 + 4] = Math.min(255, buf[k + TW * 4 + 4] + g * u * v);
      if (m === LAVA) { const hk = (iy >> 1) * HW + (ix >> 1); eR[hk] += 2; eG[hk] += 0.8; eB[hk] += 0.14; }
      else if (m === WATER) bufD[(iy * TW + ix) * 4] = 200;
    }
    for (let n = 0; n < lights.n; n++) {
      const hx = Math.floor((lights.x[n] / CELL - x0) / 2), hy = Math.floor((lights.y[n] / CELL - y0) / 2);
      if (hx < 0 || hy < 0 || hx >= HW || hy >= HH) continue;
      const hk = hy * HW + hx; eR[hk] += lights.r[n]; eG[hk] += lights.g[n]; eB[hk] += lights.b[n];
    }
    lights.n = 0;
    for (const e of [eR, eG, eB]) { blur(e, eT, HW, HH, 3, false); blur(eT, e, HW, HH, 3, true); blur(e, eT, HW, HH, 2, false); blur(eT, e, HW, HH, 2, true); }
    blur(eS, eT, HW, HH, 2, false); blur(eT, eS, HW, HH, 2, true);
    for (let k = 0, n = HW * HH; k < n; k++) {
      const o = k * 4, r = eR[k] * 66, g = eG[k] * 66, b = eB[k] * 66;
      bufL[o] = r > 255 ? 255 : r; bufL[o + 1] = g > 255 ? 255 : g; bufL[o + 2] = b > 255 ? 255 : b; bufL[o + 3] = eS[k] * 63.75;
    }
  }
  const lamp = { x: 0, y: 0, dx: 1, dy: 0, k: 1, mag: 0 };
  /* draw rock, fluids, darkness and glow over whatever is already on the canvas */
  function drawCavern(c, camX, camY, zone, time, dark) {
    fillWindow(camX, camY);
    if (glInit()) {
      const gl = R.gl, U = R.U, bw = Math.min(R.maxW, Math.max(640, c.canvas.width)), bh = Math.round(bw * H / W);
      if (R.cv.width !== bw || R.cv.height !== bh) { R.cv.width = bw; R.cv.height = bh; }
      gl.viewport(0, 0, bw, bh); gl.useProgram(R.prog);
      const bufs = [bufA, bufB, bufC, bufD, bufL], names = ['uA', 'uB', 'uC', 'uD', 'uL'];
      for (let i = 0; i < 5; i++) {
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, R.tex[i]);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, i < 4 ? TW : HW, i < 4 ? TH : HH, gl.RGBA, gl.UNSIGNED_BYTE, bufs[i]);
        gl.uniform1i(U[names[i]], i);
      }
      gl.uniform2f(U.uCam, camX, camY); gl.uniform2f(U.uWin, win.x0, win.y0); gl.uniform2f(U.uTS, TW, TH);
      gl.uniform1f(U.uT, time % 600); gl.uniform1f(U.uDark, dark); gl.uniform1f(U.uLampK, lamp.k); gl.uniform1f(U.uMag, lamp.mag);
      gl.uniform3fv(U.uRockA, zone.rockA); gl.uniform3fv(U.uRockB, zone.rockB); gl.uniform3fv(U.uSoft, zone.soft);
      gl.uniform3fv(U.uAmb, zone.amb); gl.uniform3fv(U.uHaze, zone.haze);
      gl.uniform4f(U.uLamp, lamp.x, lamp.y, lamp.dx, lamp.dy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      c.drawImage(R.cv, 0, 0, W, H);
      return;
    }
    // no WebGL: a soft bitmap of the cells, one pixel each, stretched over the view
    if (!R.fb) {
      R.fb = document.createElement('canvas'); R.fb.width = TW; R.fb.height = TH; R.fbx = R.fb.getContext('2d');
      R.fbImg = R.fbx.createImageData(TW, TH); R.fb32 = new Uint32Array(R.fbImg.data.buffer);
    }
    const P = FALLBACK[ZONES.indexOf(zone)] || FALLBACK[0], f32 = R.fb32;
    for (let k = 0, n = TW * TH; k < n; k++) {
      const a = A32[k];
      f32[k] = a & 0xff ? (C32[k] & 0xff00 ? P[ICE] : C32[k] & 0xff ? P[CRUST] : C32[k] & 0xff0000 ? P[PLUG] : C32[k] >>> 24 ? P[METAL] : B32[k] >>> 24 ? P[SOFT] : P[HARD])
        : a & 0xff00 ? P[WATER] : a & 0xff0000 ? P[LAVA] : a >>> 24 ? P[COOL] : B32[k] & 0xff ? P[GAS] : B32[k] & 0xff00 ? P[FERRO] : B32[k] & 0xff0000 ? P[FIRE] : 0x66000000;
    }
    R.fbx.putImageData(R.fbImg, 0, 0);
    c.imageSmoothingEnabled = true;
    c.drawImage(R.fb, win.x0 * CELL - camX, win.y0 * CELL - camY, TW * CELL, TH * CELL);
  }
  const abgr = (r, g, b, a) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
  const FALLBACK = ZONES.map(z => {
    const p = new Uint32Array(16), v = k => Math.round(clamp(k, 0, 1) * 255);
    p[HARD] = abgr(v(z.rockB[0] * 0.8), v(z.rockB[1] * 0.8), v(z.rockB[2] * 0.8), 255); p[SOFT] = abgr(v(z.soft[0] * 0.7), v(z.soft[1] * 0.7), v(z.soft[2] * 0.7), 255);
    p[CRUST] = abgr(40, 30, 32, 255); p[ICE] = abgr(150, 205, 235, 255); p[PLUG] = abgr(130, 85, 35, 255); p[METAL] = abgr(70, 78, 95, 255);
    p[WATER] = abgr(40, 130, 180, 190); p[LAVA] = abgr(255, 130, 30, 255); p[COOL] = abgr(170, 235, 250, 235); p[GAS] = abgr(130, 180, 60, 110);
    p[FERRO] = abgr(8, 6, 16, 255); p[FIRE] = abgr(255, 200, 90, 255);
    return p;
  });

  /* ---------- fluid in flight: spray, spat globs, drips. They become cells where they land ---------- */
  const DMAX = 480;
  const drops = { n: 0, x: new Float32Array(DMAX), y: new Float32Array(DMAX), vx: new Float32Array(DMAX), vy: new Float32Array(DMAX), m: new Uint8Array(DMAX), s: new Float32Array(DMAX), own: new Uint8Array(DMAX) };
  function addDrop(x, y, vx, vy, m, s, own) {
    const n = drops.n; if (n >= DMAX) return;
    drops.x[n] = x; drops.y[n] = y; drops.vx[n] = vx; drops.vy[n] = vy; drops.m[n] = m; drops.s[n] = s || 1; drops.own[n] = own ? 1 : 0; drops.n = n + 1;
  }
  function killDrop(n) {
    const l = --drops.n;
    drops.x[n] = drops.x[l]; drops.y[n] = drops.y[l]; drops.vx[n] = drops.vx[l]; drops.vy[n] = drops.vy[l]; drops.m[n] = drops.m[l]; drops.s[n] = drops.s[l]; drops.own[n] = drops.own[l];
  }
  function stepDrops(dt) {
    for (let n = drops.n - 1; n >= 0; n--) {
      drops.vy[n] += 780 * dt;
      const ox = drops.x[n], oy = drops.y[n], x = ox + drops.vx[n] * dt, y = oy + drops.vy[n] * dt;
      const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
      if (cx < 1 || cy < 1 || cx >= GW - 1 || cy >= GH - 1) { killDrop(n); continue; }
      const mm = mat[cy * GW + cx];
      if (mm === EMPTY || mm === GAS || mm === FIRE) { drops.x[n] = x; drops.y[n] = y; continue; }
      // landed: settle in the last open cell it crossed, or just above the pool it fell into
      let px = Math.floor(ox / CELL), py = Math.floor(oy / CELL);
      const m = drops.m[n];
      for (let k = 0; k < 7; k++) {
        if (px < 1 || py < 1 || px >= GW - 1 || py >= GH - 1) break;
        const q = mat[py * GW + px];
        if (q === EMPTY || q === GAS || q === FIRE) { setCell(px, py, m); agi[py * GW + px] = 255; break; }
        if (q >= HARD) break;
        py--;
      }
      if (mm >= HARD && sim.onSplash) sim.onSplash(x, y, m);
      killDrop(n);
    }
  }

  /* ---------- the simulation ---------- */
  const sim = { ignited: 0, steamN: 0, steamX: new Float32Array(24), steamY: new Float32Array(24), magOn: false, magX: 0, magY: 0, onSplash: null, emit: [], drains: [], gates: [] };
  function wake(x, y) {
    const c = (y >> 4) * CW + (x >> 4); act[c] = 10;
    const lx = x & 15, ly = y & 15;
    if (lx === 0) { if (x > 0) act[c - 1] = 10; } else if (lx === 15 && x < GW - 1) act[c + 1] = 10;
    if (ly === 0) { if (y > 0) act[c - CW] = 10; } else if (ly === 15 && y < GH - 1) act[c + CW] = 10;
  }
  function setCell(x, y, m) { const i = y * GW + x; mat[i] = m; aux[i] = 0; wake(x, y); }
  function steam(x, y) { const n = sim.steamN; if (n < 24) { sim.steamX[n] = x * CELL + 6; sim.steamY[n] = y * CELL + 6; sim.steamN = n + 1; } }
  function mv(i, j, x, y, x2, y2, m, st) { mat[j] = m; aux[j] = aux[i]; mat[i] = EMPTY; aux[i] = 0; stamp[j] = st; agi[j] = 255; wake(x, y); wake(x2, y2); }
  function sw(i, j, x, y, x2, y2, st) { const m = mat[i], a = aux[i]; mat[i] = mat[j]; aux[i] = aux[j]; mat[j] = m; aux[j] = a; stamp[j] = st; stamp[i] = st; wake(x, y); wake(x2, y2); }

  /* a liquid cell: fall, slide off an edge, run sideways to the nearest drop, or squeeze out from under its own weight */
  function flow(i, x, y, m, st, reach, slow) {
    const b = i + GW, mb = mat[b];
    rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5;
    if (mb === EMPTY) { if (slow && (rs & 3) === 0) { wake(x, y); return; } mv(i, b, x, y, x, y + 1, m, st); return; }
    if (mb === GAS || (m === FERRO && (mb === WATER || mb === COOL))) { sw(i, b, x, y, x, y + 1, st); return; }
    const d = (rs & 16) ? 1 : -1;
    let t = -1, tx = 0, ty = y;
    if (mat[i + d] === EMPTY && mat[b + d] === EMPTY) { t = b + d; tx = x + d; ty = y + 1; }
    else if (mat[i - d] === EMPTY && mat[b - d] === EMPTY) { t = b - d; tx = x - d; ty = y + 1; }
    else {
      for (let k = 1; k <= reach; k++) { const q = i + d * k; if (mat[q] !== EMPTY) break; if (mat[q + GW] === EMPTY) { t = q; tx = x + d * k; break; } }
      if (t < 0) for (let k = 1; k <= reach; k++) { const q = i - d * k; if (mat[q] !== EMPTY) break; if (mat[q + GW] === EMPTY) { t = q; tx = x - d * k; break; } }
      if (t < 0 && mat[i - GW] === m) { if (mat[i + d] === EMPTY) { t = i + d; tx = x + d; } else if (mat[i - d] === EMPTY) { t = i - d; tx = x - d; } }
    }
    if (t < 0) return;
    if (slow && ((rs >>> 8) & 7) < slow) { wake(x, y); return; }
    mv(i, t, x, y, tx, ty, m, st);
  }
  function rise(i, x, y, st) {
    const u = i - GW, mu = mat[u];
    rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5;
    if (mu === EMPTY) { if ((rs & 3) === 0) { wake(x, y); return; } mv(i, u, x, y, x, y - 1, GAS, st); return; }
    if (mu === WATER || mu === LAVA || mu === COOL || mu === FERRO) { sw(i, u, x, y, x, y - 1, st); return; }
    const d = (rs & 16) ? 1 : -1;
    if (mat[i + d] === EMPTY && mat[u + d] === EMPTY) { mv(i, u + d, x, y, x + d, y - 1, GAS, st); return; }
    if (mat[i - d] === EMPTY && mat[u - d] === EMPTY) { mv(i, u - d, x, y, x - d, y - 1, GAS, st); return; }
    for (let k = 1; k <= 5; k++) { const q = i + d * k; if (mat[q] !== EMPTY) break; if (mat[q - GW] === EMPTY) { mv(i, q, x, y, x + d * k, y, GAS, st); return; } }
    if (mat[i + GW] === GAS || ((rs >>> 8) & 31) === 0) {
      if (mat[i + d] === EMPTY) mv(i, i + d, x, y, x + d, y, GAS, st); else if (mat[i - d] === EMPTY) mv(i, i - d, x, y, x - d, y, GAS, st);
    }
  }
  /* lava meeting neighbour n: returns true when the lava cell itself turned to crust */
  function lavaMeets(i, n, x, y, nx, ny) {
    const q = mat[n];
    if (q === EMPTY || q === LAVA || q === HARD) return false;
    if (q === WATER) { mat[i] = CRUST; aux[i] = 0; if (rs & 32) mat[n] = EMPTY; wake(x, y); wake(nx, ny); steam(nx, ny); return true; }
    if (q === COOL) { mat[i] = CRUST; aux[i] = 0; if ((rs & 96) === 0) mat[n] = EMPTY; wake(x, y); wake(nx, ny); steam(nx, ny); return true; }
    if (q === ICE) { wake(x, y); if (((rs >>> 9) & 7) === 0) { mat[n] = ((rs >>> 14) & 3) === 0 ? WATER : EMPTY; wake(nx, ny); steam(nx, ny); } }   // mostly it flashes straight to steam, so the lava keeps eating down
    else if (q === PLUG) { wake(x, y); if (((rs >>> 12) & 15) === 0) { mat[n] = FIRE; aux[n] = 44; wake(nx, ny); } }
    else if (q === GAS) { mat[n] = FIRE; aux[n] = 12 + (rs & 7); sim.ignited++; wake(nx, ny); }
    return false;
  }
  function cell(i, x, y, m, st) {
    switch (m) {
      case WATER: flow(i, x, y, WATER, st, 6, 0); break;
      case LAVA:
        rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5;
        if (lavaMeets(i, i - GW, x, y, x, y - 1) || lavaMeets(i, i + GW, x, y, x, y + 1) || lavaMeets(i, i - 1, x, y, x - 1, y) || lavaMeets(i, i + 1, x, y, x + 1, y)) break;
        flow(i, x, y, LAVA, st, 2, 6);
        break;
      case COOL: {
        let gone = false;
        for (let k = 0; k < 4 && !gone; k++) {
          const n = k === 0 ? i + GW : k === 1 ? i - 1 : k === 2 ? i + 1 : i - GW;
          if (mat[n] === WATER) {
            mat[n] = ICE; aux[n] = 0; wake(x, y);
            rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5;
            if (rs & 64) { mat[i] = EMPTY; gone = true; }
          }
        }
        if (!gone) flow(i, x, y, COOL, st, 4, 0);
        break;
      }
      case GAS: rise(i, x, y, st); break;
      case FERRO:
        if (sim.magOn) {
          const dx = sim.magX - x, dy = sim.magY - y, d2 = dx * dx + dy * dy;
          if (d2 < 230) {
            wake(x, y);
            let sx = dx > 0 ? 1 : dx < 0 ? -1 : 0, sy = dy > 0 ? 1 : dy < 0 ? -1 : 0;
            if (d2 < 14) { sx = -sx; sy = -sy; if (!sx && !sy) sy = 1; } else if (d2 < 32) break;
            const ax = Math.abs(dx) >= Math.abs(dy);
            const a = i + sx + sy * GW, b = ax ? i + sx : i + sy * GW, c = ax ? i + sy * GW : i + sx;
            if ((sx || sy) && mat[a] === EMPTY) mv(i, a, x, y, x + sx, y + sy, FERRO, st);
            else if (b !== i && mat[b] === EMPTY) mv(i, b, x, y, ax ? x + sx : x, ax ? y : y + sy, FERRO, st);
            else if (c !== i && mat[c] === EMPTY) mv(i, c, x, y, ax ? x : x + sx, ax ? y + sy : y, FERRO, st);
            break;
          }
        }
        flow(i, x, y, FERRO, st, 2, 4);
        break;
      case FIRE: {
        wake(x, y);
        const l = aux[i];
        if (l <= 1) { mat[i] = EMPTY; aux[i] = 0; break; }
        aux[i] = l - 1;
        rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5;
        for (let k = 0; k < 4; k++) {
          const n = k === 0 ? i - GW : k === 1 ? i - 1 : k === 2 ? i + 1 : i + GW, q = mat[n];
          if (q === GAS) { mat[n] = FIRE; aux[n] = 10 + ((rs >>> (k * 3)) & 7); stamp[n] = st; sim.ignited++; }
          else if (q === PLUG) { if (((rs >>> (k * 4 + 3)) & 15) < 2) { mat[n] = FIRE; aux[n] = 46; stamp[n] = st; } }
          else if (q === ICE) { if (((rs >>> (k * 4 + 5)) & 15) === 0) { mat[n] = WATER; } }
          else if (q === WATER) { if (((rs >>> (k * 2 + 20)) & 3) === 0) { mat[i] = EMPTY; aux[i] = 0; } }
        }
        break;
      }
    }
  }
  function simStep() {
    tick = (tick + 1) & 0x3fffffff;
    const st = (tick & 127) + 1;
    sim.ignited = 0;
    // springs, drips and drains
    for (const e of sim.emit) {
      e.acc += e.rate;
      if (e.acc >= 1) { e.acc -= 1; for (let k = 0; k < e.wide; k++) if (mat[e.y * GW + e.x + k] === EMPTY) setCell(e.x + k, e.y, e.m); }
    }
    if ((tick & 1) === 0) for (const d of sim.drains) {
      for (let yy = d.y; yy < d.y + TILE; yy++) for (let xx = d.x; xx < d.x + TILE; xx++) { const i = yy * GW + xx, m = mat[i]; if (m !== EMPTY && m < HARD) { mat[i] = EMPTY; wake(xx, yy); } }
    }
    let any = 0;
    for (let c = 0, n = CW * CH; c < n; c++) { const a = act[c]; live[c] = a; if (a) { act[c] = a - 1; any = 1; } }
    if (!any) return;
    for (let cy = CH - 1; cy >= 0; cy--) {
      const cb = cy * CW;
      let rowLive = 0;
      for (let cx = 0; cx < CW; cx++) rowLive |= live[cb + cx];
      if (!rowLive) continue;
      const yT = Math.max(1, cy << 4), yB = Math.min(GH - 2, (cy << 4) + 15);
      for (let y = yB; y >= yT; y--) {
        const ltr = ((tick + y) & 1) === 0, row = y * GW;
        for (let q = 0; q < CW; q++) {
          const cx = ltr ? q : CW - 1 - q;
          if (!live[cb + cx]) continue;
          const xa = Math.max(1, cx << 4), xb = Math.min(GW - 2, (cx << 4) + 15);
          if (ltr) { for (let x = xa; x <= xb; x++) { const m = mat[row + x]; if (m !== 0 && m < HARD && stamp[row + x] !== st) cell(row + x, x, y, m, st); } }
          else { for (let x = xb; x >= xa; x--) { const m = mat[row + x]; if (m !== 0 && m < HARD && stamp[row + x] !== st) cell(row + x, x, y, m, st); } }
        }
      }
    }
  }

  /* ---------- reading and changing the cavern ---------- */
  function matAt(px, py) {
    const x = Math.floor(px / CELL), y = Math.floor(py / CELL);
    return (x < 0 || y < 0 || x >= GW || y >= GH) ? HARD : mat[y * GW + x];
  }
  /* does a circle overlap rock? returns the material it touches, or 0 */
  function circleHits(px, py, r) {
    const x0 = Math.floor((px - r) / CELL), x1 = Math.floor((px + r) / CELL), y0 = Math.floor((py - r) / CELL), y1 = Math.floor((py + r) / CELL), r2 = r * r;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (x < 0 || y < 0 || x >= GW || y >= GH) return HARD;
      const m = mat[y * GW + x];
      if (m < HARD) continue;
      const nx = px < x * CELL ? x * CELL : px > x * CELL + CELL ? x * CELL + CELL : px, ny = py < y * CELL ? y * CELL : py > y * CELL + CELL ? y * CELL + CELL : py;
      if ((px - nx) * (px - nx) + (py - ny) * (py - ny) < r2) return m;
    }
    return 0;
  }
  function los(x0, y0, x1, y1, ferroBlocks) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(d / 9));
    for (let k = 1; k < n; k++) { const m = matAt(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n); if (m >= HARD || (ferroBlocks && m === FERRO)) return false; }
    return true;
  }
  /* blast out soft rock, cooled crust and (with enough power) ice. Returns how many cells went */
  function dig(px, py, r, power) {
    const cx = px / CELL, cy = py / CELL, x0 = Math.max(1, Math.floor(cx - r)), x1 = Math.min(GW - 2, Math.ceil(cx + r)), y0 = Math.max(1, Math.floor(cy - r)), y1 = Math.min(GH - 2, Math.ceil(cy + r));
    let n = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy > r * r) continue;
      const i = y * GW + x, m = mat[i];
      if (m === SOFT || m === CRUST || (power >= 2 && m === ICE)) { mat[i] = EMPTY; aux[i] = 0; wake(x, y); n++; }
      else if (power >= 2 && m === GAS) { mat[i] = FIRE; aux[i] = 14; wake(x, y); }
    }
    return n;
  }
  /* count (and optionally take) cells of one fluid in a disc; used by the tank, the bosses and the heat gauge */
  function takeFluid(px, py, r, m, max) {
    const cx = px / CELL, cy = py / CELL, x0 = Math.max(1, Math.floor(cx - r)), x1 = Math.min(GW - 2, Math.ceil(cx + r)), y0 = Math.max(1, Math.floor(cy - r)), y1 = Math.min(GH - 2, Math.ceil(cy + r));
    let n = 0;
    for (let y = y1; y >= y0 && n < max; y--) for (let x = x0; x <= x1 && n < max; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy > r * r) continue;
      if (mat[y * GW + x] === m) { mat[y * GW + x] = EMPTY; wake(x, y); n++; }
    }
    return n;
  }
  function fillDisc(px, py, r, m, only) {
    const cx = px / CELL, cy = py / CELL, x0 = Math.max(1, Math.floor(cx - r)), x1 = Math.min(GW - 2, Math.ceil(cx + r)), y0 = Math.max(1, Math.floor(cy - r)), y1 = Math.min(GH - 2, Math.ceil(cy + r));
    let n = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy > r * r) continue;
      const q = mat[y * GW + x];
      if (only ? only(q) : q === EMPTY) { setCell(x, y, m); n++; }
    }
    return n;
  }

  /* ---------- building a cavern from its map ---------- */
  const SOLID_OF = { '#': HARD, ':': SOFT, 'x': CRUST, 'I': ICE, 'P': PLUG, 'M': METAL, '=': GATE, '%': GATE, 'u': SOFT };
  const FLUID_OF = { 'w': WATER, 'l': LAVA, 'c': COOL, 'g': GAS, 'f': FERRO };
  const EMIT_OF = { 'W': [WATER, 0.9, 2], 'V': [LAVA, 0.3, 2], 'v': [LAVA, 0.1, 1], 'C': [COOL, 0.5, 2], 'G': [GAS, 0.2, 1], 'F': [FERRO, 0.2, 1] };
  const tSol = new Uint8Array(100 * 54), tFlu = new Uint8Array(100 * 54);
  function hash2(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return lerp(lerp(hash2(xi, yi, s), hash2(xi + 1, yi, s), u), lerp(hash2(xi, yi + 1, s), hash2(xi + 1, yi + 1, s), u), v);
  }
  function buildWorld(L, seed) {
    const rows = L.map, th = rows.length;
    let tw = 0; for (const r of rows) tw = Math.max(tw, r.length);
    GW = Math.min(MAXW, tw * TILE); GH = Math.min(MAXH, th * TILE); CW = Math.ceil(GW / 16); CH = Math.ceil(GH / 16);
    tick = 0; rs = (0x9e3779b9 ^ (seed * 7919)) | 0; drops.n = 0; lights.n = 0;
    sim.emit.length = 0; sim.drains.length = 0; sim.gates.length = 0; sim.magOn = false; sim.steamN = 0; sim.ignited = 0;
    const spawns = [], exact = m => m === PLUG || m === METAL || m === GATE;
    const lavaRate = L.lavaRate || 0, waterRate = L.waterRate || 0;
    for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
      const ch = rows[ty][tx] || '#', t = ty * tw + tx;
      tSol[t] = SOLID_OF[ch] || 0; tFlu[t] = FLUID_OF[ch] || 0;
      if (!tSol[t] && !tFlu[t] && ch !== '.' && ch !== ' ') spawns.push({ ch, tx, ty, x: tx * TPX + TPX / 2, y: ty * TPX + TPX / 2 });
      if (ch === 'u' || ch === '=' || ch === '%') spawns.push({ ch, tx, ty, x: tx * TPX + TPX / 2, y: ty * TPX + TPX / 2 });
    }
    const solAt = (tx, ty) => (tx < 0 || ty < 0 || tx >= tw || ty >= th) ? HARD : tSol[ty * tw + tx];
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      aux[i] = 0; stamp[i] = 0; agi[i] = 0;
      if (x === 0 || y === 0 || x === GW - 1 || y === GH - 1) { mat[i] = HARD; continue; }
      const tx = x >> 2, ty = y >> 2, own = tSol[ty * tw + tx];
      if (exact(own)) { mat[i] = own; continue; }
      const fxp = (x + 0.5) / TILE - 0.5, fyp = (y + 0.5) / TILE - 0.5, x0 = Math.floor(fxp), y0 = Math.floor(fyp), u = fxp - x0, v = fyp - y0;
      let s = 0, bestS = 0, bestSw = -1, bestF = 0, bestFw = -1;
      for (let k = 0; k < 4; k++) {
        const qx = x0 + (k & 1), qy = y0 + (k >> 1), w = ((k & 1) ? u : 1 - u) * ((k >> 1) ? v : 1 - v), sm = solAt(qx, qy);
        if (sm) { s += w; if (!exact(sm) && w > bestSw) { bestSw = w; bestS = sm; } }
        else if (w > bestFw) { bestFw = w; bestF = (qx < 0 || qy < 0 || qx >= tw || qy >= th) ? 0 : tFlu[qy * tw + qx]; }
      }
      const n = vnoise(x * 0.21, y * 0.21, seed) * 0.6 + vnoise(x * 0.071 + 50, y * 0.071, seed) * 0.4;
      if (bestS && s + (n - 0.5) * 0.34 > 0.55) mat[i] = bestS;
      else mat[i] = own ? (bestFw >= 0 ? bestF : 0) : tFlu[ty * tw + tx];
    }
    // springs, drains, gates
    const gateSeen = new Uint8Array(tw * th);
    for (const sp of spawns) {
      const e = EMIT_OF[sp.ch];
      if (e) sim.emit.push({ x: sp.tx * TILE + 1, y: sp.ty * TILE + 1, m: e[0], rate: e[0] === LAVA && lavaRate ? lavaRate : e[0] === WATER && waterRate ? waterRate : e[1], wide: e[2], acc: 0 });
      else if (sp.ch === 'D') sim.drains.push({ x: sp.tx * TILE, y: sp.ty * TILE });
      else if ((sp.ch === '=' || sp.ch === '%') && !gateSeen[sp.ty * tw + sp.tx]) {
        // flood the connected run of gate tiles into one gate
        const cells = [], stack = [[sp.tx, sp.ty]]; let sx = 0, sy = 0, nT = 0;
        while (stack.length) {
          const [qx, qy] = stack.pop();
          if (qx < 0 || qy < 0 || qx >= tw || qy >= th || gateSeen[qy * tw + qx] || rows[qy][qx] !== sp.ch) continue;
          gateSeen[qy * tw + qx] = 1; sx += qx; sy += qy; nT++;
          for (let yy = 0; yy < TILE; yy++) for (let xx = 0; xx < TILE; xx++) cells.push((qy * TILE + yy) * GW + qx * TILE + xx);
          stack.push([qx + 1, qy], [qx - 1, qy], [qx, qy + 1], [qx, qy - 1]);
        }
        sim.gates.push({ cells, open: false, timed: sp.ch === '%', t: sim.gates.length * 1.3, x: (sx / nT + 0.5) * TPX, y: (sy / nT + 0.5) * TPX, flash: 0 });
      }
    }
    act.fill(10);
    for (let k = 0; k < 200; k++) simStep();
    for (let i = 0, n = GW * GH; i < n; i++) agi[i] = 0;
    sim.steamN = 0;
    return spawns.filter(s => !EMIT_OF[s.ch] && s.ch !== 'D' && s.ch !== '=' && s.ch !== '%');
  }
  function setGate(g, open) {
    if (g.open === open) return;
    g.open = open; g.flash = 1;
    for (const i of g.cells) { mat[i] = open ? EMPTY : GATE; aux[i] = 0; wake(i % GW, (i / GW) | 0); }
  }

  /* ---------- particles: pooled, no garbage ---------- */
  const PMAX = 640, PK_SPARK = 0, PK_EMBER = 1, PK_PUFF = 2, PK_CHIP = 3, PK_RING = 4, PK_DRIP = 5;
  const P = { n: 0, x: new Float32Array(PMAX), y: new Float32Array(PMAX), vx: new Float32Array(PMAX), vy: new Float32Array(PMAX), t: new Float32Array(PMAX), life: new Float32Array(PMAX),
    size: new Float32Array(PMAX), g: new Float32Array(PMAX), drag: new Float32Array(PMAX), kind: new Uint8Array(PMAX), col: new Uint8Array(PMAX) };
  const PCOL = ['#ffffff', '#ffb347', '#ff6a2a', '#ffe9a8', '#8fe8ff', '#cfeeff', '#b8ff6a', '#ff4d5e', '#3a2b2b', '#7a6a5e', '#c9a27a', '#7fd6ff', '#b79cff', '#5dffb0', '#1a1420', '#e8f6ff'];
  const C_WHITE = 0, C_AMBER = 1, C_ORANGE = 2, C_PALE = 3, C_CYAN = 4, C_FROST = 5, C_GREEN = 6, C_RED = 7, C_SMOKE = 8, C_STONE = 9, C_DUST = 10, C_WATER = 11, C_VIOLET = 12, C_MINT = 13, C_SOOT = 14, C_STEAM = 15;
  function part(kind, x, y, vx, vy, life, size, col, g, drag) {
    let n = P.n;
    if (n >= PMAX) { n = (Math.random() * PMAX) | 0; } else P.n = n + 1;
    P.kind[n] = kind; P.x[n] = x; P.y[n] = y; P.vx[n] = vx; P.vy[n] = vy; P.t[n] = 0; P.life[n] = life; P.size[n] = size; P.col[n] = col; P.g[n] = g || 0; P.drag[n] = drag === undefined ? 2 : drag;
  }
  function burst(kind, x, y, n, speed, life, size, col, g, drag) {
    for (let k = 0; k < n; k++) { const a = Math.random() * TAU, s = speed * (0.25 + Math.random() * 0.75); part(kind, x, y, Math.cos(a) * s, Math.sin(a) * s, life * (0.5 + Math.random() * 0.5), size * (0.6 + Math.random() * 0.7), col, g, drag); }
  }
  function stepParts(dt) {
    for (let n = P.n - 1; n >= 0; n--) {
      const t = P.t[n] += dt;
      if (t >= P.life[n]) {
        const l = --P.n;
        if (n !== l) { P.kind[n] = P.kind[l]; P.x[n] = P.x[l]; P.y[n] = P.y[l]; P.vx[n] = P.vx[l]; P.vy[n] = P.vy[l]; P.t[n] = P.t[l]; P.life[n] = P.life[l]; P.size[n] = P.size[l]; P.col[n] = P.col[l]; P.g[n] = P.g[l]; P.drag[n] = P.drag[l]; }
        continue;
      }
      const d = 1 - P.drag[n] * dt;
      P.vx[n] *= d; P.vy[n] = P.vy[n] * d + P.g[n] * dt; P.x[n] += P.vx[n] * dt; P.y[n] += P.vy[n] * dt;
    }
  }
  const puffSprites = {};
  function puffSprite(col) {
    let s = puffSprites[col];
    if (!s) {
      s = puffSprites[col] = gfx.layer(64, 64, c => {
        const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, col); g.addColorStop(1, col);
        c.fillStyle = g; c.fillRect(0, 0, 64, 64);
        c.globalCompositeOperation = 'destination-in';
        const a = c.createRadialGradient(32, 32, 0, 32, 32, 32);
        a.addColorStop(0, 'rgba(0,0,0,0.85)'); a.addColorStop(0.45, 'rgba(0,0,0,0.42)'); a.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = a; c.fillRect(0, 0, 64, 64);
      });
    }
    return s;
  }
  /* pass 0: soft, alpha-blended things (steam, smoke, dust, chips, drips). pass 1: everything that glows */
  function drawParts(c, camX, camY, pass) {
    c.save();
    if (pass) { c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; }
    for (let n = 0; n < P.n; n++) {
      const k = P.kind[n], glow = k === PK_SPARK || k === PK_EMBER || k === PK_RING;
      if (glow !== !!pass) continue;
      const x = P.x[n] - camX, y = P.y[n] - camY;
      if (x < -80 || y < -80 || x > W + 80 || y > H + 80) continue;
      const f = P.t[n] / P.life[n], q = 1 - f, col = PCOL[P.col[n]], sz = P.size[n];
      if (k === PK_PUFF) { const r = sz * (0.6 + f * 1.3); c.globalAlpha = q * q * 0.75; c.drawImage(puffSprite(col), x - r, y - r, r * 2, r * 2); }
      else if (k === PK_CHIP) { c.globalAlpha = Math.min(1, q * 3); c.fillStyle = col; c.fillRect(x - sz / 2, y - sz / 2, sz, sz); }
      else if (k === PK_DRIP) { c.globalAlpha = q * 0.85; c.fillStyle = col; c.beginPath(); c.ellipse(x, y, sz * 0.5, sz * (0.6 + Math.min(1.2, Math.abs(P.vy[n]) / 400)), 0, 0, TAU); c.fill(); }
      else if (k === PK_SPARK) { c.globalAlpha = q; c.strokeStyle = col; c.lineWidth = sz * q + 0.6; c.beginPath(); c.moveTo(x, y); c.lineTo(x - P.vx[n] * 0.04, y - P.vy[n] * 0.04); c.stroke(); }
      else if (k === PK_EMBER) { c.globalAlpha = q * (0.6 + 0.4 * Math.sin(P.t[n] * 30 + n)); c.fillStyle = col; c.fillRect(x - sz / 2, y - sz / 2, sz, sz); }
      else { c.globalAlpha = q; c.strokeStyle = col; c.lineWidth = 1 + 5 * q; c.beginPath(); c.arc(x, y, sz * (0.15 + 0.85 * (1 - q * q)), 0, TAU); c.stroke(); }
    }
    c.restore();
  }
  /* ---------- the caverns ----------
     One character is a 48-unit tile. The builder rounds and roughens the rock, so these read as plans, not pixels.
       #  hard rock        :  soft rock (dig it)     x  cooled crust (dig it)   I  ice (heat or charges)
       P  resin plug (burns)   M  plating            =  sluice gate (switch o)  %  sluice on a timer
       w l c g f   water, lava, coolant, firedamp, black tide
       W V C G F   springs of the same     v  slow lava drip     D  drain grate
       S start   R hoist pad   E exit   s survivor   * heartglass   ? relic   k crystal   h brazier
       b flier   p spitter   u burrower (in soft rock)   t turret   r crawler   z crusher   o switch   B boss
       1-9  places the scripted player uses */
  const LEVELS = [
    { name: 'First Light', need: 3, par: 110, say: 'magma-c1',
      map: [
        '####################################################',
        '####################################################',
        '#####::?::##########################################',
        '####..:::...######........##########....*....#######',
        '###....:......###...........#######...........######',
        '###.....................k....::::::......s.....#####',
        '###..S...........s...........::::::...........######',
        '###.......R.....####........#######....k....########',
        '####################.......#############W###########',
        '####################......##############.###########',
        '###################.......##############.###########',
        '################...........#############.###########',
        '##############.....k.......b.................#######',
        '############..................................E..###',
        '###########.........................s.........######',
        '###*:::::...........................##.........#####',
        '###*:::::..........####......########..........#####',
        '######..........#######...##########w.........D#####',
        '######lllllllll########...##########wwwwwwwwww######',
        '######lllllllll#########...#########wwwwwwwwww######',
        '######lllllllll#########.s.#########################',
        '########################...#########################',
        '####################################################',
        '####################################################'] },
    { name: 'The Weeping Stair', need: 2, par: 130, say: 'magma-c2', hints: [{ at: '1', aim: [6, -2], dur: 2.6, first: true }],
      map: [
        '########################################################',
        '########################################################',
        '####.......####################W########################',
        '###...S.....################wwwwwwww########....*....###',
        '###.........################wwwwwwww########.........###',
        '###.........################::::::::########....k....###',
        '###..................................................###',
        '###...R.................1....................s...s...###',
        '##########################D#llllllllllll#D########..####',
        '############################llllllllllll##########..####',
        '##################################################..####',
        '###################..........................b......####',
        '####*.::::::::.....................................#####',
        '####*.::::::::......k..............................#####',
        '##################.............s....................####',
        '####################.....########..........#############',
        '###################......########.........##############',
        '##################.......########::?::....##############',
        '#################........###############################',
        '#################...E....###############################',
        '##################......################################',
        '########################################################',
        '########################################################',
        '########################################################'] },
    { name: 'Slagfall', need: 3, par: 170, say: 'magma-c3', lavaRate: 0.34,
      map: [
        '############################################################',
        '############################################################',
        '###.........###########VV###########################W#######',
        '###..S.......#########....########......*..#########.#######',
        '###.........................#####...........#######...######',
        '###...R..........................p.........k..........######',
        '################......#..########.....................######',
        '#################.....#DD########....s....#####.......######',
        '#################.....############################.....#####',
        '################.......###########################.....#####',
        '##############..........################....######..w..D####',
        '############.............##############..s...####.wwwww#####',
        '###########.........................b....#########wwwww#####',
        '####?:::::................................#########www######',
        '##########..........s.....................##################',
        '#########..........###....................##################',
        '########D.*.*......###.....................#################',
        '########llllllllllllllllllllllllllllll#.....################',
        '########llllllllllllllllllllllllllllll#.......##############',
        '########llllllllllllllllllllllllllllll##...........p..######',
        '##########llllllllllllllllllllllllll#####....s.........#####',
        '#########################################.....E........#####',
        '###########################################..........#######',
        '############################################################'] },
    { name: 'Cauldron Row', need: 3, par: 180, say: 'magma-c4', lavaRate: 0.45,
      map: [
        '################################################################',
        '################################################################',
        '####........#####VVV#####################################W######',
        '###..S.......####...####.......k.......#######....*......w...###',
        '###......................................................w...###',
        '###...R..................................................w..s###',
        '#################...#####D............D########..........w.D####',
        '#################DDD######..s......s..#########:::::::wwwww#####',
        '##########################..###..###..#########::::u::#wwww#####',
        '##########################v.###..###..#####....:::::::##########',
        '##########################............###......:::::::....######',
        '###########################llllllllll####...s..............#####',
        '###########################llllllllll###...................#####',
        '#######################################......b.......::*:..#####',
        '######################################...............::*:...####',
        '#####################################.....####..........p...####',
        '####################################.....######.....#####...####',
        '####################################.....E.....s....######..####',
        '####################################D.........#############?####',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################'] },
    { name: 'The Kiln Mother', need: 1, par: 200, say: 'magma-c5', boss: 'kiln',
      map: [
        '################################################',
        '################################################',
        '##W###......##########wwww##########......###W##',
        '##.##..S.....#########wwww#########........##.##',
        '##.##.........########::::########.........##.##',
        '##.###..R..s..#######......#######..s...E..##.##',
        '##.#########.....###........###.....#########.##',
        '##............................................##',
        '##............................................##',
        '##............................................##',
        '##............................................##',
        '##............................................##',
        '##............................................##',
        '##............................................##',
        '##............................................##',
        '##............................................##',
        '##......................B.....................##',
        '##w..........................................w##',
        '##wwwD####............................####Dwww##',
        '###www####............................####www###',
        '################################################',
        '################################################',
        '################################################'] },
    { name: 'Glasswater', need: 2, par: 190, say: 'magma-c6', hints: [{ at: '1', aim: [3.5, -2], dur: 3.2 }],
      map: [
        '############################################################',
        '############################################################',
        '####........###########################llll#################',
        '###..S...h...##########################llll#################',
        '###..........##########################::::#################',
        '###...............................................k....*.###',
        '###...R..........s...................1...............s...###',
        '#######################################....#################',
        '#######################################....#################',
        '#######################################IIII#################',
        '#######################################....#################',
        '##########.................................#################',
        '#########....h.............s...............#################',
        '#########..........#####################DD##################',
        '########...........#########################################',
        '#######......................................###############',
        '######...........b.................s.........###############',
        '######......*.....######cccccccc####....E....###############',
        '######::::::?:::::######cccccccc####.........###############',
        '############################################################',
        '############################################################',
        '############################################################',
        '############################################################',
        '############################################################'] },
    { name: 'The Long Thaw', need: 3, par: 210, say: 'magma-c7', lavaRate: 0.1,
      map: [
        '################################################################',
        '################################################################',
        '####.........###################v###############################',
        '###..S....h...#################...##############......*...######',
        '###...........#################III##############..........######',
        '###...R.......#################III#############....p......######',
        '##########....#################III#############...........######',
        '##########....#################III#############.....s.....######',
        '#########.....#################III#############....#############',
        '########......##############.............######....#############',
        '#######.......##############.............######....#############',
        '######....k...##############...s.s.................#############',
        '######........##################D##############....#############',
        '######........#################################....#############',
        '#####....s....####....................................##########',
        '##########....####......b.....................r.......##########',
        '##########.......................h..........s.........##########',
        '###########.........########cccccccccc########...E....##########',
        '###########....*....########cccccccccc#########...*...##########',
        '############:::?:::#############################################',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################'] },
    { name: 'Shatterdeep', need: 3, par: 220, say: 'magma-c8',
      map: [
        '################################################################',
        '################################################################',
        '####........####################################......*...######',
        '###..S...h...###########..........##############..........######',
        '###......................................II...............######',
        '###...R..................s...............II.........s.....######',
        '##############..####################..##########################',
        '##############II####################..##########################',
        '##############II####################..##########################',
        '###########...?...##################..##########################',
        '##########........##################..##########################',
        '##########...s.h..##################..##########################',
        '#####################...............................############',
        '####################....b...............h..........#############',
        '###################...........................b.....############',
        '###################.................................############',
        '####################......::::::::.........IIII.....############',
        '####################......:::u::::.........IsII..E..############',
        '####################......::::*:::.........IIII.....############',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################'] },
    { name: 'Hoarfrost Flue', need: 3, par: 230, say: 'magma-c9', lavaRate: 0.5,
      map: [
        '################################################',
        '################################################',
        '####..........##########CC######################',
        '###..S....h....########....#####################',
        '###.....................................########',
        '###...R.......................s.........########',
        '########################DD######........########',
        '################################........########',
        '#####.......*....#####VV########........########',
        '####......................................######',
        '####........s......................r....h.######',
        '####......############DD########################',
        '####......######################################',
        '####......##################CC##################',
        '####........................................####',
        '####.....h..............s..............r....####',
        '############################DD######......######',
        '####################################......######',
        '####################################......######',
        '#########.................................######',
        '########...s........................h.....######',
        '############........##########......############',
        '############...E....##########..*...############',
        '#############......###########::?:::############',
        '################################################',
        '################################################',
        '################################################'] },
    { name: 'The Hoarfather', need: 1, par: 220, say: 'magma-c10', boss: 'hoar', lavaRate: 0.12,
      map: [
        '################################################',
        '################################################',
        '####......############lvll############......####',
        '###..S.....###########llll###########........###',
        '###.........##########::::##########.........###',
        '###..R..s...#########......#########...s..E..###',
        '#########...#########......#########...#########',
        '##............................................##',
        '##............................................##',
        '##..h......................................h..##',
        '##............................................##',
        '##......................B.....................##',
        '##............................................##',
        '##............................................##',
        '##............................................##',
        '##............................................##',
        '##............................................##',
        '##............................................##',
        '##cc........................................cc##',
        '##cccD####............................####Dccc##',
        '######################DDDD######################',
        '################################################',
        '################################################'] },
    { name: 'Blacktide Sump', need: 3, par: 220, say: 'magma-c11',
      map: [
        '################################################################',
        '################################################################',
        '####.........###################################################',
        '###..S........##........k.........##############....*.....######',
        '###...........##..............................t...........######',
        '###...R.......##................s....................s....######',
        '############ff##ff##############################....############',
        '############ff##ff##############################....############',
        '############ffffff##############################....############',
        '############ffffff##############################....############',
        '################################################....############',
        '################################################....############',
        '########............................................############',
        '#######.....t.......................................############',
        '#######..........................k..................############',
        '#######...s...........####..s......####.............############',
        '#######ff####fffffffff####f####ffff####......E......############',
        '#######ff####ffff*ffff####f####f?ff####.............############',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################'] },
    { name: 'Firedamp Row', need: 3, par: 230, say: 'magma-c12',
      map: [
        '############################################################',
        '############################################################',
        '############################################################',
        '####..............######..........####..................####',
        '####....................................................####',
        '####...E.....s..........####........s..............*....####',
        '########################################PP##################',
        '########################################gg##################',
        '##############################G#########gg##################',
        '####......#####...............................#####.....####',
        '####....................................................####',
        '####.....s.......b..................t.............s.....####',
        '####..................####............####..............####',
        '####################PP######################################',
        '####################gg######################################',
        '####################gg########################gggg##########',
        '####........#####.................#####..........PP.....####',
        '####.............................................PP.....####',
        '####..S.......................p..................PP..?..####',
        '####...R.............s...........................PP..*..####',
        '############################################################',
        '############################################################',
        '############################################################',
        '############################################################'] },
    { name: 'The Stamping Hall', need: 3, par: 240, say: 'magma-c13', hints: [{ at: '1', aim: [11, 0], dur: 1.2, first: true }],
      map: [
        '################################################################',
        '################################################################',
        '####.........###MMMMMMMMMMMMMMMMMMMMMMMMMMMM####################',
        '###..S............z.....z.....z.....z.......####wwwwwwww########',
        '###.........................................####wwwwwwww########',
        '###.........................................####MM====MM########',
        '###...R..............s.....s.................1..........o...####',
        '############################################................####',
        '############################################D#llllllllll##..####',
        '##############################################llllllllll##..####',
        '##########################################################..####',
        '#####.................................................t.....####',
        '####........................................................####',
        '####...s..........k.............s...........................####',
        '########################################.........###############',
        '########################################....E....###############',
        '#########################################..*.?..################',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################',
        '################################################################'] },
    { name: 'Tuyere Deep', need: 4, par: 270, say: 'magma-c14',
      map: [
        '########################################################################',
        '########################################################################',
        '####.........###MMMMMMMMMMMMMMMMMMMM####################################',
        '###..S............z.....z.....z.....#########.....*.....################',
        '###.................................#########...........################',
        '###..............................................t......################',
        '###...R..............s.....s..................s.........################',
        '##################################################....##################',
        '##################################################....##################',
        '#############gggg#################################....##################',
        '######......PP....................................................######',
        '######......PP....................................................######',
        '######.s..s.PP..........................t.........................######',
        '######......PP............s.........s.............................######',
        '####################ffff####ffffff####ffff####################....######',
        '####################ff*f####fff?ff####f*ff####################....######',
        '##############################################################....######',
        '######............................................................######',
        '######...................b.......................k................######',
        '######....E.....................s.................................######',
        '################llllllllllllll####llllllllllllllllll####################',
        '################llllllllllllll####llllllllllllllllll####################',
        '########################################################################',
        '########################################################################',
        '########################################################################',
        '########################################################################'] },
    { name: 'The Crucible Engine', need: 1, par: 260, say: 'magma-c15', boss: 'engine',
      map: [
        '####################################################',
        '####################################################',
        '##W###.......###MMMMMMMMMWMMMMMMMMMM###.......###W##',
        '##.##..S......##MwwwwwwwwwwwwwwwwwwM##.........##.##',
        '##.##.........##MwwwwwwwwwwwwwwwwwwM##.........##.##',
        '##.###..R..s...#M==================M#...s..E...##.##',
        '##.#########............................#########.##',
        '##...o........................................o...##',
        '##................................................##',
        '##................................................##',
        '##................................................##',
        '##................................................##',
        '##................................................##',
        '##................................................##',
        '##................................................##',
        '##........................B.......................##',
        '##................................................##',
        '##w..............................................w##',
        '##wwwD####....MMMMMMMMMMMMMMMMMMMMMMMM....####Dwww##',
        '###www####DDDDMMMMMMMMMMMMMMMMMMMMMMMMDDDD####www###',
        '####################################################',
        '####################################################',
        '####################################################'] }
  ];

  /* ---------- story: every spoken line, with the words that are shown as it plays ---------- */
  const WHO = { dispatch: 'DISPATCH \u00b7 VENN', narrator: 'TAM FERROW', announcer: 'LIFTER NINE' };
  const LINES = {
    'magma-c1': ['dispatch', 'Lifter Nine, this is Venn on the Lanternjaw. The mountain woke at shift change. Dig through the soft rock, tether the delvers, and bring them to the hoist.'],
    'magma-c2': ['dispatch', 'There\'s a cistern above that lava. Crack the soft rock under it and let the water do the work. Your tank drinks whenever you\'re wet.'],
    'magma-c3': ['dispatch', 'Slag is falling through the galleries. Watch your hull heat, and dive through the waterfall when it climbs.'],
    'magma-c4': ['dispatch', 'Shield cell is fitted. One burst carries you clean through a lava fall. Hurry, slag is rising under the east pit.'],
    'magma-c5': ['dispatch', 'Something big is nesting in the cauldron, and it\'s wearing the lava. Douse it until the shell sets, then cut it open.'],
    'magma-ferrow-1': ['narrator', 'Tam Ferrow, survey crew. I mapped these galleries, friend. Keep me on your radio and I\'ll see you through.'],
    'magma-z2': ['dispatch', 'The lower shafts cut into old ice. It\'s cold enough to crack your hull down there. Stay close to anything that glows.'],
    'magma-z2b': ['narrator', 'The Rime Vaults. We used to store coolant there. Careful with it. It freezes water solid, and it\'ll freeze you too.'],
    'magma-c6': ['dispatch', 'Cryo shots are loaded. They\'ll set lava hard from a distance. And there\'s molten rock stored above that ice wall, if you take my meaning.'],
    'magma-c7': ['narrator', 'That shaft is choked with ice, and the slag above is eating through it. Get the people out from underneath before it gives.'],
    'magma-c8': ['dispatch', 'Remote charges, fresh from stores. Throw one, then trigger it. Ice shatters, soft rock too. Hard rock just laughs at you.'],
    'magma-c9': ['dispatch', 'Long drop ahead. Coolant falls, lava falls, and crawlers going after our people. Don\'t let them reach anyone.'],
    'magma-c10': ['narrator', 'There\'s a cold heart hanging in the old pump hall. It grows its own armour. Melt it, break it, and don\'t stop moving.'],
    'magma-z3': ['dispatch', 'Lifter Nine, I\'m reading machines below the ice. Running machines. Nobody told me there was a foundry down there.'],
    'magma-z3b': ['narrator', 'I can tell you. It\'s the Crucible Engine. It drinks the mountain\'s fire and never stops. I know, because I drew the plans.'],
    'magma-c11': ['narrator', 'That black tide is the engine\'s waste. It eats hulls. Your magnet will hold it off you, or carry it where you want.'],
    'magma-c12': ['dispatch', 'Firedamp in the roof pockets. One spark and it goes. Use that on the resin plugs, but not near our people.'],
    'magma-c13': ['narrator', 'The stamping hall. Count the hammers before you fly under them. The sluice switches still work. Shoot them.'],
    'magma-c14': ['dispatch', 'Those aren\'t delvers down there. They\'re stokers. The company ordered them to stay and feed the engine while the mountain burned.'],
    'magma-c14b': ['dispatch', 'I have orders to recall you and leave it running. I\'m not reading those orders. Get them out.'],
    'magma-c15': ['narrator', 'There it is. Three vents and a governor. Flood the vents, then break the cores. Shut down my mistake, pilot.'],
    'magma-first': ['dispatch', 'That\'s one home. The hoist has them. Keep going.'],
    'magma-lost': ['dispatch', 'We lost one. Stay sharp. The rest still need you.'],
    'magma-heat': ['announcer', 'Hull heat critical. Find water.'],
    'magma-cold': ['announcer', 'Hull freezing. Find heat.'],
    'magma-exit': ['dispatch', 'Quota\'s met. The exit shaft is open, but there are still people down there if you can reach them.'],
    'magma-all': ['dispatch', 'That\'s everyone. Beautiful flying. Come on up.'],
    'magma-down': ['announcer', 'Lifter down. Launching spare from the hoist.'],
    'magma-boss1': ['dispatch', 'It\'s down. The galleries are cooling already. You\'ve opened the way to the deep shafts.'],
    'magma-boss2': ['narrator', 'The cold heart\'s broken. Below here it\'s all iron and fire. I should have told you sooner what\'s waiting.'],
    'magma-quench': ['dispatch', 'Shell\'s set hard. Hit it now!'],
    'magma-sluice': ['narrator', 'The header tank. Shoot the sluice switch and drown the whole deck.'],
    'magma-end1': ['dispatch', 'The engine\'s dead and the mountain is settling. Every channel on the Lanternjaw is cheering, Lifter Nine.'],
    'magma-end2': ['narrator', 'I built the thing that woke this mountain. You went down and put it back to sleep. Thank you, pilot.'],
    'magma-end3': ['dispatch', 'The company can find another dispatcher. Come home. I\'ll keep the hoist lit.'],
    'magma-fail': ['dispatch', 'Too many lost to make the count. Reset and fly it again.'],
    'magma-relic': ['narrator', 'A founder\'s relic. The first crews left those. Worth more than heartglass to the right people.']
  };

  /* ---------- workshop ---------- */
  const UPG = [
    { id: 'hull', name: 'Hull plating', desc: 'More hull before the lifter breaks up', cost: [6, 12, 20] },
    { id: 'sink', name: 'Heat sinks', desc: 'Sheds heat and cold faster, soaks up less', cost: [6, 12, 20] },
    { id: 'eng', name: 'Thrusters', desc: 'More thrust and a tighter stop', cost: [5, 10, 18] },
    { id: 'gun', name: 'Rock cutter', desc: 'Faster fire and a wider bite', cost: [6, 12, 20] },
    { id: 'tank', name: 'Tanks', desc: 'Carries more water and more cryo charge', cost: [5, 10, 18] },
    { id: 'line', name: 'Tether', desc: 'Longer reach and one more seat', cost: [6, 12, 20] },
    { id: 'shield', name: 'Shield cell', desc: 'Bursts last longer and recharge sooner', cost: [8, 14, 22] }
  ];
  const TOOLS = [
    { id: 'spray', name: 'WATER', from: 1, col: '#5ec8ff' }, { id: 'cryo', name: 'CRYO', from: 5, col: '#bff4ff' },
    { id: 'charge', name: 'CHARGE', from: 7, col: '#ffcf6a' }, { id: 'magnet', name: 'MAGNET', from: 10, col: '#b79cff' }
  ];
  const SHIELD_FROM = 3;
  const UNLOCK_NOTE = { 1: 'WATER TANK FITTED', 3: 'SHIELD CELL FITTED', 5: 'CRYO SHOTS LOADED', 7: 'REMOTE CHARGES LOADED', 10: 'MAGNET FITTED' };

  function loadSave() {
    const d = AG.store.get('magma', null) || {};
    const s = { v: 1, cav: [], glass: d.glass | 0, up: {}, seen: (d.seen && typeof d.seen === 'object') ? d.seen : {} };
    for (let i = 0; i < LEVELS.length; i++) {
      const c = (d.cav && d.cav[i]) || {};
      s.cav.push({ done: c.done ? 1 : 0, stars: [c.stars && c.stars[0] ? 1 : 0, c.stars && c.stars[1] ? 1 : 0, c.stars && c.stars[2] ? 1 : 0], saved: c.saved | 0, total: c.total | 0, gems: c.gems | 0, gemsMax: c.gemsMax | 0, relic: c.relic ? 1 : 0, best: c.best | 0, time: c.time | 0 });
    }
    for (const u of UPG) s.up[u.id] = clamp((d.up && d.up[u.id]) | 0, 0, 3);
    return s;
  }
  // rings of cell offsets around the hull, for reading heat
  const HEAT_OFF = [];
  for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) { const d = Math.hypot(dx, dy); if (d <= 7.3) HEAT_OFF.push(dx, dy, d); }

  const BG = {};   // painted backdrops, one pair per zone, made on first use

  function create() {
    const demo = AG.demo;
    const sv = loadSave();
    const save = () => { if (!demo) AG.store.set('magma', sv); };
    const reach = () => { let n = 0; while (n < LEVELS.length && sv.cav[n].done) n++; return n; };   // first unfinished cavern
    const g = {
      mode: 'title', t: 0, over: false, score: 0, li: 0, L: LEVELS[0], zone: ZONES[0], zi: 0, time: 0, pw: 0, ph: 0, camX: 0, camY: 0,
      need: 0, total: 0, saved: 0, lost: 0, gemsGot: 0, gemsMax: 0, relicGot: false, hasRelic: false, kills: 0, deaths: 0, quenches: 0,
      exitOpen: false, endT: 0, won: false, menu: 0, menuT: 0, mapSel: 0, shopSel: 0, back: 'title', result: null, sessionSaved: 0, sessionCav: 0,
      banner: { t: 9, title: '', sub: '', col: '#fff' }, note: { t: 9, text: '' }, sub: { id: '', who: '', text: '', t: 0, dur: 0 }, sayQ: [], said: {}, popN: 0, popAt: -9, hudFade: 0,
      story: null, tools: [], hasShield: false, boss: null, acc: 0, alarmT: 0, hissT: 0, boomT: 0, restartHold: 0, mapHold: 0, sizzleT: 0, flash: 0,
      debug: null, fps: 0
    };
    const craft = { x: 0, y: 0, vx: 0, vy: 0, r: 13, ax: 1, ay: 0, fx: 1, fy: 0, aimT: 0, hull: 100, maxHull: 100, heat: 0, tank: 0, tankMax: 60, cryo: 0, cryoMax: 30,
      shieldT: 0, shieldCd: 0, fireT: 0, tool: 0, aboard: 0, cap: 3, dead: 0, thrust: 0, wet: false, wetT: 0, hurtT: 0, sprayAcc: 0, cryoT: 0, suckT: 0, unloadT: 0, tetherCd: 0,
      padX: 0, padY: 0, magOn: false, tilt: 0, chargeCd: 0, inv: 0 };
    const survivors = [], pickups = [], lamps = [], creatures = [], crushers = [], switches = [], charges = [], hops = [], popups = new AG.Popups();
    const pad = { x: 0, y: 0, on: false, glow: 0 }, exit = { x: 0, y: 0, on: false, open: 0 }, marks = {};
    const BMAX = 72, bullets = [];
    for (let i = 0; i < BMAX; i++) bullets.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, kind: 0 });
    const tether = { on: false, tgt: null, kind: 0, t: 0, mx: 0, my: 0 }, flashes = [];
    const up = id => demo ? 1 : sv.up[id];

    /* ----- small helpers ----- */
    const tone = o => AG.audio.tone(o), noise = o => AG.audio.noise(o);
    const rumble = (a, b, ms) => { if (!demo) AG.input.rumble(a, b, ms); };
    const onScreen = (x, y, m) => x > g.camX - (m || 60) && x < g.camX + W + (m || 60) && y > g.camY - (m || 60) && y < g.camY + H + (m || 60);
    function banner(title, sub, col, dur) { const b = g.banner; b.title = title; b.sub = sub || ''; b.col = col || g.zone.ui; b.t = 0; b.dur = dur || 2.6; }
    function note(text) { g.note.text = text; g.note.t = 0; }
    function say(id, once) {
      if (demo || !LINES[id]) return;
      if (once) { if (g.said[id]) return; g.said[id] = 1; }
      if (g.sayQ.length < 4) g.sayQ.push(id);
    }
    function stepSpeech(dt, ctl) {
      const s = g.sub;
      if (s.id) {
        s.t += dt;
        const skip = ctl && ctl.hit && ctl.hit.dl;
        if (skip || (s.t > s.dur && !(AG.audio.speaking() && s.t < s.dur + 6))) { if (skip) AG.audio.hush(); s.id = ''; }
      }
      if (!s.id && g.sayQ.length) {
        const id = g.sayQ.shift(), ln = LINES[id];
        s.id = id; s.who = ln[0]; s.text = ln[1]; s.t = 0; s.up = undefined; s.dur = 1.6 + ln[1].split(' ').length * 0.34;
        AG.audio.speak(id);
      }
    }
    function hush() { g.sayQ.length = 0; g.sub.id = ''; if (!demo) AG.audio.hush(); }
    function floorBelow(x, y) { let yy = y; for (let k = 0; k < 80 && matAt(x, yy) < HARD; k++) yy += CELL; return Math.floor(yy / CELL) * CELL; }
    function nearestWall(x, y) {   // which way is rock? used to seat spitters and turrets
      const dirs = [[0, 1], [0, -1], [-1, 0], [1, 0]];
      let best = null, bd = 1e9;
      for (const [dx, dy] of dirs) for (let k = 1; k <= 14; k++) { if (matAt(x + dx * k * CELL, y + dy * k * CELL) >= HARD) { if (k < bd) { bd = k; best = [dx, dy]; } break; } }
      return best ? { dx: best[0], dy: best[1], d: bd * CELL } : { dx: 0, dy: 1, d: 0 };
    }

    /* ----- starting a cavern ----- */
    function startLevel(li, quiet) {
      li = clamp(li | 0, 0, LEVELS.length - 1);
      const L = g.L = LEVELS[li]; g.li = li; g.zi = Math.floor(li / 5); g.zone = ZONES[g.zi];
      const spawns = buildWorld(L, li + 1);
      g.pw = GW * CELL; g.ph = GH * CELL; P.n = 0;
      survivors.length = pickups.length = lamps.length = creatures.length = crushers.length = switches.length = charges.length = hops.length = 0;
      for (const b of bullets) b.on = false;
      for (const k in marks) delete marks[k];
      pad.on = exit.on = false; g.boss = null; tether.on = false;
      for (const s of spawns) {
        const ch = s.ch;
        if (ch === 'S') { craft.x = s.x; craft.y = s.y; craft.padX = s.x; craft.padY = s.y; }
        else if (ch === 'R') { pad.on = true; pad.x = s.x; pad.y = floorBelow(s.x, s.y) - 6; }
        else if (ch === 'E') { exit.on = true; exit.x = s.x; exit.y = s.y; exit.open = 0; }
        else if (ch === 's') survivors.push({ x: s.x, y: floorBelow(s.x, s.y), st: 0, t: Math.random() * 9, vy: 0, grab: null, ox: 0, oy: 0, hue: survivors.length });
        else if (ch === '*' || ch === '?') pickups.push({ x: s.x, y: s.y, kind: ch === '?' ? 1 : 0, st: 0, t: Math.random() * 9, vx: 0, vy: 0 });
        else if (ch === 'k' || ch === 'h') { const w = nearestWall(s.x, s.y); lamps.push({ x: s.x + w.dx * Math.max(0, w.d - 16), y: s.y + w.dy * Math.max(0, w.d - 16), kind: ch === 'h' ? 1 : 0, dx: w.dx, dy: w.dy, t: Math.random() * 9 }); }
        else if (ch === 'b') creatures.push({ k: 'bat', x: s.x, y: s.y, hx: s.x, hy: s.y, vx: 0, vy: 0, hp: 2 + g.zi, r: 13, t: Math.random() * 9, cd: 0, flash: 0, frozen: 0, awake: false });
        else if (ch === 'p') { const w = nearestWall(s.x, s.y); creatures.push({ k: 'spit', x: s.x + w.dx * Math.max(0, w.d - 14), y: s.y + w.dy * Math.max(0, w.d - 14), nx: -w.dx, ny: -w.dy, hp: 5 + g.zi, r: 17, t: 0, cd: 1.5 + Math.random() * 2, flash: 0, frozen: 0, swell: 0 }); }
        else if (ch === 'u') { const c = { k: 'worm', x: s.x, y: s.y, hx: s.x, hy: s.y, a: Math.random() * TAU, hp: 7 + g.zi * 2, r: 13, t: 0, cd: 0, flash: 0, frozen: 0, seg: [] }; for (let i = 0; i < 7; i++) c.seg.push(s.x, s.y); creatures.push(c); }
        else if (ch === 't') { const w = nearestWall(s.x, s.y); creatures.push({ k: 'turret', x: s.x + w.dx * Math.max(0, w.d - 12), y: s.y + w.dy * Math.max(0, w.d - 12), nx: -w.dx, ny: -w.dy, a: Math.atan2(-w.dy, -w.dx), hp: 9, r: 16, t: 0, cd: 2, flash: 0, frozen: 0, charge: 0, burst: 0 }); }
        else if (ch === 'r') creatures.push({ k: 'crawl', x: s.x, y: floorBelow(s.x, s.y), vy: 0, dir: Math.random() < 0.5 ? -1 : 1, hp: 4 + g.zi, r: 14, t: Math.random() * 9, cd: 0, flash: 0, frozen: 0, prey: null, chew: 0 });
        else if (ch === 'z') crushers.push({ x: s.x, y0: s.ty * TPX + 30, y: s.ty * TPX + 30, st: 0, t: crushers.length * 0.7, w: 84, h: 44, vy: 0 });
        else if (ch === 'o') switches.push({ x: s.x, y: s.y, gate: null, cd: 0, flash: 0 });
        else if (ch === 'B') g.boss = makeBoss(L.boss, s.x, s.y);
        else if (ch >= '1' && ch <= '9') marks[ch] = { x: s.x, y: s.y, tx: s.tx, ty: s.ty };
      }
      for (const s of switches) { let bd = 1e9; for (const gt of sim.gates) { if (gt.timed) continue; const d = Math.hypot(gt.x - s.x, gt.y - s.y); if (d < bd) { bd = d; s.gate = gt; } } }
      g.total = survivors.length; g.need = Math.min(L.need, g.total); g.saved = g.lost = g.gemsGot = g.kills = g.deaths = g.quenches = 0;
      g.gemsMax = 0; g.hasRelic = false; for (const p of pickups) { if (p.kind) g.hasRelic = true; else g.gemsMax++; }
      g.relicGot = false; g.exitOpen = false; g.time = 0; g.endT = 0; g.won = false; g.acc = 0; g.said = {}; g.result = null; g.restartHold = g.mapHold = 0;
      g.levelStart = g.score; g.shards = 0; g.failed = false; g.lostWhy = ''; flashes.length = 0;
      bot.hint = 0; bot.hintT = 0; bot.planT = 0; bot.path.length = 0; bot.kind = ''; bot.goal = null; bot.rush = 0; bot.warming = false; bot.wait = 0; bot.jig = 0; bot.stuckT = 0; bot.wasFill = false;
      const rc = demo ? 99 : Math.max(li, reach());
      g.tools = TOOLS.filter(t => t.from <= rc); g.hasShield = rc >= SHIELD_FROM;
      craft.maxHull = 100 + 25 * up('hull'); craft.tankMax = 60 + 30 * up('tank'); craft.cryoMax = 30 + 12 * up('tank'); craft.cap = 3 + up('line');
      craft.hull = craft.maxHull; craft.heat = 0; craft.vx = craft.vy = 0; craft.tank = demo ? craft.tankMax : Math.floor(craft.tankMax / 3); craft.cryo = craft.cryoMax;
      craft.aboard = 0; craft.dead = 0; craft.shieldT = 0; craft.shieldCd = 0; craft.fireT = 0; craft.ax = craft.fx = 1; craft.ay = craft.fy = 0; craft.wet = false; craft.inv = 1.5;
      craft.tool = Math.max(0, g.tools.length - 1); if (li === 1 || li === 4) craft.tool = 0;
      camSnap(); g.mode = 'play'; g.menuT = 0;
      sim.onSplash = splash;
      if (!demo && !quiet) {
        AG.audio.music.play(L.boss ? 'magma-boss' : g.zone.track);
        hush();
        banner('CAVERN ' + (li + 1), L.name.toUpperCase() + '  \u00b7  SAVE ' + g.need + ' OF ' + g.total, g.zone.ui, 3.2);
        if (UNLOCK_NOTE[li] && !sv.cav[li].done) note(UNLOCK_NOTE[li]);
        say(L.say); if (li === 13) say('magma-c14b');
      }
    }
    function camTarget(out) {
      const lx = clamp(craft.vx * 0.3 + craft.ax * 90, -220, 220), ly = clamp(craft.vy * 0.25 + craft.ay * 60, -140, 140);
      out.x = g.pw <= W ? (g.pw - W) / 2 : clamp(craft.x + lx - W / 2, 0, g.pw - W);
      out.y = g.ph <= H ? (g.ph - H) / 2 : clamp(craft.y + ly - H / 2, 0, g.ph - H);
      return out;
    }
    const camT = { x: 0, y: 0 };
    function camSnap() { camTarget(camT); g.camX = camT.x; g.camY = camT.y; }

    /* ----- effects that the simulation asks for ----- */
    function splash(x, y, m) {
      if (!onScreen(x, y) || P.n > PMAX - 60) return;
      if (m === WATER) part(PK_DRIP, x, y, rand(-70, 70), rand(-150, -40), 0.35, 4, C_WATER, 700, 1);
      else if (m === LAVA) { part(PK_EMBER, x, y, rand(-80, 80), rand(-160, -40), 0.6, 4, C_AMBER, 300, 1); }
      else if (m === COOL) part(PK_PUFF, x, y, rand(-20, 20), rand(-40, -10), 0.6, 14, C_FROST, 0, 1);
    }
    function boom(x, y, r, big) {
      burst(PK_SPARK, x, y, big ? 26 : 14, big ? 620 : 420, 0.5, 5, C_PALE, 200, 2);
      burst(PK_PUFF, x, y, big ? 12 : 6, 160, 1.0, r * 0.5, C_SMOKE, -30, 1.5);
      burst(PK_EMBER, x, y, big ? 18 : 8, 300, 0.9, 5, C_ORANGE, 260, 1);
      part(PK_RING, x, y, 0, 0, 0.4, r * 1.2, C_PALE, 0, 0);
      if (flashes.length < 10) flashes.push({ x, y, r: big ? 110 : 70, g: big ? 70 : 44, b: 20, t: 0 });
      if (onScreen(x, y, 300)) { fx.shake(big ? 0.55 : 0.3); if (big) sfx.bigBoom(); else sfx.boom(); rumble(big ? 0.9 : 0.5, big ? 0.8 : 0.4, big ? 320 : 160); }
    }
    function debris(x, y, n, col) { if (onScreen(x, y)) { burst(PK_CHIP, x, y, Math.min(n, 7), 190, 0.6, 5, col, 620, 1); if (n > 3) part(PK_PUFF, x, y, 0, -12, 0.55, 18, C_DUST, 0, 1); } }
    function drainEvents() {
      for (let n = 0; n < sim.steamN; n++) {
        const x = sim.steamX[n], y = sim.steamY[n];
        if (!onScreen(x, y) || P.n > PMAX - 40) continue;
        part(PK_PUFF, x, y, rand(-25, 25), rand(-90, -40), rand(0.7, 1.3), rand(14, 26), C_STEAM, -40, 0.8);
        if (g.hissT <= 0) { g.hissT = 0.12; noise({ type: 'highpass', f: 2400, f2: 5200, dur: 0.22, vol: 0.07 }); }
      }
      sim.steamN = 0;
      if (sim.ignited > 5 && g.boomT <= 0) {
        g.boomT = 0.35; fx.shake(Math.min(0.6, sim.ignited * 0.02)); fx.flash('#ffd9a0', 0.12); sfx.boom(); rumble(0.7, 0.5, 220);
      }
    }
    // embers off open lava, motes in the air: a few random cells of the view each step
    function ambient() {
      if (P.n > PMAX - 120) return;
      for (let k = 0; k < 5; k++) {
        const x = Math.floor((g.camX + Math.random() * W) / CELL), y = Math.floor((g.camY + Math.random() * H) / CELL);
        if (x < 1 || y < 1 || x >= GW - 1 || y >= GH - 1) continue;
        const i = y * GW + x, m = mat[i];
        if (m === LAVA && mat[i - GW] === EMPTY) { if (Math.random() < 0.5) part(PK_EMBER, x * CELL + 6, y * CELL, rand(-20, 20), rand(-110, -40), rand(0.8, 1.8), rand(2, 4.5), Math.random() < 0.3 ? C_PALE : C_AMBER, -30, 0.6); }
        else if (m === COOL && mat[i - GW] === EMPTY) { if (Math.random() < 0.25) part(PK_PUFF, x * CELL + 6, y * CELL, rand(-10, 10), rand(-26, -8), 1.4, 16, C_FROST, 0, 0.5); }
        else if (m === EMPTY && Math.random() < 0.12) {
          if (g.zi === 1) part(PK_EMBER, x * CELL, y * CELL, rand(-14, 14), rand(12, 40), rand(1.5, 3), 2.2, C_FROST, 0, 0);
          else part(PK_EMBER, x * CELL, y * CELL, rand(-16, 16), rand(-50, -14), rand(1.2, 2.6), 2, g.zi === 2 ? C_AMBER : C_ORANGE, 0, 0);
        } else if (m === WATER && mat[i - GW] === EMPTY && agi[i] > 60 && Math.random() < 0.5) part(PK_DRIP, x * CELL + 6, y * CELL, rand(-60, 60), rand(-130, -50), 0.4, 3.5, C_WATER, 620, 1);
      }
    }

    /* ----- the lifter ----- */
    function hurt(n, why) {
      if (craft.dead > 0 || craft.shieldT > 0 || craft.inv > 0 || g.won) return;
      craft.hull -= n; craft.hurtT = 0.25;
      if (n >= 4) { fx.shake(Math.min(0.5, n * 0.03)); rumble(Math.min(1, 0.25 + n * 0.03), 0.4, 140); sfx.hurt(); burst(PK_SPARK, craft.x, craft.y, 6, 260, 0.35, 4, C_PALE, 300, 2); }
      if (craft.hull <= 0) wreck(why);
    }
    function wreck() {
      boom(craft.x, craft.y, 90, true); fx.flash('#ffb070', 0.3);
      // the cabin is a pod: it rides the hoist line back with whoever is aboard
      craft.dead = 1.9; craft.hull = 0; g.deaths++; sim.magOn = false; tether.on = false;
      g.score = Math.max(0, g.score - 300);
      say('magma-down', true);
    }
    function respawn() {
      craft.x = craft.padX; craft.y = craft.padY - 50; craft.vx = craft.vy = 0; craft.hull = craft.maxHull; craft.heat = 0; craft.inv = 2.2; craft.dead = 0;
      for (let k = 0; k < 6 && circleHits(craft.x, craft.y, craft.r); k++) craft.y -= CELL;
      part(PK_RING, craft.x, craft.y, 0, 0, 0.5, 70, C_MINT, 0, 0);
    }
    function fireBullet(kind, x, y, vx, vy, life) {
      for (const b of bullets) if (!b.on) { b.on = true; b.kind = kind; b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.life = life; return b; }
      return null;
    }
    function stepCraft(dt, ctl) {
      const c = craft;
      if (c.dead > 0) { c.dead -= dt; c.thrust = 0; if (c.dead <= 0) respawn(); return; }
      c.inv = Math.max(0, c.inv - dt); c.hurtT = Math.max(0, c.hurtT - dt); c.tetherCd = Math.max(0, c.tetherCd - dt); c.chargeCd = Math.max(0, c.chargeCd - dt);
      let mx = ctl.mx, my = ctl.my; const ml = Math.hypot(mx, my);
      if (ml > 1) { mx /= ml; my /= ml; }
      const rl = Math.hypot(ctl.rx, ctl.ry);
      c.aimT -= dt;
      if (rl > 0.3) { c.ax = ctl.rx / rl; c.ay = ctl.ry / rl; c.aimT = 0.7; }
      if (ml > 0.25) { const k = 1 - Math.exp(-10 * dt); c.fx += (mx / ml - c.fx) * k; c.fy += (my / ml - c.fy) * k; const fl = Math.hypot(c.fx, c.fy) || 1; c.fx /= fl; c.fy /= fl; }
      if (c.aimT <= 0) { const k = 1 - Math.exp(-8 * dt); c.ax += (c.fx - c.ax) * k; c.ay += (c.fy - c.ay) * k; const al = Math.hypot(c.ax, c.ay) || 1; c.ax /= al; c.ay /= al; }

      // what the hull is sitting in, and how much heat reaches it
      const cx = Math.floor(c.x / CELL), cy = Math.floor(c.y / CELL);
      let E = 0, touchLava = false, touchFire = false, wetN = 0, coolN = 0, ferroN = 0;
      if (cx > 7 && cy > 7 && cx < GW - 8 && cy < GH - 8) {
        for (let k = 0; k < HEAT_OFF.length; k += 3) {
          const d = HEAT_OFF[k + 2], i = (cy + HEAT_OFF[k + 1]) * GW + cx + HEAT_OFF[k], m = mat[i];
          if (m === EMPTY || m >= HARD) continue;
          if (m === LAVA) { if (d <= 1.5) touchLava = true; else if (mat[i - GW] <= WATER || mat[i - 1] <= WATER || mat[i + 1] <= WATER || mat[i + GW] <= WATER) E += 1 - d / 7.5; }
          else if (m === FIRE) { if (d <= 1.8) touchFire = true; E += 1.4 * (1 - d / 7.5); }
          else if (d <= 1.6) { if (m === WATER) wetN++; else if (m === COOL) coolN++; else if (m === FERRO) ferroN++; }
        }
      }
      const shielded = c.shieldT > 0, sink = up('sink'), wet = wetN >= 3;
      let gain = Math.min(1.7, E * 0.05) * (1 - 0.1 * sink);
      for (const l of lamps) if (l.kind === 1) { const d = Math.hypot(l.x - c.x, l.y - c.y); if (d < 170 && c.heat < 0.15) gain += 0.55 * (1 - d / 170); }
      if (pad.on && Math.hypot(pad.x - c.x, pad.y - c.y) < 130 && c.heat < 0) gain += 0.6;
      if (touchLava && !shielded) { gain += 2.3; hurt(26 * dt, 'lava'); if (g.sizzleT <= 0) { g.sizzleT = 0.14; noise({ type: 'bandpass', f: 900, f2: 300, q: 1, dur: 0.16, vol: 0.14 }); burst(PK_EMBER, c.x, c.y, 3, 200, 0.5, 4, C_AMBER, 200, 1); rumble(0.5, 0.3, 120); } }
      if (touchFire && !shielded) { gain += 1.3; hurt(9 * dt, 'fire'); }
      if (ferroN >= 2 && !shielded) { hurt(7 * dt, 'tide'); if (g.sizzleT <= 0) { g.sizzleT = 0.3; part(PK_PUFF, c.x, c.y, 0, -20, 0.5, 14, C_VIOLET, 0, 1); } }
      if (shielded) { c.heat += (0.2 - c.heat) * Math.min(1, dt * 1.5); }
      else {
        c.heat += gain * dt;
        if (gain < 0.03) c.heat = AG.u.approach(c.heat, g.zone.ambient, g.zone.drift * (1 + 0.3 * sink) * dt);
        if (wet) c.heat = AG.u.approach(c.heat, g.zi === 1 ? -0.45 : -0.05, (c.heat > 0 ? 1.9 : 0.12) * (1 + 0.3 * sink) * dt);
        if (coolN >= 2) c.heat -= 2.3 * dt;
      }
      c.heat = clamp(c.heat, -1.2, 1.25);
      if (wet && !c.wet) {
        // the plunge: the best feeling in the game when the gauge was in the red
        burst(PK_DRIP, c.x, c.y, 10, 240, 0.5, 4, C_WATER, 620, 1); sfx.splash();
        if (c.heat > 0.45) {
          burst(PK_PUFF, c.x, c.y - 8, 14, 150, 1.2, 28, C_STEAM, -60, 1.2);
          noise({ type: 'highpass', f: 1800, f2: 6000, dur: 0.6, vol: 0.2 }); rumble(0.25, 0.7, 220);
          if (c.heat > 0.7 && !demo) { popups.add(c.x - g.camX, c.y - g.camY - 40, 'QUENCHED +50', '#9fe6ff', 30); g.score += 50; g.quenches++; }
        }
      }
      c.wet = wet; c.wetT = wet ? 0.4 : Math.max(0, c.wetT - dt);
      if (c.heat >= 1 && !shielded) { hurt(13 * dt, 'heat'); say('magma-heat', true); }
      if (c.heat <= -1 && !shielded) { hurt(9 * dt, 'cold'); say('magma-cold', true); }
      g.alarmT -= dt;
      if ((c.heat > 0.8 || c.heat < -0.8) && g.alarmT <= 0 && !shielded) { g.alarmT = c.heat > 0.95 || c.heat < -0.95 ? 0.28 : 0.55; tone({ type: 'square', f: c.heat > 0 ? 920 : 420, dur: 0.07, vol: 0.09 }); rumble(0.12, 0.3, 70); }

      // thrust, light gravity, drag
      const chill = c.heat < -0.5 ? lerp(1, 0.55, clamp((-c.heat - 0.5) * 2, 0, 1)) : 1;
      const thr = 1080 * (1 + 0.12 * up('eng')) * chill, drag = ferroN >= 2 ? 6 : wet ? 3.1 : 1.9 + 0.25 * up('eng');
      c.vx += mx * thr * dt; c.vy += (my * thr + (wet ? 40 : 150)) * dt;
      const dk = Math.exp(-drag * dt); c.vx *= dk; c.vy *= dk;
      c.thrust += ((ml > 0.2 ? 1 : 0) - c.thrust) * Math.min(1, dt * 12);
      c.tilt += (clamp(c.vx / 500, -0.5, 0.5) - c.tilt) * Math.min(1, dt * 8);
      const sp = Math.hypot(c.vx, c.vy), nsub = Math.max(1, Math.ceil(sp * dt / 5)), h = dt / nsub;
      for (let s = 0; s < nsub; s++) {
        // a clipped corner slides the hull round it instead of stopping it dead
        const nx = c.x + c.vx * h;
        if (!circleHits(nx, c.y, c.r)) c.x = nx;
        else if (!circleHits(nx, c.y - 6, c.r)) { c.x = nx; c.y -= 2; } else if (!circleHits(nx, c.y + 6, c.r)) { c.x = nx; c.y += 2; }
        else { if (Math.abs(c.vx) > 400) hurt((Math.abs(c.vx) - 400) * 0.03, 'rock'); c.vx *= -0.28; }
        const ny = c.y + c.vy * h;
        if (!circleHits(c.x, ny, c.r)) c.y = ny;
        else if (!circleHits(c.x - 6, ny, c.r)) { c.y = ny; c.x -= 2; } else if (!circleHits(c.x + 6, ny, c.r)) { c.y = ny; c.x += 2; }
        else { if (Math.abs(c.vy) > 400) hurt((Math.abs(c.vy) - 400) * 0.03, 'rock'); c.vy *= -0.28; }
      }
      // rock that formed around the hull: shrug off what can break, squeeze out of what cannot
      if (circleHits(c.x, c.y, c.r - 4)) {
        dig(c.x, c.y, 2.3, 2);
        if (circleHits(c.x, c.y, c.r - 4)) {
          let done = false;
          for (let rr = 1; rr <= 6 && !done; rr++) for (let a = 0; a < 8 && !done; a++) { const px = c.x + Math.cos(a * TAU / 8) * rr * CELL, py = c.y + Math.sin(a * TAU / 8) * rr * CELL; if (!circleHits(px, py, c.r)) { c.x = px; c.y = py; done = true; } }
          hurt(8, 'crush');
        }
      }
      // exhaust
      if (ml > 0.2 && P.n < PMAX - 80) {
        const ex = c.x - mx / ml * 15, ey = c.y - my / ml * 15;
        if (wet) { if (Math.random() < 0.5) part(PK_DRIP, ex, ey, -mx * 80 + rand(-30, 30), -my * 80 + rand(-30, 30), 0.4, 3, C_FROST, -200, 2); }
        else part(PK_SPARK, ex, ey, -mx / ml * rand(220, 380) + c.vx * 0.4, -my / ml * rand(220, 380) + c.vy * 0.4, 0.16, 3.5, c.heat > 0.7 ? C_ORANGE : C_CYAN, 0, 3);
      }

      // rock cutter: the right stick fires where it points, A fires ahead
      c.fireT -= dt;
      if ((rl > 0.35 || ctl.pad.a) && c.fireT <= 0) {
        c.fireT = 1 / (8 + 1.5 * up('gun'));
        fireBullet(0, c.x + c.ax * 16, c.y + c.ay * 16, c.ax * 1150 + c.vx * 0.3, c.ay * 1150 + c.vy * 0.3, 0.62);
        tone({ type: 'triangle', f: 980, f2: 300, dur: 0.06, vol: 0.06 });
      }
      // tools
      if (g.tools.length > 1) { if (ctl.hit.y) { c.tool = (c.tool + 1) % g.tools.length; sfx.tick(1400); } else if (ctl.hit.x) { c.tool = (c.tool + g.tools.length - 1) % g.tools.length; sfx.tick(1100); } }
      const tool = g.tools.length ? g.tools[c.tool % g.tools.length].id : '', use = ctl.rt > 0.3 || ctl.pad.rb, useHit = ctl.hit.rt || ctl.hit.rb;
      sim.magOn = false;
      if (tool === 'spray' && use && c.tank >= 1) {
        c.sprayAcc += 34 * dt;
        while (c.sprayAcc >= 1 && c.tank >= 1) { c.sprayAcc -= 1; c.tank--; const sa = rand(-0.09, 0.09), ca = Math.cos(sa), sn = Math.sin(sa), sp2 = rand(480, 600); addDrop(c.x + c.ax * 18, c.y + c.ay * 18, (c.ax * ca - c.ay * sn) * sp2 + c.vx * 0.5, (c.ax * sn + c.ay * ca) * sp2 + c.vy * 0.5 - 40, WATER, 1, 1); }
        if (g.hissT <= 0) { g.hissT = 0.1; noise({ type: 'bandpass', f: 1400, f2: 2200, q: 0.8, dur: 0.12, vol: 0.05 }); }
      } else if (tool === 'cryo' && use && c.cryo >= 2) {
        c.cryoT -= dt;
        if (c.cryoT <= 0) { c.cryoT = 0.13; c.cryo -= 2; addDrop(c.x + c.ax * 18, c.y + c.ay * 18, c.ax * 760 + c.vx * 0.4, c.ay * 760 + c.vy * 0.4 - 30, COOL, 1.25, 1); tone({ type: 'sine', f: 1500, f2: 2600, dur: 0.07, vol: 0.06 }); }
      } else if (tool === 'charge' && useHit) {
        if (charges.length) { for (const q of charges) blast(q.x, q.y); charges.length = 0; c.chargeCd = 0.6; }
        else if (c.chargeCd <= 0) { charges.push({ x: c.x + c.ax * 18, y: c.y + c.ay * 18, vx: c.ax * 640 + c.vx * 0.4, vy: c.ay * 640 + c.vy * 0.4, stuck: false, t: 0 }); tone({ type: 'square', f: 300, f2: 520, dur: 0.1, vol: 0.1 }); }
      } else if (tool === 'magnet' && use) {
        sim.magOn = true; sim.magX = cx; sim.magY = cy;
        for (const p of pickups) if (p.st === 0) { const dx = c.x - p.x, dy = c.y - p.y, d = Math.hypot(dx, dy); if (d < 320 && d > 1 && los(c.x, c.y, p.x, p.y)) { p.x += dx / d * 260 * dt; p.y += dy / d * 260 * dt; } }
      }
      c.magOn = sim.magOn;
      if (tool !== 'cryo' || !use) c.cryo = Math.min(c.cryoMax, c.cryo + 3.2 * dt);
      // the tank drinks while the hull is wet; cryo tops up in coolant
      c.suckT -= dt;
      if (wet && c.tank < c.tankMax && c.suckT <= 0 && !(tool === 'spray' && use)) { c.suckT = 0.034; c.tank += takeFluid(c.x, c.y, 2.8, WATER, 1); }
      if (coolN >= 2 && c.cryo < c.cryoMax) c.cryo = Math.min(c.cryoMax, c.cryo + takeFluid(c.x, c.y, 2.8, COOL, 1) * 2);
      // shield burst
      c.shieldT = Math.max(0, c.shieldT - dt); c.shieldCd = Math.max(0, c.shieldCd - dt);
      if (ctl.hit.b && g.hasShield && c.shieldCd <= 0) {
        c.shieldT = 2.2 + 0.5 * up('shield'); c.shieldCd = 11 - 1.8 * up('shield');
        part(PK_RING, c.x, c.y, 0, 0, 0.45, 110, C_MINT, 0, 0); burst(PK_SPARK, c.x, c.y, 14, 380, 0.4, 4, C_MINT, 0, 2);
        tone({ type: 'sine', f: 300, f2: 1200, dur: 0.3, vol: 0.14 }); rumble(0.4, 0.6, 180);
        for (const b of bullets) if (b.on && b.kind && Math.hypot(b.x - c.x, b.y - c.y) < 150) b.on = false;
      }
      // tether: reel in whoever is nearest, or the nearest glass
      if ((ctl.hit.lt || ctl.hit.lb) && c.tetherCd <= 0 && !tether.on) {
        const range = 250 + 55 * up('line');
        let best = null, bd = range, kind = 0;
        for (const s of survivors) if (s.st === 0 && !s.grab) { const d = Math.hypot(s.x - c.x, s.y - 14 - c.y); if (d < bd && los(c.x, c.y, s.x, s.y - 14)) { bd = d; best = s; kind = 0; } }
        if (best && c.aboard >= c.cap) { popups.add(c.x - g.camX, c.y - g.camY - 40, 'CABIN FULL', '#ffcf6a', 28); best = null; bd = range; }
        if (!best) for (const p of pickups) if (p.st === 0) { const d = Math.hypot(p.x - c.x, p.y - c.y); if (d < bd && los(c.x, c.y, p.x, p.y)) { bd = d; best = p; kind = 1; } }
        c.tetherCd = 0.3;
        if (best) { tether.on = true; tether.tgt = best; tether.kind = kind; tether.t = 0; best.st = 1; tone({ type: 'triangle', f: 500, f2: 1400, dur: 0.14, vol: 0.12 }); }
        else { tether.on = true; tether.tgt = null; tether.t = 0; tether.mx = c.x + c.ax * range * 0.7; tether.my = c.y + c.ay * range * 0.7; tone({ type: 'triangle', f: 500, f2: 300, dur: 0.1, vol: 0.08 }); }
      }
      if (tether.on) {
        tether.t += dt;
        const tg = tether.tgt;
        if (!tg) { if (tether.t > 0.22) tether.on = false; }
        else if (tg.st !== 1) tether.on = false;
        else {
          const ty = tether.kind ? tg.y : tg.y - 14, dx = c.x - tg.x, dy = c.y - ty, d = Math.hypot(dx, dy) || 1, v = 520 * dt;
          if (d < 22 + v) {
            tether.on = false;
            if (tether.kind) collect(tg); else { tg.st = 2; c.aboard++; sfx.pickup(); popups.add(c.x - g.camX, c.y - g.camY - 36, 'ABOARD ' + c.aboard + '/' + c.cap, '#9ff0c8', 28); }
          } else { tg.x += dx / d * v; tg.y += dy / d * v; }
        }
      }
      // the hoist: set people down, mend the hull
      if (pad.on) {
        const pd = Math.hypot(pad.x - c.x, pad.y - 40 - c.y);
        if (pd < 110) {
          c.padX = pad.x; c.padY = pad.y - 20; pad.glow = Math.min(1, pad.glow + dt * 3);
          if (c.hull < c.maxHull) c.hull = Math.min(c.maxHull, c.hull + 22 * dt);
          c.unloadT -= dt;
          if (c.aboard > 0 && c.unloadT <= 0) {
            c.unloadT = 0.32; c.aboard--;
            for (const s of survivors) if (s.st === 2) { s.st = 3; hops.push({ x: c.x, y: c.y, t: 0, hue: s.hue }); break; }
            rescued(1);
          }
        } else pad.glow = Math.max(0, pad.glow - dt * 2);
      }
      for (const p of pickups) if (p.st === 0 && Math.hypot(p.x - c.x, p.y - c.y) < 30) collect(p);
      if (exit.on && g.exitOpen && Math.hypot(exit.x - c.x, exit.y - c.y) < 46 && !g.won) {
        // whoever is still aboard rides out with you
        let n = 0; for (const s of survivors) if (s.st === 2) { s.st = 3; n++; }
        c.aboard = 0; if (n) rescued(n);
        win();
      }
    }
    function rescued(n) {
      g.saved += n; g.score += 500 * n; sfx.coin(g.saved); rumble(0.2, 0.4, 90);
      g.popN = g.t - g.popAt < 1.2 ? g.popN + 1 : 0; g.popAt = g.t;   // several home at once: stack the calls, and keep them clear of the gauges
      popups.add(clamp(pad.on ? pad.x - g.camX : W / 2, 560, W - 480), Math.max(230, (pad.on ? pad.y - g.camY : H / 2) - 90) + g.popN * 46, 'SAVED ' + g.saved + '/' + g.total, '#9ff0c8', 36);
      if (!demo && g.saved === 1 && !sv.seen.first) { sv.seen.first = 1; say('magma-first'); if (g.li === 0) say('magma-ferrow-1'); }
      checkQuota();
    }
    function checkQuota() {
      if (!g.exitOpen && g.saved >= g.need && !(g.boss && !g.boss.dead)) {
        g.exitOpen = true; sfx.power(); note('EXIT SHAFT OPEN');
        if (g.saved < g.total - g.lost) say('magma-exit', true);
      }
      if (g.saved > 0 && g.saved === g.total) say('magma-all', true);
    }
    function collect(p) {
      p.st = 2;
      burst(PK_SPARK, p.x, p.y, 10, 260, 0.45, 4, p.kind ? C_VIOLET : C_AMBER, 0, 2);
      if (p.kind === 1) { g.relicGot = true; g.score += 1000; sfx.power(); banner('RELIC FOUND', 'A founder\'s mark, older than the mine', '#c9a8ff', 2.4); say('magma-relic', true); }
      else if (p.kind === 2) { g.score += 40; g.shards = (g.shards | 0) + 1; sfx.coin(2); }
      else { g.gemsGot++; g.score += 150; sfx.coin(4 + g.gemsGot); popups.add(p.x - g.camX, p.y - g.camY - 20, 'HEARTGLASS ' + g.gemsGot + '/' + g.gemsMax, '#ffcf6a', 28); }
    }
    function loseSurvivor(s, why) {
      if (s.st === 4 || s.st === 3) return;
      if (s.st === 2) craft.aboard = Math.max(0, craft.aboard - 1);
      if (tether.tgt === s) tether.on = false;
      s.st = 4; g.lost++; g.lostWhy = (g.lostWhy || '') + (why || '?') + '@' + Math.round(g.time) + ' ';
      burst(PK_EMBER, s.x, s.y - 12, 10, 160, 0.8, 4, C_RED, 100, 1);
      if (!demo) { banner('SURVIVOR LOST', why || '', '#ff5d6c', 2); tone({ type: 'sawtooth', f: 400, f2: 120, dur: 0.5, vol: 0.14 }); say('magma-lost', true); }
      if (g.total - g.lost < g.need && !g.won) { g.endT = 2.2; g.failed = true; }
    }
    function blast(x, y) {
      const n = dig(x, y, 5.2, 2);
      boom(x, y, 120, true); debris(x, y, n, C_STONE);
      for (const cr of creatures) if (Math.hypot(cr.x - x, cr.y - y) < 110) hitCreature(cr, 6);
      if (g.boss && !g.boss.dead) g.boss.blast(x, y);
      const d = Math.hypot(craft.x - x, craft.y - y);
      if (d < 150 && d > 1) { craft.vx += (craft.x - x) / d * 260; craft.vy += (craft.y - y) / d * 260; }
    }
    function stepCharges(dt) {
      for (const q of charges) {
        q.t += dt;
        if (q.stuck) continue;
        q.vy += 420 * dt;
        const nx = q.x + q.vx * dt, ny = q.y + q.vy * dt, m = matAt(nx, ny);
        if (m >= HARD) { q.stuck = true; tone({ type: 'square', f: 180, dur: 0.05, vol: 0.1 }); continue; }
        q.x = nx; q.y = ny;
        for (const cr of creatures) if (Math.hypot(cr.x - q.x, cr.y - q.y) < cr.r + 6) q.stuck = true;
        if (g.boss && !g.boss.dead && g.boss.touches(q.x, q.y, 6)) q.stuck = true;
      }
    }

    /* ----- shots ----- */
    function stepBullets(dt) {
      const c = craft;
      for (const b of bullets) {
        if (!b.on) continue;
        b.life -= dt; if (b.life <= 0) { b.on = false; continue; }
        const sp = Math.hypot(b.vx, b.vy), n = Math.max(1, Math.ceil(sp * dt / 9)), h = dt / n;
        for (let s = 0; s < n && b.on; s++) {
          b.x += b.vx * h; b.y += b.vy * h;
          const gx = Math.floor(b.x / CELL), gy = Math.floor(b.y / CELL);
          if (gx < 1 || gy < 1 || gx >= GW - 1 || gy >= GH - 1) { b.on = false; break; }
          const i = gy * GW + gx, m = mat[i];
          if (m === EMPTY) { /* open air */ }
          else if (m >= HARD) {
            b.on = false;
            if (b.kind === 0 && (m === SOFT || m === CRUST)) { const k = dig(b.x, b.y, 1.9 + 0.25 * up('gun'), 1); debris(b.x, b.y, k, m === SOFT ? C_DUST : C_STONE); if (onScreen(b.x, b.y)) noise({ f: 900, f2: 300, dur: 0.05, vol: 0.05 }); }
            else if (onScreen(b.x, b.y)) { part(PK_SPARK, b.x, b.y, -b.vx * 0.2 + rand(-80, 80), -b.vy * 0.2 + rand(-80, 80), 0.2, 3, m === ICE ? C_FROST : C_PALE, 0, 3); if (b.kind === 0 && m === ICE && Math.random() < 0.2) popupOnce('ice', b.x, b.y, 'ICE: NEEDS HEAT'); if (b.kind === 0 && m === PLUG && Math.random() < 0.2) popupOnce('plug', b.x, b.y, 'RESIN: NEEDS FIRE'); }
          }
          else if (m === GAS) { if (b.kind === 0) { mat[i] = FIRE; aux[i] = 14; wake(gx, gy); sim.ignited++; } }
          else if (m === WATER || m === COOL) { b.vx *= 0.985; b.vy *= 0.985; if ((tick & 3) === 0 && onScreen(b.x, b.y)) part(PK_DRIP, b.x, b.y, 0, -30, 0.3, 2.5, C_FROST, -120, 2); }
          else if (m === LAVA || m === FERRO) { b.on = false; if (onScreen(b.x, b.y)) part(PK_EMBER, b.x, b.y, rand(-60, 60), rand(-120, -40), 0.4, 3, m === LAVA ? C_AMBER : C_VIOLET, 200, 1); }
          if (!b.on) break;
          if (b.kind === 0) {
            for (const cr of creatures) if (Math.abs(cr.x - b.x) < cr.r + 4 && Math.abs(cr.y - (cr.k === 'crawl' ? 12 : 0) - b.y) < cr.r + 4) { hitCreature(cr, 1); b.on = false; break; }
            if (b.on && cr_worm(b)) b.on = false;
            if (b.on) for (const s of switches) if (s.cd <= 0 && Math.hypot(s.x - b.x, s.y - b.y) < 22) { throwSwitch(s); b.on = false; break; }
            if (b.on && g.boss && !g.boss.dead && g.boss.shot(b)) b.on = false;
          } else if (c.dead <= 0 && Math.hypot(c.x - b.x, c.y - b.y) < c.r + 5) {
            b.on = false;
            if (c.shieldT > 0) part(PK_RING, b.x, b.y, 0, 0, 0.2, 20, C_MINT, 0, 0);
            else { hurt(b.kind === 2 ? 7 : 9, 'shot'); if (b.kind === 2) c.heat -= 0.18; }
          }
        }
      }
    }
    function cr_worm(b) {   // a burrower can be hit anywhere along its body
      for (const cr of creatures) if (cr.k === 'worm') for (let k = 0; k < cr.seg.length; k += 2) if (Math.abs(cr.seg[k] - b.x) < 13 && Math.abs(cr.seg[k + 1] - b.y) < 13) { hitCreature(cr, 1); return true; }
      return false;
    }
    const shown = {};
    function popupOnce(key, x, y, text) { if (demo || shown[key] > g.t) return; shown[key] = g.t + 6; popups.add(x - g.camX, y - g.camY - 24, text, '#cfe6ff', 24); }
    function throwSwitch(s) {
      s.cd = 0.5; s.flash = 1;
      if (s.gate) { setGate(s.gate, !s.gate.open); if (onScreen(s.gate.x, s.gate.y, 500)) { fx.shake(0.2); noise({ f: 500, f2: 120, dur: 0.35, vol: 0.2 }); } }
      tone({ type: 'square', f: 240, f2: 480, dur: 0.12, vol: 0.14 }); rumble(0.3, 0.2, 100);
      if (g.boss && g.boss.onSwitch) g.boss.onSwitch(s);
    }
    function hitCreature(cr, n) {
      if (cr.hp <= 0) return;
      cr.hp -= cr.frozen > 0 ? n * 2 : n; cr.flash = 0.12; cr.awake = true;
      if (onScreen(cr.x, cr.y)) tone({ type: 'square', f: 260, f2: 120, dur: 0.05, vol: 0.07 });
      if (cr.hp <= 0) {
        g.kills++; g.score += cr.k === 'bat' ? 60 : cr.k === 'crawl' ? 90 : 150;
        boom(cr.x, cr.y, 46, false);
        if (cr.prey) { cr.prey.grab = null; cr.prey = null; }
        if (Math.random() < 0.6) pickups.push({ x: cr.x, y: cr.y, kind: 2, st: 0, t: 0, vx: rand(-60, 60), vy: -140 });
      }
    }

    /* ----- survivors and things to collect ----- */
    function stepSurvivors(dt) {
      for (const s of survivors) {
        s.t += dt;
        if (s.st === 0) {
          // stand on what is under you; fall when it is dug away
          if (matAt(s.x, s.y + 2) < HARD) { s.vy = Math.min(520, s.vy + 900 * dt); s.y += s.vy * dt; if (matAt(s.x, s.y) >= HARD) { s.y = Math.floor(s.y / CELL) * CELL; s.vy = 0; } }
          else { s.vy = 0; if (matAt(s.x, s.y - 6) >= HARD && matAt(s.x, s.y - 30) < HARD) s.y -= CELL; }
        }
        if (s.st === 0 || s.st === 1) {
          const m = matAt(s.x, s.y - 10), m2 = matAt(s.x, s.y - 22);
          if (m === LAVA || m2 === LAVA) loseSurvivor(s, 'Taken by the lava');
          else if (m === FIRE && m2 === FIRE) loseSurvivor(s, 'Caught in the blast');
        }
      }
      for (let i = hops.length - 1; i >= 0; i--) { hops[i].t += dt; if (hops[i].t > 0.6) hops.splice(i, 1); }
      for (const p of pickups) {
        p.t += dt;
        if (p.kind === 2 && p.st === 0) {
          p.vy += 500 * dt; const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
          if (matAt(nx, ny) >= HARD) { p.vy *= -0.3; p.vx *= 0.6; } else { p.x = nx; p.y = ny; }
          const d = Math.hypot(craft.x - p.x, craft.y - p.y); if (d < 110 && d > 1) { p.x += (craft.x - p.x) / d * 300 * dt; p.y += (craft.y - p.y) / d * 300 * dt; }
          if (p.t > 12) p.st = 2;
        }
      }
    }

    /* ----- creatures ----- */
    function stepCreatures(dt) {
      const c = craft, alive = c.dead <= 0;
      for (let ci = creatures.length - 1; ci >= 0; ci--) {
        const cr = creatures[ci];
        if (cr.hp <= 0) { creatures.splice(ci, 1); continue; }
        cr.t += dt; cr.flash = Math.max(0, cr.flash - dt); cr.cd -= dt;
        const dx = c.x - cr.x, dy = c.y - cr.y, d = Math.hypot(dx, dy) || 1;
        // cryo freezes them for a while; lava ends most of them
        const m = matAt(cr.x, cr.y - (cr.k === 'crawl' ? 10 : 0));
        if (m === COOL && cr.frozen <= 0) { cr.frozen = 3.5; burst(PK_PUFF, cr.x, cr.y, 4, 60, 0.6, 16, C_FROST, 0, 1); }
        if (m === LAVA && g.zi < 2 && cr.k !== 'spit') { hitCreature(cr, 9); continue; }
        if (cr.frozen > 0) { cr.frozen -= dt; if (cr.k === 'bat') { cr.y += 120 * dt; if (circleHits(cr.x, cr.y, cr.r)) cr.y -= 120 * dt; } continue; }
        if (alive && d < cr.r + c.r + 2 && cr.cd <= 0 && cr.k !== 'turret') {
          cr.cd = 1;
          if (c.shieldT > 0) hitCreature(cr, 3); else { hurt(cr.k === 'worm' ? 11 : 8, 'bite'); c.vx += dx / d * 260; c.vy += dy / d * 260; if (g.zi === 1) c.heat -= 0.15; }
          if (cr.k === 'bat') { cr.vx = -dx / d * 260; cr.vy = -dy / d * 260; cr.cd = 0.9; }
        }
        if (cr.k === 'bat') {
          if (!cr.awake) { if (alive && d < 520 && los(cr.x, cr.y, c.x, c.y)) { cr.awake = true; if (onScreen(cr.x, cr.y)) tone({ type: 'sawtooth', f: 1800, f2: 2600, dur: 0.08, vol: 0.05 }); } cr.y = cr.hy + Math.sin(cr.t * 2) * 4; continue; }
          let tx = alive && d < 900 ? dx / d : (cr.hx - cr.x) / 200, ty = alive && d < 900 ? dy / d : (cr.hy - cr.y) / 200;
          if (cr.cd > 0.2) { tx = -tx; ty = -ty; }
          const wob = Math.sin(cr.t * 5.3 + cr.hx) * 0.7, sp = 185 + g.zi * 20;
          cr.vx += ((tx - ty * wob) * sp - cr.vx) * Math.min(1, dt * 3); cr.vy += ((ty + tx * wob) * sp - cr.vy) * Math.min(1, dt * 3);
          const nx = cr.x + cr.vx * dt, ny = cr.y + cr.vy * dt;
          if (!circleHits(nx, cr.y, cr.r - 3)) cr.x = nx; else cr.vx *= -0.6;
          if (!circleHits(cr.x, ny, cr.r - 3)) cr.y = ny; else cr.vy *= -0.6;
        } else if (cr.k === 'spit') {
          cr.swell = Math.max(0, cr.swell - dt * 2);
          if (alive && cr.cd <= 0 && d < 640 && los(cr.x, cr.y, c.x, c.y)) {
            cr.cd = rand(2.4, 3.3) - g.zi * 0.2; cr.swell = 1;
            const T = clamp(d / 430, 0.5, 1.4), fm = g.zi === 0 ? LAVA : g.zi === 1 ? COOL : FERRO;
            for (let k = 0; k < 3; k++) addDrop(cr.x + cr.nx * 14, cr.y + cr.ny * 14, dx / T + rand(-30, 30), dy / T - 0.5 * 780 * T + rand(-30, 30), fm, 1.3, 0);
            if (onScreen(cr.x, cr.y)) tone({ type: 'sawtooth', f: 200, f2: 90, dur: 0.16, vol: 0.1 });
          }
        } else if (cr.k === 'worm') {
          const home = Math.hypot(cr.hx - cr.x, cr.hy - cr.y), chase = alive && d < 520 && home < 620;
          const ta = chase ? Math.atan2(dy, dx) : home > 60 ? Math.atan2(cr.hy - cr.y, cr.hx - cr.x) : cr.a + Math.sin(cr.t * 0.7) * 0.5;
          let da = ta - cr.a; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
          cr.a += clamp(da, -2.4 * dt, 2.4 * dt) + Math.sin(cr.t * 4) * 0.6 * dt;
          const sp = chase ? 118 : 60, nx = cr.x + Math.cos(cr.a) * sp * dt, ny = cr.y + Math.sin(cr.a) * sp * dt, hit = circleHits(nx, ny, 9);
          if (hit === SOFT || hit === CRUST) { const k = dig(nx, ny, 1.5, 1); if (k && onScreen(nx, ny) && (tick & 7) === 0) debris(nx, ny, 2, C_DUST); }
          if (!hit || hit === SOFT || hit === CRUST) { cr.x = nx; cr.y = ny; } else cr.a += 2.6 * dt * (Math.sin(cr.t) > 0 ? 1 : -1) + 0.02;
          // the body follows the head
          let px = cr.x, py = cr.y;
          for (let k = 0; k < cr.seg.length; k += 2) { const sx = cr.seg[k] - px, sy = cr.seg[k + 1] - py, sl = Math.hypot(sx, sy) || 1; if (sl > 14) { cr.seg[k] = px + sx / sl * 14; cr.seg[k + 1] = py + sy / sl * 14; } px = cr.seg[k]; py = cr.seg[k + 1]; }
        } else if (cr.k === 'turret') {
          const see = alive && d < 760 && los(cr.x, cr.y, c.x, c.y, true);
          if (see) { let da = Math.atan2(dy, dx) - cr.a; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU; cr.a += clamp(da, -2.2 * dt, 2.2 * dt); }
          if (cr.burst > 0) {
            cr.charge -= dt;
            if (cr.charge <= 0) { cr.charge = 0.13; cr.burst--; fireBullet(1, cr.x + Math.cos(cr.a) * 20, cr.y + Math.sin(cr.a) * 20, Math.cos(cr.a) * 540, Math.sin(cr.a) * 540, 1.6); if (onScreen(cr.x, cr.y)) tone({ type: 'square', f: 700, f2: 240, dur: 0.07, vol: 0.07 }); }
          } else if (cr.charge > 0) { cr.charge -= dt; if (cr.charge <= 0) { cr.burst = 3; cr.charge = 0.01; cr.cd = 2.3; } }
          else if (see && cr.cd <= 0) cr.charge = 0.6;
        } else if (cr.k === 'crawl') {
          // walks the floor after the nearest survivor, or patrols
          if (cr.prey) {
            if (cr.prey.st !== 0) { cr.prey.grab = null; cr.prey = null; }
            else { cr.chew += dt; if (cr.chew > 8) { const s = cr.prey; cr.prey = null; s.grab = null; loseSurvivor(s, 'Dragged off by a crawler'); } continue; }
          }
          let tgt = null, bd = 620;
          for (const s of survivors) if (s.st === 0 && !s.grab) { const sd = Math.abs(s.x - cr.x) + Math.abs(s.y - cr.y) * 2; if (sd < bd) { bd = sd; tgt = s; } }
          if (tgt) { cr.dir = tgt.x > cr.x ? 1 : -1; if (Math.abs(tgt.x - cr.x) < 16 && Math.abs(tgt.y - cr.y) < 30) { cr.prey = tgt; tgt.grab = cr; cr.chew = 0; if (!demo) { note('CRAWLER ON A SURVIVOR'); sfx.alarm(); } continue; } }
          const sp = (tgt ? 62 : 36) + g.zi * 8, nx = cr.x + cr.dir * sp * dt;
          if (matAt(cr.x, cr.y + 2) < HARD) { cr.vy = Math.min(500, cr.vy + 900 * dt); cr.y += cr.vy * dt; if (matAt(cr.x, cr.y) >= HARD) { cr.y = Math.floor(cr.y / CELL) * CELL; cr.vy = 0; } }
          else {
            cr.vy = 0;
            if (matAt(nx + cr.dir * 10, cr.y - 6) >= HARD) { if (matAt(nx + cr.dir * 10, cr.y - 30) < HARD && matAt(cr.x, cr.y - 40) < HARD) { cr.y -= CELL; cr.x = nx; } else if (!tgt || cr.cd < -1.5) { cr.dir = -cr.dir; cr.cd = 0; } }
            else if (!tgt && matAt(nx + cr.dir * 8, cr.y + 40) < HARD) cr.dir = -cr.dir;
            else cr.x = nx;
          }
        }
      }
      // crushers: wait, slam, hold, lift
      for (const z of crushers) {
        z.t += dt;
        if (z.st === 0) { if (z.t > 1.5) { z.st = 1; z.t = 0; z.vy = 0; } }
        else if (z.st === 1) {
          z.vy += 2600 * dt; z.y += z.vy * dt;
          if (matAt(z.x, z.y + z.h / 2 + 4) >= HARD || z.y - z.y0 > TPX * 9) { z.y = Math.floor((z.y + z.h / 2 + 4) / CELL) * CELL - z.h / 2 - 1; z.st = 2; z.t = 0; if (onScreen(z.x, z.y, 200)) { fx.shake(0.3); sfx.bump(); rumble(0.7, 0.3, 140); burst(PK_PUFF, z.x, z.y + z.h / 2, 5, 120, 0.6, 20, C_DUST, 0, 1.5); burst(PK_SPARK, z.x, z.y + z.h / 2, 8, 300, 0.3, 3, C_PALE, 200, 2); } }
        } else if (z.st === 2) { if (z.t > 0.55) { z.st = 3; } }
        else { z.y -= 150 * dt; if (z.y <= z.y0) { z.y = z.y0; z.st = 0; z.t = 0; } }
        if (alive && Math.abs(c.x - z.x) < z.w / 2 + c.r && Math.abs(c.y - z.y) < z.h / 2 + c.r) {
          if (z.st === 1) { hurt(42, 'crush'); c.vy = 500; c.y = z.y + z.h / 2 + c.r + 2; }
          else if (c.y > z.y) { c.y = z.y + z.h / 2 + c.r + 1; c.vy = Math.max(c.vy, 60); } else { c.y = z.y - z.h / 2 - c.r - 1; c.vy = Math.min(c.vy, z.st === 3 ? -150 : 0); }
        }
      }
      for (const s of switches) { s.cd -= dt; s.flash = Math.max(0, s.flash - dt * 2); }
      for (const gt of sim.gates) {
        gt.flash = Math.max(0, gt.flash - dt * 2);
        if (gt.timed) { gt.t += dt; const ph = gt.t % 6; setGate(gt, ph > 3.4); }
      }
      // hostile fluid in flight
      if (alive) for (let n = drops.n - 1; n >= 0; n--) {
        if (drops.own[n]) continue;
        if (Math.abs(drops.x[n] - c.x) < 17 && Math.abs(drops.y[n] - c.y) < 17) {
          const m = drops.m[n]; killDrop(n);
          if (c.shieldT > 0) continue;
          if (m === LAVA) { c.heat += 0.3; hurt(6, 'slag'); } else if (m === COOL) { c.heat -= 0.4; hurt(3, 'cold'); } else hurt(6, 'tide');
        }
      }
    }

    /* ----- the three bosses: each is undone by the fluids, then finished with the cutter ----- */
    function lob(x, y, tx, ty, n, m, spread) {
      const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy), T = clamp(d / 440, 0.55, 1.5);
      for (let k = 0; k < n; k++) addDrop(x, y, dx / T + rand(-spread, spread), dy / T - 0.5 * 780 * T + rand(-spread, spread), m, 1.35, 0);
    }
    function summon(n, x, y) {
      for (let k = 0; k < n; k++) creatures.push({ k: 'bat', x: x + rand(-60, 60), y: y + rand(-30, 30), hx: x, hy: y, vx: 0, vy: 0, hp: 2 + g.zi, r: 13, t: Math.random() * 9, cd: 0, flash: 0, frozen: 0, awake: true });
    }
    function bossDown(b) {
      b.dead = true; b.dieT = 0; g.score += 3000; hush();
      fx.flash('#fff', 0.5); fx.hitstop(0.12); banner(b.name, 'DESTROYED', '#ffe9a8', 3);
      if (!demo) AG.audio.music.play(g.zone.track);
      say(b.kind === 'kiln' ? 'magma-boss1' : b.kind === 'hoar' ? 'magma-boss2' : 'magma-end1');
      for (const cr of creatures) cr.hp = 0;
      checkQuota();
    }
    function makeBoss(kind, x, y) {
      const b = { kind, x, y, hx: x, hy: y, hp: 1, max: 1, dead: false, dieT: 0, t: 0, cd: 2.5, flash: 0, open: 0, quench: 0, phase: 0, r: 60, name: '', vents: null, gov: null, pulse: -1, regrow: 5, growing: 0, snap: 7, sluiceT: 0, leg: 0 };
      const c = craft;
      const douse = (px, py, rad, per) => {   // water against something hot: take the cells and the spray, return how much
        let n = takeFluid(px, py, rad / CELL + 1.2, WATER, 8);
        for (let k = drops.n - 1; k >= 0; k--) if (drops.m[k] === WATER && Math.abs(drops.x[k] - px) < rad && Math.abs(drops.y[k] - py) < rad) { killDrop(k); n++; }
        if (n && P.n < PMAX - 60) { for (let k = 0; k < Math.min(n, 3); k++) part(PK_PUFF, px + rand(-rad, rad) * 0.7, py - rand(0, rad), rand(-30, 30), rand(-110, -50), rand(0.7, 1.2), rand(18, 30), C_STEAM, -40, 0.8); if (g.hissT <= 0) { g.hissT = 0.1; noise({ type: 'highpass', f: 2600, f2: 5600, dur: 0.2, vol: 0.09 }); } }
        return n * per;
      };
      if (kind === 'kiln') {
        b.name = 'THE KILN MOTHER'; b.max = b.hp = 64; b.r = 72; b.y = floorBelow(x, y) - 54;
        b.touches = (px, py, r) => { const dx = (px - b.x) / 1.3, dy = py - b.y; return dx * dx + dy * dy < (b.r * 0.8 + r) * (b.r * 0.8 + r); };
        b.shot = bl => {
          if (!b.touches(bl.x, bl.y, 0)) return false;
          if (b.open > 0) { b.hp--; b.flash = 0.1; part(PK_SPARK, bl.x, bl.y, rand(-200, 200), rand(-260, -60), 0.3, 4, C_PALE, 300, 2); }
          else { part(PK_EMBER, bl.x, bl.y, rand(-90, 90), rand(-160, -40), 0.4, 3, C_AMBER, 200, 1); popupOnce('douse', b.x, b.y - 90, 'MOLTEN SHELL: DOUSE IT WITH WATER'); }
          return true;
        };
        b.blast = (px, py) => { if (b.open > 0 && Math.hypot(px - b.x, py - b.y) < 170) { b.hp -= 5; b.flash = 0.15; } };
        b.step = dt => {
          if (b.open <= 0) {
            b.quench = Math.max(0, b.quench + douse(b.x, b.y - 6, b.r, 0.0125) - 0.025 * dt);
            if (b.quench >= 1) { b.open = 7.5; b.quench = 0; fx.shake(0.3); note('SHELL SET: CUT IT OPEN'); say('magma-quench', true); sfx.power(); burst(PK_PUFF, b.x, b.y - 30, 16, 200, 1.4, 40, C_STEAM, -50, 1); }
          } else { b.open -= dt; if (b.open <= 0) { burst(PK_EMBER, b.x, b.y, 20, 300, 0.8, 5, C_ORANGE, 100, 1); sfx.boom(); } }
          takeFluid(b.x, b.y, b.r / CELL + 3, LAVA, 3);
          const sp = b.open > 0 ? 0 : 40 + b.phase * 16, tx = clamp(c.x, b.hx - 620, b.hx + 620), dir = Math.abs(tx - b.x) < 30 ? 0 : tx > b.x ? 1 : -1;
          if (dir && matAt(b.x + dir * (b.r + 30), b.y) < HARD) { b.x += dir * sp * dt; b.leg += sp * dt * 0.05; }
          b.cd -= dt;
          if (b.cd <= 0 && b.open <= 0 && c.dead <= 0) { b.cd = 3.1 - b.phase * 0.55; lob(b.x, b.y - 50, c.x, c.y, 3 + b.phase, LAVA, 60); if (onScreen(b.x, b.y)) { tone({ type: 'sawtooth', f: 140, f2: 60, dur: 0.3, vol: 0.16 }); fx.shake(0.12); } }
          const ph = b.hp < b.max * 0.34 ? 2 : b.hp < b.max * 0.67 ? 1 : 0;
          if (ph > b.phase) { b.phase = ph; summon(2, b.hx, b.hy - 380); fx.shake(0.4); sfx.alarm(); }
          const d = Math.hypot(c.x - b.x, c.y - b.y);
          if (b.open <= 0 && d < b.r + 110 && c.shieldT <= 0) c.heat += 0.3 * dt;
          if (c.dead <= 0 && b.touches(c.x, c.y, c.r)) { if (b.open <= 0) hurt(22 * dt + 2, 'boss'); c.vx += (c.x - b.x) / d * 900 * dt; c.vy += (c.y - b.y) / d * 900 * dt - 300 * dt; }
        };
      } else if (kind === 'hoar') {
        b.name = 'THE HOARFATHER'; b.max = b.hp = 150; b.r = 38;
        const SR = 9.6;
        fillDisc(x, y, SR, ICE); fillDisc(x, y, 4.2, EMPTY, q => q === ICE);
        b.touches = (px, py, r) => Math.hypot(px - b.x, py - b.y) < b.r + r;
        b.shot = bl => { if (!b.touches(bl.x, bl.y, 0)) return false; b.hp--; b.flash = 0.1; part(PK_SPARK, bl.x, bl.y, rand(-200, 200), rand(-200, 200), 0.3, 4, C_FROST, 0, 2); return true; };
        b.blast = (px, py) => { if (Math.hypot(px - b.x, py - b.y) < 150) { b.hp -= 3; b.flash = 0.15; } };
        b.step = dt => {
          b.regrow -= dt;
          if (b.regrow <= 0) { b.growing = 2.6; b.regrow = 7.5 - b.phase; if (onScreen(b.x, b.y)) tone({ type: 'sine', f: 1800, f2: 600, dur: 0.6, vol: 0.1 }); }
          if (b.growing > 0) {
            b.growing -= dt;
            for (let k = 0; k < 22; k++) {
              const a = Math.random() * TAU, rr = (4.4 + Math.random() * (SR - 4.4)) * CELL, px = b.x + Math.cos(a) * rr, py = b.y + Math.sin(a) * rr, gx = Math.floor(px / CELL), gy = Math.floor(py / CELL);
              if (gx < 1 || gy < 1 || gx >= GW - 1 || gy >= GH - 1 || Math.hypot(px - c.x, py - c.y) < 40) continue;
              const q = mat[gy * GW + gx];
              if (q === EMPTY || q === WATER || q === CRUST || q === COOL) setCell(gx, gy, ICE);
            }
          }
          b.cd -= dt;
          if (b.cd <= 0 && c.dead <= 0) {
            b.cd = 2.5 - b.phase * 0.4;
            const a0 = Math.atan2(c.y - b.y, c.x - b.x), n = 5 + b.phase * 2;
            for (let k = 0; k < n; k++) { const a = a0 + (k - (n - 1) / 2) * 0.16; fireBullet(2, b.x + Math.cos(a) * (SR * CELL + 10), b.y + Math.sin(a) * (SR * CELL + 10), Math.cos(a) * 430, Math.sin(a) * 430, 2.2); }
            if (onScreen(b.x, b.y)) tone({ type: 'triangle', f: 2200, f2: 900, dur: 0.14, vol: 0.09 });
          }
          b.snap -= dt;
          if (b.snap <= 0) { b.snap = 11 - b.phase; b.pulse = 0; if (onScreen(b.x, b.y)) { noise({ type: 'highpass', f: 800, f2: 4000, dur: 0.7, vol: 0.16 }); fx.shake(0.2); } }
          if (b.pulse >= 0) {
            const r0 = b.pulse * 560; b.pulse += dt * 0.95; const r1 = b.pulse * 560, d = Math.hypot(c.x - b.x, c.y - b.y);
            if (d >= r0 && d < r1 && c.shieldT <= 0 && c.dead <= 0) { c.heat -= 0.5; hurt(4, 'cold'); burst(PK_PUFF, c.x, c.y, 6, 80, 0.7, 18, C_FROST, 0, 1); }
            if (b.pulse > 1.15) b.pulse = -1;
          }
          const ph = b.hp < b.max * 0.34 ? 2 : b.hp < b.max * 0.67 ? 1 : 0;
          if (ph > b.phase) { b.phase = ph; summon(2, b.x, b.y + 260); sfx.alarm(); b.regrow = 0.5; }
        };
      } else {
        b.name = 'THE CRUCIBLE ENGINE'; b.max = b.hp = 3 * 18 + 70; b.r = 46;
        const top = floorBelow(x, y);
        b.y = top - 46; b.vents = [];
        for (let k = -1; k <= 1; k++) { const vx = x + k * 8 * TPX, vy = floorBelow(vx, y) - 26; b.vents.push({ x: vx, y: vy, heat: 1, hp: 18, open: 0, flare: 0, dead: false, cd: 2 + (k + 1) * 0.9, flash: 0 }); }
        b.gov = { x, y: top - 150, hp: 70, cd: 3, burst: 0, bt: 0 };
        const ventsLeft = () => { let n = 0; for (const v of b.vents) if (!v.dead) n++; return n; };
        b.touches = (px, py, r) => { for (const v of b.vents) if (Math.hypot(px - v.x, py - v.y) < 30 + r) return true; return Math.hypot(px - b.gov.x, py - b.gov.y) < b.r + r; };
        b.shot = bl => {
          for (const v of b.vents) if (Math.abs(bl.x - v.x) < 32 && Math.abs(bl.y - v.y) < 30) {
            if (v.dead) return true;
            if (v.open > 0) { v.hp--; v.flash = 0.1; b.hp--; part(PK_SPARK, bl.x, bl.y, rand(-200, 200), rand(-260, -60), 0.3, 4, C_PALE, 300, 2); if (v.hp <= 0) { v.dead = true; boom(v.x, v.y, 90, true); note(ventsLeft() ? 'VENT DEAD: THE ENGINE REROUTES. ' + ventsLeft() + ' TO GO' : 'GOVERNOR EXPOSED'); for (const w of b.vents) if (!w.dead) { w.open = 0; w.heat = 1; w.flare = 6; } } }
            else { part(PK_EMBER, bl.x, bl.y, rand(-90, 90), rand(-160, -40), 0.4, 3, C_AMBER, 200, 1); popupOnce('vent', v.x, v.y - 60, 'BURNING VENT: FLOOD IT'); }
            return true;
          }
          if (Math.hypot(bl.x - b.gov.x, bl.y - b.gov.y) < b.r) {
            if (ventsLeft() === 0) { b.gov.hp--; b.hp--; b.flash = 0.1; part(PK_SPARK, bl.x, bl.y, rand(-200, 200), rand(-200, 200), 0.3, 4, C_PALE, 200, 2); if (b.gov.hp <= 0) b.hp = 0; }
            else { part(PK_SPARK, bl.x, bl.y, rand(-120, 120), rand(-120, 120), 0.2, 3, C_CYAN, 0, 3); popupOnce('gov', b.gov.x, b.gov.y - 70, 'ARMOURED: KILL THE VENTS FIRST'); }
            return true;
          }
          return false;
        };
        b.blast = (px, py) => { for (const v of b.vents) if (!v.dead && v.open > 0 && Math.hypot(px - v.x, py - v.y) < 140) { v.hp -= 4; b.hp -= 4; if (v.hp <= 0) { v.dead = true; boom(v.x, v.y, 90, true); } } };
        b.onSwitch = s => { if (s.gate && s.gate.open) { b.sluiceT = 3.4; s.cd = 24; note('SLUICE OPEN'); say('magma-sluice', true); } };
        b.step = dt => {
          if (b.sluiceT > 0) { b.sluiceT -= dt; if (b.sluiceT <= 0) { for (const s of switches) if (s.gate) setGate(s.gate, false); note('THE ENGINE RESEALS THE SLUICE'); } }
          for (const v of b.vents) {
            v.flash = Math.max(0, v.flash - dt);
            if (v.dead) { if ((tick & 15) === 0 && onScreen(v.x, v.y)) part(PK_PUFF, v.x, v.y - 20, rand(-10, 10), -50, 1.4, 22, C_SMOKE, -20, 0.6); continue; }
            if (v.open > 0) { v.open -= dt; if (v.open <= 0) { v.heat = 1; burst(PK_EMBER, v.x, v.y, 10, 240, 0.6, 4, C_ORANGE, 100, 1); } continue; }
            if (v.flare > 0) { v.flare -= dt; v.heat = 1; if ((tick & 1) === 0 && P.n < PMAX - 80) part(PK_EMBER, v.x + rand(-10, 10), v.y - 26, rand(-90, 90), rand(-420, -200), 0.7, 5, C_PALE, 200, 1); }
            else v.heat = Math.min(1, v.heat - douse(v.x, v.y - 8, 40, 0.012) + 0.03 * dt);
            if (v.heat <= 0) { v.open = 7; note('VENT CHOKED: BREAK THE CORE'); say('magma-quench', true); sfx.power(); continue; }
            v.cd -= dt;
            if (v.cd <= 0 && c.dead <= 0) { v.cd = 3.6 - (3 - ventsLeft()) * 0.5; lob(v.x, v.y - 30, c.x, c.y, 3, LAVA, 70); if (onScreen(v.x, v.y)) tone({ type: 'sawtooth', f: 160, f2: 70, dur: 0.22, vol: 0.12 }); }
            if ((tick & 3) === 0 && P.n < PMAX - 80) part(PK_EMBER, v.x + rand(-12, 12), v.y - 24, rand(-30, 30), rand(-260, -120), 0.6, 4, Math.random() < 0.4 ? C_PALE : C_ORANGE, -60, 0.6);
          }
          takeFluid(b.x, top - 20, 30, LAVA, 2);
          const gv = b.gov;
          gv.cd -= dt;
          if (gv.burst > 0) { gv.bt -= dt; if (gv.bt <= 0) { gv.bt = 0.14; gv.burst--; const a = Math.atan2(c.y - gv.y, c.x - gv.x); fireBullet(1, gv.x + Math.cos(a) * 50, gv.y + Math.sin(a) * 50, Math.cos(a) * 520, Math.sin(a) * 520, 2); } }
          else if (gv.cd <= 0 && c.dead <= 0 && los(gv.x, gv.y - 50, c.x, c.y)) { gv.cd = 3.2 - (3 - ventsLeft()) * 0.4; gv.burst = 3; }
          if (c.dead <= 0 && b.touches(c.x, c.y, c.r)) { const d = Math.hypot(c.x - gv.x, c.y - gv.y) || 1; c.vx += (c.x - gv.x) / d * 700 * dt; c.vy -= 500 * dt; hurt(8 * dt, 'boss'); }
        };
      }
      return b;
    }
    function stepBoss(dt) {
      const b = g.boss; if (!b) return;
      b.t += dt; b.flash = Math.max(0, b.flash - dt);
      if (b.dead) {
        if (b.dieT < 2.4) { b.dieT += dt; if ((tick & 7) === 0) boom(b.x + rand(-90, 90), b.y + rand(-70, 50), 70, Math.random() < 0.3); }
        return;
      }
      b.step(dt);
      if (b.hp <= 0) bossDown(b);
    }

    /* ----- winning, losing, moving on ----- */
    function win() { if (g.won) return; g.won = true; g.endT = 1.5; sfx.clear(); fx.flash('#9ff0c8', 0.25); banner('CAVERN CLEAR', g.saved + ' OF ' + g.total + ' BROUGHT HOME', '#9ff0c8', 2); tether.on = false; }
    function finishLevel() {
      const c = sv.cav[g.li], L = g.L;
      const stars = [g.saved === g.total ? 1 : 0, g.time <= L.par ? 1 : 0, (g.gemsGot >= g.gemsMax && (!g.hasRelic || g.relicGot)) ? 1 : 0];
      const timeBonus = Math.max(0, Math.round((L.par - g.time) * 10)), clean = (g.lost === 0 ? 500 : 0) + (g.deaths === 0 ? 500 : 0);
      g.score += timeBonus + clean + (stars[0] + stars[1] + stars[2]) * 300;
      let fresh = 0; for (let k = 0; k < 3; k++) if (stars[k] && !c.stars[k]) fresh++;
      const glass = g.gemsGot * 3 + g.saved + (g.relicGot ? 6 : 0) + ((g.shards | 0) >> 1) + (c.done ? 0 : 4) + fresh * 2;
      const lvScore = g.score - g.levelStart;
      g.result = { stars, timeBonus, clean, glass, time: g.time, saved: g.saved, total: g.total, gems: g.gemsGot, gemsMax: g.gemsMax, relic: g.relicGot, hasRelic: g.hasRelic, first: !c.done, score: lvScore, best: Math.max(c.best, lvScore), kills: g.kills, deaths: g.deaths };
      g.sessionSaved += g.saved; g.sessionCav++;
      if (demo) { g.over = true; return; }
      c.done = 1; for (let k = 0; k < 3; k++) if (stars[k]) c.stars[k] = 1;
      c.saved = Math.max(c.saved, g.saved); c.total = g.total; c.gems = Math.max(c.gems, g.gemsGot); c.gemsMax = g.gemsMax; if (g.relicGot) c.relic = 1;
      c.best = Math.max(c.best, lvScore); c.time = c.time ? Math.min(c.time, Math.round(g.time)) : Math.round(g.time);
      sv.glass += glass; save();
      g.sayQ.length = 0; if (g.sub.id === 'magma-exit') hush();   // cavern chatter that no longer applies
      g.mode = 'results'; g.menu = 0; g.menuT = 0;
    }
    function launch(li) {
      li = clamp(li, 0, LEVELS.length - 1);
      const zi = Math.floor(li / 5);
      if (!demo && zi > 0 && li % 5 === 0 && !sv.seen['z' + zi]) {
        sv.seen['z' + zi] = 1; save();
        g.story = { kind: 'zone', zi, lines: zi === 1 ? ['magma-z2', 'magma-z2b'] : ['magma-z3', 'magma-z3b'], t: 0, then: li, i: -1 };
        g.mode = 'story'; g.menuT = 0; hush(); AG.audio.music.play(ZONES[zi].track);
        return;
      }
      startLevel(li);
    }

    /* ----- one fixed step of play ----- */
    const STEP = 1 / 60, NOHIT = {}, ctl2 = { mx: 0, my: 0, rx: 0, ry: 0, lt: 0, rt: 0, pad: null, hit: NOHIT };
    function stepPlay(dt, ctl) {
      g.time += g.won || g.endT > 0 ? 0 : dt;
      g.hissT -= dt; g.boomT -= dt; g.sizzleT -= dt;
      if (!g.won) stepCraft(dt, ctl); else { craft.vx *= 0.9; craft.vy *= 0.9; craft.thrust = 0; sim.magOn = false; }
      simStep(); stepDrops(dt); drainEvents();
      stepBullets(dt); stepCharges(dt); stepSurvivors(dt); stepCreatures(dt); stepBoss(dt);
      ambient(); stepParts(dt);
      camTarget(camT);
      const k = 1 - Math.exp(-5.5 * dt); g.camX += (camT.x - g.camX) * k; g.camY += (camT.y - g.camY) * k;
      if (exit.on) exit.open += ((g.exitOpen ? 1 : 0) - exit.open) * Math.min(1, dt * 3);
      if (g.endT > 0) {
        g.endT -= dt;
        if (g.endT <= 0) {
          if (g.won) finishLevel();
          else if (demo) g.over = true;
          else { g.score = g.levelStart; g.mode = 'fail'; g.menu = 0; g.menuT = 0; hush(); say('magma-fail'); sfx.over(); }
        }
      }
      if (demo && g.time > 170) g.over = true;
    }

    /* ----- the scripted player: flies the attract mode, and proves every cavern can be finished ----- */
    const NW_MAX = (MAXW >> 1) + 1, NH_MAX = (MAXH >> 1) + 1;
    const nCost = new Float32Array(NW_MAX * NH_MAX), nDist = new Float32Array(NW_MAX * NH_MAX), nPrev = new Int32Array(NW_MAX * NH_MAX), nFlag = new Uint8Array(NW_MAX * NH_MAX);
    const heap = new Int32Array(NW_MAX * NH_MAX * 4), heapD = new Float32Array(NW_MAX * NH_MAX * 4);
    let NW = 0, NH = 0, heapN = 0;
    const F_DIG = 1, F_LAVA = 2, F_ICE = 4, F_PLUG = 8, F_GATE = 16, F_WATER = 32, F_FERRO = 64, F_WARM = 128;
    const bot = { warming: false, rush: 0, wasFill: false, goalD: 0, bossT: null, planT: 0, path: [], goal: null, kind: '', hint: 0, hintT: 0, hintWait: 0, stuckT: 0, sx: 0, sy: 0, jig: 0, jx: 0, jy: 0, aimX: 0, aimY: 0, fire: false, tool: '', use: false, useHit: false, wait: 0, orbit: 0, chargeT: 0, grabT: 0, shield: false, fill: false, lastGoalD: 0 };
    function heapPush(i, d) { let n = heapN++; while (n > 0) { const p = (n - 1) >> 1; if (heapD[p] <= d) break; heap[n] = heap[p]; heapD[n] = heapD[p]; n = p; } heap[n] = i; heapD[n] = d; }
    function heapPop() {
      const top = heap[0], li = heap[--heapN], ld = heapD[heapN];
      let n = 0;
      for (;;) { let k = n * 2 + 1; if (k >= heapN) break; if (k + 1 < heapN && heapD[k + 1] < heapD[k]) k++; if (heapD[k] >= ld) break; heap[n] = heap[k]; heapD[n] = heapD[k]; n = k; }
      heap[n] = li; heapD[n] = ld;
      return top;
    }
    const hasTool = id => g.tools.some(t => t.id === id);
    function navBuild() {
      NW = (GW - 1) >> 1; NH = (GH - 1) >> 1;
      const charges = hasTool('charge');
      for (let ny = 0; ny < NH; ny++) for (let nx = 0; nx < NW; nx++) {
        const cx = nx * 2 + 1, cy = ny * 2 + 1, ni = ny * NW + nx;
        let cost = 1, flag = 0, block = false;
        if (cx < 2 || cy < 2 || cx >= GW - 2 || cy >= GH - 2) block = true;
        else for (let dy = -1; dy <= 1 && !block; dy++) for (let dx = -1; dx <= 1; dx++) {
          const m = mat[(cy + dy) * GW + cx + dx];
          if (m === EMPTY) continue;
          if (m === HARD || m === METAL) { block = true; break; }
          if (m === SOFT) { cost += 0.7; flag |= F_DIG; } else if (m === CRUST) { cost += 0.9; flag |= F_DIG; }
          else if (m === LAVA) { cost += 60; flag |= F_LAVA; } else if (m === WATER) { flag |= F_WATER; }
          else if (m === ICE) { if (charges) { cost += 5; flag |= F_ICE; } else { block = true; break; } }
          else if (m === PLUG) { cost += 5; flag |= F_PLUG; } else if (m === GATE) { cost += 7; flag |= F_GATE; }
          else if (m === FERRO) { cost += 1.5; flag |= F_FERRO; } else if (m === FIRE) cost += 12; else if (m === COOL) cost += 4;
        }
        nCost[ni] = block ? 0 : cost; nFlag[ni] = block ? 0 : flag;
      }
      // keep off the walls where there is room, and well away from open lava
      for (let ny = 1; ny < NH - 1; ny++) for (let nx = 1; nx < NW - 1; nx++) {
        const ni = ny * NW + nx; if (!nCost[ni]) continue;
        if (!nCost[ni - 1] || !nCost[ni + 1] || !nCost[ni - NW] || !nCost[ni + NW]) nCost[ni] += 1.6;
        if (!(nFlag[ni] & F_LAVA)) { let hot = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const q = ni + dy * NW + dx; if (q >= 0 && q < NW * NH && (nFlag[q] & F_LAVA)) hot++; } if (hot) { nCost[ni] += Math.min(14, hot * 1.4); nFlag[ni] |= F_WARM; } }
      }
    }
    function navFlood(sx, sy) {
      const n = NW * NH; for (let i = 0; i < n; i++) { nDist[i] = 1e9; nPrev[i] = -1; }
      let s = clamp(Math.floor(sy / (CELL * 2)), 0, NH - 1) * NW + clamp(Math.floor(sx / (CELL * 2)), 0, NW - 1);
      if (!nCost[s]) { let best = -1, bd = 1e9; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const q = s + dy * NW + dx; if (q >= 0 && q < n && nCost[q] && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = q; } } if (best < 0) return -1; s = best; }
      heapN = 0; nDist[s] = 0; heapPush(s, 0);
      while (heapN) {
        const d = heapD[0], i = heapPop();
        if (d > nDist[i]) continue;
        const x = i % NW, y = (i / NW) | 0;
        for (let k = 0; k < 8; k++) {
          const dx = k === 0 || k === 4 || k === 6 ? 1 : k === 1 || k === 5 || k === 7 ? -1 : 0, dy = k === 2 || k === 4 || k === 5 ? 1 : k === 3 || k === 6 || k === 7 ? -1 : 0;
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= NW || ny >= NH) continue;
          const q = ny * NW + nx, cq = nCost[q]; if (!cq) continue;
          if (k >= 4 && (!nCost[i + dx] || !nCost[i + dy * NW])) continue;
          const nd = d + cq * (k >= 4 ? 1.41 : 1);
          if (nd < nDist[q]) { nDist[q] = nd; nPrev[q] = i; heapPush(q, nd); }
        }
      }
      return s;
    }
    const nodeX = i => ((i % NW) * 2 + 1.5) * CELL, nodeY = i => (((i / NW) | 0) * 2 + 1.5) * CELL;
    /* cheapest node from which (x, y) can be seen within r */
    function navNear(x, y, r, needLos) {
      const nr = Math.ceil(r / (CELL * 2)), cx = Math.floor(x / (CELL * 2)), cy = Math.floor(y / (CELL * 2));
      let best = -1, bd = 1e9;
      for (let dy = -nr; dy <= nr; dy++) for (let dx = -nr; dx <= nr; dx++) {
        const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= NW || ny >= NH) continue;
        const q = ny * NW + nx; if (nDist[q] >= bd || !nCost[q] || (nFlag[q] & F_LAVA)) continue;
        const px = nodeX(q), py = nodeY(q); if (Math.hypot(px - x, py - y) > r) continue;
        if (needLos && !los(px, py, x, y)) continue;
        bd = nDist[q]; best = q;
      }
      return best;
    }
    function navPath(goal) { bot.path.length = 0; for (let i = goal, n = 0; i >= 0 && n < 4000; i = nPrev[i], n++) bot.path.push(i); bot.path.reverse(); }
    function botPlan() {
      const c = craft, b = bot;
      navBuild();
      if (navFlood(c.x, c.y) < 0) { b.path.length = 0; b.kind = ''; return; }
      b.kind = ''; b.goal = null; b.fill = false;
      const range = (250 + 55 * up('line')) * 0.8;
      const pick = (kind, node, goal) => { if (node < 0) return false; b.kind = kind; b.goal = goal; navPath(node); b.goalD = nDist[node]; return true; };
      // a boss comes first
      const boss = g.boss && !g.boss.dead ? g.boss : null;
      if (boss) {
        let T = boss, wet = boss.kind !== 'hoar';
        if (boss.kind === 'engine') { T = boss.gov; for (const v of boss.vents) if (!v.dead) { T = v; break; } if (T === boss.gov) wet = false; }
        b.bossT = T;
        if (boss.kind === 'engine' && wet) { for (const s of switches) if (s.cd <= 0 && s.gate && !s.gate.open && boss.sluiceT <= 0 && T.open <= 0) { if (pick('switch', navNear(s.x, s.y, 300, true), s)) return; } }
        if (wet && (T.open || 0) <= 0 && hasTool('spray') && (c.tank < 14 || (b.wasFill && c.tank < c.tankMax * 0.9))) {
          let best = -1, bd = 1e9; for (let i = 0, n = NW * NH; i < n; i++) if ((nFlag[i] & F_WATER) && nDist[i] < bd) { bd = nDist[i]; best = i; }
          if (best >= 0) { b.fill = true; b.wasFill = true; pick('water', best, null); return; }
        }
        b.wasFill = false;
        // hold off to one side with a clear line
        b.orbit += 0.5;
        let best = -1, bd = 1e9;
        for (let k = 0; k < 10; k++) {
          const a = -Math.PI * (0.12 + 0.76 * ((k + b.orbit * 0.37) % 10) / 10), rr = boss.kind === 'hoar' ? 330 : 250, px = T.x + Math.cos(a) * rr, py = T.y + Math.sin(a) * rr * (boss.kind === 'hoar' ? -1 : 1);
          const q = navNear(px, py, 60, false); if (q < 0 || !los(nodeX(q), nodeY(q), T.x, T.y - 10)) continue;
          const sc = nDist[q] + (nFlag[q] & F_WARM ? 30 : 0) + k * 2; if (sc < bd) { bd = sc; best = q; }
        }
        if (best < 0) best = navNear(T.x, T.y, 420, false);
        if (pick('boss', best, T)) return;
      }
      // too hot or too cold: find relief first
      if (c.heat > 0.78 && g.zi !== 1) { let best = -1, bd = 400; for (let i = 0, n = NW * NH; i < n; i++) if ((nFlag[i] & F_WATER) && nDist[i] < bd) { bd = nDist[i]; best = i; } if (best >= 0 && pick('water', best, null)) return; }
      if (c.heat < -0.62) bot.warming = true; else if (c.heat > -0.22) bot.warming = false;
      if (bot.warming) { let best = -1, bd = 1e9; for (const l of lamps) if (l.kind === 1) { let q = navNear(l.x, l.y, 70, false); if (q < 0) q = navNear(l.x, l.y, 110, false); if (q >= 0 && nDist[q] < bd) { bd = nDist[q]; best = q; } } if (pad.on) { const q = navNear(pad.x, pad.y - 40, 80, false); if (q >= 0 && nDist[q] < bd) { bd = nDist[q]; best = q; } } if (best >= 0 && pick('warm', best, null)) return; }
      // first-move hints (a dam to crack before anything else)
      const hints = g.L.hints || [];
      if (b.hint < hints.length && hints[b.hint].first && marks[hints[b.hint].at]) { const m = marks[hints[b.hint].at]; if (pick('hint', navNear(m.x, m.y, 40, false), hints[b.hint])) return; }
      // survivors: the cheapest one to reach
      let sBest = -1, sD = 1e9, sT = null, waiting = 0;
      for (const s of survivors) if (s.st === 0) { waiting++; const q = navNear(s.x, s.y - 14, range, true); if (q >= 0 && nDist[q] < sD) { sD = nDist[q]; sBest = q; sT = s; } }
      const padQ = pad.on ? navNear(pad.x, pad.y - 46, 70, false) : -1;
      if (c.aboard >= c.cap || (c.aboard > 0 && (sBest < 0 || sD > 200))) { if (pick('pad', padQ, pad)) return; }
      if (sBest >= 0 && sD < 240 && c.aboard < c.cap) { pick('survivor', sBest, sT); return; }
      if (c.aboard > 0 && pick('pad', padQ, pad)) return;
      if (g.exitOpen && (waiting === 0 || sBest < 0 || sD >= 240)) { const q = navNear(exit.x, exit.y, 30, false); if (q >= 0 && nDist[q] < 240 && pick('exit', q, exit)) return; }
      // blocked: try the next hint, then accept a costly route
      if (b.hint < hints.length && marks[hints[b.hint].at]) { const m = marks[hints[b.hint].at]; if (pick('hint', navNear(m.x, m.y, 40, false), hints[b.hint])) return; }
      if (sBest >= 0 && c.aboard < c.cap) { pick('survivor', sBest, sT); return; }
      if (g.exitOpen) { const q = navNear(exit.x, exit.y, 30, false); if (pick('exit', q, exit)) return; }
      for (const p of pickups) if (p.st === 0 && p.kind < 2) { const q = navNear(p.x, p.y, 60, true); if (q >= 0 && nDist[q] < 160 && pick('gem', q, p)) return; }
      if (hints.length && b.hint >= hints.length) b.hint = 0;
    }
    function ai(ctl, dt) {
      dt = dt || STEP;
      if (g.mode !== 'play') { if (g.mode !== 'title' || demo) ctl.hit.a = ctl.pad.a = (g.menuT > 0.5); return; }
      const c = craft, b = bot;
      if (c.dead > 0 || g.won) return;
      b.planT -= dt;
      if (b.planT <= 0) { b.planT = 0.3; botPlan(); }
      let aimX = 0, aimY = 0, fire = false, use = false, tool = '', tx = c.x, ty = c.y, speed = 300, hold = false;
      const path = b.path;
      // how far along the path can we see and safely go?
      let look = -1, digAt = -1, lavaAt = -1, special = -1;
      let near = 0, nd = 1e9;
      for (let k = 0; k < Math.min(path.length, 12); k++) { const d = Math.hypot(nodeX(path[k]) - c.x, nodeY(path[k]) - c.y); if (d < nd) { nd = d; near = k; } }
      for (let k = near; k < Math.min(path.length, near + 9); k++) {
        const q = path[k], f = nFlag[q];
        // re-read the cells: the plan may be a few steps old
        let solid = false, lava = false; const cx = (q % NW) * 2 + 1, cy = ((q / NW) | 0) * 2 + 1;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const m = mat[(cy + dy) * GW + cx + dx]; if (m >= HARD) solid = true; else if (m === LAVA) lava = true; }
        if (solid) { if (f & (F_ICE | F_PLUG | F_GATE)) special = k; else digAt = k; break; }
        if (lava) { lavaAt = k; break; }
        if (k > near) { const qx = nodeX(q), qy = nodeY(q), ql = Math.hypot(qx - c.x, qy - c.y) || 1, ox = -(qy - c.y) / ql * 12, oy = (qx - c.x) / ql * 12; if (!los(c.x, c.y, qx, qy) || !los(c.x + ox, c.y + oy, qx + ox, qy + oy) || !los(c.x - ox, c.y - oy, qx - ox, qy - oy)) break; }
        look = k;
      }
      if (look < 0 && path.length) look = near;
      if (look >= 0) { tx = nodeX(path[look]); ty = nodeY(path[look]); }
      let atEnd = path.length && look >= path.length - 1 && Math.hypot(tx - c.x, ty - c.y) < 30;
      if (atEnd && b.kind === 'survivor' && b.goal && b.goal.st === 0 && !tether.on) { tx = b.goal.x; ty = b.goal.y - 30; atEnd = false; speed = 120; }
      if (digAt >= 0) { aimX = nodeX(path[digAt]) - c.x; aimY = nodeY(path[digAt]) - c.y; fire = true; speed = 150; }
      if (special >= 0) {
        const q = path[special], f = nFlag[q], px = nodeX(q), py = nodeY(q); aimX = px - c.x; aimY = py - c.y; speed = 120;
        if (f & F_ICE) {
          tool = 'charge'; b.chargeT -= dt;
          if (charges.length) { const ch = charges[0]; if (Math.hypot(ch.x - c.x, ch.y - c.y) > 130 || ch.t > 1.6) { if (ch.stuck || ch.t > 0.7) b.useHit = true; } else { tx = c.x - aimX; ty = c.y - aimY; speed = 260; } }
          else if (b.chargeT <= 0 && c.chargeCd <= 0 && los(c.x, c.y, px - aimX * 0.08, py - aimY * 0.08)) { b.useHit = true; b.chargeT = 0.5; }
        } else if (f & F_GATE) {
          let sw0 = null, bd = 1e9; for (const s of switches) if (s.gate && !s.gate.timed) { const d = Math.hypot(s.gate.x - px, s.gate.y - py); if (d < bd) { bd = d; sw0 = s; } }
          if (sw0 && bd < 200) { const q2 = navNear(sw0.x, sw0.y, 320, true); if (q2 >= 0 && b.kind !== 'switch') { b.kind = 'switch'; b.goal = sw0; navPath(q2); b.planT = 1.2; } }
        } else fire = true;   // resin: sparks find the firedamp beside it
      }
      if (lavaAt >= 0 && digAt < 0 && special < 0) {
        const px = nodeX(path[lavaAt]), py = nodeY(path[lavaAt]); aimX = px - c.x; aimY = py - c.y; speed = 140;
        let run = 0; for (let k = lavaAt; k < path.length && (nFlag[path[k]] & F_LAVA); k++) run++;
        const through = lavaAt + run < path.length;
        b.wait += dt;
        if (g.hasShield && through && run <= 11) { if (c.shieldCd <= 0 && c.heat < 0.6) { b.shield = true; b.rush = Math.max(1.7, 0.5 + run * 0.12); } }   // otherwise wait for the cell to recharge
        else if (through && run <= 5 && !hasTool('cryo')) { if (b.wait > 1.2 && c.heat < 0.35 && c.hull > 40) b.rush = 0.9; }                // a thin fall and no shield: take it at a run
        else if (hasTool('cryo') && c.cryo > 6) { tool = 'cryo'; use = true; }
        else if (hasTool('spray') && c.tank > 4) { tool = 'spray'; use = true; }
        else if (through && b.wait > 6 && c.heat < 0.3) b.rush = 1.2;
        // already in it (a run that came up short): the far side is the only way out
        if (!(b.rush > 0) && through && lavaAt - near <= 1 && (c.shieldT > 0 || c.heat > 0.5)) b.rush = 0.3;
        // stand well back from it while waiting
        if (!(b.rush > 0)) { if (lavaAt - near >= 6) { tx = nodeX(path[lavaAt - 6]); ty = nodeY(path[lavaAt - 6]); } else { const al = Math.hypot(aimX, aimY) || 1; tx = c.x - aimX / al * 140; ty = c.y - aimY / al * 140; } speed = 220; }
      } else b.wait = 0;
      b.dbg = look + '/' + digAt + '/' + lavaAt + '/' + special;
      if (b.rush > 0) { b.rush -= dt; const k = Math.min(path.length - 1, near + 10); if (k >= 0) { tx = nodeX(path[k]); ty = nodeY(path[k]); } speed = 420; }
      // what to do on arrival
      const T = b.goal;
      if (b.kind === 'hint' && T) {
        const m = marks[T.at];
        if (m && Math.hypot(m.x - c.x, m.y - c.y) < 60) {
          hold = true; aimX = T.aim[0] * TPX + m.x - c.x; aimY = T.aim[1] * TPX + m.y - c.y;
          if (T.tool === 'spray' || T.tool === 'cryo') { tool = T.tool; use = true; } else if (T.tool === 'charge') { tool = 'charge'; if (!charges.length && c.chargeCd <= 0) b.useHit = true; else if (charges.length && charges[0].t > 0.8) b.useHit = true; } else fire = true;
          b.hintT += dt; b.planT = 0.3;
          if (b.hintT > (T.dur || 2.5)) { b.hint++; b.hintT = 0; b.planT = 2.2; b.kind = ''; }
        }
      } else if (b.kind === 'switch' && T) {
        if (los(c.x, c.y, T.x, T.y) && Math.hypot(T.x - c.x, T.y - c.y) < 420) { aimX = T.x - c.x; aimY = T.y - c.y; fire = T.cd <= 0; hold = true; if (T.gate && T.gate.open && !g.boss) b.planT = Math.min(b.planT, 0.1); }
      } else if (b.kind === 'boss' && T) {
        const boss = g.boss, open = boss.kind === 'hoar' || (T.open || 0) > 0 || T === boss.gov;
        aimX = T.x - c.x; aimY = T.y - 6 - c.y;
        const see = los(c.x, c.y, T.x, T.y - 10) || boss.kind === 'hoar';
        if (open) {
          fire = see;
          if (boss.kind === 'hoar' && hasTool('charge')) { tool = 'charge'; b.chargeT -= dt; if (charges.length) { if (charges[0].stuck || charges[0].t > 1.2) b.useHit = true; } else if (b.chargeT <= 0 && c.chargeCd <= 0) { b.useHit = true; b.chargeT = 0.9; } }
        } else if (see && Math.hypot(aimX, aimY) < 420) { tool = 'spray'; use = c.tank >= 1; aimY -= Math.hypot(aimX, aimY) * 0.22; }
      } else if (b.kind === 'water' && atEnd) { hold = true; if (b.fill && c.tank >= c.tankMax * 0.9) b.planT = 0; }
      else if (b.kind === 'warm' && atEnd) hold = true;
      // fight what is close
      let foe = null, fd = 460;
      for (const cr of creatures) { const d = Math.hypot(cr.x - c.x, cr.y - c.y); if (d < fd && (cr.k !== 'bat' || cr.awake || d < 300) && los(c.x, c.y, cr.x, cr.y - (cr.k === 'crawl' ? 12 : 0))) { fd = d; foe = cr; } }
      if (foe && (fd < 300 || (!fire && !use))) { aimX = foe.x - c.x; aimY = foe.y - (foe.k === 'crawl' ? 12 : 0) - c.y; fire = true; if (!tool) { use = false; } }
      // black tide: push it off with the magnet
      if (hasTool('magnet') && !tool) { const cx = Math.floor(c.x / CELL), cy = Math.floor(c.y / CELL); let fe = 0; for (let dy = -5; dy <= 5; dy += 2) for (let dx = -5; dx <= 5; dx += 2) { const x = cx + dx, y = cy + dy; if (x > 0 && y > 0 && x < GW && y < GH && mat[y * GW + x] === FERRO) fe++; } if (fe) { tool = 'magnet'; use = true; } }
      // tether whoever is in reach
      b.grabT -= dt;
      if (b.grabT <= 0 && !tether.on) {
        const range = (250 + 55 * up('line')) * 0.92;
        for (const s of survivors) if (s.st === 0 && !s.grab && c.aboard < c.cap && Math.hypot(s.x - c.x, s.y - 14 - c.y) < range && los(c.x, c.y, s.x, s.y - 14)) { ctl.hit.lt = true; b.grabT = 0.5; break; }
        if (b.grabT <= 0) for (const p of pickups) if (p.st === 0 && p.kind < 2 && Math.hypot(p.x - c.x, p.y - c.y) < range && los(c.x, c.y, p.x, p.y)) { ctl.hit.lt = true; b.grabT = 0.5; break; }
      }
      // shield when the heat or the hull is going
      if (g.hasShield && c.shieldCd <= 0 && (b.shield || c.heat > 0.93 || c.heat < -0.93 || (c.hull < c.maxHull * 0.3 && c.hurtT > 0))) ctl.hit.b = true;
      b.shield = false;
      // fly: a velocity controller toward the look-ahead point, leaning against gravity
      if (hold || atEnd) { speed = 0; }
      const ddx = tx - c.x, ddy = ty - c.y, dd = Math.hypot(ddx, ddy) || 1, sp = Math.min(speed, dd * 4);
      let wx = ddx / dd * sp, wy = ddy / dd * sp;
      if (hold || (b.kind === 'boss' && atEnd)) { wx += Math.sin(g.time * 1.7) * 60; wy += Math.cos(g.time * 2.3) * 30; }
      // nudge away from close hostile shots
      for (const bl of bullets) if (bl.on && bl.kind) { const ex = c.x - bl.x, ey = c.y - bl.y, ed = Math.hypot(ex, ey); if (ed < 170 && ex * bl.vx + ey * bl.vy > 0) { const side = bl.vx * ey - bl.vy * ex > 0 ? 1 : -1, bs = Math.hypot(bl.vx, bl.vy) || 1; wx += -bl.vy / bs * side * 220; wy += bl.vx / bs * side * 220; } }
      // unstick
      b.stuckT += dt;
      if (b.stuckT > 3) { if (Math.hypot(c.x - b.sx, c.y - b.sy) < 26 && !hold && !atEnd && path.length > 1 && special < 0 && lavaAt < 0) { b.jig = 0.5; const a = Math.random() * TAU; b.jx = Math.cos(a); b.jy = Math.sin(a); b.planT = 0; } b.stuckT = 0; b.sx = c.x; b.sy = c.y; }
      if (b.jig > 0) { b.jig -= dt; wx = b.jx * 300; wy = b.jy * 300; }
      ctl.mx = clamp((wx - c.vx) / 140, -1, 1); ctl.my = clamp((wy - c.vy) / 140 - 0.14, -1, 1);
      if (fire || use) { const al = Math.hypot(aimX, aimY) || 1; ctl.rx = aimX / al; ctl.ry = aimY / al; if (!fire) { ctl.rx *= 0.32; ctl.ry *= 0.32; } }
      // pick the tool
      if (tool && g.tools.length) { const cur = g.tools[c.tool % g.tools.length].id; if (cur !== tool) { ctl.hit.y = true; use = false; b.useHit = false; } }
      if (use) { ctl.rt = 1; ctl.pad.rb = true; }
      if (b.useHit) { ctl.hit.rb = true; b.useHit = false; }
    }

    /* ----- drawing: backdrop, things in the cavern, the cavern itself, then everything that glows ----- */
    function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
    function panel(c, x, y, w, h, col, a) {
      c.save(); c.globalAlpha *= a === undefined ? 0.72 : a; rr(c, x, y, w, h, 14); c.fillStyle = '#0a070d'; c.fill(); c.restore();
      c.save(); c.globalAlpha *= 0.5; rr(c, x + 0.5, y + 0.5, w - 1, h - 1, 14); c.strokeStyle = col || '#fff'; c.lineWidth = 1.5; c.stroke(); c.restore();
      c.fillStyle = col || '#fff'; c.globalAlpha *= 0.9; c.fillRect(x + 18, y, 46, 3); c.globalAlpha /= 0.9;
    }
    function backdrop(zi) {
      if (BG[zi]) return BG[zi];
      const z = ZONES[zi], r = AG.u.rng(77 + zi * 13);
      const far = gfx.layer(1280, 720, (c, w, h) => {
        const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, z.bgA); gr.addColorStop(0.55, z.bgB); gr.addColorStop(1, z.bgA);
        c.fillStyle = gr; c.fillRect(0, 0, w, h);
        for (let k = 0; k < 9; k++) { const x = r() * w, y = h * (0.25 + r() * 0.7), rad = 120 + r() * 260, g2 = c.createRadialGradient(x, y, 0, x, y, rad); g2.addColorStop(0, z.bgC); g2.addColorStop(1, 'rgba(0,0,0,0)'); c.globalAlpha = 0.28 + r() * 0.3; c.fillStyle = g2; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
        // far walls: layered ragged bands
        for (let l = 0; l < 3; l++) {
          c.globalAlpha = 0.34 + l * 0.14; c.fillStyle = z.bgA; c.beginPath(); c.moveTo(0, 0);
          for (let x = 0; x <= w; x += 20) c.lineTo(x, 40 + l * 26 + Math.sin(x * 0.011 + l * 2) * 30 + r() * 46 + (r() < 0.12 ? 60 + r() * 120 : 0));
          c.lineTo(w, 0); c.fill();
          c.beginPath(); c.moveTo(0, h);
          for (let x = 0; x <= w; x += 20) c.lineTo(x, h - 50 - l * 22 - Math.sin(x * 0.009 + l) * 34 - r() * 40 - (r() < 0.1 ? 50 + r() * 110 : 0));
          c.lineTo(w, h); c.fill();
        }
        c.globalAlpha = 0.07; c.strokeStyle = z.ui2; c.lineWidth = 1;
        for (let k = 0; k < 26; k++) { const y = r() * h; c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= w; x += 60) c.lineTo(x, y + Math.sin(x * 0.006 + k) * 22); c.stroke(); }
      });
      const mid = gfx.layer(1536, 800, (c, w, h) => {
        // nearer pillars and hanging stone, with a faint lit edge
        for (let k = 0; k < 15; k++) {
          const x = r() * w, top = r() < 0.5, len = 140 + r() * 380, wd = 36 + r() * 90;
          c.fillStyle = z.bgA; c.globalAlpha = 0.86;
          c.beginPath();
          if (zi === 2 && r() < 0.5) { c.rect(x - wd * 0.3, 0, wd * 0.6, h); c.rect(x - wd * 0.7, h * r(), wd * 1.4, 18); }
          else if (top) { c.moveTo(x - wd, 0); c.quadraticCurveTo(x - wd * 0.3, len * 0.5, x, len); c.quadraticCurveTo(x + wd * 0.3, len * 0.5, x + wd, 0); }
          else { c.moveTo(x - wd, h); c.quadraticCurveTo(x - wd * 0.3, h - len * 0.5, x, h - len); c.quadraticCurveTo(x + wd * 0.3, h - len * 0.5, x + wd, h); }
          c.fill();
          c.globalAlpha = 0.2; c.strokeStyle = z.bgC; c.lineWidth = 2; c.stroke();
        }
      });
      return (BG[zi] = { far, mid });
    }
    function drawBackdrop(c) {
      const b = backdrop(g.zi);
      c.drawImage(b.far, -g.camX * 0.14 - 20, -g.camY * 0.14 - 20, 2560, 1440);
      c.drawImage(b.mid, -g.camX * 0.36 - 40, -g.camY * 0.36 - 30, 3072, 1600);
    }
    const SUIT = ['#f2b33d', '#ff8e4a', '#e8d36a', '#ffa25c', '#f0c05a'], SUIT3 = ['#8fa3c4', '#a9b6cc', '#7f95b8'];
    function drawPerson(c, x, y, s, wave, hue) {   // feet at (x, y)
      const col = g.zi === 2 ? SUIT3[hue % 3] : SUIT[hue % 5];
      c.save(); c.translate(x, y); c.scale(s, s);
      c.strokeStyle = '#2a2020'; c.lineWidth = 5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-3, -9); c.lineTo(-4, 0); c.moveTo(3, -9); c.lineTo(4, 0); c.stroke();
      c.fillStyle = col; rr(c, -6, -21, 12, 14, 4); c.fill();
      c.strokeStyle = col; c.lineWidth = 3.5;
      const a = wave ? Math.sin(wave * 9) * 0.6 : 0;
      c.beginPath(); c.moveTo(-6, -18); c.lineTo(-11, wave ? -27 - a * 5 : -10); c.moveTo(6, -18); c.lineTo(11, wave ? -27 + a * 5 : -10); c.stroke();
      c.fillStyle = '#e9e4d8'; c.beginPath(); c.arc(0, -25, 5.5, 0, TAU); c.fill();
      c.fillStyle = '#26323e'; c.fillRect(-3.5, -27, 7, 3.2);
      c.restore();
    }
    function drawCraft(c, x, y) {
      const cr = craft, face = cr.ax >= 0 ? 1 : -1, hot = clamp((cr.heat - 0.4) / 0.6, 0, 1), cold = clamp((-cr.heat - 0.4) / 0.6, 0, 1);
      c.save(); c.translate(x, y); c.rotate(cr.tilt * 0.55); c.scale(1.3, 1.3);
      // cutter barrel swings with the aim
      c.save(); c.rotate(Math.atan2(cr.ay, cr.ax)); c.fillStyle = '#3b3f4a'; c.fillRect(4, -3, 17, 6); c.fillStyle = '#9aa3b5'; c.fillRect(17, -2.2, 5, 4.4); c.restore();
      c.scale(face, 1);
      // nacelles
      c.fillStyle = '#4a4f5c'; rr(c, -19, -12, 13, 8, 3); c.fill(); rr(c, -19, 5, 13, 8, 3); c.fill();
      c.fillStyle = '#23262e'; c.fillRect(-21, -11, 3, 6); c.fillRect(-21, 6, 3, 6);
      // hull
      const hg = c.createLinearGradient(0, -12, 0, 12); hg.addColorStop(0, '#f1ebe0'); hg.addColorStop(0.55, '#c9c2b6'); hg.addColorStop(1, '#7d7870');
      c.fillStyle = hg; c.beginPath(); c.moveTo(-14, -6); c.quadraticCurveTo(-12, -12, 0, -12); c.quadraticCurveTo(14, -12, 17, -2); c.quadraticCurveTo(17, 7, 8, 10); c.lineTo(-10, 10); c.quadraticCurveTo(-15, 8, -14, -6); c.fill();
      c.fillStyle = '#e2622b'; c.beginPath(); c.moveTo(-13, 1); c.lineTo(15, 1); c.lineTo(13.5, 4.5); c.lineTo(-12.5, 4.5); c.fill();
      // canopy
      const cg = c.createLinearGradient(2, -11, 12, 0); cg.addColorStop(0, '#9fe6ff'); cg.addColorStop(1, '#1d5068');
      c.fillStyle = cg; c.beginPath(); c.moveTo(1, -10); c.quadraticCurveTo(12, -10.5, 15, -2); c.lineTo(3, -2); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(4, -8.5, 5, 1.6);
      // skids and winch
      c.strokeStyle = '#30333b'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(-9, 10); c.lineTo(-11, 14); c.lineTo(9, 14); c.lineTo(7, 10); c.stroke();
      if (hot > 0) { c.globalAlpha = hot * 0.6; c.fillStyle = '#ff5a1f'; c.beginPath(); c.ellipse(0, 0, 17, 12, 0, 0, TAU); c.fill(); }
      if (cold > 0) { c.globalAlpha = cold * 0.55; c.fillStyle = '#cfeeff'; c.beginPath(); c.ellipse(0, 0, 17, 12, 0, 0, TAU); c.fill(); }
      c.restore();
    }
    function drawCreature(c, cr) {
      const x = cr.x - g.camX, y = cr.y - g.camY;
      if (x < -120 || y < -120 || x > W + 120 || y > H + 120) return;
      const fl = cr.flash > 0, z = g.zi, body = fl ? '#fff' : cr.frozen > 0 ? '#9fd6ee' : z === 0 ? '#5a2b25' : z === 1 ? '#3f5a78' : '#3a3a44', trim = z === 0 ? '#a8492c' : z === 1 ? '#8fc4e4' : '#7a7f92';
      c.save(); c.translate(x, y);
      if (cr.k === 'bat') {
        const fp = cr.awake && cr.frozen <= 0 ? Math.sin(cr.t * 22) : -0.7;
        c.fillStyle = trim;
        for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 4, -2); c.quadraticCurveTo(s * 16, -14 - fp * 10, s * 26, -4 + fp * 9); c.quadraticCurveTo(s * 18, 0 + fp * 3, s * 14, 6 + fp * 4); c.quadraticCurveTo(s * 9, 1, s * 4, 5); c.fill(); }
        c.fillStyle = body; c.beginPath(); c.ellipse(0, 0, 8, 10, 0, 0, TAU); c.fill();
        c.beginPath(); c.moveTo(-6, -7); c.lineTo(-8, -15); c.lineTo(-2, -9); c.moveTo(6, -7); c.lineTo(8, -15); c.lineTo(2, -9); c.fill();
      } else if (cr.k === 'spit') {
        c.rotate(Math.atan2(cr.ny, cr.nx) + Math.PI / 2);
        const sw = 1 + cr.swell * 0.25;
        c.fillStyle = trim; c.beginPath(); c.moveTo(-18, 16); c.quadraticCurveTo(-12, 4, -7, 8); c.lineTo(7, 8); c.quadraticCurveTo(12, 4, 18, 16); c.fill();
        c.fillStyle = body; c.beginPath(); c.ellipse(0, -2, 15 * sw, 14 * sw, 0, 0, TAU); c.fill();
        c.fillStyle = trim; for (let k = -2; k <= 2; k++) { c.beginPath(); c.arc(k * 6, 4 - Math.abs(k) * 1.5, 2.6, 0, TAU); c.fill(); }
        c.fillStyle = '#120a0c'; c.beginPath(); c.ellipse(0, -13 * sw, 7, 4.5, 0, 0, TAU); c.fill();
      } else if (cr.k === 'worm') {
        c.translate(-x, -y);
        for (let k = cr.seg.length - 2; k >= 0; k -= 2) { const r = 11 - k * 0.45; c.fillStyle = (k >> 1) & 1 ? trim : body; c.beginPath(); c.arc(cr.seg[k] - g.camX, cr.seg[k + 1] - g.camY, r, 0, TAU); c.fill(); }
        c.translate(x, y); c.rotate(cr.a);
        c.fillStyle = body; c.beginPath(); c.arc(0, 0, 13, 0, TAU); c.fill();
        const jaw = 0.35 + Math.sin(cr.t * 8) * 0.2;
        c.strokeStyle = '#e8d8c0'; c.lineWidth = 3; c.lineCap = 'round';
        c.beginPath(); c.moveTo(9, -6); c.lineTo(19, -6 + jaw * 8); c.moveTo(9, 6); c.lineTo(19, 6 - jaw * 8); c.stroke();
      } else if (cr.k === 'turret') {
        c.save(); c.rotate(Math.atan2(-cr.ny, -cr.nx) - Math.PI / 2);
        c.fillStyle = '#2c3038'; rr(c, -18, 6, 36, 10, 3); c.fill(); c.fillStyle = '#4d5462'; c.fillRect(-8, -2, 16, 10); c.restore();
        c.rotate(cr.a);
        c.fillStyle = fl ? '#fff' : '#6b7386'; c.fillRect(0, -4, 24, 8); c.fillStyle = '#2c3038'; c.fillRect(20, -5, 6, 10);
        c.fillStyle = fl ? '#fff' : '#4d5462'; c.beginPath(); c.arc(0, 0, 12, 0, TAU); c.fill();
      } else if (cr.k === 'crawl') {
        const wk = cr.prey ? Math.sin(cr.t * 20) * 2 : Math.sin(cr.t * 9) * 3;
        c.scale(cr.dir, 1);
        c.strokeStyle = trim; c.lineWidth = 2.6; c.lineCap = 'round';
        for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(k * 7, -8); c.lineTo(k * 9 + (k === 0 ? -wk : wk), -1); c.stroke(); }
        c.fillStyle = body; c.beginPath(); c.moveTo(-14, -6); c.quadraticCurveTo(-10, -20, 4, -19); c.quadraticCurveTo(15, -17, 15, -8); c.lineTo(-14, -6); c.fill();
        c.fillStyle = trim; c.beginPath(); c.moveTo(-9, -14); c.lineTo(-2, -18); c.lineTo(4, -13); c.lineTo(-3, -10); c.fill();
        c.strokeStyle = '#e8d8c0'; c.lineWidth = 2; c.beginPath(); c.moveTo(14, -9); c.lineTo(20, -6 + wk * 0.5); c.moveTo(14, -12); c.lineTo(20, -15 - wk * 0.5); c.stroke();
      }
      c.restore();
    }
    function drawBossBody(c) {
      const b = g.boss; if (!b) return;
      const x = b.x - g.camX, y = b.y - g.camY, fl = b.flash > 0;
      if (b.kind === 'kiln') {
        if (b.dead && b.dieT > 2.2) return;
        c.save(); c.translate(x, y);
        c.strokeStyle = '#3a1d18'; c.lineWidth = 9; c.lineCap = 'round';
        for (let k = 0; k < 6; k++) { const s = k < 3 ? -1 : 1, i = k % 3, ph = Math.sin(b.leg + i * 2.1 + (s > 0 ? 1.5 : 0)) * 10; c.beginPath(); c.moveTo(s * (30 + i * 22), 20); c.quadraticCurveTo(s * (50 + i * 26) + ph, 22, s * (48 + i * 28) + ph, 56); c.stroke(); }
        c.fillStyle = '#2b1412'; c.beginPath(); c.ellipse(0, 26, 96, 30, 0, 0, TAU); c.fill();
        // head
        c.fillStyle = '#3a1d18'; c.beginPath(); c.ellipse(0, 36, 34, 22, 0, 0, TAU); c.fill();
        c.strokeStyle = '#d8c4a0'; c.lineWidth = 5; const jw = Math.sin(b.t * 3) * 5;
        c.beginPath(); c.moveTo(-18, 48); c.quadraticCurveTo(-22, 62, -8 + jw, 62); c.moveTo(18, 48); c.quadraticCurveTo(22, 62, 8 - jw, 62); c.stroke();
        // shell plates
        const set = b.open > 0 || b.dead, q = set ? 0 : b.quench;
        for (let k = 0; k < 5; k++) {
          const w = 96 - Math.abs(k - 2) * 6, px = (k - 2) * 34;
          const gr = c.createLinearGradient(0, -66, 0, 26);
          if (fl) { gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#fff'); }
          else if (set) { gr.addColorStop(0, '#5b5057'); gr.addColorStop(1, '#231c20'); }
          else { gr.addColorStop(0, q > 0.5 ? '#c96a2a' : '#ffd06a'); gr.addColorStop(0.5, q > 0.5 ? '#7a2c12' : '#ff7a1c'); gr.addColorStop(1, '#5a1608'); }
          c.fillStyle = gr; c.beginPath(); c.ellipse(px, -4 + Math.abs(k - 2) * 7, w * 0.3, 62 - Math.abs(k - 2) * 10, 0, Math.PI, TAU); c.lineTo(px + w * 0.3, 22); c.lineTo(px - w * 0.3, 22); c.fill();
          c.strokeStyle = set ? '#0f0b0d' : '#6a1c08'; c.lineWidth = 3; c.stroke();
        }
        if (set && !b.dead) { c.strokeStyle = '#ff9a3c'; c.lineWidth = 3; c.globalAlpha = 0.5 + 0.5 * Math.sin(b.t * 10); c.beginPath(); c.moveTo(-40, -30); c.lineTo(-18, -8); c.lineTo(-26, 14); c.moveTo(10, -50); c.lineTo(22, -22); c.lineTo(48, -6); c.moveTo(-4, -10); c.lineTo(8, 10); c.stroke(); }
        c.restore();
      } else if (b.kind === 'hoar') {
        if (b.dead && b.dieT > 2.2) return;
        c.save(); c.translate(x, y);
        c.strokeStyle = '#1d3246'; c.lineWidth = 12; c.beginPath(); c.moveTo(0, -30); c.lineTo(0, -g.ph); c.stroke();
        c.rotate(Math.sin(b.t * 0.8) * 0.08);
        const pu = 1 + Math.sin(b.t * 3) * 0.05;
        c.fillStyle = fl ? '#fff' : '#17364c'; c.beginPath();
        for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, r = (k & 1 ? 30 : 42) * pu; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        c.closePath(); c.fill(); c.strokeStyle = '#8fdcff'; c.lineWidth = 3; c.stroke();
        c.fillStyle = fl ? '#fff' : '#bff4ff'; c.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + b.t * 0.6; c.lineTo(Math.cos(a) * 16 * pu, Math.sin(a) * 16 * pu); } c.fill();
        c.restore();
      } else {
        const gv = b.gov, gx = gv.x - g.camX, gy = gv.y - g.camY, left = b.vents.filter(v => !v.dead).length;
        // housing
        c.fillStyle = '#23262e'; rr(c, gx - 470, gy + 60, 940, 100, 10); c.fill();
        c.fillStyle = '#31353f'; for (let k = -4; k <= 4; k++) c.fillRect(gx + k * 100 - 30, gy + 74, 60, 70);
        c.strokeStyle = '#14161b'; c.lineWidth = 4; c.strokeRect(gx - 468, gy + 62, 936, 96);
        for (const v of b.vents) {
          const vx = v.x - g.camX, vy = v.y - g.camY;
          c.fillStyle = v.flash > 0 ? '#fff' : '#3d424e'; c.beginPath(); c.moveTo(vx - 40, vy + 30); c.lineTo(vx - 26, vy - 22); c.lineTo(vx + 26, vy - 22); c.lineTo(vx + 40, vy + 30); c.fill();
          c.fillStyle = '#16181d'; c.beginPath(); c.ellipse(vx, vy - 22, 24, 8, 0, 0, TAU); c.fill();
          c.fillStyle = v.dead ? '#0d0d10' : v.open > 0 ? '#5a626f' : '#ff8a2a'; c.beginPath(); c.arc(vx, vy + 6, 11, 0, TAU); c.fill();
        }
        c.fillStyle = '#2c3038'; c.fillRect(gx - 16, gy + 30, 32, 40);
        c.fillStyle = b.flash > 0 ? '#fff' : '#474d5b'; c.beginPath(); c.arc(gx, gy, 46, 0, TAU); c.fill();
        c.strokeStyle = '#191b21'; c.lineWidth = 5; c.stroke();
        if (left) { c.fillStyle = '#5c6474'; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + b.t * 0.3; c.beginPath(); c.arc(gx, gy, 44, a, a + 0.8); c.arc(gx, gy, 30, a + 0.8, a, true); c.fill(); } }
        c.fillStyle = '#101216'; c.beginPath(); c.arc(gx, gy, 20, 0, TAU); c.fill();
      }
    }
    /* lights are gathered first, because the cavern pass needs them */
    function gatherLights() {
      const z = g.zone;
      for (const l of lamps) if (onScreen(l.x, l.y, 240)) { const f = 0.85 + Math.sin(l.t + g.t * (l.kind ? 9 : 2)) * 0.15; if (l.kind) addLight(l.x, l.y, 46 * f, 22 * f, 5); else if (g.zi === 0) addLight(l.x, l.y, 26 * f, 15 * f, 4); else if (g.zi === 1) addLight(l.x, l.y, 8, 22 * f, 30 * f); else addLight(l.x, l.y, 14 * f, 26 * f, 6); }
      if (pad.on && onScreen(pad.x, pad.y, 240)) addLight(pad.x, pad.y - 50, 10 + pad.glow * 8, 34 + pad.glow * 14, 22);
      if (exit.on && onScreen(exit.x, exit.y, 240)) addLight(exit.x, exit.y, 30 * exit.open + 3, 24 * exit.open + 3, 8 * exit.open + 4);
      for (const s of survivors) if (s.st === 0 && onScreen(s.x, s.y, 200)) addLight(s.x, s.y - 26, 12, 20, 16);
      for (const p of pickups) if (p.st === 0 && p.seen && onScreen(p.x, p.y, 200)) { if (p.kind === 1) addLight(p.x, p.y, 16, 10, 26); else addLight(p.x, p.y, 16, 10, 2); }
      let nb = 0; for (const b of bullets) if (b.on && nb < 14 && onScreen(b.x, b.y)) { nb++; if (b.kind === 0) addLight(b.x, b.y, 10, 8, 4); else if (b.kind === 1) addLight(b.x, b.y, 14, 3, 3); else addLight(b.x, b.y, 4, 10, 14); }
      for (const q of charges) addLight(q.x, q.y, 16, 8, 2);
      for (const cr of creatures) if (cr.k === 'spit' && cr.swell > 0) addLight(cr.x, cr.y, 20 * cr.swell, 10 * cr.swell, 4);
      for (let i = flashes.length - 1; i >= 0; i--) { const f = flashes[i], k = 1 - f.t / 0.3; addLight(f.x, f.y, f.r * k, f.g * k, f.b * k); }
      const b = g.boss;
      if (b && !b.dead) {
        if (b.kind === 'kiln') addLight(b.x, b.y - 20, b.open > 0 ? 8 : 70, b.open > 0 ? 3 : 26, b.open > 0 ? 1 : 4);
        else if (b.kind === 'hoar') addLight(b.x, b.y, 16, 40, 52);
        else { for (const v of b.vents) if (!v.dead && v.open <= 0) addLight(v.x, v.y - 20, 44, 17, 3); addLight(b.gov.x, b.gov.y, 12, 16, 24); }
      }
      const c = craft;
      if (c.dead <= 0 && g.mode === 'play') { if (c.thrust > 0.2 && !c.wet) addLight(c.x - c.fx * 16, c.y - c.fy * 16, 4, 10, 14); if (c.shieldT > 0) addLight(c.x, c.y, 10, 40, 26); if (c.heat > 0.6) addLight(c.x, c.y, 30 * (c.heat - 0.6), 8 * (c.heat - 0.6), 0); }
      lamp.x = c.x + c.ax * 10; lamp.y = c.y + c.ay * 10; lamp.dx = c.ax; lamp.dy = c.ay; lamp.k = g.mode === 'play' && c.dead <= 0 ? 1 : 0; lamp.mag = c.magOn ? 1 : 0;
    }
    function drawWorld(c) {
      const camX = g.camX, camY = g.camY, play = g.mode === 'play';
      gatherLights();
      drawBackdrop(c);
      c.save(); c.translate(-camX, -camY);
      // fixtures
      for (const d of sim.drains) { const x = d.x * CELL, y = d.y * CELL; if (!onScreen(x, y, 80)) continue; c.fillStyle = '#16141a'; c.fillRect(x, y, TPX, TPX); c.strokeStyle = '#4a4650'; c.lineWidth = 3; for (let k = 1; k < 4; k++) { c.beginPath(); c.moveTo(x + k * 12, y + 4); c.lineTo(x + k * 12, y + TPX - 4); c.stroke(); } }
      for (const e of sim.emit) { const x = e.x * CELL + 6, y = e.y * CELL; if (!onScreen(x, y, 80)) continue; c.fillStyle = '#2a2830'; c.fillRect(x - 16, y - 26, 44, 20); c.fillStyle = '#4a4650'; c.fillRect(x - 10, y - 10, 32, 8); }
      for (const l of lamps) {
        if (!onScreen(l.x, l.y, 80)) continue;
        c.save(); c.translate(l.x, l.y); c.rotate(Math.atan2(l.dy, l.dx) - Math.PI / 2);
        if (l.kind) { c.fillStyle = '#2b2a33'; c.fillRect(-3, -6, 6, 24); c.beginPath(); c.moveTo(-12, -6); c.lineTo(12, -6); c.lineTo(8, 4); c.lineTo(-8, 4); c.fill(); }
        else { c.fillStyle = g.zone.crystal; c.globalAlpha = 0.9; for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(k * 8 - 5, 16); c.lineTo(k * 9, -8 - (k === 0 ? 12 : 3)); c.lineTo(k * 8 + 5, 16); c.fill(); } }
        c.restore();
      }
      if (pad.on && onScreen(pad.x, pad.y, 200)) {
        const x = pad.x, y = pad.y;
        c.fillStyle = '#2a2d36'; c.fillRect(x - 62, y - 2, 124, 12); c.fillStyle = '#4d5462'; c.fillRect(x - 56, y - 8, 112, 7);
        c.strokeStyle = '#3d424e'; c.lineWidth = 4; c.beginPath(); c.moveTo(x - 50, y - 8); c.lineTo(x - 50, y - 88); c.lineTo(x + 50, y - 88); c.lineTo(x + 50, y - 8); c.stroke();
        c.strokeStyle = '#2a2d36'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y - 88); c.lineTo(x, y - 1400); c.stroke();
        c.fillStyle = '#e2622b'; for (let k = -2; k <= 2; k++) c.fillRect(x + k * 22 - 6, y - 8, 12, 7);
      }
      if (exit.on && onScreen(exit.x, exit.y, 200)) {
        const x = exit.x, y = exit.y, o = exit.open;
        c.fillStyle = '#17151b'; c.beginPath(); c.arc(x, y, 50, 0, TAU); c.fill();
        c.strokeStyle = '#4d5462'; c.lineWidth = 8; c.beginPath(); c.arc(x, y, 50, 0, TAU); c.stroke();
        c.fillStyle = '#3d424e'; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + o * 0.9; c.beginPath(); c.moveTo(x + Math.cos(a) * 46, y + Math.sin(a) * 46); c.lineTo(x + Math.cos(a + 1.05) * 46, y + Math.sin(a + 1.05) * 46); c.lineTo(x + Math.cos(a + 0.5) * 46 * o, y + Math.sin(a + 0.5) * 46 * o); c.fill(); }
      }
      for (const s of switches) { if (!onScreen(s.x, s.y, 80)) continue; c.fillStyle = '#2a2d36'; rr(c, s.x - 20, s.y - 20, 40, 40, 6); c.fill(); c.fillStyle = s.gate && s.gate.open ? '#3bd17f' : '#e2622b'; c.beginPath(); c.arc(s.x, s.y, 11, 0, TAU); c.fill(); }
      for (const z of crushers) {
        if (!onScreen(z.x, z.y, 500)) continue;
        c.fillStyle = '#3d424e'; c.fillRect(z.x - 9, z.y0 - 40, 18, z.y - z.y0 + 30);
        c.fillStyle = '#5c6474'; rr(c, z.x - z.w / 2, z.y - z.h / 2, z.w, z.h, 5); c.fill();
        c.fillStyle = '#d8a021'; for (let k = 0; k < 5; k++) { c.beginPath(); const px = z.x - z.w / 2 + 4 + k * 17; c.moveTo(px, z.y + z.h / 2 - 3); c.lineTo(px + 8, z.y + z.h / 2 - 3); c.lineTo(px + 14, z.y + z.h / 2 - 13); c.lineTo(px + 6, z.y + z.h / 2 - 13); c.fill(); }
        c.strokeStyle = '#22252c'; c.lineWidth = 3; c.strokeRect(z.x - z.w / 2, z.y - z.h / 2, z.w, z.h);
      }
      c.restore();
      drawBossBody(c);
      for (const cr of creatures) drawCreature(c, cr);
      for (const s of survivors) {
        if (s.st !== 0 && s.st !== 1) continue;
        const x = s.x - camX, y = s.y - camY; if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue;
        const near = Math.hypot(craft.x - s.x, craft.y - s.y) < 420;
        drawPerson(c, x, y, 1.25, near || s.grab ? s.t : 0, s.hue);
      }
      for (const h of hops) { const k = h.t / 0.6; drawPerson(c, lerp(h.x, pad.x, k) - camX, lerp(h.y, pad.y - 8, k) - Math.sin(k * Math.PI) * 40 - camY, 1.25, 0, h.hue); }
      if (play && craft.dead <= 0) drawCraft(c, craft.x - camX, craft.y - camY);

      drawCavern(c, camX, camY, g.zone, g.t, play ? 0.56 : 0.5);

      // ---- everything from here on gives off its own light ----
      drawParts(c, camX, camY, 0);
      c.save(); c.translate(-camX, -camY);
      for (const l of lamps) { if (!onScreen(l.x, l.y, 120)) continue; const f = 0.8 + Math.sin(l.t + g.t * (l.kind ? 9 : 2)) * 0.2; if (l.kind) { gfx.glow(c, l.x, l.y - 10, 60 * f, '#ff9a3c', 0.7); gfx.glow(c, l.x, l.y - 12, 18, '#fff1c0', 0.9); } else gfx.glow(c, l.x, l.y, 54 * f, g.zone.crystal, 0.5); }
      if (pad.on && onScreen(pad.x, pad.y, 200)) {
        const bl = 0.5 + 0.5 * Math.sin(g.t * 4);
        gfx.glow(c, pad.x - 50, pad.y - 88, 22, '#5dffb0', 0.5 + bl * 0.5); gfx.glow(c, pad.x + 50, pad.y - 88, 22, '#5dffb0', 1 - bl * 0.5);
        if (!demo && craft.aboard > 0) { c.globalAlpha = 0.5 + bl * 0.3; c.strokeStyle = '#5dffb0'; c.lineWidth = 3; c.setLineDash([10, 10]); c.beginPath(); c.arc(pad.x, pad.y - 44, 70 + bl * 6, 0, TAU); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }
      }
      if (exit.on && onScreen(exit.x, exit.y, 200)) {
        const o = exit.open; gfx.glow(c, exit.x, exit.y, 30 + 70 * o, o > 0.5 ? '#ffd28a' : '#ff5d4a', 0.35 + 0.5 * o);
        if (o > 0.3) { c.strokeStyle = '#ffe9b8'; c.lineWidth = 3; c.globalAlpha = o; for (let k = 0; k < 3; k++) { const r = ((g.t * 0.6 + k / 3) % 1) * 44; c.globalAlpha = o * (1 - r / 44); c.beginPath(); c.arc(exit.x, exit.y, r, 0, TAU); c.stroke(); } c.globalAlpha = 1; }
      }
      for (const s of switches) if (onScreen(s.x, s.y, 80)) gfx.glow(c, s.x, s.y, 26 + s.flash * 30, s.gate && s.gate.open ? '#3bd17f' : '#ff8a3d', 0.7);
      for (const s of survivors) {
        if (s.st !== 0 || !onScreen(s.x, s.y, 80)) continue;
        const bl = (s.t * 1.4) % 1; gfx.glow(c, s.x, s.y - 31, 9 + bl * 16, '#7dffc8', (1 - bl) * 0.95);
        if (s.grab) { c.strokeStyle = '#ff5d6c'; c.lineWidth = 3; c.beginPath(); c.arc(s.x, s.y - 14, 26 + Math.sin(g.t * 12) * 4, 0, TAU); c.stroke(); }
      }
      for (const p of pickups) {
        if (p.st === 2 || !onScreen(p.x, p.y, 60)) continue;
        if (!p.seen) { if (!play || p.kind === 2 || (Math.hypot(p.x - craft.x, p.y - craft.y) < 700 && los(craft.x, craft.y, p.x, p.y))) p.seen = true; else continue; }
        const bob = Math.sin(p.t * 3) * 3, s = p.kind === 2 ? 5 : p.kind === 1 ? 13 : 10, col = p.kind === 1 ? '#c9a8ff' : '#ffc45a';
        gfx.glow(c, p.x, p.y + bob, s * 3.2, col, 0.6);
        c.fillStyle = col; c.beginPath(); c.moveTo(p.x, p.y + bob - s); c.lineTo(p.x + s * 0.72, p.y + bob); c.lineTo(p.x, p.y + bob + s); c.lineTo(p.x - s * 0.72, p.y + bob); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.75)'; c.beginPath(); c.moveTo(p.x, p.y + bob - s); c.lineTo(p.x + s * 0.72, p.y + bob); c.lineTo(p.x, p.y + bob - s * 0.2); c.fill();
        if (p.kind === 1) { c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y + bob, 20 + Math.sin(p.t * 2) * 3, 0, TAU); c.stroke(); }
      }
      // eyes and tells
      for (const cr of creatures) {
        if (!onScreen(cr.x, cr.y, 100) || cr.frozen > 0) continue;
        const ey = g.zi === 0 ? '#ffb347' : g.zi === 1 ? '#9fe6ff' : '#ff5d4a';
        if (cr.k === 'bat' && cr.awake) { gfx.glow(c, cr.x - 3, cr.y - 3, 6, ey, 1); gfx.glow(c, cr.x + 3, cr.y - 3, 6, ey, 1); }
        else if (cr.k === 'spit') gfx.glow(c, cr.x + cr.nx * 12, cr.y + cr.ny * 12, 10 + cr.swell * 16, g.zi === 0 ? '#ff7a1c' : g.zi === 1 ? '#bff4ff' : '#b79cff', 0.6 + cr.swell * 0.4);
        else if (cr.k === 'worm') gfx.glow(c, cr.x + Math.cos(cr.a) * 4, cr.y + Math.sin(cr.a) * 4, 9, ey, 0.9);
        else if (cr.k === 'crawl') gfx.glow(c, cr.x + cr.dir * 9, cr.y - 13, 7, ey, 1);
        else if (cr.k === 'turret') {
          gfx.glow(c, cr.x, cr.y, 9, '#ff3b4a', 0.9);
          if (cr.charge > 0 && cr.burst === 0) { c.globalAlpha = 0.25 + 0.6 * (1 - cr.charge / 0.6); c.strokeStyle = '#ff3b4a'; c.lineWidth = 2; c.beginPath(); c.moveTo(cr.x, cr.y); c.lineTo(cr.x + Math.cos(cr.a) * 700, cr.y + Math.sin(cr.a) * 700); c.stroke(); c.globalAlpha = 1; }
        }
      }
      for (const z of crushers) if (z.st === 0 && z.t > 0.9 && onScreen(z.x, z.y, 500)) { c.globalAlpha = 0.6; c.fillStyle = '#ffcf3a'; c.fillRect(z.x - z.w / 2, z.y + z.h / 2 - 3, z.w, 3); c.globalAlpha = 1; }
      for (const gt of sim.gates) if (gt.flash > 0 && onScreen(gt.x, gt.y, 200)) gfx.glow(c, gt.x, gt.y, 90, '#ffcf3a', gt.flash * 0.6);
      const bs = g.boss;
      if (bs && !bs.dead) {
        if (bs.kind === 'kiln') {
          if (bs.open <= 0) { gfx.glow(c, bs.x, bs.y - 16, 150, '#ff7a1c', 0.3 + 0.1 * Math.sin(bs.t * 5)); c.globalAlpha = 0.9; c.strokeStyle = '#7fd6ff'; c.lineWidth = 6; c.beginPath(); c.arc(bs.x, bs.y - 10, 104, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(bs.quench, 0, 1)); c.stroke(); c.globalAlpha = 1; }
          else { c.strokeStyle = '#ffe9a8'; c.lineWidth = 5; c.beginPath(); c.arc(bs.x, bs.y - 10, 104, -Math.PI / 2, -Math.PI / 2 + TAU * bs.open / 7.5); c.stroke(); }
          gfx.glow(c, bs.x - 12, bs.y + 30, 8, '#ffe07a', 1); gfx.glow(c, bs.x + 12, bs.y + 30, 8, '#ffe07a', 1);
        } else if (bs.kind === 'hoar') {
          gfx.glow(c, bs.x, bs.y, 70 + Math.sin(bs.t * 3) * 10, '#8fe8ff', 0.7);
          if (bs.pulse >= 0) { c.strokeStyle = '#cfeeff'; c.lineWidth = 10 * (1.15 - bs.pulse); c.globalAlpha = clamp(1.15 - bs.pulse, 0, 1) * 0.7; c.beginPath(); c.arc(bs.x, bs.y, bs.pulse * 560, 0, TAU); c.stroke(); c.globalAlpha = 1; }
          if (bs.growing > 0) { c.strokeStyle = '#bff4ff'; c.lineWidth = 2; c.globalAlpha = 0.5; c.beginPath(); c.arc(bs.x, bs.y, 9.6 * CELL, 0, TAU); c.stroke(); c.globalAlpha = 1; }
        } else {
          for (const v of bs.vents) {
            if (v.dead) continue;
            if (v.open > 0) { c.strokeStyle = '#ffe9a8'; c.lineWidth = 4; c.beginPath(); c.arc(v.x, v.y + 6, 18, -Math.PI / 2, -Math.PI / 2 + TAU * v.open / 7); c.stroke(); gfx.glow(c, v.x, v.y + 6, 16, '#fff', 0.5); }
            else { gfx.glow(c, v.x, v.y - 26, 46 + Math.sin(bs.t * 9 + v.x) * 8, '#ff7a1c', 0.8); gfx.glow(c, v.x, v.y + 6, 20, '#ffb347', 0.9); c.strokeStyle = '#7fd6ff'; c.lineWidth = 4; c.beginPath(); c.arc(v.x, v.y + 6, 18, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - v.heat)); c.stroke(); }
          }
          const left = bs.vents.filter(v => !v.dead).length;
          gfx.glow(c, bs.gov.x, bs.gov.y, left ? 26 : 50, left ? '#7fd6ff' : '#ff5d4a', 0.9);
        }
      }
      // shots
      c.lineCap = 'round';
      for (const b of bullets) {
        if (!b.on) continue;
        const col = b.kind === 0 ? '#ffe9a8' : b.kind === 1 ? '#ff4d5e' : '#bff4ff';
        c.strokeStyle = col; c.lineWidth = b.kind === 0 ? 3.5 : 5; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022); c.stroke();
        gfx.glow(c, b.x, b.y, b.kind === 0 ? 10 : 14, col, 0.8);
      }
      for (const q of charges) { c.fillStyle = '#3a3d47'; c.beginPath(); c.arc(q.x, q.y, 8, 0, TAU); c.fill(); gfx.glow(c, q.x, q.y, 8 + (Math.sin(q.t * 18) > 0 ? 14 : 0), '#ffcf3a', 1); }
      const cr = craft;
      if (play && cr.dead <= 0) {
        if (tether.on) {
          const tg = tether.tgt, ex = tg ? tg.x : lerp(cr.x, tether.mx, Math.min(1, tether.t / 0.11)), ey = tg ? (tether.kind ? tg.y : tg.y - 14) : lerp(cr.y, tether.my, Math.min(1, tether.t / 0.11));
          c.strokeStyle = '#9ff0c8'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(cr.x, cr.y + 8);
          const sag = Math.sin(g.t * 20) * 5; c.quadraticCurveTo((cr.x + ex) / 2 + sag, (cr.y + ey) / 2 + 14, ex, ey); c.stroke();
          gfx.glow(c, ex, ey, 12, '#9ff0c8', 0.9);
        }
        if (cr.thrust > 0.1 && !cr.wet) gfx.glow(c, cr.x - cr.fx * 17, cr.y - cr.fy * 17, 16 * cr.thrust, cr.heat > 0.7 ? '#ff8a3d' : '#7fd6ff', 0.9);
        gfx.glow(c, cr.x + cr.ax * 15, cr.y + cr.ay * 15, 9, '#fff3d0', 0.9);
        for (let k = 0; k < Math.min(cr.aboard, 6); k++) gfx.glow(c, cr.x - 10 + k * 5, cr.y - 16, 4, '#7dffc8', 1);
        if (cr.shieldT > 0) {
          const a = Math.min(1, cr.shieldT * 2);
          c.globalAlpha = a * 0.22; c.fillStyle = '#5dffb0'; c.beginPath(); c.arc(cr.x, cr.y, 30, 0, TAU); c.fill();
          c.globalAlpha = a * 0.9; c.strokeStyle = '#b8ffe0'; c.lineWidth = 2.5; c.beginPath(); c.arc(cr.x, cr.y, 30 + Math.sin(g.t * 18) * 1.5, 0, TAU); c.stroke(); c.globalAlpha = 1;
        }
        if (cr.magOn) { c.strokeStyle = '#b79cff'; c.lineWidth = 2; for (let k = 0; k < 3; k++) { const r = 70 - ((g.t * 60 + k * 22) % 66); c.globalAlpha = 0.5 * (r / 70); c.beginPath(); c.arc(cr.x, cr.y, r, 0, TAU); c.stroke(); } c.globalAlpha = 1; }
        if (cr.inv > 0 && Math.sin(g.t * 30) > 0) { c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 2; c.beginPath(); c.arc(cr.x, cr.y, 22, 0, TAU); c.stroke(); }
      }
      c.restore();
      drawParts(c, camX, camY, 1);
    }

    /* ----- head-up display ----- */
    let mm = null, mmx = null, mmImg = null, mm32 = null, mmT = 0, mmW = 0, mmH = 0;
    const MMC = new Uint32Array(16);
    MMC[HARD] = abgr(96, 90, 104, 215); MMC[SOFT] = abgr(150, 128, 104, 215); MMC[CRUST] = abgr(70, 60, 66, 215); MMC[ICE] = abgr(150, 205, 235, 225); MMC[PLUG] = abgr(150, 100, 50, 225); MMC[METAL] = abgr(84, 94, 116, 225); MMC[GATE] = abgr(200, 160, 40, 225);
    MMC[WATER] = abgr(50, 140, 210, 235); MMC[LAVA] = abgr(255, 120, 30, 255); MMC[COOL] = abgr(180, 240, 255, 235); MMC[GAS] = abgr(120, 170, 60, 150); MMC[FERRO] = abgr(60, 40, 110, 255); MMC[FIRE] = abgr(255, 220, 120, 255); MMC[EMPTY] = abgr(10, 8, 14, 150);
    function drawMinimap(c, x, y, maxW, maxH) {
      const w = GW >> 1, h = GH >> 1;
      if (!mm) { mm = document.createElement('canvas'); mmx = mm.getContext('2d'); }
      if (mmW !== w || mmH !== h) { mm.width = mmW = w; mm.height = mmH = h; mmImg = mmx.createImageData(w, h); mm32 = new Uint32Array(mmImg.data.buffer); mmT = 0; }
      if (g.t >= mmT) { mmT = g.t + 0.5; for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) mm32[yy * w + xx] = MMC[mat[(yy * 2 + 1) * GW + xx * 2 + 1]]; mmx.putImageData(mmImg, 0, 0); }
      const s = Math.min(maxW / w, maxH / h), dw = w * s, dh = h * s, ox = x + maxW - dw, oy = y + maxH - dh, k = s / (CELL * 2);
      panel(c, ox - 10, oy - 10, dw + 20, dh + 20, g.zone.ui, 0.6);
      c.imageSmoothingEnabled = true; c.drawImage(mm, ox, oy, dw, dh);
      c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1; c.strokeRect(ox + g.camX * k, oy + g.camY * k, W * k, H * k);
      const dot = (px, py, col, r) => { c.fillStyle = col; c.beginPath(); c.arc(ox + px * k, oy + py * k, r, 0, TAU); c.fill(); };
      if (pad.on) dot(pad.x, pad.y - 30, '#5dffb0', 4);
      if (exit.on) dot(exit.x, exit.y, g.exitOpen ? '#ffd28a' : '#7a5a4a', 4);
      for (const sv2 of survivors) if (sv2.st === 0) dot(sv2.x, sv2.y - 14, Math.sin(g.t * 6) > 0 ? '#ffffff' : '#7dffc8', 3);
      if (g.boss && !g.boss.dead) dot(g.boss.x, g.boss.y, '#ff5d4a', 5);
      if (craft.dead <= 0) { dot(craft.x, craft.y, '#fff', 3.5); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(ox + craft.x * k, oy + craft.y * k, 6, 0, TAU); c.stroke(); }
    }
    function arrow(c, wx, wy, col, label) {   // a chevron at the screen edge toward something out of view
      const sx = wx - g.camX, sy = wy - g.camY;
      if (sx > 60 && sy > 60 && sx < W - 60 && sy < H - 60) return;
      const cx = W / 2, cy = H / 2, dx = sx - cx, dy = sy - cy, k = Math.min((W / 2 - 70) / Math.abs(dx || 1), (H / 2 - 150) / Math.abs(dy || 1)), px = cx + dx * k, py = cy + dy * k + 30, a = Math.atan2(dy, dx);
      c.save(); c.translate(px, py); c.rotate(a);
      c.globalAlpha = 0.6 + 0.3 * Math.sin(g.t * 5); c.fillStyle = col; c.beginPath(); c.moveTo(18, 0); c.lineTo(-8, -12); c.lineTo(-2, 0); c.lineTo(-8, 12); c.fill();
      c.restore();
      if (label) { c.globalAlpha = 0.8; gfx.text(c, label, px - Math.cos(a) * 34, py - Math.sin(a) * 34, 20, col, 'center', 'ui', 700); c.globalAlpha = 1; }
    }
    function bar(c, x, y, w, h, frac, col, back) {
      c.fillStyle = back || 'rgba(255,255,255,0.1)'; rr(c, x, y, w, h, h / 2); c.fill();
      if (frac > 0.01) { c.fillStyle = col; rr(c, x, y, Math.max(h, w * clamp(frac, 0, 1)), h, h / 2); c.fill(); c.fillStyle = 'rgba(255,255,255,0.28)'; rr(c, x + 3, y + 2, Math.max(2, w * clamp(frac, 0, 1) - 6), h * 0.3, h * 0.15); c.fill(); }
    }
    function wrap(c, text, x, y, maxW, size, col, lh) {
      c.font = '500 ' + size + 'px ' + gfx.FONT_UI; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = col;
      const words = text.split(' '); let line = '', yy = y, n = 1;
      for (const w of words) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { c.fillText(line, x, yy); yy += lh; line = w; n++; } else line = t; }
      c.fillText(line, x, yy);
      return n;
    }
    function drawSubtitle(c) {
      const s = g.sub; if (!s.id) return;
      const a = clamp(Math.min(s.t * 5, (s.dur + 0.4 - s.t) * 3), 0, 1), col = s.who === 'dispatch' ? '#ffcf8a' : s.who === 'narrator' ? '#9fe6ff' : '#b8ffe0';
      c.save(); c.globalAlpha = a;
      c.font = '500 30px ' + gfx.FONT_UI;
      const lines = Math.ceil(c.measureText(s.text).width / 980), h = 64 + lines * 38, x = W / 2 - 540;
      // the radio box keeps out of the way: it sits low unless the craft (or the boss) is working down there
      if (s.up === undefined) { let low = craft.y - g.camY > 610; if (g.boss && g.boss.y - g.camY > 610) low = true; s.up = low; }
      const y = g.mode !== 'play' ? (g.mode === 'results' || g.mode === 'fail' ? H - h - 10 : H - 150 - h) : s.up ? (g.boss ? 290 : 190) : H - 150 - h;
      panel(c, x, y, 1080, h, col, 0.8);
      gfx.text(c, WHO[s.who], x + 30, y + 30, 20, col, 'left', 'ui', 700);
      wrap(c, s.text, x + 30, y + 70, 1020, 30, '#f2ede6', 38);
      c.restore();
    }
    let hudC = null;
    function hudLayer() { if (!hudC) { try { hudC = document.createElement('canvas'); hudC.width = 520; hudC.height = 210; } catch (e) { hudC = null; } } return hudC; }
    function hudVitals(c, cr, ui) {
      panel(c, 40, 36, 430, g.tools.length ? 150 : 112, ui);
      gfx.text(c, 'HULL', 62, 66, 20, '#cfc8d6', 'left', 'ui', 700);
      const hf = cr.hull / cr.maxHull;
      bar(c, 140, 56, 306, 20, hf, hf < 0.3 ? (Math.sin(g.t * 12) > 0 ? '#ff5d6c' : '#ffb0b8') : '#e9e4d8');
      gfx.text(c, 'HEAT', 62, 104, 20, '#cfc8d6', 'left', 'ui', 700);
      // heat: cold to the left of the notch, hot to the right
      c.fillStyle = 'rgba(255,255,255,0.1)'; rr(c, 140, 94, 306, 20, 10); c.fill();
      const mid = 140 + 110, hot = cr.heat > 0, hw = hot ? clamp(cr.heat, 0, 1.1) * 178 : clamp(-cr.heat, 0, 1.1) * 100, warn = Math.abs(cr.heat) > 0.8;
      c.fillStyle = hot ? (warn ? (Math.sin(g.t * 14) > 0 ? '#ff3b2a' : '#ffb347') : cr.heat > 0.5 ? '#ff8a3d' : '#ffc45a') : (warn ? (Math.sin(g.t * 14) > 0 ? '#ffffff' : '#7fd6ff') : '#7fd6ff');
      if (hw > 1) { if (hot) c.fillRect(mid, 96, hw, 16); else c.fillRect(mid - hw, 96, hw, 16); }
      c.fillStyle = '#fff'; c.fillRect(mid - 1.5, 91, 3, 26);
      c.fillStyle = 'rgba(255,90,60,0.9)'; c.fillRect(mid + 178 * 0.91, 91, 2, 26); c.fillStyle = 'rgba(140,220,255,0.9)'; c.fillRect(mid - 100 * 0.91, 91, 2, 26);
      if (g.tools.length) {
        gfx.text(c, 'TANK', 62, 142, 20, '#cfc8d6', 'left', 'ui', 700);
        bar(c, 140, 132, g.tools.length > 1 ? 180 : 306, 20, cr.tank / cr.tankMax, '#5ec8ff');
        if (g.tools.length > 1) bar(c, 332, 132, 114, 20, cr.cryo / cr.cryoMax, '#bff4ff');
      }
    }
    function drawHud(c) {
      const cr = craft, z = g.zone, ui = z.ui;
      if (demo) return;
      // hull, heat, tanks: this corner goes glassy when the craft is working underneath it (the hoist often sits there)
      const under = g.mode === 'play' && cr.x - g.camX < 540 && cr.y - g.camY < 250;
      g.hudFade = AG.u.approach(g.hudFade, under ? 1 : 0, 0.07);
      if (g.hudFade > 0.02 && hudLayer()) {
        const hc = hudC.getContext('2d'); hc.setTransform(1, 0, 0, 1, 0, 0); hc.clearRect(0, 0, hudC.width, hudC.height);
        hudVitals(hc, cr, ui); c.globalAlpha = 1 - 0.72 * g.hudFade; c.drawImage(hudC, 0, 0); c.globalAlpha = 1;
      } else hudVitals(c, cr, ui);
      // who is where
      const n = g.total, iw = 34, x0 = W / 2 - (n * iw) / 2;
      panel(c, x0 - 26, 36, n * iw + 52, 92, ui);
      let i = 0;
      const icon = (col, fill, cross) => {
        const x = x0 + i * iw + iw / 2, y = 70;
        c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 2.5;
        c.beginPath(); c.arc(x, y - 12, 6, 0, TAU); if (fill) c.fill(); else c.stroke();
        rr(c, x - 7, y - 4, 14, 17, 4); if (fill) c.fill(); else c.stroke();
        if (cross) { c.beginPath(); c.moveTo(x - 10, y - 18); c.lineTo(x + 10, y + 14); c.stroke(); }
        if (i === g.need - 1 && g.need < n) { c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + iw / 2, y - 22); c.lineTo(x + iw / 2, y + 16); c.stroke(); }
        i++;
      };
      for (let k = 0; k < g.saved; k++) icon('#5dffb0', true);
      for (let k = 0; k < cr.aboard; k++) icon('#ffcf6a', true);
      for (let k = 0; k < n - g.saved - cr.aboard - g.lost; k++) icon('#e9e4d8', false);
      for (let k = 0; k < g.lost; k++) icon('#ff5d6c', false, true);
      const tm = Math.floor(g.time), par = g.L.par;
      gfx.text(c, 'SAVE ' + g.need + '  \u00b7  ' + Math.floor(tm / 60) + ':' + String(tm % 60).padStart(2, '0') + ' / ' + Math.floor(par / 60) + ':' + String(par % 60).padStart(2, '0'), W / 2, 110, 19, g.time > par ? '#b9b0c0' : '#f2ede6', 'center', 'ui', 700);
      // glass, relic, score
      panel(c, W - 390, 36, 350, 112, ui);
      c.fillStyle = '#ffc45a'; c.beginPath(); c.moveTo(W - 360, 68); c.lineTo(W - 351, 56); c.lineTo(W - 342, 68); c.lineTo(W - 351, 80); c.fill();
      gfx.text(c, g.gemsGot + '/' + g.gemsMax, W - 330, 69, 26, '#f2ede6', 'left', 'ui', 700);
      if (g.hasRelic) { c.globalAlpha = g.relicGot ? 1 : 0.3; c.strokeStyle = '#c9a8ff'; c.fillStyle = '#c9a8ff'; c.lineWidth = 2.5; c.beginPath(); c.arc(W - 232, 68, 11, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(W - 232, 60); c.lineTo(W - 226, 68); c.lineTo(W - 232, 76); c.lineTo(W - 238, 68); c.fill(); c.globalAlpha = 1; }
      gfx.text(c, AG.u.fmt(g.score), W - 62, 68, 30, '#fff', 'right', 'display', 700);
      gfx.text(c, 'CAVERN ' + (g.li + 1) + '  \u00b7  ' + g.L.name.toUpperCase(), W - 62, 118, 18, ui, 'right', 'ui', 700);
      // tools
      const ty = H - 108;
      if (g.tools.length || g.hasShield) {
        const tw = g.tools.length * 92 + (g.hasShield ? 110 : 0) + 24;
        panel(c, 40, ty - 16, tw, 88, ui);
        let x = 58;
        g.tools.forEach((t, k) => {
          const on = k === cr.tool % g.tools.length;
          c.globalAlpha = on ? 1 : 0.4; c.strokeStyle = t.col; c.lineWidth = on ? 3 : 1.5; rr(c, x, ty, 80, 56, 8); c.stroke();
          if (on) { c.globalAlpha = 0.16; c.fillStyle = t.col; c.fill(); c.globalAlpha = 1; }
          toolIcon(c, t.id, x + 40, ty + 22, t.col);
          gfx.text(c, t.name, x + 40, ty + 45, 14, t.col, 'center', 'ui', 700);
          c.globalAlpha = 1; x += 92;
        });
        if (g.hasShield) {
          const rdy = cr.shieldCd <= 0, cdMax = 11 - 1.8 * up('shield');
          c.globalAlpha = rdy ? 1 : 0.5; c.strokeStyle = '#5dffb0'; c.lineWidth = 3; c.beginPath(); c.arc(x + 46, ty + 24, 19, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - cr.shieldCd / cdMax)); c.stroke();
          gfx.text(c, 'B', x + 46, ty + 25, 20, '#5dffb0', 'center', 'ui', 700); gfx.text(c, 'SHIELD', x + 46, ty + 55, 14, '#5dffb0', 'center', 'ui', 700); c.globalAlpha = 1;
        }
      }
      drawMinimap(c, W - 350, H - 240, 310, 200);
      // where to go
      for (const s of survivors) if (s.st === 0) arrow(c, s.x, s.y - 14, s.grab ? '#ff5d6c' : '#7dffc8');
      if (pad.on && cr.aboard > 0) arrow(c, pad.x, pad.y - 40, '#5dffb0', 'HOIST');
      if (exit.on && g.exitOpen) arrow(c, exit.x, exit.y, '#ffd28a', 'EXIT');
      // boss
      const b = g.boss;
      if (b && !b.dead) {
        panel(c, W / 2 - 360, 150, 720, 58, '#ff7a5a');
        gfx.text(c, b.name, W / 2 - 336, 179, 20, '#ffd9c8', 'left', 'ui', 700);
        bar(c, W / 2 - 60, 170, 396, 18, b.hp / b.max, '#ff7a5a');
      }
      if (cr.dead > 0) gfx.text(c, 'LIFTER DOWN', W / 2, H / 2 - 40, 60, '#ff8a6a', 'center', 'display');
      if (g.restartHold > 0.15) { panel(c, W / 2 - 220, H / 2 + 60, 440, 60, ui); gfx.text(c, 'RESTARTING CAVERN', W / 2, H / 2 + 80, 20, '#fff', 'center', 'ui', 700); bar(c, W / 2 - 190, H / 2 + 96, 380, 10, g.restartHold / 1.1, ui); }
      if (g.mapHold > 0.15) { panel(c, W / 2 - 220, H / 2 + 60, 440, 60, ui); gfx.text(c, 'BACK TO THE MAP', W / 2, H / 2 + 80, 20, '#fff', 'center', 'ui', 700); bar(c, W / 2 - 190, H / 2 + 96, 380, 10, g.mapHold / 1.1, ui); }
      // edge warnings
      if (Math.abs(cr.heat) > 0.8 && cr.dead <= 0) { const a = (Math.abs(cr.heat) - 0.8) * 1.6 * (0.6 + 0.4 * Math.sin(g.t * 9)); const gr = c.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.05); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, cr.heat > 0 ? 'rgba(255,60,20,' + clamp(a, 0, 0.6) + ')' : 'rgba(140,220,255,' + clamp(a, 0, 0.6) + ')'); c.fillStyle = gr; c.fillRect(0, 0, W, H); }
      const nt = g.note;
      if (nt.t < 3.2) { const a = clamp(Math.min(nt.t * 5, (3.2 - nt.t) * 3), 0, 1); c.globalAlpha = a; c.font = '700 24px ' + gfx.FONT_UI; const w = c.measureText(nt.text).width + 60; panel(c, W / 2 - w / 2, 226, w, 48, '#ffe9a8', 0.8); gfx.text(c, nt.text, W / 2, 251, 24, '#ffe9a8', 'center', 'ui', 700); c.globalAlpha = 1; }
      const bn = g.banner;
      if (bn.t < bn.dur) {
        const a = clamp(Math.min(bn.t * 4, (bn.dur - bn.t) * 3), 0, 1), sl = (1 - Math.min(1, bn.t * 3)) * 50;
        c.globalAlpha = a * 0.7; c.fillStyle = '#000'; c.fillRect(0, H * 0.3 - 20, W, 190);
        c.globalAlpha = a; gfx.text(c, bn.title, W / 2 - sl, H * 0.3 + 46, 76, '#fff', 'center', 'display');
        c.fillStyle = bn.col; c.fillRect(W / 2 - 150, H * 0.3 + 100, 300, 3);
        gfx.text(c, bn.sub, W / 2 + sl, H * 0.3 + 132, 30, bn.col, 'center', 'ui', 700); c.globalAlpha = 1;
      }
      popups.draw(c);
    }
    function toolIcon(c, id, x, y, col) {
      c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 2.5; c.lineCap = 'round';
      if (id === 'spray') { c.beginPath(); c.moveTo(x, y - 12); c.quadraticCurveTo(x + 10, y + 2, x, y + 8); c.quadraticCurveTo(x - 10, y + 2, x, y - 12); c.fill(); }
      else if (id === 'cryo') { for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; c.beginPath(); c.moveTo(x - Math.cos(a) * 11, y - 2 - Math.sin(a) * 11); c.lineTo(x + Math.cos(a) * 11, y - 2 + Math.sin(a) * 11); c.stroke(); } }
      else if (id === 'charge') { c.beginPath(); c.arc(x, y, 8, 0, TAU); c.fill(); c.beginPath(); c.moveTo(x + 5, y - 6); c.lineTo(x + 11, y - 13); c.stroke(); }
      else { c.beginPath(); c.arc(x, y - 2, 9, Math.PI, 0); c.stroke(); c.beginPath(); c.moveTo(x - 9, y - 2); c.lineTo(x - 9, y + 7); c.moveTo(x + 9, y - 2); c.lineTo(x + 9, y + 7); c.stroke(); }
    }

    /* ----- screens ----- */
    const nav = { x: 0, y: 0, dx: 0, dy: 0, ok: false, back: false, alt: false };
    function readNav(ctl) {
      const iy = ctl.my > 0.55 ? 1 : ctl.my < -0.55 ? -1 : 0, ix = ctl.mx > 0.55 ? 1 : ctl.mx < -0.55 ? -1 : 0;
      nav.dy = iy !== nav.y ? iy : 0; nav.dx = ix !== nav.x ? ix : 0; nav.y = iy; nav.x = ix;
      const live = g.menuT > 0.35;
      nav.ok = live && !!ctl.hit.a; nav.back = live && !!ctl.hit.b; nav.alt = live && !!ctl.hit.y;
    }
    function setMode(m) { g.mode = m; g.menu = 0; g.menuT = 0; }
    function menuMove(n) { if (nav.dy) { g.menu = (g.menu + nav.dy + n) % n; sfx.move(); } }
    function titleItems() { const r = reach(); return [r >= LEVELS.length ? 'Fly again' : r === 0 ? 'Begin the descent' : 'Continue', 'Cavern map', 'Workshop', 'End session']; }
    function stepMenu(dt, ctl) {
      g.menuT += dt;
      // the cavern behind the menus stays alive
      simStep(); stepDrops(STEP); drainEvents(); ambient(); stepParts(dt);
      const sx = Math.max(0, g.pw - W), sy = Math.max(0, g.ph - H);
      const tx = g.pw <= W ? (g.pw - W) / 2 : sx * (0.5 + 0.42 * Math.sin(g.t * 0.05)), ty = g.ph <= H ? (g.ph - H) / 2 : sy * (0.5 + 0.42 * Math.sin(g.t * 0.037 + 1));
      const k = 1 - Math.exp(-1.2 * dt); g.camX += (tx - g.camX) * k; g.camY += (ty - g.camY) * k;
      readNav(ctl);
      const m = g.mode;
      if (m === 'title') {
        menuMove(4);
        if (nav.ok) {
          sfx.select();
          if (g.menu === 0) { const r = reach(); if (r >= LEVELS.length) { g.mapSel = 0; setMode('map'); } else launch(r); }
          else if (g.menu === 1) { g.mapSel = Math.min(reach(), LEVELS.length - 1); setMode('map'); }
          else if (g.menu === 2) { g.back = 'title'; setMode('shop'); }
          else g.over = true;
        }
      } else if (m === 'map') {
        const r = reach();
        if (nav.dx) { g.mapSel = clamp(g.mapSel + nav.dx, 0, LEVELS.length - 1); sfx.move(); }
        if (nav.dy) { g.mapSel = clamp(g.mapSel + nav.dy * 5, 0, LEVELS.length - 1); sfx.move(); }
        if (nav.ok) { if (g.mapSel <= r) { sfx.select(); launch(g.mapSel); } else sfx.back(); }
        else if (nav.alt) { sfx.select(); g.back = 'map'; setMode('shop'); }
        else if (nav.back) { sfx.back(); setMode('title'); }
      } else if (m === 'shop') {
        if (nav.dy) { g.shopSel = (g.shopSel + nav.dy + UPG.length) % UPG.length; sfx.move(); }
        if (nav.ok) {
          const u = UPG[g.shopSel], lv = sv.up[u.id];
          if (lv < 3 && sv.glass >= u.cost[lv]) { sv.glass -= u.cost[lv]; sv.up[u.id] = lv + 1; save(); sfx.power(); g.flash = 1; } else sfx.back();
        } else if (nav.back) { sfx.back(); const b = g.back; setMode(b); if (b === 'results') g.menuT = 9; }
      } else if (m === 'results') {
        menuMove(4);
        if (g.menuT > 1.2 && g.menuT - dt <= 1.2 + 0.36 * 3) for (let k = 0; k < 3; k++) { const at = 1.2 + k * 0.36; if (g.menuT >= at && g.menuT - dt < at && g.result.stars[k]) sfx.coin(4 + k * 3); }
        if (nav.ok) {
          sfx.select();
          if (g.menu === 0) { if (g.li >= LEVELS.length - 1) { g.story = { kind: 'end', lines: ['magma-end2', 'magma-end3'], t: 0, i: -1 }; setMode('story'); hush(); } else launch(g.li + 1); }
          else if (g.menu === 1) { g.back = 'results'; setMode('shop'); }
          else if (g.menu === 2) { g.mapSel = Math.min(g.li + 1, LEVELS.length - 1); setMode('map'); }
          else g.over = true;
        }
      } else if (m === 'fail') {
        menuMove(3);
        if (nav.ok) { sfx.select(); if (g.menu === 0) launch(g.li); else if (g.menu === 1) { g.mapSel = g.li; setMode('map'); } else g.over = true; }
      } else if (m === 'story') {
        const s = g.story; s.t += dt;
        // lines play one after another; a zone card never waits on a button
        const idle = !g.sub.id && !g.sayQ.length, last = s.i >= s.lines.length - 1;
        if (idle && s.t > 0.5) { if (!last) { s.i++; say(s.lines[s.i]); } else s.done = (s.done || 0) + dt; }
        if (s.kind === 'end') {
          if (nav.ok || nav.back) { if (!(last && idle) && nav.ok) hush(); else { hush(); if (!sv.seen.end) { sv.seen.end = 1; save(); } g.over = true; } }
        } else if (nav.ok || nav.back || s.done > 0.6 || s.t > 40) { hush(); startLevel(s.then); }
      }
    }
    function star(c, x, y, r, on, col) {
      c.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, q = k & 1 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath();
      if (on) { c.fillStyle = col; c.fill(); } else { c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 2; c.stroke(); }
    }
    function menuList(c, items, x, y, w, col, gap) {
      gap = gap || 62;
      items.forEach((it, k) => {
        const on = k === g.menu, yy = y + k * gap;
        if (on) { c.globalAlpha = 0.9; rr(c, x, yy - 25, w, 50, 10); c.fillStyle = col; c.fill(); c.globalAlpha = 1; }
        gfx.text(c, it, x + 24, yy + 1, 30, on ? '#140c08' : '#e9e4d8', 'left', 'ui', 700);
      });
    }
    const fmtT = s => Math.floor(s / 60) + ':' + String(Math.floor(s) % 60).padStart(2, '0');
    function prompts(c, text) { c.globalAlpha = 0.7; gfx.text(c, text, W / 2, H - 46, 22, '#e9e4d8', 'center', 'ui', 500); c.globalAlpha = 1; }
    function drawTitle(c) {
      const a = clamp(g.menuT * 2, 0, 1), z = ZONES[0];
      let gr = c.createLinearGradient(0, 0, W * 0.7, 0); gr.addColorStop(0, 'rgba(6,4,8,0.88)'); gr.addColorStop(0.55, 'rgba(6,4,8,0.5)'); gr.addColorStop(1, 'rgba(6,4,8,0)');
      c.fillStyle = gr; c.fillRect(0, 0, W, H);
      // emblem: the lifter on its line, someone riding the tether
      c.save(); c.translate(250, 250 + Math.sin(g.t * 1.3) * 8);
      c.strokeStyle = '#9ff0c8'; c.lineWidth = 2.5; c.globalAlpha = 0.8; c.beginPath(); c.moveTo(0, 16); c.quadraticCurveTo(10 + Math.sin(g.t * 2) * 6, 50, 4, 84); c.stroke(); c.globalAlpha = 1;
      c.save(); c.scale(3, 3); const ax = craft.ax, ay = craft.ay, ti = craft.tilt, ht = craft.heat; craft.ax = 1; craft.ay = 0.25; craft.tilt = 0.12; craft.heat = 0; drawCraft(c, 0, 0); craft.ax = ax; craft.ay = ay; craft.tilt = ti; craft.heat = ht; c.restore();
      drawPerson(c, 4, 132, 2, g.t, 0);
      gfx.glow(c, -52, 4, 46, '#7fd6ff', 0.7); gfx.glow(c, 46, 8, 30, '#fff3d0', 0.8);
      c.restore();
      c.globalAlpha = a;
      gr = c.createLinearGradient(0, 380, 0, 520); gr.addColorStop(0, '#fff1c9'); gr.addColorStop(0.5, '#ff9a48'); gr.addColorStop(1, '#c2371a');
      c.font = '800 150px ' + gfx.FONT_DISPLAY; c.textAlign = 'left'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillText('MAGMA LIFT', 126, 462);
      c.fillStyle = gr; c.fillText('MAGMA LIFT', 120, 454);
      c.fillStyle = '#ffcf8a'; c.fillRect(124, 544, 120, 4);
      gfx.text(c, 'A rescue under a waking mountain', 124, 584, 34, '#f2ede6', 'left', 'ui', 500);
      const r = reach(), items = titleItems();
      panel(c, 120, 660, 560, 290, z.ui, 0.78);
      menuList(c, items, 140, 712, 520, z.ui2, 62);
      const sub = r >= LEVELS.length ? 'Every cavern cleared' : 'Cavern ' + (r + 1) + '  \u00b7  ' + LEVELS[r].name;
      c.globalAlpha = a * (g.menu === 0 ? 0.75 : 0.5); gfx.text(c, sub, 656, 713, 20, g.menu === 0 ? '#3a2412' : '#e9e4d8', 'right', 'ui', 700); c.globalAlpha = a;
      gfx.text(c, sv.glass + ' heartglass', 656, 837, 20, g.menu === 2 ? '#3a2412' : '#ffcf8a', 'right', 'ui', 700);
      // record so far
      let saved = 0, stars = 0, relics = 0; for (const cv of sv.cav) { saved += cv.saved; stars += cv.stars[0] + cv.stars[1] + cv.stars[2]; relics += cv.relic; }
      panel(c, 720, 838, 520, 112, z.ui, 0.6);
      gfx.text(c, 'BROUGHT HOME', 748, 872, 18, '#b9b0c0', 'left', 'ui', 700); gfx.text(c, String(saved), 748, 914, 40, '#9ff0c8', 'left', 'display', 700);
      gfx.text(c, 'STARS', 940, 872, 18, '#b9b0c0', 'left', 'ui', 700); gfx.text(c, stars + '/45', 940, 914, 40, '#ffcf8a', 'left', 'display', 700);
      gfx.text(c, 'RELICS', 1110, 872, 18, '#b9b0c0', 'left', 'ui', 700); gfx.text(c, String(relics), 1110, 914, 40, '#c9a8ff', 'left', 'display', 700);
      c.globalAlpha = 1;
      prompts(c, 'In a cavern: hold D-pad down to restart, up for the map, left to skip a radio call');
    }
    function nodePos(i, out) {
      const zi = Math.floor(i / 5), k = i % 5, kk = zi === 1 ? 4 - k : k;
      out.x = 250 + kk * 196; out.y = 250 + zi * 264 + Math.sin(k * 1.9 + zi) * 34 + 44;
      return out;
    }
    const np = { x: 0, y: 0 }, np2 = { x: 0, y: 0 };
    function drawMap(c) {
      c.fillStyle = 'rgba(6,4,8,0.72)'; c.fillRect(0, 0, W, H);
      const r = reach();
      gfx.text(c, 'MOUNT VAEL', 110, 84, 54, '#fff', 'left', 'display');
      gfx.text(c, 'The Hollow Deepworks, in section', 114, 134, 24, '#b9b0c0', 'left', 'ui', 500);
      for (let zi = 0; zi < 3; zi++) {
        const z = ZONES[zi], y = 176 + zi * 264;
        const gr = c.createLinearGradient(0, y, 0, y + 250); gr.addColorStop(0, z.bgB); gr.addColorStop(1, z.bgA);
        c.globalAlpha = 0.86; rr(c, 100, y, 1100, 250, 18); c.fillStyle = gr; c.fill();
        c.globalAlpha = 0.5; c.strokeStyle = z.ui; c.lineWidth = 1.5; c.stroke(); c.globalAlpha = 1;
        gfx.text(c, 'ZONE ' + (zi + 1) + '  \u00b7  ' + z.name.toUpperCase(), 130, y + 32, 20, z.ui, 'left', 'ui', 700);
        c.globalAlpha = 0.6; gfx.text(c, z.tag, 1170, y + 32, 18, z.ui2, 'right', 'ui', 500); c.globalAlpha = 1;
      }
      // the line the lifter follows down
      c.strokeStyle = 'rgba(159,240,200,0.55)'; c.lineWidth = 3; c.setLineDash([8, 9]); c.beginPath(); c.moveTo(250, 150);
      for (let i = 0; i < LEVELS.length; i++) { nodePos(i, np); c.lineTo(np.x, np.y); }
      c.stroke(); c.setLineDash([]);
      for (let i = 0; i < LEVELS.length; i++) {
        nodePos(i, np);
        const z = ZONES[Math.floor(i / 5)], cv = sv.cav[i], open = i <= r, sel = i === g.mapSel, boss = !!LEVELS[i].boss, rad = boss ? 38 : 30;
        if (sel) { gfx.glow(c, np.x, np.y, 90, z.ui, 0.5); c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(np.x, np.y, rad + 9 + Math.sin(g.t * 5) * 2, 0, TAU); c.stroke(); }
        c.globalAlpha = open ? 1 : 0.4;
        c.beginPath(); if (boss) { for (let k = 0; k < 6; k++) c.lineTo(np.x + Math.cos(k * TAU / 6) * rad, np.y + Math.sin(k * TAU / 6) * rad); c.closePath(); } else c.arc(np.x, np.y, rad, 0, TAU);
        c.fillStyle = cv.done ? z.ui : '#17131c'; c.fill(); c.strokeStyle = z.ui; c.lineWidth = 3; c.stroke();
        gfx.text(c, String(i + 1), np.x, np.y + 2, boss ? 30 : 26, cv.done ? '#140c08' : z.ui2, 'center', 'display', 700);
        for (let k = 0; k < 3; k++) star(c, np.x - 22 + k * 22, np.y + rad + 22, 9, cv.stars[k], '#ffd66a');
        if (cv.done) gfx.text(c, cv.saved + '/' + cv.total, np.x, np.y + rad + 48, 17, '#9ff0c8', 'center', 'ui', 700);
        else if (!open) gfx.text(c, 'LOCKED', np.x, np.y + rad + 48, 14, '#b9b0c0', 'center', 'ui', 700);
        c.globalAlpha = 1;
      }
      // the chosen cavern
      const i = g.mapSel, L = LEVELS[i], cv = sv.cav[i], z = ZONES[Math.floor(i / 5)], x = 1250;
      let total = 0; for (const row of L.map) for (const ch of row) if (ch === 's') total++;
      panel(c, x, 176, 570, 778, z.ui, 0.82);
      gfx.text(c, 'CAVERN ' + (i + 1), x + 34, 222, 22, z.ui, 'left', 'ui', 700);
      gfx.text(c, L.name, x + 34, 272, L.name.length > 17 ? 36 : 44, '#fff', 'left', 'display', 700);
      gfx.text(c, 'Save ' + Math.min(L.need, total) + ' of ' + total + ' to open the exit', x + 34, 326, 24, '#e9e4d8', 'left', 'ui', 500);
      const rows = [['Everyone home', cv.done ? cv.saved + '/' + cv.total : '\u2013'], ['Under ' + fmtT(L.par), cv.time ? fmtT(cv.time) : '\u2013'], ['Every secret', cv.done ? cv.gems + '/' + cv.gemsMax + (cv.relic ? ' + relic' : '') : '\u2013']];
      rows.forEach((rw, k) => {
        const yy = 400 + k * 76;
        star(c, x + 56, yy, 20, cv.stars[k], '#ffd66a');
        gfx.text(c, rw[0], x + 96, yy, 26, cv.stars[k] ? '#fff' : '#cfc8d6', 'left', 'ui', 700);
        gfx.text(c, rw[1], x + 536, yy, 24, '#b9b0c0', 'right', 'ui', 500);
      });
      c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(x + 34, 620, 502, 2);
      gfx.text(c, 'BEST SCORE', x + 34, 660, 18, '#b9b0c0', 'left', 'ui', 700); gfx.text(c, cv.best ? AG.u.fmt(cv.best) : '\u2013', x + 536, 660, 30, '#fff', 'right', 'display', 700);
      const tl = TOOLS.find(t => t.from === i); const fit = tl ? tl.name + ' fitted here' : i === SHIELD_FROM ? 'Shield cell fitted here' : '';
      if (fit) gfx.text(c, fit.toUpperCase(), x + 34, 716, 18, '#ffe9a8', 'left', 'ui', 700);
      const open = i <= r;
      c.globalAlpha = open ? 1 : 0.45; rr(c, x + 34, 800, 502, 64, 12); c.fillStyle = open ? z.ui : '#3a3440'; c.fill();
      gfx.text(c, open ? (cv.done ? 'A   Fly it again' : 'A   Launch') : 'Finish cavern ' + i + ' first', x + 285, 833, 28, open ? '#140c08' : '#cfc8d6', 'center', 'ui', 700); c.globalAlpha = 1;
      gfx.text(c, sv.glass + ' heartglass', x + 536, 222, 20, '#ffcf8a', 'right', 'ui', 700);
      prompts(c, 'Stick  choose      A  launch      Y  workshop      B  back');
    }
    function drawShop(c) {
      c.fillStyle = 'rgba(6,4,8,0.78)'; c.fillRect(0, 0, W, H);
      const x = 330, y = 120, w = 1260, ui = '#ffcf8a';
      panel(c, x, y, w, 840, ui, 0.85);
      gfx.text(c, 'WORKSHOP', x + 50, y + 66, 50, '#fff', 'left', 'display');
      gfx.text(c, 'Heartglass buys a better lifter', x + 54, y + 112, 22, '#b9b0c0', 'left', 'ui', 500);
      c.fillStyle = '#ffc45a'; c.beginPath(); c.moveTo(x + w - 200, y + 70); c.lineTo(x + w - 186, y + 52); c.lineTo(x + w - 172, y + 70); c.lineTo(x + w - 186, y + 88); c.fill();
      gfx.text(c, String(sv.glass), x + w - 150, y + 72, 46, '#ffcf8a', 'left', 'display', 700);
      UPG.forEach((u, k) => {
        const yy = y + 178 + k * 84, on = k === g.shopSel, lv = sv.up[u.id], cost = lv < 3 ? u.cost[lv] : 0, can = lv < 3 && sv.glass >= cost;
        if (on) { c.globalAlpha = 0.16 + (g.flash > 0 ? g.flash * 0.3 : 0); rr(c, x + 34, yy - 36, w - 68, 74, 12); c.fillStyle = ui; c.fill(); c.globalAlpha = 1; c.strokeStyle = ui; c.lineWidth = 2; c.stroke(); }
        gfx.text(c, u.name, x + 64, yy - 8, 30, on ? '#fff' : '#d8d0c6', 'left', 'ui', 700);
        c.globalAlpha = on ? 0.9 : 0.55; gfx.text(c, u.desc, x + 64, yy + 20, 19, '#cfc8d6', 'left', 'ui', 500); c.globalAlpha = 1;
        for (let p = 0; p < 3; p++) { rr(c, x + 700 + p * 58, yy - 10, 46, 18, 6); if (p < lv) { c.fillStyle = ui; c.fill(); } else { c.strokeStyle = 'rgba(255,255,255,0.3)'; c.lineWidth = 2; c.stroke(); } }
        if (lv >= 3) gfx.text(c, 'FULL', x + w - 70, yy, 24, '#9ff0c8', 'right', 'ui', 700);
        else { c.globalAlpha = can ? 1 : 0.4; gfx.text(c, cost + ' glass', x + w - 70, yy, 26, can ? '#ffcf8a' : '#cfc8d6', 'right', 'ui', 700); c.globalAlpha = 1; }
      });
      prompts(c, 'Stick  choose      A  fit it      B  back');
    }
    function drawResults(c) {
      c.fillStyle = 'rgba(6,4,8,0.74)'; c.fillRect(0, 0, W, H);
      const rs = g.result, z = g.zone, x = 400, y = 96, w = 1120, t = g.menuT;
      panel(c, x, y, w, 880, '#9ff0c8', 0.86);
      gfx.text(c, 'CAVERN ' + (g.li + 1) + ' CLEAR', x + 56, y + 64, 22, '#9ff0c8', 'left', 'ui', 700);
      gfx.text(c, g.L.name, x + 56, y + 122, 56, '#fff', 'left', 'display');
      const labels = ['Everyone home', 'Under ' + fmtT(g.L.par), 'Every secret'], vals = [rs.saved + ' of ' + rs.total + ' saved', fmtT(rs.time), rs.gems + '/' + rs.gemsMax + ' heartglass' + (rs.hasRelic ? (rs.relic ? ', relic found' : ', relic missed') : '')];
      for (let k = 0; k < 3; k++) {
        const at = 1.2 + k * 0.36, sx = x + 190 + k * 370, e = clamp((t - at) / 0.3, 0, 1), sc = rs.stars[k] ? (e < 1 ? 1.6 - 0.6 * e : 1) : 1;
        if (rs.stars[k] && e > 0) gfx.glow(c, sx, y + 262, 110, '#ffd66a', 0.35 * e);
        star(c, sx, y + 262, 58 * sc, rs.stars[k] && e > 0, '#ffd66a');
        gfx.text(c, labels[k], sx, y + 346, 24, rs.stars[k] ? '#fff' : '#b9b0c0', 'center', 'ui', 700);
        gfx.text(c, vals[k], sx, y + 378, 20, '#b9b0c0', 'center', 'ui', 500);
      }
      c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(x + 56, y + 420, w - 112, 2);
      const lines = [['Time bonus', '+' + AG.u.fmt(rs.timeBonus)], ['Clean flying', '+' + AG.u.fmt(rs.clean)], ['Cavern score', AG.u.fmt(rs.score)], ['Heartglass earned', '+' + rs.glass]];
      lines.forEach((ln, k) => { const yy = y + 462 + k * 44; gfx.text(c, ln[0], x + 56, yy, 24, '#cfc8d6', 'left', 'ui', 500); gfx.text(c, ln[1], x + 520, yy, k === 2 ? 30 : 24, k === 3 ? '#ffcf8a' : '#fff', 'right', k === 2 ? 'display' : 'ui', 700); });
      const nx = g.li + 1, tl = TOOLS.find(q => q.from === nx), fit = rs.first ? (tl ? tl.name + ' fitted for the next cavern' : nx === SHIELD_FROM ? 'Shield cell fitted for the next cavern' : '') : '';
      if (fit) gfx.text(c, fit.toUpperCase(), x + 56, y + 660, 20, '#ffe9a8', 'left', 'ui', 700);
      menuList(c, [g.li >= LEVELS.length - 1 ? 'To the surface' : 'Next cavern', 'Workshop', 'Cavern map', 'End session'], x + 620, y + 474, 440, '#9ff0c8', 58);
      gfx.text(c, 'Session ' + AG.u.fmt(g.score), x + 56, y + 820, 22, '#b9b0c0', 'left', 'ui', 700);
      gfx.text(c, sv.glass + ' heartglass in the workshop', x + w - 60, y + 820, 22, '#ffcf8a', 'right', 'ui', 700);
    }
    function drawFail(c) {
      c.fillStyle = 'rgba(10,3,4,0.78)'; c.fillRect(0, 0, W, H);
      const x = 580, y = 300;
      panel(c, x, y, 760, 470, '#ff5d6c', 0.88);
      gfx.text(c, 'TOO MANY LOST', x + 50, y + 80, 52, '#fff', 'left', 'display');
      gfx.text(c, g.lost + ' lost. The cavern needed ' + g.need + ' of ' + g.total + ' brought home.', x + 54, y + 136, 24, '#e9c8c8', 'left', 'ui', 500);
      menuList(c, ['Fly it again', 'Cavern map', 'End session'], x + 50, y + 230, 660, '#ff8a8a', 66);
    }
    function drawStory(c) {
      const s = g.story, end = s.kind === 'end', z = end ? ZONES[0] : ZONES[s.zi], a = clamp(s.t * 1.5, 0, 1);
      c.fillStyle = 'rgba(4,3,6,' + (0.8 * a) + ')'; c.fillRect(0, 0, W, H);
      gfx.glow(c, W / 2, end ? 260 : 380, 820, end ? '#ff9a48' : z.ui, 0.3 * a); gfx.glow(c, W / 2, H + 200, 900, end ? '#ffd28a' : z.bgC, 0.3 * a);
      c.globalAlpha = a;
      if (end) {
        gfx.text(c, 'THE MOUNTAIN SLEEPS', W / 2, 250, 84, '#fff', 'center', 'display');
        c.fillStyle = '#ffcf8a'; c.fillRect(W / 2 - 160, 316, 320, 4);
        let saved = 0, tot = 0, stars = 0, relics = 0; for (const cv of sv.cav) { saved += cv.saved; tot += cv.total; stars += cv.stars[0] + cv.stars[1] + cv.stars[2]; relics += cv.relic; }
        gfx.text(c, 'The Crucible Engine is cold. Lifter Nine climbs back to the Lanternjaw.', W / 2, 380, 30, '#e9e4d8', 'center', 'ui', 500);
        const cols = [['BROUGHT HOME', saved + ' of ' + tot, '#9ff0c8'], ['STARS', stars + ' of 45', '#ffd66a'], ['RELICS', relics + ' of 12', '#c9a8ff'], ['SESSION', AG.u.fmt(g.score), '#fff']];
        cols.forEach((cl, k) => { const x = W / 2 - 540 + k * 360; gfx.text(c, cl[0], x, 480, 20, '#b9b0c0', 'center', 'ui', 700); gfx.text(c, cl[1], x, 530, 44, cl[2], 'center', 'display', 700); });
        gfx.text(c, stars >= 45 ? 'Nobody was left behind. Not one.' : 'There are still stars to earn in the cavern map.', W / 2, 620, 24, '#b9b0c0', 'center', 'ui', 500);
        prompts(c, 'A  carry on');
      } else {
        gfx.text(c, 'ZONE ' + (s.zi + 1), W / 2, 300, 28, z.ui, 'center', 'ui', 700);
        gfx.text(c, z.name.toUpperCase(), W / 2, 380, 96, '#fff', 'center', 'display');
        c.fillStyle = z.ui; c.fillRect(W / 2 - 160, 452, 320, 4);
        gfx.text(c, z.tag, W / 2, 500, 30, z.ui2, 'center', 'ui', 500);
        prompts(c, 'A  launch now');
      }
      c.globalAlpha = 1;
    }

    /* ----- the game interface ----- */
    function update(dt, ctl) {
      // a machine that cannot keep up gets a cheaper cavern pass
      if (dt > 0.0215) { if (++R.slow > 150 && R.maxW > 800) { R.maxW = R.maxW > 960 ? 960 : 800; R.slow = 0; } } else if (R.slow > 0) R.slow -= 0.5;
      dt = Math.min(dt, 0.05);
      g.t += dt; g.banner.t += dt; g.note.t += dt; g.flash = Math.max(0, g.flash - dt * 3);
      for (const l of lamps) l.t += dt;
      for (let i = flashes.length - 1; i >= 0; i--) { flashes[i].t += dt; if (flashes[i].t >= 0.3) flashes.splice(i, 1); }
      if (g.mode === 'play') {
        // hold D-pad down to restart, up to leave for the map
        if (!demo) {
          g.restartHold = ctl.pad.dd && !g.won ? g.restartHold + dt : 0; g.mapHold = ctl.pad.du && !g.won ? g.mapHold + dt : 0;
          if (g.restartHold > 1.1) { g.score = g.levelStart; startLevel(g.li, true); AG.audio.music.play(g.L.boss ? 'magma-boss' : g.zone.track); return; }
          if (g.mapHold > 1.1) { g.score = g.levelStart; g.mapSel = g.li; hush(); setMode('map'); return; }
        }
        g.acc += dt;
        let n = 0;
        while (g.acc >= STEP - 1e-6 && n < 3 && g.mode === 'play' && !g.over) {
          if (n === 0) stepPlay(STEP, ctl);
          else { ctl2.mx = ctl.mx; ctl2.my = ctl.my; ctl2.rx = ctl.rx; ctl2.ry = ctl.ry; ctl2.lt = ctl.lt; ctl2.rt = ctl.rt; ctl2.pad = ctl.pad; stepPlay(STEP, ctl2); }
          g.acc -= STEP; n++;
        }
        if (n === 3) g.acc = 0;
        if (g.mode !== 'play') g.menuT = 0;
      } else stepMenu(dt, ctl);
      stepSpeech(dt, ctl); popups.update(dt);
    }
    function draw(c) {
      drawWorld(c);
      const m = g.mode;
      if (m === 'play') drawHud(c);
      else if (m === 'title') drawTitle(c);
      else if (m === 'map') drawMap(c);
      else if (m === 'shop') drawShop(c);
      else if (m === 'results') drawResults(c);
      else if (m === 'fail') drawFail(c);
      else if (m === 'story') drawStory(c);
      drawSubtitle(c);
    }

    // tests and the attract mode reach in through here
    g.debug = {
      start(li) { startLevel(li); },
      status() { return { mode: g.mode, li: g.li, saved: g.saved, need: g.need, total: g.total, lost: g.lost, aboard: craft.aboard, time: Math.round(g.time), exitOpen: g.exitOpen, won: g.won, heat: +craft.heat.toFixed(2), hull: Math.round(craft.hull), x: Math.round(craft.x), y: Math.round(craft.y), why: g.lostWhy, bot: bot.kind, dbg: bot.dbg, ch: charges.length, tool: craft.tool, path: bot.path.length, hint: bot.hint, deaths: g.deaths, boss: g.boss ? Math.round(g.boss.hp) : null, gems: g.gemsGot, score: g.score, parts: P.n, drops: drops.n, tank: Math.round(craft.tank), gl: R.ok && !R.lost }; },
      craft, save: sv, bot, world: () => ({ GW, GH, mat }), setCell, sim
    };
    if (demo) { const show = [2, 0, 5, 3, 11, 7]; startLevel(show[(Math.random() * show.length) | 0]); }
    else { startLevel(Math.min(reach(), LEVELS.length - 1), true); g.mode = 'title'; AG.audio.music.play('magma'); }
    return {
      update, draw, ai, state: g, get over() { return g.over; }, get score() { return g.score; },
      summary() { const r = reach(); return (g.sessionCav ? g.sessionCav + (g.sessionCav === 1 ? ' cavern' : ' caverns') + ' cleared \u00b7 ' + g.sessionSaved + ' brought home' : 'No cavern cleared') + ' \u00b7 ' + r + ' of ' + LEVELS.length + ' open'; }
    };
  }

  AG.games.push({
    id: 'magma', title: 'Magma Lift', music: 'magma', volume: 5, bloom: 0.4,
    genre: 'Cave rescue shooter',
    tagline: 'Fly a rescue lifter into a waking volcano. Water sets lava to rock, lava melts ice, firedamp burns the plugs away. Tether the stranded crews and carry them to the hoist before the heat takes your hull.',
    accent: '#ff8a3d', accent2: '#7fd6ff',
    controls: [['Fly', 'stick'], ['Aim and fire', 'RS'], ['Fire ahead', 'A'], ['Use tool', 'RT2'], ['Tether', 'LT2'], ['Switch tool', 'Y'], ['Shield burst', 'B']],
    tips: 'Lava heats the hull from a distance: dive through water to shed it. The tank fills whenever the hull is wet. Soft rock crumbles under the cutter, hard rock never does.',
    tracks: ['magma-ice', 'magma-boss'],
    voices: ['magma'].concat(Object.keys(LINES)),
    create
  });
})();
