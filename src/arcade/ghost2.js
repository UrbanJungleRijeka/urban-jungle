// Ghosts of the arcade modes, format 2 (docs/ARCADE.md 7): recorder, player and the two see-through cars.
// Recorder and Track are pure, so tools/arcade_bot.mjs writes and checks the same files. The clock includes penalties: a ghost that was put back stands still for its two seconds.
export const HZ = 10, JUMP = 9;                 // poses per second; metres between two poses that are a jump, not driving
const wrap = a => ((a + 540) % 360) - 180, key = id => `uj3.aghost.${id}`;
const SLOW = { start: 4.5, fall: 6 };            // a slower Nevia: seconds of real time after the start; m/s2 downwards that count as a jump
export const FLAG = { brake: 1, boost: 2, slide: 4 };

export class Recorder {
  constructor() { this.reset(); }
  reset() { this.p = []; this.k = 0; this.was = null; this.h = 0; this.q = [0, 0, 0, 0]; }
  /** t = run clock with penalties, x y z metres, h degrees, f flags. Samples lie at exact tenths, whatever the frame rate */
  add(t, x, y, z, h, f) {
    const w = this.was; this.h = w ? w.h + wrap(h - w.h) : h; const cut = !w || t - w.t > 0.4 || Math.hypot(x - w.x, z - w.z) > JUMP;
    while (this.k / HZ <= t + 1e-9) { const u = cut ? 1 : Math.min(1, Math.max(0, (this.k / HZ - w.t) / (t - w.t || 1))), L = (a, b) => a + (b - a) * u; this._put(w ? L(w.x, x) : x, w ? L(w.y, y) : y, w ? L(w.z, z) : z, w ? L(w.h, this.h) : this.h, f); this.k++; if (this.k > 9000) break; }
    this.was = { t, x, y, z, h: this.h, f }; if (w) { this.vx = cut ? 0 : (x - w.x) / (t - w.t || 1); this.vz = cut ? 0 : (z - w.z) / (t - w.t || 1); }
  }
  _put(x, y, z, h, f) { const v = [Math.round(x * 20), Math.round(y * 20), Math.round(z * 20), Math.round(h * 2)]; if (this.p.length) this.p.push(v[0] - this.q[0], v[1] - this.q[1], v[2] - this.q[2], v[3] - this.q[3], f); else this.p.push(...v, f); this.q = v; }
  /** two poses past the line, so that the ghost really crosses it */
  finish(run) { const w = this.was; if (w) for (let i = 1; i < 4; i++) this.add(w.t + i / HZ, w.x + (this.vx ?? 0) * i / HZ, w.y, w.z + (this.vz ?? 0) * i / HZ, w.h, w.f); return { v: 2, rev: REV, hz: HZ, ...run, p: this.p }; }
}

