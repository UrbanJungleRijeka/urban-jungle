// The satellite capture supplies land-cover *classes* and planting masks only.
// The expansion reuses the game's tree models and lighting, including the
// eight-angle leaf atlas, so both sides of the city seam see the same weather.
import * as THREE from 'three';
import { MIRROR_LAYER } from '../../vehicle/model/mirrors.js';
import { once } from './share.js';
import { PlantPool } from '../props/flora/pool.js';
import { view, CELL } from '../props/kit.js';
import { U } from '../props/flora/material.js';

const TILE = 384, ZONE = 16, GRID = TILE / ZONE, STEP = 8;
const ALL = [
  'oak_a', 'oak_d', 'celtis_a', 'lime_b', 'black_b', 'aleppo_c',
  'cypress_a', 'pinea_a', 'plane_b', 'laurel', 'oleander',
  // Only where somebody noted one on the spot:
  'cedar_a', 'palm', 'olive',
];
const WOOD = [0, 0, 1, 0, 4, 5, 1, 2];
const PARK = [0, 1, 2, 3, 5, 6, 8, 2];
const PINE = [4, 4, 4, 5, 5, 5, 6, 7];
const COLORS = [0x939f86, 0x92a385, 0x888d77, 0x8e9079, 0x808672, 0x818b77,
  0x808571, 0x818d7d, 0x888977, 0x7d8674, 0x8c9180, 0x6c6c4e, 0x727c6a, 0x868686];
const CAP = 1024;
const keyOf = (i, j) => i * 65536 + j;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Unsigned 32-bit arithmetic shared with tools/expansion/flora.py.
function hash2(x, z) {
  let a = Math.imul(x, 0x85ebca6b) ^ Math.imul(z, 0xc2b2ae35);
  a = Math.imul(a ^ (a >>> 16), 0x7feb352d);
  a = Math.imul(a ^ (a >>> 15), 0x846ca68b);
  return (a ^ (a >>> 16)) >>> 0;
}

// Sunlight through thin leaves, for the hedges, shrubs and grass out here. Like
// the back light of the trees (props/flora/material.js), but laid over the
// finished light, so that nothing changes while the sun stands behind the eye.
// thin: GLSL, how much a leaf lets through. reach: GLSL, how many metres nearer
// to the sun the shadow is looked up, as a clipped hedge always shades itself.
// tone: what a leaf leaves of the light. Dry grass takes less of the blue.
export function sunThrough(ctx, shader, thin, reach = '0.', tone = '.8, 1.06, .48') {
  shader.uniforms.uNight = ctx.shared.uNight;
  shader.fragmentShader = 'uniform float uNight;\n' + shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  {
    vec3 sunDir = directionalLights[0].direction;
    float towards = smoothstep(.35, 1., -dot(geometryViewDir, sunDir)) * (1. - uNight);
    if (towards > .002 && receiveShadow) {
      DirectionalLightShadow box = directionalLightShadows[0];
      vec4 at = vDirectionalShadowCoord[0] + vec4((sunDir * mat3(viewMatrix)) * (${reach}), 0.);
      float lit = getShadow(directionalShadowMap[0], box.shadowMapSize, box.shadowIntensity, box.shadowBias, box.shadowRadius, at);
      vec3 through = pow(diffuseColor.rgb, vec3(.78)) * vec3(${tone});
      reflectedLight.directDiffuse += directionalLights[0].color * RECIPROCAL_PI * through * (lit * towards * towards * (${thin}));
    }
  }
  #endif`);
}

// The ground is open where a tunnel starts, so nothing may stand in there.
function inTunnel(api, x, z, y) {
  const bore = api.road.bore?.(x, z, 3.2);
  return !!bore && y < bore.y + Math.max(6, (bore.ceil ?? 0) + .2);
}

