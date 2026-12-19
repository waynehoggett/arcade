# Afterglow Arcade

A full-screen arcade of original neon games, grouped by the era whose style of play they borrow. Built for a
controller (the standard Xbox layout used by the ROG Ally), with recorded music and sound effects, rumble,
and an offline copy. Keyboard works too.

| # | Game | Volume | Style of play |
|---|------|--------|---------------|
| 01 | **Lumen Siege** | 1 · early console era | Formation shooter: five sectors of five waves over a city whose lights you are keeping on, sixteen invader kinds in marching, wheeling and morphing formations, plated bulwarks, gun lines, a lance and flares, power capsules |
| 02 | **Deepwatch** | 1 | Submarine rescue: pick up crew, manage oxygen, surface to deliver; six power-ups from supply bubbles |
| 03 | **Torrent Run** | 1 | River-run shooter: fuel pontoons, floodgates, throttle for double score; six power-ups from supply skiffs |
| 04 | **Sparkrunner** | 2 · 16-bit era | Side-scrolling platformer: double jump, dash, stomp chains, a beacon at the end of each stage |
| 05 | **Redline Dusk** | 2 | Road-trip racer: 14 stages across five regions (coast, pines, rainy city, desert, mountain pass) with checkpoint sprints and pack races, slipstream and boost, stars, four cars, time attack and an endless open road |
| 06 | **Emberkeep** | 2 | Dungeon action: sword combo, dash, bolt and nova through four themed depths (crypt, cistern, frost vault, forge), twelve foes, four three-phase keepers, boons to choose and power-ups to grab |
| 07 | **Comet Lancer** | 2 | Side-scrolling shooter campaign: eight sectors each with its own scenery, hazards, set piece and multi-phase warden; an armoury of five gun lines and six systems, four ships, three difficulties. Story on the radio (subtitled) |
| 08 | **Prism Drop** | 2 | Falling-gem puzzler: match four of a colour, build chains, hold back the rising slag |
| 09 | **Brinebound** | 3 · 32-bit era | Ship combat adventure: silence the shore forts, sink what hunts you, reach the beacon. Weapon crates (chain shot, rockets, mortar, fire lance, maelstrom) chosen from a wheel |
| 10 | **Apex Drift** | 3 | Circuit drift racer: three laps against seven rivals, slides charge a boost, top three advance |
| 11 | **Skyline Dash** | 3 | 3D rooftop platformer: double jump, spin, moving and crumbling platforms, checkpoints |
| 12 | **Halcyon Rift** | 3 | Anti-gravity circuit racer: eight circuits over four venues, three speed classes, four craft, seven pick-ups, championships and a time trial with ghost |
| 13 | **Aussie Trail** | 3 | 3D platform adventure with seven Australian animals to choose from (quokka, wombat, echidna, platypus, emu, kangaroo, sugar glider), each with its own perk and unlocked along the way: 16 trails over three worlds with chases and guardians, opals and pods to find, three leaves a trail, narrated |
| 14 | **Farstar** | 3 | Space combat campaign: 18 missions over three acts on a branching road with four endings, capital ships taken apart piece by piece, wingmen, five craft, plus an endless arena. Story on the radio (subtitled) |
| 15 | **Vesper Patrol** | 3 | 3D patrol gunship over a night city: a twelve-mission, three-act story with scans, escorts, tails, defences and three boss craft; four weapons, a scanner and flares, upgrades, three difficulties. Briefings and radio are subtitled |
| 16 | **Beatline** | 4 · handheld era | Block-sweep puzzler: two-colour blocks fuse into squares and a line sweeps them away in time |
| 17 | **Pocket Brigades** | 4 · handheld era | Turn-based tactics with sprite-stacked toy armies: ten unit types a side with hard counters (infantry, engineers, vehicles, artillery, flak, gunships, fighters), hills, hollows, tall grass and line of fire, capturing towns, engineers that repair and raise barracks, factories, airfields and field defences, battle scenes you can switch off, a computer opponent. First playable: one skirmish map |
| 18 | **Grove Wardens** | 5 · download era | Tower defence on foot: walk a lantern-bearing warden, plant and grow eight kinds of tower, gather dew, nurture towers into free growths between waves and shake trees for hidden finds; 18 maps in three regions with boss finales, three difficulties, a lore tree of lasting upgrades, narrated |
| 19 | **Magma Lift** | 5 | Cave rescue shooter with flowing water, lava, coolant and gas that react with each other: 15 caverns in three zones, three bosses beaten with fluids, five tools, a workshop of upgrades. Story on the radio (subtitled) |

Volume 3 is drawn in low-poly 3D with WebGL2.

## Play

Run `node build.mjs`, then serve or open `dist/index.html`. The page itself makes no network requests beyond
the audio files beside it in `dist/audio/`; if those are missing it falls back to synthesised music and effects.
`node build.mjs --offline` also writes `dist/afterglow-arcade.html`, a single file with the audio inside, which is
the same file the in-page **Save offline copy** button produces.

On-screen prompts show Xbox buttons by default (Settings > Button prompts switches them to keyboard keys).

| Action | Controller | Keyboard |
|--------|-----------|----------|
| Move / steer | Left stick or D-pad | Arrows or WASD |
| Fire / jump / sword / rotate / accelerate / confirm | A (also X, RB, RT) | Space or Z / Enter |
| Dash / brake and drift / spin / powder keg | B (also Y, LB, LT) | X |
| Pause | Menu (Start) | Esc or P |
| Back | B | Esc |
| Next / previous game, jump between volumes | D-pad or stick left/right, up/down | Arrows |
| Settings (arcade screen) | Y | O |
| Full screen | View | F |
| Save offline copy (arcade screen) | X | L |

