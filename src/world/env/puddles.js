// Where water stands on the ground, for everybody: the mirror image (wetmirror.js), the splashes (vehicle/fx.js) and whoever wants to know under a wheel.
// The pattern is the one of the ground shader (streets/materials.js, FINISH): the same noise texture, the same scales, the same low spots (state map of the road field, alpha).
// Puddles outlive the wet film: `level` fills up in rain and dries much later than the asphalt around it.
import * as THREE from 'three';
import { noiseTexture } from '../streets/materials.js';
const { clamp, smoothstep } = THREE.MathUtils, LO = 0.545, HI = 0.625, DRY = 0.17;

/** needs uniforms uPn, uPs, uPm, uPud. soak: 1 asphalt, a third paving, 0 soil. D: distance to the eye */
export const PUDDLE_GLSL = /* glsl */`
uniform sampler2D uPn, uPs; uniform vec4 uPm; uniform float uPud;
float puddle( vec2 p, float soak, float D ) { if ( uPud < 0.01 ) return 0.0; float l = max( 0.0, log2( D * 0.06 ) );
  float b = mix( -0.16, ( textureLod( uPs, ( p - uPm.xy ) * uPm.zw, 0.0 ).a - 0.45 ) * 0.24 - 0.05, smoothstep( 0.4, 0.9, soak ) );
  float q = textureLod( uPn, p.yx * 0.0390, max( 0.0, l - 2.0 ) ).b * 0.55 + textureLod( uPn, p * 0.0047, 0.0 ).b * 0.39 + textureLod( uPn, p * 0.31, l + 1.0 ).b * 0.06 + b * 1.35;
  float s = ( 1.0 - uPud ) * ${DRY}; return smoothstep( ${LO} + s, ${HI} + s, q ) * smoothstep( 0.02, 0.25, soak ) * smoothstep( 0.0, 0.12, uPud ); }
vec2 rings( vec2 p, float t ) { vec2 g = vec2( 0.0 ); for ( int i = 0; i < 2; i ++ ) { vec2 q = p * ( 5.0 + float( i ) * 2.3 ) + float( i ) * 7.7, c = floor( q ), f = fract( q ) - 0.5; vec4 h = textureLod( uPn, ( c + 0.5 ) / 256.0 * 37.0, 0.0 ); vec2 o = ( h.xy - 0.5 ) * 0.5; float k = fract( t * ( 0.9 + h.z * 0.5 ) + h.w * 7.0 ), d = length( f - o ), w = smoothstep( 0.09, 0.0, abs( d - k * 0.45 ) ) * ( 1.0 - k ); g += ( f - o ) / max( d, 0.01 ) * w; } return g; }
`;

