// Regional crossings and transit. The local frame faces along traffic,
// with u to the driver's right and v towards the intersection in metres.
import * as THREE from 'three';
import { once } from './share.js';
import { sendOnce } from '../../core/free.js';

const enamel = 0xf6f5ea, paint = 0xe7e3d4, zinc = 0x909998, iron = 0x465059, black = 0x20272a;
const blue = 0x216697, amber = 0xe8b44e, red = 0xc13e38;
const colors = new Map();
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZČĆĐŠŽ0123456789-./()';
// Stops are often named after a shop on the map; its name stays off the sign.
const brands = /(?<![\p{L}])(BILLA|LIDL|LESNINA|KONZUM|PLODINE|INA|BAUHAUS|PEVEC|BRODOKOMERC|NARODNE NOVINE|CROATIA LINE|NOVI LIST|TIA PARTNER|TOWER)(?![\p{L}])/gu;
function rgb(key) {
  if (!colors.has(key)) colors.set(key,new THREE.Color(key).toArray());
  return colors.get(key);
}

// Small shared atlas keeps arrows, signs, timetables and masts in one batch.
// Each cell has a gutter so minification never bleeds adjoining symbols.
function symbols() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 1024;
  const g = c.getContext('2d');
  function icon(i,draw) {
    g.save();
    g.translate((i%4)*128+64,Math.floor(i/4)*128+64);
    g.fillStyle=g.strokeStyle='#fff';
    g.textAlign='center'; g.textBaseline='middle';
    draw();
    g.restore();
  }
  function polygon(fill,...p) {
    g.fillStyle=fill; g.beginPath();
    for (let k=0;k<p.length;k+=2) g.lineTo(p[k],p[k+1]);
    g.closePath(); g.fill();
  }
  icon(0,()=>g.fillRect(-64,-64,128,128));
  // Three-bit lane movement mask from the OSM turn:lanes ordering.
  for (let m=1;m<=7;m++) icon(m,()=>{
    g.fillRect(-6,m&2?-24:0,12,m&2?78:54);
    if (m&2) polygon('#fff',-21,-20,0,-55,21,-20);
    for (const s of [-1,1]) if (m&(s<0?1:4)) {
      g.save(); g.scale(s,1);
      const y=m&2 ? 6 : -20;
      polygon('#fff',-6,y+26,15,y-4,29,y-4,29,y+5,20,y+5,6,y+26);
      polygon('#fff',25,y-12,54,y,25,y+12);
      g.restore();
    }
  });
  icon(8,()=>{
    for (const [r,color] of [[60,'#fbfff4'],[56,'#c71d22']]) {
      const corners=[];
      for(let k=0;k<8;k++) corners.push(Math.sin((k+.5)*Math.PI/4)*r,Math.cos((k+.5)*Math.PI/4)*r);
      polygon(color,...corners);
    }
    g.fillStyle='#fff'; g.font='bold 38px Arial'; g.fillText('STOP',0,2,99);
  });
  icon(9,()=>{
    polygon('#db2828',-57,-46,57,-46,0,54);
    polygon('#fff',-40,-36,40,-36,0,34);
  });
  icon(10,()=>{
    g.fillRect(-55,-55,110,110);
    g.fillStyle='#16509b'; g.fillRect(-52,-52,104,104);
    polygon('#fff',-47,42,0,-42,47,42);
    g.fillStyle=g.strokeStyle='#151f24'; g.beginPath(); g.arc(5,-16,5.5,0,7); g.fill();
    g.lineWidth=5; g.beginPath();
    g.moveTo(14,29); g.lineTo(-2,6); g.lineTo(3,-9); g.lineTo(-10,1); g.lineTo(-10,9);
    g.moveTo(4,-9); g.lineTo(11,2); g.lineTo(19,5);
    g.moveTo(-2,6); g.lineTo(-15,29); g.stroke();
    for(let i=-2;i<=2;i++) g.fillRect(13*i-5,31,10,5);
  });
  icon(11,()=>{
    g.fillStyle='#1557a1'; g.fillRect(-53,-55,106,110);
    g.fillStyle='#fcfcf5'; g.fillRect(-40,-43,80,65);
    g.fillStyle='#171d22'; g.fillRect(-21,-37,42,46);
    g.fillRect(-18,8,7,9); g.fillRect(11,8,7,9);
    g.fillStyle='#fff'; g.fillRect(-17,-29,34,19);
    g.fillRect(-17,-3,6,6); g.fillRect(11,-3,6,6);
    g.font='bold 29px Arial'; g.fillText('BUS',0,40);
  });
  icon(12,()=>{
    g.font='bold 52px Arial'; g.fillText('BUS',0,3,111);
  });
  icon(13,()=>{
    g.fillRect(-56,-55,112,110); g.fillStyle='#1b65a8'; g.fillRect(-56,-55,112,22);
    g.fillStyle='#fff'; g.font='bold 14px Arial'; g.fillText('AUTOTROLEJ',0,-43);
    for(let j=0;j<20;j++) {
      g.fillStyle=j%4?'#84939a':'#176298'; g.fillRect(-48,j*4-26,92,2);
    }
  });
  icon(14,()=>{g.beginPath();g.arc(0,0,54,0,Math.PI*2);g.fill();});
  // The lower half is shared by all named stops, including Croatian glyphs.
  g.fillStyle='#fff'; g.textAlign='center'; g.textBaseline='middle';
  g.font='bold 47px Arial';
  for(let i=0;i<alphabet.length;i++) {
    g.fillText(alphabet[i],(i%8)*64+32,512+Math.floor(i/8)*64+34,49);
  }
  const texture=sendOnce(new THREE.CanvasTexture(c));
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

