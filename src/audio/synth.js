// One-shot and loop buffers, synthesised in plain JS on first use (or while the browser is idle) and then cached.
const TAU = Math.PI * 2, { sin, exp, pow, min, max, abs, floor } = Math;
let seed = 1; const R = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }, B = () => R() * 2 - 1;

const make = (sr, sec, f) => { const d = new Float32Array(floor(sr * sec)); for (let i = 0; i < d.length; i++) d[i] = f(i / sr, i, d); return d; };
/** Adds decaying partials [freq, amp, decay seconds, start] into d. */
const modes = (d, sr, list, at = 0, gain = 1) => {
  for (const [f, a, dec, t0 = 0] of list) {
    if (f > sr * 0.46) continue; const s = floor((at + t0) * sr), n = min(d.length - s, floor(dec * 7 * sr)), w = TAU * f / sr, k = 2 * Math.cos(w), q = exp(-1 / (dec * sr)), ph = R() * 0.6;
    let y1 = sin(ph - w), y2 = sin(ph - 2 * w), e = a * gain;
    for (let i = 0; i < n; i++) { const y = k * y1 - y2; y2 = y1; y1 = y; d[s + i] += y * e * min(1, i / (0.0006 * sr)); e *= q; }
  } return d;
};
/** Adds a filtered noise burst: band = centre frequency, q, env = attack / decay in seconds. */
const burst = (d, sr, at, gain, f, q, att, dec, f1 = f) => {
  const s = floor(at * sr), n = min(d.length - s, floor((att + dec * 7) * sr)); let a = 0, b = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, fr = f1 + (f - f1) * exp(-t / dec), g = 2 * sin(Math.PI * min(0.24, fr / sr)), e = t < att ? t / att : exp(-(t - att) / dec);
    a += g * b; const h = B() - a - b / q; b += g * h; d[s + i] += b * e * gain / Math.sqrt(q);
  } return d;
};
const thump = (d, sr, at, gain, f0, f1, dec) => { let ph = 0; const s = floor(at * sr), n = min(d.length - s, floor(dec * 7 * sr)); for (let i = 0; i < n; i++) { const t = i / sr; ph += (f1 + (f0 - f1) * exp(-t / (dec * 0.35))) / sr; d[s + i] += sin(TAU * ph) * gain * exp(-t / dec) * min(1, t / 0.0015); } return d; };
const finish = (d, sr, peak = 0.9) => { let m = 1e-9; for (const v of d) m = max(m, abs(v)); const a = floor(0.0008 * sr), z = min(d.length >> 1, floor(0.012 * sr)), n = d.length; for (let i = 0; i < n; i++) d[i] *= peak / m * min(1, (i + 1) / a, (n - 1 - i) / z); return d; };
/** Folds the tail over the head so that the loop point is inaudible. */
const loop = (d, sr, x = 0.5, peak = 0.7) => { const f = floor(x * sr), n = d.length - f, o = d.slice(0, n); let m = 1e-9; for (let i = 0; i < f; i++) { const t = i / f; o[i] = d[i] * Math.sqrt(t) + d[n + i] * Math.sqrt(1 - t); } for (const v of o) m = max(m, abs(v)); for (let i = 0; i < n; i++) o[i] *= peak / m; return o; };
const lowpass = (d, sr, f) => { const k = 1 - exp(-TAU * f / sr); let z = 0, y = 0; for (let i = 0; i < d.length; i++) { z += (d[i] - z) * k; y += (z - y) * k; d[i] = y; } return d; };

