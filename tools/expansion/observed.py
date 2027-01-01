"""Merge notes made by eye at single places into public/data/expansion/observed.bin.

python -B tools/expansion/observed.py            build from tools/expansion/observations.json
python -B tools/expansion/observed.py --collect DIR   first add the new DIR/NNN/draft.json as another round
python -B tools/expansion/observed.py --place FILE    first add or replace the one place noted in FILE (junctions)

Each place describes its surroundings, so neighbours describe some things twice.
The nearest place decides; what a neighbour adds is kept only where that place
has nothing similar. Things inside houses or on a carriageway are cut away.
"""
import argparse,gzip,json,math,sys
from collections import Counter,defaultdict
from pathlib import Path
from shapely import STRtree
from shapely.geometry import LineString,Point,Polygon,box
from shapely.ops import unary_union

ROOT=Path(__file__).resolve().parents[2];DATA=ROOT/'public/data/expansion';NOTES=Path(__file__).with_name('observations.json')
LINES={'ivy':'ivy','wall':'edge','fence':'edge','handrail':'edge','hedge':'edge','rock':'edge','barrier':'edge','verge':'verge'}
SPOTS={'tree':('tree',2.5),'bush':('bush',1.2),'pole':('pole',9),'shed':('shed',4),'carport':('shed',4),'box':('box',1.2),'bin':('bin',1.5),'sign':('sign',2.5),'mirror':('sign',2.5),'board':('board',2.5),'cylinder':('cylinder',3)}
unzip=lambda n:json.loads(gzip.decompress((DATA/f'{n}.bin').read_bytes()))
r2=lambda p:[round(float(v),2) for v in p]