/** a decoded run. at(t) fills and returns `o` {x, y, z, h, f, pitch, done} */
export class Track {
  constructor(run, who) { this.run = run; this.who = who; this.hz = run.hz || HZ; const P = run.p, n = this.n = Math.floor(P.length / 5), a = this.a = new Float32Array(n * 4), f = this.f = new Uint8Array(n), q = [0, 0, 0, 0]; for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) { q[k] += P[i * 5 + k]; a[i * 4 + k] = q[k] / (k < 3 ? 20 : 2); } f[i] = P[i * 5 + 4]; } this.o = { x: 0, y: 0, z: 0, h: 0, f: 0, pitch: 0, done: false }; }
  get t() { return this.goal ?? this.run.t; } get s() { return this.sp ?? this.run.s ?? []; }
  /** the same run, arriving at `goal` seconds. Start and jumps keep their real time, or the car would look weak and light; the rest carries the difference. Shares the poses, the recorded run stays as it is */
  paced(goal) {
    const { a, n, hz } = this, end = Math.min(n - 1, this.run.t * hz), extra = goal - this.run.t; if (!(extra > 0.01)) return this; const w = new Float32Array(n), q = new Float32Array(n), m = new Float32Array(n);
    for (let i = 0; i < n; i++) w[i] = i < SLOW.start * hz ? 0 : 1; for (let i = 2; i < n - 2; i++) if (!this.far(i - 2, i) && !this.far(i, i + 2) && (a[(i + 2) * 4 + 1] - 2 * a[i * 4 + 1] + a[(i - 2) * 4 + 1]) * hz * hz / 4 < -SLOW.fall) for (let j = i - 2; j <= i + 2; j++) w[j] = 0;
    const near = (i, f) => { let e = f ? 0 : 1, k = 0; for (let j = Math.max(0, i - 5); j <= Math.min(n - 1, i + 5); j++) { if (f) e += m[j]; else e = Math.min(e, w[j]); k++; } return f ? e / k : e; }; for (let i = 0; i < n; i++) m[i] = near(i, false); for (let i = 0; i < n; i++) q[i] = near(i, true); m[0] = 0; /* the pace changes softly within a second, and real time is reached before a jump begins */
    let sum = 0; for (let i = 0; i < end; i++) sum += (q[i] + q[Math.min(n - 1, i + 1)]) / 2 * Math.min(1, end - i); if (!(sum > 0)) return this;
    for (let i = 1; i < n; i++) m[i] = m[i - 1] + 1 / hz + extra * (q[i - 1] + q[i]) / 2 / sum;
    const T = Object.create(Track.prototype); Object.assign(T, this, { map: m, mi: 0, goal, o: { ...this.o } }); T.sp = (this.run.s ?? []).map(t => { const u = Math.min(n - 1, t * hz), i = u | 0, j = Math.min(n - 1, i + 1); return +(m[i] + (m[j] - m[i]) * (u - i)).toFixed(2); }); return T;
  }
  /** the pose number (with fraction) at time t */
  pose(t) { const m = this.map; if (!m) return Math.max(0, t * this.hz); if (!(t > 0)) return 0; if (t >= m[this.n - 1]) return this.n - 1; let i = this.mi; if (m[i] > t) i = 0; while (m[i + 1] <= t) i++; this.mi = i; return i + (t - m[i]) / (m[i + 1] - m[i]); }
  far(i, j) { const a = this.a; return Math.hypot(a[i * 4] - a[j * 4], a[i * 4 + 2] - a[j * 4 + 2]) > JUMP; }
  at(t) {
    const { a, n, o } = this, u = this.pose(t), i = Math.min(n - 1, u | 0), j = Math.min(n - 1, i + 1), g = Math.min(1, u - i); o.done = u >= n - 1; o.f = this.f[i]; const cut = this.far(i, j);
    if (cut || i === j) { for (const [k, c] of [['x', 0], ['y', 1], ['z', 2], ['h', 3]]) o[k] = a[i * 4 + c]; o.pitch = 0; return o; }
    const h = i && !this.far(i - 1, i) ? i - 1 : i, k = j < n - 1 && !this.far(j, j + 1) ? j + 1 : j, g2 = g * g, g3 = g2 * g, C = c => { const p0 = a[h * 4 + c], p1 = a[i * 4 + c], p2 = a[j * 4 + c], p3 = a[k * 4 + c]; return 0.5 * (2 * p1 + (p2 - p0) * g + (2 * p0 - 5 * p1 + 4 * p2 - p3) * g2 + (3 * p1 - p0 - 3 * p2 + p3) * g3); };
    o.x = C(0); o.y = C(1); o.z = C(2); o.h = a[i * 4 + 3] + (a[j * 4 + 3] - a[i * 4 + 3]) * g; const dx = a[k * 4] - a[h * 4], dz = a[k * 4 + 2] - a[h * 4 + 2], ds = Math.hypot(dx, dz), r = o.h * Math.PI / 180; o.pitch = ds > 0.6 ? Math.atan2(a[k * 4 + 1] - a[h * 4 + 1], ds) * ((dx * Math.sin(r) - dz * Math.cos(r)) / ds) : 0; return o;
  }
  /** display only: a road raised or lowered by up to 0.6 m since the run carries the ghost along. The middle value over 1.1 s leaves jumps alone, and y + 0.9 picks the level it was driven on (bridges, underpasses) */
  settle(G) {
    const { a, n } = this, d = new Float32Array(n), m = new Float32Array(n), o = {}, W = 5; for (let i = 0; i < n; i++) { const q = G.sample(a[i * 4], a[i * 4 + 2], a[i * 4 + 1] + 0.9, o), e = q.y - a[i * 4 + 1]; d[i] = q.water || !(Math.abs(e) < 0.6) ? NaN : e; }
    for (let i = 0; i < n; i++) { const w = []; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) if (d[j] === d[j]) w.push(d[j]); w.sort((p, q) => p - q); m[i] = w.length > W ? w[w.length >> 1] : 0; }
    for (let i = 0; i < n; i++) { let e = 0, k = 0; for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { e += m[j]; k++; } a[i * 4 + 1] += e / k; } return this;
  }
  /** display only, for the player's own runs: where the road itself was moved by more than settle() carries (the height version), the run is put on the new road. The level comes from the circuit, not from the old height; the middle value over 1.1 s leaves jumps alone. null when a point has no road below it: then rather no ghost than a guessed one */
  level(G, B, locate) {
    const { a, n } = this, d = new Float32Array(n), m = new Float32Array(n), o = {}, W = 5, k = Math.floor((B.start?.s ?? 0) / B.step); let hint = B.loop ? ((k % B.n) + B.n) % B.n : Math.max(0, k), most = 0, lost = false;
    for (let i = 0; i < n; i++) { const x = a[i * 4], z = a[i * 4 + 2]; const l = locate(B, x, z, null, hint); hint = l.i; const road = B.c[hint * 3 + 1], q = G.sample(x, z, road + 1.5, o); if (q.water || !(Math.abs(q.y - road) < 4) || l.dist > 45) lost = true; d[i] = q.y - a[i * 4 + 1]; }
    for (let i = 0; i < n; i++) { const w = []; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) if (d[j] === d[j]) w.push(d[j]); w.sort((p, q) => p - q); m[i] = w.length > W ? w[w.length >> 1] : 0; most = Math.max(most, Math.abs(m[i])); }
    if (!(most > 0.6)) return this; if (lost) return null; for (let i = 0; i < n; i++) { let e = 0, c = 0; for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { e += m[j]; c++; } a[i * 4 + 1] += e / c; } return this;
  }
  /** progress of every pose along the whole run in metres, for the dots on the bar */
  measure(B, locate) { const { a, n } = this, g = this.along = new Float32Array(n); const s0 = B.start?.s ?? 0, k = Math.floor(s0 / B.step); let hint = B.loop ? ((k % B.n) + B.n) % B.n : Math.max(0, k), abs = s0, prev = null; /* begins at the start line: on r08 the finish lies right beside it */ for (let i = 0; i < n; i++) { const L = locate(B, a[i * 4], a[i * 4 + 2], a[i * 4 + 1], hint); hint = L.i; if (prev !== null) { let d = L.s - prev; if (B.loop) d = ((d % B.length) + B.length * 1.5) % B.length - B.length / 2; abs += d; } prev = L.s; g[i] = abs; } return this; }
  prog(t) { const g = this.along; if (!g) return 0; const u = Math.min(this.n - 1, this.pose(t)), i = u | 0, j = Math.min(this.n - 1, i + 1); return g[i] + (g[j] - g[i]) * (u - i); }
}
/** a stored ghost, or null when it is broken or was driven on another version of the circuit */
/** raise it when the racing lines or the handling change so much that old runs mean nothing */
export const REV = 5;
export function valid(run, B) { return !!run && run.v === 2 && run.rev === REV && Array.isArray(run.p) && run.p.length > 50 && run.t > 0 && Math.abs((run.len ?? 0) - B.length) <= B.length * 0.01; }
export function loadOwn(id, B) { try { const g = JSON.parse(localStorage.getItem(key(id))); return valid(g, B) ? g : null; } catch { return null; } }

