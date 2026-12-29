"""Filter Aleph footprints and fit them to the local DGU samples, for the streamed world.
After roads.py, run from project root:
python tools/expansion/buildings.py PATH_TO_DGU PATH_TO_ALEPH --footprints PATH_TO_MICROSOFT_FILE
The footprints option adds houses that OSM lacks, see footprints.py.

Inputs use the same local-osm.bin order as the roofs-links.npz DGU sampler.
Coordinates in buildings.bin are decimetres in the game's original frame.
"""
import argparse
import collections
import gzip
import json
import math
import pickle
from pathlib import Path
import re
import sys
import time


def read_industrial_context(xml):
    # A refinery vessel may be mapped as building=yes + man_made=storage_tank,
    # only as man_made, or as the unlabelled neighbour of other vessels.
    keys = {'height', 'building:levels', 'roof:shape', 'roof:colour', 'roof:height',
            'roof:material', 'building:material', 'tower:type', 'man_made', 'industrial',
            'building:use', 'content', 'substance', 'product', 'amenity', 'shop', 'office'}
    utm = Transformer.from_crs(4326, 3765, always_xy=True)
    def project_shape(poly):
        return sh.transform(poly, lambda p: np.column_stack(utm.transform(*p.T)))
    out, coords, ways = {}, {}, {}
    works, retail, extra = [], [], []
    def add(raw, tags, k):
        for p in sh.get_parts(raw if raw.is_valid else sh.make_valid(raw)):
            if p.geom_type != 'Polygon' or p.area < 3:
                continue
            if tags.get('landuse') in {'industrial', 'railway', 'port'} or tags.get('industrial') in {
                'refinery', 'shipyard', 'port', 'factory', 'warehouse', 'depot', 'gas', 'oil'
            }:
                works.append(p)
            if tags.get('landuse') in {'commercial', 'retail'}:
                retail.append(p)
            made = tags.get('man_made')
            if made in {'storage_tank', 'silo', 'chimney'} and 'building' not in tags:
                extra.append((k, p, made, ''))

    for _, node in etree.iterparse(str(xml), events=('end',), tag=('node', 'way', 'relation'),
                                   no_network=True, resolve_entities=False):
        k = int(node.get('id'))
        if node.tag == 'node':
            coords[k] = (float(node.get('lon')), float(node.get('lat')))
        else:
            tags = {t.get('k'): t.get('v') for t in node.iter('tag')}
            if node.tag == 'way':
                refs = [int(nd.get('ref')) for nd in node.iter('nd')]
                ways[k] = refs
            else:
                k = -k
            if 'building' in tags or 'man_made' in tags:
                out[k] = {key: tags[key] for key in keys if key in tags}
            land = tags.get('landuse') in {'industrial', 'commercial', 'retail', 'railway', 'port'}
            additional = 'building' not in tags and tags.get('man_made') in {'storage_tank', 'silo', 'chimney'}
            if land or additional or 'industrial' in tags:
                if node.tag == 'way':
                    if len(refs) >= 4 and refs[0] == refs[-1] and all(i in coords for i in refs):
                        poly = sh.Polygon([coords[i] for i in refs])
                        add(project_shape(poly), tags, k)
                elif tags.get('type') == 'multipolygon':
                    rings = {'outer': [], 'inner': []}
                    for m in node.iter('member'):
                        if m.get('type') == 'way':
                            refs = ways.get(int(m.get('ref')), [])
                            if len(refs) > 1 and all(i in coords for i in refs):
                                role = 'inner' if m.get('role') == 'inner' else 'outer'
                                rings[role].append(sh.LineString([coords[i] for i in refs]))
                    shell, holes = [sh.union_all(sh.get_parts(sh.polygonize(v))) for v in rings.values()]
                    if not shell.is_empty:
                        add(project_shape(shell.difference(holes)), tags, k)
        node.clear()
        while node.getprevious() is not None:
            del node.getparent()[0]
    return out, works, retail, extra


