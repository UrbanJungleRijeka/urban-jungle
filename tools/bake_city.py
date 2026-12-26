"""Bake OSM + elevation into game data (1 unit = 1 metre, x=east, y=up, z=south).
Usage: python tools/bake_city.py   -> public/data/{city.json,heights.bin,wet.bin}"""
import json, math, re, sys, time
sys.stdout.reconfigure(encoding="utf8")
from collections import defaultdict
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd, sparse as sp
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
import shapely
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box
from shapely.ops import unary_union, polygonize, linemerge
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT/'tools/source', ROOT/'public/data'
OUT.mkdir(parents=True, exist_ok=True)
T0 = time.time()
def log(*a): print(f'[{time.time()-T0:5.1f}s]', *a, flush=True)

LAT0, LON0 = 45.3275, 14.4425
r = math.radians(LAT0)
KX = 111412.84*math.cos(r) - 93.5*math.cos(3*r)
KZ = 111132.95 - 559.82*math.cos(2*r)
def proj(lat, lon): return ((lon-LON0)*KX, -(lat-LAT0)*KZ)
CELL = 2.0
X0, Z0, NX, NZ = -1370.0, -832.0, 1371, 805
X1, Z1 = X0+(NX-1)*CELL, Z0+(NZ-1)*CELL
BOX = box(X0, Z0, X1, Z1)

els = json.load(open(SRC/'osm.json', encoding='utf8'))['elements']
ways = [e for e in els if e['type'] == 'way']; nodes = [e for e in els if e['type'] == 'node']
rels = [e for e in els if e['type'] == 'relation']
def tags(e): return e.get('tags', {})
def pts(g): return [proj(p['lat'], p['lon']) for p in g if p]
def num(v, d=None):
    m = re.match(r'\s*(-?\d+(?:[.,]\d+)?)', str(v)) if v is not None else None
    return float(m[1].replace(',', '.')) if m else d
def polys(g):
    if g is None or g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [p for q in getattr(g, 'geoms', []) for p in polys(q)]
def clean(p): return p if p.is_valid else shapely.make_valid(p)
def way_poly(w):
    p = pts(w.get('geometry', []))
    return clean(Polygon(p)) if len(p) >= 4 and w['nodes'][0] == w['nodes'][-1] else None
def rel_poly(R):
    o = [LineString(pts(m['geometry'])) for m in R['members'] if m['type']=='way' and m.get('role') != 'inner' and len(m.get('geometry') or []) > 1]
    i = [LineString(pts(m['geometry'])) for m in R['members'] if m['type']=='way' and m.get('role') == 'inner' and len(m.get('geometry') or []) > 1]
    O = unary_union(list(polygonize(unary_union(o)))) if o else None
    if O is None or O.is_empty: return None
    if i: O = O.difference(unary_union(list(polygonize(unary_union(i)))))
    return O
AREAS = [(tags(w), way_poly(w), w['id']) for w in ways] + [(tags(q), rel_poly(q), -q['id']) for q in rels if tags(q).get('type') in ('multipolygon', 'building')]
AREAS = [(t, p, i) for t, p, i in AREAS if p is not None and not p.is_empty and t]

# ---------- land / water ----------
coast = [LineString(pts(w['geometry'])) for w in ways if tags(w).get('natural') == 'coastline']
pieces = list(polygonize(unary_union(coast + [BOX.boundary])))
tree = STRtree(pieces); vote = np.zeros(len(pieces))
for c in coast:
    a = np.array(c.coords)
    for p, q in zip(a[:-1], a[1:]):
        d = q-p; L = np.hypot(*d)
        if L < .3: continue
        m = (p+q)/2; n = np.array([d[1], -d[0]])/L      # left of travel with z pointing south
        for s in (1, -1):
            P = Point(*(m+n*s*.1))
            for k in tree.query(P):
                if pieces[k].contains(P): vote[k] += s*L
land = unary_union([p for p, v in zip(pieces, vote) if v > 0])
log('land km2', round(land.area/1e6, 3), 'pieces', [(round(p.area), round(v)) for p, v in zip(pieces, vote) if p.area > 2000])
river = unary_union([p for t, p, i in AREAS if t.get('natural') == 'water' or t.get('waterway') == 'riverbank'] or [Polygon()]).intersection(BOX)
river = unary_union([q for q in polys(river) if q.area > 60])
land = clean(land.difference(river)); sea = BOX.difference(land).difference(river)
log('river', [round(q.area) for q in polys(river)], 'sea', round(sea.area))

