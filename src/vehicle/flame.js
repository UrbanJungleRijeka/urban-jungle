// Exhaust flames: a volume of fire at each pipe. White-blue where it leaves, orange behind, torn at its end, with a weak light on the bumper and the road. One draw call, child of the car's body.
// The fire is a volume: every pixel follows its ray through it. So it hangs together from every side, also from straight behind, where a drawn tongue is a stick and a row of soft balls falls apart into dots.
import * as THREE from 'three';

export const PIPE = { x: 0.495, y: 0.361, z: 2.0 };

const vert = /* glsl */`
attribute float aI; uniform float uLen, uWid, uB; varying vec2 vQ; varying vec3 vO, vE; varying float vI;
void main(){ vQ = position.xy; vI = aI; vec3 root = vec3(gl_InstanceID == 0 ? -${PIPE.x} : ${PIPE.x}, ${PIPE.y}, ${PIPE.z}), p; vec4 mv;
  if (aI < 0.5) { mv = modelViewMatrix * vec4(root + vec3(0.0, 0.04, 0.13), 1.0); mv.xy += position.xy * (0.34 + 0.14 * uB); }                                   // on the bumper
  else if (aI < 1.5) mv = modelViewMatrix * vec4(root.x + position.x * (0.50 + 0.25 * uB), 0.045, root.z + 0.30 + position.y * (0.66 + 0.25 * uB), 1.0);          // on the road
  else { p = vec3(position.xy * uWid * 1.9 + vec2(0.0, uWid * 0.5), position.z * uLen * 1.12); vO = p; mv = modelViewMatrix * vec4(root + p, 1.0); vE = -modelViewMatrix[3].xyz * mat3(modelViewMatrix) - root; } // the lens, seen from the pipe
  gl_Position = projectionMatrix * mv; if (aI > 0.5 && aI < 1.5) { vec4 q = projectionMatrix * vec4(mv.xyz * (1.0 - 0.25 / max(length(mv.xyz), 0.6)), 1.0); gl_Position.z = q.z / q.w * gl_Position.w; } }`, frag = (steps, post) => /* glsl */`
uniform float uK, uEx, uT, uLen, uWid, uB, uFlick; uniform vec4 uG; uniform vec3 uFlame; // uG = strength of the fire, of its root, light on bumper and road
varying vec2 vQ; varying vec3 vO, vE; varying float vI;
float h3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
/** density at p, u = 0 at the pipe .. 1 at the tip. Tongues run along the axis; the outer ones end earlier, which tears the tip without leaving loose pieces */
float fire(vec3 p, float u, out float core){ p.z *= 0.75; // long tongues: with more waves along the axis the tip falls into pieces
  float wob = n3(vec3(p.xy * 7.0, p.z * 5.0 - uT * 6.0)) - 0.5; p.xy -= vec2(wob * 0.05, 0.05 * u * u + wob * 0.02) * u;
  float n = n3(vec3(p.xy * 34.0, p.z * 7.0 - uT * 11.0)) * 0.65 + n3(vec3(p.xy * 75.0, p.z * 15.0 - uT * 19.0)) * 0.35;
  float r = uWid * mix(0.42, 1.0, smoothstep(0.0, 0.32, u)) * mix(1.0, 0.42, smoothstep(0.35, 1.0, u)), q = length(p.xy) / max(r, 1e-3); core = 1.0 - q;
  return smoothstep(0.0, 0.50, 1.0 - q - (n - 0.20) * mix(0.10, 2.3, smoothstep(0.20, 1.0, u)) - 0.30 * smoothstep(0.60, 1.0, u)) * smoothstep(1.0, 0.90, u); }
void main(){
  if (vI < 1.5) { float d = dot(vQ, vQ); if (d > 1.0) discard; float s = (1.0 - d) * (1.0 - d); vec3 c = mix(uFlame, vec3(1.0, 0.62, 0.30), 0.35) * s * (vI > 0.5 ? uG.w : uG.z) * uFlick * uK * uEx; gl_FragColor = vec4(c, 0.0); }
  else { if (!gl_FrontFacing) discard; vec3 D = normalize(vO - vE), H = vec3(uWid * 1.9, uWid * 1.9, uLen * 0.56), C = vec3(0.0, uWid * 0.5, uLen * 0.56), t2 = (sign(D) * H + C - vO) / (D + vec3(1e-6)); float L = max(0.0, min(t2.x, min(t2.y, t2.z))), st = L / ${steps}.0; // the way through the box
    vec3 sum = vec3(0.0); float a = 1.0, jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < ${steps}; i++) { vec3 p = vO + D * (float(i) + 0.3 + 0.4 * jit) * st; float u = p.z / uLen, core; if (u < 0.0 || u > 1.0) continue; float d = fire(p, u, core); if (d < 0.003) continue; float o = 1.0 - exp(-d * st * 30.0);
      vec3 root = mix(vec3(0.06, 0.26, 1.0), vec3(0.62, 0.82, 1.0), smoothstep(0.25, 0.80, core)) * uG.y, hot = mix(uFlame, vec3(1.0, 0.66, 0.28), 0.55 * smoothstep(0.30, 0.80, core) * (1.0 - u)), c = mix(root, hot * uG.x * mix(1.35, 0.50, u) * mix(0.70, 1.25, core), smoothstep(0.24, 0.50, u + 0.08 * (0.5 - core)));
      sum += a * o * c; a *= 1.0 - o; }
    float cover = 1.0 - a; if (cover < 0.004) discard; sum *= uK * uEx; ${post ? '' : 'sum = pow(min(sum, vec3(1.0)), vec3(0.78)); /* straight to the screen */'} gl_FragColor = vec4(sum, cover * ${post ? 0.72 : 0.50} * min(1.0, uK)); }
}`;

