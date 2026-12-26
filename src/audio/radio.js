// Car radio: three original loops written as step patterns, rendered once to a buffer when a station is first tuned in.
// Melody strings: one character per 8th note, digits/letters = scale degree (0-9, a-e), '.' = rest, '-' = hold.
const SC = { dor: [0, 2, 3, 5, 7, 9, 10], min: [0, 2, 3, 5, 7, 8, 10], pen: [0, 3, 5, 7, 10], maj: [0, 2, 4, 5, 7, 9, 11] };
const deg = (sc, root, d) => root + sc[((d % sc.length) + sc.length) % sc.length] + 12 * Math.floor(d / sc.length), hz = m => 440 * 2 ** ((m - 69) / 12);

export const STATIONS = [
  { name: 'Škver FM', bpm: 102, root: 50, scale: SC.dor, bars: 32, bass: 'saw', lead: 'square', drums: 'four', pad: 0.055, leadGain: 0.05,
    chords: [0, 3, 6, 4, 0, 5, 3, 4], arp: [0, 2, 4, 7, 4, 2, 9, 4], arpGain: 0.028, arpFrom: 4,
    tune: { 8: '4---6-7-', 9: '9--7--4-', 10: '6---4-3-', 11: '1-------', 12: '4---6-7-', 13: 'b--9--7-', 14: '8-7-5-3-', 15: '4-------', 24: '7-7-9---', 25: '7-4-2---', 26: '3-5-6-8-', 27: '8---6---', 28: '7-7-9-b-', 29: '9---7-5-', 30: '3-4-5-6-', 31: '7-------' } },
  { name: 'Noćna riva', bpm: 68, root: 45, scale: SC.min, bars: 16, bass: 'sine', lead: 'sine', drums: 'soft', pad: 0.1, leadGain: 0.085,
    chords: [0, 5, 2, 6, 0, 3, 5, 4], arp: [0, 4, 7, 9, 11, 9, 7, 4], arpGain: 0.022, arpFrom: 0,
    tune: { 2: '9---b---', 3: '8-------', 5: '..7-9---', 6: 'c---b-9-', 7: '8-------', 10: '9-b-d---', 11: 'c---8---', 12: '7-------', 13: '..a-c-a-', 14: '9---7---', 15: '6-------' } },
  { name: 'Bura 8-bit', bpm: 138, root: 57, scale: SC.maj, bars: 32, bass: 'triangle', lead: 'pulse', drums: 'chip', pad: 0, leadGain: 0.055,
    chords: [0, 4, 5, 3, 0, 2, 3, 4], arp: [0, 2, 4, 7, 4, 2, 4, 7], arpGain: 0.024, arpFrom: 0,
    tune: { 4: '4.42.45.', 5: '6-4.1.2.', 6: '7.75.42.', 7: '3-5-7---', 8: '9.97.42.', 9: '6.8.b-8.', 10: '9-7.5.7.', 11: '8-------', 16: '0.2.4.7.', 17: '6.4.1---', 18: '2.4.7.9.', 19: '8.7.5---', 20: '4.7.9.b.', 21: '9.6.4---', 22: '5.3.5.7.', 23: '8---6-4-', 28: '9.97.42.', 29: '4.68.b.8', 30: 'a-9-7-5-', 31: '4---8---' } },
];

