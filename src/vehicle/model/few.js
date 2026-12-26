// Phones only (materials.js loads this file for quality.phone): fewer shader programs for the car. Each program costs a phone memory while it is built and afterwards.
// Materials that differed in a few lines share one text here; what differed is a number of the material (uniform). The picture is the same, the texts come from materials.js.
//  trim   : plastic and wipers, rims and calipers, spokes          lamp : lamp units, mirror glass
//  glass  : panes, covers of the lamps, cover of the instruments   cab  : lining, seats, dials, buttons, screens, needles, pedals, driver
// One program also needs the same kind of mesh: parts of a group that has instanced meshes are drawn as one instance (one()), and all have colours with four values (fit()).
import * as THREE from 'three';

const swap = (t, a, b) => { const i = t.indexOf(a); if (i < 0 || t.indexOf(a, i + 1) >= 0) throw new Error(`text not found once: ${a.slice(0, 60)}`); return t.slice(0, i) + b + t.slice(i + a.length); };
const COVER = 'float gb = (vP.x + 0.37) * 0.75 + (vP.y - 0.907) * 1.0; outgoingLight += vec3(0.80, 0.90, 1.0) * (1.0 - uNight) * (0.008 * smoothstep(0.012, 0.05, gb) * smoothstep(0.125, 0.06, gb) + 0.003 * smoothstep(-0.10, -0.085, gb) * smoothstep(-0.055, -0.07, gb));\n#include <opaque_fragment>'; // cabin.js, 'cab-glass'

