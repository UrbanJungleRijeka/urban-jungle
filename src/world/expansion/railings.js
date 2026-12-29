// Guard exposed shoulders and the downhill side of pavements. Decks and
// tunnel walls belong to roads.js. Here rendering and physics share one set of
// surveyed spans, including the breaks at driveways, parking and junctions.
import * as THREE from 'three';
import { once } from './share.js';
import { weathered } from './roads.js';
import { section } from './roads.js';

function survey(tiles,api,solids) {
  const runs=new Map(), scratch=[], middles=[], answer={}, other={};
  let count=0,length=0;

  // Keep the outside of each parked car accessible. A parallel wall or a tree
  // on the verge is also a reason to interrupt the fence.
  function open(x,y,z) {
    for (const o of solids.query(x,z,3.8,y-.4,y+1.25,scratch)) {
      if (o.t) {
        if ((o.x-x)**2+(o.z-z)**2<(o.r+.84)**2) return false;
      } else {
        const u=o.bx-o.ax,v=o.bz-o.az;
        const t=Math.max(0,Math.min(1,((x-o.ax)*u+(z-o.az)*v)/(u*u+v*v || 1)));
        const d2=(x-o.ax-u*t)**2 + (z-o.az-v*t)**2;
        if (d2<(o.kind==='parked' ? 13 : 1.15)) return false;
      }
    }
    return true;
  }

  function wall(run,fast) {
    // A straight length needs only one wall. Bound the fitting
    // error on bends and grades so a collider stays inside the beam.
    for (let i=0;i<run.length-1;) {
      const a=run[i];
      let j=i+1;
      while (j+1<run.length && j-i<5) {
        const end=run[j+1],dx=end.x-a.x,dz=end.z-a.z,dy=end.y-a.y;
        const d2=dx*dx+dz*dz;
        if (d2>115) break;
        let aligned=true;
        for (let k=i+1;k<=j;k++) {
          const p=run[k],u=p.x-a.x,v=p.z-a.z;
          if ((u*dz-v*dx)**2>.0025*d2 || Math.abs(a.y+dy*(u*dx+v*dz)/d2-p.y)>.09) {
            aligned=false;break;
          }
        }
        if (!aligned) break;
        j++;
      }
      const b=run[j];
      i=j;
      solids.addSegment(a.x,a.z,b.x,b.z,Math.min(a.y,b.y)-.45,
        Math.max(a.y,b.y)+(fast ? .85 : 1.08),'barrier');
      count++;
    }
  }

  // Free width up to the opposite carriageway on the driver's left, or 0.
  function median(x,z,y,nx,nz,way,dx,dz) {
    for (const t of [1.2,2.4,3.8,5.4]) {
      const q=api.road(x+nx*t,z+nz*t,undefined,answer);
      if (!q || q.way===way || q.layer || !q.one || q.cls!=='motorway' && q.cls!=='trunk' || q.dx*dx+q.dz*dz>-.9 || Math.abs(q.y-y)>1.3) continue;
      const g=t+q.d-q.w*.5;
      if (g>1.1 && g<7.5) return g;
    }
    return 0;
  }

  for (const key in tiles) for (const row of tiles[key]) {
    const [w,layer,, ,cls,one,path,way,before,after,,seam,profiles,cuts]=row;
    if (layer || w<4.2 || cls==='service' || cls==='living_street') continue;
    const fast=cls==='motorway' || cls==='trunk' || cls.endsWith('_link');
    const minor=cls==='residential' || cls==='unclassified';
    const offset=fast ? .78 : 1.207, lip=fast ? .032 : .120;
    const points=path.map((_,k)=>section(path,k,before,after,w,seam,layer,profiles));
    for (const side of [-1,1]) {
      let run=[],metres=0,middle=0;
      function flush() {
        if (metres>(minor ? 12 : 6.6)) {
          length+=metres;
          if (middle===2) {
            middles.push({key,run,way});
            // Holds the place, so that the other direction does not build a second one.
            for (let n=1;n<run.length;n++) solids.addSegment(run[n-1].x,run[n-1].z,run[n].x,run[n].z,run[n].y-.45,run[n].y+.85,'barrier');
            count+=run.length-1;
          } else {
            if (!runs.has(key)) runs.set(key,[]);
            runs.get(key).push({run,fast});
            wall(run,fast);
          }
        }
        run=[];metres=0;middle=0;
      }
      for (let k=1;k<path.length;k++) {
        const a=points[k-1],b=points[k];
        // A slip road on the outside does not open the central reservation.
        const inner=fast && one && side<0;
        if (!inner && (cuts?.[k] || Math.max(a.junction,b.junction)<7.65)) {flush();continue;}
        const dx=b.x-a.x,dz=b.z-a.z,span=Math.hypot(dx,dz);
        const n=Math.max(1,Math.ceil(span/2.5));
        for (let j=k===1 ? 0 : 1;j<=n;j++) {
          const t=j/n;
          const cx=a.x+t*dx,cz=a.z+t*dz,y=a.y+(b.y-a.y)*t;
          const nx=(a.nx+(b.nx-a.nx)*t)*side,nz=(a.nz+(b.nz-a.nz)*t)*side;
          const half=a.half+(b.half-a.half)*t;
          const gap=inner ? median(cx+nx*half,cz+nz*half,y,nx,nz,way,b.dx,b.dz) : 0;
          const kind=gap>3 ? 1 : gap ? 2 : 0, out=kind===2 ? gap/2 : offset;
          if (kind!==middle && run.length) flush();
          middle=kind;
          const x=cx+nx*(half+out),z=cz+nz*(half+out);
          if (!kind && (cuts?.[k] || a.junction+(b.junction-a.junction)*t<7.65) || api.gap(x,z)<32 || (kind ? api.observed?.blocked(x,z,1.1) : api.observed?.covered(x,z))) {flush();continue;}
          // Inspect two distances beyond the graded road bench. The longer
          // sample catches a cliff with a narrow level strip at its crest.
          const drop=y-api.base(x+nx*7,z+nz*7),far=y-api.base(x+nx*14,z+nz*14);
          const hazard = kind>0 || (minor ? (drop>3.9 && far>4.6) :
            (drop>2.3 && far>1.6) || (drop>.8 && far>4.2) || (fast && drop>1.5) ||
            (w>10 && drop>.4 && far>2.8));
          if (!hazard || !api.road.clearRail(x,z,y,0,way)) {flush();continue;}
          const r=api.road(x,z,undefined,answer);
          if (!r || !kind && r.way!==way || r.d-r.w*.5<(kind ? .42 : .58) || Math.abs(r.y-y)>.6 ||
              !open(x,y,z) || !kind && y-api.height(x+nx*8,z+nz*8)<.5) {flush();continue;}
          // Match the near pavement mesh, whose grade comes from the edge
          // of the carriageway rather than the centre or the hillside.
          const base=api.road(cx+nx*half,cz+nz*half,undefined,other);
          const py=(base && Math.abs(base.y-y)<.6 ? base.y : r.y)+lip;
          const p=run.at(-1),d=p ? Math.hypot(x-p.x,z-p.z) : 0;
          if (p && d<.2) continue;
          if (p) {
            const mx=(p.x+x)*.5,mz=(p.z+z)*.5;
            if (d>3.9 || Math.abs(py-p.y)>.19*d ||
                !api.road.clearRail(mx,mz,y,0,way) || !open(mx,y,mz)) flush();
            else metres+=d;
          }
          run.push({x,y:py,z,nx,nz});
        }
      }
      flush();
    }
  }
  // Both directions survey the same narrow reservation, so its rail comes in
  // pieces. Carry on to the next free end unless a road crosses in between.
  const ends=middles.flatMap(m=>[{m,p:m.run[0],q:m.run[1],first:true},{m,p:m.run.at(-1),q:m.run.at(-2)}]);
  for (const e of ends) { const d=Math.hypot(e.p.x-e.q.x,e.p.z-e.q.z) || 1; e.dx=(e.p.x-e.q.x)/d; e.dz=(e.p.z-e.q.z)/d; }
  const pairs=[];
  ends.forEach((a,i)=>{ for (let j=i+1;j<ends.length;j++) {
    const b=ends[j],u=b.p.x-a.p.x,v=b.p.z-a.p.z,d=Math.hypot(u,v);
    if (d>16 || a.m===b.m || a.dx*b.dx+a.dz*b.dz>-.9 || Math.abs(a.p.y-b.p.y)>.8) continue;
    if (d>.6 && (u*a.dx+v*a.dz)/d<.9) continue;
    pairs.push([d,a,b]);
  }});
  for (const [d,a,b] of pairs.sort((p,q)=>p[0]-q[0])) {
    if (a.on || b.on) continue;
    let clear=true;
    const steps=Math.ceil(d/2.5);
    for (let k=1;k<steps*3 && clear;k++) {
      const t=k/steps/3,x=a.p.x+(b.p.x-a.p.x)*t,z=a.p.z+(b.p.z-a.p.z)*t,q=api.road(x,z,undefined,answer);
      clear=!q || q.d>q.w*.5+.42;
    }
    if (!clear) continue;
    a.on=b.on=true;
    const same=a.p.nx*b.p.nx+a.p.nz*b.p.nz>0 ? 1 : -1,list=[];
    for (let k=1;k<=steps;k++) { const t=k/steps;list.push({x:a.p.x+(b.p.x-a.p.x)*t,y:a.p.y+(b.p.y-a.p.y)*t,z:a.p.z+(b.p.z-a.p.z)*t,nx:t===1 ? b.p.nx*same : a.p.nx,nz:t===1 ? b.p.nz*same : a.p.nz}); }
    for (let k=0;k<list.length;k++) {
      const p=k ? list[k-1] : a.p,q=list[k];
      if (Math.hypot(p.x-q.x,p.z-q.z)>.05) { solids.addSegment(p.x,p.z,q.x,q.z,q.y-.45,q.y+.85,'barrier');count++; }
    }
    if (a.first) { a.m.run.unshift(...list.reverse());a.m.joined=true; } else { a.m.run.push(...list);a.m.goesOn=true; }
    if (b.first) b.m.joined=true; else b.m.goesOn=true;
    length+=d;
  }
  for (const m of middles) {
    if (!runs.has(m.key)) runs.set(m.key,[]);
    const run=m.run.filter((p,k)=>!k || Math.hypot(p.x-m.run[k-1].x,p.z-m.run[k-1].z)>.05);
    // One rail with a beam on either face stands in a narrow reservation.
    for (const s of [1,-1]) runs.get(m.key).push({run:run.map(p=>({...p,x:p.x-p.nx*s*.07,z:p.z-p.nz*s*.07,nx:p.nx*s,nz:p.nz*s})),
      fast:true,middle:true,joined:m.joined,goesOn:m.goesOn});
  }
  joinRuns(runs);
  return {runs,count,metres:Math.round(length)};
}

