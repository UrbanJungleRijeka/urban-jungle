// GLSL: what traffic and repairs did to the asphalt. Reads the maps of wear.js; uW = corner of the map and 1 / its size (put in by materials.js).
// Everything hangs on the lane and on the distance along the street, so nothing repeats and every mark has its cause.
import { BEDS, BACICA, BACICA_GLSL, BACICA_KERB, GRIT, PITS, SETTS, STOP, STRIP, OPEN } from './ground_places.js';
/** Lane coordinates and the stretch of paving under this pixel. deck = condition for decks and galleries, which carry their lane in the vertices.
 *  Sets S (state map), off / offR (metres right of a lane centre, with / without wobble), lw, u (distance to the lane centre), okL, busy, wheel, wheelP, drip, kd, sF (metres along the stretch), nL (unit vector to the right),
 *  D = age +-, tone x, grain x, roughness +- and R3 = joint, tone beyond, lane difference, traffic */
export const lanes = deck => `
  vec2 muv=(vP.xz-uW.xy)*uW.zw; vec4 S=texture2D(tState,muv), L=texture2D(tLane,muv); float hwD=0., lw=3., offR=(L.r*65280.+L.g*255.)/65535.*24.-12., okL=smoothstep(.5,.95,L.b*1.05), wT=smoothstep(.02,.38,L.b), edge=-9., busy=smoothstep(.96,.995,L.b), sF=0.; vec2 nL=vec2(0.,1.);
  vec4 R0=vec4(1.,0.,0.,3.), D=vec4(0.,1.,1.,0.), R2=vec4(1e4,-1e4,0.,0.), R3=vec4(99.,1.,0.,.6), R4=vec4(1e4,0.,0.,0.); float hst=1., kd=L.a*4., wv=(n3.g-.5)*.09+(n2.a-.5)*.24; // nobody cuts a seam with a ruler
  ${deck ? `if(${deck}){ float od=step(4.95,vG.x); S=vec4(fract(vG.x)/.9,0.,.12,.35); lw=max(vC.g*6.,1.8); offR=vC.r*24.-12.; okL=1.; wT=0.; busy=0.; R3.w=.9; kd=clamp(vC.b*12.-abs(offR+(1.-od)*vC.g*3.),0.,4.);
    if(vG.y<-.5){ float s_=-1.-vG.y, d_=offR+(1.-od)*vC.g*3.; dryK=1.-smoothstep(6.,11.5,min(s_,77.-s_))*(1.-smoothstep(1.8,3.2,d_)); } } // gallery on the Sušak side: rain blows in at both ends and from the open side
  else ` : ''}if(wT>.01){ vec2 q=floor(vP.xz-uW.xy); vec4 F=floor(texelFetch(tFrame,ivec2(q),0)*255.+.5); float lo=mod(F.g,16.); int id=int(lo*256.+F.b);
    if(id>0){ float a=F.a*.02454369; vec2 dF=vec2(cos(a),sin(a)); nL=vec2(-dF.y,dF.x); sF=(F.r*16.+floor(F.g/16.))/32.-24.+dot(vP.xz-uW.xy-q-.5,dF); R0=texelFetch(tRow,ivec2(0,id),0); lw=R0.w;
#ifdef LOWQ
      D=texelFetch(tRow,ivec2(1,id),0); R3=texelFetch(tRow,ivec2(3,id),0); // low: seams run straight
#else
      float sw=sF+wv; int k=sw<0.?int(R0.y+.5):sw>R0.x?int(R0.z+.5):id; if(k>0){ D=texelFetch(tRow,ivec2(1,k),0); R3=texelFetch(tRow,ivec2(3,k),0); }
#endif
      vec4 R5=texelFetch(tRow,ivec2(5,id),0); edge=abs(offR-R5.x)-R5.y-.24+(n3.r-.5)*.06; float in_=mix(1.,1.-smoothstep(0.,.02+fwidth(vP.x)+fwidth(vP.z),edge),smoothstep(.6,1.2,kd)); wT*=in_; okL*=in_; // where a side street opens, our paving ends on a line of its own
#ifdef LOWQ
      float oW=offR;
#else
      float oW=offR+(n3.r-.5)*.04+(n2.b-.5)*.08;
#endif
      if(R5.w>1.){ float tr=smoothstep(-.035-px*.5,.035+px*.5,floor(R5.w)*.01-abs(oW-R5.z))*wT; hst=mix(1.,fract(R5.w)*2.,tr); D.x-=.14*tr; D.w+=.04*tr; } // a repair strip: dug up and filled again, soft at the edges. R5 = middle, half width in cm + tone / 2
#ifndef LOWQ
      if(px<.5){ R2=texelFetch(tRow,ivec2(2,id),0); R4=texelFetch(tRow,ivec2(4,id),0); }
#endif
    } }
  float off=offR+(n3.b-.5)*.22, ln=floor(offR/lw+.5), ul=offR-ln*lw, u=abs(fract(off/lw+.5)-.5)*lw;
  float brk=smoothstep(.25,.72,n2.r*.5+n3.b*.3+n2.b*.2), wheelP=okL*exp(-sq((u-.77-(n2.g-.5)*.24)/.19))*(.55+.45*brk); // the hollow where water stands (puddles only)
  // bus stop: 0..1 inside the bay, soft at both ends
#ifdef LOWQ
  float bus=0.; // low: no bus stops, no swing of the tracks
#else
  float bus=(1.-smoothstep(R4.y-2.,R4.y+1.5,abs(sF-R4.x)))*(1.-smoothstep(1.2,1.7,abs(offR-R4.z)))*step(.5,R4.y)*okL;
#endif
  // worn tracks: wider than a tyre, wandering a little, strong only where many cars go
  // along the lane they come and go every 5 to 20 m and swing a little, as drivers do
#ifdef LOWQ
  const float sw1=0., sw2=0.; float come=mix(1.,.55+.45*smoothstep(.36,.62,n2.b*.6+n1.a*.4),okL);
#else
  float sw1=sin(sF*.47+ln*2.4+n1.r*7.), sw2=sin(sF*.29+ln*4.1+n1.g*9.), come=mix(1.,.55+.45*smoothstep(-.45,.35,sw1*.6+sw2*.4+(n2.b-.5)*1.6),okL);
#endif
  float wx=abs(ul+(n1.b-.5)*.22+sw2*sw1*.12*okL)-mix(.77,1.0,bus), tE=okL*exp(-sq(wx/mix(.26,.24,bus))), wheel=tE*mix((.35+.65*R3.w)*(.55+.45*smoothstep(.28,.62,n1.a*.35+n2.b*.40+n3.a*.25))*come,1.,bus), drip=okL*exp(-sq(u/.29));`;

