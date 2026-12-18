'use strict';
/* Afterglow Arcade: audio. Everything is synthesised with Web Audio: no sound files, so it works offline.
   AG.audio.tone / noise are the building blocks for effects; AG.audio.music is a small step sequencer. */
(function () {
  const { clamp } = AG.u;
  let ctx = null, master, sfxBus, musBus, delayIn, noiseBuf;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return null; }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22;
    master = ctx.createGain(); master.gain.value = 0.9;
    master.connect(comp); comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    musBus = ctx.createGain(); musBus.connect(master);
    // a feedback echo gives the music some space
    delayIn = ctx.createGain(); delayIn.gain.value = 1;
    const delay = ctx.createDelay(1.5); delay.delayTime.value = 0.33;
    const fb = ctx.createGain(); fb.gain.value = 0.34;
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2600;
    delayIn.connect(delay); delay.connect(tone); tone.connect(fb); fb.connect(delay); tone.connect(musBus);
    audio._delay = delay;
    // two seconds of white noise, reused by every noise burst
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    applyVolumes();
    return ctx;
  }
  function applyVolumes() {
    if (!ctx) return;
    const s = sfxLevel(), m = musicLevel();
    sfxBus.gain.setTargetAtTime(s * 0.9, ctx.currentTime, 0.02);
    musBus.gain.setTargetAtTime(m * 0.55, ctx.currentTime, 0.05);
  }
  // 0..1 loudness from the settings: an on/off switch and a 0-10 volume each
  function sfxLevel() { const v = AG.settings.sfx / 10; return AG.settings.sfxOn === false ? 0 : v * v; }
  function musicLevel() { const v = AG.settings.music / 10; return AG.settings.musicOn === false ? 0 : v * v; }
  const live = () => ctx && ctx.state === 'running';

  const audio = AG.audio = {
    get locked() { return !live(); },
    unlock() {
      if (!ensure()) return;
      if (ctx.state !== 'running') ctx.resume().then(() => { if (audio.onUnlock) audio.onUnlock(); }).catch(() => {});
      music.resume();
    },
    suspend() { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); music.hold(); },
    applyVolumes,
    onUnlock: null,

    /* A pitched blip. f -> f2 glide over dur seconds. Skipped while a game runs as the attract mode. */
    tone(o) {
      if (AG.demo && !o.ui) return;
      if (!live()) return;
      const t = ctx.currentTime + (o.delay || 0), dur = o.dur || 0.12;
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = o.type || 'square';
      osc.frequency.setValueAtTime(Math.max(20, o.f), t);
      if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + dur);
      const vol = (o.vol === undefined ? 0.25 : o.vol);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + (o.a || 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      route(g, o.pan);
      osc.start(t); osc.stop(t + dur + 0.02);
    },
    /* A filtered noise burst, for explosions, splashes and hats. */
    noise(o) {
      if (AG.demo && !o.ui) return;
      if (!live()) return;
      const t = ctx.currentTime + (o.delay || 0), dur = o.dur || 0.2;
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = o.type || 'lowpass';
      f.frequency.setValueAtTime(o.f || 1200, t);
      if (o.f2) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.f2), t + dur);
      f.Q.value = o.q || 0.8;
      const g = ctx.createGain(), vol = (o.vol === undefined ? 0.3 : o.vol);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + (o.a || 0.003));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g);
      route(g, o.pan);
      src.start(t, Math.random()); src.stop(t + dur + 0.02);
    }
  };
  function route(node, pan) {
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
      node.connect(p); p.connect(sfxBus);
    } else node.connect(sfxBus);
  }

  /* ---- recorded effects and music ----
     Files in audio/ (made with ElevenLabs). The offline copy carries them inline as window.AG_AUDIO.
     Everything still works without them: effects fall back to the synth, music to the sequencer below. */
  const MUSIC_FILES = ['menu', 'lumen', 'deep', 'torrent', 'spark', 'dusk', 'ember', 'lancer', 'prism', 'brine', 'apex', 'skyline', 'beat'];
  const VOICE_FILES = ['welcome', 'lumen', 'deep', 'torrent', 'spark', 'dusk', 'ember', 'lancer', 'prism', 'brine', 'apex', 'skyline', 'beat'];
  const SAMPLES = { boom: 'sfx-boom', bigBoom: 'sfx-bigboom', power: 'sfx-power', clear: 'sfx-clear', over: 'sfx-over' };
  const src = name => (window.AG_AUDIO && window.AG_AUDIO[name]) || ('audio/' + name + '.mp3');
  /* a game may bring more: def.tracks = extra music ids, def.voices = spoken lines (audio/vo-<id>.mp3) for audio.speak() */
  const extra = key => { const out = []; for (const d of AG.games) { if (key === 'tracks' && d.music && MUSIC_FILES.indexOf(d.music) < 0) out.push(d.music); for (const v of d[key] || []) out.push(v); } return out; };
  const hasMusic = id => MUSIC_FILES.indexOf(id) >= 0 || extra('tracks').indexOf(id) >= 0;
  Object.defineProperty(audio, 'files', { get: () => MUSIC_FILES.concat(extra('tracks'), Object.values(SAMPLES), VOICE_FILES.concat(extra('voices')).map(v => 'vo-' + v)) });
  const pools = {};
  function pool(key) {
    let p = pools[key];
    if (!p) {
      p = pools[key] = { els: [], i: 0, bad: false };
      for (let i = 0; i < 3; i++) { const a = new Audio(); a.preload = 'auto'; a.addEventListener('error', () => { p.bad = true; }); a.src = src(SAMPLES[key]); p.els.push(a); }
    }
    return p;
  }
  /* play a recorded effect; false means it is not available and the caller should synthesise instead */
  function sample(key, vol, ui) {
    if (!AG.audioFiles) return false;
    if (AG.demo && !ui) return true;
    const level = sfxLevel(), p = pool(key);
    if (p.bad) return false;
    if (!level) return true;
    const a = p.els[p.i = (p.i + 1) % p.els.length];
    try { a.currentTime = 0; a.volume = clamp(vol * level, 0, 1); const pr = a.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { return false; }
    return true;
  }
  audio.preload = () => { if (AG.audioFiles) for (const k in SAMPLES) pool(k); };

  /* ---- the announcer: one short spoken line at a time on the arcade screen (audio/vo-*.mp3) ---- */
  let voiceEl = null, voiceDuck = 1;
  const speaking = () => !!voiceEl && !voiceEl.paused && !voiceEl.ended;
  audio.say = function (id) {
    if (!AG.audioFiles || AG.settings.voice === false || (VOICE_FILES.indexOf(id) < 0 && extra('voices').indexOf(id) < 0)) return false;
    const level = sfxLevel();
    if (!level) return false;
    if (!voiceEl) { voiceEl = new Audio(); voiceEl.preload = 'auto'; }
    try {
      voiceEl.pause(); voiceEl.src = src('vo-' + id); voiceEl.volume = clamp(level * 1.5, 0, 1);
      const p = voiceEl.play(); if (p && p.then) p.then(() => { audio.lastSaid = id; }, () => {});
    } catch (e) { return false; /* no voice in this browser: the arcade stays quiet */ }
    return true;
  };
  /* for games: speak one of the game's own lines (listed in def.voices). Silent in attract mode. Returns true if it started;
     the game should always show the words on screen too, since the voice can be switched off. */
  audio.speak = function (id) { return AG.demo ? false : audio.say(id); };
  audio.speaking = speaking;
  audio.hush = function () { if (voiceEl) { try { voiceEl.pause(); voiceEl.removeAttribute('src'); voiceHeld = false; } catch (e) { /* ignore */ } } };
  /* the pause menu holds a line mid-sentence and lets it finish afterwards */
  let voiceHeld = false;
  audio.holdVoice = function (on) {
    if (!voiceEl) return;
    try {
      if (on && speaking()) { voiceEl.pause(); voiceHeld = true; }
      else if (!on && voiceHeld) { voiceHeld = false; const p = voiceEl.play(); if (p && p.catch) p.catch(() => {}); }
    } catch (e) { /* ignore */ }
  };

  /* ---- shared effects, so every game sounds like one cabinet ---- */
  const T = o => audio.tone(o), N = o => audio.noise(o);
  AG.sfx = {
    move() { T({ ui: 1, type: 'triangle', f: 660, f2: 880, dur: 0.05, vol: 0.12 }); },
    select() { T({ ui: 1, type: 'square', f: 520, f2: 1040, dur: 0.09, vol: 0.14 }); T({ ui: 1, type: 'triangle', f: 1040, f2: 1560, dur: 0.14, vol: 0.12, delay: 0.06 }); },
    back() { T({ ui: 1, type: 'triangle', f: 520, f2: 300, dur: 0.1, vol: 0.14 }); },
    start() { [0, 4, 7, 12].forEach((s, i) => T({ ui: 1, type: 'square', f: 392 * Math.pow(2, s / 12), dur: 0.16, vol: 0.13, delay: i * 0.07 })); },
    shoot(pan) { T({ type: 'sawtooth', f: 1500, f2: 260, dur: 0.11, vol: 0.13, pan }); },
    shootSoft(pan) { T({ type: 'triangle', f: 900, f2: 200, dur: 0.12, vol: 0.16, pan }); N({ type: 'highpass', f: 3000, dur: 0.05, vol: 0.06, pan }); },
    hit(pan) { T({ type: 'square', f: 300, f2: 90, dur: 0.08, vol: 0.14, pan }); N({ f: 2200, f2: 500, dur: 0.07, vol: 0.12, pan }); },
    boom(pan) { const s = sample('boom', 0.55); N({ f: 2400, f2: 120, dur: 0.32, vol: s ? 0.2 : 0.34, pan }); T({ type: 'sine', f: 160, f2: 40, dur: 0.28, vol: s ? 0.2 : 0.3, pan }); },
    bigBoom() { const s = sample('bigBoom', 0.9); N({ f: 3200, f2: 60, dur: 0.9, vol: s ? 0.3 : 0.5 }); T({ type: 'sine', f: 120, f2: 28, dur: 0.8, vol: s ? 0.35 : 0.5 }); if (!s) T({ type: 'sawtooth', f: 220, f2: 30, dur: 0.5, vol: 0.18 }); },
    pickup() { T({ type: 'triangle', f: 660, dur: 0.07, vol: 0.18 }); T({ type: 'triangle', f: 990, dur: 0.1, vol: 0.18, delay: 0.06 }); },
    power() { if (sample('power', 0.6)) return; [0, 5, 9, 12, 17].forEach((s, i) => T({ type: 'square', f: 440 * Math.pow(2, s / 12), dur: 0.1, vol: 0.12, delay: i * 0.045 })); },
    extra() { [0, 7, 12, 19, 24].forEach((s, i) => T({ type: 'triangle', f: 523 * Math.pow(2, s / 12), dur: 0.16, vol: 0.18, delay: i * 0.08 })); },
    alarm() { T({ type: 'square', f: 880, dur: 0.09, vol: 0.12 }); T({ type: 'square', f: 660, dur: 0.09, vol: 0.12, delay: 0.11 }); },
    tick(f) { T({ type: 'triangle', f: f || 1200, dur: 0.04, vol: 0.1 }); },
    clear() { if (sample('clear', 0.7)) return; [0, 4, 7, 12, 16, 19].forEach((s, i) => T({ type: 'square', f: 330 * Math.pow(2, s / 12), dur: 0.13, vol: 0.12, delay: i * 0.06 })); },
    over() { if (sample('over', 0.8, true)) return; [12, 8, 5, 0, -4].forEach((s, i) => T({ ui: 1, type: 'sawtooth', f: 220 * Math.pow(2, s / 12), f2: 200 * Math.pow(2, (s - 1) / 12), dur: 0.3, vol: 0.14, delay: i * 0.2 })); },
    splash() { N({ type: 'bandpass', f: 900, f2: 2600, q: 0.7, dur: 0.3, vol: 0.2 }); },
    jump() { T({ type: 'square', f: 300, f2: 720, dur: 0.13, vol: 0.12 }); },
    land() { N({ f: 700, f2: 200, dur: 0.07, vol: 0.14 }); },
    dash() { N({ type: 'bandpass', f: 600, f2: 3200, q: 1.2, dur: 0.18, vol: 0.2 }); },
    coin(step) { T({ type: 'triangle', f: 880 * Math.pow(2, (step || 0) / 12), dur: 0.06, vol: 0.14 }); T({ type: 'triangle', f: 1320 * Math.pow(2, (step || 0) / 12), dur: 0.1, vol: 0.14, delay: 0.05 }); },
    stomp() { T({ type: 'square', f: 240, f2: 520, dur: 0.09, vol: 0.16 }); N({ f: 1800, f2: 400, dur: 0.08, vol: 0.14 }); },
    hurt() { T({ type: 'sawtooth', f: 420, f2: 110, dur: 0.26, vol: 0.2 }); N({ f: 1500, f2: 300, dur: 0.2, vol: 0.2 }); },
    slash() { N({ type: 'bandpass', f: 2600, f2: 700, q: 1.4, dur: 0.11, vol: 0.2 }); },
    skid() { N({ type: 'bandpass', f: 1900, f2: 1500, q: 5, dur: 0.12, vol: 0.09 }); },
    bump() { T({ type: 'square', f: 150, f2: 60, dur: 0.16, vol: 0.24 }); N({ f: 1200, f2: 200, dur: 0.18, vol: 0.26 }); },
    spring() { T({ type: 'triangle', f: 260, f2: 1100, dur: 0.22, vol: 0.18 }); }
  };

  /* ---- music: a 16-step sequencer playing a four-bar chord loop ----
     Each track: tempo, key, one chord per bar (semitone offsets from the key), and step patterns. */
  const TRACKS = {
    menu: {
      bpm: 96, key: 54, chords: [[0, 3, 7, 10], [-4, 0, 3, 7], [3, 7, 10, 14], [-2, 2, 5, 9]],
      bass: 'x.......x.....x.', arp: [0, -1, 2, -1, 1, -1, 3, -1, 2, -1, 1, -1, 2, -1, 3, -1],
      kick: 'x.......x.......', snare: '................', hat: '....x.......x...',
      pad: 0.11, bassVol: 0.2, arpVol: 0.07, arpType: 'triangle', arpOct: 12, cutoff: 900
    },
    lumen: {
      bpm: 122, key: 57, chords: [[0, 3, 7, 12], [-4, 0, 3, 8], [-9, -5, -2, 3], [-2, 2, 5, 10]],
      bass: 'x.x.x.x.x.x.x.xx', arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 2, 1, 3],
      kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...xx',
      pad: 0.06, bassVol: 0.24, arpVol: 0.07, arpType: 'square', arpOct: 12, cutoff: 1400
    },
    deep: {
      bpm: 88, key: 50, chords: [[0, 3, 7, 10], [-4, 0, 3, 7], [5, 8, 12, 15], [-2, 2, 5, 8]],
      bass: 'x.....x...x.....', arp: [0, -1, -1, 2, -1, -1, 3, -1, -1, 1, -1, -1, 2, -1, 3, -1],
      kick: 'x.........x.....', snare: '................', hat: '....x.......x.x.',
      pad: 0.13, bassVol: 0.26, arpVol: 0.09, arpType: 'sine', arpOct: 24, cutoff: 700, ping: true
    },
    torrent: {
      bpm: 136, key: 52, chords: [[0, 3, 7, 12], [-4, 0, 3, 8], [3, 7, 10, 15], [-2, 2, 5, 10]],
      bass: 'xxx.xxx.xxx.xxxx', arp: [0, 2, 1, 3, 0, 2, 1, 3, 3, 1, 2, 0, 3, 1, 2, 0],
      kick: 'x...x...x...x...', snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.',
      pad: 0.05, bassVol: 0.22, arpVol: 0.065, arpType: 'sawtooth', arpOct: 12, cutoff: 1800
    }
  };
  TRACKS.spark = Object.assign({}, TRACKS.lumen, { bpm: 140, key: 60, chords: [[0, 4, 7, 12], [5, 9, 12, 16], [-3, 0, 4, 9], [-5, -1, 2, 7]], bass: 'x..xx.x.x..xx.xx', arpType: 'triangle' });
  TRACKS.dusk = Object.assign({}, TRACKS.torrent, { bpm: 150, key: 55, chords: [[0, 3, 7, 10], [-2, 2, 5, 10], [-4, 0, 3, 8], [-5, -1, 2, 7]] });
  TRACKS.ember = Object.assign({}, TRACKS.lumen, { bpm: 124, key: 50, chords: [[0, 3, 7, 12], [-2, 2, 5, 10], [-4, 0, 3, 8], [-5, -2, 2, 7]], bass: 'x.xxx.x.x.xxx.x.', arpType: 'sawtooth', pad: 0.09 });
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  const music = audio.music = { id: null, rate: 1, _timer: 0, _step: 0, _next: 0 };
  function env(g, t, vol, a, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  function voice(type, freq, t, dur, vol, a, dest, cutoff, detune) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq; if (detune) o.detune.value = detune;
    env(g, t, vol, a, dur);
    if (cutoff) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 3;
      f.frequency.setValueAtTime(cutoff * 2.4, t); f.frequency.exponentialRampToValueAtTime(cutoff * 0.5, t + dur);
      o.connect(f); f.connect(g);
    } else o.connect(g);
    g.connect(dest); o.start(t); o.stop(t + dur + 0.03);
  }
  function drum(kind, t) {
    if (kind === 'kick') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
      env(g, t, 0.5, 0.003, 0.22); o.connect(g); g.connect(musBus); o.start(t); o.stop(t + 0.25);
      return;
    }
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    if (kind === 'snare') { f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.7; env(g, t, 0.2, 0.002, 0.16); }
    else { f.type = 'highpass'; f.frequency.value = 7500; env(g, t, 0.07, 0.002, 0.045); }
    src.connect(f); f.connect(g); g.connect(musBus);
    src.start(t, Math.random()); src.stop(t + 0.2);
  }
  function schedule(tr, step, t, stepDur) {
    const bar = Math.floor(step / 16) % tr.chords.length, s = step % 16;
    const chord = tr.chords[bar];
    if (tr.kick[s] === 'x') drum('kick', t);
    if (tr.snare[s] === 'x') drum('snare', t);
    if (tr.hat[s] === 'x') drum('hat', t);
    if (tr.bass[s] === 'x') {
      const up = (s % 4 === 2) ? 12 : 0;
      voice('sawtooth', hz(tr.key + chord[0] - 24 + up), t, stepDur * 1.7, tr.bassVol, 0.006, musBus, tr.cutoff * 0.5);
    }
    const a = tr.arp[s];
    if (a >= 0) {
      const lift = (Math.floor(step / 64) % 2 === 1 && s >= 8) ? 12 : 0;   // second pass climbs an octave
      const g = ctx.createGain(); g.gain.value = 1; g.connect(musBus); g.connect(delayIn);
      voice(tr.arpType, hz(tr.key + chord[a] + tr.arpOct + lift), t, stepDur * 1.5, tr.arpVol, 0.004, g, tr.arpType === 'sine' ? 0 : tr.cutoff * 1.6);
    }
    if (s === 0 && tr.pad) {
      const dur = stepDur * 16.5;
      for (let i = 0; i < 3; i++) {
        const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        o.type = 'sawtooth'; o.frequency.value = hz(tr.key + chord[i]); o.detune.value = (i - 1) * 9;
        f.type = 'lowpass'; f.frequency.value = tr.cutoff; f.Q.value = 0.6;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(tr.pad / 3, t + dur * 0.3);
        g.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(f); f.connect(g); g.connect(musBus); o.start(t); o.stop(t + dur + 0.05);
      }
    }
    if (tr.ping && s === 0 && bar % 2 === 0) {
      const g = ctx.createGain(); g.gain.value = 1; g.connect(musBus); g.connect(delayIn);
      voice('sine', hz(tr.key + 31), t, 0.7, 0.07, 0.004, g, 0);
    }
  }
  function pump() {
    if (!live() || !music.id || !music.synth) return;
    const tr = TRACKS[music.id] || TRACKS.menu;
    if (music._next < ctx.currentTime - 0.3) music._next = ctx.currentTime + 0.05;   // resumed after a pause
    while (music._next < ctx.currentTime + 0.14) {
      const stepDur = 60 / (tr.bpm * music.rate) / 4;
      schedule(tr, music._step, music._next, stepDur);
      music._step++; music._next += stepDur;
    }
  }

  /* Two decks so a track can cross-fade into itself at the loop point and into the next track on a change. */
  const decks = [], failed = {};
  let cur = 0, held = false;
  function deck(i) {
    if (!decks[i]) {
      const el = new Audio(); el.preload = 'auto';
      const d = decks[i] = { el, gain: 0, target: 0, id: null, speed: 2.5 };
      el.addEventListener('error', () => { if (d.id) { failed[d.id] = true; if (music.id === d.id) music.synth = true; } });
    }
    return decks[i];
  }
  deck(0); deck(1);
  function start(d, id, fadeSpeed) {
    if (d.id !== id || !d.el.src) { d.id = id; d.el.src = src(id); }
    try { d.el.currentTime = 0; } catch (e) { /* not seekable yet */ }
    d.target = 1; d.speed = fadeSpeed;
    if (!held) { const p = d.el.play(); if (p && p.catch) p.catch(() => {}); }
  }
  function tick() {
    pump();
    // the music steps back while the announcer speaks
    voiceDuck = speaking() ? Math.max(0.38, voiceDuck - 0.16) : Math.min(1, voiceDuck + 0.05);
    const level = musicLevel() * 0.75 * music.duck * voiceDuck;
    for (let i = 0; i < decks.length; i++) {
      const d = decks[i];
      if (d.gain !== d.target) d.gain = d.gain < d.target ? Math.min(d.target, d.gain + d.speed * 0.05) : Math.max(d.target, d.gain - d.speed * 0.05);
      d.el.volume = clamp(d.gain * level, 0, 1);
      if (d.gain === 0 && d.target === 0 && !d.el.paused) d.el.pause();
      if (!d.el.paused && Math.abs(d.el.playbackRate - music.rate) > 0.01) d.el.playbackRate = music.rate;
    }
    // loop: bring the same track in on the other deck just before this one ends
    const d = decks[cur];
    if (d && d.target === 1 && d.el.duration && d.el.currentTime > d.el.duration - 2.6 && !music.synth && music.id === d.id) {
      d.target = 0; d.speed = 0.42;
      cur = 1 - cur; start(deck(cur), music.id, 0.42);
    }
    // the racer's engine note fades unless the game keeps asking for it
    if (engine && ctx && performance.now() - engine.t > 160) engine.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  }
  music.duck = 1;
  music.play = function (id) {
    if (music.id === id) return;
    music.id = id; music.rate = 1; music._step = 0;
    if (ctx) music._next = ctx.currentTime + 0.12;
    if (!music._timer) music._timer = AG.every(tick, 50);
    music.synth = !AG.audioFiles || !!failed[id] || !hasMusic(id);
    for (const d of decks) { d.target = 0; d.speed = 2.5; }
    if (!music.synth) { cur = 1 - cur; start(deck(cur), id, 2); }
  };
  music.stop = function () { music.id = null; for (const d of decks) { d.target = 0; d.speed = 2.5; } };
  music.hold = function () { held = true; for (const d of decks) d.el.pause(); };
  music.resume = function () {
    held = false;
    for (const d of decks) if (d.target === 1 && d.el.paused) { const p = d.el.play(); if (p && p.catch) p.catch(() => {}); }
  };

  AG.onShutdown(() => {
    for (const d of decks) { try { d.el.pause(); d.el.removeAttribute('src'); d.el.load(); } catch (e) { /* ignore */ } }
    for (const k in pools) for (const a of pools[k].els) { try { a.pause(); } catch (e) { /* ignore */ } }
    audio.hush();
    if (ctx) { try { ctx.close(); } catch (e) { /* ignore */ } }
  });

  /* ---- a continuous engine note for the racer: call every frame with rev 0..1 ---- */
  let engine = null;
  audio.engine = function (rev, load) {
    if (AG.demo || !live() || !sfxLevel()) return;
    if (!engine) {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o1.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.Q.value = 2; g.gain.value = 0;
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(sfxBus); o1.start(); o2.start();
      engine = { o1, o2, f, gain: g, t: 0 };
    }
    const hzNow = 55 + rev * 170, t = ctx.currentTime;
    engine.o1.frequency.setTargetAtTime(hzNow, t, 0.04); engine.o2.frequency.setTargetAtTime(hzNow * 0.5, t, 0.04);
    engine.f.frequency.setTargetAtTime(300 + rev * 1500 + load * 700, t, 0.05);
    engine.gain.gain.setTargetAtTime(0.05 + load * 0.05, t, 0.05);
    engine.t = performance.now();
  };
})();
