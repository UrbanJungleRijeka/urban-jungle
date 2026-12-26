// Sounds of single places: cafe terraces, moored ships, the container yard, the roofed gallery and the tunnels. All of it synthesised, nothing recorded.
import { BANK } from './synth.js';
import { S, T, TAU, R, W, buf, modes, burst, thump, finish, fold } from './kit.js';

const { sin, cos, exp, min, max, floor, sqrt, PI } = Math;
const each = (sec, f) => { const d = buf(sec); for (let i = 0; i < d.length; i++) d[i] = f(i / S, i); return d; };
/** resonance as a two-pole filter; set() moves it, run() feeds one sample */
class Pole { constructor() { this.a = this.b = this.y = this.z = this.g = 0; } set(f, bw, sr) { const r = exp(-PI * bw / sr), w = TAU * f / sr; this.a = 2 * r * cos(w); this.b = r * r; this.g = (1 - r) * sqrt(1 - 2 * r * cos(2 * w) + r * r); } run(x) { const v = this.g * x + this.a * this.y - this.b * this.z; this.z = this.y; this.y = v; return v; } }

/** Many people talking at once. Every voice wanders between random vowels in random syllables, so no word is ever said; 14 of them blur into a murmur. */
const VOWEL = [[730, 1090, 2440], [530, 1840, 2480], [390, 1990, 2550], [570, 840, 2410], [300, 870, 2240], [640, 1190, 2390], [490, 1350, 1690]];
const murmur = () => {
  const sr = 16000, n = sr * 12, d = new Float32Array(n), F = [new Pole(), new Pole(), new Pole()];
  for (let v = 0; v < 14; v++) {
    const f0 = v & 1 ? 98 + 48 * R() : 172 + 58 * R(), size = v & 1 ? 1 : 1.14, loud = 0.35 + 0.65 * R() ** 2, cur = [500, 1400, 2400]; let to = VOWEL[0], ph = R(), z = 0, left = 0, len = 1, talk = R() * 2, rest = 0, bend = 1, tone = 1, hiss = 0, age = 0, on = 0;
    for (let i = 0; i < n; i++) {
      if (left <= 0) { if (rest > 0) { rest = 0; talk = 1.1 + 2.6 * R(); age = 0; } else if (talk <= 0) { rest = 0.4 + 2.2 * R(); } len = left = floor(sr * (rest || 0.12 + 0.15 * R())); talk -= rest ? 0 : len / sr; to = VOWEL[floor(R() * 7)]; bend = 0.9 + 0.24 * R(); hiss = R() < 0.35 ? 0.12 : 0; }
      const u = 1 - left-- / len; if (!(i & 15)) on = rest ? 0 : sin(PI * min(1, u * 1.04)) ** 0.7; if (!(i & 31)) for (let k = 0; k < 3; k++) { cur[k] += (to[k] * size - cur[k]) * 0.045; F[k].set(cur[k], 70 + 45 * k, sr); }
      age += 1 / sr; tone += (bend * (1.08 - 0.05 * min(3, age)) - tone) * 0.0009; ph += f0 * tone / sr; if (ph >= 1) ph -= 1;
      z += ((1 - 2 * ph) * on + W() * (0.05 * on + 1e-7) - z) * 0.3; d[i] += (F[0].run(z) + 0.9 * F[1].run(z) + 0.45 * F[2].run(z) + (u < 0.25 && !rest ? W() * hiss * 0.012 : 0)) * loud;
    }
  }
  // the house fronts give a short echo back
  for (let i = n - 1; i > 700; i--) d[i] += 0.32 * d[i - 371] + 0.22 * d[i - 661];
  const f = floor(0.9 * sr), m = n - f, o = d.slice(0, m); let p = 1e-9; for (let i = 0; i < f; i++) o[i] = d[i] * sqrt(i / f) + d[m + i] * sqrt(1 - i / f); for (const x of o) p = max(p, Math.abs(x)); for (let i = 0; i < m; i++) o[i] *= 0.7 / p; return o;
};
const drip = f => () => { let ph = 0; const d = each(0.3, t => { const f1 = f * (1 + 1.1 * min(1, t / 0.07)); ph += f1 / S; return sin(TAU * ph) * exp(-t / 0.028) * min(1, t / 0.002); }); return finish(burst(d, 0, 0.25, 3800, 1, T, 0.003)); };

