// Landmarks outside the centre: buildings no pattern of the generator can
// describe. A note gives simple solids in metres; here they become walls, roofs,
// domes, shells, window rows and trusses in the materials of the other notes.
//
// Points are [u, v]: u to the right and v forward of the heading, from t.x, t.z.
// With "world": true they are [x, z] of the map. Heights count from the ground
// at t.x, t.z (or from t.base, metres above the sea).
import * as THREE from 'three';

const TAU = Math.PI * 2, RAD = Math.PI / 180;
const round = (n, from, to) => Array.from({ length: n + 1 }, (_, k) => (from + (to - from) * k / n) * RAD);
const hash = (a, b) => { let n = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };

/** Where a point of the note lies on the map. */
export function frame(t) {
  if (t.world) return (u, v) => [u, v];
  const a = (t.heading ?? 0) * RAD, c = Math.cos(a), s = Math.sin(a);
  return (u, v) => [t.x + u * c + v * s, t.z + u * s - v * c];
}
/** All parts in turn, with repeats and turned copies written out. at(u, v) gives [x, z]. */
export function* pieces(t) {
  function* walk(list, at, up) {
    for (const p of list) {
      if (p.k !== 'repeat') { yield { p, at, up }; continue; }
      const [du = 0, dv = 0, dy = 0] = p.step ?? [], [cu, cv] = p.about ?? [0, 0];
      for (let i = 0; i < Math.min(400, p.n); i++) {
        const a = (p.turn ?? 0) * i * RAD, c = Math.cos(a), s = Math.sin(a);
        yield* walk(p.parts, (u, v) => at(cu + (u - cu) * c + (v - cv) * s + du * i, cv - (u - cu) * s + (v - cv) * c + dv * i), up + dy * i);
      }
    }
  }
  yield* walk(t.parts, frame(t), 0);
}
/** The outline a part covers on the ground, as [x, z] points, or null. */
export function outline({ p, at }) {
  if (p.k === 'prism' || p.k === 'gable' || p.k === 'hip') return p.p.map(q => at(...q));
  if (p.k === 'box') { const a = (p.turn ?? 0) * RAD, c = Math.cos(a), s = Math.sin(a), [w, d] = p.size; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => at(p.at[0] + i * w / 2 * c + j * d / 2 * s, p.at[1] - i * w / 2 * s + j * d / 2 * c)); }
  if (p.k === 'cyl' || p.k === 'dome') { const r = Math.max(p.r, p.r1 ?? 0), a = round(16, p.from ?? 0, p.to ?? 360); return a.slice(0, -1).map(q => at(p.at[0] + Math.sin(q) * r, p.at[1] + Math.cos(q) * (p.rv ?? r))); }
  return null;
}

