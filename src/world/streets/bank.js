// No slabs and no asphalt on a slope: pavements, squares, yards and car parks end where the ground gets steep, from there on it is a bank of grass or rock.
// Only the drawing changes. Height, surface label, grip and solids stay as they are. A pavement may climb as much as the street beside it.
import { normalAt } from './normal.js';
import { WAYS, LINES } from './ways.js';
import { WALKS } from './walks.js';
const WALK = 0.18, YARD = 0.25, MORE = 0.06, MOST = 0.3; // limits, our own choice: across a pavement 18 %, a yard 25 %, or the climb of the street beside it plus 6 %
const LIMIT = { sidewalk: WALK, pedestrian: WALK, steps: WALK, paved: YARD, parking: YARD }, SMALL = 6, ISLET = 5;
/** the rule for the whole map, or only around the three wall steps of core/ground.js (Kamova with XIII. divizije, Vevčevski prolaz): [x0, x1, z0, z1] */
const EVERYWHERE = true, PLACES = [[925, 1022, 335, 388], [1142, 1206, 484, 548]];
export const sloping = (x, z) => EVERYWHERE || PLACES.some(q => x > q[0] && x < q[1] && z > q[2] && z < q[3]);
/** asphalt although it slopes: Trg braće Mažuranića (ground.js carPark) */
const KEEP = [[854, 890, 110, 146]];

