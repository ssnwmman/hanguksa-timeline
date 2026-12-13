// Synthesised paper-and-desk sounds (Web Audio, no files). Muted state persists.
// Every cue plays on its own gain bus into one master, and reports itself to the audio probe
// with the public role and occurrence of the visible event it accompanies.
(() => {
  let ctx = null, master = null;
  let muted = localStorage.getItem('hk-muted') === '1';
  const ensure = () => {
    if (!ctx) {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
      ctx = new A(); master = ctx.createGain(); master.gain.value = 0.5;
      // A limiter keeps stacked cues (stamp + bell + page) under full scale.
      const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -12; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.12;
      master.connect(lim); lim.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    startMusic();
    return ctx;
  };
  for (const type of ['pointerdown', 'keydown', 'touchstart']) addEventListener(type, ensure, { once: true, passive: true });

  function noise(bus, dur, { freq = 1200, q = 0.8, gain = 0.4, type = 'bandpass', attack = 0.002, delay = 0 } = {}) {
    const c = ctx; const n = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, n, c.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); const t = c.currentTime + delay;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(bus); src.start(t);
    return delay + dur;
  }
  function tone(bus, freq, dur, { gain = 0.2, type = 'sine', slide = 0, delay = 0 } = {}) {
    const c = ctx; const o = c.createOscillator(); const g = c.createGain(); const t = c.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.02);
    return delay + dur;
  }
  // Build one cue: parts(bus) schedules the sound and returns its length in seconds.
  function cue(id, event, parts) {
    const c = ensure(); if (!c || muted) return;
    const bus = c.createGain(); bus.connect(master);
    const when = c.currentTime;
    const length = parts(bus);
    window.__GA_AUDIO_PROBE__?.observeStinger?.(id, bus, when, when + length, event ?? {});
  }
  const stampParts = (b, delay = 0) => Math.max(tone(b, 90, 0.18, { gain: 0.5, slide: 0.5, delay }), noise(b, 0.06, { freq: 600, gain: 0.35, type: 'lowpass', delay }));
  // ---------- background music: a quiet newsroom loop (72 BPM, A minor pentatonic), synthesised ----------
  let music = null, step = 0, nextAt = 0, timer = null;
  const BPM = 72, EIGHTH = 60 / BPM / 2;
  const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
  // Four bars: Am, F, C, G. Each chord is a pad; the bass plays the root on beats 1 and 3.
  const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
  // A sparse pentatonic melody, one entry per eighth note (0 = rest), 32 steps.
  const TUNE = [76, 0, 72, 0, 74, 0, 0, 72, 69, 0, 72, 0, 0, 0, 67, 0, 72, 0, 74, 76, 0, 74, 0, 72, 74, 0, 0, 72, 69, 0, 0, 0];
  function note(bus, freq, t, dur, gain, type) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + Math.min(0.08, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
  }
  function brush(bus, t) {
    const n = Math.floor(ctx.sampleRate * 0.05), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6000;
    const g = ctx.createGain(); g.gain.value = 0.02;
    src.connect(f).connect(g).connect(bus); src.start(t);
  }
  function schedule() {
    if (!music) return;
    while (nextAt < ctx.currentTime + 0.5) {
      const s = step % 32, bar = Math.floor(s / 8), t = nextAt;
      if (s % 8 === 0) for (const m of CHORDS[bar]) note(music.pad, hz(m), t, EIGHTH * 8.5, 0.05, 'triangle');
      if (s % 4 === 0) note(music.bus, hz(CHORDS[bar][0] - 12), t, EIGHTH * 3, 0.09, 'sine');
      if (TUNE[s]) note(music.bus, hz(TUNE[s]), t, EIGHTH * 2.2, 0.045, 'sine');
      if (s % 2 === 1) brush(music.bus, t);
      step += 1; nextAt += EIGHTH;
    }
  }
  function startMusic() {
    if (music || muted || !ctx) return;
    const bus = ctx.createGain(); bus.gain.value = 0;
    bus.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 2);
    const pad = ctx.createBiquadFilter(); pad.type = 'lowpass'; pad.frequency.value = 900; pad.connect(bus);
    bus.connect(master);
    music = { bus, pad }; step = 0; nextAt = ctx.currentTime + 0.1;
    schedule(); timer = setInterval(schedule, 120);
  }
  function stopMusic() {
    if (!music) return;
    clearInterval(timer); timer = null;
    const { bus } = music; music = null;
    bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    setTimeout(() => bus.disconnect(), 400);
  }

  const S = {
    open(e) { cue('open', e, (b) => noise(b, 0.5, { freq: 1800, q: 0.3, gain: 0.16, attack: 0.12 })); },
    pick(e) { cue('pick', e, (b) => noise(b, 0.08, { freq: 3000, gain: 0.12 })); },
    stamp(e) { cue('stamp', e, (b) => stampParts(b)); },
    smudge(e) { cue('smudge', e, (b) => Math.max(noise(b, 0.45, { freq: 500, q: 0.4, gain: 0.25, attack: 0.05 }), tone(b, 220, 0.35, { gain: 0.08, slide: 0.7, type: 'triangle' }))); },
    thread(e) { cue('thread', e, (b) => Math.max(tone(b, 330, 0.5, { gain: 0.14, type: 'triangle', slide: 1.5 }), tone(b, 495, 0.4, { gain: 0.08, delay: 0.08 }), stampParts(b, 0.3))); },
    snap(e) { cue('snap', e, (b) => Math.max(noise(b, 0.05, { freq: 4000, gain: 0.4, type: 'highpass' }), tone(b, 180, 0.2, { gain: 0.1, slide: 0.5, type: 'square' }))); },
    page(e) { cue('page', e, (b) => noise(b, 0.6, { freq: 1800, q: 0.3, gain: 0.18, attack: 0.15 })); },
    chain(e) { cue('chain', e, (b) => Math.max(stampParts(b), stampParts(b, 0.14), stampParts(b, 0.28), tone(b, 523, 0.6, { gain: 0.1, delay: 0.42 }))); },
    domino(i, e) { cue('domino', e, (b) => noise(b, 0.04, { freq: 2200 + i * 80, gain: 0.25, type: 'bandpass', q: 3 })); },
    bell(e) { cue('bell', e, (b) => Math.max(tone(b, 880, 1.2, { gain: 0.15 }), tone(b, 1320, 1.0, { gain: 0.06, delay: 0.01 }))); },
    right(e) { cue('right', e, (b) => Math.max(tone(b, 784, 0.25, { gain: 0.16 }), tone(b, 1175, 0.45, { gain: 0.14, delay: 0.1 }))); },
    wrong(e) { cue('wrong', e, (b) => Math.max(tone(b, 196, 0.35, { gain: 0.12, slide: 0.6, type: 'square' }), noise(b, 0.08, { freq: 900, gain: 0.2, delay: 0.02 }))); },
    lost(e) { cue('lost', e, (b) => Math.max(tone(b, 196, 0.9, { gain: 0.14, slide: 0.75, type: 'triangle' }), noise(b, 0.7, { freq: 400, q: 0.5, gain: 0.12, attack: 0.1 }))); },
    get muted() { return muted; },
    setMuted(v) { muted = v; localStorage.setItem('hk-muted', v ? '1' : '0'); if (v) stopMusic(); else if (ctx) startMusic(); },
  };
  window.HKSound = S;
})();