// A rail is surveyed way by way and tile by tile. Where the next length starts
// at the end of the last one, close the gap and leave out the buried end ramps.
function joinRuns(runs) {
  const cells=new Map(), all=[...runs.values()].flat().filter(r=>r.fast && !r.middle);
  const id=(x,z)=>Math.floor(x/4)+','+Math.floor(z/4);
  for (const r of all) {
    const c=id(r.run[0].x,r.run[0].z);
    if (!cells.has(c)) cells.set(c,[]);
    cells.get(c).push(r);
  }
  for (const r of all) {
    const e=r.run.at(-1),d=r.run.at(-2);
    let best=null,dist=3.4;
    for (let i=-1;i<2;i++) for (let j=-1;j<2;j++) for (const q of cells.get(id(e.x+4*i,e.z+4*j)) ?? []) {
      const p=q.run[0],m=Math.hypot(p.x-e.x,p.z-e.z);
      if (q===r || q.joined || m>=dist || p.nx*e.nx+p.nz*e.nz<.85 || Math.abs(p.y-e.y)>.5) continue;
      if (m>.3 && (p.x-e.x)*(e.x-d.x)+(p.z-e.z)*(e.z-d.z)<0) continue;
      best=q;dist=m;
    }
    if (!best) continue;
    const p=best.run[0];
    e.x=p.x=(e.x+p.x)/2;e.y=p.y=(e.y+p.y)/2;e.z=p.z=(e.z+p.z)/2;
    r.goesOn=best.joined=true;
  }
}

