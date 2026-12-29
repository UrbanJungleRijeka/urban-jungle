"""Leave room for the central reservation between two carriageways.

OpenStreetMap gives the centre of each carriageway, not its width. With the
usual shoulders the two directions of the bypass and the motorways overlap in
many places, so the lanes ran into each other and no guard rail fitted between
them. Only the inner edge gives way: the carriageway becomes narrower and its
centre moves out by half of that, so the outer edge, the slip roads and
everything beside the road stay where they are.
"""
import math
from collections import defaultdict
import numpy as np

GAP, PIECE, CLASSES = 1.7, 110, ('motorway', 'trunk')


def separate(features, pos, h, pinned, core):
    pos = pos.copy()
    fast = [n for n, f in enumerate(features) if f[7] and f[6] in CLASSES]
    # Samples every 3 m: position, height, direction, width, level.
    rows = []
    for n in fast:
        _, ids, w, layer = features[n][:4]
        P, y = pos[ids], h[ids]
        for k, (a, b) in enumerate(zip(P, P[1:])):
            length = math.dist(a, b)
            if length < .05:
                continue
            m = max(1, round(length/3))
            for i in range(m):
                t = (i+.5)/m
                rows.append((*(a+(b-a)*t), y[k]+(y[k+1]-y[k])*t, *((b-a)/length), w, layer, n, k+t))
    S = np.asarray(rows)
    grid = defaultdict(list)
    for i, s in enumerate(S):
        grid[int(s[0]//24), int(s[1]//24)].append(i)
    need = np.zeros(len(S))
    for i, (x, z, y, dx, dz, w, layer, *_) in enumerate(S):
        near = [q for a in (-1, 0, 1) for b in (-1, 0, 1) for q in grid.get((int(x//24)+a, int(z//24)+b), ())]
        Q = S[near]
        u, v = Q[:, 0]-x, Q[:, 1]-z
        across = u*-dz + v*dx  # positive to the right of the driver
        ok = (np.abs(u*dx+v*dz) < 2) & (across < -2) & (across > -24) & (Q[:, 3]*dx+Q[:, 4]*dz < -.9) & (np.abs(Q[:, 2]-y) < 1.6) & (Q[:, 6] == layer)
        if ok.any():
            j = np.flatnonzero(ok)[np.argmax(across[ok])]
            need[i] = max(0, (GAP+(w+Q[j, 5])*.5+across[j])*.5)
    moved, out, change = {}, [], [0, 0.]
    held = set(np.asarray(list(pinned)).tolist())
    x0, z0, x1, z1 = core
    for n, f in enumerate(features):
        way, ids, w, layer, name, lanes, cls, one, seam = f
        mine = S[:, 7] == n if n in fast else None
        if mine is None or not mine.any() or need[mine].max() < .1:
            out.append(f)
            continue
        ids = np.asarray(ids)
        P = pos[ids]
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
        at = np.interp(S[mine, 8], np.arange(len(ids)), d)
        room = max(0, w-(3.25*lanes+.4))
        # Whole pieces get one width. Between them it runs evenly.
        cut = [0]
        for k in range(1, len(ids)-1):
            if d[k]-d[cut[-1]] >= PIECE and d[-1]-d[k] >= PIECE*.6:
                cut.append(k)
        cut.append(len(ids)-1)
        give = []
        for a, b in zip(cut, cut[1:]):
            q = need[mine][(at >= d[a]) & (at <= d[b])]
            v = min(room, float(np.quantile(q, .8))) if len(q) else 0
            mid = P[(a+b)//2]
            if max(x0-mid[0], mid[0]-x1, z0-mid[1], mid[1]-z1) < 90:
                v = 0
            give.append(round(v, 1))
        mids = [(d[a]+d[b])/2 for a, b in zip(cut, cut[1:])]
        for k, i in enumerate(ids):
            v = float(np.interp(d[k], mids, give))
            if i in held or v < .05:
                continue
            a, b = P[max(0, k-1)], P[min(len(P)-1, k+1)]
            t = (b-a)/(math.dist(a, b) or 1)
            moved.setdefault(int(i), []).append((-t[1]*v/2, t[0]*v/2))
        for a, b, v in zip(cut, cut[1:], give):
            change[0] += v > 0
            change[1] += (d[b]-d[a])*(v > 0)
            out.append((way, ids[a:b+1], round(w-v, 1), layer, name, lanes, cls, one, seam if v == 0 else min(seam, round(w-v, 1))))
    for i, list_ in moved.items():
        pos[i] += np.mean(list_, axis=0)
    print('Central reservations: pieces narrowed', change[0], 'metres', round(change[1]), flush=True)
    return out, pos


def level(features, pos, h, a, b, lengths, pinned):
    """Bring both directions of a dual carriageway to one level.

    The height samples lie 32 m apart. Along a steep hillside one direction
    was read metres above the other, although they share an embankment or lie
    on twin bridges. Both move half way. The shift is smoothed along the road
    and fades out over the slip roads; the exits of the old centre stay put.
    """
    lines = []
    for f in features:
        if f[7] and f[6] in CLASSES:
            lines += list(zip(f[1], f[1][1:]))
    A, B = np.asarray(lines).T
    P, D = pos[A], pos[B]-pos[A]
    L = np.maximum(.05, np.hypot(*D.T))
    D = D/L[:, None]
    grid = defaultdict(list)
    for n, (p, q) in enumerate(zip(pos[A], pos[B])):
        for c in {(int(v[0]//32), int(v[1]//32)) for v in (p, q)}:
            grid[c].append(n)
    heading = {}
    for n, (i, j) in enumerate(zip(A, B)):
        for v in (i, j):
            heading.setdefault(int(v), []).append(D[n])
    fast = np.array(list(heading))
    along = np.array([np.mean(heading[i], axis=0) for i in fast])
    along /= np.maximum(.01, np.hypot(*along.T))[:, None]
    partner, share = {}, {}
    for i, t in zip(fast, along):
        x, z = pos[i]
        near = np.array(sorted({n for u in (-1, 0, 1) for v in (-1, 0, 1) for n in grid.get((int(x//32)+u, int(z//32)+v), ())}))
        s = np.clip(((pos[i]-P[near])*D[near]).sum(1), 0, L[near])
        off = P[near]+D[near]*s[:, None]-pos[i]
        across = off@[-t[1], t[0]]
        ok = (D[near]@t < -.85) & (across < -2) & (across > -32) & (abs(off@t) < 4)
        if ok.any():
            k = np.flatnonzero(ok)[np.argmax(across[ok])]
            n = near[k]
            partner[int(i)] = (A[n], B[n], s[k]/L[n])
            share[int(i)] = min(1, (32+across[k])/8)
    if not partner:
        return h
    ids = np.array(list(partner))
    pa, pb = (np.array([partner[i][k] for i in ids], dtype=int) for k in (0, 1))
    t = np.array([partner[i][2] for i in ids])
    portion = np.array([share[i] for i in ids])
    link = (30/np.maximum(3, lengths))**2
    want = np.full(len(h), .11)
    want[ids] = 1
    fixed = np.array(list(pinned), dtype=int)
    size = len(h)
    before = np.abs(h[pa]*(1-t)+h[pb]*t-h[ids])
    for _ in range(3):
        goal = np.zeros(size)
        goal[ids] = .5*portion*(h[pa]*(1-t)+h[pb]*t-h[ids])
        shift = np.zeros(size)
        total = want+np.bincount(a, link, minlength=size)+np.bincount(b, link, minlength=size)
        for _ in range(700):
            shift = (want*goal+np.bincount(a, link*shift[b], minlength=size)+np.bincount(b, link*shift[a], minlength=size))/total
            shift[fixed] = 0
        h = h+shift
    after = np.abs(h[pa]*(1-t)+h[pb]*t-h[ids])
    print('Dual carriageways levelled: points more than 1 m apart', int((before > 1).sum()), '->', int((after > 1).sum()), 'of', len(ids), flush=True)
    return h
