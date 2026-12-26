// Shaders of the particles in fx.js. lite = without shadow boxes and lamp map (low quality), nBox = number of shadow boxes.
// a0 = place, birth; a1 = velocity, life; a2 = size at birth, size at death, kind, seed. Kinds: 0 smoke, 1 spray, 2 dust, 3 vapour, 4 spark, 5 mist, 6 flame, 7 chip, 8 leaf, 9 blade of grass; 2.4 = dust of stones, 7.4 = crumb of earth (they move like 2 and 7)
// Shadow boxes and lamp map are read in the fragment stage only: reading them in the vertex stage made the driver drop the WebGL context.
export const particleVertex = /* glsl */`
attribute vec4 a0, a1, a2; uniform float uT, uTail, uHead, uRev; uniform mat4 uCarInv; uniform vec2 uWind; uniform vec4 uWetL; uniform vec3 uLit, uSunC, uSunD; varying vec2 vQ, vS; varying vec4 vI; varying vec3 vC, vE, vSun, vL; varying float vG; varying vec4 vW;
void main(){ float t = uT - a0.w, f = t / a1.w, K = floor(a2.z + 0.01), sd = fract(a2.w), B = floor(a2.w) / 15.0; vI = vec4(f, a2.z + (K == 0.0 ? 0.4 * B : 0.0) /* smoke: how long the tyres have burned */, sd, 0.0); vQ = position.xy; vS = vQ; vC = vec3(9.0); vE = vSun = vL = vec3(0.0); vG = 0.0; vW = vec4(0.0); if (f < 0.0 || f >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  bool hard = K == 4.0 || K == 7.0, soft = K == 0.0 || K == 2.0 || K == 3.0 || K == 5.0;
  float k = K == 4.0 ? 0.6 : K == 1.0 ? 1.2 : K == 6.0 ? 0.02 : K == 7.0 ? 0.5 : K == 8.0 ? 1.9 : K == 9.0 ? 1.5 : 2.3, g = K == 1.0 ? -6.5 : K == 4.0 ? -8.0 : K == 5.0 ? -0.30 : K == 2.0 ? 0.08 : K == 6.0 ? 0.0 : K == 7.0 ? -9.0 : K == 8.0 ? -1.5 : K == 9.0 ? -5.5 : K == 3.0 ? 0.16 : K == 0.0 ? 0.12 : 0.42;
  float e = (1.0 - exp(-k * t)) / k; vec3 p = a0.xyz + a1.xyz * e; p.y += 0.5 * g * t * t; if (soft || K == 8.0) p.xz += uWind * (t - e) * 0.8; if (hard || K > 7.5) p.y = max(p.y, a0.y - 0.05); // the wind takes over what the car leaves behind
  float H = (0.10 + 0.20 * sqrt(f)) * (0.7 + 0.8 * sd); if (K == 6.0) p = (inverse(uCarInv) * vec4(-0.43, 0.431, 2.01 + 0.85 * H, 1.0)).xyz; // a tongue, half as long as H, with its root in the pipe of the car as it is drawn now
  if (K == 8.0) p += vec3(sin(t * 5.0 + sd * 40.0), 0.35 * sin(t * 7.0 + sd * 90.0), cos(t * 4.3 + sd * 70.0)) * 0.09 * min(t, 1.0);
  if (K == 0.0) p.xz += vec2(sin(t * 1.7 + sd * 40.0), cos(t * 1.4 + sd * 70.0)) * 0.22 * t; // smoke does not stand in a row
#ifdef COAST_FX
  if (K == 0.) {
    vec2 side = normalize(vec2(a1.z, -a1.x) + vec2(.0001));
    float phase = dot(a0.xz,vec2(.43,.58)) + t*4.3 + sd*.85;
    float curl = smoothstep(.0,.48,t) * (.21 + .21*B);
    p.xz += side * curl * sin(phase);
    p.y += curl * (1.05 - cos(phase)) + .24 * B * t;
  }
  if (K == 8.) p.xz += .24 * sin(vec2(5.,4.)*t+sd*12.) * sin(f*3.14159);
#endif
  float s = mix(K == 0.0 ? 0.24 : a2.x, a2.y, sqrt(f)) * (K == 1.0 || K == 5.0 ? uWetL.w : 1.0); vec4 mv = modelViewMatrix * vec4(p, 1.0); vec2 c = position.xy;
  if (K == 4.0 || K == 1.0 || K == 6.0) { // sparks, water and flames are drawn along their flight
    vec3 v = a1.xyz * exp(-k * t); v.y += g * t; if (K == 6.0) v = 8.0 * vec3(uCarInv[0][2], uCarInv[1][2], uCarInv[2][2]); vec2 d = (modelViewMatrix * vec4(v, 0.0)).xy; float l = length(d); d = l > 0.001 ? d / l : vec2(1.0, 0.0); c = d * c.x * (1.0 + l * (K == 4.0 ? 1.6 : 0.14)) + vec2(-d.y, d.x) * c.y * (K == 4.0 ? 0.55 : K == 1.0 ? 0.8 : 0.62); }
  else { float r = sd * 6.28 + (sd - 0.5) * t * (K > 6.5 ? 14.0 : 1.3); c = mat2(cos(r), sin(r), -sin(r), cos(r)) * c; if (K == 8.0) c.y *= 0.35 + 0.65 * abs(cos(t * 9.0 + sd * 30.0)); }
  if (K == 9.0) { float r = sd * 6.28 + (sd - 0.5) * t * 22.0; c = mat2(cos(r), sin(r), -sin(r), cos(r)) * (position.xy * vec2(0.45 + 0.55 * abs(cos(t * 8.0 + sd * 50.0)), 0.19)); }
  if (K == 6.0) { c.x = position.x; c = normalize((modelViewMatrix * vec4(uCarInv[0][2], uCarInv[1][2], uCarInv[2][2], 0.0)).xy + 1e-5); c = 0.5 * c * position.x + 0.62 * vec2(-c.y, c.x) * position.y; mv.xyz += (modelViewMatrix * vec4(uCarInv[0][2], uCarInv[1][2], uCarInv[2][2], 0.0)).xyz * H * position.x; mv.z += 0.10; }
  if (K == 0.0) { vec2 d = (modelViewMatrix * vec4(a1.x, 0.0, a1.z, 0.0)).xy; float l = length(d); c.y *= mix(0.80, 1.0, B); if (l > 0.01) { d /= l; c += d * dot(c, d) * mix(0.9, 0.35, B) * min(l / max(length(a1.xz), 0.5), 1.0); } } // drawn out along the road and low over it; the longer the tyres burn, the rounder and higher
  if (K == 5.0) { // mist of the wheels: a low strip along the way of the car, longer with speed. It lies in space, so that from behind it runs back over the road and does not stand there as a disc
    float l = length(a1.xz), H = 0.62 * s; vec3 ax = (viewMatrix * vec4(l > 0.3 ? a1.xz / l : vec2(1.0, 0.0), 0.0, 0.0).xzyw).xyz; vec2 d = normalize(ax.xy + 1e-4); mv.xyz += ax * s * min(0.6 + 0.15 * l, 3.2) * position.x; mv.xy += d * H * position.x + vec2(-d.y, d.x) * H * position.y; mv.xyz += (viewMatrix * vec4(0.0, 0.55 * H, 0.0, 0.0)).xyz; /* its lower edge lies on the road, not under it */ mv.xyz += cross((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, ax) * (a2.z > 5.2 ? 0.15 : 0.60) * s * position.y; /* and the veil is wider than high */ c = vec2(0.0); }
  if (K == 0.0 && -mv.z < 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } mv.xy += c * s; vS = c; vec4 wp = inverse(viewMatrix) * mv; vC = (uCarInv * wp).xyz; float D = -mv.z;
  vW = vec4(wp.xyz, wp.y - a0.y + 0.12); vI.w = hard || K == 6.0 ? 1.0 : K == 0.0 ? a2.x * smoothstep(1.0, 2.9, D) : K == 5.0 ? smoothstep(1.5, 3.4, D) : soft ? smoothstep(0.6, 2.3, D) : smoothstep(0.35, 1.3, D);
  // light: sky, tail and head lamps of the car here; the sun behind the shadows of the houses and the street lamps per pixel
  vec3 C = (uCarInv * vec4(p, 1.0)).xyz; vE = uLit; vSun = uSunC; vL = (viewMatrix * vec4(uSunD, 0.0)).xyz; vG = pow(max(dot(normalize(mv.xyz), vL), 0.0), 5.0);
#ifdef COAST_FX
  if (K == 0.) {
    vec3 rear = vec3(abs(C.x)-.66, C.y-.88, C.z-1.97);
    vE += vec3(.122,.109,.107) * uTail * smoothstep(-.23,.38,rear.z) / (.21+dot(rear,rear));
  }
#endif
  { vec2 a = vec2(abs(C.x) - 0.66, C.y - 0.88); float dz = C.z - 1.97, d2 = dot(a, a) + dz * dz; vE += (K == 0.0 ? vec3(0.35, 0.335, 0.335) * 0.45 : vec3(1.0, 0.05, 0.03) * 0.04) * uTail * smoothstep(-0.3, 0.5, dz) / (0.35 + d2) + vec3(0.95, 0.97, 1.0) * uRev * smoothstep(-0.3, 0.5, dz) * 0.45 / (0.5 + d2); }
  if (uHead > 0.0) { float z = -C.z - 2.0; vE += vec3(1.0, 0.95, 0.85) * uHead * smoothstep(0.0, 0.6, z) * smoothstep(0.55 * z + 0.9, 0.2 * z + 0.4, abs(C.x)) * smoothstep(1.4 + 0.1 * z, 0.7, C.y) * 1.2 / (1.0 + 0.12 * z * z); }
  gl_Position = projectionMatrix * mv; }`;

