// Mouth of the hospital road at Cambierieva ulica (report 7 of a player, compare_t.md t6 and t7). OpenStreetMap has the road (way 438365396) as one strip of 3 m; the words say: wide, two-way, a long rounded traffic island, entry left of it, exit right of it.
// The mapped strip stays and is the entry. Island and exit lie in the land without a type between it and the mapped car park (6 m deep), so nothing mapped is cut away. How wide the lanes are, how long the island is and where the exit joins: our own choice within that room.
// Own axes: s along the road from the street into the grounds, d to the right of its middle line (towards the car park).
const O = [-939.8, -516.0], U = [-0.95693, -0.29032];
export const at = (s, d) => [O[0] + U[0] * s - U[1] * d, O[1] + U[1] * s + U[0] * d];
const EXIT = 6.6;                    // far kerb of the exit lane
export const ISLAND = { s0: 6.4, s1: 15.6, d: 2.6, r: 0.7 };

/** outline of the island: a long strip with round ends */
export function outline(grow = 0) {
  const { s0, s1, d, r } = ISLAND, R = r + grow, P = []; for (let i = 0; i <= 8; i++) { const a = Math.PI * (0.5 + i / 8); P.push(at(s0 + r + Math.cos(a) * R, d + Math.sin(a) * R)); } for (let i = 0; i <= 8; i++) { const a = Math.PI * (1.5 + i / 8); P.push(at(s1 - r + Math.cos(a) * R, d + Math.sin(a) * R)); } return P;
}
const own = (x, z) => [(x - O[0]) * U[0] + (z - O[1]) * U[1], (x - O[0]) * -U[1] + (z - O[1]) * U[0]];
/** on the island or at its kerb */
export const onIsland = (x, z) => { if (Math.hypot(x + 953, z + 521) > 12) return false; const [s, d] = own(x, z), { s0, s1, r } = ISLAND, t = Math.min(s1 - r, Math.max(s0 + r, s)); return Math.hypot(s - t, d - ISLAND.d) < r + 0.2; };
/** red-brown paving: island and pavement on the left */
export const redMouth = (x, z) => { if (Math.hypot(x + 953, z + 519) > 20) return false; const [s, d] = own(x, z); return onIsland(x, z) || (s > 4 && s < 26 && d < -1.3 && d > -4); };
/** low wall between the street and the lower car park: outer edge of our pavement, 0.25 m behind it. It leaves the mapped way into the car park (s 23) open; further north lies the free width of drift course d06, which runs through the car park right behind the pavement: there the wall is left out from z -540 to -592 (t7 has it all along) */
export const WALL = [at(15.9, 7.75), at(12.8, 7.75), at(9.7, 7.75), at(6.6, 7.75), [-942.84, -525.64], ...[1, 2, 3, 4].map(i => [-942.84 + 12.49 * i / 9, -525.64 - 31.65 * i / 9])];
/** the same wall north of the free width of d06, 0.3 m behind the edge of our pavement, to the end of the car park */
export const WALL_N = [-592.4, -594, -597.2, -600.4].map(z => [-930.38 + 16.3 * (z + 557.3) / -44.1, z]);
const area = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return s; };
/** change of the ground types before anything is built; does nothing when the map no longer looks as it did */
export function hospital(city) {
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.09, find = (r, q) => r.findIndex(p => near(p, q)), S = city.surfaces;
  const A = [-933.3, -541.0], B = [-943.5, -525.1], walk = S.sidewalk.find(p => find(p.ring, A) >= 0 && find(p.ring, B) >= 0); if (!walk) return 0;
  const road = S.road.find(p => [p.ring, ...p.holes].some(h => find(h, [-941.61, -519.53]) >= 0 && find(h, [-960.99, -524]) >= 0)); if (!road) return 0;
  let r = walk.ring, a = find(r, A), b = find(r, B); const back = b < a; if (back) { r.reverse(); a = find(r, A); b = find(r, B); } if (b - a > 14 || b < a) { if (back) r.reverse(); return 0; }
  // the kerb of the street from A to the corner, the corner, and the kerb of the mapped road (all from the map)
  const old = r.slice(a + 1, b), end = old.findIndex(p => near(p, [-944.1, -518.9])); if (end < 0) { if (back) r.reverse(); return 0; } const kerb = old.slice(0, end + 1), c = kerb[0], dOf = p => (p[0] - O[0]) * -U[1] + (p[1] - O[1]) * U[0], sOf = p => (p[0] - O[0]) * U[0] + (p[1] - O[1]) * U[1];
  const R = 1.5, on = d => { const t = (d - dOf(c)) / (dOf(A) - dOf(c)); return [c[0] + (A[0] - c[0]) * t, c[1] + (A[1] - c[1]) * t]; }, C0 = on(EXIT + R), C1 = at(sOf(C0) + R + 0.35, EXIT), M = on(EXIT), arc = []; for (let i = 0; i <= 6; i++) { const u = i / 6, v = 1 - u; arc.push([v * v * C0[0] + 2 * u * v * M[0] + u * u * C1[0], v * v * C0[1] + 2 * u * v * M[1] + u * u * C1[1]]); }
  const far = [at(16.2, EXIT), at(17.6, 6.2), at(19.2, 4.9), at(20.8, 3.1), at(21.8, 2.05)], strip = [at(16.2, EXIT + 0.9), at(6.7, EXIT + 0.9)]; // pavement of 0.9 m along the exit
  r.splice(a + 1, b - a - 1, ...arc.map(p => [...p]), ...far.slice(0, 1).map(p => [...p]), ...strip); if (back) r.reverse();
  { // the wild ground of the map lay under the new lane as a second layer at the same height: only what is left between pavement, lane and car park stays
    const w = S.wild.find(p => p.ring.length < 24 && find(p.ring, B) >= 0 && find(p.ring, [-960.99, -524]) >= 0); if (w) { const q = w.ring, turn = (find(q, [-960.99, -524]) - find(q, B) + q.length) % q.length > q.length / 2; if (turn) q.reverse(); const i = find(q, B), j = find(q, [-960.99, -524]); if (j > i) q.splice(i + 1, j - i - 1, ...[...strip].reverse().map(p => [...p]), ...far.map(p => [...p])); if (turn) q.reverse(); }
  }
  const join = [-960.99, -524], ring = [...kerb.map(p => [...p]), join, ...far.reverse(), ...[...arc].reverse()], isle = outline();
  if (area(ring) * area(road.ring) < 0) ring.reverse(); if (area(isle) * area(ring) > 0) isle.reverse(); S.road.push({ ring, holes: [isle.map(p => [...p])] });
  const top = isle.map(p => [...p]).reverse(); S.sidewalk.push({ ring: top, holes: [] });
  // pavement on the left, along the house 279359763; before there was no ground type
  const left = [[-944.8, -515.9], [-964.2, -521.9], at(24, -3.6), [-945.1, -514.1], [-945.0, -513.7], [-944.7, -514.7], [-944.8, -515.2]]; if (area(left) * area(walk.ring) < 0) left.reverse(); S.sidewalk.push({ ring: left, holes: [] });
  return 1;
}
