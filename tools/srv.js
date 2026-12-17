const fs=require('fs'),path=require('path');const DIR=process.env.VB_DIR||'/mnt/project-files/vier-bruder';
const CT={'.js':'application/javascript','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.html':'text/html','.glb':'model/gltf-binary'};
module.exports=async p=>{await p.setRequestInterception(true);p.on('request',r=>{const u=r.url();
 const NM='/home/user/t/node_modules/';
 if(u.includes('three.min.js'))return r.respond({contentType:CT['.js'],body:fs.readFileSync(NM+'three/build/three.min.js')});
 if(u.includes('mqtt.min.js'))return r.respond({contentType:CT['.js'],body:fs.readFileSync(NM+'mqtt/dist/mqtt.min.js')});
 if(u.includes('GLTFLoader.js'))return r.respond({contentType:CT['.js'],body:fs.readFileSync(NM+'three/examples/js/loaders/GLTFLoader.js')});
 if(u.includes('SkeletonUtils.js'))return r.respond({contentType:CT['.js'],body:fs.readFileSync(NM+'three/examples/js/utils/SkeletonUtils.js')});
 if(u.includes('favicon'))return r.respond({status:404,body:''});
 if(u.includes('fonts.g'))return r.respond({status:200,contentType:'text/css',body:''});
 if(u.startsWith('http://game/')){const rel=decodeURIComponent(u.slice(12).split('?')[0])||'index.html';const f=path.join(DIR,rel);
   if(!fs.existsSync(f))return r.respond({status:404,body:''});return r.respond({contentType:CT[path.extname(f)]||'text/html',body:fs.readFileSync(f)});}
 r.continue();});};
