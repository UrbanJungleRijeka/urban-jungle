// What gives a window its depth, for the wall shader in facade.js: where the eye meets the side of the hole, an open casement with its leaf swung into the room,
// curtains that hang like cloth, and the street a pane mirrors, taken from the picture around the car (env/local.js). No textures and no attributes of its own.
export const WINDOW_GLSL = /* glsl */`
#ifdef FAC_LOW
#define FAC_FINE .025
#else
#define FAC_FINE .06
#endif
float fAO = 1.;     // skylight that reaches this point: only darkens, touches neither the colour of the wall nor the sun
/* the ray p + par * t leaves the hole through its side: xy = normal of that side, z = depth there. vO: half width, sill, head, rise of the arch */
vec3 jamb(vec2 p, vec2 par, float D) {
  vec2 s = vec2(par.x < 0. ? -1. : 1., par.y < 0. ? -1. : 1.), a = max(abs(par), 1e-4); float tx = (vO.x - p.x * s.x) / a.x, ty = (s.y > 0. ? vO.z - p.y : p.y - vO.y) / a.y; vec3 r = tx < ty ? vec3(-s.x, 0., tx) : vec3(0., -s.y, ty);
  if (vO.w > .02) { float ys = vO.z - vO.w; vec2 g = 1. / vec2(vO.x, vO.w), e = (p - vec2(0., ys)) * g, d = par * g; float A = max(dot(d, d), 1e-6), B = dot(e, d), t = (sqrt(max(B * B - A * (dot(e, e) - 1.), 0.)) - B) / A; if (p.y + par.y * min(t, D) > ys) r = vec3(-normalize((e + d * t) * g), t); else if (r.y < -.5) r = vec3(-s.x, 0., tx); }
  return vec3(r.xy, clamp(r.z, 0., D));
}
/* cloth: x across in metres, y up, two seeds. Folds of uneven width, wider towards the hem; 0..1, fades to its mean before it can flicker */
float cloth(float x, float y, float a, float b, float w) {
  #ifdef FAC_LOW
  return .5 + .4 * sin(x * (21. + 17. * a) + b * 21.) * (1. - smoothstep(.12, .38, w * 9.));
  #else
  float f = 21. + 17. * a, ph = x * f + 2.3 * sin(x * 6.1 + b * 21.) + 1.1 * sin(x * 15.7 + a * 33.) + .35 * sin(y * 1.9 + b * 9.); return .5 + (.36 * sin(ph) + .14 * sin(ph * 2.3 + 1.7)) * (1. - smoothstep(.12, .38, w * f * .32));
  #endif
}
/* a leaf that stands open into the room. q: from the hinge inwards x, up y; px, py: shift per metre of depth towards the hinge and up; L: leaf width, height. rgb + 1 where the leaf hides the room */
vec4 openLeaf(vec2 q, float px, float py, vec2 L, vec3 fr, float w) {
  if (px < 1e-3) return vec4(0.); float z = q.x / px, y = q.y + py * z; if (z > L.x || y < 0. || y > L.y) return vec4(0.);
  float e = min(min(z, L.x - z), min(y, L.y - y)), k = 1. - smoothstep(.055, .06 + w / max(px, .15), e); return vec4(mix(vec3(.05, .055, .06), fr * (.62 - .3 * z / L.x), k), mix(.45, 1., k));
}
`;
/** the pane's mirror image, after the light chunks: sp = what the sky environment gave, painted = the drawn street of facade.js, fr = share the pane reflects */
export const PANE_GLSL = /* glsl */`
#ifdef UJ_LOC
if (cw_ > 0.) { // the street around the car. The ray is cut with the houses across the way (or the ground), so the picture stays put when the probe moves on
  float D_ = mod(vG.w, 128.) * .5, t_ = (D_ < .5 ? 45. : D_) / max(dot(rr_, fN), .05); if (rr_.y < -.01) t_ = min(t_, max(vM.z, .3) / -rr_.y);
  sp_ = mix(sp_, textureLod(ujLoc, vWp + rr_ * min(t_, 160.) - ujProbe.xyz, clamp(ujFoot, .9, ujLocP.y - 1.)).rgb * envMapIntensity * (1. - .5 * uNight) * fr_, cw_);     // by night the stand-in houses are lit too evenly
}
#endif
`;
