"""Rank 384 m expansion tiles by visual evidence worth reviewing.

Run from the root with a local Aleph capture path. Reference crops and work
orders stay under .shots, separate from the public game assets.
"""
import argparse
import base64
import csv
import gzip
import json
import math
from pathlib import Path
from html import escape

import cv2
import numpy as np
from pyproj import Transformer
import rasterio
from rasterio.windows import from_bounds
from rasterio.enums import Resampling

cli = argparse.ArgumentParser(description=__doc__)
cli.add_argument('capture', type=Path)
cli.add_argument('--port', type=int, default=5173)
cli.add_argument('--limit', type=int, default=12)
cli.add_argument('--tile', action='append', default=[], help='Additional tile, e.g. --tile=-7,-3')
args = cli.parse_args()
out = Path('.shots/expansion/districts')
out.mkdir(exist_ok=True, parents=True)
data = Path('public/data/expansion')
m = json.loads((data.parent/'city.json').read_bytes())['meta']
region = json.loads((data/'region.json').read_bytes())
size = region['tile']
assert size == 384 and 1 <= args.port <= 65535
cv2.setNumThreads(2)

def load(k):
    with gzip.open(data/(k+'.bin'), 'rt', encoding='utf8') as f:
        return json.load(f)

houses, roads, flora = map(load, ('buildings','roads','flora'))
def key(i,j):
    return f'{i},{j}'

def nearby(rows,i,j):
    for a in range(i-1,i+2):
        for b in range(j-1,j+2):
            yield from rows.get(key(a,b),())

def sample(ds,i,j,n):
    west = m['lon0'] + i*size/m['kx']
    north = m['lat0'] - j*size/m['kz']
    east = west + size/m['kx']
    south = north - size/m['kz']
    bounds = project.transform_bounds(west,south,east,north)
    w = from_bounds(*bounds,transform=ds.transform)
    return ds.read(window=w,out_shape=(4,n,n),boundless=True,resampling=Resampling.nearest)

def metrics(ds,i,j):
    """Spectral signals are review leads, never automatic truth labels."""
    k = key(i,j)
    # 2 m samples and a mask for already modelled roof polygons, including
    # neighbours whose centroid is across the boundary.
    n = 192
    filled = np.zeros((n,n),np.uint8)
    base = np.array([i*size,j*size])
    for h in nearby(houses,i,j):
        rings = [np.rint((np.asarray(r).reshape(-1,2)/10-base)/2).astype('i4') for r in h[10:]]
        cv2.fillPoly(filled,rings,1)
    r,g,b,a = sample(ds,i,j,n).astype('i2')
    valid = (a>128) & (g>25)
    valid &= ((np.arange(n)*2+base[0] < m['x0']) | (np.arange(n)*2+base[0]>m['x1']))[None,:] | (
        (np.arange(n)*2+base[1] < m['z0']) | (np.arange(n)*2+base[1]>m['z1']))[:,None]
    # Group contiguous terracotta-coloured patches away from existing roofs.
    red = (r-g>27)&(r-b>36)&(r>117)&valid
    missed = red & (cv2.dilate(filled,np.ones((3,3),'u1'))==0)
    _,_,stats,_ = cv2.connectedComponentsWithStats(missed.astype('u1'),8)
    candidate = stats[1:,-1]
    red_area = int(4*candidate[(candidate>14)&(candidate<500)].sum())
    hard_green = hardstand = 0
    f = flora.get(k)
    if f and len(f) >= 4:
        weights = np.frombuffer(base64.b64decode(f[2]),'u1').reshape(48,24)
        hard = np.stack([weights&15,weights>>4],axis=2).reshape(48,48)
        green = (g-r>10)&(g-b>8)&valid&(filled==0)
        hard_green = int(np.sum((hard>10)&(green.reshape(48,4,48,4).sum(axis=(1,3))>=11)))*64
        hardstand = int(np.sum(np.frombuffer(base64.b64decode(f[3]),'u1')>>6>=2))*64
    hh = houses.get(k,())
    tanks = sum(h[1] in (8,9,10,11) for h in hh)
    halls = sum(h[1]==4 for h in hh)
    urban = sum(h[1] in (1,2,3,7,12) for h in hh)
    long = steep = 0
    best, drive = -1, None
    centre = base + size/2
    for road in roads.get(k,()):
        w,layer,name,lanes,cls,one,path = road[:7]
        if layer: continue
        for p,q in zip(path,path[1:]):
            dx,dz = q[0]-p[0],q[2]-p[2]
            length = math.hypot(dx,dz)
            if length<.1: continue
            if abs(q[1]-p[1]) > .12*length: steep+=length
            if cls != 'service': long+=length
            x,z = p[0]+dx/2,p[2]+dz/2
            rank = 60*bool(name)+45*(cls!='service')+min(12,length)-math.hypot(x-centre[0],z-centre[1])*.16
            if rank>best:
                best = rank
                drive = [name,round(x,2),round(z,2),round(math.degrees(math.atan2(dx,-dz)))%360]
    score = 4*min(tanks,10)+min(18,2*halls)+min(30,red_area/80)+min(20,hard_green/64)
    score += min(12,long/90)+min(16,steep/25)+min(18,urban*.3)+min(12,hardstand/4200)
    return dict(tile=k, priority=round(score,1),industrial_structures=tanks,halls=halls,urban=urban,
                red_patches_m2=red_area,green_on_paving_m2=hard_green,yard_m2=hardstand,
                steep_road_m=round(steep),through_road_m=round(long),drive=drive)

