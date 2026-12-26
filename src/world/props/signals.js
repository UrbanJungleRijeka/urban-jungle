// Traffic lights: grouped into junctions, two phases, Croatian sequence red -> red+yellow -> green -> yellow -> red.
import * as THREE from 'three';
import { Pool, along, yawTo, sliced } from './kit.js';
import * as M from './furniture.js';
const GREEN = [28, 14], SOLO = 37, CYCLE = 56, SPEED = 47.5 / 3.6, RY = 2, YEL = 3, ALLRED = 2, OFF = 0.045;
/** LED matrix behind a clear lens: separate bright dots near the camera, an even disc from afar */
function ledTex() { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#6a6a6a'; g.fillRect(0, 0, 128, 128); for (let r = 0; r < 7; r++) for (let k = 0, n = r ? r * 6 : 1; k < n; k++) { const a = k / n * 6.2832 + r * 0.2, x = 64 + Math.cos(a) * r * 8.6, y = 64 + Math.sin(a) * r * 8.6, l = g.createRadialGradient(x, y, 0, x, y, 5); l.addColorStop(0, '#fff'); l.addColorStop(0.45, '#fff'); l.addColorStop(1, 'rgba(110,110,110,0)'); g.fillStyle = l; g.fillRect(x - 5, y - 5, 10, 10); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
/** What runs while driving: the lamps' state, one mesh with all lenses, blinking amber. raw: the signals (phase, off, g0, cycle); heads: the signal that every head shows; lamps: a matrix per lens, three per head; pool: the heads' own pool, only needed by more().
 *  Phones call it with the finished numbers (ready.js) */
export function runSignals(ctx, raw, heads, lamps, pool = null) {
  const time = ctx.state; function stateOf(a) { let t = (time.time + a.off) % a.cycle; if (a.phase) { t -= RY + a.g0 + YEL + ALLRED; if (t < 0) return 'red'; } const g = a.phase ? GREEN[1] : a.g0; return t < RY ? 'redyellow' : t < RY + g ? 'green' : t < RY + g + YEL ? 'yellow' : 'red'; }
  // all lenses of the city: one draw call, colour per lens
  const lg = new THREE.CircleGeometry(0.112, 12); lg.rotateY(Math.PI); const lens = new THREE.InstancedMesh(lg, new THREE.MeshBasicMaterial({ toneMapped: true, map: ledTex() }), (lamps.length || 1) + 12); lens.name = 'props:lens'; lamps.forEach((m, i) => lens.setMatrixAt(i, m)); lens.count = lamps.length; lens.frustumCulled = false; lens.matrixAutoUpdate = false;
  const ON = [new THREE.Color(2.6, 0.03, 0.015), new THREE.Color(2.4, 0.8, 0.01), new THREE.Color(0.01, 1.7, 0.5)], DK = [new THREE.Color(OFF * 2, 0.008, 0.006), new THREE.Color(OFF * 1.8, OFF * 0.8, 0.006), new THREE.Color(0.006, OFF * 1.3, OFF * 0.6)]; lamps.forEach((_, i) => lens.setColorAt(i, DK[i % 3])); if (lens.instanceColor) lens.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const last = new Array(heads.length).fill('');
  let amber = false; // closed for a race: the lamps blink amber; state() keeps running its cycle for the rules
  function update() { let ch = false; lens.material.color.setScalar(Math.min(1.6, 1 / Math.max(0.3, ctx.renderer.toneMappingExposure || 1))); const bl = amber ? ((performance.now() / 500 | 0) % 2 ? 'blink' : 'dark') : null; for (let i = 0; i < heads.length; i++) { const s = bl ?? stateOf(heads[i]); if (s === last[i]) continue; last[i] = s; ch = true; lens.setColorAt(i * 3, s === 'red' || s === 'redyellow' ? ON[0] : DK[0]); lens.setColorAt(i * 3 + 1, s === 'yellow' || s === 'redyellow' || s === 'blink' ? ON[1] : DK[1]); lens.setColorAt(i * 3 + 2, s === 'green' ? ON[2] : DK[2]); } if (ch) lens.instanceColor.needsUpdate = true; }
  /** further heads that show what head i shows, at fixed places (round_n.js): one matrix per head, room for four */
  const more = (i, mats) => { const o = new THREE.Matrix4(); for (const m of mats) { if (lens.count + 3 > lens.instanceMatrix.count) return; pool?.addM(m); heads.push(heads[i]); last.push(''); for (let k = 0; k < 3; k++) { const j = lens.count++; lens.setMatrixAt(j, o.makeTranslation(0, 0.3 - 0.3 * k, -0.125).premultiply(m)); lens.setColorAt(j, DK[k]); } } };
  return { lens, stateOf, more, update, amber(on) { amber = on; } };
}
export const createSignals = (ctx, P, mat) => sliced(ctx, steps(ctx, P, mat));
function* steps(ctx, P, mat) {
  const { city, roads } = ctx, raw = [], OKS = ['sidewalk', 'pedestrian', 'paved', 'grass', 'wild', 'steps', 'parking'];
  yield 11; for (const p of city.points) { yield 0;
    if (p.type !== 'traffic_signals' || p.edge === undefined) continue; const e = city.edges[p.edge]; if (!e) continue; const a = along(e, p.s), way = p['traffic_signals:direction'] ?? (e.one ? 'forward' : 'forward;backward');
    // a signal exactly on the first point of an edge controls the traffic arriving there; that is still the edge direction
    for (const w of e.one ? ['forward'] : way.split(';')) { const f = w === 'backward' ? -1 : 1; raw.push({ x: a.x, y: a.y, z: a.z, edge: p.edge, s: p.s, stopDir: { x: a.dx * f, z: a.dz * f }, e, lanes: e.one ? e.lanes : Math.max(1, Math.round((f > 0 ? e.lanesF : e.lanesB) || e.lanes / 2)) }); }
  }
  // junction = signals linked by less than 32 m
  yield 17; const id = raw.map((_, i) => i), find = i => { while (id[i] !== i) i = id[i]; return i; }; raw.forEach((a, i) => raw.forEach((b, j) => { if (j > i && Math.hypot(a.x - b.x, a.z - b.z) < 32 && Math.abs(a.y - b.y) < 5) id[find(i)] = find(j); }));
  yield 18; const groups = new Map(); raw.forEach((a, i) => { const k = find(i); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); });
  // green wave: driving distance from the start of each main route decides when a junction turns green
  yield 20; const WAVE = [[[-1344, -472], [-431, -14], [-165, 128], [210, 330], [582, 437]], [[643, 201], [508, 21], [380, 65], [-114, 86], [-402, -61], [-1313, -455]]], mod = v => ((v % CYCLE) + CYCLE) % CYCLE, dist = (u, v) => { const d = mod(u - v); return Math.min(d, CYCLE - d); }, lists = [...groups.values()];
  yield 21; const waves = WAVE.map(w => { let D = 0; const hit = new Map(), line = []; for (let k = 1; k < w.length; k++) { const q = roads.route({ x: w[k - 1][0], z: w[k - 1][1] }, { x: w[k][0], z: w[k][1] }); for (const p of q?.pts ?? []) { const l = line.at(-1); if (l) { const d = Math.hypot(p[0] - l[0], p[2] - l[2]); if (d < 0.05) continue; D += d; } line.push([p[0], p[1], p[2], D]); } }
    lists.forEach((l, i) => { for (const s of l) for (let k = 1; k < line.length; k++) { const A = line[k - 1], B = line[k], dx = B[0] - A[0], dz = B[2] - A[2], L = Math.hypot(dx, dz) || 1e-6, t = Math.min(1, Math.max(0, ((s.x - A[0]) * dx + (s.z - A[2]) * dz) / (L * L))); if ((dx * s.stopDir.x + dz * s.stopDir.z) / L > 0.7 && Math.hypot(s.x - A[0] - dx * t, s.z - A[2] - dz * t) < 5 && !(hit.get(i)?.d <= A[3] + L * t)) hit.set(i, { d: A[3] + L * t, s }); } }); return { hit, len: D }; });
  yield 23; const T0 = (w, i) => { const h = waves[w].hit.get(i); return h ? mod(h.d / SPEED) : null; }; let shift = 0, bestS = 1e9; for (let q = 0; q < CYCLE; q++) { let e = 0; for (const i of waves[0].hit.keys()) if (waves[1].hit.has(i)) e += Math.max(0, dist(T0(0, i), T0(1, i) + q) - GREEN[0] * 0.75) ** 2; if (e < bestS) { bestS = e; shift = q; } } // both directions share the lights of Krešimirova
  yield 24; lists.forEach((l, i) => {
    const u = T0(0, i), v0 = T0(1, i), v = v0 === null ? null : mod(v0 + shift), on = waves[0].hit.get(i)?.s ?? waves[1].hit.get(i)?.s, base = on ?? l.reduce((m, a) => (a.e.w > m.e.w ? a : m), l[0]); let two = false;
    for (const a of l) { a.phase = Math.abs(a.stopDir.x * base.stopDir.x + a.stopDir.z * base.stopDir.z) > 0.7 ? 0 : 1; }   // same axis = same phase
    // skewed junctions: directions that really cross must never share a phase, whatever their angle to the main road
    for (let pass = 0; pass < 4; pass++) for (const a of l) for (const b of l) if (a.phase === b.phase && Math.hypot(a.x - b.x, a.z - b.z) < 33 && Math.abs(a.stopDir.x * b.stopDir.x + a.stopDir.z * b.stopDir.z) < 0.5) { const da = Math.abs(a.stopDir.x * base.stopDir.x + a.stopDir.z * base.stopDir.z), db = Math.abs(b.stopDir.x * base.stopDir.x + b.stopDir.z * base.stopDir.z); (da < db ? a : b).phase = 1; (da < db ? b : a).phase = 0; }
    two = l.some(a => a.phase);
    const g = two ? GREEN[0] : SOLO; let start; if (u !== null && v !== null) { const d = mod(v - u), lo = d <= CYCLE / 2 ? u : v, gapT = d <= CYCLE / 2 ? d : CYCLE - d; start = gapT < g - 4 ? lo - (g - gapT) / 2 : u - 4; } else if (u !== null || v !== null) start = (u ?? v) - 5; else start = i * 17.3;  // platoons arrive a few seconds after the change
    for (const a of l) { a.off = mod(RY - start); a.g0 = g; a.cycle = CYCLE; a.wave = on ? 1 : 0; }
  });
  yield 36; const pole = new Pool('signalPole', [{ geo: M.signalPole(), max: 230, cast: true }], mat), mast = new Pool('signalMast', [{ geo: M.signalMast(), max: 260, cast: true }], mat), arm = new Pool('signalArm', [{ geo: M.signalArm(), max: 260, cast: true }], mat), head = new Pool('signalHead', [{ geo: M.signalHead(), max: 22, cast: true }, { geo: M.signalHeadFar(), max: 240, cast: false }], mat);
  yield 37; const lamps = [], heads = [], lensM = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), stats = { signals: raw.length, junctions: groups.size, masts: 0, noPole: 0, left: 0 };
  yield 38; const lensRef = { name: 'lens', getM: (i, m) => (lens.getMatrixAt(i, m), m), setM: (i, m) => { lens.setMatrixAt(i, m); lens.instanceMatrix.needsUpdate = true; } }; // the lenses fall with their pole
  yield 39; const addHead = (sig, x, y, z, yaw) => { const refs = [[head, head.add(x, y, z, yaw)], ...[0, 1, 2].map(k => [lensRef, lamps.length + k])]; const c = Math.cos(yaw), s = Math.sin(yaw); for (let k = 0; k < 3; k++) { q.setFromAxisAngle(UP, yaw); lensM.compose(new THREE.Vector3(x - 0.125 * s, y + 0.3 - 0.3 * k, z - 0.125 * c), q, one); lamps.push(lensM.clone()); } heads.push(sig); return refs; };
  yield 40; for (const a of raw) { yield 0;
    const d = a.stopDir, rx = -d.z, rz = d.x, half = a.e.w / 2, yaw = yawTo(-d.x, -d.z); let spot = null;
    // right-hand kerb first (slightly before or after the stop line), then the left one for one-way streets
    for (const side of [1, -1]) { for (let o = half + 0.55; o < half + 6 && !spot; o += 0.4) for (const f of [0.6, -0.6, 1.8, -1.8, 3.2]) { const x = a.x + rx * o * side + d.x * f, z = a.z + rz * o * side + d.z * f; if (P.clear(x, z, 0.35, OKS) && !P.deck(x, z)) { spot = { x, z, o, side }; break; } } if (spot) break; }
    if (!spot) { stats.noPole++; continue; } if (spot.side < 0) stats.left++;
    const y = P.y(spot.x, spot.z); P.occupy(spot.x, spot.z, 0.5);
    if (a.lanes >= 2 && spot.o < half + 4) {
      const L = Math.min(9, spot.o - half + Math.min(a.e.one ? half * 1.15 : half * 0.55, 6.5)), s = spot.side, refs = [[mast, mast.add(spot.x, y, spot.z, yaw)], [arm, arm.add(spot.x, y, spot.z, s > 0 ? yaw : yaw + Math.PI, L, 1, 1)]]; stats.masts++;
      const hx = spot.x - rx * s * (L - 0.35), hz = spot.z - rz * s * (L - 0.35); refs.push(...addHead(a, hx - d.x * 0.24, y + 5.72, hz - d.z * 0.24, yaw), ...addHead(a, spot.x - d.x * 0.32, y + 2.75, spot.z - d.z * 0.32, yaw)); ctx.colliders.addCircle(spot.x, spot.z, 0.13, y - 1, y + 6, 'pole', { prop: { x: spot.x, y, z: spot.z, refs } });
    } else { const refs = [[pole, pole.add(spot.x, y, spot.z, yaw)], ...addHead(a, spot.x - d.x * 0.28, y + 3.0, spot.z - d.z * 0.28, yaw)]; ctx.colliders.addCircle(spot.x, spot.z, 0.08, y - 1, y + 3.6, 'pole', { prop: { x: spot.x, y, z: spot.z, refs } }); }
  }
  yield 52; const run = runSignals(ctx, raw, heads, lamps, head), lens = run.lens;
  yield 57; void roads; const signals = raw.map(a => ({ x: a.x, y: a.y, z: a.z, edge: a.edge, s: a.s, stopDir: a.stopDir, wave: a.wave, state: () => run.stateOf(a) }));
  return { signals, raw, heads, darkArm: () => M.signalArm('#2a2f32'), waves: WAVE, pools: [pole, mast, arm, head], lens, more: run.more, update: run.update, stats, amber: run.amber };
}