/** what happened to the road, as a factor hist of its colour: lanes of different age, bus lane, repair strip (hst). Also for resurfacings, which lie over the road as a mesh of their own */
export const HIST = `
  float wl=(n3.r-.5)*.06+(n2.b-.5)*.14, beyond=R3.y<0.?step(offR+wl,R3.x):step(R3.x,offR+wl), wS=wT, laneA=abs(R3.z), laneH=mod(ln+step(R3.z,0.),2.)-.5, hist=mix(1.,mix(1.,abs(R3.y),beyond)*(1.+laneH*laneA*okL),wS)*hst;`;
/** how the stretches differ. Sets into: age, tone (factor of the colour), rAdd (roughness), joint (0..1 dark line where two pavings meet) */
export const STRETCH = `
#ifdef LOWQ
float wl=(n3.r-.5)*.06+(n2.b-.5)*.14, beyond=R3.y<0.?step(offR+wl,R3.x):step(R3.x,offR+wl), wS=wT, laneH=mix(h22(vec2(ln+19.,floor(R2.w*997.)+3.)).x-.5,mod(ln,2.)-.5,.38);
#ifdef LOWQ
  laneH=mod(ln+step(R3.z,0.),2.)-.5; R3.z=abs(R3.z);
#endif
  float tone=mix(1.,D.y*mix(1.,abs(R3.y),beyond)*(1.+laneH*R3.z*okL),wS), rAdd=(D.w-laneH*R3.z*.45)*wS+(n1.b-.5)*.14+(n2.a-.5)*.16, joint=0.;
#ifndef LOWQ
  if(px<.22){ float fl=R4.w, e0=mod(fl,2.)>.5?abs(sF+wv):9., e1=fl>1.5?abs(sF+wv-R0.x):9., e2=abs(offR+wl-R3.x), wj=.007+.022*n2.b*n3.b, e=min(min(e0,e1),min(abs(R3.y)<.999?e2:9.,kd>1.?abs(edge):9.)); joint=(1.-smoothstep(wj,wj+.008+px,e))*min(1.,wj*2.5/max(px,1e-4))*step(.2,wS+step(abs(edge),.2))*smoothstep(.36,.56,n2.r*.5+n3.b*.5)*.85; }
#endif
#else
${HIST}
  float tone=mix(1.,D.y,wS), rAdd=(D.w-laneH*laneA*.45)*wS+(n1.b-.5)*.14+(n2.a-.5)*.16, joint=0.;
#ifndef LOWQ
  if(px<.22){ float fl=R4.w, e0=mod(fl,2.)>.5?abs(sF+wv):9., e1=fl>1.5?abs(sF+wv-R0.x):9., e2=abs(offR+wl-R3.x), wj=.007+.022*n2.b*n3.b, e=min(min(e0,e1),min(abs(R3.y)<.999?e2:9.,kd>1.?abs(edge):9.)); joint=(1.-smoothstep(wj,wj+.008+px,e))*min(1.,wj*2.5/max(px,1e-4))*step(.2,wS+step(abs(edge),.2))*smoothstep(.36,.56,n2.r*.5+n3.b*.5)*.85; }
#endif
#endif
`;