def overlay(i,j):
    # Vectors here represent generated footprints, not facade observations.
    def p(x,z):
        return f'{x-i*size:.1f},{z-j*size:.1f}'
    svg = []
    for h in nearby(houses,i,j):
        colour = '#ffcb52' if h[1] in (8,9,10,11) else '#64f4d0' if h[1]==4 else '#fff'
        for ring in h[10:]:
            points = ' '.join(p(x/10,z/10) for x,z in zip(ring[::2],ring[1::2]))
            svg.append(f'<polygon points="{points}" stroke="{colour}" fill="{colour}" fill-opacity=".09"/>')
    for r in nearby(roads,i,j):
        if r[1]<0:continue
        points = ' '.join(p(q[0],q[2]) for q in r[6])
        svg.append(f'<polyline points="{points}" stroke="#ff6d55" stroke-width="1.25" fill="none"/>')
    return ''.join(svg)

def packet(ds,d):
    k = d['tile']
    i,j = map(int,k.split(','))
    ref = f'{i}_{j}.jpg'
    # Native georeferenced raster window, only for local inspection.
    rgba = sample(ds,i,j,768)
    cv2.imwrite(str(out/ref),rgba[2::-1].transpose(1,2,0),[cv2.IMWRITE_JPEG_QUALITY,91])
    task = dict(d,bounds=[i*size,j*size,(i+1)*size,(j+1)*size],reference=ref,
                structures=[dict(seed=h[0],type=h[1],x=h[8]/10,z=h[9]/10,height=h[2]/10) for h in houses.get(k,())],
                ways=sorted(set(r[7] for r in roads.get(k,()))))
    (out/f'{i}_{j}.json').write_text(json.dumps(task,ensure_ascii=False,indent=1),encoding='utf8')
    title,link = 'No through road',''
    if d['drive']:
        name,x,z,h=d['drive']
        title=escape(name or 'Service road')
        url=f'http://127.0.0.1:{args.port}/?showcase=day&x={x}&z={z}&h={h}&time=14.9&q=high'
        link=f'<a href="{escape(url)}">Drive ↗</a>'
    return f"""<article><header><span>Tile {k}</span>{link}</header><h2>{title}</h2>
    <div><img src="{ref}" loading="lazy" alt="Satellite reference for tile {k}">
    <svg viewBox="0 0 384 384" stroke-width=".8">{overlay(i,j)}</svg></div>
    <p>{d['industrial_structures']} vessels and stacks · {d['halls']} halls · {d['steep_road_m']} m of steep road</p>
    <p>Check {d['red_patches_m2']} m² of red patches outside roofs and {d['green_on_paving_m2']} m² of green over paving.</p>
    <a href="{i}_{j}.json">Inspect features ↗</a></article>"""

