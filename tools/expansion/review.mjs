// Build a local review sheet of the game's own rendered views.
import { writeFileSync, existsSync } from 'node:fs';
const port = Number(process.argv[2] ?? 5173);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Expected the local game port');
const dir = '.shots/expansion/';
const home = 'http://127.0.0.1:' + port + '/';
const examples = [
  ['Toretta','Zvonimirova ulica','Toretta · shopping centre',-2587,-1180,272],
  ['BivioD403','Zvonimirova ulica','West · refinery junction',-2066,-974,299],
  ['Krnjevo','Zvonimirova ulica','West · Krnjevo approach',-2780,-1189,272.6],
  ['ZTC','Zvonimirova ulica','West · ZTC parking',-2668,-1184,272.6],
  ['Exit','Krešimirova ulica','West · city exit',-1354.75,-481.7,311.5],
  ['Station','Ulica Milutina Barača','West · oil terminal',-2489,-859,276],
  ['Kantrida','Istarska ulica','West · coast',-5008.11,-1398.86,271],
  ['Campus','Sveučilišna avenija','East · university',1847.69,-192.89,215],
  ['Coast','Pristanište Podbok','Southeast · bay',9251.26,3268.68,304],
  ['Hill','Grohovski put','North · hills',-6.71,-3995.78,308],
  ['West','Opatijska ulica','West · outskirts',-8056.28,-2574.33,85],
  ['Hinterland','Zorzići','North · countryside',-3222.38,-7299.97,321],
  ['Centre','Riva','Handcrafted centre',-254,81.55,299],
];
const day = ([file,title,desc,x,z,h]) => `<article><a href="${home}?showcase=day&x=${x}&z=${z}&h=${h}&time=14.9&q=high">
<img src="${file}.jpg" alt="${title}"><div><span><small>${desc}</small><b>${title}</b></span><i>Drive ↗</i></div></a></article>`;
const vista = file => `<a href="${file}.jpg"><img src="${file}.jpg" alt="Aerial view of ${file}"></a>`;
for (const [k] of examples) if (!existsSync(dir+k+'.jpg')) throw Error('Run smoke.mjs first');
writeFileSync(dir+'Review.html', `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Greater Rijeka · Urban Jungle</title>
<style>
*{box-sizing:border-box}body{background:#0d191e;color:#eef6f4;max-width:1390px;margin:auto;padding:2.5% 3% 4%;font:16px/1.45 'Segoe UI',sans-serif}
header,div{display:flex;align-items:center;justify-content:space-between;gap:14px}header{border-bottom:1px solid #38494f;padding-bottom:15px}
a{color:inherit;text-decoration:none}a:hover b,header a:hover{color:#86e7cf}h1{font-size:clamp(22px,3vw,38px);letter-spacing:-.03em;line-height:1.2;margin:5px 0}
small{display:block;color:#86e7cf;font-size:12px;letter-spacing:1.6px;text-transform:uppercase;font-weight:650}p,footer{color:#b4cacf}section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
article{border:1px solid #34494e;background:#14272e;overflow:hidden;border-radius:10px}article:hover{border-color:#86e7cf}img{width:100%;display:block}
div{padding:13px 18px}b{font-size:20px;letter-spacing:-.3px}i{font-style:normal;color:#133630;background:#86e7cf;border-radius:6px;padding:8px 14px;font-weight:650}h2{font-size:23px;margin:32px 0 15px}
footer{padding-top:20px;font-size:13px}footer a{color:#86e7cf}
@media(max-width:740px){section{grid-template-columns:1fr}b{font-size:18px}}
</style>
<header><span><small>Urban Jungle &nbsp; / &nbsp; Rijeka</small><h1>Drive the expanded map</h1></span><a href="${home}">Open game ↗</a></header>
<p>Choose a starting street. Press W or ↑ to drive. Each link opens the local game on port ${port}.</p>
<section>${examples.map(day).join('')}<article><a href="coverage.png"><img src="coverage.png" alt="Polygon coverage map"><div><span><small>247.65 km²</small><b>View the complete map ↗</b></span></div></a></article></section>
<h2>Western neighbourhoods</h2><section>${['Turnic','TorettaAerial','ForkAerial','Autotrolej'].map(vista).join('')}</section>
<h2>Industrial waterfront</h2><section>${['Tank-close','Tank'].map(vista).join('')}</section>
<h2>From the air</h2><section>${['Panorama','Aerial','Inland','Bay','Skyline','Port'].map(vista).join('')}</section>
<footer>Map data © OpenStreetMap contributors · DGU elevation samples · Aleph capture, satellite classification © Google and its providers · <a href="coverage.json">Coverage report ↗</a></footer>
</html>`);
