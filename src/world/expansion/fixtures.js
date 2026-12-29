// Incidental streetscape only. Layout follows the road chainage and housing
// density, with a second check against nearby lanes, walls and planting.
import * as THREE from 'three';
import { once } from './share.js';
import { weathered } from './roads.js';

const colours = ['888f90', '4a5558', '697271', 'b4bab6', '334246', 'cdccc1', 'eae8db', '272d30', 'c7422b']
  .map(hex => new THREE.Color('#' + hex).toArray());
const STEEL = 0, BASE = 1, HOUSING = 2, CAP = 3, DARK = 4;
const STONE = 5, WHITE = 6, BLACK = 7, RED = 8;

function unobstructed(solids, scratch, x, y, z, height) {
  if (!solids) return true;
  for (const q of solids.query(x, z, 2.4, y - .3, y + height, scratch)) {
    if (q.t === 1) {
      if (Math.hypot(q.x - x, q.z - z) < q.r + 1.65) return false;
    } else {
      const dx = q.bx - q.ax, dz = q.bz - q.az;
      const t = Math.max(0, Math.min(1, ((x - q.ax) * dx + (z - q.az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(q.ax + t * dx - x, q.az + t * dz - z) < 1.3) return false;
    }
  }
  return true;
}

function layout(tiles, api, solids) {
  const anchors = new Map(), near = new Map(), scratch = [];
  const key = (i, j) => i * 4096 + j;
  const occupied = (x, z, distance) => {
    const i = Math.floor(x / 20), j = Math.floor(z / 20);
    for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) {
      const bin = near.get(key(u, v));
      if (bin) for (const item of bin) {
        if ((item.x - x) ** 2 + (item.z - z) ** 2 < distance ** 2) return true;
      }
    }
    return false;
  };
  let lights = 0, markers = 0;
  for (const id in tiles) for (const road of tiles[id]) {
    const [w, layer, , , cls, , path, way, , , phase] = road;
    if (layer || cls === 'service' || cls === 'living_street' || cls === 'pedestrian') continue;
    const express = cls === 'motorway' || cls === 'trunk' || cls.endsWith('_link');
    const small = cls === 'residential' || cls === 'unclassified';
    const spacing = express ? 42 : small ? 31 : 35;
    const choice = (way & 1) ? 1 : -1;
    const offset = (way % 17) + 8;
    let at = phase, index = Math.ceil((phase - offset) / spacing);
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1], b = path[k];
      const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (length < .001) continue;
      const dx = (b[0] - a[0]) / length, dz = (b[2] - a[2]) / length;
      while (offset + index * spacing < at + length) {
        const d = offset + index++ * spacing - at;
        if (a[3] + (b[3] - a[3]) * d / length < 7) continue; // driveway or junction
        const cx = a[0] + dx * d, cz = a[2] + dz * d, cy = a[1] + (b[1] - a[1]) * d / length;
        if (api.gap(cx, cz) < 13 || api.distance(cx, cz) < 8 || api.observed?.covered(cx, cz)) continue;
        const density = api.housing(cx, cz);
        const marker = express || density < 1.5;
        if (marker && small) continue;
        const height = marker ? .96 : small ? 6.25 : w > 7 ? 9.5 : 8.15;
        const side = w > 7 && (index & 1) ? -choice : choice;
        const setback = w / 2 + (marker ? .91 : 1.02);
        for (const s of [side, -side]) {
          const x = cx + dz * s * setback, z = cz - dx * s * setback;
          const hit = api.road(x, z);
          if (!hit || hit.layer || hit.way !== way || hit.d - hit.w / 2 < .76 ||
              Math.abs(hit.y - cy) > .6 || api.coast(x, z) < .7) continue;
          if (occupied(x, z, marker ? 6.8 : 17)) continue;
          if (!unobstructed(solids, scratch, x, hit.y, z, height)) continue;
          const entry = { x, z, y: hit.y, nx: -dz * s, nz: dx * s, height, marker };
          const tile = Math.floor(x / 384) + ',' + Math.floor(z / 384);
          const cell = key(Math.floor(x / 20), Math.floor(z / 20));
          if (!anchors.has(tile)) anchors.set(tile, []);
          if (!near.has(cell)) near.set(cell, []);
          anchors.get(tile).push(entry);
          near.get(cell).push(entry);
          if (marker) markers++; else { lights++; break; }
        }
      }
      at += length;
    }
  }
  return { anchors, lights, markers };
}

function batch() {
  const position = [], colour = [], emit = [], index = [];
  function quad(a, b, c, d, tint, lamp = 0) {
    const k = position.length / 3;
    for (const p of [a, b, c, d]) {
      position.push(...p);
      colour.push(...colours[tint]);
      emit.push(lamp);
    }
    index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  function geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    g.setAttribute('aLamp', new THREE.Float32BufferAttribute(emit, 1));
    g.setIndex(index);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.userData.tile = true;
    return g;
  }
  return { quad, geometry };
}

