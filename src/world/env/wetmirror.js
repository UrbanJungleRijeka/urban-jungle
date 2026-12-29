// Wet ground: the film of water mirrors facades, sky, lamps and the car. On rough asphalt the image is smeared vertically; in a puddle it is sharp, with rings in rain and waves behind the tyres.
// A ray is followed through the picture first (screen space, perspective-correct steps, halved to the pixel). Where the picture has no answer it goes on through the height map of the city
// (ambient.js): a house stands there -> its colour from the street cube (local.js); nothing stands there -> sky. So facades never turn into pale sky at the edge of the frame.
// The materials leave their own sky reflection out on wet ground (ujWetM in ambient.js): the mirror image is added exactly once. Puddles: puddles.js, at the same places as in the ground shader.
import * as THREE from 'three';
import { Effect, EffectAttribute, BlendFunction } from 'postprocessing';
import { PUDDLE_GLSL } from './puddles.js';
import { SOAK } from './ambient.js';

/** The height map of the city ends with the handmade centre. For the region around it a small map with the same four layers (roof, ground, house, soak) travels with the camera: torus addressing,
 *  so only the ground that comes into view is worked out, block by block. It asks the same ground and the same walls as the wheels do. Only while the road is wet and the edge of the centre is in reach. */
const CELL = 2.5, BLOCK = 8, BLOCKS = 20, NC = BLOCK * BLOCKS, SPAN = NC * CELL, BL = BLOCK * CELL;
class Outskirts {
  constructor(ctx) {
    this.ctx = ctx; const fine = ctx.renderer.extensions.has('OES_texture_float_linear'); this.half = fine ? null : new Uint16Array(NC * NC * 4); this.d = new Float32Array(NC * NC * 4);
    const t = this.t = new THREE.DataTexture(this.half ?? this.d, NC, NC, THREE.RGBAFormat, fine ? THREE.FloatType : THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.name = 'visine oko auta';
    this.has = new Array(BLOCKS * BLOCKS).fill(''); this.c = new THREE.Vector3(0, 0, 0); this.near = []; this.cut = []; this.x = this.z = NaN; this.todo = [];
  }
  /** one block: ground and soak from the ground itself, houses from their walls (inside: an odd number of walls on both sides) */
  fill(bi, bj) {
    const { ground, colliders } = this.ctx, x0 = bi * BL, z0 = bj * BL, D = this.d, wrap = v => ((v % NC) + NC) % NC, W = this.near, cut = this.cut;
    colliders?.query(x0 + BL / 2, z0 + BL / 2, 80, -1e4, 1e4, W); let n = 0; for (const o of W) if (o.t === 0 && o.kind === 'building' && o.y1 - o.y0 > 5.5 && Math.min(o.az, o.bz) < z0 + BL && Math.max(o.az, o.bz) > z0) W[n++] = o; W.length = n; // lower ones are garden walls and signs
    for (let j = 0; j < BLOCK; j++) { const z = z0 + (j + 0.5) * CELL; cut.length = 0; for (const o of W) if ((o.az > z) !== (o.bz > z)) cut.push(o.ax + (o.bx - o.ax) * (z - o.az) / (o.bz - o.az), o.y0, o.y1);
      for (let i = 0; i < BLOCK; i++) { const x = x0 + (i + 0.5) * CELL; let l = 0, r = 0, a = -1, b = -1; for (let k = 0; k < cut.length; k += 3) if (cut[k] < x) { l++; if (a < 0 || cut[k] > cut[a]) a = k; } else { r++; if (b < 0 || cut[k] < cut[b]) b = k; }
        const y = ground.heightAt(x, z), k = (wrap(bj * BLOCK + j) * NC + wrap(bi * BLOCK + i)) * 4, roof = c => cut[c + 2] - 0.45 * Math.min(20, Math.max(2.5, y - cut[c + 1])); /* the walls reach into the ground by a margin, and by 0.45 of it over the eaves (expansion/buildings.js) */ let h = l & r & 1, top = h ? Math.min(roof(a), roof(b)) : 0; if (top < y + 2) h = 0; D[k] = h ? top : y; D[k + 1] = y; D[k + 2] = h ? 1 : 0; D[k + 3] = h ? 1 : (SOAK[ground.surfaceAt(x, z)] ?? 255) / 255; } }
    if (this.half) for (let j = 0; j < BLOCK; j++) { const k = (wrap(bj * BLOCK + j) * NC + wrap(bi * BLOCK)) * 4; for (let i = k; i < k + BLOCK * 4; i++) this.half[i] = THREE.DataUtils.toHalfFloat(D[i]); }
  }
  /** c: middle of what is known, z: how far from there. Nothing known: 0, the old map answers */
  feed(p) {
    const R = this.ctx.ground.region; if (!R || R.gap(p.x, p.z) === 0 && !R.outside(p.x + 170, p.z) && !R.outside(p.x - 170, p.z) && !R.outside(p.x, p.z + 170) && !R.outside(p.x, p.z - 170)) { this.c.z = 0; return; }
    const x = Math.round(p.x / BL), z = Math.round(p.z / BL), H = BLOCKS / 2;
    if (x !== this.x || z !== this.z || this.c.z === 0) { this.x = x; this.z = z; const T = this.todo; T.length = 0; for (let j = z - H; j < z + H; j++) for (let i = x - H; i < x + H; i++) { const k = (((j % BLOCKS) + BLOCKS) % BLOCKS) * BLOCKS + ((i % BLOCKS) + BLOCKS) % BLOCKS, id = i + ',' + j; if (this.has[k] !== id) T.push({ i, j, k, id, d: Math.max(Math.abs(i + 0.5 - x), Math.abs(j + 0.5 - z)) }); } T.sort((a, b) => b.d - a.d); }
    const T = this.todo; if (T.length) { const t0 = performance.now(); while (T.length && (performance.now() - t0 < 0.8 || T.at(-1).d < 2.5)) { const b = T.pop(); this.fill(b.i, b.j); this.has[b.k] = b.id; } this.t.needsUpdate = true; }
    this.c.set(x * BL, z * BL, (T.length ? T.at(-1).d - 0.5 : H) * BL - CELL);
  }
}

export class WetMirror extends Effect {
  constructor(env, steps, span) {
    const GRAIN = steps > 24, LINES = GRAIN; // high and ultra: the film follows the grain of the stone, and the darker wet asphalt spares its painted lines; medium keeps the plain film
    const amb = env?.ambient, m = amb?.u.ujMap.value ?? new THREE.Vector4(0, 0, 1, 1), V2 = v => `vec2( ${v[0]}, ${v[1]} )`, U = v => new THREE.Uniform(v), pu = env?.puddles?.u;
    // the map at a place: the city's own inside the centre, the travelling one outside. What that one does not know yet holds no water and hides nothing
    const HIGH = /* glsl */`uniform highp sampler2D uOut; uniform vec3 uOutC;
      bool outer( vec2 p ) { return uOutC.z > 0.0 && any( greaterThan( abs( p - ${V2([(m.x + 0.5 / m.z).toFixed(1), (m.y + 0.5 / m.w).toFixed(1)])} ), ${V2([(0.5 / m.z - 2).toFixed(1), (0.5 / m.w - 2).toFixed(1)])} ) ); }
      vec4 high( vec2 p ) { vec4 q = vec4( -1e4, -1e4, 0.0, 0.0 ); if ( outer( p ) ) { vec2 a = abs( p - uOutC.xy ); float k = uOutC.z - max( a.x, a.y ); if ( k > 0.0 ) { q = textureLod( uOut, p / ${SPAN.toFixed(1)}, 0.0 ); q.a *= smoothstep( 0.0, 20.0, k ); } }
        else q = textureLod( uHigh, ( p - ${V2([m.x.toFixed(1), m.y.toFixed(1)])} ) * ${V2([m.z.toExponential(8), m.w.toExponential(8)])}, 0.0 ); return q; }
      // The travelling map knows one level only. Where roads cross, the level that is seen may lie well below or above it: then that is a carriageway, on or under a bridge. The step between two levels is no slope of the road
      float soak( vec3 W ) { vec4 q = high( W.xz ); return outer( W.xz ) && q.g > -1e3 ? mix( q.a, 1.0, smoothstep( 1.2, 2.2, abs( W.y - q.g ) ) ) : q.a; }
      float slope( vec2 p, vec2 gr ) { return outer( p ) ? smoothstep( 0.7, 0.4, length( gr ) ) : 1.0; }`;
    const HELP = /* glsl */`bool onCar( vec3 W ) { vec3 c = abs( ( uCarInv * vec4( W, 1.0 ) ).xyz - vec3( 0.0, 1.01, 0.0 ) ); return uCarOn > 0.5 && c.x < 1.1 && c.y < 0.86 && c.z < 2.3; } // from 15 cm up: a leaning car must not claim the road beside it
      vec3 vpos( vec2 uv, float z ) { vec4 p = uProjInv * vec4( uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }
      float hh( vec2 p ) { vec3 a = fract( vec3( p.xyx ) * 0.1031 ); a += dot( a, a.yzx + 33.33 ); return fract( ( a.x + a.y ) * a.z ); }
      float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f *= f * ( 3.0 - 2.0 * f ); return mix( mix( hh( i ), hh( i + vec2( 1, 0 ) ), f.x ), mix( hh( i + vec2( 0, 1 ) ), hh( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      float vz( vec2 q ) { return -uProj[ 3 ][ 2 ] / ( textureLod( depthBuffer, q, 0.0 ).r * 2.0 - 1.0 + uProj[ 2 ][ 2 ] ); } // from the live projection: cameras change their near plane
      float above( vec3 X ) { return X.y - high( X.xz ).g; } // height over the ground
      vec2 toUv( vec3 q ) { vec4 s = uProj * vec4( q, 1.0 ); return s.xy / s.w * 0.5 + 0.5; }`;
    // the low spots of the road are only known in the centre: outside, its last row would be drawn out into stripes, there the noise alone decides
    const SPOT = 'textureLod( uPs, ( p - uPm.xy ) * uPm.zw, 0.0 ).a', LOW = PUDDLE_GLSL.replace(SPOT, `( outer( p ) ? 0.45 : ${SPOT} )`); if (LOW === PUDDLE_GLSL) console.error('wet mirror: the puddle shader has changed');
    const GR = /* glsl */`vec2 gr = vec2( high( ( W + vec3( 3.0, 0.0, 0.0 ) ).xz ).g - high( ( W + vec3( -3.0, 0.0, 0.0 ) ).xz ).g, high( ( W + vec3( 0.0, 0.0, 3.0 ) ).xz ).g - high( ( W + vec3( 0.0, 0.0, -3.0 ) ).xz ).g ) / 6.0; gr *= slope( W.xz, gr ) * min( 1.0, 0.25 / max( length( gr ), 1e-4 ) ) * smoothstep( 0.8, 0.35, abs( above( W ) ) );`;
    // where the picture has no answer: through the height map of the city. Rw: direction in the world, pud: 0 rough ground, 1 a puddle
    const BACK = /* glsl */`vec3 behind( vec3 W, vec3 Rw, float pud ) {
          vec3 sky = mix( uHor, uZen, smoothstep( 0.02, 0.7, Rw.y ) );
          if ( uFlash > 0.001 ) { float da = acos( clamp( dot( normalize( Rw.xz + 1e-5 ), normalize( uBolt.xz + 1e-5 ) ), -1.0, 1.0 ) ), wb = mix( 0.045, 0.013, pud ); sky += uFlash * ( vec3( 0.55, 0.6, 0.8 ) * ( 0.10 + 0.55 * exp( -da * da * 4.0 ) ) + vec3( 0.80, 0.87, 1.0 ) * 6.0 * exp( -da * da / ( wb * wb ) ) * smoothstep( uBolt.y * 1.1, uBolt.y * 0.7, Rw.y ) ); } // lightning: the lit cloud, and the channel as a bright line down the road
          /* no noise in the start of the ray: it printed a dot screen where only some of the rays met a wall; only the smear below keeps it, nine taps filter it */ float wall = 0.0, s = 2.6; for ( int i = 0; i < 18; i ++ ) { vec3 X = W + Rw * s; vec4 q = high( X.xz ); wall = max( wall, smoothstep( 0.1, 0.9, q.b ) * smoothstep( -0.8 - 0.03 * s, 1.2 + 0.03 * s, q.r - X.y ) ); s *= 1.24; }
          vec3 Pp = W - uProbe.xyz; float dl = length( Pp ), on = uLocOn * smoothstep( 95.0, 40.0, dl ); Pp *= min( 1.0, 0.86 * uProbe.w / max( dl, 0.01 ) ); float bb = dot( Pp, Rw ); vec3 dir = Pp + Rw * ( sqrt( max( bb * bb + uProbe.w * uProbe.w - dot( Pp, Pp ), 0.0 ) ) - bb ), loc = textureLod( uLoc, vec3( dir.x, max( dir.y * 0.7, 0.8 ), dir.z ), 3.0 ).rgb * uLocI;
          vec3 back = mix( sky, mix( sky * vec3( 0.36, 0.33, 0.3 ), min( loc, sky * 0.7 ), on * 0.2 ), wall ); /* only a fifth of the real, dark fronts: a wet pavement by day must not turn black */
          if ( pud > 0.02 ) back = mix( back, mix( back, min( textureLod( uLoc, vec3( dir.x, max( dir.y, 0.4 ), dir.z ), 1.0 ).rgb * uLocI, vec3( 6.0 ) ), on ), pud ); return back; } // a puddle shows the houses themselves`;
    // one ray through the picture, and what it meets, smeared by the roughness: sets c and edge
    // reach, keep: how far the ray goes, and up to which part of its way a find counts in full (what lies further fades into the map of the city); deep: how much a find may lie behind the ray, per metre of its step. Long steps need more, or a flat roof slips through
    const RAY = (reach, keep, deep) => /* glsl */`float len = ${reach}; if ( P.z + R.z * len > -0.12 ) len = ( -0.12 - P.z ) / R.z; vec3 Q = P + R * len; vec2 a = uv, b = toUv( Q ); float ka = 1.0 / P.z, kb = 1.0 / Q.z; vec2 hit = vec2( -1.0 ); float th = 0.0, dark = 1.0, side = 0.0, last = 0.0, thin = 1.0;
        { vec2 d = b - a; float f = 1.0; if ( b.x < 0.0 ) f = min( f, a.x / -d.x ); if ( b.x > 1.0 ) f = min( f, ( 1.0 - a.x ) / d.x ); if ( b.y > 1.0 ) f = min( f, ( 1.0 - a.y ) / d.y ); if ( b.y < 0.0 ) f = min( f, a.y / -d.y ); b = a + d * f; kb = mix( ka, kb, f ); }
        float s0 = 0.0, z0 = P.z; for ( int i = 0; i < ${steps}; i ++ ) { float s = ( float( i ) + ph ) / ${steps}.0; s *= 0.35 + 0.65 * s; vec2 q = mix( a, b, s ); float z = 1.0 / mix( ka, kb, s ), sz = vz( q ), thick = 0.6 + ${deep} * abs( z - z0 ) + 0.02 * D;
        if ( z < sz - 0.03 && z > sz - thick ) { float lo = s0, hi = s; for ( int k = 0; k < 5; k ++ ) { float m = 0.5 * ( lo + hi ); if ( 1.0 / mix( ka, kb, m ) < vz( mix( a, b, m ) ) - 0.02 ) hi = m; else lo = m; } vec2 h = mix( a, b, hi ); float hz = vz( h ), rz = 1.0 / mix( ka, kb, hi );
        vec3 hv = vpos( h, textureLod( depthBuffer, h, 0.0 ).r ), hw = ( uCam * vec4( hv, 1.0 ) ).xyz; if ( abs( hz - rz ) < 0.6 + 0.05 * abs( rz ) && ( onCar( hw ) || ( hw.y - W.y > 0.05 + 0.008 * D && above( hw ) > 0.1 + 0.006 * D ) ) ) { /* never the road itself: at a distance half a pixel of it is half a metre deep */ hit = h; last = hi; th = distance( hv, P ); if ( onCar( hw ) ) side = abs( ( uCarInv * vec4( hw, 1.0 ) ).x ); else { vec2 o = vec2( 0.0045 * resolution.y / resolution.x, 0.0045 ); float e = 0.8 + 0.04 * abs( hz ); // a rail or a post, only a few pixels thin, is hit by one ray and missed by the next: show it as a faint shade, not as a row of dots
        if ( ( hz - vz( h + vec2( o.x, 0.0 ) ) > e && hz - vz( h - vec2( o.x, 0.0 ) ) > e ) || ( hz - vz( h + vec2( 0.0, o.y ) ) > e && hz - vz( h - vec2( 0.0, o.y ) ) > e ) ) thin = 0.3; } break; } }
        else if ( z < sz && onCar( ( uCam * vec4( P + R * ( ( z - P.z ) / min( R.z, -1e-3 ) ), 1.0 ) ).xyz ) ) { hit = q; th = 1.0; dark = 0.3; side = abs( ( uCarInv * uCam * vec4( P + R * ( ( z - P.z ) / min( R.z, -1e-3 ) ), 1.0 ) ).x ); break; } // behind the skin of the car: its dark underside, not the street beyond it
        s0 = s; z0 = z; }
        edge = hit.x < 0.0 ? 0.0 : smoothstep( 0.0, 0.1, hit.x ) * smoothstep( 1.0, 0.9, hit.x ) * smoothstep( 1.0, 0.8, hit.y ) * mix( smoothstep( 1.0, 0.55, side ), smoothstep( 1.09, 0.98, side ), pud ) * smoothstep( 1.0, ${keep}, last ) * thin; // the mirrored car has no hard outline on rough asphalt
        float far_ = clamp( th / 9.0, 0.12, 1.0 ), spread = ( mix( 0.11, 0.006, sqrt( pud ) ) ) * far_, wob = ( vn( W.xz * 7.0 ) - 0.5 ) * 0.006 * far_ * ( 1.0 - pud ); if ( edge > 0.001 ) { float w = 0.0, gap = 0.25 * spread * resolution.y, lod = max( log2( max( gap, 1.0 ) ) - 2.0, 0.0 ), sm = smoothstep( 2.0, 6.0, gap ); /* the further apart the taps, the smaller the copy of the picture they read: a lit window between two taps is not lost, so no screen of dots */ // sharp where things touch the ground, longer smears from further up
        for ( int i = 0; i < 9; i ++ ) { float o = ( float( i ) - 4.0 + j - 0.5 ) / 4.0, k = 1.0 - 0.75 * abs( o ); vec2 su = clamp( hit + vec2( wob + sin( float( i ) * 2.4 + j * 0.5 ) * ( 0.003 * ( 1.0 - 0.9 * pud ) + 0.14 * spread ), o * spread ), 0.002, 0.998 ); vec3 s = sm < 1.0 ? min( textureLod( inputBuffer, su, 0.0 ).rgb, vec3( 7.0 ) ) : vec3( 0.0 ); if ( sm > 0.0 ) s = mix( s, textureLod( uSmall, su, lod ).rgb, sm ); c += k * s; w += k; } c *= dark / w; }`;
    super('WetMirror', /* glsl */`
      uniform samplerCube uLoc; uniform sampler2D uHigh, uWake, uSmall, uHalf; uniform vec4 uProbe, uWakeC; uniform float uTail, uLocOn, uLocI, uWetness, uCarOn, uRainy, uNow; uniform vec3 uHor, uZen, uUp; uniform vec4 uBolt; uniform float uFlash; uniform vec2 uWind; uniform mat4 uProj, uProjInv, uCam, uCarInv;
      ${HIGH}
      ${LOW}
      ${HELP}
      ${BACK}
${LINES ? `      // how many times brighter than the place q beside it, mist aside. b: cover of the mist there, m: light of mist at the least and at the most. What hangs before both is taken off both; what more cover here can explain is no paint
      float over( float l, float v, vec4 q, vec2 m ) { float y = dot( q.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), b = 1.0 - q.a, s = min( m.x * b, 0.6 * y ); return ( l - s - m.y * max( 0.0, v - b ) ) / max( y - s, 1e-4 ); }
` : ''}      void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) {
        outputColor = vec4( inputColor.rgb, 1.0 ); /* alpha ends here: the canvas has it too */ float veil = clamp( 1.0 - inputColor.a, 0.0, 1.0 ); /* what hangs before the ground here: mist and smoke leave their cover in alpha (vehicle/fx.js) */ if ( depth > 0.99999 ) return; vec3 P = vpos( uv, depth ); float D = length( P ); vec3 W = ( uCam * vec4( P, 1.0 ) ).xyz; if ( D > 160.0 || W.y < 0.5 || onCar( W ) ) return; vec2 ex = vec2( texelSize.x, 0.0 ), ey = vec2( 0.0, texelSize.y );
        vec3 xa = vpos( uv + ex, readDepth( uv + ex ) ) - P, xb = P - vpos( uv - ex, readDepth( uv - ex ) ), ya = vpos( uv + ey, readDepth( uv + ey ) ) - P, yb = P - vpos( uv - ey, readDepth( uv - ey ) ); // nearer neighbour on each axis: no stair steps along kerbs and quays
        vec3 N = cross( abs( xa.z ) < abs( xb.z ) ? xa : xb, abs( ya.z ) < abs( yb.z ) ? ya : yb ); float nl = length( N ); if ( nl < 1e-12 ) return; N /= nl; if ( N.z < 0.0 && dot( N, P ) > 0.0 ) N = -N;
        float up = dot( N, uUp ), flatK = smoothstep( 0.965, 0.99, up );
vec2 gr = vec2( 0.0 ); float trust = 1.0; if ( up > 0.8 ) { gr = vec2( high( ( W + vec3( 3.0, 0.0, 0.0 ) ).xz ).g - high( ( W + vec3( -3.0, 0.0, 0.0 ) ).xz ).g, high( ( W + vec3( 0.0, 0.0, 3.0 ) ).xz ).g - high( ( W + vec3( 0.0, 0.0, -3.0 ) ).xz ).g ) / 6.0; trust = slope( W.xz, gr ); flatK = mix( flatK, smoothstep( 0.965, 0.99, inversesqrt( 1.0 + dot( gr, gr ) ) ) * smoothstep( 0.80, 0.92, up ), trust * smoothstep( 0.8, 0.35, abs( above( W ) ) ) ); } // on the ground the smooth slope of the map decides, not the single triangle: on a bank one triangle was wet and the next one dry, with a hard edge between them
        flatK = max( flatK, smoothstep( 8.0, 22.0, D ) * smoothstep( 0.3, 0.6, up ) * smoothstep( 0.8, 0.35, abs( above( W ) ) ) ); // far away a normal taken from depth is mostly noise: there the map of the ground decides
        if ( flatK <= 0.0 ) return; flatK *= smoothstep( 0.5, 0.7, W.y ) * smoothstep( 160.0, 60.0, D );
        float sk = soak( W ), pud = puddle( W.xz + ( D < 40.0 ? ( vec2( vn( W.xz * 5.0 ), vn( W.zx * 5.0 + 9.0 ) ) - 0.5 ) * 0.22 + ( vec2( vn( W.xz * 19.0 ), vn( W.zx * 19.0 + 5.0 ) ) - 0.5 ) * 0.05 : vec2( 0.0 ) ), sk, D ) * smoothstep( 0.0, 0.5, flatK ), raw = pud, sun = smoothstep( 0.06, 0.25, dot( uHor, vec3( 0.2126, 0.7152, 0.0722 ) ) ), rim = mix( smoothstep( 0.0, 0.3, raw ), smoothstep( 0.14, 0.40, raw ), sun ); pud *= pud * ( 3.0 - 2.0 * pud ); pud = mix( smoothstep( 0.12, 1.0, pud ), smoothstep( 0.30, 0.54, raw ), sun ); /* by day the water ends within a hand's breadth or two; at night the soft edge stays */ // sk: 1 asphalt, a third paving, 0 soil
        vec2 wk = vec2( 0.0 ); if ( uWakeC.w > 0.5 && max( abs( W.x - uWakeC.x ), abs( W.z - uWakeC.y ) ) < uWakeC.z * 0.48 ) wk = textureLod( uWake, W.xz / uWakeC.z, 0.0 ).rg; // where the tyres ran: film pressed away, water in motion
        float film = uWetness * ( 1.0 - 0.72 * wk.r ), nearK = smoothstep( 26.0, 7.0, D );
        vec2 sl = vec2( 0.0 ); if ( pud > 0.02 ) { // slope of the water: rings of drops, wind, tyres
          if ( uRainy > 0.02 ) sl += rings( W.xz, uNow ) * 0.11 * uRainy * nearK * nearK;
          vec2 a = W.xz * 2.7 + uWind * uNow; float n0 = vn( a ), k = 0.007 * length( uWind ) + 0.006 * uRainy; sl += vec2( vn( a + vec2( 0.35, 0.0 ) ) - n0, vn( a + vec2( 0.0, 0.35 ) ) - n0 ) * k * smoothstep( 60.0, 12.0, D );
          if ( wk.g > 0.01 ) { a = W.xz * 5.5 + vec2( uNow * 2.3, -uNow * 1.9 ); n0 = vn( a ); sl += vec2( vn( a + vec2( 0.3, 0.0 ) ) - n0, vn( a + vec2( 0.0, 0.3 ) ) - n0 ) * 0.30 * wk.g; } }
        gr *= min( 1.0, 0.25 / max( length( gr ), 1e-4 ) ) * trust * smoothstep( 0.8, 0.35, abs( above( W ) ) ); // slope of the road, not on bridges: a level mirror on a climbing road sends its rays into the road from a certain distance on, that was the saw edge across the street
${GRAIN ? '        gr += (textureLod(uPn,W.zx*.039,0.).rb-.5)*.018*(1.-pud)*(1.-smoothstep(20.,75.,D))*(1.-sun);' : ''}
        vec3 V = P / D, Nw = normalize( uUp + ( vec4( sl.x * pud - gr.x, 0.0, sl.y * pud - gr.y, 0.0 ) * uCam ).xyz ), Rr = reflect( V, Nw ), R = Rr; float nv = max( -dot( V, uUp ), 0.0 );
        // how much comes back. Rough wet stone shades its own film at flat angles, so far streets stay dark; paving drains and mirrors half as much as asphalt
        float Ff = min( 0.34 * ( 0.025 + 0.975 * pow( 1.0 - nv, 4.0 ) ), mix( 0.10, 0.24, smoothstep( 0.4, 0.9, sk ) ) ) * film * smoothstep( 0.02, 0.25, sk ), Fp = min( 0.03 + 0.97 * pow( 1.0 - max( -dot( V, Nw ), 0.0 ), 4.6 ), 0.82 ); Ff *= mix( 1.0, 0.62, smoothstep( 25.0, 90.0, D ) );
        // A thin film follows the grain of the aggregate. Use world coordinates
        // and fade its high frequencies before they shimmer near the horizon.
        float asphalt = smoothstep(0.42, 0.92, sk);
${GRAIN ? `        float lod = max(0.0, log2(max(1.0, D*D*0.012)));
        vec4 grit = textureLod(uPn, W.xz * 0.31, lod);
        // By day wide spots of more and less shine read as mist lying on the road. There the second read is the coarse share of the
        // same grain: taken off, only the single stones are left, and far away an even damp grey. At night the spots break up the streaks of the lamps.
        bool noon = sun > 0.5; float turn = abs(2.0 * sun - 1.0); // both looks fade to the same even film where they meet
        vec4 stone = textureLod(uPn, noon ? W.xz * 0.31 : W.zx * 0.039, noon ? lod + 2.5 : lod);
        float polish = noon ? mix(0.47, clamp(0.30 + (grit.b - stone.b) * 1.6, 0.0, 1.0), turn) : mix(0.47, smoothstep(0.33, 0.69, dot(vec3(grit.b, stone.g, stone.b), vec3(0.32, 0.38, 0.30))), turn);
        float coat = film * asphalt * (1.0 - pud) * (1.0 - smoothstep(16.0, 75.0, D));
` : ''}${LINES ? `        // Road marks by day: brighter than the road half a metre away on both sides, in one of four directions (the edge of a shadow is bright on one side only).
        // Paint is hardly darker under water, unlike the porous stone beside it: a racing line has to be seen in the wet. They mirror the sky like the road.
        float mark = 0.0, day = smoothstep( 0.06, 0.25, dot( uHor, vec3( 0.2126, 0.7152, 0.0722 ) ) ); if ( day * film * asphalt > 0.01 && D < 75.0 && veil < 0.6 ) { const vec3 Y = vec3( 0.2126, 0.7152, 0.0722 ); float lo = max( 0.0, log2( uProj[ 1 ][ 1 ] * 0.5 * resolution.y / D * 0.0375 ) ), l0 = min( dot( min( inputColor.rgb, vec3( 7.0 ) ), Y ), 1.15 * dot( textureLod( uSmall, uv, lo ).rgb, Y ) ); vec2 Lm = vec2( 0.28, 0.60 ) * dot( uHor, Y ); // a line, not a single bright grain
          // Most of the road leaves here after one more read: it is not brighter than the metre around it. Colours first, the eight reads of depth only where a line has been found.
          if ( over( l0, veil, textureLod( uSmall, uv, lo + 3.0 ), Lm ) > 1.1 ) for ( int i = 0; i < 4; i ++ ) { float a = float( i ) * 0.7853982 + 0.2; vec3 o = ( vec4( cos( a ) * 0.5, 0.0, sin( a ) * 0.5, 0.0 ) * uCam ).xyz; vec2 qa = toUv( P + o ), qb = toUv( P - o );
            float m = smoothstep( 1.3, 1.65, min( over( l0, veil, textureLod( uSmall, qa, lo ), Lm ), over( l0, veil, textureLod( uSmall, qb, lo ), Lm ) ) ); if ( m <= mark || vz( qa ) > P.z + o.z + 0.3 + 0.03 * D || vz( qb ) > P.z - o.z + 0.3 + 0.03 * D ) continue; /* a car or a post stands before the road there */ mark = m; } mark *= day * smoothstep( 75.0, 55.0, D ) * smoothstep( 0.6, 0.4, veil ); }
` : ''}${GRAIN ? `        Ff = mix(Ff, min(0.55, Fp * (0.22 + 0.73 * polish)), coat);
        Ff *= max(0.0, 1.0 + (noon ? (grit.r - stone.r) * turn : 0.0) * 1.1 * coat); // single stones stand out of the film
` : ''}        float F = mix( Ff, Fp, pud ) * flatK, haze = veil * ${LINES ? 'mix( 6.0, 1.0, mark )' : '6.0'}; haze /= 1.0 - veil + haze + 1e-4; /* share of this light that comes from the mist: under the same light, mist is about six times as bright as wet asphalt and as bright as paint. It hangs before the ground: the water does not darken it */ vec3 mist = inputColor.rgb * haze, dry = ( inputColor.rgb - mist ) * ( 1.0 - ${LINES ? 'mix( 0.16 + 0.22 * asphalt, 0.05, mark )' : '0.14'} * film * flatK ) * mix( vec3( 1.0 ), mix( vec3( 0.40, 0.39, 0.37 ), vec3( 0.74 ), uWetness ), rim );
${GRAIN ? `        dry *= 1.0 + coat * (0.19 - 0.38 * polish) * flatK;
` : ''}        dry *= 1.0 + ( 0.80 + uRainy * mix( 1.0, 0.3, asphalt ) ) * film * flatK * ( 1.0 - rim ) * smoothstep( 0.02, 0.25, sk ) * smoothstep( 0.06, 0.25, dot( uHor, vec3( 0.2126, 0.7152, 0.0722 ) ) )${LINES ? ' * ( 1.0 - 0.8 * mark )' : ''}; // by day the ground between the puddles is damp grey: joints and grain stay readable. Puddles, paint, soil and the night keep their dark
        if ( F < 0.006 ) { outputColor.rgb = dry + mist; return; }
        // through the picture: even steps on the screen, so nothing thin is stepped over
        float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), edge = 0.0, own = smoothstep( 0.02, 0.35, pud ), ph = 0.875; vec3 c = vec3( 0.0 );
        if ( own > 0.0 ) { // a puddle looks closely, with a ray of its own, and far: the roof of an open shed stands in no map. Known: thin light lines remain beside the mirrored posts
        ${RAY('40.0 + 9.0 * D', '0.93', '3.0')}
        }
        vec3 rough = vec3( 0.0 ); if ( own < 1.0 ) { // rough ground: four neighbours of the half-size image, each traced a little steeper than the next; those at another depth do not count
          vec4 h = vec4( 0.0 ); float tol = 0.15 + 0.004 * D * D; ivec2 pp = ivec2( gl_FragCoord.xy ), k0 = pp >> 1, od = pp & 1, k9 = textureSize( uHalf, 0 ) - 1; for ( int j = od.y - 1; j < 2; j ++ ) for ( int i = od.x - 1; i < 2; i ++ ) { ivec2 k = clamp( k0 + ivec2( i, j ), ivec2( 0 ), k9 ); vec4 n = texelFetch( uHalf, k, 0 ); /* rgb: what this cell mirrors, a: how far away it is, 0 = no ground */ if ( n.a > 0.0 ) { float g = ( od.x + abs( i ) == 0 ? 2.0 : 1.0 ) * ( od.y + abs( j ) == 0 ? 2.0 : 1.0 ) * ( 0.001 + exp( -abs( n.a + P.z ) / tol ) ); h += vec4( n.rgb, 1.0 ) * g; } }
          rough = h.a > 1e-3 ? h.rgb / h.a : vec3( -1.0 ); }
        vec3 img = own > 0.0 || rough.r < 0.0 ? mix( edge < 0.999 ? behind( W, normalize( ( uCam * vec4( Rr, 0.0 ) ).xyz ), pud ) : vec3( 0.0 ), c, edge ) : rough; if ( own > 0.0 && own < 1.0 && rough.r >= 0.0 ) img = mix( rough, img, own ); // rough ground: the half-size image has all of it
        vec3 Cc = ( uCarInv * vec4( W, 1.0 ) ).xyz; vec2 Cd = max( abs( Cc.xz ) - vec2( 0.72, 1.85 ), 0.0 ); float smear = uCarOn > 0.5 ? exp( -dot( Cd, Cd ) * 3.0 ) * smoothstep( 0.6, 0.1, abs( Cc.y ) ) : 0.0;
        vec3 red = vec3( 0.0 );
        if ( uTail > 0.0 && uCarOn > 0.5 && Cc.z > 1.7 && Cc.z < 26.0 && Cc.y < 0.6 ) { vec3 Rc = ( uCarInv * uCam * vec4( reflect( V, uUp ), 0.0 ) ).xyz; if ( Rc.z < -0.02 ) { float t = max( Cc.z - 2.0, 0.0 ) / -Rc.z; vec2 h = Cc.xy + Rc.xy * t; float wx = mix( 0.13, 0.10, pud ) + mix( 0.035, 0.012, pud ) * t, wy = mix( 0.20 + 0.42 * t, 0.10 + 0.05 * t, pud ); // the two red lamps, drawn out towards the eye by the rough stone
          if ( h.y < 0.86 ) wy = mix( 0.62, 0.22, pud ); vec2 q = vec2( ( abs( h.x ) - 0.68 ) / wx, ( h.y - 0.86 ) / wy ); red = vec3( 1.0, 0.045, 0.02 ) * uTail * exp( -dot( q, q ) ) * smoothstep( 1.7, 2.3, Cc.z ) * smoothstep( 26.0, 10.0, Cc.z ) * ( 0.75 + 0.5 * vn( W.xz * vec2( 9.0 ) ) ) * min( film + pud, 1.0 ); } }
        img *= ( 1.0 - 0.6 * smear * ( 1.0 - 0.6 * pud ) ); outputColor.rgb = mix( dry, img * ( 1.0 - veil ), F ) + mist + ( 1.0 - veil ) * ( red * ( 0.05 + F ) + uHor * ( 0.10 * pud * wk.g * wk.g * smoothstep( 0.5, 0.75, vn( W.xz * 11.0 + uNow ) ) ) ); // a little foam behind the wheels
      }`, { attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION, blendFunction: BlendFunction.SRC, uniforms: new Map([['uLoc', U(null)], ['uHigh', U(amb?.height.texture ?? null)], ['uOut', U(null)], ['uOutC', U(new THREE.Vector3())], ['uWake', U(null)], ['uSmall', U(null)], ['uHalf', U(null)], ['uProbe', U(new THREE.Vector4(0, 0, 0, 20))], ['uWakeC', U(new THREE.Vector4(0, 0, span, 0))], ['uLocOn', U(0)], ['uBolt', U(new THREE.Vector4(0, 1, 0, 1))], ['uFlash', U(0)], ['uHor', U(new THREE.Color())], ['uZen', U(new THREE.Color())], ['uLocI', U(1)], ['uWind', U(new THREE.Vector2())], ['uRainy', U(0)], ['uNow', U(0)],
        ['uPn', U(null)], ['uPs', U(null)], ['uPm', U(pu?.uPm.value ?? new THREE.Vector4())], ['uPud', U(0)], ['uProj', U(new THREE.Matrix4())], ['uProjInv', U(new THREE.Matrix4())], ['uCam', U(new THREE.Matrix4())], ['uCarInv', U(new THREE.Matrix4())], ['uUp', U(new THREE.Vector3(0, 1, 0))], ['uWetness', U(0)], ['uCarOn', U(0)], ['uTail', U(0)]]) });
    this.one = new THREE.Vector3(1, 1, 1); this.hemi = null; const T = (o) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, ...o }), vertexShader = 'varying vec2 q; void main(){ q = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }', M = (name, uniforms, fragmentShader) => new THREE.ShaderMaterial({ name, uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
    this.small = T({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.half = T({ generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.uniforms.get('uSmall').value = this.small.texture; this.soft = GRAIN ? this.half.clone() : null; this.uniforms.get('uHalf').value = (this.soft ?? this.half).texture; const all = Object.fromEntries(this.uniforms); delete all.uHalf;
    this.shrinkMaterial = M('mokro malo', { t: { value: null }, px: { value: new THREE.Vector2() } }, 'uniform sampler2D t; uniform vec2 px; varying vec2 q; vec4 g( vec2 o ){ return clamp( texture2D( t, q + o * px ), vec4( 0.0 ), vec4( 7.0, 7.0, 7.0, 1.0 ) ); } void main(){ gl_FragColor = 0.25 * ( g( vec2( -1.0, -1.0 ) ) + g( vec2( 1.0, -1.0 ) ) + g( vec2( -1.0, 1.0 ) ) + g( vec2( 1.0, 1.0 ) ) ); /* alpha: what is left of the view behind the mist */ }');
    this.halfMaterial = M('mokro pola', { ...all, inputBuffer: { value: null }, depthBuffer: { value: null }, resolution: { value: new THREE.Vector2(1, 1) } }, /* glsl */`
      uniform samplerCube uLoc; uniform sampler2D inputBuffer, uHigh, uSmall, uPn; uniform vec4 uProbe, uBolt; uniform vec3 uHor, uZen; uniform float uLocOn, uLocI, uFlash; uniform highp sampler2D depthBuffer; uniform vec2 resolution; uniform float uCarOn, uWetness; uniform vec3 uUp; uniform mat4 uProj, uProjInv, uCam, uCarInv;
      ${HIGH}
      ${HELP}
      ${BACK}
      void main() { gl_FragColor = vec4( 0.0 ); ivec2 cell = ivec2( gl_FragCoord.xy ); vec2 uv = ( vec2( cell * 2 ) + 0.5 ) / resolution; float depth = texelFetch( depthBuffer, cell * 2, 0 ).r; if ( depth > 0.99999 ) return;
        vec3 P = vpos( uv, depth ), V = normalize( P ), W = ( uCam * vec4( P, 1.0 ) ).xyz; float D = length( P ); if ( D > 160.0 || W.y < 0.5 || dot( P, uUp ) > -0.1 || onCar( W ) || soak( W ) < 0.02 ) return;
        ${GR}
        vec3 plain = gr.x == 0.0 && gr.y == 0.0 ? uUp : normalize( uUp - ( vec4( gr.x, 0.0, gr.y, 0.0 ) * uCam ).xyz );
        int o = ( cell.x & 1 ) + 2 * ( cell.y & 1 ); float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), pud = 0.0, edge = 0.0, tilt = ( float( o == 0 ? 0 : o == 3 ? 1 : o == 1 ? 2 : 3 ) + 0.5 ) * 0.25 * 0.04, ph = float( o == 0 ? 3 : o == 3 ? 1 : o == 1 ? 4 : 2 ) * 0.25; vec3 c = vec3( 0.0 ); // ph: and four depths, a quarter of a step apart
${GRAIN ? `        // Dry grit breaks up a reflection on the same scale as the road material.
        vec3 grain = textureLod(uPn, W.xz * 0.31, max(0.0, log2(max(1.0, D*D*0.012)))).rgb - 0.5;
        gr += (grain.xy * 0.026 + (vn(W.xz*1.4) - 0.5)*0.012) * (1.0 - smoothstep(10.0, 38.0, D));
        gr += (textureLod(uPn,W.zx*.039,0.).rb-.5)*.018*(1.-smoothstep(20.,75.,D));
        pud = 0.26 + 0.31 * uWetness;
` : ''}        vec3 R = normalize( reflect( V, normalize( uUp - ( vec4( gr.x, 0.0, gr.y, 0.0 ) * uCam ).xyz ) ) + uUp * tilt${GRAIN ? ` * 0.55 + normalize( cross( V, uUp ) ) * ( ( tilt * 25.0 - 0.5 ) * 4.0 + ( j - 0.5 ) * 0.35 ) * 0.018 * smoothstep( 0.06, 0.25, dot( uHor, vec3( 0.2126, 0.7152, 0.0722 ) ) )` : ''} ); // by day the four neighbours also look a little to the side of each other: a thin film on rough stone shows no hard outline of trees and roofs. At night the streaks of the lamps stay narrow
        ${RAY('24.0 + 2.2 * D', '0.6', '1.25')}
        gl_FragColor = vec4( mix( edge < 0.999 ? behind( W, normalize( ( uCam * vec4( reflect( V, plain ), 0.0 ) ).xyz ), 0.0 ) : vec3( 0.0 ), c, edge ), ${GRAIN ? 'edge > 0.5 ? -P.z : P.z' : '-P.z'} );${GRAIN ? ' // below 0: the picture had no answer here' : ''}
      }`);
    // Beside a bush one ray meets a leaf and the next one the sky: that printed single bright squares. Where hit and miss meet, the mean of the cells around; everywhere else the cell itself, after five reads
    this.softMaterial = GRAIN ? M('mokro meko', { t: { value: this.half.texture } }, /* glsl */`uniform sampler2D t; ivec2 k, e; float d, tol, hit, tot; vec3 sum;
      vec4 at( int x, int y ) { return texelFetch( t, clamp( k + ivec2( x, y ), ivec2( 0 ), e ), 0 ); }
      void add( vec4 n ) { if ( n.a == 0.0 ) return; float w = exp( -abs( abs( n.a ) - d ) / tol ); sum += n.rgb * w; tot += w; if ( n.a > 0.0 ) hit += w; }
      void main() { k = ivec2( gl_FragCoord.xy ); e = textureSize( t, 0 ) - 1; vec4 n = at( 0, 0 ); d = abs( n.a ); gl_FragColor = vec4( n.rgb, d ); if ( d == 0.0 ) return; vec4 a = at( 2, 0 ), b = at( -2, 0 ), c = at( 0, 2 ), f = at( 0, -2 ); if ( min( min( a.a * n.a, b.a * n.a ), min( c.a * n.a, f.a * n.a ) ) >= 0.0 ) return;
        tol = 0.3 + 0.006 * d * d; hit = tot = 0.0; sum = vec3( 0.0 ); add( n ); add( a ); add( b ); add( c ); add( f ); add( at( 1, 1 ) ); add( at( -1, 1 ) ); add( at( 1, -1 ) ); add( at( -1, -1 ) ); add( at( 2, 3 ) ); add( at( -2, 3 ) ); add( at( 2, -3 ) ); add( at( -2, -3 ) );
        hit /= tot; gl_FragColor.rgb = mix( n.rgb, sum / tot, smoothstep( 0.0, 0.08, hit * ( 1.0 - hit ) ) ); }`) : null;
    this.quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)).setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)), this.shrinkMaterial); this.quad.frustumCulled = false; this.eye = new THREE.Camera();
  }
  initialize(renderer) { for (const m of [this.shrinkMaterial, this.halfMaterial, this.softMaterial]) if (m) { this.quad.material = m; renderer.compile(this.quad, this.eye); } }
  setSize(w, h) { this.small.setSize(Math.max(4, w >> 2), Math.max(4, h >> 2)); for (const r of [this.half, this.soft]) r?.setSize(Math.max(4, (w + 1) >> 1), Math.max(4, (h + 1) >> 1)); }
  setDepthTexture(t) { this.halfMaterial.uniforms.depthBuffer.value = t; }
  /** right before the mirror is laid over the picture: a small copy of the picture for the smears, and the mirror image of rough ground at half size */
  update(renderer, input) {
    const s = this.shrinkMaterial.uniforms, h = this.halfMaterial.uniforms, was = renderer.getRenderTarget(), draw = (m, t) => { this.quad.material = m; renderer.setRenderTarget(t); renderer.render(this.quad, this.eye); };
    s.t.value = h.inputBuffer.value = input.texture; s.px.value.set(1 / input.width, 1 / input.height); h.resolution.value.set(input.width, input.height); draw(this.shrinkMaterial, this.small); draw(this.halfMaterial, this.half); if (this.soft) draw(this.softMaterial, this.soft); renderer.setRenderTarget(was);
  }
  /** everything the shader needs from this frame */
  feed(ctx, camera, scene, wake) {
    const W = this.uniforms, env = ctx.mods.environment, v = ctx.mods.vehicle?.state, me = camera.matrixWorldInverse.elements, set = (k, x) => { W.get(k).value = x; }, at = k => W.get(k).value;
    set('uWetness', Math.min(1, ctx.shared.uWet.value * 1.15)); set('uRainy', ctx.shared.uRain.value); set('uNow', ctx.shared.uTime.value % 1000); this.hemi ??= scene.children.find(o => o.isHemisphereLight) ?? null; if (scene.fog) at('uHor').copy(scene.fog.color); at('uZen').copy(this.hemi ? this.hemi.color : at('uHor')); if (env?.wind) at('uWind').set(env.wind.x * 0.25, env.wind.z * 0.25);
    if (env?.bolt) { at('uBolt').copy(env.bolt.dir); set('uFlash', env.bolt.k); } const p = env?.puddles; if (p) { set('uPn', p.u.uPn.value); set('uPs', p.u.uPs.value); set('uPud', p.level); } if (wake) { set('uWake', wake.rt.texture); at('uWakeC').set(wake.c.x, wake.c.y, wake.S, wake.on); }
    this.outskirts ??= new Outskirts(ctx); this.outskirts.feed(camera.position); set('uOut', this.outskirts.t); at('uOutC').copy(this.outskirts.c);
    const lo = env?.local; if (lo?.u) { set('uLoc', lo.out.texture); at('uProbe').copy(lo.u.ujProbe.value); set('uLocOn', lo.strength); set('uLocI', scene.environmentIntensity); }
    at('uProj').copy(camera.projectionMatrix); at('uProjInv').copy(camera.projectionMatrixInverse); at('uCam').copy(camera.matrixWorld); at('uUp').set(me[4], me[5], me[6]); set('uCarOn', v?.pos && v.quat ? 1 : 0);
    set('uTail', (ctx.mods.car?.tailLight ?? 0) * (0.55 + 0.67 * (env?.night ?? 0)));
    if (v?.pos && v.quat) at('uCarInv').compose(v.pos, v.quat, this.one).invert();
  }
}
