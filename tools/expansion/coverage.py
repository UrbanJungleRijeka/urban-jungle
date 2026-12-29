"""Visual and numerical audit of game-ready expansion tiles. Uses no source imagery.

Run python tools/expansion/coverage.py from the game root after all four bakes.
"""

import base64
from collections import Counter
import gzip
import json
from pathlib import Path
import math

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import shapely as sh

data = Path('public/data')
region = data/'expansion'
out = Path('.shots/expansion')
out.mkdir(exist_ok=True, parents=True)
cv2.setNumThreads(3)


def dataset(name):
    with gzip.open(region/(name+'.bin'), 'rt', encoding='utf8') as f:
        return json.load(f)


meta = json.loads((region/'region.json').read_text(encoding='utf8'))
city = json.loads((data/'city.json').read_text(encoding='utf8'))
m = city['meta']
size = meta['tile']
poly = sh.Polygon(meta['polygon'])
land = sh.union_all([sh.make_valid(sh.Polygon(r[0],r[1:])) for r in meta['land']])
core = sh.box(m['x0'],m['z0'],m['x1'],m['z1'])
cells = {f'{i},{j}' for i,j,above in meta['cells']}
dry = {f'{i},{j}' for i,j,above in meta['cells'] if above}
roads, houses, flora = [dataset(k) for k in ('roads','buildings','flora')]
x0,z0 = meta['x0'], meta['z0']
nx,nz = meta['nx'],meta['nz']
step = meta['step']
with gzip.open(region/'terrain.bin','rb') as f:
    terrain = f.read()