/** on(material) is the batch of a material, tint(material, colour) its colour, y the ground, near false for the plain version far away. */
export function* build(t, on, tint, y, near) {
  const base = t.base ?? y(t.x, t.z), mid = t.world ? [t.x, t.z] : [0, 0];
  let spent = 0;
  for (const { p, at, up } of pieces(t)) {
    const m = p.m === 'closed' ? 'plain' : p.m ?? 'render', colour = tint(m, p.c), g = base + up, P = (u, v, h) => { const [x, z] = at(u, v); return [x, g + h, z]; };
    const b = on(p.smooth ? '~' + m : m);
    const lid = (ring, h, mat, c, holes = []) => {
      const V = ring.map(q => new THREE.Vector2(...q)), H = holes.map(l => l.map(q => new THREE.Vector2(...q))), all = [...V, ...H.flat()], k = on(mat), kc = tint(mat, c);
      for (const f of THREE.ShapeUtils.triangulateShape(V, H)) { const q = f.map(i => P(all[i].x, all[i].y, h)); if ((q[1][0]-q[0][0])*(q[2][2]-q[0][2]) - (q[1][2]-q[0][2])*(q[2][0]-q[0][0]) > 0) q.reverse(); k.tri(q, kc); }
    };
    // A row of faces between two outlines with the same number of points.
    const band = (A, B, shut) => { for (let i = 0; i < A.length - (shut ? 0 : 1); i++) { const j = (i + 1) % A.length; b.quad(A[i], A[j], B[j], B[i], colour); } };
    // A beam from a to b, w wide and h high, standing on its narrow side.
    const beam = (k, a, e, w, h, c) => {
      const d = [e[0]-a[0], e[1]-a[1], e[2]-a[2]], L = Math.hypot(...d); if (L < .01) return;
      let s = [-d[2], 0, d[0]], l = Math.hypot(s[0], s[2]); if (l < .001) { s = [1, 0, 0]; l = 1; } s = s.map(q => q / l);
      const n = [d[1]*s[2]-d[2]*s[1], d[2]*s[0]-d[0]*s[2], d[0]*s[1]-d[1]*s[0]].map(q => q / L), C = (o, i, j) => o.map((q, r) => q + s[r]*i*w/2 + n[r]*j*h/2), R = [[-1,-1],[1,-1],[1,1],[-1,1]];
      for (let i = 0; i < 4; i++) { const f = R[i], q = R[(i+1)%4]; k.quad(C(a,...f), C(e,...f), C(e,...q), C(a,...q), c); }
      k.quad(...R.map(q => C(a,...q)), c); k.quad(...R.map(q => C(e,...q)), c);
    };
    if (p.k === 'prism' || p.k === 'box') {
      let ring = p.p;
      if (p.k === 'box') { const a = (p.turn ?? 0) * RAD, c = Math.cos(a), s = Math.sin(a), [w, d] = p.size; ring = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i, j]) => [p.at[0] + i*w/2*c + j*d/2*s, p.at[1] - i*w/2*s + j*d/2*c]); }
      const c = ring.reduce((a, q) => [a[0]+q[0]/ring.length, a[1]+q[1]/ring.length], [0, 0]), k = p.taper ?? 1, high = ring.map(q => [c[0]+(q[0]-c[0])*k, c[1]+(q[1]-c[1])*k]);
      if (p.open) { band(ring.map(q => P(...q, p.y0)), high.map(q => P(...q, p.y1)), false); continue; }
      band(ring.map(q => P(...q, p.y0)), high.map(q => P(...q, p.y1)), true);
      for (const h of p.holes ?? []) band(h.map(q => P(...q, p.y0)), h.map(q => P(...q, p.y1)), true);
      if (p.top !== false) lid(high, p.y1, p.top_m ?? m, p.top ?? p.c, p.holes);
      if (p.y0 > 1) lid(ring, p.y0, m, p.under ?? p.c, p.holes);
    } else if (p.k === 'gable' || p.k === 'hip') {
      // Four corners in order; the ridge runs along the longer side unless "across".
      let q = p.p; const len = (i, j) => Math.hypot(q[i][0]-q[j][0], q[i][1]-q[j][1]); if (len(0, 1) < len(1, 2) !== !!p.across) q = [q[1], q[2], q[3], q[0]];
      const o = p.over ?? .3, C = q.reduce((a, e) => [a[0]+e[0]/4, a[1]+e[1]/4], [0, 0]), far = q.map(e => { const d = [e[0]-C[0], e[1]-C[1]], L = Math.hypot(...d); return [e[0]+d[0]/L*o*1.4, e[1]+d[1]/L*o*1.4]; }), M = (i, j) => [(far[i][0]+far[j][0])/2, (far[i][1]+far[j][1])/2];
      let r0 = M(3, 0), r1 = M(1, 2); if (p.k === 'hip') { const L = Math.hypot(r1[0]-r0[0], r1[1]-r0[1]), k = Math.min(.5, len(1, 2) / 2 / L) * (p.steep ?? 1); [r0, r1] = [[r0[0]+(r1[0]-r0[0])*k, r0[1]+(r1[1]-r0[1])*k], [r1[0]-(r1[0]-r0[0])*k, r1[1]-(r1[1]-r0[1])*k]]; }
      const E = far.map(e => P(...e, p.y0)), a = P(...r0, p.y1), e = P(...r1, p.y1), w = p.wall_m ?? 'render', wc = tint(w, p.wall);
      b.quad(E[0], E[1], e, a, colour); b.quad(E[2], E[3], a, e, colour);
      if (p.k === 'hip') for (const [q, n, t] of [[E[3], E[0], a], [E[1], E[2], e]]) { const L = Math.hypot(n[0]-q[0], n[2]-q[2]); b.tri([q, n, t], colour, [[0, 0], [L, 0], [L/2, Math.hypot(t[0]-(q[0]+n[0])/2, t[1]-q[1], t[2]-(q[2]+n[2])/2)]]); }
      else for (const [i, j] of [[3, 0], [1, 2]]) on(w).tri([P(...q[i], p.y0), P(...q[j], p.y0), P((q[i][0]+q[j][0])/2, (q[i][1]+q[j][1])/2, p.y1 - .1)], wc);
    } else if (p.k === 'cyl') {
      const n = Math.max(6, Math.min(64, near ? p.n ?? 24 : 12)), A = round(n, p.from ?? 0, p.to ?? 360), r1 = p.r1 ?? p.r, whole = (p.to ?? 360) - (p.from ?? 0) >= 360, R = (r, h) => A.map(q => P(p.at[0]+Math.sin(q)*r, p.at[1]+Math.cos(q)*r, h));
      const low = R(p.r, p.y0), top = R(r1, p.y1); band(low, top, false);
      if (p.top !== false && r1 > .02) { const k = on(p.top_m ?? m), kc = tint(p.top_m ?? m, p.top ?? p.c), c = P(...p.at, p.y1); for (let i = 0; i < n; i++) k.tri([c, top[i+1], top[i]], kc); }
      if (p.y0 > 1) { const k = on(m), c = P(...p.at, p.y0); for (let i = 0; i < n; i++) k.tri([c, low[i], low[i+1]], tint(m, p.under ?? p.c)); }
      if (!whole && p.close) band([P(...p.at, p.y0), low[0]], [P(...p.at, p.y1), top[0]], false);
    } else if (p.k === 'dome') {
      // Half an egg on y0, h high. "cut" leaves out its lowest share (0 to 1): a flat cap.
      const n = near ? Math.min(48, p.n ?? 28) : 12, rows = near ? 10 : 5, A = round(n, p.from ?? 0, p.to ?? 360), f0 = Math.asin(Math.min(.95, p.cut ?? 0)), s0 = Math.sin(f0), c0 = Math.cos(f0);
      const row = k => { const f = f0 + (Math.PI/2 - f0) * k / rows, r = Math.cos(f) / c0, h = (Math.sin(f) - s0) / (1 - s0); return A.map(q => P(p.at[0]+Math.sin(q)*p.r*r, p.at[1]+Math.cos(q)*(p.rv ?? p.r)*r, p.y0 + p.h*h)); };
      const k = on('~' + m); let last = row(0);
      for (let i = 1; i <= rows; i++) { const next = row(i); for (let j = 0; j < n; j++) if (i < rows) k.quad(last[j], last[j+1], next[j+1], next[j], colour); else k.tri([last[j], last[j+1], next[0]], colour); last = next; }
    } else if (p.k === 'loft') {
      // A skin over rows of points [u, v, y]; every row has the same number.
      const rows = p.rows.map(r => r.map(q => P(...q))); for (let i = 1; i < rows.length; i++) band(rows[i-1], rows[i], !!p.shut);
      if (p.back) { const d = p.back, inner = p.rows.map(r => r.map(q => P(q[0], q[1], q[2] - d))); for (let i = 1; i < inner.length; i++) band(inner[i-1], inner[i], !!p.shut); band(rows[0], inner[0], !!p.shut); band(rows.at(-1), inner.at(-1), !!p.shut); }
    } else if (p.k === 'bar') {
      const pts = p.pts.map(q => P(...q)); for (let i = 1; i < pts.length; i++) if (p.r) { const n = near ? p.r > .3 ? 24 : 8 : p.r > 1 ? 12 : 4; b.tube(pts[i-1], pts[i], p.r, p.r1 ?? p.r, n, colour); if (p.r > .1) { b.tube(pts[i-1], pts[i-1].map((v, k) => v + (pts[i][k]-v)*.001), 0, p.r, n, colour); b.tube(pts[i].map((v, k) => v - (v-pts[i-1][k])*.001), pts[i], p.r1 ?? p.r, 0, n, colour); } } else beam(b, pts[i-1], pts[i], p.w ?? .3, p.h ?? p.w ?? .3, colour);
    } else if (p.k === 'truss') {
      // Crane arms and lattice masts: four chords with crossed bars.
      const [a, e] = p.pts.map(q => P(...q)), w = p.w ?? 1.2, d = [e[0]-a[0], e[1]-a[1], e[2]-a[2]], L = Math.hypot(...d), r = p.r ?? .09;
      let s = Math.hypot(d[0], d[2]) < .01 ? [1, 0, 0] : [-d[2], 0, d[0]]; const l = Math.hypot(...s); s = s.map(q => q / l); const n = [d[1]*s[2]-d[2]*s[1], d[2]*s[0]-d[0]*s[2], d[0]*s[1]-d[1]*s[0]].map(q => q / L);
      const N = Math.max(1, Math.round(L / w / (near ? 1 : 2.5))), C = (k, i, j) => a.map((q, z) => q + d[z]*k/N + s[z]*i*w/2 + n[z]*j*w/2), R = [[-1,-1],[1,-1],[1,1],[-1,1]];
      for (const q of R) beam(b, C(0,...q), C(N,...q), r*2, r*2, colour);
      for (let k = 0; k < N; k++) for (let i = 0; i < 4; i++) { const f = R[i], q = R[(i+1)%4]; beam(b, C(k,...(k&1 ? f : q)), C(k+1,...(k&1 ? q : f)), r*1.3, r*1.3, colour); if (near) beam(b, C(k,...f), C(k,...q), r*1.3, r*1.3, colour); }
    } else if (p.k === 'grid') {
      // Rows and columns of windows on the wall from a to b.
      const [a, e] = [p.a, p.b], L = Math.hypot(e[0]-a[0], e[1]-a[1]), d = [(e[0]-a[0])/L, (e[1]-a[1])/L]; let o = [d[1], -d[0]];
      if ((o[0]*((a[0]+e[0])/2-mid[0]) + o[1]*((a[1]+e[1])/2-mid[1]) < 0) !== !!p.flip) o = [-o[0], -o[1]];
      const cols = p.cols, rows = p.rows ?? 1, cw = L / cols, rh = (p.y1 - p.y0) / rows, w = Math.min(p.w ?? cw*.55, cw), h = Math.min(p.h ?? rh*.6, rh), sill = p.sill ?? (rh - h) / 2;
      const Q = (s, n, h) => P(a[0]+d[0]*s+o[0]*n, a[1]+d[1]*s+o[1]*n, h), f = p.fw ?? .1, fc = tint('plain', p.frame ?? '#e9e7e0'), wall = p.m && p.m !== 'closed' ? m : null;
      const slab = (k, s0, s1, n0, n1, h0, h1, c) => { const A = [Q(s0,n0,h0), Q(s1,n0,h0), Q(s1,n1,h0), Q(s0,n1,h0)], B = [Q(s0,n0,h1), Q(s1,n0,h1), Q(s1,n1,h1), Q(s0,n1,h1)]; for (let i = 0; i < 4; i++) k.quad(A[i], A[(i+1)%4], B[(i+1)%4], B[i], c); k.quad(...B, c); k.quad(...A, c); };
      const seed = Math.round(P(...a, 0)[0]*7 + P(...a, 0)[2]*13);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (p.skip?.some(q => (q[0] === c || q[0] === '*') && (q[1] === r || q[1] === '*'))) continue;
        const s = (c + .5) * cw, s0 = s - w/2, s1 = s + w/2, y0 = p.y0 + r*rh + sill, y1 = y0 + h, lit = hash(seed + c, Math.round(p.y0*3) + r) < (p.lit ?? .3), k = on(p.m === 'closed' ? 'plain' : lit ? 'lit' : 'glass'), gc = tint('plain', p.glass ?? '#3d4a52'), top = p.arch ? y1 - w/2 : y1;
        k.quad(Q(s0,.05,y0), Q(s1,.05,y0), Q(s1,.05,top), Q(s0,.05,top), gc);
        if (p.arch) { const S = round(near ? 8 : 4, -90, 90).map(q => Q(s + Math.sin(q)*w/2, .05, top + Math.cos(q)*w/2)), M = Q(s, .05, top); for (let i = 1; i < S.length; i++) k.tri([M, S[i-1], S[i]], gc); }
        if (p.balcony && !(p.balcony.every > 1 && c % p.balcony.every)) { const q = p.balcony, D = q.d ?? 1.2, W = Math.min(q.w ?? cw, cw)/2, F = p.y0 + r*rh, bc = tint('render', q.c ?? '#d8d5cc'), rc = tint(q.rail === 'solid' ? 'render' : 'plain', q.rail_c ?? q.c ?? '#a9adad'), H = q.h ?? 1; slab(on('render'), s-W, s+W, 0, D, F-.16, F, bc);
          if (q.rail === 'solid') { slab(on('render'), s-W, s+W, D-.1, D, F, F+H, rc); if (near) for (const e of [-1, 1]) slab(on('render'), s+e*W-(e > 0 ? .1 : 0), s+e*W+(e > 0 ? 0 : .1), 0, D-.1, F, F+H, rc); }
          else if (q.rail === 'glass') on('pane').quad(Q(s-W,D-.03,F), Q(s+W,D-.03,F), Q(s+W,D-.03,F+H), Q(s-W,D-.03,F+H), tint('plain', q.rail_c ?? '#8fa5ab'));
          else if (near) { slab(on('plain'), s-W, s+W, D-.05, D, F+H-.05, F+H, rc); on('bars').quad(Q(s-W,D-.03,F), Q(s+W,D-.03,F), Q(s+W,D-.03,F+H), Q(s-W,D-.03,F+H), rc, 0, W*2/.12, 0, 1); } }
        if (!near) continue;
        if (f > 0) { const z = on('plain'); slab(z, s0-f, s0, 0, .1, y0, top, fc); slab(z, s1, s1+f, 0, .1, y0, top, fc); slab(z, s0-f, s1+f, 0, p.ledge ?? .14, y0-f, y0, fc);
          if (!p.arch) slab(z, s0-f, s1+f, 0, .1, y1, y1+f, fc); else { const S = round(8, -90, 90), R = q => [Q(s+Math.sin(q)*w/2, .1, top+Math.cos(q)*w/2), Q(s+Math.sin(q)*(w/2+f), .1, top+Math.cos(q)*(w/2+f))]; for (let i = 1; i < S.length; i++) { const [q, n] = R(S[i-1]), [v, j] = R(S[i]); z.quad(q, v, j, n, fc); } } }
        for (let i = 1; i < (p.panes ?? 1); i++) slab(on('plain'), s0+w*i/p.panes-.03, s0+w*i/p.panes+.03, .05, .085, y0, top, fc);
        for (let i = 1; i < (p.bars ?? 1); i++) slab(on('plain'), s0, s1, .05, .085, y0+(top-y0)*i/p.bars-.03, y0+(top-y0)*i/p.bars+.03, fc);
        if (p.hood) slab(on(wall ?? 'render'), s0-f*2, s1+f*2, 0, .25, y1+f, y1+f+.14, tint(wall ?? 'render', p.hood === true ? p.frame : p.hood));
        if (p.shutters) for (const e of [-1, 1]) slab(on('plain'), s+e*(w*.75+f)-w*.24, s+e*(w*.75+f)+w*.24, 0, .06, y0, y1, tint('plain', p.shutters));
        if (++spent % 40 === 0) yield;
      }
    } else if (p.k === 'strip') {
      // A ledge, cornice, plinth, column line or fin along a wall.
      const [a, e] = [p.a, p.b], L = Math.hypot(e[0]-a[0], e[1]-a[1]), d = [(e[0]-a[0])/L, (e[1]-a[1])/L]; let o = [d[1], -d[0]];
      if ((o[0]*((a[0]+e[0])/2-mid[0]) + o[1]*((a[1]+e[1])/2-mid[1]) < 0) !== !!p.flip) o = [-o[0], -o[1]];
      const n = p.n ?? 1, w = p.n ? p.w ?? .4 : L, D = p.d ?? .3, sink = p.n ? 0 : .02;
      for (let i = 0; i < n; i++) { const s = p.n ? (p.ends && n > 1 ? w/2 + (L-w)*i/(n-1) : L*(i+.5)/n) : L/2, C = [[-w/2,-sink],[w/2,-sink],[w/2,D],[-w/2,D]].map(([q, z]) => [a[0]+d[0]*(s+q)+o[0]*z, a[1]+d[1]*(s+q)+o[1]*z]); band(C.map(q => P(...q, p.y0)), C.map(q => P(...q, p.y1)), true); lid(C, p.y1, m, p.c); if (p.y0 > .5) lid(C, p.y0, m, p.c); }
    }
    if (++spent % 25 === 0) yield;
  }
}
/** Walls the car cannot pass: every solid that begins near the ground. */
export function* walls(t) {
  for (const e of pieces(t)) {
    const { p, up } = e; if (p.pass || (p.y0 ?? 0) + up > 1.6 || (p.y1 ?? (p.y0 ?? 0) + (p.h ?? 0)) + up < .35) continue;
    const ring = outline(e); if (ring) yield { ring, y0: (p.y0 ?? 0) + up, y1: (p.y1 ?? p.y0 + p.h) + up, open: !!p.open };
  }
}
