"""Link traffic controls in a local Aleph map.osm to the baked road geometry.

Run after roads.py with python tools/expansion/controls.py ALEPH_CAPTURE.
All positions, directions and lane widths use the clipped game carriageways.
"""
from collections import Counter, defaultdict
import gzip
import json
from math import hypot, floor
from pathlib import Path
import sys
from lxml import etree

root = Path('public/data/expansion')
city = json.loads(Path('public/data/city.json').read_bytes())['meta']
roads = json.loads(gzip.decompress((root/'roads.bin').read_bytes()))
ways, buckets = defaultdict(list), defaultdict(list)
degree = Counter()
for rows in roads.values():
    for row in rows:
        width, layer, name, lanes, cls, one, path, way = row[:8]
        if layer or cls in ('motorway', 'trunk', 'track', 'pedestrian'):
            continue
        ways[way].append(row)
        for a,b in zip(path, path[1:]):
            for p in (a,b):
                degree[p[0],p[2]] += 1
            if cls not in ('service','living_street'):
                buckets[floor(a[0]/32),floor(a[2]/32)].append((a,b,row))

def project(x,z,segments):
    result = None
    best = 22
    for a,b,row in segments:
        dx,dz = b[0]-a[0],b[2]-a[2]
        length = hypot(dx,dz)
        if length < .01:
            continue
        dx,dz = dx/length,dz/length
        u = max(0,min(length,(x-a[0])*dx+(z-a[2])*dz))
        X,Z = a[0]+u*dx,a[2]+u*dz
        d = hypot(x-X,z-Z)
        if d<best:
            result = (X,Z,dx,dz,row)
            best = d
    return result

nodes, tags, owners = {}, {}, {}
for _,e in etree.iterparse(str(Path(sys.argv[1])/'map.osm'), events=('end',), tag=('node','way'),
                           no_network=True,resolve_entities=False):
    key = int(e.get('id'))
    t = {n.get('k'):n.get('v') for n in e.iter('tag')}
    if e.tag=='node' and t.get('highway') in ('traffic_signals','stop','give_way','bus_stop','crossing'):
        x = (float(e.get('lon'))-city['lon0'])*city['kx']
        z = (city['lat0']-float(e.get('lat')))*city['kz']
        if max(x-city['x1'],city['x0']-x,z-city['z1'],city['z0']-z)>10:
            nodes[key] = (x,z,t)
    if e.tag=='way' and key in ways:
        tags[key] = t
        for n in e.iter('nd'):
            ref = int(n.get('ref'))
            if ref in nodes and (ref not in owners or ways[owners[ref]][0][0]<ways[key][0][0]):
                owners[ref] = key
    e.clear()

# Treat a directional turn array as stronger evidence than stale lane totals
# where the centre lane is reversible between two successive approaches.
def directions(row):
    t = tags[row[7]]
    n = row[3]
    if row[5]:
        return n
    for side in ('forward','backward'):
        s = t.get('turn:lanes:'+side)
        if s and len(s.split('|'))<n:
            return len(s.split('|')) if side=='forward' else n-len(s.split('|'))
    for side in ('forward','backward'):
        s = t.get('lanes:'+side,'')
        if s.isdigit() and 0<int(s)<n:
            return int(s) if side=='forward' else n-int(s)
    return n//2 if n%2==0 else None

tiles, paints = defaultdict(list), {}
def record(kind,x,z,dx,dz,row,detail):
    cell = f'{floor(x/384)},{floor(z/384)}'
    tiles[cell].append([kind,round(x,2),round(z,2),round(dx,5),round(dz,5),row[0],detail])

turning = []
for way,rows in ways.items():
    row = rows[0]
    t = tags[way]
    f = directions(row)
    if f and not row[5] and row[3]%2:
        paints[way] = [f,[]]
    if row[0]<5.5 or f is None:
        continue
    pts = []
    for r in sorted(rows,key=lambda a:a[10]):
        pts.extend(r[6] if not pts else r[6][1:])
    for sign,side,n in [(1,'forward',f),(-1,'backward',row[3]-f)]:
        turns = t.get('turn:lanes:'+side, t.get('turn:lanes','') if row[5] and sign==1 else '')
        if not turns or len(turns.split('|'))!=n:
            continue
        # Paint left to right as seen from the driver's seat. Avoid inventing
        # arrows where the tagged number of lanes disagrees with the mesh.
        arrows = [int('left' in s)+2*int('through' in s)+4*int('right' in s) for s in turns.split('|')]
        if not any(arrows):
            continue
        turning.append((pts[::-sign],row,arrows))

