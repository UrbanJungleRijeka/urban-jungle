// GLSL of the drivable and walkable ground. Everything is laid out in world metres; weathering follows its cause: wheels, drips, kerbs, feet, water.
// Texture reads at quality high, close up: asphalt 4 noise + 2 field + 2..6 scan (3 copies, 2 arrays; mostly 2 or 4); paving 4 + 2. Low: half of that. Scans are skipped where a pixel covers more than 6 cm.
import { lanes, HIST, STRETCH, MARKS, TRACKS, PAVE_AGE, PAVE_TAR, PAVE_SLABS, SOIL } from './wear_glsl.js';
export const HEAD = `
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec4 h42(vec2 p){ vec4 q=fract(vec4(p.xyxy)*vec4(.1031,.1030,.0973,.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
float sq(float x){ return x*x; }
// pn = footprint of a pixel ACROSS the line of sight (px is the long side). The textures are filtered anisotropically, so grain may stay until pn is large: 40 m instead of 6 m
float pn=0.;
void foot(vec2 dx, vec2 dy, float px){
#ifdef LOWQ
  pn=px;
#else
  pn=max(abs(dx.x*dy.y-dx.y*dy.x)/max(px,1e-6),px*.06);
#endif
}
// Scanned surfaces, layers of two texture arrays: 0 fresh asphalt, 1 old asphalt, 2 limestone, 3 granite. Returns normal x, y | tone / 2.5 | height; sB = colour / 2, roughness
vec4 sB=vec4(.5);
const vec4 FLAT=vec4(.5,.5,.4,.5);
vec4 scan1(float l, vec2 uv, vec2 dx, vec2 dy, float px){ if(pn>.10){ sB=vec4(.5); return FLAT; } float f=smoothstep(.04,.10,pn); dx*=.8; dy*=.8; vec4 r=mix(textureGrad(tS,vec3(uv,l),dx,dy),FLAT,f);
#ifdef LOWQ
  sB=vec4(.5);
#else
  sB=mix(textureGrad(tT,vec3(uv,l),dx,dy),vec4(.5),f);
#endif
  return r; }
// the same without a visible repeat: three offset copies on a triangle grid, usually only one or two of them are read
vec4 scan(float l, vec2 uv, vec2 dx, vec2 dy, float px){
#ifdef LOWQ
  return scan1(l,uv,dx,dy,px);
#else
  if(pn>.10){ sB=vec4(.5); return FLAT; } dx*=.8; dy*=.8;
  vec2 s=mat2(1.,0.,-.57735027,1.15470054)*uv*1.3, b=floor(s), f=s-b; float z=1.-f.x-f.y; vec2 i0,i1,i2; vec3 w; if(z>0.){ i0=b; i1=b+vec2(0.,1.); i2=b+vec2(1.,0.); w=vec3(z,f.y,f.x); } else { i0=b+1.; i1=b+vec2(1.,0.); i2=b+vec2(0.,1.); w=vec3(-z,1.-f.y,1.-f.x); }
  w*=w; w*=w; w*=w; w/=w.x+w.y+w.z; w*=step(vec3(.04),w); w/=w.x+w.y+w.z; vec4 r=vec4(0.), t=vec4(0.); vec3 q;
  if(w.x>0.){ q=vec3(uv+h22(i0),l); r+=w.x*textureGrad(tS,q,dx,dy); t+=w.x*textureGrad(tT,q,dx,dy); } if(w.y>0.){ q=vec3(uv+h22(i1),l); r+=w.y*textureGrad(tS,q,dx,dy); t+=w.y*textureGrad(tT,q,dx,dy); } if(w.z>0.){ q=vec3(uv+h22(i2),l); r+=w.z*textureGrad(tS,q,dx,dy); t+=w.z*textureGrad(tT,q,dx,dy); }
  f.x=smoothstep(.04,.10,pn); sB=mix(t,vec4(.5),f.x); return mix(r,FLAT,f.x);
#endif
}
// fallen leaves: colour + cover. dens = share of 13 cm cells that hold one
vec4 leaves(vec2 p, float dens){
#ifdef LOWQ
  return vec4(0.);
#else
  vec2 c=floor(p/.13), f=p/.13-c-.5; vec4 h=h42(c+17.); if(h.x>dens) return vec4(0.); float a=h.y*6.283, ca=cos(a), sa=sin(a); f+=(h.zw-.5)*.45; f=mat2(ca,-sa,sa,ca)*f; f.y+=f.x*f.x*(h.z-.5)*2.; f*=1.+.7*h.z; float r=length(vec2(f.x,f.y*(1.9+h.w))); vec3 k=mix(mix(vec3(.15,.080,.036),vec3(.25,.165,.060),h.w),vec3(.22,.23,.05),step(.86,fract(h.w*7.3))); return vec4(k*(.72+.28*smoothstep(.008,.03,abs(f.y))),smoothstep(.27,.21,r));
#endif
}
// round spots: chewing gum, oil drips. returns cover
float spots(vec2 p, float cell, float dens, float r0, float r1){ vec2 c=floor(p/cell); vec4 h=h42(c+3.); if(h.x>dens) return 0.; float r=mix(r0,r1,h.w*h.w); vec2 f=(fract(p/cell)-.5)*cell-(h.yz-.5)*(cell-2.*r1); return 1.-smoothstep(r*.72,r,length(f)); }
// asphalt: age 0 = black film of bitumen, 1 = bare, bleached stone
vec4 tarD(vec2 p, vec2 dx, vec2 dy, float px, float sc, float age){ float l=step(.36,age), k=(l>.5?1.05:1.25)*sc; return scan(l,p/k,dx/k,dy/k,px); }
vec3 tarC(vec4 d, float age){ float t=max(.12,1.+(d.b*2.5-1.)*mix(1.25,1.45,age)); return mix(.070,.192,age)*t*(.74+.52*d.a)*mix(vec3(1.),sB.rgb*2.,.35)*mix(vec3(1.01,1.,.975),vec3(1.022,1.,.952),age); }
// single pale chippings in the worn surface, seen from close by
vec3 chips(vec2 p, vec3 alb, float k, float px){
#ifndef LOWQ
  if(px<.022){ k=.30+.70*k; vec2 q=p+(texture2D(tN,p*1.9).rg-.5)*.02; float s=spots(q,.021,.34,.0035,.0090)*k*clamp(1.-px*46.,0.,1.); vec2 h=h22(floor(q/.021)+9.); alb=mix(alb,mix(vec3(.30,.29,.27),vec3(.11,.105,.10),step(.62,h.x))*(.75+.5*h.y),s*.60); }
#endif
  return alb; }
// however bleached, asphalt is not concrete: holds the mean tone of a surface down. What happened to it (lanes, strips, wheels) is multiplied on afterwards, or it would vanish here
float capT(float age){ float b=mix(.070,.192,age); return b>.092?(.092+(b-.092)*.22)/b:1.; }
float tarR(vec4 d, float age){ return clamp(mix(.70,.88,age)+(sB.a-.5)*.55+(.5-d.a)*.35,.38,1.); }
` + MARKS;

// The fine scans average to grey a few car lengths ahead. Carry larger
// variations in the mix, oxidation and exposed aggregate out to that distance.
// The patch pass uses the same world coordinates as the main paving.
// Both the original paving and the repair overlays use the same wear
// strength. Keep the aggregate, paint, wetness and loose leaves independent.
// Low and phones keep the road as it was: none of this is in their shaders.
const CLEAN_ASPHALT = `
#ifndef LOWQ
  vec3 cleanTar = alb, cleanBump = bump;
  float cleanRough = rgh;
  const float asphaltWeathering = 0.70;
#endif`;
const BLEND_WEAR = `
#ifndef LOWQ
  alb = mix(cleanTar, alb, asphaltWeathering);
  rgh = mix(cleanRough, rgh, asphaltWeathering);
  bump = mix(cleanBump, bump, asphaltWeathering);
#endif`;

