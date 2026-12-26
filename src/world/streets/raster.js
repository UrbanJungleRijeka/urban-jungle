import { paintVerges } from './verge.js';
// Surface label map (what is drawn at x,z: road, sidewalk ...), in plain JS so tools/bake_streets.mjs and the game share one version.
export const LABELS = ['wild', 'paved', 'grass', 'pitch', 'rail', 'parking', 'sidewalk', 'pedestrian', 'steps', 'road']; // same order as core/ground.js

/** Even-odd scanline fill at texel centres: 0 = nothing, i + 1 = LABELS[i]; later labels win. */
export function rasterise(city, scale = 2) {
  const m = city.meta, W = Math.round((m.x1 - m.x0) * scale), H = Math.round((m.z1 - m.z0) * scale), data = new Uint8Array(W * H);
  LABELS.forEach((k, ki) => {
    for (const p of city.surfaces[k]) {
      const R = [p.ring, ...p.holes]; let z0 = 1e9, z1 = -1e9; for (const q of p.ring) { z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
      const j0 = Math.max(0, Math.floor((z0 - m.z0) * scale)), j1 = Math.min(H - 1, Math.ceil((z1 - m.z0) * scale)), rows = Array.from({ length: Math.max(0, j1 - j0 + 1) }, () => []);
      for (const r of R) for (let i = 0, l = r.length - 1; i < r.length; l = i++) {
        const [ax, az] = r[i], [bx, bz] = r[l]; if (az === bz) continue; const lo = Math.min(az, bz), hi = Math.max(az, bz);
        for (let j = Math.max(j0, Math.ceil((lo - m.z0) * scale - 0.5) - 1); j <= j1; j++) { const z = m.z0 + (j + 0.5) / scale; if (z >= hi) break; if ((az > z) !== (bz > z)) rows[j - j0].push(ax + (z - az) / (bz - az) * (bx - ax)); }
      }
      rows.forEach((xs, n) => { xs.sort((a, b) => a - b); for (let q = 0; q + 1 < xs.length; q += 2) { const a = Math.max(0, Math.ceil((xs[q] - m.x0) * scale - 0.5)), b = Math.min(W - 1, Math.floor((xs[q + 1] - m.x0) * scale - 0.5)); if (b >= a) data.fill(ki + 1, (j0 + n) * W + a, (j0 + n) * W + b + 1); } });
    }
  });
  // Strips of pavement that were taken out meet at a hair's breadth (corners are rounded to 1 cm): a texel whose middle falls exactly in between gets the surface that lies 4 cm to its left and right.
  const all = !LABELS.some(k => city.surfaces[k].some(p => p.was)) ? [] : LABELS.flatMap((k, i) => city.surfaces[k].map(p => ({ was: p.was, r: p.ring, h: p.holes, i: i + 1, x0: Math.min(...p.ring.map(q => q[0])), x1: Math.max(...p.ring.map(q => q[0])), z0: Math.min(...p.ring.map(q => q[1])), z1: Math.max(...p.ring.map(q => q[1])) })));
  const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; }, strip = (x, z) => all.find(p => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 && inRing(p.r, x, z) && !p.h.some(h => inRing(h, x, z)))?.i ?? 0;
  for (const p of all) if (p.was) for (const r of [p.r, ...p.h]) for (let i = 0, l = r.length - 1; i < r.length; l = i++) {
    const ex = r[i][0] - r[l][0], ez = r[i][1] - r[l][1], L = Math.hypot(ex, ez); if (L < 1e-6) continue; const n = Math.max(1, Math.ceil(L * scale * 2));
    for (let c = 0; c <= n; c++) { const u = Math.floor((r[l][0] + ex * c / n - m.x0) * scale), v = Math.floor((r[l][1] + ez * c / n - m.z0) * scale); if (u < 0 || v < 0 || u >= W || v >= H || data[v * W + u]) continue; const x = m.x0 + (u + 0.5) / scale, z = m.z0 + (v + 0.5) / scale; if (Math.abs((x - r[l][0]) * ez - (z - r[l][1]) * ex) > 0.03 * L) continue; const a = strip(x + ez / L * 0.04, z - ex / L * 0.04), b = strip(x - ez / L * 0.04, z + ex / L * 0.04); if (a && b) data[v * W + u] = Math.min(a, b); }
  }
  const out = { data, W, H, scale }; paintVerges(city, out); return out;
}
/** The label map as it was before pavements that do not exist were taken out (surfaces with was: 'sidewalk'): the walls beside the streets keep their place. null = nothing was taken out */
export function beforeCut(city, scale = 2) {
  const cut = LABELS.flatMap(k => city.surfaces[k].filter(p => p.was === 'sidewalk')); if (!cut.length) return null;
  const r = rasterise({ ...city, surfaces: Object.fromEntries(LABELS.map(k => [k, k === 'sidewalk' ? [...city.surfaces[k], ...cut] : city.surfaces[k].filter(p => p.was !== 'sidewalk')])) }, scale), m = city.meta;
  return (x, z) => { const i = Math.floor((x - m.x0) * scale), j = Math.floor((z - m.z0) * scale); return i < 0 || j < 0 || i >= r.W || j >= r.H ? null : LABELS[r.data[j * r.W + i] - 1] ?? null; };
}
