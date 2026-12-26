/**
 * Процедурный эмбиент «Древний Вавилон» на чистом Web Audio API.
 * Без внешних аудиофайлов: строит лад Хиджаз / хурритские мотивы с
 * каменной реверберацией зала, тёплым дроном (квинта), переборами лиры/уда
 * и редким дыханием тростниковой флейты (ней).
 */

const SCALE_LYRE = [
  146.83, // D3
  155.56, // Eb3
  185.00, // F#3
  196.00, // G3
  220.00, // A3
  233.08, // Bb3
  261.63, // C4
  293.66, // D4
  311.13, // Eb4
  369.99, // F#4
  392.00, // G4
  440.00, // A4
  466.16, // Bb4
  587.33, // D5
];

const SCALE_NEY = [
  293.66, // D4
  311.13, // Eb4
  369.99, // F#4
  392.00, // G4
  440.00, // A4
  466.16, // Bb4
  587.33, // D5
];

// Короткие традиционные модальные фразы (индексы в SCALE_LYRE)
const MOTIFS = [
  [0, 4, 7, 6, 4],
  [7, 5, 4, 2, 1, 0],
  [4, 7, 8, 7, 4],
  [9, 8, 7, 4],
  [0, 2, 4, 7],
  [11, 10, 9, 7, 4],
  [7, 9, 10, 9, 7],
  [2, 1, 0, 4],
];

function createHallImpulse(ctx, seconds = 4.0) {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const buffer = ctx.createBuffer(2, length, rate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    // Ранние отражения каменного шестиугольного зала
    const earlyMs = ch === 0 ? [28, 63, 114, 178, 255] : [34, 79, 132, 196, 281];
    for (let i = 0; i < earlyMs.length; i++) {
      const idx = Math.floor((earlyMs[i] / 1000) * rate);
      if (idx < length) {
        data[idx] += (0.36 - i * 0.05) * (i % 2 === 0 ? 1 : -1);
      }
    }

    // Тёплый экспоненциальный хвост с лёгким сглаживанием высоких частот
    let prev = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const decay = Math.pow(1 - t, 2.75);
      const white = Math.random() * 2 - 1;
      prev = prev * 0.62 + white * 0.38;
      data[i] += prev * decay * 0.24;
    }
  }
  return buffer;
}