// Kept short on purpose: on small graphics cards the length of this shader costs more than its reads. The numbers are sums worked out beforehand:
// each line takes the noise the ground has read already (n2, n3) and the scan with its tint (d, sB). The one read of its own, stone, carries the grain that shows from far.
const DRY_WEAR = /* glsl */`
#ifdef FINE // high and ultra. st = the streaks along the lane, 0..1
{
  float cover = road * (1. - .82 * uWet) * (1. - smoothstep(.075,.23,pn));
  if (cover > .002) {
    mat2 rot = mat2(.8,.6,-.6,.8);
    vec2 uv = rot * p / 6.7;
    float ll = .5*log2(px*pn+1e-9); // one level for both directions instead of two gradients
    vec4 stone = textureLod(tS, vec3(uv + .09*n2.rg, 1.), ll + 8.26);
    float grain = clamp(stone.b*1.8 + stone.a*.54 - .99,-.38,.46), both = n2.a + n3.a;
    float mineral = smoothstep(.36,.66, .205*(n2.r+n3.g) + .32*n2.g + .22*n3.a + .14*d.a - .033);
    float binder = smoothstep(.5,.71, .288*(n2.b+n3.b) + .31*n2.a + .24*n3.r - .056);
    float roll = smoothstep(.29,.64, .205*both + .44*n3.g + .168*(d.a-sB.a) + .066);
    float track = clamp(wheel * (.32 + .95*roll), 0., 1.);
    // Fine, broken streaks follow actual traffic rather than the texture axes.
    float value = .476 + .235*mineral - .20*binder + .61*grain + .26*n3.b + .209*d.b + .096*(n2.g+n3.r)
      + (.12+.27*tE) * okL * (.45+roll) * (st*1.4 + d.a*.35 - .875) + wheel*.20 - track*.095;
    // Fresh bitumen is almost neutral. Exposed chips and dust go tawny.
    vec3 tint = mix(vec3(.92,.95,1.),vec3(1.09,1.015,.90),clamp(mineral+.25*age-.25*track,0.,1.));
    alb *= mix(vec3(1.), tint * clamp(value,.40,1.52), cover);
    rgh = mix(rgh, clamp(.73 + .11*mineral - .19*binder - .23*track + grain*.48,.36,.95), cover*.78);
    bump.xz += cover * ((stone.rg-.5)*rot*.48 + (n3.rg-.5)*.065 + vec2(sB.a,d.a)*.10 - .051);

    // Thin branching fractures open in patches, with a pale flaking lip. In pieces, never a whole net
    float fade = cover * smoothstep(.63,.74, .34*n2.b + .224*both + .21*n3.g + .10*d.a + .075*age + .038*tE - .065) * smoothstep(.44,.60,.58*n3.a+.42*n3.r) * (1.-smoothstep(.025,.09,px));
    if (fade > .004) {
      vec2 q = rot * p / 4.7 + .100*n2.ra + .035*n3.ba; float cw = clamp(.35*px,.002,.02); // a crack stays a thin line
      float dist = textureLod(tCr,q,ll + 7.77).r * .027;
      // a noise at a right angle leaves out about half the sides of the cells: single cracks that end somewhere, no honeycomb
      fade *= smoothstep(.40,.52,textureLod(tN, uv.yx*6.1+.3, max(0.,log2(px*233.))).r);
      float chip = fade * (1.-smoothstep(.005,.014+cw,dist)) * min(1.,.012/cw);
      alb *= 1. + .10*chip - .76*fade * (1.-smoothstep(.001,.004+cw,dist)) * min(1.,.007/cw);
      rgh = mix(rgh,.93,chip);
    }
  }
}
#endif`;