export class Banks {
  constructor(G, city) {
    const m = G.meta, W = this.W = Math.round((m.nx - 1) * m.cell) + 1, H = this.H = Math.round((m.nz - 1) * m.cell) + 1, climb = new Float32Array(W * H), kind = new Uint8Array(W * H), names = Object.keys(LIMIT), g = new Float32Array(W * H); this.x0 = m.x0; this.z0 = m.z0;
    for (const e of city.edges) { // how steep the streets and paths are, over 10 m
      if (e.layer && !e.flat || e.cls === 'steps') continue; const P = e.pts, cum = [0]; for (let k = 1; k < P.length; k++) cum.push(cum[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][2] - P[k - 1][2])); const len = cum[cum.length - 1], y = s => { let k = 1; while (k < P.length - 1 && cum[k] < s) k++; const t = Math.min(1, Math.max(0, (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1))); return [P[k - 1][0] + (P[k][0] - P[k - 1][0]) * t, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t, P[k - 1][2] + (P[k][2] - P[k - 1][2]) * t]; };
      const R = e.w / 2 + (['footway', 'path', 'cycleway', 'pedestrian', 'track'].includes(e.cls) ? 1.5 : 6); if (len < 4) continue;
      for (let s = 0; s <= len; s += 2) { const p = y(s), a = Math.max(0, s - 5), b = Math.min(len, s + 5), c = Math.min(MOST, Math.abs(y(b)[1] - y(a)[1]) / (b - a)); if (c < 0.05) continue; for (let j = Math.max(0, Math.ceil(p[2] - m.z0 - R)); j <= Math.min(H - 1, p[2] - m.z0 + R); j++) for (let i = Math.max(0, Math.ceil(p[0] - m.x0 - R)); i <= Math.min(W - 1, p[0] - m.x0 + R); i++) if (Math.hypot(i + m.x0 - p[0], j + m.z0 - p[2]) <= R && climb[j * W + i] < c) climb[j * W + i] = c; }
    }
    const one = (y, p, q) => { const a = p - y, b = y - q; return (Math.abs(a - b) > 0.6 ? (Math.abs(a) < Math.abs(b) ? a : b) / 0.75 : (p - q) / 1.5); }; // beside a wall the side without the step counts
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = m.x0 + i, z = m.z0 + j, y = G.heightAt(x, z), q = j * W + i; g[q] = Math.hypot(one(y, G.heightAt(x + 0.75, z), G.heightAt(x - 0.75, z)), one(y, G.heightAt(x, z + 0.75), G.heightAt(x, z - 0.75))); kind[q] = names.indexOf(G.surfaceAt(x, z)) + 1; }
    const F = this.F = new Float32Array(W * H), w = [1, 2, 1]; for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { let s = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) s += Math.min(1.5, g[(j + v) * W + i + u]) * w[u + 1] * w[v + 1]; const q = j * W + i, k = kind[q]; F[q] = s / 16 - Math.max(k ? LIMIT[names[k - 1]] : YARD, climb[q] + MORE); }
    for (const [a, b, c, d] of KEEP) for (let j = Math.floor(c - m.z0); j <= d - m.z0; j++) for (let i = Math.floor(a - m.x0); i <= b - m.x0; i++) F[j * W + i] = -0.1;
    if (!EVERYWHERE) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (!sloping(m.x0 + i, m.z0 + j)) F[j * W + i] = -0.1;
    const safe = new Uint8Array(W * H), lane = (ax, az, dx, dz, len, w, skip = null) => { // paving stays on it, however steep
      const x0 = Math.min(ax, ax + dx * len) - w - 2, x1 = Math.max(ax, ax + dx * len) + w + 2, z0 = Math.min(az, az + dz * len) - w - 2, z1 = Math.max(az, az + dz * len) + w + 2;
      for (let j = Math.max(1, Math.ceil(z0 - m.z0)); j <= Math.min(H - 2, z1 - m.z0); j++) for (let i = Math.max(1, Math.ceil(x0 - m.x0)); i <= Math.min(W - 2, x1 - m.x0); i++) { const px = i + m.x0 - ax, pz = j + m.z0 - az, s = px * dx + pz * dz, a = Math.abs(px * dz - pz * dx); if (s < -1.5 || s > len + 1 || a > w + 1.5) continue; if (skip && skip(i + m.x0, j + m.z0)) continue; const q = j * W + i, v = Math.max(-0.25, (a - w) * 0.25); if (v < F[q]) F[q] = v; if (a < w) safe[q] = 1; }
    };
    for (let k = 0; k < LINES.length; k += 2) { const R = 2.4, u = LINES[k] - m.x0, v = LINES[k + 1] - m.z0; for (let j = Math.max(1, Math.ceil(v - R - 1.5)); j <= Math.min(H - 2, v + R + 1.5); j++) for (let i = Math.max(1, Math.ceil(u - R - 1.5)); i <= Math.min(W - 2, u + R + 1.5); i++) { const a = Math.hypot(i - u, j - v) - R; if (a > 1.5) continue; const q = j * W + i; F[q] = Math.min(F[q], Math.max(-0.25, a * 0.25)); if (a < 0) safe[q] = 1; } }
    for (let k = 0; k < WAYS.length; k += 6) lane(WAYS[k], WAYS[k + 1], WAYS[k + 2], WAYS[k + 3], WAYS[k + 5], WAYS[k + 4]);
    for (let k = 0; k < WALKS.length; k += 5) lane(WALKS[k], WALKS[k + 1], WALKS[k + 2], WALKS[k + 3], WALKS[k + 4], 1.1); // a mapped pavement is no bank of grass
    lane(-168.13, -115.3, 0.555, -0.832, 31, 2.4); // Dolac: the way up between the palace and the house at the back stays paved (yards.js)
    lane(-202.5, -241.4, 0.935, 0.355, 21.4, 3.2); // q05: asphalt up to the retaining wall, no lawn there (compare_q.md)
    lane(-268, -219.2, 0.970, -0.2425, 20.6, 2.6); // q04: the way in to the doors of the garage of Zagrad
    { const flights = city.edges.filter(e => e.cls === 'steps').map(e => e.pts), onSteps = (x, z) => flights.some(P => { for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], dx = b[0] - a[0], dz = b[2] - a[2], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) < 1.8) return true; } return false; });
      for (const e of city.edges) if ((e.cls === 'footway' || e.cls === 'path') && !e.layer) for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], b = e.pts[k], L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L > 0.05) lane(a[0], a[2], (b[0] - a[0]) / L, (b[2] - a[2]) / L, L, 0.95, onSteps); } }
    // A way to a door has straight edges: where most of the ground beside it is a bank, the level specks along it do not stay paved (they grew on it like lumps). The level pavement at its end keeps its slabs.
    const keep = new Uint8Array(W * H); /* beside a door path: no speck, the wild ground next to it goes on */ { const walk = names.indexOf('sidewalk') + 1; for (let k = 0; k < WAYS.length; k += 6) { const [ax, az, dx, dz, w, len] = WAYS.slice(k, k + 6); for (const g of [-1, 1]) { let up = 0, n = 0; const at = (s, a) => Math.round(az + dz * s - dx * g * a - m.z0) * W + Math.round(ax + dx * s + dz * g * a - m.x0);
      for (let s = 0.5; s < len; s += 0.5) for (const a of [w + 1, w + 1.8, w + 2.6]) { const q = at(s, a); if (!kind[q] || kind[q] === walk && F[q] < -0.03 || safe[q]) continue; n++; if (F[q] > 0) up++; } if (!n || up < n * 0.5) continue;
      const x0 = Math.min(ax, ax + dx * len) - w - 4, x1 = Math.max(ax, ax + dx * len) + w + 4, z0 = Math.min(az, az + dz * len) - w - 4, z1 = Math.max(az, az + dz * len) + w + 4;
      for (let j = Math.max(1, Math.ceil(z0 - m.z0)); j <= Math.min(H - 2, z1 - m.z0); j++) for (let i = Math.max(1, Math.ceil(x0 - m.x0)); i <= Math.min(W - 2, x1 - m.x0); i++) { const px = i + m.x0 - ax, pz = j + m.z0 - az, s = px * dx + pz * dz, a = (px * dz - pz * dx) * g, q = j * W + i; if (s < 0 || s > len || a <= w || a > w + 3 || !kind[q] || kind[q] === walk && F[q] < -0.03 || safe[q]) continue; F[q] = Math.max(F[q], Math.min(0.375, (a - w) * 0.25)); if (F[q] > 0) keep[q] = 1; } } } }
    const seen = new Uint8Array(W * H), clean = (up, most, put) => { seen.fill(0); for (let q0 = W; q0 < W * (H - 1); q0++) { if (seen[q0] || !kind[q0] || (F[q0] > 0) !== up) continue; const L = [q0]; seen[q0] = 1; let edge = up; for (let n = 0; n < L.length; n++) for (const d of [1, -1, W, -W]) { const r = L[n] + d; if (r < W || r >= W * (H - 1) || seen[r]) continue; if (!kind[r]) continue; if ((F[r] > 0) === up) { seen[r] = 1; L.push(r); } else edge = true; } if (L.length < most && edge && !(up && L.some(q => keep[q]))) for (const q of L) if (!safe[q]) F[q] = put; } };
    clean(true, SMALL, -0.02); clean(false, ISLET, 0.02); // no specks of grass in a pavement, no single slabs on a bank
  }
  /** > 0: bank */
  at(x, z) { const u = Math.min(this.W - 1.001, Math.max(0, x - this.x0)), v = Math.min(this.H - 1.001, Math.max(0, z - this.z0)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * this.W + i, F = this.F; return (F[k] * (1 - a) + F[k + 1] * a) * (1 - b) + (F[k + this.W] * (1 - a) + F[k + this.W + 1] * a) * b; }
}

