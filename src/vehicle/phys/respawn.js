// Where to put the car back: samples the lanes of all roads nearby and takes the closest pose that has room.
import { spec } from './spec.js';
import { groundAt } from './surface.js';
import { CarContacts } from './collision.js';
export const CLEAR = 0.3, EDGE = 15;
const contacts = new CarContacts(), box = { x: 0, z: 0, fx: 0, fz: 0, hl: spec.length / 2, hw: spec.width / 2, ylo: 0, yhi: 0 }, g = {};
/** true if the car box at x,y,z facing (dx,dz) keeps `gap` metres from every collider */
export function isClear(ctx, x, y, z, dx, dz, gap = CLEAR) { box.x = x; box.z = z; box.fx = dx; box.fz = dz; box.ylo = y + 0.1; box.yhi = y + 1.9; return contacts.collect(ctx.colliders, box, gap) === 0; }
function standable(ctx, x, y, z, dx, dz) {
  if (ctx.ground.region?.unknown?.(x, z)) return true; // phones: that part of the region is not loaded yet, but its streets are known
  const l = spec.wheelbase / 2, t = spec.track / 2; let lo = 1e9, hi = -1e9;
  for (let i = 0; i < 4; i++) { const u = i < 2 ? l : -l, v = i & 1 ? t : -t; groundAt(ctx.ground, x + dx * u - dz * v, z + dz * u + dx * v, y + 0.3, g); if (g.water || g.wall) return false; const h = g.y - y; lo = Math.min(lo, h); hi = Math.max(hi, h); }
  return lo > -1 && hi < 1 && hi - lo < 1;
}
/** {x, y, z, heading} or null. y may be null (any level). */
export function findRoadPose(ctx, x, y, z, heading) { for (const reach of [60, 180, 700]) { if (!ctx.ground.meta) return null; const p = search(ctx, x, y, z, heading, reach); if (p) return p; } return null; }
// A manual map selection stays on the chosen road, even near interchanges.
// Never use the automatic rescue fallback, which can move the car 700 m.
export function findMapPose(ctx, x, z, heading, radius = 30) {
  if (!Number.isFinite(x + z + heading) || !ctx.ground.inBounds(x, z)) return null;
  const hit = ctx.roads.nearest(x, z, null, radius, e => e.access !== 'no' && e.access !== 'private');
  if (!hit) return null;
  const { edge, dirx, dirz } = hit;
  const a = heading * Math.PI / 180;
  const forward = edge.one || dirx * Math.sin(a) - dirz * Math.cos(a) >= 0;
  const cx = x + dirz * hit.d, cz = z - dirx * hit.d;
  const pose = fwd => search(ctx, cx, hit.y, cz, heading, 32, edge, fwd);
  const first = pose(forward), other = edge.one ? null : pose(!forward);
  if (!first && !other) return null;
  return { name: edge.name, pose: first ?? other, reverse: first && other };
}
function search(ctx, x, y, z, heading, reach, selected = null, forward = true) {
  const a = heading * Math.PI / 180, hx = Math.sin(a), hz = -Math.cos(a), list = [], E = selected ? [selected] : ctx.ground.region ? ctx.roads.edges : ctx.city.edges, m = ctx.ground.meta, pad = EDGE + spec.length / 2;
  for (const e of E) {
    if (e.access === 'private' || e.access === 'no') continue; const P = e.pts; if (Math.hypot(P[0][0] - x, P[0][2] - z) > reach + e.len) continue;
    let s = 0; for (let k = 0; k < P.length - 1; k++) {
      const p = P[k], q = P[k + 1], L = Math.hypot(q[0] - p[0], q[2] - p[2]); if (L < 0.05) continue; const dx = (q[0] - p[0]) / L, dz = (q[2] - p[2]) / L;
      for (let u = 0; u < L; u += 2) {
        const cx = p[0] + dx * u, cz = p[2] + dz * u, cy = p[1] + (q[1] - p[1]) * u / L, d = Math.hypot(cx - x, cz - z); if (d > reach) continue;
        const same = selected ? forward : dx * hx + dz * hz >= 0, end = Math.min(s + u, e.len - s - u), base = d + (y === null ? 0 : Math.max(0, Math.abs(cy - y) - 1.5) * 5) + (e.cls === 'service' ? 25 : 0) + (end < 6 ? 6 : 0);
        const n = e.one ? Math.max(1, e.lanes || 1) : 1, w = e.w;
        for (let i = 0; i < n; i++) { // one-way: every lane, facing a->b. Two-way: the right-hand half, facing the way the car faced.
          const f = e.one || same ? 1 : -1, off = e.one ? ((i + 0.5) / n - 0.5) * w : Math.max(0, w / 4), X = cx - dz * f * off, Z = cz + dx * f * off;
          if (ctx.ground.region ? !ctx.ground.inBounds(X, Z, pad) : X < m.x0 + pad || X > m.x1 - pad || Z < m.z0 + pad || Z > m.z1 - pad) continue;
          list.push([base + (e.one && !same ? 4 : 0) + (e.one ? (n - 1 - i) * 0.5 : 0), X, cy, Z, dx * f, dz * f]);
        }
      }
      s += L;
    }
  }
  list.sort((p, q) => p[0] - q[0]);
  const make = c => ({ x: c[1], y: c[2], z: c[3], heading: (Math.atan2(c[4], -c[5]) * 180 / Math.PI + 360) % 360 });
  // first choice also has a car length of free road in front, so the car can simply drive off
  for (const room of [true, false]) for (const c of list) { const [D, X, Y, Z, dx, dz] = c; if (room && D > list[0][0] + 50) break; if (isClear(ctx, X, Y, Z, dx, dz) && (!room || isClear(ctx, X + dx * 3, Y, Z + dz * 3, dx, dz, 0.15)) && standable(ctx, X, Y, Z, dx, dz)) return make(c); }
  return null;
}
