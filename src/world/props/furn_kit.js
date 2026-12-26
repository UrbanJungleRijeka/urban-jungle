// Finer toolbox for things you stand next to: bevelled boxes, smooth tubes, lofts, cut-out plates, and a paint material with real weathering.
import * as THREE from 'three';
import { Geo, paintMaterial } from './kit.js';

/** surface kinds, stored as tenths in aMat.w next to the kit's own flag */
export const KIND = { paint: 0, wood: 1, wicker: 2, cloth: 3, stone: 4, clean: 5, pole: 6 };
const V = (a, b, c) => new THREE.Vector3(a, b, c);
export class FG extends Geo {
  /** colour, roughness, metalness, glow, flag (0 plain, 1 tinted, 2 atlas offset), kind */
  m(c, r = 0.6, m = 0, k = 'paint', f = 0, g = 0) { return this.mat(c, r, m, g, f + KIND[k] * 0.1); }
  _raw(p, n, idx, M = null) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); const u = new Float32Array(p.length / 3 * 2); for (let i = 0; i < u.length; i += 2) { u[i] = 0.4; u[i + 1] = 0.5; } g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setIndex(idx); return this.add(g, M ?? new THREE.Matrix4()); }
  /** box with chamfered, softly shaded edges (44 triangles). y = bottom */
  bev(x, y, z, w, h, d, r = 0.008, ry = 0, rx = 0, rz = 0) {
    r = Math.min(r, w * 0.45, h * 0.45, d * 0.45); const H = [w / 2, h / 2, d / 2], p = [], n = [], idx = [], id = (sx, sy, sz, a) => ((sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 4 : 0)) * 3 + a;
    for (let c = 0; c < 8; c++) { const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1]; for (let a = 0; a < 3; a++) { for (let k = 0; k < 3; k++) p.push(s[k] * (H[k] - (k === a ? 0 : r))); for (let k = 0; k < 3; k++) n.push(k === a ? s[k] : 0); } }
    const tri = (a, b, c) => { const P = i => V(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]), A = P(a), N = P(b).sub(A).cross(P(c).sub(A)), O = A.add(P(b)).add(P(c)); if (N.dot(O) < 0) idx.push(a, c, b); else idx.push(a, b, c); }, quad = (a, b, c, e) => { tri(a, b, c); tri(a, c, e); };
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const S = [0, 0, 0]; S[a] = s; S[(a + 1) % 3] = u; S[(a + 2) % 3] = v; return id(...S, a); }); quad(...q); }
    for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (const u of [-1, 1]) for (const v of [-1, 1]) { const S = t => { const q = [0, 0, 0]; q[a] = t; q[b] = u; q[c] = v; return q; }; quad(id(...S(-1), b), id(...S(1), b), id(...S(1), c), id(...S(-1), c)); } }
    for (let c = 0; c < 8; c++) tri(c * 3, c * 3 + 1, c * 3 + 2);
    return this._raw(p, n, idx, this.at(x, y + h / 2, z, 1, 1, 1, rx, ry, rz).clone());
  }
  /** round tube along points, smooth at the bends; r may be a function of 0..1 */
  tube(pts, r, seg = 7, { closed = false, caps = true } = {}) {
    const N = pts.length, P = pts.map(q => V(...q)), p = [], n = [], idx = [], T = V(), X = V(), Y = V(), last = V(); const R = typeof r === 'function' ? r : () => r;
    for (let i = 0; i < N; i++) {
      const a = P[closed ? (i + N - 1) % N : Math.max(0, i - 1)], b = P[closed ? (i + 1) % N : Math.min(N - 1, i + 1)]; T.subVectors(b, a).normalize();
      if (!i) { X.set(0, 1, 0).cross(T); if (X.lengthSq() < 0.02) X.set(1, 0, 0).cross(T).negate(); X.normalize(); } else X.copy(last).addScaledVector(T, -last.dot(T)).normalize(); last.copy(X); Y.crossVectors(T, X); const k = R(i / (N - 1));
      for (let j = 0; j < seg; j++) { const A = j / seg * 6.28318, c = Math.cos(A), s = Math.sin(A), nx = X.x * c + Y.x * s, ny = X.y * c + Y.y * s, nz = X.z * c + Y.z * s; p.push(P[i].x + nx * k, P[i].y + ny * k, P[i].z + nz * k); n.push(nx, ny, nz); }
    }
    for (let i = 0; i < (closed ? N : N - 1); i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = ((i + 1) % N) * seg + j, d = ((i + 1) % N) * seg + (j + 1) % seg; idx.push(a, b, d, a, d, c); }
    if (caps && !closed) for (const [i, s] of [[0, -1], [N - 1, 1]]) { const o = p.length / 3; T.subVectors(P[Math.min(N - 1, i + 1)], P[Math.max(0, i - 1)]).normalize().multiplyScalar(s); for (let j = 0; j < seg; j++) { const q = (i * seg + j) * 3; p.push(p[q], p[q + 1], p[q + 2]); n.push(T.x, T.y, T.z); } for (let j = 1; j < seg - 1; j++) idx.push(o, o + (s > 0 ? j : j + 1), o + (s > 0 ? j + 1 : j)); }
    this.r = typeof r === 'number' && r < 0.09 ? r : 0; this._raw(p, n, idx); this.r = 0; return this;
  }
  /** skin over rows of points (all rows equally long); smooth normals, open or closed across. flip turns it inside out */
  skin(rows, { wrap = true, flip = false, both = 0, capA = false, capB = false } = {}) {
    const N = rows.length, S = rows[0].length, p = rows.flat(2), n = new Float64Array(p.length), idx = [];
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < (wrap ? S : S - 1); j++) { const a = i * S + j, b = i * S + (j + 1) % S, c = a + S, d = b + S; if (flip) idx.push(a, d, b, a, c, d); else idx.push(a, b, d, a, d, c); }
    const A = V(), B = V(), C = V(); for (let q = 0; q < idx.length; q += 3) { const [i, j, k] = [idx[q] * 3, idx[q + 1] * 3, idx[q + 2] * 3]; A.set(p[i], p[i + 1], p[i + 2]); B.set(p[j], p[j + 1], p[j + 2]).sub(A); C.set(p[k], p[k + 1], p[k + 2]).sub(A); B.cross(C); for (const o of [i, j, k]) { n[o] += B.x; n[o + 1] += B.y; n[o + 2] += B.z; } }
    for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
    this._raw(p, Array.from(n), idx); if (both) { const p2 = p.map((v, i) => v - n[i] * both); const ix = idx.slice(); for (let q = 0; q < ix.length; q += 3) { const t = ix[q + 1]; ix[q + 1] = ix[q + 2]; ix[q + 2] = t; } this._raw(p2, Array.from(n, v => -v), ix); }
    for (const [on, i] of [[capA, 0], [capB, N - 1]]) if (on) { const r = rows[i], c = r.reduce((s, q) => [s[0] + q[0] / S, s[1] + q[1] / S, s[2] + q[2] / S], [0, 0, 0]); const L = []; for (let j = 0; j < S; j++) { const a = r[j], b = r[(j + 1) % S]; L.push((i === 0) !== flip ? [c, b, a] : [c, a, b]); } this.poly(L); } return this;
  }
  /** flat outline [[x,y]..] (counter-clockwise seen from -z ... any order works) as a plate with thickness between z0 (front) and z1 */
  slab(out, z0, z1, front = true) {
    let A = 0; out.forEach((q, i) => { const r = out[(i + 1) % out.length]; A += q[0] * r[1] - r[0] * q[1]; }); const o = A > 0 ? out.slice().reverse() : out, L = [];   // clockwise in x/y = counter-clockwise from -z
    if (front) L.push(o.map(q => [q[0], q[1], z0])); L.push(o.slice().reverse().map(q => [q[0], q[1], z1])); o.forEach((q, i) => { const r = o[(i + 1) % o.length]; L.push([[q[0], q[1], z0], [q[0], q[1], z1], [r[0], r[1], z1], [r[0], r[1], z0]]); }); return this.poly(L);
  }
  disc(x, y, z, r, h, seg = 14, b = 0.006) { return this.lathe([[0, 0], [r - b, 0], [r, b], [r, h - b], [r - b, h], [0, h]].flatMap((p, i, a) => (i && i < a.length - 1 ? [p, p] : [p])), seg, x, y, z); }
}
/** rounded rectangle ring in the x/z plane at height y: n points per corner */
export const rrect = (w, d, r, y, n = 3, ox = 0, oz = 0) => { const o = []; for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k <= n; k++) { const a = (a0 + k / n) * Math.PI / 2; o.push([ox + sx * (w / 2 - r) + Math.cos(a) * r, y, oz + sz * (d / 2 - r) + Math.sin(a) * r]); } return o; };

