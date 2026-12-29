// One material draws every wall in the city. A wall is a single quad; the fragment shader lays out bays x floors on it and
// draws recessed openings with parallax: reveals, frames, glass, curtains / rooms, shutters, shopfronts, doors, loggias.
// The recess also shades the sun analytically, so depth reads even outside the shadow map. JS mirrors cellHash() for geometry.
import * as THREE from 'three';
import { free } from '../../core/free.js';
import { tex } from '../../core/textures.js';
import { atlasTex, noiseTex, scanTex } from './atlas.js';
import { ROOM_GLSL, FLAT, shopUniforms } from './shops.js';
import { WINDOW_GLSL, PANE_GLSL } from './window_glsl.js';
import { PLASTER, GLAZING } from './finish.js';

export const FILL = { NONE: 0, WINDOW: 1, SHOP: 2, DOOR: 3, ROLLER: 4, INDUSTRIAL: 5, BLIND: 6, CURTAIN: 7, LOGGIA: 8, BLOCKED: 9 };
export const RUST = { NONE: 0, LINES: 1, BLOCKS: 2, QUOINS: 3, PANELS: 4, BANDS: 5, FIRE: 6 };
/** wall materials: LIME old lime render with repairs, STONE dressed limestone, CONCRETE board-marked, BRICK small brick, ROUGH roughcast, RUBBLE bare quarry stone, SMOOTH new facade paint, LUSTRO polished stucco, SLAB polished stone cladding, WORN bare grey render */
export const TEX = { LIME: 0, PLASTER: 0, STONE: 1, CONCRETE: 2, BRICK: 3, ROUGH: 4, RUBBLE: 5, SMOOTH: 6, LUSTRO: 7, SLAB: 8, WORN: 9 };
/** share of the windows of old houses that somebody has walled up; second hash of the cell, also used by details.js */
export const WALLED = 5;
export const SHUT = { CLOSED: 0.42, OPEN: 0.84 };   // cell hash below CLOSED: shutters shut, below OPEN: leaves folded back on the wall

