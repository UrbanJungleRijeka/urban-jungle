// The helicopter of free roam: a light five-seater of no particular make, built here from numbers, no files. Loaded only when somebody flies.
// Space of the model: origin on the ground between the skids, nose to -z, right = +x. About 8 draw calls; other players get clones that share everything.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'; import { EYE } from './heli_view.js';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, D = Math.PI / 180;
/** radius of the rotor, its height, the tail rotor */
export const ROTOR = 4.7, TOP = 3.02, TAIL = [0.30, 2.02, 5.86];

// ---------------------------------------------------------------- shapes
/** a hull through cross sections [z, middle y, half width, up, down], rounded like a soap bar. pick(z, s, c) names the material of each small face by its place: s, c = sine and cosine round the section */
function loft(S, angles, zs, power, pick, out) {
  const at = z => { let i = 0; while (i < S.length - 2 && z > S[i + 1][0]) i++; const a = S[Math.max(0, i - 1)], b = S[i], c = S[i + 1], d = S[Math.min(S.length - 1, i + 2)], h = c[0] - b[0], t = clamp((z - b[0]) / h), r = [z]; for (let k = 1; k < 5; k++) { const s = (c[k] - b[k]) / h, sl = i ? (b[k] - a[k]) / (b[0] - a[0]) : s, sr = i < S.length - 2 ? (d[k] - c[k]) / (d[0] - c[0]) : s, m0 = sl * s <= 0 ? 0 : 2 * sl * s / (sl + s), m1 = sr * s <= 0 ? 0 : 2 * sr * s / (sr + s), t2 = t * t, t3 = t2 * t; r.push((2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * h * (i ? m0 : s) + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * h * (i < S.length - 2 ? m1 : s)); } return r; };
  const n = angles.length, pos = [], idx = {}, pw = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  for (const z of zs) { const [, y, w, u, d] = at(z); for (const a of angles) { const c = Math.cos(a), s = Math.sin(a); pos.push(w * pw(c, 2 / power), y + (s > 0 ? u : d) * pw(s, 2 / power), z); } }
  for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n, a = i * n + j, b = i * n + k, c = a + n, d = b + n, am = angles[j] + ((angles[k] - angles[j]) + Math.PI * 2) % (Math.PI * 2) / 2, name = pick((zs[i] + zs[i + 1]) / 2, Math.sin(am), Math.cos(am)); (idx[name] ??= []).push(a, b, c, b, d, c); }
  for (const e of [0, zs.length - 1]) { const o = pos.length / 3; let y = 0; for (let j = 0; j < n; j++) y += pos[(e * n + j) * 3 + 1] / n; pos.push(0, y, zs[e]); for (let j = 0; j < n; j++) { const a = e * n + j, b = e * n + (j + 1) % n; (idx[pick(zs[e], 0, 1)] ??= []).push(...(e ? [a, b, o] : [a, o, b])); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(Object.values(idx).flat()); g.computeVertexNormals();
  for (const k in idx) { const q = new THREE.BufferGeometry(); q.setAttribute('position', g.attributes.position); q.setAttribute('normal', g.attributes.normal); q.setIndex(idx[k]); (out[k] ??= []).push(q.toNonIndexed()); }
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
const put = (out, k, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.applyMatrix4(M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), ONE)); (out[k] ??= []).push(g); };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), rod = (r, l, r2 = r, n = 12) => new THREE.CylinderGeometry(r2, r, l, n), ball = (r, n = 14) => new THREE.SphereGeometry(r, n, Math.max(6, n >> 1));
const tube = (P, r, n = 28) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P.map(p => new THREE.Vector3(...p)), false, 'catmullrom', 0.35), n, r, 9);
/** a flat blade or fin: outline in the y-z plane, thin along x, edges a little rounded */
const fin = (P, t) => { const s = new THREE.Shape(P.map(([z, y]) => new THREE.Vector2(-z, y))), g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: t * 0.4, bevelThickness: t * 0.4, bevelSegments: 2, curveSegments: 4 }); g.translate(0, 0, -t / 2); g.rotateY(Math.PI / 2); return g; };