function batch() {
  const pos=[],col=[],tex=[],idx=[],led=[];
  function quad(a,b,c,d,color,icon=0,light=0,s=0,t=0,u=1,v=1) {
    const k=pos.length/3, base=rgb(color);
    for(const p of [a,b,c,d]) { pos.push(...p); col.push(...base); led.push(light); }
    const text=icon>=16, cols=text?8:4, cell=text?icon-16:icon;
    const size=icon ? .91/cols : 0, x=(cell%cols+.5)/cols, y=(text?1:2)-(Math.floor(cell/cols)+.5)/cols;
    const l=x+(s-.5)*size, r=x+(u-.5)*size, top=(y+(v-.5)*size)*.5, bot=(y+(t-.5)*size)*.5;
    tex.push(l,bot,r,bot,r,top,l,top);
    idx.push(k,k+1,k+2,k,k+2,k+3);
  }
  function mesh(mat) {
    if (!pos.length) return null;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(tex,2));
    g.setAttribute('lightCode',new THREE.Float32BufferAttribute(led,1));
    g.setIndex(idx); g.computeVertexNormals(); g.userData.tile=true;
    const m=new THREE.Mesh(g,mat);
    m.receiveShadow=true;
    return m;
  }
  return {quad,mesh};
}

function draw(row,api,solids,marks,props) {
  const [kind,x,z,dx,dz,width,info]=row;
  const X=(u,v)=>x-dz*u+dx*v, Z=(u,v)=>z+dx*u+dz*v;
  // Noted on the spot: these know their exact place and need no lane.
  const noted=kind==='arrow' || kind==='signal';
  const r=api.road(x,z);
  if (!r || r.layer || !noted && (r.d>1.3 || Math.abs(dx*r.dx+dz*r.dz)<.83)) return;
  const half=Math.min(width,r.w)*.5;
  const ground=(u,v,h=0)=>[X(u,v),r.y+h,Z(u,v)];
  // Subdivide both axes, including across broad or sharply graded junctions.
  function stripe(mid,at,w,d,color=paint,icon=0) {
    const n=Math.ceil(w/1.35), m=Math.ceil(d/1.05);
    function point(i,j) {
      const u=mid+(i/n-.5)*w, v=at+(j/m-.5)*d;
      const p=ground(u,v);
      const hit=api.road(p[0],p[2]);
      p[1]=(hit && Math.abs(hit.y-r.y)<1.1 ? hit.y : r.y+r.grade*v*Math.sign(dx*r.dx+dz*r.dz))+.047;
      return p;
    }
    for(let j=0;j<m;j++) for(let i=0;i<n;i++) {
      marks.quad(point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1),color,icon,0,i/n,j/m,(i+1)/n,(j+1)/m);
    }
  }
  if (kind==='zebra') {
    const n=Math.max(3,Math.floor((half*2-.5)/.98)), step=(half*2-.48)/n;
    for(let k=0;k<n;k++) stripe((k+.5-n/2)*step,0,step*.51,width>7?3.75:2.95);
    return;
  }
  if (kind==='arrow') {
    stripe(0,0,info[1]*.34,info[1],paint,info[0]);
    return;
  }
  if (kind==='arrows') {
    const [n,bits]=info, step=half*2/n;
    for(let k=0;k<bits.length;k++) if(bits[k]) {
      stripe(half-(bits.length-k-.5)*step,0,Math.min(1.86,step*.76),5.45,paint,bits[k]);
    }
    return;
  }
  if (kind==='lights' || kind==='stop' || kind==='give_way') {
    const w=2*half*(kind==='lights'?info[0]:info);
    if (kind==='give_way') {
      const n=Math.floor(w/.65);
      for(let i=0;i<n;i++) stripe(half-(i+.5)*w/n,0,.36,.33);
    } else stripe(half-w*.5-.05,0,w-.4,.39);
  }

  // Never stand a post on a merging lane. A busy kerb can have a parked
  // vehicle, tree, wall, bus detour or an entire second road on the same side.
  function free(u,v,pad) {
    const a=X(u,v), b=Z(u,v), hit=api.road(a,b);
    if (!hit || hit.d<hit.w/2+.5 || api.road.patched?.(a,b)<.5 || Math.abs(api.height(a,b)-r.y)>.46 || api.coast(a,b)<.5) return false;
    for (const o of solids.query(a,b,1.8,r.y-.35,r.y+3)) {
      if(o.t===1) {
        if(Math.hypot(o.x-a,o.z-b)<o.r+pad) return false;
      } else {
        const vx=o.bx-o.ax, vz=o.bz-o.az;
        const t=Math.max(0,Math.min(1,((a-o.ax)*vx+(b-o.az)*vz)/(vx*vx+vz*vz||1)));
        if(Math.hypot(o.ax+vx*t-a,o.az+vz*t-b)<pad) return false;
      }
    }
    return true;
  }
  if (row.bare) return;
  const u=noted ? 0 : half+1.02;
  if (!noted && !free(u,0,.55)) return;
  const q=props.quad;
  function block(cx,cz,lo,w,d,h,color) {
    const a=cx-w*.5,b=a+w,c=cz-d*.5,e=c+d;
    const p=ground(a,c,lo),s=ground(b,c,lo),t=ground(b,e,lo),l=ground(a,e,lo);
    const P=ground(a,c,lo+h),S=ground(b,c,lo+h),T=ground(b,e,lo+h),L=ground(a,e,lo+h);
    q(p,s,S,P,color); q(s,t,T,S,color); q(t,l,L,T,color); q(l,p,P,L,color);
    q(P,S,T,L,color); q(p,l,t,s,color);
  }
  function face(cx,cz,cy,w,h,color,icon=0,light=0) {
    const a=cx-w/2,b=a+w,y=cy-h/2;
    q(ground(a,cz,y),ground(b,cz,y),ground(b,cz,y+h),ground(a,cz,y+h),color,icon,light);
  }
  function pole(top,w=.092,colour=zinc) {
    block(u,0,-.24,w,w,top+.24,colour);
    block(u,0,-.17,w*2.15,w*2.15,.66,iron);
  }
  if(kind==='lights' || kind==='signal') {
    const [,offset,side]=info, wide=noted || width>=9, mast=noted && info[4]!=null ? info[4] : zinc;
    pole(wide?6.62:3.47,wide ? .153 : .108,mast);
    function head(a,h,k) {
      block(a,-.187,h-.61*k,.445*k,.246,1.22*k,black);
      face(a,-.317,h,.414*k,1.19*k,enamel);
      face(a,-.322,h,.378*k,1.15*k,black);
      for(let i=0;i<3;i++) {
        const y=h+(.37-i*.37)*k;
        block(a,-.395,y+.16*k,.327*k,.18,.029,black);
        face(a,-.338,y,.315*k,.315*k,[0xff2511,0xffac07,0x1dfa92][i],14,1+i+4*(offset+side*64));
      }
    }
    head(u,2.96,1);
    if (noted) {
      const [arm,heads]=info[3];
      block(u-arm/2,0,6.45,Math.abs(arm)+.14,.147,.158,mast);
      for(const at of heads) { block(u-at,0,5.68,.127,.13,.92,iron); head(u-at,5.72,1.21); }
    } else if (wide) {
      const reach=Math.min(6.6,half*1.17);
      block(u-reach/2,0,6.45,reach+.14,.147,.158,zinc);
      block(u-reach,0,5.68,.127,.13,.92,iron);
      head(u-reach,5.72,1.21);
    }
  } else if (kind==='bus') {
    pole(3.38);
    face(u,-.064,3,.78,.85,enamel,11);
    face(u,-.066,1.72,.44,.62,enamel,13);
    const name=info[0].toUpperCase().replace(brands,'').replace(/^[\s/-]+|[\s/-]+$/g,'').replace(/\s+/g,' ');
    if(name) {
      const advance=Math.min(.126,1.41/name.length);
      block(u,-.11,2.29,Math.max(.75,name.length*advance+.14),.058,.29,blue);
      for (let k=0;k<name.length;k++) {
        const code=alphabet.indexOf(name[k]);
        if (code>=0) face(u+(k+.5-name.length/2)*advance,-.149,2.438,advance*1.35,.233,enamel,16+code);
      }
    }
    if(info[1] && !api.observed?.sheltered?.(X(u+1.9,0),Z(u+1.9,0)) && [-2,0,2].every(v=>free(u+1.86,v,.71) && free(u+.77,v,.62))) {
      const b=u+1.9;
      block(b-.57,0,-.42,1.95,4.59,.57,0xa5a39a);
      block(b-.57,0,2.64,1.91,4.68,.137,blue);
      block(b-.57,0,2.775,1.87,4.63,.036,zinc);
      for(const v of [-2.08,0,2.08]) block(b,v,.13,.098,.098,2.54,blue);
      for(const v of [-2.08,2.08]) block(b-1.11,v,.13,.092,.092,2.54,blue);
      for(const y of [.22,1.22,2.48]) block(b,0,y,.07,4.22,.07,zinc);
      for(const v of [-.9,.9]) block(b-.47,v,.15,.41,.11,.44,iron);
      for(let i=0;i<4;i++) block(b-.3-i*.124,0,.592,.113,2.66,.067,0x9b6946);
      block(b-.19,0,.76,.054,2.66,.284,0x956646);
      block(b-.56,-2, .28,1.08,.085,2.26,iron);
      face(b-.56,-2.05,1.4,.97,2.06,0xeaf0f1,13);
      block(b,1.91,.54,.116,.27,.68,amber);
    }
    if(width>6 && [-6,6].every(v=>api.road(X(0,v),Z(0,v))?.way===r.way)) {
      stripe(half-1.68,0,1.9,3.8,amber,12);
      for(let i=-3;i<=3;i++) stripe(half-3.04,i*2,.115,1.21,amber);
    }
  } else {
    pole(2.64);
    const sign=kind==='stop'?8:kind==='give_way'?9:10;
    face(u,-.067,2.42,.85,.85,enamel,sign);
    if(sign===10) block(u,0,.57,.105,.106,.12,red);
  }
}

