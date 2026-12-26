// Is a recorded run a copy of another one? The best runs are public, so somebody can send one again with a millisecond less.
import { pack, unpack } from './ghost_pack.js';
/** SIDE = metres beside the other line, PACE = share by which the pace may differ over one second, SHARE = of all poses that agree in both: more than this is a copy. Measured: simple copies reach 0.99 and more; 84 clean runs of seven driver settings came to 0.65 against Nevia's. Everybody aims at the line that the game draws, so good drivers are alike: a lower border would refuse the best of them first */
export const SIDE = 0.15, PACE = 0.02, SHARE = 0.95;
const SPAN = 10, STILL = 0.2; // poses in one second; metres: a pose nearer than this to the one before is left out, so standing still neither counts nor hides a copy. Well below the pace of a slow drift (0.5 per pose), or a few centimetres decide which poses stay

/** true when these bytes are exactly what pack() writes: no ignored bits, no numbers written longer than needed, so one run has one form */
export function exact(bytes, kind) { const g = unpack(bytes); return !!g && Buffer.compare(pack(g, kind), bytes) === 0; }
/** the way of a run in metres, from the first gate on: with full throttle and no steering everybody drives the same metres before it. Pauses are taken out: poses on one spot have no order, and the following below would lose its place there */
export function wayOf(bytes) {
  const g = unpack(bytes); if (!g) return null; const N = g.p.length / 5, from = Math.min(N - 1, Math.ceil(g.s[0] * g.hz)), x = new Float32Array(N - from), z = new Float32Array(N - from); let X = 0, Z = 0, n = 0; for (let i = 0; i < N; i++) { X += g.p[i * 5]; Z += g.p[i * 5 + 2]; const a = X / 20, b = Z / 20; if (i >= from && (!n || (a - x[n - 1]) ** 2 + (b - z[n - 1]) ** 2 >= STILL * STILL)) { x[n] = a; z[n++] = b; } } return { x: x.slice(0, n), z: z.slice(0, n), n };
}
/** share of the moving poses of A that lie on the line of B and are driven at the same pace; 0 as soon as it cannot reach `limit` any more. A constant delay or a run that is slower or faster by the same share all the way does not hide a copy */
export function likeness(A, B, limit = SHARE) {
  if (A.n < 3 * SPAN || B.n < 3 * SPAN) return 0; const n = A.n, at = new Float32Array(n).fill(NaN), side = new Float32Array(n).fill(1e9), go = new Uint8Array(n); let all = 0, off = 0, j = 0, best = 0, bu = 0, lost = false;
  for (let i = 0; i + SPAN < n; i++) if ((A.x[i + 1] - A.x[i]) ** 2 + (A.z[i + 1] - A.z[i]) ** 2 >= STILL * STILL) { go[i] = 1; all++; } if (all < SPAN) return 0;
  const see = (i, a, b) => { const px = A.x[i], pz = A.z[i]; for (let k = Math.max(0, a), e = Math.min(B.n - 1, b); k < e; k++) { const x = B.x[k], z = B.z[k], ex = B.x[k + 1] - x, ez = B.z[k + 1] - z, q = ex * ex + ez * ez, dx = px - x, dz = pz - z, f = q > 0 ? Math.min(1, Math.max(0, (dx * ex + dz * ez) / q)) : 0, d = (dx - ex * f) ** 2 + (dz - ez * f) ** 2; if (d < best) { best = d; bu = k + f; } } };
  for (let i = 0; i < n; i++) { // the place of every pose on the other line, followed from pose to pose, so that laps and bridges do not mix
    if (!lost || i % SPAN === 0) { best = 1e9; bu = j; see(i, j - 2, j + 4); if (bu > j + 3) see(i, j + 4, j + 12); if (best > 25 && i % SPAN === 0) see(i, j - 30, j + 80); /* lost: a wide look once a second is enough and stays cheap */ lost = best > 25; if (!lost) { at[i] = bu; side[i] = Math.sqrt(best); j = Math.floor(bu); } }
    if (go[i] && !(side[i] < SIDE) && ++off >= all * (1 - limit)) return 0;
  }
  const R = new Float32Array(n); let m = 0; for (let i = 0; i + SPAN < n; i++) { const r = (at[i + SPAN] - at[i]) / SPAN; if (r === r) R[m++] = r; } if (m < SPAN) return 0; const rate = R.subarray(0, m).sort()[m >> 1];
  let same = 0; for (let i = 0; i + SPAN < n; i++) if (go[i] && side[i] < SIDE && Math.abs((at[i + SPAN] - at[i]) / SPAN - rate) < PACE * rate) same++; return same / all;
}
export const isCopy = (A, B, limit = SHARE) => likeness(A, B, limit) > limit;
