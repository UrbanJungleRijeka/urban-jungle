// Music of the racing and drifting modes, played note by note from synthesised instruments (nothing is recorded, nothing is a loop file).
// Three moods: race (day races), drift (day drifts), night (every circuit after dark). Each is a form of 28 to 40 written bars, 67 to 73 s; fills and
// broken chords also change with every pass. Five layers come in with speed, boost and the drift chain. A riser fills the countdown, the first beat falls on the green light.
//   layers (drums, snare, bass, chords, lead) ─ tone (low-pass) ─ level ─ master
import { BANK } from './synth.js';
import { S, T, TAU, N, R, W, semi, clamp, buf, modes, burst, thump, finish, pluck } from './kit.js';

const { sin, exp, min, max, tanh, floor } = Math;
/** detuned saws through a low-pass that closes: f0 -> f1 Hz in dec seconds */
const saws = (f, sec, det, f0, f1, dec, att = 0.003, rel = 0.03) => { const d = buf(sec), ph = det.map(() => R()); let a = 0, b = 0, c = 0; for (let i = 0; i < d.length; i++) { const t = i / S; let x = 0; for (let k = 0; k < det.length; k++) { ph[k] += f * (1 + det[k]) / S; if (ph[k] >= 1) ph[k] -= 1; x += ph[k] * 2 - 1; } const g = 1 - exp(-TAU * (f1 + (f0 - f1) * exp(-t / dec)) / S); a += (x / det.length - a) * g; b += (a - b) * g; c += (b - c) * g; d[i] = (b * 0.6 + c * 0.6) * min(1, t / att, (sec - t) / rel); } return d; };
Object.assign(BANK, {
  mKick: [S, () => finish(thump(burst(buf(0.42), 0, 0.22, 2600, 0.8, T, 0.003), 0, 1.3, 170, 47, 0.105))],
  mSnare: [S, () => finish(burst(modes(burst(buf(0.36), 0, 1.3, 2200, 0.6, T, 0.06), [[188, 0.8, 0.05], [334, 0.4, 0.035]]), 0, 0.5, 5600, 0.7, T, 0.035))],
  mClap: [S, () => { const d = buf(0.4); for (const [t, g] of [[0, 0.6], [0.011, 0.7], [0.024, 1]]) burst(d, t, g, 1500, 1.1, T, t > 0.02 ? 0.055 : 0.004); return finish(d); }],
  mHat: [S, () => finish(burst(burst(buf(0.08), 0, 1, 8600, 0.8, T, 0.011), 0, 0.4, 5200, 1.2, T, 0.005))], mOpen: [S, () => finish(burst(buf(0.32), 0, 1, 7800, 0.8, T, 0.06))],
  mCrash: [S, () => finish(modes(burst(burst(buf(2.2), 0, 1, 6400, 0.6, T, 0.34), 0, 0.6, 3300, 0.6, T, 0.16), [[2790, 0.07, 0.3], [4130, 0.06, 0.25], [5270, 0.05, 0.2]]))],
  mTom: [S, () => finish(thump(burst(buf(0.4), 0, 0.2, 900, 0.8, T, 0.01), 0, 1.2, 175, 92, 0.1))],
  mBassR: [S, () => { const d = saws(N(38), 0.44, [0, 0.006], 1500, 220, 0.07); let p = 0; for (let i = 0; i < d.length; i++) { p += N(38) / S; d[i] = tanh(d[i] * 1.6 + 0.45 * sin(TAU * p) * min(1, i / 90, (d.length - i) / 900)); } return finish(d); }],
  mBassD: [S, () => { const d = buf(0.6), f = N(38); let p = 0; for (let i = 0; i < d.length; i++) { const t = i / S; p += f * (1 + 0.35 * exp(-t / 0.012)) / S; d[i] = tanh(2.1 * sin(TAU * p + 1.9 * exp(-t / 0.09) * sin(TAU * p * 2))) * exp(-t / 0.34) * min(1, t / 0.002, (0.6 - t) / 0.04); } return finish(d); }],
  mBassN: [S, () => finish(saws(N(38), 0.36, [0, 0.004, -0.004], 1050, 260, 0.1))],
  mTamb: [S, () => finish(pluck(buf(0.7), N(74), 0, 0.7, 1))], mTambT: [S, () => finish(pluck(pluck(buf(1.1), N(74), 0, 1.1, 1, 13), N(74) * 1.003, 0.02, 1.05, 0.7, 13))],
  mStab: [S, () => finish(saws(N(62), 0.4, [0, 0.008, -0.007, 0.0015], 3800, 420, 0.075))],
  mPad: [S, () => finish(saws(N(62), 2.5, [0, 0.006, -0.0055, 0.011], 1500, 850, 1.2, 0.22, 0.5))],
  mKeys: [S, () => { const d = buf(1.1), f = N(62); for (let i = 0; i < d.length; i++) { const t = i / S; d[i] = sin(TAU * f * t + (1.5 * exp(-t / 0.18) + 0.25) * sin(TAU * f * t)) * exp(-t / 0.36) * (1 + 0.12 * sin(TAU * 5.2 * t)) * min(1, t / 0.002, (1.1 - t) / 0.08) + 0.12 * sin(TAU * f * 14 * t) * exp(-t / 0.02); } return finish(d); }],
  mLeadD: [S, () => { const d = pluck(buf(0.8), N(74), 0, 0.8, 1); let z = 0; for (let i = 0; i < d.length; i++) { z += (tanh(d[i] * 5) - z) * 0.35; d[i] = z; } return finish(d); }],
  mLeadN: [S, () => { const d = buf(0.95), f = N(74); let p = 0, z = 0; for (let i = 0; i < d.length; i++) { const t = i / S; p += f * (1 + 0.006 * clamp((t - 0.18) * 4) * sin(TAU * 5.6 * t)) / S; const x = tanh(3 * sin(TAU * p)) + 0.5 * sin(TAU * 2.003 * p); z += (x - z) * (0.1 + 0.18 * exp(-t / 0.12)); d[i] = z * exp(-t / 0.6) * min(1, t / 0.006, (0.95 - t) / 0.08); } return finish(d); }],
  mNoise: [S, () => { const d = buf(2); for (let i = 0; i < d.length; i++) d[i] = W() * 0.7; return d; }],
});