def classify_use(original, tags, onsite, shopfront, shape, spectral):
    made = tags.get('man_made', '')
    use = tags.get('building:use', '')
    substance = tags.get('content') or tags.get('substance') or tags.get('product')
    circ = 4 * math.pi * shape.area / (shape.length ** 2)
    if made == 'chimney' or original == 'chimney':
        return 'stack'
    if made in {'storage_tank', 'silo'} or original in {'storage_tank', 'silo'}:
        if made == 'silo' or original == 'silo':
            return 'bin' if circ > .8 else 'grain_works'
        return 'petroleum' if substance in {'oil', 'gas', 'fuel', 'gasoline', 'petroleum', 'diesel'} else 'tank'
    if original in {'yes', 'industrial', 'service'} and circ > .85 and len(shape.exterior.coords) >= 8:
        # Rounded chapels, fortifications and cisterns share a plan with a
        # storage tank. Require industrial context to assign refinery fittings.
        return 'tank' if (onsite or original == 'industrial') and made != 'tower' else 'rotunda'
    if original in {'parking', 'static_caravan'}:
        return 'industrial'
    if tags.get('industrial') or made in {'works', 'reservoir_covered'} or use in {'industrial', 'warehouse'}:
        return 'industrial'
    if original in {'yes', 'service', 'construction'}:
        if onsite and shape.area > 36:
            return 'industrial'
        if tags.get('shop') or tags.get('office') or (shopfront and shape.area > 210 and spectral[1] < .18):
            return 'commercial'
        if tags.get('amenity') in {'school', 'university', 'college', 'hospital'}:
            return 'school'
    return original


def vessel(kind, tags, area, spectral, samples, seed):
    # Short or zero DGU returns are common on reflective caps and open tanks.
    # Use credible measurements first, then tagged heights, then vessel size.
    diameter = math.sqrt(4 * area / math.pi)
    count, red, light = spectral
    stack = kind == 'stack'
    silo = kind == 'bin'
    upper = 260 if stack else 50 if silo else 34
    lower = 9 if stack else min(7, diameter * .39) if silo else min(5.2, diameter * .34)
    agl = samples[:, 1] - samples[:, 0]
    ok = (agl >= lower) & (agl <= upper)
    ht = numeric(tags.get('height'))
    if not lower <= ht <= upper:
        ht = min(90, max(19, diameter * 8.5)) if stack else (
            min(24, max(10, diameter * .55)) if silo else min(17, max(4.4, diameter * .57)))
    if ok.any():
        ht = float(np.median(agl[ok]))
    tint = 1 if count < 3 else int(light > 88) + int(light > 130) + int(light > 168)
    roof = 0 if stack else 2
    rust = red > .32 and count >= 4
    style = 11 if stack else 10 if silo else 9 if rust else 8
    crown = 0 if stack else min(ht * .2, diameter * (.073 if silo else .039))
    return [style, round(ht * 10), 1, roof, tint, round(100 * red), round(crown * 10)], ok.any()


def measure(dgu, polygons):
    samples = np.load(dgu / 'roofs-links.npz')
    ix, old, grid, owner, xy = (samples[k] for k in ('index', 'previous', 'grid', 'owner', 'coords'))
    assert np.all((ix >= 0).astype(int) + (old >= 0) + (grid >= 0) == 1)
    if np.any(old >= 0):
        prior = np.loadtxt(dgu.parent / 'Korzo' / 'Korzo_points.csv', delimiter=',', skiprows=1, usecols=(6, 7))
    data = []
    for j, field in enumerate(('DTM', 'DSM')):
        v = np.empty(len(ix))
        v[ix >= 0] = np.load(dgu / ('roofs-' + field + '.npy'))[ix[ix >= 0]]
        v[grid >= 0] = np.load(dgu / ('grid-' + field + '.npy'))[grid[grid >= 0]]
        if np.any(old >= 0):
            v[old >= 0] = prior[old[old >= 0], j]
        data.append(v)
    # The first sample is near the centre, subsequent ones spread to corners.
    # Fit the sloping roof as a function of distance to the eaves.
    pts = sh.points(xy)
    boundary = sh.boundary(polygons)
    distances = sh.distance(pts, boundary[owner])
    assert np.mean(sh.covers(polygons[owner], pts)) > .995, 'roof samples do not match these OSM features'
    assert np.isfinite(data).all() and np.all(np.diff(owner) >= 0)
    cuts = np.searchsorted(owner, np.arange(len(polygons) + 1))
    return np.column_stack((data[0], data[1], distances)), cuts


