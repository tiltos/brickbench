// Tiny synthesised sound effects; no assets needed.
export class Sfx {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }

  _ctx() {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  _burst({ freq, dur, gain, q = 4 }) {
    const ctx = this._ctx();
    if (!ctx) return;
    const n = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start();
  }

  snap() {
    this._burst({ freq: 2100 + Math.random() * 500, dur: 0.05, gain: 0.9 });
    this._burst({ freq: 620, dur: 0.07, gain: 0.5, q: 2 });
  }

  pick() {
    this._burst({ freq: 3200, dur: 0.03, gain: 0.35 });
  }

  drop() {
    this._burst({ freq: 900, dur: 0.05, gain: 0.25, q: 1.5 });
  }
}
