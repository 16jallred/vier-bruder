// serves the game on localhost; the page gets a small script first: test settings, error list, and no way to the real squad
import http from 'http'; import fs from 'fs'; import path from 'path';
const CT = { '.js': 'application/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.html': 'text/html', '.woff2': 'font/woff2' };
const HEAD = `<script>window.VB_BROKERS=['ws://localhost:1'];window.__errs=[];addEventListener('error',e=>__errs.push('ERR '+(e.message||(e.target&&(e.target.src||e.target.href)))),true);addEventListener('unhandledrejection',e=>__errs.push('REJ '+e.reason));
(()=>{const ce=console.error;console.error=function(){__errs.push('CON '+[].slice.call(arguments).join(' ').slice(0,400));ce.apply(console,arguments)};const cw=console.warn;console.warn=function(){__errs.push('WARN '+[].slice.call(arguments).join(' ').slice(0,300));cw.apply(console,arguments)};
const q=new URLSearchParams(location.search);for(const [k,v] of q)if(k.startsWith('vb.'))localStorage.setItem(k,v);})();</script>`;
export const serve = (dir, port) => new Promise(ok => { const s = http.createServer((q, r) => {
  const rel = decodeURIComponent(q.url.split('?')[0]).slice(1) || 'index.html', f = globalThis.LIBS && rel.startsWith('__lib/') ? globalThis.LIBS[rel.slice(6)] || '' : path.join(dir, rel);
  if (!(rel.startsWith('__lib/') || f.startsWith(dir)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(f); if (rel === 'index.html') b = Buffer.from(String(b).replace('<head>', '<head>' + HEAD).replace(/VB_SQUAD = "[^"]*"/, 'VB_SQUAD = "simtest"'));
  r.writeHead(200, { 'content-type': CT[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store', 'content-length': b.length }); r.end(b);
}).listen(port, () => ok(s)); });
