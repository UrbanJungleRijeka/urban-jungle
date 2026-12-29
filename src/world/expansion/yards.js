// Schematic service infrastructure for groups of mapped cylindrical tanks.
// Relate vessels to one another before assigning details to streaming tiles.
// Nothing here is a traffic obstacle. Reject alignments near driveable lanes.
import * as THREE from 'three';
import { once } from './share.js';
import { weathered } from './roads.js';

const colours = ['88857c','a49f91','6d706d','4c5459','777e7f','c8c8bc','b38034',
  'b64d32','383e40','dfbb53','867967','dcdacb'].map(h => new THREE.Color('#'+h).toArray());
const TAU = Math.PI*2;
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const plus = ([x,y,z],h) => [x,y+h,z];

function batch() {
  const pos=[], rgb=[], indices=[];
  function quad(a,b,c,d,shade) {
    const n=pos.length/3, col=colours[shade];
    pos.push(...a,...b,...c,...d); rgb.push(...col,...col,...col,...col);
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  // Tubes have a hexagonal section. Square sections are used for girders,
  // concrete sills and braces. Their long axis can also follow a steep grade.
  function beam(a,b,w,h,shade,tube=false) {
    const dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2];
    const len=Math.hypot(dx,dy,dz), horizontal=Math.hypot(dx,dz);
    if (len<.001) return;
    const nx=horizontal ? -dz/horizontal : 1, nz=horizontal ? dx/horizontal : 0;
    const ux=-nz*dy/len, uy=horizontal/len, uz=nx*dy/len;
    const n=tube?6:4, start=tube?0:Math.PI*.25;
    const ring=[];
    for (let k=0;k<n;k++) {
      const t=start+TAU*k/n, r=tube?.5:Math.SQRT1_2;
      const v=w*r*Math.cos(t), u=h*r*Math.sin(t);
      const p=[a[0]+nx*v+ux*u,a[1]+uy*u,a[2]+nz*v+uz*u];
      ring.push([p,[p[0]+dx,p[1]+dy,p[2]+dz]]);
    }
    for (let k=0;k<n;k++) {
      const [x,y]=ring[k], [u,v]=ring[(k+1)%n];
      quad(x,y,v,u,shade);
    }
    if (!tube) for (let k=0;k<2;k++) {
      const r=ring.map(q=>q[k]);
      if (!k) r.reverse();
      quad(r[0],r[1],r[2],r[3],shade);
    }
  }
  function finish() {
    if (!indices.length) return null;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
    g.setIndex(indices); g.computeVertexNormals();
    g.userData.tile=true;
    return g;
  }
  return {quad,beam,finish};
}

function clearance(api,solids) {
  const scratch=[];
  return (x,z,margin,wallPad=0) => {
    if (!api.outside(x,z) || api.coast(x,z)<1.9+wallPad) return false;
    const road=api.road(x,z);
    if (road && road.d-road.w*.5<margin) return false;
    if (!wallPad || !solids) return true;
    const y=api.height(x,z);
    for (const q of solids.query(x,z,wallPad+1,y-.6,y+5,scratch)) {
      if (q.t===1) {
        if (Math.hypot(q.x-x,q.z-z)<q.r+wallPad) return false;
      } else {
        const a=q.bx-q.ax,b=q.bz-q.az;
        const t=Math.max(0,Math.min(1,((x-q.ax)*a+(z-q.az)*b)/(a*a+b*b||1)));
        if (Math.hypot(q.ax+t*a-x,q.az+t*b-z)<wallPad) return false;
      }
    }
    return true;
  };
}