# ---------- base terrain ----------
n = 2**15; tx, ty = range(17695, 17702), range(11743, 11748)
A = np.block([[np.array(Image.open(SRC/f'dem/{x}-{y}.png').convert('RGB')).astype(float)@np.array([256, 1, 1/256])-32768 for x in tx] for y in ty])
A = nd.gaussian_filter(A, 2.5); A = nd.maximum_filter(nd.minimum_filter(A, 13), 13)
gx, gz = np.meshgrid(X0+np.arange(NX)*CELL, Z0+np.arange(NZ)*CELL)
lat = LAT0-gz/KZ; lon = LON0+gx/KX; lr = np.radians(lat)
base = nd.map_coordinates(A, [((1-np.arcsinh(np.tan(lr))/math.pi)/2*n-ty[0])*256-.5, ((lon+180)/360*n-tx[0])*256-.5], order=1)
base = nd.gaussian_filter(base, 4)
# The survey is a surface model: in the dense core it includes roofs. Pull it to approximate street levels.
CTRL = [(45.3267,14.4421,5.0),(45.3262,14.4434,4.5),(45.3274,14.4405,5.0),(45.3278,14.4388,5.0),(45.3266,14.4398,2.4),(45.3256,14.4418,2.4),
 (45.3264,14.4418,3.4),(45.3252,14.4436,2.6),(45.3268,14.4434,6.0),(45.3280,14.4367,3.6),(45.3288,14.4345,3.6),(45.3278,14.4444,15.0),(45.3281,14.4449,17.0),
 (45.3257,14.4456,3.4),(45.3264,14.4467,3.2),(45.3248,14.4475,2.4),(45.3275,14.4485,5.0),(45.3287,14.4481,7.0),(45.3245,14.4413,2.2),(45.3308,14.4297,6.5),
 (45.3295,14.4426,32.0),(45.3301,14.4378,28.0),(45.3240,14.4445,2.3),(45.3289,14.4405,17.0),(45.3300,14.4330,8.0)]
num_, den = np.zeros_like(base), np.full_like(base, .12)
for la, lo, h in CTRL:
    x, z = proj(la, lo); i, j = int((z-Z0)/CELL), int((x-X0)/CELL)
    w = np.exp(-((gx-x)**2+(gz-z)**2)/(2*75**2)); num_ += w*(h-base[i, j]); den += w
base += num_/den
wetpt = shapely.contains_xy(sea.union(river), gx, gz)
seamask = shapely.contains_xy(sea, gx, gz)
idx = nd.distance_transform_edt(wetpt, return_distances=False, return_indices=True)
dsea = nd.distance_transform_edt(~seamask)*CELL
base = np.maximum(base, 1.9)
base = np.where(dsea < 60, np.minimum(base, 2.0+np.maximum(0, dsea-4)*.35+np.maximum(0, base-2)*np.clip(dsea/60, 0, 1)), base)
base = nd.gaussian_filter(base[idx[0], idx[1]], 2.5)
def sample(H, x, z): return nd.map_coordinates(H, [(np.asarray(z)-Z0)/CELL, (np.asarray(x)-X0)/CELL], order=1, mode='nearest')

# ---------- roads ----------
DRIVE = {'trunk':3.4,'trunk_link':3.4,'primary':3.3,'primary_link':3.4,'secondary':3.2,'secondary_link':3.3,'tertiary':3.1,'tertiary_link':3.1,'unclassified':2.9,'residential':2.8,'living_street':2.6,'service':2.7}
def width(t):
    h = t['highway']; one = t.get('oneway') in ('yes', '-1') or t.get('junction') == 'roundabout'
    lanes = num(t.get('lanes')); w = num(t.get('width'))
    if lanes is None: lanes = 1 if (one or h == 'service') else 2
    if w is None: w = lanes*DRIVE[h] + (.6 if h in ('primary','secondary','trunk') else .3) + (.9 if lanes == 1 and h != 'service' else 0)
    return max(2.8, min(w, 22)), int(max(1, lanes)), one