On the arcade screen an announcer names each game and its own music track fades in as you land on it.
The pause menu has **Music** and **Sound effects** switches and **Reload arcade**; Settings adds separate volumes,
the announcer switch, rumble strength
(Off, Light, Full), glow, screen shake and full-screen options. Rumble uses the Gamepad API's dual-rumble effect.
Best scores and settings are kept in the browser's local storage.

## Hosting

`wrangler.jsonc` serves `dist/` as static files on Cloudflare Workers (build command `node build.mjs`, deploy
command `npx wrangler deploy`). On its own URL the arcade registers `sw.js`, which saves the page, audio and icons
on first visit so later visits work with no connection, and `manifest.webmanifest` lets the browser install it as
an app that launches full screen. Neither is used inside a frame or from a saved file.

**Reload arcade** (pause menu and Settings) asks the service worker for the newest files, then shuts the running
copy down and starts the new page's styles, markup and scripts inside the same document, so the browser stays
in full screen. `build.mjs` stamps each page with a build id (`<meta name="ag-build">`); if the site has the
same id, nothing is reloaded. Long-lived listeners and timers go through `AG.on` and `AG.every` in `core.js`
so `AG.shutdown()` can remove them.

## Sound

Music (one looping track per game plus the arcade screen), the announcer's lines (`vo-*.mp3`) and the larger
effects are MP3s in `src/audio/`, generated with ElevenLabs. Small effects (shots, jumps, pickups, menu blips) and the racer's engine note are
synthesised live with Web Audio, and every recorded sound has a synthesised fallback.

## Build

```
node build.mjs
```

This inlines `src/arcade.css`, the fonts in `src/fonts/` and the scripts in `src/js/` into `dist/index.html`
and copies `src/audio/` to `dist/audio/`. Nothing is minified. Edit the files under `src/` and rebuild.

```
src/
  index.html            page skeleton (markup lives in a <template>)
  arcade.css            menu, overlays, type
  js/core.js            namespace, helpers, saved settings and scores
  js/input.js           keyboard + controller actions, rumble
  js/audio.js           recorded music on two cross-fading decks, sampled and synthesised effects
  audio/*.mp3           music tracks and the larger effects
  site/                 hosted-site extras: service worker, app manifest, icons
  js/gfx.js             canvas scaling, bloom, shake, particles, HUD helpers
  js/gl3d.js            small WebGL2 low-poly renderer for the 32-bit era games (flat shading, fog, water)
  js/shell.js           arcade screen, attract mode, pause, settings, full screen, offline copy
  js/games/*.js         one file per game; each registers itself with AG.games
```

A game is an object pushed onto `AG.games` (with a `volume` number for its era) whose `create()` returns
`{ update(dt, ctl), draw(ctx), ai(ctl, dt), over, score, summary() }`.
`ai` drives the game when it runs as the menu's attract mode. The 3D games build meshes with `AG.gl3d.geo()`,
render between `AG.gl3d.begin()` and `AG.gl3d.blit(ctx)`, then draw their HUD on the same 2D canvas; a game
can set `bloom` (0 to 1) to scale the glow pass.

For larger games:

- **Whole pad.** `ctl` also carries `rx, ry` (right stick), `lt, rt` (trigger pull, 0 to 1), and `ctl.pad.<name>`
  (held) / `ctl.hit.<name>` (pressed this frame) for `a b x y lb rb lt rt l3 r3 du dd dl dr`. Control prompts on
  the arcade screen can use the tokens `stick stickY A B X Y LB RB LT2 RT2 RS DPAD L3 R3` (`RT`/`LT` are the
  older "fire"/"secondary" prompts). In attract mode everything in `ctl` is cleared before `ai()` runs.
- **Saved progress.** `AG.store.get(id, fallback)` / `AG.store.set(id, value)` keep any plain JSON value per game
  (levels unlocked, medals, upgrades) beside the settings and scores.
- **Voice and extra music.** A definition can list `voices: ['xx-brief-1', ...]` (files `src/audio/vo-<id>.mp3`)
  and `tracks: ['xx-boss', ...]` (extra music files). `AG.audio.speak(id)` plays a line (never in attract mode,
  returns false if it could not), `AG.audio.speaking()` says whether one is playing, `AG.audio.hush()` stops it.
  Always show the words on screen as well: the voice can be switched off. The lines to record are kept as
  `src/voice/<game id>.json`: `[{ "id": "xx-brief-1", "who": "narrator", "text": "..." }]`.
- **Custom shading.** `AG.gl3d.material(glsl)`, `AG.gl3d.texture(w, h, floats)` and `AG.gl3d.drawWith(material,
  mesh, matrix, { u, tex, alpha, soft })` draw a mesh with its own fragment shader (see Brinebound's sea).
- **Sky and shadows.** `AG.gl3d.sky({ top, mid, hor, cloud, cloudSh, cloudAmt, stars, orb })` fills the view with a
  shaded sky (gradient, drifting cloud, stars, a sun or moon); `AG.gl3d.blob(matrix, alpha)` lays a soft round shadow.
  Both return false where they cannot draw, so a game can fall back to something plainer.

## Fonts

Unbounded and Chakra Petch, both under the SIL Open Font License (see `src/fonts/`).
