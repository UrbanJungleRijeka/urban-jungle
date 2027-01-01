// Post chain (HDR half float): scene -> ambient occlusion -> [wet mirror, env/wetmirror.js] -> [motion blur, env/speed.js] -> bloom + lens drops + tone curve + grade -> SMAA -> finish (sharpen, grain, dither; fringing in photo mode).
// Tone mapping happens exactly once: in the grade below, or in the renderer when quality.post is off. Both use env/tone.js with the exposure set by environment.js.
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, Effect, EffectAttribute, BlendFunction, BloomEffect, SMAAEffect, SMAAPreset, EdgeDetectionMode } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { TONE, TOE, installTone } from './env/tone.js';
import { WetMirror } from './env/wetmirror.js';
// Two savings in the ambient occlusion (n8ao). false: the way of v39.
const AO_DIRECT = true; // write straight into the next picture. n8ao fills a buffer of its own and copies it; the depth it reads is a separate map, so nothing is read and written at once. Same picture
const AO_FOUR = true; // from half to full size with the 4 nearest cells instead of 9
import { Wake } from './env/puddles.js';
import { MotionBlur, speedSense } from './env/speed.js';
import { SunOptics, Focus } from './env/optics.js';
import { PIPE } from '../vehicle/flame.js';

/** Safety net: one pixel that is no number, or endless, would turn the whole picture black through bloom. Tested by its bits, since compilers may drop isnan(). Read with texelFetch: a filter would hand it to its neighbours. */
const SAFE = `vec3 ujSafe( vec3 c ) { return any( equal( floatBitsToUint( c ) & uvec3( 0x7f800000u ), uvec3( 0x7f800000u ) ) ) ? vec3( 0.0 ) : clamp( c, 0.0, 2000.0 ); }`;
class Guard extends Effect { constructor() { super('Guard', `${SAFE}
  void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) { outputColor = vec4( ujSafe( texelFetch( inputBuffer, ivec2( gl_FragCoord.xy ), 0 ).rgb ), inputColor.a ); }`, { blendFunction: BlendFunction.SRC }); } }
/** the look of the game, for the big chain and for phones (post_lite.js): lens shade, exposure, colours of light and shade, tone curve */
const LOOK = /* glsl */`uniform float uExposure, uNight, uRainy, uFlat, uDull, uPush;
      ${TONE}
      vec3 ujLook( vec3 inColor, vec2 uv, float wide ) {
        vec3 c = max( inColor, 0.0 ); vec2 q = uv - 0.5; q.x *= mix( 1.0, wide, 0.55 ); float v = dot( q, q );
        c *= 1.0 - 0.39 * smoothstep( 0.06, 0.87, v ) - uPush * smoothstep( 0.10, 0.62, v );
        c *= uExposure;
        const vec3 Y = vec3(0.2126, 0.7152, 0.0722);
        float ev = dot(c, Y);
        // Keep saturated paint and illuminated signs out of the blue shadow grade. Under a closed cloud there is no blue sky to colour the shade: uDull takes most of it back.
        float neutral = 1.0 - smoothstep(0.3, 0.95, (max(max(c.r,c.b),c.g)-min(min(c.r,c.b),c.g)) / max(ev,0.001));
        float shade = 1.0 - smoothstep(0.08, 0.48, ev);
        c *= mix(vec3(1.065, 1.012, 0.95), mix(vec3(0.78, 0.965, 1.15), vec3(0.93, 0.985, 1.045), uDull), shade * (0.32 + 0.68 * neutral));
        c *= mix(0.80, 1.10, smoothstep(0.015, 0.43, ev)) + 0.12 * uNight;
        c = ujTone(c);
        float l = dot(c,Y);
        // A soft black floor keeps the dark side of the car readable at night.
        c = max(mix(vec3(l), c, 1.035 - 0.10 * uFlat - 0.18 * smoothstep(0.62, 1.0, l)), 0.0);
        c += vec3(0.0012, 0.0025, 0.0045) * (1.0 - l) * (0.75 + 0.45 * uNight);
        return min( c, 1.0 );
      }`;
