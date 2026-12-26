// The coarse stand-in of houses (and landmarks) on phones: vertex colours and a window pattern, no pictures. One material for all, drawn as a RoomMesh (core/tiles.js) like the near city.
// position Float32 x 3 (metres, world), normal Int8 x 4 normalised, color Uint8 x 4 normalised: rgb = square root of the linear colour as seen from far away, a = 1 for glass (a faint light at night).
// Houses only, may be missing: aBay Uint16 x 4 = place in windows and storeys * 256 + 2048, seed, windows | storeys << 8; aBox Uint8 x 4 normalised = window width, bottom, top as part of its cell, how awake the house is; aFoot = colour of the ground floor (below storey 0).
import * as THREE from 'three';
let made = null, by = null;
export function farMaterial(ctx) {
  if (made && by === ctx) return made; by = ctx; const m = made = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, vertexColors: true }); m.name = 'far houses';
  m.onBeforeCompile = s => {
    s.uniforms.uNight = ctx.shared.uNight; s.uniforms.uWet = ctx.shared.uWet;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aBay, aBox, aFoot; varying vec2 vCell; flat varying vec4 vBox; flat varying vec3 vFoot, vHouse;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = (aBay.xy - 2048.) / 256.; vBox = aBox; vFoot = aFoot.rgb * aFoot.rgb; { float r_ = floor(aBay.w / 256. + .001); vHouse = aBay.y > .5 ? vec3(aBay.z, aBay.w - r_ * 256., r_) : vec3(-1., 0., 0.); }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vCell; flat varying vec4 vBox; flat varying vec3 vFoot, vHouse; uniform float uNight, uWet;
uint fh(uint a, int i, int j) { uint h = a * 374761393u + uint(i + 64) * 668265263u + uint(j + 64) * 2246822519u; h = (h ^ (h >> 13)) * 1274126177u; h = (h ^ (h >> 15)) * 2654435761u; return h ^ (h >> 16); } /* as in facade.js: the same windows are lit near and far */`)
      .replace('#include <color_fragment>', `vec3 fEm = vec3(0.); diffuseColor.rgb *= vColor.rgb * vColor.rgb;
#ifdef USE_COLOR_ALPHA
fEm = vec3(1., .66, .34) * vColor.a * uNight * .1;
#endif
if (vHouse.x > -.5) {
  vec2 w = max(fwidth(vCell), vec2(1e-4)), c = floor(vCell); diffuseColor.rgb = mix(diffuseColor.rgb, vFoot, clamp(.5 - vCell.y / w.y, 0., 1.));
  if (vBox.z > 0. && c.x >= 0. && c.x < vHouse.y && c.y >= 0. && c.y < vHouse.z) {
    vec2 p = vCell - c; float x = abs(p.x - .5), cov = clamp((vBox.x * .5 - x) / w.x + .5, 0., 1.) * clamp((p.y - vBox.y) / w.y + .5, 0., 1.) * clamp((vBox.z - p.y) / w.y + .5, 0., 1.), flat_ = smoothstep(.35, .9, max(w.x, w.y)); cov = mix(cov, vBox.x * (vBox.z - vBox.y), flat_);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.045, .051, .058), cov * .95);
    if (uNight > .01) { uint S = uint(vHouse.x + .5), h = fh(S, int(c.x), int(c.y)), f = fh(S, int(floor((c.x + float(S & 1u)) / (vHouse.y > 5.5 ? 2. : 3.))) + 40, int(c.y) + 9); float h0 = float(h & 255u) / 255., h3 = float(h >> 24) / 255., litP = float(f & 255u) / 255. < .16 + .5 * vBox.w ? .78 : .04, q = float((f >> 8) & 255u) / 255.;
      vec3 lamp = q < .26 ? vec3(1., .4, .1) : q < .5 ? vec3(1., .5, .2) : q < .7 ? vec3(1., .66, .33) : q < .83 ? vec3(1., .85, .6) : q < .92 ? vec3(.6, .78, 1.) : vec3(1., .3, .12); fEm += mix(lamp, vec3(.95, .8, .62), .4) * cov * mix(step(h3, litP), .22, flat_) * (.12 + .9 * h0 * h0) * uNight * .62; }
  }
}
diffuseColor.rgb *= 1. - .16 * uWet;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fEm;');
  };
  m.customProgramCacheKey = () => 'far2'; return m;
}