assert len(terrain)==2*nx*nz+meta['width']*meta['height']
elev = np.frombuffer(terrain,'<i2',count=nx*nz).reshape(nz,nx)*np.float32(.1)
assert np.isfinite(elev).all() and np.min(elev)>=0
tx,tz = np.meshgrid(np.arange(x0//size, (x0+(nx-1)*step)//size),np.arange(z0//size, (z0+(nz-1)*step)//size))
boxes = sh.box(tx*size,tz*size,(tx+1)*size,(tz+1)*size)
expected = {f'{i},{j}' for i,j in zip(tx[sh.intersects(boxes,poly)],tz[sh.intersects(boxes,poly)])}
assert poly.is_valid and expected==cells, 'Missing polygon tile(s)'
missing_land = np.zeros_like(tx, dtype=bool)
for j,i in np.argwhere(sh.intersects(boxes,land)):
    missing_land[j,i] = f'{tx[j,i]},{tz[j,i]}' not in dry
missed_m2 = sum(q.intersection(land).area for q in boxes[missing_land])
assert missed_m2 < 5
errors = {}
for k,coll in (('roads',roads), ('buildings',houses), ('flora',flora)):
    diff = set(coll)-cells
    if diff: errors[k]=sorted(diff)

# Light from the northwest across the exact quantised height field the game uses.
W, H = 1950, 1380
margin = 28
x1,z1,x2,z2 = poly.bounds
px = min((W-2*margin)/(x2-x1), (H-2*margin)/(z2-z1))
ox,oz = (x1+x2)/2-W/(2*px), (z1+z2)/2-H/(2*px)
def screen(points):
    return np.rint((np.asarray(points)-[ox,oz])*px).astype('i4')

polyline = screen(meta['polygon'])
cover = np.zeros((H,W),np.uint8)
cv2.fillPoly(cover,[polyline],1)
for p in meta['land']: cv2.fillPoly(cover,[screen(r) for r in p],2)
zone = np.zeros((nz,nx),np.uint8)
slot_counts = np.zeros(4,dtype='i8')
vigor_levels = np.zeros(4,dtype='i8')
mapped = zones = hard_m2 = 0
for key,(packed,pinned,*paving) in flora.items():
    if paving:
        pave = np.frombuffer(base64.b64decode(paving[0]),np.uint8)
        assert len(pave)==48*24
        hard_m2 += int((pave&8).astype(bool).sum() + (pave&128).astype(bool).sum())*64
    i,j = map(int,key.split(','))
    x,z = (i*size-x0)//16, (j*size-z0)//16
    ff = np.frombuffer(base64.b64decode(packed),np.uint8).reshape(24,24,2)
    assert len(pinned)%3==0
    mapped += len(pinned)//3
    area, slots = ff[:,:,0],ff[:,:,1]
    zones += int(np.sum(area>0))
    vigor = area>>6
    vigor_levels += np.bincount(vigor[area>0],minlength=4)
    slot_counts += np.bincount(((slots[:,:,None]>>np.array([0,2,4,6]))&3).ravel(),minlength=4)
    zone[z:z+24,x:x+24]=vigor

def project(field):
    return cv2.warpAffine(field,np.array([[px*step,0,(x0-ox)*px],[0,px*step,(z0-oz)*px]],dtype='f4'),(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
sz,sx = np.gradient(elev,step)
light = ((.85+1.6*sx+1.4*sz)/np.sqrt(1+sx*sx+sz*sz)).clip(.47,1.36)
shade = project(light)[:,:,None]
t = project(cv2.GaussianBlur(zone.astype("f4")/3,(3,3),.65))[:,:,None]
palette = ((1-t)*[143,154,137]+t*[51,103,74])*shade
rgb = np.zeros((H,W,3),dtype='u1')
rgb[:]=[15,27,34]
rgb[cover==1]=[21,56,74]
rgb[cover==2]=palette[cover==2].clip(0,255).astype('u1')
# Each road span is drawn once. Tiles repeat their common endpoint, not
# its preceding segment, so the lengths sum without double counting.
classes = Counter()
by_layer = Counter()
paths = [[],[],[]]
unique = set()
segments = 0
for tile, rows in roads.items():
    for row in rows:
        path = np.array([[p[0],p[2]] for p in row[6]])
        assert np.isfinite(path).all() and len(path)>=2
        length = float(np.linalg.norm(np.diff(path,axis=0),axis=1).sum())
        tag = row[4]
        classes[tag] += length
        by_layer['bridge' if row[1]>0 else 'tunnel' if row[1]<0 else 'surface'] += length
        segments += len(path)-1
        unique.add(row[7])
        level = 2 if tag in ('motorway','trunk','primary') else 1 if tag in ('secondary','tertiary') else 0
        paths[level].append(screen(path))
for road in city['edges']:
    paths[0].append(screen([[p[0],p[2]] for p in road['pts']]))
for i,lines in enumerate(paths):
    if i: cv2.polylines(rgb,lines,False,(59,64,59),i+1,cv2.LINE_AA)
    cv2.polylines(rgb,lines,False,[(193,203,189),(245,227,172),(255,196,94)][i],1,cv2.LINE_AA)

roofs = Counter()
per_core = 0
for tile, rows in houses.items():
    for row in rows:
        roofs[['flat','hip','metal','gable','spire'][row[4]]]+=1
        q = np.array(row[10]).reshape(-1,2)/10
        assert np.isfinite(q).all() and len(q)>=3
        if core.contains(sh.Point(row[8]/10,row[9]/10)):per_core+=1
        cv2.fillPoly(rgb,[screen(q)],(229,135,97),cv2.LINE_AA)
for b in city['buildings']:
    cv2.fillPoly(rgb,[screen(b['ring'])],(188,227,224),cv2.LINE_AA)
# Given the finite pixel grid, outlines may touch a neighbouring pixel.
rgb[cover==0]=[15,27,34]
cv2.polylines(rgb,[polyline],True,(131,200,212),2,cv2.LINE_AA)
rect = screen(list(core.exterior.coords))
cv2.polylines(rgb,[rect],True,(102,255,234),3,cv2.LINE_AA)
def km(layer):
    return {k:round(v*.001,3) for k,v in sorted(layer.items())}
summary = dict(polygon_km2=meta['areaKm2'], land_km2=meta['landKm2'], tile_m=size,
               polygon_tiles=len(cells), land_tiles=len(dry), sea_tiles=len(cells-dry),
               missing_polygon_tiles=len(expected-cells), missing_land_m2=round(missed_m2,2),
               tiles_outside_boundary=errors, survey_grid_points=meta['surveyCells'],
               elevation_min_m=round(float(elev.min()),1), elevation_max_m=round(float(elev.max()),1),
               original_bounds_game_m=[m['x0'],m['z0'],m['x1'],m['z1']],
               original_road_edges=len(city['edges']), original_building_rows=len(city['buildings']),
               expansion_road_tiles=len(roads), expansion_road_ways=len(unique),
               expansion_road_segments=segments, expansion_road_km=round(sum(classes.values())/1000,3),
               road_class_km=km(classes), road_layer_km=km(by_layer),
               building_tiles=len(houses), new_building_sections=sum(roofs.values()),
               roof_classes=dict(roofs), new_building_centres_inside_core=per_core,
               flora_tiles=len(flora), zones_16m=zones, zones_by_green_class=vigor_levels.tolist(),
               likely_paved_km2=round(hard_m2/1e6,3), candidate_shrubs=int(slot_counts[1]),candidate_forest_trees=int(slot_counts[2]),
               candidate_roadside_trees=int(slot_counts[3]),mapped_trees=mapped)
(out/'coverage.json').write_text(json.dumps(summary,indent=2),encoding='utf8')
print(json.dumps(summary))

# Layout remains local and offline. The summary describes candidate data on
# disk. Streaming, runtime road clearances and camera visibility are separate.
bg=(15,27,34)
text=(242,246,242)
muted=(172,196,200)
accent=(112,234,216)
separator=(52,77,85)
sheet = Image.new("RGB",(2560,1640),bg)
mx,my = 32,159
sheet.paste(Image.fromarray(rgb),(mx,my))
d = ImageDraw.Draw(sheet)
def font(pt,bold=False):
    for name in (['segoeuib.ttf','DejaVuSans-Bold.ttf'] if bold else ['segoeui.ttf','DejaVuSans.ttf']):
        try:return ImageFont.truetype(name,pt)
        except OSError:pass
    return ImageFont.load_default(size=pt)
def label(x,y,s,pt=24,col=text,bold=False,anchor="lt"):
    d.text((x,y),s,font=font(pt,bold),fill=col,anchor=anchor)
def rule(x,y,u,v):
    d.line((x,y,u,v),fill=separator,width=2)
label(61,33,'URBAN JUNGLE    /    RIJEKA',22,accent,True)
label(58,72,'The expanded city',48,text,True)
label(2490,92,'Aleph capture   +   DGU elevation models',28,muted,False,'rt')
rule(56,151,2504,151)
sx, ex = 2050,2497
rule(2010,184,2010,1519)
def metric(y,val,desc):
    label(sx,y,val,42,text,True)
    label(sx,y+60,desc,24,muted)
def pair(y,a,b):
    label(sx,y,a,23,muted)
    label(ex,y,b,23,text,True,'rt')
label(sx,194,'COVERAGE',21,accent,True)
metric(256,f"{meta['areaKm2']:.2f} km²",'Aleph polygon')
pair(375,'Land',f"{meta['landKm2']:.2f} km²")
pair(420,'Terrain tiles',f"{len(cells):,} / {len(expected):,}")
pair(465,'DGU grid points',f"{meta['surveyCells']:,}")
rule(sx,536,ex,536)
label(sx,573,'NEW GAME DATA',21,accent,True)
metric(632,f"{summary['expansion_road_km']:,.1f} km",'Road centre lines')
metric(763,f"{sum(roofs.values()):,}",'Building sections')
metric(894,f"{zones:,}",'16 × 16 m vegetation zones')
rule(sx,1031,ex,1031)
label(sx,1073,'MAP KEY',21,accent,True)
for i,(c,k) in enumerate([((102,255,234),'Original game bounds'),((230,137,94),'New building footprints'),
                         ((255,196,94),'Major roads'),((193,203,189),'Other streets'),
                         ((60,122,82),'Dense vegetation'),((138,151,129),'Sparse vegetation'),
                         ((28,79,103),'Sea')]):
    y=1130+i*54
    d.rectangle((sx,y+2,sx+36,y+22),fill=c if i else None,outline=c,width=3)
    label(sx+60,y,k,23)
# Place the core label over the bay with a leader. The pointer ends on the
# original bounds rather than covering the streets at centre.
cx,cz = mx+int(rect[:,0].mean()), my+int(rect[:,1].max())
d.line((cx,cz,cx,cz+54,cx-18,cz+72),fill=accent,width=3)
label(cx-26,cz+70,'Rijeka centre',27,accent,True,'rt')
label(cx-26,cz+110,'Handcrafted district',21,text,False,'rt')
# North and scale are in the same game frame as the roads.
xx,yy=98,210
label(xx,yy,'N',22,muted,True,'mt')
d.polygon([(xx-12,yy+71),(xx,yy+32),(xx+12,yy+71),(xx,yy+62)],fill=muted)
xx,yy=82,1480
for i in range(4):
    a=xx+i*1000*px
    d.rectangle((a,yy,a+1000*px,yy+10),fill=muted if i%2 else text)
for k in (0,2,4):label(xx+k*1000*px,yy-34,str(k)+' km' if k==4 else str(k),20,muted,False,'mt')
rule(56,1547,2504,1547)
label(58,1577,'© OpenStreetMap contributors   ·   DGU terrain and surface data   ·   Satellite classification from Aleph (© Google and its providers)',21,muted)
label(2497,1577,'Local coverage check',21,accent,True,'rt')
sheet.save(out/'coverage.png',compress_level=4)
