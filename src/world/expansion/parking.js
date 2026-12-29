// Regional parking uses the same vehicles, shaders, glass, contact shade and
// LOD thresholds as the centre. Only the instance data and colliders are new.
import * as THREE from 'three';
import { view } from '../props/kit.js';
import { once } from './share.js';

// Half width, front and rear overhang from the axle midpoint, height, half wheelbase.
// Match the baked meshes in vehicles.bin. Local -Z is forward.
const sizes = {
  mini: [.80,1.83,1.76,1.48,1.16], hatch: [.88,2.17,2.06,1.45,1.31],
  estate: [.895,2.22,2.42,1.45,1.35], suv: [.905,2.15,2.13,1.585,1.31],
  van: [.9,2.18,2.22,1.82,1.36], old: [.79,1.82,1.75,1.39,1.17],
  sedan: [.86,2.15,2.05,1.42,1.29], cross: [.895,2.13,2.1,1.53,1.3],
};
const mix = ['hatch','mini','hatch','estate','sedan','cross','suv','van','mini','hatch','old','estate','sedan'];
const paint = [0xe3e1dc,0xd3d5d4,0xcacccd,0x939698,0x55595e,0x6e7276,0x23262a,0x141619,0x18233a,
  0x7c0d0e,0x1b3557,0x465e70,0xb3a78e,0x24402f,0x6a0a0c,0x9da2a5,0xe2e1dc,0x303338];

function fleet(ctx) {
  const sources = new Map((ctx.mods.props?.pools || []).map(p=>[p.name,p]));
  const names = mix.filter(n=>sources.get('veh_'+n)?.lods[0]?.geo);
  const pools = new Map(), group = new THREE.Group();
  group.name = 'Regional parked vehicles';
  function pool(name) {
    if (pools.has(name)) return pools.get(name);
    const src = sources.get(name);
    if (!src?.lods[0]?.geo) return null;
    const lods = src.lods.map(l=>{
      // Share immutable vertex buffers. Never overwrite the centre's 'aux'.
      const geo = new THREE.BufferGeometry();
      for (const [k,v] of Object.entries(l.geo.attributes)) if (k!=='aux') geo.setAttribute(k,v);
      geo.setIndex(l.geo.index);
      geo.boundingSphere = l.geo.boundingSphere ?? (geo.attributes.position.isGLBufferAttribute || !geo.attributes.position.array.length ? new THREE.Sphere(new THREE.Vector3(), 4) : null);
      return {...l,geo,cap: l.max>110 ? 480 : 180};
    });
    const p = new src.constructor('regional_'+name,lods,src.material,{near:src.near,size:4});
    pools.set(name,p);
    return p;
  }
  // Phones: the cars of a square come and go with it (squares.js).
  const squares = new Map();
  function gather() {
    const lists = new Map();
    for (const rows of squares.values()) for (const [name,m,u,v,t,w] of rows) {
      if (!lists.has(name)) lists.set(name,[]);
      lists.get(name).push({m,u,v,t,w});
    }
    for (const name of new Set([...pools.keys(),...lists.keys()])) {
      const p = pool(name), items = lists.get(name) ?? [];
      if (!p) continue;
      if (items.length) {
        p.items = items; p._sort();
        if (!p.meshes.length) p._meshes(group);
      } else { p.n = 0; p.cells = new Float32Array(0); for (const {im,pre} of p.meshes) { im.count = 0; im.visible = false; if (pre) { pre.count = 0; pre.visible = false; } } }
    }
    if (!group.parent && group.children.length) ctx.scene.add(group);
    px = Infinity;
  }
  // Several squares come or go in one go: their cars are sorted once, right after it.
  let later = false;
  const put = (key,rows) => { if (rows) squares.set(key,rows); else if (!squares.delete(key)) return; if (!later) { later = true; queueMicrotask(() => { later = false; gather(); }); } };
  function finish() {
    for (const p of pools.values()) p.finalize(group);
    if (group.children.length) ctx.scene.add(group);
  }
  let px=Infinity,pz=Infinity,fx=0,fz=0,half=0;
  function update(x,z) {
    if (Math.abs(px-x)+Math.abs(pz-z)<1.9 && view.fx*fx+view.fz*fz>.99 && Math.abs(half-view.half)<.04) return;
    px=x; pz=z; fx=view.fx; fz=view.fz; half=view.half;
    for (const p of pools.values()) p.fill();
  }
  function dispose() {
    group.removeFromParent();
    for (const p of pools.values()) for (const {im} of p.meshes) {
      im.dispose();
      const geo=im.geometry;
      geo.setIndex(null);
      for (const name of Object.keys(geo.attributes)) if (name!=='aux') geo.deleteAttribute(name);
      geo.dispose();
    }
    pools.clear();
  }
  return {names,pool,finish,update,dispose,put};
}