function fixture({ x, y, z, nx, nz, height, marker }, { quad }, low) {
  // Local positive U points from the kerb towards the centre of the road.
  const point = (u, v, h) => [x + nx * u - nz * v, y + h, z + nz * u + nx * v];
  function block(u, h, depth, width, tall, tint) {
    const lo = u - depth * .5, hi = u + depth * .5, side = width * .5;
    const a = point(lo, -side, h), b = point(hi, -side, h), c = point(hi, side, h), d = point(lo, side, h);
    const e = point(lo, -side, h + tall), f = point(hi, -side, h + tall);
    const g = point(hi, side, h + tall), i = point(lo, side, h + tall);
    quad(a, b, f, e, tint); quad(b, c, g, f, tint);
    quad(c, d, i, g, tint); quad(d, a, e, i, tint);
    quad(e, f, g, i, tint);
    quad(a, b, c, d, tint);
  }
  if (marker) {
    block(0, -.26, .12, .09, 1, WHITE);
    block(0, .74, .122, .092, .19, BLACK);
    block(0, .93, .12, .09, .07, WHITE);
    for (const side of [-.047, .047]) {
      const red = side < 0;
      quad(point(-.041, side, .773), point(.041, side, .773), point(.041, side, .895),
        point(-.041, side, .895), red ? RED : WHITE, .08);
    }
    return;
  }
  const h = height;
  const ring = (u, y, r, angle) => {
    const count = low ? 4 : 7, s = Math.sin(angle), c = Math.cos(angle), points = [];
    for (let j = 0; j < count; j++) {
      const a = j * 2 * Math.PI / count, p = r * Math.cos(a);
      points.push(point(u + c * p, r * Math.sin(a), y - s * p));
    }
    return points;
  };
  const join = (a, b, tint) => {
    for (let j = 0; j < a.length; j++) {
      const k = (j + 1) % a.length;
      quad(a[j], a[k], b[k], b[j], tint);
    }
  };
  const arm = h > 8 ? 2.16 : 1.35;
  block(0, -.34, .41, .41, .53, STONE);
  join(ring(0, .15, .137, 0), ring(0, .81, .109, 0), BASE);
  const a = ring(0, h - .66, .067, 0), b = ring(.21, h - .23, .064, .99);
  const c = ring(.62, h - .072, .057, 1.41), d = ring(arm, h, .046, 1.54);
  join(ring(0, .8, .104, 0), a, STEEL);
  join(a, b, STEEL); join(b, c, STEEL); join(c, d, STEEL);
  if (!low) {
    block(.119, .34, .035, .126, .26, DARK);
    block(.135, .37, .014, .112, .21, HOUSING);
  }
  block(arm + .33, h - .093, .83, .325, .145, HOUSING);
  block(arm + .37, h + .05, .61, .258, .047, CAP);
  quad(point(arm + .043, -.124, h - .098), point(arm + .68, -.124, h - .098),
       point(arm + .68, .124, h - .098), point(arm + .043, .124, h - .098), WHITE, 1);
}

// Where the light of a lamp comes out, on the glowing pane under its head, and which way its arm points.
function light({ x, y, z, nx, nz, height }) {
  const u = (height > 8 ? 2.16 : 1.35) + .36;
  return { x: x + nx * u, y: y + height - .1, z: z + nz * u, ground: y, dx: nx, dz: nz };
}

export function createFixtures(ctx, roadTiles, api, solids) {
  const { anchors, lights, markers } = layout(roadTiles, api, solids);
  const mat = once(ctx, 'fixtures', () => {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .63, metalness: .16, side: THREE.DoubleSide });
    mat.name = 'Regional street lamps and delineators';
    mat.onBeforeCompile = shader => {
      shader.uniforms.streetNight = ctx.shared.uNight;
      shader.vertexShader = 'attribute float aLamp; varying float vLamp;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n vLamp = aLamp;');
      shader.fragmentShader = 'uniform float streetNight; varying float vLamp;\n' + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += streetNight * vLamp * diffuseColor.rgb * vec3(7.5, 6.05, 4.25);');
      weathered(shader, ctx, .18, .36, .16);
    };
    return mat;
  });
  function build(i, j, near) {
    const fixtures = anchors.get(i + ',' + j);
    if (!near || !fixtures?.length) return null;
    const buf = batch();
    for (const item of fixtures) fixture(item, buf, ctx.quality.phone);
    const mesh = new THREE.Mesh(buf.geometry(), mat);
    mesh.name = 'Regional fixtures';
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    mesh.castShadow = !ctx.quality.phone;
    return mesh;
  }
  // For env/lamps.js, which lights the road below them.
  function* lamps() {
    for (const list of anchors.values()) for (const item of list) if (!item.marker) yield light(item);
  }
  return { lights, markers, build, lamps, only(own) { for (const k of anchors.keys()) if (k !== own) anchors.delete(k); }, dispose() { anchors.clear(); mat.dispose(); } };
}
