// One foliage shader for every plant at every distance: soft crown normals, translucent leaves, matte bark, layered wind, dithered detail changes.
import * as THREE from 'three';
import { UNPACK } from '../kit.js';
import { RUN } from '../../../core/device.js';
/** low and phones: leaves and bark in plain colours, the shaders are word for word those of version 34. Everything above has the richer leaves and bark. Decided before this file loads, as in data.js */
const PLAIN = RUN.lite || RUN.name === 'low';
const COAST = !RUN.lite && /^(high|ultra)$/.test(RUN.name);
export const AT = 0.42;
/** uCam: eye of the main camera (shadow passes and mirrors must pick the same detail). uWind: direction x,z, strength 0..1, wind clock */
export const U = { uCam: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector4(1, 0, 0.2, 0) }, uBand: { value: 0.03 }, uShare: { value: 10 }, uCrowd: { value: 1 }, uMid: { value: 110 },
  /** ground grass only: how much darker when wet, light through the blade, share of the soil colour, strength of the green */ uGr: { value: new THREE.Vector4(.56, .5, .16, .88) },
  /** sun on bright leaves (young planes, limes): from which to which brightness of the leaf colour it is held back, how strongly, what is left of the green. Dark crowns stay as they are */ uSunLeaf: { value: PLAIN && !RUN.fine ? new THREE.Vector4(.06, .13, 1, .58) : new THREE.Vector4(.07, .17, .92, .70) }, /** the same for the light of the sky: how strongly, what is left of the green */ uSkyLeaf: { value: PLAIN && !RUN.fine ? new THREE.Vector2(1, .78) : new THREE.Vector2(.90, .85) }, /** leaves near the camera. x: gaps inside a spray are closed up close too (1) or only far away (0); y: contrast between the leaves of one spray; z: tilt from leaf to leaf; w: how far neighbouring leaves differ in shade */ uLeafT: { value: new THREE.Vector4(0, .7, 1.7, 1.8) } };
/** share of its sprays a crown shows at distance d; the rest has shrunk away and the others have grown to cover the same area. uShare = distance up to which all are there */
export const share = (d, d0) => Math.min(1.25, Math.pow(d0 / Math.max(d, 0.1), 1.2)), reach = (f, d0) => d0 * Math.pow(1 / f, 1 / 1.2);
const OWN = `vec2 own(vec2 p) { p = floor(p * 8.); return fract(sin(vec2(dot(p, vec2(12.9898, 78.233)), dot(p, vec2(39.346, 11.135)))) * 43758.5453); }
vec3 ownGreen(vec2 h) { return mix(vec3(0.74, 0.9, 0.78), vec3(1.12, 1.06, 0.88), h.x) * mix(0.84, 1.16, h.y); }\n`;
const THIN = OWN + `uniform float uShare; vec3 thinned(vec4 c, float d, float top) { if (c.w == 0. && c.xyz == vec3(0.)) return vec3(0.); float f = min(min(1.25, pow(uShare / max(d, .1), 1.2)), top);
  ${COAST ? `// Retain the connected core of the middle mesh. Let tips thin out
  // before making the remaining leaves larger than the branch supporting them.
  // Converge to each mesh's card count at the hand-off. A fixed density
  // floor would lose a row of cards all at once at the last transition.
  f = min(top, f * (1. + .18*smoothstep(.10,.18,f)*(1.-smoothstep(.19,.24,f))
                       + .11*smoothstep(.24,.34,f)*(1.-smoothstep(.48,.65,f))));
  float radius = mix(.84,.97,smoothstep(.22,.96,f)) * pow(min(1.,f),-.225 - .12*fract(c.w*113.));
  return c.xyz * (radius * smoothstep(0., .13, 1.-max(c.w,0.)/f) - 1.);` : ` return c.xyz * ${PLAIN ? '(pow(min(f, 1.), -(.18 + .32' : '(mix(.88, 1., smoothstep(25., 68., d)) * pow(min(f, 1.), -(.26 + .18'} * fract(c.w * 113.))) * smoothstep(0., .18, 1. - max(c.w, 0.) / f) - 1.);`} }\n`;

