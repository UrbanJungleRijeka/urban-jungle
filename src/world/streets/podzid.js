// Sharp steps in the ground: retaining walls where the street lies low and the gardens or a second street lie high, with nothing in between. Plain JS, used by core/ground.js, the bake and the decode worker.
// The heightfield has 2 m cells, so a wall would become a ramp. Every cell a wall runs through therefore knows two heights per corner, below and above, and a point takes the ones of its own side of the wall.
// "Up" is always on the left of the line. Placed by eye after docs/review/compare_a.md and compare_b.md; lengths and heights are ours.
import { waterAt } from './levels.js';
import { noise } from './noise.js';
const st = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Walls along a street. up: rough direction from the street to the wall; x: range; off: metres from the edge of the carriageway; rise: the most it may hold (none = free-standing, h = its height); reach: how far behind the wall the ground gives its level; level: the foot is as high as the street, whatever slope the terrain has there */
const ALONG = [
  { street: 'Pomerio', at: [-237, -305], up: [0, -1], x: [-279, -222], off: 2.6, rise: 3.2, reach: 14, style: 'rubble', niches: 1, fence: 1.2 },
  { street: 'Pomerio', at: [-237, -305], up: [0, -1], x: [-315, -279.5], off: 5.6, rise: 3.0, reach: 13, style: 'rubble', niches: 1, fence: 1.2 },
  { street: 'Laginjina ulica', at: [-163, -439], up: [0.8, -0.6], x: [-206, -150], off: 2.4, rise: 1.9, reach: 12, style: 'rubble' },
  { street: 'Laginjina ulica', at: [-163, -439], up: [0.8, -0.6], x: [-149, -116], off: 2.4, rise: 1.9, reach: 12, style: 'concrete' },
  { street: 'Laginjina ulica', at: [-163, -439], up: [-0.8, 0.6], x: [-206, -138], off: 2.4, h: 1.6, style: 'rubble' },
  { street: 'Šetalište Joakima Rakovca', at: [1038, -42], up: [0.8, -0.6], x: [938, 1204], off: 2.3, rise: 2.7, reach: 13, style: 'honey', balusters: 1 },
  { street: 'Bulevar oslobođenja', at: [688, 47], up: [0.5, -0.86], x: [640, 746], off: 2.5, rise: 2.5, reach: 12, style: 'ashlar', fence: 1.1 },
  { street: 'Ružićeva', at: [559, -114], up: [0.6, 0.8], x: [556, 598], off: 1.9, rise: 5, reach: 9, style: 'concrete', parapet: 1 },
  { street: 'Ružićeva', at: [640, -186], up: [0.6, 0.8], x: [598, 662], off: 2, rise: 5, reach: 9.5, style: 'concrete', parapet: 0.9 },
  { street: 'Kumičićeva ulica', at: [1342, 505], up: [0.4, -0.9], x: [1326.5, 1357], off: 1.1, rise: 7, reach: 5, level: 1, style: 'concrete', parapet: 0.9 }, // a lane runs 3 to 6 m higher, four metres beside the street
  { street: 'Vidikovac', at: [1016, 41], up: [-0.7, 0.7], x: [925, 1172], off: 1.9, h: 0.75, style: 'rubble', open: [974.7, 1.96, 0.78, 0.63, 2.62] }, // open: the whole front of the garage 378436955 and half a metre on each side (buildings, 25 Dec); middle, direction along the street, half length
  { street: 'Ulica Nikole Tesle', at: [-883, -500], up: [0.85, 0.5], x: [-906, -853], off: 2.7, h: 1.35, style: 'ashlar' },
  { street: 'Školjić', at: [384, -140], up: [0.3, -0.95], x: [343, 424], off: 1.5, h: 0.5, style: 'rubble' },
  { street: 'Vodovodna ulica', at: [534.3, -291.9], up: [-0.5, -0.87], x: [518, 554], off: 2.35, rise: 2.4, reach: 11, style: 'old', fence: 1.2 }, // compare_d.md S57, compare_l.md l20, compare_o.md n32: retaining wall clearly higher than a person directly at the pavement, mesh fence on top, rock behind. Line = back edge of our pavement, from 2 m beside house 1098555177 (started nearer, the step leaked into the road profile by 5 cm: check the road after every change here); height = what our terrain model reaches 11 m behind it, 2.4 m at most; grey old stone after n32; the paintings of the real wall are left out
  { street: 'Ulica žrtava fašizma', at: [142, -103], up: [0.6, -0.8], x: [124, 154], off: 3.1, h: 2.7, style: 'dark', pillars: 5 },
];
/** Strossmayerova: Križanićeva and its houses stand up to 2.6 m higher than the terrain model says. Follows the mapped retaining wall between the two streets. */
const LIFT = { d: 2.6, rise: [8, 75], fall: [160, 219], flat: 26, end: 48 };
/** Lane to sv. Vid: its end lies higher than the cathedral floor (stair), and higher still a grass bank behind a rubble wall */
const VID = { lane: 0.6, wall: [[118.4, -28.8], [129.3, -26.7], [129.7, -30.5], [130, -39]], level: 1.5 };

