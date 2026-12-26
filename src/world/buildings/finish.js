// Both the landmark meshes and the generated blocks have a tiling noise map.
// Combine metre-scale staining with fine pitting before lighting the surface.
export const PLASTER = /* glsl */`
const float buildingWeathering = 0.50;
vec3 mineralFinish(vec3 paint, vec4 field, vec4 stone, vec4 streak, float wear, float height, float exposure) {
  float pores = stone.b-.5;
  float deposit = .42*field.r + .27*field.a + .20*stone.r + .11*pores;
  float crust = smoothstep(.49,.62,deposit + .045*wear);
  float runoff = smoothstep(.47,.75,.66*streak.g + .22*field.a + .12*stone.a);
  float splash = 1. - smoothstep(.12,1.52,height+.56*(stone.r-.5)+.46*(field.a-.5));
  float salt = smoothstep(.45,.63,.57*stone.r+.29*field.a+.14*streak.b);
  float lightness = dot(paint,vec3(.30,.58,.12));
  vec3 bleach = mix(paint, vec3(1.10,1.045,.95)*lightness, (.10+.30*crust)*salt);
  vec3 body = bleach * clamp(.91 + .39*(field.r-.5) + .25*(stone.r-.5)
                   + .34*pores + .085*crust, .53, 1.36);
  body *= 1.-(.11+.18*wear)*runoff*(.42+.58*salt);
  body *= mix(vec3(1.),vec3(.66,.62,.56),splash*(.4+.6*wear));
  return mix(paint,body,exposure);
}
`;

// Keep transmitted room light separate from the cooler reflected skyline.
export const GLAZING = /* glsl */`
vec3 daylightPane(vec3 refl, float rayHeight, float daylight) {
  float sky = smoothstep(.015,.42,rayHeight);
  vec3 tint = mix(vec3(.86,1.03,1.08),vec3(.80,1.04,1.28),sky);
  return mix(refl, refl*tint*(1.16+.28*sky),daylight);
}
`;
