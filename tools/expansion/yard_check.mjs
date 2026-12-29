// Offline regression test for tank groups, using the current road and solid data.
// Run from the project root after baking vegetation, roads and terrain.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { createSurface } from '../../src/world/expansion/surface.js';
import { createRoads } from '../../src/world/expansion/roads.js';
import { createFlora } from '../../src/world/expansion/flora.js';
import { createYards } from '../../src/world/expansion/yards.js';
import { Colliders } from '../../src/core/collide.js';

const read = file => fs.readFileSync('public/data/expansion/' + file);
const data = name => JSON.parse(gunzipSync(read(name + '.bin')));
const meta = JSON.parse(read('region.json'));
const city = JSON.parse(fs.readFileSync('public/data/city.json'));
const terrain = gunzipSync(read('terrain.bin'));
const tiles = data('flora');
const ctx = {
  city, colliders: new Colliders(), scene: new THREE.Scene(), quality: { name: 'ultra' }, mods: {},
  ground: { heightAt: () => 3 }, textures: { pbr: () => ({}), tex: file => file }, shared: { uWet: { value: 0 } },
};
const api = createSurface(ctx, meta, terrain.buffer.slice(terrain.byteOffset, terrain.byteOffset + terrain.byteLength));
const roadTiles=data('roads'), houses=data('buildings');
const roads = createRoads(ctx,roadTiles,api);
api.road = roads.sample;

for (const rows of Object.values(houses)) for (const row of rows) {
  const y=api.height(row[8]/10,row[9]/10);
  for (const flat of row.slice(10)) for (let k=0;k<flat.length;k+=2) {
    const j=(k+2)%flat.length;
    api.wall(flat[k]/10,flat[k+1]/10,flat[j]/10,flat[j+1]/10,y-2,y+row[2]/10+2);
  }
}
const flora=createFlora(ctx,tiles,api);
const before=ctx.colliders.count;
const yards=createYards(ctx,roadTiles,houses,api,ctx.colliders);
console.log('Rack connections',yards.links);
for (const detail of [true,false]) {
  let triangles=0, touched=0, min=Infinity, max=0, n=0, below=0;
  for (const key of Object.keys(houses)) {
    const [i,j]=key.split(',').map(Number);
    const mesh=yards.build(i,j,detail);
    if (!mesh) continue;
    assert(mesh.isMesh && mesh.geometry.userData.tile);
    n++;
    const p=mesh.geometry.attributes.position.array;
    assert(p.every(Number.isFinite));
    triangles+=mesh.geometry.index.count/3;
    max=Math.max(max,mesh.geometry.index.count/3);
    for(let k=0;k<p.length;k+=3) {
      const x=p[k], z=p[k+2], r=api.road(x,z);
      if (r) {
        min=Math.min(min,r.d-.5*r.w);
        if (r.d<.5*r.w+1.5) touched++;
      }
      if (api.coast(x,z)<=0) below++;
    }
    mesh.geometry.dispose();
  }
  console.log({detail,n,triangles,max,touched,min,below});
  assert(n>=5 && triangles>0 && touched===0 && below===0);
}
assert.equal(before,ctx.colliders.count);
yards.dispose(); flora.dispose(); roads.dispose();
