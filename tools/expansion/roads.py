"""Bake drivable Aleph centre lines and DGU longitudinal profiles into 384 m tiles.

From the game root run python tools/expansion/roads.py RIJEKA_SAMPLES ALEPH_CAPTURE.
Requires the local survey cache in RIJEKA_SAMPLES and Aleph's map.osm.
All geometry is generated locally. No satellite imagery is needed for this layer.
Bends are rounded by default (see bends.py). Add --sharp to keep the raw OSM
corners and --out FILE for a trial that leaves the game's own file alone.
"""
import argparse
from pathlib import Path
from collections import Counter, defaultdict
import gzip
import json
import math
import pickle
import sys
import subprocess
import re
import numpy as np
from lxml import etree

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('samples', type=Path)
parser.add_argument('capture', type=Path)
parser.add_argument('--sharp', action='store_true', help='do not round the bends')
parser.add_argument('--out', type=Path)
args = parser.parse_args()
root = args.samples
sys.path.insert(0, str(root.parent / 'packages'))
import shapely as sh
from pyproj import Transformer

target = Path('public/data/expansion')
target.mkdir(parents=True, exist_ok=True)
city = json.loads(Path('public/data/city.json').read_bytes())
meta = city['meta']
tile = 384


def game(lon, lat):
    return ((lon - meta['lon0']) * meta['kx'], (meta['lat0'] - lat) * meta['kz'])


inverse = Transformer.from_crs(3765, 4326, always_xy=True).transform


def to_game(coords):
    return np.column_stack(game(*inverse(*coords.T)))


def samples():
    refs = np.load(root / 'roads-links.npz')
    ix, prev, grid = (refs[k] for k in ['index', 'previous', 'grid'])
    h = np.empty(len(ix))
    h[ix >= 0] = np.load(root / 'roads-DTM.npy')[ix[ix >= 0]]
    if np.any(prev >= 0):
        old = np.loadtxt(root.parent / 'Korzo' / 'Korzo_points.csv', delimiter=',', skiprows=1, usecols=6)
        h[prev >= 0] = old[prev[prev >= 0]]
    on_grid = np.load(root / 'grid-DTM.npy')
    h[grid >= 0] = on_grid[grid[grid >= 0]]
    _, streets, *_ = pickle.loads((root / 'local-osm.bin').read_bytes())
    # DGU sample arrays preserve OSM way order. Interpolate along the correct way
    # rather than jumping across a switchback to the nearest point in plan.
    owner = refs['owner']
    assert np.all(owner[1:] >= owner[:-1])
    spans = np.searchsorted(owner, np.arange(len(streets) + 1))
    by_way = {w[0]: slice(a, b) for w, a, b in zip(streets, spans, spans[1:]) if b > a}
    xy = to_game(refs['coords'])
    # Some access roads and elevated ways have no centre-line survey.
    # Their approaches use the local terrain and closest at-grade road anchors.
    xyz = np.vstack([np.column_stack([xy, h]), np.column_stack([to_game(np.load(root / 'grid.npy')), on_grid])])
    assert np.isfinite(xyz).all()
    return by_way, xyz


def exits():
    anchors = []
    for edge in city['edges']:
        for p, q in zip(edge['pts'], edge['pts'][1:]):
            a, b = p[0], p[2]
            dx, dz = q[0] - a, q[2] - b
            for v, dv, lo, hi in [(a, dx, meta['x0'], meta['x1']), (b, dz, meta['z0'], meta['z1'])]:
                if abs(dv) < 1e-8:
                    continue
                for cut in (lo, hi):
                    u = (cut - v) / dv
                    if 0 <= u <= 1:
                        x, z = a + u*dx, b + u*dz
                        if meta['x0']-.001 <= x <= meta['x1']+.001 and meta['z0']-.001 <= z <= meta['z1']+.001:
                            scale = (1 if dv*(hi-lo) > 0 else -1) * (1 if cut == hi else -1) / math.hypot(dx,dz)
                            anchors.append((edge['way'], x, z, p[1] + (q[1] - p[1])*u, edge['w'], dx*scale, dz*scale))
    # The game adjusts city.json in the Ground constructor and then shapes
    # the true tyre surface from that profile. Use those heights at joins.
    values = subprocess.run(['node', 'tools/expansion/roads_rim.mjs'], input=json.dumps(anchors),
                            text=True, capture_output=True, check=True)
    heights = json.loads(values.stdout)
    assert len(heights) == len(anchors) and np.isfinite(heights).all()
    return [(way, x, z, y, w, grade) for (way, x, z, _, w, _, _), (y, grade) in zip(anchors, heights)]


