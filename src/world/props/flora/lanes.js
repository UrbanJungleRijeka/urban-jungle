// The narrow hill lanes (Bošket, Valkovića, Nazora, Trinajstićeva, Vidikovac, Rakovca): what grows on, over and at the foot of their walls.
// Looks only: nothing here has a collider or claims ground, it never asks the common random row, and it runs after everything solid is planted.
// Cheap on purpose: 'g...' kinds start at a middle level of detail and are drawn in one pass (system.js, `lite`).
const LANES = [
  // re: street; trees: kinds above the wall, one about every `gap` metres; ivy, shrubs: share of the wall; tall: scale of the trees
  { re: /Nazora/, trees: ['gpine', 'gpine', 'goak'], gap: 15, ivy: 0.5, shrubs: 0.55, tall: 0.72 },
  { re: /Trinajstićeva/, trees: ['goak', 'gcypress'], gap: 30, ivy: 0.45, shrubs: 0.8, tall: 0.62 },
  { re: /Bošket/, trees: ['goak', 'gpine', 'gcypress'], gap: 34, ivy: 0.42, shrubs: 0.36, tall: 0.6 },
  { re: /Valkovića/, trees: ['goak', 'golive', 'gcypress'], gap: 22, ivy: 0.5, shrubs: 0.55, tall: 0.6 },
  { re: /Vidikovac/, trees: ['gcypress', 'golive', 'gpine'], gap: 28, ivy: 0.42, shrubs: 0.55, tall: 0.62 },
  { re: /Rakovca/, trees: ['goak', 'gpine', 'goak'], gap: 36, ivy: 0.42, shrubs: 0.42, tall: 0.7 },
];
const SOFT = ['grass', 'wild', 'paved'], SHRUB = ['glaurel', 'gmacchia', 'glaurel', 'goleander'], WEED = [0x5a7048, 0x667a4e, 0x76785c, 0x60724c];

