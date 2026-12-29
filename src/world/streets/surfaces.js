// City ground: triangulate, clip to a 16 m grid, cut deck corridors, refine until every edge follows the heightfield; then kerbs, lips and quay walls.
import { onIsland, redMouth } from './hospital.js';
import { trackBed } from './ground_places.js';
import { lotBank } from './terrace.js';
import * as THREE from 'three';
import { OFFSET } from '../../core/ground.js';
import { hash2, noise, resample, rights } from './soup.js';
import { pavingZone } from './zones.js';
import { STOPS as OPEN, STOPS_LATER } from '../buildings/places.js'; const STOPS = { ...OPEN, ...STOPS_LATER }; // the later ones are still closed boxes: paved already, so that nothing changes here when they open
import { verges } from './verge.js';
import { slits } from './podzid.js';
import { waterAt } from './levels.js';
import { gravelBanks } from './podzid_mesh.js';
export { waterAt };
import { normalAt } from './normal.js';
const CELL = 16, MINL = 2.1, TOLS = { road: 0.014, parking: 0.016, sidewalk: 0.016, pedestrian: 0.016, steps: 0.05, paved: 0.024, rail: 0.03, pitch: 0.03, grass: 0.035, wild: 0.06 };
// surface -> [soup key, shader kind]
const MAT = { road: ['asphalt', 0], parking: ['asphalt', 1], paved: ['asphalt', 2], sidewalk: ['paving', 0], pedestrian: ['paving', 1], steps: ['paving', 2], grass: ['soft', 0], wild: ['soft', 1], rail: ['soft', 2], pitch: ['soft', 3] };
const EDGE = [[-0.46, -0.03], [-0.26, 0.03], [0.3, 0.03], [0.55, -0.015]]; // Brajdica, metres from the edge of the road, height over the ground
const RAISED = { sidewalk: 1, pedestrian: 1, steps: 1 };
const GRANITE = [0.80, 0.77, 0.70, 0.5], EDGING = [0.56, 0.55, 0.52, 0.5];

/** Harbour tracks along the Riva are embedded in paving: no ballast there. */
export const embedded = (x, z) => z > 15 && Math.hypot(x - 30, z - 110) < 590 && !trackBed(x, z);

export function clipLine(poly, a, b, c, keep) { // keep side where a*x + b*z >= c (keep=1) or <= c (keep=-1)
  if (!poly.length) return poly; const out = []; let p = poly[poly.length - 1], dp = (a * p[0] + b * p[1] - c) * keep;
  for (const q of poly) {
    const dq = (a * q[0] + b * q[1] - c) * keep;
    if ((dp > 1e-7 && dq < -1e-7) || (dp < -1e-7 && dq > 1e-7)) { // cut from the same end always, so neighbours agree bit for bit
      const s = p[0] < q[0] || (p[0] === q[0] && p[1] < q[1]), u = s ? p : q, v = s ? q : p, du = s ? dp : dq, dv = s ? dq : dp, t = du / (du - dv);
      out.push([b === 0 ? c / a : u[0] + (v[0] - u[0]) * t, a === 0 ? c / b : u[1] + (v[1] - u[1]) * t]);
    }
    if (dq >= -1e-7) out.push(q); p = q; dp = dq;
  }
  return out;
}
/** numeric key -> int32 open-addressing hash; clear() is O(1) */
class Hash {
  constructor(bits) { this.size(bits); }
  size(bits) { this.cap = 1 << bits; this.mask = this.cap - 1; this.K = new Float64Array(this.cap); this.V = new Int32Array(this.cap); this.G = new Uint32Array(this.cap); this.gen = 1; this.n = 0; }
  clear() { this.gen++; this.n = 0; }
  slot(k) { let i = (Math.imul((k % 4294967296) | 0, 0x9E3779B1) ^ Math.imul((k / 4294967296) | 0, 0x85EBCA6B)) >>> 7 & this.mask; while (this.G[i] === this.gen && this.K[i] !== k) i = (i + 1) & this.mask; return i; }
  get(k) { const i = this.slot(k); return this.G[i] === this.gen ? this.V[i] : -2; }
  set(k, v) { if (this.n * 2 > this.cap) { const { K, V, G, gen, cap } = this; this.size(Math.log2(cap) + 1); for (let i = 0; i < cap; i++) if (G[i] === gen) this.set(K[i], V[i]); } const i = this.slot(k); if (this.G[i] !== this.gen) { this.G[i] = this.gen; this.K[i] = k; this.n++; } this.V[i] = v; }
}
export const area = p => { let A = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) A += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return A / 2; };
function subtract(poly, q) { // convex minus convex (q counter-clockwise)
  let rest = poly; const out = [];
  for (let i = 0; i < 4 && rest.length > 2; i++) {
    const a = q[i], b = q[(i + 1) % 4], nx = -(b[1] - a[1]), nz = b[0] - a[0], c = nx * a[0] + nz * a[1], o = clipLine(rest, nx, nz, c, -1);
    if (o.length > 2 && Math.abs(area(o)) > 1e-4) out.push(o); rest = clipLine(rest, nx, nz, c, 1);
  }
  return rest.length < 3 || Math.abs(area(rest)) < 1e-4 ? null : out;
}
/** main direction of an outline, 0..90 degrees folded, weighted by edge length */
export function mainAngle(ring) { let x = 0, y = 0; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz), a = Math.atan2(dz, dx) * 4; x += Math.cos(a) * L; y += Math.sin(a) * L; }); return Math.atan2(y, x) / 4; }

