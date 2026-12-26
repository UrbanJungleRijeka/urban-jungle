// Level ground where our terrain model climbs although the place is flat: the height is taken in a wall, not in a slope (docs/review/compare_p.md, places reported by players).
// Places: our own kerbs and the houses of OpenStreetMap; heights: our own streets beside them. Used by core/ground.js after all streets have their height; no street changes.
import { near, walk } from './podzid.js';
import { STOPS as OPEN, STOPS_LATER } from '../buildings/places.js'; const STOPS = { ...OPEN, ...STOPS_LATER }; // the later ones are still closed boxes: paved already, so that nothing changes here when they open
const soft = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Dolac: own axes, a along the street (towards the harbour is minus), d from the gate into the yard. The palace stands at a 1.8, the school at a -17.3, the house at the back at a -12 to -2, d 33 to 54, the pavement of Frana Kurelca begins at d 59.5 */
const O = [-182, -94.5], E = [0.832, 0.555], at = (a, d) => [O[0] + E[0] * a + E[1] * d, O[1] + E[1] * a - E[0] * d];
/** the wall under the parapet of Frana Kurelca, high side on the left: from the corner of the school to the pavement, along it, back to the corner of the house. CHECK: parapet and drop were seen, the wall below the parapet was not */
export const DOLAC = [[-26.1, 52.9], [-25.2, 59], [-19, 59], [-12.9, 58.9], [-11.6, 53]].map(q => at(...q));
/** the cut in the ground goes on under both houses: where it ends the ground makes a spike, and there nobody sees it */
const UNDER = [at(-29.6, 52), ...DOLAC, at(-8.4, 51.4)];
/** Ivana Pavla II: rubble wall of the villa garden, west and east of the gate; high side on the left. Pavement in front of it level with the street */
export const VILLA = [[[-386, -188.1], [-383.8, -188.65], [-381.6, -189.2]], [[-377.4, -190.35], [-373.67, -191.65], [-370.34, -192.6], [-367.04, -193.55], [-363.75, -194.65], [-360.01, -196.05], [-356.39, -197.6], [-352.54, -198.8], [-348.81, -200], [-344.99, -201.1], [-341.17, -202.2], [-337.8, -203.3]]];
/** Garage under the yard north of Ulica Ivana Pavla II: m = parking entrance of OpenStreetMap (its lane goes on below the ground from there), e = direction of that lane into the ground; half width, length and depth of the sunken lane: our own choice */
export const MOUTH = { m: [-216.2, -241.2], e: [-0.922, -0.387], w: 2.9, from: -9, to: 1.4, drop: 1.5 };
export const mouthAt = (s, l) => { const { m, e } = MOUTH; return [m[0] + e[0] * s + e[1] * l, m[1] + e[1] * s - e[0] * l]; }; // s: metres into the ground from the entrance, l: to the left of the way in
/** compare_q.md q04, Ulica Ivana Pavla II: the long low house 491834024 stands lower than the street, behind the railing. Line of the railing 0.3 m outside our pavement; at its east end the wall turns back to the house. That the ground behind the railing is lower comes from the words; HOW deep and how wide is our own choice (level of the lowest floor: buildings). High side on the left */
export const WELL = [[-263.4, -201.7], [-261.6, -202.2], [-259.67, -202.69], [-257.8, -203.16], [-255.86, -203.66], [-254, -204.17], [-252.1, -204.65], [-250.2, -205], [-248.2, -205.2], [-246.5, -205.67], [-244.8, -206.15], [-242.9, -206.66], [-240.95, -207.13], [-239.2, -207.55], [-237, -207.72], [-237.25, -205.1]];
/** compare_q.md q05, Ulica Ivana Pavla II, left: long old concrete retaining wall behind the garage lane, the flats stand above it. Line: 2 m behind the middle of the mapped footway 1234304832; height (2 m) and both ends: our own choice. High side on the left */
export const BACK = [[-213.3, -248.8], [-201.3, -244.5], [-193.5, -241.5], [-181.3, -236.9]];
/** compare_q.md q03, looked at again on 24 December (Jul 2026): the gap between Zagrad and the house 265231515 is one wide flight of dark stone stairs from the pavement up, from house to house, and the pavement runs on level along the whole front of that house up to the garage entrance.
 * c = middle between the two mapped house corners, u = along the pavement, n = into the gap, half = half the width between the corners. The garage lane of the map lies behind the flight and keeps its height; what is really at the top was not seen. Depth of the flight: our own choice */
