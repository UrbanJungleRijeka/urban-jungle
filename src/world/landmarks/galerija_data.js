// The half-open gallery on Bulevar oslobođenja (OpenStreetMap: tunnel, layer -1). One description for the model (galerija.js) and for the light.
// Length, line and height of the road: OpenStreetMap and terrain. The rest is our own choice: 4.5 m clear for lorries and buses plus 0.1 m, cross beams 0.6 m deep (about 1/15 of the 8.85 m they span), so the ceiling is at 5.2 m;
// 12 bays of 6.3 m, about three quarters of that span; low wall chest-high with its coping (1.1 + 0.1 m), a little above an ordinary concrete barrier. At most 14 lamps: env/ambient.js has room for no more.
export const GAL = { from: 0.5, to: 76.5, half: 4.2, wall: 0.45, ceil: 5.2, roof: 5.7, beam: 0.6, parapet: 1.1, bays: 12, lamp: 4.68 };
/** {L, at(s, d, h) -> [x, y, z], find(x, z) -> {s, d, y} | null, bay, lamps: [[x, y, z]], columns: [s]}. s = metres from the west end along the street, d = metres to the right (downhill, the open side), h = above the road, y = height of the road. Every lamp hangs GAL.lamp above the road */
export function gallery(city) {
  const e = city.edges.find(q => q.tunnel && q.name === 'Bulevar oslobođenja' && !q.levels); if (!e) return null;
  const R = e.pts.map(p => [p[0], p[1], p[2]]); if (R[0][0] > R[R.length - 1][0]) R.reverse(); const cum = [0]; for (let i = 1; i < R.length; i++) cum.push(cum[i - 1] + Math.hypot(R[i][0] - R[i - 1][0], R[i][2] - R[i - 1][2])); const L = cum[cum.length - 1];
  const on = s => { let i = 0; while (i < R.length - 2 && cum[i + 1] < s) i++; const t = (s - cum[i]) / (cum[i + 1] - cum[i]), a = R[i], b = R[i + 1]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  const at = (s, d, h) => { const p = on(s), a = on(Math.max(0, s - 3.4)), b = on(Math.min(L, s + 3.4)), x = b[0] - a[0], z = b[2] - a[2], l = Math.hypot(x, z) || 1; return [p[0] - z / l * d, p[1] + h, p[2] + x / l * d]; };
  /** the reverse of at(); null outside the walls and beyond the two mouths */
  const find = (x, z) => {
    let m = (GAL.half + GAL.wall + 0.3) ** 2, r = null; for (let i = 0; i < R.length - 1; i++) { const a = R[i], b = R[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (l * l))), ex = x - a[0] - dx * t, ez = z - a[2] - dz * t, q = ex * ex + ez * ez; if (q < m) { m = q; r = { s: cum[i] + l * t, d: Math.sign(ez * dx - ex * dz) * Math.sqrt(q), y: a[1] + (b[1] - a[1]) * t }; } }
    return r && r.s >= GAL.from && r.s <= GAL.to ? r : null; };
  const bay = (GAL.to - GAL.from) / GAL.bays, columns = Array.from({ length: GAL.bays + 1 }, (_, i) => GAL.from + 0.3 + (GAL.to - GAL.from - 0.6) * i / GAL.bays), lamps = Array.from({ length: GAL.bays }, (_, i) => at(GAL.from + bay * (i + 0.5), 0, GAL.lamp));
  return { L, at, find, bay, columns, lamps };
}