// The picture chain of phones (quality.finish): scene in light -> glow -> look (exposure, colours, tone curve, drops on the lens) -> screen (smooth edges, speed blur, sharpening, grain). Three passes at full size and a few tiny ones.
// Same formulas as post.js, but no library passes and small pictures: 4 bytes per pixel for light (R11F_G11F_B10F) and 4 for the finished colours, where the big chain takes 8 and has more of them. 1.5 million pixels: about 19 MB with depth.
import * as THREE from 'three';
import { TOE } from './env/tone.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }', HEAD = 'precision highp float; varying vec2 vUv; uniform sampler2D t; uniform vec2 px;\n';
const LEVELS = 5, smooth = THREE.MathUtils.smoothstep;

/** look: the colour formula, SAFE: the net for pixels that are no number, both from post.js; drops: the drops on the lens */
export function createLite(ctx, { look, safe, drops }) {
  const { renderer, scene, camera, shared } = ctx, gl = renderer.getContext(); renderer.toneMapping = THREE.NoToneMapping;
  const small = !!gl.getExtension('EXT_color_buffer_float'), light = small ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : { type: THREE.HalfFloatType };
  const target = (o, name) => { const r = new THREE.WebGLRenderTarget(8, 8, { depthBuffer: false, generateMipmaps: false, ...o }); r.texture.name = name; return r; };
  let city = target({ ...light, depthBuffer: true }, 'lite.city'); const done = target({}, 'lite.done');
  { const was = renderer.getRenderTarget(); renderer.setRenderTarget(city); if (small && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { city.dispose(); city = target({ type: THREE.HalfFloatType, depthBuffer: true }, 'lite.city'); light.type = THREE.HalfFloatType; light.format = THREE.RGBAFormat; } renderer.setRenderTarget(was); }
  const down = Array.from({ length: LEVELS }, (_, i) => target(light, `lite.down${i}`)), up = Array.from({ length: LEVELS - 1 }, (_, i) => target(light, `lite.up${i}`));
  const mat = (name, uniforms, fragmentShader) => new THREE.ShaderMaterial({ name, uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, ...uniforms }, vertexShader: VERT, fragmentShader: HEAD + fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }), U = v => ({ value: v });
  const M = {
    // four bilinear reads cover all 4 x 4 pixels, each weighed by its brightness: one bright pixel must not flicker as a square
    first: mat('lite.first', { uT: U(1.12) }, `uniform float uT; ${safe}
      vec4 rd( vec2 o ) { vec3 c = ujSafe( texture2D( t, vUv + o * px ).rgb ); float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); return vec4( c * smoothstep( uT, uT + 0.35, l ), 1.0 ) / ( 1.0 + l ); }
      void main(){ vec4 s = rd( vec2( -1.0, -1.0 ) ) + rd( vec2( 1.0, -1.0 ) ) + rd( vec2( -1.0, 1.0 ) ) + rd( vec2( 1.0, 1.0 ) ); gl_FragColor = vec4( s.rgb / max( s.a, 1e-4 ), 1.0 ); }`),
    down: mat('lite.down', {}, `void main(){ vec3 c = texture2D( t, vUv ).rgb * 4.0; c += texture2D( t, vUv + px ).rgb + texture2D( t, vUv - px ).rgb + texture2D( t, vUv + vec2( px.x, -px.y ) ).rgb + texture2D( t, vUv - vec2( px.x, -px.y ) ).rgb; gl_FragColor = vec4( c / 8.0, 1.0 ); }`),
    up: mat('lite.up', { t2: U(null), uR: U(0.72) }, `uniform sampler2D t2; uniform float uR; void main(){ vec3 c = texture2D( t2, vUv ).rgb * 4.0; for ( int i = 0; i < 4; i ++ ) { vec2 d = i == 0 ? vec2( 1.0, 0.0 ) : i == 1 ? vec2( -1.0, 0.0 ) : i == 2 ? vec2( 0.0, 1.0 ) : vec2( 0.0, -1.0 ); c += texture2D( t2, vUv + d * px ).rgb * 2.0; } c += texture2D( t2, vUv + px ).rgb + texture2D( t2, vUv - px ).rgb + texture2D( t2, vUv + vec2( px.x, -px.y ) ).rgb + texture2D( t2, vUv - vec2( px.x, -px.y ) ).rgb; gl_FragColor = vec4( mix( texture2D( t, vUv ).rgb, c / 16.0, uR ), 1.0 ); }`),
    look: mat('lite.look', { tB: U(null), uB: U(0.5), aspect: U(2), uExposure: U(1), ujToe: TOE, uNight: U(0), uRainy: U(0), uFlat: U(0), uDull: U(0), uPush: U(0), uClock: U(0) }, `uniform sampler2D tB; uniform float uB, aspect, uClock; ${safe} ${look} ${drops}
      void main(){ vec2 uv = vUv; if ( uRainy > 0.01 ) uv = clamp( uv + drop( uv, 9.0, 0.0 ) + drop( uv, 17.0, 40.0 ) * 0.5, 0.001, 0.999 );
        vec3 c = ujLook( ujSafe( texture2D( t, uv ).rgb ) + texture2D( tB, uv ).rgb * uB, vUv, aspect );
        gl_FragColor = vec4( mix( c * 12.92, 1.055 * pow( max( c, 1e-5 ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ), 1.0 ); }`),
    // from here on colours as the eye sees them. Edges after FXAA (T. Lottes), then sharpening inside surfaces only, so that the smoothed edges stay smooth
    screen: mat('lite.screen', { uSharp: U(0.3), uGrain: U(0.01), uClock: U(0), uDark: U(0), uC: U(new THREE.Vector2(0.5, 0.5)), uK: U(0), uBox: U(new THREE.Vector4()) }, `uniform float uSharp, uGrain, uClock, uDark, uK; uniform vec2 uC; uniform vec4 uBox;
      float gh( vec2 p ) { vec3 a = fract( vec3( p.xyx ) * 0.1031 ); a += dot( a, a.yzx + 33.33 ); return fract( ( a.x + a.y ) * a.z ); }
      const vec3 Y = vec3( 0.299, 0.587, 0.114 );
      void main(){ vec3 c = texture2D( t, vUv ).rgb, a = texture2D( t, vUv + vec2( -px.x, -px.y ) ).rgb, b = texture2D( t, vUv + vec2( px.x, -px.y ) ).rgb, d = texture2D( t, vUv + vec2( -px.x, px.y ) ).rgb, e = texture2D( t, vUv + px ).rgb;
        float lc = dot( c, Y ), la = dot( a, Y ), lb = dot( b, Y ), ld = dot( d, Y ), le = dot( e, Y ), lo = min( lc, min( min( la, lb ), min( ld, le ) ) ), hi = max( lc, max( max( la, lb ), max( ld, le ) ) ), edge = smoothstep( 0.05, 0.11, ( hi - lo ) / max( hi, 0.35 ) );
        vec3 s = clamp( c + ( c - ( a + b + d + e ) * 0.25 ) * uSharp, 0.0, 1.0 );
        if ( edge > 0.0 ) { vec2 g = vec2( ( ld + le ) - ( la + lb ), ( la + ld ) - ( lb + le ) ); g.x = -( ( la + lb ) - ( ld + le ) ); float r = 1.0 / ( min( abs( g.x ), abs( g.y ) ) + max( ( la + lb + ld + le ) * 0.03125, 0.0078 ) ); g = clamp( g * r, -6.0, 6.0 ) * px;
          vec3 A = 0.5 * ( texture2D( t, vUv - g * 0.16667 ).rgb + texture2D( t, vUv + g * 0.16667 ).rgb ), B = A * 0.5 + 0.25 * ( texture2D( t, vUv - g * 0.5 ).rgb + texture2D( t, vUv + g * 0.5 ).rgb ); float l = dot( B, Y ); s = mix( s, l < lo || l > hi ? A : B, edge ); }
        if ( uK > 0.0 ) { vec2 q = vUv - uC, o = max( max( uBox.xy - vUv, vUv - uBox.zw ), 0.0 ); float k = uK * smoothstep( 0.30, 0.62, length( q ) ) * smoothstep( 0.0, 0.09, length( o ) ); if ( k > 0.001 ) { q *= k; float j = gh( gl_FragCoord.xy ); vec3 m = vec3( 0.0 ); for ( int i = 0; i < 8; i ++ ) m += texture2D( t, vUv - q * ( float( i ) + j ) / 8.0 ).rgb; s = mix( s, m / 8.0, smoothstep( 0.001, 0.01, k ) ); } }
        vec2 p = gl_FragCoord.xy; float n = gh( p + fract( uClock ) * 517.0 ) + gh( p * 1.37 + fract( uClock * 1.7 ) * 311.0 ) - 1.0; s += n * ( uGrain + 0.002 );
        gl_FragColor = vec4( mix( s, vec3( 0.98, 0.97, 0.95 ), uDark ), 1.0 ); }`),
  };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), M.look), stage = new THREE.Scene(), eye = new THREE.Camera(); quad.frustumCulled = false; stage.add(quad); stage.matrixWorldAutoUpdate = false;
  const pass = (m, from, to) => { m.uniforms.t.value = from.texture; m.uniforms.px.value.set(1 / from.width, 1 / from.height); quad.material = m; renderer.setRenderTarget(to); renderer.render(stage, eye); }, size = new THREE.Vector2(), L = M.look.uniforms, S = M.screen.uniforms;
  let was = '';
  return {
    enabled: true, lite: true, prime: false, /* prime is for the big chain: here every pass is drawn in every picture */ targets: { city, done, down, up }, materials: M,
    resize() { renderer.getDrawingBufferSize(size); const w = size.x, h = size.y, k = `${w}x${h}`; if (k === was) return; was = k; city.setSize(w, h); done.setSize(w, h); down.forEach((r, i) => r.setSize(Math.max(2, w >> i + 2), Math.max(2, h >> i + 2))); up.forEach((r, i) => r.setSize(Math.max(2, w >> i + 2), Math.max(2, h >> i + 2))); },
    render(dt) {
      if (!was) this.resize(); const env = ctx.mods.environment, mode = ctx.mods.cameras?.mode, n = shared.uNight.value, outside = mode === 'chase' || mode === 'far', auto = renderer.autoClear, sm = renderer.shadowMap, sa = sm.autoUpdate;
      renderer.setRenderTarget(city); renderer.render(scene, camera); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]); // nobody reads the depth again: a phone need not carry it out of its tile memory
      renderer.autoClear = false; sm.autoUpdate = false;
      const mist = Math.max(shared.uRain.value * 0.8, scene.fog ? Math.min(1, 260 / scene.fog.far) : 0); M.first.uniforms.uT.value = 1.12 - 0.50 * n; L.uB.value = 0.50 + 0.54 * n + 0.54 * n * mist; M.up.uniforms.uR.value = 0.70 + 0.12 * n * mist;
      pass(M.first, city, down[0]); for (let i = 1; i < LEVELS; i++) pass(M.down, down[i - 1], down[i]);
      for (let i = LEVELS - 2; i >= 0; i--) { const low = i === LEVELS - 2 ? down[i + 1] : up[i + 1]; M.up.uniforms.t2.value = low.texture; M.up.uniforms.t.value = down[i].texture; M.up.uniforms.px.value.set(1 / low.width, 1 / low.height); quad.material = M.up; renderer.setRenderTarget(up[i]); renderer.render(stage, eye); }
      L.tB.value = up[0].texture; L.aspect.value = city.width / city.height; L.uExposure.value = renderer.toneMappingExposure; L.uNight.value = n; L.uClock.value = S.uClock.value = (S.uClock.value + dt) % 600;
      L.uDull.value = env ? smooth(env.ambient.u.ujShape.value.x, 0.3, 0.8) : 0; L.uFlat.value = env ? 1 - Math.min(1, env.sun.intensity / 1.5 + n) : 0; L.uRainy.value += ((outside ? shared.uRain.value : 0) - L.uRainy.value) * Math.min(1, dt * 2);
      pass(M.look, city, done);
      const R = env?.rush; S.uK.value = R?.mesh.visible ? R.want : 0; if (S.uK.value) { S.uC.value.copy(R.u.uC.value); S.uBox.value.copy(R.u.uBox.value); }
      S.uGrain.value = ctx.settings.grain === false ? 0 : 0.008 + 0.008 * n; S.uSharp.value = 0.34 - 0.18 * n; S.uDark.value = Math.min(1, Math.max(0, +ctx.arcade?.dark || 0));
      pass(M.screen, done, null); renderer.autoClear = auto; sm.autoUpdate = sa;
    },
  };
}
