// Nevia's car: the "Kvarner" as a racing car, driven by a recorded run (arcade/ghost2.js). Painted, lit, on turning wheels, with a shadow; no collider.
// It hangs on the see-through shell of the ghost. The shell takes over (uS = 0) only where the two cars stand in each other, where she would hide the player's car, or right at the lens: see apart().
// Five draw calls: body, wheels, ground (shade and lamp light), glow of the lamps, sun shadow. No flame while she boosts.
import * as THREE from 'three';
import { LAMP, AX, WR } from './model/body.js'; import { DROP, RIM } from './model/geometry.js';
import { sharpStreet, canvasTex, letGo, shed } from './model/materials.js';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const TEAL = '#0c908a', INK = '#0b1923', PAPER = '#dcd8cd', OCHRE = '#bd811b' /* deep, as pigment under a lacquer */, WHITE = '#f1ece0' /* on the glass */, GOLD = '#eaa024' /* wheels, wing */, FONT = '"UJ Stencil",Bahnschrift,Impact,sans-serif';
const K = 240, TW = 1024, TH = 1376, Z0 = 2.13, Y1 = 1.45, X0 = 0.87, ROW = { r: 0, l: 316, top: 632, end: 1054 }; // pixels per metre; atlas: right flank, left flank, top, tail and nose
/** kinds of surface */ const TRIM = 0, PAINT = 1, LIGHT = 2, PANE = 3, SPOKE = 4, DISC = 5;

/** the livery. Only invented sponsors, the same as on the banners of the circuits. In pieces: phones paint one per frame */
function* pieces(g) {
  const at = (x, y, f) => { g.save(); g.translate(x, y); g.scale(K, K); f(); g.restore(); }, poly = (c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); };
  const text = (s, x, y, h, c, w = 9, lean = 0) => { g.save(); g.translate(x, y); g.transform(1, 0, -lean, 1, 0, 0); g.scale(0.01, 0.01); g.font = `${h * 100}px ${FONT}`; const m = g.measureText(s).width / 100; g.scale(Math.min(1, w / m), 1); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(s, 0, h * 4); g.restore(); };
  const roundel = (x, y, r) => { g.fillStyle = PAPER; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = r * 0.09; g.beginPath(); g.arc(x, y, r * 0.90, 0, 7); g.stroke(); text('7', x, y, r * 1.55, INK); };
  g.fillStyle = TEAL; g.fillRect(0, 0, TW, TH); yield;
  for (const right of [true, false]) { // flank: x = metres from the nose (right side: from the tail), y down from 1.45 m
    const X = u => right ? 2 * Z0 - u : u, P = ([u, y]) => [X(u), Y1 - y], band = (c, a, b) => poly(c, ...[[0, a[0]], [1.55, a[1]], [4.26, a[2]], [4.26, b[2]], [1.55, b[1]], [0, b[0]]].map(P));
    g.save(); g.beginPath(); g.rect(0, right ? ROW.r : ROW.l, TW, 313); g.clip(); at(0, right ? ROW.r : ROW.l, () => {
      band(INK, [0.46, 0.40, 0.70], [-1, -1, -1]); band(PAPER, [0.46, 0.40, 0.70], [0.52, 0.45, 0.80]); band(OCHRE, [0.54, 0.47, 0.83], [0.57, 0.495, 0.87]);
      poly(PAPER, ...[[3.10, 1.6], [3.34, 1.6], [2.86, 0.62], [2.62, 0.545]].map(P)); poly(INK, ...[[3.40, 1.6], [3.50, 1.6], [3.04, 0.66], [2.94, 0.63]].map(P)); // sash over the rear door and the pillar
      roundel(X(1.86), Y1 - 0.74, 0.205); text('NEVIA', X(3.42), Y1 - 0.86, 0.125, PAPER, 0.40, 0.12); text('KORZO', X(0.98), Y1 - 0.80, 0.105, PAPER, 0.42, 0.10); text('MORČIĆ', X(1.95), Y1 - 0.355, 0.115, PAPER, 0.85, 0.10); text('BURA', X(2.62), Y1 - 0.355, 0.10, OCHRE, 0.5, 0.10);
      // shut lines: real grooves are thinner than a pixel out here and would break into dots
      g.strokeStyle = 'rgba(4,14,18,0.72)'; g.lineWidth = 0.008; for (const L of [[[-0.76, 0.23], [-0.857, 0.40], [-0.88, 0.80], [-0.866, 0.936]], [[0.42, 0.95], [0.42, 0.24]], [[1.215, 1.03], [1.182, 0.827], [1.149, 0.775], [0.958, 0.627], [0.814, 0.384], [0.784, 0.23]], [[-0.76, 0.23], [0.784, 0.23]], [[1.40, 0.612], [2.13, 0.612]], [[-1.42, 0.605], [-2.13, 0.62]]]) { g.beginPath(); L.forEach(([z, y], i) => { const [x, q] = P([z + Z0, y]); i ? g.lineTo(x, q) : g.moveTo(x, q); }); g.stroke(); }
    }); g.restore(); yield; }
  g.save(); g.beginPath(); g.rect(0, ROW.top, TW, 418); g.clip(); at(0, ROW.top, () => { // top: x = metres from the nose, y = metres from the right edge
    const up = (x, y, f) => { g.save(); g.translate(x, y); g.rotate(-Math.PI / 2); f(); g.restore(); };
    for (const s of [-1, 1]) { const y = X0 + s * 0.30; g.fillStyle = PAPER; g.fillRect(0, y - 0.10, 4.26, 0.20); g.fillStyle = OCHRE; g.fillRect(0, y + s * 0.125 - 0.018, 4.26, 0.036); }
    up(2.72, X0, () => roundel(0, 0, 0.36)); up(0.72, X0, () => text('KORZO', 0, 0, 0.13, INK, 0.5)); up(3.42, X0, () => text('NEVIA', 0, 0, 0.17, INK, 1.0));
  }); g.restore(); yield;
  at(0, ROW.end, () => { // tail: x = metres from the left edge, y down from 1.45 m
    poly(INK, [0, Y1 - 0.70], [0.55, Y1 - 0.575], [1.25, Y1 - 0.575], [1.8, Y1 - 0.70], [1.8, 1.4], [0, 1.4]); g.fillStyle = WHITE; g.fillRect(0, Y1 - 1.345, 1.8, 0.163); text('NEVIA', 0.9, Y1 - 1.240, 0.108, INK, 0.70); /* below the wing as the chase camera sees it */
    text('KORZO', 0.555, Y1 - 0.955, 0.085, PAPER, 0.36, 0.1); text('LUKA', 1.245, Y1 - 0.955, 0.085, PAPER, 0.36, 0.1); g.fillStyle = PAPER; g.fillRect(0.64, Y1 - 0.807, 0.52, 0.11); text('RI 7-NEVIA', 0.90, Y1 - 0.752, 0.085, INK, 0.46); // the badge sits in the middle, the plate below it
    g.fillStyle = OCHRE; g.fillRect(0, Y1 - 0.60, 1.8, 0.022); text('MORČIĆ', 0.42, Y1 - 0.47, 0.085, PAPER, 0.44, 0.1); text('BURA', 1.38, Y1 - 0.47, 0.085, OCHRE, 0.44, 0.1);
    g.strokeStyle = 'rgba(4,14,18,0.72)'; g.lineWidth = 0.008; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0.9 + s * 0.61, Y1 - 0.62); g.lineTo(0.9 + s * 0.605, Y1 - 1.0); g.lineTo(0.9 + s * 0.525, 0); g.stroke(); }
  }); yield;
  at(440, ROW.end, () => { poly(INK, [0, Y1 - 0.46], [1.8, Y1 - 0.46], [1.8, 1.4], [0, 1.4]); g.fillStyle = OCHRE; g.fillRect(0, Y1 - 0.50, 1.8, 0.022); }); // nose
}
const drawLivery = g => { for (const _ of pieces(g)); };