export function needsSplit(G, ax, az, bx, bz, TOL = 0.016) {
  const L = Math.hypot(bx - ax, bz - az); if (L < MINL) return false;
  const n = Math.min(16, Math.ceil(L / 1.05)), ha = G.heightAt(ax, az), hb = G.heightAt(bx, bz);
  for (let i = 1; i < n; i++) { const t = i / n; if (Math.abs(G.heightAt(ax + (bx - ax) * t, az + (bz - az) * t) - ha - (hb - ha) * t) > TOL) return true; }
  return false;
}
/** the same for short edges: divided where the ground is more than 4 cm away from the straight line (steep banks, edges of ramps); 12 cm on grass, wild ground and yards: a slope that cut off the bend at its top left a gap below the pavement above it */
export function needsShort(G, ax, az, bx, bz, most = 0.04) { const L = Math.hypot(bx - ax, bz - az); if (L >= MINL || L < 0.55) return false; const h0 = G.heightAt(ax, az), h1 = G.heightAt(bx, bz); for (const t of [0.25, 0.5, 0.75]) if (Math.abs(G.heightAt(ax + (bx - ax) * t, az + (bz - az) * t) - h0 - (h1 - h0) * t) > most) return true; return false; }
/** does an edge of grass or wild ground lie beside asphalt or pavement? There it is divided as finely as they are: divided for itself it stood up to 12 cm above the asphalt, with an open slit between */
const HARD = { road: 1, sidewalk: 1, parking: 1, pedestrian: 1 }, beside = (G, ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az); if (L < 0.55) return false; const px = -(bz - az) / L * 0.3, pz = (bx - ax) / L * 0.3; for (const t of [0.2, 0.5, 0.8]) { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (HARD[G.surfaceAt(x + px, z + pz)] || HARD[G.surfaceAt(x - px, z - pz)]) return true; } return false; };
/** does an edge pass a dropped kerb? */
const nearRampSeg = (G, ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.2); for (let i = 0; i <= n; i++) if (G.nearRamp(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return true; return false; };
export { normalAt };

let lotSteep = null, slopes = null, paved = null; // for the edge strips of car parks and pavements; paved: (x, z) => is wild ground paved here by a strip of verge.js?
export function buildSurfaces(ctx, S, decks, steepness = null, banks = null) {
  lotSteep = steepness; slopes = banks;
  const { city, ground: G } = ctx, m = city.meta;
  // deck cut quads per 16 m cell
  const cuts = new Map();
  for (const d of decks.list) for (const s of d.segs) { if (!s.cut) continue; for (let i = Math.floor((s.bb[0] - m.x0) / CELL); i <= Math.floor((s.bb[2] - m.x0) / CELL); i++) for (let j = Math.floor((s.bb[1] - m.z0) / CELL); j <= Math.floor((s.bb[3] - m.z0) / CELL); j++) { const k = i * 4096 + j; if (!cuts.has(k)) cuts.set(k, []); cuts.get(k).push(s); } }
  const strips = new Map(); for (const q of verges(city)) { const x = q.map(p => p[0]), z = q.map(p => p[1]); for (let i = Math.floor((Math.min(...x) - m.x0) / CELL); i <= Math.floor((Math.max(...x) - m.x0) / CELL); i++) for (let j = Math.floor((Math.min(...z) - m.z0) / CELL); j <= Math.floor((Math.max(...z) - m.z0) / CELL); j++) { const k = i * 4096 + j; if (!strips.has(k)) strips.set(k, []); strips.get(k).push(q); } }
  const open = new Map(); for (const q of slits(city)) { const x = q.map(p => p[0]), z = q.map(p => p[1]); for (let i = Math.floor((Math.min(...x) - m.x0) / CELL); i <= Math.floor((Math.max(...x) - m.x0) / CELL); i++) for (let j = Math.floor((Math.min(...z) - m.z0) / CELL); j <= Math.floor((Math.max(...z) - m.z0) / CELL); j++) { const k = i * 4096 + j; if (!open.has(k)) open.set(k, []); open.get(k).push(q); } } // under the retaining walls
  const within = (p, q) => { let a = p; for (let i = 0; i < 4 && a.length > 2; i++) { const A = q[i], B = q[(i + 1) % 4], nx = A[1] - B[1], nz = B[0] - A[0]; a = clipLine(a, nx, nz, nx * A[0] + nz * A[1], 1); } return a.length < 3 || Math.abs(area(a)) < 1e-4 ? null : a; };
  const HV = new Hash(17), HM = new Hash(18), ids = new Map(); let steepNow = null, soilNow = false, ramp = false, soup, sid, code, ang, centre, tint, off, tol;
  const vert = (x, z) => { const k = (Math.round((x + 1400) * 1000) * 2097152 + Math.round((z + 900) * 1000)) * 256 + sid; let i = HV.get(k); if (i === -2) { const n = normalAt(G, x, z), r = ramp ? G.kerbDrop(x, z) : 0; if (r > 0 && r < 0.107) { const gx = (G.kerbDrop(x + 0.2, z) - G.kerbDrop(x - 0.2, z)) / 0.4, gz = (G.kerbDrop(x, z + 0.2) - G.kerbDrop(x, z - 0.2)) / 0.4, l = Math.hypot(n[0] + gx, n[1], n[2] + gz); n[0] = (n[0] + gx) / l; n[1] /= l; n[2] = (n[2] + gz) / l; } i = soup.vert(x, G.heightAt(x, z) + off - r, z, n[0], n[1], n[2], code, ang, centre, tint, 0, 1); HV.set(k, i); } return i; };
  const mid = (a, b) => { const k = (a < b ? a * 4194304 + b : b * 4194304 + a) * 256 + sid; let r = HM.get(k); if (r === -2) { const P = soup.P, ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], tl = soilNow && beside(G, ax, az, bx, bz) ? TOLS.road : tol; r = (ramp && Math.hypot(bx - ax, bz - az) > 0.75 && nearRampSeg(G, ax, az, bx, bz)) || needsSplit(G, ax, az, bx, bz, steepNow && steepNow.at((ax + bx) / 2, (az + bz) / 2) > 0.02 ? 0.12 : tl) || needsShort(G, ax, az, bx, bz, tl < 0.02 ? 0.04 : 0.12) ? vert((ax + bx) / 2, (az + bz) / 2) : -1; HM.set(k, r); } return r; };
  const tri = (a, b, c2, d) => {
    if (a === b || b === c2 || a === c2) return; let x = -1, y = -1, z = -1; if (d < 9) { x = mid(a, b); y = mid(b, c2); z = mid(c2, a); }
    const n = (x >= 0) + (y >= 0) + (z >= 0);
    if (!n) return soup.tri(a, b, c2);
    if (n === 3) { tri(a, x, z, d + 1); tri(x, b, y, d + 1); tri(z, y, c2, d + 1); tri(x, y, z, d + 1); return; }
    if (n === 1) { if (x >= 0) { tri(a, x, c2, d + 1); tri(x, b, c2, d + 1); } else if (y >= 0) { tri(a, b, y, d + 1); tri(a, y, c2, d + 1); } else { tri(a, b, z, d + 1); tri(z, b, c2, d + 1); } return; }
    if (x < 0) { tri(a, b, y, d + 1); tri(a, y, z, d + 1); tri(z, y, c2, d + 1); } else if (y < 0) { tri(b, c2, z, d + 1); tri(b, z, x, d + 1); tri(x, z, a, d + 1); } else { tri(c2, a, x, d + 1); tri(c2, x, y, d + 1); tri(y, x, b, d + 1); }
  };
  // ground right below a bridge end is pushed under the deck instead of being removed, or the slope beside it would show a hole
  const under = (p, s, so) => {
    let a = p; for (let i = 0; i < 4 && a.length > 2; i++) { const A = s.q[i], B = s.q[(i + 1) % 4], nx = A[1] - B[1], nz = B[0] - A[0]; a = clipLine(a, nx, nz, nx * A[0] + nz * A[1], 1); } if (a.length < 3 || Math.abs(area(a)) < 1e-4) return;
    const dx = s.b[0] - s.a[0], dz = s.b[2] - s.a[2], L2 = dx * dx + dz * dz || 1, I = a.map(([x, z]) => { const t = Math.min(1, Math.max(0, ((x - s.a[0]) * dx + (z - s.a[2]) * dz) / L2)), n = normalAt(G, x, z); return so.vert(x, Math.min(G.heightAt(x, z) + off, s.a[1] + (s.b[1] - s.a[1]) * t - 0.55), z, n[0], n[1], n[2], code, ang, centre, tint, 0, 1); }); for (let i = 1; i < I.length - 1; i++) so.tri(I[0], I[i + 1], I[i]);
  };
  const emitPoly = (pts, so) => { soup = so; sid = ids.get(so); if (sid === undefined) ids.set(so, sid = ids.size); const I = pts.map(p => vert(p[0], p[1])); for (let i = 1; i < I.length - 1; i++) tri(I[0], I[i + 1], I[i], 0); }; // reversed: (x, z) ccw is seen from below
  // pieces cut around decks and walls do not share all their corners, so hairline cracks open between them and the bright distance shines through: a slightly wider copy just below closes them
  const wider = (p, e) => p.map((q, i) => { const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length], l = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1, k = Math.hypot(b[0] - q[0], b[1] - q[1]) || 1, ux = (q[1] - a[1]) / l, uz = -(q[0] - a[0]) / l, vx = (b[1] - q[1]) / k, vz = -(b[0] - q[0]) / k, f = e / Math.max(0.35, 1 + ux * vx + uz * vz); return [q[0] + (ux + vx) * f, q[1] + (uz + vz) * f]; });
  const backing = (p, so, e = 0.035, d = 0.02) => { if (Math.abs(area(p)) < 0.02) return; const o = off; HV.clear(); HM.clear(); off -= d; emitPoly(wider(p, e), so); off = o; HV.clear(); HM.clear(); };
  const soil = areaTest(city, ['wild', 'grass']), any = areaTest(city, ['wild', 'grass', 'steps', 'road', 'parking', 'paved', 'rail', 'pitch']); // what such a strip fills
  const inStrip = (x, z) => { const l = strips.get(Math.floor((x - m.x0) / CELL) * 4096 + Math.floor((z - m.z0) / CELL)); if (!l) return false; for (const q of l) { let ok = true; for (let e = 0; e < 4 && ok; e++) { const a = q[e], b = q[(e + 1) % 4]; ok = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0; } if (ok && (q.over ? any : soil)(x, z)) return true; } return false; }; paved = inStrip;
  for (const q of verges(city)) boundary(ctx, S, decks, q, 'sidewalk', 'paving', 7, 0, 0.5, 0.5, OFFSET.sidewalk, q.over ? any : soil);
  // building footprints get the same draped ground, so nothing gapes where a facade is set back from its outline
  const Z = { angle: 0 }, floors = city.buildings.filter(b => !b.part && b.type !== 'roof' && b.type !== 'ship' && !(b.minH >= 3) && !(b.id in STOPS) /* open bus shelters: the paving is their floor (zones.js) */);
  for (const kind of [...Object.keys(MAT), 'floor']) {
    ids.clear(); HV.clear(); HM.clear(); ramp = kind === 'sidewalk' || kind === 'pedestrian'; steepNow = kind === 'paved' ? steepness : null; soilNow = kind === 'wild' || kind === 'grass';
    const fl = kind === 'floor', key0 = fl ? 'asphalt' : MAT[kind][0], kc0 = fl ? 2 : MAT[kind][1]; code = kc0; off = fl ? 0 : OFFSET[kind] - (kind === 'steps' ? 0.1 : 0); tol = fl ? 0.05 : TOLS[kind];
    for (const poly of fl ? floors : city.surfaces[kind]) { const key = poly.draw ?? key0, kc = poly.code ?? kc0; // code: gravel in the park at the bend (zones.js)
      const V = [], H = [], holes = poly.holes.filter(h => Math.abs(area(h)) > 0.005); /* an empty hole (western harbour, rail) spoils the triangulation of the whole area: 2.3 ha of soil lay over the yards */ const push = r => { for (const p of r) V.push(p[0], p[1]); };
      push(poly.ring); for (const h of holes) { H.push(V.length / 2); push(h); }
      const T = THREE.ShapeUtils.triangulateShape(poly.ring.map(p => new THREE.Vector2(p[0], p[1])), holes.map(h => h.map(p => new THREE.Vector2(p[0], p[1]))));
      const inner = []; if (!fl && kind !== 'steps' && kind !== 'paved' && kind !== 'parking') { /* not in yards: those are cut into terraces later, and each strip would become a wall */ const use = new Map(), N = V.length / 2, next = new Map(); let o = 0; for (const r of [poly.ring, ...holes]) { for (let i = 0; i < r.length; i++) next.set(o + i, o + (i + 1) % r.length); o += r.length; } for (const t of T) for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], k = Math.min(a, b) * N + Math.max(a, b); use.set(k, (use.get(k) ?? 0) + 1); }
        const thin = new Set(); for (const t of T) { let l = 0, q = 0; const A = Math.abs((V[t[1] * 2] - V[t[0] * 2]) * (V[t[2] * 2 + 1] - V[t[0] * 2 + 1]) - (V[t[1] * 2 + 1] - V[t[0] * 2 + 1]) * (V[t[2] * 2] - V[t[0] * 2])); for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], L = Math.hypot(V[a * 2] - V[b * 2], V[a * 2 + 1] - V[b * 2 + 1]); if (L > l) { l = L; q = Math.min(a, b) * N + Math.max(a, b); } } if (A / (l || 1) < 0.05) thin.add(q); } // needles, a few millimetres wide: rounded to the millimetre some of them turn over and are not drawn
        for (const [k, n] of use) { const a = Math.floor(k / N), b = k % N; if (!thin.has(k) && (n > 1 || next.get(a) === b || next.get(b) === a)) continue; const ax = V[a * 2], az = V[a * 2 + 1], dx = V[b * 2] - ax, dz = V[b * 2 + 1] - az, L = Math.hypot(dx, dz); if (L < 0.05) continue; const m2 = Math.max(1, Math.ceil(L)), px = -dz / L * 0.1, pz = dx / L * 0.1; for (let i = 0; i < m2; i++) { const p = [ax + dx * i / m2, az + dz * i / m2], q = [ax + dx * (i + 1) / m2, az + dz * (i + 1) / m2], x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2; if (G.surfaceAt(x + px * 1.1, z + pz * 1.1) !== kind || G.surfaceAt(x - px * 1.1, z - pz * 1.1) !== kind || decks.isCut(x, z) || hangs(city, x, z)) continue; inner.push([[p[0] - px, p[1] - pz], [q[0] - px, q[1] - pz], [q[0] + px, q[1] + pz], [p[0] + px, p[1] + pz]]); } } }
      const look = poly.like && city.surfaces[kind].find(p => Math.hypot(p.ring[0][0] - poly.like[0], p.ring[0][1] - poly.like[1]) < 0.05) || poly, c = look.ring[0]; /* like: a piece added in zones.js carries on the paving of its neighbour, whose outline starts there */ HV.clear(); HM.clear(); ang = key === 'paving' ? mainAngle(look.ring) : 0; const ang0 = ang; let pc = -1, pa = 0; centre = Math.min(1, Math.max(0, 1.75 - Math.hypot(c[0] - 40, (c[1] - 60) * 1.1) / 480)); tint = hash2(c[0], c[1]);
      for (const t of T) {
        let tri = t.map(i => [V[i * 2], V[i * 2 + 1]]); const A = area(tri); if (Math.abs(A) < 1e-5) continue; if (A < 0) tri.reverse();
        const i0 = Math.floor((Math.min(tri[0][0], tri[1][0], tri[2][0]) - m.x0) / CELL), i1 = Math.floor((Math.max(tri[0][0], tri[1][0], tri[2][0]) - m.x0) / CELL);
        for (let i = i0; i <= i1; i++) {
          let a = tri; if (i > i0) a = clipLine(a, 1, 0, m.x0 + i * CELL, 1); if (i < i1) a = clipLine(a, 1, 0, m.x0 + (i + 1) * CELL, -1); if (a.length < 3) continue;
          let z0 = 1e9, z1 = -1e9; for (const p of a) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
          const j0 = Math.floor((z0 - m.z0) / CELL), j1 = Math.floor((z1 - m.z0) / CELL);
          for (let j = j0; j <= j1; j++) {
            let b = a; if (j > j0) b = clipLine(b, 0, 1, m.z0 + j * CELL, 1); if (j < j1) b = clipLine(b, 0, 1, m.z0 + (j + 1) * CELL, -1); if (b.length < 3 || Math.abs(area(b)) < 1e-6) continue;
            const parts = open.has(i * 4096 + j) ? open.get(i * 4096 + j).reduce((l, q) => l.flatMap(p => subtract(p, q) ?? [p]), [b]) : [b]; for (const b of parts) {
            const cx = m.x0 + (i + 0.5) * CELL, cz = m.z0 + (j + 0.5) * CELL, emb = kind === 'rail' && embedded(cx, cz), soup = S.at(emb ? 'asphalt' : kind === 'paved' ? 'pv' : kind === 'parking' ? 'pk' : key, cx, cz), cq = cuts.get(i * 4096 + j), vs = strips.get(i * 4096 + j), vq = !vs || RAISED[kind] && kind !== 'steps' || fl ? null : kind === 'grass' || kind === 'wild' ? vs : vs.some(q => q.over) ? vs.filter(q => q.over) : null;
            if (vq) { // pavement up to the wall instead of a strip of grass
              let rest = [b]; const walk = []; for (const q of vq) rest = rest.flatMap(p => { const a = within(p, q); if (!a) return [p]; walk.push(a); return subtract(p, q) ?? []; });
              if (walk.length) { const o = [code, off, tol], wall = p => { const c = p.reduce((s, v) => [s[0] + v[0] / p.length, s[1] + v[1] / p.length], [0, 0]); return cq && cq.some(c1 => within(p, c1.q)) && decks.isCut(c[0], c[1]); }; code = 7; off = OFFSET.sidewalk; tol = TOLS.sidewalk; ramp = true; for (const p of walk) if (!wall(p)) emitPoly(p, S.at('paving', cx, cz)); [code, off, tol] = o; ramp = false; for (const p of rest) { let l = [p]; for (const c1 of cq ?? []) l = l.flatMap(v => { const r = subtract(v, c1.q); if (r && !c1.dk.tunnel) under(v, c1, soup); return r ?? [v]; }); for (const v of l) { emitPoly(v, soup); if (kind === 'road') backing(v, soup); } } continue; }
            }
            code = emb ? 2 : kc; if (kind === 'sidewalk' && bareWalk(G, cx, cz)) code = 7; else if (kind === 'sidewalk') code = walkCode(cx, cz) || code; if (kind === 'sidewalk' && code !== pc) { HV.clear(); HM.clear(); pc = code; } if (kind === 'pedestrian') { code = pavingZone(b[0][0], b[0][1], Z); ang = code === 1 ? Z.angle : ang0; if (code !== pc || ang !== pa) { HV.clear(); HM.clear(); pc = code; pa = ang; } } if (!cq) { emitPoly(b, soup); if (parts.length > 1 && ramp) backing(b, soup, 0.02, 0.012); continue; }
            let list = [b]; for (const c1 of cq) list = list.flatMap(p => { const r = subtract(p, c1.q); if (r && !c1.dk.tunnel) under(p, c1, soup); return r ?? [p]; }); for (const p of list) emitPoly(p, soup); if (kind === 'road' && list.length > 1) for (const p of list) backing(p, soup); else if (ramp && list.length + parts.length > 2) for (const p of list) backing(p, soup, 0.02, 0.012); }
          }
        }
      }
      if (inner.length) { const o = off; off -= 0.012; HV.clear(); HM.clear(); for (const p of inner) { const x = (p[0][0] + p[2][0]) / 2, z = (p[0][1] + p[2][1]) / 2; code = kind === 'sidewalk' ? (bareWalk(G, x, z) || tarWalk(x, z) ? 7 : kc) : kc; ang = ang0; if (kind === 'pedestrian') { code = pavingZone(x, z, Z); if (code === 1) ang = Z.angle; } if (area(p) < 0) p.reverse(); const emb = kind === 'rail' && embedded(x, z); if (emb) code = 2; HV.clear(); HM.clear(); emitPoly(p, S.at(emb ? 'asphalt' : kind === 'paved' ? 'pv' : kind === 'parking' ? 'pk' : key, x, z)); } off = o; HV.clear(); HM.clear(); }
      if (!fl) for (const r of [poly.ring, ...poly.holes]) boundary(ctx, S, decks, r, kind, key, kc, ang0, centre, tint, off);
    }
  }
  // where a paved strip ends at the edge of the wild ground itself, not at its own outline, the kerb runs along that edge: without it the pavement stood open towards the road
  for (const kind of ['wild', 'grass']) for (const poly of city.surfaces[kind]) for (const r of [poly.ring, ...poly.holes]) { let near = false; const x = r.map(p => p[0]), z = r.map(p => p[1]), i1 = Math.floor((Math.max(...x) - m.x0) / CELL), j1 = Math.floor((Math.max(...z) - m.z0) / CELL); for (let i = Math.floor((Math.min(...x) - m.x0) / CELL); i <= i1 && !near; i++) for (let j = Math.floor((Math.min(...z) - m.z0) / CELL); j <= j1 && !near; j++) near = strips.has(i * 4096 + j); if (near) boundary(ctx, S, decks, r, 'sidewalk', 'paving', 7, 0, 0.5, 0.5, OFFSET.sidewalk, inStrip, true); }
  // Brajdica has no kerb (compare_e.md E30): the edge of the road comes from the 0.5 m map and is jagged, a straight strip lies over it
  for (const e of city.edges) if (e.name === 'Brajdica' && !e.layer) { const P = resample(e.pts, 1), Q = rights(P), hw = e.w / 2; for (const g of [-1, 1]) { const at = (i, o) => [P[i][0] + Q[i][0] * g * o, P[i][2] + Q[i][1] * g * o], ok = i => { const a = at(i, hw + 0.8); return G.flush(a[0], a[1]) > 0.95 && G.surfaceAt(a[0], a[1]) === 'sidewalk'; };
    for (let k = 1; k < P.length; k++) { if (!ok(k - 1) || !ok(k)) continue; const mid = at(k, hw + 0.8), so = S.at('paving', mid[0], mid[1]), v = (i, [o, y]) => { const p = at(i, o + hw); return [p[0], G.heightAt(p[0], p[1]) + y, p[1]]; }; // cross-section: comes up out of the road, 3 cm high, goes down into the side strip
      for (let j = 1; j < EDGE.length; j++) { const q = [v(k - 1, EDGE[j - 1]), v(k, EDGE[j - 1]), v(k, EDGE[j]), v(k - 1, EDGE[j])], [A, B, C] = q; if ((B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]) < 0) q.reverse(); const I = q.map(p => { const n = normalAt(G, p[0], p[2]); return so.vert(p[0], p[1], p[2], n[0], n[1], n[2], 7, 0, 0.5, 0.5, 0, 1); }); so.quad(...I); } } } }
}