// Interpolate the same 3 m triangles as the near terrain, including the
// clearance below road decks. The analytic surface alone leaves wheels in air.
function contact(api) {
  const cache = new Map();
  function vertex(x,z) {
    const key=x*65536+z;
    if (cache.has(key)) return cache.get(key);
    const r=api.road(x,z);
    let y=api.shaped(x,z,r);
    if (r) y-=.14*Math.min(1,Math.max(0,1-Math.min(r.d-.5*r.w,api.road.patched?.(x,z)??99)/1.8));
    cache.set(key,y);
    return y;
  }
  const floor = (x,z)=>{
    const i=3*Math.floor(x/3),j=3*Math.floor(z/3),u=(x-i)/3,v=(z-j)/3;
    const a=vertex(i,j),b=vertex(i+3,j),c=vertex(i,j+3),d=vertex(i+3,j+3);
    if (Math.abs(a-d)<Math.abs(b-c)) return a*(1-Math.max(u,v))+d*Math.min(u,v)+(u>v?b:c)*Math.abs(u-v);
    return u+v<=1 ? a*(1-u-v)+b*u+c*v : d*(u+v-1)+b*(1-v)+c*(1-u);
  };
  floor.clear=()=>cache.clear();
  return floor;
}

export function createParking(ctx,tiles,api,solids,own=null) {
  // own: the one square whose cars are drawn. Those just outside it are here for their walls only.
  const cars=once(ctx,'parking',()=>fleet(ctx)), drawn=own && [], floor=contact(api), bays=new Map(), scratch=[];
  const X=new THREE.Vector3(),Y=new THREE.Vector3(),Z=new THREE.Vector3();
  const M=new THREE.Matrix4(),B=new THREE.Matrix4(),S=new THREE.Vector3();
  const mark=once(ctx,'bays',()=>new THREE.MeshStandardMaterial({color:0xc2bfae,roughness:.93,polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-2,side:THREE.DoubleSide}));
  let count=0;
  function fits(x,z,y,dx,dz,hl,w) {
    for (const o of solids.query(x,z,3.8,y-.3,y+1.9,scratch)) {
      if (o.t===1) {
        const a=o.x-x,b=o.z-z;
        if (Math.abs(a*dx+b*dz)<hl+o.r+.32 && Math.abs(a*dz-b*dx)<w+o.r+.32) return false;
      } else {
        // Separating axes of the two car sides and the tested segment.
        const u=(o.bx-o.ax)*.5,v=(o.bz-o.az)*.5,a=o.ax+u-x,b=o.az+v-z;
        if (Math.abs(a*dx+b*dz)>hl+Math.abs(u*dx+v*dz)) continue;
        if (Math.abs(a*dz-b*dx)>w+Math.abs(u*dz-v*dx)) continue;
        if (Math.abs(a*v-b*u)<=hl*Math.abs(dx*v-dz*u)+w*Math.abs(dx*u+dz*v)) return false;
      }
    }
    return true;
  }
  function place(key,[ix,iz,heading,lot]) {
    const x=ix*.01,z=iz*.01;
    let seed=Math.imul(ix,1103515245)^Math.imul(iz,506952113);
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    if (api.observed?.cleared(x,z) || api.observed?.blocked(x,z,2.4)) return;
    if (api.coast(x,z)<3 || api.green(x,z)>(lot===2 ? .8 : lot ? .54 : .38)) return;
    const occupied=random()<(lot===2 ? .91 : lot ? .69 : .89);
    if (!occupied && !lot) return;
    const name=cars.names[Math.floor(random()*cars.names.length)];
    const [w,front,rear,h,ax]=sizes[name],mid=(rear-front)/2,hl=(front+rear)/2,hw=w-.12;
    const angle=heading*.0001+(lot && random()<.72?Math.PI:0)+(random()-.5)*.064;
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const cx=x+dx*mid,cz=z+dz*mid;
    const wheel=(a,b)=>floor(cx+a*dx-b*dz,cz+a*dz+b*dx);
    const fr=wheel(ax,hw),fl=wheel(ax,-hw),rr=wheel(-ax,hw),rl=wheel(-ax,-hw);
    const y=(fr+fl+rr+rl)*.25-.012;
    // Reject twisted ground (kerbs, steep transitions and retaining walls).
    if (Math.abs(fr+rl-fl-rr)>.18 || Math.max(fr,fl,rr,rl)-Math.min(fr,fl,rr,rl)>.45 ||
        Math.abs(fr+rr-fl-rl)>.31 || Math.abs(floor(x,z)-y)>.10) return;
    if (!fits(x,z,y,dx,dz,hl+.20,w+.19)) return;
    const ring=[];
    for (const [a,b] of [[hl,w],[hl,-w],[-hl,-w],[-hl,w]]) {
      const px=x+dx*a-dz*b,pz=z+dz*a+dx*b,r=api.road(px,pz);
      if (api.coast(px,pz)<1 || (r && r.d-r.w*.5<1.48)) return;
      ring.push([px,pz]);
    }
    if (lot) {
      if (!bays.has(key)) bays.set(key,[]);
      bays.get(key).push([x,z,heading*.0001,lot===2?1.32:1.325]);
    }
    if (!occupied) return;
    const add=(name,m,u=0,v=0,t=0xffffff,w=0)=>{
      if (!own) cars.pool(name)?.addM(m,u,v,t,w);
      else if (own===key) drawn.push([name,Float32Array.from(m.elements),u,v,t,w]);
    };
    Z.set(-dx*2*ax,(rr+rl-fr-fl)*.5,-dz*2*ax).normalize();
    X.set(-dz*2*hw,(fr+rr-fl-rl)*.5,dx*2*hw);
    Y.crossVectors(Z,X).normalize(); X.crossVectors(Y,Z).normalize();
    M.makeBasis(X,Y,Z).setPosition(cx,y,cz);
    const plate=Math.floor(random()*56),dirt=.19+.78*random()**1.6;
    const tint=name==='van' && random()<.6?0xe1e0db:paint[Math.floor(random()*paint.length)];
    const letter=name==='van' && random()<.45?1000*(17+Math.floor(random()*16)):0;
    const code=plate+letter+(name!=='old' && tint<0xc00000 && random()<.75?100:0);
    add('veh_'+name,M,code,dirt,tint,(random()-.5)*(random()<.8 ? .08 : .71));
    add('veh_'+name+'_glass',M,plate,dirt,tint);
    add('veh_'+name+'_cast',M);
    B.makeTranslation(0,.034,mid).premultiply(M).scale(S.set(2*w+.8,1,2*hl+.8));
    add('veh_shade',B,1,(w-.115)/(w+.4),ax/(hl+.4),mid/(hl+.4));
    solids.addRing(ring,y-.6,y+h,'parked');
    count++;
  }
  if (cars.names.length) for (const [key,rows] of Object.entries(tiles)) for (const row of rows) place(key,row);
  floor.clear();
  if (!own) cars.finish();
  function build(i,j,near) {
    const rows=bays.get(i+','+j);
    if (!near || !rows) return null;
    const p=[],indices=[],used=new Set();
    for (const [x,z,a,w] of rows) for (const side of [-w,w]) {
      const dx=Math.cos(a),dz=Math.sin(a),cx=x-side*dz,cz=z+side*dx;
      const key=Math.round(cx*4)*100000+Math.round(cz*4);
      if (used.has(key)) continue;
      used.add(key);
      for (let k=0;k<=8;k++) {
        const t=k*.6-2.4,v=p.length/3;
        for (const s of [-.046,.046]) {
          const u=cx+t*dx-s*dz,b=cz+t*dz+s*dx;
          p.push(u,floor(u,b)+.019,b);
        }
        if (k) indices.push(v-2,v,v+1,v-2,v+1,v-1);
      }
    }
    floor.clear();
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    geo.setIndex(indices); geo.computeVertexNormals(); geo.userData.tile=true;
    const mesh=new THREE.Mesh(geo,mark);
    mesh.receiveShadow=true;
    return mesh;
  }
  function dispose() {
    floor.clear(); cars.dispose(); mark.dispose(); bays.clear();
  }
  return {build,update:cars.update,count,dispose,only(k) { for (const n of bays.keys()) if (n!==k) bays.delete(n); },show:on=>cars.put(own,on ? drawn : null)};
}