export const ASPHALT = `
  float kind=floor(vG.x+.5); vec2 p=vP.xz, dx=dFdx(p), dy=dFdy(p); float px=max(length(dx),length(dy)); foot(dx,dy,px);
  ${lanes('vG.x>3.9')}
#ifdef LOWQ
  if(kind>.5&&kind<3.5){ wheel*=.25; wheelP*=.25; drip*=.4; } float road=kind>.5&&kind<3.5?0.:1.; if(kind>1.5&&kind<3.5){ wheel=wheelP=0.; drip=0.; kd=4.; S.b=0.; bus=0.; okL=wT=0.; }
#else
  if(kind>.5&&kind<3.5){ wheel*=.25; wheelP*=.25; drip*=.4; } float road=kind>.5&&kind<3.5?0.:1.; if(kind>1.5&&kind<3.5){ wheel=wheelP=0.; drip=0.; kd=4.; S.b=0.; S.a=.7417; bus=0.; okL=wT=0.; }
#endif
${STRETCH}  float age=clamp(S.r+D.x*wS+(n1.r-.5)*.18+(n2.g-.5)*.18,0.,1.), old=smoothstep(.25,.65,age);
#ifdef LOWQ
  vec4 d=tarD(p,dx,dy,px,mix(1.,D.z,wS),age);
#else
  // one read of the scans for all: old or new asphalt, or the concrete of yards (con)
  float con=0., sl_=step(.36,age), sk_=(sl_>.5?1.05:1.25)*mix(1.,D.z,wS); if(kind>1.5&&kind<3.5){ vec2 cw=(floor(mat2(.91,.41,-.41,.91)*p/vec2(6.8,5.4))*2.+1.)*vec2(3.4,2.7); con=step(.6575,textureLod(tN,cw*.0061,0.).a*.55+textureLod(tN,cw*.037,0.).r*.45); if(con>.5){ sl_=2.; sk_=2.; } }
  vec4 d=scan(sl_,p/sk_,dx/sk_,dy/sk_,px);
#endif
#ifdef LOWQ
  const float st=.5; // low: straight streaks left out
#else
  float st=mix(.5,texture2D(tN,vec2(offR*.41+n1.r*.12,sF*.013+ln*.37)).r,okL);
#endif
  // streaks that run with the traffic
#ifdef LOWQ
  { float b_=mix(.070,.192,age); tone=min(tone*(b_>.092?(.092+(b_-.092)*.22)/b_:1.),.118/b_)*hst*1.07; }
#else
  tone=min(capT(age)*(1.+(tone-1.)*mix(.9,.5,old)),.118/mix(.070,.192,age))*hist*mix(1.12,1.03,old); // the last factor makes up for the darker wheel paths, so shaded streets do not get darker as a whole
#endif
  alb=tarC(d,age)*(.88+.24*n2.a)*(.93+.14*n3.g)*(.95+.10*st)*tone; rgh=tarR(d,age)+rAdd; bump=vec3(d.x*2.-1.,0.,d.y*2.-1.)*(1.05-.45*wheel);
#ifdef LOWQ
  alb=chips(p,alb,old*(1.-.35*wheel),px);
  // Pod Kaštelom: light coarse asphalt, cut clean and sealed with tar, a row of granite edge stones, one course of flat brown slabs, then old setts with a little grass in the joints
  { vec2 q=p-vec2(92.,-37.); float a=dot(q,vec2(.819,.573)), v0=dot(q,vec2(-.573,.819)); if(abs(a)<27.&&v0>-5.&&v0<13.){ float v=v0+.14*sin(a*.17+.6)+.05*sin(a*.43), pw=.006+px*.5, fd=smoothstep(27.,24.,abs(a))*smoothstep(-5.,-4.,v0)*smoothstep(13.,12.,v0), in_=step(abs(a),25.5)*step(v0,12.5), es=smoothstep(.40-pw,.40+pw,v)*(1.-smoothstep(.58-pw,.58+pw,v))*in_, br=smoothstep(.58-pw,.58+pw,v)*(1.-smoothstep(1.04-pw,1.04+pw,v))*in_, se=smoothstep(1.04-pw,1.04+pw,v)*in_, sharp=clamp(1.-px*18.,0.,1.);
    alb*=mix(vec3(1.),vec3(1.42,1.40,1.35),fd*(1.-se)*(1.-br)*(1.-es)); wheel*=1.-.7*fd; wheelP*=1.-.7*fd;
    // setts: hewn blocks in rows, nearly flat on top, joints of a finger's width
    vec2 g=vec2(a,v-1.04)/vec2(.128,.108); float rw=floor(g.y); vec2 rh=h22(vec2(rw,17.)); g.x=g.x*(.90+.20*rh.x)+rh.y*5.; g+=(n3.gb-.5)*.16; vec4 h=h42(floor(g)+3.); vec2 f=fract(g)-.5-(h.xy-.5)*.05, sz=vec2(.455,.450)-.045*h.zw, dd=abs(f)-sz+.13; float e=length(max(dd,0.))+min(max(dd.x,dd.y),0.)-.13, dm=mix(.84,1.-smoothstep(-.025,.03+px*4.,e),sharp), gr=smoothstep(.50,.72,n3.b*.5+n2.r*.5);
    vec3 jt=mix(vec3(.078,.070,.056),vec3(.060,.076,.030),gr)*(.7+.6*d.b*1.25), st2=mix(vec3(.196,.190,.176),vec3(.128,.124,.117),h.w)*(.65+.7*d.b*1.25)*(.88+.22*h.z); alb=mix(alb,mix(jt,st2,dm),se); vec2 rd=sign(f)*(dd.x>dd.y?vec2(1.,0.):vec2(0.,1.))*smoothstep(-.12,-.01,e)*.42+(h.yz-.5)*.10; bump.xz=mix(bump.xz,bump.xz*.7+(rd.x*vec2(.819,.573)+rd.y*vec2(-.573,.819))*sharp,se); rgh=mix(rgh,mix(.97,.72,dm),se);
    // slabs and edge stones: straight courses with butt joints
    float bx=a/.62, ex=a/.84+.37; vec4 hb=h42(vec2(floor(bx),41.)), he=h42(vec2(floor(ex),57.)); float jw2=.007+px*.6, k=min(1.,.014/max(px,1e-4)), bj=1.-(1.-smoothstep(jw2*.4,jw2,(.5-abs(fract(bx)-.5))*.62))*k, ej=1.-(1.-smoothstep(jw2*.4,jw2,(.5-abs(fract(ex)-.5))*.84))*k;
    alb=mix(alb,mix(vec3(.055,.048,.038),mix(vec3(.190,.150,.115),vec3(.150,.122,.098),hb.x)*(.6+.8*d.b*1.25)*(.92+.16*n2.a),bj),br); rgh=mix(rgh,.78,br); alb=mix(alb,mix(vec3(.055,.050,.042),mix(vec3(.275,.268,.248),vec3(.225,.220,.206),he.x)*(.65+.7*d.b*1.25)*(.92+.16*n2.a),ej),es); rgh=mix(rgh,.70,es);
    float t0=abs(v-.394), t1=min(abs(v-.58),abs(v-1.04)); alb=mix(alb,vec3(.024,.024,.026),(1.-smoothstep(.007,.012+px,t0))*min(1.,.020/max(px,1e-4))*in_*.9); alb=mix(alb,vec3(.058,.051,.041),(1.-smoothstep(.004,.008+px,t1))*min(1.,.012/max(px,1e-4))*in_*.85); } }
#else
  if(con>.5){ // yards and courtyards: poured concrete with joints
    vec2 q=mat2(.91,.41,-.41,.91)*p/vec2(3.4,2.7), e=(.5-abs(fract(q)-.5))*vec2(3.4,2.7); vec4 h=h42(floor(q)); float j=(1.-smoothstep(.004,.010+px,min(e.x,e.y)+(n3.r-.5)*.01))*min(1.,.016/max(px,1e-4));
    alb=vec3(.205,.197,.180)*mix(1.,d.b*2.5,.75)*mix(vec3(1.),sB.rgb*2.,.6)*(.80+.34*h.x)*(.70+.6*n2.g)*(1.-.6*j); rgh=.80+(sB.a-.5)*.4; bump=vec3(d.x*2.-1.+(h.y-.5)*.05,0.,d.y*2.-1.+(h.z-.5)*.05)*.38; age=-2.; }
  { vec2 q=p-vec2(92.,-37.); if(dot(q,q)<920.){ float v0=dot(q,vec2(-.573,.819)), fd=smoothstep(27.,24.,abs(dot(q,vec2(.819,.573))))*smoothstep(-5.,-4.,v0)*smoothstep(13.,12.,v0); wheel*=1.-.7*fd; wheelP*=1.-.7*fd; } } // Pod Kaštelom, see below
#endif
  ${CLEAN_ASPHALT}
#ifndef LOWQ
  alb=chips(p,alb,old*(1.-.35*wheel),px);
#endif
  // pale dust settles where no wheel runs
  float dust=(1.-.7*wheel)*(.04+.26*old)*smoothstep(.44,.66,n2.b*.55+n1.b*.15+n3.a*.3); alb=mix(alb,vec3(.262,.225,.172)*(.7+.6*d.b*1.25),dust); rgh=mix(rgh,.97,dust*.8);
  // wheels polish and darken old asphalt, and scuff the film off the new one; dust stays on the crown between them
  float top=smoothstep(.40,.70,d.a); 
#ifdef LOWQ
  const float near_=0.;
#else
  float dsL=step(R2.z,offR)>.5?R2.x-sF:sF-R2.y, near_=okL*step(-.3,dsL)*(1.-.45*smoothstep(4.,20.,dsL)-.55*smoothstep(32.,60.,dsL))*R3.w;
#endif
  alb*=1.+(d.a-.5)*.55*clamp(1.-px*40.,0.,1.);
  alb*=1.-wheel*(mix(.33,.38,old)+.05*bus+.07*S.g+.10*near_)*(.75+.50*n3.g); float pol=smoothstep(.36,.62,n2.r*.38+n3.r*.37+st*.25); rgh=mix(rgh+.10,.47-.06*S.g+.22*(1.-top)+.22*(1.-pol),wheel*.93*(1.-.36*uNight)); bump*=1.-.35*wheel; alb*=1.+.10*okL*smoothstep(lw*.5-.5,lw*.5-.1,u)*old;
  ${TRACKS}
  // oil: a soft dark line along lane centres, heavy with drips where people wait
  float oil=drip*(.34*R3.w+.60*S.b+.65*bus+.75*near_)*(.35+.9*n3.g*n2.b*1.6)*(.55+.9*st); alb*=mix(vec3(1.),vec3(.47,.46,.445),min(1.,oil*(.65+.65*S.b))); rgh=mix(rgh,.62,min(.7,oil*(.5+.5*S.b)));
#ifndef LOWQ
  if(px<.05){ float sp=spots(p,.31,drip*(.08+.42*S.b)+S.b*.03*road,.012,.075)*clamp(1.-px*18.,0.,1.); alb*=mix(vec3(1.),vec3(.43,.42,.405),sp); rgh=mix(rgh,.34,sp*.8); }
#endif
  // no kerb here (vC.b, from the mesh): the asphalt crumbles into dust and gravel
#ifndef LOWQ
  if(kind<.5&&vC.b>.02){ float r_=kd+(n3.r-.5)*.36+(n2.a-.5)*.34, du=vC.b*(1.-smoothstep(.10,1.1,r_)), gv=vC.b*(1.-smoothstep(.10,.20,r_)); vec3 gc=vec3(.235,.212,.172)*(.45+1.3*d.b)*(.85+.3*n3.b); alb=mix(alb,gc,max(du*.55*(.3+n2.g),gv*.92)); rgh=mix(rgh,.97,max(du*.7,gv)); bump*=1.+.8*gv; }
#endif
#ifndef LOWQ
  // rubber: braking before a stop line, tyres pushed sideways in tight bends
  if(px<.20&&okL>.5&&(S.g>.12||(dsL>-.2&&dsL<42.))){ float up_=step(R2.z,offR), ds=up_>.5?R2.x-sF:sF-R2.y, rb=0.; vec4 h;
    if(ds>-.2&&ds<42.) for(int i=0;i<2;i++){ h=h42(vec2(ln*3.+float(i)*17.+up_*7.,floor(R2.w*997.))); rb+=step(h.x,.40+.60*R3.w)*(.45+.55*h.y)*skid(ds-.6-h.y*12.*float(i),ul,5.+h.w*22.,h.zwxy,px); }
    if(S.g>.12){ float c=sF/9.+ln*.37, i0=floor(c), f=c-i0; h=h42(vec2(i0+ln*5.,floor(R2.w*997.)+R0.x)); rb+=step(h.x,.25+.6*S.g)*(.4+.6*h.y)*.8*skid(f*9.-h.w*2.,ul+(f-.5)*(h.z-.5)*1.3,4.5+h.y*3.,h.wzyx,px); }
    rb*=(.45+.55*top)*(.55+.9*n3.g*n2.g*1.6); rb=min(rb,1.); alb*=1.-.46*rb; rgh=mix(rgh,.62,rb*.6); }
#ifdef LOWQ
  alb*=1.-.55*joint; rgh=mix(rgh,.55,joint*.8); bump*=1.-.6*joint;
#else
  alb*=1.-.38*joint; rgh=mix(rgh,.55,joint*.8); bump*=1.-.6*joint;
#endif
#endif
#ifdef LOWQ
  // crazing: small, rare areas where wheels have worn out an old surface. Single cracks and tar lines are ribbons of their own (PATCH)
#ifndef LOWQ
  float zz=smoothstep(.70,.80,(smoothstep(.25,.8,S.r)*.75+.1)*.45+n2.r*.35+n1.b*.25+wheel*.10)*smoothstep(.45,.7,age);
  if(zz>.01&&px<.05){ vec4 cr=textureGrad(tCr,p/6.,dx/6.,dy/6.); float cz=(1.-smoothstep(.0008,.0042+px,cr.r*.035))*smoothstep(.3,.6,n3.a+zz*.3)*min(1.,.005/max(px,1e-4)); alb*=1.-.36*cz*zz; alb*=1.-.07*zz; }
#endif
  // the seam where two lanes of paving meet
  float sm=okL*road*old*(1.-smoothstep(.010,.020+px,abs(u-lw*.5+(n3.r-.5)*.03)))*min(1.,.045/max(px,1e-4))*smoothstep(.30,.5,n1.g+.1); alb*=1.-.40*sm;
  // the unsupported edge crumbles: coarse, darker, broken; and grit collects where no wheel sweeps
#ifndef LOWQ
  float rav=road*old*(1.-smoothstep(.10,.50+.5*n2.g,kd))*smoothstep(.42,.62,n3.r*.5+n2.a*.5); alb*=1.-.22*rav; rgh=mix(rgh,.97,rav); bump*=1.+.5*rav;
#endif
#else
  // crazing: small, rare areas where wheels have worn out an old surface. Single cracks and tar lines are ribbons of their own (PATCH)
#if !defined(LOWQ) && !defined(FINE)
  float zz=smoothstep(.70,.80,(smoothstep(.25,.8,S.r)*.75+.1)*.45+n2.r*.35+n1.b*.25+wheel*.10)*smoothstep(.45,.7,age);
  if(zz>.01&&px<.05){ vec4 cr=textureGrad(tCr,p/6.,dx/6.,dy/6.); float cz=(1.-smoothstep(.0008,.0042+px,cr.r*.035))*smoothstep(.3,.6,n3.a+zz*.3)*min(1.,.005/max(px,1e-4)); alb*=1.-.36*cz*zz; alb*=1.-.07*zz; }
#endif
  // the seam where two lanes of paving meet
#if !defined(LOWQ) && !defined(FINE)
  float sm=okL*road*old*(1.-smoothstep(.010,.020+px,abs(u-lw*.5+(n3.r-.5)*.03)))*min(1.,.045/max(px,1e-4))*smoothstep(.30,.5,n1.g+.1); alb*=1.-.40*sm;
#endif
  // the unsupported edge crumbles: coarse, darker, broken; and grit collects where no wheel sweeps
#ifndef LOWQ
  float rav=road*old*(1.-smoothstep(.10,.50+.5*n2.g,kd))*smoothstep(.42,.62,n3.r*.5+n2.a*.5); alb*=1.-.22*rav; rgh=mix(rgh,.97,rav); bump*=1.+.5*rav;
#endif
#endif
  // gutter: silt washed to the kerb, leaves caught in it
#ifdef LOWQ
  float gut=(1.-smoothstep(.04,.85,kd))*step(kind,3.5)*(1.-.6*step(.5,kind))+(1.-smoothstep(.04,.6,kd))*step(3.9,vG.x)*.8; alb=mix(alb,vec3(.150,.122,.086)*(.55+.9*n3.b)*(.4+min(kd*4.,.6)),gut*(.45+.45*n2.b)); rgh=mix(rgh,.96,gut*.6); // darkest right at the foot of the kerb, where no broom gets
#else
#ifdef LOWQ
  float gd=.4+min(kd*4.,.6);
#else
  float gd=.30+.70*smoothstep(.05,.15+.22*n2.g,kd);
#endif
  float gut=(1.-smoothstep(.04,.85,kd))*step(kind,3.5)*(1.-.6*step(.5,kind))+(1.-smoothstep(.04,.6,kd))*step(3.9,vG.x)*.8; alb=mix(alb,vec3(.150,.122,.086)*(.55+.9*n3.b)*gd,gut*(.45+.45*n2.b)); rgh=mix(rgh,.96,gut*.6); // darkest right at the foot of the kerb, where no broom gets
#endif
#ifdef LOWQ
  if(px<.03){ vec4 lf=leaves(p,.004*n2.r+gut*gut*.52*smoothstep(.32,.70,n2.g)); alb=mix(alb,lf.rgb,lf.a); rgh=mix(rgh,.8,lf.a); }
#endif
  porous=mix(.9,1.,age); pudBias=(S.a-.45)*.24+wheelP*.055*old+gut*.05-.05;
#ifndef LOWQ
  // Polished aggregate in the wheel paths catches the shallow sun. Coarser
  // patches scatter that highlight, with the same breakup in the base colour.
  float aggregate = smoothstep(.34,.66,n2.g*.48+n3.b*.32+n1.a*.20);
  float burnish = road * (.35 + .65*wheel) * (.5 + .5*aggregate);
  alb *= mix(vec3(1.), vec3(.76,.80,.85) * (.88+.24*aggregate), road);
  rgh = mix(rgh, .36+.14*old, burnish*.78);
  bump *= 1.0 + road*.21;
#endif
#ifndef LOWQ
  ${DRY_WEAR}
#ifdef FINE
  { float side=ul<0.?-1.:1., w=.010+.022*n3.a, k=clamp(.5*px,.003,.055), hot=smoothstep(.44,.58,n2.r*.65+(n2.b+n3.b)*.224-.044); // the seam where two lanes of paving meet, sealed with hot bitumen in places
    float sm=okL*road*max(old*.45*smoothstep(.30,.5,n1.g+.1),hot*.80)*(1.-smoothstep(w-.008,w+.009+k,abs(ul-side*lw*.5+(n2.r-.5)*.30+(n3.r-.5)*.10)))*min(1.,w*1.3/k)*(1.-smoothstep(.10,.30,px));
    alb=mix(alb,vec3(.026,.025,.025),sm); rgh=mix(rgh,.30,sm*hot); bump*=1.-.56*sm; }
  // Fine corrugations under the wheel paths, anchored in street space.
  float rolled = road * smoothstep(.16,.88,wheel) * (1.-gut);
  rgh = clamp(rgh + road*.034 - .118*rolled, .29, 1.);
  bump.xz += (n2.rb-.5)*(.027-.013*rolled);
#endif
  if (road > 0.) {
    ${BLEND_WEAR}
  }
  if(px<.03){ vec4 lf=leaves(p,.004*n2.r+gut*gut*.52*smoothstep(.32,.70,n2.g)); alb=mix(alb,lf.rgb,lf.a); rgh=mix(rgh,.8,lf.a); }
#endif
#ifdef LOWQ
  if(kind>1.5&&kind<3.5){ // yards and courtyards: poured concrete with joints, or old light asphalt
    vec2 pr=mat2(.91,.41,-.41,.91)*p, q=pr/vec2(3.4,2.7), id=floor(q), ec=(.5-abs(fract(q)-.5))*vec2(3.4,2.7), cw=(floor(q/2.)*2.+1.)*vec2(3.4,2.7), e=ec; vec4 h=h42(id); float con=smoothstep(.655,.66,textureLod(tN,cw*.0061,0.).a*.55+textureLod(tN,cw*.037,0.).r*.45); float j=(1.-smoothstep(.004,.010+px,min(e.x,e.y)+(n3.r-.5)*.01))*min(1.,.016/max(px,1e-4)); vec4 cd=scan(2.,p/2.,dx/2.,dy/2.,px);
    vec3 cc=vec3(.205,.197,.180)*mix(1.,cd.b*2.5,.75)*mix(vec3(1.),sB.rgb*2.,.6)*(.80+.34*h.x)*(.70+.6*n2.g); cc*=1.-.6*j; alb=mix(alb,cc,con); rgh=mix(rgh,.80+(sB.a-.5)*.4,con); bump=mix(bump,vec3(cd.x*2.-1.+(h.y-.5)*.05,0.,cd.y*2.-1.+(h.z-.5)*.05)*.38,con); porous=1.-.3*con; pudBias=.02; }
#else
  // Pod Kaštelom: light coarse asphalt, cut clean and sealed with tar, a row of granite edge stones, one course of flat brown slabs, then old setts with a little grass in the joints
  { vec2 q=p-vec2(92.,-37.); float a=dot(q,vec2(.819,.573)), v0=dot(q,vec2(-.573,.819)); if(abs(a)<27.&&v0>-5.&&v0<13.){ float v=v0+.14*sin(a*.17+.6)+.05*sin(a*.43), pw=.006+px*.5, fd=smoothstep(27.,24.,abs(a))*smoothstep(-5.,-4.,v0)*smoothstep(13.,12.,v0), in_=step(abs(a),25.5)*step(v0,12.5), es=smoothstep(.40-pw,.40+pw,v)*(1.-smoothstep(.58-pw,.58+pw,v))*in_, br=smoothstep(.58-pw,.58+pw,v)*(1.-smoothstep(1.04-pw,1.04+pw,v))*in_, se=smoothstep(1.04-pw,1.04+pw,v)*in_, sharp=clamp(1.-px*18.,0.,1.);
    alb*=mix(vec3(1.),vec3(1.42,1.40,1.35),fd*(1.-se)*(1.-br)*(1.-es));
    // setts: hewn blocks in rows, nearly flat on top, joints of a finger's width
    vec2 g=vec2(a,v-1.04)/vec2(.128,.108); float rw=floor(g.y); vec2 rh=h22(vec2(rw,17.)); g.x=g.x*(.90+.20*rh.x)+rh.y*5.; g+=(n3.gb-.5)*.16; vec4 h=h42(floor(g)+3.); vec2 f=fract(g)-.5-(h.xy-.5)*.05, sz=vec2(.455,.450)-.045*h.zw, dd=abs(f)-sz+.13; float e=length(max(dd,0.))+min(max(dd.x,dd.y),0.)-.13, dm=mix(.84,1.-smoothstep(-.025,.03+px*4.,e),sharp), gr=smoothstep(.50,.72,n3.b*.5+n2.r*.5);
    vec3 jt=mix(vec3(.078,.070,.056),vec3(.060,.076,.030),gr)*(.7+.6*d.b*1.25), st2=mix(vec3(.196,.190,.176),vec3(.128,.124,.117),h.w)*(.65+.7*d.b*1.25)*(.88+.22*h.z); alb=mix(alb,mix(jt,st2,dm),se); vec2 rd=sign(f)*(dd.x>dd.y?vec2(1.,0.):vec2(0.,1.))*smoothstep(-.12,-.01,e)*.42+(h.yz-.5)*.10; bump.xz=mix(bump.xz,bump.xz*.7+(rd.x*vec2(.819,.573)+rd.y*vec2(-.573,.819))*sharp,se); rgh=mix(rgh,mix(.97,.72,dm),se);
    // slabs and edge stones: straight courses with butt joints
    float bx=a/.62, ex=a/.84+.37; vec4 hb=h42(vec2(floor(bx),41.)), he=h42(vec2(floor(ex),57.)); float jw2=.007+px*.6, k=min(1.,.014/max(px,1e-4)), bj=1.-(1.-smoothstep(jw2*.4,jw2,(.5-abs(fract(bx)-.5))*.62))*k, ej=1.-(1.-smoothstep(jw2*.4,jw2,(.5-abs(fract(ex)-.5))*.84))*k;
    alb=mix(alb,mix(vec3(.055,.048,.038),mix(vec3(.190,.150,.115),vec3(.150,.122,.098),hb.x)*(.6+.8*d.b*1.25)*(.92+.16*n2.a),bj),br); rgh=mix(rgh,.78,br); alb=mix(alb,mix(vec3(.055,.050,.042),mix(vec3(.275,.268,.248),vec3(.225,.220,.206),he.x)*(.65+.7*d.b*1.25)*(.92+.16*n2.a),ej),es); rgh=mix(rgh,.70,es);
    float t0=abs(v-.394), t1=min(abs(v-.58),abs(v-1.04)); alb=mix(alb,vec3(.024,.024,.026),(1.-smoothstep(.007,.012+px,t0))*min(1.,.020/max(px,1e-4))*in_*.9); alb=mix(alb,vec3(.058,.051,.041),(1.-smoothstep(.004,.008+px,t1))*min(1.,.012/max(px,1e-4))*in_*.85); } }
#endif`;

