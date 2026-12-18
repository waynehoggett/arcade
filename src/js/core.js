'use strict';
/* Afterglow Arcade: core. Shared namespace, math helpers, saved settings and scores. */
(function () {
  const AG = window.AG = {
    W: 1920, H: 1080,      // every game draws in this 16:9 world, scaled to the screen
    games: [],             // game definitions register themselves here
    demo: false,           // true while a game is running as the menu's attract mode
    audioFiles: true       // recorded music and effects ship beside the page (audio/*.mp3)
  };

  /* ---- lifetime: long-lived listeners and timers are registered here, so the arcade can be shut down cleanly
     and a newer copy started in the same page (Reload in the pause menu) without leaving full screen ---- */
  const hooks = [], timers = [], closers = [];
  AG.dead = false;
  AG.on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); hooks.push([target, type, fn, opts]); };
  AG.every = (fn, ms) => { const id = setInterval(fn, ms); timers.push(id); return id; };
  AG.onShutdown = fn => { closers.push(fn); };
  AG.shutdown = () => {
    AG.dead = true;
    for (const [target, type, fn, opts] of hooks) { try { target.removeEventListener(type, fn, opts); } catch (e) { /* ignore */ } }
    for (const id of timers) clearInterval(id);
    for (const fn of closers) { try { fn(); } catch (e) { /* ignore */ } }
    hooks.length = timers.length = closers.length = 0;
  };

  const TAU = Math.PI * 2;
  AG.u = {
    TAU,
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
    lerp: (a, b, t) => a + (b - a) * t,
    rand: (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a)),
    randi: (a, b) => Math.floor(a + Math.random() * (b - a + 1)),
    pick: arr => arr[Math.floor(Math.random() * arr.length)],
    chance: p => Math.random() < p,
    approach: (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t)),
    // frame-rate independent smoothing toward a target
    damp: (v, t, k, dt) => v + (t - v) * (1 - Math.exp(-k * dt)),
    smooth: t => t * t * (3 - 2 * t),
    // small seeded generator, used where a level must rebuild identically
    rng(seed) {
      let s = seed >>> 0;
      return function () {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    fmt: n => Math.floor(n).toLocaleString('en-US')
  };

  /* ---- saved data (this browser only) ---- */
  const KEY = 'afterglow-arcade.v1';
  const defaults = { music: 7, sfx: 8, musicOn: true, sfxOn: true, rumble: 2, bloom: true, shake: true, autofs: true, prompts: 'xbox', voice: true };
  let data = { settings: {}, scores: {}, progress: {} };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') data = { settings: parsed.settings || {}, scores: parsed.scores || {}, progress: parsed.progress || {} };
    }
  } catch (e) { /* storage unavailable: play on without saving */ }

  AG.settings = Object.assign({}, defaults, data.settings);
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ settings: AG.settings, scores: data.scores, progress: data.progress })); } catch (e) { /* ignore */ }
  }
  AG.saveSettings = save;
  AG.scores = {
    get: id => data.scores[id] || 0,
    submit(id, score) {
      score = Math.floor(score);
      if (score > (data.scores[id] || 0)) { data.scores[id] = score; save(); return true; }
      return false;
    },
    reset() { data.scores = {}; save(); }
  };
  /* ---- a game's own saved progress (levels unlocked, medals, upgrades): any plain JSON value per game id ---- */
  AG.store = {
    get(id, fallback) { const v = data.progress[id]; return v === undefined ? fallback : JSON.parse(JSON.stringify(v)); },
    set(id, value) { data.progress[id] = value; save(); },
    reset() { data.progress = {}; save(); }
  };
})();