function plants(tile, solidOnly, visit) {
  const { field, ox, oz, mapped } = tile;
  for (let k = 0; k < field.length; k += 2) {
    const mask = field[k + 1];
    if (!mask || (solidOnly && !(mask & (mask >>> 1) & 85))) continue;
    const a = ox + (k / 2 % GRID) * ZONE, b = oz + Math.floor(k / (GRID * 2)) * ZONE;
    for (let s = 0; s < 4; s++) {
      const kind = mask >>> (s * 2) & 3;
      if (!kind || (solidOnly && kind !== 3)) continue;
      const u = a + (s & 1) * STEP, v = b + (s >>> 1) * STEP;
      const h = hash2(u / STEP, v / STEP);
      // The stems occupy the same 2 m mask cells tested by the bake.
      const x = u + (h & 3) * 2 + 1, z = v + ((h >>> 2) & 3) * 2 + 1;
      if (!visit(x, z, h, field[k], kind, 0)) field[k + 1] &= ~(3 << (s * 2));
    }
  }
  for (let k = 0; k < mapped.length; k += 3) {
    const x = mapped[k], z = mapped[k + 1];
    if (Number.isFinite(x) && !visit(x, z, hash2(x * 10, z * 10), 9, 3, mapped[k + 2] + 1)) mapped[k] = NaN;
  }
}

function species(h, zone, kind, mapped) {
  const habitat = (zone >>> 4) & 3;
  if (kind === 1) return h & 16 ? 9 : 10;
  if (mapped) return mapped === 2 ? 5 : 8;
  return (habitat === 1 ? WOOD : habitat === 2 ? PINE : PARK)[h >>> 29];
}
const stature = (h, zone, kind) => (kind === 1 ? 1.7 : 4 + .68 * (zone & 15)) * (.84 + (h >>> 23 & 63) * .005);

// The existing PlantPool handles distance fades, depth passes, cast shadows
// and per-leaf animation. Keep one bounded pool per species, never per tile.
function makeNative(ctx, flora) {
  const group = new THREE.Group();
  group.name = 'expansion:near-vegetation';
  // The trees beside the road also show in the car's mirrors.
  if (ctx.quality.mirror) group.addEventListener('childadded', e => { if (!e.child.name.endsWith(':s')) e.child.layers.enable(MIRROR_LAYER); }); // ':s' only casts shadows
  ctx.scene.add(group);
  const end = Math.min(flora.MID, ctx.quality.phone ? 38 : ctx.quality.name === 'ultra' ? 140 : ctx.quality.name === 'high' ? 110 : 69);
  const card = flora.imp.mat, material = card.clone();
  const threshold = { value: end };
  material.onBeforeCompile = (shader, renderer) => {
    card.onBeforeCompile(shader, renderer);
    shader.uniforms.uIn = threshold;
  };
  material.customProgramCacheKey = () => card.customProgramCacheKey() + '-district';
  const pools = ALL.map(name => {
    if (!flora.pools[name] || flora.atlas.row[name] === undefined) name = 'oak_d';
    const src = flora.pools[name], row = flora.atlas.row[name], size = flora.atlas.rows[row];
    // These are the game's existing levels. The last one hands over to our
    // relit atlas sooner in woods, where the crown behind it is often hidden.
    const lods = [];
    for (const l of src.lods) {
      const last = l === src.lods.at(-1) || l.max >= end;
      lods.push({ ...l, max: last ? end : l.max, cap: CAP, solo: 1, next: last });
      if (last) break;
    }
    const shadows = src.casts.length ? [{ ...src.casts.at(-1), max: Math.min(ctx.quality.phone ? 54 : 95, end), cap: CAP }] : [];
    const pool = new PlantPool('district-' + name, lods, src.mt, { shadows });
    pool.n = CAP;
    pool.mats = new Float32Array(CAP * 16);
    pool.aux = new Float32Array(CAP * 4);
    pool.cells = new Float32Array(0);
    pool.list = [];
    pool.build(group);
    // On phones the shapes of the centre are already on the card only, and nobody can measure them there.
    group.traverse(o => { const g = o.geometry, p = g?.attributes.position; if (p && !g.boundingSphere && (p.isGLBufferAttribute || !p.array.length)) g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, size.h/2, 0), Math.hypot(size.h, size.w)/2); });
    pool.used = 0;
    pool.row = row;
    pool.size = size;
    return pool;
  });
  const radius = end + 10;
  function refresh(active, x, z) {
    for (const p of pools) p.list.length = 0;
    for (const tile of active.values()) {
      if (x + radius < tile.ox || x - radius > tile.ox + TILE || z + radius < tile.oz || z - radius > tile.oz + TILE) continue;
      const { pos, id } = tile;
      for (let i = 0; i < id.length; i++) {
        const k = i * 4, dx = pos[k] - x, dz = pos[k + 2] - z;
        if (dx * dx + dz * dz > radius * radius) continue;
        pools[id[i]].list.push({ tile, i, d: dx * dx + dz * dz, key: Math.floor(pos[k] / CELL) * 65536 + Math.floor(pos[k + 2] / CELL) });
      }
    }
    for (const p of pools) {
      // Too many of one kind: the farthest ones stay behind, never those ahead.
      const L = p.list;
      if (L.length > CAP) { L.sort((a, b) => a.d - b.d); L.length = CAP; }
      // The pool passes over whole cells by their distance. With a single cell
      // around the camera it left out every level that begins farther away.
      L.sort((a, b) => a.key - b.key);
      const cells = [], m = p.mats;
      let last = NaN;
      for (let j = 0; j < L.length; j++) {
        const { tile: { pos, dat, aux }, i, key } = L[j], k = i * 4, t = j * 16;
        const sx = dat[k + 1] / p.size.w, a = dat[k + 3];
        m[t] = Math.cos(a) * sx; m[t + 2] = -Math.sin(a) * sx;
        m[t + 5] = pos[k + 3] / p.size.h;
        m[t + 8] = -m[t + 2]; m[t + 10] = m[t];
        m[t + 12] = pos[k]; m[t + 13] = pos[k + 1]; m[t + 14] = pos[k + 2]; m[t + 15] = 1;
        p.aux[j * 4] = dat[k + 2]; p.aux[j * 4 + 1] = aux[i]; p.aux[j * 4 + 3] = a / 6.283;
        if (key !== last) { last = key; cells.push((Math.floor(pos[k] / CELL) + .5) * CELL, (Math.floor(pos[k + 2] / CELL) + .5) * CELL, j, j); }
        cells[cells.length - 1] = j + 1;
      }
      p.used = L.length;
      p.cells = Float32Array.from(cells);
      L.length = 0;
      p.fill();
    }
  }
  function dispose() {
    group.removeFromParent();
    material.dispose();
    for (const p of pools) for (const m of p.meshes) {
      m.im?.dispose(); m.pre?.dispose(); m.g.dispose();
    }
  }
  return { material, pools, refresh, dispose };
}