/** black marks of tyres: braking before stop lines, scrubbing in tight bends. Returns cover */
export const MARKS = `
#ifndef LOWQ
float skid(float along, float across, float len, vec4 h, float px){ float x=abs(abs(across-(h.z-.5)*.34)-.74), w=.075+.03*h.w; return step(0.,along)*smoothstep(len,len*.35,along)*(1.-smoothstep(w-.02-px,w+.02+px,x))*min(1.,.18/max(px,1e-4)); }
#endif
`;

/** the slope of tracks, bus stops and of a road that is never quite even; seen in low sun */
export const TRACKS = `
#ifndef LOWQ
  bump.xz+=((n2.rg-.5)*.085*(.45+.55*old)+(n1.ga-.5)*.020)*road-nL*(sign(ul)*wx*tE*33.*step(px,1.5)*mix(.0026*(.3+old)*R3.w,.011,bus)); // never quite even; hollows of 3 mm in worn lanes, 11 mm where buses brake
  if(bus>.01){ float se=sF-R4.x; bump.xz+=vec2(nL.y,-nL.x)*(sin(sF*7.4+n2.r*5.)*bus*wheel*.022-sign(se)*exp(-sq((abs(se)-R4.y)/1.1))*bus*.035); } // short waves pushed up by braking buses; the bay has sunk a little
#endif
`;

