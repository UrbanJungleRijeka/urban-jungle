// Offline check of seeded car placements and core vehicle pool compatibility.
// Run from the project root after baking vegetation, roads and terrain.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { createSurface } from '../../src/world/expansion/surface.js';
import { createRoads } from '../../src/world/expansion/roads.js';
import { createFlora } from '../../src/world/expansion/flora.js';
import { createParking } from '../../src/world/expansion/parking.js';
import { Colliders } from '../../src/core/collide.js';

import { Pool, view } from '../../src/world/props/kit.js';
import { pathToFileURL } from 'node:url';

// Use the same placement pipeline and dimensions as the game. Simple mock
// geometry makes the renderer's instance buffers testable without WebGL.
export function makeParkingTest() {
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
  api.green=flora.green;api.paved=flora.paved;
  const before=ctx.colliders.count;
  const candidates=data('parking');
  const blank=createParking(ctx,candidates,api,ctx.colliders);
  assert.equal(blank.count,0);blank.dispose();
  const h=gunzipSync(fs.readFileSync('public/data/vehicles.bin'));
  const models=JSON.parse(h.subarray(4,4+h.readUInt32LE())).filter(m=>m.dim);
  const material=new THREE.MeshBasicMaterial();
  const pools=['veh_shade',...models.flatMap(m=>['','_glass','_cast'].map(s=>'veh_'+m.name+s))].map(name=>{
    const pool=new Pool(name,[{geo:new THREE.BoxGeometry(),max:205}],material);
    pool.add(0,0,0);pool.finalize(new THREE.Group());
    return pool;
  });
  ctx.mods.props={pools};
  const start=performance.now();
  const parking=createParking(ctx,candidates,api,ctx.colliders);
  return {ctx,api,roads,roadTiles,parking,flora,pools,candidates,models,before,start};
}

if (import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {ctx,api,roads,parking,flora,pools,candidates,models,before,start}=makeParkingTest();
  console.log('cars',parking.count,'ms',performance.now()-start);
  assert.equal(ctx.colliders.count-before,parking.count*4);
  const group=ctx.scene.getObjectByName('Regional parked vehicles');
  let ztc=0,zvon=0,vans=0,nearest=Infinity,wet=0,core=0,modelsUsed=0,unpaved=0;
  for(const m of group.children) {
    if(!models.some(q=>'props:regional_veh_'+q.name===m.name)) continue;
    modelsUsed++;
  }
  const seen=new Set();
  for (const list of ctx.colliders.grid.values()) for (const o of list) {
    if (o.kind!=='parked'||seen.has(o)) continue;
    seen.add(o);
    if (o.ax>-2805&&o.ax<-2661&&o.az<-1164&&o.az>-1182) ztc++;
    if (api.paved(o.ax,o.az)<.19) unpaved++;
    if (!api.outside(o.ax,o.az)) core++;
    if (api.coast(o.ax,o.az)<=0) wet++;
    for (let k=0;k<=8;k++) {
      const x=o.ax+(o.bx-o.ax)*k/8,z=o.az+(o.bz-o.az)*k/8,r=api.road(x,z);
      if (!r)continue;
      if (k===0 && r.name?.toLowerCase().includes('zvonimir')) zvon++;
      nearest=Math.min(nearest,r.d-r.w*.5);
    }
  }
  let paint=0;
  for (const k of Object.keys(candidates)) {
    const mesh=parking.build(...k.split(',').map(Number),true);
    if (!mesh) continue;
    assert(mesh.geometry.userData.tile && mesh.geometry.attributes.position.array.every(Number.isFinite));
    paint+=mesh.geometry.index.count/3;
    mesh.geometry.dispose();
  }
  ztc/=4;zvon/=4;
  console.log({ztc,zvon,core,wet,nearest,modelsUsed,paint,unpaved});
  Object.assign(view,{x:-2770,z:-1182,all:true});
  parking.update(view.x,view.z);
  for (const m of group.children) {
    assert(m.instanceMatrix.array.every(Number.isFinite));
    if (m.name.endsWith('veh_van')) vans+=m.count;
  }
  console.log('Visible vans',vans);
  assert(ztc>15 && modelsUsed>=6 && paint>0 && wet===0 && core===0 && nearest>.6);
  assert(pools.every(p=>p.meshes[0].a===p.lods[0].geo.attributes.aux));
  parking.dispose(); flora.dispose(); roads.dispose();
  assert(!ctx.scene.getObjectByName('Regional parked vehicles'));
}