/** The wide ground of the harbour (Delta and the east port), a mesh and a program of its own from medium quality up (yard.js, batches.js); low and phones show it with ASPHALT.
 *  Lanes poured along the quay, sealed cracks, broken corners, oil and old paint all lie in one picture (tools/bake_yard.mjs, 134.4 x 67.2 m), read once. No lanes, wheels or kerbs here, so none of that is calculated.
 *  yq = metres along and across the quay; yt = the picture: r edges (above .75 bitumen, below .25 paint), g tone (.6 = mean), b roughness (.375 = unchanged, 1 = concrete), a tracks (1 none, .75 their edge). Each row of tiles is moved by 3/8, so no piece comes back beside itself */
export const YARD = `
  vec2 p=vP.xz, dx=dFdx(p), dy=dFdy(p); float px=max(length(dx),length(dy)); foot(dx,dy,px);
  vec2 yA=p.x>(p.y>403.?563.:548.)?vec2(.9714,.2377):vec2(.8767,.4810), yn=vec2(-yA.y,yA.x), yq=vec2(dot(p,yA),dot(p,yn)), ys=vec2(1./134.4,1./67.2), yu=yq*ys; yu.x+=floor(yu.y)*.375;
  vec2 gx=vec2(dot(dx,yA),dot(dx,yn)), gy=vec2(dot(dy,yA),dot(dy,yn)); vec4 yt=textureGrad(tY,yu+(n3.rg-.5)*.11*ys*clamp(1.5-px*30.,0.,1.),gx*ys,gy*ys);
  // old lanes are light and bare, new ones dark; the scan is that of old asphalt, or of concrete
  float con=step(.88,yt.b), age=clamp(.70+(yt.g-.6)*.9+(n1.r-.5)*.18+(n2.g-.5)*.18,.37,1.), old=smoothstep(.25,.65,age), sk_=con>.5?2.:1.05; vec4 d=scan(1.+con,p/sk_,dx/sk_,dy/sk_,px);
  if(con>.5){ vec2 q=yq/vec2(3.36,2.8), e=(.5-abs(fract(q)-.5))*vec2(3.36,2.8); vec4 h=h42(floor(q)); float j=(1.-smoothstep(.004,.010+px,min(e.x,e.y)+(n3.r-.5)*.01))*min(1.,.016/max(px,1e-4));
    alb=vec3(.205,.197,.180)*mix(1.,d.b*2.5,.75)*mix(vec3(1.),sB.rgb*2.,.6)*(.80+.34*h.x)*(.70+.6*n2.g)*(1.-.6*j); rgh=.90+(sB.a-.5)*.4; bump=vec3(d.x*2.-1.+(h.y-.5)*.05,0.,d.y*2.-1.+(h.z-.5)*.05)*.38; porous=.7; }
  else { alb=tarC(d,age)*(.88+.24*n2.a)*(.93+.14*n3.g)*min(capT(age)*1.03,.118/mix(.070,.192,age))*yt.g*1.62*mix(vec3(.965,.99,1.035),vec3(1.035,1.,.95),smoothstep(.45,.75,yt.g)); rgh=tarR(d,age)+.10+(n2.a-.5)*.16; bump=vec3(d.x*2.-1.,0.,d.y*2.-1.)*1.05; alb=chips(p,alb,old,px);
    float fb=length(vec2(gx.y,gy.y)), yb=(yq.y+(n2.b-.5)*.12+(n3.g-.5)*.035)/4.2, eb=(.5-abs(fract(yb)-.5))*4.2, sm_=(1.-smoothstep(.014,.024+fb,eb))*min(1.,.040/max(fb,1e-4))*(.45+.55*smoothstep(.35,.55,n2.r*.6+n3.b*.4)); alb*=1.-.50*sm_; rgh=clamp(rgh+(yt.b*1.3333-.5)*1.3-.2*sm_,.3,1.); bump*=1.-.6*sm_; porous=mix(.9,1.,age); }
  alb*=1.+(d.a-.5)*.55*clamp(1.-px*40.,0.,1.);
  { float k=clamp(px,.03,.25), pt=(1.-smoothstep(.25-k,.25+k,yt.r))*smoothstep(.25,.50,d.a*.6+n3.b*.5), st=smoothstep(.75-k,.75+k,yt.r); // paint lasts on the stones and is gone between them
    alb=mix(alb,vec3(.225,.221,.205)*(.75+.5*n2.g),pt*.55); alb=mix(alb,vec3(.030,.030,.032)*(.8+.4*n3.g),st*.80); rgh=mix(rgh,.50+.16*n3.r,st*.85); bump*=1.-.65*st; }
  // rubber lies on the stones, so the grain cuts the edge of a track
  { float k=clamp(px*2.,.10,.5), tk=smoothstep(.5-k,.5+k,(1.-yt.a)*2.+((d.a-.5)*.35+(n3.g-.5)*.2)*clamp(1.-px*12.,0.,1.))*(1.-con); alb*=1.-.19*tk; rgh-=.09*tk; }
  // grit where the ground ends
  { float gr=(1.-smoothstep(.10,2.4,texture2D(tLane,(vP.xz-uW.xy)*uW.zw).a*4.+(n2.a-.5)*2.2))*smoothstep(.30,.62,n3.b*.6+n3.a*.4); alb=mix(alb,vec3(.196,.180,.150)*(.45+1.2*d.b),.60*gr); rgh=mix(rgh,.97,gr*.8); }
#ifdef FINE
  // Long passes of the roller across Delta. Concrete is brushed across
  // the pour, asphalt has a cooler, polished centre and rough shoulders.
  vec2 mill = yq + (n2.rg-.5)*.16;
  vec4 passTex = textureGrad(tN, mill*vec2(.009,.17), gx*vec2(.009,.17), gy*vec2(.009,.17));
  float swath = smoothstep(.28,.72, .6*passTex.r+.4*n2.b);
  float seal = smoothstep(.69,.85,yt.r);
  float panel = smoothstep(.38,.60,yt.g);
  alb *= mix(vec3(.86,.89,.93),vec3(1.09,1.075,1.04),panel)*(.92+.16*swath);
  rgh = mix(rgh, mix(.49,.81,swath) + .09*con, .65);
  rgh = mix(rgh,.29,seal);
  bump.xz += yn * ((passTex.b-.5)*(.064+.034*con)) + (n2.rb-.5)*.024;
#endif
  pudBias=.02;`;

