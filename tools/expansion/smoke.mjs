import fs from 'node:fs';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {CHROME,DRAW} from '../browser.mjs';
const folder='.shots/expansion';
fs.mkdirSync(folder,{recursive:true});
const server=await createServer({configFile:false,root:process.cwd(),cacheDir:folder+'/vite',server:{host:'127.0.0.1',port:0,open:false,hmr:false,watch:null,fs:{strict:true}},optimizeDeps:{include:['three','three-mesh-bvh','postprocessing','n8ao']}});
let browser;
try {
 await server.listen();
 browser=await chromium.launch({executablePath:CHROME,headless:true,args:[...DRAW,'--mute-audio']});
 const page=await browser.newPage({viewport:{width:1600,height:900}});
 page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('X3595'))console.log('error',m.text().slice(0,470))});
 page.on('pageerror',e=>console.log(e.stack.slice(0,570)));
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 const port=server.httpServer.address().port;
 await page.goto('http://127.0.0.1:'+port+'/?auto=1&q=high&time=14.9&weather=clear&x=-5008.11&z=-1398.86&h=271&cam=chase',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__uj?.ready,null,{timeout:160000,polling:300});
 console.log('READY',await page.evaluate(()=>{const u=window.__uj,e=u.ctx.mods.expansion;return [e?.stats,u.errors.slice(0,3),e?.stream.resident,u.stats().tris,u.ctx.mods.vehicle.state.pos]}));
 const maps=await page.evaluate(async()=>{
   const u=window.__uj,ctx=u.ctx,game=ctx.mods.game;
   const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=900;
   const g=canvas.getContext('2d'),maps={};
   for(const [name,x,z,px] of [['Region',0,-600,.048],['Neighbourhood',-5008,-1398,.62]]){
     ctx.mods.ui.map.draw(g,1600,900,{x,z,px},{fast:false,labels:true});
     maps[name]=canvas.toDataURL('image/jpeg',.94).split(',')[1];
   }
   const gps=game.nav.route({x:-254,z:81.55},{x:-5008,z:-1398});
   if(!gps?.length)throw Error('Missing regional GPS route');
   return maps;
 });
 for (const [k,v] of Object.entries(maps))fs.writeFileSync(folder+'/'+k+'.jpg',Buffer.from(v,'base64'));
 for(const [name,x,z,h,bird] of [
  ['Toretta',-2587,-1180,272],['Krnjevo',-2780,-1189,272.6],['BivioD403',-2066,-974,299],
  ['ZTC',-2668,-1184,272.6],['Autotrolej',-2701,-1189.2,272.6],
  ['Turnic',-2225,-1291,312,[[-2088,105,-1164],[-2225,120,-1350]]],
  ['TorettaAerial',-2674,-1184,273,[[-2600,100,-1080],[-2700,62,-1300]]],
  ['ForkAerial',-2115,-1002,301,[[-2067,115,-953],[-2121,25,-1000]]],
  ['Kantrida',-5008.11,-1398.86,271],['West',-8056.28,-2574.33,85],['Campus',1847.69,-192.89,215],
  ['Hill',-6.71,-3995.78,308],['Coast',9251.26,3268.68,304],['Hinterland',-3222.38,-7299.97,321],
  ['Centre',-254,81.55,299],['Exit',-1413,-538,318],['Station',-2489,-859,276],
  ['Tank',-2489,-859,276,[[-2500,61,-828],[-2462,22,-946]]],
  ['Tank-close',-2269,-1149,116,[[-2276,48,-1153],[-2290,32,-1106]]],
  ['Silos',-2426,-805,295,[[-2374,45,-804],[-2458,17,-746]]],
  ['Skyline',-5008,-1398,93,1],['Aerial',2030,-418,243,1],['Inland',-5439,-5371,143,1],
  ['Panorama',-2620,-1480,123,1],['Bay',-7950,-2800,124,1],['Port',9030,3090,223,1]
 ]){
  const res=await page.evaluate(async({x,z,h,bird})=>{
   const u=window.__uj,e=u.ctx.mods.expansion;
   if(!e)throw new Error('Regional layer missing');
   e.stream.refresh(x,z,true);
   const v=u.ctx.mods.vehicle;
   u.teleport(x,z,h);
   const a=h*Math.PI/180,dx=Math.sin(a),dz=-Math.cos(a),y=u.ctx.ground.heightAt(x,z);
   if(Array.isArray(bird))u.look(...bird,53);
   else if(bird)u.look([x-170*dx,y+164,z-170*dz],[x+160*dx,y+9,z+160*dz],48);
   else u.look(null);
   for(let k=0;k<8;k++){u.frame(1/60);await new Promise(r=>setTimeout(r,40))}
   u.frame(1/60);
   const s=u.stats(),img=u.ctx.canvas.toDataURL('image/jpeg',.94).split(',')[1];
   return {img,tris:s.tris,draw:s.calls,errors:u.errors.slice(0,2),tiles:e.stream.resident,street:u.ctx.roads.nearest(x,z)?.edge.name,cam:u.ctx.camera.position};
  },{x,z,h,bird});
  const {img,...log}=res;console.log(name,JSON.stringify(log).slice(0,490));
  if(log.errors.length || img.length<45000)throw Error('Invalid capture '+name);
  fs.writeFileSync(folder+'/'+name+'.jpg',Buffer.from(img,'base64'));
 }
} finally {await browser?.close();await server.close()}
