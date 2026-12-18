'use strict';
/* Afterglow Arcade: the shell. Arcade screen with a live attract mode, game lifecycle, pause, results,
   settings, full screen and the offline copy. Everything is reachable from a controller. */
(function () {
  const { clamp, fmt } = AG.u;
  const input = AG.input, audio = AG.audio, gfx = AG.gfx, fx = AG.fx, sfx = AG.sfx;
  const $ = id => document.getElementById(id);
  const OFFLINE_COPY = !!window.AG_OFFLINE;
  const VOLUMES = { 1: 'Early console era', 2: '16-bit era', 3: '32-bit era', 4: 'Handheld era', 5: 'Download era' };

  // the page's markup lives in a template so the offline copy can be rebuilt from it untouched
  document.body.appendChild($('shell-template').content.cloneNode(true));
  const stage = $('stage');

  let state = 'menu';            // menu | playing | paused | results
  let modal = null;              // open overlay: { el, items, idx, back }
  let sel = 0, def = null, game = null;
  let veil = 1;                  // black fade over the canvas when the scene changes
  let downloads = null, wake = null, resetArmed = 0, toastT = 0, saving = false;
  let dead = false;              // set when this copy of the arcade is shut down to make way for a newer one
  let browsed = false, welcomed = false, tuneT = 0;   // arcade-screen music and announcer
  const BOOT = window.AG_BOOT || null; window.AG_BOOT = null;   // left behind by Reload: what the last copy had selected
  /* what a game is handed each frame. The first six are all the early games need; the rest are for games that use
     the whole pad: rx/ry right stick, lt/rt trigger pull 0..1, pad.<name> held and hit.<name> pressed this frame
     for a b x y lb rb lt rt l3 r3 du dd dl dr. In attract mode everything is cleared and the game's ai() fills it in. */
  const BN = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'l3', 'r3', 'du', 'dd', 'dl', 'dr'];
  const ctl = { mx: 0, my: 0, fire: false, alt: false, fireHit: false, altHit: false, rx: 0, ry: 0, lt: 0, rt: 0, pad: {}, hit: {} };
  function clearCtl() { ctl.mx = ctl.my = ctl.rx = ctl.ry = ctl.lt = ctl.rt = 0; ctl.fire = ctl.alt = ctl.fireHit = ctl.altHit = false; for (const n of BN) ctl.pad[n] = ctl.hit[n] = false; }
  function readCtl() {
    ctl.mx = input.mx; ctl.my = input.my; ctl.fire = input.held.fire; ctl.alt = input.held.alt; ctl.fireHit = input.hit.fire; ctl.altHit = input.hit.alt;
    ctl.rx = input.rx; ctl.ry = input.ry; ctl.lt = input.ltv; ctl.rt = input.rtv;
    for (const n of BN) { ctl.pad[n] = input.btn[n]; ctl.hit[n] = input.btnHit[n]; }
  }
  clearCtl();

  /* ---------- layout: a 16:9 stage, 1rem = 10 stage pixels ---------- */
  function layout() {
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    const s = Math.max(0.1, Math.min(vw / AG.W, vh / AG.H));
    document.documentElement.style.fontSize = (s * 10) + 'px';
    gfx.resize(AG.W * s, AG.H * s);
  }

  /* ---------- button prompts: Xbox layout unless the player asks for keyboard ---------- */
  const GLYPH = {
    stick: ['LS', 'Arrows'], stickY: ['LS \u2191\u2193', '\u2191 \u2193'], A: ['A', 'Space'], B: ['B', 'X'],
    RT: ['RT', 'Space'], LT: ['LT', 'X'],
    // for games that read single buttons (ctl.pad / ctl.hit)
    RS: ['RS', 'I J K L'], X: ['X', 'C'], Y: ['Y', 'V'], LB: ['LB', 'Q'], RB: ['RB', 'E'], LT2: ['LT', 'R'], RT2: ['RT', 'T'], DPAD: ['D-pad', '1 2 3 4'], L3: ['LS click', 'G'], R3: ['RS click', 'H']
  };
  function applyPrompts() { document.body.dataset.device = AG.settings.prompts === 'keys' ? 'keys' : 'pad'; }
  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return (n >> 16) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255); }

  /* ---------- arcade screen ---------- */
  function buildRail() {
    const rail = $('rail');
    AG.games.forEach((d, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'card'; b.style.setProperty('--c', d.accent);
      b.innerHTML = '<span class="num"></span><span class="name"></span><span class="kind"></span><span class="score"></span><span class="vol"></span>';
      b.children[0].textContent = String(i + 1).padStart(2, '0');
      b.children[1].textContent = d.title;
      b.children[2].textContent = d.genre;
      b.children[4].textContent = 'Vol ' + (d.volume || 1);
      b.addEventListener('click', () => { if (sel === i) play(); else select(i); });
      rail.appendChild(b);
      d._card = b;
    });
    const soon = document.createElement('div');
    soon.className = 'card soon';
    soon.innerHTML = '<span class="num">+</span><span class="name">More to come</span><span class="kind">Anti-grav racer, arena shooter</span><span class="score">In development</span>';
    rail.appendChild(soon);
  }
  function refreshScores() {
    AG.games.forEach(d => { d._card.children[3].textContent = 'Best ' + fmt(AG.scores.get(d.id)); });
    if (def) $('g-best').textContent = fmt(AG.scores.get(def.id));
  }
  function select(i, quiet) {
    const n = AG.games.length;
    sel = (i + n) % n; def = AG.games[sel];
    document.documentElement.style.setProperty('--accent', def.accent);
    document.documentElement.style.setProperty('--accent-rgb', hexRgb(def.accent));
    document.documentElement.style.setProperty('--accent-2', def.accent2);
    AG.games.forEach((d, k) => d._card.setAttribute('aria-current', k === sel ? 'true' : 'false'));
    // keep the chosen card in view inside the rail without moving the page
    const rail = $('rail'), card = def._card;
    const to = card.offsetLeft - (rail.clientWidth - card.offsetWidth) / 2;
    try { rail.scrollTo({ left: to, behavior: quiet ? 'auto' : 'smooth' }); } catch (e) { rail.scrollLeft = to; }
    const vol = def.volume || 1;
    $('g-volume').textContent = 'Volume ' + vol + ' \u00b7 ' + VOLUMES[vol];
    $('g-index').textContent = String(sel + 1).padStart(2, '0') + ' / ' + String(n).padStart(2, '0');
    $('g-genre').textContent = def.genre;
    const t = $('g-title'); t.textContent = def.title;
    t.classList.remove('swap'); void t.offsetWidth; t.classList.add('swap');
    $('g-tagline').textContent = def.tagline;
    const ul = $('g-controls'); ul.textContent = '';
    for (const [label, key] of def.controls) {
      const li = document.createElement('li'), gl = document.createElement('span');
      gl.className = 'glyph'; gl.dataset.pad = GLYPH[key][0]; gl.dataset.keys = GLYPH[key][1];
      li.appendChild(gl); li.appendChild(document.createTextNode(label));
      ul.appendChild(li);
    }
    refreshScores();
    startDemo();
    if (!quiet) { sfx.move(); browsed = true; tuneT = 0.42; }
  }
  /* up / down jump between volumes */
  function jumpVolume(dir) {
    const vol = def.volume || 1;
    const vols = Array.from(new Set(AG.games.map(d => d.volume || 1)));
    const next = vols[(vols.indexOf(vol) + dir + vols.length) % vols.length];
    select(AG.games.findIndex(d => (d.volume || 1) === next));
  }
  function startDemo() {
    AG.demo = true; fx.reset(); veil = 1;
    gfx.bloomK = def.bloom === undefined ? 1 : def.bloom;
    game = def.create();
    // the arcade's own theme plays until the player starts browsing; after that each game brings its own track
    audio.music.duck = 1;
    if (!browsed) audio.music.play('menu'); else if (tuneT <= 0) audio.music.play(def.music);
  }

  /* ---------- game lifecycle ---------- */
  function setState(s) { state = s; stage.dataset.state = s; }
  function play() {
    closeModal(true);
    browsed = true; welcomed = true; tuneT = 0; audio.hush();
    AG.demo = false; fx.reset(); veil = 1;
    gfx.bloomK = def.bloom === undefined ? 1 : def.bloom;
    game = def.create();
    setState('playing');
    audio.unlock(); audio.preload(); sfx.start();
    audio.music.duck = 1; audio.music.play(def.music);
    input.rumble(0.3, 0.6, 140);
    if (AG.settings.autofs !== false && !isFullscreen()) enterFullscreen(true);
    holdWake();
    setTimeout(() => { if (audio.locked && state === 'playing') toast('Sound is waiting: tap the screen once to switch it on'); }, 900);
  }
  function pause() {
    if (state !== 'playing') return;
    setState('paused'); input.rumbleStop(); audio.holdVoice(true);
    audio.music.duck = 0.35;
    $('pause-game').textContent = def.title;
    $('pause-reload').hidden = !canReload();
    renderSettings();
    openModal('pause', resume);
    sfx.back();
  }
  function resume() { closeModal(true); setState('playing'); audio.music.duck = 1; audio.holdVoice(false); sfx.select(); }
  function quit() {
    closeModal(true); setState('menu'); input.rumbleStop(); releaseWake(); audio.hush();
    refreshScores(); startDemo();
  }
  function finish() {
    const score = Math.floor(game.score), isBest = AG.scores.submit(def.id, score);
    setState('results'); input.rumbleStop();
    $('res-game').textContent = def.title;
    $('res-summary').textContent = game.summary ? game.summary() : '';
    $('res-score').textContent = fmt(score);
    $('res-best').textContent = fmt(AG.scores.get(def.id));
    $('res-flag').hidden = !isBest || score === 0;
    audio.music.stop(); audio.hush();
    if (isBest && score > 0) sfx.extra(); else sfx.over();
    openModal('results', quit);
  }

  /* ---------- overlays, driven by D-pad / stick / keys / touch ---------- */
  function openModal(id, back, parent) {
    const el = $(id);
    if (modal) modal.el.hidden = true;
    el.hidden = false;
    const items = Array.from(el.querySelectorAll('[data-nav]')).filter(b => !b.hidden);
    modal = { id, el, items, idx: 0, back, parent: parent || null };
    stage.classList.add('has-modal');
    focusItem(0);
  }
  function closeModal(all) {
    if (!modal) return;
    modal.el.hidden = true;
    const parent = modal.parent;
    modal = null;
    stage.classList.remove('has-modal');
    if (parent && !all) { openModal(parent.id, parent.back, parent.parent); focusItem(parent.idx); }
  }
  function focusItem(i) {
    const n = modal.items.length;
    modal.idx = (i + n) % n;
    modal.items.forEach((b, k) => b.classList.toggle('focus', k === modal.idx));
  }
  function updateModal() {
    if (input.rep.up) { focusItem(modal.idx - 1); sfx.move(); }
    if (input.rep.down) { focusItem(modal.idx + 1); sfx.move(); }
    const item = modal.items[modal.idx];
    if (item.dataset.set && (input.rep.left || input.rep.right)) changeSetting(item.dataset.set, input.rep.right ? 1 : -1);
    if (input.hit.confirm) activate(item);
    else if (input.hit.back || (input.hit.pause && state !== 'results')) { sfx.back(); modal.back(); }
  }
  function activate(item) {
    if (item.dataset.set) return changeSetting(item.dataset.set, 1, true);
    sfx.select();
    switch (item.dataset.act) {
      case 'resume': resume(); break;
      case 'restart': case 'again': play(); break;
      case 'settings': openSettings(); break;
      case 'quit': quit(); break;
      case 'reload': reloadArcade(); break;
      case 'close': modal.back(); break;
    }
  }
  AG.on(document, 'click', e => {
    const b = e.target.closest('[data-nav]');
    if (!b || !modal) return;
    const i = modal.items.indexOf(b);
    if (i >= 0) { focusItem(i); activate(b); }
  });
  AG.on(document, 'pointermove', e => {
    if (!modal || e.pointerType !== 'mouse') return;
    const b = e.target.closest && e.target.closest('[data-nav]');
    const i = b ? modal.items.indexOf(b) : -1;
    if (i >= 0 && i !== modal.idx) focusItem(i);
  });

  /* ---------- settings (the sound switches also sit in the pause menu) ---------- */
  function openSettings() {
    const parent = modal;
    $('set-offline-row').hidden = !canSaveOffline();
    $('set-reload-row').hidden = !canReload();
    refreshInstall();
    resetArmed = 0;
    renderSettings();
    openModal('settings', () => { AG.saveSettings(); closeModal(false); }, parent);
  }
  function meter(v) { let h = '<span class="meter">'; for (let i = 1; i <= 10; i++) h += '<i' + (i <= v ? ' class="on"' : '') + '></i>'; return h + '</span>' + v; }
  function onOff(el, on) { el.textContent = on ? 'On' : 'Off'; el.classList.toggle('off', !on); }
  function renderSettings() {
    const s = AG.settings;
    for (const el of document.querySelectorAll('[data-val="musicOn"]')) onOff(el, s.musicOn !== false);
    for (const el of document.querySelectorAll('[data-val="sfxOn"]')) onOff(el, s.sfxOn !== false);
    $('set-music').innerHTML = meter(s.music);
    $('set-sfx').innerHTML = meter(s.sfx);
    $('set-voice').textContent = s.voice !== false ? 'On' : 'Off';
    $('set-rumble').textContent = ['Off', 'Light', 'Full'][s.rumble] + (input.pad && !input.canRumble() ? ' (this controller has no rumble)' : '');
    $('set-prompts').textContent = s.prompts === 'keys' ? 'Keyboard' : 'Xbox controller';
    $('set-bloom').textContent = s.bloom ? 'On' : 'Off (faster)';
    $('set-shake').textContent = s.shake ? 'On' : 'Off';
    $('set-autofs').textContent = s.autofs !== false ? 'On' : 'Off';
    $('set-fs').textContent = isFullscreen() ? 'On' : 'Off';
    $('set-reset').textContent = resetArmed ? 'Press again to clear' : '';
  }
  function changeSetting(key, dir, pressed) {
    const s = AG.settings;
    if (key !== 'reset') resetArmed = 0;
    if (key === 'music' || key === 'sfx') {
      s[key] = pressed ? (s[key] >= 10 ? 0 : s[key] + 1) : clamp(s[key] + dir, 0, 10);
      if (s[key] > 0) s[key + 'On'] = true;
      audio.applyVolumes(); if (key === 'sfx') sfx.pickup(); else sfx.move();
    } else if (key === 'musicOn' || key === 'sfxOn') {
      const volKey = key === 'musicOn' ? 'music' : 'sfx';
      s[key] = s[key] === false;
      if (s[key] && s[volKey] === 0) s[volKey] = 6;
      audio.applyVolumes(); sfx.move();
    } else if (key === 'voice') {
      s.voice = s.voice === false; sfx.move();
      if (s.voice) audio.say(state === 'menu' && def ? def.id : 'welcome'); else audio.hush();
    } else if (key === 'rumble') {
      s.rumble = (s.rumble + dir + 3) % 3; sfx.move();
      input.rumbleStop(); input.rumble(0.8, 0.8, 220, true);
    } else if (key === 'prompts') { s.prompts = s.prompts === 'keys' ? 'xbox' : 'keys'; applyPrompts(); sfx.move(); }
    else if (key === 'bloom' || key === 'shake') { s[key] = !s[key]; sfx.move(); }
    else if (key === 'autofs') { s.autofs = s.autofs === false; sfx.move(); }
    else if (key === 'fs') { toggleFullscreen(); sfx.move(); }
    else if (key === 'offline') { if (pressed) saveOffline(); }
    else if (key === 'install') { if (pressed) installApp(); }
    else if (key === 'reload') { if (pressed) reloadArcade(); }
    else if (key === 'reset') {
      if (!pressed) return;
      if (resetArmed) { AG.scores.reset(); resetArmed = 0; refreshScores(); toast('Best scores cleared'); sfx.back(); }
      else { resetArmed = 1; sfx.move(); }
    }
    AG.saveSettings(); renderSettings(); refreshChips();
  }

  /* ---------- full screen ---------- */
  const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  function enterFullscreen(quiet) {
    const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
    const fail = () => { if (!quiet) toast('Full screen needs a tap on the screen in this view'); };
    if (!req) return fail();
    try { const p = req.call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(fail); } catch (e) { fail(); }
  }
  function toggleFullscreen() {
    if (isFullscreen()) { const ex = document.exitFullscreen || document.webkitExitFullscreen; try { const p = ex.call(document); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ } }
    else enterFullscreen(false);
  }
  function onFsChange() {
    $('fs-label').textContent = isFullscreen() ? 'Leave full screen' : 'Full screen';
    if (modal && modal.id === 'settings') renderSettings();
    layout();
  }
  AG.on(document, 'fullscreenchange', onFsChange);
  AG.on(document, 'webkitfullscreenchange', onFsChange);

  /* keep the handheld's screen awake during play (ignored where not allowed) */
  function holdWake() { try { if (navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(w => { wake = w; w.addEventListener('release', () => { wake = null; }); }).catch(() => {}); } catch (e) { /* ignore */ } }
  function releaseWake() { try { if (wake) wake.release(); } catch (e) { /* ignore */ } wake = null; }

  /* ---------- offline copy: rebuild this page as one self-contained file, music included ---------- */
  function buildOfflineHtml(pack) {
    const close = '</' + 'script>';
    const css = Array.from(document.querySelectorAll('style[data-app]')).map(s => '<style data-app>' + s.textContent + '</' + 'style>').join('\n');
    const js = Array.from(document.querySelectorAll('script[data-app]')).map(s => '<script data-app>' + s.textContent + close).join('\n');
    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Afterglow Arcade</title>\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n' + css + '\n</head>\n<body>\n' +
      '<template id="shell-template">' + $('shell-template').innerHTML + '</template>\n' +
      '<script>window.AG_OFFLINE = true; window.AG_AUDIO = ' + JSON.stringify(pack || {}) + ';' + close + '\n' + js + '\n</body>\n</html>\n';
  }
  /* read every audio file back as a data: URI so the saved copy needs nothing beside it */
  async function audioPack() {
    if (window.AG_AUDIO) return window.AG_AUDIO;
    const pack = {};
    await Promise.all(audio.files.map(async name => {
      try {
        const res = await fetch('audio/' + name + '.mp3');
        if (!res.ok) return;
        const blob = await res.blob();
        pack[name] = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^;,]*/, 'data:audio/mpeg')); r.onerror = no; r.readAsDataURL(blob); });
      } catch (e) { /* that file stays out; the copy falls back to synthesised sound for it */ }
    }));
    return pack;
  }
  const inArtifact = () => !!(window.claude && window.claude.use);
  function canSaveOffline() { return !OFFLINE_COPY && location.protocol !== 'file:' && (inArtifact() ? !!downloads : true); }
  async function saveOffline() {
    if (!canSaveOffline() || saving) return;
    saving = true;
    const name = 'afterglow-arcade.html';
    toast('Packing the arcade and its music into one file\u2026');
    try {
      const blob = new Blob([buildOfflineHtml(await audioPack())], { type: 'text/html' });
      if (downloads) await downloads.save({ filename: name, data: blob });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
      toast('Saved ' + name + '. Open that file in your browser to play with no connection.');
    } catch (e) {
      if (!(e && e.code === 'declined')) toast('This view could not save the file. Try again from the artifact page in a browser.');
    }
    saving = false;
  }
  /* ---------- the hosted site: saved on this device by a service worker, installable as an app ---------- */
  let framed = true;
  try { framed = window.top !== window; } catch (e) { framed = true; }
  const HOSTED = !OFFLINE_COPY && !framed && !inArtifact() && /^https?:$/.test(location.protocol) && 'serviceWorker' in navigator;
  let swReady = false, installEvt = null;
  const installedApp = () => !!window.matchMedia && matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  function refreshInstall() { const on = !!installEvt && !installedApp(); $('btn-install').hidden = !on; $('set-install-row').hidden = !on; }
  function installApp() {
    const tap = () => toast('Tap Install app on the screen to add the arcade to this device');
    if (!installEvt) return;
    try { const p = installEvt.prompt(); if (p && p.catch) p.catch(tap); } catch (e) { tap(); }
  }
  if (HOSTED) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.ready.then(() => { swReady = true; refreshChips(); }).catch(() => {});
    AG.on(navigator.serviceWorker, 'controllerchange', () => { if (hadController && !reloading) toast('New games are saved. Choose Reload arcade in the pause menu or Settings to load them.'); });
    AG.on(window, 'beforeinstallprompt', e => { e.preventDefault(); installEvt = e; refreshInstall(); });
    AG.on(window, 'appinstalled', () => { installEvt = null; refreshInstall(); toast('Installed. Open Afterglow Arcade from your apps and it launches full screen.'); });
  }
  if (inArtifact()) {
    window.claude.use('downloads').then(d => { downloads = d || null; $('btn-offline').hidden = !canSaveOffline(); }).catch(() => {});
  }

  /* ---------- reload: fetch the newest arcade and start it inside this same page, so full screen is kept ---------- */
  const BUILD = (document.querySelector('meta[name="ag-build"]') || {}).content || '';
  let reloading = false;
  function canReload() { return !OFFLINE_COPY && !inArtifact() && /^https?:$/.test(location.protocol); }
  /* have the service worker fetch and save the newest files first, so the copy it hands back is the new one */
  async function freshenSaved() {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    await reg.update();
    const w = reg.installing || reg.waiting;
    if (!w) return;
    toast('Downloading new games\u2026');
    await new Promise((ok, no) => {
      const check = () => { if (w.state === 'activated') ok(); else if (w.state === 'redundant') no(new Error('update failed')); };
      w.addEventListener('statechange', check); check();
      setTimeout(() => no(new Error('update timed out')), 240000);
    });
  }
  async function reloadArcade() {
    if (reloading || !canReload()) return;
    reloading = true;
    toast('Looking for new games\u2026');
    try {
      if (HOSTED) await freshenSaved();
      const res = await fetch('./?fresh=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const meta = doc.querySelector('meta[name="ag-build"]'), tpl = doc.getElementById('shell-template');
      const scripts = Array.from(doc.querySelectorAll('script[data-app]')), styles = Array.from(doc.querySelectorAll('style[data-app]'));
      if (!meta || !tpl || !scripts.length || !styles.length) throw new Error('unexpected page');
      if (dead) return;
      if (meta.content === BUILD) { reloading = false; toast('You already have the newest arcade \u00b7 ' + AG.games.length + ' games'); return; }
      swapIn(meta.content, tpl, styles, scripts);
    } catch (e) {
      reloading = false;
      toast(navigator.onLine === false ? 'No connection. New games need the internet: try again when you are online.' : 'Could not load the newest arcade just now. Try again in a moment.');
    }
  }
  /* shut this copy down, put the new page's styles, markup and scripts in its place, and let it boot */
  function swapIn(build, tpl, styles, scripts) {
    const old = window.AG;
    try {
      window.AG_BOOT = { sel: def ? def.id : null };
      AG.shutdown();
      for (const s of Array.from(document.querySelectorAll('style[data-app]'))) s.remove();
      for (const s of styles) { const n = document.createElement('style'); n.setAttribute('data-app', ''); n.textContent = s.textContent; document.head.appendChild(n); }
      const m = document.querySelector('meta[name="ag-build"]'); if (m) m.content = build;
      document.body.textContent = '';
      const t = document.createElement('template'); t.id = 'shell-template'; t.innerHTML = tpl.innerHTML; document.body.appendChild(t);
      for (const s of scripts) { const n = document.createElement('script'); n.setAttribute('data-app', ''); n.textContent = s.textContent; document.body.appendChild(n); }
      if (window.AG === old || !window.AG.shell) throw new Error('the new arcade did not start');
    } catch (e) { location.reload(); }
  }

  /* ---------- status chips and toast ---------- */
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); toastT = 5; }
  function refreshChips() {
    const pad = $('chip-pad');
    pad.classList.remove('on', 'warn');
    if (input.padBlocked) { pad.textContent = 'Controller blocked in this view. Use the offline copy or a browser tab'; pad.classList.add('warn'); }
    else if (input.pad) { pad.textContent = 'Controller connected' + (input.canRumble() ? ' \u00b7 rumble ready' : ''); pad.classList.add('on'); }
    else pad.textContent = 'Press a button on your controller';
    const net = $('chip-net');
    const cut = navigator.onLine === false;
    net.textContent = OFFLINE_COPY ? 'Offline copy'
      : HOSTED ? (swReady ? (cut ? 'No connection \u00b7 playing from this device' : 'Offline ready') : 'Saving for offline play\u2026')
      : (cut ? 'No connection \u00b7 still playable' : 'Offline ready');
    const muted = AG.settings.musicOn === false && AG.settings.sfxOn === false;
    $('chip-sound').hidden = !audio.locked || muted;
  }
  input.onDevice = refreshChips;
  input.onPadPress = () => { audio.unlock(); };
  audio.onUnlock = refreshChips;
  AG.on(window, 'online', refreshChips); AG.on(window, 'offline', refreshChips);
  AG.on(window, 'gamepadconnected', refreshChips); AG.on(window, 'gamepaddisconnected', () => { refreshChips(); if (state === 'playing') pause(); });
  const unlock = () => { audio.unlock(); setTimeout(() => { if (!dead) refreshChips(); }, 150); };
  AG.on(window, 'pointerdown', unlock); AG.on(window, 'keydown', unlock);
  AG.on(document, 'visibilitychange', () => { if (document.hidden) { if (state === 'playing') pause(); audio.suspend(); } else audio.unlock(); });
  AG.on(window, 'blur', () => { if (state === 'playing') pause(); });
  AG.onShutdown(() => { dead = true; releaseWake(); });

  /* ---------- frame loop ---------- */
  let last = 0;
  function frame(now) {
    if (dead) return;
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now;
    if (!(dt > 0)) dt = 1 / 60;
    if (dt > 1 / 30) dt = 1 / 30;
    input.poll(dt);
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('show'); }

    if (input.hit.fs) toggleFullscreen();
    if (modal) updateModal();
    else if (state === 'menu') {
      if (input.rep.left) select(sel - 1);
      else if (input.rep.right) select(sel + 1);
      else if (input.rep.up) jumpVolume(-1);
      else if (input.rep.down) jumpVolume(1);
      if (input.hit.confirm) play();
      else if (input.hit.settings) { sfx.select(); openSettings(); }
      else if (input.hit.offline) saveOffline();
    } else if (state === 'playing' && input.hit.pause) pause();
    if (state === 'menu') {
      // a greeting once sound is allowed, then each game's name and track a beat after the player lands on it
      if (!welcomed && !audio.locked) { welcomed = true; if (!browsed) audio.say('welcome'); }
      if (tuneT > 0) { tuneT -= dt; if (tuneT <= 0) { audio.music.play(def.music); welcomed = true; audio.say(def.id); } }
    }

    // advance the game: live when playing, self-playing behind the menu, frozen under an overlay
    const running = (state === 'playing' || state === 'menu') && game;
    if (running) {
      fx.update(dt);
      if (fx.freeze > 0) fx.freeze -= dt;
      else {
        if (state === 'menu') { clearCtl(); game.ai(ctl, dt); }
        else readCtl();
        game.update(dt, ctl);
        if (game.over) { if (state === 'menu') startDemo(); else finish(); }
      }
    }
    veil = Math.max(0, veil - dt * 3.2);

    const c = gfx.begin();
    if (game) game.draw(c);
    if (veil > 0) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = veil; c.fillStyle = '#05030f'; c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.globalAlpha = 1; }
    gfx.end();
  }

  /* ---------- boot ---------- */
  gfx.init($('screen'));
  layout();
  AG.on(window, 'resize', layout);
  applyPrompts();
  buildRail();
  $('btn-play').addEventListener('click', play);
  $('btn-settings').addEventListener('click', () => { sfx.select(); openSettings(); });
  $('btn-fs').addEventListener('click', toggleFullscreen);
  $('btn-offline').addEventListener('click', saveOffline);
  $('btn-offline').hidden = !canSaveOffline();
  $('btn-install').addEventListener('click', installApp);
  refreshInstall();
  if (document.fonts && document.fonts.load) { document.fonts.load('800 40px Unbounded'); document.fonts.load('700 20px "Chakra Petch"'); document.fonts.load('500 20px "Chakra Petch"'); }
  if (BOOT) { browsed = true; welcomed = true; }
  select(Math.max(0, AG.games.findIndex(d => BOOT && d.id === BOOT.sel)), true);
  onFsChange();
  refreshChips();
  AG.every(refreshChips, 2000);
  if (BOOT) { audio.unlock(); toast('Arcade reloaded \u00b7 ' + AG.games.length + ' games'); }
  AG.shell = { play, pause, quit, select, toast, reload: reloadArcade, offlineHtml: buildOfflineHtml, audioPack, get state() { return state; }, get game() { return game; } };
  requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
  if (BOOT) setTimeout(() => { if (!dead) audio.unlock(); }, 300);
})();