/** parts of the car in one mesh; at this distance the coarse index lists of car.bin are enough */
class Soup {
  /** source(g) -> { p0, n0 }: shape without damage, if the car has it */ constructor(source = null) { this.source = source; this.p = []; this.n = []; this.c = []; this.m = []; this.i = []; this.v = 0; }
  /** f(i) -> [r, g, b linear, roughness, metal, kind, lamp]; bevel: normals of the panels instead of those of their narrow edges */
  add(...a) { for (const _ of this.adding(...a)); return this; }
  /** the same in pieces */ *adding(g, f, { matrix = null, bevel = false } = {}) {
    let P, N; const look = () => { const o0 = this.source?.(g); P = o0?.p0 ?? g.attributes.position.array; N = o0?.n0 ?? g.attributes.normal.array; }; look(); const id = g.attributes.aId?.array, I = g.userData.lite ?? g.index.array, map = new Int32Array(P.length / 3).fill(-1), nm = matrix ? new THREE.Matrix3().getNormalMatrix(matrix) : null, a = new THREE.Vector3();
    for (let k = 0; k < I.length; k++) {
      if (k % 1500 === 1499) { yield; look(); /* the car may have been dented meanwhile */ } const j = I[k]; let o = map[j]; if (o < 0) {
        o = map[j] = this.v++; a.fromArray(P, j * 3); if (matrix) a.applyMatrix4(matrix); this.p.push(a.x, a.y, a.z); a.fromArray(N, j * 3); if (matrix) a.applyMatrix3(nm).normalize();
        if (bevel && id[j] > 0.5) { const q = id[j] - 1; let x = (q % 1024) / 1023 * 2 - 1, y = Math.floor(q / 1024) / 1023 * 2 - 1; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const u = x; x = (1 - Math.abs(y)) * (u < 0 ? -1 : 1); y = (1 - Math.abs(u)) * (y < 0 ? -1 : 1); } a.set(x, y, z).normalize(); }
        this.n.push(a.x * 32767, a.y * 32767, a.z * 32767, 0); const [r, gr, b, ro, me, kind, lamp] = f(j); this.c.push(Math.sqrt(r) * 255, Math.sqrt(gr) * 255, Math.sqrt(b) * 255, 255); this.m.push(ro * 255, me * 255, kind, lamp);
      } this.i.push(o); }
  }
  *building() { const g = new THREE.BufferGeometry(), list = function* (T, a) { const o = new T(a.length), whole = T !== Float32Array; for (let i = 0; i < o.length; i++) { if (i % 16384 === 16383) yield; o[i] = whole ? Math.round(a[i]) : a[i]; } return o; };
    for (const [n, T, k, s, norm] of [['position', Float32Array, 'p', 3, false], ['normal', Int16Array, 'n', 4, true], ['aC', Uint8Array, 'c', 4, true], ['aM', Uint8Array, 'm', 4, true]]) { g.setAttribute(n, new THREE.BufferAttribute(yield* list(T, this[k]), s, norm)); this[k] = null; /* 7 MB of plain numbers */ yield; }
    g.setIndex(new THREE.BufferAttribute(yield* list(this.v > 65535 ? Uint32Array : Uint16Array, this.i), 1)); this.i = this.source = null; yield; g.computeBoundingSphere(); return g; }
}
/** colour and packed roughness / metalness of a trim part (see rm() in materials.js) */
const trimOf = g => { const c = g.attributes.color.array, id = g.attributes.aId.array, s = c instanceof Float32Array ? 1 : 1 / 65535; return i => [c[i * 4] * s, c[i * 4 + 1] * s, c[i * 4 + 2] * s, id[i] % 1, id[i] % 4 > 1.5 ? 1 : 0, TRIM, 0]; };

