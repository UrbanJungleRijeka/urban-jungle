// Cascaded sun shadows for every lit material in the game. One DirectionalLight, one depth atlas (one sampler), 2 to 4 boxes of growing size.
// * reaches all materials by replacing three's shadow chunks (like fog.js does for haze), so nobody has to register anything
// * penumbra grows with the distance between caster and receiver (sun disc = 0.53 deg), taps follow the receiver plane, so there is no acne at low sun
// * box 0 is drawn every frame, at most one of the others per frame, and only when it has moved, the sun has turned or it has grown old. After a jump or a new time of day the others are due: one per frame, nearest first (all four at once are 1.5 M triangles). Test pages get all of them at once: their pictures must be whole
// * layers 20..23 say in which boxes a caster is drawn: small things only near the car, instance pools only where they have instances
import * as THREE from 'three';
const BIT = 20, RANGE = 1700, BACK = 900, C = THREE.ShaderChunk;
/** uniform objects placed here are shared (same object, never cloned) by every built-in lit material */
export function shareUniforms(map) {
  const U = THREE.UniformsUtils; if (!U.ujPatched) { const f = U.clone; U.clone = src => { const own = {}; for (const k in src) if (!src[k]?.ujShared) own[k] = src[k]; const d = f(own); for (const k in src) if (src[k]?.ujShared) d[k] = src[k]; return d; }; U.ujPatched = true; }
  for (const k in map) { map[k].ujShared = true; for (const s of ['standard', 'physical', 'lambert', 'phong', 'toon']) THREE.ShaderLib[s].uniforms[k] = map[k]; }
}
const GLSL = (n, taps, search, sx, sy, coastal, near = '0.006') => /* glsl */`
		uniform vec4 ujCsm[ ${n * 4} ]; varying vec3 vUjSN;
${coastal ? `// Soft cloud shadows in metres. All cascades sample one moving field.
        uniform vec3 ujCloud;
        float ujCloudNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
          vec4 a = dot(i, vec2(1.,57.)) + vec4(0.,1.,57.,58.);
          a = fract(a * .1031); a *= a + 33.33; a = fract(a * (a + a));
          return mix(mix(a.x,a.y,f.x), mix(a.z,a.w,f.x), f.y);
        }
        float ujSkyLight(vec2 w) {
          vec2 p = (w + ujCloud.xy) / 174.;
          float v = .71 * ujCloudNoise(p) + .29 * ujCloudNoise(mat2(2.,-1.6,1.6,2.)*p);
          return 1. - ujCloud.z * smoothstep(.44,.77,v);
        }` : ''}
		float ujTap( sampler2DShadow m, vec4 P, vec2 uv, float z ) { return textureGrad( m, vec3( P.xy + clamp( uv, vec2( P.w ), vec2( 1.0 - P.w ) ) * vec2( ${sx.toFixed(4)}, ${sy.toFixed(4)} ), min( z, 0.99999 ) ), vec2( 0.0 ), vec2( 0.0 ) ); }
		float ujBox( sampler2DShadow m, int i, vec3 W, vec3 N, float phi ) {
			vec4 X = ujCsm[ i * 4 ], Y = ujCsm[ i * 4 + 1 ], Z = ujCsm[ i * 4 + 2 ], P = ujCsm[ i * 4 + 3 ]; float tx = P.z, sc = length( X.xyz );
			vec3 n = vec3( dot( X.xyz, N ) / sc, dot( Y.xyz, N ) / sc, dot( Z.xyz, N ) * ${RANGE}.0 );   // receiver plane in light space, metres; n.z < 0 when it faces the sun
			vec3 Q = W + N * tx * ( 0.6 + 1.1 * ( 1.0 - clamp( -n.z, 0.0, 1.0 ) ) ); vec2 g = clamp( -n.xy / min( n.z, -0.12 ), -5.0, 5.0 );
			vec3 c = vec3( dot( X.xyz, Q ) + X.w, dot( Y.xyz, Q ) + Y.w, dot( Z.xyz, Q ) + Z.w - ( ${near} + tx * 0.35 ) / ${RANGE}.0 ); float rad = tx * 0.9;
			${search ? `if ( i < 2 ) { // how far away is whatever stands in the light? four wide taps at two heights are enough
				float a = 0.0, b = 0.0; for ( int k = 0; k < 4; k ++ ) { vec2 o = vogelDiskSample( k, 4, phi ) * max( 0.16, tx * 2.0 ); float z = c.z + dot( g, o ) / ${RANGE}.0; a += ujTap( m, P, c.xy + o * sc, z - ${(2.2 / RANGE).toFixed(7)} ); b += ujTap( m, P, c.xy + o * sc, z - ${(11 / RANGE).toFixed(7)} ); }
				rad = max( rad, ( 0.7 + ( 4.0 - a ) * 1.7 + ( 4.0 - b ) * 6.0 ) * 0.0056 ); }` : ''}
			float s = 0.0; for ( int k = 0; k < ${taps}; k ++ ) { vec2 o = vogelDiskSample( k, ${taps}, phi ) * rad; s += ujTap( m, P, c.xy + o * sc, c.z + dot( g, o ) / ${RANGE}.0 ); }
			return s / ${taps}.0;
		}
		float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			vec3 W = shadowCoord.xyz, N = normalize( vUjSN + vec3( 0.0, 1e-5, 0.0 ) ); float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2, e = 1.0; int i = 0;
			for ( ; i < ${n}; i ++ ) { vec2 a = abs( vec2( dot( ujCsm[ i * 4 ].xyz, W ) + ujCsm[ i * 4 ].w, dot( ujCsm[ i * 4 + 1 ].xyz, W ) + ujCsm[ i * 4 + 1 ].w ) - 0.5 ); e = max( a.x, a.y ); if ( e < 0.485 ) break; }
			if ( i >= ${n} ) return 1.0;${search ? `