/** Renders one loop in slices of a few milliseconds, so tuning in never costs a frame. Returns {sr, L, R}. */
export async function renderStation(st, sr = 32000, alive = () => true) {
  const s8 = 30 / st.bpm, bar = s8 * 8, len = bar * st.bars, N = Math.floor(len * sr), M = N + Math.ceil(2.5 * sr), L = new Float32Array(M), Rr = new Float32Array(M), E = new Float32Array(M), { scale: sc, root } = st, jobs = [];
  let q = 12345; const rnd = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 2147483648 - 1; };
  const blep = (p, d) => p < d ? (p /= d, p + p - p * p - 1) : p > 1 - d ? (p = (p - 1) / d, p * p + p + p + 1) : 0;   // band-limits saw and pulse edges
  const memo = new Map(), mix = (d, a, gl, gr, es) => { const n = Math.min(d.length, M - a); for (let i = 0; i < n; i++) { const v = d[i]; L[a + i] += v * gl; Rr[a + i] += v * gr; } if (es) for (let i = 0; i < n; i++) E[a + i] += d[i] * es; };   // patterns repeat: every distinct note is computed once
  const note = (type, m, t, d, g, { cut = 0, pan = 0, echoed = false, att = 0.006, rel = 0.05, det = 0, sweep = 0 } = {}) => jobs.push(() => {
    const dp = hz(m + det / 100) / sr, a = Math.floor(t * sr), n = Math.floor((d + rel * 7) * sr), w = type === 'pulse' ? 0.25 : 0.5, gl = g * Math.cos((pan + 1) * Math.PI / 4), gr = g * Math.sin((pan + 1) * Math.PI / 4), es = g * 0.32, kd = 1 - Math.exp(-1 / (d * 0.5 * sr)), kr = 1 - Math.exp(-1 / (rel * sr)), ks = Math.exp(-1 / (0.09 * sr)), nA = att * sr, nD = d * sr, key = [type, m, d, cut, att, rel, det, sweep].join(); if (memo.has(key)) return mix(memo.get(key), a, gl, gr, echoed ? es : 0); const o = new Float32Array(n); memo.set(key, o); let p = rnd() * 0.5 + 0.5, e = 0, sw = sweep, z = 0, y = 0;
    for (let i = 0; i < n; i++) {
      p += dp; if (p >= 1) p -= 1; let v; if (type === 'sine') v = Math.sin(6.2831853 * p); else if (type === 'triangle') v = 1 - 4 * Math.abs(p - 0.5); else if (type === 'saw') v = 2 * p - 1 - blep(p, dp); else { let h = p + 1 - w; if (h >= 1) h -= 1; v = (p < w ? 1 : -1) + blep(p, dp) - blep(h, dp) + 1 - 2 * w; v *= 0.8; }
      if (i < nA) e = i / nA; else if (i < nD) e += (0.65 - e) * kd; else e -= e * kr;
      if (cut) { sw *= ks; const k = Math.min(0.9, 6.2831853 * cut * (1 + sw) / sr); z += (v - z) * k; y += (z - y) * k; v = y; }
      o[i] = v * e;
    } mix(o, a, gl, gr, echoed ? es : 0); });
  const hit = (t, g, type, f, dec) => jobs.push(() => { const a = Math.floor(t * sr), n = Math.min(M - a, Math.floor(dec * 7 * sr)), k = 1 - Math.exp(-6.2831853 * Math.min(f, sr * 0.4) / sr), kl = 1 - Math.exp(-6.2831853 * f * 1.6 / sr), de = Math.exp(-1 / (dec * sr)); let z = 0, y = 0, e = g; for (let i = 0; i < n; i++) { const x = rnd(); z += (x - z) * k; let v = x - z; if (type === 'bandpass') { y += (v - y) * kl; v = y * 1.6; } v *= e * Math.min(1, i / 20); e *= de; L[a + i] += v; Rr[a + i] += v; } });
  const kick = (t, g) => jobs.push(() => { const a = Math.floor(t * sr), n = Math.min(M - a, Math.floor(0.5 * sr)); let p = 0; for (let i = 0; i < n; i++) { const u = i / sr; p += (46 + 104 * Math.exp(-u / 0.028)) / sr; const v = Math.sin(6.2831853 * p) * g * Math.min(1, u / 0.002) * Math.exp(-Math.max(0, u - 0.03) / 0.075) * Math.min(1, (n - i) / 200); L[a + i] += v; Rr[a + i] += v; } });
  for (let b = 0; b < st.bars; b++) {
    const t0 = b * bar, c = st.chords[b % st.chords.length], full = b >= st.arpFrom, brk = b % 16 === 15;
    if (st.pad) for (const [k, d] of [0, 2, 4, 6].entries()) for (const s of [-1, 1]) note('saw', deg(sc, root + 12, c + d), t0, bar * 0.96, st.pad * 0.42, { cut: st.drums === 'soft' ? 700 : 1100, att: 0.35, rel: 0.3, det: s * 7, pan: s * (0.25 + 0.12 * k), echoed: k === 3 });
    for (let i = 0; i < 8; i++) {
      const t = t0 + i * s8;
      if (st.drums === 'soft') { if (i === 0 || i === 5) note(st.bass, deg(sc, root - 12, c), t, s8 * (i ? 2.6 : 4.4), 0.2, { rel: 0.12, att: 0.02 }); }
      else note(st.bass, deg(sc, root - 12, c + (i === 7 ? 4 : 0)) + (i % 2 && st.drums === 'four' ? 12 : 0), t, s8 * 0.72, st.bass === 'triangle' ? 0.2 : 0.12, { cut: st.bass === 'saw' ? 380 : 0, sweep: 2.4 });
      if (full) for (let j = 0; j < (st.drums === 'soft' ? 1 : 2); j++) { const k = (i * (st.drums === 'soft' ? 1 : 2) + j) % 8; note(st.lead === 'sine' ? 'triangle' : 'pulse', deg(sc, root + 12, c + st.arp[(k + (b % 4 === 3 ? 3 : 0)) % 8]), t + j * s8 / 2, s8 * 0.3, st.arpGain, { pan: k % 2 ? 0.45 : -0.45, echoed: true, cut: 2600 }); }
      if (st.drums === 'four') { if (i % 2 === 0 && !brk) kick(t, 0.42); if (i === 2 || i === 6) { hit(t, 0.17, 'bandpass', 1700, 0.045); hit(t, 0.09, 'highpass', 4200, 0.06); } if (i % 2) hit(t, 0.055, 'highpass', 7600, 0.018); else if (full) hit(t + s8 / 2, 0.022, 'highpass', 8200, 0.01); }
      if (st.drums === 'soft') { if (i === 0) kick(t, 0.24); if (i === 4) hit(t, 0.045, 'bandpass', 1900, 0.06); if (i % 2) hit(t, 0.014, 'highpass', 7500, 0.03); }
      if (st.drums === 'chip') { if ((i === 0 || i === 3 || i === 4) && !brk) kick(t, 0.33); if (i === 2 || i === 6 || (brk && i > 3)) hit(t, 0.13, 'highpass', 1500, 0.035); hit(t, 0.03, 'highpass', 6500, 0.01); }
    }
    const m = st.tune[b]; if (m) for (let i = 0; i < 8; i++) { const ch = m[i]; if (ch === '.' || ch === '-') continue; let h = 1; while (m[i + h] === '-') h++; note(st.lead, deg(sc, root + 12, parseInt(ch, 16)), t0 + i * s8, s8 * h * 0.92, st.leadGain, { echoed: true, cut: st.lead === 'sine' ? 0 : 3200, att: 0.012, rel: 0.09 }); }
  }
  let t0 = performance.now(); const breathe = () => new Promise(r => setTimeout(r));
  for (const j of jobs) { j(); if (performance.now() - t0 > 5) { await breathe(); if (!alive()) return null; t0 = performance.now(); } }
  const D = Math.floor(s8 * 1.5 * sr), kf = 1 - Math.exp(-6.2831853 * 2400 / sr); let z = 0; for (let i = D; i < M; i++) { z += (E[i - D] - z) * kf; E[i] += z * 0.38; L[i] += z; Rr[i] += z; if (i % 65536 === 0) await breathe(); }   // dotted-eighth echo
  let pk = 1e-9; for (const d of [L, Rr]) { for (let i = N; i < M; i++) d[i - N] += d[i]; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(d[i])); await breathe(); }   // tail wraps to the start of the loop
  for (const d of [L, Rr]) for (let i = 0; i < N; i++) d[i] *= 0.8 / pk; return { sr, L: L.subarray(0, N), R: Rr.subarray(0, N) };
}
