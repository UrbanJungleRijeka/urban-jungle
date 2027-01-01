// The sound of the helicopter: blades that beat about 19 times a second, the whine of the turbine and the wash of the air. Made here, played through the 'engine and tyres' slider.
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
/** one second of blade beats (19 of them), as a loop without a seam */
function beats(sr) {
  const n = sr, d = new Float32Array(n), N = 19; let s = 7, lp = 0, b2 = 0; const R = () => (s = Math.imul(s, 1103515245) + 12345 | 0) / 2147483648;
  for (let i = 0; i < n * 2; i++) { const k = i % n, p = k / n * N % 1, w = Math.floor(k / n * N) % 3, hit = Math.exp(-p * 7) * Math.min(1, p * 40), slap = Math.exp(-Math.abs(p - 0.10) * 34), x = R(); lp += (x - lp) * (0.05 + 0.16 * hit); b2 += (x - b2) * 0.35; const v = Math.sin(2 * Math.PI * k / n * 57) * hit * 0.55 + lp * (0.5 + 1.5 * hit) + (b2 - lp) * slap * 0.42; if (i >= n) d[k] = v * (w ? 0.92 : 1); }
  let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < n; i++) d[i] *= 0.9 / m; return d;
}
export class Rotor {
  constructor(sound) {
    this.S = sound; const ac = this.ac = sound.ac, G = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }; this.out = G(0, sound.veh); this.out.connect(sound.pan); this.lp = ac.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 6000; this.lp.connect(this.out);
    const b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); b.copyToChannel(beats(ac.sampleRate), 0); this.beat = ac.createBufferSource(); this.beat.buffer = b; this.beat.loop = true; this.bg = G(0.9, this.lp); this.beat.connect(this.bg); this.beat.start();
    this.wg = G(0.03, this.lp); this.osc = [1, 1.503, 2.01].map((k, i) => { const o = ac.createOscillator(), g = G([1, 0.45, 0.3][i], this.wg); o.type = i ? 'sine' : 'triangle'; o.frequency.value = 780 * k; o.k = k; o.connect(g); o.start(); return o; });
  }
  /** v: the flight; near: 0..1 by the distance of the camera; inside: in the cabin */
  set(v, near, inside) { const t = this.ac.currentTime, to = (p, x, s = 0.12) => p.setTargetAtTime(x, t, s), l = clamp(v.load ?? 0.6); to(this.out.gain, (inside ? 0.42 : 0.62) * near * (0.62 + 0.45 * l)); to(this.lp.frequency, inside ? 1300 : 3200 + 4200 * near, 0.2); to(this.beat.playbackRate, 0.96 + 0.09 * l, 0.3); to(this.bg.gain, 0.7 + 0.45 * l); to(this.wg.gain, (inside ? 0.05 : 0.026) * (0.7 + 0.5 * l)); for (const o of this.osc) to(o.frequency, (735 + 90 * l) * o.k, 0.4); }
  stop() { this.out.gain.setTargetAtTime(0, this.ac.currentTime, 0.12); setTimeout(() => { for (const o of [this.beat, ...this.osc]) { try { o.stop(); } catch { /* stopped */ } o.disconnect(); } this.out.disconnect(); }, 900); }
}