/** split a ring edge so that it follows the ground; returns [[x,z],..] including both ends */
function follow(G, a, b, out, tol, decks, d = 0) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < 9 && (L > 12 || (L > 0.5 && nearRampSeg(G, a[0], a[1], b[0], b[1])) || (d < 7 && (needsSplit(G, a[0], a[1], b[0], b[1], tol) || needsShort(G, a[0], a[1], b[0], b[1], tol < 0.02 ? 0.04 : 0.12))) || (L > 0.7 && decks.near((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).length && decks.hit((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L / 2 + 0.3)))) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; follow(G, a, m, out, tol, decks, d + 1); follow(G, m, b, out, tol, decks, d + 1); } else out.push(b); }

/** (x, z) => does the point lie in an area of these kinds? Exact, from the polygons of the map */
function areaTest(city, kinds) {
  const C = 4, rows = new Map(); let id = 0; for (const k of kinds) for (const o of city.surfaces[k]) { id++; for (const r of [o.ring, ...o.holes]) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; for (let j = Math.floor(Math.min(a[1], b[1]) / C); j <= Math.floor(Math.max(a[1], b[1]) / C); j++) { let l = rows.get(j); if (!l) rows.set(j, l = []); l.push([a[0], a[1], b[0], b[1], id]); } } }
  const odd = new Set(); return (x, z) => { odd.clear(); for (const [ax, az, bx, bz, n] of rows.get(Math.floor(z / C)) ?? []) if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) odd.has(n) ? odd.delete(n) : odd.add(n); return odd.size > 0; };
}