def dist_core(x, z):
    return max(meta['x0'] - x, x - meta['x1'], meta['z0'] - z, z - meta['z1'])


# Car park lanes inside or on the roof of a building that is modelled as a landmark (Tower Center).
INDOORS = {48425284, 789342967, 789342968, 789342969, 789342980, 789342986, 789342987, 789342988}


def osm(path):
    nodes = {}
    kinds = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential',
             'unclassified', 'living_street', 'service'}
    for _, e in etree.iterparse(str(path), events=('end',), tag=('node', 'way', 'relation'),
                                no_network=True, resolve_entities=False):
        if e.tag == 'node':
            nodes[int(e.get('id'))] = game(float(e.get('lon')), float(e.get('lat')))
        elif e.tag == 'way':
            tags = {t.get('k'): t.get('v') for t in e.iter('tag')}
            cls = tags.get('highway', '')
            if (int(e.get('id')) not in INDOORS and cls.removesuffix('_link') in kinds and tags.get('area') != 'yes'
                    and tags.get('access') != 'private' and tags.get('service') != 'driveway'):
                coords = [nodes.get(int(n.get('ref'))) for n in e.iter('nd')]
                if len(coords) >= 2 and None not in coords:
                    yield int(e.get('id')), tags, coords
        e.clear()
        while e.getprevious() is not None:
            del e.getparent()[0]


def specs(tags):
    cls = tags['highway']
    highway = cls in ('motorway', 'trunk')
    link = cls.endswith('_link')
    one = tags.get('oneway', 'yes' if highway or tags.get('junction') == 'roundabout' else 'no') in ('yes', '1', 'true', '-1')
    small = cls in ('living_street', 'service')
    fallback = 1 if small or link or one and not highway else 2
    lane_tag = tags.get('lanes', '')
    lanes = max(1, min(5, int(lane_tag) if lane_tag.isdigit() else fallback))
    w = {'motorway': 10.2, 'trunk': 9.2, 'primary': 7.2, 'secondary': 6.7, 'tertiary': 6.3,
         'residential': 5.6, 'unclassified': 5.6, 'living_street': 4.3, 'service': 3.5}.get(cls, 4.6)
    if highway:
        w = (3.6 * lanes + (2.9 if cls == 'motorway' else 1.8)) if one else (3.5 * lanes + 1.6)
    elif lanes > 2 or one and lanes >= 2:
        w = 3.25 * lanes + .5
    elif lanes == 1 and not small:
        w = 4.25 if not link else 4.65
    elif tags.get('service') == 'parking_aisle':
        w = 3.2
    m = re.fullmatch(r'([0-9]+(?:[.,][0-9]+)?)\s*m?', tags.get('width', ''))
    if m:
        width = float(m.group(1).replace(',', '.'))
        if 2.3 < width < 22:
            w = width
    layer = 0
    if tags.get('bridge', 'no') != 'no':
        layer = 1
    elif tags.get('tunnel', 'no') not in ('no', 'building_passage') or tags.get('covered') == 'yes':
        layer = -1
    return round(w, 1), layer, tags.get('name') or tags.get('ref', ''), lanes, cls, int(one)


