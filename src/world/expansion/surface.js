// The bake and the original city share a metric frame. All distances below are metres.
import { GRIP } from '../../core/ground.js';

// Slopes beside the road are long and steep out here. With the grip of the
// centre's lawns (0.5) nobody got back up to the road.
export const LOOSE_GRIP = { wild: .74, grass: .76 };
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = x => x * x * (3 - 2 * x);
export function boundary(polygon) {
  const edges = polygon.map(([x, z], i) => {
    const [u, v] = polygon[(i + 1) % polygon.length];
    const dx = u - x, dz = v - z;
    return { x, z, dx, dz, v, length2: dx * dx + dz * dz };
  });
  const xs = polygon.map(p => p[0]), zs = polygon.map(p => p[1]);
  const bounds = { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
  // Positive signed distance on the driveable side. Use the closest finite edge,
  // including its endpoints, because the south side of the polygon is concave.
  function distance(x, z, normal) {
    let inside = false, min = Infinity, nx = 0, nz = 0;
    for (const e of edges) {
      const px = x - e.x, pz = z - e.z;
      if ((e.z > z) !== (e.v > z) && px < e.dx * pz / e.dz) inside = !inside;
      const t = clamp((px * e.dx + pz * e.dz) / e.length2, 0, 1);
      const u = px - t * e.dx, v = pz - t * e.dz, d = u * u + v * v;
      if (d < min) { min = d; nx = u; nz = v; }
    }
    const signed = Math.sqrt(min) * (inside ? 1 : -1);
    if (normal) { normal.x = nx / (signed || 1); normal.z = nz / (signed || 1); }
    return signed;
  }
  return { distance, bounds };
}

export function createSurface(ctx, meta, buffer) {
  const core = ctx.ground, m = ctx.city.meta;
  const { nx, nz, width, height: rows, unit, step, x0, z0 } = meta;
  if (buffer.byteLength !== undefined && buffer.byteLength !== nx * nz * 2 + width * rows) throw Error('Regional terrain size mismatch');
  // Phones (squares.js) hold the heights once and the fine shore square by square: { dem, shore: { a, w, h, x0, z0, unit } }.
  const dem = buffer.dem ?? new Int16Array(buffer, 0, nx * nz), shore = buffer.shore ?? { a: new Int8Array(buffer, nx * nz * 2), w: width, h: rows, x0, z0, unit };
  const { distance, bounds } = boundary(meta.polygon);
  const outside = (x, z) => x < m.x0 || x > m.x1 || z < m.z0 || z > m.z1;
  const gap = (x, z) => Math.max(m.x0 - x, x - m.x1, m.z0 - z, z - m.z1, 0);
  const weight = (x, z) => smooth(Math.min(1, gap(x, z) / 75));
  const edgeHeight = (x, z) => core.heightAt(clamp(x, m.x0, m.x1), clamp(z, m.z0, m.z1));
  function lookup(a, w, h, x, z, scale, x0, z0) {
    const u = clamp((x - x0) / scale, 0, w - 1.001), v = clamp((z - z0) / scale, 0, h - 1.001);
    const i = u | 0, j = v | 0, k = j * w + i, r = u - i, s = v - j;
    return ((1 - r) * a[k] + r * a[k + 1]) * (1 - s) + ((1 - r) * a[k + w] + r * a[k + w + 1]) * s;
  }
  const coast = (x, z) => lookup(shore.a, shore.w, shore.h, x, z, shore.unit, shore.x0, shore.z0) * unit;
  function raw(x, z) {
    const d = coast(x, z);
    if (d <= 0) return Math.max(-6, d);
    const y = lookup(dem, nx, nz, x, z, step, x0, z0) * .1;
    if (d >= 80) return y;
    const bank = Math.min(y, d * .93 + .25);
    return bank + (y - bank) * smooth(clamp((d - 4) / 76, 0, 1));
  }
  function base(x, z) {
    const f = weight(x, z);
    return f === 1 ? raw(x, z) : edgeHeight(x, z) * (1 - f) + raw(x, z) * f;
  }
  function shaped(x, z, r) {
    if (!outside(x, z)) return core.heightAt(x, z);
    if (!r) return base(x, z);
    const d = r.d - r.w * .5;
    const y = d < 4 ? r.y : r.y + (base(x, z) - r.y) * smooth(clamp((d - 4) / 4, 0, 1));
    if (d < 1 || r.layer) return y;
    // Beside the road the ground runs into that of the centre, or a hole or a
    // step shows along the old border. The higher the step, the longer the run.
    const g = gap(x, z);
    if (g >= 12) return y;
    const rise = edgeHeight(x, z) - y, reach = clamp(2 + Math.abs(rise) * 1.6, 3, 12);
    return g < reach ? y + rise * smooth(1 - g / reach) * smooth(clamp(d - 1, 0, 1)) : y;
  }
  // Ground under a bridge. A road that really crosses above it keeps its own.
  function under(x, z, y, r, reach) {
    const deck = api.road.deck?.(x, z, reach) ?? null;
    if (deck === null || y < deck - .3) return y;
    return r && !r.layer && r.d < r.w * .5 + 1.5 && r.y > deck + 2.5 ? y : deck - .3;
  }
  // Answers of the road that are read at once and never kept (roads.js).
  const here = {}, beside = {}, below = {}, near = {};
  const height = (x, z) => { const r = api.road(x, z, undefined, below); return under(x, z, shaped(x, z, r), r); };
  const type = (x, z, r) => r && r.d <= r.w / 2 ? (r.layer ? 'deck' : 'road') :
    r && !r.layer && r.d < r.w / 2 + 6 && api.road.patched?.(x, z) === 0 ? 'road' :
    r && r.d < r.w / 2 + 1.7 ? 'paved' : coast(x, z) < 0 ? 'water' : api.paved(x, z) > .48 ? 'paved' : api.green(x, z) > .27 ? 'grass' : 'wild';
  // What grows and gets wet here. Ground paved by a note grows nothing.
  // Nor does the inside of a tunnel, where the ground is left open.
  const surface = (x, z) => { const q = api.road.bore?.(x, z, 1); if (q && height(x, z) < q.y + Math.max(6, (q.ceil ?? 0) + .2)) return 'road'; const s = type(x, z, api.road(x, z, undefined, near)); return s === 'wild' && api.observed?.hard(x, z) ? 'paved' : s; };
  function sample(x, z, hint, out) {
    const r = api.road(x, z, hint, here), s = type(x, z, r);
    const wheel = (u, v) => shaped(u, v, api.road(u, v, hint, beside));
    const dx = wheel(x + .5, z) - wheel(x - .5, z), dz = wheel(x, z + .5) - wheel(x, z - .5);
    const n = Math.hypot(dx, 1, dz);
    out.water = s === 'water'; out.y = out.water ? -4 : shaped(x, z, r);
    out.nx = -dx / n; out.ny = 1 / n; out.nz = -dz / n;
    out.surface = s; out.grip = LOOSE_GRIP[s] ?? GRIP[s] ?? .9; out.deck = s === 'deck'; out.edge = -1;
    return out;
  }
  const api = {
    meta, bounds, outside, gap, weight, coast, base, height, shaped, under, sample, surface, distance,
    delta: (x, z) => base(x, z) - raw(x, z),
    road: () => null, green: () => 0, paved: () => 0,
    wall: (x, z, u, v, lo, hi, kind = 'building') => ctx.colliders.addSegment(x, z, u, v, lo, hi, kind),
    tree: (x, z, r, lo, hi) => ctx.colliders.addCircle(x, z, r, lo, hi, 'tree'),
  };
  return api;
}