R = [w for w in ways if tags(w).get('highway') in DRIVE and tags(w).get('area') != 'yes' and len(w.get('geometry', [])) > 1]
use = defaultdict(int)
for w in R:
    for k, q in enumerate(w['nodes']): use[q] += 2 if k in (0, len(w['nodes'])-1) else 1
gnode = {}; NODES = []; EDGES = []
def gn(q, p):
    if q not in gnode: gnode[q] = len(NODES); NODES.append(p)
    return gnode[q]
SKIP = {'surface','source','source:maxspeed'}
for w in R:
    t = tags(w); P = pts(w['geometry']); ids = w['nodes']; W, L, one = width(t)
    if t.get('oneway') == '-1': P = P[::-1]; ids = ids[::-1]
    s = 0
    for k in range(1, len(P)):
        if use[ids[k]] > 1 or k == len(P)-1:
            seg = P[s:k+1]
            if LineString(seg).length > .2 and any(BOX.contains(Point(*p)) for p in seg):
                lay = int(num(t.get('layer'), 0) or 0); br = t.get('bridge', 'no') != 'no'; tu = t.get('tunnel', 'no') != 'no'
                if br and lay < 1: lay = 1
                if tu and lay > -1 and t.get('tunnel') != 'building_passage': lay = -1
                if not br and not tu: lay = 0
                EDGES.append(dict(a=gn(ids[s], seg[0]), b=gn(ids[k], seg[-1]), P=seg, way=w['id'], cls=t['highway'], w=round(W, 2), lanes=L, one=one, layer=lay,
                    bridge=br, tunnel=tu and t.get('tunnel') != 'building_passage', name=t.get('name', ''), ref=t.get('ref', ''), speed=int(num(t.get('maxspeed'), 50 if t['highway'] not in ('service','living_street') else 20)),
                    surface=t.get('surface', 'asphalt'), access=t.get('motor_vehicle', t.get('access', 'yes')), service=t.get('service', ''), turn=t.get('turn:lanes', ''),
                    lanesF=int(num(t.get('lanes:forward'), 0)), lanesB=int(num(t.get('lanes:backward'), 0)), busL=bool(t.get('lanes:bus') or t.get('busway') or t.get('bus:lanes'))))
            s = k
log('road edges', len(EDGES), 'nodes', len(NODES), 'km', round(sum(LineString(e['P']).length for e in EDGES)/1000, 2))

# resample + solve heights
var = [tuple(p) for p in NODES]; anchor = [None]*len(NODES)
for e in EDGES:
    ls = LineString(e['P']); m = max(1, int(math.ceil(ls.length/4)))
    ds = sorted(set([i*ls.length/m for i in range(m+1)]) | {ls.project(Point(*p)) for p in e['P']})
    ds = [d for i, d in enumerate(ds) if i == 0 or d-ds[i-1] > .4 or d == ds[-1]]
    if len(ds) > 2 and ds[-1]-ds[-2] < .4: ds.pop(-2)
    ids = [e['a']]
    for d in ds[1:-1]:
        p = ls.interpolate(d); ids.append(len(var)); var.append((p.x, p.y))
    ids.append(e['b']); e['ids'] = ids; e['ds'] = ds; e['ls'] = ls
V = np.array(var); N = len(V); dem = sample(base, V[:, 0], V[:, 1])
wd = np.full(N, .012); deck = np.zeros(N, bool); ground = np.zeros(N, bool)
for e in EDGES:
    (deck if e['layer'] else ground)[e['ids']] = True
wd[deck & ~ground] = 1e-6
I, J, D, B = [], [], [], []; row = 0
def eq(ix, co, rhs, w):
    global row
    s = math.sqrt(w)
    for i, c in zip(ix, co): I.append(row); J.append(i); D.append(c*s)
    B.append(rhs*s); row += 1
