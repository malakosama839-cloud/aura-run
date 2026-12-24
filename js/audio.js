/* ═══════════════════════════════════════════════════════════════
   AURA RUN — Audio Engine
   Fully procedural Web Audio music + sound effects (no samples needed).
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const AURA = (window.AURA = window.AURA || {});
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

  const CHORDS = [
    [50, 53, 57, 60], // Dm add b? — D F A C
    [46, 50, 53, 57], // Bb maj7 — Bb D F A
    [53, 57, 60, 64], // F maj7 — F A C E
    [48, 52, 55, 59], // C maj7 — C E G B
  ];
  const BASS_ROOTS = [38, 34, 41, 36];
  const ARP_IDX = [0, 1, 2, 3, 2, 1, 2, 3, 0, 2, 1, 3, 2, 3, 1, 2];
  const BASS_STEPS = { 0: 0, 2: 0, 3: 12, 4: 0, 6: 0, 7: 12, 8: 0, 10: 0, 11: 12, 12: 0, 14: 7, 15: 12 };
  const LEAD = [
    { 0: 74, 3: 77, 6: 76, 8: 74, 11: 69, 14: 72 },
    { 0: 74, 4: 77, 8: 79, 10: 81, 12: 79, 14: 76 },
    { 0: 72, 3: 76, 6: 79, 8: 77, 11: 72, 14: 74 },
    { 0: 71, 4: 74, 8: 76, 10: 74, 12: 72, 14: 69 },
  ];

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.ready = false;
      this.volume = 0.7;
      this.muted = false;
      this.mode = 'menu';
      this.wantedMode = 'menu';
      this.bpm = 108;
      this.step = 0;
      this.barCount = 0;
      this.nextNoteTime = 0;
      this.timer = null;
      this.chase = 0.12;
      this._lastDrone = -1;
      this._noiseBuf = null;
    }

    init() {
      if (this.ready) return true;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try {
        const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 4;
        comp.attack.value = 0.004;
        comp.release.value = 0.18;
        this.master.connect(comp);
        comp.connect(ctx.destination);

        this.musicBus = ctx.createGain();
        this.musicBus.gain.value = 0.0;
        this.musicBus.connect(this.master);
        this.sfxBus = ctx.createGain();
        this.sfxBus.gain.value = 0.9;
        this.sfxBus.connect(this.master);

        // tempo-synced echo for arps, lead and collectibles
        this.delay = ctx.createDelay(1.5);
        this.delay.delayTime.value = 0.33;
        const fb = ctx.createGain();
        fb.gain.value = 0.27;
        const wet = ctx.createGain();
        wet.gain.value = 0.42;
        const damp = ctx.createBiquadFilter();
        damp.type = 'lowpass';
        damp.frequency.value = 2600;
        this.delaySend = ctx.createGain();
        this.delaySend.gain.value = 1;
        this.delaySend.connect(this.delay);
        this.delay.connect(damp);
        damp.connect(fb);
        fb.connect(this.delay);
        damp.connect(wet);
        wet.connect(this.musicBus);
        this.sfxDelay = ctx.createGain();
        this.sfxDelay.gain.value = 0.55;
        this.sfxDelay.connect(this.delay);

        // reusable white noise buffer
        const len = ctx.sampleRate * 2;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this._noiseBuf = buf;

        // leukocyte pursuit drone
        const drone = ctx.createBufferSource();
        drone.buffer = buf;
        drone.loop = true;
        const df = ctx.createBiquadFilter();
        df.type = 'bandpass';
        df.frequency.value = 160;
        df.Q.value = 1.1;
        const dg = ctx.createGain();
        dg.gain.value = 0;
        drone.connect(df); df.connect(dg); dg.connect(this.musicBus);
        drone.start();
        this.drone = { src: drone, filter: df, gain: dg };

        this.ready = true;
        this.delay.delayTime.value = (60 / this.bpm) * 0.75;
        this.mode = this.wantedMode;
        this._applyMode(this.mode, true);
        this.nextNoteTime = ctx.currentTime + 0.08;
        this.timer = setInterval(() => this._tick(), 25);
        return true;
      } catch (err) {
        console.warn('[AURA audio] init failed', err);
        this.ready = false;
        return false;
      }
    }

    unlock() {
      if (!this.ready) this.init();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, Number(v) || 0));
      if (this.ready) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.035);
      }
    }

    setMuted(m) {
      this.muted = !!m;
      if (this.ready) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.025);
      }
    }

    setMode(mode) {
      this.wantedMode = mode;
      if (!this.ready) return;
      this._applyMode(mode, false);
    }

    _applyMode(mode, instant) {
      this.mode = mode;
      const t = this.ctx.currentTime;
      const bpm = mode === 'run' ? 126 : 108;
      const bpmChanged = bpm !== this.bpm;
      this.bpm = bpm;
      if (this.delay) this.delay.delayTime.setTargetAtTime((60 / bpm) * 0.75, t, 0.1);
      const busTarget = mode === 'run' ? 0.6 : mode === 'menu' ? 0.47 : mode === 'pause' ? 0.2 : 0.0;
      if (instant) this.musicBus.gain.value = busTarget;
      else this.musicBus.gain.setTargetAtTime(busTarget, t, 0.12);
      if (bpmChanged || mode === 'run') {
        // restart the groove cleanly at bar 1
        this.step = 0;
        this.barCount = 0;
        this.nextNoteTime = t + 0.09;
      }
      if (mode !== 'run') {
        this.chase = Math.min(this.chase, 0.3);
      }
    }

    setChase(p) {
      this.chase = Math.max(0, Math.min(1, p));
      if (this.mode !== 'run' || !this.ready) return;
      if (Math.abs(this.chase - this._lastDrone) > 0.025) {
        this._lastDrone = this.chase;
        const t = this.ctx.currentTime;
        this.drone.gain.gain.setTargetAtTime(0.05 + Math.pow(this.chase, 1.3) * 0.42, t, 0.25);
        this.drone.filter.frequency.setTargetAtTime(115 + this.chase * 185, t, 0.3);
      }
    }

    _tick() {
      if (!this.ready || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const stepDur = 60 / this.bpm / 4;
      if (this.nextNoteTime < now - 0.25) this.nextNoteTime = now + 0.06;
      while (this.nextNoteTime < now + 0.12) {
        if (this.mode !== 'gameover' && this.mode !== 'caught') {
          this._scheduleStep(this.step, this.nextNoteTime, stepDur);
        }
        this.nextNoteTime += stepDur;
        this.step++;
        if (this.step % 16 === 0) this.barCount++;
      }
    }

    _scheduleStep(step, t, sd) {
      const mode = this.mode;
      const run = mode === 'run';
      const menu = mode === 'menu';
      const bar = Math.floor(step / 16);
      const s = step % 16;
      const chordIdx = bar % 4;
      const chord = CHORDS[chordIdx];
      const root = BASS_ROOTS[chordIdx];

      // ── Pad: one lush chord per bar ──────────────────────────────
      if (s === 0) {
        const g = menu ? 0.058 : 0.048;
        chord.forEach((n, i) => {
          this._pad(midi(n + 12), t, sd * 16.4, g * (i === 0 ? 1 : 0.74), i);
        });
      }

      // ── Drums (run only) ─────────────────────────────────────────
      if (run) {
        if (s === 0 || s === 4 || s === 8 || s === 12) this._kick(t, 0.95);
        if (s === 10) this._kick(t, 0.35);
        if (s === 4 || s === 12) { this._snare(t, 0.42); this._clap(t, 0.23); }
        if (s % 2 === 0) this._hat(t, s % 4 === 2 ? 0.13 : 0.065, s % 4 === 2 ? 0.115 : 0.035);
        else if (bar % 2 === 1) this._hat(t, 0.035, 0.025);
      } else if (menu) {
        // soft heartbeat pulse instead of drums
        if (s === 0 || s === 8) {
          this._heartThump(t, 0.22, 62, 40);
          this._heartThump(t + sd * 1.35, 0.13, 52, 36);
        }
        if (s % 4 === 2) this._hat(t, 0.035, 0.06);
      }

      // ── Bass ─────────────────────────────────────────────────────
      const playBass = menu ? (s === 0 || s === 3 || s === 8 || s === 11) : (run && BASS_STEPS[s] !== undefined);
      if (playBass) {
        const note = root + BASS_STEPS[s];
        this._bass(midi(note), t, sd * (run ? 1.65 : 2.4), run ? 0.25 : 0.15);
      }

      // ── Arpeggio ─────────────────────────────────────────────────
      if ((run || menu) && (run || s % 2 === 0)) {
        const n = chord[ARP_IDX[s]] + 12 + (s % 8 === 7 ? 12 : 0);
        this._pluck(midi(n), t, run ? 0.072 : 0.052, 0.17, 'triangle');
        if (run && s % 4 === 0) this._pluck(midi(n + 12), t, 0.022, 0.1, 'sine');
      }

      // ── Lead motif (enters after 2 bars of running) ──────────────
      if (run && bar >= 2) {
        const motif = LEAD[bar % 4];
        if (motif[s] !== undefined) {
          this._lead(midi(motif[s]), t, sd * 2.7, 0.082);
        }
      }

      // ── Heartbeat / leukocyte proximity layer ────────────────────
      if (run && (s === 0 || s === 8)) {
        const c = this.chase;
        this._heartThump(t, 0.11 + c * 0.26, 58, 36);
        this._heartThump(t + sd * 1.45, 0.075 + c * 0.16, 50, 33);
      }
    }

    // ── Instruments ──────────────────────────────────────────────
    _env(gain, t, a, d, peak, sustain = 0.0001, hold = 0) {
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + a);
      gain.gain.setValueAtTime(peak, t + a + hold);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + a + hold + d);
    }

    _kick(t, vel) {
      const c = this.ctx;
      const o = c.createOscillator(); const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(155, t);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.82 * vel, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      o.connect(g); g.connect(this.musicBus);
      o.start(t); o.stop(t + 0.27);
      // click transient
      this._noise(t, 0.012, 'highpass', 2500, 0.12 * vel, this.musicBus);
    }

    _snare(t, vel) {
      const c = this.ctx;
      const o = c.createOscillator(); const g = c.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(190, t);
      o.frequency.exponentialRampToValueAtTime(120, t + 0.08);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.34 * vel, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + 0.16);
      this._noise(t, 0.15, 'bandpass', 1900, 0.3 * vel, this.musicBus, 0.8);
    }

    _clap(t, vel) {
      for (let i = 0; i < 3; i++) {
        this._noise(t + i * 0.012, 0.07, 'bandpass', 1450 + i * 220, vel * (0.7 - i * 0.12), this.musicBus, 1.3);
      }
    }

    _hat(t, vel, decay) {
      this._noise(t, decay, 'highpass', 7600, vel, this.musicBus);
    }

    _noise(t, dur, type, freq, vel, dest, q = 0.7) {
      const c = this.ctx;
      const src = c.createBufferSource(); src.buffer = this._noiseBuf;
      src.loop = true;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(dest || this.musicBus);
      const off = Math.random() * 1.5;
      src.start(t, off); src.stop(t + dur + 0.03);
    }

    _pad(freq, t, dur, vel, idx) {
      const c = this.ctx;
      const g = c.createGain();
      const f = c.createBiquadFilter();
      f.type = 'lowpass'; f.Q.value = 0.7;
      f.frequency.setValueAtTime(520 + idx * 70, t);
      f.frequency.linearRampToValueAtTime(1450 + idx * 130, t + dur * 0.5);
      f.frequency.linearRampToValueAtTime(700, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel, t + 0.36);
      g.gain.setValueAtTime(vel, t + dur * 0.7);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      for (let k = 0; k < 2; k++) {
        const o = c.createOscillator();
        o.type = k === 0 ? 'sawtooth' : 'triangle';
        o.frequency.value = freq;
        o.detune.value = k === 0 ? -7 - idx : 8 + idx;
        o.connect(f);
        o.start(t); o.stop(t + dur + 0.05);
      }
      f.connect(g); g.connect(this.musicBus);
    }

    _bass(freq, t, dur, vel) {
      const c = this.ctx;
      const o = c.createOscillator(); const o2 = c.createOscillator();
      const g = c.createGain(); const f = c.createBiquadFilter();
      o.type = 'sawtooth'; o2.type = 'square';
      o.frequency.value = freq; o2.frequency.value = freq * 0.5;
      o.detune.value = -5;
      f.type = 'lowpass'; f.Q.value = 3.2;
      f.frequency.setValueAtTime(1050, t);
      f.frequency.exponentialRampToValueAtTime(210, t + Math.min(0.28, dur));
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel, t + 0.008);
      g.gain.exponentialRampToValueAtTime(vel * 0.55, t + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
      o.connect(f); o2.connect(f); f.connect(g); g.connect(this.musicBus);
      o.start(t); o2.start(t); o.stop(t + dur + 0.08); o2.stop(t + dur + 0.08);
    }

    _pluck(freq, t, vel, dur, type) {
      const c = this.ctx;
      const o = c.createOscillator(); const g = c.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.musicBus);
      if (this.delaySend) g.connect(this.delaySend);
      o.start(t); o.stop(t + dur + 0.04);
    }

    _lead(freq, t, dur, vel) {
      const c = this.ctx;
      const g = c.createGain(); const f = c.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.setValueAtTime(2900, t); f.frequency.exponentialRampToValueAtTime(900, t + dur);
      f.Q.value = 1.5;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel, t + 0.025);
      g.gain.setValueAtTime(vel * 0.8, t + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = 4;
      const o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = freq * 1.003;
      o.connect(f); o2.connect(f); f.connect(g); g.connect(this.musicBus); g.connect(this.delaySend);
      o.start(t); o2.start(t); o.stop(t + dur + 0.12); o2.stop(t + dur + 0.12);
    }

    _heartThump(t, vel, f0, f1) {
      const c = this.ctx;
      const o = c.createOscillator(); const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + 0.12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g); g.connect(this.musicBus);
      o.start(t); o.stop(t + 0.25);
    }

    // ── Sound-effect building blocks ─────────────────────────────
    _sTone({ f = 440, f1 = null, type = 'sine', dur = 0.2, vel = 0.2, attack = 0.006, delay = 0, dest = null, slide = 0.25, detune = 0 }) {
      if (!this.ready) return;
      const c = this.ctx, t = c.currentTime + delay;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
      if (f1 !== null) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + slide);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || this.sfxBus);
      o.start(t); o.stop(t + dur + 0.03);
    }

    _sNoise({ dur = 0.2, type = 'bandpass', f = 900, f1 = null, q = 0.8, vel = 0.2, delay = 0, attack = 0.004, dest = null, slide = 0.2 }) {
      if (!this.ready) return;
      const c = this.ctx, t = c.currentTime + delay;
      const src = c.createBufferSource(); src.buffer = this._noiseBuf; src.loop = true;
      const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
      if (f1 !== null) fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + slide);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(fl); fl.connect(g); g.connect(dest || this.sfxBus);
      src.start(t, Math.random() * 1.4); src.stop(t + dur + 0.04);
    }

    // ── Public SFX dispatcher ────────────────────────────────────
    sfx(name, opts = {}) {
      if (!this.ready) return;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      const D = this.sfxDelay;
      switch (name) {
        case 'ui':
          this._sTone({ f: 660, f1: 920, type: 'triangle', dur: 0.07, vel: 0.11, slide: 0.05 });
          break;
        case 'uiBack':
          this._sTone({ f: 520, f1: 340, type: 'triangle', dur: 0.08, vel: 0.1, slide: 0.06 });
          break;
        case 'count':
          this._sTone({ f: 520, type: 'sine', dur: 0.16, vel: 0.24 });
          this._sTone({ f: 1040, type: 'triangle', dur: 0.1, vel: 0.06 });
          break;
        case 'go':
          [523, 659, 784, 1046].forEach((f, i) => this._sTone({ f, type: 'triangle', dur: 0.24, vel: 0.2, delay: i * 0.055 }));
          this._sNoise({ dur: 0.4, type: 'bandpass', f: 800, f1: 4200, vel: 0.16, slide: 0.36 });
          break;
        case 'lane':
          this._sNoise({ dur: 0.1, type: 'bandpass', f: opts.dir < 0 ? 640 : 880, f1: opts.dir < 0 ? 320 : 1360, q: 1.1, vel: 0.14, slide: 0.08 });
          this._sTone({ f: opts.dir < 0 ? 260 : 320, f1: opts.dir < 0 ? 200 : 400, type: 'sine', dur: 0.07, vel: 0.06, slide: 0.05 });
          break;
        case 'jump':
          this._sTone({ f: 250, f1: 720, type: 'sine', dur: 0.22, vel: 0.22, slide: 0.2 });
          this._sTone({ f: 500, f1: 1440, type: 'triangle', dur: 0.16, vel: 0.07, slide: 0.16 });
          this._sNoise({ dur: 0.22, type: 'bandpass', f: 700, f1: 2600, q: 0.9, vel: 0.13, slide: 0.2 });
          break;
        case 'slide':
          this._sNoise({ dur: 0.3, type: 'lowpass', f: 2400, f1: 260, q: 2.2, vel: 0.24, slide: 0.26 });
          this._sTone({ f: 330, f1: 110, type: 'sawtooth', dur: 0.26, vel: 0.07, slide: 0.24 });
          break;
        case 'dive':
          this._sTone({ f: 600, f1: 130, type: 'sine', dur: 0.2, vel: 0.14, slide: 0.18 });
          break;
        case 'heart': {
          const combo = Math.min(opts.combo || 0, 14);
          const base = 760 * Math.pow(2, combo / 14);
          this._sTone({ f: base, type: 'sine', dur: 0.2, vel: 0.2 });
          this._sTone({ f: base * 1.5, type: 'triangle', dur: 0.16, vel: 0.1, delay: 0.025 });
          this._sTone({ f: base * 2.0, type: 'sine', dur: 0.22, vel: 0.07, delay: 0.055, dest: D });
          this._sTone({ f: base * 0.5, type: 'sine', dur: 0.12, vel: 0.12, dest: D });
          break;
        }
        case 'heartGold':
          [880, 1108.7, 1318.5, 1760].forEach((f, i) => {
            this._sTone({ f, type: 'triangle', dur: 0.3, vel: 0.19, delay: i * 0.055 });
            this._sTone({ f: f * 2, type: 'sine', dur: 0.25, vel: 0.06, delay: i * 0.055 + 0.02, dest: D });
          });
          this._sNoise({ dur: 0.35, type: 'highpass', f: 5200, vel: 0.09, delay: 0.04 });
          break;
        case 'heartCore': {
          const seq = [659.3, 830.6, 987.8, 1318.5, 1661.2];
          seq.forEach((f, i) => {
            this._sTone({ f, type: 'sine', dur: 0.28, vel: 0.14, delay: i * 0.04 });
            this._sTone({ f: f * 1.006, type: 'triangle', dur: 0.22, vel: 0.075, delay: i * 0.04 + 0.015, dest: D });
          });
          this._sNoise({ dur: 0.3, type: 'bandpass', f: 2400, f1: 5200, vel: 0.1, delay: 0.02, slide: 0.25 });
          break;
        }
        case 'powerGolden':
          [392, 523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => {
            this._sTone({ f, type: 'triangle', dur: 0.45, vel: 0.17, delay: i * 0.07 });
            this._sTone({ f: f * 2, type: 'sine', dur: 0.34, vel: 0.075, delay: i * 0.07, dest: D });
          });
          this._sTone({ f: 95, f1: 48, type: 'sine', dur: 0.55, vel: 0.38, slide: 0.4 });
          this._sNoise({ dur: 0.7, type: 'highpass', f: 6400, vel: 0.075, delay: 0.08 });
          break;
        case 'powerPulse':
          this._sTone({ f: 1600, f1: 190, type: 'sawtooth', dur: 0.32, vel: 0.2, slide: 0.28 });
          this._sTone({ f: 260, f1: 1900, type: 'square', dur: 0.36, vel: 0.1, delay: 0.05, slide: 0.32 });
          this._sNoise({ dur: 0.45, type: 'bandpass', f: 500, f1: 4800, q: 1.2, vel: 0.28, slide: 0.38 });
          for (let i = 0; i < 5; i++) this._sNoise({ dur: 0.035, type: 'highpass', f: 3200, vel: 0.16, delay: 0.08 + i * 0.055 });
          break;
        case 'powerScanner':
          this._sNoise({ dur: 0.6, type: 'bandpass', f: 420, f1: 3200, q: 4.5, vel: 0.2, slide: 0.55 });
          [1174.7, 1568, 1174.7, 1760].forEach((f, i) => {
            this._sTone({ f, type: 'sine', dur: 0.2, vel: 0.13, delay: 0.1 + i * 0.11, dest: D });
            this._sTone({ f: f * 2, type: 'sine', dur: 0.08, vel: 0.06, delay: 0.1 + i * 0.11 });
          });
          break;
        case 'powerRegen':
          [392, 523.3, 659.3, 784, 987.8].forEach((f, i) => this._sTone({ f, type: 'sine', dur: 0.5, vel: 0.16, attack: 0.04, delay: i * 0.06 }));
          this._sTone({ f: 196, f1: 392, type: 'triangle', dur: 0.5, vel: 0.1, attack: 0.08, slide: 0.4 });
          this._sNoise({ dur: 0.55, type: 'bandpass', f: 1800, f1: 5200, vel: 0.07, slide: 0.45 });
          break;
        case 'powerEnd':
          this._sTone({ f: 660, f1: 330, type: 'sine', dur: 0.24, vel: 0.12, slide: 0.2 });
          break;
        case 'hit':
          this._sTone({ f: 160, f1: 44, type: 'sine', dur: 0.42, vel: 0.55, slide: 0.32 });
          this._sTone({ f: 320, f1: 90, type: 'sawtooth', dur: 0.22, vel: 0.18, slide: 0.2 });
          this._sNoise({ dur: 0.28, type: 'lowpass', f: 1800, f1: 220, q: 2.4, vel: 0.42, slide: 0.25 });
          this._sNoise({ dur: 0.09, type: 'highpass', f: 3600, vel: 0.24 });
          break;
        case 'shatter':
          this._sNoise({ dur: 0.32, type: 'highpass', f: 2400, f1: 800, q: 1.2, vel: 0.36, slide: 0.28 });
          this._sNoise({ dur: 0.2, type: 'bandpass', f: 900, f1: 300, q: 1.5, vel: 0.28, slide: 0.2 });
          [1480, 1975, 2637, 3320].forEach((f, i) => this._sTone({ f, f1: f * 0.86, type: 'triangle', dur: 0.15, vel: 0.07, delay: i * 0.022, slide: 0.12 }));
          break;
        case 'roar':
          this._sNoise({ dur: 0.75, type: 'bandpass', f: 130, f1: 420, q: 1.6, vel: 0.42, slide: 0.5, attack: 0.06 });
          this._sNoise({ dur: 0.55, type: 'bandpass', f: 380, f1: 160, q: 2, vel: 0.26, delay: 0.25, slide: 0.4 });
          this._sTone({ f: 86, f1: 58, type: 'sawtooth', dur: 0.65, vel: 0.16, slide: 0.45, attack: 0.05 });
          break;
        case 'shieldBlock':
          this._sTone({ f: 1240, f1: 900, type: 'triangle', dur: 0.22, vel: 0.16, slide: 0.18 });
          this._sTone({ f: 620, type: 'sine', dur: 0.25, vel: 0.1 });
          this._sNoise({ dur: 0.14, type: 'highpass', f: 4200, vel: 0.1 });
          break;
        case 'heal':
          [523.3, 659.3, 1046.5].forEach((f, i) => this._sTone({ f, type: 'sine', dur: 0.42, vel: 0.15, delay: i * 0.075 }));
          this._sNoise({ dur: 0.45, type: 'bandpass', f: 2200, f1: 4800, vel: 0.07, slide: 0.35 });
          break;
        case 'zone':
          this._sNoise({ dur: 0.9, type: 'bandpass', f: 300, f1: 2400, q: 1.4, vel: 0.22, slide: 0.7, attack: 0.2 });
          this._sTone({ f: 196, type: 'sine', dur: 1.1, vel: 0.2, attack: 0.08 });
          this._sTone({ f: 293.7, type: 'triangle', dur: 1.0, vel: 0.11, attack: 0.1, delay: 0.08 });
          this._sTone({ f: 392, type: 'sine', dur: 0.9, vel: 0.08, delay: 0.16, dest: D });
          break;
        case 'select':
          this._sTone({ f: 740, f1: 1110, type: 'triangle', dur: 0.12, vel: 0.12, slide: 0.09 });
          this._sTone({ f: 1480, type: 'sine', dur: 0.15, vel: 0.06, delay: 0.04, dest: D });
          break;
        case 'record':
          [659.3, 784, 987.8, 1318.5].forEach((f, i) => this._sTone({ f, type: 'triangle', dur: 0.45, vel: 0.16, delay: i * 0.09 }));
          break;
        case 'gameOver':
          this._sTone({ f: 82, f1: 28, type: 'sine', dur: 1.7, vel: 0.62, slide: 1.3, attack: 0.01 });
          this._sNoise({ dur: 1.6, type: 'lowpass', f: 2600, f1: 120, q: 1.6, vel: 0.36, slide: 1.4 });
          [392, 349.2, 311.1, 233.1].forEach((f, i) => {
            this._sTone({ f, f1: f * 0.94, type: 'sawtooth', dur: 0.7, vel: 0.1, delay: 0.2 + i * 0.2, slide: 0.3 });
            this._sTone({ f: f * 1.5, type: 'triangle', dur: 0.6, vel: 0.07, delay: 0.2 + i * 0.2 + 0.01, dest: D });
          });
          this._sTone({ f: 523.3, f1: 261.6, type: 'sawtooth', dur: 0.8, vel: 0.13, delay: 0.15, slide: 0.75 });
          this._sNoise({ dur: 1.1, type: 'bandpass', f: 180, f1: 520, q: 2.2, vel: 0.34, delay: 0.1, slide: 0.6, attack: 0.08 });
          break;
        default:
          break;
      }
    }
  }

  AURA.AudioEngine = AudioEngine;
})();
