// Rain streaks (all motion on the GPU, wrapped in a box around the camera), splashes on the ground, and the spray that tyres lift off a wet road. Nothing is drawn inside the car.
import * as THREE from 'three';
/** streaks in three depths (high and ultra): share of all streaks, size of the box round the camera, seen from..to (metres), half width of a drop as the lens shows it (near ones out of focus), strength. Length = the way of a drop in 1/60 s as the camera sees it */
export const RAIN = { share: [0.06, 0.34, 0.60], box: [[10, 8, 10], [24, 14, 24], [60, 26, 60]], near: [[0.9, 1.9], [2.5, 4.5], [8, 12]], far: [[5.0, 3.4], [12, 8.5], [30, 19]], half: [0.0036, 0.0016, 0.0014], a: [0.26, 0.75, 2.20], fall: 8.0, shutter: 1 / 60, longest: 0.50 };
export function createRain(ctx) {
  const { quality, shared, ground } = ctx, HQ = !!quality.post, N0 = { low: 3000, medium: 6000, high: 10000, ultra: 14000 }[quality.name] ?? 8000, N = HQ ? Math.round(N0 * 3) : N0, NS = Math.round(N0 / 9), group = new THREE.Group(); group.name = 'kiša'; group.visible = false;
  const u = { uTime: shared.uTime, uRain: shared.uRain, uVel: { value: new THREE.Vector3(0, -9, 0) }, uOff: { value: new THREE.Vector3() }, uRel: { value: new THREE.Vector3(0, -9, 0) }, uCar: { value: new THREE.Matrix4() }, uCarOn: { value: 0 }, uLight: { value: new THREE.Color() }, uNight: shared.uNight, /** headlights: strength */ uHead: { value: 0 }, /** the lamp map of env/ambient.js, linked with the first step */ ujSky: { value: null }, ujMap: { value: new THREE.Vector4() }, ujGi: { value: new THREE.Vector4() }, ujReg: { value: new THREE.Vector4() }, uPx: { value: 0.001 } };
  const CAR = `uniform mat4 uCar; uniform float uCarOn; bool inCar( vec3 p ) { vec3 c = abs( ( uCar * vec4( p, 1.0 ) ).xyz - vec3( 0.0, 0.8, 0.0 ) ); return uCarOn > 0.5 && c.x < 1.25 && c.y < 1.25 && c.z < 2.5; }`;
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const s = new Float32Array(N * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = N;
  const mat = new THREE.ShaderMaterial({ name: 'kiša', uniforms: u, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    vertexShader: HQ ? `attribute vec4 aS; uniform vec3 uOff, uRel; uniform float uRain, uPx, uHead; varying vec3 vA, vW, vH; ${CAR}
      void main(){ int id = gl_InstanceID; bool n = id < ${Math.round(N * RAIN.share[0])}, m = !n && id < ${Math.round(N * (RAIN.share[0] + RAIN.share[1]))};
        #define L3( a, b, c ) ( n ? a : m ? b : c )
        vec3 B = L3( ${RAIN.box.map(b => `vec3( ${b.map(x => x.toFixed(1)).join(', ')} )`).join(', ')} ); vec4 F = L3( ${[0, 1, 2].map(i => `vec4( ${[...RAIN.near[i], ...RAIN.far[i]].map(x => x.toFixed(1)).join(', ')} )`).join(', ')} ); vec2 K = L3( ${[0, 1, 2].map(i => `vec2( ${RAIN.half[i].toFixed(4)}, ${RAIN.a[i].toFixed(3)} )`).join(', ')} );
        vec3 p = mod( aS.xyz * B + uOff * ( 0.85 + 0.3 * aS.w ) - cameraPosition, B ) - B * 0.5 + cameraPosition, V = p - cameraPosition; float d = length( V ), sp = length( uRel ), len = min( sp * ${RAIN.shutter.toFixed(5)}, ${RAIN.longest.toFixed(2)} ) * ( 0.75 + 0.5 * fract( aS.w * 7.0 ) ), wd = max( K.x, d * uPx * 0.6 );
        float a = K.y * smoothstep( F.x, F.y, d ) * smoothstep( F.z, F.w, d ) * K.x / wd * clamp( 0.24 / len, 0.55, 1.0 ) * ( 0.5 + fract( aS.w * 13.0 ) ); // the same water over a longer way is fainter
        vec3 dir = uRel / max( sp, 0.01 ), q = p + normalize( cross( dir, V ) ) * wd * position.x - dir * len * position.y; vA = vec3( position.y, a, position.x ); vW = p; vH = vec3( 0.0 );
        if ( uHead > 0.0 ) { vec3 C = ( uCar * vec4( p, 1.0 ) ).xyz; float z = -C.z - 2.0; vH = vec3( 1.0, 0.95, 0.85 ) * uHead * smoothstep( 0.0, 0.6, z ) * smoothstep( 0.55 * z + 0.9, 0.2 * z + 0.4, abs( C.x ) ) * smoothstep( 1.4 + 0.1 * z, 0.7, C.y ) * 1.2 / ( 1.0 + 0.10 * z * z ); }
        gl_Position = projectionMatrix * viewMatrix * vec4( q, 1.0 ); if ( aS.w > uRain || a < 0.002 || ( ( n || m ) && ( inCar( p ) || inCar( q ) ) ) ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); }` : `attribute vec4 aS; uniform vec3 uOff, uRel; uniform float uRain, uPx; varying vec3 vA; ${CAR}
      void main(){ const vec3 B = vec3( 24.0, 14.0, 24.0 ); vec3 p = mod( aS.xyz * B + uOff * ( 0.85 + 0.3 * aS.w ) - cameraPosition, B ) - B * 0.5 + cameraPosition;
        vec3 dir = normalize( uRel ), V = p - cameraPosition; float len = 0.022 * length( uRel ) * ( 0.7 + 0.6 * aS.w ), d = length( V ), px = d * uPx, wd = max( 0.0011, px * 0.55 ); vec3 side = normalize( cross( dir, V ) ) * wd;
        vec3 q = p + side * position.x - dir * len * position.y; vA = vec3( position.y, smoothstep( 1.2, 4.0, d ) * smoothstep( 12.0, 7.0, d ) * min( 1.0, 0.0011 / wd * 2.6 ), position.x );
        gl_Position = projectionMatrix * viewMatrix * vec4( q, 1.0 ); if ( aS.w > uRain || inCar( p ) || inCar( q ) || inCar( mix( p, q, 0.5 ) ) ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); }`,
    fragmentShader: HQ ? `precision highp sampler2DArray; uniform sampler2DArray ujSky; uniform vec4 ujMap, ujGi${quality.phone ? '' : ', ujReg'}; uniform vec3 uLight; uniform float uNight; varying vec3 vA, vW, vH; void main(){
      // a drop shows the sky upside down: before a bright sky it is hardly seen, before a dark house it is. At night only lamps make it visible, up to the height of the lamp
      vec3 c = max( uLight - 0.02 - 0.09 * uNight, 0.0 ) * 0.78 + vH; if ( ujGi.z > 0.002 ) { vec2 g = ( vW.xz - ujMap.xy ) * ujMap.zw; ${quality.phone ? 'vec4 l = textureLod( ujSky, vec3( g, 1.0 ), 0.0 ); float h = vW.y - textureLod( ujSky, vec3( g, 0.0 ), 0.0 ).z, top' : 'vec4 l = vec4( 0.0 ); float h = 0.0; if ( max( abs( g.x - 0.5 ), abs( g.y - 0.5 ) ) < 0.5 ) { l = textureLod( ujSky, vec3( g, 1.0 ), 0.0 ); h = vW.y - textureLod( ujSky, vec3( g, 0.0 ), 0.0 ).z; } else if ( ujReg.z > 0.0 ) { g = ( vW.xz - ujReg.xy ) * ujReg.zw; l = textureLod( ujSky, vec3( g, 4.0 ), 0.0 ); vec4 b = textureLod( ujSky, vec3( g, 5.0 ), 0.0 ); h = vW.y - b.z / max( b.w, 1e-3 ); } /* outside the centre: lamps.js */ float top'} = max( l.a, 2.5 ); c += l.rgb * ujGi.z * 0.14 * smoothstep( top + 0.8, top - 0.6, h ); }
      float s = 1.0 - vA.z * vA.z; gl_FragColor = vec4( c, vA.y * sin( vA.x * 3.14159 ) * s * s );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` : `uniform vec3 uLight; varying vec3 vA; void main(){ gl_FragColor = vec4( uLight, 0.42 * vA.y * sin( vA.x * 3.14159 ) * ( 1.0 - vA.z * vA.z ) ); // soft at both ends and both sides
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const streaks = new THREE.Mesh(g, mat); streaks.frustumCulled = false; streaks.renderOrder = 20; group.add(streaks);
  // splashes: rings on the film of water, respawned on the real ground height
  const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', g.attributes.position); sg.setIndex(g.index); const sp = new THREE.InstancedBufferAttribute(new Float32Array(NS * 4), 4).setUsage(THREE.DynamicDrawUsage); sg.setAttribute('aP', sp); sg.instanceCount = NS;
  const sm = new THREE.ShaderMaterial({ name: 'kapi', uniforms: u, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aP; uniform float uTime; varying vec4 vA; ${CAR} void main(){ float t = clamp( ( uTime - aP.w ) / 0.42, 0.0, 1.0 ), h = fract( aP.x * 7.31 + aP.z * 3.17 ), z = ( 0.008 + 0.038 * sqrt( t ) ) * ( 0.6 + 0.8 * h ); vec3 p = aP.xyz + vec3( position.x * z, 0.004, ( position.y * 2.0 - 1.0 ) * z ); vA = vec4( position.x, position.y * 2.0 - 1.0, 1.0 - t, smoothstep( 11.0, 5.0, distance( cameraPosition, p ) ) ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); if ( t >= 1.0 || inCar( aP.xyz ) ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); }`,
    fragmentShader: `uniform vec3 uLight; varying vec4 vA; void main(){ float r = length( vA.xy ), a = smoothstep( 0.24, 0.0, abs( r - 0.76 ) ) * ( 0.65 + 0.35 * vA.y ) + smoothstep( 0.3, 0.0, r ) * smoothstep( 0.75, 1.0, vA.z ) * 1.6; gl_FragColor = vec4( uLight, a * vA.z * vA.w * 0.17 ); // a ring that runs outwards on the water film, a bright drop at the start
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const splash = new THREE.Mesh(sg, sm); splash.frustumCulled = false; splash.renderOrder = 19; group.add(splash);
  // spray: soft puffs thrown up behind the rear wheels, dragged along by the car's wake; also there on a wet road after the rain
  const NP = { low: 40, medium: 70, high: 110, ultra: 150 }[quality.name] ?? 90, pg = new THREE.InstancedBufferGeometry(), pa = new THREE.InstancedBufferAttribute(new Float32Array(NP * 4).fill(-99), 4).setUsage(THREE.DynamicDrawUsage), pv = new THREE.InstancedBufferAttribute(new Float32Array(NP * 4), 4).setUsage(THREE.DynamicDrawUsage); pg.setAttribute('position', g.attributes.position); pg.setIndex(g.index); pg.setAttribute('aP', pa); pg.setAttribute('aV', pv); pg.instanceCount = NP;
  const spray = new THREE.Mesh(pg, new THREE.ShaderMaterial({ name: 'vodena prašina', uniforms: u, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aP, aV; uniform float uTime; varying vec3 vA; void main(){ float t = ( uTime - aP.w ) / 0.95; vec3 p = aP.xyz + aV.xyz * ( 1.0 - exp( -2.2 * t ) ) * 0.45; p.y -= 0.5 * t * t; float s = 0.14 + 1.15 * max( t, 0.0 ); vec4 m = viewMatrix * vec4( p, 1.0 ); m.xy += vec2( position.x, position.y * 2.0 - 0.7 ) * s * vec2( 0.62, 0.5 );
      vA = vec3( position.x, position.y * 2.0 - 1.0, aV.w * smoothstep( 0.0, 0.08, t ) * ( 1.0 - t ) * ( 1.0 - t ) * smoothstep( 0.6, 2.0, -m.z ) ); gl_Position = projectionMatrix * m; if ( t < 0.0 || t >= 1.0 ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); }`,
    fragmentShader: `uniform vec3 uLight; varying vec3 vA; void main(){ float r = dot( vA.xy, vA.xy ), a = max( 0.0, 1.0 - r ); gl_FragColor = vec4( uLight * 0.8, a * a * vA.z );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })); spray.name = 'vodena prašina'; spray.frustumCulled = false; spray.renderOrder = 18; spray.visible = false;
  let ph = 0, pacc = 0, pvis = 0; const w0 = new THREE.Vector3();
  const puff = (dt, covered) => { if (ctx.quality.post) return; /* the plume comes from vehicle/fx.js, lit and with the wind */ const v = ctx.mods.vehicle?.state, k = covered || !v?.pos || !v.quat || v.flying ? 0 : Math.min(1, Math.max(0, (Math.abs(v.speed) - 6) / 22)) * Math.min(1, shared.uWet.value * 1.4); pvis = k > 0.01 ? 1.2 : pvis - dt; spray.visible = pvis > 0; if (k <= 0.01) return;
    pacc = Math.min(8, pacc + dt * NP * 0.95); while (pacc >= 1) { pacc--; const W = v.wheels?.[2 + (ph & 1)], o = ph * 4; ph = (ph + 1) % NP; w0.set((W?.x ?? (ph & 1 ? 0.7 : -0.7)) + (Math.random() - 0.5) * 0.25, 0.12, (W?.z ?? 1.3) + 0.35).applyQuaternion(v.quat).add(v.pos); pa.array[o] = w0.x; pa.array[o + 1] = w0.y; pa.array[o + 2] = w0.z; pa.array[o + 3] = shared.uTime.value - Math.random() * dt; pv.array[o] = v.vel.x * 0.45 + (Math.random() - 0.5) * 2.2; pv.array[o + 1] = (1.2 + Math.random() * 1.6) * (0.5 + 0.5 * k); pv.array[o + 2] = v.vel.z * 0.45 + (Math.random() - 0.5) * 2.2; pv.array[o + 3] = 0.17 * k * (0.5 + Math.random()); } pa.needsUpdate = pv.needsUpdate = true; };
  let head = 0, acc = 0; const last = new THREE.Vector3(), camV = new THREE.Vector3(), tmp = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), q = new THREE.Quaternion(), out = {};
  return { group, u, spray,
    update(dt, wind, covered) {
      puff(dt, covered);
      const r = shared.uRain.value, cam = ctx.camera.position; group.visible = r > 0.02 && !covered; if (!group.visible) { last.copy(cam); return; }
      u.uPx.value = 2 / (ctx.camera.projectionMatrix.elements[5] * ctx.renderer.domElement.height); u.uVel.value.set(wind.x * 0.75, -RAIN.fall, wind.z * 0.75); u.uOff.value.addScaledVector(u.uVel.value, dt); if (dt > 0) tmp.copy(cam).sub(last).divideScalar(dt); if (tmp.lengthSq() > 3600) tmp.set(0, 0, 0); camV.lerp(tmp, Math.min(1, dt * 8)); last.copy(cam); u.uRel.value.copy(u.uVel.value).sub(camV);
      const v = ctx.mods.vehicle?.state; u.uCarOn.value = v?.pos ? 1 : 0; if (HQ) { const A = ctx.mods.environment?.ambient?.u; if (!u.ujSky.value && A) { u.ujSky.value = A.ujSky.value; u.ujMap.value = A.ujMap.value; u.ujGi.value = A.ujGi.value; if (A.ujReg) u.ujReg.value = A.ujReg.value; } u.uHead.value = v?.headlights ? shared.uNight.value / Math.max(0.2, ctx.renderer.toneMappingExposure || 1) : 0; } if (v?.pos) { if (v.quat) q.copy(v.quat); else q.identity(); u.uCar.value.compose(v.pos, q, one).invert(); }
      acc = Math.min(NS, acc + dt * NS * 4.2 * r); const a = sp.array, t = shared.uTime.value, f = ctx.camera.matrixWorld.elements; let ch = false;
      while (acc >= 1) { acc--; const d = 1.6 + 9.5 * Math.sqrt(Math.random()), an = Math.atan2(-f[8], -f[10]) + (Math.random() - 0.5) * 2.4, x = cam.x + Math.sin(an) * d, z = cam.z + Math.cos(an) * d; ground.sample(x, z, cam.y + 1, out); const o = head * 4; head = (head + 1) % NS; if (out.surface === 'paved' && !ground.surfaceAt(x, z)) continue; a[o] = x; a[o + 1] = out.water ? 0.01 : out.y + 0.01; a[o + 2] = z; a[o + 3] = t; ch = true; }
      if (ch) sp.needsUpdate = true;
    } };
}