const DROP = `float dh( vec2 p ) { vec3 a = fract( vec3( p.xyx ) * 0.1031 ); a += dot( a, a.yzx + 33.33 ); return fract( ( a.x + a.y ) * a.z ); }
      vec2 drop( vec2 uv, float n, float s ) { vec2 p = vec2( uv.x * aspect, uv.y ) * n, i = floor( p ), f = fract( p ) - 0.5; float h = dh( i + s ), t = fract( h * 7.3 + uClock * ( 0.05 + 0.1 * h ) ); vec2 o = ( vec2( dh( i + s + 3.1 ), dh( i + s + 9.7 ) ) - 0.5 ) * 0.5; o.y -= t * t * 0.18; vec2 d = f - o; float r = 0.06 + 0.13 * fract( h * 31.0 ), k = smoothstep( r, r * 0.35, length( d ) ) * step( 1.0 - uRainy * 0.34, h ) * smoothstep( 1.0, 0.75, t ) * smoothstep( 0.0, 0.05, t ); return -d * k * 0.55; }`; // drops on the lens; needs aspect and uClock
class Grade extends Effect {
  constructor(drops) {
    super('Grade', /* glsl */`uniform float uClock;
      ${LOOK}
      void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) { outputColor = vec4( ujLook( inputColor.rgb, uv, aspect ), inputColor.a ); }
      ${drops ? `${DROP}
      void mainUv( inout vec2 uv ) { if ( uRainy > 0.01 ) uv = clamp( uv + drop( uv, 9.0, 0.0 ) + drop( uv, 17.0, 40.0 ) * 0.5, 0.001, 0.999 ); }` : ''}`,
    { blendFunction: BlendFunction.SRC, uniforms: new Map([['uExposure', new THREE.Uniform(1)], ['ujToe', TOE], ['uNight', new THREE.Uniform(0)], ['uRainy', new THREE.Uniform(0)], ['uFlat', new THREE.Uniform(0)], ['uDull', new THREE.Uniform(0)], ['uClock', new THREE.Uniform(0)], ['uPush', new THREE.Uniform(0)]]) });
  }
}
/** Lit air: a short march through the sun's shadow boxes at a quarter of the resolution. Low sun between houses and crowns draws shafts; seen against the sun the air glows. */
class Air extends Effect {
  constructor(env, camera, steps) {
    const csm = env.csm, n = csm.box.length;
    super('Air', `uniform sampler2D tAir; uniform float uOn; void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) { if ( uOn < 0.001 ) { outputColor = inputColor; return; } vec2 e = texelSize * 3.0; float z = min( -getViewZ( depth ), 170.0 ), w = 0.0; vec3 a = vec3( 0.0 );
      for ( int i = 0; i < 6; i ++ ) { float f = float( i ) * 2.4; vec4 s = textureLod( tAir, uv + e * vec2( cos( f ), sin( f ) ) * sqrt( ( float( i ) + 0.3 ) / 4.0 ), 0.0 ); float k = 1.0 / ( 0.03 + abs( s.a - z ) / z ); a += s.rgb * k; w += k; } // only from places as far away as this one: no glow on leaves in front
      outputColor = vec4( inputColor.rgb + a / w, inputColor.a ); }`,
      { attributes: EffectAttribute.DEPTH, blendFunction: BlendFunction.SRC, uniforms: new Map([['tAir', new THREE.Uniform(null)], ['uOn', new THREE.Uniform(0)]]) });
    this.env = env; this.cam = camera; this.rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false }); this.uniforms.get('tAir').value = this.rt.texture; const two = n > 2 ? 0.5 : 1;
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tDepth: { value: null }, tSh: { value: csm.map.depthTexture }, ujCsm: csm.u.ujCsm, uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Matrix4() }, uL: { value: env.sun.position }, uCol: { value: new THREE.Color() }, uY: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: `precision highp float; precision highp sampler2DShadow; varying vec2 vUv; uniform sampler2D tDepth; uniform sampler2DShadow tSh; uniform vec4 ujCsm[ ${n * 4} ]; uniform mat4 uInv, uCam; uniform vec3 uL, uCol; uniform float uY;
        float lit( vec3 W ) { for ( int i = 0; i < ${n}; i ++ ) { vec3 c = vec3( dot( ujCsm[ i * 4 ].xyz, W ) + ujCsm[ i * 4 ].w, dot( ujCsm[ i * 4 + 1 ].xyz, W ) + ujCsm[ i * 4 + 1 ].w, dot( ujCsm[ i * 4 + 2 ].xyz, W ) + ujCsm[ i * 4 + 2 ].w ); vec2 a = abs( c.xy - 0.5 ); if ( max( a.x, a.y ) < 0.49 ) return textureLod( tSh, vec3( ujCsm[ i * 4 + 3 ].xy + c.xy * vec2( 0.5, ${two.toFixed(1)} ), min( c.z, 0.9999 ) ), 0.0 ); } return 1.0; }
        void main(){ float z = texture2D( tDepth, vUv ).r; vec4 p = uInv * vec4( vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0 ); vec3 v = p.xyz / p.w; float D = min( length( v ), 170.0 ); vec3 r = normalize( ( uCam * vec4( v, 0.0 ) ).xyz ), o = uCam[ 3 ].xyz;
          float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), s = 0.0, s0 = 0.0, t0 = 0.0; for ( int i = 0; i < ${steps}; i ++ ) { float t1 = D * pow( ( float( i ) + 1.0 ) / ${steps}.0, 1.6 ), t = mix( t0, t1, j ); vec3 W = o + r * t; float a = ( t1 - t0 ) * exp( -max( W.y - uY, 0.0 ) / 40.0 ); s += lit( W ) * a; s0 += a; t0 = t1; }
          float mu = dot( r, uL ), ph = 0.45 * 0.4224 / pow( 1.5776 - 1.52 * mu, 1.5 ) + 0.09; s *= mix( 1.0, 0.1, smoothstep( 0.35, 1.0, s / max( s0, 0.01 ) ) ); // shafts live on contrast: air that is lit all the way (open harbour) only gets a breath of glow, for sky and haze already hold it. s0: the same ray without any shade, so it also counts when looking up
          gl_FragColor = vec4( uCol * s * min( ph, 1.3 ), min( -v.z, 170.0 ) ); }` });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
  }
  setDepthTexture(t) { this.mat.uniforms.tDepth.value = t; }
  setSize(w, h) { this.rt.setSize(Math.max(8, w >> 2), Math.max(8, h >> 2)); }
  update(renderer) {
    const e = this.env, y = e.sun.position.y, low = 1 - THREE.MathUtils.smoothstep(y, 0.1, 0.75), day = 1 - e.night, k = day * e.sun.intensity * (0.35 + 0.65 * low) * 0.0003 * (e.airOff ? 0 : 1) * (1 - 0.8 * (e.above ?? 0)); /* seen from high above there are no shafts, only a veil: most of it goes */ this.uniforms.get('uOn').value = k > 1e-5 ? 1 : 0; if (k <= 1e-5) return;
    const u = this.mat.uniforms; u.uCol.value.copy(e.sun.color).multiplyScalar(k * (1.12 + 0.72 * low)); u.uInv.value.copy(this.cam.projectionMatrixInverse); u.uCam.value.copy(this.cam.matrixWorld); u.uY.value = this.cam.position.y - 2;
    const t = renderer.getRenderTarget(), sa = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(this.rt); renderer.render(this.qs, this.qc); renderer.setRenderTarget(t); renderer.shadowMap.autoUpdate = sa;
  }
}
/** last step, after anti-aliasing: contrast-adaptive sharpening (never past the neighbours, so no halos), fine film grain, dither */
class Finish extends Effect {
  constructor(heat) {
    super('Finish', /* glsl */`uniform float uSharp, uGrain, uClock, uFringe, uDark;
      ${heat ? 'uniform vec4 uPipes; uniform vec2 uHeat;' : ''}
      float gh( vec2 p ) { vec3 a = fract( vec3( p.xyx ) * 0.1031 ); a += dot( a, a.yzx + 33.33 ); return fract( ( a.x + a.y ) * a.z ); }
      void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
        vec3 c = inputColor.rgb, a = texture2D( inputBuffer, uv + vec2( 0.0, texelSize.y ) ).rgb, b = texture2D( inputBuffer, uv - vec2( 0.0, texelSize.y ) ).rgb, d = texture2D( inputBuffer, uv + vec2( texelSize.x, 0.0 ) ).rgb, e = texture2D( inputBuffer, uv - vec2( texelSize.x, 0.0 ) ).rgb;
        if ( uFringe > 0.0 ) { vec2 q = ( uv - 0.5 ) * dot( uv - 0.5, uv - 0.5 ) * uFringe; c.r = texture2D( inputBuffer, uv + q ).r; c.b = texture2D( inputBuffer, uv - q ).b; }
        vec3 lo = min( c, min( min( a, b ), min( d, e ) ) ), hi = max( c, max( max( a, b ), max( d, e ) ) ); float k = sqrt( clamp( min( lo.g, 1.0 - hi.g ) / max( hi.g, 1e-3 ), 0.0, 1.0 ) ) * uSharp;
        c = clamp( ( c - ( a + b + d + e ) * k * 0.2 ) / ( 1.0 - 0.8 * k ), lo, hi );
        ${heat ? `// One extra sample inside the two exhaust plumes only.
        if (uHeat.y > .001) {
          vec2 shape = vec2(resolution.x/resolution.y, .71)/uHeat.x;
          vec2 left = (uv-uPipes.xy)*shape, right = (uv-uPipes.zw)*shape;
          float d2 = min(dot(left,left), dot(right,right));
          if (d2 < 1.) {
            vec2 q = dot(left,left) < dot(right,right) ? left : right;
            float wave = q.y*13. - uClock*19. + sin(q.x*7. + uClock*7.);
            vec2 bend = vec2(sin(wave), .55*cos(wave*1.63 + q.x*3.));
            vec2 offset = texelSize * bend * (1.-d2) * uHeat.y * 1.65;
            c = mix(c, texture2D(inputBuffer,uv+offset).rgb,.82);
          }
        }` : ''}
        vec2 p = floor( uv * resolution ); float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), n = gh( p + fract( uClock ) * 517.0 ) + gh( p * 1.37 + fract( uClock * 1.7 ) * 311.0 ) - 1.0;
        c += n * uGrain * sqrt( l + 0.004 ) * ( 1.0 - 0.7 * l ); c = mix( c, vec3( 0.96, 0.94, 0.90 ), uDark ); outputColor = vec4( max( c, 0.0 ), inputColor.a );
      }`, { attributes: EffectAttribute.CONVOLUTION, blendFunction: BlendFunction.SRC, uniforms: new Map([['uPipes', new THREE.Uniform(new THREE.Vector4())], ['uHeat', new THREE.Uniform(new THREE.Vector2())], ['uSharp', new THREE.Uniform(0.55)], ['uGrain', new THREE.Uniform(0.01)], ['uClock', new THREE.Uniform(0)], ['uFringe', new THREE.Uniform(0)], ['uDark', new THREE.Uniform(0)]]) });
  }
}

