"""Round the bends of the baked road network in plan.

OSM draws a curve as a few straight chords. Every corner of such a chain shows
up as an edge in the asphalt, the kerb and the pavement. This step runs after
the longitudinal profiles are solved, so heights are read back along the
original chain and every junction, dead end and city exit keeps its height.

* A vertex used by one road only becomes a circular arc.
* Where OSM merely starts a new way, both halves share one arc.
* At a real junction the node stays put and the through road curves into it.
"""
from collections import defaultdict
import math
import numpy as np

STEP = math.radians(8)      # largest turn left at one vertex of an arc
SLACK = .15                 # survey jitter removed between fixed nodes, m
CUT = 1.3                   # usual distance an arc may cut inside a corner, m
MAX_CUT = 4.                # the same for corners tighter than the road is wide
SEAM = 5.                   # straight length kept at the handmade centre, m


def turn(u, v):
    return math.atan2(u[0]*v[1]-u[1]*v[0], u[0]*v[0]+u[1]*v[1])


def unit(p, q):
    d = q-p
    return d/max(1e-9, math.hypot(*d))


def corners(xy, fixed):
    """Douglas-Peucker which never drops a fixed vertex."""
    keep = sorted({0, len(xy)-1, *np.flatnonzero(fixed).tolist()})
    result, stack = set(keep), list(zip(keep, keep[1:]))
    while stack:
        i, j = stack.pop()
        if j-i < 2:
            continue
        p, d = xy[i], xy[j]-xy[i]
        n = math.hypot(*d)
        q = xy[i+1:j]-p
        if n < 1e-6:
            off = np.hypot(*q.T)
        else:
            t = np.clip(q@d/n**2, 0, 1)
            off = np.hypot(*(q-t[:, None]*d).T)
        k = int(off.argmax())
        if off[k] > SLACK:
            k += i+1
            result.add(k)
            stack += [(i, k), (k, j)]
    return sorted(result)


def wanted(angle, width):
    """Tangent length of the arc this corner should get, without neighbours."""
    half = min(abs(angle), math.radians(170))/2
    if half < math.radians(2.5):              # nobody sees a corner this flat
        return 0.
    cut = 1/math.cos(half)-1
    radius = max(CUT/cut, min(MAX_CUT/cut, .5*width+1.4))
    return min(radius, 140.)*math.tan(half)


def arc(p, u, v, t, shared):
    """Points from p-u*t to p+v*t with their tangent-chain position -t..t."""
    angle = turn(u, v)
    radius = t/math.tan(abs(angle)/2)
    # Pieces under 60 cm only cost memory: the outer kerb is round without them.
    n = max(1, min(math.ceil(abs(angle)/STEP), int(radius*abs(angle)/.6)))
    n += n % 2 if shared else 0                   # two ways meet in the middle
    side = math.copysign(1, angle)
    start = p-u*t
    centre = start+side*radius*np.array([-u[1], u[0]])
    a = side*abs(angle)*np.arange(n+1)/n
    r = start-centre
    pts = centre+np.column_stack([r[0]*np.cos(a)-r[1]*np.sin(a), r[0]*np.sin(a)+r[1]*np.cos(a)])
    return pts, np.linspace(-t, t, n+1)


def ease(p, along, tangent, t):
    """Leave a straight at distance t and reach the fixed node p on tangent."""
    n = max(2, math.ceil(2.2*abs(turn(along, tangent))/STEP))
    s = np.arange(n)/n
    start = p-along*t
    h00, h10, h01, h11 = 2*s**3-3*s**2+1, s**3-2*s**2+s, 3*s**2-2*s**3, s**3-s**2
    pts = h00[:, None]*start+h10[:, None]*t*along+h01[:, None]*p+h11[:, None]*t*tangent
    return pts, -t*(1-s)