for i in range(N): eq([i], [1], dem[i], wd[i])
inc = defaultdict(list)
for e in EDGES:
    q, ds = e['ids'], e['ds']
    for k in range(1, len(q)-1):
        h1, h2 = ds[k]-ds[k-1], ds[k+1]-ds[k]
        eq([q[k-1], q[k], q[k+1]], [1/h1, -(1/h1+1/h2), 1/h2], 0, 14.)
    for k in range(len(q)-1): eq([q[k], q[k+1]], [1/(ds[k+1]-ds[k]), -1/(ds[k+1]-ds[k])], 0, .25)
    inc[e['a']].append((q[1], ds[1])); inc[e['b']].append((q[-2], ds[-1]-ds[-2]))
for v, L in inc.items():
    for a in range(len(L)):
        for b in range(a+1, len(L)):
            eq([L[a][0], v, L[b][0]], [1/L[a][1], -(1/L[a][1]+1/L[b][1]), 1/L[b][1]], 0, 1.5)
st = STRtree([e['ls'] for e in EDGES]); cross = []
for i, e in enumerate(EDGES):
    if e['layer'] <= 0: continue
    for j in st.query(e['ls'], predicate='crosses'):
        f = EDGES[j]
        if f['layer'] < e['layer'] and not {e['a'], e['b']} & {f['a'], f['b']}:
            for g in getattr(e['ls'].intersection(f['ls']), 'geoms', [e['ls'].intersection(f['ls'])]):
                if g.geom_type == 'Point':
                    near = lambda E: E['ids'][int(np.argmin([abs(d-E['ls'].project(g)) for d in E['ds']]))]
                    cross.append((near(e), near(f)))
active = set()
for it in range(5):
    M = sp.csr_matrix((D, (I, J)), shape=(row, N)); Y = spsolve((M.T@M).tocsc(), M.T@np.array(B))
    new = [c for c in cross if c not in active and Y[c[0]]-Y[c[1]] < 5.4]
    if not new: break
    for c in new: active.add(c); eq([c[0], c[1]], [1, -1], 5.8, 4.)
LIM = dict(trunk=.08, trunk_link=.09, primary=.11, primary_link=.12, secondary=.12, secondary_link=.13, tertiary=.15, unclassified=.18, residential=.2, living_street=.2, service=.24)
for it in range(14):   # cap grades: push offending segments back to the class limit, harder each round
    n_bad = 0
    for e in EDGES:
        lim = LIM.get(e['cls'], .2)
        for a, b, d1, d2 in zip(e['ids'], e['ids'][1:], e['ds'], e['ds'][1:]):
            g_ = (Y[b]-Y[a])/(d2-d1)
            if abs(g_) > lim*1.05: n_bad += 1; eq([b, a], [1/(d2-d1), -1/(d2-d1)], math.copysign(lim*.97, g_), 6.*(1+it))
    if not n_bad: break
    M = sp.csr_matrix((D, (I, J)), shape=(row, N)); Y = spsolve((M.T@M).tocsc(), M.T@np.array(B))
log('grade rounds', it, 'left', n_bad, 'max shift from survey', round(float(np.abs(Y-dem)[ground].max()), 1))
Y = np.maximum(Y, 1.6)
gr = [abs(Y[a]-Y[b])/max(.5, d2-d1) for e in EDGES for a, b, d1, d2 in zip(e['ids'], e['ids'][1:], e['ds'], e['ds'][1:])]
bad = sorted(((abs(Y[a]-Y[b])/max(.5, d2-d1), e['cls'], e['name'], round(V[a][0]), round(V[a][1]), e['layer']) for e in EDGES for a, b, d1, d2 in zip(e['ids'], e['ids'][1:], e['ds'], e['ds'][1:])), reverse=True)
log('steepest', bad[:12:2], 'main roads', [b for b in bad if b[1] in ('primary','secondary','tertiary','trunk')][:9:3])
log('crossings', len(cross), 'raised', len(active), 'grade p50/p95/max', *np.round(np.percentile(gr, [50, 95, 100]), 3))

# ---------- conform terrain to roads ----------
sx, sz, sy, shw = [], [], [], []
for e in EDGES:
    if e['layer']: continue
    d = np.arange(0, e['ls'].length+1, 1.5); p = shapely.get_coordinates(shapely.line_interpolate_point(e['ls'], d))
    sx += list(p[:, 0]); sz += list(p[:, 1]); sy += list(np.interp(d, e['ds'], Y[e['ids']])); shw += [e['w']/2]*len(d)
