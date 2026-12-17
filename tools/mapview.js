// node mapview.js <outprefix> ; env MAPS=dust,ruins,frost ; renders several fixed views of each map (menu hidden, no soldiers)
const puppeteer=require('puppeteer-core');const serve=require('./srv');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const [out]=process.argv.slice(2);const W=+(process.env.W||800),H=+(process.env.H||450);
const VIEWS={dust:[[[0,1.7,26],[0,1.2,0]],[[-20,1.7,-2],[-14,1.3,-10]],[[10,6,-28],[20,1,-20]],[[-3,1.6,10],[-7,0.8,-5]]],
 ruins:[[[0,1.7,26],[0,1.0,0]],[[-6,1.7,6],[-12,1.4,2]],[[20,4,-6],[19,1.5,-19]],[[8,1.7,-24],[0,0.8,-16]]],
 frost:[[[0,1.7,26],[0,1.5,0]],[[14,1.7,-8],[22,1.8,-18]],[[-4,1.7,-12],[-12,1,-14]],[[0,3.5,13],[-6,3.6,22]]]};
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 for(const map of (process.env.MAPS||'dust,ruins,frost').split(',')){
  const p=await b.newPage();await p.setViewport({width:W,height:H});const errs=[];p.on('pageerror',e=>errs.push('PAGEERR '+e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.type()+' '+m.text().slice(0,200))});
  await serve(p);await p.evaluateOnNewDocument(m=>localStorage.setItem('vb.map',JSON.stringify(m)),map);
  await p.goto('http://game/index.html');await p.waitForFunction('window.VB_CHARS&&VB_CHARS.ok&&VB_DEBUG.menuModels.length',{timeout:90000});await sleep(2500);
  await p.evaluate(()=>{document.querySelectorAll('body > *:not(canvas):not(script)').forEach(e=>e.style.display='none');VB_DEBUG.menuModels.forEach(m=>{m.root.visible=false});});
  const files=[];
  for(const [i,v] of (VIEWS[map]||[]).entries()){await p.evaluate(v=>{window.VB_CAM=v},v);await sleep(1200);const f=`/tmp/mv_${map}_${i}.png`;await p.screenshot({path:f});files.push(f);}
  const info=await p.evaluate(()=>{const r=VB_DEBUG.renderer;return r?{calls:r.info.render.calls,tris:r.info.render.triangles,tex:r.info.memory.textures,geo:r.info.memory.geometries}:null});
  console.log(map,JSON.stringify(info),errs.length?errs.slice(0,6):'no errors');await p.close();
  require('child_process').execSync(`python3 -c "
from PIL import Image
fs='${files.join(',')}'.split(',');ims=[Image.open(f) for f in fs];W,H=ims[0].size
o=Image.new('RGB',(W*2,H*2))
for i,im in enumerate(ims):o.paste(im,((i%2)*W,(i//2)*H))
o.save('${out}_${map}.png')"`);}
 await b.close();})();