def collect():
    poly = sh.Polygon([game(lon, lat) for lon, lat in json.loads((root/'boundary.geojson').read_bytes())['geometry']['coordinates'][0]])
    core = sh.box(meta['x0'], meta['z0'], meta['x1'], meta['z1'])
    area = poly.difference(core)
    sh.prepare(area)
    features = []
    positions = {}
    inputs, samples_at, weight, road_class, deck = [], [], [], [], []
    starts, ends, limits = [], [], []
    stable = {}
    tangents = {}
    missing = []
    pins = exits()
    matched = set()
    survey, xyz = samples()
    for way, tags, coords in osm(args.capture/'map.osm'):
        line = sh.LineString(coords)
        if not area.intersects(line):
            continue
        clipped = line if area.contains(line) else area.intersection(line)
        w, layer, name, lanes, cls, one = specs(tags)
        if tags.get('oneway') == '-1':
            clipped = sh.reverse(clipped)
        loc, val = None, None
        if way in survey and not layer:
            chunk = xyz[survey[way]]
            loc = sh.line_locate_point(line, sh.points(chunk[:, :2]))
            val = chunk[:, 2]
            if np.any(np.diff(loc) < 0):
                order = loc.argsort()
                loc, val = loc[order], val[order]
        for piece in sh.get_parts(clipped):
            if piece.geom_type != 'LineString' or piece.length < .15:
                continue
            path = sh.get_coordinates(sh.segmentize(piece, 11.5))
            coords = np.round(path, 2)
            heights = np.interp(sh.line_locate_point(line, sh.points(path)), loc, val) if loc is not None else None
            ids = []
            near_w = w
            for j, (px, pz) in enumerate(coords.tolist()):
                if dist_core(px, pz) < .02:
                    # Align OSM exits to the city's handmade junction mouths.
                    k = min(range(len(pins)), key=lambda k: (pins[k][1]-px)**2 + (pins[k][2]-pz)**2 + (0 if pins[k][0] == way else 12))
                    old, x, z, y, width, tangent = pins[k]
                    if math.hypot(x-px, z-pz) < (12. if old == way else 2.3):
                        matched.add(k)
                        px, pz = round(x, 2), round(z, 2)
                        idx = positions.get((px, pz), len(positions))
                        stable[idx] = y
                        tangents[idx] = max(-.14,min(.14,tangent))
                        near_w = width
                idx = positions.setdefault((px, pz), len(positions))
                if ids and ids[-1] == idx:
                    continue
                if heights is None:
                    missing.append(len(inputs))
                inputs.append(idx)
                samples_at.append(heights[j] if heights is not None else 0.)
                weight.append(1. if heights is not None else .02 if layer else .3)
                road_class.append(0 if cls in ('service', 'living_street') else 1)
                deck.append(layer)
                if ids:
                    starts.append(ids[-1])
                    ends.append(idx)
                    limits.append(.103 if cls in ('motorway', 'trunk') or layer else .157 if cls in ('primary', 'secondary') else .245 if cls != 'service' else .285)
                ids.append(idx)
            if len(ids) > 1:
                features.append((way, ids, w, layer, name, lanes, cls, one, near_w))
    print('OSM ways', len(features), 'positions', len(positions), 'seam exits', len(matched), '/', len(pins),
          'lengths pending', Counter(q[3] for q in features))
    print('unmatched important game exits', [(p[0], tuple(round(v) for v in p[1:])) for i,p in enumerate(pins) if i not in matched and p[4]>=5])
    pos = np.asarray(list(positions))
    owner = np.asarray(inputs)
    values = np.asarray(samples_at)
    if missing:
        target = pos[owner[missing]]
        nearest = sh.STRtree(sh.points(xyz[:, :2])).nearest(sh.points(target))
        values[missing] = xyz[nearest, 2]
    h = np.bincount(owner, values*weight) / np.bincount(owner, weight)
    normal = np.bincount(owner, np.array(deck) == 0) > 0
    junction = np.bincount(owner, road_class) > 1
    a, b = np.array(starts), np.array(ends)
    lengths = np.linalg.norm(pos[b] - pos[a], axis=1)
    junction |= np.bincount(np.concatenate([a,b]), minlength=len(h)) >= 3
    return features, pos, a, b, lengths, np.asarray(limits), h, normal, junction, stable, tangents


