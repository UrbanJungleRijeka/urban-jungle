"""Take the short humps out of the finished road network.

The profiles follow height samples 32 m apart and only limit how steep a road
may be, not how suddenly it changes. Side streets also arrived at a main road
with a height of their own, so a car was thrown into the air on both. This last
step solves all heights of the region together:

* every change of slope is spread over a length that suits the road class,
* a road that touches a more important one lies level with it there,
* the roads at the handmade centre keep their height.

Points are added where a curve or a joint needs them and dropped again
where the finished road is straight.
"""
from collections import defaultdict
import math
import numpy as np
import shapely as sh

# Length in metres over which a bump is spread.
REACH = dict(motorway=34, trunk=30, primary=22, secondary=19, tertiary=16, unclassified=13, motorway_link=20,
             trunk_link=18, primary_link=16, secondary_link=14, tertiary_link=13, residential=13, living_street=10, service=10)
KEEP = 40.      # nothing changes this close to the centre, m
HOLD = 6.       # the same where a crossing near the centre needs room
TUNNEL = 6.3    # from the floor of a tunnel to the road over it, m


def rank(f):
    return (0 if f[6] == 'service' else 32 if f[6] in ('residential', 'living_street') else 64) + f[2] + (f[0] % 997)*1e-6


def solve(rows, cols, vals, rhs, x, fixed):
    """Least squares by conjugate gradients, starting at x. NumPy is enough."""
    rows, cols, vals, m, n = np.array(rows), np.array(cols), np.array(vals), len(rhs), len(x)
    x = x.copy()
    def times(v):
        r = np.bincount(cols, vals*np.bincount(rows, vals*v[cols], minlength=m)[rows], minlength=n)
        r[fixed] = 0
        return r
    diag = np.maximum(1e-9, np.bincount(cols, vals*vals, minlength=n))
    r = np.bincount(cols, vals*(rhs-np.bincount(rows, vals*x[cols], minlength=m))[rows], minlength=n)
    r[fixed] = 0
    z = r/diag; p = z.copy(); e = r@z; first = e
    for turn in range(6000):
        q = times(p); a = e/(p@q); x += a*p; r -= a*q
        z = r/diag; new = r@z
        if new < 1e-8*first:
            break
        p = z+(new/e)*p; e = new
    print('Heights solved in', turn+1, 'turns, rest', '%.1e' % (new/first))
    return x


def densify(features, pos, h, normal, junction, spots):
    """Split long pieces near a change of slope or another carriageway."""
    xy, hs, add_n, add_j, out, n = [], [], [], [], [], len(pos)
    for f, near in zip(features, spots):
        ids = list(f[1]); new = [ids[0]]
        for k, (a, b) in enumerate(zip(ids, ids[1:])):
            d = math.dist(pos[a], pos[b]); m = max(1, math.ceil(d/near[k])) if near[k] else 1
            for i in range(1, m):
                xy.append(np.round(pos[a]+(pos[b]-pos[a])*i/m, 2)); hs.append(h[a]+(h[b]-h[a])*i/m)
                add_n.append(not f[3]); add_j.append(False); new.append(n); n += 1
            new.append(b)
        out.append((f[0], new, *f[2:]))
    return out, np.vstack([pos, np.reshape(xy, (-1, 2))]), np.r_[h, hs], np.r_[normal, np.array(add_n, bool)], np.r_[junction, np.array(add_j, bool)]