/** stand-in for a missing Nevia file: the pace line of circuits.js driven at its own speeds, scaled to the target time */
export function paceRun(B, def, gates) {
  const R = new Recorder(), end = gates[gates.length - 1].abs, s = []; let d = B.start?.s ?? 0, t = 0, k = 0; const pts = [], laps = B.loop ? B.laps : 1; const V = q => { const u = B.loop ? ((q % B.length) + B.length) % B.length : Math.min(B.length - 0.01, Math.max(0, q)), i = Math.min(B.n - 1, Math.floor(u / B.step)); return Math.max(3, (q < B.length && B.v1 ? B.v1 : B.v)[i]); };
  while (d < end && pts.length < 40000) { pts.push([t, d]); const v = V(d), q = Math.min(d + 1, end); while (k < gates.length && gates[k].abs <= q) { s.push(t + (gates[k].abs - d) / v); k++; } t += (q - d) / v; d = q; } pts.push([t, d]); void laps;
  const want = def.medals?.best, goal = Array.isArray(want) ? want[1] : want, f = goal > 0 ? goal / t : 1; for (const [tt, dd] of pts) { const a = B.at(B.loop ? dd : Math.max(0, dd)); R.add(tt * f, a.x, a.y, a.z, a.heading, 0); }
  return R.finish({ id: B.id, len: Math.round(B.length), t: +(t * f).toFixed(2), score: Array.isArray(want) ? want[0] : 0, s: s.map(q => +(q * f).toFixed(2)), pace: true });
}