const VERT_PARS = THIN + `attribute vec4 aA; attribute vec4 aB; attribute vec4 aux; attribute vec4 aLod; attribute vec4 aC; uniform vec3 uCam; uniform vec4 uWind; uniform float uBand, uCrowd, uMid; varying float vLayer; varying float vFade;
  /** a flat card seen at a slant is squeezed, and its leaves run together into brush strokes. So every card of a crown turns part of the way towards the eye around its own middle; the last few that stand on edge shrink away. o: way from the middle; returns the size left */
  float faced(inout vec3 p, inout vec3 o) {
    if (dot(o, o) < 1e-5) return 1.; mat3 im = mat3(instanceMatrix); vec3 m = p - o, v = normalize((uCam - instanceMatrix[3].xyz) * im - m * dot(im[0], im[0]));
    vec2 e = aB.zw * 2. - 1.; vec3 n = vec3(e, 1. - abs(e.x) - abs(e.y)); if (n.z < 0.) n.xy = (1. - abs(n.yx)) * vec2(n.x < 0. ? -1. : 1., n.y < 0. ? -1. : 1.); n = normalize(n);
    float c = dot(n, v); if (c < 0.) { n = -n; c = -c; } c = min(c, 1.); vec3 k = cross(n, v); k /= max(length(k), 1e-4); float a = acos(c) * ${COAST ? '.49' : '.38'}, s = sin(a), q = cos(a);
    o = o * q + cross(k, o) * s + k * dot(k, o) * (1. - q); p = m + o; return ${COAST ? 'smoothstep(.005, .17, c)' : 'smoothstep(.06, .30, c)'};
  }
  /** trunk leans with the gusts, branches swing around it, leaves flutter on top */
  void sway(inout vec3 p) {
    mat3 im = mat3(instanceMatrix); float s2 = max(dot(im[0], im[0]), 1e-4); vec3 o = instanceMatrix[3].xyz; float k = uWind.z, t = uWind.w, ph = aux.w * 6.283 + o.x * .045 + o.z * .037;
    float h = max(0., p.y) * .075, g = .5 + .5 * sin(t * .55 + ph * .5); vec3 w = vec3(uWind.x, 0., uWind.y);
    ${COAST ? `// Bend wood and leaves in the same local space. The base stays fixed.
    float branch = smoothstep(1.8, 6., p.y);
    // Keep fine supports visible as their projected diameter falls below a pixel.
    // The branch and all the leaf cards attached to it still bend together.
    if (branch > 0. && aA.z < 6.5/255. && aC.xyz == vec3(0.)) {
      float d = distance(o.xz, uCam.xz);
      p += normal.xyz * branch * (.005 + .027*smoothstep(12.,64.,d)) * inversesqrt(s2);
    }
    // One long curve over the height of a tree: with .83 a tall bare trunk (umbrella pines) swung to and fro like a snake.
    vec2 side = sin(vec2(ph,ph*2.) + p.y*.34 + p.zx*.41);
    p.xz += branch * (side*.24 + vec2(.15,-.09)*sin(ph*3.));
    p.y += branch * .24 * sin(p.x*.89 + p.z*.61 + ph);
    k *= 1.33 + .29 * sin(t*1.52 + dot(o.xz,w.xz)*.11);` : ''}
    vec3 d = w * h * h * k * (.22 + .30 * g + .12 * sin(t * 1.55 + ph));
    d += (w * sin(t * 1.9 + aB.y * 17. + ph) + vec3(0., .7, 0.) * sin(t * 2.3 + aB.y * 23. + ph)) * aB.x * (.012 + k * .10 * (.35 + g));
    d += vec3(sin(t * 3.7 + aB.y * 61. + p.x * 4.), .8 * sin(t * 4.3 + aB.y * 47. + p.z * 4.), sin(t * 3.1 + aB.y * 37. + p.y * 4.)) * aA.w * (.005 + .024 * k * (.4 + g));
    p += (d * im) / s2;
  }
  /** aLod: starts at x, ends at z (metres); y = largest share of sprays in this mesh, w = least half width of the change-over. The band is a tenth of a second of travel, so nothing stands half dissolved when the car stands. 0..1 = share of pixels shown; negative = the other half of the dither pattern */
  float lodFade() { float d = distance(instanceMatrix[3].xz, uCam.xz), a = uBand, b = max(aLod.w, uBand), s = aLod.x * uCrowd, e = aLod.w > .02 ? aLod.z : min(aLod.z * uCrowd, uMid); if (e >= uMid) b = max(b, 4.); if (d < s + a) return -(1. - smoothstep(s - a, s + a, d)) - 1e-4; return 1. - smoothstep(e - b, e + b, d); }\n`;
/** how much of its own light and shade a bough keeps: crowns in boughs (boughs.js) carry it in the length of their normals, everything else has length 1 and stays as it was */ const LOOSE = '(1. - smoothstep(.5, .97, length(vec3(normal))))';
/** trees only (leaves higher than about 3 m; shrubs and hedges stay below): the whole crown is one body to the sun, not every leaf mass for itself */
const CROWN = `vec3 objectNormal = vec3(normal); if (dot(aC.xyz, aC.xyz) > 1e-5) { float cr = length(position.xz) + .8; objectNormal = normalize(mix(normalize(objectNormal), normalize(vec3(position.x / cr, objectNormal.y * .75 + .12, position.z / cr)), (0.9 - .85 * ${LOOSE}) * smoothstep(2.4, 3.8, position.y * length(instanceMatrix[1].xyz)))); }`;
const DITHER = 'varying float vFade; float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }\n';
/** leaves right in front of the lens dissolve (uNearFade metres, set by vehicle/cameras.js; 0 = off). Only what the eye sees: the shadow pass does not use it */
const NEAR = p => `if (uNearFade > .01) { float nd = length(${p}); if (nd < uNearFade && ign(gl_FragCoord.xy) >= smoothstep(uNearFade * .8, uNearFade, nd)) discard; }`;
const FADE = '{ float n = ign(gl_FragCoord.xy); if (vFade < 0. ? n < -vFade : n >= vFade) discard; }';

const SIG = 'const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight';
/** leaves: wrapped diffuse, light through the blade (strongest when looking towards the lamp), a broad weak sheen. Bark: plain diffuse. No GGX, no reflection lookups. */
const LIGHT = `#include <lights_physical_pars_fragment>
  #define UJ_LAMPSET gLamp
  /** gLift: 1 on the leaves of trees and shrubs, 0 on bark and grass. A lit crown is many leaves deep: light that one leaf lets through the next one sends back, so dark leaves together are brighter and greener than one alone */
  uniform vec4 uSunLeaf; uniform vec2 uSkyLeaf; uniform vec4 uLeafT; float gLift = 0.; vec3 lifted(vec3 c) { float l = dot(c, vec3(.3, .59, .11)), k = gLift * (1. - smoothstep(.05, .14, l)); return c * mix(vec3(1.), vec3(1.22, 1.22, 1.18), k); }
  /** gDim: sun on leaves, gDimS: sky on leaves. Below 1 only at quality low, where nothing darkens the inside of a crown and the sunny side came out as bright as asphalt */
  vec3 gDim = vec3(1.); ${RUN.fine ? 'vec3 gDimS = vec3(1.)' : 'float gDimS = 1.'}; float gThin, gAO, gSheen, gSelf, gLamp, gSky = 1., gWet = 0.;${PLAIN ? '' : ' float gGreen = 1., gBig = 0., gRim = 0., gFlat = 1.;'} vec3 gSoft; vec4 gShift; vec3 gThru;
  /** light of the sky inside a crown: less with depth, but greener (it has been through leaves), plus the grey sky shine on the waxy upper sides */
  vec3 scatter(vec3 c) { float a = pow(gAO, mix(.45, .52, step(.001, gThin))), leaf = step(.001, gThin); vec3 hold = mix(vec3(1.), vec3(uSkyLeaf.y * .94, uSkyLeaf.y, .97), gLift * uSkyLeaf.x * smoothstep(uSunLeaf.x, uSunLeaf.y, dot(c, vec3(.3, .59, .11)))); c = mix(c, lifted(c), .35 * gAO * gAO); return hold * mix(1., 1.12 + .40 * gWet, leaf) * ((c + gThru * gThin * 0.27 + vec3(.019, .021, .022) * gSky * leaf * gAO) * a + c * pow(c, vec3(.4)) * (1. - a) * leaf * 1.15); }
  void RE_Direct_Leaf(const in IncidentLight directLight, ${SIG}) {
    vec3 lc = directLight.color; float lamp = step(.5, gLamp); if (gLamp > .5) { float l = dot(lc, vec3(.3, .59, .11)); lc *= (gLamp > 1.5 ? vec3(1.) : vec3(1., .88, .62)) * .58 / (1. + l * .16); }
    float nl = dot(geometryNormal, directLight.direction), wrap = ${PLAIN ? '.30' : '.24'} * step(.001, gThin), f = max(0., (nl + wrap) / (1. + wrap));
    float to = max(0., -dot(geometryViewDir, directLight.direction)), back = gThin * mix(0.42, 1., lamp) * (mix(.42, .62, lamp) * max(0., -nl * .7 + mix(.3, .5, lamp)) + mix(1.25, .90, lamp) * to * to * to); /* at night a lamp behind or inside a crown lights it from within */${PLAIN ? '' : `
    // The thin, sun-facing tips transmit yellow-green light. The inner
    // sprays stay cooler and allow just a little of the bounced light through.
    float leafSun = (1. - lamp) * gLift * gGreen * smoothstep(.20, 1.45, lc.r + lc.g);
    float crown = smoothstep(.20, .91, gAO);
    float lit = smoothstep(-.28, .90, dot(gSoft,directLight.direction));
    float layer = (.26 + .74*crown) * (.44 + .56*lit);
    lc *= mix(vec3(1.), mix(vec3(.98, 1.01, .94), vec3(1.23, 1.30, 1.09), layer), leafSun);
    back += leafSun * gThin * (.12 + .20*to*to) * (.25 + .75*crown);
    ${COAST ? `float edgeLight = leafSun * crown * to * to;
    back += edgeLight * gThin * (.24 + .42 * max(0.,-nl));
    lc *= mix(vec3(1.), vec3(.79,.89,.98) + vec3(.26,.13,.01)*layer, leafSun);` : ''}
    // one large light side and one shade side per crown; against the sun the thin rim of the crown lets some light through
    float big = gBig * gLift * (1. - lamp);
    lc *= mix(1., mix(mix(.32, 1.10, smoothstep(-.45, .62, dot(gSoft, directLight.direction))), 1.02, gRim * smoothstep(0., .7, to)), big) * gFlat; // gRim: a flat picture always faces the eye, but its thin top and rim still pass the sun behind it
