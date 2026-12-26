// Sky dome, ray-marched clouds baked into a dome map (one strip per frame, cross-faded), stars, moon, lightning bolt, environment cube.
import * as THREE from 'three';
import { SKY_GLSL } from './atmosphere.js';
// fog in sunlight is a little brighter and warmer towards the sun: only in the dome, with the numbers fog.js already uses for houses that go under in the fog (there 0.2 is its share for near distances)
const GREY = 'uGrey * ( 0.82 + 0.3 * y )', DOME_GLSL = SKY_GLSL.replace(GREY, GREY + ' * ( 1.0 + 0.2 * uMist * pow( 0.5 + 0.5 * dot( normalize( vec3( d.x, y, d.z ) ).xz, s ), 4.0 ) * vec3( 1.6, 0.6, -0.3 ) )'); if (DOME_GLSL === SKY_GLSL) console.warn('sky: the grey of the closed sky was not found');
import { noiseTexture } from './noise.js';
import { rest, ready, settled } from './pieces.js'; import { TOE } from './tone.js';

const CLOUD_FRAG = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D uNoise; uniform vec3 uLightDir, uLightCol, uAmbTop, uAmbBot; uniform vec2 uWindOff; uniform float uCover, uThick, uDark, uCirrus, uT, uFar, uFine;
float cov( vec2 p ) { float n = texture2D( uNoise, p / 17000.0 ).r * 0.66 + texture2D( uNoise, p.yx / 12500.0 + 0.37 ).g * 0.34; float c = 1.02 - uCover; return smoothstep( c - 0.12, c + 0.16, n ); }
#define TX( p ) ( uFar > 0.5 ? textureLod( uNoise, p, 0.0 ) : texture2D( uNoise, p ) )
vec2 farAt( vec2 p, float t ) { float g = textureLod( uNoise, p / 74000.0 + vec2( 0.2, 0.7 ), 0.0 ).a; return vec2( g, smoothstep( 8000.0, 18000.0, t + 14000.0 * ( g - 0.5 ) ) ); } // group, and how far its heaps have begun here
float covF( vec2 p, vec2 gw ) { // far away: a coverage of its own, broad heaps in groups that begin at different distances, no crumbs
  if ( gw.y <= 0.0 ) return 0.0; float n = textureLod( uNoise, p / 39000.0 + vec2( 0.4, 0.1 ), 0.0 ).r * 0.7 + textureLod( uNoise, p.yx / 21000.0 + 0.37, 0.0 ).g * 0.3, c = 0.94 - uCover + 0.5 * ( 0.5 - gw.x );
  return smoothstep( c, c + 0.26, n ) * gw.y; }