function sites(houses, api, clear) {
  const tanks=[], groups=new Map();
  for (const [key,rows] of Object.entries(houses)) for (const row of rows) {
    if (![8,9,10].includes(row[1])) continue;
    const ring=row[10], n=ring.length/2;
    let x=0,z=0,r=0;
    for (let k=0;k<ring.length;k+=2) { x+=ring[k]/(n*10); z+=ring[k+1]/(n*10); }
    for (let k=0;k<ring.length;k+=2) r+=Math.hypot(x-ring[k]/10,z-ring[k+1]/10)/n;
    if (r<3.2 || !Number.isFinite(r)) continue;
    tanks.push({x,z,r,key,seed:row[0],h:row[2]/10,links:[],neighbours:[]});
  }
  const candidates=[];
  for (let i=0;i<tanks.length;i++) for (let j=i+1;j<tanks.length;j++) {
    const a=tanks[i],b=tanks[j],d=distance(a,b),gap=d-a.r-b.r;
    if (gap>79) continue;
    a.neighbours.push(b); b.neighbours.push(a);
    if (gap>=3.8) candidates.push({a,b,d,gap});
  }
  // Short, unobstructed connections first. Branches may fan out but never
  // cross another rack in plan, or travel through a third tank or a road.
  const segments=[];
  const side=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
  outer: for (const {a,b,d,gap} of candidates.sort((p,q)=>p.gap-q.gap)) {
    if (a.links.length>=3 || b.links.length>=3 || (a.links.length>1 && b.links.length>1)) continue;
    const dx=(b.x-a.x)/d,dz=(b.z-a.z)/d;
    if (a.links.some(l=>l.dx*dx+l.dz*dz>.65) || b.links.some(l=>l.dx*dx+l.dz*dz<-.65)) continue;
    for (const s of segments) {
      if (side(a,b,s.a)*side(a,b,s.b)<0 && side(s.a,s.b,a)*side(s.a,s.b,b)<0) continue outer;
    }
    const n=Math.ceil(gap/1.6);
    let last;
    for (let k=0;k<=n;k++) {
      const along=a.r+gap*k/n, x=a.x+dx*along,z=a.z+dz*along;
      if (!clear(x,z,5.1,k>1 && k<n-1 ? 1.45 : 0)) continue outer;
      const y=api.height(x,z);
      if (k && Math.abs(y-last)>1.3) continue outer;
      last=y;
    }
    a.links.push({dx,dz,b,gap,owner:true});
    b.links.push({dx:-dx,dz:-dz,b:a,gap});
    segments.push({a,b});
  }
  for (const t of tanks) if (t.neighbours.length) {
    if (!groups.has(t.key)) groups.set(t.key,[]);
    groups.get(t.key).push(t);
  }
  return {groups,links:segments.length};
}

// Concrete spill curb, inspection apron and narrow painted warning line.
// Overlapping footprints share a yard, with entry gaps for the interconnects.
function bund(t, api, clear, mesh, detail) {
  const n=Math.max(14,Math.ceil(TAU*t.r/(detail?2.9:5)));
  const apron=Math.min(3.9,t.r*.26+1.15);
  function radial(k) {
    const a=TAU*k/n,dx=Math.cos(a),dz=Math.sin(a);
    const at=(d,h=0)=>{
      const x=t.x+(t.r+d)*dx,z=t.z+(t.r+d)*dz;
      return [x,api.height(x,z)+h,z];
    };
    const inner=at(-.32,.19), outer=at(apron,.19);
    const [x,,z]=outer;
    if (!clear(x,z,5,1.05) || !clear(inner[0],inner[2],4.6)) return null;
    if (t.neighbours.some(q=>Math.hypot(q.x-x,q.z-z)<q.r+apron*.88)) return null;
    return {inner,outer,at,dx,dz};
  }
  let prev=radial(0);
  for (let k=1;k<=n;k++) {
    const a=prev,b=prev=radial(k);
    if (!a || !b) continue;
    if (Math.abs(a.outer[1]-b.outer[1])>1.8) continue;
    mesh.quad(a.inner,b.inner,b.outer,a.outer,k%3===0?0:1);
    mesh.quad(a.outer,b.outer,plus(b.outer,-.63),plus(a.outer,-.63),2);
    const gate=t.links.some(l=>Math.abs(l.dx*a.dz-l.dz*a.dx)*(t.r+apron)<2.9 && l.dx*a.dx+l.dz*a.dz>0);
    if (!gate) {
      // Below-grade skirt closes the wall even across a hillside.
      const offset=detail?apron-.13:apron;
      const u=a.at(offset,.62),v=b.at(offset,.62);
      mesh.quad(plus(u,-.66),u,v,plus(v,-.66),0);
      if (detail) {
        mesh.beam(u,v,.31,.16,2);
        mesh.quad(a.at(apron-.68,.224),a.at(apron-.54,.224),b.at(apron-.54,.224),b.at(apron-.68,.224),9);
      }
    }
  }
}