def fit_connections(h, pos, a, b, lengths, limits, slopes):
    """Match both elevation and the incoming grade over several city blocks.

    Each shared junction has one unknown height, including where OSM split
    the road into different ways. Work in metres along the road network so a
    switchback on the next hillside is unaffected by a nearby join.
    """
    distance = np.full(len(h), np.inf)
    distance[list(slopes)] = 0.
    for _ in range(250):
        left = distance[a]+lengths
        right = distance[b]+lengths
        u = (left<distance[b]) & (left<370)
        v = (right<distance[a]) & (right<370)
        if not (u.any() or v.any()):
            break
        np.minimum.at(distance,b[u],left[u])
        np.minimum.at(distance,a[v],right[v])

    vertices = np.flatnonzero(distance < 370)
    lut = np.full(len(h),-1)
    lut[vertices] = np.arange(len(vertices))
    edges = np.flatnonzero((lut[a]>=0)&(lut[b]>=0))
    neighbors = defaultdict(list)
    for k in edges:
        i,j = a[k],b[k]
        neighbors[i].append((j,k))
        neighbors[j].append((i,k))

    # Minimize changes of grade along through roads. At each junction connect
    # the outgoing branch to the most nearly opposite incoming direction.
    triples = []
    left, right, goal, weight = [],[],[],[]
    for i,adj in neighbors.items():
        if i in slopes:
            for j,k in adj:
                left.append(i)
                right.append(j)
                goal.append(slopes[i]*lengths[k])
                weight.append(4.e6/max(1,lengths[k])**2)
            continue
        if len(adj)<2:
            continue
        pairs = set()
        for j,k in adj:
            candidates = [(np.dot(pos[j]-pos[i],pos[l]-pos[i])/(lengths[k]*lengths[m]),l,m)
                          for l,m in adj if l!=j]
            if not candidates:
                continue
            angle,l,m = min(candidates)
            if angle>-.53 and len(adj)>2:
                continue
            if (m,k) in pairs:
                continue
            pairs.add((k,m))
            # The survey becomes more authoritative away from the border.
            speed = min(limits[k], limits[m])
            radius = (60 if speed<=.16 else 40) * max(.09, 1.-max(0,distance[i]-70)/245)
            u,v = max(.25,lengths[k]),max(.25,lengths[m])
            triples.append((j,i,l,1/u,1/v, radius**4 * 2/(u+v)))

    # Matrix-free, diagonal-preconditioned conjugate gradient on height
    # corrections. This keeps the bake usable with NumPy alone.
    i,j,k,u,v,w = np.asarray(triples).T
    i,j,k = (lut[t.astype(int)] for t in (i,j,k))
    l,r = lut[left],lut[right]
    goal,weight = np.asarray(goal),np.asarray(weight)
    n = len(vertices)
    def total(ids, vals):
        return np.bincount(ids,vals,minlength=n)
    mass = .5*(total(lut[a[edges]],lengths[edges])+total(lut[b[edges]],lengths[edges]))
    mass = np.maximum(1,mass)
    fixed = (distance[vertices]==0) | (distance[vertices]>345)
    diag = mass + total(i,w*u*u) + total(k,w*v*v) + total(j,w*(u+v)**2) + total(l,weight)+total(r,weight)
    def apply(x):
        d = w*((x[i]-x[j])*u + (x[k]-x[j])*v)
        f = weight*(x[r]-x[l])
        y = total(i,d*u)+total(k,d*v)-total(j,d*(u+v))+total(r,f)-total(l,f)
        y[fixed] = 0
        return y
    residual = total(r,weight*goal)-total(l,weight*goal)-apply(h[vertices])
    residual[fixed] = 0
    p = residual/diag
    energy = residual@p
    correction = np.zeros(n)
    for _ in range(1600):
        if energy < 1.e-10:
            break
        t = apply(p)+mass*p
        step = energy/(p@t)
        correction += step*p
        residual -= step*t
        q = residual/diag
        value = residual@q
        p = q+(value/energy)*p
        energy = value
    print('Blended exits', len(slopes), 'shared road vertices', n, 'residual', round(energy,6))
    h[vertices] += correction


