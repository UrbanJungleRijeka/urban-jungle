// The one tone curve of the game (scene light -> display-linear). A photographic print curve per channel: strong contrast through the middle, a long shoulder so sunlit plaster
// reaches 85 % and only glints reach white, true blacks in doorways and under cars. Contrast per channel also deepens colour where the picture is dark, as film does.
// Used by post.js, and by the renderer itself when post is off (three's CustomToneMapping).
import * as THREE from 'three';
import { shareUniforms } from './csm.js';
/** by day the light itself has the contrast of the sun, so the curve needs less of its own: this much is taken off its power (0 at night). Set by environment.js */
export const TOE = { value: 0 };
export const TONE = /* glsl */`
uniform float ujToe;
vec3 ujTone( vec3 c ) {
  c *= 1.3; float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); c = max( l + ( c - l ) * 1.1, 0.0 );      // colour first, then contrast
  float m = max( c.r, max( c.g, c.b ) ); c = mix( c, vec3( m ), 0.55 * smoothstep( 1.6, 9.0, m ) );          // lamps and glints burn out to white, plaster does not
  m = max( c.r, max( c.g, c.b ) ); float p = 1.5 - ujToe; vec3 y = pow( c / 0.47, vec3( p ) ); y /= 1.0 + y; float ym = pow( m / 0.47, p ); ym /= 1.0 + ym;
  return clamp( mix( y, c * ( ym / max( m, 1e-5 ) ), 0.45 ) * 1.03, 0.0, 1.0 );                                 // half of it keeps the hue: ochre stays ochre instead of turning lemon
}
`;
export function installTone() { const C = THREE.ShaderChunk; shareUniforms({ ujToe: TOE }); for (const s of ['basic', 'points', 'sprite']) THREE.ShaderLib[s].uniforms.ujToe = TOE; if (!C.tonemapping_pars_fragment.includes('ujTone')) C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', TONE + 'vec3 CustomToneMapping( vec3 color ) { return ujTone( color * toneMappingExposure ); }'); }
