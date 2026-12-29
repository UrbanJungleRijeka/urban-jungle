"""Measure the houses added by footprints.py with a few DGU elevation queries.

After buildings.py --footprints: python tools/expansion/heights.py PATH_TO_DGU [--fetch]
Without --fetch it only reports how many requests are needed. It reuses the
cache, the waiting time and the stop conditions of the original fetch.py.
Each house gets one ground sample and several on the roof. Run buildings.py
again afterwards to use them.
"""
import argparse
import math
from pathlib import Path
import sys

args = argparse.ArgumentParser(description=__doc__)
args.add_argument('dgu', type=Path)
args.add_argument('--fetch', action='store_true')
arg = args.parse_args()
root = arg.dgu.resolve()
for folder in (root.parent / 'packages', root / 'gislibraries', root / 'gislibraries' / 'compat'):
    if folder.is_dir():
        sys.path.insert(0, str(folder))
import numpy as np
import shapely as sh

LIMIT = 36  # requests in one run

houses = sh.from_wkb(np.load(root / 'added-outlines.npy', allow_pickle=False))
grid = sh.STRtree(sh.points(np.load(root / 'grid.npy')))
measured = np.zeros(len(houses), bool)
measured[grid.query(houses, predicate='contains')[0]] = True
centres, roof = [], []
for p in houses[~measured]:
    q = p.buffer(-1.6, quad_segs=2)
    if q.is_empty or q.area < 2:
        q = p.buffer(-.65, quad_segs=2)
    if q.is_empty:
        q = p
    c = q.centroid if q.contains(q.centroid) else q.representative_point()
    x0, y0, x1, y1 = q.bounds
    x, y = (v.ravel() for v in np.meshgrid(np.linspace(x0, x1, 21)[1::2], np.linspace(y0, y1, 21)[1::2]))
    inside = sh.contains_xy(q, x, y)
    left = np.column_stack((x[inside], y[inside]))
    points = [(c.x, c.y)]
    far = np.hypot(*(left - points[0]).T)
    want = 3 if p.area < 85 else 4 if p.area < 260 else 6 if p.area < 700 else 9
    while len(points) < want and len(far) and far.max() > 1.8:
        points.append(tuple(left[far.argmax()]))
        far = np.minimum(far, np.hypot(*(left - points[-1]).T))
    centres.append(points[0])
    roof.append(points)
owner = np.repeat(np.arange(len(roof)), [len(v) for v in roof])
ground, top = np.round(np.array(centres), 3), np.round(np.concatenate(roof), 3)


def walk(xy):  # neighbouring houses share a request
    return np.lexsort((xy[:, 0], xy[:, 1], xy[:, 0] // 512, -xy[:, 1] // 512))


jobs = [('DTM', ground), ('DSM', top)]
total = sum(math.ceil(len(xy) / 1800) for _, xy in jobs)
print(len(houses), 'houses,', int(measured.sum()), 'already have a survey point')
print(len(ground), 'ground and', len(top), 'roof samples in', total, 'requests', flush=True)
if total > LIMIT:
    raise SystemExit('More requests than planned')
if not arg.fetch:
    raise SystemExit
sys.path.insert(0, str(root))
import msvcrt
import fetch
import requests
values = {}
with open(fetch.cache / 'single.lock', 'a+b') as handle, requests.Session() as session:
    handle.seek(0)
    msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
    session.headers.update({'User-Agent': 'elevation-sampler/1.0', 'Accept': 'application/json'})
    clock = [0, 0]
    try:
        for layer, xy in jobs:
            order, out = walk(xy), np.empty(len(xy))
            for start in range(0, len(xy), 1800):
                rows = order[start:start + 1800]
                out[rows] = np.array(fetch.response(xy[rows], layer, session, clock), float)
            values[layer] = out
            fetch.log(f'added {layer} {len(xy)} points. Network requests this run {clock[1]}')
    except Exception as e:
        fetch.log('HALT ' + str(e)[:250])
        raise
np.savez(root / 'added-roofs.npz', coords=top, ground=values['DTM'][owner], surface=values['DSM'])
print('Missing values', {k: int(np.isnan(v).sum()) for k, v in values.items()})
above = values['DSM'] - values['DTM'][owner]
print('Above ground, 5/50/95%', np.nanpercentile(above, [5, 50, 95]).round(2).tolist())