class Near:
    """Shapes by kind and 16 m square, so that a neighbour is found without looking at the whole region."""
    def __init__(self): self.at=defaultdict(list)
    def squares(self,kind,g,r):
        a,b,c,d=g.bounds
        for i in range(int((a-r)//16),int((c+r)//16)+1):
            for j in range(int((b-r)//16),int((d+r)//16)+1): yield kind,i,j
    def add(self,items):
        for q in items:
            for k in self.squares(q[1],q[2],0): self.at[k].append(q)
    def find(self,kind,g,r):
        seen=set()
        for k in self.squares(kind,g,r):
            for q in self.at.get(k,()):
                if id(q) not in seen: seen.add(id(q));yield q

def collect(folder):
    sys.path.insert(0,str(folder));import check
    out=json.loads(NOTES.read_text('utf8')) if NOTES.exists() else [];have={p['place'] for p in out};turn=1+max((p.get('round',1) for p in out),default=0)
    for d in sorted(folder.glob('[0-9][0-9][0-9]')):
        f=d/'draft.json'
        if not f.exists() or int(d.name) in have: continue
        s=json.loads((d/'facts.json').read_text('utf8'))['sphere'];g,notes=check.run(int(d.name),f)
        for t in notes:
            if t.startswith('REFUSED'): print(d.name,t)
        for t in g['houses']+g['things']: t.pop('why',None)
        out.append(dict(place=int(d.name),x=s['x'],z=s['z'],seen=s['photographed'],round=turn,**g))
    NOTES.write_text('[\n'+',\n'.join(json.dumps(o,separators=(',',':')) for o in out)+'\n]\n','utf8');print(len(out),'places collected')

def main():
    a=argparse.ArgumentParser();a.add_argument('--collect',type=Path);a.add_argument('--place',type=Path);a.add_argument('--out',type=Path,default=DATA/'observed.bin');o=a.parse_args()
    if o.collect: collect(o.collect.resolve())
    if o.place:
        new=json.loads(o.place.read_text('utf8'));old=json.loads(NOTES.read_text('utf8'));i=next((i for i,p in enumerate(old) if p['place']==new['place']),len(old));old[i:i+1]=[new]
        for t in new['houses']+new['things']: t.pop('why',None)
        NOTES.write_text('[\n'+',\n'.join(json.dumps(p,separators=(',',':'),ensure_ascii=False) for p in old)+'\n]\n','utf8')
    # Landmarks come last: one building seen from several photos, so everything noted there counts.
    places=sorted(json.loads(NOTES.read_text('utf8')),key=lambda p:bool(p.get('landmark')));lead=lambda i:bool(places[i].get('landmark'));at=[(p['x'],p['z']) for p in places]
    spots=[Point(q) for q in at];tree=STRtree([q for q,p in zip(spots,places) if not p.get('landmark')]);owner=lambda x,z:int(min(tree.query_nearest(Point(x,z))))
    turns={n:STRtree([q for q,p in zip(spots,places) if p.get('round',1)<=n]) for n in {p.get('round',1) for p in places}}
    p3=lambda i: places[i].get('round',1)>=3 # junctions: short panels and paired poles are meant
    def fair(i,x,z):
        # A neighbour may only add what it saw about as well as the nearest place.
        # Later rounds built on what stood there, so they do not push it out.
        near=turns[places[i].get('round',1)];g=Point(x,z);d=g.distance(near.geometries[near.nearest(g)]);return math.dist((x,z),at[i])<max(9,1.3*d)
    x0,x1=min(p[0] for p in at)-90,max(p[0] for p in at)+90;z0,z1=min(p[1] for p in at)-90,max(p[1] for p in at)+90
    # A landmark takes the place of what earlier rounds noted inside its circles.
    for p in places:
        for q in places:
            if p.get('erase') and q.get('round',1)<p.get('round',1) and math.dist((p['x'],p['z']),(q['x'],q['z']))<420:
                q['things']=[t for t in q['things'] if not any(math.dist(e[:2],c[:2])<c[2] for c in p['erase'] for e in(t['pts'] if 'pts' in t else [[t['x'],t['z']]]))]
    gone={(h['id'],h.get('part')) for p in places for h in p['houses'] if h.get('gone')}
    solid=[];parts=Counter()
    for v in unzip('buildings').values():
        for r in v:
            k=parts[r[0]];parts[r[0]]+=1
            if x0<r[8]/10<x1 and z0<r[9]/10<z1 and (r[0],k) not in gone and (r[0],None) not in gone: solid.append(Polygon([(q/10,w/10) for q,w in zip(r[10][::2],r[10][1::2])]).buffer(0))
    lanes=[];paved=set()
    for v in unzip('roads').values():
        for r in v:
            if not r[1] and any(x0<t[0]<x1 and z0<t[2]<z1 for t in r[6]) and len(r[6])>1:
                lanes.append(LineString([(t[0],t[2]) for t in r[6]]).buffer(r[0]/2+.15,cap_style=2))
                more=[Polygon(list(zip(g[0][::2],g[0][1::2]))).buffer(.05) for _,g in (r[14] if len(r)>14 else [])]
                paved.update(range(len(lanes),len(lanes)+len(more)));lanes+=more
    houses=STRtree(solid);roads=STRtree(lanes)
    def around(tree,items,g): return unary_union([items[i] for i in tree.query(g)]) if len(tree.query(g)) else Polygon()
    keep=[];lost=Counter();mine={};order=[]
    for i,p in enumerate(places):
        for t in p['things']:
            k=t['type']
            if k in('wire','stairs','gate','awning','arcade','gantry'): c=[sum(q[j] for q in t['pts'])/len(t['pts']) for j in(0,1)]
            elif (k in('patch','canopy','hatch') or k=='island' and 'pts' in t) and Polygon(t['pts']).buffer(0).area<(.004 if k=='canopy' else .02): lost[k+' without area']+=1;continue
            elif k in('patch','canopy','hatch') or k=='island' and 'pts' in t: c=list(Polygon(t['pts']).buffer(0).representative_point().coords[0])
            elif 'pts' in t: c=None
            else: c=[t['x'],t['z']]
            order.append((i,t,c))
    # pass 0: what the nearest place says. pass 1: what only a neighbour saw.
    def similar(g,kind,i,r):
        return any(j!=i and g.distance(h)<r for j,_,h in placed.find(kind,g,r))
    placed=Near();new=[];posts=Near()
    for step in(0,1):
        for i,t,c in order:
            k=t['type']
            if k in LINES:
                line=LineString([q[:2] for q in t['pts']]);n=max(1,math.ceil(line.length));cut=[line.interpolate(j/n,True) for j in range(n+1)];run=[]
                bad=around(roads,lanes,line) if k!='verge' else Polygon();inside=around(houses,solid,line);runs=[]
                for q,w in zip(cut,cut[1:]):
                    s=LineString([q,w]);m=s.interpolate(.5,True);own=lead(i) or owner(m.x,m.y)==i
                    ok=(own if step==0 else not own and fair(i,m.x,m.y) and not similar(m,LINES[k],i,4)) and not inside.buffer(-.15).contains(m) and not bad.intersects(m)
                    if ok: run+=[q,w] if not run else [w]
                    elif run: runs.append(run);run=[]
                if run: runs.append(run)
                for run in runs:
                    g=LineString(run).simplify(.06)
                    if g.length<(1.2 if step==0 else 3) and not(step==0 and p3(i) and line.length<1.3 and g.length>.9*line.length): lost['short '+k]+=1;continue
                    new.append((i,LINES[k],g));t2={}
                    # A top that rises along the wall keeps its slope on every piece.
                    if 'h2' in t: tops=[t['h']+(t['h2']-t['h'])*line.project(Point(q))/line.length for q in(g.coords[0],g.coords[-1])];t2={'h':round(tops[0],2),'h2':round(tops[1],2)}
                    keep.append({**t,**t2,'pts':[r2(q) for q in g.coords]})
                continue
            if k in('model','worn','weeds'):
                if step==0: keep.append(t)
                continue
            own=lead(i) or owner(*c)==i
            if own!=(step==0): continue
            if step and k!='wire' and not fair(i,*c): lost['only a far neighbour saw it']+=1;continue
            if k=='patch':
                g=Polygon(t['pts']).buffer(0)
                if g.is_empty or g.geom_type!='Polygon': lost['patch shape']+=1;continue
                if step and sum(g.intersection(h).area for j,_,h in placed.find('patch',g,0) if j!=i)>.25*g.area: lost['patch twice']+=1;continue
                new.append((i,'patch',g));keep.append({**t,'pts':[r2(q) for q in list(g.exterior.coords)[:-1]]});continue
            if k=='hatch':
                g=Polygon(t['pts']).buffer(0)
                if g.is_empty or g.geom_type!='Polygon' or step and similar(g,k,i,3): lost['hatch twice']+=1;continue
                new.append((i,k,g));keep.append({**t,'pts':[r2(q) for q in list(g.exterior.coords)[:-1]]});continue
            if k in('wire','stairs','gate','awning','arcade','gantry'):
                g=LineString([q[:2] for q in t['pts']])
                if step and similar(g if k!='wire' else Point(c),k,i,9 if k in('wire','gantry') else 2.5): lost[k+' twice']+=1;continue
                if k not in('wire','awning','arcade','gantry') and around(roads,lanes,g).intersection(g).length>.3: lost[k+' on road']+=1;continue
                new.append((i,k,g));keep.append({**t,'pts':[r2(q) for q in t['pts']]});continue
            if k in('island','arrow','signal','canopy'):
                # An island lies between the lanes, an arrow on one, a signal beside them.
                g=Point(c) if k in('arrow','signal') else Point(c).buffer(t['r']) if 'r' in t else Polygon(t['pts']).buffer(0);road=around(roads,lanes,g)
                if step and similar(g,k,i,6): lost[k+' twice']+=1;continue
                if k=='island' and 'pts' in t:
                    # It may cover the paved wedge between two lanes. What reaches into a lane is cut off.
                    drive=unary_union([lanes[j] for j in roads.query(g) if j not in paved]);room=g.difference(drive.buffer(.1)).buffer(-.25,join_style=2).buffer(.25,join_style=2).intersection(g)
                    if drive.intersection(g).area>.04*g.area:
                        room=max(getattr(room,'geoms',[room]),key=lambda q:q.area)
                        if room.area<max(1.2,.2*g.area): lost['island misplaced']+=1;continue
                        g=Polygon(room.exterior).simplify(.05);t={**t,'pts':[r2(q) for q in list(g.exterior.coords)[:-1]]};lost['(island cut to fit)']+=1
                    new.append((i,k,g));keep.append(t);continue
                if k=='arrow' and not road.contains(g) or k=='signal' and road.contains(g) or k=='island' and road.intersection(g).area>.04*g.area: lost[k+' misplaced']+=1;continue
                new.append((i,k,g));keep.append({**t,**({'x':round(c[0],2),'z':round(c[1],2)} if 'x' in t else {})});continue
            kind,r=SPOTS[k];g=Point(c)
            if step and similar(g,kind,i,r): lost[k+' twice']+=1;continue
            foot=g.buffer({'tree':.4,'bush':.2}.get(k,.12))
            if k in('shed','carport'):
                for fit in range(5):
                    # A roof that brushes the carriageway is made a little smaller.
                    h=math.radians(t.get('heading',0));u,v=(math.sin(h)*t['length']/2,-math.cos(h)*t['length']/2),(math.cos(h)*t['width']/2,math.sin(h)*t['width']/2)
                    foot=Polygon([(c[0]+a*u[0]+b*v[0],c[1]+a*u[1]+b*v[1]) for a,b in((1,1),(1,-1),(-1,-1),(-1,1))])
                    if k=='shed' or not around(roads,lanes,foot).intersects(foot): break
                    t={**t,'length':round(t['length']*.9,2),'width':round(t['width']*.9,2)}
            if k=='pole' and any((j!=i or not p3(i)) and g.distance(h)<2.5 for j,_,h in posts.find('pole',g,2.5)): lost['pole twice']+=1;continue
            hit=around(houses,solid,foot).intersection(foot).area/foot.area
            if hit>(.35 if k in('shed','carport') else .5): lost[k+' in house']+=1;continue
            if k=='cylinder': foot=g.buffer(t['r'])
            if not(k in('board','cylinder') and t.get('bottom',0)>=4.2) and around(roads,lanes,foot).intersects(foot): lost[k+' on road']+=1;continue
            if kind=='pole': posts.add([(i,kind,g)])
            new.append((i,kind,g));keep.append({**t,'x':round(c[0],2),'z':round(c[1],2)})
        placed.add(new);new=[]
    # A wire needs its pole. Where that one was dropped, hang the wire on the
    # pole that stands for it, or bring it back if there is none.
    poles=Near();poles.add([(0,'',Point(q['x'],q['z'])) for q in keep if q['type']=='pole']);spare=Near();spare.add([(q,'',Point(q['x'],q['z'])) for _,q,_ in order if q['type']=='pole'])
    for w in [q for q in keep if q['type']=='wire']:
        for k in(0,-1):
            e=w['pts'][k];end=Point(e[:2]);near=min(spare.find('',end,2.5),key=lambda o:end.distance(o[2]),default=None)
            if any(end.distance(o[2])<.6 for o in poles.find('',end,.6)) or not near or end.distance(near[2])>2.5: continue
            q,_,spot=near;g=spot.buffer(.12);stand=min(poles.find('',spot,9),key=lambda o:spot.distance(o[2]),default=None);stand=stand and (stand[2].x,stand[2].y)
            if stand and math.dist(stand,(q['x'],q['z']))<9: w['pts'][k]=[round(stand[0],2),round(stand[1],2),*e[2:]];lost['(wire moved to the standing pole)']+=1
            elif not around(roads,lanes,g).intersects(g) and not around(houses,solid,g).contains(g):
                keep.append({**q,'x':round(q['x'],2),'z':round(q['z'],2)});poles.add([(0,'',spot)]);lost['(pole brought back for a wire)']+=1
    # Leaves stop at the edge of the carriageway: narrow what would hang over it.
    slim=[]
    for t in keep:
        if t['type'] in('bush','hedge'):
            g=Point(t['x'],t['z']) if t['type']=='bush' else LineString(t['pts']);d=min((lanes[i].distance(g) for i in roads.query(g.buffer(4))),default=9);w=t.get('w',t['h'] if t['type']=='bush' else .7)
            room=2*(d-.05)
            if w>room:
                if room<.5: lost[t['type']+' over the road']+=1;continue
                t={**t,'w':round(room,2)}
        slim.append(t)
    keep=slim
    clear=[r2(c) for i,p in enumerate(places) for c in p['clear'] if lead(i) or owner(c[0],c[1])==i or not any(j!=i and math.dist(c[:2],at[j])<22 for j in tree.query(Point(c[:2]).buffer(23)))]
    covers=[[round(p['x'],1),round(p['z'],1),p.get('reach',20)] for p in places]
    out=dict(houses=[h for p in places for h in p['houses']],things=keep,clear=clear,covers=covers)
    text=json.dumps(out,separators=(',',':')).encode();o.out.write_bytes(gzip.compress(text,9,mtime=0) if o.out.suffix=='.bin' else text)
    print(len(places),'places,',len(out['houses']),'houses,',len(keep),'things',dict(Counter(t['type'] for t in keep)),'| left out',dict(lost),'|',o.out.stat().st_size//1024,'KB')
if __name__=='__main__': main()
