// Small, local movements. All meshes of an object (including its shadow and
// distance variants) use the same clock, wind strength and point of attachment.
import * as THREE from 'three';

export const QUAY = [[542, 506, 110, -52, .2], [492, 629, 135, 30, .6]];

function moving(ctx, source, tag, motion, pivot) {
  const mat = source.clone(), key = source.customProgramCacheKey();
  mat.customProgramCacheKey = () => key + ':coast:' + tag;
  mat.onBeforeCompile = (s, renderer) => {
    source.onBeforeCompile.call(mat, s, renderer);
    s.uniforms.uCoastTime = ctx.shared.uTime;
    s.uniforms.uBreeze = ctx.shared.uBreeze;
    if (pivot) s.uniforms.uPivot = { value: pivot };
    s.vertexShader = 'uniform float uCoastTime; uniform vec3 uPivot;\n' + (s.vertexShader.includes('uniform float uBreeze;') ? '' : 'uniform float uBreeze;\n') +
      s.vertexShader.replace('#include <project_vertex>', '{\n' + motion + '\n}\n#include <project_vertex>');
  };
  return mat;
}

// The red landmark models are in individually packed local coordinate systems.
// Slew the jib, cabin and counterweight together, above the bearing only.
const QUAY_MOTION = `
  vec3 p = (modelMatrix * vec4(position,1.)).xyz - uPivot;
  float phase = uCoastTime + uPivot.x*.31;
  float reach = length(p.xz);
  if (p.y > 11.23 || reach > 17.) {
    float a = .16 * sin(.079*phase);
    vec3 q = p;
    if (reach > 21. && p.y < 12.) {
      q.y += 1.65*sin(.19*phase);
      q.xz += vec2(.32*sin(.82*phase),.24*sin(.72*phase));
    }
    q.xz = mat2(cos(a),sin(a),-sin(a),cos(a))*q.xz;
    transformed += transpose(mat3(modelMatrix))*(q-p)/dot(modelMatrix[0].xyz,modelMatrix[0].xyz);
  }`;

export function quayMotion(ctx) {
  const cache = new Map(), depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const enabled = p => ctx.quality.ao && /^dizalica[01]$/.test(p.name);
  function apply(mesh, p) {
    const [x,z] = QUAY[Number(p.name.slice(-1))];
    const patch = source => {
      const key = p.name + source.id;
      if (!cache.has(key)) cache.set(key, moving(ctx, source, 'quay', QUAY_MOTION,
        new THREE.Vector3(x, ctx.ground.heightAt(x,z), z)));
      return cache.get(key);
    };
    if (mesh.castShadow) mesh.customDepthMaterial = patch(depth);
    else mesh.material = patch(mesh.material);
    if (mesh.geometry.boundingSphere) mesh.geometry.boundingSphere.radius += 6 / mesh.scale.x; // the shape is in packed units
  }
  return { enabled, apply };
}

const CLOCK = 'float phase = dot(instanceMatrix[3].xz, vec2(.31,.17)), t = uCoastTime + phase;\n';
const GANTRY = CLOCK + `
  // The trolley and its four ropes travel together. The spreader and container
  // swing as one rigid load. Cable ends follow the spreader at the lower end.
  float dz = abs(position.z+16.);
  // The yellow trolley box starts at 33.4 m and ends at 34.3 m. The
  // adjacent floodlights at 34.15 m stay on the fixed crane beam.
  bool trolley = abs(dz - 1.9) < .05 && abs(abs(position.x) - 2.7) < .05;
  if (dz < 2.55 && position.y >= 18.5 && (position.y < 33.9 || trolley) && abs(position.x) < 6.25) {
    float hanging = 1.-smoothstep(21.85,33.3,position.y);
    transformed.z += -4. + 8.*cos(.105*t) + .43*hanging*sin(.93*t);
    transformed.x += .25*hanging*sin(.87*t+1.4);
    transformed.y += hanging*(1. + 3.7*sin(.16*t));
  }`;
const PORTAL = CLOCK + `
  if (position.y > 10.55) {
    float a = .17*sin(t*.087);
    if (position.z < -24. && position.y < 15.) {
      transformed.x += .31*sin(.81*t);
      transformed.y += 1.55*sin(.18*t);
    }
    transformed.xz = mat2(cos(a),sin(a),-sin(a),cos(a))*transformed.xz;
  }`;
const SHADE = CLOCK + `
  if (position.y > 1.95) {
    float edge = smoothstep(.32,1.58,length(position.xz));
    float flutter = sin(t*3.1 + position.x*2.7 + position.z*1.6) + .38*sin(t*7.7 + position.z*4.);
    transformed.y += edge * (.012 + .042*uBreeze) * flutter;
    transformed.x += edge * (.008 + .04*uBreeze) * sin(t*2.1);
  }`;
/** Nobody puts every terrace chair back at the same angle. Turned once, when the city is built: in the shader a chair that is knocked over would spin while it falls. */
function seating(pool) {
  const turned = new THREE.Matrix4(), M = new THREE.Matrix4();
  for (let i = 0; i < pool.n; i++) {
    M.fromArray(pool.mats, i * 16);
    const phase = M.elements[12] * .31 + M.elements[14] * .17;
    turned.makeRotationY(-.31 * Math.sin(phase * 23.4)).setPosition(.055 * Math.sin(phase * 15), 0, .042 + .105 * Math.cos(phase * 27));
    M.multiply(turned).toArray(pool.mats, i * 16);
  }
  pool.dirty = true;
}
const AWNING = `
  float phase = dot(iA.xz,vec2(.31,.17)) + uCoastTime*3.2;
  float flutter = sin(phase + position.x*3.) + .42*sin(phase*2.1 + position.z*4.);
  float k = smoothstep(.12,1.,position.z)*(.014 + .046*uBreeze);
  transformed.y += flutter*k*.6; // the lettering in front of the cloth does not move: the cloth stays behind it and does not leave it hanging in the air
  transformed += iRot(vec3(0.,0.,k*.5*(sin(phase*1.4)-1.)*(1.-smoothstep(.24,.57,position.y))));`;

export function awningMotion(ctx, mesh) {
  mesh.material = moving(ctx, mesh.material, 'awning', AWNING);
  mesh.customDepthMaterial = moving(ctx, mesh.customDepthMaterial, 'awning', AWNING);
}

export function harbourMotion(ctx, pools) {
  if (!ctx.quality.ao) return;
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), made = new Map();
  // One program for each kind of movement, not one for each model.
  const patch = (source, tag, motion) => { const key = tag + source.id; if (!made.has(key)) made.set(key, moving(ctx, source, tag, motion)); return made.get(key); };
  for (const pool of pools) {
    const name = pool.name;
    if (!pool.n) continue;
    if (/^chair(Wicker|Bistro|Shell)$/.test(name)) { seating(pool); continue; }
    const move = name === 'craneGantry' ? ['gantry', GANTRY] : /^crane(Portal|Old)$/.test(name) ? ['portal', PORTAL] :
      /^(parasol|valance)$/.test(name) ? ['shade', SHADE] : null;
    if (!move) continue;
    pool.material = patch(pool.material, ...move); // harbour reflections reuse this material
    for (const { im } of pool.meshes) {
      im.material = pool.material;
      im.customDepthMaterial = patch(depth, ...move);
    }
  }
}
