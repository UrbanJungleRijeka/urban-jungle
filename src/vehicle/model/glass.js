// Windscreen: dust, rain drops that build up, run and refract the sky, and two tandem wipers that clear them.
import * as THREE from 'three';
import { glassZ } from './body.js';

// glass coordinates: x (m), s = (y - 0.96) / 0.5 = distance up the screen (m)
const PIV = [[-0.635, -0.045], [0.0, -0.045]], LEN = [0.745, 0.645], IN = [0.13, 0.12], A = [[0.085, 1.475], [0.085, 1.52]];
const MODES = [{ T: 1, up: 1 }, { T: 3.4, up: 0.72 }, { T: 1.16, up: 0.52 }];

export function buildScreen(M, geo) {
  const P0 = geo.attributes.position, uv = new Float32Array(P0.count * 2); for (let i = 0; i < P0.count; i++) { uv[i * 2] = P0.getX(i); uv[i * 2 + 1] = (P0.getY(i) - 0.96) / 0.5; } geo.setAttribute('aG', new THREE.BufferAttribute(uv, 2));
  const u = { uWipe: { value: new THREE.Vector4(0, 1, 1, 99) }, uRunT: { value: 99 }, uFlow: { value: new THREE.Vector2(0, 1) }, tScene: { value: null }, uScene: { value: new THREE.Vector3(1, 1, 0) }, uCrack: { value: new THREE.Vector4(0, 0, 0, 0) } };
  const num = v => v.toFixed(4), mat = M.glassy({ opacity: 0.05, side: THREE.DoubleSide, color: 0x0a0f0d }, 'car-screen', {
    vh: 'attribute vec2 aG; varying vec2 vG; varying vec3 vWX;', vs: { '#include <begin_vertex>': '#include <begin_vertex>\n vG = aG; vWX = (modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz;' },
    fh: /* glsl */`varying vec2 vG; varying vec3 vWX; uniform vec4 uWipe; uniform sampler2D tScene; uniform vec3 uScene; uniform vec2 uFlow; uniform float uRunT, uRain, uWet, uTime; uniform vec4 uCrack; uniform vec3 uEye, uSunL; float wSince; vec4 wDrop;
float wH(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float wN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wH(i), wH(i + vec2(1, 0)), f.x), mix(wH(i + vec2(0, 1)), wH(i + vec2(1, 1)), f.x), f.y); }
// seconds since the blade last passed this spot. uWipe = (phase s, period s, up-stroke s, seconds since switched off)
float since(vec2 g, vec2 piv, float r0, float r1, float a0, float a1){
  vec2 d = g - piv; float r = length(d), a = (atan(d.y, d.x) - a0) / (a1 - a0); if (r < r0 || r > r1 || a < 0.0 || a > 1.0) return 60.0;
  float t = uWipe.z * acos(1.0 - 2.0 * a) / 3.14159, u = uWipe.x - t, v = uWipe.x - (2.0 * uWipe.z - t); if (u < 0.0) u += uWipe.y; if (v < 0.0) v += uWipe.y; float m = min(u, v);
  if (m > uRunT) m = 60.0; return m + uWipe.w; }
// one layer of drops: returns the slope of the drop (xy, -1..1), coverage (z), height (w). many = share of cells that hold a drop
vec4 drops(vec2 g, float cell, float seed, float fill, float many){
  vec2 p = g / cell, id = floor(p); vec4 o = vec4(0.0); float far = 1.0 - smoothstep(0.22, 0.5, max(length(dFdx(p)), length(dFdy(p)))); if (far <= 0.0) return o; // too small on screen: leave out instead of flickering
  for (int i = 0; i < 4; i++) { vec2 c = id + vec2(float(i & 1), float(i >> 1)) - step(fract(p), vec2(0.5)); float h = wH(c + seed), life = wH(c * 1.7 + seed + 3.0); if (wH(c * 2.3 + seed + 7.0) > many) continue; float born = h * fill; if (wSince < born) continue;
    vec2 q = c + 0.5 + (vec2(wH(c + 5.1 + seed), wH(c + 9.7 + seed)) - 0.5) * 0.6; float age = wSince - born, R = mix(0.13, 0.42, life * life * life) * smoothstep(-0.05, 0.10, age) * min(1.0, 0.75 + age * 0.08);
    vec2 d = p - q; float w = atan(d.y, d.x); d.y *= mix(0.95, 0.78, life); float l = length(d) * (1.0 + 0.10 * sin(w * 2.0 + h * 40.0) + 0.06 * sin(w * 3.0 + life * 30.0)); if (l < R) { float k = l / R; o = vec4(d / R, smoothstep(1.0, 0.80, k) * far, sqrt(1.0 - k * k)); } }
  return o; }
// drops that let go: they run down, or are blown up the glass at speed, and leave a trail of small beads. uFlow = (distance run, +1 down | -1 up)
vec4 runs(vec2 g, float w, float seed, float many){
  float c = floor(g.x / w), h = wH(vec2(c, seed)), y = g.y + uFlow.x * (6.0 + floor(h * 9.0)) * 0.1 + h * 7.0, k = floor(y / 0.9), f = fract(y / 0.9) * 0.9; if (uFlow.y < 0.0) f = 0.9 - f; k = mod(k, 10.0); if (wH(vec2(c + 3.0, k + seed)) > many) return vec4(0.0);
  float x = (g.x / w - c - 0.5) * w + (wN(vec2(g.y * 13.0, c + seed)) - 0.5) * w * 0.55, R = 0.0050 + 0.0028 * h; vec2 d = vec2(x, f - 0.03); d.y *= d.y > 0.0 ? 0.55 : 0.95; float l = length(d); if (l < R) return vec4(d.x / R, d.y / R * uFlow.y, smoothstep(R, R * 0.8, l), sqrt(1.0 - l * l / (R * R)));
  if (f < 0.03 || f > 0.42) return vec4(0.0); float cell = 0.0065, b = floor(g.y / cell), hb = wH(vec2(b, c + seed)), Rb = mix(0.0010, 0.0026, hb * hb) * step(0.42, hb) * smoothstep(0.42, 0.10, f); vec2 e = vec2(x + (hb - 0.7) * 0.003, (fract(g.y / cell) - 0.5) * cell); l = length(e); if (l < Rb) return vec4(e / Rb, smoothstep(Rb, Rb * 0.7, l), sqrt(1.0 - l * l / (Rb * Rb)));
  return vec4(0.0); }`,
    fs: {
      '#include <normal_fragment_maps>': /* glsl */`
        wSince = min(since(vG, vec2(${num(PIV[0][0])}, ${num(PIV[0][1])}), ${num(IN[0])}, ${num(LEN[0])}, ${num(A[0][0])}, ${num(A[0][1])}), since(vG, vec2(${num(PIV[1][0])}, ${num(PIV[1][1])}), ${num(IN[1])}, ${num(LEN[1])}, ${num(A[1][0])}, ${num(A[1][1])}));
        wDrop = vec4(0.0); if (uRain > 0.01 || uWet > 0.35) { float r = max(uRain, (uWet - 0.35) * 0.35), fill = mix(26.0, 2.2, sqrt(r)); vec4 a = drops(vG, 0.0075, 1.0, fill * 0.9, 0.34), b = drops(vG, 0.0165, 17.0, fill * 1.7, 0.42), c = drops(vG, 0.036, 41.0, fill * 5.0, 0.36); wDrop = a; if (b.z > wDrop.z) wDrop = b; if (c.z > wDrop.z) wDrop = c; if (wSince > 0.9 && uRain > 0.05) { vec4 d = runs(vG, 0.047, 3.0, 0.45); if (d.z > wDrop.z) wDrop = d; d = runs(vG + vec2(0.021, 0.37), 0.083, 9.0, 0.40); if (d.z > wDrop.z) wDrop = d; } }
        vec3 wT = normalize(vWX), wB = normalize(cross(normal, wT)); vec3 wTilt = wT * wDrop.x + wB * wDrop.y; if (wDrop.z > 0.0) normal = normalize(normal + wTilt * 0.5);`,
      '#include <opaque_fragment>': /* glsl */`
        { float lum = 0.0; vec3 vd = normalize(-vViewPosition); // from the eye outwards
          float dust = (wN(vG * 26.0) * 0.5 + wN(vG * 110.0) * 0.5) * mix(1.0, 0.45, smoothstep(50.0, 20.0, wSince)) * (1.0 - uWet); vec3 amb = vec3(0.4);
          #ifdef USE_ENVMAP
            amb = textureLod(envMap, envMapRotation * vec3(0.0, 1.0, 0.0), 5.0).rgb * envMapIntensity;
          #endif
          outgoingLight += amb * 0.018 * dust; 
          #if NUM_DIR_LIGHTS > 0
            float sd = max(dot(vd, directionalLights[0].direction), 0.0); outgoingLight += directionalLights[0].color * (pow(sd, 24.0) * 0.045 + pow(sd, 260.0) * 0.12) * dust;
          #endif
          { // the top of the dashboard mirrored in the raked glass, faint
            float sy = 0.96 + 0.5 * vG.y; vec3 gp = vec3(vG.x, sy, -1.0 + 1.73 * (sy - 0.96)), gn = vec3(0.0, 0.866, -0.5), gd = normalize(gp - uEye), gr = gd - 2.0 * dot(gd, gn) * gn; if (gr.y < -0.05 && uEye.z > -0.6 && abs(uEye.x) < 0.8) { vec3 gh = gp + gr * (gp.y - 0.985) / -gr.y; float on = smoothstep(-1.02, -0.95, gh.z) * smoothstep(-0.40, -0.48, gh.z) * smoothstep(0.74, 0.66, abs(gh.x)), slot = smoothstep(0.012, 0.006, abs(gh.z + 0.88)) * smoothstep(0.52, 0.48, abs(gh.x)), hood = smoothstep(0.21, 0.17, abs(gh.x + 0.37)) * smoothstep(-0.62, -0.56, gh.z);
              float f0 = 0.035 + 0.5 * pow(1.0 - abs(dot(gd, gn)), 5.0); vec3 dl = amb * 0.17;
              #if NUM_DIR_LIGHTS > 0
                dl += directionalLights[0].color * 0.020 * (0.35 + 0.65 * smoothstep(0.05, 0.6, uSunL.y)) * step(0.0, uSunL.y) * smoothstep(0.25, -0.35, uSunL.z);  // low sun from ahead falls through the screen onto the pad
              #endif
              outgoingLight += dl * f0 * on * (0.8 + 0.4 * wN(gh.xz * 60.0)) * (1.0 - 0.8 * slot) * (1.0 + 0.6 * hood) * 2.2; } }
          float film = (1.0 - smoothstep(0.0, 0.25, wSince)) * uWet * 0.10; outgoingLight += amb * film * 0.25;
          if (wDrop.z > 0.0) { // a drop is a small wide-angle lens: it shows the scene behind it upside down, dark at the rim, with one glint of sky
            float slope = 1.0 - wDrop.w; vec3 c;
            if (uScene.z > 0.5) { vec2 at = gl_FragCoord.xy * uScene.xy, off = -wTilt.xy * (0.05 + 0.24 * slope) * vec2(uScene.x / uScene.y, 1.0); c = texture2D(tScene, clamp(at + off, 0.004, 0.996)).rgb * 0.7 + texture2D(tScene, clamp(at + off * 0.6, 0.004, 0.996)).rgb * 0.3; c = min(c, vec3(12.0)); }
            else { c = amb * 0.5;
            #ifdef USE_ENVMAP
              c = textureLod(envMap, envMapRotation * transformDirectionByInverseViewMatrix(normalize(vd - wTilt * (0.3 + 0.9 * slope)), viewMatrix), 2.2).rgb * envMapIntensity * 0.6;
            #endif
            }
            c *= mix(1.0, 0.38, smoothstep(0.45, 0.95, slope)); c += amb * 0.55 * smoothstep(0.24, 0.05, length(wDrop.xy - vec2(-0.28, 0.42)));
            float al = wDrop.z * mix(0.94, uScene.z > 0.5 ? 0.94 : 0.45, step(slope, 0.6)); outgoingLight = outgoingLight * (1.0 - al) + c * al; diffuseColor.a = mix(diffuseColor.a, 1.0, al); }
          if (uCrack.w > 0.0) { vec2 d = vG - uCrack.xy; float r = length(d), a = atan(d.y, d.x), k = 0.0; float n = 11.0, s = floor((a / 6.2832 + 0.5) * n), o = wH(vec2(s, uCrack.z)); float ra = abs(fract((a / 6.2832 + 0.5) * n + (wN(vec2(r * 30.0, s)) - 0.5) * 0.5) - 0.25 - o * 0.5) * r * 6.2832 / n; k = smoothstep(0.0016, 0.0004, ra) * step(r, uCrack.w * (0.35 + 0.65 * o)); float ring = abs(fract(r / 0.035 + wN(vec2(s, r * 9.0)) * 0.4) - 0.5) * 0.035; k = max(k, smoothstep(0.0012, 0.0003, ring) * step(r, uCrack.w * 0.35) * step(0.45, wH(vec2(s, floor(r / 0.035))))); outgoingLight = mix(outgoingLight, amb * 0.8, k * 0.7); diffuseColor.a = mix(diffuseColor.a, 1.0, k * 0.6); }
        }
        #include <opaque_fragment>` } });
  mat.userData.u = u; mat.customProgramCacheKey = () => 'car-screen'; const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 8;
  // Copy of the picture so far for the drops to refract. Only from the driver's seat, only when there are drops, and only with post-processing
  // (linear half-float target); otherwise the drops use the sky map.
  let shot = null, seat = false; mesh.onBeforeRender = renderer => {
    const rt = renderer.getRenderTarget(), ok = seat && (M.U.uRain.value > 0.01 || M.U.uWet.value > 0.35) && rt && !rt.samples && rt.texture.type === THREE.HalfFloatType; u.uScene.value.z = ok ? 1 : 0; if (!ok) return;
    if (!shot || shot.image.width !== rt.width || shot.image.height !== rt.height) { shot?.dispose(); shot = new THREE.FramebufferTexture(rt.width, rt.height); shot.type = THREE.HalfFloatType; shot.format = THREE.RGBAFormat; shot.minFilter = shot.magFilter = THREE.LinearFilter; u.tScene.value = shot; u.uScene.value.set(1 / rt.width, 1 / rt.height, 1); }
    renderer.copyFramebufferToTexture(shot);
  };

  // ---------- wipers: thin strips laid on the curved glass every frame they move ----------
  const N = 15, SEC = [[-0.5, 0], [-0.32, 1], [0.32, 1], [0.5, 0]], wp = [], wi = [], strips = [[0, 0], [0, 1], [1, 0], [1, 1]]; // [wiper, 0 blade | 1 arm]
  strips.forEach((_, q) => { const o = q * N * 4; for (let i = 0; i < N - 1; i++) for (let j = 0; j < 4; j++) { const a = o + i * 4 + j, b = o + i * 4 + (j + 1) % 4, c = a + 4, d = b + 4; wi.push(a, b, d, a, d, c, b, a, d, d, a, c); } }); wp.length = strips.length * N * 12; wp.fill(0);
  const wg = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(new Float32Array(wp), 3), nor = new THREE.BufferAttribute(new Float32Array(wp.length), 3), aId = new THREE.BufferAttribute(new Float32Array(wp.length / 3).fill(0.6), 1), col = new THREE.BufferAttribute(Float32Array.from({ length: wp.length / 3 * 4 }, (_, i) => i % 4 === 3 ? 1 : 0.012), 4) /* four values like car.bin (geometry.js): one shader for both */; pos.setUsage(THREE.DynamicDrawUsage);
  wg.setAttribute('position', pos); wg.setAttribute('normal', nor); wg.setAttribute('aId', aId); wg.setAttribute('color', col); wg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(wp.length / 3 * 2), 2)); wg.setIndex(wi); for (let i = 0; i < nor.count; i++) nor.setXYZ(i, 0, 0.866, -0.5); wg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.15, -0.65), 1.2);
  const wipers = M.few?.one(wg, M.trim, true) ?? new THREE.Mesh(wg, M.trim); wipers.castShadow = false;
  let last = -1; const lay = k => {
    if (k === last) return; last = k; const P = pos.array;
    strips.forEach(([w, arm], q) => {
      const a = A[w][0] + (A[w][1] - A[w][0]) * k - 0.02, c = Math.cos(a), s = Math.sin(a), mid = (IN[w] + LEN[w]) / 2, dcx = -s, dcy = c;
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1), r = arm ? t * (mid + 0.03) : IN[w] + (LEN[w] - IN[w]) * t, side = arm ? 0.030 * (1 - t) ** 0.6 * -1 : 0, x0 = PIV[w][0] + c * r + dcx * side, s0 = PIV[w][1] + s * r + dcy * side, W = arm ? 0.017 - 0.007 * t : 0.012 * (0.65 + 0.35 * Math.sin(Math.PI * t)), H = arm ? 0.007 : 0.009, lift = arm ? 0.010 + 0.012 * Math.sin(Math.PI * Math.min(1, t * 1.05)) * 0.9 : 0.0012;
        for (let j = 0; j < 4; j++) { const x = x0 + dcx * SEC[j][0] * W, g = s0 + dcy * SEC[j][0] * W, y = 0.96 + 0.5 * g, z = glassZ(y, Math.abs(x)), h = lift + SEC[j][1] * H, o = (q * N * 4 + i * 4 + j) * 3; P[o] = x; P[o + 1] = y + 0.866 * h; P[o + 2] = z - 0.5 * h; }
      }
    }); pos.needsUpdate = true;
  }; lay(0);
  let mode = 0, ph = 0, run = 99, off = 99;
  return { mesh, wipers, uniforms: u, get mode() { return mode; }, get sweeping() { return mode && ph < 2 * MODES[mode].up; }, crack(x, y) { if (u.uCrack.value.w > 0.45) return; u.uCrack.value.set(x, (y - 0.96) / 0.5, Math.random() * 50, Math.max(0.16, u.uCrack.value.w + 0.12)); }, mend() { u.uCrack.value.w = 0; },
    update(dt, want, speed, inside = false) {
      seat = inside; { const v = Math.abs(speed), q = u.uFlow.value, rate = v < 9 ? 0.10 + v * 0.008 : v > 13 ? -Math.min(0.55, 0.08 + (v - 13) * 0.03) : 0; q.x = (q.x + rate * dt) % 9; if (rate) q.y = Math.sign(rate); }
      if (!mode) { off = Math.min(99, off + dt); if (want) { mode = want; ph = 0; run = 0; off = off > 40 ? 0 : off; } }
      if (mode) { const m = MODES[mode]; ph += dt; run += dt; if (ph >= m.T || (ph >= 2 * m.up && want !== mode)) { if (!want) { off = Math.max(0, ph - 2 * m.up); mode = 0; ph = 0; } else { mode = want; ph = ph >= m.T ? ph - m.T : 0; } } }
      const m = MODES[mode || 1]; if (mode) { u.uWipe.value.set(ph, m.T, m.up, 0); u.uRunT.value = run; lay(ph < 2 * m.up ? 0.5 - 0.5 * Math.cos(Math.PI * ph / m.up) : 0); } else { u.uWipe.value.set(2 * m.up, 1e4, m.up, off); lay(0); }
    } };
}