with rasterio.open(args.capture/'satellite.tif') as ds:
    project = Transformer.from_crs(4326,ds.crs,always_xy=True)
    jobs = []
    for i,j,above in region['cells']:
        if not above or (m['x0']<=i*size and (i+1)*size<=m['x1'] and m['z0']<=j*size and (j+1)*size<=m['z1']): continue
        jobs.append(metrics(ds,i,j))
    jobs.sort(key=lambda d:-d['priority'])
    with (out/'queue.csv').open('w',newline='',encoding='utf-8-sig') as f:
        w=csv.DictWriter(f,fieldnames=jobs[0].keys());w.writeheader()
        for d in jobs:w.writerow({**d,'drive':json.dumps(d['drive'],ensure_ascii=False)})
    by_id={d['tile']:d for d in jobs}
    chosen = dict.fromkeys(args.tile)
    for d in jobs:
        if len(chosen)>=args.limit:break
        i,j=map(int,d['tile'].split(','))
        if not d['drive'] or any(max(abs(i-a),abs(j-b))<3 for a,b in (map(int,t.split(',')) for t in chosen)):continue
        chosen[d['tile']]=None
    cards=''.join(packet(ds,by_id[k]) for k in chosen)
print(len(jobs),'tiles scored, priority review',list(chosen))
(out/'Review.html').write_text("""<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Rijeka · District review</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1520px;background:#0b171d;color:#eef6f5;font:16px/1.45 'Segoe UI',sans-serif;padding:3%}
a,span{color:#81e7cd;font-weight:650;text-decoration:none}a:hover{text-decoration:underline}
h1,h2{line-height:1.12;letter-spacing:-.03em}h1{font-size:clamp(34px,4vw,60px);margin:.1em 0}h2{font-size:21px;margin:.7em 0}
p{color:#b4cbd0;margin:.6em 0;max-width:84ch}nav,header{display:flex;align-items:center;justify-content:space-between;gap:12px}
nav{position:sticky;top:0;background:#0b171df5;padding:14px 0;z-index:3;flex-wrap:wrap;border-bottom:1px solid #33515b}
section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(380px,100%),1fr));gap:18px;margin:18px 0}
article{min-width:0;background:#13272e;padding:16px;border:1px solid #2b444c;border-radius:12px}
article p{font-size:14px}article div{position:relative;overflow:hidden}img,svg{display:block;width:100%;aspect-ratio:1}svg{position:absolute;inset:0;opacity:var(--mix,.88);pointer-events:none}
label{display:flex;align-items:center;gap:8px}input{accent-color:#81e7cd}small{color:#abbfc2}
</style>
<span>URBAN JUNGLE &nbsp; / &nbsp; RIJEKA</span><h1>District review</h1>
<p>Compare the game footprints with the local satellite capture. Each square covers 384 m. Colour and slope flags are leads for inspection. Roof shadows, trees above pavement and image offsets can trigger them.</p>
<small>Local reference only · Satellite © Google and its providers via Aleph · © OpenStreetMap contributors · DGU heights</small>
<nav><label>Overlay <input type="range" min="0" max="100" value="88" oninput="document.body.style.setProperty('--mix',this.value/100)"></label>
<div><b style="color:#ffcb52">Tanks and stacks</b> · <span>Halls</span> · Other buildings · <b style="color:#ff816e">Roads</b></div>
<a href="queue.csv">Full review queue ↗</a></nav><section>"""+cards+"</section>",encoding='utf8')