export const GAP = { c: [-278.4, -217.65], u: [0.9457, -0.3251], n: [-0.3251, -0.9457], half: 8.45, from: -0.6, to: 2.95 };
export const gapAt = (a, s) => [GAP.c[0] + GAP.u[0] * a + GAP.n[0] * s, GAP.c[1] + GAP.u[1] * a + GAP.n[1] * s];
const gapOwn = (x, z) => { const rx = x - GAP.c[0], rz = z - GAP.c[1]; return [rx * GAP.u[0] + rz * GAP.u[1], rx * GAP.n[0] + rz * GAP.n[1]]; };
/** step under the front of 265231515, 0.35 m inside its walls, high side on the left */
const FRONT = [[-271.24, -223.91], [-270.13, -220.86], [-249.1, -225.76], [-248.2, -229]];
/** nearest point of a street: [metres from the middle, x, z, half width] */
function street(city, name, x, z) {
  let b = [1e9, 0, 0, 0]; for (const e of city.edges) if (e.name === name && !e.layer) for (let k = 1; k < e.pts.length; k++) {
    const p = e.pts[k - 1], q = e.pts[k], dx = q[0] - p[0], dz = q[2] - p[2], t = Math.min(1, Math.max(0, ((x - p[0]) * dx + (z - p[2]) * dz) / (dx * dx + dz * dz || 1))), px = p[0] + dx * t, pz = p[2] + dz * t, d = Math.hypot(x - px, z - pz); if (d < b[0]) b = [d, px, pz, e.w / 2];
  } return b;
}
/** compare u13, Ulica Franje Račkoga: open gravel yard behind a dark mesh fence, bare brown rock behind it; the house 1217117613 of OpenStreetMap is not there any more. FRONT = line of the fence, more than 3 m outside the free width of the road, from our fence further up to the corner of the house 1217117614. Depth of the yard and form of the rock: our own choice */
export const RACKOGA = { front: [[814.5, -356.35], [812.9, -353.4], [811, -349.9], [809.3, -346.6], [807.9, -343.4], [806.95, -340.4]], deep: 13, rise: 3 };
/** house 1217117616 at the back of that yard, set low by buildings (floor 42.4): the ground is cut to its floor, the rock stands behind it */
export const BACKHOUSE = { ring: [[826.95, -325.44], [815.44, -330.08], [818.15, -336.75], [829.66, -332.12]], floor: 42.4 };
export function levelYards(ground, city, h, m) {
  const S = ground.steps, un = v => Math.round((v + 10) * 200), grid = (x0, x1, z0, z1, f) => { for (let j = Math.ceil((z0 - m.z0) / m.cell); j <= (z1 - m.z0) / m.cell; j++) for (let i = Math.ceil((x0 - m.x0) / m.cell); i <= (x1 - m.x0) / m.cell; i++) f(j * m.nx + i, m.x0 + i * m.cell, m.z0 + j * m.cell); };
  /** set: [grid point, x, z, ground below, ground above]; the points beside the wall know both. The ground mesh is cut open along the line (podzid.js slits) */
  const cut = (P, set, look) => { const cum = walk(P); for (const [q, x, z, low, high] of set) if (near(P, cum, x, z)[0] < 3.2) S.lu.set(q, [Math.min(low, high), high]); S._cells(P, cum); city.lines.push({ ...(look ?? { kind: 'cut', type: 'cut', step: 1 }), layer: 0, pts: P.map(p => [+p[0].toFixed(2), 0, +p[1].toFixed(2)]) }); };
  { // ---- Dolac: level from the street to the house at the back and past it to the wall. Between house and palace the ground climbs evenly, and starts only at the corner of the house, so that no mound lies before its front: not seen, our own choice
    const P = UNDER, cum = walk(P), set = [], put = []; S.flat = new Set(); // the ground under the houses beside it stays high: without this list the terrace rule (zones.js Steep) takes the house edges for a steep yard and builds garden walls into it
    grid(-245, -130, -175, -70, (q, x, z) => { const rx = x - O[0], rz = z - O[1], a = rx * E[0] + rz * E[1], d = rx * E[1] - rz * E[0]; if (d > -2 && d < 64 && a > -34 && a < 12) S.flat.add(q); });
    grid(-245, -140, -170, -80, (q, x, z) => {
      const rx = x - O[0], rz = z - O[1], a = rx * E[0] + rz * E[1], d = rx * E[1] - rz * E[0]; if (d < 0.2 || d > 64 || a > (d > 3.5 ? 6.8 : 3.2) || a < -33 || S.lu.has(q)) return;
      const s = street(city, 'Dolac', ...at(a, 0)), y = un(ground.heightAt(s[1], s[2]) + 0.12), n = near(P, cum, x, z), old = h[q], low = Math.min(old, y);
      if (d > 48 && a < -6) { const right = n[2] <= 0 && d < 60 && (a > -26.5 || n[0] < 3.2); if (n[0] < 3.2 || right) set.push([q, x, z, low, old]); if (right) put.push([q, low]); return; }
      if (a < (d < 1.5 ? -27 : d < 7.8 ? -28.4 : d < 44.5 ? -20.6 : -29)) return; const up = old - low, t = d < 30.5 || !up ? 0 : Math.max(soft(-8.9, -4, a) * Math.min(1, 51 * (d - 30.5) / up), a > -8.9 ? soft(46, 51, d) * (1 - soft(-4, -2, a)) : 0); /* the back of the house stands at the upper pavement: the step is hidden under it */ put.push([q, Math.round(low + (old - low) * t)]);
    }); for (const [q, v] of put) h[q] = v; cut(P, set); city.lines.push({ kind: 'barrier', type: 'podzid', style: 'concrete', parapet: 1, tight: 1, layer: 0, pts: DOLAC.map(p => [+p[0].toFixed(2), 0, +p[1].toFixed(2)]) });
  }
  S.flat ??= new Set(); for (const o of city.buildings) if (o.id in STOPS) { const n = o.ring.length, x = o.ring.reduce((s, p) => s + p[0], 0) / n, z = o.ring.reduce((s, p) => s + p[1], 0) / n, r = Math.max(...o.ring.map(p => Math.hypot(p[0] - x, p[1] - z))) + 2.9; grid(x - r, x + r, z - r, z + r, (q, u, v) => { if (Math.hypot(u - x, v - z) < r) S.flat.add(q); }); } // open bus shelters are paved underneath: a slope there is no terraced yard and gets no garden wall
  { // ---- Ivana Pavla II: pavement level up to the wall; in the gate the drive comes up behind the pillars
    const name = 'Ulica Ivana Pavla II.', W = VILLA.map(P => ({ P, c: walk(P), set: [] })), A = [...VILLA[0], ...VILLA[1]], ac = walk(A), len = ac[ac.length - 1], g0 = VILLA[0][2], put = [];
    grid(-400, -326, -212, -176, (q, x, z) => {
      if (S.lu.has(q)) return; const n = near(A, ac, x, z), past = n[1] < 1e-3 || n[1] > len - 1e-3; if (n[0] > 14 || (past && n[0] > 5)) return; const s = street(city, name, x, z), d = s[0] - s[3]; if (d < 0.3) return;
      const old = h[q], y = un(ground.heightAt(s[1], s[2]) + 0.02 + 0.012 * d), low = Math.min(old, y), lower = Math.round(old + (low - old) * (past ? 1 - n[0] / 5 : 1));
      const gx = (x - g0[0]) * 0.965 - (z - g0[1]) * 0.264, gate = Math.min(1, Math.max(0, gx < 0 ? 1 + gx / 1.5 : 1 - (gx - 5.6) / 3.2)); /* behind the right pillar the garden comes up slowly: a step at the end of the wall would be a spike in the ground, and the mapped drive runs there */ // along the wall, 0 to 4.35 between the pillars
      const high = gate > 0 ? Math.round(old + (Math.min(old, y + 48 * (n[2] > 0 ? n[0] : 0)) - old) * gate) : old; put.push([q, n[2] <= 0 ? lower : high]); /* 24 % up behind the gate */
      for (const w of W) if (near(w.P, w.c, x, z)[0] < 3.2) w.set.push([q, x, z, lower, high]);
    }); for (const [q, v] of put) h[q] = v; for (const w of W) cut(w.P, w.set);
  }
  { // ---- q04: light well between the pavement and the low house; under the house the ground stays low for some metres, at the west end it runs out into the bank
    const P = [...WELL, [-237.6, -200.8]], cum = walk(P), set = [], put = [], floor = un(13.9);
    grid(-272, -228, -214, -186, (q, x, z) => {
      if (S.lu.has(q)) return; const n2 = near(P, cum, x, z), right = n2[2] <= 0 && x > -264.5 && x < -236.4; if (n2[0] >= 3.2 && !right) return; const old = h[q], deep = Math.min(old, floor), low = Math.round(old + (deep - old) * soft(0.4, 5, n2[1]) * (1 - soft(5.6, 9.5, n2[0])));
      if (x > -264.5) S.flat.add(q); if (n2[0] < 3.2) set.push([q, x, z, low, old]); if (right) put.push([q, low]);
    }); for (const [q, v] of put) h[q] = v; cut(P, set);
  }
  { // ---- q03: before the glass front of Zagrad (house 103210517 of OpenStreetMap) the pavement is level up to the front; our terrain climbed 1.5 m there. The step lies 0.35 m inside the house
    const name = 'Ulica Ivana Pavla II.', flight = (x, z, y) => { const [a, s] = gapOwn(x, z), t = Math.min(1, Math.max(0, (s - GAP.from) / (GAP.to - GAP.from))), top = un(ground.heightAt(...gapAt(Math.max(-GAP.half, Math.min(GAP.half, a)), GAP.to + 0.1))); return Math.round(y + (Math.max(y, top) - y) * t); };
    const inGap = (x, z) => { const [a, s] = gapOwn(x, z); return Math.abs(a) <= GAP.half + 0.4 && s > -4 && s < GAP.to; }, P = [[-324.4, -205.67], [-286.95, -215.09], [-288, -219]], cum = walk(P), Q = FRONT, cq = walk(Q), set = [], put = [], setQ = [];
    grid(-328, -244, -231, -200, (q, x, z) => { // the gap and the front of the red house
      if (S.lu.has(q) || near(P, cum, x, z)[0] < 3.2) return; const n = near(Q, cq, x, z), gap = inGap(x, z), front = n[2] <= 0 && n[1] > cq[1] && n[1] < cq[2] && n[0] < 12, by = n[0] < 3.2; if (!gap && !front && !by) return; const s = street(city, name, x, z), d = s[0] - s[3], old = h[q]; if (d < 0.3) return;
      const y = Math.min(old, un(ground.heightAt(s[1], s[2]) + 0.02 + 0.012 * d)), side = n[1] < cq[1] || gap, low = side ? Math.min(old, flight(x, z, y)) : Math.round(old + (y - old) * (1 - soft(-255, -249.5, x))); if (n[2] > 0) S.flat.add(q); if (gap) S.flat.add(q); if (by) setQ.push([q, x, z, low, old]); if ((gap && n[2] <= 0) || front) put.push([q, low]);
    });
    grid(-328, -282, -222, -200, (q, x, z) => {
      if (S.lu.has(q)) return; const n3 = near(P, cum, x, z), right = n3[2] <= 0 && x < -286; if (n3[0] >= 3.2 && !right) return; const s = street(city, name, x, z), d = s[0] - s[3], old = h[q]; if (d < 0.3) return;
      const y = un(ground.heightAt(s[1], s[2]) + 0.02 + 0.012 * d), low = gapOwn(x, z)[0] > -GAP.half - 0.6 && gapOwn(x, z)[1] > GAP.from ? Math.min(old, flight(x, z, Math.min(old, y))) : Math.round(old + (Math.min(old, y) - old) * soft(-324, -318, x) * soft(-218.5, -215.5, z)); if (n3[2] > 0) S.flat.add(q); if (n3[0] < 3.2) set.push([q, x, z, low, old]); if (right || (n3[2] <= 0 && inGap(x, z))) put.push([q, low]);
    }); for (const [q, v] of put) h[q] = v; cut(P, set); cut(Q, setQ);
    const l = city.lines.find(o => o.kind === 'steps' && Math.hypot(o.pts[0][0] + 283.05, o.pts[0][2] + 230.53) < 0.6), at3 = (a, s) => { const [x, z] = gapAt(a, s); return [+x.toFixed(2), +ground.heightAt(x, z).toFixed(2), +z.toFixed(2)]; };
    if (l) { l.pts = [l.pts[0], at3(0, 6.7)]; l.count = 14; } city.lines.push({ kind: 'steps', type: 'steps', h: null, w: GAP.half * 2 - 0.1, across: GAP.half, tone: [0.30, 0.295, 0.285, 1], layer: 0, tunnel: false, bridge: false, count: 11, pts: [at3(0, GAP.from), at3(0, GAP.to)] });
  }
  { // ---- q05: the bank behind the wall is filled up to its top; in front of it nothing changes
    const P = BACK, cum = walk(P), len = cum[cum.length - 1], set = [], put = [], foot = Array.from({ length: Math.ceil(len) + 1 }, (_, i) => { const s = Math.min(len, i); let k = 1; while (k < P.length - 1 && cum[k] < s) k++; const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1]); return ground.heightAt(P[k - 1][0] + (P[k][0] - P[k - 1][0]) * t, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * t); });
    grid(-218, -172, -262, -230, (q, x, z) => {
      if (S.lu.has(q)) return; const w = near(P, cum, x, z), end = w[1] < 1e-3 || w[1] > len - 1e-3; if (w[0] > 13) return; const left = w[2] > 0, i = Math.min(foot.length - 2, Math.floor(w[1])), y = foot[i] + (foot[i + 1] - foot[i]) * (w[1] - i), old = h[q];
      const high = end ? old : Math.max(old, un(y + 2 * soft(0, 7, w[1]) * soft(0, 7, len - w[1]) + 0.04 * w[0])); if (w[0] < 3.2) set.push([q, x, z, old, high]); if (left && high > old) put.push([q, high]);
    }); for (const [q, v] of put) h[q] = v; cut(P, set, { kind: 'barrier', type: 'podzid', style: 'concrete', parapet: 0.3, tight: 1 });
  }
  { // ---- u13: yard on Račkoga. Level from the pavement to the rock; to the north it runs out where our terrain starts to climb closer to the street, to the south it ends under the house 1217117614
    const put = [], name = 'Ulica Franje Račkoga', A = [800.95, -346.84], u = [0.443, -0.897], w0 = [806.91, -340.32], w1 = [815.21, -336.92], wl = Math.hypot(w1[0] - w0[0], w1[1] - w0[1]), wn = [(w1[1] - w0[1]) / wl * -1, (w1[0] - w0[0]) / wl];
    grid(800, 834, -368, -332, (q, x, z) => {
      if (S.lu.has(q)) return; const s = street(city, name, x, z), d = s[0]; if (d < 5.3 || x < s[1] || d > 20) return; const a = (x - A[0]) * u[0] + (z - A[1]) * u[1], in614 = (x - w0[0]) * wn[0] + (z - w0[1]) * wn[1]; // in614: metres behind the end wall of the house, seen from the yard
      if (a > 19 || in614 > 3.2 || a < -8) return; const D = RACKOGA.deep - 5.4 * soft(9.5, 17, a), old = h[q], y = Math.min(old, un(ground.heightAt(s[1], s[2]) + 0.08 + 0.015 * (d - 5.3))), t = Math.min(1, Math.max(0, (d - D) / RACKOGA.rise));
      if (d < D + RACKOGA.rise + 2) S.flat.add(q); const low = y + (old - y) * Math.max(t * t * (3 - 2 * t), soft(0.4, 3.2, in614), soft(16, 19, a)); if (low < old) put.push([q, Math.round(low)]);
    });
    const R = BACKHOUSE.ring, out = (x, z) => { let b = 1e9, n = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const dx = R[i][0] - R[j][0], dz = R[i][1] - R[j][1], t = Math.min(1, Math.max(0, ((x - R[j][0]) * dx + (z - R[j][1]) * dz) / (dx * dx + dz * dz))); b = Math.min(b, Math.hypot(x - R[j][0] - dx * t, z - R[j][1] - dz * t)); if ((R[i][1] > z) !== (R[j][1] > z) && x < dx * (z - R[j][1]) / dz + R[j][0]) n = !n; } return n ? 0 : b; }, was = new Map(put);
    grid(808, 838, -346, -316, (q, x, z) => { if (S.lu.has(q)) return; const r = out(x, z); if (r > 6) return; S.flat.add(q); const old = was.get(q) ?? h[q], low = Math.min(old, Math.round(un(BACKHOUSE.floor) + (old - un(BACKHOUSE.floor)) * soft(0.9, 4.2, r))); if (low < old) was.set(q, low); }); for (const [q, v] of was) h[q] = v;
  }
  { // ---- harbour tracks along the Riva: the quay lies half a metre lower than the Riva, and the edge between them ran in teeth of 2 m under the track, which went up and down by 13 cm. The edge lies 2.4 m beside the track now, on its landward side, and paving and gravel beside a track lie even. Streets keep their heights: nothing changes nearer than 0.5 m to a carriageway
    const T = city.lines.filter(l => l.kind === 'railway' && !l.layer && l.pts.some(p => p[0] > -470 && p[0] < -60 && p[2] > -8 && p[2] < 230)).map(l => { const P = l.pts.map(p => [p[0], p[2]]); return [P, walk(P)]; }), R = city.edges.filter(e => !e.layer && e.pts.some(p => p[0] > -500 && p[0] < -30 && p[2] > -40 && p[2] < 260)).map(e => { const P = e.pts.map(p => [p[0], p[2]]); return [P, walk(P), e.w / 2]; }), put = [], n = Math.ceil(8 / m.cell), off = (L, x, z) => { let r = 99; for (const [P, c, w = 0] of L) r = Math.min(r, near(P, c, x, z)[0] - w); return r; };
    grid(-470, -80 /* further east the quay climbs evenly, there is no edge */, -10, 230, (q, x, z) => { if (S.lu.has(q) || off(T, x, z) > 2.4 || off(R, x, z) <= 0.5) return; let a = 0, b = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const v = h[q + j * m.nx + i], g = h[q] - v; if (g > 60 && g < 160) { a += v; b++; } } if (b > 2) { put.push([q, Math.round(a / b)]); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) S.flat.add(q + j * m.nx + i); /* the edge is no terraced yard */ } }); for (const [q, v] of put.splice(0)) h[q] = v;
    grid(-470, -60, -10, 230, (q, x, z) => {
      if (S.lu.has(q)) return; const r = off(T, x, z), d = off(R, x, z); if (r >= 6 || d <= 0.5) return;
      let a = 0, b = 0; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const k = q + j * m.nx + i, D = Math.hypot(i, j) * m.cell; if (D > 8 || S.lu.has(k) || Math.abs(h[k] - h[q]) > 70) continue; const g = Math.exp(-D * D / 24); a += g * h[k]; b += g; } // 70 = 35 cm: past the edge of the quay nothing counts
      const v = Math.round(h[q] + (a / b - h[q]) * (1 - soft(3, 6, r)) * soft(0.5, 3, d)); if (v !== h[q]) put.push([q, v]);
    }); for (const [q, v] of put) h[q] = v;
  }
  { // ---- garage mouth: the lane sinks between two walls
    const { m: M, e, w, from, to, drop } = MOUTH, P = [[from + 0.4, w], [to, w], [to, -w], [from + 0.4, -w]].map(q => mouthAt(...q)), cum = walk(P), set = [], put = [], base = s => ground.heightAt(...mouthAt(Math.min(0, s), 0)), B = Array.from({ length: 25 }, (_, i) => base(i - 20));
    grid(-232, -198, -256, -226, (q, x, z) => {
      if (S.lu.has(q)) return; const s = (x - M[0]) * e[0] + (z - M[1]) * e[1], n = near(P, cum, x, z), inside = n[2] <= 0 && s > from && s < to + 0.01 && n[0] <= w + 0.01; if (n[0] >= 3.2 && !inside) return;
      const old = h[q], c = Math.min(3.99, Math.max(-20, s)) + 20, i = Math.floor(c), y = B[i] + (B[i + 1] - B[i]) * (c - i) - drop * soft(from, 0, s), low = s <= from ? old : Math.min(old, un(y)); set.push([q, x, z, low, old]); if (inside) put.push([q, low]);
    }); for (const [q, v] of put) h[q] = v; cut(P, set, { kind: 'barrier', type: 'podzid', style: 'concrete', parapet: 0.85, tight: 1 });
  }
}
