// Free room beside the car: shared by the tricks of Classic (style.js) and the near misses of the arcade modes (arcade/near.js).
export const HALF_W = 0.87, HALF_L = 2.02, SOFT = /car|vehicle|parked|van|truck|bus|moto|pole|lamp|sign|tree|bin|bollard|post/i;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** calls see(object, side, gap) for everything beside the car: side -1 left, 1 right; gap in metres from the car's flank. q = scratch array */
export function besideCar(C, v, q, see) {
  const h = v.heading * Math.PI / 180, fx = Math.sin(h), fz = -Math.cos(h), X = v.pos.x, Z = v.pos.z, list = C.query(X, Z, 3.4, v.pos.y + 0.25, v.pos.y + 1.2, q);
  const at = (x, z, r, o) => { const dx = x - X, dz = z - Z, a = dx * fx + dz * fz, b = -dx * fz + dz * fx; if (Math.abs(a) > HALF_L) return; const g = Math.abs(b) - HALF_W - r; if (g >= -0.3) see(o, b < 0 ? -1 : 1, g); };
  for (const o of list) { if (o.t) at(o.x, o.z, o.r, o); else { const ex = o.bx - o.ax, ez = o.bz - o.az, l2 = ex * ex + ez * ez || 1; for (let i = -1; i < 2; i++) { const px = X + fx * i * 1.7, pz = Z + fz * i * 1.7, t = clamp(((px - o.ax) * ex + (pz - o.az) * ez) / l2, 0, 1); at(o.ax + ex * t, o.az + ez * t, 0, o); } } }
}