/** 1 = the painted car is drawn, 0 = the shell. A hard change: anything half solid is a pattern of dots where nothing smooths the picture (low). a = strength the ghost gives its shell, b = that strength before replay.js dims it, s = by the distances to player and lens */
/** a close chase must not blink: once faded she stays so for 2 s and comes back only after CLEAR seconds without a reason to fade; when she has just come, for 2 s a slight touch does not send her away */
export function settle(H, free, had, dt) { // H = { rest, clear, fresh }; free = apart(...) with was = 2 while H.fresh > 0
  if (had && !free) { H.rest = 2; H.clear = 0; H.fresh = 0; return false; } H.rest = Math.max(0, H.rest - dt); H.fresh = Math.max(0, H.fresh - dt); if (had) return true; H.clear = free ? H.clear + dt : 0;
  if (H.rest > 0 || H.clear < CLEAR) return false; H.fresh = 2; return true;
}
const CLEAR = 0.8;
/** metres from the lens to her body */
export const reach = (o, C) => { const a = o.h * Math.PI / 180, x = C.x - o.x, z = C.z - o.z; return Math.hypot(Math.max(0, Math.abs(x * Math.cos(a) + z * Math.sin(a)) - 0.9), Math.max(0, Math.abs(x * Math.sin(a) - z * Math.cos(a)) - 2.15), Math.max(0, C.y - o.y - 1.5)); };
/** Is she in the way of the lens? Then nothing of her is drawn, not even the shell. o = her pose, v = the player's state, C = the lens, was = she is painted now (two borders, so that she does not flicker between them) */
export function hides(o, v, C, was) {
  const a = o.h * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), side = (x, z) => x * c + z * s, long = (x, z) => x * s - z * c, px = side(v.pos.x - o.x, v.pos.z - o.z), pz = long(v.pos.x - o.x, v.pos.z - o.z), lx = side(C.x - o.x, C.z - o.z), lz = long(C.x - o.x, C.z - o.z), ly = C.y - o.y, py = v.pos.y - o.y;
  if (Math.hypot(Math.max(0, Math.abs(lx) - 0.9), Math.max(0, Math.abs(lz) - 2.15), Math.max(0, ly - 1.5)) < (was ? 0.9 : 1.3)) return true; // the lens is at her body
  const m = was ? 0 : 0.3; let t0 = 0, t1 = 1; for (const [l, p, e] of [[lx, px, 0.95 + m], [lz, pz, 2.15 + m]]) { const d = p - l; if (Math.abs(d) < 1e-6) { if (Math.abs(l) > e) return false; continue; } const u = (-e - l) / d, w = (e - l) / d; t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w)); }
  return t0 < t1 && ly + (py + 0.8 - ly) * t1 <= 1.45 + m; // she stands between the lens and the player's car, and the lens does not look over her roof
}
/** May the painted car be seen? Not where the two cars stand in each other, and not in the way of the lens. was = 1: she is painted now, 2: only just */
export function apart(o, v, C, was) {
  const a = o.h * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), q = (v.heading - o.h) * Math.PI / 180, S = Math.abs(Math.sin(q)), K = Math.abs(Math.cos(q)), x = v.pos.x - o.x, z = v.pos.z - o.z;
  return Math.max(Math.abs(x * c + z * s) - 0.95 - 0.95 * K - 2.15 * S, Math.abs(x * s - z * c) - 2.15 - 2.15 * K - 0.95 * S, Math.abs(v.pos.y - o.y) - 1.6) >= (was > 1 ? -0.30 : was ? 0.10 : 0.45) /* metres between the two outlines */ && !hides(o, v, C, was);
}
export const SOLID = `float rvShare( float a, float b, float s ){ return s * step( .3, a / max( b, 1e-4 ) ); }`;

