// Numeric self-test. Run with only=props:  node tools/shot.mjs - "only=props" "return (await import('/src/world/props/check.js')).check(uj.ctx)"
export function check(ctx) {
  const g = ctx.ground, m = ctx.mods.props, all = new Set(), out = { colliders: 0, circles: 0, onRoad: [], edgeOnRoad: 0, onDeck: 0, segOnRoad: 0, inWater: 0, height: {}, nan: 0, signals: {} };
  for (const l of ctx.colliders.grid.values()) for (const o of l) if (!m.placer.foreign.has(o)) all.add(o); // only what this module added
  for (const o of all) {
    out.colliders++; if (o.t === 1) { out.circles++; if (g.surfaceAt(o.x, o.z) === 'road') out.onRoad.push([o.kind, Math.round(o.x), Math.round(o.z)]); if (g.isWater(o.x, o.z) && g.surfaceAt(o.x, o.z) === null) out.inWater++; for (let k = 0; k < 8; k++) if (g.surfaceAt(o.x + Math.cos(k * 0.785) * o.r, o.z + Math.sin(k * 0.785) * o.r) === 'road') { out.edgeOnRoad++; break; } if (g.sample(o.x, o.z, 1e9).deck) out.onDeck++; }
    else for (let t = 0; t <= 1; t += 0.1) if (g.surfaceAt(o.ax + (o.bx - o.ax) * t, o.az + (o.bz - o.az) * t) === 'road') { out.segOnRoad++; break; }
  }
  // instance origin against the ground: positive = floating, negative = buried
  const skip = /boat|signFace|plate$|signalHead|container|wagon/; for (const p of [...m.pools, ...Object.values(m.flora.pools)]) { if (!p.n || skip.test(p.name)) continue; let lo = 9, hi = -9; for (let i = 0; i < p.n; i++) { const o = i * 16, d = p.mats[o + 13] - m.placer.y(p.mats[o + 12], p.mats[o + 14]); if (d !== d) out.nan++; lo = Math.min(lo, d); hi = Math.max(hi, d); } if (lo < -0.35 || hi > 0.1) out.height[p.name] = [+lo.toFixed(2), +hi.toFixed(2)]; }
  // light sequence: every signal must run red -> redyellow -> green -> yellow -> red, and crossing directions never both go
  const T = ctx.state.time, S = m.signals, seq = S.map(() => []), bad = { order: 0, conflict: 0 }, next = { red: 'redyellow', redyellow: 'green', green: 'yellow', yellow: 'red' };
  const pairs = []; S.forEach((a, i) => S.forEach((b, j) => { if (j > i && Math.hypot(a.x - b.x, a.z - b.z) < 32 && Math.abs(a.y - b.y) < 5 && Math.abs(a.stopDir.x * b.stopDir.x + a.stopDir.z * b.stopDir.z) < 0.25) pairs.push([i, j]); }));
  for (let t = 0; t < 120; t += 0.5) { ctx.state.time = T + t; const s = S.map(q => q.state()); s.forEach((v, i) => { const q = seq[i]; if (q.at(-1) !== v) { if (q.length && next[q.at(-1)] !== v) bad.order++; q.push(v); } }); for (const [i, j] of pairs) if (s[i] !== 'red' && s[j] !== 'red') bad.conflict++; }
  ctx.state.time = T; out.signals = { n: S.length, stuck: seq.filter(q => q.length < 4).length, ...bad, crossingPairs: pairs.length }; out.onRoadCount = out.onRoad.length; out.onRoad = out.onRoad.slice(0, 12); return out;
}

/** Every collider this module added against every road of the map (all layers, tunnels, passages): own geometry test, independent of the placement code. */
export function roads(ctx, pad = 0.6) {
  const E = ctx.city.edges, G = new Map(), C = 16, key = (i, j) => i * 65536 + j, own = new Set(), P = ctx.mods.props.placer; for (const l of ctx.colliders.grid.values()) for (const o of l) if (!P.foreign?.has(o)) own.add(o);
  E.forEach((e, id) => { const R = e.w / 2 + 3; for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], b = e.pts[k]; for (let i = Math.floor((Math.min(a[0], b[0]) - R) / C); i <= Math.floor((Math.max(a[0], b[0]) + R) / C); i++) for (let j = Math.floor((Math.min(a[2], b[2]) - R) / C); j <= Math.floor((Math.max(a[2], b[2]) + R) / C); j++) { const c = key(i, j); if (!G.has(c)) G.set(c, []); G.get(c).push([a, b, e.w / 2, id]); } } });
  const test = (x, z, y0, y1, r) => { let m = 9; let who = -1; for (const [a, b, h, id] of G.get(key(Math.floor(x / C), Math.floor(z / C))) ?? []) { const dx = b[0] - a[0], dz = b[2] - a[2], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1e-9))), y = a[1] + (b[1] - a[1]) * t; if (y0 > y + 3 || y1 < y + 0.3) continue; const d = Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) - h - r; if (d < m) { m = d; who = id; } } return [m, who]; };
  const out = { colliders: own.size, withinPad: 0, inLane: 0, kinds: {}, sample: [] }; for (const o of own) {
    if (o.off) continue; const pts = o.t === 1 ? [[o.x, o.z]] : Array.from({ length: 1 + Math.ceil(Math.hypot(o.bx - o.ax, o.bz - o.az) / 0.5) }, (_, k, n = Math.ceil(Math.hypot(o.bx - o.ax, o.bz - o.az) / 0.5)) => [o.ax + (o.bx - o.ax) * k / n, o.az + (o.bz - o.az) * k / n]); let m = 9, w = -1, at = null; for (const [x, z] of pts) { const [d, i] = test(x, z, o.y0 + 1, o.y1, 0); if (d < m) { m = d; w = i; at = [x, z]; } }
    if (m >= pad - 1e-3) continue; out.withinPad++; const k = o.prop?.refs?.[0]?.[0]?.name ?? o.kind, q = out.kinds[k] ??= [0, 0]; q[0]++; if (m < (o.t === 1 ? o.r : 0)) { out.inLane++; q[1]++; if (out.sample.length < 14) out.sample.push([k, Math.round(at[0] * 10) / 10, Math.round(at[1] * 10) / 10, +m.toFixed(2), E[w].name || E[w].cls, E[w].layer]); }
  } return out;
}

