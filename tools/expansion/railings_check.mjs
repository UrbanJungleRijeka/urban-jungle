// Check the full terrain-derived barrier layer with parking and trees present.
import assert from 'node:assert/strict';
import {createRailings} from '../../src/world/expansion/railings.js';
import {makeParkingTest} from './parking_check.mjs';

const {ctx,api,roads,roadTiles,parking,flora}=makeParkingTest();
const begin=performance.now(),walls=ctx.colliders.count;
const rails=createRailings(ctx,roadTiles,api,ctx.colliders);
console.log('barriers',rails.count,rails.metres,'m,',performance.now()-begin,'ms');
assert.equal(ctx.colliders.count-walls,rails.count);
const seen=new Set();
let min=Infinity,exposed=0,local=0;
for (const list of ctx.colliders.grid.values()) for (const o of list) {
  if (o.kind!=='barrier'||seen.has(o)) continue;
  seen.add(o);
  for (let k=0;k<=8;k++) {
    const x=o.ax+(o.bx-o.ax)*k/8,z=o.az+(o.bz-o.az)*k/8;
    const r=api.road(x,z);
    if (!r || r.layer) continue;
    const edge=r.d-r.w*.5;
    min=Math.min(min,edge);
    if (r.name?.toLowerCase().includes('zvonimir'))exposed++;
    if (Math.hypot(x+2087,z+986)<155){
      local++;

    }
  }
}
console.log({min,exposed:exposed/9,local:local/9});
for(const detail of [true,false]){
  let max=0,triangles=0,tiles=0;
  for (const key of Object.keys(roadTiles)) {
    const mesh=rails.build(...key.split(',').map(Number),detail);
    if (!mesh) continue;
    assert(mesh.geometry.userData.tile && mesh.geometry.attributes.position.array.every(Number.isFinite));
    triangles+=mesh.geometry.index.count/3;
    max=Math.max(max,mesh.geometry.index.count/3);
    tiles++;mesh.geometry.dispose();
  }
  console.log({detail,tiles,triangles,max});
}
assert.equal(ctx.colliders.count-walls,rails.count);
assert(min>.4 && local>10 && exposed>45 && rails.count>1000);
rails.dispose();parking.dispose();flora.dispose();roads.dispose();