// A shared support carries two large process lines and a smaller safety
// line. Each support level clears all intermediate terrain samples. A return
// drops to a valve header on the same centre line at either tank shell.
function rack(a, link, api, mesh, detail) {
  const {dx,dz,gap,b}=link, n=Math.max(1,Math.ceil(gap/8));
  const point=(d,y,s=0)=>[a.x+dx*(a.r+d)-dz*s,y,a.z+dz*(a.r+d)+dx*s];
  const floor=(d,s=0)=>{const [x,,z]=point(d,0,s);return api.height(x,z);};
  const height=Math.min(3.88,1.3+.32*Math.min(a.h,b.h));
  const depth=gap<9?.52:1.55, stride=(gap-depth*2)/n;
  const levels=[];
  for (let k=0;k<=n;k++) {
    const d=depth+k*stride;
    let y=Math.max(floor(d),floor(d,-1),floor(d,1));
    for (let j=-2;j<=2;j++) y=Math.max(y,floor(Math.min(gap,Math.max(0,d+stride*j/4))));
    levels.push({d,y:y+height});
  }
  for (let k=0;k<=n;k++) {
    const {d,y}=levels[k];
    mesh.beam(point(d,y-.3,-1.23),point(d,y-.3,1.23),.24,.23,3);
    for (const sign of [-1,1]) {
      const s=sign*.96,g=floor(d,s);
      mesh.beam(point(d,g-.5,s),point(d,y-.24,s),.18,.18,4);
      if (!detail) continue;
      mesh.beam(point(d,g-.37,s),point(d,g+.49,s),.57,.57,1);
      mesh.beam(point(d,g+.49,s),point(d,g+.61,s),.36,.36,3);
      mesh.beam(point(d,y-.95,s),point(d,y-.33,s*.36),.105,.105,3);
    }
    if (!k) continue;
    const prev=levels[k-1];
    if (detail) {
      mesh.beam(point(prev.d,prev.y-.44,.94),point(d,y-.44,.94),.115,.2,3);
      mesh.beam(point(prev.d,prev.y-.44,-.94),point(d,y-.44,-.94),.115,.2,3);
    }
    for (let j=0;j<(detail?3:2);j++) {
      const s=(j-1)*.57, dia=[.43,.34,.19][j], lift=dia*.5-.19;
      mesh.beam(point(prev.d-.02,prev.y+lift,s),point(d+.02,y+lift,s),dia,dia,[5,4,6][j],detail);
      if (detail && j<2) mesh.beam(point(d-.15,y+lift,s),point(d+.035,y+lift,s),dia+.09,dia+.09,k%3?3:7,true);
    }
  }
  for (const sign of [1,-1]) {
    const {d,y}=levels[sign>0?0:n];
    const end=sign>0?-.34:gap+.34;
    const outlet=Math.min(y-.85,Math.max(floor(d),floor(end))+1.05);
    for (let j=0;j<(detail?3:2);j++) {
      const s=(j-1)*.57, dia=[.43,.34,.19][j], c=[5,4,6][j];
      mesh.beam(point(d,outlet-.09,s),point(d,y+.07,s),dia,dia,c,detail);
      mesh.beam(point(end,outlet,s),point(d+sign*.16,outlet,s),dia,dia,c,detail);
      if (detail) {
        mesh.beam(point(d,outlet+.35,s),point(d,outlet+.47,s),dia+.093,dia+.093,7,true);
        mesh.beam(point(d,outlet+.41,s),point(d+sign*.33,outlet+.41,s),.085,.085,3);
      }
    }
  }
  // Motor-control cabinet and paired bollards share the rack's orientation.
  if (!detail || gap<12) return;
  const d=depth+stride*.49, s=1.94, g=floor(d,s);
  const x=point(d,g,s);
  if (!api.outside(x[0],x[2]) || Math.abs(g-floor(d-1,s))>.46 || Math.abs(g-floor(d+1,s))>.46) return;
  mesh.beam(point(d-1.6,g,s),point(d+1.6,g,s),1.48,.46,1);
  mesh.beam(point(d-1.12,g+.97,s),point(d+1.12,g+.97,s),.84,1.5,4);
  mesh.beam(point(d-1.19,g+1.78,s),point(d+1.19,g+1.78,s),.99,.13,3);
  for (const k of [-1,1]) {
    mesh.beam(point(d+k*1.35,g+.19,s+.47),point(d+k*1.35,g+1.16,s+.47),.13,.13,9,true);
    mesh.beam(point(d+k*1.35,g+.88,s+.47),point(d+k*1.35,g+1.04,s+.47),.14,.14,8,true);
    for (let l=0;l<4;l++) mesh.beam(point(d+k*.57-.34,g+.57+l*.085,s+.443),point(d+k*.57+.34,g+.57+l*.085,s+.443),.06,.044,8);
  }
}

export function createYards(ctx, roads, houses, api, solids) {
  const clear=clearance(api,solids);
  const {groups,links}=sites(houses,api,clear);
  const material = once(ctx, 'yards', () => {
    const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72,metalness:.1,side:THREE.DoubleSide});
    material.name='Industrial yards';
    material.onBeforeCompile=shader=>weathered(shader,ctx,.26,.40,.50);
    return material;
  });
  function build(i,j,near) {
    const vessels=groups.get(i+','+j);
    if (!vessels) return null;
    const mesh=batch(), detail=near && !ctx.quality.phone;
    for (const t of vessels) {
      bund(t,api,clear,mesh,detail);
      for (const l of t.links) if (l.owner) rack(t,l,api,mesh,detail);
    }
    const geometry=mesh.finish();
    if (!geometry) return null;
    const object=new THREE.Mesh(geometry,material);
    object.name='expansion:yard';
    object.receiveShadow=true;
    object.castShadow=detail;
    object.matrixAutoUpdate=false;
    return object;
  }
  return {build,links,only(own) { for (const k of groups.keys()) if (k!==own) groups.delete(k); return groups.size>0; },dispose() { groups.clear(); material.dispose(); }};
}
