// The show at the gates (docs/ARCADE.md, "Dressing rules"): white smoke (never coloured: the client found it awful), sparks, streamers and, in the dark, moving beams at the flag, graded by the result; small bursts for every beat
// of the count, for a stretch faster than the reference and for a clean drift zone. One draw call; everything flies by a formula in the vertex shader, so the processor only writes the
// births. Nothing is solid and nothing touches the clock of a run. It also says what the camera may do, for vehicle/cameras.js:
//   ctx.arcade.shot = { t, T, side } while the car is shown from the front after the flag, else null       ctx.arcade.push = -1..1, how far the camera leans in
//   ctx.state.slow = share of the normal speed after the flag, 1 = normal; used only if main.js has it
import * as THREE from 'three';

const N = { low: 330, medium: 720, high: 1000, ultra: 1250 }, MUCH = { low: 0.42, medium: 0.7, high: 1, ultra: 1.25 }, K = { smoke: 0, spark: 1, beam: 2, glow: 3, pool: 4, stream: 5 };
/** paper streamers in the two colours of a look, linear. Smoke is always WHITE, see jet() */
const COL = { town: [[0.95, 0.47, 0.03], [0.80, 0.06, 0.025]], port: [[0.04, 0.20, 0.85], [0.88, 0.86, 0.80]], hill: [[0.05, 0.48, 0.19], [0.88, 0.86, 0.80]] };
const WHITE = [0.85, 0.85, 0.85], LAMP = [0.86, 0.9, 0.96], GOLD = [1, 0.66, 0.20], GREEN = [0.25, 1, 0.45], RED = [1, 0.12, 0.05];
/** time after the flag, the same for every result: a third of a second at a quarter of the speed, then back to normal, and just before the result (at e.after, arcade.js) it dies away, so that the car, which still brakes, does not freeze with a jolt */
export const TIME = { slow: 0.25, hold: 0.33, ramp: 0.5, fade: 0.5, last: 0.1 };
/** strips of paper at the finish, brighter than paint: they have to stand out against the dark road, by day and in the light of the lamps */
const STRIP = [[1.7, 1.12, 0.10], [1.5, 1.48, 1.40], [0.08, 1.30, 1.24]];
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, R = Math.random, J = a => (R() - 0.5) * 2 * a;