/** 1 = everything shows its age, 0 = newly painted (for before/after pictures and measuring) */
export const AGE = { value: 1 };
let noise = null;
/** tileable value noise, four independent channels */
export function noiseTex() {
  if (noise) return noise; const S = 256, D = new Uint8Array(S * S * 4); let seed = 77; const R = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let ch = 0; ch < 4; ch++) { const F = new Float32Array(S * S); let amp = 1, sum = 0; for (let f = ch === 1 ? 4 : 8; f <= 128; f *= 2) { const L = Float32Array.from({ length: f * f }, R), k = S / f; for (let y = 0; y < S; y++) { const v = y / k, j = v | 0, b0 = v - j, b = b0 * b0 * (3 - 2 * b0), J = (j + 1) % f; for (let x = 0; x < S; x++) { const u = x / k, i = u | 0, a0 = u - i, a = a0 * a0 * (3 - 2 * a0), I = (i + 1) % f; F[y * S + x] += amp * ((L[j * f + i] * (1 - a) + L[j * f + I] * a) * (1 - b) + (L[J * f + i] * (1 - a) + L[J * f + I] * a) * b); } } sum += amp; amp *= 0.55; } let lo = 9, hi = -9; for (const v of F) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < S * S; i++) D[i * 4 + ch] = Math.round((F[i] - lo) / (hi - lo) * 255); }
  noise = new THREE.DataTexture(D, S, S, THREE.RGBAFormat); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.anisotropy = 4; noise.needsUpdate = true; return noise;
}
/** The kit's paint plus what weather and hands do to it: splashed feet, run-off streaks, dusty tops, wood grain, wicker, canvas that lets light through. ground = models stand with their origin on the ground */
export function weathered(ctx, map, { ground = 1, dirt = 1, ...opts } = {}) {
  const m = paintMaterial(ctx, map, opts), base = m.onBeforeCompile, uG = { value: ground }, uD = { value: dirt }; if (ctx.quality.name === 'low') { // low: one tone per piece, worked out per vertex, no picture read
    m.onBeforeCompile = (s, r) => { base(s, r); s.uniforms.uAge = AGE; s.uniforms.uGround = uG; s.vertexShader = 'uniform float uAge, uGround;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n if (aMat.w < 1.5 && fract(aMat.w) < .05) { float sd = fract(dot(floor(instanceMatrix[3].xz * 4.), vec2(.7548, .5698))), od = smoothstep(.3, 1., fract(sd * 57.31)) * uAge; vColor.rgb = mix(vColor.rgb, vec3(dot(vColor.rgb, vec3(.3, .59, .11))) * 1.05 + vec3(.02), od * .34) * mix(vec3(1.), mix(vec3(.80, .81, .83), vec3(1.05, 1.02, .97), fract(sd * 91.7)) * (1. - .12 * od), .8 * uAge); float ps = (1. - smoothstep(.12, .17, length(position.xz))) * uGround * uAge; vColor.rgb *= mix(vec3(1.), mix(vec3(.80), vec3(.46, .38, .33), smoothstep(.6, 0., position.y * length(instanceMatrix[1].xyz))), ps); }\n#endif\n'); };
    m.customProgramCacheKey = () => 'uj-weathered-low'; return m;
  }
  m.onBeforeCompile = (s, r) => {
    base(s, r); Object.assign(s.uniforms, { uGrain: { value: noiseTex() }, uGround: uG, uDirt: uD, uAge: AGE });
    s.vertexShader = 'varying vec3 vOP, vON; varying float vSd;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vOP = position; vON = normal; vSd = 0.;\n#ifdef USE_INSTANCING\n vOP.y *= length(instanceMatrix[1].xyz); vSd = fract(dot(floor(instanceMatrix[3].xz * 4.), vec2(.7548, .5698)));\n#endif\n');
    s.fragmentShader = 'varying vec3 vOP, vON; varying float vSd; uniform sampler2D uGrain; uniform float uGround, uDirt, uAge; float gH = 0., gRough = 0., gCloth = 0., gRust = 0.;\n' + s.fragmentShader
      .replace(/float roughnessFactor = clamp\(vMat\.x[^;]*;/, () => `
        { float fl = floor(vMat.w + .3), kd = floor((vMat.w - fl) * 10. + .5); vec3 an = abs(vON); vec2 q = an.y > .65 ? vOP.xz : (an.x > an.z ? vOP.zy : vOP.xy), so = vec2(vSd * 7.31, vSd * 3.17);
          vec4 nA = texture2D(uGrain, q * .45 + so), nB = texture2D(uGrain, q * 3.7 + so.yx); float side = 1. - smoothstep(.3, .8, an.y), st = texture2D(uGrain, vec2(q.x * 3.1, q.y * .16) + so).b; vec2 w = q / .013; vec2 fw = fwidth(w); float fade = 1. - smoothstep(.35, 1.1, max(fw.x, fw.y));
          float woodG = texture2D(uGrain, vec2(q.x * .35, q.y * 6.) + so).r, picture = step(1.5, vMat.w); vec3 c = diffuseColor.rgb;
          float isW = step(.5, kd) * step(kd, 1.5), isK = step(1.5, kd) * step(kd, 2.5), isC = step(2.5, kd) * step(kd, 3.5), isS = step(3.5, kd) * step(kd, 4.5), isP = step(5.5, kd), dirtK = uDirt * (1. - .8 * step(4.5, kd) * (1. - isP)), crackP = 0.;
          if (isP > .5) { float a = atan(vOP.x, vOP.z) / 6.283185, b = fract(a); a = fwidth(a) <= fwidth(b) ? a : b; float g1 = texture2D(uGrain, vec2(a * 5., vOP.y * .11) + so).r, g2 = texture2D(uGrain, vec2(a * 13., vOP.y * .3) + so.yx).r; crackP = smoothstep(.6, .72, texture2D(uGrain, vec2(a * 4., vOP.y * .09) + so * 1.7).b) * smoothstep(.5, .62, g2); c *= .62 + .5 * g1 + .28 * g2; c = mix(c, vec3(dot(c, vec3(.33))) * vec3(1.05, 1.02, .98), .35); c = mix(c, vec3(.045, .036, .028), crackP * .8); } // a round upright trunk: cracks and grain run along it
          c *= mix(1., .55 + .85 * woodG, isW); c = mix(c, vec3(dot(c, vec3(.33))) * vec3(1.06, 1.02, .97), isW * (.18 + .3 * nA.g));
          vec2 cw = abs(sin(w * 3.14159)); float chk = step(.5, fract(dot(floor(w), vec2(.5)))), wv = mix(cw.x, cw.y, chk); c *= mix(1., mix(.74, .38 + .62 * wv, fade), isK);
          c *= mix(1., .94 + .12 * nA.r, isC); c *= mix(1., .7 + .42 * nB.r + .16 * nA.g, isS);
          float low = uGround * smoothstep(.5, 0., vOP.y) * (1. - picture), g = low * low * (.25 + .6 * nA.r) + side * smoothstep(.5, .78, st) * .26 * (1. - isC * .6) + smoothstep(.56, .8, nA.b) * .16 * (1. - isC * .5); g *= dirtK * (1. - .45 * picture);
          c = mix(c, c * .42 + vec3(.030, .025, .019), clamp(g, 0., .8)); c = mix(c, vec3(.36, .33, .28), smoothstep(.75, 1., vON.y) * (.05 + .13 * nA.g) * dirtK * (1. - picture));
          // age: every piece has its own. A third is newly painted, a third is old: bleached, chipped, rusty at the foot and below the chips. Pole and sign at one place share it
          float ag = fract(vSd * 57.31), big = smoothstep(.13, .3, length(vOP.xz)), old = smoothstep(.45 - .4 * big, 1.05 - .35 * big, ag) * uAge, paintK = (1. - step(.5, kd)) * (1. - picture), metalK = paintK * smoothstep(.02, .1, vMat.y) * min(1., uDirt) * uAge;
          c = mix(c, vec3(dot(c, vec3(.3, .59, .11))) * 1.1 + vec3(.03), mix(old * .34 * paintK, smoothstep(.5, .85, ag) * uAge * .6, picture) * (.7 + .3 * nA.r) * min(1., uDirt)); c *= mix(vec3(1.), mix(vec3(.82, .84, .87), vec3(1.07, 1.04, .98), fract(vSd * 91.7)), paintK * .8 * uAge);
          float cn = texture2D(uGrain, mat2(.8, .6, -.6, .8) * q * 1.31 + so).a, chip = smoothstep(.83 - .06 * old, .87 - .05 * old, cn) * smoothstep(.52 - .14 * old, .7 - .12 * old, nA.g) * paintK; c = mix(c, mix(c * .82 + vec3(.03), vec3(.10, .075, .06), smoothstep(.02, .1, vMat.y)), chip * .65 * uDirt); /* bare metal or rust only where there is metal: plastic is only scratched */
          float foot = uGround * smoothstep(.3, .02, vOP.y + (nB.r - .5) * .3) * smoothstep(.56 - .3 * old, .96 - .3 * old, nB.g * .55 + nA.g * .45 + .1), run = smoothstep(.62, .84, st) * smoothstep(.55, .75, nA.g) * side * old * .5;
          gRust = clamp(max(foot * (.35 + .6 * old), max(chip * (.3 + .55 * old), run)), 0., .92) * metalK; c = mix(c, mix(vec3(.062, .030, .016), vec3(.15, .072, .034), nB.b), gRust);
          float post = (1. - smoothstep(.16, .22, length(vOP.xz))) * paintK * uGround * uAge; c *= 1. - .3 * post * side;
          if (post > .01) { float mt = smoothstep(.02, .1, vMat.y), climb = .28 + .42 * ag; float rf = smoothstep(climb, climb * .25, vOP.y + (nB.r - .5) * .22) * smoothstep(.24, .5, nB.g * .5 + nA.g * .35 + .2 * ag) * post * (.6 + .4 * ag) * mt; c = mix(c, mix(vec3(.050, .026, .015), vec3(.135, .062, .029), nB.b), rf * .85); gRust = max(gRust, rf * .85);
            float col = post * step(.35, fract(vSd * 23.7)) * smoothstep(.10, .075, vOP.y + (nB.g - .5) * .05); c = mix(c, vec3(.27, .255, .23) * (.55 + .7 * nB.r), col * .9); gRust = max(gRust, col * .9);
            float cy = (vOP.y - .95) / .3, ci = floor(cy), h1 = fract(sin(ci * 17.3 + vSd * 311.7) * 4375.5), h2 = fract(h1 * 57.3), h3 = fract(h1 * 913.1); vec2 sp = vec2(atan(vOP.x, vOP.z) - (h2 - .5) * 5., 0.); sp = vec2(abs(sp.x) * length(vOP.xz), abs(fract(cy) - .5) * .3); vec2 sz = vec2(.034 + .024 * h3, .042 + .038 * h2);
            float stk = step(0., ci) * step(ci, 3.) * step(h1, .42) * side * step(.02, length(vOP.xz)) * step(sp.x, sz.x) * step(sp.y, sz.y) * smoothstep(.30, .36, nB.g + .25 * (1. - ag)) * post; vec3 sc = mix(vec3(.52, .50, .45), h3 < .33 ? vec3(.30, .10, .08) : h3 < .66 ? vec3(.10, .17, .28) : vec3(.42, .33, .10), step(.3, h2) * step(sp.y, sz.y * .62)); c = mix(c, sc * (.62 + .5 * nA.r), stk); gRust = max(gRust, stk); }
          float scuff = uGround * uAge * paintK * side * smoothstep(1.05, .1, vOP.y + (nA.r - .5) * .5) * (.42 + .58 * old) * (.45 + .55 * nB.g); c = mix(c, c * .5 + vec3(.030, .026, .021), scuff * mix(.74, .55, big));
          float stB = texture2D(uGrain, vec2(q.x * .85, q.y * .055) + so.yx).r; c = mix(c, c * .42 + vec3(.030, .026, .020), side * big * paintK * uDirt * uAge * (.55 + .45 * old) * clamp(smoothstep(.42, .64, stB) * .78 + uGround * (smoothstep(.55, .0, vOP.y) * .6 + .6 * smoothstep(.05, .0, abs(vOP.y - .3 - .1 * nA.r - .12 * ag))), 0., .86)); float dent = big * paintK * side * uGround * uAge * min(1., uDirt) * (.35 + .65 * ag) * smoothstep(.5, .85, nA.g); diffuseColor.rgb = c; // large pieces (bins, cabinets, shelters): broad run-off and a dark foot that still read from the road
          gRough = (nA.r - .5) * .22 + g * .35 + chip * .3 + gRust * .4 + old * paintK * .1; gCloth = isC; gH = isK * wv * .0032 * fade + isW * woodG * .0011 + isS * nB.r * .0022 + isC * nA.r * .012 - chip * .0006 - crackP * .004 - dent * .022; }
        float roughnessFactor = clamp((vMat.x + gRough) * (1. - .45 * uWet), .05, 1.);`)
      .replace('float metalnessFactor = vMat.y;', 'float metalnessFactor = vMat.y * (1. - gRust);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1) * faceDirection; vec3 gr = sign(dt) * (dFdx(gH) * r1 + dFdy(gH) * r2); vec3 nn = abs(dt) * normal - gr; float l = length(nn); if (l > 1e-12) normal = mix(normal, nn / l, clamp(1. - length(vViewPosition) / 40., 0., 1.)); normal = normalize(normal); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        reflectedLight.directDiffuse += gCloth * diffuseColor.rgb * directionalLights[0].color * max(0., dot(-normal, directionalLights[0].direction)) * .022;
        #endif`);
  };
  m.customProgramCacheKey = () => 'uj-weathered'; return m;
}
