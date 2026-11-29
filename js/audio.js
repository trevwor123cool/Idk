/* VOID PULSE — procedural synth soundtrack + sound effects (Web Audio).
 * Every song is generated from a small recipe, so there are no audio files.
 * "Energy" (0..3) is set by Music Energy triggers in levels: 0 = ambient pads,
 * 1 = + kick and bass, 2 = + snare and hats, 3 = full drop with lead.
 */
(function (G) {
  'use strict';
  const VP = G.VP;
  const A = (VP.Audio = {});

  A.SONGS = [
    { name: 'Nebula Drift', bpm: 128, root: 45, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 2, 6], style: 'house', lead: 'saw', seed: 3 },
    { name: 'Event Horizon', bpm: 140, root: 41, scale: [0, 1, 3, 5, 7, 8, 10], prog: [0, 6, 5, 4], style: 'dub', lead: 'square', seed: 11 },
    { name: 'Singularity', bpm: 150, root: 47, scale: [0, 2, 3, 5, 7, 9, 10], prog: [0, 3, 5, 4], style: 'trance', lead: 'saw', seed: 23 },
    { name: 'Requiem', bpm: 172, root: 38, scale: [0, 1, 3, 5, 6, 8, 10], prog: [0, 5, 1, 4], style: 'dnb', lead: 'square', seed: 41 },
    { name: 'Starlight Run', bpm: 120, root: 48, scale: [0, 2, 4, 5, 7, 9, 11], prog: [0, 4, 5, 3], style: 'house', lead: 'tri', seed: 7 },
    { name: 'Crimson Core', bpm: 160, root: 40, scale: [0, 2, 3, 5, 7, 8, 11], prog: [0, 5, 3, 4], style: 'trance', lead: 'square', seed: 19 },
  ];

  let songGain = null;
  let ctx = null, master, musicBus, sfxBus, comp, delay, delayFb, delayWet, verb, verbWet, noiseBuf, analyser;
  A.musicVol = 0.7;
  A.sfxVol = 0.8;
  A.ok = false;

  A.init = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = G.AudioContext || G.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { return; }
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;
    master = ctx.createGain(); master.gain.value = 0.9;
    analyser = ctx.createAnalyser(); analyser.fftSize = 64;
    comp.connect(master); master.connect(analyser); analyser.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = A.musicVol; musicBus.connect(comp);
    sfxBus = ctx.createGain(); sfxBus.gain.value = A.sfxVol; sfxBus.connect(comp);
    // echo
    delay = ctx.createDelay(1); delayFb = ctx.createGain(); delayWet = ctx.createGain();
    delayFb.gain.value = 0.38; delayWet.gain.value = 0.32;
    delay.connect(delayFb); delayFb.connect(delay); delay.connect(delayWet); delayWet.connect(musicBus);
    // reverb from generated impulse
    verb = ctx.createConvolver(); verbWet = ctx.createGain(); verbWet.gain.value = 0.35;
    const len = ctx.sampleRate * 2.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    verb.buffer = ir; verb.connect(verbWet); verbWet.connect(musicBus);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    A.ok = true;
  };
  A.setVolumes = function (m, s) {
    A.musicVol = m; A.sfxVol = s;
    if (musicBus) musicBus.gain.setTargetAtTime(m, ctx.currentTime, 0.05);
    if (sfxBus) sfxBus.gain.setTargetAtTime(s, ctx.currentTime, 0.05);
  };
  const spec = new Uint8Array(32);
  A.spectrum = function () {
    if (!analyser) return null;
    analyser.getByteFrequencyData(spec);
    const out = [];
    for (let i = 0; i < 16; i++) out.push(spec[i] / 255);
    return out;
  };

  /* ---------------- instruments ---------------- */
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function env(g, t, a, peak, d, sus, rel, end) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * sus), t + a + d);
    g.gain.setValueAtTime(Math.max(0.0001, peak * sus), end);
    g.gain.exponentialRampToValueAtTime(0.0001, end + rel);
  }
  function kick(t, v) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    o.connect(g); g.connect(songGain || musicBus);
    o.start(t); o.stop(t + 0.4);
    duck(t);
  }
  let duckGain = null;
  function duck(t) {
    if (!duckGain) return;
    duckGain.gain.cancelScheduledValues(t);
    duckGain.gain.setValueAtTime(0.35, t);
    duckGain.gain.linearRampToValueAtTime(1, t + 0.16);
  }
  function noise(t, dur, type, f, q, v, dest) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(dest || songGain || musicBus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    return g;
  }
  function snare(t, v) {
    noise(t, 0.18, 'bandpass', 1900, 0.8, v);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
    g.gain.setValueAtTime(v * 0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g); g.connect(songGain || musicBus); o.start(t); o.stop(t + 0.15);
    const send = ctx.createGain(); send.gain.value = 0.25; g.connect(send); send.connect(verb);
  }
  function hat(t, v, open) { noise(t, open ? 0.22 : 0.05, 'highpass', 8000, 0.7, v); }
  function crash(t, v) { const g = noise(t, 1.8, 'highpass', 4500, 0.5, v); const s = ctx.createGain(); s.gain.value = 0.4; g.connect(s); s.connect(verb); }
  function tone(t, m, dur, type, v, cutoff, res, sendD, sendV, dest) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = type; o2.type = type;
    o.frequency.value = mtof(m); o2.frequency.value = mtof(m); o2.detune.value = 9;
    f.type = 'lowpass'; f.Q.value = res || 1;
    f.frequency.setValueAtTime(cutoff * 0.4, t);
    f.frequency.exponentialRampToValueAtTime(cutoff, t + 0.02);
    f.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.25), t + dur);
    env(g, t, 0.005, v, dur * 0.6, 0.5, 0.08, t + dur);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(dest || duckGain || musicBus);
    if (sendD) { const s = ctx.createGain(); s.gain.value = sendD; g.connect(s); s.connect(delay); }
    if (sendV) { const s = ctx.createGain(); s.gain.value = sendV; g.connect(s); s.connect(verb); }
    o.start(t); o2.start(t); o.stop(t + dur + 0.12); o2.stop(t + dur + 0.12);
  }
  function pad(t, ms, dur, v) {
    for (const m of ms) {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o2.type = 'sawtooth';
      o.frequency.value = mtof(m); o2.frequency.value = mtof(m); o2.detune.value = -12; o.detune.value = 8;
      f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 0.5;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(v, t + dur * 0.3);
      g.gain.linearRampToValueAtTime(v * 0.7, t + dur * 0.8);
      g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.3);
      o.connect(f); o2.connect(f); f.connect(g); g.connect(duckGain || musicBus);
      const s = ctx.createGain(); s.gain.value = 0.6; g.connect(s); s.connect(verb);
      o.start(t); o2.start(t); o.stop(t + dur + 0.4); o2.stop(t + dur + 0.4);
    }
  }

  /* ---------------- song sequencer ---------------- */
  let song = null, songStart = 0, nextStep = 0, timer = null, energy = 1, pendingEnergy = null, playing = false;
  let melody = null;
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function makeMelody(S) {
    const r = rng(S.seed);
    const notes = [];
    let deg = 4;
    for (let i = 0; i < 32; i++) {
      if (r() < 0.28) { notes.push(null); continue; }
      deg += Math.floor(r() * 5) - 2;
      deg = Math.max(0, Math.min(9, deg));
      notes.push(deg);
    }
    return notes;
  }
  const degToMidi = (S, deg, oct) => S.root + oct * 12 + S.scale[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);

  function schedStep(n, t) {
    const S = song;
    const e = energy;
    const stepDur = 60 / S.bpm / 4;
    const bar = Math.floor(n / 16), s16 = n % 16;
    const chordDeg = S.prog[bar % S.prog.length];
    const chord = [chordDeg, chordDeg + 2, chordDeg + 4].map((d) => degToMidi(S, d, 1));
    const bassNote = degToMidi(S, chordDeg, 0) - 12;
    // pads each bar
    if (s16 === 0) pad(t, chord.map((m) => m + 12), stepDur * 16, e === 0 ? 0.05 : 0.035);
    if (s16 === 0 && bar % 8 === 0 && e >= 2) crash(t, 0.25);
    // drums
    const dnb = S.style === 'dnb';
    if (e >= 1) {
      const k = dnb ? s16 === 0 || s16 === 10 : S.style === 'dub' ? s16 % 8 === 0 || s16 === 11 : s16 % 4 === 0;
      if (k) kick(t, 0.9);
    }
    if (e >= 2) {
      if (s16 === 4 || s16 === 12) snare(t, 0.45);
      if (dnb && s16 === 15 && bar % 2) snare(t, 0.2);
      if (s16 % 4 === 2) hat(t, 0.16, true);
      if (e >= 3 && s16 % 2 === 1) hat(t, 0.07);
    } else if (e >= 1 && s16 % 4 === 2) hat(t, 0.08);
    // bass
    if (e >= 1) {
      if (S.style === 'house' && s16 % 4 === 2) tone(t, bassNote, stepDur * 1.6, 'sawtooth', 0.22, 900, 6);
      else if (S.style === 'trance' && s16 % 4 !== 0) tone(t, bassNote, stepDur * 0.8, 'sawtooth', 0.18, 1100, 5);
      else if (S.style === 'dub' && (s16 === 0 || s16 === 3 || s16 === 6 || s16 === 10 || s16 === 14)) tone(t, bassNote + (s16 === 10 ? 12 : 0), stepDur * 2.2, 'square', 0.2, 600, 8);
      else if (dnb && (s16 === 0 || s16 === 6 || s16 === 8 || s16 === 11)) tone(t, bassNote, stepDur * 2.5, 'sawtooth', 0.24, 500 + (s16 * 90), 9);
    }
    // arp
    const arpOn = e === 0 ? s16 % 4 === 0 : e >= 2 ? true : s16 % 2 === 0;
    if (arpOn) {
      const idx = [0, 1, 2, 1, 0, 2, 1, 2][s16 % 8];
      tone(t, chord[idx] + 12 + (s16 % 8 === 7 ? 12 : 0), stepDur * 0.9, 'square', e === 0 ? 0.05 : 0.055, 2600, 2, 0.35, 0.1);
    }
    // lead melody in the drop
    if (e >= 3 && s16 % 2 === 0) {
      const d = melody[(bar % 4) * 8 + s16 / 2];
      if (d != null) tone(t, degToMidi(S, d + chordDeg % 2, 2), stepDur * 1.8, S.lead === 'tri' ? 'triangle' : S.lead === 'square' ? 'square' : 'sawtooth', 0.075, 3800, 3, 0.3, 0.25);
    }
  }
  function scheduler() {
    if (!playing) return;
    const stepDur = 60 / song.bpm / 4;
    while (songStart + nextStep * stepDur < ctx.currentTime + 0.14) {
      const t = songStart + nextStep * stepDur;
      if (pendingEnergy != null && nextStep % 4 === 0) {
        const up = pendingEnergy > energy;
        energy = pendingEnergy; pendingEnergy = null;
        if (up && energy >= 3) crash(t, 0.3);
      }
      if (t >= ctx.currentTime - 0.02) schedStep(nextStep, t);
      nextStep++;
    }
  }
  A.play = function (idx, offset, startEnergy) {
    if (!A.ok) return;
    A.stop(0.05);
    song = A.SONGS[idx % A.SONGS.length];
    melody = makeMelody(song);
    songGain = ctx.createGain();
    songGain.connect(musicBus);
    duckGain = ctx.createGain();
    duckGain.connect(songGain);
    energy = startEnergy != null ? startEnergy : 1;
    pendingEnergy = null;
    offset = offset || 0;
    songStart = ctx.currentTime + 0.05 - offset;
    const stepDur = 60 / song.bpm / 4;
    nextStep = Math.max(0, Math.ceil((ctx.currentTime + 0.05 - songStart) / stepDur));
    playing = true;
    timer = setInterval(scheduler, 25);
    scheduler();
  };
  A.stop = function (fade) {
    playing = false;
    if (timer) clearInterval(timer);
    timer = null;
    if (songGain && ctx) {
      const g = songGain;
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setTargetAtTime(0, ctx.currentTime, fade || 0.05);
      setTimeout(() => { try { g.disconnect(); } catch (e) { /* ignore */ } }, 1500);
      songGain = null;
      duckGain = null;
    }
  };
  A.setEnergy = function (e) { if (playing && e !== energy) pendingEnergy = e; else if (!playing) energy = e; };
  A.energy = () => energy;
  A.time = () => (ctx && playing ? ctx.currentTime - songStart : null);
  A.bpm = () => (song ? song.bpm : 120);
  A.isPlaying = () => playing;

  /* ---------------- sound effects ---------------- */
  A.sfx = function (name) {
    if (!A.ok) return;
    const t = ctx.currentTime;
    switch (name) {
      case 'die': {
        noise(t, 0.6, 'lowpass', 1800, 0.7, 0.9, sfxBus);
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.45);
        g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
        o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 0.5);
        break;
      }
      case 'win': {
        [0, 4, 7, 12, 16].forEach((d, i) => tone(t + i * 0.09, 72 + d, 0.5, 'square', 0.09, 4000, 2, 0.3, 0.4, sfxBus));
        crash(t, 0.4);
        break;
      }
      case 'click': tone(t, 84, 0.06, 'square', 0.05, 5000, 1, 0, 0, sfxBus); break;
      case 'place': tone(t, 76, 0.05, 'triangle', 0.08, 4000, 1, 0, 0, sfxBus); break;
      case 'delete': tone(t, 60, 0.07, 'square', 0.05, 1500, 1, 0, 0, sfxBus); break;
      case 'checkpoint': tone(t, 88, 0.12, 'triangle', 0.08, 5000, 1, 0, 0.2, sfxBus); break;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