export async function buildRival(ctx, G, U, S = null) {
  const HQ = !!ctx.quality.post, rest = () => S?.due ? S.rest() : undefined, group = new THREE.Group(), body = new THREE.Group(); group.name = 'nevijin auto'; body.position.y = -DROP; group.add(body);
  const ONE = ctx.quality.phone === true; /* phones: body and wheels share one program, the body is drawn as one instance; and she is built only when she first drives (late()), until then she is the shell */
  const livery = (draw = drawLivery) => { const m = canvasTex(TW, TH, draw, { lean: 0.4, live: true }); m.flipY = false; m.anisotropy = Math.min(8, ctx.quality.aniso ?? 4); return m; }, font = async () => !!(await globalThis.document?.fonts?.load?.(`40px "UJ Stencil"`, 'NEVIAČĆ7'))?.length, map = ONE ? null : livery(); if (map) font().then(f => { if (f) drawLivery(map.userData.g); letGo(map); map.needsUpdate = true; }).catch(() => {}); await rest(); // the letters of the game may arrive after the car
  const u = { uA: { value: 0 }, uB: { value: 1 }, uS: { value: 0 }, uL: { value: new THREE.Vector4() }, uSpin: { value: 0 }, tLiv: { value: map }, uSunW: U.uSunW, uEye: { value: new THREE.Vector3() }, uNight: U.uNight, uWet: U.uWet };
  const paint = wheels => { const NEAR = HQ && !wheels; /* the finish of the player's car, only up close */ const m = new (HQ ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ roughness: 1, metalness: 0, side: THREE.DoubleSide, ...(ONE ? {} : { blending: THREE.CustomBlending }), /* she stays in the solid pass and can still fade: at uS = 1 this is the same picture as without */ ...(HQ ? { clearcoat: 1, clearcoatRoughness: 0.03 } : {}) });
    m.onBeforeCompile = s => { Object.assign(s.uniforms, u); const V = (a, b) => { s.vertexShader = s.vertexShader.replace(a, `${a}\n${b}`); }, F = (a, b, keep = true) => { s.fragmentShader = s.fragmentShader.replace(a, () => keep ? `${a}\n${b}` : b); };
      V('#include <common>', 'attribute vec4 aC, aM; varying vec3 vL, vNo, vC; varying vec4 vM; uniform vec3 uSunW;'); V('#include <begin_vertex>', 'vL = position; vNo = normal; vC = aC.rgb * aC.rgb; vM = vec4( aM.xy, aM.zw * 255. );');
      s.vertexShader = s.vertexShader.replace('#include <shadowmap_vertex>', '#ifdef USE_SHADOWMAP\n worldPosition.xyz += uSunW * .07;\n#endif\n#include <shadowmap_vertex>'); // out of the hull that casts the shadow
      F('#include <common>', `uniform sampler2D tLiv; uniform float uA, uB, uS, uSpin, uNight, uWet; uniform vec4 uL; varying vec3 vL, vNo, vC; varying vec4 vM; float rCoat = 0.; ${SOLID}${NEAR ? `
        uniform vec3 uEye; float rNr = 0., rDY = 1.;
        float rBelly(){ float u = 0.795 + 0.052 * ( vL.z + 1.6 ) / 3.3 - vL.y, a = u / 0.045, b = ( u - 0.15 ) / 0.075, s = ( 0.32 * exp( -b * b ) - 0.10 * exp( -a * a ) - 0.12 * smoothstep( 0.24, 0.42, u ) ) * smoothstep( -0.002, 0.004, u ) * smoothstep( 0.55, 0.80, abs( vNo.x ) ); return s; } // the pressed shape of the doors: cBelly() in materials.js, the same body
        float rCabin( vec3 o, vec3 d ){ vec3 k = ( vec3( .66, 0., .35 ) + vec3( 0., 0., 1.25 ) * step( 0., d.z ) + vec3( 0., 0., .55 ) * step( d.z, 0. ) ) * sign( d ), q = ( k - o ) / ( d + sign( d ) * 1e-4 ); float e = min( max( q.x, 0. ), max( q.z, 0. ) ); vec3 p = o + d * e; // where the look leaves the cabin again: a window on the far side, or dark trim
          float w = smoothstep( .94, .98, p.y ) * ( 1. - smoothstep( 1.26, 1.31, p.y ) ); return w; }` : ''}
        float rvN( vec2 p ){ return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }
        vec3 livery( vec3 p, vec3 n, vec3 X, vec3 Y ){ vec3 a = abs( n ); vec2 q, x, y; // seen from the side, from above, from behind, from ahead
          if ( a.x > a.y && a.x > a.z ) { float s = n.x > 0. ? -1. : 1.; q = vec2( p.z * s + ${Z0}, ${Y1} - p.y ) * ${K}. + vec2( 0., n.x > 0. ? ${ROW.r}. : ${ROW.l}. ); x = vec2( X.z * s, X.y ); y = vec2( Y.z * s, Y.y ); }
          else if ( a.y > a.z && !( p.z > 1.55 && p.y < 1.25 ) ) { q = vec2( p.z + ${Z0}, ${X0} - p.x ) * ${K}. + vec2( 0., ${ROW.top}. ); x = X.zx; y = Y.zx; }
          else { q = vec2( ( n.z > 0. ? p.x : -p.x ) + .9, clamp( ${Y1} - p.y, .01, 1.29 ) ) * ${K}. + vec2( n.z > 0. ? 0. : 440., ${ROW.end}. ); x = X.xy; y = Y.xy; }
          const vec2 T = vec2( ${TW}., ${TH}. ); return textureGrad( tLiv, q / T, x * ${K}. / T, y * ${K}. / T ).rgb; }`);
      F('#include <color_fragment>', `${ONE ? '{ if ( rvShare( uA, uB, uS ) < .5 ) discard; }' : 'diffuseColor.a = rvShare( uA, uB, uS ); if ( diffuseColor.a < .01 ) discard;'} int kd = int( vM.z + .5 ); diffuseColor.rgb = vC;
        ${wheels || ONE ? `if ( kd >= ${SPOKE} ) { float k = rvN( gl_FragCoord.yx + 7. ); if ( kd == ${SPOKE} ? k < uSpin : k >= uSpin ) discard; if ( kd == ${DISC} ) { float r = length( vL.yz ) / ${RIM.toFixed(3)}; diffuseColor.rgb = vC * ( .20 + .55 * smoothstep( .062, .040, r ) + .16 * smoothstep( .13, .06, r ) + .62 * smoothstep( .172, .184, r ) ); } }` : ''}${!wheels || ONE ? `vec3 rX = dFdx( vL ), rY = dFdy( vL ); if ( kd == ${PAINT} ) { diffuseColor.rgb = vM.w > .5 ? vC : livery( vL, vNo, rX, rY ); rCoat = 1.; diffuseColor.rgb *= mix( .74, 1., smoothstep( .28, .98, vL.y ) ); /* darker towards the sills */ } else if ( kd == ${PANE} ) { rCoat = 1.; if ( vNo.z > .5 && vL.y > 1.182 && vL.y < 1.342 && abs( vL.x ) < .56 ) diffuseColor.rgb = livery( vL, vec3( 0., 0., 1. ), rX, rY ); }` : ''}
        diffuseColor.rgb *= 1. - .25 * uWet;${NEAR ? `
        rNr = 1. - smoothstep( 15., 24., vViewPosition.z ); rDY = max( abs( rX.y ) + abs( rY.y ), 1e-5 ); if ( rNr > 0. && kd == ${PAINT} ) { vec2 wF = vL.zy - vec2( -1.255, .305 ), wR = vL.zy - vec2( 1.255, .305 ); 
          float wB = wR.x > 0. ? wR.x : wF.x, film = max( smoothstep( 1.5, .5, wB ) * step( 0., wB ) * smoothstep( .62, .05, wF.y ), max( .8 * smoothstep( .50, .22, vL.y ), .6 * smoothstep( 1.70, 1.92, vL.z ) * smoothstep( .72, .34, vL.y ) ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( .150, .125, .096 ), vec3( .066, .058, .049 ), uWet ), ( .22 * film ) * rNr ); rCoat = 1. - .45 * clamp( film, 0., 1. ) * rNr; } // what the wheels have thrown up: sills, behind the wheels, tail` : ''}`);
      F('#include <roughnessmap_fragment>', 'float roughnessFactor = max( mix( vM.x, vM.x * .5, uWet * .7 ), .05 );', false); F('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.y;', false);
      F('#include <emissivemap_fragment>', wheels && !ONE ? '' : `if ( kd == ${LIGHT} ) { float hm = max( vC.r, max( vC.g, vC.b ) ); int l = int( vM.w + .5 ); totalEmissiveRadiance = vC / max( hm, .01 ) * ( l == ${LAMP.tail} ? uL.x : l == ${LAMP.brake} ? uL.y : l == ${LAMP.low} || l == ${LAMP.drl} ? uL.z : 0. ); }`);
      if (NEAR) F('#include <clearcoat_normal_fragment_begin>', `if ( rNr > 0. && kd == ${PAINT} ) { vec3 up = ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz * rBelly() * rNr; clearcoatNormal = normalize( clearcoatNormal + up ); normal = normalize( normal + .5 * up ); }`);
      if (HQ) { F('#include <lights_fragment_end>', sharpStreet(0.14), false); F('#include <lights_physical_fragment>', 'material.clearcoat *= rCoat;'); }
      F('#include <aomap_fragment>', `{ vec3 wN = ( vec4( normal, 0. ) * viewMatrix ).xyz, wR = ( vec4( reflect( -geometryViewDir, normal ), 0. ) * viewMatrix ).xyz; float below = smoothstep( .10, -.06, wR.y ), low = smoothstep( .9, .15, vL.y ), fr = 1. - clamp( dot( normal, geometryViewDir ), 0., 1. );
        reflectedLight.indirectDiffuse *= mix( 1., .62, low * smoothstep( .5, -.3, wN.y ) ); reflectedLight.indirectSpecular *= 1. - .5 * below; // the road under and beside the car is in its own shade
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3( 1., .86, .70 ) * uNight * ( .045 + .05 * fr * fr ) * ( 1. - .5 * abs( wN.y ) ); // light of the street from the side: she stays turquoise at night
        #ifdef USE_CLEARCOAT
        ${NEAR ? 'vec3 rC0 = clearcoatSpecularIndirect;' : ''}
        clearcoatSpecularIndirect *= ( 1. - .62 * below ) * mix( 1., 1.6, smoothstep( .2, .85, wR.y ) );
        { const vec3 L = vec3( .3, .55, .15 ); vec3 hu = diffuseColor.rgb / max( max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ), 1e-4 ); reflectedLight.indirectSpecular *= mix( vec3( 1. ), hu, .7 * rCoat ); reflectedLight.directSpecular *= mix( vec3( 1. ), hu, .6 * rCoat ); ${NEAR ? `if ( rNr < 1. || kd != ${PAINT} ) { ` : ''}clearcoatSpecularIndirect *= 1. + .8 * smoothstep( .12, .38, wN.y ) * ( 1. - smoothstep( .62, .86, wN.y ) ); float cS = dot( clearcoatSpecularIndirect, L ), cU = dot( reflectedLight.indirectDiffuse + reflectedLight.directDiffuse, L ); clearcoatSpecularIndirect *= mix( .45, 1.1, smoothstep( .05, .75, cS / ( cS + cU + 1e-4 ) ) );${NEAR ? ' }' : ''} } // see car-paint in materials.js
        ${NEAR ? `if ( rNr > 0. && kd == ${PAINT} ) { const vec3 L = vec3( .3, .55, .15 ); vec3 cR = ( vec4( reflect( -geometryViewDir, geometryClearcoatNormal ), 0. ) * viewMatrix ).xyz; float cY = ( vec4( geometryClearcoatNormal, 0. ) * viewMatrix ).y; // the mirror of car-paint: road, horizon and sky, the crease of the doors
          float gz = 1. - clamp( dot( geometryClearcoatNormal, geometryViewDir ), 0., 1. ); // weaker on the flanks than on the red car: the livery has to stay readable
          float tl = smoothstep( .45, .75, vNo.z ) * step( 1.5, vL.z ); vec3 c = rC0 * mix( .45, 1., smoothstep( -.10, .03, cR.y ) ) * ( 1. + 1.1 * smoothstep( .12, .38, cY ) * ( 1. - smoothstep( .62, .86, cY ) ) );
          float cS = dot( c, L ), cU = dot( reflectedLight.indirectDiffuse + reflectedLight.directDiffuse + reflectedLight.indirectSpecular, L ); c *= mix( mix( .34, .75, tl ), 1.15, smoothstep( .05, .75, cS / ( cS + cU + 1e-4 ) ) );
          float dF = smoothstep( .55, .80, abs( vNo.x ) ) * ( 1. - smoothstep( .95, 1., vL.y ) ), dC = vL.y - ( .795 + .052 * ( vL.z + 1.6 ) / 3.3 ), dB = 1. - smoothstep( -.006 - rDY, .002, dC ), dL = ( dC - .010 ) / max( .007, .8 * rDY );
          c *= mix( 1., 1.06 * ( 1. - .45 * gz * gz ), dF ) * ( 1. + dF * 2.2 * exp( -dL * dL ) * min( 1., .007 / rDY ) ) * mix( 1., 1.5, tl * smoothstep( .60, .68, vL.y ) );
          float dK = mix( 1., 1.12, dF * smoothstep( -.002, .008, dC ) ) * mix( 1., .62, dF * dB * mix( 1., .35, smoothstep( 0., -.30, dC ) ) ), tH = smoothstep( .06, .14, cR.y ); 
          dK *= mix( 1., mix( mix( .58, .85, smoothstep( 0., -.22, cR.y ) ), 1., tH ), tl ) * mix( 1., .72, gz ); c *= mix( 1., mix( .70, 1., tH ), tl ) * ( 1.12 + .28 * gz ); dK = mix( 1., dK, rNr );
          reflectedLight.directDiffuse *= dK; reflectedLight.indirectDiffuse *= dK; reflectedLight.indirectSpecular *= dK; clearcoatSpecularIndirect = mix( clearcoatSpecularIndirect, c, rNr ); }
        else if ( rNr > 0. && kd == ${PANE} && diffuseColor.b < .02 ) { float w = rCabin( vL, normalize( vL - uEye ) ); reflectedLight.indirectDiffuse += iblIrradiance * vec3( .92, 1., .98 ) * ( .003 + .026 * w ) * rNr; clearcoatSpecularIndirect *= mix( 1., .60, rNr ); } // tinted glass: a dark cabin, the windows of the far side and the seats against them` : ''}
        #else
        reflectedLight.indirectDiffuse += iblIrradiance * .32 * rCoat * ( .06 + .60 * fr * fr * fr ) * smoothstep( -.3, .3, wR.y ); // no lacquer in this shader: sky on panes and roof
        #endif
      }`); };
    m.customProgramCacheKey = () => `uj-rival5-${ONE ? 'one' : wheels}-${HQ}`; return m; };

  // ---------- body ----------
  let skin = null, wheels = null, coat = null; const make = async (rest, source = null, slow = false) => { const run = async it => { let s; while (!(s = it.next()).done) if (slow) await rest(); return s.value; };
  const b = new Soup(source), white = [1, 1, 1], plain = (rgb, ro, me = 0, kind = TRIM) => () => [...rgb, ro, me, kind, 0]; await run(b.adding(G.paint, plain(white, 0.40, 0.18, PAINT), { bevel: true })); await rest(); await run(b.adding(G.ext, trimOf(G.ext))); await rest();
  { const f = trimOf(G.lamp), id = G.lamp.attributes.aId.array; await run(b.adding(G.lamp, i => { const q = f(i); return [q[0], q[1], q[2], 0.16, 0.5, LIGHT, Math.round(id[i])]; })); } for (const g of [G.glass, G.screen]) await run(b.adding(g, plain([0.004, 0.006, 0.008], 0.06, 0, PANE))); await rest();
  { const at = (x, y, z, rx = 0) => new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z), ink = lin('#14181b'), box = (w, h, l, m, c, ro = 0.35) => b.add(new THREE.BoxGeometry(w, h, l), plain(c, ro), { matrix: m }); // wing on two struts and on end plates that reach down to the body, lip under the nose
    box(1.15, 0.022, 0.24, at(0, 1.480, 1.655, 0.14), ink); box(1.15, 0.016, 0.06, at(0, 1.511, 1.773, 0.50), lin(GOLD)); for (const s of [-1, 1]) { b.add(new THREE.BoxGeometry(0.020, 0.27, 0.30), () => [...lin(TEAL), 0.40, 0.18, PAINT, 1], { matrix: at(s * 0.575, 1.400, 1.655) }); box(0.016, 0.15, 0.13, at(s * 0.30, 1.425, 1.600, -0.25), ink); } box(1.46, 0.018, 0.16, at(0, 0.222, -1.94), ink); }
  skin = paint(false); const bg = await run(b.building()), car = ONE ? new THREE.InstancedMesh(bg, skin, 1) : new THREE.Mesh(bg, skin); if (ONE) car.setMatrixAt(0, new THREE.Matrix4()); if (HQ) car.onBeforeRender = (r, s, cam) => { u.uEye.value.setFromMatrixPosition(cam.matrixWorld); car.worldToLocal(u.uEye.value); }; car.name = 'nevija: karoserija'; car.receiveShadow = true; body.add(coat = car); await rest();

  // ---------- wheels: spokes while they turn slowly, a disc of their mean colour when they blur ----------
  const w = new Soup(source), gold = lin(GOLD); await run(w.adding(G.tyre, plain([0.016, 0.016, 0.017], 0.82))); if (HQ) await run(w.adding(G.rim, trimOf(G.rim))); await run(w.adding(G.spokes, plain(gold, 0.34, 0.35, SPOKE))); w.add(new THREE.CircleGeometry(0.196 * RIM, 32).rotateY(Math.PI / 2), plain(gold, 0.42, 0.25, DISC), { matrix: new THREE.Matrix4().makeTranslation(0.052, 0, 0) }); w.add(new THREE.CircleGeometry(0.200 * RIM, 24).rotateY(Math.PI / 2), plain([0.006, 0.006, 0.007], 0.9), { matrix: new THREE.Matrix4().makeTranslation(-0.02, 0, 0) });
  const wg = await run(w.building()), ws = new THREE.InstancedMesh(wg, ONE ? skin : paint(true), 4); wheels = ws; wheels.name = 'nevija: kotači'; wheels.receiveShadow = true; wheels.frustumCulled = false; wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(wheels); await rest();
  }; if (!ONE) await make(rest);

  // ---------- on the road: shade under the body and at the tyres, light of the lamps at night. Every point is put at the height of the road ----------
  const NX = 2, NZ = 9, ground = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 11, NX, NZ).rotateX(-Math.PI / 2).translate(0, 0, -0.7), new THREE.ShaderMaterial({ uniforms: { uG: { value: new THREE.Vector3() } }, transparent: true, depthWrite: false, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vQ; attribute vec2 aQ; void main(){ vQ = aQ; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
    fragmentShader: `uniform vec3 uG; varying vec2 vQ; void main(){ vec2 a = abs( vQ ); float d = length( max( a - vec2( .62, 1.72 ), 0. ) ), e = 1. - smoothstep( 0., .60, d ); vec2 w = max( abs( a - vec2( .74, ${AX} ) ) - vec2( .075, .055 ), 0. ); float t = max( 0., 1. - length( w ) / .13 ), n = max( 0., 1. - length( w * vec2( 1., .7 ) ) / .34 );
      float s = min( .9, 1. - ( 1. - .62 * e * sqrt( e ) ) * ( 1. - .8 * t * t ) * ( 1. - .32 * n * n ) ) * uG.x; vec3 c = vec3( 0. ); float edge = smoothstep( 1.7, 1.1, a.x );
      if ( vQ.y > 1.8 ) { float z = vQ.y - 1.95, k = 0.; for ( int i = 0; i < 2; i ++ ) { float x = vQ.x - ( i > 0 ? .66 : -.66 ), q = x * x * .8 + z * z + .62; k += .384 * ( .55 + .45 * clamp( z * 1.6, 0., 1. ) ) / ( q * q ); } c += vec3( 1., .09, .06 ) * k * uG.y * smoothstep( 1.8, 2.8, vQ.y ) * smoothstep( 4.7, 3.2, vQ.y ) * edge; }
      if ( vQ.y < -2. ) c += vec3( 1., .93, .80 ) * uG.z * smoothstep( -2., -3.4, vQ.y ) * smoothstep( -6.1, -4.2, vQ.y ) * edge;
      gl_FragColor = vec4( c, s );\n#include <colorspace_fragment>\n}` })); ground.name = 'nevija: sjena na cesti'; ground.renderOrder = 1; ground.frustumCulled = false;
  { const P = ground.geometry.attributes.position, q = new Float32Array(P.count * 2); for (let i = 0; i < P.count; i++) { q[i * 2] = P.getX(i); q[i * 2 + 1] = P.getZ(i); } ground.geometry.setAttribute('aQ', new THREE.BufferAttribute(q, 2)); P.setUsage(THREE.DynamicDrawUsage); } group.add(ground);

  // ---------- glow of the lamps ----------
  const Q = [[-0.64, 0.86, 2.06, 0.34, 0], [0.64, 0.86, 2.06, 0.34, 0], [-0.62, 0.68, -2.10, 0.42, 1], [0.62, 0.68, -2.10, 0.42, 1], /* third brake lamp under the edge of the roof, dark unless she brakes */ [0, 1.325, 1.77, 0.26, 2]], hg = new THREE.InstancedBufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); hg.setIndex([0, 1, 2, 0, 2, 3]); hg.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(Q.flatMap(q => q.slice(0, 4))), 4)); hg.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(Q.map(q => q[4])), 1)); hg.instanceCount = Q.length;
  const glow = new THREE.Mesh(hg, new THREE.ShaderMaterial({ uniforms: { uH: { value: new THREE.Vector3() }, uPx: U.uPx }, transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: 'attribute vec4 aP; attribute float aT; uniform vec3 uH; uniform float uPx; varying vec2 vQ; varying vec3 vC; void main(){ vQ = position.xy; vec4 p = modelViewMatrix * vec4( aP.xyz, 1. ); vec3 z = normalize( ( modelViewMatrix * vec4( 0., 0., aT > .5 && aT < 1.5 ? -1. : 1., 0. ) ).xyz ); float f = smoothstep( .1, .8, dot( z, normalize( -p.xyz ) ) ); vC = ( aT < .5 ? vec3( 1., .07, .04 ) * uH.x : aT > 1.5 ? vec3( 1., .07, .04 ) * uH.z : vec3( 1., .93, .80 ) * uH.y ) * f; float n = mix( .5, 1., smoothstep( 4., 14., length( p.xyz ) ) ), r = aP.w * n, w = max( r, 2.0 * uPx * length( p.xyz ) ), e = r / w; vC *= e * e * n; /* near the lens the lamp itself is there to be seen: a smaller, weaker glow */ /* never smaller than two pixels, or the lamps blink from far away: the same light on more pixels */ p.xy += position.xy * w; p.xyz *= 1. - .12 / max( length( p.xyz ), 1. ); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec2 vQ; varying vec3 vC; void main(){ float d = dot( vQ, vQ ); if ( d > 1. ) discard; float s = 1. - d; s *= s; gl_FragColor = vec4( vC * s * s, 0. );\n#include <colorspace_fragment>\n}' })); glow.name = 'nevija: sjaj'; glow.renderOrder = 6; glow.frustumCulled = false; body.add(glow);

  // ---------- sun shadow: the coarse hull, only in the finest box (the wider ones are drawn too seldom for a moving car) and in no picture of its own ----------
  const hull = new THREE.Mesh(G.hull, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); hull.name = 'sjena'; hull.castShadow = true; hull.layers.mask = 1 << 20; body.add(hull);

  group.visible = false; ctx.scene.add(group);
  const P = new THREE.Vector3(), R = new THREE.Quaternion(), q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4(), hit = {}, sm = { yaw: 0, slip: 0, v: 0, acc: 0, brake: 0 }; let was = null, spin = 0, want = false, fade = 0, clock = 0, veil = 1, far = 1; let seen = 0; const H = { rest: 0, clear: 0, fresh: 0 };
  const pose = steer => { if (!wheels) return; for (let i = 0; i < 4; i++) { const left = i % 2 === 0; P.set(left ? -0.74 : 0.74, WR, i < 2 ? -AX : AX); R.setFromAxisAngle(Y, -(i < 2 ? steer : 0) + (left ? Math.PI : 0)); R.multiply(q.setFromAxisAngle(X, left ? spin : -spin)); wheels.setMatrixAt(i, M.compose(P, R, one)); } wheels.instanceMatrix.needsUpdate = true; }; pose(0);
  // phones: 0 not built, 1 on the way, 2 waits for its programs, 3 there
  let state = ONE ? 0 : 3, since = 0; if (ONE) group.remove(body, ground); let t0 = 0; const frame = () => new Promise(r => { let done = false; const go = () => { if (done) return; done = true; t0 = performance.now(); r(); }; requestAnimationFrame(() => setTimeout(go, 0)); setTimeout(go, 400); /* no pictures while the page is hidden */ }), /** the next piece in the same picture only while there is time */ pace = () => performance.now() - t0 < 6 ? undefined : frame(), sent = () => { const W = ctx.warm, P = ctx.renderer.properties; return !W?.on || performance.now() - since > 6000 || [skin, ground.material, glow.material].every(m => P.get(m).currentProgram?.ujOk); };
  const late = async () => { state = 1; try { await font().catch(() => {}); const m = livery(() => {}); for (const _ of pieces(m.userData.g)) await frame(); await frame(); letGo(m); ctx.renderer.initTexture(m); u.tLiv.value = m; await frame(); await make(pace, api.source, true); await frame(); pose(0); if (ctx.quality.phone === true) { shed(body, [G.hull]); shed(wheels); } group.add(body, ground); group.visible = true; ctx.warm?.add(group); group.visible = false; since = performance.now(); state = 2; } catch (e) { console.warn('[nevia] stays the shell:', e); } };
  if (ONE) ctx.events?.on?.('race', e => { if (state === 0 && (e?.phase === 'grid' || e?.phase === 'count') && ctx.mods.arcade?.cars?.nevia?.track) late(); }); // begun at the start line, not when she first drives off (update)
  const api = { group, uniforms: u, /** car.js: g -> shape without damage */ source: null, /** is the painted car there? */ get ready() { return state === 3; }, /** share of the shell that may be seen: 0 while she is in the way of the lens or close to it, where only a line of her rim would be left in the picture (arcade/ghost2.js) */ get shell() { return veil * far; }, /** the poses jumped or another run begins */ reset() { was = null; },
    /** o = pose of the run (Track.at), t = its clock, d = metres to the player, brake / boost = flags. Says how much of the painted car is drawn (uS), a quarter of a second from one to the other; her shade and her shadow hang on it. The caller has set uA and uB */
    update(o, t, d, brake, boost, free) {
      { const v8 = ctx.mods.vehicle?.state, now = performance.now(), hid = !free && !!v8 && hides(o, v8, ctx.camera.position, want), k = Math.min(0.05, Math.max(0, (now - seen) / 1000)) / 0.25; seen = now; far = clamp((reach(o, ctx.camera.position) - 4) / 2.5); veil = hid && want ? 0 : clamp(veil + (hid ? -k : H.rest > 0 && veil < 1 && v8 && apart(o, v8, ctx.camera.position, 0) ? 0 : k)); } // after she has faded for the lens the shell does not come first: she comes back painted
      if (state < 3) { if (state === 0) late(); if (state === 2 && sent()) state = 3; else { u.uS.value = 0; group.visible = false; return; } }
      const dt = was ? t - was.t : 0, jump = !was || dt < 0 || dt > 0.5, still = !(t > 0) /* on the grid nobody chases anybody: no hold time, or a lens that has not arrived yet would keep her away */, v9 = ctx.mods.vehicle?.state, now = performance.now(), real = Math.min(0.05, Math.max(0, (now - clock) / 1000)); clock = now; const had = want;
      want = free /* replay, photo mode (arcade/ghost2.js) */ || !v9 || apart(o, v9, ctx.camera.position, jump || still ? 1 : had ? (H.fresh > 0 ? 2 : 1) : 0); if (jump || free || still) H.rest = H.clear = H.fresh = 0; else want = settle(H, want, had, dt > 0 ? dt : real); fade = jump || free || ONE /* phones simply switch */ ? +want : clamp(fade + (want ? 1 : -1) * (dt > 0 ? dt : real) / 0.25); u.uS.value = fade * fade * (3 - 2 * fade); group.visible = fade > 0; if (coat && wheels) coat.renderOrder = wheels.renderOrder = fade > 0 && fade < 1 ? 9 : 0; /* while she fades she comes after the roads (5 to 8, streets/materials.js), or the bright sky shines through her; solid she comes first and hides the road under her */ if (jump) { was = { t, x: o.x, z: o.z, h: o.h }; if (dt) return; }
      const a = o.h * Math.PI / 180, sn = Math.sin(a), cs = Math.cos(a), ex = 1 / Math.max(0.2, ctx.renderer.toneMappingExposure || 1), night = U.uNight.value;
      if (dt > 1e-4) { const dx = o.x - was.x, dz = o.z - was.z, f = dx * sn - dz * cs, r = dx * cs + dz * sn, k = 1 - Math.exp(-dt * 9), v = f / dt; if (Math.hypot(dx, dz) < 4) { spin = (spin + f / WR) % (Math.PI * 200); sm.yaw += ((o.h - was.h) * Math.PI / 180 / dt - sm.yaw) * k; sm.slip += ((Math.abs(f) > 0.02 ? Math.atan2(r, Math.abs(f)) : 0) - sm.slip) * k; sm.acc += (clamp((v - sm.v) / dt / 9.81, -1, 1) - sm.acc) * k * 0.5; sm.v = v; } was.t = t; was.x = o.x; was.z = o.z; was.h = o.h; }
      const steer = clamp(2 * AX * sm.yaw / Math.max(4, Math.abs(sm.v)) + sm.slip * 0.85, -0.55, 0.55), g = clamp(sm.yaw * sm.v / 9.81, -1.2, 1.2); pose(steer); body.rotation.set(sm.acc * 0.022, 0, g * 0.045); u.uSpin.value = clamp((Math.abs(sm.v) - 5) / 8); sm.brake += ((brake ? 1 : 0) - sm.brake) * (dt > 0 ? 1 - Math.exp(-dt * 25) : 1);
      const share = u.uS.value; u.uL.value.set(0.42 * ex, (0.15 + 3.2 * sm.brake) * ex, (2.2 + 4 * night) * ex, 0); glow.material.uniforms.uH.value.set((0.05 * night + (0.55 + 0.20 * night) * sm.brake) * ex, (0.05 + 0.40 * night) * ex, 0.65 * sm.brake * ex).multiplyScalar(share); hull.castShadow = share > 0.5; hull.layers.mask = 1 << 20;
      // the road under her
      const A = ground.geometry.attributes.position, B = ground.geometry.attributes.aQ, air = ctx.ground.sample(o.x, o.z, o.y + 0.35, hit), up = clamp((o.y - (air.y ?? o.y) - 0.05) / 0.6); ground.visible = share > 0.01 && d < 110 && !air.water; if (!ground.visible) return;
      const near = d < 60, S1 = Math.sin(o.pitch), C1 = Math.cos(o.pitch); for (let i = 0; i < A.count; i++) { const x = B.getX(i), z = B.getY(i); let y = 0; if (near) { const wx = o.x + x * cs - z * sn, wz = o.z + x * sn + z * cs; ctx.ground.sample(wx, wz, o.y + 0.35 - z * S1, hit); y = hit.y - (o.y - z * S1); if (hit.water || !(Math.abs(y) < 1.2)) y = 0; } A.setXYZ(i, x, y * C1 + 0.016, z + y * S1); } A.needsUpdate = true;
      ground.material.uniforms.uG.value.set((1 - 0.25 * night) * (1 - 0.6 * up), night * ex * (0.035 + 0.085 * sm.brake) * (1 - 0.45 * U.uWet.value), night * ex * 0.035).multiplyScalar(share * clamp((110 - d) / 30));
    } };
  return api;
}