/** pavements. AGE: before the surface is chosen. SOIL: afterwards, dirt at the foot of walls and round posts */
const F = v => (Number.isInteger(v) ? `${v}.` : `${v}`);
const SX = SETTS.line.map(q => q[0]), SZ = SETTS.line.map(q => q[1]), SETTS_D = SETTS.line.slice(1).map(([x, z], i) => { const [a, b] = SETTS.line[i], l = Math.hypot(x - a, z - b); return `{ vec2 q=vP.xz-vec2(${F(a)},${F(b)}); d=min(d,length(q-vec2(${((x - a) / l).toFixed(5)},${((z - b) / l).toFixed(5)})*clamp(dot(q,vec2(${((x - a) / l).toFixed(5)},${((z - b) / l).toFixed(5)})),0.,${l.toFixed(3)}))); }`; }).join(' ');
/** four trunks at a time. b: distance to the edge of the nearest pit (below 0: inside), t: to the bark of the nearest trunk */
const TRUNKS = [...PITS.at.map(([x, z], i) => [x, z, PITS.r[i], PITS.across]), ...PITS.strip.map(q => [...q, -9])], PITS_D = (() => { const A = TRUNKS.map(([x, z, r, c]) => [x * PITS.dx + z * PITS.dz, z * PITS.dx - x * PITS.dz, r, c]); while (A.length % 4) A.push(A[A.length - 1]); let s = ''; for (let i = 0; i < A.length; i += 4) { const v = k => { const l = A.slice(i, i + 4).map(q => q[k].toFixed(3)); return l.every(q => q === l[0]) ? l[0] : `vec4(${l.join(',')})`; }; s += `u=abs(g.x-${v(0)}); w=abs(g.y-${v(1)}); b=min(b,max(u-${F(PITS.along)},w-${v(3)})); t=min(t,sqrt(u*u+w*w)-${v(2)}); `; } return s; })(), PX = TRUNKS.map(q => q[0]), PZ = TRUNKS.map(q => q[1]);
/** beds between the grid pavers: be = distance to the nearest trunk along the street */
const BEDS_GLSL = (() => { const l = BEDS.at.slice(), X = l.map(q => q[0]), Z = l.map(q => q[1]); while (l.length % 4) l.push(l[l.length - 1]); let s = ''; for (let i = 0; i < l.length; i += 4) { const v = n => `vec4(${l.slice(i, i + 4).map(q => F(q[n])).join(',')})`; s += `u_=abs((vP.x-${v(0)})*ax.x+(vP.z-${v(1)})*ax.y); be=min(be,min(min(u_.x,u_.y),min(u_.z,u_.w))); `; } return `if(vP.x>${F(Math.floor(Math.min(...X) - 2))}&&vP.x<${F(Math.ceil(Math.max(...X) + 2))}&&vP.z>${F(Math.floor(Math.min(...Z) - 2))}&&vP.z<${F(Math.ceil(Math.max(...Z) + 2))}){ vec4 u_; ${s}}`; })();
/** round openings and beds for single trunks: od = distance to the middle of the nearest one (beds: to its sides), ok_ = 1 gravel, 2 ring, 3 bed, oR = its size */
const OPEN_GLSL = OPEN.map((o, k) => { const X = o.at.map(q => q[0]), Z = o.at.map(q => q[1]), l = o.at.slice(); while (l.length % 4) l.push(l[l.length - 1]); let s = ''; for (let i = 0; i < l.length; i += 4) { const v = n => `vec4(${l.slice(i, i + 4).map(q => F(q[n])).join(',')})`; s += `u=vP.x-${v(0)}; w=vP.z-${v(1)}; ${o.kind === 'bed' ? `v=max(abs(u*${F(o.dx)}+w*${F(o.dz)}),abs(w*${F(o.dx)}-u*${F(o.dz)}));` : 'v=u*u+w*w;'} d=min(d,min(min(v.x,v.y),min(v.z,v.w))); `; } return `if(vP.x>${F(Math.floor(Math.min(...X) - 1))}&&vP.x<${F(Math.ceil(Math.max(...X) + 1))}&&vP.z>${F(Math.floor(Math.min(...Z) - 1))}&&vP.z<${F(Math.ceil(Math.max(...Z) + 1))}){ vec4 u, w, v; float d=9.; ${s}${o.kind === 'bed' ? '' : 'd=sqrt(d); '}if(d<${F(o.R)}+px){ od=d; oR=${F(o.R)}; ok_=${k + 1}.; if(d<${F(o.R)}) kind=${o.kind === 'bed' ? '8.' : '7.'}; } }`; }).join('\n    ');
export const PAVE_AGE = `
  float bk=0., bq=9., od=9., oR=0., ok_=0.; if(kind>12.5){ bk=kind-12.; bq=8.-8.25*vC.b; kind=0.; } // pavement with a strip for the trees: bk = 1 grid pavers, 2 earth; bq = metres behind the kerb
  // Adamićeva: pavements of old blotchy asphalt instead of slabs
  if(kind<.5){ vec2 q=vP.xz-vec2(-257.,7.); float al=dot(q,vec2(.8746,.4848)); float ac=dot(q,vec2(-.4848,.8746)); if(al>-4.&&al<404.&&abs(ac)<14.) kind=ac<0.&&al<38.4?2.:7.; } // the west end, side of the houses: pale stone slabs (compare_s.md s06)
  if(kind>.5&&kind<1.5&&vP.x>-168.&&vP.x<-90.&&vP.z<135.&&dot(vP.xz-vec2(-127.,30.),vec2(-.4567,.8896))>0.) kind=11.; // square beside Adamićeva, from the corner of Korzo to the Riva: broad slabs, one calm tone (compare_o.md n04)
  float pink=0., grit=0., rim=0., foot_=0.;
  if(kind<1.5||(kind>6.5&&kind<7.5)){
    if(vP.x>${F(BACICA[0])}&&vP.x<${F(BACICA[1])}&&abs(${BACICA_GLSL})<7.){ kind=7.; pink=1.+smoothstep(470.,520.,vP.x); } // Hinka Bačića: reddish-pink asphalt, a stronger red at the bridge
    if(vP.x>${F(Math.min(...SX) - 1)}&&vP.x<${F(Math.max(...SX) + 1)}&&vP.z>${F(Math.min(...SZ) - 1)}&&vP.z<${F(Math.max(...SZ) + 1)}){ float d=9.; ${SETTS_D} if(d<${F(SETTS.half)}) kind=8.; } // Krešimirova: small cobbles under the posts at the corner
    vec2 q=vP.xz-vec2(${F(GRIT.x)},${F(GRIT.z)}); float al=dot(q,vec2(${F(GRIT.dx)},${F(GRIT.dz)})), dq=dot(q,vec2(${F(GRIT.dz)},${F(-GRIT.dx)}));
    if(kind<.5||kind>1.5) if(al>${F(GRIT.from)}&&al<${F(GRIT.to)}&&dq>-1.&&dq<9.){ kind=7.; float w=.03+px, r=(n3.r-.5)*.28+(n2.g-.5)*.22; grit=smoothstep(${F(GRIT.near)}-w,${F(GRIT.near)}+w,dq+r*.5)*(1.-smoothstep(${F(GRIT.far)}-w,${F(GRIT.far)}+w,dq+r))*(1.-smoothstep(${F(GRIT.gap[0])}-w,${F(GRIT.gap[0])}+w,al)*(1.-smoothstep(${F(GRIT.gap[1])}-w,${F(GRIT.gap[1])}+w,al))); } // Krešimirova: white-grey gravel behind the guard rail, then asphalt
  }
  if((kind<1.5||(kind>6.5&&kind<8.5))&&vP.x>${F(Math.floor(Math.min(...PX) - 1.5))}&&vP.x<${F(Math.ceil(Math.max(...PX) + 1.5))}&&vP.z>${F(Math.floor(Math.min(...PZ) - 1.5))}&&vP.z<${F(Math.ceil(Math.max(...PZ) + 1.5))}){ vec2 g=vec2(dot(vP.xz,vec2(${F(PITS.dx)},${F(PITS.dz)})),dot(vP.xz,vec2(${F(-PITS.dz)},${F(PITS.dx)}))); vec4 b=vec4(9.), t=b, u, w; ${PITS_D}float d=min(min(b.x,b.y),min(b.z,b.w)), r=min(min(t.x,t.y),min(t.z,t.w)); if(d<0.) kind=8.; rim=smoothstep(-px*.5,px*.5,d+${F(PITS.edge)})*(1.-smoothstep(-px*.5,px*.5,d)); if(kind>7.5) foot_=1.-smoothstep(.15,.33,r+(n3.b-.5)*.16); } // Krešimirova: the planes in pits of small cobbles, earth between trunk and stones, only on the cobbles
  if(kind<.5||(kind>6.5&&kind<7.5)){ ${OPEN_GLSL} } // Riva, Račkoga, Tesle: openings round the trunks
  // lengths of pavement laid or relaid at different times: hS, distance to the joint eS
  float cl=9.+15.*hp.x, cx=p.x/cl+hp.y*7., ic=floor(cx), eS=(.5-abs(fract(cx)-.5))*cl; vec4 hS=h42(vec2(ic,floor(hp.x*97.)));
  vec2 mW=(vP.xz-uW.xy)*uW.zw;`;