function createNoiseBuffer(ctx, seconds = 2.0) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export class BabelAudio {
  constructor({ volume = 0.55 } = {}) {
    this.ctx = null;
    this.masterGain = null;
    this.dryGain = null;
    this.wetGain = null;
    this.convolver = null;
    this.noiseBuffer = null;
    this.droneNodes = [];
    this.lyreTimer = null;
    this.neyTimer = null;
    this._playing = false;
    this._volume = Math.max(0, Math.min(1, volume));
  }

  get isPlaying() {
    return this._playing;
  }

  get volume() {
    return this._volume;
  }

  _ensureContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio API не поддерживается в этом браузере');
    }

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    // Общий тёплый фильтр, чтобы звук оставался мягким и ненавязчивым
    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.value = 5200;
    masterFilter.Q.value = 0.55;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.54;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.46;

    const convolver = ctx.createConvolver();
    convolver.buffer = createHallImpulse(ctx, 4.0);

    dryGain.connect(masterFilter);
    convolver.connect(wetGain);
    wetGain.connect(masterFilter);
    masterFilter.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.dryGain = dryGain;
    this.wetGain = wetGain;
    this.convolver = convolver;
    this.noiseBuffer = createNoiseBuffer(ctx, 2.5);
  }

  _routeNode(node) {
    node.connect(this.dryGain);
    node.connect(this.convolver);
  }

  _targetGain() {
    // Комфортный фоновый потолок громкости
    return Math.max(0.0001, this._volume * 0.42);
  }

  _startDrone() {
    this._stopDrone();
    const ctx = this.ctx;
    const droneBus = ctx.createGain();
    droneBus.gain.value = 0.22;

    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 260;
    droneFilter.Q.value = 0.9;

    // Медленное «дыхание» фильтра зала
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.055;
    lfoGain.gain.value = 88;
    lfo.connect(lfoGain);
    lfoGain.connect(droneFilter.frequency);
    lfo.start();

    const voices = [
      { freq: 73.42, type: 'triangle', gain: 0.34, detune: -3 }, // D2
      { freq: 73.42, type: 'sine', gain: 0.26, detune: 3 },      // D2 warm pair
      { freq: 110.00, type: 'sine', gain: 0.22, detune: 1.5 },   // A2 (fifth)
      { freq: 146.83, type: 'sine', gain: 0.11, detune: -2 },    // D3
    ];

    const nodes = [droneBus, droneFilter, lfo, lfoGain];
    for (const v of voices) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = v.type;
      osc.frequency.value = v.freq;
      osc.detune.value = v.detune;
      g.gain.value = v.gain;
      osc.connect(g);
      g.connect(droneFilter);
      osc.start();
      nodes.push(osc, g);
    }

    droneFilter.connect(droneBus);
    this._routeNode(droneBus);
    this.droneNodes = nodes;
  }

  _stopDrone() {
    for (const node of this.droneNodes) {
      if (typeof node.stop === 'function') {
        try {
          node.stop();
        } catch {
          // already stopped
        }
      }
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.droneNodes = [];
  }

  _pluckLyre(freq, startTime, duration = 3.2, gainAmt = 0.22, panVal = 0) {
    const ctx = this.ctx;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, startTime);

    const h2Gain = ctx.createGain();
    h2Gain.gain.setValueAtTime(0.26, startTime);
    h2Gain.gain.exponentialRampToValueAtTime(0.01, startTime + 0.55);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2150, startTime);
    filter.frequency.exponentialRampToValueAtTime(360, startTime + 1.1);
    filter.Q.value = 1.2;

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(gainAmt, startTime + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc1.connect(filter);
    osc2.connect(h2Gain);
    h2Gain.connect(filter);
    filter.connect(env);

    if (panner) {
      panner.pan.setValueAtTime(panVal, startTime);
      env.connect(panner);
      this._routeNode(panner);
    } else {
      this._routeNode(env);
    }

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + duration + 0.05);
    osc2.stop(startTime + duration + 0.05);
  }

  _scheduleLyre() {
    if (!this._playing || !this.ctx) return;
    const now = this.ctx.currentTime;
    const motif = MOTIFS[Math.floor(Math.random() * MOTIFS.length)];
    let cursor = now + 0.1;

    for (let i = 0; i < motif.length; i++) {
      const freq = SCALE_LYRE[motif[i]];
      const pan = (Math.random() - 0.5) * 0.58;
      const vel = i === 0 ? 0.24 : 0.16 + Math.random() * 0.08;
      this._pluckLyre(freq, cursor, 2.9 + Math.random() * 1.1, vel, pan);
      cursor += 0.58 + Math.random() * 0.65;
    }

    const nextDelayMs = 3500 + Math.random() * 4000;
    this.lyreTimer = window.setTimeout(() => this._scheduleLyre(), nextDelayMs);
  }

  _playNeyNote(freq, startTime, duration = 6.2) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    const breath = ctx.createBufferSource();
    const breathFilter = ctx.createBiquadFilter();
    const breathGain = ctx.createGain();
    const env = ctx.createGain();
    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    vib.type = 'sine';
    vib.frequency.value = 4.6;
    vibGain.gain.setValueAtTime(0.01, startTime);
    vibGain.gain.linearRampToValueAtTime(freq * 0.008, startTime + 1.8);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    breath.buffer = this.noiseBuffer;
    breath.loop = true;
    breathFilter.type = 'bandpass';
    breathFilter.frequency.setValueAtTime(freq * 1.5, startTime);
    breathFilter.Q.value = 16;
    breathGain.gain.setValueAtTime(0.06, startTime);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.11, startTime + 1.5);
    env.gain.setValueAtTime(0.095, startTime + Math.max(1.6, duration - 2.5));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(env);
    breath.connect(breathFilter);
    breathFilter.connect(breathGain);
    breathGain.connect(env);

    if (panner) {
      panner.pan.setValueAtTime((Math.random() - 0.5) * 0.45, startTime);
      env.connect(panner);
      this._routeNode(panner);
    } else {
      this._routeNode(env);
    }

    osc.start(startTime);
    vib.start(startTime);
    breath.start(startTime);
    const stopAt = startTime + duration + 0.1;
    osc.stop(stopAt);
    vib.stop(stopAt);
    breath.stop(stopAt);
  }

  _scheduleNey() {
    if (!this._playing || !this.ctx) return;
    const freq = SCALE_NEY[Math.floor(Math.random() * SCALE_NEY.length)];
    this._playNeyNote(freq, this.ctx.currentTime + 0.1, 5.8 + Math.random() * 2.2);

    const nextDelayMs = 13000 + Math.random() * 9000;
    this.neyTimer = window.setTimeout(() => this._scheduleNey(), nextDelayMs);
  }

  async start() {
    this._ensureContext();
    if (this.ctx.state === 'suspended') {
      await Promise.race([
        this.ctx.resume().catch(() => {}),
        new Promise((resolve) => window.setTimeout(resolve, 250)),
      ]);
    }
    if (this.ctx.state !== 'running') return false;
    if (this._playing) return true;
    this._playing = true;

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.exponentialRampToValueAtTime(this._targetGain(), now + 1.6);

    this._startDrone();
    this.lyreTimer = window.setTimeout(() => this._scheduleLyre(), 900);
    this.neyTimer = window.setTimeout(() => this._scheduleNey(), 4800);
    return true;
  }

  async tryAutoStart() {
    this._ensureContext();
    if (this.ctx.state === 'suspended') {
      await Promise.race([
        this.ctx.resume().catch(() => {}),
        new Promise((resolve) => window.setTimeout(resolve, 120)),
      ]);
    }
    if (this.ctx.state !== 'running') return false;
    return this.start();
  }

  stop() {
    if (!this._playing || !this.ctx) return false;
    this._playing = false;

    window.clearTimeout(this.lyreTimer);
    window.clearTimeout(this.neyTimer);
    this.lyreTimer = null;
    this.neyTimer = null;

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);

    window.setTimeout(() => {
      if (!this._playing) this._stopDrone();
    }, 560);
    return false;
  }

  async toggle() {
    if (this._playing) {
      return this.stop();
    }
    return this.start();
  }

  setVolume(val) {
    const v = Number(val);
    if (!Number.isFinite(v)) return;
    this._volume = Math.max(0, Math.min(1, v));
    if (this._playing && this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.linearRampToValueAtTime(this._targetGain(), now + 0.12);
    }
  }

  playHallGlide(direction = 'north') {
    if (!this._playing || !this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const ascending = direction === 'up' || direction === 'north';
    filter.frequency.setValueAtTime(ascending ? 240 : 520, now);
    filter.frequency.exponentialRampToValueAtTime(ascending ? 680 : 210, now + 0.85);
    filter.Q.value = 3.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);

    src.connect(filter);
    filter.connect(gain);
    this._routeNode(gain);

    src.start(now);
    src.stop(now + 0.9);
  }

  playPageWhisper() {
    if (!this._playing || !this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.dryGain);

    src.start(now);
    src.stop(now + 0.1);
  }
}

export function createBabelAudio(options) {
  return new BabelAudio(options);
}
