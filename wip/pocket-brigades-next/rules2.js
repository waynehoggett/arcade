// headless rules harness on the real source: node rules.js [n] [jsExprToPatch]
const fs = require('fs'), vm = require('vm');
const AG = { W: 1920, H: 1080, u: { TAU: Math.PI * 2, clamp: (v, a, b) => (v < a ? a : v > b ? b : v), lerp: (a, b, t) => a + (b - a) * t, damp: (v, t, k, dt) => v, smooth: t => t, rng() { return Math.random; } }, gfx: {}, fx: {}, sfx: {} };
const all = fs.readFileSync(process.env.SRC || '/home/user/arcade/src/js/games/pocket-brigades.js', 'utf8');
const cut = all.indexOf('THE TABLE: ground painted once'); const head = all.slice(0, all.lastIndexOf('/* ====', cut));
const src = head + '\n globalThis.__X = { AI_PUSH, AI_SPARE, simulate, MAPS, UNITS, DMG, RULES, COUNTERS, TYPES, STRUCTS, TERRAIN, makeBattle, startTurn, aiNext, applyPlain, countUnits, canConstruct, doConstruct, addUnit, canHit, lineClear, rmaxAt, forecast, reach, constructOptions, repairTargets, whyNot }; })();';
vm.runInNewContext(src, { AG, globalThis: global, console, Math, Int16Array, Int32Array, Uint8Array, Uint32Array, Float32Array, Array });
const X = global.__X, n = Number(process.argv[2] || 200);
if (process.argv[3]) eval(process.argv[3]);
const wins = [0, 0], days = [], why = {}; let stuck = 0, d1 = 0;
const t = Date.now();
for (let i = 0; i < n; i++) { const r = X.simulate(0, false); if (r.winner < 0) stuck++; else wins[r.winner]++; days.push(r.day); why[r.why] = (why[r.why] || 0) + 1; }
days.sort((a, b) => a - b);
console.log('cobalt/ember', wins.join('/'), (wins[0] / n * 100).toFixed(0) + '%', 'stuck', stuck, 'days', days[0], days[n >> 1], days[n - 1], JSON.stringify(why), (Date.now() - t) + 'ms');
// variant runner: env FIRST=1 makes Ember move first
global.run = function (n, setup, after) {
  const wins = [0, 0], why = {}, days = []; let stuck = 0;
  for (let i = 0; i < n; i++) {
    const B = X.makeBattle(0, false); if (setup) setup(B);
    let st = { built: false }, guard = 0; X.startTurn(B); if (after) after(B);
    while (!B.over && guard++ < 20000) { const a = X.aiNext(B, st); X.applyPlain(B, a); if (a.end) st = { built: false }; }
    if (!B.over) stuck++; else { wins[B.over.winner]++; why[B.over.why] = (why[B.over.why] || 0) + 1; } days.push(B.day);
  }
  days.sort((a, b) => a - b);
  return 'cobalt/ember ' + wins.join('/') + ' ' + (wins[0] / n * 100).toFixed(0) + '% stuck ' + stuck + ' days ' + days[0] + ' ' + days[n >> 1] + ' ' + days[n - 1] + ' ' + JSON.stringify(why);
};
// census: what gets built and raised
global.census = function (n) {
  const built = {}, raised = {}, wins = [0, 0]; let stuck = 0;
  const dc = X.doConstruct;
  for (let i = 0; i < n; i++) {
    const B = X.makeBattle(0, false); let st = { built: false }, guard = 0; X.startTurn(B);
    while (!B.over && guard++ < 20000) { const a = X.aiNext(B, st); if (a.build) built[a.build.type] = (built[a.build.type] || 0) + 1; if (a.act === 'repair') raised.repair = (raised.repair || 0) + 1; if (a.act === 'construct') raised[a.kind] = (raised[a.kind] || 0) + 1; X.applyPlain(B, a); if (a.end) st = { built: false }; }
    if (!B.over) stuck++; else wins[B.over.winner]++;
  }
  return JSON.stringify({ wins, stuck, perGameBuilt: Object.fromEntries(Object.entries(built).map(([k, v]) => [k, +(v / n).toFixed(1)])), perGameRaised: Object.fromEntries(Object.entries(raised).map(([k, v]) => [k, +(v / n).toFixed(2)])) });
};
global.both = function (n, pre) { X.RULES.construct = true; if (pre) pre(); const a = run(n), b = run(n, B => { B.turn = 1; }); const f = s => +s.split(' ')[1].split('/')[0]; return 'first mover ' + ((f(a) + (n - f(b))) / (2 * n) * 100).toFixed(0) + '%  cobalt ' + ((f(a) + f(b)) / (2 * n) * 100).toFixed(0) + '% | ' + a.split('stuck')[1] + ' | ' + b.split('stuck')[1]; };
if (process.env.V) console.log(process.env.V, eval(process.env.V));