/** Repairs laid over the asphalt. uv -1..1 across and along, colour = (half width / 4 m, half length / 32 m, type), alpha = daylight. */
export const PATCH = `
  vec2 p=vP.xz, dx=dFdx(p), dy=dFdy(p); float px=max(length(dx),length(dy)); vec2 hs=vec2(vC.r*4.,vC.g*32.); float ty=vC.b; foot(dx,dy,px);
  ${lanes('')}
${HIST}
  float full=step(.70,ty)*step(.002,vC.g); // laid over the whole width: worn like any road
  vec2 e2=(1.-abs(vG))*hs; if(ty>.70&&ty<.998) e2.x=9.; float wob=(n3.r-.5)*.13+(n3.g-.5)*.07+(n2.a-.5)*.14-.055, e=min(e2.x,e2.y)+wob*min(1.,hs.x*2.2); float sA=clamp(S.r+D.x*wT,0.,1.), nA=clamp(ty>.70?(ty-.70)/.30:ty/.70,0.,1.), age=clamp((ty>.70?sA+(step(.5,nA)-.5)*.34+(nA-.5)*.16:sA*mix(.10,.62,nA))+(n1.b-.5)*.12+(n2.r-.5)*.16,0.,1.);
  vec4 d=tarD(p+31.7,dx,dy,px,mix(.85,1.15,fract(ty*13.)),age); alb=tarC(d,age)*capT(age)*(.90+.20*n2.a)*(.94+.12*n3.g)*(vC.g<.002?1.:(ty>.998?1.24:ty<.006?.50:ty>.70?.84+.26*fract(ty*47.):.80+.16*fract(ty*47.))*mix(1.,1.+(D.y-1.)*.5,wT)); rgh=tarR(d,age)-.14*step(ty,.70); bump=vec3(d.x*2.-1.,0.,d.y*2.-1.)*(1.05-.4*wheel);
  ${CLEAN_ASPHALT}
  alb=chips(p,alb,smoothstep(.3,.7,age),px); alb*=(1.-wheel*mix(.12,.36*(.75+.50*n3.g),full))*mix(1.,hist*1.06,full); rgh=mix(rgh,mix(.42,.52,full)+.28*(1.-d.a),wheel*.6)-laneH*laneA*.45*okL*full; alb*=mix(vec3(1.),vec3(.49,.48,.465),min(1.,drip*(.12+.5*S.b)*n3.g*2.));
  bump.xz+=(n2.rg-.5)*.045;
#ifdef FINE
  { float road=step(.002,vC.g)*mix(.65,1.,full), st=.5+(n3.g-.5)*.6; // no streaks are read for patches
    ${DRY_WEAR}
  }
#endif
  // sealed edge: a band of poured bitumen, or a bare cut that has opened a little
  float band=step(.32,fract(ty*29.)), bw=mix(.006,.012+.045*n2.b*n3.b,band), sl=(1.-smoothstep(bw,bw+.008+px,e))*min(1.,(bw*2.)/max(px,1e-4)); sl*=.25+.75*smoothstep(.35,.60,n3.g*.6+n2.r*.4); alb=mix(alb,vec3(.030,.030,.031),sl*mix(.20,.34,band)); rgh=mix(rgh,mix(.9,.55,band),sl); bump*=1.-.7*sl;
  vec2 od=vec2(dFdx(e),dFdy(e)); float lip=smoothstep(.05,.0,abs(e-.012))*clamp(1.-px*30.,0.,1.); vec3 ge=dFdx(vP)*od.x+dFdy(vP)*od.y; bump-=normalize(ge+vec3(1e-6))*lip*.10;
#ifdef FINE
  float edgeBead = band * smoothstep(-.01,.018,e) * (1.-smoothstep(.02,.075+px,e));
  rgh = mix(rgh, .30+.12*n3.g, edgeBead*.76);
  bump.xz += (n2.rb-.5)*.021 - normalize(ge.xz+1e-6)*lip*.057;
#endif
  if(ty>.70){ float gut=1.-smoothstep(.04,.85,kd); alb=mix(alb,vec3(.150,.122,.086)*(.55+.9*n3.b),gut*(.2+.5*n2.b)); }
  ${BLEND_WEAR}
  porous=.9; pudBias=(S.a-.45)*.24+wheelP*.04-.05; float al=smoothstep(-.022-px*.5,.022+px*.5,e);
  if(vC.g<.002){ // ribbon: one crack or one hand-poured line of tar. uv.x sideways / 0.2 m, uv.y 0 at the ends .. 1; colour r = width, b = strength, > .5 tar
    vec4 m1=texture2D(tN,p*1.13+7.); float x=abs(vG.x*.2+(n3.r-.5)*.17+(m1.g-.5)*.10+(m1.a-.5)*.03), tar=step(.5,ty), k=fract(ty*2.)*.999; bump=vec3(d.x*2.-1.,0.,d.y*2.-1.)*.8;
    float gap=smoothstep(.30,.46,n3.b*.6+m1.r*.4+vG.y*.12), w=vC.r*.012*(.35+1.1*m1.b)*vG.y; float cr=(1.-smoothstep(w*.6,w+.003+px,x))*min(1.,(w*2.+.002)/max(px,1e-4))*gap*(.42+.25*k)*smoothstep(.30,.55,S.r);
    float wt=(.018+.020*m1.b*vC.r)*smoothstep(0.,.35,vG.y), tl=(1.-smoothstep(wt-.006-px*.5,wt+.008+px*.5,x))*min(1.,(wt*2.)/max(px,1e-4))*smoothstep(.12,.30,n3.b+vG.y*.2);
    alb=mix(vec3(.030,.029,.027),vec3(.036,.036,.037)*(.9+.4*n3.g),tar); rgh=mix(.97,.33+.12*n3.b,tar); bump*=mix(1.,.35,tar); al=mix(cr,tl*(.55+.25*k),tar); pudBias=-.05;
#ifndef LOWQ
    al*=asphaltWeathering;
#endif
  }
  diffuseColor.a=al*smoothstep(.115,.19,S.r);`;