S = np.c_[sx, sz]; sy = np.array(sy); shw = np.array(shw); kt = cKDTree(S)
ii, jj = np.nonzero((gx > -1e9)); Q = np.c_[gx.ravel(), gz.ravel()]
dd, kk = kt.query(Q, k=16, distance_upper_bound=45, workers=8)
ok = np.isfinite(dd); kk = np.where(ok, kk, 0); edge = np.where(ok, np.maximum(0, dd-shw[kk]), 1e3); dm = edge.min(1)
wt = np.where(ok, np.exp(-((np.where(ok, dd, 1e3)-np.where(ok[:, :1], dd[:, :1], 0))/3.5)**2), 0); W_ = wt.sum(1); ry = np.where(W_ > 0, (wt*sy[kk]).sum(1)/np.maximum(W_, 1e-9), 0)
u = np.clip((dm-3.0)/16, 0, 1); u = u*u*(3-2*u); H = ry.reshape(base.shape)*(1-u.reshape(base.shape)) + base*u.reshape(base.shape)
H = np.where(dm.reshape(H.shape) > 500, base, H); H = nd.gaussian_filter(H, .7)
H = np.maximum(H, 1.5)
err = np.abs(sample(H, S[:, 0], S[:, 1])-sy); inb = (np.abs(S[:, 0]) < 1360) & (S[:, 1] > Z0+5) & (S[:, 1] < Z1-5)
log('terrain vs road error p95/max', *np.round(np.percentile(err[inb], [95, 100]), 3))

# ---------- buildings ----------
BL = []
for t, p, i in AREAS:
    if not ('building' in t or 'building:part' in t) or t.get('building') == 'no': continue
    if t.get('location') == 'underground' or (num(t.get('layer'), 0) or 0) < 0: continue
    for q in polys(p.intersection(BOX)):
        q = q.simplify(.15)
        if q.area > 6: BL.append((t, shapely.geometry.polygon.orient(q), i))
cent = np.array([[q.centroid.x, q.centroid.y] for _, q, _ in BL]); lv = np.array([num(t.get('building:levels'), np.nan) or np.nan for t, _, _ in BL])
known = np.nonzero(np.isfinite(lv) & (lv < 9))[0]; kb = cKDTree(cent[known])
CX = np.hypot(cent[:, 0]-30, (cent[:, 1]-60)*1.1)
buildings = []
for k, (t, q, i) in enumerate(BL):
    ty = t.get('building', t.get('building:part', 'yes')); ar = q.area; src = 'tag'
    L = lv[k]
    if not np.isfinite(L):
        src = 'est'
        if ty in ('shed','garage','garages','roof','service','kiosk','hut','toilets') or ar < 28: L = 1
        elif ty in ('house','detached','semidetached_house'): L = 2
        elif ty in ('warehouse','industrial'): L = 2
        else:
            d, j = kb.query(cent[k], k=6); w = 1/(d+8); L = max(1, round(float((lv[known[j]]*w).sum()/w.sum())))
            if ar < 70: L = min(L, 3)
    per = 3.7 if CX[k] < 420 and L < 8 else 3.1
    h = num(t.get('height')); h = h if h else L*per + (.8 if L > 1 else .2)
    if ty in ('church','cathedral','chapel') and not num(t.get('height')): h = max(h, min(18, 6+math.sqrt(ar)*.35))
    if ty == 'roof' and not num(t.get('height')): h = 4.5
    if ty in ('church','cathedral','chapel'): st_ = 'church'
    elif ty in ('warehouse','industrial'): st_ = 'industrial'
    elif ty in ('shed','garage','garages','roof','service','hut'): st_ = 'utility'
    elif L >= 8: st_ = 'tower'
    elif ty in ('house','detached','semidetached_house'): st_ = 'house'
    elif CX[k] < 620: st_ = 'historic'
    else: st_ = 'apartment' if L >= 4 else 'house'
    c = np.array(q.exterior.coords); hs = sample(H, c[:, 0], c[:, 1])
    rs = t.get('roof:shape') or ('flat' if st_ in ('tower','industrial','utility') or ar > 1400 or len(c) > 14 else 'hipped')
    buildings.append(dict(id=i, name=t.get('name', ''), type=ty, style=st_, levels=int(L), h=round(h, 2), minH=num(t.get('min_height'), 0), hsrc=src, roof=rs, roofH=num(t.get('roof:height')),
        color=t.get('building:colour'), roofColor=t.get('roof:colour'), mat=t.get('building:material'), part='building:part' in t, street=t.get('addr:street', ''), no=t.get('addr:housenumber', ''),
        y0=round(float(hs.min()), 2), y1=round(float(hs.max()), 2), area=round(ar), ring=[[round(a, 2), round(b, 2)] for a, b in c[:-1]],
        holes=[[[round(a, 2), round(b, 2)] for a, b in list(h_.coords)[:-1]] for h_ in q.interiors]))
