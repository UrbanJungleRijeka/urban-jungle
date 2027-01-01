// Motion blur per pixel: where was this point of the world in the picture one shutter time ago? Depth and the two camera poses answer that, for the player's car with the pose of the car itself.
// So the road streams, facades smear sideways, and the car the camera follows stays sharp. Colours are never taken from the car for the street around it: no halo.
import * as THREE from 'three';
import { PIPE } from '../../vehicle/flame.js';
import { Effect, EffectAttribute, BlendFunction } from 'postprocessing';
const { clamp, smoothstep } = THREE.MathUtils, HX = 0.99, HY = 0.80, HZ = 2.16, CY = 0.78; // half size of the box round the car, and its middle

/** exhaust flame, 0..1, set by vehicle/fx.js: where it burns, the picture behind it is blurred as little as the car */ export const FLAME = { k: 0 };
const NIGHT_WET = { value: 0 }; // how wet the road is, from speedSense
const CAR = /* glsl */`bool car( vec4 c ) { c = uToCar * c; vec3 q = c.xyz / c.w, p = abs( q ); // the floor of the box is the sill, not the road: only the tyres reach down, or a sharp rectangle of asphalt travels along under the car
        float low = p.x > 0.5 && p.z > 0.9 && p.z < 1.7 ? 0.05 : 0.17, wide = q.z > -0.82 && q.z < -0.48 && q.y > 0.86 && q.y < 1.18 ? 1.08 : ${HX.toFixed(2)}; /* the door mirrors stand out of the box */ return p.x < wide && q.y > low && q.y < ${(CY + HY).toFixed(2)} && p.z < ${HZ.toFixed(2)}; }`;