export const PAVING_FN = `
vec2 s, id, c, dir; vec3 A, B; vec4 h; float jw, cr, tarOnly, soft, band, gl, grv, tilt, e;
void lay(vec2 p, float kind, float ct, vec2 hp, vec2 nw, float px){
  // laying pattern: s = slab size, q = cell coordinates, jw = joint width, cr = corner radius
  s=vec2(.8,.4); jw=.007; cr=.006; tarOnly=soft=band=0.; vec2 pw=p, q; A=B=vec3(.24); gl=.74; grv=.24; tilt=.025;
  if(kind>8.5&&kind<9.5){ // irregular polygons of limestone, wide pale mortar joints
    vec2 g=p/.62, b=floor(g), f=g-b, mr=vec2(0.), mb=vec2(0.); float md=9.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 o=vec2(float(i),float(j)), r=o+.12+.76*h22(b+o)-f; float d=dot(r,r); if(d<md){ md=d; mr=r; mb=o; } }
    float d1=9.; vec2 dn=vec2(1.,0.); for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 o=mb+vec2(float(i),float(j)), r=o+.12+.76*h22(b+o)-f, q2=r-mr; if(dot(q2,q2)>1e-5){ float d=dot(.5*(mr+r),normalize(q2)); if(d<d1){ d1=d; dn=normalize(q2); } } }
    s=vec2(.62); id=b+mb; c=-mr*.62; e=d1*.62; dir=dn; h=h42(id+11.); jw=.022; cr=.014; A=vec3(.345,.330,.290); B=vec3(.255,.245,.220); gl=.70; tilt=.04; grv=.34; return; }
  if(kind>11.5){ s=vec2(.6,.3); q=p/s; q.x+=.5*mod(floor(q.y),2.); A=vec3(.300,.205,.160); B=vec3(.232,.158,.126); gl=.78; jw=.006; cr=.006; tilt=.022; grv=.22; } // forecourt of the railway station, hospital: rectangular slabs, pale red-brown, worn
  else if(kind>10.5){ s=vec2(.6); if(vP.x<0.) s=vec2(1.2,.8); q=p/s; A=vec3(.420,.385,.320); B=vec3(.372,.342,.286); gl=.74; jw=.006; tilt=.015; grv=.22; if(vP.x<0.){ q.x+=.5*mod(floor(q.y),2.); A=vec3(.455,.392,.342); B=vec3(.435,.374,.325); jw=.005; tilt=.008; } } // east end of Korzo: square pale beige slabs; square beside Adamićeva: broad slabs, pale pinkish beige
  else if(kind>9.5){ s=vec2(1.1,.72); q=p/s; q.x+=.5*mod(floor(q.y),2.)+.21*h22(vec2(floor(q.y),3.)).x; A=vec3(.168,.165,.158); B=vec3(.122,.121,.118); gl=.60; jw=.012; cr=.016; tilt=.04; grv=.32; } // Jelačićev trg: big worn dark slabs
  else if(kind>7.5){ // granite setts in shallow arcs
    pw+=(nw-.5)*.010; float ax=(fract(pw.x/1.26)-.5)*1.26; pw.y+=ax*ax*.62; s=vec2(.105,.10); q=pw/s; q.x+=.5*mod(floor(q.y),2.); jw=.013; cr=.020; A=vec3(.205,.200,.190); B=vec3(.135,.132,.128); gl=.62; tilt=.10; grv=.35; }
  else if(kind>6.5){ tarOnly=1.; q=p/s; } // old town lanes: asphalt from wall to wall
  else if(kind<.5){ // pavements: asphalt outside the centre, concrete tiles or stone slabs in the middle of town
    float t=ct>.45?hp.x:.25+hp.x*.6*1.25; if(ct>.45?t>.74:true) tarOnly=1.; else if(t<.42){ s=vec2(.40); A=vec3(.208,.198,.180); B=vec3(.250,.236,.208); q=p/s; gl=.86; } else { s=vec2(.80,.50); A=vec3(.245,.230,.200); B=vec3(.290,.272,.234); q=p/s; q.x+=.5*mod(floor(q.y),2.); gl=.66; jw=.009; cr=.012; } if(tarOnly>.5) q=p/s; }
  else if(kind<1.5){ // Korzo and Jadranski trg: dull pinkish-brown rectangles in running bond, framed by single rows of pale stone
    vec2 m=mod(p,8.4), b=floor(p/8.4); A=vec3(.44,.355,.31); B=vec3(.36,.285,.25); gl=.80; grv=.22; jw=.006;
    if(m.x<.4){ band=1.; s=vec2(.4,.8); q=vec2(m.x/.4,p.y/.8)+vec2(b.x*50.,0.); } else if(m.y<.4){ band=1.; s=vec2(.8,.4); q=vec2(p.x/.8,m.y/.4)+vec2(0.,b.y*50.+9.); } else { vec2 r=m-.4; if(vP.x<70.||h22(b+5.).x>.55){ s=vec2(.7071); q=mat2(.7071068,-.7071068,.7071068,.7071068)*r/s; q+=b*40.; } else { q=r/s; q.x+=.5*mod(floor(q.y),2.); q+=b*40.; } } }
  else if(kind>5.5){ s=vec2(1.2); q=p/s; A=vec3(.300,.290,.262); B=vec3(.272,.262,.236); gl=.78; jw=.008; vec2 l=abs(fract(p/3.6)-.5)*3.6; band=0.; soft=(1.-smoothstep(.045,.05+px,min(1.8-l.x,1.8-l.y)))*min(1.,.1/max(px,1e-4)); }
  else if(kind>4.5&&kind<5.5){ // the Riva quay: big worn limestone blocks in rough courses, wide mortared or tarred joints
    pw+=(nw-.5)*.060; float r=floor(pw.y/.64), l=.62+.62*h22(vec2(r,3.)).x; s=vec2(l,.64); q=vec2(pw.x/l+h22(vec2(r,9.)).y*7.,pw.y/.64); jw=.014+.034*h22(floor(q)+5.).x; cr=.042; A=vec3(.440,.402,.330); B=vec3(.350,.324,.272); gl=.68; tilt=.050; grv=.50; }
  else if(kind>3.5){ s=vec2(.6,.4); q=p/s; q.x+=.5*mod(floor(q.y),2.); float r=length(p-vec2(floor(p.x/14.)*14.+7.,-6.)), bd=abs(fract(r/6.5)-.5)*6.5; band=step(bd,.55); A=vec3(.232,.226,.208); B=vec3(.195,.190,.176); gl=.66; jw=.009; cr=.010; tilt=.035; }
  else if(kind>2.5){ // old town: grey karst limestone, courses of unequal length, shiny from feet
    pw+=(nw-.5)*.012; float r=floor(pw.y/.42), l=.52+.42*h22(vec2(r,5.)).x; s=vec2(l,.42); q=vec2(pw.x/l+h22(vec2(r,2.)).y*5.,pw.y/.42); jw=.011; cr=.014; A=vec3(.275,.268,.246); B=vec3(.205,.200,.188); gl=.60; tilt=.04; grv=.30; }
  else { s=vec2(.9,.6); q=p/s; A=B=vec3(.30,.282,.248); gl=.8; }
  id=floor(q); c=(fract(q)-.5)*s; vec2 dd=abs(c)-.5*s+cr; e=cr-length(max(dd,0.))-min(max(dd.x,dd.y),0.); h=h42(id+floor(hp.x*50.)); if(kind>10.5&&kind<11.5&&vP.x<0.) h=mix(h,vec4(.5),.65); dir=sign(c)*(dd.x>dd.y?vec2(1.,0.):vec2(0.,1.)); if(kind>.5&&kind<1.5&&s.x>.70&&s.x<.71) dir=vec2(dir.x-dir.y,dir.x+dir.y)*.7071;
}
`;
export const PAVING = `
  float kind=floor(vG.x+.5), ca=cos(vG.y), sa=sin(vG.y); vec2 p=vec2(ca*vP.x+sa*vP.z,-sa*vP.x+ca*vP.z), dx=dFdx(p), dy=dFdy(p); float px=max(length(dx),length(dy)); foot(dx,dy,px); vec2 hp=h22(vec2(floor(vG.y*512.+.25),7.)); /* angles are stored in 1/1024: +.25 keeps the id steady */ float ct=vC.r; ${PAVE_AGE}
  float wear=smoothstep(.35,.65,n1.g*.5+n2.g*.5), deep=0.; 
#ifdef PARALLAX
  // open joints have depth close by: follow the line of sight down into them, then look for the sun from there. All looks at the pattern (first, 4 steps, 3 halvings, end, sun, back) go through ONE call of lay() in one loop:
  // each call written out costs the compiler a second at every start of the game
  { vec2 p0=p, q=p, vt=vec2(0.), lt=vec2(0.); float D=0., lo=0., hi_=1., t=.25, n=0.; int st=0;
    #if NUM_DIR_LIGHTS > 0
      { vec3 W=(vec4(directionalLights[0].direction,0.)*viewMatrix).xyz; lt=vec2(ca*W.x+sa*W.z,-sa*W.x+ca*W.z)/max(W.y,.12); }
    #endif
    for(int i=0;i<11;i++){ lay(q,kind,ct,hp,n3.rg,px); bool wall=e>jw*.5;
      if(st==0){ if(px>=.016||tarOnly>.5||(kind>8.5&&kind<9.5)||e>=jw*.5) break; D=kind>4.5&&kind<5.5?.020:kind>7.5?.014:jw*1.1; vec3 V=normalize(cameraPosition-vP); vt=vec2(ca*V.x+sa*V.z,-sa*V.x+ca*V.z)/max(V.y,.10); st=1; }
      else if(st==1){ if(wall){ hi_=t; st=2; t=(lo+hi_)*.5; } else { lo=t; t+=.25; if(t>1.1) st=3; } }
      else if(st==2){ if(wall) hi_=t; else lo=t; n+=1.; t=(lo+hi_)*.5; if(n>2.5) st=3; }
      else if(st==3){ if(e>=jw*.5||dot(lt,lt)==0.) break; q=p+lt*D*.7; st=4; continue; } // the wall of the joint, or its floor
      else if(st==4){ deep+=step(jw*.5,e)*.6; q=p; st=5; continue; } else break;
      if(st==3){ deep=hi_; p=p0-vt*D*hi_; q=p; } else q=p0-vt*D*t; } }
#else
  lay(p,kind,ct,hp,n3.rg,px);
#endif
  if(tarOnly<.5){ if(kind>11.5){ float fr=smoothstep(.06,.20,px); h=mix(h,vec4(.5),fr); e=mix(e,.08,fr); } // slabs smaller than a few pixels run together, or they would flicker
    float calm=kind>10.5&&kind<11.5&&vP.x<0.?1.:0.; // square beside Adamićeva: thin joints without dark margins
    float gr=kind>.5&&kind<1.5&&band<.5?1.:0., gs=gr>.5?.9:2.; vec4 g=scan1(2.+gr,p/gs+h.xy*3.,dx/gs,dy/gs,px); /* every slab is its own piece of stone */ vec3 base=mix(A,B,h.x); if(band>.5) base=mix(vec3(.44,.375,.285),vec3(.37,.32,.245),h.x*.8);
    if(kind>.5&&kind<1.5&&band<.5){ float tn=h.x<.65?h42(floor(id/vec2(3.,2.))+7.).w:h.w; /* two of three slabs share the tone of their neighbours: they came off the lorry together */ base=mix(tn<.34?vec3(.455,.362,.306):tn<.62?vec3(.372,.280,.224):tn<.88?vec3(.400,.352,.298):vec3(.520,.446,.360),vec3(.422,.337,.279),.32)*(.80+.36*h.x); } // grey-pink, brown-pink, warm grey, a few almost beige
    if(kind>4.5&&kind<5.5&&h.w>.94) base=vec3(.215,.208,.19); // blocks replaced with concrete
    base=mix(base,vec3(.27,.085,.055),soft);
    float vn=texture2D(tN,p*vec2(.55,1.3)+h.zw*7.).r; // cloudy veins inside a slab
    alb=base*(1.+(h.y-.5)*(gr>.5?.10:.22))*mix(1.,g.b*2.5,gr>.5?.62:.95)*mix(vec3(1.),sB.rgb*2.,gr>.5?.40:.75)*(.80+.40*n2.a)*mix(vec3(.90,.88,.87),vec3(1.10,1.12,1.12),vn);
    float quay=kind>4.5&&kind<5.5?1.:0.; rgh=clamp(gl+(h.z-.5)*(gr>.5?.32:.18)+(sB.a-.5)*.24+(.5-g.a)*.14-(kind>.5?.14:.03)*wear,mix(.50,.40,quay),1.); // polish follows where people walk, smoothly; the grain only roughens it
    float near=1.-smoothstep(.10,.30,px); alb*=.80+.40*g.a; bump.xy=vec2(g.x*2.-1.,g.y*2.-1.)*grv*(1.6-.6*wear)+(h.zw-.5)*tilt*near; if(kind>7.5) bump.xy+=(kind<8.5?c*2.6:vec2(0.))*clamp(1.-px*22.,0.,1.); // setts are domed
    if(kind>4.5&&kind<5.5){ float bl=smoothstep(.47,.50,abs(fract(p.y/2.5)-.5)+.0)*step(mod(p.x,40.),4.6)*step(.55,h22(vec2(floor(p.x/40.),4.)).x); alb=mix(alb,vec3(.10,.20,.36),bl*.55*smoothstep(.42,.6,n3.r*.5+g.a*.5)); float rp=step(.93,h22(floor(id*vec2(.5,.34))+31.).x)*step(.30,h.y)*smoothstep(.0,.004,e-jw*.3); vec4 td=tarD(p,dx,dy,px,1.,.95); alb=mix(alb,tarC(td,.95),rp); rgh=mix(rgh,.92,rp); }
    #ifndef LOWQ
      // Salt and pale dust settle in pits in the paving. Foot traffic wears
      // the exposed stone smooth while the broken margins stay rough.
      vec4 pores=textureGrad(tN,p*.83,dx*.83,dy*.83);
      float edgeWear=1.-smoothstep(.005,.07-.052*calm,e+(pores.b-.5)*.032*(1.-calm));
      float bare=smoothstep(.33,.79,.51*n3.r+.27*n2.b+.22*pores.a);
      float salt=smoothstep(.50,.75,.5*pores.b+.28*n3.g+.22*g.a);
      float show=1.-smoothstep(.04,.23,pn);
      alb*=1.+show*(.24*(h.y-.5)+.28*(pores.a-.5)+.20*salt-.21*edgeWear-.095);
      rgh=mix(rgh,.48+.34*edgeWear,show*bare*wear*.65);
      bump.xy+=show*((pores.rb-.5)*.085+(h.zw-.5)*.04);
    #endif
    // dirt: grey film everywhere, darker along the joints where the broom does not reach
    float film=smoothstep(.35,.80,n2.g*.5+n1.r*.3+n3.r*.2); alb*=1.-.20*film; alb*=1.-.34*(1.-smoothstep(.0,.055-.040*calm,e))*(.4+n3.g);
    float jc=min(1.,jw/max(px,1e-4)), j=(1.-smoothstep(jw*.5-px*.5,jw*.5+px*.5+.0015,e))*jc; vec3 jcol=mix(vec3(.105,.095,.080),vec3(.20,.18,.145),smoothstep(.4,.7,n2.r)); if(kind>4.5&&kind<5.5) jcol=mix(mix(vec3(.085,.075,.060),vec3(.17,.155,.125),smoothstep(.35,.65,n3.g)),vec3(.040),smoothstep(.56,.60,n2.b)); alb=mix(alb,jcol*(.7+.6*n3.b)*(gr>.5?.5:1.),j*.92); if(quay>.5){ float wd=smoothstep(.54,.66,n2.a*.55+n3.r*.45)*j; alb=mix(alb,mix(vec3(.045,.062,.018),vec3(.17,.15,.07),n3.b)*(.6+.8*g.b),wd*.85); } alb*=1.-.5*min(1.,deep)*max(j,step(.001,deep)); rgh=mix(rgh,.97,j);
    float bv=(smoothstep(jw*.5,jw*.5+.004,e)-smoothstep(jw*.5+.006,jw*.5+.006+cr*1.2,e))*clamp(1.-px*70.,0.,1.); bump.xy+=dir*bv*.60;  bump.xy*=1.-.6*j;
    alb*=1.-.16*(1.-smoothstep(.0,.02+px,e-jw*.5))*clamp(1.-px*30.,0.,1.); // shade inside the open joint
    float rg=quay, chip=step(mix(.90,.45,rg),h.y)*smoothstep(mix(.035,.085,rg),mix(.02,.06,rg),length(abs(c)-.5*s+.01)+(n3.a-.5)*mix(.03,.11,rg))*clamp(1.-px*30.,0.,1.); alb=mix(alb,jcol,chip*.8);
${PAVE_SLABS}    porous=kind<.5?.85:.55; }
  else { // asphalt pavement
${PAVE_TAR}
${SOIL}
  // what people leave behind: gum, rare spills that never look alike, leaves
#ifndef LOWQ
  if(px<.03){ float fd=clamp(1.-px*34.,0.,1.); float dn=kind>.5&&kind<1.5?.07:kind<.5?.06:.04; float gm=spots(p+n3.rg*.01,.23,dn*smoothstep(.35,.7,n2.b+.12),.010,.024)*fd; alb=mix(alb,mix(vec3(.075),vec3(.30,.29,.27),step(.8,h22(floor(p/.23)).y)),gm*.62); rgh=mix(rgh,.62,gm);
    vec4 lf=leaves(p,.0035+.03*smoothstep(.72,.9,n2.r)); alb=mix(alb,lf.rgb,lf.a); }
  vec2 sc=floor(p/3.7); vec4 sh=h42(sc+61.); if(sh.x<.07){ vec2 f=(fract(p/3.7)-.5)*3.7-(sh.yz-.5)*2.; float a=sh.w*6.3; f=mat2(cos(a),-sin(a),sin(a),cos(a))*f; float r=length(f*vec2(1.,1.4+sh.y))+(n3.r-.5)*.34+(n3.a-.5)*.16, R=.12+.38*sh.z*sh.z; alb*=1.-(.12+.22*sh.w)*smoothstep(R,R-.10,r)*(.75+.25*smoothstep(R-.14,R-.05,r)); }
#endif
  pudBias+=kind>4.5&&kind<5.5?-.05:-.16; bump=vec3(ca*bump.x-sa*bump.y,0.,sa*bump.x+ca*bump.y);`;