export function few(M, { patch, SPEC }) {
  const pix = (...c) => { const t = new THREE.DataTexture(new Uint8Array(c), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t; }, white = pix(255, 255, 255, 255), flat = pix(128, 128, 255, 255);
  const BEGIN = '#include <begin_vertex>', COL = '#include <color_fragment>', NORM = '#include <normal_fragment_maps>', LB = '#include <lights_fragment_begin>', LE = '#include <lights_fragment_end>', AO = '#include <aomap_fragment>', EM = '#include <emissivemap_fragment>', OP = '#include <opaque_fragment>';

  // ---------- trim: uKind 0 body and wipers, 1 rims and calipers, 2 spokes ----------
  const T = SPEC['car-trim5'], tv = { ...T.vs };
  tv['#include <beginnormal_vertex>'] = swap(swap(tv['#include <beginnormal_vertex>'], '#if defined( USE_COLOR ) && ! defined( USE_INSTANCING )', '#if defined( USE_COLOR )'), 'if (position.y > 0.93', 'if (uKind < 0.5 && position.y > 0.93');
  tv['#include <fog_vertex>'] = swap(swap(tv['#include <fog_vertex>'], '#ifdef USE_INSTANCING_COLOR\n vTin = 1.0;', ' vTin = step(1.5, uKind);'), '#else\n vTin = 0.0;\n#endif', '');
  const trim = k => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, normalMap: M.trim.normalMap, normalScale: M.trim.normalScale.clone() }); m.userData.u = { uKind: { value: k } }; return patch(m, 'few-trim2', { ...T, vh: `${T.vh} uniform float uKind;`, vs: tv }); };

  // ---------- lamps: uLk 1 lamp unit, 0 mirror glass (shines of nothing) ----------
  const L = SPEC['car-lamp2'], lf = { ...L.fs, [EM]: ` if (uLk < 0.5 && !gl_FrontFacing) discard; // the mirror glass has one side only\n${swap(L.fs[EM], 'totalEmissiveRadiance = vColor.rgb', 'totalEmissiveRadiance = uLk * vColor.rgb')}` };
  const lamp = (o, k) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o }); m.userData.u = { uLk: { value: k } }; return patch(m, 'few-lamp2', { ...L, fh: `${L.fh} uniform float uLk;`, fs: lf }); };

  // ---------- glass: uGk 0 panes, 1 covers of the lamps, 2 cover of the instruments. uFace -1 only what shows its back, 1 only fronts, 0 both: all panes are one mesh, and drawn in one go the far side of the car would lie over the near one ----------
  const G = SPEC['car-glass2'], N = SPEC['car-lens2'], gf = { ...G.fs }, isLens = 'uGk > 0.5 && uGk < 1.5';
  if (!N.fs[LB].includes('material.roughness = max(cCr, 0.14);') || !N.fs[COL].includes('diffuseColor.a = vA;')) throw new Error('lens');
  gf[COL] = `${COL}\n if (((uGk > 0.5 || uFace > 0.5) && !gl_FrontFacing) || (uFace < -0.5 && gl_FrontFacing)) discard; // the covers have one side only\n if (uGk < 0.5) ${swap(gf[COL], COL, '')}\n else if (uGk < 1.5) diffuseColor.a = vP.x;`;
  gf[NORM] = swap(gf[NORM], 'if (uWet > 0.03)', 'if (uGk < 0.5 && uWet > 0.03)');
  gf[LB] = swap(swap(N.fs[LB], 'material.roughness = max(cCr, 0.14);', `if (${isLens}) material.roughness = max(cCr, 0.14);`), 'reflectedLight.directSpecular /=', `if (${isLens}) reflectedLight.directSpecular /=`);
  gf[LE] = swap(gf[LE], ' reflectedLight.directSpecular = min(', ' if (uGk < 0.5) reflectedLight.directSpecular = min(');
  gf[LE] = swap(gf[LE], ' * (vNo.z > 0.4 ? uPane * mix(0.8, 6.0, smoothstep(1.10, 1.32, vP.y)) : 1.0) * 1.9', ' * (uGk > 0.5 ? 1.0 : (vNo.z > 0.4 ? uPane * mix(0.8, 6.0, smoothstep(1.10, 1.32, vP.y)) : 1.0) * 1.9)');
  gf[OP] = `if (uGk > 1.5) { ${swap(COVER, `\n${OP}`, '')} }\n${OP}`;
  // three draws a two-sided transparent pane twice and turns the winding for its back, so every pane counts as seen from the front; the backs of the covers are gone above. Said here once, the picture stays the same when a pane is drawn in one pass
  for (const k in gf) { const [h, ...r] = gf[k].split('discard;'); gf[k] = r.length ? `${h}discard;${r.join('discard;').replaceAll('gl_FrontFacing', 'true')}` : h.replaceAll('gl_FrontFacing', 'true'); }
  const gv = { ...G.vs, [BEGIN]: swap(G.vs[BEGIN], 'vP = position;', `vP = ${isLens} ? vec3(aId) : position;`) };
  const glass = (o, k, face = 0) => { const m = new THREE.MeshStandardMaterial({ transparent: true, premultipliedAlpha: true, depthWrite: false, roughness: 0.04, metalness: 0, color: 0x000000, vertexColors: true, ...o, side: THREE.DoubleSide, forceSinglePass: true }); m.userData.sharp = [0.12, 0.30]; m.userData.u = { uGk: { value: k }, uFace: { value: face } }; return patch(m, 'few-glass', { ...G, vh: `${G.vh} attribute float aId; uniform float uGk;`, vs: gv, fh: `uniform float uGk, uGl, uFace; ${G.fh}`, fs: gf }); };

  // ---------- cabin: uCab.x 1 = roughness and metal per vertex (lining), uCab.y 1 = needle: glows by itself, no light of the cabin on it ----------
  const C = SPEC['cabin-trim'], cf = { ...C.fs }, cv = { ...C.vs, [BEGIN]: swap(C.vs[BEGIN], 'if (transformed.y < 0.93)', 'if (uCab.y > 0.5) vRM.x = aId; else if (transformed.y < 0.93)') };
  cf['#include <roughnessmap_fragment>'] = 'float roughnessFactor = uCab.x > 0.5 ? vRM.x : roughness;'; cf['#include <metalnessmap_fragment>'] = 'float metalnessFactor = uCab.x > 0.5 ? vRM.y : metalness;';
  cf[NORM] = swap(cf[NORM], ' normal = normalize(mix(', ' if (uCab.x > 0.5) normal = normalize(mix('); cf[COL] = swap(cf[COL], '{ // knitted', 'if (uCab.x > 0.5) { // knitted');
  cf[LB] = swap(cf[LB], 'float cSun = cabinSun(vCar) * mix(0.55, 1.0, uCabL);', 'float cSun = uCab.y > 0.5 ? 1.0 : cabinSun(vCar) * mix(0.55, 1.0, uCabL);'); if (!cf[AO].startsWith('{ {')) throw new Error('cabin light'); cf[AO] = `if (uCab.y < 0.5) ${cf[AO]}`;
  cf[EM] = `${EM}\n if (uCab.y > 0.5) totalEmissiveRadiance *= vColor.rgb * vRM.x;`;
  const cab = (o, x, y = 0) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...o, map: o.map ?? white, emissiveMap: o.emissiveMap ?? white, normalMap: o.normalMap ?? flat, normalScale: o.normalMap ? o.normalScale : new THREE.Vector2(0, 0) }); m.userData.cab = true; m.userData.u = { uCab: { value: new THREE.Vector2(x, y) } }; return patch(m, 'few-cab', { ...C, vh: `${C.vh} uniform vec2 uCab;`, vs: cv, fh: `${C.fh}\nuniform vec2 uCab;`, fs: cf }); };

  // everything fits: only now the materials of the car are exchanged
  const old = M.glassy, F = M.fabric, set = { trim: trim(0), trimRim: trim(1), trimSpoke: trim(2), lamp: lamp({ roughness: M.lamp.roughness, metalness: M.lamp.metalness, envMapIntensity: M.lamp.envMapIntensity }, 1), mirror: lamp({ color: 0xaeb4ba, metalness: 1, roughness: 0.03 }, 0), glass: glass({ opacity: M.glass.opacity, envMapIntensity: M.glass.envMapIntensity, color: M.glass.color }, 0, 1), glassBack: glass({ opacity: M.glass.opacity, envMapIntensity: M.glass.envMapIntensity, color: M.glass.color }, 0, -1), lens: glass({ color: M.lens.color, roughness: M.lens.roughness }, 1), cabin: cab({ normalMap: M.cabin.normalMap, normalScale: M.cabin.normalScale }, 1), fabric: cab({ map: F.map, normalMap: F.normalMap, normalScale: F.normalScale, roughness: F.roughness }, 0) };
  Object.assign(M, set); M.panel = (map, key, o = {}) => cab({ map, roughness: 0.45, ...o }, 0); M.glassy = (o, key, extra = {}) => key === 'cab-glass' && extra.fs?.[OP] === COVER ? glass(o, 2) : old(o, key, extra);
  /** colours with four values for whatever wants colours: white where there are none */
  const fit = (g, m) => { const c = g.attributes.color, n = g.attributes.position.count; if (!m.vertexColors || c?.itemSize === 4) return g; if (!c) { g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(n * 4).fill(255), 4, true)); return g; } const o = new Float32Array(n * 4).fill(1); for (let i = 0; i < n; i++) { o[i * 4] = c.getX(i); o[i * 4 + 1] = c.getY(i); o[i * 4 + 2] = c.getZ(i); } g.setAttribute('color', new THREE.BufferAttribute(o, 4)); return g; };
  const one = (g, m, tint = false) => { const q = new THREE.InstancedMesh(fit(g, m), m, 1); q.setMatrixAt(0, new THREE.Matrix4()); if (tint) q.setColorAt(0, new THREE.Color(1, 1, 1)); return q; };
  M.few = { fit, one, mesh: (g, m) => m.userData.cab ? one(g, m) : new THREE.Mesh(fit(g, m), m), needle: () => cab({ roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.5 }, 0, 1) };
}