`}
    vec3 H = normalize(directLight.direction + geometryViewDir); float s = pow(max(0., dot(gSoft, H)), 10.) * gSheen * max(0., dot(gSoft, directLight.direction)); /* from the smooth crown normal: a leaf normal here sparkles pixel by pixel */${PLAIN ? '' : `
    float glint = pow(max(dot(geometryNormal,H), 0.), 18.) * leafSun * crown * max(nl, 0.);
    reflectedLight.directSpecular += lc * vec3(1.,1.,.80) * (.009*glint);`}
    reflectedLight.directDiffuse += lc * RECIPROCAL_PI * ((gLamp > .5 ? material.diffuseColor : lifted(material.diffuseColor)) * f + gThru * back) * (gLamp > .5 ? vec3(1.) : mix(vec3(1.), vec3(uSunLeaf.w * .90, uSunLeaf.w, .96), gLift * uSunLeaf.z * smoothstep(uSunLeaf.x, uSunLeaf.y, dot(material.diffuseColor, vec3(.3, .59, .11))))) * mix(.52, 1.08, gAO) * gSelf * (gLamp > .5 ? vec3(1.) : gDim * mix(1., 0.86, gLift)); reflectedLight.directSpecular += lc * s * (gLamp > .5 ? .3 : 1.);
  }
  void RE_IndirectDiffuse_Leaf(const in vec3 irradiance, ${SIG}) { reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * scatter(material.diffuseColor) * gDimS; }
  void RE_IndirectSpecular_Leaf(const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, ${SIG}) { reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * scatter(material.diffuseColor) * gDimS; }
  #undef RE_Direct
  #undef RE_IndirectDiffuse
  #undef RE_IndirectSpecular
  #define RE_Direct RE_Direct_Leaf
  #define RE_IndirectDiffuse RE_IndirectDiffuse_Leaf
  #define RE_IndirectSpecular RE_IndirectSpecular_Leaf`;