def profile(features, pos, a, b, lengths, limits, h, normal, junction, stable, tangents):
    # Span valleys and cut through ridges, including viaducts broken into many
    # OSM ways. A branch or a shared ground-level junction ends each span.
    deck = defaultdict(set)
    for way, ids, w, layer, *_ in features:
        if layer:
            for i, j in zip(ids, ids[1:]):
                deck[i].add(j)
                deck[j].add(i)
    anchors = {i for i in deck if normal[i] or len(deck[i]) != 2 or i in stable}
    pin = np.array(list(stable), dtype=int)
    h[pin] = list(stable.values())
    seen = set()
    for start in anchors:
        for i in deck[start]:
            key = (min(i,start), max(i,start))
            if key in seen:
                continue
            seen.add(key)
            span = [start, i]
            while i not in anchors:
                j = next(q for q in deck[i] if q != span[-2])
                seen.add((min(i,j), max(i,j)))
                span.append(j)
                i = j
            d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pos[span], axis=0), axis=1))]
            h[span] = np.interp(d, [0, d[-1]], [h[start], h[i]])
    from medians import level as level_pairs
    h = level_pairs(features, pos, h, a, b, lengths, pin)
    # Junctions inside tunnels have no surface sample at road level. Never
    # force the subterranean junction up onto the hill, nor a viaduct down
    # onto a crossing lane. Constrain interior deck heights at all such
    # overlaps before projecting admissible longitudinal grades.
    grade = []
    structures = []
    radii = np.zeros(len(h))
    mode = np.zeros(len(h), dtype=int)
    for way, ids, width, level, *_ in features:
        if level:
            mode[ids] = level
            radii[ids] = np.maximum(radii[ids], .5 * width)
            structures.extend(ids)
        else:
            grade.extend((u,v,.5 * width) for u, v in zip(ids,ids[1:]))
    upper = np.full(len(h), 1.e5)
    lower = np.full(len(h), -1.e5)
    q = np.unique(structures)
    q = q[~normal[q]]
    u,v,rw = np.asarray(grade).T
    u,v = u.astype(int),v.astype(int)
    index = sh.STRtree(sh.linestrings(pos[np.column_stack((u,v))]))
    k, m = index.query(sh.points(pos[q]), predicate='dwithin', distance=19.)
    j = q[k]
    a0, b0 = u[m], v[m]
    direction = pos[b0] - pos[a0]
    offset = pos[j] - pos[a0]
    along = np.clip(np.sum(offset*direction,axis=1) / np.sum(direction**2,axis=1),0,1)
    gap = np.linalg.norm(offset - direction * along[:,None],axis=1) - rw[m] - radii[j]
    # The same carriageway continues onto land at the deck end. This is
    # a ramp joint rather than a road passing under the structure.
    transitions = set(np.array(structures)[normal[structures]])
    at_end = np.isin(a0, list(transitions)) | np.isin(b0, list(transitions))
    # Neither does the other half of a dual carriageway beside the deck.
    heading = np.zeros((len(h),2))
    for way, ids, width, level, *_ in features:
        if level:
            step = np.gradient(pos[ids],axis=0) if len(ids)>1 else np.zeros((len(ids),2))
            heading[ids] = step/np.maximum(.01,np.linalg.norm(step,axis=1))[:,None]
    parallel = np.abs(np.sum(direction*heading[j],axis=1))/np.maximum(.01,np.linalg.norm(direction,axis=1))
    beside = (parallel > .94) & (gap+rw[m]+radii[j] > 5.)
    crosses = (gap < 1.) & ~at_end & ~beside
    road_y = h[a0] + (h[b0]-h[a0])*along
    i = crosses & (mode[j] < 0)
    np.minimum.at(upper, j[i], road_y[i]-6.25)
    i = crosses & (mode[j] > 0)
    np.maximum.at(lower, j[i], road_y[i]+5.85)
    upper[pin] = 1.e5
    lower[pin] = -1.e5
    h = np.maximum(.7, h)
    observed = h.copy()
    # Relax terrain outliers, averaging grades rather than coordinates. Lower
    # limits on high-speed roads. Project steep links back onto a bounded slope.
    w = 1. / np.maximum(.25, lengths)
    def accum(l, r):
        return np.bincount(a, l, minlength=len(h)) + np.bincount(b, r, minlength=len(h))
    weight = accum(w, w)
    norm = np.maximum(.01, weight)
    def relax(steps, ratio):
        for _ in range(steps):
            change = w*(h[b]-h[a])
            h[:] += .65 * accum(change, -change)/norm + ratio * (observed-h)
            h[pin] = list(stable.values())
    relax(8, .097)
    maxrise = limits * lengths
    for _ in range(45):
        diff = h[b]-h[a]
        correction = .47 * (diff-np.clip(diff, -maxrise, maxrise))
        bad = correction != 0
        if not np.any(bad):
            break
        h += accum(correction,-correction) / np.maximum(1, accum(bad, bad)*.5)
        h[pin] = list(stable.values())
    relax(4, 0)
    # Project onto the admissible grade envelopes. Relaxing a short service
    # loop next to a pinned motorway can otherwise leave a local cliff.
    def envelope(source):
        result = source.copy()
        for _ in range(300):
            d = result[b] - result[a]
            i, j = d > maxrise + .00001, d < -maxrise - .00001
            if not (i.any() or j.any()):
                break
            np.minimum.at(result, b[i], result[a[i]]+maxrise[i])
            np.minimum.at(result, a[j], result[b[j]]+maxrise[j])
        return result
    h = .5 * (envelope(h)-envelope(-h))
    low_deck = -envelope(-lower)
    high_tunnel = envelope(upper)
    h = np.clip(h, low_deck, high_tunnel)
    only = np.full(len(h), 1.e5)
    only[pin] = list(stable.values())
    top = envelope(only)
    only[pin] *= -1
    bottom = -envelope(only)
    h = np.clip(h, bottom, top)
    h[pin] = list(stable.values())
    # Spread vertical changes around structures over several spans. A hard
    # slope limit alone can leave a sharp crest that launches the car.
    smooth = np.isin(np.arange(len(h)), q)
    for _ in range(3):
        smooth[a[smooth[b]]] = True
        smooth[b[smooth[a]]] = True
    for _ in range(26):
        change = w*(h[b]-h[a])
        h += .56 * smooth * accum(change, -change)/norm
        h[pin] = list(stable.values())
    h = np.clip(.5*(envelope(h)-envelope(-h)), bottom, top)
    h[pin] = list(stable.values())
    fit_connections(h, pos, a, b, lengths, limits, tangents)
    h = np.clip(.5*(envelope(h)-envelope(-h)), bottom, top)
    h[pin] = list(stable.values())
    grade = np.abs(h[b]-h[a])/lengths
    print('Length km', round(lengths.sum()/1000), 'p50, p90, p99, max grade (%)', np.round(100*np.percentile(grade,[50,90,99,100]), 2),
          'm above 30%', round(lengths[grade>.30].sum()), 'median adjustment m', round(np.median(abs(h-observed)),2))
    if np.max(grade) > .3:
        for k in np.argsort(grade)[-3:]:
            print('Steep',pos[a[k]], pos[b[k]], round(h[a[k]],1),round(h[b[k]],1))
    assert np.isfinite(h).all()
    return h


