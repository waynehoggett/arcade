'use strict';
/* Afterglow Arcade: input. Keyboard and controller become one set of actions; rumble lives here too.

   Controller (standard layout, as on the ROG Ally / Xbox pads):
     left stick or D-pad  move            A, X, RB, RT  fire / confirm
     B, Y, LB, LT         secondary       Menu (Start)  pause
     B                    back in menus   View          full screen
     Y                    settings (arcade screen)

   Games that need more than move / fire / secondary read the buttons one by one from input.btn (held) and
   input.btnHit (pressed this frame): a b x y lb rb lt rt l3 r3 du dd dl dr, plus the right stick (rx, ry)
   and how far each trigger is pulled (ltv, rtv, 0..1).
   Keys for those: Space/Z a, X/Shift b, C x, V y, Q lb, E rb, R lt, T rt, G l3, H r3, I J K L right stick, 1 2 3 4 D-pad.
*/
(function () {
  const { clamp } = AG.u;
  const ACTIONS = ['up', 'down', 'left', 'right', 'fire', 'alt', 'confirm', 'back', 'pause', 'fs', 'settings', 'offline'];

  const KEYMAP = {
    up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
    fire: ['Space', 'KeyZ'], alt: ['KeyX', 'ShiftLeft', 'ShiftRight'],
    confirm: ['Enter', 'NumpadEnter', 'Space'], back: ['Escape', 'Backspace'], pause: ['Escape', 'KeyP'],
    fs: ['KeyF'], settings: ['KeyO'], offline: ['KeyL']
  };
  const PADMAP = {
    up: [12], down: [13], left: [14], right: [15],
    fire: [0, 2, 5, 7], alt: [1, 3, 4, 6],
    confirm: [0], back: [1], pause: [9], fs: [8], settings: [3], offline: [2]
  };
  const BUTTONS = {
    a: [0, ['Space', 'KeyZ']], b: [1, ['KeyX', 'ShiftLeft', 'ShiftRight']], x: [2, ['KeyC']], y: [3, ['KeyV']],
    lb: [4, ['KeyQ']], rb: [5, ['KeyE']], lt: [6, ['KeyR']], rt: [7, ['KeyT']], l3: [10, ['KeyG']], r3: [11, ['KeyH']],
    du: [12, ['Digit1']], dd: [13, ['Digit2']], dl: [14, ['Digit3']], dr: [15, ['Digit4']]
  };
  const BNAMES = Object.keys(BUTTONS);
  const BLOCK_DEFAULT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Backspace']);

  const keys = new Set();      // keys held now
  const tapped = new Set();    // keys that went down since the last poll (so a quick tap is never missed)
  const held = {}, prev = {}, hit = {}, rep = {}, holdT = {};
  ACTIONS.forEach(a => { held[a] = prev[a] = hit[a] = rep[a] = false; holdT[a] = 0; });

  const input = AG.input = {
    mx: 0, my: 0,              // analogue move vector, -1..1
    rx: 0, ry: 0,              // right stick (keys I J K L)
    ltv: 0, rtv: 0,            // triggers, 0..1
    btn: {}, btnHit: {},       // single buttons: held now, pressed this frame
    held, hit, rep,            // per action: held now, pressed this frame, pressed-or-repeating (menus)
    device: 'keys',            // 'keys' or 'pad': whichever was used last, drives the on-screen glyphs
    pad: null, padName: '', padBlocked: false,
    anyHit: false,
    onDevice: null,            // shell hooks
    onPadPress: null
  };

  BNAMES.forEach(n => { input.btn[n] = input.btnHit[n] = false; });

  AG.on(window, 'keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (BLOCK_DEFAULT.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code); tapped.add(e.code);
    setDevice('keys');
  });
  AG.on(window, 'keyup', e => keys.delete(e.code));
  AG.on(window, 'blur', () => { keys.clear(); tapped.clear(); });
  AG.onShutdown(() => { input.rumbleStop(); });

  function setDevice(d) {
    if (input.device === d) return;
    input.device = d;
    if (input.onDevice) input.onDevice(d);
  }

  /* ---- controller ---- */
  let padIndex = -1;
  function readPads() {
    if (input.padBlocked || !navigator.getGamepads) return null;
    let list;
    try { list = navigator.getGamepads(); }
    catch (e) { input.padBlocked = true; return null; }   // the frame's permissions policy refused the Gamepad API
    if (!list) return null;
    let first = null;
    for (let i = 0; i < list.length; i++) {
      const gp = list[i];
      if (!gp || !gp.connected || gp.buttons.length < 4) continue;
      if (!first) first = gp;
      // follow whichever pad is actually being used
      for (let b = 0; b < gp.buttons.length; b++) if (gp.buttons[b].pressed) { padIndex = i; break; }
    }
    const current = padIndex >= 0 ? list[padIndex] : null;
    if (current && current.connected) return current;
    padIndex = first ? first.index : -1;
    return first;
  }
  const btn = (gp, i) => { const b = gp.buttons[i]; return !!b && (b.pressed || b.value > 0.45); };

  input.poll = function (dt) {
    const gp = readPads();
    if (gp !== input.pad && (!gp || !input.pad || gp.id !== input.pad.id)) {
      input.padName = gp ? gp.id.replace(/\s*\(.*?\)\s*/g, ' ').trim() : '';
      if (input.onDevice) input.onDevice(input.device);
    }
    input.pad = gp;

    let sx = 0, sy = 0, padActive = false;
    if (gp) {
      sx = gp.axes[0] || 0; sy = gp.axes[1] || 0;
      const m = Math.hypot(sx, sy), DEAD = 0.2;
      if (m < DEAD) { sx = 0; sy = 0; }
      else { const k = Math.min(1, (m - DEAD) / (1 - DEAD)) / m; sx *= k; sy *= k; padActive = true; }
    }

    input.anyHit = false;
    let padPressed = false;
    for (const a of ACTIONS) {
      let down = false, viaPad = false;
      for (const c of KEYMAP[a]) if (keys.has(c) || tapped.has(c)) { down = true; break; }
      if (gp) {
        for (const i of PADMAP[a]) if (btn(gp, i)) { down = true; viaPad = true; break; }
        if (!viaPad) {
          if (a === 'left' && sx < -0.55) { down = true; viaPad = true; }
          else if (a === 'right' && sx > 0.55) { down = true; viaPad = true; }
          else if (a === 'up' && sy < -0.55) { down = true; viaPad = true; }
          else if (a === 'down' && sy > 0.55) { down = true; viaPad = true; }
        }
      }
      prev[a] = held[a];
      held[a] = down;
      hit[a] = down && !prev[a];
      // menu auto-repeat: first press, then repeats after a short hold
      rep[a] = hit[a];
      if (down) {
        holdT[a] += dt;
        if (holdT[a] > 0.38) { holdT[a] -= 0.11; rep[a] = true; }
      } else holdT[a] = 0;
      if (hit[a]) { input.anyHit = true; if (viaPad) padPressed = true; }
      if (viaPad) padActive = true;
    }
    // single buttons, the right stick and the triggers
    let rx = 0, ry = 0, ltv = 0, rtv = 0;
    for (const n of BNAMES) {
      const def = BUTTONS[n];
      let down = false;
      for (const c of def[1]) if (keys.has(c) || tapped.has(c)) { down = true; break; }
      if (!down && gp && btn(gp, def[0])) { down = true; padActive = true; }
      input.btnHit[n] = down && !input.btn[n];
      input.btn[n] = down;
    }
    if (gp) {
      rx = gp.axes[2] || 0; ry = gp.axes[3] || 0;
      const m = Math.hypot(rx, ry), DEAD = 0.22;
      if (m < DEAD) { rx = 0; ry = 0; } else { const k = Math.min(1, (m - DEAD) / (1 - DEAD)) / m; rx *= k; ry *= k; padActive = true; }
      ltv = gp.buttons[6] ? gp.buttons[6].value || (gp.buttons[6].pressed ? 1 : 0) : 0;
      rtv = gp.buttons[7] ? gp.buttons[7].value || (gp.buttons[7].pressed ? 1 : 0) : 0;
    }
    if (!rx && !ry) { rx = (keys.has('KeyL') ? 1 : 0) - (keys.has('KeyJ') ? 1 : 0); ry = (keys.has('KeyK') ? 1 : 0) - (keys.has('KeyI') ? 1 : 0); }
    input.rx = clamp(rx, -1, 1); input.ry = clamp(ry, -1, 1);
    input.ltv = Math.max(ltv, input.btn.lt && !ltv ? 1 : 0); input.rtv = Math.max(rtv, input.btn.rt && !rtv ? 1 : 0);
    tapped.clear();

    // move vector: the stick if it is in use, otherwise D-pad / keys
    let mx = sx, my = sy;
    if (!mx && !my) {
      mx = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      my = (held.down ? 1 : 0) - (held.up ? 1 : 0);
    }
    input.mx = clamp(mx, -1, 1); input.my = clamp(my, -1, 1);

    if (padActive) setDevice('pad');
    if (padPressed && input.onPadPress) input.onPadPress();
  };

  /* ---- rumble ----
     strong = low, heavy motor; weak = high, buzzy motor (0..1 each). A lighter effect never cuts off a heavier one. */
  let rumbleEnd = 0, rumbleLevel = 0;
  input.rumble = function (strong, weak, ms, force) {
    if (AG.demo && !force) return;      // the attract mode never shakes the pad; settings can ask for a test pulse
    const level = AG.settings.rumble;
    const gp = input.pad;
    if (!level || !gp) return;
    const k = level === 1 ? 0.5 : 1;
    const now = performance.now();
    const power = Math.max(strong, weak * 0.6);
    if (now < rumbleEnd && power < rumbleLevel) return;
    rumbleEnd = now + ms; rumbleLevel = power;
    const act = gp.vibrationActuator;
    try {
      if (act && act.playEffect) {
        const p = act.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: clamp(strong * k, 0, 1), weakMagnitude: clamp(weak * k, 0, 1) });
        if (p && p.catch) p.catch(() => {});
      } else if (act && act.pulse) {
        act.pulse(clamp(power * k, 0, 1), ms);
      } else if (gp.hapticActuators && gp.hapticActuators[0]) {
        gp.hapticActuators[0].pulse(clamp(power * k, 0, 1), ms);
      }
    } catch (e) { /* this pad cannot rumble */ }
  };
  input.rumbleStop = function () {
    rumbleEnd = 0; rumbleLevel = 0;
    const gp = input.pad, act = gp && gp.vibrationActuator;
    try { if (act && act.reset) { const p = act.reset(); if (p && p.catch) p.catch(() => {}); } } catch (e) { /* ignore */ }
  };
  input.canRumble = () => !!(input.pad && (input.pad.vibrationActuator || input.pad.hapticActuators));
})();
