// Where nothing may grow: inside the houses as they are really built (plots are moved, split and extended by rows of garages after the city data) and before garage and house doors.
const S = 10, key = (i, j) => i * 65536 + j;

/** returns blocked(x, z, r): true within r metres of a footprint's inside, or in the way of a door */
export function createBlocked(ctx) {
  const list = ctx.mods.buildings?.list ?? [], grid = new Map(), put = (x0, x1, z0, z1, o) => { for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) { const k = key(i, j), l = grid.get(k); if (l) l.push(o); else grid.set(k, [o]); } };
  for (const B of list) {
    if (B.canopy || B.b.minH >= 2.5) continue; const R = B.b.ring, m = 1.2; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of R) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } put(x0 - m, x1 + m, z0 - m, z1 + m, { ring: R, holes: B.b.holes ?? [], x0, x1, z0, z1 });
    for (const w of B.walls ?? []) for (const q of w.bays) { const roll = q.use === 'roller'; if (!roll && q.use !== 'door') continue; const hw = roll ? (B.kind === 'industrial' ? 2.2 : 1.7) : 0.8, D = roll ? 4.5 : 1.6; put(q.x - 5, q.x + 5, q.z - 5, q.z + 5, { x: q.x, z: q.z, nx: w.nx, nz: w.nz, hw, D }); } // q = middle of the bay on the wall line
  }
  const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  const toRing = (r, x, z, d) => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const ax = r[j][0], az = r[j][1], dx = r[i][0] - ax, dz = r[i][1] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9))); if (Math.hypot(ax + dx * t - x, az + dz * t - z) < d) return true; } return false; };
  return (x, z, r = 0) => {
    for (const o of grid.get(key(Math.floor(x / S), Math.floor(z / S))) ?? []) {
      if (o.ring) { if (x < o.x0 - r || x > o.x1 + r || z < o.z0 - r || z > o.z1 + r) continue; if (inRing(o.ring, x, z) ? !o.holes.some(h => inRing(h, x, z)) : r > 0 && toRing(o.ring, x, z, r)) return true; }
      else { const dx = x - o.x, dz = z - o.z, a = Math.abs(dx * o.nz - dz * o.nx), d = dx * o.nx + dz * o.nz; if (a < o.hw + r && d > -0.5 && d < o.D + r) return true; }
    } return false;
  };
}
