// Build a parallel driving graph after the original circuits and their fixed
// edge IDs have loaded. The centre's baked graph and rendering inputs stay intact.
import { RoadGraph } from '../../core/roads.js';
import { Nav } from '../../game/nav.js';

const speed = { motorway: 110, trunk: 80, primary: 60, secondary: 50, tertiary: 40, residential: 30, service: 20 };
const key = p => Math.round(p[0] * 100) * 4000000 + Math.round(p[2] * 100);
const length = pts => pts.slice(1).reduce((s, p, k) => s + Math.hypot(p[0]-pts[k][0], p[2]-pts[k][2]), 0);

export function regionalGraph(ctx, tiles, api) {
  const { city } = ctx, game = ctx.mods.game, nodes = city.nodes.slice(), joins = new Map(), exits = [];
  const node = p => {
    const k = key(p);
    if (!joins.has(k)) { joins.set(k, nodes.length); nodes.push(p); }
    return joins.get(k);
  };
  // Find the exact crossing on the first segment which leaves the handcrafted rectangle.
  function rim(a, b) {
    const m = city.meta;
    let t = 1;
    for (const [k, lo, hi] of [[0, m.x0, m.x1], [2, m.z0, m.z1]]) {
      if (b[k] < lo || b[k] > hi) t = Math.min(t, ((b[k] < lo ? lo : hi) - a[k]) / (b[k] - a[k]));
    }
    const p = a.map((v, k) => v + (b[k]-v)*t);
    exits.push(p); return p;
  }
  const edges = city.edges.map(e => {
    const p = e.pts, inside = v => !api.outside(v[0], v[2]);
    const a = p.findIndex(inside);
    if (a < 0) return { ...e, access: 'no', hidden: true };
    let b = a;
    while (b + 1 < p.length && inside(p[b + 1])) b++;
    // The circuit builder uses object identity to test its original edge set.
    if (a === 0 && b === p.length - 1) return e;
    const t = p.slice(a, b + 1), edge = { ...e, pts: t };
    if (a > 0) { const v = rim(p[a],p[a-1]); edge.a = node(v); t.unshift(v); }
    if (b < p.length-1) { const v = rim(p[b],p[b+1]); edge.b = node(v); t.push(v); }
    edge.len = length(t);
    return edge;
  });
  const start = edges.length;
  for (const records of Object.values(tiles)) for (const [w, layer, name, lanes, cls, one, path, way] of records) {
    // OSM junctions can occur midway along a way. Split those as well as tile seams.
    let first = 0;
    for (let k = 1; k < path.length; k++) {
      if (k !== path.length - 1 && path[k][3] !== 0) continue;
      const pts = path.slice(first, k + 1);
      const a = node(path[first]), b = node(path[k]);
      first = k;
      if (a === b && pts.length <= 2) continue;
      edges.push({ a, b, cls, pts, way, name, lanes, w, one: !!one, layer, speed: speed[cls] || 40, len: length(pts),
        surface: 'asphalt', access: 'yes', bridge: layer > 0, tunnel: layer < 0, service: '', ref: '' });
    }
  }
  const extended = { ...city, nodes, edges, meta: api.bounds, region: api, opened: game?.nav?.opened ?? [] };
  const graph = new RoadGraph(extended);
  const nav = game && new Nav(extended, graph);
  const connected = nav ? edges.slice(start).filter(e => nav.reachable(e)).length : 0;
  let links = 0;
  for (const p of exits) if (graph.adj[node(p)].some(e => e.id >= start)) links++;
  const stats = { edges: edges.length-start, connected, nodes: nodes.length, exits: exits.length, links };
  function install() {
    ctx.roads = graph;
    if (game) {
      // Rules, tasks and the GPS already share the centre's Nav reference.
      nav.colliders = ctx.colliders;
      Object.assign(game.nav, nav);
    }
  }
  return { graph, nav, stats, install };
}