/** colour = shared uniform with the colour of the flame (rewards change it); bright = with post-processing, whose glow adds its own light */
export function createFlame(colour, bright = true) {
  const g = new THREE.InstancedBufferGeometry(), P = [], A = [], I = []; g.instanceCount = 2; for (const i of [0, 1]) { const o = P.length / 3; P.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0); A.push(i, i, i, i); I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  { const o = P.length / 3; for (const z of [0, 1]) for (const y of [-1, 1]) for (const x of [-1, 1]) { P.push(x, y, z); A.push(2); } for (const q of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) I.push(o + q[0], o + q[1], o + q[2], o + q[0], o + q[2], o + q[3]); } // the box around the fire
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aI', new THREE.BufferAttribute(new Float32Array(A), 1)); g.setIndex(I); g.setDrawRange(0, 0);
  const u = { uK: { value: 0 }, uLen: { value: 0.3 }, uWid: { value: 0.06 }, uB: { value: 0 }, uT: { value: 0 }, uFlick: { value: 1 }, uEx: { value: 1 }, uFlame: colour, uG: { value: bright ? new THREE.Vector4(1.15, 1.9, 0.050, 0.050) : new THREE.Vector4(1.60, 1.25, 0.055, 0.055) } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'plamen', uniforms: u, vertexShader: vert, fragmentShader: frag(bright ? 18 : 12, bright), transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); mesh.name = 'plamen'; mesh.frustumCulled = false; mesh.renderOrder = 9;
  let burst = 0, was = 0, T = 0; return { mesh, /** k = 0..1 burning, bang = 0..1 pop of a gear change or of the boost coming in, ex = 1 / exposure, h = seconds of this frame */ update(k, bang, ex, h) {
    burst = k > 0.2 && was <= 0.2 ? 1 : Math.max(0, burst - h / 0.45); was = k; T = (T + h) % 512; const B = burst * (2 - burst), on = k > 0.03 || bang > 0; g.setDrawRange(0, on ? I.length : 0); // nothing is drawn, but the shader is ready from the start
    if (!on) return; const f = 0.88 + 0.24 * Math.random(); u.uT.value = T; u.uK.value = Math.max(k, bang) * (1 + 0.25 * B); u.uB.value = B; u.uFlick.value = f * f; u.uLen.value = (0.36 + 0.32 * k + Math.max(0.10 * bang, 0.32 * B)) * f; u.uWid.value = 0.050 + 0.014 * k + Math.max(0.018 * bang, 0.032 * B); u.uEx.value = ex; } };
}
