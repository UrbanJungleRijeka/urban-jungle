// Offline regression test for tools/expansion/flora.py and streamed placement.
// Run from the project root after baking vegetation, roads and terrain.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { createSurface } from '../../src/world/expansion/surface.js';
import { createRoads } from '../../src/world/expansion/roads.js';
import { createFlora } from '../../src/world/expansion/flora.js';
import { createTerrain } from '../../src/world/expansion/terrain.js';
import { view } from '../../src/world/props/kit.js';

const read = file => fs.readFileSync('public/data/expansion/' + file);
const data = name => JSON.parse(gunzipSync(read(name + '.bin')));
const meta = JSON.parse(read('region.json'));
const city = JSON.parse(fs.readFileSync('public/data/city.json'));
const terrain = gunzipSync(read('terrain.bin'));
const tiles = data('flora');
const ctx = {
  city, scene: new THREE.Scene(), quality: { name: 'ultra' }, mods: {},
  ground: { heightAt: () => 3 }, textures: { pbr: () => ({}), tex: file => file }, shared: { uWet: { value: 0 } },
};
const api = createSurface(ctx, meta, terrain.buffer.slice(terrain.byteOffset, terrain.byteOffset + terrain.byteLength));
api.wall = () => {};
const roads = createRoads(ctx, data('roads'), api);
api.road = roads.sample;

const solids = new Set();
api.tree = (x,z,r,a,b) => {
  assert(Number.isFinite(r+a+b) && r>0 && a<b);
  solids.add(Math.fround(x) + ',' + Math.fround(z));
};
function drop(group) {
  group.traverse(o => {
    if (o.geometry?.userData.tile) o.geometry.dispose();
    if (o.isInstancedMesh) o.dispose();
  });
}

let plants = 0, count = 0, largest = 0, dense;
const layer = createFlora(ctx,tiles,api);
api.green=layer.green; api.paved=layer.paved; api.housing=()=>0;
const terrainLayer=createTerrain(ctx,api);
const channels=[0,0,0,0];
const tmp = new Uint8Array(8);
for (const key of Object.keys(tiles)) {
  const [i,j] = key.split(',').map(Number);
  const x = i * meta.tile, z = (j+.5) * meta.tile;
  const left = layer.paved(x-.001,z), right = layer.paved(x+.001,z);
  assert(left>=0 && left<=1 && Math.abs(left-right)<.001);
  layer.terrainCover(x-.001,z,tmp,0);
  layer.terrainCover(x+.001,z,tmp,4);
  for(let k=0;k<4;k++) assert(Math.abs(tmp[k]-tmp[k+4])<=1);
  if (tiles[key][3]) {
    const bytes=Buffer.from(tiles[key][3],'base64');
    assert.equal(bytes.length,48*48);
    for(const byte of bytes) for(let k=0;k<4;k++) channels[k]+=byte>>>(2*k)&2 ? 1 : 0;
  }
  const group = layer.build(i,j,false);
  if (!group) continue;
  count++;
  // Props are absent in this part of the test. The fallback mesh uses
  // exactly the same sampling, masking and road clearance as the real trees.
  for (const mesh of group.children) {
    plants += mesh.count;
    if (mesh.count>largest) { largest=mesh.count; dense=[i,j]; }
    const a=mesh.instanceMatrix.array;
    for (let k=0;k<a.length;k+=16) {
      const x=a[k+12], y=a[k+13], z=a[k+14];
      assert(Number.isFinite(x+y+z) && api.outside(x,z));
      const r=api.road(x,z);
      assert((!r || r.d>=r.w/2+1.399) && api.coast(x,z)>0);
      if (a[k+5]>3) solids.delete(x+','+z);
    }
  }
  drop(group);
}
assert(layer.solids>0 && layer.solids<50000 && !solids.size);
assert(count>900 && plants>100000);
assert.equal(layer.paved(0,0),0);
let pavedArea=0;
for (const [i,j] of meta.cells) {
  for (let u=4;u<meta.tile;u+=8) for (let v=4;v<meta.tile;v+=8) {
    if(layer.paved(i*meta.tile+u,j*meta.tile+v)>=.5) pavedArea+=64;
  }
}
assert(pavedArea>10e6 && pavedArea<55e6);
console.log('Likely hard surfaces in new area, km²',pavedArea/1e6);
console.log({tilesWithPlants: count, plants, solidTrunks: layer.solids});
assert(channels.every(n=>n>5000));
console.log('Strong 8 m classes (managed, limestone, scrub, hardstand)',channels);
for(const [i,j,step] of [[-13,-4,3],[5,-1,8],[-1,-11,24],[-4,0,3]]) {
  const mesh=terrainLayer.build(i,j,step);
  const a=mesh.geometry.attributes;
  assert.equal(a.surfaceClass.count,a.position.count);
  assert(a.surfaceClass.normalized && a.surfaceClass.itemSize===4);
  assert(a.position.array.every(Number.isFinite));
  const shader={...THREE.ShaderLib.standard,uniforms:{}};
  mesh.material.onBeforeCompile(shader);
  for(const name of ['surfaceClass','vCover'])assert(shader.vertexShader.includes(name));
  for(const name of ['limestone','hardstand','jointPx','closeUp'])assert(shader.fragmentShader.includes(name));
  for(const k of ['turf','grit','stone','slab','yardTar','pathStones'])assert(shader.uniforms[k].value);
  mesh.geometry.dispose();
}
terrainLayer.dispose();
layer.dispose();