const MATTE = 'PhysicalMaterial material; material.diffuseColor = diffuseColor.rgb; material.diffuseContribution = diffuseColor.rgb; material.roughness = 1.; material.metalness = 0.; material.specularColor = vec3(0.); material.specularColorBlended = vec3(0.); material.specularF90 = 0.;';
const MAPS = '#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)\n iblIrradiance += getIBLIrradiance(geometryNormal);\n#endif';
/** the light loops as they are now (other modules patch them), with a note in front of each saying what kind of lamp follows */
const LOOPS = () => { const c = THREE.ShaderChunk.lights_fragment_begin, p = '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', d = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'; return c.includes(p) && c.includes(d) ? c.replace(p, `gLamp = 1.;\n${p}`).replace(d, `gLamp = 0.;\n${d}`) : `gLamp = 0.;\n${c}`; }, SHIFT = t => t.replaceAll('vDirectionalShadowCoord[ i ]', '( vDirectionalShadowCoord[ i ] + gShift )');
const cheap = t => t.replace('#include <lights_fragment_begin>', SHIFT(LOOPS())).replace('#include <lights_physical_pars_fragment>', LIGHT).replace('#include <lights_physical_fragment>', MATTE).replace('#include <lights_fragment_maps>', MAPS);
/** colour of one spray: small differences in value and warmth, first yellow leaves where the tree has turned (vTint.w) */
const DIM = (ctx, leaf) => ctx.quality.finish ? /* the finished picture cools the shade itself, so the leaves start warmer */ ` if (${leaf}) { gDim = vec3(.48, .56, .42); gDimS = vec3(.78, .80, .62); }` : ctx.quality.name === 'low' ? ` if (${leaf}) { gDim = vec3(.54, .58, .64); gDimS = .78; }` : '';
const COLOUR = `/** hue: random per spray; leaf: differs from leaf to leaf, so yellow comes leaf by leaf and not spray by spray */
vec3 leafColour(vec3 c, vec4 tint, float hue, float turned) { float l = dot(c, vec3(.3, .59, .11)); c *= mix(${PLAIN ? 'vec3(.93, .95, .97), vec3(1.07, 1.04, 1.0)' : 'vec3(.88, .89, .88), vec3(1.16, 1.12, 1.03)'}, fract(hue * 7.3)); float a = turned; c = mix(vec3(l), c, .72); c = mix(c, l * vec3(1.22, 1.2, 0.54), a * 0.45); return c * tint.rgb; }\n`;

const CALM = PLAIN ? COLOUR : COLOUR.replace('vec3(.88, .89, .88), vec3(1.16, 1.12, 1.03)', 'vec3(.955, .957, .955), vec3(1.08, 1.05, .99)');

export function floraMaterial(ctx, T, { solo = false, grass = 0 } = {}) {
  // a depth-only pass has already cut out the leaves, so only the front-most leaf of each pixel is shaded (`solo` materials do both at once)
  const m = new THREE.MeshStandardMaterial({ map: T.leafC, alphaTest: solo ? AT : 0, depthFunc: solo ? THREE.LessEqualDepth : THREE.EqualDepth, depthWrite: solo, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.9 }); m.defines.UJ_LEAF = 1; // for shader chunks of other modules (env/ambient.js): foliage. In here gThin > 0 on leaves, 0 on bark
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uNearFade: ctx.shared.uNearFade ??= { value: 0 }, uTime: ctx.shared.uTime, uWet: ctx.shared.uWet, tLeafN: { value: T.leafN }, tBarkC: { value: T.barkC }, tBarkN: { value: T.barkN } });
    s.vertexShader = 'invariant gl_Position;\nvarying vec4 vTint; varying vec3 vSpray;\n' + (grass ? 'varying vec3 vGr; uniform float uNearFade;\n' : '') + UNPACK + VERT_PARS + (grass || PLAIN ? s.vertexShader : s.vertexShader.replace('#include <beginnormal_vertex>', CROWN)).replace('#include <begin_vertex>', '#include <begin_vertex>\n vLayer = floor(aA.z * 255. + .5)' + (solo && !grass ? ' + step(.004, aA.w) * step(1e-5, dot(aC.xyz, aC.xyz))' : '') + '; vFade = lodFade(); vTint = vec4(unpackTint(aux.x) * 4.1, aux.y);' + (grass ? '' : ' if (dot(aC.xyz, aC.xyz) > 1e-5) vTint.rgb *= ownGreen(own(instanceMatrix[3].xz));') + (grass || PLAIN ? ' vSpray = vec3(aA.x, aA.y, ' : ` vSpray = vec3(max(.04 - .4 * step(3.8, position.y * length(instanceMatrix[1].xyz)), aA.x + (aA.x - .42) * 1.9 * ${LOOSE}), aA.y, `) + (PLAIN ? 'fract(aA.y * 3.7 + aux.w)' : 'position.y * length(instanceMatrix[1].xyz)') + '); ' + (grass ? '' : 'vec4 cc = aC; float left = faced(transformed, cc.xyz); transformed += (thinned(cc, distance(instanceMatrix[3].xz, uCam.xz), min(aLod.y, 1. - .20 * own(instanceMatrix[3].xz).y)) + cc.xyz) * left - cc.xyz;') + ' sway(transformed);' + (grass ? ` vFade = 1.; float rg = ${grass.toFixed(1)} * (.36 + .64 * aux.w * aux.w); transformed *= 1. - smoothstep(rg * .8, rg, distance(instanceMatrix[3].xz, uCam.xz)); /* every tuft has its own range (system.js) */
      if (uNearFade > .01) transformed.y *= smoothstep(uNearFade * .35, uNearFade * .95, distance(instanceMatrix[3].xyz, uCam));
      /* the picture of upright blades (cell 22 of the atlas) stands several times side by side on a wide low card, every second time mirrored: x = place along the card in pictures, y = how many, z = random */
      vGr = vec3(0.); if (uv.x > .75 && uv.x < .875) { float wide = 1.72 * length(instanceMatrix[0].xz) / max(length(instanceMatrix[1].xyz), .01), many = clamp(floor(wide * 1.05 + fract(aux.w * 31.)), 1., 6.); vGr = vec3(clamp((uv.x - .7512) / .1226, 0., 1.) * many, many, fract(aux.w * 57.)); }` : ''));
    s.fragmentShader = `${grass ? 'uniform vec4 uGr; varying vec3 vGr; ' : ''}uniform float uNearFade; uniform sampler2D tLeafN; uniform mediump sampler2DArray tBarkC, tBarkN; uniform float uWet; varying float vLayer; varying vec4 vTint; varying vec3 vSpray;\n` + DITHER + (grass ? COLOUR : CALM) + cheap(s.fragmentShader
      .replace('#include <map_fragment>', `${solo ? FADE + (grass ? '' : NEAR('vViewPosition')) : ''}
        vec2 tz = vMapUv * vec2(textureSize(map, 0)); float mipL = .5 * log2(max(max(dot(dFdx(tz), dFdx(tz)), dot(dFdy(tz), dFdy(tz))), 1e-6)), fine = 1. - smoothstep(1.2, 3.4, mipL), bias = mix(.15, ${grass || PLAIN ? '-1.2' : '-.7'}, fine); ${grass ? `
         vec2 muv = vMapUv, gx = dFdx(vMapUv), gy = dFdy(vMapUv); float gHigh = clamp((vSpray.x - .45) / .55, 0., 1.), gLobe = .5, gKeep = 1.;
         if (vGr.y > .5) { float t = vGr.x, li = clamp(floor(t), 0., vGr.y - 1.), f = t - li; gLobe = fract(sin(li * 12.9898 + vGr.z * 78.233) * 43758.5453); if (mod(li, 2.) > .5) f = 1. - f; float hy = gHigh / (mix(.58, 1., gLobe) * (1. - .42 * pow(abs(2. * t / vGr.y - 1.), 2.))); gKeep = step(hy, .99);
           muv = vec2(.7512 + .1226 * f, vMapUv.y + (min(hy, 1.) - gHigh) * .16427); gx.x = dFdx(t) * .1226; gy.x = dFdy(t) * .1226; bias = min(bias, -.35); }
         gx *= exp2(bias); gy *= exp2(bias); vec4 lc = textureGrad(map, muv, gx, gy); lc.a *= gKeep; vec3 ln = textureGrad(tLeafN, muv, gx, gy).xyz;` : 'vec4 lc = texture2D(map, vMapUv, bias); vec3 ln = texture2D(tLeafN, vMapUv, bias).xyz;'} vec3 bUv = vec3(vMapUv, min(vLayer, 6.)); vec3 bc = texture(tBarkC, bUv).rgb, bn = texture(tBarkN, bUv).xyz; bool leaf = vLayer > 6.5;
        vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition); vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv);
        ${grass || PLAIN ? '' : 'gBig = leaf ? smoothstep(2.4, 3.8, vSpray.z) : 0.; '}${grass ? '' : `if (leaf) { /* a leaf against the mean of its spray: the darker ones lie further in, the lighter ones on top */ vec3 mc = texture2D(map, vMapUv, 5.).rgb; float near = 1. - smoothstep(2., 4.2, mipL), lk = clamp(dot(lc.rgb, vec3(.3, .59, .11)) / max(dot(mc, vec3(.3, .59, .11)), .004), .3, 2.4); lc.rgb *= mix(1., pow(lk, ${PLAIN ? 'uLeafT.y' : 'mix(uLeafT.y, .42, gBig)'}), near); }`} diffuseColor.a = leaf ? lc.a : 1.; diffuseColor.rgb = leaf ? leafColour(lc.rgb, vTint, vSpray.y, vTint.w < .015 ? 0. : smoothstep(.98 - vTint.w, 1.10 - vTint.w, .5 + (vSpray.y - .5) * .55 + (ln.x + ln.y - 1.) * .75)) : bc * mix(vec3(1.), min(vTint.rgb, vec3(1.2)), .35) * 1.02;
        if (leaf && !gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.34, .5, .16))) * vec3(1., 1.05, .92), .14) * 1.04;
        float petal = leaf ? smoothstep(.015, .06, lc.b - lc.g) * smoothstep(1.25, 1.7, lc.r / max(lc.g, .01)) : 0.; diffuseColor.rgb = mix(diffuseColor.rgb, lc.rgb, petal); /* flowers keep their own colour, the tint is for leaves */ ${grass ? `{ if (vGr.y > .5) diffuseColor.rgb *= mix(vec3(.82, .98, .62), vec3(1.), smoothstep(.0, .75, gHigh + (gLobe - .5) * 1.1)); /* green at the foot and in some of the tufts, dry at the tips */ float gl = dot(diffuseColor.rgb, vec3(.3, .59, .11)); vec3 gc = mix(vec3(gl), diffuseColor.rgb, uGr.w); diffuseColor.rgb = mix(gc, mix(vec3(.125, .115, .072), vec3(.140, .152, .066), (1. - smoothstep(0., .38, gHigh)) * step(.5, vGr.y)) * (.55 + gl * 4.), min(1., uGr.z * (1. - .55 * vSpray.x) + .55 * (1. - smoothstep(0., .38, gHigh)) * step(.5, vGr.y))) * (1. - uWet * uGr.x); } /* short grass stands in soil and dust: it takes the colour of the ground, most of all at the foot, and gets dark with it in the rain */` : 'diffuseColor.rgb *= 1. - uWet * (leaf ? .13 : .42);'}`)
      .replace('#include <normal_fragment_begin>', `${grass || PLAIN ? '' : `
        if (leaf) {
          float exposed = smoothstep(.22, .97, .68*vSpray.x + .32*smoothstep(1.2, 8.5, vSpray.z));
          float young = smoothstep(.28,.92,exposed*.40 + .10*vSpray.y + .10*ln.z + .20);
          ${COAST ? `// Keep mature inner leaves blue-green and give new growth warmer tips.
          young = smoothstep(.18,.93,young*.68 + vTint.g*.16 + ln.z*.17);
          vec3 leafTone = mix(vec3(.74,.87,.96),vec3(1.12,1.04,.78),young);
          diffuseColor.rgb *= mix(vec3(1.),leafTone,gBig * (1.-petal));` : ''}
          float green = smoothstep(.88,1.15,lc.g/max(lc.r,.003)) * (1.-petal); gGreen = green;
          vec3 pigment = mix(vec3(.84,.86,.77),vec3(1.10,1.15,1.00),young);
          float bloom = smoothstep(-.01,.03,lc.b-lc.g) * smoothstep(1.02,1.4,lc.r/max(lc.g,.003)); // flowers: the darker shade would swallow them
          diffuseColor.rgb *= mix(vec3(1.),pigment,green) * (1. + .32*bloom);
        } else {
          // Exposed ridges of the bark bleach while crevices retain moisture.
          float ridge = smoothstep(.25,.78,bn.z);
          diffuseColor.rgb *= mix(vec3(.64,.62,.56),vec3(1.33,1.21,1.08),ridge)
            * mix(.58,1.,smoothstep(.0,.68,vSpray.z+.1*ridge));
        }`}
        vec3 nC = normalize(vNormal), nG = normalize(cross(px, py)); if (dot(nG, vViewPosition) < 0.) nG = -nG; // card or bark plane, facing the eye
        vec3 nB = leaf ? normalize(nG * .28 + nC * 1.5) : nC, sx = cross(py, nB), sy = cross(nB, px), tT = sx * ux.x + sy * uy.x, tB = sx * ux.y + sy * uy.y; float tl = inversesqrt(max(max(dot(tT, tT), dot(tB, tB)), 1e-20)); // vViewPosition points to the eye: both axes come out mirrored, hence the minus below
        vec2 nt = (leaf ? ln.xy : bn.xy) * 2. - 1.; ${grass ? '' : `if (leaf) { nt *= mix(1., ${PLAIN ? 'uLeafT.z' : 'mix(uLeafT.z, 1.15, gBig)'}, fine); nt /= max(1., length(nt) / .92); }`} vec3 nD = normalize((tT * nt.x + tB * nt.y) * (-tl) * (leaf ? 1. : 1.25) + nB * sqrt(max(.08, 1. - dot(nt, nt))));
        vec3 normal = leaf ? normalize(nC + nD * mix(.30, ${grass || PLAIN ? '1.0' : 'mix(1.0, 0.6, gBig)'}, fine)) : nD;
        // a hard shadow map paints whole tufts dark or light. Every leaf looks up the sun at its own distance towards it: the lit share falls off smoothly from the sunny side into the crown, leaf by leaf
        #if NUM_DIR_LIGHTS > 0
        float dp = abs(fract(vSpray.y * 1.7 + (ln.x - ln.y) * .9) * 2. - 1.); gShift = leaf ? vec4((directionalLights[0].direction * mat3(viewMatrix)) * ${grass || PLAIN ? '(.35 + 3.0 * mix(.33, dp * dp, .25 + .75 * fine))' : 'mix(.35 + 3.0 * mix(.33, dp * dp, .25 + .75 * fine), 2.4 + 1.5 * mix(.33, dp * dp, .25 + .75 * fine), gBig)'} + vec3(ln.x - .5, (ln.x + ln.y - 1.) * .6, ln.y - .5) * 1.2 * fine${grass ? '' : ' * uLeafT.w'}, 0.) : vec4(0.);
        #else
        gShift = vec4(0.);
        #endif
        vec3 nonPerturbedNormal = normal;
        ${grass ? '' : DIM(ctx, 'leaf')} gSelf = 1.; gAO = ${grass ? 'mix(1., vSpray.x, .55)' : PLAIN ? 'vSpray.x' : 'mix(vSpray.x, mix(.42, vSpray.x, 0.415), gBig)'} * (leaf ? 1. : mix(.55, 1., bn.z)); ${grass ? '' : 'gLift = leaf ? 1. - petal : 0.; '}gThin = leaf ? ${grass ? 'ln.z' : '.22 + .78 * ln.z'}${grass ? ' * uGr.y' : ''} : 0.; gThru = leaf ? pow(diffuseColor.rgb, vec3(.78)) * mix(vec3(0.86, 1.14, 0.5), vec3(1., .85, 1.), petal) : vec3(0.); gSheen = leaf ? .010 + .035 * uWet : .06 * uWet; gSoft = normalize(nC * 1.6 + normal * .4);${grass || PLAIN ? '' : ' { float e = 1. - abs(dot(gSoft, normalize(vViewPosition))); gRim = .75 * gBig * e * e; }'} ${grass ? 'gSheen *= .5; gWet = 0.; gSky = 1. - .5 * uWet;' : 'gWet = uWet; gSky = 1. + 1.6 * uWet;'}`)
    );
  };
  m.customProgramCacheKey = () => `uj-flora${PLAIN ? 23 : 24}-${solo}-${grass}`; return m;
}
/** cuts the leaves out: depth only on screen, and the same thing seen from the sun */
export function floraDepth(ctx, T, sun) {
  const m = sun ? new THREE.MeshDepthMaterial({ map: T.leafC, alphaTest: ctx.quality.ao && !PLAIN ? .54 : AT, side: THREE.DoubleSide }) : new THREE.MeshBasicMaterial({ map: T.leafC, alphaTest: AT, side: THREE.DoubleSide, colorWrite: false, fog: false, toneMapped: false }); m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uNearFade: ctx.shared.uNearFade ??= { value: 0 } }); s.vertexShader = (sun ? '' : 'invariant gl_Position;\n') + VERT_PARS + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLayer = floor(aA.z * 255. + .5) + step(.004, aA.w); vFade = lodFade(); ' + (sun ? 'transformed += thinned(aC, distance(instanceMatrix[3].xz, uCam.xz), min(aLod.y, 1. - .20 * own(instanceMatrix[3].xz).y));' : 'vec4 cc = aC; float left = faced(transformed, cc.xyz); transformed += (thinned(cc, distance(instanceMatrix[3].xz, uCam.xz), min(aLod.y, 1. - .20 * own(instanceMatrix[3].xz).y)) + cc.xyz) * left - cc.xyz;') + ' sway(transformed);').replace('#include <project_vertex>', '#include <project_vertex>\n vEye = mvPosition.xyz;').replace('void main() {', 'varying vec3 vEye;\nvoid main() {');
    s.fragmentShader = 'uniform float uNearFade; uniform vec4 uLeafT; varying float vLayer; varying vec3 vEye;\n' + DITHER + s.fragmentShader.replace('#include <map_fragment>', `${sun ? '' : FADE + NEAR('vEye')}\n ${sun ? '' : 'vec2 dz0 = vMapUv * vec2(textureSize(map, 0));'} float la = texture2D(map, vMapUv, ${sun ? '0.' : 'mix(-1., .1, smoothstep(1.2, 3.4, .5 * log2(max(max(dot(dFdx(dz0), dFdx(dz0)), dot(dFdy(dz0), dFdy(dz0))), 1e-6))))'}).a; ${sun ? '' : 'if (vLayer > 6.5 && la < .6) la = max(la, smoothstep(.58, .80, texture2D(map, vMapUv, 1.6).a) * .6 * mix(smoothstep(3.6, 4.8, .5 * log2(max(max(dot(dFdx(dz0), dFdx(dz0)), dot(dFdy(dz0), dFdy(dz0))), 1e-6))), 1., uLeafT.x)); /* holes of a pixel or two inside a spray are white specks against a bright sky */'} diffuseColor.a = vLayer > 6.5 ? la : 1.;`);
  };
  m.customProgramCacheKey = () => `uj-floraz${PLAIN ? 14 : 15}-${!!sun}`; return m;
}