def smooth(features, pos, h, junction, normal, degree, pinned):
    pos = pos.astype(float).copy()
    chains, arms = [], defaultdict(list)
    for f, (way, ids, w, layer, name, *_) in enumerate(features):
        ids = np.asarray(ids)
        xy = pos[ids]
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(xy, axis=0).T))]
        fixed = (degree[ids] != 2) | np.isin(ids, pinned)
        at = corners(xy, fixed)
        chains.append((ids, d, at, xy[at]))
        for k, i in enumerate(at):
            for j in (k-1, k+1):
                if 0 <= j < len(at):
                    arms[ids[i]].append((f, k, j, unit(xy[i], xy[at[j]]), w, name, way))
    # Decide what happens at each node: (kind, tangent length, partner direction)
    want, sharp, plan = {}, {}, {}
    pinned = set(np.asarray(pinned).tolist())
    for node, links in arms.items():
        if node in pinned or len(links) < 2:
            continue
        pairs = []
        for i, a in enumerate(links):
            for b in links[:i]:
                score = float(a[3]@b[3])
                same = .65 if a[6] == b[6] else .34 if a[5] and a[5] == b[5] else 0
                pairs.append((score-same, score, i, links.index(b)))
        used = set()
        for _, score, i, j in sorted(pairs, key=lambda q: q[0]):
            if i in used or j in used:
                continue
            a, b = links[i], links[j]
            angle = turn(-a[3], b[3])
            w = max(a[4], b[4])
            if len(links) == 2:
                t, kind = wanted(angle, w), 'arc'
            elif score < -.5 and abs(angle) > math.radians(4):
                t, kind = min(14., max(5., 1.3*w)), 'ease'
            else:
                continue
            used |= {i, j}
            if t > 0:
                for x, y in ((a, b), (b, a)):
                    want[x[0], x[1], x[2]] = t
                    sharp[x[0], x[1], x[2]] = math.tan(min(1.4, abs(angle)/2))
                    plan[x[0], x[1], x[2]] = (kind, node, y[3], (y[0], y[1], y[2]))
    # Neighbouring bends share the straight between them so that both get the
    # same radius. A wide sweep must not squeeze the hairpin next to it.
    room = {}
    for f, (ids, d, at, xy) in enumerate(chains):
        for k in range(len(at)-1):
            n = math.hypot(*(xy[k+1]-xy[k]))
            free = .985*n-(SEAM if ids[at[k]] in pinned else 0)-(SEAM if ids[at[k+1]] in pinned else 0)
            p, q = (f, k, k+1), (f, k+1, k)
            a, b = want.get(p, 0.), want.get(q, 0.)
            free = max(0., free)
            if a+b > free:
                part = free*sharp.get(p, 0)/(sharp.get(p, 0)+sharp.get(q, 0))
                a, b = (a, free-a) if a < part else (free-b, b) if b < free-part else (part, free-part)
            room[p], room[q] = a, b
    length = {}
    for key, (kind, _, _, other) in plan.items():
        length[key] = min(room[key], room[other]) if kind == 'arc' else room[key]
    # Shared arcs move the node where one way ends and the next begins.
    curves, tight = {}, []
    for key, (kind, node, out, other) in plan.items():
        t = length[key]
        if t < .5:
            continue
        f, k, j = key
        p = chains[f][3][k]
        back = unit(p, chains[f][3][j])
        if kind == 'ease':
            tangent = unit(np.zeros(2), out-back)
            curves[key] = ease(p, -back, tangent, t)
        else:
            if (key > other) and other in curves:
                pts, s = curves[other][2:]
                pts = pts[::-1]
            else:
                pts, s = arc(p, -back, out, t, f != other[0])
                radius = t/max(1e-9, math.tan(abs(turn(-back, out))/2))
                tight.append((radius-.5*features[f][2], abs(turn(-back, out)), *p))
            m = len(pts)//2
            curves[key] = (pts[:m], s[:m], pts, s)
    moved = {}
    for key, (kind, node, _, _) in plan.items():
        if kind == 'arc' and key in curves and node not in moved:
            pts = curves[key][2]
            if len(pts) % 2:
                moved[node] = np.round(pts[len(pts)//2], 2)
    # Rebuild all chains. Heights come from the same distance on the old one.
    xy_new, h_new, junction_new, normal_new = [], [], [], []
    count = len(pos)
    for node, p in moved.items():
        pos[node] = p
    result = []
    for f, row in enumerate(features):
        ids, d, at, xy = chains[f]
        old = h[ids]
        out = [int(ids[0])]
        def add(p, dist):
            nonlocal count
            p = np.round(p, 2)
            last = pos[out[-1]] if out[-1] < len(pos) else xy_new[out[-1]-len(pos)]
            if math.hypot(*(p-last)) < .4:
                return
            xy_new.append(p)
            h_new.append(float(np.interp(dist, d, old)))
            junction_new.append(False)
            normal_new.append(not row[3])
            out.append(count)
            count += 1
        for k in range(len(at)-1):
            i, j = at[k], at[k+1]
            p, q = xy[k], xy[k+1]
            n = math.hypot(*(q-p))
            rate = (d[j]-d[i])/max(n, 1e-9)
            lead = curves.get((f, k, k+1))
            tail = curves.get((f, k+1, k))
            t0 = length.get((f, k, k+1), 0) if lead else 0
            t1 = length.get((f, k+1, k), 0) if tail else 0
            if lead:
                for a, s in list(zip(*lead[:2]))[::-1]:
                    add(a, d[i]-s*rate)
            for m in range(i+1, j):
                s = (d[m]-d[i])/rate
                if t0+1.5 < s < n-t1-1.5:
                    add(p+(q-p)*s/n, d[m])
            if tail:
                for a, s in zip(*tail[:2]):
                    add(a, d[j]+s*rate)
            end = int(ids[j])
            # A free corner without an arc, or any fixed or shared node.
            last = out[-1]
            if last >= len(pos) and math.hypot(*(pos[end]-xy_new[last-len(pos)])) < .4:
                out.pop()
            whole = tail and len(tail) > 2 and len(tail[2]) % 2 == 0
            if end != out[-1] and not whole:
                out.append(end)
        result.append((row[0], out, *row[2:]))
    pos = np.vstack([pos, np.asarray(xy_new).reshape(-1, 2)])
    h = np.r_[h, h_new]
    tight = np.asarray(tight)
    print('Rounded bends', len(tight), 'junction approaches', sum(k == 'ease' for k, *_ in plan.values())//2,
          'inner edge under 0.3 m radius', int((tight[:, 0] < .3).sum()),
          'moved up to', round(max((math.hypot(*(p-q)) for p, q in ((moved[n], chains[l[0][0]][3][l[0][1]])
                                    for n, l in arms.items() if n in moved)), default=0), 2), 'm')
    return result, pos, h, np.r_[junction, np.array(junction_new, bool)], np.r_[normal, np.array(normal_new, bool)], tight
