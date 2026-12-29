// Draw OSM vectors in the same coordinates on the HUD and the pause map.
// Only paths intersecting the viewport are traced. The centre is painted on top.
export function regionalMap(api, roads, houses) {
  function polygon(g, ring) {
    g.moveTo(...ring[0]);
    for (let k = 1; k < ring.length; k++) g.lineTo(...ring[k]);
    g.closePath();
  }
  const { tile, polygon: outline, land } = api.meta;
  const labels = new Map(), tiles = [];
  for (const [i,j,ground] of api.meta.cells) {
    if (!ground) continue;
    const id = i + ',' + j;
    const paths = [[],[],[],[]];
    for (const row of roads[id] || []) {
      const cls = row[4], rank = /^(motorway|trunk|primary)/.test(cls) ? 3 :
        /^(secondary|tertiary)/.test(cls) ? 2 : cls === 'service' ? 0 : 1;
      paths[rank].push(row[6]);
      const p = row[6], a = p[0], b = p.at(-1), l = Math.hypot(a[0]-b[0],a[2]-b[2]);
      if (row[2] && l > 26 && (labels.get(row[2])?.l ?? 0) < l) labels.set(row[2],{ a, b, l, rank });
    }
    const x = i * tile, z = j * tile;
    tiles.push({ x, z, paths, houses: houses[id], green: api.green(x+192,z+192) });
  }
  // Outlines are traced once and kept: the small map draws them in every
  // picture. Only what has been in sight is kept.
  const line = path => { const p = new Path2D(); polygon(p, path); return p; };
  let border = null, coast = null;
  const trace = t => {
    if (t.traced) return t.traced;
    const homes = new Path2D(), ways = t.paths.map(list => {
      const p = new Path2D();
      for (const path of list) { p.moveTo(path[0][0],path[0][2]); for (let k = 1; k < path.length; k++) p.lineTo(path[k][0],path[k][2]); }
      return p;
    });
    for (const b of t.houses || []) {
      const P = b[10]; homes.moveTo(P[0]/10,P[1]/10);
      for (let k = 2; k < P.length; k += 2) homes.lineTo(P[k]/10,P[k+1]/10);
      homes.closePath();
    }
    return t.traced = { homes, ways };
  };
  function draw(g,x,z,rx,rz,s,night = false) {
    if (x-rx > -1370 && x+rx < 1370 && z-rz > -832 && z+rz < 776) return;
    g.save();
    g.clip(border ??= line(outline));
    g.fillStyle = night ? '#152c3a' : '#4a8794'; g.fillRect(x-rx,z-rz,rx*2,rz*2);
    if (!coast) { coast = new Path2D(); for (const p of land) for (const r of p) polygon(coast, r); }
    g.fillStyle = night ? '#29434a' : '#e8dec5'; g.fill(coast,'evenodd');
    const active = tiles.filter(t => t.x + tile + 80 > x-rx && t.x-80 < x+rx && t.z+tile+80 > z-rz && t.z-80 < z+rz);
    if (!night) {
      g.save(); g.clip(coast,'evenodd');
      g.fillStyle = '#b3c597';
      for (const t of active) {
        const d = s < .09 ? 96 : s < .3 ? 48 : 24;
        for (let u = t.x; u < t.x+tile; u+=d) for (let v = t.z; v < t.z+tile; v+=d)
          if (api.green(u+d/2,v+d/2) > .53) g.fillRect(u,v,d+.55,d+.55);
      }
      g.restore();
    }
    if (s > .24) {
      g.fillStyle = night ? '#40555b' : '#cbbba2';
      for (const t of active) g.fill(trace(t).homes);
    }
    g.lineJoin = g.lineCap = 'round';
    for (let rank = s < .1 ? 1 : 0; rank <= 3; rank++) {
      const ways = active.map(t => trace(t).ways[rank]);
      const width = Math.max([3,5.4,7,9][rank],(.62+.37*rank)/s);
      g.strokeStyle = night ? '#233038' : '#afa78e'; g.lineWidth = width + .85/s; for (const p of ways) g.stroke(p);
      g.strokeStyle = rank >= 3 ? (night ? '#f3c676' : '#f8cb6a') : (night ? '#b5c8cb' : '#fffaf0');
      g.lineWidth = width; for (const p of ways) g.stroke(p);
    }
    if (!night && s > .22) {
      g.font = 'bold ' + 11/s + 'px Segoe UI,sans-serif'; g.textAlign = 'center';
      for (const [name,{a,b,l,rank}] of labels) {
        const u=(a[0]+b[0])*.5, v=(a[2]+b[2])*.5;
        if (rank<1 || l*s<name.length*7 || Math.abs(u-x)>rx || Math.abs(v-z)>rz) continue;
        g.save(); g.translate(u,v); g.rotate(Math.atan((b[2]-a[2])/(b[0]-a[0])));
        g.strokeStyle='#fff9e6'; g.lineWidth=2.8/s; g.strokeText(name,0,0);
        g.fillStyle='#344745'; g.fillText(name,0,0); g.restore();
      }
    }
    g.restore();
  }
  return { draw, bounds: api.bounds };
}