/** the player's body is drawn this much lower than its place on the road (cars, version 33), so the shells and their lamps are too. The mesh itself stays: Nevia's painted car hangs under it with its wheels on the road */
const DROP = 0.025;
const VERT = `attribute float aId; uniform float uPx; varying vec3 vN, vV; void main(){ vec4 p = modelViewMatrix * vec4( position.x, position.y - ${DROP.toFixed(4)}, position.z, 1. ); vec3 n = normal;
 if ( aId > .5 ) { float q = aId - 1.; vec2 e = vec2( mod( q, 1024. ), floor( q / 1024. ) ) / 1023. * 2. - 1.; vec3 m = vec3( e, 1. - abs( e.x ) - abs( e.y ) ); if ( m.z < 0. ) m.xy = ( 1. - abs( m.yx ) ) * vec2( m.x < 0. ? -1. : 1., m.y < 0. ? -1. : 1. ); n = normalize( mix( n, normalize( m ), smoothstep( .0018, .0050, length( p.xyz ) * uPx ) * .92 ) ); } // edges narrower than a pixel take the normal of their panel (car-paint in materials.js does the same): no dotted outline from far away
 vN = normalMatrix * n; vV = -p.xyz; gl_Position = projectionMatrix * p; }`;
const FRAG = `uniform vec3 c; uniform float a, b, s; varying vec3 vN, vV; void main(){ float d = length( vV ), f = pow( 1. - abs( dot( normalize( vN ), normalize( vV ) ) ), 1.6 ), k = a * smoothstep( 2., 6., d ) * ( 1. - s * smoothstep( 0., .6, a / max( b, 1e-4 ) ) ); gl_FragColor = vec4( c * ( .6 + .9 * f ), k * ( mix( .16, .34, smoothstep( 25., 90., d ) ) + .7 * f ) ); // from far away hardly any rim is left to see: the panels carry the ghost
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
/** where the rival stands on the grid of each course: metres to the right of the player's spot, metres back, metres of her way until she is on her own line (26 if not given). Measured by race against all solids and the barriers of the start, with 0.3 m of air, also for the slide onto her line. r05 has room only since dressing.js puts the fence of its start 0.13 m further out */
export const BESIDE = { r01: [-2.5, 0], r02: [2.5, 0], r03: [2.5, 0], r04: [-2.5, 0], r05: [-2.15, 0, 18], r06: [-2.5, 0], r07: [2.5, 0], r08: [2.5, 0], r09: [2.5, 0], r10: [-2.5, 0], d01: [-2.5, 0], d02: [-2.5, 0], d03: [2.5, 0], d04: [2.5, 0], d05: [-2.5, 0], d06: [-2.5, 0], d07: [2.5, 0], d08: [2.5, 0], d09: [-2.4, 0], d10: [2.5, 0] };
/** the visible car of one ghost: own body as a coloured shell, brake lights, boost flame. No shadow, no collider */
export class GhostCar {
  constructor(ctx, name, colour) {
    const { THREE } = ctx, src = ctx.mods.car?.group?.getObjectByName?.('lak'); this.ctx = ctx; this.track = null; if (!src?.geometry || !THREE) return;
    const m = new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Color(colour) }, a: { value: 0 }, b: { value: 1 }, s: { value: 0 }, uPx: ctx.mods.car.materials?.U?.uPx ?? { value: .0015 } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false }), g = this.mesh = new THREE.Mesh(src.geometry, m); g.name = `ghost ${name}`; g.renderOrder = 5; g.visible = false; g.castShadow = g.receiveShadow = false;
    const glow = (c, w, h, z, y, xs) => { const q = new THREE.PlaneGeometry(w, h), mm = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }), G = new THREE.Group(); for (const x of xs) { const s = new THREE.Mesh(q, mm); s.position.set(x, y - DROP, z); s.renderOrder = 6; G.add(s); } G.visible = false; g.add(G); return G; };
    this.stop = glow('#ff2a12', 0.3, 0.1, 2.05, 0.82, [-0.62, 0.62]); this.flame = glow(name === 'nevia' ? '#37c8c0' : '#ff9a2e', 0.2, 0.2, 2.12, 0.3, [-0.42, 0.42]); ctx.scene.add(g);
    const R = this.solid = name === 'nevia' ? ctx.mods.car.rival ?? null : null; if (R) { m.uniforms.a = R.uniforms.uA; m.uniforms.b = R.uniforms.uB; m.uniforms.s = R.uniforms.uS; g.add(R.group); } // Nevia is a painted car (vehicle/rival.js); the shell only where she would stand in the player's car or in the way of the lens
  }
  /** beside = [metres to the right, metres back, metres of her way until she is on her own line]: where she stands on the grid, because every run begins on the player's spot. Only the drawing moves */
  set(track, beside = null) {
    this.track = track; this.at = null; this.place = null; if (track && beside && this.solid) { const a = track.at(0), q = this.place = { x: a.x, z: a.z, side: beside[0], back: beside[1] || 0, way: Math.max(8, beside[2] || 26), end: 0, o: {} }; for (; q.end < 12; q.end += 0.1) { const o = track.at(q.end); if (o.done || Math.hypot(o.x - q.x, o.z - q.z) >= q.way) break; } } // a lap later she passes the line again: then it is over
    this.solid?.reset(); this.hide();
  }
  /** her pose as it is drawn: beside the grid at first, from 2 m of her way on she slides onto the line that she drove */
  _shown(o, t) {
    const q = this.place; if (!q || t >= q.end) return o; const L = q.way - 2, u = Math.min(1, Math.max(0, (Math.hypot(o.x - q.x, o.z - q.z) - 2) / L)), k = 1 - u * u * (3 - 2 * u), a = o.h * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), r = q.side * k, b = q.back * k, p = Object.assign(q.o, o);
    p.x += c * r - s * b; p.z += s * r + c * b; p.h += Math.atan(-6 * u * (1 - u) / L * q.side) * 180 / Math.PI; const g = this.ctx.ground?.sample?.(p.x, p.z, o.y + 0.35, q.hit ??= {}), f = this.ctx.ground?.sample?.(o.x, o.z, o.y + 0.35, q.hit2 ??= {}); if (g && f && !g.water && Math.abs(g.y - f.y) < 0.4) p.y += g.y - f.y; return p;
  }
  hide() { if (this.mesh) this.mesh.visible = false; }
  /** Replay and photo mode: nobody has to see through her, so she stays painted with her shadow, also near the lens. Not where the two cars stand in each other. While driving no free camera exists, and on the result sheet without the replay the run is over */
  _free(o, v) {
    const c = this.ctx; if (!this.solid || !(c.mods.cameras?.mode === 'orbit' || c.arcade?.phase === 'result')) return false;
    const h = o.h * Math.PI / 180, q = (v.heading - o.h) * Math.PI / 180, x = v.pos.x - o.x, z = v.pos.z - o.z, s = Math.abs(Math.sin(q)), k = Math.abs(Math.cos(q));
    return Math.abs(x * Math.cos(h) + z * Math.sin(h)) > 0.95 + 0.95 * k + 2.15 * s || Math.abs(x * Math.sin(h) - z * Math.cos(h)) > 2.15 + 2.15 * k + 0.95 * s || Math.abs(v.pos.y - o.y) > 1.6;
  }
  update(t, v) {
    const T = this.track, g = this.mesh; if (!T || !g) return; const o = this._shown(T.at(t), t); this.at = o; if (o.done) { g.visible = false; return; } const d = Math.hypot(o.x - v.pos.x, o.z - v.pos.z, (o.y - v.pos.y) * 2), free = this._free(o, v), R = this.solid; if (R) R.update(o, t, d, !!(o.f & FLAG.brake), !!(o.f & FLAG.boost), free); /* before the test below: she may be there although the cars stand side by side */ const a = free ? 1 : Math.max(R?.uniforms.uS.value ?? 0, Math.min(1, Math.max(0, (d - 2.5) / 3.5)) * (R?.shell ?? 1)); g.visible = a > 0.01; if (!g.visible) return;
    g.position.set(o.x, o.y, o.z); g.rotation.set(o.pitch, -o.h * Math.PI / 180, 0, 'YXZ'); g.material.uniforms.a.value = 0.75 * a; this.stop.visible = !!(o.f & FLAG.brake) && a > 0.5; if (this.stop.visible) { const z = Math.max(1, g.position.distanceTo(this.ctx.camera.position) * g.material.uniforms.uPx.value * 15); this.stop.children.forEach(q => { q.scale.setScalar(z); q.material.opacity = 0.8 / (z * z); }); } /* never thinner than a pixel and a half */ this.flame.visible = false; /* no flames on ghosts */
    const U = g.material.uniforms; if (R) { U.b.value = U.a.value; g.material.visible = U.s.value < 1; /* all solid: the shell need not be drawn */ if (U.s.value > 0.5) this.stop.visible = this.flame.visible = false; }
    if (this.flame.visible) { const s = 0.8 + 0.4 * Math.abs(Math.sin(t * 47)); this.flame.children.forEach(q => q.scale.setScalar(s)); }
  }
}
