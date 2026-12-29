import * as THREE from 'three';
import { once, picture } from './share.js';
import { clamp } from './surface.js';
import { LEAN, detailed } from './roads.js';

export function createTerrain(ctx, api) {
  const size = api.meta.tile, m = ctx.city.meta;
  const mat = once(ctx, 'terrain', () => {
  const mat = new THREE.MeshStandardMaterial({ roughness: .96, side: THREE.DoubleSide });
  mat.name = 'Padine Kvarnera';
  // Continuous world coordinates keep the surface stitched as tiles change
  // resolution. The optional district attributes are inferred coverage weights.
  const texture = name => ({ value: picture(ctx, name) });
  const groundTextures = {
    turf: texture('grass'), grit: texture('gravel'), stone: texture('rock'),
    slab: texture('concrete'), pathStones: texture('pavers'), yardTar: texture('asphalt'),
    rainLevel: ctx.shared.uWet,
  };
  // The relief of the same scans. Four of them serve all covers: a material
  // may read 16 pictures, and sky, lamps and shadows take five.
  const rich = detailed(ctx), relief = name => ({ value: ctx.textures.tex(name+'_nor.jpg') });
  if (rich) Object.assign(groundTextures, {
    turfRelief: relief('grass'), gritRelief: relief('gravel'), stoneRelief: relief('rock'), pathRelief: relief('pavers'),
  });
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, groundTextures);
    shader.vertexShader = 'attribute vec3 zone; attribute vec4 surfaceClass; varying vec3 vZone, vGround, vRise; varying vec4 vCover;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vZone = zone; vGround = position; vRise = normal; vCover = surfaceClass;');
    shader.fragmentShader = (rich ? 'uniform sampler2D turfRelief, gritRelief, stoneRelief, pathRelief;' + LEAN : '') + 'uniform sampler2D turf, grit, stone, slab, pathStones, yardTar; uniform float rainLevel; varying vec3 vZone, vGround, vRise; varying vec4 vCover;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', `
        vec2 st = vGround.xz;
        // Mostly the smooth slope: single triangles would show as a diamond pattern.
        vec3 flatFace = normalize(cross(dFdx(vGround),dFdy(vGround)));
        vec3 faceSlope = abs(normalize(mix(flatFace*sign(dot(flatFace,vRise)+1e-5),normalize(vRise),.86)));
        float steepness = 1.-faceSlope.y;
        float grassCare = vCover.r;
        float wildCover = vCover.b;
        float industry = smoothstep(.18,.83,vCover.a);
        float nearEdge = smoothstep(.07,.82,vZone.r);
        float detailRange = 1.-smoothstep(70.,170.,distance(cameraPosition,vGround));

        // Independent, rotated texture scales break up repetition. Use the
        // existing photographic textures for both fine grains and broad wear.
        vec3 gritRGB = texture2D(grit,st * .39).rgb;
        vec3 turfRGB = texture2D(turf,mat2(.236,.131,-.131,.236)*st).rgb;
        float broad = texture2D(grit,mat2(.015,.008,-.008,.015)*st).g;
        float spots = texture2D(turf,mat2(.035,.076,-.076,.035)*st).r;
        float grain = clamp(.54*(gritRGB.r-.37)+.57*(spots-.32)+.41*(broad-.24),-.38,.45);
        float hard = smoothstep(.14,.72,vZone.b + grain*.72 + industry*.08);
        float openSoil = smoothstep(.02,.57,1.-vZone.g + grain*.9-.24);
        float blades = smoothstep(.08,.58,vZone.g + .29*grassCare + .18*wildCover + grain*.82 - .29*nearEdge);
        vec3 topsoil = mix(gritRGB * vec3(.38,.41,.38), gritRGB * vec3(.66,.62,.56), openSoil);
        // Meadows here are yellow-green in September. The centre's cooler lawn
        // colour fades out over 150 m so no edge shows where the two meet.
        float away = smoothstep(0.,150.,length(max(abs(st-vec2(0.,-28.))-vec2(1370.,804.),0.)));
        vec3 grassTint = mix(mix(vec3(.67,.74,.56),vec3(.68,.76,.46),away),mix(vec3(.29,.64,.56),vec3(.43,.74,.31),away),clamp(grassCare+.48*vZone.g,0.,1.));
        vec3 leaves = turfRGB*grassTint*mix(1.,.61,wildCover);
        // Faint rows from mowing appear only in lawns and maintained parks.
        float rowTint = sin(dot(st,vec2(.73,1.42)));
        leaves *= 1.+.046*grassCare*detailRange*rowTint;
        vec3 groundRGB = mix(topsoil,leaves,blades);

        // Warm grey karst, with horizontal weathering strata on steep cuts.
        // Project both cliff axes so near-vertical faces retain a real grain.
        vec2 cliffUV = vec2(st.x-st.y*.37,vGround.y+.036*st.x);
        vec2 sideUV = vec2(st.y+st.x*.19,vGround.y+.061*st.y);
        // Far natural slopes lose the repeating beds and keep only broad tones.
        float bedBlur = 6.5*(1.-detailRange)*(1.-smoothstep(.45,.68,steepness));
        float stoneCover = smoothstep(.19,.62,steepness+.22*grain+.36*vCover.g);
        // Rock and paving are read only where they show. The slopes are taken
        // outside, or the edge of such a patch would pick a wrong mip level.
        vec2 bedAX = dFdx(cliffUV)*vec2(.14,.23), bedAY = dFdy(cliffUV)*vec2(.14,.23), bedBX = dFdx(sideUV)*vec2(.138,.21), bedBY = dFdy(sideUV)*vec2(.138,.21);
        float rockLight = 0.;
        if (stoneCover > 0.) {
          float wide = exp2(bedBlur);
          vec3 cliffA = textureGrad(stone,cliffUV*vec2(.14,.23),bedAX*wide,bedAY*wide).rgb;
          vec3 cliffB = textureGrad(stone,sideUV*vec2(.138,.21),bedBX*wide,bedBY*wide).rgb;
          rockLight = dot(mix(cliffA,cliffB,smoothstep(.15,.83,faceSlope.x)),vec3(.57,.32,.11));
        }
        float seams = smoothstep(.32,.44,fract(vGround.y*.67+grain*.32+st.y*.014));
        vec3 limestone = vec3(1.05,1.,.89)*clamp(.085+rockLight*1.16+.04*broad,.1,.66);
        limestone *= .93+.085*mix(.7,seams,detailRange)+.17*grain;
        // Natural hillsides carry scrub up to about 55 degrees; only cuts and real
        // cliffs stay bare. Patches of 5 to 20 m with soft, broken edges.
        float bushy = texture2D(turf,mat2(.0113,.0067,-.0067,.0113)*st+.31).g*.62+spots*.38;
        float scrub = smoothstep(.2,.33,bushy+.12*wildCover-.07*vCover.g+.25*grain)*
          (1.-smoothstep(.42,.64,steepness))*(1.-.75*nearEdge)*(1.-hard);
        vec3 scrubRGB = turfRGB*vec3(.33,.47,.30)*(.42+1.35*spots);
        // Pale broken stone in flatter openings uses gravel for the top.
        vec3 chips = mix(vec3(.25,.234,.192),gritRGB*vec3(.87,1.03,1.6),.74);
        float chipsMask = smoothstep(.15,.78,vCover.g+.92*grain)*(1.-blades*.68);
        groundRGB = mix(groundRGB,chips,chipsMask);

        // Separate asphalt/loading aprons from residential pavers. Industrial
        // pads have anti-aliased expansion joints with patch-to-patch variation.
        vec2 padUV = mat2(.879,.477,-.477,.879)*st;
        vec2 units = padUV/vec2(4.4,6.6);
        vec2 jointDist = abs(fract(units+.5)-.5)*vec2(4.4,6.6);
        float jointPx = clamp(max(fwidth(padUV.x),fwidth(padUV.y)),.008,.25);
        float joint = (1.-smoothstep(.007,.013+jointPx,min(jointDist.x,jointDist.y)))*
          (.024/(.024+jointPx))*detailRange;
        float slabTone = fract(sin(dot(mod(floor(units),97.),vec2(11.18,26.06)))*137.29);
        vec2 padX = dFdx(padUV)*.172, padY = dFdy(padUV)*.172, tarX = mat2(.233,-.082,.082,.233)*dFdx(st), tarY = mat2(.233,-.082,.082,.233)*dFdy(st), walkX = dFdx(st)*.28, walkY = dFdy(st)*.28;
        float asphaltMask = smoothstep(.17,.33,broad+.38*grain);
        if (hard > 0.) {
        vec3 castFloor = textureGrad(slab,padUV*.172,padX,padY).rgb*vec3(1.,1.095,1.19);
        castFloor *= (1.+(slabTone-.5)*.136*detailRange)*(1.-.64*joint);
        vec3 asphaltYard = textureGrad(yardTar,mat2(.233,-.082,.082,.233)*st,tarX,tarY).rgb;
        vec3 tiledWalk = textureGrad(pathStones,st*.28,walkX,walkY).rgb*vec3(.91,.985,1.08);
        vec3 hardstand = mix(castFloor,asphaltYard*.86,asphaltMask*.85);
        vec3 walkway = mix(castFloor*.84,tiledWalk,.36+.48*nearEdge);
        vec3 pavement = mix(walkway,hardstand,industry);
        pavement *= .9+.29*broad+.14*grain;
        groundRGB = mix(groundRGB,pavement,hard);
        }
        groundRGB = mix(groundRGB,limestone,stoneCover);
        groundRGB = mix(groundRGB,scrubRGB,scrub*.93*smoothstep(.06,.24,stoneCover+chipsMask*.5));
        groundRGB *= clamp(.91+.24*broad+.27*grain,.62,1.22);
        float surfaceWet = rainLevel*mix(.24,.41,hard);
        diffuseColor.rgb *= groundRGB*(1.-surfaceWet);

        ${rich ? '' : `// Use the surface's actual light/dark grain for close bump response.
        float relief = dot(groundRGB,vec3(.29,.55,.16))*detailRange*mix(.045,.018,hard);`}
      `).replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        // A cut in the shade still gets warm light back from the road and the other side.
        reflectedLight.indirectDiffuse *= 1.+stoneCover*vec3(1.05,.78,.42);
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(.98-.15*hard-.12*grain-rainLevel*(.18+.33*hard),.23,1.);
        ${rich ? `// Trodden paving and tar shine a little more than broken soil and chips.
        roughnessFactor = clamp(roughnessFactor-hard*(.10*asphaltMask*industry+.34*(broad-.24))-.05*stoneCover*rockLight,.23,1.);` : ''}
      `).replace('#include <normal_fragment_maps>', rich ? `
        #include <normal_fragment_maps>
        // Relief of the scans, turned back from each picture's own axes into the
        // world's. It is gone before a stone gets as small as a pixel.
        float closeUp = 1.-smoothstep(38.,105.,length(vViewPosition));
        vec2 stX = dFdx(st), stY = dFdy(st), clX = dFdx(cliffUV), clY = dFdy(cliffUV), sdX = dFdx(sideUV), sdY = dFdy(sideUV);
        if (closeUp>.002) {
          const mat2 turfAxes = mat2(.236,.131,-.131,.236);
          float bare = 1.-stoneCover, soft = bare*(1.-hard);
          vec3 tilt = vec3(0.);
          vec2 pit = (textureGrad(turfRelief,turfAxes*st,turfAxes*stX,turfAxes*stY).xy*2.-1.)*turfAxes*3.7;
          tilt.xz += pit*soft*blades*.85;
          pit = textureGrad(gritRelief,st*.39,stX*.39,stY*.39).xy*2.-1.;
          tilt.xz += pit*bare*mix(max(1.-blades,chipsMask),.22,hard)*1.1;
          float tiles = hard*bare*(1.-industry)*(.36+.48*nearEdge);
          if (tiles>.01) tilt.xz += (textureGrad(pathRelief,st*.28,stX*.28,stY*.28).xy*2.-1.)*tiles*1.5;
          if (stoneCover>.01) {
            vec2 scaleA = vec2(.14,.23), scaleB = vec2(.138,.21);
            vec2 a = textureGrad(stoneRelief,cliffUV*scaleA,clX*scaleA,clY*scaleA).xy*2.-1.;
            vec2 b = textureGrad(stoneRelief,sideUV*scaleB,sdX*scaleB,sdY*scaleB).xy*2.-1.;
            vec3 rough = mix(a.x*vec3(1.,0.,-.37)+a.y*vec3(.036,1.,0.),b.x*vec3(.19,0.,1.)+b.y*vec3(0.,1.,.061),smoothstep(.15,.83,faceSlope.x));
            tilt += rough*stoneCover*(1.-.8*scrub)*.72;
          }
          normal = lean(normal,tilt*closeUp*(1.-.45*rainLevel*hard));
        }
      ` : `
        #include <normal_fragment_maps>
        vec3 ddxGround = dFdx(-vViewPosition), ddyGround = dFdy(-vViewPosition);
        vec3 tangentX = cross(ddyGround,normal), tangentY = cross(normal,ddxGround);
        float areaGround = dot(ddxGround,tangentX);
        vec3 raised = sign(areaGround)*(dFdx(relief)*tangentX+dFdy(relief)*tangentY);
        normal = normalize(normal - raised/max(1e-6,abs(areaGround)));
      `);
  };
  return mat;
  });

  const passing = {};   // the answer of the road where nobody keeps it
  function axis(origin, inc, lo, hi) {
    const values = [];
    for (let v = origin; v <= origin + size; v += inc) values.push(v);
    // A tile can straddle two edges of the original map.
    for (const cut of [lo, hi]) if (cut > origin && cut < origin + size && !values.includes(cut)) values.push(cut);
    return values.sort((a, b) => a - b);
  }

  // Yields every few rows: a dense tile takes 30 ms, and a frame has 4 for it.
  function* parts(i, j, step) {
    const xs = axis(i * size, step, m.x0, m.x1), zs = axis(j * size, step, m.z0, m.z1);
    const w = xs.length, h = zs.length, n = w * h;
    let points = new Float32Array((n + 2 * h + 2 * w) * 3);
    let zones = new Uint8Array(points.length), classes = new Uint8Array(points.length / 3 * 4);
    const triangles = [], owners = [];
    let v = 0;
    function vertex(x, z, grid, keep) {
      const ext = api.outside(x, z), coast = api.coast(x, z);
      // Points right on the old border count too: there the ground also has to stay below the asphalt.
      let r = step < 24 ? api.road(x, z, undefined, keep ? undefined : passing) : null;
      let y = ext ? api.shaped(x, z, r) : ctx.ground.heightAt(x, z);
      const lane = r && step < 4 ? api.road.lane?.(x, z) ?? null : null;
      if (lane !== null && y > lane + 2.2) { y = lane; r = { y: lane, d: 0, w: 1, way: -1 }; }
      const verge = r ? r.d - r.w * .5 : 99;
      // Give road triangles room for interpolation between neighbouring grades.
      const bare = r ? Math.min(verge, api.road.patched?.(x, z) ?? 99) : 99;
      if (r && bare < 1.8) y -= Math.min(1.8, .14 * (grid / 3) ** 1.8) * clamp((1.8 - bare) / 1.8, 0, 1);
      // A strip paved between two carriageways slopes from one to the other.
      if (r && step < 24 && bare < .8 && !r.layer) y = Math.min(y, (api.road.lane(x, z, 4.5) ?? y) - .14);
      if (ext && step < 24) y = api.under(x, z, y, r, .8 + grid * .75);
      const gx = api.green(x,z);
      const edge = clamp(1-Math.max(0,verge-.6)/4.3,0,1);
      api.terrainCover?.(x,z,classes,4*v);
      const k = 3 * v++;
      points[k] = x; points[k + 1] = coast < -5 && ext && !r ? -5 : y; points[k + 2] = z;
      zones[k] = 255 * edge; zones[k+1] = 255 * clamp(gx, 0, 1);
      const urban = r && verge < 3 ? clamp(api.housing(x,z) * .035, 0, .8) : 0;
      zones[k+2] = 255 * clamp(Math.max(urban, api.paved(x,z)), 0, 1);
      return r;
    }
    let rows = 0;
    for (const z of zs) { for (const x of xs) { const r = vertex(x, z, step, step < 4); if (step < 4) owners.push(r); } if (++rows % 4 === 0) yield; }
    // Two roads side by side at different heights: one wide cell would lay the
    // bank between them across the lower lane. Those cells get a finer grid.
    // The ground is one sheet: where a tunnel starts it would hang across the
    // mouth. Such cells get the finer grid too, and lose what is in the bore.
    const PARTS = 4, fine = new Uint8Array(step < 4 ? n : 0), bore = step < 4 ? api.road.bore : null;
    let bored = false;
    // Sides of a cell that lie on the border of the centre: north, south, west, east.
    function border(a, b) {
      const x0 = xs[a], x1 = xs[a+1], z0 = zs[b], z1 = zs[b+1], wide = x0 >= m.x0 && x1 <= m.x1, high = z0 >= m.z0 && z1 <= m.z1;
      return [wide && z0 === m.z1, wide && z1 === m.z0, high && x0 === m.x1, high && x1 === m.x0];
    }
    // The centre's ground may bend between two points of this coarser grid.
    function rough(a, b) {
      const k = b * w + a, ends = [[k, k+1], [k+w, k+w+1], [k, k+w], [k+1, k+w+1]];
      return border(a, b).some((on, n) => {
        if (!on) return false;
        const [p, q] = ends[n].map(i => [points[3*i], points[3*i+2]]), at = t => ctx.ground.heightAt(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t), from = at(0), to = at(1);
        return [.25, .5, .75].some(t => Math.abs(at(t) - from - (to - from) * t) > .1) || Math.abs(from - to) > .6;
      });
    }
    if (step < 4) {
      let count = 0;
      for (let b = 0; b < h - 1; b++) { if (b % 16 === 15) yield; for (let a = 0; a < w - 1; a++) {
        const k = b * w + a, corners = [k, k+1, k+w, k+w+1];
        let low = k, high = k;
        for (const c of corners) {
          if (points[3*c+1] < points[3*low+1]) low = c;
          if (points[3*c+1] > points[3*high+1]) high = c;
        }
        if (rough(a, b)) { fine[k] = 1; count++; continue; }
        const inside = bore?.((xs[a] + xs[a+1]) / 2, (zs[b] + zs[b+1]) / 2, step);
        if (inside && points[3*high+1] > inside.y - .2 && points[3*low+1] < inside.y + inside.ceil) { fine[k] = 1; count++; bored = true; continue; }
        const r = owners[low], q = owners[high];
        if (!r || points[3*high+1] - points[3*low+1] < .9 || r.d - r.w * .5 > 3 || q && q.way === r.way && Math.abs(q.y - r.y) < .9) continue;
        fine[k] = 1; count++;
      } }
      if (count) {
        const room = points.length / 3 + count * (PARTS + 1) ** 2;
        const grow = (old, size) => { const next = new old.constructor(room * size); next.set(old); return next; };
        points = grow(points, 3); zones = grow(zones, 3); classes = grow(classes, 4);
      }
    }
    function refine(a, b) {
      const seam = border(a, b);
      const k = b * w + a, first = v, side = PARTS + 1;
      // A border shared with a coarse cell stays on its straight edge.
      const open = [b > 0 && fine[k-w], b < h - 2 && fine[k+w], a > 0 && fine[k-1], a < w - 2 && fine[k+1]].map((o, n) => o || seam[n]);
      for (let q = 0; q < side; q++) for (let p = 0; p < side; p++) {
        const s = p / PARTS, t = q / PARTS, m = 3 * v + 1;
        vertex(xs[a] + (xs[a+1] - xs[a]) * s, zs[b] + (zs[b+1] - zs[b]) * t, step / PARTS);
        if (!q && !open[0] || q === PARTS && !open[1] || !p && !open[2] || p === PARTS && !open[3] || p % PARTS === 0 && q % PARTS === 0)
          points[m] = (points[3*k+1] * (1-s) + points[3*k+4] * s) * (1-t) + (points[3*(k+w)+1] * (1-s) + points[3*(k+w)+4] * s) * t;
      }
      for (let q = 0; q < PARTS; q++) for (let p = 0; p < PARTS; p++) quad(first + q * side + p, side);
    }
    function face(p, q, r) {
      if (bored) {
        const inside = bore((points[3*p] + points[3*q] + points[3*r]) / 3, (points[3*p+2] + points[3*q+2] + points[3*r+2]) / 3, .75);
        const y1 = points[3*p+1], y2 = points[3*q+1], y3 = points[3*r+1];
        // Beside the carriageway level ground stays, or a hole would show at the mouth.
        const x = (points[3*p] + points[3*q] + points[3*r]) / 3, z = (points[3*p+2] + points[3*q+2] + points[3*r+2]) / 3;
        if (inside && Math.max(y1, y2, y3) > inside.y + (bore(x, z, .05) ? -.2 : .14) && Math.min(y1, y2, y3) < inside.y + inside.ceil) return;
      }
      triangles.push(p, q, r);
    }
    function quad(k, w) {
      if (Math.abs(points[3*k+1] - points[3*(k+w+1)+1]) < Math.abs(points[3*(k+1)+1] - points[3*(k+w)+1])) {
        face(k, k+w, k+w+1); face(k, k+w+1, k+1);
      } else { face(k, k+w, k+1); face(k+1, k+w, k+w+1); }
    }
    for (let b = 0; b < h - 1; b++) { if (b % 16 === 15) yield; for (let a = 0; a < w - 1; a++) {
      if (xs[a] >= m.x0 && xs[a+1] <= m.x1 && zs[b] >= m.z0 && zs[b+1] <= m.z1) continue;
      if (fine[b * w + a]) refine(a, b); else quad(b * w + a, w);
    } }
    if (!triangles.length) return null;
    yield;
    // No skirt hangs down into a tunnel.
    function hangs(p, q, foot) {
      if (bore) for (const t of [0, .25, .5, .75, 1]) {
        const at = o => points[3*p+o] * (1-t) + points[3*q+o] * t, inside = bore(at(0), at(2), .75);
        if (inside && at(1) > inside.y - .2 && points[3*foot+1] < inside.y + inside.ceil) return true;
      }
      return false;
    }
    // Overlapping skirts close T junctions, including across asynchronous LOD switches.
    function skirt(first, stride, count) {
      for (let l = 0; l < count; l++) {
        const k = first + l * stride;
        points.copyWithin(3*v, 3*k, 3*k+3); zones.copyWithin(3*v, 3*k, 3*k+3);
        classes.copyWithin(4*v, 4*k, 4*k+4);
        points[3*v+1] -= Math.max(4, step * .95);
        if (l && !hangs(k-stride, k, v) && (api.outside(points[3*k], points[3*k+2]) || api.outside(points[3*(k-stride)], points[3*(k-stride)+2])))
          triangles.push(k-stride, v-1, k, k, v-1, v);
        v++;
      }
    }
    skirt(0, 1, w); skirt(w*(h-1), 1, w); skirt(0, w, h); skirt(w-1, w, h);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(points, 3));
    g.setAttribute('zone', new THREE.BufferAttribute(zones, 3, true));
    g.setAttribute('surfaceClass', new THREE.BufferAttribute(classes, 4, true));
    g.setIndex(triangles); g.computeVertexNormals(); g.userData.tile = true;
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true;
    return mesh;
  }
  function build(i, j, step) { const run = parts(i, j, step); let r; do r = run.next(); while (!r.done); return r.value; }
  return { build, parts, dispose() { mat.dispose(); } };
}