// Near views have folded galvanized crash beams, end ramps, feet and
// reflectors on fast roads. Urban sections use a painted steel parapet.
const silver=[.44,.50,.53], zinc=[.26,.32,.35], shadow=[.09,.12,.145];
const steel=[.095,.157,.18], blue=[.043,.082,.102], glint=[.215,.31,.34];
const foot=[.27,.263,.235], amber=[.93,.245,.031], white=[.86,.89,.87];

export function createRailings(ctx,tiles,api,solids) {
  const {runs,count,metres}=survey(tiles,api,solids);
  const material = once(ctx, 'railings', () => {
    const material=new THREE.MeshStandardMaterial({vertexColors:true,metalness:.29,
      roughness:.56,side:THREE.DoubleSide});
    material.onBeforeCompile=shader=>weathered(shader,ctx,.20,.42,.34);
    return material;
  });
  function build(i,j,near) {
    const rows=runs.get(i+','+j);
    if (!rows) return null;
    const detail=near && !ctx.quality.phone && ctx.quality.name!=='low';
    const pts=[],index=[],colour=[];
    const pt=(p,u,h,s=0)=>[p.x+p.nx*u+p.nz*s,p.y+h,p.z+p.nz*u-p.nx*s];
    function quad(a,b,c,d,col) {
      const k=pts.length/3;
      pts.push(...a,...b,...c,...d);
      for (let i=0;i<4;i++) colour.push(...col);
      index.push(k,k+1,k+2,k,k+2,k+3);
    }
    function post(p,u,t,h,w,c) {
      const a=pt(p,u-w,t,-w),b=pt(p,u-w,t,w),d=pt(p,u-w,h,-w),e=pt(p,u-w,h,w);
      quad(a,b,e,d,c);
      if (!detail) return;
      const f=pt(p,u+w,t,w),g=pt(p,u+w,t,-w),j=pt(p,u+w,h,w),k=pt(p,u+w,h,-w);
      quad(b,f,j,e,c);quad(g,a,d,k,c);quad(d,e,j,k,c);quad(f,g,k,j,c);
    }
    for (const {run,fast,joined,goesOn} of rows) {
      const last=run.length-1;
      for (let k=0;k<=last;k++) {
        const p=run[k],q=run[k+1];
        const ramp=fast && (k===0 && !joined || k===last && !goesOn);
        if (!ramp) {
          post(p,fast ? .075 : 0,-.17,fast ? .78 : 1.02,fast ? .058 : .039,fast ? zinc : steel);
          if (detail) {
            post(p,fast ? .075 : 0,-.05,.094,.089,foot);
            if (fast && k%4===1) {
              post(p,.075,.77,.98,.046,white);
              quad(pt(p,.025,.815,-.044),pt(p,.025,.815,.044),
                pt(p,.025,.95,.044),pt(p,.025,.95,-.044),amber);
            }
          }
        }
        if (!q) break;
        function strip(u1,y1,u2,y2,c) {
          const ha=ramp ? -.45 : 0,hb=fast && k+1===last && !goesOn ? -.45 : 0;
          quad(pt(p,u1,y1+ha),pt(p,u2,y2+ha),pt(q,u2,y2+hb),pt(q,u1,y1+hb),c);
        }
        if (fast) {
          if (detail) {
            strip(0,.795,-.105,.737,silver);
            strip(-.105,.737,-.02,.645,shadow);
            strip(-.02,.645,-.105,.55,silver);
            strip(-.105,.55,0,.485,zinc);
          } else strip(-.04,.498,-.04,.793,zinc);
        } else {
          strip(-.046,.975,-.046,1.05,steel);
          strip(-.029,.315,-.029,.365,blue);
          if (detail) {
            strip(-.046,1.05,.046,1.05,glint);
            strip(-.026,.65,-.026,.695,steel);
            strip(-.082,.04,-.082,.158,foot);
            strip(-.082,.158,.082,.158,zinc);
            const c={x:(p.x+q.x)/2,y:(p.y+q.y)/2,z:(p.z+q.z)/2,nx:p.nx,nz:p.nz};
            post(c,0,.16,.99,.02,blue);
          }
        }
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colour,3));
    geo.setIndex(index);geo.computeVertexNormals();geo.userData.tile=true;
    const mesh=new THREE.Mesh(geo,material);
    mesh.name='Hillside railings';mesh.receiveShadow=true;mesh.castShadow=detail;
    return mesh;
  }
  function dispose() { runs.clear();material.dispose(); }
  return {count,metres,build,only(own) { for (const k of runs.keys()) if (k!==own) runs.delete(k); },dispose};
}