// ---- the pieces. Chords: semitones above the key + m / M. Lead: 4 bars of eighths, 0..e = steps of the minor scale, '-' holds, '.' rests. Rhythm: 16 steps a bar, 1..9 = strength
const MIN = [0, 2, 3, 5, 7, 8, 10], CH = { m: [0, 3, 7], M: [0, 4, 7] };
const MOODS = {
  race: { bpm: 140, key: 38, bass: 'mBassR', chord: 'mStab', lead: 'mTamb', long: 'mTambT', swing: 0, form: 'ABACDABEFD',
    kick: ['9...9...9...9...', '9...9...9...9.6.'], snare: ['....9.......9..3', '....9..2....9...'], hat: '..7.3.7.3.7.3.75', open: '..............6.', bassline: ['8.688.688.688.68', '8..88.6.8..88.66'], comp: '7..7..7...7.7...', arp: false, level: 0.85, flag: 0.75,
    parts: { A: { c: ['0m', '0m', '8M', '10M'], l: '7.79a-97.6-7.4-.5.57a-9.8-6-5---' }, B: { c: ['5m', '0m', '7M', '0m'], l: 'a-9a-975.7-9a-7-.6-6896-8-7---..' }, C: { c: ['3M', '10M', '5m', '7M'], l: '9.9b9.7.8.8a8-6-.a.a9a-c.b-9-8--' }, D: { c: ['0m', '1M', '0m', '10M'], l: 'e-c-b-9.8---8-9.b-a-9-7.6---6...' }, E: { c: ['8M', '10M', '0m', '7M'], l: '55779-a-6688a-b-77a-9-7-6-8-6-4-' }, F: { c: ['0m', '5m', '10M', '3M'], l: '7---....a---....8---....9--b--e-' } } },
  drift: { bpm: 100, key: 36, bass: 'mBassD', chord: 'mKeys', lead: 'mLeadD', long: 'mLeadD', swing: 0.16, form: 'ABACDBE',
    kick: ['9.....7..79.....', '9..6....7.9...5.'], snare: ['....9..2.2..9...', '....9..3....9.24'], hat: '7.5.7.54.57.7.5.', open: '......5.........', bassline: ['9..6..8...9..6.5', '9....67.8.9.6...'], comp: '6...3..7....6...', arp: false, level: 0.82,
    parts: { A: { c: ['0m', '0m', '5m', '3M'], l: '..7.a.97....4.67..7.a.bc-.a...9.' }, B: { c: ['8M', '10M', '0m', '0m'], l: 'c-b.a-..b-a.9-..7.79.a.7-.......' }, C: { c: ['5m', '7m', '8M', '10M'], l: 'a..a9.7.b..ba.9.c..cb.a.d--c-b--' }, D: { c: ['0m', '1M', '0m', '7M'], l: 'e.c.e...8.9.8...e.c.b.a.b---8---' }, E: { c: ['3M', '10M', '5m', '7M'], l: '..9b9...8..a8...a.a.c-a.b---....' } } },
  night: { bpm: 118, key: 40, bass: 'mBassN', chord: 'mPad', lead: 'mLeadN', long: 'mLeadN', swing: 0, form: 'ABCADBECD',
    kick: ['9...9...9...9...', '9...9...9...9..5'], snare: ['....9.......9...', '....9.......9.3.'], hat: '..8...8...8...8.', open: '..6...6...6...6.', bassline: ['8.7.7.7.8.7.7.7.', '8.778.778.778.77'], comp: '8...............', arp: true, level: 0.93, flag: 0.42,
    parts: { A: { c: ['0m', '8M', '3M', '10M'], l: 'e---c-b-c-------b---9-8-8-------' }, B: { c: ['5m', '8M', '0m', '10M'], l: 'a-b-c---c-b-a---9-a-b---b-a-8---' }, C: { c: ['0m', '0m', '8M', '8M'], l: '7.7.9-b-a---9...7.7.9-c-b-------' }, D: { c: ['8M', '10M', '0m', '3M'], l: 'c---e---d---b---c-b-9---b-------' }, E: { c: ['5m', '0m', '7M', '7M'], l: 'a---c---b---9---8-9-8-6-8-------' } } },
};
const hash = n => { const q = sin(n * 12.9898) * 43758.5453; return q - floor(q); }, val = c => c === undefined || c === '.' ? 0 : +c / 9, step = c => parseInt(c, 16);
/** step e of the melody above the key, with the leading note over the major fifth and the flat second over its own chord */
export const tune = (e, root) => 24 + 12 * floor(e / 7) + MIN[e % 7] + (root === 7 && e % 7 === 6 ? 1 : root === 1 && e % 7 === 1 ? -1 : 0);
const near = (m, c) => m - 12 * Math.round((m - c) / 12); // the octave of note m nearest to c

