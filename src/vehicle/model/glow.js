// Light that leaves the lamps: one draw call of soft halos in front of the lit lenses (night, rain, dusk), and dust that drifts through sun patches in the cabin.
import * as THREE from 'three';
import { LAMP } from './body.js';
import { CABIN } from './materials.js';

export function buildHalos(U) {
  // x, y, z, facing z (-1 front), lamp, colour, size (m), strength; mirrored to both sides unless x = 0
  const L = [[0.66, 0.884, 1.965, 1, LAMP.tail, [1, 0.035, 0.02], 0.42, 0.62], [0.66, 0.884, 1.965, 1, LAMP.brake, [1, 0.04, 0.02], 0.72, 0.42], [0.76, 0.825, 1.900, 1, 'ind', [1, 0.36, 0.03], 0.50, 0.34], [0.56, 0.825, 1.965, 1, LAMP.reverse, [1, 0.95, 0.86], 0.46, 0.26], [0, 1.455, 1.925, 1, LAMP.brake, [1, 0.04, 0.02], 0.34, 0.20],
    [0.675, 0.716, -1.900, -1, LAMP.low, [0.92, 0.96, 1], 0.72, 0.125], [0.585, 0.686, -1.955, -1, LAMP.high, [0.92, 0.96, 1], 0.95, 0.14], [0.64, 0.655, -1.950, -1, LAMP.drl, [0.90, 0.95, 1], 0.34, 0.085], [0.80, 0.765, -1.830, -1, 'ind', [1, 0.42, 0.04], 0.42, 0.30]];
  const p = [], c = [], q = [], s = [], ix = []; for (const [x, y, z, f, id, col, size, k] of L) for (const m of x ? [-1, 1] : [1]) { const o = p.length / 3, lamp = id === 'ind' ? (m < 0 ? LAMP.indL : LAMP.indR) : id; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(x * m, y, z); q.push(a, b); c.push(...col.map(v => v * k)); s.push(size, lamp, f, x * m * 1.1); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new THREE.BufferGeometry(), F = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k)); F('position', p, 3); F('aQ', q, 2); F('aC', c, 3); F('aS', s, 4); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 3);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uLamp: U.uLamp, uNight: U.uNight, uRain: U.uRain }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: /* glsl */`
attribute vec2 aQ; attribute vec3 aC; attribute vec4 aS; uniform float uLamp[10], uNight, uRain; varying vec2 vQ; varying vec3 vC; varying float vK;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * vec3(aS.w, 0.0, aS.z)), v = normalize(-mv.xyz); float f = dot(n, v), d = length(mv.xyz), air = max(uNight, uRain * 0.6);
  vC = aC * uLamp[int(aS.y + 0.5)] * smoothstep(-0.05, 0.75, f) * (0.04 + 0.96 * air * air); vQ = aQ; vK = mix(0.007, 0.020, uRain); vC *= mix(aS.z < 0.0 ? 0.13 : 0.24, 1.0, smoothstep(2.0, 14.0, d)) * mix(0.55, 0.75, uRain); // close by the eye sees the lamp itself, from afar its glare
  float size = aS.x * (1.0 + 0.5 * uRain) * (1.0 + 0.020 * min(d, 60.0)); mv.xyz += v * min(0.16, d * 0.2); mv.xy += aQ * size; gl_Position = dot(vC, vC) < 1e-6 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv; }`, fragmentShader: /* glsl */`
varying vec2 vQ; varying vec3 vC; varying float vK; void main(){ float r = length(vQ); if (r >= 1.0) discard; float e = 1.0 - r, g = vK / (r * r + vK) * e * e; gl_FragColor = vec4(vC * g * (0.75 + 0.25 * smoothstep(0.0, 0.25, r)), 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` })); m.renderOrder = 10; m.name = 'sjaj lampi'; m.castShadow = m.receiveShadow = false; return m;
}

export function buildMotes(U) {
  const N = 150, p = new Float32Array(N * 3), a = new Float32Array(N); let s = 11; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < N; i++) { p[i * 3] = (R() - 0.5) * 1.3; p[i * 3 + 1] = 0.62 + R() * 0.72; p[i * 3 + 2] = -0.80 + R() * 0.80; a[i] = R(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.BufferAttribute(a, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, -0.4), 1.2);
  const u = { uSunL: U.uSunL, uTime: U.uTime, uLit: { value: new THREE.Color(0, 0, 0) }, uPx: U.uPx }, m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: /* glsl */`
attribute float aR; uniform float uTime, uPx; varying float vA; ${CABIN}
void main(){ float t = uTime * 0.05; vec3 c = position + 0.05 * vec3(sin(t * 3.1 + aR * 40.0), sin(t * 2.3 + aR * 71.0) - fract(t * 0.2 + aR) * 1.2, cos(t * 2.7 + aR * 53.0)); vec4 mv = modelViewMatrix * vec4(c, 1.0); float d = max(0.05, -mv.z), w = 0.0007 * (0.6 + aR) / (d * uPx); gl_PointSize = clamp(w, 1.5, 7.0); // smaller than a pixel: same light, spread
  vec3 sv = normalize((modelViewMatrix * vec4(uSunL, 0.0)).xyz), v = normalize(mv.xyz); float g = max(0.0, dot(sv, v)); vA = cabinSun(c) * min(1.0, w * w / (gl_PointSize * gl_PointSize)) * (0.12 + 1.6 * pow(g, 6.0)) * smoothstep(0.12, 0.35, d) * (0.5 + 0.5 * sin(uTime * (0.6 + aR) + aR * 60.0)); gl_Position = vA < 0.002 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv; }`, fragmentShader: /* glsl */`
uniform vec3 uLit; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uLit * vA * smoothstep(1.0, 0.1, r), 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` })); m.renderOrder = 4; m.name = 'prašina u kabini'; m.visible = false; return { mesh: m, u };
}