events = []
for k,(x,z,t) in nodes.items():
    typ = t['highway']
    if typ=='bus_stop':
        i,j = floor(x/32),floor(z/32)
        segs = (s for u in range(i-1,i+2) for v in range(j-1,j+2) for s in buckets[u,v])
        p = project(x,z,segs)
        if not p:
            continue
        X,Z,dx,dz,row = p
        d = (z-Z)*dx-(x-X)*dz
        if abs(d)<1 or abs(d)>row[0]/2+10:
            continue
        side = 1 if d>0 else -1
        record('bus',X,Z,dx*side,dz*side,row,[t.get('name',''),int(t.get('shelter')=='yes')])
        continue
    if k not in owners:
        continue
    way = owners[k]
    p = project(x,z,((a,b,r) for r in ways[way] for a,b in zip(r[6],r[6][1:])))
    # A rounded bend can pass a few metres inside its mapped corner.
    if not p or hypot(x-p[0],z-p[1])>4.2:
        continue
    X,Z,dx,dz,row = p
    if typ=='crossing' and (t.get('crossing') in ('no','unmarked','informal') or t.get('crossing:markings')=='no'):
        continue
    zebra = typ=='crossing' or (typ=='traffic_signals' and t.get('crossing')=='traffic_signals')
    if zebra:
        paints.setdefault(way,[directions(row),[]])[1].append([round(X,2),round(Z,2)])
        record('zebra',X,Z,dx,dz,row,None)
    if t.get('crossing')=='traffic_signals' or t.get('crossing:signals')=='yes':
        typ = 'traffic_signals'
    direction = t.get('traffic_signals:direction',t.get('direction'))
    # For untagged directions find the next junction on this road. A lone
    # crossing in the middle of a block faces both directions.
    ends = [(x,z) for r in ways[way] for x,_,z,*_ in r[6] if degree[x,z]>2]
    jx,jz = min(ends,key=lambda p:hypot(p[0]-X,p[1]-Z),default=(X,Z))
    ahead = (jx-X)*dx+(jz-Z)*dz
    if direction in ('forward','backward') or row[5]:
        sides = [1 if row[5] or direction=='forward' else -1]
    elif 1<abs(ahead)<39 or not zebra:
        sides = [1 if ahead>=0 else -1]
    else:
        sides = [-1,1]
    for s in sides:
        use = directions(row)
        frac = .5 if use is None else (use if s==1 else row[3]-use)/row[3]
        offset = 2.8 if zebra else 0
        # All arms of one intersection share a clock, with a second phase
        # on transverse roads. Snap to the closest actual intersection node.
        events.append((typ,X-offset*s*dx,Z-offset*s*dz,dx*s,dz*s,row,frac,jx,jz,zebra))

signals = [p for p in events if p[0]=='traffic_signals']
# Opposing arms can be tens of metres apart at divided junctions. Group
# stop lines using the junction they approach, not the crossing they face.
clusters = []
for e in signals:
    group = [e]
    for existing in clusters[:]:
        if any(hypot(a[7]-e[7],a[8]-e[8])<19 or hypot(a[1]-e[1],a[2]-e[2])<38 for a in existing):
            clusters.remove(existing)
            group.extend(existing)
    clusters.append(group)
main_for = {id(e):max(group,key=lambda q:q[5][0]) for group in clusters for e in group}
installed = []
event_order = sorted(events,key=lambda e:(e[9],-e[5][0]))
for event in event_order:
    typ,x,z,dx,dz,row,frac,jx,jz,zebra = event
    if typ=='traffic_signals':
        # A separate signal stop line is often mapped alongside its crossing.
        if any(hypot(e[1]-x,e[2]-z)<10 and e[3]*dx+e[4]*dz>.58 for e in installed):
            continue
        installed.append(event)
        main = main_for[id(event)]
        cross = abs(main[3]*dx+main[4]*dz)<.69 or (main[5][0]>row[0]*1.42 and row[2]!=main[5][2])
        phase = round((main[7]*.036+main[8]*.047)%56)
        record('lights',x,z,dx,dz,row,[frac,phase,int(cross)])
    else:
        record(typ,x,z,dx,dz,row,frac)

# Some crossings are 30 m from the node, others less than 10. Walk back
# until the entire arrow fits between the previous junction and stop line.
keep_clear = [(x,z) for rows in tiles.values() for kind,x,z,*_ in rows
              if kind in ('zebra','lights','stop','give_way','bus')]
for seq,row,arrows in turning:
    dist = 0
    for a,b in zip(seq,seq[1:]):
        dx,dz = a[0]-b[0],a[2]-b[2]
        length = hypot(dx,dz)
        if length>14 or dist>57:
            break
        dx,dz = dx/length,dz/length
        at = max(31,dist)
        while at<dist+length:
            t = at-dist
            x,z = a[0]-dx*t,a[2]-dz*t
            space = a[3]+(b[3]-a[3])*t/length
            if (space>8 and max(abs(x)-1370,abs(z+28)-804)>10 and
                    not any(abs(X-x)<8 and hypot(X-x,Z-z)<8 for X,Z in keep_clear)):
                record('arrows',x,z,dx,dz,row,[row[3],arrows])
                break
            at+=2
        else:
            dist+=length
            continue
        break
out = dict(paint=[[way,*info] for way,info in paints.items()],tiles=tiles)
data = gzip.compress(json.dumps(out,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode(),mtime=0)
(root/'controls.bin').write_bytes(data)
print(len(data), 'bytes',len(paints),'ways',Counter(a[0] for rows in tiles.values() for a in rows))