/** Trinajstićeva, side of the lower street (compare_l.md l30, compare_m.md m43, Sep 2026): a narrow asphalt pavement and behind it one low rubble wall with a thick flat stone cap, without a gap. Line: 2.3 to 3.6 m behind the edge of our own carriageway, as the pieces of wall that stood here before; how far down it goes, and 0.75 m of height: our own choice. The pavement behind it lies as high as the road; before, it sloped down into the lower street */
const TRI = [[15.2, -314.4], [16.06, -312.65], [16.85, -310.85], [18.03, -309.31], [19.16, -307.72], [20.2, -306.1], [21.24, -304.43], [22.76, -303.12], [24.09, -301.65], [25.18, -300.05], [26.17, -298.37], [27.2, -296.72], [28.22, -295.08], [29.23, -293.43], [30.23, -291.77], [31.2, -290.09], [32.23, -288.45], [33.25, -286.8], [35.35, -283.55], [37.4, -280.3], [39.7, -277.1], [42, -273.9], [43.2, -272.1]];

export const walk = P => { const c = [0]; for (let k = 1; k < P.length; k++) c.push(c[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1])); return c; };
/** nearest point of a polyline [[x, z]]: [distance, metres along, side > 0 = left] */
const LEN = new WeakMap(), lens = P => { let l = LEN.get(P); if (!l || l.length !== P.length) { l = new Float64Array(P.length); for (let k = 1; k < P.length; k++) l[k] = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]) || 1e-9; LEN.set(P, l); } return l; };
export function near(P, cum, x, z) {
  let b = null, bd = 1e9; const ln = lens(P);
  for (let k = 1; k < P.length; k++) {
    const a = P[k - 1], q = P[k], dx = q[0] - a[0], dz = q[1] - a[1], L = ln[k], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / L / L)), ox = x - a[0] - dx * t, oz = z - a[1] - dz * t; if (ox * ox + oz * oz > (bd + 1e-6) * (bd + 1e-6) * 1.000000001) continue; const d = Math.hypot(ox, oz), s = ((x - a[0]) * dz - (z - a[1]) * dx) / L;
    if (d < bd - 1e-7 || (d < bd + 1e-7 && Math.abs(s) > Math.abs(b[2]))) { bd = d; b = [d, cum[k - 1] + L * t, s]; }
  }
  return b;
}
export class Steps {
  constructor(meta) { this.m = meta; this.flag = new Uint8Array(meta.nx * meta.nz); this.seg = new Map(); this.lu = new Map(); }
  /** the same from a copy that went through postMessage */
  static from(o) { return o ? Object.assign(Object.create(Steps.prototype), o) : null; }
  /** the same as plain lists for a file (tools/bake_ground.mjs), and back. A cell is flagged when it has pieces of a wall */
  pack() { return { seg: [...this.seg], lu: [...this.lu], flat: [...this.flat] }; }
  static unpack(o, meta) { const s = new Steps(meta); s.seg = new Map(o.seg); s.lu = new Map(o.lu); for (const k of s.seg.keys()) s.flag[k] = 1; s.flat = new Set(o.flat); return s; }
  /** height in cell k (corner fractions a, b), in units of the heightfield */
  height(h, k, a, b, x, z) {
    const S = this.seg.get(k), nx = this.m.nx; let bd = 1e9, side = 0;
    for (let i = 0; i < S.length; i += 4) {
      const ax = S[i], az = S[i + 1], dx = S[i + 2] - ax, dz = S[i + 3] - az, L2 = dx * dx + dz * dz, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / L2)), ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez, s = ((x - ax) * dz - (z - az) * dx) / Math.sqrt(L2);
      if (d < bd - 1e-7 || (d < bd + 1e-7 && Math.abs(s) > Math.abs(side))) { bd = d; side = s; }
    }
    const u = side > 0 ? 1 : 0, c = q => { const e = this.lu.get(q); return e ? e[u] : h[q]; };
    return (c(k) * (1 - a) + c(k + 1) * a) * (1 - b) + (c(k + nx) * (1 - a) + c(k + nx + 1) * a) * b;
  }
  /** land stays as it is on the left of P; on the right the ground becomes low(n) (metres) as far as 8 m out */
  bank(h, P, cum, low) {
    const m = this.m, X = span(P, 0), Z = span(P, 1); for (let j = Math.floor((Z[0] - 8 - m.z0) / m.cell); j <= (Z[1] + 8 - m.z0) / m.cell; j++) for (let i = Math.floor((X[0] - 8 - m.x0) / m.cell); i <= (X[1] + 8 - m.x0) / m.cell; i++) { const x = m.x0 + i * m.cell, z = m.z0 + j * m.cell, q = j * m.nx + i, n = near(P, cum, x, z), end = n[1] < 1e-3 || n[1] > cum[cum.length - 1] - 1e-3; if (n[0] > (n[2] < 0 ? 8 : 3.2) || (end && n[0] > 3)) continue; const hi = this.lu.get(q)?.[1] ?? h[q], y = Math.round((low(n) + 10) * 200); if (n[0] < 3.2) this.lu.set(q, [y, hi]); if (n[2] < 0) h[q] = y; }
    this._cells(P, cum);
  }
  /** P: [[x, z]] with the high side on the left. up(x, z, low, n, q) gives the height above the wall (metres) for a grid point of natural height low; far: how many metres behind the wall the ground changes */
  add(h, P, up, far) {
    const m = this.m, cum = walk(P), xs = P.map(p => p[0]), zs = P.map(p => p[1]), R = far + 1, set = [];
    const i0 = Math.max(1, Math.floor((Math.min(...xs) - R - m.x0) / m.cell)), i1 = Math.min(m.nx - 2, Math.ceil((Math.max(...xs) + R - m.x0) / m.cell)), j0 = Math.max(1, Math.floor((Math.min(...zs) - R - m.z0) / m.cell)), j1 = Math.min(m.nz - 2, Math.ceil((Math.max(...zs) + R - m.z0) / m.cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = m.x0 + i * m.cell, z = m.z0 + j * m.cell, n = near(P, cum, x, z), q = j * m.nx + i; if (n[0] > R || (n[2] <= 0 && n[0] > 3.2)) continue;
      const lo = h[q]; set.push([q, lo, Math.round((up(x, z, lo / 200 - 10, n, q) + 10) * 200), n[0], n[2] > 0]);
    }
    for (const [q, lo, y, d, left] of set) { if (left) h[q] = y; if (d < 3.2) this.lu.set(q, [lo, y]); }
    this._cells(P, cum);
  }
  _cells(P, cum) {
    const m = this.m; for (let k = 1; k < P.length; k++) {
      const a = P[k - 1], b = P[k]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.02) continue;
      for (let j = Math.floor((Math.min(a[1], b[1]) - m.z0) / m.cell) - 2; j <= (Math.max(a[1], b[1]) - m.z0) / m.cell + 2; j++) for (let i = Math.floor((Math.min(a[0], b[0]) - m.x0) / m.cell) - 2; i <= (Math.max(a[0], b[0]) - m.x0) / m.cell + 2; i++) {
        const q = j * m.nx + i, x = m.x0 + (i + 0.5) * m.cell, z = m.z0 + (j + 0.5) * m.cell; if (near(P, cum, x, z)[0] > 1.45 || near([a, b], [0, 1], x, z)[0] > 3.2) continue;
        this.flag[q] = 1; if (!this.seg.has(q)) this.seg.set(q, []); this.seg.get(q).push(a[0], a[1], b[0], b[1]);
      }
    }
  }
}