def classify(satellite, polygons):
    # Sample aggregates in the COG's 8x overview (about 1.7 m per pixel).
    # Bounded batches avoid decoding the full 9.45 billion-pixel capture.
    merc = Transformer.from_crs(3765, 3857, always_xy=True)
    shapes = sh.transform(polygons, lambda p: np.column_stack(merc.transform(*p.T)))
    with rio.open(satellite) as ds:
        if ds.crs.to_epsg() != 3857 or ds.count < 4:
            raise ValueError('Aleph source should be a Web Mercator RGBA mosaic')
        lookup = sh.STRtree(shapes)
        m = len(shapes)
        count = np.zeros(m + 1)
        tile = np.zeros(m + 1)
        bright = np.zeros(m + 1)
        shift = 8
        step = 8192
        for y in range(0, ds.height, step):
            for x in range(0, ds.width, step):
                block = rio.windows.Window(x, y, min(step, ds.width - x), min(step, ds.height - y))
                ids = lookup.query(sh.box(*ds.window_bounds(block)))
                if not len(ids):
                    continue
                rows, cols = math.ceil(block.height / shift), math.ceil(block.width / shift)
                mat = ds.window_transform(block) * Affine.scale(block.width / cols, block.height / rows)
                label = rasterize([(shapes[i], int(i + 1)) for i in ids], out_shape=(rows, cols),
                                  transform=mat, dtype='int32')
                rgba = ds.read(window=block, out_shape=(4, rows, cols))
                valid = (label > 0) & (rgba[3] > 128)
                a, b, c = rgba[:3, valid].astype(np.float32)
                # Mask green occlusions and very dark shadow.
                use = ~((b > a * 1.06) & (b > c * 1.09)) & ((a + b + c) > 102)
                clay = (a > b * 1.14) & (a > c * 1.22) & (a > 73) & (a - b > 17)
                key = label[valid][use]
                count += np.bincount(key, minlength=m + 1)
                tile += np.bincount(key, weights=clay[use], minlength=m + 1)
                bright += np.bincount(key, weights=(a[use] + b[use] + c[use]) / 3, minlength=m + 1)
    # Export material decisions only. No imagery in the game data.
    return np.column_stack((count, tile / np.maximum(count, 1), bright / np.maximum(count, 1)))[1:]


def numeric(value):
    match = re.match(r'^\s*(\d+(?:[.,]\d+)?)', value or '')
    return float(match.group(1).replace(',', '.')) if match else 0.


