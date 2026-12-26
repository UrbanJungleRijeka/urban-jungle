// Look of the underpass in Krešimirova (compare_t.md t3): dark ribbed concrete, a flat slab on steel girders, no vault. Only what is seen: heights, widths and solids stay in decks.js.
// Forms and colours after the description in words; every size is our own choice within the height the map gives (maxheight 4.5).
// at(k, d, y): point at joint k of the deck, d metres to the right, y metres above the road. Right of the edge = sea side.
const WALL = [0.30, 0.285, 0.26], SLAB = [0.36, 0.35, 0.33], BEAM = [0.13, 0.13, 0.135]; // tints of the material 'tunnel'
export const GIRDER = [0.052, 0.052, 0.056], PALE = [0.60, 0.61, 0.60], RUST = [0.36, 0.115, 0.03], EDGE = [0.62, 0.60, 0.56, 1], PLATE = [0.17, 0.085, 0.045];
const STRIP = 0.38, KERB = 0.05; // width and height of the raised strip at the foot of the walls

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** one piece of the closed part: two walls with ribs, flat ceiling, girders across. day = daylight at both ends */
export function section(S, { at, P, R, hw }, k, h0, h1, day) {
  const so = S.at('tunnel', P[k][0], P[k][2]), s0 = P[k][3], L = P[k + 1][3] - s0, dx = (P[k + 1][0] - P[k][0]) / L, dz = (P[k + 1][2] - P[k][2]) / L, r = R[k], H = t => h0 + (h1 - h0) * t;
  const pt = (t, d, y) => mix(at(k, d, y), at(k + 1, d, y), t), light = t => day[k] + (day[k + 1] - day[k]) * t;
  const quad = (Q, n, col) => { const I = Q.map(([t, d, y, u]) => so.vert(...pt(t, d, y), ...n, s0 + L * t, u, ...col, light(t))); so.quad(...I); };
  const right = [r[0], 0, r[1]], left = [-r[0], 0, -r[1]], back = [-dx, 0, -dz], fore = [dx, 0, dz];
  quad([[0, -hw, -0.1, 0], [1, -hw, -0.1, 0], [1, -hw, H(1), H(1)], [0, -hw, H(0), H(0)]], right, WALL);
  quad([[1, hw, -0.1, 0], [0, hw, -0.1, 0], [0, hw, H(0), H(0)], [1, hw, H(1), H(1)]], left, WALL);
  quad([[0, -hw, H(0), 0], [1, -hw, H(1), 0], [1, hw, H(1), 2 * hw], [0, hw, H(0), 2 * hw]], [0, -1, 0], SLAB);
  for (let q = Math.ceil(s0 / 0.8) * 0.8; q < s0 + L - 0.02; q += 0.8) { // ribs, the same spacing as on the open walls
    const t0 = (q - s0) / L, t1 = Math.min(1, t0 + 0.2 / L), o = hw - 0.05;
    quad([[t0, -o, KERB, 0], [t1, -o, KERB, 0], [t1, -o, H(t1), H(t1)], [t0, -o, H(t0), H(t0)]], right, WALL); quad([[t1, o, KERB, 0], [t0, o, KERB, 0], [t0, o, H(t0), H(t0)], [t1, o, H(t1), H(t1)]], left, WALL);
    for (const g of [-1, 1]) { const a = g * hw, b = g * o, lo = Math.min(a, b), hi = Math.max(a, b); quad([[t0, lo, KERB, 0], [t0, hi, KERB, 0.05], [t0, hi, H(t0), 0.05], [t0, lo, H(t0), 0]], back, WALL); quad([[t1, hi, KERB, 0], [t1, lo, KERB, 0.05], [t1, lo, H(t1), 0.05], [t1, hi, H(t1), 0]], fore, WALL); }
  }
  for (let q = Math.ceil(s0 / 2.6) * 2.6; q < s0 + L - 0.02; q += 2.6) { // girders under the slab
    const t0 = (q - s0) / L, t1 = Math.min(1, t0 + 0.28 / L), y = Math.max(4.5, H(t0) - 0.24); if (H(t0) - y < 0.06) continue;
    quad([[t0, -hw, y, 0], [t1, -hw, y, 0.3], [t1, hw, y, 0.3], [t0, hw, y, 0]], [0, -1, 0], BEAM);
    quad([[t0, -hw, y, 0], [t0, hw, y, 0], [t0, hw, H(t0), 0.3], [t0, -hw, H(t0), 0.3]], back, BEAM); quad([[t1, hw, y, 0], [t1, -hw, y, 0], [t1, -hw, H(t1), 0.3], [t1, hw, H(t1), 0.3]], fore, BEAM);
  }
}

/** four small orange lights high on the wall at the sea side, over the whole closed part; called per piece */
export function lights(S, { at, P, hw }, k, h) {
  const n = P.length - 1, all = P[n][3], s0 = P[k][3], L = P[k + 1][3] - s0;
  for (let i = 0; i < 4; i++) { const s = all * (i + 0.5) / 4; if (s < s0 || s >= s0 + L) continue; const p = mix(at(k, hw - 0.12, h - 0.75), at(k + 1, hw - 0.12, h - 0.75), (s - s0) / L); S.at('lamp', p[0], p[2]).box(p[0], p[1], p[2], 0.16, 0.09, 0.05, (P[k + 1][0] - P[k][0]) / L, (P[k + 1][2] - P[k][2]) / L, [1, 0.5, 0.14], 1, true); }
}