float covA( vec2 p, vec2 gw ) { return uFar < 0.01 ? cov( p ) : uFar > 0.99 ? covF( p, gw ) : mix( cov( p ), covF( p, gw ), uFar ); }
float dens( vec3 p, float c ) { // flat base, plateau tops of varying height, billowing eroded sides that draw in with height
  float h = clamp( ( p.y - 1300.0 ) / uThick, 0.0, 1.0 ), v = TX( p.xz / 7300.0 + 0.61 ).a, top = mix( 0.3 + 0.7 * smoothstep( 0.3, 0.7, v ), 1.0, uDark ) * ( 0.55 + 0.45 * c );
  if ( uFar > 0.01 ) top = mix( top, max( 0.04, ( 0.22 + 0.78 * smoothstep( 0.34, 0.68, v * 0.45 + 0.55 * textureLod( uNoise, p.xz / 19000.0 + 0.13, 0.0 ).r ) ) * pow( c, 0.6 ) ), uFar ); // a heap: thin at its rim, not a plate standing upright
  vec2 q1 = p.xz + p.y * vec2( 0.7, -0.4 ), q2 = p.zx + p.y * vec2( -0.9, 0.8 ); float fs = 1.0 + 1.3 * uFar, b1 = TX( vec2( q1.x * 0.8 + q1.y * 0.6, q1.y * 0.8 - q1.x * 0.6 ) / ( 3100.0 * fs ) ).g, b2 = TX( vec2( q2.x * 0.92 - q2.y * 0.39, q2.y * 0.92 + q2.x * 0.39 ) / ( 1150.0 * fs * fs ) ).g, e = b1 * 0.62 + b2 * 0.38, r = h / top;
  #ifdef COAST
  // Erode the distant flat shelf with smaller rising billows, in cloud space.
  vec2 curl = textureLod(uNoise, q2 / 4900., 0.).ga - .5;
  float billow = textureLod(uNoise, q1 / 2600. + curl*.18, 0.).r;
  e = clamp(e + uFar * (.43 * (billow - .52) + .26 * curl.x), 0., 1.);
  r *= 1. + uFar * (.32 * curl.y - .24 * (billow - .5));
  #endif
  float s = min( 1.0, c * 1.5 ) * smoothstep( 0.0, 0.07, h ) - 0.75 * r * r * r;
  float o = clamp( ( s - ( 1.0 - e ) * ( 0.55 + 0.4 * r ) * ( 1.1 - uDark * 0.55 ) ) * 2.2, 0.0, 1.0 ); if ( uFar < 0.01 ) return o;
  return mix( o, clamp( ( min( 1.0, c * 2.2 ) * smoothstep( 0.0, 0.05, h ) - 0.8 * r * r - ( 1.0 - e ) * ( 0.5 + 0.4 * min( r, 1.3 ) ) ) * 1.5, 0.0, 1.0 ), uFar );
}
void main() {
  vec2 q = ( vUv * 2.0 - 1.0 ) * 1.04; float r2 = dot( q, q ); vec3 d = vec3( 2.0 * q.x, 1.0 - r2, 2.0 * q.y ) / ( 1.0 + r2 ); if ( d.y <= 0.004 ) { gl_FragColor = vec4( 0.0 ); return; } /* below the horizon: the edge is zero there */ d.y = max( d.y, 0.004 ); d = normalize( d );
  const float R = 3.2e6; float b = R * d.y, t0 = sqrt( b * b + 2.0 * R * 1300.0 ) - b, t1 = sqrt( b * b + 2.0 * R * ( 1300.0 + uThick ) ) - b;
  float mu = dot( d, uLightDir ), ph = mix( 0.6, 1.0, 0.5 + 0.5 * mu ) + 1.5 * pow( max( mu, 0.0 ), 14.0 ) + 0.5 * pow( max( mu, 0.0 ), 3.0 );
  float j = 0.5 + 0.7 * ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uT, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 );
  float T = 1.0; vec3 L = vec3( 0.0 ); float ds = ( t1 - t0 ) / float( STEPS ), k = min( ds, 260.0 ) * 0.0075 * ( 0.7 + uDark );
  for ( int i = 0; i < STEPS; i ++ ) {
    float t = t0 + ( float( i ) + j ) * ds; vec3 p = vec3( d.x * t, 1300.0 + uThick * ( float( i ) + j ) / float( STEPS ), d.z * t ); p.xz += uWindOff;
    vec2 gw = uFar < 0.01 ? vec2( 0.0 ) : farAt( p.xz, t ); float c = covA( p.xz, gw );
     if ( c < 0.01 ) continue; float s = dens( p, c ); if ( s < 0.005 ) continue;
    float tau = 0.0; for ( int m = 1; m <= 3; m ++ ) { vec3 l = p + uLightDir * float( m * m ) * 55.0; tau += dens( l, covA( l.xz, gw ) ) * float( 2 * m - 1 ); }
    float h = ( p.y - 1300.0 ) / uThick, a = 1.0 - exp( -s * k * 3.0 ), be = exp( -tau * 1.5 * ( 0.6 + uDark ) ) * 0.82 + exp( -tau * 0.3 ) * 0.2, rim = uFar * 1.6 * pow( max( mu, 0.0 ), 5.0 ) * exp( -tau * 1.4 ) * ( 1.0 - s ); // thin rims towards the sun shine
    vec3 c3 = uLightCol * ( be * ph * ( 1.0 - 0.45 * exp( -s * 7.0 ) ) + rim ) + mix( uAmbBot, uAmbTop, 0.25 + 0.75 * h ) * ( 1.0 - 0.55 * uDark * ( 1.0 - h ) );
    // Warm, sun-facing edges against a cooler, denser cloud base.
    float silver = exp(-tau * 2.6) * pow(max(mu, 0.0), 6.0) * (1.0 - uDark);
    c3 *= mix(vec3(0.62, 0.74, 0.94), vec3(1.06, 1.01, 0.96), be);
    c3 += uLightCol * silver * 1.45;
    L += c3 * a * T; T *= 1.0 - a; if ( T < 0.02 ) break;
  }
  // thin high ice clouds, combed by the wind
  float tc = sqrt( b * b + 2.0 * R * 8500.0 ) - b; vec2 c = d.xz * tc + uWindOff * 1.6; c = vec2( c.x * 0.8 + c.y * 0.6, c.y * 0.8 - c.x * 0.6 );
  vec2 wv = texture2D( uNoise, c / 41000.0 ).ra - 0.5; float n = texture2D( uNoise, c / vec2( 46000.0, 31000.0 ) + wv * 0.35 ).a, f = texture2D( uNoise, c / vec2( 13000.0, 9500.0 ) + wv * 0.9 ).a * 0.6 + texture2D( uNoise, c / 5200.0 + wv ).b * 0.4;
  float ci = smoothstep( 0.5, 0.86, n * 0.66 + f * 0.34 ) * uCirrus * smoothstep( 0.0, 0.16, d.y );
  if ( uFine > 0.005 ) { // clear day: long fibres in patches of very different density, a soft body between them, wide gaps. On average as much ice in the sky as in the pattern above, so the street keeps its light; the shift gives the first sky after loading the light of the old one
    c += vec2( 130800.0, 14400.0 );
    vec2 kn = texture2D( uNoise, c / 90000.0 + vec2( 0.13, 0.41 ) ).ra - 0.5, q1 = c + kn.yx * 5000.0;
    float pa = smoothstep( 0.44, 0.82, texture2D( uNoise, c / vec2( 80000.0, 47000.0 ) + kn * 0.3 + vec2( 0.0, 0.2 ) ).a ), ve = texture2D( uNoise, q1 / vec2( 30000.0, 17000.0 ) + vec2( 0.7, 0.3 ) ).r;
    float fi = texture2D( uNoise, q1 / vec2( 64000.0, 10500.0 ) ).b * 0.6 + texture2D( uNoise, vec2( q1.x + q1.y * 0.06, q1.y - q1.x * 0.06 ) / vec2( 35200.0, 5775.0 ) + vec2( 0.37, 0.11 ) ).b * 0.4;
    float hi = min( 0.6, uCirrus * pa * ( 0.53 * smoothstep( 0.25, 0.8, ve ) + 0.85 * smoothstep( 0.37, 0.81, fi ) * ( 0.35 + 0.65 * smoothstep( 0.3, 0.7, ve ) ) ) );
    ci = mix( ci, hi * smoothstep( 0.0, 0.16, d.y ), uFine ); }
  L += T * ci * ( uLightCol * 0.42 * ph + uAmbTop ); T *= 1.0 - ci;
  float edge = smoothstep( 0.004, mix( 0.075, 0.02, uFar ), d.y ); gl_FragColor = vec4( L * edge, ( 1.0 - T ) * edge );
}`;
const QUAD_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
/** background geometry: never clipped by the far plane, drawn first, no depth */
export const BG_VERT = 'gl_Position.z = min( gl_Position.z, gl_Position.w * 0.99999 );';
const CLOUD_LOOKUP = /* glsl */`
uniform sampler2D uCloudA, uCloudB; uniform float uCloudMix;
vec4 cloudTap( vec2 q ) { return mix( textureLod( uCloudA, q, 0.0 ), textureLod( uCloudB, q, 0.0 ), uCloudMix ); }
vec4 clouds( vec3 d ) { vec2 q = d.xz / ( 1.0 + max( d.y, 0.0 ) ) / 1.04 * 0.5 + 0.5, e = vec2( 0.55, 0.25 ) / vec2( textureSize( uCloudA, 0 ) ); return 0.25 * ( cloudTap( q + e ) + cloudTap( q - e ) + cloudTap( q + vec2( -e.y, e.x ) ) + cloudTap( q + vec2( e.y, -e.x ) ) ); }`;

export function createSky(ctx, atm) {
  const { renderer, quality } = ctx, lvl = { low: 0, medium: 1, high: 2, ultra: 3 }[quality.name] ?? 2;
  const size = [640, 1024, 1536, 2048][lvl], strips = [32, 64, 128, 128][lvl], V3 = () => new THREE.Vector3(), col = () => new THREE.Color();
  // uniforms shared by dome, hills and water
  const u = { uLutR: { value: atm.texR }, uLutM: { value: atm.texM }, uSunDir: { value: V3() }, uGrey: { value: col() }, uNightCol: { value: col() }, uGlow: { value: col() }, uOver: { value: 0 }, uMist: { value: 0 }, uFlash: { value: 0 }, uBolt: { value: new THREE.Vector4(0, 0.3, -1, 3) }, uVis: { value: 9e4 } };
  const { t: noise, fill } = noiseTexture();
  const cu = { uNoise: { value: noise }, uLightDir: { value: V3() }, uLightCol: { value: col() }, uAmbTop: { value: col() }, uAmbBot: { value: col() }, uWindOff: { value: new THREE.Vector2() }, uCover: { value: 0.3 }, uThick: { value: 900 }, uDark: { value: 0 }, uCirrus: { value: 0.4 }, uT: { value: 0 }, uFar: { value: 0 }, /** 1 = clear day: fine ice clouds; 0 = night and other weather (environment.js) */ uFine: { value: 0 } };
  const rts = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }));
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: cu, vertexShader: QUAD_VERT, fragmentShader: CLOUD_FRAG, defines: { ...(quality.ao ? { COAST: 1 } : {}), STEPS: [16, 26, 50, 64][lvl] }, depthTest: false, depthWrite: false })); quad.frustumCulled = false;
  const qs = new THREE.Scene(), qc = new THREE.Camera(); qs.add(quad);
  const du = { ...u, uCloudA: { value: rts[0].texture }, uCloudB: { value: rts[1].texture }, uCloudMix: { value: 0 }, uNoise: { value: noise }, uMoonDir: { value: V3() }, uSunCol: { value: col() }, uMoonCol: { value: col() }, uDisc: { value: 1 }, uEnv: { value: 0 }, uWetK: { value: 0 }, uNight: ctx.shared.uNight, ujToe: TOE, uGround: { value: col() }, uWindOff: cu.uWindOff, uStorm: cu.uDark, uFar: cu.uFar, /** 1 = clear sky and a high sun: paler zenith, milky horizon; 0 = low sun (environment.js) */ uHigh: { value: 0 }, uForm: { value: 0 } };
  const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), new THREE.ShaderMaterial({
    name: 'nebo', side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, uniforms: du,
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 ); gl_Position = p; ${BG_VERT} }`,
    fragmentShader: `precision highp float; varying vec3 vDir; uniform float uMist; ${DOME_GLSL} ${CLOUD_LOOKUP}
      uniform sampler2D uNoise; uniform vec2 uWindOff; uniform float uStorm; uniform vec3 uMoonDir, uSunCol, uMoonCol, uGround; uniform float uDisc, uEnv, uWetK, uNight, uFar, uForm, uHigh;
      void main() {
        vec3 d = normalize( vDir ), c = skyBase( d ); vec3 base = c;
        ${quality.ao ? `vec2 curl = texture2D(uNoise, d.xz*1.35 + d.y*1.6 + uWindOff*.00004).rg - .5;
        float breakup = uFar * smoothstep(.015,.09,d.y) * (1. - smoothstep(.25,.55,d.y));
        vec4 cl = clouds(normalize(d + vec3(curl.x,curl.y,curl.y)*.022*breakup));` : 'vec4 cl = clouds( d );'}
        { // fine billows on top of the baked map, so edges stay crisp at any resolution
          float az = atan( d.x, -d.z ) * 0.15915494; vec2 w = uWindOff * 2e-6; float n = texture2D( uNoise, vec2( az * 7.0, d.y * 6.6 + az * 3.0 ) + w ).g * 0.6 + texture2D( uNoise, vec2( az * 19.0 - d.y * 5.0, d.y * 17.0 ) + w * 2.0 ).a * 0.4 - 0.46, // laid out by angle: no tile can line up into a grid near the horizon
             a = clamp( cl.a + n * mix( 1.9, 0.7, uNight ) * mix( 1.0, mix( 0.3, 1.0, smoothstep( 0.12, 0.4, d.y ) ), uFar ) * cl.a * ( 1.0 - cl.a ), 0.0, 1.0 );
          cl = vec4( cl.rgb * ( a / max( cl.a, 1e-3 ) ) * ( 1.0 + mix( 0.22, 0.12, uFar ) * n * smoothstep( 0.3, 1.0, a ) ), a ); }
        if ( uFar > 0.01 ) { vec3 e = mix( vec3( 1.0 ), hazeT( min( 750.0 / max( d.y, 0.003 ), 80000.0 ) ), uFar ); cl.rgb = cl.rgb * e; cl.a *= dot( e, vec3( 0.333 ) ); } // the haze below reckons with half the way to these clouds
        cl *= 1.0 - 0.5 * uNight * ( 1.0 - uOver ); // by night fair-weather clouds are only a darker breath in the sky
        // Deeper blue above the coastal haze. Keep the energy of the lighting probe.
        float polar = smoothstep(0.025, 0.58, d.y) * (1.0 - uOver) * (1.0 - uEnv);
        c *= mix(vec3(1.0), mix(vec3(0.46, 0.74, 1.0), vec3(0.64, 0.93, 1.0), uHigh), polar);
        if ( uHigh > 0.005 && uEnv < 0.5 ) { // summer noon: milky towards the horizon (nothing at the horizon itself, where sea and hills fade into the same sky), brighter round the sun. Only what one sees, not the light in the street
          float l = dot( c, vec3( 0.3, 0.5, 0.2 ) ); c = mix( c, l * vec3( 1.0, 1.02, 1.0 ), uHigh * ( 0.30 * exp( -d.y / 0.32 ) + 0.06 ) * smoothstep( 0.01, 0.08, d.y ) );
          c += l * vec3( 1.0, 0.98, 0.92 ) * ( uHigh * 0.5 * exp( -3.8 * acos( clamp( dot( d, uSunDir ), -1.0, 1.0 ) ) ) * smoothstep( 0.0, 0.08, d.y ) ); }
        c *= mix(vec3(1.0), vec3(0.62, 0.94, 1.5), uNight * (1.0 - uEnv));
        float clear = 1.0 - cl.a;
        float mu = dot( d, uSunDir ), below = smoothstep( -0.012, 0.0, d.y );
        // sun: limb-darkened disc plus a tight glare
        float a = acos( clamp( mu, -1.0, 1.0 ) ); c += uDisc * uSunCol * below * ( 26.0 * smoothstep( 0.0056, 0.0047, a ) * ( 0.55 + 0.45 * sqrt( max( 0.0, 1.0 - a * a / 3.2e-5 ) ) ) + 0.35 * exp( -a * 55.0 ) + 0.05 * exp( -a * 12.0 ) );
        // moon, 90 % lit, with maria
        float mm = dot( d, uMoonDir ); if ( mm > 0.9998 && uDisc > 0.0 ) { vec3 x = normalize( cross( vec3( 0.0, 1.0, 0.0 ), uMoonDir ) ), y = cross( uMoonDir, x ); vec2 p = vec2( dot( d, x ), dot( d, y ) ) / 0.0082; float r = dot( p, p );
          if ( r < 1.0 ) { float ma = texture2D( uNoise, p * 0.16 + 0.3 ).r * 0.7 + texture2D( uNoise, p * 0.4 ).b * 0.3; c += uMoonCol * smoothstep( 1.0, 0.86, r ) * ( 0.55 + 0.75 * smoothstep( 0.35, 0.65, ma ) ) * smoothstep( -0.35, 0.25, p.x + 0.75 * sqrt( 1.0 - r ) ); } }
        c += uDisc * uMoonCol * ( 0.05 * exp( -acos( clamp( mm, -1.0, 1.0 ) ) * 26.0 ) );
        if ( uFlash > 0.001 ) { vec2 fq = d.xz / ( abs( d.y ) + 0.12 ); float fn = texture2D( uNoise, fq * 0.11 + uWindOff * 1e-5 ).r * 0.55 + texture2D( uNoise, fq * 0.31 ).g * 0.45; c = c * clear + cl.rgb + cl.a * flashAt( d ) * vec3( 0.5, 0.56, 0.78 ) * mix( 0.25, 2.2, smoothstep( 0.32, 0.68, fn ) ); } // lit from inside: thin places glow, thick ones stay dark
        else c = c * clear + cl.rgb;
        if ( uOver > 0.01 ) { // ragged underside of the grey sheet
          vec2 q = ( d.xz * 1500.0 / ( max( d.y, 0.0 ) + 0.13 ) + uWindOff ) / 9000.0; float n = texture2D( uNoise, q + texture2D( uNoise, q * 0.6 ).ra * 0.25 ).r * 0.6 + texture2D( uNoise, q * 3.1 ).g * 0.25 + texture2D( uNoise, q * 5.3 ).a * 0.15;
          c *= 1.0 + uOver * ( n - 0.47 ) * mix( 1.0, 2.8, uStorm );
          if ( uForm > 0.01 && uEnv < 0.5 ) { // large soft masses and a darker band. Not in the picture that lights the street: there drifting clouds would make the road brighter and darker
            vec2 p = d.xz * 1500.0 / ( max( d.y, 0.0 ) + 0.16 ) + uWindOff, k = texture2D( uNoise, p / 52000.0 ).ar - 0.5;
            float m = texture2D( uNoise, p / 26000.0 + k * 0.25 ).r * 0.65 + texture2D( uNoise, vec2( p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6 ) / 15000.0 + k * 0.2 + 0.3 ).a * 0.35, b = texture2D( uNoise, vec2( p.x * 0.34 + p.y * 0.94, ( p.y * 0.34 - p.x * 0.94 ) / 4.5 ) / 24000.0 + k.yx * 0.15 + 0.6 ).a;
            c *= 1.0 + uForm * ( 1.3 * ( m - 0.5 ) - 0.34 * smoothstep( 0.5, 0.74, b ) + 0.1 ); } }
        c = mix( base, c, hazeT( min( 620.0 / max( d.y, 0.003 ), 80000.0 ) ) );
        // The last direct sunlight warms the haze just above the waterline.
        float dusk = (1.0 - smoothstep(0.06, 0.29, abs(uSunDir.y))) * (1.0 - uOver) * (1.0 - uNight);
        float horizon = 1.0 - smoothstep(0.04, 0.34, d.y);
        c *= mix(vec3(1.0), mix(vec3(0.64, 0.76, 1.0), vec3(1.14, 0.85, 0.61), horizon), dusk * smoothstep(-0.2,0.9,mu));
        if ( uEnv > 0.5 && uWetK > 0.01 ) {
          float az = atan( d.x, -d.z ) * 7.0, i = floor( az ), h = fract( sin( i * 12.9898 ) * 43758.5 ), top = 0.13 + 0.2 * h; vec3 wall = uGround * ( 0.5 + 0.7 * fract( h * 7.7 ) );
          c = mix( c, wall, uWetK * smoothstep( top + 0.03, top - 0.03, d.y ) );
          vec2 l = vec2( fract( az * 0.5 + h * 0.0 ) - 0.5, d.y - 0.115 ) / vec2( 0.055, 0.02 ); c += uWetK * uNight * vec3( 1.0, 0.62, 0.3 ) * 1.8 * exp( -dot( l, l ) );
        }
        if ( uEnv > 0.5 ) c = mix( uGround, c, smoothstep( -0.03, 0.02, d.y ) ); else c = mix( uGround, c, smoothstep( -0.30, -0.12, d.y ) ); // looking steeply down there is ground: hairline gaps between its triangles must not shine like the sky
        gl_FragColor = vec4( c, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #ifdef TONE_MAPPING
          gl_FragColor.rgb += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;
        #endif
      }` }));
  dome.frustumCulled = false; dome.renderOrder = -1000; dome.matrixAutoUpdate = false;
  const group = new THREE.Group(); group.name = 'nebo'; group.add(dome);

  // stars: real-looking magnitude spread, turning about the celestial pole, hidden by cloud and by the haze
  const NS = 4200, sp = new Float32Array(NS * 3), sc = new Float32Array(NS * 4); let seed = 77; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < NS; i++) { const z = rnd() * 2 - 1, a = rnd() * 6.2831853, r = Math.sqrt(1 - z * z), m = Math.pow(rnd(), 9), t = rnd(); sp.set([r * Math.cos(a), z, r * Math.sin(a)], i * 3); sc.set([0.75 + 0.35 * t, 0.85, 1.15 - 0.4 * t, 0.15 + m], i * 4); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('aCol', new THREE.BufferAttribute(sc, 4));
  const su = { ...du, uRot: { value: new THREE.Matrix3() }, uAmt: { value: 0 }, uTime: ctx.shared.uTime, uPx: { value: 1 } };
  const stars = new THREE.Points(sg, new THREE.ShaderMaterial({ name: 'zvijezde', uniforms: su, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `attribute vec4 aCol; varying vec3 vC; uniform mat3 uRot; uniform float uAmt, uTime, uPx; ${CLOUD_LOOKUP}
      void main(){ vec3 d = uRot * position; float tw = 0.85 + 0.25 * sin( uTime * ( 3.0 + aCol.a * 5.0 ) + position.x * 400.0 );
      vC = aCol.rgb * aCol.a * uAmt * tw * smoothstep( 0.05, 0.6, d.y ) * pow( 1.0 - clouds( d ).a, 2.0 ) * 1.3;
      gl_Position = projectionMatrix * vec4( mat3( viewMatrix ) * d, 1.0 ); ${BG_VERT} if ( d.y < 0.01 ) gl_Position.w = -1.0; gl_PointSize = ( 1.25 + 1.1 * aCol.a ) * uPx; }`,
    fragmentShader: `precision highp float; varying vec3 vC; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; gl_FragColor = vec4( vC * max( 0.0, 1.0 - dot( p, p ) ), 1.0 );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` }));
  stars.frustumCulled = false; stars.renderOrder = -995; stars.visible = false; group.add(stars);

  // lightning: one main channel that wanders down from the cloud base, with branches that split off, thin out and die on the way. A ribbon with a hot core and a halo, rebuilt per strike
  const NB = 620, bp = new Float32Array(NB * 12), bs = new Float32Array(NB * 12), bg = new THREE.BufferGeometry(), bi = []; for (let i = 0; i < NB; i++) { const a = i * 4; bi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  bg.setAttribute('position', new THREE.BufferAttribute(bp, 3).setUsage(THREE.DynamicDrawUsage)); bg.setAttribute('aS', new THREE.BufferAttribute(bs, 3).setUsage(THREE.DynamicDrawUsage)); bg.setIndex(bi);
  const bolt = new THREE.Mesh(bg, new THREE.ShaderMaterial({ name: 'munja', uniforms: { uA: { value: 0 }, uTwig: { value: 1 } }, side: THREE.DoubleSide, transparent: false /* opaque list: right after the sky, so houses stand in front of it */, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `attribute vec3 aS; varying vec3 vS; void main(){ vS = aS; gl_Position = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 ); ${BG_VERT} }`,
    fragmentShader: `uniform float uA, uTwig; varying vec3 vS; void main(){ float x = abs( vS.x ), k = smoothstep( 0.2, 0.06, x ) * 9.0 + 0.55 * exp( -x * 4.5 ) * ( 1.0 - x ); gl_FragColor = vec4( mix( vec3( 0.62, 0.7, 1.0 ), vec3( 0.95, 0.97, 1.0 ), smoothstep( 0.25, 0.0, x ) ) * k * uA * vS.y * mix( 1.0, uTwig, vS.z ), 1.0 );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })); bolt.frustumCulled = false; bolt.renderOrder = -994; bolt.visible = false; group.add(bolt);
  let seg = 0; const P0 = V3(), P1 = V3(), S0 = V3(), D3 = V3();
  /** a point of the channel (metres: sideways, up, depth) seen from the eye */
  const eyeOf = (o, az, d, p) => { const s = Math.sin(az), c = -Math.cos(az), t = d + p[2]; return o.set(s * t + -c * -p[0], p[1], c * t + s * p[0] * 1).normalize(); };
  const line = (pts, az, d, w0, w1, b0, b1, twig) => { for (let i = 0; i < pts.length - 1 && seg < NB; i++, seg++) { eyeOf(P0, az, d, pts[i]); eyeOf(P1, az, d, pts[i + 1]); D3.copy(P1).sub(P0).normalize(); S0.crossVectors(P0, D3).normalize(); P0.addScaledVector(D3, -0.0004); P1.addScaledVector(D3, 0.0004); const f = i / (pts.length - 1), g = (i + 1) / (pts.length - 1), wa = w0 + (w1 - w0) * f, wb = w0 + (w1 - w0) * g, o = seg * 12;
    bp.set([P0.x - S0.x * wa, P0.y - S0.y * wa, P0.z - S0.z * wa, P0.x + S0.x * wa, P0.y + S0.y * wa, P0.z + S0.z * wa, P1.x - S0.x * wb, P1.y - S0.y * wb, P1.z - S0.z * wb, P1.x + S0.x * wb, P1.y + S0.y * wb, P1.z + S0.z * wb], o); const ba = b0 + (b1 - b0) * f, bb = b0 + (b1 - b0) * g; bs.set([-1, ba, twig, 1, ba, twig, -1, bb, twig, 1, bb, twig], o); } };
  /** broken line between two points: halves are pushed sideways again and again, as air breaks down along the easiest way */
  const jag = (a, b, n, k) => { let l = [a, b]; for (let q = 0; q < n; q++) { const m = [l[0]]; for (let i = 0; i < l.length - 1; i++) { const p = l[i], r = l[i + 1], L = Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]) * k; m.push([(p[0] + r[0]) / 2 + (Math.random() - 0.5) * L, (p[1] + r[1]) / 2 + (Math.random() - 0.5) * L * 0.45, (p[2] + r[2]) / 2 + (Math.random() - 0.5) * L], r); } l = m; } return l; };
  /** az: compass direction in radians, d: metres. Returns the direction the light comes from */
  const strike = (az, d = 2000) => {
    seg = 0; const top = 1050 + Math.random() * 250, w = Math.min(0.012, Math.max(0.0042, 11 / d)), main = jag([(Math.random() - 0.5) * 500, top, 0], [(Math.random() - 0.5) * 260, -4, 0], 6, 0.42); line(main, az, d, w, w * 0.8, 1, 1, 0);
    const n = 5 + Math.floor(Math.random() * 5); for (let q = 0; q < n; q++) { const i = 4 + Math.floor(Math.random() ** 1.4 * (main.length - 22)), p = main[i], side = Math.random() < 0.5 ? -1 : 1, L = (0.25 + 0.6 * Math.random()) * p[1], e = [p[0] + side * L * (0.45 + 0.5 * Math.random()), p[1] - L * (0.5 + 0.4 * Math.random()), p[2] + (Math.random() - 0.5) * L], b = jag(p, e, 5, 0.4); line(b, az, d, w * 0.6, w * 0.25, 0.5, 0.06, 1);
      if (Math.random() < 0.75) { const k = b[8 + Math.floor(Math.random() * 14)], l = L * 0.35; line(jag(k, [k[0] + side * l * Math.random() * 1.4, k[1] - l, k[2]], 4, 0.45), az, d, w * 0.35, w * 0.18, 0.28, 0.03, 1); } }
    bg.setDrawRange(0, seg * 6); bg.attributes.position.needsUpdate = bg.attributes.aS.needsUpdate = true; eyeOf(P0, az, d, [0, top * 0.92, 0]); u.uBolt.value.set(P0.x, P0.y, P0.z, Math.min(9, 1.2 + d / 700)); return P1.set(Math.sin(az) * d, Math.max(top * 0.6, d * 0.3), -Math.cos(az) * d).normalize();
  };

  // clouds: strip k of the hidden map per frame, while the two visible ones cross-fade
  let A = 0, B = 1, W = 2, k = 0;
  const draw = (rt, y0, h) => { const pt = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false; rt.scissorTest = true; rt.scissor.set(0, y0, size, h); renderer.setRenderTarget(rt); renderer.render(qs, qc); renderer.setRenderTarget(pt); renderer.autoClear = ac; };
  const cloudsNow = () => { cu.uT.value = 0; draw(rts[A], 0, size); cu.uT.value = 5.588; draw(rts[B], 0, size); du.uCloudMix.value = 0; k = 0; }; // the hidden third map is always filled from its first strip on
  const cloudStep = () => {
    const h = size / strips; draw(rts[W], k * h, h); du.uCloudMix.value = ++k / strips;
    if (k >= strips) { const t = A; A = B; B = W; W = t; k = 0; cu.uT.value = (cu.uT.value + 5.588) % 64; du.uCloudA.value = rts[A].texture; du.uCloudB.value = rts[B].texture; du.uCloudMix.value = 0; return true; } return false;
  };

  // environment: small cube of dome + bounce light from the ground, prefiltered for PBR; the raw cube also serves the water
  const cube = new THREE.WebGLCubeRenderTarget([64, 128, 128, 256][lvl], { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(0.1, 10, cube), es = new THREE.Scene();
  const dm = dome.material, em = new THREE.ShaderMaterial({ name: 'nebo za kocku', side: dm.side, depthTest: false, depthWrite: false, fog: false, uniforms: du, vertexShader: dm.vertexShader, fragmentShader: dm.fragmentShader }); /* a material of its own: the program of the visible dome counts the lights of the city and may still be compiling when a cube is drawn */ const ed = new THREE.Mesh(dome.geometry, em); ed.frustumCulled = false; ed.layers.enable(10); es.add(ed); es.add(cc); const pm = new THREE.PMREMGenerator(renderer); let prt = null;
  const shoot = () => { const f = u.uFlash.value; u.uFlash.value = 0; du.uDisc.value = 0; du.uEnv.value = 1; cc.update(renderer, es); du.uDisc.value = 1; du.uEnv.value = 0; u.uFlash.value = f; };
  const envNow = scene => { shoot(); prt = pm.fromCubemap(cube.texture, prt); scene.environment = prt.texture; };
  // the first clouds and the first cube, in pieces. three filters a cube in one call; here it only writes down what it would draw (a stand-in for its camera), and each of these pictures is then drawn by itself
  let jobs = null; const plan = () => { if (jobs || !pm._cubeCamera || !pm._boxMesh || !pm._renderCube) return; const real = pm._cubeCamera, L = []; pm._cubeCamera = { update() { const m = pm._boxMesh.material; L.push({ to: this.renderTarget, lod: this.activeMipmapLevel, m, v: Object.entries(m.uniforms).map(([k, x]) => [k, x.value]) }); } }; try { prt = pm.fromCubemap(cube.texture, prt); } finally { pm._cubeCamera = real; } jobs = L; };
  const asks = () => [() => ctx.warm.can(qs, qc, rts[A]), () => ctx.warm.can(es, cc.children[0], cube), ...[...new Map((jobs ?? []).map(j => [j.m, j])).values()].map(j => () => { pm._boxMesh.material = j.m; return ctx.warm.can(pm._boxMesh, pm._cubeCamera.children[0], j.to); })];
  /** starts all programs that first() needs */
  const ask = async () => { if (!ctx.slice?.on || !ctx.warm?.can) return; plan(); for (const f of asks()) { f(); await rest(ctx); } };
  /** the same pictures as cloudsNow() and envNow() */
  const first = async scene => {
    if (!ctx.slice?.on || !ctx.warm?.can) { cloudsNow(); envNow(scene); return; } plan(); for (const f of asks()) await ready(ctx, f); const h = size / 8;
    for (const [i, t] of [[A, 0], [B, 5.588]]) for (let y = 0; y < size; y += h) { cu.uT.value = t; draw(rts[i], y, h); await settled(ctx); } du.uCloudMix.value = 0; k = 0;
    shoot(); await settled(ctx); if (!jobs) { envNow(scene); return; }
    for (const j of jobs) { for (const [n, x] of j.v) j.m.uniforms[n].value = x; pm._renderCube(j.to, j.lod, j.m); await rest(ctx); } jobs = null; scene.environment = prt.texture;
  };
  /** sky and far ground without the sun disc, for other cubes */
  const drawEnv = cam => { const f = u.uFlash.value; u.uFlash.value = 0; du.uDisc.value = 0; du.uEnv.value = 1; renderer.render(es, cam); du.uDisc.value = 1; du.uEnv.value = 0; u.uFlash.value = f; };
  return { drawEnv, group, u, cu, du, su, stars, bolt, strike, cloudsNow, cloudStep, envNow, ask, /** picture for reflections: there after ask(), filled in first() */ get mirror() { return prt?.texture ?? null; }, first, fill, cube, noise, strips };
}
