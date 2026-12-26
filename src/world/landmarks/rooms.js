// Rooms behind the upper windows (GLSL) and the small helpers that buildings/shops.js needs for the shop interiors.
export const ROOMS = /* glsl */`
uint fh(uint a, int i, int j) {
  uint h = a * 374761393u + uint(i + 64) * 668265263u + uint(j + 64) * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u; h = (h ^ (h >> 15)) * 2654435761u; return h ^ (h >> 16);
}
float cov1(float x, float a, float b, float w) { return clamp((min(x + .5 * w, b) - max(x - .5 * w, a)) / w, 0., 1.); }
float band(float x, float c, float hw, float w) { return cov1(x, c - hw, c + hw, w); }
/* repeated line of half width t every pitch p, box filtered */
float grid(float x, float p, float t, float w) { float g = abs(fract(x / p + .5) - .5) * p; return mix(clamp((t + .5 * w - g) / w, 0., 1.), min(1., 2. * t / p), smoothstep(.4, 1., w / p)); }
vec3 hue(float h) { return clamp(abs(fract(h + vec3(0., .67, .33)) * 6. - 3.) - 1., 0., 1.); }
/* room behind the glass: par = lateral shift per metre of depth */
vec3 room(vec2 q, vec2 par, vec2 size, float depth, float h) {
  vec2 inv = 1. / (abs(par) + 1e-4), lim = vec2((size.x * .5 - q.x * sign(par.x)), par.y > 0. ? size.y - q.y : q.y);
  float tx = max(lim.x, 0.) * inv.x, ty = max(lim.y, 0.) * inv.y, t = min(depth, min(tx, ty)); vec2 e = q + par * t;
  vec3 wall = mix(vec3(.72, .62, .47), vec3(.62, .66, .62), h), c = wall * .8;
  if (t == ty) c = par.y > 0. ? vec3(.8) : vec3(.3, .21, .14); else if (t == tx) c = wall * .62;
  else if (abs(e.x - (h - .5) * 1.4) < .45 && e.y > 1.3 && e.y < 2.) c = mix(c, .2 + .6 * hue(h * 7.), .55);  // picture
  return c * exp(-t * .3);
}
float r8(uint g, int k) { return float((g >> uint(k)) & 255u) / 255.; }
`;
