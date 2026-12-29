// Ground queries for wheels and chassis: picks the layer the car is really on (street, deck, tunnel) and adds fine roughness.
const ROUGH = { road: 0.0012, deck: 0.0012, pedestrian: 0.0025, sidewalk: 0.0018, rail: 0.012, grass: 0.012, wild: 0.02, steps: 0.03, pitch: 0.004, paved: 0.0025 };
export const ROLL = { grass: 0.05, wild: 0.07, rail: 0.025, pitch: 0.03, steps: 0.04 };
/** what rain takes away on top of tune.wetLoss: polished stone, steel and earth get slippery, asphalt does not */
export const SLICK = { pedestrian: 0.20, paved: 0.10, sidewalk: 0.08, steps: 0.22, rail: 0.35, grass: 0.18, wild: 0.18, pitch: 0.10 };
const STEP = 0.9;                                     // a rise above this over one wheel is a wall, not a kerb or a rough deck joint
const tmp = {};
const copy = (a, b) => { b.y = a.y; b.nx = a.nx; b.ny = a.ny; b.nz = a.nz; b.surface = a.surface; b.grip = a.grip; b.deck = a.deck; b.edge = a.edge; b.water = a.water; };
/** x,z within `wider` metres of the side of a deck, between its two ends */
function besideDeck(e, x, z, wider) {
  const P = e.pts, hw = e.w / 2 + 0.4 + wider, n = P.length - 1; let bd = hw * hw, hit = false;
  for (let k = 0; k < n; k++) {
    const a = P[k], b = P[k + 1], dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz; if (L2 < 1e-6) continue; const t = ((x - a[0]) * dx + (z - a[2]) * dz) / L2, c = t < 0 ? 0 : t > 1 ? 1 : t, ex = x - a[0] - dx * c, ez = z - a[2] - dz * c, d = ex * ex + ez * ez;
    if (d < bd) { bd = d; hit = !((k === 0 && t < 0) || (k === n - 1 && t > 1)); }
  }
  return hit;
}
/** out gains `wall` = the ground here is a vertical face above the wheel. hint = height of the wheel's contact patch. keep = deck edge this wheel is on (-1 none). */
export function groundAt(ground, x, z, hint, out, keep = -1) {
  const E = ground.city?.edges; ground.sample(x, z, hint, out);
  // sample() prefers any deck within reach (a tunnel up to 3 m below the hill we stand on, a ramp beside us): take the terrain if that fits this wheel better
  if (out.deck && E?.[out.edge] && Math.abs(out.y - hint) > 0.45) { const q = out.y; ground.sample(x, z, E[out.edge].tunnel ? q + 3.05 : q - 1.65, tmp); if (Math.abs(tmp.y - hint) < Math.abs(q - hint)) copy(tmp, out); }
  out.wall = out.y > hint + STEP && !out.water;
  // leaving a tunnel sideways into higher ground: that is its side wall, only the ends are joints
  if (keep >= 0 && !out.deck && !out.water && out.y > hint + 0.3 && E?.[keep]?.tunnel && besideDeck(E[keep], x, z, 1.5)) out.wall = true;
  const a = ROUGH[out.surface]; if (a && !out.wall) out.y += a * Math.sin(x * 7.1 + z * 3.3) * Math.sin(z * 6.3 - x * 2.9);
  return out;
}
/** Direction away from a vertical face around (x,z): mean of the directions where the ground is still reachable. */
export function wallNormal(ground, x, z, hint, out, keep = -1) {
  let nx = 0, nz = 0;
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, c = Math.cos(a), s = Math.sin(a); for (let d = 0.3; d < 0.9; d += 0.25) if (!groundAt(ground, x + c * d, z + s * d, hint, tmp2, keep).wall) { nx += c; nz += s; } }
  const l = Math.hypot(nx, nz); if (l < 0.2) return false; out.x = nx / l; out.z = nz / l; return true;
}
const tmp2 = {};
