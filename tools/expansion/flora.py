"""Bake vegetation zones from a local Aleph capture, OSM and DGU samples.

From the game root, after buildings.py: python tools/expansion/flora.py DGU_DIRECTORY ALEPH_DIRECTORY
No imagery is copied into the game. A zone covers 16 m by 16 m and stores two
bytes for land class, greenness, canopy height and four planting slots. Two
additional bytes store four 8 m impervious-surface likelihoods per zone.
The optional final field uses one byte per 8 m cell to distinguish maintained
greens, exposed limestone, wild cover and industrial hardstanding.
"""

import argparse
import base64
import collections
import gzip
import json
from pathlib import Path
import pickle
import sys

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("dgu", type=Path)
parser.add_argument("capture", type=Path)
parser.add_argument("--out", type=Path, default=Path("public/data/expansion/flora.bin"))
parser.add_argument("--buildings", type=Path, help="another buildings.bin, for a trial")
args = parser.parse_args()
root = args.dgu

# The local DGU extraction can supply the Python geo packages.
for folder in [root / "gislibraries", root / "gislibraries" / "compat", root.parent / "packages"]:
    if folder.is_dir():
        sys.path.insert(0, str(folder))
import cv2
import numpy as np
from lxml import etree
from pyproj import Transformer
import rasterio
import shapely as sh
from shapely.ops import polygonize, unary_union

cv2.setNumThreads(3)
with open("public/data/city.json", encoding="utf-8") as f:
    core = json.load(f)["meta"]
forward = Transformer.from_crs(4326, 3765, always_xy=True).transform
inverse = Transformer.from_crs(3765, 4326, always_xy=True).transform
merc = Transformer.from_crs(4326, 3857, always_xy=True).transform
TILE = 384
ZONE = 16
GAP = 8
PX = 2
W, H = 24, 24
assert W * ZONE == H * ZONE == TILE

def game(lon, lat):
    return (lon-core["lon0"])*core["kx"], (core["lat0"]-lat)*core["kz"]

def wgs(x, z):
    return x/core["kx"] + core["lon0"], core["lat0"] - z/core["kz"]

def game_shape(q):
    x, z = game(*inverse(*sh.get_coordinates(q).T))
    return np.stack((x, z), axis=1)

land = sh.from_wkb((root / "land.wkb").read_bytes())
corners = game_shape(land)
i0, j0 = np.floor(corners.min(0) / TILE).astype(int).tolist()
i1, j1 = np.ceil(corners.max(0) / TILE).astype(int).tolist()
assert (i1-i0)*W*2 < 32768
x0, z0 = i0*TILE, j0*TILE
width, height = (i1-i0)*TILE, (j1-j0)*TILE
dims = height//PX, width//PX
shape = height//GAP, width//GAP
meta = json.loads((root / "grid.json").read_text())
print("Extent", x0, z0, width, height, flush=True)

def uv(points):
    return np.floor((np.asarray(points) - [x0, z0])/PX).astype("i4").reshape((-1, 1, 2))

def paint(arr, p, k):
    cv2.fillPoly(arr, [uv(game_shape(r)) for r in sh.get_rings(p)], k)

def stats(arr):
    return tuple(round(float(x),2) for x in np.percentile(arr,[5,25,50,75,95]))

