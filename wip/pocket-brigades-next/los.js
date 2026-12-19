process.argv[2] = '1';
const path = require('path'); require(path.join(__dirname, 'rules2.js'));
const X = global.__X; let fail = 0; const ok = (name, c) => { if (!c) { fail++; console.log('FAIL', name); } };
// every unit and site on a legal tile, both set-ups
for (const demo of [false, true]) { const B = X.makeBattle(0, demo); for (const u of B.units) { const T = B.tiles[u.y * B.w + u.x].T; ok('placement ' + u.type + ' ' + u.x + ',' + u.y + (demo ? ' demo' : ''), !!T.cost[X.UNITS[u.type].mt]); } }
// rotational symmetry of the map
{ const B = X.makeBattle(0, false), w = B.w, h = B.h; for (const t of B.tiles) { const m = B.tiles[(h - 1 - t.y) * w + (w - 1 - t.x)]; ok('symmetry ' + t.x + ',' + t.y, t.t === m.t && (t.owner < 0 ? m.owner < 0 : m.owner === 1 - t.owner)); } }
const B = X.makeBattle(0, false); B.units.length = 0; B.occ.fill(null);
const put = (team, type, x, y) => X.addUnit(B, team, type, x, y, 100, true);
const set = (x, y, k) => { const t = B.tiles[y * B.w + x]; t.t = k; t.T = X.TERRAIN[k]; };
// a clean strip to test on: row 0, x 0..8 plain
for (let x = 0; x < 9; x++) { set(x, 0, 'plain'); set(x, 1, 'plain'); }
const tank = put(0, 'tank', 0, 0), rifle = put(1, 'rifle', 2, 0);
ok('tank hits rifle at 2 in the open', X.canHit(B, tank, 0, 0, rifle));
ok('rifle cannot answer at 2', X.forecast(B, tank, 0, 0, rifle).take === 0);
set(1, 0, 'woods'); ok('woods between block the tank', !X.canHit(B, tank, 0, 0, rifle)); ok('reason', X.whyNot(B, tank, 0, 0, rifle) === 'No clear line of fire');
set(0, 0, 'hill'); ok('from a hill the tank fires over woods', X.canHit(B, tank, 0, 0, rifle)); ok('hill gives range 3', X.rmaxAt(B, tank, 0, 0) === 3);
set(1, 0, 'hill'); ok('another hill blocks even from a hill', !X.canHit(B, tank, 0, 0, rifle));
set(1, 0, 'plain'); set(0, 0, 'plain'); set(2, 0, 'grass'); ok('rifle hidden in tall grass at 2', !X.canHit(B, tank, 0, 0, rifle)); ok('reason hide', /Hidden/.test(X.whyNot(B, tank, 0, 0, rifle)));
ok('but not when adjacent', X.canHit(B, tank, 1, 0, rifle));
const scout = put(1, 'scout', 2, 1); set(2, 1, 'grass'); ok('a vehicle in tall grass is not hidden', X.canHit(B, tank, 0, 1, scout));
set(2, 1, 'hollow'); ok('hollow shelters from range 2', !X.canHit(B, tank, 0, 1, scout)); set(0, 1, 'hill'); ok('unless fired on from a hill', X.canHit(B, tank, 0, 1, scout));
const gun = put(0, 'gun', 6, 0), far = put(1, 'rifle', 8, 1); set(8, 1, 'woods'); set(7, 0, 'woods');
ok('field gun ignores woods and hiding', X.canHit(B, gun, 6, 0, far)); ok('gun range 2-4', X.rmaxAt(B, gun, 6, 0) === 4);
set(6, 0, 'hollow'); ok('gun in a hollow reaches 3', X.rmaxAt(B, gun, 6, 0) === 3); set(6, 0, 'hill'); ok('gun on a hill reaches 5', X.rmaxAt(B, gun, 6, 0) === 5);
const ship = put(0, 'gunship', 4, 1), fl = put(1, 'flak', 4, 0) ; B.occ[0 * B.w + 4] = fl;
ok('gunship attacks flak', X.canHit(B, ship, 4, 1, fl)); ok('rifle cannot attack a fighter', !X.canHit(B, rifle, 2, 0, put(0, 'fighter', 3, 0)));
ok('flak answers a gunship', X.forecast(B, ship, 4, 1, fl).take > 0);
const heavy = put(1, 'heavy', 5, 1); ok('gunship is not answered by a heavy team', X.forecast(B, ship, 4, 1, heavy).take === 0);
// diagonal shots pass corners
set(0, 1, 'plain'); set(1, 0, 'woods'); set(1, 1, 'plain'); const r2 = put(1, 'scout', 1, 1); B.occ[1 * B.w + 1] = r2; ok('diagonal neighbour is adjacent distance 2 and clear past a corner', X.canHit(B, tank, 0, 0, r2));
// engineers
const eng = put(0, 'engineer', 8, 0); B.funds[0] = 5000; let o = X.constructOptions(B, eng);
ok('six options', o.length === 6); ok('production needs a neighbour building', o.filter(q => q.ok).map(q => q.kind).join() === 'redoubt,tower,depot');
set(8, 1, 'town'); B.tiles[1 * B.w + 8].owner = 0; B.occ[1 * B.w + 8] = null; o = X.constructOptions(B, eng); ok('next to an owned town all six', o.every(q => q.ok));
B.funds[0] = 300; o = X.constructOptions(B, eng); ok('funds limit', o.filter(q => q.ok).map(q => q.kind).join() === 'redoubt' && o[1].why === 'Not enough credits');
tank.hp = 40; ok('repair target adjacent only', X.repairTargets(B, eng, 1, 0).includes(tank) && !X.repairTargets(B, eng, 8, 0).includes(tank));
console.log(fail ? fail + ' FAILED' : 'all rules checks passed');
