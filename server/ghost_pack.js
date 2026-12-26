// One run as a small binary ghost for the online lists (docs/ONLINE.md): pack, unpack, check. No imports, no DOM: the server uses a copy of this file.
// 'UJG1', little endian: 4 letters · u8 poses per second · u8 kind (0 race, 1 drift) · u16 number of poses · u32 time in ms · u32 points · u32 length of one lap in cm · 3 letters circuit · u8 number of splits
// then u32 ms per split (the last one is the finish), then the first pose as i32 x y z (5 cm) and heading (half degrees), then per further pose one byte of flags and four zigzag varints: how much the step in x y z heading differs from the step before.
/** name of the rules a time was driven by. Raise it when the car, the clock or the circuits change so much that times no longer compare */
export const RULESET = 'real4', DRIFT_RULES = 'drift4'; // races, drift: each keeps its lists when only the other one changes
export const rulesOf = track => String(track)[0] === 'd' ? DRIFT_RULES : RULESET;
export const LIMIT = 32768;                       // bytes, longer ones are refused
const HEAD = 24, MOST = 9100, zig = n => n >= 0 ? n * 2 : -n * 2 - 1, zag = n => n & 1 ? -(n + 1) / 2 : n / 2;

/** run = what Recorder.finish() returns; kind 'race' or 'drift'. Uint8Array */
export function pack(run, kind) {
  const P = run.p, n = Math.floor(P.length / 5), ms = Math.round(run.t * 1000), s = (run.s ?? []).map(t => Math.round(t * 1000)); if (s.length) s[s.length - 1] = ms; const out = new Uint8Array(HEAD + s.length * 4 + 16 + n * 21), D = new DataView(out.buffer); let o = HEAD;
  for (let i = 0; i < 4; i++) out[i] = 'UJG1'.charCodeAt(i); out[4] = run.hz || 10; out[5] = kind === 'drift' ? 1 : 0; D.setUint16(6, n, true); D.setUint32(8, ms, true); D.setUint32(12, kind === 'drift' ? Math.max(0, Math.round(run.score || 0)) : 0, true); D.setUint32(16, Math.round(run.len * 100), true); for (let i = 0; i < 3; i++) out[20 + i] = run.id.charCodeAt(i); out[23] = s.length;
  for (const t of s) { D.setUint32(o, t, true); o += 4; } for (let k = 0; k < 4; k++) { D.setInt32(o, P[k], true); o += 4; }
  const was = [0, 0, 0, 0]; for (let i = 1; i < n; i++) { out[o++] = P[i * 5 + 4] & 7; for (let k = 0; k < 4; k++) { const d = P[i * 5 + k]; let z = zig(d - was[k]); was[k] = d; while (z > 127) { out[o++] = z % 128 + 128; z = Math.floor(z / 128); } out[o++] = z; } }
  return out.slice(0, o);
}

