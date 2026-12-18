'use strict';
/* Farstar: a 3D space fighter campaign. Lantern Flight defends the Halden Reach, the last settled system on any chart,
   against the Sable Tithe, a fleet that does not conquer but collects. Eighteen missions in three acts on a branching
   chart (eleven on any one path, four endings), five flyable craft, and Vigil, an endless arena.
   Everything here is the game's own: factions, ships, names and story. */
(function () {
  const { clamp, rand, randi, pick, chance, TAU, lerp, damp } = AG.u;
  const W = AG.W, H = AG.H, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx, G3 = AG.gl3d;
  const ID = 'farstar', PI = Math.PI;

  /* ---------- every spoken line: id, who, words. src/voice/farstar.json is written from this table ---------- */
  const LINES = [
    ['farstar', 'announcer', 'Farstar. Hold the last light against the Tithe.'],
    // narrator: act openings and the four endings
    ['fs-n-intro', 'narrator', 'The Halden Reach lies at the end of every chart, warmed by one pale sun the settlers call Farstar. For three generations nobody came. Then the Sable Tithe arrived, and said the Reach was in arrears.'],
    ['fs-n-act2', 'narrator', 'The Tithe does not conquer. It collects. Yards, harvests, whole habitats, entered in a ledger and towed away. Act two. Collection.'],
    ['fs-n-act3', 'narrator', 'Every account closes. The flagship Last Reckoning has crossed into the Reach, and its course ends at Farstar Light. Act three. Reckoning.'],
    ['fs-n-end-victory', 'narrator', 'The Last Reckoning burned for a day and a night. The Tithe struck the Reach from its ledger and never spoke of it again. The lanterns are still lit. Paid in full.'],
    ['fs-n-end-stalemate', 'narrator', 'The flagship limped home, and the Reach counted what it had left. Half the lanterns, half the yards, and a border that must be watched forever. They called it peace. It was only the long watch.'],
    ['fs-n-end-exile', 'narrator', 'Farstar Light went dark, but the transports were already running. Somewhere past the charts a fleet of exiles carries the Reach with it, and one lantern flies at the head of the line.'],
    ['fs-n-end-defeat', 'narrator', 'The Tithe entered the Reach as an asset, valued and seized. The beacon was dismantled for parts. Of Lantern Flight the ledger says only this: account closed.'],
    // command: one briefing per mission
    ['fs-b-m1', 'command', 'Lantern Flight, this is Marshal Vasska. Unknown contacts are shadowing Candlewake. Launch, identify them, and if they shoot first, finish it.'],
    ['fs-b-m2', 'command', 'Three ore haulers are running for the gate, and the Tithe wants them. Stay close. Their bombers will go for the haulers, not for you.'],
    ['fs-b-m3a', 'command', 'The convoy made it, so now we look. Tithe listening relays are hidden in the Corsa wreck field. Scan all four, and watch for mines.'],
    ['fs-b-m3b', 'command', 'We lost the convoy. The crews are adrift in escape pods and the tugs need time. Keep the Tithe off them until the last pod is aboard.'],
    ['fs-b-m4', 'command', 'The cruiser Writ of Ash is blockading the gate. Break her shield emitters, then her engines, then the bridge. Leave her nothing to collect with.'],
    ['fs-b-m5a', 'command', 'With the Writ gone, the Tithe is angry. Bomber wings are inbound on Tallow Yard, where our ships are built. Not one torpedo reaches that yard.'],
    ['fs-b-m5b', 'command', 'The Writ still holds the gate, so Candlewake takes the long way, through the Shroud. Sensors are useless in there. Clear the mines ahead of us.'],
    ['fs-b-m6a', 'command', 'The Tithe has sent an Auditor. Her name is Kraye, and she has never lost a wing. She is hunting you by name. Go and disappoint her.'],
    ['fs-b-m6b', 'command', 'Brask colony is next on the ledger. Six transports are loading. You have until the bombardment starts to see them clear. Count them out.'],
    ['fs-b-m7', 'command', 'The carrier Quiet Seizure launches everything that has hurt us. Cripple her hangars and her engines, and the Tithe loses its reach.'],
    ['fs-b-m8a', 'command', 'We have the initiative. Their fuel depot sits inside the Karst rocks, ringed with turrets. Burn the silos and their fleet goes hungry.'],
    ['fs-b-m8b', 'command', 'Candlewake is hurt, and that carrier is still out there. We are falling back to the gate. Lantern Flight, you are all the cover we have.'],
    ['fs-b-m9', 'command', 'The Last Reckoning is hiding in the Shroud, waiting for its escorts. Find it. Scan the pickets and bring me a position, quietly.'],
    ['fs-b-m10a', 'command', 'Their gate fortress guards the only road home for that flagship. Take down its emitters, then its core. Close the door behind them.'],
    ['fs-b-m10b', 'command', 'They are coming for Farstar Light with everything they have. The station must stand. If the light goes out, so does the Reach.'],
    ['fs-b-m11a', 'command', 'This is it. The Last Reckoning is alone, and its road home is shut. Emitters, engines, bridge. Every lantern we have flies with you.'],
    ['fs-b-m11b', 'command', 'The flagship is closing on the Light. We cannot kill it, but we can stop it. Break its engines before it reaches firing range.'],
    ['fs-b-m11c', 'command', 'Farstar Light is lost. The last transports are leaving now. Nothing matters but those ships. Get them to the gate, Lantern.'],
    // command: debriefs
    ['fs-d-win1', 'command', 'Clean work, Lantern Flight. Come home.'],
    ['fs-d-win2', 'command', 'That is how it is done. The Reach owes you a drink.'],
    ['fs-d-part1', 'command', 'Not clean, but it will serve. Get patched up.'],
    ['fs-d-fail1', 'command', 'We lost that one. Learn from it, because the Tithe will.'],
    ['fs-d-fail2', 'command', 'Bring your ship home. We will find another way.'],
    ['fs-d-dead', 'command', 'Beacon picked up. A tug is on its way, pilot. Stay awake.'],
    ['fs-d-m2-fail', 'command', 'The haulers are gone. The yards will go cold without that ore.'],
    ['fs-d-m4-win', 'command', 'The Writ of Ash is scrap. The gate is ours again.'],
    ['fs-d-m7-win', 'command', 'Quiet Seizure is dead in space. Their fighters have nowhere to land.'],
    ['fs-d-m10b-win', 'command', 'The Light still burns. I did not think I would say that tonight.'],
    // command: in flight
    ['fs-c-launch', 'command', 'Lantern Flight, you are clear. Good hunting.'],
    ['fs-c-hostile', 'command', 'They have opened fire. Weapons free.'],
    ['fs-c-wave', 'command', 'New contacts. Another wing coming in.'],
    ['fs-c-bombers', 'command', 'Bombers inbound. Stop them before they release.'],
    ['fs-c-torp', 'command', 'Torpedoes in the dark! Shoot them down!'],
    ['fs-c-hauler-hit', 'command', 'The convoy is taking fire. Get in there!'],
    ['fs-c-asset-lost', 'command', 'We just lost one. Protect the rest.'],
    ['fs-c-gate', 'command', 'They are at the gate. Jumping now.'],
    ['fs-c-emitters', 'command', 'Emitters are down. Her hull is open to you.'],
    ['fs-c-engines', 'command', 'Engines are gone. She is drifting.'],
    ['fs-c-bridge', 'command', 'Her bridge is exposed. Finish it.'],
    ['fs-c-capkill', 'command', 'She is breaking up! All craft, get clear!'],
    ['fs-c-scan', 'command', 'Good scan. On to the next.'],
    ['fs-c-scan-done', 'command', 'That is all of them. Bring it home.'],
    ['fs-c-mines', 'command', 'Mines ahead. Keep your distance and shoot them out.'],
    ['fs-c-time', 'command', 'You are running out of time, Lantern.'],
    ['fs-c-station-hit', 'command', 'The station is being hit. We cannot take much more.'],
    ['fs-c-carrier-hit', 'command', 'Candlewake is taking hits. Clear our path!'],
    ['fs-c-dock', 'command', 'Your hull is critical. Dock for repairs.'],
    ['fs-c-pods', 'command', 'The tug has another pod aboard. Keep them covered.'],
    ['fs-c-evac-half', 'command', 'Half of them are away. Hold that line.'],
    ['fs-c-bombard', 'command', 'Bombardment has started. Anyone still loading is gone.'],
    ['fs-c-last', 'command', 'Last transport is away. Well flown.'],
    ['fs-c-flagship', 'command', 'There she is. The Last Reckoning.'],
    ['fs-c-arena', 'command', 'Vigil simulator is live. The waves will not stop. Show me how long you last.'],
    ['fs-c-arena-ace', 'command', 'Simulated Auditor inbound. She cheats. So should you.'],
    // the wingman, Moth
    ['fs-w-form', 'wing', 'Moth on your wing. Lead the way.'],
    ['fs-w-kill1', 'wing', 'Splash one!'],
    ['fs-w-kill2', 'wing', 'Scratch another collector.'],
    ['fs-w-nice', 'wing', 'Good kill, Lead!'],
    ['fs-w-tail', 'wing', 'Lead, one on your tail. Break!'],
    ['fs-w-help', 'wing', 'I have one on me. I cannot shake it!'],
    ['fs-w-thanks', 'wing', 'He is off me. Thanks, Lead.'],
    ['fs-w-missile', 'wing', 'Missile! Roll, roll!'],
    ['fs-w-hit', 'wing', 'I am hit. Still flying.'],
    ['fs-w-down', 'wing', 'Wingman down! I see a pod. He is out.'],
    ['fs-w-eject', 'wing', 'Moth is out. Sorry, Lead. Ejecting!'],
    ['fs-w-attack', 'wing', 'Copy. Attacking your target.'],
    ['fs-w-cover', 'wing', 'Copy. Covering you.'],
    ['fs-w-shield', 'wing', 'Lead, your shields are gone. Pull out!'],
    ['fs-w-low', 'wing', 'Lead, your hull is in ribbons. Go easy.'],
    ['fs-w-cap', 'wing', 'Look at the size of that thing.'],
    ['fs-w-turrets', 'wing', 'Those turrets are tracking us. Stay fast.'],
    ['fs-w-ace', 'wing', 'That is her. The white ship, coming in high.'],
    ['fs-w-nebula', 'wing', 'I cannot see a thing in this soup.'],
    ['fs-w-clear', 'wing', 'Scope is clear.'],
    ['fs-w-bomber', 'wing', 'Bomber wing, low. I am on the leader.'],
    ['fs-w-mine', 'wing', 'Mine! It woke up. Shoot it!'],
    ['fs-w-final', 'wing', 'Whatever happens, Lead. It has been an honour.'],
    // the rival, Auditor Kraye
    ['fs-r-intro', 'rival', 'Lantern Flight. I am Auditor Kraye. Your account is overdue.'],
    ['fs-r-taunt1', 'rival', 'You fly well, for a debtor.'],
    ['fs-r-taunt2', 'rival', 'Every shot you fire is added to the bill.'],
    ['fs-r-hit', 'rival', 'A scratch. I will itemise it.'],
    ['fs-r-behind', 'rival', 'I am behind you, Lantern. I am always behind you.'],
    ['fs-r-retreat', 'rival', 'Enough. This audit is adjourned. I will collect another day.'],
    ['fs-r-return', 'rival', 'Did you think the ledger forgot you?'],
    ['fs-r-wingkill', 'rival', 'One lantern out. How many are left?'],
    ['fs-r-flagship', 'rival', 'You cannot stop a reckoning. You can only owe it.'],
    ['fs-r-death', 'rival', 'So. Paid... in full.'],
    ['fs-r-win', 'rival', 'Account closed.']
  ];
  const LINE = {};
  for (const l of LINES) LINE[l[0]] = l;
  const WHO = { narrator: ['NARRATOR', '#c9c2ff'], command: ['MARSHAL VASSKA', '#ffc46b'], wing: ['MOTH', '#7fe3c0'], rival: ['AUDITOR KRAYE', '#ff6a5a'], announcer: ['', '#ffffff'] };

  /* ---------- palette ---------- */
  const C = {
    hud: '#bfe6f5', dim: 'rgba(191,230,245,0.45)', amber: '#ffc46b', gold: '#ffd98a', foe: '#ff5a4a', friend: '#6fe3b0', obj: '#ffd166',
    ink: '#060a14', panel: 'rgba(8,13,24,0.72)', line: 'rgba(170,210,235,0.22)', shield: '#6fd6ff', hull: '#ffc46b', warn: '#ff7a3c', violet: '#c9c2ff'
  };
  /* glow colours for bolts, trails and fire, as r g b */
  const GC = {
    flux: [0.3, 0.95, 1.0], driver: [1.0, 0.7, 0.28], foe: [1.0, 0.28, 0.2], tur: [1.0, 0.3, 0.55], ally: [0.5, 1.0, 0.72], ace: [0.86, 0.76, 1.0],
    lantern: [1.0, 0.72, 0.34], tithe: [1.0, 0.22, 0.16], fire: [1.0, 0.56, 0.2], hot: [1.0, 0.9, 0.7], ember: [0.9, 0.22, 0.08], blue: [0.4, 0.6, 1.0],
    white: [0.9, 0.95, 1.0], lance: [0.75, 0.6, 1.0], green: [0.4, 1.0, 0.6], dust: [0.55, 0.65, 0.8], stasis: [0.55, 0.5, 1.0], gold: [1.0, 0.82, 0.4]
  };

  /* ---------- weapons ---------- */
  const PRIM = {
    flux: { name: 'FLUX BOLTS', rate: 0.1, dmg: 7, sh: 1.7, hu: 0.8, spd: 620, life: 1.5, gc: GC.flux, tip: 'Fast energy bolts. Strips shields.' },
    driver: { name: 'MASS DRIVER', rate: 0.23, dmg: 17, sh: 0.5, hu: 1.6, spd: 540, life: 1.7, gc: GC.driver, tip: 'Heavy slugs. Cracks hull and armour.' },
    lance: { name: 'ARC LANCE', charge: 1.0, dmg: 150, sh: 1.1, hu: 1.25, range: 1200, gc: GC.lance, tip: 'Hold to charge, release to pierce.' }
  };
  const SEC = {
    seeker: { name: 'SEEKER', dmg: 64, big: 0.6, spd: 260, turn: 2.8, life: 6, lock: 0.95, gc: GC.white, tip: 'Locks on and chases fighters.' },
    breaker: { name: 'BREAKER', dmg: 95, big: 2.6, spd: 175, turn: 1.3, life: 10, lock: 0.5, gc: GC.driver, tip: 'Slow torpedo. Wrecks turrets and subsystems.' },
    stasis: { name: 'STASIS PULSE', dmg: 8, big: 1, spd: 320, turn: 3.2, life: 5, lock: 0.7, stun: 7, gc: GC.stasis, tip: 'Freezes a ship and drops its shield.' }
  };

  /* ---------- the hangar: five craft, unlocked by campaign missions flown (the Heron by beating its owner) ---------- */
  const CRAFT = [
    { id: 'wren', name: 'WREN', role: 'Line fighter', spd: 106, turn: 1.95, sh: 100, hu: 100, prim: ['flux', 'driver'], sec: [['seeker', 6]], need: 0, tint: '#e0a94e',
      blurb: 'The Reach built four hundred of them. Honest, forgiving, and good at everything.' },
    { id: 'mayfly', name: 'MAYFLY', role: 'Interceptor', spd: 130, turn: 2.4, sh: 70, hu: 62, prim: ['flux'], sec: [['seeker', 8]], need: 3, tint: '#58c7b4', quad: true,
      blurb: 'All engine and four linked flux guns. Nothing catches it. Very little protects it.' },
    { id: 'anvil', back: 33, name: 'ANVIL', role: 'Heavy striker', spd: 88, turn: 1.55, sh: 140, hu: 175, prim: ['driver', 'lance'], sec: [['breaker', 6], ['seeker', 4]], need: 5, tint: '#d8763c',
      blurb: 'A flying armour plate with an arc lance under the chin. Built to open capital ships.' },
    { id: 'corona', name: 'CORONA', role: 'Prototype', spd: 120, turn: 2.2, sh: 135, hu: 95, prim: ['flux', 'lance'], sec: [['seeker', 8], ['stasis', 3]], need: 8, tint: '#9f8cff',
      blurb: 'Tallow Yard\u2019s last design: a ring drive, a lance, and pulses that stop a ship cold.' },
    { id: 'heron', name: 'HERON', role: 'Captured Auditor mount', spd: 126, turn: 2.3, sh: 120, hu: 110, prim: ['flux', 'driver'], sec: [['seeker', 10], ['stasis', 2]], need: 99, tint: '#e8e6f2',
      blurb: 'Kraye\u2019s own ship, taken at the Last Reckoning. Entered in a new ledger.' }
  ];
  const CRAFT_BY = {};
  for (const c of CRAFT) CRAFT_BY[c.id] = c;

  /* ---------- fighters. gun: damage, seconds between shots, shots in a burst, rest after it, bolt speed, aim error ---------- */
  const KIND = {
    bailiff: { name: 'BAILIFF', cls: 'Interceptor', hu: 30, sh: 14, spd: 96, turn: 1.6, r: 7, gun: [7, 0.14, 5, 1.1, 440, 0.026], score: 100, mesh: 'bailiff', gc: GC.foe, eng: GC.tithe },
    assessor: { name: 'ASSESSOR', cls: 'Gunship', hu: 110, sh: 70, spd: 62, turn: 1.0, r: 10, gun: [9, 0.18, 6, 1.1, 410, 0.028], score: 250, mesh: 'assessor', gc: GC.foe, eng: GC.tithe, msl: true },
    levy: { name: 'LEVY', cls: 'Bomber', hu: 80, sh: 30, spd: 56, turn: 0.9, r: 11, gun: [6, 0.22, 4, 2.0, 400, 0.04], score: 220, mesh: 'levy', gc: GC.foe, eng: GC.tithe, torp: true },
    auditor: { name: 'AUDITOR', cls: 'Ace', hu: 200, sh: 150, spd: 116, turn: 2.0, r: 8, gun: [8, 0.11, 7, 0.9, 520, 0.02], score: 1500, mesh: 'heron', gc: GC.ace, eng: GC.ace, ace: true, msl: true },
    wing: { name: 'LANTERN', cls: 'Wingman', hu: 120, sh: 100, spd: 104, turn: 1.9, r: 7, gun: [7, 0.13, 6, 0.8, 600, 0.03], score: 0, mesh: 'wren', gc: GC.flux, eng: GC.lantern }
  };

  /* ---------- materials: the sky (nebulae, stars, sun), planets, additive glow, shield shells ---------- */
  const N3 = `
  float h3(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 0.0)), h3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
               mix(mix(h3(i + vec3(0.0, 0.0, 1.0)), h3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 1.0)), h3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }
  float f3(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * n3(p); p = p * 2.03 + vec3(11.3, 7.1, 3.7); a *= 0.5; } return s * 1.07; }
  `;
  const SKY = G3.material(N3 + `
  uniform vec3 uA, uB, uC, uSunD, uSunC, uPd, uAtm; uniform vec4 uK;   // uK: nebula strength, scale, seed, haze (1 = inside a cloud)
  uniform float uPr;                                                    // the planet's angular radius, for its halo
  void main() {
    vec3 d = normalize(vW - uEye), q = d * uK.y + uK.z;
    float w = f3(q * 0.9 + 4.0);
    float n1 = f3(q + vec3(w * 1.6, w * 0.7, -w * 1.1));
    float n2 = f3(q * 1.9 - vec3(w, -w * 0.5, w * 0.8) + 9.0);
    float lane = smoothstep(0.3, 0.62, f3(q * 2.6 + vec3(21.0, w * 2.0, 5.0)));     // dark dust cut into the glow
    float m1 = smoothstep(0.4, 0.8, n1) * uK.x, m2 = smoothstep(0.44, 0.84, n2) * uK.x;
    vec3 col = uC * (0.5 + 0.7 * w);
    col += uA * m1 * (0.25 + 0.75 * lane) + uB * m2 * (0.3 + 0.7 * lane) + (uA + uB) * m1 * m2 * 0.9;
    float veil = 1.0 - 0.8 * clamp(max(m1, m2), 0.0, 1.0);
    for (int k = 0; k < 2; k++) {
      float sc = k == 0 ? 84.0 : 170.0; vec3 g = d * sc, id = floor(g);
      float r = h3(id + 3.1);
      vec3 c = id + 0.5 + (vec3(h3(id + 1.7), h3(id + 5.3), h3(id + 8.9)) - 0.5) * 0.6;
      float s = smoothstep(0.22, 0.0, length(g - c)) * smoothstep(0.86, 1.0, r);
      col += mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.84, 0.66), h3(id + 12.0)) * s * veil * (k == 0 ? 1.1 : 0.6);
    }
    float sd = max(dot(d, uSunD), 0.0);
    col += uSunC * (pow(sd, 2600.0) * 4.0 + pow(sd, 240.0) * 0.55 + pow(sd, 14.0) * 0.12);
    if (uPr > 0.0) {
      float pa = acos(clamp(dot(d, uPd), -1.0, 1.0)) - uPr;
      vec3 side = normalize(d - uPd * dot(d, uPd) + 0.0001);
      col += uAtm * exp(-max(pa, 0.0) * 26.0) * (0.12 + 0.5 * smoothstep(-0.2, 0.7, dot(side, uSunD)));
    }
    o = vec4(mix(col, uFog, uK.w), 1.0);
  }`);
  const PLANET = G3.material(N3 + `
  uniform vec3 uCtr, uP1, uP2, uAtm; uniform vec4 uPk;        // uPk: style (0 banded giant, 1 rock and ice), seed, haze, bands
  void main() {
    vec3 n = normalize(vW - uCtr), v = normalize(uEye - vW);
    if (dot(n, v) < 0.0) discard;                         // the far side: nothing writes depth out here, so it must not draw
    float lam = dot(n, uSun), day = smoothstep(-0.1, 0.4, lam);
    vec3 q = n * 2.1 + uPk.y; float t, w = f3(q * 1.4);
    if (uPk.x < 0.5) t = 0.5 + 0.5 * sin(n.y * uPk.w + w * 4.0 + f3(q * vec3(0.5, 5.0, 0.5)) * 3.0);
    else t = mix(smoothstep(0.3, 0.72, f3(q * 1.7 + w * 0.6)), f3(q * 6.0), 0.35);
    vec3 col = mix(uP1, uP2, t) * (0.62 + 0.32 * f3(q * 9.0));
    float rim = pow(1.0 - max(dot(n, v), 0.0), 2.6);
    vec3 lit = col * uSunCol * (0.018 + day * 0.85) + uAtm * rim * (0.08 + day * 0.8);
    o = vec4(mix(lit, uFog, uPk.z), 1.0);
  }`);
  /* additive light: vertex colour falls from the centre of a sprite to black at its rim; squaring it gives a soft core */
  const GLOW = G3.material(`
  void main() { float t = max(vCol.r, max(vCol.g, vCol.b)); o = vec4(vCol * t * (1.0 + 1.5 * t * t) * uAlpha * (1.0 - 0.8 * fogAt()), 0.0); }`);
  /* a shield seen only where it is struck or seen edge-on: an ellipsoid with its true normal worked out per pixel */
  const SHIELD = G3.material(`
  uniform vec3 uCtr, uInv; uniform vec2 uRot;
  void main() {
    vec3 d = vW - uCtr; float lx = d.x * uRot.x + d.z * uRot.y, lz = d.z * uRot.x - d.x * uRot.y;
    vec3 nl = vec3(lx, d.y, lz) * uInv;
    vec3 n = normalize(vec3(nl.x * uRot.x - nl.z * uRot.y, nl.y, nl.x * uRot.y + nl.z * uRot.x));
    float f = 1.0 - abs(dot(n, normalize(uEye - vW)));
    float band = 0.82 + 0.18 * sin(d.y * uInv.y * 60.0 + lx * uInv.x * 30.0);
    o = vec4(vCol * (pow(f, 4.0) * 1.2 + 0.02) * band * uAlpha, 0.0); }`);

  /* ---------- model kit. Models are built nose toward +x, y up, +z the right wing ---------- */
  /* a hull turned from cross-sections [x, half-height, half-width, y offset]; n sides, flat on top */
  function lathe(g, s, n, col, off) {
    if (off === undefined) off = PI / n;
    const ring = (k, i) => { const a = off + i / n * TAU, q = s[k]; return [q[0], (q[3] || 0) + Math.sin(a) * q[1], Math.cos(a) * q[2]]; };
    for (let k = 0; k < s.length - 1; k++) for (let i = 0; i < n; i++)
      g.quad(ring(k, i), ring(k, i + 1), ring(k + 1, i + 1), ring(k + 1, i), typeof col === 'function' ? col(k, i) : col);
    for (const k of [0, s.length - 1]) if (s[k][1] > 0.01) for (let i = 1; i < n - 1; i++) g.tri(ring(k, 0), ring(k, i), ring(k, i + 1), typeof col === 'function' ? col(k, 5) : col);
  }
  /* a flat plate: outline [x, z, y offset] extruded th thick (wings, blades, panels) */
  function slab(g, pts, th, col, top) {
    const n = pts.length, h = th / 2, P = (i, s) => [pts[i][0], (pts[i][2] || 0) + s * h, pts[i][1]];
    for (let i = 1; i < n - 1; i++) { g.tri(P(0, 1), P(i, 1), P(i + 1, 1), top || col); g.tri(P(0, -1), P(i, -1), P(i + 1, -1), col); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; g.quad(P(i, -1), P(j, -1), P(j, 1), P(i, 1), col); }
  }
  /* an upright plate: outline [x, y] at depth z, th thick (fins, keels, ribs) */
  function fin(g, pts, z, th, col) {
    const n = pts.length, h = th / 2, P = (i, s) => [pts[i][0], pts[i][1], z + s * h];
    for (let i = 1; i < n - 1; i++) { g.tri(P(0, 1), P(i, 1), P(i + 1, 1), col); g.tri(P(0, -1), P(i, -1), P(i + 1, -1), col); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; g.quad(P(i, -1), P(j, -1), P(j, 1), P(i, 1), col); }
  }
  /* a ring around the x axis (ax 0) or the y axis (ax 1): radius R, tube r, N segments, n-sided tube */
  function torus(g, R, r, N, n, col, ax, x0, rx) {
    const P = (i, j) => {
      const A = i / N * TAU, B = j / n * TAU + PI / n, d = R + r * Math.cos(B), t = (rx || r) * Math.sin(B);
      return ax ? [Math.cos(A) * d, (x0 || 0) + t, Math.sin(A) * d] : [(x0 || 0) + t, Math.cos(A) * d, Math.sin(A) * d];
    };
    for (let i = 0; i < N; i++) for (let j = 0; j < n; j++) g.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), typeof col === 'function' ? col(i, j) : col);
  }
  /* a lump of rock or slag */
  function rock(g, x, y, z, r, rnd, c1, c2) {
    const n = 7, m = 5, off = [], sx = 0.7 + rnd() * 0.6, sy = 0.6 + rnd() * 0.5, sz = 0.7 + rnd() * 0.6, ph = rnd() * TAU;
    for (let i = 0; i < (m + 1) * n; i++) off.push(0.74 + rnd() * 0.5);
    const pt = (i, j) => { const th = j / m * PI, a = (i % n) / n * TAU + ph, s = Math.sin(th), k = (j === 0 || j === m) ? 0.85 : off[j * n + (i % n)]; return [x + Math.cos(a) * s * r * k * sx, y + Math.cos(th) * r * k * sy, z + Math.sin(a) * s * r * k * sz]; };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1), col = rnd() < 0.3 ? c2 : c1;
      if (j === 0) g.tri(a, c, d, col); else if (j === m - 1) g.tri(a, b, d, col); else { g.tri(a, b, c, col); g.tri(a, c, d, col); }
    }
  }
  /* scattered plating and machinery over a rectangle of deck */
  function greeble(g, rnd, x0, x1, y, z0, z1, n, size, cols, down) {
    for (let i = 0; i < n; i++) {
      const s = size * (0.4 + rnd()), sx = s * (1 + rnd() * 2.5), sz = s * (0.6 + rnd() * 1.4), sy = s * (0.25 + rnd() * 0.6);
      g.box(lerp(x0, x1, rnd()), y + (down ? -sy : sy) * 0.5, lerp(z0, z1, rnd()), sx, sy, sz, cols[Math.floor(rnd() * cols.length)], 0.86);
    }
  }
  function vtx(g, x, y, z, r, gg, b, paint) { g.v.push(x, y, z, r, gg, b, paint || 0); }

  const LC = { bone: '#b6b1a4', pale: '#ccc7ba', grey: '#6c7079', dark: '#2e323c', teal: '#2f6f7a', glass: '#12262e', amber: '#ffc46b', cargo: '#7c6247' };
  const TC = { g1: '#2b2d38', g2: '#3a3d4c', ox: '#5c1d27', brass: '#7d6238', k: '#16171d', red: '#ff4a30', lamp: '#ffae6a' };

  /* ---------- fighters. Each: mesh, engine nozzles [x, y, z, size], gun muzzles ---------- */
  const FIGHTERS = {
    wren() {
      const g = G3.geo(), B = LC.bone; g.jit = 0.05;
      lathe(g, [[7.6, 0, 0], [5, 0.55, 0.7], [2, 1.0, 1.25], [-2.5, 1.1, 1.45], [-5.4, 0.8, 1.1]], 6, B);
      lathe(g, [[4.6, 0.05, 0.1, 0.5], [3.2, 0.5, 0.6, 0.85], [1.4, 0.55, 0.62, 1.0], [-0.2, 0.15, 0.3, 1.0]], 5, LC.glass);
      for (const s of [1, -1]) {
        slab(g, [[1.8, 1.1 * s], [-1.2, 6.6 * s, -0.35], [-3.6, 6.9 * s, -0.4], [-4.2, 1.1 * s]], 0.32, B, LC.pale);
        g.paint = 1; slab(g, [[-1.3, 6.4 * s, -0.34], [-1.9, 7.5 * s, -0.42], [-3.9, 7.6 * s, -0.45], [-3.6, 6.7 * s, -0.39]], 0.42, '#ffffff'); g.paint = 0;
        g.rod(-3.4, -0.1, 2.3 * s, 0.85, 4.4, 6, LC.grey, 0.62); g.rod(-5.8, -0.1, 2.3 * s, 0.5, 0.5, 6, LC.dark);
        fin(g, [[-2.2, 0.8], [-5.2, 3.3], [-6.2, 3.3], [-5.4, 0.7]], 1.15 * s, 0.22, B);
        g.rod(1.6, -0.45, 5.2 * s, 0.16, 4.2, 4, LC.dark);
      }
      g.paint = 1; lathe(g, [[5.02, 0.57, 0.72], [4.3, 0.72, 0.92]], 6, '#ffffff'); g.paint = 0;
      return { mesh: g.build(), eng: [[-6.1, -0.1, 2.3, 1.5], [-6.1, -0.1, -2.3, 1.5]], guns: [[3.8, -0.45, 5.2], [3.8, -0.45, -5.2]] };
    },
    mayfly() {
      const g = G3.geo(), B = LC.pale; g.jit = 0.05;
      lathe(g, [[8.6, 0, 0], [5.5, 0.45, 0.5], [1, 0.8, 0.85], [-3, 0.9, 0.95], [-6, 0.7, 0.75]], 6, B);
      lathe(g, [[4.6, 0.05, 0.1, 0.4], [3.1, 0.4, 0.45, 0.68], [1.3, 0.45, 0.5, 0.82], [0, 0.1, 0.2, 0.82]], 5, LC.glass);
      for (const s of [1, -1]) {
        slab(g, [[-3.6, 0.8 * s], [-0.2, 5.6 * s, 0.3], [-1.7, 5.9 * s, 0.3], [-5.3, 0.8 * s]], 0.24, B, LC.bone);
        g.paint = 1; slab(g, [[-0.1, 5.5 * s, 0.31], [1.5, 6.5 * s, 0.34], [0.9, 6.7 * s, 0.34], [-1.7, 5.95 * s, 0.31]], 0.3, '#ffffff'); g.paint = 0;
        slab(g, [[4.3, 0.45 * s], [3.4, 2.3 * s], [2.8, 2.3 * s], [3.0, 0.5 * s]], 0.14, LC.grey);
        fin(g, [[-3.5, 0.6], [-6.2, 2.7], [-6.9, 2.7], [-6.2, 0.5]], 0.75 * s, 0.18, B);
        g.rod(1.0, -0.3, 1.25 * s, 0.14, 3.4, 4, LC.dark); g.rod(0.3, 0.3, 5.6 * s, 0.13, 3.0, 4, LC.dark);
      }
      g.rod(-6.7, 0, 0, 1.0, 2.0, 8, LC.grey, 0.8);
      g.paint = 1; lathe(g, [[-1, 0.83, 0.88], [-1.9, 0.87, 0.92]], 6, '#ffffff'); g.paint = 0;
      return { mesh: g.build(), eng: [[-7.8, 0, 0, 2.1]], guns: [[2.7, -0.3, 1.25], [2.7, -0.3, -1.25], [1.8, 0.3, 5.6], [1.8, 0.3, -5.6]] };
    },
    anvil() {
      const g = G3.geo(), B = LC.bone; g.jit = 0.06;
      lathe(g, [[6.2, 0.3, 0.7], [4.4, 1.3, 2.0], [-3, 1.6, 2.5], [-6, 1.2, 2.1]], 8, (k, i) => (i === 1 ? LC.pale : i === 5 ? LC.grey : B));
      lathe(g, [[4.9, 0.1, 0.2, 0.9], [3.6, 0.6, 0.8, 1.5], [2, 0.65, 0.85, 1.72], [0.8, 0.2, 0.4, 1.72]], 5, LC.glass);
      g.box(-1.6, 1.65, 0, 4.6, 0.4, 3.0, LC.grey, 0.85);
      for (const s of [1, -1]) {
        slab(g, [[2, 2.0 * s], [1.2, 6.0 * s], [-3.5, 6.0 * s], [-4.6, 2.0 * s]], 0.7, B, LC.pale);
        g.rod(-0.8, 0, 6.7 * s, 1.1, 6.6, 6, LC.grey, 0.9); g.rod(2.9, 0, 6.7 * s, 0.6, 1.0, 6, LC.dark, 0.3);
        g.paint = 1; g.rod(-0.6, 0, 6.7 * s, 1.16, 1.2, 6, '#ffffff', 1.12); g.paint = 0;
        fin(g, [[-3, 1.3], [-5.5, 4.2], [-6.8, 4.2], [-6, 1.2]], 1.9 * s, 0.3, B);
        g.rod(-6.5, 0, 1.15 * s, 1.05, 1.6, 8, LC.dark, 1.2);
      }
      g.rod(4.6, -1.5, 0, 0.42, 7.5, 6, LC.dark, 0.3); g.box(1.6, -1.5, 0, 2.4, 0.9, 1.2, LC.grey);
      g.paint = 1; lathe(g, [[4.42, 1.33, 2.04], [3.6, 1.42, 2.14]], 8, '#ffffff'); g.paint = 0;
      return { mesh: g.build(), eng: [[-7.5, 0, 1.15, 1.7], [-7.5, 0, -1.15, 1.7]], guns: [[3.4, 0, 6.7], [3.4, 0, -6.7]], lance: [8.4, -1.5, 0] };
    },
    corona() {
      const g = G3.geo(), B = LC.pale; g.jit = 0.05;
      lathe(g, [[8.2, 0, 0], [4.5, 0.6, 0.9], [0, 1.0, 1.5], [-4, 0.8, 1.2], [-5.6, 0.4, 0.7]], 6, B);
      lathe(g, [[4.4, 0.05, 0.1, 0.55], [3, 0.45, 0.55, 0.9], [1.2, 0.5, 0.6, 1.05], [0, 0.1, 0.25, 1.05]], 5, LC.glass);
      for (const s of [1, -1]) {
        slab(g, [[3, 1.0 * s], [-3.4, 6.2 * s, -0.3], [-4.9, 6.2 * s, -0.3], [-5.0, 1.0 * s]], 0.26, B, LC.bone);
        g.paint = 1; slab(g, [[-3.5, 6.0 * s, -0.3], [-3.9, 6.9 * s, -0.36], [-5.0, 6.9 * s, -0.36], [-4.9, 6.1 * s, -0.3]], 0.34, '#ffffff'); g.paint = 0;
        g.rod(1.4, -0.2, 2.2 * s, 0.15, 3.6, 4, LC.dark);
      }
      torus(g, 3.1, 0.3, 14, 4, (i) => (i % 2 ? LC.bone : LC.grey), 0, -4.6, 0.9);
      g.paint = 1; torus(g, 3.16, 0.18, 14, 4, '#ffffff', 0, -4.2, 0.3); g.paint = 0;
      fin(g, [[-3.4, 0.7], [-4.2, 2.95], [-5.0, 2.95], [-5.0, 0.6]], 0, 0.2, B); fin(g, [[-3.6, -0.7], [-4.2, -2.95], [-5.0, -2.95], [-5.0, -0.6]], 0, 0.2, B);
      g.rod(-5.9, 0, 0, 0.8, 1.4, 8, LC.dark, 1.0); g.rod(5.4, -0.75, 0, 0.22, 4.5, 5, LC.dark);
      return { mesh: g.build(), eng: [[-6.8, 0, 0, 2.0]], guns: [[3.2, -0.2, 2.2], [3.2, -0.2, -2.2]], lance: [7.7, -0.75, 0], ring: [-4.6, 3.1] };
    },
    heron() {
      const g = G3.geo(), B = '#d6d5e2'; g.jit = 0.04;
      lathe(g, [[9.6, 0, 0], [6, 0.35, 0.4], [2, 0.8, 0.9], [-2.5, 1.0, 1.2], [-5.5, 0.6, 0.8]], 5, B);
      lathe(g, [[4.2, 0.05, 0.1, 0.5], [2.9, 0.4, 0.45, 0.82], [1.1, 0.45, 0.5, 0.95], [-0.2, 0.1, 0.2, 0.95]], 5, '#0d0e14');
      for (const s of [1, -1]) {
        slab(g, [[0.6, 1.0 * s], [-1.5, 4.2 * s, 0.5], [-3.6, 4.4 * s, 0.5], [-3.9, 1.0 * s]], 0.3, B, '#e6e5f0');
        g.paint = 1; slab(g, [[-1.5, 4.2 * s, 0.5], [4.0, 7.3 * s, 1.3], [2.5, 7.6 * s, 1.3], [-3.6, 4.4 * s, 0.5]], 0.22, '#ffffff'); g.paint = 0;
        g.rod(-6.6, 0, 0.7 * s, 0.34, 3.2, 4, '#8a8996', 0.1);
        g.rod(2.4, 1.3, 7.35 * s, 0.13, 3.2, 4, '#30313c');
      }
      g.paint = 1; fin(g, [[-1, 0.9], [-5.6, 4.0], [-6.6, 4.0], [-5, 0.8]], 0, 0.2, '#ffffff'); g.paint = 0;
      g.rod(-5.9, 0, 0, 0.75, 1.2, 6, '#30313c', 0.9);
      return { mesh: g.build(), eng: [[-6.6, 0, 0, 1.8]], guns: [[4.0, 1.3, 7.35], [4.0, 1.3, -7.35]] };
    },
    bailiff() {
      const g = G3.geo(); g.jit = 0.06;
      lathe(g, [[8, 0, 0], [3, 0.7, 0.9], [-3, 0.9, 1.1], [-6, 0.4, 0.5]], 4, (k, i) => (i < 2 ? TC.g2 : TC.g1), 0);
      for (const s of [1, -1]) {
        slab(g, [[-4.5, 0.8 * s], [2.6, 5.5 * s, -1.6], [1.2, 5.9 * s, -1.7], [-5.6, 1.0 * s]], 0.26, TC.g1, TC.g2);
        slab(g, [[2.6, 5.5 * s, -1.6], [5.2, 6.1 * s, -1.9], [1.2, 5.9 * s, -1.7]], 0.2, TC.ox);
        g.rod(3.0, -1.7, 5.7 * s, 0.14, 3.6, 4, TC.k);
      }
      fin(g, [[-2, 0.8], [-6, 3.2], [-6.9, 3.2], [-5.5, 0.6]], 0, 0.2, TC.ox);
      g.box(2.4, 0.62, 0, 2.6, 0.2, 0.5, TC.red); g.rod(-6.2, 0, 0, 0.62, 1.0, 6, TC.k, 0.8);
      return { mesh: g.build(), eng: [[-6.9, 0, 0, 1.5]], guns: [[4.8, -1.7, 5.7], [4.8, -1.7, -5.7]] };
    },
    assessor() {
      const g = G3.geo(); g.jit = 0.06;
      for (const s of [1, -1]) {
        g.at(0, 0, 3.3 * s);
        lathe(g, [[7.2, 0, 0], [4, 0.9, 1.0], [-4, 1.1, 1.2], [-6.5, 0.8, 0.9]], 6, (k, i) => (i === 1 ? TC.g2 : TC.g1));
        g.rod(-7.0, 0, 0, 0.8, 1.0, 6, TC.k, 1.0); g.box(1, 1.0, 0, 5, 0.3, 1.0, TC.ox);
        g.at(0, 0, 0);
        slab(g, [[1, 4.3 * s], [-1, 7.2 * s, -0.5], [-4, 7.2 * s, -0.5], [-4.6, 4.3 * s]], 0.3, TC.g1, TC.g2);
      }
      g.box(-0.5, 0, 0, 5.2, 0.6, 6.6, TC.g1);
      lathe(g, [[4.2, 0, 0, -0.7], [2, 0.9, 1.0, -0.7], [-3, 1.0, 1.1, -0.7], [-4.2, 0.5, 0.6, -0.7]], 6, TC.g2);
      g.rod(5.2, -1.0, 0, 0.3, 5, 5, TC.k); g.ball(-2.4, 0.8, 0, 1.0, TC.ox, 6); g.box(0.6, -0.1, 0, 1.6, 0.5, 0.8, TC.red);
      return { mesh: g.build(), eng: [[-7.6, 0, 3.3, 1.6], [-7.6, 0, -3.3, 1.6]], guns: [[7.4, 0, 3.3], [7.4, 0, -3.3], [7.8, -1.0, 0]] };
    },
    levy() {
      const g = G3.geo(); g.jit = 0.06;
      lathe(g, [[6.2, 0, 0], [3.5, 1.1, 1.6], [-3, 1.4, 2.2], [-6, 0.8, 1.4]], 6, (k, i) => (i === 1 ? TC.g2 : TC.g1));
      for (const s of [1, -1]) {
        slab(g, [[3, 1.5 * s], [0, 9.0 * s, -0.5], [-3, 9.6 * s, -0.6], [-6, 6.0 * s, -0.3], [-5, 1.5 * s]], 0.5, TC.g1, TC.g2);
        slab(g, [[0.2, 8.6 * s, -0.5], [0.6, 10.6 * s, -0.7], [-3.2, 10.4 * s, -0.7], [-3, 9.3 * s, -0.6]], 0.36, TC.ox);
        g.rod(0, -1.35, 2.7 * s, 0.62, 6, 6, TC.k); g.ball(3.0, -1.35, 2.7 * s, 0.6, TC.red, 5);
        fin(g, [[-3.4, 0.9], [-6, 3], [-6.8, 3], [-6, 0.7]], 3.0 * s, 0.24, TC.ox);
        g.rod(-6.2, 0, 1.0 * s, 0.7, 1.0, 6, TC.k, 0.9);
      }
      g.box(1.5, 1.2, 0, 2.6, 0.3, 1.0, TC.brass);
      return { mesh: g.build(), eng: [[-6.9, 0, 1.0, 1.4], [-6.9, 0, -1.0, 1.4]], guns: [[6.2, 0, 0.5], [6.2, 0, -0.5]] };
    }
  };
  const MODELS = {};
  const fighter = name => MODELS[name] || (MODELS[name] = FIGHTERS[name]());

  /* ---------- small things ---------- */
  let SM = null;
  function smallModels() {
    if (SM) return SM;
    const m = {}; let g;
    g = G3.geo(); g.ball(0, 0, 0, 1, '#000000', 18); m.dome = g.build();
    g = G3.geo(); g.ball(0, 0, 0, 1, '#888888', 64); m.planet = g.build();
    g = G3.geo(); g.paint = 1; g.ball(0, 0, 0, 1, '#ffffff', 14); m.shell = g.build();
    g = G3.geo(); g.paint = 1; g.ball(0, 0, 0, 1, '#ffffff', 30); m.bubble = g.build();
    // a beam of light: bright at the lamp, gone at the far end
    g = G3.geo();
    for (let i = 0; i < 10; i++) {
      const a0 = i / 10 * TAU, a1 = (i + 1) / 10 * TAU;
      vtx(g, 0, 0, 0, 0.7, 0.7, 0.7, 1); vtx(g, 1, Math.sin(a0) * 0.13, Math.cos(a0) * 0.13, 0, 0, 0, 1); vtx(g, 1, Math.sin(a1) * 0.13, Math.cos(a1) * 0.13, 0, 0, 0, 1);
    }
    m.beam = g.build();
    g = G3.geo(); g.rod(0, 0, 0, 0.3, 3.0, 5, '#d4d4de', 0.12); for (const s of [1, -1]) { slab(g, [[-0.6, 0.2 * s], [-1.5, 0.9 * s], [-1.5, 0.2 * s]], 0.06, '#8a8c98'); fin(g, [[-0.6, 0.2 * s], [-1.5, 0.9 * s], [-1.5, 0.2 * s]], 0, 0.06, '#8a8c98'); } m.missile = g.build();
    g = G3.geo(); g.rod(0, 0, 0, 0.9, 6, 6, TC.g1, 0.7); g.ball(3.2, 0, 0, 0.85, TC.red, 6); for (const s of [1, -1]) { slab(g, [[-1.5, 0.7 * s], [-3, 2 * s], [-3, 0.7 * s]], 0.14, TC.ox); fin(g, [[-1.5, 0.7 * s], [-3, 2 * s], [-3, 0.7 * s]], 0, 0.14, TC.ox); } m.torp = g.build();
    g = G3.geo(); g.jit = 0.1; g.ball(0, 0, 0, 3, TC.g1, 8);
    for (let i = 0; i < 6; i++) { g.at(0, 0, 0, i / 6 * TAU); g.rod(3.9, 0, 0, 0.55, 2.6, 4, TC.ox, 0.04); }
    g.at(0, 0, 0); g.cyl(0, 2.6, 0, 0.55, 2.6, 4, TC.ox, 0); g.cyl(0, -2.6, 0, 0.55, -2.6, 4, TC.ox, 0); g.box(0, 0, 0, 6.2, 0.5, 0.5, TC.brass); g.box(0, 0, 0, 0.5, 0.5, 6.2, TC.brass); m.mine = g.build();
    g = G3.geo(); g.paint = 1;
    { const s = 2.2, T = [0, s * 1.3, 0], Bt = [0, -s * 1.3, 0], q = [[s, 0, 0], [0, 0, s], [-s, 0, 0], [0, 0, -s]]; for (let i = 0; i < 4; i++) { g.tri(T, q[i], q[(i + 1) % 4], i % 2 ? '#ffffff' : '#c8c8c8'); g.tri(Bt, q[i], q[(i + 1) % 4], i % 2 ? '#9a9a9a' : '#e0e0e0'); } }
    g.paint = 0; torus(g, 3.6, 0.18, 12, 4, '#59606e', 1); torus(g, 3.6, 0.18, 12, 4, '#59606e', 0); m.pickup = g.build();
    g = G3.geo(); g.jit = 0.04; lathe(g, [[2.6, 0, 0], [1.6, 1, 1], [-1.6, 1, 1], [-2.6, 0.5, 0.5]], 6, LC.pale); lathe(g, [[0.4, 1.06, 1.06], [-0.4, 1.06, 1.06]], 6, '#d98a2c'); m.pod = g.build();
    // a Tithe listening relay: a mast, three ears, a ring
    g = G3.geo(); g.jit = 0.06; g.cyl(0, -10, 0, 1.4, 20, 6, TC.g2, 0.8); g.ball(0, 0, 0, 3.2, TC.g1, 8);
    for (let i = 0; i < 3; i++) { g.at(0, 0, 0, i / 3 * TAU + 0.3); slab(g, [[3, -2.5, 0], [14, -5, 5], [16, 0, 6.5], [14, 5, 5], [3, 2.5, 0]], 0.5, TC.g1, TC.ox); g.rod(9, 3, 0, 0.3, 12, 4, TC.brass); }
    g.at(0, 0, 0); torus(g, 7, 0.5, 12, 4, TC.brass, 1, -6); g.ball(0, 11, 0, 1.2, TC.red, 6); m.relay = g.build();
    // wreckage
    m.debris = [];
    g = G3.geo(); g.jit = 0.12; slab(g, [[-2, -1.4, 0], [1.6, -1.8, 0.5], [2.2, 1.0, 0.2], [-1.2, 1.7, -0.3]], 0.25, '#4a4d58', '#5d606c'); m.debris.push(g.build());
    g = G3.geo(); g.jit = 0.12; g.box(0, 0, 0, 4.4, 0.4, 0.4, '#3c3f4a'); g.box(0.8, 0.5, 0, 0.4, 1.4, 0.4, '#3c3f4a'); g.box(-1.2, -0.3, 0.4, 0.4, 0.4, 1.6, '#55402a'); m.debris.push(g.build());
    g = G3.geo(); g.jit = 0.15; rock(g, 0, 0, 0, 1.3, AG.u.rng(5), '#3a3c46', '#5a3024'); m.debris.push(g.build());
    // subsystems, drawn at each part's own size. Domes and collars take the faction colour.
    g = G3.geo(); g.jit = 0.06; g.cyl(0, 0, 0, 1.7, 0.7, 8, '#3c3f4b', 1.5); g.paint = 1; g.ball(0, 1.2, 0, 1.25, '#ffffff', 8); g.paint = 0;
    for (const s of [1, -1]) { g.rod(2.3, 1.35, 0.45 * s, 0.2, 3.2, 5, '#1c1d24'); g.rod(3.8, 1.35, 0.45 * s, 0.28, 0.5, 5, '#55585f'); } g.box(0.9, 1.35, 0, 1.0, 0.7, 1.5, '#3c3f4b'); m.turret = g.build();
    g = G3.geo(); g.jit = 0.06; g.cyl(0, 0, 0, 0.9, 0.5, 6, '#3c3f4b', 0.7); g.cyl(0, 0.5, 0, 0.4, 2.2, 5, '#55585f', 0.3);
    for (let i = 0; i < 3; i++) { g.at(0, 0, 0, i / 3 * TAU); fin(g, [[0.3, 2.2], [1.7, 3.0], [1.5, 4.6], [1.2, 4.5], [1.3, 3.2], [0.3, 2.7]], 0, 0.25, '#7a7c88'); }
    g.at(0, 0, 0); g.paint = 1; g.cyl(0, 2.6, 0, 0.7, 0.3, 6, '#ffffff', 0.7); g.paint = 0; m.emitter = g.build();
    g = G3.geo(); g.jit = 0.05; g.rod(-0.6, 0, 0, 1.0, 2.6, 10, '#22232b', 1.45); g.rod(0.9, 0, 0, 1.2, 0.5, 10, '#55585f', 1.2); g.paint = 1; g.rod(-1.7, 0, 0, 1.5, 0.3, 10, '#ffffff', 1.56); g.paint = 0;
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.78; g.box(0.2, Math.sin(a) * 1.3, Math.cos(a) * 1.3, 1.8, 0.3, 0.3, '#3c3f4b'); } m.engine = g.build();
    g = G3.geo(); g.jit = 0.05; g.box(0, 0.8, 0, 3.4, 1.6, 2.4, '#3a3d4c', 0.82); g.box(0.3, 2.1, 0, 2.3, 1.0, 1.7, '#454857', 0.78); g.box(1.38, 2.15, 0, 0.12, 0.34, 1.5, '#ffc88a');
    g.box(0.3, 1.2, 1.16, 2.0, 0.22, 0.1, '#ffb070'); g.box(0.3, 1.2, -1.16, 2.0, 0.22, 0.1, '#ffb070'); g.paint = 1; g.box(-0.3, 2.75, 0, 1.2, 0.3, 1.9, '#ffffff'); g.paint = 0; g.cyl(-0.9, 2.6, 0.5, 0.08, 1.8, 4, '#8a8c98', 0.04); m.bridge = g.build();
    g = G3.geo(); g.jit = 0.05; g.box(0, 0, 0, 3.4, 1.9, 2.8, '#30323e'); g.box(1.72, 0, 0, 0.1, 1.4, 2.2, '#08080c'); g.box(1.76, -0.62, 0, 0.1, 0.12, 2.0, '#ff5a40'); g.box(1.76, 0.62, 0, 0.1, 0.12, 2.0, '#ff5a40');
    g.paint = 1; g.box(1.2, 1.0, 0, 1.0, 0.2, 3.0, '#ffffff'); g.paint = 0; m.hangar = g.build();
    g = G3.geo(); g.jit = 0.05; g.cyl(0, 0, 0, 1.0, 2.2, 10, '#5a4a3a', 1.0); g.ball(0, 2.2, 0, 1.0, '#6a5846', 10, 0.5); g.cyl(0, 0.5, 0, 1.04, 0.25, 10, TC.ox, 1.04); g.cyl(0, 1.5, 0, 1.04, 0.25, 10, TC.brass, 1.04);
    g.cyl(1.2, 0, 0, 0.14, 2.6, 4, '#3c3f4b', 0.14); g.cyl(-1.2, 0, 0, 0.14, 2.6, 4, '#3c3f4b', 0.14); m.silo = g.build();
    g = G3.geo(); g.jit = 0.08; g.ball(0, 0, 0, 1.0, '#3a2026', 10); torus(g, 1.35, 0.14, 14, 4, TC.brass, 1); torus(g, 1.35, 0.14, 14, 4, TC.brass, 0); m.core = g.build();
    g = G3.geo(); g.jit = 0.2; g.box(0, 0.35, 0, 2.2, 0.7, 1.8, '#17171c', 0.6); g.box(0.4, 0.9, 0.2, 0.5, 1.2, 0.4, '#101014', 0.3); g.box(-0.5, 0.8, -0.3, 0.4, 0.9, 0.5, '#1c1410', 0.4); m.wreck = g.build();
    SM = m; return m;
  }

  /* ---------- capital ships and stations. A builder returns the hull mesh, a mesh of lit windows, collision boxes
     [cx, cy, cz, half x, half y, half z] in the ship's own frame, subsystems [type, x, y, z, up, size],
     engine glows, running lights [x, y, z, size, colour, blink] and searchlights ---------- */
  /* subsystem types: hit points, hit radius and centre height per unit of size, points */
  const PART = {
    turret: { name: 'TURRET', hp: 80, rk: 2.0, cy: 1.1, score: 150, mesh: 'turret' },
    emitter: { name: 'SHIELD EMITTER', hp: 270, rk: 2.4, cy: 2.8, score: 400, mesh: 'emitter' },
    engine: { name: 'ENGINE', hp: 380, rk: 1.8, cy: 0, score: 500, mesh: 'engine' },
    bridge: { name: 'BRIDGE', hp: 640, rk: 2.4, cy: 1.5, score: 1500, mesh: 'bridge' },
    hangar: { name: 'HANGAR', hp: 460, rk: 2.4, cy: 0, score: 600, mesh: 'hangar' },
    silo: { name: 'FUEL SILO', hp: 330, rk: 1.5, cy: 1.3, score: 500, mesh: 'silo' },
    core: { name: 'FORTRESS CORE', hp: 1150, rk: 1.25, cy: 0, score: 2500, mesh: 'core' }
  };

  /* the Tithe build long: a ribbed spine, a forked prow with a furnace in its throat, swept ledger plates, a keel */
  function titheHull(L, o) {
    const g = G3.geo(), gl = G3.geo(), rnd = AG.u.rng(o.seed || 11), w = L * 0.1, h = L * 0.075;
    g.jit = 0.07;
    const top = (k, i) => (i === 1 ? TC.g2 : i === 5 ? TC.k : TC.g1);
    const S = { boxes: [], parts: [], lights: [], beams: [], eng: [], R: L * 0.62 };
    lathe(g, [[-0.5 * L, h * 0.8, w * 0.9], [-0.3 * L, h, w * 1.1], [0, h * 0.95, w], [0.2 * L, h * 0.62, w * 0.78], [0.29 * L, h * 0.34, w * 0.6]], 8, top);
    for (const s of (o.prongs === 3 ? [1, 0, -1] : [1, -1])) {
      const tip = (s === 0 ? 0.57 : 0.5) * L;
      g.at(0, 0, s * w * 0.62);
      lathe(g, [[0.16 * L, h * 0.42, w * 0.34], [0.3 * L, h * 0.36, w * 0.28], [tip, h * 0.03, w * 0.03]], 6, top);
      fin(g, [[0.2 * L, h * 0.3], [0.34 * L, h * 0.62], [0.42 * L, h * 0.12]], 0, w * 0.06, TC.ox);
      S.lights.push([tip, 0, s * w * 0.62, L * 0.012, GC.tithe, 1.3 + s * 0.2]);
    }
    g.at(0, 0, 0);
    g.box(0.245 * L, 0, 0, 0.04 * L, h * 0.52, w * 0.92, TC.k);
    gl.box(0.272 * L, 0, 0, 0.02 * L, h * 0.3, w * 0.66, '#ff5030'); gl.box(0.285 * L, 0, 0, 0.012 * L, h * 0.12, w * 0.5, '#ffb070');
    S.lights.push([0.3 * L, 0, 0, L * 0.05, GC.tithe, 0]);
    for (const s of [1, -1]) {
      g.box(-0.14 * L, 0, s * w, 0.34 * L, h * 0.52, w * 0.3, TC.g2);
      g.box(-0.14 * L, h * 0.3, s * w, 0.3 * L, h * 0.08, w * 0.34, TC.ox);
      for (let i = 0; i < 30; i++) if (rnd() < 0.7) for (let r = -1; r <= 0; r++) if (rnd() < 0.75) gl.box((-0.3 + i * 0.0108) * L, (r + 0.2) * h * 0.2, s * w * 1.152, L * 0.0055, h * 0.05, w * 0.012, rnd() < 0.85 ? TC.lamp : TC.red);
      if (o.pods) {
        g.box(-0.02 * L, -h * 0.1, s * w * 1.85, 0.3 * L, h * 0.9, w * 0.75, TC.g1);
        g.box(-0.02 * L, h * 0.38, s * w * 1.85, 0.26 * L, h * 0.1, w * 0.5, TC.ox);
        g.box(-0.02 * L, -h * 0.1, s * w * 1.32, 0.12 * L, h * 0.3, w * 0.4, TC.g2);
        slab(g, [[-0.1 * L, w * 2.2 * s, -h * 0.1], [-0.22 * L, w * 3.0 * s, -h * 0.2], [-0.3 * L, w * 3.0 * s, -h * 0.2], [-0.17 * L, w * 2.2 * s, -h * 0.1]], h * 0.14, TC.ox);
        for (let i = 0; i < 12; i++) if (rnd() < 0.7) gl.box((-0.15 + i * 0.022) * L, -h * 0.05, s * w * 2.228, L * 0.008, h * 0.05, w * 0.012, TC.lamp);
        S.boxes.push([-0.02 * L, -h * 0.1, s * w * 1.85, 0.15 * L, 0.45 * h, 0.37 * w]);
        S.parts.push(['hangar', 0.13 * L, -h * 0.1, s * w * 1.85, 1, h * 0.27]);
        S.lights.push([-0.3 * L, -h * 0.2, s * w * 3.0, L * 0.01, GC.tithe, 0.7]);
      } else {
        slab(g, [[0.04 * L, w * 0.9 * s], [-0.18 * L, w * 2.3 * s, -h * 0.15], [-0.36 * L, w * 2.5 * s, -h * 0.2], [-0.3 * L, w * s]], h * 0.2, TC.g1, TC.g2);
        slab(g, [[-0.185 * L, w * 2.32 * s, -h * 0.15], [-0.28 * L, w * 3.0 * s, -h * 0.24], [-0.38 * L, w * 3.05 * s, -h * 0.26], [-0.36 * L, w * 2.52 * s, -h * 0.2]], h * 0.14, TC.ox);
        g.box(-0.2 * L, -h * 0.02, s * w * 1.6, 0.1 * L, h * 0.1, w * 0.5, TC.g2, 0.8);
        S.boxes.push([-0.22 * L, -h * 0.17, s * w * 1.6, 0.11 * L, 0.14 * h, 0.5 * w]);
        S.lights.push([-0.38 * L, -h * 0.26, s * w * 3.05, L * 0.01, GC.tithe, 0.7]);
      }
    }
    for (let i = 0; i < 7; i++) {
      const x = (-0.33 + i * 0.062) * L, t = h * (0.5 + 0.5 * Math.sin(i / 6 * PI));
      fin(g, [[x, h * 0.82], [x - 0.016 * L, h * 0.82 + t], [x - 0.04 * L, h * 0.82 + t], [x - 0.036 * L, h * 0.82]], 0, w * 0.14, i % 2 ? TC.g2 : TC.ox);
    }
    fin(g, [[0.14 * L, -h * 0.55], [-0.04 * L, -h * 1.85], [-0.3 * L, -h * 1.85], [-0.38 * L, -h * 0.8]], 0, w * 0.2, TC.g1);
    gl.box(-0.17 * L, -h * 1.87, 0, 0.2 * L, h * 0.03, w * 0.06, TC.red);
    g.box(-0.49 * L, 0, 0, 0.07 * L, h * 1.5, w * 2.3, TC.k); g.box(-0.452 * L, 0, 0, 0.018 * L, h * 1.72, w * 2.5, TC.brass);
    const dens = Math.round(22 * Math.sqrt(L / 500));
    greeble(g, rnd, -0.34 * L, 0.02 * L, h * 0.86, w * 0.12, w * 0.4, dens, L * 0.011, [TC.g1, TC.g2, TC.k]);
    greeble(g, rnd, -0.34 * L, 0.02 * L, h * 0.86, -w * 0.4, -w * 0.12, dens, L * 0.011, [TC.g1, TC.g2, TC.k]);
    greeble(g, rnd, -0.3 * L, 0.1 * L, -h * 0.84, w * 0.14, w * 0.4, dens >> 1, L * 0.011, [TC.g1, TC.k], true);
    greeble(g, rnd, -0.3 * L, 0.1 * L, -h * 0.84, -w * 0.4, -w * 0.14, dens >> 1, L * 0.011, [TC.g1, TC.k], true);
    if (o.halo) {
      torus(g, w * 3.5, w * 0.14, 24, 4, (i) => (i % 3 ? TC.g1 : TC.ox), 0, -0.3 * L, w * 0.3);
      for (const s of [1, -1]) { g.box(-0.3 * L, 0, s * w * 2.3, 0.02 * L, h * 0.14, w * 2.4, TC.g2); g.box(-0.3 * L, s * w * 2.09, 0, 0.02 * L, w * 2.82, w * 0.16, TC.g2); }
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; S.lights.push([-0.3 * L, Math.sin(a) * w * 3.5, Math.cos(a) * w * 3.5, L * 0.008, GC.tithe, i * 0.25]); }
    }
    S.boxes.push([-0.1 * L, 0, 0, 0.4 * L, 0.9 * h, 1.05 * w], [0.37 * L, 0, 0, 0.13 * L, 0.36 * h, 0.8 * w], [-0.15 * L, -1.25 * h, 0, 0.17 * L, 0.55 * h, 0.12 * w], [-0.49 * L, 0, 0, 0.04 * L, 0.78 * h, 1.2 * w]);
    // subsystems, most important spots first
    const ts = h * 0.2, T = [[0.19 * L, h * 0.56, 0, 1], [-0.12 * L, h * 0.68, w * 0.62, 1], [-0.12 * L, h * 0.68, -w * 0.62, 1], [-0.22 * L, -h * 0.68, w * 0.62, -1], [-0.22 * L, -h * 0.68, -w * 0.62, -1],
      [-0.3 * L, h * 0.7, w * 0.64, 1], [-0.3 * L, h * 0.7, -w * 0.64, 1], [0.05 * L, h * 0.66, w * 0.6, 1], [0.05 * L, h * 0.66, -w * 0.6, 1], [0.02 * L, -h * 0.68, w * 0.6, -1], [0.02 * L, -h * 0.68, -w * 0.6, -1],
      [-0.02 * L, h * 0.44, w * 1.85, 1], [-0.02 * L, h * 0.44, -w * 1.85, 1], [-0.44 * L, -h * 0.74, 0, -1]];
    for (let i = 0; i < o.tur; i++) { const t = T[i]; if (t[2] && Math.abs(t[2]) > w && !o.pods) { t[0] = -0.2 * L; t[1] = h * 0.05; t[2] = Math.sign(t[2]) * w * 1.6; } S.parts.push(['turret', t[0], t[1], t[2], t[3], ts]); }
    const E = [[0.115 * L, h * 0.7, 0, 1], [0.2 * L, -h * 0.56, 0, -1], [-0.4 * L, h * 0.52, w * 0.78, 1], [-0.4 * L, h * 0.52, -w * 0.78, 1]];
    for (let i = 0; i < o.emit; i++) S.parts.push(['emitter', E[i][0], E[i][1], E[i][2], E[i][3], h * 0.17]);
    const ez = o.eng === 2 ? [0.55, -0.55] : o.eng === 3 ? [0.78, 0, -0.78] : o.eng === 4 ? [0.86, 0.3, -0.3, -0.86] : [0];
    for (const z of ez) S.parts.push(['engine', -0.545 * L, 0, z * w, 1, h * (o.eng > 3 ? 0.36 : 0.42)]);
    if (o.bridge !== false) S.parts.push(['bridge', -0.42 * L, h * 0.74, 0, 1, h * 0.3]);
    S.lights.push([-0.3 * L, -h * 1.9, 0, L * 0.01, GC.tithe, 2.1], [-0.5 * L, h * 0.8, 0, L * 0.009, GC.tithe, 0.4]);
    S.beams.push([0.1 * L, -h * 0.5, w * 0.7, 1], [0.1 * L, -h * 0.5, -w * 0.7, -1]);
    S.mesh = g.build(); S.glow = gl.build();
    return S;
  }

  const HULLS = {
    cruiser: () => titheHull(500, { prongs: 2, tur: 6, emit: 2, eng: 2, seed: 3 }),
    carrier: () => titheHull(640, { prongs: 2, pods: true, tur: 9, emit: 2, eng: 3, seed: 5 }),
    flagship: () => titheHull(900, { prongs: 3, pods: true, halo: true, tur: 14, emit: 4, eng: 4, seed: 8 }),
    picket: () => titheHull(210, { prongs: 2, tur: 3, emit: 0, eng: 2, seed: 9 }),
    hauler() {
      const g = G3.geo(), gl = G3.geo(); g.jit = 0.07;
      g.box(0, 0, 0, 150, 6, 6, LC.grey);
      lathe(g, [[90, 2, 3], [82, 8, 9], [62, 9, 10], [58, 6, 7]], 6, LC.bone); gl.box(84.6, 2.5, 0, 4, 2, 9, '#ffd9a0');
      for (let i = 0; i < 3; i++) for (const s of [1, -1]) {
        g.rod(-45 + i * 38, 0, 16 * s, 12, 32, 8, i % 2 ? LC.cargo : '#6a5a4c', 12); g.rod(-45 + i * 38, 0, 16 * s, 12.6, 3, 8, LC.teal, 12.6);
        gl.box(-45 + i * 38, 12.4, 16 * s, 1.5, 0.6, 1.5, '#ffc46b');
      }
      for (let i = 0; i < 4; i++) g.box(-64 + i * 38, 0, 0, 3, 30, 58, LC.grey);
      g.box(-82, 0, 0, 18, 22, 34, LC.dark); for (const s of [1, -1]) g.rod(-93, 0, 9 * s, 6, 6, 8, '#1c1d24', 7.5);
      return { mesh: g.build(), glow: gl.build(), boxes: [[0, 0, 0, 90, 14, 29]], parts: [], eng: [[-98, 0, 9, 9], [-98, 0, -9, 9]], lights: [[90, 4, 0, 2.5, GC.lantern, 0.5], [-82, 13, 0, 2.5, GC.green, 1.1]], beams: [], R: 100 };
    },
    tug() {
      const g = G3.geo(), gl = G3.geo(); g.jit = 0.07;
      g.box(0, 0, 0, 30, 14, 16, LC.bone, 0.85); g.box(10, 8, 0, 12, 6, 12, LC.pale, 0.7); gl.box(16.2, 8.5, 0, 0.4, 2.4, 8, '#ffd9a0');
      for (const s of [1, -1]) { g.box(18, -3, 11 * s, 22, 3, 3, LC.grey); g.box(29, -3, 8 * s, 3, 3, 8, LC.teal); g.rod(-17, 0, 5 * s, 4.5, 6, 8, LC.dark, 5.5); }
      g.box(-4, -8.5, 0, 18, 3, 12, '#d98a2c');
      return { mesh: g.build(), glow: gl.build(), boxes: [[0, 0, 0, 20, 9, 11]], parts: [], eng: [[-21, 0, 5, 6], [-21, 0, -5, 6]], lights: [[10, 12, 0, 2, GC.gold, 0.4]], beams: [[28, -3, 0, 0.5]], R: 34 };
    },
    transport() {
      const g = G3.geo(), gl = G3.geo(); g.jit = 0.05;
      lathe(g, [[66, 2, 2], [52, 12, 12], [-40, 14, 14], [-58, 10, 10]], 8, (k, i) => (i === 1 ? LC.pale : i === 5 ? LC.grey : LC.bone));
      lathe(g, [[30, 13.2, 13.2], [22, 13.5, 13.5]], 8, LC.teal); lathe(g, [[-30, 14.2, 14.2], [-36, 14.2, 14.2]], 8, '#d98a2c');
      for (const s of [1, -1]) {
        for (let i = 0; i < 12; i++) gl.box(42 - i * 6.5, 2.5, s * (12.3 + (i > 1 ? 0.75 : 0.2)), 3, 1.6, 0.3, '#ffe0aa');
        slab(g, [[-20, 13 * s], [-52, 30 * s], [-60, 30 * s], [-56, 12 * s]], 1.6, LC.bone, LC.pale);
        g.rod(-60, 0, 6 * s, 4.5, 8, 8, LC.dark, 5.5);
      }
      fin(g, [[-22, 13], [-52, 30], [-60, 30], [-56, 12]], 0, 1.6, LC.bone); g.rod(-60, 6, 0, 4.5, 8, 8, LC.dark, 5.5); gl.box(58, 4, 0, 3, 1.6, 7, '#ffe0aa');
      return { mesh: g.build(), glow: gl.build(), boxes: [[0, 0, 0, 62, 13, 13]], parts: [], eng: [[-65, 0, 6, 7], [-65, 0, -6, 7], [-65, 6, 0, 7]], lights: [[-58, 30, 0, 2.2, GC.lantern, 0.8]], beams: [], R: 70 };
    },
    candlewake() {
      const g = G3.geo(), gl = G3.geo(), rnd = AG.u.rng(21); g.jit = 0.06;
      const S = { boxes: [[0, 0, 0, 225, 28, 38], [-32, 50, 0, 34, 24, 13], [-20, -4, 62, 90, 7, 18], [-20, -4, -62, 90, 7, 18], [150, -24, 0, 60, 7, 18]], parts: [], lights: [], beams: [], R: 270 };
      lathe(g, [[230, 6, 10], [190, 24, 30], [60, 30, 40], [-150, 30, 40], [-215, 24, 32], [-230, 16, 22]], 8, (k, i) => (i === 1 ? LC.pale : i === 5 ? LC.grey : LC.bone));
      lathe(g, [[26, 30.7, 40.9], [14, 30.7, 40.9]], 8, LC.teal); lathe(g, [[-114, 30.7, 40.9], [-126, 30.7, 40.9]], 8, LC.teal); lathe(g, [[156, 26.4, 33.8], [146, 26.9, 34.6]], 8, '#d98a2c');
      g.box(150, -24, 0, 120, 12, 36, LC.dark); gl.box(210.6, -24, 0, 1, 7, 30, '#ffc46b'); gl.box(150, -30.3, 0, 100, 0.5, 2, '#ffc46b');
      g.box(-30, 38, 0, 70, 18, 26, LC.bone, 0.8); g.box(-36, 55, 0, 44, 16, 18, LC.pale, 0.76); gl.box(-36, 56, 0, 41, 5, 16.4, '#ffd9a0'); g.box(-36, 64.5, 0, 30, 3, 12, LC.teal);
      g.cyl(-50, 66, 0, 2.4, 30, 5, LC.grey, 0.6); g.cyl(-26, 66, 4, 1.2, 16, 4, LC.grey, 0.4);
      for (const s of [1, -1]) {
        g.box(-20, -4, 52 * s, 180, 14, 24, LC.bone, 0.88);
        slab(g, [[40, 64 * s], [14, 112 * s], [-88, 112 * s], [-110, 64 * s]], 2.4, '#1d2c40', '#22344a');
        for (let i = 0; i < 5; i++) gl.box(-72 + i * 24, 1.4, 88 * s, 1.2, 0.4, 44, '#6fd6ff');
        for (let i = 0; i < 26; i++) if (rnd() < 0.75) for (let r = -1; r <= 1; r++) if (rnd() < 0.7) gl.box(40 - i * 7, r * 6, s * 37.25, 3, 1.5, 0.4, '#ffe0aa');
        for (const y of [10, -12]) { g.rod(-236, y, 16 * s, 11, 14, 8, LC.dark, 13.5); }
        S.lights.push([-88, 2, 112 * s, 3, s > 0 ? GC.green : GC.tithe, 0.9]);
      }
      greeble(g, rnd, -200, 150, 27.6, -11, 11, 34, 5, [LC.bone, LC.pale, LC.grey]);
      S.eng = [[-246, 10, 16, 15], [-246, 10, -16, 15], [-246, -12, 16, 15], [-246, -12, -16, 15]];
      S.parts.push(['turret', 120, 27, 0, 1, 6], ['turret', -110, 28, 22, 1, 6], ['turret', -110, 28, -22, 1, 6], ['turret', 0, -29, 0, -1, 6], ['turret', 160, -31, 0, -1, 6]);
      S.lights.push([-50, 97, 0, 4, GC.lantern, 0.3], [231, 0, 0, 3, GC.white, 1.5], [-36, 56, 0, 30, GC.lantern, 0]);
      S.dock = [150, -52, 0];
      S.mesh = g.build(); S.glow = gl.build(); return S;
    },
    yard() {
      const g = G3.geo(), gl = G3.geo(), rnd = AG.u.rng(31); g.jit = 0.06;
      const S = { boxes: [[-304, 0, 0, 44, 52, 52], [10, 0, 0, 140, 20, 26], [-310, 0, 125, 22, 3, 66], [-310, 0, -125, 22, 3, 66]], parts: [], lights: [], beams: [], eng: [], R: 400 };
      for (const sy of [1, -1]) for (const sz of [1, -1]) { g.box(0, 46 * sy, 74 * sz, 520, 9, 9, LC.grey); S.boxes.push([0, 46 * sy, 74 * sz, 260, 6, 6]); S.lights.push([262, 46 * sy, 74 * sz, 3, GC.lantern, sy + sz * 0.5 + 2]); }
      for (let x = -240; x <= 240; x += 80) { for (const sz of [1, -1]) g.box(x, 0, 74 * sz, 6, 92, 6, LC.bone); for (const sy of [1, -1]) g.box(x, 46 * sy, 0, 6, 6, 148, LC.bone); gl.box(x, 41, 0, 2, 1, 60, '#ffc46b'); }
      lathe(g, [[150, 4, 6], [110, 18, 22], [-60, 22, 28], [-130, 18, 22]], 8, (k, i) => ((i + k) % 3 === 0 ? '#3c4049' : '#565a64'));
      for (let x = -110; x <= 100; x += 30) lathe(g, [[x + 2, 23.5, 29.5], [x - 2, 23.5, 29.5]], 8, '#d98a2c');
      lathe(g, [[-262, 30, 30], [-268, 52, 52], [-340, 52, 52], [-346, 30, 30]], 12, (k, i) => (k === 1 ? (i % 2 ? LC.pale : LC.bone) : LC.grey), 0);
      for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * TAU; for (let k = 0; k < 4; k++) if (rnd() < 0.8) gl.box(-282 - k * 15, Math.sin(a) * 51.6, Math.cos(a) * 51.6, 7, 3, 3, '#ffe0aa'); }
      lathe(g, [[-292, 52.8, 52.8], [-300, 52.8, 52.8]], 12, LC.teal, 0);
      for (const s of [1, -1]) { slab(g, [[-290, 60 * s], [-290, 190 * s], [-330, 190 * s], [-330, 60 * s]], 2, '#1d2c40', '#22344a'); g.box(-310, 0, 56 * s, 5, 5, 12, LC.grey); for (let i = 0; i < 6; i++) gl.box(-310, 1.3, (70 + i * 22) * s, 38, 0.4, 1, '#6fd6ff'); }
      g.box(-262, 0, 0, 12, 8, 150, LC.grey); g.box(60, 46, 30, 8, 8, 70, '#d98a2c'); g.box(60, 30, 30, 4, 26, 4, LC.grey);
      S.parts.push(['turret', 250, 51, 74, 1, 6], ['turret', 250, -51, -74, -1, 6], ['turret', -250, 51, -74, 1, 6], ['turret', -250, -51, 74, -1, 6], ['turret', -304, 53, 0, 1, 6]);
      S.lights.push([-304, 60, 0, 4, GC.lantern, 0.2], [-304, 0, 0, 60, GC.lantern, 0]);
      S.dock = [0, 80, 0];
      S.mesh = g.build(); S.glow = gl.build(); return S;
    },
    /* Farstar Light: the beacon the Reach is named for */
    light() {
      const g = G3.geo(), gl = G3.geo(), rnd = AG.u.rng(41); g.jit = 0.06;
      const S = { boxes: [[0, -10, 0, 40, 150, 40], [0, -215, 0, 88, 40, 88], [0, 185, 0, 44, 44, 44], [0, -40, 0, 150, 8, 150]], parts: [], lights: [], beams: [], eng: [], R: 330 };
      g.cyl(0, -252, 0, 60, 30, 10, LC.grey, 90); g.cyl(0, -222, 0, 90, 42, 10, LC.bone, 90); g.cyl(0, -180, 0, 90, 26, 10, LC.pale, 46);
      g.cyl(0, -154, 0, 46, 300, 8, LC.bone, 26); g.cyl(0, -64, 0, 42, 8, 8, LC.teal, 41); g.cyl(0, 40, 0, 35.2, 8, 8, LC.teal, 34.4); g.cyl(0, -120, 0, 45.5, 6, 8, '#d98a2c', 45);
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; g.at(Math.cos(a) * 130, -40, Math.sin(a) * 130, a + PI / 2); gl.at(Math.cos(a) * 130, -40, Math.sin(a) * 130, a + PI / 2); g.box(0, 0, 0, 70, 12, 16, i % 2 ? LC.pale : LC.bone); gl.box(0, 6.2, 0, 40, 0.5, 2, '#ffc46b'); gl.box(0, 0, 8.2, 30, 3, 0.4, '#ffe0aa'); }
      for (let i = 0; i < 4; i++) { g.at(0, -40, 0, i / 4 * TAU + 0.4); g.box(84, 0, 0, 92, 6, 6, LC.grey); }
      g.at(0, 0, 0); gl.at(0, 0, 0);
      g.cyl(0, 146, 0, 40, 14, 10, LC.grey, 46); gl.cyl(0, 160, 0, 33, 44, 10, '#ffe2a8', 33);
      for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; g.box(Math.cos(a) * 34.5, 182, Math.sin(a) * 34.5, 2.4, 44, 2.4, LC.dark); }
      g.cyl(0, 204, 0, 46, 10, 10, LC.grey, 30); g.cyl(0, 214, 0, 30, 36, 8, LC.bone, 4); g.cyl(0, 250, 0, 2, 50, 4, LC.grey, 0.6);
      for (let i = 0; i < 60; i++) { const a = rnd() * TAU, y = -140 + rnd() * 270, r = 46 - (y + 154) / 300 * 20 + 0.3; if (rnd() < 0.8) gl.box(Math.cos(a) * r * 0.93, y, Math.sin(a) * r * 0.93, 2.2, 3, 2.2, '#ffe0aa'); }
      for (let i = 0; i < 10; i++) { const a = (i + 0.5) / 10 * TAU; gl.box(Math.cos(a) * 86.5, -200, Math.sin(a) * 86.5, 5, 4, 5, '#ffe0aa'); }
      S.parts.push(['turret', 68, -154, 0, 1, 7], ['turret', -68, -154, 0, 1, 7], ['turret', 0, -154, 68, 1, 7], ['turret', 0, -154, -68, 1, 7], ['turret', 130, -34, 0, 1, 7], ['turret', -130, -34, 0, 1, 7]);
      S.lights.push([0, 300, 0, 4, GC.tithe, 0.6], [0, 182, 0, 90, GC.lantern, 0], [0, -254, 0, 5, GC.green, 1.4]);
      S.beams.push([0, 182, 0, 0, 1]);
      S.dock = [190, -40, 0];
      S.mesh = g.build(); S.glow = gl.build(); return S;
    },
    gate() {
      const g = G3.geo(), gl = G3.geo(); g.jit = 0.05;
      torus(g, 150, 9, 28, 6, (i) => (i % 7 === 0 ? LC.teal : i % 2 ? LC.pale : LC.bone), 0, 0, 12);
      const S = { boxes: [], parts: [], lights: [], beams: [], eng: [], R: 170 };
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * TAU + 0.26, y = Math.sin(a) * 150, z = Math.cos(a) * 150;
        g.box(0, y, z, 46, 26, 26, LC.grey, 0.8); g.box(22, y * 0.94, z * 0.94, 30, 8, 8, '#d98a2c');
        gl.box(0, y * 0.925, z * 0.925, 30, 3, 3, '#9fe8ff'); S.lights.push([0, y * 0.9, z * 0.9, 12, GC.flux, 0]);
      }
      S.mesh = g.build(); S.glow = gl.build(); return S;
    },
    depot() {
      const g = G3.geo(), gl = G3.geo(), rnd = AG.u.rng(51); g.jit = 0.07;
      const S = { boxes: [[0, -10, 0, 130, 10, 130]], parts: [], lights: [], beams: [], eng: [], R: 190 };
      g.cyl(0, -20, 0, 150, 20, 6, TC.g1, 150, TC.g2); g.cyl(0, -34, 0, 90, 14, 6, TC.k, 130); g.cyl(0, -70, 0, 6, 40, 5, TC.g2, 12);
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.at(0, 0, 0, a); gl.at(0, 0, 0, a); g.box(138, -8, 0, 14, 30, 60, TC.ox, 0.7); gl.box(145.2, -8, 0, 0.4, 3, 40, TC.lamp); S.lights.push([Math.cos(a) * 150, 8, Math.sin(a) * 150, 2.5, GC.tithe, i * 0.3]); }
      g.at(0, 0, 0); gl.at(0, 0, 0);
      greeble(g, rnd, -110, 110, 0, -110, 110, 40, 7, [TC.g1, TC.g2, TC.k]);
      g.box(0, 2, 0, 230, 3, 5, TC.brass); g.box(0, 2, 0, 5, 3, 230, TC.brass);
      S.parts.push(['silo', 0, 0, 0, 1, 24], ['silo', 78, 0, 46, 1, 20], ['silo', -78, 0, 46, 1, 20], ['silo', 78, 0, -46, 1, 20], ['silo', -78, 0, -46, 1, 20],
        ['turret', 122, 0, 0, 1, 7], ['turret', -122, 0, 0, 1, 7], ['turret', 0, 0, 118, 1, 7], ['turret', 0, 0, -118, 1, 7], ['turret', 0, -34, 70, -1, 7], ['turret', 0, -34, -70, -1, 7]);
      S.beams.push([0, -40, 0, 0.7]);
      S.mesh = g.build(); S.glow = gl.build(); return S;
    },
    /* the Tithe's gate fortress: a ring you can fly through, four bastions, a core at the hub */
    fortress() {
      const g = G3.geo(), gl = G3.geo(), rnd = AG.u.rng(61); g.jit = 0.07;
      const S = { boxes: [[0, 0, 0, 40, 40, 40]], parts: [], lights: [], beams: [], eng: [], R: 400 };
      torus(g, 300, 26, 32, 4, (i, j) => (i % 4 === 0 ? TC.ox : j % 2 ? TC.g2 : TC.g1), 0, 0, 34);
      for (let i = 0; i < 32; i++) { const a = i / 32 * TAU; if (rnd() < 0.8) gl.box(34.4, Math.sin(a) * 300, Math.cos(a) * 300, 0.5, 4, 4, i % 4 ? TC.lamp : TC.red); }
      for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; S.boxes.push([0, Math.sin(a) * 300, Math.cos(a) * 300, 30, 44, 44]); }
      let n = 0;
      for (const a of [PI / 4, 3 * PI / 4, 5 * PI / 4, 7 * PI / 4]) {
        const y = Math.sin(a) * 300, z = Math.cos(a) * 300, up = y > 0 ? 1 : -1;
        g.box(0, y, z, 96, 84, 84, TC.g2, 0.86); g.box(0, y + up * 44, z, 70, 6, 60, TC.ox); g.box(50, y, z, 6, 50, 50, TC.k); gl.box(53.2, y, z, 0.5, 30, 3, '#ff5030'); gl.box(53.2, y, z, 0.5, 3, 30, '#ff5030');
        S.boxes.push([0, y, z, 50, 44, 44]);
        S.parts.push(['emitter', 0, y + up * 47, z, up, 8], ['turret', 30, y + up * 47, z - Math.sign(z) * 28, up, 7], ['turret', -30, y + up * 47, z + Math.sign(z) * 20, up, 7]);
        S.lights.push([0, y + up * 70, z, 4, GC.tithe, n++ * 0.4]);
      }
      g.box(0, 150, 0, 10, 250, 10, TC.g1); g.box(0, -150, 0, 10, 250, 10, TC.g1); g.box(0, 0, 150, 10, 10, 250, TC.g1); g.box(0, 0, -150, 10, 10, 250, TC.g1);
      S.parts.push(['turret', 0, 327, 0, 1, 7], ['turret', 0, -327, 0, -1, 7], ['core', 0, 0, 0, 1, 40]);
      S.lights.push([0, 0, 0, 70, GC.tithe, 0]);
      S.beams.push([0, 212, 212, 0.6], [0, -212, -212, -0.6]);
      S.mesh = g.build(); S.glow = gl.build(); return S;
    },
    /* a gun on a rock */
    platform() {
      const g = G3.geo(), gl = G3.geo(); g.jit = 0.14;
      rock(g, 0, -14, 0, 26, AG.u.rng(71), '#3d3a3c', '#4c4440');
      g.jit = 0.06; g.cyl(0, 0, 0, 14, 6, 6, TC.g1, 12, TC.g2); g.box(0, -2, 0, 40, 3, 5, TC.brass); gl.box(0, 6.2, 9, 3, 0.4, 1.5, TC.red);
      return { mesh: g.build(), glow: gl.build(), boxes: [[0, -12, 0, 18, 14, 18]], parts: [['turret', 0, 6, 0, 1, 7]], eng: [], lights: [[0, -36, 0, 2.5, GC.tithe, 0.5]], beams: [], R: 40 };
    }
  };
  /* class data: display name, hull points, cruising speed, subsystem toughness */
  const CAPS = {
    hauler: { name: 'ORE HAULER', hp: 620, spd: 30 }, tug: { name: 'RESCUE TUG', hp: 420, spd: 27 }, transport: { name: 'TRANSPORT', hp: 500, spd: 46 },
    candlewake: { name: 'CANDLEWAKE', hp: 3200, spd: 22 }, yard: { name: 'TALLOW YARD', hp: 3000, spd: 0 }, light: { name: 'FARSTAR LIGHT', hp: 3600, spd: 0 }, gate: { name: 'JUMP GATE', hp: 1e9, spd: 0 },
    cruiser: { name: 'WRIT OF ASH', hp: 1500, spd: 9, tier: 1 }, carrier: { name: 'QUIET SEIZURE', hp: 2200, spd: 8, tier: 1.25 }, flagship: { name: 'LAST RECKONING', hp: 3600, spd: 13, tier: 1.55 },
    picket: { name: 'PICKET', hp: 520, spd: 16, tier: 0.8 }, depot: { name: 'FUEL DEPOT', hp: 1e9, spd: 0, tier: 1 }, fortress: { name: 'GATE FORTRESS', hp: 1e9, spd: 0, tier: 1.2 }, platform: { name: 'GUN PLATFORM', hp: 1e9, spd: 0, tier: 1 }
  };
  const hull = cls => MODELS['cap-' + cls] || (MODELS['cap-' + cls] = HULLS[cls]());

  /* ---------- where the war is fought: sky, light and fog for each region ---------- */
  const SKIES = {
    halden: { A: [0.05, 0.2, 0.27], B: [0.2, 0.09, 0.3], D: [0.01, 0.014, 0.028], K: [1.0, 1.5, 3.0, 0], sun: [-0.42, 0.4, -0.81], sunCol: '#ffeeda', sunC: [1.0, 0.9, 0.76], amb: '#222b42', sky: '#2c4658', fog: '#04060c', fogNear: 2600, fogFar: 9000,
      planet: { dir: [0.72, -0.3, 0.62], ang: 0.4, style: 0, seed: 3, bands: 12, p1: [0.1, 0.27, 0.36], p2: [0.5, 0.62, 0.6], atm: [0.25, 0.6, 0.85] } },
    corsa: { A: [0.04, 0.16, 0.17], B: [0.16, 0.12, 0.08], D: [0.008, 0.012, 0.018], K: [0.9, 1.9, 7.0, 0.06], sun: [0.5, 0.3, -0.81], sunCol: '#ffe2c0', sunC: [1.0, 0.82, 0.6], amb: '#212834', sky: '#33443f', fog: '#0a0f14', fogNear: 900, fogFar: 4200,
      planet: { dir: [-0.6, 0.25, 0.76], ang: 0.16, style: 1, seed: 9, bands: 0, p1: [0.32, 0.3, 0.3], p2: [0.6, 0.58, 0.55], atm: [0.5, 0.55, 0.6] } },
    brask: { A: [0.3, 0.12, 0.08], B: [0.22, 0.07, 0.2], D: [0.022, 0.012, 0.018], K: [1.0, 1.3, 12.0, 0], sun: [0.3, 0.5, 0.81], sunCol: '#ffd9b0', sunC: [1.0, 0.78, 0.55], amb: '#2e2531', sky: '#5a3c38', fog: '#0a0608', fogNear: 2600, fogFar: 9000,
      planet: { dir: [0.55, -0.42, -0.72], ang: 0.5, style: 1, seed: 5, bands: 0, p1: [0.34, 0.15, 0.09], p2: [0.56, 0.34, 0.2], atm: [0.8, 0.42, 0.26] } },
    shroud: { A: [0.1, 0.16, 0.34], B: [0.24, 0.1, 0.3], D: [0.03, 0.04, 0.08], K: [1.3, 2.2, 17.0, 0.6], sun: [0.2, 0.7, 0.68], sunCol: '#b8c6ff', sunC: [0.5, 0.56, 0.9], amb: '#2b3454', sky: '#3a3e70', fog: '#141a30', fogNear: 60, fogFar: 880, sensor: 620, planet: null },
    karst: { A: [0.26, 0.15, 0.06], B: [0.12, 0.1, 0.12], D: [0.02, 0.014, 0.01], K: [0.9, 1.7, 23.0, 0.08], sun: [-0.6, 0.35, 0.72], sunCol: '#ffd6a0', sunC: [1.0, 0.76, 0.46], amb: '#2b2520', sky: '#4a3a2c', fog: '#0d0a08', fogNear: 800, fogFar: 4600,
      planet: { dir: [0.3, 0.5, -0.81], ang: 0.12, style: 1, seed: 14, bands: 0, p1: [0.3, 0.24, 0.2], p2: [0.55, 0.45, 0.36], atm: [0.7, 0.5, 0.35] } },
    farstar: { A: [0.09, 0.16, 0.42], B: [0.3, 0.22, 0.46], D: [0.016, 0.022, 0.05], K: [1.15, 1.2, 29.0, 0], sun: [0.55, 0.22, -0.8], sunCol: '#e6efff', sunC: [1.25, 1.4, 1.7], amb: '#222845', sky: '#34407a', fog: '#05060e', fogNear: 2800, fogFar: 9000,
      planet: { dir: [-0.7, -0.2, 0.68], ang: 0.2, style: 1, seed: 21, bands: 0, p1: [0.5, 0.6, 0.7], p2: [0.85, 0.9, 0.95], atm: [0.5, 0.7, 1.0] } },
    vigil: { A: [0.05, 0.26, 0.2], B: [0.08, 0.12, 0.34], D: [0.008, 0.016, 0.022], K: [1.1, 1.4, 37.0, 0], sun: [0.1, 0.6, -0.79], sunCol: '#eafff4', sunC: [0.8, 1.0, 0.9], amb: '#1d313f', sky: '#2a5a58', fog: '#03080a', fogNear: 2400, fogFar: 9000,
      planet: { dir: [-0.66, -0.36, -0.66], ang: 0.46, style: 0, seed: 27, bands: 17, p1: [0.12, 0.34, 0.3], p2: [0.62, 0.66, 0.5], atm: [0.35, 0.9, 0.7] } }
  };

  /* ---------- the campaign. Each mission script sets its scene through the runtime R (see create) ----------
     next: where each outcome leads. A 'partial' follows the win branch unless the mission says otherwise. */
  const pct = c => Math.max(0, Math.round(c.hp / c.hpMax * 100));
  const MISSIONS = {
    m1: { n: 1, act: 1, name: 'First Light', type: 'INTERCEPT', sky: 'halden', col: 0, row: 0, wing: 2, brief: 'fs-b-m1', intro: 'fs-n-intro',
      objs: ['Intercept the contacts shadowing Candlewake', 'Destroy every hostile fighter'], bonus: 'Bring both wingmen home', next: { win: 'm2', fail: 'm2' },
      after: { win: 'The Tithe now knows the Reach has teeth.', fail: 'The scouts slipped away with Candlewake\u2019s position.' },
      setup(R) {
        R.cap('candlewake', 0, -460, -70, 210, 0.1, { spd: 5 });
        const o1 = R.obj('Intercept the unknown contacts');
        R.wave('bailiff', 3, { tag: 'a', dist: 2300, spread: 0.2 });
        R.say('fs-c-launch'); R.after(5, () => R.say('fs-w-form'));
                R.when(() => R.count('a') === 0, () => {
          R.done(o1); const o2 = R.obj('Destroy the second wing');
          R.say('fs-c-hostile'); R.wave('bailiff', 4, { tag: 'b', dist: 1500 }); R.wave('assessor', 1, { tag: 'b', dist: 1700 });
          R.when(() => R.count('b') === 0, () => {
            R.done(o2); const o3 = R.obj('Break the last wave');
            R.say('fs-c-wave'); R.wave('bailiff', 4, { tag: 'c', dist: 1500 }); R.wave('assessor', 2, { tag: 'c', dist: 1700 });
            R.when(() => R.count('c') === 0, () => { R.done(o3); R.say('fs-w-clear'); R.end('win'); });
          });
        });
        R.bonus('Bring both wingmen home', () => R.wingLost() === 0);
      } },
    m2: { n: 2, act: 1, name: 'Ore Road', type: 'ESCORT', sky: 'halden', col: 1, row: 0, wing: 2, brief: 'fs-b-m2',
      objs: ['Escort the three ore haulers to the jump gate', 'At least two must get through'], bonus: 'All three haulers through', next: { win: 'm3a', fail: 'm3b' },
      after: { win: 'The ore reached the yards. Now the Reach can look for whoever is listening.', partial: 'Some of the ore reached the yards. It will have to be enough.', fail: 'The convoy is gone, and its crews are adrift.' },
      setup(R) {
        R.cap('gate', 0, 4300, 60, 0, 0);
        const hs = [0, 1, 2].map(i => R.cap('hauler', 0, 280 - i * 230, -40 + i * 34, (i - 1) * 150, 0, { asset: true, name: 'HAULER ' + (i + 1), dest: [4300, 60, 0], jump: true, hitLine: 'fs-c-hauler-hit' }));
        const o = R.obj('Escort the haulers to the gate', { kind: 'defend', focus: () => R.firstAlive(hs), prog: () => R.arrived(hs) + ' through \u00b7 ' + R.alive(hs) + ' flying' });
        R.say('fs-c-launch');
        R.after(9, () => { R.wave('bailiff', 3, { dist: 1500, from: hs[0] }); R.say('fs-c-hostile'); });
        R.after(42, () => { R.wave('levy', 2, { dist: 1600, from: hs[0] }); R.wave('bailiff', 2, { dist: 1650, from: hs[0] }); R.say('fs-c-bombers'); });
        R.after(80, () => { R.wave('levy', 3, { dist: 1600, from: hs[1] }); R.wave('assessor', 1, { dist: 1700, from: hs[1] }); R.say('fs-w-bomber'); });
        R.after(114, () => { R.wave('levy', 2, { dist: 1500, from: hs[2] }); R.wave('bailiff', 3, { dist: 1500, from: hs[2] }); R.say('fs-c-wave'); });
        R.when(() => R.arrived(hs) > 0, () => R.say('fs-c-gate'));
        R.when(() => R.alive(hs) === 0, () => { const n = R.arrived(hs); if (n >= 2) R.done(o); else R.lost(o); R.end(n >= 2 ? 'win' : n === 1 ? 'partial' : 'fail'); });
        R.bonus('All three haulers through', () => R.arrived(hs) === 3);
      } },
    m3a: { n: 3, act: 1, name: 'Dead Reckoning', type: 'RECON', sky: 'corsa', col: 2, row: -1, wing: 1, brief: 'fs-b-m3a',
      objs: ['Scan the four Tithe relays in the wreck field', 'Reach the extraction point'], bonus: 'Finish inside four minutes', next: { win: 'm4', fail: 'm4' },
      after: { win: 'The relays gave up a name and a position: the cruiser Writ of Ash.', partial: 'Half a picture, but it points at the gate.', fail: 'No scans. The blockade will have to be found the hard way.' },
      setup(R) {
        R.rocks(80, 1900, 0, 0, 2100, 420, 1000, 8, 48, 7, 'wreck', [[0, 0, 0, 260]]);
        const pts = [[900, 60, -300], [1700, -120, 420], [2500, 100, -260], [3200, -40, 380]], sc = pts.map((q, i) => R.scan(q[0], q[1], q[2], 'RELAY ' + (i + 1)));
        for (const q of pts) for (let i = 0; i < 3; i++) { const a = rand(TAU); R.mine(q[0] + Math.cos(a) * rand(120, 200), q[1] + rand(-70, 70), q[2] + Math.sin(a) * rand(120, 200)); }
        const o = R.obj('Scan the four listening relays', { kind: 'goto', focus: () => sc.find(s => !s.done), prog: () => sc.filter(s => s.done).length + ' / 4' });
        R.say('fs-c-launch'); R.after(6, () => R.say('fs-c-mines'));
        R.after(24, () => R.wave('bailiff', 2, { dist: 1300 }));
        R.after(95, () => { R.wave('bailiff', 3, { dist: 1300 }); R.say('fs-c-wave'); });
        R.after(170, () => R.wave('assessor', 2, { dist: 1400 }));
        R.g.onScan = () => R.say(sc.every(s => s.done) ? 'fs-c-scan-done' : 'fs-c-scan');
        R.timer(330, 'TITHE SWEEP', () => { R.lost(o); R.end(sc.filter(s => s.done).length >= 2 ? 'partial' : 'fail'); });
        R.when(() => sc.every(s => s.done), () => {
          R.done(o); const w = R.wp(4000, 0, 0, 'EXTRACTION'), o2 = R.obj('Reach the extraction point', { kind: 'goto', focus: () => w });
          R.when(() => R.near(w, 220), () => { R.done(o2); R.end('win', 2); });
        });
        R.bonus('Finish inside four minutes', () => R.t < 240);
      } },
    m3b: { n: 3, act: 1, name: 'Salvage Rights', type: 'RESCUE', sky: 'corsa', col: 2, row: 1, wing: 2, brief: 'fs-b-m3b',
      objs: ['Cover the rescue tugs while they collect eight escape pods', 'Six pods must be saved'], bonus: 'Both tugs survive', next: { win: 'm4', fail: 'm4' },
      after: { win: 'The crews are home. One of them saw which ship gave the order: the Writ of Ash.', partial: 'Not everyone came home. The survivors named the Writ of Ash.', fail: 'The pods went dark one by one. The Writ of Ash still holds the gate.' },
      setup(R) {
        R.rocks(34, 800, 0, 0, 1000, 260, 700, 6, 34, 12, 'wreck', [[0, 0, 0, 240]]);
        const pods = []; for (let i = 0; i < 8; i++) pods.push(R.pod(380 + i * 150 + rand(-50, 50), rand(-140, 140), (i % 2 ? 1 : -1) * rand(120, 480)));
        const tugs = [R.cap('tug', 0, 60, 0, -140, 0, { asset: true, name: 'TUG ONE', hitLine: 'fs-c-hauler-hit' }), R.cap('tug', 0, 60, 30, 140, 0, { asset: true, name: 'TUG TWO' })];
        const saved = () => pods.filter(q => q.saved).length;
        const o = R.obj('Cover the tugs while they collect the pods', { kind: 'defend', focus: () => R.firstAlive(tugs), prog: () => saved() + ' / 8 aboard' });
        let told = 0;
        R.every(0.25, () => {
          for (const t of tugs) if (t.alive) {
            let b = null, bd = 1e9;
            for (const q of pods) if (!q.saved && (!q.by || q.by === t || !q.by.alive)) { const d = Math.hypot(q.x - t.x, q.y - t.y, q.z - t.z); if (d < bd) { bd = d; b = q; } }
            if (!b) { t.dest = null; continue; }
            b.by = t; t.dest = [b.x, b.y, b.z]; t.arriveR = 30;
            if (bd < 46) { b.hold = (b.hold || 0) + 0.25; if (b.hold > 7) { b.saved = true; b.by = null; R.note('POD ABOARD', '#6fe3b0'); if (told++ % 3 === 0) R.say('fs-c-pods'); } }
          }
        });
        R.say('fs-c-launch');
        R.after(8, () => { R.wave('bailiff', 3, { dist: 1400, from: tugs[0], pref: 'asset' }); R.say('fs-c-hostile'); });
        R.after(44, () => { R.wave('levy', 2, { dist: 1500, from: tugs[0] }); R.wave('bailiff', 2, { dist: 1500, from: tugs[0] }); R.say('fs-c-bombers'); });
        R.after(84, () => { R.wave('bailiff', 4, { dist: 1400, from: tugs[1], pref: 'asset' }); R.say('fs-c-wave'); });
        R.after(124, () => { R.wave('levy', 2, { dist: 1500, from: tugs[1] }); R.wave('assessor', 1, { dist: 1500, from: tugs[1] }); });
        R.when(() => pods.every(q => q.saved) || R.alive(tugs) === 0, () => { const n = saved(); if (n >= 6) R.done(o); else R.lost(o); R.end(n >= 6 ? 'win' : n >= 3 ? 'partial' : 'fail'); });
        R.bonus('Both tugs survive', () => R.alive(tugs) === 2);
      } },
    m4: { n: 4, act: 1, name: 'Writ of Ash', type: 'CAPITAL STRIKE', sky: 'halden', col: 3, row: 0, wing: 2, brief: 'fs-b-m4', track: 'farstar-boss',
      objs: ['Break the cruiser\u2019s two shield emitters', 'Destroy her engines, then her bridge'], bonus: 'Destroy every turret', next: { win: 'm5a', fail: 'm5b' },
      after: { win: 'The blockade is broken and the gate is open.', partial: 'She cannot run. The fleet will finish what you started.', fail: 'The Writ of Ash jumped clear. The gate is still closed to us.' },
      setup(R) {
        R.cap('gate', 0, 2900, 40, 1000, 0.5);
        const w = R.cap('cruiser', 1, 2000, 20, 300, PI * 0.92, { name: 'WRIT OF ASH' });
        R.wave('bailiff', 4, { at: [1500, 60, 180], tag: 'esc' });
        const o = R.obj('Destroy the Writ of Ash', { kind: 'strike', focus: R.strike(w), prog: () => R.strikeProg(w) });
        R.say('fs-c-launch'); R.when(() => R.dist(w) < 1400, () => R.say('fs-w-cap')); R.when(() => R.dist(w) < 760, () => R.say('fs-w-turrets'));
        R.when(() => w.emitters === 0, () => R.say('fs-c-emitters', 1));
        R.when(() => w.engines === 0, () => R.say(w.emitters === 0 ? 'fs-c-bridge' : 'fs-c-engines', 1));
        R.after(75, () => { R.wave('bailiff', 3, { from: w, dist: 900 }); R.say('fs-c-wave'); });
        R.after(160, () => R.wave('assessor', 2, { from: w, dist: 1000 }));
        R.after(240, () => R.wave('bailiff', 4, { from: w, dist: 900 }));
        R.when(() => !w.alive, () => { R.done(o); R.say('fs-c-capkill', 1); R.end('win', 6); });
        R.timer(420, 'WRIT OF ASH JUMPS', () => { R.lost(o); R.end(w.engines === 0 ? 'partial' : 'fail'); });
        R.bonus('Destroy every turret', () => R.partsLeft(w, 'turret') === 0);
      } },
    m5a: { n: 5, act: 2, name: 'Lamplighters', type: 'STATION DEFENCE', sky: 'brask', col: 4, row: -1, wing: 2, brief: 'fs-b-m5a', intro: 'fs-n-act2',
      objs: ['Defend Tallow Yard through five bomber raids', 'Shoot down torpedoes before they strike'], bonus: 'Keep the yard above 60%', next: { win: 'm6a', fail: 'm6b' },
      after: { win: 'The yard still builds. The Tithe has sent for someone who does not miss.', partial: 'The yard still builds. The Tithe has sent for someone who does not miss.', fail: 'Tallow Yard is burning. Brask is next, and its people must be moved.' },
      setup(R) {
        const y = R.cap('yard', 0, 700, 0, 0, 0.5, { asset: true, hitLine: 'fs-c-station-hit' });
        const o = R.obj('Defend Tallow Yard', { kind: 'defend', focus: () => y });
        R.say('fs-c-launch');
        R.waves([[['levy', 3], ['bailiff', 2]], [['levy', 3], ['bailiff', 3]], [['levy', 4], ['assessor', 1]], [['levy', 4], ['bailiff', 4]], [['levy', 5], ['assessor', 2]]],
          { from: y, dist: 1900, limit: 55, label: 'RAID', obj: o, extra: () => 'Yard ' + pct(y) + '%', say: ['fs-c-bombers', 'fs-c-wave', 'fs-w-bomber'], done() { R.done(o); R.say('fs-w-clear'); R.end('win'); } });
        R.when(() => !y.alive, () => { R.lost(o); R.end('fail', 4); });
        R.bonus('Keep the yard above 60%', () => y.hp / y.hpMax >= 0.6);
      } },
    m5b: { n: 5, act: 2, name: 'Long Dark', type: 'MINEFIELD', sky: 'shroud', col: 4, row: 1, wing: 2, brief: 'fs-b-m5b', intro: 'fs-n-act2',
      objs: ['Clear the mines ahead of Candlewake', 'Bring the carrier through the Shroud'], bonus: 'No mine touches the carrier', next: { win: 'm6a', fail: 'm6b' },
      after: { win: 'Candlewake is through. On the far side, an Auditor is waiting.', partial: 'Candlewake is through, and holed. On the far side, an Auditor is waiting.', fail: 'Candlewake turned back. Without her, Brask cannot be held, only emptied.' },
      setup(R) {
        const cw = R.cap('candlewake', 0, -320, -50, 0, 0, { asset: true, dest: [4300, -50, 0], spd: 24, hitLine: 'fs-c-carrier-hit', floor: 0.12 });
        const ms = [];
        for (let k = 0; k < 6; k++) for (let i = 0; i < 4 + (k > 2 ? 1 : 0); i++) ms.push(R.mine(560 + k * 610 + rand(-160, 160), -50 + rand(-110, 110), rand(-170, 170)));
        const left = () => ms.filter(m => m.alive).length;
        const o = R.obj('Clear the mines ahead of Candlewake', { kind: 'kill', focus: () => { let b = null, bd = 1e9; for (const m of ms) if (m.alive && m.x > cw.x - 100) { const d = m.x - cw.x; if (d < bd) { bd = d; b = m; } } return b || cw; }, prog: () => left() + ' mines \u00b7 carrier ' + pct(cw) + '%' });
        R.say('fs-c-mines'); R.after(7, () => R.say('fs-w-nebula'));
        R.when(() => ms.some(m => m.awake), () => R.say('fs-w-mine'));
        R.after(55, () => { R.wave('bailiff', 3, { dist: 700, from: cw }); R.say('fs-c-hostile'); });
        R.after(105, () => { R.wave('levy', 2, { dist: 800, from: cw }); R.wave('bailiff', 2, { dist: 800, from: cw }); R.say('fs-c-bombers'); });
        R.after(150, () => R.wave('assessor', 2, { dist: 800, from: cw }));
        R.when(() => cw.arrived, () => { R.done(o); R.end(cw.hp / cw.hpMax >= 0.5 ? 'win' : 'partial'); });
        R.when(() => cw.hp <= cw.hpMax * 0.13, () => { R.lost(o); R.end('fail'); });
        R.bonus('No mine touches the carrier', () => !cw.mined);
      } },
    m6a: { n: 6, act: 2, name: 'The Auditor', type: 'ACE DUEL', sky: 'brask', col: 5, row: -1, wing: 2, brief: 'fs-b-m6a',
      objs: ['Clear Kraye\u2019s escort', 'Drive off Auditor Kraye'], bonus: 'Lose no wingmen', next: { win: 'm7', fail: 'm7' },
      after: { win: 'Kraye has never filed a loss before. She will want it struck from the record.', fail: 'Kraye took what she came for: the measure of Lantern Flight.' },
      setup(R) {
        let k = null;
        R.wave('bailiff', 4, { tag: 'e', dist: 1500 });
        const o = R.obj('Drive off Auditor Kraye', { focus: () => (k && k.alive ? k : null), prog: () => (k ? 'Kraye ' + pct(k) + '%' : R.count('e') + ' escorts') });
        R.say('fs-c-launch');
        R.after(14, () => { k = R.ace(1700, { hpK: 2.2 }); R.say('fs-r-intro', 1); R.after(6, () => R.say('fs-w-ace')); });
        R.after(70, () => R.wave('bailiff', 3, { dist: 1500 }));
        R.after(130, () => R.wave('assessor', 2, { dist: 1500 }));
        R.when(() => k && k.hp <= k.hpMax * 0.25, () => { R.flee(k); R.say('fs-r-retreat', 1); R.done(o); R.end('win', 6); });
        R.timer(300, 'KRAYE DISENGAGES', () => { R.lost(o); R.end('fail'); });
        R.bonus('Lose no wingmen', () => R.wingLost() === 0);
      } },
    m6b: { n: 6, act: 2, name: 'Exodus at Brask', type: 'EVACUATION', sky: 'brask', col: 5, row: 1, wing: 2, brief: 'fs-b-m6b',
      objs: ['Cover six transports from the anchorage to the gate', 'Five must escape'], bonus: 'All six transports escape', next: { win: 'm7', fail: 'm7' },
      after: { win: 'Brask is empty, and its people are safe. The Tithe collected a rock.', partial: 'Most of Brask got out. The Reach will remember the rest.', fail: 'Brask was collected with its people still aboard.' },
      setup(R) {
        R.cap('gate', 0, 3100, 150, 0, 0);
        const st = R.cap('yard', 0, -80, -40, 0, 0.4, { name: 'BRASK ANCHORAGE' }), ts = [];
        let lost = 0;
        const o = R.obj('See the transports to the gate', { kind: 'defend', focus: () => R.firstAlive(ts) || st, prog: () => R.arrived(ts) + ' away \u00b7 ' + (6 - ts.length) + ' loading' });
        for (let i = 0; i < 6; i++) R.after(4 + i * 25, () => { ts.push(R.cap('transport', 0, 150, 70, i % 2 ? 110 : -110, 0, { asset: true, name: 'TRANSPORT ' + (i + 1), dest: [3100, 150, 0], jump: true, hitLine: 'fs-c-hauler-hit' })); R.note('TRANSPORT ' + (i + 1) + ' IS MOVING', '#6fe3b0'); });
        R.say('fs-c-launch');
        R.after(15, () => { R.wave('bailiff', 3, { dist: 1500, from: st }); R.say('fs-c-hostile'); });
        R.after(46, () => { R.wave('levy', 2, { dist: 1600, from: st }); R.wave('bailiff', 2, { dist: 1600, from: st }); R.say('fs-c-bombers'); });
        R.after(82, () => R.wave('levy', 3, { dist: 1600, at: [1600, 400, 900] }));
        R.after(112, () => { R.wave('assessor', 2, { dist: 1500, from: st }); R.wave('bailiff', 2, { dist: 1500, from: st }); R.say('fs-c-wave'); });
        R.after(142, () => { R.wave('levy', 3, { dist: 1600, at: [2000, -300, -800] }); R.wave('bailiff', 3, { dist: 1500, from: st }); });
        R.when(() => R.arrived(ts) >= 3, () => R.say('fs-c-evac-half'));
        R.timer(150, 'BOMBARDMENT', () => { R.say('fs-c-bombard', 1); R.raze(st); });
        R.when(() => ts.length === 6 && R.alive(ts) === 0, () => { const n = R.arrived(ts); lost = 6 - n; if (n >= 5) { R.done(o); R.say('fs-c-last'); } else R.lost(o); R.end(n >= 5 ? 'win' : n >= 3 ? 'partial' : 'fail'); });
        R.bonus('All six transports escape', () => R.arrived(ts) === 6 && lost === 0);
      } },
    m7: { n: 7, act: 2, name: 'Quiet Seizure', type: 'CAPITAL STRIKE', sky: 'brask', col: 6, row: 0, wing: 3, brief: 'fs-b-m7', track: 'farstar-boss',
      objs: ['Break the carrier\u2019s shield emitters', 'Destroy both hangars and all three engines'], bonus: 'Destroy her bridge', next: { win: 'm8a', fail: 'm8b' },
      after: { win: 'With the carrier crippled, the Reach can strike first for once.', partial: 'The carrier is hurt, not stopped. The Reach will take what ground that buys.', fail: 'Quiet Seizure is still launching. Candlewake has to run.' },
      setup(R) {
        const c = R.cap('carrier', 1, 2300, 0, -200, PI * 1.05, {});
        R.wave('assessor', 2, { at: [1700, 80, -100], tag: 'esc' }); R.wave('bailiff', 3, { at: [1600, -60, 100], tag: 'esc' });
        const left = () => R.partsLeft(c, 'hangar') + R.partsLeft(c, 'engine');
        const o = R.obj('Cripple the Quiet Seizure', { kind: 'strike', focus: R.strike(c, ['emitter', 'hangar', 'engine', 'bridge']), prog: () => R.partsLeft(c, 'hangar') + ' hangars \u00b7 ' + R.partsLeft(c, 'engine') + ' engines' });
        R.say('fs-c-launch'); R.when(() => R.dist(c) < 1500, () => R.say('fs-w-cap'));
        R.when(() => c.emitters === 0, () => R.say('fs-c-emitters', 1));
        R.after(110, () => { R.wave('assessor', 2, { from: c, dist: 1000 }); R.say('fs-c-wave'); });
        R.after(220, () => R.wave('bailiff', 4, { from: c, dist: 1000 }));
        R.when(() => left() === 0 || !c.alive, () => { R.done(o); R.say(c.alive ? 'fs-c-engines' : 'fs-c-capkill', 1); R.end('win', c.alive ? 7 : 5); });
        R.timer(460, 'TITHE REINFORCEMENTS', () => { R.lost(o); R.end(left() <= 2 ? 'partial' : 'fail'); });
        R.bonus('Destroy her bridge', () => !c.alive);
      } },
    m8a: { n: 8, act: 2, name: 'Counter-Claim', type: 'DEPOT RAID', sky: 'karst', col: 7, row: -1, wing: 2, brief: 'fs-b-m8a',
      objs: ['Fly into the Karst rocks and find the fuel depot', 'Burn all five silos'], bonus: 'Finish inside five minutes', next: { win: 'm9', fail: 'm9' },
      after: { win: 'The Tithe fleet is on rations. Its flagship has gone to ground in the Shroud.', partial: 'Some of their fuel burned. Their flagship has gone to ground in the Shroud.', fail: 'The depot stands, and the Last Reckoning has gone to ground in the Shroud.' },
      setup(R) {
        R.rocks(95, 2000, 0, 0, 1500, 520, 1400, 14, 76, 17, 'rock', [[2000, 0, 0, 400], [0, 0, 0, 260]]);
        const d = R.cap('depot', 1, 2000, 0, 0, 0.3, {});
        for (const q of [[1560, 140, 380], [1560, -120, -380], [2440, 120, -380], [2440, -140, 380]]) R.cap('platform', 1, q[0], q[1], q[2], rand(TAU), {});
        R.wave('assessor', 2, { at: [1500, 60, 0], tag: 'esc' }); R.wave('bailiff', 3, { at: [1700, -80, 200], tag: 'esc' });
        const o = R.obj('Burn the five fuel silos', { kind: 'strike', focus: R.strike(d, ['silo']), prog: () => R.partsLeft(d, 'silo') + ' silos standing' });
        R.say('fs-c-launch'); R.when(() => R.dist(d) < 900, () => R.say('fs-w-turrets'));
        R.after(80, () => { R.wave('bailiff', 4, { from: d, dist: 1100 }); R.say('fs-c-wave'); });
        R.after(170, () => R.wave('assessor', 2, { from: d, dist: 1100 }));
        R.after(250, () => R.wave('bailiff', 4, { from: d, dist: 1100 }));
        R.when(() => R.partsLeft(d, 'silo') === 0, () => { R.done(o); R.raze(d); R.end('win', 5); });
        R.timer(420, 'TITHE FLEET RETURNS', () => { R.lost(o); R.end(R.partsLeft(d, 'silo') <= 2 ? 'partial' : 'fail'); });
        R.bonus('Finish inside five minutes', () => R.t < 300);
      } },
    m8b: { n: 8, act: 2, name: 'Rearguard', type: 'ESCORT', sky: 'brask', col: 7, row: 1, wing: 2, brief: 'fs-b-m8b',
      objs: ['Cover Candlewake\u2019s retreat to the gate', 'Her hull must hold'], bonus: 'Drive Kraye off', next: { win: 'm9', fail: 'm9' },
      after: { win: 'Candlewake lives to fight again. The Last Reckoning has entered the Shroud.', partial: 'Candlewake made the gate on one engine. The Last Reckoning has entered the Shroud.', fail: 'Candlewake is lost with half her crew. The Marshal now commands from Farstar Light.' },
      setup(R) {
        R.cap('gate', 0, 4000, 0, 0, 0);
        const cw = R.cap('candlewake', 0, -260, -40, 0, 0, { asset: true, dest: [4000, 0, 0], spd: 25, hpK: 0.62, hitLine: 'fs-c-carrier-hit', jump: true, floor: 0.08 });
        let k = null;
        const o = R.obj('Cover Candlewake to the gate', { kind: 'defend', focus: () => cw, prog: () => 'Carrier ' + pct(cw) + '%' });
        R.say('fs-c-launch');
        R.after(10, () => { R.wave('levy', 2, { dist: 1600, from: cw }); R.wave('bailiff', 3, { dist: 1500, from: cw }); R.say('fs-c-bombers'); });
        R.after(48, () => { R.wave('assessor', 2, { dist: 1600, from: cw }); R.wave('levy', 2, { dist: 1600, from: cw }); R.say('fs-c-wave'); });
        R.after(86, () => { k = R.ace(1600); R.say('fs-r-return', 1); R.wave('bailiff', 2, { dist: 1600 }); });
        R.after(122, () => { R.wave('levy', 4, { dist: 1600, from: cw }); R.wave('bailiff', 2, { dist: 1500, from: cw }); R.say('fs-w-bomber'); });
        R.when(() => k && k.hp <= k.hpMax * 0.4, () => { R.flee(k); R.say('fs-r-retreat', 1); });
        R.when(() => cw.arrived, () => { R.done(o); R.say('fs-c-gate'); R.end(cw.hp / cw.hpMax >= 0.3 ? 'win' : 'partial'); });
        R.when(() => cw.hp <= cw.hpMax * 0.09, () => { R.lost(o); R.flag('carrierLost'); R.raze(cw); R.end('fail', 5); });
        R.bonus('Drive Kraye off', () => !!k && k.fled);
      } },
    m9: { n: 9, act: 3, name: 'Eye of the Storm', type: 'RECON', sky: 'shroud', col: 8, row: 0, wing: 1, brief: 'fs-b-m9', intro: 'fs-n-act3',
      objs: ['Scan the three Tithe pickets in the Shroud', 'Find the flagship, then get out'], bonus: 'Destroy a picket',
      next: (out, camp) => (out !== 'fail' && camp.tide >= 1 ? 'm10a' : 'm10b'),
      after: { win: 'The Marshal has a position. What she does with it depends on what the Reach has left.', partial: 'A rough position. What the Marshal does with it depends on what the Reach has left.', fail: 'No position. The flagship will choose where the last battle is fought.' },
      setup(R) {
        const pk = [[1400, 80, -500], [2500, -100, 400], [3500, 50, -260]].map((q, i) => R.cap('picket', 1, q[0], q[1], q[2], 1 + i * 2, { name: 'PICKET ' + (i + 1), spd: 0 }));
        const sc = pk.map(c => R.scanEnt(c, 300, 4));
        for (let i = 0; i < 16; i++) R.mine(600 + rand(0, 3000), rand(-220, 220), rand(-700, 700));
        for (const c of pk) R.wave('bailiff', 2, { at: [c.x - 150, c.y + 80, c.z + 100], tag: 'pat' });
        const n = () => sc.filter(s => s.done).length;
        const o = R.obj('Scan the three pickets', { kind: 'goto', focus: () => sc.find(s => !s.done), prog: () => n() + ' / 3' });
        R.say('fs-c-launch'); R.after(6, () => R.say('fs-w-nebula'));
        R.g.onScan = () => { if (n() < 3) R.say('fs-c-scan'); };
        R.timer(480, 'ESCORTS ARRIVE', () => { R.lost(o); R.end(n() >= 2 ? 'partial' : 'fail'); });
        R.when(() => n() === 3, () => {
          R.done(o); R.say('fs-c-scan-done');
          const f = R.cap('flagship', 1, 5200, 0, 200, PI, { spd: 0 }), w = R.wp(4350, 60, 200, 'CONTACT'), o2 = R.obj('Find the Last Reckoning', { kind: 'goto', focus: () => w });
          R.when(() => R.near(w, 300), () => {
            R.done(o2); R.say('fs-c-flagship', 1); R.wave('assessor', 2, { from: f, dist: 700 }); R.wave('bailiff', 3, { from: f, dist: 700 });
            const x = R.wp(2400, 300, 1500, 'EXTRACTION'), o3 = R.obj('Escape to the extraction point', { kind: 'goto', focus: () => x });
            R.when(() => R.near(x, 240), () => { R.done(o3); R.end('win', 2); });
          });
        });
        R.bonus('Destroy a picket', () => pk.some(c => !c.alive));
      } },
    m10a: { n: 10, act: 3, name: 'Broken Ledger', type: 'FORTRESS ASSAULT', sky: 'farstar', col: 9, row: -1, wing: 3, brief: 'fs-b-m10a', track: 'farstar-boss',
      objs: ['Break the four emitters on the fortress bastions', 'Destroy the core at the hub'], bonus: 'Fly through the fortress ring', next: { win: 'm11a', fail: 'm11b' },
      after: { win: 'The road home is shut. The Last Reckoning is alone in the Reach.', partial: 'The road home is shut. The Last Reckoning is alone in the Reach.', fail: 'The fortress holds, and the flagship is already moving on Farstar Light.' },
      setup(R) {
        const f = R.cap('fortress', 1, 2400, 0, 0, 0, {});
        R.wave('assessor', 3, { at: [1800, 100, 200], tag: 'esc' }); R.wave('bailiff', 4, { at: [1700, -100, -200], tag: 'esc' });
        const o = R.obj('Destroy the fortress core', { kind: 'strike', focus: R.strike(f, ['emitter', 'core']), prog: () => (f.emitters ? f.emitters + ' emitters' : 'Core ' + R.partPct(f, 'core') + '%') });
        R.say('fs-c-launch'); R.when(() => R.dist(f) < 1500, () => R.say('fs-w-cap')); R.when(() => f.emitters === 0, () => R.say('fs-c-emitters', 1));
        let thr = false, px = R.p.x;
        R.every(0.1, () => { const p = R.p; if ((px - f.x) * (p.x - f.x) < 0 && Math.hypot(p.y - f.y, p.z - f.z) < 250 && Math.hypot(p.y - f.y, p.z - f.z) > 50) { if (!thr) R.note('THREADED THE RING', '#ffd166'); thr = true; } px = p.x; });
        R.after(80, () => { R.wave('bailiff', 4, { from: f, dist: 1000 }); R.say('fs-c-wave'); });
        R.after(165, () => R.wave('assessor', 3, { from: f, dist: 1000 }));
        R.after(250, () => R.wave('bailiff', 5, { from: f, dist: 1000 }));
        R.when(() => R.partsLeft(f, 'core') === 0, () => { R.done(o); R.raze(f); R.say('fs-c-capkill', 1); R.end('win', 6); });
        R.timer(470, 'FLAGSHIP SAILS', () => { R.lost(o); R.end('fail'); });
        R.bonus('Fly through the fortress ring', () => thr);
      } },
    m10b: { n: 10, act: 3, name: 'The Last Light', type: 'STATION DEFENCE', sky: 'farstar', col: 9, row: 1, wing: 3, brief: 'fs-b-m10b',
      objs: ['Defend Farstar Light through six assaults', 'Stop the siege cruiser\u2019s torpedoes'], bonus: 'Keep the Light above 50%', next: { win: 'm11b', fail: 'm11c' },
      after: { win: 'The Light held. But the flagship itself is coming, and it does not need to get close.', partial: 'The Light held. But the flagship itself is coming, and it does not need to get close.', fail: 'Farstar Light is breaking up. All that remains is to save who can be saved.' },
      setup(R) {
        const L = R.cap('light', 0, 600, 0, 0, 0, { asset: true, hitLine: 'fs-c-station-hit' });
        const o = R.obj('Defend Farstar Light', { kind: 'defend', focus: () => L });
        R.say('fs-c-launch');
        R.waves([[['levy', 3], ['bailiff', 3]], [['levy', 4], ['assessor', 2]], [['levy', 4], ['bailiff', 4]], [['siege', 1], ['bailiff', 3]], [['levy', 5], ['ace', 1]], [['levy', 5], ['assessor', 2], ['bailiff', 3]]],
          { from: L, dist: 2000, limit: 60, label: 'ASSAULT', obj: o, extra: () => 'Light ' + pct(L) + '%', say: ['fs-c-bombers', 'fs-c-wave', 'fs-w-bomber', 'fs-c-torp', 'fs-r-return', 'fs-c-wave'], done() { R.done(o); R.say('fs-w-clear'); R.end('win'); } });
        R.when(() => !L.alive, () => { R.lost(o); R.end('fail', 5); });
        R.bonus('Keep the Light above 50%', () => L.hp / L.hpMax >= 0.5);
      } },
    m11a: { n: 11, act: 3, name: 'Last Reckoning', type: 'FINAL ASSAULT', sky: 'farstar', col: 10, row: -1.5, wing: 4, brief: 'fs-b-m11a', track: 'farstar-boss',
      objs: ['Break the flagship\u2019s four shield emitters', 'Destroy its engines, then the bridge'], bonus: 'Shoot down Auditor Kraye', next: { win: 'end-victory', fail: 'end-stalemate' },
      after: { win: '', fail: '' },
      setup(R) {
        if (!R.camp.flags.carrierLost) R.cap('candlewake', 0, -500, -80, -260, 0.1, { spd: 7 });
        const f = R.cap('flagship', 1, 3000, 0, 0, PI, { spd: 5 });
        R.wave('assessor', 3, { at: [2100, 120, 240], tag: 'esc' }); R.wave('bailiff', 5, { at: [2000, -100, -240], tag: 'esc' });
        let k = null;
        const o = R.obj('Destroy the Last Reckoning', { kind: 'strike', focus: R.strike(f), prog: () => R.strikeProg(f) });
        R.say('fs-c-launch'); R.after(7, () => R.say('fs-w-final')); R.when(() => R.dist(f) < 1700, () => R.say('fs-c-flagship'));
        R.when(() => f.emitters <= 2, () => { k = R.ace(1500, { mortal: true }); R.say('fs-r-flagship', 1); });
        R.when(() => f.emitters === 0, () => R.say('fs-c-emitters', 1));
        R.when(() => f.engines === 0, () => R.say('fs-c-bridge', 1));
        R.when(() => k && !k.alive && !k.fled, () => { R.say('fs-r-death', 1); R.flag('kraye'); });
        R.after(120, () => R.wave('bailiff', 4, { from: f, dist: 1100 }));
        R.after(240, () => { R.wave('assessor', 2, { from: f, dist: 1100 }); R.say('fs-c-wave'); });
        R.after(360, () => R.wave('bailiff', 4, { from: f, dist: 1100 }));
        R.when(() => !f.alive, () => { R.done(o); R.say('fs-c-capkill', 1); R.end('win', 8); });
        R.timer(620, 'LANTERN FLIGHT IS SPENT', () => { R.lost(o); R.end('fail'); });
        R.bonus('Shoot down Auditor Kraye', () => !!k && !k.alive && !k.fled);
      } },
    m11b: { n: 11, act: 3, name: 'Embers', type: 'TIMED STRIKE', sky: 'farstar', col: 10, row: 0, wing: 4, brief: 'fs-b-m11b', track: 'farstar-boss',
      objs: ['Break the flagship\u2019s two remaining shield emitters', 'Destroy all four engines before it reaches firing range'], bonus: 'Stop it with 1,500 to spare', next: { win: 'end-stalemate', fail: 'end-defeat' },
      after: { win: '', fail: '' },
      setup(R) {
        const L = R.cap('light', 0, -1700, 0, 0, 0, { name: 'FARSTAR LIGHT' });
        const f = R.cap('flagship', 1, 2900, 0, 260, PI, { spd: 8, dest: [-1700, 0, 0] });
        R.wave('assessor', 2, { at: [2100, 100, 300], tag: 'esc' }); R.wave('bailiff', 4, { at: [2000, -80, 100], tag: 'esc' });
        const range = () => Math.max(0, Math.round(Math.hypot(f.x - L.x, f.z - L.z) - 1400));
        R.g.maxFoes = 8; R.wreck(f, 'emitter', 2); R.wreck(f, 'hangar', 1);
        const o = R.obj('Stop the Last Reckoning', { kind: 'strike', focus: R.strike(f, ['emitter', 'engine']), prog: () => f.engines + ' engines \u00b7 ' + AG.u.fmt(range()) + ' to range' });
        R.say('fs-c-launch'); R.after(7, () => R.say('fs-r-flagship')); R.when(() => f.emitters === 0, () => R.say('fs-c-emitters', 1));
        R.when(() => range() < 1200, () => R.say('fs-c-time', 1));
        R.after(90, () => { R.wave('bailiff', 4, { from: f, dist: 1000 }); R.say('fs-c-wave'); });
        R.after(180, () => R.wave('assessor', 2, { from: f, dist: 1000 }));
        R.when(() => f.engines === 0 || f.dying > 0 || !f.alive, () => { R.done(o); f.dest = null; R.say(f.alive && f.dying <= 0 ? 'fs-c-engines' : 'fs-c-capkill', 1); R.end('win', 6); });
        R.when(() => range() <= 0 && f.engines > 0 && f.alive && f.dying <= 0, () => { R.lost(o); R.say('fs-r-win', 1); R.raze(L); R.end('fail', 7); });
        R.bonus('Stop it with 1,500 to spare', () => (f.engines === 0 || !f.alive) && range() >= 1500);
      } },
    m11c: { n: 11, act: 3, name: 'Lanterns Out', type: 'EVACUATION', sky: 'farstar', col: 10, row: 1.5, wing: 2, brief: 'fs-b-m11c',
      objs: ['Cover the last five transports to the gate', 'Three must escape'], bonus: 'All five transports escape', next: { win: 'end-exile', fail: 'end-defeat' },
      after: { win: '', fail: '' },
      setup(R) {
        R.cap('gate', 0, 3700, 80, 0, 0);
        const L = R.cap('light', 0, -300, 0, -300, 0, { hpK: 0.3 }), ts = [];
        R.raze(L, 200);
        const o = R.obj('Cover the last transports', { kind: 'defend', focus: () => R.firstAlive(ts) || L, prog: () => R.arrived(ts) + ' away \u00b7 ' + (5 - ts.length) + ' loading' });
        for (let i = 0; i < 5; i++) R.after(3 + i * 20, () => ts.push(R.cap('transport', 0, 40, 60 - i * 20, i % 2 ? 120 : -40, 0, { asset: true, name: 'TRANSPORT ' + (i + 1), dest: [3700, 80, 0], jump: true, hitLine: 'fs-c-hauler-hit' })));
        R.say('fs-c-launch'); R.after(8, () => R.say('fs-w-final'));
        R.after(12, () => { R.wave('bailiff', 4, { dist: 1500 }); R.wave('levy', 2, { dist: 1600 }); R.say('fs-c-bombers'); });
        R.after(48, () => { R.wave('assessor', 2, { dist: 1500 }); R.wave('levy', 3, { dist: 1600, at: [1800, 300, 900] }); });
        R.after(84, () => { R.ace(1500); R.say('fs-r-return', 1); R.wave('bailiff', 3, { dist: 1500 }); });
        R.after(118, () => { R.wave('levy', 4, { dist: 1600, at: [2400, -200, -700] }); R.wave('assessor', 2, { dist: 1500 }); R.say('fs-c-wave'); });
        R.when(() => R.arrived(ts) >= 3, () => R.say('fs-c-evac-half'));
        R.when(() => ts.length === 5 && R.alive(ts) === 0, () => { const n = R.arrived(ts); if (n >= 3) { R.done(o); R.say('fs-c-last'); } else { R.lost(o); R.say('fs-r-win'); } R.end(n >= 3 ? 'win' : 'fail', 4); });
        R.bonus('All five transports escape', () => R.arrived(ts) === 5);
      } }
  };
  const ORDER = ['m1', 'm2', 'm3a', 'm3b', 'm4', 'm5a', 'm5b', 'm6a', 'm6b', 'm7', 'm8a', 'm8b', 'm9', 'm10a', 'm10b', 'm11a', 'm11b', 'm11c'];
  for (const id of ORDER) MISSIONS[id].id = id;
  const ENDINGS = {
    'end-victory': { name: 'Paid in Full', line: 'fs-n-end-victory', kind: 'VICTORY', col: '#ffd98a', row: -2.2 },
    'end-stalemate': { name: 'The Long Watch', line: 'fs-n-end-stalemate', kind: 'STALEMATE', col: '#9fd0e8', row: -0.75 },
    'end-exile': { name: 'The Exile Fleet', line: 'fs-n-end-exile', kind: 'EXILE', col: '#c9c2ff', row: 0.8 },
    'end-defeat': { name: 'Account Closed', line: 'fs-n-end-defeat', kind: 'DEFEAT', col: '#ff6a5a', row: 2.2 }
  };
  const ACTS = ['', 'ARREARS', 'COLLECTION', 'RECKONING'];
  /* Vigil: the endless arena */
  const ARENA = { id: 'vigil', arena: true, name: 'Vigil', type: 'ENDLESS ARENA', sky: 'vigil', wing: 0, setup(R) { R.arena(AG.demo ? 3 : 0); } };
  const RANKS = [[0, 'CADET'], [4000, 'WICK'], [12000, 'LAMPLIGHTER'], [26000, 'WARDEN'], [48000, 'BEACON'], [80000, 'FARSTAR']];

  /* =====================================================================================================
     one session: menus, the campaign chart, briefings, the hangar, the flight itself, debriefs and endings
     ===================================================================================================== */
  function create() {
    if (!G3.ok) return { update() {}, draw(c) { G3.unavailable(c); }, ai() {}, state: {}, get over() { return false; }, get score() { return 0; }, summary() { return ''; } };
    const SM_ = G3.ok ? smallModels() : null;
    const save = { camp: null, best: {}, flown: 0, heron: false, endings: [], arena: { wave: 0, score: 0 }, craft: 'wren', invert: false, nose: false };
    if (!AG.demo) { const d = AG.store.get(ID, null); if (d && typeof d === 'object') for (const k in save) if (d[k] !== undefined && d[k] !== null) save[k] = d[k]; }
    const commit = () => { if (!AG.demo) AG.store.set(ID, save); };
    const newCamp = () => ({ at: 'm1', path: [], tide: 0, flags: {}, end: null });
    const unlocked = c => (c.need === 99 ? save.heron : save.flown >= c.need);

    const g = {
      t: 0, ft: 0, over: false, score: 0, screen: 'title', scrT: 0, inT: 0, sel: 0, M: null, sky: SKIES.halden, mode: '', endT: 0, endD: 0, outcome: null, sense: 1e9, shotAt: false, onScan: null, timer: null,
      objs: [], bonus: [], trig: [], conds: [], evs: [], notes: [], kills: 0, shots: 0, hits: 0, wingStart: 0, wingLost: 0, dmgIn: 1, god: false, deadT: 0, replay: false, pts: 0,
      wave: 0, mult: 1, multT: 0, flux: 1, waveT: 0, banner: '', bannerSub: '', bannerT: 9, bannerC: '#fff', shake: 0, camp: null, craftI: 0, mapSel: 'm1', result: null, ending: null, missions: 0, maxFoes: 12, focusE: null, bounds: 6500,
      camX: 0, camY: 0, camZ: 0, camA: 0, camP: 0, fov: 60, orbit: 0, flash: 0, warnT: 0, debug: null, flags: {}, rest: 1, foeMsl: false, pend: null, confirmNew: false, saidTorp: false, pFire: 0, pFireN: 0, tFire: 0, tFireN: 0, maxAtk: 3
    };
    const p = { tk: 'ship', isP: true, team: 0, alive: false, gone: true, x: 0, y: 0, z: 0 };
    const F = { ships: [], caps: [], parts: [], bolts: [], msl: [], mines: [], picks: [], scans: [], pods: [], rocks: [], wps: [], fx: [], chunks: [], rings: [], lances: [], rockMesh: null, rockGeo: null };
    const boltPool = [], fxPool = [];
    const LP = [0, 0, 0], T3 = [0, 0, 0], BF = [0, 0, 0], BU = [0, 0, 0], BR = [0, 0, 0];

    /* ---------- radio: one line at a time, spoken if the recording is there, always subtitled ---------- */
    const comms = { q: [], cur: null, t: 0, dur: 0, spoke: false, gap: 0, cool: {} };
    const moth = () => { for (const s of F.ships) if (s.wing && s.slot === 1) return s.alive; return g.screen !== 'flight'; };
    function say(id, pri) {
      const l = LINE[id];
      if (AG.demo || !l || (l[1] === 'wing' && !moth())) return;
      if (!pri && (comms.q.length >= 2 || comms.cool[id] > g.t)) return;
      comms.cool[id] = g.t + 22;
      if (pri) comms.q.unshift(id); else comms.q.push(id);
    }
    function hush() { comms.q.length = 0; comms.cur = null; AG.audio.hush(); }
    function updComms(dt) {
      if (comms.cur) {
        comms.t += dt;
        if (comms.t > comms.dur && !(comms.spoke && AG.audio.speaking() && comms.t < comms.dur + 9)) { comms.cur = null; comms.gap = 0.3; }
      } else if (comms.q.length && (comms.gap -= dt) <= 0) {
        const l = LINE[comms.q.shift()];
        comms.cur = l; comms.t = 0; comms.dur = 1.3 + l[2].split(' ').length * 0.34; comms.spoke = AG.audio.speak(l[0]);
        if (g.screen === 'flight') AG.audio.tone({ type: 'square', f: 1250, f2: 900, dur: 0.05, vol: 0.05 });
      }
    }
    function note(text, col) { if (AG.demo) return; g.notes.push({ text, col: col || C.hud, t: 0 }); if (g.notes.length > 4) g.notes.shift(); }
    function banner(title, sub, col) { g.banner = title; g.bannerSub = sub || ''; g.bannerC = col || '#fff'; g.bannerT = 0; }
    const rumble = (a, b, ms) => { if (!AG.demo) AG.input.rumble(a, b, ms); };

    /* ---------- geometry helpers ---------- */
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    function basis(a, pt, r) {      // the same axes G3.at gives a model: forward, up, right
      const ca = Math.cos(a), sa = Math.sin(a), cp = Math.cos(pt), sp = Math.sin(pt), cr = Math.cos(r), sr = Math.sin(r);
      BF[0] = cp * ca; BF[1] = sp; BF[2] = cp * sa;
      BU[0] = -cr * sp * ca - sr * sa; BU[1] = cr * cp; BU[2] = -cr * sp * sa + sr * ca;
      BR[0] = sr * sp * ca - cr * sa; BR[1] = -sr * cp; BR[2] = sr * sp * sa + cr * ca;
    }
    function local(s, q, out) { out[0] = s.x + BF[0] * q[0] + BU[0] * q[1] + BR[0] * q[2]; out[1] = s.y + BF[1] * q[0] + BU[1] * q[1] + BR[1] * q[2]; out[2] = s.z + BF[2] * q[0] + BU[2] * q[1] + BR[2] * q[2]; return out; }
    /* where to shoot to hit t with a shot of speed v fired from s: leaves the point in LP, returns the range */
    function lead(s, t, v) {
      const d = Math.hypot(t.x - s.x, t.y - s.y, t.z - s.z);
      let tt = d / v;
      LP[0] = t.x + (t.vx || 0) * tt; LP[1] = t.y + (t.vy || 0) * tt; LP[2] = t.z + (t.vz || 0) * tt;
      tt = Math.hypot(LP[0] - s.x, LP[1] - s.y, LP[2] - s.z) / v;
      LP[0] = t.x + (t.vx || 0) * tt; LP[1] = t.y + (t.vy || 0) * tt; LP[2] = t.z + (t.vz || 0) * tt;
      return d;
    }
    /* angle between a ship's nose and a point */
    function offNose(s, x, y, z) { const dx = x - s.x, dy = y - s.y, dz = z - s.z, l = Math.hypot(dx, dy, dz) || 1; return Math.acos(clamp((dx * s.fx + dy * s.fy + dz * s.fz) / l, -1, 1)); }
    /* a capital ship's own frame */
    function toCap(c, x, y, z, out) { const dx = x - c.x, dz = z - c.z, ca = Math.cos(c.a), sa = Math.sin(c.a); out[0] = dx * ca + dz * sa; out[1] = y - c.y; out[2] = -dx * sa + dz * ca; return out; }
    function inCap(c, x, y, z, grow) {
      toCap(c, x, y, z, T3);
      const B = c.H.boxes;
      for (let i = 0; i < B.length; i++) { const b = B[i]; if (Math.abs(T3[0] - b[0]) < b[3] + grow && Math.abs(T3[1] - b[1]) < b[4] + grow && Math.abs(T3[2] - b[2]) < b[5] + grow) return b; }
      return null;
    }
    function capPoint(c, lx, ly, lz, out) { const ca = Math.cos(c.a), sa = Math.sin(c.a); out[0] = c.x + lx * ca - lz * sa; out[1] = c.y + ly; out[2] = c.z + lx * sa + lz * ca; return out; }

    /* ---------- light: every glow in the scene is one of these, drawn in a single batch ---------- */
    function puff(x, y, z, vx, vy, vz, size, gc, life, grow, drag, streak) {
      if (F.fx.length > 520) return;
      const q = fxPool.pop() || {};
      q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.size = size; q.gc = gc; q.life = life; q.t = 0; q.grow = grow || 0; q.drag = drag === undefined ? 1.6 : drag; q.streak = streak || 0;
      F.fx.push(q);
    }
    function sparks(x, y, z, n, speed, gc, size) {
      for (let i = 0; i < n; i++) { const a = rand(TAU), e = rand(-1, 1), c = Math.sqrt(1 - e * e), v = speed * rand(0.3, 1); puff(x, y, z, Math.cos(a) * c * v, e * v, Math.sin(a) * c * v, size || 0.7, gc, rand(0.3, 0.8), 0, 1.2, 1); }
    }
    function pan(x, y, z) { const dx = x - p.x, dz = z - p.z; return clamp((-dx * Math.sin(g.camA) + dz * Math.cos(g.camA)) / 400, -1, 1); }
    function boom(x, y, z, s, gc) {
      const hot = gc || GC.fire;
      puff(x, y, z, 0, 0, 0, s * 9, GC.hot, 0.22, s * 70, 0);
      for (let i = 0; i < 7 + s * 3; i++) { const a = rand(TAU), e = rand(-1, 1), c = Math.sqrt(1 - e * e), v = s * rand(6, 26); puff(x + Math.cos(a) * c * s * 2, y + e * s * 2, z + Math.sin(a) * c * s * 2, Math.cos(a) * c * v, e * v, Math.sin(a) * c * v, s * rand(4, 8), i % 3 ? hot : GC.ember, rand(0.5, 1.2), s * 4, 2.2); }
      sparks(x, y, z, Math.min(18, 8 + s * 3), s * 90, GC.hot, 0.5 + s * 0.2);
      if (F.rings.length < 12) F.rings.push({ x, y, z, r1: s * 42, t: 0, life: 0.55 + s * 0.05, gc: hot });
      const n = Math.min(6, 2 + Math.round(s));
      for (let i = 0; i < n && F.chunks.length < 46; i++) F.chunks.push({ m: randi(0, 2), x, y, z, vx: rand(-1, 1) * s * 24, vy: rand(-1, 1) * s * 24, vz: rand(-1, 1) * s * 24, a: rand(TAU), b: rand(TAU), sa: rand(-4, 4), sb: rand(-4, 4), t: 0, life: rand(1.6, 3.2), size: s * rand(0.7, 1.5) });
      const d = Math.hypot(x - g.camX, y - g.camY, z - g.camZ);
      if (d < 2200) {
        if (s >= 4) sfx.bigBoom(); else if (d < 1300) sfx.boom(pan(x, y, z));
        const k = clamp(s * 90 / (d + 60), 0, 1);
        if (k > 0.06) { fx.shake(k * 0.7); g.shake = Math.max(g.shake, k); rumble(k, k * 0.6, 120 + s * 60); }
      }
    }
    function jumpFlash(x, y, z, gc) {
      puff(x, y, z, 0, 0, 0, 26, gc || GC.tithe, 0.5, 60, 0);
      for (let i = 0; i < 6; i++) puff(x, y, z, rand(-1, 1) * 160, rand(-1, 1) * 60, rand(-1, 1) * 160, 1.2, GC.white, 0.5, 0, 1, 1);
    }

    /* ---------- spawning ---------- */
    function spawnShip(kind, team, x, y, z, a, o) {
      o = o || {};
      const K = KIND[kind], mdl = fighter(K.mesh), hk = o.hpK || 1;
      const s = {
        tk: 'ship', kind, K, mdl, mesh: mdl.mesh, team, x, y, z, a: a || 0, p: 0, roll: 0, spd: K.spd * 0.85, vx: 0, vy: 0, vz: 0, fx: Math.cos(a || 0), fy: 0, fz: Math.sin(a || 0), yr: 0,
        hp: K.hu * hk, hpMax: K.hu * hk, sh: K.sh * hk, shMax: K.sh * hk, shT: 0, shF: 0, hitT: 0, r: K.r, alive: true, gone: false, name: o.name || K.name, tag: o.tag || '', tint: o.tint || (team ? '#5c1d27' : '#e0a94e'),
        tgt: null, pref: o.pref || (K.torp ? 'asset' : chance(0.45) ? 'player' : 'any'), mode: 'run', modeT: 0, thinkT: rand(0.2, 0.9), fireT: rand(0.8, 2.2), burst: 0, gunT: 0, gi: 0, torpT: rand(2, 5), mslT: rand(9, 16),
        jink: rand(TAU), jinkT: 0, stun: 0, bx: 0, by: 0, bz: 0, avT: 0, avx: 0, avy: 0, avz: 0, ace: !!K.ace, wing: !!o.wing, slot: o.slot || 0, leave: false, fled: false, floor: o.floor || 0, big: false, eng: K.eng, hurtBy: null,
        lat: 0, rollT: 0, tauntT: rand(9, 15), tailT: 0, hx: x, hy: y, hz: z, isP: false
      };
      F.ships.push(s);
      return s;
    }
    function wave(kind, n, o) {
      o = o || {};
      const ref = o.from || p, d = o.dist || 1400, out = [];
      let cx, cy, cz, base;
      if (o.at) { cx = o.at[0]; cy = o.at[1]; cz = o.at[2]; base = Math.atan2(cz - p.z, cx - p.x); }
      else {
        base = (ref === p ? p.a + rand(-1, 1) * (o.spread === undefined ? 0.8 : o.spread) : rand(TAU));
        const el = rand(-0.22, 0.22);
        cx = ref.x + Math.cos(base) * Math.cos(el) * d; cy = ref.y + Math.sin(el) * d; cz = ref.z + Math.sin(base) * Math.cos(el) * d;
        jumpFlash(cx, cy, cz);
      }
      for (let i = 0; i < n; i++) out.push(spawnShip(kind, 1, cx + rand(-70, 70), cy + rand(-45, 45), cz + rand(-70, 70), base + PI + rand(-0.3, 0.3), o));
      return out;
    }
    function ace(d, o) {
      const k = wave('auditor', 1, { dist: d || 1600, name: 'KRAYE', tint: '#101117', hpK: (o && o.hpK) || (g.M && g.M.act === 3 ? 1.5 : 1.2) })[0];
      k.pref = 'player'; k.floor = o && o.mortal ? 0 : 0.12; k.kraye = true;
      return k;
    }
    function spawnCap(cls, team, x, y, z, a, o) {
      o = o || {};
      const Hh = hull(cls), K = CAPS[cls], tier = K.tier || 1;
      const c = {
        tk: 'cap', cls, K, H: Hh, team, x, y, z, a: a || 0, spd: o.spd !== undefined ? o.spd : K.spd, cur: 0, vx: 0, vy: 0, vz: 0, hp: K.hp * (o.hpK || 1), hpMax: K.hp, sh: 0, shMax: 0, r: Hh.R, alive: true, arrived: false,
        name: o.name || K.name, parts: [], asset: !!o.asset, shielded: false, shF: 0, hitT: 0, dying: 0, razeT: 0, tag: o.tag || '', dest: o.dest || null, jump: !!o.jump, arriveR: 130, big: true, emitters: 0, engines: 0, eng0: 0,
        beamA: rand(TAU), hitLine: o.hitLine || '', floor: (o.floor || 0) * K.hp, mined: false, siege: !!o.siege, siegeT: 6, said: false, fireK: 0
      };
      for (const q of Hh.parts) {
        const T = PART[q[0]];
        const part = {
          tk: 'part', type: q[0], T, cap: c, team, lx: q[1], ly: q[2], lz: q[3], up: q[4], size: q[5], x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, hp: T.hp * tier, hpMax: T.hp * tier, sh: 0, shMax: 0, r: T.rk * q[5], alive: true,
          name: T.name, aim: c.a, aimP: 0, cool: rand(1, 3), burst: 0, gunT: 0, thinkT: rand(1), tgt: null, spawnT: rand(7, 12), big: true, hitT: 0, prot: q[0] !== 'turret' && q[0] !== 'emitter', burnT: 0
        };
        c.parts.push(part); F.parts.push(part);
        if (q[0] === 'engine') c.eng0++;
      }
      poseCap(c);
      F.caps.push(c);
      return c;
    }
    function poseCap(c) {
      const ca = Math.cos(c.a), sa = Math.sin(c.a);
      let em = 0, en = 0;
      for (const q of c.parts) {
        const ly = q.ly + q.up * q.T.cy * q.size;
        q.x = c.x + q.lx * ca - q.lz * sa; q.y = c.y + ly; q.z = c.z + q.lx * sa + q.lz * ca; q.vx = c.vx; q.vy = c.vy; q.vz = c.vz;
        if (q.alive) { if (q.type === 'emitter') em++; else if (q.type === 'engine') en++; }
      }
      c.emitters = em; c.engines = en; c.shielded = em > 0;
    }
    /* a field of rock or wreckage: one mesh, and a list of spheres to fly around. keep: [x, y, z, r] zones left clear */
    function rocks(n, cx, cy, cz, rx, ry, rz, s0, s1, seed, kind, keep) {
      const rnd = AG.u.rng(seed), geo = F.rockGeo || (F.rockGeo = G3.geo());
      geo.jit = 0.16;
      for (let i = 0; i < n; i++) {
        const x = cx + (rnd() * 2 - 1) * rx, y = cy + (rnd() * 2 - 1) * ry, z = cz + (rnd() * 2 - 1) * rz, r = s0 + (s1 - s0) * Math.pow(rnd(), 2.2);
        let ok = true;
        if (keep) for (const k of keep) if (Math.hypot(x - k[0], y - k[1], z - k[2]) < k[3] + r) ok = false;
        if (!ok) { rnd(); continue; }
        if (kind === 'wreck' && rnd() < 0.45) {
          // a slab of dead hull: plating, a rib or two, a line of dark windows
          geo.at(x, y, z, rnd() * TAU, r / 10);
          geo.box(0, 0, 0, 20, 3 + rnd() * 5, 9 + rnd() * 8, rnd() < 0.5 ? '#3a3d48' : '#4a4640', 0.7 + rnd() * 0.3);
          geo.box(rnd() * 6 - 3, 3, 0, 3, 7, 12, '#2c2e38'); geo.box(-7, -2, 2, 10, 2, 2, '#55402a');
          geo.at(0, 0, 0);
          F.rocks.push({ x, y, z, r: r * 0.9 });
        } else {
          if (kind === 'wreck') rock(geo, x, y, z, r, rnd, '#33353e', '#4a3a30'); else rock(geo, x, y, z, r, rnd, '#4a433e', '#5c5046');
          F.rocks.push({ x, y, z, r: r * 0.86 });
        }
      }
    }
    function mine(x, y, z) { const m = { tk: 'mine', x, y, z, vx: 0, vy: 0, vz: 0, hp: 18, hpMax: 18, sh: 0, shMax: 0, r: 7, alive: true, awake: false, team: 1, name: 'MINE', ph: rand(TAU), big: false, beepT: 0 }; F.mines.push(m); return m; }
    function pickup(type, x, y, z, v) { F.picks.push({ type, x, y, z, vx: v ? rand(-12, 12) : 0, vy: v ? rand(-12, 12) : 0, vz: v ? rand(-12, 12) : 0, t: 0, ph: rand(TAU) }); }
    const PICKNAME = { repair: 'REPAIR', shield: 'SHIELD', missile: 'MISSILES', flux: 'GUN UPGRADE', mult: 'SCORE x2' };
    const PICK = { repair: ['HULL REPAIRED', '#6fe3b0', GC.green], shield: ['SHIELDS RESTORED', '#6fd6ff', GC.flux], missile: ['MISSILES RESTOCKED', '#ffffff', GC.white], flux: ['WEAPONS UPGRADED', '#ffc46b', GC.driver], mult: ['SCORE x2', '#ffd166', GC.gold] };

    /* ---------- damage ---------- */
    function hurt(t, dmg, shM, huM, from, x, y, z) {
      if (!t.alive) return;
      if (t.tk === 'part') return hurtPart(t, dmg * huM, from, x, y, z);
      if (t.tk === 'cap') return hurtCap(t, dmg * huM, from, x, y, z);
      if (t.tk !== 'ship') { t.hp -= dmg; if (t.hp <= 0) { if (t.tk === 'mine') popMine(t, from); else popMissile(t, from); } return; }
      if (t.leave || (t.ace && t.rollT > 0.1 && chance(0.75))) return;
      if (t.isP) {
        if (g.god || g.endT > 0 || (p.rollT > 0.12 && chance(0.7))) return;
        dmg *= g.dmgIn;
      }
      let d = dmg;
      if (t.sh > 0) {
        const ds = d * shM;
        if (ds <= t.sh) { t.sh -= ds; d = 0; } else { d = (ds - t.sh) / shM; t.sh = 0; if (t.isP) { say('fs-w-shield'); sfx.alarm(); } }
        t.shF = 0.32;
      }
      if (d > 0) { t.hp -= d * huM; t.hitT = 0.16; if (x !== undefined) sparks(x, y, z, 3, 50, GC.hot, 0.5); }
      t.shT = t.isP ? 4.2 : t.ace ? 2.6 : 3.6; t.hurtBy = from; t.jinkT = 1.6;
      if (t.ace && t.rollT <= 0 && g.ft > (t.rollAt || 0)) { t.rollT = 0.6; t.lat = (chance(0.5) ? 1 : -1) * 95; t.rollAt = g.ft + 1.3; }
      if (from && from.isP) { g.hits++; if (t.kraye && !t.leave) chatter('fs-r-hit', 0.2); }
      if (t.isP) {
        g.shotAt = true; p.hurtT = 0.35;
        if (from) { p.dmgA = Math.atan2(from.z - p.z, from.x - p.x) - p.a; p.dmgT = 1; }
        const k = clamp(dmg / 22, 0.15, 1);
        fx.shake(k * 0.5); g.shake = Math.max(g.shake, k * 0.6); rumble(0.3 + k * 0.6, 0.3 + k * 0.4, 110);
        if (d > 0) { sfx.hit(); fx.flash('#ff5a4a', 0.1 * k); if (p.hp < p.hpMax * 0.3 && p.hp > 0) say('fs-w-low'); } else AG.audio.tone({ type: 'sine', f: 1700, f2: 600, dur: 0.07, vol: 0.09 });
        if (from && from.kraye) chatter(chance(0.5) ? 'fs-r-taunt1' : 'fs-r-taunt2', 0.12);
      } else if (t.wing && t.hp < t.hpMax * 0.5 && t.slot === 1) chatter('fs-w-hit', 0.3);
      if (t.floor && t.hp < t.hpMax * t.floor) { t.hp = t.hpMax * t.floor; if (!t.leave && t.kraye && g.mode === 'arena') flee(t); return; }
      if (t.hp <= 0) killShip(t, from);
    }
    function chatter(id, chanceOf) { if (chance(chanceOf)) say(id); }
    function flee(s) { if (!s.alive || s.leave) return; s.leave = true; s.fled = true; s.tgt = null; }
    function addScore(n, x, y, z) {
      if (g.mode === 'arena') { n *= g.mult; g.score += n; g.pts += n; } else g.pts += n;
    }
    function killShip(t, from) {
      t.alive = false; t.gone = true;
      boom(t.x, t.y, t.z, t.isP ? 2.4 : t.K.hu > 80 ? 1.8 : 1.2, t.team ? GC.fire : GC.lantern);
      if (t.isP) { g.deadT = 0.001; hush(); fx.flash('#ffffff', 0.5); rumble(1, 1, 600); sfx.bigBoom(); if (from && from.kraye) say('fs-r-win', 1); else if (g.mode !== 'arena') say('fs-d-dead', 1); return; }
      if (t.team === 1) {
        if (from && from.isP) { g.kills++; addScore(t.K.score); const m = t.tgt; if (m && m.wing && m.slot === 1 && m.alive && m.asked) { m.asked = false; say('fs-w-thanks'); } else chatter('fs-w-nice', 0.22); if (!AG.demo) fx.hitstop(0.03); }
        else if (from && from.wing && from.slot === 1) chatter(chance(0.5) ? 'fs-w-kill1' : 'fs-w-kill2', 0.5);
        if (g.mode === 'arena') { if (chance(0.3)) pickup(pick(['repair', 'shield', 'missile', 'missile', 'flux', 'mult']), t.x, t.y, t.z, true); }
        else if (chance(t.K.hu > 80 ? 0.5 : 0.1) && p.hp < p.hpMax * 0.8) pickup('repair', t.x, t.y, t.z, true);
      } else if (t.wing) {
        g.wingLost++;
        if (t.slot === 1) { comms.q.length = 0; const l = LINE['fs-w-eject']; if (!AG.demo) { comms.q.unshift('fs-w-eject'); comms.cool[l[0]] = g.t + 30; } }
        else say('fs-w-down', 1);
        if (from && from.kraye) say('fs-r-wingkill');
        note(t.name + ' IS DOWN', C.warn);
      }
    }
    function hurtPart(q, dmg, from, x, y, z) {
      const c = q.cap;
      if (c.team === 0) return hurtCap(c, dmg, from, x, y, z);
      if (q.prot && c.shielded) { c.shF = 0.4; if (x !== undefined) puff(x, y, z, 0, 0, 0, 7, GC.tithe, 0.25, 10, 0); if (from && from.isP && !c.said) { c.said = true; note('SHIELDED: BREAK THE EMITTERS FIRST', C.warn); } return; }
      q.hp -= dmg; q.hitT = 0.16;
      if (x !== undefined) sparks(x, y, z, 3, 60, GC.hot, 0.6);
      if (from && from.isP) g.hits++;
      if (q.hp <= 0) {
        q.alive = false; q.burnT = rand(0.2, 1);
        boom(q.x, q.y, q.z, q.type === 'silo' || q.type === 'core' ? 4.5 : q.type === 'turret' ? 1.6 : 3, GC.fire);
        if (from && from.isP) { addScore(q.T.score); g.kills += q.type === 'turret' ? 1 : 0; }
        if (!AG.demo) note(q.name + ' DESTROYED', C.amber);
        c.hp -= c.hpMax * (q.type === 'turret' ? 0.02 : 0.08);
        if (q.type === 'silo') for (const o of c.parts) if (o.alive && o.type === 'silo' && dist(o, q) < 130) { o.hp -= 70; o.hitT = 0.3; }
        if ((q.type === 'bridge' || c.hp <= 0) && c.cls !== 'depot' && c.cls !== 'fortress') sinkCap(c);
        if (c.cls === 'platform') sinkCap(c);
        poseCap(c);
        if (p.tgt === q) p.tgt = null;
      }
    }
    function hurtCap(c, dmg, from, x, y, z) {
      if (c.dying > 0 || c.K.hp > 1e8) { if (x !== undefined && c.team === 1) sparks(x, y, z, 2, 40, GC.hot, 0.5); return; }
      if (c.team === 1 && c.shielded) { c.shF = 0.4; if (x !== undefined) puff(x, y, z, 0, 0, 0, 7, GC.tithe, 0.25, 10, 0); return; }
      c.hp -= c.team === 1 ? dmg * 0.3 : dmg; c.hitT = 0.2;
      if (x !== undefined) sparks(x, y, z, 3, 60, GC.hot, 0.6);
      if (c.team === 0) {
        if (c.hitLine && c.hp < c.hpMax * 0.72 && !c.said) { c.said = true; say(c.hitLine); }
        if (c.floor && c.hp < c.floor) c.hp = c.floor;
      }
      if (c.hp <= 0) { c.hp = 0; sinkCap(c); if (c.team === 0 && c.asset) { say('fs-c-asset-lost', 1); note(c.name + ' LOST', C.foe); } }
    }
    function sinkCap(c) { if (c.dying > 0) return; c.dying = c.r > 200 ? 4.2 : c.r > 60 ? 2 : 0.4; c.spd = 0; if (c.team === 1 && c.r > 200) addScore(3000); }
    function raze(c, hpLeft) { c.razeT = 1e9; if (hpLeft === undefined) sinkCap(c); }
    function popMine(m, from) {
      m.alive = false; boom(m.x, m.y, m.z, 2.2, GC.tithe);
      if (from && from.isP) addScore(60);
      if (dist(m, p) < 60 && p.alive) hurt(p, 40 * (1 - dist(m, p) / 80), 1, 1, null);
    }
    function popMissile(m, from) { m.alive = false; boom(m.x, m.y, m.z, 0.9, GC.fire); if (from && from.isP && m.torp) { addScore(120); g.kills++; } }

    /* ---------- weapons ---------- */
    function bolt(x, y, z, dx, dy, dz, spd, team, dmg, shM, huM, gc, own, life) {
      if (F.bolts.length > 420) return;
      const b = boltPool.pop() || {};
      b.x = x; b.y = y; b.z = z; b.vx = dx * spd; b.vy = dy * spd; b.vz = dz * spd; b.team = team; b.dmg = dmg; b.sh = shM; b.hu = huM; b.gc = gc; b.own = own; b.life = life || 1.6; b.w = dmg > 12 ? 1.5 : 1;
      F.bolts.push(b);
    }
    function missile(S, own, tgt, x, y, z, dx, dy, dz, o) {
      const m = { tk: 'torp', S, own, tgt, team: own.team, x, y, z, dx, dy, dz, vx: dx * S.spd, vy: dy * S.spd, vz: dz * S.spd, spd: S.spd * 0.6, life: S.life, hp: (o && o.hp) || 6, hpMax: 6, sh: 0, shMax: 0, r: (o && o.r) || 3, alive: true,
        torp: !!(o && o.torp), name: (o && o.name) || S.name, trail: 0, big: false, gc: S.gc };
      F.msl.push(m);
      return m;
    }
    const TORP = { name: 'TORPEDO', dmg: 150, big: 1, spd: 96, turn: 0.7, life: 16, gc: GC.tithe }, FOEMSL = { name: 'MISSILE', dmg: 30, big: 1, spd: 215, turn: 1.45, life: 6, gc: GC.foe }, SIEGE = { name: 'SIEGE TORPEDO', dmg: 260, big: 1, spd: 80, turn: 0.5, life: 30, gc: GC.tithe };
    /* one shot from an AI ship's guns toward LP, with its aim error */
    function gunShot(s) {
      const K = s.K, gq = s.mdl.guns[s.gi++ % s.mdl.guns.length];
      basis(s.a, s.p, s.roll); local(s, gq, T3);
      let dx = LP[0] - T3[0], dy = LP[1] - T3[1], dz = LP[2] - T3[2];
      const l = Math.hypot(dx, dy, dz) || 1, e = K.gun[5] * (s.tgt && s.tgt.isP ? (p.boosting ? 2.2 : 1) * (p.rollT > 0 ? 3 : 1) : 1);
      dx = dx / l + rand(-e, e); dy = dy / l + rand(-e, e); dz = dz / l + rand(-e, e);
      const k = 1 / Math.hypot(dx, dy, dz);
      bolt(T3[0], T3[1], T3[2], dx * k, dy * k, dz * k, K.gun[4], s.team, K.gun[0] * (s.dmgK || 1), 1, 1, K.gc, s, 1.5);
      puff(T3[0], T3[1], T3[2], s.vx, s.vy, s.vz, 2.2, K.gc, 0.07, 0, 0);
    }

    /* ---------- the player's ship ---------- */
    const TL = [];
    function hostile(e) { return e.alive && e.team === 1 && !e.leave && !(e.tk === 'part' && (e.cap.dying > 0 || !e.cap.alive)); }
    function hostiles() {
      TL.length = 0;
      for (const s of F.ships) if (hostile(s) && dist(s, p) < g.sense) TL.push(s);
      for (const q of F.parts) if (hostile(q) && dist(q, p) < g.sense) TL.push(q);
      for (const m of F.msl) if (m.alive && m.torp && m.team === 1 && dist(m, p) < g.sense) TL.push(m);
      return TL;
    }
    function cycleTarget() {
      const L = hostiles();
      if (!L.length) { p.tgt = null; return; }
      for (const e of L) e._d = dist(e, p);
      L.sort((a, b) => a._d - b._d);
      const i = (!p.tgt || g.t - p.lastY > 2.5) ? 0 : (L.indexOf(p.tgt) + 1) % L.length;
      p.tgt = L[i]; p.lastY = g.t; p.lock = 0;
      sfx.tick(1500);
    }
    function autoTarget() {
      const f = focus();
      if (f && f.tk && hostile(f) && dist(f, p) < g.sense) return f;
      let best = null, bs = 1e9;
      for (const e of hostiles()) { const a = offNose(p, e.x, e.y, e.z), d = dist(e, p), sc = d * (a < 0.5 ? 0.3 + a : 1.5) * (e.tk === 'part' ? 1.6 : 1); if (sc < bs) { bs = sc; best = e; } }
      return best;
    }
    function resetPlayer(Cf) {
      const mdl = fighter(Cf.id);
      Object.assign(p, {
        alive: true, gone: false, C: Cf, K: { r: 7, name: 'LANTERN LEAD', gun: [0, 0, 0, 0, 600, 0], spd: Cf.spd, turn: Cf.turn, hu: Cf.hu }, mdl, mesh: mdl.mesh, tint: Cf.tint, name: 'LEAD', kind: 'player',
        x: 0, y: 0, z: 0, a: 0, p: 0, roll: 0, spd: Cf.spd * 0.6, vx: 0, vy: 0, vz: 0, fx: 1, fy: 0, fz: 0, yr: 0, pr: 0, hp: Cf.hu, hpMax: Cf.hu, sh: Cf.sh, shMax: Cf.sh, shT: 0, r: 7, shF: 0, hitT: 0, stun: 0, leave: false,
        boost: 1, boostLock: false, boosting: false, rollT: 0, rollCD: 0, rollDir: 1, lat: 0, wi: 0, si: 0, ammo: Cf.sec.map(s => s[1]), gunT: 0, gi: 0, charge: 0, lock: 0, locked: false, beepT: 0, tgt: null, lastY: -9, aim: null, ax: 0, ay: 0, az: 0,
        order: null, mslWarn: 0, dmgA: 0, dmgT: 0, docked: false, dockT: 0, out: 0, big: false, eng: GC.lantern, thr: 0.62, hurtT: 0, bumpT: 0, autoT: 0, wing: false, jinkT: 0, floor: 0, kraye: false, said: {}
      });
    }
    function updPlayer(dt, ctl) {
      const Cf = p.C;
      let mx = clamp(ctl.mx + ctl.rx * 0.4, -1, 1), my = clamp(ctl.my + ctl.ry * 0.4, -1, 1);
      if (save.invert) my = -my;
      const od = Math.hypot(p.x, p.y, p.z);
      if (od > g.bounds) {
        // past the edge of the fight: the ship brings itself round
        if (p.out <= 0) note(g.mode === 'arena' ? 'LEAVING THE RING: TURNING BACK' : 'LEAVING THE COMBAT ZONE: TURNING BACK', C.warn);
        p.out += dt;
        const ya = Math.atan2(-p.z, -p.x); let da = ya - p.a; da = Math.atan2(Math.sin(da), Math.cos(da));
        mx = clamp(da * 2, -1, 1); my = clamp((p.p + clamp(p.y / 400, -0.6, 0.6)) * 2, -1, 1);
      } else p.out = 0;
      if (g.endT > 0) { mx = 0; my = clamp(p.p * 2, -1, 1); }
      if (p.stun > 0) { p.stun -= dt; mx *= 0.2; my *= 0.2; }
      const boosting = ctl.pad.b && !p.boostLock && p.boost > 0 && p.stun <= 0;
      if (boosting) { p.boost -= dt / 3.4; if (p.boost <= 0) { p.boost = 0; p.boostLock = true; } } else { p.boost = Math.min(1, p.boost + dt / 6.5); if (p.boost > 0.3) p.boostLock = false; }
      if (boosting && !p.boosting) { sfx.dash(); rumble(0.2, 0.5, 160); }
      p.boosting = boosting;
      p.thr = clamp(0.62 + 0.38 * ctl.rt - 0.44 * ctl.lt, 0.18, 1);
      p.spd = damp(p.spd, Cf.spd * (boosting ? 1.75 : p.thr), boosting ? 2.6 : 1.5, dt);
      const sf = clamp(p.spd / Cf.spd, 0.2, 1.75), tf = boosting ? 0.5 : lerp(1.32, 0.86, clamp((sf - 0.3) / 0.7, 0, 1));
      p.yr = damp(p.yr, mx * Cf.turn * tf, 8, dt); p.pr = damp(p.pr, -my * Cf.turn * 0.85 * tf, 8, dt);
      p.a += p.yr * dt; p.p = clamp(p.p + p.pr * dt, -1.2, 1.2);
      if (p.a > PI) p.a -= TAU; else if (p.a < -PI) p.a += TAU;
      // the roll: a sidestep that throws off missiles and most gunfire
      p.rollCD -= dt;
      if (ctl.hit.lb && p.rollCD <= 0 && g.endT <= 0) {
        p.rollT = 0.62; p.rollCD = 1.5; p.rollDir = Math.abs(mx) > 0.2 ? Math.sign(mx) : -p.rollDir; p.lat = p.rollDir * 100; sfx.dash(); rumble(0.3, 0.3, 200);
        for (const m of F.msl) if (m.tgt === p && chance(0.85)) m.tgt = null;
      }
      const bank = (p.yr / Cf.turn) * 0.95;
      if (p.rollT > 0) { p.rollT -= dt; p.roll = bank + p.rollDir * (1 - Math.max(0, p.rollT) / 0.62) * TAU; if (p.rollT <= 0) p.roll = bank; }
      else p.roll = damp(p.roll, bank, 7, dt);
      p.lat *= Math.exp(-3.2 * dt);
      const cp = Math.cos(p.p);
      p.fx = cp * Math.cos(p.a); p.fy = Math.sin(p.p); p.fz = cp * Math.sin(p.a);
      p.vx = p.fx * p.spd - Math.sin(p.a) * p.lat; p.vy = p.fy * p.spd; p.vz = p.fz * p.spd + Math.cos(p.a) * p.lat;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;

      // targets: Y cycles nearest first, D-pad up takes the objective, otherwise the ship picks for you
      if (ctl.hit.y) cycleTarget();
      if (ctl.hit.du) { const f = focus(); if (f && f.tk && hostile(f)) { p.tgt = f; p.lock = 0; sfx.tick(1500); } }
      if (p.tgt && (!hostile(p.tgt) || (p.tgt.tk === 'torp' && !p.tgt.alive) || dist(p, p.tgt) > g.sense * 1.2)) p.tgt = null;
      if (!p.tgt) { p.autoT -= dt; if (p.autoT <= 0) { p.autoT = 0.4; p.tgt = autoTarget(); } }
      if (ctl.hit.dd && g.wingStart) { p.order = p.order ? null : 'attack'; say(p.order ? 'fs-w-attack' : 'fs-w-cover', 1); note(p.order ? 'WING: ATTACK MY TARGET' : 'WING: COVER ME', C.friend); }
      if (ctl.hit.r3) { save.nose = !save.nose; commit(); }
      if (ctl.hit.rb) { if (Cf.prim.length > 1) { p.wi = (p.wi + 1) % Cf.prim.length; p.charge = 0; note(PRIM[Cf.prim[p.wi]].name, C.amber); } sfx.tick(900); }
      if (ctl.hit.dr && Cf.sec.length > 1) { p.si = (p.si + 1) % Cf.sec.length; p.lock = 0; note(SEC[Cf.sec[p.si][0]].name, C.amber); sfx.tick(900); }

      // aim assist: the guns converge on a lead point that sits inside a generous cone off the nose
      const Wp = PRIM[Cf.prim[p.wi]], bs = Wp.spd || 2400;
      let best = 1, aim = null;
      const tryAim = (e, k) => {
        const d = lead(p, e, bs);
        if (d > 1050) return;
        const cone = (0.07 + Math.min(0.11, e.r / d * 1.3)) * k, a = offNose(p, LP[0], LP[1], LP[2]);
        if (a < cone && a / cone < best) { best = a / cone; aim = e; p.ax = LP[0]; p.ay = LP[1]; p.az = LP[2]; }
      };
      if (p.tgt) tryAim(p.tgt, 1.6);
      if (!aim) {
        for (const s of F.ships) if (hostile(s)) tryAim(s, 1);
        for (const m of F.msl) if (m.alive && m.torp && m.team === 1) tryAim(m, 1.4);
        for (const m of F.mines) if (m.alive) tryAim(m, 1.4);
        if (!aim) for (const q of F.parts) if (hostile(q)) tryAim(q, 1);
      }
      p.aim = aim;
      p.gunT -= dt;
      const fire = ctl.pad.a && g.endT <= 0 && p.stun <= 0;
      basis(p.a, p.p, p.roll);
      if (Wp.charge) {
        if (fire) { const c0 = p.charge; p.charge = Math.min(1, p.charge + dt / Wp.charge); if (Math.floor(c0 * 8) !== Math.floor(p.charge * 8)) AG.audio.tone({ type: 'sawtooth', f: 180 + p.charge * 520, dur: 0.09, vol: 0.05 }); }
        else { if (p.charge > 0.3) fireLance(Wp, p.charge); p.charge = 0; }
      } else if (fire && p.gunT <= 0) {
        p.gunT = Wp.rate;
        const guns = p.mdl.guns, lvl = Wp === PRIM.flux ? g.flux + (Cf.quad ? 1 : 0) : 1, n = Math.min(guns.length, lvl >= 2 ? 2 : 1);
        for (let k = 0; k < n; k++) {
          local(p, guns[p.gi++ % guns.length], T3);
          let dx = p.fx, dy = p.fy, dz = p.fz;
          if (aim) { dx = p.ax - T3[0]; dy = p.ay - T3[1]; dz = p.az - T3[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; }
          bolt(T3[0], T3[1], T3[2], dx, dy, dz, Wp.spd, 0, Wp.dmg * (lvl >= 3 ? 1.3 : 1), Wp.sh, Wp.hu, Wp.gc, p, Wp.life);
          puff(T3[0], T3[1], T3[2], p.vx, p.vy, p.vz, 2.6, Wp.gc, 0.06, 0, 0);
        }
        g.shots += n;
        if (Wp === PRIM.flux) AG.audio.tone({ type: 'sawtooth', f: 1250 + (p.gi % 2) * 160, f2: 330, dur: 0.08, vol: 0.07, pan: p.gi % 2 ? 0.25 : -0.25 });
        else { AG.audio.tone({ type: 'square', f: 300, f2: 70, dur: 0.11, vol: 0.12 }); AG.audio.noise({ f: 1400, f2: 300, dur: 0.07, vol: 0.09 }); rumble(0.15, 0.25, 60); }
      }
      // missiles: hold the target near the nose until the tone goes steady, then X
      const sid = Cf.sec[p.si][0], S = SEC[sid];
      const can = p.tgt && p.ammo[p.si] > 0 && dist(p, p.tgt) < 1350 && offNose(p, p.tgt.x, p.tgt.y, p.tgt.z) < 0.32;
      const was = p.locked;
      p.lock = can ? Math.min(1, p.lock + dt / S.lock) : Math.max(0, p.lock - dt * 2.5);
      p.locked = p.lock >= 1;
      if (p.locked && !was) { AG.audio.tone({ type: 'square', f: 1480, dur: 0.22, vol: 0.09 }); rumble(0, 0.4, 90); }
      p.beepT -= dt;
      if (can && p.beepT <= 0) { p.beepT = p.locked ? 0.42 : 0.3 - p.lock * 0.2; AG.audio.tone({ type: 'square', f: p.locked ? 1480 : 880 + p.lock * 300, dur: p.locked ? 0.05 : 0.035, vol: p.locked ? 0.04 : 0.06 }); }
      if (ctl.hit.x && g.endT <= 0) {
        if (p.ammo[p.si] > 0) {
          p.ammo[p.si]--;
          T3[0] = 2; T3[1] = -1.6; T3[2] = (p.ammo[p.si] % 2 ? 1 : -1) * 2.4; local(p, T3, T3);
          missile(S, p, p.locked ? p.tgt : null, T3[0], T3[1], T3[2], p.fx, p.fy, p.fz, { stasis: sid === 'stasis' });
          AG.audio.noise({ type: 'bandpass', f: 500, f2: 2600, q: 0.9, dur: 0.35, vol: 0.2 }); rumble(0.35, 0.3, 140);
          p.lock = p.locked ? 0.6 : 0; g.shots++;
        } else { sfx.tick(300); note('NO ' + S.name + 'S LEFT', C.warn); }
      }
      // running into things
      p.bumpT -= dt; p.docked = false;
      for (const c of F.caps) {
        if (!c.alive) continue;
        const dq = dist(p, c);
        if (c.team === 0 && c.H.dock && c.dying <= 0) {
          capPoint(c, c.H.dock[0], c.H.dock[1], c.H.dock[2], T3);
          if (Math.hypot(p.x - T3[0], p.y - T3[1], p.z - T3[2]) < 150) {
            p.docked = true; p.dockT += dt;
            p.hp = Math.min(p.hpMax, p.hp + p.hpMax * 0.12 * dt);
            if (p.dockT > 2.5) { p.dockT = 0; let add = false; for (let i = 0; i < p.ammo.length; i++) if (p.ammo[i] < Cf.sec[i][1]) { p.ammo[i]++; add = true; } if (add) sfx.pickup(); }
          }
        }
        if (dq > c.r + 40 || !c.H.boxes.length) continue;
        const b = inCap(c, p.x, p.y, p.z, 5);
        if (b) {
          const ex = b[3] + 5 - Math.abs(T3[0] - b[0]), ey = b[4] + 5 - Math.abs(T3[1] - b[1]), ez = b[5] + 5 - Math.abs(T3[2] - b[2]), ca = Math.cos(c.a), sa = Math.sin(c.a);
          if (ey <= ex && ey <= ez) { const s = Math.sign(T3[1] - b[1]) || 1; p.y += s * (ey + 2); glance(0, s, 0); }
          else if (ex <= ez) { const s = Math.sign(T3[0] - b[0]) || 1; p.x += ca * s * (ex + 2); p.z += sa * s * (ex + 2); glance(ca * s, 0, sa * s); }
          else { const s = Math.sign(T3[2] - b[2]) || 1; p.x -= sa * s * (ez + 2); p.z += ca * s * (ez + 2); glance(-sa * s, 0, ca * s); }
        }
      }
      for (const r of F.rocks) {
        const dx = p.x - r.x; if (dx > r.r + 6 || dx < -r.r - 6) continue;
        const d = Math.hypot(dx, p.y - r.y, p.z - r.z);
        if (d < r.r + 5) { const k = (r.r + 7) / (d || 1), q = 1 / (d || 1); p.x = r.x + dx * k; p.y = r.y + (p.y - r.y) * k; p.z = r.z + (p.z - r.z) * k; glance(dx * q, (p.y - r.y) * q, (p.z - r.z) * q); }
      }
      if (p.hp < p.hpMax * 0.35 && !p.said.dock && g.mode === 'mission') { for (const c of F.caps) if (c.alive && c.team === 0 && c.H.dock) { p.said.dock = true; say('fs-c-dock'); break; } }
      p.mslWarn = 0;
      for (const m of F.msl) if (m.alive && m.tgt === p && m.team === 1) p.mslWarn = Math.max(p.mslWarn, 1 - dist(m, p) / 900);
      if (p.mslWarn > 0) { g.warnT -= dt; if (g.warnT <= 0) { g.warnT = 0.32 - p.mslWarn * 0.2; AG.audio.tone({ type: 'square', f: 620, dur: 0.05, vol: 0.08 }); } if (!p.said.msl) { p.said.msl = true; say('fs-w-missile', 1); } }
    }
    /* a hull or a rock: the ship glances off along the surface rather than sticking to it */
    function glance(nx, ny, nz) {
      const dot = p.fx * nx + p.fy * ny + p.fz * nz;
      if (dot < 0) {
        const fx = p.fx - 1.7 * dot * nx, fy = p.fy - 1.7 * dot * ny, fz = p.fz - 1.7 * dot * nz, l = Math.hypot(fx, fy, fz) || 1;
        p.a = Math.atan2(fz, fx); p.p = clamp(Math.asin(clamp(fy / l, -1, 1)), -1.2, 1.2); p.yr = 0; p.pr = 0;
        const cp = Math.cos(p.p); p.fx = cp * Math.cos(p.a); p.fy = Math.sin(p.p); p.fz = cp * Math.sin(p.a);
      }
      bump((8 + p.spd * 0.12) * clamp(0.3 - dot, 0.3, 1));
    }
    function bump(dmg) {
      if (p.bumpT > 0) return;
      p.spd *= 0.7;
      p.bumpT = 0.6; hurt(p, dmg, 1, 1, null); sfx.bump(); fx.shake(0.4); g.shake = 1; rumble(0.9, 0.6, 220);
      sparks(p.x, p.y, p.z, 8, 60, GC.hot, 0.6);
    }
    function fireLance(Wp, ch) {
      local(p, p.mdl.lance || p.mdl.guns[0], T3);
      const ox = T3[0], oy = T3[1], oz = T3[2];
      let dx = p.fx, dy = p.fy, dz = p.fz;
      if (p.aim) { dx = p.ax - ox; dy = p.ay - oy; dz = p.az - oz; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; }
      // the beam stops at the first hull it meets and burns everything smaller on the way
      let end = Wp.range;
      for (const c of F.caps) if (c.alive && c.team === 1 && c.H.boxes.length && dist(c, p) < Wp.range + c.r) {
        for (let t = 20; t < end; t += 14) if (inCap(c, ox + dx * t, oy + dy * t, oz + dz * t, 0)) { end = t; break; }
      }
      const dmg = Wp.dmg * (0.35 + 0.65 * ch);
      let hitAny = false;
      const ray = (e) => {
        const ex = e.x - ox, ey = e.y - oy, ez = e.z - oz, t = ex * dx + ey * dy + ez * dz;
        if (t < 0 || t > end + e.r) return;
        if (Math.hypot(ex - dx * t, ey - dy * t, ez - dz * t) < e.r + 3) { hurt(e, dmg, Wp.sh, Wp.hu, p, ox + dx * t, oy + dy * t, oz + dz * t); boomSmall(ox + dx * t, oy + dy * t, oz + dz * t); hitAny = true; }
      };
      for (const s of F.ships) if (hostile(s)) ray(s);
      for (const q of F.parts) if (hostile(q)) ray(q);
      for (const m of F.mines) if (m.alive) ray(m);
      for (const m of F.msl) if (m.alive && m.team === 1) ray(m);
      if (!hitAny && end < Wp.range) { for (const c of F.caps) if (c.alive && c.team === 1 && inCap(c, ox + dx * end, oy + dy * end, oz + dz * end, 2)) hurtCap(c, dmg, p, ox + dx * end, oy + dy * end, oz + dz * end); boomSmall(ox + dx * end, oy + dy * end, oz + dz * end); }
      F.lances.push({ x0: ox, y0: oy, z0: oz, x1: ox + dx * end, y1: oy + dy * end, z1: oz + dz * end, t: 0, k: ch });
      g.shots++;
      AG.audio.tone({ type: 'sawtooth', f: 900, f2: 90, dur: 0.4, vol: 0.16 }); AG.audio.noise({ type: 'highpass', f: 2500, dur: 0.25, vol: 0.12 });
      fx.shake(0.25); rumble(0.5, 0.8, 200);
    }
    function boomSmall(x, y, z) { puff(x, y, z, 0, 0, 0, 9, GC.lance, 0.25, 20, 0); sparks(x, y, z, 5, 70, GC.lance, 0.6); }

    /* ---------- fighters that fly themselves: the Tithe and your wing ---------- */
    function pickTarget(s) {
      let best = null, bs = 1e9;
      if (s.team === 1) {
        if (s.pref === 'asset') { for (const c of F.caps) if (c.alive && c.team === 0 && c.asset && c.dying <= 0) { const d = dist(s, c); if (d < bs) { bs = d; best = c; } } if (best) return best; }
        for (const o of F.ships) if (o.alive && o.team === 0) { let d = dist(s, o); if (o.isP) d *= s.ace ? 0.15 : s.pref === 'player' ? 0.5 : 1.2; if (d < bs) { bs = d; best = o; } }
        return best && bs < g.sense * 2.5 ? best : null;
      }
      if (p.order && p.tgt && hostile(p.tgt) && p.tgt.tk !== 'torp') return p.tgt;
      for (const o of F.ships) if (hostile(o)) { let d = dist(s, o); if (o.tgt === p) d *= 0.55; if (o.K.torp) d *= 0.6; if (o.ace) d *= 1.6; if (d < bs) { bs = d; best = o; } }
      if (best && bs < 2600) return best;
      for (const m of F.msl) if (m.alive && m.torp && m.team === 1) { const d = dist(s, m); if (d < bs) { bs = d; best = m; } }
      if (best) return best;
      bs = 1500;
      for (const q of F.parts) if (hostile(q) && !(q.prot && q.cap.shielded)) { const d = dist(s, q) * (q.type === 'turret' ? 0.8 : 1); if (d < bs) { bs = d; best = q; } }
      return best;
    }
    function avoid(s) {
      for (const c of F.caps) {
        if (!c.alive || !c.H.boxes.length) continue;
        const d = dist(s, c);
        if (d > c.r + 130) continue;
        const k = s.spd * 1.15;
        if (inCap(c, s.x + s.fx * k, s.y + s.fy * k, s.z + s.fz * k, 34) || inCap(c, s.x + s.fx * k * 0.5, s.y + s.fy * k * 0.5, s.z + s.fz * k * 0.5, 26)) {
          // peel away from the hull's long axis, up or sideways, whichever is shorter
          toCap(c, s.x, s.y, s.z, T3);
          let ly = T3[1], lz = T3[2]; const l = Math.hypot(ly, lz);
          if (l < 4) { ly = 1; lz = 0; } else { ly /= l; lz /= l; }
          const ca = Math.cos(c.a), sa = Math.sin(c.a);
          s.avx = -lz * sa + s.fx * 0.35; s.avy = ly; s.avz = lz * ca + s.fz * 0.35; s.avT = 0.9;
          return;
        }
      }
      for (const r of F.rocks) {
        const dx = r.x - s.x; if (dx > r.r + 110 || dx < -r.r - 110) continue;
        const dy = r.y - s.y, dz = r.z - s.z, d = Math.hypot(dx, dy, dz);
        if (d < r.r + 100 && dx * s.fx + dy * s.fy + dz * s.fz > d * 0.5) { s.avx = -dx / d + s.fx * 0.4; s.avy = -dy / d + 0.3; s.avz = -dz / d + s.fz * 0.4; s.avT = 0.6; return; }
      }
    }
    function breakOff(s, t) {
      s.mode = 'break'; s.modeT = t.big ? rand(2.6, 3.6) : rand(0.9, 1.7);
      const ax = s.x - t.x, ay = s.y - t.y, az = s.z - t.z, l = Math.hypot(ax, ay, az) || 1, side = chance(0.5) ? 1 : -1;
      s.bx = ax / l * 0.5 + s.fx * 0.6 - s.fz * side * 0.6; s.by = ay / l * 0.5 + rand(-0.5, 0.5) + (t.big ? (ay >= 0 ? 0.6 : -0.6) : 0); s.bz = az / l * 0.5 + s.fz * 0.6 + s.fx * side * 0.6;
    }
    function steer(s, dx, dy, dz, rate, dt) {
      const l = Math.hypot(dx, dy, dz) || 1;
      let da = Math.atan2(dz, dx) - s.a; da = Math.atan2(Math.sin(da), Math.cos(da));
      const step = rate * dt, turn = clamp(da, -step, step);
      s.a += turn; s.p += clamp(clamp(Math.asin(clamp(dy / l, -1, 1)), -1.15, 1.15) - s.p, -step * 0.8, step * 0.8);
      if (s.a > PI) s.a -= TAU; else if (s.a < -PI) s.a += TAU;
      if (s.rollT > 0) { s.rollT -= dt; s.roll += dt * 10; if (s.rollT <= 0) s.roll = 0; } else s.roll = damp(s.roll, clamp(da * 1.8, -1, 1) * 0.95, 4, dt);
    }
    function flyShip(s, dt) {
      const K = s.K;
      if (s.stun > 0) {
        s.stun -= dt; s.spd = damp(s.spd, 6, 1.5, dt); s.roll += dt * 0.7; s.vx = s.fx * s.spd; s.vy = s.fy * s.spd; s.vz = s.fz * s.spd;
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        if (chance(dt * 14)) puff(s.x + rand(-5, 5), s.y + rand(-3, 3), s.z + rand(-5, 5), 0, 0, 0, 2.5, GC.stasis, 0.3, 4, 0);
        return;
      }
      s.thinkT -= dt;
      if (s.thinkT <= 0 || (s.tgt && !s.tgt.alive)) { s.thinkT = rand(0.8, 1.5); if (!s.leave) s.tgt = pickTarget(s); avoid(s); }
      const t = s.tgt;
      let dx = s.fx, dy = s.fy, dz = s.fz, want = K.spd, fire = false;
      if (s.leave) {
        dx = s.x - p.x; dy = 0.3 * Math.hypot(s.x - p.x, s.z - p.z); dz = s.z - p.z; want = K.spd * 1.5;
        if (dist(s, p) > 2400 || !p.alive) { s.alive = false; s.gone = true; jumpFlash(s.x, s.y, s.z, GC.ace); return; }
      } else if (!t) {
        if (s.team === 0 && p.alive) {
          // hold formation on the leader
          const side = s.slot % 2 ? 1 : -1, row = Math.ceil(s.slot / 2), tx = p.x - p.fx * 38 * row - Math.sin(p.a) * side * 46 * row, ty = p.y + 6 * row, tz = p.z - p.fz * 38 * row + Math.cos(p.a) * side * 46 * row;
          const d = Math.hypot(tx - s.x, ty - s.y, tz - s.z);
          dx = tx + p.fx * 160 - s.x; dy = ty + p.fy * 160 - s.y; dz = tz + p.fz * 160 - s.z;
          want = clamp(p.spd * (1 + clamp((d - 20) / 160, -0.25, 0.7)), 20, K.spd * 1.9);
        } else {
          const d = Math.hypot(s.hx - s.x, s.hy - s.y, s.hz - s.z);
          if (d > 420) { dx = s.hx - s.x; dy = s.hy - s.y; dz = s.hz - s.z; } else { dx = -s.fz * 0.5 + s.fx; dy = -s.fy; dz = s.fx * 0.5 + s.fz; }
          want = K.spd * 0.6;
        }
      } else {
        const d = lead(s, t, K.gun[4]);
        if (s.mode === 'run') {
          dx = LP[0] - s.x; dy = LP[1] - s.y; dz = LP[2] - s.z;
          const ang = offNose(s, LP[0], LP[1], LP[2]);
          if (K.torp && t.tk === 'cap') {
            if (d < 640 + t.r * 0.4 && ang < 0.25 && s.torpT <= 0) { launchTorp(s, t); s.torpT = rand(10, 14); breakOff(s, t); }
            else if (d < t.r + 240) breakOff(s, t);
          } else if (d < (t.big ? t.r + 110 : 46)) breakOff(s, t);
          if (d < (t.big ? 780 : 640) && ang < (t.big ? 0.14 : 0.075 + (s.ace ? 0.03 : 0))) fire = true;
          if (!t.big && d < 280 && ang < 0.5) want = clamp((t.spd || 60) * 1.05, K.spd * 0.55, K.spd);
          else if (ang > 1.3) want = K.spd * 0.72;
          if (K.msl && t.isP && g.foeMsl && d > 260 && d < 800 && ang < 0.2 && (s.mslT -= dt) <= 0) {
            s.mslT = rand(11, 18); const m = missile(FOEMSL, s, p, s.x + s.fx * 8, s.y - 2, s.z + s.fz * 8, s.fx, s.fy, s.fz); m.name = 'MISSILE';
          }
          if (t.isP) { if (ang < 0.3 && d < 420 && offNose(p, s.x, s.y, s.z) > 1.8) { s.tailT += dt; if (s.tailT > 3) { s.tailT = -6; say(s.kraye ? 'fs-r-behind' : 'fs-w-tail'); } } else if (s.tailT > 0) s.tailT = 0; }
        } else {
          dx = s.bx; dy = s.by; dz = s.bz; want = K.spd * 1.12;
          if ((s.modeT -= dt) <= 0) s.mode = 'run';
        }
        s.torpT -= dt;
      }
      if (s.team === 1 && p.alive && p.tgt === s && s.jinkT <= 0 && dist(s, p) < 620 && offNose(p, s.x, s.y, s.z) < 0.22) s.jinkT = rand(0.8, 1.6);
      if (s.jinkT > 0 && !s.leave) {
        s.jinkT -= dt;
        const l = Math.hypot(dx, dy, dz) || 1, j = Math.sin(g.ft * 3.1 + s.jink) * (s.ace ? 0.8 : 0.6), j2 = Math.cos(g.ft * 2.3 + s.jink) * 0.35;
        dx = dx / l - s.fz * j; dy = dy / l + j2; dz = dz / l + s.fx * j;
        if (s.ace && s.rollT <= 0 && s.hurtBy === p && chance(dt * 0.5)) { s.rollT = 0.6; s.lat = (chance(0.5) ? 1 : -1) * 90; }
      }
      if (s.avT > 0) { s.avT -= dt; dx = s.avx; dy = s.avy; dz = s.avz; fire = false; }
      const far = Math.hypot(s.x, s.y, s.z);
      if (far > g.bounds + 300 && !s.leave) { dx = -s.x; dy = -s.y; dz = -s.z; }
      steer(s, dx, dy, dz, K.turn * (s.mode === 'break' ? 1.15 : 1), dt);
      s.spd = damp(s.spd, want, 1.2, dt);
      const cp = Math.cos(s.p);
      s.fx = cp * Math.cos(s.a); s.fy = Math.sin(s.p); s.fz = cp * Math.sin(s.a);
      s.lat *= Math.exp(-3 * dt);
      s.vx = s.fx * s.spd - Math.sin(s.a) * s.lat; s.vy = s.fy * s.spd; s.vz = s.fz * s.spd + Math.cos(s.a) * s.lat;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      // never left inside a hull
      for (const c of F.caps) if (c.alive && c.H.boxes.length && Math.abs(s.x - c.x) < c.r && Math.abs(s.z - c.z) < c.r) {
        const b = inCap(c, s.x, s.y, s.z, 3);
        if (b) { const sy = Math.sign(T3[1] - b[1]) || 1; s.y += sy * 60 * dt; s.avx = s.fx; s.avy = sy * 1.5; s.avz = s.fz; s.avT = 0.5; }
      }
      // guns
      if (s.burst > 0) {
        if ((s.gunT -= dt) <= 0) {
          if (t && t.alive) { lead(s, t, K.gun[4]); gunShot(s); }
          s.burst--; s.gunT = K.gun[1];
          if (!s.burst) s.fireT = K.gun[3] * rand(0.8, 1.4) * (s.team === 1 && t && t.isP ? g.rest : 1);
        }
      } else { s.fireT -= dt; if (fire && s.fireT <= 0 && !(t.isP && g.pFire >= g.maxAtk)) { s.burst = K.gun[2]; if (t.isP) g.pFire++; } }
      if (s.burst > 0 && t === p) g.pFireN++;
      // an Auditor rolls out from under a missile
      if (s.ace && s.rollT <= 0 && !s.leave) for (const m of F.msl) if (m.alive && m.tgt === s && dist(m, s) < 170) { s.rollT = 0.6; s.lat = (chance(0.5) ? 1 : -1) * 95; if (chance(0.55)) m.tgt = null; break; }
      if (s.kraye && !s.leave && (s.tauntT -= dt) <= 0) { s.tauntT = rand(16, 26); if (t === p && dist(s, p) < 700) say(chance(0.5) ? 'fs-r-taunt1' : 'fs-r-taunt2'); }
      if (s.wing && s.slot === 1 && s.hurtBy && s.hurtBy.alive && s.hp < s.hpMax * 0.6 && s.sh <= 0 && !s.asked) { s.asked = true; say('fs-w-help'); }
    }
    function launchTorp(s, t) {
      const m = missile(TORP, s, t, s.x + s.fx * 6, s.y - 2.5, s.z + s.fz * 6, s.fx, s.fy, s.fz, { torp: true, hp: 13, r: 6, name: 'TORPEDO' });
      m.hpMax = 13;
      AG.audio.noise({ type: 'bandpass', f: 300, f2: 1200, q: 0.8, dur: 0.4, vol: 0.1, pan: pan(s.x, s.y, s.z) });
      if (!g.saidTorp && dist(s, p) < 1600) { g.saidTorp = true; say('fs-c-torp'); }
    }

    /* ---------- capital ships: movement, turrets, hangars, dying ---------- */
    function updCap(c, dt) {
      if (c.dying > 0) {
        c.dying -= dt;
        if (chance(dt * (c.r > 200 ? 14 : 7))) { const b = pick(c.H.boxes) || [0, 0, 0, 10, 10, 10]; capPoint(c, b[0] + rand(-1, 1) * b[3], b[1] + rand(-1, 1) * b[4], b[2] + rand(-1, 1) * b[5], T3); boom(T3[0], T3[1], T3[2], rand(1.5, 3.5) * (c.r > 200 ? 1.4 : 1), GC.fire); }
        if (c.dying <= 0) {
          c.alive = false; c.engines = c.emitters = 0; c.shielded = false;
          for (const q of c.parts) q.alive = false;
          boom(c.x, c.y, c.z, c.r > 200 ? 9 : c.r > 60 ? 5 : 2.6, GC.fire);
          if (c.r > 200) { fx.flash('#ffe6c0', 0.6); for (let i = 0; i < 5; i++) { const b = pick(c.H.boxes); capPoint(c, b[0], b[1], b[2], T3); boom(T3[0], T3[1], T3[2], 5, GC.fire); } }
        }
        return;
      }
      if (c.razeT > 0 && chance(dt * 3)) { const b = pick(c.H.boxes); if (b) { capPoint(c, b[0] + rand(-1, 1) * b[3], b[1] + rand(-1, 1) * b[4], b[2] + rand(-1, 1) * b[5], T3); boom(T3[0], T3[1], T3[2], rand(1.5, 3), GC.fire); } }
      let want = c.spd * (c.eng0 ? c.engines / c.eng0 : 1);
      if (c.dest) {
        const dx = c.dest[0] - c.x, dy = c.dest[1] - c.y, dz = c.dest[2] - c.z, d = Math.hypot(dx, dz);
        let da = Math.atan2(dz, dx) - c.a; da = Math.atan2(Math.sin(da), Math.cos(da));
        const tr = c.r < 60 ? 1.1 : c.r < 120 ? 0.28 : 0.06;
        c.a += clamp(da, -tr * dt, tr * dt);
        c.y += clamp(dy, -want * 0.35 * dt, want * 0.35 * dt);
        if (Math.abs(da) > 0.9) want *= 0.4;
        if (Math.hypot(dx, dy, dz) < c.arriveR) {
          if (c.jump || c.cls === 'candlewake') { if (!c.arrived) { c.arrived = true; if (c.jump) { c.alive = false; for (const q of c.parts) q.alive = false; jumpFlash(c.x, c.y, c.z, GC.flux); puff(c.x, c.y, c.z, 0, 0, 0, 60, GC.flux, 0.5, 200, 0); AG.audio.tone({ type: 'sine', f: 200, f2: 1400, dur: 0.5, vol: 0.12 }); return; } } }
          want = 0;
        }
      }
      c.cur = damp(c.cur, want, 0.5, dt);
      c.vx = Math.cos(c.a) * c.cur; c.vy = 0; c.vz = Math.sin(c.a) * c.cur;
      c.x += c.vx * dt; c.z += c.vz * dt;
      c.shF = Math.max(0, c.shF - dt); c.hitT = Math.max(0, c.hitT - dt); c.beamA += dt * 0.35;
      poseCap(c);
      if (c.team === 0 && c.hp < c.hpMax * 0.4 && chance(dt * 1.2)) { const b = pick(c.H.boxes); if (b) { capPoint(c, b[0] + rand(-1, 1) * b[3], b[1] + b[4], b[2] + rand(-1, 1) * b[5], T3); puff(T3[0], T3[1], T3[2], rand(-4, 4), rand(4, 12), rand(-4, 4), 9, GC.fire, 1.1, 8, 0.5); } }
      if (c.siege && c.engines + c.emitters > 0 && (c.siegeT -= dt) <= 0) {
        c.siegeT = 9;
        let a = null, bd = 1e9; for (const o of F.caps) if (o.alive && o.team === 0 && o.asset) { const d = dist(o, c); if (d < bd) { bd = d; a = o; } }
        if (a) { const ca = Math.cos(c.a), sa = Math.sin(c.a); const m = missile(SIEGE, c, a, c.x + ca * c.r * 0.8, c.y, c.z + sa * c.r * 0.8, ca, 0, sa, { torp: true, hp: 30, r: 9, name: 'SIEGE TORPEDO' }); m.hpMax = 30; }
      }
      for (const q of c.parts) {
        q.hitT = Math.max(0, q.hitT - dt);
        if (!q.alive) { if ((q.burnT -= dt) <= 0) { q.burnT = rand(0.25, 0.7); puff(q.x, q.y, q.z, c.vx + rand(-3, 3), rand(2, 9) * q.up, c.vz + rand(-3, 3), q.size * 0.9, chance(0.6) ? GC.fire : GC.ember, rand(0.7, 1.3), q.size * 0.5, 0.6); } continue; }
        if (q.type === 'turret') turret(q, c, dt);
        else if (q.type === 'hangar' && c.team === 1 && (q.spawnT -= dt) <= 0) {
          q.spawnT = rand(15, 22);
          let n = 0; for (const s of F.ships) if (s.alive && s.team === 1) n++;
          if (n < g.maxFoes && dist(c, p) < 3200) { const s = spawnShip('bailiff', 1, q.x + Math.cos(c.a) * 30, q.y, q.z + Math.sin(c.a) * 30, c.a, { tag: 'hangar' }); s.spd = 60; puff(q.x, q.y, q.z, 0, 0, 0, 12, GC.tithe, 0.4, 20, 0); }
        }
      }
    }
    function turret(q, c, dt) {
      if ((q.thinkT -= dt) <= 0) {
        q.thinkT = rand(0.6, 1.2); q.tgt = null;
        let bs = 820;
        for (const s of F.ships) if (s.alive && s.team !== c.team && !s.leave) { const d = dist(q, s), up = (s.y - q.y) * q.up; if (up > -d * 0.18 && d * (s.isP ? 0.85 : 1) < bs) { bs = d; q.tgt = s; } }
        if (c.team === 0) for (const m of F.msl) if (m.alive && m.torp && m.team === 1) { const d = dist(q, m) * 0.7; if (d < bs) { bs = d; q.tgt = m; } }
      }
      const t = q.tgt;
      if (!t || !t.alive) { q.aimP = damp(q.aimP, 0, 2, dt); return; }
      const d = lead(q, t, 430), dx = LP[0] - q.x, dy = LP[1] - q.y, dz = LP[2] - q.z;
      let da = Math.atan2(dz, dx) - q.aim; da = Math.atan2(Math.sin(da), Math.cos(da));
      q.aim += clamp(da, -2.4 * dt, 2.4 * dt); q.aimP = damp(q.aimP, Math.atan2(dy, Math.hypot(dx, dz)), 5, dt);
      if (q.burst > 0) {
        if ((q.gunT -= dt) <= 0) {
          const e = 0.012 + (t.spd || 0) * 0.00012 + (t.isP && p.boosting ? 0.03 : 0), l = Math.hypot(dx, dy, dz) || 1;
          let ux = dx / l + rand(-e, e), uy = dy / l + rand(-e, e), uz = dz / l + rand(-e, e); const k = 1 / Math.hypot(ux, uy, uz);
          bolt(q.x + ux * k * q.size * 3, q.y + uy * k * q.size * 3, q.z + uz * k * q.size * 3, ux * k, uy * k, uz * k, 430, c.team, c.team ? 8 : 7, 1, 1, c.team ? GC.tur : GC.ally, q, 1.9);
          q.burst--; q.gunT = 0.17;
          if (!q.burst) q.cool = rand(1.5, 2.6) * (t.isP ? g.rest : 1);
        }
      } else if ((q.cool -= dt) <= 0 && d < 800 && Math.abs(da) < 0.3 && !(t.isP && g.tFire >= 3)) { q.burst = 3; if (t.isP) g.tFire++; }
      if (q.burst > 0 && t === p) g.tFireN++;
    }

    /* ---------- everything in flight: bolts, missiles, mines, pickups, scans, debris ---------- */
    function segHit(b, nx, ny, nz, e, r) {
      // does the step from the bolt to (nx, ny, nz) pass within r of e?
      const ex = e.x - b.x, ey = e.y - b.y, ez = e.z - b.z;
      if (ex > r + 12 || ex < -r - 12 || ey > r + 12 || ey < -r - 12) return false;
      const sx = nx - b.x, sy = ny - b.y, sz = nz - b.z, l2 = sx * sx + sy * sy + sz * sz || 1, t = clamp((ex * sx + ey * sy + ez * sz) / l2, 0, 1);
      const qx = ex - sx * t, qy = ey - sy * t, qz = ez - sz * t;
      return qx * qx + qy * qy + qz * qz < r * r;
    }
    function updBolts(dt) {
      const B = F.bolts;
      for (let i = B.length - 1; i >= 0; i--) {
        const b = B[i], nx = b.x + b.vx * dt, ny = b.y + b.vy * dt, nz = b.z + b.vz * dt;
        let hit = null, dead = (b.life -= dt) <= 0;
        if (!dead) {
          const mine = b.own === p, pad = mine ? 2.5 : 0;
          for (const s of F.ships) if (s.alive && s.team !== b.team && segHit(b, nx, ny, nz, s, s.r + pad)) { hit = s; break; }
          if (!hit) for (const c of F.caps) {
            if (!c.alive || c.team === b.team) continue;
            const cx = c.x - nx, cz = c.z - nz, rr = c.r + 30;
            if (cx > rr || cx < -rr || cz > rr || cz < -rr) continue;
            for (const q of c.parts) if (q.alive && segHit(b, nx, ny, nz, q, q.r + pad)) { hit = q; break; }
            if (!hit && c.H.boxes.length && inCap(c, nx, ny, nz, 0)) hit = c;
            if (hit) break;
          }
          if (!hit && b.team === 0) {
            for (const m of F.msl) if (m.alive && m.team === 1 && segHit(b, nx, ny, nz, m, m.r + 3 + pad)) { hit = m; break; }
            if (!hit) for (const m of F.mines) if (m.alive && segHit(b, nx, ny, nz, m, m.r + 2 + pad)) { hit = m; break; }
          }
          if (!hit) for (const r of F.rocks) { const dx = r.x - nx; if (dx > r.r || dx < -r.r) continue; if (Math.hypot(dx, r.y - ny, r.z - nz) < r.r) { dead = true; sparks(nx, ny, nz, 2, 40, GC.hot, 0.5); break; } }
        }
        if (hit) { hurt(hit, b.dmg, b.sh, b.hu, b.own, nx, ny, nz); puff(nx, ny, nz, 0, 0, 0, 5, b.gc, 0.14, 8, 0); dead = true; }
        if (dead) { B[i] = B[B.length - 1]; B.pop(); boltPool.push(b); } else { b.x = nx; b.y = ny; b.z = nz; }
      }
    }
    function updMissiles(dt) {
      const Ms = F.msl;
      for (let i = Ms.length - 1; i >= 0; i--) {
        const m = Ms[i], S = m.S;
        if (m.alive) {
          m.life -= dt; m.spd = damp(m.spd, S.spd, 2.5, dt);
          let t = m.tgt;
          if (t && !t.alive) t = m.tgt = null;
          // a dumb-fired seeker takes anything that strays in front of it
          if (!t && m.team === 0 && !m.torp) { for (const s of F.ships) if (hostile(s)) { const dx = s.x - m.x, dy = s.y - m.y, dz = s.z - m.z, d = Math.hypot(dx, dy, dz); if (d < 500 && (dx * m.dx + dy * m.dy + dz * m.dz) / d > 0.94) { t = m.tgt = s; break; } } }
          if (t) {
            const tt = Math.min(1.2, dist(m, t) / m.spd) * 0.6;
            let dx = t.x + (t.vx || 0) * tt - m.x, dy = t.y + (t.vy || 0) * tt - m.y, dz = t.z + (t.vz || 0) * tt - m.z; const l = Math.hypot(dx, dy, dz) || 1;
            dx /= l; dy /= l; dz /= l;
            const dot = clamp(dx * m.dx + dy * m.dy + dz * m.dz, -1, 1), ang = Math.acos(dot), k = ang < 0.001 ? 1 : Math.min(1, S.turn * dt / ang);
            m.dx += (dx - m.dx) * k; m.dy += (dy - m.dy) * k; m.dz += (dz - m.dz) * k;
            const n = Math.hypot(m.dx, m.dy, m.dz) || 1; m.dx /= n; m.dy /= n; m.dz /= n;
            if (ang > 1.7 && !m.torp) m.tgt = null;
          }
          m.vx = m.dx * m.spd; m.vy = m.dy * m.spd; m.vz = m.dz * m.spd;
          m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
          if ((m.trail -= dt) <= 0) { m.trail = 0.035; puff(m.x - m.dx * 2, m.y - m.dy * 2, m.z - m.dz * 2, rand(-2, 2), rand(-2, 2), rand(-2, 2), m.torp ? 2.6 : 1.7, m.gc, m.torp ? 0.9 : 0.5, 1.5, 0.5); }
          let hit = null;
          if (t && t.alive) {
            if (t.tk === 'cap') { if (inCap(t, m.x, m.y, m.z, 4)) hit = t; }
            else if (dist(m, t) < t.r + 5) hit = t;
          }
          if (!hit) for (const s of F.ships) if (s.alive && s.team !== m.team && !s.leave && dist(m, s) < s.r + 4) { hit = s; break; }
          if (!hit) for (const c of F.caps) if (c.alive && c.team !== m.team && c.H.boxes.length && dist(m, c) < c.r + 20) {
            for (const q of c.parts) if (q.alive && dist(m, q) < q.r + 3) { hit = q; break; }
            if (!hit && inCap(c, m.x, m.y, m.z, 2)) hit = c;
            if (hit) break;
          }
          if (hit) {
            m.alive = false;
            hurt(hit, S.dmg * (hit.big ? S.big : hit.ace ? 0.6 : 1), 1, 1, m.own, m.x, m.y, m.z);
            if (S.stun && hit.tk === 'ship' && hit.alive) { hit.stun = hit.ace ? S.stun * 0.5 : S.stun; hit.sh = 0; hit.shT = S.stun; note(hit.name + ' FROZEN', C.violet); }
            boom(m.x, m.y, m.z, m.torp ? 2.6 : hit.big ? 2 : 1.3, S.stun ? GC.stasis : GC.fire);
          } else if (m.life <= 0) { m.alive = false; puff(m.x, m.y, m.z, 0, 0, 0, 5, m.gc, 0.3, 10, 0); }
          else for (const r of F.rocks) { const dx = r.x - m.x; if (dx > r.r || dx < -r.r) continue; if (Math.hypot(dx, r.y - m.y, r.z - m.z) < r.r) { m.alive = false; boom(m.x, m.y, m.z, 1, GC.fire); break; } }
        }
        if (!m.alive) { Ms[i] = Ms[Ms.length - 1]; Ms.pop(); }
      }
    }
    function updField(dt) {
      for (let i = F.mines.length - 1; i >= 0; i--) {
        const m = F.mines[i];
        if (!m.alive) { F.mines[i] = F.mines[F.mines.length - 1]; F.mines.pop(); continue; }
        let tx = 0, ty = 0, tz = 0, td = 1e9, tc = null;
        if (p.alive) { const d = dist(m, p); if (d < 150) { td = d; tx = p.x; ty = p.y; tz = p.z; } }
        for (const c of F.caps) if (c.alive && c.team === 0 && c.asset) { const d = dist(m, c); if (d < c.r + 170 && d < td + 200) { if (inCap(c, m.x, m.y, m.z, 150)) { td = Math.min(td, 100); tx = c.x; ty = c.y; tz = c.z; tc = c; } } }
        if (td < 1e8) {
          m.awake = true;
          const l = Math.hypot(tx - m.x, ty - m.y, tz - m.z) || 1, v = 50;
          m.vx = damp(m.vx, (tx - m.x) / l * v, 2, dt); m.vy = damp(m.vy, (ty - m.y) / l * v, 2, dt); m.vz = damp(m.vz, (tz - m.z) / l * v, 2, dt);
          if ((m.beepT -= dt) <= 0) { m.beepT = 0.3; if (dist(m, p) < 400) AG.audio.tone({ type: 'square', f: 1900, dur: 0.03, vol: 0.05, pan: pan(m.x, m.y, m.z) }); }
          if (tc && inCap(tc, m.x, m.y, m.z, 5)) { tc.mined = true; hurtCap(tc, 230, null, m.x, m.y, m.z); popMine(m, null); }
          else if (p.alive && dist(m, p) < 17) popMine(m, null);
        } else { m.vx *= 0.97; m.vy *= 0.97; m.vz *= 0.97; }
        m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
      }
      for (let i = F.picks.length - 1; i >= 0; i--) {
        const k = F.picks[i]; k.t += dt;
        const d = dist(k, p);
        if (p.alive && d < 150) { const v = 190 * dt / (d || 1); k.x += (p.x - k.x) * v; k.y += (p.y - k.y) * v; k.z += (p.z - k.z) * v; }
        k.x += k.vx * dt; k.y += k.vy * dt; k.z += k.vz * dt; k.vx *= 0.98; k.vy *= 0.98; k.vz *= 0.98;
        if (p.alive && d < 24) {
          const P = PICK[k.type];
          if (k.type === 'repair') p.hp = Math.min(p.hpMax, p.hp + p.hpMax * 0.35);
          else if (k.type === 'shield') { p.sh = p.shMax; p.shT = 0; }
          else if (k.type === 'missile') for (let j = 0; j < p.ammo.length; j++) p.ammo[j] = Math.min(p.C.sec[j][1], p.ammo[j] + Math.ceil(p.C.sec[j][1] / 2));
          else if (k.type === 'flux') { if (g.flux < 3) g.flux++; else addScore(500); }
          else if (k.type === 'mult') { g.mult = Math.min(8, g.mult * 2); g.multT = 20; }
          note(P[0], P[1]); sfx.power(); rumble(0.2, 0.5, 140); puff(k.x, k.y, k.z, 0, 0, 0, 12, P[2], 0.3, 30, 0);
          F.picks.splice(i, 1);
        } else if (k.t > 40) F.picks.splice(i, 1);
      }
      // scanning: hold close to the mark until the bar fills
      for (const s of F.scans) {
        if (s.done) continue;
        if (s.ent) { s.x = s.ent.x; s.y = s.ent.y; s.z = s.ent.z; if (!s.ent.alive) { s.done = true; if (g.onScan) g.onScan(s); continue; } }
        const inside = p.alive && dist(s, p) < s.range;
        if (inside) {
          s.prog += dt / s.time;
          if ((s.tick -= dt) <= 0) { s.tick = 0.25; AG.audio.tone({ type: 'sine', f: 700 + s.prog * 700, dur: 0.05, vol: 0.05 }); }
          if (s.prog >= 1) { s.done = true; sfx.pickup(); note(s.label + ' SCANNED', C.obj); addScore(400); puff(s.x, s.y, s.z, 0, 0, 0, 20, GC.gold, 0.5, 60, 0); if (g.onScan) g.onScan(s); }
        } else s.prog = Math.max(0, s.prog - dt * 0.15);
        s.inside = inside;
      }
      const X = F.fx;
      for (let i = X.length - 1; i >= 0; i--) {
        const q = X[i]; q.t += dt;
        if (q.t >= q.life) { X[i] = X[X.length - 1]; X.pop(); fxPool.push(q); continue; }
        if (q.drag) { const d = Math.exp(-q.drag * dt); q.vx *= d; q.vy *= d; q.vz *= d; }
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      }
      for (let i = F.chunks.length - 1; i >= 0; i--) { const q = F.chunks[i]; q.t += dt; if (q.t >= q.life) { F.chunks.splice(i, 1); continue; } q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.a += q.sa * dt; q.b += q.sb * dt; }
      for (let i = F.rings.length - 1; i >= 0; i--) { const q = F.rings[i]; q.t += dt; if (q.t >= q.life) F.rings.splice(i, 1); }
      for (let i = F.lances.length - 1; i >= 0; i--) { const q = F.lances[i]; q.t += dt; if (q.t >= 0.22) F.lances.splice(i, 1); }
    }

    /* ---------- the mission runtime: what the scripts in MISSIONS are written against ---------- */
    function focus() {
      for (const o of g.objs) if (o.state === 0) { if (o.focus) { const f = o.focus(); if (f) return f; } break; }
      return g.focusFn ? g.focusFn() : null;
    }
    function focusKind() { for (const o of g.objs) if (o.state === 0) return o.kind; return 'kill'; }
    const R = {
      g, p, F,
      get t() { return g.ft; },
      get camp() { return g.camp || { flags: {}, tide: 0 }; },
      cap: spawnCap, wave, ace, ship: spawnShip, rocks, mine, pickup, say, note, flee, raze,
      scan(x, y, z, label) { const s = { x, y, z, label, prog: 0, done: false, range: 160, time: 4, ent: null, tick: 0, inside: false, ph: rand(TAU), r: 16 }; F.scans.push(s); return s; },
      scanEnt(e, range, time) { const s = { x: e.x, y: e.y, z: e.z, label: e.name, prog: 0, done: false, range, time, ent: e, tick: 0, inside: false, ph: 0, r: e.r }; F.scans.push(s); return s; },
      pod(x, y, z) { const q = { x, y, z, saved: false, by: null, hold: 0, ph: rand(TAU) }; F.pods.push(q); return q; },
      wp(x, y, z, label) { const w = { x, y, z, label, wp: true }; F.wps.push(w); return w; },
      obj(text, o) { const q = Object.assign({ text, state: 0, kind: 'kill', focus: null, prog: null, t: 0 }, o || {}); g.objs.push(q); if (g.ft > 1) { note('NEW OBJECTIVE', C.obj); sfx.tick(1000); } return q; },
      done(o) { if (o.state) return; o.state = 1; o.t = 0; addScore(1000); sfx.coin(4); },
      lost(o) { if (!o.state) { o.state = 2; o.t = 0; } },
      bonus(text, fn) { g.bonus.push({ text, fn }); },
      after(s, fn) { g.trig.push({ t: g.ft + s, fn }); },
      when(c, fn) { g.conds.push({ c, fn }); },
      every(s, fn) { g.evs.push({ s, t: s, fn }); },
      count(tag) { let n = 0; for (const s of F.ships) if (s.alive && s.team === 1 && !s.leave && (!tag || s.tag === tag)) n++; return n; },
      alive(list) { let n = 0; for (const c of list) if (c.alive) n++; return n; },
      arrived(list) { let n = 0; for (const c of list) if (c.arrived) n++; return n; },
      firstAlive(list) { let b = null, bd = 1e9; for (const c of list) if (c.alive && c.dying <= 0) { const d = dist(c, p); if (d < bd) { bd = d; b = c; } } return b; },
      wingLost: () => g.wingLost,
      dist: e => dist(e, p),
      near: (e, r) => p.alive && dist(e, p) < r,
      partsLeft(c, type) { let n = 0; for (const q of c.parts) if (q.alive && q.type === type) n++; return n; },
      partPct(c, type) { for (const q of c.parts) if (q.type === type) return Math.max(0, Math.round(q.hp / q.hpMax * 100)); return 0; },
      /* the next subsystem worth shooting, in the order a strike should go */
      strike(c, order) {
        order = order || ['emitter', 'engine', 'bridge'];
        return () => {
          if (!c.alive || c.dying > 0) return null;
          for (const ty of order) { let b = null, bd = 1e9; for (const q of c.parts) if (q.alive && q.type === ty) { const d = dist(q, p); if (d < bd) { bd = d; b = q; } } if (b) return b; }
          return null;
        };
      },
      strikeProg(c) { return c.emitters ? c.emitters + ' emitters up' : c.engines ? c.engines + ' engines left' : 'Bridge ' + R.partPct(c, 'bridge') + '%'; },
      flag(k) { g.flags[k] = true; },
      wreck(c, type, n) { for (const q of c.parts) if (n > 0 && q.alive && q.type === type) { q.alive = false; q.burnT = rand(1); n--; } poseCap(c); },
      timer(sec, label, fn) { g.timer = { t: sec, label, fn, said: false }; },
      end(out, delay) {
        if (g.endT > 0 || g.deadT > 0) return;
        g.outcome = out; g.endT = 0.001; g.endD = delay || 3.4; g.timer = null;
        banner(out === 'win' ? 'MISSION ACCOMPLISHED' : out === 'partial' ? 'OBJECTIVE PARTLY MET' : 'MISSION FAILED', g.M.name, out === 'win' ? C.gold : out === 'partial' ? C.hud : C.foe);
        if (!AG.demo) { if (out === 'fail') sfx.alarm(); else sfx.clear(); }
      },
      /* raids that come one after another: the next when the last is beaten, or when its time runs out */
      waves(list, o) {
        let i = -1, t = 0, live = [];
        const next = () => {
          i++; g.wave = i + 1; live = []; t = o.limit;
          for (const [kind, n] of list[i]) {
            if (kind === 'siege') {
              const a = rand(TAU), f = o.from;
              live.push(spawnCap('cruiser', 1, f.x + Math.cos(a) * 2500, f.y + 60, f.z + Math.sin(a) * 2500, a + PI, { siege: true, name: 'SIEGE CRUISER', spd: 16, dest: [f.x + Math.cos(a) * 1500, f.y + 60, f.z + Math.sin(a) * 1500] }));
              jumpFlash(f.x + Math.cos(a) * 2500, f.y + 60, f.z + Math.sin(a) * 2500);
            } else if (kind === 'ace') live.push(ace(o.dist));
            else for (const s of wave(kind, n, { from: o.from, dist: o.dist, tag: 'wv' })) live.push(s);
          }
          banner(o.label + ' ' + (i + 1) + ' OF ' + list.length, '', C.warn);
          if (o.say && o.say[i]) say(o.say[i]);
        };
        o.obj.prog = () => o.label + ' ' + clamp(i + 1, 1, list.length) + ' / ' + list.length + (o.extra ? ' \u00b7 ' + o.extra() : '');
        R.after(3, next);
        R.every(0.5, () => {
          if (i < 0 || i >= list.length) return;
          let n = 0;
          for (const e of live) if (e.alive && !e.leave && !(e.tk === 'cap' && (e.dying > 0 || e.engines + e.emitters === 0))) n++;
          t -= 0.5;
          if (n === 0 && i === list.length - 1) { i++; o.done(); } else if (i < list.length - 1 && (n === 0 || t <= 0)) next();
        });
      },
      /* Vigil: waves without end inside a ring of marker buoys */
      arena(n0) {
        g.bounds = 1500; g.maxFoes = 16;
        rocks(24, 0, 0, 0, 1300, 420, 1300, 10, 46, 77, 'rock', [[0, 0, 0, 320]]);
        say('fs-c-arena', 1);
        let live = [], n = n0 || 0, rest = 2.5;
        // the last few of a wave are pointed out, so nobody hunts an empty ring for a straggler
        g.focusFn = () => {
          let left = 0, best = null, bd = 1e9;
          for (const e of live) if (e.alive && !e.leave) {
            left++;
            let q = e; if (e.tk === 'cap') { q = null; for (const t of e.parts) if (t.alive) q = t; if (!q || e.dying > 0) continue; }
            const d = dist(q, p); if (d < bd) { bd = d; best = q; }
          }
          return left <= 3 ? best : null;
        };
        R.every(0.5, () => {
          if (!p.alive) return;
          let alive = 0;
          for (const e of live) if (e.alive && !e.leave) alive++;
          if (alive > 0) return;
          if (rest === 4 && n > 0) { addScore(400 * n); note('WAVE ' + n + ' CLEARED', C.gold); sfx.clear(); const a = rand(TAU); pickup(p.hp < p.hpMax * 0.6 ? 'repair' : pick(['repair', 'shield', 'missile', 'flux', 'flux', 'mult', 'mult']), p.x + Math.cos(a) * 320, clamp(p.y + rand(-60, 60), -300, 300), p.z + Math.sin(a) * 320); if (n % 2 === 0) { const b = a + 2.4; pickup(p.hp < p.hpMax * 0.35 ? 'repair' : pick(['shield', 'missile', 'mult']), p.x + Math.cos(b) * 420, clamp(p.y + rand(-60, 60), -300, 300), p.z + Math.sin(b) * 420); } }
          rest -= 0.5;
          if (rest > 0) return;
          n++; g.wave = n; rest = 4; live = [];
          g.rest = Math.max(0.65, 1.4 - n * 0.04); g.dmgIn = Math.min(1.1, 0.45 + n * 0.03) * (AG.demo ? 0.6 : 1); g.foeMsl = n >= 6; g.maxAtk = n < 5 ? 1 : n < 9 ? 2 : n < 13 ? 3 : 4;
          const hk = 1 + n * 0.035, far = { dist: 1300, hpK: hk, from: p };
          const boss = n % 5 === 0;
          for (const s of wave('bailiff', Math.min(boss ? 1 + Math.floor(n / 4) : 2 + Math.floor(n * 0.5), 8), far)) live.push(s);
          if (n >= 3 && !boss) for (const s of wave('assessor', Math.min(Math.floor(n / 3), 4), far)) live.push(s);
          if (n >= 4 && n % 2 === 0) for (let i = 0; i < Math.min(8, n); i++) { const a = rand(TAU), d = rand(300, 1200); mine(Math.cos(a) * d, rand(-200, 200), Math.sin(a) * d); }
          if (n >= 6 && n % 3 === 0) for (let i = 0; i < 2; i++) { const a = rand(TAU); live.push(spawnCap('platform', 1, Math.cos(a) * 900, rand(-200, 200), Math.sin(a) * 900, rand(TAU), {})); }
          if (boss) { const k = ace(1400, { mortal: true, hpK: 0.8 + n * 0.04 }); k.name = 'SIM AUDITOR'; k.dmgK = Math.min(1, 0.55 + n * 0.02); k.kraye = false; live.push(k); say('fs-c-arena-ace', 1); }
          banner('WAVE ' + n, n % 5 === 0 ? 'An Auditor has entered the ring' : rankOf(g.score)[1], C.amber);
        });
      }
    };
    const rankOf = sc => { let r = RANKS[0]; for (const q of RANKS) if (sc >= q[0]) r = q; return r; };

    function clearField() {
      for (const k of ['ships', 'caps', 'parts', 'bolts', 'msl', 'mines', 'picks', 'scans', 'pods', 'rocks', 'wps', 'fx', 'chunks', 'rings', 'lances']) F[k].length = 0;
      F.rockGeo = null; F.rockOn = false; g.focusFn = null;
      g.objs.length = g.bonus.length = g.trig.length = g.conds.length = g.evs.length = g.notes.length = 0;
      g.timer = null; g.onScan = null; g.endT = 0; g.deadT = 0; g.outcome = null; g.ft = 0; g.bannerT = 9; g.shake = 0;
      p.alive = false; p.gone = true; p.tgt = null;
    }
    const WINGNAMES = ['MOTH', 'FLINT', 'CINDER', 'TALLOW'], WINGTINT = ['#58c7b4', '#d8763c', '#9f8cff', '#d6d5e2'];
    /* into the cockpit. o.voice: the briefing is read over the radio as you launch (the one-press road in) */
    function launch(M, Cf, o) {
      clearField(); hush();
      g.M = M; g.sky = SKIES[M.sky]; g.mode = M.arena ? 'arena' : 'mission'; g.sense = g.sky.sensor || 1e9;
      g.kills = g.shots = g.hits = g.wingLost = g.pts = g.wave = 0; g.mult = 1; g.multT = 0; g.flux = 1; g.flags = {}; g.saidTorp = false; g.shotAt = false; g.bounds = 6500; g.maxFoes = 12;
      const act = M.act || 1;
      g.dmgIn = [0, 0.8, 0.9, 1.0][act]; g.rest = [0, 1.3, 1.1, 0.95][act]; g.foeMsl = act >= 2; g.maxAtk = act >= 3 ? 3 : 2; g.pFire = g.pFireN = 0;
      resetPlayer(Cf); F.ships.push(p);
      for (let i = 0; i < (M.wing || 0); i++) {
        const side = (i + 1) % 2 ? 1 : -1, row = Math.ceil((i + 1) / 2);
        spawnShip('wing', 0, -40 * row, 6 * row, side * 46 * row, 0, { wing: true, slot: i + 1, name: WINGNAMES[i], tint: WINGTINT[i] });
      }
      g.wingStart = M.wing || 0;
      M.setup(R);
      if (F.rockGeo) { F.rockMesh = F.rockGeo.build(F.rockMesh); F.rockOn = true; }
      if (o && o.voice && !AG.demo) { if (M.brief) comms.q.unshift(M.brief); if (M.intro && o.intro) comms.q.unshift(M.intro); }
      g.camA = p.a; g.camP = 0; g.fov = 58; g.screen = 'flight'; g.scrT = 0;
      camera(0.016);
      if (!AG.demo) AG.audio.music.play(M.track || ID);
      banner(M.name.toUpperCase(), M.arena ? 'Endless arena \u00b7 best wave ' + save.arena.wave : 'Mission ' + M.n + ' \u00b7 ' + M.type, C.amber);
    }
    /* behind the menus: Candlewake on station with a patrol up, seen from a slow orbit */
    function backdrop(sky, bare) {
      clearField();
      g.M = null; g.sky = SKIES[sky || 'halden']; g.mode = 'menu'; g.sense = 1e9; g.bounds = 6500; g.rest = 1; g.dmgIn = 1;
      g.orbit = 0.6;
      if (bare) return;
      spawnCap('candlewake', 0, 0, 0, 0, 0.2, { spd: 4 });
      for (let i = 0; i < 3; i++) { const s = spawnShip('wing', 0, 260 + i * 50, 60 + i * 14, -220 + i * 60, 1.2, { wing: true, slot: i + 1, name: WINGNAMES[i], tint: WINGTINT[i] }); s.hx = 80; s.hy = 70; s.hz = 0; }
      g.orbit = 0.6;
    }

    function camera(dt) {
      const sh = g.shake * 0.9, t = g.t * 47;
      g.shake = Math.max(0, g.shake - dt * 2.2);
      if (g.screen !== 'flight') {
        g.orbit += dt * 0.045;
        if (g.screen === 'hangar') {
          // the craft on its rail, held left of centre so the data sits beside it
          const pl = g.sky.planet, va = (pl ? Math.atan2(pl.dir[2], pl.dir[0]) : 0.6) + 0.5, dx = Math.cos(va), dz = Math.sin(va);
          eye[0] = 420 - dx * 27 - dz * 9.5; eye[1] = 186; eye[2] = 300 - dz * 27 + dx * 9.5; tgt[0] = 420 - dz * 9.5; tgt[1] = 179.4; tgt[2] = 300 + dx * 9.5;
        }
        else { const pl = g.sky.planet, a = (pl ? Math.atan2(pl.dir[2], pl.dir[0]) + PI + 0.5 : 0.6) + Math.sin(g.orbit * 1.6) * 0.32; eye[0] = Math.cos(a) * 560; eye[1] = 70 + Math.sin(a * 0.7) * 50; eye[2] = Math.sin(a) * 560; tgt[0] = 60; tgt[1] = 30; tgt[2] = 0; }
        g.fov = 46;
      } else if (p.alive) {
        let da = p.a - g.camA; da = Math.atan2(Math.sin(da), Math.cos(da));
        g.camA += da * (1 - Math.exp(-5.2 * dt)); g.camP = damp(g.camP, p.p, 5.2, dt);
        const ca = Math.cos(g.camA), sa = Math.sin(g.camA), cp = Math.cos(g.camP), sp = Math.sin(g.camP);
        if (save.nose && !AG.demo) {
          eye[0] = p.x + p.fx * 8; eye[1] = p.y + p.fy * 8 + 1.4; eye[2] = p.z + p.fz * 8;
          tgt[0] = p.x + p.fx * 300; tgt[1] = p.y + p.fy * 300; tgt[2] = p.z + p.fz * 300;
        } else {
          const back = (p.C.back || 25) + (p.boosting ? 6 : 0) + Math.max(0, g.endT - 0.5) * 9, up = (p.C.back || 25) * 0.25;
          eye[0] = p.x - cp * ca * back - sp * ca * up; eye[1] = p.y - sp * back + cp * up; eye[2] = p.z - cp * sa * back - sp * sa * up;
          tgt[0] = p.x + p.fx * 150; tgt[1] = p.y + p.fy * 150 + 3; tgt[2] = p.z + p.fz * 150;
        }
        eye[0] += Math.sin(t * 1.3) * sh; eye[1] += Math.sin(t * 1.7 + 2) * sh; eye[2] += Math.sin(t * 2.1 + 4) * sh;
        g.fov = damp(g.fov, 58 + (p.boosting ? 15 : 0) + (p.spd / p.C.spd - 0.62) * 9, 4, dt);
      } else {
        g.orbit += dt * 0.5;
        eye[0] = p.x + Math.cos(g.orbit) * 70; eye[1] = p.y + 24; eye[2] = p.z + Math.sin(g.orbit) * 70; tgt[0] = p.x; tgt[1] = p.y; tgt[2] = p.z;
      }
      g.camX = eye[0]; g.camY = eye[1]; g.camZ = eye[2];
    }
    const eye = [0, 0, -100], tgt = [0, 0, 0];

    /* ---------- one step of the flight ---------- */
    function flight(dt, ctl) {
      g.ft += dt;
      for (let i = g.trig.length - 1; i >= 0; i--) if (g.ft >= g.trig[i].t) { const f = g.trig[i].fn; g.trig.splice(i, 1); f(); }
      if (g.endT <= 0 && g.deadT <= 0 && g.mode !== 'menu') {
        for (let i = g.conds.length - 1; i >= 0; i--) { const q = g.conds[i]; if (q.c()) { g.conds.splice(g.conds.indexOf(q), 1); q.fn(); } }
        for (let i = 0; i < g.evs.length; i++) { const e = g.evs[i]; if ((e.t -= dt) <= 0) { e.t += e.s; e.fn(); } }
        if (g.timer) {
          g.timer.t -= dt;
          if (g.timer.t <= 0) { const f = g.timer.fn; g.timer = null; f(); }
          else if (g.timer.t < 40 && !g.timer.said) { g.timer.said = true; say('fs-c-time'); }
        }
      }
      if (p.alive) updPlayer(dt, ctl);
      g.pFire = g.pFireN; g.pFireN = 0; g.tFire = g.tFireN; g.tFireN = 0;
      for (let i = F.ships.length - 1; i >= 0; i--) {
        const s = F.ships[i];
        if (!s.alive) { if (s !== p) { F.ships[i] = F.ships[F.ships.length - 1]; F.ships.pop(); } continue; }
        if (s !== p) flyShip(s, dt);
        s.shF = Math.max(0, s.shF - dt); s.hitT = Math.max(0, s.hitT - dt);
        if ((s.shT -= dt) <= 0 && s.sh < s.shMax) s.sh = Math.min(s.shMax, s.sh + s.shMax * (s === p ? 0.13 : 0.17) * dt);
      }
      for (let i = F.caps.length - 1; i >= 0; i--) {
        const c = F.caps[i];
        if (c.alive) updCap(c, dt);
        if (!c.alive) { F.caps.splice(i, 1); for (let k = F.parts.length - 1; k >= 0; k--) if (F.parts[k].cap === c) F.parts.splice(k, 1); }
      }
      updBolts(dt); updMissiles(dt); updField(dt);
      if (g.multT > 0 && (g.multT -= dt) <= 0) { g.mult = 1; note('MULTIPLIER SPENT', C.dim); }
      for (const o of g.objs) o.t += dt;
      for (let i = g.notes.length - 1; i >= 0; i--) if ((g.notes[i].t += dt) > 3.2) g.notes.splice(i, 1);
      g.bannerT += dt;
      if (p.hurtT > 0) p.hurtT -= dt;
      if (p.dmgT > 0) p.dmgT -= dt;
      camera(dt);
      if (g.mode === 'menu') return;
      if (g.deadT > 0) { g.deadT += dt; if (g.deadT > 3.4) finish(); }
      else if (g.endT > 0) { g.endT += dt; if (g.endT > g.endD) finish(); }
    }

    /* ---------- the flight is over: rating, medals, and where the war goes next ---------- */
    function finish() {
      const M = g.M, dead = g.deadT > 0, out = dead ? 'fail' : g.outcome;
      if (AG.demo) { g.over = true; return; }
      hush(); AG.audio.music.play('farstar-brief');
      if (M.arena) {
        const best = g.wave > save.arena.wave || g.score > save.arena.score;
        g.result = { arena: true, wave: g.wave, score: Math.floor(g.pts), kills: g.kills, time: g.ft, best, rank: rankOf(g.pts)[1], prevWave: save.arena.wave };
        save.arena.wave = Math.max(save.arena.wave, g.wave); save.arena.score = Math.max(save.arena.score, Math.floor(g.pts)); commit();
        g.screen = 'debrief'; g.scrT = 0; g.sel = 0; g.inT = 0.6; backdrop('vigil'); buildOpts(); return;
      }
      const bonus = g.bonus.map(b => ({ text: b.text, ok: !dead && out !== 'fail' && !!b.fn() }));
      const hullK = p.alive ? p.hp / p.hpMax : 0, acc = g.shots ? Math.min(1, g.hits / g.shots) : 0, wingsHome = g.wingStart - g.wingLost;
      let medal = out === 'win' ? 2 : out === 'partial' ? 1 : 0;
      if (out === 'win' && bonus.every(b => b.ok) && hullK >= 0.35) medal = 3;
      const score = Math.floor(g.pts + (out === 'win' ? 4000 : out === 'partial' ? 1500 : 0) + bonus.filter(b => b.ok).length * 2000 + hullK * 1000 + wingsHome * 300 + acc * 1500);
      const line = dead ? 'fs-d-dead' : (LINE['fs-d-' + M.id + '-' + out] ? 'fs-d-' + M.id + '-' + out : out === 'win' ? pick(['fs-d-win1', 'fs-d-win2']) : out === 'partial' ? 'fs-d-part1' : pick(['fs-d-fail1', 'fs-d-fail2']));
      g.result = { M, out, dead, bonus, hullK, acc, kills: g.kills, time: g.ft, medal, score, wingsHome, wings: g.wingStart, objs: g.objs.map(o => ({ text: o.text, state: o.state })), line, applied: false, unlocked: [], replay: g.replay, flags: g.flags };
      g.score += score; g.missions++;
      if (out !== 'fail') applyResult();
      g.screen = 'debrief'; g.scrT = 0; g.sel = 0; g.inT = 0.6;
      backdrop(M.sky); buildOpts();
      say(line, 1);
    }
    function applyResult() {
      const r = g.result, M = r.M;
      if (r.applied) return;
      r.applied = true;
      const had = CRAFT.filter(unlocked).map(c => c.id);
      const b = save.best[M.id];
      if (!b || r.medal > b.medal || (r.medal === b.medal && r.score > b.score)) save.best[M.id] = { medal: r.medal, score: r.score };
      if (!r.replay && save.camp && save.camp.at === M.id) {
        const camp = save.camp;
        camp.path.push({ id: M.id, out: r.out, medal: r.medal });
        camp.tide += r.out === 'win' ? 1 : r.out === 'partial' ? 0 : -1;
        for (const k in r.flags) camp.flags[k] = true;
        const nx = typeof M.next === 'function' ? M.next(r.out, camp) : (M.next[r.out] || M.next.win);
        camp.at = nx; save.flown++;
        if (r.flags.kraye) save.heron = true;
        if (ENDINGS[nx]) { camp.end = nx; if (save.endings.indexOf(nx) < 0) save.endings.push(nx); }
        r.next = nx;
      }
      r.unlocked = CRAFT.filter(c => unlocked(c) && had.indexOf(c.id) < 0).map(c => c.name);
      commit();
    }

    /* ---------- drawing: the scene ---------- */
    /* every glow, bolt, trail and spark goes into one buffer of camera-facing sprites and ribbons */
    const BV = new Float32Array(21 * 14000), batch = { buf: null, vao: null, n: 0, gen: -1, data: BV, sent: null };
    const FC = [], FS = [];
    for (let i = 0; i <= 6; i++) { FC.push(Math.cos(i / 6 * TAU)); FS.push(Math.sin(i / 6 * TAU)); }
    let bn = 0, RX = 1, RY = 0, RZ = 0, UX = 0, UY = 1, UZ = 0, CX = 0, CY = 0, CZ = 1;
    function vert(x, y, z, r, gg, b) { BV[bn] = x; BV[bn + 1] = y; BV[bn + 2] = z; BV[bn + 3] = r; BV[bn + 4] = gg; BV[bn + 5] = b; BV[bn + 6] = 0; bn += 7; }
    const ahead = (x, y, z, m) => (x - eye[0]) * CX + (y - eye[1]) * CY + (z - eye[2]) * CZ > -(m || 0);
    function glow(x, y, z, s, gc, k) {
      if (bn > BV.length - 140 || !ahead(x, y, z, s)) return;
      const r = gc[0] * k, gg = gc[1] * k, b = gc[2] * k;
      for (let i = 0; i < 6; i++) {
        vert(x, y, z, r, gg, b);
        vert(x + (RX * FC[i] + UX * FS[i]) * s, y + (RY * FC[i] + UY * FS[i]) * s, z + (RZ * FC[i] + UZ * FS[i]) * s, 0, 0, 0);
        vert(x + (RX * FC[i + 1] + UX * FS[i + 1]) * s, y + (RY * FC[i + 1] + UY * FS[i + 1]) * s, z + (RZ * FC[i + 1] + UZ * FS[i + 1]) * s, 0, 0, 0);
      }
    }
    function streak(x0, y0, z0, x1, y1, z1, w, gc, k0, k1) {
      if (bn > BV.length - 100 || !(ahead(x0, y0, z0, 20) || ahead(x1, y1, z1, 20))) return;
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, ex = eye[0] - x0, ey = eye[1] - y0, ez = eye[2] - z0;
      let sx = dy * ez - dz * ey, sy = dz * ex - dx * ez, sz = dx * ey - dy * ex;
      const l = Math.hypot(sx, sy, sz) || 1; sx *= w / l; sy *= w / l; sz *= w / l;
      const r0 = gc[0] * k0, g0 = gc[1] * k0, b0 = gc[2] * k0, r1 = gc[0] * k1, g1 = gc[1] * k1, b1 = gc[2] * k1;
      vert(x0 + sx, y0 + sy, z0 + sz, 0, 0, 0); vert(x0, y0, z0, r0, g0, b0); vert(x1, y1, z1, r1, g1, b1);
      vert(x0 + sx, y0 + sy, z0 + sz, 0, 0, 0); vert(x1, y1, z1, r1, g1, b1); vert(x1 + sx, y1 + sy, z1 + sz, 0, 0, 0);
      vert(x0, y0, z0, r0, g0, b0); vert(x0 - sx, y0 - sy, z0 - sz, 0, 0, 0); vert(x1 - sx, y1 - sy, z1 - sz, 0, 0, 0);
      vert(x0, y0, z0, r0, g0, b0); vert(x1 - sx, y1 - sy, z1 - sz, 0, 0, 0); vert(x1, y1, z1, r1, g1, b1);
    }
    function ringFx(x, y, z, r, w, gc, k) {
      if (bn > BV.length - 700 || !ahead(x, y, z, r)) return;
      const cr = gc[0] * k, cg = gc[1] * k, cb = gc[2] * k, r0 = Math.max(0, r - w), r1 = r + w;
      for (let i = 0; i < 16; i++) {
        const c0 = Math.cos(i / 16 * TAU), s0 = Math.sin(i / 16 * TAU), c1 = Math.cos((i + 1) / 16 * TAU), s1 = Math.sin((i + 1) / 16 * TAU);
        const P = (c, s, q) => vert(x + (RX * c + UX * s) * q, y + (RY * c + UY * s) * q, z + (RZ * c + UZ * s) * q, q === r ? cr : 0, q === r ? cg : 0, q === r ? cb : 0);
        P(c0, s0, r0); P(c0, s0, r); P(c1, s1, r); P(c0, s0, r0); P(c1, s1, r); P(c1, s1, r0);
        P(c0, s0, r); P(c0, s0, r1); P(c1, s1, r1); P(c0, s0, r); P(c1, s1, r1); P(c1, s1, r);
      }
    }
    const SKYU = { uA: [0, 0, 0], uB: [0, 0, 0], uC: [0, 0, 0], uSunD: [0, 1, 0], uSunC: [1, 1, 1], uK: [1, 1, 1, 0], uPd: [1, 0, 0], uAtm: [0, 0, 0], uPr: 0 }, SKYO = { u: SKYU, soft: true };
    const PLU = { uCtr: [0, 0, 0], uP1: [0, 0, 0], uP2: [0, 0, 0], uAtm: [0, 0, 0], uPk: [0, 0, 0, 0] }, PLO = { u: PLU, soft: true };
    const SHIP_O = { tint: '#fff', spec: 0.35, emis: 0 }, CAP_O = { spec: 0.22, emis: 0 }, LIT = { emis: 1 }, PART_O = { tint: '#fff', emis: 0.08, spec: 0.2 }, SHELL_U = { uCtr: [0, 0, 0], uInv: [1, 1, 1], uRot: [1, 0] }, SHELL_O = { tint: '#fff', alpha: 1, soft: true, u: SHELL_U }, BEAM_O = { tint: '#fff', alpha: 1, soft: true }, BATCH_O = { soft: true }, ROCK_O = { spec: 0.06 }, PLAIN = { emis: 0.15, tint: '#fff' };
    const DUST = []; { const r = AG.u.rng(99); for (let i = 0; i < 64; i++) DUST.push([r() * 520, r() * 520, r() * 520, 0.5 + r()]); }
    const PT = { x: 0, y: 0, s: 0, vis: false }, PT2 = { x: 0, y: 0, s: 0, vis: false };
    let res = 1, slow = 0, quick = 0, lastDraw = 0, raises = 2, skyFlat = false;

    function engines(s, k) {
      const E = s.mdl.eng, far = Math.hypot(s.x - eye[0], s.y - eye[1], s.z - eye[2]);
      if (far > 1500) { glow(s.x, s.y, s.z, 5 + far * 0.006, s.eng, 0.9); return; }
      basis(s.a, s.p, s.roll);
      const len = (4 + s.spd * 0.13) * k;
      for (let i = 0; i < E.length; i++) {
        local(s, E[i], T3);
        const fl = 0.85 + Math.sin(g.t * 40 + i * 2 + s.jink * 9) * 0.15;
        glow(T3[0], T3[1], T3[2], E[i][3] * 1.9 * fl, s.eng, 0.9 * k);
        streak(T3[0], T3[1], T3[2], T3[0] - BF[0] * len, T3[1] - BF[1] * len, T3[2] - BF[2] * len, E[i][3] * 0.6, s.eng, 0.9 * k, 0);
      }
    }
    function shellAt(x, y, z, a, sx, sy, sz) {
      const U = SHELL_U; U.uCtr[0] = x; U.uCtr[1] = y; U.uCtr[2] = z; U.uInv[0] = 1 / (sx * sx); U.uInv[1] = 1 / (sy * sy); U.uInv[2] = 1 / (sz * sz); U.uRot[0] = Math.cos(a); U.uRot[1] = Math.sin(a);
    }
    function drawScene(c) {
      const sky = g.sky, now = performance.now(), ft = now - lastDraw; lastDraw = now;
      if (ft < 250 && !navigator.webdriver) {
        if (ft > 21) { slow++; quick = 0; } else { quick++; if (slow > 0 && quick % 4 === 0) slow--; }
        if (slow > 45 && res > 0.5) { res -= 0.125; slow = 0; } else if (quick > 900 && res < 1 && raises > 0) { res += 0.125; quick = 0; raises--; }
      }
      c.fillStyle = sky.fog; c.fillRect(0, 0, W, H);
      if (!G3.begin({ eye, target: tgt, fov: g.fov, near: 1.2, far: 9500, sun: sky.sun, sunCol: sky.sunCol, amb: sky.amb, sky: sky.sky, fog: sky.fog, fogNear: sky.fogNear, fogFar: sky.fogFar, time: g.t, res })) return false;
      // the camera's own axes, for the sprites
      CX = tgt[0] - eye[0]; CY = tgt[1] - eye[1]; CZ = tgt[2] - eye[2];
      { const l = Math.hypot(CX, CY, CZ) || 1; CX /= l; CY /= l; CZ /= l; const rl = Math.hypot(CZ, CX) || 1; RX = -CZ / rl; RY = 0; RZ = CX / rl; UX = RY * CZ - RZ * CY; UY = RZ * CX - RX * CZ; UZ = RX * CY - RY * CX; }
      SKYU.uA = sky.A; SKYU.uB = sky.B; SKYU.uC = sky.D; SKYU.uSunD = sky.sun; SKYU.uSunC = sky.sunC; SKYU.uK = sky.K;
      const pl = sky.planet;
      if (pl) { SKYU.uPd = pl.dir; SKYU.uAtm = pl.atm; SKYU.uPr = pl.ang; } else SKYU.uPr = 0;
      skyFlat = !G3.drawWith(SKY, SM_.dome, G3.at(eye[0], eye[1], eye[2], 0, 0, 0, 5000), SKYO);
      if (pl && !skyFlat) {
        const D = 5200, R0 = D * Math.tan(pl.ang);
        PLU.uCtr[0] = eye[0] + pl.dir[0] * D; PLU.uCtr[1] = eye[1] + pl.dir[1] * D; PLU.uCtr[2] = eye[2] + pl.dir[2] * D;
        PLU.uP1 = pl.p1; PLU.uP2 = pl.p2; PLU.uAtm = pl.atm; PLU.uPk[0] = pl.style; PLU.uPk[1] = pl.seed; PLU.uPk[2] = sky.K[3]; PLU.uPk[3] = pl.bands;
        G3.drawWith(PLANET, SM_.planet, G3.at(PLU.uCtr[0], PLU.uCtr[1], PLU.uCtr[2], 0, 0, 0, R0), PLO);
      }
      bn = 0;
      if (F.rockOn && F.rockMesh) G3.draw(F.rockMesh, null, ROCK_O);
      const flight = g.screen === 'flight', t = g.t;
      for (const cp of F.caps) {
        const Hh = cp.H, m = G3.at(cp.x, cp.y, cp.z, cp.a, 0, 0, 1);
        CAP_O.emis = cp.hitT > 0 ? 0.12 : 0;
        G3.draw(Hh.mesh, m, CAP_O); G3.draw(Hh.glow, m, LIT);
        const col = cp.team ? '#6a1f2a' : '#2f6f7a', gcE = cp.team ? GC.tithe : GC.lantern;
        for (const q of cp.parts) {
          const by = q.y - q.up * q.T.cy * q.size;
          if (!q.alive) { G3.draw(SM_.wreck, G3.at(q.x, by, q.z, cp.a, 0, 0, q.size, q.size * q.up, q.size)); continue; }
          PART_O.tint = col; PART_O.emis = q.hitT > 0 ? 0.6 : 0.08;
          if (q.type === 'turret') G3.draw(SM_.turret, G3.at(q.x, by, q.z, q.aim, q.aimP * q.up * 0.7, 0, q.size, q.size * q.up, q.size), PART_O);
          else G3.draw(SM_[q.T.mesh], G3.at(q.x, by, q.z, cp.a, 0, 0, q.size, q.size * q.up, q.size), PART_O);
          if (q.type === 'emitter') glow(q.x, q.y + q.up * q.size * 0.5, q.z, q.size * (2.4 + Math.sin(t * 5 + q.lx) * 0.4), cp.team ? GC.tithe : GC.flux, 0.9);
          else if (q.type === 'engine' && cp.cur > 0.5) { const s = q.size, ca = Math.cos(cp.a), sa = Math.sin(cp.a), k = clamp(cp.cur / 8, 0.3, 1); glow(q.x - ca * s * 1.8, q.y, q.z - sa * s * 1.8, s * 2.6, gcE, 0.9 * k); streak(q.x - ca * s * 1.6, q.y, q.z - sa * s * 1.6, q.x - ca * s * 9, q.y, q.z - sa * s * 9, s * 1.1, gcE, 0.8 * k, 0); }
          else if (q.type === 'hangar') glow(q.x + Math.cos(cp.a) * q.size * 2, q.y, q.z + Math.sin(cp.a) * q.size * 2, q.size * 2.2, GC.tithe, 0.5);
          else if (q.type === 'core') glow(q.x, q.y, q.z, q.size * (2 + Math.sin(t * 3) * 0.3), GC.tithe, 0.8);
          else if (q.type === 'bridge') glow(q.x + Math.cos(cp.a) * q.size * 1.6, q.y + q.size * 0.6, q.z + Math.sin(cp.a) * q.size * 1.6, q.size * 1.6, GC.driver, 0.5);
        }
        if (cp.cur > 0.5 || cp.K.spd === 0) for (const e of Hh.eng) { capPoint(cp, e[0], e[1], e[2], T3); const ca = Math.cos(cp.a), sa = Math.sin(cp.a), k = cp.K.spd ? clamp(cp.cur / (cp.K.spd * 0.6), 0.3, 1) : 0; if (k > 0) { glow(T3[0], T3[1], T3[2], e[3] * 2.2, gcE, 0.9 * k); streak(T3[0], T3[1], T3[2], T3[0] - ca * e[3] * 7, T3[1], T3[2] - sa * e[3] * 7, e[3] * 0.9, gcE, 0.8 * k, 0); } }
        for (const L of Hh.lights) { capPoint(cp, L[0], L[1], L[2], T3); const k = L[5] ? (Math.sin(t * 2.4 + L[5] * 3) > 0.55 ? 1 : 0.12) : 0.42 + Math.sin(t * 1.7 + L[0]) * 0.06; glow(T3[0], T3[1], T3[2], L[3] * (L[5] ? 3 : 1), L[4], k); }
        for (let i = 0; i < Hh.beams.length; i++) {
          const b = Hh.beams[i]; capPoint(cp, b[0], b[1], b[2], T3);
          if (cp.cls === 'light') { for (let k = 0; k < 2; k++) { BEAM_O.tint = '#ffd9a0'; BEAM_O.alpha = 0.55; G3.drawWith(GLOW, SM_.beam, G3.at(T3[0], T3[1], T3[2], cp.beamA + k * PI, 0.05, 0, 1500), BEAM_O); } }
          else { BEAM_O.tint = cp.team ? '#ff8a6a' : '#cfe6ff'; BEAM_O.alpha = 0.3; G3.drawWith(GLOW, SM_.beam, G3.at(T3[0], T3[1], T3[2], cp.a + (b[3] || 0) * 0.6 + Math.sin(t * 0.31 + i * 2.2) * 0.7, -0.45 + Math.sin(t * 0.23 + i) * 0.35, 0, cp.r * 1.3 + 120), BEAM_O); }
        }
        if (cp.razeT > 0 && cp.dying <= 0) { const b = Hh.boxes[Math.floor(t * 3) % Hh.boxes.length]; capPoint(cp, b[0], b[1] + b[4], b[2], T3); glow(T3[0], T3[1], T3[2], 30 + Math.sin(t * 9) * 8, GC.fire, 0.7); }
      }
      for (const s of F.ships) {
        if (!s.alive) continue;
        const nose = s === p && save.nose && flight && !AG.demo;
        if (!nose && ahead(s.x, s.y, s.z, 30)) { SHIP_O.tint = s.tint; SHIP_O.emis = s.hitT > 0 ? 0.55 : s.stun > 0 ? 0.3 : 0; G3.draw(s.mesh, G3.at(s.x, s.y, s.z, s.a, s.p, s.roll, 1), SHIP_O); }
        if (!nose) engines(s, s === p ? (p.boosting ? 1.7 : 0.5 + p.thr * 0.6) : s.stun > 0 ? 0.1 : 0.9);
      }
      if (g.screen === 'hangar') {
        const Cf = CRAFT[g.craftI], md = fighter(Cf.id), ok = unlocked(Cf);
        SHIP_O.tint = ok ? Cf.tint : '#3a3d48'; SHIP_O.emis = 0;
        const ya = t * 0.42;
        G3.draw(md.mesh, G3.at(420, 180, 300, ya, 0.06, Math.sin(t * 0.6) * 0.08, 1), SHIP_O);
        basis(ya, 0.06, 0); HS.x = 420; HS.y = 180; HS.z = 300;
        if (ok) for (const e of md.eng) { local(HS, e, T3); glow(T3[0], T3[1], T3[2], e[3] * 1.6, GC.lantern, 0.8); streak(T3[0], T3[1], T3[2], T3[0] - BF[0] * 7, T3[1] - BF[1] * 7, T3[2] - BF[2] * 7, e[3] * 0.5, GC.lantern, 0.8, 0); }
      }
      for (const m of F.msl) {
        G3.draw(m.torp ? SM_.torp : SM_.missile, G3.at(m.x, m.y, m.z, Math.atan2(m.dz, m.dx), Math.asin(clamp(m.dy, -1, 1)), 0, m.r > 8 ? 2.2 : m.torp ? 1.3 : 1.2), PLAIN);
        glow(m.x - m.dx * 3, m.y - m.dy * 3, m.z - m.dz * 3, m.torp ? 7 : 3.6, m.gc, 1);
        if (m.torp) glow(m.x, m.y, m.z, 14 + Math.sin(t * 14) * 3, GC.tithe, 0.45);
      }
      for (const m of F.mines) { G3.draw(SM_.mine, G3.at(m.x, m.y, m.z, t * 0.4 + m.ph, 0.3, 0, 1.6), PLAIN); const on = m.awake ? Math.sin(t * 22) > 0 : Math.sin(t * 2.2 + m.ph) > 0.8; glow(m.x, m.y, m.z, m.awake ? 14 : 8, GC.tithe, on ? 0.95 : 0.16); }
      for (const k of F.picks) { PLAIN.tint = PICK[k.type][1]; PLAIN.emis = 0.55; G3.draw(SM_.pickup, G3.at(k.x, k.y, k.z, t * 1.6 + k.ph, 0, Math.sin(t * 2 + k.ph) * 0.2, 1.5), PLAIN); glow(k.x, k.y, k.z, 13 + Math.sin(t * 4 + k.ph) * 2, PICK[k.type][2], 0.6); }
      PLAIN.tint = '#fff'; PLAIN.emis = 0.15;
      for (const s of F.scans) if (!s.ent) { G3.draw(SM_.relay, G3.at(s.x, s.y, s.z, t * 0.2 + s.ph, 0, 0, 1.4), PLAIN); glow(s.x, s.y + 15, s.z, s.done ? 6 : 9 + Math.sin(t * 3 + s.ph) * 3, s.done ? GC.green : GC.tithe, 0.8); if (s.inside && !s.done) ringFx(s.x, s.y, s.z, 20 + s.prog * 30, 3, GC.gold, 0.7); }
      for (const q of F.pods) if (!q.saved) { G3.draw(SM_.pod, G3.at(q.x, q.y, q.z, t * 0.5 + q.ph, Math.sin(t * 0.4 + q.ph) * 0.5, t * 0.3, 2), PLAIN); glow(q.x, q.y, q.z, 9, GC.gold, Math.sin(t * 5 + q.ph) > 0.2 ? 0.9 : 0.15); }
      for (const w of F.wps) { glow(w.x, w.y, w.z, 26 + Math.sin(t * 3) * 5, GC.gold, 0.6); ringFx(w.x, w.y, w.z, 60 + Math.sin(t * 2) * 8, 5, GC.gold, 0.4); }
      for (const q of F.chunks) { const k = 1 - q.t / q.life; G3.draw(SM_.debris[q.m], G3.at(q.x, q.y, q.z, q.a, q.b, q.a * 0.7, q.size * Math.min(1, k * 3)), PLAIN); }
      // light
      for (const s of F.ships) if (s.alive && s.shF > 0 && s.shMax > 0) {
        const sx = s.r * 1.45, sy = s.r * 1.05, sz = s.r * 1.3;
        SHELL_O.tint = s.team ? '#ff6a4a' : '#6fd6ff'; SHELL_O.alpha = Math.min(1, s.shF / 0.3) * 0.9; shellAt(s.x, s.y, s.z, s.a, sx, sy, sz);
        G3.drawWith(SHIELD, SM_.shell, G3.at(s.x, s.y, s.z, s.a, 0, 0, sx, sy, sz), SHELL_O);
      }
      for (const cp of F.caps) if (cp.shF > 0) {
        const sx = cp.r * 0.95, sy = cp.r * 0.42, sz = cp.r * 0.55;
        const ca = Math.cos(cp.a), sa = Math.sin(cp.a), ex = eye[0] - cp.x, ez = eye[2] - cp.z, kx = (ex * ca + ez * sa) / sx, ky = (eye[1] - cp.y) / sy, kz = (ez * ca - ex * sa) / sz, kin = clamp((Math.hypot(kx, ky, kz) - 0.85) / 0.5, 0.12, 1);
        SHELL_O.tint = '#ff5a40'; SHELL_O.alpha = Math.min(1, cp.shF / 0.4) * 0.32 * kin; shellAt(cp.x, cp.y, cp.z, cp.a, sx, sy, sz);
        G3.drawWith(SHIELD, SM_.bubble, G3.at(cp.x, cp.y, cp.z, cp.a, 0, 0, sx, sy, sz), SHELL_O);
      }
      if (flight || g.mode === 'menu') {
        const vx = p.alive ? p.vx : 0, vy = p.alive ? p.vy : 0, vz = p.alive ? p.vz : 0, k = p.alive ? 0.045 + (p.boosting ? 0.05 : 0) : 0;
        for (const d of DUST) {
          const x = eye[0] + ((d[0] - eye[0]) % 520 + 520) % 520 - 260, y = eye[1] + ((d[1] - eye[1]) % 520 + 520) % 520 - 260, z = eye[2] + ((d[2] - eye[2]) % 520 + 520) % 520 - 260;
          if (k > 0) streak(x, y, z, x - vx * k, y - vy * k, z - vz * k, 0.35 * d[3], GC.dust, 0.5, 0); else glow(x, y, z, 0.8 * d[3], GC.dust, 0.5);
        }
      }
      for (const b of F.bolts) streak(b.x - b.vx * 0.034, b.y - b.vy * 0.034, b.z - b.vz * 0.034, b.x, b.y, b.z, 0.95 * b.w, b.gc, 0.25, 1);
      for (const q of F.fx) {
        const k = 1 - q.t / q.life, s = q.size + q.grow * q.t;
        if (q.streak) streak(q.x, q.y, q.z, q.x - q.vx * 0.05, q.y - q.vy * 0.05, q.z - q.vz * 0.05, s * 0.5, q.gc, k, 0); else glow(q.x, q.y, q.z, s, q.gc, k);
      }
      for (const q of F.rings) { const k = q.t / q.life; ringFx(q.x, q.y, q.z, q.r1 * (1 - (1 - k) * (1 - k)), q.r1 * 0.12 * (1 - k) + 1, q.gc, (1 - k) * 0.8); }
      for (const q of F.lances) { const k = 1 - q.t / 0.22; streak(q.x0, q.y0, q.z0, q.x1, q.y1, q.z1, 2.2 + q.k * 3, GC.lance, k, k); streak(q.x0, q.y0, q.z0, q.x1, q.y1, q.z1, 0.9, GC.white, k, k); glow(q.x1, q.y1, q.z1, 16 * k + 4, GC.lance, k); }
      if (flight && p.alive && p.charge > 0) { basis(p.a, p.p, p.roll); local(p, p.mdl.lance || p.mdl.guns[0], T3); glow(T3[0], T3[1], T3[2], 1.5 + p.charge * 4 + Math.sin(t * 50) * 0.5, GC.lance, 0.5 + p.charge * 0.5); }
      if (g.mode === 'arena') for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, y = Math.sin(i * 2.4) * 260; glow(Math.cos(a) * g.bounds, y, Math.sin(a) * g.bounds, 26, GC.green, 0.5 + Math.sin(t * 2 + i) * 0.2); }
      for (const cp of F.caps) if (cp.cls === 'gate') { for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + t * 0.5, d = 60 + Math.sin(t * 1.3 + i) * 30; capPoint(cp, 0, Math.sin(a) * d, Math.cos(a) * d, T3); glow(T3[0], T3[1], T3[2], 30, GC.flux, 0.22); } capPoint(cp, 0, 0, 0, T3); glow(T3[0], T3[1], T3[2], 120, GC.blue, 0.3 + Math.sin(t * 2) * 0.05); }
      batch.data = BV.subarray(0, bn); batch.n = bn / 7;
      if (bn && !G3.drawWith(GLOW, batch, null, BATCH_O)) G3.draw(batch, null, { add: true, emis: 1 });
      G3.blit(c);
      return true;
    }
    const HS = { x: 0, y: 0, z: 0 };

    /* ---------- drawing: the instruments ---------- */
    const KEYS = { A: 'SPACE', B: 'X', X: 'C', Y: 'V', LB: 'Q', RB: 'E', LT: 'R', RT: 'T', UP: '1', DOWN: '2', LEFT: '3', RIGHT: '4', R3: 'H', LS: 'ARROWS' };
    const PADS = { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', UP: '\u25b2', DOWN: '\u25bc', LEFT: '\u25c0', RIGHT: '\u25b6', R3: 'RS', LS: 'LS' };
    const usesKeys = () => !!(AG.settings && AG.settings.prompts === 'keys');
    function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r); c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r); c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r); c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath(); }
    function panel(c, x, y, w, h, a) { rr(c, x, y, w, h, 12); c.fillStyle = a ? 'rgba(6,10,20,' + a + ')' : C.panel; c.fill(); c.strokeStyle = C.line; c.lineWidth = 1.5; c.stroke(); }
    /* a button cap and its label; returns the x after it */
    function prompt(c, x, y, k, label, col) {
      const s = (usesKeys() ? KEYS : PADS)[k] || k;
      gfx.text(c, '', 0, 0, 20, '#fff', 'left', 'ui', 700);
      const w = Math.max(34, c.measureText(s).width + 20);
      rr(c, x, y - 17, w, 34, 17); c.fillStyle = 'rgba(190,225,245,0.14)'; c.fill(); c.strokeStyle = col || 'rgba(200,230,245,0.7)'; c.lineWidth = 1.5; c.stroke();
      gfx.text(c, s, x + w / 2, y + 1, 20, '#fff', 'center', 'ui', 700);
      if (!label) return x + w + 14;
      gfx.text(c, label, x + w + 12, y + 1, 24, col || C.hud, 'left', 'ui', 600);
      return x + w + 12 + c.measureText(label).width + 34;
    }
    const wraps = new Map();
    function wrap(c, str, size, maxW, weight) {
      const key = size + '|' + maxW + '|' + str;
      let L = wraps.get(key);
      if (L) return L;
      gfx.text(c, '', 0, 0, size, '#fff', 'left', 'ui', weight || 500);
      L = []; let line = '';
      for (const w of str.split(' ')) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { L.push(line); line = w; } else line = t; }
      if (line) L.push(line);
      if (wraps.size > 400) wraps.clear();
      wraps.set(key, L);
      return L;
    }
    const clock = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60); };
    function bar(c, x, y, w, h, k, col) { c.fillStyle = 'rgba(200,225,240,0.14)'; c.fillRect(x, y, w, h); c.fillStyle = col; c.fillRect(x, y, w * clamp(k, 0, 1), h); }
    function corners(c, x, y, s, col, lw) {
      const k = s * 0.38;
      c.strokeStyle = col; c.lineWidth = lw; c.beginPath();
      c.moveTo(x - s, y - s + k); c.lineTo(x - s, y - s); c.lineTo(x - s + k, y - s);
      c.moveTo(x + s - k, y - s); c.lineTo(x + s, y - s); c.lineTo(x + s, y - s + k);
      c.moveTo(x + s, y + s - k); c.lineTo(x + s, y + s); c.lineTo(x + s - k, y + s);
      c.moveTo(x - s + k, y + s); c.lineTo(x - s, y + s); c.lineTo(x - s, y + s - k);
      c.stroke();
    }
    function diamond(c, x, y, s) { c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y); c.lineTo(x, y + s); c.lineTo(x - s, y); c.closePath(); }
    /* where something off screen lies: an arrow on an oval around the middle of the view */
    function arrow(c, e, col, label) {
      const dx = e.x - eye[0], dy = e.y - eye[1], dz = e.z - eye[2];
      const a = Math.atan2(-(dx * UX + dy * UY + dz * UZ), dx * RX + dy * RY + dz * RZ), ca = Math.cos(a), sa = Math.sin(a), x = W / 2 + ca * 640, y = H / 2 + sa * 390;
      c.save(); c.translate(x, y); c.rotate(a);
      c.beginPath(); c.moveTo(20, 0); c.lineTo(-10, -13); c.lineTo(-3, 0); c.lineTo(-10, 13); c.closePath(); c.fillStyle = col; c.fill();
      c.restore();
      if (label) gfx.text(c, label, x - ca * 34, y - sa * 30, 20, col, 'center', 'ui', 700);
    }
    const onScreen = q => q.vis && q.x > 70 && q.x < W - 70 && q.y > 60 && q.y < H - 60;
    const distText = d => (d >= 1000 ? (d / 1000).toFixed(1) + 'k' : Math.round(d) + '');
    let vign = null;

    function comms2d(c, cy, wide) {
      const l = comms.cur;
      if (!l) return;
      const who = WHO[l[1]] || WHO.command, w = wide || 900, L = wrap(c, l[2], 28, w - 70), h = 58 + L.length * 36, x = W / 2 - w / 2, y = cy - h, a = clamp(comms.t * 5, 0, 1);
      c.globalAlpha = a;
      panel(c, x, y, w, h, 0.78);
      c.fillStyle = who[1]; c.fillRect(x, y + 14, 4, h - 28);
      gfx.text(c, who[0], x + 30, y + 28, 21, who[1], 'left', 'ui', 700);
      // a little waveform that moves while the line plays
      for (let i = 0; i < 9; i++) { const k = comms.t < comms.dur ? 3 + Math.abs(Math.sin(g.t * (7 + i * 1.7) + i)) * 13 : 3; c.fillStyle = who[1]; c.globalAlpha = a * 0.7; c.fillRect(x + w - 40 - i * 7, y + 28 - k / 2, 3, k); }
      c.globalAlpha = a;
      for (let i = 0; i < L.length; i++) gfx.text(c, L[i], x + 30, y + 64 + i * 36, 28, '#eef6fb', 'left', 'ui', 500);
      c.globalAlpha = 1;
    }
    function bannerDraw(c) {
      if (g.bannerT > 3.8 || !g.banner) return;
      const t = g.bannerT, a = clamp(t * 3, 0, 1) * clamp((3.8 - t) * 1.6, 0, 1), sl = (1 - clamp(t * 2.4, 0, 1)) * 60;
      c.globalAlpha = a;
      const wd = 520 + Math.min(1, t * 2) * 120;
      const gr = c.createLinearGradient(W / 2 - wd, 0, W / 2 + wd, 0); gr.addColorStop(0, 'rgba(6,10,20,0)'); gr.addColorStop(0.5, 'rgba(6,10,20,0.62)'); gr.addColorStop(1, 'rgba(6,10,20,0)');
      c.fillStyle = gr; c.fillRect(W / 2 - wd, 236, wd * 2, g.bannerSub ? 132 : 92);
      c.fillStyle = g.bannerC; c.fillRect(W / 2 - 70, 242, 140, 2);
      gfx.text(c, g.banner, W / 2 - sl, 290, 52, '#fff', 'center', 'display', 700);
      if (g.bannerSub) gfx.text(c, g.bannerSub, W / 2 + sl, 342, 26, g.bannerC, 'center', 'ui', 600);
      c.globalAlpha = 1;
    }

    function marks(c) {
      const t = g.t, f = focus(), tg = p.tgt;
      let lastFx = -999, lastFy = -999;
      // every hostile in sensor range gets a small mark, so far ships can be found against the sky
      for (const s of F.ships) {
        if (!s.alive || s === p) continue;
        const d = dist(s, p);
        if (d > g.sense) continue;
        G3.project(s.x, s.y, s.z, PT);
        if (!onScreen(PT) || s === tg) continue;
        if (s.team === 1) { diamond(c, PT.x, PT.y, d > 500 ? 7 : 10); c.strokeStyle = s.ace ? '#e6dcff' : C.foe; c.lineWidth = 2; c.globalAlpha = s.leave ? 0.35 : 0.85; c.stroke(); c.globalAlpha = 1; }
        else if (!AG.demo) { c.strokeStyle = C.friend; c.lineWidth = 2; c.globalAlpha = 0.8; c.beginPath(); c.moveTo(PT.x - 9, PT.y - 16); c.lineTo(PT.x, PT.y - 24); c.lineTo(PT.x + 9, PT.y - 16); c.stroke(); if (d < 900 && Math.hypot(PT.x - lastFx, PT.y - lastFy) > 70) { gfx.text(c, s.name, PT.x, PT.y - 38, 18, C.friend, 'center', 'ui', 600); lastFx = PT.x; lastFy = PT.y; } c.globalAlpha = 1; }
      }
      for (const m of F.msl) if (m.alive && m.torp && m.team === 1 && m !== tg && dist(m, p) < g.sense) {
        G3.project(m.x, m.y, m.z, PT);
        if (onScreen(PT)) { const s = 11; c.beginPath(); c.moveTo(PT.x, PT.y - s); c.lineTo(PT.x + s, PT.y + s * 0.8); c.lineTo(PT.x - s, PT.y + s * 0.8); c.closePath(); c.strokeStyle = Math.sin(t * 16) > 0 ? '#fff' : C.foe; c.lineWidth = 2.5; c.stroke(); }
      }
      for (const m of F.mines) if (m.alive && dist(m, p) < Math.min(g.sense, 700)) {
        G3.project(m.x, m.y, m.z, PT);
        if (onScreen(PT)) { c.beginPath(); c.arc(PT.x, PT.y, m.awake ? 16 : 11, 0, TAU); c.strokeStyle = m.awake && Math.sin(t * 20) > 0 ? '#fff' : C.warn; c.lineWidth = 2; c.globalAlpha = 0.85; c.stroke(); c.globalAlpha = 1; }
      }
      if (AG.demo) return;
      for (const cp of F.caps) {
        if (!cp.alive || cp.dying > 0 || !(cp.asset || (cp.team === 1 && cp.r > 60)) || dist(cp, p) > g.sense * 2) continue;
        if (tg && (tg === cp || tg.cap === cp)) continue;
        if (f && f !== tg && (f === cp || f.cap === cp) && dist(cp, p) < 1500) continue;
        G3.project(cp.x, cp.y + cp.H.R * 0.16, cp.z, PT);
        if (!onScreen(PT)) continue;
        const col = cp.team ? C.foe : C.friend;
        c.globalAlpha = 0.9;
        gfx.text(c, cp.name, PT.x, PT.y - 22, 19, col, 'center', 'ui', 700);
        bar(c, PT.x - 44, PT.y - 9, 88, 5, cp.hp / cp.hpMax, cp.team ? C.foe : cp.hp < cp.hpMax * 0.35 ? C.warn : C.friend);
        if (cp.team === 1 && cp.shielded) gfx.text(c, 'SHIELDED', PT.x, PT.y + 10, 16, '#ff9a8a', 'center', 'ui', 700);
        c.globalAlpha = 1;
      }
      for (const s of F.scans) {
        if (s.done || dist(s, p) > Math.max(g.sense, 900)) continue;
        G3.project(s.x, s.y, s.z, PT);
        if (!onScreen(PT)) continue;
        c.strokeStyle = 'rgba(255,209,102,0.35)'; c.lineWidth = 4; c.beginPath(); c.arc(PT.x, PT.y, 34, 0, TAU); c.stroke();
        if (s.prog > 0) { c.strokeStyle = C.obj; c.beginPath(); c.arc(PT.x, PT.y, 34, -PI / 2, -PI / 2 + s.prog * TAU); c.stroke(); gfx.text(c, s.inside ? 'SCANNING' : 'OUT OF RANGE', PT.x, PT.y + 56, 18, C.obj, 'center', 'ui', 700); }
      }
      for (const k of F.picks) {
        const d = dist(k, p); if (d > 2200) continue;
        G3.project(k.x, k.y, k.z, PT); if (!onScreen(PT)) continue;
        const col = PICK[k.type][1]; c.globalAlpha = 0.85; c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.arc(PT.x, PT.y, 15, 0, TAU); c.stroke();
        gfx.text(c, PICKNAME[k.type] + '  ' + distText(d), PT.x, PT.y + 34, 16, col, 'center', 'ui', 700); c.globalAlpha = 1;
      }
      for (const q of F.pods) if (!q.saved && dist(q, p) < 1600) { G3.project(q.x, q.y, q.z, PT); if (onScreen(PT)) { c.strokeStyle = C.obj; c.lineWidth = 1.5; c.globalAlpha = 0.7; c.strokeRect(PT.x - 7, PT.y - 7, 14, 14); c.globalAlpha = 1; } }
      // the objective, when it is not the thing being shot at
      if (f && f !== tg) {
        G3.project(f.x, f.y, f.z, PT);
        const d = dist(f, p), col = C.obj, lab = f.wp ? f.label : f.label || f.name || '';
        if (onScreen(PT)) {
          const s = 20 + Math.sin(t * 4) * 2;
          diamond(c, PT.x, PT.y, s); c.strokeStyle = col; c.lineWidth = 2.5; c.stroke();
          gfx.text(c, lab + '  ' + distText(d), PT.x, PT.y + s + 22, 20, col, 'center', 'ui', 700);
        } else if (!(tg && tg.cap && tg.cap === f.cap)) arrow(c, f, col, distText(d));
      }
      // the target: brackets, name and range, shield and hull, lead and lock
      if (tg) {
        G3.project(tg.x, tg.y, tg.z, PT);
        const d = dist(tg, p), col = f === tg ? C.obj : C.foe;
        if (onScreen(PT)) {
          const s = clamp(PT.s * tg.r * 1.25, 24, 150), x = PT.x, y = PT.y;
          corners(c, x, y, s, col, 3);
          gfx.text(c, tg.name, x, y - s - 32, 21, '#fff', 'center', 'ui', 700);
          gfx.text(c, distText(d), x, y - s - 12, 18, col, 'center', 'ui', 600);
          if (tg.shMax > 0) bar(c, x - s, y + s + 9, s * 2, 4, tg.sh / tg.shMax, C.shield);
          bar(c, x - s, y + s + (tg.shMax > 0 ? 16 : 9), s * 2, 5, tg.hp / tg.hpMax, tg.hp < tg.hpMax * 0.35 ? C.foe : C.hull);
          if (tg.tk === 'part' && tg.prot && tg.cap.shielded) gfx.text(c, 'SHIELDED', x, y + s + 34, 17, '#ff9a8a', 'center', 'ui', 700);
          if (p.lock > 0) {
            const k = 1 - p.lock, q = s + 10 + k * 70, on = p.locked;
            c.strokeStyle = on ? '#fff' : C.warn; c.lineWidth = on ? 3.5 : 2.5;
            c.save(); c.translate(x, y); c.rotate(on ? PI / 4 : PI / 4 + k * 2.2);
            c.beginPath();
            for (let i = 0; i < 4; i++) { const a = i * PI / 2, ca = Math.cos(a), sa = Math.sin(a); c.moveTo(ca * q - sa * 12, sa * q + ca * 12); c.lineTo(ca * (q + 10), sa * (q + 10)); c.lineTo(ca * q + sa * 12, sa * q - ca * 12); }
            c.stroke(); c.restore();
            if (on && Math.sin(t * 18) > -0.4) gfx.text(c, 'LOCK', x + s + 16, y, 20, '#fff', 'left', 'ui', 700);
          }
          const Wp = PRIM[p.C.prim[p.wi]];
          if (Wp.spd && d < 1100 && tg.tk !== 'part') {
            lead(p, tg, Wp.spd); G3.project(LP[0], LP[1], LP[2], PT2);
            if (PT2.vis && Math.hypot(PT2.x - x, PT2.y - y) > 9) {
              c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(PT2.x, PT2.y); c.stroke();
              c.strokeStyle = p.aim === tg ? '#fff' : C.amber; c.lineWidth = 2.5; c.beginPath(); c.arc(PT2.x, PT2.y, 11, 0, TAU); c.stroke();
              c.beginPath(); c.moveTo(PT2.x - 4, PT2.y); c.lineTo(PT2.x + 4, PT2.y); c.moveTo(PT2.x, PT2.y - 4); c.lineTo(PT2.x, PT2.y + 4); c.stroke();
            }
          }
        } else arrow(c, tg, col, distText(d));
      }
    }
    function reticle(c) {
      G3.project(p.x + p.fx * 600, p.y + p.fy * 600, p.z + p.fz * 600, PT);
      if (!PT.vis) return;
      const x = PT.x, y = PT.y, hot = !!p.aim, col = hot ? C.amber : C.hud;
      c.strokeStyle = col; c.lineWidth = 2; c.globalAlpha = AG.demo ? 0.45 : 0.9;
      c.beginPath(); c.arc(x, y, 26, 0, TAU); c.stroke();
      c.beginPath(); c.moveTo(x - 44, y); c.lineTo(x - 30, y); c.moveTo(x + 30, y); c.lineTo(x + 44, y); c.moveTo(x, y - 44); c.lineTo(x, y - 30); c.moveTo(x, y + 30); c.lineTo(x, y + 44); c.stroke();
      c.fillStyle = col; c.fillRect(x - 1.5, y - 1.5, 3, 3);
      if (hot) { G3.project(p.ax, p.ay, p.az, PT2); if (PT2.vis) { diamond(c, PT2.x, PT2.y, 7); c.fillStyle = '#fff'; c.fill(); } }
      if (p.charge > 0) { c.strokeStyle = '#c9b6ff'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 34, -PI / 2, -PI / 2 + p.charge * TAU); c.stroke(); }
      c.globalAlpha = 1;
    }
    function radar(c) {
      const cx = 262, cy = 900, rx = 170, ry = 72, range = Math.min(1700, g.sense), k = rx / range, t = g.t;
      panel(c, 60, 792, 404, 232);
      c.strokeStyle = 'rgba(160,215,240,0.5)'; c.lineWidth = 1.5;
      c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, TAU); c.stroke();
      c.strokeStyle = 'rgba(160,215,240,0.2)';
      c.beginPath(); c.ellipse(cx, cy, rx * 0.5, ry * 0.5, 0, 0, TAU); c.stroke();
      c.beginPath(); c.moveTo(cx - rx, cy); c.lineTo(cx + rx, cy); c.moveTo(cx, cy - ry); c.lineTo(cx, cy + ry); c.stroke();
      // the view ahead
      c.fillStyle = 'rgba(160,215,240,0.07)'; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx - rx * 0.56, cy - ry * 0.83); c.ellipse(cx, cy, rx, ry, 0, -PI / 2 - 0.6, -PI / 2 + 0.6); c.closePath(); c.fill();
      const ca = Math.cos(p.a), sa = Math.sin(p.a), f = focus();
      const blip = (e, col, size, sq) => {
        const dx = e.x - p.x, dz = e.z - p.z, dy = e.y - p.y;
        let fw = dx * ca + dz * sa, rt = -dx * sa + dz * ca, d = Math.hypot(fw, rt), rim = false;
        if (d > range) { fw *= range / d; rt *= range / d; rim = true; }
        const bx = cx + rt * k, by = cy - fw * k * ry / rx, h = rim ? 0 : clamp(dy * k * 0.9, -46, 46);
        c.globalAlpha = rim ? 0.45 : 1;
        if (h > 2 || h < -2) { c.strokeStyle = col; c.lineWidth = 1; c.globalAlpha *= 0.6; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx, by - h); c.stroke(); c.fillStyle = col; c.fillRect(bx - 1.5, by - 1, 3, 2); c.globalAlpha = rim ? 0.45 : 1; }
        c.fillStyle = col;
        if (sq) c.fillRect(bx - size, by - h - size * 0.6, size * 2, size * 1.2); else { c.beginPath(); c.arc(bx, by - h, size, 0, TAU); c.fill(); }
        if (e === p.tgt) { c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(bx, by - h, size + 4, 0, TAU); c.stroke(); }
        if (e === f) { c.strokeStyle = C.obj; c.lineWidth = 1.5; c.beginPath(); c.arc(bx, by - h, size + 7 + Math.sin(t * 5), 0, TAU); c.stroke(); }
      };
      for (const cp of F.caps) if (cp.alive && dist(cp, p) < g.sense * 2) blip(cp, cp.team ? '#c8463a' : '#58c79a', cp.r > 200 ? 8 : cp.r > 60 ? 6 : 4, true);
      for (const s of F.scans) if (!s.done && !s.ent && dist(s, p) < Math.max(g.sense, 900)) blip(s, C.obj, 3, true);
      for (const w of F.wps) blip(w, C.obj, 3, true);
      for (const q of F.pods) if (!q.saved) blip(q, '#ffe2a0', 2, false);
      for (const m of F.mines) if (m.alive && dist(m, p) < g.sense) blip(m, C.warn, 2, false);
      for (const k2 of F.picks) blip(k2, '#ffffff', 2, true);
      for (const s of F.ships) if (s.alive && s !== p && dist(s, p) < g.sense) blip(s, s.team ? (s.ace ? '#e6dcff' : C.foe) : C.friend, s.ace ? 4.5 : 3.5, false);
      for (const m of F.msl) if (m.alive && m.team === 1 && dist(m, p) < g.sense) blip(m, Math.sin(t * 18) > 0 ? '#fff' : C.foe, 2.5, false);
      c.globalAlpha = 1;
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(cx, cy - 7); c.lineTo(cx + 5, cy + 5); c.lineTo(cx - 5, cy + 5); c.closePath(); c.fill();
      gfx.text(c, 'SCOPE ' + distText(range), 80, 814, 18, C.dim, 'left', 'ui', 600);
      if (g.sense < 1e6) gfx.text(c, 'SENSORS DEGRADED', 444, 814, 18, Math.sin(t * 4) > 0 ? C.warn : C.dim, 'right', 'ui', 700);
      // the wing, stacked above the scope
      let y = 770;
      for (const s of F.ships) if (s.wing && s.alive) { gfx.text(c, s.name, 80, y, 19, C.friend, 'left', 'ui', 700); bar(c, 162, y - 7, 70, 5, s.sh / s.shMax, C.shield); bar(c, 162, y + 1, 70, 5, s.hp / s.hpMax, s.hp < s.hpMax * 0.4 ? C.warn : C.friend); y -= 26; }
      if (g.wingStart && y < 770 && !usesKeys()) gfx.text(c, p.order ? 'ATTACKING YOUR TARGET' : 'COVERING YOU', 250, 770, 16, C.dim, 'left', 'ui', 600);
    }
    function gauges(c) {
      const cx = W / 2, cy = 575, r = 270, sp = 0.5, t = g.t;
      const shK = p.sh / p.shMax, huK = p.hp / p.hpMax, low = huK < 0.3;
      c.lineCap = 'butt';
      c.setLineDash([13, 4]);
      c.lineWidth = 9;
      c.strokeStyle = 'rgba(190,225,245,0.14)';
      c.beginPath(); c.arc(cx, cy, r, PI - sp, PI + sp); c.stroke();
      c.beginPath(); c.arc(cx, cy, r, -sp, sp); c.stroke();
      c.strokeStyle = p.shF > 0 || shK <= 0 ? '#ffffff' : C.shield; c.globalAlpha = shK <= 0 ? 0.3 + Math.abs(Math.sin(t * 7)) * 0.4 : 1;
      if (shK > 0) { c.beginPath(); c.arc(cx, cy, r, PI - sp, PI - sp + sp * 2 * shK); c.stroke(); }
      c.globalAlpha = 1;
      c.strokeStyle = p.hurtT > 0 ? '#ffffff' : low ? (Math.sin(t * 9) > 0 ? C.foe : '#ff9a7a') : C.hull;
      if (huK > 0) { c.beginPath(); c.arc(cx, cy, r, sp, sp - sp * 2 * huK, true); c.stroke(); }
      c.setLineDash([]);
      // inside them: boost on the left, throttle on the right
      c.lineWidth = 3;
      c.strokeStyle = 'rgba(190,225,245,0.14)';
      c.beginPath(); c.arc(cx, cy, r - 15, PI - sp, PI + sp); c.stroke();
      c.beginPath(); c.arc(cx, cy, r - 15, -sp, sp); c.stroke();
      c.strokeStyle = p.boostLock ? C.warn : p.boosting ? '#fff' : '#c9c2ff';
      if (p.boost > 0.01) { c.beginPath(); c.arc(cx, cy, r - 15, PI - sp, PI - sp + sp * 2 * p.boost); c.stroke(); }
      const thK = clamp(p.spd / (p.C.spd * 1.75), 0, 1);
      c.strokeStyle = p.boosting ? '#fff' : 'rgba(190,230,245,0.85)';
      c.beginPath(); c.arc(cx, cy, r - 15, sp, sp - sp * 2 * thK, true); c.stroke();
      const lx = cx - Math.cos(sp) * r, ly = cy + Math.sin(sp) * r + 26, rx2 = cx + Math.cos(sp) * r;
      gfx.text(c, 'SHIELD', lx - 4, ly, 17, C.dim, 'right', 'ui', 600); gfx.text(c, Math.round(shK * 100) + '', lx + 4, ly, 24, shK > 0 ? C.shield : C.foe, 'left', 'ui', 700);
      gfx.text(c, Math.round(huK * 100) + '', rx2 - 4, ly, 24, low ? C.foe : C.hull, 'right', 'ui', 700); gfx.text(c, 'HULL', rx2 + 4, ly, 17, C.dim, 'left', 'ui', 600);
      gfx.text(c, 'BOOST', lx + 2, ly + 26, 15, p.boostLock ? C.warn : C.dim, 'center', 'ui', 600);
      gfx.text(c, Math.round(p.spd) + ' M/S', rx2 - 2, ly + 26, 15, C.dim, 'center', 'ui', 600);
    }
    function weapons(c) {
      const Cf = p.C, x = 1456, y = 880, w = 404, Wp = PRIM[Cf.prim[p.wi]], sid = Cf.sec[p.si][0], S = SEC[sid], n = p.ammo[p.si], max = Cf.sec[p.si][1];
      panel(c, x, y, w, 144);
      gfx.text(c, 'GUNS', x + 22, y + 30, 16, C.dim, 'left', 'ui', 600);
      gfx.text(c, Wp.name, x + 84, y + 31, 25, '#fff', 'left', 'ui', 700);
      if (Cf.prim.length > 1) prompt(c, x + w - 70, y + 30, 'RB', '');
      if (Wp === PRIM.flux && g.flux > 1) for (let i = 0; i < g.flux; i++) { c.fillStyle = C.amber; c.fillRect(x + 84 + i * 12, y + 50, 8, 4); }
      if (Wp.charge) bar(c, x + 84, y + 50, 180, 5, p.charge, '#c9b6ff');
      c.fillStyle = C.line; c.fillRect(x + 22, y + 66, w - 44, 1);
      gfx.text(c, 'ORDNANCE', x + 22, y + 92, 16, C.dim, 'left', 'ui', 600);
      gfx.text(c, S.name, x + 122, y + 93, 25, n > 0 ? '#fff' : C.foe, 'left', 'ui', 700);
      prompt(c, x + w - 70, y + 92, 'X', '', p.locked ? '#fff' : undefined);
      for (let i = 0; i < max; i++) { c.fillStyle = i < n ? (p.locked ? '#fff' : S === SEC.stasis ? '#c9c2ff' : C.amber) : 'rgba(200,225,240,0.16)'; c.fillRect(x + 122 + i * 15, y + 113, 10, 13); }
      if (Cf.sec.length > 1) gfx.text(c, (usesKeys() ? '4' : 'D-PAD \u25b6') + ' NEXT', x + w - 22, y + 122, 13, C.dim, 'right', 'ui', 600);
    }
    function tracker(c) {
      const M = g.M, x = 64;
      let y = 62;
      if (g.mode === 'arena') {
        gfx.text(c, 'VIGIL', x, y, 20, C.amber, 'left', 'ui', 700);
        gfx.text(c, 'WAVE ' + Math.max(1, g.wave), x, y + 44, 50, '#fff', 'left', 'display', 700);
        gfx.text(c, AG.u.fmt(Math.floor(g.score)), x, y + 96, 34, C.gold, 'left', 'ui', 700);
        const rk = rankOf(g.score), ni = RANKS.indexOf(rk) + 1;
        gfx.text(c, rk[1] + (ni < RANKS.length ? '  \u2192  ' + RANKS[ni][1] + ' AT ' + AG.u.fmt(RANKS[ni][0]) : ''), x, y + 132, 19, C.dim, 'left', 'ui', 600);
        if (g.mult > 1) { gfx.text(c, 'x' + g.mult, x + 300, y + 96, 34, C.obj, 'left', 'ui', 700); bar(c, x + 300, y + 118, 70, 4, g.multT / 20, C.obj); }
        gfx.text(c, 'BEST WAVE ' + save.arena.wave, x, y + 160, 17, C.dim, 'left', 'ui', 600);
        return;
      }
      gfx.text(c, 'MISSION ' + M.n + ' \u00b7 ' + M.type, x, y, 19, C.amber, 'left', 'ui', 700);
      y += 36;
      for (const o of g.objs) {
        if (o.state && o.t > 5) continue;
        const col = o.state === 1 ? C.friend : o.state === 2 ? C.foe : '#fff', a = o.state ? clamp(5 - o.t, 0, 1) : clamp(o.t * 2, 0.0, 1);
        c.globalAlpha = a;
        c.strokeStyle = col; c.lineWidth = 2; c.strokeRect(x + 1, y - 8, 15, 15);
        if (o.state === 1) { c.fillStyle = col; c.fillRect(x + 4.5, y - 4.5, 8, 8); } else if (o.state === 2) { c.beginPath(); c.moveTo(x + 4, y - 5); c.lineTo(x + 13, y + 4); c.moveTo(x + 13, y - 5); c.lineTo(x + 4, y + 4); c.stroke(); }
        gfx.text(c, o.text, x + 30, y, 26, col, 'left', 'ui', 600);
        y += 30;
        if (o.prog && !o.state) { gfx.text(c, o.prog(), x + 30, y, 21, C.obj, 'left', 'ui', 600); y += 28; }
        y += 6; c.globalAlpha = 1;
      }
      for (const b of g.bonus) { diamond(c, x + 8, y, 6); c.strokeStyle = C.dim; c.lineWidth = 1.5; c.stroke(); gfx.text(c, 'BONUS  ' + b.text, x + 30, y, 19, C.dim, 'left', 'ui', 600); y += 26; }
      if (g.timer) {
        const tm = g.timer, hot = tm.t < 30;
        panel(c, W / 2 - 150, 40, 300, 74);
        gfx.text(c, tm.label, W / 2, 62, 17, hot ? C.foe : C.dim, 'center', 'ui', 700);
        gfx.text(c, clock(tm.t), W / 2, 92, 34, hot && Math.sin(g.t * 10) > 0 ? C.foe : '#fff', 'center', 'ui', 700);
      }
    }
    function targetPanel(c) {
      const tg = p.tgt;
      if (!tg) return;
      const x = 1500, y = 44, w = 360, part = tg.tk === 'part';
      panel(c, x, y, w, part ? 138 : 116);
      gfx.text(c, 'TARGET', x + 22, y + 24, 16, C.dim, 'left', 'ui', 600);
      gfx.text(c, distText(dist(tg, p)), x + w - 22, y + 24, 20, C.hud, 'right', 'ui', 700);
      gfx.text(c, tg.name, x + 22, y + 56, 28, '#fff', 'left', 'ui', 700);
      let yy = y + 82;
      if (part) { gfx.text(c, tg.cap.name + (tg.prot && tg.cap.shielded ? ' \u00b7 SHIELDED' : ''), x + 22, yy, 18, tg.prot && tg.cap.shielded ? '#ff9a8a' : C.dim, 'left', 'ui', 600); yy += 24; }
      else if (tg.K && tg.K.cls) { gfx.text(c, tg.K.cls.toUpperCase() + (tg.stun > 0 ? ' \u00b7 FROZEN' : ''), x + w - 22, y + 56, 17, tg.stun > 0 ? C.violet : C.dim, 'right', 'ui', 600); }
      if (tg.shMax > 0) { bar(c, x + 22, yy, w - 44, 5, tg.sh / tg.shMax, C.shield); yy += 9; }
      bar(c, x + 22, yy, w - 44, 7, tg.hp / tg.hpMax, tg.hp < tg.hpMax * 0.35 ? C.foe : C.hull);
    }
    function hud(c) {
      const t = g.t;
      if (!p.alive) { bannerDraw(c); if (!AG.demo) comms2d(c, 1010); return; }
      if (AG.demo) { marks(c); reticle(c); return; }
      // hurt: the edges of the canopy go red
      const low = p.hp < p.hpMax * 0.3, va = Math.max(p.hurtT * 1.6, low ? 0.25 + Math.sin(t * 5) * 0.1 : 0);
      if (va > 0.01) {
        if (!vign) vign = gfx.layer(240, 135, (q, w, h) => { const gr = q.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, w * 0.62); gr.addColorStop(0, 'rgba(255,60,40,0)'); gr.addColorStop(1, 'rgba(255,60,40,0.85)'); q.fillStyle = gr; q.fillRect(0, 0, w, h); });
        c.globalAlpha = clamp(va, 0, 0.7); c.drawImage(vign, 0, 0, W, H); c.globalAlpha = 1;
      }
      marks(c); reticle(c);
      if (p.dmgT > 0) { const a = p.dmgA - PI / 2; c.strokeStyle = C.foe; c.globalAlpha = clamp(p.dmgT * 1.4, 0, 0.9); c.lineWidth = 9; c.beginPath(); c.arc(W / 2, 575, 330, a - 0.24, a + 0.24); c.stroke(); c.globalAlpha = 1; }
      gauges(c); radar(c); weapons(c); tracker(c); targetPanel(c);
      if (p.mslWarn > 0 && Math.sin(t * 22) > -0.2) { gfx.text(c, 'MISSILE', W / 2, 770, 30, C.foe, 'center', 'ui', 700); prompt(c, W / 2 - 62, 812, 'LB', 'ROLL', C.foe); }
      else if (p.docked) gfx.text(c, p.hp < p.hpMax ? 'DOCKED \u00b7 REPAIRING' : 'DOCKED \u00b7 REARMING', W / 2, 780, 24, C.friend, 'center', 'ui', 700);
      else if (p.out > 0) gfx.text(c, 'TURNING BACK TO THE FIGHT', W / 2, 780, 24, C.warn, 'center', 'ui', 700);
      else if (p.stun > 0) gfx.text(c, 'CONTROLS FROZEN', W / 2, 780, 24, C.violet, 'center', 'ui', 700);
      for (let i = 0; i < g.notes.length; i++) { const n = g.notes[i]; c.globalAlpha = clamp(n.t * 6, 0, 1) * clamp((3.2 - n.t) * 2, 0, 1); gfx.text(c, n.text, 1860 - (1 - clamp(n.t * 6, 0, 1)) * 30, 236 + i * 32, 21, n.col, 'right', 'ui', 700); }
      c.globalAlpha = 1;
      if (g.ft < 14 && g.mode === 'mission' && g.M.n === 1 && !g.replay) {
        // first flight: the controls, once
        c.globalAlpha = clamp(g.ft - 1.5, 0, 1) * clamp(14 - g.ft, 0, 1);
        let x = 520; const y = 1046;
        x = prompt(c, x, y, 'LS', 'Fly'); x = prompt(c, x, y, 'A', 'Guns'); x = prompt(c, x, y, 'X', 'Missile'); x = prompt(c, x, y, 'B', 'Boost'); x = prompt(c, x, y, 'LB', 'Roll'); prompt(c, x, y, 'Y', 'Next target');
        c.globalAlpha = 1;
      }
      bannerDraw(c);
      comms2d(c, 1010);
    }

    /* ---------- the screens between flights ---------- */
    const NODE = {}, EDGES = [];
    for (const id of ORDER) { const M = MISSIONS[id]; NODE[id] = { id, x: 150 + M.col * 139, y: 478 + M.row * 100, col: M.col, row: M.row, end: false }; }
    for (const id in ENDINGS) NODE[id] = { id, x: 150 + 11 * 139 + 28, y: 478 + ENDINGS[id].row * 100, col: 11, row: ENDINGS[id].row, end: true };
    for (const id of ORDER) {
      const M = MISSIONS[id];
      if (typeof M.next === 'function') { EDGES.push([id, 'm10a', 0], [id, 'm10b', 1]); continue; }
      EDGES.push([id, M.next.win, 0]);
      if (M.next.fail !== M.next.win) EDGES.push([id, M.next.fail, 1]);
    }
    const OUTCOL = { win: '#ffd98a', partial: '#9fd0e8', fail: '#ff6a5a' }, MEDAL = ['NO COMMENDATION', 'EMBER', 'FLAME', 'BEACON'], NAV = { x: 0, y: 0, sx: 0, sy: 0, t: 0 };
    const REGION = { halden: 'Halden inner system', corsa: 'Corsa wreck field', brask: 'Brask orbit', shroud: 'The Shroud nebula', karst: 'Karst rocks', farstar: 'Farstar Light', vigil: 'Vigil range' };
    const music = id => { if (!AG.demo) AG.audio.music.play(id); };
    let menu = [], opts = [];
    function go(s) { g.screen = s; g.scrT = 0; g.inT = 0.3; g.sel = 0; }
    function nav(ctl, dt) {
      const sx = Math.abs(ctl.mx) > 0.55 ? Math.sign(ctl.mx) : 0, sy = Math.abs(ctl.my) > 0.55 ? Math.sign(ctl.my) : 0;
      NAV.x = NAV.y = 0; NAV.t -= dt;
      if (sx !== NAV.sx || sy !== NAV.sy) { NAV.sx = sx; NAV.sy = sy; NAV.t = 0.36; NAV.x = sx; NAV.y = sy; }
      else if ((sx || sy) && NAV.t <= 0) { NAV.t = 0.15; NAV.x = sx; NAV.y = sy; }
      if (ctl.hit.du) NAV.y = -1; if (ctl.hit.dd) NAV.y = 1; if (ctl.hit.dl) NAV.x = -1; if (ctl.hit.dr) NAV.x = 1;
    }
    const myCraft = () => { const c = CRAFT_BY[save.craft]; return c && unlocked(c) ? c : CRAFT[0]; };
    function buildMenu() {
      const camp = save.camp; menu = [];
      if (camp && !camp.end) menu.push(['cont', 'CONTINUE', 'Mission ' + MISSIONS[camp.at].n + ' \u00b7 ' + MISSIONS[camp.at].name + ' \u00b7 briefing over the radio']);
      else if (camp) menu.push(['ending', 'VIEW ENDING', ENDINGS[camp.end].name]);
      menu.push(['new', 'NEW CAMPAIGN', camp && !camp.end ? (g.confirmNew ? 'Press again to give up the campaign in progress' : 'Start again from First Light. Craft and ratings are kept') : 'Eighteen missions in three acts. Failure changes the road']);
      if (camp || Object.keys(save.best).length) menu.push(['map', 'STAR MAP', 'The campaign chart: roads taken, roads missed, missions to refly']);
      menu.push(['arena', 'VIGIL', 'Endless arena \u00b7 best wave ' + save.arena.wave + ' \u00b7 best score ' + AG.u.fmt(save.arena.score)]);
      menu.push(['hangar', 'HANGAR', myCraft().name + ' on the rail \u00b7 ' + CRAFT.filter(unlocked).length + ' of 5 craft']);
      menu.push(['inv', 'PITCH', save.invert ? 'Inverted: pull back to climb' : 'Normal: push up to climb']);
      menu.push(['cam', 'CAMERA', save.nose ? 'Nose camera' : 'Chase camera']);
      menu.push(['quit', 'END SESSION', 'Bank ' + AG.u.fmt(Math.floor(g.score)) + ' points and leave']);
    }
    function toTitle() { if (g.mode !== 'menu' || g.sky !== SKIES.halden || !F.caps.length) backdrop('halden'); go('title'); g.confirmNew = false; buildMenu(); music('farstar-brief'); }
    function toBrief(M, replay) {
      g.pend = { M, replay: !!replay, from: 'brief' };
      backdrop(M.sky); go('brief'); hush(); music('farstar-brief');
      say(M.brief, 1); if (M.intro && !replay) say(M.intro, 1);
    }
    function toHangar(M, replay, from) { g.pend = { M, replay: !!replay, from }; g.craftI = CRAFT.indexOf(myCraft()); go('hangar'); }
    function toEnding(id) {
      g.ending = id; hush();
      backdrop(id === 'end-victory' ? 'farstar' : id === 'end-stalemate' ? 'halden' : id === 'end-exile' ? 'shroud' : 'karst', id === 'end-defeat' || id === 'end-exile');
      go('ending'); g.inT = 1.6; music(id === 'end-victory' ? ID : 'farstar-brief'); say(ENDINGS[id].line, 1);
    }
    function start(M, replay, voice) {
      g.replay = !!replay && !M.arena;
      if (!M.arena && !g.replay) { if (!save.camp || save.camp.end) save.camp = newCamp(); commit(); }
      g.camp = save.camp;
      launch(M, CRAFT[g.craftI] && unlocked(CRAFT[g.craftI]) ? CRAFT[g.craftI] : CRAFT[0], { voice, intro: voice });
    }
    function buildOpts() {
      const r = g.result; opts = [];
      if (r.arena) { opts.push(['again', 'AGAIN'], ['hangar', 'CHANGE CRAFT'], ['menu', 'MENU']); return; }
      const live = !r.replay && (r.applied || (save.camp && save.camp.at === r.M.id));
      if (r.out !== 'fail') { if (live && r.next) opts.push(['next', ENDINGS[r.next] ? 'SEE HOW IT ENDS' : 'NEXT MISSION']); opts.push(['again', 'FLY IT AGAIN']); }
      else { opts.push(['again', 'TRY AGAIN']); if (live) opts.push(['accept', 'ACCEPT THE LOSS']); }
      opts.push(['map', 'STAR MAP'], ['menu', 'MENU']);
    }
    function onward() { const r = g.result; if (ENDINGS[r.next]) toEnding(r.next); else toBrief(MISSIONS[r.next], false); }
    function mapMove(dx, dy) {
      const cur = NODE[g.mapSel] || NODE.m1; let best = null, bs = 1e9;
      for (const id in NODE) {
        const n = NODE[id];
        if (n === cur) continue;
        if (dx) { if (n.col !== cur.col + dx) continue; } else if (n.col !== cur.col || (n.row - cur.row) * dy <= 0) continue;
        const s = Math.abs(n.row - cur.row); if (s < bs) { bs = s; best = n; }
      }
      if (best) { g.mapSel = best.id; sfx.move(); }
    }
    const campNow = () => save.camp || { at: 'm1', path: [], tide: 0, flags: {}, end: null };
    function nodeState(id) {
      const camp = campNow(), n = NODE[id];
      if (n.end) return camp.end === id ? 'done' : camp.end ? 'missed' : 'ahead';
      for (const q of camp.path) if (q.id === id) return 'done';
      if (camp.at === id && !camp.end) return 'now';
      return n.col <= NODE[camp.end || camp.at].col ? 'missed' : 'ahead';
    }
    const pathOf = id => { for (const q of campNow().path) if (q.id === id) return q; return null; };

    function screens(dt, ctl) {
      nav(ctl, dt);
      const A = ctl.hit.a, B = ctl.hit.b, s = g.screen;
      if (s === 'title') {
        if (NAV.y) { g.sel = (g.sel + NAV.y + menu.length) % menu.length; sfx.move(); if (g.confirmNew) { g.confirmNew = false; buildMenu(); } }
        if (!A) return;
        const k = menu[g.sel][0];
        if (k === 'cont') { sfx.start(); g.craftI = CRAFT.indexOf(myCraft()); start(MISSIONS[save.camp.at], false, true); }
        else if (k === 'new') {
          if (save.camp && !save.camp.end && !g.confirmNew) { g.confirmNew = true; sfx.back(); buildMenu(); return; }
          save.camp = newCamp(); commit(); sfx.start(); g.craftI = CRAFT.indexOf(myCraft()); start(MISSIONS.m1, false, true);
        }
        else if (k === 'ending') { sfx.select(); toEnding(save.camp.end); }
        else if (k === 'map') { sfx.select(); const cp = campNow(); g.mapSel = cp.end || cp.at; go('map'); }
        else if (k === 'arena') { sfx.select(); toHangar(ARENA, false, 'title'); }
        else if (k === 'hangar') { sfx.select(); toHangar(null, false, 'title'); }
        else if (k === 'inv') { save.invert = !save.invert; commit(); sfx.tick(900); buildMenu(); }
        else if (k === 'cam') { save.nose = !save.nose; commit(); sfx.tick(900); buildMenu(); }
        else if (k === 'quit') { hush(); g.over = true; }
      } else if (s === 'map') {
        if (NAV.x) mapMove(NAV.x, 0); else if (NAV.y) mapMove(0, NAV.y);
        if (B) { sfx.back(); toTitle(); return; }
        if (!A) return;
        const n = NODE[g.mapSel], st = nodeState(n.id);
        if (n.end) { if (st === 'done') { sfx.select(); toEnding(n.id); } else sfx.tick(300); }
        else if (st === 'now') { sfx.select(); toBrief(MISSIONS[n.id], false); }
        else if (save.best[n.id]) { sfx.select(); toBrief(MISSIONS[n.id], true); }
        else sfx.tick(300);
      } else if (s === 'brief') {
        if (B) { sfx.back(); hush(); toTitle(); }
        else if (ctl.hit.y) { sfx.select(); hush(); g.mapSel = g.pend.M.id; backdrop('halden'); go('map'); }
        else if (A) { sfx.select(); toHangar(g.pend.M, g.pend.replay, 'brief'); }
      } else if (s === 'hangar') {
        if (NAV.x) { g.craftI = (g.craftI + NAV.x + CRAFT.length) % CRAFT.length; sfx.move(); g.scrT = 0.5; }
        const Cf = CRAFT[g.craftI], pd = g.pend;
        if (B) { sfx.back(); hush(); if (pd.from === 'brief') { g.screen = 'brief'; g.scrT = 1; g.inT = 0.3; } else if (pd.from === 'debrief') { g.screen = 'debrief'; g.scrT = 9; g.inT = 0.3; } else toTitle(); }
        else if (A) {
          if (!unlocked(Cf)) { sfx.tick(300); return; }
          save.craft = Cf.id; commit();
          if (!pd.M) { sfx.select(); toTitle(); } else { sfx.start(); start(pd.M, pd.replay, false); }
        }
      } else if (s === 'debrief') {
        if (g.scrT < 1.2) return;
        if (NAV.x) { g.sel = (g.sel + NAV.x + opts.length) % opts.length; sfx.move(); }
        if (!A) return;
        const k = opts[g.sel][0], r = g.result;
        if (k === 'again') { sfx.start(); if (r.arena) start(ARENA, false, false); else start(r.M, r.replay || r.applied, false); }
        else if (k === 'hangar') { sfx.select(); toHangar(ARENA, false, 'debrief'); }
        else if (k === 'next') { sfx.select(); onward(); }
        else if (k === 'accept') { sfx.select(); applyResult(); onward(); }
        else if (k === 'map') { sfx.select(); hush(); const cp = campNow(); g.mapSel = r.arena ? cp.at : r.M.id; backdrop('halden'); go('map'); }
        else { sfx.back(); hush(); toTitle(); }
      } else if (s === 'ending') {
        if (A || B) { sfx.select(); hush(); toTitle(); }
      }
    }
    function update(dt, ctl) {
      dt = Math.min(dt, 0.05);
      g.t += dt; g.scrT += dt;
      updComms(dt);
      flight(dt, ctl);
      if (g.screen === 'flight') return;
      if (g.inT > 0) { g.inT -= dt; nav(ctl, dt); NAV.x = NAV.y = 0; return; }
      screens(dt, ctl);
    }

    /* ---------- drawing the screens ---------- */
    function shadeLeft(c, w, a) { const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(4,7,14,' + a + ')'); gr.addColorStop(0.6, 'rgba(4,7,14,' + a * 0.7 + ')'); gr.addColorStop(1, 'rgba(4,7,14,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, H); }
    function shadeFoot(c, h, a) { const gr = c.createLinearGradient(0, H - h, 0, H); gr.addColorStop(0, 'rgba(4,7,14,0)'); gr.addColorStop(1, 'rgba(4,7,14,' + a + ')'); c.fillStyle = gr; c.fillRect(0, H - h, W, h); }
    function spaced(c, px) { try { c.letterSpacing = px + 'px'; } catch (e) { /* older canvases draw it unspaced */ } }
    function lantern(c, x, y, s, lit, col) {
      if (lit) gfx.glow(c, x, y, s * 3, col, 0.75);
      c.lineWidth = 2.5; c.lineJoin = 'round'; c.strokeStyle = lit ? col : 'rgba(190,225,245,0.28)';
      c.beginPath(); c.moveTo(x - s * 0.5, y - s); c.lineTo(x + s * 0.5, y - s); c.lineTo(x + s * 0.78, y - s * 0.15); c.lineTo(x + s * 0.5, y + s); c.lineTo(x - s * 0.5, y + s); c.lineTo(x - s * 0.78, y - s * 0.15); c.closePath();
      if (lit) { c.fillStyle = 'rgba(255,196,107,0.22)'; c.fill(); }
      c.stroke();
      c.beginPath(); c.arc(x, y - s * 1.28, s * 0.24, 0, TAU); c.stroke();
      if (lit) { c.fillStyle = '#fff6e0'; c.beginPath(); c.ellipse(x, y + s * 0.12, s * 0.2, s * 0.44, 0, 0, TAU); c.fill(); }
    }
    function medals(c, x, y, s, n, gap, lim) { for (let i = 0; i < 3; i++) lantern(c, x + i * gap, y, s, i < n && (lim === undefined || i < lim), i < n ? C.gold : C.gold); }
    function typed(c, str, x, y, size, maxW, lh, col, k, centre) {
      const L = wrap(c, str, size, maxW);
      let total = 0; for (const l of L) total += l.split(' ').length;
      let left = Math.ceil(total * clamp(k, 0, 1));
      for (let i = 0; i < L.length && left > 0; i++) {
        const ws = L[i].split(' '), part = left >= ws.length ? L[i] : ws.slice(0, left).join(' ');
        let xx = x;
        if (centre) { gfx.text(c, '', 0, 0, size, col, 'left', 'ui', 500); xx = x - c.measureText(L[i]).width / 2; }
        gfx.text(c, part, xx, y + i * lh, size, col, 'left', 'ui', 500);
        left -= ws.length;
      }
      return L.length * lh;
    }
    function footer(c, list) { let x = 120; for (const q of list) x = prompt(c, x, 1030, q[0], q[1]); }
    const ease = t => { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t) * (1 - t); };

    function titleDraw(c) {
      const t = g.scrT;
      shadeLeft(c, 1150, 0.86); shadeFoot(c, 300, 0.7);
      c.globalAlpha = ease(t * 1.4);
      spaced(c, 18);
      gfx.text(c, 'FARSTAR', 112 - (1 - ease(t * 1.4)) * 40, 214, 148, '#fff', 'left', 'display', 800);
      spaced(c, 7);
      gfx.text(c, 'HOLD THE LAST LIGHT AGAINST THE TITHE', 122, 316, 25, C.amber, 'left', 'ui', 600);
      spaced(c, 0);
      c.fillStyle = C.amber; c.fillRect(122, 344, 86 * ease(t), 3);
      c.globalAlpha = 1;
      let y = 430;
      for (let i = 0; i < menu.length; i++) {
        const on = i === g.sel, a = ease((t - 0.25 - i * 0.05) * 3);
        c.globalAlpha = a * (on ? 1 : 0.62);
        if (on) { c.fillStyle = 'rgba(255,196,107,0.12)'; rr(c, 100, y - 30, 760, 60, 8); c.fill(); c.fillStyle = C.amber; c.fillRect(100, y - 30, 5, 60); }
        gfx.text(c, menu[i][1], 132 + (on ? 8 : 0), y + 1, on ? 34 : 30, on ? '#fff' : C.hud, 'left', 'ui', 700);
        if (i >= menu.length - 3 && menu[i][0] !== 'quit') gfx.text(c, menu[i][2].split(':')[0].toUpperCase(), 828, y + 1, 22, on ? C.amber : C.dim, 'right', 'ui', 700);
        y += 62;
      }
      c.globalAlpha = ease((t - 0.5) * 2);
      gfx.text(c, menu[g.sel][2], 132, y + 14, 23, g.confirmNew && menu[g.sel][0] === 'new' ? C.warn : C.dim, 'left', 'ui', 500);
      // the war so far
      const camp = save.camp, x = 1330, y0 = 720;
      panel(c, x, y0, 470, 244, 0.6);
      gfx.text(c, 'LANTERN FLIGHT RECORD', x + 28, y0 + 34, 18, C.amber, 'left', 'ui', 700);
      let md = 0, fl = 0; for (const k in save.best) { md += save.best[k].medal; fl++; }
      const rows = [['Campaign', camp ? (camp.end ? ENDINGS[camp.end].name : 'Act ' + MISSIONS[camp.at].act + ' \u00b7 ' + ACTS[MISSIONS[camp.at].act].toLowerCase()) : 'not begun'], ['Missions flown', fl + ' of 18'], ['Lanterns lit', md + ' of 54'], ['Endings seen', save.endings.length + ' of 4'], ['Vigil', 'wave ' + save.arena.wave + ' \u00b7 ' + rankOf(save.arena.score)[1].toLowerCase()]];
      for (let i = 0; i < rows.length; i++) { gfx.text(c, rows[i][0], x + 28, y0 + 78 + i * 34, 22, C.dim, 'left', 'ui', 500); gfx.text(c, rows[i][1], x + 442, y0 + 78 + i * 34, 22, '#fff', 'right', 'ui', 600); }
      c.globalAlpha = 1;
      footer(c, [['LS', 'Choose'], ['A', 'Select']]);
    }

    function mapDraw(c) {
      const t = g.t, camp = campNow(), sel = NODE[g.mapSel] || NODE.m1;
      c.fillStyle = 'rgba(4,7,14,0.74)'; c.fillRect(0, 0, W, H);
      spaced(c, 6); gfx.text(c, 'THE HALDEN REACH', 100, 70, 20, C.amber, 'left', 'ui', 700); spaced(c, 0);
      gfx.text(c, 'Campaign chart', 100, 118, 50, '#fff', 'left', 'display', 700);
      // the tide of the war
      const tx = 1420, tw = 400, tide = clamp(camp.tide, -8, 8);
      gfx.text(c, 'TIDE OF THE WAR', tx, 70, 18, C.dim, 'left', 'ui', 700);
      gfx.text(c, tide > 1 ? 'The Reach is winning' : tide < -1 ? 'The Tithe is collecting' : 'In the balance', tx + tw, 70, 20, tide > 1 ? C.gold : tide < -1 ? C.foe : C.hud, 'right', 'ui', 600);
      c.fillStyle = 'rgba(200,225,240,0.14)'; c.fillRect(tx, 100, tw, 8);
      c.fillStyle = tide >= 0 ? C.gold : C.foe; c.fillRect(tx + tw / 2, 100, tide / 8 * tw / 2, 8);
      c.fillStyle = '#fff'; c.fillRect(tx + tw / 2 - 1, 94, 2, 20);
      // acts
      const bands = [[0, 3, 1], [4, 7, 2], [8, 10, 3]];
      for (const b of bands) {
        const x0 = 150 + b[0] * 139 - 62, x1 = 150 + b[1] * 139 + 62;
        c.fillStyle = 'rgba(160,210,235,0.045)'; rr(c, x0, 196, x1 - x0, 580, 14); c.fill();
        gfx.text(c, 'ACT ' + ['', 'ONE', 'TWO', 'THREE'][b[2]] + ' \u00b7 ' + ACTS[b[2]], x0 + 20, 222, 17, C.dim, 'left', 'ui', 700);
      }
      gfx.text(c, 'ENDINGS', NODE['end-victory'].x, 222, 17, C.dim, 'center', 'ui', 700);
      // roads
      const taken = (a, b) => { const P = camp.path; for (let i = 0; i < P.length; i++) if (P[i].id === a && ((i + 1 < P.length ? P[i + 1].id : (camp.end || camp.at)) === b)) return true; return false; };
      for (const e of EDGES) {
        const a = NODE[e[0]], b = NODE[e[1]], on = taken(e[0], e[1]), r0 = 27, r1 = b.end ? 24 : 27;
        c.beginPath(); c.moveTo(a.x + r0, a.y); c.bezierCurveTo(a.x + 80, a.y, b.x - 80, b.y, b.x - r1, b.y);
        c.setLineDash(e[2] && !on ? [7, 7] : []);
        c.strokeStyle = on ? C.gold : e[2] ? 'rgba(255,120,100,0.3)' : 'rgba(170,215,240,0.3)'; c.lineWidth = on ? 3.5 : 1.5; c.stroke();
      }
      c.setLineDash([]);
      // nodes
      for (const id in NODE) {
        const n = NODE[id], st = nodeState(id), M = MISSIONS[id], E = ENDINGS[id], pe = pathOf(id), on = n === sel;
        const col = E ? (st === 'done' ? E.col : 'rgba(190,225,245,0.4)') : st === 'done' ? OUTCOL[pe.out] : st === 'now' ? '#fff' : 'rgba(190,225,245,0.4)';
        c.globalAlpha = st === 'missed' ? 0.5 : 1;
        if (st === 'now') { c.strokeStyle = 'rgba(255,255,255,' + (0.5 - (t * 0.8 % 1) * 0.5) + ')'; c.lineWidth = 2; c.beginPath(); c.arc(n.x, n.y, 27 + (t * 0.8 % 1) * 20, 0, TAU); c.stroke(); }
        if (E) { diamond(c, n.x, n.y, 24); c.fillStyle = st === 'done' ? E.col : 'rgba(8,13,24,0.9)'; c.fill(); c.strokeStyle = col; c.lineWidth = 2.5; c.stroke(); }
        else { c.beginPath(); c.arc(n.x, n.y, 26, 0, TAU); c.fillStyle = st === 'done' ? col : 'rgba(8,13,24,0.9)'; c.fill(); c.strokeStyle = col; c.lineWidth = st === 'now' ? 3.5 : 2.5; c.stroke(); }
        if (M) {
          gfx.text(c, M.n + '', n.x, n.y + 1, 22, st === 'done' ? C.ink : col, 'center', 'ui', 700);
          gfx.text(c, M.name, n.x, n.y + (n.row < 0 || (n.row === 0 && M.col % 2) ? -44 : 46), 16, st === 'ahead' ? C.dim : '#fff', 'center', 'ui', 600);
          const b = save.best[id];
          if (b) for (let i = 0; i < 3; i++) { c.fillStyle = i < b.medal ? C.gold : 'rgba(200,225,240,0.2)'; c.beginPath(); c.arc(n.x - 10 + i * 10, n.y + (n.row < 0 || (n.row === 0 && M.col % 2) ? 38 : -38), 3, 0, TAU); c.fill(); }
          if (st === 'missed') { c.strokeStyle = 'rgba(190,225,245,0.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(n.x - 12, n.y + 12); c.lineTo(n.x + 12, n.y - 12); c.stroke(); }
        } else {
          gfx.text(c, st === 'done' || save.endings.indexOf(id) >= 0 ? E.name : E.kind, n.x, n.y + 44, 16, st === 'done' ? E.col : C.dim, 'center', 'ui', 600);
        }
        c.globalAlpha = 1;
        if (on) corners(c, n.x, n.y, 38 + Math.sin(t * 5) * 2, C.amber, 3);
      }
      // what is selected
      panel(c, 100, 800, 1720, 180, 0.7);
      const M = MISSIONS[sel.id], E = ENDINGS[sel.id], st = nodeState(sel.id);
      if (M) {
        const pe = pathOf(sel.id), b = save.best[sel.id];
        gfx.text(c, 'MISSION ' + M.n + ' \u00b7 ' + M.type + ' \u00b7 ' + REGION[M.sky].toUpperCase(), 136, 836, 18, C.amber, 'left', 'ui', 700);
        gfx.text(c, M.name, 136, 884, 44, '#fff', 'left', 'display', 700);
        gfx.text(c, M.objs[0], 136, 932, 22, C.hud, 'left', 'ui', 500);
        gfx.text(c, st === 'done' ? (pe.out === 'win' ? 'Flown and won' : pe.out === 'partial' ? 'Flown: partly met' : 'Flown and lost') : st === 'now' ? 'Your next mission' : st === 'missed' ? 'A road this campaign did not take' : 'Not yet reached', 1030, 836, 20, st === 'done' ? OUTCOL[pe.out] : st === 'now' ? '#fff' : C.dim, 'left', 'ui', 700);
        if (b) { medals(c, 1050, 900, 15, b.medal, 46); gfx.text(c, MEDAL[b.medal] + ' \u00b7 best ' + AG.u.fmt(b.score), 1190, 900, 21, C.gold, 'left', 'ui', 600); } else gfx.text(c, 'No rating yet', 1030, 900, 21, C.dim, 'left', 'ui', 500);
        if (st === 'done' && pe.out !== 'fail' && M.after[pe.out]) gfx.text(c, M.after[pe.out], 1030, 946, 19, C.dim, 'left', 'ui', 500);
        else if (st === 'done' && M.after.fail) gfx.text(c, M.after.fail, 1030, 946, 19, C.dim, 'left', 'ui', 500);
      } else {
        gfx.text(c, 'ENDING \u00b7 ' + E.kind, 136, 836, 18, st === 'done' ? E.col : C.amber, 'left', 'ui', 700);
        const seen = save.endings.indexOf(sel.id) >= 0;
        gfx.text(c, seen ? E.name : 'Not yet seen', 136, 884, 44, seen ? '#fff' : C.dim, 'left', 'display', 700);
        gfx.text(c, st === 'done' ? 'How this campaign ended' : seen ? 'Seen in an earlier campaign' : 'One of four ways the war can close', 136, 932, 22, C.hud, 'left', 'ui', 500);
      }
      const can = M ? (st === 'now' ? 'Briefing' : save.best[sel.id] ? 'Fly it again' : '') : (st === 'done' ? 'Watch' : '');
      let x = prompt(c, 120, 1030, 'LS', 'Move'); if (can) x = prompt(c, x, 1030, 'A', can); x = prompt(c, x, 1030, 'B', 'Back');
      // key
      c.strokeStyle = C.gold; c.lineWidth = 3.5; c.beginPath(); c.moveTo(1300, 1030); c.lineTo(1340, 1030); c.stroke(); gfx.text(c, 'your road', 1350, 1031, 18, C.dim, 'left', 'ui', 500);
      c.strokeStyle = 'rgba(170,215,240,0.5)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(1470, 1030); c.lineTo(1510, 1030); c.stroke(); gfx.text(c, 'success', 1520, 1031, 18, C.dim, 'left', 'ui', 500);
      c.setLineDash([7, 7]); c.strokeStyle = 'rgba(255,120,100,0.6)'; c.beginPath(); c.moveTo(1630, 1030); c.lineTo(1670, 1030); c.stroke(); c.setLineDash([]); gfx.text(c, 'failure', 1680, 1031, 18, C.dim, 'left', 'ui', 500);
    }

    function briefDraw(c) {
      const M = g.pend.M, t = g.scrT, l = comms.cur, x = 120;
      shadeLeft(c, 1300, 0.9); shadeFoot(c, 260, 0.7);
      c.globalAlpha = ease(t * 2);
      spaced(c, 6); gfx.text(c, 'ACT ' + ['', 'ONE', 'TWO', 'THREE'][M.act] + ' \u00b7 ' + ACTS[M.act] + '   \u00b7   MISSION ' + M.n, x, 96, 20, C.amber, 'left', 'ui', 700); spaced(c, 0);
      gfx.text(c, M.name, x - 4 - (1 - ease(t * 2)) * 30, 172, 84, '#fff', 'left', 'display', 800);
      gfx.text(c, '', 0, 0, 20, '#fff', 'left', 'ui', 700);
      const tw = c.measureText(M.type).width + 32;
      rr(c, x, 232, tw, 36, 18); c.strokeStyle = C.amber; c.lineWidth = 1.5; c.stroke(); gfx.text(c, M.type, x + 16, 251, 20, C.amber, 'left', 'ui', 700);
      gfx.text(c, REGION[M.sky], x + tw + 20, 251, 22, C.dim, 'left', 'ui', 500);
      if (g.pend.replay) gfx.text(c, 'REFLIGHT \u00b7 rating only, the campaign does not change', x + tw + 300, 251, 20, C.dim, 'left', 'ui', 500);
      c.globalAlpha = 1;
      // who is talking, and the words as they are spoken
      const line = l && (l[1] === 'narrator' || l[0] === M.brief) ? l : LINE[M.brief], who = WHO[line[1]], k = l === line ? comms.t / Math.max(1, comms.dur - 1.2) : 1;
      c.fillStyle = who[1]; c.fillRect(x, 322, 4, 30);
      gfx.text(c, who[0], x + 18, 338, 20, who[1], 'left', 'ui', 700);
      const hh = typed(c, line[2], x, 394, 32, 900, 44, '#eef6fb', k);
      let y = Math.max(620, 394 + hh + 40);
      gfx.text(c, 'OBJECTIVES', x, y, 18, C.dim, 'left', 'ui', 700); y += 40;
      for (const o of M.objs) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(x + 1, y - 8, 15, 15); gfx.text(c, o, x + 32, y, 26, '#fff', 'left', 'ui', 600); y += 40; }
      diamond(c, x + 8, y, 7); c.strokeStyle = C.obj; c.lineWidth = 2; c.stroke(); gfx.text(c, 'Bonus: ' + M.bonus, x + 32, y, 24, C.obj, 'left', 'ui', 600); y += 56;
      gfx.text(c, 'WING', x, y, 18, C.dim, 'left', 'ui', 700);
      let wx = x + 80;
      for (let i = 0; i < M.wing; i++) { gfx.text(c, WINGNAMES[i], wx, y, 22, WINGTINT[i], 'left', 'ui', 700); wx += c.measureText(WINGNAMES[i]).width + 26; }
      const b = save.best[M.id];
      if (b) { medals(c, wx + 60, y, 12, b.medal, 36); gfx.text(c, 'best ' + AG.u.fmt(b.score), wx + 170, y, 20, C.dim, 'left', 'ui', 500); }
      footer(c, [['A', l ? 'Skip to the hangar' : 'To the hangar'], ['Y', 'Star map'], ['B', 'Menu']]);
    }

    function hangarDraw(c) {
      const Cf = CRAFT[g.craftI], ok = unlocked(Cf), pd = g.pend, t = g.scrT, x = 1200, w = 620;
      shadeFoot(c, 320, 0.8);
      const gh = c.createLinearGradient(0, 0, 0, 230); gh.addColorStop(0, 'rgba(4,7,14,0.78)'); gh.addColorStop(1, 'rgba(4,7,14,0)'); c.fillStyle = gh; c.fillRect(0, 0, W, 230);
      const gr = c.createLinearGradient(W - 900, 0, W, 0); gr.addColorStop(0, 'rgba(4,7,14,0)'); gr.addColorStop(0.5, 'rgba(4,7,14,0.72)'); gr.addColorStop(1, 'rgba(4,7,14,0.9)'); c.fillStyle = gr; c.fillRect(W - 900, 0, 900, H);
      spaced(c, 6); gfx.text(c, 'HANGAR \u00b7 CANDLEWAKE', 120, 96, 20, C.amber, 'left', 'ui', 700); spaced(c, 0);
      gfx.text(c, pd.M ? (pd.M.arena ? 'Launching for Vigil, the endless arena' : 'Launching for mission ' + pd.M.n + ' \u00b7 ' + pd.M.name) : 'Choose the craft on the rail', 120, 136, 24, C.hud, 'left', 'ui', 500);
      c.globalAlpha = ease(t * 2.5);
      gfx.text(c, Cf.name, x - 4, 190, 92, ok ? '#fff' : 'rgba(255,255,255,0.5)', 'left', 'display', 800);
      gfx.text(c, Cf.role.toUpperCase(), x, 262, 22, ok ? Cf.tint : C.dim, 'left', 'ui', 700);
      let y = 316;
      for (const l of wrap(c, Cf.blurb, 25, w - 20)) { gfx.text(c, l, x, y, 25, C.hud, 'left', 'ui', 500); y += 34; }
      y += 22;
      const stats = [['SPEED', Cf.spd / 130], ['AGILITY', Cf.turn / 2.4], ['SHIELDS', Cf.sh / 140], ['ARMOUR', Cf.hu / 175]];
      for (const s of stats) { gfx.text(c, s[0], x, y, 19, C.dim, 'left', 'ui', 700); c.fillStyle = 'rgba(200,225,240,0.14)'; c.fillRect(x + 130, y - 5, 440, 10); c.fillStyle = ok ? C.amber : C.dim; c.fillRect(x + 130, y - 5, 440 * s[1] * ease(t * 2), 10); y += 36; }
      y += 18;
      gfx.text(c, 'GUNS', x, y, 18, C.dim, 'left', 'ui', 700); y += 34;
      for (const id of Cf.prim) { const Wp = PRIM[id]; gfx.text(c, Wp.name + (Cf.quad ? ' \u00d7 4' : ''), x, y, 24, '#fff', 'left', 'ui', 700); gfx.text(c, Wp.tip, x + 250, y, 20, C.dim, 'left', 'ui', 500); y += 32; }
      y += 14;
      gfx.text(c, 'ORDNANCE', x, y, 18, C.dim, 'left', 'ui', 700); y += 34;
      for (const s of Cf.sec) { const S = SEC[s[0]]; gfx.text(c, S.name + ' \u00d7 ' + s[1], x, y, 24, '#fff', 'left', 'ui', 700); gfx.text(c, S.tip, x + 250, y, 20, C.dim, 'left', 'ui', 500); y += 32; }
      c.globalAlpha = 1;
      if (!ok) {
        y += 20; rr(c, x, y - 4, w, 64, 10); c.fillStyle = 'rgba(255,106,90,0.12)'; c.fill(); c.strokeStyle = 'rgba(255,106,90,0.6)'; c.lineWidth = 1.5; c.stroke();
        gfx.text(c, 'LOCKED', x + 22, y + 29, 22, C.foe, 'left', 'ui', 700);
        gfx.text(c, Cf.need === 99 ? 'Shoot down Auditor Kraye at the Last Reckoning' : 'Fly ' + Cf.need + ' campaign missions \u00b7 ' + (Cf.need - save.flown) + ' to go', x + 130, y + 29, 21, '#ffd0c8', 'left', 'ui', 500);
      }
      // the rail
      for (let i = 0; i < CRAFT.length; i++) {
        const q = CRAFT[i], on = i === g.craftI, u = unlocked(q), bx = 120 + i * 196;
        rr(c, bx, 900, 180, 70, 10); c.fillStyle = on ? 'rgba(255,196,107,0.16)' : 'rgba(8,13,24,0.6)'; c.fill(); c.strokeStyle = on ? C.amber : C.line; c.lineWidth = on ? 2.5 : 1.5; c.stroke();
        gfx.text(c, q.name, bx + 18, 926, 24, u ? '#fff' : C.dim, 'left', 'ui', 700);
        gfx.text(c, u ? q.role : 'Locked', bx + 18, 952, 16, u ? (on ? C.amber : C.dim) : C.foe, 'left', 'ui', 600);
        if (q.id === save.craft) { c.fillStyle = C.amber; c.beginPath(); c.arc(bx + 160, 918, 4, 0, TAU); c.fill(); }
      }
      footer(c, [['LS', 'Choose'], ['A', !ok ? 'Locked' : pd.M ? 'Launch' : 'Take this craft'], ['B', 'Back']]);
    }

    function debriefDraw(c) {
      const r = g.result, t = g.scrT;
      c.fillStyle = 'rgba(4,7,14,0.7)'; c.fillRect(0, 0, W, H);
      if (r.arena) {
        spaced(c, 6); gfx.text(c, 'VIGIL \u00b7 ENDLESS ARENA', 140, 130, 20, C.amber, 'left', 'ui', 700); spaced(c, 0);
        gfx.text(c, 'The ring falls quiet', 136, 206, 70, '#fff', 'left', 'display', 800);
        const k = ease(t * 0.9);
        gfx.text(c, 'WAVE', 140, 340, 20, C.dim, 'left', 'ui', 700); gfx.text(c, r.wave + '', 136, 420, 130, '#fff', 'left', 'display', 800);
        gfx.text(c, 'SCORE', 520, 340, 20, C.dim, 'left', 'ui', 700); gfx.text(c, AG.u.fmt(Math.floor(r.score * k)), 516, 420, 130, C.gold, 'left', 'display', 800);
        gfx.text(c, 'RANK', 140, 560, 20, C.dim, 'left', 'ui', 700); gfx.text(c, r.rank, 140, 606, 46, '#fff', 'left', 'ui', 700);
        const rows = [['Kills', r.kills + ''], ['Time in the ring', clock(r.time)], ['Best wave before', r.prevWave + ''], ['Best score', AG.u.fmt(save.arena.score)]];
        for (let i = 0; i < rows.length; i++) { gfx.text(c, rows[i][0], 520, 566 + i * 40, 24, C.dim, 'left', 'ui', 500); gfx.text(c, rows[i][1], 1000, 566 + i * 40, 24, '#fff', 'right', 'ui', 700); }
        if (r.best && t > 1) { rr(c, 140, 740, 420, 56, 10); c.fillStyle = 'rgba(255,217,138,0.14)'; c.fill(); c.strokeStyle = C.gold; c.lineWidth = 1.5; c.stroke(); gfx.text(c, 'NEW PERSONAL BEST', 350, 769, 24, C.gold, 'center', 'ui', 700); }
        // the ranks, as a ladder
        for (let i = 0; i < RANKS.length; i++) { const q = RANKS[i], on = r.score >= q[0], y = 360 + (RANKS.length - 1 - i) * 62; c.fillStyle = on ? C.gold : 'rgba(200,225,240,0.2)'; c.fillRect(1300, y - 18, 4, 36); gfx.text(c, q[1], 1324, y, 28, on ? '#fff' : C.dim, 'left', 'ui', 700); gfx.text(c, AG.u.fmt(q[0]), 1760, y, 22, on ? C.gold : C.dim, 'right', 'ui', 600); }
      } else {
        const M = r.M, col = OUTCOL[r.out];
        spaced(c, 6); gfx.text(c, 'DEBRIEF \u00b7 MISSION ' + M.n + ' \u00b7 ' + M.name.toUpperCase() + (r.replay ? ' \u00b7 REFLIGHT' : ''), 140, 110, 20, C.amber, 'left', 'ui', 700); spaced(c, 0);
        gfx.text(c, r.dead ? 'Shot down' : r.out === 'win' ? 'Mission accomplished' : r.out === 'partial' ? 'Objective partly met' : 'Mission failed', 136 - (1 - ease(t * 2)) * 30, 184, 70, col, 'left', 'display', 800);
        let y = 290;
        gfx.text(c, 'OBJECTIVES', 140, y, 18, C.dim, 'left', 'ui', 700); y += 42;
        for (const o of r.objs) {
          const oc = o.state === 1 ? C.friend : o.state === 2 ? C.foe : C.dim;
          c.strokeStyle = oc; c.lineWidth = 2; c.strokeRect(141, y - 9, 17, 17);
          if (o.state === 1) { c.fillStyle = oc; c.fillRect(145, y - 5, 9, 9); } else if (o.state === 2) { c.beginPath(); c.moveTo(145, y - 5); c.lineTo(154, y + 4); c.moveTo(154, y - 5); c.lineTo(145, y + 4); c.stroke(); }
          gfx.text(c, o.text, 176, y, 27, o.state === 1 ? '#fff' : oc, 'left', 'ui', 600); y += 42;
        }
        for (const b of r.bonus) { diamond(c, 150, y, 8); if (b.ok) { c.fillStyle = C.obj; c.fill(); } c.strokeStyle = b.ok ? C.obj : C.dim; c.lineWidth = 2; c.stroke(); gfx.text(c, 'Bonus: ' + b.text, 176, y, 25, b.ok ? C.obj : C.dim, 'left', 'ui', 600); y += 42; }
        y += 52;
        // what it means for the war
        const txt = r.dead && r.out === 'fail' ? M.after.fail : M.after[r.out] || M.after.win, live = !r.replay && (r.applied || (save.camp && save.camp.at === M.id));
        if (txt && !r.replay) {
          c.fillStyle = col; c.fillRect(140, y - 16, 4, 34 * wrap(c, txt, 27, 800).length);
          gfx.text(c, r.applied ? 'THE WAR' : 'IF THIS STANDS', 160, y - 34, 16, C.dim, 'left', 'ui', 700);
          for (const l of wrap(c, txt, 27, 800)) { gfx.text(c, l, 160, y, 27, '#eef6fb', 'left', 'ui', 500); y += 34; }
          y += 14;
        }
        if (r.applied && r.next) gfx.text(c, ENDINGS[r.next] ? 'The campaign is over.' : 'Next: mission ' + MISSIONS[r.next].n + ' \u00b7 ' + MISSIONS[r.next].name, 160, y + 4, 23, C.amber, 'left', 'ui', 700);
        else if (r.out === 'fail' && live) gfx.text(c, 'Try again, or accept the loss and let the campaign take the harder road.', 160, y + 4, 22, C.dim, 'left', 'ui', 500);
        // rating
        const x = 1180;
        gfx.text(c, 'RATING', x, 290, 18, C.dim, 'left', 'ui', 700);
        medals(c, x + 40, 372, 30, r.medal, 96, Math.floor((t - 0.5) / 0.4));
        gfx.text(c, MEDAL[t > 0.5 + r.medal * 0.4 ? r.medal : 0], x + 330, 372, 34, r.medal ? C.gold : C.dim, 'left', 'ui', 700);
        const rows = [['Kills', r.kills + ''], ['Time', clock(r.time)], ['Accuracy', Math.round(r.acc * 100) + '%'], ['Hull', Math.round(r.hullK * 100) + '%'], ['Wing home', r.wingsHome + ' of ' + r.wings]];
        for (let i = 0; i < rows.length; i++) { gfx.text(c, rows[i][0], x, 468 + i * 40, 24, C.dim, 'left', 'ui', 500); gfx.text(c, rows[i][1], x + 560, 468 + i * 40, 24, '#fff', 'right', 'ui', 700); }
        c.fillStyle = C.line; c.fillRect(x, 672, 560, 1);
        gfx.text(c, 'SCORE', x, 712, 18, C.dim, 'left', 'ui', 700);
        gfx.text(c, AG.u.fmt(Math.floor(r.score * ease(t * 0.8))), x + 560, 716, 52, '#fff', 'right', 'display', 700);
        const b = save.best[M.id];
        if (b) gfx.text(c, 'Best ' + AG.u.fmt(b.score) + ' \u00b7 ' + MEDAL[b.medal].toLowerCase(), x + 560, 764, 20, C.dim, 'right', 'ui', 500);
        for (let i = 0; i < r.unlocked.length; i++) { const yy = 806 + i * 56; rr(c, x, yy - 24, 560, 48, 10); c.fillStyle = 'rgba(255,217,138,0.14)'; c.fill(); c.strokeStyle = C.gold; c.lineWidth = 1.5; c.stroke(); gfx.text(c, 'NEW CRAFT IN THE HANGAR \u00b7 ' + r.unlocked[i], x + 280, yy + 1, 22, C.gold, 'center', 'ui', 700); }
      }
      // what next
      c.globalAlpha = ease((t - 1.1) * 3);
      let x = 140;
      for (let i = 0; i < opts.length; i++) {
        const on = i === g.sel; gfx.text(c, '', 0, 0, 26, '#fff', 'left', 'ui', 700);
        const w = c.measureText(opts[i][1]).width + 56;
        rr(c, x, 956, w, 58, 10); c.fillStyle = on ? 'rgba(255,196,107,0.2)' : 'rgba(8,13,24,0.6)'; c.fill(); c.strokeStyle = on ? C.amber : C.line; c.lineWidth = on ? 2.5 : 1.5; c.stroke();
        gfx.text(c, opts[i][1], x + 28, 986, 26, on ? '#fff' : C.hud, 'left', 'ui', 700);
        x += w + 18;
      }
      x = prompt(c, x + 30, 986, 'LS', ''); prompt(c, x, 986, 'A', 'Select');
      c.globalAlpha = 1;
      comms2d(c, 936, 860);
    }

    function endingDraw(c) {
      const E = ENDINGS[g.ending], t = g.scrT, camp = campNow(), l = comms.cur, line = LINE[E.line];
      c.fillStyle = 'rgba(4,7,14,0.5)'; c.fillRect(0, 0, W, H);
      c.fillStyle = '#03050a'; c.fillRect(0, 0, W, 110 * ease(t)); c.fillRect(0, H - 150 * ease(t), W, 150);
      c.globalAlpha = ease((t - 0.6) * 1.2);
      spaced(c, 14); gfx.text(c, E.kind, W / 2 + 7, 250, 24, E.col, 'center', 'ui', 700); spaced(c, 0);
      gfx.text(c, E.name, W / 2, 340, 104, '#fff', 'center', 'display', 800);
      c.fillStyle = E.col; c.fillRect(W / 2 - 60, 412, 120, 3);
      c.globalAlpha = 1;
      const k = l === line ? comms.t / Math.max(1, comms.dur - 1.5) : t > 2 ? 1 : 0;
      gfx.text(c, 'NARRATOR', W / 2, 474, 18, WHO.narrator[1], 'center', 'ui', 700);
      typed(c, line[2], W / 2, 530, 32, 1180, 48, '#eef6fb', k, true);
      // the road that led here
      const P = camp.path, n = P.length, x0 = W / 2 - (n - 1) * 43;
      c.globalAlpha = ease((t - 2.5) * 0.8);
      for (let i = 0; i < n; i++) {
        const x = x0 + i * 86, q = P[i];
        if (i) { c.strokeStyle = 'rgba(190,225,245,0.3)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 86 + 22, 820); c.lineTo(x - 22, 820); c.stroke(); }
        c.beginPath(); c.arc(x, 820, 18, 0, TAU); c.fillStyle = OUTCOL[q.out]; c.fill();
        gfx.text(c, MISSIONS[q.id].n + '', x, 821, 18, C.ink, 'center', 'ui', 700);
        for (let j = 0; j < 3; j++) { c.fillStyle = j < q.medal ? C.gold : 'rgba(200,225,240,0.2)'; c.beginPath(); c.arc(x - 9 + j * 9, 852, 2.6, 0, TAU); c.fill(); }
      }
      if (n) gfx.text(c, 'YOUR ROAD THROUGH THE WAR', W / 2, 776, 16, C.dim, 'center', 'ui', 700);
      c.globalAlpha = 1;
      gfx.text(c, 'Endings seen ' + save.endings.length + ' of 4', W - 120, 1004, 22, C.dim, 'right', 'ui', 500);
      if (g.inT <= 0) prompt(c, 120, 1004, 'A', 'Return to the menu');
    }

    function draw(c) {
      if (!drawScene(c)) { c.fillStyle = '#04060c'; c.fillRect(0, 0, W, H); }
      const s = g.screen;
      if (s === 'flight') { hud(c); if (!AG.demo && g.scrT < 0.7) { c.fillStyle = 'rgba(4,6,12,' + (1 - g.scrT / 0.7) + ')'; c.fillRect(0, 0, W, H); } if (g.endT > 0 && g.endT > g.endD - 0.6) { c.fillStyle = 'rgba(4,6,12,' + clamp((g.endT - g.endD + 0.6) / 0.6, 0, 1) + ')'; c.fillRect(0, 0, W, H); } return; }
      if (s === 'title') titleDraw(c); else if (s === 'map') mapDraw(c); else if (s === 'brief') briefDraw(c); else if (s === 'hangar') hangarDraw(c); else if (s === 'debrief') debriefDraw(c); else if (s === 'ending') endingDraw(c);
      if (g.scrT < 0.35) { c.fillStyle = 'rgba(4,6,12,' + (1 - g.scrT / 0.35) * 0.9 + ')'; c.fillRect(0, 0, W, H); }
    }

    /* ---------- the pilot that flies the attract mode (and the test runs) ---------- */
    const AI = { t: 0, tgt: null, brk: 0, bx: 0, by: 0, bz: 0, mslT: 0, boost: false, menuT: 0, dock: false, slowT: 0, brkCD: 0 };
    function aiAim(ctl, x, y, z, gain) {
      const dx = x - p.x, dy = y - p.y, dz = z - p.z, l = Math.hypot(dx, dy, dz) || 1;
      let da = Math.atan2(dz, dx) - p.a; da = Math.atan2(Math.sin(da), Math.cos(da));
      const dp = Math.asin(clamp(dy / l, -1, 1)) - p.p;
      ctl.mx = clamp(da * gain, -1, 1); ctl.my = clamp(-dp * gain, -1, 1) * (save.invert ? -1 : 1);
      return Math.hypot(da, dp);
    }
    function aiBoost(ctl, want) {
      if (want && p.boost > 0.85) AI.boost = true;
      if (!want || p.boost < 0.12) AI.boost = false;
      ctl.pad.b = AI.boost;
    }
    function aiPick(kind, f) {
      let best = null, bs = 1e9;
      const asset = kind === 'defend' && f && f.tk === 'cap' ? f : null;
      for (const m of F.msl) if (m.alive && m.torp && m.team === 1) { const d = dist(m, p); if (d < Math.min(2600, g.sense) && d * 0.4 < bs) { bs = d * 0.4; best = m; } }
      for (const s of F.ships) if (hostile(s)) {
        let d = dist(s, p);
        if (d > g.sense) continue;
        if (asset) d = d * 0.5 + dist(s, asset) * 0.5;
        if (s.K.torp) d *= 0.55; if (s.tgt === p) d *= 0.75; if (s === p.tgt) d *= 0.6;
        d *= 0.65 + 0.3 * Math.min(2, offNose(p, s.x, s.y, s.z));      // what is ahead is worth more than what is behind
        if (d < bs) { bs = d; best = s; }
      }
      for (const m of F.mines) if (m.alive) { const d = dist(m, p); if (d < (g.mode === 'arena' ? 240 : 420) && d * 0.3 < bs) { bs = d * 0.3; best = m; } }
      if (f && f.tk && hostile(f) && dist(f, p) < (f.tk === 'mine' ? Math.min(560, g.sense) : g.sense * 3)) {
        if (kind === 'strike') { if (!best || best.tk === 'ship' && (dist(best, p) > 700 || (best.tgt !== p && dist(best, p) > 380))) best = f; }
        else if (!best || (f.tk === 'mine' && bs > 200)) best = f;
      }
      // a turret that covers the part being attacked goes first
      if (best && best.tk === 'part' && best.type !== 'turret') { let bd = 400, tu = null; for (const q of best.cap.parts) if (q.alive && q.type === 'turret') { const d = dist(q, best); if (d < bd) { bd = d; tu = q; } } if (tu) best = tu; }
      AI.tgt = best;
      if (best) { if (p.tgt !== best) p.lock = 0; p.tgt = best; }
    }
    function aiGoto(ctl, x, y, z, stopR) {
      const d = Math.hypot(x - p.x, y - p.y, z - p.z);
      if (d < stopR) { ctl.rt = 0; ctl.lt = 1; ctl.mx = 0.55; ctl.my = clamp(p.p * 2, -1, 1) * (save.invert ? -1 : 1); aiBoost(ctl, false); return d; }
      const off = aiAim(ctl, x, y, z, 2.6);
      aiBoost(ctl, d > 700 && off < 0.35);
      return d;
    }
    function ai(ctl, dt) {
      if (g.screen !== 'flight') {
        // between flights the pilot simply takes the first choice (attract mode never sees a menu)
        AI.menuT += dt;
        if (AI.menuT > 1.3 && g.inT <= 0) { AI.menuT = 0; ctl.hit.a = true; ctl.pad.a = true; }
        return;
      }
      if (!p.alive || g.endT > 0) return;
      ctl.rt = 1; ctl.lt = 0;
      const kind = focusKind(), f = focus();
      AI.t -= dt; AI.mslT -= dt;
      if (AI.t <= 0) {
        AI.t = 0.3; aiPick(kind, f); avoid(p);
        const hk = p.hp / p.hpMax;
        if (hk < 0.3 && g.mode === 'mission') AI.dock = true; else if (hk > 0.8) AI.dock = false;
      }
      if (p.mslWarn > 0.5 && p.rollCD <= 0) ctl.hit.lb = true;
      else if (p.hurtT > 0.3 && p.rollCD <= 0 && chance(0.2)) ctl.hit.lb = true;
      AI.brkCD -= dt;
      if (p.sh <= 0 && p.hurtT > 0.3 && AI.brk <= 0 && AI.brkCD <= 0) { AI.brkCD = 4.5; AI.brk = 1.4; AI.bx = p.fx + rand(-1, 1); AI.by = rand(-0.8, 0.8); AI.bz = p.fz + rand(-1, 1); }
      // a hull dead ahead beats everything else
      if (p.avT > 0) { p.avT -= dt; aiAim(ctl, p.x + p.avx * 300, p.y + p.avy * 300, p.z + p.avz * 300, 4); aiBoost(ctl, false); return; }
      if (p.spd < 30) { AI.slowT += dt; if (AI.slowT > 1.5) { AI.slowT = 0; AI.brk = 1.6; AI.bx = -p.fx; AI.by = 0.8; AI.bz = -p.fz; } } else AI.slowT = 0;
      if (AI.dock) {
        let dk = null, bd = 5000;
        for (const cp of F.caps) if (cp.alive && cp.team === 0 && cp.H.dock && cp.dying <= 0) { const d = dist(cp, p); if (d < bd) { bd = d; dk = cp; } }
        if (dk) { capPoint(dk, dk.H.dock[0], dk.H.dock[1], dk.H.dock[2], T3); const x = T3[0], y = T3[1], z = T3[2]; aiGoto(ctl, x, y, z, 90); return; }
        AI.dock = false;
      }
      if (F.picks.length) {
        let k = null, kd = 1e9; for (const q of F.picks) { const d = dist(q, p); if (d < kd) { kd = d; k = q; } }
        const t0 = AI.tgt;
        if (k && (!t0 || !t0.alive || kd < 300 || (k.type === 'repair' && p.hp < p.hpMax * 0.5 && kd < 1200))) { const off = aiAim(ctl, k.x, k.y, k.z, 3.2); if (kd < 320 && off > 0.3) { ctl.rt = 0; ctl.lt = 0.7; } aiBoost(ctl, kd > 600 && off < 0.3); return; }
      }
      const t = AI.tgt;
      if (AI.brk > 0) {
        AI.brk -= dt; aiAim(ctl, p.x + AI.bx * 300, p.y + AI.by * 300, p.z + AI.bz * 300, 3); aiBoost(ctl, true);
        return;
      }
      if (t && t.alive && t.tk === 'part' && dist(t, p) > 260) {
        // is the hull between us and the part? then go round to the side it sits on first
        const cp = t.cap; let shut = false;
        for (let i = 1; i < 7 && !shut; i++) { const k = i / 8; if (inCap(cp, p.x + (t.x - p.x) * k, p.y + (t.y - p.y) * k, p.z + (t.z - p.z) * k, 8)) shut = true; }
        if (shut) {
          toCap(cp, t.x, t.y, t.z, T3);
          const lx = T3[0], ly = T3[1], lz = T3[2], B = cp.H.boxes[0] || [0, 0, 0, 1, 1, 1], ex = Math.abs(lx) / (B[3] || 1), ez = Math.abs(lz) / (B[5] || 1), ey = Math.abs(ly) / (B[4] || 1);
          let ox = 0, oy = 0, oz = 0;
          if (ex >= ey && ex >= ez) ox = Math.sign(lx) * 380; else if (ey >= ez) oy = Math.sign(ly) * 380; else oz = Math.sign(lz) * 380;
          capPoint(cp, lx + ox, ly + oy + (oy ? 0 : 90), lz + oz, T3);
          const gx = T3[0], gy = T3[1], gz = T3[2];
          aiGoto(ctl, gx, gy, gz, 60); return;
        }
      }
      if (t && t.alive && (kind !== 'goto' || dist(t, p) < 520)) {
        const Wp = PRIM[p.C.prim[p.wi]], d = lead(p, t, Wp.spd || 2400), lx = LP[0], ly = LP[1], lz = LP[2];
        const off = aiAim(ctl, lx, ly, lz, 3.2), big = !!t.big, near = big ? t.r + 150 : t.tk === 'mine' ? 0 : 52;
        if (d < near) {
          const src = t.tk === 'part' ? t.cap : t, ax = p.x - src.x, ay = p.y - src.y, az = p.z - src.z, l = Math.hypot(ax, ay, az) || 1, side = chance(0.5) ? 1 : -1;
          AI.brk = big ? 2.3 : 1.0;
          AI.bx = ax / l * 0.6 + p.fx * 0.6 - p.fz * side * 0.4; AI.by = ay / l * 0.6 + (big ? (ay >= 0 ? 0.5 : -0.5) : rand(-0.4, 0.4)); AI.bz = az / l * 0.6 + p.fz * 0.6 + p.fx * side * 0.4;
        }
        if (d < 940 && off < 0.17) { ctl.pad.a = true; ctl.fire = true; }
        if (t.tk === 'mine') { if (d < 300) { ctl.rt = 0; ctl.lt = 1; } }
        else if (!big && d < 250 && off < 0.5) { ctl.rt = 0; ctl.lt = 0.45; }
        else if (!big && t.tk === 'ship' && d < 520 && off > 0.55) { ctl.rt = 0; ctl.lt = 0.85; }      // off the throttle to turn inside them
        aiBoost(ctl, d > 1150 && off < 0.4);
        if (p.locked && AI.mslT <= 0 && t.tk !== 'mine' && d > 120) { ctl.hit.x = true; ctl.pad.x = true; AI.mslT = big ? 1.6 : 2.6; }
        return;
      }
      if (f) {
        if (kind === 'defend') aiGoto(ctl, f.x, f.y + (f.r || 0) * 0.3 + 90, f.z + 160, 260);
        else aiGoto(ctl, f.x, f.y, f.z, f.range ? f.range * 0.55 : 60);
        return;
      }
      // nothing to do: a slow level turn back toward the middle of the fight
      aiGoto(ctl, 0, 0, 0, 400);
    }

    /* ---------- for tests: jump to any mission, end it, sweep the sky ---------- */
    g.debug = {
      save, R, F, p, comms, AI,
      jump(id, craft, live) {
        const M = id === 'vigil' ? ARENA : MISSIONS[id];
        if (!M) return false;
        g.craftI = Math.max(0, CRAFT.findIndex(c => c.id === craft));
        if (live && !M.arena) { if (!save.camp || save.camp.end) save.camp = newCamp(); save.camp.at = id; }
        const cur = save.camp && save.camp.at === id && !save.camp.end;
        g.replay = !M.arena && !cur; g.camp = save.camp;
        launch(M, CRAFT[g.craftI], {});
        return true;
      },
      end(out) { R.end(out || 'win', 0.4); },
      god(on) { g.god = on !== false; },
      kill() { g.god = false; p.sh = 0; hurt(p, 1e5, 1, 1, null); },
      unlock() { save.flown = Math.max(save.flown, 20); save.heron = true; },
      sweep() { for (const s of F.ships) if (hostile(s)) { s.floor = 0; s.sh = 0; hurt(s, 1e5, 1, 1, p); } for (const m of F.msl) if (m.alive && m.team === 1) popMissile(m, p); for (const m of F.mines) if (m.alive) popMine(m, null); },
      strike() { const f = focus(); if (f && f.tk === 'part') { const sh = f.cap.shielded; f.cap.shielded = false; hurtPart(f, 1e6, p); if (sh) poseCap(f.cap); return f.type; } return null; },
      title: () => toTitle(), brief: id => toBrief(MISSIONS[id], false), hangar: () => toHangar(null, false, 'title'), ending: id => toEnding(id), map: () => { g.mapSel = campNow().end || campNow().at; go('map'); }
    };

    if (AG.demo) {
      // attract mode: straight into a fight. Half the time the arena, half the time a capital-ship battle
      if (chance(0.5)) { g.craftI = pick([0, 1, 3]); launch(ARENA, CRAFT[g.craftI], {}); }
      else {
        g.craftI = pick([0, 2, 3]); launch(MISSIONS[pick(['m4', 'm7', 'm10a', 'm11a'])], CRAFT[g.craftI], {});
        for (const s of F.ships) if (s.team === 0) { s.x += 1050; s.hx += 1050; }
      }
    } else toTitle();

    return {
      update, draw, ai, state: g,
      get over() { return g.over; },
      get score() { return Math.floor(g.score); },
      summary() {
        let md = 0, fl = 0; for (const k in save.best) { md += save.best[k].medal; fl++; }
        return g.missions + (g.missions === 1 ? ' mission' : ' missions') + ' flown this session \u00b7 ' + md + ' of 54 lanterns lit \u00b7 Vigil best wave ' + save.arena.wave;
      }
    };
  }

  AG.games.push({
    id: ID, title: 'Farstar', music: ID, tracks: ['farstar-brief', 'farstar-boss'], voices: LINES.map(l => l[0]), volume: 3, bloom: 0.22,
    genre: 'Space combat campaign',
    tagline: 'Fly for Lantern Flight in a branching eighteen-mission war for the last settled star. Escort, defend, scout, and take capital ships apart piece by piece. Lose a battle and the road changes.',
    accent: '#ffc46b', accent2: '#6fd6ff',
    controls: [['Fly', 'stick'], ['Fine aim', 'RS'], ['Throttle', 'RT2'], ['Brake', 'LT2'], ['Guns', 'A'], ['Missile (hold a lock)', 'X'], ['Boost', 'B'], ['Next target', 'Y'], ['Barrel roll', 'LB'], ['Switch guns', 'RB'], ['Objective \u00b7 wing order \u00b7 ordnance', 'DPAD'], ['Camera', 'R3']],
    tips: 'Flux bolts strip shields, the mass driver breaks hull. Capital ships are shielded until their emitters are gone: emitters, then engines, then the bridge. Dock at a friendly station to repair. A failed mission can be retried, or accepted, and the war takes a harder road.',
    create
  });
})();
