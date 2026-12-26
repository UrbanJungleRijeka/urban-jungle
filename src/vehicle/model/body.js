// Exterior body: one smooth implicit surface (lower body + greenhouse), meshed, then cut into panels, glass, lamps and trim along 2D outlines.
import * as THREE from 'three';
import { sm, lerp, clamp, smax, smin, spline, box, cap, ell, cyl, rot, uni, sub, rpoly, sdPoly, net, split, splitIf, take, lip, boundary, mirror, raw, at, Bag, rbox, sweep, circle, xform } from './sdf.js';

export const AX = 1.255, WR = 0.305, ARCH = 0.352;
export const LAMP = { none: 0, low: 1, drl: 2, tail: 3, brake: 4, reverse: 5, indL: 6, indR: 7, high: 8, plate: 9 };

// ---------- surfaces (a = |x|) ----------
const plan = spline([[-2.06, 0.775], [-1.7, 0.822], [-1.25, 0.846], [-0.5, 0.852], [0.4, 0.853], [1.25, 0.85], [1.65, 0.832], [2.0, 0.795]]);
const sect = spline([[0.1, -0.09], [0.2, -0.052], [0.32, -0.024], [0.48, -0.004], [0.62, 0], [0.74, -0.003], [0.86, -0.02], [0.95, -0.05], [1.05, -0.1]]);
const bonnet = spline([[-2.06, 0.65], [-1.95, 0.735], [-1.8, 0.812], [-1.6, 0.878], [-1.4, 0.926], [-1.2, 0.957], [-1.0, 0.974], [-0.8, 0.98], [0.2, 0.982], [1.2, 1.0], [2.0, 1.0]]);
const nose = spline([[0.12, -1.955], [0.22, -2.012], [0.34, -2.045], [0.46, -2.055], [0.58, -2.05], [0.67, -2.028], [0.74, -1.985], [0.82, -1.92], [0.95, -1.8]]);
const tail = spline([[0.15, 1.9], [0.26, 1.955], [0.38, 1.99], [0.5, 1.988], [0.58, 1.965], [0.66, 1.952], [0.8, 1.944], [0.92, 1.925], [1.02, 1.89]]);
const floorY = spline([[-2.1, 0.215], [-1.7, 0.175], [-1.0, 0.17], [1.0, 0.18], [1.6, 0.21], [2.0, 0.27]]);
const roofY = spline([[-0.7, 1.335], [-0.4, 1.398], [-0.1, 1.438], [0.25, 1.46], [0.7, 1.453], [1.2, 1.425], [1.7, 1.38]]);
const charY = z => 0.795 + 0.052 * (z + 1.6) / 3.3, sillY = z => 0.35 + 0.075 * (z + 0.8) / 1.6, bonX = z => 0.36 + 0.15 * clamp((z + 1.95) / 0.95), crn = (d, r = 0.004) => Math.sqrt(d * d + r * r) - r; // character lines: shoulder, sill, bonnet
export const cowlZ = a => -1.03 + 0.17 * (a / 0.75) ** 2;
/** windscreen: z of the glass at height y and offset a */
export const glassZ = (y, a) => { const t = (y - 0.96) / 0.445; return -1.0 + 0.77 * t - 0.05 * Math.sin(Math.PI * clamp(t, -0.1, 1.1)) * 0.6 + 0.17 * (a / 0.75) ** 2; };
const rearZ = (y, a) => { const t = (y - 0.98) / 0.42; return 1.90 - 0.235 * t - 0.03 * t * t - 0.09 * (a / 0.6) ** 2.5; };
const sideX = (z, y) => { const t = (y - 0.95) / 0.45; return 0.8 - 0.135 * t - 0.075 * t * Math.abs(t) - 0.05 * sm(-0.4, -1.1, z) - 0.075 * sm(0.4, 1.9, z) ** 1.3; };
const flare = (z, y) => { const d = Math.min(Math.hypot(z + AX, y - WR), Math.hypot(z - AX, y - WR)); return 0.0065 * (1 - sm(ARCH + 0.022, ARCH + 0.056, d)) + 0.008 * (1 - sm(ARCH + 0.02, ARCH + 0.12, d)); };

const TAILY = 0.925;
export const lower = (a, y, z) => {
  const dy = y - charY(z), fade = sm(-1.95, -1.55, z) * sm(2.06, 1.72, z);
  let X = plan(z) + sect(y) + flare(z, y);
  X += fade * (0.015 * smax(0, 1 - crn(dy, 0.003) / (dy > 0 ? 0.055 : 0.095), 0.25) - 0.013 * sm(0, 0.05, dy));            // shoulder: a fold between two flat facets
  const s = y - sillY(z); X += 0.013 * smax(0, 1 - crn(s, 0.003) / (s > 0 ? 0.075 : 0.05), 0.25) * sm(-0.98, -0.6, z) * sm(0.98, 0.65, z); // blade above the sill
  let d = a - X;
  const f = sm(-0.9, -1.3, z), top = bonnet(z) - 0.055 * (a / 0.8) ** 2.4 * lerp(0.45, 1, f) + f * (0.012 * sm(bonX(z) + 0.022, bonX(z) - 0.022, a) * sm(-1.98, -1.7, z));
  d = smax(d, (y - top) * 0.97, lerp(0.05, 0.055, f));
  let zf = nose(y) + 0.27 * (a / 0.85) ** 3.2;
  d = smax(d, (zf - z) * 0.93, 0.085);
  let zr = tail(y) - 0.13 * (a / 0.85) ** 3.6 + 0.024 * sm(0.612, 0.574, y) + 0.013 * Math.exp(-crn(y - TAILY) / 0.035) * sm(0.72, 0.5, a); // bumper ledge, crease across the tailgate
  d = smax(d, (z - zr) * 0.96, 0.065);
  return smax(d, floorY(z) - y, 0.05);
};
export const upper = (a, y, z) => {
  let d = (a - sideX(z, y)) * 0.93; d = smax(d, (glassZ(y, a) - z) * 0.5, 0.045);
  let r = y - (roofY(z) - 0.030 * (a / 0.6) ** 2.4); let g = (z - rearZ(y, a)) * 0.87;
  d = smax(d, r, 0.055); d = smax(d, g, 0.04);
  const q = [Math.abs(a) - 0.515, Math.abs(y - (roofY(z) - 0.024 - 0.045 * (a / 0.6) ** 2)) - 0.012, Math.abs(z - 1.625) - 0.085 + 0.03 * (a / 0.5) ** 2], o = q.map(v => Math.max(v, 0)); // roof spoiler
  return smin(d, Math.hypot(...o) + Math.min(0, Math.max(...q)) - 0.007, 0.026);
};
export const bodyF = (x, y, z) => { const a = Math.abs(x); if (y > 1.12) return upper(a, y, z); const l = lower(a, y, z); return y < 0.87 ? l : smin(l, upper(a, y, z) + 0.12 * sm(0.985, 0.87, y), 0.03); }; // the greenhouse joins at the belt line only; lower down it would swell the flanks
export function hit(o, d, f = bodyF, max = 3) { let t = 0; for (let i = 0; i < 200 && t < max; i++) { const v = f(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (v < 2e-4) break; t += v * 0.6; } return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]; }