export async function create(ctx) {
  const { renderer, scene, camera, quality, shared } = ctx; installTone();
  if (quality.finish) return (await import('./post_lite.js')).createLite(ctx, { look: LOOK, safe: SAFE, drops: DROP });
  if (!quality.post) { renderer.toneMapping = THREE.CustomToneMapping; return { enabled: false, resize() {}, render() { renderer.render(scene, camera); } }; }
  renderer.toneMapping = THREE.NoToneMapping;
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0, stencilBuffer: false });
  const city = new RenderPass(scene, camera); composer.addPass(city);
  // several samples per pixel at edges (lane dashes, railings, wires), for the city only: it is drawn into a target of its own and resolved once. composer.multisampling would make every later full-screen pass pay as well
  let ms = null; { const draw = city.render, depth = composer.blitDepthBuffer, fb = t => renderer.properties.get(t).__webglFramebuffer;
    city.render = function (r, input, ...a) { if (!ms) return draw.call(this, r, input, ...a); draw.call(this, r, ms, ...a); const gl = r.getContext(); r.setRenderTarget(input); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb(ms)); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb(input)); gl.blitFramebuffer(0, 0, ms.width, ms.height, 0, 0, input.width, input.height, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); r.setRenderTarget(null); };
    composer.blitDepthBuffer = function (t) { return depth.call(this, ms && t === this.inputBuffer ? ms : t); }; }
  const setMsaa = n => { n = Math.min(renderer.capabilities.maxSamples, Math.max(0, n | 0)); if (n === (ms?.samples ?? 0)) return; ms?.depthTexture.dispose(); ms?.dispose(); ms = null; if (n < 2) return; const { width: w, height: h } = composer.inputBuffer; ms = new THREE.WebGLRenderTarget(w, h, { samples: n, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) }); ms.texture.name = 'city.msaa'; };
  setMsaa(+(ctx.params?.get('msaa') ?? ctx.settings.msaa ?? quality.msaa ?? 0)); ctx.events?.on?.('settings', e => { if (e?.key === 'msaa') setMsaa(+(e.msaa ?? quality.msaa ?? 0)); });
  // medium: the centre has its sky visibility baked into the light (ambient.js), the region around it has nothing. There a cheap half-size AO stands in. It fades in over the first 40 m outside, and nothing of it runs in the centre
  const outer = quality.aoOuter ? { value: new THREE.Matrix4() } : null, M = ctx.city.meta;
  let ao = null;
  if (quality.ao || outer) {
    ao = new N8AOPostPass(scene, camera, innerWidth, innerHeight); ao.setQualityMode(quality.name === 'ultra' ? 'High' : outer ? 'Performance' : 'Medium');
    Object.assign(ao.configuration, { aoRadius: 1.18, distanceFalloff: 0.78, intensity: 3.65, halfRes: quality.name !== 'ultra', depthAwareUpsampling: true, gammaCorrection: false, transparencyAware: false }); ao.configuration.color = new THREE.Color(0.01, 0.012, 0.02); composer.addPass(ao); // the first reader of the city picture cleans it: this pass, or Guard where there is no AO
    { const draw = ao.render, copy = ao.copyQuad.render, none = () => {}; // the buffer of its own stays without memory as long as nobody draws into it
      ao.render = function (r, input, output, ...rest) { if (!this.userData.direct || this.renderToScreen) return draw.call(this, r, input, output, ...rest); const own = this.outputTargetInternal; this.outputTargetInternal = output; this.copyQuad.render = none; try { return draw.call(this, r, input, output, ...rest); } finally { this.outputTargetInternal = own; this.copyQuad.render = copy; } }; }
    // occlusion belongs to skylight: ease it off where the sun shines straight in, so sunny corners do not look sooty
    ao.userData = { direct: AO_DIRECT, uEx: { value: 1 }, patch() { const m = ao.effectCompositerQuad?.material; if (!m || m.ujDone) return; m.ujDone = true;
      const rd = 'vec4 sceneTexel = texture2D(sceneDiffuse, vUv);'; if (m.fragmentShader?.includes(rd)) { m.fragmentShader = SAFE + '\n' + m.fragmentShader.replace(rd, 'vec4 sceneTexel = texelFetch(sceneDiffuse, ivec2(gl_FragCoord.xy), 0); sceneTexel.rgb = ujSafe(sceneTexel.rgb);'); m.needsUpdate = true; } else console.error('post: the AO shader has changed, no net for bad pixels');
      const nine = 'for(int x = -1; x <= 1; x++) {', cell = 'ivec2 p = clamp(base + ivec2(x, y), ivec2(0), halfSize - 1);', rows = 'for(int y = -1; y <= 1; y++) {'; // the 4 cells whose centres lie around this pixel
      if ([nine, rows, cell].every(t => m.fragmentShader?.split(t).length === 2)) { m.fragmentShader = m.fragmentShader.replace(nine, `\n#ifdef UJ_FOUR\nivec2 ujOdd = ivec2(vUv * resolution) & 1;\nfor(int x = 0; x < 2; x++) {\n#else\n${nine}\n#endif\n`).replace(rows, `\n#ifdef UJ_FOUR\nfor(int y = 0; y < 2; y++) {\n#else\n${rows}\n#endif\n`).replace(cell, `\n#ifdef UJ_FOUR\nivec2 p = clamp(base + ivec2(x, y) + ujOdd - 1, ivec2(0), halfSize - 1);\n#else\n${cell}\n#endif\n`); if (AO_FOUR) m.defines = { ...m.defines, UJ_FOUR: 1 }; m.needsUpdate = true; } else if (AO_FOUR) console.error('post: the last AO step has changed, it stays with nine cells');
      const a = 'finalAo = mix(finalAo, 1.0, fogFactor);'; if (!m.fragmentShader?.includes(a)) return; m.uniforms.ujEx = ao.userData.uEx; m.fragmentShader = 'uniform float ujEx;\n' + m.fragmentShader.replace(a, `${a} finalAo = mix(finalAo, 1.0, 0.32 * smoothstep(0.16, 0.6, dot(sceneTexel.rgb, vec3(0.2126, 0.7152, 0.0722)) * ujEx));${outer ? ` { vec2 ujG = abs((ujCam * vec4(getWorldPos(depth, vUv), 1.0)).xz - vec2(${((M.x0 + M.x1) / 2).toFixed(1)}, ${((M.z0 + M.z1) / 2).toFixed(1)})) - vec2(${((M.x1 - M.x0) / 2).toFixed(1)}, ${((M.z1 - M.z0) / 2).toFixed(1)}); finalAo = mix(1.0, finalAo, smoothstep(0.0, 40.0, max(ujG.x, ujG.y))); }` : ''}`); if (outer) { m.uniforms.ujCam = outer; m.fragmentShader = 'uniform mat4 ujCam;\n' + m.fragmentShader; } m.needsUpdate = true; } };
  }
  const guard = !ao || outer ? new EffectPass(camera, new Guard()) : null; if (guard) composer.addPass(guard);
  const wake = new Wake(renderer, quality.name === 'medium' ? 256 : 512), wet = new WetMirror(ctx.mods.environment, { medium: 20, high: 32, ultra: 48 }[quality.name] ?? 24, wake.S), wetPass = new EffectPass(camera, wet); wetPass.enabled = false; composer.addPass(wetPass);
  const sense = speedSense(ctx), blur = new MotionBlur({ medium: 8, high: 12, ultra: 18 }[quality.name] ?? 10), blurPass = new EffectPass(camera, blur); blurPass.enabled = false; composer.addPass(blurPass);
  const grade = new Grade(quality.name !== 'low'), bloom = quality.bloom ? new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.15, luminanceSmoothing: 0.35, intensity: 0.55, radius: 0.72, levels: 7, blendFunction: BlendFunction.ADD }) : null;
  const env0 = ctx.mods.environment, air = env0?.csm ? new Air(env0, camera, { medium: 8, high: 14, ultra: 20 }[quality.name] ?? 10) : null;
  const optics = env0 && quality.ao ? new SunOptics(ctx) : null;
  const focus = quality.name === 'ultra' || (quality.ao && ctx.params.get('showcase')) ? new Focus() : null /* 42 reads per pixel: the whole allowance of 'high' */, focusPass = focus && new EffectPass(camera, focus);
  if (focusPass) composer.addPass(focusPass);
  const look = new EffectPass(camera, ...[air, optics, bloom, grade].filter(Boolean)); composer.addPass(look);
  const smaa = new SMAAEffect({ preset: quality.name === 'medium' ? SMAAPreset.MEDIUM : SMAAPreset.HIGH, edgeDetectionMode: EdgeDetectionMode.COLOR });
  { const m = smaa.edgeDetectionMaterial, rd = /texture2D\(inputBuffer,(\w+)\)\.rgb/g; if (!rd.test(m.fragmentShader)) console.error('post: the edge search has changed'); m.fragmentShader = m.fragmentShader.replace(rd, 'sqrt(max(texture2D(inputBuffer,$1).rgb,0.0))'); } // the picture is linear light here, the threshold is meant for what the eye sees: black trim on dark asphalt stayed below it and kept its steps
  const last = new EffectPass(camera, smaa); composer.addPass(last);
  const fin = new Finish(quality.ao), finish = new EffectPass(camera, fin); finish.dithering = true; composer.addPass(finish);
  ao?.userData.patch(); const G = grade.uniforms, F = fin.uniforms, size = new THREE.Vector2(); let nearWas = -1;
  const tip = new THREE.Vector3();
  function exhaust(car, v, outside) {
    const heat = F.get('uHeat').value, uv = F.get('uPipes').value;
    heat.set(0, 0);
    if (!outside || !car?.body?.visible || !v?.ignition || !(v.rpm > 1600) || ctx.settings.reducedMotion) return;
    const eye = tip.copy(camera.position).applyMatrix4(car.materials.U.uCarInv.value);
    const depth = eye.z - PIPE.z;
    if (depth < .7 || depth > 12 || Math.abs(eye.x) > depth*1.2) return;
    for (let i = 0; i < 2; i++) {
      tip.set(i ? PIPE.x : -PIPE.x, PIPE.y + .055, PIPE.z + .28).applyMatrix4(car.body.matrixWorld).project(camera);
      uv.setComponent(i*2, .5 + .5*tip.x);
      uv.setComponent(i*2+1, .5 + .5*tip.y);
    }
    heat.set(Math.min(.052, .112*camera.projectionMatrix.elements[5]/depth),
      THREE.MathUtils.smoothstep(v.rpm, 1600, 6000) * (.32 + .68*(v.throttle ?? 0)));
  }
  return {
    enabled: true, prime: false, /* prime: every pass on, so that its program starts to compile */ composer, ao, bloom, air, finish: fin, sense, blur, wake,
    resize() { renderer.getSize(size); composer.setSize(size.x, size.y, false); ms?.setSize(composer.inputBuffer.width, composer.inputBuffer.height); }, setMsaa, get msaa() { return ms?.samples ?? 0; },
    render(dt) {
      if (nearWas !== camera.near) { nearWas = camera.near; for (const p of composer.passes) if (p instanceof EffectPass) p.mainCamera = camera; } // depth-reading effects keep a copy of the near plane, and every view has its own
      const env = ctx.mods.environment, mode = ctx.mods.cameras?.mode, v = ctx.mods.vehicle?.state, outside = mode === 'chase' || mode === 'far';
      if (quality.ao) exhaust(ctx.mods.car, v, outside && !v?.flying);
      if (outer) { const p = camera.position, R = ctx.ground.region; ao.enabled = this.prime || !!R && [-60, 0, 60].some(d => R.outside(p.x + d, p.z) || R.outside(p.x, p.z + d)); guard.enabled = this.prime || !ao.enabled; outer.value.copy(camera.matrixWorld); }
      if (ao?.enabled) { ao.userData.patch(); ao.userData.uEx.value = renderer.toneMappingExposure; }
      G.get('uExposure').value = renderer.toneMappingExposure; G.get('uNight').value = shared.uNight.value; G.get('uClock').value = F.get('uClock').value = (G.get('uClock').value + dt) % 600; F.get('uGrain').value = ctx.settings.grain === false ? 0 : 0.011 + 0.012 * shared.uNight.value; F.get('uSharp').value = 0.55 - 0.3 * shared.uNight.value; F.get('uFringe').value = mode === 'photo' ? 0.007 : 0; G.get('uDull').value = env ? THREE.MathUtils.smoothstep(env.ambient.u.ujShape.value.x, 0.3, 0.8) : 0; G.get('uFlat').value = env ? 1 - Math.min(1, env.sun.intensity / 1.5 + shared.uNight.value) : 0;
      G.get('uRainy').value += ((outside ? shared.uRain.value : 0) - G.get('uRainy').value) * Math.min(1, dt * 2);
      if (bloom) {
        const n = shared.uNight.value, mist = Math.max(shared.uRain.value * 0.8, ctx.scene.fog ? Math.min(1, 260 / ctx.scene.fog.far) : 0);
        bloom.luminanceMaterial.threshold = 1.12 - 0.50 * n;
        bloom.intensity = 0.50 + 0.54 * n + 0.54 * n * mist;
        bloom.mipmapBlurPass.radius = 0.70 + 0.12 * n * mist;
      }
      // speed: a longer shutter the faster it goes, by speed only. Up to 150 km/h a third shorter, so that hedges and facades still show what they are; the whole of it from 200 km/h
      const s = sense.update(dt), calm = ctx.settings.reducedMotion === true, still = mode === 'photo' || ctx.state.paused, inside = mode === 'cockpit' ? 0.7 : 1, blending = ctx.mods.cameras?.blending ? 0.35 : 1;
      blurPass.enabled = blur.feed(camera, v, still ? 0 : s.wish * inside * blending * (s.mild ? 0.0030 + 0.0050 * s.s : 0.0036 + 0.0092 * s.s) * (2 + THREE.MathUtils.smoothstep(s.v, 41.7, 55.5)) / 3, 0.05 + (s.mild ? 0.01 : 0.04) * s.s, 0, dt);
      F.get('uDark').value = Math.min(1, Math.max(0, +ctx.arcade?.dark || 0)); // put back on the road: the picture comes out of white
      { const b = calm ? 0 : s.b; G.get('uPush').value = 0.30 * b; if (mode !== 'photo') F.get('uFringe').value = 0.0045 * b; }
      const lvl = env?.puddles?.level ?? 0; wetPass.enabled = this.prime || shared.uWet.value > 0.01 || lvl > 0.01; if (this.prime) blurPass.enabled = true; if (wetPass.enabled) { wake.update(ctx.state.paused ? 0 : dt, v, Math.max(shared.uWet.value, lvl), shared.uRain.value); wet.feed(ctx, camera, scene, wake); } else wake.on = 0;
      if (focusPass) focusPass.enabled = this.prime || focus.feed(ctx, mode, v?.speed ?? 0);
      composer.render(dt);
    } };
}