def junction_surfaces(tiles):
    """Cut each ground-level junction into mutually exclusive road surfaces.

    Profiles on adjoining ways share a mitre, including changes in lane count.
    Store only exceptional vertices and cut polygons. Unaffected spans still
    render directly from the much smaller centre-line records.
    """
    rows = [r for roads in tiles.values() for r in roads if not r[1]]
    nodes = defaultdict(list)
    spans = []
    for r in rows:
        path = r[6]
        r.extend([{}, {}])
        for k, p in enumerate(path):
            if k and k+1 < len(path) and p[3]:
                continue
            for j in (k-1, k+1):
                if not 0 <= j < len(path):
                    continue
                q = path[j]
                length = math.hypot(q[0]-p[0], q[2]-p[2])
                nodes[p[0],p[2]].append((r,k,j,(q[0]-p[0])/length,(q[2]-p[2])/length))
    # Resolve the closest straight-through pair at an intersection. Ordinary
    # continuations where only the OSM way id changed do not interrupt paint.
    for arms in nodes.values():
        if len(arms)<2:
            continue
        scores = []
        for i,(r,k,j,dx,dz) in enumerate(arms):
            for m,(s,a,b,ex,ez) in enumerate(arms[:i]):
                dot = dx*ex+dz*ez
                if dot < (-.13 if len(arms)==2 else -.56):
                    scores.append((dot - (.65 if r[7]==s[7] else .34 if r[2] and r[2]==s[2] else 0), i, m))
        taken = set()
        for _,i,m in sorted(scores):
            if i in taken or m in taken:
                continue
            taken.update([i,m])
            r,k,j,dx,dz = arms[i]
            s,a,b,ex,ez = arms[m]
            w = round(.5*(r[0]+s[0]),2)
            d = max(.5,1-dx*ex-dz*ez)
            nx,nz = -(dz-ez)/d,(dx-ex)/d
            for direction,(road,start,end,*_) in ((1,arms[i]),(-1,arms[m])):
                sign = direction if end>start else -direction
                road[12][start] = [round(sign*nx,6),round(sign*nz,6),w]
                if len(arms)==2 and road[6][start][3]==0:
                    road[12][start].append(30)
    # Use the same end sections as the WebGL strip builder. Their intersections
    # are sparse, so spatially filter all pairs before invoking GEOS clipping.
    outlines, levels, rank = [],[],[]
    for row in rows:
        w,_,_,_,cls,_,path,way,before,after,_,seam = row[:12]
        priority = (0 if cls=='service' else 1 if cls in ('residential','living_street') else 2)
        last = None
        for k,p in enumerate(path):
            x,y,z = p[:3]
            if k in row[12]:
                nx,nz,width = row[12][k][:3]
            else:
                a = path[k-1] if k else before or p
                b = path[k+1] if k+1<len(path) else after or p
                d0 = math.hypot(x-a[0],z-a[2]) or 1
                d1 = math.hypot(b[0]-x,b[2]-z) or 1
                dx = (x-a[0])/d0+(b[0]-x)/d1
                dz = (z-a[2])/d0+(b[2]-z)/d1
                d = math.hypot(dx,dz) or 1
                dx,dz = dx/d,dz/d
                m = min(1.43,2/d) if a is not p and b is not p else 1
                nx,nz = -dz*m,dx*m
                if a is p or b is p:
                    if abs(x)==1370 and abs(dx)>.27:
                        nx,nz = 0,1/dx
                    elif z in (-832,776) and abs(dz)>.27:
                        nx,nz = -1/dz,0
                width = seam+(w-seam)*min(1,max(0,dist_core(x,z)/32))
            u,v = nx*width*.5,nz*width*.5
            edge = ((x-u,z-v),(x+u,z+v))
            if last:
                outlines.append([last[0],last[1],edge[1],edge[0]])
                spans.append((row,k))
                rank.append(priority*32+w)
                levels.append((path[k-1][1]+y)*.5)
            last=edge
    rank = np.asarray(rank)
    levels = np.asarray(levels)
    shapes = sh.polygons(np.asarray(outlines))
    invalid = np.flatnonzero(~sh.is_valid(shapes))
    shapes[invalid] = sh.buffer(shapes[invalid],0)
    tree = sh.STRtree(shapes)
    left,right = tree.query(shapes)
    keep = (left<right)&(np.abs(levels[left]-levels[right])<4)
    left,right = left[keep],right[keep]
    overlap = sh.intersection(shapes[left],shapes[right])
    keep = sh.area(overlap)>.0005
    # The inner edge of a tight bend may fold over by a few centimetres. That
    # is one carriageway, no crossing, so its kerb and paint carry on.
    for n in np.flatnonzero(keep):
        (r,k),(s,m) = spans[left[n]],spans[right[n]]
        if r is s and overlap[n].area<.8 and sum(math.dist(r[6][q][:3:2],r[6][q+1][:3:2]) for q in range(min(k,m),max(k,m)-1))<9:
            keep[n] = False
    i,j = left[keep],right[keep]
    winners = np.where(rank[i]>=rank[j],i,j)
    losers = i+j-winners
    cuts = defaultdict(list)
    for a,b in zip(losers,winners):
        cuts[a].append(b)
    for a in invalid:
        cuts[a]
    for a, colliders in cuts.items():
        road,k = spans[a]
        geom = shapes[a]
        if colliders:
            geom = geom.difference(sh.union_all(shapes[colliders]))
        patches = []
        for part in sh.get_parts(geom):
            if part.geom_type!='Polygon' or part.area<.004:
                continue
            rings = [np.round(sh.get_coordinates(ring)[:-1].reshape(-1),3).tolist()
                     for ring in [part.exterior,*part.interiors]]
            patches.append(rings)
        road[13][k] = patches
    print('Junction cut spans',len(cuts),'of',len(spans),flush=True)
    fill_gaps(tiles, nodes, spans, shapes, levels, tree)