export function createPuddles(ctx) {
  const m = ctx.city.meta, noise = noiseTexture(), none = new THREE.DataTexture(new Uint8Array([128, 128, 0, 115]), 1, 1); none.needsUpdate = true;
  const u = { uPn: { value: noise }, uPs: { value: none }, uPm: { value: new THREE.Vector4(m.x0, m.z0, 1 / (m.x1 - m.x0), 1 / (m.z1 - m.z0)) }, uPud: { value: 0 } }; ctx.shared.uPuddle = u.uPud;
  const N = noise.image.width, D = noise.image.data, bi = (d, w, h, c, x, y, wrap) => { x -= 0.5; y -= 0.5; let i = Math.floor(x), j = Math.floor(y); const a = x - i, b = y - j, f = (v, n) => wrap ? ((v % n) + n) % n : clamp(v, 0, n - 1), i1 = f(i + 1, w), j1 = f(j + 1, h); i = f(i, w); j = f(j, h); const g = (p, q) => d[(q * w + p) * 4 + c]; return ((g(i, j) * (1 - a) + g(i1, j) * a) * (1 - b) + (g(i, j1) * (1 - a) + g(i1, j1) * a) * b) / 255; };
  let state = null, tries = 0;
  /** the road field lives inside the streets module; its state texture is picked up from the compiled asphalt material */
  const find = () => { if (state || tries++ > 400) return; const f = ctx.mods.streets?.field; if (f?.state) { const t = new THREE.DataTexture(f.state, f.w2, f.h2); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; u.uPs.value = t; state = t.image; return; }
    let mat = null; ctx.mods.streets?.group?.traverse(o => { if (!mat && o.material?.name === 'streets-asphalt') mat = o.material; }); const t = mat && ctx.renderer.properties.get(mat).uniforms?.tState?.value; if (t?.image?.width > 4) { u.uPs.value = t; state = t.image; } };
  const SOAK = { sidewalk: 0.35, paved: 0.35, pedestrian: 0.35, steps: 0.2, rail: 0.1, grass: 0, wild: 0, pitch: 0 };
  return {
    u, get level() { return u.uPud.value; },
    /** instant change of weather */ set(v) { u.uPud.value = v; },
    /** rain 0..1, keep = level a weather holds by itself, dryness = how fast air and sun take the water (about 0.3 to 1.5) */
    update(step, rain, keep, dryness) { find(); let v = u.uPud.value; if (step > 0) { if (rain > 0.05) v += rain * step / 45; else if (v < keep) v = Math.min(keep, v + step / 30); else v = Math.max(keep, v - dryness * step / 420); u.uPud.value = clamp(v, 0, 1); } },
    /** 0..1: how much standing water at a place on the ground */
    at(x, z, surface = ctx.ground.surfaceAt(x, z)) {
      const L = u.uPud.value; if (L < 0.01) return 0; const k = SOAK[surface] ?? 1; if (k <= 0.02) return 0; let a = 0.45; /* outside the centre no low spots are known: the noise alone decides, as in the mirror image */ if (state && x > m.x0 && x < m.x1 && z > m.z0 && z < m.z1) a = bi(state.data, state.width, state.height, 3, (x - m.x0) / (m.x1 - m.x0) * state.width, (z - m.z0) / (m.z1 - m.z0) * state.height, false);
      const b = k > 0.7 ? (a - 0.45) * 0.24 - 0.05 : -0.16, s = (1 - L) * DRY, q = bi(D, N, N, 2, z * 0.039 * N, x * 0.039 * N, true) * 0.55 + bi(D, N, N, 2, x * 0.0047 * N, z * 0.0047 * N, true) * 0.39 + bi(D, N, N, 2, x * 0.31 * N, z * 0.31 * N, true) * 0.06 + b * 1.35;
      return smoothstep(q, LO + s, HI + s) * smoothstep(k, 0.02, 0.25) * smoothstep(L, 0, 0.12);
    } };
}