/* ---------------------------------------------------------------- far trees: eight views of each plant, relit */
export const ANG = 8;
export async function bakeImpostors(ctx, T, list, IC, at) {
  const r = ctx.renderer, rows = list.length, rt = new THREE.WebGLRenderTarget(IC * ANG, IC * rows, { count: 2, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, 0, 0.1, 80);
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, blending: THREE.NoBlending, uniforms: { map: { value: T.leafC }, tBarkC: { value: T.barkC }, uShare: U.uShare, uAt: { value: at } },
    vertexShader: 'precision highp float; in vec3 position; in vec3 normal; in vec2 uv; in vec4 aA; in vec4 aC; uniform mat4 projectionMatrix, modelViewMatrix; uniform float uAt; out vec2 vU; out vec3 vN; out vec4 vA; ' + THIN + 'void main(){ vU = uv; vN = normal; vA = aA; gl_Position = projectionMatrix * (modelViewMatrix * vec4(position + thinned(aC, uAt, 1.), 1.)); }',
    fragmentShader: 'precision highp float; precision highp sampler2DArray; uniform sampler2D map; uniform sampler2DArray tBarkC; in vec2 vU; in vec3 vN; in vec4 vA; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; void main(){ float L = floor(vA.z * 255. + .5); vec4 t = texture(map, vU, -1.); vec3 b = texture(tBarkC, vec3(vU, min(L, 6.))).rgb; bool leaf = L > 6.5; if (leaf && t.a < .42) discard; vec3 n = normalize(vN); o0 = vec4(sqrt(leaf ? t.rgb : b * .75), 1.); o1 = vec4(n.xz * .5 + .5, vA.x, leaf ? .06 + vA.y * .94 : 0.); }' });
  // empty texels carry the mean colour and an upward normal, so the edges do not turn dark in the mip maps
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { c: { value: new THREE.Vector3() } }, vertexShader: 'in vec3 position; void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'precision highp float; uniform vec3 c; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; void main(){ o0 = vec4(c, 0.); o1 = vec4(.5, .5, .6, .4); }' })); bg.frustumCulled = false; bg.renderOrder = -1; sc.add(bg);
  // one kind of tree per piece; in between the renderer belongs to the menu and gets everything back as it was
  const mine = f => { const old = { rt: r.getRenderTarget(), auto: r.autoClear, sh: r.shadowMap.autoUpdate, c: r.getClearColor(new THREE.Color()).clone(), a: r.getClearAlpha() }; r.shadowMap.autoUpdate = false; r.autoClear = true; r.setClearColor(0, 0); try { return f(); } finally { r.setRenderTarget(old.rt); r.setClearColor(old.c, old.a); r.autoClear = old.auto; r.shadowMap.autoUpdate = old.sh; } }; rt.scissorTest = true;
  r.initRenderTarget(rt); for (const t of rt.textures) t.generateMipmaps = false; // one mip build at the end, not one per view
  if (list.length && ctx.slice) { const me = new THREE.Mesh(list[0].geo, mat); sc.add(me); const ready = mine(() => { r.setRenderTarget(rt); return r.compileAsync(sc, cam); }); await ready; sc.remove(me); }
  for (let i = 0; i < rows; i++) { const K = list[i]; mine(() => { const me = new THREE.Mesh(K.geo, mat); me.frustumCulled = false; sc.add(me); bg.material.uniforms.c.value.fromArray(K.mean); cam.left = -K.w; cam.right = K.w; cam.top = K.h; cam.bottom = 0; cam.updateProjectionMatrix();
    for (let a = 0; a < ANG; a++) { const q = a / ANG * Math.PI * 2; cam.position.set(Math.sin(q) * 40, 0, Math.cos(q) * 40); cam.rotation.set(0, q, 0); cam.updateMatrixWorld(); rt.viewport.set(a * IC, i * IC, IC, IC); rt.scissor.set(a * IC, i * IC, IC, IC); if (i === rows - 1 && a === ANG - 1) for (const t of rt.textures) t.generateMipmaps = true; r.setRenderTarget(rt); r.render(sc, cam); } sc.remove(me); }); if (ctx.slice?.due) await ctx.slice.rest(); }
  mat.dispose(); bg.material.dispose(); return rt.textures;
}
export function impostorMaterial(ctx, tex, rows) {
  /* low has several samples per pixel and nothing that smooths afterwards: the two nearest views are blended and the edge gets partial cover, where the others pick one view pixel by pixel */ const Q = ctx.quality, soft = Q.name === 'low' && !Q.phone && !ctx.phone, uSoft = { value: soft ? 1 : 0 }; // phones: not measured yet, they keep the pattern
  const m = new THREE.MeshStandardMaterial({ map: tex[0], alphaTest: 0.4, roughness: 1, envMapIntensity: 0.9, side: THREE.DoubleSide }); m.defines.UJ_LEAF = 1; if (soft) Object.assign(m, { alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); /* the picture itself stays opaque */
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { tN: { value: tex[1] }, uWet: ctx.shared.uWet, uIn: m.userData.uIn, uSoft });
    // iPos: x y z height. iDat: atlas row, half width, packed tint, yaw. iAut: turned leaves
    s.vertexShader = 'attribute vec4 iPos; attribute vec4 iDat; attribute float iAut; uniform vec3 uCam; uniform float uBand, uIn; varying vec4 vTint; varying vec2 vYaw; varying vec2 vTile; varying float vFade; vec3 iR; vec3 iF;\n' + OWN + UNPACK + s.vertexShader
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vec3 eye = isOrthographic ? uCam : cameraPosition; iF = eye - iPos.xyz; iF.y = 0.; iF = normalize(iF + vec3(1e-4, 0., 0.)); iR = vec3(iF.z, 0., -iF.x);
        float a = (atan(iF.x, iF.z) - iDat.w) / 6.2831853 * ${ANG}.; a = mod(a, ${ANG}.); vTile = vec2(a, iDat.x); vMapUv = vec2(mix(.012, .988, uv.x), mix(.004, .992, uv.y)); vTint = vec4(unpackTint(iDat.z) * 4.1 * ownGreen(own(iPos.xz)), iAut); vYaw = vec2(cos(iDat.w), sin(iDat.w)); vFade = -(1. - smoothstep(uIn - max(4., uBand), uIn + max(4., uBand), distance(iPos.xz, uCam.xz))) - 1e-4;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = iF;').replace('#include <begin_vertex>', 'vec3 transformed = iPos.xyz + iR * position.x * iDat.y + vec3(0., position.y * iPos.w, 0.);');
    s.fragmentShader = 'uniform sampler2D tN; uniform float uWet, uSoft; varying vec4 vTint; varying vec2 vYaw; varying vec2 vTile;\n' + DITHER + CALM + cheap(s.fragmentShader
      .replace('#include <map_fragment>', `${FADE}
        float ta = mod(floor(vTile.x) + ${soft ? '(uSoft > .5 ? 0. : 1.) * ' : ''}${PLAIN ? 'step(ign(gl_FragCoord.xy + 17.3), fract(vTile.x))' : '0.'}, ${ANG}.); vec2 gx = dFdx(vMapUv) / vec2(${ANG}., ${rows}.), gy = dFdy(vMapUv) / vec2(${ANG}., ${rows}.), iu = (vec2(ta, floor(vTile.y + .5)) + vMapUv) / vec2(${ANG}., ${rows}.);
        ${PLAIN ? '' : 'gx *= .435; gy *= .435; '}vec4 ic = textureGrad(map, iu, gx, gy), nn = textureGrad(tN, iu, gx, gy); ${soft ? `if (uSoft > .5) { vec2 iv = iu; iv.x += (ta > ${ANG - 1.5} ? ${1 - ANG}. : 1.) / ${ANG}.; float w = smoothstep(.2, .8, fract(vTile.x)); ic = mix(ic, textureGrad(map, iv, gx, gy), w); nn = mix(nn, textureGrad(tN, iv, gx, gy), w); } ` : PLAIN ? '' : `{ vec2 iv = iu; iv.x += (ta > ${ANG - 1.5} ? ${1 - ANG}. : 1.) / ${ANG}.; float w = smoothstep(.2, .8, fract(vTile.x)); ic = mix(ic, textureGrad(map, iv, gx, gy), w); nn = mix(nn, textureGrad(tN, iv, gx, gy), w); } `}vec2 sz = vec2(textureSize(map, 0)); float mip = max(0., .5 * log2(max(dot(gx * sz, gx * sz), dot(gy * sz, gy * sz)))); diffuseColor.a = ic.a * (1. + mip * .20);${PLAIN ? '' : ' float fw = textureGrad(tN, iu, gx * 6., gy * 6.).z; { float wide = textureGrad(map, iu, gx * 3.5, gy * 3.5).a; diffuseColor.a = max(diffuseColor.a, smoothstep(.42, .70, wide) * .42); }'}
        vec3 raw = ic.rgb * ic.rgb; float isLeaf = step(.05, nn.w); diffuseColor.rgb = mix(raw * mix(vec3(1.), min(vTint.rgb, vec3(1.2)), .35), leafColour(raw, vTint, clamp((nn.w - .06) / .94, 0., 1.), vTint.w * .75), isLeaf) * (1. - uWet * .16);${PLAIN ? '' : ` /* the same after-treatment as the leaves and the bark near by get (floraMaterial): pigment by depth and height; bark bleached by the sun, darker at the foot */ { float ex = smoothstep(.22, .97, .68 * nn.z + .32 * smoothstep(.12, .9, vMapUv.y)), yg = smoothstep(.28, .92, ex * .40 + .31); diffuseColor.rgb *= mix(vec3(1.40, 1.28, 1.14) * mix(.58, 1., smoothstep(0., .07, vMapUv.y)), mix(vec3(.84, .86, .724), vec3(1.10, 1.15, .94), yg), isLeaf); }`}`)
      .replace('#include <alphatest_fragment>', soft ? 'float rawA = diffuseColor.a;\n#include <alphatest_fragment>\nif (uSoft < .5) { if (rawA < alphaTest) discard; diffuseColor.a = 1.; }' : '#include <alphatest_fragment>')
      .replace('#include <normal_fragment_begin>', `vec3 nO = vec3(nn.x * 2. - 1., 0., nn.y * 2. - 1.);${PLAIN ? '' : ' nO.xz /= max(1., length(nO.xz) / .98);'} nO.y = sqrt(max(0., 1. - dot(nO.xz, nO.xz))) * (vMapUv.y > .3 ? 1. : .4); nO.xz = vec2(nO.x * vYaw.x + nO.z * vYaw.y, -nO.x * vYaw.y + nO.z * vYaw.x);
        ${PLAIN ? 'vec3 normal = normalize(normalize((viewMatrix * vec4(nO, 0.)).xyz) + vec3(0., 0., .55));' : `vec3 nw = normalize((viewMatrix * vec4(nO, 0.)).xyz); float cx = clamp((vMapUv.x * 2. - 1.) * 1.25, -1., 1.); /* the picture is a little wider than the crown */ vec3 cr = normalize(vec3(cx, 0., sqrt(max(.05, 1. - cx * cx))) + (viewMatrix * vec4(0., 1., 0., 0.)).xyz * mix(.45, .75, smoothstep(.3, 1., vMapUv.y)));
        nw = normalize(mix(nw, cr, 0.7 * isLeaf)); gBig = isLeaf; vec3 normal = normalize(nw + vec3(0., 0., 0.02));`} vec3 nonPerturbedNormal = normal; gShift = vec4(0.); ${PLAIN ? 'gSelf = mix(.22, .92, smoothstep(.25, .95, nn.z)); gAO = nn.z;' : 'gSelf = mix(.40, .84, smoothstep(.25, .95, nn.z)); gAO = clamp(nn.z + 2. * (nn.z - fw) * isLeaf, .06, 1.);\n#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0\n gShift = vec4((directionalLights[0].direction * mix(.8, 4.5, isLeaf) + vec3(0., 0., mix(.4, 3.8 * sqrt(max(.05, 1. - cx * cx)), isLeaf))) * mat3(viewMatrix), 0.); /* from the plane of the trunk to the leaves in front */\n#endif\n'} gThin = ${PLAIN ? '.30' : '.80'} * isLeaf;${PLAIN ? '' : ' gFlat = mix(1., 1.06, isLeaf); gDimS = mix(1., .76, isLeaf); gRim = isLeaf * smoothstep(.42, .88, vMapUv.y + .30 * cx * cx) * (.55 + .45 * smoothstep(.25, .75, nn.z)); gSelf = mix(1., mix(gSelf, 1., gRim * .8), isLeaf);'}${DIM(ctx, 'isLeaf > .5')} gLift = isLeaf; gThru = pow(diffuseColor.rgb, vec3(.78)) * vec3(0.86, 1.14, 0.5); gSheen = .010 + .035 * uWet; gSoft = normal; gWet = uWet; gSky = 1. + 1.6 * uWet;`));
  };
  m.userData.uIn = { value: 110 }; m.userData.uSoft = uSoft; m.customProgramCacheKey = () => `uj-impostor${PLAIN ? 17 : 19}-${rows}-${soft}`;
  // too slow even at the lowest automatic resolution (0.55, main.js): back to the pattern, which reads half as many pictures. For good, so that nothing swings to and fro; same program, so nothing is compiled
  if (soft) { let low = 0; m.onBeforeRender = r => { if (!uSoft.value) return; const want = ctx.auto ? 1 : devicePixelRatio * Q.pixelRatio, px = innerWidth * innerHeight * want * want, full = px > Q.maxPixels ? want * Math.sqrt(Q.maxPixels / px) : want; low = r.getPixelRatio() < full * 0.56 ? low + 1 : 0; if (low > 90) uSoft.value = 0; }; }
  return m;
}