const VERT = /* glsl */`
attribute vec4 a0, a1, a2, a3; uniform float uT; uniform vec2 uWind; varying vec2 vQ; varying vec4 vC; varying vec3 vI; varying vec3 vL; varying float vH; uniform vec3 uSunD;
vec3 at( float t ) { return a0.xyz + a1.xyz * ( 1.0 - exp( -1.1 * t ) ) / 1.1 - vec3( 0.0, 4.6 * t * t, 0.0 ); }
void main() {
  float t = uT - a0.w, life = a1.w, k = a2.z; if ( t < 0.0 || t > life ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
  vec2 q = position.xy; vQ = q; vC = a3; vI = vec3( t / life, k, a2.w ); vL = vec3( 0.0, 1.0, 0.0 ); vH = 0.0; vec4 mv; float near = 1.0, bias = 0.0;
  if ( k < 0.5 ) { float e = ( 1.0 - exp( -2.3 * t ) ) / 2.3, s = mix( a2.x, a2.y, 1.0 - exp( -2.4 * t ) ), r = a2.w * 6.28 + t * ( a2.w - 0.5 ) * 1.8, c = cos( r ), d = sin( r );
    vec3 p = a0.xyz + a1.xyz * e + vec3( uWind.x, 0.30, uWind.y ) * t * ( 0.3 + 0.12 * a1.y ) + vec3( sin( t * 2.6 + a2.w * 40.0 ), 0.0, cos( t * 2.1 + a2.w * 70.0 ) ) * 0.16 * t; vH = p.y - a0.y; mv = viewMatrix * vec4( p, 1.0 ); mv.xy += mat2( c, d, -d, c ) * q * s; vec3 l = mat3( viewMatrix ) * uSunD; vL = vec3( mat2( c, -d, d, c ) * l.xy, l.z ); near = smoothstep( 0.8, 3.2, -mv.z ); }
  else if ( k < 1.5 ) { vec4 b = viewMatrix * vec4( at( t ), 1.0 ), e = viewMatrix * vec4( at( t - 0.08 ), 1.0 ); vec2 d = normalize( b.xy - e.xy + vec2( 1e-4, 0.0 ) ); mv = mix( e, b, q.x * 0.5 + 0.5 ); mv.xy += vec2( -d.y, d.x ) * q.y * max( a2.x, -mv.z * 0.0014 ); }
  else if ( k < 2.5 ) { float w = a2.w * 6.28, a = 0.60 * sin( t * 2.3 + w ), c = cos( a ), s = sin( a ), u = q.x * 0.5 + 0.5; vec3 d = normalize( vec3( a1.x * c - a1.z * s, a1.y + 0.30 * sin( t * 1.8 + w * 1.7 ), a1.x * s + a1.z * c ) ), p = a0.xyz + d * a2.y * u; p += normalize( cross( d, p - cameraPosition ) ) * q.y * ( vH = mix( 0.12, a2.x, u ) ); mv = viewMatrix * vec4( p, 1.0 ); vQ = vec2( u, q.y * vH ); /* divided again per pixel: over a quad that opens like a fan q.y alone would bend along the diagonal */ }
  else if ( k < 3.5 ) { mv = viewMatrix * vec4( a0.xyz, 1.0 ); mv.xy += q * a2.x; }
  else if ( k < 4.5 ) { mv = viewMatrix * vec4( a0.xyz + vec3( q.x, 0.0, q.y ) * a2.x, 1.0 ); bias = 0.0009; }
  else { float e = ( 1.0 - exp( -1.5 * t ) ) / 1.5, r = a2.w * 6.28 + t * ( 2.0 + 5.0 * a2.w ), c = cos( r ), d = sin( r ); vec3 p = a0.xyz + a1.xyz * e - vec3( 0.0, 1.5 * t * t, 0.0 ); mv = viewMatrix * vec4( p, 1.0 ); mv.xy += mat2( c, d, -d, c ) * ( q * vec2( a2.y, a2.x ) ); near = smoothstep( 2.2, 4.5, -mv.z ); }
  vC.w *= near; gl_Position = projectionMatrix * mv; gl_Position.z -= bias * gl_Position.w;
}`;

