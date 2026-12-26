// Scanned ground surfaces (tools/bake_street_scans.py) -> two mip-mapped texture arrays on the GPU, one fetch each:
//   tS: normal x, normal y, tone / 2.5, height      tT: colour divided by tone (0.5 = neutral), roughness (granite is stored with its own colour: made neutral here, the paving shader sets the hue)      layers: 0 fresh asphalt, 1 old asphalt, 2 limestone, 3 granite
import * as THREE from 'three';
import { BASE } from '../../core/load.js';
import { rest } from './pieces.js';
import { RUN } from '../../core/device.js';
const FS = `precision highp float; precision highp sampler2D; uniform sampler2D src, tint; uniform float px; uniform int mode, layer; uniform vec4 k; out vec4 c;
vec4 at(sampler2D t, ivec2 o, int n, vec2 uv){ vec2 q=uv*float(n)-.5; ivec2 i=ivec2(floor(q)); vec2 f=q-floor(q); ivec2 N=ivec2(n);
  #define P(a,b) texelFetch(t,o+(i+ivec2(a,b)+N)%N,0)
  return mix(mix(P(0,0),P(1,0),f.x),mix(P(0,1),P(1,1),f.x),f.y); }
void main(){ vec2 uv=gl_FragCoord.xy*px; int S=textureSize(src,0).y, H=S/2; float e=1./float(S);
  if(mode==1){ c=vec4(at(tint,ivec2(layer*512,0),512,uv).rgb*(layer==3?vec3(.816,1.068,1.381):vec3(1.)), at(src,ivec2(S,H),H,uv).r); return; }
  float t=at(src,ivec2(0),S,uv).r, tx=at(src,ivec2(0),S,uv+vec2(e,0.)).r-at(src,ivec2(0),S,uv-vec2(e,0.)).r, ty=at(src,ivec2(0),S,uv+vec2(0.,e)).r-at(src,ivec2(0),S,uv-vec2(0.,e)).r;
  float h=at(src,ivec2(S+H,H),H,uv).r; vec2 n=vec2(at(src,ivec2(S,0),H,uv).r,at(src,ivec2(S+H,0),H,uv).r)*2.-1.;
  if(layer<2){ // asphalt: only the grain stays. Swells and clumps wider than a stone or two turn into combed streaks at a low angle, so the mean of a 2.5 cm disc is taken out
    vec4 m=vec4(0.); for(int i=0;i<28;i++){ float r=.0125*sqrt((float(i)+.5)/28.), a=float(i)*2.39996; vec2 q=fract(uv+r*vec2(cos(a),sin(a))); ivec2 I=ivec2(q*float(H)), J=ivec2(q*float(S)); m+=vec4(texelFetch(src,ivec2(S,0)+I,0).r,texelFetch(src,ivec2(S+H,0)+I,0).r,texelFetch(src,J,0).r,texelFetch(src,ivec2(S+H,H)+I,0).r); } m/=28.; n-=m.xy*2.-1.; t=clamp(t*.4/max(m.z,.1),0.,1.); h=clamp(h-m.w+.5,0.,1.); }
  n.y=-n.y;                // image rows run down = +z on the ground
  vec3 q=normalize(vec3(n*k.x-vec2(tx,ty)*k.y, 1.)); c=vec4(q.xy*.5+.5, t, clamp(h+(t-.4)*k.z,0.,1.)); }`; // pale stones stand a little proud of the binder: detail finer than the scanned relief
const K = [[1.5, 0.9, 0.5], [1.3, 0.7, 0.45], [1, 0.25, 0.2], [0.5, 0.12, 0.15]];
const bitmap = async f => createImageBitmap(await (await fetch(`${BASE}textures/${f}`)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
/** {tS, tT, ready}: usable at once; streets.create waits for ready */
export function scanTextures(ctx, aniso) {
  const low = ctx.quality.name === 'low', make = n => { const r = new THREE.WebGLArrayRenderTarget(n, n, 4, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso }); return r; };
  const A = make(ctx.quality.phone ? 512 : low || ctx.quality.name === 'medium' ? 1024 : 2048), B = make(low ? 4 : 1024);
  const ready = (async () => {
    const [tint, ...src] = await Promise.all([bitmap('street_tint.webp'), ...(RUN.lite ? [] : [0, 1, 2, 3].map(i => bitmap(`street_scan_${i}.webp`)))]), R = ctx.renderer, tex = b => { const t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; }, tt = tex(tint);
    const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'in vec3 position; void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: FS, uniforms: { src: { value: null }, tint: { value: tt }, px: { value: 0 }, mode: { value: 0 }, layer: { value: 0 }, k: { value: new THREE.Vector4() } }, depthTest: false, depthWrite: false }), U = mat.uniforms;
    const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), mat), cam = new THREE.Camera(), was = R.getRenderTarget(), mips = (t, on) => { t.texture.generateMipmaps = on; }; quad.frustumCulled = false;
    if (ctx.slice) { R.setRenderTarget(A, 0); const c = R.compileAsync(quad, cam); R.setRenderTarget(was); await c; await rest(ctx); } // the driver builds the shader beside us, for a render target as below
    for (let i = 0; i < 4; i++) { src[i] ??= await bitmap(`street_scan_${i}.webp`); /* phones: 32 MB each when unpacked, so one after another */ const t = tex(src[i]); U.src.value = t; U.layer.value = i; U.k.value.set(...K[i], 0); for (const [rt, mode] of low ? [[A, 0]] : [[A, 0], [B, 1]]) { U.mode.value = mode; U.px.value = 1 / rt.width; mat.uniformsNeedUpdate = true; mips(rt, i === 3); const old = R.getRenderTarget(); R.setRenderTarget(rt, i); R.render(quad, cam); R.setRenderTarget(old); await rest(ctx); } t.dispose(); src[i].close(); }
    tt.dispose(); tint.close(); mat.dispose(); quad.geometry.dispose();
  })();
  return { tS: A.texture, tT: B.texture, ready };
}