/** the run again, as ghost2.js wants it (without `rev`), or null: these bytes come from strangers, so no length in them is believed */
export function unpack(bytes) {
  try {
    if (!(bytes instanceof Uint8Array) || bytes.length < HEAD + 16 || bytes.length > LIMIT) return null; const D = new DataView(bytes.buffer, bytes.byteOffset, bytes.length); for (let i = 0; i < 4; i++) if (bytes[i] !== 'UJG1'.charCodeAt(i)) return null;
    const hz = bytes[4], kind = bytes[5], n = D.getUint16(6, true), ns = bytes[23], id = String.fromCharCode(bytes[20], bytes[21], bytes[22]); if (hz !== 10 || kind > 1 || n < 11 || n > MOST || !ns || ns > 120 || !/^[rd]\d\d$/.test(id) || (id[0] === 'd') !== (kind === 1) || HEAD + ns * 4 + 16 + (n - 1) * 5 > bytes.length) return null;
    const t = D.getUint32(8, true) / 1000, s = [], p = new Array(n * 5), was = [0, 0, 0, 0], at = [0, 0, 0, 0]; let o = HEAD; for (let i = 0; i < ns; i++) { s.push(D.getUint32(o, true) / 1000); o += 4; } for (let k = 0; k < 4; k++) { p[k] = at[k] = D.getInt32(o, true); if (Math.abs(at[k]) > 1e6) return null; o += 4; } p[4] = 0;
    for (let i = 1; i < n; i++) { if (o >= bytes.length) return null; const f = bytes[o++]; if (f > 7) return null; /* one run, one file: nothing that would be ignored */ p[i * 5 + 4] = f; for (let k = 0; k < 4; k++) { let z = 0, m = 1, b; do { if (o >= bytes.length || m > 268435456) return null; b = bytes[o++]; z += (b & 127) * m; m *= 128; } while (b & 128); if (!b && m > 128) return null; /* longer than needed */ was[k] += zag(z); at[k] += was[k]; if (Math.abs(at[k]) > 1e6) return null; p[i * 5 + k] = was[k]; } }
    if (o !== bytes.length) return null; return { v: 2, hz, id, kind: kind ? 'drift' : 'race', len: D.getUint32(16, true) / 100, t, score: D.getUint32(12, true), s, p };
  } catch { return null; }
}

/** track = one entry of server/tracks.json {kind, laps, len, start, gates, floor, sect, cap, vmax}; value = ms in races, points in drift; splits = ms. null when the ghost fits, else one short word. It finds invented numbers, not a careful forgery */
export function check(bytes, track, value, splits) {
  const g = unpack(bytes); if (!g) return 'format'; if (g.kind !== track.kind) return 'kind'; if (Math.abs(g.len - track.len) > track.len * 0.01) return 'length';
  const ms = g.s.map(t => Math.round(t * 1000)), T = Math.round(g.t * 1000), want = track.gates.length * (track.laps || 1); if (track.kind === 'race' ? value !== T : value !== g.score) return 'value'; if (ms.length !== want || ms[want - 1] !== T || !Array.isArray(splits) || splits.length !== want || splits.some((q, i) => q !== ms[i])) return 'splits';
  if (T < track.floor || (track.cap && value > track.cap)) return 'floor'; for (let i = 0, was = 0; i < want; i++) { if (ms[i] <= was || (track.sect && ms[i] - was < track.sect[i])) return 'sector'; was = ms[i]; }
  const n = g.p.length / 5; if (Math.abs(n - (g.t * g.hz + 4)) > 3) return 'poses'; const X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n); let x = 0, y = 0, z = 0, was = 0; const most = (track.vmax || 80) / g.hz;
  for (let i = 0; i < n; i++) { const dx = g.p[i * 5] / 20, dy = g.p[i * 5 + 1] / 20, dz = g.p[i * 5 + 2] / 20; x += dx; y += dy; z += dz; X[i] = x; Y[i] = y; Z[i] = z; if (i) { const d = Math.hypot(dx, dz); if (d > most + 0.3 || Math.abs(dy) > 4) return 'speed'; if (d > was + 0.6) return 'jump'; was = d; } } // 0.6 m more per tenth is 60 m/s2, far above any car
  const st = track.start; if (Math.hypot(X[0] - st.x, Z[0] - st.z) > 4 || Math.abs(Y[0] - st.y) > 3) return 'start';
  for (let k = 0; k < want; k++) { const q = track.gates[k % track.gates.length], u = Math.min(n - 1.001, ms[k] / 1000 * g.hz), i = u | 0, f = u - i, dx = X[i] + (X[i + 1] - X[i]) * f - q.x, dz = Z[i] + (Z[i + 1] - Z[i]) * f - q.z, dy = Y[i] - q.y; if (Math.abs(dx * q.hx + dz * q.hz) > 3 || Math.abs(dx * q.hz - dz * q.hx) > q.w / 2 + 3 || Math.abs(dy) > 5) return 'gate'; }
  return null;
}