def fill_gaps(tiles, nodes, spans, shapes, levels, tree):
    """Pave the notches that square road ends leave open at a junction.

    Arms that meet at an angle, or a lane that stops just short of the next
    one, leave a wedge without asphalt. Close the arms of each junction over
    up to 4 m and any other carriageway beside it over up to 1.5 m. Wider
    openings are real islands and medians, unless less than 4 m2 is left. The patches are kept in row[14] of
    the junction's widest arm; centre lines, widths and cuts stay as they are.
    """
    lines, half, height = [],[],[]
    for road in (r for roads in tiles.values() for r in roads if r[1]):
        for p, q in zip(road[6], road[6][1:]):
            lines.append(((p[0],p[2]),(q[0],q[2])))
            half.append(road[0]*.5+.4)
            height.append((p[1]+q[1])*.5)
    decks = sh.buffer(sh.linestrings(np.asarray(lines)), np.asarray(half), cap_style='flat')
    height = np.asarray(height)
    deck_tree = sh.STRtree(decks)
    by_row = defaultdict(list)
    for n,(row,k) in enumerate(spans):
        by_row[id(row)].append((k,n))
    outside = sh.box(*(np.array([meta['x0'],meta['z0'],meta['x1'],meta['z1']])+[-.02,-.02,.02,.02]))
    found, owners, around = [],[],[]
    for (x,z), arms in nodes.items():
        if len(arms)<2 or dist_core(x,z)<3:
            continue
        y = arms[0][0][6][arms[0][1]][1]
        reach = max(a[0][0] for a in arms)*.5+7
        node = sh.Point(x,z)
        near = tree.query(node.buffer(reach))
        flat = near[np.abs(levels[near]-y)<1.6]
        own = {n for row,k,j,*_ in arms for m,n in by_row[id(row)] if abs(m-max(k,j))<=6}
        base = sh.union_all(shapes[flat])
        joined = sh.union_all(shapes[[n for n in flat if n in own]])
        closed = [g.buffer(r,quad_segs=3).buffer(-r,quad_segs=3) for g,r in ((joined,2.),(base,.75))]
        gap = sh.union_all(closed).intersection(node.buffer(reach-1)).difference(base)
        other = near[np.abs(levels[near]-y)>=1.6]
        if len(other):
            gap = gap.difference(sh.union_all(shapes[other]))
        over = deck_tree.query(gap)
        over = over[np.abs(height[over]-y)<4.5]
        if len(over):
            gap = gap.difference(sh.union_all(decks[over]))
        gap = gap.difference(outside)
        for part in sh.get_parts(gap):
            if part.geom_type=='Polygon' and part.area>.01:
                found.append(part)
                owners.append((x,z))
        around.append((base,x,z))
    # Neighbouring junctions find the same notch. Pave it once.
    index = sh.STRtree(sh.points(np.asarray(owners)))
    patches = sh.get_parts(sh.union_all(np.asarray(found)))
    # What two junctions leave open in the middle of one wedge is no island.
    patch_tree, holes = sh.STRtree(patches), []
    for base,x,z in around:
        close = patch_tree.query(base, predicate='intersects')
        if not len(close):
            continue
        for part in sh.get_parts(sh.union_all([base,*patches[close]])):
            for ring in part.interiors if part.geom_type=='Polygon' else []:
                hole = sh.Polygon(ring)
                if .01<hole.area<4 and len(patch_tree.query(hole, predicate='dwithin', distance=.05)):
                    holes.append(hole)
    total = count = 0
    for part in sh.get_parts(sh.union_all([*patches,*holes])):
        part = part.simplify(.01)
        if part.geom_type!='Polygon' or part.area<.015:
            continue
        row,k,*_ = max(nodes[owners[index.nearest(part)]], key=lambda a:a[0][0])
        if len(row)==14:
            row.append([])
        row[14].append([k,[np.round(sh.get_coordinates(ring)[:-1].reshape(-1),3).tolist()
                           for ring in [part.exterior,*part.interiors]]])
        total += part.area
        count += 1
    print('Junction gaps paved',count,'square metres',round(total),flush=True)