#if defined( UJ_SOLID ) && ! defined( DOUBLE_SIDED ) // a solid wall that faces away from the sun by more than 17 degrees is in its own shade: no need to read the map. Not earlier: ledges and frames still catch light while the wall turns away
			if ( dot( ujCsm[ 2 ].xyz, N ) * ${RANGE}.0 > 0.3 ) return 1.0 - shadowIntensity;
#endif` : ''}
			float s = ujBox( shadowMap, i, W, N, phi ), k = smoothstep( 0.43, 0.48, e );
			if ( k > 0.0 ) s = mix( s, i + 1 < ${n} ? ujBox( shadowMap, i + 1, W, N, phi ) : 1.0, k );
${search ? `			#ifdef UJ_AMB // no sun under the ground
				if ( s > 0.0 && all( lessThan( abs( ( W.xz - ujMap.xy ) * ujMap.zw - 0.5 ), vec2( 0.5 ) ) ) ) s *= 1.0 - smoothstep( 3.5, 5.0, textureLod( ujSky, vec3( ( W.xz - ujMap.xy ) * ujMap.zw, 0.0 ), 0.0 ).z - W.y );
			#endif` : ''}
			${coastal ? 's *= mix(ujSkyLight(W.xz), 1., smoothstep(410., 660., distance(cameraPosition, W)));' : ''}
            return mix( 1.0, s, shadowIntensity );
		}
