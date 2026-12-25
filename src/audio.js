// Fully procedural Web Audio sound engine — no external audio files.
// Gunshots, bolts, reloads, explosions, impacts, ambience, engines and adaptive music
// are all synthesised at runtime so the game works offline.
import * as THREE from 'three';

const MUSIC_CHORDS = [
  [73.42, 87.31, 110.0], // Dm
  [58.27, 73.42, 87.31], // Bb
  [87.31, 110.0, 130.81], // F
  [65.41, 82.41, 98.0], // C
  [73.42, 87.31, 110.0], // Dm
  [55.0, 65.41, 82.41], // Am
];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.vol = { master: 0.85, sfx: 0.9, music: 0.55 };
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this._noise = null;
    this._amb = {};
    this._loops = new Set();
    this._musicT = 0;
    this._beat = 0;
    this._intensity = 0;
    this._intensitySmoothed = 0;
    this._lastImpact = 0;
    this._weather = 'clear';
    this._musicNodes = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      // White noise buffer (2 s, faded ends avoided by looping random offsets)
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noise = buf;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 24;
      comp.ratio.value = 9;
      comp.attack.value = 0.003;
      comp.release.value = 0.25;

      this.master = ctx.createGain();
      this.master.connect(comp);
      comp.connect(ctx.destination);

      this.sfx = ctx.createGain();
      this.sfx.connect(this.master);
      this.music = ctx.createGain();
      this.music.connect(this.master);
      this.ambBus = ctx.createGain();
      this.ambBus.connect(this.master);
      this._applyVolumes();
      this.ready = true;
      this._setupAmbience();
      this._setupMusic();
    } catch (e) {
      console.warn('Audio init failed', e);
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setVolumes(v) {
    Object.assign(this.vol, v);
    this._applyVolumes();
  }

  _applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
    this.music.gain.setTargetAtTime(this.vol.music * 0.7, t, 0.05);
    this.ambBus.gain.setTargetAtTime(this.vol.sfx * 0.9, t, 0.08);
  }

  setListener(pos, yaw) {
    this.pos.copy(pos);
    this.yaw = yaw;
  }

  // ---------------------------------------------------------------- helpers
  _spatial(pos) {
    if (!pos) return { gain: 1, pan: 0, dist: 0 };
    const dx = pos.x - this.pos.x;
    const dy = (pos.y ?? this.pos.y) - this.pos.y;
    const dz = pos.z - this.pos.z;
    const dist = Math.hypot(dx, dy, dz);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const pan = Math.max(-1, Math.min(1, ((dx * rx + dz * rz) / Math.max(dist, 1.5)) * 0.85));
    const gain = 1 / (1 + Math.pow(dist / 22, 1.55));
    return { gain, pan, dist };
  }

  _connectOut(node, pan, bus) {
    const ctx = this.ctx;
    if (pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      node.connect(p);
      p.connect(bus || this.sfx);
    } else {
      node.connect(bus || this.sfx);
    }
  }

  _noiseBurst(t, dur, o = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'lowpass';
    const f0 = Math.max(20, o.freq || 1000);
    f.frequency.setValueAtTime(f0, t);
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t + dur);
    f.Q.value = o.Q ?? 0.7;
    const g = ctx.createGain();
    const peak = Math.max(0.0002, o.gain ?? 0.5);
    const atk = o.attack ?? 0.002;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    this._connectOut(g, o.pan || 0, o.bus);
    const off = o.offset ?? Math.random() * 1.5;
    src.start(t, off);
    src.stop(t + dur + 0.06);
  }

  _tone(t, o = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    const f0 = Math.max(10, o.freq || 200);
    osc.frequency.setValueAtTime(f0, t);
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(10, o.freqEnd), t + (o.sweepTime ?? (o.dur || 0.2)));
    const g = ctx.createGain();
    const peak = Math.max(0.0002, o.gain ?? 0.3);
    const atk = o.attack ?? 0.003;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (o.dur || 0.2));
    osc.connect(g);
    this._connectOut(g, o.pan || 0, o.bus);
    osc.start(t);
    osc.stop(t + (o.dur || 0.2) + 0.05);
  }

  _click(t, o = {}) {
    const f = o.freq || 1400;
    this._noiseBurst(t, o.dur || 0.03, { type: 'bandpass', freq: f, Q: 2.2, gain: o.gain ?? 0.22, pan: o.pan });
    this._tone(t, { type: 'square', freq: f * 0.42, freqEnd: f * 0.28, dur: 0.035, gain: (o.gain ?? 0.22) * 0.55, pan: o.pan });
  }

  // ---------------------------------------------------------------- weapons
  shot(kind = 'rifle', pos = null, isPlayer = false) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.002;
    const sp = isPlayer ? { gain: 1, pan: 0 } : this._spatial(pos);
    if (sp.gain < 0.01) return;
    const rv = 0.9 + Math.random() * 0.2;
    const cfg = {
      rifle: { crack: 2500, body: 760, dur: 0.34, low: [155, 42], gain: 0.95, tail: 0.34 },
      smg: { crack: 3300, body: 1050, dur: 0.16, low: [180, 62], gain: 0.72, tail: 0.2 },
      stg: { crack: 2900, body: 900, dur: 0.2, low: [160, 55], gain: 0.8, tail: 0.24 },
      pistol: { crack: 2800, body: 1100, dur: 0.14, low: [200, 75], gain: 0.66, tail: 0.18 },
      mg: { crack: 3100, body: 820, dur: 0.16, low: [150, 50], gain: 0.82, tail: 0.2 },
      cannon: { crack: 1900, body: 420, dur: 0.65, low: [90, 26], gain: 1.25, tail: 0.9 },
      rocket: { crack: 2200, body: 600, dur: 0.5, low: [110, 36], gain: 1.0, tail: 0.7 },
      far: { crack: 1700, body: 520, dur: 0.28, low: [120, 40], gain: 0.35, tail: 0.5 },
    }[kind] || {};
    const g = sp.gain * (cfg.gain || 0.8);
    if (!isPlayer && sp.dist > 90) {
      // distant gunfire: only low body + tail
      this._noiseBurst(t, cfg.tail || 0.4, { type: 'lowpass', freq: 480, freqEnd: 140, gain: g * 0.6, pan: sp.pan });
      this._tone(t, { type: 'sine', freq: cfg.low[0] * 0.7, freqEnd: cfg.low[1], dur: 0.25, gain: g * 0.5, pan: sp.pan });
      return;
    }
    // supersonic crack
    this._noiseBurst(t, 0.055, { type: 'highpass', freq: cfg.crack * rv, gain: g * 0.9, pan: sp.pan });
    // body blast
    this._noiseBurst(t, cfg.dur, { type: 'lowpass', freq: cfg.body * rv, freqEnd: 180, Q: 0.9, gain: g * 0.95, pan: sp.pan });
    // low thump
    this._tone(t, { type: 'sine', freq: cfg.low[0] * rv, freqEnd: cfg.low[1], dur: cfg.dur * 0.75, gain: g * 1.05, pan: sp.pan });
    // mechanical action
    this._click(t + 0.012, { freq: 2100 + Math.random() * 500, gain: g * 0.12, pan: sp.pan });
    // tail / echo
    this._noiseBurst(t + 0.035, cfg.tail * 2.2, { type: 'lowpass', freq: 700, freqEnd: 160, gain: g * 0.28, pan: sp.pan });
    if (isPlayer) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(48, t);
      osc.frequency.exponentialRampToValueAtTime(30, t + 0.25);
      const og = ctx.createGain();
      og.gain.setValueAtTime(g * 0.6, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      osc.connect(og);
      og.connect(this.sfx);
      osc.start(t);
      osc.stop(t + 0.35);
    }
  }

  bolt() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._click(t, { freq: 1500, gain: 0.26 });
    this._noiseBurst(t + 0.02, 0.12, { type: 'bandpass', freq: 900, freqEnd: 1800, Q: 1.5, gain: 0.1 });
    this._click(t + 0.16, { freq: 1150, gain: 0.3 });
    this._click(t + 0.26, { freq: 1900, gain: 0.2 });
  }

  magOut() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._click(t, { freq: 780, gain: 0.24 });
    this._noiseBurst(t, 0.08, { type: 'bandpass', freq: 650, Q: 1.4, gain: 0.09 });
  }

  magIn() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._click(t, { freq: 1100, gain: 0.3 });
    this._tone(t, { type: 'sine', freq: 160, freqEnd: 80, dur: 0.06, gain: 0.18 });
    this._click(t + 0.07, { freq: 1700, gain: 0.18 });
  }

  dry() {
    if (!this.ctx) return;
    this._click(this.ctx.currentTime, { freq: 2000, gain: 0.18 });
  }

  pin() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._click(t, { freq: 2600, gain: 0.25 });
    this._tone(t + 0.04, { type: 'triangle', freq: 2800, dur: 0.18, gain: 0.06 });
  }

  throwWhoosh(pos = null) {
    if (!this.ctx) return;
    const sp = this._spatial(pos);
    this._noiseBurst(this.ctx.currentTime, 0.32, { type: 'bandpass', freq: 420, freqEnd: 1300, Q: 1.1, gain: 0.16 * sp.gain, pan: sp.pan });
  }

  // ---------------------------------------------------------------- impacts
  impact(surface = 'dirt', pos = null) {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this._lastImpact < 28) return;
    this._lastImpact = now;
    const sp = this._spatial(pos);
    if (sp.gain < 0.02) return;
    const t = this.ctx.currentTime;
    const v = 0.8 + Math.random() * 0.4;
    if (surface === 'metal') {
      this._tone(t, { type: 'triangle', freq: 1400 * v, freqEnd: 520, dur: 0.11, gain: 0.16 * sp.gain, pan: sp.pan });
      this._noiseBurst(t, 0.05, { type: 'highpass', freq: 2400, gain: 0.2 * sp.gain, pan: sp.pan });
    } else if (surface === 'wood') {
      this._noiseBurst(t, 0.07, { type: 'bandpass', freq: 650 * v, Q: 1.2, gain: 0.24 * sp.gain, pan: sp.pan });
      this._tone(t, { type: 'sine', freq: 220, freqEnd: 110, dur: 0.06, gain: 0.14 * sp.gain, pan: sp.pan });
    } else if (surface === 'flesh') {
      this._noiseBurst(t, 0.08, { type: 'lowpass', freq: 420, freqEnd: 120, gain: 0.34 * sp.gain, pan: sp.pan });
      this._tone(t, { type: 'sine', freq: 130, freqEnd: 55, dur: 0.09, gain: 0.2 * sp.gain, pan: sp.pan });
    } else if (surface === 'water') {
      this._noiseBurst(t, 0.16, { type: 'bandpass', freq: 1800, freqEnd: 700, Q: 1.2, gain: 0.18 * sp.gain, pan: sp.pan });
    } else if (surface === 'snow') {
      this._noiseBurst(t, 0.09, { type: 'lowpass', freq: 700, freqEnd: 200, gain: 0.14 * sp.gain, pan: sp.pan });
    } else {
      // dirt / concrete
      this._noiseBurst(t, 0.07, { type: 'lowpass', freq: 900 * v, freqEnd: 250, gain: 0.24 * sp.gain, pan: sp.pan });
      this._tone(t, { type: 'sine', freq: 120, freqEnd: 60, dur: 0.05, gain: 0.1 * sp.gain, pan: sp.pan });
    }
  }

  ricochet(pos = null) {
    if (!this.ctx) return;
    const sp = this._spatial(pos);
    if (sp.gain < 0.03) return;
    const t = this.ctx.currentTime;
    const f = 1700 + Math.random() * 1400;
    this._tone(t, { type: 'sine', freq: f, freqEnd: f * 0.35, dur: 0.28, gain: 0.14 * sp.gain, pan: sp.pan, sweepTime: 0.2 });
    this._tone(t, { type: 'triangle', freq: f * 1.5, freqEnd: f * 0.5, dur: 0.2, gain: 0.05 * sp.gain, pan: sp.pan });
  }

  whiz(pos = null) {
    if (!this.ctx) return;
    const sp = this._spatial(pos);
    if (sp.gain < 0.04) return;
    const t = this.ctx.currentTime;
    this._noiseBurst(t, 0.12, { type: 'bandpass', freq: 1500, freqEnd: 4200, Q: 2.5, gain: 0.24 * sp.gain, pan: sp.pan });
    this._tone(t, { type: 'sine', freq: 2200, freqEnd: 900, dur: 0.1, gain: 0.05 * sp.gain, pan: sp.pan });
  }

  footstep(surface = 'dirt', sprint = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = (sprint ? 0.19 : 0.11) * (0.8 + Math.random() * 0.4);
    if (surface === 'water') {
      this._noiseBurst(t, 0.12, { type: 'bandpass', freq: 1300, freqEnd: 600, Q: 1, gain: g * 1.5, offset: Math.random() });
    } else if (surface === 'snow') {
      this._noiseBurst(t, 0.13, { type: 'lowpass', freq: 520, freqEnd: 160, gain: g * 1.2, offset: Math.random() });
    } else if (surface === 'wood') {
      this._noiseBurst(t, 0.06, { type: 'bandpass', freq: 420, Q: 1.6, gain: g * 1.3, offset: Math.random() });
      this._tone(t, { type: 'sine', freq: 110, freqEnd: 70, dur: 0.05, gain: g * 0.6 });
    } else {
      this._noiseBurst(t, 0.075, { type: 'lowpass', freq: 420, freqEnd: 160, gain: g, offset: Math.random() });
      this._tone(t, { type: 'sine', freq: 85, freqEnd: 50, dur: 0.05, gain: g * 0.45 });
    }
  }

  // ---------------------------------------------------------------- explosions
  explosion(pos = null, size = 1) {
    if (!this.ctx) return;
    const sp = this._spatial(pos);
    if (sp.gain < 0.008) return;
    const t = this.ctx.currentTime;
    const g = sp.gain * (0.85 + size * 0.25);
    // initial crack
    this._noiseBurst(t, 0.12, { type: 'highpass', freq: 1600, gain: 0.55 * g, pan: sp.pan });
    // body
    this._noiseBurst(t, 0.9 + size * 0.5, { type: 'lowpass', freq: 1400, freqEnd: 90, Q: 0.8, gain: 0.95 * g, pan: sp.pan, attack: 0.004 });
    // sub thump
    this._tone(t, { type: 'sine', freq: 92 * (1 + Math.random() * 0.2), freqEnd: 26, dur: 0.75 + size * 0.3, gain: 1.15 * g, pan: sp.pan });
    this._tone(t, { type: 'triangle', freq: 170, freqEnd: 45, dur: 0.36, gain: 0.5 * g, pan: sp.pan });
    // rolling tail
    this._noiseBurst(t + 0.12, 2.0 + size * 0.8, { type: 'lowpass', freq: 360, freqEnd: 70, gain: 0.36 * g, pan: sp.pan });
    // debris crackle
    for (let i = 0; i < 4; i++) {
      const dt = 0.12 + Math.random() * 0.7;
      this._noiseBurst(t + dt, 0.05, { type: 'bandpass', freq: 900 + Math.random() * 1800, Q: 2, gain: (0.1 + Math.random() * 0.1) * g, pan: sp.pan });
    }
  }

  tankShot(pos = null) {
    this.shot('cannon', pos, false);
  }

  thunder(delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    this._noiseBurst(t, 2.8, { type: 'lowpass', freq: 520, freqEnd: 70, Q: 0.7, gain: 0.34, attack: 0.06 });
    this._tone(t, { type: 'sine', freq: 46, freqEnd: 22, dur: 2.2, gain: 0.3, attack: 0.08 });
    this._noiseBurst(t + 0.5, 2.6, { type: 'lowpass', freq: 240, freqEnd: 55, gain: 0.22, attack: 0.2 });
  }

  distantArtillery() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pan = Math.random() * 1.6 - 0.8;
    this._tone(t, { type: 'sine', freq: 56, freqEnd: 28, dur: 0.6, gain: 0.16, pan });
    this._noiseBurst(t, 1.2, { type: 'lowpass', freq: 340, freqEnd: 70, gain: 0.17, pan, attack: 0.02 });
  }

  // ---------------------------------------------------------------- UI / feedback
  hitmark(head = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._click(t, { freq: head ? 2500 : 1700, gain: head ? 0.24 : 0.16, dur: 0.025 });
    if (head) this._tone(t + 0.02, { type: 'triangle', freq: 1900, freqEnd: 2500, dur: 0.09, gain: 0.07 });
  }

  killConfirm() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._tone(t, { type: 'sine', freq: 320, freqEnd: 180, dur: 0.14, gain: 0.12 });
    this._click(t + 0.03, { freq: 2000, gain: 0.12 });
  }

  hurt() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._noiseBurst(t, 0.18, { type: 'lowpass', freq: 500, freqEnd: 120, gain: 0.4 });
    this._tone(t, { type: 'sine', freq: 95, freqEnd: 48, dur: 0.2, gain: 0.3 });
  }

  uiClick() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._click(t, { freq: 1250, gain: 0.09, dur: 0.02 });
  }

  uiHover() {
    if (!this.ctx) return;
    this._tone(this.ctx.currentTime, { type: 'sine', freq: 700, dur: 0.035, gain: 0.025 });
  }

  radio() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._noiseBurst(t, 0.16, { type: 'bandpass', freq: 1700, Q: 2, gain: 0.07 });
    this._tone(t + 0.03, { type: 'square', freq: 880, dur: 0.05, gain: 0.03 });
    this._tone(t + 0.1, { type: 'square', freq: 660, dur: 0.06, gain: 0.03 });
  }

  heartbeat() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._tone(t, { type: 'sine', freq: 62, freqEnd: 40, dur: 0.12, gain: 0.22 });
    this._tone(t + 0.18, { type: 'sine', freq: 55, freqEnd: 36, dur: 0.14, gain: 0.16 });
  }

  // ---------------------------------------------------------------- ambience
  _setupAmbience() {
    const ctx = this.ctx;
    const mkNoise = (filterType, freq, Q, gain) => {
      const src = ctx.createBufferSource();
      src.buffer = this._noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.value = freq;
      f.Q.value = Q;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(f);
      f.connect(g);
      g.connect(this.ambBus);
      src.start(0, Math.random());
      return { src, f, g };
    };
    // wind — slow moving band of air
    const wind = mkNoise('lowpass', 420, 0.6, 0.0);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.05;
    lfo.connect(lfoG);
    lfoG.connect(wind.g.gain);
    lfo.start();
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.07;
    const lfo2G = ctx.createGain();
    lfo2G.gain.value = 140;
    lfo2.connect(lfo2G);
    lfo2G.connect(wind.f.frequency);
    lfo2.start();
    this._amb.wind = wind;
    // rain — bright hiss
    this._amb.rain = mkNoise('highpass', 1600, 0.5, 0.0);
    // snow / frost wind — airy band
    this._amb.snow = mkNoise('bandpass', 760, 0.6, 0.0);
    // low rumble of the front
    this._amb.rumble = mkNoise('lowpass', 90, 0.8, 0.0);
    this._ambTimers = [];
    // occasional distant artillery
    this._artTimer = setInterval(() => {
      if (!this.ctx || this._musicPaused) return;
      if (this._weather !== 'menu' && Math.random() < 0.55) this.distantArtillery();
    }, 4200);
  }

  setAmbience(weather = 'clear', biome = 'fields') {
    this._weather = weather;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const targets = {
      wind: 0.1,
      rain: 0,
      snow: 0,
      rumble: 0.1,
    };
    if (weather === 'rain') {
      targets.rain = 0.2;
      targets.wind = 0.08;
    } else if (weather === 'storm') {
      targets.rain = 0.28;
      targets.wind = 0.17;
      targets.rumble = 0.14;
    } else if (weather === 'snow') {
      targets.snow = 0.14;
      targets.wind = 0.1;
    } else if (weather === 'blizzard') {
      targets.snow = 0.26;
      targets.wind = 0.24;
    } else if (weather === 'fog' || weather === 'cloudy') {
      targets.wind = 0.07;
    } else if (weather === 'smoke') {
      targets.wind = 0.12;
      targets.rumble = 0.15;
    }
    if (biome === 'urban') targets.rumble = Math.max(targets.rumble, 0.14);
    for (const k of Object.keys(targets)) {
      const node = this._amb[k];
      if (node) node.g.gain.setTargetAtTime(targets[k], t, 1.4);
    }
  }

  setMenuAmbience() {
    this._weather = 'menu';
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._amb.wind.g.gain.setTargetAtTime(0.07, t, 1.2);
    this._amb.rain.g.gain.setTargetAtTime(0, t, 1.2);
    this._amb.snow.g.gain.setTargetAtTime(0, t, 1.2);
    this._amb.rumble.g.gain.setTargetAtTime(0.12, t, 1.2);
  }

  // ---------------------------------------------------------------- loops (engines)
  createEngine(kind = 'tank', pos = new THREE.Vector3()) {
    if (!this.ctx) return { setPos() {}, setGain() {}, stop() {} };
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0;
    const pan = ctx.createStereoPanner();
    out.connect(pan);
    pan.connect(this.sfx);
    const nodes = [];
    const mkOsc = (type, f, g) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const gg = ctx.createGain();
      gg.gain.value = g;
      o.connect(gg);
      gg.connect(out);
      o.start();
      nodes.push(o, gg);
      return o;
    };
    let baseGain = 0.3;
    if (kind === 'tank') {
      mkOsc('sawtooth', 54, 0.2);
      mkOsc('square', 27, 0.16);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 220;
      out.disconnect();
      const mix = ctx.createGain();
      // reconnect oscillators through filter
      // (simpler: replace direct connections by routing via filter)
      out.gain.value = 0;
      f.connect(out);
      out.connect(pan);
      const src = ctx.createBufferSource();
      src.buffer = this._noise;
      src.loop = true;
      const nf = ctx.createBiquadFilter();
      nf.type = 'lowpass';
      nf.frequency.value = 170;
      const ng = ctx.createGain();
      ng.gain.value = 0.35;
      src.connect(nf);
      nf.connect(ng);
      ng.connect(out);
      src.start();
      // LFO chug
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 6.5;
      const lg = ctx.createGain();
      lg.gain.value = 0.12;
      lfo.connect(lg);
      lg.connect(out.gain);
      lfo.start();
      baseGain = 0.55;
      nodes.push(pan);
      const handle = {
        setPos: (p) => {
          const sp = this._spatial(p);
          out.gain.setTargetAtTime(Math.min(0.8, sp.gain * baseGain), ctx.currentTime, 0.15);
          pan.pan.setTargetAtTime(sp.pan, ctx.currentTime, 0.15);
        },
        stop: () => {
          try {
            src.stop();
            lfo.stop();
            nodes.forEach((n) => n.stop && n.stop());
            out.disconnect();
            pan.disconnect();
          } catch {}
        },
      };
      this._loops.add(handle);
      return handle;
    }
    // plane
    mkOsc('sawtooth', 128, 0.15);
    mkOsc('sawtooth', 131.5, 0.12);
    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.value = 620;
    f2.Q.value = 0.9;
    out.disconnect();
    out.connect(f2);
    f2.connect(pan);
    pan.connect(this.sfx);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 24;
    const lg = ctx.createGain();
    lg.gain.value = 0.1;
    lfo.connect(lg);
    lg.connect(out.gain);
    lfo.start();
    baseGain = 0.5;
    const handle = {
      setPos: (p) => {
        const sp = this._spatial(p);
        out.gain.setTargetAtTime(Math.min(0.7, sp.gain * baseGain), ctx.currentTime, 0.12);
        pan.pan.setTargetAtTime(sp.pan, ctx.currentTime, 0.12);
        const doppler = 1 + Math.max(-0.12, Math.min(0.12, -sp.pan * 0.08));
        lfo.frequency.setTargetAtTime(24 * doppler, ctx.currentTime, 0.2);
      },
      stop: () => {
        try {
          lfo.stop();
          nodes.forEach((n) => n.stop && n.stop());
          out.disconnect();
          pan.disconnect();
        } catch {}
      },
    };
    this._loops.add(handle);
    return handle;
  }

  stopAllLoops() {
    for (const h of this._loops) {
      try {
        h.stop();
      } catch {}
    }
    this._loops.clear();
  }

  // ---------------------------------------------------------------- adaptive music
  _setupMusic() {
    const ctx = this.ctx;
    const padGain = ctx.createGain();
    padGain.gain.value = 0.0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 280;
    filter.Q.value = 0.6;
    padGain.connect(filter);
    filter.connect(this.music);
    const oscs = [];
    const chord = MUSIC_CHORDS[0];
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator();
      o.type = i === 2 ? 'triangle' : 'sawtooth';
      o.frequency.value = chord[i];
      o.detune.value = (i - 1) * 7;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.2 : 0.12;
      o.connect(g);
      g.connect(padGain);
      o.start();
      oscs.push(o);
    }
    // slow breathing of the pad
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.018;
    lfo.connect(lfoG);
    lfoG.connect(padGain.gain);
    lfo.start();
    padGain.gain.setTargetAtTime(0.05, ctx.currentTime, 2.0);
    this._musicNodes = { padGain, filter, oscs, chordIdx: 0 };
    this._musicT = 0;
    this._beat = 0;
  }

  update(dt, combatIntensity = 0) {
    if (!this.ctx || !this.ready) return;
    this._intensity = combatIntensity;
    this._intensitySmoothed += (combatIntensity - this._intensitySmoothed) * Math.min(1, dt * 0.7);
    if (!this._musicNodes) return;
    const beatLen = 0.86; // ~70 BPM
    this._musicT += dt;
    while (this._musicT >= beatLen) {
      this._musicT -= beatLen;
      this._onBeat(++this._beat, beatLen);
    }
  }

  _onBeat(beat, beatLen) {
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.02;
    const m = this._musicNodes;
    const combat = this._intensitySmoothed;
    // chord change every 8 beats
    if (beat % 8 === 0) {
      m.chordIdx = (m.chordIdx + 1) % MUSIC_CHORDS.length;
      const chord = MUSIC_CHORDS[m.chordIdx];
      for (let i = 0; i < 3; i++) {
        m.oscs[i].frequency.setTargetAtTime(chord[i], t, 1.8);
      }
    }
    // low pulse drum — quiet tension, louder with combat
    if (combat > 0.12) {
      if (beat % 4 === 0 || (combat > 0.55 && beat % 4 === 2)) {
        this._tone(t, { type: 'sine', freq: 72, freqEnd: 34, dur: 0.35, gain: 0.28 + combat * 0.25, bus: this.music, attack: 0.005 });
        this._noiseBurst(t, 0.12, { type: 'lowpass', freq: 180, gain: 0.12 + combat * 0.12, bus: this.music });
      }
      if (combat > 0.6 && beat % 4 === 2) {
        this._noiseBurst(t, 0.1, { type: 'bandpass', freq: 1500, Q: 0.8, gain: 0.08, bus: this.music });
      }
      if (combat > 0.8 && beat % 2 === 1) {
        this._tone(t, { type: 'sine', freq: 110, freqEnd: 55, dur: 0.16, gain: 0.1, bus: this.music });
      }
    }
    // sparse horn-like motif every 16 beats at low intensity
    if (beat % 16 === 0 && combat < 0.7) {
      const chord = MUSIC_CHORDS[m.chordIdx];
      const f = chord[2] * 2;
      this._tone(t, { type: 'triangle', freq: f, dur: 3.2, gain: 0.045, bus: this.music, attack: 0.7 });
      this._tone(t + 1.4, { type: 'triangle', freq: f * 1.5, dur: 2.4, gain: 0.03, bus: this.music, attack: 0.6 });
    }
  }

  setMusicGainLevel(v) {
    if (this.ctx || this.music) this.music.gain.setTargetAtTime(v * this.vol.music * 0.7, this.ctx.currentTime, 0.4);
  }
}