export function createControls(ctx,data,api,roads,solids) {
  for(const row of data.paint) roads.setPaint(...row);
  // For the moving traffic (src/life): where it has to stop.
  const rules=ctx.roadRules??=new Map();
  for(const [k,rows] of Object.entries(data.tiles)) { const l=rows.filter(r=>/^(lights|zebra|bus|stop|give_way)$/.test(r[0])); if(l.length) rules.set(k,l); }
  const {map,objects,paintMat,clock}=once(ctx,'controls',()=>{
  const map=symbols();
  const objects=new THREE.MeshStandardMaterial({map,vertexColors:true,side:THREE.DoubleSide,alphaTest:.45,roughness:.65});
  const paintMat=new THREE.MeshStandardMaterial({map,vertexColors:true,side:THREE.DoubleSide,alphaTest:.48,roughness:.83,
    polygonOffset:true,polygonOffsetFactor:-1.6,polygonOffsetUnits:-2});
  const clock={value:0};
  objects.onBeforeCompile=shader=>{
    shader.uniforms.streetClock=clock;
    shader.vertexShader='attribute float lightCode; varying float brightness; uniform float streetClock;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      brightness = -1.;
      if(lightCode>.5){
        float phase=floor(lightCode/4.);
        float t=mod(streetClock+mod(phase,64.),56.);
        float side=step(64.,phase);
        t=mod(t-35.*side+56.,56.);
        float lamp=mod(lightCode,4.);
        float endGreen=30.-14.*side;
        bool activeLight=lamp==1.? t<2.||t>=endGreen+3. : lamp==2.? t<2.||(t>=endGreen&&t<endGreen+3.) : t>=2.&&t<endGreen;
        brightness=activeLight ? 1. : 0.;
      }`);
    shader.fragmentShader='varying float brightness;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      // Lettering belongs to the front. From behind a plate is bare metal.
      if(!gl_FrontFacing && vMapUv.y<.75) diffuseColor.rgb=vec3(.33,.35,.36);`).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      if(brightness>=0.) {
        totalEmissiveRadiance+=diffuseColor.rgb*brightness*2.7;
        diffuseColor.rgb*=.068;
      }`);
  };
  return {map,objects,paintMat,clock};
  });
  // Arrows and signals noted on the spot. A noted signal keeps the timing of
  // the mapped one it stands for, and takes over its post.
  const lights=Object.values(data.tiles).flat().filter(r=>r[0]==='lights');
  const turn={left:1,straight:2,straight_left:3,right:4,left_right:5,straight_right:6,all:7};
  function noted(t) {
    const a=(t.heading??0)*Math.PI/180, face=t.type==='signal' ? -1 : 1, dx=face*Math.sin(a), dz=-face*Math.cos(a);
    if(t.type==='arrow') return ['arrow',t.x,t.z,dx,dz,7,[turn[t.shape]??2,t.length??4.6]];
    let best=40, phase=[1,0,0];
    for(const r of lights) { const d=Math.hypot(r[1]-t.x,r[2]-t.z); if(d<best && r[3]*dx+r[4]*dz>.7) { best=d; phase=r[6]; } }
    const s=t.side==='right' ? -1 : 1, arm=(t.arm??5)*s;
    return ['signal',t.x,t.z,dx,dz,7,[1,phase[1],phase[2],[arm,(t.heads??[Math.abs(arm)]).map(v=>v*s)],t.colour ? parseInt(t.colour.slice(1),16) : null]];
  }
  let from, posts=[];
  function build(i,j) {
    const own=api.observed?.painted(i+','+j) ?? [];
    if(api.observed && from!==api.observed.signals) { from=api.observed.signals; posts=from.map(noted); }
    let rows=data.tiles[i+','+j] ?? [];
    if(posts.length) rows=rows.map(r=>r[0]==='lights' && posts.some(p=>Math.hypot(p[1]-r[1],p[2]-r[2])<14 && p[3]*r[3]+p[4]*r[4]>.7) ? Object.assign([...r],{bare:true}) : r);
    if(own.length) rows=[...rows,...own.map(noted)];
    if(!rows.length) return null;
    const marks=batch(),props=batch();
    for(const row of rows) draw(row,api,solids,marks,props);
    const group=new THREE.Group(), asphalt=marks.mesh(paintMat), fixtures=props.mesh(objects);
    group.name='Crossings and public transport';
    if(asphalt) group.add(asphalt);
    if(fixtures) {fixtures.castShadow=!ctx.quality.phone; group.add(fixtures);}
    return group.children.length ? group : null;
  }
  return {build,only(own){ for(const k in data.tiles) if(k!==own) delete data.tiles[k]; data.paint=null; },update(){clock.value=ctx.state.time;},dispose(){objects.dispose();paintMat.dispose();map.dispose();}};
}