`;
export function createCascades(ctx, sun) {
  const { quality, renderer, scene } = ctx, ext = quality.cascades ?? [22, 62, 190, 560], n = ext.length, res = quality.shadow, cols = n === 3 && quality.finish ? 3 : 2 /* phones: no empty fourth field */, rows = n > cols ? 2 : 1, taps = quality.shadowTaps ?? 8;
  const data = new Float32Array(n * 16), u = { ujCsm: { value: data } }; if (quality.ao) u.ujCloud = { value: new THREE.Vector3() }; shareUniforms(u);
  { // chunks: world position and normal go to the fragment stage, everything else happens there
    const f = C.shadowmap_pars_fragment, a = f.indexOf('float getShadow( sampler2DShadow'), b = f.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', a);
    if (!f.includes('ujCsm')) {
      if (a < 0 || b < 0) console.error('csm: three changed its shadow chunk'); else C.shadowmap_pars_fragment = f.slice(0, a) + GLSL(n, taps, quality.shadowSoft !== false, 1 / cols, 1 / rows, quality.ao, quality.finish ? '0.032' : '0.006') + '\n\t' + f.slice(b);
      C.shadowmap_pars_vertex = C.shadowmap_pars_vertex.replace('varying vec4 vDirectionalShadowCoord', 'varying vec3 vUjSN; varying vec4 vDirectionalShadowCoord');
      C.shadowmap_vertex = C.shadowmap_vertex.replace(/#if NUM_DIR_LIGHT_SHADOWS > 0\s*?\n/, m => m + '\t\tvUjSN = shadowWorldNormal;\n');
      if (!C.shadowmap_vertex.includes('vUjSN')) console.error('csm: vertex chunk not patched');
    }
  }
  const sh = sun.shadow; sh.mapSize.set(res, res); sh.bias = sh.normalBias = 0; sh.autoUpdate = false; sh.matrix.identity(); sh._frameExtents.set(cols, rows); sh._viewportCount = n;
  const map = sh.map = new THREE.WebGLRenderTarget(res * cols, res * rows, { format: THREE.RedFormat, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), dt = map.depthTexture = new THREE.DepthTexture(res * cols, res * rows, quality.finish ? THREE.UnsignedShortType /* phones: half the memory, steps of 2.6 cm, which the shader allows for */ : THREE.UnsignedIntType);
  dt.name = 'sunce.kaskade'; dt.format = THREE.DepthFormat; dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter; map.scissorTest = true; map.scissor.set(0, 0, 1, 1);
  const box = ext.map((X, i) => { const c = new THREE.OrthographicCamera(-X, X, X, -X, 1, 1 + RANGE); c.matrixAutoUpdate = false; return { i, X, k: 1, c, fr: new THREE.Frustum(), vp: new THREE.Vector4(i % cols, i / cols | 0, 1, 1), px: new THREE.Vector4(i % cols * res, (i / cols | 0) * res, res, res), at: new THREE.Vector3(1e9, 0, 0), want: new THREE.Vector3(), age: 1e9, dir: new THREE.Vector3(), turn: [0, 0.0009, 0.003, 0.007][i], max: [1, 12, 90, 480][i], step: [0, 0.12, 0.06, 0.06][i], drawn: 0, tris: 0, calls: 0 }; });
  const now = [], anchor = new THREE.Vector3(1e9, 0, 0); let tick = 0, pools = [], blocks = [];
  const qi = new THREE.Quaternion(), qn = new THREE.Quaternion(), M = new THREE.Matrix4(), O = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Matrix4(), v = new THREE.Vector3();
  sh.getViewportCount = () => now.length; sh.getCamera = k => now[k].c; sh.getViewport = k => now[k].vp; sh.updateMatrices = () => {};
  // what each box costs, from the renderer's own counters
  const inf = renderer.info.render; let open = null, t0 = 0, c0 = 0, avg = 0, dirtyFlag = false, ready = false; const close = () => { if (open) { open.tris = inf.triangles - t0; open.calls = inf.calls - c0; } open = null; };
  Object.defineProperty(sh, 'needsUpdate', { get: () => dirtyFlag, set: x => { dirtyFlag = x; if (!x) { ready = true; close(); let t = 0; for (const b of now) t += b.tris; avg += (t - avg) * 0.02; } } });
  sh.getFrustum = k => { close(); const b = now[k], s = renderer.state; open = b; t0 = inf.triangles; c0 = inf.calls; s.scissor(b.px); s.setScissorTest(true); s.buffers.depth.setMask(true); renderer.clear(false, true, false); sh.camera.layers.mask = 1 << (BIT + b.i); return b.fr; };
  sh.camera.layers.mask = 1 << BIT;
  /** sort casters: nothing thinner than a few texels of a box is drawn into it. Sun-facing walls are drawn too, not only their backs: with backs alone a sunlit line leaks out at the foot of a shaded wall */
  const enter = (o, pools_, blocks_) => {
      if (!(o.isMesh || o.isLine || o.isPoints)) return; const g = o.geometry; if (!g) return; if (!g.boundingSphere && g.attributes.position && !g.isInstancedBufferGeometry) g.computeBoundingSphere();
      const nm = o.name, r = g.boundingSphere?.radius ?? 1, near = nm.startsWith('detail:') || nm.startsWith('mouldings') || nm.startsWith('streets:metal') || nm.startsWith('streets:terrace');
      if (o.castShadow || o.userData.pre) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && m.side === THREE.FrontSide && m.shadowSide === null) m.shadowSide = THREE.DoubleSide;
      let far = near ? Math.min(1, n - 1) : n - 1; if (!near && r < 40) for (let i = 1; i < n; i++) if (ext[i] * 2 / res > r * 0.11) { far = i - 1; break; }
      o.layers.mask &= ~(15 << BIT); for (let i = 0; i <= far && i < n; i++) o.layers.mask |= 1 << (BIT + i);
      if (o.isInstancedMesh && !o.frustumCulled) pools_.push({ o, r, far }); else if (o.isMesh && nm !== 'sjena' && o.castShadow && o.frustumCulled && g.boundingSphere && far > 0) blocks_.push({ o, far, c: g.boundingSphere.center.clone().applyMatrix4(o.matrixWorld), r: g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() }); };
  /** scenery that arrives while driving casts at once, not only after the next full sort */
  const admit = root => { root.updateMatrixWorld(true); root.traverse(o => enter(o, pools, blocks)); };
  const sort = function* () { // the radius of a mesh is worked out once, at its first turn here: that is the long part, so it goes in pieces while the city is built
    const pools_ = [], blocks_ = [], all = []; scene.traverse(o => all.push(o)); const one = o => enter(o, pools_, blocks_);
    for (const o of all) { one(o); yield; } pools = pools_; blocks = blocks_;
  }, classify = () => { const s = sort(); while (!s.next().done); };
  /** Who goes into this box? Pools only when one of their instances reaches it. Whatever lies wholly inside the next smaller box is left out: light runs along the box axis,
   *  so such a caster can only shade places that the smaller, finer box already answers for (minus the way the small box may move before this one is drawn again) */
  const sieve = b => {
    const e = b.c.matrixWorldInverse.elements, X = b.X * b.k, bit = 1 << (BIT + b.i), q = b.i ? box[b.i - 1] : null; let ix = 0, iy = 0, I = -1;
    if (q && q.k === b.k) { const w = q.want; I = q.X * q.k * 0.86 - X * b.step * 1.3 - 1; ix = e[0] * w.x + e[4] * w.y + e[8] * w.z + e[12]; iy = e[1] * w.x + e[5] * w.y + e[9] * w.z + e[13]; }
    for (const p of pools) { const o = p.o; if (!o.castShadow || !o.visible) continue; let hit = false; if (b.i <= p.far) { const own = Object.hasOwn(o, 'onBeforeShadow'); if (own) o.onBeforeShadow(); const a = o.instanceMatrix.array, m = Math.min(o.count, 900), r = p.r * 1.3, T = X + r, J = I - r; if (own) o.onAfterShadow(); hit = m > 0 && m <= 4; /* wheels: placed relative to the car */ for (let j = 0, k = 0; !hit && j < m; j++, k += 16) { const x = a[k + 12], y = a[k + 13], z = a[k + 14], lx = e[0] * x + e[4] * y + e[8] * z + e[12]; if (lx > T || lx < -T) continue; const ly = e[1] * x + e[5] * y + e[9] * z + e[13]; if (ly > T || ly < -T || (Math.abs(lx - ix) < J && Math.abs(ly - iy) < J)) continue; hit = true; break; } } if (hit) o.layers.mask |= bit; else o.layers.mask &= ~bit; }
    if (b.i) for (const p of blocks) { if (b.i > p.far) continue; const c = p.c, J = I - p.r; if (J > 0 && Math.abs(e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12] - ix) < J && Math.abs(e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13] - iy) < J) p.o.layers.mask &= ~bit; else p.o.layers.mask |= bit; }
  };
  const place = b => {
    const X = b.X * b.k, c = b.c; if (c.right !== X) { c.left = c.bottom = -X; c.right = c.top = X; c.updateProjectionMatrix(); }
    b.at.copy(b.want); b.age = 0; b.due = false; b.dir.copy(sun.position); b.drawn++; c.matrix.makeRotationFromQuaternion(qi); c.matrix.setPosition(b.at.x + sun.position.x * BACK, b.at.y + sun.position.y * BACK, b.at.z + sun.position.z * BACK); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert();
    P.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); b.fr.setFromProjectionMatrix(P, c.coordinateSystem, c.reversedDepth); const e = P.elements, o = b.i * 16;
    for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) data[o + r * 4 + q] = e[q * 4 + r] * 0.5 + (q === 3 ? 0.5 : 0);
    data[o + 12] = b.vp.x / cols; data[o + 13] = b.vp.y / rows; data[o + 14] = 2 * X / res; data[o + 15] = 1.5 / res; sieve(b);
  };
  let gen = null; const some = () => { if (ctx.auto || pools.length + blocks.length < 50) classify(); else gen = sort(); }; classify(); ctx.events.on?.('ready', some);
  return {
    u, box, map, classify, admit, sort, get average() { return avg; }, get ready() { return ready; }, /** boxes still drawn for another light direction */ get stale() { let s = 0; for (const b of box) if (b.i && (b.due || b.dir.distanceTo(sun.position) > 0.1)) s++; return s; }, get plan() { return now.map(b => b.i); },
    /** dir: unit vector to the light; the near box follows every small step, the far ones when the turn would show */
    setDirection(d) { if (!Number.isFinite(d.x + d.y + d.z)) return; sun.position.copy(d); M.lookAt(d, O, UP); qi.setFromRotationMatrix(M); qn.copy(qi).invert(); },
    /** eye + forward (unit, horizontal), height above ground hi, ground y; force = redraw everything now; busy = the water mirror was drawn in this frame, so far boxes wait for the next one */
    update(eye, fwd, hi, gy, down, force, busy = false) {
      if (sh.needsUpdate) for (const b of now) if (b.i) b.due = true; // the last picture was planned but never drawn (loading, or pieces of the city missing after a jump): its boxes have new matrices and old depths, so they are still owed
      if (!Number.isFinite(eye.x + eye.y + eye.z + fwd.x + fwd.z + hi + gy)) { sh.needsUpdate = false; return; } // a pose that is not a number for one frame would stay in the anchor and in ujCsm for good, and three then stops with "firstElem.toArray is not a function"
      if (tick++ % 240 === 0 || tick === 4) some(); if (gen) { const end = performance.now() + 1.5; while (gen && performance.now() < end) if (gen.next().done) gen = null; } now.length = 0; if (Math.abs(anchor.x - eye.x) + Math.abs(anchor.z - eye.z) > 80) anchor.set(eye.x, gy, eye.z); const k = // texel grid pinned to a point near the eye: a slowly turning sun then moves shadows by fractions of a texel, without crawling
        hi > 160 ? 5 : hi > 70 ? 3 : hi > 25 ? 1.7 : 1, whole = !ready || (ctx.auto && !ctx.params?.has('run')); let best = null, score = 1;
      for (const b of box) {
        b.k = b.i < n - 1 || n < 3 ? k : 1; const X = b.X * b.k, reach = hi > 25 ? Math.min(X * 2.2, down < -0.02 ? hi / -down : X) : X * (b.i ? 0.72 : 0.6), t = 2 * X / res, w = b.want;
        w.set(eye.x + fwd.x * reach, 0, eye.z + fwd.z * reach); w.y = hi > 25 ? ctx.ground.heightAt(w.x, w.z) || 0 : gy; w.sub(anchor).applyQuaternion(qn); w.x = Math.round(w.x / t) * t; w.y = Math.round(w.y / t) * t; w.z = Math.round(w.z / 4) * 4; w.applyQuaternion(qi).add(anchor); b.age++;
        const moved = v.copy(w).sub(b.at).length() / X, s = Math.max(b.age / b.max, b.i ? moved / b.step : 0, b.i ? b.dir.distanceTo(sun.position) / b.turn : 0, b.c.right !== X ? 50 : 0);
        if (force || moved > 0.8) b.due = b.i > 0; if (!b.i || (b.due && whole)) { place(b); now.push(b); } else if (b.due) { if (1e6 - b.i > score) { score = 1e6 - b.i; best = b; } } else if (s > score) { score = s; best = b; }
      }
      if (best && (!busy || best.due)) { place(best); now.push(best); }
      sh.needsUpdate = now.length > 0;
    } };
}