/** fills: only for strips that do not fill their whole outline: (x, z) => is the ground here filled? */
const ISLE = [[-171.9, -574.4], [-132.4, -559.3], [-134.9, -562.2], [-136.8, -565.4], [-137.3, -568], [-136.1, -572], [-134.3, -574.8], [-137.7, -576.7], [-148.7, -575.2], [-161.5, -574.3]]; // H11 traffic island with a red and white kerb: axes of the streets round it
const onIsle = (x, z) => { if (x < -172 || x > -132 || z < -577 || z > -559) return false; let c = false; for (let i = 0, j = ISLE.length - 1; i < ISLE.length; j = i++) { const a = ISLE[i], b = ISLE[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
/** reddish pavement on the south side of Bačića at Delta (compare_h.md H24); whole 16 m tiles */
export const redWalk = (x, z) => x > 486 && x < 582 && z > 432 && z < 448;
/** pavements that OpenStreetMap tags as asphalt (Ulica Ivana Pavla II, Ciottina, Slaviše Vajnera Čiče) or the words of compare_q.md call asphalt (the same street at the bend; Frana Kurelca, right) */
const TAR = [[[-470, -262], [-470, -225], [-440, -190], [-424, -157], [-396, -156], [-394, -163], [-345, -179.5], [-250, -201.5], [-206, -211], [-165, -206], [-152, -213], [-152, -262]], [[-174.5, -169.5], [-111, -127], [-118, -116.5], [-181.5, -159]], [[755.5, -326], [761, -326], [768, -349.5], [779, -385], [772.5, -385], [768, -372], [765, -361], [762.8, -350.5]], [[-853.4, -331.7], [-852.6, -335.2], [-818, -327.4], [-799.2, -320.2], [-800.5, -316.6], [-820.2, -323.4], [-842.1, -330]]]; // the last ones: Ružićeva before the hall (compare_r.md l23); Krešimirova before the red and the long pale house (zones.js)
/** pavement without a kerb is asphalt */
const bareWalk = (G, x, z) => G.flush(x, z) > 0.5;
const tarWalk = (x, z) => TAR.some(r => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; });
/** pavements that end in the open although nothing is mapped behind the end: a kerb, not the 0.4 m strip that runs under a house wall */
const OPEN_END = [[586.43, -334.25]];
/** kind of paving of a pavement: 0 slabs, 1 red, 7 asphalt from wall to wall, 12 plain red-brown paving stones */
export const walkCode = (x, z) => redMouth(x, z) ? 12 : redWalk(x, z) ? 1 : tarWalk(x, z) ? 7 : 0;
/** at the edge of a cutting made with join (kozala.js): a strip along or across it would hang down the wall or close a tunnel mouth like a curtain */
const EDGES = new WeakMap(), hangs = (city, x, z, reach = 0.7) => { let L = EDGES.get(city); if (!L) EDGES.set(city, L = city.lines.filter(l => l.step && l.join).flatMap(l => l.pts.slice(1).map((b, k) => [l.pts[k][0], l.pts[k][2], b[0] - l.pts[k][0], b[2] - l.pts[k][2]]))); return L.some(([ax, az, dx, dz]) => { const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t) < reach; }); };
function boundary(ctx, S, decks, ring, kind, key, code, ang, centre, tint, off, fills = null, only = false) { // only: nothing but the kerb towards ground that lies lower
  const G = ctx.ground, m = ctx.city.meta, n = ring.length, up = RAISED[kind]; if (n < 3) return;
  // outward normal (right of travel in x,z maths orientation) per ring edge, mitred at the corners
  const E = ring.map((p, i) => { const q = ring[(i + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1e-6; return [dz / L, -dx / L, L]; });
  const M = E.map((e, i) => { const p = E[(i + n - 1) % n]; let x = e[0] + p[0], z = e[1] + p[1]; const l = Math.hypot(x, z); if (l < 0.3) return [e[0], e[1]]; x /= l; z /= l; const c = Math.max(0.5, x * e[0] + z * e[1]); return [x / c, z / c]; });
  // where the next side of the ring has no kerb of its own (another pavement or a house begins there) the stones end square on that side; mitred they ran out into a point over the paving
  const stones = (j, end) => { const p = ring[j], q = ring[(j + 1) % n], c = E[j], t = Math.min(0.3, c[2] / 2) / c[2], w = end ? 1 - t : t, x = p[0] + (q[0] - p[0]) * w, z = p[1] + (q[1] - p[1]) * w; let nb = G.surfaceAt(x + c[0] * 0.5, z + c[1] * 0.5); if (nb === null) nb = G.surfaceAt(x + c[0] * 0.95, z + c[1] * 0.95); return nb !== null && nb !== 'water' && !RAISED[nb]; };
  const square = (i, j, end, lip) => { const e = E[i], c = E[j]; if (stones(j, end) !== !!lip) return null; const x = -c[1], z = c[0], d = x * e[0] + z * e[1]; return Math.abs(d) > 0.5 ? [x / d, z / d] : [e[0], e[1]]; };
  let run = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], e = E[i]; if (e[2] < 0.02) continue;
    const ends = up ? [square(i, (i + n - 1) % n, true), square(i, (i + 1) % n, false)] : [null, null], lips = up ? [square(i, (i + n - 1) % n, true, 1), square(i, (i + 1) % n, false, 1)] : [null, null]; // a lip under the next pavement ends at the kerb of the next side: mitred it lay on the road as a triangle
    if (Math.abs(a[0] - b[0]) < 0.05 && Math.min(Math.abs(a[0] - m.x0), Math.abs(a[0] - m.x1)) < 0.1 || Math.abs(a[1] - b[1]) < 0.05 && Math.min(Math.abs(a[1] - m.z0), Math.abs(a[1] - m.z1)) < 0.1) continue; // map border: the apron joins here
    const tolE = (kind === 'wild' || kind === 'grass') && beside(G, a[0], a[1], b[0], b[1]) ? TOLS.road : TOLS[kind], full = (x, z) => fills(x - e[0] * 0.06, z - e[1] * 0.06), P = [a]; if (fills) { const n1 = Math.max(1, Math.ceil(e[2] / 0.05)), at = i2 => [a[0] + (b[0] - a[0]) * i2 / n1, a[1] + (b[1] - a[1]) * i2 / n1]; let was = full(...at(0.5)), from = a; for (let i2 = 1; i2 < n1; i2++) { const now = full(...at(i2 + 0.5)); if (now !== was) { const c = at(i2); follow(G, from, c, P, tolE, decks); from = c; was = now; } } follow(G, from, b, P, tolE, decks); } else follow(G, a, b, P, tolE, decks); let s = run; run += e[2];
    if (up && (onIsle((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) || onIsland((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))) { const cuts = P.map(p => Math.hypot(p[0] - a[0], p[1] - a[1])); for (let c = Math.ceil(s + 1e-3); c < s + e[2]; c++) cuts.push(c - s); cuts.sort((x, y) => x - y); P.length = 0; for (const c of cuts) { const o = P[P.length - 1], p = [a[0] + (b[0] - a[0]) * c / e[2], a[1] + (b[1] - a[1]) * c / e[2]]; if (!o || Math.hypot(p[0] - o[0], p[1] - o[1]) > 0.012) P.push(p); } } // blocks of 1 m
    for (let k = 0; k < P.length - 1; k++) {
      const p = P[k], q = P[k + 1], L = Math.hypot(q[0] - p[0], q[1] - p[1]), mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2; s += L; if (L < 0.01 || decks.isCut(mx, mz) || hangs(ctx.city, mx, mz) || Math.abs(G.heightAt(p[0], p[1]) - G.heightAt(q[0], q[1])) > 2 && (hangs(ctx.city, p[0], p[1], 0.3) || hangs(ctx.city, q[0], q[1], 0.3)) || fills && !full(mx, mz)) continue;
      const f = (i2, t) => { const u = M[i], v = M[(i + 1) % n], w = Math.hypot(P[i2][0] - a[0], P[i2][1] - a[1]) / e[2]; return w < 1e-3 ? u : w > 0.999 ? v : [e[0], e[1]]; }, butt = (i2, T = ends) => { const w = Math.hypot(P[i2][0] - a[0], P[i2][1] - a[1]) / e[2]; return (w < 1e-3 ? T[0] : w > 0.999 ? T[1] : null) ?? f(i2); };
      let nb = G.surfaceAt(mx + e[0] * 0.5, mz + e[1] * 0.5); if (nb === null && (nb = G.surfaceAt(mx + e[0] * 0.95, mz + e[1] * 0.95)) === null) nb = G.isWater(mx + e[0] * 2, mz + e[1] * 2) ? 'water' : kind === 'sidewalk' && OPEN_END.some(q => Math.hypot(mx - q[0], mz - q[1]) < 1.2) ? 'road' : 'building';
      if (up && !RAISED[nb] && nb !== 'building' && nb !== 'water' && paved(mx + e[0] * 0.06, mz + e[1] * 0.06)) nb = 'sidewalk'; /* the pavement goes on: its kerb stands at the outer edge of the strip */ if (only && (RAISED[nb] || nb === 'building' || nb === 'water')) continue;
      const flat = kind === 'sidewalk' || kind === 'pedestrian', rp = flat ? G.kerbDrop(p[0], p[1]) : 0, rq = flat ? G.kerbDrop(q[0], q[1]) : 0, hp = G.heightAt(p[0], p[1]) - rp, hq = G.heightAt(q[0], q[1]) - rq; if (up && Math.abs(hp - hq) > Math.max(0.8, L * 0.7)) continue; // an area of the map that runs through a retaining wall: no kerb up the wall
      const strip = (soup, prof, col, lipKind, lay = 0, np = f(k), nq = f(k + 1)) => { // prof: [outward, y, ny, nout] ...
        let A = -1, B = -1, arc = prof[0][0], pr = prof[0]; for (const [o, y, ny, no, soil = 0] of prof) {
          arc += Math.hypot(o - pr[0], y - pr[1]); pr = [o, y]; const uvp = lipKind ? [code, ang] : [s - L, arc], uvq = lipKind ? [code, ang] : [s, arc], c = lipKind ? [centre, tint, soil, 1] : col, earth = lipKind && key === 'soft', at = (P0, n0) => { const x = P0[0] + n0[0] * o, z = P0[1] + n0[1] * o; return earth ? normalAt(G, x, z) : [e[0] * no, ny, e[1] * no]; } /* on a bank the lip lies along the ground: level and facing up it stood out of the rock as a green ribbon */;
          const own = (P0, n0, h0) => { const y0 = G.heightAt(P0[0] + n0[0] * o, P0[1] + n0[1] * o); return Math.abs(y0 - h0) > 1.2 && hangs(ctx.city, P0[0], P0[1], 0.5) ? h0 : y0; } /* the outer edge already lies on top of the wall: the strip stood up along it like a board */, yp = lay ? own(p, np, hp) : hp, yq = lay ? own(q, nq, hq) : hq; const a1 = soup.vert(p[0] + np[0] * o, yp + y, p[1] + np[1] * o, ...at(p, np), ...uvp, ...c), b1 = soup.vert(q[0] + nq[0] * o, yq + y, q[1] + nq[1] * o, ...at(q, nq), ...uvq, ...c);
          if (A >= 0) soup.quad(A, B, b1, a1); A = a1; B = b1;
        }
      };
      if (kind === 'parking') key = lotSteep && lotBank(lotSteep, mx, mz) > 0 ? 'soft' : 'asphalt'; /* code 1 is wild ground there */ if (kind === 'rail') { const emb = embedded(mx, mz); key = emb ? 'asphalt' : 'soft'; code = 2; }
      if (kind === 'pedestrian') { const Z = { angle: 0 }; code = pavingZone(mx, mz, Z); if (code === 1) ang = Z.angle; } if (kind === 'sidewalk') code = bareWalk(G, mx, mz) ? 7 : walkCode(mx, mz);
      const soup = S.at(key, mx, mz);
      if (kind === 'grass' && nb !== 'wild' && nb !== 'grass') strip(soup, [[-0.34, off + 0.001, 1, 0, 0], [-0.12, off + 0.004, 1, 0, 0.75], [-0.02, off + 0.003, 1, 0, 1]], null, true, 1); // trodden earth along the edge of a lawn
      if (nb === 'building') strip(soup, [[-0.02, off, 1, 0], [0.4, off - 0.02, 1, 0]], null, true);
      else strip(soup, up && nb !== 'water' && !RAISED[nb] ? (flat && G.flush(mx, mz) > 0.9 ? [[-0.02, off, 1, 0], [0.2, off - 0.05, 1, 0]] : [[-0.02, off, 1, 0], [0.012, -0.08, 1, 0]]) : nb !== 'water' && nb !== 'steps' && Math.abs((OFFSET[nb] ?? 9) - off) < 0.012 ? [[-0.02, off - 0.001, 1, 0], [0.07, off - 0.007, 1, 0], [0.16, off - 0.034, 1, 0], [0.175, off - 0.15, 1, 0] /* down under the neighbour: grass is divided more coarsely than asphalt and stood up to 12 cm above it */] : [[-0.02, off, 1, 0], [0.16, off - 0.12, 1, 0]], null, true, key === 'soft' ? 1 : 0, ...(up && RAISED[nb] ? [butt(k, lips), butt(k + 1, lips)] : [])); // the shallow lip closes the seam to a neighbour of the same height; behind a kerb the lip drops straight down, or it would lie on the road
      if (up && nb !== 'building' && nb !== 'water' && !RAISED[nb] && !(flat && G.flush(mx, mz) > 0.9)) {
        const st = nb === 'road' || nb === 'parking'; if (!st && slopes && slopes.at(mx, mz) > 0) continue; /* no edging stones in the middle of a bank */ const w = st ? 0.24 : 0.09, t = OFFSET[kind] + (Math.max(rp, rq) > 0.003 ? 0.010 : 0.004) /* where the kerb sinks to the road the finer pavement stood up to 5 mm over the stone and hid all but its edge */, z = (OFFSET[nb] ?? 0) - 0.05;
        strip(S.at('kerb', mx, mz), [[-w, t - 0.003, 1, 0], [-0.006, t + 0.001, 0.97, 0.24], [0.022, t - 0.012, 0.72, 0.69], [0.034, t - 0.038, 0.28, 0.96], [0.044, z, 0, 1]] /* the round edge begins only where the pavement ends (o = 0): further in, the pavement came out of the top of the stone as a strip 2 cm wide */, st && onIsland(mx, mz) ? (Math.floor(s - L / 2) % 2 ? [0.80, 0.54, 0.05, 1] : [0.95, 0.94, 0.91, 1]) : st && onIsle(mx, mz) ? (Math.floor(s - L / 2) % 2 ? [0.52, 0.085, 0.07, 1] : [0.95, 0.94, 0.91, 1]) : st ? GRANITE : EDGING, 0, 0, butt(k), butt(k + 1));
      }
    }
  }
}

export function buildQuays(ctx, S, decks) {
  gravelBanks(ctx, S);
  const { city, ground: G, colliders } = ctx, m = city.meta, COP = [0.80, 0.77, 0.70, 0.6];
  for (const poly of city.land) for (const ring of [poly.ring, ...poly.holes]) {
    const n = ring.length; let run = 0, since = 9;
    const E = ring.map((p, i) => { const q = ring[(i + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1e-6; return [dz / L, -dx / L, L]; });
    const M = E.map((e, i) => { const p = E[(i + n - 1) % n]; let x = e[0] + p[0], z = e[1] + p[1]; const l = Math.hypot(x, z); if (l < 0.3) return [e[0], e[1]]; x /= l; z /= l; const c = Math.max(0.55, x * e[0] + z * e[1]); return [x / c, z / c]; });
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n], e = E[i]; if (e[2] < 0.02) continue;
      const onB = (v, w, lo, hi) => Math.abs(v - w) < 0.1 && Math.min(Math.abs(v - lo), Math.abs(v - hi)) < 0.15; if (onB(a[0], b[0], m.x0, m.x1) || onB(a[1], b[1], m.z0, m.z1)) { run += e[2]; continue; }
      const P = [a]; follow(G, a, b, P, 0.03, decks); let s = run; run += e[2];
      for (let k = 0; k < P.length - 1; k++) {
        const p = P[k], q = P[k + 1], L = Math.hypot(q[0] - p[0], q[1] - p[1]), mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2, s0 = s; s += L; if (L < 0.01) continue;
        const w = Math.hypot(p[0] - a[0], p[1] - a[1]) < 1e-3 ? M[i] : e, v = Math.hypot(q[0] - b[0], q[1] - b[1]) < 1e-3 ? M[(i + 1) % n] : e;
        const kind = G.surfaceAt(mx - e[0] * 0.6, mz - e[1] * 0.6), off = OFFSET[kind] ?? 0.02, hp = G.heightAt(p[0] - e[0] * 0.12, p[1] - e[1] * 0.12) + off, hq = G.heightAt(q[0] - e[0] * 0.12, q[1] - e[1] * 0.12) + off, wy = waterAt(city, mx + e[0] * 1.2, mz + e[1] * 1.2), bot = wy < 0.6 ? -4 : wy - 2;
        const deck = decks.hit(mx, mz, 0.3, d => !d.tunnel), under = deck && deck.y < hp + 0.9;
        const rough = (kind === 'wild' || kind === 'grass') , soup = S.at(rough ? 'rock' : 'stone', mx, mz), col = rough ? [0.8, 0.8, 0.78] : [0.92, 0.9, 0.86];
        const at = (r, t, o, y) => [r[0] + t[0] * o, y, r[1] + t[1] * o];
        const strip = (so, prof, c, vo = 0) => { let A = -1, B = -1, arc = prof[0][0] - 0.06, pr = prof[0]; for (const [o, y0, y1, ny, no] of prof) { arc += Math.hypot(o - pr[0], y0 - pr[1]); pr = [o, y0]; const pa = at(p, w, o, y0), pb = at(q, v, o, y1), l = Math.hypot(ny, no) || 1, a1 = so.vert(...pa, e[0] * no / l, ny / l, e[1] * no / l, s0, vo ? arc : y0, ...c), b1 = so.vert(...pb, e[0] * no / l, ny / l, e[1] * no / l, s, vo ? arc : y1, ...c); if (A >= 0) so.quad(A, B, b1, a1); A = a1; B = b1; } };
        if (rough) { const j = 0.5 + noise(mx * 0.4, mz * 0.4) * 1.4; strip(soup, [[-0.3, hp - 0.02, hq - 0.02, 1, 0.3], [0.35, hp - 0.25, hq - 0.25, 1, 1], [0.6 + j, (hp + wy) / 2, (hq + wy) / 2, 0.8, 1], [1.6 + j * 1.3, wy - 0.6, wy - 0.6, 0.7, 1], [2.4 + j * 1.5, bot, bot, 0.5, 1]], col); }
        else {
          const c = under ? 0.9 : 0; strip(soup, [[0, hp - 0.02 - c, hq - 0.02 - c, 0, 1], [0.04, bot, bot, 0, 1]], col);
          if (!under) strip(S.at('kerb', mx, mz), [[-0.62, hp - 0.02, hq - 0.02, 1, 0], [-0.6, hp + 0.012, hq + 0.012, 1, 0], [0.05, hp + 0.012, hq + 0.012, 1, 0], [0.09, hp - 0.02, hq - 0.02, 0.7, 0.7], [0.1, hp - 0.3, hq - 0.3, 0, 1], [-0.02, hp - 0.31, hq - 0.31, -1, 0.1]], COP, 1);
          since += L; if (!under && since > 14 && wy < 0.6 && (kind === 'pedestrian' || kind === 'paved' || kind === 'road' || kind === 'sidewalk') && hp < 4) { since = 0; const bx = mx - e[0] * 0.42, bz = mz - e[1] * 0.42; if (!decks.hit(bx, bz, 1.2, d => !d.tunnel) && G.surfaceAt(bx, bz) !== 'road') bollard(S.at('metal', mx, mz), mx - e[0] * 0.42, (hp + hq) / 2, mz - e[1] * 0.42); }
        }
        if (!under) { const g = Math.min(hp, hq); colliders.addSegment(p[0], p[1], q[0], q[1], g - 3, Math.max(hp, hq) + 0.5, 'quay'); }
      }
    }
  }
}
function bollard(so, x, y, z) { // cast-iron mooring bollard
  const pr = [[0.2, 0], [0.2, 0.04], [0.12, 0.07], [0.11, 0.3], [0.19, 0.38], [0.2, 0.44], [0.12, 0.5], [0, 0.51]], c = [0.09, 0.09, 0.1], N = 10; let last = null;
  pr.forEach(([r, h], i) => { const a = pr[Math.max(0, i - 1)], b = pr[Math.min(pr.length - 1, i + 1)], ny = a[0] - b[0], nr = b[1] - a[1], l = Math.hypot(ny, nr) || 1, row = []; for (let k = 0; k <= N; k++) { const t = k / N * Math.PI * 2, cx = Math.cos(t), sz = Math.sin(t); row.push(so.vert(x + cx * r, y + h, z + sz * r, cx * nr / l, ny / l, sz * nr / l, 0, 0, ...c)); } if (last) for (let k = 0; k < N; k++) so.quad(last[k], row[k], row[k + 1], last[k + 1]); last = row; });
}