Object.assign(BANK, {
  murmur: [16000, murmur],
  spoon: [S, () => { const d = buf(0.5); for (const [t, g] of [[0, 1], [0.085, 0.6], [0.19, 0.75]]) modes(d, [[3120, 0.5, 0.03], [4870, 0.35, 0.022], [7350, 0.18, 0.012], [1410, 0.14, 0.02]], t, g); return finish(d); }],
  chair: [S, () => { const d = buf(0.6); for (let k = 0; k < 24; k++) burst(d, 0.01 + k * 0.0155 + 0.004 * R(), 0.35 + 0.65 * sin(k / 23 * PI), 430 + 13 * k, 4, 0.001, 0.007); thump(d, 0.43, 0.5, 150, 90, 0.02); return finish(d); }],
  // ships at the quay: a rope that takes the strain, a rubber fender between hull and wall, the generator of the ferry
  rope: [S, () => { const d = buf(1.7); let t = 0.02; for (let k = 0; k < 34; k++) { const u = k / 33; burst(d, t, 0.25 + 0.75 * sin(u * PI), 215 + 95 * sin(u * 2.4), 6, 0.002, 0.012); t += 0.026 + 0.03 * u * u + 0.006 * R(); } return finish(d); }],
  fender: [S, () => { const d = buf(1.3); thump(d, 0, 1, 74, 46, 0.11); burst(d, 0.02, 0.4, 260, 0.9, 0.03, 0.07); let ph = 0; for (let i = floor(0.12 * S), n = floor(0.75 * S); i < n; i++) { const u = (i / S - 0.12) / 0.63; ph += (330 + 120 * sin(u * 3)) / S; d[i] += 0.12 * (2 * (ph % 1) - 1) * sin(PI * u) * (0.6 + 0.4 * sin(TAU * 41 * i / S)); } return finish(d); }],
  ferry: [S, () => { let a = 0, b = 0, c = 0; return fold(each(8, t => { const n = W(), beat = 0.7 + 0.3 * sin(TAU * 12.5 * t); a += (n - a) * 0.035; b += (a - b) * 0.05; c += (n - c) * 0.16; return b * 5.5 * beat + (c - a) * 0.12 + 0.16 * sin(TAU * 50 * t) + 0.1 * sin(TAU * 100 * t + 1) * beat + 0.05 * sin(TAU * 150 * t) + 0.035 * sin(TAU * 298 * t); }), 0.8); }],
  // the container terminal: fans of the cooled boxes, a box set down, a crane on the move with its bell
  yard: [S, () => { let a = 0, b = 0, c = 0; return fold(each(9, t => { const n = W(), s = 0.82 + 0.18 * sin(TAU * 0.29 * t); a += (n - a) * 0.13; b += (a - b) * 0.13; c += (b - c) * 0.02; let v = (b - c) * 2.1 * s; for (const [f, g] of [[98.3, 0.09], [99.6, 0.08], [101.1, 0.06], [196.9, 0.05], [199.4, 0.04], [297.2, 0.025], [402, 0.018]]) v += g * sin(TAU * f * t + f); return v; }), 1); }],
  box: [S, () => { const d = buf(2.8); burst(d, 0, 0.5, 900, 1.4, 0.05, 0.05, 500); thump(d, 0.12, 1.3, 82, 41, 0.17); burst(d, 0.12, 0.9, 420, 0.8, T, 0.05); modes(d, [[63, 0.6, 0.5], [101, 0.55, 0.42], [171, 0.42, 0.34], [290, 0.26, 0.24], [433, 0.16, 0.17], [702, 0.08, 0.1]], 0.12); for (const t of [0.78, 0.9, 1.31]) { burst(d, t, 0.45, 1500, 1.2, T, 0.012); modes(d, [[388, 0.2, 0.08], [913, 0.14, 0.05]], t); } return finish(d); }],
  crane: [S, () => { let ph = 0, z = 0; const d = each(8, t => { const v = min(1, t / 1.6, max(0, 7.6 - t) / 1.3), f = 96 + 250 * v; ph += f / S; const x = sin(TAU * ph) + 0.5 * sin(TAU * 2 * ph + 0.5) + 0.34 * sin(TAU * 6 * ph); z += (x + W() * 0.5 - z) * 0.2; return z * 0.22 * v; }); for (let t = 0.1; t < 7; t += 0.46) modes(d, [[1318, 0.4, 0.13], [2790, 0.2, 0.07], [659, 0.12, 0.1]], t); return finish(d); }],
  // under a roof: the air of a closed space, rain drumming on the slab, water running off its open edge, single drops
  hall: [S, () => { const P = [[58, 26, 1], [113, 34, 0.75], [196, 60, 0.4], [340, 120, 0.2]].map(([f, bw, g]) => { const q = new Pole(); q.set(f, bw, S); return [q, g / sqrt(bw)]; }); let a = 0; return fold(each(8, t => { const n = W(); let v = 0; for (const [q, g] of P) v += q.run(n) * g * 300; a += (n - a) * 0.03; return v * (0.85 + 0.15 * sin(TAU * 0.25 * t)) + a * 0.1; }), 0.8, 0.6); }],
  roofRain: [S, () => { let a = 0, b = 0; const d = each(7, () => { a += (W() - a) * 0.09; b += (a - b) * 0.09; return b * 0.9; }); for (let k = 0; k < 900; k++) thump(d, 6.95 * R(), 0.05 + 0.2 * R() ** 3, 190 + 240 * R(), 120 + 60 * R(), 0.006 + 0.008 * R()); return fold(d, 0.6); }],
  eaves: [S, () => { let a = 0, b = 0; const d = each(6.6, t => { const n = W(); a += (n - a) * 0.55; b += (n - b) * 0.12; return (a - b) * 0.11 * (0.85 + 0.15 * sin(TAU * 0.6 * t)); }); for (let k = 0; k < 420; k++) { const f = 700 + 2400 * R(); modes(d, [[f, 0.06 + 0.24 * R() ** 2, 0.004 + 0.012 * R()], [f * 1.7, 0.05 * R(), 0.004]], 6.5 * R()); } return fold(d, 0.6); }],
  drip0: [S, drip(760)], drip1: [S, drip(1040)], drip2: [S, drip(610)],
});
