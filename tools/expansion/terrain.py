"""Bake a continuous local terrain and coastline from a saved DGU sample set.

Usage: python tools/expansion/terrain.py <rijeka_dir> <capture_dir>
All spatial queries are local. Elevations are decimetres in the game's metric frame.
"""
import gzip
import json
from pathlib import Path
import sys

source = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(source.parent / 'packages'))
import numpy as np
import cv2
import shapely as sh
from shapely.ops import transform
from pyproj import Transformer

out = Path('public/data/expansion')
out.mkdir(parents=True, exist_ok=True)
city = json.loads(Path('public/data/city.json').read_bytes())['meta']
poly = json.loads((Path(sys.argv[2]) / 'manifest.json').read_bytes())['polygon']
grid = json.loads((source / 'grid.json').read_text())
to_geo = Transformer.from_crs(3765, 4326, always_xy=True).transform
to_local = Transformer.from_crs(4326, 3765, always_xy=True).transform

def frame(lon, lat):
    return ((np.asarray(lon) - city['lon0']) * city['kx'], (city['lat0'] - np.asarray(lat)) * city['kz'])

def project(x, y):
    return frame(*to_geo(x, y))

border = sh.Polygon([frame(lon, lat) for lat, lon in poly])
land = transform(project, sh.from_wkb((source / 'land.wkb').read_bytes()))
assert border.is_valid and land.is_valid
# Keep tiles on integer 384 m boundaries, with a one-tile skirt for interpolation.
tile = 384
x0, z0 = (np.floor(np.array(border.bounds[:2]) / tile).astype(int) - 1) * tile
x1, z1 = (np.ceil(np.array(border.bounds[2:]) / tile).astype(int) + 1) * tile
h, w = grid['height'], grid['width']
idx = np.load(source / 'cellindex.npy')
a = np.zeros((h, w), np.float32)
a.flat[idx] = np.load(source / 'grid-DTM.npy')
assert np.isfinite(a).all()
# Extend the nearest survey sample into neighbouring marine or outside cells
# before resampling. Sea level must never drag roads down along a steep coast.
mask = np.ones_like(a, np.uint8)
mask.flat[idx] = 0
_, labels = cv2.distanceTransformWithLabels(mask, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
heights = np.zeros(labels.max()+1, np.float32)
heights[labels.flat[idx]] = a.flat[idx]
a = heights[labels]
step = 16
x = np.arange(x0, x1+1, step)
z = np.arange(z0, z1+1, step)
east, north = to_local(*np.meshgrid(city['lon0'] + x/city['kx'], city['lat0'] - z/city['kz']))
mx = (east - grid['left']) / grid['cell_m'] - .5
mz = (grid['top'] - north) / grid['cell_m'] - .5
dtm = cv2.remap(a, mx.astype('f'), mz.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
dtm = np.rint(np.maximum(0.65, dtm)*10).astype('<i2')

# Separate coast from the survey boundary. Water cells only occur inside the
# polygon, extended a little beyond seaward edges for the visible horizon.
unit = 4
H, W = (z1-z0)//unit + 1, (x1-x0)//unit + 1
def rings(p):
    return [np.rint((np.asarray(r.coords)-[x0,z0])/unit).astype('i4') for r in [p.exterior,*p.interiors]]
coast = np.ones((H,W),np.uint8)
cv2.fillPoly(coast, rings(border), 0)
for p in sh.get_parts(land):
    cv2.fillPoly(coast, rings(p), 1)
# Nearest labelled cells fill the narrow exterior margin independently of land class.
outside = np.ones_like(coast)
cv2.fillPoly(outside, rings(border), 0)
coast[:]=np.where(outside,0,coast)
# Extend land beyond the artificial crop by more than the maximum shore
# distance. Otherwise high terrain is incorrectly pulled down at the perimeter.
b = cv2.dilate(coast,np.ones((85,85),np.uint8))
coast[outside>0] = b[outside>0]
# Rounding leaves single cells of 'sea' where the crop meets the land. Each one
# would pull the hills around it down to the shore in a wide round pit.
count, label, stats, _ = cv2.connectedComponentsWithStats(1-coast, connectivity=8)
specks = [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] < 10]
coast[np.isin(label, specks)] = 1
print('False sea cells filled:', len(specks), 'spots')
dist = np.round(cv2.distanceTransform(coast, cv2.DIST_L2, 3)).clip(0,32).astype(np.int8)
dist[coast==0] = -np.round(cv2.distanceTransform(1-coast, cv2.DIST_L2, 3)[coast==0]).clip(1,32).astype(np.int8)
def save(file,blob):
    (out/file).write_bytes(gzip.compress(blob,compresslevel=6,mtime=0))
save('terrain.bin', dtm.tobytes()+dist.tobytes())
def coords(r):
    return np.round(np.asarray(r.coords)[:-1],6).tolist()
cells = []
for i in range(x0//tile,x1//tile):
    for j in range(z0//tile,z1//tile):
        cell = sh.box(i*tile,j*tile,(i+1)*tile,(j+1)*tile)
        if border.intersects(cell):
            cells.append([int(i),int(j),int(land.intersects(cell))])
meta = dict(step=step,unit=unit,tile=tile,x0=int(x0),z0=int(z0),nx=len(x),nz=len(z),width=int(W),height=int(H),
            polygon=coords(border.exterior),land=[[coords(r) for r in [p.exterior,*p.interiors]] for p in sh.get_parts(land)],
            surveyCells=len(idx),areaKm2=round(grid['projected_area_km2'],4),landKm2=round(grid['land_km2'],4),cells=cells)
(out/'region.json').write_text(json.dumps(meta, separators=(',',':')),encoding='utf8')
print(dict(bounds=border.bounds, cells=len(cells), land=sum(c[2] for c in cells), DEM=dtm.shape,
           terrain=(out/'terrain.bin').stat().st_size))
