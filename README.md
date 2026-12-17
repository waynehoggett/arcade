# Afterglow Arcade

A full-screen arcade of original neon games, grouped by the era whose style of play they borrow. Built for a
controller (the standard Xbox layout used by the ROG Ally), with recorded music and sound effects, rumble,
and an offline copy. Keyboard works too.

| # | Game | Volume | Style of play |
|---|------|--------|---------------|
| 01 | **Lumen Siege** | 1 · early console era | Formation shooter: marching swarms, eroding barriers, power capsules |
| 02 | **Deepwatch** | 1 | Submarine rescue: pick up crew, manage oxygen, surface to deliver |
| 03 | **Torrent Run** | 1 | River-run shooter: fuel pontoons, floodgates, throttle for double score |
| 04 | **Sparkrunner** | 2 · 16-bit era | Side-scrolling platformer: double jump, dash, stomp chains, a beacon at the end of each stage |
| 05 | **Redline Dusk** | 2 | Checkpoint road racer: hills, traffic, close-pass bonuses, a clock to beat |
| 06 | **Emberkeep** | 2 | Dungeon action: three-swing sword combo, dash, a warden every fifth chamber |

Volume 3 (32-bit era: racer, anti-grav racer, 3D platformer, arena shooter) is planned next.

## Play

Run `node build.mjs`, then serve or open `dist/index.html`. The page itself makes no network requests beyond
the audio files beside it in `dist/audio/`; if those are missing it falls back to synthesised music and effects.
`node build.mjs --offline` also writes `dist/afterglow-arcade.html`, a single file with the audio inside, which is
the same file the in-page **Save offline copy** button produces.

On-screen prompts show Xbox buttons by default (Settings > Button prompts switches them to keyboard keys).

| Action | Controller | Keyboard |
|--------|-----------|----------|
| Move / steer | Left stick or D-pad | Arrows or WASD |
| Fire / jump / sword / accelerate / confirm | A (also X, RB, RT) | Space or Z / Enter |
| Dash / brake | B (also Y, LB, LT) | X |
| Pause | Menu (Start) | Esc or P |
| Back | B | Esc |
| Next / previous game, jump between volumes | D-pad or stick left/right, up/down | Arrows |
| Settings (arcade screen) | Y | O |
| Full screen | View | F |
| Save offline copy (arcade screen) | X | L |

The pause menu has **Music** and **Sound effects** switches; Settings adds separate volumes, rumble strength
(Off, Light, Full), glow, screen shake and full-screen options. Rumble uses the Gamepad API's dual-rumble effect.
Best scores and settings are kept in the browser's local storage.

## Hosting

`wrangler.jsonc` serves `dist/` as static files on Cloudflare Workers (build command `node build.mjs`, deploy
command `npx wrangler deploy`). On its own URL the arcade registers `sw.js`, which saves the page, audio and icons
on first visit so later visits work with no connection, and `manifest.webmanifest` lets the browser install it as
an app that launches full screen. Neither is used inside a frame or from a saved file.

## Sound

Music (one looping track per game plus the arcade screen) and the larger effects are MP3s in `src/audio/`,
generated with ElevenLabs. Small effects (shots, jumps, pickups, menu blips) and the racer's engine note are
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
  js/shell.js           arcade screen, attract mode, pause, settings, full screen, offline copy
  js/games/*.js         one file per game; each registers itself with AG.games
```

A game is an object pushed onto `AG.games` (with a `volume` number for its era) whose `create()` returns
`{ update(dt, ctl), draw(ctx), ai(ctl, dt), over, score, summary() }`.
`ai` drives the game when it runs as the menu's attract mode.

## Fonts

Unbounded and Chakra Petch, both under the SIL Open Font License (see `src/fonts/`).