/** Same integer hash as in the shader. */
export function cellHash(seed, i, j) {
  let h = (Math.imul(seed, 374761393) + Math.imul(i + 64, 668265263) + Math.imul(j + 64, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; h = Math.imul(h ^ (h >>> 15), 2654435761) >>> 0; return (h ^ (h >>> 16)) >>> 0;
}

const VERT_PARS = /* glsl */`
attribute vec4 aUV; attribute float aSt; attribute vec2 aEnd;
varying vec4 vM; varying vec3 vWp, vWn; varying vec2 vEnd;
#ifdef FAC_VERT
flat varying vec4 vG, vO, vF, vS, vCo, vTr, vAc, vAg; uniform highp usampler2D tSt;
#else
flat varying highp int vSt;
#endif
`;
/** one wall style out of the table: 4 texels, 256 styles in a row; the order is that of StyleTable.id() */
const STYLE_READ = id => `
#define STB( u ) ( ( uvec4( u ) >> uvec4( 0u, 8u, 16u, 24u ) ) & 255u )
#define STN( u ) ( vec4( ( STB( u ) * 16843009u ) | min( STB( u ), uvec4( 1u ) ) ) * 2.3283064365386963e-10 )      /* byte / 255 to the last bit, as an attribute has it: the byte repeated is the binary fraction. hB below makes the stains of a house out of that last bit */
{ highp int i_ = ${id}; ivec2 p_ = ivec2((i_ & 255) * 4, i_ >> 8); highp uvec4 c_ = texelFetch(tSt, p_ + ivec2(2, 0), 0), d_ = texelFetch(tSt, p_ + ivec2(3, 0), 0);
  vG = uintBitsToFloat(texelFetch(tSt, p_, 0)); vO = uintBitsToFloat(texelFetch(tSt, p_ + ivec2(1, 0), 0)); vF = vec4(STB(c_.x)); vS = vec4(STB(c_.y)); vCo = STN(c_.z); vTr = STN(c_.w); vAc = STN(d_.x); vAg = STN(d_.y); }`;
const VERT_MAIN = /* glsl */`
#ifdef FAC_SMALL
vM = aUV / 128.; vEnd = aEnd / 128.;      // phones: whole numbers of 1/128 m, up to 256 m
#else
vM = aUV; vEnd = aEnd;
#endif
#ifdef FAC_VERT
${STYLE_READ('int(aSt + .5)')}
#else
vSt = int(aSt + .5);
#endif
  vWp = position; vWn = normal;
`;
const FRAG_PARS = /* glsl */`
#ifdef FAC_LOW
#define FAC_OLD 1.
#define FAC_EAVE .42
#else
#define FAC_EAVE .6
#define FAC_OLD buildingWeathering
${PLASTER}
${GLAZING}
#endif
varying vec4 vM; varying vec3 vWp, vWn; varying vec2 vEnd;
#ifdef FAC_VERT
flat varying vec4 vG, vO, vF, vS, vCo, vTr, vAc, vAg;
#else
flat varying highp int vSt; uniform highp usampler2D tSt; vec4 vG, vO, vF, vS, vCo, vTr, vAc, vAg;      // filled first thing in FRAG_MAIN: one flat value instead of eight, phones have few
#endif
uniform sampler2D tNz, tDec; uniform sampler2DArray tAc, tAn, tBc, tBn;
uniform float uHour, uNight, uWet, uTime;
vec3 fT, fB, fN, fNw, fEm = vec3(0.); vec2 fQ; float fD = 0., fOpen = 0., fRough = .9, fGlass = 0., fHS = 1., fEave = 0., fTop = 99., fSc = 1., fF0 = .1;
uint fh(uint a, int i, int j) {
  uint h = a * 374761393u + uint(i + 64) * 668265263u + uint(j + 64) * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u; h = (h ^ (h >> 15)) * 2654435761u; return h ^ (h >> 16);
}
float cov1(float x, float a, float b, float w) { return clamp((min(x + .5 * w, b) - max(x - .5 * w, a)) / w, 0., 1.); }
float band(float x, float c, float hw, float w) { return cov1(x, c - hw, c + hw, w); }
/* repeated line of half width t every pitch p, box filtered */
float grid(float x, float p, float t, float w) { float g = abs(fract(x / p + .5) - .5) * p; return mix(clamp((t + .5 * w - g) / w, 0., 1.), min(1., 2. * t / p), smoothstep(.4, 1., w / p)); }
/* coverage of the opening: rectangle with an optional elliptic arch head */
float openCov(vec2 p, vec2 w) {
  float ys = vO.z - vO.w, x = cov1(p.x, -vO.x, vO.x, w.x);
  if (vO.w < .02 || p.y < ys) return x * cov1(p.y, vO.y, vO.w < .02 ? vO.z : ys + 1., w.y);
  vec2 e = p - vec2(0., ys); float k = length(e / vec2(vO.x, vO.w)); return clamp(.5 + (1. - k) * min(vO.x, vO.w) / max(w.x, w.y), 0., 1.);
}
/* the wood or metal of a window or shopfront at q; everything it needs is set once per opening. bars stand 4 cm in front of the pane, so it is asked again a little to the side */
int kF = 0, mF = 0; float hF = 1., HF = 1., bF = .06, sF = 1., dF = 9., nF = 1.; bool eF = false;
float frameF(vec2 q, vec2 w) {
  float y = q.y - vO.y, x = q.x + hF, e = min(hF - abs(q.x), min(y, HF - y)); if (vO.w > .02 && q.y > vO.z - vO.w) e = (1. - length((q - vec2(0., vO.z - vO.w)) / vec2(hF, vO.w))) * min(hF, vO.w);
  float f = 1. - clamp((e - bF) / w.x + .5, 0., 1.);
  if (kF == 2) { float dx = hF - sF * q.x; bool inD = dx < dF; if (dF > 0.) { f = max(f, band(dx, dF, .04, w.x)); if (inD) f = max(f, max(1. - cov1(dx, .1, dF - .1, w.x), max(cov1(y, -1., .16, w.y), band(y, 2.16, .06, w.y)))); } if (!inD) { if (nF > 1.) f = max(f, band(q.x, sF * dF * -.5, .028, w.x)); if (HF > 2.7) f = max(f, band(y, HF - .55, .03, w.y)); } }
  else if (eF) f = max(f, max(grid(q.x + hF / 3., hF * .667, .035, w.x), band(y, HF * .68, .03, w.y)));
  else { if (mF < 3) f = max(f, band(q.x, 0., .05, w.x)); else f = max(f, grid(q.x + hF / 3., hF * .667, .035, w.x)); if (mF == 1) f = max(f, grid(y, HF / 3., .017, w.y)); if (mF == 2) f = max(f, band(y, HF * .72, .04, w.y)); }
  return f;
}
/* louvred leaf: q in metres from its lower corner, size s. x = albedo factor, y = slat tilt */
vec2 slats(vec2 q, vec2 s, vec2 w) {
  float f = max(1. - cov1(q.x, .055, s.x - .055, w.x), max(1. - cov1(q.y, .07, s.y - .07, w.y), band(q.y, s.y * .47, .04, w.y)));
  float k = smoothstep(.16, .5, w.y / .062), y = fract(q.y / .062), a = mix(mix(.42, 1.03, smoothstep(0., .5, y) * (1. - .5 * smoothstep(1. - 2. * w.y / .062, 1., y))), .56, k);
  return vec2(mix(a, 1., f), (1. - f) * mix(.5, .06, k));
}
#define NZS(a, b) textureGrad(tNz, vec2(P.x / a, P.y / b), vec2(Px.x / a, Px.y / b), vec2(Py.x / a, Py.y / b))
float r8(uint g, int k) { return float((g >> uint(k)) & 255u) / 255.; }
vec3 hue(float h) { return clamp(abs(fract(h + vec3(0., .67, .33)) * 6. - 3.) - 1., 0., 1.); }
${ROOM_GLSL}${WINDOW_GLSL}/* decal atlas: rect in px from the top left of the 2048 sheet */
vec4 decTex(vec4 r, vec2 uv, vec2 g) { uv = clamp(vec2(1. - uv.x, uv.y), .01, .99); g = min(g, vec2(.2)) * r.zw / 2048.; vec4 t = textureGrad(tDec, vec2(r.x + uv.x * r.z, 2048. - r.y - r.w + uv.y * r.w) / 2048., vec2(g.x, 0.), vec2(0., g.y)); t.rgb /= max(t.a, .004); t.rgb *= t.rgb; return t; }
float facadeSun(vec3 Lv, vec2 w) {
  vec3 L = inverseTransformDirection(Lv, viewMatrix), l = vec3(dot(L, fT), dot(L, fB), dot(L, fN)); if (l.z < .03) return fHS * (1. - fOpen);
  float d = fTop - .1, r = fEave * l.y / l.z, k = fHS * (fEave > .01 ? smoothstep(-.02, .04 + .03 * max(d, 0.) + w.y, d - r) : 1.);           // shadow of the cornice, at any distance
  if (fOpen < .01) return k;
  return k * mix(1., openCov(fQ + l.xy / l.z * fD, max(w, vec2(.02 + fD * .03))), fOpen);
}
/* what a pane mirrors below the skyline: the houses across the street. rgb + coverage */
#ifdef FAC_LOW
#define PANE_TILT (fill == 5 ? .02 : .045)
#else
#define PANE_TILT .045
#endif
vec4 streetRefl(vec3 R, vec3 sunIrr, vec3 amb) {
  float D = mod(vG.w, 128.) * .5, T = floor(vG.w / 128.) * .5; if (D < .5) return vec4(0.); float rn = dot(R, fN); if (rn < .02) return vec4(0.);
  float t = D / rn, x = dot(vWp, fT) + dot(R, fT) * t, y = vWp.y + R.y * t, g = vWp.y - vM.z, i = floor(x / 14.), k = fract(sin(i * 12.99 + D) * 437.5), top = T - 2.5 * fract(k * 7.3); 
  float dq = 0.;
  #ifdef FAC_LOW
  dq = smoothstep(.12, .2, fRough);      // dusty factory glass
  #endif
  float cov = 1. - smoothstep(top - .25 - dq, top + .25 + dq, y); if (y < g) { float s = (g - vWp.y) / min(R.y, -.01); return vec4((sunIrr * .25 + amb) * .12, 1.); }
  vec3 a = k < .25 ? vec3(.62, .47, .24) : k < .45 ? vec3(.6, .56, .46) : k < .6 ? vec3(.58, .36, .25) : k < .8 ? vec3(.5, .48, .43) : vec3(.66, .58, .4);
  float u = abs(fract(x / 2.9) - .5) * 2.9, v = fract((y - g - .6) / 3.7) * 3.7, win = smoothstep(.62, .5, u) * smoothstep(.8, .95, v) * smoothstep(2.9, 2.75, v), sh = smoothstep(.5, .6, u) * smoothstep(1.12, 1.02, u) * smoothstep(.8, .95, v) * smoothstep(2.9, 2.75, v); win *= 1. - .88 * dq; sh *= 1. - .88 * dq; a = mix(a, vec3(.36, .35, .31), .75 * dq);
  a = mix(a, vec3(.035, .045, .055), win); a = mix(a, mix(vec3(.07, .11, .08), vec3(.17, .1, .065), step(.62, k)), sh * .8 * step(.35, k)); a *= .75 + .25 * smoothstep(0., 3., y - g);
  float lit = step(.68, fract(sin(floor(x / 2.9) * 7.1 + floor((y - g - .6) / 3.7) * 31.7) * 91.3)) * (1. - dq); return vec4(a * (sunIrr + amb) * .3183 + win * lit * uNight * vec3(.75, .42, .16), cov);
}
`;
const FRAG_MAIN = /* glsl */`
#ifdef FAC_OLDTEX
#define FAC_IF( x ) true
#else
#define FAC_IF( x ) ( x )
#endif
#ifndef FAC_VERT
${STYLE_READ('vSt')}
#endif
fN = normalize(vWn); fT = abs(fN.y) > .9 ? vec3(1., 0., 0.) : normalize(vec3(-fN.z, 0., fN.x)); fB = cross(fT, fN);
vec2 m = vM.xy, w = max(vec2(length(vec2(dFdx(m.x), dFdy(m.x))), length(vec2(dFdx(m.y), dFdy(m.y)))), vec2(1e-4)); vec2 pxW = w; float wm = max(w.x, w.y);
vec3 V = vWp - cameraPosition, r = vec3(dot(V, fT), dot(V, fB), dot(V, fN)); vec2 par = clamp(r.xy / max(-r.z, 1e-3), -9., 9.);
vec3 col = vCo.rgb * vCo.rgb, trim = vTr.rgb * vTr.rgb, acc = vAc.rgb * vAc.rgb, alb; vec2 nxy = vec2(0.);
int fill = int(vF.x + .5), mun = int(vF.y + .5), rust = int(vF.w + .5), tx = int(vS.w + .5); bool fade_ = (tx & 16) != 0, jA_ = (tx & 32) != 0, jB_ = (tx & 64) != 0, clean_ = (tx & 128) != 0; tx &= 15; bool dark = mun >= 128, ownBl = (mun & 64) != 0; mun &= 63;
float wNear = 0., wDep = 0., wScale = 1., wLay = -1., wH = 0.; vec2 wM = vec2(-1.), wUv = vec2(0.), wGx = vec2(0.), wGy = vec2(0.);
uint seed = uint(vS.x + .5) * 256u + uint(vS.y + .5); float wear = vS.z / 255., hB = fract(dot(vCo.rgb, vec3(37.1, 71.7, 13.3))), gd = max(-r.z, .2); vec4 hr = fract(sin(vec4(hB * 91.7, hB * 47.3 + 1., hB * 23.9 + 2., hB * 71.1 + 3.)) * 437.5); float fresh = 1. - smoothstep(.1, .24, wear), aged = smoothstep(.2, .65, wear); 
#ifndef FAC_LOW
trim *= 1. - FAC_OLD * vAg.x * .12 * (1. - .7 * fresh);
#endif
      /* fresh: painted a few years ago, aged: not for decades */      // hB, hr: what is different from house to house
vec2 P = vec2(dot(vWp, fT), dot(vWp, fB)), Px = dFdx(P), Py = dFdy(P); float nzF = NZS(1.3, 1.3).g; bool bays = vM.w > .5, gnd = vG.y > 60.;
{ // ---- wall surface. Everything is laid out in world metres along the wall, so nothing restarts at a bay or a quad
  vec2 bo = vec2(0.); float bt = 0.;
  #ifdef DETAIL_RUST
  float rP = rust == 3 ? .42 : .46, ry = m.y / rP, row = floor(ry), yy = (fract(ry) - .5) * rP, bxx = 0., bw = rust == 1 ? 1.55 : .94;
  if (rust == 1 || rust == 2) { bxx = P.x / bw + .5 * mod(row, 2.) + .16 * fract(row * .37); vec2 id = vec2(floor(bxx), row); vec2 rb = fract(sin(vec2(dot(id, vec2(12.9, 78.2)), dot(id, vec2(39.3, 11.1)))) * 437.5); bo = rb * 3.7; bt = rb.x; }
  #endif
  vec4 n0 = textureGrad(tNz, P / 41., Px / 41., Py / 41.), n1 = textureGrad(tNz, P.yx / 11.3 + .37, Px.yx / 11.3, Py.yx / 11.3), n2 = textureGrad(tNz, P / 2.9, Px / 2.9, Py / 2.9), ns = textureGrad(tNz, vec2(P.x / 6.1, P.y / 71.), vec2(Px.x / 6.1, Px.y / 71.), vec2(Py.x / 6.1, Py.y / 71.));
  int fam = rust == 2 ? 1 : tx; bool stony = fam == 1 || fam == 8, two = fam == 0 || fam == 1 || fam == 6 || fam == 7; float near_ = 1. - smoothstep(.007, .015, wm); vec2 M = vec2(hr.y < .5 ? 1. : -1., -1.), P0 = P + hr.zw * 9.;      // every house has its own cut, mirror and scale of the scan, so the grain never runs on next door
  float scale = fam == 1 ? 1.7 : 2. * (.75 + .5 * hr.x), lay = fam == 1 ? 2. : fam > 5 ? 1. : hr.w < .5 ? 0. : 1., bmp = fam == 1 ? .5 : fam == 6 ? .3 : fam == 7 ? .1 : lay < .5 ? 1.25 : 1.5, dep = .006; vec2 qs; vec3 sc, sn; float kk = n1.a * 7. + .5, ki = floor(kk), kf = fract(kk);
  if (two) { // photographed lime plaster or limestone; two shifted copies, so the tile never shows
    vec2 sx = M * Px / scale, sy = M * Py / scale, q1 = M * (P0 + bo * 1.7) / scale, q2 = q1; if (rust == 0 || rust > 2) { q1 += sin(vec2(3.1, 7.3) * ki); q2 += sin(vec2(3.1, 7.3) * (ki + 1.)); }
    vec3 c1 = textureGrad(tAc, vec3(q1, lay), sx, sy).rgb, n1_ = textureGrad(tAn, vec3(q1, lay), sx, sy).rgb, c2 = textureGrad(tAc, vec3(q2, lay), sx, sy).rgb, n2_ = textureGrad(tAn, vec3(q2, lay), sx, sy).rgb;
    float bl = smoothstep(.25, .75, kf + (n2_.b - n1_.b) * .5); sc = mix(c1, c2, bl); sn = mix(n1_, n2_, bl); qs = bl > .5 ? q2 : q1;
  } else { // 1k scans: concrete, small brick, roughcast, rubble, slabs, bare render
    float bL = fam == 2 ? 2. : fam == 3 ? 7. : fam == 4 ? 5. : fam == 5 ? 6. : fam == 8 ? 8. : 9.; scale = fam == 2 ? 2.16 : fam == 3 ? 1.9 : fam == 4 ? 1.1 + .4 * hr.x : fam == 5 ? 2.3 + .5 * hr.x : fam == 8 ? 2.5 : 2.1 + .6 * hr.x; lay = 10. + bL; vec2 sx = M * Px / scale, sy = M * Py / scale; qs = M * P0 / scale;
    if (fam == 4 || fam == 9) qs += sin(vec2(3.1, 7.3) * ki); sc = textureGrad(tBc, vec3(qs, bL), sx, sy).rgb; sn = textureGrad(tBn, vec3(qs, bL), sx, sy).rgb;
    if (fam == 4 || fam == 9) { vec2 q2 = qs - sin(vec2(3.1, 7.3) * ki) + sin(vec2(3.1, 7.3) * (ki + 1.)); vec3 c2 = textureGrad(tBc, vec3(q2, bL), sx, sy).rgb, n2_ = textureGrad(tBn, vec3(q2, bL), sx, sy).rgb; float bl = smoothstep(.25, .75, kf + (n2_.b - sn.b) * .5); sc = mix(sc, c2, bl); sn = mix(sn, n2_, bl); if (bl > .5) qs = q2; }
    bmp = fam == 4 ? 1.9 : fam == 5 ? 1.5 : fam == 3 ? 1.1 : fam == 8 ? .5 : fam == 9 ? 1.5 : .9; dep = fam == 5 ? .05 : fam == 4 ? .012 : .01;
  }
  float l = sc.g * sc.g / .3, warm = sc.r * 2. - 1., hgt = sn.b, ao = mix(1., (fam == 5 || fam == 4 ? .45 : .7) + (fam == 5 || fam == 4 ? .65 : .34) * smoothstep(.05, .65, hgt), fam == 3 || fam == 8 ? 0. : near_);
  nxy = (sn.xy * 2. - 1.) * vec2(M.x, 1.) * bmp; fRough = clamp(sc.b * .55 + .42, .3, 1.); if (fam == 6) fRough = .62 + .25 * sc.b; else if (fam == 7) fRough = .24 + .25 * n2.r; else if (fam == 8) fRough = .22 + .5 * sc.b;
  {
    fSc = mix(1., l, .7); alb = col * mix(1., l, fam == 1 ? .36 : fam == 6 ? .3 : fam == 7 ? .15 : fam == 8 ? .5 : .9) * mix(vec3(1.), vec3(1. + .55 * warm, 1. + .06 * warm, 1. - .5 * warm), fam == 6 || fam == 7 ? .4 : fam == 1 ? .45 : 1.);
    if (fam == 4) { alb *= mix(1., l, .5) * (.84 + .32 * n1.r); float cr = abs(n1.r * .72 + n2.r * .2 - .44); alb *= 1. - FAC_OLD * .4 * smoothstep(.007 + wm, .0, cr) * step(.42, n0.g) * near_; }     // thrown render: every grain has its own shade, and hair cracks
    if (fam == 7) { float ve = n1.r * .6 + n2.g * .3 + n2.a * .2, v1 = smoothstep(.035, .0, abs(ve - .5)), v2 = smoothstep(.02, .0, abs(n1.a * .7 + n2.r * .35 - .52)); alb = mix(alb, alb * vec3(1.3, 1.27, 1.2), .6 * v1); alb = mix(alb, alb * vec3(.7, .68, .66), .5 * v2); alb *= 1. - .3 * max(grid(P0.x, 1.1, .003, w.x), grid(P.y, .72, .003, w.y)); }     // polished stucco, veined and cut into slabs
    alb *= .9 + .2 * n0.r + .08 * (n1.g - .5);                                                                                     // lime wash: cloudy, never the same twice
    alb = mix(alb, vec3(dot(alb, vec3(.34, .5, .16))) * vec3(1.08, 1.01, .9), FAC_OLD * .22 * smoothstep(.5, .85, n0.a) * (.4 + wear));                // sun-bleached areas lose their pigment
    alb = mix(alb, alb * alb / (dot(col, vec3(.4)) + .1), .1 * smoothstep(.5, .25, n0.a));                                                // sheltered areas keep it
    if (wear > .1 && (fam == 0 || fam == 9)) { float pt = smoothstep(.655, .663, n1.r * .8 + n2.r * .2 + wear * .09); alb = mix(alb, alb * mix(vec3(1.13, 1.1, 1.05), vec3(.86, .88, .9), step(.5, hB)), pt * .75); fRough = mix(fRough, .97, pt * .6); }   // repaired patches
  }
  #if !defined( FAC_NOAGE ) && !defined( FAC_LOW )
  if (rust != 6 && rust != 1 && rust != 2 && wear > .12 && wm < .14 && (fam == 0 || fam == 4 || fam == 6 || fam == 9)) { // paint and plaster of different years: a flat repainted by its owner, plaster mended in patches, the foot painted over
    if (bays && !gnd) { vec2 pi_ = floor(vec2(m.x / vG.x + .5, m.y / vG.y)), pq = m.xy - pi_ * vG.xy; uint pf = fh(seed, int(pi_.x) + 7, int(pi_.y) + 3); if ((pf & 255u) < (rust == 4 || hB < .5 ? 40u : 14u)) alb *= mix(vec3(1.), mix(vec3(1.03, 1.02, .99), vec3(.9, .905, .91), float((pf >> 9) & 1u)), smoothstep(-.03, .07, min(vG.x * .5 - vO.x - .16 - abs(pq.x), min(pq.y - vO.y, vO.z - pq.y)) + (n2.g - .5) * .3 + (n1.r - .5) * .3)); }
    vec2 cs = gnd ? vec2(3.7, 3.1) : vec2(3.3, 2.9), pc_ = P / cs + hr.zw * 3., ic = floor(pc_); vec3 ph_ = fract(sin(vec3(dot(ic, vec2(12.9, 78.2)), dot(ic, vec2(39.3, 11.1)), dot(ic, vec2(73.1, 52.2))) + hB * 60.) * 437.5);
    if (ph_.x < .05 + .3 * aged) { vec2 sz = vec2(.3 + .75 * ph_.y, .22 + .7 * ph_.z), dq = abs((fract(pc_) - .5) * cs + (n2.rg - .5) * .34 + (n1.gr - .5) * .3) - sz; float dm = max(dq.x, dq.y), k = (1. - smoothstep(-.012 - wm, .012 + wm, dm)) * (1. - smoothstep(.09, .14, wm)); vec3 mend = ph_.y < .4 ? vec3(.37, .355, .325) * mix(1., l, .5) : ph_.y < .7 ? alb * vec3(1.06, 1.04, 1.) : alb * vec3(.8, .81, .83);
      alb = mix(alb, mend, k * .78); alb *= 1. - .22 * band(dm, .01, .012, wm); fRough = mix(fRough, ph_.y < .4 ? .97 : .72, k * .8); nxy *= 1. - .5 * k; }
    if (gnd && hr.y > .5) { float hp_ = 1.35 + .7 * hr.x + (n1.r - .5) * .16, k = cov1(vM.z, -99., hp_, w.y); alb = mix(alb, alb * (hr.w < .5 ? vec3(.8, .81, .83) : vec3(1.05, 1.03, .99)), k * .75); fRough = mix(fRough, .7, k * .5); }
  }
  #endif
  if (gnd && (fam == 0 || fam == 4 || fam == 6 || fam == 9) && hB < .8) { // low stone plinth under the plaster
    float ph = .34 + .3 * hr.x, k = cov1(vM.z, -99., ph, w.y), id = floor(P.x / .82); if (FAC_IF(vM.z < ph + .04 + 2. * w.y)) { vec2 qp = M * P / 1.7 + fract(sin(id * vec2(12.7, 39.1)) * 43.7); vec3 pc = textureGrad(tAc, vec3(qp, 2.), M * Px / 1.7, M * Py / 1.7).rgb, pn = textureGrad(tAn, vec3(qp, 2.), M * Px / 1.7, M * Py / 1.7).rgb; vec3 pl = vec3(.44, .41, .35) * mix(1., pc.g * pc.g / .3, .5) * (.8 + .36 * fract(sin(id * 12.7 + hB * 9.) * 437.5)); pl *= 1. - .5 * grid(P.x, .82, .007, w.x);
    alb = mix(alb, pl, k); nxy = mix(nxy, (pn.xy * 2. - 1.) * vec2(M.x, 1.) * .6, k); hgt = mix(hgt, pn.b, k); fRough = mix(fRough, pc.b * .5 + .35, k); alb *= 1. + .22 * band(vM.z, ph - .012, .012, w.y) - .3 * band(vM.z, ph + .012, .01, w.y); if (k > .5) { lay = 2.; scale = 1.7; qs = qp; dep = .007; } }
  }
  // Mix the rain, soot and flaking plaster against the original wall.
  // Leave the stone plinth, mortar, fire wall art and windows intact.
  #ifndef FAC_LOW
  vec3 cleanWall = alb;
  vec2 cleanSlope = nxy;
  vec3 cleanSurface = vec3(fRough, hgt, ao);
  #endif
  float top = gnd ? 64. - m.y : rust == 6 && vG.x > .5 ? vG.y - m.y : bays ? vG.z * vG.y + .62 - m.y : 9., run = (ns.b * .65 + ns.g * .35) * (vG.y > 90. ? 1.25 : hr.y < .55 ? .72 : 1.), gh = vM.z; if (vG.y > 90.) alb *= mix(vec3(1.), vec3(.8, .79, .76), smoothstep(.44, .62, n0.g * .45 + n1.r * .55));
  if (tx != 3) {
    float s1 = smoothstep(.5, .86, run) * exp(-max(top, 0.) * .55) * step(-.5, top); alb *= 1. - (.22 + .5 * wear) * (1. - .75 * fresh) * s1; alb = mix(alb, alb * vec3(.92, .95, .9), exp(-max(top, 0.) * 2.2) * .8 * (1. - .7 * fresh)); fRough = mix(fRough, .95, s1 * .5 * (1. - fresh));
    alb *= 1. - .16 * wear * smoothstep(.55, .9, run) * (1. - s1);
    if (fade_ && bays && !gnd) alb = mix(alb, vec3(dot(alb, vec3(.3, .6, .1))) * 1.35, .3 * (1. - smoothstep(0., 14., max(top, 0.))));      // strong paint fades towards the top, where sun and rain hit it: only walls that ask for it (style.fade)
    float g = gh + (n1.g - .5) * .45 + (n2.g - .5) * .3 + (run - .5) * .5; alb *= mix(vec3(.7, .69, .67) - .14 * wear + .16 * fresh, vec3(1.), smoothstep(-.1, .6 + .5 * wear, g)); alb *= 1. - .1 * smoothstep(1.9, .8, gh);             // splash zone and hand height soot
    float dp = (1. - smoothstep(.0, .35, abs(g - .95 - .5 * n0.g))) * step(.12, wear); alb = mix(alb, mix(alb, min(vec3(.62, .6, .55), alb * 1.7 + .03), .5), dp * .3 * smoothstep(.4, .7, n2.g));   // salt line of the rising damp
  }
  if ((fam == 0 || fam == 9 || fam == 4) && wear > .16) { // lost render: scanned flaking plaster, down to the brick on some houses and to the grey undercoat on others
    float low = exp(-max(gh, 0.) * 1.1), th = .86 - .22 * wear - (.13 + .07 * aged) * low - .05 * exp(-max(top, 0.) * 1.2), a = n1.b * .05 + n1.g * .6 + n2.g * .22 + n2.r * .13, zone = smoothstep(th - .06, th + .05, a); if (FAC_IF(zone > 0.)) {
    float fs = fam == 4 ? 2.4 : hB < .55 ? 1.85 : 1.8, fl = fam == 4 ? 6. : hB < .55 ? 3. : 0.; vec2 qf = M * P / fs + .37; vec3 fc = textureGrad(tBc, vec3(qf, fl), M * Px / fs, M * Py / fs).rgb, fn = textureGrad(tBn, vec3(qf, fl), M * Px / fs, M * Py / fs).rgb;
    float fL = fc.g * fc.g / .3, keep = smoothstep(.0, .1 + wm * 3., fn.b + .75 * (1. - zone) - (hB < .55 ? .5 : .42) - .25 * (1. - zone)), fw = fc.r * 2. - 1.; vec3 under = fam == 4 ? vec3(.42, .36, .27) * fL * 1.1 : hB < .55 ? vec3(.40, .245, .165) * fL * 1.15 * vec3(1. + .4 * fw, 1., 1. - .4 * fw) : vec3(.35, .32, .27) * fL * 1.2;
    alb = mix(alb, mix(under, alb * mix(1., fL, .6), keep), zone); nxy = mix(nxy, (fn.xy * 2. - 1.) * vec2(M.x, 1.) * 1.3, zone); hgt = mix(hgt, fn.b, zone); fRough = mix(fRough, .95, zone); ao *= mix(1., .55 + .45 * smoothstep(.1, .6, fn.b), zone); if (zone > .5) { lay = 10. + fl; scale = fs; qs = qf; dep = .02; } }
  }
  #if !defined( FAC_NOAGE ) && !defined( FAC_LOW )
  { // age that has a cause. vAg: traffic, narrow street, shaded side, rain side
    float so = vAg.x * (1. - .72 * fresh), nr = vAg.y, sh = vAg.z * (1. - fresh), lo = exp(-max(gh, 0.) * .15), shel = exp(-max(top, 0.) * 1.1) * step(-.5, top), cl = n1.r * .5 + n2.g * .5, dirty = 1. - fresh;
    float sk = so * (.3 + .7 * lo) * smoothstep(.36, .66, run * .5 + cl * .5); alb *= 1. - .3 * sk; alb *= 1. - .4 * so * shel * smoothstep(.36, .62, run * .55 + n2.r * .45); fRough = mix(fRough, .97, sk * .7);      // soot of the traffic, blackest where no rain washes it off
    if (dirty > .02) { float al = sh * (.4 + .6 * aged) * smoothstep(.5, .74, n1.g * .4 + n2.r * .3 + run * .3 + .34 * exp(-max(gh, 0.) * 1.3) + .16 * shel) * smoothstep(.36, .58, n2.g * .55 + n2.b * .45); alb = mix(alb, alb * vec3(.57, .64, .49), al * .74); fRough = mix(fRough, .8, al * .5);      // algae on the shaded side
    { float ic = floor(P.x / 2.7 + hr.x), c1 = fract(sin(ic * 12.9 + hB * 71.) * 437.5), ln = 1.3 + 5.5 * fract(c1 * 7.7), lx = (fract(P.x / 2.7 + hr.x) - .5) * 2.7 + (c1 - .5) * 1.3 + (n2.g - .5) * .3, ov = step(.8 - .3 * vAg.w - .15 * aged, c1) * smoothstep(.3, .03, abs(lx) * (1. + .12 * top)) * smoothstep(ln, ln * .15, top) * step(-.5, top) * (.35 + .9 * smoothstep(.35, .7, run)); alb = mix(alb, alb * vec3(.5, .46, .4), min(ov, 1.) * (.2 + .55 * aged) * dirty); fRough = mix(fRough, .93, ov * .4 * dirty); }      // the gutter runs over, always at the same places
    if (wm < .16 && min(vEnd.x, vEnd.y) < 4.5) { float fd = 1. - smoothstep(.1, .16, wm); { float lk = step(.45, hr.z) * smoothstep(.5, .06, abs(vEnd.x - .3 + (n2.r - .5) * .22)) * smoothstep(.4, .62, ns.a * .35 + n1.b * .65); alb = mix(alb, alb * vec3(.5, .52, .38), lk * fd * (.25 + .5 * aged) * dirty); fRough = mix(fRough, .7, lk * .5 * dirty); }      // leaking joints of the rain pipe
    { float ce = min(vEnd.x, vEnd.y), dc = smoothstep(.16, .5, exp(-max(ce, 0.) * 1.15) * exp(-max(gh, 0.) * .5) * (.55 + .45 * vAg.z + .3 * nr) + (n1.g - .5) * .12 + (n2.b - .5) * .24) * dirty * step(ce, 6.); alb = mix(alb, alb * vec3(.62, .63, .58), dc * fd * .75); fRough = mix(fRough, .58, dc * .6); }      // damp corners
    } if (stony && gnd && gh < 4. && wm < .08) { float sc_ = smoothstep(.6, .68, n2.g * .55 + n1.b * .45) * exp(-max(gh, 0.) * .7) * (1. - smoothstep(.02, .08, wm)); alb = mix(alb, alb * 1.15 + .02, sc_ * .55); fRough = mix(fRough, .95, sc_); }      // chipped base, pale scars
    }
  }
  #endif
  #ifndef FAC_LOW
  if (gnd && rust != 6 && gh < 1.9 && wm < .07 && (fam == 0 || fam == 4 || fam == 6 || fam == 9)) {
    float nr2 = 1. - smoothstep(.035, .07, wm), zn = smoothstep(.4, .64, n0.r * .5 + n1.b * .5), zb = smoothstep(.45, .62, n0.b * .6 + n1.r * .4), old2 = .35 + .65 * aged; if (gh < 1.1) { float mu = smoothstep(.85, .0, gh + (n2.r - .5) * .55 - .4 * zn) * (.3 + .7 * zn) * old2; alb = mix(alb, alb * vec3(.7, .64, .56), mu * nr2); fRough = mix(fRough, .97, mu * .5); }
    if (zb > .01) { vec4 s2 = NZS(2.7, .085); float sf = smoothstep(.62, .72, s2.g * .75 + n2.b * .25) * smoothstep(.22, .45, gh) * smoothstep(1.45, 1.05, gh) * zb * old2, kn = smoothstep(.66, .68, n2.a * .6 + n2.g * .25 + n1.g * .15) * smoothstep(1.7, 1.2, gh) * zb * old2; alb = mix(alb, alb * vec3(.72, .71, .7), sf * .8 * nr2); alb = mix(alb, alb * vec3(.68, .65, .61), kn * nr2); nxy *= 1. + .8 * kn * nr2; fRough = mix(fRough, .97, max(sf, kn)); }
  }
  #endif
  #ifndef FAC_LOW
  alb = mix(cleanWall, alb, buildingWeathering);
  nxy = mix(cleanSlope, nxy, buildingWeathering);
  vec3 surface = mix(cleanSurface, vec3(fRough, hgt, ao), buildingWeathering);
  fRough = surface.x; hgt = surface.y; ao = surface.z;
  #endif
  if (rust == 6) { // fire wall: old render in patches, the outline and the painted rooms of a house that is gone, soot of its flue, ivy from below
    vec3 hs = fract(sin(vec3(vS.x + 1., vS.y + 2., vS.x + vS.y + 3.) * vec3(12.9, 78.2, 39.4)) * 437.5); float Lw = vG.x, Hw = vG.y, gr6 = .7 + .6 * sc.g, pn = n1.g * .62 + n2.g * .38, e6 = .012 + .5 * wm; alb *= .88 + .24 * n0.g;
    alb *= mix(vec3(1.), vec3(1.17, 1.16, 1.13), .8 * smoothstep(.55, .55 + e6, pn)); alb *= mix(vec3(1.), vec3(.79, .78, .77), .8 * (1. - smoothstep(.36, .36 + e6, pn)));
    { vec2 cp = floor(P / vec2(3.7, 3.1)), fq = fract(P / vec2(3.7, 3.1)) + (n2.rg - .5) * .03; float hp = fract(sin(dot(cp, vec2(12.99, 78.23)) + hB * 40.) * 437.5), ax_ = .15 + .35 * fract(hp * 91.7); if (hp > .74 && tx != 3) alb = mix(alb, mix(vec3(.4, .37, .32), vec3(.33, .2, .14), step(.93, hp)) * gr6, .72 * cov1(fq.x, ax_, ax_ + .3, w.x / 3.7) * cov1(fq.y, .2, .72, w.y / 3.1)); }      // openings somebody closed
    if (tx == 3) { float rh = fract(sin(floor(P.y / .23) * 12.9 + hB * 50.) * 437.5); alb = mix(alb, vec3(dot(alb, vec3(.36))) * vec3(1.16, 1.04, .94), .6 * smoothstep(.5, .72, rh * .5 + n1.b * .5));
      alb = mix(alb, vec3(.46, .43, .39), .45 * smoothstep(.56, .72, n0.a * .4 + n1.r * .6)); alb *= 1. - .5 * smoothstep(.42, .78, run) * exp(-max(top, 0.) * .3); alb *= 1. - .22 * smoothstep(.5, .8, run); }
    if (Lw > 5. && Hw > 5. && hs.x < .62 && tx != 3) {
      float W2 = Lw * (.52 + .36 * hs.y), xh = m.x - (hs.z < .5 ? 0. : Lw - W2), ln = Hw * (.42 + .3 * hs.y) + W2 * .2 * (1. - abs(xh / W2 * 2. - 1.)) + (n2.r - .5) * .5 + (n1.g - .5) * .9, xe = xh + (n1.r - .5) * 1.2 + (n2.g - .5) * .5, eg = min(min(xe, W2 - xe), ln - m.y) - 1.3 * smoothstep(.46, .6, n2.a * .5 + n1.b * .5), k6 = smoothstep(-.03 - w.x, .06 + w.x, eg), fy = fract(m.y / 3.1) * 3.1, rm = fract(sin(floor(m.y / 3.1) * 7.1 + floor(xh / W2 * 2.) * 3.3 + hs.x * 50.) * 437.5);
      vec3 pc = rm < .3 ? vec3(.52, .5, .45) : rm < .5 ? vec3(.4, .46, .46) : rm < .68 ? vec3(.52, .43, .36) : rm < .84 ? vec3(.46, .47, .36) : vec3(.45, .42, .37); pc *= (.7 + .5 * n1.r) * gr6; pc = mix(pc, vec3(.36, .32, .27) * gr6, smoothstep(.47, .58, n2.a * .5 + n1.b * .5));
      float jo = cov1(fy, 2.84, 3.06, w.y); pc *= 1. - .3 * jo - .5 * jo * grid(xh, .62, .08, w.x) - .3 * band(xh, W2 * .5, .07, w.x); pc = mix(pc, vec3(.05, .045, .04), .72 * band(xh + (n2.r - .5) * .22, W2 * (.2 + .55 * fract(hs.z * 5.3)), .2, w.x + .05) * (.4 + .6 * n1.a));
      alb = mix(alb, pc, .85 * k6); alb = mix(alb, vec3(.5, .47, .42) * gr6, .75 * k6 * (1. - smoothstep(.1, .16 + w.y, ln - m.y))); }
    if (vM.w < .1) alb = mix(alb, vec3(.27, .255, .23) * gr6, .7 * cov1(vM.z, -99., 1.42 + .06 * n2.r, w.y) * step(.5, Lw)); else if (hs.y > .42) {
      float up_ = 9. * smoothstep(.4, .72, n0.g * .45 + n1.r * .55) * hs.y + (n2.g - .5) * 1.8 - gh; vec4 lf = NZS(.83, .83), l2 = NZS(.37, .37); float k = smoothstep(.0, .5, up_) * smoothstep(.3, .52, lf.g * .55 + l2.r * .45 + .22 * clamp(up_, 0., 1.)); alb = mix(alb, mix(vec3(.03, .06, .02), vec3(.1, .15, .05), l2.g) * (.55 + .9 * lf.b), k); nxy = mix(nxy, (l2.rg - .5) * 2.4 * near_, k); fRough = mix(fRough, .55, k); hgt = mix(hgt, l2.g, k); } }
  alb *= ao; wNear = fam == 6 || fam == 7 || fam == 8 ? 0. : near_; wDep = dep; wScale = scale; wLay = lay; wH = hgt; wUv = qs; wM = M; wGx = M * Px / scale; wGy = M * Py / scale;
  float damp = tx == 3 ? 0. : (1. - smoothstep(-.1, .55 + .5 * wear, vM.z + (n1.g - .5) * .5)) * (gnd ? 1. : 0.); fRough = mix(fRough, .6, FAC_OLD * damp * .7); if (fam == 1 && gnd) fRough = mix(fRough, .4 + .2 * sc.b, .7 * smoothstep(.45, .9, vM.z) * smoothstep(1.75, 1.3, vM.z) * smoothstep(.35, .7, n1.a));   // damp foot; stone polished by hands and shoulders
  #ifndef FAC_LOW
  {
    float stone = stony ? .95 : fam == 6 || fam == 7 ? .36 : .82;
    float exposed = buildingWeathering*stone*(.62+.38*aged)*(1.-.45*uNight);
    exposed *= fam == 6 && wear < .12 ? 0. : clean_ && wear < .36 ? .3 : 1.;      // fresh paint and wall paintings stay clean; a house known to be clean (style.clean) takes less than a third
    vec4 chip = NZS(1.64,1.64);
    alb = mineralFinish(alb,n1,chip,ns,wear,vM.z,exposed);
    nxy = nxy*(1.+.26*stone) + exposed*((n2.gr-.5)*.11 + (chip.bg-.5)*.23);
    // No extra joints here: stone cladding has them in its photo, block walls draw their own (RUST.BLOCKS), and plain stone was seen smooth.
  }
  #endif
  #ifdef DETAIL_RUST
  if (rust > 0 && rust < 6) {
    float on = 1., jx = 0., e, sx = 0.; float k = 1. - smoothstep(.02, .14, w.y), gd1 = yy > 0. ? yy - rP * .5 : yy + rP * .5, gy = cov1(gd1, -.017, .017, w.y), gd2 = gd1 + clamp(par.y, -4., 4.) * .025, gs = k * gy * smoothstep(.015, .019, abs(gd2)), by = smoothstep(rP * .5 - .05, rP * .5 - .008, abs(yy)) * sign(yy);
    if (rust == 3) { e = min(jA_ ? 99. : m.x, jB_ ? 99. : vM.w * vG.x - m.x); float W = mod(row, 2.) < .5 ? .4 : .22; on = cov1(-e, -W, 9., w.x) * step(.5, vM.w); alb = mix(alb, trim * (.9 + .12 * fract(row * .618)) * mix(1., l, .7), on); alb *= 1. - .3 * band(e, W + .015, .02, w.x) * step(.5, vM.w); }
    else if (rust == 4) { float jy = grid(m.y, vG.y, .012, w.y), jv = bays ? grid(m.x, vG.x, .012, w.x) : 0.; float jj = max(jy, jv); alb *= (1. - .55 * jj) * (.95 + .1 * r8(fh(seed, int(floor(m.x / vG.x)), int(floor(m.y / vG.y))), 0)); float bel = fract(m.y / vG.y); alb *= 1. - .16 * smoothstep(.55, .9, run) * smoothstep(.5, 1., bel); on = 0.; gy = 0.; by = 0.; }
    else if (rust == 5) { float y5 = m.y - (gnd ? 4.25 : 0.), r5 = floor(y5 / .43125), yb = y5 - r5 * .43125, s5 = gnd ? (fill == 1 ? m.y - vO.y : vM.z - 1.15) : 9., up5 = cov1(s5, 0., 99., w.y), fine = 1. - smoothstep(.03, .2, w.y), k5 = mix(cov1(yb, .15, .28, w.y), .3, smoothstep(.3, .9, w.y / .431)) * up5, sm5 = cov1(s5, -.17, 0., w.y); // 4.25 = height of the ground floor
      alb = mix(alb, trim * (.84 + .16 * n1.r), k5); nxy = mix(nxy, nxy * .25, max(k5, sm5)); alb *= 1. - .3 * fine * up5 * (band(yb, .14, .008, w.y) + band(yb, .29, .008, w.y));
      alb *= 1. - .5 * (1. - up5) * (1. - sm5) * max(band(yb, .008, .008, w.y) * fine, grid(P.x + .45 * mod(r5, 2.), .9, .007, w.x) * (1. - smoothstep(.03, .2, w.x))); alb = mix(alb, vec3(.36, .35, .32) * (.85 + .3 * n1.r), sm5); alb *= 1. - .35 * fine * band(s5, -.19, .02, w.y); on = 0.; gy = 0.; by = 0.; }
    else { float fx = (fract(bxx) - .5) * bw; jx = grid((fract(bxx)) * bw, bw, rust == 2 ? .013 : .009, w.x); sx = smoothstep(bw * .5 - .05, bw * .5 - .008, abs(fx)) * sign(fx); vec3 tone = mix(vec3(.8, .795, .79), vec3(1.16, 1.12, 1.04), bt); alb *= rust == 2 ? tone : mix(vec3(1.), tone, .35); if (rust == 1) jx *= .35; nxy.x += k * sx * (rust == 1 ? .2 : .55); }
    float jn = max(gy, jx) * on; if (stony) { float fx = (fract(bxx) - .5) * bw, eb = min(rP * .5 - abs(yy), bw * .5 - abs(fx)) - .009, chip = smoothstep(.0, .006 + wm, (.55 - hgt) * .05 - eb) * k * (1. - jn); alb *= 1. + .16 * smoothstep(.03, .0, eb) * k * (1. - chip) * hgt - .3 * chip; nxy *= 1. + chip; jn = max(jn, chip * .5); fRough = mix(fRough, .97, jn); }    // worn, chipped arrises
    if (rust < 3) { nxy.y -= gs * sign(gd2) * 1.6; fHS = mix(fHS, 1., gs * step(gd2, 0.)); jn *= 1. - .8 * gs * step(gd2, 0.); } alb *= 1. - .62 * jn; fHS *= 1. - .8 * jn * k; alb *= 1. + k * on * (.1 * smoothstep(.3, 1., -by) - .14 * smoothstep(.3, 1., by)); nxy.y += k * on * by * .65;
  }
  #endif
}
fEave = (gnd ? (rust == 3 || fill != 4 ? .13 : 0.) : vM.w > .5 ? vCo.a : 0.); fTop = gnd ? 64. - m.y + .28 : vM.w > .5 ? vG.z * vG.y + .62 - m.y : 99.;
#if NUM_DIR_LIGHTS > 0 && !defined( FAC_LOW )
if (wNear > .01) { // the relief throws its own shadow: three steps through the height map towards the sun
  vec3 L = inverseTransformDirection(directionalLights[0].direction, viewMatrix), t = vec3(dot(L, fT), dot(L, fB), dot(L, fN));
  if (t.z > .02) { vec2 st = wM * t.xy / t.z * wDep / wScale; st *= min(1., .05 / wScale / max(length(st), 1e-4)); float s = 0.; for (int i = 1; i < 4; i++) { float k = float(i) / 3.; vec2 uv = wUv + st * k; float hh = wLay > 9.5 ? textureGrad(tBn, vec3(uv, wLay - 10.), wGx, wGy).b : textureGrad(tAn, vec3(uv, wLay), wGx, wGy).b; s = max(s, smoothstep(.02, .22, hh - wH - k * .9)); } fHS *= 1. - .85 * s * wNear; }
}
#endif
if (fEave > .01 && !gnd) fAO *= 1. - FAC_EAVE * exp(-max(fTop - .1, 0.) / (fEave * 1.3 + .06));
vec2 ci = floor(m / vG.xy);
if (fill > 0 && ci.x >= 0. && ci.x < vM.w - .5 && ci.y >= 0. && ci.y < vG.z) {
  vec2 p = vec2(m.x - (ci.x + .5) * vG.x, m.y - ci.y * vG.y); uint h = fh(seed, int(ci.x), int(ci.y));
  float h0 = float(h & 255u) / 255., h1 = float((h >> 8) & 255u) / 255., h2 = float((h >> 16) & 255u) / 255., h3 = float(h >> 24) / 255., hw = vO.x, ax = abs(p.x);
  int shop_ = int(vF.z + .5); bool shut = fill != 2 && fill != 3 && vF.z > .5, flat_ = fill == 3 && vF.z > .5, walled = fill == 9 || (fill == 1 && !gnd && hB > .3 && tx != 6 && int(fh(h, 3, 3) & 255u) < ${WALLED}), closed = shut && !walled && h0 < ${SHUT.CLOSED}, leaves = shut && !walled && !closed && h0 < ${SHUT.OPEN}, encl = fill == 8 && h1 < .34;
  float sw = vTr.a * .4, o = openCov(p, w), wpL = .75 + .5 * nzF; if (shut) acc = mix(acc, vec3(dot(acc, vec3(.36667)) + .02), .42 * h1) * (.8 + .42 * h1);
  uint st_ = fh(seed, 77, 5); bool stair = !gnd && vM.w > 2.5 && (fill == 1 || fill == 6) && int((st_ >> 16) % uint(vM.w + .5)) == int(ci.x) && (st_ & 255u) < (fill == 6 && (mun & 3) == 3 ? 40u : 105u);      // one column of windows lights the stairs
  uint hh = fh(h, 5, 7); float g0 = r8(hh, 0), g1 = r8(hh, 8), g2 = r8(hh, 16), g3 = r8(hh, 24), litP = 0., nearG = 1. + 3. * smoothstep(.04, .4, wm) + 9. * smoothstep(.3, 1.2, wm); /* two or three windows side by side are one flat: they are lit together and share a colour. Some houses are nearly asleep, none is lit all over */
  uint fl_ = fh(seed, int(floor((ci.x + float(seed & 1u)) / (vM.w > 5.5 ? 2. : 3.))) + 40, int(ci.y) + 9); float fa_ = r8(fl_, 0), fb_ = r8(fl_, 8), fc_ = r8(fl_, 16); litP = (fa_ < .16 + .5 * hr.z ? .78 : .04) * (fill == 7 ? .6 : 1.);
  float lh = g1 < .72 ? fb_ : h2; vec3 lampC = lh < .26 ? vec3(1., .5, .17) : lh < .5 ? vec3(1., .62, .3) : lh < .7 ? vec3(1., .76, .47) : lh < .83 ? vec3(1., .9, .72) : lh < .92 ? vec3(.7, .86, 1.) : vec3(1., .42, .22); lampC = mix(lampC, lampC * lampC, smoothstep(.1, .8, wm));
  if (h2 > .955) lampC = vec3(.16, .27, .5) * (.55 + .45 * sin(uTime * 7.3 + h3 * 60.) * sin(uTime * 2.9 + h0 * 40.));                    // television
  #ifndef FAC_LOW
  if (fill == 1 && !gnd && !walled && sw > .01 && vO.w < .02) {
    // Project the head and the sill onto the wall in the light direction.
    // Their contact shadow remains visible outside the cascaded shadow map.
    float hood = hw + sw + .065;
    float lintel = vO.z + sw;
    float shelf = vO.y - .06;
    float ao = max(exp(-abs(p.y-lintel)*8.),exp(-abs(p.y-shelf)*6.));
    fAO *= 1.-.38*ao*cov1(ax,-9.,hood+.055,w.x);
    #if NUM_DIR_LIGHTS > 0
      vec3 sun = inverseTransformDirection(directionalLights[0].direction,viewMatrix);
      float dn = dot(sun,fN);
      if (dn>.02 && sun.y>.02) {
        float rise = sun.y/max(.12,dn);
        float delta = p.y < shelf ? shelf-p.y : lintel-p.y;
        float dx = dot(sun,fT)*delta/sun.y;
        float depth = p.y < shelf ? .17 : .115;
        float shadow = cov1(delta,.0,depth*rise,w.y+.025)*cov1(p.x+dx,-hood,hood,w.x+.035);
        fHS *= 1. - .86*shadow;
      }
    #endif
    float lip = cov1(ax,-9.,hood,w.x)*band(p.y,lintel+.032,.045,w.y);
    alb = mix(alb,trim*(.94+.32*band(p.y,lintel+.066,.018,w.y)),lip);
    nxy.y += lip*.52;
  }
  #endif
  if (sw > .01) { // stone surround with a bevel, sill and hood shadows
    float s; s = max(cov1(ax, hw - .02, hw + sw, w.x) * cov1(p.y, vO.y - .02, vO.z - vO.w * .6 + sw * step(vO.w, .02), w.y), 0.);
    float eo = hw + sw - ax, ei = ax - hw;
    if (vO.w > .02) { vec2 e = p - vec2(0., vO.z - vO.w); if (e.y > 0.) { float k = length(e / vec2(hw + sw, vO.w + sw)); s = clamp(.5 + (1. - k) * (hw + sw) / w.x, 0., 1.); eo = (1. - k) * (hw + sw); ei = (length(e / vec2(hw, vO.w)) - 1.) * hw; } }
    else { s = max(s, cov1(ax, -9., hw + sw, w.x) * cov1(p.y, vO.z - .02, vO.z + sw, w.y)); if (p.y > vO.z - .001) { eo = min(eo, vO.z + sw - p.y); ei = max(ei, p.y - vO.z); } }
    float nk = 1. - smoothstep(.01, .05, wm), fas = smoothstep(sw * .52, sw * .52 + .012, ei);                                                       // two flat fasciae with a step between them
    vec2 qt = -P / 1.7 + h2; vec3 tc = textureGrad(tAc, vec3(qt, 2.), Px / 1.7, Py / 1.7).rgb, tn = textureGrad(tAn, vec3(qt, 2.), Px / 1.7, Py / 1.7).rgb; float tl = tc.g * tc.g / .3, tch = smoothstep(.0, .008 + wm, (.42 - tn.b) * .06 - eo) * nk; alb = mix(alb, trim * (.88 + .14 * h2) * mix(1., tl, .35) * mix(.93, 1.04, fas), s * (1. - tch)); alb *= 1. - s * nk * (.3 * band(ei, sw * .52, .007, wm) + .2 * band(eo, .0, .012, wm));
    nxy = mix(nxy, (tn.xy * 2. - 1.) * vec2(-1., 1.) * .32, s); fHS = mix(fHS, 1., s); nxy.x += s * sign(p.x) * smoothstep(.03, .0, eo) * .5 * step(p.y, vO.z); fRough = mix(fRough, tc.b * .5 + .35, s);
    alb *= 1. - .22 * smoothstep(.08, 0., -eo) * step(eo, 0.) * step(vO.y, p.y);
  }
  { // rain washes dirt off the sill: two strong runs at its ends, weaker ones between
    float sy = vO.y - .1 - p.y, sxw = hw + sw + .06, run = NZS(1.9, 37.).b, en = smoothstep(.12, .0, abs(ax - sxw + .05)); if (fill != 2 && fill != 3 && fill != 4 && !leaves || (fill == 1 && leaves))
    { float drip = step(0., sy) * cov1(ax, -9., sxw, w.x) * exp(-sy * 1.7); alb *= 1. - (.1 + .55 * wear) * drip * max(smoothstep(.42, .8, run), en * .9) * (.5 + .5 * h3); alb *= 1. - .34 * step(0., sy) * smoothstep(.13, 0., sy) * cov1(ax, -9., sxw, w.x); }
  }
  if (fill == 8) { float k = cov1(ax, -9., hw + .06, w.x) * cov1(p.y, .04, vO.y, w.y); alb = mix(alb, trim * (.8 + .2 * smoothstep(.0, .3, p.y)) * (.92 + .16 * h3) * (1. - .25 * grid(p.x, 1.1, .012, w.x)) * (1. - .25 * wear * smoothstep(.5, .85, NZS(3.1, 31.).b)), k); }
  if (leaves) { // folded back shutters painted flat (geometry sits on top of them near the camera)
    float lw = hw * .98; vec2 q = vec2(ax - hw - .02, p.y - vO.y); vec2 s = vec2(lw, vO.z - vO.y); float k = cov1(q.x, 0., lw, w.x) * cov1(q.y, 0., s.y, w.y); if (h2 > .94 && p.x > 0.) k = 0.; k *= smoothstep(38., 44., length(V));     // one leaf lost; near by the real leaves hang there
    if (k > 0.) { vec2 sl = slats(q, s, w); alb = mix(alb, acc * sl.x * mix(1., wpL, .8), k); nxy = mix(nxy, vec2(0., sl.y), k); fRough = mix(fRough, .7, k); fHS = mix(fHS, 1., k); }
    alb *= 1. - .3 * cov1(q.x, lw, lw + .07, w.x) * cov1(q.y, -.05, s.y - .05, w.y) * step(h2, .94);
  }
  if (o > .003) {
#ifdef FAC_LOW
#else
    vec3 sTone = vec3(0.), sl_ = vec3(0.); bool shutS = false; if (fill == 2) { uvec3 kc_ = uvec3(vCo.rgb * 255. + .5); uint ks_ = fh(kc_.r * 65536u + kc_.g * 256u + kc_.b, shop_, 0); sl_ = vec3(r8(ks_, 0), r8(ks_, 8), r8(ks_, 16)); bool bar_ = shop_ == 3 || shop_ == 17 || shop_ == 22 || shop_ == 24 || shop_ == 26, clo_ = !bar_ && shop_ > 0 && (uHour > 19.5 + 1.5 * sl_.x || uHour < 7.); shutS = clo_ && sl_.z < .22; float fq_ = fract(sl_.y * 7.3);
      sTone = mix(vec3(1.08, .86, .6), vec3(.86, .98, 1.12), smoothstep(.25, .9, bar_ ? sl_.x * .45 : sl_.x)) * (shutS ? 0. : clo_ ? (sl_.z < .6 ? .16 : .32 + .5 * fq_) : sl_.y < .22 && (mun & 32) == 0 ? .22 : .42 + .7 * fq_); }
#endif
    float D = walled ? min(.1, vAc.a * 1.5) : closed ? .05 : encl ? .06 : vAc.a * 1.5; vec2 q = p + par * D; vec2 wq = w * (1. + D); float in_ = openCov(q, wq);
#ifdef FAC_LOW
    int nic = 0; if (fill == 2 && shop_ > 0 && gnd && vO.w < .02 && int((h >> 12) & 3u) != 0) { /* most shop doors stand back: a small porch with a floor of its own */ int r_ = (mun >> 2) & 3; if (r_ < 2 || (mun & 3) == 0) { float s_ = h2 < .5 ? 1. : -1., d_ = hw < .6 ? hw * 2. : min(1.02, hw * .9), x0 = hw - s_ * q.x, top_ = min(vO.z, vO.y + 2.75); if (x0 > 0. && x0 < d_ && q.y > vO.y && q.y < top_) { vec2 q3 = q + par * .6; float x3 = hw - s_ * q3.x; if (q3.y < vO.y) nic = 1; else if (x3 < 0. || x3 > d_) nic = 2; else if (q3.y > top_) nic = 3; else { q = q3; wq = w * (1.6 + D); } } } }
#else
    int nic = 0; if (fill == 2 && !shutS && shop_ > 0 && gnd && vO.w < .02 && int((h >> 12) & 3u) != 0) { /* most shop doors stand back: a small porch with a floor of its own */ int r_ = (mun >> 2) & 3; if (r_ < 2 || (mun & 3) == 0) { float s_ = h2 < .5 ? 1. : -1., d_ = hw < .6 ? hw * 2. : min(1.02, hw * .9), x0 = hw - s_ * q.x, top_ = min(vO.z, vO.y + 2.75); if (x0 > 0. && x0 < d_ && q.y > vO.y && q.y < top_) { vec2 q3 = q + par * .6; float x3 = hw - s_ * q3.x; if (q3.y < vO.y) nic = 1; else if (x3 < 0. || x3 > d_) nic = 2; else if (q3.y > top_) nic = 3; else { q = q3; wq = w * (1.6 + D); } } } }
#endif
    vec3 c = vec3(.05), rev = mix(alb, trim * fSc, step(.01, sw)) * .8, em = vec3(0.); vec2 n = vec2(0.); float rough = .5, glass = 0.;
    // reveal: which side of the hole are we looking at
    vec2 qw = vec2(q.x, -q.y) / 1.6 + h2 * 7.; vec3 wp = textureGrad(tBc, vec3(qw, 1.), Px / 1.6, Py / 1.6).rgb, wn = textureGrad(tBn, vec3(qw, 1.), Px / 1.6, Py / 1.6).rgb; vec2 wnx = (wn.xy * 2. - 1.) * vec2(-1., 1.);
    vec3 jb = vec3(0., 0., D); if (in_ < .999) jb = jamb(p, par, D); vec2 rn = jb.xy; float jz = jb.z / max(D, .01);
#ifdef FAC_LOW
    vec3 fr = dark ? vec3(.075, .04, .022) : fill == 1 && ownBl ? acc : vec3(.74, .73, .69) * (.8 + .2 * h2); float H = vO.z - vO.y, y = q.y - vO.y, x = q.x + hw, qx = abs(q.x);
#else
    vec3 fr = dark ? vec3(.075, .04, .022) : fill == 1 && ownBl ? acc : vec3(.74, .73, .69) * (.8 + .2 * h2) * (r8(fl_, 24) < .28 || hr.w < .3 ? vec3(1.) : hr.w < .52 ? vec3(.97, .89, .72) : hr.w < .72 ? vec3(.7, .7, .68) : hr.w < .88 ? vec3(.7, .79, .72) : vec3(.9, .79, .62)); float H = vO.z - vO.y, y = q.y - vO.y, x = q.x + hw, qx = abs(q.x);
#endif
    float edge = min(hw - qx, min(y, H - y)); if (vO.w > .02 && q.y > vO.z - vO.w) edge = (1. - length((q - vec2(0., vO.z - vO.w)) / vec2(hw, vO.w))) * min(hw, vO.w);
    // one room for loggia, shop and flat: which one, seen from where; read once. None behind a blind that hides it
#ifdef FAC_LOW
    vec3 sTone = vec3(0.); if (fill == 2) { uvec3 kc_ = uvec3(vCo.rgb * 255. + .5); uint ks_ = fh(kc_.r * 65536u + kc_.g * 256u + kc_.b, shop_, (mun >> 2) & 3); vec2 sl_ = vec2(r8(ks_, 0), r8(ks_, 8)); sTone = mix(vec3(1.08, .86, .6), vec3(.86, .98, 1.12), smoothstep(.25, .9, sl_.x)) * (sl_.y < .22 && (mun & 32) == 0 ? .22 : .5 + .95 * fract(sl_.y * 7.3)); }
#else
#endif
    vec4 rm = vec4(0.); { int rI = mun & 3, rN = (mun >> 2) & 3, rL = -1; vec2 rP_ = vec2(0.); vec3 rS = vec3(4.8, vG.y, 4.); bool rM = g2 > .5;
      if (walled || closed || fill == 3 || fill == 4 || fill == 5) {}
      else if (fill == 8 && !encl) { if (qx < hw * .72 + wq.x && q.y > .15 - wq.y && q.y < 2.25 + wq.y) rL = ${FLAT} + int(g0 * 3.99); rP_ = q + vec2(2.4 + (g1 - .5), 0.); }
#ifdef FAC_LOW
      else if (fill == 2) { if (shop_ != 0 || h0 >= .4) rL = shop_; rM = (mun & 16) != 0; rS = vec3(0., H + .28, 5.); rS.x = max(vG.x * float(max(rN, 1)), rS.y * 1.42); rP_ = vec2(q.x + (rN == 2 ? (float(rI) - .5) * vG.x : 0.) + rS.x * .5, y); }
#else
      else if (fill == 2) { bool own_ = rN == 3 && rI == 2, two_ = rN > 1 && !own_; if ((shop_ != 0 || h0 >= .4) && !shutS) rL = !own_ ? shop_ : shop_ == 4 ? 23 : shop_ == 3 ? 26 : shop_ == 2 ? 27 : shop_ == 5 ? 25 : shop_; rM = ((mun & 16) != 0) != own_; rS = vec3(0., H + .28, 5.); rS.x = max(vG.x * (two_ ? 2. : 1.), rS.y * 1.42); rP_ = vec2(q.x + (two_ ? (float(rI) - .5) * vG.x : 0.) + rS.x * .5, y); }
#endif
      else { if (!(fill == 6 && y >= H * (1. - h1 * h1 * .95)) && !(fill != 7 && g3 > .56 && g3 < .72 && y + par.y * .1 >= H * (.35 + .5 * h1))) rL = fill == 7 ? (g0 < .6 ? 32 : 23) : g0 > .93 ? 33 : 28 + int(g0 * 5.3); rS = vec3(4.8, gnd ? 3.6 : vG.y, 4.2); rP_ = vec2(q.x + 2.4 + (g1 - .5) * 1.5, q.y - (gnd ? vO.y - 1.05 : 0.)); }
#ifdef COAST_SHOPS
    // Keep paired bays in one room, but break up repeated rooms down a street.
    if (fill == 2 && rL > 0) rS.z *= .73 + .59*fract(hB*8.13 + float(shop_)*.17);
#endif
      if (rL >= 0) rm = picRoom(rL, rP_, par, rS, wq, gd, rM); }
    wpL = wp.g * wp.g / .3; if (walled) { c = mix(alb, vec3(dot(alb, vec3(.34, .5, .16))) * vec3(1.04, 1., .94), .5) * (.86 + .2 * h2) * (1. - .12 * smoothstep(.4, .7, wp.g)); n = nxy + wnx * .4; rough = .95; }
    else if (closed) { vec2 sl = slats(vec2(qx < .012 ? 0. : qx, y), vec2(hw, H), w); float gp_ = band(q.x, 0., .008, w.x), eg_ = min(hw - qx, min(y, H - y)); c = acc * sl.x * (1. - .75 * gp_) * mix(1., wpL, .8) * (q.x > 0. ? .92 + .1 * g0 : .92 + .1 * g1) * mix(.38, 1., smoothstep(0., .02 + w.x, eg_)); n.y = sl.y; n += wnx * .25; rough = .6 + .25 * wp.b; em = lampC * step(h3, litP * .7) * uNight * (1.06 - sl.x) * .22 * nearG; }
    else if (fill == 3) { // house door from the atlas: carved leaves, fanlight, handle
      int kd = flat_ ? 3 : h0 < .34 ? 0 : h0 < .62 ? 1 : h0 < .9 ? 2 : 4; vec4 d = vec4(0.), rc = vec4(float(kd) * 360., 0., 360., 640.); vec2 s0 = vec2(2. * hw, H), g_ = max(wq, vec2(.004)) / s0; vec3 l3 = vec3(0.); for (int i = 0; i < 4; i++) { if (i > 0 && wm >= .012) break; vec4 t_ = decTex(rc, vec2(x + (i == 2 ? .008 : 0.), y + (i == 3 ? .008 : 0.)) / s0, i == 0 ? wq / s0 : g_); if (i == 0) d = t_; else { float l_ = sqrt(dot(t_.rgb, vec3(.3, .55, .15))); if (i == 1) l3.x = l_; else if (i == 2) l3.y = l_; else l3.z = l_; } } float gl = smoothstep(1.15, 1.7, d.b / (d.r + .002)), br = smoothstep(2.2, 3.5, d.r / (d.b + .004));
      c = mix(d.rgb * (kd == 3 ? vec3(1.) : mix(acc * 2.1, d.rgb / .4, br)), d.rgb, gl); c *= mix(mix(1., wpL, .32), 1., max(gl, br)); rough = mix(mix(.12 + .22 * wp.b + .25 * smoothstep(1.1, .1, y), .3, br), .06, gl); glass = gl * .8; em = gl * vec3(1., .62, .3) * (y > 2.4 ? .3 : .12) * uNight * nearG; fr = acc; n = gl > .3 ? vec2(.008, .004) : wnx * .12;
      if (wm < .012) { n += clamp((l3.xx - l3.yz) * 5., -.7, .7) * (1. - gl) * (1. - smoothstep(.006, .012, wm)); }      // carved panels catch the light
    } else if (fill == 4) { float g = fract(y / .11); c = acc * mix(mix(.6, 1.05, smoothstep(0., .5, g)), .88, smoothstep(.16, .5, w.y / .11)); c *= .85 + .25 * nzF; n.y = (g - .5) * .9 * (1. - smoothstep(.02, .1, w.y)); rough = .5;
      if (mun > 8) { /* garage doors: 9 white, 10 yellowed, 11 dented, 12 patched with another paint, 13 half open; rust from below */ int gs = mun - 8; vec4 nr_ = NZS(.6, .6); float old_ = gs == 1 ? .3 : 1.;
        if (gs == 1) c *= 1.12; else if (gs == 2) c *= vec3(.97, .88, .68); else if (gs == 3) c *= vec3(.86, .87, .86); else if (gs == 5) c *= vec3(.8, .84, .8);
        if (gs == 3) for (int k = 0; k < 2; k++) { float s_ = k == 0 ? 1. : -.7; vec2 dv = (q - vec2(s_ * (.3 + .35 * h2) * hw, vO.y + .5 + .7 * (k == 0 ? h3 : h0))) / vec2(.42, .27); float dn = exp(-dot(dv, dv)); n += dv * dn * 1.5; c *= 1. - .5 * dn * smoothstep(-.6, .8, dv.y); }
        if (gs == 4) { vec2 pv = abs(q - vec2((h2 - .5) * hw * .8, vO.y + .62)) - vec2(.62, .42); c = mix(c, c * mix(vec3(.4, .5, .46), vec3(.66, .5, .4), step(.5, h3)), 1. - smoothstep(0., .015 + wq.x, max(pv.x, pv.y))); }
        float ru = smoothstep(.55, .04, y + (nr_.r - .5) * .7) * old_ * (.7 + .3 * h0); ru = max(ru, old_ * smoothstep(.62, .8, nr_.g) * smoothstep(1.3, .2, y) * .7); c = mix(c, vec3(.2, .082, .03) * (.7 + .6 * nzF), ru * .92); rough = mix(rough, .95, ru); c *= 1. - .3 * old_ * smoothstep(1.1, .2, y) * nr_.g;
        if (gs == 5) { float op = H * (.42 + .12 * h2), in_ = 1. - smoothstep(op - wq.y, op + wq.y, y); c = mix(c, vec3(.012, .011, .01) + vec3(.03, .027, .022) * smoothstep(.35, .0, y), in_); n = mix(n, vec2(0.), in_); rough = mix(rough, 1., in_); c *= 1. - .6 * (1. - smoothstep(0., .06, abs(y - op - .04))) * (1. - in_); } } }
    else if (fill == 8 && !encl) { // loggia: deep recess with a glazed back wall
      float lit = step(h3, litP) * uNight * nearG; float gl = cov1(qx, -9., hw * .72, wq.x) * cov1(q.y, .15, 2.25, wq.y), f = max(grid(q.x, hw * .72, .04, wq.x), max(band(q.y, 2.22, .05, wq.y), band(qx, hw * .72, .05, wq.x)));
      float bl = step(q.y, 2.25) * step(2.25 - 1.6 * h1 * h1, q.y); vec3 ins = mix(rm.rgb * (.04 + .2 * exp(-.5 * gT)), vec3(.55, .53, .48) * (1. - .22 * grid(y, .05, .012, wq.y)), bl * .8);
      c = mix(col * .62, mix(ins, fr * .7, f), gl); c *= .55 + .3 * smoothstep(vO.z, vO.y, q.y); glass = gl * (1. - f) * (1. - bl) * .8; em = gl * (1. - f) * lit * mix(vec3(1.), lampC * 1.3, .6) * mix(rm.rgb * rm.a * 1.3, vec3(.05, .037, .022), bl * .97); rough = .6; rev = alb * .75; n = vec2(h0 - .5, h1 - .5) * .03 * glass;
    } else { // glazing
      int ri = mun & 3, rn = (mun >> 2) & 3; float bw = fill == 2 ? .055 : fill == 7 ? .035 : .06, f = 1. - clamp((edge - bw) / wq.x + .5, 0., 1.), kick = 0., side_ = 0.; vec2 fn_ = vec2(0.); bool relief = fill != 5 && fill != 7 && wm < .016; float lit = fill == 2 && (mun & 32) != 0 ? 1. : step(h3, fill == 2 ? (shop_ == 3 || shop_ == 5 ? .97 : .74) : litP), bl = 0., leaf = q.x > 0. ? 1. : 0., doorx = 9.;
      if (fill == 2) { // one large pane and one door
        fr = acc; float sd = h2 < .5 ? 1. : -1., dw = hw < .6 ? hw * 2. : min(1.02, hw * .9), dx = hw - sd * q.x; bool hasD = rn < 2 || ri == 0; doorx = hasD ? dx : 9.; bool inD = dx < dw && hasD; leaf = inD ? 2. : floor(x / 2.); float np = max(1., floor((hw * 2. - (hasD ? dw : 0.)) / 2.1 + .5));
        if (hasD) { f = max(f, band(dx, dw, .04, wq.x)); if (inD) { f = max(f, max(1. - cov1(dx, .1, dw - .1, wq.x), max(cov1(y, -1., .16, wq.y), band(y, 2.16, .06, wq.y)))); } } if (!inD) { kick = cov1(y, -1., shop_ == 3 || shop_ == 22 || shop_ == 26 || shop_ == 17 ? .92 : .4, wq.y); if (np > 1.) f = max(f, band(q.x, sd * dw * -.5 * (hasD ? 1. : 0.), .028, wq.x)); } if (H > 2.7 && !inD) f = max(f, band(y, H - .55, .03, wq.y));
      } else if (fill == 5) { f = max(f, max(grid(x, .55, .018, wq.x), grid(y, .5, .018, wq.y))); fr = vec3(.12, .13, .13); leaf = floor(x / .55) + 7. * floor(y / .5); }
      else if (fill == 7) { f = max(f, max(grid(q.x, vG.x / 3., .025, wq.x), 0.)); fr = vec3(.42, .43, .44); leaf = floor(q.x / (vG.x / 3.) + .5); }
      else if (encl) { f = max(f, max(grid(q.x + hw / 3., hw * .667, .035, wq.x), band(y, H * .68, .03, wq.y))); leaf = floor(x / (hw * .667)); fr = h0 < .5 ? vec3(.76) : h0 < .75 ? vec3(.3, .17, .08) : vec3(.45, .47, .48); }
      else {
        if (mun < 3) f = max(f, band(q.x, 0., .05, wq.x)); else f = max(f, grid(q.x + hw / 3., hw * .667, .035, wq.x));
        if (mun == 1) f = max(f, grid(y, H / 3., .017, wq.y)); if (mun == 2) { f = max(f, band(y, H * .72, .04, wq.y)); leaf += y > H * .72 ? 2. : 0.; }
        if (fill == 6) bl = step(H * (1. - h1 * h1 * .95), y);
      }
      if (relief) { // the bars stand in front of the pane: their flanks show from the side, their edges are rounded
        kF = fill; mF = mun; hF = hw; HF = H; bF = bw; eF = encl; if (fill == 2) { bool hd_ = rn < 2 || ri == 0; sF = h2 < .5 ? 1. : -1.; dF = hd_ ? (hw < .6 ? hw * 2. : min(1.02, hw * .9)) : 0.; nF = max(1., floor((hw * 2. - dF) / 2.1 + .5)); } float kr = 1. - smoothstep(.007, .016, wm); vec2 e_ = vec2(.009, 0.), wr = max(w, vec2(.004));
        for (int i = 0; i < 5; i++) { vec2 o_ = i == 0 ? par * -.042 : i == 1 ? e_ : i == 2 ? -e_ : i == 3 ? e_.yx : -e_.yx; float v_ = frameF(q + o_, wr); if (i == 0) side_ = clamp(v_ - f, 0., 1.) * kr; else if (i < 3) fn_.x += i == 1 ? v_ : -v_; else fn_.y += i == 3 ? v_ : -v_; } fn_ *= -.55 * kr; } // one call in a loop: five written out cost the compiler seconds
      vec3 ins, emi = vec3(0.); bool shop = fill == 2, closedShop = shop && shop_ == 0; vec2 q2 = q + par * .12; uint pn = fh(h, int(leaf), 3);
      n = (vec2(r8(pn, 0), r8(pn, 8)) - .5) * (shop || fill == 7 ? .012 : PANE_TILT); if (!shop && fill == 1) { n += (textureLod(tNz, P / vec2(2.3, 3.1), max(4.2, log2(wm * 110.))).rg - .5) * .03; if (r8(hh, 4) < .09) n.y += .09; }      // every pane hangs a little differently; old glass is wavy
      // of all the stickers, posters and pots at most one shows at a point: find out which, read the sheet once
      vec4 dR = vec4(0.), dc = vec4(0.); vec2 dU = vec2(0.), dS = vec2(1.); bool dOn = false, dHr = false;
      if (shop) {
        if (closedShop && h0 < .4) { int k = int(h1 * 7.99); dU = vec2(q.x / 2.3 + .5, (y - .35) / 1.13); dR = vec4(float(k % 4) * 512., 650. + 255. * float(k / 4), 508., 250.); dS = vec2(2.3, 1.13); dOn = h3 < .62; }
        else if (closedShop) { dU = vec2(q.x - (h2 - .5) * hw, y - 1.05) / vec2(.6, .85) + vec2(.5, 0.); dR = vec4(float(int(h1 * 4.99)) * 254., 1165., 250., 350.); dS = vec2(.6, .85); dOn = true; }
        else if (leaf == 2.) { float d_ = hw < .6 ? hw * 2. : min(1.02, hw * .9); int k = int(g1 * 3.99); dU = vec2((h2 < .5 ? d_ * .5 - doorx : doorx - d_ * .5) / .4 + .5, (y - .98) / .28); dR = vec4(1700. + 170. * float(k % 2), 1790. + 120. * float(k / 2), 168., 118.); dS = vec2(.4, .28); dOn = g0 < .8; }
        else if ((shop_ == 2 || shop_ == 16 || shop_ == 27 || shop_ == 25) && ri > 0 && h0 > .45) { dU = vec2(q.x / 1.3 + .5, (y - H * .5) / .3); dR = vec4(1290., 1800., 400., 96.); dS = vec2(1.3, .3); dOn = true; }
        dOn = dOn && all(greaterThan(dU, vec2(0.))) && all(lessThan(dU, vec2(1.)));
        if (nic == 0 && doorx < 1.1 && h3 < .62 && !(closedShop && h0 < .4)) { vec2 ho = vec2(h2 < .5 ? (.62 - doorx) / .22 : (doorx - .4) / .22, (y - 1.28 - .3 * h1) / .36); if (all(greaterThan(ho, vec2(0.))) && all(lessThan(ho, vec2(1.)))) { dU = ho; dR = vec4(1924., 0., 120., 200.); dS = vec2(.22, .36); dOn = dHr = true; } } // the opening hours lie on top
      } else if (fill == 1 && h3 > .55 && g3 >= .72) { vec2 v = q + par * .1; dU = vec2((v.x + hw * .3) / 1.5 + .5, (v.y - vO.y - .05) / .75); dR = vec4(764., 1525., 510., 254.); dS = vec2(1.5, .75); dOn = v.y - vO.y < .75; }
#ifdef FAC_LOW
      if (dOn) dc = decTex(dR, dU, wq / dS); if (dHr) dOn = false;
#else
      if (shutS) dOn = dHr = false; if (dOn) dc = decTex(dR, dU, wq / dS); if (dHr) dOn = false;
#endif
      if (fill == 5) ins = vec3(.09, .1, .1) * (.6 + h2);
#ifdef FAC_LOW
      else if (closedShop && h0 < .4) { float g = fract(y / .095); ins = mix(vec3(.3, .31, .31), acc + .1, .35) * mix(mix(.6, 1.1, smoothstep(0., .5, g)), .9, smoothstep(.16, .5, w.y / .095)) * (.8 + .3 * nzF); f = min(f, 1. - cov1(edge, .05, 99., wq.x)); kick = 0.; bl = 1.; if (dOn) ins = mix(ins, dc.rgb * .8, dc.a * .9); }      // roller shutter down
#else
      else if (shutS || (closedShop && h0 < .4)) { float g = fract(y / .095); ins = mix(vec3(.3, .31, .31), acc + .1, .35) * mix(mix(.6, 1.1, smoothstep(0., .5, g)), .9, smoothstep(.16, .5, w.y / .095)) * (.8 + .3 * nzF); f = min(f, 1. - cov1(edge, .05, 99., wq.x)); kick = 0.; side_ = 0.; fn_ = vec2(0.); bl = 1.; if (dOn) ins = mix(ins, dc.rgb * .8, dc.a * .9); }      // roller shutter down
#endif
      else if (shop) { // one room behind one or two bays, goods on the window board
        fF0 = .045; /* each shop has lamps of its own; one in five has only the night light on */ uint sd = uint(shop_) * 77u + uint(hB * 251.) * 13u + uint(mun & 31);
#ifdef COAST_SHOPS
        sd ^= h >> 5;
#endif
        vec4 gg = leaf == 2. ? vec4(0.) : goods(shop_, vec2(q.x, y), par, sd, wq, gd); float cl = closedShop ? .25 : 1., on = lit * (closedShop ? .03 : 1.);   /* nobody leaves the light on in an empty shop */
        ins = mix(rm.rgb * (.05 + .28 * exp(-.55 * gT)), gg.rgb * .62, gg.a); emi = mix(rm.rgb * rm.a * mix(.24 * cl, .05 + 1.15 * on * (1. + .4 * (nearG - 1.)), uNight), gg.rgb * mix(.07, .03 + .5 * on, uNight), gg.a) * mix(vec3(1.), sTone, uNight);
#ifdef COAST_SHOPS
        if (!closedShop && !shutS && leaf != 2.) {
          vec3 tone = mix(vec3(1.13,.94,.78),vec3(.82,.98,1.08), g1);
          ins *= tone * (.82 + .39*g3);
          // A few window displays have a backlit panel, recessed behind the
          // glass. Fade between layouts slowly, independently for each bay.
          // Not in cafes, restaurants, bars, banks, schools, hostels, at the butcher's or the florist's. Only in the fixed pane beside the door,
          // whole, and never in two neighbouring bays (nb_: bay along the wall).
          bool trade_ = shop_ != 3 && shop_ != 4 && shop_ != 13 && shop_ != 14 && shop_ != 17 && shop_ != 22 && shop_ != 23 && shop_ != 26;
          float dw_ = rn < 2 || ri == 0 ? min(1.02, hw * .9) : 0., hp_ = hw - dw_ * .5, pw_ = min(.39, hp_ * .6), nb_ = floor((vEnd.x - q.x) / vG.x);
          if (trade_ && g2 > .42 && mod(nb_, 2.) < .5 && hw > .68) {
            vec2 panel = vec2(q.x + par.x*.27 - (h2 < .5 ? -.5 : .5) * dw_ - (g1-.5) * 1.6 * max(hp_ - pw_ - .12, 0.), y + par.y*.27 - 1.48);
            panel /= vec2(g3 > .5 ? pw_ : -pw_, .53);
            vec2 aa = clamp(wq*3.,vec2(.008),vec2(.4));
            vec2 edge = 1.-smoothstep(1.-aa,1.+aa,abs(panel));
            float mask = edge.x*edge.y;
            float fade = smoothstep(.16,.84,.5+.5*sin(uTime*.45+g3*70.));
            vec3 ink = g0 < .5 ? mix(vec3(.48,.12,.038),vec3(.02,.23,.26),fade) : mix(vec3(.05,.16,.07),vec3(.09,.07,.24),fade);
            float sun = 1.-smoothstep(.41-aa.x,.41+aa.x,length(panel*vec2(1.,1.36)-vec2(.3-.64*fade,.28)));
            float band = 1.-smoothstep(.26-aa.y,.26+aa.y,abs(panel.y+.59+.15*panel.x));
            vec3 poster = mix(ink,vec3(.9,.71,.39),max(sun,.56*band));
            ins = mix(ins, poster*.39, mask);
            emi = mix(emi, poster*mix(.18,.03+.63*on,uNight), mask);      // dark where the shop is dark at night
          }
        }
#endif
#ifdef FAC_LOW
        if (closedShop && dOn) { ins = mix(ins, dc.rgb * .6, dc.a); emi *= 1. - dc.a; }
#else
        if (!closedShop && leaf != 2. && g0 < (shop_ == 4 || shop_ == 18 || shop_ == 23 || shop_ == 8 || shop_ == 9 ? .5 : .13)) { float yb_ = H * (.4 + .5 * g1), bv_ = smoothstep(yb_ - wq.y, yb_ + wq.y, y + par.y * .07), gb_ = mix(.7 + .3 * fract(y / .05), .85, smoothstep(.15, .5, w.y / .05)); vec3 bc_ = (sl_.x < .4 ? vec3(.6, .57, .5) : sl_.x < .7 ? vec3(.42, .43, .43) : vec3(.55, .44, .29)) * gb_; ins = mix(ins, bc_ * .55, bv_); emi = mix(emi, bc_ * sTone * mix(.0, .22 * on, uNight), bv_); }
            emi *= mix(1., (.45 + .7 * g2) * (.45 + .8 * exp(-1.2 * length((q - vec2((h0 - .5) * hw, vO.y + H * .72)) / vec2(hw * 1.1, H * .6)))), uNight);
            if (closedShop && dOn) { ins = mix(ins, dc.rgb * .6, dc.a); emi *= 1. - dc.a; }
#endif
      } else {
        vec3 lc = mix(vec3(1.), lampC * 1.35, .55); float tv_ = fract(h1 * 7.3 + h2 * 3.1); ins = rm.rgb * (.03 + .24 * exp(-.6 * gT)) * mix(.3, 1.75, tv_ * tv_); emi = rm.rgb * rm.a * lc * 1.25;
        if (g3 < .72 && fill != 7) { // nets, drapes with a gap, a half-lowered inner blind
          float full = step(g3, .26), gap = full > .5 ? -1. : hw * (.25 + .5 * h1), fold = cloth(q2.x, y, h1, h2, w.x), ed = abs(q2.x) + .05 * sin(y * 2.1 + h2 * 9.) * y / H, cv = g3 > .56 ? step(H * (.35 + .5 * h1), y + par.y * .1) : ed < gap ? 0. : full > .5 ? .56 + .3 * fold : .97;
          vec3 cu = (g3 > .56 ? vec3(.52, .47, .38) : mix(vec3(.58, .56, .5), g2 > .7 ? .12 + .5 * hue(h2 * 5.) : vec3(.5, .4, .27), full > .5 ? 0. : .7 * g1) * (full > .5 ? .66 + .22 * fold : .42 + .56 * fold)) * (.8 + .2 * smoothstep(0., .5 * H, y)) * mix(.5, 1., smoothstep(0., .3, H - y - par.y * .12)) * mix(.62, 1., smoothstep(0., .16, hw - abs(q2.x)));
          cu *= .55 + .7 * fract(h2 * 9.7 + h0 * 5.3); ins = mix(ins, cu * .5, cv); emi = mix(emi, cu * (g3 > .56 ? vec3(.32, .26, .18) : vec3(1.)) * lampC * (.25 + .9 * exp(-2.2 * length((q - vec2((h0 - .5) * hw, vO.y + H * .62)) / vec2(hw * 1.6, H * .7)))), cv);
        } else if (dOn) { ins = mix(ins, dc.rgb * .5, dc.a); emi *= 1. - .8 * dc.a; }                     // pots on the inner sill
      }
      if (bl > .5 && !shop) { float g = fract(y / .045); ins = (ownBl && fill != 1 ? acc * (.8 + .4 * h2) : h2 < .5 ? vec3(.6, .58, .52) : h2 < .72 ? vec3(.55, .44, .28) : h2 < .86 ? vec3(.55, .29, .13) : vec3(.32, .36, .3)) * mix(.76 + .24 * g, .88, smoothstep(.15, .5, w.y / .045)); ins *= 1. - .5 * smoothstep(.04, 0., y - H * (1. - h1 * h1 * .95)); }
      ins = mix(ins, fr * .5, band(edge, bw, .025, wq.x) * .6);                                   // contact shadow of the frame
      em = bl > .5 ? (shop ? vec3(0.) : ins * vec3(.32, .26, .18) * lampC * lit * uNight * (.08 + .5 * h0 * h0) * nearG) : shop ? emi : emi * lit * uNight * (.1 + 1.35 * h0 * h0) * (.6 + 1.1 * fc_ * fc_) * nearG;
      if (stair && !shop) { float on = step(float((st_ >> 8) & 255u) / 255., .7); vec3 sc_ = (st_ & 1u) == 0u ? vec3(1., .8, .48) : vec3(.8, .84, .7); ins = mix(ins, vec3(.3, .31, .3), .55); em = sc_ * on * uNight * (.2 + .2 * smoothstep(H, 0., abs(y - H * .75))) * nearG * (bl > .5 ? .35 : 1.); }
      { // dust on the pane, more of it low down and in the corners; vinyl dots at eye height and a sale strip on some shop doors and panes
        float du = clamp(smoothstep(.4, .95, NZS(1.7, 2.3).r) * .6 + .7 * exp(-y * 3.) + .4 * exp(-edge * 14.), 0., 1.) * (closedShop ? 3. : shop ? .7 : 1.); if (bl < .5) { ins += du * vec3(.02, .019, .016); emi *= 1. - .2 * du; }
        if (shop && !closedShop && leaf == 2. && dOn) { ins = mix(ins, dc.rgb * .75, dc.a); em *= 1. - .85 * dc.a; }      // cards, wifi, no smoking, open
#ifdef FAC_LOW
        if (shop && !closedShop && leaf == 2. && h0 < .45) { float dt = 1. - smoothstep(.016, .02 + wq.x, length(vec2((fract(q.x / .1) - .5) * .1, abs(y - 1.27) - .25))); ins = mix(ins, vec3(.62), dt); em *= 1. - .85 * dt; }
#else
        if (shop && !closedShop && !shutS && leaf == 2. && h0 < .45) { float dt = 1. - smoothstep(.016, .02 + wq.x, length(vec2((fract(q.x / .1) - .5) * .1, abs(y - 1.27) - .25))); ins = mix(ins, vec3(.62), dt); em *= 1. - .85 * dt; }
#endif
        if (shop && !closedShop && leaf != 2. && dOn) { ins = mix(ins, dc.rgb * .7, dc.a); em *= 1. - .8 * dc.a; } }
      if (shop) f = max(f, kick); float fe = 1. - smoothstep(.0, .012 + wq.x, abs(edge - bw + .008)); c = mix(ins * (bl > .5 ? 1. : .8), fr * (1. - .28 * fe), f); glass = (1. - f) * (bl > .5 ? (fill == 6 ? .35 : .12) : shop ? .92 : 1.); em *= 1. - f; c = mix(c, fr * .42, side_); glass *= 1. - side_; em *= 1. - side_; n = mix(n, fn_ + wnx * .1, f); c *= mix(1., .8 + .28 * wpL, f); rough = mix(fill == 5 ? .22 : .04, .26 + .22 * wp.b, 1. - glass);
      if (kick > .5) { bool bar_ = shop_ == 3 || shop_ == 22 || shop_ == 26 || shop_ == 17; c = fr * (bar_ ? (.72 + .34 * smoothstep(.0, .02 + wq.x, min(abs(fract(q.x / .62) - .5) * .62 - .04, .37 - abs(y - .47)))) : .75 + .3 * smoothstep(.06, .075, abs(y - .2))); n = vec2(0.); }      // bars: a timber front with panels up to the sill
      if (nic > 0) { c = nic == 1 ? vec3(.2, .19, .175) * (.8 + .4 * nzF) : nic == 2 ? fr * .8 + .02 : vec3(.3); n = vec2(0.); rough = .7; glass = 0.; em = vec3(0.); }
      else if (shop && doorx < 1.1 && bl < .5) { // bar handle and the sheet with the opening hours
        float hd = band(doorx, .8, .014, wq.x) * cov1(y, .85, 1.45, wq.y); if (dHr) { c = dc.rgb; em *= .1; glass *= .3; } c = mix(c, vec3(.62), hd); em *= 1. - hd; glass *= 1. - hd; }
    }
    float ao = mix(.45, 1., smoothstep(0., .1 + D * .55, vO.z - q.y)) * mix(.55, 1., smoothstep(0., .05 + D * .45, hw - qx)) * mix(.8, 1., smoothstep(0., .12, q.y - vO.y)); if (glass < .5) c *= ao; else c *= mix(ao, 1., .5);
    float k = o * in_; alb = mix(mix(alb, rev, o), c, k); nxy = mix(mix(nxy, rn * 5., o), n, k); fRough = mix(mix(fRough, .85, o), rough, k); fGlass = glass * k; fEm = em * k; bool jh_ = in_ < .5; fQ = jh_ ? p + par * jb.z : q; fD = jh_ ? jb.z : D; fOpen = o; fHS = mix(fHS, 1., o);
    fAO *= 1. - o * (1. - in_) * (rn.y > .5 ? .3 * jz : rn.y < -.5 ? .4 + .35 * jz : .16 + .5 * jz);
    #ifndef FAC_LOW
    if (!closed && !walled && fill != 3 && fill != 4) fEm += (fill == 2 ? sTone : lampC) * (fill == 2 ? (shop_ == 0 ? 0. : (mun & 32) != 0 ? 1. : step(h3, shop_ == 3 || shop_ == 5 ? .97 : .74)) : step(h3, litP) * (.25 + .9 * h0 * h0)) * uNight * (rn.y > .5 ? .3 : .18) * jz * jz * o * (1. - in_) * rev;
    #endif
  }
}
if (uWet > .01) { // rain: dry under the eaves, dark runs further down, a splash zone above the pavement; wet plaster is darker and shines at a flat angle
  float wt = uWet * (1. - fGlass) * clamp(smoothstep(.3, 3.2, min(fTop, 30.)) * (.22 + .78 * smoothstep(.38, .72, NZS(4.3, 47.).b * .6 + NZS(9.1, 13.).r * .4)) + smoothstep(1.1, .1, vM.z + .4 * nzF), 0., 1.); if (fOpen > .5) wt *= .4;
  alb *= 1. - .36 * wt; fRough = mix(fRough, .34, wt * .75); nxy *= 1. - .3 * wt; }
fNw = normalize(fT * nxy.x + fB * nxy.y + fN); diffuseColor.rgb = max(alb, 0.);
`;
/** panes of one house differ: some mirror the sky clearly, some are dusty, dark or stand a little open. Hashes that are there anyway, no texture. Only for the higher levels: low and phones keep their text to the byte, so these lines are put in here and not behind an #ifdef */
const PANES = [['fSc = 1., fF0 = .1;', 'fSc = 1., fF0 = .1, fPane = 0.;'],
  ['if (r8(hh, 4) < .09) n.y += .09; }', 'if (r8(hh, 4) < .09) n.y += .09; } if (!shop && fill != 7) fPane = 1. + .65 * h2 + .35 * r8(pn, 16);'],
  ['  reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, sp_, smoothstep(0., .5, fGlass));', '  if (fPane > 0.) { float pk_ = fPane - 1.; sp_ = mix(sp_, vec3(dot(sp_, lw_)) * vec3(1.04, 1., .93), .1 + .65 * fract(pk_ * 5.7)) * (.45 + .7 * pk_); }\n  reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, sp_, smoothstep(0., .5, fGlass));']];
export const patchLights = src => src.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin
  .replaceAll(/get(Directional|Sun)LightInfo\([^;]*\);/g, s => `${s} directLight.color *= facadeSun(directLight.direction, pxW);`));

/** styles: the StyleTable of the city once all walls are in; without one (a stand-in to compile with) an empty table */
export function facadeMaterial(ctx, styles) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 }); mat.name = 'facade'; mat.defines = { ...mat.defines, DETAIL_RUST: '' }; if (ctx.quality.shadowSoft !== false) mat.defines.UJ_SOLID = ''; if (ctx.quality.name === 'low') mat.defines.FAC_LOW = ''; if (ctx.quality.phone) mat.defines.FAC_SMALL = '';
  if (ctx.quality.ao) mat.defines.COAST_SHOPS = 1;
  const U = { ...scanTex(ctx), tNz: { value: noiseTex() }, ...shopUniforms(ctx), tDec: { value: atlasTex(ctx, 'facade_decals') }, uNight: ctx.shared.uNight, uWet: ctx.shared.uWet, uTime: ctx.shared.uTime, uHour: { value: 12 }, tSt: { value: (styles ?? new StyleTable()).texture() } }; mat.styles = U.tSt; /* a set of tiles hands its own table to a used material */ mat.onBeforeRender = () => { U.uHour.value = ctx.mods.environment?.time ?? 12; };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_MAIN}`);
    s.fragmentShader = patchLights(s.fragmentShader).replace('#include <packing>', '').replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${FRAG_PARS}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined( RE_IndirectSpecular )
vec4 sr_ = vec4(0.);
float cw_ = 0.;
#ifdef UJ_LOC
cw_ = ujLocP.x * smoothstep(95., 35., length(vWp - ujProbe.xyz)) * smoothstep(.0, .5, fGlass);
#endif
if (fGlass > .01 && cw_ < .995) { // panes mirror the houses across the street wherever the ray stays below their eaves
  vec3 si_ = vec3(0.), am_ = irradiance; 
  #if NUM_DIR_LIGHTS > 0
  si_ = directionalLights[0].color * max(dot(inverseTransformDirection(directionalLights[0].direction, viewMatrix), -fN), 0.);
  #endif
  #if defined( USE_ENVMAP ) && defined( STANDARD )
  am_ += iblIrradiance;
  #endif
  sr_ = streetRefl(reflect(normalize(vWp - cameraPosition), fNw), si_, am_); radiance = mix(radiance, sr_.rgb, sr_.a * smoothstep(0., .5, fGlass));
}
#endif`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if defined( RE_IndirectSpecular )
if (fGlass > .01) { // Behind a pane there is a room, not a painted wall: skylight reaches it as grey light, the sun only in part. What the pane mirrors stays sharp, with hills or trees along the horizon where no house stands.
  vec3 lw_ = vec3(.3, .55, .15), ca_ = max(diffuseColor.rgb, vec3(.003)); float ey_ = dot(reflectedLight.indirectDiffuse / ca_, lw_), fr_ = clamp(dot(reflectedLight.indirectSpecular, lw_) / max(dot(radiance, lw_), 1e-3), 0., 1.);
  reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, ca_ * ey_ * vec3(1.05, 1., .9), fGlass); reflectedLight.directDiffuse *= 1. - .62 * fGlass;
  vec3 rr_ = reflect(normalize(vWp - cameraPosition), fNw), sp_ = reflectedLight.indirectSpecular; sp_ = mix(sp_, vec3(dot(sp_, lw_)), .4); if (vG.w < .5) sp_ *= mix(.32, 1., smoothstep(.03, .15, rr_.y)); sp_ = mix(sp_, sr_.rgb * fr_, sr_.a * .7);