/** chords at the flag, one row per result (0 no medal .. 4 Nevia beaten): [eighths after the flag, root, tones] */
const FLAG = [[[0, 0, [0, 7, 12]]], [[0, 0, [0, 7, 12, 14, 19]]], [[0, 0, [0, 7, 12, 16, 19]]], [[0, -2, [0, 4, 7, 12]], [2, 0, [0, 7, 12, 16, 19, 24]]], [[0, -4, [0, 4, 7, 12]], [2, -2, [0, 4, 7, 12]], [4, 0, [0, 7, 12, 16, 19, 24]]]];
const LEVEL = 1.45, MIX = { drum: 1, snare: 2.4, bass: 0.72, chord: 1.3, lead: 1.6 };

export class RaceMusic {
  constructor(sc, dest) {
    this.sc = sc; const { G, F, K, ac } = sc; this.ac = ac; this.out = G(0, dest); this.lvl = K(this.out.gain, 0, 0.3); this.tone = F('lowpass', 16000, 0.6, this.out); this.hz = K(this.tone.frequency, 16000, 0.2);
    this.layer = {}; for (const [k, tau] of [['drum', 0.2], ['snare', 0.3], ['bass', 0.3], ['chord', 0.5], ['lead', 0.4]]) { const g = G(0, this.tone); this.layer[k] = { g, k: K(g.gain, 0, tau) }; }
    this.live = []; this.rise = null; this.on = false; this.heat = 0; this.hot = 0; this.follow = 0.4; this.pass = 0; this.end = 0; this.fin = -1; /* beats since the last 300 m began */
  }
  mood(kind, time) { return time > 20 || time < 6.9 ? 'night' : kind === 'drift' ? 'drift' : 'race'; }
  /** the countdown: noise and a tone climb until the green light */
  riser(sec, name) {
    this.stop(0.05); const { ac, sc } = this, t = ac.currentTime, M = MOODS[name], n = ac.createBufferSource(), o = ac.createOscillator(), f = sc.F('bandpass', 350, 1.1), l = sc.F('lowpass', 900, 0.8), a = sc.G(0, this.tone), b = sc.G(0, this.tone);
    n.buffer = sc.buffer('mNoise'); n.loop = true; n.connect(f); f.connect(a); o.type = 'sawtooth'; o.connect(l); l.connect(b); f.frequency.setValueAtTime(350, t); f.frequency.exponentialRampToValueAtTime(5200, t + sec); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(1.9, t + sec);
    o.frequency.setValueAtTime(N(M.key + 12), t); o.frequency.exponentialRampToValueAtTime(N(M.key + 24), t + sec); b.gain.setValueAtTime(0.0001, t); b.gain.exponentialRampToValueAtTime(0.75, t + sec); n.start(t); o.start(t); this.rise = { n, o, a, b }; this.name = name; this.follow = 0.6;
  }
  _cut(tau) { const r = this.rise; if (!r) return; this.rise = null; const t = this.ac.currentTime; for (const g of [r.a, r.b]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, tau); } for (const s of [r.n, r.o]) s.stop(t + tau * 6); r.n.onended = () => { r.n.disconnect(); r.o.disconnect(); r.a.disconnect(); r.b.disconnect(); }; }
  go(name) { this._cut(0.02); this.M = MOODS[name]; this.name = name; this.on = true; this.beat = 0; this.pass = 0; this.hot = 0; this.fin = -1; this.up = 0; this.end = 0; this.t = this.ac.currentTime + 0.015; this.note('mCrash', this.t, 'drum', 0.5); }
  /** the flag: everything stops on one chord that rings out, quieter, because the car lifts off as well */
  finish(medal = 1, best = false) {
    if (!this.on) return this.stop(); this.on = false; this.fin = -1; this._drop(); const t = this.ac.currentTime + 0.01, M = this.M, k = M.key + this.up, q = 30 / M.bpm, L = FLAG[medal] ?? FLAG[1], far = L[L.length - 1][0] * q, dull = medal ? 1 : 0.65, chord = M.chord === 'mStab' ? 'mTambT' : M.chord, base = M.chord === 'mStab' ? 74 : 62;
    for (const [e, root, tones] of L) { const w = t + e * q, end = e * q === far; if (medal && (end || !e)) this.note('mCrash', w, 'drum', end ? 0.7 : 0.4); this.note('mKick', w, 'drum', dull); if (!end) this.note('mSnare', w, 'snare', 0.4); this.note(M.bass, w, 'bass', 0.9 * dull, semi(k + root - 38), end ? 1 : q * 1.8); for (const m of tones) this.note(chord, w, 'chord', 0.4 * dull, semi(near(k + root + 24 + m, 66) - base), end ? 0 : q * 1.8); }
    if (best) [7, 12, 16, 19].forEach((m, i) => this.note('mTamb', t + far + (i + 1) * q * 0.5, 'lead', 0.42, semi(k + 24 + m - 74))); this.end = 2.6 + far;
  }
  /** the last 300 m: two notes up at the next bar, and a roll on the snare that grows until the flag */
  final() { if (this.on && this.fin < 0) this.fin = 0; }
  stop(tau = 0.12) { this._cut(tau); if (this.on || this.live.length) { this.on = false; this._drop(tau); } this.end = 0; this.fin = -1; }
  /** what has not sounded yet is taken back; what sounds fades when tau is given */
  _drop(tau = 0) { const t = this.ac.currentTime; for (const q of this.live) try { if (q.t > t) q.s.stop(); else if (tau) { q.g.gain.setTargetAtTime(0, t, tau); q.s.stop(t + tau * 6); } } catch { /* already over */ } this.live.length = 0; }
  note(name, t, layer, gain, rate = 1, dur = 0) {
    const { ac, sc } = this, s = ac.createBufferSource(), g = ac.createGain(), q = { s, g, t }; s.buffer = sc.buffer(name); s.playbackRate.value = rate; g.gain.value = gain * MIX[layer]; s.connect(g); g.connect(this.layer[layer].g); s.start(t); if (dur) { g.gain.setTargetAtTime(0, t + dur, 0.02); s.stop(t + dur + 0.12); }
    this.live.push(q); s.onended = () => { s.disconnect(); g.disconnect(); const i = this.live.indexOf(q); if (i >= 0) this.live.splice(i, 1); };
  }
  /** everything that sounds within one beat */
  _beat(n, t) {
    const M = this.M, bars = M.form.length * 4, bar = floor(n / 4) % bars, pass = this.pass = floor(n / 4 / bars), b = n % 4, P = M.parts[M.form[bar >> 2]], q = 60 / M.bpm, s16 = q / 4, L = this.want, h = hash(bar * 7 + pass * 31 + 3), last = bar % 4 === 3, at = i => t + i * s16 + (i & 1 ? M.swing * s16 : 0);
    { const lift = (this.hot ? 2 : 0) + (this.fin >= 0 ? 2 : 0); if (b === 0 && lift > this.up) this.up = lift; } const c = P.c[bar % 4], root = parseInt(c, 10), tones = CH[c.at(-1)], key = M.key + this.up, v = (pat, i) => val(pat[b * 4 + i]), kick = M.kick[last ? 1 : 0], fill = last && b === 3 && (bar % 8 === 7 || h > 0.45), low = near(key + root, 38);
    if (this.fin >= 0) { const r = this.fin++, g = min(0.36, 0.10 + 0.026 * r); for (let i = 0; i < 4; i++) if (r > 3 || !(i & 1)) this.note('mSnare', at(i), 'snare', g * (i & 1 ? 0.65 : 1), semi(min(4, r * 0.25))); }
    if (b === 0 && bar % 4 === 0 && n) this.note('mCrash', t, 'drum', bar % 8 === 0 ? 0.42 : 0.26);
    for (let i = 0; i < 4; i++) {
      const w = at(i); let g;
      if ((g = v(kick, i)) && !(fill && i > 1)) this.note('mKick', w, 'drum', g); if ((g = v(M.hat, i))) this.note('mHat', w, 'drum', g * 0.3 * (0.85 + 0.3 * hash(n * 4 + i)));
      if (L.snare > 0.02) { if (fill) this.note(h > 0.75 ? 'mTom' : 'mSnare', w, 'snare', 0.4 + 0.13 * i, h > 0.75 ? semi(5 - 3 * i) : 1); else if ((g = v(M.snare[last ? 1 : 0], i))) { this.note('mSnare', w, 'snare', g * 0.62); if (g > 0.8 && M.bpm !== 140) this.note('mClap', w, 'snare', 0.4); } if ((g = v(M.open, i))) this.note('mOpen', w, 'snare', g * 0.3); }
      if (L.bass > 0.02 && (g = v(M.bassline[(bar >> 1) & 1], i))) { const o = (b * 4 + i) % 8 === 7 && h > 0.3 ? 12 : last && b === 3 && i > 1 ? 7 : 0; this.note(M.bass, w, 'bass', g * 0.7, semi(low + o - 38), s16 * (g > 0.8 ? 1.7 : 0.9)); }
      if (L.chord > 0.02) { if ((g = v(M.comp, i))) for (const x of tones) this.note(M.chord, w, 'chord', g * (M.arp ? 0.2 : 0.3), semi(near(key + root + x + 24, 63 + 3 * (bar & 1)) - 62)); if (M.arp) { const k = [0, 1, 2, 1, 2, 0, 2, 1][(b * 4 + i + floor(h * 4)) % 8]; this.note('mStab', w, 'chord', i & 1 ? 0.15 : 0.22, semi(near(key + root + tones[k] + 24, 69) + (h > 0.6 && i === 2 ? 12 : 0) - 62), s16 * 0.9); } }
      if (L.lead > 0.02 && !(i & 1)) { const k = (bar % 4) * 8 + b * 2 + (i >> 1), ch = P.l[k]; if (ch !== '.' && ch !== '-') { let len = 1; while (P.l[k + len] === '-') len++; const d = step(ch), sing = (e, g) => this.note(len > 2 ? M.long : M.lead, w, 'lead', g, semi(key + tune(e, root) - 74), min(len * s16 * 2, 0.9)); sing(d, 0.5); if (pass & 1) sing(max(0, d - 2), 0.22); } }
    }
  }
  /** o: {paused, speed, boost, drift, chain 0..1, loud 0..1 = how loud the car is, view, duck} */
  update(dt, o) {
    const { ac, sc } = this, now = ac.currentTime, off = !sc.musicVol || sc.radio > 0; if (this.end > 0) this.end = max(0, this.end - dt);
    const active = this.on || this.rise || this.end > 0; const goal = clamp((this.name === 'race' ? 0.13 : 0.2) + 0.6 * o.speed + 0.25 * o.boost + 0.12 * o.drift + 0.28 * o.chain + (this.hot ? 0.15 : 0) + (this.fin >= 0 ? 0.3 : 0)); this.heat += (goal - this.heat) * (1 - exp(-dt / (goal > this.heat ? 0.35 : 1.4)));
    const H = this.heat, ramp = (a, b) => clamp((H - a) / (b - a)), W0 = this.want = this.end > 0 && !this.on ? { drum: 1, snare: 1, bass: 1, chord: 1, lead: 1 } : { drum: 0.75 + 0.25 * ramp(0.1, 0.5), snare: ramp(0.2, 0.36), bass: 0.35 + 0.65 * ramp(0.12, 0.3), chord: ramp(0.3, 0.5), lead: ramp(0.44, 0.62) }; const slide = this.fin >= 0 ? clamp(o.slip ?? 0) : 0; W0.snare *= 1 - 0.55 * slide; /* the driver has to hear the tyres */ for (const k in W0) this.layer[k].k.set(W0[k]);
    this.follow += (0.45 + 0.55 * clamp(o.loud) - this.follow) * (1 - exp(-dt / 0.35)); const view = o.view === 'cockpit' ? 0.72 : o.view === 'hood' ? 0.85 : 1;
    this.lvl.set(!active || off ? 0 : sc.musicVol * LEVEL * (MOODS[this.name]?.level ?? 1) * (this.end > 0 && !this.on ? MOODS[this.name]?.flag ?? 1 : 1) * view * (1 - 0.25 * slide) * (o.paused ? 0.22 : this.follow) * (1 - 0.4 * o.duck), o.paused ? 0.1 : this.end > 0 ? 0.03 : 0.15); this.hz.set(o.paused ? 520 : 2600 + 13400 * clamp(H * 1.5));
    if (!this.on || off) { if (off && this.live.length) this._drop(0.05); if (this.on && off) this._skip(now); return; }
    this._skip(now); for (let k = 0; k < 2 && this.t < now + 0.34; k++) { this._beat(this.beat++, this.t); this.t += 60 / this.M.bpm; }
  }
  /** after a stall (or with the music switched off) the piece goes on where it would be now */
  _skip(now) { const q = 60 / this.M.bpm; if (this.t < now) { const n = Math.ceil((now - this.t) / q); this.t += n * q; this.beat += n; } }
  dispose() { try { this.stop(0.02); this.out.disconnect(); } catch { /* the context is gone */ } }
}
export const FORMS = MOODS;
