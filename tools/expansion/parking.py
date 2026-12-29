"""Infer parking rows from local Aleph OSM, arterial geometry and pavement classification.

Run after the other regional bakes with python tools/expansion/parking.py DGU CAPTURE.
Geometry checks here handle footprints and lane boundaries. The game checks tyre
contact against the actual triangulated surface and excludes props and other cars.
"""
import argparse
import base64
from collections import Counter, defaultdict
import gzip
import json
from math import atan2, cos, floor, hypot, pi, sin
from pathlib import Path
import random
import sys

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("dgu", type=Path)
parser.add_argument("capture", type=Path)
args = parser.parse_args()
for folder in [args.dgu/"gislibraries", args.dgu/"gislibraries"/"compat", args.dgu.parent/"packages"]:
    if folder.is_dir():
        sys.path.insert(0, str(folder))
import shapely as sh
from lxml import etree

root = Path("public/data/expansion")
core = json.loads((root.parent/"city.json").read_bytes())["meta"]
boundary = sh.Polygon(json.loads((root/"region.json").read_bytes())["polygon"]).buffer(-6)
sh.prepare(boundary)
rng = random.Random(401)
candidates = []
def data(name):
    return json.loads(gzip.decompress((root/(name+".bin")).read_bytes()))

def key(x,z):
    return f"{floor(x/384)},{floor(z/384)}"

pavement = {k:base64.b64decode(v[2]) for k,v in data("flora").items() if len(v)>2}
def hard(x,z):
    a = pavement.get(key(x,z))
    i = floor(x/8)%48
    return ((a[floor(z/8)%48*24 + i//2] >> ((i%2)*4)) & 15) if a else 0

def propose(x,z,angle,kind):
    if (core["x0"]-9<x<core["x1"]+9 and core["z0"]-9<z<core["z1"]+9) or not sh.contains_xy(boundary,x,z):
        return
    candidates.append((x,z,angle,kind))

# Fixed alignment from the aerial strip between the mall's service drive and
# Zvonimirova, which is not represented as a separate surface lot in OSM.
for i in range(50):
    propose(-2797.5+2.64*i,-1175.9+.116*i,pi/2+.044,2)

def lot(p):
    # Align to the long wall, leave an aisle every pair of rows.
    if not p.is_valid or p.area<65 or p.area>52000 or not boundary.intersects(p):
        return
    a,b,c = list(p.minimum_rotated_rectangle.exterior.coords)[:3]
    u,v = complex(*b)-complex(*a),complex(*c)-complex(*b)
    if abs(u)<abs(v):
        u,v=v,u
    width,depth = abs(u),abs(v)
    n = int(width/2.65)
    if not n or depth<4.8:
        return
    angle = atan2(v.imag,v.real)
    start = complex(*a) + (width-(n-1)*2.65)*.5*u/width
    sh.prepare(p)
    d,row = 2.55,0
    while d < depth-2.2:
        for i in range(n):
            pos = start + i*2.65*u/width+d*v/depth
            if all(sh.contains_xy(p,q.real,q.imag) for q in (
                    pos+sx*1.1*u/width+sz*2.25*v/depth for sx in (-1,1) for sz in (-1,1))):
                propose(pos.real,pos.imag,angle,1)
        d += 10.6 if row%2==0 else 5.3
        row += 1

nodes = {}
for _,e in etree.iterparse(str(args.capture/"map.osm"), events=("end",),tag=("node","way"),
                            no_network=True,resolve_entities=False):
    if e.tag=="node":
        nodes[e.get("id")] = ((float(e.get("lon"))-core["lon0"])*core["kx"],
                              (core["lat0"]-float(e.get("lat")))*core["kz"])
    else:
        t = {n.get("k"):n.get("v") for n in e.iter("tag")}
        if t.get("amenity")=="parking" and t.get("parking","surface")=="surface" and t.get("location")!="underground":
            coords = [nodes[n.get("ref")] for n in e.iter("nd") if n.get("ref") in nodes]
            if len(coords)>3 and coords[0]==coords[-1]:
                lot(sh.Polygon(coords))
    e.clear()
del nodes
print("Lot spaces",len(candidates),flush=True)

obstacles = []
# Keep the kerb beside a platform clear for boarding and the shelter.
for rows in data("controls")["tiles"].values():
    for kind,x,z,dx,dz,width,_ in rows:
        if kind=="bus":
            u = width/2+2.25
            obstacles.append(sh.LineString([(x-dz*u+dx*t,z+dx*u+dz*t) for t in (-7,7)]).buffer(1.95))
rates = {"residential":.31,"unclassified":.19,"tertiary":.23,"secondary":.23,
         "primary":.12,"service":.17,"living_street":.28}
for rows in data("roads").values():
    for w,layer,name,lanes,cls,one,pts,way,_,_,phase,*rest in rows:
        if len(pts)<2 or layer!=0:
            continue
        obstacles.append(sh.LineString([(p[0],p[2]) for p in pts]).buffer(w/2+.88,quad_segs=3))
        # rest[3] holds the notches paved at junctions, see fill_gaps in roads.py.
        for _,rings in rest[3] if len(rest)>3 else []:
            obstacles.append(sh.Polygon(list(zip(rings[0][::2],rings[0][1::2]))).buffer(.6,quad_segs=2))
        if cls not in rates:
            continue
        main = "zvonimir" in name.lower()
        # Stable blocks of 5 parallel spaces with occasional empty bays.
        step = 6.18
        along = (-phase)%step
        for a,b in zip(pts,pts[1:]):
            dx,dz = b[0]-a[0],b[2]-a[2]
            length = hypot(dx,dz)
            while along<length:
                t = along/length
                block = int((phase+along)/(step*5))
                seed = random.Random(int(way)*193+block)
                side = seed.choice((-1,1))
                if (a[3]*(1-t)+b[3]*t>=7 and seed.random() < (.86 if main else rates[cls])
                        and rng.random()<.77):
                    offset = side*(w/2 + (3.45 if main else 2.95))
                    x = a[0]+t*dx-dz*offset/length
                    z = a[2]+t*dz+dx*offset/length
                    if hard(x,z)>=(2 if main else 5):
                        propose(x,z,atan2(dz,dx)+(pi if side<0 and not one else 0),0)
                along += step
            along -= length
            phase += length
for rows in data("buildings").values():
    for b in rows:
        for r in b[10:]:
            if len(r)>=6:
                obstacles.append(sh.Polygon([(x*.1,z*.1) for x,z in zip(r[::2],r[1::2])]))
index = sh.STRtree(obstacles)
print("Candidates",Counter(c[-1] for c in candidates),flush=True)
tiles = defaultdict(list)
for x,z,angle,kind in candidates:
    dx,dz = cos(angle),sin(angle)
    shape = sh.Polygon([(x+u*dx-v*dz,z+u*dz+v*dx) for u,v in
                         ((2.53,1.14),(2.53,-1.14),(-2.53,-1.14),(-2.53,1.14))])
    if len(index.query(shape,predicate="intersects")):
        continue
    tiles[key(x,z)].append([round(x*100),round(z*100),round(angle*10000),kind])
out = gzip.compress(json.dumps(dict(tiles),separators=(",",":")).encode(),mtime=0)
(root/"parking.bin").write_bytes(out)
print(len(tiles),"tiles,",Counter(r[-1] for a in tiles.values() for r in a),len(out),"bytes")
