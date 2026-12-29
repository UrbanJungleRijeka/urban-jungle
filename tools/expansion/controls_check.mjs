// Run node tools/expansion/controls_check.mjs after baking roads and urban props.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeParkingTest } from './parking_check.mjs';
import { createControls } from '../../src/world/expansion/controls.js';
import { createRailings } from '../../src/world/expansion/railings.js';

const {ctx, api, roads, roadTiles, parking, flora} = makeParkingTest();
const data = JSON.parse(gunzipSync(readFileSync('public/data/expansion/controls.bin')));
const rows = Object.values(data.tiles).flat();
const marks = rows.filter(r=>['zebra','stop','lights','give_way','bus'].includes(r[0]));
for(const [kind,x,z,dx,dz,w,info] of rows) {
  assert(api.outside(x,z) && Math.abs(Math.hypot(dx,dz)-1)<.00001 && w>0);
  if (kind==='arrows') {
    assert(info[1].length<=info[0] && info[1].every(b=>b>=0 && b<=7));
    assert(!marks.some(m=>Math.hypot(m[1]-x,m[2]-z)<7.98),'Arrow in a crossing or bus bay');
  }
}
function nearby(x,z,kind,dist) {
  return rows.filter(r=>r[0]===kind && Math.hypot(r[1]-x,r[2]-z)<dist);
}
for (const [x,z] of [[-2632,-1182],[-2814,-1190],[-2115,-1002]]) {
  const arms=nearby(x,z,'lights',38);
  assert(arms.length>=3);
  assert.equal(new Set(arms.map(r=>r[6][1])).size,1,'Opposing signal clocks do not match');
  assert.equal(new Set(arms.map(r=>r[6][2])).size,2,'Conflicting approaches have simultaneous greens');
  assert(nearby(x,z,'zebra',38).length>0);
}
assert.equal(nearby(-2721,-1186,'bus',3)[0][6][0],'Toretta');
assert.deepEqual(nearby(-2600,-1181,'arrows',5)[0][6],[5,[1,2,6]]);
// Only the pixel operations are stubbed. The WebGL smoke test renders the actual atlas.
const noPixels=new Proxy({}, {get:()=>()=>{}});
globalThis.document={createElement:()=>({getContext:()=>noPixels})};
const signs=createControls(ctx,data,api,roads,ctx.colliders);
const rails=createRailings(ctx,roadTiles,api,ctx.colliders);
let tiles=0, heads=0, triangles=0;
for(const key of Object.keys(data.tiles)){
  const g=signs.build(...key.split(',').map(Number));
  if(!g) continue;
  tiles++;
  for(const {geometry:geo} of g.children){
    assert(geo.userData.tile);
    for(const a of Object.values(geo.attributes)) assert(a.array.every(Number.isFinite));
    const {position,uv,lightCode}=geo.attributes;
    assert(uv.array.every(v=>v>=0 && v<=1));
    assert.equal(position.count,lightCode.count);
    assert(geo.index.array.every(v=>v<position.count));
    triangles+=geo.index.count/3;
    heads+=lightCode.array.reduce((sum,v)=>sum+(v>0),0)/12;
    geo.dispose();
  }
}
assert(tiles>200 && heads>110 && triangles>10000);
signs.dispose(); rails.dispose(); parking.dispose(); flora.dispose(); roads.dispose();
console.log({tiles,heads,triangles,records:rows.length});
