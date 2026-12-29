// What hangs in the air of the outer region: now and then a leaf that comes down from a roadside tree, and fine dust that only shows in the sun.
// One draw call round the camera. The dust moves on the card alone, wrapped in a box like the rain (rain.js); a leaf is written once, when it lets go.
// The handmade centre has none of it: everything fades in over the first 120 m behind its edge.
import * as THREE from 'three';
const LEAVES = 44, DUST = { medium: 130, high: 230, ultra: 256 }, FALL = 11, REACH = 27; // number of leaves; motes; seconds from the branch until a leaf is gone; how far from the camera trees are looked for

export function createDrift(ctx, sun, csm, light) {
  const { quality, shared, camera } = ctx; if (quality.name === 'low') return null;
  const N = LEAVES + (DUST[quality.name] ?? 120), boxes = csm.box.length;
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = N;
  const put = () => new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), aP = put(), aQ = put(); // leaf: place and time of its start; how far the wind had blown by then, height of the ground, chance. Mote: four chances
  for (let i = 0; i < N * 4; i++) aP.array[i] = Math.random(); for (let i = 0; i < LEAVES; i++) { aP.array[i * 4 + 3] = -1e4; aQ.array[i * 4 + 3] = Math.random(); }
  aP.setUsage(THREE.DynamicDrawUsage); aQ.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', aP); g.setAttribute('aQ', aQ);
  const u = { uT: { value: 0 }, uOff: { value: new THREE.Vector2() }, /** x: leaves, y: dust, z: half a pixel at 1 m */ uAmt: { value: new THREE.Vector3() }, uSun: { value: new THREE.Color() }, uDir: { value: new THREE.Vector3(0, 1, 0) }, uSky: light, uCar: { value: new THREE.Matrix4() }, tSh: { value: csm.map.depthTexture }, ujCsm: csm.u.ujCsm };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'lebdenje', uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: `attribute vec4 aP, aQ; uniform float uT; uniform vec2 uOff; uniform vec3 uAmt, uDir; uniform mat4 uCar; varying vec2 vQ; varying vec3 vW; varying vec4 vI;
      void main(){ bool leaf = gl_InstanceID < ${LEAVES}; vec3 p; vec2 c = position.xy; float a, s, sd = leaf ? aQ.w : aP.w; vQ = c;
        if ( leaf ) { float t = uT - aP.w, down = ( 0.62 + 0.3 * sd ) * t, y = max( aP.y - down - 0.12 * sin( t * 2.6 + sd * 40.0 ), aQ.z ), air = smoothstep( 0.0, 0.25, y - aQ.z );
          p = vec3( aP.x, y, aP.z ); p.xz += ( uOff - aQ.xy ) * ( 0.25 + 0.2 * sd ) * min( 1.0, ( aP.y - aQ.z ) / max( down, 0.01 ) ) + 0.32 * sin( vec2( 1.9, 1.5 ) * min( down, aP.y - aQ.z ) * 1.6 + sd * vec2( 40.0, 70.0 ) ); // once it lies it stays, as good as
          float r = sd * 6.28 + down * 1.7, q = mix( 0.30, 0.25 + 0.75 * abs( cos( t * 3.4 + sd * 30.0 ) ), air ); c = mat2( cos( r ), sin( r ), -sin( r ), cos( r ) ) * ( c * vec2( 1.0, 0.62 * q ) ); s = 0.042 + 0.022 * sd; a = uAmt.x * smoothstep( 0.0, 0.7, t ) * smoothstep( ${FALL.toFixed(1)}, ${(FALL - 1.6).toFixed(1)}, t ); }
        else { const vec3 B = vec3( 19.0, 6.0, 19.0 ); vec3 o = vec3( uOff.x, -0.05 * uT, uOff.y ) * ( 0.10 + 0.10 * aP.w ) + 0.30 * sin( vec3( 0.31, 0.23, 0.27 ) * uT + aP.w * vec3( 40.0, 70.0, 20.0 ) ); p = mod( aP.xyz * B + o - cameraPosition, B ) - B * 0.5 + cameraPosition; s = 0.0022 + 0.0030 * fract( sd * 13.0 ); a = uAmt.y; }
        vec3 V = p - cameraPosition; float d = length( V ), px = d * uAmt.z;
        // Nothing near the lens, and nothing that pops at the far end. A thing smaller than a pixel gets fainter, not smaller: so it does not flicker.
        a *= leaf ? smoothstep( 2.2, 4.5, d ) * smoothstep( 48.0, 30.0, d ) : smoothstep( 1.6, 3.4, d ) * smoothstep( 9.4, 6.5, d ); float w = max( s, px * ( leaf ? 1.7 : 2.7 ) ); a *= leaf ? min( 1.0, s / w ) : pow( s / w, 0.5 );
        vec3 C = abs( ( uCar * vec4( p, 1.0 ) ).xyz - vec3( 0.0, 0.75, 0.0 ) ); vI = vec4( leaf ? 1.0 : 0.0, sd, a, dot( V / max( d, 0.01 ), uDir ) ); vW = p;
        vec4 m = viewMatrix * vec4( p, 1.0 ); m.xy += c * w; gl_Position = projectionMatrix * m; if ( a < 0.004 || ( C.x < 1.05 && C.y < 0.95 && C.z < 2.3 ) ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
    fragmentShader: `precision highp sampler2DShadow; uniform sampler2DShadow tSh; uniform vec4 ujCsm[ ${boxes * 4} ]; uniform vec3 uSun, uSky; varying vec2 vQ; varying vec3 vW; varying vec4 vI;
      float sunAt( vec3 W ){ for ( int i = 0; i < ${boxes}; i ++ ) { vec3 c = vec3( dot( ujCsm[ i * 4 ].xyz, W ) + ujCsm[ i * 4 ].w, dot( ujCsm[ i * 4 + 1 ].xyz, W ) + ujCsm[ i * 4 + 1 ].w, dot( ujCsm[ i * 4 + 2 ].xyz, W ) + ujCsm[ i * 4 + 2 ].w ); vec2 a = abs( c.xy - 0.5 ); if ( max( a.x, a.y ) < 0.49 ) return textureLod( tSh, vec3( ujCsm[ i * 4 + 3 ].xy + c.xy * vec2( 0.5, ${boxes > 2 ? '0.5' : '1.0'} ), min( c.z, 0.9999 ) ), 0.0 ); } return 1.0; }
      void main(){ float lit = sunAt( vW ), r = dot( vQ, vQ ); vec4 o;
        if ( vI.x > 0.5 ) { float e = abs( vQ.y ) - ( 1.0 - vQ.x * vQ.x ) * 0.95; if ( e > 0.0 ) discard; vec3 k = mix( vec3( 0.17, 0.15, 0.045 ), vec3( 0.26, 0.13, 0.035 ), smoothstep( 0.35, 0.9, vI.y ) ) * ( 0.8 + 0.4 * fract( vI.y * 17.0 ) ); o = vec4( k * ( uSky * 0.75 + uSun * lit * ( 0.20 + 0.22 * max( vI.w, 0.0 ) ) ), vI.z ); } // both sides of a thin leaf are lit, more so against the sun
        else { float f = 0.12 + 0.88 * pow( max( vI.w, 0.0 ), 3.0 ); o = vec4( uSun * vec3( 0.24, 0.225, 0.19 ), vI.z * lit * f * max( 0.0, 1.0 - r ) * 0.65 ); } // dust throws the light forward: it shows against the sun and is gone in the shade
        if ( o.a < 0.003 ) discard; gl_FragColor = o;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  mesh.name = 'lebdenje'; mesh.frustumCulled = false; mesh.renderOrder = 9; mesh.visible = false; mesh.castShadow = mesh.receiveShadow = false;

  const os = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'), still = () => ctx.settings.reducedMotion === true || os?.matches === true;
  const near = [], tree = new Float32Array(24 * 4), was = new THREE.Vector3(1e9, 0, 0), one = new THREE.Vector3(1, 1, 1), smooth = THREE.MathUtils.smoothstep; let trees = 0, look = 0, head = 0, due = 0, speed = 0;
  /** roadside trees in front of the camera; at most 24, each as good as the other */
  function search(region) {
    const p = camera.position, e = camera.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, x = p.x - e[8] / l * REACH * .6, z = p.z - e[10] / l * REACH * .6; trees = 0; ctx.colliders.query(x, z, REACH * .7, p.y - 9, p.y + 9, near); let seen = 0;
    for (const o of near) { if (o.t !== 1 || o.kind !== 'tree' || o.r < .165 || o.r > .4 || !region.gap(o.x, o.z)) continue; let k = seen++; if (k >= 24) { k = Math.random() * seen | 0; if (k >= 24) continue; } k *= 4; tree[k] = o.x; tree[k + 1] = o.y0 + 1; tree[k + 2] = o.z; tree[k + 3] = o.r; trees = Math.min(24, seen); } near.length = 0; // posts are thinner (.16 and less)
  }
  function drop() {
    const k = (Math.random() * trees | 0) * 4, i = head * 4, a = Math.random() * 6.2832, high = tree[k + 3] / .023, r = high * (.10 + .16 * Math.random()), x = tree[k] + Math.cos(a) * r, z = tree[k + 2] + Math.sin(a) * r, y = tree[k + 1]; head = (head + 1) % LEAVES;
    aP.array[i] = x; aP.array[i + 1] = y + Math.min(6.5, high * (.34 + .3 * Math.random())); aP.array[i + 2] = z; aP.array[i + 3] = u.uT.value; aQ.array[i] = u.uOff.value.x; aQ.array[i + 1] = u.uOff.value.y; aQ.array[i + 2] = y + .03;
    aP.addUpdateRange(i, 4); aQ.addUpdateRange(i, 4); aP.needsUpdate = aQ.needsUpdate = true;
  }
  return { mesh, u, get trees() { return trees; },
    /** step: seconds of the game, 0 while it is paused; covered: inside a tunnel or gallery */
    update(step, wind, covered) {
      const p = camera.position, region = ctx.ground.region, out = region?.gap ? smooth(region.gap(p.x, p.z), 0, 120) : 0; if (!(out > 0) || covered || still()) { mesh.visible = false; was.copy(p); return; }
      const rain = shared.uRain.value, wet = shared.uWet.value, dark = shared.uNight.value;
      if (step > 0) { const v = p.distanceTo(was) / step; if (v < 120) speed += (v - speed) * Math.min(1, step * 3); was.copy(p); u.uT.value += step; u.uOff.value.x += wind.x * step; u.uOff.value.y += wind.z * step; }
      // Fast motes would be a hail of dots, so the dust thins out with speed. Wet air holds none.
      u.uAmt.value.set(out * (1 - .6 * dark), out * (1 - dark) * (1 - rain) * (1 - .7 * wet) * (1 - .85 * smooth(speed, 7, 24)), 1 / (camera.projectionMatrix.elements[5] * ctx.renderer.domElement.height));
      mesh.visible = true; u.uSun.value.copy(sun.color).multiplyScalar(sun.intensity); u.uDir.value.copy(sun.position).normalize();
      const v = ctx.mods.vehicle?.state; if (v?.pos && v.quat) u.uCar.value.compose(v.pos, v.quat, one).invert();
      if ((look -= step) < 0) { look = .5; search(region); }
      // A still evening: one leaf in two seconds. In the bora three every second. Few in the rain and at night.
      if (trees && step > 0) { due = Math.min(3, due + step * (.3 + 2.7 * smooth(Math.hypot(wind.x, wind.z), 1, 15)) * Math.min(1, .4 + trees / 10) * (1 - .7 * rain) * (1 - .6 * dark)); while (due >= 1) { due--; drop(); } }
    } };
}
