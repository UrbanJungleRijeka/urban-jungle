// Where does the skylight get to? A 2 m map of the city holds, for every spot on the ground: how much of the sky is open, how high the walls around it are,
// the ground height, and how much of the street nearby lies in the sun. The ambient term of every lit material reads it once: old-town lanes turn darker and cooler
// than the open Riva, and pale sunlit paving throws warm light back on the lower facades. Drawn on the GPU at load; the sun part again whenever the sun has moved 1.5 degrees.
// The same texture has three more layers (lightmap.js): street lamps and shop windows, the direction light comes from, and the coloured light sunlit facades throw into the shade.
// Not on phones: two layers more for the lamps outside the centre, a window that follows the camera (lamps.js). Layers and not a texture of their own: some materials there already read all the pictures they may.
import * as THREE from 'three';
import { shareUniforms } from './csm.js';
import { createLightmap } from './lightmap.js';
import { steps, rest, ready, settled, whole } from './pieces.js';
const GALLERY = Object.values(import.meta.glob('../landmarks/galerija_data.js', { eager: true }))[0]; // also runs without it
/** how far does a film of water lie closed on this ground? asphalt holds it (255), paving drains through its joints, soil drinks it. Alpha of the height map, read by the wet mirror; its map of the region asks the same table */
export const SOAK = { sidewalk: 90, paved: 90, pedestrian: 90, steps: 60, rail: 25, grass: 0, wild: 0, pitch: 0 };
const C = THREE.ShaderChunk, QV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
export function createAmbient(ctx) {
  const { renderer, city, ground } = ctx, OUT = !ctx.quality.phone, STEP = ctx.quality.name === 'low' ? 3 : 2, X0 = -1372, Z0 = -834, W = 2744, H = 1612, V3 = () => new THREE.Vector3(), nx = Math.round(W / STEP), nz = Math.round(H / STEP), HF = THREE.HalfFloatType;
  const rt = (o = {}) => new THREE.WebGLRenderTarget(nx, nz, { type: HF, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
  const rH = rt({ depthBuffer: true }), rV = rt(), rN = rt(), rF = new THREE.WebGLArrayRenderTarget(nx, nz, OUT ? 6 : 4, { type: HF, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); rF.texture.name = 'nebeska vidljivost';
  const u = { ujSky: { value: rF.texture }, ujMap: { value: new THREE.Vector4(X0, Z0, 1 / W, 1 / H) }, ujSunB: { value: new THREE.Color() }, ujSkyB: { value: new THREE.Color() }, ujCar: { value: new THREE.Matrix4() }, ujAmb: { value: new THREE.Vector4(1, 1.2, 0.58, 1) }, ujSunC: { value: new THREE.Color(0, 0, 0) }, ujGi: { value: new THREE.Vector4(0, 1, 0, 1.5) }, ujWetM: { value: 0 }, /** where the strip with the headlights lies: u, width, v; w: 1 for the dipped beam, less makes it reach further */ ujBeam: { value: new THREE.Vector4(0, 0, 0, 1) }, /** wet ground at quality low, where no mirror is laid over the picture and ujWetM stays 0 */ ujWetL: { value: 0 }, /** how much light goes from wall to wall, lift of dark ground (night only), strength of sunlit facades across the way, blue left deep in a lane; ujWall: by how much less sky a wall gets than the street before it */ ujDay: { value: new THREE.Vector4(1, 0.62, 1.6, 0.2) }, ujWall: { value: 0 }, /** share of the skylight that surfaces keep under a high sun; mirrors keep all of it */ ujFill: { value: 1 }, /** late sun, clear sky. x: more skylight for open shade, y: the light of the sun on level ground, z: how firmly its shine on dry ground is held back. Not at quality low, not on phones */ ujLate: { value: new THREE.Vector3() }, /** closed cloud, 0..1: deeper and wider soft shade; clear sky: how much more light comes from the side of the sun */ ujShape: { value: new THREE.Vector4() }, ujRoof: { value: 0 }, ujVeil: { value: 0 }, ujRowA: { value: new THREE.Vector4(0, 0, 0, 0) }, ujRow: { value: Array.from({ length: 14 }, () => new THREE.Vector4(0, -999, 0, 0)) } }; if (OUT) u.ujReg = { /** the window of layers 4 and 5: corner, 1 / size; z = 0: not drawn yet */ value: new THREE.Vector4() }; shareUniforms(u);
  const out = (a, b = '') => OUT ? a : b; // parts of the shader that only light the region: the text for phones stays as it was
  const gy = out('ujGy', 'ujM.z'), lx = out('ujLx', 'ujD2'), li = out('ujLi', 'ujIn'), tw = out(' * ujLi');
  u.ujCar.value.makeTranslation(0, 1e4, 0);
  { // ambient term
    const ujOpen = ctx.quality.name === 'low' || ctx.quality.phone === true ? '' : `
    float ujOs = 11.0 * sqrt( max( 0.2 * ( 1.0 - ujFill ), 0.0 ) ) * smoothstep( 0.15, 0.55, ujV ) * ( 1.0 - smoothstep( 0.02, 0.10, dot( reflectedLight.directDiffuse, vec3( 0.3, 0.5, 0.2 ) ) / max( dot( material.diffuseColor, vec3( 0.3, 0.5, 0.2 ) ), 0.02 ) ) ) * smoothstep( 0.6, 0.9, ujN.y ) * smoothstep( 0.2, 0.35, material.roughness ) * clamp( 0.10 / max( dot( material.diffuseColor, vec3( 0.3, 0.5, 0.2 ) ), 0.02 ), 0.0, 1.0 ); vec3 ujOc = 1.0 + ujOs * vec3( 0.98, 1.0, 1.03 ); irradiance *= ujOc; iblIrradiance *= ujOc; // open shade under a high sun: the blue sky keeps the road readable; a closed lane keeps its dark
    #ifndef UJ_LEAF
      float ujOw = 1.0 + 3.0 * ( sqrt( max( 0.2 * ( 1.0 - ujFill ), 0.0 ) ) + ujLate.x ) * smoothstep( 0.15, 0.55, ujV ) * ( 1.0 - smoothstep( 0.35, 0.85, ujN.y ) ) / ( 1.0 + 6.0 * dot( reflectedLight.directDiffuse, vec3( 0.3, 0.5, 0.2 ) ) / max( dot( material.diffuseColor, vec3( 0.3, 0.5, 0.2 ) ), 0.02 ) ); irradiance *= ujOw; iblIrradiance *= ujOw; // and the walls beside it: only where the sun itself does not arrive
    #endif
    if ( ujLate.x + ujLate.z > 0.0 ) { const vec3 ujLm = vec3( 0.3, 0.5, 0.2 ); float ujDf = max( dot( material.diffuseColor, ujLm ), 0.02 ), ujRd = smoothstep( 0.6, 0.9, ujN.y ) * smoothstep( 0.2, 0.35, material.roughness );
      float ujLt = min( 11.0 * ujLate.x * clamp( 0.10 / ujDf, 0.0, 1.0 ) * dot( irradiance + iblIrradiance, ujLm ), 0.60 * ujLate.y ) * clamp( 1.0 - 3.14159 * dot( reflectedLight.directDiffuse, ujLm ) / ( ujDf * max( ujLate.y, 1e-3 ) ), 0.0, 1.0 ); irradiance += vec3( 0.95, 1.0, 1.08 ) * ( ujLt * ujRd * smoothstep( 0.15, 0.55, ujV ) ); // road and banks in open shade under a late sun: always clearly less than the sun gives the road beside them, and less wherever a part of the sun arrives, so no shadow gets a dark edge
      reflectedLight.directSpecular /= 1.0 + ujLate.z * dot( reflectedLight.directSpecular, ujLm ) * smoothstep( 0.85, 0.97, ujN.y ) * smoothstep( 0.3, 0.45, material.roughness ); } // pale dry ground towards the sun: painted lines stay readable`; // not at quality low and not on phones: their shader stays as it was
    if (!C.lights_pars_begin.includes('ujSunB')) {
      C.lights_pars_begin = `#if defined( USE_FOG ) && !defined( UJ_NOFAR )\n#define UJ_AMB\nuniform highp sampler2DArray ujSky; uniform vec4 ujMap, ujAmb, ujGi; uniform vec3 ujSunB, ujSkyB, ujSunC; uniform float ujWetM, ujWetL; uniform vec4 ujDay, ujBeam; uniform float ujWall, ujFill; uniform vec4 ujShape; uniform mat4 ujCar; uniform vec4 ujRow[ 14 ], ujRowA; uniform float ujRoof, ujVeil;${out(' uniform vec4 ujReg;')}${ujOpen ? ' uniform vec3 ujLate;' : ''}\n#endif\n` + C.lights_pars_begin;
      C.lights_fragment_end = /* glsl */`
#if defined( UJ_AMB ) && defined( RE_IndirectDiffuse )
{
  vec3 ujN = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz, ujW = cameraPosition + vFogRay; vec2 ujQ = ( ujW.xz + ujN.xz * 3.0 - ujMap.xy ) * ujMap.zw; vec4 ujM = textureLod( ujSky, vec3( ujQ, 0.0 ), 0.0 ), ujD2 = textureLod( ujSky, vec3( ujQ, 2.0 ), 0.0 ); vec3 ujAdd = vec3( 0.0 );
  vec2 ujO = smoothstep( vec2( 0.5 ), vec2( 0.49 ), abs( ujQ - 0.5 ) ); ujM = mix( vec4( 1.0, 1.0, ujW.y, 1.0 ), ujM, ujO.x * ujO.y ); float ujOp = ujShape.x * smoothstep( 10.0, 4.0, ujM.y );
  float ujH = max( ujW.y - ujM.z, 0.0 ), ujRf = smoothstep( 40.0, 80.0, ujM.y ) * step( ujH, 5.2 ), ujK = clamp( 1.0 - ujH / max( ujM.y, 0.5 ), 0.0, 1.0 ) * ( ujM.y > 60.0 ? ujRf : 1.0 ), ujIn = ujO.x * ujO.y, ujV = clamp( ( 1.0 - ( 1.0 - ujM.x ) * ujK * sqrt( ujK ) * ujAmb.x * ( 1.0 + 0.35 * ujOp * max( ujN.y, 0.0 ) ) ) * ( 1.0 + 1.3 * ujIn * ujK * dot( ujN.xz, ujD2.zw ) ) * ( 1.0 - ujWall * ujIn * ujK * ( 1.0 - ujM.x ) * ( 1.0 - abs( ujN.y ) ) ), 0.03, 1.0 ), ujDn = 0.5 - 0.5 * ujN.y;
  vec3 ujC = ( ujCar * vec4( ujW, 1.0 ) ).xyz; vec2 ujE = max( abs( ujC.xz ) - vec2( 0.6, 1.72 ), 0.0 ); float ujU = 1.0 - mix( 0.40, 0.50, ujShape.x ) * exp( -dot( ujE, ujE ) * mix( 9.0, 2.2, ujShape.x ) ) * smoothstep( 0.42, 0.0, abs( ujC.y ) ) * smoothstep( 0.3, 0.8, ujN.y ); // under the car
  { // relief stays readable in the shade: the open side of the sky (and the sun's side of it) works as a soft key light on every bump
    vec3 ujB = ujN - ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).xyz, ujKd = normalize( vec3( ujD2.z * 2.0 + ujGi.x * 0.55, 0.55, ujD2.w * 2.0 + ujGi.y * 0.55 ) ); float ujX = clamp( 1.0 + ujGi.w * dot( ujB, ujKd ), 0.45, 1.6 ); irradiance *= ujX; iblIrradiance *= ujX; }
  // deep in a lane the skylight has bounced around town first and lost its blue; in the open it keeps it
  float ujZ = mix( ujDay.w, ujAmb.z, ujV );
  float ujG = dot( iblIrradiance, vec3( 0.3, 0.5, 0.2 ) ); iblIrradiance = mix( vec3( ujG ) * vec3( 1.07, 1.0, 0.9 ), iblIrradiance, ujZ ); irradiance = mix( dot( irradiance, vec3( 0.3, 0.5, 0.2 ) ) * vec3( 1.07, 1.0, 0.9 ), irradiance, ujZ );
  { float ujSd = 1.0 + ujShape.y * ujV * dot( ujN.xz, ujGi.xy ); irradiance *= ujSd; iblIrradiance *= ujSd; }
  vec3 ujVm = vec3( ujV ) / ( 1.0 - ( 1.0 - ujV ) * ujIn * ujDay.x * ( 1.0 - 0.6 * ujOp ) * vec3( 0.56, 0.52, 0.46 ) ); // light that misses the sky goes from wall to wall and comes back, a little warmer each time
  ujU *= 1.0 - 0.7 * smoothstep( 2.5, 5.0, ujM.z - ujW.y ) * ujO.x * ujO.y; ujU *= 1.0 - 0.45 * ujRf; // below the ground: tunnels; under a roof: the gallery
  irradiance *= ujVm * ( ujU * ujFill ); iblIrradiance *= ujVm * ( ujU * ujFill );
  #if defined( RE_IndirectSpecular )
    float ujSh = 1.0 + ujDay.y * smoothstep( 0.6, 0.9, ujN.y ) * smoothstep( 0.2, 0.35, material.roughness ) * clamp( 0.10 / max( dot( material.diffuseColor, vec3( 0.3, 0.5, 0.2 ) ), 0.02 ), 0.0, 1.0 ); irradiance *= ujSh; iblIrradiance *= ujSh; // asphalt in the shade is grey, not black${ujOpen}
    reflectedLight.directSpecular /= 1.0 + ujVeil * dot( reflectedLight.directSpecular, vec3( 0.3, 0.5, 0.2 ) ); // closed cloud: no disc of the sun, so nothing mirrors one; the highlight stays below a part of the sky's own light
    #ifdef USE_CLEARCOAT
      clearcoatSpecularDirect /= 1.0 + ujVeil * dot( clearcoatSpecularDirect, vec3( 0.3, 0.5, 0.2 ) );
    #endif
  #endif
  irradiance += vec3( 1.0, 0.83, 0.6 ) * 0.7 * smoothstep( 2.5, 5.0, ujM.z - ujW.y ) * ujO.x * ujO.y * ujAmb.w; // tunnel lamps, for whatever has no lamp light of its own
  // light handed on by the street: sunlit stone from below, the facade across the way from the side
  float ujL = ujM.w * exp( -ujH * 0.045 );
  vec3 ujR = ujSunB * ( ujDn * ( ujL * 1.5 - 1.0 ) + ( 1.0 - ujV ) * 0.2 * ujM.w ) + ujSkyB * ( 1.0 - ujV ) * 0.3; irradiance = max( irradiance + ujR * ujU * ujAmb.y, 0.0 );
  float ujLow = exp( -max( ujH - 1.5, 0.0 ) * 0.28 ) * mix( 1.0, 0.6, smoothstep( 0.35, 0.85, ujN.y ) ) * ujIn * ujU * ( 1.0 - ujRf ), ujSd1 = 1.0 / ( 1.0 + 6.0 * dot( reflectedLight.directDiffuse, vec3( 0.3, 0.5, 0.2 ) ) / max( dot( material.diffuseColor, vec3( 0.3, 0.5, 0.2 ) ), 0.02 ) );  float ujGu = smoothstep( 0.35, 0.85, ujN.y ), ujCo = ujGu;
    #ifdef UJ_LEAF
      ujSd1 *= 0.25; ujCo = 1.0; // crowns keep their dark inside
    #endif
  ujLow *= ujSd1; // the lower metres, beside the racing line; only where the sun itself does not arrive
  ujAdd += ujSkyB * ( ujShape.w * ( 1.0 - ujV ) * ujLow * ( 1.0 + 2.0 * smoothstep( 0.35, 0.85, ujN.y ) ) ); // closed cloud: no sunlit ground, the street hands on light of the sky
  if ( ujSunC.r > 0.001 && ujIn > 0.0 ) { // sunlit walls across the way: they face the sun, so their light arrives from the side away from it, most of it on the walls in shade
    vec4 ujF1 = textureLod( ujSky, vec3( ujQ, 3.0 ), 0.0 ); const vec3 ujLw = vec3( 0.3, 0.5, 0.2 ), ujCl = vec3( 0.88, 1.0, 1.18 ); // road and leaves in the shade stay cool under a clear sky; walls take half the warmth, so that ochre does not turn orange
    float ujSl = dot( ujSunB, ujLw ), ujFk = ujDay.z * ujIn * ujU * max( 0.95 - 1.7 * dot( ujN.xz, ujGi.xy ), 0.2 ) * smoothstep( -0.6, 0.1, ujK + 0.2 ); vec3 ujFs = ujF1.rgb * ujSunC;
    ujAdd += mix( mix( vec3( ujSl ), ujSunB, 0.5 ), ujCl * ujSl, ujCo ) * ( ujShape.z * ujF1.a * ujLow ) + ujFs * ujFk + ujCl * ( dot( ujFs, ujLw ) * ujFk * ujShape.z * 0.4 * ujSd1 * ujGu ); }
  #ifdef RE_Direct
${out(`  // ujLi: how far this place belongs to a drawn map of lamps, ujGy: the ground these lamps stand on, ujLx: the way to them. Inside the centre all three are what they always were
  float ujLi = ujIn, ujGy = ujM.z; vec2 ujLx = ujD2.xy; vec4 ujF2 = vec4( 0.0 );
  if ( ujGi.z > 0.002 && ujIn < 1.0 && ujReg.z > 0.0 ) { vec2 ujRq = ( ujW.xz + ujN.xz * 3.0 - ujReg.xy ) * ujReg.zw, ujRe = smoothstep( vec2( 0.5 ), vec2( 0.4 ), abs( ujRq - 0.5 ) );
    if ( ujRe.x * ujRe.y > 0.0 ) { vec4 ujRb = textureLod( ujSky, vec3( ujRq, 5.0 ), 0.0 ); float ujRy = ujRb.z / max( ujRb.w, 1e-3 ), ujRk = ( 1.0 - ujIn ) * ujRe.x * ujRe.y * smoothstep( 0.02, 0.3, ujRb.w ) * smoothstep( -6.0, -2.5, ujW.y - ujRy ); // nothing for a road under the bridge or a tunnel under the hill where the lamps stand
      if ( ujRk > 0.0 ) { ujLi = ujIn + ujRk; float ujRc = ujIn / ujLi; ujF2 = textureLod( ujSky, vec3( ujRq, 4.0 ), 0.0 ) * ( 1.0 - ujRc ); ujGy = mix( ujRy, ujM.z, ujRc ); ujLx = mix( ujRb.xy, ujD2.xy, ujRc ); } } }
`)}  if ( ( ujGi.z > 0.002 || ( ujRoof > 0.5 && ujRf > 0.5 ) ) && ${out('ujLi', 'ujIn')} > 0.0 ) { // lamps and shop windows: the map tells colour, height and direction of the light at street level; from there it is worked out for this very point
    ${out('if ( ujIn > 0.0 ) ujF2 += textureLod( ujSky, vec3( ujQ, 1.0 ), 0.0 ) * ( ujIn / ujLi );', 'vec4 ujF2 = textureLod( ujSky, vec3( ujQ, 1.0 ), 0.0 );')} float ujHl = max( ujF2.a, 0.6 ), ujY = ujW.y - ${gy}, ujD0 = ujHl * ujHl * ( 1.0 + dot( ${lx}.xy, ${lx}.xy ) ); vec3 ujLv = vec3( ${lx}.x * ujHl + ujN.x * 3.0, ujHl - ujY, ${lx}.y * ujHl + ujN.z * 3.0 ); float ujDd = max( dot( ujLv, ujLv ), 1.2 ); vec3 ujLd = ujLv / sqrt( ujDd );
    vec3 ujE = ujF2.rgb * ( ujGi.z * min( ujD0 / ujDd, 6.0 ) * ${li} * mix( 1.0, smoothstep( -0.3, 0.3, ujLd.y ), smoothstep( 5.0, 7.0, ujHl ) ) ); // tall street lamps are shielded upwards
    vec2 ujKp = ujW.xz - vec2( -200.0, 5.0 ); ujKp -= vec2( 290.0, 150.0 ) * clamp( dot( ujKp, vec2( 290.0, 150.0 ) ) / 106600.0, 0.0, 1.0 ); float ujKz = smoothstep( 32.0, 22.0, length( ujKp ) ) * smoothstep( 6.0, 5.4, ujHl ) * ( 1.0 - ujWetM ); // Korzo: every lantern draws its own circle on the paving
    float ujCd = length( ujC.xz ), ujLo = max( smoothstep( 2.6, 1.0, ujY ), smoothstep( 1.0 + 0.05 * ujCd, 0.4 + 0.03 * ujCd, abs( ujC.y ) ) * smoothstep( 160.0, 70.0, ujCd ) ); /* the map knows the ground below a viaduct, not its deck: there the plane the car stands on counts as the street */ /* street level: what looks up higher than that is leaf, awning or roof */ { float ujFl = smoothstep( 0.35, 0.85, ujN.y ) * mix( 0.35, 1.0, ujLo ); float ujEl = dot( ujE, vec3( 0.25, 0.6, 0.15 ) );
    #ifdef UJ_LEAF
      const float ujWl = 1.50;
    #else
      float ujWl = 1.100;
    #endif
     ujE *= mix( vec3( 1.0 ), vec3( 1.08, 0.97, 0.76 ), 1.0 - ujFl ); ujE *= mix( ujWl / ( 1.0 + 0.50 * ujEl ) * 28.0 / ( 28.0 + ujDd ) * smoothstep( -4.0, 2.0, ujHl - ujY ), mix( ( 2.40 + 0.60 * ujWetM ) * ujEl / ( ( ujEl + 0.700 ) * ( 1.0 + 0.500 * ujEl ) ), 2.20 * ujEl / ( ujEl + 0.80 ), ujKz ), ujFl ); ujKz *= smoothstep( 0.35, 0.85, ujN.y ) * ujLo; irradiance *= 1.0 - 0.65 * ujKz; iblIrradiance *= 1.0 - 0.65 * ujKz; }
    #ifdef UJ_LEAF
      ujE *= vec3( 1.06, 0.92, 0.80 ) * ( 0.52 * mix( 0.14, 1.0, smoothstep( -0.15, 0.9, dot( ujN, normalize( vec3( ${lx}.x * ujHl, ujHl - ujY, ${lx}.y * ujHl ) ) ) ) ) ); // a crown is lit on the side of its lamp, not all round
    #endif
    // the pools lie on the road; walls beside a lamp never burn out
    bool ujGal = ujRf > 0.5; if ( ujGal ) { int ujI = clamp( int( dot( ujW.xz - ujRowA.xy, ujRowA.zw ) + 0.5 ), 2, 11 ) - 2; // the row bends, so two neighbours on each side are tried // under the roof of the gallery: the nearest lamp of its row, by day too. The map is too coarse for pools five metres apart, and paint and glass want a light that wanders over them
      float ujB = 1e9; vec4 ujP = vec4( 0.0 ); for ( int i = 0; i < 5; i ++ ) { vec4 r = ujRow[ ujI + i ]; vec3 d = r.xyz - ujW; float q = dot( d, d ); if ( q < ujB ) { ujB = q; ujP = r; } }
      ujLd = ujP.xyz - ujW; float ujAl = abs( dot( ujLd.xz, vec2( cos( ujP.w ), sin( ujP.w ) ) ) ); ujLd /= sqrt( max( ujB, 1e-4 ) ); ujLo *= 0.25; float ujNi = min( ujGi.z * 5.0, 1.0 ), ujDy = mix( mix( 1.0, 0.4, smoothstep( 0.28, 0.5, ujM.x ) ), 1.0, ujNi ); /* by day the daylight wins near the open side */ ujAdd += vec3( 0.14, 0.08, 0.03 ) * ujU * ujDy;
      ujE = vec3( 1.3, 0.62, 0.17 ) * ( mix( 56.0, 66.0, ujNi ) * ujDy * mix( 0.1, 1.0, smoothstep( 2.7, 0.3, ujAl ) ) / max( ujB, 6.0 ) ); }
    IncidentLight ujIl; ujIl.color = ujE; ujIl.direction = normalize( ( viewMatrix * vec4( ujLd, 0.0 ) ).xyz ); ujIl.visible = true; vec3 ujS0 = reflectedLight.directSpecular;
    #ifdef USE_CLEARCOAT
      vec3 ujC0 = clearcoatSpecularDirect;
    #endif
    #ifdef UJ_LAMPSET
      UJ_LAMPSET = 2.0; // leaves: this is a lamp, not the sun
    #endif
    RE_Direct( ujIl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    #ifdef UJ_LAMPSET
      UJ_LAMPSET = 0.0;
    #endif
    #if defined( RE_IndirectSpecular )
      reflectedLight.directSpecular = ujGal ? min( reflectedLight.directSpecular, ujS0 + 6.0 ) : mix( ujS0, reflectedLight.directSpecular, smoothstep( 0.25, 0.5, material.roughness ) ); // mirrors show each lamp by themselves
    #endif
    #ifdef USE_CLEARCOAT
      clearcoatSpecularDirect = ujC0 + min( clearcoatSpecularDirect - ujC0, vec3( ujGal ? 6.0 : 1.0 ) );
    #endif
    #ifdef UJ_LEAF
      ujAdd += ( vec3( 1.0, 0.86, 0.62 ) * ( 0.05 + 0.17 * ujDn * exp( -max( ujY, 0.0 ) * 0.06 ) ) + ujF2.rgb * ( 0.20 * ujDn * ujDn * exp( -max( ujY - 2.0, 0.0 ) * 0.10 ) ) ) * ( ujGi.z * ujU${tw} ); // crowns: lit from below by the pool they stand over, dark on top; no blue road glow, which turns green into mint
    #else
    ujAdd += vec3( 0.92, 0.914, 0.924 ) * mix( 1.0, 0.25, smoothstep( 0.55, 0.95, ujV ) ) * ( 1.0 - 0.85 * ujKz ) * ( ujGi.z * ujU${tw} * ( 0.75 + 2.45 * ujWetM + 1.80 * ujWetL ) * clamp( 0.10 / max( dot( material.diffuseColor, vec3( 0.3, 0.5, 0.2 ) ), 0.02 ), 0.22, 1.0 ) / ( 1.0 + 5.0 * dot( ujE, vec3( 0.3, 0.5, 0.2 ) ) ) * smoothstep( 0.35, 0.85, ujN.y ) * ujLo * ( 1.0 + 0.6 * ujLo * smoothstep( 2.6, 4.0, ujY ) ) ); // the glow of the town over the roads: asphalt stays readable between two lamps; neutral, and only a quarter of it where no houses stand round, or an open quay looks like snow; more on a viaduct, whose own lamps the map does not know
    float ujNr = smoothstep( 60.0, 30.0, ujCd ) * smoothstep( 3.0, 1.5, abs( ujC.y ) ) * smoothstep( 3.0, 5.0, ujY ), ujWa = ( 1.0 - smoothstep( 0.35, 0.85, ujN.y ) ) * ( 1.0 - ujRf ), ujUp = 1.0 - 0.500 * smoothstep( 3.0, 6.0, ujY ) * ujWa * ( 1.0 - ujNr ) * min( ujGi.z * 5.0, 1.0 )${tw}; irradiance *= ujUp; iblIrradiance *= ujUp; // above the lamp heads the town is dark; on a viaduct what stands beside the car counts as street level
    ujAdd += vec3( 0.98, 0.90, 0.80 ) * ( ujUp * ujGi.z * ujU${tw} * min( 0.62 + 0.05 * dot( ujF2.rgb, vec3( 0.25, 0.6, 0.15 ) ), 0.72 ) * ( 0.55 + 0.45 * ujDn ) * ( 0.16 + 0.84 * exp( -max( ujY, 0.0 ) * 0.15 ) ) * mix( 0.45, 1.0, smoothstep( 0.85, 0.35, ujN.y ) ) * mix( 1.0, smoothstep( 0.85, 0.35, ujN.y ), ujLo ) ); // and on everything upright: lit streets send light up the facades, so houses and parked cars never sink into black
    float ujPv = mix( exp( -max( ujY, 0.0 ) * 0.09 ), 0.625 * exp( -max( mix( ujY, min( ujY, 1.0 ), ujNr ), 0.0 ) * 0.300 ), ujWa );
    #endif
    #ifdef UJ_LEAF
      float ujPv = exp( -max( ujY, 0.0 ) * 0.09 );
    #endif
    ujAdd += ujF2.rgb * ( ujGi.z * ujU${tw} * ( 0.10 + 0.12 * ujDn ) * ujPv ); }
  #endif
  #if defined( RE_IndirectSpecular )
    float ujS = mix( 0.3, 1.0, ujV * ujV ) * ujU; radiance = mix( vec3( dot( radiance, vec3( 0.3, 0.5, 0.2 ) ) ), radiance, mix( 1.0, ujZ, smoothstep( 0.35, 0.75, material.roughness ) ) ) * ujS; clearcoatRadiance *= ujS;
    /*LOCAL*/
    radiance *= 1.0 - ujWetM * ( 1.0 - ujRf * clamp( ( ujM.y - 90.0 ) / 30.0, 0.0, 1.0 ) ) * smoothstep( 0.965, 0.99, ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).y ) * smoothstep( 160.0, 60.0, length( vFogRay ) ) * smoothstep( 0.5, 0.7, ujW.y ) * step( 0.001, max( max( abs( ujC.x ) - 1.0, abs( ujC.y - 0.95 ) - 0.86 ), abs( ujC.z ) - 2.2 ) ); // wet ground: post.js draws the whole mirror image, sky included
  #endif
  irradiance += ujAdd;
}
#endif
` + C.lights_fragment_end;
    }
  }
  const cam = new THREE.Camera(), sc = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; sc.add(quad);
  const pass = (target, mat, clear = false, layer = 0) => { const t = renderer.getRenderTarget(), a = renderer.autoClear, s = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.autoClear = false; quad.material = mat; renderer.setRenderTarget(target, layer); if (clear) renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(t); renderer.autoClear = a; renderer.shadowMap.autoUpdate = s; };
  /** true if everything in fn was really drawn. core/warm.js leaves out what is not compiled yet while the first pictures are prepared; a map that is drawn once must notice that and try again (the first picture waits for it) */
  const can = m => { if (!m.isScene) quad.material = m; return ctx.warm?.can?.(m.isScene ? m : sc, cam) ?? true; }; // a full screen material or a scene of its own
  const drawn = (list, fn) => { const W = ctx.warm, n = W?.skipped ?? 0; if (list.map(can).includes(false)) return false; fn(); return (W?.skipped ?? 0) === n; };
  const mk = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: QV, fragmentShader: `precision highp float; varying vec2 vUv; ${fs}`, uniforms, depthTest: false, depthWrite: false });
  // what the maps are made of. Only prepared here: draw() fills them, in pieces (pieces.js)
  const gw = Math.ceil(W / 4) + 1, gh = Math.ceil(H / 4) + 1, gd = new Uint16Array(gw * gh), gt = new THREE.DataTexture(gd, gw, gh, THREE.RedFormat, HF); gt.minFilter = gt.magFilter = THREE.LinearFilter;
  const kd = new Uint8Array(nx * nz), kt = new THREE.DataTexture(kd, nx, nz, THREE.RedFormat, THREE.UnsignedByteType);
  const film = mk('uniform sampler2D uG, uK; void main(){ float h = texture2D( uG, vUv ).r; gl_FragColor = vec4( h, h, 0.0, texture2D( uK, vUv ).r ); }', { uG: { value: gt }, uK: { value: kt } }), g = new THREE.BufferGeometry(), bs = new THREE.Scene(); // height map: ground, then every roof on top of it (highest wins through the depth test)
  { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uG: { value: gt } }, vertexShader: `varying vec3 vP; varying vec2 vUv; void main(){ vP = position; vUv = ( position.xz - vec2( ${X0}.0, ${Z0}.0 ) ) / vec2( ${W}.0, ${H}.0 ); gl_Position = vec4( vUv * 2.0 - 1.0, 1.0 - ( position.y + 20.0 ) / 200.0, 1.0 ); }`, fragmentShader: 'precision highp float; uniform sampler2D uG; varying vec3 vP; varying vec2 vUv; void main(){ gl_FragColor = vec4( vP.y, texture2D( uG, vUv ).r, 1.0, 1.0 ); }' })); m.frustumCulled = false; bs.add(m); }
  const read = function* () {
    for (let j = 0, i = 0; j < gh; j++) { if (!(j & 3)) yield; for (let k = 0; k < gw; k++) gd[i++] = THREE.DataUtils.toHalfFloat(Math.max(0, ground.heightAt(X0 + k * 4, Z0 + j * 4))); } gt.needsUpdate = true;
    for (let j = 0, i = 0; j < nz; j++) { if (!(j & 3)) yield; for (let k = 0; k < nx; k++) kd[i++] = SOAK[ground.surfaceAt(X0 + (k + 0.5) * STEP, Z0 + (j + 0.5) * STEP)] ?? 255; } kt.needsUpdate = true;
    const pos = [], idx = []; let n = 0; for (const b of city.buildings) { if (!(n++ & 15)) yield; if (!b.ring || (b.minH ?? 0) > 4) continue; const y = b.y1 + b.h + (b.roofH ?? 0) * 0.4, r = b.ring.map(p => new THREE.Vector2(p[0], p[1])), hs = (b.holes ?? []).map(q => q.map(p => new THREE.Vector2(p[0], p[1]))); let f; try { f = THREE.ShapeUtils.triangulateShape(r, hs); } catch { continue; } const o = pos.length / 3; for (const p of [r, ...hs].flat()) pos.push(p.x, y, p.y); for (const t of f) idx.push(o + t[0], o + t[1], o + t[2]); }
    yield; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  };
  // the half-open gallery on Bulevar: the terrain map knows neither its road nor its roof, so its strip is drawn over the maps
  const G = GALLERY?.gallery?.(city); if (!G?.lamps?.length) console.warn(`ambient: the Bulevar gallery stays dark (${GALLERY ? 'its road is not in the city data' : 'galerija_data.js is missing'})`);
  const strip = !G ? null : (() => { const pos = [], at = [], idx = [], n = 40, { from, to } = GALLERY.GAL; const D = [-5.6, 1.8, 3.2, 5.6], sm = THREE.MathUtils.smoothstep; for (let i = 0; i <= n; i++) { const s = from + (to - from) * i / n, a = G.at(s, -5.6, 0), b = G.at(s, 5.6, 0), l = Math.hypot(b[0] - a[0], b[2] - a[2]), x = (b[0] - a[0]) / l, z = (b[2] - a[2]) / l; for (let j = 0; j < 4; j++) { pos.push(...G.at(s, D[j], 0)); at.push(x, z, 0.16 + 0.39 * (D[j] + 5.6) / 11.2, j > 1 ? 0 : sm(Math.min(s - from, to - s), 6, 11)); if (i < n && j < 3) { const k = i * 4 + j; idx.push(k, k + 1, k + 4, k + 1, k + 5, k + 4); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aV', new THREE.Float32BufferAttribute(at, 4)); g.setIndex(idx); return g; })();
  const flat = out => { const m = new THREE.Mesh(strip, new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, vertexShader: `attribute vec4 aV; varying vec4 vV; varying float vY; void main(){ vV = aV; vY = position.y; gl_Position = vec4( ( position.xz - vec2( ${X0}.0, ${Z0}.0 ) ) / vec2( ${W}.0, ${H}.0 ) * 2.0 - 1.0, 0.0, 1.0 ); }`, fragmentShader: `precision highp float; varying vec4 vV; varying float vY; void main(){ gl_FragColor = ${out}; }` })), s = new THREE.Scene(); m.frustumCulled = false; s.add(m); return s; };
  const laid = !strip ? [] : [[rH, 'vec4( vY, vY, 0.0, 1.0 - vV.w )'], [rV, 'vec4( vV.z, 90.0 + 30.0 * vV.w, vY, 0.0 )'], [rN, 'vec4( vV.xy * 0.35, 0.0, 1.0 )']].map(([to, out]) => [flat(out), to]); // its own road, and no film of water under the roof, but some at the mouths and at the open side; a wall height of 90 marks a roof, 120 a roof with dry ground below
  const put = (s, target) => { const t = renderer.getRenderTarget(), a = renderer.autoClear, sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.autoClear = false; renderer.setRenderTarget(target); renderer.render(s, cam); renderer.setRenderTarget(t); renderer.autoClear = a; renderer.shadowMap.autoUpdate = sh; };
  const px = `const vec2 E = vec2( ${W}.0, ${H}.0 );`;
  const see = mk(`uniform sampler2D uH; ${px} void main(){
    vec4 o = texture2D( uH, vUv ); float g = o.g + 1.2, vis = 0.0, hi = 0.0, r = fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( 0.0671, 0.00584 ) ) ) );
    for ( int i = 0; i < 14; i ++ ) { float a = ( float( i ) + r ) * 0.4487990, t = 0.0, m = 0.0, open = o.b < 0.5 ? 1.0 : 0.0; vec2 d = vec2( cos( a ), sin( a ) ); // an indoor texel looks out from its own wall
      for ( int k = 0; k < 18; k ++ ) { float s = 1.8 * pow( 1.26, float( k ) ); vec4 q = texture2D( uH, vUv + d * s / E ); if ( q.b < 0.5 ) open = 1.0; if ( open > 0.5 ) { t = max( t, ( q.r - g ) / ( s * 0.89 ) ); if ( s < 40.0 ) m = max( m, q.r - o.g ); } }
      vis += 1.0 / ( 1.0 + t * t ); hi += m; }
    gl_FragColor = vec4( vis / 14.0, hi / 14.0, o.g, o.b ); }`, { uH: { value: rH.texture } }), bend = mk(`uniform sampler2D uH; ${px} void main(){ // which side is the sky on?
    vec4 o = texture2D( uH, vUv ); float g = o.g + 2.0, r = fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( 0.0671, 0.00584 ) ) ) ); vec2 b = vec2( 0.0 );
    for ( int i = 0; i < 14; i ++ ) { float a = ( float( i ) + r ) * 0.4487990, t = 0.0, open = o.b < 0.5 ? 1.0 : 0.0; vec2 d = vec2( cos( a ), sin( a ) ); for ( int k = 0; k < 9; k ++ ) { float s = 2.2 * pow( 1.6, float( k ) ); vec4 q = texture2D( uH, vUv + d * s / E ); if ( q.b < 0.5 ) open = 1.0; if ( open > 0.5 ) t = max( t, ( q.r - g ) / s ); } b += d / ( 1.0 + t * t ); }
    gl_FragColor = vec4( b / 7.0, 0.0, 1.0 ); }`, { uH: { value: rH.texture } });
  const uS = { uH: { value: rH.texture }, uV: { value: rV.texture }, uL: { value: new THREE.Vector3(0, 1, 0) } }, sunMat = mk(`uniform sampler2D uH, uV; uniform vec3 uL; ${px}
    float lit( vec2 uv, float r ) { vec4 o = texture2D( uH, uv ); float g = o.g + 0.4, l = 1.0; vec2 d = normalize( uL.xz + 1e-5 ); float t = uL.y / max( length( uL.xz ), 1e-3 ), s = 1.5 + r; for ( int k = 0; k < 9; k ++ ) { l = min( l, 1.0 - smoothstep( -0.5, 1.5, texture2D( uH, uv + d * s / E ).r - g - s * t ) ); s = s * 1.5 + 0.7; } return l; }
    void main(){ vec4 v = vec4( 0.0 ); float w = 0.0, l = 0.0; vec2 p = ${(STEP * 1.0).toFixed(1)} / E; for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) { float k = ( i == 0 ? 2.0 : 1.0 ) * ( j == 0 ? 2.0 : 1.0 ); v += k * texture2D( uV, vUv + vec2( i, j ) * p ); } v /= 16.0;
      float r = fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( 0.0671, 0.00584 ) ) ) ); for ( int k = 0; k < 6; k ++ ) { float a = ( float( k ) + r ) * 2.4, s = 1.0 + 2.6 * float( k ); vec2 q = vUv + vec2( cos( a ), sin( a ) ) * s / E; float f = texture2D( uH, q ).b < 0.5 ? 1.0 : 0.02; l += f * lit( q, r ); w += f; }
      gl_FragColor = vec4( v.xyz, l / w * ( 1.0 - 0.65 * step( 60.0, v.y ) ) ); }`, uS);
  for (const [i, p] of (G?.lamps ?? []).slice(0, 14).entries()) { const a = G.lamps[Math.max(0, i - 1)], b = G.lamps[Math.min(G.lamps.length - 1, i + 1)]; u.ujRow.value[i].set(p[0], p[1], p[2], Math.atan2(b[2] - a[2], b[0] - a[0])); }
  if (G) { const a = G.lamps[0], b = G.lamps[G.lamps.length - 1], x = b[0] - a[0], z = b[2] - a[2], k = (G.lamps.length - 1) / (x * x + z * z); u.ujRowA.value.set(a[0], a[2], x * k, z * k); }
  // The headlights as a fan of 64 directions, sideways slope -0.95 to 0.95, seen from half a metre behind the middle of the car: how bright, how far to the first house or wall, how high.
  // It lies in the outermost row of the lamp layer, where the city has ended and next to nothing is read (ujO; hence small numbers only), so no material needs another texture
  const FAN = 64, strip64 = new Uint16Array(FAN * 4), fanT = new THREE.DataTexture(strip64, FAN, 1, THREE.RGBAFormat, HF), fanAt = new THREE.Vector3(2, 0, 1), near = [], free = new Float32Array(FAN), nose = new THREE.Vector3(), ahead = new THREE.Vector3(), side = new THREE.Vector3(), half = THREE.DataUtils.toHalfFloat;
  u.ujBeam.value.set((fanAt.x + 0.5) / nx, (FAN - 1) / nx, (fanAt.y + 0.5) / nz, 1);
  const reach = v => { if (!v.headlights || !renderer.properties.get(rF.texture).__webglTexture) return; /* the maps get their memory only when they are first drawn, some frames after the start; before that there is nothing to write into */ const high = v.headlights > 1; free.fill(100); u.ujBeam.value.w = high ? 0.3 : 1;
    nose.set(0, 0.7, 0.52).applyQuaternion(v.quat).add(v.pos); ahead.set(0, 0, -1).applyQuaternion(v.quat); side.set(1, 0, 0).applyQuaternion(v.quat); near.length = 0;
    if (ctx.colliders) for (const o of ctx.colliders.query(nose.x + ahead.x * 34, nose.z + ahead.z * 34, 42, nose.y, nose.y + 6, near)) { if (o.t || o.race || !/building|wall/.test(o.kind) || o.y1 < nose.y + 0.3) continue;
      const ex = o.bx - o.ax, ez = o.bz - o.az, px = o.ax - nose.x, pz = o.az - nose.z;
      for (let i = 0; i < FAN; i++) { const s = (i / (FAN - 1) - 0.5) * 1.9, dx = ahead.x + side.x * s, dz = ahead.z + side.z * s, det = dx * ez - dz * ex; if (Math.abs(det) < 1e-6) continue; const t = (px * ez - pz * ex) / det, k = (px * dz - pz * dx) / det; if (t > 2.5 && t < free[i] && k >= 0 && k <= 1 && o.y0 < nose.y + 0.6 + 0.08 * t) free[i] = t; /* uphill the houses stand higher; an arch over the road does not count */ } }
    for (let i = 0, k = 0; i < FAN; i++) { const s = (i / (FAN - 1) - 0.5) * 1.9, w = Math.exp(-((s - 0.05) ** 2) * 4.2), c = Math.abs(s) - 0.25; const wide = Math.exp(-((s - 0.05) ** 2) * 2.6); strip64[k++] = half(high ? w : wide * (0.42 + 0.38 * Math.exp(-c * c * 26))); strip64[k++] = half(high ? w : wide); strip64[k++] = half(free[i] / 100); strip64[k++] = half(high ? 0.17 : 0.036 + 0.10 * Math.min(Math.max(s, 0), 0.3)); }
    renderer.copyTextureToTexture(fanT, rF.texture, null, fanAt); };
  const last = new THREE.Vector3(0, -2, 0), one = new THREE.Vector3(1, 1, 1);
  // a coarse copy for the CPU, read back once at load: how open is the sky where the camera stands (eye adaptation)
  const cw = 172, ch = 101, cg = new Float32Array(cw * ch).fill(1), rC = new THREE.WebGLRenderTarget(cw, ch, { depthBuffer: false }), rough = mk('uniform sampler2D uV; void main(){ float s = 0.0; for ( int j = 0; j < 4; j ++ ) for ( int i = 0; i < 4; i ++ ) s += texture2D( uV, vUv + ( vec2( i, j ) - 1.5 ) * vec2( 0.0015, 0.0025 ) ).r; gl_FragColor = vec4( s / 16.0 ); }', { uV: { value: rV.texture } });
  const rR = new THREE.WebGLRenderTarget(686, 403, { depthBuffer: false }), tops = mk('uniform sampler2D uH; void main(){ gl_FragColor = vec4( texture2D( uH, vUv ).r / 204.0 ); }', { uH: { value: rH.texture } });
  const all = [[bs, rH], ...laid, [film, rH], [see, rV], [bend, rN], [rough, rC], [tops, rR]], there = ([m, to]) => { if (!m.isScene) quad.material = m; return ctx.warm.can(m.isScene ? m : sc, cam, to); };
  const coarse = () => { pass(rC, rough); const b8 = new Uint8Array(cw * ch * 4); renderer.readRenderTargetPixels(rC, 0, 0, cw, ch, b8); for (let i = 0; i < cg.length; i++) cg[i] = b8[i * 4] / 255; };
  /** starts all programs that draw() needs */
  const ask = async () => { if (ctx.slice?.on && ctx.warm?.can) for (const a of all) { there(a); await rest(ctx); } };
  /** a big picture in strips, so that the card is free for the menu in between */
  const slabs = async (target, mat) => { const h = ctx.slice?.on ? Math.ceil(nz / 6) : nz; for (let y = 0; y < nz; y += h) { target.scissorTest = true; target.scissor.set(0, y, nx, h); pass(target, mat); await settled(ctx); } target.scissorTest = false; target.scissor.set(0, 0, nx, nz); };
  /** everything that stays as it is, once at load */
  const draw = async () => {
    await steps(ctx, read()); for (const a of all) await ready(ctx, () => there(a));
    pass(rH, film, true); kt.dispose(); await settled(ctx); put(bs, rH); g.dispose(); const [a, b, c] = laid; if (a) put(...a); await settled(ctx);
    await slabs(rV, see); await slabs(rN, bend); if (b) { put(...b); put(...c); strip.dispose(); for (const [s] of laid) s.children[0].material.dispose(); }
    coarse(); await settled(ctx);
    pass(rR, tops); const r8 = new Uint8Array(hw * hh * 4); renderer.readRenderTargetPixels(rR, 0, 0, hw, hh, r8); roofs = new Uint8Array(hw * hh); for (let i = 0; i < roofs.length; i++) roofs[i] = r8[i * 4]; rR.dispose(); tops.dispose();
  };
  // Crowns and canopies take their share of the sky from the ground below. Each is a disc: the part of the sky it covers, seen from a spot beside or below it, has a closed form
  const shades = function* () {
    const at = [], P = ctx.mods.props, a = new THREE.Matrix4(), e = V3(), q = new THREE.Quaternion(), sc = V3(), put = (x, z, r, h, o) => at.push(x, z, r, Math.max(0.5, h), o);
    for (const p of Object.values(P?.flora?.pools ?? {})) { const geo = p.lods?.[0]?.geo; if (!p.mats || !geo) continue; if (!geo.boundingBox) geo.computeBoundingBox(); const b = geo.boundingBox, h = b.max.y; if (h < 3) continue; const w = Math.min(b.max.x - b.min.x, b.max.z - b.min.z) * 0.44;
      for (let i = 0; i < p.mats.length; i += 16) { if (!(i & 1023)) yield; a.fromArray(p.mats, i).decompose(e, q, sc); if (h * sc.y < 3) continue; put(e.x, e.z, w * sc.x, h * sc.y * 0.55, 0.8); } }
    for (const p of P?.pools ?? []) { if (!/^(shelter|canopy|canopySeat)$/.test(p.name) || !p.mats) continue; for (let i = 0; i < p.mats.length; i += 16) { const m = p.mats; put(m[i + 12] + m[i + 8] * -0.75, m[i + 14] + m[i + 10] * -0.75, 1.7, 2.4, 0.92); } } yield;
    if (!at.length) return null; crowns = new Uint8Array(hw * hh); for (let i = 0; i < at.length; i += 5) { const u = (at[i] - X0) / W * hw, v = (at[i + 1] - Z0) / H * hh, r = at[i + 2] * 0.23, t = Math.min(255, at[i + 3] * 1.7 / 0.2); if (at[i + 4] < 0.85) for (let b = Math.max(0, Math.round(v - r)); b <= Math.min(hh - 1, v + r); b++) for (let c = Math.max(0, Math.round(u - r)); c <= Math.min(hw - 1, u + r); c++) if ((c + 0.5 - u) ** 2 + (b + 0.5 - v) ** 2 <= r * r) crowns[b * hw + c] = Math.max(crowns[b * hw + c], t); } yield; const g = new THREE.InstancedBufferGeometry(), ib = new THREE.InstancedInterleavedBuffer(new Float32Array(at), 5); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aC', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('aO', new THREE.InterleavedBufferAttribute(ib, 1, 4)); g.instanceCount = at.length / 5;
    const mat = (out, o) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, ...o, vertexShader: `attribute vec4 aC; attribute float aO; varying vec2 vQ; varying vec3 vC; void main(){ vC = vec3( aC.zw, aO ); vQ = position.xy * ( aC.z + 2.5 * aC.w ); gl_Position = vec4( ( aC.xy + vQ - vec2( ${X0}.0, ${Z0}.0 ) ) / vec2( ${W}.0, ${H}.0 ) * 2.0 - 1.0, 0.0, 1.0 ); }`, fragmentShader: `precision highp float; varying vec2 vQ; varying vec3 vC; void main(){ float d = dot( vQ, vQ ), r = vC.x * vC.x, h = vC.y * vC.y, s = h + d + r, f = 0.5 * ( 1.0 - ( h + d - r ) / sqrt( max( s * s - 4.0 * d * r, 1e-4 ) ) ) * vC.z; ${out} }` })), S = new THREE.Scene(); m.frustumCulled = false; S.add(m); return S; };
    return { n: at.length / 5, all: [mat('gl_FragColor = vec4( 1.0 - f, 1.0, 1.0, 1.0 );', { blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), mat('gl_FragColor = vec4( -1e3, sqrt( d ) < vC.x ? vC.y * 1.6 : 0.0, -1e3, -1e3 );', { blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor })], done: () => g.dispose() };
  };
  let shade = null, shaded = false; const shadeNow = () => { shade ??= whole(shades()) ?? { n: 0, all: [], done() {} }; if (!drawn(shade.all, () => { for (const s of shade.all) put(s, rV); })) return false; shade.done(); shaded = true; coarse(); last.set(0, -2, 0); return true; };
  // the roofs again, coarse, for the CPU: is the street ahead in the sun? (eye adaptation)
  const hw = 686, hh = 403; let roofs = null, crowns = null;
  let sunFull = 1; /** share of the road ahead in the sun, tree shade a quarter; sunFull: only what is in full sun */
  const sunAhead = (p, f, dir) => { if (!roofs) return 1; const l = Math.hypot(dir.x, dir.z), tn = dir.y / Math.max(l, 1e-3), dx = dir.x / Math.max(l, 1e-3), dz = dir.z / Math.max(l, 1e-3); let s = 0, w = 0, full = 0;
    for (let i = 0; i < 12; i++) { const d = 4 + 3.6 * i, o = ((i * 7) % 5 - 2) * 0.09 * d, x = p.x + f.x * d - f.z * o, z = p.z + f.z * d + f.x * o, k = 1 / (1 + d * 0.03), y = Math.max(0, ground.heightAt(x, z)) + 1.2; let lit = 1; for (let t = 2.5; t < 160; t *= 1.3) { const u = Math.floor((x + dx * t - X0) / W * hw), v = Math.floor((z + dz * t - Z0) / H * hh); if (u < 0 || v < 0 || u >= hw || v >= hh) break; const up = tn * t + 1.2, c = crowns ? crowns[v * hw + u] * 0.2 : 0; if (up < c && up > c * 0.4) lit = Math.min(lit, 0.25); if (roofs[v * hw + u] * 0.8 - 1 > y + tn * t) { lit = 0; break; } } s += lit * k; w += k; if (lit === 1) full += k; } sunFull = full / w; return s / w; };
  const light = createLightmap(ctx, { X0, Z0, W, H, nx, nz, STEP, rH, bent: rN, vis: rV.texture, map: rF, gallery: G, pass, drawn, mk, can }); let wait = 0;
  return {
    u, map: rF, height: rH, vis: rV, light, /** what lamps.js draws its layers with */ kit: { pass, mk, can, nx, nz }, gallery: G, ask, draw, sunAhead, get sunFull() { return sunFull; }, get shades() { return shade?.n ?? -1; }, /** the list of crowns and canopies, ahead of the first picture; a generator */ *crowns() { if (!shade && ctx.mods.props) shade = (yield* shades()) ?? { n: 0, all: [], done() {} }; },
    /** 0..1, share of open sky around a place on the ground */
    openAt(x, z) { const u0 = (x - X0) / W * cw - 0.5, v0 = (z - Z0) / H * ch - 0.5, i = Math.floor(u0), j = Math.floor(v0); if (i < 0 || j < 0 || i >= cw - 1 || j >= ch - 1) return 1; const a = u0 - i, b = v0 - j, k = j * cw + i; return (cg[k] * (1 - a) + cg[k + 1] * a) * (1 - b) + (cg[k + cw] * (1 - a) + cg[k + cw + 1] * a) * b; },
    update(dir, now = false) { u.ujWetL.value = ctx.quality.name === 'low' ? Math.min(1, ctx.shared.uWet.value * 1.15) : 0; if (G) { const p = ctx.camera?.position, m = G.lamps[7]; u.ujRoof.value = !p || Math.hypot(p.x - m[0], p.z - m[2]) < 320 ? 1 : 0; /* further away than this nobody sees under the roof */ } if (!light.ready && ((ctx.mods.buildings && ctx.mods.props) || ++wait > 8)) { if (light.build()) light.sun(last.y > -1 ? last : dir); }
      if (!shaded && ctx.mods.props) shadeNow();
      if (last.dot(dir) < 0.99966) { uS.uL.value.copy(dir); if (drawn([sunMat], () => pass(rF, sunMat))) { last.copy(dir); light.sun(dir); } } else light.step(now); if (now) light.step(true); const h = Math.hypot(dir.x, dir.z) || 1; u.ujGi.value.x = dir.x / h; u.ujGi.value.y = dir.z / h; const v = ctx.mods.vehicle?.state; if (v?.pos && v.quat && !v.inWater) u.ujCar.value.compose(v.pos, v.quat, one).invert(); if (v?.pos && v.quat) reach(v); },
  };
}