export const particleFragment = (lite, nBox) => /* glsl */`
${lite ? '' : `precision highp sampler2DShadow; precision highp sampler2DArray; uniform sampler2DShadow tSh; uniform vec4 ujCsm[ ${nBox * 4} ]; uniform sampler2DArray ujSky; uniform vec4 ujMap, ujGi;
float sunAt(vec3 W){ for (int i = 0; i < ${nBox}; i++) { vec3 c = vec3(dot(ujCsm[i * 4].xyz, W) + ujCsm[i * 4].w, dot(ujCsm[i * 4 + 1].xyz, W) + ujCsm[i * 4 + 1].w, dot(ujCsm[i * 4 + 2].xyz, W) + ujCsm[i * 4 + 2].w); vec2 a = abs(c.xy - 0.5); if (max(a.x, a.y) < 0.49) return textureLod(tSh, vec3(ujCsm[i * 4 + 3].xy + c.xy * vec2(0.5, ${nBox > 2 ? '0.5' : '1.0'}), min(c.z, 0.9999)), 0.0); } return 1.0; }
vec3 lampAt(vec3 W){ vec2 q = (W.xz - ujMap.xy) * ujMap.zw; return textureLod(ujSky, vec3(q, 1.0), 0.0).rgb * ujGi.z * 0.22 * exp(-max(W.y - textureLod(ujSky, vec3(q, 0.0), 0.0).z, 0.0) * 0.1); }`}
varying vec4 vW;
varying vec2 vQ, vS; varying vec4 vI; varying vec3 vC, vE, vSun, vL; varying float vG; uniform vec3 uSmoke, uFlame, uPuff; uniform float uEx, uWetC, uFlow; uniform vec4 uWetL; // water: share of the sky light, of the lamps at its place, thickness, size; uWetC = how much it hides of what is behind it
float h(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); } uniform sampler2D tN; float n(vec2 p){ vec2 i = floor(p), f = p - i; return textureLod(tN, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 64.0, 0.0).r; }
float drop(vec2 p){ vec2 i = floor(p), o = fract(p) - 0.5 - (vec2(h(i), h(i + 4.7)) - 0.5) * 0.6; return smoothstep(0.20, 0.04, length(o)) * step(0.45, h(i + 9.3)); }
uniform mat4 uCarInv; uniform vec3 uSunD; uniform float uT; float n3(vec3 p){ float i = floor(p.y), f = p.y - i; f = f * f * (3.0 - 2.0 * f); return mix(n(p.xz + i * vec2(17.0, 29.0)), n(p.xz + (i + 1.0) * vec2(17.0, 29.0)), f); }
float cloud(vec2 p, float s){ return n(p * 1.9 + s * 37.0) * 0.55 + n(p * 4.7 + s * 91.0) * 0.30 + n(p * 10.3 + s * 53.0) * 0.15; }
/** 1 = the line of sight through this point ends on the tail of the car: what hangs between it and the camera is thinned there, so that the car keeps its blacks */
float tail(){ vec3 e = (uCarInv * vec4(cameraPosition, 1.0)).xyz; if (e.z < 2.4 || vC.z < 1.3) return 0.0; vec2 q = e.xy + (vC.xy - e.xy) * (e.z - 2.05) / max(e.z - vC.z, 0.05); return smoothstep(1.3, 2.1, vC.z) * smoothstep(1.12, 0.80, abs(q.x)) * smoothstep(0.06, 0.32, q.y) * smoothstep(1.80, 1.35, q.y); }
void main(){ float r = length(vQ), f = vI.x, k = vI.y; if (r > 1.0 || (k > 4.5 && k < 5.45 && (vI.w < 0.01 || vW.w < 0.02 || r > 0.97 || (abs(vC.x) < 0.70 && abs(vC.z) < 1.92)))) discard; /* mist that would come out clear anyway */ vec3 c; float a, keep = 1.0; if (k < 0.5) { keep = vI.w * smoothstep(0.02, 0.4, vW.w) * mix(smoothstep(1.50, 0.92, vC.y), 1.0, smoothstep(6.0, 12.0, 1.0 / gl_FragCoord.w)); vec3 eye = (uCarInv * vec4(cameraPosition, 1.0)).xyz; if (eye.z > 2.3 && vC.z > 2.0) { vec2 hit = eye.xy + (vC.xy - eye.xy) * (eye.z - 2.05) / max(eye.z - vC.z, 0.05); keep *= 1.0 - 0.88 * smoothstep(1.05, 0.72, abs(hit.x)) * smoothstep(0.30, 0.58, hit.y) * smoothstep(1.75, 1.40, hit.y); } if (keep * uPuff.x * 4.6 * smoothstep(1.0, 0.25, r) < 0.003) discard; }
  if (k > 3.5 && k < 4.5) { a = pow(1.0 - r, 1.5) * (1.0 - f * f); gl_FragColor = vec4(mix(vec3(1.0, 0.62, 0.22), vec3(1.0, 0.25, 0.05), f) * 13.0 * uEx * a, 0.0); return; }
  if (k > 5.5 && k < 6.5) { float u = vQ.x * 0.5 + 0.5, w = abs(vQ.y), b = (1.0 - smoothstep(0.15, 0.75 - 0.5 * abs(u - 0.35), w)) * smoothstep(1.0, 0.7, r) * (0.55 + 0.9 * n(vec2(u * 5.0 - f * 6.0, vQ.y * 5.0) + vI.z * 71.0)); a = b * (1.0 - f); gl_FragColor = vec4(mix(uFlame, vec3(0.55, 0.70, 1.0), smoothstep(0.35, 0.0, w) * 0.6) * a * 4.5 * uEx, 0.0); return; }
  if (k > 8.5) { if (abs(vQ.y) > 1.0 - 0.75 * vQ.x * vQ.x) discard; c = mix(vec3(0.052, 0.094, 0.018), vec3(0.108, 0.148, 0.034), fract(vI.z * 7.0)); a = smoothstep(1.0, 0.85, f); vec3 l = c * (vE * 1.4 + vSun * 1.3); gl_FragColor = vec4(${lite ? 'pow(min(l / uEx, vec3(1.0)), vec3(0.4545))' : 'l'} * a, a); return; }
  if (k > 7.2 && k < 7.6) { if (r > 0.62 + 0.36 * n(vQ * 1.7 + vI.z * 41.0)) discard; vec3 l = vec3(0.060, 0.042, 0.027) * (0.6 + 0.9 * fract(vI.z * 13.0)) * (vE * 1.4 + vSun * 1.3); gl_FragColor = vec4(${lite ? 'pow(min(l / uEx, vec3(1.0)), vec3(0.4545))' : 'l'}, 1.0); return; }
#ifdef COAST_FX
  if (k > 7.08 && k < 7.2) {
    if (abs(vQ.y) > .47-.26*vQ.x || r > .91) discard;
    a = 1.-smoothstep(.62,1.,f);
    gl_FragColor = vec4(vec3(.012,.01,.009)*a*uEx,a); return;
  }
#endif
  if (k > 6.5) { bool leaf = k > 7.5; if (leaf ? abs(vQ.y) > 0.62 * (1.0 - vQ.x * vQ.x) : r > 0.8) discard; c = leaf ? mix(vec3(0.16, 0.085, 0.03), vec3(0.27, 0.19, 0.05), fract(vI.z * 7.0)) * (0.7 + 0.5 * step(0.05, abs(vQ.y))) : vec3(0.22, 0.20, 0.17) * (0.6 + 0.8 * vI.z); a = leaf ? smoothstep(1.0, 0.8, f) : 1.0; gl_FragColor = vec4(c * (vE * 1.4 + vSun * 1.3) * a, a); return; }
  vec2 qs = vQ; if (k < 0.5) qs += 0.42 * (vec2(n(vQ * 1.6 + vI.z * 17.0 + f * 1.3), n(vQ * 1.6 + vI.z * 29.0 - f * 1.3)) - 0.5);
  float w, soft, thick = 1.0; if (k > 4.5) { vec2 q = vec2(vC.x * 1.0 + vC.y * 1.1, (vC.z - uFlow) * 0.75); w = 0.62 * n(q) + 0.38 * n(q * 3.0 + 11.0); soft = 1.0 - r * r; soft *= soft; } else { w = cloud(qs, vI.z); soft = smoothstep(1.0, 0.12, r + (w - 0.5) * 0.85) * smoothstep(1.0, 0.50, r); }
  if (k < 0.5) { c = uSmoke * mix(0.70, 0.88, k * 2.5); float tear = mix(0.18, 0.62, f); a = uPuff.x * smoothstep(tear, tear + 0.55, 0.85 * w + 0.45 * (1.0 - r * r)) * smoothstep(1.0, 0.25, r) * smoothstep(0.0, 0.03, f) * pow(1.0 - f, 1.4) * 1.6; } // torn into shreds as it ages, never a ball
  else if (k < 1.5) { float d = drop(vQ * vec2(5.0, 7.0) + vI.z * 53.0) + drop(vQ * vec2(9.0, 12.0) + vI.z * 17.0); c = vec3(0.92, 0.93, 0.94)${lite ? ' * (1.0 + 0.8 * smoothstep(0.5, 1.0, uWetC))' : ''}; a = (${lite ? '0.03' : '0.10'} * soft + 0.50 * d * smoothstep(1.0, 0.4, r)) * (1.0 - f) * smoothstep(0.0, 0.05, f); thick = 0.4; }
  else if (k < 2.5) { bool st = k > 2.2; c = st ? vec3(0.52, 0.505, 0.48) : vec3(0.62, 0.53, 0.41); a = (st ? 0.24 : 0.36) * soft * smoothstep(0.0, 0.08, f) * pow(1.0 - f, 1.4); }
  else if (k < 3.5) { c = vec3(0.46, 0.465, 0.47); a = 0.17 * soft * smoothstep(0.30, 0.68, w) * smoothstep(0.0, 0.12, f) * pow(1.0 - f, 1.5) * (1.0 - 0.75 * tail()); }
  else { bool fan = k > 5.2; c = vec3(0.86, 0.895, 0.925) * 1.5${lite ? ' * (1.0 + smoothstep(0.5, 1.0, uWetC)) /* low writes this colour to the screen as it is: by day it came out darker than the road */' : ''}; a = (fan ? 0.40 : 0.40) * soft * mix(0.55, 1.35, smoothstep(0.25, 0.75, w)) * (1.0 - 0.92 * tail()) * smoothstep(0.0, 0.08, f) * pow(1.0 - f, 1.4); thick = 0.4; }
  { vec3 b = abs(vC - vec3(0.0, 0.75, 0.0)) - vec3(0.70, 0.62, k < 0.5 ? 1.80 : 1.92); float d = length(max(b - vec3(0.10, 0.04, 0.28), 0.0)); a *= k > 4.5 || (k > 0.5 && k < 1.5) ? smoothstep(k > 4.5 ? 0.0 : 0.10, k > 4.5 ? 0.25 : 0.6, length(max(b.xz, 0.0))) : smoothstep(0.0, k < 0.5 ? mix(0.55, 0.24, k * 2.5) : 0.42, d); } // water stands beside and behind the car, not in front of its sills; // thins out before it would be cut off by the body
  float b = 0.5, b1 = 0.5; vec3 q3 = vec3(vW.x, vW.y - 0.35 * uT, vW.z) * 0.85; if (k < 0.5) {
#ifdef COAST_FX
    q3.xz += .35 * sin(q3.yz*2.6 + q3.zx*.57 - uT*1.25);
#endif
    b1 = n3(q3); b = 0.66 * b1 + 0.34 * n3(q3 * 2.6 + 7.3); a *= keep * mix(0.50, 1.75, smoothstep(0.28, 0.72, b)) * 1.60; a = min(a, mix(0.50, 0.88, k * 2.5)); } else a *= vI.w * smoothstep(0.02, k > 2.5 && k < 3.5 ? 0.3 : k > 4.5 ? 0.28 : 0.8, vW.w); /* close to the camera smoke stays below the line of sight: the road ahead and the next bend are never hidden */ if (a < 0.003) discard; // fades towards the ground per pixel: fading per corner left bands where puffs cut into the road
  bool wat = k > 4.5 || (k > 0.5 && k < 1.5); vec3 E = vE, Sn = vSun; if (wat) { E *= uWetL.x; Sn *= uWetL.x; a = min(a * uWetL.z, 0.95);${lite ? ' E += vec3(0.170, 0.160, 0.146) * uEx * uWetL.y; /* no lamp map at low: a fixed share of lamp light */' : ''} } ${lite ? '' : 'if (ujGi.z > 0.002) E += lampAt(vW.xyz) * (wat ? uWetL.y : k < 0.5 ? 1.60 / uPuff.y : 1.0); if (Sn.r > 0.002) Sn *= k < 0.5 ? (sunAt(vW.xyz) + sunAt(vW.xyz + vec3(0.35, 0.20, -0.15)) + sunAt(vW.xyz + vec3(-0.25, 0.10, 0.35))) / 3.0 : sunAt(vW.xyz); /* smoke has depth: the edge of a shadow is soft in it */'}
${lite ? `  if (k < 0.5) E += vec3(0.164, 0.160, 0.154) * uEx * uWetL.y * 0.045;\n` : ''}  if (k < 0.5) { c *= vec3(0.98, 1.0, 1.02); E = mix(vec3(dot(E, vec3(0.3, 0.6, 0.1))), E,
#ifdef COAST_FX
      .16
#else
      .12
#endif
    ) * uPuff.y; Sn = mix(vec3(dot(Sn, vec3(0.3, 0.6, 0.1))), Sn, 0.3) * uPuff.z; } // grey smoke: the light of the place, only a hint of its colour
  // a puff is a ball: bright towards the sun, dark away from it, with shade behind its own billows, and glowing when the sun stands behind it
  float sr = max(length(vS), 1e-3), z = sqrt(max(1.0 - min(sr * sr, 1.0), 0.0)), wl = 0.5 + 0.5 * (dot(vS, vL.xy) + z * vL.z), shade = 1.0; if (k < 0.5) { if (Sn.g > 0.002) shade = clamp(0.92 + (b1 - n3(q3 + uSunD * 0.50)) * 3.4 + (b - 0.5) * 0.9, 0.22, 1.45) * mix(0.72, 1.06, smoothstep(0.15, 1.30, vW.w)); } else if (k > 4.5) shade = clamp(1.0 + (w - 0.5) * 1.1, 0.55, 1.4); else shade = clamp(1.0 + (w - cloud(qs + 0.22 * normalize(vS + vL.xy + 1e-4), vI.z)) * 2.2, 0.45, 1.5);
  vec3 lit = E * (k < 0.5 ? clamp(0.40 + 0.28 * vS.y / max(sr, 1.0) + 0.95 * b, 0.35, 1.5) : mix(1.0, 0.72 + 0.32 * vS.y / max(sr, 1.0) + 0.3 * w, thick)) + Sn * (mix(0.75, (0.25 + 0.95 * wl * wl) * shade, thick) + vG * (k < 0.5 ? 0.6 : 1.6) * (1.0 - a));
#ifdef COAST_FX
  if (k < .5) lit += Sn * (.62 * vG + .13) * (1.-a) * smoothstep(.1,.55,r);
#endif
  ${lite ? 'if (k < 0.5) { a = 1.0 - pow(1.0 - a, 1.5); gl_FragColor = vec4(pow(min(c * lit / uEx, vec3(1.0)), vec3(0.4545)) * a, a); return; } /* low has no chain of passes behind it: smoke goes to the screen as it is seen, and denser, because there are fewer puffs */' : ''}
  gl_FragColor = vec4(c * lit * a, wat ? a * uWetC : a); }`;
