// Small synth helpers of the arcade sounds and the race music. All of them write into a mono buffer of S samples per second.
export const TAU = Math.PI * 2, { sin, exp, pow, min, max, abs, floor } = Math, S = 32000, T = 0.0001;
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, semi = n => pow(2, n / 12), N = m => 440 * semi(m - 69);
let seed = 7; export const R = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }, W = () => R() * 2 - 1;

// ---- small synth helpers (those of synth.js are private to it)
export const buf = sec => new Float32Array(floor(S * sec));
export const modes = (d, list, at = 0, gain = 1) => { for (const [f, a, dec, t0 = 0] of list) { const s = floor((at + t0) * S), n = min(d.length - s, floor(dec * 7 * S)), w = TAU * f / S; for (let i = 0; i < n; i++) d[s + i] += sin(w * i + 0.3) * a * gain * exp(-i / (dec * S)) * min(1, i / 24); } return d; };
/** filtered noise: centre f sliding to f1, attack and decay in seconds; 	op keeps the filter stable */
export const burst = (d, at, gain, f, q, att, dec, f1 = f) => { const s = floor(at * S), n = min(d.length - s, floor((att + dec * 7) * S)); const top = 0.92 * (Math.sqrt(1 / (q * q) + 4) - 1 / q); let a = 0, b = 0; for (let i = 0; i < n; i++) { const t = i / S, fr = f1 + (f - f1) * exp(-t / dec), g = min(top, 2 * sin(Math.PI * min(0.24, fr / S))); a += g * b; b += g * (W() - a - b / q); d[s + i] += b * (t < att ? t / att : exp(-(t - att) / dec)) * gain / Math.sqrt(q); } return d; };
export const thump = (d, at, gain, f0, f1, dec) => { const s = floor(at * S), n = min(d.length - s, floor(dec * 7 * S)); let ph = 0; for (let i = 0; i < n; i++) { const t = i / S; ph += (f1 + (f0 - f1) * exp(-t / (dec * 0.35))) / S; d[s + i] += sin(TAU * ph) * gain * exp(-t / dec) * min(1, t / 0.0015); } return d; };
export const finish = (d, peak = 0.9) => { let m = 1e-9; for (const v of d) m = max(m, abs(v)); const a = 26, z = min(d.length >> 1, 384), n = d.length; for (let i = 0; i < n; i++) d[i] *= peak / m * min(1, (i + 1) / a, (n - 1 - i) / z); return d; };
/** folds the last x seconds over the start: no audible seam */
export const fold = (d, x, peak = 0.7) => { const f = floor(x * S), n = d.length - f, o = d.slice(0, n); let m = 1e-9; for (let i = 0; i < f; i++) o[i] = d[i] * Math.sqrt(i / f) + d[n + i] * Math.sqrt(1 - i / f); for (const v of o) m = max(m, abs(v)); for (let i = 0; i < n; i++) o[i] *= peak / m; return o; };
/** plucked steel string; tremolo = strokes per second of the pick */
export const pluck = (d, f, at, sec, gain, tremolo = 0) => { const L = S / f, len = floor(L), fr = L - len, line = new Float32Array(len + 2), n = min(d.length, floor((at + sec) * S)), gap = tremolo ? floor(S / tremolo) : 1e9; let p = 0, z = 0; for (let i = floor(at * S), k = 0; i < n; i++, k++) { if (k % gap === 0) { let q = 0; for (let j = 0; j < len; j++) { q += (W() - q) * 0.55; line[j] = line[j] * 0.35 + q * (k ? 0.7 : 1); } } const a = line[p], b = line[(p + 1) % len], v = a + (b - a) * fr; z += (v - z) * 0.72; line[p] = z * 0.9965; p = (p + 1) % len; d[i] += v * gain * min(1, (n - i) / (0.25 * S)); } return d; };
