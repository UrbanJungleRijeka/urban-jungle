// Light inside the region's tunnels, worked out per point so that the lining
// and the asphalt agree: daylight dies away behind the mouth, sodium lamps
// under the crown throw a pool every 8 m. Everything is in road axes.
export const LAMP_PITCH = 8, LAMP_HEIGHT = 6.3, LAMP_SIDE = .5, OPEN_AIR = 1000;

export const TUNNEL_LIGHT = `
float tunnelDay(float port) { return port > 900. ? 1. : .012+.988*exp(-max(port-1.,0.)*.15); }
// at: along the road, across it, height over it; facing: the normal in the same axes
vec3 tunnelLamps(vec3 at, vec3 facing, float port, float lit) {
  if (port > 900. || lit < .01) return vec3(0.);
  float cell = floor(at.x/${LAMP_PITCH}.), sum = 0.;
  for (int k = -1; k < 2; k++) {
    vec3 to = vec3((cell+.5+float(k))*${LAMP_PITCH}.-at.x,${LAMP_SIDE}-at.y,${LAMP_HEIGHT}-at.z);
    float d2 = dot(to,to);
    vec3 l = to/sqrt(max(d2,.01));
    sum += max(0.,.82*dot(facing,l)+.18)*(.25+.75*smoothstep(-.2,.45,l.z))/(d2+2.5);
  }
  return vec3(1.,.60,.27)*(sum*TUNNEL_POWER+.16)*lit*smoothstep(1.,10.,port);
}
`.replace('TUNNEL_POWER', '46.');

/** After the lights of a material: port, at, facing and lit are GLSL expressions. */
export const inTunnel = (port, at, facing, lit) => `#include <lights_fragment_end>
  {
    float dayIn = tunnelDay(${port});
    reflectedLight.directDiffuse *= dayIn; reflectedLight.directSpecular *= dayIn;
    reflectedLight.indirectDiffuse *= dayIn; reflectedLight.indirectSpecular *= dayIn;
    reflectedLight.indirectDiffuse += tunnelLamps(${at},${facing},${port},${lit})*BRDF_Lambert(diffuseColor.rgb);
  }`;
