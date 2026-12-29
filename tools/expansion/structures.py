"""What the bridges look like, and the railway and foot bridges over roads.

  python -B tools/expansion/structures.py CAPTURE_DIR [public/data/expansion/structures.bin]

CAPTURE_DIR holds map.osm (OpenStreetMap, ODbL). bridges.json is what was noted
down from photos of the real bridges: kind of deck, piers, railings, colours,
in metres and hex. No picture is read or stored here. The shape of every road
bridge follows roads.bin in the game (src/world/expansion/structures.js); this
file only tells it the style of each way, and the lines of the bridges that
carry no road of the game.
"""
import sys,json,gzip,re,math
from pathlib import Path
import numpy as np, shapely as sh, shapely.ops
from lxml import etree

ROOT=Path(__file__).resolve().parents[2];DATA=ROOT/'public/data/expansion'
CORE=sh.box(-1370,-832,1370,776)
FOOT={'footway','path','steps','cycleway','pedestrian','track','bridleway'}
RAIL={'rail','light_rail','narrow_gauge','tram','disused','abandoned'}

def main(capture,target):
    notes=json.load(open(ROOT/'tools/expansion/bridges.json',encoding='utf8'))
    tiles=json.loads(gzip.decompress((DATA/'roads.bin').read_bytes()))
    lines,decks=[],[]
    for rows in tiles.values():
        for r in rows:
            if len(r[6])>1: (lines if r[1]<=0 else decks).append(sh.LineString([(p[0],p[2]) for p in r[6]]))
    tree=sh.STRtree(lines);known={r[7] for q in tiles.values() for r in q}
    beside=sh.union_all(decks).buffer(7)
    nodes,ways,ground={},[],{'rail':[],'foot':[]}
    for _,e in etree.iterparse(str(Path(capture)/'map.osm'),tag=('node','way'),no_network=True,resolve_entities=False):
        if e.tag=='node': nodes[e.get('id')]=((float(e.get('lon'))-14.4425)*78396.42,(45.3275-float(e.get('lat')))*111139.35)
        else:
            t={k.get('k'):k.get('v') for k in e.iter('tag')}
            if t.get('bridge','no')!='no' and ('highway' in t or 'railway' in t): ways.append((int(e.get('id')),t,[n.get('ref') for n in e.iter('nd')]))
            elif t.get('tunnel','no')=='no' and (t.get('railway') in RAIL or 'highway' in t): ground['rail' if t.get('railway') in RAIL else 'foot'].append([n.get('ref') for n in e.iter('nd')])
        e.clear()
    style=lambda q:{k:v for k,v in q.items() if k not in('ids','kind')}
    out=dict(styles=[style(q) for q in notes],ways={},spans=[]);of={}
    for i,q in enumerate(notes):
        for w in q['ids']:
            of[w]=i
            if w in known: out['ways'][w]=i
    def approach(kind,end,back,reach=70):
        """The mapped line that goes on behind an end, as straight as possible."""
        out,at,d=[],end,np.subtract(end,back);d=d/np.hypot(*d);left=reach
        while left>0:
            best=None
            for c in starts[kind].get((round(at[0],1),round(at[1],1)),[]):
                u=np.subtract(c[1],c[0]);u=u/max(1e-6,np.hypot(*u))
                if u@d>.8 and (best is None or u@d>best[0]): best=(u@d,c)
            if not best: break
            for a,b in zip(best[1],best[1][1:]):
                l=math.dist(a,b);k=min(1,left/max(l,1e-6));at=(a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k);out.append(at);left-=l
                if l>.01: d=np.subtract(b,a)/l
                if left<=0: break
        return np.round(np.array(sh.simplify(sh.LineString([end,*out]),.15).coords),2).ravel().tolist() if out else []
    starts={'rail':{},'foot':{}}
    for kind,q in ground.items():
        for refs in q:
            c=[nodes[n] for n in refs if n in nodes]
            if len(c)>1:
                for v in(c,c[::-1]): starts[kind].setdefault((round(v[0][0],1),round(v[0][1],1)),[]).append(v)
    parts={'rail':[],'foot':[]}
    for i,t,refs in ways:
        kind='rail' if t.get('railway') in RAIL else 'foot' if t.get('highway') in FOOT else None
        c=[nodes[n] for n in refs if n in nodes]
        if not kind or i in known or len(c)<2: continue
        g=sh.LineString(c)
        if not g.intersects(CORE): parts[kind].append((i,t,g))
    for kind,q in parts.items():
        # Ways that continue each other carry one deck.
        for g in sh.get_parts(sh.ops.linemerge([p[2] for p in q]) if len(q)>1 else q[0][2]):
            if not any(g.crosses(lines[k]) for k in tree.query(g)): continue
            ids=[p[0] for p in q if p[2].intersection(g.buffer(.05)).length>.9*p[2].length]
            n=next((of[i] for i in ids if i in of),None);t=next(p[1] for p in q if p[0]==ids[0])
            d=re.match(r'[\d.]+',t.get('width',''));w=float(d[0]) if d else 5 if kind=='rail' else None
            # The pavement of a road bridge is mapped as a way of its own; a plank over a ditch is no overpass.
            if kind=='foot' and (g.intersection(beside).length>.6*g.length or n is None and g.length<12): continue
            c=list(g.coords);wide=kind=='rail' or (w or (notes[n].get('width') if n is not None else 0) or 0)>=5
            p=np.round(np.array(sh.simplify(g,.15).coords),2).ravel().tolist()
            out['spans'].append(dict(kind=kind,way=ids[0],p=p,**({'style':n} if n is not None else {}),**({'w':w} if w else {}),**({'on':[approach(kind,c[0],c[1]),approach(kind,c[-1],c[-2])]} if wide else {})))
    out['spans'].sort(key=lambda s:s['way'])
    Path(target).write_bytes(gzip.compress(json.dumps(out,separators=(',',':')).encode(),9,mtime=0))
    print(len(out['styles']),'styles for',len(out['ways']),'road ways;',sum(s['kind']=='rail' for s in out['spans']),'railway and',sum(s['kind']=='foot' for s in out['spans']),'foot bridges over roads;',sum('style' in s for s in out['spans']),'of them seen on photos')

if __name__=='__main__': main(sys.argv[1],sys.argv[2] if len(sys.argv)>2 else DATA/'structures.bin')
