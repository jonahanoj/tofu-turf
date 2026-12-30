// Everything is synthesized: no samples. Includes an original kitchen-funk loop.
export class Audio {
  constructor(g) { this.g = g; this.vol = 0.7; this.music = 0.5; this.last = {}; }
  start() {
    if (this.c) { this.c.resume(); return; } const c = (this.c = new (window.AudioContext || window.webkitAudioContext)());
    this.out = c.createDynamicsCompressor(); this.master = c.createGain(); this.master.gain.value = this.vol; this.out.connect(this.master).connect(c.destination); this.mus = c.createGain(); this.mus.gain.value = this.music * 0.5; this.mus.connect(this.out);
    const b = (this.nb = c.createBuffer(1, c.sampleRate, c.sampleRate)), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.step = 0; this.next = c.currentTime + 0.1; setInterval(() => this.sched(), 60);
  }
  duck(on) { if (this.mus) this.mus.gain.linearRampToValueAtTime(on ? 0.0001 : this.music * 0.5, this.c.currentTime + 0.3); }
  setVol(v) { this.vol = v; if (this.master) this.master.gain.value = v; } setMusic(v) { this.music = v; if (this.mus) this.mus.gain.value = v * 0.5; }
  tone(f0, f1, len, g, type = 'sine', t = this.c.currentTime, out = this.out) { const o = this.c.createOscillator(), a = this.c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len); a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + 0.006); a.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(a).connect(out); o.start(t); o.stop(t + len + 0.02); }
  noise(f0, f1, len, g, q = 1, type = 'bandpass', t = this.c.currentTime, out = this.out) { const s = this.c.createBufferSource(), f = this.c.createBiquadFilter(), a = this.c.createGain(); s.buffer = this.nb; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(a).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + len + 0.02); }
  at(n, p) { if (!this.c || this.g.state === 'menu') return; const d = p ? p.distanceTo ? p.distanceTo(this.g.camera.position) : Math.hypot(p.x - this.g.camera.position.x, p.y - this.g.camera.position.y, p.z - this.g.camera.position.z) : 0, g = 1 / (1 + (d / 9) ** 2); if (g < 0.04) return; this.play(n, g); }
  play(n, g = 1) {
    const c = this.c; if (!c) return; const t = c.currentTime; if (t - (this.last[n] || 0) < 0.035) return; this.last[n] = t; const r = 0.9 + Math.random() * 0.2;
    ({
      shot: () => { this.tone(520 * r, 150, 0.09, 0.16 * g, 'triangle'); this.noise(1800 * r, 500, 0.08, 0.22 * g); }, jet: () => { this.tone(900, 90, 0.28, 0.25 * g, 'sawtooth'); this.noise(4000, 400, 0.35, 0.5 * g); }, slosh: () => { this.noise(500, 1700, 0.22, 0.5 * g, 1.5); this.tone(150, 330, 0.18, 0.25 * g); },
      splat: () => { this.noise(900 * r, 220, 0.11, 0.2 * g, 1.2); this.tone(230 * r, 80, 0.09, 0.12 * g); }, melt: () => { this.tone(420, 110, 0.2, 0.2 * g); this.noise(700, 250, 0.2, 0.2 * g, 2); }, jump: () => this.tone(200, 480, 0.14, 0.14 * g), land: () => this.tone(150, 60, 0.12, 0.2 * g),
      hit: () => { this.tone(300 * r, 170, 0.1, 0.25 * g, 'square'); }, mark: () => this.tone(1250, 1500, 0.05, 0.16 * g), kill: () => { [660, 880, 1320].forEach((f, i) => this.tone(f, f, 0.16, 0.16, 'triangle', t + i * 0.06)); }, pop: () => { this.tone(700, 60, 0.35, 0.4 * g); this.noise(1600, 160, 0.4, 0.6 * g); },
      pop2: () => { this.tone(260 * r, 620, 0.09, 0.3 * g); this.noise(1200, 500, 0.1, 0.25 * g); }, roll: () => { this.noise(260 * r, 170, 0.09, 0.5 * g, 1.2); this.tone(120 * r, 85, 0.07, 0.3 * g); }, thump: () => { this.tone(95, 32, 0.34, 1 * g); this.noise(300, 80, 0.2, 0.4 * g); }, reveal: () => { this.tone(150, 24, 1.3, 1); this.noise(5000, 90, 1.3, 1, 0.4, 'lowpass'); [262, 330, 392, 523].forEach((f) => this.tone(f, f, 1.1, 0.16, 'sawtooth')); }, lose: () => { [392, 370, 349, 262].forEach((f, i) => this.tone(f, f * 0.97, i === 3 ? 0.9 : 0.28, 0.2, 'triangle', t + i * 0.24)); }, rise: () => this.tone(110, 440, 2.3, 0.07, 'sawtooth'),
      throw: () => this.noise(500, 1500, 0.16, 0.25 * g), boom: () => { this.tone(170, 35, 0.5, 0.7 * g); this.noise(1500, 120, 0.55, 0.8 * g, 0.7); }, special: () => { this.tone(180, 1100, 0.7, 0.25 * g, 'sawtooth'); }, slam: () => { this.tone(130, 26, 0.9, 1 * g); this.noise(2200, 80, 1, 1 * g, 0.5); }, charge: () => this.tone(180, 720, 0.8, 0.09 * g, 'triangle'),
      empty: () => this.tone(180, 140, 0.1, 0.18, 'square'), ready: () => { [523, 784, 1046].forEach((f, i) => this.tone(f, f, 0.2, 0.14, 'triangle', t + i * 0.08)); }, tick: () => this.tone(880, 880, 0.09, 0.2, 'triangle'), go: () => this.tone(1320, 1320, 0.45, 0.25, 'triangle'), end: () => { [784, 659, 523, 392].forEach((f, i) => this.tone(f, f, 0.4, 0.22, 'triangle', t + i * 0.13)); }, win: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, f, 0.5, 0.2, 'triangle', t + i * 0.1)); }, click: () => this.tone(600, 900, 0.06, 0.15, 'triangle'),
    })[n]?.();
  }
  sched() {
    const c = this.c; if (c.state !== 'running') { this.next = c.currentTime + 0.1; return; } if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    const fast = this.g.state === 'play' && this.g.time < 30; const s16 = 60 / (fast ? 138 : 116) / 4;
    while (this.next < c.currentTime + 0.18) {
      const s = this.step % 16, bar = (this.step >> 4) % 8, t = this.next + (s % 2 ? s16 * 0.16 : 0), m = this.mus, root = [45, 45, 50, 48, 45, 45, 41, 43][bar], hz = (n) => 440 * 2 ** ((n - 69) / 12);
      if (s % 8 === 0 || s === 10) this.tone(130, 42, 0.2, 0.75, 'sine', t, m); if (s === 4 || s === 12) { this.noise(1900, 1100, 0.13, 0.5, 0.8, 'bandpass', t, m); this.tone(230, 150, 0.09, 0.25, 'triangle', t, m); } if (s % 2 === 0) this.noise(8500, 8000, 0.035, s % 4 === 2 ? 0.2 : 0.1, 1, 'highpass', t, m);
      const bass = [0, null, null, 12, null, null, 7, null, 0, null, 10, null, 12, null, 7, 5][s]; if (bass !== null) this.tone(hz(root + bass - 12) * 1.01, hz(root + bass - 12), 0.17, 0.45, 'sawtooth', t, m);
      if ([3, 6, 11, 14].includes(s)) for (const n of [12, 15, 19]) this.tone(hz(root + n + (bar === 6 && n === 15 ? 1 : 0)), hz(root + n), 0.1, 0.075, 'square', t, m);
      const mel = [[0, 7, , 10, , 12, , , 15, , 12, , 10, , , ,], [, , 12, , 10, , 7, , 5, , , 7, , , , ,]][bar % 2][s]; if (mel != null && bar > 1) { this.tone(hz(69 + mel), hz(69 + mel), 0.24, 0.13, 'triangle', t, m); this.tone(hz(81 + mel), hz(81 + mel), 0.08, 0.05, 'sine', t, m); }
      this.next += s16; this.step++;
    }
  }
}