/** low raised strip at the foot of the walls, here and there under a rusty plate */
export function strip(S, { at, P, hw }, k, g, day) {
  const kb = S.at('kerb', P[k][0], P[k][2]), s0 = P[k][3], L = P[k + 1][3] - s0, a = g > 0 ? hw - STRIP : -hw, b = g > 0 ? hw + 0.02 : -hw + STRIP, i = g > 0 ? a : b, col = [0.42, 0.41, 0.38, 0.5 - 0.4 * (1 - (day[k] + day[k + 1]) / 2)];
  kb.face(at(k, a, KERB), at(k, b, KERB), at(k + 1, b, KERB), at(k + 1, a, KERB), col, 1, s0);
  g > 0 ? kb.face(at(k, i, -0.05), at(k, i, KERB), at(k + 1, i, KERB), at(k + 1, i, -0.05), col, 1, s0) : kb.face(at(k + 1, i, -0.05), at(k + 1, i, KERB), at(k, i, KERB), at(k, i, -0.05), col, 1, s0);
  for (let q = Math.ceil((s0 - (g > 0 ? 4 : 9)) / 13) * 13 + (g > 0 ? 4 : 9); q < s0 + L; q += 13) { if (q < s0) continue; const p = mix(at(k, g * (hw - STRIP / 2), KERB), at(k + 1, g * (hw - STRIP / 2), KERB), (q - s0) / L); S.at('metal', p[0], p[2]).box(p[0], p[1] - 0.005, p[2], 0.7, 0.02, STRIP / 2 - 0.02, (P[k + 1][0] - P[k][0]) / L, (P[k + 1][2] - P[k][2]) / L, PLATE); }
}

/** steel guard rail with two beams and a close row of pale posts, along points on the top of a wall */
export function crash(S, P) {
  let next = 0, s = 0; const up = (p, y) => [p[0], p[1] + y, p[2]];
  for (let k = 0; k < P.length - 1; k++) {
    const a = P[k], b = P[k + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < 0.05) continue; const mt = S.at('metal', (a[0] + b[0]) / 2, (a[2] + b[2]) / 2);
    for (const y of [0.42, 0.80]) mt.beam(up(a, y), up(b, y), 0.05, 0.2, [0.40, 0.42, 0.43]);
    while (next <= s + L) { const t = (next - s) / L; mt.box(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.04, a[2] + (b[2] - a[2]) * t, 0.035, 0.97, 0.04, (b[0] - a[0]) / L, (b[2] - a[2]) / L, PALE); next += 1.1; } s += L;
  }
}

/** front of the slab: v(d, y, t) = point d metres to the side, y above the road, t in front of the end; o = lower edge, top = upper edge, half = half width */
export function front(S, v, o, top, half, T, rx, rz) {
  const p = v(0, 0, T), mt = S.at('metal', p[0], p[2]), co = S.at('concrete', p[0], p[2]), bar = (so, d0, d1, y0, y1, t, thick, col, ...more) => { const c = v((d0 + d1) / 2, y0, t); so.box(c[0], c[1], c[2], Math.abs(d1 - d0) / 2, y1 - y0, thick, rx, rz, col, ...more); }, slab = Math.max(o + 0.34, top - 0.34);
  bar(co, -half, half, slab, top, T + 0.02, 0.14, EDGE, 1, true);                                              // pale worn edge of the slab
  bar(mt, -half + 0.45, half - 0.45, o, slab, T + 0.02, 0.03, GIRDER); for (const y of [o, slab - 0.05]) bar(mt, -half + 0.45, half - 0.45, y, y + 0.05, T + 0.05, 0.11, GIRDER); // web and two flanges
  for (let i = 1; i < 6; i++) bar(mt, -half + 0.45 + (half * 2 - 0.9) * i / 6 - 0.02, -half + 0.45 + (half * 2 - 0.9) * i / 6 + 0.02, o + 0.05, slab - 0.05, T + 0.08, 0.05, GIRDER); // stiffeners
  bar(mt, -0.42, 0.42, o + 0.09, Math.min(slab - 0.06, o + 0.36), T + 0.17, 0.012, [0.46, 0.44, 0.36]);        // small plate, bare
  const lo = o + 0.12, hi = top - 0.08; for (let i = 0; i < 3; i++) { const y = lo + (hi - lo) * i / 2; mt.beam(v(-half + 0.5, y, T + 0.42), v(half - 0.5, y, T + 0.42), 0.035, 0.07, RUST); }
  for (let i = 0; i < 8; i++) { const d = -half + 0.8 + (half * 2 - 1.6) * i / 7; bar(mt, d - 0.035, d + 0.035, lo - 0.06, top - 0.02, T + 0.36, 0.012, RUST); }
}