def mask_map():
    """2 m masks for actual stem clearance. Buffer roads, roofs and quay edges."""
    ok = np.zeros(dims, np.uint8)
    for p in sh.get_parts(land):
        paint(ok, p, 1)
    extent = cv2.resize(ok,shape[::-1],interpolation=cv2.INTER_AREA)
    use_map = np.zeros((height//4,width//4),np.uint8)
    cv2.erode(ok, np.ones((3,3), np.uint8), dst=ok)
    roof = np.zeros_like(ok)
    with (root / "local-osm.bin").open("rb") as f:
        buildings, _, _, _ = pickle.load(f)
    for _, p, _t, _name in buildings:
        paint(roof, p, 1)
    # Also the houses of buildings.py that OSM lacks. Rows are in decimetres.
    with gzip.open("public/data/expansion/buildings.bin" if args.buildings is None else args.buildings) as f:
        for rows in json.load(f).values():
            for row in rows:
                cv2.fillPoly(roof, [uv(np.reshape(row[10], (-1, 2)) / 10)], 1)
    cv2.dilate(roof, np.ones((3,3), np.uint8), dst=roof)
    ok[roof != 0] = 0
    built = cv2.resize(roof*255,shape[::-1],interpolation=cv2.INTER_AREA)
    del roof, buildings, _
    green, near = np.zeros_like(ok), np.zeros_like(ok)
    nodes, ways, notable = {}, {}, []
    widths = dict(motorway=10.2, trunk=10.2, primary=7.2, secondary=6.7,
                  tertiary=6.3, residential=5.6, unclassified=5.6,
                  living_street=4.3, service=3.5, track=3.5, pedestrian=5.2)
    no_tree = {"water", "bare_rock", "wetland", "beach"}
    def surface_type(t):
        nat, use, fun = t.get('natural'), t.get('landuse'), t.get('leisure')
        if nat in no_tree or nat in {'cliff','scree','shingle','sand'} or use=='quarry':
            return 1
        if t.get('amenity') in {'parking','bus_station','marketplace'} or t.get('man_made') in {'quay','pier','wharf'}:
            return 4
        if t.get('area')=='yes' and t.get('highway') in {'service','pedestrian','footway'}:
            return 4
        if use in {'industrial','retail','commercial','railway','port'} or t.get('harbour')=='yes' or fun=='marina':
            return 3
        if use in {'residential','institutional','education'} or t.get('amenity') in {'hospital','school','university'}:
            return 2
        return 0
    def category(t):
        nat, use, fun = t.get("natural"), t.get("landuse"), t.get("leisure")
        if nat in no_tree or t.get("water") or t.get("amenity")=="parking" or fun in {"pitch","swimming_pool","track","playground"}:
            return -1
        if nat=="wood" or use=="forest":
            return 5 if t.get("leaf_type")=="needleleaved" else 4
        if nat=="scrub" or use in {"orchard","vineyard"}: return 3
        if fun in {"garden","park"}: return 2
        if nat=="grassland" or use in {"meadow","grass","farmland"}: return 1
        return 0

    for _, e in etree.iterparse(str(args.capture / "map.osm"), events=("end",),
                                tag=("node","way","relation"), no_network=True,
                                resolve_entities=False):
        key = int(e.get("id"))
        t = {n.get("k"):n.get("v") for n in e.iter("tag")}
        if e.tag=="node":
            point = game(float(e.get("lon")), float(e.get("lat")))
            nodes[key] = point
            if t.get("natural")=="tree":
                notable.append((*point, int(t.get("leaf_type")=="needleleaved")))
        elif e.tag=="way":
            refs = [int(n.get("ref")) for n in e.iter("nd")]
            if len(refs)>1 and all(k in nodes for k in refs):
                ways[key] = refs
                path = [nodes[n] for n in refs]
                p = uv(path)
                k = category(t)
                surface = surface_type(t)
                if surface and refs[0]==refs[-1] and len(refs)>3:
                    cv2.fillPoly(use_map,[p//2],surface)
                if t.get('natural')=='cliff':
                    cv2.polylines(use_map,[p//2],False,1,3)
                if k and refs[0]==refs[-1] and len(refs)>3:
                    cv2.fillPoly(ok if k<0 else green, [p], 0 if k<0 else k)
                cls = t.get("highway","").removesuffix("_link")
                if (cls or t.get("railway") or t.get("waterway")) and t.get("tunnel", "no")=="no":
                    if t.get("area")=="yes" and len(refs)>3:
                        cv2.fillPoly(ok,[p],0)
                    else:
                        width_m = widths.get(cls, 5 if t.get("railway") else 2.5)
                        if t.get("lanes","").isdigit(): width_m=max(width_m,min(int(t["lanes"]),7)*3.25)
                        if t.get("width","").replace(".","",1).isdigit(): width_m=max(width_m,min(22,float(t["width"])))
                        cv2.polylines(ok,[p],False,0,max(1,round((width_m+2)/PX)))
                        if cls in widths:
                            cv2.polylines(near,[p],False,1,round((width_m+12)/PX))
                if t.get("natural")=="tree_row":
                    line = sh.LineString(path)
                    for i in np.arange(2,line.length,8.5):
                        a = line.interpolate(i)
                        notable.append((a.x,a.y,int(t.get("leaf_type")=="needleleaved")))
        elif t.get("type")=="multipolygon" and (category(t) or surface_type(t)):
            k, surface = category(t), surface_type(t)
            pieces = [[],[]]
            for m in e.iter("member"):
                if m.get("type")!="way" or int(m.get("ref")) not in ways: continue
                q = [nodes[n] for n in ways[int(m.get("ref"))]]
                pieces[int(m.get("role")=="inner")].append(sh.LineString(q))
            ext, holes = [unary_union(list(polygonize(p))) for p in pieces]
            if not ext.is_empty:
                for p in sh.get_parts(ext.difference(holes)):
                    if p.geom_type=="Polygon":
                        rings = [uv(sh.get_coordinates(r)) for r in sh.get_rings(p)]
                        if k: cv2.fillPoly(ok if k<0 else green, rings, 0 if k<0 else k)
                        if surface: cv2.fillPoly(use_map,[r//2 for r in rings],surface)
        e.clear()
        while e.getprevious() is not None: del e.getparent()[0]
    # The unmodified hand-built core is kept empty, including its edge fences.
    cv2.rectangle(ok, tuple(uv([[core["x0"]-2,core["z0"]-2]])[0,0]),
                  tuple(uv([[core["x1"]+2,core["z1"]+2]])[0,0]), 0, -1)
    trees = collections.defaultdict(list)
    for x,z,pine in notable:
        u,v = int((x-x0)//PX), int((z-z0)//PX)
        if 0<=u<dims[1] and 0<=v<dims[0] and ok[v,u]:
            trees[f"{int(x//TILE)},{int(z//TILE)}"].extend([round(x,2),round(z,2),pine])
            cv2.circle(ok, (u,v), 2, 0, -1)
    print("Mapped stems", sum(len(t) for t in trees.values())//3, "land slots", round(ok.mean(),3), flush=True)
    return ok, near, green, trees, (extent, use_map, built)

def satellite():
    """Summarise canopy-like chroma from the entire mosaic at 3.4 m resolution."""
    # Nearest overview, then reproject exactly into the same local game frame.
    with rasterio.open(args.capture/"satellite.tif") as r:
        hh,ww = (r.height+15)//16, (r.width+15)//16
        rgba = r.read(out_shape=(4, hh, ww), resampling=rasterio.enums.Resampling.nearest)
        lon, lat = wgs(np.arange(x0+2,x0+width,4), np.arange(z0+2,z0+height,4))
        x = merc(lon, np.zeros_like(lon))[0]
        y = merc(np.zeros_like(lat), lat)[1]
        x = (x-r.bounds.left)*ww/(r.bounds.right-r.bounds.left)-.5
        y = (y-r.bounds.top)*hh/(r.bounds.bottom-r.bounds.top)-.5
        # Avoid allocating a large pair of float32 remap fields.
        u,v = np.clip(np.round(x).astype(int),0,ww-1),np.clip(np.round(y).astype(int),0,hh-1)
        packed = np.zeros((len(v),len(u)),np.uint8)
        wet = np.zeros_like(packed)
        mineral = np.zeros_like(packed)
        fresh = np.zeros_like(packed)
        pale = np.zeros_like(packed)
        for start in range(0,len(v),256):
            # Some flight strips have a magenta cast, especially at the western
            # oil terminal. Estimate the local neutral point from pale, nearly
            # neutral surfaces. Overlap the strips so the filter has no seam.
            lo,hi = max(0,start-24), min(len(v),start+256+24)
            row = slice(lo,hi)
            r,g,b,a = rgba[:,v[row,None],u[None,:]].astype('i2')
            neutral = ((a>128)&(g>134)&(abs(r-g)<31)&(abs(b-g)<26)&(abs(r-b)<18)).astype('f4')
            blur = lambda q: cv2.boxFilter(q,-1,(49,49))
            weight = np.maximum(blur(neutral),.033)
            dr = np.clip(blur((r-g)*neutral)/weight,0,21)
            db = np.clip(blur((b-g)*neutral)/weight,0,18)
            # Dark tree crowns on the western flight strip reflect more blue
            # than sunlit concrete. Account for the shadow cast per brightness
            # band, but still reject deep blue shadows and red tile roofs.
            cool = np.clip((132-g)*.25,0,19)
            muted = (dr>9)&(db>5)&(g-r+dr>8)&(g-b+db+cool>6)&(g>52)&(b-g<26)
            muted |= (g>66)&(g<135)&(r-g<6)&(b-g<12)&(dr>6)&(db>4)
            take = slice(start-lo, min(len(v),start+256)-lo)
            r,g,b,a,muted = (q[take] for q in (r,g,b,a,muted))
            row = slice(start,start+256)
            # Reject blue water, concrete, tiles and near-black shadow. A slightly
            # warm green relative to blue may also represent dry grass or scrub.
            healthy = ((g-r>3)&(g-b>5)&(g>33)&(2*g-r-b>13)) | muted
            dry = (g*10>r*9)&(g-b>18)&(g>55)&(2*g-r-b>10)
            water = (b>g+7)&(g>r+6)&(r<68)
            packed[row] = ((a>128)*np.where(healthy,255,np.where(dry,112,0))).astype('u1')
            wet[row] = (water & (a>128)).astype('u1')
            # Neutral and slightly blue greys. Warm soils and dry grass lose
            # confidence as red or yellow dominates the local signal.
            score = 1 - np.maximum(0,(np.maximum(r,g)-b-6)/21)
            score -= np.maximum(0,(np.abs(r-g)-9)/23)
            score -= np.maximum(0,(b-g-18)/20)
            # Light, neutral outcrops and chalky roads look alike. Decide
            # between the two with slope and mapped land use below.
            pale[row] = ((a>128)&(~water)&(g>106)&(np.abs(r-g)<26)&(np.abs(b-g)<21)).astype('u1')*255
            fresh[row] = ((a>128)&healthy&(g>74)&(g-b>15)).astype('u1')*255
            mineral[row] = np.where((a>128)&(~water)&(g>52)&(~healthy), 255*np.clip(score,0,1), 0).astype('u1')
    print("Mosaic vegetation", round(float(packed.mean()/255),4), flush=True)
    return packed, wet, mineral, fresh, pale

def dgu():
    # Smooth nearby positive returns for height only. DGU grid spacing is 32 m.
    # Do not interpret an urban tower reading as an exceptionally tall tree.
    ds = np.load(root/"grid-DSM.npy")-np.load(root/"grid-DTM.npy")
    out = np.zeros((meta["height"],meta["width"]),np.float32)
    out.flat[np.load(root/"cellindex.npy")] = np.clip(ds,0,20)
    gy,gx = np.meshgrid(np.arange(z0+ZONE/2,z0+height,ZONE),
                        np.arange(x0+ZONE/2,x0+width,ZONE),indexing="ij")
    x,y = forward(*wgs(gx,gy))
    u,v = (x-meta["left"])/32-.5, (meta["top"]-y)/32-.5
    ms = cv2.remap(out, u.astype('f4'), v.astype('f4'), cv2.INTER_LINEAR)
    out.flat[np.load(root/"cellindex.npy")] = np.load(root/"grid-DTM.npy")
    ground = cv2.remap(out, u.astype('f4'), v.astype('f4'), cv2.INTER_LINEAR)
    return ms, np.hypot(*np.gradient(ground,ZONE))

def paving(inside, near, cover, chroma, mineral, slope, fresh, pale, heights):
    # A grey patch alone is weak evidence on a limestone coast. Require
    # context from roads, buildings or mapped use. Keep the 8 m scores
    # independent of the planting masks and blur across tile boundaries.
    extent, use, built = inside
    def avg(a):
        return cv2.resize(a,shape[::-1],interpolation=cv2.INTER_AREA).astype('f4')/255
    roof = built.astype('f4')/255
    lane = avg(near*255)
    local = np.clip(cv2.blur(roof,(9,9))*3.25 + cv2.blur(lane,(7,7))*.84,0,1)
    town = avg((use==2).astype('u1')*255)
    industry = avg((use==3).astype('u1')*255)
    parking = avg((use==4).astype('u1')*255)
    natural = avg((use==1).astype('u1')*255)
    green = avg(chroma)
    woodland = avg((cover>0).astype('u1')*255)
    gray = cv2.GaussianBlur(avg(mineral),(3,3),.58)
    grade = cv2.resize(slope,shape[::-1],interpolation=cv2.INTER_LINEAR)
    gentle = np.clip((.56-grade)*3.2,0,1)
    context = np.clip(local+town*.67+industry+.44*lane,0,1)
    value = (.93*gray+.18)*context + .09*local
    value *= (1-.8*woodland) * (1-.89*green) * gentle
    value = np.maximum(value,industry*(.78+.22*gray)*(1-.9*green)*(1-.85*woodland))
    value = np.maximum(value,parking*(1-.38*green))
    value = np.maximum(value,cv2.blur(roof,(3,3))*.75+roof*.6)
    value *= (1-natural)*extent
    # Centre materials remain unchanged. The field extends a few metres
    # inside the old bounds for interpolation at the join.
    r = [(int((x-x0)/8),int((z-z0)/8)) for x,z in
         [(core["x0"]+8,core["z0"]+8),(core["x1"]-8,core["z1"]-8)]]
    cv2.rectangle(value,r[0],r[1],0,-1)
    score = np.rint(np.clip(value,0,1)*15).astype('u1')
    print('Paved km2 at .5',round(np.sum(score>=8)*64/1e6,2),
          'mean parking, industry, wooded, cliff',
          [round(float(score[q>.5].mean()/15),3) for q in (parking,industry,woodland,natural)], flush=True)
    # Four independent material weights instead of mutually exclusive land
    # types. For instance, scrub can grow through exposed limestone.
    turf = avg((cover==1).astype('u1')*255)
    park = avg((cover==2).astype('u1')*255)
    scrub = avg((cover==3).astype('u1')*255)
    trees = avg((cover>=4).astype('u1')*255)
    high = np.clip(cv2.resize(heights.astype('f4'),shape[::-1])/8,0,1)
    open_ground = 1 - np.maximum(roof,value)
    vigorous = cv2.blur(avg(fresh),(3,3))
    canopy = np.clip(.64*trees+high*.69,0,1)
    managed = np.clip(.54*turf+.79*park+vigorous*(.66+.36*town),0,1)
    managed *= open_ground*(1-.82*canopy)*(1-.8*scrub)*gentle
    outcrop = np.maximum(natural,np.clip((grade-.17)*1.25,0,.85)+avg(pale)*.82)
    outcrop *= (1-.87*green)*open_ground*(1-.68*industry)*(1-.71*turf)
    patchy = cv2.blur(green,(5,5))
    patchy = 4*patchy*(1-patchy)
    wild = np.clip(scrub*.85 + green*.66*canopy + patchy*.45 + trees*.34,0,1)
    wild *= open_ground*(1-.84*managed)
    hardstand = np.maximum(industry,parking)*np.clip(value*1.6,0,1)
    def quantize(q):
        result = np.rint(cv2.GaussianBlur(q,(3,3),.54)*3).clip(0,3).astype('u1')*extent
        cv2.rectangle(result,r[0],r[1],0,-1)
        return result
    detail = quantize(managed) | quantize(outcrop)<<2 | quantize(wild)<<4 | quantize(hardstand)<<6
    print('Strong managed, stone, scrub, industrial zones (8m)',
          [int(np.sum((detail >> j & 3)>=2)) for j in [0,2,4,6]],flush=True)
    return score[:,::2] | score[:,1::2]<<4, detail

# Must match the procedural sampler in src/world/expansion/flora.js exactly.
def hash2(x,z):
    a=x.astype('u4')*0x85ebca6b ^ z.astype('u4')*0xc2b2ae35
    a = (a^(a>>16))*0x7feb352d
    a = (a^(a>>15))*0x846ca68b
    return a^(a>>16)

def bake():
    ok, near, cover, notable, context = mask_map()
    chroma, blue, mineral, fresh, pale = satellite()
    heights, slope = dgu()
    paved, detail = paving(context, near, cover, chroma, mineral, slope, fresh, pale, heights)
    del context, mineral, slope, fresh, pale
    hh,ww=heights.shape
    # Mix broad OSM land-use classes with 4 m satellite evidence. A lone
    # forest tag may span numerous untagged clearings and construction sites.
    broad = cv2.resize(chroma,(ww,hh),interpolation=cv2.INTER_AREA)
    use = cover[ZONE//PX//2::ZONE//PX,ZONE//PX//2::ZONE//PX]
    forest = use>=4
    canopy = np.clip(heights*.67+forest*2.6+1.4+broad*.011,1,15).astype("u1")
    habitat = np.select([use==5, (use==4)|((heights>6)&(broad>130)),use==3],[2,1,3],0).astype("u1")
    vigor = np.clip((broad.astype("i2") + np.where(forest,58,np.where(use>0,30,0))+18)//64,0,3).astype("u1")
    is_valid = cv2.resize(ok*255,(ww,hh),interpolation=cv2.INTER_AREA)>0
    zones = np.where(is_valid, (vigor << 6) | (habitat << 4) | canopy, 0).astype("u1")
    slots = np.zeros_like(zones)
    candidate_tree_limit = 47000
    gradient = cv2.blur(chroma,(3,3))
    for j in range(0,hh,80):
        a = slice(j,j+80)
        z,x = np.ogrid[2*j:min(2*(j+80),hh*2),0:ww*2]
        h = hash2(x+x0//GAP,z+z0//GAP)
        u,v = (4*x+((h>>0)&3)).astype(int), (4*z+((h>>2)&3)).astype(int)
        land_class = cover[v,u]
        allowed = (ok[v,u]>0) & (blue[v//2,u//2]==0)
        lush = gradient[v//2,u//2]
        local = chroma[v//2,u//2]
        inside_forest = land_class>=4
        garden = land_class==2
        green = local*.56+lush*.44
        confidence = np.clip(green/210+inside_forest*.096+garden*.14,0,.99)
        active = allowed & ((((h>>8)&255)/256)<confidence) & (green>56)
        low = heights[a].repeat(2,axis=0).repeat(2,axis=1)<2.4
        tree_rate = np.select([(land_class==1)&low, land_class==3,inside_forest,low,garden],
                              [.05,.25,.965,.35,.85],.8)
        stem = active & ((((h>>16)&255)/256)<tree_rate)
        roadside = (near[v,u]!=0) & stem
        candidates = active.astype("u1")+stem.astype("u1")+roadside.astype("u1")
        for bit in range(4):
            slots[a] |= candidates[bit//2::2,bit%2::2] << (bit*2)
    assert np.all((slots==0)|(zones!=0))
    n = np.arange(256,dtype="u1")[:,None]>>np.array([0,2,4,6])&3
    def counts():
        return np.bincount(n[slots].ravel(),minlength=4)
    if counts()[3]>candidate_tree_limit:
        # Keep a deterministic maximum number of roadside solids. Unselected
        # candidates grow as smaller shrubs so they need no trunk collider.
        k = n[slots]
        near_hits = np.flatnonzero(k.ravel()==3)
        rng = np.random.default_rng(945)
        k.ravel()[rng.choice(near_hits,len(near_hits)-candidate_tree_limit,replace=False)] = 1
        slots=np.sum(k << np.arange(0,8,2),axis=-1).astype("u1")
    tiles = {}
    counts_final = counts()
    for j in range(j0,j1):
        for i in range(i0,i1):
            key = f"{i},{j}"
            r,c = (j-j0)*H,(i-i0)*W
            sel = np.s_[r:r+H,c:c+W]
            hard = paved[2*r:2*(r+H),c:c+W]
            if not np.any(zones[sel]) and key not in notable and not np.any(hard): continue
            fields = np.stack((zones[sel], slots[sel]),axis=2)
            tiles[key] = [base64.b64encode(fields.tobytes()).decode("ascii"),notable.get(key,[])]
            extra = detail[2*r:2*(r+H),2*c:2*(c+W)]
            if np.any(hard) or np.any(extra):
                tiles[key].append(base64.b64encode(hard.tobytes()).decode("ascii"))
            if np.any(extra):
                tiles[key].append(base64.b64encode(extra.tobytes()).decode("ascii"))
    print("Tiles",len(tiles),"Empty/shrub/woodland/road slots",counts_final,"valid zones",np.sum(zones!=0))
    print("Green classes",np.bincount(vigor[is_valid]),"cover types",np.bincount(habitat[is_valid]),flush=True)
    assert len(tiles)>900 and counts_final[2]>100000 and counts_final[3]<=candidate_tree_limit
    args.out.parent.mkdir(parents=True,exist_ok=True)
    raw = gzip.compress(json.dumps(tiles,separators=(",",":")).encode(),compresslevel=7,mtime=0)
    tmp = args.out.with_suffix('.tmp')
    tmp.write_bytes(raw)
    tmp.replace(args.out)
    print("Vegetation zones", len(raw), "bytes")

if __name__=="__main__":
    bake()