${PANE_GLSL}
  #ifndef FAC_LOW
  sp_ = daylightPane(sp_,rr_.y,1.-uNight);
  reflectedLight.indirectDiffuse *= 1.-.31*fGlass*(1.-uNight);
  #endif
  reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, sp_, smoothstep(0., .5, fGlass));
}
reflectedLight.indirectDiffuse *= fAO; reflectedLight.indirectSpecular *= mix(fAO, 1., fGlass);
#endif`).replace('#include <map_fragment>', FRAG_MAIN).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(fNw, 0.)).xyz);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += fEm;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = mix(material.specularColor, vec3(fF0), fGlass); material.specularColorBlended = material.specularColor; material.roughness = mix(material.roughness, min(material.roughness, .12), fGlass);');
    if (ctx.quality.name !== 'low' && !ctx.quality.phone) for (const [a, b] of PANES) s.fragmentShader = s.fragmentShader.replace(a, () => b);
  };
  mat.customProgramCacheKey = () => `facade23${ctx.quality.name === 'low'}`; return mat;
}

const ROOF_PARS = /* glsl */`
varying vec3 vRt; varying vec2 vRuv; flat varying float vRk; uniform sampler2D tFlat, tMetal, tNoise, tNz; uniform sampler2DArray tBc, tBn; uniform float uWet; vec3 rN; float rR;
`;
const ROOF_MAIN = /* glsl */`
{ vec2 dx = dFdx(vRuv), dy = dFdy(vRuv); vec3 tint = vRt * vRt; vec3 n = texture2D(tNoise, vRuv / 13.).rgb; vec3 mN = vec3(0., 0., 1.); rR = .85;
  float far = smoothstep(.12, .5, max(length(dx), length(dy)));
  if (vRk < .5) { vec2 q = vec2(vRuv.x, -vRuv.y) / 3.5, qx = vec2(dx.x, -dx.y) / 3.5, qy = vec2(dy.x, -dy.y) / 3.5; vec4 z = textureGrad(tNz, vRuv / 27., dx / 27., dy / 27.), z2 = textureGrad(tNz, vRuv.yx / 5.3, dx.yx / 5.3, dy.yx / 5.3); float kk = z.g * 6., i0 = floor(kk);      // scanned clay tiles; copies are shifted by whole tiles so that the rows stay in line
    vec2 o1 = floor(fract(sin(i0 * vec2(12.3, 45.1)) * 43.7) * 14.) / 14., o2 = floor(fract(sin((i0 + 1.) * vec2(12.3, 45.1)) * 43.7) * 14.) / 14.; float b = smoothstep(.4, .6, fract(kk)); vec3 tc = mix(textureGrad(tBc, vec3(q + o1, 4.), qx, qy).rgb, textureGrad(tBc, vec3(q + o2, 4.), qx, qy).rgb, b), tn = mix(textureGrad(tBn, vec3(q + o1, 4.), qx, qy).rgb, textureGrad(tBn, vec3(q + o2, 4.), qx, qy).rgb, b);
    float l = tc.g * tc.g / .3, wm = tc.r * 2. - 1.; vec2 id = floor(vRuv / vec2(.25, .29)); float th = fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5), nr = 1. - smoothstep(.1, .3, max(length(dx), length(dy))); vec3 c = vec3(.47, .18, .085) * mix(1., l, .85) * vec3(1. + .5 * wm, 1. + .1 * wm, 1. - .3 * wm); c *= 1. + (th - .5) * .5 * nr; c = mix(c, vec3(.6, .23, .1) * l, step(.965, th) * nr);
    c = mix(c, vec3(dot(c, vec3(.4, .45, .15))) * vec3(1.3, 1., .76), .12 + .38 * smoothstep(.45, .8, z.r)); c = mix(c, vec3(.13, .125, .085) * l, .5 * smoothstep(.56, .8, z2.g * .6 + z.a * .45)); c *= mix(1., .6 + .55 * smoothstep(0., .5, tn.b), 1. - far * .6);
    { // every roof has its own age; here and there a patch was laid with other tiles
      float hh_ = fract(dot(vRt, vec3(37.1, 71.7, 13.3)) * 3.7), pt_ = fract(sin(dot(floor(vRuv / vec2(2.5, 2.03)), vec2(12.99, 78.23)) + hh_ * 60.) * 43758.5); float old_ = smoothstep(.15, .95, hh_) * .62 + .3 * smoothstep(.42, .7, z.r * .6 + z2.r * .4), gy_ = dot(c, vec3(.4, .45, .15)); c = mix(c, gy_ * mix(vec3(1.34, .97, .72), vec3(1.12, 1.02, .9), smoothstep(.3, .75, fract(hh_ * 5.7))), clamp(.3 + old_, 0., .9)); c *= mix(1., .62 + .5 * fract(hh_ * 9.1), .7); c = mix(c, gy_ * vec3(.86, .84, .76), .55 * smoothstep(.6, .72, z.b * .3 + z.a * .4 + z2.a * .35)); c *= pt_ > .955 ? vec3(1.24, 1.14, 1.05) : pt_ < .04 ? vec3(.7, .74, .78) : vec3(1.); c *= .84 + .3 * z.a; }
    diffuseColor.rgb = c * tint * 1.65 * (.9 + .22 * z2.r); mN = vec3((tn.xy * 2. - 1.) * vec2(1., 1.) * 1.3 * (1. - .7 * far), 1.); rR = .5 + .4 * tc.b; }
  else if (vRk < 1.5) { diffuseColor.rgb = textureGrad(tFlat, vRuv / 3.1, dx / 3.1, dy / 3.1).rgb * tint * 4.5 * (.5 + 1.9 * n.g); rR = .95; }
  else { float l = textureGrad(tMetal, vRuv / 3., dx / 3., dy / 3.).r / .145; diffuseColor.rgb = tint * mix(1., l, .8) * (.75 + 1. * n.g); float s = fract(vRuv.x / .3) - .5; float seen = 1. - smoothstep(.03, .12, max(length(dx), length(dy))); mN.x += seen * sign(s) * smoothstep(.38, .48, abs(s)) * .7;
    rR = .62;
#ifndef ROOF_LOW
    vec4 z = textureGrad(tNz, vRuv / 23., dx / 23., dy / 23.); float sh = fract(sin(dot(floor(vRuv / vec2(.9, 6.)), vec2(12.99, 78.23))) * 43758.5), ru = smoothstep(.55, .8, z.g * .55 + z.r * .3 + sh * .2), di = smoothstep(.35, .75, z.a * .6 + z.b * .4);      // rust in patches and on single sheets, dirt in between
    float gy = dot(diffuseColor.rgb, vec3(.3, .55, .15)); diffuseColor.rgb *= (.9 + .16 * sh) * (1. - .16 * di); diffuseColor.rgb = mix(diffuseColor.rgb, gy * vec3(1.05, .62, .4), .6 * ru); rR += .1 * (sh - .5) + .12 * di + .25 * ru;
#endif
    float a2 = rR * rR * rR * rR + .14 * (1. - seen); rR = min(.95, sqrt(sqrt(a2))); }
  diffuseColor.rgb *= 1. - .3 * uWet; rR = mix(rR, rR * .45, uWet); rN = normalize(mN); }
`;
export function roofMaterial(ctx) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }); mat.name = 'roof'; if (ctx.quality.name === 'low') mat.defines = { ...mat.defines, ROOF_LOW: '' };
  const U = { tBc: scanTex(ctx).tBc, tBn: scanTex(ctx).tBn, tFlat: { value: tex('concrete_diff.jpg', true) }, tMetal: { value: tex('roof_metal_diff.jpg', true) }, tNoise: { value: tex('plaster_worn_diff.jpg', true) }, tNz: { value: noiseTex() }, uWet: ctx.shared.uWet };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol; varying vec3 vRt; varying vec2 vRuv; flat varying float vRk; varying vec3 vRn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRt = aCol.rgb; vRk = floor(aCol.a * 4. + .5); vRuv = uv; vRn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRn;${ROOF_PARS}`).replace('#include <map_fragment>', ROOF_MAIN).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rR;')
      .replace('#include <normal_fragment_maps>', 'vec3 rn = normalize(vRn), rt = abs(rn.y) > .999 ? vec3(1., 0., 0.) : normalize(vec3(-rn.z, 0., rn.x)), rb = cross(rt, rn); normal = normalize((viewMatrix * vec4(rt * rN.x + rb * rN.y + rn * rN.z, 0.)).xyz);');
  };
  mat.customProgramCacheKey = () => `roof6${ctx.quality.name === 'low'}`; return mat;
}

/** Growing vertex buffers for one chunk. */
class Buf {
  constructor(spec) { this.spec = spec; this.n = 0; this.cap = 1024; this.idx = []; this.a = spec.map(([, T, k]) => new T(this.cap * k)); }
  need(k) { if (this.n + k <= this.cap) return; while (this.n + k > this.cap) this.cap *= 2; this.a = this.a.map((o, i) => { const b = new this.spec[i][1](this.cap * this.spec[i][2]); b.set(o); free(o); return b; }); }
  geometry() {
    const g = new THREE.BufferGeometry(); this.spec.forEach(([name, , k, norm], i) => g.setAttribute(name, new THREE.BufferAttribute(this.a[i].slice(0, this.n * k), k, norm)));
    g.setIndex(new THREE.BufferAttribute(this.n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
const F = Float32Array, B = Uint8Array, I = Int8Array;
const PTS = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0, 0]), OUT = [0, 0, 0];   // FacadeBuf.wall()
export const byte = c => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, c)) * 255)));
/** Wall style record; colours are linear [r,g,b]. */
export const style = (o = {}) => {
  const s = { g: [3, 64, 0], o: [0, 0, 0, 0], fill: 0, mun: 0, shut: 0, rust: 0, seed: 1, wear: 0.2, tex: 0, col: [0.6, 0.55, 0.45], trim: [0.7, 0.68, 0.62], sw: 0, acc: [0.1, 0.1, 0.1], depth: 0.18, ...o };
  s.b = [s.fill, s.mun, s.shut, s.rust, (s.seed >> 8) & 255, s.seed & 255, Math.round(s.wear * 255), s.tex | (s.fade ? 16 : 0) | (s.joint?.[0] ? 32 : 0) | (s.joint?.[1] ? 64 : 0) | (s.clean ? 128 : 0), ...s.col.map(byte), Math.round((s.eave ?? 0) * 255), ...s.trim.map(byte), Math.round(s.sw / 0.4 * 255), ...s.acc.map(byte), Math.round(s.depth / 1.5 * 255)]; return s;
};
/** Every wall style of the city once: 16 words = 4 texels RGBA32UI. 0-3 g, 4-7 o (floats), 8 fill mun shut rust, 9 seed wear tex, 10 colour + eave, 11 trim + sw, 12 accent + depth, 13 age (bytes). Plain numbers only, so a worker can hand it over */
export class StyleTable {
  constructor(from) { this.n = from?.n ?? 0; this._use(from?.u ?? new Uint32Array(4096 * 16)); let k = 8192; while (k < this.n * 2 + 2) k *= 2; this.h = new Int32Array(k).fill(-1); for (let i = 0; i < this.n; i++) this._in(i); }
  _use(u) { this.u = u; this.f = new Float32Array(u.buffer); this.c = new Uint8Array(u.buffer); }
  _hash(p) { const u = this.u; let h = 2166136261; for (let k = p; k < p + 14; k++) h = Math.imul(h ^ u[k], 16777619) ^ (h >>> 15); return (h ^ (h >>> 13)) >>> 0; }
  _in(i) { const h = this.h, m = h.length - 1; let k = this._hash(i * 16) & m; while (h[k] >= 0) k = (k + 1) & m; h[k] = i; }
  /** number of this style; a new one is added */
  id(s, age) {
    if ((this.n + 1) * 16 > this.u.length) { const u = new Uint32Array(this.u.length * 2); u.set(this.u); this._use(u); }
    const { f, c, u } = this, p = this.n * 16, b = s.b; f[p] = s.g[0]; f[p + 1] = s.g[1]; f[p + 2] = s.g[2]; f[p + 3] = s.g[3] ?? 0; for (let j = 0; j < 4; j++) f[p + 4 + j] = s.o[j]; for (let j = 0; j < 20; j++) c[p * 4 + 32 + j] = b[j]; for (let j = 0; j < 4; j++) c[p * 4 + 52 + j] = age ? age[j] : 0;
    const h = this.h, m = h.length - 1; let k = this._hash(p) & m;
    for (; h[k] >= 0; k = (k + 1) & m) { const q = h[k] * 16; let e = 0; while (e < 14 && u[q + e] === u[p + e]) e++; if (e === 14) return h[k]; }
    h[k] = this.n++; if (this.n * 2 > h.length) { this.h = new Int32Array(h.length * 2).fill(-1); for (let i = 0; i < this.n; i++) this._in(i); } return this.n - 1;
  }
  texture() {
    const rows = Math.max(1, Math.ceil(this.n / 256)), d = new Uint32Array(rows * 4096); d.set(this.u.subarray(0, this.n * 16)); const t = new THREE.DataTexture(d, 1024, rows, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
    t.internalFormat = 'RGBA32UI'; t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; t.name = 'wall styles'; return t;
  }
}
export class FacadeBuf extends Buf {
  constructor(styles, small = false) { super([['position', F, 3], ['normal', I, small ? 4 : 3, true], ['aUV', small ? Int16Array : F, 4], ['aSt', F, 1], ['aEnd', small ? Int16Array : F, 2]]); this.styles = styles; this.small = small; this.cur = null; }
  /** pts: 3 or 4 corners [x,y,z,u,v,gh], counter-clockwise from outside; n = unit normal */
  poly(pts, n, s, nb = 0) {
    const k = pts.length, v0 = this.n, [P, N, U, ST, EN] = (this.need(k), this.a), cur = this.cur, st = this.styles.id(s, cur?.age), sm = this.small, nk = sm ? 4 : 3, m = v => Math.max(-32768, Math.min(32767, Math.round(v * 128))), far = j => { if (!sm) return 0; let lo = Infinity, hi = -Infinity; for (const p of pts) { lo = Math.min(lo, p[j]); hi = Math.max(hi, p[j]); } return lo > -255 && hi < 255 ? 0 : Math.floor(lo / 100) * 100; }, du = far(3), dv = far(4), out = this.lean && pts.every(p => p[1] >= this.lean[0]) ? this.lean[1] : 0;      // lean: [height, metres]: what stands wholly above that height is drawn so far in front of the wall
    for (let i = 0; i < k; i++) {
      const p = pts[i], v = this.n++, a = v * 3, q = v * 4, l = out; P[a] = p[0] + n[0] * l; P[a + 1] = p[1]; P[a + 2] = p[2] + n[2] * l; N[v * nk] = n[0] * 127; N[v * nk + 1] = n[1] * 127; N[v * nk + 2] = n[2] * 127;
      if (sm) { U[q] = m(p[3] - du); U[q + 1] = m(p[4] - dv); U[q + 2] = m(p[5] ?? 9); U[q + 3] = m(nb); ST[v] = st; const e = cur && cur.L ? (p[0] - cur.ax) * cur.dx + (p[2] - cur.az) * cur.dz : 99; EN[v * 2] = m(e); EN[v * 2 + 1] = m(cur && cur.L ? cur.L - e : 99); continue; }
      U[q] = p[3]; U[q + 1] = p[4]; U[q + 2] = p[5] ?? 9; U[q + 3] = nb; ST[v] = st;
      const e = cur && cur.L ? (p[0] - cur.ax) * cur.dx + (p[2] - cur.az) * cur.dz : 99; EN[v * 2] = e; EN[v * 2 + 1] = cur && cur.L ? cur.L - e : 99;
    }
    for (let i = 2; i < k; i++) this.idx.push(v0, v0 + i - 1, v0 + i);
  }
  /** vertical wall piece along a->b (outside on the right), from ya/yb up to yt; u0..u1, v = y - yv */
  wall(ax, az, bx, bz, ya, yb, yt, u0, u1, yv, s, nb = 0, ga = -99, gb = ga) {
    // The corners are read at once in poly(): the same four lists serve every wall.
    const L = Math.hypot(bx - ax, bz - az) || 1; OUT[0] = (bz - az) / L; OUT[1] = 0; OUT[2] = -(bx - ax) / L; const [p, q, r, t] = PTS;
    p[0] = bx; p[1] = yb; p[2] = bz; p[3] = u1; p[4] = yb - yv; p[5] = yb - gb; q[0] = ax; q[1] = ya; q[2] = az; q[3] = u0; q[4] = ya - yv; q[5] = ya - ga;
    r[0] = ax; r[1] = yt; r[2] = az; r[3] = u0; r[4] = yt - yv; r[5] = yt - ga; t[0] = bx; t[1] = yt; t[2] = bz; t[3] = u1; t[4] = yt - yv; t[5] = yt - gb;
    this.poly(PTS, OUT, s, nb);
  }
  /** free quad / triangle, metric uv */
  flat(pts, s) {
    const [a, b, c] = pts, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; nx /= l; ny /= l; nz /= l;
    const h = Math.abs(ny) > 0.9; let tx = -nz, tz = nx; const q = Math.hypot(tx, tz) || 1; tx /= q; tz /= q;
    this.poly(pts.map(p => h ? [p[0], p[1], p[2], p[0], p[2]] : [p[0], p[1], p[2], p[0] * tx + p[2] * tz, p[1]]), [nx, ny, nz], s);
  }
  /** upright box centred on x,z with yaw axes (dx,dz) */
  box(x, y0, z, w, h, d, dx, dz, s, top = true) {
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + dx * a * w / 2 - dz * b * d / 2, z + dz * a * w / 2 + dx * b * d / 2]);
    for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; this.wall(a[0], a[1], b[0], b[1], y0, y0, y0 + h, 0, i % 2 ? d : w, y0, s); }
    if (top) this.flat([3, 2, 1, 0].map(i => [c[i][0], y0 + h, c[i][1]]), s);
  }
}
export class RoofBuf extends Buf {
  constructor() { super([['position', F, 3], ['normal', I, 3, true], ['uv', F, 2], ['aCol', B, 4, true]]); }
  poly(pts, n, col, kind) {
    const v0 = this.n, [P, N, U, C] = (this.need(pts.length), this.a), c = [byte(col[0]), byte(col[1]), byte(col[2]), Math.round(kind / 4 * 255)];
    for (const p of pts) { const v = this.n++, a = v * 3; P[a] = p[0]; P[a + 1] = p[1]; P[a + 2] = p[2]; N[a] = n[0] * 127; N[a + 1] = n[1] * 127; N[a + 2] = n[2] * 127; U[v * 2] = p[3]; U[v * 2 + 1] = p[4]; C.set(c, v * 4); }
    for (let i = 2; i < pts.length; i++) this.idx.push(v0, v0 + i - 1, v0 + i);
  }
}