/** lite: no chain of passes behind it (low): the colour goes to the screen as it is */
const FRAG = lite => /* glsl */`
varying vec2 vQ; varying vec4 vC; varying vec3 vI, vL; varying float vH; uniform float uEx, uDark; uniform vec3 uLit, uSunC, uAir;
float h( vec2 p ) { p = fract( p * vec2( 123.34, 345.45 ) ); p += dot( p, p + 34.345 ); return fract( p.x * p.y ); }
float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
float cloud( vec2 p, float s ) { return ${lite ? 'n( p * 2.1 + s * 37.0 ) * 0.55 + n( p * 5.6 + s * 91.0 ) * 0.45' : 'n( p * 2.1 + s * 37.0 ) * 0.48 + n( p * 5.2 + s * 91.0 ) * 0.32 + n( p * 12.0 + s * 53.0 ) * 0.20'}; }
vec4 light( vec3 c ) { return vec4( ${lite ? 'c * 0.30' : 'c * uEx'}, 0.0 ); }
vec4 thing( vec3 c, float a ) { ${lite ? 'c = pow( min( c, vec3( 1.0 ) ), vec3( 0.4545 ) );' : 'c *= uEx;'} return vec4( c * a, a ); }
void main() {
  float f = vI.x, k = vI.y, s = vI.z, r = length( vQ );
  if ( k < 0.5 ) { if ( r > 1.0 ) discard; vec2 q = vQ + vec2( 0.0, -0.7 * f ); float w = cloud( q, s ), tear = mix( 0.22, 0.74, f ), a = smoothstep( tear, tear + 0.42, w * 0.95 + 0.42 * ( 1.0 - r * r ) ) * smoothstep( 1.0, 0.45, r ) * smoothstep( 0.0, 0.04, f ) * pow( 1.0 - f, 1.35 ) * vC.w; if ( a < 0.004 ) discard;
    float z = sqrt( max( 1.0 - r * r, 0.0 ) ), l = 0.5 + 0.5 * ( dot( vQ, vL.xy ) + z * vL.z ), shade = clamp( 1.0 + ( w - cloud( q + 0.20 * normalize( vL.xy + 1e-4 ), s ) ) * 2.4, 0.45, 1.5 );
    vec3 c = mix( vC.rgb, vec3( dot( vC.rgb, vec3( 0.3, 0.55, 0.15 ) ) * 0.5 + 0.38 ), 0.12 + 0.38 * f ); // smoke is never coloured (the client's wish): it takes the brightness of sun, sky and lamps, not their colour, and nothing from the sparks. uAir = a trace of the cool evening air
    gl_FragColor = thing( c * uAir * dot( uLit * ( 0.75 + 0.5 * w ) + uSunC * ( 0.25 + 0.9 * l * l ) * shade + uDark * 0.10 * ( 0.6 + 0.8 * w ), vec3( 0.30, 0.59, 0.11 ) ), a ); }
  else if ( k < 1.5 ) { float a = ( 1.0 - vQ.y * vQ.y ) * smoothstep( -1.0, 0.9, vQ.x ) * ( 1.0 - f * f ) * ( 0.6 + 0.4 * sin( f * 60.0 + s * 40.0 ) ); gl_FragColor = light( mix( vC.rgb, vC.rgb * vec3( 1.0, 0.45, 0.25 ), f ) * a * vC.w ); }
  else if ( k < 2.5 ) { float y = vQ.y / vH, e = max( exp( -4.5 * y * y ) - 0.0111, 0.0 ), v = 1.0 - vQ.x, a = 0.5 * e * v * v / ( 0.35 + 3.0 * vQ.x ) * smoothstep( 0.0, 0.08, f ) * smoothstep( 1.0, 0.72, f ); gl_FragColor = light( vC.rgb * a * vC.w * uDark ); }
  else if ( k < 4.5 ) { if ( r > 1.0 ) discard; float e = 1.0 - r, a = ( k < 3.5 ? pow( e, 3.0 ) + 0.5 * pow( e, 9.0 ) : e * e ) * smoothstep( 0.0, 0.04, f ) * ( 1.0 - f ) * ( 0.8 + 0.2 * n( vec2( f * 26.0, s * 50.0 ) ) ); gl_FragColor = light( vC.rgb * a * vC.w * ( 0.25 + 0.75 * uDark ) ); }
  else { float x = vQ.x * 6.5 + s * 20.0 + f * 9.0, d = vQ.y - 0.62 * sin( x ), a = smoothstep( 0.32, 0.22, abs( d ) / ( 1.0 + 0.7 * abs( cos( x ) ) ) ) * smoothstep( 1.0, 0.9, abs( vQ.x ) ) * smoothstep( 1.0, 0.8, f ) * vC.w; if ( a < 0.02 ) discard; gl_FragColor = thing( vC.rgb * ( uLit + uSunC * 0.6 + uDark * 0.22 ) * ( 0.72 + 0.4 * cos( x ) ), a ); }
}`;

