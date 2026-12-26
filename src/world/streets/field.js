// Road field: what the asphalt shader needs to know about the street under a pixel. Plain JS, made by tools/bake_streets.mjs (or by the game when there is no bake).
// lane map, 1 texel per metre, RGBA: R sideways offset from a lane centre ((d + 12) / 24), G lane width / 6 m, B how far to trust both (0 in junctions; 243 = yes, 255 = yes and a busy street with four lanes or more), A distance to the kerb / 4 m
// state map, 1 texel per 2 m, RGBA: R age (0 fresh black .. 1 old and bleached), G cracking, B oil and rubber (stops, junction mouths), A low ground where water collects
import { hash2 } from './hash.js';
export const LANE_SCALE = 1, STATE_SCALE = 0.5;
const st = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const laneOf = e => { const n = Math.max(1, e.lanes ?? 1); if (e.one) return { n, lw: e.w / n }; let F = e.lanesF, B = e.lanesB; if (!F && !B) { F = Math.ceil(n / 2); B = n - F; } else if (!F) F = Math.max(n - B, 1); else if (!B) B = Math.max(n - F, 1); if (n === 1) return { n: 1, lw: e.w }; return { n: F + B, lw: e.w / (F + B) }; };
/** Age and cracking of a street. Whole streets get resurfaced at once, so it hangs on the name. Known ones by observation (docs/REFERENCES.md). */
const KNOWN = { 'Krešimirova ulica': 0.15, Fiumara: 0.13, 'Adamićeva ulica': 0.08, Trpimirova: 0.10, 'Ulica kralja Tomislava': 0.3, Scarpina: 0.08, 'Ulica Ivana Zajca': 0.18, Riva: 0.26, 'Riva Boduli': 0.55, 'Jadranski trg': 0.45, 'Žabica': 0.92, 'Trg Žabica': 0.92, 'Strossmayerova ulica': 0.97, 'Švalbina ulica': 0.92, 'Pod Kaštelom': 0.86, 'Ulica Marka Marulića': 0.8, 'Slogin-kula': 0.84, 'Kirin-kula': 0.78, 'Krojačka ulica': 0.8, 'Laginjina ulica': 0.93, Vidikovac: 0.92, 'Školjić': 0.9, 'Kumičićeva ulica': 0.92 };
export function streetAge(e, id) {
  if (e.layer) return 0.34; // decks overlap where they join: one age for all of them
  if (e.name === 'Krešimirova ulica' && e.pts[0][0] < -800) return 0.86; /* rebuilt only at its eastern end */ const k = KNOWN[e.name]; if (k !== undefined) return k; const s = e.name ?? `#${id}`; let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; const r = (h % 997) / 997, minor = ['service', 'living_street', 'residential'].includes(e.cls);
  return minor ? 0.42 + 0.55 * r : r < 0.3 ? 0.08 + r * 0.6 : 0.3 + 0.6 * r;
}