/** Gravel and green banks between the walls of the lower Rječina: runs of points along the water's edge {x, z, nx, nz (towards the water), D width, wy water level}. Wide at some places, gone at others */
const banks = new WeakMap();
export function riverBanks(city) {
  if (banks.has(city)) return banks.get(city); const out = [], roads = []; for (const e of city.edges) for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], b = e.pts[k]; if (Math.max(a[0], b[0]) > 430 && Math.min(a[0], b[0]) < 525 && Math.max(a[2], b[2]) > -155 && Math.min(a[2], b[2]) < 10) roads.push([[a[0], a[2]], [b[0], b[2]], e.w / 2 + 2.6]); }
  for (const g of city.land) for (const ring of [g.ring, ...g.holes]) {
    const n = ring.length; let run = []; const end = () => { if (run.length > 4) { run[0].D = run[run.length - 1].D = 0.3; out.push(run); } run = []; };
    for (let i = 0; i <= n; i++) {
      const a = ring[i % n], b = ring[(i + 1) % n], o = ring[(i + n - 1) % n], c = ring[(i + 2) % n]; if (a[0] < 436 || a[0] > 520 || a[1] > 4 || a[1] < -150 || b[1] > 4 || b[1] < -150 || b[0] < 436 || b[0] > 520) { end(); continue; }
      const N = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1e-6; return [(q[1] - p[1]) / L, -(q[0] - p[0]) / L]; }, e0 = N(o, a), e1 = N(a, b), e2 = N(b, c), mix = (u, v) => { const x = u[0] + v[0], z = u[1] + v[1], L = Math.hypot(x, z) || 1; return [x / L, z / L]; }, m0 = mix(e0, e1), m1 = mix(e1, e2), L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(L / 2));
      for (let j = 0; j < k; j++) { const t = j / k, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; let nx = m0[0] + (m1[0] - m0[0]) * t, nz = m0[1] + (m1[1] - m0[1]) * t; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; const D = Math.max(0, noise(x * 0.05 + 3, z * 0.05 + (nx > 0 ? 40 : 0)) * 1.75 - 0.42) * 5, wy = waterAt(city, x + nx * 1.5, z + nz * 1.5); if (D < 0.7 || wy < 0.05 || roads.some(([p, q, r]) => near([p, q], [0, 1], x, z)[0] < r)) { end(); continue; } run.push({ x, z, nx, nz, D, wy }); }
    } end();
  } banks.set(city, out); return out;
}
const span = (r, k) => [Math.min(...r.map(p => p[k])), Math.max(...r.map(p => p[k]))];
const resample2 = (P, max) => { const o = [P[0]]; for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / max); for (let i = 1; i <= n; i++) o.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); } return o; };
const edgeNear = (city, name, [x, z]) => { let b = null, bd = 60; for (const e of city.edges) if (e.name === name && !e.layer) for (const p of e.pts) { const d = Math.hypot(p[0] - x, p[2] - z); if (d < bd) { bd = d; b = e; } } return b; };
/** wall lines beside a street, high side on the left, cut where houses, streets or stairs are in the way */
function beside(city, w, e) {
  const Q = e.pts, D = e.w / 2 + w.off, raw = [], k0 = Math.max(1, Q.findIndex(p => Math.hypot(p[0] - w.at[0], p[2] - w.at[1]) < 7)), mx = Q[k0][0] - Q[k0 - 1][0], mz = Q[k0][2] - Q[k0 - 1][2], g = -mz * w.up[0] + mx * w.up[1] > 0 ? 1 : -1; // +1: right of the street's direction
  for (let k = 0; k < Q.length; k++) { const a = Q[Math.max(0, k - 2)], b = Q[Math.min(Q.length - 1, k + 2)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; raw.push([Q[k][0] - (b[2] - a[2]) / L * D * g, Q[k][2] + (b[0] - a[0]) / L * D * g]); }
  const P = g > 0 ? raw.reverse() : raw, line = []; for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]))); for (let i = 0; i < n; i++) line.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); }
  const X = span(line, 0), Z = span(line, 1), hit = (ax, bx, az, bz) => bx > X[0] - 8 && ax < X[1] + 8 && bz > Z[0] - 8 && az < Z[1] + 8;
  const houses = city.buildings.filter(b => !(b.minH >= 3) && b.type !== 'roof' && hit(...span(b.ring, 0), ...span(b.ring, 1))), roads = [];
  for (const o of city.edges) if (o !== e && !o.layer) for (let k = 1; k < o.pts.length; k++) { const a = o.pts[k - 1], b = o.pts[k]; if (hit(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2]))) roads.push([a[0], a[2], b[0], b[2], o.w / 2 + (o.name === e.name ? 1.2 : 0.7)]); }
  for (const l of city.lines) if (l.kind === 'steps' && !l.layer) for (let k = 1; k < l.pts.length; k++) roads.push([l.pts[k - 1][0], l.pts[k - 1][2], l.pts[k][0], l.pts[k][2], (l.w ?? 2.4) / 2 + 0.5]);
  const inside = (x, z) => houses.some(b => { const r = b.ring; let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; }), deep = w.rise ? 3.2 : 1;
  const free = (p, k) => {
    if (p[0] < w.x[0] || p[0] > w.x[1]) return false; const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L; for (let d = -0.8; d <= deep; d += 0.8) if (inside(p[0] + nx * d, p[1] + nz * d)) return false;
    return !roads.some(([ax, az, bx, bz, r]) => { const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1e-9))); return Math.hypot(p[0] - ax - dx * t, p[1] - az - dz * t) < r; });
  };
  const runs = []; let cur = []; line.forEach((p, k) => { if (free(p, k)) cur.push(p); else { if (cur.length > 7) runs.push(cur); cur = []; } }); if (cur.length > 7) runs.push(cur); const out = runs.map(r => r.filter((_, i) => i % 3 === 0 || i === r.length - 1)); if (!w.open) return out;
  const [ox, oz, ux, uz, hl] = w.open, u = p => Math.hypot(p[0] - ox, p[1] - oz) > 9 ? 99 : (p[0] - ox) * ux + (p[1] - oz) * uz, res = []; // an opening: the wall ends exactly at both lines, pieces shorter than 3 m fall away
  for (const r of out) { let c = []; const end = () => { if (c.length > 1 && walk(c)[c.length - 1] > 3) res.push(c); c = []; }, cross = (a, b, e) => { const t = (e - u(a)) / (u(b) - u(a)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }; r.forEach((p, k) => { const v = u(p), q = r[k - 1], b = q && u(q), out2 = Math.abs(v) >= hl; if (q && Math.abs(b) < 90 && Math.abs(v) < 90) { if (Math.abs(b) >= hl && (!out2 || b * v < 0)) { c.push(cross(q, p, Math.sign(b) * hl)); end(); } if (out2 && (Math.abs(b) < hl || b * v < 0)) c.push(cross(q, p, Math.sign(v) * hl)); } if (out2) c.push(p); }); end(); }
  return res;
}