// ---------- outlines ----------
// side view (z, y)
export const DLO = rpoly([[-0.800, 0.966, 0.015], [-0.160, 1.366, 0.11], [0.45, 1.383, 0], [1.06, 1.366, 0.12], [1.40, 1.262, 0.10], [1.475, 1.07, 0.05], [1.40, 1.03, 0.05], [0.42, 0.984, 0]], 0.03);
export const WF = rpoly([[-0.752, 0.978, 0.012], [-0.162, 1.352, 0.1], [0.352, 1.368, 0.02], [0.37, 0.996, 0.02]], 0.02);
export const WR_ = rpoly([[0.468, 0.998, 0.02], [0.45, 1.369, 0.02], [1.035, 1.352, 0.05], [1.15, 1.316, 0.05], [1.195, 1.022, 0.03]], 0.02);
export const WQ = rpoly([[1.232, 1.036, 0.02], [1.192, 1.31, 0.03], [1.385, 1.25, 0.08], [1.455, 1.075, 0.04], [1.39, 1.043, 0.04]], 0.02);
const doorF = rpoly([[-0.865, 0.945, 0.02], [-0.838, 0.965, 0.02], [-0.186, 1.390, 0.1], [0.4, 1.405, 0.01], [0.42, 0.95, 0], [0.42, 0.222, 0.03], [-0.775, 0.222, 0.06], [-0.865, 0.42, 0.1], [-0.88, 0.8, 0.05]], 0.03);
const doorR = rpoly([[0.42, 0.222, 0.02], [0.42, 0.95, 0], [0.4, 1.405, 0.01], [1.05, 1.39, 0.08], [1.175, 1.352, 0.03], [1.215, 1.03, 0.05], [1.215, 0.93, 0.1], [1.17, 0.79, 0.12], [0.955, 0.63, 0.18], [0.80, 0.36, 0.12], [0.79, 0.222, 0.03]], 0.03);
// corner view (q = 45 degree projection, y)
const qF = (a, z) => (a + z + 2.05) * 0.7071, qR = (a, z) => (a + 2.0 - z) * 0.7071;
const HL = rpoly([[0.345, 0.668, 0.02], [0.47, 0.607, 0.03], [0.68, 0.632, 0.08], [0.885, 0.775, 0.05], [0.935, 0.842, 0.012], [0.70, 0.792, 0.15], [0.37, 0.712, 0.02]], 0.02);
const TL = rpoly([[0.42, 0.80, 0.02], [0.42, 0.905, 0.02], [0.60, 0.94, 0.06], [0.86, 0.955, 0.02], [0.895, 0.90, 0.03], [0.76, 0.81, 0.08], [0.60, 0.745, 0.06]], 0.02);
// front / rear view (a, y)
const M = p => rpoly([...p.map(q => q.slice()), ...p.slice().reverse().map(([x, y, r]) => [-x, y, r])], 0.02);
const GR = M([[0.33, 0.622, 0.02], [0.37, 0.704, 0.012]]), INT = M([[0.44, 0.262, 0.03], [0.515, 0.345, 0.035], [0.46, 0.462, 0.02]]);
// number plate recess, black rear valance (open at the bottom)
const PL = M([[0.298, 0.672, 0.018], [0.318, 0.848, 0.018]]), VAL = M([[0.74, 0.10, 0], [0.70, 0.35, 0.03], [0.575, 0.452, 0.03]]);
const FOG = rpoly([[0.575, 0.318, 0.02], [0.565, 0.43, 0.02], [0.72, 0.462, 0.03], [0.762, 0.375, 0.03]], 0.02);
const WSo = M([[0.764, 0.968, 0.05], [0.592, 1.394, 0.05]]), WSi = M([[0.750, 0.99, 0.05], [0.584, 1.377, 0.05]]);
const RGo = M([[0.60, 1.035, 0.05], [0.515, 1.352, 0.05]]), RGi = M([[0.568, 1.062, 0.05], [0.49, 1.332, 0.05]]);
const BON = rpoly([[0.70, -0.905, 0.02], [0.675, -1.45, 0.3], [0.60, -1.775, 0.12], [0.36, -1.942, 0.2], [-0.36, -1.942, 0.2], [-0.60, -1.775, 0.12], [-0.675, -1.45, 0.3], [-0.70, -0.905, 0.02]], 0.05);
const GAP = 0.0031;