export function dressLanes({ ctx, P, flora, city, g, rng, dens, stats }) {
  const R = rng(5120), n = { ivy: 0, shrubs: 0, trees: 0, joints: 0, foot: 0, gutter: 0 }, E = [];
  for (const e of city.edges) { const l = LANES.find(l => l.re.test(e.name ?? '')); if (l && !e.tunnel && !e.bridge) E.push([e, l]); }
  const trees = flora.log.filter(o => flora.isTree(o.kind)).map(o => [o.x, o.z]), far = (x, z, r) => trees.every(t => (t[0] - x) ** 2 + (t[1] - z) ** 2 > r * r);
  /** nearest lane: distance to the centre line, unit vector from the lane to the point, height, and how sharply the lane bends towards that side (1/m) */
  const lane = (x, z, max) => { let b = null, m = max; for (const [e, l] of E) for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], q = e.pts[k], dx = q[0] - a[0], dz = q[2] - a[2], L = dx * dx + dz * dz || 1e-9, t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / L)), X = x - a[0] - dx * t, Z = z - a[2] - dz * t, d = Math.hypot(X, Z); if (d < m) { m = d; b = { d, e, l, k, y: a[1] + (q[1] - a[1]) * t, nx: X / (d || 1), nz: Z / (d || 1) }; } }
    if (b) { const p = b.e.pts, i = Math.max(1, b.k - 2), j = Math.min(p.length - 1, b.k + 2), a = Math.atan2(p[i][2] - p[i - 1][2], p[i][0] - p[i - 1][0]), c = Math.atan2(p[j][2] - p[j - 1][2], p[j][0] - p[j - 1][0]), s = Math.hypot(p[j][0] - p[i - 1][0], p[j][2] - p[i - 1][2]) || 1, w = Math.atan2(Math.sin(c - a), Math.cos(c - a)), mx = Math.cos(a + w / 2), mz = Math.sin(a + w / 2); b.bend = w / s * Math.sign(mx * b.nz - mz * b.nx); } return b; };
  const wave = (x, z, a) => 0.5 + 0.5 * Math.sin(x * 0.117 + a + 1.9 * Math.sin(z * 0.071 + a)) * Math.sin(z * 0.131 + 0.6 - a); // long runs with gaps, never evenly spread
  flora.cut(o => (o.kind === 'ivy' || o.kind === 'bougdrape') && lane(o.x, o.z, 9), 1); // here the rows below decide alone
  const face = ctx.mods.streets?.rockFace, rocky = o => { if (!face) return false; const x = (o.ax + o.bx) / 2, z = (o.az + o.bz) / 2, q = face(x, 0.35); return !!q && Math.hypot(q.x - x, q.z - z) < 5; }; /* the unseen wall in front of the rock on Račkoga: nothing grows on it */ const seen = new Set(); let since = 0;
  for (const cell of ctx.colliders.grid.values()) for (const o of cell) {
    if (seen.has(o) || o.t || o.kind !== 'wall' || !P.foreign.has(o)) continue; seen.add(o);
    const L = Math.hypot(o.bx - o.ax, o.bz - o.az); if (L < 0.5) continue; const c = lane((o.ax + o.bx) / 2, (o.az + o.bz) / 2, 9); if (!c || c.d < c.e.w / 2 - 0.3) continue;
    const dx = (o.bx - o.ax) / L, dz = (o.bz - o.az) / L; let nx = -dz, nz = dx; if (nx * c.nx + nz * c.nz > 0) { nx = -nx; nz = -nz; } // (nx,nz) points from the wall to the lane
    if (Math.abs(nx * c.nx + nz * c.nz) < 0.55) continue; // the short ends
    const steps = Math.max(1, Math.round(L / 1.1)), rock = rocky(o);
    for (let k = 0; k < steps; k++) {
      const r = [R(), R(), R(), R(), R(), R(), R()], t = (k + 0.2 + r[0] * 0.6) / steps * L, x = o.ax + dx * t, z = o.az + dz * t, foot = g.heightAt(x + nx * 0.6, z + nz * 0.6), back = g.heightAt(x - nx * 1.0, z - nz * 1.0), H = o.y1 - foot, sf = g.surfaceAt(x + nx * 0.6, z + nz * 0.6), sb = g.surfaceAt(x - nx * 1.2, z - nz * 1.2), l = c.l;
      if (!sf || H < 0.45 || H > 9 || Math.abs(foot - c.y) > 2.5 || P.deck(x + nx * 0.5, z + nz * 0.5) || P.deck(x - nx * 0.8, z - nz * 0.8)) continue;
      const holds = back > foot + 0.5 && back < o.y1 + 0.6, soft = SOFT.includes(sb), valley = g.heightAt(x - nx * 3, z - nz * 3) < foot - 0.6, /* a parapet over the slope: the view stays open */ low = H < 1.6, inside = c.bend > 1 / 70, i = wave(x, z, 1.3), s = wave(x, z, 4.1); since += L / steps;
      // from the edge down, flat on the wall. A run is short at its ends and long in the middle; the stone stays the main thing
      if (!rock && (soft || holds) && H > 0.8 && i > 1 - l.ivy && r[1] < 0.8) { const edge = (i - 1 + l.ivy) / l.ivy; flora.drape('givy', x, o.y1, z, nx, nz, Math.min(1.35, Math.max(0.3, H * Math.min(0.85, 0.22 + 0.75 * edge * (0.35 + 0.65 * r[2])) / 2)), undefined, 1); n.ivy++; }
      // shrubs look over the wall. Where a low wall stands on the inside of a bend the driver looks across it: nothing there
      if (soft && !valley && !(low && inside) && s > 1 - l.shrubs && r[3] < 0.78 * dens + 0.2) { const q = 0.55 + r[4] * 0.9, X = x - nx * q, Z = z - nz * q, up = o.y1 - g.heightAt(X, Z), size = Math.max(0.55 + r[4] * 0.45, (up + 0.35 + r[4] * 0.5) / 2.0); /* it has to show above the wall */ if (size < 1.45 && SOFT.includes(g.surfaceAt(X, Z)) && P.clear(X, Z, 0.45, SOFT)) { flora.plant(up > 1.3 && r[5] > 0.28 ? (r[5] > 0.72 ? 'goleander' : 'glaurel') : SHRUB[(r[5] * 3.6) | 0], X, Z, size); n.shrubs++; } }
      // garden trees behind the wall, never on the inside of a bend with a low wall
      if (soft && !valley && H > 0.7 && !(low && inside) && since > l.gap * (0.7 + r[6] * 0.6)) { for (const q of [2.4, 3.2, 4.2]) { const X = x - nx * q, Z = z - nz * q; if (!SOFT.includes(g.surfaceAt(X, Z)) || !P.clear(X, Z, 1.1, SOFT) || P.near(X, Z, 0.8) || P.deck(X, Z) || !far(X, Z, 5.5)) continue; flora.plant(l.trees[(r[5] * l.trees.length) | 0], X, Z, l.tall * (0.85 + r[4] * 0.35), { collide: false, pit: false }); trees.push([X, Z]); since = 0; n.trees++; break; } }
      // out of the joints: here and there a small caper, flat and hanging
      if (!rock && holds && H > 1.9 && i < 0.4 && r[2] < 0.05) { flora.drape('givy', x, foot + H * (0.45 + r[3] * 0.35), z, nx, nz, 0.26 + r[4] * 0.14, 0x76806c, 0.26 + r[1] * 0.1); n.joints++; }
      // foot of the wall and gutter
      if (!rock && r[5] < (0.12 + 0.5 * wave(x, z, 2.6)) * (0.5 + 0.5 * dens)) { const X = x + nx * 0.2, Z = z + nz * 0.2, y = g.heightAt(X, Z); if (P.roadAt(X, Z, y, y + 1, 0.05) < 0 && !P.near(X, Z, 0.04)) { flora.plant('weed', X, Z, 0.4 + r[6] * r[6] * 0.9, { tint: WEED[(r[0] * 4) | 0] }); n.foot++; } }
      if (!rock && r[6] < (soft ? 0.42 : 0.16) * wave(x, z, 5.2) + 0.05) { const q = 0.35 + r[1] * 0.5, X = x + nx * q, Z = z + nz * q; if (g.surfaceAt(X, Z) && c.d - q > c.e.w / 2 - 0.7) { flora.lay('litter', X, Z, 0.55 + r[2] * 0.6, 0.016); n.gutter++; } }
    }
  }
  stats.lanes = n;
}