/** Drive the main routes at constant speed, starting at every second of the cycle: share of time lost at red, lights stopped at. */
export function wave(ctx, speeds = [45, 47.5, 50]) {
  const W = [[[-1344, -472], [-431, -14], [-165, 128], [210, 330], [582, 437]], [[643, 201], [508, 21], [380, 65], [-114, 86], [-402, -61], [-1313, -455]]], S = ctx.mods.props.signals, T = ctx.state.time, out = [];
  W.forEach((w, n) => {
    const line = []; let D = 0; for (let k = 1; k < w.length; k++) for (const p of ctx.roads.route({ x: w[k - 1][0], z: w[k - 1][1] }, { x: w[k][0], z: w[k][1] })?.pts ?? []) { const l = line.at(-1); if (l) { const d = Math.hypot(p[0] - l[0], p[2] - l[1]); if (d < 0.05) continue; D += d; } line.push([p[0], p[2], D]); }
    const stops = []; for (const s of S) { let best = null; for (let k = 1; k < line.length; k++) { const A = line[k - 1], B = line[k], dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz) || 1e-6, t = Math.min(1, Math.max(0, ((s.x - A[0]) * dx + (s.z - A[1]) * dz) / L / L)); if ((dx * s.stopDir.x + dz * s.stopDir.z) / L > 0.7 && Math.hypot(s.x - A[0] - dx * t, s.z - A[1] - dz * t) < 5) { best = A[2] + L * t; break; } } if (best !== null) stops.push([best, s]); } stops.sort((a, b) => a[0] - b[0]);
    for (const v of speeds) { let wait = 0, halts = 0, N = 0, drive = D / (v / 3.6); for (let t0 = 0; t0 < 240; t0 += 2) { let t = t0, d = 0; N++; for (const [at, s] of stops) { t += (at - d) / (v / 3.6); d = at; ctx.state.time = t; if (!/^(green|yellow)$/.test(s.state())) { const u = t; while (s.state() !== 'green') { t += 0.5; ctx.state.time = t; } t += 2.5; wait += t - u; halts++; } } } out.push({ route: n ? 'Titov trg - Adamićeva - Krešimirova' : 'Krešimirova - Riva - Zajca', kmh: v, m: Math.round(D), lights: stops.length, halts: +(halts / N).toFixed(1), waitS: Math.round(wait / N), waitPct: Math.round(100 * wait / (wait + drive * N)) }); }
  }); ctx.state.time = T; return out;
}

/** Regulatory signs against the graph. */
export function signs(ctx) {
  const E = ctx.city.edges, S = ctx.mods.props.signs ?? [], touch = ctx.city.nodes.map(() => []), out = { signs: S.length, bad: [], count: {} }; E.forEach((e, i) => { touch[e.a].push(i); touch[e.b].push(i); });
  for (const [t, x, z, dx, dz, i, dir] of S) { if (!['deadend', 'noentry', 'oneway'].includes(t)) continue; out.count[t] = (out.count[t] ?? 0) + 1; const e = E[i], f = why => out.bad.push([t, Math.round(x), Math.round(z), e?.name ?? '', why]); if (!e) { f('no edge'); continue; } let b = 1e9, dot = 0; for (let k = 1; k < e.pts.length; k++) { const a = e.pts[k - 1], c = e.pts[k], X = c[0] - a[0], Z = c[2] - a[2], L = X * X + Z * Z || 1e-9, q = Math.min(1, Math.max(0, ((x - a[0]) * X + (z - a[2]) * Z) / L)), d = Math.hypot(x - a[0] - X * q, z - a[2] - Z * q); if (d < b) { b = d; dot = (X * dx + Z * dz) / Math.sqrt(L); } }
    if (Math.abs(dot) < 0.8) f('not along its street'); if (b - e.w / 2 > 4) f('too far from kerb');
    if (t === 'oneway' && (!e.one || dot < 0)) f('street is not one-way in this direction'); if (t === 'noentry' && (!e.one || dot > 0)) f('entry is allowed here');
    if (t === 'deadend') { const far = dir > 0 ? e.b : e.a; if (touch[far].length > 1) f('street continues'); if (/^(primary|secondary|tertiary|trunk)/.test(e.cls)) f('main road'); } }
  return out;
}