/** What the tyres did to the water: a small map that travels with the car (torus addressing, 10 cm texels). R = film pressed away, G = water in motion. Fades by itself. */
export class Wake {
  constructor(renderer, size = 512, span = 51.2) {
    this.r = renderer; this.S = span; this.rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false }); const t = this.rt.texture; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.name = 'trag kotača u vodi';
    this.c = new THREE.Vector2(1e6, 1e6); this.old = new THREE.Vector2(1e6, 1e6); this.cam = new THREE.Camera(); this.sc = new THREE.Scene(); this.sc2 = new THREE.Scene(); this.on = 0; this.was = new Float32Array(8).fill(NaN);
    this.fade = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor, uniforms: { uC: { value: this.c }, uO: { value: this.old }, uK: { value: new THREE.Vector2(1, 1) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }', fragmentShader: `precision highp float; varying vec2 vUv; uniform vec2 uC, uO, uK; void main(){ vec2 a = uC + ( fract( vUv - uC / ${span.toFixed(2)} + 0.5 ) - 0.5 ) * ${span.toFixed(2)}, b = uO + ( fract( vUv - uO / ${span.toFixed(2)} + 0.5 ) - 0.5 ) * ${span.toFixed(2)}; gl_FragColor = distance( a, b ) > 1.0 ? vec4( 0.0 ) : vec4( uK, 1.0, 1.0 ); }` });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.fade); q.frustumCulled = false; this.sc.add(q);
    const g = new THREE.InstancedBufferGeometry(); this.p = new THREE.BufferAttribute(new Float32Array(16 * 3), 3).setUsage(THREE.DynamicDrawUsage); this.v = new THREE.BufferAttribute(new Float32Array(16 * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.p); g.setAttribute('aV', this.v); const ix = []; for (let i = 0; i < 16; i += 4) ix.push(i, i + 1, i + 2, i + 2, i + 1, i + 3); g.setIndex(ix); const o = []; for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) o.push(x, y); g.setAttribute('aO', new THREE.InstancedBufferAttribute(new Float32Array(o), 2)); g.instanceCount = 9;
    this.stamp = new THREE.Mesh(g, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, vertexShader: 'attribute vec3 aV; attribute vec2 aO; varying vec3 vV; void main(){ vV = aV; gl_Position = vec4( ( position.xy + aO ) * 2.0 - 1.0, 0.0, 1.0 ); }', fragmentShader: 'varying vec3 vV; void main(){ float a = abs( vV.x ); gl_FragColor = vec4( smoothstep( 0.42, 0.26, a ) * vV.z, smoothstep( 1.0, 0.1, a ) * vV.y, 0.0, 1.0 ); }' })); this.stamp.frustumCulled = false; this.sc2.add(this.stamp);
  }
  update(dt, st, wet, rain) {
    if (!st?.wheels || !(wet > 0.02)) { this.on = 0; this.was.fill(NaN); return; } this.on = 1; const S = this.S, r = this.r; this.old.copy(this.c); this.c.set(st.pos.x, st.pos.z); const fx = Math.floor(this.c.x / S), fz = Math.floor(this.c.y / S), P = this.p.array, V = this.v.array, sp = Math.abs(st.speed), h = st.heading * Math.PI / 180, s = Math.sin(h), k = Math.cos(h);
    this.fade.uniforms.uK.value.set(Math.exp(-dt / (rain > 0.05 ? 5 : 14)), Math.exp(-dt / 0.9));
    for (let i = 0; i < 4; i++) { const w = st.wheels[i], x = st.pos.x + w.x * k - w.z * s, z = st.pos.z + w.x * s + w.z * k, ox = this.was[i * 2], oz = this.was[i * 2 + 1], dx = x - ox, dz = z - oz, L = Math.hypot(dx, dz), ok = w.contact && L > 0.004 && L < 4, a = ok ? dt > 0 ? Math.min(1, 0.15 + sp / 14) : 0 : 0, nx = ok ? -dz / L * 0.3 : 0, nz = ok ? dx / L * 0.3 : 0; if (L > 0.004 || L !== L) { this.was[i * 2] = x; this.was[i * 2 + 1] = z; }
      for (let j = 0; j < 4; j++) { const e = j < 2, sg = j & 1 ? 1 : -1, o = (i * 4 + j) * 3; P[o] = ok ? ((e ? ox - dx * 0.1 : x) + nx * sg) / S - fx : -9; P[o + 1] = ok ? ((e ? oz - dz * 0.1 : z) + nz * sg) / S - fz : -9; P[o + 2] = 0; V[o] = sg; V[o + 1] = a; V[o + 2] = a > 0 ? 1 : 0; } }
    this.p.needsUpdate = this.v.needsUpdate = true; const t = r.getRenderTarget(), ac = r.autoClear, sa = r.shadowMap.autoUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.render(this.sc, this.cam); r.render(this.sc2, this.cam); r.setRenderTarget(t); r.autoClear = ac; r.shadowMap.autoUpdate = sa;
  }
}
