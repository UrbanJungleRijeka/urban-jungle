// Breakable posts, signs, bins and hydrants inside the free width (B.l, B.r) of a race or drift circuit step aside while that circuit is driven.
// Worked out from the running session's own circuit, so it stays right when streets, circuits or the placement change. In free roam everything stands.

/** colliders of `list` that reach into the free width of circuit B */
export function inWidth(B, list) {
  const C = 24, G = new Map(), key = (i, j) => i * 65536 + j, out = []; for (let i = 0; i < B.n; i++) { const k = key(Math.floor(B.c[i * 3] / C), Math.floor(B.c[i * 3 + 2] / C)); let l = G.get(k); if (!l) G.set(k, l = []); l.push(i); }
  for (const o of list) {
    const r = o.r ?? 0, gx = Math.floor(o.x / C), gz = Math.floor(o.z / C); let hit = false;
    for (let a = gx - 1; a <= gx + 1 && !hit; a++) for (let b = gz - 1; b <= gz + 1 && !hit; b++) for (const i of G.get(key(a, b)) ?? []) {
      const dx = o.x - B.c[i * 3], dz = o.z - B.c[i * 3 + 2], y = B.c[i * 3 + 1]; if (o.y1 < y + 0.2 || o.y0 > y + 2 || Math.abs(dx * B.nz[i] - dz * B.nx[i]) > B.step * 0.6 + r) continue;
      const la = dx * B.nx[i] + dz * B.nz[i]; if (la - r < B.r[i] - 0.02 && la + r > 0.02 - B.l[i]) { hit = true; break; }
    } if (hit) out.push(o);
  } return out;
}