function shapes() {
  const o = {}, A = []; for (let a = -180; a < 180; a += 7.5) A.push(a); A.push(87, 93); const angles = [...new Set(A)].filter(a => a !== 90).sort((a, b) => a - b).map(a => a * D);
  const line = (a, b, d) => { const r = []; for (let z = a; z < b - 1e-6; z += d) r.push(z); return r; }, zs = [...new Set([-2.56, -2.54, -2.5, -2.44, -2.36, ...line(-2.28, -1.12, 0.08), -1.12, -1.04, ...line(-0.94, -0.02, 0.12), 0.0, 0.08, ...line(0.18, 0.80, 0.1), 0.80, 0.9, ...line(1.0, 2.6, 0.12), ...line(2.6, 6.0, 0.35), 6.0, 6.08].map(z => +z.toFixed(3)))].sort((a, b) => a - b);
  // the windscreen runs from nose to roof with a post in the middle; doors and rear windows between dark pillars; a light belly
  const hull = (z, s, c) => {
    const side = Math.abs(c); if (z < -2.36) return s < -0.3 ? 'pale' : 'paint';
    if (z < -1.12) return s > 0.02 && !(side < 0.05) ? 'glass' : s < -0.40 && s > -0.86 && z > -2.24 && z < -1.6 && side > 0.25 ? 'glass' : s < -0.3 ? 'pale' : side < 0.05 && s > 0 ? 'dark' : 'paint';
    if (z < -1.04 || z > 0 && z < 0.08) return s > 0.02 && s < 0.86 ? 'dark' : s < -0.3 ? 'pale' : 'paint';
    if (z < 0.80 && s > 0.02 && s < 0.86) return 'glass'; if (z < 3.4 && s < -0.3) return 'pale'; return z > 3.1 && z < 3.5 || z > 3.65 && z < 3.85 ? 'pale' : 'paint';
  };
  loft([[-2.56, 0.98, 0.05, 0.05, 0.05], [-2.40, 0.99, 0.36, 0.25, 0.20], [-2.10, 1.02, 0.56, 0.50, 0.36], [-1.70, 1.06, 0.69, 0.80, 0.47], [-1.20, 1.10, 0.76, 1.00, 0.55], [-0.60, 1.12, 0.79, 1.07, 0.59], [0.10, 1.14, 0.79, 1.07, 0.60], [0.80, 1.20, 0.72, 0.99, 0.60], [1.40, 1.36, 0.53, 0.76, 0.52], [2.00, 1.56, 0.32, 0.48, 0.36], [2.70, 1.70, 0.20, 0.27, 0.24], [4.50, 1.86, 0.135, 0.16, 0.155], [6.08, 2.00, 0.09, 0.10, 0.10]], angles, zs, 2.5, hull, o);
  // engine housing on the roof with its intakes, exhaust behind
  loft([[-0.62, 2.12, 0.10, 0.06, 0.1], [-0.40, 2.16, 0.32, 0.20, 0.2], [0.10, 2.20, 0.42, 0.36, 0.3], [0.90, 2.16, 0.40, 0.36, 0.4], [1.60, 2.04, 0.28, 0.26, 0.4], [2.10, 1.94, 0.14, 0.10, 0.2]], angles, line(-0.62, 2.11, 0.13), 2.6, () => 'paint', o);
  for (const s of [-1, 1]) { put(o, 'dark', box(0.05, 0.20, 0.42), s * 0.415, 2.30, 0.20, 0, 0, s * 0.10); for (let i = 0; i < 4; i++) put(o, 'metal', box(0.06, 0.012, 0.40), s * 0.425, 2.235 + i * 0.045, 0.20); }
  put(o, 'metal', new THREE.CylinderGeometry(0.13, 0.12, 0.62, 18, 1, true), 0, 2.24, 1.86, 78 * D); put(o, 'dark', rod(0.118, 0.02), 0, 2.27, 2.02, 78 * D);
  // mast and head
  put(o, 'dark', rod(0.17, 0.22, 0.10, 18), 0, 2.62, 0.05); put(o, 'metal', rod(0.052, 0.44), 0, 2.83, 0.05);
  // tail: fins, stabiliser with end plates, the guard under the tail rotor
  put(o, 'paint', fin([[5.42, 2.04], [5.98, 3.02], [6.36, 3.02], [6.12, 2.02]], 0.07)); put(o, 'paint', fin([[5.52, 1.94], [5.94, 1.26], [6.20, 1.26], [6.06, 1.94]], 0.06)); put(o, 'paint', box(2.04, 0.045, 0.40), 0, 1.90, 4.72); for (const s of [-1, 1]) put(o, 'pale', fin([[4.50, 1.74], [4.62, 2.18], [4.90, 2.18], [4.96, 1.74]], 0.035), s * 1.03);
  put(o, 'metal', tube([[0, 1.90, 5.55], [0, 1.20, 5.98], [0, 1.06, 6.28]], 0.018, 14)); put(o, 'dark', rod(0.07, 0.22), 0.17, TAIL[1], TAIL[2], 0, 0, 90 * D);
  // skids
  for (const s of [-1, 1]) {
    put(o, 'dark', tube([[s * 1.02, 0.42, -2.12], [s * 1.02, 0.22, -2.0], [s * 1.02, 0.07, -1.72], [s * 1.02, 0.045, -1.3], [s * 1.02, 0.045, 0], [s * 1.02, 0.045, 1.32]], 0.042, 40));
    for (const z of [-1.02, 0.62]) put(o, 'metal', tube([[0, 0.55, z], [s * 0.42, 0.53, z], [s * 0.78, 0.34, z], [s * 1.02, 0.07, z]], 0.036, 20)); put(o, 'metal', box(0.20, 0.025, 0.62), s * 0.92, 0.36, -0.72); for (const z of [-0.98, -0.46]) put(o, 'metal', rod(0.014, 0.30), s * 0.92, 0.22, z);
  }
  // handles, step lights, wiper post, pitot
  for (const s of [-1, 1]) for (const z of [-0.12, 0.70]) put(o, 'metal', box(0.02, 0.03, 0.13), s * 0.795, 1.04, z); put(o, 'metal', rod(0.012, 0.34), 0.22, 0.72, -2.52, 90 * D);
  // cabin: floor, seats, desk with its hood, sticks, rear bench
  put(o, 'cabin', box(1.36, 0.05, 2.6), 0, 0.72, -0.55); put(o, 'cabin', box(1.14, 0.92, 0.06), 0, 1.36, 0.84); put(o, 'cabin', box(0.30, 0.40, 0.66), 0, 0.92, -1.42, -0.12); put(o, 'cabin', box(0.80, 0.30, 0.18), 0, 1.10, -1.76, -0.26); put(o, 'cabin', box(0.86, 0.03, 0.30), 0, 1.262, -1.77, 0.05);
  for (const s of [-1, 1]) {
    const x = s * 0.40; put(o, 'seat', box(0.46, 0.14, 0.48), x, 0.98, -0.72, 0.08); put(o, 'seat', box(0.44, 0.62, 0.12), x, 1.30, -0.44, 0.14); put(o, 'seat', box(0.24, 0.17, 0.09), x, 1.72, -0.37, 0.14); put(o, 'cabin', box(0.40, 0.20, 0.40), x, 0.82, -0.72);
    put(o, 'metal', tube([[x, 0.74, -1.20], [x, 0.98, -1.18], [x, 1.14, -1.10]], 0.014, 10)); put(o, 'dark', rod(0.024, 0.13, 0.02), x, 1.19, -1.085, 0.3); put(o, 'metal', rod(0.016, 0.34), x - 0.28, 0.94, -0.92, -58 * D); put(o, 'dark', rod(0.024, 0.12), x - 0.28, 1.03, -1.06, -58 * D);
  }
  put(o, 'seat', box(1.22, 0.14, 0.46), 0, 0.98, 0.48); put(o, 'seat', box(1.22, 0.60, 0.12), 0, 1.30, 0.74, 0.12);
  return o;
}
/** the pilot, seen from outside only */
function pilotShapes() {
  const o = {}, x = EYE[0]; put(o, 'suit', new THREE.CapsuleGeometry(0.19, 0.30, 4, 12), x, 1.28, -0.60, 0.12); put(o, 'suit', new THREE.CapsuleGeometry(0.075, 0.34, 3, 8), x - 0.11, 1.06, -0.90, 82 * D); put(o, 'suit', new THREE.CapsuleGeometry(0.075, 0.34, 3, 8), x + 0.11, 1.06, -0.90, 82 * D);
  put(o, 'suit', new THREE.CapsuleGeometry(0.052, 0.36, 3, 8), x + 0.17, 1.25, -0.86, 64 * D, 0, 0.35); put(o, 'suit', new THREE.CapsuleGeometry(0.052, 0.34, 3, 8), x - 0.24, 1.20, -0.82, 58 * D);
  put(o, 'pale', ball(0.145, 18), x, 1.71, -0.66); put(o, 'dark', new THREE.SphereGeometry(0.150, 16, 8, Math.PI * 1.12, Math.PI * 0.76, 1.15, 0.75), x, 1.71, -0.66); return o;
}