export const PAVE_TAR = `
    float age=clamp(.62+(hp.y-.5)*.35+(hS.x-.5)*.45-.35*step(.86,hS.y)+(n1.r-.5)*.20+(n2.g-.5)*.22,0.,1.); vec4 d=tarD(p,dx,dy,px,.80+.45*hS.z,age); alb=tarC(d,age)*(.86+.28*n2.a)*(.92+.16*n3.g)*(.93+.14*hS.w); rgh=tarR(d,age)+(hS.z-.5)*.10+(n2.a-.5)*.10; bump.xy=(d.xy*2.-1.)*1.05+(n2.rg-.5)*.07;
    float bl=smoothstep(.50,.66,n2.a*.45+n1.g*.25+n3.r*.18+n2.b*.14); alb*=1.-(.16+.16*hS.x)*bl; rgh-=.09*bl; // old damp-looking blotches
#ifndef LOWQ
    { vec2 g=p/vec2(4.7,3.1), ig=floor(g); vec4 r=h42(ig+hp*31.); if(r.x<.26){ vec2 f=(g-ig-.5)*vec2(4.7,3.1)-(r.yz-.5)*vec2(2.2,1.2), hf=vec2(.25+.75*r.w,.20+.35*r.y); vec2 q=hf-abs(f)+(n3.rg-.5)*.05; float e2=min(q.x,q.y), in_=smoothstep(-.004-px*.5,.004+px*.5,e2); alb=mix(alb,alb*mix(.66,1.10,step(.3,r.z)*r.w),in_); rgh+=in_*(r.z-.5)*.12; alb*=1.-.45*(1.-smoothstep(.006,.016+px,abs(e2)))*min(1.,.02/max(px,1e-4)); }
      float w=.010+.02*n2.b, ln=(1.-smoothstep(w,w+.008+px,abs(eS+(n3.g-.5)*.05)))*min(1.,w*2./max(px,1e-4)); alb*=1.-.5*ln; }
#endif
    alb=chips(p,alb,smoothstep(.3,.7,age),px); alb*=pink>1.?mix(vec3(1.46,.96,.86),vec3(1.62,.86,.72),pink-1.):mix(vec3(1.),vec3(1.46,.96,.86),pink);
    if(pink>0.){ float st=1.-smoothstep(.75,.9,vNw.y); // the edge under the kerb stones is not painted red
#ifdef LOWQ
      st=max(st,${BACICA_KERB});
#endif
      alb=mix(alb,vec3(.330,.322,.300)*(.80+.40*n3.g),st); }
    if(grit>.002){ vec4 g=tarD(p*1.7+3.1,dx*1.7,dy*1.7,px*1.7,3.4,.2); vec3 gv=vec3(.310,.306,.292)*clamp(.18+2.05*g.b,.25,1.9)*(.45+.85*g.a)*(.86+.28*n2.a); gv=mix(gv,vec3(.150,.130,.095)*(.7+1.5*g.b),.55*smoothstep(.58,.74,n2.g*.5+n3.b*.5)); alb=mix(alb,gv,grit); rgh=mix(rgh,.95,grit); bump.xy=mix(bump.xy,(g.xy*2.-1.)*1.9,grit); } }`;