const S = 32000, T = 0.0001;
const bell = (f, sec, bright) => { const d = new Float32Array(S * sec); // hum, prime, minor third, fifth, nominal and upper partials of a church bell, split into beating pairs
  for (const [r, a, k] of [[0.5, 0.5, 1], [1, 0.75, 0.62], [1.19, 0.62, 0.5], [1.5, 0.28, 0.36], [2, 0.95, 0.4], [2.52, 0.3, 0.22], [3.01, 0.42 * bright, 0.2], [4.1, 0.32 * bright, 0.13], [5.4, 0.22 * bright, 0.08], [6.8, 0.14 * bright, 0.05]]) modes(d, S, [[f * r, a * 0.6, k * sec * 0.32], [f * r * 1.0021 + 0.3, a * 0.4, k * sec * 0.3]]);
  burst(d, S, 0, 0.5, 2600, 1.2, 0.001, 0.02); return finish(lowpass(d, S, 5200), S); };
const gull = (n, f0, len, gap) => { const sec = n * gap + 0.35, d = new Float32Array(S * sec); let ph = 0, lp = 0; // laughing "kyow": quick rise, long fall, rough voice
  for (let c = 0; c < n; c++) { const L = len * (1 - 0.05 * c) * (0.9 + 0.2 * R()), base = f0 * (1 - 0.018 * c) * (0.98 + 0.04 * R()), s = floor((0.02 + c * gap) * S), N = floor(L * S), rough = 85 + 30 * R();
    for (let i = 0; i < N; i++) { const u = i / N, f = base * (u < 0.16 ? 0.72 + 1.75 * u : 1 - 0.36 * pow((u - 0.16) / 0.84, 1.3)); ph += f / S; const a = pow(sin(Math.PI * min(1, u * 1.02)), 0.6) * (0.82 + 0.18 * sin(TAU * rough * i / S)), v = sin(TAU * ph) + 0.62 * sin(TAU * 2 * ph + 0.4) + 0.34 * sin(TAU * 3 * ph) + 0.16 * sin(TAU * 4 * ph) + 0.12 * B(); lp += (v - lp) * 0.6; d[s + i] += lp * a; } }
  return finish(d, S); };
const thunder = near => { const sr = 16000, sec = 9, d = new Float32Array(sr * sec), env = new Float32Array(sr * sec);
  for (let k = 0; k < 16; k++) { const t0 = k ? 0.15 + 4.6 * pow(R(), 1.4) : 0, a = (k ? 0.25 + 0.75 * R() : near ? 1.3 : 0.6) * exp(-t0 / 2.6), at = k || !near ? 0.05 + 0.22 * R() : 0.004, de = 0.3 + 1.1 * R(); for (let i = floor(t0 * sr); i < env.length; i++) { const t = i / sr - t0; env[i] += a * (t < at ? t / at : exp(-(t - at) / de)); } }
  let b = 0, c = 0, e = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, k = 0.016 + 0.05 * exp(-t / 0.8), n = B(); b += (n - b) * k; c += (b - c) * k; e += (c - e) * 0.002; d[i] = (c - e) * env[i] * 6 + (near ? n * 0.5 * exp(-t / 0.07) * (0.4 + 0.6 * abs(sin(170 * t * t * 9))) : 0); }
  return finish(d, sr, 0.95); };
const notes = (list, sec, wave = 0) => { const d = new Float32Array(S * sec); // soft mallet notes [freq, start, gain]
  for (const [f, t, g] of list) { modes(d, S, [[f, g, 0.13], [f * 2, g * 0.22, 0.07], [f * 3.93, g * 0.12 * (1 + wave), 0.03]], t); } return finish(d, S, 0.8); };
const N = m => 440 * pow(2, (m - 69) / 12);