export class Party {
  constructor(ctx, quality) {
    this.ctx = ctx; this.max = N[quality] ?? N.high; this.much = MUCH[quality] ?? 1; this.lite = !ctx.quality.post; this.head = 0; this.end = -1; this.t = 0; this.shot = null; this.slowT = -1; this.lean = 0; this.leanTo = 0; this.back = 3; this.fresh = false; this.air = 0.15;
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = this.max;
    this.A = ['a0', 'a1', 'a2', 'a3'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); this.wipe();
    const U = this.U = { uT: { value: 0 }, uWind: { value: new THREE.Vector2() }, uEx: { value: 1 }, uDark: { value: 0 }, uAir: { value: new THREE.Vector3(1, 1, 1) }, uLit: { value: new THREE.Color(0.5, 0.5, 0.5) }, uSunC: { value: new THREE.Color(0, 0, 0) }, uSunD: { value: new THREE.Vector3(0, 1, 0) } };
    const m = new THREE.ShaderMaterial({ name: 'arcade-party', uniforms: U, vertexShader: VERT, fragmentShader: FRAG(this.lite), transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'arcade:party'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false;
    this.skip = () => { if (this.shot && !this.held && this.shot.t > 0.25) this.cut(); /* held: the result is on the screen, a click there must not change the picture under it */ };
    globalThis.addEventListener?.('keydown', e => { if (!e.repeat && /Enter|Escape/.test(e.code)) this.skip(); }) /* not every key: hands are still steering at the line */; globalThis.addEventListener?.('pointerdown', this.skip);
  }
  /** "reduce motion" or "reduce flashing": no camera, no slow time, no beams that move, no flicker of sparks; smoke and paper stay */
  /** speed of smoke, sparks and paper: never slower than this, or nothing would seem to move */
  get pace() { return Math.max(0.45, this.ctx.state.slow ?? 1); }
  get calm() { const S = this.ctx.settings; return S.reducedMotion === true || S.reduceFlashing === true; }
  wipe() { const a = this.A[0].array; for (let i = 3; i < a.length; i += 4) a[i] = -1e4; this.fresh = true; this.end = -1; }
  /** everything off, time and camera normal again */
  clear() { this.wipe(); this.cut(); this.lean = this.leanTo = 0; this.ctx.arcade.push = 0; this.mesh.visible = false; }
  cut() { this.held = false; this.shot = null; this.ctx.arcade.shot = null; this.slowT = -1; if (this.ctx.state.slow !== undefined) this.ctx.state.slow = 1; }

  /** the result is on the screen: time as before, the picture from the side stays */
  still() { this.held = true; this.slowT = -1; if (this.ctx.state.slow !== undefined) this.ctx.state.slow = 1; }

  born(k, x, y, z, vx, vy, vz, wait, life, s0, s1, c, w) { const i = this.head * 4, [A, B, C, D] = this.A; this.head = (this.head + 1) % this.max; const t = this.t + wait; A.array[i] = x; A.array[i + 1] = y; A.array[i + 2] = z; A.array[i + 3] = t; B.array[i] = vx; B.array[i + 1] = vy; B.array[i + 2] = vz; B.array[i + 3] = life; C.array[i] = s0; C.array[i + 1] = s1; C.array[i + 2] = k; C.array[i + 3] = R(); D.array[i] = c[0]; D.array[i + 1] = c[1]; D.array[i + 2] = c[2]; D.array[i + 3] = w; this.end = Math.max(this.end, t + life); this.fresh = true; }
  n(v) { return Math.max(1, Math.round(v * this.much)); }
  /** p = { x, y, z, ox, oz = away from the road }: a column of smoke that leans away from the road */
  jet(p, wait, dur, up, col, n, size = 1) { n = this.n(n); const big = size / Math.sqrt(Math.min(1, this.much + 0.25)); for (let i = 0; i < n; i++) { const h = (i * 0.618 + 0.13) % 1 /* how high this puff gets: the low ones stay small, so the column is narrow at its foot */, o = (0.25 + 1.5 * h) * (0.6 + 0.8 * R()), l = J(0.25 + 0.75 * h); this.born(K.smoke, p.x + J(0.05), p.y + 0.12, p.z + J(0.05), p.ox * o - p.oz * l, up * (0.05 + 1.05 * h), p.oz * o + p.ox * l, wait + dur * i / n, 1.0 + 0.9 * h + 0.4 * R(), 0.16, (0.40 + 1.45 * h) * (0.8 + 0.4 * R()) * big, WHITE, 0.62); } }
  sparks(p, wait, dur, up, col, n, wide = 1) { n = this.n(n); for (let i = 0; i < n; i++) this.born(K.spark, p.x, p.y + 0.35, p.z, p.ox * wide * (0.2 + 1.6 * R()) + J(1.1 * wide), up * (0.55 + 0.5 * R()), p.oz * wide * (0.2 + 1.6 * R()) + J(1.1 * wide), wait + dur * R(), 0.45 + 0.6 * R(), 0.019, 0, col, 6); }
  glow(p, wait, life, size, col, w = 1) { this.born(K.glow, p.x, p.y + 0.5, p.z, 0, 0, 0, wait, life, size, 0, col, 2.2 * w); if (this.much > 0.5) this.born(K.pool, p.x, p.y + 0.06, p.z, 0, 0, 0, wait, life, size * 2.2, 0, col, 0.55 * w); }
  stream(p, wait, vx, vy, vz, col) { this.born(K.stream, p.x, p.y, p.z, vx + J(2.2), vy * (0.7 + 0.6 * R()), vz + J(2.2), wait, 1.5 + 0.7 * R(), 0.16, 0.75 + 0.35 * R(), col, 1); }

  /** strips shot low across the road from a spot beside it, in the way of the car: ox, oz points away from the road, reach = metres they get along it, wide = width of the road there: the farthest come to its middle and a little over. They stay under eye height, where the picture is dark */
  strips(p, fx, fz, wait, dur, reach, n, high = 1, wide = 9) { n = this.n(n); const big = 1 / Math.sqrt(Math.min(1, this.much)); /* fewer of them on low: larger */ for (let i = 0; i < n; i++) { const a = wide * (0.2 + 0.75 * R()), f = reach * 1.5 * (0.25 + 0.85 * R()); this.born(K.stream, p.x - p.ox * 0.2, p.y + 0.4 + 1.1 * high * R(), p.z - p.oz * 0.2, fx * f - p.ox * a, (1.4 + 2.2 * R()) * high, fz * f - p.oz * a, wait + dur * R(), 1.5 + 0.7 * R(), (0.045 + 0.03 * R()) * big, (0.24 + 0.24 * R()) * big, STRIP[i % 3], 1); } }

  /** gate = { L, R = feet { x, y, z, ox, oz }, y = height of the beam, fx, fz = way of the road, low = under a roof }. places = spots behind the flag { d, ... }. e = result, v = m/s, look = name of the look. Returns the grade 0..3 */
  finish(gate, places, e, v, look) {
    const m = e.medal ?? 0, best = !!e.best && !e.first, g = Math.max(m >= 4 ? 3 : m === 3 ? 2 : m > 0 ? 1 : 0, best ? 2 : 0), calm = this.calm, [A, B] = COL[look] ?? COL.town, C = m >= 4 || best ? GOLD : B, legs = [gate.L, gate.R], lid = gate.low ? 0.45 : 1, on = calm ? 0 : -0.28; /* the picture is cut at the flag: with the new camera the jets are already up */ this.cut(); this.gate = gate; this.until = gate.free ?? 1e9; this.lean = this.leanTo = 0;
    // time and camera first: what flies later is set by where the car will be
    if (!calm) { this.ctx.arcade.shot = this.shot = { t: 0, T: this.end2 = e.after ?? 2.1, side: 0 }; if (this.ctx.state.slow !== undefined) { this.slowT = 0; this.ctx.state.slow = TIME.slow; } }
    if (g === 0) { for (const p of legs) this.jet(p, on, 0.25, 5.5 * lid, WHITE, 18, 0.8); return g; }
    legs.forEach((p, i) => { /* no light at the foot: it would colour the smoke */ this.jet(p, on, g > 1 ? 1.5 : 1.0, (g > 1 ? 15 : 11) * lid, i ? B : A, g > 1 ? 56 : 34, 1.15); if (g > 1) this.jet({ ...p, x: p.x + p.ox * 0.4, z: p.z + p.oz * 0.4 }, on * 0.5, 1.4, 8 * lid, C, 28, 1.1); });
    if (!calm) for (const p of legs) this.sparks(p, on, g > 1 ? 1.1 : 0.6, (g > 1 ? 13 : 9) * lid, GOLD, g > 1 ? 26 : 16);
    const wide = clamp(Math.hypot(gate.R.x - gate.L.x, gate.R.z - gate.L.z), 8, 24), few = wide < 14 ? 0.5 : 1 /* a narrow street: half the paper, or it covers car and road */; for (const p of legs) this.strips(p, gate.fx, gate.fz, on, g > 1 ? 1.1 : 0.7, Math.max(16, 0.9 * v) /* a fast car would leave them behind, and the picture goes with it */, (g > 1 ? 30 : 20) * few, lid, wide);
    if (!gate.low) { const { L, R: Q } = gate, n = this.n(g > 1 ? 60 : 24); // a curtain of sparks from the beam, streamers thrown after the car
      if (!calm) for (let i = 0; i < n; i++) { const u = 0.06 + 0.88 * R(); this.born(K.spark, L.x + (Q.x - L.x) * u, gate.y - 0.1, L.z + (Q.z - L.z) * u, gate.fx * 2 * R() + J(0.8), 1.5 * R(), gate.fz * 2 * R() + J(0.8), on + (g > 1 ? 1.2 : 0.7) * R(), 0.7 + 0.5 * R(), 0.020, 0, GOLD, 6); }
      if (g > 1) for (let i = 0, k = this.n(30 * few); i < k; i++) { const u = i / (k - 1), s = 9 + 12 * R(); this.stream({ x: L.x + (Q.x - L.x) * u, y: gate.y + 0.2, z: L.z + (Q.z - L.z) * u }, on + 0.4 * R(), gate.fx * s, 5, gate.fz * s, [A, B, C][i % 3]); }
      if (g > 0) for (const p of legs) for (let i = 0; i < (g > 1 && this.much > 0.5 ? 2 : 1); i++) this.born(K.beam, p.x, gate.y + 0.2, p.z, (calm ? 0 : p.ox * 0.25) - gate.fx * (i ? 0.5 : -0.6), 1, (calm ? 0 : p.oz * 0.25) - gate.fz * (i ? 0.5 : -0.6), 0, calm ? 1.6 : 2.4, 2.6, 24, LAMP, g > 1 ? 1.5 : 0.9); } // white light: the beams cross the smoke
    if (g > 1) { // beside the road, as the car goes by; without the camera from the front a little before that
      const at = this._pass(v, calm), by = new Map(); for (const p of places ?? []) { if (p.d < 9) continue; const k = Math.round(p.d / 6); if (!by.has(k)) by.set(k, []); by.get(k).push(p); } let q = 0; for (const [, l] of [...by].slice(0, this.much < 0.5 ? 4 : 9)) { q++; for (const p of l) { const w = Math.max(0, at(p.d) - (calm ? 0.55 : 0)); if (w > 1.7) continue; const up = p.roof ? 4 : 10; this.jet(p, w, 1.0, up, q & 1 ? A : q % 4 ? B : C, 18, 1); if (q < 5) this.strips(p, gate.fx, gate.fz, Math.max(0, w - 0.35), 0.5, Math.max(9, 0.6 * v), 18 * few, p.roof ? 0.6 : 1, wide); if (!calm) this.sparks(p, w, 0.3, up, GOLD, 7); } } }
    return g;
  }
  /** the medal lands on the screen: a second, smaller burst at the places nearest to the car */
  again(places, m, look) { const v = this.ctx.mods.vehicle?.state?.pos; if (!v || !places?.length) return; const [A, B] = COL[look] ?? COL.town, near = [...places].sort((a, b) => Math.hypot(a.x - v.x, a.z - v.z) - Math.hypot(b.x - v.x, b.z - v.z)).slice(0, m > 2 ? 4 : 2); near.forEach((p, i) => { this.jet(p, 0, 0.2, p.roof ? 3.5 : 7, i & 1 ? A : B, 14, 0.9); if (!this.calm) this.sparks(p, 0, 0.2, p.roof ? 3 : 8, GOLD, 10); }); }
  /** one beat of the count, n = beats left; the camera leans in a little further with each */
  beat(gate, n, of = 3) { const k = clamp((of - n + 1) / of); this.leanTo = this.calm ? 0 : k; if (!gate) return; for (const p of [gate.L, gate.R]) { this.glow(p, 0, 0.45, 1.2 + 0.8 * k, RED, 0.8 + 0.5 * k); if (!this.calm) this.sparks(p, 0, 0.10, 3 + 3.5 * k, GOLD, 5 + 6 * k, 0.6); } }
  go(gate, look) { this.leanTo = 0; this.back = 9; if (!gate) return; const lid = gate.low ? 0.45 : 1; [gate.L, gate.R].forEach(p => { /* no smoke at the start: it stood beside the car */ this.glow(p, 0, 0.8, 2.4, GREEN); if (!this.calm) this.sparks(p, 0, 0.25, 8 * lid, GOLD, 14, 0.7); }); }
  /** short, beside the road: a stretch faster than the reference (k = 0..1) or a clean zone */
  spurt(places, k, col = GREEN) { if (!this.calm && k > 0.3) this.lean = Math.min(this.lean, -0.45 * k); for (const p of places ?? []) { const up = p.roof ? 3 : 4 + 3 * k; this.glow(p, 0, 0.55, 1.4, col, 0.9); if (this.calm) continue; this.sparks(p, 0, 0.22, up, col, 8 + 10 * k, 0.45); } }

  /** when the car, which brakes evenly behind the flag (arcade.js _after), is d metres behind it, on the clock of smoke and sparks. Infinity = not before the result */
  _pass(v, calm) { const way = clamp(v * v / 16, 8, this.until - 0.5), X = [], T = []; let x = 0, t = 0; for (let real = 0; real < (this.end2 ?? 2.1); real += 1 / 60) { const k = calm ? 1 : this._rate(real); x += v * Math.sqrt(Math.max(0, 1 - x / way)) * k / 60; t += Math.max(0.45, k) / 60; X.push(x); T.push(t); } return d => { const i = X.findIndex(q => q >= d); return i < 0 ? Infinity : T[i]; }; }
  _rate(t) { const S = v => v * v * (3 - 2 * v); return Math.min(TIME.slow + (1 - TIME.slow) * S(clamp((t - TIME.hold) / TIME.ramp)), 1 - (1 - TIME.last) * S(clamp((t - this.end2 + TIME.fade) / TIME.fade))); }
  /** metres the car is behind the flag */
  gone() { const p = this.ctx.mods.vehicle.state.pos, g = this.gate; return (p.x - g.L.x) * g.fx + (p.z - g.L.z) * g.fz; }
  update(real) {
    const S = this.ctx.state, s = this.shot; if (S.paused) return;
    if (s) s.t += real; // the picture from the side stays under the result; a restart, a replay or the way out cuts it
    if (this.slowT >= 0) S.slow = this._rate(this.slowT += real);
    this.lean += (this.leanTo - this.lean) * (1 - Math.exp(-real * (this.leanTo > this.lean ? 7 : this.back))); if (!this.leanTo && Math.abs(this.lean) < 0.004) this.lean = 0; this.ctx.arcade.push = this.lean;
    this.t += real * this.pace; this.U.uT.value = this.t; this.mesh.visible = this.t < this.end; if (!this.mesh.visible) return; if (this.fresh) { this.fresh = false; for (const a of this.A) a.needsUpdate = true; }
    const { U, ctx } = this, E = ctx.mods.environment, exp = Math.max(0.05, ctx.renderer.toneMappingExposure || 1), night = ctx.shared.uNight.value, day = 1 - night, rain = ctx.shared.uRain?.value ?? 0, sun = E?.sun ? clamp(E.sun.intensity * exp / 3) * day : 0.6 * day, l = (0.42 * day + 0.10) * (1 - 0.3 * rain) * (1.35 - 0.35 * sun);
    U.uEx.value = 1 / exp; U.uDark.value = clamp(night + 0.35 * (1 - sun) * day); U.uAir.value.set(1 - this.air * 0.6 * U.uDark.value, 1, 1 + this.air * U.uDark.value); U.uLit.value.setRGB(l, l * (0.985 - 0.06 * night), l * (0.97 - 0.12 * night)); if (E?.sun) { U.uSunC.value.copy(E.sun.color).multiplyScalar(0.62 * sun); U.uSunD.value.copy(E.sun.position).sub(E.sun.target.position).normalize(); } if (E?.wind) { const w = 0.5 / Math.max(1, Math.hypot(E.wind.x, E.wind.z) * 0.5 / 1.7); U.uWind.value.set(E.wind.x * w, E.wind.z * w); } // in a storm the smoke still stays beside the road
  }
}
