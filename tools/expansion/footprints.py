"""Houses OpenStreetMap lacks, from Microsoft's Global ML Building Footprints (ODbL).

buildings.py calls missing() when it is given the downloaded quadkey file. The
outlines were traced from other imagery and sit up to five metres off, in a
direction that varies between districts. Move each one by the median offset
of the nearest houses present in both sources, then discard likely mistakes.
Coordinates are HTRS96 / TM metres, like the DGU cache.
"""
import gzip
import json
import math

from affine import Affine
from lxml import etree
import numpy as np
from pyproj import Transformer
import rasterio as rio
from rasterio.features import rasterize
import shapely as sh

SMALLEST = 30       # below this the file holds as many cars and heaps as sheds
FIRST_ID = 10 ** 13  # clear of every OSM id


def nearest(known, at, k):
    """Distances and rows of the k nearest known points, closest first."""
    known = known.astype('f4')
    far, rows = [], []
    for start in range(0, len(at), 800):
        q = at[start:start + 800].astype('f4')
        d = (q[:, :1] - known[:, 0]) ** 2 + (q[:, 1:] - known[:, 1]) ** 2
        ix = np.argpartition(d, k, 1)[:, :k]
        near = np.take_along_axis(d, ix, 1)
        order = near.argsort(1)
        far.append(np.sqrt(np.take_along_axis(near, order, 1)))
        rows.append(np.take_along_axis(ix, order, 1))
    return np.vstack(far), np.vstack(rows)


def read(path, area):
    tm = Transformer.from_crs(4326, 3765, always_xy=True)
    out = []
    with gzip.open(path, 'rt', encoding='utf-8') as f:
        rings = [json.loads(line)['geometry']['coordinates'][0] for line in f if line.strip()]
    ends = np.cumsum([len(r) for r in rings])
    xy = np.column_stack(tm.transform(*np.concatenate([np.asarray(r, float)[:, :2] for r in rings]).T))
    for r in np.split(xy, ends[:-1]):
        p = sh.Polygon(r)
        out.append(p if p.is_valid else max(sh.get_parts(sh.make_valid(p)), key=lambda q: q.area))
    out = np.array(out)
    out = out[sh.get_type_id(out) == 3]
    sh.prepare(area)
    return out[sh.covers(area, out)]


def excluded(xml):
    """Mapped places where a detected box is seldom a house, by the largest box to doubt."""
    tm = Transformer.from_crs(4326, 3765, always_xy=True)
    coords, ways, zones, limit = {}, {}, [], []

    def doubt(t):
        if t.get('landuse') == 'cemetery' or t.get('amenity') == 'grave_yard':
            return 1e9
        if t.get('natural') == 'water' or t.get('leisure') in {'pitch', 'swimming_pool', 'track'}:
            return 1e9
        if t.get('amenity') == 'parking' and t.get('parking', 'surface') == 'surface' and 'building' not in t:
            return 150
        if t.get('landuse') in {'railway', 'quarry', 'construction', 'landfill'}:
            return 150
        if t.get('landuse') in {'industrial', 'port'} or t.get('industrial'):
            return 80
        return 0

    for _, e in etree.iterparse(str(xml), events=('end',), tag=('node', 'way', 'relation'),
                                no_network=True, resolve_entities=False):
        k = int(e.get('id'))
        if e.tag == 'node':
            coords[k] = float(e.get('lon')), float(e.get('lat'))
        else:
            tags = {t.get('k'): t.get('v') for t in e.iter('tag')}
            m = doubt(tags)
            if e.tag == 'way':
                ways[k] = refs = [int(n.get('ref')) for n in e.iter('nd')]
                if m and len(refs) > 3 and refs[0] == refs[-1] and all(i in coords for i in refs):
                    zones.append(sh.Polygon([coords[i] for i in refs]))
                    limit.append(m)
            elif m and tags.get('type') == 'multipolygon':
                lines = [[coords[i] for i in ways.get(int(q.get('ref')), []) if i in coords]
                         for q in e.iter('member') if q.get('type') == 'way' and q.get('role') != 'inner']
                shell = sh.union_all(sh.get_parts(sh.polygonize([sh.LineString(v) for v in lines if len(v) > 1])))
                if not shell.is_empty:
                    zones.append(shell)
                    limit.append(m)
        e.clear()
        while e.getprevious() is not None:
            del e.getparent()[0]
    zones = sh.transform(np.array(zones), lambda p: np.column_stack(tm.transform(*p.T)))
    return sh.make_valid(zones), np.array(limit)