/** Changes the heightfield and everything in the city data that stands on it; adds the walls to city.lines as type 'podzid'. fixed: grid points that must keep their height */
export function buildPodzidi(city, h, m, fixed) {
  const S = new Steps(m), H = (x, z) => { const u = (x - m.x0) / m.cell, v = (z - m.z0) / m.cell, i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * m.nx + i; return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + m.nx] * (1 - a) + h[k + m.nx + 1] * a) * b) / 200 - 10; };
  const put = (P, o) => city.lines.push({ kind: 'barrier', type: 'podzid', layer: 0, pts: P.map(p => [+p[0].toFixed(2), 0, +p[1].toFixed(2)]), ...o });
  // ---- the lane to sv. Vid: raised end, stair down to the cathedral floor, bank behind a wall
  {
    const f = (x, z) => VID.lane * st(129, 124.2, x) * st(104, 114, x) * st(-46, -34, z) * st(-13, -19, z);
    for (let z = -48; z <= -12; z += m.cell) for (let x = 102; x <= 130; x += m.cell) h[Math.round((z - m.z0) / m.cell) * m.nx + Math.round((x - m.x0) / m.cell)] += Math.round(f(x, z) * 200);
    for (const e of city.edges) if (!e.layer) for (const p of e.pts) if (p[0] > 102 && p[0] < 130 && p[2] > -48 && p[2] < -12) p[1] = +(p[1] + f(p[0], p[2])).toFixed(3);
    for (const l of city.lines) if (l.kind === 'steps' && Math.hypot(l.pts[0][0] - 133.1, l.pts[0][2] + 22.7) < 1) { l.pts = [[129.2, 14.6, -23], [124.2, 15.2, -23.7]]; l.w = 3; l.count = 5; l.rail = 1; }
    const P = VID.wall, cum = walk(P), len = cum[cum.length - 1], foot = H(124, -25); S.add(h, P, (x, z, lo, n) => lo + Math.max(0, foot + VID.level - lo) * st(116.4, 118.4, x) /* not in front of the house west of it */ * st(len, len - 7, n[1]) * st(13, 9, n[0]), 13); put(P, { style: 'rubble', parapet: 0.15 });
  }
  // ---- Trinajstićeva above Laginjina
  {
    const E = city.edges.filter(e => e.name === 'Trinajstićeva' && !e.layer && e.pts.some(p => p[0] > 5 && p[0] < 60 && p[2] > -330 && p[2] < -260)).map(e => ({ e, p: e.pts.map(p => [p[0], p[2]]), c: walk(e.pts.map(p => [p[0], p[2]])) })), len = walk(TRI)[TRI.length - 1];
    S.add(h, TRI, (x, z, lo, n) => { let b = null, bd = 9; for (const o of E) { const r = near(o.p, o.c, x, z), d = r[0] - o.e.w / 2; if (d < bd) { bd = d; b = [o, r[1]]; } } if (!b || bd < 0.05) return lo; const [o, s] = b; let k = 1; while (k < o.c.length - 1 && o.c[k] < s) k++; const t = Math.min(1, Math.max(0, (s - o.c[k - 1]) / (o.c[k] - o.c[k - 1] || 1))), y = o.e.pts[k - 1][1] + (o.e.pts[k][1] - o.e.pts[k - 1][1]) * t - 0.03 - 0.015 * Math.min(bd, 4); return lo + Math.max(0, y - lo) * st(0, 3, n[1]) * st(len, len - 4, n[1]) * st(0, 0.4, bd); }, 4.2);
    put(TRI, { style: 'rubble', parapet: 0.75, tight: 1, cap: 0.16 });
  }
  // ---- Strossmayerova
  const L17 = city.lines.find(l => l.type === 'retaining_wall' && Math.hypot(l.pts[0][0] - 513.1, l.pts[0][2] - 19.4) < 2 && l.pts.length > 8);
  if (L17) {
    let P = resample2(L17.pts.slice(0, -1).map(p => [p[0], p[2]]), 8); const K = edgeNear(city, 'Križanićeva ulica', [550, 60]), kp = K?.pts.map(p => [p[0], p[2]]); // along the bottom the mapped line runs through the lower carriageway: there it keeps to the edge of the upper street
    if (K) P = P.map((p, k) => { if (p[0] > 556) return p; const a = P[Math.max(0, k - 1)], b = P[k + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), d = Math.max(0, Math.min(3.4, near(kp, walk(kp), p[0], p[1])[0] - K.w / 2 - 0.45)); return [p[0] + (b[1] - a[1]) / L * d, p[1] - (b[0] - a[0]) / L * d]; });
    P = P.map((p, k) => { const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]), s = 0.45 * st(560, 572, p[0]) * st(612, 603, p[0]); return [p[0] - (b[1] - a[1]) / L * s, p[1] + (b[0] - a[0]) / L * s]; }); // half a metre clear of Križanićeva
    const cum = walk(P), f = n => LIFT.d * st(LIFT.rise[0], LIFT.rise[1], n[1]) * st(LIFT.fall[1], LIFT.fall[0], n[1]) * st(LIFT.end, LIFT.flat, n[0]), lift = (x, z) => { if (x < 470 || x > 740 || z < -20 || z > 250) return 0; const n = near(P, cum, x, z); return n[2] > 0 ? f(n) : 0; };
    const kc = kp && walk(kp), upper = (x, z, lo, n) => { if (!kp || n[2] > 0) return lo; const r = near(kp, kc, x, z); if (r[0] > K.w / 2 + 4.5 || r[1] < 1 || r[1] > kc[kc.length - 1] - 1) return lo; let k = 1; while (k < kc.length - 1 && kc[k] < r[1]) k++; const t = (r[1] - kc[k - 1]) / (kc[k] - kc[k - 1] || 1), y = K.pts[k - 1][1] + (K.pts[k][1] - K.pts[k - 1][1]) * t; return Math.abs(y - lo) < 3 ? Math.max(lo, y) : lo; }; S.add(h, P, (x, z, lo, n) => upper(x, z, lo, n) + f(n), LIFT.end); city.lines.splice(city.lines.indexOf(L17), 1); put(P, { style: 'ashlar', parapet: 0.75, full: [[524, 520], [598, 603]] /* from x to x back to 1 m: there the road three metres away stands higher than the strip along the wall */, buttress: 6, tight: 1, hedge: 58 }); /* hedge: north of z 58 a low concrete edge and a hedge, south of it a stone balustrade (podzid_mesh.js), all below the top of the solid. N8 (Sep 2026): low towards Križanićeva; not lower than 0.75 m, a lower wall does not stop a car (r09, d10) */
    const up = p => { const d = lift(p[0], p[2]); if (d) p[1] = +(p[1] + d).toFixed(3); }; for (const e of city.edges) if (!e.layer) e.pts.forEach(up); city.nodes.forEach(up); for (const l of city.lines) if (l.type !== 'podzid') l.pts.forEach(up); for (const p of city.points) { const d = lift(p.x, p.z); if (d) p.y = +(p.y + d).toFixed(3); }
    for (const b of city.buildings) { let x = 0, z = 0; for (const p of b.ring) { x += p[0] / b.ring.length; z += p[1] / b.ring.length; } const d = lift(x, z); if (d > 0.02) { b.y0 = +(b.y0 + d).toFixed(2); b.y1 = +(b.y1 + d).toFixed(2); } }
  }
  // the lower street has four lanes between this wall and the houses: a little narrower and further from the wall than mapped, or the left lane runs into it
  for (const e of city.edges) if (e.w > 11 && Math.hypot(e.pts[e.pts.length - 1][0] - 548, e.pts[e.pts.length - 1][2] - 75.1) < 2) e.w = 8.6; // Smokvine Tvrdog comes in here: its left lane swings towards the wall
  for (const e of city.edges) if (e.name === 'Strossmayerova ulica' && e.w > 13 && Math.hypot(e.pts[0][0] - 548, e.pts[0][2] - 75.1) < 2) { const n = e.pts.length; e.w = 11.6; e.pts = e.pts.map((p, k) => { const a = e.pts[Math.max(0, k - 1)], b = e.pts[Math.min(n - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, s = 0.7 * st(0, 1.5, k) * st(n - 1, n - 9, k); return [+(p[0] - (b[2] - a[2]) / L * s).toFixed(3), p[1], +(p[2] + (b[0] - a[0]) / L * s).toFixed(3)]; }); }
  if (L17) { // the old slope is gone at the foot of the wall: pavement level with the lower street
    const P = city.lines.find(l => l.type === 'podzid' && l.buttress).pts.map(p => [p[0], p[2]]), cum = walk(P), len = cum[cum.length - 1], X = span(P, 0), Z = span(P, 1), low = city.edges.filter(e => { if (e.layer || e.name === 'Križanićeva ulica' || !e.pts.some(p => p[0] > X[0] - 9 && p[0] < X[1] + 9 && p[2] > Z[0] - 9 && p[2] < Z[1] + 9)) return false; const q = e.pts[e.pts.length >> 1]; return e.name === 'Strossmayerova ulica' || near(P, cum, q[0], q[2])[2] < -2; }).map(e => ({ e, p: e.pts.map(p => [p[0], p[2]]), c: walk(e.pts.map(p => [p[0], p[2]])) }));
    for (let z = Math.ceil((Z[0] - 9 - m.z0) / m.cell) * m.cell + m.z0; z < Z[1] + 9; z += m.cell) for (let x = Math.ceil((X[0] - 9 - m.x0) / m.cell) * m.cell + m.x0; x < X[1] + 9; x += m.cell) {
      const q = Math.round((z - m.z0) / m.cell) * m.nx + Math.round((x - m.x0) / m.cell), n = near(P, cum, x, z), lu = S.lu.get(q); if (n[0] > 9 || (n[2] > 0 && !lu)) continue; let b = null, bd = 6.5;
      for (const o of low) { const r = near(o.p, o.c, x, z), d = r[0] - o.e.w / 2; if (d < bd) { bd = d; b = [o, r]; } } if (!b || (bd < 0 && !lu)) continue; bd = Math.max(0, bd);
      const [o, r] = b; let k = 1; while (k < o.c.length - 1 && o.c[k] < r[1]) k++; const t = Math.min(1, Math.max(0, (r[1] - o.c[k - 1]) / (o.c[k] - o.c[k - 1] || 1))), y = o.e.pts[k - 1][1] + (o.e.pts[k][1] - o.e.pts[k - 1][1]) * t + 0.02 * bd, f = st(0, 8, n[1]) * st(len, len - 8, n[1]) * st(6.5, 4.5, bd), old = n[2] > 0 ? lu[0] : h[q], v = Math.round(old + ((y + 10) * 200 - old) * f);
      if (lu) lu[0] = v; if (n[2] <= 0) h[q] = v;
    }
  }
  // ---- the wide flight at Trg Julija Klovića lies level across, whatever the coarse slope does beside it
  for (const l of city.lines) if (l.wide) { const P = l.pts.map(p => [p[0], p[2]]), cum = walk(P), N = 40, prof = []; for (let i = 0; i <= N; i++) { const s = cum[cum.length - 1] * i / N; let k = 1; while (k < P.length - 1 && cum[k] < s) k++; const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1]); prof.push(H(P[k - 1][0] + (P[k][0] - P[k - 1][0]) * t, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t)); }
    const w = l.w / 2, len = cum[cum.length - 1]; for (let z = -8; z <= 28; z += m.cell) for (let x = 52; x <= 82; x += m.cell) { const n = near(P, cum, x, z), q = Math.round((z - m.z0) / m.cell) * m.nx + Math.round((x - m.x0) / m.cell), i = n[1] / len * N, a = Math.min(N - 1, Math.floor(i)); const f = st(w + 4.5, w + 1.2, n[0]); h[q] = Math.round(h[q] + (((prof[a] + (prof[a + 1] - prof[a]) * (i - a)) + 10) * 200 - h[q]) * f); } }
  // ---- banks inside the walls of the Rječina: the ground drops at the wall, then slopes into the water
  for (const r of riverBanks(city)) { const P = r.map(q => [q.x, q.z]).reverse(), Q = [...r].reverse(), cum = walk(P); S.bank(h, P, cum, (n) => { let k = 1; while (k < P.length - 1 && cum[k] < n[1]) k++; const t = Math.min(1, Math.max(0, (n[1] - cum[k - 1]) / (cum[k] - cum[k - 1] || 1))), a = Q[k - 1], b = Q[k], D = a.D + (b.D - a.D) * t, wy = a.wy + (b.wy - a.wy) * t, d = n[2] < 0 ? n[0] / Math.max(0.4, D) : 0, c = 0.3 + 0.35 * Math.min(1, D / 3); return wy + (d < 0.7 ? c + (0.14 - c) * d / 0.7 : 0.14 - (d - 0.7) * 0.95); }); }
  // ---- walls along streets
  for (const w of ALONG) {
    const e = edgeNear(city, w.street, w.at); if (!e) continue;
    for (const P of beside(city, w, e)) {
      const o = { style: w.style, apron: w.off + 0.6 }; for (const k of ['niches', 'fence', 'balusters', 'pillars', 'parapet']) if (w[k]) o[k] = w[k]; if (!w.rise) { put(P, { ...o, h: w.h }); continue; }
      const cum = walk(P), len = cum[cum.length - 1], n = P.length, foot = [], hold = []; P.forEach((p, k) => { const a = P[Math.max(0, k - 1)], b = P[Math.min(n - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, y = H(p[0] - nx * 0.6, p[1] - nz * 0.6); foot.push(y); hold.push(Math.min(w.rise, Math.max(0, H(p[0] + nx * w.reach, p[1] + nz * w.reach) - y))); });
      const low = []; if (w.level) { const Q = e.pts.map(p => [p[0], p[2]]), qc = walk(Q); P.forEach((p, k) => { const s = near(Q, qc, p[0], p[1])[1]; let i = 1; while (i < Q.length - 1 && qc[i] < s) i++; const y = e.pts[i - 1][1] + (e.pts[i][1] - e.pts[i - 1][1]) * Math.min(1, Math.max(0, (s - qc[i - 1]) / (qc[i] - qc[i - 1] || 1))); hold[k] = Math.min(w.rise, Math.max(0, hold[k] + foot[k] - y)); foot[k] = y; }); }
      let R = hold; for (let i = 0; i < 3; i++) R = R.map((v, k) => ((R[k - 1] ?? v) + v * 2 + (R[k + 1] ?? v)) / 4); if (Math.max(...R) < 0.6) continue;
      const at = (A, s) => { let k = 1; while (k < n - 1 && cum[k] < s) k++; const t = Math.min(1, Math.max(0, (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1))); return A[k - 1] + (A[k] - A[k - 1]) * t; }, T = Math.min(4, len / 4);
      if (w.level) { const X = span(P, 0), Z = span(P, 1); for (let j = Math.ceil((Z[0] - 4 - m.z0) / m.cell); j <= (Z[1] + 4 - m.z0) / m.cell; j++) for (let i = Math.ceil((X[0] - 4 - m.x0) / m.cell); i <= (X[1] + 4 - m.x0) / m.cell; i++) { const id = j * m.nx + i, q = near(P, cum, m.x0 + i * m.cell, m.z0 + j * m.cell); if (q[0] > 3.2 || q[1] < 1e-3 || q[1] > len - 1e-3) continue; const y = Math.round((at(foot, q[1]) + 10.02) * 200); if (h[id] <= y) continue; if (q[2] > 0) low.push(id, y); else h[id] = y; } }
      S.add(h, P, (x, z, lo, q, id) => {
        if (fixed[id] && !(w.level && (q[2] <= 0 || lo < at(foot, q[1]) + at(R, q[1]) * 0.6))) return lo; let by = 0; for (const d of [-1, 1, m.nx, -m.nx]) if (fixed[id + d]) by = 1;
        return lo + Math.max(0, at(foot, q[1]) + at(R, q[1]) + 0.03 * q[0] - lo) * Math.min(1, st(0, T, q[1]) * st(len, len - T, q[1])) * st(w.reach + 3, w.reach - 2, q[0]) * (by && !w.level ? 0.7 : 1);
      }, w.reach + 3); for (let k = 0; k < low.length; k += 2) { const c = S.lu.get(low[k]); if (c) c[0] = low[k + 1]; } put(P, o);
    }
  }
  return S;
}
/** Quads that cut the ground open along the walls (their footprint), so no triangle bridges the step: [[x, z] x 4] counter-clockwise */
export function slits(city, half = 0.16) {
  const out = []; for (const l of city.lines) if (l.type === 'podzid' && !l.h || l.step) for (let k = 1; k < l.pts.length; k++) {
    const a = l.pts[k - 1], b = l.pts[k], L = Math.hypot(b[0] - a[0], b[2] - a[2]), on = l.join ?? 0.02; if (L < 0.05) continue; const dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L, p = (q, s, d) => [q[0] + dx * s - dz * d, q[2] + dz * s + dx * d];
    out.push([p(a, -on, -half), p(b, on, -half), p(b, on, half), p(a, -on, half)]);
  } return out;
}