def estimate(kind, tags, area, observation, samples, seed):
    if kind in {'tank', 'petroleum', 'stack', 'bin'}:
        return vessel(kind, tags, area, observation, samples, seed)
    n, red, light = observation
    roof = tags.get('roof:shape', '')
    material = tags.get('roof:material', '')
    known_tile = material in {'roof_tiles', 'tiles', 'clay_tiles'} or tags.get('roof:colour') in {'red', 'orange'}
    metal = material in {'metal', 'sheet_metal', 'zinc', 'steel', 'aluminium'}
    floors = min(40, round(numeric(tags.get('building:levels'))))
    height = numeric(tags.get('height'))
    roof_h = numeric(tags.get('roof:height'))
    tower = tags.get('tower:type') in {'bell_tower', 'clock'} or kind in {'tower', 'lighthouse'}
    church = kind in {'church', 'chapel', 'monastery'}
    utility = kind in {'garage', 'garages', 'shed', 'barn', 'hut', 'transformer_tower', 'service'} or area < 27
    factory = kind in {'industrial', 'warehouse', 'storage', 'hangar', 'sports_hall', 'sports_centre', 'grain_works'}
    campus = kind in {'school', 'university', 'college', 'hospital', 'kindergarten'}
    shop = kind in {'retail', 'commercial', 'shopping_mall', 'market_hall', 'supermarket'}
    resident = kind in {'residential', 'apartments', 'dormitory', 'hotel', 'hospital'}
    above = samples[:, 1] - samples[:, 0]
    ok = (above > 1.65) & (above < 104)
    if tower:
        ok = (above > 1.65) & (above < 249)
    if ok.any():
        test = np.sort(above[ok])
        h = float(test[len(test) // 2])
        spread = test[-1] - test[0] if len(test) > 1 else 2.
    else:
        h = height if 2 <= height <= 115 else floors * 3.2 if floors else 3.1 if utility else 7
        spread = 2.
    # DGU's roof minus terrain estimate prevails, with OSM as a fallback for
    # sparse samples. In particular, avoid turning a tree beside a shed into a tower.
    if utility and h > 8:
        h = min(h, 4.2 + area / 150)
        ok[:] = False
    if floors and (h < 2 * floors or h > floors * 6 + 3) and np.count_nonzero(ok) <= 2:
        h = floors * 3.2
        ok[:] = False
    if h > 78 and not (tower or floors >= 21):
        h = min(h, 78 if area > 210 else 24)
        ok[:] = False
    factory |= kind == 'yes' and area > 590 and h < 13 and red < .19
    tiled = known_tile or (red > .19 and n >= 3)
    pitched = tiled or (n < 4 and not (factory or resident or utility)) or (red >= .1 and spread > 1 and area < 320)
    if tower or church:
        pitched = True
    if roof:
        if roof in {'hipped', 'pyramidal', 'gabled', 'half-hipped', 'mansard', 'round', 'onion'}:
            pitched = True
        elif roof in {'flat', 'skillion'}:
            pitched = False
    if area > 3000 and not tiled:
        pitched = False
    # 0 flat concrete, 1 terracotta hip, 2 steel roof, 3 clay gable, 4 spire.
    if tower:
        code = 4
    elif pitched:
        code = 2 if (metal or (not tiled and not church and n > 3)) else 3 if roof == 'gabled' or (not roof and seed % 7 < 2) else 1
    else:
        code = 0
    pitch = .42 if code in {1, 3} else .26 if code == 2 else 1.28 if code == 4 else 0.
    if code and np.count_nonzero(ok) >= 4 and not tower:
        # A robust estimate from core vs eave heights, regularised to the district.
        q = samples[ok]
        dd = q[:, 2]
        low, high = dd.argmin(), dd.argmax()
        if dd[high] - dd[low] > 2.1:
            raw = (q[high, 1] - q[low, 1]) / (dd[high] - dd[low])
            pitch = .65 * pitch + .35 * min(.68, max(.18, raw))
    cap = min(10, max(1.0, roof_h)) if roof_h else min(7, h * .30) if tower else min(4.5, max(1.2, h * .32))
    if ok.any():
        q = samples[ok]
        levels = q[:, 1] - np.minimum(cap, q[:, 2] * pitch)
        h = float(np.median(levels) - np.median(q[:, 0]))
    elif code:
        h -= min(cap, .11 * h)
    h = max(2.4, h)
    if kind == 'rotunda':
        style = 13
    elif church or tower:
        style = 6
    elif factory and area >= 44:
        style = 4
    elif campus and h > 4:
        style = 12
    elif utility or h < 3.9:
        style = 5
    elif shop or kind == 'office' or tags.get('building:material') == 'glass':
        style = 7
    elif h > 24:
        style = 3
    elif resident or h > 12 or (area > 260 and h > 8.5):
        style = 2
    elif kind in {'castle', 'civic', 'government'} or (h > 8 and tiled and area > 120):
        style = 1
    else:
        style = 0
    tint = 1 if n < 3 else int(light > 88) + int(light > 130) + int(light > 168)
    if floors and 2.4 < h / floors < 5.3:
        storeys = floors
    else:
        storeys = max(1, round(h / (3.65 if style == 1 else 3.1)))
    if style in {4, 5, 6, 13}:
        storeys = 1
    return [style, round(h * 10), storeys, code, tint, round(pitch * 100), round(cap * 10)], ok.any()

def road_clearance():
    # Match the driven road widths and the seam with the hand-built centre.
    # Retain houses over buried tunnels and clear open portals and bridges.
    src = Path('public/data/expansion/roads.bin')
    road_tiles = json.loads(gzip.decompress(src.read_bytes()))
    lanes, clear = [], []
    # Most underground sections have plenty of rock above them. At chalet
    # basements, shallow portals or building passages, allow extra clearance
    # for the collision skirt and any terrain smoothing on the approach.
    meta = json.loads(src.with_name('region.json').read_bytes())
    raw = gzip.decompress(src.with_name('terrain.bin').read_bytes())
    dem = np.frombuffer(raw, '<i2', count=meta['nx'] * meta['nz']).reshape(meta['nz'], meta['nx'])

    def buried(p):
        ix = round((p[0] - meta['x0']) / meta['step'])
        iz = round((p[2] - meta['z0']) / meta['step'])
        return dem[iz, ix] / 10 - p[1]


    for group in road_tiles.values():
        for row in group:
            width, layer, _, _, _, _, pts = row[:7]
            width = max(width, row[11] or width)
            band = .5 * width + .32
            if layer < 0:
                for a, b in zip(pts, pts[1:]):
                    if min(a[4], b[4]) <= 12 or min(buried(a), buried(b)) < 18:
                        lanes.append(sh.LineString([(a[0], a[2]), (b[0], b[2])]))
                        clear.append(band)
            else:
                lanes.append(sh.LineString([(p[0], p[2]) for p in pts]))
                clear.append(band)
    margins = sh.buffer(lanes, clear, quad_segs=5, join_style='round')
    # The notches paved between road ends at a junction, see fill_gaps in roads.py.
    notches = [sh.Polygon(np.reshape(rings[0], (-1, 2))) for group in road_tiles.values() for row in group
               for _, rings in (row[14] if len(row) > 14 else [])]
    margins = np.concatenate([margins, sh.buffer(notches, .32, quad_segs=2)])
    return margins, sh.STRtree(margins)


def run(dgu, aleph, outlines=None, out=None):
    start = time.monotonic()

    def log(*args):
        print(f'{time.monotonic()-start:6.1f}s', *args, flush=True)

    city = json.loads(Path('public/data/city.json').read_text(encoding='utf-8'))
    meta = city['meta']
    core = sh.box(meta['x0'], meta['z0'], meta['x1'], meta['z1'])
    old = [sh.Polygon(b['ring'], b['holes']) for b in city['buildings'] if b['type'] != 'ship']
    old_ids = {abs(b['id']) for b in city['buildings']}
    old_index = sh.STRtree(old)
    capture = json.loads((aleph / 'manifest.json').read_bytes())
    if capture['state'] != 'complete':
        raise ValueError('Aleph capture incomplete')
    # Only use a trusted, locally generated OSM geometry cache from the DGU job.
    with (dgu / 'local-osm.bin').open('rb') as f:
        buildings, _, _, _ = pickle.load(f)
    polygons = np.array([b[1] for b in buildings])
    obs, offsets = measure(dgu, polygons)
    log('DGU samples', len(obs), 'for', len(buildings), 'polygons')
    tags, works, shopping, supplemental = read_industrial_context(aleph / 'map.osm')
    grid = np.load(dgu / 'grid.npy')
    terrain, surface = np.load(dgu / 'grid-DTM.npy'), np.load(dgu / 'grid-DSM.npy')
    points = sh.points(grid)
    grid_index = sh.STRtree(points)
    extra_samples, extra_offsets = [], []
    for _, p, _, _ in supplemental:
        ix = grid_index.query(p, predicate='contains')
        extra_samples.extend(zip(terrain[ix], surface[ix], sh.distance(points[ix], p.boundary)))
        extra_offsets.append(len(obs) + len(extra_samples))
    if supplemental:
        obs = np.vstack((obs, np.asarray(extra_samples).reshape(-1, 3)))
        offsets = np.concatenate((offsets, extra_offsets))
        buildings += supplemental
        polygons = np.array([b[1] for b in buildings])
    inferred = len(buildings)
    if outlines:
        from footprints import missing
        def typical(rows):
            above = rows[:, 1] - rows[:, 0]
            above = above[above > 1.65]
            return np.median(above) if len(above) else np.nan

        agl = np.array([typical(obs[a:b]) for a, b in zip(offsets, offsets[1:])])
        boundary = sh.transform(sh.Polygon([(lon, lat) for lat, lon in capture['polygon']]),
                                lambda p: np.column_stack(Transformer.from_crs(4326, 3765, always_xy=True).transform(*p.T)))
        ids, fresh, likely = missing(outlines, boundary, polygons, agl, aleph / 'map.osm', aleph / 'satellite.tif', log)
        # heights.py measures these outlines. Its samples, or a 32 m survey
        # point on the roof, beat the estimate from the neighbours.
        np.save(dgu / 'added-outlines.npy', sh.to_wkb(fresh).astype('S'))
        ends, found, roofs, fine_index = [], [], 0, None
        if (dgu / 'added-roofs.npz').exists():
            with np.load(dgu / 'added-roofs.npz') as f:
                fine = np.column_stack((f['coords'], f['ground'], f['surface']))
            fine = fine[np.isfinite(fine).all(1)]
            spots = sh.points(fine[:, :2])
            fine_index = sh.STRtree(spots)
            # Level with the ground everywhere: a pool, quay, yard or parked cars.
            i, j = fine_index.query(fresh, predicate='intersects')
            top = np.full(len(fresh), -np.inf)
            np.maximum.at(top, i, fine[j, 3] - fine[j, 2])
            standing = ~np.isfinite(top) | (top >= 1.65)
            log('Nothing standing on', int((~standing).sum()), 'new outlines')
            ids, fresh, likely = ids[standing], fresh[standing], likely[standing]
        for p in fresh:
            ix = grid_index.query(p, predicate='contains')
            before = len(found)
            found.extend(zip(terrain[ix], surface[ix], sh.distance(points[ix], p.boundary)))
            if fine_index is not None:
                ix = fine_index.query(p, predicate='intersects')
                found.extend(zip(fine[ix, 2], fine[ix, 3], sh.distance(spots[ix], p.boundary)))
            ends.append(len(obs) + len(found))
            roofs += len(found) > before
        obs = np.vstack((obs, np.asarray(found).reshape(-1, 3)))
        offsets = np.concatenate((offsets, ends))
        tags.update((int(k), {'height': f'{h:.2f}'}) for k, h in zip(ids, likely))
        buildings += [(int(k), p, 'yes', '') for k, p in zip(ids, fresh)]
        polygons = np.array([b[1] for b in buildings])
        log('Measured new roofs', roofs, 'of', len(fresh), 'with', len(found), 'samples')
    centres = sh.point_on_surface(polygons)
    onsite = np.zeros(len(centres), bool)
    shopfront = np.zeros(len(centres), bool)
    for zones, hits in ((works, onsite), (shopping, shopfront)):
        hits[sh.STRtree(zones).query(centres, predicate='within')[0]] = True
    log('Industrial areas', len(works), 'buildings', int(onsite.sum()), 'extra structures', len(supplemental))
    # Added houses must not change how an OSM building is read or kept.
    spectral = classify(aleph / 'satellite.tif', polygons[:inferred])
    if len(polygons) > inferred:
        spectral = np.vstack((spectral, classify(aleph / 'satellite.tif', polygons[inferred:])))
    log('Satellite coverage', int(np.count_nonzero(spectral[:, 0])), 'footprints')
    log('Map tags', len(tags))
    transform = Transformer.from_crs(3765, 4326, always_xy=True)

    def convert(points):
        lon, lat = transform.transform(*points.T)
        return np.column_stack(((lon - meta['lon0']) * meta['kx'], (meta['lat0'] - lat) * meta['kz']))

    aoi = sh.Polygon([((lon - meta['lon0']) * meta['kx'], (meta['lat0'] - lat) * meta['kz'])
                      for lat, lon in capture['polygon']])
    polys = sh.transform(polygons, convert)
    margins, streets = road_clearance()
    all_polys = sh.STRtree(polys)
    land = json.loads(Path('public/data/expansion/region.json').read_text(encoding='utf-8'))['land']
    coast = sh.union_all([sh.make_valid(sh.Polygon(rings[0], rings[1:])) for rings in land])
    sh.prepare(coast)
    sh.prepare(core)
    sh.prepare(aoi)
    avoid = {'ship', 'ruins', 'shelter', 'carport', 'collapsed', 'roof', 'bridge', 'city_gate'}
    stats = collections.Counter()
    result = collections.defaultdict(list)
    for k, (osm, _, kind, _) in enumerate(buildings):
        if abs(osm) in old_ids:
            stats['original id'] += 1
            continue
        if kind in avoid:
            stats['non-solid'] += 1
            continue
        p = polys[k]
        if k >= inferred and (core.intersects(p) or not coast.contains(p)):
            stats['new, sea or original area'] += 1
            continue
        if core.intersects(p):
            if core.contains(p.representative_point()) or any(
                p.intersection(old[j]).area > 0.6 for j in old_index.query(p)
            ):
                stats['original area'] += 1
                continue
            p = p.difference(core)
        if not aoi.covers(p):
            p = p.intersection(aoi)
        overlaps = all_polys.query(p, predicate='intersects')
        if any((polys[j].area > p.area + 1 or (j < k and polys[j].area >= p.area - 1))
               and p.intersection(polys[j]).area >= .94 * p.area for j in overlaps if j != k and (j < inferred or k >= inferred)):
            stats['nested'] += 1
            continue
        close = streets.query(p, predicate='intersects')
        if len(close):
            before = p.area
            p = p.difference(sh.union_all(margins[close]))
            if k >= inferred and p.area < .65 * before:
                stats['new, on a road'] += 1
                continue
            if before > p.area + .05:
                stats['setback'] += 1
        p = sh.set_precision(p.simplify(.12, preserve_topology=True), .1)
        if p.is_empty or p.area < 6:
            stats['small/road'] += 1
            continue
        # The largest piece survives when the only other piece is a tiny cut.
        parts = [q for q in sh.get_parts(p) if q.geom_type == 'Polygon' and q.area >= max(6, p.area * .018)]
        if not parts:
            stats['sliver'] += 1
            continue
        seed = (abs(osm) * 2654435761 + 15485863 * k) & 0x7fffffff
        use = classify_use(kind, tags.get(osm, {}), onsite[k], shopfront[k], polygons[k], spectral[k])
        features, measured = estimate(use, tags.get(osm, {}), p.area, spectral[k],
                                      obs[offsets[k]:offsets[k + 1]], seed)

        def ring(r):
            return np.rint(np.asarray(r.coords)[:-1] * 10).astype(np.int32).ravel().tolist()

        for piece in parts:
            q = orient(piece, sign=1)
            shell = ring(q.exterior)
            holes = [ring(h) for h in q.interiors if sh.Polygon(h).area > 5]
            x, z = q.representative_point().coords[0]
            key = f'{math.floor(x / 384)},{math.floor(z / 384)}'
            # Location and outline in decimetres, relative heights in decimetres.
            result[key].append([seed, *features, round(x * 10), round(z * 10), shell, *holes])
            stats['output'] += 1
            stats['new'] += k >= inferred
            if features[0] in {4, 8, 9, 10, 11, 12}:
                stats[{4:'hall', 8:'tank', 9:'rusted', 10:'silo', 11:'chimney', 12:'campus'}[features[0]]] += 1
            stats['measured' if measured else 'fallback'] += 1
            if spectral[k, 0] > 0:
                stats['observed colour'] += 1
            stats[['flat', 'hip', 'steel', 'gable', 'spire'][features[3]]] += 1
    log('Tiles', len(result), 'max density', max(map(len, result.values())), dict(stats))
    assert stats['output'] > .85 * len(buildings) and stats['observed colour'] > .9 * stats['output']
    data = gzip.compress(json.dumps(result, separators=(',', ':'), allow_nan=False).encode(), compresslevel=8, mtime=0)
    out = out or Path('public/data/expansion/buildings.bin')
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix('.tmp')
    tmp.write_bytes(data)
    tmp.replace(out)
    log(out, len(data), 'bytes')


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('dgu', type=Path)
    args.add_argument('aleph', type=Path)
    args.add_argument('--footprints', type=Path, help='Microsoft outlines, .csv.gz')
    args.add_argument('--out', type=Path, help='write elsewhere, for a trial')
    arg = args.parse_args()
    # Optional local wheels installed by the DGU extraction scripts.
    for path in (arg.dgu.parent / 'packages', arg.dgu / 'gislibraries', arg.dgu / 'gislibraries' / 'compat'):
        if path.is_dir():
            sys.path.insert(0, str(path))
    import numpy as np
    import shapely as sh
    from shapely.geometry.polygon import orient
    from lxml import etree
    from pyproj import Transformer
    import rasterio as rio
    from rasterio.features import rasterize
    from affine import Affine
    run(arg.dgu, arg.aleph, arg.footprints, arg.out)
