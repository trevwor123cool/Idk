/* BLACKTOP BRAWL - all sound is synthesized with WebAudio (no audio files needed) */
'use strict';
(function (BB) {
  const A = (BB.audio = {
    ctx: null,
    muted: false,
    musicWanted: true,
    musicPlaying: false,

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.master.connect(ctx.destination);
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
      comp.connect(this.master);
      this.bus = comp;
      this.sfx = ctx.createGain(); this.sfx.gain.value = 0.75; this.sfx.connect(comp);
      this.musicGain = ctx.createGain(); this.musicGain.gain.value = 0.16; this.musicGain.connect(comp);
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.engine = this.makeEngine(0.0);
      this.rival = this.makeEngine(0.0, 1.07);
    },

    setMuted(m) {
      this.muted = m;
      if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05);
    },

    // ---------------------------------------------------------- engines
    makeEngine(vol, detune = 1) {
      const ctx = this.ctx;
      const e = {};
      e.o1 = ctx.createOscillator(); e.o1.type = 'sawtooth';
      e.o2 = ctx.createOscillator(); e.o2.type = 'square';
      e.o3 = ctx.createOscillator(); e.o3.type = 'sawtooth';
      e.g2 = ctx.createGain(); e.g2.gain.value = 0.45;
      e.g3 = ctx.createGain(); e.g3.gain.value = 0.25;
      e.filter = ctx.createBiquadFilter(); e.filter.type = 'lowpass'; e.filter.frequency.value = 700; e.filter.Q.value = 5;
      // amplitude "putt-putt" modulation
      e.am = ctx.createGain(); e.am.gain.value = 0.7;
      e.lfo = ctx.createOscillator(); e.lfo.type = 'square'; e.lfo.frequency.value = 20;
      e.lfoGain = ctx.createGain(); e.lfoGain.gain.value = 0.3;
      e.lfo.connect(e.lfoGain); e.lfoGain.connect(e.am.gain);
      e.gain = ctx.createGain(); e.gain.gain.value = vol;
      e.o1.connect(e.filter); e.o2.connect(e.g2); e.g2.connect(e.filter); e.o3.connect(e.g3); e.g3.connect(e.filter);
      e.filter.connect(e.am); e.am.connect(e.gain); e.gain.connect(this.sfx);
      e.detune = detune;
      [e.o1, e.o2, e.o3, e.lfo].forEach((o) => o.start());
      return e;
    },
    driveEngine(e, speed, throttle, vol) {
      if (!e) return;
      const t = this.ctx.currentTime;
      // fake gearbox
      const gears = [0, 11, 20, 28, 36, 43, 52];
      let gi = 1;
      while (gi < gears.length - 1 && speed > gears[gi]) gi++;
      const lo = gears[gi - 1], hi = gears[gi];
      const frac = BB.clamp((speed - lo) / (hi - lo), 0, 1);
      const rpm = 0.28 + 0.72 * frac + throttle * 0.06;
      const f = (48 + rpm * 120) * e.detune;
      e.o1.frequency.setTargetAtTime(f, t, 0.04);
      e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.04);
      e.o3.frequency.setTargetAtTime(f * 1.505, t, 0.04);
      e.lfo.frequency.setTargetAtTime(f * 0.5, t, 0.04);
      e.filter.frequency.setTargetAtTime(380 + rpm * 1300 + throttle * 700, t, 0.05);
      e.gain.gain.setTargetAtTime(vol, t, 0.06);
    },
    setEngine(speed, throttle, active) {
      if (!this.ctx) return;
      this.driveEngine(this.engine, speed, throttle, active ? 0.075 + throttle * 0.05 : 0);
    },
    setRival(dist, speed) {
      if (!this.ctx) return;
      const v = BB.clamp(1 - dist / 45, 0, 1);
      this.driveEngine(this.rival, speed, 0.6, v * v * 0.07);
    },

    // ---------------------------------------------------------- primitives
    noise({ dur = 0.2, type = 'lowpass', freq = 1000, freqEnd, q = 1, gain = 0.3, attack = 0.003, when = 0 }) {
      if (!this.ctx) return;
      const ctx = this.ctx, t = ctx.currentTime + when;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.playbackRate.value = BB.rand(0.85, 1.15);
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
      if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(this.sfx);
      src.start(t, Math.random() * 1.0, dur + 0.05);
    },
    tone({ type = 'square', freq = 440, freqEnd, dur = 0.15, gain = 0.2, attack = 0.002, when = 0, dest }) {
      if (!this.ctx) return;
      const ctx = this.ctx, t = ctx.currentTime + when;
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || this.sfx);
      o.start(t); o.stop(t + dur + 0.05);
    },

    // ---------------------------------------------------------- effects
    whoosh(vol = 1) {
      this.noise({ dur: 0.2, type: 'bandpass', freq: 500, freqEnd: 1800, q: 1.5, gain: 0.22 * vol, attack: 0.04 });
    },
    hit(vol = 1) {
      if (vol < 0.03) return;
      this.tone({ type: 'sine', freq: 160, freqEnd: 45, dur: 0.22, gain: 0.7 * vol });
      this.noise({ dur: 0.12, type: 'lowpass', freq: 2200, freqEnd: 300, gain: 0.5 * vol });
      this.noise({ dur: 0.05, type: 'highpass', freq: 2500, gain: 0.25 * vol });
      this.tone({ type: 'square', freq: 220, freqEnd: 110, dur: 0.08, gain: 0.08 * vol });
    },
    clank(vol = 1) {
      if (vol < 0.03) return;
      this.tone({ type: 'square', freq: BB.rand(500, 700), freqEnd: 240, dur: 0.1, gain: 0.08 * vol });
      this.noise({ dur: 0.08, type: 'bandpass', freq: 1800, q: 3, gain: 0.25 * vol });
    },
    crash(vol = 1) {
      if (vol < 0.03) return;
      this.noise({ dur: 1.1, type: 'lowpass', freq: 3000, freqEnd: 200, gain: 0.55 * vol, attack: 0.005 });
      this.tone({ type: 'sine', freq: 120, freqEnd: 35, dur: 0.4, gain: 0.7 * vol });
      for (let i = 0; i < 4; i++) {
        this.tone({ type: 'square', freq: BB.rand(300, 1100), freqEnd: BB.rand(120, 300), dur: BB.rand(0.15, 0.4), gain: 0.05 * vol, when: i * 0.07 });
      }
      this.noise({ dur: 0.6, type: 'bandpass', freq: 4000, freqEnd: 1500, q: 2, gain: 0.18 * vol, when: 0.1 });
    },
    land(vol = 1) {
      if (vol < 0.03) return;
      this.tone({ type: 'sine', freq: 110, freqEnd: 40, dur: 0.25, gain: 0.55 * vol });
      this.noise({ dur: 0.18, type: 'lowpass', freq: 900, gain: 0.35 * vol });
    },
    launch(vol = 1) {
      this.tone({ type: 'sawtooth', freq: 180, freqEnd: 720, dur: 0.45, gain: 0.08 * vol });
      this.noise({ dur: 0.5, type: 'bandpass', freq: 400, freqEnd: 2600, q: 2, gain: 0.25 * vol, attack: 0.05 });
      this.tone({ type: 'sine', freq: 90, freqEnd: 50, dur: 0.2, gain: 0.4 * vol });
    },
    beep(high) {
      this.tone({ type: 'square', freq: high ? 880 : 440, dur: high ? 0.6 : 0.25, gain: 0.16 });
      if (high) this.tone({ type: 'square', freq: 1320, dur: 0.6, gain: 0.08 });
    },
    ui(up = true) {
      this.tone({ type: 'square', freq: up ? 990 : 660, dur: 0.06, gain: 0.08 });
    },
    select() {
      this.tone({ type: 'square', freq: 660, dur: 0.08, gain: 0.1 });
      this.tone({ type: 'square', freq: 1320, dur: 0.12, gain: 0.1, when: 0.07 });
    },
    fanfare() {
      const notes = [523, 659, 784, 1047, 784, 1047];
      notes.forEach((f, i) => this.tone({ type: 'square', freq: f, dur: 0.16, gain: 0.12, when: i * 0.11 }));
    },

    // ---------------------------------------------------------- chiptune music
    startMusic() {
      if (!this.ctx || this.musicPlaying || !this.musicWanted) return;
      this.musicPlaying = true;
      this.step = 0;
      this.nextNote = this.ctx.currentTime + 0.1;
      this.musicTimer = setInterval(() => this.schedule(), 25);
    },
    stopMusic() {
      this.musicPlaying = false;
      clearInterval(this.musicTimer);
    },
    schedule() {
      const ctx = this.ctx;
      const sixteenth = 60 / 148 / 4;
      const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
      // A minor driving progression: Am F C G | Am F G E
      const prog = [[45, 0], [41, 1], [48, 1], [43, 1], [45, 0], [41, 1], [43, 1], [40, 1]];
      const lead = [0, 12, 7, 12, 15, 12, 7, 3, 0, 12, 7, 12, 19, 17, 15, 12];
      while (this.nextNote < ctx.currentTime + 0.12) {
        const s = this.step;
        const bar = Math.floor(s / 16) % prog.length;
        const [root, major] = prog[bar];
        const third = major ? 4 : 3;
        const when = this.nextNote - ctx.currentTime;
        const st = s % 16;
        const dest = this.musicGain;
        // bass: driving eighths with octave pops
        if (st % 2 === 0) {
          const n = root + (st % 8 === 6 ? 12 : 0);
          this.tone({ type: 'triangle', freq: midi(n), dur: sixteenth * 1.8, gain: 0.5, when, dest });
          this.tone({ type: 'square', freq: midi(n), dur: sixteenth * 1.2, gain: 0.07, when, dest });
        }
        // arpeggio lead
        const chord = [0, third, 7, 12];
        const useMelody = Math.floor(s / 128) % 2 === 1;
        let iv = useMelody ? lead[st] : chord[st % 4];
        if (useMelody && iv % 12 === 3) iv = Math.floor(iv / 12) * 12 + third; // fit melody to chord
        this.tone({ type: 'square', freq: midi(root + 24 + iv), dur: sixteenth * 0.9, gain: 0.06, when, dest });
        // drums
        if (st % 8 === 0) this.tone({ type: 'sine', freq: 150, freqEnd: 40, dur: 0.16, gain: 0.8, when, dest });
        if (st % 8 === 4) this.noiseTo(dest, when, 0.12, 'bandpass', 1800, 0.35);
        if (st % 2 === 1) this.noiseTo(dest, when, 0.03, 'highpass', 7000, 0.12);
        this.nextNote += sixteenth;
        this.step++;
      }
    },
    noiseTo(dest, when, dur, type, freq, gain) {
      const ctx = this.ctx, t = ctx.currentTime + when;
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(dest);
      src.start(t, Math.random(), dur + 0.02);
    },
  });
})(window.BB);