// ---------------------------------------------------------------- pictures
/** the turning blades as the eye sees them: a thin veil and three soft smears, darkest in the middle of each */
function smear(blades, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), im = g.createImageData(size, size), h = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const X = (x + 0.5 - h) / h, Y = (y + 0.5 - h) / h, r = Math.hypot(X, Y), i = (y * size + x) * 4; if (r >= 1) continue; const p = 2 * Math.PI / blades, a = ((Math.atan2(Y, X) % p) + p) % p, wide = 0.05 / Math.max(r, 0.12), lead = Math.min(a, p - a) / (0.10 + wide), s = Math.exp(-lead * lead), edge = clamp((1 - r) / 0.03) * clamp((r - 0.09) / 0.05);
    im.data[i] = 26; im.data[i + 1] = 28; im.data[i + 2] = 31; im.data[i + 3] = 255 * edge * (0.10 + 0.50 * s * (0.6 + 0.4 * (1 - r)));
  }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** two screens: speed, height, heading and a horizon. Painted 8 times a second while somebody sits in front of them */
function desk() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; let was = '';
  const face = 'px system-ui, "Segoe UI", Arial, sans-serif';
  const draw = (kmh, unit, alt, climb, head, pitch, roll) => {
    const key = [Math.round(kmh), unit, Math.round(alt), climb.toFixed(1), Math.round(head), pitch.toFixed(2), roll.toFixed(2)].join(); if (key === was) return; was = key; g.fillStyle = '#05090b'; g.fillRect(0, 0, 512, 160);
    g.save(); g.beginPath(); g.rect(6, 6, 244, 148); g.clip(); g.translate(128, 80); g.rotate(-roll); g.fillStyle = '#2f6f9f'; g.fillRect(-260, -260, 520, 260 + pitch * 190); g.fillStyle = '#7a5532'; g.fillRect(-260, pitch * 190, 520, 400); g.fillStyle = '#e8eef0'; g.fillRect(-260, pitch * 190 - 1, 520, 2); for (const k of [-2, -1, 1, 2]) g.fillRect(k % 2 ? -16 : -30, pitch * 190 + k * 30, k % 2 ? 32 : 60, 1.5); g.restore();
    g.fillStyle = '#e3ae45'; g.fillRect(70, 79, 38, 3); g.fillRect(148, 79, 38, 3); g.fillRect(126, 78, 5, 5); g.fillStyle = '#05090bb0'; g.fillRect(6, 6, 244, 24); g.font = `600 17${face}`; g.textAlign = 'center'; g.fillStyle = '#dfe8ea'; g.fillText(`${String(Math.round(head) % 360).padStart(3, '0')}°`, 128, 24);
    const cell = (x, y, name, v, u) => { g.textAlign = 'left'; g.font = `500 14${face}`; g.fillStyle = '#7fb6c4'; g.fillText(name, x, y); g.font = `600 38${face}`; g.fillStyle = '#eef4f5'; g.fillText(v, x, y + 38); const w = g.measureText(v).width; g.font = `500 15${face}`; g.fillStyle = '#9fb2b8'; g.fillText(u, x + w + 6, y + 38); };
    cell(270, 26, 'SPD', String(Math.round(kmh)), unit); cell(396, 26, 'ALT', String(Math.round(alt)), 'm'); cell(270, 98, 'V/S', `${climb > 0.05 ? '+' : ''}${climb.toFixed(1)}`, 'm/s'); cell(396, 98, 'HDG', String(Math.round(head) % 360).padStart(3, '0'), '°'); tex.needsUpdate = true;
  };
  draw(0, 'km/h', 0, 0, 0, 0, 0); return { tex, draw };
}