solid = lambda t: t.get('building') not in (None, 'roof') and (num(t.get('min_height'), 0) or 0) < 3 and not (num(t.get('building:min_level'), 0) or 0)   # raised or open buildings keep the ground under them
bu = unary_union([q for t, q, _ in BL if solid(t)])
log('buildings', len(buildings))

# ---------- surfaces (disjoint polygons, ground level) ----------
import hashlib, pickle
_src = Path(__file__).read_text(encoding='utf8'); _sec = _src[_src.index('# ---------- surfaces'):_src.index('# ---------- points, lines')]
_key = hashlib.sha1((_sec + repr([(e['way'], e['w'], e['layer'], len(e['P'])) for e in EDGES]) + str(land.area) + str(len(BL)) + str(round(bu.area))).encode()).hexdigest()
_cf = SRC/'.surfaces.pkl'; _c = pickle.load(open(_cf, 'rb')) if _cf.exists() else {}
if _c.get('key') == _key: surf = _c['surf']
else:
    def buf(e, extra=0): return e['ls'].buffer(e['w']/2+extra, quad_segs=6)
    G = [e for e in EDGES if not e['layer']]
    road = unary_union([buf(e) for e in G]).buffer(1.5, quad_segs=5).buffer(-1.5, quad_segs=5).intersection(land)
    def area(f): return unary_union([p for t, p, _ in AREAS if f(t)] or [Polygon()]).intersection(land)
    def lines(f, w): return unary_union([LineString(pts(q['geometry'])).buffer(w(tags(q)) if callable(w) else w, cap_style='flat') for q in ways if f(tags(q)) and len(q.get('geometry', [])) > 1] or [Polygon()]).intersection(land)
    lvl0 = lambda t: t.get('bridge', 'no') == 'no' and t.get('tunnel', 'no') in ('no', 'building_passage') and not str(t.get('layer', '0')).startswith('-')
    parking = area(lambda t: t.get('amenity') == 'parking' and t.get('parking', 'surface') in ('surface', 'street_side', 'lane'))
    ped = area(lambda t: t.get('highway') in ('pedestrian','footway','platform') and lvl0(t) or t.get('place') == 'square').union(lines(lambda t: t.get('highway') == 'pedestrian' and t.get('area') != 'yes' and lvl0(t), 3.2))
    steps = lines(lambda t: t.get('highway') == 'steps' and lvl0(t), lambda t: (num(t.get('width'), 2.4))/2)
    side = unary_union([buf(e, 2.1) for e in G if e['cls'] not in ('service',)]).union(lines(lambda t: t.get('highway') in ('footway','path') and t.get('footway') != 'crossing' and lvl0(t), 1.2)).intersection(land)
    grass = area(lambda t: t.get('landuse') in ('grass','forest','meadow','cemetery','allotments') or t.get('leisure') in ('park','garden') or t.get('natural') in ('wood','scrub','grassland'))
    pitch = area(lambda t: t.get('leisure') in ('pitch','playground'))
    rail = lines(lambda t: t.get('railway') in ('rail','disused') and lvl0(t), 1.9)
    urban = Point(30, 90).buffer(560).union(area(lambda t: t.get('landuse') in ('industrial','commercial','retail','railway','construction')))
    surf = {}; taken = bu
    def take(k, g, m=.25):
        global taken
        g = clean(g).difference(taken).buffer(-m/4).buffer(m/4, join_style='mitre'); surf[k] = [q for q in polys(g) if q.area > .6]; taken = unary_union([taken, g])
    taken = Polygon(); take('road', road); taken = unary_union([taken, bu])
    for k, g in (('steps', steps), ('pedestrian', ped), ('sidewalk', side), ('parking', parking), ('pitch', pitch), ('rail', rail), ('grass', grass), ('paved', land.intersection(urban)), ('wild', land)): take(k, g)
    pickle.dump(dict(key=_key, surf=surf), open(_cf, 'wb'))