def write(features, pos, h, junction, normal, crossing):
    result = defaultdict(list)
    totals = Counter()
    for way, ids, w, layer, name, lanes, cls, one, seam_w in features:
        coords = pos[ids]
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(coords, axis=0), axis=1))]
        totals[layer] += d[-1]
        # A new OSM way on the same road is no crossing. Keep the pavement and
        # the lane paint going there, however short the pieces of its bend are.
        marks = crossing[ids]
        space = np.minimum(d-np.maximum.accumulate(np.where(marks,d,-1000.)),
                           np.minimum.accumulate(np.where(marks,d,1e9)[::-1])[::-1]-d)
        points = [[x, round(y, 2), z, 0 if joint else min(30, max(1, round(dist)))]
                  for (x,z), y, dist, joint in zip(coords.tolist(), h[ids].tolist(), space.tolist(), junction[ids])]
        if layer:
            # Interior tunnel roofs keep the hill over them. At a real portal,
            # taper the terrain cut over the first 12 metres of roadway.
            fixed = normal[ids]
            portal = np.minimum(d-np.maximum.accumulate(np.where(fixed,d,-1000.)),
                                np.minimum.accumulate(np.where(fixed,d,1e9)[::-1])[::-1]-d)
            for p, r in zip(points, portal):
                p.append(min(100, round(float(r), 1)))
        tile_at = np.floor((coords[1:] + coords[:-1])/(2*tile)).astype(int)
        changes = np.flatnonzero(np.any(np.diff(tile_at,axis=0), axis=1)) + 1
        bounds = [0,*changes,len(points)-1]
        for i, j in zip(bounds, bounds[1:]):
            key = ','.join(map(str, tile_at[i]))
            # Adjacent spans keep their tangents and dash phase at tile edges.
            result[key].append([w, layer, name, lanes, cls, one, points[i:j+1], way,
                                points[i-1] if i else None, points[j+1] if j+1<len(points) else None,
                                round(float(d[i]), 2), seam_w])
    junction_surfaces(result)
    data = gzip.compress(json.dumps(result, ensure_ascii=False, separators=(',',':'), allow_nan=False).encode(), 6, mtime=0)
    (args.out or target/'roads.bin').write_bytes(data)
    print('Road tiles',len(result),'compressed bytes',len(data),'metres by layer', dict(totals))


if __name__ == '__main__':
    data = collect()
    features, pos, a, b = data[:4]
    normal, junction, stable = data[-4:-1]
    h = profile(*data)
    degree = np.bincount(np.concatenate([a, b]), minlength=len(h))
    if not args.sharp:
        from bends import smooth
        features, pos, h, junction, normal, _ = smooth(features, pos, h, junction, normal, degree, list(stable))
    from medians import separate
    features, pos = separate(features, pos, h, stable, (meta['x0'], meta['z0'], meta['x1'], meta['z1']))
    from settle import settle
    features, pos, h, normal, junction = settle(features, pos, h, normal, junction, stable, (meta['x0'], meta['z0'], meta['x1'], meta['z1']))
    crossing = np.r_[degree >= 3, np.zeros(len(h)-len(degree), dtype=bool)]
    write(features, pos, h, junction, normal, crossing)
