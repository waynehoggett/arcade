'use strict';
/* Aussie Trail: a 3D character platformer. Pocket the quokka and six trail mates met along the way (a wombat, an echidna,
   a platypus, an emu, a kangaroo and a sugar glider, each with a perk of its own) run, spin and belly-slide along island
   trails to bring home the opals of the great lamp: three worlds of four trails and a boss each, a world map to walk,
   three leaves to earn on every trail, new moves that open old secrets, and a storm to outrun at the very end.
   (The game began under another name, with the quokka alone: its id, file, music and save key keep that word.) */
(function () {
  const { clamp, rand, pick, chance, TAU, lerp, damp, smooth } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx, G3 = AG.gl3d;
  const ID = 'quokka';

  const RUN = 8.6, GRAV = 38, JUMP = 14, JUMP2 = 12.6, PR = 0.5, TALL = 1.35, LOW = 0.62, WATER = 0, BOTTOM = -3.4;
  const DJ = 1, POUND = 2, LEAP = 4;
  const C = {
    gold: '#f0c257', opal: '#8fe6d6', heart: '#e9656d', ink: 'rgba(13,17,24,0.74)', ink2: 'rgba(13,17,24,0.5)', line: 'rgba(255,255,255,0.16)',
    text: '#f5f0e6', dim: '#b8b2a4', good: '#a4d97c', bad: '#e9656d', leafA: '#93c66c', leafB: '#86e0d3', leafC: '#f0c257', scarf: '#2fa79d'
  };

  /* ---------- the four places: light, sky, water and the colours the land is built from ---------- */
  const THEMES = {
    salt: {
      name: 'Saltbush Shallows', zen: '#3f6f96', hor: '#e2c3ae', fog: '#dcc2b2', fogNear: 48, fogFar: 190, sun: [0.5, 0.62, 0.44], sunCol: '#ffe6c2', amb: '#3a3946', sky: '#7c93a8',
      cloudA: '#fbeadb', cloudB: '#b9a3a6', cov: 0.5, stars: 0, sunSize: 0.9993,
      shallow: '#bd8496', deep: '#744a66', foam: '#f2e2dc', refl: '#cfaeac', rough: 0.3, mirror: 0.16, glint: 0.45, walpha: 0.86, shoal: 7.5,
      top: ['#d3be93', '#84935b', '#9c9a6a'], side: ['#cdb68c', '#957a5e'], wood: ['#a08562', '#87704f'], rock: '#c2ad8c', sand: '#c9ad92', speck: '#fff4df', speckAmt: 0.5, cloudSh: 0.8,
      leaf: ['#7f8f5b', '#9aa673', '#687d4d'], accent: '#dc9aa9', bloom: 0.12, mist: 0, air: 'pollen', lift: 0, flankY: [-0.2, 1.1], shim: 0.5
    },
    reach: {
      name: 'Lighthouse Reach', zen: '#2c3a66', hor: '#e79a62', fog: '#c98864', fogNear: 50, fogFar: 200, sun: [-0.5, 0.34, -0.6], sunCol: '#ffbe82', amb: '#463c50', sky: '#7c7096',
      cloudA: '#ffc48a', cloudB: '#6a5573', cov: 0.46, stars: 0, sunSize: 0.9988,
      shallow: '#2f7c82', deep: '#10304a', foam: '#f2d6c2', refl: '#d98e66', rough: 0.75, mirror: 0.05, glint: 0.8, walpha: 0.9, shoal: 3.4,
      top: ['#cdb88f', '#68824f', '#7e7650'], side: ['#d6c6a6', '#a88c70'], wood: ['#8f6f52', '#765a42'], rock: '#bfae90', sand: '#8a8a78', speck: '#f0a6b8', speckAmt: 0.42, cloudSh: 0.5,
      leaf: ['#5e7a4a', '#7c9358', '#4c6642'], accent: '#ffbe82', bloom: 0.2, mist: 0, air: 'spray', lift: 0.08, flankY: [-6, 5], shim: 0.7
    },
    karri: {
      name: 'Karri Night', zen: '#060b1e', hor: '#173450', fog: '#122a42', fogNear: 30, fogFar: 150, sun: [0.38, 0.72, 0.3], sunCol: '#9ab8f2', amb: '#1a2540', sky: '#2c4868',
      cloudA: '#3c5878', cloudB: '#0c1830', cov: 0.56, stars: 1, sunSize: 0.9986,
      shallow: '#1d5560', deep: '#06131f', foam: '#8fd0d6', refl: '#1c3c58', rough: 0.2, mirror: 0.16, glint: 0.9, walpha: 0.9, shoal: 6,
      top: ['#6a6350', '#2f5a3e', '#244836'], side: ['#57473a', '#2a2420'], wood: ['#6b5a44', '#584936'], rock: '#56605c', sand: '#2a3a3a', speck: '#7df0c4', speckAmt: 0.22, cloudSh: 0.3,
      leaf: ['#2f5c40', '#3f7350', '#244a36'], accent: '#7df0c4', bloom: 0.34, mist: 0.55, air: 'fireflies', lift: 0.3, flankY: [-0.6, 0.9], shim: 0.35
    },
    storm: {
      name: 'Storm Front', zen: '#10151f', hor: '#465160', fog: '#394352', fogNear: 34, fogFar: 150, sun: [-0.3, 0.52, 0.55], sunCol: '#b4c0d2', amb: '#272d3a', sky: '#48566c',
      cloudA: '#56627a', cloudB: '#161b26', cov: 0.3, stars: 0, sunSize: 2,
      shallow: '#386470', deep: '#0c1b28', foam: '#dbe6ec', refl: '#465160', rough: 1.25, mirror: 0.04, glint: 0.3, walpha: 0.92, shoal: 4,
      top: ['#78725f', '#4c634e', '#3d5043'], side: ['#67635c', '#383634'], wood: ['#6a5c4c', '#57493c'], rock: '#5e5c58', sand: '#39403f', speck: '#a4b8c4', speckAmt: 0.5, cloudSh: 0.2,
      leaf: ['#4a6350', '#5b7560', '#3c5244'], accent: '#b4c0d2', bloom: 0.26, mist: 0.3, air: 'rain', lift: 0.22, flankY: [-3, 3], shim: 0.3
    },
    map: {
      name: 'The Island', zen: '#35608a', hor: '#e6c8a6', fog: '#d6bfa8', fogNear: 60, fogFar: 230, sun: [0.55, 0.6, 0.4], sunCol: '#ffe2ba', amb: '#3c3a48', sky: '#7890a6',
      cloudA: '#fbe8d6', cloudB: '#b0a0a6', cov: 0.52, stars: 0, sunSize: 0.9993,
      shallow: '#4aa6a4', deep: '#1c4a66', foam: '#fff1e2', refl: '#c4c0b8', rough: 0.5, mirror: 0.08, glint: 0.6, walpha: 0.88, shoal: 6.5,
      top: ['#d3be93', '#84935b', '#9c9a6a'], side: ['#cdb68c', '#957a5e'], wood: ['#a08562', '#87704f'], rock: '#c2ad8c', sand: '#8f9a86', speck: '#fff4df', speckAmt: 0.4, cloudSh: 0.8,
      leaf: ['#7f8f5b', '#9aa673', '#687d4d'], accent: '#f0c257', bloom: 0.14, mist: 0, air: 'pollen', lift: 0, flankY: [0, 1], shim: 0.5
    }
  };
  const WORLD_KEYS = ['salt', 'reach', 'karri', 'storm'];

  /* ---------- surfaces shaded per pixel ---------- */
  /* land: mottled tops with specks of flower or salt, banded cliff faces, cloud shade drifting over, round shadows under
     whatever is in the air, a wet line at the water and colour lost with depth below it */
  const GROUND = G3.material(`
  uniform vec4 uSh[12]; uniform float uShN; uniform vec3 uDeep, uShallow, uSpeck; uniform vec4 uWat;   // uWat: water level, specks, cloud shade, glow of specks
  void main() {
    vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
    if (dot(n, uEye - vW) < 0.0) n = -n;
    vec2 p = vW.xz;
    float n1 = fbm(p * 0.31), n2 = noise(p * 2.7 + 5.0), top = smoothstep(0.55, 0.8, n.y);
    float n3 = noise(p * 8.5 + 17.0), n4 = noise(vec2(p.x * 21.0, p.y * 13.0) + 2.0);
    vec3 tc = vCol * (0.8 + 0.4 * n1) * (0.9 + 0.2 * n2) * (0.92 + 0.16 * n3) * (0.95 + 0.1 * n4);
    tc *= 1.0 - 0.16 * smoothstep(0.6, 0.72, noise(p * 4.6 + 31.0)) * smoothstep(0.45, 0.6, n1);
    float sp = smoothstep(0.8, 0.86, noise(p * 6.1 + 11.0)) * smoothstep(0.42, 0.66, noise(p * 0.45 + 3.0)) * uWat.y;
    tc = mix(tc, uSpeck, sp * 0.7);
    float band = vW.y * 1.1 + noise(p * 0.22) * 1.5 + noise(vec2(p.x + p.y, vW.y) * 0.9) * 0.3, fb = fract(band);
    float st = smoothstep(0.4, 0.5, fb) * (1.0 - smoothstep(0.88, 0.98, fb));
    vec3 sc = vCol * (0.72 + 0.22 * st + 0.22 * noise(vec2(p.x + p.y, vW.y * 2.0) * 1.3));
    vec3 col = mix(sc, tc, top);
    float d = max(dot(n, uSun), 0.0);
    float shade = mix(1.0, 0.66 + 0.34 * smoothstep(0.36, 0.62, fbm(p * 0.035 + uTime * 0.012)), uWat.z);
    int cnt = int(uShN);
    for (int i = 0; i < 12; i++) {
      if (i >= cnt) break;
      vec4 s = uSh[i]; float h = s.y - vW.y;
      if (h > -0.3) { float q = length(p - s.xz) / (s.w * (1.0 + max(h, 0.0) * 0.05)); shade *= 1.0 - 0.58 * smoothstep(1.0, 0.25, q) * clamp(1.0 - h / 11.0, 0.18, 1.0) * top; }
    }
    vec3 lit = col * (uAmb + uSunCol * d * 0.8 * shade + uSkyCol * (n.y * 0.5 + 0.5) * 0.42 * (0.55 + 0.45 * shade));
    lit += uSpeck * sp * uWat.w * top;
    float dep = uWat.x - vW.y;
    lit *= mix(1.0, 0.7, smoothstep(-0.5, -0.05, dep));
    if (dep > 0.0) {
      vec2 q = p * 0.5; float t = uTime * 0.5;
      float c1 = noise(q + vec2(t, t * 0.6)), c2 = noise(q * 1.7 - vec2(t * 0.8, t));
      float ca = (pow(1.0 - abs(c1 - 0.5) * 2.0, 8.0) * 0.7 + pow(1.0 - abs(c2 - 0.5) * 2.0, 10.0) * 0.4) * exp(-dep * 0.35) * top;
      lit += uSunCol * vCol * ca * 0.5;
      lit = mix(lit * mix(vec3(1.0), uShallow * 1.5, smoothstep(0.0, 1.2, dep)), uDeep, 1.0 - exp(-dep * 0.42));
    }
    o = vec4(mix(lit, uFog, fogAt()), 1.0);
  }`);

  /* water: crossing swells, sky in the surface, a sun path, shallows around every island (uTex holds the distance to
     the nearest shore) and foam where it laps the land */
  const WATERM = G3.material(`
  uniform vec3 uDeep, uShallow, uFoam, uHor; uniform vec4 uMap, uWP; uniform float uShoal;      // uMap: origin x z, 1 / size x z.  uWP: roughness, mirror, glint, depth alpha
  float swell(vec2 p, float t) {
    vec2 q = p + 2.5 * vec2(noise(p * 0.06 + t * 0.03), noise(p * 0.06 + 7.0 - t * 0.03));
    return 0.5 + (sin(dot(q, vec2(0.23, 0.13)) + t * 0.9) * 0.3 + sin(dot(q, vec2(-0.15, 0.33)) + t * 1.15) * 0.22 + sin(dot(q, vec2(0.46, -0.29)) + t * 1.6) * 0.16 + sin(dot(q, vec2(0.83, 0.61)) + t * 2.3) * 0.1) * 0.64;
  }
  void main() {
    vec2 p = vW.xz; float t = uTime, sd = texture(uTex, (p - uMap.xy) * uMap.zw).r;
    float e = 0.45, a = swell(p, t), rough = uWP.x;
    vec2 rp = mat2(0.8, 0.6, -0.6, 0.8) * p * 1.3 + vec2(t * 0.5, -t * 0.4);
    float r0 = noise(rp), rx = noise(rp + vec2(0.6, 0.0)), rz = noise(rp + vec2(0.0, 0.6));
    vec3 n = normalize(vec3((a - swell(p + vec2(e, 0.0), t)) * 3.0 * rough + (r0 - rx) * 0.2 * (0.35 + rough), 1.0, (a - swell(p + vec2(0.0, e), t)) * 3.0 * rough + (r0 - rz) * 0.2 * (0.35 + rough)));
    vec3 v = normalize(uEye - vW);
    float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0), k = smoothstep(0.2, uShoal, sd);
    vec3 light = uAmb * 1.25 + uSunCol * (0.3 + 0.45 * max(dot(n, uSun), 0.0)) + uSkyCol * 0.4;
    vec3 col = mix(uShallow, uDeep, k) * light * (0.86 + 0.28 * a);
    float alpha = mix(0.46, uWP.w, k);
    float sky = clamp(fres * 0.75 + uWP.y, 0.0, 0.92);
    col = mix(col, uHor * (0.9 + 0.2 * noise(p * 0.03 + t * 0.01)), sky); alpha = mix(alpha, 1.0, sky * 0.85);
    float sp = pow(max(dot(reflect(-uSun, n), v), 0.0), 110.0);
    col += uSunCol * sp * uWP.z; alpha = max(alpha, sp);
    float lap = sin(t * 1.2 + noise(p * 0.2) * 8.0) * 0.5 + 0.5, gr = fbm(p * 0.7 + vec2(t * 0.2, -t * 0.15)) * 1.07;
    float edge = smoothstep(0.36 + lap * 0.3, 0.02, sd + (gr - 0.5) * 0.55) * (0.45 + 0.4 * smoothstep(0.3, 0.6, gr));
    float bandF = smoothstep(0.32, 0.0, abs(sd - (1.25 + lap * 0.6))) * smoothstep(0.45, 0.62, gr) * 0.32;
    float caps = smoothstep(0.78, 0.98, a + (r0 - 0.5) * 0.2) * rough * smoothstep(0.38, 0.6, gr) * 0.7;
    float foam = clamp(edge + bandF + caps, 0.0, 1.0);
    col = mix(col, uFoam * (uAmb + uSunCol * 0.55 + uSkyCol * 0.35 + 0.08), foam); alpha = mix(alpha, 0.95, foam);
    col = mix(col, uFog, fogAt());
    o = vec4(col * alpha * uAlpha, alpha * uAlpha);
  }`);

  /* the sky, drawn on a dome around the eye: gradient, sun or moon, drifting cloud, stars, lightning in the cloud base */
  const SKY = G3.material(`
  uniform vec3 uZen, uHor, uSunDir, uCloudA, uCloudB; uniform vec4 uSkyP;      // cloud cover, stars, lightning, cos of the sun's size
  void main() {
    vec3 d = normalize(vW - uEye); float h = d.y;
    vec3 col = mix(uHor, uZen, pow(clamp(h * 1.15, 0.0, 1.0), 0.58));
    float sd = max(dot(d, uSunDir), 0.0);
    col += uSunCol * (pow(sd, 8.0) * 0.2 + pow(sd, 80.0) * 0.38);
    vec2 q = d.xz / (max(h, 0.0) + 0.17) * 1.05 + vec2(uTime * 0.008, uTime * 0.003);
    float c = fbm(q) * 0.66 + fbm(q * 2.7 + 9.0) * 0.34;
    float m = smoothstep(uSkyP.x, uSkyP.x + 0.24, c) * smoothstep(0.0, 0.13, h);
    if (uSkyP.y > 0.0) {
      vec2 sg = d.xz / (abs(h) + 0.35) * 46.0; float hs = hash(floor(sg));
      float st = step(0.955, hs) * smoothstep(0.42, 0.08, length(fract(sg) - 0.5)) * (0.55 + 0.45 * sin(uTime * (1.0 + hs * 3.0) + hs * 40.0));
      col += vec3(0.8, 0.9, 1.0) * st * uSkyP.y * smoothstep(0.02, 0.3, h) * (1.0 - m);
    }
    col = mix(col, uSunCol * 1.2 + 0.1, smoothstep(uSkyP.w, uSkyP.w + 0.0005, sd) * (1.0 - m * 0.8));
    vec3 cc = mix(uCloudA, uCloudB, smoothstep(uSkyP.x + 0.04, uSkyP.x + 0.46, c)) + uSunCol * pow(sd, 5.0) * 0.22;
    cc += vec3(0.72, 0.8, 1.0) * uSkyP.z * (0.5 + 0.5 * noise(q * 0.7 + 3.0));
    col = mix(col, cc, m * 0.94);
    col += vec3(0.6, 0.68, 0.9) * uSkyP.z * 0.18;
    col = mix(col, uFog, smoothstep(0.1, 0.0, h));
    o = vec4(col, 1.0);
  }`);

  /* leaves: light flickering through them as they move, warm when the sun is behind */
  const FOLIAGE = G3.material(`
  uniform vec4 uFol;      // shimmer, back light, lift, -
  void main() {
    vec3 nf = normalize(cross(dFdx(vW), dFdy(vW))); vec3 v = normalize(uEye - vW);
    if (dot(nf, v) < 0.0) nf = -nf;
    vec3 n = normalize(mix(nf, vec3(0.0, 1.0, 0.0), 0.3));
    float s = noise(vW.xz * 1.9 + vec2(uTime * 0.8, uTime * 0.55) + vW.y * 0.7), s2 = noise(vW.xz * 0.4 + uTime * 0.15);
    vec3 col = vCol * (0.78 + 0.3 * s2 + 0.2 * s);
    float d = max(dot(n, uSun), 0.0), back = max(dot(-nf, uSun), 0.0);
    vec3 lit = col * (uAmb * (1.0 + uFol.z) + uSunCol * (d * 0.75 + back * uFol.y) + uSkyCol * (n.y * 0.5 + 0.5) * 0.42);
    lit += uSunCol * col * pow(s, 5.0) * uFol.x * (0.35 + d);
    o = vec4(mix(lit, uFog, fogAt()), 1.0);
  }`);

  /* fur and other soft things: each part is lit as the rounded shape it stands for, with a soft rim against the sky */
  const FURM = G3.material(`
  uniform vec3 uCen; uniform vec4 uFur;      // roundness, white flash (below zero: a dark silhouette), lift in the dark, rim
  void main() {
    vec3 nf = normalize(cross(dFdx(vW), dFdy(vW))); vec3 v = normalize(uEye - vW);
    if (dot(nf, v) < 0.0) nf = -nf;
    vec3 n = normalize(mix(nf, normalize(vW - uCen), uFur.x));
    float d = dot(n, uSun) * 0.5 + 0.5; d *= d;
    float lum = dot(vCol, vec3(0.3, 0.5, 0.2));
    vec3 lit = vCol * (uAmb * (1.0 + uFur.z * 1.4) + uSunCol * d * 0.86 + uSkyCol * (n.y * 0.5 + 0.5) * (0.42 + uFur.z));
    float rim = pow(1.0 - max(dot(n, v), 0.0), 2.6);
    lit += (uSunCol * 0.45 + uSkyCol * 0.55) * rim * uFur.w * (0.3 + lum);
    lit += uSunCol * pow(max(dot(reflect(-uSun, n), v), 0.0), 36.0) * smoothstep(0.24, 0.05, lum) * 0.9;
    lit = uFur.y < 0.0 ? mix(lit, vec3(0.035, 0.045, 0.07) + rim * 0.1, -uFur.y) : mix(lit, vec3(1.0), uFur.y);
    o = vec4(mix(lit, uFog, fogAt() * 0.7) * uAlpha, uAlpha);
  }`);

  /* low mist lying over the water */
  const MISTM = G3.material(`
  uniform vec4 uMist;      // amount, scale, drift, -
  void main() {
    vec2 p = vW.xz; float t = uTime * uMist.z;
    float f = noise(p * uMist.y + vec2(t, t * 0.6)) * 0.6 + noise(p * uMist.y * 2.3 - vec2(t * 0.7, t)) * 0.4;
    float a = smoothstep(0.34, 0.82, f) * uMist.x * smoothstep(2.0, 10.0, length(uEye - vW)) * (1.0 - fogAt());
    o = vec4((uFog * 1.2 + uSkyCol * 0.25) * a, a);
  }`);

  /* ---------- small maths: model matrices that can be chained (root, then head, then ears) ---------- */
  const rgb = G3.rgb;
  function mset(o, x, y, z, yaw, pitch, roll, sx, sy, sz) {
    const ca = Math.cos(yaw || 0), sa = Math.sin(yaw || 0), cp = Math.cos(pitch || 0), sp = Math.sin(pitch || 0), cr = Math.cos(roll || 0), sr = Math.sin(roll || 0);
    if (sx === undefined) sx = 1; if (sy === undefined) sy = sx; if (sz === undefined) sz = sx;
    o[0] = cp * ca * sx; o[1] = sp * sx; o[2] = cp * sa * sx; o[3] = 0;
    o[4] = (-cr * sp * ca - sr * sa) * sy; o[5] = cr * cp * sy; o[6] = (-cr * sp * sa + sr * ca) * sy; o[7] = 0;
    o[8] = (sr * sp * ca - cr * sa) * sz; o[9] = -sr * cp * sz; o[10] = (sr * sp * sa + cr * ca) * sz; o[11] = 0;
    o[12] = x; o[13] = y; o[14] = z; o[15] = 1;
    return o;
  }
  function mmul(o, a, b) {
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      o[c * 4 + 3] = 0;
    }
    o[15] = 1;
    return o;
  }
  const mat = () => new Float32Array(16);
  const MA = mat(), MB = mat(), MC = mat(), MD = mat(), ME = mat(), MF = mat(), MG = mat(), MH = mat(), MR = mat(), MT = mat();
  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));

  /* an ellipsoid: col may be a function of the outward direction (x forward, y up, z side) for patches of colour; tilt leans it in the x-y plane */
  function ell(g, x, y, z, rx, ry, rz, col, seg, tilt) {
    const n = seg || 10, m = Math.max(3, n >> 1), ct = Math.cos(tilt || 0), st = Math.sin(tilt || 0), fn = typeof col === 'function';
    const pt = (i, j) => { const th = j / m * Math.PI, ph = i / n * TAU, s = Math.sin(th), px = Math.cos(ph) * s * rx, py = Math.cos(th) * ry; return [x + px * ct - py * st, y + px * st + py * ct, z + Math.sin(ph) * s * rz]; };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
      let cc = col;
      if (fn) { const th = (j + 0.5) / m * Math.PI, ph = (i + 0.5) / n * TAU, s = Math.sin(th); cc = col(Math.cos(ph) * s, Math.cos(th), Math.sin(ph) * s); }
      if (j === 0) g.tri(a, c, d, cc); else if (j === m - 1) g.tri(a, b, d, cc); else g.quad(a, b, c, d, cc);
    }
    return g;
  }

  /* ---------- meshes shared by every stage, built on first use ---------- */
  let M = null;
  const FUR = '#94775a', FUR_D = '#6b533e', CREAM = '#d3b993', PINK = '#c98f86', NOSE = '#2b1d1b', EYE = '#1d1412';
  const hx2 = v => { const s = Math.round(clamp(v, 0, 255)).toString(16); return s.length < 2 ? '0' + s : s; };
  const mixHex = (a, b, t) => { const k = clamp(t, 0, 1), pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16); return '#' + hx2((pa >> 16) + ((pb >> 16) - (pa >> 16)) * k) + hx2(((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * k) + hx2((pa & 255) + ((pb & 255) - (pa & 255)) * k); };
  const sst = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function buildMeshes() {
    M = {};
    let g;
    /* Pocket the quokka, in parts so every piece can move: nose toward +x, feet at y = 0 */
    const coat = (nx, ny, nz) => mixHex(mixHex(FUR, FUR_D, sst(0.1, -0.9, nx) * 0.38 + sst(0.5, 1, ny) * 0.25), CREAM, sst(0.2, 0.75, nx) * sst(0.7, 0.1, ny) * (1 - 0.6 * Math.abs(nz)) * 0.92);
    g = G3.geo();
    ell(g, -0.13, 0.43, 0, 0.45, 0.39, 0.45, coat, 20);                                                                     // haunches
    ell(g, 0.05, 0.69, 0, 0.33, 0.37, 0.35, coat, 18, -0.2);                                                                // chest
    g.paint = 1; g.cyl(0.07, 0.9, 0, 0.31, 0.12, 12, '#ffffff', 0.25, '#e4e4e4'); ell(g, -0.25, 0.98, 0, 0.1, 0.075, 0.1, '#f0f0f0', 6); g.paint = 0;   // neckerchief and its knot
    M.body = g.build();
    g = G3.geo();                                                                                                           // head, from the neck
    ell(g, 0.1, 0.3, 0, 0.42, 0.37, 0.45, (nx, ny, nz) => mixHex(mixHex(FUR, FUR_D, sst(0.45, 1, ny) * 0.5 + sst(-0.3, -1, nx) * 0.25), CREAM, sst(0.15, 0.8, nx) * sst(0.3, -0.35, ny) * 0.85), 20);
    for (const s of [1, -1]) ell(g, 0.25, 0.15, s * 0.245, 0.2, 0.165, 0.2, (nx, ny) => mixHex(CREAM, FUR, sst(0.0, 0.8, ny) * 0.8 + sst(0.2, -0.8, nx) * 0.5), 12);   // cheeks
    ell(g, 0.42, 0.2, 0, 0.19, 0.14, 0.175, (nx, ny) => mixHex(CREAM, FUR, sst(0.35, 1, ny) * 0.55), 12);                     // muzzle
    ell(g, 0.6, 0.27, 0, 0.058, 0.05, 0.088, NOSE, 8);
    for (let i = -11; i <= 11; i++) { const f = i / 11, a = f * 1.12; ell(g, 0.42 + Math.cos(a) * 0.187, 0.158 + f * f * 0.075, Math.sin(a) * 0.172, 0.013, 0.012, 0.014, NOSE, 5); }   // the smile
    ell(g, 0.612, 0.2, 0, 0.011, 0.04, 0.011, NOSE, 5);
    M.head = g.build();
    g = G3.geo();
    for (const s of [1, -1]) { ell(g, 0, 0, s * 0.215, 0.052, 0.088, 0.074, EYE, 10); ell(g, 0.043, 0.036, s * 0.215 - 0.022, 0.019, 0.027, 0.025, '#ffffff', 6); ell(g, 0.045, -0.034, s * 0.215 + 0.026, 0.01, 0.012, 0.012, '#c8d4dc', 5); }
    M.eyes = g.build();
    g = G3.geo();
    for (const s of [1, -1]) for (let i = -4; i <= 4; i++) ell(g, 0.035, 0.035 - i * i * 0.0055, s * 0.215 + i * 0.021, 0.022, 0.017, 0.017, EYE, 5);
    M.eyesHappy = g.build();
    g = G3.geo();
    for (const s of [1, -1]) for (let i = -3; i <= 3; i++) { ell(g, 0.035, i * 0.021, s * 0.215 + i * 0.021, 0.022, 0.016, 0.016, EYE, 5); ell(g, 0.035, -i * 0.021, s * 0.215 + i * 0.021, 0.022, 0.016, 0.016, EYE, 5); }
    M.eyesHurt = g.build();
    g = G3.geo(); ell(g, 0.5, 0.1, 0, 0.075, 0.07, 0.095, '#6e2a30', 8); ell(g, 0.52, 0.072, 0, 0.05, 0.035, 0.058, '#d88484', 6); M.mouth = g.build();
    g = G3.geo(); ell(g, 0, 0.15, 0, 0.07, 0.175, 0.145, (nx, ny) => mixHex(FUR_D, FUR, sst(0.6, -0.6, ny) * 0.7), 10); ell(g, 0.04, 0.145, 0, 0.045, 0.125, 0.095, PINK, 8); M.ear = g.build();
    g = G3.geo(); ell(g, 0.04, -0.14, 0, 0.085, 0.18, 0.085, (nx, ny) => mixHex(FUR, FUR_D, sst(0, -1, ny) * 0.6), 8, 0.3); ell(g, 0.1, -0.29, 0, 0.078, 0.07, 0.078, FUR_D, 6); M.arm = g.build();
    g = G3.geo(); ell(g, 0, -0.04, 0, 0.18, 0.21, 0.14, FUR, 10); ell(g, 0.17, -0.275, 0, 0.31, 0.072, 0.145, (nx, ny) => mixHex(FUR_D, '#4f3c2e', sst(0.2, 1, nx) * 0.6), 10); M.leg = g.build();
    g = G3.geo(); ell(g, -0.17, 0, 0, 0.27, 0.12, 0.12, (nx, ny) => mixHex(FUR_D, FUR, sst(0.3, -0.6, ny) * 0.6), 8); M.tail = g.build();
    g = G3.geo(); g.paint = 1; g.tri([0, 0.03, 0.03], [-0.36, 0.07, 0.11], [-0.32, -0.04, 0.02], '#ffffff'); g.tri([0, 0.03, -0.03], [-0.3, 0.0, -0.13], [-0.27, -0.09, -0.03], '#dcdcdc'); g.paint = 0; M.scarf = g.build();

    /* plain pieces */
    g = G3.geo(); g.ball(0, 0, 0, 1, '#ffffff', 18); M.dome = g.build();
    g = G3.geo(); g.paint = 1; g.quad([-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1], '#ffffff'); M.plane = g.build();
    g = G3.geo(); g.disc(0, 0, 0, 1, 14, '#000000'); M.shadow = g.build();
    g = G3.geo(); g.paint = 1; g.disc(0, 0, 0, 1, 26, '#ffffff', 0.82); M.ring = g.build();
    g = G3.geo(); g.paint = 1; g.disc(0, 0, 0, 1, 40, '#ffffff', 0.93); M.ringThin = g.build();
    g = G3.geo(); g.paint = 1; for (let i = 0; i < 16; i++) { const a0 = i / 16 * TAU, a1 = (i + 1) / 16 * TAU; g.tri([0, 0, 0], [Math.cos(a0), 0, Math.sin(a0)], [Math.cos(a1), 0, Math.sin(a1)], '#ffffff'); } M.disc = g.build();
    // a light pool: bright in the middle, nothing at the rim (drawn additively)
    g = G3.geo(); g.paint = 1;
    for (let i = 0; i < 14; i++) { const a0 = i / 14 * TAU, a1 = (i + 1) / 14 * TAU, v = g.v; g.tri([0, 0, 0], [Math.cos(a0), 0, Math.sin(a0)], [Math.cos(a1), 0, Math.sin(a1)], '#ffffff'); const base = v.length - 21; for (const k of [1, 2]) for (let q = 3; q < 6; q++) v[base + k * 7 + q] = 0; }
    M.pool = g.build();
    // the swish of a tail-whip: a flat crescent
    g = G3.geo(); g.paint = 1;
    for (let i = 0; i < 12; i++) { const a0 = i / 12 * 3.6, a1 = (i + 1) / 12 * 3.6, w0 = Math.sin(i / 12 * Math.PI) * 0.34, w1 = Math.sin((i + 1) / 12 * Math.PI) * 0.34; g.quad([Math.cos(a0) * (1 - w0), 0, Math.sin(a0) * (1 - w0)], [Math.cos(a0), 0, Math.sin(a0)], [Math.cos(a1), 0, Math.sin(a1)], [Math.cos(a1) * (1 - w1), 0, Math.sin(a1) * (1 - w1)], '#ffffff'); }
    M.swish = g.build();

    /* things to gather */
    g = G3.geo(); g.ball(0, 0, 0, 0.27, '#f1c552', 7);
    for (let i = 0; i < 11; i++) { const b = Math.acos(1 - 2 * (i + 0.5) / 11), a = i * 2.4; ell(g, Math.sin(b) * Math.cos(a) * 0.27, Math.cos(b) * 0.27, Math.sin(b) * Math.sin(a) * 0.27, 0.095, 0.095, 0.095, i % 2 ? '#ffe7a0' : '#f7d877', 4); }
    M.puff = g.build();
    g = G3.geo(); g.paint = 1; g.cyl(0, 0, 0, 0.36, 0.44, 6, '#ffffff', 0); g.cyl(0, 0, 0, 0.36, -0.3, 6, '#cfcfcf', 0); g.paint = 0; M.opal = g.build();
    g = G3.geo(); ell(g, 0, 0, 0, 0.2, 0.3, 0.2, '#e9656d', 8); g.cyl(0, 0.2, 0, 0.14, 0.3, 6, '#e9656d', 0); ell(g, 0.07, 0.08, 0.07, 0.05, 0.08, 0.05, '#ffd0d0', 5); M.nectar = g.build();
    // pods: a husk that springs open, a stone-shelled one, and one drifting on a seed parachute
    const podBody = (shell, valve) => { ell(g, 0, 0.56, 0, 0.52, 0.56, 0.52, shell, 9); for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + r * 0.45, yy = 0.3 + r * 0.27, rr = 0.5 * Math.sqrt(Math.max(0.05, 1 - Math.pow((yy - 0.56) / 0.56, 2))); ell(g, Math.cos(a) * rr, yy, Math.sin(a) * rr, 0.1, 0.07, 0.1, valve, 5); } };
    g = G3.geo(); g.jit = 0.05; podBody('#9b6c41', '#dcb27c'); g.cyl(0, 1.08, 0, 0.05, 0.16, 4, '#5a4026'); g.tri([0, 1.22, 0], [0.34, 1.34, 0.1], [0.3, 1.2, -0.12], '#7f9a58'); M.husk = g.build();
    g = G3.geo(); g.jit = 0.08; podBody('#8e8b88', '#6c6a68'); g.box(0, 0.56, 0, 1.1, 0.13, 1.1, '#5d5b5a', 0.96); g.box(0.1, 0.9, 0.36, 0.5, 0.05, 0.05, '#3c3b3a'); g.box(-0.3, 0.3, 0.42, 0.05, 0.3, 0.05, '#3c3b3a'); M.stone = g.build();
    g = G3.geo(); g.jit = 0.05; podBody('#b98a55', '#f0d8a8'); g.cyl(0, 1.1, 0, 0.03, 0.75, 4, '#e9e2d0');
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; g.tri([0, 1.85, 0], [Math.cos(a) * 0.85, 2.12, Math.sin(a) * 0.85], [Math.cos(a + 0.2) * 0.8, 2.08, Math.sin(a + 0.2) * 0.8], '#f6f1e4'); }
    M.float = g.build();
    // a drumcap to bounce on (unit footprint, top at y = 0)
    g = G3.geo(); g.cyl(0, -0.75, 0, 0.3, 0.5, 8, '#c9b48e', 0.36); g.paint = 1; g.cyl(0, -0.25, 0, 0.56, 0.25, 12, '#d0d0d0', 0.5, '#ffffff'); g.paint = 0; g.disc(0, 0.01, 0, 0.3, 12, '#fff3da', 0.2); g.disc(0, 0.012, 0, 0.1, 8, '#fff3da'); M.drum = g.build();

    /* moving ground, each a unit square with its top at y = 0 */
    g = G3.geo(); g.jit = 0.06;
    for (let i = 0; i < 5; i++) g.box(0, -0.09, -0.4 + i * 0.2, 1, 0.18, 0.185, i % 2 ? '#a08562' : '#8c7352');
    for (const s of [1, -1]) { g.box(s * 0.34, -0.26, 0, 0.12, 0.16, 1.04, '#6f5a40'); g.rodZ(s * 0.3, -0.46, 0, 0.2, 0.8, 7, '#b0703f'); g.box(s * 0.3, -0.46, 0.28, 0.42, 0.42, 0.04, '#6f5a40'); g.box(s * 0.3, -0.46, -0.28, 0.42, 0.42, 0.04, '#6f5a40'); }
    M.raft = g.build();
    g = G3.geo(); g.jit = 0.07; g.paint = 1; g.box(0, -0.22, 0, 1, 0.44, 1, '#bdbdbd', 0.78, 0.78, '#ffffff'); g.paint = 0; g.box(0.1, 0.005, 0.05, 0.6, 0.012, 0.03, '#4a4038'); g.box(-0.16, 0.005, -0.2, 0.03, 0.012, 0.42, '#4a4038'); g.box(0.22, 0.005, 0.26, 0.03, 0.012, 0.3, '#4a4038'); M.crust = g.build();
    g = G3.geo(); g.jit = 0.06;
    for (let i = 0; i < 5; i++) g.box(-0.4 + i * 0.2, -0.08, 0, 0.185, 0.16, 1, i % 2 ? '#9a7f5e' : '#86704e');
    g.box(0, -0.24, 0, 1.06, 0.16, 0.14, '#5e4d38');
    for (const sx of [1, -1]) for (const sz of [1, -1]) g.box(sx * 0.46, 0.2, sz * 0.46, 0.07, 0.72, 0.07, '#5e4d38');
    for (const s of [1, -1]) g.box(s * 0.46, 0.5, 0, 0.04, 0.05, 0.96, '#c9b48e');
    M.lift = g.build();

    /* markers along the trail */
    g = G3.geo(); g.jit = 0.08;
    g.cyl(0, 0, 0, 0.62, 0.34, 7, '#9a958c', 0.5); g.cyl(0.04, 0.34, 0, 0.46, 0.3, 6, '#b5aea2', 0.36); g.cyl(-0.02, 0.64, 0.02, 0.3, 0.26, 6, '#8c877e', 0.22); g.cyl(0, 0.9, 0, 0.045, 1.9, 5, '#6a5844');
    M.cairn = g.build();
    g = G3.geo(); g.paint = 1; g.tri([0, 0, 0], [0.95, -0.22, 0], [0, -0.48, 0], '#ffffff'); g.paint = 0; M.pennant = g.build();
    g = G3.geo(); g.jit = 0.08;
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; ell(g, Math.cos(a) * 0.95, 0.12, Math.sin(a) * 0.95, 0.3, 0.2, 0.26, i % 2 ? '#8a7a62' : '#9c8b70', 6); }
    g.disc(0, 0.05, 0, 0.86, 12, '#17120f'); g.disc(0, 0.06, 0, 0.5, 10, '#090706');
    M.burrow = g.build();
    g = G3.geo(); g.jit = 0.06;                                                         // the trail lantern that ends a stage
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; g.tri([Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9], [Math.cos(a + 0.2) * 0.9, 0, Math.sin(a + 0.2) * 0.9], [0, 2.5, 0], '#7a6248'); }
    g.cyl(0, 2.3, 0, 0.1, 0.5, 5, '#5e4a36'); g.cyl(0, 2.8, 0, 0.42, 0.1, 6, '#b48a3c'); g.cyl(0, 3.62, 0, 0.42, 0.1, 6, '#b48a3c'); g.cyl(0, 3.72, 0, 0.34, 0.34, 6, '#8a6a2c', 0.04);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.box(Math.cos(a) * 0.36, 3.26, Math.sin(a) * 0.36, 0.05, 0.74, 0.05, '#b48a3c'); }
    M.lantern = g.build();
    g = G3.geo(); g.paint = 1; g.cyl(0, 2.9, 0, 0.3, 0.72, 6, '#ffffff', 0.3); g.paint = 0; M.lamp = g.build();
    g = G3.geo(); g.jit = 0.08;                                                         // a low arch to slide under: unit wide, opening 0.8 high
    g.box(0, 1.5, 0, 1, 1.4, 1.1, '#8d8478', 0.97, 0.85, '#a59c8e'); g.box(0, 0.86, 0, 1, 0.12, 1.16, '#6f675c');
    M.archBar = g.build();
    g = G3.geo(); g.jit = 0.08; g.box(0, 1.3, 0, 0.9, 2.6, 1.3, '#8d8478', 0.82, 0.86, '#a59c8e'); M.archPost = g.build();

    /* hazards */
    g = G3.geo(); g.jit = 0.1;
    for (let i = 0; i < 11; i++) { const a = i * 2.4, r = i === 0 ? 0 : 0.35 + (i % 3) * 0.24; g.cyl(Math.cos(a) * r, 0, Math.sin(a) * r, 0.2, 0.75 + (i % 4) * 0.14, 4, i % 2 ? '#5c4a3a' : '#6e5a44', 0); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; ell(g, Math.cos(a) * 0.8, 0.1, Math.sin(a) * 0.8, 0.34, 0.16, 0.3, '#5d6e48', 6); }
    M.thorn = g.build();
    g = G3.geo(); g.jit = 0.08; g.cyl(0, 0, 0, 0.95, 0.28, 9, '#a89c8c', 0.7, '#2a2624'); g.disc(0, 0.29, 0, 0.6, 9, '#1c1a18'); M.vent = g.build();
    g = G3.geo(); g.paint = 1; g.cyl(0, 0, 0, 0.55, 1, 8, '#ffffff', 0.8); g.paint = 0; M.jet = g.build();
    g = G3.geo(); g.jit = 0.07; g.rodZ(0, 0.72, 0, 0.72, 2.8, 9, '#7b5d42'); for (const s of [1, -1]) g.rodZ(0, 0.72, s * 1.41, 0.5, 0.04, 9, '#d2b98c'); g.box(0.3, 1.38, 0.4, 0.3, 0.16, 0.5, '#5d6e48'); g.box(-0.2, 0.1, -0.6, 0.24, 0.14, 0.6, '#5d6e48'); M.roller = g.build();
    g = G3.geo(); g.paint = 1; g.cyl(0, 0, 0, 0.35, 1, 5, '#ffffff', 0.12); g.paint = 0; M.bolt = g.build();

    /* creatures */
    g = G3.geo(); g.jit = 0.04;                                                         // scuttler: a shore crab
    g.paint = 1; ell(g, 0, 0.36, 0, 0.42, 0.26, 0.56, (nx, ny) => (ny > 0.15 ? '#ffffff' : '#d2d2d2'), 10);
    for (const s of [1, -1]) ell(g, 0.34, 0.3, s * 0.52, 0.2, 0.13, 0.15, '#f0f0f0', 7, 0.4);
    g.paint = 0;
    for (const s of [1, -1]) {
      g.cyl(0.2, 0.5, s * 0.2, 0.035, 0.26, 4, '#5a3a34'); ell(g, 0.2, 0.8, s * 0.2, 0.085, 0.085, 0.085, '#fbf7ee', 6); ell(g, 0.265, 0.8, s * 0.2, 0.04, 0.045, 0.045, EYE, 5);
      for (let k = -1; k <= 1; k++) g.box(-0.05 + k * 0.17, 0.12, s * 0.62, 0.07, 0.24, 0.07, '#5a3a34', 0.6);
    }
    M.scut = g.build();
    g = G3.geo(); g.jit = 0.04;                                                         // thornback: stomping it is a mistake
    g.paint = 1; ell(g, 0, 0.34, 0, 0.62, 0.3, 0.42, (nx, ny) => (ny < -0.2 ? '#fff0d8' : '#ffffff'), 10); ell(g, 0.62, 0.36, 0, 0.26, 0.2, 0.24, '#ffffff', 8); g.paint = 0;
    ell(g, -0.78, 0.26, 0, 0.3, 0.1, 0.1, '#b9966a', 6, 0.15);
    for (let i = 0; i < 9; i++) { const fx2 = -0.42 + (i % 3) * 0.36 + (i > 5 ? 0.1 : 0), fz = (Math.floor(i / 3) - 1) * 0.24; g.cyl(fx2, 0.52, fz, 0.1, 0.36, 4, '#4a352b', 0); }
    for (const s of [1, -1]) { ell(g, 0.78, 0.44, s * 0.13, 0.05, 0.06, 0.05, EYE, 5); for (const q of [0.3, -0.34]) g.box(q, 0.1, s * 0.4, 0.14, 0.2, 0.16, '#b9966a', 0.7); g.cyl(0.6, 0.5, s * 0.16, 0.06, 0.22, 4, '#4a352b', 0); }
    M.thornback = g.build();
    g = G3.geo(); g.jit = 0.08;                                                         // rockpot: armoured all round, soft on top
    g.cyl(0, 0, 0, 0.82, 0.74, 9, '#a39d93', 0.62, '#2e2928');
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.2; ell(g, Math.cos(a) * 0.74, 0.2 + (i % 3) * 0.16, Math.sin(a) * 0.74, 0.16, 0.13, 0.16, i % 2 ? '#c7c0b2' : '#8a857c', 5); }
    M.pot = g.build();
    g = G3.geo(); g.paint = 1; ell(g, 0, 0, 0, 0.36, 0.34, 0.36, '#ffffff', 9); g.paint = 0;
    for (const s of [1, -1]) { ell(g, 0.27, 0.1, s * 0.14, 0.075, 0.09, 0.075, '#fbf7ee', 6); ell(g, 0.33, 0.1, s * 0.14, 0.035, 0.045, 0.04, EYE, 5); }
    M.potHead = g.build();
    g = G3.geo(); g.jit = 0.03;                                                         // swooper: gull by day, something darker at night
    g.paint = 1; ell(g, 0, 0, 0, 0.44, 0.24, 0.25, (nx, ny) => (ny < -0.1 ? '#ffffff' : '#dedede'), 9); ell(g, 0.4, 0.14, 0, 0.2, 0.19, 0.19, '#ffffff', 8); g.tri([-0.4, 0.02, 0.12], [-0.4, 0.02, -0.12], [-0.78, 0.08, 0], '#c8c8c8'); g.paint = 0;
    g.rod(0.68, 0.11, 0, 0.065, 0.24, 5, '#f0aa48', 0.01);
    for (const s of [1, -1]) ell(g, 0.5, 0.2, s * 0.13, 0.04, 0.05, 0.04, EYE, 5);
    M.bird = g.build();
    g = G3.geo(); g.paint = 1; g.quad([0.16, 0, 0], [0.1, 0.03, 0.55], [-0.22, 0.03, 0.5], [-0.26, 0, 0], '#e6e6e6'); g.quad([0.1, 0.03, 0.55], [-0.02, 0, 1.08], [-0.26, 0, 0.92], [-0.22, 0.03, 0.5], '#bdbdbd'); g.paint = 0; M.wing = g.build();
    g = G3.geo(); g.paint = 1; g.cyl(0, 0, 0, 0.6, 0.5, 8, '#ffffff', 0.92); g.paint = 0; M.whirl = g.build();
    g = G3.geo(); g.jit = 0.06;                                                         // spitter: a plant with opinions
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.tri([0, 0.05, 0], [Math.cos(a - 0.3) * 0.5, 0.22, Math.sin(a - 0.3) * 0.5], [Math.cos(a) * 1.0, 0.04, Math.sin(a) * 1.0], i % 2 ? '#5f7f4a' : '#4f6c40'); }
    g.cyl(0, 0, 0, 0.14, 0.8, 5, '#5f7f4a', 0.1);
    M.spitBase = g.build();
    g = G3.geo(); g.paint = 1; ell(g, 0, 0, 0, 0.42, 0.38, 0.4, (nx) => (nx > 0.55 ? '#5a2a3a' : '#ffffff'), 10); g.paint = 0;
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.tri([0.3, Math.cos(a) * 0.2, Math.sin(a) * 0.2], [0.34, Math.cos(a + 0.5) * 0.3, Math.sin(a + 0.5) * 0.3], [0.62, Math.cos(a + 0.25) * 0.4, Math.sin(a + 0.25) * 0.4], '#f3d9a2'); }
    for (const s of [1, -1]) ell(g, 0.2, 0.3, s * 0.2, 0.06, 0.07, 0.06, EYE, 5);
    M.spitHead = g.build();
    g = G3.geo(); g.ball(0, 0, 0, 0.24, '#5a2a3a', 6); M.seed = g.build();

    /* the three guardians */
    g = G3.geo(); g.jit = 0.05;                                                         // a claw, from its joint
    g.paint = 1; ell(g, 0.5, 0, 0, 0.55, 0.26, 0.3, '#ffffff', 8); ell(g, 1.3, 0.16, 0, 0.62, 0.3, 0.42, '#f2f2f2', 9, 0.2); ell(g, 1.35, -0.22, 0, 0.5, 0.14, 0.3, '#d0d0d0', 8, -0.15); g.paint = 0;
    M.claw = g.build();
    g = G3.geo(); g.jit = 0.1;                                                          // salt grown on an old shell
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = i === 0 ? 0 : 0.5 + (i % 3) * 0.3; g.cyl(Math.cos(a) * r, 0, Math.sin(a) * r * 1.3, 0.2, 0.6 + (i % 4) * 0.22, 4, i % 2 ? '#fff0ee' : '#f1c8d0', 0); }
    M.crown = g.build();
    g = G3.geo(); g.jit = 0.04; g.box(0, 0.12, 0, 0.5, 0.24, 0.46, '#24304e'); g.box(0.2, 0.03, 0, 0.36, 0.06, 0.5, '#161d30'); g.box(0, 0.2, 0, 0.52, 0.06, 0.48, '#d9b24c'); ell(g, 0.26, 0.14, 0, 0.03, 0.07, 0.07, '#d9b24c', 5); M.hat = g.build();
    g = G3.geo(); g.jit = 0.03;                                                         // Mother Mopoke
    ell(g, 0, 1.5, 0, 1.25, 1.5, 1.3, (nx, ny, nz) => (nx > 0.35 && ny < 0.45 ? (Math.floor((ny + 1) * 5) % 2 ? '#d8c9a8' : '#b9a684') : '#4a4050'), 14);
    ell(g, 0.25, 2.75, 0, 0.95, 0.85, 1.05, (nx) => (nx > 0.45 ? '#cdbd9c' : '#3e3545'), 12);
    for (const s of [1, -1]) { g.cyl(0.1, 3.3, s * 0.62, 0.22, 0.62, 4, '#3e3545', 0); ell(g, 0.95, 2.86, s * 0.42, 0.2, 0.38, 0.38, '#f4ead0', 9); g.cyl(0.3, 0, s * 0.5, 0.22, 0.3, 5, '#c9a24a', 0.3); }
    g.rod(1.24, 2.6, 0, 0.14, 0.34, 4, '#c9a24a', 0.01);
    M.owl = g.build();
    g = G3.geo(); g.paint = 1; for (const s of [1, -1]) { ell(g, 1.12, 2.86, s * 0.42, 0.1, 0.25, 0.25, '#ffffff', 9); } g.paint = 0; for (const s of [1, -1]) ell(g, 1.2, 2.86, s * 0.42, 0.05, 0.12, 0.12, '#140c08', 6); M.owlEyes = g.build();
    g = G3.geo(); g.paint = 1; g.tri([0.3, 0, 0], [-0.3, 0, 0.14], [-0.3, 0, -0.14], '#ffffff'); g.tri([0.3, 0, 0], [-0.3, 0.14, 0], [-0.3, -0.14, 0], '#cfcfcf'); g.paint = 0; M.feather = g.build();
    // a wave of sand, wind or feathers crossing the arena: unit long (z), travelling along +x
    g = G3.geo(); g.paint = 1; g.quad([-0.9, 0, -0.5], [0.25, 0, -0.5], [0.25, 0, 0.5], [-0.9, 0, 0.5], '#8c8c8c'); g.quad([-0.9, 0, -0.5], [0, 1, -0.5], [0, 1, 0.5], [-0.9, 0, 0.5], '#ffffff'); g.quad([0, 1, -0.5], [0.25, 0, -0.5], [0.25, 0, 0.5], [0, 1, 0.5], '#dcdcdc'); g.paint = 0; M.wave = g.build();
    // the wall of a king wave: unit wide (x), cresting toward +z
    g = G3.geo(); g.paint = 1;
    const prof = [[-2.2, 0], [-1.2, 2.6], [0.1, 4.4], [1.3, 4.7], [2.0, 3.9], [1.5, 3.0], [1.9, 0]];
    for (let i = 0; i < prof.length - 1; i++) g.quad([-0.5, prof[i][1], prof[i][0]], [0.5, prof[i][1], prof[i][0]], [0.5, prof[i + 1][1], prof[i + 1][0]], [-0.5, prof[i + 1][1], prof[i + 1][0]], i === 2 || i === 3 ? '#ffffff' : i > 3 ? '#b4b4b4' : '#8a8a8a');
    g.paint = 0; M.kwave = g.build();
    buildMates();
  }

  /* ---------- the trail mates: seven Australian animals, each with a perk and a small price for it ----------
     stats are speed, jump, slide and spin out of five; `at` names the stop whose first clearing brings the animal along */
  const MATE = { run: 1, jump: 1, hearts: 3, whip: 0, whipT: 0.42, slideV: 13.4, slideT: 0.6, slideK: 1.45, pound: 1, chase: 1, glide: 0, guard: false, swim: false };
  const ANIMALS = [
    { key: 'quokka', name: 'Pocket', kind: 'quokka', at: null, scarf: '#2fa79d', stats: [3, 3, 3, 3], perk: 'The all-rounder: no weak spots, and a grin that never slips.' },
    { key: 'wombat', name: 'Biscuit', kind: 'wombat', at: '1-2', scarf: '#e0a43a', stats: [2, 3, 3, 3], perk: 'Built like a boulder: four hearts, and a Thump that shakes twice the ground. A little slower on the run.', run: 0.91, hearts: 4, pound: 1.6, chase: 0.92 },
    { key: 'echidna', name: 'Thistle', kind: 'echidna', at: '1-B', scarf: '#d2574c', stats: [2, 3, 3, 5], perk: 'Spines out: a longer, wider spin, and nothing can hurt Thistle in the middle of it. Short legs, so a slower run.', run: 0.94, whip: 0.75, whipT: 0.6, guard: true, chase: 0.95 },
    { key: 'platypus', name: 'Puddle', kind: 'platypus', at: '2-2', scarf: '#4f93d6', stats: [3, 2, 5, 3], perk: 'Slides faster, and much further while you hold the button. The first splash on a trail is free. A lower hop.', jump: 0.94, slideV: 15.6, slideT: 0.9, slideK: 1.0, swim: true },
    { key: 'emu', name: 'Pepper', kind: 'emu', at: '2-B', scarf: '#d86a9c', stats: [5, 2, 3, 3], perk: 'The fastest legs on the island. No arms to speak of, and not much of a hop.', run: 1.17, jump: 0.95 },
    { key: 'kangaroo', name: 'Mallee', kind: 'kangaroo', at: '3-2', scarf: '#6fb04e', stats: [3, 5, 2, 3], perk: 'Jumps higher and further than anyone. Too springy to slide far.', jump: 1.15, slideV: 12, slideT: 0.42 },
    { key: 'glider', name: 'Wisp', kind: 'sugar glider', at: '3-B', scarf: '#9a78dc', stats: [3, 4, 3, 2], perk: 'Press jump in the air and hold it to glide a long way. Small, so the spin does not reach far.', glide: 1.25, whip: -0.3 }
  ];
  for (const a of ANIMALS) for (const k in MATE) if (a[k] === undefined) a[k] = MATE[k];
  const STAT_NAMES = ['Speed', 'Jump', 'Slide', 'Spin'];
  /* how each body hangs together: where the head, limbs and tail join it (x forward, y up, z out to the side) */
  const RIGS = {
    quokka: { type: 'biped', s: 1, piv: 0.6, bc: [0, 0.55], head: [0.05, 0.98], hc: [0.1, 0.3], eye: [0.435, 0.44], mc: [0.3, 0.1], ear: [0, 0.59, 0.28], earK: 1, arm: [0.12, 0.86, 0.33], leg: [-0.06, 0.33, 0.27], tail: [-0.44, 0.3], tStep: 0.3, tK: 0.86, tD: 0.06, tn: 3, tailUp: 0, scarf: [-0.3, 0.98] },
    kangaroo: { type: 'biped', s: 1.02, piv: 0.62, bc: [0, 0.7], head: [0.16, 1.36], hc: [0.08, 0.2], eye: [0.26, 0.29], mc: [0.4, 0], ear: [-0.04, 0.4, 0.15], earK: 0.8, arm: [0.2, 1.08, 0.25], leg: [-0.12, 0.46, 0.26], tail: [-0.56, 0.36], tStep: 0.42, tK: 0.84, tn: 3, tailUp: 0, hop: 1.7, scarf: [-0.07, 1.27] },
    glider: { type: 'biped', s: 0.92, piv: 0.55, bc: [0, 0.5], head: [0.05, 0.9], hc: [0.08, 0.3], eye: [0.42, 0.42], mc: [0.3, 0.1], ear: [-0.02, 0.5, 0.3], earK: 0.7, arm: [0.1, 0.74, 0.29], leg: [-0.06, 0.3, 0.25], tail: [-0.42, 0.3], tStep: 0.3, tK: 1, tn: 1, tR: 0.1, tailUp: -0.5, scarf: [-0.24, 0.88] },
    wombat: { type: 'quad', s: 0.95, piv: 0.47, bc: [0, 0.47], head: [0.6, 0.52], hc: [0.2, 0.05], eye: [0.475, 0.2], mc: [0.5, -0.1], ear: [0.08, 0.31, 0.26], earK: 0.5, arm: [0.36, 0.36, 0.3], leg: [-0.4, 0.37, 0.31], tail: [-0.74, 0.5], legLen: 0.36, splay: 0.06, scarf: [0.5, 0.92] },
    echidna: { type: 'quad', s: 1, piv: 0.34, bc: [0, 0.34], head: [0.46, 0.3], hc: [0.1, 0.02], eye: [0.25, 0.09], mc: [0.5, -0.1], ear: null, earK: 0, arm: [0.3, 0.25, 0.33], leg: [-0.34, 0.25, 0.35], tail: [-0.58, 0.3], legLen: 0.25, splay: 0.22, scarf: [0.4, 0.58] },
    platypus: { type: 'quad', s: 1, piv: 0.31, bc: [0, 0.31], head: [0.52, 0.3], hc: [0.14, 0.03], eye: [0.3, 0.13], mc: [0.5, -0.1], ear: null, earK: 0, arm: [0.34, 0.22, 0.37], leg: [-0.36, 0.22, 0.37], tail: [-0.56, 0.3], legLen: 0.22, splay: 0.25, scarf: [0.46, 0.6] },
    emu: { type: 'bird', s: 0.92, piv: 1.0, bc: [0, 1.08], hip: [0, 0.84, 0.17], knee: [0.04, -0.3], neck: [0.4, 1.3], nl: 0.42, hc: [0.07, 0.03], eye: [0.11, 0.06], mc: [0.2, -0.05], ear: null, earK: 0, scarf: [0.02, 0.15] }
  };
  for (const a of ANIMALS) a.rig = RIGS[a.key];
  let demoSeq = Math.floor(Math.random() * ANIMALS.length);      // the attract mode shows a different mate each run

  /* a spine, claw or tuft: a four-sided point from a base along a direction, with an optional darker tip */
  function spike(g, x, y, z, dx, dy, dz, len, r, col, tip) {
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    let ux = -dz, uz = dx; const ul = Math.hypot(ux, uz);
    if (ul < 0.01) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
    const vx = dy * uz, vy = dz * ux - dx * uz, vz = -dy * ux, k = tip ? 0.6 : 1, rm = tip ? r * 0.5 : 0;
    const m = [x + dx * len * k, y + dy * len * k, z + dz * len * k], t = [x + dx * len, y + dy * len, z + dz * len];
    for (let i = 0; i < 4; i++) {
      const a0 = i / 4 * TAU, a1 = (i + 1) / 4 * TAU, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const e0 = [ux * c0 + vx * s0, vy * s0, uz * c0 + vz * s0], e1 = [ux * c1 + vx * s1, vy * s1, uz * c1 + vz * s1];
      const p0 = [x + e0[0] * r, y + e0[1] * r, z + e0[2] * r], p1 = [x + e1[0] * r, y + e1[1] * r, z + e1[2] * r];
      if (tip) { const q0 = [m[0] + e0[0] * rm, m[1] + e0[1] * rm, m[2] + e0[2] * rm], q1 = [m[0] + e1[0] * rm, m[1] + e1[1] * rm, m[2] + e1[2] * rm]; g.quad(p0, p1, q1, q0, col); g.tri(q0, q1, t, tip); }
      else g.tri(p0, p1, t, col);
    }
  }
  /* a pair of eyes in three moods: zs is half their spacing, k their size; side-set eyes lie flat against the head */
  function eyeSet(zs, k, side, col, pupil) {
    const o = {}; let g = G3.geo();
    for (const s of [1, -1]) {
      if (side) { ell(g, 0, 0, s * zs, 0.07 * k, 0.085 * k, 0.045 * k, col || EYE, 10); if (pupil) ell(g, 0.008 * k, 0, s * (zs + 0.024 * k), 0.042 * k, 0.052 * k, 0.03 * k, EYE, 8); ell(g, 0.024 * k, 0.034 * k, s * (zs + 0.046 * k), 0.02 * k, 0.024 * k, 0.014 * k, '#ffffff', 6); }
      else { ell(g, 0, 0, s * zs, 0.052 * k, 0.088 * k, 0.074 * k, col || EYE, 10); ell(g, 0.043 * k, 0.036 * k, s * zs - 0.022 * k, 0.019 * k, 0.027 * k, 0.025 * k, '#ffffff', 6); ell(g, 0.045 * k, -0.034 * k, s * zs + 0.026 * k, 0.01 * k, 0.012 * k, 0.012 * k, '#c8d4dc', 5); }
    }
    o.eyes = g.build(); g = G3.geo();
    for (const s of [1, -1]) for (let i = -4; i <= 4; i++) { if (side) ell(g, i * 0.021 * k, (0.035 - i * i * 0.0055) * k, s * (zs + 0.03 * k), 0.017 * k, 0.017 * k, 0.022 * k, EYE, 5); else ell(g, 0.035 * k, (0.035 - i * i * 0.0055) * k, s * zs + i * 0.021 * k, 0.022 * k, 0.017 * k, 0.017 * k, EYE, 5); }
    o.happy = g.build(); g = G3.geo();
    for (const s of [1, -1]) for (let i = -3; i <= 3; i++) for (const q of [1, -1]) { if (side) ell(g, i * 0.021 * k, q * i * 0.021 * k, s * (zs + 0.03 * k), 0.016 * k, 0.016 * k, 0.022 * k, EYE, 5); else ell(g, 0.035 * k, q * i * 0.021 * k, s * zs + i * 0.021 * k, 0.022 * k, 0.016 * k, 0.016 * k, EYE, 5); }
    o.hurt = g.build();
    return o;
  }
  function buildMates() {
    const S = M.A = {};
    S.quokka = { body: M.body, head: M.head, eyes: M.eyes, happy: M.eyesHappy, hurt: M.eyesHurt, mouth: M.mouth, ear: M.ear, arm: M.arm, leg: M.leg, tail: M.tail };
    let g, o;
    const shade = (a, b, lo, hi) => (nx, ny) => mixHex(a, b, sst(lo, hi, ny));
    {
      /* Mallee the kangaroo: tall and lean, a long face under long ears, great hind feet and a heavy tail */
      const F = '#b8794c', D = '#8b5a3a', Cr = '#ecd6b0';
      const coat = (nx, ny, nz) => mixHex(mixHex(F, D, sst(0.1, -0.9, nx) * 0.4 + sst(0.5, 1, ny) * 0.2), Cr, sst(0.25, 0.8, nx) * sst(0.8, 0, ny) * (1 - 0.5 * Math.abs(nz)) * 0.95);
      g = G3.geo();
      ell(g, -0.2, 0.48, 0, 0.48, 0.42, 0.4, coat, 18);
      ell(g, 0.03, 0.9, 0, 0.3, 0.46, 0.3, coat, 16, -0.28);
      ell(g, 0.15, 1.27, 0, 0.17, 0.2, 0.17, coat, 10);
      g.paint = 1; g.cyl(0.14, 1.2, 0, 0.215, 0.1, 12, '#ffffff', 0.17, '#e4e4e4'); ell(g, -0.07, 1.25, 0, 0.08, 0.06, 0.08, '#f0f0f0', 6); g.paint = 0;
      o = { body: g.build() };
      g = G3.geo();
      ell(g, 0.06, 0.2, 0, 0.27, 0.24, 0.25, (nx, ny) => mixHex(mixHex(F, D, sst(0.4, 1, ny) * 0.45), Cr, sst(0.2, 0.9, nx) * sst(0.2, -0.5, ny) * 0.8), 16);
      ell(g, 0.33, 0.13, 0, 0.27, 0.145, 0.15, (nx, ny) => mixHex(F, Cr, sst(0.2, -0.6, ny) * 0.9 + sst(0.6, 1, nx) * 0.3), 12, -0.12);
      ell(g, 0.59, 0.13, 0, 0.055, 0.055, 0.085, NOSE, 8);
      for (let i = -7; i <= 7; i++) { const f = i / 7; ell(g, 0.52 - f * f * 0.1, 0.035 + f * f * 0.04, f * 0.12, 0.012, 0.011, 0.013, NOSE, 5); }
      o.head = g.build(); Object.assign(o, eyeSet(0.15, 0.85));
      g = G3.geo(); ell(g, 0.42, 0.0, 0, 0.07, 0.06, 0.08, '#6e2a30', 8); ell(g, 0.44, -0.02, 0, 0.045, 0.03, 0.05, '#d88484', 6); o.mouth = g.build();
      g = G3.geo(); ell(g, 0, 0.24, 0, 0.065, 0.27, 0.115, (nx, ny) => mixHex(D, F, sst(0.7, -0.5, ny) * 0.7), 10); ell(g, 0.035, 0.23, 0, 0.04, 0.2, 0.075, PINK, 8); o.ear = g.build();
      g = G3.geo(); ell(g, 0.04, -0.13, 0, 0.07, 0.17, 0.07, shade(D, F, -1, 0), 8, 0.35); ell(g, 0.1, -0.27, 0, 0.065, 0.06, 0.065, '#4a3226', 6); o.arm = g.build();
      g = G3.geo(); ell(g, 0, -0.04, 0, 0.24, 0.28, 0.15, F, 10); ell(g, 0.05, -0.3, 0, 0.1, 0.1, 0.1, D, 6); ell(g, 0.26, -0.385, 0, 0.42, 0.065, 0.125, nx => mixHex(D, '#4a3226', sst(0.2, 1, nx) * 0.7), 10); o.leg = g.build();
      g = G3.geo(); ell(g, -0.22, 0, 0, 0.34, 0.16, 0.16, (nx, ny) => mixHex(D, F, sst(0.3, -0.6, ny) * 0.6), 8); o.tail = g.build();
      S.kangaroo = o;
    }
    {
      /* Wisp the sugar glider: small and grey with a dark stripe from nose to tail, huge eyes and ears, and a membrane from wrist to ankle */
      const F = '#a2a9b2', D = '#3c3f47', Cr = '#f1eadb', Pk = '#e0a79d';
      const coat = (nx, ny, nz) => { const back = sst(0.15, -0.5, nx), stripe = back * sst(0.3, 0.12, Math.abs(nz)); return mixHex(mixHex(mixHex(F, '#7d848d', back * 0.5), D, stripe * 0.9), Cr, sst(0.2, 0.75, nx) * sst(0.85, 0.2, ny) * 0.95); };
      g = G3.geo();
      ell(g, -0.1, 0.4, 0, 0.36, 0.34, 0.36, coat, 18);
      ell(g, 0.04, 0.62, 0, 0.27, 0.31, 0.29, coat, 16, -0.2);
      for (const s of [1, -1]) { ell(g, -0.02, 0.5, s * 0.31, 0.2, 0.25, 0.07, '#8b929b', 8); ell(g, -0.02, 0.5, s * 0.365, 0.1, 0.17, 0.02, '#5d626c', 6); }      // the membrane, folded along each flank
      g.paint = 1; g.cyl(0.06, 0.8, 0, 0.27, 0.1, 12, '#ffffff', 0.22, '#e4e4e4'); ell(g, -0.21, 0.86, 0, 0.08, 0.06, 0.08, '#f0f0f0', 6); g.paint = 0;
      o = { body: g.build() };
      g = G3.geo();
      ell(g, 0.08, 0.3, 0, 0.4, 0.36, 0.43, (nx, ny, nz) => mixHex(mixHex(F, Cr, sst(0.1, 0.8, nx) * sst(0.25, -0.4, ny) * 0.95), D, sst(-0.25, 0.45, ny) * sst(0.26, 0.1, Math.abs(nz)) * sst(0.95, 0.6, nx) * 0.92), 20);
      for (const s of [1, -1]) ell(g, 0.2, 0.46, s * 0.3, 0.17, 0.1, 0.1, '#5d626c', 8, 0.25);                                   // the smudge from eye to ear
      ell(g, 0.4, 0.2, 0, 0.17, 0.125, 0.16, (nx, ny) => mixHex(Cr, F, sst(0.3, 1, ny) * 0.6), 12);
      ell(g, 0.56, 0.24, 0, 0.045, 0.04, 0.06, '#d98f8f', 8);
      for (let i = -6; i <= 6; i++) { const f = i / 6, a = f * 1.0; ell(g, 0.4 + Math.cos(a) * 0.165, 0.15 + f * f * 0.05, Math.sin(a) * 0.15, 0.011, 0.01, 0.012, NOSE, 5); }
      o.head = g.build(); Object.assign(o, eyeSet(0.2, 1.35));
      g = G3.geo(); ell(g, 0.5, 0.1, 0, 0.06, 0.055, 0.075, '#6e2a30', 8); ell(g, 0.515, 0.08, 0, 0.04, 0.028, 0.045, '#d88484', 6); o.mouth = g.build();
      g = G3.geo(); ell(g, 0, 0.2, 0, 0.07, 0.26, 0.19, (nx, ny) => mixHex(D, F, sst(0.7, -0.6, ny) * 0.7), 10); ell(g, 0.045, 0.19, 0, 0.04, 0.2, 0.14, Pk, 8); o.ear = g.build();
      g = G3.geo(); ell(g, 0.03, -0.16, 0, 0.06, 0.2, 0.06, shade('#7d848d', F, -1, 0), 8, 0.2); ell(g, 0.07, -0.34, 0, 0.055, 0.05, 0.055, Pk, 6); o.arm = g.build();
      g = G3.geo(); ell(g, 0, -0.03, 0, 0.15, 0.18, 0.12, F, 10); ell(g, 0.13, -0.225, 0, 0.21, 0.05, 0.1, nx => mixHex('#7d848d', Pk, sst(0.1, 0.9, nx)), 8); o.leg = g.build();
      g = G3.geo(); ell(g, -0.66, 0, 0, 0.74, 0.17, 0.17, nx => mixHex('#a2a9b2', D, sst(-0.25, -0.9, nx)), 14); o.tail = g.build();      // one long brush, dark at the tip
      g = G3.geo();
      for (let i = 0; i < 6; i++) {
        const u0 = i / 6, u1 = (i + 1) / 6, e0 = 1 - 0.22 * Math.sin(u0 * Math.PI), e1 = 1 - 0.22 * Math.sin(u1 * Math.PI);
        g.quad([u0, 0, 0], [u1, 0, 0], [u1, 0, e1 * 0.84], [u0, 0, e0 * 0.84], i % 2 ? '#a2a9b2' : '#969da7');
        g.quad([u0, 0, e0 * 0.84], [u1, 0, e1 * 0.84], [u1, 0, e1], [u0, 0, e0], D);
      }
      o.membrane = g.build();
      S.glider = o;
    }
    {
      /* Biscuit the wombat: a barrel on four short legs, a broad flat head and the roundest rump on the island */
      const F = '#8d7c6c', D = '#5f5248', Lt = '#b9ab9a';
      const coat = (nx, ny) => mixHex(mixHex(F, D, sst(0.2, 1, ny) * 0.45), Lt, sst(-0.1, -0.9, ny) * 0.7);
      g = G3.geo();
      ell(g, -0.06, 0.47, 0, 0.66, 0.42, 0.5, coat, 20);
      ell(g, -0.36, 0.46, 0, 0.4, 0.41, 0.47, coat, 16);
      ell(g, 0.34, 0.5, 0, 0.36, 0.38, 0.45, coat, 16);
      g.paint = 1; g.rod(0.58, 0.52, 0, 0.385, 0.11, 14, '#ffffff', 0.365); ell(g, 0.56, 0.92, 0, 0.09, 0.065, 0.09, '#f0f0f0', 6); g.paint = 0;
      o = { body: g.build() };
      g = G3.geo();
      ell(g, 0.2, 0.05, 0, 0.36, 0.33, 0.4, (nx, ny) => mixHex(mixHex(F, D, sst(0.4, 1, ny) * 0.4), Lt, sst(0.3, 0.9, nx) * sst(0.4, -0.5, ny) * 0.75), 18);
      for (const s of [1, -1]) ell(g, 0.3, -0.09, s * 0.2, 0.2, 0.17, 0.2, shade(Lt, F, 0, 0.9), 10);
      ell(g, 0.48, -0.04, 0, 0.16, 0.16, 0.24, shade(Lt, F, 0.3, 1), 12);
      ell(g, 0.61, 0.01, 0, 0.055, 0.075, 0.125, NOSE, 10);
      for (let i = -7; i <= 7; i++) { const f = i / 7; ell(g, 0.6 - f * f * 0.1, -0.14 + f * f * 0.045, f * 0.15, 0.012, 0.011, 0.013, NOSE, 5); }
      o.head = g.build(); Object.assign(o, eyeSet(0.2, 0.72));
      g = G3.geo(); ell(g, 0.56, -0.17, 0, 0.06, 0.05, 0.09, '#6e2a30', 8); ell(g, 0.575, -0.19, 0, 0.04, 0.028, 0.055, '#d88484', 6); o.mouth = g.build();
      g = G3.geo(); ell(g, 0, 0.09, 0, 0.06, 0.12, 0.11, D, 8); ell(g, 0.035, 0.085, 0, 0.035, 0.08, 0.07, PINK, 6); o.ear = g.build();
      g = G3.geo(); ell(g, 0, -0.13, 0, 0.135, 0.2, 0.135, shade(D, F, -1, 0.2), 8); ell(g, 0.05, -0.3, 0, 0.15, 0.06, 0.135, '#4a3f37', 8); o.arm = g.build();
      g = G3.geo(); ell(g, 0, -0.12, 0, 0.16, 0.22, 0.15, shade(D, F, -1, 0.2), 8); ell(g, 0.05, -0.31, 0, 0.17, 0.06, 0.145, '#4a3f37', 8); o.leg = g.build();
      g = G3.geo(); ell(g, -0.05, 0, 0, 0.09, 0.07, 0.07, D, 6); o.tail = g.build();
      S.wombat = o;
    }
    {
      /* Thistle the echidna: a dark dome of straw-coloured spines, a long thin snout and digging claws */
      const F = '#4d3a2e', D = '#34261e', Sp = '#e8d6a4', Tip = '#5b4530', Sn = '#77604e';
      g = G3.geo();
      ell(g, -0.04, 0.34, 0, 0.56, 0.34, 0.47, shade(D, F, -0.8, 0.2), 16);
      for (let i = 0; i < 96; i++) {
        const u = (i + 0.5) / 96, ny = 1 - u * 1.1, r = Math.sqrt(Math.max(0, 1 - ny * ny)), a = i * 2.39996, nx = Math.cos(a) * r, nz = Math.sin(a) * r;
        if (nx > 0.7 || ny < -0.1) continue;
        spike(g, -0.04 + nx * 0.53, 0.34 + ny * 0.31, nz * 0.44, nx - 0.6, ny + 0.3, nz, 0.21 + 0.13 * ((i * 7) % 5) / 4, 0.042, Sp, Tip);
      }
      g.paint = 1; g.rod(0.44, 0.3, 0, 0.275, 0.09, 12, '#ffffff', 0.25); ell(g, 0.43, 0.58, 0, 0.07, 0.055, 0.07, '#f0f0f0', 6); g.paint = 0;
      o = { body: g.build() };
      g = G3.geo();
      ell(g, 0.1, 0.02, 0, 0.22, 0.2, 0.23, (nx, ny) => mixHex(F, Sn, sst(-0.2, 0.8, nx) * 0.9), 14);
      g.rod(0.43, -0.03, 0, 0.07, 0.4, 7, '#6a5444', 0.036); ell(g, 0.64, -0.03, 0, 0.036, 0.036, 0.036, NOSE, 6);
      o.head = g.build(); Object.assign(o, eyeSet(0.15, 0.62));
      o.mouth = null;
      g = G3.geo(); ell(g, 0, -0.09, 0, 0.12, 0.14, 0.12, F, 8); ell(g, 0.06, -0.2, 0, 0.15, 0.05, 0.13, D, 8);
      for (let k = -1; k <= 1; k++) spike(g, 0.17, -0.215, k * 0.07, 1, -0.12, k * 0.3, 0.13, 0.026, '#d8ccb0');
      o.arm = o.leg = g.build();
      g = G3.geo(); ell(g, -0.03, 0, 0, 0.09, 0.08, 0.09, D, 6); for (let k = -1; k <= 1; k++) spike(g, -0.06, 0.02, k * 0.05, -1, 0.25, k * 0.4, 0.17, 0.035, Sp, Tip); o.tail = g.build();
      S.echidna = o;
    }
    {
      /* Puddle the platypus: sleek and low, a broad slate bill, webbed feet and a flat paddle of a tail */
      const F = '#6d4d39', D = '#4b3325', Lt = '#b6946f', Bl = '#46515c', Bd = '#2f373f';
      const coat = (nx, ny) => mixHex(mixHex(F, D, sst(0.3, 1, ny) * 0.4), Lt, sst(-0.2, -0.9, ny) * 0.8);
      g = G3.geo();
      ell(g, -0.02, 0.31, 0, 0.62, 0.27, 0.41, coat, 20);
      g.paint = 1; g.rod(0.5, 0.3, 0, 0.29, 0.09, 12, '#ffffff', 0.27); ell(g, 0.49, 0.6, 0, 0.07, 0.055, 0.07, '#f0f0f0', 6); g.paint = 0;
      o = { body: g.build() };
      g = G3.geo();
      ell(g, 0.14, 0.03, 0, 0.27, 0.23, 0.29, (nx, ny) => mixHex(mixHex(F, D, sst(0.3, 1, ny) * 0.4), Lt, sst(0, -0.9, ny) * 0.8), 16);
      ell(g, 0.52, -0.02, 0, 0.3, 0.055, 0.2, (nx, ny) => mixHex(Bl, Bd, sst(0, -1, ny) * 0.5), 14);
      ell(g, 0.33, 0.0, 0, 0.07, 0.1, 0.235, Bl, 10);
      for (const s of [1, -1]) { ell(g, 0.7, 0.03, s * 0.05, 0.02, 0.012, 0.02, '#161b20', 5); ell(g, 0.22, 0.13, s * 0.25, 0.06, 0.045, 0.03, Lt, 6); }
      o.head = g.build(); Object.assign(o, eyeSet(0.2, 0.62));
      g = G3.geo(); ell(g, 0.52, -0.075, 0, 0.26, 0.035, 0.17, '#7a3038', 10); o.mouth = g.build();
      g = G3.geo(); ell(g, 0, -0.08, 0, 0.1, 0.12, 0.1, shade(D, F, -1, 0.2), 8); ell(g, 0.09, -0.185, 0, 0.2, 0.035, 0.17, Bd, 9);
      for (let k = -1; k <= 1; k++) ell(g, 0.2 + (k ? 0 : 0.05), -0.18, k * 0.1, 0.07, 0.03, 0.04, Bl, 5);
      o.arm = o.leg = g.build();
      g = G3.geo(); ell(g, -0.3, 0, 0, 0.36, 0.075, 0.25, (nx, ny) => mixHex(D, F, sst(0.2, -0.8, ny) * 0.5 + sst(0.3, 1, nx) * 0.4), 12); o.tail = g.build();
      S.platypus = o;
    }
    {
      /* Pepper the emu: a shaggy body carried high on long legs, a long neck of blue skin and a small bright-eyed head */
      const F = '#6e5d4f', D = '#4a3e35', Lt = '#8f7d6b', Sk = '#7396b3', Lg = '#5e584e';
      const coat = (nx, ny) => mixHex(mixHex(F, D, sst(0.3, 1, ny) * 0.4), Lt, sst(-0.3, -1, ny) * 0.5);
      g = G3.geo(); g.jit = 0.08;
      ell(g, -0.04, 1.08, 0, 0.52, 0.4, 0.4, coat, 16);
      ell(g, -0.42, 1.0, 0, 0.32, 0.32, 0.34, coat, 12);
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * TAU, cx = Math.cos(a), sz = Math.sin(a); if (cx > 0.8) continue;
        const bx = -0.16 + cx * 0.56, bz = sz * 0.37, by = 0.9 - 0.05 * cx;
        g.tri([bx - sz * 0.11, by + 0.16, bz + cx * 0.11], [bx + sz * 0.11, by + 0.16, bz - cx * 0.11], [bx * 1.1 - 0.07, by - 0.26 - (i % 3) * 0.06, bz * 1.08], i % 2 ? D : F);
      }
      for (let i = -3; i <= 3; i++) g.tri([-0.6, 1.16, i * 0.07 - 0.05], [-0.6, 1.16, i * 0.07 + 0.05], [-0.98 - (i % 2 ? 0.06 : 0), 0.66 + Math.abs(i) * 0.05, i * 0.1], i % 2 ? F : D);
      for (const s of [1, -1]) ell(g, 0.0, 1.1, s * 0.39, 0.3, 0.2, 0.05, D, 8);
      g.jit = 0;
      o = { body: g.build() };
      g = G3.geo(); ell(g, 0.2, 0, 0, 0.27, 0.105, 0.105, nx => mixHex(F, '#62717d', sst(0, 0.9, nx)), 10);
      g.paint = 1; g.rod(0.02, 0, 0, 0.15, 0.09, 12, '#ffffff', 0.13); ell(g, 0.02, 0.15, 0, 0.065, 0.05, 0.065, '#f0f0f0', 6); g.paint = 0;
      o.neckA = g.build();
      g = G3.geo(); ell(g, 0.2, 0, 0, 0.27, 0.078, 0.078, (nx, ny) => mixHex(Sk, '#4f6a80', sst(0.2, 1, ny) * 0.5), 10);
      for (let i = 0; i < 5; i++) spike(g, 0.06 + i * 0.07, 0.06, (i % 2 ? 0.02 : -0.02), -0.6, 1, 0, 0.07, 0.02, D);
      o.neckB = g.build();
      g = G3.geo();
      ell(g, 0.07, 0.03, 0, 0.17, 0.135, 0.135, (nx, ny) => mixHex(Sk, D, sst(0.1, 0.7, ny) * 0.92), 12);
      g.rod(0.31, 0.0, 0, 0.078, 0.22, 6, '#38322e', 0.014);
      for (let i = 0; i < 5; i++) spike(g, 0.04 - i * 0.035, 0.14, (i - 2) * 0.03, -0.5, 1, (i - 2) * 0.2, 0.14, 0.022, D);
      o.head = g.build(); Object.assign(o, eyeSet(0.118, 1.05, true, '#d68f2c', true));
      g = G3.geo(); g.rod(0.3, -0.05, 0, 0.06, 0.18, 6, '#7a3038', 0.012); o.mouth = g.build();
      g = G3.geo(); g.jit = 0.08; ell(g, 0.03, -0.13, 0, 0.14, 0.21, 0.12, shade(D, F, -1, 0.2), 8); o.legU = g.build();
      g = G3.geo(); ell(g, 0, 0, 0, 0.055, 0.055, 0.055, Lg, 6); g.cyl(0, -0.52, 0, 0.045, 0.54, 6, Lg, 0.04);
      for (const a of [0, 0.6, -0.6]) { g.at(0, -0.52, 0, a, 1); ell(g, 0.13, 0, 0, a ? 0.13 : 0.16, 0.03, 0.035, '#4c463e', 6); }
      g.at(0, 0, 0, 0, 1);
      o.legL = g.build();
      S.emu = o;
    }
    g = G3.geo(); g.jit = 0.05; g.cyl(0, 0, 0, 1.3, 0.14, 20, '#8a8378', 1.2, '#a39b8e'); g.cyl(0, 0.14, 0, 1.08, 0.2, 20, '#9a9285', 1.0, '#b9b0a0'); g.jit = 0;
    g.paint = 1; g.disc(0, 0.345, 0, 0.92, 20, '#ffffff', 0.84); g.paint = 0;
    M.pedestal = g.build();
  }

  /* ---------- scenery pieces, added to the stage's geometry at wherever the builders have been placed ---------- */
  const PROP = {
    bush(F, R, cols, s) { F.jit = 0.12; const n = 4 + Math.floor(R() * 3); for (let i = 0; i < n; i++) { const a = R() * TAU, r = R() * 0.5 * s, rr = (0.34 + R() * 0.3) * s; F.ball(Math.cos(a) * r, rr * 0.7, Math.sin(a) * r, rr, cols[i % cols.length], 6, rr * 0.8); } },
    tuft(F, R, col, s) { for (let i = 0; i < 6; i++) { const a = R() * TAU, l = (0.4 + R() * 0.45) * s, cx = Math.cos(a), sz = Math.sin(a); F.tri([-sz * 0.05, 0, cx * 0.05], [sz * 0.05, 0, -cx * 0.05], [cx * l * 0.5, l, sz * l * 0.5], col); } },
    rock(D, R, col, s) { D.jit = 0.1; const n = 1 + Math.floor(R() * 2.4); for (let i = 0; i < n; i++) { const w = (0.5 + R() * 0.7) * s; D.box((R() - 0.5) * s, w * 0.3, (R() - 0.5) * s, w, w * (0.5 + R() * 0.4), w * (0.7 + R() * 0.5), col, 0.6 + R() * 0.25); } },
    crystals(D, R) { D.jit = 0.06; for (let i = 0; i < 5; i++) { const a = R() * TAU, r = R() * 0.5; D.cyl(Math.cos(a) * r, 0, Math.sin(a) * r, 0.1 + R() * 0.12, 0.25 + R() * 0.5, 4, i % 2 ? '#fbeeea' : '#f0c6cf', 0); } },
    balga(D, F, R, th) {                                   // grass tree: a black trunk under a fountain of blades
      const h = 0.9 + R() * 1.4, n = 18;
      D.jit = 0.08; D.cyl(0, 0, 0, 0.27, h, 6, '#2c2420', 0.22, '#3a302a');
      F.jit = 0.1; F.cyl(0, h - 0.5, 0, 0.5, 0.56, 7, '#7b6846', 0.25);
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + R() * 0.3, len = 1.15 + R() * 0.55, up = 0.5 + R() * 0.75, wv = 0.1, cx = Math.cos(a), sz = Math.sin(a);
        const mid = [cx * len * 0.55, h + up, sz * len * 0.55], tip = [cx * len, h + up - 0.5 - R() * 0.45, sz * len];
        F.tri([-sz * wv, h, cx * wv], [sz * wv, h, -cx * wv], mid, th.leaf[i % 3]);
        F.tri([mid[0] - sz * wv * 0.7, mid[1], mid[2] + cx * wv * 0.7], [mid[0] + sz * wv * 0.7, mid[1], mid[2] - cx * wv * 0.7], tip, th.leaf[(i + 1) % 3]);
      }
      if (R() < 0.6) { D.cyl(0, h, 0, 0.05, 1.5 + R(), 4, '#5a4a36'); D.cyl(0, h + 1.2, 0, 0.09, 0.9, 5, '#3d3226', 0.07); }
    },
    teatree(D, F, R, th, s) {                              // bent by the sea wind, with a flat layered crown
      const lean = (R() < 0.5 ? 1 : -1) * (0.5 + R() * 0.5), n = 4, hs = 0.85 * s;
      D.jit = 0.08;
      for (let i = 0; i < n; i++) D.cyl(lean * i * i * 0.16, i * hs, 0, 0.2 - i * 0.03, hs + 0.1, 5, i % 2 ? '#5d4a3a' : '#6b5644', 0.17 - i * 0.03);
      const tx = lean * n * n * 0.16, ty = n * hs;
      F.jit = 0.12;
      for (let i = 0; i < 6; i++) { const a = R() * TAU, r = R() * 1.3 * s; ell(F, tx + Math.cos(a) * r + lean * 0.5, ty + (i % 3) * 0.28 - 0.1, Math.sin(a) * r, (0.8 + R() * 0.7) * s, 0.3 + R() * 0.15, (0.7 + R() * 0.6) * s, th.leaf[i % 3], 7); }
    },
    heath(F, R, th, s) { PROP.bush(F, R, th.leaf, s); F.jit = 0; for (let i = 0; i < 7; i++) { const a = R() * TAU, r = R() * 0.55 * s; F.ball(Math.cos(a) * r, (0.45 + R() * 0.35) * s, Math.sin(a) * r, 0.07 * s, i % 3 ? '#e79ab0' : '#f6d8e0', 4); } },
    karri(D, F, R, th) {                                   // a forest giant: pale, straight, and gone from sight long before its crown
      const r = 0.9 + R() * 0.7; D.jit = 0.05;
      D.cyl(0, -4, 0, r, 20, 9, '#a79c88', r * 0.86); D.cyl(0, 16, 0, r * 0.86, 30, 9, '#9a907e', r * 0.62);
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + R(), cx = Math.cos(a), sz = Math.sin(a); D.tri([cx * r * 0.9, 2.0 + R(), sz * r * 0.9], [Math.cos(a - 0.35) * r, 0, Math.sin(a - 0.35) * r], [cx * (r + 1.5), 0, sz * (r + 1.5)], '#8c8272'); D.tri([cx * r * 0.9, 2.0, sz * r * 0.9], [Math.cos(a + 0.35) * r, 0, Math.sin(a + 0.35) * r], [cx * (r + 1.5), 0, sz * (r + 1.5)], '#7c7364'); }
      for (let i = 0; i < 4; i++) { const a = R() * TAU; D.box(Math.cos(a) * r * 0.93, 3 + R() * 12, Math.sin(a) * r * 0.93, 0.16, 2 + R() * 3, 0.16, '#6e6456'); }
      F.jit = 0.14;
      for (let i = 0; i < 5; i++) { const a = R() * TAU, rr = R() * 5; ell(F, Math.cos(a) * rr, 30 + R() * 9, Math.sin(a) * rr, 4.5 + R() * 3, 2.2 + R(), 4.5 + R() * 3, th.leaf[i % 3], 7); }
    },
    fern(F, R, th, s) { for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + R() * 0.4, l = (0.8 + R() * 0.5) * s, cx = Math.cos(a), sz = Math.sin(a), w = 0.16 * s; F.tri([0, 0.05, 0], [cx * l * 0.55 - sz * w, 0.55 * s, sz * l * 0.55 + cx * w], [cx * l * 0.55 + sz * w, 0.55 * s, sz * l * 0.55 - cx * w], th.leaf[i % 3]); F.tri([cx * l * 0.55 - sz * w, 0.55 * s, sz * l * 0.55 + cx * w], [cx * l * 0.55 + sz * w, 0.55 * s, sz * l * 0.55 - cx * w], [cx * l, 0.22 * s, sz * l], th.leaf[(i + 1) % 3]); } },
    fungus(D, GL, PL, R, x, y, z) {                        // ghost fungus: it really does glow
      for (let i = 0; i < 4; i++) { const a = R() * TAU, r = R() * 0.5, h = 0.2 + R() * 0.4, px = Math.cos(a) * r, pz = Math.sin(a) * r; D.cyl(px, 0, pz, 0.05, h, 4, '#cfe6d6'); ell(GL, px, h, pz, 0.2 + R() * 0.14, 0.09, 0.2 + R() * 0.14, i % 2 ? '#a8f7cf' : '#7deeb8', 6); }
      PL.push(x, y + 0.06, z, 2.6);
    },
    log(D, F, R, len) { D.jit = 0.06; D.rod(0, 0.55, 0, 0.6, len, 8, '#5b4a3a', 0.52); for (const s of [1, -1]) D.rod(s * len / 2, 0.55, 0, 0.42, 0.03, 8, '#b9a27c'); F.jit = 0.12; for (let i = 0; i < 4; i++) ell(F, (R() - 0.5) * len * 0.8, 1.08, (R() - 0.5) * 0.5, 0.5, 0.14, 0.4, '#3f6e4a', 6); },
    deadtree(D, R, s) { D.jit = 0.08; const lean = (R() - 0.5) * 1.2; for (let i = 0; i < 4; i++) D.cyl(lean * i * i * 0.12, i * 0.9 * s, 0, 0.18 - i * 0.035, 0.95 * s, 5, '#4a443e', 0.15 - i * 0.03); D.box(lean * 1.3 + 0.5, 2.6 * s, 0, 1.1, 0.08, 0.08, '#4a443e'); D.box(lean * 0.6 - 0.4, 1.9 * s, 0.2, 0.9, 0.07, 0.07, '#4a443e'); },
    post(D) { D.jit = 0.06; D.cyl(0, -0.4, 0, 0.1, 1.5, 5, '#6f5a40', 0.08); },
    lighthouse(D, GL, lit) {
      D.jit = 0.04;
      D.cyl(0, 0, 0, 3.6, 2.2, 10, '#8a8176', 3.2); D.cyl(0, 2.2, 0, 2.6, 15, 12, '#e4dccb', 1.7);
      D.cyl(0, 6.4, 0, 2.38, 2.7, 12, '#b0523c', 2.2); D.cyl(0, 11.6, 0, 2.06, 1.2, 12, '#b0523c', 1.98);
      D.cyl(0, 17.2, 0, 2.4, 0.34, 12, '#564c44');
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; D.box(Math.cos(a) * 2.3, 17.9, Math.sin(a) * 2.3, 0.07, 0.8, 0.07, '#3c3430'); }
      D.cyl(0, 18.26, 0, 2.34, 0.07, 12, '#3c3430');
      (lit ? GL : D).cyl(0, 17.54, 0, 1.3, 2.0, 8, lit ? '#ffe9a8' : '#3a4452', 1.3);
      D.cyl(0, 19.54, 0, 1.6, 1.4, 8, '#4d8776', 0.12); D.cyl(0, 20.9, 0, 0.07, 1.0, 4, '#3c3430');
      D.box(0, 3.3, 2.56, 0.9, 1.8, 0.2, '#4a3a30'); D.box(0, 9.5, 2.2, 0.5, 0.8, 0.2, '#34404e'); D.box(0, 14, 1.95, 0.5, 0.8, 0.2, '#34404e');
    }
  };

  /* ---------- stage builder: trails are written out by hand as a run of ground, gaps, movers, creatures and secrets ---------- */
  const DIRS = { F: [0, -1], B: [0, 1], R: [1, 0], L: [-1, 0] };
  function Builder(thKey, seed) {
    const th = THEMES[thKey];
    const L = { th, thKey, blocks: [], route: [], wps: [], puffs: [], pods: [], opals: [null, null, null], foes: [], haz: [], cps: [], heals: [], burrows: [], cols: [], pools: [], goal: null, start: { x: 0, y: 1, z: 0 }, bonus: null, chase: null, arena: null, podTotal: 0, seed, lifts: [] };
    let x = 0, y = 1, z = 0, dx = 0, dz = -1, wd = 8, last = null, main = true;
    const stack = [];
    const b = { L };
    function add(kind, len, w, o) {
      const cx = x + dx * len / 2, cz = z + dz * len / 2;
      const q = { kind, x: cx, y, z: cz, w: dx ? len : w, d: dx ? w : len, len, wid: w, dx0: dx, dz0: dz, bx: cx, by: y, bz: cz, ax: 0, ay: 0, az: 0, sp: 1, ph: 0, mx: 0, my: 0, mz: 0, touch: 0, gone: 0, skin: kind === 'ground' ? 'land' : kind, main, ri: -1, wp0: 0, wp1: 0, pal: th };
      if (o) Object.assign(q, o);
      L.blocks.push(q);
      if (main) {
        q.ri = L.route.length; L.route.push(q); q.wp0 = L.wps.length;
        if (len > 5.5 && kind === 'ground') { L.wps.push({ o: q, ox: -dx * (len / 2 - 0.9), oz: -dz * (len / 2 - 0.9) }); L.wps.push({ o: q, ox: dx * (len / 2 - 0.9), oz: dz * (len / 2 - 0.9) }); }
        else L.wps.push({ o: q, ox: 0, oz: 0 });
        q.wp1 = L.wps.length - 1;
      }
      x += dx * len; z += dz * len; last = q;
      return q;
    }
    // a point on the last block: t along it (0 near edge, 1 far edge), lat across it (-1 left .. 1 right of the way you are going)
    const at = (t, lat, q) => { q = q || last; const rx = -q.dz0, rz = q.dx0, a = (t - 0.5) * q.len, s = (lat || 0) * (q.wid / 2 - 0.9); return [q.x + q.dx0 * a + rx * s, q.y, q.z + q.dz0 * a + rz * s]; };
    b.w = v => { wd = v; return b; };
    b.g = (len, w, o) => { add('ground', len, w || wd, o); return b; };
    b.deck = (len, w) => { add('ground', len, w || 5, { skin: 'deck' }); return b; };
    b.gap = (len, dy, n) => {
      const x0 = x, y0 = y, z0 = z; x += dx * len; z += dz * len; y += dy || 0;
      for (let i = 0; i < (n || 0); i++) { const f = (i + 0.5) / n; L.puffs.push({ x: lerp(x0, x, f), y: lerp(y0, y, f) + 1.2 + Math.sin(f * Math.PI) * 1.5, z: lerp(z0, z, f), got: false, ph: i }); }
      return b;
    };
    b.shift = lat => { x += -dz * lat; z += dx * lat; return b; };
    b.rise = dy => { y += dy; return b; };
    b.turn = nd => {
      const q = last, half = q.wid / 2; x -= dx * half; z -= dz * half;
      if (q.main) { const wp = L.wps[q.wp1]; wp.ox = x - q.x; wp.oz = z - q.z; }
      dx = DIRS[nd][0]; dz = DIRS[nd][1]; x += dx * half; z += dz * half;
      return b;
    };
    b.steps = (n, size, gap, dy, zig, kind) => {
      let off = 0;
      for (let i = 0; i < n; i++) {
        const want = zig ? (i % 2 ? -zig : zig) : 0; b.gap(gap, dy || 0, 1); b.shift(want - off); off = want;
        add(kind || 'ground', size, size, kind ? null : { skin: 'pillar' });
      }
      b.shift(-off);
      return b;
    };
    b.fallers = (n, size, gap, dy, zig) => b.steps(n, size, gap, dy, zig, 'faller');
    b.mover = (span, o) => {
      o = o || {}; const s = o.size || 3.8, x0 = x, z0 = z;
      x += dx * (span - s) / 2; z += dz * (span - s) / 2;
      const q = add('mover', s, s, { sp: o.sp || 0.95, ph: o.ph || 0 });
      if (o.lat) { q.ax = -dz * o.lat; q.az = dx * o.lat; } else { const amp = (span - s) / 2 - 0.55; q.ax = dx * amp; q.az = dz * amp; }
      x = x0 + dx * span; z = z0 + dz * span;
      for (let i = 0; i < 4; i++) { const f = (i + 0.5) / 4; L.puffs.push({ x: lerp(x0, x, f), y: y + 1.3, z: lerp(z0, z, f), got: false, ph: i }); }
      return b;
    };
    b.lift = (rise, o) => {
      o = o || {}; b.gap(1.7);
      const q = add('lift', 3.8, 3.8, { sp: o.sp || 1.05, ph: o.ph || 0 }); q.by = y + rise / 2; q.ay = rise / 2; q.ph = -Math.PI / 2;
      L.lifts.push(q);
      for (let i = 0; i < 4; i++) L.puffs.push({ x: q.x, y: y + 1.4 + i * rise / 4, z: q.z, got: false, ph: i });
      y += rise; b.gap(1.7);
      return b;
    };
    b.bounce = (dyNext, gapAfter) => { b.gap(2.2); add('bounce', 2.8, 2.8); b.gap(gapAfter || 2.4, dyNext); return b; };
    /* things on the last block */
    b.puffs = (t0, t1, lat, n, o) => { for (let i = 0; i < n; i++) { const f = n > 1 ? i / (n - 1) : 0.5, q = at(lerp(t0, t1, f), lat); L.puffs.push({ x: q[0], y: q[1] + (o && o.y ? o.y : 1.0) + (o && o.arc ? Math.sin(f * Math.PI) * o.arc : 0), z: q[2], got: false, ph: i }); } return b; };
    b.ring = (t, lat, r, n) => { const q = at(t, lat); for (let i = 0; i < n; i++) { const a = i / n * TAU; L.puffs.push({ x: q[0] + Math.cos(a) * r, y: q[1] + 1.0, z: q[2] + Math.sin(a) * r, got: false, ph: i }); } return b; };
    b.en = (kind, t, lat, o) => { const q = at(t, lat), blk = last, e = { kind, x: q[0], y: q[1], z: q[2], bx: q[0], by: q[1], bz: q[2], ax: 0, az: 0, sp: 1.1, ph: L.foes.length * 1.7, dead: false, t: 0, cool: 1.5, stun: 0, face: 0 }; o = o || {}; if (o.ax) { e.ax = -blk.dz0 * o.ax; e.az = blk.dx0 * o.ax; } if (o.al) { e.ax = blk.dx0 * o.al; e.az = blk.dz0 * o.al; } if (o.sp) e.sp = o.sp; if (o.r) e.r = o.r; L.foes.push(e); return b; };
    b.hz = (kind, t, lat, o) => { const q = at(t, lat), blk = last, h = { kind, x: q[0], y: q[1], z: q[2], bx: q[0], bz: q[2], ax: 0, az: 0, sp: 1, ph: L.haz.length * 1.3, per: 3.2, r: 1.1, on: false, warn: false, lx: -blk.dz0, lz: blk.dx0, blk }; o = o || {}; if (o.ax) { h.ax = -blk.dz0 * o.ax; h.az = blk.dx0 * o.ax; } if (o.al) { h.ax = blk.dx0 * o.al; h.az = blk.dz0 * o.al; } if (o.sp) h.sp = o.sp; if (o.per) h.per = o.per; if (o.ph !== undefined) h.ph = o.ph; if (o.r) h.r = o.r; L.haz.push(h); return b; };
    b.arch = t => { const q = at(t, 0), blk = last; L.haz.push({ kind: 'arch', x: q[0], y: q[1], z: q[2], half: blk.wid / 2, ax: blk.dx0, az: blk.dz0, r: 0.6, blk }); return b; };
    b.gust = (dir, o) => { const blk = last; L.haz.push({ kind: 'gust', x: blk.x, y: blk.y, z: blk.z, hw: blk.w / 2 + 1, hd: blk.d / 2 + 1, fx: -blk.dz0 * dir, fz: blk.dx0 * dir, per: (o && o.per) || 4.4, ph: (o && o.ph) || 0, on: false, blk }); return b; };
    b.pod = (kind, t, lat, o) => { o = o || {}; const q = at(t, lat); for (let i = 0; i < (o.stack || 1); i++) { const yy = q[1] + i * 1.12 + (kind === 'float' ? (o.y || 2.6) : 0); L.pods.push({ kind, x: q[0], y: yy, by: yy, z: q[2], broken: false, n: o.n || (kind === 'stone' ? 8 : 5), opal: i === (o.stack || 1) - 1 && o.opal !== undefined ? o.opal : -1, ph: L.pods.length, wob: 0 }); } return b; };
    b.opal = (idx, t, lat, yy) => { const q = at(t, lat); L.opals[idx] = { x: q[0], y: q[1] + (yy || 1.3), z: q[2], got: false, hidden: false, idx }; return b; };
    b.cp = t => { const q = at(t === undefined ? 0.15 : t, 0); L.cps.push({ x: q[0], y: q[1], z: q[2], got: false, wp: last.wp0, rz: last.dz0, rx: last.dx0 }); return b; };
    b.heal = (t, lat) => { const q = at(t, lat); L.heals.push({ x: q[0], y: q[1] + 1.0, z: q[2], got: false }); return b; };
    b.burrow = (t, lat) => { const q = at(t, lat); L.burrows.push({ x: q[0], y: q[1], z: q[2], to: 'bonus' }); return b; };
    b.exit = (t, lat) => { const q = at(t, lat); L.burrows.push({ x: q[0], y: q[1], z: q[2], to: 'main' }); return b; };
    b.goal = t => { const q = at(t === undefined ? 0.6 : t, 0); L.goal = { x: q[0], y: q[1], z: q[2], dx: last.dx0, dz: last.dz0 }; return b; };
    /* a platform beside the last block (lr: 1 right, -1 left): its content follows until back() */
    b.side = (lr, dist, len, w, dy, t) => {
      const secret = dist > 5 || (dy || 0) > 2.7;
      const q0 = last, c = at(t === undefined ? 0.5 : t, 0), off = (q0.wid / 2 + dist + w / 2) * lr, rx = -q0.dz0, rz = q0.dx0;
      stack.push({ x, y, z, dx, dz, last, main, wd });
      dx = q0.dx0; dz = q0.dz0; main = false; y = q0.y + (dy || 0);
      x = c[0] + rx * off - dx * len / 2; z = c[2] + rz * off - dz * len / 2;
      add('ground', len, w, { skin: len <= 5 && w <= 5 ? 'pillar' : 'land', secret });
      return b;
    };
    b.back = () => { const s = stack.pop(); x = s.x; y = s.y; z = s.z; dx = s.dx; dz = s.dz; last = s.last; main = s.main; wd = s.wd; return b; };
    /* the bonus burrow leads to a short course of its own, out of sight behind the start */
    b.bonus = fn => {
      stack.push({ x, y, z, dx, dz, last, main, wd });
      const chaseDir = L.route.length && L.route[0].dz0 > 0;
      x = 0; y = 1.2; z = chaseDir ? -150 : 150; dx = 0; dz = -1; main = false; wd = 8;
      const n0 = L.blocks.length;
      fn(b);
      const q0 = L.blocks[n0]; L.bonus = { x: q0.x, y: q0.y, z: q0.z + q0.len * 0.28 };
      return b.back();
    };
    b.dir = nd => { dx = DIRS[nd][0]; dz = DIRS[nd][1]; return b; };
    b.block = (bx, by, bz, w, d, o) => { const q = { kind: 'ground', x: bx, y: by, z: bz, w, d, len: d, wid: w, dx0: 0, dz0: -1, bx, by, bz, ax: 0, ay: 0, az: 0, sp: 1, ph: 0, mx: 0, my: 0, mz: 0, touch: 0, gone: 0, skin: 'land', main: false, ri: -1, wp0: 0, wp1: 0, pal: th, trail: 0.2 }; if (o) Object.assign(q, o); L.blocks.push(q); return b; };
    b.chase = (kind, o) => { L.chase = Object.assign({ kind, speed: 7.3, z: -16, on: false, t: 0 }, o); return b; };
    b.here = () => [x, y, z];
    b.last = () => last;
    return b;
  }

  /* ---------- geometry for a block of land, a boardwalk, or a stump ---------- */
  function landGeo(G, q, R) {
    const th = q.pal, hw = q.w / 2, hd = q.d / 2, y = q.y, pillar = q.skin === 'pillar';
    const tTrail = rgb(th.top[0]), tGrass = rgb(th.top[1]), tEdge = rgb(th.top[2]), s0 = rgb(th.side[0]), s1 = rgb(th.side[1]);
    const cell = q.arena ? 1.07 : 2.3, nx = Math.max(1, Math.round(q.w / cell)), nz = Math.max(1, Math.round(q.d / cell)), cut = Math.min(1.1, Math.min(hw, hd) * (pillar ? 0.42 : 0.26));
    const P = [], vx = i => -hw + i / nx * q.w, vz = j => -hd + j / nz * q.d;
    const top = (i, j) => { let px = vx(i), pz = vz(j); if ((i === 0 || i === nx) && (j === 0 || j === nz)) { px -= Math.sign(px) * cut * 0.62; pz -= Math.sign(pz) * cut * 0.62; } return [px, pz]; };
    const colAt = (px, pz) => {
      const lat = q.dx0 ? Math.abs(pz) / hd : Math.abs(px) / hw, e = Math.min(hw - Math.abs(px), hd - Math.abs(pz));
      let c = mix3(tGrass, tTrail, sstep(0.72, 0.3, lat) * (q.main ? 1 : q.trail || 0.3));
      if (pillar) c = mix3(tGrass, tTrail, 0.6);
      if (q.arena) { const r = Math.hypot(px, pz); c = mix3(tGrass, tTrail, sstep(15.5, 9.5, r)); c = mix3(c, tEdge, sstep(4.2, 0.5, r) * 0.4); }
      return mix3(c, tEdge, sstep(1.3, 0.1, e) * 0.8);
    };
    G.jit = 0.022;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = top(i, j), b2 = top(i + 1, j), c = top(i + 1, j + 1), d = top(i, j + 1);
      G.quad([q.x + a[0], y, q.z + a[1]], [q.x + b2[0], y, q.z + b2[1]], [q.x + c[0], y, q.z + c[1]], [q.x + d[0], y, q.z + d[1]], colAt((a[0] + c[0]) / 2, (a[1] + c[1]) / 2));
    }
    for (let i = 0; i < nx; i++) P.push(top(i, 0)); for (let j = 0; j < nz; j++) P.push(top(nx, j)); for (let i = nx; i > 0; i--) P.push(top(i, nz)); for (let j = nz; j > 0; j--) P.push(top(0, j));
    // the faces below: a lip of turf, an upper cliff, and a foot that tapers into the water
    const h1 = Math.min(3.2, Math.max(1.2, (y - BOTTOM) * 0.45)), taper = pillar ? Math.min(hw, hd) * 0.4 : Math.min(1.5, Math.min(hw, hd) * 0.3);
    const rows = [[0, 0], [-0.3, -0.13], [-h1, 0.28], [BOTTOM - 0.3 - y, taper]], cols = [mix3(tEdge, s0, 0.25), s0, s1];
    const jit = P.map(() => [(R() - 0.5) * 0.3, (R() - 0.5) * 0.5]);
    const inset = (pt, s) => {
      const ax = Math.abs(pt[0]), az = Math.abs(pt[1]), ex = ax > hw - 0.75 ? 1 : 0, ez = az > hd - 0.75 ? 1 : 0;
      return [q.x + pt[0] - Math.sign(pt[0]) * (s >= 0 ? Math.min(s, ax * 0.8) : s) * ex, q.z + pt[1] - Math.sign(pt[1]) * (s >= 0 ? Math.min(s, az * 0.8) : s) * ez];
    };
    for (let k = 0; k < P.length; k++) {
      const k2 = (k + 1) % P.length;
      for (let r = 0; r < 3; r++) {
        const ja = r === 0 ? 0 : jit[k][r - 1], jb = r === 0 ? 0 : jit[k2][r - 1], jc = r === 2 ? 0 : jit[k][r], jd = r === 2 ? 0 : jit[k2][r];
        const a = inset(P[k], rows[r][1] + ja), b2 = inset(P[k2], rows[r][1] + jb), c = inset(P[k2], rows[r + 1][1] + jd), d = inset(P[k], rows[r + 1][1] + jc);
        G.quad([a[0], y + rows[r][0], a[1]], [b2[0], y + rows[r][0], b2[1]], [c[0], y + rows[r + 1][0], c[1]], [d[0], y + rows[r + 1][0], d[1]], cols[r]);
      }
    }
  }
  function deckGeo(G, q) {
    const th = q.pal, n = Math.max(2, Math.round(q.len / 0.56)), pl = q.len / n, w0 = rgb(th.wood[0]), w1 = rgb(th.wood[1]), dark = mix3(w1, [0.1, 0.08, 0.07], 0.45), ax = q.dx0 !== 0;
    G.jit = 0.07;
    for (let i = 0; i < n; i++) { const a = -q.len / 2 + (i + 0.5) * pl; if (ax) G.box(q.x + a, q.y - 0.08, q.z, pl - 0.05, 0.16, q.wid, i % 2 ? w0 : w1); else G.box(q.x, q.y - 0.08, q.z + a, q.wid, 0.16, pl - 0.05, i % 2 ? w0 : w1); }
    for (const s of [1, -1]) { const o = s * q.wid * 0.34; if (ax) G.box(q.x, q.y - 0.3, q.z + o, q.len, 0.28, 0.22, dark); else G.box(q.x + o, q.y - 0.3, q.z, 0.22, 0.28, q.len, dark); }
    const np = Math.max(2, Math.round(q.len / 4.6));
    for (let i = 0; i <= np; i++) for (const s of [1, -1]) { const a = -q.len / 2 + 0.3 + i / np * (q.len - 0.6), o = s * (q.wid / 2 - 0.12); G.cyl(ax ? q.x + a : q.x + o, BOTTOM, ax ? q.z + o : q.z + a, 0.17, q.y - BOTTOM + 0.62, 6, dark, 0.15, w0); }
    for (const s of [1, -1]) { const o = s * (q.wid / 2 - 0.12); if (ax) G.box(q.x, q.y + 0.5, q.z + o, q.len - 0.6, 0.05, 0.05, '#cdb890'); else G.box(q.x + o, q.y + 0.5, q.z, 0.05, 0.05, q.len - 0.6, '#cdb890'); }
  }

  /* how far the water at each point is from the nearest land: a texture for the foam and the shallows */
  function shoreMap(L) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const q of L.blocks) { if (q.kind !== 'ground') continue; x0 = Math.min(x0, q.x - q.w / 2); x1 = Math.max(x1, q.x + q.w / 2); z0 = Math.min(z0, q.z - q.d / 2); z1 = Math.max(z1, q.z + q.d / 2); }
    x0 -= 14; x1 += 14; z0 -= 14; z1 += 14;
    const cell = Math.max(1, Math.ceil(Math.max(x1 - x0, z1 - z0) / 500)), tw = Math.ceil((x1 - x0) / cell), tz = Math.ceil((z1 - z0) / cell), MAXD = 9;
    const data = new Float32Array(tw * tz).fill(MAXD);
    for (const q of L.blocks) {
      if (q.kind !== 'ground' || q.skin === 'deck' || q.y > WATER + 30) continue;
      const hw = Math.max(0.2, q.w / 2 - 0.5), hd = Math.max(0.2, q.d / 2 - 0.5);
      const i0 = Math.max(0, Math.floor((q.x - hw - MAXD - x0) / cell)), i1 = Math.min(tw - 1, Math.ceil((q.x + hw + MAXD - x0) / cell)), j0 = Math.max(0, Math.floor((q.z - hd - MAXD - z0) / cell)), j1 = Math.min(tz - 1, Math.ceil((q.z + hd + MAXD - z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * cell, pz = z0 + (j + 0.5) * cell, ddx = Math.max(0, Math.abs(px - q.x) - hw), ddz = Math.max(0, Math.abs(pz - q.z) - hd), dd = Math.hypot(ddx, ddz);
        if (dd < data[j * tw + i]) data[j * tw + i] = dd;
      }
    }
    WM.tex = G3.texture(tw, tz, data, WM.tex);
    WM.map[0] = x0; WM.map[1] = z0; WM.map[2] = 1 / (tw * cell); WM.map[3] = 1 / (tz * cell);
  }
  const WM = { ground: null, decor: null, foliage: null, glow: null, pool: null, tex: null, map: [0, 0, 1, 1] };

  /* ---------- dressing a stage: islands either side of the trail, plants and stones, far scenery; then build its meshes ---------- */
  function poolGeo(g, x, y, z, r) {
    for (let i = 0; i < 12; i++) {
      const a0 = i / 12 * TAU, a1 = (i + 1) / 12 * TAU, v = g.v;
      g.tri([x, y, z], [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], '#ffffff');
      const base = v.length - 21; for (const k of [1, 2]) for (let q = 3; q < 6; q++) v[base + k * 7 + q] = 0;
    }
  }
  function dress(L) {
    const R = AG.u.rng(L.seed * 7919 + 13), G = G3.geo(), D = G3.geo(), F = G3.geo(), GL = G3.geo(), PG = G3.geo(), PL = [];
    PG.paint = 1;
    const blocks = L.blocks, route = L.route, th = L.th;
    const rr = (a, b2) => a + R() * (b2 - a);
    // where the side-on camera flies: nothing tall may stand between it and the trail
    const zones = [];
    for (const q of route) if (q.dx0 !== 0) zones.push([q.x - q.w / 2 - 16, q.x + q.w / 2 + 16, q.z + q.d / 2 + 0.3, q.z + 26]);
    const inZone = (x0, x1, z0, z1) => { for (const zr of zones) if (x1 > zr[0] && x0 < zr[1] && z1 > zr[2] && z0 < zr[3]) return true; return false; };
    const clear = (cx, cz, w, d, m) => { for (const o of blocks) { const mm = o.secret ? 12.5 : m; if (Math.abs(o.bx - cx) < (o.w + w) / 2 + mm + Math.abs(o.ax || 0) && Math.abs(o.bz - cz) < (o.d + d) / 2 + mm + Math.abs(o.az || 0)) return false; } return !inZone(cx - w / 2 - 1, cx + w / 2 + 1, cz - d / 2 - 1, cz + d / 2 + 1); };
    if (!L.noFlank) {
      const n0 = route.length;
      for (let ring = 0; ring < 2; ring++) for (let i = 0; i < n0; i++) {
        const q = route[i];
        if (q.kind !== 'ground' || q.len < 6 || L.arena) continue;
        for (const s of [1, -1]) {
          const tries = Math.floor(q.len / (ring ? 16 : 10)) + 1;
          for (let k = 0; k < tries; k++) {
            const w = ring ? rr(8, 16) : rr(5, 11), d = ring ? rr(8, 18) : rr(5, 12), dist = ring ? rr(15, 34) : rr(4.6, 10), t = R();
            const along = (t - 0.5) * q.len, off = s * (q.wid / 2 + dist + (q.dx0 ? d : w) / 2);
            const cx = q.x + q.dx0 * along - q.dz0 * off, cz = q.z + q.dz0 * along + q.dx0 * off;
            if (!clear(cx, cz, w, d, ring ? 3 : 2.8)) continue;
            const y = Math.max(WATER + 0.45, q.y + lerp(th.flankY[0], th.flankY[1], R()) + (ring ? rr(0, th.flankY[1]) : 0));
            blocks.push({ kind: 'ground', x: cx, y, z: cz, w, d, len: d, wid: w, dx0: 0, dz0: -1, bx: cx, by: y, bz: cz, ax: 0, ay: 0, az: 0, sp: 1, ph: 0, mx: 0, my: 0, mz: 0, touch: 0, gone: 0, skin: 'land', main: false, ri: -1, pal: th, flank: true, scenic: true, trail: 0.15 });
          }
        }
      }
    }
    // the arena for a guardian sits in a ring of standing stones and scenery
    if (L.arena) for (let i = 0; i < 14; i++) {
      const a = i / 14 * TAU + 0.2, r = rr(24, 34), w = rr(6, 12), d = rr(6, 12), cx = L.arena.x + Math.cos(a) * r, cz = L.arena.z + Math.sin(a) * r * 0.9;
      if (cz > L.arena.z + 12 || !clear(cx, cz, w, d, 2)) continue;
      const y = Math.max(WATER + 0.45, L.arena.y + lerp(th.flankY[0], th.flankY[1], R()) + rr(0, 2));
      blocks.push({ kind: 'ground', x: cx, y, z: cz, w, d, len: d, wid: w, dx0: 0, dz0: -1, bx: cx, by: y, bz: cz, ax: 0, ay: 0, az: 0, sp: 1, ph: 0, mx: 0, my: 0, mz: 0, touch: 0, gone: 0, skin: 'land', main: false, ri: -1, pal: th, flank: true, scenic: true, trail: 0.15 });
    }
    for (const q of blocks) { if (q.kind !== 'ground') continue; if (q.skin === 'deck') deckGeo(G, q); else landGeo(G, q, R); }
    if (L.arena) for (let i = 0; i < 10; i++) {
      const a = i / 10 * TAU + 0.31, sx = L.arena.x + Math.cos(a) * 14.7, sz = L.arena.z + Math.sin(a) * 14.7, hh = rr(2.2, 4.4); if (Math.sin(a) > 0.45) continue;
      D.jit = 0.12; D.cyl(sx, L.arena.y - 0.1, sz, rr(0.7, 0.95), hh, 5, i3(th.rock, th.side[1], 0.35), rr(0.35, 0.55), rgb(th.rock)); D.cyl(sx, L.arena.y - 0.05, sz, 1.25, 0.22, 6, i3(th.rock, th.side[1], 0.6), 1.05);
    }
    if (L.arena) for (let i = 0; i < 34; i++) { const a = i / 34 * TAU, sr = 13.3 + (i % 2) * 0.5; D.jit = 0.1; D.cyl(L.arena.x + Math.cos(a) * sr, L.arena.y - 0.04, L.arena.z + Math.sin(a) * sr, rr(0.5, 0.72), 0.1, 6, i3(th.rock, th.side[1], rr(0.1, 0.5)), 0.5); }
    // what holds up the things that move: a rail under each raft, a spire under each loose slab, a stalk under each drumcap
    for (const q of blocks) {
      const wc = rgb(th.wood[1]);
      if (q.kind === 'mover') {
        const ax = q.ax, az = q.az, al = Math.hypot(ax, az) || 1, ux = ax / al, uz = az / al, half = al + q.w / 2 - 0.4, yy = q.by - 1.15;
        D.jit = 0.05;
        if (Math.abs(ux) > 0.5) D.box(q.bx, yy, q.bz, half * 2, 0.26, 0.5, wc); else D.box(q.bx, yy, q.bz, 0.5, 0.26, half * 2, wc);
        for (const s of [-1, 0, 1]) D.cyl(q.bx + ux * half * s * 0.92, BOTTOM, q.bz + uz * half * s * 0.92, 0.22, yy - BOTTOM, 6, wc, 0.17);
      } else if (q.kind === 'faller') { D.jit = 0.1; D.cyl(q.bx, BOTTOM, q.bz, 0.75, q.by - 0.6 - BOTTOM, 6, i3(th.side[1], th.side[0], 0.4), 0.3); }
      else if (q.kind === 'bounce') { D.jit = 0.06; D.cyl(q.bx, BOTTOM, q.bz, 0.5, q.by - 1.2 - BOTTOM, 7, '#c9b48e', 0.62); }
    }
    const keepOut = (x, z) => { if (!L.keepPts) return false; for (const k of L.keepPts) if (Math.abs(k[0] - x) < k[2] && Math.abs(k[1] - z) < k[2]) return true; return false; };
    // posts that carry each lift
    for (const q of L.lifts) for (const s of [1, -1]) { const px = q.bx - q.dz0 * s * 2.3, pz = q.bz + q.dx0 * s * 2.3; D.jit = 0.06; D.cyl(px, BOTTOM, pz, 0.2, q.by + q.ay + 2.6 - BOTTOM, 6, rgb(th.wood[1]), 0.16); D.box(px, q.by + q.ay + 2.3, pz, 0.5, 0.2, 0.5, rgb(th.wood[0])); }

    const busy = (x, z, m) => {
      for (const list of [L.pods, L.foes, L.haz, L.cps, L.burrows, L.heals]) for (const o of list) if (Math.abs(o.x - x) < m + 1.2 && Math.abs(o.z - z) < m + 1.2) return true;
      if (L.goal && Math.hypot(L.goal.x - x, L.goal.z - z) < 3.4) return true;
      return false;
    };
    const place = (x, y, z, a, k) => { D.at(x, y, z, a, k); F.at(x, y, z, a, k); GL.at(x, y, z, a, k); };
    const kindOf = pal => (pal === THEMES.salt || pal === THEMES.map ? 'salt' : pal === THEMES.reach ? 'reach' : pal === THEMES.karri ? 'karri' : 'storm');
    for (const q of blocks) {
      if (q.kind !== 'ground' || q.skin === 'deck' || q.bare) continue;
      const pal = q.pal, kd = kindOf(pal), area = q.w * q.d;
      if (q.scenic) {
        // tall things: trees and big stones
        const n = Math.max(1, Math.round(area / 22));
        for (let k = 0; k < n; k++) {
          const px = q.x + (R() - 0.5) * (q.w - 2.4), pz = q.z + (R() - 0.5) * (q.d - 2.4), a = R() * TAU, roll = R();
          if (keepOut(px, pz)) continue;
          place(px, q.y, pz, a, 1);
          if (kd === 'salt') {
            if (roll < 0.3) { PROP.balga(D, F, R, pal); L.cols.push({ x: px, z: pz, r: 0.34, y0: q.y, y1: q.y + 2 }); }
            else if (roll < 0.5) { PROP.teatree(D, F, R, pal, rr(0.9, 1.3)); L.cols.push({ x: px, z: pz, r: 0.3, y0: q.y, y1: q.y + 2.5 }); }
            else if (roll < 0.82) PROP.bush(F, R, pal.leaf, rr(0.8, 1.4)); else PROP.rock(D, R, pal.rock, rr(0.8, 1.5));
          } else if (kd === 'reach') {
            if (roll < 0.36) PROP.heath(F, R, pal, rr(0.8, 1.4));
            else if (roll < 0.52) { PROP.teatree(D, F, R, pal, rr(0.7, 1.0)); L.cols.push({ x: px, z: pz, r: 0.3, y0: q.y, y1: q.y + 2.5 }); }
            else if (roll < 0.8) PROP.rock(D, R, pal.rock, rr(0.9, 1.8)); else PROP.bush(F, R, pal.leaf, rr(0.7, 1.2));
          } else if (kd === 'karri') {
            if (k === 0 && Math.min(q.w, q.d) > 5.5) { place(q.x + (R() - 0.5) * (q.w - 4.5), q.y, q.z + (R() - 0.5) * (q.d - 4.5), a, 1); const cx = D.ox, cz = D.oz; PROP.karri(D, F, R, pal); L.cols.push({ x: cx, z: cz, r: 1.3, y0: q.y, y1: q.y + 60 }); }
            else if (roll < 0.4) PROP.fern(F, R, pal, rr(1, 1.7));
            else if (roll < 0.58) PROP.fungus(D, GL, PL, R, px, q.y, pz);
            else if (roll < 0.7) PROP.log(D, F, R, rr(2.5, 4.5));
            else if (roll < 0.88) PROP.bush(F, R, pal.leaf, rr(0.7, 1.2)); else PROP.rock(D, R, pal.rock, rr(0.8, 1.4));
          } else {
            if (roll < 0.4) PROP.rock(D, R, pal.rock, rr(1, 2));
            else if (roll < 0.62) PROP.deadtree(D, R, rr(0.9, 1.4));
            else if (roll < 0.82) PROP.bush(F, R, pal.leaf, rr(0.6, 1.1)); else PROP.tuft(F, R, pal.leaf[1], rr(1, 1.6));
          }
        }
      }
      // small things along the edges of everything
      const m = Math.round((q.w + q.d) / (q.scenic ? 5 : 3.2));
      for (let k = 0; k < m; k++) {
        const edge = R() < 0.5, sgn = R() < 0.5 ? 1 : -1, inx = edge ? sgn * (q.w / 2 - rr(0.35, 0.9)) : (R() - 0.5) * (q.w - 1.2), inz = edge ? (R() - 0.5) * (q.d - 1.2) : sgn * (q.d / 2 - rr(0.35, 0.9));
        const px = q.x + inx, pz = q.z + inz, roll = R();
        if (busy(px, pz, 0.4) || keepOut(px, pz)) continue;
        // keep the middle of the trail open where it crosses the block's ends
        if (q.main && Math.abs(q.dx0 ? inz : inx) < q.wid / 2 - 1.5) continue;
        place(px, q.y, pz, R() * TAU, 1);
        if (kd === 'salt') { if (roll < 0.45) PROP.tuft(F, R, pal.leaf[k % 3], rr(0.7, 1.3)); else if (roll < 0.72) PROP.bush(F, R, pal.leaf, rr(0.4, 0.62)); else if (roll < 0.88) PROP.rock(D, R, pal.rock, rr(0.35, 0.6)); else PROP.crystals(D, R); }
        else if (kd === 'reach') { if (roll < 0.4) PROP.tuft(F, R, pal.leaf[k % 3], rr(0.7, 1.2)); else if (roll < 0.7) PROP.heath(F, R, pal, rr(0.4, 0.6)); else PROP.rock(D, R, pal.rock, rr(0.35, 0.65)); }
        else if (kd === 'karri') { if (roll < 0.45) PROP.fern(F, R, pal, rr(0.6, 0.95)); else if (roll < 0.62) PROP.fungus(D, GL, PL, R, px, q.y, pz); else if (roll < 0.8) PROP.bush(F, R, pal.leaf, rr(0.4, 0.6)); else PROP.rock(D, R, pal.rock, rr(0.35, 0.6)); }
        else { if (roll < 0.5) PROP.tuft(F, R, pal.leaf[k % 3], rr(0.8, 1.3)); else if (roll < 0.85) PROP.rock(D, R, pal.rock, rr(0.4, 0.7)); else PROP.bush(F, R, pal.leaf, rr(0.4, 0.55)); }
      }
    }
    // salt at the waterline of low land
    if (th === THEMES.salt) for (const q of blocks) { if (q.kind !== 'ground' || q.skin === 'deck' || q.y > 2.4) continue; for (let k = 0; k < Math.round((q.w + q.d) / 4); k++) { const edge = R() < 0.5, sgn = R() < 0.5 ? 1 : -1; place(q.x + (edge ? sgn * (q.w / 2 + 0.25) : (R() - 0.5) * q.w), WATER - 0.05, q.z + (edge ? (R() - 0.5) * q.d : sgn * (q.d / 2 + 0.25)), R() * TAU, rr(0.8, 1.6)); PROP.crystals(D, R); } }
    place(0, 0, 0, 0, 1);

    /* far scenery, lost in the haze */
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const q of route.length ? route : blocks) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
    const nearTrail = (x, z, m) => { for (const q of blocks) if (Math.abs(q.x - x) < q.w / 2 + m && Math.abs(q.z - z) < q.d / 2 + m) return true; return false; };
    const far = (n, fn) => { for (let i = 0; i < n; i++) { const x = rr(x0 - 190, x1 + 190), z = rr(z0 - 190, z1 + 130); if (nearTrail(x, z, 30) || inZone(x - 14, x + 14, z - 14, z + 14)) continue; fn(x, z); } };
    const span = Math.max(1, ((x1 - x0) + (z1 - z0)) / 120);
    D.jit = 0.06;
    if (th === THEMES.salt || th === THEMES.map) far(Math.round(26 * span), (x, z) => { place(x, 0, z, R() * TAU, 1); ell(D, 0, -1.5, 0, rr(14, 34), rr(4, 9), rr(12, 26), i3(th.top[0], th.top[1], R() * 0.5), 9); if (R() < 0.6) { F.at(x + rr(-6, 6), rr(2.5, 4), z + rr(-6, 6), 0, rr(2.5, 4)); PROP.bush(F, R, th.leaf, 1); } });
    if (th === THEMES.reach || th === THEMES.storm) far(Math.round(22 * span), (x, z) => { const w = rr(7, 16), h = rr(6, 26); place(x, 0, z, R() * TAU, 1); D.box(0, h / 2 - 3, 0, w, h + 6, w * rr(0.7, 1.3), i3(th.side[0], th.side[1], R()), rr(0.55, 0.85), rr(0.55, 0.85), rgb(th.top[1])); });
    if (th === THEMES.karri) far(Math.round(120 * span), (x, z) => { if (nearTrail(x, z, 12)) return; const r = rr(1, 2.2); D.cyl(x, -4, z, r, 52, 7, i3('#a79c88', '#5a6470', R() * 0.6), r * 0.65); if (R() < 0.5) ell(F, x + rr(-3, 3), rr(30, 42), z + rr(-3, 3), rr(5, 9), rr(2.5, 4), rr(5, 9), th.leaf[Math.floor(R() * 3)], 6); });
    place(0, 0, 0, 0, 1);
    if (L.decals) { D.jit = 0; for (const k of L.decals) D.disc(k[0], k[1], k[2], k[3], 7, '#f3e6c8'); }
    if (L.lighthouse) { const lh = L.lighthouse; place(lh[0], lh[1], lh[2], 0, lh[3] || 1); PROP.lighthouse(D, GL, !!lh[4]); place(0, 0, 0, 0, 1); }
    for (let k = 0; k < PL.length; k += 4) poolGeo(PG, PL[k], PL[k + 1], PL[k + 2], PL[k + 3]);
    L.pools = PL;
    WM.ground = G.build(WM.ground); WM.decor = D.build(WM.decor); WM.foliage = F.build(WM.foliage); WM.glow = GL.build(WM.glow); WM.pool = PG.build(WM.pool);
    shoreMap(L);
  }
  function i3(a, b, t) { return mix3(rgb(a), rgb(b), t); }

  /* ---------- the trails, written by hand ----------
     Gaps of up to about 4.4 can be cleared with one jump; wider ones, and ledges above 2.6, need the double jump. Far islands
     (14 or more) need the slide leap, stone pods need the thump: these are the secrets that later moves open in earlier trails. */
  const end = b => b.goal(0.6).ring(0.6, 0, 3, 8);
  const STAGES = [
    { id: '1-1', w: 0, name: 'Boardwalk Morning', kind: 'run', par: 34, build: b => end(b.w(9)
      .g(18, 11).puffs(0.4, 0.9, 0, 5)
      .deck(14, 5).puffs(0.1, 0.9, 0, 6)
      .g(16, 10).pod('husk', 0.35, -0.55).pod('husk', 0.45, 0.6).en('scut', 0.78, 0, { ax: 2.6 })
      .gap(3, 0, 3).g(13, 9).cp().puffs(0.3, 0.9, -0.45, 5).hz('thorn', 0.6, 0.55)
      .gap(3.2, 0.7, 3).g(15, 8).arch(0.55).puffs(0.36, 0.74, 0, 5, { y: 0.45 }).pod('husk', 0.9, 0.6)
      .steps(3, 3.4, 2.6, 0.5, 1.4)
      .gap(2.8, 0, 2).g(18, 10).cp(0.12).en('scut', 0.45, -0.3, { ax: 2 }).en('scut', 0.7, 0.4, { ax: 2 }).pod('husk', 0.92, -0.65, { stack: 2 })
        .side(1, 3.2, 7, 6, 0, 0.5).opal(0, 0.5, 0).pod('husk', 0.25, 0.5).puffs(0.3, 0.8, -0.5, 3).back()
      .gap(3.8, 0, 3).deck(16, 5).puffs(0.1, 0.9, 0, 7).en('scut', 0.5, 0, { al: 4 })
      .g(15, 10).heal(0.3, 0.65).pod('husk', 0.6, -0.6).pod('stone', 0.62, 0.65, { opal: 1 })
        .side(-1, 2.4, 6, 6, 3.5, 0.4).pod('husk', 0.4, 0.4).pod('husk', 0.6, -0.4).ring(0.5, 0, 1.6, 6).back()
      .mover(10)
      .g(13, 9).cp(0.12).hz('geyser', 0.6, 0).puffs(0.3, 0.9, 0.7, 4)
        .side(1, 2.6, 5, 5, 0, 0.75).burrow(0.5, 0).back()
      .gap(3.2, 0.6, 3).g(9, 8).en('thorn', 0.5, 0, { ax: 1.6 })
      .gap(3.4, 0, 3).g(16, 11)
      .bonus(b2 => b2.g(9, 8).puffs(0.3, 0.9, 0, 4).steps(4, 3.2, 2.6, 0.6, 1.5).gap(2.6).g(12, 9).pod('husk', 0.3, -0.55).pod('husk', 0.3, 0.55).pod('husk', 0.5, 0, { stack: 2 }).opal(2, 0.75, 0).exit(0.9, 0.75))) },
    { id: '1-2', w: 0, name: 'Pink Lake Hop', kind: 'run', par: 54, build: b => end(b.w(9)
      .g(15, 10).puffs(0.4, 0.9, 0, 4)
      .steps(3, 3.6, 2.8, 0, 1.2)
      .gap(3, 0, 2).g(13, 9).cp().hz('geyser', 0.5, -0.6, { ph: 0 }).hz('geyser', 0.5, 0.6, { ph: 1.6 }).puffs(0.75, 0.95, 0, 3)
      .gap(3.2, 0, 3).mover(11)
      .g(14, 9).en('thorn', 0.3, 0, { ax: 2.2 }).pod('husk', 0.5, 0.7).pod('husk', 0.85, -0.7)
      .turn('R').g(9, 7).puffs(0.2, 0.9, 0, 4)
      .fallers(4, 3.2, 2.2, 0, 0)
      .gap(2.4, 0, 2).g(13, 7).cp().en('scut', 0.6, 0, { al: 3 })
        .side(-1, 3, 6, 6, 0, 0.5).opal(0, 0.5, 0).pod('husk', 0.5, 0.6).back()
      .gap(3.6, 0.6, 3).g(8, 7).hz('geyser', 0.5, 0)
      .gap(3.6, 0.6, 3).g(10, 7).pod('float', 0.5, 0.5, { y: 2.2 }).puffs(0.15, 0.85, -0.5, 4)
      .mover(10, { lat: 2.4 })
      .g(14, 7).en('scut', 0.35, 0.3, { al: 2 })
        .side(-1, 2.6, 5, 5, 3.5, 0.2).opal(1, 0.5, 0).back()
      .turn('F').g(12, 9).cp().pod('stone', 0.5, 0.7).heal(0.5, -0.65)
        .side(1, 3, 5, 5, 0, 0.6).burrow(0.5, 0).back()
      .bounce(2.6).g(10, 8).puffs(0.2, 0.9, 0, 4)
      .gap(3, -1.2, 3).g(10, 8).hz('geyser', 0.5, -0.5, { ph: 0.5 }).hz('thorn', 0.5, 0.65)
      .gap(3.6, 0, 3).g(16, 11)
      .bonus(b2 => b2.g(9, 8).mover(10).g(8, 8).pod('husk', 0.5, 0.55).pod('husk', 0.5, -0.55).fallers(3, 3.2, 2.4, 0.5, 0).gap(2.6).g(10, 9).opal(2, 0.6, 0).ring(0.6, 0, 2, 6).exit(0.9, 0.75))) },
    { id: '1-3', w: 0, name: 'Willy-Willy!', kind: 'chase', par: 40, build: b => end(b.dir('B').w(9).chase('whirl')
      .g(22, 10).puffs(0.5, 0.95, 0, 6)
      .gap(3, 0, 3).g(14, 9).pod('husk', 0.5, 0.55).puffs(0.2, 0.9, -0.4, 5)
      .gap(3.2, 0, 3).g(12, 8).hz('thorn', 0.5, -0.6).puffs(0.2, 0.9, 0.4, 4)
      .steps(3, 3.6, 2.4, 0, 1.2)
      .gap(2.6, 0, 2).g(16, 9).cp().arch(0.6).puffs(0.42, 0.78, 0, 4, { y: 0.45 })
      .gap(3.4, 0, 3).deck(14, 5).puffs(0.1, 0.9, 0, 6)
      .g(14, 10).en('scut', 0.5, 0, { ax: 2.5 }).pod('husk', 0.78, -0.65).pod('husk', 0.78, 0.65)
        .side(1, 2.6, 6, 5, 0, 0.5).opal(0, 0.5, 0).back()
      .fallers(3, 3.4, 2.4, 0, 0)
      .gap(2.6, 0, 2).g(15, 9).cp().hz('thorn', 0.4, 0.6).hz('thorn', 0.75, -0.6).pod('stone', 0.9, 0.7)
        .side(-1, 2.6, 5, 5, 0, 0.3).burrow(0.5, 0).back()
      .gap(3.4, 0.6, 3).g(12, 8).arch(0.5)
      .gap(3.6, 0, 3).g(14, 9).en('scut', 0.4, -0.3, { ax: 2 }).en('scut', 0.7, 0.3, { ax: 2 })
        .side(1, 14.5, 6, 6, 0, 0.5).opal(1, 0.5, 0).pod('husk', 0.5, 0.55).back()
      .steps(3, 3.6, 2.6, 0.4, 1.3)
      .gap(2.8, 0, 2).g(13, 9).cp().pod('husk', 0.5, 0.6, { stack: 2 }).hz('thorn', 0.6, -0.55)
      .gap(3.8, 0, 3).deck(12, 5).puffs(0.1, 0.9, 0, 5)
      .g(18, 11)
      .bonus(b2 => b2.g(9, 8).steps(3, 3.4, 2.6, 0.4, 1.4).gap(2.6).g(8, 8).pod('husk', 0.5, 0, { stack: 3 }).gap(3.2, 0, 3).g(10, 9).opal(2, 0.55, 0).pod('husk', 0.3, 0.6).exit(0.9, 0.75))) },
    { id: '1-4', w: 0, name: 'Balga Rise', kind: 'run', par: 46, build: b => end(b.w(9)
      .g(14, 10).puffs(0.4, 0.9, 0, 4)
      .gap(3, 0.9, 3).g(11, 8).en('pot', 0.55, 0, { ax: 1.8 })
      .steps(3, 3.6, 2.6, 0.9, 1.3)
      .gap(2.6, 0.6, 2).g(14, 9).cp().en('thorn', 0.45, -0.4, { ax: 1.6 }).pod('husk', 0.8, 0.6, { stack: 2 })
      .bounce(3.2).g(12, 8).puffs(0.2, 0.9, 0, 5).en('bird', 0.6, 0, { ax: 3 })
        .side(1, 3, 6, 5, 0, 0.5).opal(0, 0.5, 0).pod('husk', 0.3, 0).back()
      .gap(3.4, 0, 3).mover(10)
      .g(11, 8).hz('thorn', 0.35, 0.6).hz('thorn', 0.7, -0.6)
      .lift(4.2).g(14, 9).cp().en('pot', 0.4, 0.4, { ax: 1.5 }).heal(0.9, 0.65)
        .side(1, 9.8, 6, 6, 0, 0.3).opal(1, 0.5, 0).pod('husk', 0.5, 0.55).back()
      .turn('L').g(9, 7).puffs(0.2, 0.9, 0, 3)
      .fallers(3, 3.2, 2.2, 0.5, 0)
      .gap(2.4, 0.5, 2).g(13, 7).en('bird', 0.5, 0, { al: 3.4 }).pod('stone', 0.2, -0.6)
        .side(1, 2.6, 5, 5, 0, 0.18).burrow(0.5, 0).back()
      .turn('F').g(11, 8).cp().arch(0.55)
      .gap(3.2, 0.7, 3).g(9, 8).hz('geyser', 0.5, 0)
      .steps(3, 3.4, 2.6, 0.7, 1.2)
      .gap(2.8, 0.5, 2).g(16, 11)
      .bonus(b2 => b2.g(9, 8).bounce(3).g(7, 7).pod('husk', 0.5, 0.5).pod('husk', 0.5, -0.5).gap(3.4, -1, 3).g(7, 7).en('scut', 0.5, 0, { ax: 2 }).gap(3.4, -1, 3).g(10, 9).opal(2, 0.55, 0).exit(0.9, 0.75))) },
    { id: '1-B', w: 0, name: 'Clatterclaw', kind: 'boss', boss: 'crab', par: 82, build: b => arena(b) },

    { id: '2-1', w: 1, name: 'Stack Skipping', kind: 'run', par: 48, build: b => end(b.rise(7).w(8)
      .g(14, 9).puffs(0.4, 0.9, 0, 4)
      .steps(4, 4, 3.4, 0.4, 1.6)
      .gap(5.8, 0, 4).g(11, 8).cp().en('pot', 0.55, 0, { ax: 1.8 })
      .gap(3.2, 0, 3).deck(14, 4.6).en('bird', 0.5, 0, { al: 4 }).puffs(0.1, 0.9, 0, 6)
      .g(10, 8).pod('husk', 0.5, 0.65).pod('float', 0.5, -0.55, { y: 3.4 })
      .fallers(4, 3.4, 2.6, 0.6, 1.3)
      .gap(3, 0.6, 2).g(13, 9).cp().en('thorn', 0.4, 0.3, { ax: 2 }).en('pot', 0.75, -0.3, { ax: 1.6 })
        .side(1, 4, 5, 5, 2.2, 0.5).opal(0, 0.5, 0).back()
      .gap(6.2, 1.2, 4).g(10, 8).hz('roller', 0.5, 0, { ax: 2.6 })
      .gap(3.4, 0, 3).mover(12)
      .g(12, 9).heal(0.3, 0.65).pod('stone', 0.6, -0.65, { opal: 1 }).en('bird', 0.7, 0, { ax: 3 })
        .side(-1, 3.4, 5, 5, 0, 0.5).burrow(0.5, 0).back()
      .bounce(3.2).g(9, 8).cp()
      .steps(3, 3.6, 4.6, -0.8, 1.4)
      .gap(4, 0, 3).g(16, 11)
      .bonus(b2 => b2.rise(6).g(9, 8).gap(6, 0, 4).g(6, 6).pod('husk', 0.5, 0.4).gap(6.2, 0.8, 4).g(6, 6).pod('float', 0.5, 0, { y: 3.2 }).gap(5.6, 0, 4).g(10, 9).opal(2, 0.55, 0).ring(0.55, 0, 2, 6).exit(0.9, 0.75))) },
    { id: '2-2', w: 1, name: 'Windward Ledge', kind: 'run', par: 48, build: b => end(b.rise(7).w(8)
      .g(14, 9).puffs(0.4, 0.9, 0, 4)
      .gap(4.8, 0, 3).g(13, 8).en('pot', 0.4, 0, { ax: 2 })
      .turn('R').g(10, 6).cp().puffs(0.2, 0.9, 0, 4)
      .gap(5, 0.6, 3).g(13, 6).gust(1).en('scut', 0.6, 0, { al: 3 })
      .gap(3, 0, 3).mover(11)
      .g(14, 6).hz('roller', 0.55, 0, { al: 4 }).puffs(0.1, 0.9, 0, 5)
        .side(-1, 3, 6, 5, 2.6, 0.5).opal(0, 0.5, 0).pod('husk', 0.25, 0).back()
      .fallers(4, 3.4, 2.8, 0.5, 0)
      .gap(3, 0.5, 2).g(13, 6).cp().gust(-1, { ph: 1 }).en('bird', 0.55, 0, { al: 3.5 }).pod('husk', 0.9, 0)
      .gap(5.6, 0, 4).g(10, 6).en('spit', 0.65, 0)
      .lift(4.4).g(13, 6).en('pot', 0.5, 0, { al: 2.5 }).heal(0.2, 0)
      .turn('F').g(11, 8).cp().pod('stone', 0.5, 0.7)
        .side(1, 14.5, 6, 6, 0, 0.5).opal(1, 0.5, 0).pod('husk', 0.5, 0.55).back()
        .side(-1, 3, 5, 5, -1.5, 0.5).burrow(0.5, 0).back()
      .gap(5, 0, 3).g(9, 8).hz('thorn', 0.5, 0.75).hz('thorn', 0.5, -0.75)
      .bounce(3.2).g(10, 8).puffs(0.2, 0.9, 0, 4)
      .gap(4.6, 0, 3).g(16, 11)
      .bonus(b2 => b2.rise(6).g(9, 8).fallers(4, 3.2, 3, 0.4, 1.2).gap(3).g(7, 7).pod('husk', 0.5, 0, { stack: 2 }).mover(11).g(10, 9).opal(2, 0.55, 0).pod('husk', 0.3, 0.6).exit(0.9, 0.75))) },
    { id: '2-3', w: 1, name: 'King Wave', kind: 'chase', par: 42, build: b => end(b.dir('B').rise(5).w(9).chase('wave')
      .g(22, 10).puffs(0.5, 0.95, 0, 6)
      .gap(4.8, 0, 3).g(13, 9).pod('husk', 0.5, 0.6).puffs(0.2, 0.9, -0.4, 5)
      .gap(5.4, 0.8, 4).g(12, 8).en('pot', 0.55, 0, { ax: 1.8 })
      .steps(3, 3.8, 3.4, 0.5, 1.4)
      .gap(3.4, 0, 2).g(16, 9).cp().arch(0.6).puffs(0.42, 0.78, 0, 4, { y: 0.45 })
      .gap(5.8, 0, 4).deck(13, 5).puffs(0.1, 0.9, 0, 6)
      .g(14, 10).en('thorn', 0.5, 0, { ax: 2.5 }).pod('stone', 0.8, 0.7, { opal: 1 }).pod('husk', 0.8, -0.65)
        .side(-1, 3, 6, 5, 1.8, 0.5).opal(0, 0.5, 0).back()
      .fallers(4, 3.4, 2.8, -0.5, 1.2)
      .gap(3, -0.5, 2).g(15, 9).cp().hz('roller', 0.5, 0, { ax: 2.8 })
        .side(1, 2.6, 5, 5, 0, 0.25).burrow(0.5, 0).back()
      .gap(6, 1, 4).g(12, 8).arch(0.5)
      .gap(5, 0, 3).g(14, 9).en('scut', 0.4, -0.3, { ax: 2 }).en('pot', 0.72, 0.3, { ax: 1.6 })
      .bounce(3.2).g(11, 8).puffs(0.2, 0.9, 0, 4)
      .gap(5.6, -1.4, 4).g(13, 9).cp().pod('husk', 0.5, 0.6, { stack: 2 }).hz('thorn', 0.6, -0.6)
      .gap(6, 0, 4).g(18, 11)
      .bonus(b2 => b2.rise(5).g(9, 8).gap(5.8, 0, 4).g(7, 7).en('pot', 0.5, 0, { ax: 1.6 }).bounce(3.2).g(7, 7).pod('husk', 0.5, 0.5).pod('husk', 0.5, -0.5).gap(5.4, -2, 4).g(10, 9).opal(2, 0.55, 0).exit(0.9, 0.75))) },
    { id: '2-4', w: 1, name: 'The Long Stair', kind: 'run', par: 56, build: b => { b.rise(6).w(8)
      .g(14, 9).puffs(0.4, 0.9, 0, 4)
      .gap(3.4, 1.6, 3).g(9, 8).en('scut', 0.5, 0, { ax: 2 })
      .gap(3.4, 1.6, 3).g(9, 8).en('pot', 0.5, 0, { ax: 1.8 })
      .lift(5).g(12, 8).cp().hz('roller', 0.6, 0, { ax: 2.6 })
        .side(1, 3, 5, 5, 3.4, 0.5).opal(0, 0.5, 0).back()
      .gap(6, 0.6, 4).g(10, 8).en('spit', 0.6, 0.4).pod('husk', 0.4, -0.65)
      .turn('L').g(9, 6).puffs(0.2, 0.9, 0, 3)
      .steps(4, 3.6, 3.2, 1, 0)
      .gap(3.2, 1, 2).g(13, 6).cp().gust(-1).en('bird', 0.5, 0, { al: 3.4 })
      .mover(12, { sp: 1.1 })
      .g(13, 6).en('thorn', 0.5, 0, { al: 2.6 }).pod('float', 0.85, 0, { y: 3.3 })
        .side(1, 2.8, 5, 5, 0, 0.2).burrow(0.5, 0).back()
      .turn('F').g(11, 8).heal(0.5, 0.65).pod('stone', 0.5, -0.7)
      .bounce(3.2).g(9, 8).cp()
      .fallers(4, 3.4, 2.8, 0.9, 1.3)
      .gap(3, 0.9, 2).g(12, 9).en('pot', 0.4, 0.4, { ax: 1.5 }).en('thorn', 0.7, -0.4, { ax: 1.5 })
        .side(-1, 14.5, 6, 6, 0, 0.6).opal(1, 0.5, 0).pod('husk', 0.5, 0.55).back()
      .lift(5.2).g(10, 8).puffs(0.2, 0.9, 0, 4)
      .gap(5, 0.8, 3).g(18, 12);
      const h = b.here(); b.L.lighthouse = [h[0] + 4, h[1] - 0.2, h[2] - 16, 1, 0]; b.block(h[0] + 4, h[1] - 0.2, h[2] - 16, 16, 16, { scenic: false, bare: true });
      end(b.bonus(b2 => b2.rise(6).g(9, 8).lift(4.5).g(7, 7).pod('husk', 0.5, 0, { stack: 2 }).gap(6, 0, 4).g(7, 7).en('bird', 0.5, 0, { ax: 2 }).gap(5.8, -3, 4).g(10, 9).opal(2, 0.55, 0).pod('float', 0.3, 0.5, { y: 3 }).exit(0.9, 0.75))); } },
    { id: '2-B', w: 1, name: 'Captain Squall', kind: 'boss', boss: 'gull', par: 105, build: b => arena(b.rise(13)) },

    { id: '3-1', w: 2, name: 'Ghost Fungus Glade', kind: 'run', par: 44, build: b => end(b.rise(0.6).w(9)
      .g(15, 10).puffs(0.4, 0.9, 0, 4)
      .gap(5.4, 0, 3).g(11, 8).en('spit', 0.6, 0.4)
      .bounce(3.2).g(9, 8).puffs(0.2, 0.9, 0, 3)
      .bounce(3.2).g(11, 8).cp().en('thorn', 0.55, 0, { ax: 2 })
      .gap(5.8, -2.4, 4).g(12, 9).en('whirl', 0.5, 0, { ax: 3, sp: 0.8 }).pod('husk', 0.2, 0.7).pod('husk', 0.85, -0.7)
        .side(1, 3.2, 6, 5, 1.6, 0.5).opal(0, 0.5, 0).back()
      .steps(4, 3.6, 3.2, 0.5, 1.5)
      .gap(3.4, 0, 2).g(13, 9).cp().en('pot', 0.4, 0.4, { ax: 1.6 }).en('spit', 0.8, -0.5).pod('stone', 0.6, 0.72)
        .side(-1, 3, 5, 5, 0, 0.6).burrow(0.5, 0).back()
      .mover(10, { lat: 2.6 })
      .g(12, 8).hz('roller', 0.5, 0, { ax: 2.6 }).heal(0.85, 0.6)
      .fallers(4, 3.4, 2.8, 0.6, 1.3)
      .gap(3, 0.6, 2).g(13, 9).cp().en('whirl', 0.5, 0, { ax: 3, sp: 0.9 }).en('bird', 0.8, 0, { ax: 3 })
        .side(1, 14.5, 6, 6, 0, 0.5).opal(1, 0.5, 0).pod('husk', 0.5, 0.55).back()
      .gap(6.4, 0.8, 4).g(10, 8).pod('float', 0.5, 0.5, { y: 3.4 })
      .gap(5, 0, 3).g(16, 11)
      .bonus(b2 => b2.rise(0.6).g(9, 8).bounce(3.2).g(6, 6).bounce(3.2).g(6, 6).pod('husk', 0.5, 0, { stack: 2 }).gap(5.6, -3, 4).g(7, 7).en('thorn', 0.5, 0, { ax: 1.6 }).gap(5.6, -3, 4).g(10, 9).opal(2, 0.55, 0).exit(0.9, 0.75))) },
    { id: '3-2', w: 2, name: 'Fallen Giants', kind: 'run', par: 50, build: b => end(b.rise(1).w(8)
      .g(14, 9).puffs(0.4, 0.9, 0, 4)
      .gap(4.8, 0.8, 3).g(12, 8).en('pot', 0.4, 0, { ax: 1.8 })
      .turn('R').deck(16, 4.4).puffs(0.1, 0.9, 0, 6).en('scut', 0.6, 0, { al: 3 })
      .gap(5.4, 0, 3).g(11, 6).cp().hz('roller', 0.55, 0, { al: 3.4 })
      .gap(5.8, 1, 4).deck(14, 4.4).en('thorn', 0.5, 0, { al: 3 })
        .side(-1, 3, 5, 5, 2.4, 0.5).opal(0, 0.5, 0).back()
      .fallers(4, 3.4, 2.8, 0.5, 0)
      .gap(3, 0.5, 2).g(12, 6).cp().en('spit', 0.7, 0).pod('husk', 0.3, 0)
      .lift(4.6).deck(14, 4.4).en('bird', 0.5, 0, { al: 4 }).puffs(0.1, 0.9, 0, 5)
      .g(12, 6).en('whirl', 0.5, 0, { al: 3.4, sp: 0.8 }).heal(0.1, 0)
        .side(-1, 14.5, 6, 6, 0, 0.6).opal(1, 0.5, 0).pod('husk', 0.5, 0.55).back()
      .mover(12)
      .g(13, 6).pod('stone', 0.25, 0).en('pot', 0.65, 0, { al: 2.4 })
      .turn('F').g(11, 8).cp()
        .side(1, 3, 5, 5, 0, 0.5).burrow(0.5, 0).back()
      .gap(6, 0, 4).g(9, 8).hz('thorn', 0.5, 0.75).hz('thorn', 0.5, -0.75)
      .steps(3, 3.6, 3.4, -0.8, 1.4)
      .gap(4.6, 0, 3).g(16, 11)
      .bonus(b2 => b2.rise(1).g(9, 8).deck(12, 4).en('scut', 0.5, 0, { al: 3 }).gap(5.6, 0, 4).g(6, 6).pod('husk', 0.5, 0, { stack: 3 }).fallers(3, 3.2, 3, 0.4, 1.2).gap(3).g(10, 9).opal(2, 0.55, 0).exit(0.9, 0.75))) },
    { id: '3-3', w: 2, name: 'Night Flutter', kind: 'chase', par: 43, build: b => end(b.dir('B').rise(1).w(9).chase('bats', { speed: 7.5 })
      .g(22, 10).puffs(0.5, 0.95, 0, 6)
      .gap(5, 0, 3).g(13, 9).pod('husk', 0.5, 0.6).puffs(0.2, 0.9, -0.4, 5)
      .bounce(3).g(10, 8).puffs(0.2, 0.9, 0, 3)
      .gap(5.8, -1.5, 4).g(12, 8).en('thorn', 0.55, 0, { ax: 2 })
      .steps(3, 3.8, 3.6, 0.5, 1.4)
      .gap(3.6, 0, 2).g(16, 9).cp().arch(0.6).puffs(0.42, 0.78, 0, 4, { y: 0.45 })
      .gap(6, 0, 4).deck(13, 4.6).puffs(0.1, 0.9, 0, 6)
      .g(14, 10).en('pot', 0.5, 0, { ax: 2 }).pod('stone', 0.8, 0.7).pod('husk', 0.8, -0.65)
        .side(-1, 3, 6, 5, 1.8, 0.5).opal(0, 0.5, 0).back()
      .fallers(4, 3.4, 2.8, 0.5, 1.2)
      .gap(3.2, 0.5, 2).g(15, 9).cp().hz('roller', 0.5, 0, { ax: 2.8 })
        .side(1, 2.6, 5, 5, 0, 0.25).burrow(0.5, 0).back()
      .gap(6.2, 1, 4).g(12, 8).arch(0.5)
      .gap(5.4, 0, 3).g(14, 9).en('scut', 0.4, -0.3, { ax: 2 }).en('thorn', 0.72, 0.3, { ax: 1.6 })
        .side(1, 14.5, 6, 6, 0, 0.5).opal(1, 0.5, 0).pod('husk', 0.5, 0.55).back()
      .gap(6, -1, 4).g(13, 9).cp().pod('husk', 0.5, 0.6, { stack: 2 }).hz('thorn', 0.6, -0.6)
      .gap(6.2, 0, 4).g(18, 11)
      .bonus(b2 => b2.rise(1).g(9, 8).gap(6, 0, 4).g(6, 6).en('pot', 0.5, 0).gap(6, 0.8, 4).g(6, 6).pod('husk', 0.5, 0, { stack: 2 }).bounce(3.2).g(10, 9).opal(2, 0.55, 0).pod('float', 0.3, 0.5, { y: 3 }).exit(0.9, 0.75))) },
    { id: '3-4', w: 2, name: 'Canopy Climb', kind: 'run', par: 66, build: b => end(b.rise(1).w(8)
      .g(14, 9).puffs(0.4, 0.9, 0, 4)
      .bounce(3.2).g(8, 7).en('scut', 0.5, 0, { ax: 2 })
      .bounce(3.2).g(10, 8).cp().en('spit', 0.65, 0.4)
      .gap(6, 1, 4).g(9, 8).en('pot', 0.5, 0, { ax: 1.8 })
      .lift(5).g(12, 8).hz('roller', 0.55, 0, { ax: 2.6 }).pod('husk', 0.15, 0.7)
        .side(-1, 3, 5, 5, 3.4, 0.5).opal(0, 0.5, 0).back()
      .turn('R').deck(14, 4.4).cp(0.3).puffs(0.2, 0.9, 0, 5).en('bird', 0.6, 0, { al: 3.5 })
      .fallers(4, 3.4, 3, 0.8, 0)
      .gap(3.2, 0.8, 2).g(12, 6).en('whirl', 0.5, 0, { al: 3.2, sp: 0.8 })
        .side(-1, 3, 5, 5, 0, 0.5).burrow(0.5, 0).back()
      .mover(13, { sp: 1.1 })
      .g(12, 6).cp().en('thorn', 0.5, 0, { al: 2.6 }).pod('float', 0.85, 0, { y: 3.3 })
      .lift(5.4).deck(13, 4.4).en('scut', 0.5, 0, { al: 3 })
      .g(12, 6).heal(0.2, 0).en('spit', 0.7, 0)
      .turn('F').g(11, 8).cp().pod('stone', 0.5, 0.7).pod('stone', 0.5, -0.7)
        .side(-1, 14.5, 6, 6, 0, 0.5).opal(1, 0.5, 0).pod('husk', 0.5, 0.55).back()
      .steps(4, 3.6, 3.6, 1, 1.4)
      .gap(3.6, 1, 2).g(10, 8).en('pot', 0.5, 0.3, { ax: 1.5 }).en('bird', 0.5, -0.3, { ax: 2.5 })
      .gap(6.4, 0.6, 4).g(16, 11)
      .bonus(b2 => b2.rise(1).g(9, 8).lift(5).g(6, 6).pod('husk', 0.5, 0, { stack: 2 }).mover(12).g(6, 6).en('thorn', 0.5, 0, { ax: 1.4 }).gap(6, -3, 4).g(10, 9).opal(2, 0.55, 0).pod('float', 0.3, 0.5, { y: 3 }).exit(0.9, 0.75))) },
    { id: '3-B', w: 2, name: 'Mother Mopoke', kind: 'boss', boss: 'owl', par: 115, build: b => arena(b.rise(1.5)) },

    { id: 'E', w: 3, name: 'Storm Front', kind: 'chase', par: 54, build: b => { b.dir('B').rise(4).w(9).chase('storm', { speed: 7.6 })
      .g(22, 10).puffs(0.5, 0.95, 0, 6)
      .gap(5.4, 0, 3).g(13, 9).hz('bolt', 0.5, 0.75).puffs(0.2, 0.9, -0.3, 5)
      .gap(6, 0.8, 4).g(12, 8).en('pot', 0.55, 0, { ax: 1.8 }).gust(1)
      .steps(4, 3.8, 3.6, 0.5, 1.4)
      .gap(3.6, 0, 2).g(16, 9).cp().arch(0.6).puffs(0.42, 0.78, 0, 4, { y: 0.45 }).hz('bolt', 0.25, -0.75)
      .gap(6.2, 0, 4).deck(13, 4.6).puffs(0.1, 0.9, 0, 6)
      .g(14, 10).en('thorn', 0.5, 0, { ax: 2.5 }).pod('stone', 0.8, 0.7).pod('husk', 0.8, -0.65).hz('bolt', 0.2, 0.75)
        .side(-1, 3, 6, 5, 1.8, 0.5).opal(0, 0.5, 0).back()
      .fallers(5, 3.4, 2.8, 0.5, 1.2)
      .gap(3.2, 0.5, 2).g(15, 9).cp().hz('roller', 0.5, 0, { ax: 2.8 }).gust(-1, { ph: 1.5 })
        .side(1, 2.6, 5, 5, 0, 0.25).burrow(0.5, 0).back()
      .gap(6.4, 1, 4).g(12, 8).arch(0.5).hz('bolt', 0.85, 0.75)
      .bounce(3.2).g(11, 8).puffs(0.2, 0.9, 0, 4)
      .gap(6, -1.6, 4).g(14, 9).en('scut', 0.4, -0.3, { ax: 2 }).en('pot', 0.72, 0.3, { ax: 1.6 })
        .side(1, 14.5, 6, 6, 0, 0.5).opal(1, 0.5, 0).pod('husk', 0.5, 0.55).back()
      .steps(3, 3.8, 3.8, 0.6, 1.4)
      .gap(3.8, 0, 2).g(13, 9).cp().pod('husk', 0.5, 0.6, { stack: 2 }).hz('thorn', 0.6, -0.6).hz('bolt', 0.3, 0.75)
      .gap(6.4, 0, 4).deck(12, 5).puffs(0.1, 0.9, 0, 5)
      .g(12, 9).gust(1, { ph: 0.6 }).en('thorn', 0.5, 0, { ax: 2 })
      .gap(6.2, 0.8, 4).g(22, 13);
      const h = b.here(); b.L.lighthouse = [h[0], h[1] - 0.2, h[2] + 12, 1, 0]; b.block(h[0], h[1] - 0.2, h[2] + 12, 18, 18, { scenic: false, bare: true });
      b.goal(0.55).ring(0.55, 0, 3, 8);
      b.bonus(b2 => b2.rise(4).g(9, 8).gap(6, 0, 4).g(6, 6).pod('husk', 0.5, 0, { stack: 2 }).gap(6.2, 0.8, 4).g(6, 6).en('pot', 0.5, 0).bounce(3.2).g(10, 9).opal(2, 0.55, 0).pod('float', 0.3, 0.5, { y: 3 }).exit(0.9, 0.75)); } }
  ];
  function arena(b) { b.g(30, 30); const q = b.last(); q.arena = true; b.L.arena = { x: q.x, y: q.y, z: q.z, r: 14.2 }; b.L.start = { x: q.x, y: q.y, z: q.z + 9 }; return b; }
  const RUNS = STAGES.filter(s => s.kind !== 'boss' && s.id !== 'E').length;      // trails that count toward the true ending
  const WORLD_NAMES = ['Saltbush Shallows', 'Lighthouse Reach', 'Karri Night', 'Storm Front'];
  const MOVE_INFO = [
    { bit: DJ, name: 'Skip-hop', how: 'Press A again in the air for a second jump.', tok: 'A' },
    { bit: POUND, name: 'Thump', how: 'Press Y in the air to drop like a stone. It cracks stone pods.', tok: 'Y' },
    { bit: LEAP, name: 'Slide leap', how: 'Belly-slide with B, then jump with A to fly a long way. Skip-hop in the air to go further still.', tok: 'B + A' }
  ];

  function buildStage(si) {
    const def = STAGES[si], b = Builder(WORLD_KEYS[def.w], si + 1);
    def.build(b);
    const L = b.L;
    L.def = def; L.si = si;
    if (!L.arena && L.route.length) { const q = L.route[0]; L.start = { x: q.x - q.dx0 * q.len * 0.3, y: q.y, z: q.z - q.dz0 * q.len * 0.3 }; }
    for (const pd of L.pods) L.podTotal++;
    for (const o of L.opals) if (o) for (const pd of L.pods) if (pd.opal === o.idx) o.hidden = true;
    for (let i = 0; i < 3; i++) { if (L.opals[i]) continue; const pd = L.pods.find(q => q.opal === i); if (pd) L.opals[i] = { x: pd.x, y: pd.y + 1.4, z: pd.z, got: false, hidden: true, idx: i }; }
    if (L.chase) { L.chase.z = L.start.z - 17; L.chase.z0 = L.chase.z; }
    L.endBlock = L.route[L.route.length - 1];
    if (G3.ok) dress(L);
    return L;
  }

  /* the world map: four islands and a path of sixteen stops */
  const NODES = [[-15, 6], [-9, 1], [-3, 5], [3, 0], [9, -5], [18, -9], [24, -14], [30, -9], [35, -15], [39, -19], [30, -31], [23, -36], [16, -31], [9, -37], [2, -41], [-12, -47]];
  function groundAt(L, x, z) { let y = -1e9; for (const o of L.blocks) if (o.kind === 'ground' && Math.abs(x - o.x) <= o.w / 2 && Math.abs(z - o.z) <= o.d / 2 && o.y > y) y = o.y; return y; }
  function buildMap(lit) {
    const b = Builder('map', 99), L = b.L; L.noFlank = true; L.isMap = true; L.keepPts = []; L.decals = [];
    const isl = [[-6, 0.9, 3, 26, 16, 'salt'], [7, 0.9, -4, 16, 12, 'salt'], [26, 3.2, -12, 22, 15, 'reach'], [38, 4.4, -20, 13, 13, 'reach'], [17, 1.7, -34, 34, 14, 'karri'], [2, 1.7, -40, 13, 11, 'karri'], [-12, 2.4, -47, 10, 9, 'storm']];
    for (const s of isl) b.block(s[0], s[1], s[2], s[3], s[4], { pal: THEMES[s[5]], scenic: true, trail: 0.25 });
    L.nodes = NODES.map(n => ({ x: n[0], z: n[1], y: 0 }));
    for (let i = 0; i < NODES.length - 1; i++) {
      const a = NODES[i], c = NODES[i + 1], len = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.ceil(len / 1.3);
      let lastY = groundAt(L, a[0], a[1]);
      for (let k = 0; k <= n; k++) {
        const f = k / n, x = lerp(a[0], c[0], f), z = lerp(a[1], c[1], f); let y = groundAt(L, x, z);
        if (y < -1e8) { const ya = groundAt(L, a[0], a[1]), yc = groundAt(L, c[0], c[1]); y = lerp(ya, yc, f); if (groundAt(L, x, z) < -1e8) b.block(x, y, z, 2.3, 2.3, { pal: THEMES.map, skin: 'pillar', bare: true }); }
        lastY = y; L.keepPts.push([x, z, 1.7]);
        if (k > 0 && k < n) L.decals.push([x, y + 0.035, z, 0.2]);
      }
    }
    for (const nd of L.nodes) { nd.y = groundAt(L, nd.x, nd.z); L.keepPts.push([nd.x, nd.z, 2.6]); }
    L.lighthouse = [41.5, 4.4, -22.5, 0.5, lit ? 1 : 0]; L.keepPts.push([41.5, -22.5, 3.2]);
    L.start = { x: L.nodes[0].x, y: L.nodes[0].y, z: L.nodes[0].z };
    if (G3.ok) dress(L);
    return L;
  }

  function create() {
    if (G3.ok && !M) buildMeshes();
    const demo = AG.demo;
    const rumble = (strong, weak, ms) => { if (!demo) AG.input.rumble(strong, weak, ms); };
    const parts = new AG.Particles3(560); parts.puffs = true;
    const pops = [];
    let save = AG.store.get(ID, null);
    if (!save || save.v !== 1) save = { v: 1, lv: {}, moves: 0, lives: 5, puffs: 0, node: 0, seen: {}, end: 0 };
    const persist = () => { if (!demo) AG.store.set(ID, save); };
    /* who is on the trail: mates are earned by clearing stops, so an older save already holds whichever it has earned */
    const unlocked = a => !a.at || !!(save.lv[a.at] && save.lv[a.at].f);
    const mateCount = () => { let k = 0; for (const a of ANIMALS) if (unlocked(a)) k++; return k; };
    let A = ANIMALS[0], runV = RUN, jumpV = JUMP, jump2V = JUMP2;
    const mate = () => A;                                        // for the few places where A already means something else (an arena, the jump button)
    function setAnimal(key) { A = ANIMALS.find(a => a.key === key) || ANIMALS[0]; runV = RUN * A.run; jumpV = JUMP * A.jump; jump2V = JUMP2 * (1 + (A.jump - 1) * 0.7); }
    { const want = demo ? ANIMALS[demoSeq++ % ANIMALS.length] : ANIMALS.find(a => a.key === save.animal); setAnimal(want && (demo || unlocked(want)) ? want.key : 'quokka'); }
    const g = {
      score: 0, over: false, mode: 'title', modeT: 0, t: 0, L: null, th: THEMES.map, si: -1, moves: save.moves | 0, lives: Math.max(3, save.lives || 5), puffs: save.puffs || 0,
      time: 0, pods: 0, got: [false, false, false], hits: 0, deaths: 0, cp: { x: 0, y: 0, z: 0, wp: 0 }, inBonus: false, ret: null, fade: 0, fadeDir: 0, fadeFn: null,
      sub: null, menu: 0, navLast: 0, res: null, boss: null, zones: [], seeds: [], flash: 0, flashT: 3, holdBack: 0, node: clamp(save.node | 0, 0, NODES.length - 1), walk: null, confirm: 0,
      smashed: 0, cleared: 0, card: null, endKind: 0, lit: !!save.end, stats: { fps: 60 }, mateSel: 0, matesFrom: 'title', swam: false, locked: 0
    };
    const p = {
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, face: -Math.PI / 2, ground: null, last: null, jumps: 0, coyote: 0, buffer: 0, spin: 0, spinCool: 0, hover: 0, hovered: false, slide: 0, low: false, crouch: false, leap: false,
      pound: 0, poundT: 0, stun: 0, inv: 0, hurt: 0, hearts: 3, run: 0, squash: 0, sqv: 0, flip: 0, idle: 0, fid: 0, fidT: 3, blink: 0, blinkT: 2, bounced: false, win: 0, bur: 0, burTo: null, air: 0, bank: 0, tail: 0, tailV: 0, lookYaw: 0, sad: 0, glT: 0, glArm: false, gliding: false, gl: 0, guardFx: 0
    };
    const cam = { x: 0, y: 0, z: 0, o: [0, 5.5, 9.4, 0, 1.2, -5.5], mode: 'behind', vista: 0, fov: 50 };
    const CAMS = { behind: [0, 5.3, 9.2, 0, 1.25, -5.5], side: [0, 3.9, 15.5, 0, 1.5, -3], front: [0, 7.4, 14.5, 0, 0.9, 1.8], arena: [0, 10.4, 19, 0, 0.6, -2.6], map: [0, 15.5, 15.5, 0, 0, -3.2], title: [0, 3.3, 8.2, 0, 1.5, -1], mates: [0.12, 1.75, 4.5, 0.12, 0.98, 0] };
    const PT = { x: 0, y: 0, s: 0, vis: false }, eye = [0, 0, 0], tgt = [0, 0, 0];

    const done = i => !!(save.lv[STAGES[i].id] && save.lv[STAGES[i].id].f);
    const rec = i => save.lv[STAGES[i].id] || null;
    const allFound = () => { for (let i = 0; i < STAGES.length; i++) { const s = STAGES[i]; if (s.id === 'E') continue; const r = rec(i); if (!r || !r.f) return false; if (s.kind !== 'boss' && !(r.o && r.o[0] && r.o[1] && r.o[2] && r.pods)) return false; } return true; };
    const isOpen = i => (i === 0 ? true : STAGES[i].id === 'E' ? done(i - 1) && allFound() : done(i - 1));
    const nextNode = () => { for (let i = 0; i < STAGES.length; i++) if (isOpen(i) && !done(i)) return i; return clamp(save.node | 0, 0, STAGES.length - 1); };
    const leaves = i => { const r = rec(i), s = STAGES[i]; if (!r || !r.f) return [0, 0, 0]; return [1, s.kind === 'boss' ? (r.brave ? 1 : 0) : (r.o && r.o[0] && r.o[1] && r.o[2] && r.pods ? 1 : 0), r.sw ? 1 : 0]; };
    const totals = () => { let lf = 0, op = 0; for (let i = 0; i < STAGES.length; i++) { const l = leaves(i), r = rec(i); lf += l[0] + l[1] + l[2]; if (r && r.o) op += (r.o[0] ? 1 : 0) + (r.o[1] ? 1 : 0) + (r.o[2] ? 1 : 0); } return { lf, op }; };

    function setMode(m) { g.mode = m; g.modeT = 0; }
    function fadeTo(fn) { if (g.fadeDir) return; g.fadeDir = 1; g.fadeFn = fn; }
    function say(id, text, dur) { g.sub = { text, t: 0, dur: dur || 6 }; if (!demo) AG.audio.speak(id); }
    function music(id) { if (!demo) AG.audio.music.play(id); }
    function pop(x, y, z, str, col) { pops.push({ x, y, z, str, color: col || '#fff', t: 0 }); if (pops.length > 26) pops.shift(); }
    function addScore(n, x, y, z, col) { g.score += n; if (x !== undefined && !demo) pop(x, y, z, '+' + n, col); }

    /* ---------- entering places ---------- */
    function resetHero(x, y, z, face) {
      p.x = x; p.y = y + 0.02; p.z = z; p.vx = p.vy = p.vz = 0; p.ground = null; p.jumps = 0; p.spin = 0; p.slide = 0; p.pound = 0; p.stun = 0; p.hurt = 0; p.leap = false; p.flip = 0; p.win = 0; p.bur = 0; p.low = p.crouch = false; p.squash = 0; p.sqv = 0; p.sad = 0; p.hover = 0; p.gliding = false; p.glArm = false; p.glT = A.glide; p.gl = 0;
      if (face !== undefined) p.face = face;
    }
    function camSnap() {
      const L = g.L, blk = nearBlock();
      cam.mode = camMode(blk);
      const c = CAMS[cam.mode]; for (let i = 0; i < 6; i++) cam.o[i] = c[i]; cam.fov = cam.mode === 'front' ? 57 : 50;
      if (cam.mode === 'side' && blk) cam.o[0] = cam.o[3] = blk.dx0 * 3.2;
      cam.x = focusX(blk); cam.y = p.y; cam.z = focusZ(blk);
      if (L && L.arena) { cam.x = L.arena.x; cam.y = L.arena.y; cam.z = L.arena.z; }
    }
    function nearBlock() { if (p.last) return p.last; const L = g.L; let best = null, bd = 1e9; if (!L) return null; for (const o of L.blocks) { const d = Math.max(Math.abs(p.x - o.x) - o.w / 2, 0) + Math.max(Math.abs(p.z - o.z) - o.d / 2, 0) + Math.abs(p.y - o.y) * 0.5; if (d < bd) { bd = d; best = o; } } return best; }
    function camMode(blk) { const L = g.L; if (g.mode === 'title') return 'title'; if (g.mode === 'mates') return 'mates'; if (L && L.isMap) return 'map'; if (L && L.arena) return 'arena'; if (!blk) return 'behind'; return blk.dx0 ? 'side' : blk.dz0 > 0 ? 'front' : 'behind'; }
    function focusX(blk) { if (!blk || cam.mode === 'side' || cam.mode === 'map' || cam.mode === 'title' || cam.mode === 'mates') return p.x; return blk.main ? lerp(blk.x, p.x, 0.6) : p.x; }
    function focusZ(blk) { if (blk && cam.mode === 'side') return blk.main ? lerp(blk.z, p.z, 0.35) : p.z; return p.z; }

    function enterMap(node, walkTo) {
      g.L = buildMap(g.lit); g.th = THEMES.map; g.si = -1; g.boss = null; g.zones.length = 0; g.seeds.length = 0; parts.p.length = 0; pops.length = 0;
      g.node = clamp(node, 0, NODES.length - 1); g.walk = null;
      const nd = g.L.nodes[g.node]; resetHero(nd.x, nd.y, nd.z, Math.PI / 2); p.ground = null; p.last = null; p.hearts = A.hearts;
      setMode('map'); camSnap(); music('quokka-map');
      if (walkTo !== undefined && walkTo !== g.node && isOpen(walkTo)) startWalk(walkTo);
    }
    function startWalk(to) { const a = g.L.nodes[g.node], c = g.L.nodes[to]; g.walk = { from: g.node, to, t: 0, len: Math.hypot(c.x - a.x, c.z - a.z) }; }
    function enterTitle() { g.L = buildMap(g.lit); g.th = THEMES.map; g.si = -1; g.boss = null; g.zones.length = 0; g.node = nextNode(); const nd = g.L.nodes[g.node]; resetHero(nd.x, nd.y, nd.z, 1.1); p.last = null; setMode('title'); g.menu = 0; g.confirm = 0; camSnap(); music('quokka-map'); }
    function enterStage(si, quiet) {
      const def = STAGES[si];
      g.L = buildStage(si); g.si = si; g.th = g.L.th;
      g.time = 0; g.pods = 0; g.got = [false, false, false]; g.hits = 0; g.deaths = 0; g.inBonus = false; g.ret = null; g.boss = null; g.zones.length = 0; g.seeds.length = 0; parts.p.length = 0; pops.length = 0; g.holdBack = 0;
      const r = rec(si); if (r && r.o) for (let i = 0; i < 3; i++) if (r.o[i] && g.L.opals[i]) { g.L.opals[i].got = true; g.L.opals[i].ghost = true; }
      const s = g.L.start, q = g.L.route[0];
      g.cp.x = s.x; g.cp.y = s.y; g.cp.z = s.z; g.cp.wp = 0;
      resetHero(s.x, s.y, s.z, q && q.dz0 > 0 ? Math.PI / 2 : -Math.PI / 2); p.last = null; p.hearts = A.hearts; p.inv = 0; g.swam = false;
      if (def.kind === 'boss') bossInit(def.boss);
      setMode(quiet ? 'play' : 'intro'); camSnap();
      music(def.kind === 'boss' ? 'quokka-boss' : 'quokka');
      if (!quiet && !save.seen['w' + def.w]) {
        save.seen['w' + def.w] = 1; persist();
        const lines = ['Saltbush Shallows. Pink lakes, warm sand, and one small hero with a very big job.', 'Lighthouse Reach. The lamp is dark, the sea is loud, and our hero has never been one for turning back.', 'Karri Night. The tall trees keep their own counsel. Follow the ghost fungus, and mind the owl.', 'Storm Front. Every opal is home but one last light. Run, little one. Run.'];
        say('quokka-w' + (def.w + 1), lines[def.w], 7);
      }
    }

    /* ---------- the hero, whichever mate that is ---------- */
    function gainPuff(n, x, y, z) {
      g.puffs += n; g.score += 10 * n;
      if (g.puffs >= 100) { g.puffs -= 100; g.lives++; sfx.extra(); pop(p.x, p.y + 2.6, p.z, 'EXTRA LIFE', C.good); }
      parts.burst(x, y, z, C.gold, 4 + Math.min(6, n), 4, { life: 0.4, size: 0.12, add: true, g: -5 });
    }
    function hit(fx2, fz2, force) {
      if (p.inv > 0 && !force) return false;
      if (g.mode !== 'play') return false;
      if (A.guard && p.spin > 0.06 && !force) {      // spines: nothing gets through a spin
        if (p.guardFx <= 0) { p.guardFx = 0.3; sfx.tick(1300); parts.burst(p.x, p.y + 0.7, p.z, '#fff', 6, 6, { colors: ['#fff', '#e8d6a4'], life: 0.3, size: 0.1, add: true }); }
        return false;
      }
      p.hearts--; g.hits++; p.inv = 1.7; p.hurt = 0.5; p.spin = 0; p.slide = 0; p.pound = 0; p.sad = 1.2;
      const dx = p.x - fx2, dz = p.z - fz2, d = Math.hypot(dx, dz) || 1;
      p.vx = dx / d * 6.5; p.vz = dz / d * 6.5; p.vy = 8.5; p.ground = null; p.jumps = 1;
      sfx.hurt(); fx.shake(0.4); fx.flash(C.bad, 0.16); rumble(0.9, 0.6, 260);
      parts.burst(p.x, p.y + 0.8, p.z, '#fff', 10, 6, { colors: ['#fff', C.heart, C.gold], life: 0.5, size: 0.14 });
      if (p.hearts <= 0) lose(false);
      return true;
    }
    function lose(fell) {
      if (g.mode !== 'play') return;
      if (fell && g.inBonus) { leaveBonus(true); return; }
      if (fell) {
        if (A.swim && !g.swam) { g.swam = true; if (!demo) pop(p.x, WATER + 2.4, p.z, 'FREE SPLASH', '#8fd0ff'); }      // a platypus shrugs off the first dunking
        else { p.hearts--; g.hits++; }
        sfx.splash(); fx.shake(0.25); rumble(0.6, 0.4, 200);
      }
      const life = p.hearts <= 0;
      if (life) { g.lives--; g.deaths++; }
      g.lostLife = life; setMode('dead');
      if (!fell) { p.vy = 10; p.sad = 3; }
    }
    function respawn() {
      const L = g.L;
      resetHero(g.cp.x, g.cp.y, g.cp.z); p.inv = 1.8; p.last = null;
      if (g.lostLife) p.hearts = A.hearts;
      for (const o of L.blocks) if (o.kind === 'faller') { o.gone = 0; o.touch = 0; o.y = o.by; }
      if (L.chase) { L.chase.z = Math.min(L.chase.z, g.cp.z - 17); if (g.cp.z - L.chase.z > 20) L.chase.z = g.cp.z - 17; L.chase.grace = 1.2; }
      if (L.arena) { g.zones.length = 0; if (g.boss && g.boss.st !== 'dead') { g.boss.st = 'seq'; g.boss.step = 0; g.boss.t = 0; g.boss.sub = 0; g.boss.x = g.boss.hx; g.boss.z = g.boss.hz; g.boss.y = g.boss.hy; } }
      g.seeds.length = 0;
      setMode('play'); camSnap(); bot.lastRi = -1; bot.progT = 0;
    }
    function underArch(m) {
      for (const h of g.L.haz) { if (h.kind !== 'arch') continue; const ddx = p.x - h.x, ddz = p.z - h.z, al = ddx * h.ax + ddz * h.az, la = -ddx * h.az + ddz * h.ax; if (Math.abs(la) < h.half + 0.3 && Math.abs(al) < 0.55 + PR + (m || 0) && p.y < h.y + 2.6 && p.y > h.y - 1) return h; }
      return null;
    }
    function poundLand() {
      const L = g.L; p.pound = 0; p.stun = 0.22; p.sqv = -9; p.inv = Math.max(p.inv, 0.25);
      const pk = A.pound;
      sfx.bump(); fx.shake(0.45 * pk); rumble(1, 0.8, 220);
      if (pk > 1) { parts.burst(p.x, p.y + 0.1, p.z, g.th.rock, 12, 10, { up: 0.2, life: 0.4, size: 0.2, grow: 0.7, g: -2 }); parts.burst(p.x, p.y + 0.1, p.z, g.th.rock, 14, 16, { up: 0.1, life: 0.42, size: 0.15, grow: 0.5, g: -2 }); }      // a heavy, low body throws its grit wide and stays in view
      else parts.burst(p.x, p.y + 0.1, p.z, g.th.rock, 18, 7, { up: 0.25, life: 0.6, size: 0.3, grow: 1.2, g: -2 });
      g.ringFx = { x: p.x, y: p.y + 0.08, z: p.z, t: 0, k: pk };
      for (const e of L.foes) if (!e.dead && e.kind !== 'whirl' && Math.hypot(e.x - p.x, e.z - p.z) < 3 * pk && Math.abs(e.y - p.y) < 1.6) killFoe(e);
      for (const pd of L.pods) if (!pd.broken && Math.hypot(pd.x - p.x, pd.z - p.z) < 2.3 * pk && Math.abs(pd.y - p.y) < 1.8) breakPod(pd);
      if (g.boss && g.boss.st === 'vuln' && Math.hypot(g.boss.x - p.x, g.boss.z - p.z) < g.boss.r + 1.6 * pk) bossHurt();
    }
    function heroUpdate(dt, ctl) {
      const L = g.L, mv = g.moves;
      p.inv = Math.max(0, p.inv - dt); p.hurt = Math.max(0, p.hurt - dt); p.spinCool -= dt; p.spin = Math.max(0, p.spin - dt); p.stun = Math.max(0, p.stun - dt); p.sad = Math.max(0, p.sad - dt); p.guardFx = Math.max(0, p.guardFx - dt);
      if (p.bur > 0) { p.bur -= dt; p.vx = p.vz = 0; if (p.bur <= 0 && p.burTo) { const fn = p.burTo; p.burTo = null; fn(); } return; }
      let ix = ctl.mx, iz = ctl.my; const il = Math.hypot(ix, iz);
      if (il > 1) { ix /= il; iz /= il; } else if (il < 0.14) { ix = iz = 0; }
      if (p.hurt > 0.2 || p.stun > 0 || p.pound) ix = iz = 0;
      const onG = !!p.ground;
      let sp = Math.hypot(p.vx, p.vz);
      if (p.slide > 0) {
        p.slide -= dt;
        if (A.slideT > MATE.slideT && !ctl.pad.b && A.slideT - p.slide >= MATE.slideT) p.slide = 0;      // a longer slide than most lasts only while the button is held
        const k = Math.exp(-A.slideK * dt); p.vx = p.vx * k + ix * 9 * dt; p.vz = p.vz * k + iz * 9 * dt;
        if (onG && chance(dt * 28)) parts.add({ x: p.x, y: p.y + 0.1, z: p.z, vy: 0.6, color: g.th.rock, life: 0.45, size: 0.14, grow: 0.6, alpha: 0.38 });
        if (p.slide <= 0) p.slide = 0;
      } else if (ctl.hit.b && onG && !p.pound && p.stun <= 0 && p.hurt <= 0 && (sp > 2.5 || il > 0.3)) {
        const fxd = il > 0.3 ? ix / Math.min(1, il) : Math.cos(p.face), fzd = il > 0.3 ? iz / Math.min(1, il) : Math.sin(p.face), fl = Math.hypot(fxd, fzd) || 1;
        p.vx = fxd / fl * A.slideV; p.vz = fzd / fl * A.slideV; p.slide = A.slideT; p.spin = 0;
        sfx.dash(); rumble(0.2, 0.4, 120);
      }
      p.crouch = onG && p.slide <= 0 && !!ctl.pad.b && !p.pound;
      let low = p.slide > 0 || p.crouch;
      if (!low && p.low && underArch(0.1)) { low = true; p.crouch = true; }
      p.low = low;
      if (p.slide <= 0) {
        if (!onG && p.leap) { if (il > 0.3) { p.vx += clamp(ix * 15 - p.vx, -16 * dt, 16 * dt); p.vz += clamp(iz * 15 - p.vz, -16 * dt, 16 * dt); } }
        else { const ms = p.crouch ? runV * 0.42 : runV, acc = onG ? 78 : 38; p.vx += clamp(ix * ms - p.vx, -acc * dt, acc * dt); p.vz += clamp(iz * ms - p.vz, -acc * dt, acc * dt); }
      }
      sp = Math.hypot(p.vx, p.vz);
      if (sp > 0.8 && p.spin <= 0) { const d = wrapA(Math.atan2(p.vz, p.vx) - p.face); p.face += d * (1 - Math.exp(-14 * dt)); p.bank = damp(p.bank, clamp(d * 1.5, -0.5, 0.5), 8, dt); } else p.bank = damp(p.bank, 0, 8, dt);
      if (onG) p.run += sp * dt * 1.3;
      // jumping: a buffered press, a moment of grace off an edge, a shorter hop if let go early
      p.buffer = ctl.hit.a ? 0.13 : p.buffer - dt;
      p.coyote = onG ? 0.11 : p.coyote - dt;
      let sprang = false;
      if (p.buffer > 0 && !p.pound && p.stun <= 0 && p.hurt <= 0.2) {
        if (p.coyote > 0) {
          const liftV = p.ground ? Math.max(0, p.ground.my / dt) : 0;
          if (p.slide > 0 && (mv & LEAP)) { p.vy = 12 + liftV; const k = sp > 0.1 ? 15 / sp : 0; p.vx *= k; p.vz *= k; p.leap = true; sfx.spring(); parts.burst(p.x, p.y + 0.2, p.z, '#fff', 10, 5, { up: 0.2, life: 0.4, size: 0.16, add: true, g: 0 }); }
          else p.vy = jumpV + liftV;
          sprang = true; p.slide = 0; p.jumps = 1; p.buffer = 0; p.coyote = 0; p.ground = null; p.sqv = 4.5; p.bounced = false;
          sfx.jump(); parts.burst(p.x, p.y + 0.05, p.z, g.th.rock, 4, 2.6, { up: 0.3, life: 0.35, size: 0.12, grow: 0.45, g: -1, alpha: 0.4 });
        } else if (p.jumps < 2 && (mv & DJ)) {
          p.vy = jump2V; p.jumps = 2; p.buffer = 0; p.flip = 0.0001; p.bounced = false; p.sqv = 3;
          sfx.jump(); sfx.tick(1500); parts.burst(p.x, p.y + 0.2, p.z, C.opal, 10, 4, { up: 0.1, life: 0.4, size: 0.13, add: true, g: 0 });
        }
      }
      if (!ctl.pad.a && p.vy > 5 && !p.ground && !p.bounced) p.vy -= 52 * dt;
      // a glider's membrane: a press of jump in the air, held, spreads it (after the skip-hop, if there is one to use)
      if (A.glide) { if (ctl.hit.a && !sprang && !onG) p.glArm = true; if (!ctl.pad.a) p.glArm = false; }
      // tail-whip
      if (ctl.hit.x && p.spinCool <= 0 && p.slide <= 0 && !p.pound && p.stun <= 0 && p.hurt <= 0) {
        p.spin = A.whipT; p.spinCool = A.whipT + 0.2;
        if (!onG && !p.hovered) { p.hover = 0.24; p.hovered = true; }
        sfx.slash(); rumble(0.2, 0.5, 110);
      }
      // thump
      if (ctl.hit.y && !onG && (mv & POUND) && !p.pound && p.coyote <= 0) { p.pound = 1; p.poundT = 0.17; p.vx = p.vz = 0; p.spin = 0; p.slide = 0; p.hover = 0; sfx.tick(520); }
      if (p.pound === 1) { p.poundT -= dt; p.vy = 2.5 * Math.max(0, p.poundT / 0.17); if (p.poundT <= 0) { p.pound = 2; p.vy = -34; } }
      else p.vy -= GRAV * dt;
      if (p.hover > 0) { p.hover -= dt; if (p.vy < -4) p.vy = damp(p.vy, -4, 14, dt); }
      const wasGl = p.gliding;
      p.gliding = A.glide > 0 && p.glArm && !!ctl.pad.a && !onG && p.vy < 0 && p.glT > 0 && !p.pound && p.hurt <= 0;
      if (p.gliding) {      // falls slowly and no faster than a run, however it took off
        p.glT -= dt; p.leap = false; if (p.vy < -2.8) p.vy = Math.min(-2.8, p.vy + (GRAV + 60) * dt);
        if (!wasGl) { sfx.tick(760); parts.burst(p.x, p.y + 0.6, p.z, '#fff', 6, 3, { life: 0.35, size: 0.1, add: true, g: 0 }); }
        if (chance(dt * 16)) parts.add({ x: p.x + rand(-0.7, 0.7), y: p.y + 0.5, z: p.z + rand(-0.7, 0.7), vy: 0.4, color: '#ffffff', life: 0.4, size: 0.07, alpha: 0.5, add: true });
      }
      p.gl = damp(p.gl, p.gliding ? 1 : 0, 14, dt);
      if (p.vy < -42) p.vy = -42;
      if (p.flip > 0) { p.flip += dt / 0.46; if (p.flip >= 1) p.flip = 0; }
      const prevY = p.y;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.ground && !p.ground.gone) { p.x += p.ground.mx; p.z += p.ground.mz; }
      // ground: land is solid all the way down, everything else can be jumped up through
      const tall = p.low ? LOW : TALL;
      let ground = null, gy = -1e9;
      for (const o of L.blocks) {
        if (o.gone) continue;
        const hx = o.w / 2, hz = o.d / 2, ax = Math.abs(p.x - o.x), az = Math.abs(p.z - o.z);
        if (ax > hx + 1 || az > hz + 1) continue;
        if (o.kind === 'ground' && o.skin !== 'deck' && ax < hx + PR && az < hz + PR && p.y < o.y - 0.6) {
          const penX = hx + PR - ax, penZ = hz + PR - az;
          if (penX < penZ) { p.x += Math.sign(p.x - o.x || 1) * penX; p.vx = 0; } else { p.z += Math.sign(p.z - o.z || 1) * penZ; p.vz = 0; }
          continue;
        }
        if (ax < hx + 0.22 && az < hz + 0.22 && o.y > gy && ((p.vy <= o.my / dt + 0.01 && prevY >= o.y - o.my - 0.6 && p.y <= o.y + 0.02) || (p.ground === o && p.vy <= 0.01 && Math.abs(p.y - o.y) < 0.6))) { gy = o.y; ground = o; }
      }
      if (ground) {
        const was = p.ground, vImp = p.vy;
        p.y = gy; p.vy = 0; p.jumps = 0; p.hovered = false; p.hover = 0; p.leap = false; p.flip = 0; p.bounced = false; p.glT = A.glide; p.glArm = false;
        if (!was) {
          if (vImp < -8) { sfx.land(); p.sqv = clamp(vImp * 0.32, -9, -2.5); parts.burst(p.x, gy + 0.05, p.z, g.th.rock, 6, 3.4, { up: 0.2, life: 0.4, size: 0.13, grow: 0.5, g: -1, alpha: 0.42 }); rumble(0.25, 0.2, 70); }
          if (p.pound === 2) poundLand();
        }
        if (ground.kind === 'bounce') {
          p.vy = ctl.pad.a ? 21 : 17.5; ground.touch = 1; p.last = ground; ground = null; p.jumps = 1; p.bounced = true; p.sqv = 7; p.pound = 0;
          sfx.spring(); rumble(0.4, 0.5, 120); parts.burst(p.x, gy, p.z, '#fff3da', 8, 4, { up: 0.3, life: 0.4, size: 0.14, add: true });
        } else if (ground.kind === 'faller' && !ground.touch) { ground.touch = 0.001; sfx.tick(260); rumble(0.2, 0.4, 120); }
      }
      p.ground = ground; if (ground) p.last = ground;
      p.air = ground ? 0 : p.air + dt;
      // trunks, arches
      for (const c of L.cols) { if (p.y > c.y1 || p.y + tall < c.y0) continue; const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d < c.r + PR && d > 0.001) { const k = (c.r + PR - d) / d; p.x += dx * k; p.z += dz * k; } }
      const ar = underArch(0);
      if (ar && p.y + tall > ar.y + 0.8) { const al = (p.x - ar.x) * ar.ax + (p.z - ar.z) * ar.az, push = (al >= 0 ? 1 : -1) * (0.55 + PR) - al; p.x += ar.ax * push; p.z += ar.az * push; if (ar.ax) p.vx = 0; else p.vz = 0; if (p.slide > 0) p.slide = 0; }
      if (L.arena && g.boss && g.boss.st !== 'dead') { /* stay near the fight */ }
      // springy body
      p.sqv += (-260 * p.squash - 15 * p.sqv) * dt; p.squash = clamp(p.squash + p.sqv * dt, -0.45, 0.4);
      if (p.y < WATER - 0.1) { parts.burst(p.x, WATER + 0.1, p.z, g.th.foam, 22, 7, { up: 0.9, life: 0.7, size: 0.22, grow: 0.8, g: -12 }); lose(true); }
    }

    /* ---------- the world: moving ground, creatures, hazards ---------- */
    const FOE = { scut: { r: 0.62, h: 0.75 }, thorn: { r: 0.78, h: 0.72 }, pot: { r: 0.85, h: 0.95 }, bird: { r: 0.62, h: 0.7 }, whirl: { r: 0.95, h: 3.2 }, spit: { r: 0.6, h: 1.25 } };
    function worldTick(dt) {
      const L = g.L;
      for (const o of L.blocks) {
        if (o.kind === 'ground') continue;
        const px = o.x, py = o.y, pz = o.z;
        if (o.kind === 'faller') {
          if (o.gone) { o.gone -= dt; if (o.gone <= 0) { o.gone = 0; o.touch = 0; o.y = o.by; } else o.y -= dt * 20; }
          else if (o.touch) { o.touch += dt; if (o.touch > 0.55) { o.gone = 3.2; parts.burst(o.x, o.y, o.z, g.th.rock, 8, 4, { life: 0.5, size: 0.22, grow: 0.5 }); if (Math.abs(o.z - p.z) + Math.abs(o.x - p.x) < 30) sfx.land(); } }
        } else if (o.kind === 'bounce') o.touch = Math.max(0, o.touch - dt * 3);
        else { const s = Math.sin(g.t * o.sp + o.ph); o.x = o.bx + o.ax * s; o.y = o.by + o.ay * s; o.z = o.bz + o.az * s; }
        o.mx = o.x - px; o.my = o.y - py; o.mz = o.z - pz;
      }
      for (const pd of L.pods) { if (pd.y > pd.by) pd.y = Math.max(pd.by, pd.y - 9 * dt); if (pd.wob > 0) pd.wob -= dt * 2.5; }
      for (const e of L.foes) {
        if (e.dead) continue;
        if (Math.abs(e.bx - p.x) + Math.abs(e.bz - p.z) > 70) continue;
        e.t += dt; e.stun = Math.max(0, e.stun - dt);
        const a = g.t * e.sp + e.ph, s = Math.sin(a), cs = Math.cos(a);
        e.x = e.bx + e.ax * s; e.z = e.bz + e.az * s;
        if (e.ax || e.az) e.face = Math.atan2(e.az * cs, e.ax * cs); else e.face = Math.atan2(p.z - e.z, p.x - e.x);
        if (e.kind === 'bird') e.fy = e.by + 1.75 + Math.sin(g.t * 1.3 + e.ph) * 1.05;
        else if (e.kind === 'spit') {
          e.face = Math.atan2(p.z - e.z, p.x - e.x); e.cool -= dt;
          const d = Math.hypot(p.x - e.x, p.z - e.z);
          if (e.puff > 0) { e.puff -= dt; if (e.puff <= 0) fireSeed(e); }
          else if (e.cool <= 0 && d < 15 && d > 2.5 && Math.abs(p.y - e.y) < 5 && g.mode === 'play') { e.cool = 3; e.puff = 0.55; }
        } else if (e.kind === 'whirl' && chance(dt * 12)) parts.add({ x: e.x + rand(-0.6, 0.6), y: e.y + rand(0.2, 2.6), z: e.z + rand(-0.6, 0.6), vx: rand(-2, 2), vy: rand(0.5, 2), vz: rand(-2, 2), color: g.th === THEMES.karri ? '#7df0c4' : g.th.rock, life: 0.7, size: 0.2, grow: 0.7, alpha: 0.5, add: g.th === THEMES.karri });
      }
      for (let i = g.seeds.length - 1; i >= 0; i--) {
        const s = g.seeds[i]; s.t += dt; s.vy -= 22 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        const d = Math.hypot(s.x - p.x, s.y - (p.y + 0.7), s.z - p.z);
        if (d < 0.8 && g.mode === 'play') {
          if (p.spin > 0.05) { parts.burst(s.x, s.y, s.z, '#f3d9a2', 8, 5, { life: 0.4, size: 0.12, add: true }); addScore(20, s.x, s.y, s.z, C.gold); sfx.hit(); } else hit(s.x - s.vx, s.z - s.vz);
          g.seeds.splice(i, 1); continue;
        }
        if (s.y < s.ty || s.t > 2.5) { parts.burst(s.x, s.ty + 0.1, s.z, '#5a2a3a', 6, 3, { life: 0.4, size: 0.18, grow: 0.6 }); g.seeds.splice(i, 1); }
      }
      for (const h of L.haz) {
        if (h.kind === 'geyser') {
          const f = (g.t + h.ph) % h.per; h.on = f < 1.15; h.warn = f > h.per - 0.8;
          const near = Math.abs(h.x - p.x) + Math.abs(h.z - p.z) < 40;
          if (h.on && near && chance(dt * 36)) parts.add({ x: h.x + rand(-0.3, 0.3), y: h.y + rand(0.5, 3.6), z: h.z + rand(-0.3, 0.3), vx: rand(-1.6, 1.6), vy: rand(2, 6), vz: rand(-1.6, 1.6), color: g.th.foam, life: 0.6, size: 0.24, grow: 1, g: -9, alpha: 0.7 });
          else if (h.warn && near && chance(dt * 14)) parts.add({ x: h.x + rand(-0.4, 0.4), y: h.y + 0.3, z: h.z + rand(-0.4, 0.4), vy: rand(1, 2.4), color: g.th.foam, life: 0.4, size: 0.12, grow: 0.5, alpha: 0.7 });
        } else if (h.kind === 'bolt') {
          const f = (g.t + h.ph) % h.per, was = h.on; h.warn = f > h.per - 1.15; h.on = f < 0.22; h.f = f;
          if (h.on && !was && Math.abs(h.x - p.x) + Math.abs(h.z - p.z) < 46) { g.flash = 1; sfx.boom(); fx.shake(0.22); parts.burst(h.x, h.y + 0.2, h.z, '#dfe9ff', 14, 8, { life: 0.4, size: 0.16, add: true }); }
        } else if (h.kind === 'roller') { const s = Math.sin(g.t * h.sp + h.ph); h.x = h.bx + h.ax * s; h.z = h.bz + h.az * s; h.rot = s * Math.hypot(h.ax, h.az) / 0.72; }
        else if (h.kind === 'gust') { const f = (g.t + h.ph) % h.per; h.on = f < h.per * 0.45; h.warn = f > h.per - 0.7; }
      }
      const ch = L.chase;
      if (ch && !g.inBonus && g.mode === 'play') {
        if (!ch.on && (p.z > L.start.z + 4 || g.time > 2.5)) ch.on = true;
        if (ch.on && !ch.done) {
          ch.t += dt; ch.grace = Math.max(0, (ch.grace || 0) - dt);
          const gap = p.z - ch.z, cs = ch.speed * A.chase, v = ch.grace > 0 ? 3 : gap > 19 ? 11.5 * A.chase : gap < 7 ? cs - 0.9 : cs;      // what chases a slow mate is a little slower too
          ch.z += v * dt;
          if (L.goal && p.z > L.goal.z - 9) ch.done = true;
          if (gap < 1.4 && !ch.done) { p.hearts = 0; g.hits++; sfx.hurt(); fx.shake(0.5); fx.flash(C.bad, 0.2); rumble(1, 0.8, 300); lose(false); }
        }
      }
      if (g.th === THEMES.storm) { g.flashT -= dt; if (g.flashT <= 0) { g.flashT = rand(2.5, 7); g.flash = Math.max(g.flash, 0.7); } }
      g.flash = Math.max(0, g.flash - dt * 2.6);
      if (g.ringFx) { g.ringFx.t += dt; if (g.ringFx.t > 0.5) g.ringFx = null; }
    }
    function fireSeed(e) {
      const T = 1.0, y0 = e.y + 1.15, tx = p.x + p.vx * 0.45, tz = p.z + p.vz * 0.45, ty = p.ground ? p.y : (p.last ? p.last.y : p.y);
      g.seeds.push({ x: e.x, y: y0, z: e.z, vx: (tx - e.x) / T, vz: (tz - e.z) / T, vy: (ty - y0 + 11 * T * T) / T, t: 0, tx, tz, ty });
      sfx.shootSoft(); parts.burst(e.x, y0, e.z, '#f3d9a2', 5, 3, { life: 0.3, size: 0.12 });
    }
    function killFoe(e) {
      e.dead = true; g.smashed++;
      const K = FOE[e.kind], y = (e.kind === 'bird' ? e.fy : e.y) + 0.4;
      parts.burst(e.x, y, e.z, '#fff', 14, 7, { colors: ['#fff', C.gold, g.th.accent], life: 0.5, size: 0.16, add: true });
      parts.burst(e.x, y, e.z, g.th.rock, 6, 3, { life: 0.5, size: 0.3, grow: 1.1, g: -2, alpha: 0.6 });
      addScore(100, e.x, y + K.h, e.z, C.gold); sfx.stomp(); sfx.hit(); fx.shake(0.16); fx.hitstop(0.03); rumble(0.5, 0.5, 130);
    }
    function breakPod(pd) {
      const L = g.L; pd.broken = true; g.pods++; g.smashed++;
      const cols = pd.kind === 'stone' ? ['#8e8b88', '#6c6a68', C.gold] : ['#9b6c41', '#dcb27c', '#7f9a58'];
      parts.burst(pd.x, pd.y + 0.6, pd.z, cols[0], 14, 7, { colors: cols, life: 0.6, size: 0.2 });
      gainPuff(pd.n, pd.x, pd.y + 0.8, pd.z); addScore(50, pd.x, pd.y + 1.6, pd.z, C.gold);
      sfx.stomp(); if (pd.kind === 'stone') sfx.boom(); rumble(0.4, 0.4, 110); fx.shake(0.1);
      if (pd.opal >= 0 && L.opals[pd.opal] && !L.opals[pd.opal].got) { const o = L.opals[pd.opal]; o.hidden = false; o.x = pd.x; o.z = pd.z; o.y = pd.y + 1.3; }
      for (const q of L.pods) if (!q.broken && q !== pd && Math.abs(q.x - pd.x) < 0.1 && Math.abs(q.z - pd.z) < 0.1 && q.by > pd.by) q.by -= 1.12;
    }
    function bounceOff(ctl, v) { p.glArm = false; p.vy = ctl.pad.a ? v + 3.5 : v; p.jumps = 1; p.ground = null; p.bounced = true; p.hovered = false; p.sqv = 5; p.pound = 0; }
    function interact(dt, ctl) {
      const L = g.L, tall = p.low ? LOW : TALL, cy = p.y + 0.7, spinning = p.spin > 0.06, sliding = p.slide > 0, onG = !!p.ground;
      for (const k of L.puffs) {
        if (k.got) continue;
        const dx = k.x - p.x, dz = k.z - p.z; if (dx > 3 || dx < -3 || dz > 3 || dz < -3) continue;
        if (Math.hypot(dx, k.y - cy, dz) < 1.25) { k.got = true; gainPuff(1, k.x, k.y, k.z); sfx.coin(g.puffs % 8); }
      }
      for (const o of L.opals) {
        if (!o || o.got || o.hidden) continue;
        if (Math.hypot(o.x - p.x, o.y - cy, o.z - p.z) < 1.4) {
          o.got = true; g.got[o.idx] = true; addScore(500, o.x, o.y + 0.8, o.z, C.opal); sfx.power(); rumble(0.4, 0.7, 220); fx.flash(C.opal, 0.12);
          parts.burst(o.x, o.y, o.z, C.opal, 26, 8, { colors: [C.opal, '#fff', '#f3a6d0', '#9ab8ff'], life: 0.8, size: 0.16, add: true, g: -4 });
        }
      }
      for (const h of L.heals) {
        if (h.got || Math.hypot(h.x - p.x, h.y - cy, h.z - p.z) > 1.25) continue;
        h.got = true; if (p.hearts < A.hearts) p.hearts++; else addScore(100, h.x, h.y, h.z, C.heart);
        sfx.pickup(); parts.burst(h.x, h.y, h.z, C.heart, 12, 5, { life: 0.5, size: 0.14, add: true, g: -3 });
      }
      for (const c of L.cps) {
        if (c.got || !onG || Math.hypot(c.x - p.x, c.z - p.z) > 2.6 || Math.abs(c.y - p.y) > 1) continue;
        c.got = true; c.t = 0; g.cp.x = c.x; g.cp.y = c.y; g.cp.z = c.z; g.cp.wp = c.wp;
        if (p.hearts < A.hearts) p.hearts++;
        addScore(200, c.x, c.y + 3, c.z, C.good); sfx.power(); rumble(0.3, 0.5, 160);
        parts.burst(c.x, c.y + 2.6, c.z, C.good, 16, 6, { colors: [C.good, '#fff', C.gold], life: 0.7, size: 0.14, add: true, g: -3 });
      }
      for (const bw of L.burrows) {
        const d = Math.hypot(bw.x - p.x, bw.z - p.z);
        if (bw.off) { if (d > 2) bw.off = false; continue; }
        if (!onG || d > 0.85 || Math.abs(bw.y - p.y) > 0.5 || p.bur > 0 || g.fadeDir || !L.bonus || demo) continue;
        p.bur = 0.45; p.x = bw.x; p.z = bw.z; sfx.dash();
        p.burTo = () => { p.bur = 99; fadeTo(() => { if (bw.to === 'bonus') enterBonus(bw); else leaveBonus(false); }); };
      }
      // pods
      for (const pd of L.pods) {
        if (pd.broken) continue;
        const dx = p.x - pd.x, dz = p.z - pd.z; if (dx > 4 || dx < -4 || dz > 4 || dz < -4) continue;
        const d = Math.hypot(dx, dz), rel = p.y - pd.y, soft = pd.kind !== 'stone';
        const stomp = d < 1.0 && p.vy < -1 && rel > 0.55 && rel < 1.7;
        if (p.pound === 2 && d < 1.3 && rel > 0.2 && rel < 2) { breakPod(pd); continue; }
        if (soft && ((spinning && d < 1.9 + A.whip && rel > -1.9 && rel < 1.7) || (sliding && d < 1.2 && Math.abs(rel) < 0.9) || stomp || (pd.kind === 'float' && p.vy > 0 && d < 0.9 && rel < -0.5 && rel > -1.5))) {
          const below = rel < -0.5 && p.vy > 0 && !spinning;
          breakPod(pd); if (stomp) bounceOff(ctl, 10.5); else if (below) p.vy = -2;
        } else if (!soft && (stomp || (spinning && d < 1.9 + A.whip && Math.abs(rel) < 1.7))) {
          if (pd.wob <= 0) { pd.wob = 1; sfx.tick(190); sfx.land(); parts.burst(pd.x, pd.y + 0.8, pd.z, '#fff', 5, 4, { life: 0.3, size: 0.1, add: true }); if (!(g.moves & POUND) && !demo) pop(pd.x, pd.y + 2, pd.z, 'TOO TOUGH', C.dim); }
          if (stomp) bounceOff(ctl, 8.5);
        } else if (d < 0.56 + PR && rel < 0.95 && rel > -1.2 && d > 0.01) { const push = 0.56 + PR - d; p.x += dx / d * push; p.z += dz / d * push; }
      }
      // creatures
      for (const e of L.foes) {
        if (e.dead) continue;
        const dx = p.x - e.x, dz = p.z - e.z; if (dx > 5 || dx < -5 || dz > 5 || dz < -5) continue;
        const K = FOE[e.kind], ey = e.kind === 'bird' ? e.fy - 0.3 : e.y, d = Math.hypot(dx, dz);
        const touching = d < K.r + PR * 0.85 && p.y < ey + K.h && p.y + tall > ey;
        const stomp = touching && p.vy < -1 && p.y > ey + K.h * 0.45;
        const whip = spinning && d < K.r + 1.35 + A.whip && p.y < ey + K.h + 0.9 && p.y + tall > ey - 0.6;
        const thump = p.pound === 2 && touching;
        if (e.kind === 'whirl') { if (touching) hit(e.x, e.z); continue; }
        if (e.kind === 'thorn') { if (whip || thump) killFoe(e); else if (touching) hit(e.x, e.z); continue; }
        if (e.kind === 'pot') {
          if (stomp || thump) { killFoe(e); if (stomp) bounceOff(ctl, 10.5); }
          else if ((whip || (sliding && touching)) && e.stun <= 0) { e.stun = 0.7; p.vx = dx / (d || 1) * 7; p.vz = dz / (d || 1) * 7; p.slide = 0; sfx.tick(230); sfx.hit(); parts.burst((p.x + e.x) / 2, ey + 0.6, (p.z + e.z) / 2, '#fff', 6, 5, { life: 0.3, size: 0.1, add: true }); rumble(0.3, 0.6, 90); }
          else if (touching && !spinning && !sliding && e.stun <= 0.3) hit(e.x, e.z);
          continue;
        }
        if (whip || stomp || thump || (sliding && touching && e.kind !== 'bird')) { killFoe(e); if (stomp) bounceOff(ctl, 10.5); }
        else if (touching) hit(e.x, e.z);
      }
      // hazards
      for (const h of L.haz) {
        const dx = p.x - h.x, dz = p.z - h.z;
        if (h.kind === 'gust') {
          if (h.on && Math.abs(p.x - h.blk.x) < h.hw && Math.abs(p.z - h.blk.z) < h.hd && Math.abs(p.y - h.y) < 7) { const k = (onG ? 3.3 : 4.6) * dt; p.x += h.fx * k; p.z += h.fz * k; }
          continue;
        }
        if (dx > 6 || dx < -6 || dz > 6 || dz < -6) continue;
        const d = Math.hypot(dx, dz);
        if (h.kind === 'thorn') { if (d < 1.22 && p.y < h.y + 0.8 && p.y > h.y - 0.6) hit(h.x, h.z); }
        else if (h.kind === 'geyser') { if (h.on && d < 1.05 && p.y < h.y + 4.4 && p.y > h.y - 0.6) hit(h.x, h.z); }
        else if (h.kind === 'bolt') { if (h.on && d < 1.9 && p.y < h.y + 7 && p.y > h.y - 0.6) hit(h.x, h.z); }
        else if (h.kind === 'roller') {
          const al = Math.hypot(h.ax, h.az) || 1, mx2 = h.ax / al, mz2 = h.az / al, dm = dx * mx2 + dz * mz2, dp = -dx * mz2 + dz * mx2;
          if (Math.abs(dm) < 1.12 && Math.abs(dp) < 1.7 && p.y < h.y + 1.3 && p.y > h.y - 0.6) hit(h.x, h.z);
        }
      }
      if (L.goal && onG && Math.hypot(L.goal.x - p.x, L.goal.z - p.z) < 2.4 && Math.abs(L.goal.y - p.y) < 0.6 && !g.inBonus) clearStage();
    }
    function enterBonus(bw) {
      const L = g.L; g.ret = bw; g.inBonus = true; bw.off = true;
      resetHero(L.bonus.x, L.bonus.y, L.bonus.z, -Math.PI / 2); p.last = null; p.inv = 0.6; camSnap();
      if (!demo) pop(p.x, p.y + 2.6, p.z, 'BONUS BURROW', C.gold);
    }
    function leaveBonus(fell) {
      const L = g.L, bw = g.ret; g.inBonus = false; if (!bw) return;
      bw.off = true; resetHero(bw.x, bw.y, bw.z); p.last = null; p.inv = 1; camSnap();
      for (const o of L.blocks) if (o.kind === 'faller') { o.gone = 0; o.touch = 0; o.y = o.by; }
      if (L.chase) { L.chase.z = Math.min(L.chase.z, p.z - 17); L.chase.grace = 1.5; }
      if (fell) sfx.splash();
    }

    /* ---------- guardians: each works through a set of telegraphed moves, then tires ---------- */
    const BOSS = {
      crab: { name: 'Clatterclaw', r: 2.3, h: 2.0, col: '#d2705c', seq: [
        [['bar', 'x', 1, 0, 0.85, 9], ['leap', 2.7]],
        [['bar', 'x', 1, 0, 0.85, 10.5], ['bar', 'x', -1, 0, 0.85, 10.5], ['leap', 2.3]],
        [['spawn', 2], ['bar', 'x', 1, 0, 0.85, 12], ['bar', 'z', 1, 0, 0.85, 12], ['leap', 2.0]]] },
      gull: { name: 'Captain Squall', r: 2.0, h: 2.4, col: '#e9e4da', seq: [
        [['bar', 'z', 1, 0.8, 3.4, 10], ['bombs', 3], ['land', 2.8]],
        [['bar', 'z', 1, 0.8, 3.4, 11.5], ['bar', 'x', -1, 0, 0.85, 10.5], ['bombs', 5], ['land', 2.4]],
        [['bar', 'x', 1, 0, 0.85, 12], ['bar', 'z', 1, 0.8, 3.4, 12.5], ['bombs', 6], ['leap', 2.1]]] },
      owl: { name: 'Mother Mopoke', r: 2.4, h: 3.6, col: '#4a4050', seq: [
        [['bar', 'x', 1, 0, 0.85, 9.5], ['bar', 'z', 1, 0.8, 3.4, 9.5], ['leap', 2.7]],
        [['bar', 'x', -1, 0.8, 3.4, 11], ['bar', 'z', 1, 0, 0.85, 11], ['bombs', 4], ['leap', 2.3]],
        [['bar', 'x', 1, 0, 0.85, 12.5], ['bar', 'z', -1, 0.8, 3.4, 12.5], ['bar', 'x', -1, 0, 0.85, 12.5], ['bombs', 5], ['leap', 2.0]]] }
    };
    function bossInit(kind) {
      const A = g.L.arena, K = BOSS[kind], air = kind === 'crab' ? 0 : kind === 'gull' ? 5.5 : 4.5;
      g.boss = { kind, K, x: A.x, y: A.y + air, z: A.z - 9, hx: A.x, hy: A.y + air, hz: A.z - 9, hp: 6, st: 'intro', t: 0, step: 0, sub: 0, phase: 0, flash: 0, face: Math.PI / 2, r: K.r, tele: null, warn: null, vulnT: 0, n: 0, sx: 0, sz: 0, sy: 0, wing: 0 };
      g.zones.length = 0;
    }
    function bossHurt() {
      const b = g.boss; if (!b || b.st !== 'vuln') return;
      b.hp--; b.flash = 1; b.st = b.hp <= 0 ? 'dead' : 'hurt'; b.t = 0; b.tele = null; b.warn = null;
      addScore(500, b.x, b.y + b.K.h + 1, b.z, C.gold); sfx.boom(); fx.shake(0.5); fx.hitstop(0.07); fx.flash('#fff', 0.2); rumble(0.9, 0.9, 260);
      parts.burst(b.x, b.y + 1.2, b.z, '#fff', 26, 10, { colors: ['#fff', C.gold, b.K.col], life: 0.7, size: 0.2, add: true });
      const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) || 1; p.vx = dx / d * 8; p.vz = dz / d * 8; p.vy = Math.max(p.vy, 11); p.ground = null; p.jumps = 1; p.inv = Math.max(p.inv, 0.8);
      if (b.hp <= 0) { g.zones.length = 0; for (const e of g.L.foes) if (!e.dead) killFoe(e); sfx.bigBoom(); if (!demo) AG.audio.music.stop(); }
    }
    function bossTick(dt) {
      const b = g.boss, A = g.L.arena; if (!b) return;
      b.t += dt; b.flash = Math.max(0, b.flash - dt * 2.4); b.wing += dt * (b.st === 'vuln' ? 3 : 9);
      const tall = p.low ? LOW : TALL, R = A.r, play = g.mode === 'play';
      const go = (x, y, z, k) => { b.x = damp(b.x, x, k, dt); b.y = damp(b.y, y, k, dt); b.z = damp(b.z, z, k, dt); };
      if (b.st === 'intro') { go(b.hx, b.hy, b.hz, 3); if (b.t > 2.2) { b.st = 'seq'; b.t = 0; b.step = 0; b.sub = 0; } }
      else if (b.st === 'seq') {
        const seq = b.K.seq[b.phase], s = seq[b.step % seq.length], kind = s[0];
        if (kind === 'bar') {
          const ax = s[1], dir = s[2];
          if (b.sub === 0) {
            go(ax === 'x' ? A.x - dir * (R + 1.5) : A.x, b.hy + (b.kind === 'crab' ? 0 : -1.5), ax === 'x' ? A.z - 2 : A.z - dir * (R + 1.5), 3.2);
            b.face = ax === 'x' ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
            b.warn = { ax, dir, y0: s[3], y1: s[4], t: b.t };
            if (b.t > 1.15) { g.zones.push({ type: 'bar', ax, dir, pos: -R - 1.5, v: s[5], y0: s[3], y1: s[4] }); b.sub = 1; b.warn = null; sfx.dash(); rumble(0.3, 0.3, 160); }
          } else { let any = false; for (const zn of g.zones) if (zn.type === 'bar') any = true; if (!any) nextStep(); }
        } else if (kind === 'bombs') {
          go(b.hx, b.hy + 1, b.hz + 4, 2.5); b.face = Math.PI / 2;
          if (b.sub < s[1] && b.t > 0.5 + b.sub * 0.42) {
            const first = b.sub === 0, a = rand(TAU), rr2 = first ? 0 : rand(1.5, 4.5);
            const zx = clamp(p.x + Math.cos(a) * rr2, A.x - R + 2, A.x + R - 2), zz = clamp(p.z + Math.sin(a) * rr2, A.z - R + 2, A.z + R - 2);
            g.zones.push({ type: 'circle', x: zx, z: zz, r: 1.9, t: 1.1, t0: 1.1, sx: b.x, sy: b.y, sz: b.z }); b.sub++; sfx.shootSoft();
          }
          if (b.sub >= s[1] && b.t > 0.5 + s[1] * 0.42 + 1.4) nextStep();
        } else if (kind === 'spawn') {
          go(b.hx, b.hy, b.hz, 3);
          if (b.sub === 0) { b.sub = 1; let live = 0; for (const e of g.L.foes) if (!e.dead) live++; for (let i = 0; i < s[1] && live < 3; i++, live++) { const sx = A.x + (i ? 1 : -1) * 9, sz = A.z + 3; g.L.foes.push({ kind: 'scut', x: sx, y: A.y, z: sz, bx: sx, by: A.y, bz: sz, ax: 3.5, az: 0, sp: 1.2, ph: i * 2, dead: false, t: 0, cool: 1, stun: 0, face: 0 }); parts.burst(sx, A.y + 0.4, sz, g.th.rock, 10, 4, { life: 0.5, size: 0.3, grow: 1 }); } sfx.alarm(); }
          if (b.t > 1) nextStep();
        } else if (kind === 'land') {
          go(A.x, A.y, A.z - 3, 3.5); b.face = Math.PI / 2;
          if (b.t > 0.9) { b.st = 'vuln'; b.t = 0; b.vulnT = s[1]; b.y = A.y; sfx.land(); parts.burst(b.x, A.y + 0.2, b.z, g.th.rock, 12, 5, { life: 0.5, size: 0.3, grow: 1 }); }
        } else if (kind === 'leap') {
          if (b.sub === 0) {
            if (!b.tele) b.tele = { x: p.x, z: p.z, r: 2.9, lock: false };
            b.tele.x = clamp(p.x, A.x - R + 2, A.x + R - 2); b.tele.z = clamp(p.z, A.z - R + 2, A.z + R - 2);
            go(b.x, b.hy + (b.kind === 'crab' ? 0 : 0), b.z, 2);
            b.face = Math.atan2(p.z - b.z, p.x - b.x);
            if (b.t > 0.75) { b.sub = 1; b.t = 0; b.tele.lock = true; b.sx = b.x; b.sy = b.y; b.sz = b.z; sfx.jump(); }
          } else {
            const f = clamp(b.t / 0.62, 0, 1);
            b.x = lerp(b.sx, b.tele.x, f); b.z = lerp(b.sz, b.tele.z, f); b.y = lerp(b.sy, A.y, f) + Math.sin(f * Math.PI) * 6;
            if (f >= 1) {
              b.y = A.y;
              if (play && Math.hypot(p.x - b.x, p.z - b.z) < b.tele.r && p.y < A.y + 1.6) hit(b.x, b.z);
              g.zones.push({ type: 'ring', x: b.x, z: b.z, r: 1.5, v: 8.5 + b.phase });
              if (b.phase >= 2) g.zones.push({ type: 'ring', x: b.x, z: b.z, r: -2.5, v: 8.5 + b.phase });
              sfx.bump(); sfx.boom(); fx.shake(0.45); rumble(0.8, 0.6, 220);
              parts.burst(b.x, A.y + 0.2, b.z, g.th.rock, 20, 8, { up: 0.3, life: 0.7, size: 0.34, grow: 1.2, g: -3 });
              b.st = 'vuln'; b.t = 0; b.vulnT = s[1]; b.tele = null;
            }
          }
        }
        // touching a guardian that is not tired hurts
        if (play && b.st === 'seq' && Math.hypot(p.x - b.x, p.z - b.z) < b.r + PR * 0.7 && p.y < b.y + b.K.h && p.y + tall > b.y) hit(b.x, b.z);
      } else if (b.st === 'vuln') {
        if (play) {
          const d = Math.hypot(p.x - b.x, p.z - b.z);
          const stomp = d < b.r + 0.5 && p.vy < -1 && p.y > b.y + b.K.h * 0.4 && p.y < b.y + b.K.h + 0.6, whip = p.spin > 0.06 && d < b.r + 1.5 + mate().whip && p.y < b.y + b.K.h + 0.5;
          if (stomp || whip) bossHurt();
          else if (d < b.r + PR * 0.6 && d > 0.01 && p.y < b.y + b.K.h * 0.4) { const k = (b.r + PR * 0.6 - d) / d; p.x += (p.x - b.x) * k; p.z += (p.z - b.z) * k; }
        }
        if (b.st === 'vuln' && b.t > b.vulnT) { b.st = 'seq'; b.t = 0; b.sub = 0; b.step = 0; }
      } else if (b.st === 'hurt') {
        go(b.hx, b.hy, b.hz, 2.5);
        if (b.t > 1.15) {
          const ph = Math.min(2, Math.floor((6 - b.hp) / 2));
          if (ph !== b.phase) { b.phase = ph; g.L.heals.push({ x: A.x, y: A.y + 1, z: A.z + 5, got: false }); if (!demo) pop(A.x, A.y + 3, A.z + 5, 'NECTAR', C.heart); }
          b.st = 'seq'; b.t = 0; b.sub = 0; b.step = 0;
        }
      } else if (b.st === 'dead') {
        if (chance(dt * 16)) parts.burst(b.x + rand(-2, 2), b.y + rand(0.5, 3), b.z + rand(-2, 2), '#fff', 8, 6, { colors: ['#fff', C.gold, b.K.col], life: 0.6, size: 0.24, add: true });
        b.y -= dt * 0.6;
        if (b.t > 2.3 && play) clearStage();
      }
      // moving dangers
      for (let i = g.zones.length - 1; i >= 0; i--) {
        const zn = g.zones[i];
        if (zn.type === 'bar') {
          zn.pos += zn.v * dt;
          const hc = zn.ax === 'x' ? p.x - A.x : p.z - A.z;
          if (play && Math.abs(hc - zn.dir * zn.pos) < 0.55 && p.y < A.y + zn.y1 && p.y + tall > A.y + zn.y0) hit(zn.ax === 'x' ? p.x - zn.dir : p.x, zn.ax === 'x' ? p.z : p.z - zn.dir);
          if (zn.pos > R + 2) g.zones.splice(i, 1);
        } else if (zn.type === 'circle') {
          zn.t -= dt;
          if (zn.t <= 0) {
            if (play && Math.hypot(p.x - zn.x, p.z - zn.z) < zn.r + 0.15 && p.y < A.y + 2.6) hit(zn.x, zn.z);
            sfx.boom(); fx.shake(0.2); parts.burst(zn.x, A.y + 0.2, zn.z, g.th.rock, 12, 6, { up: 0.5, life: 0.6, size: 0.3, grow: 1.1, g: -4 }); parts.burst(zn.x, A.y + 0.3, zn.z, '#fff', 8, 7, { life: 0.35, size: 0.14, add: true });
            g.zones.splice(i, 1);
          }
        } else if (zn.type === 'ring') {
          zn.r += zn.v * dt;
          if (play && zn.r > 0 && Math.abs(Math.hypot(p.x - zn.x, p.z - zn.z) - zn.r) < 0.5 && p.y < A.y + 0.75) hit(zn.x, zn.z);
          if (zn.r > R * 2.2) g.zones.splice(i, 1);
        }
      }
    }
    function nextStep() { const b = g.boss; b.step++; b.sub = 0; b.t = 0; b.tele = null; b.warn = null; }

    /* ---------- finishing a stage ---------- */
    function clearStage() {
      const L = g.L, def = L.def, si = g.si;
      setMode('clear'); p.win = 0.001; p.vx = p.vz = 0; p.spin = 0; p.slide = 0;
      sfx.clear(); fx.flash('#fff', 0.16); rumble(0.6, 0.8, 420);
      parts.burst(p.x, p.y + 1, p.z, C.gold, 34, 9, { colors: [C.gold, C.opal, '#fff'], life: 1, size: 0.18, add: true, g: -5 });
      const before = leaves(si);
      const r = save.lv[def.id] || (save.lv[def.id] = { f: 0, o: [0, 0, 0], pods: 0, t: 0, sw: 0, brave: 0 });
      const first = !r.f, t = Math.round(g.time * 10) / 10, fresh = [0, 0, 0];
      r.f = 1;
      for (let i = 0; i < 3; i++) if (g.got[i] && !r.o[i]) { r.o[i] = 1; fresh[i] = 1; }
      const allPods = g.pods >= L.podTotal && L.podTotal > 0; if (allPods) r.pods = 1;
      if (!r.t || t < r.t) r.t = t;
      const swift = t <= def.par; if (swift) r.sw = 1;
      if (def.kind === 'boss' && g.hits === 0) r.brave = 1;
      const bonus = 1000 + Math.round(Math.max(0, def.par * 1.6 - t)) * 25 + (first ? 1500 : 0);
      g.score += bonus; g.cleared++;
      g.res = { ticked: 0, first, t, par: def.par, swift, opals: r.o.slice(), fresh, pods: g.pods, podTotal: L.podTotal, allPods, hits: g.hits, deaths: g.deaths, before, after: null, move: null, bonus, boss: def.kind === 'boss', ending: 0 };
      if (def.kind === 'boss') { const m = MOVE_INFO[def.w]; if (m && !(save.moves & m.bit)) { save.moves |= m.bit; g.res.move = m; } }
      if (first && !demo) g.res.mate = ANIMALS.find(a => a.at === def.id) || null;      // a new trail mate comes along
      if (def.id === '3-B' && save.end < 1) { save.end = 1; g.res.ending = 1; }
      if (def.id === 'E' && save.end < 2) { save.end = 2; g.res.ending = 2; }
      save.lives = g.lives; save.puffs = g.puffs; save.node = si;
      if (!demo) g.moves = save.moves;
      g.res.after = leaves(si);
      persist();
    }
    function afterResults() {
      const r = g.res, si = g.si;
      if (r.move && !r.moveShown) { r.moveShown = true; setMode('unlock'); sfx.extra(); return; }
      if (r.ending && !r.endShown) { r.endShown = true; fadeTo(() => { g.lit = true; enterMap(si); setMode('ending'); g.endKind = r.ending; cam.vista = 0; if (r.ending === 2) say('quokka-true', 'Every opal home, every pod sprung. The storm breaks on the rocks, and our hero, at last, takes a nap.', 9); else say('quokka-end', 'The lamp burns again. Ships will find the island, and the island will keep its hero.', 8); }); return; }
      const nx = si + 1 < STAGES.length && isOpen(si + 1) ? si + 1 : si;
      fadeTo(() => enterMap(si, nx));
    }

    /* ---------- screens between the action ---------- */
    function nav(ctl) { const v = ctl.my > 0.5 ? 1 : ctl.my < -0.5 ? -1 : 0, hitV = v !== g.navLast ? v : 0; g.navLast = v; return hitV; }
    const hasSave = () => Object.keys(save.lv).length > 0;
    function titleItems() { return hasSave() ? ['Continue', 'Trail mates', 'New trail', 'End session'] : ['Start the trail', 'Trail mates', 'End session']; }
    function updTitle(dt, ctl) {
      const items = titleItems(), n = nav(ctl);
      if (n) { g.menu = (g.menu + n + items.length) % items.length; g.confirm = 0; sfx.move(); }
      if (ctl.hit.a) {
        const it = items[g.menu];
        if (it === 'End session') { sfx.back(); g.over = true; }
        else if (it === 'Trail mates') matesOpen('title');
        else if (it === 'New trail') {
          if (!g.confirm) { g.confirm = 1; sfx.move(); }
          else { save = { v: 1, lv: {}, moves: 0, lives: 5, puffs: 0, node: 0, seen: {}, end: 0 }; persist(); setAnimal('quokka'); g.moves = 0; g.lives = 5; g.puffs = 0; g.lit = false; g.confirm = 0; sfx.select(); fadeTo(() => enterStage(0)); }
        } else { sfx.select(); if (!hasSave()) fadeTo(() => enterStage(0)); else fadeTo(() => enterMap(nextNode())); }
      }
    }
    function updMap(dt, ctl) {
      const L = g.L, nodes = L.nodes;
      if (g.walk) {
        const w = g.walk, a = nodes[w.from], c = nodes[w.to];
        w.t += dt * 9.5 / Math.max(1, w.len);
        const f = Math.min(1, w.t);
        p.x = lerp(a.x, c.x, f); p.z = lerp(a.z, c.z, f);
        const gy = groundAt(L, p.x, p.z); p.y = damp(p.y, gy > -1e8 ? gy : lerp(a.y, c.y, f), 14, dt);
        p.face += wrapA(Math.atan2(c.z - a.z, c.x - a.x) - p.face) * (1 - Math.exp(-12 * dt)); p.run += 9.5 * dt * 1.3; p.vx = 9.5; p.ground = L.blocks[0];
        if (chance(dt * 9)) parts.add({ x: p.x, y: p.y + 0.1, z: p.z, vy: 0.5, color: '#d8c8a8', life: 0.45, size: 0.18, grow: 0.8, alpha: 0.5 });
        if (f >= 1) { g.node = w.to; g.walk = null; save.node = g.node; sfx.tick(900); }
        return;
      }
      p.vx = p.vz = 0; p.ground = L.blocks[0]; p.y = nodes[g.node].y; p.face += wrapA(Math.PI / 2 - p.face) * (1 - Math.exp(-5 * dt));
      const il = Math.hypot(ctl.mx, ctl.my);
      if (il > 0.5) {
        let best = -1, bd = 0.45;
        for (const k of [g.node - 1, g.node + 1]) { if (k < 0 || k >= nodes.length) continue; const dx = nodes[k].x - nodes[g.node].x, dz = nodes[k].z - nodes[g.node].z, l = Math.hypot(dx, dz), dot = (dx * ctl.mx + dz * ctl.my) / (l * il); if (dot > bd) { bd = dot; best = k; } }
        if (best >= 0) { if (isOpen(best)) startWalk(best); else if (g.modeT > 0.4) { g.modeT = 0; sfx.back(); g.locked = 1.4; } }
      }
      g.locked = Math.max(0, (g.locked || 0) - dt);
      if (ctl.hit.a && isOpen(g.node)) { sfx.select(); const si = g.node; fadeTo(() => enterStage(si)); }
      else if (ctl.hit.y) matesOpen('map');
      else if (ctl.hit.b) { sfx.back(); fadeTo(() => enterTitle()); }
    }
    function update(dt, ctl) {
      g.t += dt; g.modeT += dt;
      parts.update(dt); ambient(dt);
      for (let i = pops.length - 1; i >= 0; i--) { pops[i].t += dt; pops[i].y += dt * 1.5; if (pops[i].t > 1) pops.splice(i, 1); }
      if (g.sub) { g.sub.t += dt; if (g.sub.t > g.sub.dur) g.sub = null; }
      if (g.fadeDir) { g.fade += g.fadeDir * dt * 3.4; if (g.fade >= 1 && g.fadeDir > 0) { g.fade = 1; g.fadeDir = -1; const fn = g.fadeFn; g.fadeFn = null; if (fn) fn(); } else if (g.fade <= 0) { g.fade = 0; g.fadeDir = 0; } }
      const L = g.L;
      switch (g.mode) {
        case 'title': updTitle(dt, ctl); idleTick(dt); break;
        case 'map': updMap(dt, ctl); idleTick(dt); break;
        case 'mates': updMates(dt, ctl); idleTick(dt); break;
        case 'ending': idleTick(dt); cam.vista = Math.min(1, cam.vista + dt * 0.5); if (g.modeT > 3 && (ctl.hit.a || g.modeT > 16)) { sfx.select(); setMode('map'); AG.audio.hush(); g.sub = null; } break;
        case 'intro': worldTick(dt); idleTick(dt); if (g.modeT > 2.4 || (g.modeT > 0.4 && ctl.hit.a)) setMode('play'); break;
        case 'play':
          g.time += dt; worldTick(dt); if (g.boss) bossTick(dt);
          if (g.mode === 'play') heroUpdate(dt, ctl);
          if (g.mode === 'play' && p.bur <= 0) interact(dt, ctl);
          idleTick(dt);
          if (ctl.pad.dd && !demo) { g.holdBack += dt; if (g.holdBack > 1.1) { g.holdBack = 0; save.lives = g.lives; save.puffs = g.puffs; persist(); const si = g.si; fadeTo(() => enterMap(si)); } } else g.holdBack = 0;
          break;
        case 'dead':
          worldTick(dt); if (g.boss) bossTick(dt);
          p.vy -= GRAV * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < WATER - 3) p.y = WATER - 3;
          if (g.modeT > 1.05) { if (g.lives <= 0) { if (demo) g.over = true; else { setMode('gameover'); g.menu = 0; sfx.over(); } } else respawn(); }
          break;
        case 'gameover': {
          const n = nav(ctl); if (n) { g.menu = (g.menu + n + 2) % 2; sfx.move(); }
          if (ctl.hit.a) { sfx.select(); g.lives = 5; save.lives = 5; persist(); const si = g.si; if (g.menu === 0) fadeTo(() => enterStage(si, true)); else fadeTo(() => enterMap(si)); }
          break;
        }
        case 'clear':
          worldTick(dt); idleTick(dt); p.win += dt;
          if (g.boss) bossTick(dt);
          if (g.modeT > 2) { if (demo) g.over = true; else setMode('results'); }
          break;
        case 'results': worldTick(dt); idleTick(dt); p.win += dt; resultsTick(); if (g.modeT > 0.9 && ctl.hit.a) { sfx.select(); afterResults(); } break;
        case 'unlock': worldTick(dt); idleTick(dt); p.win += dt; if (g.modeT > 0.9 && ctl.hit.a) { sfx.select(); afterResults(); } break;
      }
      camTick(dt);
      if (L && L !== g.L) { /* the stage changed under us this frame */ }
    }
    /* small life in the body whatever else is going on: blinks, ear twitches, a look around */
    function idleTick(dt) {
      p.blinkT -= dt; if (p.blinkT <= 0) { p.blinkT = rand(1.6, 4.2); p.blink = 0.14; } p.blink = Math.max(0, p.blink - dt);
      const still = Math.hypot(p.vx, p.vz) < 0.5 && !!p.ground && g.mode !== 'clear';
      p.idle = still ? p.idle + dt : 0;
      p.fidT -= dt; if (p.fidT <= 0) { p.fidT = rand(2.2, 4.5); p.fid = still ? 1 + Math.floor(rand(3)) : 0; p.fidK = 0; }
      if (p.fid) { p.fidK += dt; if (p.fidK > 1.3 || !still) p.fid = 0; }
      const turn = wrapA(p.face - (p.pf === undefined ? p.face : p.pf)); p.pf = p.face;
      p.tailV += (-70 * p.tail - 9 * p.tailV) * dt - turn * 14; p.tail = clamp(p.tail + p.tailV * dt, -1.1, 1.1);
    }
    function camTick(dt) {
      const L = g.L; if (!L) return;
      const blk = nearBlock(), mode = camMode(blk); cam.mode = mode;
      const c = CAMS[mode];
      for (let i = 0; i < 6; i++) { let v = c[i]; if (mode === 'side' && blk && (i === 0 || i === 3)) v = blk.dx0 * 3.2; if (mode === 'title') { if (i === 0) v = -2.6 + Math.sin(g.t * 0.13) * 1.6; else if (i === 3) v = -2.6; } cam.o[i] = damp(cam.o[i], v, 2.6, dt); }
      cam.fov = damp(cam.fov, mode === 'front' ? 57 : 50, 2.5, dt);
      if (mode === 'arena') { cam.x = damp(cam.x, L.arena.x + (p.x - L.arena.x) * 0.4, 4, dt); cam.z = damp(cam.z, L.arena.z + (p.z - L.arena.z) * 0.35, 4, dt); cam.y = damp(cam.y, L.arena.y, 3, dt); return; }
      cam.x = damp(cam.x, focusX(blk), mode === 'side' ? 7 : 5, dt); cam.z = damp(cam.z, focusZ(blk), 9, dt);
      if (g.mode !== 'dead') cam.y = damp(cam.y, p.ground ? p.y : Math.min(p.y, cam.y + 3), p.ground ? 4.5 : 2, dt);
    }

    /* ---------- drawing: the world ---------- */
    const SH = new Float32Array(48); let shN = 0;
    const O = { tint: null, alpha: 1, emis: 0, spec: 0, add: false };
    function dr(mesh, m, tint, emis, alpha, add, spec) { O.tint = tint || null; O.emis = emis || 0; O.alpha = alpha === undefined ? 1 : alpha; O.add = !!add; O.spec = spec || 0; G3.draw(mesh, m, O); }
    function sh(x, y, z, r) { if (shN >= 12) return; const k = shN * 4; SH[k] = x; SH[k + 1] = y; SH[k + 2] = z; SH[k + 3] = r; shN++; }
    const GU = { uSh: SH, uShN: 0, uDeep: '#000', uShallow: '#000', uSpeck: '#fff', uWat: new Float32Array(4) }, GO = { u: GU };
    const WU = { uDeep: '#000', uShallow: '#000', uFoam: '#fff', uHor: '#fff', uMap: WM.map, uWP: new Float32Array(4), uShoal: 7 }, WO = { u: WU, tex: null, soft: true };
    const SU = { uZen: '#000', uHor: '#000', uSunDir: new Float32Array(3), uCloudA: '#fff', uCloudB: '#888', uSkyP: new Float32Array(4) }, SO = { u: SU, soft: true };
    const FLU = { uFol: new Float32Array(4) }, FLO = { u: FLU };
    const MU = { uMist: new Float32Array(4) }, MO = { u: MU, soft: true };
    const HS = 0.8, CEN = new Float32Array(3), FU4 = new Float32Array(4), FO = { u: { uCen: CEN, uFur: FU4 }, tint: C.scarf, alpha: 1 };
    const FCOL = {
      salt: { scut: '#d2705c', thorn: '#9a7452', pot: '#e7a45a', bird: '#efe9de', spit: '#c94f6d', whirl: '#e6cdb6' },
      reach: { scut: '#c8643c', thorn: '#8a6a58', pot: '#e2955a', bird: '#efe9de', spit: '#c94f6d', whirl: '#d8c0a8' },
      karri: { scut: '#5fa39a', thorn: '#6f6a82', pot: '#9adfc0', bird: '#4a4260', spit: '#8fe6c2', whirl: '#7df0c4' },
      storm: { scut: '#8a8f9a', thorn: '#6a6a72', pot: '#c9b48e', bird: '#c9ccd2', spit: '#a85a78', whirl: '#9aa6b4' }
    };
    FCOL.map = FCOL.salt;

    function camPose() {
      const o = cam.o, L = g.L;
      eye[0] = cam.x + o[0]; eye[1] = cam.y + o[1]; eye[2] = cam.z + o[2];
      tgt[0] = cam.x + o[3]; tgt[1] = cam.y + o[4]; tgt[2] = cam.z + o[5];
      if (cam.vista > 0.001 && L.lighthouse) {
        const lh = L.lighthouse, k = sstep(0, 1, cam.vista), hgt = 20 * (lh[3] || 1); let ex, ey, ez;
        if (L.isMap) { ex = lh[0] - 11; ey = lh[1] + 6.5; ez = lh[2] + 18; }
        else { const dx = p.x - lh[0], dz = p.z - lh[2], d = Math.hypot(dx, dz) || 1; ex = p.x + dx / d * 10 + dz / d * 3.5; ey = p.y + 2.6; ez = p.z + dz / d * 10 - dx / d * 3.5; }
        eye[0] = lerp(eye[0], ex, k); eye[1] = lerp(eye[1], ey, k); eye[2] = lerp(eye[2], ez, k);
        tgt[0] = lerp(tgt[0], lh[0], k); tgt[1] = lerp(tgt[1], lh[1] + hgt * 0.56, k); tgt[2] = lerp(tgt[2], lh[2], k);
      }
    }

    /* how the hero holds itself this instant, worked out for Pocket's upright body first. Angles: pitch up is positive for body, head, arms and legs (forward); ears tip back, the tail droops */
    const POSE = { yaw: 0, pitch: 0, roll: 0, y: 0, x: 0, sx: 1, sy: 1, headP: 0, headY: 0, earP: [0, 0], earR: [0, 0], arm: [0, 0], armOut: [0, 0], leg: [0, 0], tailP: 0, tailC: 0, tailW: 0, eyes: 0, mouth: 0, blink: 1, flash: 0, alpha: 1, scale: 1, flipA: 0, legOut: 0, open: 0 };
    function pose0() {
      const P = POSE, sp = Math.hypot(p.vx, p.vz), sf = clamp(sp / runV, 0, 1), t = g.t, onG = !!p.ground, mode = g.mode;
      P.yaw = p.face; P.pitch = 0; P.roll = p.bank * 0.5; P.y = 0; P.x = 0; P.sx = 1 - p.squash * 0.55; P.sy = 1 + p.squash; P.headP = 0; P.headY = 0;
      P.earP[0] = P.earP[1] = 0; P.earR[0] = P.earR[1] = 0.2; P.arm[0] = P.arm[1] = 0.25; P.armOut[0] = P.armOut[1] = 0.12; P.leg[0] = P.leg[1] = 0;
      P.tailP = 0.55; P.tailC = -0.27; P.tailW = p.tail * 0.5; P.eyes = 0; P.mouth = 0; P.blink = p.blink > 0 ? 0.12 : 1; P.flash = 0; P.alpha = 1; P.scale = 1; P.flipA = 0;
      if (p.bur > 0) { const k = clamp(1 - p.bur / 0.45, 0, 1); P.scale = 1 - 0.8 * k; P.y = -k * 0.7; P.yaw += k * 9; P.eyes = 1; return; }
      if (mode === 'dead') { P.eyes = 2; P.flipA = g.modeT * 8; P.armOut[0] = P.armOut[1] = 1.2; P.earR[0] = P.earR[1] = 0.9; P.mouth = 1; return; }
      if (p.win > 0) {
        const w = p.win; P.yaw = p.face + wrapA(Math.PI / 2 - p.face) * Math.min(1, w * 2.5);
        P.y = Math.abs(Math.sin(w * 5.5)) * 0.5; P.arm[0] = 2.8 + Math.sin(w * 11) * 0.3; P.arm[1] = 2.8 - Math.sin(w * 11) * 0.3; P.armOut[0] = P.armOut[1] = 0.5;
        P.leg[0] = P.leg[1] = -0.3 * Math.abs(Math.sin(w * 5.5)); P.eyes = 1; P.mouth = 1; P.earP[0] = P.earP[1] = -0.1 + 0.25 * Math.sin(w * 11); P.tailW = Math.sin(t * 14) * 0.6; P.tailP = -0.7; P.headP = 0.2;
        return;
      }
      if (p.hurt > 0) {
        P.eyes = 2; P.headP = 0.45; P.pitch = 0.3; P.arm[0] = 1.5 + Math.sin(t * 30) * 0.5; P.arm[1] = 1.5 - Math.sin(t * 30) * 0.5; P.armOut[0] = P.armOut[1] = 1; P.earR[0] = P.earR[1] = 0.9; P.leg[0] = 0.5; P.leg[1] = -0.3;
        P.flash = p.hurt > 0.4 ? 0.85 : 0; P.mouth = 1; return;
      }
      if (p.inv > 0 && mode === 'play') P.alpha = Math.sin(t * 38) > 0 ? 1 : 0.4;
      if (p.pound === 1) { P.flipA = (1 - p.poundT / 0.17) * TAU; P.leg[0] = P.leg[1] = 0.9; P.arm[0] = P.arm[1] = 0.9; P.earP[0] = P.earP[1] = 0.5; P.scale = 0.94; return; }
      if (p.pound === 2) { P.pitch = 0.35; P.leg[0] = P.leg[1] = 1.2; P.arm[0] = P.arm[1] = 2.7; P.armOut[0] = P.armOut[1] = 0.45; P.earR[0] = P.earR[1] = 0.08; P.earP[0] = P.earP[1] = -0.15; P.tailP = -1.2; P.mouth = 1; P.sy *= 1.12; P.sx *= 0.94; return; }
      if (p.flip > 0) { P.flipA = -p.flip * TAU; P.leg[0] = P.leg[1] = 0.9; P.arm[0] = P.arm[1] = 1; P.earP[0] = P.earP[1] = 0.5; P.scale = 0.95; P.eyes = 1; P.tailC = -0.5; return; }
      if (p.slide > 0) {
        P.pitch = -1.15; P.y = -0.24; P.arm[0] = P.arm[1] = 2.7; P.armOut[0] = P.armOut[1] = 0.25; P.leg[0] = -0.42 + Math.sin(t * 20) * 0.1; P.leg[1] = -0.42 - Math.sin(t * 20) * 0.1;
        P.headP = 0.95; P.earP[0] = P.earP[1] = 0.95; P.eyes = 1; P.mouth = 1; P.tailP = 0.9; P.tailC = 0.1; return;
      }
      if (p.crouch) { P.sy *= 0.66; P.sx *= 1.12; P.earP[0] = P.earP[1] = 0.9; P.earR[0] = P.earR[1] = 0.6; P.headP = -0.1; P.leg[0] = P.leg[1] = 0.5; if (sf > 0.1) { P.leg[0] += Math.sin(p.run * 2) * 0.4; P.leg[1] -= Math.sin(p.run * 2) * 0.4; } return; }
      if (!onG) {
        const k = clamp(p.vy / 8, -1, 1), up = Math.max(0, k), dn = Math.max(0, -k);
        P.pitch = 0.3 * up - 0.12 * dn; P.leg[0] = P.leg[1] = -0.9 * up + 0.6 * dn; P.arm[0] = P.arm[1] = 1.9 * up + 0.7 * dn; P.armOut[0] = P.armOut[1] = 0.15 + 0.8 * dn;
        P.earP[0] = P.earP[1] = 0.65 * up - 0.2 * dn; P.earR[0] = P.earR[1] = 0.2 + 0.35 * dn; P.tailP = 0.3 + 0.35 * up - 0.95 * dn; P.tailC = -0.1; P.headP = 0.1 * up - 0.1 * dn;
        if (p.leap) { P.pitch = -0.5 + 0.2 * up; P.arm[0] = P.arm[1] = 2.4; P.leg[0] = P.leg[1] = -1; P.earP[0] = P.earP[1] = 0.9; P.eyes = 1; P.mouth = 1; P.headP = 0.5; }
      } else if (sf > 0.1) {
        const ph = p.run, hop = Math.abs(Math.sin(ph));
        P.y = hop * 0.17 * sf; P.pitch = -0.2 * sf + 0.1 * Math.sin(ph * 2 + 0.6) * sf;
        P.leg[0] = -0.85 * Math.sin(ph * 2 + 0.25) * sf; P.leg[1] = -0.85 * Math.sin(ph * 2 - 0.25) * sf;
        P.arm[0] = 0.6 + 0.4 * Math.sin(ph * 2 + 3.4); P.arm[1] = 0.6 + 0.4 * Math.sin(ph * 2 + 2.9);
        P.earP[0] = P.earP[1] = 0.32 * sf + 0.3 * Math.sin(ph * 2 - 0.8) * sf; P.earR[0] = P.earR[1] = 0.2 + 0.1 * hop;
        P.tailP = 0.1 + 0.3 * Math.sin(ph * 2 + 2.2) * sf; P.tailC = -0.08 + 0.12 * Math.sin(ph * 2 + 1.2); P.headP = 0.14 - 0.1 * Math.sin(ph * 2 + 0.6);
      } else {
        const br = Math.sin(t * 2.4); P.sy *= 1 + 0.018 * br; P.pitch = -0.1; P.headP = 0.1 + 0.04 * br; P.earP[0] = 0.05 * Math.sin(t * 1.3); P.earP[1] = 0.05 * Math.sin(t * 1.3 + 1); P.tailW += 0.25 * Math.sin(t * 1.7);
        if (p.fid) {
          const env = Math.sin(clamp(p.fidK / 1.3, 0, 1) * Math.PI);
          if (p.fid === 1) { P.earP[0] += Math.sin(p.fidK * 34) * 0.35 * env; P.earR[1] += 0.3 * env; }
          else if (p.fid === 2) P.headY = Math.sin(p.fidK / 1.3 * TAU) * 0.75;
          else { P.headP += 0.28 * env + Math.sin(p.fidK * 22) * 0.05 * env; P.arm[0] = P.arm[1] = 0.25 + 1.1 * env; P.sy *= 1 + 0.05 * env; }
        }
        if (mode === 'intro') { P.arm[0] = 2.6 + Math.sin(t * 9) * 0.4; P.armOut[0] = 0.7; P.headY = 1.0; P.eyes = 1; P.mouth = 1; }
      }
      if (p.spin > 0.02) {
        const k = 1 - p.spin / A.whipT; P.yaw += (1 - (1 - k) * (1 - k)) * TAU * (A.whipT > 0.5 ? 3 : 2); P.armOut[0] = P.armOut[1] = 1.3; P.arm[0] = P.arm[1] = 0.2; P.tailP = 0; P.tailC = 0; P.tailW = 0; P.earR[0] = P.earR[1] = 0.9; P.sy *= 0.95; P.eyes = 1; P.pitch *= 0.3;
      }
      if (p.sad > 0 && p.spin <= 0) { const k = Math.min(1, p.sad); P.earR[0] += 0.5 * k; P.earR[1] += 0.5 * k; P.earP[0] += 0.3 * k; P.earP[1] += 0.3 * k; }
    }
    /* the other bodies borrow that pose and bend it to fit: four legs gallop, an emu strides and carries its head on a long neck, a glider spreads out flat */
    const QF = [0, 0], BL = [0.35, -0.35, 0.35, -0.35], NK = [1.22, 0.12, 0];
    function pose(def) { pose0(); adapt(def || A); }
    function adapt(def) {
      const P = POSE, R = def.rig, t = g.t, sf = clamp(Math.hypot(p.vx, p.vz) / runV, 0, 1), onG = !!p.ground, mode = g.mode, ph = p.run;
      P.legOut = 0; P.open = 0;
      if (R.type === 'biped') {
        if (p.bur > 0 || mode === 'dead') return;
        if (R.tailUp && p.slide <= 0 && p.win <= 0 && !p.pound) P.tailP += R.tailUp;
        if (R.hop && onG && sf > 0.1 && p.slide <= 0 && !p.crouch && p.spin <= 0.02 && p.hurt <= 0 && p.win <= 0) { P.y *= R.hop; P.pitch -= 0.12 * sf; P.tailP -= 0.15 * sf; }
        if (def.glide) {
          const k = p.gl;
          P.open = Math.max(k, p.spin > 0.02 ? 0.7 : 0, p.leap ? 0.8 : 0);
          if (k > 0.02 && p.hurt <= 0 && p.flip <= 0 && p.spin <= 0.02) {
            P.pitch = lerp(P.pitch, -1.18 + Math.sin(t * 5) * 0.05, k); P.y += 0.25 * k; P.roll = lerp(P.roll, p.bank * 1.3, k);
            for (let i = 0; i < 2; i++) { P.arm[i] = lerp(P.arm[i], 0.1, k); P.armOut[i] = lerp(P.armOut[i], 1.5, k); P.leg[i] = lerp(P.leg[i], -0.25, k); P.earP[i] = lerp(P.earP[i], 0.7, k); }
            P.legOut = 1.2 * k; P.headP = lerp(P.headP, 0.95, k); P.tailP = lerp(P.tailP, 1.1, k); P.tailC = lerp(P.tailC, 0.03, k); P.eyes = 1; P.mouth = 1;
          } else if (p.leap) { P.armOut[0] = P.armOut[1] = 1.3; P.arm[0] = P.arm[1] = 0.6; P.legOut = 0.9; }
          else if (p.spin > 0.02) P.legOut = 0.5;
        }
        return;
      }
      if (R.type === 'quad') {
        const F = QF, Lg = R.legLen; F[0] = F[1] = 0; P.headP *= 0.5; P.headY *= 0.7; P.tailP = (P.tailP - 0.55) * 0.35; P.tailW *= 0.8;
        if (p.bur > 0) return;
        if (mode === 'dead') { F[0] = F[1] = 1.1; P.leg[0] = P.leg[1] = -1.1; return; }
        if (p.win > 0) { const w = p.win; P.pitch = 0.6; P.y += 0.2; F[0] = 1.5 + Math.sin(w * 11) * 0.45; F[1] = 1.5 - Math.sin(w * 11) * 0.45; P.leg[0] = P.leg[1] = -0.5; P.headP = -0.25; return; }
        if (p.hurt > 0) { P.pitch = 0.3; F[0] = 1 + Math.sin(t * 30) * 0.5; F[1] = 1 - Math.sin(t * 30) * 0.5; P.leg[0] = 0.5; P.leg[1] = -0.3; return; }
        if (p.pound === 1) { F[0] = F[1] = 0.9; return; }
        if (p.pound === 2) { P.pitch = -0.04; F[0] = F[1] = 1.35; P.leg[0] = P.leg[1] = -1.3; return; }
        if (p.flip > 0) { F[0] = F[1] = 0.9; return; }
        if (p.slide > 0) { P.pitch = -0.05; P.y = -Lg * 0.82; F[0] = 1.4 + Math.sin(t * 20) * 0.08; F[1] = 1.4 - Math.sin(t * 20) * 0.08; P.leg[0] = P.leg[1] = -1.35; P.headP = 0.22; P.tailP = -0.15; return; }
        if (p.crouch) { P.sy = (1 + p.squash) * 0.86; P.y = -Lg * 0.5; F[0] = F[1] = 0.95; P.leg[0] = P.leg[1] = -0.95; if (sf > 0.1) { const a = Math.sin(ph * 2) * 0.3; F[0] += a; F[1] -= a; P.leg[0] -= a; P.leg[1] += a; } return; }
        if (!onG) {
          const k = clamp(p.vy / 8, -1, 1), up = Math.max(0, k), dn = Math.max(0, -k);
          P.pitch = 0.32 * up - 0.26 * dn; F[0] = F[1] = 1.0 * up - 0.5 * dn;
          if (p.leap) { P.pitch = -0.1; F[0] = F[1] = 1.4; P.leg[0] = P.leg[1] = -1.3; P.headP = 0.2; }
        } else if (sf > 0.1) { P.pitch = 0.1 * Math.sin(ph * 2 + 0.6) * sf; P.y = Math.abs(Math.sin(ph)) * 0.1 * sf; F[0] = 0.8 * Math.sin(ph * 2 + 3.4) * sf; F[1] = 0.8 * Math.sin(ph * 2 + 2.9) * sf; }
        else {
          P.pitch = 0;
          if (p.fid === 3) { const env = Math.sin(clamp(p.fidK / 1.3, 0, 1) * Math.PI); P.pitch = 0.3 * env; P.y += 0.1 * env; F[0] = F[1] = 0.7 * env; P.leg[0] = P.leg[1] = -0.3 * env; }
          if (mode === 'intro') { P.pitch = 0.42; P.y += 0.15; F[0] = 1.5 + Math.sin(t * 9) * 0.4; F[1] = 0.7; P.leg[0] = P.leg[1] = -0.4; }
        }
        if (p.spin > 0.02) { F[0] = F[1] = 0.8; P.leg[0] = P.leg[1] = -0.8; P.y = -Lg * 0.2; }
        return;
      }
      /* the emu */
      const B = BL, N = NK, sq = p.squash;
      P.sy = 1 + sq; P.sx = 1 - sq * 0.55;
      B[0] = B[2] = 0.35; B[1] = B[3] = -0.35; N[0] = 1.22 + Math.sin(t * 2.4) * 0.025; N[1] = 0.12; N[2] = 0;
      if (p.bur > 0) return;
      if (mode === 'dead') { B[0] = 0.9; B[1] = -0.4; B[2] = -0.6; B[3] = -0.9; N[0] = 0.8; N[1] = 0.6; return; }
      if (p.win > 0) { const w = p.win, h = Math.abs(Math.sin(w * 5.5)); B[0] = B[2] = 0.35 + 0.5 * h; B[1] = B[3] = -0.35 - 1.0 * h; N[0] = 1.36 + Math.sin(w * 11) * 0.12; N[1] = -0.1; N[2] = 0.25; return; }
      if (p.hurt > 0) { P.pitch = 0.25; B[0] = 0.9; B[1] = -0.3; B[2] = -0.5; B[3] = -0.8; N[0] = 1.5; N[1] = -0.4 + Math.sin(t * 30) * 0.2; return; }
      if (p.pound === 1) { P.scale = 0.94; B[0] = B[2] = 1.1; B[1] = B[3] = -2.0; N[0] = 0.6; N[1] = 0.9; return; }
      if (p.pound === 2) { P.pitch = 0.2; B[0] = B[2] = 0.9; B[1] = B[3] = -0.3; N[0] = 1.4; N[1] = 0; return; }
      if (p.flip > 0) { B[0] = B[2] = 1.1; B[1] = B[3] = -2.1; N[0] = 0.7; N[1] = 1.0; return; }
      if (p.slide > 0) { P.pitch = -0.12; P.y = -0.6; B[0] = -1.25 + Math.sin(t * 20) * 0.06; B[2] = -1.25 - Math.sin(t * 20) * 0.06; B[1] = B[3] = -0.15; N[0] = 0.24; N[1] = -0.1; N[2] = 0.1; return; }
      if (p.crouch) { P.pitch = -0.1; P.y = -0.5; const a = sf > 0.1 ? Math.sin(ph * 2.4) * 0.25 : 0; B[0] = 1.15 + a; B[2] = 1.15 - a; B[1] = B[3] = -2.25; N[0] = 0.45; N[1] = 0.3; N[2] = 0.1; return; }
      if (!onG) {
        const k = clamp(p.vy / 8, -1, 1), up = Math.max(0, k), dn = Math.max(0, -k);
        P.pitch = 0.22 * up - 0.1 * dn; B[0] = B[2] = 0.35 + 0.75 * up - 0.45 * dn; B[1] = B[3] = -0.35 - 1.5 * up + 0.2 * dn; N[0] = 1.15 - 0.15 * up + 0.2 * dn; N[1] = 0.2 * up;
        if (p.leap) { P.pitch = -0.5; B[0] = B[2] = -0.9; B[1] = B[3] = -0.1; N[0] = 0.5; N[1] = 0; N[2] = 0.3; }
      } else if (sf > 0.1) {
        const a = ph * 1.5; P.y = Math.abs(Math.sin(a)) * 0.07 * sf; P.pitch = -0.1 * sf;
        for (let i = 0; i < 2; i++) { const q = a + i * Math.PI; B[i * 2] = 0.35 + 0.8 * Math.sin(q) * sf; B[i * 2 + 1] = -0.35 - 0.95 * Math.max(0, Math.cos(q)) * sf; }
        N[0] = 1.22 - 0.3 * sf + 0.1 * Math.sin(a * 2) * sf; N[1] = 0.18 * sf + 0.1 * Math.sin(a * 2 + 1) * sf;
      } else {
        P.pitch = 0;
        if (p.fid) { const env = Math.sin(clamp(p.fidK / 1.3, 0, 1) * Math.PI); if (p.fid === 1) { N[0] -= 0.85 * env; N[1] += 0.5 * env; N[2] = -0.5 * env; } else if (p.fid === 3) { N[0] += 0.14 * env; N[1] -= 0.1 * env; } }
        if (mode === 'intro') { N[0] = 1.32; N[1] = 0; }
      }
      if (p.spin > 0.02) { N[0] = 0.95; N[1] = 0.3; B[0] = B[2] = 0.7; B[1] = B[3] = -1.0; P.y = -0.12; }
    }
    function fur(mesh, m, cx, cy, cz, round) {
      CEN[0] = m[0] * cx + m[4] * cy + m[8] * cz + m[12]; CEN[1] = m[1] * cx + m[5] * cy + m[9] * cz + m[13]; CEN[2] = m[2] * cx + m[6] * cy + m[10] * cz + m[14];
      FU4[0] = round; G3.drawWith(FURM, mesh, m, FO);
    }
    function drawHead(Mm, R) {      // MH holds the head's place
      const P = POSE;
      fur(Mm.head, MH, R.hc[0], R.hc[1], 0, 0.8);
      mmul(MD, MH, mset(MB, R.eye[0], R.eye[1], 0, 0, 0, 0, 1, P.eyes === 0 ? P.blink : 1, 1));
      fur(P.eyes === 1 ? Mm.happy : P.eyes === 2 ? Mm.hurt : Mm.eyes, MD, -0.3, 0, 0, 0.35);
      if (P.mouth && Mm.mouth) fur(Mm.mouth, MH, R.mc[0], R.mc[1], 0, 0.4);
      if (R.ear) for (let i = 0; i < 2; i++) { const sg = i ? -1 : 1; mmul(MD, MH, mset(MB, R.ear[0], R.ear[1], sg * R.ear[2], 0, P.earP[i] * R.earK, sg * P.earR[i])); fur(Mm.ear, MD, 0, 0.15, 0, 0.5); }
    }
    function drawHero() {
      if (p.bur > 1) return;
      const mates = g.mode === 'mates', def = mates ? ANIMALS[g.mateSel] : A, dark = mates && !unlocked(def);
      const P = POSE, t = g.t, R = def.rig, Mm = M.A[def.key]; pose(def);
      if (mates) P.yaw = Math.PI / 2 - 0.5 + g.t * 0.7;
      const k0 = HS * R.s, s = k0 * P.scale, sf = clamp(Math.hypot(p.vx, p.vz) / runV, 0, 1);
      mset(MA, p.x, p.y + (mates ? 0.345 : 0) + P.y * k0, p.z, P.yaw, 0, P.roll, s * P.sx, s * P.sy, s * P.sx);
      mmul(MD, MA, mset(MB, P.x, R.piv, 0, 0, P.pitch + P.flipA, 0)); mmul(MR, MD, mset(MC, 0, -R.piv, 0));
      FU4[1] = dark ? -0.94 : P.flash; FU4[2] = g.th.lift + 0.05; FU4[3] = dark ? 0.2 : 0.42; FO.alpha = P.alpha; FO.tint = dark ? '#10141c' : def.scarf;
      fur(Mm.body, MR, R.bc[0], R.bc[1], 0, 0.75);
      const flY = Math.sin(t * 7) * 0.25 * (0.3 + sf), flP = lerp(1.15, 0.1, sf) + Math.sin(t * 13) * 0.14 * (0.2 + sf);
      if (R.type === 'biped') {
        mmul(MH, MR, mset(MB, R.head[0], R.head[1], 0, P.headY, P.headP, 0)); drawHead(Mm, R);
        for (let i = 0; i < 2; i++) {
          const sg = i ? -1 : 1;
          mmul(MD, MR, mset(MB, R.arm[0], R.arm[1], sg * R.arm[2], 0, P.arm[i], -sg * P.armOut[i])); fur(Mm.arm, MD, 0.04, -0.14, 0, 0.6);
          mmul(MD, MR, mset(MB, R.leg[0], R.leg[1], sg * R.leg[2], 0, P.leg[i], -sg * P.legOut)); fur(Mm.leg, MD, 0, -0.04, 0, 0.6);
          if (Mm.membrane && P.open > 0.04) {
            const m = MF, w = 0.5 * P.open;
            m[0] = R.arm[0] - R.leg[0] + 0.06; m[1] = R.arm[1] - R.leg[1] + 0.02; m[2] = 0; m[3] = 0; m[4] = 0.2; m[5] = 0; m[6] = 0; m[7] = 0;
            m[8] = -0.04 * P.open; m[9] = -0.03 * P.open; m[10] = sg * w; m[11] = 0; m[12] = R.leg[0] - 0.03; m[13] = R.leg[1] - 0.02; m[14] = sg * (R.leg[2] - 0.05); m[15] = 1;
            mmul(MD, MR, m); fur(Mm.membrane, MD, 0.5, 0, 0.5, 0);
          }
        }
        const tR = R.tR === undefined ? 0.6 : R.tR;
        mmul(MD, MR, mset(MB, R.tail[0], R.tail[1], 0, P.tailW, P.tailP, 0)); fur(Mm.tail, MD, -0.17, 0, 0, tR);
        for (let k = 1; k < R.tn; k++) { const src = k % 2 ? MD : ME, dst = k % 2 ? ME : MD; mmul(dst, src, mset(MB, -R.tStep, 0, 0, P.tailW * 0.8, P.tailC, 0, R.tK - (k - 1) * (R.tD || 0))); fur(k === R.tn - 1 && Mm.tailTip ? Mm.tailTip : Mm.tail, dst, -0.17, 0, 0, tR); }
        mmul(MD, MR, mset(MB, R.scarf[0], R.scarf[1], 0, flY, flP, 0)); fur(M.scarf, MD, 0, 0, 0, 0);
      } else if (R.type === 'quad') {
        mmul(MH, MR, mset(MB, R.head[0], R.head[1], 0, P.headY, P.headP, 0)); drawHead(Mm, R);
        for (let i = 0; i < 2; i++) {
          const sg = i ? -1 : 1;
          mmul(MD, MR, mset(MB, R.arm[0], R.arm[1], sg * R.arm[2], 0, QF[i], -sg * R.splay)); fur(Mm.arm, MD, 0, -0.12, 0, 0.6);
          mmul(MD, MR, mset(MB, R.leg[0], R.leg[1], sg * R.leg[2], 0, P.leg[i], -sg * R.splay)); fur(Mm.leg, MD, 0, -0.12, 0, 0.6);
        }
        mmul(MD, MR, mset(MB, R.tail[0], R.tail[1], 0, P.tailW, P.tailP, 0)); fur(Mm.tail, MD, -0.15, 0, 0, 0.5);
        mmul(MD, MR, mset(MB, R.scarf[0], R.scarf[1], 0, flY, flP * 0.3, 0)); fur(M.scarf, MD, 0, 0, 0, 0);
      } else {
        for (let i = 0; i < 2; i++) {
          const sg = i ? -1 : 1;
          mmul(MD, MR, mset(MB, R.hip[0], R.hip[1], sg * R.hip[2], 0, BL[i * 2], 0)); fur(Mm.legU, MD, 0.03, -0.13, 0, 0.6);
          mmul(ME, MD, mset(MB, R.knee[0], R.knee[1], 0, 0, BL[i * 2 + 1], 0)); fur(Mm.legL, ME, 0, -0.26, 0, 0.35);
        }
        mmul(MG, MR, mset(MB, R.neck[0], R.neck[1], 0, 0, NK[0], 0)); fur(Mm.neckA, MG, 0.2, 0, 0, 0.7);
        mmul(MT, MG, mset(MB, R.nl, 0, 0, 0, NK[1], 0)); fur(Mm.neckB, MT, 0.2, 0, 0, 0.7);
        mmul(ME, MT, mset(MB, R.nl, 0, 0, 0, -NK[0] - NK[1], 0)); mmul(MH, ME, mset(MB, 0, 0, 0, P.headY, NK[2] + P.headP * 0.3, 0)); drawHead(Mm, R);
        mmul(MD, MR, mset(MB, R.neck[0] - 0.14, R.neck[1] + 0.04, 0, flY, flP * 0.45, 0)); fur(M.scarf, MD, 0, 0, 0, 0);
      }
    }

    function drawFoe(e, col, lift) {
      const t = e.t;
      switch (e.kind) {
        case 'scut': mset(MA, e.x, e.y + Math.abs(Math.sin(t * 9 + e.ph)) * 0.07, e.z, e.face + Math.PI / 2, 0, Math.sin(t * 9 + e.ph) * 0.07, 1.2); dr(M.scut, MA, col.scut, lift, 1, false, 0.35); sh(e.x, e.y + 0.3, e.z, 0.8); break;
        case 'thorn': mset(MA, e.x, e.y + Math.abs(Math.sin(t * 6 + e.ph)) * 0.04, e.z, e.face, Math.sin(t * 6 + e.ph) * 0.04, 0, 1.12); dr(M.thornback, MA, col.thorn, lift); sh(e.x, e.y + 0.3, e.z, 0.95); break;
        case 'pot': {
          const st = e.stun > 0, peek = st ? 0.3 : 0.66 + Math.sin(t * 2.2 + e.ph) * 0.1;
          mset(MA, e.x + (st ? Math.sin(t * 60) * 0.04 : 0), e.y, e.z, e.face, 0, 0, 1.05); dr(M.pot, MA, null, lift);
          mset(MA, e.x, e.y + peek, e.z, e.face, 0, st ? Math.sin(t * 40) * 0.2 : 0, 1.05); dr(M.potHead, MA, col.pot, lift + 0.1);
          sh(e.x, e.y + 0.3, e.z, 1.05); break;
        }
        case 'bird': {
          const fl = Math.sin(t * 10 + e.ph) * 0.62;
          mset(MA, e.x, e.fy, e.z, e.face, Math.sin(t * 5) * 0.08, 0, 1.3); dr(M.bird, MA, col.bird, lift, 1, false, 0.2);
          mmul(MD, MA, mset(MB, 0, 0.05, 0.1, 0, 0, fl)); dr(M.wing, MD, col.bird, lift);
          mmul(MD, MA, mset(MB, 0, 0.05, -0.1, 0, 0, -fl, 1, 1, -1)); dr(M.wing, MD, col.bird, lift);
          sh(e.x, e.fy, e.z, 0.75); break;
        }
        case 'spit': {
          const pf = e.puff > 0 ? 1 - e.puff / 0.55 : 0, rc = e.cool > 2.7 ? (e.cool - 2.7) / 0.3 : 0;
          mset(MA, e.x, e.y, e.z, e.ph, 0, 0, 1.1); dr(M.spitBase, MA, null, lift);
          mset(MA, e.x, e.y + 1.0, e.z, e.face, 0.35 + rc * 0.5 - pf * 0.25, 0, 1.1 + pf * 0.28 - rc * 0.1); dr(M.spitHead, MA, col.spit, lift + 0.08);
          sh(e.x, e.y + 0.3, e.z, 0.9); break;
        }
      }
    }
    function drawWhirl(x, y, z, k, n, col, a, t) {
      for (let i = 0; i < n; i++) { const f = i / (n - 1), r = k * (0.55 + f * 1.25); mset(MA, x + Math.sin(t * 3 + i * 0.9) * 0.22 * k * f, y + f * 3.1 * k, z + Math.cos(t * 2.6 + i * 1.3) * 0.22 * k * f, t * (7 - f * 3) + i, 0, 0, r, k * 0.9, r); dr(M.whirl, MA, col, 0.25, a * (1 - f * 0.45)); }
    }
    function drawBoss() {
      const b = g.boss, K = b.K, t = g.t, vul = b.st === 'vuln', dead = b.st === 'dead', white = b.flash > 0.55, col = white ? '#ffffff' : K.col, em = white ? 1 : g.th.lift * 0.5;
      const tired = vul ? Math.sin(t * 5) * 0.05 : 0, wind = (b.warn || (b.tele && !b.tele.lock)) ? 1 : 0;
      if (dead && b.t > 2.2) return;
      const sc = dead ? Math.max(0.05, 1 - b.t / 2.4) : 1;
      if (b.kind === 'crab') {
        mset(MR, b.x, b.y + (vul ? -0.25 : Math.abs(Math.sin(t * 6)) * 0.14), b.z, b.face, 0, tired + (dead ? b.t * 3 : 0), 4.1 * sc); dr(M.scut, MR, col, em, 1, false, 0.4);
        mmul(MD, MR, mset(MB, -0.06, 0.6, 0, 0.4, 0, 0, 0.34)); dr(M.crown, MD, null, white ? 1 : 0.1);
        for (let sg = 1; sg >= -1; sg -= 2) {
          const raise = vul ? -0.25 : 0.35 + wind * 0.5 + Math.sin(t * 3 + sg) * 0.12, snap = vul ? 0 : Math.max(0, Math.sin(t * (wind ? 16 : 5) + sg)) * 0.25;
          mmul(MD, MR, mset(MB, 0.3, 0.36, sg * 0.56, sg * (0.75 - snap), raise, 0, 0.4)); dr(M.claw, MD, col, em, 1, false, 0.4);
        }
      } else if (b.kind === 'gull') {
        const fl = vul ? 0.5 + Math.sin(t * 2) * 0.06 : Math.sin(b.wing) * 0.6;
        mset(MR, b.x, b.y + (vul ? 1.0 : 1.5 + Math.sin(t * 2.2) * 0.3), b.z, b.face, vul ? -0.2 : 0.1, tired * 2 + (dead ? b.t * 4 : 0), 4.4 * sc); dr(M.bird, MR, col, em, 1, false, 0.25);
        mmul(MD, MR, mset(MB, 0, 0.05, 0.1, 0, 0, fl)); dr(M.wing, MD, col, em);
        mmul(MD, MR, mset(MB, 0, 0.05, -0.1, 0, 0, -fl, 1, 1, -1)); dr(M.wing, MD, col, em);
        mmul(MD, MR, mset(MB, 0.38, 0.3, 0, 0, 0, vul ? 0.5 : 0.08, 0.62)); dr(M.hat, MD, null, white ? 1 : 0);
      } else {
        const fl = vul ? 0.9 : Math.sin(b.wing * 0.7) * 0.5 - 0.1;
        mset(MR, b.x, b.y + (vul ? 0 : Math.sin(t * 1.8) * 0.25), b.z, b.face, 0, tired * 1.5 + (dead ? b.t * 3 : 0), 1.02 * sc); dr(M.owl, MR, white ? '#ffffff' : null, white ? 1 : g.th.lift * 0.6);
        if (!vul && !dead) dr(M.owlEyes, MR, '#ffc24a', 1);
        for (let sg = 1; sg >= -1; sg -= 2) { mmul(MD, MR, mset(MB, -0.1, 2.2, sg * 1.05, 0, 0, sg * fl, 3.3, 3.3, sg * 3.3)); dr(M.wing, MD, white ? '#ffffff' : '#57495f', em); }
      }
      sh(b.x, b.y + 0.5, b.z, b.r * 1.15);
    }
    function drawChaser(L, t) {
      const ch = L.chase; if (!ch || !ch.on || g.inBonus) return;
      const cx = L.start.x, cy = Math.max(WATER, p.last ? p.last.y : p.y), z = ch.z, th = g.th;
      if (ch.kind === 'whirl') { drawWhirl(cx, WATER - 0.5, z, 3.3, 9, '#ecd3bd', 0.6, t); drawWhirl(cx - 7, WATER - 0.5, z - 2, 1.6, 6, '#ecd3bd', 0.5, t + 2); drawWhirl(cx + 7, WATER - 0.5, z - 1.5, 1.7, 6, '#ecd3bd', 0.5, t + 4); }
      else if (ch.kind === 'wave') { mset(MA, cx, WATER - 0.3, z, 0, 0, 0, 90, (cy + 4.5) / 4.7 * (1 + Math.sin(t * 3) * 0.03), 1.7); dr(M.kwave, MA, th.foam, 0.18, 0.96, false, 0.7); mset(MA, cx, WATER - 0.3, z - 2.6, 0, 0, 0, 90, (cy + 2.5) / 4.7, 2.2); dr(M.kwave, MA, th.shallow, 0.1, 0.9, false, 0.5); }
      else if (ch.kind === 'bats') {
        for (let i = 0; i < 14; i++) {
          const ox = Math.sin(i * 12.9898) * 5.2, oy = 1.2 + (i % 5) * 0.75 + Math.sin(t * 3 + i) * 0.5, oz = -(i % 4) * 1.5 + Math.sin(t * 2 + i * 2) * 0.8 + 0.8, fl = Math.sin(t * 16 + i * 1.7) * 0.7;
          mset(MA, cx + ox + Math.sin(t * 1.3 + i) * 0.8, cy + oy, z + oz, Math.PI / 2 + Math.sin(t * 2 + i) * 0.3, 0, 0, 0.95); dr(M.bird, MA, '#2b2438', 0.15);
          mmul(MD, MA, mset(MB, 0, 0.05, 0.1, 0, 0, fl)); dr(M.wing, MD, '#3a3150', 0.15);
          mmul(MD, MA, mset(MB, 0, 0.05, -0.1, 0, 0, -fl, 1, 1, -1)); dr(M.wing, MD, '#3a3150', 0.15);
        }
      } else { for (let i = -1; i <= 1; i++) drawWhirl(cx + i * 9, WATER - 0.5, z - Math.abs(i) * 1.5, 4.2, 8, '#1c222e', 0.62, t + i * 3); if (g.flash > 0.3) { mset(MA, cx + Math.sin(t * 50) * 6, WATER, z, 0, 0, 0, 1.5, 34, 1.5); dr(M.bolt, MA, '#dfe9ff', 1, 0.9, true); } }
    }

    function draw3D() {
      const L = g.L, th = g.th, t = g.t, col = FCOL[L.thKey] || FCOL.salt, lift = th.lift * 0.5, play = g.mode !== 'map' && g.mode !== 'title' && g.mode !== 'ending';
      camPose();
      if (!G3.begin({ eye, target: tgt, fov: cam.fov, near: 0.4, far: 820, sun: th.sun, sunCol: th.sunCol, amb: th.amb, sky: th.sky, fog: th.fog, fogNear: th.fogNear, fogFar: th.fogFar, time: t, res: g.res3 })) return false;
      shN = 0;
      const sgy = shadowY();
      sh(p.x, p.y + 0.4, p.z, 0.62);
      // sky
      SU.uZen = th.zen; SU.uHor = th.hor; SU.uCloudA = th.cloudA; SU.uCloudB = th.cloudB;
      const sl = Math.hypot(th.sun[0], th.sun[1], th.sun[2]); SU.uSunDir[0] = th.sun[0] / sl; SU.uSunDir[1] = th.sun[1] / sl; SU.uSunDir[2] = th.sun[2] / sl;
      SU.uSkyP[0] = th.cov; SU.uSkyP[1] = th.stars; SU.uSkyP[2] = g.flash; SU.uSkyP[3] = th.sunSize;
      G3.drawWith(SKY, M.dome, mset(MA, eye[0], eye[1], eye[2], 0, 0, 0, 640), SO);

      // things that stand on the world (their shadows are gathered for the ground)
      const X = cam.x, Z = cam.z, near = (o, r) => Math.abs(o.x - X) < (r || 62) && o.z - Z < 34 && Z - o.z < (r || 62) + 40;
      for (const o of L.blocks) {
        if (o.kind === 'ground' || !near(o, 80)) continue;
        if (o.kind === 'mover') { mset(MA, o.x, o.y, o.z, 0, 0, 0, o.w, 1.5, o.d); dr(M.raft, MA, null, lift); }
        else if (o.kind === 'lift') { mset(MA, o.x, o.y, o.z, 0, 0, 0, o.w, 1.3, o.d); dr(M.lift, MA, null, lift); }
        else if (o.kind === 'faller') { if (o.y < WATER - 6) continue; const sk = o.touch && !o.gone ? 0.06 : 0; mset(MA, o.x + Math.sin(t * 70) * sk, o.y, o.z + Math.cos(t * 63) * sk, 0, 0, 0, o.w, 1.5, o.d); dr(M.crust, MA, th.side[0], lift); }
        else if (o.kind === 'bounce') { mset(MA, o.x, o.y - o.touch * 0.25, o.z, 0, 0, 0, o.w / 1.12, 1.7 * (1 - o.touch * 0.25), o.d / 1.12); dr(M.drum, MA, th.accent, lift + 0.1); }
      }
      for (const c of L.cps) {
        if (!near(c)) continue;
        mset(MA, c.x, c.y, c.z, 0.4, 0, 0, 1); dr(M.cairn, MA, null, lift);
        c.t = c.got ? Math.min(1, (c.t || 0) + 0.04) : 0;
        mset(MA, c.x, c.y + 1.5 + c.t * 1.25, c.z, 0.3 + Math.sin(t * 3 + c.x) * 0.25, 0, 0, 1); dr(M.pennant, MA, c.got ? C.good : '#9a8f84', c.got ? 0.5 : lift);
      }
      for (const bw of L.burrows) if (near(bw)) { mset(MA, bw.x, bw.y, bw.z, 0, 0, 0, 1); dr(M.burrow, MA, null, lift); }
      if (L.goal && near(L.goal)) { const q = L.goal; mset(MA, q.x + (q.dx || 0) * 2.4, q.y, q.z + (q.dz || 0) * 2.4, 0, 0, 0, 1); dr(M.lantern, MA, null, lift); dr(M.lamp, MA, C.gold, 1); }
      for (const pd of L.pods) {
        if (pd.broken || !near(pd)) continue;
        const wb = pd.wob > 0 ? Math.sin(pd.wob * 30) * 0.12 * pd.wob : 0, fl = pd.kind === 'float' ? Math.sin(t * 1.6 + pd.ph) * 0.14 : 0;
        mset(MA, pd.x, pd.y + fl, pd.z, pd.ph * 1.3, wb, wb * 0.6, 1, 1 + Math.sin(t * 2 + pd.ph) * 0.02, 1);
        dr(pd.kind === 'husk' ? M.husk : pd.kind === 'stone' ? M.stone : M.float, MA, null, lift);
        if (pd.kind === 'float') sh(pd.x, pd.y, pd.z, 0.7);
      }
      for (const k of L.puffs) { if (k.got || !near(k, 48)) continue; mset(MA, k.x, k.y + Math.sin(t * 2.6 + k.ph * 0.8) * 0.12, k.z, t * 1.6 + k.ph, 0, 0, 1); dr(M.puff, MA, null, 0.45); }
      for (const o of L.opals) {
        if (!o || o.hidden || o.got || !near(o)) continue;
        mset(MA, o.x, o.y + Math.sin(t * 2 + o.idx) * 0.15, o.z, t * 1.8, 0, 0, 1.15); dr(M.opal, MA, C.opal, 0.5, 1, false, 1);
      }
      for (const h of L.heals) if (!h.got && near(h)) { mset(MA, h.x, h.y + Math.sin(t * 2.4) * 0.1, h.z, t * 1.4, 0, 0, 1.2); dr(M.nectar, MA, null, 0.4, 1, false, 0.8); }
      for (const h of L.haz) {
        if (h.kind === 'gust' || !near(h)) continue;
        if (h.kind === 'thorn') { mset(MA, h.x, h.y, h.z, h.ph, 0, 0, 1.05); dr(M.thorn, MA, null, lift); }
        else if (h.kind === 'geyser') { mset(MA, h.x, h.y, h.z, 0, 0, 0, 1); dr(M.vent, MA, null, lift); }
        else if (h.kind === 'roller') { mmul(MD, mset(MA, h.x, h.y + 0.72, h.z, Math.atan2(h.az, h.ax), -h.rot, 0, 1), mset(MB, 0, -0.72, 0)); dr(M.roller, MD, null, lift); sh(h.x, h.y + 0.4, h.z, 1.5); }
        else if (h.kind === 'arch') {
          const yaw = Math.atan2(h.ax, -h.az);
          mset(MA, h.x, h.y, h.z, yaw, 0, 0, h.half * 2 + 0.2, 1, 1); dr(M.archBar, MA, null, lift);
          for (let sg = 1; sg >= -1; sg -= 2) { mset(MA, h.x - h.az * sg * (h.half + 0.3), BOTTOM, h.z + h.ax * sg * (h.half + 0.3), yaw, 0, 0, 1, (h.y + 2.6 - BOTTOM) / 2.6, 1); dr(M.archPost, MA, null, lift); }
        }
      }
      for (const e of L.foes) if (!e.dead && e.kind !== 'whirl' && near(e)) drawFoe(e, col, lift);
      for (const s of g.seeds) { mset(MA, s.x, s.y, s.z, s.t * 9, s.t * 7, 0, 1); dr(M.seed, MA, null, 0.3); sh(s.tx, s.ty + 0.2, s.tz, 0.9); }
      if (g.boss) drawBoss();
      if (g.mode === 'map' || g.mode === 'title' || g.mode === 'ending') drawNodes(L, t);
      if (L.chase && L.chase.kind === 'bats') drawChaser(L, t);
      if (g.mode === 'mates') { mset(MA, p.x, p.y, p.z, 0.3, 0, 0, 1); dr(M.pedestal, MA, unlocked(ANIMALS[g.mateSel]) ? ANIMALS[g.mateSel].scarf : '#5c5a62', lift); }
      drawHero();

      // the land itself
      GU.uShN = shN; GU.uDeep = th.deep; GU.uShallow = th.shallow; GU.uSpeck = th.speck; GU.uWat[0] = WATER; GU.uWat[1] = th.speckAmt; GU.uWat[2] = th.cloudSh; GU.uWat[3] = th === THEMES.karri ? 0.55 : 0;
      G3.drawWith(GROUND, WM.ground, null, GO);
      dr(WM.decor, null, null, lift * 0.6);
      FLU.uFol[0] = th.shim; FLU.uFol[1] = 0.55; FLU.uFol[2] = th.lift; G3.drawWith(FOLIAGE, WM.foliage, null, FLO);
      dr(WM.glow, null, null, 1);

      // water, then everything see-through
      WU.uDeep = th.deep; WU.uShallow = th.shallow; WU.uFoam = th.foam; WU.uHor = th.refl; WU.uWP[0] = th.rough; WU.uWP[1] = th.mirror; WU.uWP[2] = th.glint; WU.uWP[3] = th.walpha; WU.uShoal = th.shoal || 7; WO.tex = WM.tex;
      G3.drawWith(WATERM, M.plane, mset(MA, eye[0], WATER, eye[2] - 200, 0, 0, 0, 520, 1, 520), WO);
      if (L.chase && L.chase.kind !== 'bats') drawChaser(L, t);
      if (th.mist > 0) { MU.uMist[0] = th.mist; MU.uMist[1] = 0.05; MU.uMist[2] = 0.25; G3.drawWith(MISTM, M.plane, mset(MA, eye[0], WATER + 0.7, eye[2] - 100, 0, 0, 0, 300, 1, 300), MO); MU.uMist[0] = th.mist * 0.7; MU.uMist[1] = 0.09; G3.drawWith(MISTM, M.plane, mset(MA, eye[0], WATER + 1.9, eye[2] - 100, 0, 0, 0, 300, 1, 300), MO); }
      if (L.pools.length) dr(WM.pool, null, th.accent, 1, 0.3 + Math.sin(t * 1.4) * 0.05, true);
      // the drop shadow wherever the ground shader cannot draw it
      if (sgy > -1e8 && g.mode !== 'dead' && g.mode !== 'mates' && p.bur <= 0) { const hgt = Math.max(0, p.y - sgy), k = clamp(1 - hgt / 12, 0.25, 1); mset(MA, p.x, sgy + 0.045, p.z, 0, 0, 0, 0.62 * (0.7 + 0.3 * k)); dr(M.shadow, MA, null, 1, shadowOnLand ? 0.16 : 0.42 * k); if (hgt > 0.5) { mset(MA, p.x, sgy + 0.05, p.z, 0, 0, 0, 0.74); dr(M.ring, MA, '#ffffff', 1, 0.3 * k); } }
      for (const e of L.foes) if (!e.dead && e.kind === 'whirl' && near(e)) drawWhirl(e.x, e.y, e.z, 1, 6, col.whirl, 0.55, t + e.ph);
      for (const h of L.haz) {
        if (!near(h)) continue;
        if (h.kind === 'geyser') {
          if (h.on) { const f = (t + h.ph) % h.per, k = Math.min(1, f * 8) * Math.min(1, (1.15 - f) * 6); mset(MA, h.x, h.y + 0.2, h.z, t * 5, 0, 0, 1.25, 4.3 * k, 1.25); dr(M.jet, MA, th.foam, 0.7, 0.75); }
          else if (h.warn) { mset(MA, h.x, h.y + 0.3, h.z, 0, 0, 0, 0.7 + Math.sin(t * 30) * 0.1); dr(M.disc, MA, th.foam, 1, 0.45); }
        } else if (h.kind === 'bolt') {
          if (h.warn) { const k = 1 - ((h.per - h.f) / 1.15); mset(MA, h.x, h.y + 0.06, h.z, 0, 0, 0, 1.9); dr(M.disc, MA, '#dfe9ff', 1, 0.12 + 0.25 * k); mset(MA, h.x, h.y + 0.08, h.z, 0, 0, 0, 1.9 * (2 - k)); dr(M.ring, MA, '#dfe9ff', 1, 0.7); }
          if (h.on) { mset(MA, h.x + Math.sin(t * 90) * 0.2, h.y, h.z, t * 40, 0, 0, 1.6, 40, 1.6); dr(M.bolt, MA, '#eaf1ff', 1, 1, true); }
        }
      }
      if (p.spin > 0.02 && p.bur <= 0 && g.mode !== 'mates') { const k = p.spin / A.whipT, w = A.whip; mset(MA, p.x, p.y + 0.42, p.z, -g.t * 30, 0, 0, 1.75 + w - k * 0.3); dr(M.swish, MA, '#ffffff', 1, 0.55 * k, true); mset(MA, p.x, p.y + 0.6, p.z, -g.t * 30 + 2.4, 0, 0, 1.4 + w * 0.8); dr(M.swish, MA, A.scarf, 1, 0.4 * k, true); if (A.guard) { mset(MA, p.x, p.y + 0.25, p.z, g.t * 22, 0, 0, 2.2 - k * 0.2); dr(M.swish, MA, '#e8d6a4', 1, 0.3 * k, true); } }
      if (g.ringFx) { const k = g.ringFx.t / 0.5; mset(MA, g.ringFx.x, g.ringFx.y, g.ringFx.z, 0, 0, 0, (0.6 + k * 3.2) * (g.ringFx.k || 1)); dr(M.ring, MA, '#ffffff', 1, 0.8 * (1 - k), true); }
      if (g.boss) drawZones(L, t);
      if (L.lighthouse && L.lighthouse[4]) {
        const lh = L.lighthouse, k = lh[3] || 1;
        for (let i = 0; i < 2; i++) { const a = t * 0.5 + i * Math.PI, len = 80 * k; mset(MA, lh[0] - Math.sin(a) * len, lh[1] + 18.5 * k, lh[2] + Math.cos(a) * len, a, 0, -Math.PI / 2, 9 * k, len, 9 * k); dr(M.bolt, MA, '#ffe9a8', 1, 0.16 * (0.3 + 0.7 * Math.abs(Math.sin(a))), true); }
      }
      return true;
    }
    let shadowOnLand = false;
    function shadowY() {
      let y = -1e9; shadowOnLand = false;
      for (const o of g.L.blocks) { if (o.gone || o.y > p.y + 0.3 || o.y <= y) continue; if (Math.abs(p.x - o.x) < o.w / 2 + 0.1 && Math.abs(p.z - o.z) < o.d / 2 + 0.1) { y = o.y; shadowOnLand = o.kind === 'ground'; } }
      return y < -1e8 ? WATER : y;
    }
    function drawZones(L, t) {
      const b = g.boss, A = L.arena, R = A.r, y = A.y, pulse = 0.5 + 0.5 * Math.sin(t * 16);
      if (b.warn) {
        const w = b.warn, x = w.ax === 'x', hi = w.y0 > 0.5;
        mset(MA, x ? A.x - w.dir * (R + 0.2) : A.x, y + 0.07, x ? A.z : A.z - w.dir * (R + 0.2), 0, 0, 0, x ? 1 : R, 1, x ? R : 1); dr(M.plane, MA, hi ? '#9fd8ff' : '#ffb35a', 1, 0.35 + 0.4 * pulse);
        for (let i = 1; i <= 4; i++) { const f = ((t * 1.6 + i / 4) % 1), q = -R + f * R * 2; mset(MA, x ? A.x + w.dir * q : A.x, y + 0.06, x ? A.z : A.z + w.dir * q, 0, 0, 0, x ? 0.16 : R, 1, x ? R : 0.16); dr(M.plane, MA, hi ? '#9fd8ff' : '#ffb35a', 1, 0.2 * (1 - f)); }
      }
      if (b.tele) { const q = b.tele; mset(MA, q.x, y + 0.06, q.z, 0, 0, 0, q.r); dr(M.disc, MA, '#ff6a5a', 1, 0.2 + 0.2 * pulse); mset(MA, q.x, y + 0.08, q.z, 0, 0, 0, q.r); dr(M.ring, MA, '#ff6a5a', 1, 0.9); }
      for (const zn of g.zones) {
        if (zn.type === 'bar') {
          const x = zn.ax === 'x', hi = zn.y0 > 0.5, yaw = x ? (zn.dir > 0 ? 0 : Math.PI) : (zn.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
          mset(MA, x ? A.x + zn.dir * zn.pos : A.x, y + zn.y0, x ? A.z : A.z + zn.dir * zn.pos, yaw, 0, 0, 1.3, zn.y1 - zn.y0, R * 2);
          dr(M.wave, MA, hi ? '#8db4dc' : (b.kind === 'owl' ? '#8a7aa0' : '#ecd3a8'), hi ? 0.32 : 0.2, hi ? 0.55 : 0.95);
          if (hi) { mset(MA, x ? A.x + zn.dir * zn.pos : A.x, y + 0.05, x ? A.z : A.z + zn.dir * zn.pos, 0, 0, 0, x ? 0.5 : R, 1, x ? R : 0.5); dr(M.plane, MA, '#000000', 1, 0.25); }
        } else if (zn.type === 'circle') {
          const k = 1 - zn.t / zn.t0;
          mset(MA, zn.x, y + 0.06, zn.z, 0, 0, 0, zn.r); dr(M.disc, MA, '#ff6a5a', 1, 0.16 + 0.3 * k);
          mset(MA, zn.x, y + 0.08, zn.z, 0, 0, 0, zn.r * (2 - k)); dr(M.ring, MA, '#ff6a5a', 1, 0.85);
          mset(MA, lerp(zn.sx, zn.x, k), lerp(zn.sy, y, k) + Math.sin(k * Math.PI) * 5, lerp(zn.sz, zn.z, k), t * 8, t * 6, 0, 2.2); dr(M.seed, MA, null, 0.3);
        } else if (zn.type === 'ring' && zn.r > 0) {
          const fade = clamp((R + 3 - zn.r) / 4, 0, 1), thin = zn.r > 7 ? M.ringThin : M.ring, kk = zn.r > 7 ? 1.03 : 1.08;
          mset(MA, zn.x, y + 0.07, zn.z, 0, 0, 0, zn.r * kk); dr(thin, MA, '#ffe9c4', 1, 0.8 * fade);
          mset(MA, zn.x, y + 0.3, zn.z, 0, 0, 0, zn.r * kk * 0.985); dr(thin, MA, '#ffe9c4', 1, 0.3 * fade);
        }
      }
    }
    function drawNodes(L, t) {
      for (let i = 0; i < L.nodes.length; i++) {
        const n = L.nodes[i], s = STAGES[i], open = isOpen(i), dn = done(i), boss = s.kind === 'boss', k = boss ? 1.25 : 0.9, cur = i === g.node && !g.walk;
        mset(MA, n.x, n.y + 0.05, n.z, 0, 0, 0, k * (cur ? 1.15 + Math.sin(t * 5) * 0.08 : 1)); dr(M.ring, MA, dn ? C.gold : open ? '#ffffff' : '#6c6a70', dn || open ? 0.9 : 0.2, open ? 0.95 : 0.6);
        mset(MA, n.x, n.y + 0.04, n.z, 0, 0, 0, k * 0.8); dr(M.disc, MA, dn ? '#8a6a2c' : open ? '#d8d2c4' : '#4a4850', 0.5, 0.55);
        mset(MA, n.x + 1.25, n.y, n.z - 0.9, i, 0, 0, boss ? 0.85 : 0.6);
        if (s.id === 'E') { dr(M.lantern, MA, null, 0); if (dn) dr(M.lamp, MA, C.gold, 1); }
        else { dr(M.cairn, MA, null, 0); if (dn) { mset(MA, n.x + 1.25, n.y + (boss ? 2.3 : 1.65), n.z - 0.9, 0.3 + Math.sin(t * 3 + i) * 0.25, 0, 0, boss ? 0.85 : 0.6); dr(M.pennant, MA, boss ? C.heart : C.good, 0.5); } }
      }
    }

    /* ---------- drawing: everything flat that goes over the world ---------- */
    const keysMode = () => !!(AG.settings && AG.settings.prompts === 'keys');
    const KEYN = { A: 'Space', B: 'X', X: 'C', Y: 'V', 'D-pad': '2', stick: 'Arrows' }, BCOL = { A: '#7ecb6a', B: '#e9656d', X: '#6aa8ea', Y: '#f0c257' };
    function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
    function panel(c, x, y, w, h, r, a) { rr(c, x, y, w, h, r === undefined ? 18 : r); c.fillStyle = a ? 'rgba(13,17,24,' + a + ')' : C.ink; c.fill(); c.strokeStyle = C.line; c.lineWidth = 2; c.stroke(); }
    /* a button prompt; returns its width */
    function btn(c, name, x, y, s) {
      s = s || 20;
      if (keysMode() || !BCOL[name]) {
        const label = keysMode() ? (KEYN[name] || name) : name === 'stick' ? 'LS' : name; c.font = '700 ' + Math.round(s * 1.05) + 'px sans-serif';
        gfx.text(c, label, 0, -999, s * 1.05, '#fff', 'left', 'ui', 700); const w = Math.max(s * 2, c.measureText(label).width + s);
        rr(c, x, y - s, w, s * 2, 8); c.fillStyle = 'rgba(255,255,255,0.12)'; c.fill(); c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2; c.stroke();
        gfx.text(c, label, x + w / 2, y + 1, s * 1.05, '#fff', 'center', 'ui', 700); return w;
      }
      c.beginPath(); c.arc(x + s, y, s, 0, TAU); c.fillStyle = 'rgba(13,17,24,0.9)'; c.fill(); c.strokeStyle = BCOL[name]; c.lineWidth = 3; c.stroke();
      gfx.text(c, name, x + s, y + 1, s * 1.15, BCOL[name], 'center', 'ui', 700); return s * 2;
    }
    function hint(c, x, y, pairs, size, align) {
      const s = size || 26; let w = 0;
      for (const q of pairs) { gfx.text(c, q[1], 0, -999, s, '#fff', 'left', 'ui', 600); w += c.measureText(q[1]).width + s * 1.9 + 46; }
      let cx = align === 'left' ? x : align === 'right' ? x - w + 46 : x - (w - 46) / 2;
      for (const q of pairs) { const bw = btn(c, q[0], cx, y, s * 0.72); gfx.text(c, q[1], cx + bw + 12, y + 1, s, C.text, 'left', 'ui', 600); cx += bw + 12 + c.measureText(q[1]).width + 34; }
    }
    function heart(c, x, y, s, on) { c.beginPath(); c.moveTo(x, y + s * 0.85); c.bezierCurveTo(x - s * 1.5, y - s * 0.2, x - s * 0.7, y - s * 1.15, x, y - s * 0.35); c.bezierCurveTo(x + s * 0.7, y - s * 1.15, x + s * 1.5, y - s * 0.2, x, y + s * 0.85); c.fillStyle = on ? C.heart : 'rgba(255,255,255,0.12)'; c.fill(); if (on) { c.beginPath(); c.arc(x - s * 0.42, y - s * 0.38, s * 0.2, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill(); } }
    function leafI(c, x, y, s, col, on) {
      c.save(); c.translate(x, y); c.rotate(-0.6); c.beginPath(); c.moveTo(-s, 0); c.quadraticCurveTo(0, -s * 0.95, s, 0); c.quadraticCurveTo(0, s * 0.95, -s, 0);
      if (on) { c.fillStyle = col; c.fill(); c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = Math.max(1.5, s * 0.08); c.beginPath(); c.moveTo(-s * 0.9, 0); c.lineTo(s * 0.8, 0); c.stroke(); }
      else { c.fillStyle = 'rgba(255,255,255,0.07)'; c.fill(); c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 2; c.stroke(); }
      c.restore();
    }
    function opalI(c, x, y, s, on, ghost) {
      c.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU - Math.PI / 2; if (i) c.lineTo(x + Math.cos(a) * s * 0.86, y + Math.sin(a) * s); else c.moveTo(x + Math.cos(a) * s * 0.86, y + Math.sin(a) * s); } c.closePath();
      if (on) { c.fillStyle = C.opal; c.globalAlpha *= ghost ? 0.55 : 1; c.fill(); c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s * 0.74, y - s * 0.5); c.lineTo(x, y); c.closePath(); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill(); c.beginPath(); c.moveTo(x, y + s); c.lineTo(x - s * 0.74, y + s * 0.5); c.lineTo(x, y); c.closePath(); c.fillStyle = 'rgba(243,166,208,0.55)'; c.fill(); if (ghost) c.globalAlpha /= 0.55; }
      else { c.fillStyle = 'rgba(255,255,255,0.07)'; c.fill(); c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 2; c.stroke(); }
    }
    function puffI(c, x, y, s) { c.fillStyle = '#f1c552'; c.beginPath(); c.arc(x, y, s * 0.72, 0, TAU); c.fill(); c.fillStyle = '#ffe7a0'; for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; c.beginPath(); c.arc(x + Math.cos(a) * s * 0.74, y + Math.sin(a) * s * 0.74, s * 0.27, 0, TAU); c.fill(); } }
    function faceI(c, x, y, s) {
      for (const q of [-1, 1]) { c.fillStyle = FUR_D; c.beginPath(); c.ellipse(x + q * s * 0.7, y - s * 0.78, s * 0.3, s * 0.4, q * 0.35, 0, TAU); c.fill(); c.fillStyle = PINK; c.beginPath(); c.ellipse(x + q * s * 0.7, y - s * 0.74, s * 0.15, s * 0.24, q * 0.35, 0, TAU); c.fill(); }
      c.fillStyle = FUR; c.beginPath(); c.ellipse(x, y, s * 1.04, s * 0.94, 0, 0, TAU); c.fill();
      c.fillStyle = CREAM; c.beginPath(); c.ellipse(x, y + s * 0.4, s * 0.66, s * 0.44, 0, 0, TAU); c.fill();
      c.fillStyle = NOSE; c.beginPath(); c.ellipse(x, y + s * 0.16, s * 0.2, s * 0.13, 0, 0, TAU); c.fill();
      for (const q of [-1, 1]) { c.beginPath(); c.ellipse(x + q * s * 0.46, y - s * 0.2, s * 0.11, s * 0.15, 0, 0, TAU); c.fill(); }
      c.strokeStyle = NOSE; c.lineWidth = Math.max(1.5, s * 0.08); c.lineCap = 'round'; c.beginPath(); c.arc(x, y + s * 0.2, s * 0.44, 0.5, Math.PI - 0.5); c.stroke();
    }
    /* a small portrait of each trail mate, for the lives counter and the lists */
    const E2 = (c, x, y, rx, ry, col, rot) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, rot || 0, 0, TAU); c.fill(); };
    function headI(c, key, x, y, s) {
      const eyes = (dx, dy, r) => { for (const q of [-1, 1]) { E2(c, x + q * s * dx, y + s * dy, s * r, s * r * 1.3, NOSE); E2(c, x + q * s * dx + s * r * 0.3, y + s * dy - s * r * 0.45, s * r * 0.36, s * r * 0.36, 'rgba(255,255,255,0.85)'); } };
      if (key === 'wombat') {
        for (const q of [-1, 1]) { E2(c, x + q * s * 0.74, y - s * 0.66, s * 0.26, s * 0.26, '#5f5248'); E2(c, x + q * s * 0.74, y - s * 0.64, s * 0.13, s * 0.13, PINK); }
        E2(c, x, y, s * 1.12, s * 0.92, '#8d7c6c'); E2(c, x, y + s * 0.34, s * 0.62, s * 0.46, '#b9ab9a'); E2(c, x, y + s * 0.2, s * 0.36, s * 0.21, NOSE); eyes(0.52, -0.22, 0.09);
      } else if (key === 'echidna') {
        for (let i = -4; i <= 4; i++) { const a = -Math.PI / 2 + i * 0.36, cx = Math.cos(a), sy = Math.sin(a); c.fillStyle = i % 2 ? '#e8d6a4' : '#cdb987'; c.beginPath(); c.moveTo(x + cx * s * 0.5 - sy * s * 0.17, y + sy * s * 0.5 + cx * s * 0.17); c.lineTo(x + cx * s * 0.5 + sy * s * 0.17, y + sy * s * 0.5 - cx * s * 0.17); c.lineTo(x + cx * s * 1.3, y - s * 0.05 + sy * s * 1.25); c.closePath(); c.fill(); }
        E2(c, x, y, s * 0.86, s * 0.74, '#5a4435'); E2(c, x, y + s * 0.62, s * 0.2, s * 0.52, '#77604e'); E2(c, x, y + s * 1.08, s * 0.11, s * 0.09, NOSE); eyes(0.4, -0.1, 0.09);
      } else if (key === 'platypus') {
        E2(c, x, y - s * 0.18, s * 0.98, s * 0.8, '#6d4d39'); E2(c, x, y + s * 0.5, s * 0.86, s * 0.4, '#46515c'); E2(c, x, y + s * 0.22, s * 0.74, s * 0.16, '#5a6672');
        for (const q of [-1, 1]) E2(c, x + q * s * 0.2, y + s * 0.46, s * 0.06, s * 0.04, '#1c2228');
        eyes(0.46, -0.3, 0.09);
      } else if (key === 'emu') {
        c.fillStyle = '#62717d'; c.beginPath(); c.moveTo(x - s * 0.2, y + s * 0.2); c.lineTo(x + s * 0.2, y + s * 0.2); c.lineTo(x + s * 0.3, y + s * 1.05); c.lineTo(x - s * 0.3, y + s * 1.05); c.closePath(); c.fill();
        c.fillStyle = '#4a3e35'; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(x + i * s * 0.2 - s * 0.11, y - s * 0.6); c.lineTo(x + i * s * 0.2 + s * 0.11, y - s * 0.6); c.lineTo(x + i * s * 0.3, y - s * 1.15); c.closePath(); c.fill(); }
        E2(c, x, y - s * 0.2, s * 0.7, s * 0.66, '#7396b3'); c.fillStyle = '#4a3e35'; c.beginPath(); c.ellipse(x, y - s * 0.34, s * 0.69, s * 0.52, 0, Math.PI, TAU); c.fill();
        c.fillStyle = '#38322e'; c.beginPath(); c.moveTo(x - s * 0.22, y + s * 0.02); c.lineTo(x + s * 0.22, y + s * 0.02); c.lineTo(x, y + s * 0.64); c.closePath(); c.fill();
        for (const q of [-1, 1]) { E2(c, x + q * s * 0.4, y - s * 0.2, s * 0.18, s * 0.2, '#d68f2c'); E2(c, x + q * s * 0.4, y - s * 0.2, s * 0.09, s * 0.11, NOSE); }
      } else if (key === 'kangaroo') {
        for (const q of [-1, 1]) { E2(c, x + q * s * 0.5, y - s * 1.02, s * 0.22, s * 0.58, '#8b5a3a', q * 0.22); E2(c, x + q * s * 0.5, y - s * 0.98, s * 0.11, s * 0.4, PINK, q * 0.22); }
        E2(c, x, y - s * 0.12, s * 0.8, s * 0.78, '#b8794c'); E2(c, x, y + s * 0.42, s * 0.5, s * 0.54, '#d2a070'); E2(c, x, y + s * 0.76, s * 0.3, s * 0.2, '#ecd6b0'); E2(c, x, y + s * 0.5, s * 0.2, s * 0.13, NOSE); eyes(0.44, -0.22, 0.1);
      } else if (key === 'glider') {
        for (const q of [-1, 1]) { E2(c, x + q * s * 0.8, y - s * 0.62, s * 0.36, s * 0.5, '#3c3f47', q * 0.5); E2(c, x + q * s * 0.8, y - s * 0.6, s * 0.22, s * 0.34, '#e0a79d', q * 0.5); }
        E2(c, x, y, s * 1.02, s * 0.9, '#a2a9b2'); E2(c, x, y + s * 0.44, s * 0.62, s * 0.4, '#f1eadb'); E2(c, x, y - s * 0.42, s * 0.15, s * 0.5, '#3c3f47');
        E2(c, x, y + s * 0.2, s * 0.12, s * 0.09, '#d98f8f'); eyes(0.46, -0.06, 0.2);
      } else faceI(c, x, y, s);
    }
    function lockI(c, x, y, s, col) { c.strokeStyle = col; c.lineWidth = Math.max(2, s * 0.24); c.beginPath(); c.arc(x, y - s * 0.3, s * 0.48, Math.PI, TAU); c.stroke(); rr(c, x - s * 0.75, y - s * 0.3, s * 1.5, s * 1.2, s * 0.25); c.fillStyle = col; c.fill(); }
    function dropI(c, x, y, s, on) { c.beginPath(); c.moveTo(x, y - s * 1.3); c.bezierCurveTo(x + s * 1.3, y + s * 0.2, x + s * 0.8, y + s, x, y + s); c.bezierCurveTo(x - s * 0.8, y + s, x - s * 1.3, y + s * 0.2, x, y - s * 1.3); c.fillStyle = on ? '#6fb8f0' : 'rgba(255,255,255,0.14)'; c.fill(); }
    function statBar(c, x, y, label, v, col) {
      gfx.text(c, label.toUpperCase(), x, y + 1, 20, C.dim, 'left', 'ui', 700);
      for (let i = 0; i < 5; i++) { rr(c, x + 126 + i * 62, y - 9, 54, 18, 9); c.fillStyle = i < v ? col : 'rgba(255,255,255,0.1)'; c.fill(); }
    }

    /* ---------- trail mates: choosing who walks the trail ---------- */
    function matesOpen(from) {
      g.matesFrom = from; g.mateSel = Math.max(0, ANIMALS.indexOf(A)); g.walk = null; p.vx = p.vz = 0; sfx.select(); setMode('mates');
      if (!demo && (save.ms | 0) !== mateCount()) { save.ms = mateCount(); persist(); }
    }
    function updMates(dt, ctl) {
      p.vx = p.vz = 0; p.ground = g.L.blocks[0];
      const n = nav(ctl);
      if (n) { g.mateSel = (g.mateSel + n + ANIMALS.length) % ANIMALS.length; sfx.move(); p.fid = 0; p.fidT = 1.2; }
      g.locked = Math.max(0, (g.locked || 0) - dt);
      const d = ANIMALS[g.mateSel];
      if (ctl.hit.a && g.modeT > 0.25) {
        if (!unlocked(d)) { sfx.back(); g.locked = 1.4; return; }
        if (d !== A) { setAnimal(d.key); p.hearts = A.hearts; save.animal = d.key; persist(); sfx.power(); rumble(0.3, 0.5, 140); p.sqv = 7; parts.burst(p.x, p.y + 0.9, p.z, d.scarf, 22, 6, { colors: [d.scarf, '#fff', C.gold], life: 0.7, size: 0.14, add: true, g: -3 }); }
        else sfx.select();
        setMode(g.matesFrom);
      } else if (ctl.hit.b) { sfx.back(); setMode(g.matesFrom); }
    }
    function drawMates(c) {
      const sel = g.mateSel, d = ANIMALS[sel], open = unlocked(d), k = smooth(clamp(g.modeT / 0.3, 0, 1));
      c.save(); c.globalAlpha = k;
      let gr = c.createLinearGradient(0, 0, 700, 0); gr.addColorStop(0, 'rgba(10,13,20,0.88)'); gr.addColorStop(0.7, 'rgba(10,13,20,0.4)'); gr.addColorStop(1, 'rgba(10,13,20,0)'); c.fillStyle = gr; c.fillRect(0, 0, 700, H);
      gr = c.createLinearGradient(W - 760, 0, W, 0); gr.addColorStop(0, 'rgba(10,13,20,0)'); gr.addColorStop(0.35, 'rgba(10,13,20,0.4)'); gr.addColorStop(1, 'rgba(10,13,20,0.86)'); c.fillStyle = gr; c.fillRect(W - 760, 0, 760, H);
      gfx.text(c, 'TRAIL MATES', 88, 104, 68, C.text, 'left', 'display');
      gfx.text(c, mateCount() + ' of ' + ANIMALS.length + ' are with you. New mates join as you clear the trails.', 92, 158, 22, C.dim, 'left', 'ui', 500);
      for (let i = 0; i < ANIMALS.length; i++) {
        const a = ANIMALS[i], op = unlocked(a), on = i === sel, y = 248 + i * 98, x = 88 + (on ? 16 : 0);
        rr(c, x, y - 41, 450, 82, 41); c.fillStyle = on ? 'rgba(240,194,87,0.95)' : 'rgba(13,17,24,0.64)'; c.fill(); if (!on) { c.strokeStyle = C.line; c.lineWidth = 2; c.stroke(); }
        c.beginPath(); c.arc(x + 44, y, 33, 0, TAU); c.fillStyle = on ? 'rgba(27,22,16,0.78)' : 'rgba(255,255,255,0.07)'; c.fill();
        if (op) headI(c, a.key, x + 44, y + (a.key === 'kangaroo' ? 7 : a.key === 'emu' ? -1 : 2), a.key === 'kangaroo' || a.key === 'emu' ? 13 : 15); else lockI(c, x + 44, y + 1, 13, on ? C.gold : '#7b7982');
        gfx.text(c, op ? a.name : '?  ?  ?', x + 96, y - 11, 30, on ? '#1b1610' : op ? C.text : C.dim, 'left', 'ui', 700);
        gfx.text(c, op ? 'the ' + a.kind : 'joins after ' + a.at, x + 96, y + 20, 20, on ? '#4a3b16' : C.dim, 'left', 'ui', 600);
        if (a === A) { rr(c, x + 316, y - 15, 112, 30, 15); c.fillStyle = on ? 'rgba(27,22,16,0.86)' : a.scarf; c.fill(); gfx.text(c, 'CHOSEN', x + 372, y + 1, 16, on ? C.gold : '#10141c', 'center', 'ui', 700); }
      }
      const px = W - 620, py = 236;
      panel(c, px, py, 540, 580, 26, 0.82);
      c.fillStyle = open ? d.scarf : '#6c6a70'; c.fillRect(px + 38, py + 40, 6, 104);
      gfx.text(c, open ? 'THE ' + d.kind.toUpperCase() : 'NOT YET MET', px + 64, py + 54, 22, open ? d.scarf : C.dim, 'left', 'ui', 700);
      gfx.text(c, open ? d.name : '?  ?  ?', px + 62, py + 112, 76, open ? C.text : C.dim, 'left', 'display');
      if (open) {
        const ln = wrap(c, d.perk, 464, 25); for (let i = 0; i < ln.length; i++) gfx.text(c, ln[i], px + 40, py + 196 + i * 34, 25, C.text, 'left', 'ui', 500);
        const sy = py + 356;
        c.fillStyle = C.line; c.fillRect(px + 40, sy - 30, 460, 1);
        for (let i = 0; i < 4; i++) statBar(c, px + 40, sy + i * 40, STAT_NAMES[i], d.stats[i], d.scarf);
        gfx.text(c, 'HEARTS', px + 40, sy + 165, 20, C.dim, 'left', 'ui', 700); for (let i = 0; i < d.hearts; i++) heart(c, px + 184 + i * 44, sy + 164, 13, true);
      } else {
        const st = STAGES.find(q => q.id === d.at), ln = wrap(c, 'Someone new is waiting further along the trail. Clear ' + st.id + ', ' + st.name + ', and they will come along.', 464, 26);
        for (let i = 0; i < ln.length; i++) gfx.text(c, ln[i], px + 40, py + 200 + i * 36, 26, C.dim, 'left', 'ui', 500);
        lockI(c, px + 270, py + 420, 34, 'rgba(255,255,255,0.14)');
      }
      hint(c, W / 2, H - 54, open ? [['stick', 'Choose'], ['A', d === A ? 'Keep ' + d.name : 'Walk with ' + d.name], ['B', 'Back']] : [['stick', 'Choose'], ['B', 'Back']], 24);
      if (g.locked > 0) { c.globalAlpha = k * Math.min(1, g.locked * 2); panel(c, W / 2 - 230, H - 170, 460, 56, 28); gfx.text(c, 'Not met yet: clear ' + d.at + ' first', W / 2, H - 141, 24, C.text, 'center', 'ui', 600); }
      c.restore();
    }
    const fmtT = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };
    function wrap(c, str, maxW, size) { gfx.text(c, '', 0, -999, size, '#fff', 'left', 'ui', 600); const out = []; let line = ''; for (const w of str.split(' ')) { const tr = line ? line + ' ' + w : w; if (c.measureText(tr).width > maxW && line) { out.push(line); line = w; } else line = tr; } if (line) out.push(line); return out; }
    const LEAF_COL = [C.leafA, C.leafB, C.leafC];
    const leafNames = boss => ['Trail', boss ? 'Brave' : 'Forager', 'Swift'];

    function drawHud(c) {
      const L = g.L, def = L.def;
      // hearts, puffs, opals, lives
      panel(c, 40, 34, 520, 84);
      { const hn = A.hearts, big = hn <= 3; for (let i = 0; i < hn; i++) heart(c, (big ? 84 : 74) + i * (big ? 50 : 39), 78, big ? 19 : 15, i < p.hearts); }
      if (A.swim) dropI(c, 216, 56, 7, !g.swam);
      c.fillStyle = C.line; c.fillRect(232, 50, 2, 52);
      puffI(c, 268, 76, 18); gfx.text(c, String(g.puffs), 296, 78, 34, C.text, 'left', 'ui', 700);
      c.fillStyle = C.line; c.fillRect(362, 50, 2, 52);
      if (def.kind !== 'boss') for (let i = 0; i < 3; i++) { const o = L.opals[i]; opalI(c, 396 + i * 40, 76, 16, g.got[i] || (o && o.ghost), o && o.ghost && !g.got[i]); }
      else { headI(c, A.key, 398, 78, 16); gfx.text(c, 'x ' + g.lives, 428, 78, 30, C.text, 'left', 'ui', 700); }
      if (def.kind !== 'boss') { panel(c, 574, 34, 132, 84); headI(c, A.key, 612, 80, 16); gfx.text(c, 'x' + g.lives, 640, 78, 30, C.text, 'left', 'ui', 700); }
      // time and pods
      panel(c, W - 372, 34, 332, 84);
      const late = g.time > def.par;
      gfx.text(c, fmtT(g.time), W - 62, 66, 40, late ? C.dim : C.text, 'right', 'ui', 700);
      gfx.text(c, 'SWIFT ' + fmtT(def.par), W - 62, 100, 20, late ? C.dim : C.leafC, 'right', 'ui', 700);
      if (def.kind !== 'boss') { gfx.text(c, 'PODS', W - 348, 62, 20, C.dim, 'left', 'ui', 700); gfx.text(c, g.pods + ' / ' + L.podTotal, W - 348, 92, 32, g.pods >= L.podTotal ? C.good : C.text, 'left', 'ui', 700); }
      else { gfx.text(c, 'BRAVE', W - 348, 62, 20, C.dim, 'left', 'ui', 700); gfx.text(c, g.hits ? 'hit ' + g.hits : 'unhurt', W - 348, 92, 28, g.hits ? C.dim : C.good, 'left', 'ui', 700); }
      // a guardian's strength
      const b = g.boss;
      if (b && b.st !== 'intro') {
        panel(c, W / 2 - 300, 40, 600, 70);
        gfx.text(c, b.K.name.toUpperCase(), W / 2 - 274, 64, 22, C.text, 'left', 'ui', 700);
        gfx.text(c, b.st === 'vuln' ? 'TIRED' : 'PART ' + (b.phase + 1) + ' OF 3', W / 2 + 274, 64, 20, b.st === 'vuln' ? C.gold : C.dim, 'right', 'ui', 700);
        for (let i = 0; i < 6; i++) { rr(c, W / 2 - 274 + i * 92, 82, 86, 14, 6); c.fillStyle = i < b.hp ? (b.flash > 0.3 ? '#fff' : C.heart) : 'rgba(255,255,255,0.12)'; c.fill(); }
        let cue = null;
        if (b.warn) cue = b.warn.y0 > 0.5 ? ['B', 'Slide under it'] : ['A', 'Jump it'];
        else if (b.st === 'vuln') cue = ['X', 'Now! Spin or stomp'];
        else if (b.tele) cue = ['stick', 'Get clear'];
        if (cue && g.mode === 'play') { panel(c, W / 2 - 220, H - 190, 440, 64, 32); hint(c, W / 2, H - 158, [cue], 28); }
      }
      // what is behind you
      const ch = L.chase;
      if (ch && ch.on && !ch.done && !g.inBonus) {
        const gap = clamp((p.z - ch.z) / 20, 0, 1), dz = gap < 0.42;
        panel(c, W / 2 - 230, 44, 460, 56, 28);
        gfx.text(c, dz ? 'RUN!' : 'KEEP AHEAD', W / 2 - 200, 73, 22, dz ? C.bad : C.dim, 'left', 'ui', 700);
        rr(c, W / 2 - 40, 64, 240, 16, 8); c.fillStyle = 'rgba(255,255,255,0.12)'; c.fill();
        rr(c, W / 2 - 40, 64, Math.max(16, 240 * gap), 16, 8); c.fillStyle = dz ? C.bad : C.good; c.fill();
      }
      if (g.inBonus) { panel(c, W / 2 - 150, 44, 300, 52, 26); gfx.text(c, 'BONUS BURROW', W / 2, 71, 24, C.gold, 'center', 'ui', 700); }
      if (g.holdBack > 0.15) { panel(c, W / 2 - 210, H - 120, 420, 60, 30); gfx.text(c, 'Back to the map', W / 2 - 170, H - 89, 26, C.text, 'left', 'ui', 600); rr(c, W / 2 + 40, H - 98, 140, 16, 8); c.fillStyle = 'rgba(255,255,255,0.12)'; c.fill(); rr(c, W / 2 + 40, H - 98, 140 * clamp(g.holdBack / 1.1, 0.1, 1), 16, 8); c.fillStyle = C.gold; c.fill(); }
      // first lessons, on the first trail only
      if (g.si === 0 && g.mode === 'play' && !g.boss) {
        let tip = null;
        for (const h of L.haz) if (h.kind === 'arch' && Math.abs(h.z - p.z) < 9 && Math.abs(h.x - p.x) < 8) tip = ['B', 'Belly-slide under'];
        if (!tip) for (const pd of L.pods) if (!pd.broken && pd.kind === 'husk' && Math.hypot(pd.x - p.x, pd.z - p.z) < 5.5) tip = ['X', 'Tail-whip the pod'];
        if (!tip && g.time < 7) tip = ['A', 'Jump. Hold it to go higher'];
        if (!tip && A.glide && !p.ground && p.vy < 0) tip = ['A', 'Press and hold to glide'];
        if (tip) { panel(c, W / 2 - 230, H - 190, 460, 64, 32); hint(c, W / 2, H - 158, [tip], 28); }
      }
    }
    function drawIntro(c) {
      const L = g.L, def = L.def, k = clamp(g.modeT / 0.4, 0, 1), out = clamp((2.4 - g.modeT) / 0.3, 0, 1), a = Math.min(k, out), boss = def.kind === 'boss';
      c.save(); c.globalAlpha = a; c.translate((1 - smooth(k)) * -60, 0);
      const gr = c.createLinearGradient(0, 0, 1100, 0); gr.addColorStop(0, 'rgba(13,17,24,0.86)'); gr.addColorStop(1, 'rgba(13,17,24,0)'); c.fillStyle = gr; c.fillRect(0, H - 400, 1100, 250);
      c.fillStyle = g.th.accent; c.fillRect(90, H - 360, 6, 170);
      gfx.text(c, (def.id === 'E' ? 'THE LAST TRAIL' : WORLD_NAMES[def.w].toUpperCase() + '  ·  ' + def.id), 124, H - 340, 26, g.th.accent, 'left', 'ui', 700);
      gfx.text(c, def.name, 122, H - 282, 76, C.text, 'left', 'display');
      gfx.text(c, boss ? 'Dodge what it throws, then spin or stomp when it tires.' : def.kind === 'chase' ? 'Something is coming. Run toward the screen and do not stop.' : 'Three opals to find, ' + L.podTotal + ' pods to spring, ' + fmtT(def.par) + ' to beat.', 124, H - 220, 28, C.dim, 'left', 'ui', 500);
      c.restore();
    }
    function leafRow(c, x, y, lv, boss, sz, show) {
      const nm = leafNames(boss);
      for (let i = 0; i < 3; i++) {
        const on = lv[i] && (show === undefined || show > i), pop = show !== undefined && on ? 1 + Math.max(0, 0.35 - (show - i) * 0.5) : 1;
        leafI(c, x + i * sz * 3.6, y, sz * pop, LEAF_COL[i], on);
        gfx.text(c, nm[i], x + i * sz * 3.6, y + sz * 1.35 + 10, Math.max(18, sz * 0.5), on ? C.text : C.dim, 'center', 'ui', 600);
      }
    }
    function drawResults(c) {
      const r = g.res, def = g.L.def, boss = r.boss, k = smooth(clamp(g.modeT / 0.35, 0, 1));
      c.save(); c.globalAlpha = k; c.fillStyle = 'rgba(8,10,16,0.45)'; c.fillRect(0, 0, W, H);
      const mate = r.mate, x = W / 2 - 470, y = H / 2 - 330 - (mate ? 44 : 0) + (1 - k) * 30, ph = 640 + (mate ? 88 : 0);
      panel(c, x, y, 940, ph, 26, 0.88);
      gfx.text(c, boss ? 'GUARDIAN CALMED' : def.id === 'E' ? 'STORM OUTRUN' : 'TRAIL CLEAR', W / 2, y + 62, 28, g.th.accent, 'center', 'ui', 700);
      gfx.text(c, def.name, W / 2, y + 122, 58, C.text, 'center', 'display');
      leafRow(c, W / 2 - 180, y + 240, r.after, boss, 50, g.modeT / 0.32 - 1);
      const rows = [['Time', fmtT(r.t) + '   (swift under ' + fmtT(r.par) + ')', r.swift]];
      if (!boss) { rows.push(['Opals', (r.opals[0] + r.opals[1] + r.opals[2]) + ' of 3', r.opals[0] && r.opals[1] && r.opals[2]]); rows.push(['Pods sprung', r.pods + ' of ' + r.podTotal, r.allPods]); }
      else rows.push(['Hearts lost', String(r.hits), r.hits === 0]);
      rows.push(['Trail bonus', '+' + AG.u.fmt(r.bonus), false]);
      for (let i = 0; i < rows.length; i++) { const yy = y + 386 + i * 48; gfx.text(c, rows[i][0], x + 150, yy, 28, C.dim, 'left', 'ui', 600); gfx.text(c, rows[i][1], x + 790, yy, 28, rows[i][2] ? C.good : C.text, 'right', 'ui', 700); c.fillStyle = C.line; c.fillRect(x + 150, yy + 23, 640, 1); }
      if (mate) {      // someone new for the trail
        const yy = y + 386 + rows.length * 48 + 32, a = smooth(clamp((g.modeT - 1.3) / 0.4, 0, 1)), str = 'New trail mate: ' + mate.name + ' the ' + mate.kind;
        c.globalAlpha = k * a; gfx.glow(c, W / 2, yy, 380, mate.scarf, 0.16 * a);
        rr(c, x + 130, yy - 36, 680, 72, 36); c.fillStyle = 'rgba(240,194,87,0.16)'; c.fill(); c.strokeStyle = C.gold; c.lineWidth = 2; c.stroke();
        gfx.text(c, str, 0, -999, 30, C.text, 'left', 'ui', 700); const tw = c.measureText(str).width, x0 = W / 2 - (tw + 76) / 2;
        c.beginPath(); c.arc(x0 + 30, yy, 30, 0, TAU); c.fillStyle = 'rgba(13,17,24,0.7)'; c.fill();
        headI(c, mate.key, x0 + 30, yy + (mate.key === 'kangaroo' ? 6 : 2), mate.key === 'kangaroo' || mate.key === 'emu' ? 11.5 : 13.5);
        gfx.text(c, str, x0 + 76, yy + 1, 30, C.gold, 'left', 'ui', 700); c.globalAlpha = k;
      }
      if (g.modeT > 0.9) hint(c, W / 2, y + ph - 44, [['A', 'Continue']], 26);
      c.restore();
    }
    function drawUnlock(c) {
      const m = g.res.move, k = smooth(clamp(g.modeT / 0.35, 0, 1));
      c.save(); c.globalAlpha = k; c.fillStyle = 'rgba(8,10,16,0.55)'; c.fillRect(0, 0, W, H);
      const x = W / 2 - 430, y = H / 2 - 245;
      panel(c, x, y, 860, 490, 26, 0.9);
      gfx.glow(c, W / 2, y + 150, 220, C.opal, 0.25);
      gfx.text(c, 'NEW MOVE', W / 2, y + 62, 28, C.opal, 'center', 'ui', 700);
      gfx.text(c, m.name, W / 2, y + 140, 76, C.text, 'center', 'display');
      const ln = wrap(c, m.how, 700, 30); for (let i = 0; i < ln.length; i++) gfx.text(c, ln[i], W / 2, y + 232 + i * 40, 30, C.text, 'center', 'ui', 600);
      gfx.text(c, 'Earlier trails hide places only this can reach.', W / 2, y + 258 + ln.length * 40, 24, C.dim, 'center', 'ui', 500);
      if (g.modeT > 0.9) hint(c, W / 2, y + 434, [['A', 'Continue']], 26);
      c.restore();
    }
    function drawMenu(c, items, x, y, sel, note) {
      for (let i = 0; i < items.length; i++) {
        const on = i === sel, yy = y + i * 74;
        rr(c, x, yy - 30, 480, 60, 30); c.fillStyle = on ? 'rgba(240,194,87,0.94)' : 'rgba(13,17,24,0.6)'; c.fill(); if (!on) { c.strokeStyle = C.line; c.lineWidth = 2; c.stroke(); }
        gfx.text(c, on && note && note[i] ? note[i] : items[i], x + 34, yy + 1, 30, on ? '#1b1610' : C.text, 'left', 'ui', 700);
        if (on) gfx.text(c, '\u203a', x + 446, yy - 1, 36, '#1b1610', 'center', 'ui', 700);
      }
    }
    function drawTitle(c) {
      const gr = c.createLinearGradient(0, 0, 1050, 0); gr.addColorStop(0, 'rgba(10,13,20,0.82)'); gr.addColorStop(0.6, 'rgba(10,13,20,0.4)'); gr.addColorStop(1, 'rgba(10,13,20,0)'); c.fillStyle = gr; c.fillRect(0, 0, 1050, H);
      gfx.text(c, 'AUSSIE', 120, 236, 132, C.text, 'left', 'display'); gfx.text(c, 'TRAIL', 120, 370, 132, C.gold, 'left', 'display');
      c.fillStyle = A.scarf; c.fillRect(124, 446, 96, 6);
      gfx.text(c, 'The great lamp is dark and its opals are scattered.', 124, 494, 28, C.text, 'left', 'ui', 500);
      gfx.text(c, A.name + ' the ' + A.kind + ' is going to fetch them home.', 124, 534, 28, C.dim, 'left', 'ui', 500);
      const items = titleItems(), y0 = items.length > 3 ? 628 : 664; drawMenu(c, items, 120, y0, g.menu, g.confirm ? items.map(s => (s === 'New trail' ? 'Press again to start over' : s)) : null);
      { const mi = items.indexOf('Trail mates'), yy = y0 + mi * 74, on = g.menu === mi, fresh = mateCount() > Math.max(1, save.ms | 0);      // who is chosen, and whether someone new is waiting
        c.beginPath(); c.arc(120 + 386, yy, 23, 0, TAU); c.fillStyle = on ? 'rgba(27,22,16,0.8)' : 'rgba(255,255,255,0.08)'; c.fill(); headI(c, A.key, 120 + 386, yy + (A.key === 'kangaroo' ? 5 : 1), A.key === 'kangaroo' || A.key === 'emu' ? 9 : 10.5);
        if (fresh) { rr(c, 120 + 250, yy - 14, 82, 28, 14); c.fillStyle = on ? '#1b1610' : C.gold; c.fill(); gfx.text(c, 'NEW', 120 + 291, yy + 1, 17, on ? C.gold : '#1b1610', 'center', 'ui', 700); } }
      const tt = totals();
      if (hasSave()) { panel(c, 120, 916, 480, 64, 32, 0.6); leafI(c, 168, 948, 16, C.leafA, true); gfx.text(c, tt.lf + ' / ' + STAGES.length * 3, 196, 950, 26, C.text, 'left', 'ui', 700); opalI(c, 344, 948, 14, true); gfx.text(c, tt.op + ' / ' + (STAGES.length - 3) * 3, 368, 950, 26, C.text, 'left', 'ui', 700); headI(c, A.key, 506, 950, 13); gfx.text(c, 'x' + g.lives, 528, 950, 26, C.text, 'left', 'ui', 700); }
      hint(c, 124, 1020, [['stick', 'Choose'], ['A', 'Select']], 22, 'left');
    }
    function drawMapUI(c) {
      const i = g.walk ? g.walk.to : g.node, s = STAGES[i], open = isOpen(i), r = rec(i), lv = leaves(i), boss = s.kind === 'boss', tt = totals();
      // what has been gathered so far
      panel(c, 40, 34, 640, 84);
      leafI(c, 86, 76, 19, C.leafA, true); gfx.text(c, tt.lf + ' / ' + STAGES.length * 3, 118, 78, 30, C.text, 'left', 'ui', 700);
      opalI(c, 272, 76, 16, true); gfx.text(c, tt.op + ' / ' + (STAGES.length - 3) * 3, 298, 78, 30, C.text, 'left', 'ui', 700);
      headI(c, A.key, 446, 80, 16); gfx.text(c, 'x' + g.lives, 474, 78, 30, C.text, 'left', 'ui', 700);
      puffI(c, 568, 76, 16); gfx.text(c, String(g.puffs), 594, 78, 30, C.text, 'left', 'ui', 700);
      panel(c, W - 580, 34, 540, 84);
      for (let k = 0; k < 3; k++) { const m = MOVE_INFO[k], has = !!(g.moves & m.bit); rr(c, W - 562 + k * 172, 52, 164, 48, 24); c.fillStyle = has ? 'rgba(143,230,214,0.2)' : 'rgba(255,255,255,0.05)'; c.fill(); gfx.text(c, has ? m.name : '?  ?  ?', W - 480 + k * 172, 77, 22, has ? C.opal : C.dim, 'center', 'ui', 700); }
      // a small tag over every stop in view
      for (let k = 0; k < g.L.nodes.length; k++) {
        const n = g.L.nodes[k]; G3.project(n.x, n.y + 2.6, n.z, PT); if (!PT.vis || PT.x < 60 || PT.x > W - 60 || PT.y < 150 || PT.y > H - 290) continue;
        const st = STAGES[k], op = isOpen(k), dn = done(k), cur = k === i, wd = st.kind === 'boss' ? 92 : 76;
        c.globalAlpha = op ? 1 : 0.55; rr(c, PT.x - wd / 2, PT.y - 19, wd, 38, 19); c.fillStyle = cur ? C.gold : 'rgba(13,17,24,0.82)'; c.fill(); c.strokeStyle = dn ? C.gold : C.line; c.lineWidth = 2; c.stroke();
        gfx.text(c, st.id === 'E' ? 'END' : st.id, PT.x, PT.y + 1, 20, cur ? '#1a1408' : dn ? C.gold : C.text, 'center', 'ui', 700); c.globalAlpha = 1;
      }
      // the stop the hero is standing on
      const x = W / 2 - 660, y = H - 250;
      panel(c, x, y, 1320, 190, 26);
      c.fillStyle = THEMES[WORLD_KEYS[s.w]].accent; c.fillRect(x + 34, y + 34, 6, 122);
      gfx.text(c, s.id === 'E' ? 'THE LAST TRAIL' : WORLD_NAMES[s.w].toUpperCase() + '  ·  ' + s.id, x + 62, y + 50, 22, THEMES[WORLD_KEYS[s.w]].accent, 'left', 'ui', 700);
      gfx.text(c, open ? s.name : 'Not yet', x + 60, y + 100, s.name.length > 18 ? 42 : 50, open ? C.text : C.dim, 'left', 'display');
      if (!open) { const ln = wrap(c, s.id === 'E' ? 'Find every opal and spring every pod on every trail, and the storm will come looking for you.' : 'Finish the stop before this one to open it.', 1180, 24); for (let k = 0; k < ln.length; k++) gfx.text(c, ln[k], x + 62, y + 148 + k * 30 - (ln.length - 1) * 12, 24, C.dim, 'left', 'ui', 500); }
      else {
        gfx.text(c, r && r.t ? 'Best ' + fmtT(r.t) + '   Swift under ' + fmtT(s.par) : boss ? 'A guardian waits here' : s.kind === 'chase' ? 'A chase: run toward the screen' : 'Swift under ' + fmtT(s.par), x + 62, y + 152, 24, C.dim, 'left', 'ui', 500);
        leafRow(c, x + 880, y + 70, lv, boss, 26);
        if (!boss) { for (let k = 0; k < 3; k++) opalI(c, x + 1168 + k * 40, y + 62, 15, !!(r && r.o && r.o[k])); gfx.text(c, r && r.pods ? 'all pods' : 'pods left', x + 1208, y + 108, 20, r && r.pods ? C.good : C.dim, 'center', 'ui', 600); }
        hint(c, x + 1286, y + 156, [['A', 'Go']], 24, 'right');
      }
      hint(c, W / 2, H - 34, [['stick', 'Walk the trail'], ['Y', mateCount() > Math.max(1, save.ms | 0) ? 'Trail mates: someone new!' : 'Trail mates'], ['B', 'Title']], 22);
      if (g.locked > 0) { c.globalAlpha = Math.min(1, g.locked * 2); panel(c, W / 2 - 200, H - 330, 400, 56, 28); gfx.text(c, 'That way is not open yet', W / 2, H - 301, 24, C.text, 'center', 'ui', 600); c.globalAlpha = 1; }
    }
    function drawEnding(c) {
      const k = smooth(clamp(g.modeT / 1.2, 0, 1)), tt = totals(), tr = g.endKind === 2;
      c.save(); c.globalAlpha = k;
      const gr = c.createLinearGradient(0, 0, 0, 420); gr.addColorStop(0, 'rgba(8,10,16,0.8)'); gr.addColorStop(1, 'rgba(8,10,16,0)'); c.fillStyle = gr; c.fillRect(0, 0, W, 420);
      gfx.text(c, tr ? 'EVERY LIGHT HOME' : 'THE LAMP IS LIT', W / 2, 150, 92, tr ? C.opal : C.gold, 'center', 'display');
      gfx.text(c, tr ? 'The true ending. ' + A.name + ' has found everything the island had to hide.' : tt.op + ' of ' + (STAGES.length - 3) * 3 + ' opals home. Find every opal and spring every pod to see what the storm brings.', W / 2, 236, 28, C.text, 'center', 'ui', 500);
      if (g.modeT > 3) hint(c, W / 2, H - 60, [['A', 'Back to the island']], 24);
      c.restore();
    }
    function drawOver(c) {
      c.fillStyle = 'rgba(8,10,16,0.6)'; c.fillRect(0, 0, W, H);
      panel(c, W / 2 - 400, H / 2 - 250, 800, 450, 26, 0.9);
      gfx.text(c, A.name + ' needs a nap', W / 2, H / 2 - 160, 56, C.text, 'center', 'display');
      gfx.text(c, 'Every leaf and opal you have earned is safe.', W / 2, H / 2 - 92, 26, C.dim, 'center', 'ui', 500);
      gfx.text(c, 'Lives are back to five.', W / 2, H / 2 - 56, 26, C.dim, 'center', 'ui', 500);
      drawMenu(c, ['Try the trail again', 'Back to the map'], W / 2 - 240, H / 2 + 50, g.menu);
    }
    function drawSub(c) {
      const s = g.sub; if (!s) return;
      const a = Math.min(1, s.t * 3, (s.dur - s.t) * 2), ln = wrap(c, s.text, 1240, 32), h = ln.length * 44 + 36, y = H - 96 - h - (g.mode === 'map' ? 190 : 0);
      c.save(); c.globalAlpha = Math.max(0, a); panel(c, W / 2 - 680, y, 1360, h, 20, 0.82);
      for (let i = 0; i < ln.length; i++) gfx.text(c, ln[i], W / 2, y + 40 + i * 44, 32, C.text, 'center', 'ui', 600);
      c.restore();
    }
    const RAIN = []; for (let i = 0; i < 70; i++) RAIN.push([Math.random(), Math.random(), 0.6 + Math.random() * 0.8]);
    function draw2D(c) {
      const L = g.L, th = g.th, t = g.t, mode = g.mode;
      // glows on the things worth finding
      if (L.goal) { G3.project(L.goal.x + (L.goal.dx || 0) * 2.4, L.goal.y + 3.25, L.goal.z + (L.goal.dz || 0) * 2.4, PT); if (PT.vis) gfx.glow(c, PT.x, PT.y, PT.s * 2.2, C.gold, 0.5 + Math.sin(t * 3) * 0.08); }
      for (const o of L.opals) { if (!o || o.got || o.hidden) continue; G3.project(o.x, o.y, o.z, PT); if (PT.vis && PT.s > 6) gfx.glow(c, PT.x, PT.y, PT.s * 1.5, C.opal, 0.4); }
      if (L.lighthouse && L.lighthouse[4]) { const lh = L.lighthouse; G3.project(lh[0], lh[1] + 18.5 * (lh[3] || 1), lh[2], PT); if (PT.vis) gfx.glow(c, PT.x, PT.y, PT.s * 9 * (lh[3] || 1), '#ffe9a8', 0.75); }
      if (g.boss && g.boss.kind === 'owl' && g.boss.st !== 'vuln' && g.boss.st !== 'dead') { G3.project(g.boss.x, g.boss.y + 2.9, g.boss.z, PT); if (PT.vis) gfx.glow(c, PT.x, PT.y, PT.s * 2.4, '#ffc24a', 0.35); }
      parts.draw(c);
      if (th.air === 'rain') {
        c.save(); c.strokeStyle = 'rgba(200,214,230,0.32)'; c.lineWidth = 2; c.beginPath();
        for (const r of RAIN) { const y = ((r[1] + t * r[2] * 1.9) % 1) * (H + 200) - 100, x = ((r[0] + t * 0.12 * r[2]) % 1) * (W + 300) - 150; c.moveTo(x, y); c.lineTo(x - 16 * r[2], y + 62 * r[2]); }
        c.stroke(); c.restore();
      }
      if (g.flash > 0.02) { c.fillStyle = 'rgba(214,226,255,' + (g.flash * 0.14).toFixed(3) + ')'; c.fillRect(0, 0, W, H); }
      // a vuln guardian sees stars
      if (g.boss && g.boss.st === 'vuln') { const b = g.boss; for (let i = 0; i < 4; i++) { const a = t * 4 + i * TAU / 4; G3.project(b.x + Math.cos(a) * 1.5, b.y + b.K.h + 0.9 + Math.sin(t * 6 + i) * 0.15, b.z + Math.sin(a) * 1.5, PT); if (PT.vis) gfx.glow(c, PT.x, PT.y, PT.s * 0.5, C.gold, 0.9); } }
      if (!demo) for (const q of pops) { G3.project(q.x, q.y, q.z, PT); if (!PT.vis) continue; c.globalAlpha = clamp((1 - q.t) * 2.5, 0, 1); const sz = clamp(PT.s * 0.55, 20, 40) * (1 + Math.max(0, 0.15 - q.t) * 2); gfx.text(c, q.str, PT.x + 2, PT.y + 2, sz, 'rgba(0,0,0,0.5)', 'center', 'ui', 700); gfx.text(c, q.str, PT.x, PT.y, sz, q.color, 'center', 'ui', 700); }
      c.globalAlpha = 1;
      if (demo) { if (g.fade > 0) { c.fillStyle = 'rgba(8,10,16,' + g.fade.toFixed(3) + ')'; c.fillRect(0, 0, W, H); } return; }
      if (mode === 'title') drawTitle(c);
      else if (mode === 'map') drawMapUI(c);
      else if (mode === 'mates') drawMates(c);
      else if (mode === 'ending') drawEnding(c);
      else {
        drawHud(c);
        if (mode === 'intro') drawIntro(c);
        else if (mode === 'results') drawResults(c);
        else if (mode === 'unlock') drawUnlock(c);
        else if (mode === 'gameover') drawOver(c);
      }
      drawSub(c);
      if (g.fade > 0) { c.fillStyle = 'rgba(8,10,16,' + g.fade.toFixed(3) + ')'; c.fillRect(0, 0, W, H); }
    }
    function draw(c) {
      if (!G3.ok || !g.L) { G3.unavailable(c); return; }
      const now = performance.now();
      if (g.lastDraw && !g.resLock) {
        const ft = now - g.lastDraw;
        if (ft < 100) { g.ft = (g.ft || 16.7) * 0.94 + ft * 0.06; if (g.ft > 20.5) g.slowT = (g.slowT || 0) + ft; else g.slowT = Math.max(0, (g.slowT || 0) - ft * 0.5); if (g.slowT > 1600 && g.res3 > 0.62) { g.res3 -= 0.12; g.slowT = 0; } }
      }
      g.lastDraw = now;
      gfx.bloomK = g.th.bloom;
      if (draw3D()) G3.blit(c); else { c.fillStyle = g.th.fog; c.fillRect(0, 0, W, H); }
      draw2D(c);
    }

    /* ---------- the air: pollen, spray, fireflies, wind, and whatever is chasing ---------- */
    function ambient(dt) {
      const L = g.L, th = g.th; if (!L) return;
      const air = th.air, X = cam.x, Y = cam.y, Z = cam.z;
      if (air === 'pollen') { if (chance(dt * 5)) parts.add({ x: X + rand(-16, 16), y: Y + rand(0.5, 7), z: Z + rand(-22, 6), vx: rand(0.3, 1), vy: rand(-0.1, 0.3), vz: rand(-0.3, 0.3), color: '#fff6d8', life: rand(2, 4), size: 0.06, alpha: 0.55, drag: 0, add: true }); }
      else if (air === 'spray') { if (chance(dt * 7)) parts.add({ x: X + rand(-18, 18), y: Y + rand(-2, 7), z: Z + rand(-22, 6), vx: rand(3, 6), vy: rand(-0.2, 0.5), vz: rand(-0.5, 0.5), color: '#ffe6d2', life: rand(1, 2), size: 0.05, alpha: 0.5, drag: 0, add: true }); }
      else if (air === 'fireflies') { if (chance(dt * 9)) parts.add({ x: X + rand(-16, 16), y: Y + rand(0.2, 5), z: Z + rand(-24, 6), vx: rand(-0.5, 0.5), vy: rand(-0.1, 0.4), vz: rand(-0.5, 0.5), color: th.accent, life: rand(2, 4), size: 0.09, alpha: 0.9, drag: 0, add: true }); }
      for (const h of L.haz) {
        if (h.kind !== 'gust' || !(h.on || h.warn) || Math.abs(h.x - p.x) + Math.abs(h.z - p.z) > 40) continue;
        if (chance(dt * (h.on ? 46 : 9))) { const k = h.on ? 15 : 4; parts.add({ x: h.blk.x + rand(-h.hw, h.hw) - h.fx * 3, y: h.y + rand(0.2, 2.6), z: h.blk.z + rand(-h.hd, h.hd) - h.fz * 3, vx: h.fx * k, vz: h.fz * k, vy: 0, color: '#ffffff', life: 0.5, size: 0.07, alpha: 0.6, drag: 0 }); }
      }
      const ch = L.chase;
      if (ch && ch.on && !g.inBonus) {
        const cx = L.start.x, cy = Math.max(WATER, p.last ? p.last.y : p.y);
        if (ch.kind === 'wave') { for (let i = 0; i < 2; i++) if (chance(dt * 30)) parts.add({ x: cx + rand(-16, 16), y: cy + rand(3.6, 4.8), z: ch.z + rand(1, 3), vx: rand(-1, 1), vy: rand(-2, 2), vz: rand(2, 6), color: th.foam, life: 0.7, size: 0.5, grow: 1.4, alpha: 0.7, g: -6 }); }
        else if (ch.kind === 'whirl') { if (chance(dt * 30)) { const a = rand(TAU), r = rand(2, 6); parts.add({ x: cx + Math.cos(a) * r, y: cy + rand(0, 7), z: ch.z + Math.sin(a) * r, vx: -Math.sin(a) * 9, vy: rand(1, 4), vz: Math.cos(a) * 9 + 5, color: '#e6cdb6', life: 0.7, size: 0.5, grow: 1.2, alpha: 0.5 }); } }
        else if (ch.kind === 'storm') { if (chance(dt * 26)) parts.add({ x: cx + rand(-16, 16), y: cy + rand(0, 12), z: ch.z + rand(-2, 3), vx: rand(-2, 2), vy: rand(0, 3), vz: rand(3, 7), color: '#1c222e', life: 0.9, size: 1.3, grow: 2.2, alpha: 0.5 }); }
        else if (chance(dt * 12)) parts.add({ x: cx + rand(-6, 6), y: cy + rand(1, 5), z: ch.z + rand(0, 2), vz: 4, color: '#3a3150', life: 0.6, size: 0.3, grow: 0.8, alpha: 0.4 });
      }
    }
    function resultsTick() {
      const r = g.res; if (!r || demo) return;
      for (let i = 0; i < 3; i++) if (r.after[i] && !(r.ticked & (1 << i)) && g.modeT > 0.32 * (i + 1.4)) { r.ticked |= 1 << i; sfx.coin(i * 3); rumble(0.2, 0.3, 70); }
      if (r.mate && !r.mateTick && g.modeT > 1.3) { r.mateTick = 1; sfx.extra(); rumble(0.4, 0.6, 200); }
    }

    /* ---------- a player for the attract mode (and for testing): follows the trail, reads what is ahead ---------- */
    const bot = { wi: 0, ri: 0, hold: 0, pa: false, pb: false, px: false, py: false, progT: 0, lastRi: -1, tap: 0, t0: 0, t1: 0, side: 1, slideT: 0, gl: false };
    function press(ctl, k, want) { ctl.pad[k] = want; ctl.hit[k] = want && !bot['p' + k]; bot['p' + k] = want; }
    function ray(px, pz, dx, dz, cx, cz, hw, hd) {
      let t0 = -1e9, t1 = 1e9;
      if (Math.abs(dx) < 1e-5) { if (Math.abs(px - cx) > hw) return false; } else { const a = (cx - hw - px) / dx, b2 = (cx + hw - px) / dx; t0 = Math.max(t0, Math.min(a, b2)); t1 = Math.min(t1, Math.max(a, b2)); }
      if (Math.abs(dz) < 1e-5) { if (Math.abs(pz - cz) > hd) return false; } else { const a = (cz - hd - pz) / dz, b2 = (cz + hd - pz) / dz; t0 = Math.max(t0, Math.min(a, b2)); t1 = Math.min(t1, Math.max(a, b2)); }
      bot.t0 = t0; bot.t1 = t1; return t1 >= t0;
    }
    function nearRoute() { const route = g.L.route; let best = 0, bd = 1e9; for (let i = 0; i < route.length; i++) { const o = route[i], d = Math.hypot(p.x - o.x, p.z - o.z) + Math.abs(p.y - o.y); if (d < bd) { bd = d; best = i; } } return best; }
    function ai(ctl, dt) {
      let A = false, B = false, X = false, Y = false; ctl.mx = 0; ctl.my = 0;
      const Am = mate(), wr = Math.min(0, Am.whip);                 // a small animal has to step closer before its whip lands
      const mode = g.mode, L = g.L;
      if (mode !== 'play' || !L) {
        bot.tap += dt;
        if (!demo && bot.tap > 0.5 && !g.fadeDir && !g.walk && mode !== 'dead' && mode !== 'clear') { A = !bot.pa; if (A) bot.tap = 0; }
        press(ctl, 'a', A); press(ctl, 'b', false); press(ctl, 'x', false); press(ctl, 'y', false); return;
      }
      if (p.bur > 0) { press(ctl, 'a', false); press(ctl, 'b', false); press(ctl, 'x', false); press(ctl, 'y', false); return; }
      const mv = g.moves, onG = !!p.ground;
      if (onG) bot.gl = false;
      let tx = p.x, tz = p.z, mag = 1;
      if (g.boss) {
        const b = g.boss, Ar = L.arena, R = Ar.r - 2.2;
        let hx = Ar.x, hz = Ar.z + 6;
        if (b.st === 'vuln') {
          tx = b.x; tz = b.z; const d = Math.hypot(b.x - p.x, b.z - p.z);
          if (d < b.r + 1.25 + wr && p.spinCool <= 0) X = true;
        } else {
          tx = hx; tz = hz;
          const db = Math.hypot(b.x - p.x, b.z - p.z);
          if (db < b.r + 4 && b.st !== 'dead') { tx = p.x + (p.x - b.x) / (db || 1) * 4; tz = p.z + (p.z - b.z) / (db || 1) * 4; }
          if (b.tele) { const q = b.tele, d = Math.hypot(p.x - q.x, p.z - q.z); if (q.lock) { let ax = p.x - q.x, az = p.z - q.z; if (d < 0.3) { ax = Ar.x - p.x || 1; az = Ar.z - p.z; } const l = Math.hypot(ax, az) || 1; ax /= l; az /= l; if (Math.hypot(p.x + ax * 5 - Ar.x, p.z + az * 5 - Ar.z) > R) { ax = Ar.x - q.x; az = Ar.z - q.z; const l2 = Math.hypot(ax, az) || 1; ax /= l2; az /= l2; if (l2 < 3) { ax = 1; az = 0; } } tx = p.x + ax * 6; tz = p.z + az * 6; } else { tx = p.x; tz = p.z; mag = 0; } }
          for (const zn of g.zones) if (zn.type === 'circle' && zn.t < 1) { const d = Math.hypot(p.x - zn.x, p.z - zn.z); if (d < zn.r + 1) { const ax = d > 0.2 ? (p.x - zn.x) / d : 1, az = d > 0.2 ? (p.z - zn.z) / d : 0; tx = p.x + ax * 4; tz = p.z + az * 4; mag = 1; } }
        }
        for (const zn of g.zones) {
          if (zn.type === 'bar') {
            const hc = zn.ax === 'x' ? p.x - Ar.x : p.z - Ar.z, dist = hc * zn.dir - zn.pos, ttc = dist / zn.v;
            if (dist > -0.8 && zn.y0 > 0.5) { if (ttc < 0.42) { B = true; mag = 0; } }
            else if (dist > 0 && ttc < 0.26 && onG) A = true;
            else if (dist > -0.7 && !onG && zn.y0 < 0.5) A = true;
          } else if (zn.type === 'ring' && zn.r > 0) {
            const d = Math.hypot(p.x - zn.x, p.z - zn.z) - zn.r;
            if (d > 0 && d < zn.v * 0.24 && onG) A = true; else if (d > -0.8 && d < 3 && !onG) { A = true; if ((mv & DJ) && p.jumps === 1 && p.vy < -3 && p.y < Ar.y + 1.4) A = !bot.pa; }
          }
        }
        for (const e of L.foes) if (!e.dead && Math.hypot(e.x - p.x, e.z - p.z) < 2.2 + wr && p.spinCool <= 0) X = true;
        const dc = Math.hypot(tx - Ar.x, tz - Ar.z); if (dc > R) { tx = Ar.x + (tx - Ar.x) / dc * R; tz = Ar.z + (tz - Ar.z) / dc * R; }
        const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
        if (d > 0.25 && mag) { const k = Math.min(1, d / 1.2) / d; ctl.mx = dx * k; ctl.my = dz * k; }
        press(ctl, 'a', A); press(ctl, 'b', B); press(ctl, 'x', X); press(ctl, 'y', false); return;
      }
      // ---- the trail ----
      const route = L.route;
      const std = p.ground || p.last;
      if (std && std.main) bot.ri = std.ri; else if (!std) bot.ri = nearRoute();
      if (bot.ri !== bot.lastRi) { bot.lastRi = bot.ri; bot.progT = 0; } else bot.progT += dt;
      if (demo && bot.progT > 16) { g.over = true; return; }
      const cb = std && std.main ? std : (p.ground || null), ri = bot.ri, nb = std && std.main ? route[ri + 1] : route[ri];
      let hold = false, jump = false;
      if (!nb) { tx = L.goal.x; tz = L.goal.z; }
      else {
        const w0 = L.wps[nb.wp0], nx = nb.x + w0.ox, nz = nb.z + w0.oz;
        tx = nx; tz = nz;
        if (cb && cb.main) {
          const w1 = L.wps[cb.wp1], ex = cb.x + w1.ox, ez = cb.z + w1.oz, s = (p.x - ex) * cb.dx0 + (p.z - ez) * cb.dz0;
          if (s < -1 && cb.kind === 'ground') { tx = ex; tz = ez; }
        }
        if (onG && p.ground) {
          const o = p.ground, ddx = nx - p.x, ddz = nz - p.z, dl = Math.hypot(ddx, ddz) || 1, ux = ddx / dl, uz = ddz / dl;
          let tExit = 1e9, gap = 0;
          if (ray(p.x, p.z, ux, uz, o.x, o.z, o.w / 2, o.d / 2)) tExit = bot.t1;
          // where a moving thing will be when we get there
          const lead = 0.5, sN = Math.sin((g.t + lead) * nb.sp + nb.ph), pnx = nb.kind === 'mover' ? nb.bx + nb.ax * sN : nb.x, pnz = nb.kind === 'mover' ? nb.bz + nb.az * sN : nb.z;
          if (ray(p.x, p.z, ux, uz, pnx, pnz, nb.w / 2, nb.d / 2)) gap = bot.t0 - tExit; else gap = 9;
          const rise = nb.y - o.y, need = o !== nb && (gap > 0.35 || rise > 0.4);
          let ready = true;
          if (nb.kind === 'mover') { const lat = Math.abs((pnx - nb.bx) * nb.dz0) + Math.abs((pnz - nb.bz) * nb.dx0); ready = gap < 4.3 && gap > -2 && lat < 1.15; }
          else if (nb.kind === 'lift') ready = rise < 0.5 && rise > -2.4;
          else if (nb.kind === 'faller') ready = !nb.gone && !nb.touch;
          if (o.kind === 'mover') ready = ready && gap < 3.6;
          if (o.kind === 'lift') ready = rise < 0.7;
          const far = gap > 4.6 || rise > 2.4;
          if (far && !(mv & DJ)) ready = ready && gap < 6.2;
          if (need) {
            if (!ready) { if (o.kind !== 'ground') { hold = true; tx = o.x; tz = o.z; } else if (tExit < 1.7) { hold = true; const back = Math.max(0, 1.5 - tExit); tx = p.x - ux * back; tz = p.z - uz * back; } }
            else if (tExit < 0.6 || (o.kind !== 'ground' && o.kind !== 'faller' && tExit < 1.6)) jump = true;
          }
          // what stands on the way
          const fx0 = cb ? cb.dx0 : ux, fz0 = cb ? cb.dz0 : uz, lax = -fz0, laz = fx0, cx0 = cb ? cb.x : p.x, cz0 = cb ? cb.z : p.z, halfW = cb ? cb.wid / 2 - 0.85 : 1, myLat = (p.x - cx0) * lax + (p.z - cz0) * laz;
          let wantLat = 0, dodge = false, stopAl = 99;
          // a thing swinging across the trail (or sitting in the middle of it): pass on the far side when the way is clear
          const sidestep = (q, half, halfAl) => {
            const s0 = Math.sin(g.t * q.sp + q.ph), al = (q.bx + q.ax * s0 - p.x) * fx0 + (q.bz + q.az * s0 - p.z) * fz0;
            if (al < -halfAl - 0.9 || al > 8) return;
            const latAt = tt => { const s = Math.sin((g.t + tt) * q.sp + q.ph); return (q.bx + q.ax * s - cx0) * lax + (q.bz + q.az * s - cz0) * laz; };
            const swing = Math.abs(q.ax * lax + q.az * laz) > 0.5, need2 = half + 0.6;
            const clear = sd => { const pass = sd * halfW, tA = Math.max(Math.abs(pass - myLat) / runV * 0.7, Math.max(0, al - halfAl - 0.7) / runV), tB = Math.max(tA + 0.1, (Math.max(0, al) + halfAl + 0.9) / runV); for (let i = 0; i <= 4; i++) if (Math.abs(pass - latAt(tA + (tB - tA) * i / 4)) <= need2) return false; return true; };
            if (!q.botSide) q.botSide = swing ? (latAt(Math.max(0, al) / runV) >= 0 ? -1 : 1) : (myLat >= 0 ? 1 : -1);
            let safe = clear(q.botSide);
            if (!safe && swing && al > halfAl + 1.1 && clear(-q.botSide)) { q.botSide = -q.botSide; safe = true; }
            dodge = true; wantLat = q.botSide * halfW;
            if (!safe && al > halfAl + 1.1) stopAl = Math.min(stopAl, al - halfAl - 1.7);
          };
          for (const e of L.foes) {
            if (e.dead) continue; const ex = e.x - p.x, ez = e.z - p.z, d = Math.hypot(ex, ez); if (d > 10 || Math.abs(e.y - p.y) > 2.2) continue;
            const al = ex * ux + ez * uz, la = Math.abs(-ex * uz + ez * ux);
            if (e.kind === 'pot') { if (al > 0.4 && al < 3.1 && la < 1.7) jump = true; }
            else if (e.kind === 'whirl') { if (cb) sidestep(e, 1.4, 1.4); }
            else if (d < 2.15 + wr && p.spinCool <= 0) X = true;
          }
          for (const s of g.seeds) if (Math.hypot(s.x - p.x, s.z - p.z) < 1.8 && s.y - p.y < 3 && p.spinCool <= 0) X = true;
          for (const pd of L.pods) if (!pd.broken && pd.kind !== 'stone' && Math.hypot(pd.x - p.x, pd.z - p.z) < 1.8 + wr && Math.abs(pd.y - p.y) < 2 && p.spinCool <= 0) X = true;
          for (const h of L.haz) {
            if (h.kind === 'gust') continue; const hx2 = h.x - p.x, hz2 = h.z - p.z; if (Math.abs(hx2) + Math.abs(hz2) > 14 || Math.abs(h.y - p.y) > 2) continue;
            const al = hx2 * ux + hz2 * uz, la = Math.abs(-hx2 * uz + hz2 * ux);
            if (h.kind === 'thorn') { if (al > 0.3 && al < 2.5 && la < 1.6) jump = true; }
            else if (h.kind === 'geyser') { const f = (g.t + h.ph) % h.per, safe = f > 1.25 && f < h.per - 0.7; if (!safe && al > 0 && al < 3.6 && la < 1.7) { hold = true; const back = Math.max(0, 2.6 - al); tx = p.x - ux * back; tz = p.z - uz * back; } }
            else if (h.kind === 'roller') {
              if (cb && Math.abs(h.ax * fx0 + h.az * fz0) < 0.5) sidestep(h, 1.12, 1.7);
              else { const va = Math.cos(g.t * h.sp + h.ph) * h.sp * (h.ax * ux + h.az * uz), vrel = runV - va; if (al > 0 && la < 2.4 && (al - 1.62) / Math.max(1, vrel) < 0.15) jump = true; }
            }
            else if (h.kind === 'bolt') { if ((h.warn || h.on) && al > 0 && al < 4.5 && la < 2.5 && Math.hypot(hx2, hz2) > 2.1) { hold = true; tx = p.x; tz = p.z; } }
            else if (h.kind === 'arch') { const aa = hx2 * h.ax + hz2 * h.az, fwd = aa * (h.ax * ux + h.az * uz); if (fwd > -1.9 && fwd < 3.1) { B = true; if (fwd < 1.2) jump = false; } }
          }
          if (dodge && !hold) {
            const go = stopAl < 99 ? Math.max(-0.5, stopAl) : 3, dl2 = clamp((wantLat - myLat) * 1.5, -3, 3);
            tx = p.x + fx0 * go + lax * dl2; tz = p.z + fz0 * go + laz * dl2; if (stopAl < 99) hold = true;
          }
          if (hold && !dodge && cb && cb.kind === 'ground' && Math.abs(myLat) > 0.7) { tx -= lax * myLat * 0.8; tz -= laz * myLat * 0.8; }
          if (jump && !B) A = true;
          if (hold && !jump) mag = 0.9;
        } else if (!onG) {
          // in the air: keep the jump going, steer for the landing, use the second jump if falling short
          const dl = Math.hypot(nx - p.x, nz - p.z), rise = nb.y - p.y;
          A = bot.pa && p.vy > 0 && (dl > 3 || rise > -0.6 || p.bounced);
          if (nb.kind === 'bounce' || (std && std.kind === 'bounce')) A = true;
          if ((mv & DJ) && p.jumps === 1 && p.vy < 1.5) {
            const disc = p.vy * p.vy + 76 * (p.y - nb.y);
            let short = disc < 0;
            if (!short) { const tt = (p.vy + Math.sqrt(disc)) / 38, lx = p.x + p.vx * tt, lz = p.z + p.vz * tt; short = Math.abs(lx - nb.x) > nb.w / 2 - 0.15 || Math.abs(lz - nb.z) > nb.d / 2 - 0.15; if (short && Math.abs(p.x - nb.x) < nb.w / 2 - 0.3 && Math.abs(p.z - nb.z) < nb.d / 2 - 0.3) short = false; }
            if (short && std && std.kind === 'ground') { const d2 = p.vy * p.vy + 76 * (p.y - std.y); if (d2 >= 0) { const tt = (p.vy + Math.sqrt(d2)) / 38, lx = p.x + p.vx * tt, lz = p.z + p.vz * tt; if (Math.abs(lx - std.x) < std.w / 2 - 0.1 && Math.abs(lz - std.z) < std.d / 2 - 0.1) short = false; } }
            if (short && p.vy < 0.5) A = !bot.pa;
          }
          for (const e of L.foes) if (!e.dead && e.kind !== 'whirl' && e.kind !== 'pot' && Math.hypot(e.x - p.x, e.z - p.z) < 2 + wr && Math.abs((e.kind === 'bird' ? e.fy : e.y) - p.y) < 1.8 && p.spinCool <= 0) X = true;
          for (const h of L.haz) if (h.kind === 'roller' && Math.hypot(h.x - p.x, h.z - p.z) < 2.3 && p.y - h.y < 1.9 && p.y - h.y > 0 && (mv & DJ) && p.jumps === 1 && p.vy < -3) A = !bot.pa;
          // a glider spreads out when the fall would come up short of the landing, holds it, and folds once it is over the landing
          if (Am.glide) {
            const over = Math.abs(p.x - nb.x) < nb.w / 2 - 0.3 && Math.abs(p.z - nb.z) < nb.d / 2 - 0.3;
            if (bot.gl) { if (over || p.glT <= 0.03 || !bot.pa) bot.gl = false; else A = true; }
            else if (!over && p.glT > 0.3 && p.vy < -1 && (!(mv & DJ) || p.jumps >= 2) && p.y > nb.y - 0.4 && !(std && std.kind === 'ground' && Math.abs(p.x - std.x) < std.w / 2 && Math.abs(p.z - std.z) < std.d / 2)) {
              const disc = p.vy * p.vy + 76 * (p.y - nb.y), tt = disc > 0 ? (p.vy + Math.sqrt(disc)) / 38 : 0;
              if (tt > 0.2 && dl - Math.hypot(p.vx, p.vz) * tt > 0.3) { if (bot.pa) A = false; else { bot.gl = true; A = true; } }      // (a press this close to the ground would only be kept as a jump)
            }
          }
          if (dl < 1.6) mag = dl / 1.6;
        }
      }
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      if (d > 0.12) { const k = (hold ? Math.min(1, d / 1.2) : mag) / d; ctl.mx = dx * k; ctl.my = dz * k; }
      press(ctl, 'a', A); press(ctl, 'b', B); press(ctl, 'x', X && !B); press(ctl, 'y', Y);
    }

    /* ---------- start ---------- */
    g.res3 = 1; g.resLock = false;
    const debug = {
      g, p, cam, bot, STAGES,
      go(si, moves) { if (moves !== undefined) g.moves = moves; enterStage(si, true); },
      intro(si) { enterStage(si, false); },
      map(n) { enterMap(n === undefined ? nextNode() : n); },
      title() { enterTitle(); },
      moves(m) { g.moves = m; },
      ANIMALS, animal(k) { if (k !== undefined) { setAnimal(k); p.hearts = A.hearts; p.glT = A.glide; } return A; }, unlocked, mates(from) { matesOpen(from || g.mode); },
      res(v) { g.res3 = v; g.resLock = true; },
      save() { return save; },
      finish() { clearStage(); },
      mode(m) { setMode(m); },
      tele(x, y, z) { resetHero(x, y, z); p.last = null; camSnap(); },
      info() { return { mode: g.mode, si: g.si, ri: bot.ri, n: g.L && g.L.route ? g.L.route.length : 0, time: g.time, deaths: g.deaths, hits: g.hits, lives: g.lives, hearts: p.hearts, x: p.x, y: p.y, z: p.z, boss: g.boss ? g.boss.hp : -1, bst: g.boss ? g.boss.st : '', moves: g.moves, pods: g.pods, score: g.score, animal: A.key, gliding: p.gliding, vy: p.vy }; }
    };
    g.debug = debug;
    if (demo) { g.moves = A.glide ? POUND | LEAP : DJ | POUND | LEAP; g.lives = 3; enterStage(pick([0, 0, 1, 3]), true); }      // the glider goes without the skip-hop so that it shows its glide
    else enterTitle();

    return {
      // nothing here may ever throw into the arcade: a fault ends the visit quietly instead
      update(dt, ctl) { if (!G3.ok) { if (ctl.hit.a || ctl.hit.b) g.over = true; return; } try { update(Math.min(dt, 0.05), ctl); } catch (e) { g.err = String((e && e.stack) || e); g.over = true; } },
      draw(c) { try { draw(c); } catch (e) { g.err = String((e && e.stack) || e); g.over = true; } },
      ai(ctl, dt) { try { ai(ctl, dt); } catch (e) { g.err = String((e && e.stack) || e); g.over = true; } },
      state: g,
      get over() { return g.over; },
      get score() { return g.score; },
      summary() { const tt = totals(); return tt.lf + ' of ' + STAGES.length * 3 + ' leaves, ' + tt.op + ' of ' + (STAGES.length - 3) * 3 + ' opals' + (g.cleared ? ' \u00b7 ' + g.cleared + (g.cleared === 1 ? ' trail' : ' trails') + ' cleared this visit' : ''); }
    };
  }

  AG.games.push({
    id: ID, title: 'Aussie Trail', music: 'quokka', tracks: ['quokka-boss', 'quokka-map'], volume: 3, bloom: 0.16,
    voices: ['quokka', 'quokka-w1', 'quokka-w2', 'quokka-w3', 'quokka-w4', 'quokka-end', 'quokka-true'],
    genre: '3D platform adventure',
    tagline: 'Run, spin and belly-slide across three island worlds as a quokka, a wombat, a kangaroo and more. Find the opals, calm the guardians, and light the great lamp again.',
    accent: '#2fa79d', accent2: '#f0c257',
    controls: [['Run', 'stick'], ['Jump', 'A'], ['Tail-whip', 'X'], ['Belly-slide', 'B'], ['Thump (once learned)', 'Y'], ['Trail mates (on the map)', 'Y'], ['Leave a trail (hold down)', 'DPAD']],
    tips: 'Every trail has three leaves to earn. Clearing trails brings new trail mates, each with a perk of its own, and moves you learn from the guardians open secrets back in earlier trails.',
    create
  });
})();
