// Check the Zvonimirova corridor, especially the oblique D403 merge and the
// climbing side streets. Run node tools/expansion/junction_check.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRoads } from '../../src/world/expansion/roads.js';

const data = JSON.parse(gunzipSync(fs.readFileSync('public/data/expansion/roads.bin')));
const ctx = { textures:{pbr:()=>({})}, shared:{uWet:{value:0}} };
const api = { wall(){}, base:()=>0 };
const roads = createRoads(ctx,data,api);
api.road = roads.sample;
const rows = Object.values(data).flat().filter(q=>q[2] === 'Zvonimirova ulica');
assert(rows.length > 10);
const tiles = new Set(), cell = 4;
const hash = (x,z) => Math.floor(x/cell)*1e5 + Math.floor(z/cell);
const surfaces = new Map();
for (const row of rows) {
  for (const [x,,z] of row[6]) for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) {
    tiles.add([Math.floor(x/384)+i, Math.floor(z/384)+j].join(','));
  }
}
for (const name of tiles) {
  const tile = roads.build(...name.split(',').map(Number),true);
  if (!tile) continue;
  const g = tile.getObjectByName('Expansion roads').geometry;
  const { position:p, paint } = g.attributes;
  assert.equal(p.count,paint.count);
  assert(p.array.every(Number.isFinite));
  const indices = g.index.array;
  for (let i=0;i<indices.length;i+=3) {
    const [a,b,c] = [indices[i],indices[i+1],indices[i+2]];
    const x = p.getX(a), z = p.getZ(a);
    const u = p.getX(b)-x, v = p.getZ(b)-z, w = p.getX(c)-x, t = p.getZ(c)-z;
    const determinant = u*t-v*w;
    if (determinant>=-1e-8) continue;  // top faces only
    const tri = {x,z,u,v,w,t,determinant, h0:p.getY(a),h1:p.getY(b),h2:p.getY(c)};
    const left = Math.floor((x+Math.min(0,u,w))/cell), right = Math.floor((x+Math.max(0,u,w))/cell);
    const top = Math.floor((z+Math.min(0,v,t))/cell), bottom = Math.floor((z+Math.max(0,v,t))/cell);
    for (let k=left;k<=right;k++) for (let l=top;l<=bottom;l++) {
      const id = k*1e5+l;
      if (!surfaces.has(id)) surfaces.set(id,[]);
      surfaces.get(id).push(tri);
    }
  }
  tile.traverse(o=>o.geometry?.dispose());
}
let tests=0,overlaps=0,holes=0,step=0;
for (const q of rows) {
  const points=q[6];
  for (let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], d=Math.hypot(b[0]-a[0], b[2]-a[2]);
    const dx=(b[0]-a[0])/d, dz=(b[2]-a[2])/d;
    for (const offset of [-.38,-.22,.013,.22,.38]) {
      let last;
      for (let m=.107; m<d; m+=.2) {
        const x=a[0]+m*dx-offset*dz*q[0], z=a[2]+m*dz+offset*dx*q[0];
        const h=roads.sample(x,z,a[1]+(b[1]-a[1])*m/d);
        assert(h && Number.isFinite(h.y));
        if (last!==undefined) step=Math.max(step,Math.abs(h.y-last));
        last=h.y;
        let hits=0;
        for (const p of surfaces.get(hash(x,z)) ?? []) {
          const X=x-p.x, Z=z-p.z;
          const s=(X*p.t-Z*p.w)/p.determinant, t=(Z*p.u-X*p.v)/p.determinant;
          if (s>=0 && t>=0 && s+t<1 && Math.abs(p.h0*(1-s-t)+p.h1*s+p.h2*t-h.y)<1.5) hits++;
        }
        tests++;
        if (hits>1) overlaps++;
        if (!hits) holes++;
      }
    }
  }
}
console.log({ tests, overlaps, holes, maxStepAt20cm:step });
assert(overlaps < tests*.001 && holes < tests*.001, 'Overlapping or open approaches');
assert(step<.06, 'Abrupt junction grade');
roads.dispose();