log('surfaces', {k: (len(v), round(sum(q.area for q in v))) for k, v in surf.items()})
rr = lambda c: [[round(a, 2), round(b, 2)] for a, b in list(c)[:-1]]
def out(ps, tol=.06): return [dict(ring=rr(q.exterior.coords), holes=[rr(h.coords) for h in q.interiors]) for q in (shapely.geometry.polygon.orient(x) for p in ps for x in polys(p.simplify(tol))) if q.area > .5]
yl = lambda x, z: round(float(sample(H, [x], [z])[0]), 2)

# ---------- points, lines ----------
eg = STRtree([e['ls'] for e in EDGES]); PT = []
KEYS = [('highway', {'crossing','traffic_signals','bus_stop','stop','give_way','street_lamp'}), ('natural', {'tree','shrub'}), ('amenity', None), ('shop', None), ('tourism', None), ('historic', None), ('barrier', {'gate','lift_gate','bollard','swing_gate','chain'}), ('man_made', None)]
for e in nodes:
    t = tags(e)
    for k, s in KEYS:
        if k in t and (s is None or t[k] in s):
            x, z = proj(e['lat'], e['lon'])
            if not BOX.contains(Point(x, z)): break
            o = dict(kind=k, type=t[k], x=round(x, 2), z=round(z, 2), y=yl(x, z)); 
            if t.get('name'): o['name'] = t['name']
            if k == 'highway':
                j = eg.query_nearest(Point(x, z), max_distance=12)
                if len(j):
                    E = EDGES[j[0]]; s_ = E['ls'].project(Point(x, z)); a, b = E['ls'].interpolate(max(0, s_-1)), E['ls'].interpolate(s_+1)
                    o.update(edge=int(j[0]), s=round(s_, 2), dir=round(math.atan2(b.y-a.y, b.x-a.x), 3), layer=E['layer'])
                for q in ('crossing','crossing:markings','direction','traffic_signals:direction'): 
                    if q in t: o[q] = t[q]
            if k == 'natural': 
                for q in ('leaf_type','species','genus','height'):
                    if q in t: o[q] = t[q]
            PT.append(o); break
LN = []
for w in ways:
    t = tags(w); g = w.get('geometry', [])
    k = next((k for k in ('barrier','railway') if k in t), None) or ('steps' if t.get('highway') == 'steps' else 'tree_row' if t.get('natural') == 'tree_row' else 'cliff' if t.get('natural') == 'cliff' else 'footbridge' if t.get('highway') in ('footway','pedestrian','cycleway') and t.get('bridge', 'no') != 'no' else None)
    if not k or len(g) < 2: continue
    P = pts(g); 
    if not LineString(P).intersects(BOX): continue
    LN.append(dict(kind=k, type=t.get(k, t.get('highway', '')), h=num(t.get('height')), w=num(t.get('width')), layer=int(num(t.get('layer'), 0) or 0), tunnel=t.get('tunnel', 'no') != 'no', bridge=t.get('bridge', 'no') != 'no', count=num(t.get('step_count')), pts=[[round(x, 2), yl(x, z), round(z, 2)] for x, z in P]))
# river surface: ground at the banks minus 3 m, never below the sea
rv = []
for q in polys(river):
    for z_ in np.arange(Z0, Z1, 25):
        for c in polys(q.intersection(box(X0, z_, X1, z_+25))):
            f = lambda x, z: round(max(0., float(sample(H, [x], [z])[0])-3.2), 2) 
            lo = lambda z: max(0., float(np.percentile(sample(H, np.linspace(c.bounds[0], c.bounds[2], 9), np.full(9, z)), 20))-3.2)
            a, b = lo(z_), lo(z_+25); o = out([c])
            for s in o: s.update(z0=float(z_), y0=round(a, 2), y1=round(b, 2)); rv.append(s)