// Exercise near/far membership, sharing and eviction without a WebGL context.
// This verifies the actual game pool code using an inexpensive geometry stand-in.
const geo = new THREE.BoxGeometry();
const src = {
  lods: [{geo,max:25},{geo,max:57},{geo,max:120}], casts:[{geo,max:52}],
  mt:{solo:new THREE.MeshStandardMaterial(),depth:new THREE.MeshDepthMaterial(),sun:new THREE.MeshDepthMaterial()},
};
ctx.mods.props = { flora: {
  MID:120, imp:{mat:new THREE.MeshStandardMaterial()}, pools:{oak_d:src},
  atlas:{rows:[{h:10,w:4}],row:{oak_d:0}},
}};
const native=createFlora(ctx,tiles,api), groups=[];
for (let j=dense[1]-1;j<=dense[1]+1;j++) for (let i=dense[0]-1;i<=dense[0]+1;i++) {
  const group=native.build(i,j,true);
  if (group) groups.push(group);
}
const visible = () => {
  let n=0;
  ctx.scene.traverse(m=>{if(m.visible && m.isInstancedMesh && m.name!=='expansion:verge')n+=m.count;});
  return n;
};
// Every level must be drawn: once the one from 57 m on was passed over, and
// trees vanished there until the car was near. Each level reaches 5 m farther.
const levels = [0,0,0];
view.all=true;
view.z=(dense[1]+.5)*meta.tile;
for (let s=0;s<meta.tile;s+=3) {
  view.x=(dense[0]+.5)*meta.tile+s;
  native.update(view.x,view.z);
  assert(visible()>0);
  ctx.scene.traverse(m => {
    if (!m.isInstancedMesh || !m.name.startsWith('props:district-') || m.name.endsWith(':s')) return;
    for (let k=0;k<m.count*16;k+=16) {
      const d = Math.hypot(m.instanceMatrix.array[k+12]-view.x, m.instanceMatrix.array[k+14]-view.z);
      if (d<25) levels[0]++; else if (d>31 && d<57) levels[1]++; else if (d>63 && d<105) levels[2]++;
    }
  });
}
console.log('Trees drawn near, in the middle and from 63 to 105 m',levels);
assert(levels.every(n => n>0));
groups.forEach(drop);
native.update(view.x,view.z);
assert.equal(visible(),0);
let vergeTotal=0;
for (const [x,z] of [[-8056,-2574],[1848,-193],[-6,-3996],[9251,3269],[-3222,-7300]]) {
  view.x=x; view.z=z;
  native.update(x,z);
  const patch=ctx.scene.getObjectByName('expansion:verge');
  assert(patch.count<=5200);
  vergeTotal+=patch.count;
  const a=patch.instanceMatrix.array;
  for(let k=0;k<patch.count*16;k+=16) {
    const q=api.road(a[k+12],a[k+14]);
    assert(q && q.d-q.w/2>2.09);
  }
}
assert(vergeTotal>0);
console.log('Verge grass clumps in five views',vergeTotal);
native.dispose(); roads.dispose();
assert.equal(ctx.scene.children.length,0);
console.log('Native tree pools crossed a tile boundary and unloaded cleanly.');