def settle(features, pos, h, normal, junction, pinned, core):
    # Rounding a ring road could leave its two ends half a metre apart, each at
    # its own height. Close the ring.
    uses = np.bincount(np.concatenate([f[1] for f in features]), minlength=len(pos))
    rings = 0
    for n, f in enumerate(features):
        ids = list(f[1])
        if len(ids) > 5 and ids[0] != ids[-1] and math.dist(pos[ids[0]], pos[ids[-1]]) < 1.6:
            if uses[ids[-1]] == 1:
                ids[-1] = ids[0]
            elif uses[ids[0]] == 1:
                ids[0] = ids[-1]
            else:
                ids.append(ids[0])
            features[n] = (f[0], ids, *f[2:]); rings += 1
    print('Rings closed', rings)
    # Ends of a way at a node where another road passes straight through.
    def arms_of(features):
        arms = defaultdict(list)
        for f, row in enumerate(features):
            ids = row[1]
            for k, i in enumerate(ids):
                for j in (k-1, k+1):
                    if 0 <= j < len(ids) and math.dist(pos[i], pos[ids[j]]) > .01:
                        u = (pos[ids[j]]-pos[i])/math.dist(pos[i], pos[ids[j]])
                        arms[i].append((f, k, ids[j], u, k in (0, len(ids)-1)))
        return arms
    arms = arms_of(features)
    gives = set()
    for i, l in arms.items():
        if len(l) < 3:
            continue
        on = [[a is not b and a[3]@b[3] < -.8 for b in l] for a in l]
        if any(map(any, on)):
            gives |= {(a[0], a[1]) for a, o in zip(l, on) if a[4] and not any(o)}
    # Which pieces need points: kinks in the profile and touching carriageways.
    seg, own = [], []
    for f, row in enumerate(features):
        for k in range(len(row[1])-1):
            seg.append((row[1][k], row[1][k+1])); own.append((f, k))
    seg, own = np.array(seg), np.array(own)
    lines = sh.linestrings(pos[seg])
    tree = sh.STRtree(lines)
    half = np.array([f[2]/2 for f in features])
    way = np.array([f[0] for f in features])
    q, r = tree.query(lines, predicate='dwithin', distance=9.)
    ok = way[own[q, 0]] != way[own[r, 0]]
    q, r = q[ok], r[ok]
    mid = h[seg].mean(1)
    gap = sh.distance(lines[q], lines[r])
    touch = (gap < half[own[q, 0]]+half[own[r, 0]]) & (np.abs(mid[q]-mid[r]) < 4)
    spots = [[0]*(len(f[1])-1) for f in features]
    for s in np.unique(q[touch]):
        spots[own[s, 0]][own[s, 1]] = 2.2
    for f, row in enumerate(features):
        p = pos[row[1]]; d = np.hypot(*np.diff(p, axis=0).T); g = np.diff(h[row[1]])/np.maximum(d, .05)
        for k in np.flatnonzero(np.abs(np.diff(g)) > .012):
            step = max(5., REACH.get(row[6], 9)*.4)
            for e in (k, k+1):
                spots[f][e] = min(spots[f][e] or 99, step)
    before = len(pos)
    features, pos, h, normal, junction = densify(features, pos, h, normal, junction, spots)
    n = len(pos)
    # Equations. Rows are weighted residuals A x = b in metres.
    rows, cols, vals, rhs, m = [], [], [], [], 0
    def equation(ids, coefficients, goal=0.):
        nonlocal m
        rows.extend([m]*len(ids)); cols.extend(ids); vals.extend(coefficients); rhs.append(goal); m += 1
    mass = np.zeros(n)
    for row in features:
        ids = np.array(row[1]); d = np.hypot(*np.diff(pos[ids], axis=0).T)
        np.add.at(mass, ids[1:], d/2); np.add.at(mass, ids[:-1], d/2)
    away = np.maximum.reduce([core[0]-pos[:, 0], pos[:, 0]-core[2], core[1]-pos[:, 1], pos[:, 1]-core[3]])
    fixed = away < KEEP
    fixed[list(pinned)] = True
    for i in range(n):
        w = math.sqrt(max(.5, mass[i]))
        equation([i], [w], w*h[i])
    done = set()
    def bend(i, a, b, reach):
        key = (i, min(a, b), max(a, b))
        if key in done:
            return
        done.add(key)
        u, v = max(.6, math.dist(pos[a], pos[i])), max(.6, math.dist(pos[i], pos[b]))
        w = reach*reach*math.sqrt(2/(u+v))
        equation([a, i, b], [w/u, -w/u-w/v, w/v])
    for row in features:
        ids = row[1]
        for a, i, b in zip(ids, ids[1:], ids[2:]):
            bend(i, a, b, REACH.get(row[6], 9))
    for i, l in arms_of(features).items():
        ends = [a for a in l if a[4]]
        used = set()
        for a, b in sorted(((a, b) for x, a in enumerate(l) for y, b in enumerate(l) if x < y and (a[4] or b[4]) and a[0] != b[0]), key=lambda t: t[0][3]@t[1][3]):
            if a[3]@b[3] > (-.3 if len(l) == 2 else -.7) or a[2] in used or b[2] in used:
                continue
            used |= {a[2], b[2]}
            bend(i, a[2], b[2], min(REACH.get(features[a[0]][6], 9), REACH.get(features[b[0]][6], 9)))
    # Touching carriageways: the lesser road lies on the surface of the other.
    seg, own, first, last = [], [], [], []
    for f, row in enumerate(features):
        for k in range(len(row[1])-1):
            seg.append((row[1][k], row[1][k+1])); own.append(f); first.append(k == 0); last.append(k == len(row[1])-2)
    seg, own = np.array(seg), np.array(own)
    tree = sh.STRtree(sh.linestrings(pos[seg]))
    order = np.array([rank(f) for f in features])
    links = defaultdict(set)
    for l in arms.values():
        for a in l:
            links[way[a[0]]] |= {way[b[0]] for b in l}
    vert, row_of, at = [], [], []
    for f, row in enumerate(features):
        for k, i in enumerate(row[1]):
            vert.append(i); row_of.append(f); at.append(k)
    vert, row_of, at = np.array(vert), np.array(row_of), np.array(at)
    lengths = [np.r_[0, np.cumsum(np.hypot(*np.diff(pos[f[1]], axis=0).T))] for f in features]
    def standing(f, d):
        l = lengths[f]
        low = (f, 0) in gives0 and d < 14 or (f, 1) in gives0 and l[-1]-d < 14
        return order[f]-(200 if low else 0)
    old_last = {}
    gives0 = set()
    for f, k in gives:
        gives0.add((f, 0 if k == 0 else 1))
    P = sh.points(pos[vert])
    a, s = tree.query(P, predicate='dwithin', distance=12.)
    ok = way[row_of[a]] != way[own[s]]
    a, s = a[ok], s[ok]
    p, q0, q1 = pos[vert[a]], pos[seg[s, 0]], pos[seg[s, 1]]
    dv = q1-q0; t = np.sum((p-q0)*dv, 1)/np.maximum(1e-6, np.sum(dv*dv, 1)); tc = np.clip(t, 0, 1)
    dist = np.hypot(*(p-q0-dv*tc[:, None]).T)
    best = {}
    start = {}
    k0 = np.zeros(len(seg), int)
    for i in range(1, len(seg)):
        k0[i] = k0[i-1]+1 if own[i] == own[i-1] else 0
    for x in np.flatnonzero(dist < half[own[s]]+.5*half[row_of[a]]+2.3):
        f, g = row_of[a[x]], own[s[x]]
        linked = way[g] in links[way[f]]
        if not linked and (dist[x] > half[g]+.5*half[f]+.8 or features[f][3] != features[g][3]):
            continue
        if first[s[x]] and t[x] < -.02 or last[s[x]] and t[x] > 1.02:
            continue
        if vert[a[x]] in seg[s[x]]:
            continue
        yb = h[seg[s[x], 0]]*(1-tc[x])+h[seg[s[x], 1]]*tc[x]
        if abs(h[vert[a[x]]]-yb) > 2.8:
            continue
        d1 = lengths[f][at[a[x]]]; d2 = lengths[g][k0[s[x]]]+tc[x]*math.dist(*pos[seg[s[x]]])
        if standing(f, d1) >= standing(g, d2):
            continue
        key = (a[x], way[g])
        if key not in best or dist[x] < best[key][0]:
            best[key] = (dist[x], x)
    for (v, _), (d, x) in best.items():
        edge = d-half[own[s[x]]]
        w = 160*max(.08, min(1, 1-edge/(.5*half[row_of[v]]+.8)))
        equation([vert[v], seg[s[x], 0], seg[s[x], 1]], [w, -w*(1-tc[x]), -w*tc[x]])
    # Roads on two levels keep their headroom, and a little more where it was scarce. A road less than
    # 4 m over a tunnel caught the wheels of the cars below, so both make way: the tunnel dips and the road
    # over it rises, all but the first metres at the handmade centre. A ramp that crosses right after it
    # leaves the ground has no space to climb, so nothing moves there.
    lines, layer = sh.linestrings(pos[seg]), np.array([f[3] for f in features])[own]
    up = np.flatnonzero(layer != 0)
    c, d = tree.query(lines[up], predicate='crosses')
    c = up[c]; few = []
    for i, j in zip(c, d):
        if layer[i] == layer[j] or layer[i] < layer[j] and layer[j] != 0 or way[own[i]] == way[own[j]] or way[own[j]] in links[way[own[i]]]:
            continue
        i, j = (i, j) if layer[i] > layer[j] else (j, i)
        o = sh.get_coordinates(sh.intersection(lines[i], lines[j]))[0]
        u, v = (math.dist(o, pos[seg[k, 0]])/max(.01, math.dist(*pos[seg[k]])) for k in (i, j))
        room = h[seg[i, 0]]*(1-u)+h[seg[i, 1]]*u-h[seg[j, 0]]*(1-v)-h[seg[j, 1]]*v
        if room < 7.5:
            if room < 4.4:
                few.append((features[own[i]][0], features[own[j]][0], round(float(room), 1)))
            goal = max(room, 4.9)
            if room < 4 and layer[j] >= 0:
                fixed[np.hypot(*(pos-o).T) < 75] = True
                continue
            if room < 4:
                goal = TUNNEL
                near = np.hypot(*(pos-o).T) < 150
                free = [n for f in (own[i], own[j]) for n in features[f][1] if near[n] and away[n] > HOLD and n not in pinned]
                fixed[free] = False
            equation([seg[i, 0], seg[i, 1], seg[j, 0], seg[j, 1]], [120*(1-u), 120*u, -120*(1-v), -120*v], 120*goal)
    print('Little headroom before', few)
    x = solve(rows, cols, vals, np.array(rhs), h, fixed)
    move = np.abs(x-h)
    print('Settled profiles: points', before, '->', n, 'touching', len(best), 'moved p50, p90, p99, max (m)',
          np.round(np.percentile(move, [50, 90, 99, 100]), 2), 'at', pos[np.argmax(move)])
    x[fixed] = h[fixed]
    # Drop what the straight pieces do not need.
    count = np.bincount(np.concatenate([f[1] for f in features]), minlength=n)
    result, dropped = [], 0
    for f in features:
        ids = f[1]; out = [ids[0]]; k = 0
        while k < len(ids)-1:
            e = k+1
            while e+1 < len(ids) and ids[e] >= before and count[ids[e]] == 1:
                a0, b0 = ids[k], ids[e+1]; L = max(.01, math.dist(pos[a0], pos[b0]))
                inner = ids[k+1:e+1]
                if any(abs(x[i]-(x[a0]+(x[b0]-x[a0])*math.dist(pos[a0], pos[i])/L)) > .012 for i in inner):
                    break
                e += 1
            dropped += e-k-1
            out.append(ids[e]); k = e
        result.append((f[0], out, *f[2:]))
    print('Dropped again', dropped)
    return result, pos, x, normal, junction
