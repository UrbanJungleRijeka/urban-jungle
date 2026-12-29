// Offline geometry and collision regression. Run from the repository root.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { Colliders } from '../../src/core/collide.js';
import { createRoads } from '../../src/world/expansion/roads.js';
import { createSurface } from '../../src/world/expansion/surface.js';
import { createBuildings } from '../../src/world/expansion/buildings.js';

// Only shader inputs are stubbed. Geometry still samples the live terrain
// and roads, including the different setbacks on either side of the mall.
THREE.TextureLoader.prototype.load = () => new THREE.Texture();
const read = file => fs.readFileSync('public/data/expansion/' + file);
const data = name => JSON.parse(gunzipSync(read(name + '.bin')));
const terrain = gunzipSync(read('terrain.bin'));
const tiles = data('buildings'), streets = data('roads'), rows = Object.values(tiles).flat();
const city = JSON.parse(fs.readFileSync('public/data/city.json'));
const perimeter = rows.reduce((total, row) => row.slice(10).reduce((n, r) => n + r.length / 2, total), 0);
const ctx = {
  city, scene: new THREE.Scene(), quality: {}, mods: {}, shared: {},
  ground: { heightAt: () => 3 }, textures: { pbr: () => ({}), tex: () => new THREE.Texture() },
};
for (const phone of [false, true]) {
  ctx.quality = { name: phone ? 'low' : 'ultra', phone };
  ctx.colliders = new Colliders();
  const api = createSurface(ctx, JSON.parse(read('region.json')),
    terrain.buffer.slice(terrain.byteOffset, terrain.byteOffset + terrain.byteLength));
  const roads = createRoads(ctx, streets, api);
  api.road = roads.sample;
  const before = ctx.colliders.count;
  const homes = createBuildings(ctx, tiles, api);
  assert.equal(ctx.colliders.count - before, perimeter);
  // Service lanes split ZTC into sections that must all share the main
  // frontage treatment, even when a short section has no long wall.
  const mall = rows.filter(r => r[0] === 1947335230);
  assert(mall.length && mall.every(r => r.commercial));
  assert(rows.filter(r => r[1] === 3 && r[3] >= 27).length >= 2, 'missing tower pair');
  for (const near of phone ? [true] : [false, true]) {
    let triangles = 0;
    for (const key of Object.keys(tiles)) {
      const group = homes.build(...key.split(',').map(Number), near);
      assert(group.children.length > 0 && group.children.length <= 2, key);
      for (const mesh of group.children) {
        const g = mesh.geometry;
        assert(g.userData.tile, key);
        for (const attr of Object.values(g.attributes)) {
          if (attr.array instanceof Float32Array) assert(attr.array.every(Number.isFinite), key);
        }
        assert(g.index.array.every(v => v < g.attributes.position.count), key);
        triangles += g.index.count / 3;
        g.dispose();
      }
    }
    assert.equal(ctx.colliders.count - before, perimeter, 'LOD reload duplicated walls');
    console.log({ phone, near, triangles, perimeter, tiles: Object.keys(tiles).length });
  }
  homes.dispose();
  roads.dispose();
}
