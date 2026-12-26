// node tools/parking_lod_test.mjs
// Approach and leave a parked car. Even on the last frame before a refill,
// every pixel belongs to one body and the cabin pixels also get a pane.
// Low and phones change hard, without aFade: they have nothing to check here.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Pool, setView } from '../src/world/props/kit.js';
import { vehicleLevels, STEP } from '../src/world/props/vehicles/index.js';
import { PRESETS } from '../src/core/quality.js';

const cam = new THREE.PerspectiveCamera(60, 16 / 9);
const scene = new THREE.Scene();
const smooth = (d, a, b) => THREE.MathUtils.smoothstep(d, a, b);
function pool(name, n, quality) {
  const lods = Array.from({ length: n }, () => ({ geo: new THREE.BufferGeometry(), max: 250 }));
  const p = new Pool(name, vehicleLevels(name, lods, quality), new THREE.MeshBasicMaterial());
  p.add(0, 0, 0);
  p.finalize(scene);
  return p;
}
function coverage({ im }, distance) {
  if (!im.count) return 0;
  const [a, b, c, d] = im.geometry.attributes.aFade.array;
  return smooth(distance, a, b) - smooth(distance, c, d);
}
for (const quality of Object.values(PRESETS).filter(q => q.post)) for (const name of ['veh_hatch', 'veh_maxi']) {
  const body = pool(name, 4, quality);
  const glass = pool(name + '_glass', 1, quality);
  for (let z = 0; z <= 160; z++) {
    cam.position.z = z;
    cam.updateMatrixWorld();
    setView(cam);
    body.fill();
    glass.fill();
    for (let d = Math.max(0, z - STEP); d <= z + STEP; d += 0.25) {
      const weights = body.meshes.map(m => coverage(m, d));
      const cabin = weights.slice(0, -2).reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(weights.reduce((a, b) => a + b, 0) - 1) < 1e-6);
      assert.equal(cabin, coverage(glass.meshes[0], d));
      if (name === 'veh_hatch' && d <= 9) assert.equal(cabin, 1);
    }
  }
}
console.log('Parking fades and glass coverage passed for medium, high and ultra.');