// ---------------------------------------------------------------- the whole
/** materials, once per game */
function materials(ctx) {
  const HQ = !!ctx.quality.post, P = HQ ? { clearcoat: 1, clearcoatRoughness: 0.05 } : {}, K = HQ ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial, std = (color, roughness, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const m = { paint: new K({ color: 0xc23a22, roughness: 0.38, metalness: 0.15, ...P }), pale: new K({ color: 0xe4e2da, roughness: 0.42, metalness: 0.05, ...P }), dark: std(0x17191b, 0.6, 0.1), metal: std(0x9a9da0, 0.36, 0.85), cabin: std(0x24282b, 0.85), seat: std(0x4a3d33, 0.9), suit: std(0x2c3a4a, 0.92), lining: std(0x3a3d3e, 0.9, 0, { side: THREE.BackSide }),
    glass: std(0x0b1214, 0.06, 0, { transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.5 }), blur: new THREE.MeshBasicMaterial({ map: smear(3), transparent: true, depthWrite: false, side: THREE.DoubleSide }), blurT: new THREE.MeshBasicMaterial({ map: smear(2, 128), transparent: true, depthWrite: false, side: THREE.DoubleSide }), screen: new THREE.MeshBasicMaterial({ toneMapped: false }) };
  for (const k of ['red', 'green', 'white', 'beacon']) m[k] = new THREE.MeshBasicMaterial({ color: 0x000000 }); for (const k in m) m[k].name = `helikopter: ${k}`; return m;
}
let kit = null;
/** a helicopter. The first one makes shapes and materials, every further one shares them (paint is its own when a colour is given) */
export function makeHeli(ctx, colour = null) {
  if (!kit) {
    const mat = materials(ctx), S = shapes(), hub = {}, D2 = desk(); mat.screen.map = D2.tex; for (let i = 0; i < 3; i++) { const a = i * 120 * D, g = box(0.95, 0.045, 0.17); g.translate(0.52, 0, 0); put(hub, 'dark', g, 0, 0, 0, 0, a, 0); const q = box(0.30, 0.07, 0.10); q.translate(0.20, 0, 0); put(hub, 'metal', q, 0, 0, 0, 0, a, 0); } put(hub, 'metal', rod(0.10, 0.12, 0.08, 16), 0, 0.02, 0);
    const join = o => Object.entries(o).map(([k, L]) => { const g = mergeGeometries(L.map(q => { q.deleteAttribute('uv'); return q; })); g.computeBoundingSphere(); return [k, g]; }), lamp = ball(0.045, 10);
    kit = { mat, desk: D2, body: join(S), pilot: join(pilotShapes()), hub: join(hub), disc: new THREE.CircleGeometry(ROTOR, 64).rotateX(-Math.PI / 2), discT: new THREE.CircleGeometry(0.80, 32).rotateY(Math.PI / 2), lamp, face: new THREE.PlaneGeometry(0.74, 0.231) };
  }
  const { mat } = kit, g = new THREE.Group(), own = colour ? mat.paint.clone() : mat.paint; if (colour) own.color.set(colour); g.name = 'helikopter';
  const add = (L, to) => { for (const [k, q] of L) { const m = new THREE.Mesh(q, k === 'paint' ? own : mat[k]); m.name = `helikopter: ${k}`; m.castShadow = k !== 'glass'; m.receiveShadow = k !== 'glass'; if (m.castShadow) { m.frustumCulled = false; m.layers.mask |= 7 << 20; } /* it moves: env/csm.js sorts only what stands still */ if (k === 'glass') m.renderOrder = 3; to.add(m); } return to; };
  add(kit.body, g); for (const [k, q] of kit.body) if (/^(paint|pale|dark)$/.test(k)) { const m = new THREE.Mesh(q, mat.lining); m.name = 'helikopter: obloga'; m.receiveShadow = true; g.add(m); } /* the walls of the cabin from inside */ const pilot = add(kit.pilot, new THREE.Group()), hub = add(kit.hub, new THREE.Group()), disc = new THREE.Mesh(kit.disc, mat.blur), discT = new THREE.Mesh(kit.discT, mat.blurT), face = new THREE.Mesh(kit.face, mat.screen); hub.position.set(0, TOP, 0.05); disc.position.set(0, TOP + 0.05, 0.05); discT.position.set(...TAIL); disc.renderOrder = discT.renderOrder = 4; face.position.set(0, 1.115, -1.665); face.rotation.x = -0.26; g.add(pilot, hub, disc, discT, face);
  for (const [k, x, y, z] of [['red', -1.06, 1.96, 4.74], ['green', 1.06, 1.96, 4.74], ['white', 0, 2.00, 6.12], ['beacon', 0, 3.08, 6.18]]) { const m = new THREE.Mesh(kit.lamp, mat[k]); m.position.set(x, y, z); m.name = `helikopter: ${k}`; g.add(m); }
  return { group: g, pilot, hub, disc, discT, paint: own, desk: kit.desk,
    /** rpm = share of full speed */ spin(dt, k = 1) { hub.rotation.y -= dt * 38 * k; disc.rotation.y -= dt * 7.5 * k; discT.rotation.x += dt * 11 * k; },
    free() { g.removeFromParent(); if (colour) own.dispose(); } };
}
/** lamps for all helicopters together: position lights in the dark, the beacon always */
export function lampsOf(ctx, clock) {
  if (!kit) return; const ex = 1 / Math.max(0.2, ctx.renderer.toneMappingExposure || 1), n = ctx.shared.uNight?.value ?? 0, k = (0.5 + 1.9 * n) * ex, { mat } = kit, f = clock % 1.1, on = f < 0.09 || f > 0.2 && f < 0.29 ? 1 : 0.06; mat.red.color.setRGB(1.5 * k, 0.05 * k, 0.04 * k); mat.green.color.setRGB(0.05 * k, 1.3 * k, 0.35 * k); mat.white.color.setRGB(k, k, 0.95 * k); mat.beacon.color.setRGB((1.2 + 4 * n) * on * ex, 0.06 * on * ex, 0.03 * on * ex);
  mat.blur.color.setScalar(0.35 + 0.65 * (1 - n)); mat.blurT.color.copy(mat.blur.color); mat.screen.color.setScalar(0.9 - 0.45 * n);
}
