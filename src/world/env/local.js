// The street as every glossy surface sees it. A small cube is captured around the car from stand-in houses (real colours, window rhythm, lit and shadowed like the city), tree crowns,
// ground and sky: one face per frame, then one face of the prefilter per frame, into a second cube; when it is complete the two change places. The sharp levels are never blended (the car has moved on, that would show the street twice), the soft ones are, so the light does not pop. Every lit material near the camera reads it
// for its reflections (parallax-corrected with a street-sized sphere) and for its fill light, so an ochre street glows ochre. Further away the plain sky environment takes over.
import * as THREE from 'three';
import { shareUniforms } from './csm.js';
import { mirrorSteps, lend } from './mirrorset.js';
import { whole } from './pieces.js';
const C = THREE.ShaderChunk, LAY = 10;
const TINT = { road: [0.1, 0.1, 0.102], parking: [0.11, 0.11, 0.11], sidewalk: [0.24, 0.23, 0.21], pedestrian: [0.3, 0.235, 0.2], steps: [0.3, 0.28, 0.25], paved: [0.22, 0.21, 0.19], grass: [0.07, 0.1, 0.03], wild: [0.1, 0.11, 0.05], pitch: [0.12, 0.14, 0.08], rail: [0.14, 0.125, 0.11] };
export function createLocal(ctx, sky, sun, hemi, ambient) {
  const { renderer, scene, quality, shared } = ctx, off = quality.name === 'low'; shared.uStreetEnv = { value: 0 }; if (off) return { strength: 0, update() {}, *prepare() {} };
  const S = quality.name === 'medium' ? 128 : 256, MAX = Math.log2(S) - 2, HF = THREE.HalfFloatType;
  const src = new THREE.WebGLCubeRenderTarget(S, { type: HF, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }), pair = [0, 1].map(() => new THREE.WebGLCubeRenderTarget(S, { type: HF, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false })); let out = pair[0], back = pair[1];
  for (const c of pair) { for (let l = 0; l <= MAX; l++) c.texture.mipmaps.push({ width: S >> l, height: S >> l }); c.texture.name = 'ulica oko auta'; }
  const u = { ujLoc: { value: out.texture }, ujProbe: { value: new THREE.Vector4(0, -999, 0, 20) }, ujLocP: { value: new THREE.Vector4(0, MAX, 0, 1) } }; shareUniforms(u);
  if (!C.lights_pars_begin.includes('ujLoc')) {
    C.lights_pars_begin = `#if defined( USE_FOG ) && !defined( UJ_NOFAR ) && defined( USE_ENVMAP )
#define UJ_LOC
uniform samplerCube ujLoc; uniform vec4 ujProbe, ujLocP;
vec3 ujPar( vec3 P, vec3 r ) { float b = dot( P, r ); return P + r * ( sqrt( max( b * b + ujProbe.w * ujProbe.w - dot( P, P ), 0.0 ) ) - b ); }
float ujFoot = 0.0; // level at which one pixel of the screen meets one of the cube
vec3 ujStreet( vec3 P, vec3 r, float rough ) { float k = 1.0 - max( rough, 0.03 ); return textureLod( ujLoc, ujPar( P, r ), max( ujLocP.y * ( 1.0 - k * k ), min( ujFoot, ujLocP.y - 1.0 ) ) ).rgb; }
#endif
` + C.lights_pars_begin;
    const a = C.lights_fragment_end, j = a.indexOf('    /*LOCAL*/'); if (j < 0) console.error('local: ambient chunk changed');
    else C.lights_fragment_end = a.slice(0, j) + `    #ifdef UJ_LOC
    {
      #ifdef USE_CLEARCOAT
        vec3 ujR0 = reflect( normalize( vFogRay ), ( vec4( geometryClearcoatNormal, 0.0 ) * viewMatrix ).xyz );
      #else
        vec3 ujR0 = reflect( normalize( vFogRay ), ujN );
      #endif
      ujFoot = log2( max( length( fwidth( ujR0 ) ), 1e-5 ) ) + ujLocP.y + 0.5; vec3 ujD = ujW - ujProbe.xyz; float ujd = length( ujD ), ujw = ujLocP.x * smoothstep( 95.0, 35.0, ujd );
      if ( ujw > 0.002 ) { vec3 ujP = ujD * min( 1.0, 0.86 * ujProbe.w / max( ujd, 0.01 ) ), ujI = normalize( vFogRay ), ujr = normalize( mix( reflect( ujI, ujN ), ujN, pow( material.roughness, 4.0 ) ) );
        float ujUp = 0.0;
        #ifdef USE_CLEARCOAT
          ujUp = smoothstep( 0.80, 0.96, ujN.y ); // the roof of a car looks at the sky: seen from behind it would mirror the far end of the street, flat and brown
        #endif
        float ujWg = ( 1.0 - ujLocP.z * smoothstep( 0.7, 0.95, ujN.y ) ) * ( 1.0 - ujUp ); // wet ground mirrors the picture itself (post.js); the coarse stand-in houses would print a coloured edge on it
        radiance = mix( radiance, ujStreet( ujP, ujr, material.roughness ) * envMapIntensity * ujU * mix( 1.0, mix( 0.3, 1.0, ujV * ujV ) * mix( 1.0, 0.62, max( ujN.y, 0.0 ) ), smoothstep( 0.06, 0.2, material.roughness ) ), ujw * ujWg ); // glass and paint mirror freely; stone in a shaded lane must not collect frost-like patches of sky
        #ifdef USE_CLEARCOAT
          vec3 ujCn = ( vec4( geometryClearcoatNormal, 0.0 ) * viewMatrix ).xyz; vec3 ujRc = reflect( ujI, ujCn ); clearcoatRadiance = mix( clearcoatRadiance, ujStreet( ujP, ujRc, material.clearcoatRoughness ) * envMapIntensity * ujU, ujw * ( 1.0 - ujUp ) );
        #endif
        vec3 ujF = PI * textureLod( ujLoc, ujN + ujP / ujProbe.w * 0.5, ujLocP.y ).rgb * envMapIntensity * clamp( ujV / ujLocP.w, 0.4, 1.4 ) * ujU; ujw *= mix( 0.5, 0.3, max( ujN.y, 0.0 ) ); /* the ground keeps more of the blue from above */ irradiance *= 1.0 - ujw; iblIrradiance = mix( iblIrradiance, ujF, ujw ); }
    }
    #endif
` + a.slice(j);
  }
  // capture
  const cc = new THREE.CubeCamera(0.25, 260, src), probe = new THREE.Vector3(0, -999, 0), want = new THREE.Vector3(); cc.coordinateSystem = renderer.coordinateSystem; cc.updateCoordinateSystem(); for (const c of cc.children) c.layers.set(LAY); sun.layers.enable(LAY); hemi.layers.enable(LAY);
  // prefilter: GGX-shaped spread with samples taken from the matching mip of the source, last level = cosine lobe
  const pm = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { tS: { value: src.texture }, tP: { value: null }, uL: { value: 0 }, uFace: { value: 0 }, uR: { value: 0 }, uA: { value: 1 }, uDiff: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: `precision highp float; varying vec2 vUv; uniform samplerCube tS, tP; uniform int uFace; uniform float uR, uA, uDiff, uL;
      void main(){ vec2 q = vUv; vec3 n = uFace == 0 ? vec3( 1.0, -q.y, -q.x ) : uFace == 1 ? vec3( -1.0, -q.y, q.x ) : uFace == 2 ? vec3( q.x, 1.0, q.y ) : uFace == 3 ? vec3( q.x, -1.0, -q.y ) : uFace == 4 ? vec3( q.x, -q.y, 1.0 ) : vec3( -q.x, -q.y, -1.0 ); n = normalize( n );
        if ( uR < 0.01 ) { gl_FragColor = vec4( min( textureLod( tS, n, 0.0 ).rgb, 30.0 ), 1.0 ); return; }
        vec3 t = normalize( abs( n.y ) < 0.9 ? cross( vec3( 0.0, 1.0, 0.0 ), n ) : cross( vec3( 1.0, 0.0, 0.0 ), n ) ), b = cross( n, t ); vec3 s = vec3( 0.0 ); float w = 0.0, a = uR * uR;
        for ( int i = 0; i < 28; i ++ ) { float x = ( float( i ) + 0.5 ) / 28.0, f = float( i ) * 2.39996, ct = uDiff > 0.5 ? sqrt( 1.0 - x ) : sqrt( ( 1.0 - x ) / ( 1.0 + ( a * a - 1.0 ) * x ) ), st = sqrt( max( 1.0 - ct * ct, 0.0 ) ); vec3 h = t * ( cos( f ) * st ) + b * ( sin( f ) * st ) + n * ct, l = uDiff > 0.5 ? h : reflect( -n, h ); float k = uDiff > 0.5 ? 1.0 : dot( n, l ); if ( k <= 0.0 ) continue; s += min( textureLod( tS, l, uDiff > 0.5 ? ${(MAX - 1).toFixed(1)} : 1.0 + ${(MAX - 1).toFixed(1)} * uR ).rgb, 12.0 ) * k; w += k; }
        s /= w; if ( uA < 1.0 ) s = mix( textureLod( tP, n, uL ).rgb, s, uA ); gl_FragColor = vec4( s, 1.0 ); }` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pm), qs = new THREE.Scene(), qc = new THREE.Camera(); quad.frustumCulled = false; qs.add(quad);
  // ground under the stand-in houses: a net that is fine near the car and coarse far away
  const N = 34, gp = new Float32Array(N * N * 3), gn = new Float32Array(N * N * 3).fill(0), gc = new Float32Array(N * N * 3), gi = []; for (let i = 0; i < N * N; i++) gn[i * 3 + 1] = 1; for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; gi.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gp, 3)); gg.setAttribute('normal', new THREE.BufferAttribute(gn, 3)); gg.setAttribute('color', new THREE.BufferAttribute(gc, 3)); gg.setIndex(gi);
  const gm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }); gm.name = 'zrcalno tlo'; const floor = new THREE.Mesh(gg, gm); floor.name = 'zrcalno tlo'; floor.frustumCulled = false; floor.matrixAutoUpdate = false; floor.receiveShadow = true; floor.layers.set(LAY);
  const lay = (x, z) => { const ax = i => { const t = (i / (N - 1)) * 2 - 1; return Math.sign(t) * (Math.abs(t) * 30 + t * t * 230); }; for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k += 3) { const X = x + ax(i), Z = z + ax(j), s = ctx.ground.surfaceAt(X, Z), w = ctx.ground.isWater(X, Z), c = w ? [0.03, 0.05, 0.055] : TINT[s] ?? TINT.paved; gp[k] = X; gp[k + 1] = w ? 0 : ctx.ground.heightAt(X, Z); gp[k + 2] = Z; gc[k] = c[0]; gc[k + 1] = c[1]; gc[k + 2] = c[2]; } gg.attributes.position.needsUpdate = gg.attributes.color.needsUpdate = true; };
  let redo = 0, set = null, phase = 0, tick = 0, strength = 0, first = 0, begun = false, fresh = false; const st = { calls: 0, tris: 0 };
  const crowns = [], TILE = 110, region = lend(ctx, LAY, /^(expansion-(walls|roofs)|observed-(render|brick|stone|concrete))$/, 110);
  // outside the centre: the trees of the region as crowns too, and how open the street is there (it sets the size of the sphere that the picture is hung on). Both come from the things a car can hit; asked again after some metres
  const found = [], wild = [], last = new THREE.Vector3(1e6, 0, 0); let open = 1;
  const around = () => { const R = ctx.ground.region, p = probe; if (!R) return; if (Math.hypot(p.x - last.x, p.z - last.z) < 6) return; last.copy(p); wild.length = 0; open = 1; if (![-120, 0, 120].some(d => R.outside(p.x + d, p.z) || R.outside(p.x, p.z + d))) return;
    ctx.colliders.query(p.x, p.z, 120, -1e4, 1e4, found); const high = new Float32Array(16);
    for (const o of found) { if (o.t === 1) { if (o.kind === 'tree' && Math.abs(o.y1 - o.y0 - 6) < 0.01 && R.outside(o.x, o.z)) { const h = o.r / 0.023; wild.push(h * 0.3, 0, 0, 0, 0, h * 0.36, 0, 0, 0, 0, h * 0.3, 0, o.x, o.y0 + 1 + h * 0.63, o.z, 1); } continue; } // flora.js: r = height * 0.023, from a metre below the ground to five above it
      if (o.kind !== 'building' || o.y1 - o.y0 < 5.5) continue; for (let i = 0, n = Math.ceil(Math.hypot(o.bx - o.ax, o.bz - o.az) / 3); i <= n; i++) { const x = o.ax + (o.bx - o.ax) * i / Math.max(1, n) - p.x, z = o.az + (o.bz - o.az) * i / Math.max(1, n) - p.z, k = Math.floor((Math.atan2(z, x) / 6.2831853 + 1) * 16) % 16; high[k] = Math.max(high[k], (o.y1 - 1.5 - p.y) / Math.max(2, Math.hypot(x, z))); } }
    open = high.reduce((s, t) => s + 1 / (1 + t * t), 0) / 16; found.length = 0; };
  /** one big wall mesh -> many small ones over the same vertices, so a cube face draws only what stands in front of it */
  const tiles = function* (o, to) { const g = o.geometry, ix = g.index.array, p = g.attributes.position.array, B = new Map(); for (let i = 0; i < ix.length; i += 6) { if (i % 6000 === 0) yield; const a = ix[i] * 3, k = Math.floor(p[a] / TILE) * 4096 + Math.floor(p[a + 2] / TILE); let b = B.get(k); if (!b) B.set(k, b = []); for (let j = 0; j < 6; j++) b.push(ix[i + j]); }
    for (const b of B.values()) { yield; const q = new THREE.BufferGeometry(); for (const n in g.attributes) q.setAttribute(n, g.attributes[n]); q.setIndex(b); const box = new THREE.Box3(), v = new THREE.Vector3(); for (const i of b) box.expandByPoint(v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])); q.boundingBox = box; q.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); const m = new THREE.Mesh(q, o.material); m.name = 'zrcalna ulica'; m.receiveShadow = true; m.matrixAutoUpdate = false; m.layers.set(LAY); to.add(m); } to.remove(o); };
  // crowns with clumps of leaves instead of twenty flat faces; the harbour water keeps the plain ones
  const crown = () => { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, c = new Float32Array(p.count * 3), h = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); }; for (let i = 0; i < p.count; i++) { const x = +p.getX(i).toFixed(3), y = +p.getY(i).toFixed(3), z = +p.getZ(i).toFixed(3), r = 0.78 + 0.36 * h(x, y, z), k = 0.55 + 0.9 * h(z, x, y); p.setXYZ(i, x * r, y * r, z * r); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k * (0.8 + 0.3 * y); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); return g; };
  const gather = () => { for (const c of crowns) { const D = c.o.instanceMatrix.array; let n = 0; for (let i = 0; i < c.n; i++) { const k = i * 16, x = c.all[k + 12] - probe.x, z = c.all[k + 14] - probe.z; if (x * x + z * z < 14400) { D.set(c.all.subarray(k, k + 16), n * 16); n++; } } for (let i = 0; i < wild.length && (n + 1) * 16 <= D.length; i += 16) { for (let k = 0; k < 16; k++) D[n * 16 + k] = wild[i + k]; n++; } c.o.count = n; c.o.visible = n > 0; c.o.instanceMatrix.clearUpdateRanges(); c.o.instanceMatrix.addUpdateRange(0, n * 16); c.o.instanceMatrix.needsUpdate = true; } };
  const build = function* () { const s = yield* mirrorSteps(ctx, () => 1); s.name = 'ulični grad'; for (const o of [...s.children]) { if (/boat|crane/.test(o.name)) { s.remove(o); continue; } o.layers.set(LAY); if (o.isInstancedMesh && /krošnje/.test(o.name)) { o.geometry = crown(); o.material = o.material.clone(); o.material.vertexColors = true; o.material.name = 'zrcalne krošnje uz auto'; } if (o.isInstancedMesh) crowns.push({ o, all: o.instanceMatrix.array.slice(), n: o.count }); else yield* tiles(o, s); } s.add(floor); scene.add(s); s.updateMatrixWorld(true); set = s; fresh = true; };
  const guard = fn => { const pt = renderer.getRenderTarget(), pf = renderer.getActiveCubeFace(), ac = renderer.autoClear, sa = renderer.shadowMap.autoUpdate, sn = renderer.shadowMap.needsUpdate, mw = scene.matrixWorldAutoUpdate; renderer.autoClear = false; renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false; scene.matrixWorldAutoUpdate = false; try { fn(); } finally { renderer.setRenderTarget(pt, pf); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = sa; renderer.shadowMap.needsUpdate = sn; scene.matrixWorldAutoUpdate = mw; } };
  // The headlights take part with no light. Without them this pass had fewer lights than the picture itself, and three.js then looked up
  // the program of every material again after it, forty to sixty a frame, and compiled a second set of programs for the walls.
  let lamps = null; const glow = [];
  const face = i => guard(() => { if (!lamps && ctx.mods.car) { lamps = []; scene.traverse(o => { if (o.isLight && !o.layers.test(cc.children[0].layers)) { o.layers.enable(LAY); lamps.push(o); } }); } if (lamps) for (let k = 0; k < lamps.length; k++) { glow[k] = lamps[k].intensity; lamps[k].intensity = 0; } try { src.texture.mipmapsAutoUpdate = i === 5; const c = cc.children[i]; renderer.setRenderTarget(src, i); renderer.clear(); src.texture.generateMipmaps = false; sky.drawEnv(c); src.texture.generateMipmaps = i === 5; renderer.render(scene, c); } finally { if (lamps) for (let k = 0; k < lamps.length; k++) lamps[k].intensity = glow[k]; } });
  const filter = (i, a) => guard(() => { const U = pm.uniforms; U.uFace.value = i; U.tP.value = out.texture; for (let l = 0; l <= MAX; l++) { U.uA.value = l < 3 ? 1 : a; U.uL.value = l; U.uR.value = l / MAX >= 1 ? 1 : 1 - Math.sqrt(1 - l / MAX); U.uDiff.value = l === MAX ? 1 : 0; back.viewport.set(0, 0, S >> l, S >> l); /* three.js draws every level with the size of the first one, a small level then only holds a corner of the picture */ renderer.setRenderTarget(back, i, l); renderer.render(qs, qc); } });
  const at = () => { probe.copy(want); cc.position.copy(probe); cc.updateMatrixWorld(true); lay(probe.x, probe.z); around(); gather(); region(probe); };
  return {
    src, get out() { return out; }, u, stats: st, /** the stand-in houses ahead of the first picture; a generator */ prepare: function* () { if (!set && ctx.mods.buildings && ctx.mods.props) yield* build(); }, get strength() { return strength; }, get set() { return set; },
    /** eye: camera position, hi: its height above the ground, dark: 0..1 inside a tunnel, force: everything now (start, teleport, new hour) */
    update(eye, hi, dark, force) {
      if (!set) { if (!ctx.mods.buildings && ++first < 3) return; if (!ctx.mods.props && ++first < 6) return; whole(build()); } if (fresh) { fresh = false; force = true; }
      const v = ctx.mods.vehicle?.state?.pos, near = v && Math.hypot(v.x - eye.x, v.z - eye.z) < 14; want.set(near ? v.x : eye.x, 0, near ? v.z : eye.z); want.y = Math.max(ctx.ground.heightAt(want.x, want.z), 0) + 1.7;
      const to = (hi > 22 ? Math.max(0, 1 - (hi - 22) / 20) : 1) * (1 - dark); strength += (to - strength) * (force ? 1 : 0.06); u.ujLocP.value.x = shared.uStreetEnv.value = strength; u.ujLocP.value.z = Math.min(1, shared.uWet.value * 1.5); if (strength < 0.01) return;
      const jump = want.distanceToSquared(probe) > 900; if (quality.name === 'medium' && !force && !jump && tick++ & 1) return;
      const I = renderer.info.render, c0 = I.calls, t0 = I.triangles;
      if (force || jump) redo = 2; if (redo) { const ok = ctx.warm?.can?.(qs, qc, back) ?? true; /* no: its program is still being compiled, everything again in the next frame */ if (ok || !begun) { begun = true; at(); for (let i = 0; i < 6; i++) face(i); } if (!ok) return; redo--; /* twice: the first time the shadow boxes are still the old ones */ for (let i = 0; i < 6; i++) filter(i, 1); phase = 0; }
      else { if (!phase) at(); if (phase < 6) face(phase); else filter(phase - 6, 0.45); phase = (phase + 1) % 12; }
      st.calls = I.calls - c0; st.tris = I.triangles - t0;
      if (phase === 0 || force || jump) { [out, back] = [back, out]; u.ujLoc.value = out.texture; const o = ambient.openAt(probe.x, probe.z), q = Math.min(o, open); u.ujProbe.value.set(probe.x, probe.y, probe.z, 12 + 34 * q * q); u.ujLocP.value.w = Math.max(0.25, o); }
    } };
}