export { smirror };
/** pure geometry; dec simplifies smooth parts (bake), cell = mesh resolution */
export function bodyGeometry(dec = m => m, cell = 0.025) {
  const m = net(bodyF, [0, 0.1, -2.12], [0.93, 1.5, 2.08], cell, { sym: true, L: 1.5 });
  const { p } = m, dlo = sdPoly(DLO), wf = sdPoly(WF), wr = sdPoly(WR_), wq = sdPoly(WQ), df = sdPoly(doorF), dr = sdPoly(doorR), hl = sdPoly(HL), tl = sdPoly(TL), gr = sdPoly(GR), it = sdPoly(INT), fog = sdPoly(FOG), wso = sdPoly(WSo), wsi = sdPoly(WSi), rgo = sdPoly(RGo), rgi = sdPoly(RGi), bon = sdPoly(BON);
  const pl = sdPoly(PL), val = sdPoly(VAL);
  // character lines: vertices exactly on the crease and a little beside it, so that the fold stays crisp at any mesh size
  const refit = from => { const g = [0, 0, 0], G = (x, y, z, h) => { g[0] = bodyF(x + h, y, z) - bodyF(x - h, y, z); g[1] = bodyF(x, y + h, z) - bodyF(x, y - h, z); g[2] = bodyF(x, y, z + h) - bodyF(x, y, z - h); }; for (let i = from * 3; i < p.length; i += 3) { const mid = p[i] < 1e-6; for (let k = 0; k < 3; k++) { G(p[i], p[i + 1], p[i + 2], 0.0006); if (mid) g[0] = 0; const q = (g[0] ** 2 + g[1] ** 2 + g[2] ** 2) / 1.44e-6 || 1, s = clamp(bodyF(p[i], p[i + 1], p[i + 2]) / q, -0.006, 0.006) / 0.0012; for (let e = 0; e < 3; e++) p[i + e] -= g[e] * s; } G(p[i], p[i + 1], p[i + 2], 0.0012); if (mid) g[0] = 0; const l = Math.hypot(...g) || 1; for (let e = 0; e < 3; e++) m.n[i + e] = g[e] / l; } };
  const fold = (ok, g, offs) => { const from = p.length / 3; for (const o of offs) { const [a, b] = split(m, m.idx, (x, y, z, nx, ny, nz) => { const v = g(x, y, z) - o; return ok(x, y, z, nx, ny, nz) ? v : Math.abs(v) + 0.5; }); m.idx = a.concat(b); } refit(from); };
  const flankOk = (x, y, z, nx) => nx > 0.35 && x > 0.55 && y < 1.0;
  fold((x, y, z, nx) => flankOk(x, y, z, nx) && z > -1.9 && z < 2.0, (x, y, z) => y - charY(z), [0, -0.009, 0.009]);
  fold((x, y, z, nx) => flankOk(x, y, z, nx) && Math.abs(z) < 0.95, (x, y, z) => y - sillY(z), [0, -0.008, 0.008]);
  fold((x, y, z, nx) => nx > 0.35 && x > 0.55 && y < 0.8, (x, y, z) => Math.min(Math.hypot(z + AX, y - WR), Math.hypot(z - AX, y - WR)) - ARCH, [0.022, 0.031, 0.039, 0.047, 0.056]);
  fold((x, y, z, nx, ny) => ny > 0.3 && z < -0.9 && y > 0.7, (x, y, z) => x - bonX(z), [-0.022, 0, 0.022]);
  fold((x, y, z, nx, ny, nz) => z > 1.5 && nz > 0.1, (x, y) => y - TAILY, [0, -0.009, 0.009]); fold((x, y, z) => z > 1.5, (x, y) => y - 0.593, [-0.019, 0.019]);
  // back edge of the roof spoiler: 7 mm round, a third of a mesh cell. Its normals are taken over half a cell, otherwise they flip from row to row of the mesh (a crease beside the third brake light)
  for (let i = 0, h = 0.02; i < p.length; i += 3) { const [x, y, z] = [p[i], p[i + 1], p[i + 2]], w = sm(1.64, 1.67, z) * sm(1.27, 1.285, y) * sm(0.60, 0.54, x); if (!w) continue; const g = [x < 1e-6 ? 0 : bodyF(x + h, y, z) - bodyF(x - h, y, z), bodyF(x, y + h, z) - bodyF(x, y - h, z), bodyF(x, y, z + h) - bodyF(x, y, z - h)], l = Math.hypot(...g) || 1, n = g.map((v, k) => m.n[i + k] * (1 - w) + v / l * w), k = Math.hypot(...n) || 1; for (let e = 0; e < 3; e++) m.n[i + e] = n[e] / k; }
  const bev = new Set(), mark = ix => { for (const i of ix) bev.add(i); };
  const half = { paint: new Bag(), black: new Bag(), gloss: new Bag(), glass: new Bag(), lens: new Bag(), lamp: new Bag(), chrome: new Bag() }, DO = { paint: { err: 0.0003, len: 0.07, ang: 4 }, glass: { err: 0.001, len: 0.12, ang: 8 }, gloss: { err: 0.001, len: 0.12, ang: 12 }, lens: { err: 0.0008, len: 0.06, ang: 10 }, lamp: { err: 0.0015, len: 0.06, ang: 18 }, black: { err: 0.0024, len: 0.18, ang: 24 }, chrome: { err: 0.0008 }, }, add = (k, mesh, o) => half[k].add(mirror(dec(mesh, DO[k])), o);
  let idx = m.idx, r, t; const wide = (ok, g, w = 0.0045) => { const [a, b] = split(m, idx, (x, y, z, nx, ny, nz) => ok(x, y, z, nx, ny, nz) ? g(x, y, z, nx, ny, nz) - w : 1); idx = a.concat(b); };
  const band = (ix, g, w = GAP) => { const [a, b] = split(m, ix, g), g2 = (x, y, z, nx, ny, nz) => Math.abs(g(x, y, z, nx, ny, nz)) - w, A = split(m, a, g2), C = split(m, b, g2); return [A[0].concat(C[0]), A[1].concat(C[1])]; };
  // under-body and wheel arches
  [r, idx] = splitIf(m, idx, (x, y, z, nx, ny) => y < 0.32 && ny < -0.75, () => -1); let under = r;
  const arch = (x, y, z) => Math.min(Math.hypot(z + AX, y - WR), Math.hypot(z - AX, y - WR)) - ARCH;
  [, idx] = splitIf(m, idx, (x, y) => x > 0.45 && y < 0.8, arch); [, under] = splitIf(m, under, x => x > 0.45, arch);
  add('black', take(m, under), { color: 0x0a0a0a });
  // glass
  const side = (x, y, z, nx) => nx > 0.2 && y > 0.93 && z < 1.5 && z > -0.86;
  [r, idx] = splitIf(m, idx, side, (x, y, z) => dlo(z, y));
  const winF = splitIf(m, r, () => true, (x, y, z) => wf(z, y)); const winR = splitIf(m, winF[1], () => true, (x, y, z) => wr(z, y)), winQ = splitIf(m, winR[1], () => true, (x, y, z) => wq(z, y)); add('glass', take(m, winQ[0])); // side glass, pillars and joint strips share their cut points: any step is thinner than a pixel from outside and breaks into dots
  add('glass', take(m, winF[0])); add('glass', take(m, winR[0]));
  t = band(winQ[1], (x, y, z) => Math.min(...[z - (0.42 - 0.02 * sm(0.95, 1.4, y)), z - (1.213 - 0.038 * sm(1.02, 1.36, y))].sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, 1))); add('gloss', take(m, t[1])); add('black', take(m, t[0]), { color: 0x030303 }); add('black', lip(m, winQ[1], 0.012), { color: 0x060606 });
  [r, idx] = splitIf(m, idx, (x, y, z, nx, ny, nz) => nz < -0.08 && y > 0.9 && z < 0.4 && nx < 0.85, (x, y) => wso(x, y));
  t = split(m, r, (x, y) => wsi(x, y)); const screen = mirror(dec(take(m, r, -0.003), { err: 0.0003, len: 0.12, ang: 6 })); add('gloss', take(m, t[1], -0.0042)); add('black', lip(m, r, 0.006, { hole: true }), { color: 0x050505 });
  const lip0 = x => 1.326 - 0.104 * x * x; // lower side of the roof spoiler: the window ends below it, otherwise its outline also cuts pieces out of the spoiler's back edge
  [r, idx] = splitIf(m, idx, (x, y, z, nx, ny, nz) => nz > 0.15 && y > 0.98 && z > 1.4 && nx < 0.8, (x, y) => Math.max(rgo(x, y), y - lip0(x)));
  t = split(m, r, (x, y) => Math.max(rgi(x, y), y - lip0(x) + 0.016)); add('glass', take(m, t[0], -0.0008)); add('gloss', take(m, t[1], -0.0008)); add('black', lip(m, r, 0.006, { hole: true }), { color: 0x050505 });
  // cowl (plastic between bonnet and windscreen)
  [r, idx] = splitIf(m, idx, (x, y, z, nx, ny) => y > 0.88 && y < 1.03 && z < -0.7 && ny > 0.5, (x, y, z) => Math.max(cowlZ(x) - z, x - 0.735)); add('black', take(m, r, -0.004), { color: 0x101010 });
  // lamps: clear cover flush with the skin, a deep housing behind it
  const cor = (x, y, z) => z < -1.3 && y > 0.5, HLf = (x, y, z) => hl(qF(x, z), y), TLf = (x, y, z) => tl(qR(x, z), y), rcor = (x, y, z) => z > 1.4 && y > 0.6;
  wide(cor, HLf); [r, idx] = splitIf(m, idx, cor, HLf); mark(r); add('lens', take(m, r, -0.0012), { color: 0x030404, id: 0.07 }); add('black', lip(m, r, 0.058, { round: 0, hole: true }), { color: 0x101113 });
  { const inner = split(m, r, (x, y, z) => HLf(x, y, z) + 0.012); add('black', take(m, inner[1], -0.007), { color: 0x0b0c0d }); add('black', lip(m, inner[0], 0.045, { round: 0, hole: true }), { color: 0x17191b }); add('lamp', take(m, inner[0], -0.056), { color: 0x17191c }); }
  wide(rcor, TLf); [r, idx] = splitIf(m, idx, rcor, TLf); mark(r); add('black', lip(m, r, 0.046, { round: 0, hole: true }), { color: 0x140606 });
  { const low = split(m, r, (x, y, z) => y - (0.838 + 0.035 * sm(0.42, 0.9, qR(x, z)))); add('lens', take(m, low[1], -0.0012), { color: 0x4a0304, id: 0.40 }); add('lens', take(m, low[0], -0.0012), { color: 0x2a0405, id: 0.34 }); add('lamp', take(m, r, -0.045), { color: 0x240607 }); }
  // rays into the lamps: q = 45 degree corner coordinate; depth is measured behind the cover
  const R2 = Math.SQRT1_2, inF = (q, y, d) => { const h = hit([q * R2 + R2, y, q * R2 - 2.05 - R2], [-R2, 0, R2]); return [h[0] - R2 * d, y, h[2] + R2 * d]; }, inR = (q, y, d) => { const h = hit([q * R2 + R2, y, 2 - q * R2 + R2], [-R2, 0, -R2]); return [h[0] - R2 * d, y, h[2] - R2 * d]; };
  const tube = (ray, pts, d, rad, o, closed = false) => { const c = new THREE.CatmullRomCurve3(pts.map(([q, y]) => new THREE.Vector3(q, y, 0)), closed, 'centripetal').getSpacedPoints(closed ? 44 : 30); if (closed) c.pop(); add('lamp', sweep(c.map(v => new THREE.Vector3(...ray(v.x, v.y, d))), circle(rad, 7), { closed }), o); };
  /** a lit block with a face that follows the cover, and side walls */
  const block = (ray, q0, q1, y0, y1, d, o, depth = 0.014, n = 3) => { const P = [], N = [], I = [], C = (i, j, e) => ray(lerp(q0, q1, i / n), lerp(y0[0] + (y0[1] - y0[0]) * i / n, y1[0] + (y1[1] - y1[0]) * i / n, j), d + e), nz = ray === inF ? [R2, 0, -R2] : [R2, 0, R2]; const face = []; for (let i = 0; i <= n; i++) for (let j = 0; j < 2; j++) { face.push(P.length / 3); P.push(...C(i, j, 0)); N.push(...nz); } for (let i = 0; i < n; i++) { const a = i * 2; I.push(a, a + 2, a + 3, a, a + 3, a + 1); }
    const rim = []; for (let i = 0; i <= n; i++) rim.push([i, 0, 0, -1]); rim.push([n, 0, 1, 0], [n, 1, 1, 0]); for (let i = n; i >= 0; i--) rim.push([i, 1, 0, 1]); rim.push([0, 1, -1, 0], [0, 0, -1, 0]); const k = P.length / 3; for (const [i, j, a, b] of rim) for (const e of [0, depth]) { P.push(...C(i, j, e)); N.push(a * R2, b, (ray === inF ? a : -a) * R2); } for (let i = 0; i < rim.length - 1; i++) { const a = k + i * 2; I.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    half.lamp.add(mirror({ p: P, n: N, idx: I }), o); };
  const amber = x => x < 0 ? LAMP.indL : LAMP.indR;
  tube(inF, [[0.392, 0.676], [0.42, 0.655], [0.478, 0.629], [0.60, 0.638], [0.68, 0.655], [0.80, 0.735], [0.898, 0.822]], 0.014, 0.0058, { color: 0xdfe5ea, id: LAMP.drl }); tube(inF, [[0.71, 0.700], [0.79, 0.752], [0.872, 0.822]], 0.020, 0.0045, { color: 0xd07818, id: amber });
  { const c = [0.655, 0.853], ins = TL.map(([q, y]) => { let e = 1e-3, gx = tl(q + e, y) - tl(q - e, y), gy = tl(q, y + e) - tl(q, y - e); const l = Math.hypot(gx, gy) || 1; void gx; const k = 0.80; return [c[0] + (q - c[0]) * (k + 0.07), c[1] + (y - c[1]) * k + 0 * gy / l]; }).filter((_, i) => i % 3 === 0); tube(inR, ins, 0.012, 0.0062, { color: 0xc00c10, id: LAMP.tail }, true); }
  for (let i = 0; i < 6; i++) { const q0 = 0.462 + i * 0.062, t = (q0 - 0.42) / 0.45; block(inR, q0, q0 + 0.052, [0.873 + 0.012 * t, 0.873 + 0.012 * (t + 0.12)], [0.893 + 0.026 * t, 0.893 + 0.026 * (t + 0.12)], 0.022, { color: 0xa0080b, id: LAMP.brake }); }
  for (let i = 0; i < 3; i++) { const q0 = 0.632 + i * 0.054; block(inR, q0, q0 + 0.045, [0.795 + i * 0.018, 0.80 + i * 0.019], [0.853 + i * 0.003, 0.856 + i * 0.003], 0.022, { color: 0x9c4a0a, id: amber }); } block(inR, 0.462, 0.535, [0.812, 0.796], [0.853, 0.853], 0.022, { color: 0x44474b, id: LAMP.reverse }); block(inR, 0.545, 0.618, [0.793, 0.783], [0.853, 0.853], 0.022, { color: 0x44474b, id: LAMP.reverse });
  // grilles
  const front = (x, y, z) => z < -1.75 && y < 0.75;
  wide(front, (x, y) => Math.min(gr(x, y), it(x, y), fog(x, y))); [r, idx] = splitIf(m, idx, front, (x, y) => gr(x, y)); mark(r); add('black', take(m, r, -0.03), { color: 0x040404 }); add('black', lip(m, r, 0.032, { round: 0.2, hole: true }), { color: 0x0d0d0d });
  [r, idx] = splitIf(m, idx, front, (x, y) => it(x, y)); mark(r); add('black', take(m, r, -0.05), { color: 0x030303 }); add('black', lip(m, r, 0.05, { round: 0.2, hole: true }), { color: 0x101010 });
  [r, idx] = splitIf(m, idx, (x, y, z) => z < -1.5 && y < 0.55, (x, y) => fog(x, y)); mark(r); add('black', take(m, r, -0.034), { color: 0x0b0b0b }); add('black', lip(m, r, 0.034, { round: 0.3, hole: true }), { color: 0x121212 });
  // number plate recess: painted, 26 mm deep
  const rear = (x, y, z, nx, ny, nz) => z > 1.55 && nz > 0.1; wide((x, y, z, nx, ny, nz) => rear(x, y, z, nx, ny, nz) && x < 0.5, (x, y) => pl(x, y)); [r, idx] = splitIf(m, idx, rear, (x, y) => pl(x, y)); mark(r); add('paint', take(m, r, -0.026)); m.n0 = m.n; add('paint', lip(m, r, 0.027, { round: 0, hole: true })); m.n0 = undefined; // its thin rim fades into the panel at distance like the bevels do
  // unpainted parts: front splitter, sills, rear valance set into the bumper
  wide((x, y, z) => z > 1.45 && y < 0.6, (x, y) => val(x, y)); [r, idx] = splitIf(m, idx, (x, y, z) => z > 1.45 && y < 0.6, (x, y) => val(x, y)); mark(r); add('black', take(m, r, -0.012), { color: 0x17181a }); add('black', lip(m, r, 0.013, { round: 0, hole: true }), { color: 0x0c0c0d });
  [r, idx] = splitIf(m, idx, (x, y) => y < 0.42, (x, y, z) => y - (z < -1.5 ? 0.247 : z > 1.5 ? 0.24 : 0.262)); add('black', take(m, r), { color: 0x18191b });
  // Shut lines of doors, bonnet, bumpers, tailgate and roof ditch are not cut: a groove of 6 mm is thinner than a pixel from the chase camera and broke into dashes. The paint shader draws them (cLine in materials.js, same lines)
  m.n0 = m.n.slice(); { // bevel: edges of panels fall away towards the gap
    const e = boundary(m, idx), side = new Map(), P = m.p, N = m.n; for (let q = 0; q < e.length; q += 2) { const a = e[q] * 3, b = e[q + 1] * 3, tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], tz = P[b + 2] - P[a + 2], v = [ty * N[a + 2] - tz * N[a + 1], tz * N[a] - tx * N[a + 2], tx * N[a + 1] - ty * N[a]]; for (const i of [e[q], e[q + 1]]) { if (!bev.has(i)) continue; const s = side.get(i) ?? side.set(i, [0, 0, 0]).get(i); for (let k = 0; k < 3; k++) s[k] += v[k]; } }
    for (const [i, s] of side) { const l = Math.hypot(...s) || 1, a = i * 3, n = [0, 1, 2].map(k => N[a + k] + 0.85 * s[k] / l), L = Math.hypot(...n); for (let k = 0; k < 3; k++) { P[a + k] -= N[a + k] * 0.0017; N[a + k] = n[k] / L; } }
  }
  add('paint', take(m, idx)); add('paint', lip(m, idx, 0.007, { keep: (x, y, z) => y > 0.26 && Math.abs(arch(x, y, z)) > 0.004 }));
  add('paint', lip(m, idx, 0.022, { round: 0.6, keep: (x, y, z) => Math.abs(arch(x, y, z)) <= 0.004, dir: () => [-1, 0, 0] }));

  // ---------- added parts ----------
  const half2 = (k, mesh, o = {}) => (mesh.isBufferGeometry ? half[k].add(mirror(raw(mesh, o.matrix)), { color: o.color, id: o.id }) : add(k, o.matrix ? xform(mesh, o.matrix) : mesh, { color: o.color, id: o.id })), one = (k, mesh, o) => half[k].add(mesh, o);
  function addDetails() {
    const X = (y, z) => hit([1.3, y, z], [-1, 0, 0])[0], Z = (x, y) => hit([x, y, 2.5], [0, 0, -1])[2], F = (x, y) => hit([x, y, -2.5], [0, 0, 1])[2], V3 = (...a) => new THREE.Vector3(...a);
    { const pts = []; for (let i = 0; i <= 26; i++) { const z = lerp(-0.783, 1.40, i / 26), y = (z < 0.42 ? lerp(0.966, 0.984, (z + 0.80) / 1.22) : lerp(0.984, 1.03, (z - 0.42) / 0.98)) - 0.004; pts.push(V3(X(y, z) + 0.003, y, z)); } add('chrome', sweep(pts, [[-0.006, -0.0085], [0.004, -0.0070], [0.004, 0.0070], [-0.006, 0.0085]])); } // belt line
    { const pts = []; for (let i = 0; i <= 16; i++) { const x = lerp(-0.40, 0.40, i / 16); pts.push(V3(x, 0.868, Z(x, 0.868) + 0.002)); } one('chrome', sweep(pts, [[-0.004, -0.006], [0.004, -0.006], [0.004, 0.006], [-0.004, 0.006]])); } // bright strip between the tail lamps
    { const pts = []; for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), k = (Math.abs(c) ** 4 + Math.abs(q) ** 4) ** -0.25 * 0.068, y = 0.80 + q * k, z = 1.56 + c * k; pts.push(V3(X(y, z) - 0.0012, y, z)); } one('black', sweep(pts, circle(0.0024, 5), { closed: true }), { color: 0x020202 }); } // fuel flap
    for (const [x, y] of [[0.20, 0.525], [0.58, 0.53]]) half2('black', new THREE.CylinderGeometry(0.0095, 0.0105, 0.008, 20).rotateX(Math.PI / 2), { matrix: at(x, y, Z(x, y) - 0.0005, 0, x > 0.4 ? 0.3 : 0), color: 0x070707 }); half2('black', new THREE.CylinderGeometry(0.0105, 0.0105, 0.004, 14).rotateX(Math.PI / 2), { matrix: at(0.60, 0.53, F(0.60, 0.53), 0, -0.4), color: 0x070707 }); // parking sensors
    for (const x of [0.11, 0.33]) half2('black', rbox(0.008, 0.075, 0.09, 0.003), { matrix: at(x, 0.322, Z(x, 0.32) - 0.03, 0.2), color: 0x101112 }); for (const y of [0.372, 0.405]) one('black', rbox(0.80, 0.007, 0.02, 0.003), { matrix: at(0, y, Z(0, y) - 0.012), color: 0x0c0c0d });
    // underbody: exhaust with silencer, sump, tank, rear beam, front subframe
    one('black', sweep([[-0.05, 0.22, -1.1], [-0.08, 0.17, -0.7], [-0.08, 0.165, 0.5], [-0.2, 0.19, 0.95], [-0.34, 0.24, 1.45]].map(v => V3(...v)), circle(0.026, 7)), { color: 0x3a3633 }); one('black', rbox(0.20, 0.13, 0.42, 0.05), { matrix: at(-0.36, 0.265, 1.62, 0, 0.1), color: 0x45413d }); one('black', sweep([[-0.40, 0.262, 1.80], [-0.42, 0.285, 1.86], [-0.43, 0.314, 1.915], [-0.43, 0.322, 1.96]].map(v => V3(...v)), circle(0.029, 10)), { color: 0x3a3633 });
    one('black', rbox(0.36, 0.12, 0.34, 0.03), { matrix: at(0.1, 0.185, -1.3), color: 0x1d1e20 }); one('black', rbox(0.62, 0.10, 0.4, 0.04), { matrix: at(0.12, 0.19, 0.72), color: 0x131314 }); one('black', rbox(1.0, 0.05, 0.09, 0.02), { matrix: at(0, 0.25, 1.24), color: 0x1a1b1c }); one('black', rbox(0.95, 0.05, 0.12, 0.02), { matrix: at(0, 0.2, -1.18), color: 0x1a1b1c });
  }
  // wheel wells
  for (const z of [-AX, AX]) {
    const g = new THREE.CylinderGeometry(ARCH + 0.012, ARCH + 0.012, 0.38, 60, 6, true, 0, Math.PI * 2).rotateZ(Math.PI / 2); const w = raw(g, at(0.63, WR, z)); for (let i = 0; i < w.idx.length; i += 3) { const s = w.idx[i]; w.idx[i] = w.idx[i + 1]; w.idx[i + 1] = s; } w.n = w.n.map(v => -v);
    for (let i = 0; i < w.p.length; i += 3) if (w.p[i] > 0.7) { const h = hit([1.4, Math.max(w.p[i + 1], 0.2), w.p[i + 2]], [-1, 0, 0]), rim = w.p[i] > 0.8; w.p[i] = h ? rim ? h[0] - 0.008 : Math.min(w.p[i], h[0] - 0.03) : rim ? 0.74 : 0.72; } // outer edge stays 8 mm behind the skin, inside the lip of the arch
    // nothing of the well may hang below the under-body: drop those triangles, clamp the rest to the floor
    const FL = 0.172, clip = m => { const keep = []; for (let q = 0; q < m.idx.length; q += 3) if (Math.max(...[0, 1, 2].map(k => m.p[m.idx[q + k] * 3 + 1])) > FL + 0.002) keep.push(m.idx[q], m.idx[q + 1], m.idx[q + 2]); m.idx = keep; for (let q = 1; q < m.p.length; q += 3) m.p[q] = Math.max(m.p[q], FL); return m; };
    half.black.add(mirror(clip(w)), { /* not decimated: it has to follow the finer skin into a dent, or daylight shows between them */ color: (x, y, z) => Math.sin(Math.atan2(y - WR, z - Math.sign(z) * AX) * 44) > 0.55 ? 0x0d0d0e : 0x1b1b1c });
    half2('black', clip(raw(new THREE.CircleGeometry(ARCH + 0.012, 30).rotateY(Math.PI / 2), at(0.445, WR, z))), { color: 0x101011 });
    half2('black', new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8).rotateZ(Math.PI / 2), { matrix: at(0.4, WR, z), color: 0x141414 });            // axle
    half2('black', new THREE.CylinderGeometry(0.045, 0.045, 0.34, 10), { matrix: at(0.56, WR + 0.18, z + 0.05, 0.1, 0, -0.1), color: 0x1a1a1a });   // strut
  }
  // grille bars, emblem
  for (const y of [0.640, 0.662, 0.684]) { const pts = []; for (let i = 0; i <= 14; i++) { const x = lerp(-1, 1, i / 14) * (0.328 + (y - 0.622) * 0.48); pts.push(new THREE.Vector3(x, y, hit([x, y, -2.4], [0, 0, 1])[2] + 0.014)); } one('gloss', sweep(pts, [[-0.008, -0.0035], [0.012, -0.0035], [0.012, 0.0035], [-0.008, 0.0035]])); }
  for (let i = 0; i <= 6; i++) { const y = 0.28 + i * 0.027, w = 0.45 + 0.055 * sm(0.26, 0.35, y) - 0.04 * sm(0.36, 0.46, y), pts = []; for (let k = 0; k <= 12; k++) { const x = lerp(-w, w, k / 12); pts.push(new THREE.Vector3(x, y, nose(y) + 0.27 * (Math.abs(x) / 0.85) ** 3.2 + 0.03)); } one('black', sweep(pts, circle(0.0045, 5)), { color: 0x1c1c1d }); }
  for (let i = -14; i <= 14; i++) one('black', new THREE.CylinderGeometry(0.003, 0.003, 0.17, 4), { matrix: at(i * 0.033, 0.36, nose(0.36) + 0.27 * (Math.abs(i * 0.033) / 0.85) ** 3.2 + 0.036), color: 0x161617 });
  const emblem = (X, Y, Z, rx, ry, s) => {
    const M0 = at(X, Y, Z, rx, ry, 0, s); one('gloss', new THREE.CylinderGeometry(0.043, 0.045, 0.006, 32).rotateX(Math.PI / 2), { matrix: M0, color: 0x0a2038 }); one('chrome', new THREE.TorusGeometry(0.044, 0.004, 8, 40), { matrix: M0 });
    for (let k = 0; k < 3; k++) { const pts = [], w = k === 1 ? 0.034 : 0.027; for (let i = 0; i <= 20; i++) { const x = lerp(-w, w, i / 20); pts.push(new THREE.Vector3(x, (1 - k) * 0.0165 + Math.sin(i / 20 * Math.PI * 4) * 0.0045, 0.004)); } one('chrome', xform(sweep(pts, [[-0.003, -0.002], [0.003, -0.002], [0.002, 0.002], [-0.002, 0.002]], { up: new THREE.Vector3(0, 0, 1) }), M0)); }
  };
  emblem(0, 0.667, hit([0, 0.667, -2.4], [0, 0, 1])[2] - 0.004, 0, Math.PI, 1.0); { const h = hit([0, 0.92, 2.3], [0, 0, -1]); emblem(0, 0.92, h[2] + 0.002, -0.1, 0, 1.0); }
  // chrome line above the grille
  { const pts = []; for (let i = 0; i <= 24; i++) { const x = lerp(-0.372, 0.372, i / 24), y = 0.7055; pts.push(new THREE.Vector3(x, y, hit([x, y, -2.4], [0, 0, 1])[2])); } one('chrome', sweep(pts, circle(0.0045, 6))); }
  // headlamp units: projector (low) + reflector (high)
  const unit = (x, y, z, R, id, yaw) => {
    const M0 = at(x, y, z, 0, yaw, 0), bowl = new THREE.LatheGeometry([[0.004, 0.034], [0.35, 0.03], [0.6, 0.022], [0.85, 0.008], [1, -0.006], [1.09, -0.008], [1.1, 0.012]].map(([r, d]) => new THREE.Vector2(r * R, d * R / 0.034)), 28).rotateX(Math.PI / 2);
    // lathe axis y -> z; opening towards -z
    half2('lamp', fixOut(raw(bowl), [0, 0, -1]), { matrix: M0, color: 0x676d73 });
    half2('lamp', new THREE.SphereGeometry(R * 0.72, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 1, 0.55), { matrix: M0.clone().multiply(at(0, 0, R * 0.3)), color: 0x54636f, id }); half2('lamp', new THREE.TorusGeometry(R * 1.10, 0.0016, 6, 40), { matrix: M0.clone().multiply(at(0, 0, -R * 0.2)), color: 0xc4cace });
  };
  for (const [q, y, R, id] of [[0.665, 0.716, 0.034, LAMP.low], [0.555, 0.686, 0.027, LAMP.high]]) { const c = inF(q, y, 0.040); unit(c[0], y, c[2], R, id, -0.35); }
  for (let i = 0; i < 3; i++) half2('lamp', rbox(0.085 - i * 0.012, 0.0022, 0.03, 0.001), { matrix: at(...inF(0.77 + i * 0.014, 0.752 + i * 0.013, 0.034), 0, -0.75), color: 0x6f767c }); // ribbed trim beside the projector
  half2('lamp', new THREE.SphereGeometry(0.034, 18, 10).scale(1, 1, 0.45), { matrix: at(0.665, 0.39, hit([0.665, 0.39, -2.4], [0, 0, 1])[2] + 0.028), color: 0x858d93 }); half2('chrome', new THREE.TorusGeometry(0.037, 0.004, 6, 24), { matrix: at(0.665, 0.39, hit([0.665, 0.39, -2.4], [0, 0, 1])[2] + 0.022, 0, -0.35) });
  // trailing lip of the roof spoiler: one clean strip over the corner between spoiler and rear window, where the body's own mesh is too coarse for a sharp edge. Its ends stand clear outside the spoiler's side and meet the body at the joint of the tailgate
  { const back = x => hit([x, 1.348 - 0.104 * x * x, 2.6], [0, 0, -1])[2] - 0.010, xe = 0.523, r = 0.005, zc = back(xe - r) - r, R = []; for (let i = 0; i <= 20; i++) { const x = (xe - r) * i / 20; R.push([x, back(x)]); } for (let i = 1; i <= 4; i++) { const a = i / 4 * Math.PI / 2; R.push([xe - r + r * Math.sin(a), zc + r * Math.cos(a)]); } for (let i = 1; i <= 5; i++) R.push([xe, lerp(zc, 1.60, i / 5)]);
    const pts = [...R.slice(1).reverse().map(([x, z]) => [-x, z]), ...R].map(([x, z]) => new THREE.Vector3(x, 1.330 - 0.104 * x * x, z)); one('gloss', sweep(pts, [[-0.011, -0.011], [0.022, -0.011], [0.022, 0.030], [-0.010, 0.030], [-0.014, 0.026], [-0.014, -0.008]]), { color: 0x050505 }); }
  // third brake light, rear reflectors
  half2('lamp', rbox(0.15, 0.012, 0.012, 0.004), { matrix: at(0.075, 1.372, 1.733), color: 0x8f0709, id: LAMP.brake });
  { const h = hit([0.565, 0.385, 2.4], [0, 0, -1]); half2('lamp', rbox(0.12, 0.026, 0.012, 0.004), { matrix: at(0.565, 0.385, h[2] - 0.009, 0, 0.2), color: 0x8a0709 }); half2('gloss', rbox(0.132, 0.038, 0.012, 0.005), { matrix: at(0.565, 0.385, h[2] - 0.013, 0, 0.2), color: 0x050505 }); }
  addDetails();
  // door handles
  for (const [z, y] of [[0.265, 0.845], [1.085, 0.868]]) {
    const X = hit([1.2, y, z], [-1, 0, 0])[0], f = uni(0.012, rot(box(X + 0.022, y, z, 0.007, 0.0135, 0.092, 0.008), 'x', -0.03, X, y, z), box(X + 0.012, y - 0.002, z - 0.078, 0.02, 0.01, 0.012, 0.006), box(X + 0.012, y + 0.002, z + 0.078, 0.02, 0.01, 0.012, 0.006));
    half2('paint', net(f, [X - 0.02, y - 0.03, z - 0.11], [X + 0.05, y + 0.03, z + 0.11], 0.0075)); half2('black', new THREE.CircleGeometry(1, 22).rotateY(Math.PI / 2).scale(1, 0.019, 0.062), { matrix: at(X + 0.0012, y - 0.003, z), color: 0x0a0a0a });
    half2('chrome', new THREE.CylinderGeometry(0.006, 0.006, 0.004, 12).rotateZ(Math.PI / 2), { matrix: at(X + 0.03, y + 0.002, z + 0.075) });
  }
  // door mirrors: painted cap, black foot, glass is added by mirrors.js
  { const f = smirror; half2('paint', splitTake(net(f, [0.8, 0.9, -0.76], [1.04, 1.13, -0.54], 0.0095), (x, y, z) => z + 0.602, 0)); { const cav = box(0.943, 1.011, -0.575, 0.0885, 0.0565, 0.045, 0.03), mb = net((x, y, z) => smax(f(x, y, z), -cav(x, y, z), 0.004), [0.8, 0.9, -0.76], [1.04, 1.13, -0.54], 0.0095); const [fwd, aft] = split(mb, mb.idx, (x, y, z) => z + 0.602); half2('black', take(mb, aft), { color: 0x101010 }); half2('black', take(mb, split(mb, fwd, (x, y, z) => cav(x, y, z) - 0.006)[0]), { color: 0x060606 }); }
    half2('black', net(uni(0.02, cap(0.76, 0.965, -0.63, 0.88, 0.972, -0.655, 0.017), box(0.765, 0.975, -0.635, 0.012, 0.02, 0.05, 0.01)), [0.73, 0.93, -0.72], [0.92, 1.02, -0.55], 0.01), { color: 0x0e0e0e });
    half2('lamp', rbox(0.09, 0.009, 0.01, 0.003), { matrix: at(0.955, 1.02, hit([0.955, 1.02, -1], [0, 0, 1], smirror)[2] + 0.001, 0, -0.1), color: 0xd98a1c, id: x => x < 0 ? LAMP.indL : LAMP.indR }); }
  // exhaust, tow cover, aerial, washer jets, rear wiper, side marker
  one('gloss', fixTube(new THREE.LatheGeometry([[0.026, -0.06], [0.027, 0.0], [0.0290, 0.003], [0.031, -0.001], [0.031, -0.09]].map(([a, b]) => new THREE.Vector2(a, b)), 24)), { matrix: at(-0.43, 0.322, 2.008, Math.PI / 2, 0, 0, 1.12), color: 0x1d1e20 }); one('black', new THREE.CircleGeometry(0.029, 20), { matrix: at(-0.43, 0.322, 1.984), color: 0x020202 });
  { const g = raw(new THREE.CircleGeometry(1, 28).scale(0.056, 0.045, 1)); for (let i = 0; i < g.p.length; i += 3) { const x = g.p[i] - 0.43, y = g.p[i + 1] + 0.322; g.p[i] = x; g.p[i + 1] = y; g.p[i + 2] = hit([x, y, 2.5], [0, 0, -1])[2] - 0.0095; } one('black', g, { color: 0x030303 }); } // dark cut-out of the valance around the pipe
  one('black', new THREE.CylinderGeometry(0.0022, 0.004, 0.2, 6), { matrix: at(0, 1.474, 1.414, 0.95), color: 0x0a0a0a }); one('black', new THREE.SphereGeometry(0.022, 12, 8).scale(0.8, 0.5, 1.4), { matrix: at(0, 1.408, 1.335), color: 0x0a0a0a });
  for (const x of [-0.3, 0.3]) one('black', rbox(0.022, 0.01, 0.016, 0.003), { matrix: at(x, hit([x, 1.3, -1.12], [0, -1, 0])[1] + 0.002, -1.12), color: 0x0a0a0a });
  { const y = 1.055, pts = []; for (let i = 0; i <= 12; i++) { const x = lerp(-0.02, 0.36, i / 12); pts.push(new THREE.Vector3(x, y + 0.02 * i / 12, hit([x, y + 0.02 * i / 12, 2.4], [0, 0, -1])[2] + 0.012)); } one('black', sweep(pts, [[-0.007, -0.006], [0.007, -0.006], [0.005, 0.008], [-0.005, 0.008]], { up: new THREE.Vector3(0, 1, 0) }), { color: 0x0a0a0a }); one('black', new THREE.CylinderGeometry(0.02, 0.024, 0.03, 16).rotateX(Math.PI / 2), { matrix: at(-0.02, y, pts[0].z + 0.002), color: 0x0a0a0a }); }
  { const h = hit([0, 0.86, 2.3], [0, 0, -1]); one('black', rbox(0.46, 0.024, 0.03, 0.006), { matrix: at(0, 0.834, h[2] - 0.016), color: 0x0c0c0c }); for (const x of [-0.12, 0.12]) one('lamp', rbox(0.04, 0.006, 0.012, 0.002), { matrix: at(x, 0.8205, h[2] - 0.014), color: 0xe8e8e0, id: LAMP.plate }); }
  const ext = new Bag(); half.black.id.fill(0.66); half.gloss.id.fill(0.12); half.gloss.c = half.gloss.c.map(v => v === 1 ? 0.004 : v); half.chrome.id.fill(2.12); half.chrome.c.fill(0.75); // aId = roughness, +2 metal, +4 grain (materials.js rm)
  for (const b of [half.black, half.gloss, half.chrome]) { const k = ext.p.length / 3; for (const q of ['p', 'n', 'uv', 'c', 'id']) for (const v of b[q]) ext[q].push(v); for (const v of b.idx) ext.idx.push(v + k); }
  const hull = net((x, y, z) => bodyF(x, y, z) + 0.035, [-0.95, 0.14, -2.12], [0.95, 1.52, 2.1], 0.14, { L: 1.6 });
  return { paint: half.paint, ext, lamp: half.lamp, lens: half.lens, glass: half.glass, screen: new Bag().add(screen), hull: new Bag().add(hull) };
}
const smirror = (() => { const e = ell(0.94, 1.012, -0.625, 0.108, 0.074, 0.115), b = box(0.94, 1.01, -0.585, 0.099, 0.066, 0.07, 0.035); return (x, y, z) => smax(smax(e(x, y, z), z + 0.586, 0.008), b(x, y, z) - 0.02, 0.02); })();
function splitTake(m, g, side) { return take(m, split(m, m.idx, g)[side]); }
function fixOut(m, dir) { let s = 0; for (let i = 0; i < m.n.length; i += 3) s += m.n[i] * dir[0] + m.n[i + 1] * dir[1] + m.n[i + 2] * dir[2]; if (s < 0) { m.n = m.n.map(v => -v); for (let q = 0; q < m.idx.length; q += 3) { const t = m.idx[q]; m.idx[q] = m.idx[q + 1]; m.idx[q + 1] = t; } } return m; }
function fixTube(g) { const m = raw(g); return m; }