function cards(promoted, data) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1,0,0, 1,0,0, 1,1,0, -1,1,0],3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1, 0,0,1],3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0,0, 1,0, 1,1, 0,1],2));
  g.setIndex([0,1,2, 0,2,3]);
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(data.pos,4));
  g.setAttribute('iDat', new THREE.InstancedBufferAttribute(data.dat,4));
  g.setAttribute('iAut', new THREE.InstancedBufferAttribute(data.aux,1));
  g.instanceCount = data.id.length;
  // The actual positions live in iPos. The template quad alone is at 0,0,0.
  g.boundingBox = new THREE.Box3().setFromBufferAttribute(g.attributes.iPos).expandByScalar(28);
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  const m = new THREE.Mesh(g, promoted.material);
  m.receiveShadow = true;
  return m;
}

// A cheap 3D stand-in for isolated renders where props were intentionally
// excluded. Desktop play uses the original layered leaf and bark shaders.
function standIn() {
  const pos = [], color = [], idx = [];
  function body(segments, rings, col) {
    for (let k = 0; k < rings.length; k++) {
      const [x,y,z,r] = rings[k], first = pos.length/3;
      for (let i=0;i<segments;i++) {
        const a = i * 2 * Math.PI / segments;
        pos.push(x + r * Math.cos(a), y, z + r * Math.sin(a));
        color.push(...col.map(t => t * (.66 + .11*k)));
        const j = first+i, l = first+(i+1)%segments;
        if (k) idx.push(j-segments, j, l, j-segments, l, l-segments);
      }
    }
  }
  body(5, [[0,-.08,0,.026],[0,.66,0,.012]], [.24,.165,.105]);
  body(8, [[0,.22,0,.01],[0,.42,0,.35],[.046,.65,0,.42],[.048,.86,.04,.32],[.02,1,.05,.01]], [.127,.212,.064]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  geometry.setIndex(idx); geometry.computeVertexNormals();
  return { geometry, material: new THREE.MeshStandardMaterial({ vertexColors:true, roughness:1 }) };
}

// A camera-local ring keeps the cost of the verge independent of the region's
// area. Each clump has several bent blades lit from its base towards the tip.
// They are decoration only. No tree list or vehicle collision shape is changed.
function vergeGrass(ctx, api, field, green, paved) {
  const pos = [], col = [], norm = [];
  for (let k=0;k<19;k++) {
    const h = hash2(k+17,21), a = (h&255) * .02454;
    const dx = Math.cos(a), dz = Math.sin(a), r = .04+.49*((h>>>8)&255)/255;
    const x = r*dx, z = r*dz, w = .018 + .022*((h>>>16)&63)/63;
    const length = .45 + .65*(h>>>22)/1024, sway = .07 + .46*r;
    pos.push(x-w*dz,-.14,z+w*dx, x+w*dz,-.14,z-w*dx, x+sway*dx,length,z+sway*dz);
    norm.push(dx*.38,.92,dz*.38, dx*.38,.92,dz*.38, dx*.57,.82,dz*.57);
    const variation = .85 + .31*((h>>>6)&63)/63;
    col.push(.16,.18,.11, .26,.29,.2, variation,.98*variation,.8*variation);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));
  const mat = new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.96});
  mat.onBeforeCompile = s => {
    sunThrough(ctx, s, '.38*smoothstep(.02,.28,vColor.g)', '0.', '1., 1.04, .68');
    // The tips nod in the same wind as the trees. The feet stay where they are.
    s.uniforms.uWind = U.uWind;
    s.vertexShader = 'uniform vec4 uWind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    {
      mat3 im = mat3(instanceMatrix); vec2 o = instanceMatrix[3].xz; float h = max(0., position.y);
      float ph = dot(o, vec2(.21,.17)) + 2.*fract(sin(dot(o, vec2(12.9898,78.233)))*437.585);
      vec2 d = uWind.xy*(.45+.55*sin(uWind.w*1.7+ph)) + vec2(-uWind.y,uWind.x)*.35*sin(uWind.w*2.9+ph*1.7+position.x*5.);
      transformed.xz += (vec3(d.x,0.,d.y)*im).xz * (uWind.z*.38*h*h*length(im[1]) / max(dot(im[0],im[0]),1e-4));
    }`);
  };
  mat.customProgramCacheKey = () => 'expansion-verge';
  const medium = ctx.quality.name === 'medium', capacity = medium ? 2600 : 5200, radius = medium ? 58 : 84, step = 1.22, BLOCK = 8;
  // What grows where never changes, so each block of cells is worked out once.
  const blocks = new Map(), span = step*BLOCK;
  function block(a,b) {
    const key = a*65536+b, old = blocks.get(key);
    if (old) return old;
    const rows = [];
    for (let j=b*BLOCK;j<(b+1)*BLOCK;j++) for (let i=a*BLOCK;i<(a+1)*BLOCK;i++) clump(i,j,rows);
    blocks.set(key,rows);
    return rows;
  }
  const mesh = new THREE.InstancedMesh(geo,mat,capacity);
  mesh.name = 'expansion:verge';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.visible = false;
  ctx.scene.add(mesh);
  const tint = new THREE.Color();
  let lastX = Infinity, lastZ = Infinity;
  function clump(i,j,rows) {
    const h = hash2(i,j);
    const x = (i+.05+.9*(h&255)/255)*step, z = (j+.05+.9*((h>>>8)&255)/255)*step;
    if (api.weight(x,z)<=0) return;
    const road = api.road(x,z);
    if (!road || road.layer || api.road.deck?.(x,z)) return;
    const verge = road.d - road.w*.5;
    if (verge<2.1 || verge>7.5 || api.road.patched?.(x,z)<1.9 || api.observed?.hard(x,z)) return;
    const hard = paved(x,z);
    if (hard>.38) return;
    const value = field(Math.floor(x/STEP),Math.floor(z/STEP));
    const turf = (value&3)/3, wild = ((value>>>4)&3)/3, rock = ((value>>>2)&3)/3;
    const plant = green(x,z);
    const growth = clamp(.19+.58*plant+.65*wild-.66*hard-.44*rock,.06,1);
    if ((h>>>24)>255*growth) return;
    const y = api.shaped ? api.shaped(x,z,road) : api.height(x,z);
    if (!Number.isFinite(y) || y<.15 || inTunnel(api,x,z,y)) return;
    const v = ((h>>>16)&255)/255;
    const length = (.21+.37*wild+.1*growth-.13*turf)*(.65+.85*v);
    const width = (.44+.72*growth)*(.7+.4*v);
    const warm = clamp(.8-.69*plant+.3*v-.39*turf,0,1);
    rows.push(x,y,z,v*12.566,width,length,.106+.39*warm,.2+.134*warm,.045+.06*warm);
  }
  function refresh(camX,camZ) {
    if (Math.abs(camX-lastX)+Math.abs(camZ-lastZ)<3) return;
    lastX=camX; lastZ=camZ;
    const central = api.gap && api.gap(camX,camZ)===0 && api.gap(camX-radius,camZ-radius)===0 && api.gap(camX+radius,camZ+radius)===0;
    let count = 0;
    if (blocks.size>1400) blocks.clear();
    if (!central) {
      // Nearest blocks first: if there is too much grass, the far edge thins out.
      const near = [];
      for (let b=Math.floor((camZ-radius)/span);b*span<camZ+radius;b++) for (let a=Math.floor((camX-radius)/span);a*span<camX+radius;a++) {
        const d = Math.hypot((a+.5)*span-camX,(b+.5)*span-camZ);
        if (d<radius+span*.71) near.push([d,a,b]);
      }
      near.sort((p,q)=>p[0]-q[0]);
      if (!mesh.instanceColor) mesh.setColorAt(0,tint);
      const M = mesh.instanceMatrix.array, C = mesh.instanceColor.array;
      // Nine numbers a tuft in one long row: no list per tuft, no matrix object.
      for (let n=0;n<near.length && count<capacity;n++) {
        const rows = block(near[n][1],near[n][2]);
        for (let k=0;k<rows.length && count<capacity;k+=9) {
          const x=rows[k], z=rows[k+2], d2=(x-camX)**2+(z-camZ)**2;
          if (d2>radius*radius) continue;
          const turn=rows[k+3], width=rows[k+4], c=Math.cos(turn), s=Math.sin(turn), o=count*16, q=count*3;
          M[o]=c*width; M[o+1]=0; M[o+2]=-s*width; M[o+3]=0;
          M[o+4]=0; M[o+5]=rows[k+5]*clamp((radius-Math.sqrt(d2))/(radius*.4),0,1); M[o+6]=0; M[o+7]=0;
          M[o+8]=s*width; M[o+9]=0; M[o+10]=c*width; M[o+11]=0;
          M[o+12]=x; M[o+13]=rows[k+1]-.025; M[o+14]=z; M[o+15]=1;
          C[q]=rows[k+6]; C[q+1]=rows[k+7]; C[q+2]=rows[k+8];
          count++;
        }
      }
    }
    mesh.count = count; mesh.visible = count>0;
    if (count) {
      // Only the part in use goes to the card.
      mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0,count*16); mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.clearUpdateRanges(); mesh.instanceColor.addUpdateRange(0,count*3); mesh.instanceColor.needsUpdate = true;
    }
  }
  return { refresh, dispose() { mesh.removeFromParent(); mesh.dispose(); mat.dispose(); geo.dispose(); } };
}

export function createFlora(ctx, tiles, api) {
  const grid = new Map(), hub = once(ctx, 'flora', () => ({ active: new Map(), dirty: true, native: null, basic: null })), { active } = hub;
  let blades;
  let px = Infinity, pz = Infinity, fx = 0, fz = 0, half = 0;
  let solids = 0;

  function register(x,z,h,zone,kind) {
    if (api.weight(x,z) <= 0 || api.observed?.cleared(x,z) || api.observed?.blocked(x,z,.7)) return false;
    const road = api.road(x,z);
    if (road && (road.d < .5*road.w + 1.4 || api.road.patched?.(x,z) < 1)) return false;
    const y = api.height(x,z);
    if (!Number.isFinite(y) || y < .05 || inTunnel(api,x,z,y)) return false;
    api.tree(x, z, clamp(stature(h,zone,kind)*.023, .16, .37), y-1, y+5);
    solids++;
    return true;
  }
  for (const [key, pack] of Object.entries(tiles)) {
    const [i,j] = key.split(',').map(Number);
    const raw = atob(pack[0]);
    const field = new Uint8Array(raw.length);
    for (let k=0;k<raw.length;k++) field[k] = raw.charCodeAt(k);
    // Four bits per 8 m cell, with neighbours addressed across tile edges.
    const extra = pack[2] ? atob(pack[2]) : '';
    const hard = new Uint8Array(extra.length);
    for (let k=0;k<extra.length;k++) hard[k] = extra.charCodeAt(k);
    const encoded = pack[3] ? atob(pack[3]) : '';
    const detail = new Uint8Array(encoded.length);
    for (let k=0;k<encoded.length;k++) detail[k] = encoded.charCodeAt(k);
    const tile = { ox:i*TILE, oz:j*TILE, field, hard, detail, mapped:pack[1].slice() };
    grid.set(keyOf(i,j),tile);
    plants(tile,true,register);
  }

  function cell(x,z) {
    const i = Math.floor(x/GRID), j = Math.floor(z/GRID);
    const tile = grid.get(keyOf(i,j));
    if (!tile) return 0;
    return (tile.field[((z-j*GRID)*GRID+(x-i*GRID))*2]>>>6) / 3;
  }
  function green(x,z) {
    const a = x/ZONE-.5, b = z/ZONE-.5, i = Math.floor(a), j = Math.floor(b);
    const s = a-i, t = b-j;
    return (cell(i,j)*(1-s)+cell(i+1,j)*s)*(1-t)+(cell(i,j+1)*(1-s)+cell(i+1,j+1)*s)*t;
  }

  function hardCell(x,z) {
    const n = TILE/STEP;
    const i = Math.floor(x/n), j = Math.floor(z/n);
    const field = grid.get(keyOf(i,j))?.hard;
    if (!field?.length) return 0;
    const idx = (z-j*n)*n+(x-i*n);
    return ((field[idx>>>1] >>> ((idx & 1)*4)) & 15)/15;
  }
  function paved(x,z) {
    const u = x/STEP-.5, v = z/STEP-.5, i = Math.floor(u), j = Math.floor(v);
    const s = u-i, t = v-j;
    return (hardCell(i,j)*(1-s)+hardCell(i+1,j)*s)*(1-t)+(hardCell(i,j+1)*(1-s)+hardCell(i+1,j+1)*s)*t;
  }

  // One byte of four independent, two-bit land classes per 8 m cell.
  // Interpolate the classes across tile seams before shading the terrain.
  function detailCell(x,z) {
    const n = TILE/STEP;
    const i = Math.floor(x/n), j = Math.floor(z/n);
    return grid.get(keyOf(i,j))?.detail[(z-j*n)*n+x-i*n] ?? 0;
  }
  function terrainCover(x,z,target,index) {
    const u=x/STEP-.5, v=z/STEP-.5, i=Math.floor(u), j=Math.floor(v);
    const s=u-i, t=v-j;
    const a=detailCell(i,j), b=detailCell(i+1,j), c=detailCell(i,j+1), d=detailCell(i+1,j+1);
    for (let bit=0;bit<8;bit+=2) {
      const row0=(a>>>bit&3)*(1-s)+(b>>>bit&3)*s;
      const row1=(c>>>bit&3)*(1-s)+(d>>>bit&3)*s;
      target[index++]=Math.round(85*((1-t)*row0+t*row1));
    }
  }
  api.terrainCover = terrainCover;

  function build(i,j,near) {
    const key = keyOf(i,j), tile = grid.get(key);
    if (!tile) return null;
    const flora = ctx.mods?.props?.flora;
    if (!hub.native && flora?.atlas && flora.imp?.mat && ctx.scene) hub.native = makeNative(ctx,flora);
    const pos = [], dat = [], aux = [], id = [];
    function place(x,z,h,zone,kind,mapped,seen) {
      if (!seen && (api.observed?.cleared(x,z) || api.observed?.blocked(x,z,.7))) return true;
      // Only roadside candidates and OSM trees become solids. Their eligibility
      // was fixed once in register(), independent of camera or quality.
      if (kind !== 3 && api.weight(x,z) <= 0) return true;
      const road = api.road(x,z);
      if (road && (road.d < .5*road.w + (seen ? .15 : 1.4) || api.road.patched?.(x,z) < (seen ? .15 : 1))) return true;
      const y = api.shaped ? api.shaped(x,z,road) : api.height(x,z);
      if (!Number.isFinite(y) || y<.05 || inTunnel(api,x,z,y)) return true;
      const n = seen?.species ?? species(h,zone,kind,mapped), p = hub.native?.pools[n];
      const size = seen?.h ?? stature(h,zone,kind), scale = p ? seen ? size/p.size.h : clamp(size/p.size.h,.53,1.58) : size;
      const width = seen?.w ? p ? seen.w/p.size.w : seen.w : scale * (.84 + ((h>>>16)&63)*.0046);
      const turn = ((h>>>6)&1023) * .00613592315;
      const cls = detailCell(Math.floor(x/STEP), Math.floor(z/STEP));
      const lush = (cls & 3), wild = (cls>>>4)&3;
      const base = COLORS[n] + (((h>>>12)&15)-8)*0x010101 + lush*0x010300 - wild*0x020103;
      // The sun-dried green of this coast is lighter and warmer than the park
      // trees of the centre. Fade in over 150 m so no edge shows.
      const dry = n < 13 ? clamp((api.gap ? api.gap(x,z) : 150)/150,0,1) : 0;
      const tone = [(base>>16)*(1+.33*dry), (base>>8&255)*(1+.3*dry), (base&255)*(1-.04*dry)];
      // A crown noted as turned goes from olive over orange to red-brown.
      const turned = clamp((seen?.autumn ?? 0)*1.6-.08,0,1)*(n < 13 ? 1 : 0), red = (h>>>7&31)/31;
      if (turned) [230-20*red, 142-44*red, 66].forEach((v,k) => { tone[k] += (v-tone[k])*turned; });
      // Late summer on dry ground: crowns go from green to a dusty olive yellow.
      const sere = clamp(seen?.dry ?? 0,0,1)*(n < 14 ? 1 : 0)*(.8+.2*red);
      if (sere) [212+18*red, 200-8*red, 100].forEach((v,k) => { tone[k] += (v-tone[k])*sere; });
      const color = tone.reduce((sum,v) => sum*256+Math.min(255,Math.round(v)), 0);
      pos.push(x, y-.1, z, p ? p.size.h * scale : size);
      dat.push(p?.row ?? 0, p ? p.size.w * width : width, color, turn);
      aux.push(seen?.autumn ?? (n<4 ? ((h>>>20)&31)/425 : 0));
      id.push(n);
      return true;
    }
    plants(tile, false, place);
    for (const p of api.observed?.plants(i+','+j) ?? []) place(p.x,p.z,hash2(Math.round(p.x*10),Math.round(p.z*10)),9,3,0,p);
    if (!id.length) return null;
    const group = new THREE.Group();
    group.name = 'expansion:vegetation';
    let mesh;
    if (hub.native) {
      const data = { ox: tile.ox, oz: tile.oz, pos: Float32Array.from(pos), dat: Float32Array.from(dat), aux: Float32Array.from(aux), id: Uint8Array.from(id) };
      mesh = cards(hub.native, data);
      active.set(key,data);
      hub.dirty = true;
      mesh.geometry.addEventListener('dispose', () => {
        if (active.get(key) === data) { active.delete(key); hub.dirty = true; }
      });
    } else {
      hub.basic ??= standIn();
      mesh = new THREE.InstancedMesh(hub.basic.geometry.clone(), hub.basic.material, id.length);
      const mat = new THREE.Matrix4(), scale = new THREE.Vector3(), tone = new THREE.Color();
      for (let n=0;n<id.length;n++) {
        const k = n*4;
        mat.makeRotationY(dat[k+3]).scale(scale.set(dat[k+1],pos[k+3],dat[k+1]));
        mat.setPosition(pos[k],pos[k+1],pos[k+2]);
        mesh.setMatrixAt(n,mat);
        mesh.setColorAt(n,tone.setHex(dat[k+2]).multiplyScalar(3.1));
      }
      mesh.castShadow = !!near; mesh.receiveShadow = true;
    }
    mesh.name = 'expansion:trees';
    mesh.geometry.userData.tile = true;
    group.add(mesh);
    return group;
  }

  function update(x,z) {
    if (!hub.native) return;
    if (!hub.dirty && Math.abs(px-x)+Math.abs(pz-z)<3 && view.fx*fx+view.fz*fz>.99 && Math.abs(half-view.half)<.05) return;
    hub.dirty = false; px = x; pz = z; fx = view.fx; fz = view.fz; half = view.half;
    hub.native.refresh(active, x,z);
    if (!ctx.quality.phone && ctx.quality.name!=='low') {
      blades ??= vergeGrass(ctx,api,detailCell,green,paved);
      blades.refresh(x,z);
    }
  }
  function dispose() {
    hub.native?.dispose();
    blades?.dispose();
    if (api.terrainCover===terrainCover) delete api.terrainCover;
    hub.basic?.geometry.dispose(); hub.basic?.material.dispose();
    active.clear(); grid.clear();
  }
  return { build, green, paved, terrainCover, update, dispose, solids };
}
