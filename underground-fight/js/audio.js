// Efek suara sintetis (WebAudio) — tanpa file audio.
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; this.noise = null; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const len = this.ctx.sampleRate * 0.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  tone(freq, dur, type = 'square', vol = 0.15, slide = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur);
  }
  burst(dur, vol, freq = 1200, q = 1) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.ctx.destination); s.start(t); s.stop(t + dur);
  }
  hit(power = 1) { this.burst(0.12 + power * 0.04, 0.35 + power * 0.1, 700 - power * 120); this.tone(160 - power * 25, 0.15 + power * 0.05, 'sine', 0.4, -80); }
  block() { this.burst(0.06, 0.25, 3000, 4); this.tone(900, 0.05, 'triangle', 0.08); }
  whoosh() { this.burst(0.12, 0.12, 1800, 0.6); }
  special() { this.tone(220, 0.35, 'sawtooth', 0.1, 600); this.burst(0.3, 0.2, 900, 0.5); }
  thud() { this.tone(90, 0.25, 'sine', 0.4, -50); this.burst(0.15, 0.2, 300); }
  bell() { [0, 0.18, 0.36].forEach((d) => setTimeout(() => this.tone(1250, 0.5, 'triangle', 0.18), d * 1000)); }
  blip() { this.tone(660, 0.07, 'square', 0.08); }
  confirm() { this.tone(523, 0.08, 'square', 0.1); setTimeout(() => this.tone(784, 0.12, 'square', 0.1), 80); }
  fight() { this.tone(330, 0.15, 'sawtooth', 0.12); setTimeout(() => this.tone(494, 0.3, 'sawtooth', 0.12), 120); }
}
