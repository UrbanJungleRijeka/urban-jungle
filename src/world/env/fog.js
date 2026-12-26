// Aerial perspective for every fogged material in the game (patches three's fog chunks, so import this before any shader compiles).
// scene.fog is a THREE.Fog with this meaning:  far = visibility in metres (2 % contrast left), color = horizon colour away from the sun,
// near = -(sun azimuth in 1/256 turns + 0.99 * glow strength).  Haze thins with height and is brighter towards the sun.
import * as THREE from 'three';
const C = THREE.ShaderChunk;
export function installFog(far, coastal = false) {
  // Lamps and headlights stay in the scene at intensity 0 by day (so nothing recompiles at dusk); skip their shading then. First two calls = point, spot.
  if (!C.lights_fragment_begin.includes('directLight.visible ) RE_Direct')) { let n = 0; C.lights_fragment_begin = C.lights_fragment_begin.replace(/RE_Direct\( directLight,/g, m => n++ < 2 ? `if ( directLight.visible ) ${m}` : m); }
  // The only spot lights are the headlamps of the car. A dipped beam: flat top edge that climbs a little to the right, wide below, a few per cent of stray light above. Main beam: the edge goes up.
  if (!C.lights_pars_begin.includes('ujCut')) {
    const a = C.lights_pars_begin.indexOf('void getSpotLightInfo('), b = C.lights_pars_begin.indexOf('#endif', a); if (a < 0 || b < 0) console.error('fog: spot light chunk changed');
    else C.lights_pars_begin = C.lights_pars_begin.slice(0, a) + /* glsl */`void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 p = geometryPosition - spotLight.position, f = - spotLight.direction, u = viewMatrix[ 1 ].xyz; float d = length( p ), z = dot( p, f ); light.direction = - p / max( d, 0.001 ); light.color = vec3( 0.0 ); light.visible = false;
		if ( spotLight.color.r <= 0.0 || z < 0.05 || d > spotLight.distance ) return;
		u = normalize( u - f * dot( u, f ) ); float ax = dot( p, cross( f, u ) ) / z, ay = dot( p, u ) / z, hi = step( 0.93, spotLight.coneCos ), ujCut = mix( 0.036 + 0.10 * clamp( ax, 0.0, 0.3 ), 0.17, hi );
		float s = smoothstep( ujCut, ujCut - mix( 0.030, 0.13, hi ), ay ) * exp( - ( ax - 0.05 ) * ( ax - 0.05 ) * 4.2 ) * smoothstep( - 0.75, - 0.10, ay ) + 0.03 * exp( - ( ax * ax + ay * ay ) * 3.0 );
		light.color = spotLight.color * s * 0.74 / ( 1.0 + 0.028 * d ) * getDistanceAttenuation( d, spotLight.distance, spotLight.decay ); light.visible = light.color.r > 0.0004;
	}
` + C.lights_pars_begin.slice(b);
    // Seen from a car the road takes this light at two or three degrees, a wall takes it square: thirty to one, which no exposure holds. The road gets a steeper ray, upright things less of it.
    const g = 'getSpotLightInfo( spotLight, geometryPosition, directLight );'; if (!C.lights_fragment_begin.includes(g)) console.error('fog: spot loop changed');
    C.lights_fragment_begin = C.lights_fragment_begin.replace(g, `directLight.visible = false; directLight.color = vec3( 0.0 ); directLight.direction = geometryNormal;
		#if defined( UJ_AMB ) && UNROLLED_LOOP_INDEX == 0 // both lamps of the car are one light here. Seen from half a metre behind the middle of the car the beam is a fan; ujBeam says where its strip lies: r light on the road, g on upright things, b hundreds of free metres up to the first house or wall, a upper edge (ambient.js, reach)
		if ( spotLight.color.r > 0.0 ) { vec3 ujCp = ( ujCar * vec4( cameraPosition + vFogRay, 1.0 ) ).xyz - vec3( 0.0, 0.70, 0.52 ); float ujCz = - ujCp.z, ujCd2 = dot( ujCp, ujCp ) * ujBeam.w;
			if ( ujCz > 2.55 && ujCd2 < 6400.0 ) {
				vec4 ujT = textureLod( ujSky, vec3( ujBeam.x + ujBeam.y * clamp( ujCp.x / ujCz / 1.9 + 0.5, 0.0, 1.0 ), ujBeam.z, 1.0 ), 0.0 ); vec3 ujUp = viewMatrix[ 1 ].xyz; float ujGr = smoothstep( 0.55, 0.85, dot( geometryNormal, ujUp ) ), ujAy = ujCp.y / ( ujCz - 2.5 );
				directLight.color = spotLight.color * ( max( 1.0 - smoothstep( ujT.a * 0.3, ujT.a, ujAy ), 0.03 ) * ( 1.0 - ujCd2 / 6400.0 ) * smoothstep( 2.55, 5.5, ujCz ) * ( 1.0 - smoothstep( ujT.b * 100.0 + 0.6, ujT.b * 100.0 + 1.8, ujCz ) )
					* mix( ujT.g * 0.100 / ( 1.0 + ujCd2 / 2600.0 ), ujT.r * ( 0.35 + 0.0185 * ujCd2 ) / ( 1.0 + 2.0e-5 * ujCd2 * ujCd2 ) * ( 1.0 + 0.7 * ujWetM + 1.2 * ujWetL ), ujGr ) );
				directLight.direction = normalize( normalize( spotLight.position - geometryPosition ) + ujUp * ( 0.17 * ujGr ) ); directLight.visible = directLight.color.r > 0.0004; } }
		#endif`);
  }
  C.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vFogRay;
#endif`;
  C.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z; vFogRay = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogRay;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear, fogFar;
  #endif
#endif`;
  C.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth ) );
  #else
  {
    float ujD = length( vFogRay ), ujP = max( -fogNear, 0.0 ), ujA = floor( ujP ) * 0.0245436926, ujS = fract( ujP );
    float ujK = clamp( dot( vFogRay, vec3( sin( ujA ), 0.0, -cos( ujA ) ) ) / max( ujD, 0.001 ) * 0.5 + 0.5, 0.0, 1.0 ); ujK *= ujK; ujK *= ujK * ujS; float ujG = ujK * mix( 0.2, 1.0, smoothstep( 150.0, 1200.0, ujD ) ), ujE = max( ujD - 300.0, 0.0 );
    float ujH = exp( -max( cameraPosition.y + 0.5 * vFogRay.y, 0.0 ) / 260.0 );
    vec3 ujT = exp( -3.9 * ujD * ujD / ( ujD + 14.0 ) / fogFar * ujH * mix( vec3( 1.0 ), vec3( 0.75, 1.0, 1.35 ), smoothstep( 500.0, 5000.0, fogFar ) ) );
    // The thin marine layer separates successive blocks, especially down long avenues.
    float ujCoast = 1.0 - exp(-max(ujD-12.0, 0.0) * 0.007);
    ${coastal ? `// Cool marine air between the first blocks and the hillside.
    float airDepth = smoothstep(65., 680., ujD) * smoothstep(4000., 12000., fogFar);
    ujT *= 1. - vec3(.105, .078, .048) * airDepth * ujH;` : ''}
    ujT *= 1.0 - ujCoast * ujH * smoothstep(600.0, 7000.0, fogFar) * vec3(0.125, 0.155, 0.195);
    ujT *= exp( -vec3( 0.8, 1.0, 1.25 ) * min( ujE * ujE / ( ujE + 500.0 ), 4000.0 ) / 2000.0 * exp( -max( cameraPosition.y + 0.5 * vFogRay.y, 0.0 ) / 130.0 ) ); // town air: thin and low. Nothing below 300 m, one per cent at 400 m, about half at 2 km
    #ifndef UJ_NOFAR // backdrop objects shrink away instead: they stand in front of hills that never fade
    ujT *= 1.0 - smoothstep( ${(far * 0.87).toFixed(1)}, ${(far * 0.98).toFixed(1)}, vFogDepth );
    #endif
    gl_FragColor.rgb = mix( fogColor * ( 1.0 + ujG * vec3( 1.6, 0.6, -0.3 ) + ( 1.0 - ujK ) * smoothstep( 500.0, 5000.0, fogFar ) * vec3( -0.12, -0.02, 0.12 ) ), gl_FragColor.rgb, ujT );
  }
  #endif
#endif`;
}