res = [dict(only=[m['ref'] for m in q['members'] if m.get('role') in ('from','to','via')], type=tags(q).get('restriction', '')) for q in rels if tags(q).get('type') == 'restriction']
edges = []
for e in EDGES:
    y = Y[e['ids']]; P = V[e['ids']]
    edges.append({k: e[k] for k in ('a','b','way','cls','w','lanes','one','layer','bridge','tunnel','name','ref','speed','surface','access','service','turn','lanesF','lanesB')} | dict(len=round(e['ls'].length, 2), pts=[[round(float(a), 2), round(float(b), 2), round(float(c), 2)] for (a, c), b in zip(P, y)]))
city = dict(meta=dict(name='Rijeka', lat0=LAT0, lon0=LON0, kx=KX, kz=KZ, x0=X0, z0=Z0, x1=X1, z1=Z1, cell=CELL, nx=NX, nz=NZ, attribution='© OpenStreetMap contributors (ODbL); elevation: Terrain Tiles (Mapzen/AWS)'),
    nodes=[[round(float(V[i, 0]), 2), round(float(Y[i]), 2), round(float(V[i, 1]), 2)] for i in range(len(NODES))], edges=edges, buildings=buildings, surfaces={k: out(v) for k, v in surf.items()},
    land=out(polys(land)), sea=out(polys(sea)), river=rv, points=PT, lines=LN, restrictions=res)
json.dump(city, open(OUT/'city.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
np.round((H+10)*200).clip(0, 65535).astype('<u2').tofile(OUT/'heights.bin')
(wetpt).astype('u1').tofile(OUT/'wet.bin')
log('written MB', round((OUT/'city.json').stat().st_size/1e6, 2))

# ---------- overview picture for humans/agents ----------
from PIL import ImageDraw
S_ = 1.0; im = Image.new('RGB', (int((X1-X0)*S_), int((Z1-Z0)*S_)), '#2b5d7a'); dr = ImageDraw.Draw(im)
f = lambda ring: [((x-X0)*S_, (z-Z0)*S_) for x, z in ring]
COL = dict(wild='#5f7a4a', paved='#8d8a84', grass='#6f9a4f', pitch='#b0764a', rail='#6b5d52', parking='#6e6e76', sidewalk='#b5b0a6', pedestrian='#d8c9a8', steps='#c48f6a', road='#3a3a3f')
for k in ('wild','paved','grass','pitch','rail','parking','sidewalk','pedestrian','steps','road'):
    for p in city['surfaces'][k]:
        mk = Image.new('L', im.size); md = ImageDraw.Draw(mk); bb = [int(v) for v in (*map(min, zip(*f(p['ring']))), *map(max, zip(*f(p['ring']))))]
        if not p['holes']: dr.polygon(f(p['ring']), fill=COL[k]); continue
        md.polygon(f(p['ring']), fill=255)
        for h in p['holes']: md.polygon(f(h), fill=0)
        im.paste(COL[k], (0, 0), mk)
BC = dict(historic='#d9a066', house='#c9785a', apartment='#b7a7c9', tower='#e04b4b', industrial='#7f8fa6', utility='#999999', church='#ffffff')
for b in buildings: dr.polygon(f(b['ring']), fill=BC[b['style']], outline='#222')
for e in edges: dr.line([((p[0]-X0), (p[2]-Z0)) for p in e['pts']], fill='#ff3' if e['bridge'] else '#f0f' if e['tunnel'] else '#111', width=2)
im.save(ROOT/'docs/map_overview.png')
hs = np.clip((H-H.min())/(H.max()-H.min()), 0, 1); g_ = np.hypot(*np.gradient(H, CELL)); Image.fromarray((np.dstack([hs, np.clip(g_, 0, 1), wetpt*.6])*255).astype('u1')).save(ROOT/'docs/height_overview.png')
for nm, la, lo in (('Korzo',45.3267,14.4421),('Riva',45.3256,14.4418),('Jadranski',45.3278,14.4388),('SvVid',45.3278,14.4444),('Titov',45.3275,14.4485),('Trsat',45.3319,14.4553),('Station',45.3303,14.4312)): print(nm, yl(*proj(la, lo)), end=' | ')
log('done')
