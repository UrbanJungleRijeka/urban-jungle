// Closes open seams in the ground. The surfaces are built in 16 m cells and cut around decks and walls; where one side of a common edge
// has a corner that the other side lacks, the two follow the ground differently and the bright distance shines through. Every open edge
// gets the corners that lie on it, also across tile borders. Runs after the terraces, before anything else is laid on the ground.
const KEYS = ['soft', 'asphalt', 'paving'], CELL = 2, NEAR = 0.0025, LAYER = 0.006, MOST = 24;

export function weldGround(ctx, S) {
  const G = ctx.ground, stats = { open: 0, edges: 0, points: 0 };
  for (const key of KEYS) {
    const soups = [...S.map].filter(([k, s]) => k.split('|')[0] === key && s.m).map(e => e[1]);
    // corners by place and height (1 mm, 4 mm), the same numbers in all tiles
    const ids = new Map(), X = [], Y = [], Z = [], N = [], of = soups.map(s => {
      const re = new Int32Array(s.n); for (let i = 0; i < s.n; i++) { const x = s.P[i * 3], y = s.P[i * 3 + 1], z = s.P[i * 3 + 2], k = `${Math.round(x * 1000)},${Math.round(z * 1000)},${Math.round(y * 250)}`; let v = ids.get(k); if (v === undefined) { ids.set(k, v = X.length); X.push(x); Y.push(y); Z.push(z); N.push(s.N[i * 4], s.N[i * 4 + 1], s.N[i * 4 + 2]); } re[i] = v; } return re;
    }); ids.clear();
    const many = X.length, dir = new Set(), ek = (a, b) => a * many + b;
    soups.forEach((s, q) => { for (let t = 0; t < s.m; t += 3) for (let e = 0; e < 3; e++) dir.add(ek(of[q][s.I[t + e]], of[q][s.I[t + (e + 1) % 3]])); });
    // corners at the end of an open edge, in a grid
    const mark = new Uint8Array(many), grid = new Map(), gk = (i, j) => i * 65536 + j; let open = 0;
    for (const k of dir) { const a = Math.floor(k / many), b = k % many; if (a === b || dir.has(ek(b, a))) continue; open++; mark[a] = mark[b] = 1; } stats.open += open;
    for (let v = 0; v < many; v++) if (mark[v]) { const k = gk(Math.floor(X[v] / CELL) + 2048, Math.floor(Z[v] / CELL) + 2048); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(v); }
    const lift = new Float32Array(many).fill(NaN), over = v => { if (lift[v] !== lift[v]) lift[v] = Y[v] - G.heightAt(X[v], Z[v]); return lift[v]; };
    const on = (a, b) => { // corners strictly between a and b, in order: [corner, share of the way]
      const dx = X[b] - X[a], dz = Z[b] - Z[a], L = Math.hypot(dx, dz), out = []; if (L < 0.02) return out;
      for (let i = Math.floor((Math.min(X[a], X[b]) - NEAR) / CELL); i <= Math.floor((Math.max(X[a], X[b]) + NEAR) / CELL); i++) for (let j = Math.floor((Math.min(Z[a], Z[b]) - NEAR) / CELL); j <= Math.floor((Math.max(Z[a], Z[b]) + NEAR) / CELL); j++) for (const v of grid.get(gk(i + 2048, j + 2048)) ?? []) {
        if (v === a || v === b) continue; const px = X[v] - X[a], pz = Z[v] - Z[a], t = (px * dx + pz * dz) / (L * L); if (t * L < 0.004 || (1 - t) * L < 0.004 || Math.abs(px * dz - pz * dx) / L > NEAR) continue;
        if (Math.abs(over(v) - over(a) - (over(b) - over(a)) * t) > LAYER) continue; out.push([v, t]); // another layer: under a deck, the copy below a cut, a terrace
      }
      out.sort((p, q) => p[1] - q[1]); return out.filter((p, i) => !i || (p[1] - out[i - 1][1]) * L > 0.003).slice(0, MOST);
    };
    soups.forEach((s, q) => {
      const re = of[q], m0 = s.m, extra = new Map(), old = s.I.slice(0, m0); let changed = false; const T = [];
      for (let t = 0; t < m0; t += 3) {
        const I = [old[t], old[t + 1], old[t + 2]], E = [0, 1, 2].map(e => { const a = re[I[e]], b = re[I[(e + 1) % 3]]; return a === b || dir.has(ek(b, a)) ? [] : on(a, b); });
        if (!E[0].length && !E[1].length && !E[2].length) { T.push(I[0], I[1], I[2]); continue; } changed = true;
        const P = E.map((l, e) => l.map(([v, f]) => { const a = I[e], b = I[(e + 1) % 3], k = `${v},${Math.min(a, b)},${Math.max(a, b)}`; let i = extra.get(k); if (i === undefined) { const mix = (A, n, c) => A[a * n + c] * (1 - f) + A[b * n + c] * f; i = s.vert(X[v], Y[v], Z[v], N[v * 3] / 32767, N[v * 3 + 1] / 32767, N[v * 3 + 2] / 32767, mix(s.U, 2, 0), mix(s.U, 2, 1)); for (let c = 0; c < 4; c++) s.C[i * 4 + c] = Math.round(mix(s.C, 4, c)); extra.set(k, i); stats.points++; } return i; })); stats.edges += E.filter(l => l.length).length;
        const cut = (a, b, c, ab, bc, ca) => { // halve at a corner in the middle of an edge until none is left: no triangle without an area
          if (ab.length) { const h = ab.length >> 1, p = ab[h]; cut(a, p, c, ab.slice(0, h), [], ca); cut(p, b, c, ab.slice(h + 1), bc, []); } else if (bc.length) cut(b, c, a, bc, ca, ab); else if (ca.length) cut(c, a, b, ca, ab, bc); else T.push(a, b, c);
        }; cut(I[0], I[1], I[2], P[0], P[1], P[2]);
      }
      if (changed) { s.I = Uint32Array.from(T); s.m = T.length; }
    });
  }
  return stats;
}
