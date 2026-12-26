// Where a street ends without a kerb (grass, wild ground, dry earth right at the asphalt) the vertices of the carriageway say so: blue vertex colour of the soup 'asphalt', code 0.
// 1 = the edge beside this vertex has no kerb, 0 = kerb, or no edge near. The shader has the distance to the edge from the lane map (field.js), so this is only a yes or no.
const RING = Array.from({ length: 16 }, (_, k) => [Math.cos(k * Math.PI / 8), Math.sin(k * Math.PI / 8)]);
export function softEdges(ctx, S) {
  const G = ctx.ground; let n = 0;
  for (const [name, s] of S.map) {
    if (!name.startsWith('asphalt|')) continue;
    for (let i = 0; i < s.n; i++) {
      if (s.U[i * 2] !== 0) continue; const x = s.P[i * 3], z = s.P[i * 3 + 2]; let soft = 0, hard = 0;
      for (const d of [0.6, 1.2]) { for (const [a, b] of RING) { const k = G.surfaceAt(x + a * d, z + b * d); if (k === 'grass' || k === 'wild') soft++; else if (k === 'sidewalk' || k === 'pedestrian' || k === 'steps') hard++; } if (soft + hard) break; }
      const v = soft > hard ? 255 : 0; s.C[i * 4 + 2] = v; if (v) n++;
    }
  }
  return n;
}