export function buildField(city, G) {
  const m = city.meta, W = Math.round((m.x1 - m.x0) * LANE_SCALE), H = Math.round((m.z1 - m.z0) * LANE_SCALE), N = W * H, lane = new Uint8Array(N * 4), score = new Float32Array(N).fill(9), off = new Float32Array(N).fill(99), age = new Float32Array(N).fill(-1), rough = new Uint8Array(N), own = new Int32Array(N).fill(-1), busy = city.edges.map(e => !e.layer && laneOf(e).n >= 4 && ['primary', 'secondary'].includes(e.cls));
  city.edges.forEach((e, id) => {
    if (e.layer) return; const { n, lw } = laneOf(e), c0 = n % 2 ? 0 : lw / 2, R = e.w / 2 + 1.5, a0 = streetAge(e, id);
    for (let k = 0; k < e.pts.length - 1; k++) {
      let a = e.pts[k], b = e.pts[k + 1]; if (b[0] - a[0] + 0.31 * (b[2] - a[2]) < 0) [a, b] = [b, a]; const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1e-6, last = k === 0 || k === e.pts.length - 2;
      for (let j = Math.max(0, Math.floor(Math.min(a[2], b[2]) - R - m.z0)); j <= Math.min(H - 1, Math.max(a[2], b[2]) + R - m.z0); j++) for (let i = Math.max(0, Math.floor(Math.min(a[0], b[0]) - R - m.x0)); i <= Math.min(W - 1, Math.max(a[0], b[0]) + R - m.x0); i++) {
        const x = m.x0 + i + 0.5 - a[0], z = m.z0 + j + 0.5 - a[2], raw = (x * dx + z * dz) / L / L, t = Math.min(1, Math.max(0, raw)), d = Math.hypot(x - dx * t, z - dz * t); if (d > R) continue; const past = Math.max(0, -raw, raw - 1) * L; if (past > (last ? 1.5 : 2.5)) continue;
        const q = j * W + i, s = d / (e.w / 2) + past * 0.05; if (own[q] >= 0 && own[q] !== id) { const o = city.edges[own[q]], same = o.a === e.a || o.a === e.b || o.b === e.a || o.b === e.b, r = Math.max(s, score[q]); if (r < 1.02 && !(same && past > 0)) rough[q] = 1; }
        if (s < score[q]) { score[q] = s; own[q] = id; off[q] = (x * -dz + z * dx) / L - c0; age[q] = a0; lane[q * 4 + 1] = Math.min(255, lw / 6 * 255); }
      }
    }
  });
  // kerb distance: chamfer transform on the 0.5 m surface labels
  const ras = G.wholeRaster(), rw = G._rw, rh = G._rh, D = new Uint8Array(ras.length), isR = v => v === 10 || v === 6 || v === 0 || v === 2; // road, parking, unlabelled, yards: asphalt runs on into them without a gutter
  for (let i = 0; i < D.length; i++) D[i] = isR(ras[i]) ? 40 : 0;
  for (let j = 1; j < rh; j++) for (let i = 1, q = j * rw + 1; i < rw - 1; i++, q++) if (D[q]) D[q] = Math.min(D[q], D[q - 1] + 5, D[q - rw] + 5, D[q - rw - 1] + 7, D[q - rw + 1] + 7);
  for (let j = rh - 2; j >= 0; j--) for (let i = rw - 2, q = j * rw + i; i > 0; i--, q--) if (D[q]) D[q] = Math.min(D[q], D[q + 1] + 5, D[q + rw] + 5, D[q + rw + 1] + 7, D[q + rw - 1] + 7);
  const ok = new Float32Array(N);
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const q = j * W + i; if (own[q] < 0 || rough[q]) continue; let g = 1; for (const p of [q - 1, q + 1, q - W, q + W]) if (own[p] >= 0 && Math.abs(off[p] - off[q]) > 1.35) g = 0; ok[q] = g; }
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
    const q = j * W + i, o = q * 4, c = j * 2 * rw + i * 2; lane[o + 3] = Math.min(255, Math.max(0, (D[c] + D[c + 1] + D[c + rw] + D[c + rw + 1]) / 4 - 2.5) / 40 * 255); if (own[q] < 0) { lane[o] = 128; continue; }
    let g = 1, s = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const p = q + y * W + x; if (own[p] >= 0) g = Math.min(g, ok[p]); s += ok[p]; } lane[o] = Math.round((Math.min(12, Math.max(-12, off[q])) + 12) / 24 * 255); lane[o + 2] = g ? (busy[own[q]] ? 255 : 243) : s > 5 ? 70 : 0;
  }
  // ---- state, 2 m
  const w2 = W >> 1, h2 = H >> 1, state = new Uint8Array(w2 * h2 * 4), oil = new Float32Array(w2 * h2), blob = (x, z, dx, dz, hl, hw, a) => { const R = Math.max(hl, hw) + 2; for (let j = Math.max(0, Math.floor((z - R - m.z0) / 2)); j <= Math.min(h2 - 1, (z + R - m.z0) / 2); j++) for (let i = Math.max(0, Math.floor((x - R - m.x0) / 2)); i <= Math.min(w2 - 1, (x + R - m.x0) / 2); i++) { const px = m.x0 + i * 2 + 1 - x, pz = m.z0 + j * 2 + 1 - z, u = Math.abs(px * dx + pz * dz) / hl, v = Math.abs(px * -dz + pz * dx) / hw, f = Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v * v * v); oil[j * w2 + i] = Math.max(oil[j * w2 + i], f * a); } };
  for (const p of city.points) { if (p.kind !== 'highway' || p.edge == null) continue; const a = { traffic_signals: 1, stop: 0.8, give_way: 0.55, crossing: 0.55, bus_stop: 0.95 }[p.type]; if (!a) continue; const e = city.edges[p.edge]; if (e.layer) continue; const d = p.dir ?? 0; blob(p.x, p.z, Math.cos(d), Math.sin(d), p.type === 'traffic_signals' ? 15 : 9, e.w / 2 + 1, a); }
  for (let j = 0; j < h2; j++) for (let i = 0; i < w2; i++) {
    const o = (j * w2 + i) * 4, x = m.x0 + i * 2 + 1, z = m.z0 + j * 2 + 1; let a = 0, n = 0; for (let v = -1; v < 3; v++) for (let u = -1; u < 3; u++) { const y = j * 2 + v, c = i * 2 + u; if (y < 0 || c < 0 || y >= H || c >= W) continue; const t = age[y * W + c]; if (t >= 0) { a += t; n++; } }
    a = n ? a / n : 0.62 + 0.2 * hash2(Math.floor(x / 40), Math.floor(z / 40)); const c = st(0.25, 0.8, a) * 0.75 + 0.1; // the shader breaks this up
    if (!n) { const v = ras[(j * 4 + 2) * rw + i * 4 + 2]; if (v !== 2 && v !== 6 && v !== 8) { state[o] = a * 255; state[o + 1] = c * 255; continue; } }
    // hollow: the ground around is higher than here
    const h = G.heightAt(x, z), r = 5, r2 = 10, avg = (G.heightAt(x + r, z) + G.heightAt(x - r, z) + G.heightAt(x, z + r) + G.heightAt(x, z - r)) / 4 - h, avg2 = (G.heightAt(x + r2, z) + G.heightAt(x - r2, z) + G.heightAt(x, z + r2) + G.heightAt(x, z - r2)) / 4 - h, slope = Math.hypot(G.heightAt(x + 4, z) - G.heightAt(x - 4, z), G.heightAt(x, z + 4) - G.heightAt(x, z - 4)) / 8;
    state[o] = Math.min(255, Math.max(0, a * 255)); state[o + 1] = Math.min(255, Math.max(0, c * 255)); state[o + 2] = oil[j * w2 + i] * 255; state[o + 3] = Math.min(255, Math.max(0, (0.38 + avg * 5 + avg2 * 2.5 - slope * 7) * 255));
  }
  for (let i = 0; i < state.length; i++) state[i] = Math.round(state[i] / 4) * 4 > 255 ? 255 : Math.round(state[i] / 4) * 4;
  return { lane, state, W, H, w2, h2 };
}
/** one byte stream for the bake: per channel, difference to the texel before */
export function packField(f) { const out = new Uint8Array(f.lane.length + f.state.length); let o = 0; for (const [d, w] of [[f.lane, f.W], [f.state, f.w2]]) for (let c = 0; c < 4; c++) for (let i = c; i < d.length; i += 4) out[o++] = d[i] - (i >= w * 4 ? d[i - w * 4] : 0); return out; }
export function unpackField(a, W, H) { const w2 = W >> 1, h2 = H >> 1, lane = new Uint8Array(W * H * 4), state = new Uint8Array(w2 * h2 * 4); let o = 0; for (const [d, w] of [[lane, W], [state, w2]]) for (let c = 0; c < 4; c++) for (let i = c, s = w * 4; i < d.length; i += 4) d[i] = a[o++] + (i >= s ? d[i - s] : 0); return { lane, state, W, H, w2, h2 }; }