export const BANK = {
  // ---- impacts
  wall: [S, () => { const d = new Float32Array(S * 0.9); thump(d, S, 0, 1.1, 130, 48, 0.09); burst(d, S, 0, 1.6, 900, 0.7, T, 0.045, 300); modes(d, S, [[213, 0.3, 0.1], [387, 0.26, 0.09], [641, 0.2, 0.11], [1130, 0.13, 0.07], [1790, 0.1, 0.05], [2870, 0.06, 0.04]]); for (let k = 0; k < 7; k++) burst(d, S, 0.03 + R() * 0.3, 0.3 * R(), 1800 + 2200 * R(), 2, T, 0.02); return finish(d, S); }],
  pole: [S, () => { const d = new Float32Array(S * 1.3); burst(d, S, 0, 2, 2400, 0.7, T, 0.012); thump(d, S, 0, 0.8, 170, 70, 0.06); modes(d, S, [[188, 0.35, 0.22], [521, 0.42, 0.26], [1022, 0.3, 0.2], [1689, 0.2, 0.14], [2521, 0.13, 0.1]]); burst(d, S, 0.035, 0.7, 1500, 1, T, 0.02); return finish(d, S); }],
  tree: [S, () => { const d = new Float32Array(S * 1.1); thump(d, S, 0, 1.6, 115, 42, 0.11); burst(d, S, 0, 1.1, 420, 0.8, T, 0.05); modes(d, S, [[142, 0.4, 0.07], [263, 0.25, 0.05]]); for (let k = 0; k < 22; k++) burst(d, S, 0.05 + 0.7 * R(), 0.12 * R(), 3000 + 3000 * R(), 0.9, 0.004, 0.02); return finish(d, S); }],
  plastic: [S, () => { const d = new Float32Array(S * 0.8); for (const [t, g] of [[0, 1], [0.13, 0.4], [0.24, 0.25], [0.37, 0.12]]) { modes(d, S, [[171, 0.7, 0.045], [329, 0.5, 0.035], [604, 0.35, 0.03], [987, 0.2, 0.02]], t, g); burst(d, S, t, 0.7 * g, 1300, 0.9, T, 0.014); } return finish(d, S); }],
  // a parked car: door skin booming, sill, trim and a rattle; a guard rail: long, clanging; straw and tyres: dull
  body: [S, () => { const d = new Float32Array(S * 1.1); thump(d, S, 0, 1.3, 118, 52, 0.08); burst(d, S, 0, 1.3, 1250, 0.7, T, 0.022, 500); modes(d, S, [[94, 0.7, 0.13], [161, 0.55, 0.11], [274, 0.4, 0.09], [452, 0.26, 0.06], [803, 0.14, 0.04]]); for (let k = 0; k < 9; k++) modes(d, S, [[1100 + 2300 * R(), 0.09 * R(), 0.012 + 0.02 * R()]], 0.03 + 0.28 * R()); return finish(d, S); }],
  guard: [S, () => { const d = new Float32Array(S * 1.7); burst(d, S, 0, 1.6, 2100, 0.7, T, 0.014); thump(d, S, 0, 0.9, 140, 62, 0.07); modes(d, S, [[131, 0.4, 0.3], [297, 0.42, 0.34], [548, 0.36, 0.3], [873, 0.28, 0.24], [1387, 0.18, 0.17], [2210, 0.1, 0.1]]); for (let k = 0; k < 6; k++) burst(d, S, 0.05 + 0.4 * R(), 0.22 * R(), 2600 + 1500 * R(), 3, T, 0.012); return finish(d, S); }],
  soft: [S, () => { const d = new Float32Array(S * 0.8); thump(d, S, 0, 1.6, 98, 45, 0.075); burst(d, S, 0, 1.1, 330, 0.7, 0.002, 0.05); for (let k = 0; k < 16; k++) burst(d, S, 0.02 + 0.4 * R(), 0.1 * R(), 2200 + 3000 * R(), 0.8, 0.003, 0.014); return finish(d, S); }],
  // air pressed aside: something thin (pole, tree), something wide (parked car, corner of a house)
  passThin: [S, () => { const d = new Float32Array(S * 0.4); burst(d, S, 0, 1, 700, 0.8, 0.05, 0.035, 1900); burst(d, S, 0.04, 0.5, 3000, 0.8, 0.012, 0.022); return finish(d, S); }],
  passWide: [S, () => { const d = new Float32Array(S * 0.7); burst(d, S, 0, 1, 380, 0.7, 0.085, 0.075, 1150); burst(d, S, 0.06, 0.42, 1900, 0.7, 0.03, 0.05); thump(d, S, 0.075, 0.45, 74, 46, 0.05); return finish(d, S); }],
  shift: [S, () => { const d = new Float32Array(S * 0.45); burst(d, S, 0, 1.5, 620, 0.7, T, 0.022, 260); burst(d, S, 0.004, 0.7, 2100, 0.8, T, 0.009); thump(d, S, 0, 0.9, 150, 74, 0.03); burst(d, S, 0.058, 0.5, 540, 0.8, T, 0.016); return finish(d, S); }],
  glass: [S, () => { const d = new Float32Array(S * 1.4); burst(d, S, 0, 1.3, 5200, 0.7, T, 0.03); for (let k = 0; k < 46; k++) { const t = 0.9 * pow(R(), 1.8), f = 2300 + 7800 * R(); modes(d, S, [[f, 0.35 * R() * exp(-t * 2), 0.012 + 0.05 * R()], [f * 1.51, 0.15 * R(), 0.015]], t); } return finish(d, S); }],
  crunch: [S, () => { const d = new Float32Array(S * 0.8); thump(d, S, 0, 1.3, 95, 36, 0.14); for (let k = 0; k < 26; k++) burst(d, S, 0.32 * pow(R(), 1.4), 0.7 * R(), 350 + 1500 * R(), 1.6, T, 0.008 + 0.02 * R()); return finish(d, S); }],
  splash: [S, () => { const d = new Float32Array(S * 2.2); burst(d, S, 0, 1.4, 700, 0.5, 0.02, 0.3, 2200); burst(d, S, 0.12, 0.9, 2600, 0.5, 0.12, 0.38); thump(d, S, 0, 1, 80, 34, 0.18); for (let k = 0; k < 20; k++) modes(d, S, [[420 + 900 * R(), 0.1 * R(), 0.02]], 0.3 + 1.4 * R()); return finish(d, S); }],
  thump: [S, () => { const d = new Float32Array(S * 0.35); thump(d, S, 0, 1.2, 96, 44, 0.045); burst(d, S, 0, 0.55, 260, 0.8, 0.001, 0.02); burst(d, S, 0.012, 0.16, 1100, 1, 0.001, 0.012); return finish(d, S); }],
  rail: [S, () => { const d = new Float32Array(S * 0.4); thump(d, S, 0, 1, 120, 58, 0.035); modes(d, S, [[412, 0.2, 0.05], [903, 0.12, 0.05], [1580, 0.06, 0.04]]); burst(d, S, 0, 0.6, 500, 1, T, 0.012); return finish(d, S); }],
  // ---- cabin
  tick: [S, () => { const d = new Float32Array(S * 0.06); modes(d, S, [[1750, 0.7, 0.004], [3150, 0.5, 0.003], [640, 0.4, 0.008]]); burst(d, S, 0, 0.7, 4200, 1, T, 0.0015); return finish(d, S); }],
  tock: [S, () => { const d = new Float32Array(S * 0.06); modes(d, S, [[1210, 0.7, 0.005], [2300, 0.4, 0.003], [480, 0.5, 0.009]]); burst(d, S, 0, 0.5, 3000, 1, T, 0.0015); return finish(d, S); }],
  switch: [S, () => { const d = new Float32Array(S * 0.09); for (const [t, g] of [[0, 0.6], [0.022, 1]]) { modes(d, S, [[900, 0.5, 0.005], [2100, 0.4, 0.003]], t, g); burst(d, S, t, 0.7 * g, 2800, 0.9, T, 0.003); } return finish(d, S); }],
  gear: [S, () => { const d = new Float32Array(S * 0.28); burst(d, S, 0, 0.35, 900, 0.8, 0.02, 0.02); for (const [t, g] of [[0.035, 0.55], [0.1, 1]]) { modes(d, S, [[178, 0.8, 0.018], [430, 0.45, 0.014], [1320, 0.2, 0.007]], t, g); burst(d, S, t, 0.5 * g, 1500, 0.8, T, 0.006); } return finish(d, S); }],
  ratchet: [S, () => { const d = new Float32Array(S * 0.42); for (let k = 0; k < 7; k++) { const t = 0.01 + k * (0.032 + 0.003 * k), g = 0.5 + 0.08 * k; modes(d, S, [[1450 + 40 * k, 0.4, 0.004], [2900, 0.25, 0.003], [390, 0.35, 0.008]], t, g); burst(d, S, t, 0.6 * g, 2600, 0.9, T, 0.003); } return finish(d, S); }],
  release: [S, () => { const d = new Float32Array(S * 0.2); burst(d, S, 0, 0.6, 2400, 0.9, T, 0.004); thump(d, S, 0.05, 0.9, 190, 95, 0.018); burst(d, S, 0.05, 0.6, 900, 0.8, T, 0.008); return finish(d, S); }],
  wiper: [S, () => { const d = new Float32Array(S * 0.8); burst(d, S, 0, 0.7, 700, 0.8, 0.16, 0.1, 1100); burst(d, S, 0.02, 0.25, 2600, 1.5, 0.22, 0.09); thump(d, S, 0.36, 0.3, 120, 70, 0.02); return finish(d, S); }],
  door: [S, () => { const d = new Float32Array(S * 0.6); thump(d, S, 0.02, 1.4, 105, 52, 0.055); burst(d, S, 0.02, 0.8, 380, 0.7, T, 0.03); burst(d, S, 0.045, 0.45, 1700, 1, T, 0.01); modes(d, S, [[233, 0.25, 0.05], [617, 0.12, 0.03]], 0.02); return finish(d, S); }],
  starter: [S, () => { let ph = 0, lp = 0; return finish(make(S, 0.85, t => { const c = 0.5 + 0.5 * sin(TAU * 8.5 * t), f = 172 * (0.86 + 0.22 * (1 - c)) * min(1, 0.55 + t * 4); ph += f / S; const v = 0.5 * sin(TAU * ph) + 0.32 * sin(TAU * 3 * ph) + 0.22 * sin(TAU * 7.02 * ph) + 0.16 * sin(TAU * 11.1 * ph) + 0.35 * B() * (0.4 + 0.6 * c); lp += (v - lp) * 0.42; return lp * min(1, t / 0.02) * (t > 0.68 ? max(0, 1 - (t - 0.68) / 0.15) : 1) * (0.65 + 0.35 * c); }), S); }],
  // ---- city
  thunderNear: [16000, () => thunder(true)], thunderFar: [16000, () => thunder(false)],
  gull0: [S, () => gull(1, 1120, 0.5, 0.6)], gull1: [S, () => gull(6, 1010, 0.24, 0.29)], gull2: [S, () => gull(3, 940, 0.38, 0.5)], gull3: [S, () => gull(9, 1070, 0.19, 0.22)],
  clink0: [S, () => finish(modes(new Float32Array(S * 0.7), S, [[2310, 0.6, 0.07], [3870, 0.5, 0.06], [5620, 0.35, 0.04], [830, 0.2, 0.05], [9100, 0.15, 0.02]]), S)],
  clink1: [S, () => finish(modes(new Float32Array(S * 0.7), S, [[1890, 0.6, 0.09], [3240, 0.45, 0.07], [4980, 0.35, 0.05], [710, 0.25, 0.05]]), S)],
  clink2: [S, () => finish(modes(new Float32Array(S * 0.7), S, [[2740, 0.6, 0.06], [4410, 0.5, 0.05], [6900, 0.3, 0.03], [1020, 0.2, 0.04]]), S)],
  bellTower: [S, () => bell(392, 6, 1)], bellVid: [S, () => bell(262, 7.5, 0.8)], bellAssumption: [S, () => bell(311, 6.5, 0.9)],
  shiphorn: [16000, () => { const sr = 16000; return finish(lowpass(make(sr, 4.6, t => { let v = 0; for (let h = 1; h < 9; h++) v += (sin(TAU * 98 * h * t) + 0.7 * sin(TAU * 123.4 * h * t + h)) / pow(h, 1.1); return v * min(1, t / 0.25) * min(1, max(0, 3.4 - t) / 0.35 + 0.0) + 0; }), sr, 900), sr); }],
  bang: [S, () => { const d = new Float32Array(S * 3); burst(d, S, 0, 1, 380, 0.7, 0.002, 0.06); modes(d, S, [[87, 0.8, 0.4], [143, 0.6, 0.5], [219, 0.5, 0.35], [377, 0.3, 0.25], [642, 0.16, 0.15]]); modes(d, S, [[87, 0.3, 0.4], [201, 0.2, 0.3]], 0.31); return finish(lowpass(d, S, 1100), S); }],
  reverse: [16000, () => { const sr = 16000; return finish(lowpass(make(sr, 6, t => t % 1 < 0.48 ? sin(TAU * 1190 * t) * min(1, (t % 1) / 0.01, (0.48 - t % 1) / 0.02) : 0), sr, 1800), sr); }],
  owl: [S, () => { let ph = 0; return finish(make(S, 0.42, t => { const u = t / 0.27; if (u > 1) return 0; ph += (1330 - 95 * u * u) / S; return (sin(TAU * ph) + 0.05 * sin(TAU * 2 * ph)) * pow(sin(Math.PI * u), 0.7); }), S); }],
  bird0: [S, () => { let ph = 0; return finish(make(S, 1.3, t => { const k = floor(t / 0.2), u = (t - k * 0.2) / 0.11; ph += (4300 + 900 * sin(k * 2.4) - 1500 * u) / S; return k < 6 && u < 1 ? sin(TAU * ph) * sin(Math.PI * u) : 0; }), S); }],
  bird1: [S, () => { let ph = 0; const m = [0, 5, 3, 8, 7, 10, 3]; return finish(make(S, 1.7, t => { const k = floor(t / 0.21), u = (t - k * 0.21) / 0.19; ph += 2050 * pow(2, (m[k] ?? 0) / 12) * (1 + 0.03 * sin(TAU * 9 * t)) / S; return k < 7 && u < 1 ? sin(TAU * ph) * pow(sin(Math.PI * u), 0.8) * (0.6 + 0.4 * sin(k)) : 0; }), S); }],
  bird2: [S, () => { let ph = 0; return finish(make(S, 0.5, t => { const u = (t % 0.24) / 0.07; ph += (3500 + 1500 * sin(Math.PI * min(1, u))) / S; return u < 1 ? sin(TAU * ph) * sin(Math.PI * u) : 0; }), S); }],
  // ---- loops
  water: [22050, () => { const sr = 22050, d = new Float32Array(sr * 11.5); for (let k = 0; k < 17; k++) { const t = 0.3 + k * 0.64 + 0.25 * R(), g = 0.4 + 0.6 * R(); burst(d, sr, t, 0.9 * g, 330 + 200 * R(), 0.8, 0.12, 0.11, 900); burst(d, sr, t + 0.1, 0.35 * g, 1500 + 900 * R(), 0.8, 0.06, 0.09); for (let j = 0; j < 5; j++) { const f = 260 + 520 * R(); modes(d, sr, [[f, 0.12 * g * R(), 0.03], [f * 1.3, 0.05 * R(), 0.02]], t + 0.35 * R()); } } let z = 0; for (let i = 0; i < d.length; i++) { z += (B() - z) * 0.05; d[i] += z * 0.35; } return loop(d, sr, 0.7); }],
  river: [22050, () => { const sr = 22050, d = new Float32Array(sr * 7.6); let z = 0, y = 0; for (let i = 0; i < d.length; i++) { const n = B(); z += (n - z) * 0.09; y += (n - y) * 0.4; d[i] = z * 1.4 + (y - z) * 0.3; } for (let k = 0; k < 160; k++) { const f = 300 + 900 * R(); modes(d, sr, [[f, 0.16 * R(), 0.015 + 0.03 * R()]], 7.2 * R()); } return loop(d, sr, 0.6); }],
  crickets: [S, () => { const d = new Float32Array(S * 5.5); for (const [f, rate, len, a, o] of [[4150, 2.4, 0.055, 1, 0], [4430, 2.15, 0.05, 0.6, 0.21], [3880, 1.85, 0.06, 0.45, 0.37], [4720, 2.7, 0.045, 0.3, 0.11]]) for (let t = o; t < 5.2; t += 1 / rate * (0.97 + 0.06 * R())) for (let c = 0; c < 3; c++) { const s = floor((t + c * 0.028) * S), n = floor(0.017 * S); for (let i = 0; i < n && s + i < d.length; i++) d[s + i] += sin(TAU * f * i / S) * sin(Math.PI * i / n) * a * (0.7 + 0.15 * c) * (len * 18); } return loop(d, S, 0.3, 0.6); }],
  port: [16000, () => { const sr = 16000, d = new Float32Array(sr * 9); let z = 0, y = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; z += (B() - z) * 0.03; y += (z - y) * 0.05; d[i] = y * 2.6 * (0.8 + 0.2 * sin(TAU * t * 0.33)) + 0.05 * sin(TAU * 49.6 * t) + 0.035 * sin(TAU * 74.5 * t + 1) + 0.02 * sin(TAU * 148.9 * t); } return loop(d, sr, 0.8); }],
  scrape: [S, () => { const d = new Float32Array(S * 2.6); burst(d, S, 0, 0, 1000, 1, 0, 0.1); let a = 0, b = 0, c = 0, e = 0, g = 0; for (let i = 0; i < d.length; i++) { if (R() < 0.006) g = 0.4 + 0.6 * R(); g *= 0.9992; const n = B() * (0.35 + g), f = 0.24 + 0.05 * sin(i * 0.0011); a += f * b; b += f * (n - a - b * 0.35); c += 0.5 * e; e += 0.5 * (n - c - e * 0.25); d[i] = b * 0.7 + e * 0.35; } return loop(d, S, 0.25); }],
  // ---- the load, heard from the front seat
  cup: [S, () => finish(modes(modes(new Float32Array(S * 0.5), S, [[2140, 0.5, 0.05], [3560, 0.4, 0.035], [5230, 0.25, 0.02], [940, 0.15, 0.03]]), S, [[2410, 0.3, 0.04], [4020, 0.22, 0.03]], 0.07), S)],
  cymbal: [S, () => { const d = new Float32Array(S * 1.1); burst(d, S, 0, 1, 4700, 1.1, 0.002, 0.13); for (let i = 0, z = 0; i < d.length; i++) { const n = B(); d[i] += (n - z) * 0.35 * exp(-i / S / 0.12); z = n; } modes(d, S, [[612, 0.1, 0.16], [1187, 0.12, 0.2], [2393, 0.1, 0.16], [3911, 0.09, 0.12]]); return finish(d, S); }],
  string: [S, () => finish(lowpass(modes(new Float32Array(S * 1.6), S, [[55, 0.8, 0.34], [110, 0.6, 0.26], [165, 0.34, 0.2], [220, 0.2, 0.14], [331, 0.12, 0.09], [142, 0.25, 0.05]]), S, 1800), S)],
  creak: [S, () => { const d = new Float32Array(S * 0.5); for (let k = 0; k < 13; k++) burst(d, S, 0.02 + k * (0.018 + 0.0012 * k), 0.4 + 0.5 * sin(k / 12 * Math.PI), 560 + 26 * k, 7, 0.001, 0.007); return finish(d, S); }],
  slush: [S, () => { const d = new Float32Array(S * 0.7); for (let k = 0; k < 16; k++) modes(d, S, [[1900 + 3300 * R(), 0.2 * R(), 0.012 + 0.02 * R()]], 0.4 * R()); burst(d, S, 0.02, 0.5, 900, 0.7, 0.05, 0.07); return finish(d, S); }],
  // ---- interface
  uiTrick: [S, () => notes([[N(81), 0, 0.7], [N(88), 0.05, 0.6]], 0.35)], uiBank: [S, () => notes([[N(76), 0, 0.6], [N(83), 0.06, 0.7], [N(88), 0.12, 0.8], [N(95), 0.18, 0.4]], 0.9)], uiLost: [S, () => notes([[N(62), 0, 0.8], [N(56), 0.09, 0.8]], 0.5, 1)],
  uiRadio: [S, () => { const d = new Float32Array(S * 0.32); burst(d, S, 0, 0.7, 2100, 0.8, 0.004, 0.03); modes(d, S, [[1180, 0.5, 0.012]], 0.1); modes(d, S, [[1570, 0.5, 0.012]], 0.16); burst(d, S, 0.2, 0.25, 2600, 0.9, 0.002, 0.012); return finish(d, S, 0.7); }],
  uiShutter: [S, () => { const d = new Float32Array(S * 0.25); for (const [t, g] of [[0, 1], [0.075, 0.75]]) { burst(d, S, t, 1.1 * g, 3300, 0.8, T, 0.004); modes(d, S, [[1450, 0.4, 0.006], [620, 0.5, 0.009]], t, g); } return finish(d, S); }], uiCash: [S, () => finish(modes(notes([[N(93), 0, 0.7], [N(100), 0.07, 0.8]], 0.7), S, [[3120, 0.12, 0.06], [4870, 0.09, 0.05]], 0.07), S, 0.8)],
  uiClick: [S, () => notes([[N(88), 0, 0.5]], 0.12)], uiInfo: [S, () => notes([[N(79), 0, 0.7], [N(84), 0.075, 0.8]], 0.6)], uiGood: [S, () => notes([[N(76), 0, 0.7], [N(81), 0.08, 0.7], [N(85), 0.16, 0.9]], 0.8)],
  uiBad: [S, () => notes([[N(64), 0, 0.9], [N(63), 0.004, 0.4], [N(58), 0.13, 1]], 0.7, 1)], uiStart: [S, () => notes([[N(69), 0, 0.7], [N(74), 0.11, 0.7], [N(81), 0.22, 0.9], [N(78), 0.33, 0.6]], 1.1)],
  uiWin: [S, () => notes([[N(69), 0, 0.7], [N(73), 0.1, 0.7], [N(76), 0.2, 0.8], [N(81), 0.32, 0.9], [N(85), 0.32, 0.5], [N(88), 0.46, 0.6]], 1.4)], uiFail: [S, () => notes([[N(67), 0, 0.8], [N(63), 0.16, 0.8], [N(58), 0.34, 1], [N(46), 0.34, 0.5]], 1.2, 0.5)],
};
/** Raw samples {sr, data}. */
export function render(name) { const [sr, f] = BANK[name]; seed = 1; for (const c of name) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0; return { sr, data: f() }; }

/** Impulse response: decaying noise that darkens, plus early taps [sec, gain]. */
export function impulse(sr, sec, taps, bright, decay) {
  seed = 99; return [0, 1].map(ch => { const n = floor(sec * sr), d = new Float32Array(n); let z = 0; for (let i = 0; i < n; i++) { const t = i / sr, k = max(0.03, bright * exp(-t * 1.5 / sec)); z += (B() - z) * k; d[i] = z * exp(-t / decay) * min(1, t / 0.012) * min(1, (n - i) / (0.05 * sr)); }
    for (const [t, g] of taps) d[floor((t * (ch ? 1.07 : 1)) * sr)] += g; let e = 0; for (const v of d) e += v * v; e = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= e; return d; });
}