/** clip [x, y, z, f] at f = 0, the same numbers from both sides of an edge */
function part(P, keep) { const out = []; let p = P[P.length - 1]; for (const q of P) { if (p[3] * keep > 0 && q[3] * keep < 0 || p[3] * keep < 0 && q[3] * keep > 0) { const s = p[0] < q[0] || (p[0] === q[0] && p[2] < q[2]), a = s ? p : q, b = s ? q : p, t = a[3] / (a[3] - b[3]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 0]); } if (q[3] * keep >= 0) out.push(q); p = q; } return out; }

/** r08, bed behind the wall above Trinajstićeva: the terrain model falls steeply through the wall there and gave the level bed the normal of a cliff, narrow pieces of it were drawn as pale rock. Only the normal is held, not the height. */
const calm = (n, x, z) => { if (n[1] >= 0.9 || Math.hypot(x - 72.5, z + 242.5) > 9) return n; const k = Math.sqrt((1 - 0.81) / Math.max(1e-6, n[0] * n[0] + n[2] * n[2])); return [n[0] * k, 0.9, n[2] * k]; };
/** Takes the finished paving (soup key 'paving') and the asphalt of yards and car parks (codes 1, 2) apart. Runs after the terraces, before anything lies on the ground. */
export function bankPaving(ctx, S, banks) {
  const G = ctx.ground; let m2 = 0;
  for (const [name, s] of [...S.map]) {
    const [key, ti, tj] = name.split('|'); if (key !== 'paving' && key !== 'asphalt' || !s.m) continue;
    const F = new Float32Array(s.n), mine = i => key === 'paving' || s.U[i * 2] === 1 || s.U[i * 2] === 2; let any = false; for (let i = 0; i < s.n; i++) { F[i] = mine(i) ? banks.at(s.P[i * 3], s.P[i * 3 + 2]) : -1; if (F[i] > 0) any = true; } if (!any) continue;
    S.map.delete(name); const flat = S.get(key, ti, tj), so = S.get('soft', ti, tj), re = new Int32Array(s.n).fill(-1), sv = new Map();
    const copy = (i, x = s.P[i * 3], y = s.P[i * 3 + 1], z = s.P[i * 3 + 2], n = [s.N[i * 4] / 32767, s.N[i * 4 + 1] / 32767, s.N[i * 4 + 2] / 32767]) => flat.vert(x, y, z, ...n, s.U[i * 2], s.U[i * 2 + 1], s.C[i * 4] / 255, s.C[i * 4 + 1] / 255, s.C[i * 4 + 2] / 255, s.C[i * 4 + 3] / 255), old = i => re[i] >= 0 ? re[i] : re[i] = copy(i);
    const soil = p => { const k = p[0] + ',' + p[1] + ',' + p[2]; let v = sv.get(k); if (v === undefined) sv.set(k, v = so.vert(p[0], p[1], p[2], ...calm(normalAt(G, p[0], p[2]), p[0], p[2]), 1, 0, 0, 0.5, 0, 1)); return v; };
    for (let t = 0; t < s.m; t += 3) {
      const I = [s.I[t], s.I[t + 1], s.I[t + 2]], f = I.map(i => F[i]); if (f[0] <= 0 && f[1] <= 0 && f[2] <= 0) { flat.tri(...I.map(old)); continue; }
      const T = I.map((i, k) => [s.P[i * 3], s.P[i * 3 + 1], s.P[i * 3 + 2], f[k]]); if (key === 'asphalt' && G.surfaceAt((T[0][0] + T[1][0] + T[2][0]) / 3, (T[0][2] + T[1][2] + T[2][2]) / 3) === null) { flat.tri(...I.map(old)); continue; } // the floor under a house
      const lo = part(T, -1), hi = part(T, 1); if (lo.length > 2) { const v = lo.map(p => { const k = T.indexOf(p); return k >= 0 ? old(I[k]) : copy(I[0], p[0], p[1], p[2], key === 'paving' ? normalAt(G, p[0], p[2]) : undefined); }); for (let i = 1; i < v.length - 1; i++) flat.tri(v[0], v[i], v[i + 1]); }
      if (hi.length > 2) { const v = hi.map(soil); for (let i = 1; i < v.length - 1; i++) { so.tri(v[0], v[i], v[i + 1]); const [a, b, c] = [hi[0], hi[i], hi[i + 1]]; m2 += Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2; } }
    }
  }
  return Math.round(m2);
}
