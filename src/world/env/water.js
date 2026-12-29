// Harbour, open sea, Mrtvi kanal and the Rjecina. One physically based shader: resolved ripples from an animated spectrum + the slope variance a pixel cannot
// resolve drive everything else (mean Fresnel, planar mirror streaks, sun glitter, lamp pillars), so near and far water agree and nothing shimmers.
import * as THREE from 'three';
import { SKY_GLSL } from './atmosphere.js';
import { BG_VERT } from './sky.js';
import { waveArray, LOOP } from './waves.js';
import { sendOnce } from '../../core/free.js';
import { DATA } from './data.js';
import { waveData } from './precompute.js';
import { mirrorSteps, lend, LAYER } from './mirrorset.js';
import { whole } from './pieces.js';

/* ---- what the surface looks like at a point: slope, unresolved variance per axis, wind patches. Shared by the sea and by the lamp pillars */
const SURF = /* glsl */`
uniform highp sampler2DArray uSpec; uniform sampler2D uNoise, uShore; uniform vec4 uMap, uWindD; uniform float uTime, uAmp, uFoam, uRain;
// tile of L metres, waves running towards d; returns slope (world xz), height, unresolved variance per axis
vec4 casc( vec2 p, float L, vec2 d, float o ) {
  float t = fract( uTime / ( ${LOOP.toFixed(4)} * sqrt( L ) ) + o ) * FRAMES, a = floor( t ); vec2 q = vec2( dot( p, d ), dot( p, vec2( -d.y, d.x ) ) ) / L + o;
  vec4 s = mix( texture( uSpec, vec3( q, a ) ), texture( uSpec, vec3( q, a + 1.0 < FRAMES ? a + 1.0 : 0.0 ) ), t - a );
  return vec4( d * s.x + vec2( -d.y, d.x ) * s.y, s.z, max( s.w - dot( s.xy, s.xy ), 0.0 ) * 0.5 );
}
vec2 turn( vec2 v, float a ) { float c = cos( a ), s = sin( a ); return vec2( v.x * c - v.y * s, v.x * s + v.y * c ); }
struct Surf { vec2 g; float h, var, ruffle, shore, shelter; };
void add( inout Surf s, vec4 c, float a ) { s.g += c.xy * a; s.h += c.z * a; s.var += c.w * a * a; }
void shoreAt( inout Surf s, vec2 p ) {
  s.shore = 60.0; s.shelter = 0.0; vec2 u = ( p - uMap.xy ) * uMap.zw; vec4 e = vec4( u, 1.0 - u ); float in01 = min( min( e.x, e.y ), min( e.z, e.w ) );
  if ( in01 > 0.0 ) { vec2 t = textureLod( uShore, u, 0.0 ).rg; s.shore = t.r * t.r * 60.0; s.shelter = t.g * smoothstep( 0.0, 0.05, in01 ); }
}
Surf surface( vec2 p, float d ) {
  Surf s; s.g = vec2( 0.0 ); s.h = 0.0; s.var = 0.0; shoreAt( s, p ); vec2 w = uWindD.xy, w1 = vec2( -w.y, w.x ); float k = uAmp / 0.42;
  // wind patches: long slicks where the film on the water damps the ripples, darker ruffled fields between them, cat's paws running through when it blows
  vec2 q = vec2( dot( p, w ), dot( p, w1 ) ); vec4 n1 = texture2D( uNoise, q / vec2( 1370.0, 610.0 ) + vec2( -uTime * 0.0006, 0.0 ) ); q += ( n1.ra - 0.5 ) * vec2( 90.0, 60.0 );
  vec4 n2 = texture2D( uNoise, q / vec2( 640.0, 97.0 ) - vec2( uTime * uWindD.z * 0.0009, 0.0 ) );
  float f = n1.r * 0.5 + n2.r * 0.5, lo = mix( 0.6, 0.3, smoothstep( 0.35, 0.8, uAmp ) ) + 0.05 * s.shelter; s.ruffle = smoothstep( lo - 0.17, lo + 0.13, f ) * mix( 0.62, 1.0, smoothstep( 0.0, 14.0, s.shore ) );
  #ifndef SIMPLE
    if ( uFoam > 0.02 ) { float paw = texture2D( uNoise, q / vec2( 210.0, 150.0 ) - vec2( uTime * uWindD.z * 0.0035, 0.0 ) ).a; s.ruffle *= 1.0 + 0.7 * uFoam * smoothstep( 0.45, 0.72, paw ); }
  #endif
  float open = 1.0 - s.shelter, r = s.ruffle; s.var = 0.00005 + 0.00038 * k * r;
  p += ( n1.ba - 0.5 ) * 9.0; // bend the tiles a little: no weave, no grid
  float a0 = ( 0.008 + 0.040 * open ) * ( 0.45 + 0.55 * k ), a3 = 0.102 * min( k, 0.7 + 0.35 * k ) * ( 0.2 + 0.8 * r ) * ( 0.75 + 0.5 * n2.b );
  #ifdef LITE
    s.var += 0.5 * a0 * a0;
  #elif ! defined( SIMPLE )
    add( s, casc( p, 89.0, turn( w, 0.5 ), 0.13 ), a0 );
  #endif
  #ifndef SIMPLE
    { vec4 c = casc( p, 2.57, turn( w, 0.31 ), 0.57 ); float q = smoothstep( 25.0, 110.0, d ); c.w += 0.5 * dot( c.xy, c.xy ) * q; c.xy *= 1.0 - q; add( s, c, a3 ); }
  #else
    s.var += 0.5 * ( a0 * a0 + a3 * a3 );
  #endif
  add( s, casc( p, 26.3, turn( w, -0.42 ), 0.0 ), 0.040 * k * ( 0.42 + 0.58 * r ) * ( 0.8 + 0.7 * open ) );
  add( s, casc( p, 8.1, turn( w, 0.12 ), 0.29 ), 0.068 * k * ( 0.22 + 0.78 * r ) );
  return s;
}`;
const FRAG = /* glsl */`precision highp float; varying vec3 vW; ${SKY_GLSL} ${SURF}
uniform samplerCube uCube; uniform vec3 uLightDir, uLightCol, uBody; uniform float uCubeW, uNight;
#ifdef PLANAR
  uniform sampler2D uRefl; uniform highp sampler2D uReflZ; uniform mat4 uReflM, uReflI; uniform float uReflOn, uReflH, uReflY;
#endif
#ifdef RIVER
  varying vec3 vFlow;
#endif
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
float h21( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec2 rings( vec2 p, float cell, float sp, float o ) { // expanding rings of rain drops
  vec2 q = p / cell + o, i = floor( q ), f = fract( q ) - 0.5; float h = h21( i ), t = uTime * sp + h * 7.0, n = floor( t ), a = t - n; f -= ( vec2( h21( i + n * 1.7 ), h21( i.yx + n * 2.3 ) ) - 0.5 ) * 0.4; float r = length( f ), x = ( r - a * 0.3 ) * 34.0;
  return step( h21( i + n ), uRain ) * f / max( r, 1e-3 ) * sin( x ) * exp( -x * x * 0.16 ) * ( 1.0 - a ) * ( 1.0 - a );
}
void main() {
  vec3 V = cameraPosition - vW; float d = length( V ); V /= d; vec2 p = vW.xz; Surf s;
  #ifdef RIVER
    // two phases of the same ripples carried along the bed and cross-faded, so bends never shear the pattern
    vec2 fd = normalize( vFlow.xy + vec2( 0.0, 1e-4 ) ), fn = vec2( -fd.y, fd.x ); float sl = vFlow.z, sp = 0.22 + 2.6 * sl, t = uTime / 2.6, a0 = fract( t ), a1 = fract( t + 0.5 ), wb = abs( 2.0 * a0 - 1.0 );
    s.g = vec2( 0.0 ); s.h = 0.0; s.shelter = 1.0; s.shore = 60.0; s.ruffle = smoothstep( 0.3, 0.7, texture2D( uNoise, p / 61.0 - fd * uTime * sp / 61.0 * 0.4 ).r ); float k = 0.4 + 0.5 * min( uAmp, 0.6 ) + 1.9 * sl; s.var = 0.0002 + 0.004 * sl; k *= 0.55 + 0.6 * s.ruffle;
    vec4 ca = mix( casc( p - fd * sp * a0 * 2.6, 6.1, vec2( 0.8, 0.6 ), 0.1 ), casc( p + 17.0 - fd * sp * a1 * 2.6, 6.1, vec2( 0.8, 0.6 ), 0.1 ), wb ), cb = mix( casc( p - fd * sp * a0 * 2.6, 2.3, vec2( -0.6, 0.8 ), 0.4 ), casc( p + 9.0 - fd * sp * a1 * 2.6, 2.3, vec2( -0.6, 0.8 ), 0.4 ), wb );
    add( s, ca, 0.045 * k ); add( s, cb, 0.055 * k );
  #else
    s = surface( p, d );
    #ifndef SIMPLE
      if ( s.shore < 9.0 && d < RIPPLE ) { // small waves thrown back by quay walls and piers
        vec2 e = vec2( 1.3, 0.0 ), u = ( p - uMap.xy ) * uMap.zw; vec2 gs = vec2( textureLod( uShore, u + e.xy * uMap.zw, 0.0 ).r - textureLod( uShore, u - e.xy * uMap.zw, 0.0 ).r, textureLod( uShore, u + e.yx * uMap.zw, 0.0 ).r - textureLod( uShore, u - e.yx * uMap.zw, 0.0 ).r ); gs /= max( length( gs ), 1e-3 );
        float n = texture2D( uNoise, p / 23.0 ).r, fade = exp( -s.shore * 0.42 ) * smoothstep( 160.0, 30.0, d );
        s.g += gs * fade * ( 0.055 + 0.05 * uFoam ) * ( cos( s.shore * 8.2 - uTime * 8.9 + n * 9.0 ) * 0.5 + cos( s.shore * 3.7 + uTime * 6.0 + n * 14.0 ) );
      }
    #endif
  #endif
  #ifndef SIMPLE
    if ( uRain > 0.01 ) { float k = smoothstep( 34.0, 5.0, d ); if ( k > 0.0 ) s.g += k * 0.42 * ( rings( p, 0.31, 1.9, 0.0 ) + rings( p, 0.19, 2.5, 0.37 ) + rings( turn( p, 0.7 ), 0.47, 1.5, 0.71 ) ); s.var += uRain * mix( 0.0045, 0.0012, k ); }
  #else
    s.var += uRain * 0.003;
  #endif
  float sig = sqrt( s.var ), cv = max( V.y, 0.002 ); vec3 N = normalize( vec3( -s.g.x, 1.0, -s.g.y ) ); float nv = max( dot( N, V ), 0.0 );
  // mean Schlick reflectance of a rough water surface (n = 1.33), after Bruneton 2010
  float F = 0.02 + 0.98 * pow( 1.0 - nv, 5.0 * exp( -2.69 * sig ) ) / ( 1.0 + 22.7 * pow( sig, 1.5 ) );
  vec2 vd = V.xz / max( length( V.xz ), 1e-3 ), gt = s.g + vd * sig * 0.9 * ( 1.0 - cv ); // facets that face the eye fill more of the view: tilt the mean reflection up
  vec3 R = reflect( -V, normalize( vec3( -gt.x, 1.0, -gt.y ) ) ); R.y = max( abs( R.y ), 0.012 ); R = normalize( R );
  vec3 refl = textureLod( uCube, vec3( -R.x, R.yz ), log2( 1.0 + sig * uCubeW * 1.3 ) ).rgb; float block = 0.0;
  #ifdef PLANAR
    float mir = uReflOn * ( 1.0 - smoothstep( 0.4, 1.6, abs( vW.y - uReflY ) ) ); // the picture belongs to one water level; the river has many
    if ( mir > 0.003 ) {
      // where does the undisturbed ray end? its distance decides how far a tilted facet moves the image: nothing at the foot of the wall, metres for the far bank
      vec4 c0 = uReflM * vec4( vW, 1.0 ); vec2 s0 = c0.xy / c0.w; float z = textureLod( uReflZ, clamp( s0, 0.001, 0.999 ), 0.0 ).r, D = 500.0;
      if ( z < 1.0 ) { vec4 h = uReflI * vec4( s0 * 2.0 - 1.0, z * 2.0 - 1.0, 1.0 ); D = clamp( distance( h.xyz / h.w, vW ), 0.05, 500.0 ); }
      float spread = 2.0 * sig * D / ( D + d ) * uReflH, lod = clamp( log2( 1.0 + spread * 0.26 ), 0.0, 4.5 ), j = ign( gl_FragCoord.xy ) - 0.5; vec4 m = vec4( 0.0 ); float wt = 0.0;
      for ( int i = 0; i < TAPS; i ++ ) { // unresolved facets tilt towards or away from the eye: that is what draws reflections out into vertical streaks
        float x = ( ( float( i ) + 0.5 + j * 0.7 ) / float( TAPS ) - 0.5 ) * 3.6, w = exp( -0.5 * x * x ); vec2 g = s.g + vd * sig * ( x + 0.35 ); vec3 r = reflect( -V, normalize( vec3( -g.x, 1.0, -g.y ) ) ); r.y = abs( r.y );
        vec4 c = uReflM * vec4( vW + r * D, 1.0 ); m += w * textureLod( uRefl, clamp( c.xy / c.w, 0.003, 0.997 ), lod ); wt += w;
      }
      m = min( m / wt, vec4( 60.0, 60.0, 60.0, 1.0 ) ) * mir; refl = m.rgb + refl * ( 1.0 - m.a ); block = m.a;
    }
  #else
    { float w = smoothstep( 7.0, 0.5, s.shore + R.y * 9.0 ) * step( 0.5, s.shelter ); refl *= 1.0 - 0.55 * w; block = w; } // no mirror: at least the dark foot of the quay
  #endif
  // light coming back out of the water: blue-green offshore, green-grey and turbid inside the port, milky green in the river
  #ifdef RIVER
    vec3 tint = mix( vec3( 0.0120, 0.0250, 0.0190 ), vec3( 0.0175, 0.0290, 0.0200 ), texture2D( uNoise, p / 37.0 ).g );
  #else
    float port = s.shelter * ( 0.75 + 0.25 * smoothstep( 40.0, 4.0, s.shore ) ), mud = texture2D( uNoise, p / 173.0 + s.g * 0.05 ).r; vec3 tint = mix( vec3( 0.0030, 0.0118, 0.0170 ), vec3( 0.0068, 0.0166, 0.0150 ), clamp( port * ( 0.7 + 0.6 * mud ), 0.0, 1.0 ) );
    tint = mix( tint, vec3( 0.0125, 0.0215, 0.0150 ), smoothstep( 0.93, 1.0, s.shelter ) ); // canal
    tint *= mix( 0.55, 1.0, smoothstep( 0.0, 3.5, s.shore ) ); // the wall hides half of the sky from the water at its foot
  #endif
  float back = max( dot( -V.xz, uLightDir.xz ), 0.0 ); vec3 body = tint * uBody * ( 1.0 + clamp( s.h, -0.2, 0.25 ) * 0.8 + back * back * clamp( s.h, 0.0, 0.2 ) * 2.0 );
  // sun or moon glitter: share of facets inside this pixel that mirror the light (Ross / Cox-Munk form)
  vec3 H = normalize( V + uLightDir ); vec2 zh = -H.xz / max( H.y, 0.05 ) - s.g; float vs = s.var + 0.00012, vh = max( dot( V, H ), 0.0 );
  float pr = exp( -0.5 * dot( zh, zh ) / vs ) / ( 6.2832 * vs ), fh = 0.02 + 0.98 * pow( 1.0 - vh, 5.0 ), h4 = H.y * H.y; h4 *= h4;
  vec3 spec = uLightCol * min( fh * pr / ( 4.0 * h4 * max( cv, sig * 0.8 + 0.03 ) ), mix( 5.0, 40.0, uNight ) ) * smoothstep( 0.0, 0.06, uLightDir.y ) * ( 1.0 - 0.96 * block );
  vec3 col = mix( body, refl, F ) + spec;
  // foam: a thin broken line against the walls, white water where the river drops, whitecaps outside when it blows
  #ifdef RIVER
    float fo = texture2D( uNoise, ( p - fd * sp * a0 * 2.6 ) / vec2( 5.3 ) ).b * ( 1.0 - wb ) + texture2D( uNoise, ( p + 3.7 - fd * sp * a1 * 2.6 ) / vec2( 5.3 ) ).b * wb; float foam = smoothstep( 0.05, 0.45, sl ) * smoothstep( 0.42, 0.72, fo + 0.25 * sl + 0.8 * s.h );
  #else
    float foam = 0.0;
    #ifndef SIMPLE
    if ( s.shore < 1.6 ) { float n = texture2D( uNoise, p / 2.9 + s.g * 0.3 ).b, m = texture2D( uNoise, p / 31.0 + uTime * 0.004 ).r; foam = smoothstep( 0.5, 0.02, s.shore + s.h * 0.5 + ( n - 0.5 ) * 0.7 ) * smoothstep( 0.42, 0.62, m ) * ( 0.16 + 0.6 * uFoam ); }
    #endif
    if ( uFoam > 0.02 ) { vec2 w = uWindD.xy, q = vec2( dot( p, w ), dot( p, vec2( -w.y, w.x ) ) ); float n = texture2D( uNoise, q / vec2( 7.0, 4.0 ) - vec2( uTime * 0.12, 0.0 ) ).b * 0.55 + texture2D( uNoise, q / vec2( 1.9, 1.3 ) - vec2( uTime * 0.31, 0.0 ) ).b * 0.45, g = texture2D( uNoise, q / vec2( 43.0, 27.0 ) - vec2( uTime * 0.045, 0.0 ) ).b;
      foam += uFoam * smoothstep( 0.7, 0.15, s.shelter ) * smoothstep( 0.60, 0.74, g + s.h * 0.7 ) * smoothstep( 0.47, 0.58, n ) * smoothstep( 2600.0, 500.0, d ); }
  #endif
  col = mix( col, vec3( 0.62, 0.66, 0.68 ) * uBody * 0.3, clamp( foam, 0.0, 0.85 ) );
  col = mix( skyBase( normalize( vec3( -V.x, 0.012, -V.z ) ) ), col, hazeT( d ) );
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const shoreMap = ctx => {
  const m = ctx.city.meta, W = m.nx, H = m.nz, C = m.cell, D = DATA.shore, t = new THREE.DataTexture(D, W, H, THREE.RGFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  return { t, dist: (x, z) => { const i = Math.round((x - m.x0) / C), j = Math.round((z - m.z0) / C); if (i < 0 || j < 0 || i >= W || j >= H || !ctx.ground.isWater(m.x0 + i * C, m.z0 + j * C)) return -1; const v = D[(j * W + i) * 2] / 255; return v * v * 60; } };
};

/** a generator: yields between its pieces */
export function* waterSteps(ctx, sky) {
  const T0 = performance.now(), { city, ground, quality, scene, renderer, camera } = ctx, m = city.meta, group = new THREE.Group(), sea = new THREE.Group(); group.name = 'voda'; group.add(sea);
  const simple = quality.water === 'simple', planar = !simple && (quality.name === 'high' || quality.name === 'ultra'), N = simple ? 64 : 128, FR = simple ? 32 : 64, map = shoreMap(ctx);
  const u = { ...sky.u, uSpec: { value: sendOnce(waveArray(DATA.waves && !DATA.level === simple ? DATA.waves : waveData(N, FR), N, FR, simple ? 2 : planar ? 8 : 4)) }, uNoise: { value: sky.noise }, uShore: { value: map.t }, uCube: { value: sky.cube.texture }, uCubeW: { value: sky.cube.width }, uLightDir: { value: new THREE.Vector3(0, 1, 0) }, uLightCol: { value: new THREE.Color() }, uBody: { value: new THREE.Color() },
    uMap: { value: new THREE.Vector4(m.x0 - m.cell / 2, m.z0 - m.cell / 2, 1 / (m.nx * m.cell), 1 / (m.nz * m.cell)) }, uTime: ctx.shared.uTime, uNight: ctx.shared.uNight, uWindD: { value: new THREE.Vector4(0.5, -0.86, 2.2, 0) }, uAmp: { value: 0.42 }, uFoam: { value: 0 }, uRain: ctx.shared.uRain,
    uRefl: { value: null }, uReflZ: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflI: { value: new THREE.Matrix4() }, uReflOn: { value: 0 }, uReflH: { value: 360 }, uReflY: { value: 0 } };
  yield;
  // the environment writes the wind slope into uAmp; it is scaled here while the wind turns, so waves die down before they run the other way
  const defs = { FRAMES: FR.toFixed(1), TAPS: quality.name === 'ultra' ? 9 : 7, RIPPLE: planar ? '160.0' : '45.0', ...(simple ? { SIMPLE: 1 } : planar ? {} : { LITE: 1 }), ...(planar ? { PLANAR: 1 } : {}) };
  const mat = new THREE.ShaderMaterial({ name: 'more', uniforms: u, fog: false, fragmentShader: FRAG, defines: defs, vertexShader: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }' });
  let levels = []; const levelAt = (x, z) => { if (x > 400) for (const s of levels) if (z >= s.za && z < s.zb) return s.a + (s.b - s.a) * (z - s.za) / Math.max(1, s.zb - s.za); return 0; };
  const add = (pos, idx, mt, to = sea) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const me = new THREE.Mesh(g, mt); me.matrixAutoUpdate = false; to.add(me); return me; };
  // sea inside the map (exact OSM outline) and out to the clip distance
  { const pos = [], idx = [], L = 19000, poly = (ring, holes) => { const c = ring.map(p => new THREE.Vector2(p[0], p[1])), hs = holes.map(r => r.map(p => new THREE.Vector2(p[0], p[1]))), o = pos.length / 3; for (const t of THREE.ShapeUtils.triangulateShape(c, hs)) idx.push(o + t[0], o + t[1], o + t[2]); for (const v of [c, ...hs].flat()) pos.push(v.x, 0, v.y); };
    for (const s of city.sea) { yield; poly(s.ring, s.holes); }
    poly([[m.x0, m.z0 - L], [m.x0, m.z1 + L], [m.x0 - L, m.z1 + L], [m.x0 - L, m.z0 - L]], []);
    poly([[m.x1, m.z0 - L], [m.x1, m.z1], [m.x1 + L, m.z1], [m.x1 + L, m.z0 - L]], []);
    poly([[m.x0, m.z0 - L], [m.x1, m.z0 - L], [m.x1, m.z0], [m.x0, m.z0]], []); poly([[m.x0, m.z1], [m.x1 + L, m.z1], [m.x1 + L, m.z1 + L], [m.x0, m.z1 + L]], []);
    for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3]; if ((pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]) - (pos[c] - pos[a]) * (pos[b + 2] - pos[a + 2]) > 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } }
    add(pos, idx, mat).renderOrder = 1; }
  yield;
  // open sea to the horizon: rings around the camera, following the curve of the earth
  const far = (() => { const R = [quality.far * 0.8, 3000, 5000, 8000, 12000, 18000, 27000, 42000, 70000].filter((r, i) => !i || r > quality.far * 0.9), N = 96, pos = [], idx = []; for (const r of R) for (let i = 0; i < N; i++) { const a = i / N * 6.2831853; pos.push(Math.sin(a) * r, 0, Math.cos(a) * r); }
    for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + (i + 1) % N, c = a + N, d = b + N; idx.push(a, c, b, b, c, d); }
    const me = add(pos, idx, new THREE.ShaderMaterial({ name: 'pučina', uniforms: u, fog: false, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fragmentShader: FRAG, defines: { FRAMES: defs.FRAMES, SIMPLE: 1, RIPPLE: '45.0' },
      vertexShader: `varying vec3 vW; void main(){ vW = vec3( position.x + cameraPosition.x, -dot( position.xz, position.xz ) / 1.45e7, position.z + cameraPosition.z ); gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 ); ${BG_VERT} vW.y = 0.0; }` }));
    me.frustumCulled = false; me.renderOrder = -991; return me; })();
  yield;
  // river: strips run downstream in z; smooth the baked levels so the water never climbs
  { const R = city.river.map(r => { let x = 0; for (const p of r.ring) x += p[0]; const zs = r.ring.map(p => p[1]); return { r, x: x / r.ring.length, a: r.y0, b: r.y1, za: Math.min(...zs), zb: Math.max(...zs), main: r.ring.length > 2 && x / r.ring.length > 400 }; });
    const M = R.filter(s => s.main).sort((p, q) => p.za - q.za); let lo = 1e9; for (const s of M) { const a = Math.max(Math.min(lo, s.a), s.a - 2.2), b = Math.max(Math.min(a, s.b), s.b - 2.2); s.a = a; s.b = b; lo = Math.min(lo, b); }
    for (let i = 1; i < M.length; i++) if (Math.abs(M[i].za - M[i - 1].zb) < 1.5) { const y = Math.min(M[i].a, M[i - 1].b); M[i].a = M[i - 1].b = y; }
    levels = M; const pos = [], fl = [], idx = [], dir = M.map((s, i) => { const p = M[Math.max(0, i - 1)], q = M[Math.min(M.length - 1, i + 1)], dx = q.x - p.x, dz = Math.max(10, q.za - p.za), l = Math.hypot(dx, dz); return [dx / l, dz / l, Math.min(1, Math.max(0, (s.a - s.b) / Math.max(4, s.zb - s.za)) * 2.2)]; });
    const mid = (i, j) => { const a = dir[i], b = dir[Math.min(M.length - 1, Math.max(0, j))]; return [0, 1, 2].map(k => (a[k] + b[k]) / 2); }; // values on the seam between two strips, so flow and rapids blend
    R.forEach(s => { const i = M.indexOf(s), o = pos.length / 3, A = i < 0 ? [0, 1, 0] : mid(i, i - 1), B = i < 0 ? [0, 1, 0] : mid(i, i + 1);
      const c = s.r.ring.map(v => new THREE.Vector2(v[0], v[1])), tri = THREE.ShapeUtils.triangulateShape(c, []); for (const t of tri) { const [a, b, e] = t.map(k => c[k]); idx.push(...((b.x - a.x) * (e.y - a.y) - (e.x - a.x) * (b.y - a.y) > 0 ? [o + t[0], o + t[2], o + t[1]] : [o + t[0], o + t[1], o + t[2]])); }
      for (const v of c) { const t = Math.min(1, Math.max(0, (v.y - s.za) / Math.max(1, s.zb - s.za))); pos.push(v.x, s.a + (s.b - s.a) * t + 0.01, v.y); fl.push(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t); } });
    const me = add(pos, idx, new THREE.ShaderMaterial({ name: 'Rječina', uniforms: u, fog: false, defines: { ...defs, RIVER: 1 }, fragmentShader: FRAG, vertexShader: 'attribute vec3 aFlow; varying vec3 vFlow; varying vec3 vW; void main(){ vFlow = aFlow; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }' }));
    me.geometry.setAttribute('aFlow', new THREE.Float32BufferAttribute(fl, 3)); me.renderOrder = 1; }

  /* ---- tide line: weed, slime and wet stone on the quay walls, just in front of the masonry */
  if (!simple) { const pos = [], nor = [], idx = [], bord = (p, q) => (Math.abs(p[0] - q[0]) < 0.1 && (Math.abs(p[0] - m.x0) < 0.2 || Math.abs(p[0] - m.x1) < 0.2)) || (Math.abs(p[1] - q[1]) < 0.1 && (Math.abs(p[1] - m.z0) < 0.2 || Math.abs(p[1] - m.z1) < 0.2));
    for (const g of city.land) for (const ring of [g.ring, ...g.holes]) { yield; const n = ring.length, E = ring.map((p, i) => { const q = ring[(i + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1e-6; return [dz / L, -dx / L, L]; });
      const M = E.map((e, i) => { const p = E[(i + n - 1) % n]; let x = e[0] + p[0], z = e[1] + p[1]; const l = Math.hypot(x, z); if (l < 0.3) return [e[0], e[1]]; x /= l; z /= l; const c = Math.max(0.55, x * e[0] + z * e[1]); return [x / c, z / c]; });
      for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n], e = E[i]; if (e[2] < 0.05 || bord(a, b)) continue; const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, kind = ground.surfaceAt(mx - e[0] * 0.6, mz - e[1] * 0.6); if (kind === 'wild' || kind === 'grass' || map.dist(mx + e[0] * 1.6, mz + e[1] * 1.6) < 0) continue;
        const o = pos.length / 3; for (const [p, w] of [[a, M[i]], [b, M[(i + 1) % n]]]) for (const [y, f] of [[-0.5, 0.06], [0.95, 0.045]]) { pos.push(p[0] + w[0] * f, y, p[1] + w[1] * f); nor.push(e[0], 0, e[1]); } idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
    const me = add(pos, idx, new THREE.ShaderMaterial({ name: 'crta plime', uniforms: u, fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6,
      vertexShader: 'varying vec3 vW, vN; void main(){ vW = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `precision highp float; varying vec3 vW, vN; ${SKY_GLSL} uniform sampler2D uNoise; uniform vec3 uBody, uLightDir, uLightCol; void main(){
        vec2 q = vec2( dot( vW.xz, vec2( -vN.z, vN.x ) ), vW.y ); vec4 a = texture2D( uNoise, q / vec2( 9.0, 6.0 ) ), b = texture2D( uNoise, q / vec2( 1.7, 2.3 ) + 0.3 ); float y = vW.y + ( a.r - 0.5 ) * 0.22 + ( b.b - 0.5 ) * 0.16;
        float weed = smoothstep( 0.2, 0.04, y ), slime = smoothstep( 0.42, 0.2, y ), wet = smoothstep( 0.8, 0.36, y + ( b.g - 0.5 ) * 0.2 );
        vec3 c = mix( vec3( 0.035, 0.034, 0.028 ), vec3( 0.046, 0.052, 0.020 ), slime ); c = mix( c, mix( vec3( 0.012, 0.020, 0.006 ), vec3( 0.030, 0.042, 0.010 ), b.b ), weed ); float al = max( wet * 0.5, max( slime * 0.74, weed * 0.96 ) ) * smoothstep( 0.95, 0.8, vW.y );
        vec3 V = cameraPosition - vW; float d = length( V ); c = c * ( uBody * 0.2 + uLightCol * 0.25 * max( dot( vN, uLightDir ), 0.0 ) ); c = mix( skyBase( normalize( vec3( -V.x, 0.02 * d, -V.z ) ) ), c, hazeT( d ) ); if ( al < 0.01 ) discard; gl_FragColor = vec4( c, al );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }), group); me.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); me.renderOrder = 2; me.name = 'crta plime'; }

  yield;
  /* ---- once the boats and lamps stand: shadow and ripples around the hulls, and the lights that hang over the water */
  let hulls = null, pillars = null, lampN = 0, lampP = null, late = 0; const NL = quality.name === 'ultra' ? 220 : planar ? 140 : 50;
  const dress = () => {
    late = 2; const P = ctx.mods.props?.pools; if (!P || simple) return; const L = { boatPasara: [5.4, 2.1], boatCovered: [5.8, 2.2], boatGajeta: [7.4, 2.6], boatCruiser: [8.8, 2.9], boatSloop: [12, 3.9], boatTrawler: [20.5, 6.1], boatCatamaran: [39, 10.4], boatFerry: [89, 16.6] }, list = P.some(p => p.name === 'hullContact') ? [] : P.filter(p => L[p.name] && p.mats && p.n); // props draw their own contact shadow
    const n = list.reduce((s, p) => s + p.n, 0); if (n) { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); hulls = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ name: 'trup u moru', uniforms: u, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -20,
        vertexShader: `attribute vec2 aDim; varying vec2 vP, vD; varying vec3 vW; void main(){ vD = aDim; vP = position.xz * ( aDim + 3.2 ); vec4 w = instanceMatrix * vec4( vP.x, 0.012, vP.y, 1.0 ); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `precision highp float; varying vec2 vP, vD; varying vec3 vW; ${SKY_GLSL} uniform sampler2D uNoise; uniform vec3 uBody; uniform float uTime; void main(){
          vec2 h = vD * 0.5; float taper = 1.0 - 0.6 * pow( min( abs( vP.y ) / h.y, 1.0 ), 3.0 ); vec2 q = abs( vP ) - vec2( h.x * taper, h.y ) * 0.94; float e = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ), n = texture2D( uNoise, vW.xz / 3.1 + uTime * 0.01 ).b;
          float ao = 0.72 * exp( -max( e, 0.0 ) * 3.4 ), ln = smoothstep( 0.16, 0.02, abs( e - 0.03 + ( n - 0.5 ) * 0.22 ) ) * smoothstep( 0.45, 0.7, n ) * 0.3, rp = sin( e * 9.0 - uTime * 3.4 + n * 5.0 ) * exp( -max( e, 0.0 ) * 1.5 ) * 0.1; if ( e < -0.6 ) discard;
          vec3 c = mix( vec3( 0.0045, 0.0085, 0.0070 ), vec3( 0.13, 0.15, 0.15 ), clamp( ln * 1.6 + max( rp, 0.0 ) * 1.2, 0.0, 1.0 ) ) * uBody; float a = clamp( ao + ln + abs( rp ), 0.0, 0.9 ) * smoothstep( 1.4, 0.5, e ); float d = distance( cameraPosition, vW ); a *= smoothstep( 420.0, 160.0, d ); if ( a < 0.01 ) discard; gl_FragColor = vec4( c, a );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }), n); const dim = new Float32Array(n * 2), M4 = new THREE.Matrix4(); let k = 0; for (const p of list) for (let i = 0; i < p.n; i++) { M4.fromArray(p.mats, i * 16); M4.elements[13] = 0; hulls.setMatrixAt(k, M4); dim[k * 2] = L[p.name][1]; dim[k++ * 2 + 1] = L[p.name][0]; }
      g.setAttribute('aDim', new THREE.InstancedBufferAttribute(dim, 2)); hulls.frustumCulled = false; hulls.matrixAutoUpdate = false; hulls.renderOrder = 2; hulls.name = 'trup u moru'; sea.add(hulls); }
    const src = scene.getObjectByName('props:lampglow')?.geometry.attributes.position; if (!src) return; const keep = []; for (let i = 0; i < src.count; i++) { const x = src.getX(i), y = src.getY(i), z = src.getZ(i); if (y > 26) continue; let ok = false; for (let a = 0; a < 16 && !ok; a++) for (const r of [8, 18, 30, 42]) if (map.dist(x + Math.cos(a * 0.3927) * r, z + Math.sin(a * 0.3927) * r) > 1) { ok = true; break; } if (ok) keep.push(x, y, z); }
    lampP = keep; lampN = keep.length / 3; if (!lampN) return;
    const SG = 10, pos = [], idx = []; for (let i = 0; i <= SG; i++) pos.push(-1, i / SG, 0, 1, i / SG, 0); for (let i = 0; i < SG; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.setAttribute('aLamp', new THREE.InstancedBufferAttribute(new Float32Array(NL * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0;
    // one narrow strip of water per lamp: exactly the area whose facets can mirror that lamp into the eye. Same surface function as the sea, so the light breaks on the same ripples
    pillars = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'odsjaj lampi', uniforms: u, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, defines: { FRAMES: defs.FRAMES },
      vertexShader: `attribute vec3 aLamp; varying vec3 vW, vL; uniform float uAmp, uRain; void main(){ vL = aLamp; vec2 c = cameraPosition.xz, dv = aLamp.xz - c; float D = max( length( dv ), 1.0 ), Cy = max( cameraPosition.y, 0.3 ), Ly = aLamp.y, s = 3.0 * ( 0.055 + 0.1 * uAmp + 0.03 * uRain ); dv /= D;
        float x0 = min( Cy / tan( min( 2.0 * s + Ly / D, 1.4 ) ), D * 0.9 ), x1 = max( D - Ly / tan( min( 2.0 * s + Cy / D, 1.4 ) ), x0 + 0.5 ), x = mix( x0, x1, position.y * position.y ), r = max( D - x, 0.5 );
        float w = s * ( Cy / length( vec2( x, Cy ) ) + Ly / length( vec2( r, Ly ) ) ) / ( 1.0 / x + 1.0 / r ); vW = vec3( c.x + dv.x * x - dv.y * position.x * w, 0.012, c.y + dv.y * x + dv.x * position.x * w );
        vec4 v = viewMatrix * vec4( vW, 1.0 ); v.xyz *= 1.0 - min( 0.02, 0.4 / max( -v.z, 1.0 ) ); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `precision highp float; varying vec3 vW, vL; ${SKY_GLSL} ${SURF} uniform float uNight; void main(){ vec3 V = cameraPosition - vW; float d = length( V ); V /= d; Surf s = surface( vW.xz, d ); if ( s.shore < 0.05 ) discard; vec3 l = vL - vW; float r = length( l ); l /= r; vec3 H = normalize( V + l ); vec2 z = -H.xz / H.y - s.g; float vs = s.var + 0.0004 + uRain * 0.004, h4 = H.y * H.y; h4 *= h4;
        float F = 0.02 + 0.98 * pow( 1.0 - max( dot( V, H ), 0.0 ), 5.0 ), k = F * exp( -0.5 * dot( z, z ) / vs ) / ( 6.2832 * vs * 4.0 * h4 * max( V.y, sqrt( vs ) * 0.8 + 0.03 ) ); vec3 c = vec3( 1.0, 0.74, 0.46 ) * uNight * min( 44.0 * k / ( r * r ), 5.0 ) * hazeT( d ); if ( c.r < 0.0015 ) discard; gl_FragColor = vec4( c, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })); pillars.frustumCulled = false; pillars.matrixAutoUpdate = false; pillars.renderOrder = 3; pillars.visible = false; pillars.name = 'odsjaj lampi'; sea.add(pillars);
  };
  let lampT = 0; const ord = []; const lamps = () => { if (!pillars) return; const on = u.uNight.value > 0.03 && camera.position.y < 160; pillars.visible = on; if (!on || lampT-- > 0) return; lampT = 20; const e = camera.matrixWorld.elements, cx = camera.position.x, cz = camera.position.z; ord.length = 0;
    for (let i = 0; i < lampN; i++) { const dx = lampP[i * 3] - cx, dz = lampP[i * 3 + 2] - cz, d = Math.hypot(dx, dz); if (d > 1300 || (d > 60 && -(dx * e[8] + dz * e[10]) < 0.2 * d)) continue; ord.push([d, i]); } ord.sort((a, b) => a[0] - b[0]); const A = pillars.geometry.attributes.aLamp, k = Math.min(NL, ord.length); for (let i = 0; i < k; i++) { const o = ord[i][1] * 3; A.setXYZ(i, lampP[o], lampP[o + 1], lampP[o + 2]); } A.needsUpdate = true; pillars.geometry.instanceCount = k; };

  /* ---- wind: waves run where the wind blows; when it turns, the sea calms down first and then builds from the new side */
  const wind = () => { const w = ctx.mods.environment?.wind; if (!w) return; const l = Math.hypot(w.x, w.z); if (l < 0.05) return; const D = u.uWindD.value, x = w.x / l, z = w.z / l; D.z += (l - D.z) * 0.02; if (x * D.x + z * D.y < 0.985) { D.x = x; D.y = z; } };

  /* ---- planar mirror: half-resolution image of what stands around the water, every third frame (second on ultra) but never together with a far shadow box, and only while water is in view close by. Its subject is a stand-in: mirrorset.js */
  const ultra = quality.name === 'ultra', every = ultra ? 2 : 3; let set = null, wait = 9; const region = lend(ctx, LAYER, /^(expansion-(walls|roofs)|Kvarner)$/, 240); /* outside the centre: houses and slopes of the region itself */
  let rt = null, vc = null, n = 0, seen = 0; const plane = new THREE.Plane(), v4 = new THREE.Vector4(), q4 = new THREE.Vector4(), cc = new THREE.Color();
  let planeY = 0, lent = 7; const nowhere = new THREE.Vector3(); /* the middle of the centre: from there the harbour mirrors what it always did */ const waterAhead = () => { let best = 1e9; const e = camera.matrixWorld.elements, x = camera.position.x, z = camera.position.z, a = Math.atan2(-e[10], -e[8]), hf = Math.atan(Math.tan(camera.fov * 0.00872665) * camera.aspect) + 0.05; for (let i = -4; i <= 4; i++) { const b = a + hf * i / 4, c = Math.cos(b), s = Math.sin(b); for (let r = 3; r < 390; r *= 1.42) if (ground.isWater(x + c * r, z + s * r)) { const l = levelAt(x + c * r, z + s * r); if (r < best) { best = r; planeY = l; } break; } } return best < 1e9; };
  const mirrored = function* () { const s = yield* mirrorSteps(ctx, map.dist); group.add(set = s); for (const o of ctx.mods.environment?.group?.children ?? []) if (o.name === 'okolica') for (const c of o.children) if (c.name === 'planine' || c.name === 'okolica') c.layers.enable(LAYER); scene.traverse(o => { if (o.isLight) o.layers.enable(LAYER); }); };
  /** what the first pictures would otherwise build at once; a generator */
  const prepare = function* () { if (!ctx.mods.props?.pools) return; if (late < 2) dress(); yield; if (planar && !set) yield* mirrored(); };
  const mirror = (near, hold = false) => { // hold: a flash of lightning needs the frame for its shadows
    const EVERY = every * (sky.u && ctx.shared.uRain?.value > 0.5 ? 2 : 1); // rain breaks the picture up anyway
    if (late < 2 && ctx.mods.props?.pools && ++late > 1) dress(); wind(); lamps(); if (!planar || !Number.isFinite(camera.position.x + camera.position.y + camera.position.z + camera.quaternion.w)) return;
    camera.updateMatrixWorld(); if (near && !(n & 7)) seen = waterAhead() ? 1 : 0; n++; wait++; const on = near && seen; u.uReflOn.value = Math.min(1, Math.max(0, u.uReflOn.value + (on && rt ? 0.12 : -0.12)));
    if (!set && late > 1) whole(mirrored());
    const first = set && !rt; if (!set || (!first && (!on || hold || wait < EVERY || (wait < EVERY + 3 && ctx.mods.environment?.csm?.plan.some(i => i > 1))))) return; wait = 0; // the first one runs behind the loading screen and compiles the shaders
    const w = Math.min(1100, renderer.domElement.width >> 1), h = Math.min(620, renderer.domElement.height >> 1);
    if (!rt) { rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); vc = new THREE.PerspectiveCamera(); vc.matrixAutoUpdate = false; vc.matrixWorldAutoUpdate = false; vc.layers.set(LAYER); u.uRefl.value = rt.texture; u.uReflZ.value = rt.depthTexture; }
    else if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    if (!(++lent & 7)) region(ctx.ground.region?.outside(camera.position.x, camera.position.z) ? camera.position : nowhere);
    const e = camera.matrixWorld.elements; vc.matrixWorld.copy(camera.matrixWorld); const o = vc.matrixWorld.elements; o[1] = -e[1]; o[5] = -e[5]; o[9] = -e[9]; o[13] = 2 * planeY - e[13]; u.uReflY.value = planeY; o[4] *= -1; o[5] *= -1; o[6] *= -1; // reflect in y = 0, then flip the up axis so winding stays right
    vc.matrixWorldInverse.copy(vc.matrixWorld).invert(); vc.projectionMatrix.copy(camera.projectionMatrix); u.uReflH.value = h * 0.5 * camera.projectionMatrix.elements[5];
    plane.set(v4.set(0, 1, 0, 0), 0.02 - planeY).applyMatrix4(vc.matrixWorldInverse); const p = vc.projectionMatrix, pe = p.elements; v4.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    q4.set((Math.sign(v4.x) + pe[8]) / pe[0], (Math.sign(v4.y) + pe[9]) / pe[5], -1, (1 + pe[10]) / pe[14]); v4.multiplyScalar(2 / v4.dot(q4)); pe[2] = v4.x; pe[6] = v4.y; pe[10] = v4.z + 1; pe[14] = v4.w; vc.projectionMatrixInverse.copy(p).invert();
    u.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(vc.matrixWorldInverse); u.uReflI.value.copy(vc.matrixWorld).multiply(vc.projectionMatrixInverse);
    const sa = renderer.shadowMap.autoUpdate, sn = renderer.shadowMap.needsUpdate, mu = scene.matrixWorldAutoUpdate, pt = renderer.getRenderTarget(), ca = renderer.getClearAlpha(), bg = scene.background; renderer.getClearColor(cc); renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = scene.matrixWorldAutoUpdate = false; scene.background = null;
    renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, vc); renderer.setRenderTarget(pt); renderer.setClearColor(cc, ca); renderer.shadowMap.autoUpdate = sa; renderer.shadowMap.needsUpdate = sn; scene.matrixWorldAutoUpdate = mu; scene.background = bg;
  };
  group.userData.ms = Math.round(performance.now() - T0); return { group, u, far, mirror, prepare, get mirrorStats() { return set?.userData.stats; } };
}