export const PAVE_SLABS = `
    if(kind<.5){ alb*=.93+.14*hS.x; rgh+=(hS.y-.5)*.10; } // one length after the other
#ifndef LOWQ
    if(px<.12&&(kind<8.5||kind>9.5)&&soft<.5&&!(kind>10.5&&vP.x<0.)){ vec4 gk=h42(floor(id/vec2(3.,2.))+floor(hp.x*50.)+23.); float fdN=1.-smoothstep(.05,.12,px);
      if(gk.x>.955&&h.x>.25&&(kind<7.5||kind>8.5)){ alb=mix(alb,alb*mix(vec3(1.20,1.19,1.16),vec3(.70),step(.62,gk.y)),fdN); rgh+=.05; } // taken up for a cable: new slabs, or whatever was at hand
      if(h.y<.045&&min(s.x,s.y)>.3){ float an=h.z*3.14, ck=abs(dot(c,vec2(cos(an),sin(an)))-(h.w-.5)*.12+(n3.a-.5)*.09+(n3.g-.5)*.03); alb*=1.-.55*(1.-smoothstep(.002,.005+px,ck))*min(1.,.006/max(px,1e-4))*fdN; } }
#endif
`;
export const SOIL = `
  vec4 gr_=vec4(.5); float cr_=1.; if(ok_>.5||(bk>.5&&bq<${F(STRIP.width + 0.6)})){ gr_=tarD(p*1.7+3.1,dx*1.7,dy*1.7,px*1.7,3.4,.2); cr_=clamp(.18+2.05*gr_.b,.25,1.9)*(.45+.85*gr_.a); } // crumbs and small stones
  if(bk>.5){ float w=.012+px*.6, bd=smoothstep(.17-w,.17+w,bq); vec3 so=vec3(.100,.082,.057)*(.62+.6*n3.g)*mix(1.,cr_,.75);
    if(bk<1.5){ bd*=1.-smoothstep(${F(STRIP.width)}-w,${F(STRIP.width)}+w,bq); if(bd>.002){ // concrete grid pavers of .6 x .4 m, openings of 7 cm full of earth, dust and a little green
      float a=vC.g*3.14159265; vec2 ax=vec2(cos(a),sin(a)), g=vec2(dot(vP.xz,ax),bq), f=fract(g*10.)-.5, m=abs(f), j=abs(fract(g/vec2(.6,.4))-.5)*vec2(.6,.4); float r=max(max(m.x,m.y),(m.x+m.y)*.62)+(n3.a-.5)*.05, pw=px*6., hl=mix(1.-smoothstep(.34-pw,.34+pw,r),.42,smoothstep(.03,.08,px)); vec2 hh=h22(floor(g*10.)+3.); float fl=smoothstep(.52,.74,n2.b*.35+n3.r*.35+.38*hh.x);
      vec3 ba=so, cn=vec3(.186,.178,.158)*(.50+.55*n3.g+.45*n2.a)*mix(1.,cr_,.22); cn*=1.-.45*(1.-smoothstep(.002,.006+px,min(.3-j.x,.2-j.y)))*min(1.,.008/max(px,1e-4)); so*=.62+.38*smoothstep(.36,.16,r); so=mix(so,vec3(.056,.074,.027)*(.45+.55*n3.a+.45*cr_),.85*smoothstep(.50,.66,n2.g*.42+n3.b*.25+.32*hh.y)); so=mix(so,cn*.66*mix(1.,cr_,.35),.60*fl); float be=9., bi=0.; ${BEDS_GLSL} if(be<${F(BEDS.half)}+w){ bi=1.-smoothstep(${F(BEDS.half)}-w,${F(BEDS.half)}+w,be); float ed=smoothstep(${F(BEDS.half - BEDS.edge)}-w,${F(BEDS.half - BEDS.edge)}+w,be); so=mix(so,ba,bi); cn=mix(cn,vec3(.250,.242,.220)*(.62+.40*n3.g+.36*n2.a),bi); hl=mix(hl,1.-ed,bi); } /* bed of earth with a pale edging */
      alb=mix(alb,mix(cn,so,hl),bd); rgh=mix(rgh,mix(.88,.97,hl),bd); vec2 sd=m.x>m.y?vec2(sign(f.x),0.):vec2(0.,sign(f.y)), nz=vec2(-ax.y,ax.x), bw=(ax*sd.x+nz*sd.y)*smoothstep(.27,.33,r)*(1.-smoothstep(.34,.40,r))*clamp(1.-px*45.,0.,1.)*(1.-.6*fl)*(1.-bi)*-.75; bump.xy=mix(bump.xy,vec2(ca*bw.x+sa*bw.y,-sa*bw.x+ca*bw.y)+(n3.rg-.5)*.12+(gr_.xy*2.-1.)*1.5*bi*hl,bd); pudBias-=.10*bd; } }
    else { bd*=1.-smoothstep(-.10,.10,bq-${F(STRIP.width)}+(n3.r-.5)*.34+(n2.g-.5)*.30);
      vec2 s_=vP.xz-vec2(${F(STOP.x)},${F(STOP.z)}); if(abs(s_.x)+abs(s_.y)<9.&&abs(dot(s_,vec2(${F(-STOP.dz)},${F(STOP.dx)})))<${F(STOP.deep)}){ vec2 t_=vP.xz-vec2(${STOP.tree.slice(0, 2).map(F).join(',')}); float e_=(n3.r-.5)*.16; bd=max(bd*smoothstep(-.04,.04,abs(dot(s_,vec2(${F(STOP.dx)},${F(STOP.dz)})))-${F(STOP.half)}+e_),1.-smoothstep(-.04,.04,length(t_)-${F(STOP.tree[2])}+e_)); } // bus stop: asphalt, only the tree keeps its earth
      if(bd>.002){ so=mix(so*.95,vec3(.168,.114,.064)*(.45+.6*n3.a)*mix(1.,cr_,.6),.65*smoothstep(.46,.62,n3.r*.55+n2.a*.45)); // earth with dry leaves
#ifndef LOWQ
      vec4 lf=leaves(p,.10); so=mix(so,lf.rgb,lf.a);
#endif
      alb=mix(alb,so,bd); rgh=mix(rgh,.97,bd); bump.xy=mix(bump.xy,(gr_.xy*2.-1.)*1.5+(n3.rg-.5)*.5,bd); pudBias-=.12*bd; } } }
  if(ok_>.5){ float w=px*.6+.004, in_=1.-smoothstep(oR-w,oR+w,od), e=od+(n3.b-.5)*.10; vec3 so=vec3(.092,.075,.052)*(.62+.6*n3.g)*mix(1.,cr_,.75); // openings round single trunks
    if(ok_<1.5) so=mix(so,vec3(.290,.278,.250)*cr_*(.80+.4*n3.a),.88*smoothstep(.40,.58,n3.r*.4+n2.b*.3+.30*(1.-smoothstep(.25,.50,e)))); // earth and pale gravel
    else if(ok_<2.5){ float rg=smoothstep(oR-.12-w,oR-.12+w,od); so*=1.-.45*rg-.45*smoothstep(oR-.24,oR-.12,od); so=mix(so,vec3(.300,.292,.268)*(.66+.36*n3.g+.30*n2.a),rg); } // a ring of pale concrete, its shade on the earth
    else { in_=1.-smoothstep(oR-.24-w,oR-.24+w,e); if(od<oR) alb*=1.55; } // the frame is laid with small pale cobbles (kind 8)
    alb=mix(alb,so,in_); alb*=1.-.40*(1.-smoothstep(0.,.02+px,abs(od-oR)))*min(1.,.02/max(px,1e-4)); rgh=mix(rgh,.95,in_); bump.xy=mix(bump.xy,(gr_.xy*2.-1.)*(ok_>1.5&&ok_<2.5&&od>oR-.12?.3:1.7)+(n3.rg-.5)*.3,in_); }
  if(foot_>.002){ alb=mix(alb,vec3(.052,.044,.033)*(.65+.7*n3.g),foot_*.92); rgh=mix(rgh,.96,foot_); bump.xy*=1.-.6*foot_; } // earth and shade at the foot of a trunk
  if(rim>.002){ alb=mix(alb,vec3(.232,.225,.206)*(.62+.40*n3.g+.36*n2.a),rim); rgh=mix(rgh,.84,rim); bump.xy*=1.-.8*rim; } // the pale edge of a pit
  { float wd=texture2D(tWall,mW).r*2.5, dirt=1.-smoothstep(.02,.30+.75*n2.g,wd+(n3.b-.5)*.30); dirt*=.25+.95*smoothstep(.35,.65,n1.a*.45+n2.r*.55); alb*=mix(vec3(1.),vec3(.64,.615,.575),dirt); rgh=mix(rgh,.95,dirt*.7);
#ifndef LOWQ
    if(px<.10){ vec2 q4=(vP.xz-uW.xy)/4., i4=floor(q4); vec4 P=texelFetch(tPole,ivec2(i4),0); if(P.a>.2){ vec2 f=(q4-i4)*4.-(P.rg*6.-1.); float r=length(f)-P.b*.64; vec2 hP=h22(floor(vP.xz-f+.5)+5.); if(r<.55&&hP.x>.30){ float k=smoothstep(.30,.60,hP.x), g=n3.b*.6+n3.r*.4, ring=1.-smoothstep(.015,.10+.28*g*hP.y,r); alb*=1.-.34*k*ring; rgh=mix(rgh,.93,ring*k*.5);
        if(P.a>.8&&hP.y>.45){ float a=hP.x*37., st=max(dot(normalize(f+1e-4),vec2(cos(a),sin(a))),0.), ru=(1.-smoothstep(.0,.05+.30*st*st*hP.y,r))*smoothstep(.30,.62,g+.12*st); alb=mix(alb,alb*vec3(1.15,.62,.36),ru*.62*k); } } } }
#endif
  }`;
