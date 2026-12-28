/**
 * Zero-dependency Web Audio API Ambient Soundscape Engine for Study Focus Studio.
 * Modes: 'off' | 'brown' | 'rain' | 'lofi' | 'alpha'
 *
 * AudioContext is lazily created on explicit user gesture (`playMode` / `playSprintCompleteChime`)
 * and all previous audio nodes are stopped & disconnected before starting a new mode.
 */

class FocusAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.activeNodes = [];
    this.mode = 'off';
    this.volume = 0.28;
  }

  _ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _clampVolume(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0.28;
    return Math.min(1, Math.max(0, n));
  }

  _createNoiseBuffer(ctx, type = 'brown', durationSec = 4) {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'brown') {
      let lastOut = 0.0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 2.8;
      }
    } else {
      // Pink-ish noise for natural rain
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
        b6 = white * 0.115926;
      }
    }

    return buffer;
  }

  stop() {
    const nodes = this.activeNodes;
    const gain = this.masterGain;
    this.activeNodes = [];
    this.masterGain = null;
    this.mode = 'off';

    if (this.ctx && gain) {
      try {
        const now = this.ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
        gain.gain.linearRampToValueAtTime(0.0001, now + 0.08);
      } catch {
        /* ignore ramp error */
      }
    }

    const cleanup = () => {
      for (const node of nodes) {
        try {
          if (typeof node.stop === 'function') node.stop();
        } catch {
          /* already stopped */
        }
        try {
          if (typeof node.disconnect === 'function') node.disconnect();
        } catch {
          /* ignore */
        }
      }
      if (gain) {
        try {
          gain.disconnect();
        } catch {
          /* ignore */
        }
      }
    };

    if (typeof window !== 'undefined' && gain) {
      window.setTimeout(cleanup, 100);
    } else {
      cleanup();
    }
  }

  setVolume(volume) {
    this.volume = this._clampVolume(volume);
    if (this.ctx && this.masterGain) {
      try {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
        this.masterGain.gain.linearRampToValueAtTime(this.volume, now + 0.08);
      } catch {
        /* ignore */
      }
    }
  }

  playMode(mode, volume = this.volume) {
    this.volume = this._clampVolume(volume);
    if (!mode || mode === 'off') {
      this.stop();
      return;
    }

    // Tear down any existing soundscape immediately before creating the new one
    this.stop();

    const ctx = this._ensureContext();
    if (!ctx) return;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.gain.linearRampToValueAtTime(this.volume, ctx.currentTime + 0.25);
    masterGain.connect(ctx.destination);

    const nodes = [];

    if (mode === 'brown') {
      const src = ctx.createBufferSource();
      src.buffer = this._createNoiseBuffer(ctx, 'brown', 4);
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;

      src.connect(filter);
      filter.connect(masterGain);
      src.start();
      nodes.push(src, filter);
    } else if (mode === 'rain') {
      const src = ctx.createBufferSource();
      src.buffer = this._createNoiseBuffer(ctx, 'pink', 5);
      src.loop = true;

      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 380;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 3400;

      // Subtle slow sway for organic rain intensity
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 500;
      lfo.connect(lfoGain);
      lfoGain.connect(lowpass.frequency);

      src.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(masterGain);
      src.start();
      lfo.start();
      nodes.push(src, highpass, lowpass, lfo, lfoGain);
    } else if (mode === 'lofi') {
      // Warm analog-style harmonic pad chord (Cmaj7 low drone)
      const freqs = [130.81, 164.81, 196.0, 246.94];
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.connect(masterGain);
      nodes.push(filter);

      const chordGain = ctx.createGain();
      chordGain.gain.value = 0.18;
      chordGain.connect(filter);
      nodes.push(chordGain);

      freqs.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        osc.type = i % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.value = freq;
        osc.detune.value = (i - 1.5) * 4;
        osc.connect(chordGain);
        osc.start();
        nodes.push(osc);
      });

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.08;
      lfoGain.gain.value = 140;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      nodes.push(lfo, lfoGain);
    } else if (mode === 'alpha') {
      // Soft 10 Hz binaural alpha beat (200 Hz left, 210 Hz right)
      const carrierGain = ctx.createGain();
      carrierGain.gain.value = 0.22;
      carrierGain.connect(masterGain);
      nodes.push(carrierGain);

      const leftOsc = ctx.createOscillator();
      const rightOsc = ctx.createOscillator();
      leftOsc.type = 'sine';
      rightOsc.type = 'sine';
      leftOsc.frequency.value = 200;
      rightOsc.frequency.value = 210;

      if (typeof ctx.createStereoPanner === 'function') {
        const leftPan = ctx.createStereoPanner();
        const rightPan = ctx.createStereoPanner();
        leftPan.pan.value = -0.8;
        rightPan.pan.value = 0.8;
        leftOsc.connect(leftPan);
        rightOsc.connect(rightPan);
        leftPan.connect(carrierGain);
        rightPan.connect(carrierGain);
        nodes.push(leftPan, rightPan);
      } else {
        leftOsc.connect(carrierGain);
        rightOsc.connect(carrierGain);
      }

      leftOsc.start();
      rightOsc.start();
      nodes.push(leftOsc, rightOsc);
    } else {
      masterGain.disconnect();
      return;
    }

    this.masterGain = masterGain;
    this.activeNodes = nodes;
    this.mode = mode;
  }

  playSprintCompleteChime() {
    try {
      const ctx = this._ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);

        gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.65);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.7);
      });
    } catch {
      /* ignore audio playback error */
    }
  }
}

export const focusAudioEngine = new FocusAudioEngine();
