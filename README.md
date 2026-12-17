# Afterglow Arcade

A full-screen arcade of original neon games in the style of early console classics, built for a controller
(tested against the standard Xbox layout used by the ROG Ally) and playable with keyboard or touch menus.

| # | Game | Style of play |
|---|------|---------------|
| 01 | **Lumen Siege** | Formation shooter: marching swarms, eroding barriers, power capsules |
| 02 | **Deepwatch** | Submarine rescue: pick up crew, manage oxygen, surface to deliver |
| 03 | **Torrent Run** | River-run shooter: fuel pontoons, floodgates, throttle for double score |

Volume 2 (32-bit era: racer, anti-grav racer, 3D platformer, arena shooter) is planned next.

## Play

Open `dist/index.html` in a browser. It is one self-contained file with no network requests, so it also
works with no connection: copy it anywhere and open it.

| Action | Controller | Keyboard |
|--------|-----------|----------|
| Move / steer | Left stick or D-pad | Arrows or WASD |
| Fire / confirm | A (also X, RB, RT) | Space or Z / Enter |
| Pause | Menu (Start) | Esc or P |
| Back | B | Esc |
| Settings (arcade screen) | Y | O |
| Full screen | View | F |
| Save offline copy (arcade screen) | X | L |

Rumble uses the Gamepad API's dual-rumble effect and can be set to Off, Light or Full in Settings.
Best scores and settings are kept in the browser's local storage.

## Build

```
node build.mjs
```

This inlines `src/arcade.css`, the fonts in `src/fonts/` and the scripts in `src/js/` into `dist/index.html`.
Nothing is minified. Edit the files under `src/` and rebuild.

```
src/
  index.html            page skeleton (markup lives in a <template>)
  arcade.css            menu, overlays, type
  js/core.js            namespace, helpers, saved settings and scores
  js/input.js           keyboard + controller actions, rumble
  js/audio.js           synthesised effects and music (Web Audio, no sound files)
  js/gfx.js             canvas scaling, bloom, shake, particles, HUD helpers
  js/shell.js           arcade screen, attract mode, pause, settings, full screen, offline copy
  js/games/*.js         one file per game; each registers itself with AG.games
```

A game is an object pushed onto `AG.games` with a `create()` that returns `{ update(dt, ctl), draw(ctx), ai(ctl), over, score }`.
`ai` drives the game when it runs as the menu's attract mode.

## Fonts

Unbounded and Chakra Petch, both under the SIL Open Font License (see `src/fonts/`).