export class MotionBlur extends Effect {
  constructor(taps) {
    taps = { 8: 6, 12: 12 }[taps] ?? taps; // the half-size copy fills the gaps between the samples, so fewer do; that pays for the copy
    super('MotionBlur', /* glsl */`
      uniform sampler2D uSoft; uniform mat4 uRe, uReCar, uToCar; uniform float uK, uKCar, uMax, uStreak, uVeil, uFl; uniform vec4 uFlA, uFlB; uniform vec4 uBox;
      ${CAR}
      float flameMask(vec2 uv, vec4 axis) {
        vec2 w = (uv - axis.xy) * vec2(aspect, 1.), e = axis.zw * vec2(aspect, 1.);
        float h = clamp(dot(w, e) / max(dot(e, e), 1e-6), 0., 1.), r = length(e) * .35 + .012;
        return 1. - smoothstep(.8*r, 1.6*r, length(w - e*h));
      }
      bool inBox( vec2 q ) { return q.x > uBox.x && q.y > uBox.y && q.x < uBox.z && q.y < uBox.w; }
      vec4 clip( vec2 q ) { return vec4( q * 2.0 - 1.0, textureLod( depthBuffer, q, 0.0 ).r * 2.0 - 1.0, 1.0 ); }
      void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) {
        outputColor = inputColor; vec4 C = vec4( uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0 ); bool own = inBox( uv ) && car( C ); float k = own ? uKCar : uK; if ( k <= 0.0 ) return;
        if ( !own && uFl > 0.0 ) k *= 1. - uFl * max(flameMask(uv, uFlA), flameMask(uv, uFlB));
        if ( !own && uVeil > 0.0 ) { vec2 w = ( uv - vec2( ( uBox.x + uBox.z ) * 0.5, uBox.y ) ) / vec2( ( uBox.z - uBox.x ) * 0.95 + 0.001, ( uBox.w - uBox.y ) * 0.75 + 0.001 ); k *= 1.0 - uVeil * smoothstep( 1.0, 0.25, length( w ) ); } // spray flies along with the car, but the depth here is that of the road behind it: less blur where it hangs
        if ( !own ) for ( int i = 0; i < 4; i ++ ) { // something nearer right beside this pixel sweeps over it: take its speed, so that posts and crowns get soft outlines
          vec2 q = uv + ( vec2( i & 1, i >> 1 ) - 0.5 ) * vec2( 0.016 / aspect, 0.016 ); vec4 c = clip( q ); if ( c.z < C.z - 0.00002 && !( inBox( q ) && car( c ) ) ) C = vec4( C.xy, c.z, 1.0 ); }
        vec4 p = own ? uReCar * C : uRe * C; float cutW = p.w < 0.3 ? 0.7 / ( 1.0 - p.w ) : 1.0; p = mix( C, p, cutW ); vec2 v = ( uv - ( p.xy / p.w * 0.5 + 0.5 ) ) * k / cutW; /* p.w: how far away the point was one picture ago, against now. Road that lay behind a fast camera then: the way back is cut short in front of the lens and counted up again, or a sharp strip stays at the bottom */ float l = length( v * vec2( aspect, 1.0 ) ); if ( l * resolution.y < 0.8 ) return; v *= min( 1.0, uMax / l );
        float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), gap = min( l, uMax ) * resolution.y / ${taps}.0, soft = own ? 0.0 : smoothstep( 0.5, 1.3, gap ), lod = max( log2( max( gap, 1.0 ) * 0.9 ) - 1.1, 0.0 ), w = mix( 1.0, 0.3, soft ); vec3 s = inputColor.rgb * w; j = mix( j, 0.5 + ( j - 0.5 ) * 0.3, soft ); // the pixels shift their samples only a little against each other: a wide shift was seen as rows of dots in bright areas
        // samples several pixels apart left a screen of dots: they read the half-size copy, as coarse as the gap between them. The car is cut out of that copy (alpha), so it never bleeds into the street
        for ( int i = 0; i < ${taps}; i ++ ) { vec2 q = uv + v * ( ( float( i ) + j ) / ${taps}.0 - 0.5 ); if ( q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ) continue; vec4 t = vec4( 0.0 );
          if ( soft < 1.0 && ( own || !( inBox( q ) && car( clip( q ) ) ) ) ) t = vec4( textureLod( inputBuffer, q, 0.0 ).rgb, 1.0 ); if ( soft > 0.0 ) t = mix( t, textureLod( uSoft, q, lod ), soft );
          float g = 1.0 + uStreak * min( dot( t.rgb, vec3( 0.3, 0.5, 0.2 ) ) / max( t.a, 0.01 ), 6.0 ); s += t.rgb * g; w += t.a * g; } // lights draw longer lines on boost
        outputColor.rgb = s / w; }`,
    { attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION, blendFunction: BlendFunction.SRC, uniforms: new Map([['uSoft', new THREE.Uniform(null)], ['uRe', new THREE.Uniform(new THREE.Matrix4())], ['uReCar', new THREE.Uniform(new THREE.Matrix4())], ['uToCar', new THREE.Uniform(new THREE.Matrix4())], ['uK', new THREE.Uniform(0)], ['uKCar', new THREE.Uniform(0)], ['uMax', new THREE.Uniform(0.08)], ['uStreak', new THREE.Uniform(0)], ['uVeil', new THREE.Uniform(0)], ['uFl', new THREE.Uniform(0)], ['uFlA', new THREE.Uniform(new THREE.Vector4())], ['uFlB', new THREE.Uniform(new THREE.Vector4())], ['uBox', new THREE.Uniform(new THREE.Vector4())]]) });
    const M = () => new THREE.Matrix4(); this.vp = M(); this.vpWas = M(); this.inv = M(); this.car = M(); this.carWas = M(); this.carInv = M(); this.t = M(); this.pos = new THREE.Vector3(1e9, 0, 0); this.dir = new THREE.Vector3(); this.p = new THREE.Vector3(); this.d = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1); this.fresh = false; this.c = new THREE.Vector4();
    this.soft = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); this.soft.texture.name = 'brzina pola'; this.uniforms.get('uSoft').value = this.soft.texture; const U = this.uniforms;
    this.halve = new THREE.ShaderMaterial({ name: 'brzina pola', depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: null }, d: { value: null }, uToCar: U.get('uToCar'), uBox: U.get('uBox') }, vertexShader: 'void main(){ gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: `uniform sampler2D t; uniform highp sampler2D d; uniform mat4 uToCar; uniform vec4 uBox; ${CAR}
        void main(){ ivec2 k0 = ivec2( gl_FragCoord.xy ) * 2, n = textureSize( t, 0 ); vec2 m = gl_FragCoord.xy * 2.0 / vec2( n ), e = 2.0 / vec2( n ); if ( m.x < uBox.x - e.x || m.y < uBox.y - e.y || m.x > uBox.z + e.x || m.y > uBox.w + e.y ) { gl_FragColor = vec4( min( textureLod( t, m, 0.0 ).rgb, vec3( 60.0 ) ), 1.0 ); return; } vec4 s = vec4( 0.0 ); for ( int i = 0; i < 4; i ++ ) { ivec2 k = min( k0 + ivec2( i & 1, i >> 1 ), n - 1 ); vec2 q = ( vec2( k ) + 0.5 ) / vec2( n );
          if ( q.x > uBox.x && q.y > uBox.y && q.x < uBox.z && q.y < uBox.w && car( vec4( q * 2.0 - 1.0, texelFetch( d, k, 0 ).r * 2.0 - 1.0, 1.0 ) ) ) continue; s += vec4( min( texelFetch( t, k, 0 ).rgb, vec3( 60.0 ) ), 1.0 ); } gl_FragColor = s * 0.25; }` });
    this.quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), this.halve); this.quad.frustumCulled = false; this.eye = new THREE.Camera();
  }
  initialize(renderer) { renderer.compile(this.quad, this.eye); }
  setSize(w, h) { this.soft.setSize(Math.max(4, w >> 1), Math.max(4, h >> 1)); }
  setDepthTexture(t) { this.halve.uniforms.d.value = t; }
  /** right before the blur: the half-size copy with its smaller levels, without the car */
  update(renderer, input) { const was = renderer.getRenderTarget(); this.halve.uniforms.t.value = input.texture; renderer.setRenderTarget(this.soft); renderer.render(this.quad, this.eye); renderer.setRenderTarget(was); }
  /** shutter: seconds of exposure. Returns true when there is something to blur */
  feed(camera, st, shutter, max, streak, dt, wet = NIGHT_WET.value) {
    const U = this.uniforms, set = (k, v) => { U.get(k).value = v; }; this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.p.setFromMatrixPosition(camera.matrixWorld); this.d.set(0, 0, -1).transformDirection(camera.matrixWorld); if (st?.pos && st.quat) this.car.compose(st.pos, st.quat, this.one); else this.car.identity();
    const cut = !this.fresh || !(dt > 0) || this.p.distanceTo(this.pos) > 2 + 110 * dt || this.d.dot(this.dir) < 0.94, on = !cut && shutter > 0.0002;
    if (on) {
      this.inv.copy(this.vp).invert(); this.carInv.copy(this.car).invert(); this.t.multiplyMatrices(this.carInv, this.inv); U.get('uToCar').value.copy(this.t); U.get('uRe').value.multiplyMatrices(this.vpWas, this.inv); U.get('uReCar').value.multiplyMatrices(this.vpWas, this.carWas).multiply(this.t);
      const k = shutter / Math.max(dt, 1 / 240); set('uK', k); set('uKCar', k * 0.35); set('uMax', max); set('uStreak', streak); set('uVeil', 0.75 * clamp(wet * 1.4 - 0.2, 0, 1)); const b = U.get('uBox').value.set(9, 9, -9, -9); // the car's place on the screen
      let flame = st?.pos ? FLAME.k * 0.9 : 0;
      for (let side = -1; side <= 1 && flame > 0; side += 2) {
        const axis = U.get(side < 0 ? 'uFlA' : 'uFlB').value;
        for (let i = 0; i < 2; i++) {
          const c = this.c.set(side * PIPE.x, PIPE.y, PIPE.z + i * 0.7, 1).applyMatrix4(this.car).applyMatrix4(this.vp);
          if (c.w < 0.3) { flame = 0; break; }
          const x = c.x / c.w * 0.5 + 0.5, y = c.y / c.w * 0.5 + 0.5;
          if (i) { axis.z = x - axis.x; axis.w = y - axis.y; }
          else { axis.x = x; axis.y = y; }
        }
      }
      set('uFl', flame);
      if (st?.pos) for (let i = 0; i < 8; i++) { const c = this.c.set(i & 1 ? 1.08 : -1.08, CY + (i & 2 ? HY : -HY), i & 4 ? HZ : -HZ, 1).applyMatrix4(this.car).applyMatrix4(this.vp); if (c.w < 0.05) { b.set(0, 0, 1, 1); break; } const x = c.x / c.w * 0.5 + 0.5, y = c.y / c.w * 0.5 + 0.5; b.x = Math.min(b.x, x); b.y = Math.min(b.y, y); b.z = Math.max(b.z, x); b.w = Math.max(b.w, y); }
    }
    this.vpWas.copy(this.vp); this.carWas.copy(this.car); this.pos.copy(this.p); this.dir.copy(this.d); this.fresh = true; return on;
  }
}

/** Low quality has no chain of full-screen passes, so no motion blur: here a ring over the outer part of the finished picture is smeared away from the point the car drives to, from about 100 km/h.
 *  Seven samples, only where the ring lies; the middle and the car stay as drawn. Drawn last, from a copy of the picture made at that moment. */
export function edgeBlur(ctx) {
  const { renderer, scene, camera } = ctx, sense = speedSense(ctx), N = 40, pos = [], idx = []; for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2; pos.push(Math.cos(a), Math.sin(a), 0, Math.cos(a), Math.sin(a), 1); if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const u = { t: { value: null }, uC: { value: new THREE.Vector2(0.5, 0.5) }, uK: { value: 0 }, uBox: { value: new THREE.Vector4() } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'brzina', uniforms: u, transparent: true, blending: THREE.NoBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'uniform vec2 uC; uniform float uK; varying vec2 vUv; void main(){ vUv = uC + position.xy * mix( 0.30, 1.6, position.z ); gl_Position = uK > 0.0 ? vec4( vUv * 2.0 - 1.0, 0.0, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 ); }',
    fragmentShader: `uniform sampler2D t; uniform vec2 uC; uniform float uK; uniform vec4 uBox; varying vec2 vUv;
      void main(){ vec2 d = vUv - uC, o = max( max( uBox.xy - vUv, vUv - uBox.zw ), 0.0 ); float k = uK * smoothstep( 0.30, 0.62, length( d ) ) * smoothstep( 0.0, 0.09, length( o ) ); d *= k; float lod = max( log2( max( length( d * vec2( textureSize( t, 0 ) ) ) / 7.0, 1.0 ) ) - 0.35, 0.0 ), j = 0.5 + ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) * 0.3; vec3 c = vec3( 0.0 ); // taps that lie further apart read a coarser level: nothing thin falls between them, no screen of dots
        for ( int i = 0; i < 7; i ++ ) c += textureLod( t, vUv - d * ( float( i ) + j ) / 7.0, lod ).rgb; gl_FragColor = vec4( c / 7.0, 1.0 ); }` }));
  m.name = 'brzina'; m.frustumCulled = false; m.renderOrder = 1e6; m.visible = false; scene.add(m); const size = new THREE.Vector2(), v4 = new THREE.Vector4(); let tex = null, want = 0;
  m.onBeforeRender = (r, s, cam) => { if (cam !== camera || r.getRenderTarget()) { u.uK.value = 0; return; } r.getDrawingBufferSize(size); if (!tex || tex.image.width !== size.x || tex.image.height !== size.y) { tex?.dispose(); tex = new THREE.FramebufferTexture(size.x, size.y); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; u.t.value = tex; } r.copyFramebufferToTexture(tex); { const gl = r.getContext(); r.state.bindTexture(gl.TEXTURE_2D, r.properties.get(tex).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D); r.state.unbindTexture(); } u.uK.value = want; };
  return { mesh: m, u, /** strength of the blur now; phones draw it in their own chain (post_lite.js) */ get want() { return want; }, update(dt) {
    const v = ctx.mods.vehicle?.state, mode = ctx.mods.cameras?.mode, s = sense.update(dt); want = 0; if (v?.pos && v.quat && !v.flying && dt > 0 && (mode === 'chase' || mode === 'far') && !ctx.state.paused) want = s.wish * ((s.mild ? 0.09 : 0.17) * smoothstep(Math.abs(v.speed), 25, 48) + 0.07 * s.b); m.visible = want > 0.004; if (!m.visible) return;
    const at = (x, y, z, w) => { v4.set(x, y, z, w).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix); return v4.w > 0.05; }, C = u.uC.value, b = u.uBox.value; if (at(v.vel.x, 0, v.vel.z, 0)) C.set(clamp(v4.x / v4.w * 0.5 + 0.5, 0.25, 0.75), clamp(v4.y / v4.w * 0.5 + 0.5, 0.35, 0.75)); else C.set(0.5, 0.55);
    b.set(9, 9, -9, -9); for (let i = 0; i < 8; i++) { v4.set(i & 1 ? HX : -HX, i & 2 ? CY + HY : 0, i & 4 ? HZ : -HZ, 0); P.set(v4.x, v4.y, v4.z).applyQuaternion(v.quat).add(v.pos); if (!at(P.x, P.y, P.z, 1)) { b.set(0, 0, 1, 1); break; } const x = v4.x / v4.w * 0.5 + 0.5, y = v4.y / v4.w * 0.5 + 0.5; b.x = Math.min(b.x, x); b.y = Math.min(b.y, y); b.z = Math.max(b.z, x); b.w = Math.max(b.w, y); }
  } };
}
const P = new THREE.Vector3();

/** angle between where the car points and where it moves, radians, + = moving to the right of the nose */
export const slideOf = v => v && v.speed > 4 ? Math.atan2(Math.sin(Math.atan2(v.vel.x, -v.vel.z) - v.heading * Math.PI / 180), Math.cos(Math.atan2(v.vel.x, -v.vel.z) - v.heading * Math.PI / 180)) : 0;
/** strength of boost 0..1 as applied right now, wherever it is known */
export const boostOf = ctx => clamp(Math.max(+ctx.arcade?.boost || 0, +ctx.mods.vehicle?.state?.boost || 0), 0, 1);
export const blurWish = S => { const m = S.motionBlur; return S.reducedMotion === true || m === false ? 0 : m === true || m === undefined || m === null ? 1 : clamp(+m || 0, 0, 1); };

/** What blur and lens know about speed, smoothed: s = 0..1 over 30 to 160 km/h, a = acceleration, b = boost, kick = a hit, mild = the realistic car: blur by speed only. From ctx.arcade (docs/ARCADE.md, section 10) in a session, from the car itself in free roam. */
export function speedSense(ctx) {
  const o = { v: 0, s: 0, a: 0, b: 0, kick: 0, wish: 1, mild: false, update(dt) {
    const v = ctx.mods.vehicle?.state, A = ctx.arcade, k = r => 1 - Math.exp(-dt * r), sp = Math.abs(v?.speed ?? 0), b = boostOf(ctx);
    NIGHT_WET.value = ctx.shared?.uWet?.value ?? 0; o.v = sp; o.mild = v?.profile === 'real'; o.s = smoothstep(sp, 8, 44); o.a += (Math.max(+A?.accel || 0, clamp(((v?.gLon ?? 0) - 0.12) / 0.6, 0, 1)) * smoothstep(sp, 5, 16) - o.a) * k(5); o.b += (b - o.b) * k(b > o.b ? 14 : 5); if (o.b < 0.002) o.b = 0; o.kick = clamp(+A?.kick || 0, 0, 1); o.wish = blurWish(ctx.settings); return o; } };
  return o;
}
