// The driver as others see them: silver grey helmet, jacket with a paler yoke, hands on the wheel. One draw call, lit like the cabin around it, hidden while the camera sits in the cabin.
import * as THREE from 'three';
import { Bag, raw, at } from './sdf.js';
import { EYE, WHEEL } from './cabin.js';
import { rm } from './materials.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
/** limb: capsule from a to b, r = radius, flat = depth against width */
const limb = (a, b, r, flat = 1, seg = 10) => { const d = b.clone().sub(a), l = d.length(); return raw(new THREE.CapsuleGeometry(r, l, 3, seg), new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), V(1, 1, flat))); };

export function buildDriver(M) {
  const b = new Bag(), x = EYE.x, SHELL = 0x8f979d, BAND = 0x1f7d85, VISOR = 0x0b0e12, SKIN = 0x8a6350, JACKET = 0x2b3238, YOKE = 0x7f979c, GLOVE = 0x23272b, cloth = rm(0.9), shell = rm(0.32);
  // low in the seat: the chase camera looks down through the rear window, whose upper edge cuts the view here at 1.12 m (80 km/h) to 1.16 m (boost); the headrest of the rear seat hides what is below 0.90 m
  const hx = x + 0.020, hy = EYE.y - 0.152, hz = EYE.z + 0.165, R = [0.116, 0.128, 0.140], ball = (g, k, c, id, dy = 0, dz = 0) => b.add(raw(g, at(hx, hy + dy, hz + dz, 0.05, 0, 0, R.map(r => r * k))), { color: c, id });
  ball(new THREE.SphereGeometry(1, 24, 16), 1, SHELL, shell); ball(new THREE.SphereGeometry(1, 18, 10), 0.80, BAND, shell, -0.052, -0.048); // shell and chin
  ball(new THREE.SphereGeometry(1, 18, 5, Math.PI * 1.5 - 1.45, 2.9, 1.08, 0.62), 1.014, VISOR, rm(0.12)); ball(new THREE.SphereGeometry(1, 28, 2, 0, Math.PI * 2, Math.PI / 2 - 0.15, 0.30).rotateZ(Math.PI / 2), 1.007, BAND, shell); // visor, band over the crown
  b.add(limb(V(x + 0.005, 0.86, 0.315), V(x + 0.015, 0.95, 0.295), 0.052), { color: SKIN, id: cloth });
  b.add(limb(V(x, 0.62, 0.300), V(x, 0.785, 0.305), 0.150, 0.68, 14), { color: JACKET, id: cloth });
  b.add(limb(V(x - 0.180, 0.862, 0.315), V(x + 0.180, 0.862, 0.315), 0.072), { color: YOKE, id: cloth }); // shoulders
  const c = Math.cos(WHEEL.tilt), s = Math.sin(WHEEL.tilt); for (const k of [-1, 1]) { // hands at a quarter to three, just above the middle of the wheel
    const u = 0.035, hand = V(x + k * WHEEL.R * 0.98, WHEEL.p.y + u * c + 0.022 * s, WHEEL.p.z - u * s + 0.022 * c), sh = V(x + k * 0.222, 0.845, 0.295), el = V(x + k * 0.240, 0.715, 0.045);
    b.add(limb(sh, el, 0.049), { color: YOKE, id: cloth }); b.add(limb(el, hand, 0.037), { color: JACKET, id: cloth }); b.add(limb(hand.clone().add(V(0, 0.020, -0.010)), hand.clone().add(V(0, -0.022, 0.006)), 0.030, 1, 8), { color: GLOVE, id: cloth });
  }
  const g = b.build({ id: true }), col = g.attributes.color, a = new Float32Array(col.count * 3); for (let i = 0; i < col.count; i++) { const r = col.getX(i), k = r > 0.6 ? 0.95 : 1; a[i * 3] = r * k; a[i * 3 + 1] = col.getY(i) * k; a[i * 3 + 2] = col.getZ(i) * k; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); // the light of the cabin decides (uCabL)
  const m = M.few?.mesh(g, M.cabin) ?? new THREE.Mesh(g, M.cabin); m.name = 'vozač'; m.receiveShadow = true; m.castShadow = false;
  let tilt = 0; const P = V(x, 0.60, 0.30); /** head and shoulders lean into the bend, g = sideways acceleration to the right in g; the whole figure turns about the hips, at most 5 degrees: the hands move by 2 cm */ m.lean = (g, h) => { tilt += (Math.max(-1, Math.min(1, g)) * -0.087 - tilt) * (1 - Math.exp(-5 * h)); const c = Math.cos(tilt), s = Math.sin(tilt); m.rotation.z = tilt; m.position.set(P.x - (P.x * c - P.y * s), P.y - (P.x * s + P.y * c), 0); }; return m;
}