def greenery(satellite, polygons):
    """Share of each outline that is plainly leaves or grass (about 0.8 m per pixel)."""
    merc = Transformer.from_crs(3765, 3857, always_xy=True)
    shapes = sh.transform(polygons, lambda p: np.column_stack(merc.transform(*p.T)))
    tree = sh.STRtree(shapes)
    total, green = np.zeros(len(shapes) + 1), np.zeros(len(shapes) + 1)
    with rio.open(satellite) as ds:
        for y in range(0, ds.height, 8192):
            for x in range(0, ds.width, 8192):
                block = rio.windows.Window(x, y, min(8192, ds.width - x), min(8192, ds.height - y))
                ids = tree.query(sh.box(*ds.window_bounds(block)))
                if not len(ids):
                    continue
                h, w = math.ceil(block.height / 4), math.ceil(block.width / 4)
                mat = ds.window_transform(block) * Affine.scale(block.width / w, block.height / h)
                label = rasterize([(shapes[i], int(i + 1)) for i in ids], out_shape=(h, w), transform=mat, dtype='int32')
                rgba = ds.read(window=block, out_shape=(4, h, w))
                ok = (label > 0) & (rgba[3] > 128)
                r, g, b = rgba[:3, ok].astype('f4')
                total += np.bincount(label[ok], minlength=len(total))
                green += np.bincount(label[ok], weights=(g > r * 1.05) & (g > b * 1.08), minlength=len(total))
    return (green / np.maximum(total, 1))[1:]


def missing(path, area, known, agl, xml, satellite, log=print):
    """known: OSM outlines. agl: their median roof height above ground, NaN if unmeasured.
    Returns ids, outlines and likely heights, all in a repeatable order."""
    raw = read(path, area)
    log('Microsoft outlines in the region', len(raw))
    tree = sh.STRtree(known)
    size, base = sh.area(raw), sh.area(known)

    def overlap(p):
        i, j = tree.query(p, predicate='intersects')
        return i, j, sh.area(sh.intersection(p[i], known[j]))

    i, j, both = overlap(raw)
    same = (both > .45 * np.minimum(size[i], base[j])) & (size[i] > .7 * base[j]) & (size[i] < 1.5 * base[j]) & (base[j] > 50)
    seen = np.bincount(i, both, len(raw)) / size
    here = sh.get_coordinates(sh.centroid(raw[i[same]]))
    step = sh.get_coordinates(sh.centroid(known[j[same]])) - here
    _, near = nearest(here, here, 26)
    left = np.hypot(*(step - np.median(step[near[:, 1:]], 1)).T)
    log(f'Shared houses {len(step)}, offset {np.median(np.hypot(*step.T)):.2f} m, after alignment {np.median(left):.2f} m')

    keep = (seen < .2) & (size >= SMALLEST)
    p = raw[keep]
    _, near = nearest(here, sh.get_coordinates(sh.centroid(p)), 25)
    move = np.median(step[near], 1)
    n = sh.get_num_coordinates(p)
    p = sh.set_coordinates(p.copy(), sh.get_coordinates(p) + np.repeat(move, n, 0))
    size = sh.area(p)
    why = np.full(len(p), '', object)

    i, _, both = overlap(p)
    why[np.bincount(i, both, len(p)) > .1 * size] = 'already mapped'
    box = sh.minimum_rotated_rectangle(p)
    edge = np.array([np.hypot(*np.diff(sh.get_coordinates(b)[:3], axis=0).T) for b in box])
    why[edge.min(1) < 3] = 'narrow'
    zones, limit = excluded(xml)
    i, j = sh.STRtree(zones).query(sh.centroid(p), predicate='within')
    bad = size[i] < limit[j]
    why[i[bad]] = 'doubtful place'
    why[greenery(satellite, p) > .8] = 'greenery'
    # Two detections of one roof: keep the larger.
    i, j = sh.STRtree(p).query(p, predicate='intersects')
    twice = (size[i] < size[j]) | ((size[i] == size[j]) & (i > j))
    i, j = i[twice], j[twice]
    why[i[sh.area(sh.intersection(p[i], p[j])) > .3 * size[i]]] = 'twice'
    names, counts = np.unique(why.astype(str), return_counts=True)
    log('New outlines', dict(zip((k or 'kept' for k in names), counts.tolist())))
    p = p[why == '']

    # No survey samples exist here yet. Houses of about the same size nearby
    # are the best local evidence for height.
    ok = np.isfinite(agl) & (base >= SMALLEST)
    where, tall, wide = sh.get_coordinates(sh.centroid(known[ok])), agl[ok], np.log(base[ok])

    def guess(at, area, skip=0):
        far, near = nearest(where, at, 40)
        unlike = np.abs(wide[near] - np.log(area)[:, None]) * 260 + far
        if skip:
            unlike[:, 0] = np.inf
        pick = np.argsort(unlike, 1)[:, :9]
        return np.median(tall[np.take_along_axis(near, pick, 1)], 1)

    some = np.arange(0, len(where), 7)
    error = np.abs(guess(where[some], np.exp(wide[some]), 1) - tall[some])
    log('Height guess on measured houses, median and 90% error', np.percentile(error, [50, 90]).round(2).tolist())
    heights = guess(sh.get_coordinates(sh.centroid(p)), sh.area(p))
    return FIRST_ID + np.arange(len(p)), p, heights
