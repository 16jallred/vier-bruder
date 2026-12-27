/* VIER BRÜDER — maps with ready-made light, wet floors and weather (Black Tide).
   A map with a `base` folder is one packed file (base.json: geometry, light per corner, light in the air, what can be seen from
   where) plus textures: a light map with the direction the light comes from, a sheet of reflections (one picture per hall or
   room, four steps of roughness) and the surfaces. Everything is lit here in linear light and tone mapped at the end.
   Moving things are lit from the light in the air; lamps that move (beacons, muzzle flashes, lightning) are added on top.
   The files are built by tools/blacktide (project folder); colliders, spawns and the bots' graph are in maps/blacktide.js. */
(() => {
'use strict';
const T = window.THREE, W = window.VB_WORLD, CH = window.VB_CHARS;
if (!T || !W || !W.unpackRoom) return;
const V3 = T.Vector3, V4 = T.Vector4, D = () => window.VB_DEBUG, NF = 8, NB = 3;
const breathe = () => new Promise(r => setTimeout(r, 0));
// surfaces in the order of the packer: base roughness of the picture, bump strength, how much of a floor made of it is damp
const SURF = { concrete: [0.8, 1, 1], cfloor: [0.6, 1, 1], apron: [0.45, 1, 1], hull: [0.55, 1, 0], paint: [0.45, 0.8, 0], rock: [0.6, 1.2, 0], block: [0.68, 0.5, 0], steel: [0.35, 0.7, 0], rust: [0.7, 1, 0], tread: [0.42, 1.1, 0.35], grate: [0.5, 1.1, 0], corr: [0.5, 1.2, 0], wood: [0.8, 1, 0], cloth: [0.95, 0.9, 0], tiles: [0.5, 0.9, 0], plain: [0.5, 0.5, 0] };
const NAMES = Object.keys(SURF), BIG = 5;   // the first five pictures are 1024 wide, the others 512

/* ---------- unpacking ---------- */
async function parse(j) {
  const raw = await W.unpackRoom(j), S = []; let o = 0; for (const n of j.dirs) { S.push(raw.subarray(o, o + n)); o += n; }
  await breathe();
  const NV = j.chunks.reduce((a, c) => a + c.n, 0);
  const ints = b => { const r = new Int32Array(NV); let p = 0, a = 0; for (let i = 0; i < NV; i++) { let v = 0, s = 0, x; do { x = b[p++]; v |= (x & 127) << s; s += 7; } while (x & 128); a += (v >>> 1) ^ -(v & 1); r[i] = a; } return r; };
  const bytes = (q, rel) => { const d = new Uint8Array(NV * 4); q.forEach((k, c) => { const b = S[k]; let a = 0; for (let i = 0; i < NV; i++) { a = (a + b[i]) & 255; d[i * 4 + c] = a; } }); for (let i = 0; i < NV; i++) if (rel) { const k = i * 4; d[k + 1] += d[k]; d[k + 2] += d[k + 1]; } return d; };
  const P = [ints(S[0]), ints(S[1]), ints(S[2])]; await breathe();
  const aN = bytes([3, 4, 5, 6]), aC = bytes([7, 8, 9, 10], true), aL = bytes([11, 12, 13, 14], true), aD = bytes([15, 16, 17, 18]); await breathe();
  const L = [ints(S[19]), ints(S[20])], U = [ints(S[21]), ints(S[22])], I = S[23]; for (let i = 0; i < NV; i++) if (aC[i * 4 + 3] > 127) { const k = i * 4, u = L[0][i], v = L[1][i]; aL[k] = u & 255; aL[k + 1] = u >> 8; aL[k + 2] = v & 255; aL[k + 3] = v >> 8; }
  let ip = 0, v0 = 0; const out = [];
  for (const c of j.chunks) {
    const n = c.n, pos = new Int16Array(n * 4), g = new T.BufferGeometry(), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], cut = a => new T.BufferAttribute(a.slice(v0 * 4, (v0 + n) * 4), 4, true);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = P[k][v0 + i]; pos[i * 4 + k] = v; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
    g.setAttribute('position', new T.BufferAttribute(pos, 4)); g.setAttribute('aN', cut(aN)); g.setAttribute('aC', cut(aC)); g.setAttribute('aD', cut(aD));
    g.setAttribute('aL', cut(aL));   // light: a colour, or a place on the light map (two 16 bit numbers in the same four bytes)
    if (c.k !== 2) { const at = c.k === 1, uv = at ? new Uint16Array(n * 2) : new Float32Array(n * 2), m = at ? 65535 / 16384 : 1 / 1024; for (let i = 0; i < n; i++) { uv[i * 2] = U[0][v0 + i] * m; uv[i * 2 + 1] = U[1][v0 + i] * m; } g.setAttribute('uv', new T.BufferAttribute(uv, 2, at)); }
    const ix = n > 65535 ? new Uint32Array(c.t) : new Uint16Array(c.t); let top = 0;
    for (let i = 0; i < c.t; i++) { let v = 0, s = 0, x; do { x = I[ip++]; v |= (x & 127) << s; s += 7; } while (x & 128); const q = top - v; ix[i] = q; if (q >= top) top = q + 1; }
    g.setIndex(new T.BufferAttribute(ix, 1)); v0 += n;
    g.boundingBox = new T.Box3(new V3(...mn), new V3(...mx)); g.boundingSphere = g.boundingBox.getBoundingSphere(new T.Sphere()); out.push({ g, c });
  }
  const [gx, gy, gz] = [j.grid[0], j.grid[1], j.grid[2]], img = b => { const t = new T.DataTexture(new Uint8Array(b), gx, gy * gz, T.RGBAFormat); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t; };
  return { chunks: out, air: img(S[24]), aird: img(S[25]), vis: new Uint32Array(new Uint8Array(S[26]).buffer), j };
}

/* ---------- loading, once per folder ---------- */
const bases = {}; let active = null;
function bar(r) {
  let el = document.getElementById('baseLoad');
  if (!el) { el = document.createElement('div'); el.id = 'baseLoad'; el.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:30;padding:14px 22px;border-radius:12px;background:rgba(8,11,14,.86);color:#dfe6ea;font:600 17px "Barlow Condensed",sans-serif;letter-spacing:.04em;pointer-events:none;text-align:center'; document.body.appendChild(el); }
  el.style.display = r && !r.ready && active === r ? 'block' : 'none';
  if (r) el.textContent = r.failed ? 'The base could not load. Trying again…' : 'Opening the sea gate ' + Math.round(r.got * 100) + '%';
}
const FILES = ['light.jpg', 'dir.jpg', 'open.jpg', 'refl.jpg', 'sky.jpg', 'detail.jpg', 'art.webp', ...NAMES.flatMap(k => [k + '.jpg', k + '_x.jpg'])];
function load(dir) { if (bases[dir]) return bases[dir]; const r = bases[dir] = { dir, got: 0, ready: false, wait: [], tries: 0 }; fill(r); return r; }
function fill(r) {
  const dir = r.dir, n = FILES.length + 1; let done = 0; r.failed = false; const tick = () => { done++; r.got = done / (n + 1); bar(r); };
  const tex = f => new Promise((ok, no) => new T.TextureLoader().load(dir + f, t => {
    const k = f.replace(/\.\w+$/, ''), flat = /^(light|dir|open|refl|sky)$/.test(k); t.flipY = false; t.needsUpdate = true;
    if (flat) { t.minFilter = T.LinearFilter; t.generateMipmaps = false; if (k === 'sky') t.wrapS = T.RepeatWrapping; } else { if (k !== 'art') t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = /_x$/.test(k) ? 2 : 4; }
    tick(); ok([k, t]);
  }, undefined, no));
  Promise.all([fetch(dir + 'base.json').then(x => { if (!x.ok) throw new Error('base ' + x.status); return x.json(); }).then(j => { tick(); return parse(j); }), ...FILES.map(tex)])
    .then(([data, ...t]) => { r.data = data; r.tex = Object.fromEntries(t); r.ready = true; r.got = 1; bar(r); r.wait.splice(0).forEach(f => f()); })
    .catch(e => { console.warn('base', e); r.failed = true; bar(r); setTimeout(() => fill(r), Math.min(2000 * ++r.tries, 10000)); });   // keep trying: a phone that lost its signal gets the map later
}

/* ---------- shader pieces ---------- */
const arr = (n, f) => Array.from({ length: n }, f), NP = 9;
const U = {   // shared by everything on the map
  rLM: { value: null }, rDM: { value: null }, rOP: { value: null }, rRF: { value: null }, rDT: { value: null }, rSK: { value: null }, rAR: { value: null }, rAD: { value: null },
  rLift: { value: 2.1 }, rT: { value: 0 }, rMen: { value: 0 }, rHQ: { value: 1 }, rExp: { value: 1 }, rWB: { value: new V3(1, 1, 1) }, rBolt: { value: 0 }, rBD: { value: new V3(0.7, 0.5, 0.5) }, rRain: { value: 1 },
  rPc: { value: arr(NP, () => new V3()) }, rPa: { value: arr(NP, () => new V3()) }, rPb: { value: arr(NP, () => new V3()) }, rPe: { value: arr(NP, () => 1) },
  rTA: { value: null }, rTB: { value: null }, rTX: { value: null }, rSf: { value: NAMES.map(k => new V3(...SURF[k])) },
  rFeet: { value: arr(NF, () => new V4(0, -99, 0, 1)) }, rFN: { value: 0 },
  rFl: { value: arr(2, () => new V4(0, -99, 0, 0)) }, rFc: { value: arr(2, () => new V3(1, 0.62, 0.28)) },
  rBe: { value: arr(NB, () => new V4(0, -99, 0, 0)) }, rBc: { value: arr(NB, () => new V4(0, 0, 0, -1)) },
};
let EM = 6, KL = 60, GR = [73, 10, 49, 0.7, 1.45];
const COMMON = () => `
uniform sampler2D rRF; uniform sampler2D rDT; uniform sampler2D rAR; uniform sampler2D rAD;
uniform float rLift; uniform float rMen; uniform float rT; uniform float rHQ; uniform float rExp; uniform vec3 rWB; uniform float rBolt; uniform vec3 rBD; uniform vec4 rFeet[${NF}]; uniform int rFN; uniform vec4 rFl[2]; uniform vec3 rFc[2]; uniform vec4 rBe[${NB}]; uniform vec4 rBc[${NB}];
vec3 rLin(vec3 c){ return c*(c*(c*0.305306011+0.682171111)+0.012522878); }
vec3 rDec(vec3 c){ return (exp2(c*${Math.log2(1 + KL * EM).toFixed(5)})-1.0)*${(1 / KL).toFixed(6)}*rLift; }
vec3 rDecR(vec3 c){ return (exp2(c*${Math.log2(1 + KL * 16).toFixed(5)})-1.0)*${(1 / KL).toFixed(6)}; }
vec2 rOctE(vec3 d){ d/=abs(d.x)+abs(d.y)+abs(d.z); vec2 s=vec2(d.x>=0.0?1.0:-1.0,d.z>=0.0?1.0:-1.0); return d.y>=0.0?d.xz:(1.0-abs(d.zx))*s; }
vec3 rOctD(vec2 e){ vec3 n=vec3(e.x,1.0-abs(e.x)-abs(e.y),e.y); if(n.y<0.0) n.xz=(1.0-abs(n.zx))*vec2(n.x>=0.0?1.0:-1.0,n.z>=0.0?1.0:-1.0); return normalize(n); }
// reflection of place i in direction d at roughness r: four steps on one sheet
vec3 rReflect(float i, vec3 d, float r){
  vec2 e=rOctE(d)*0.5+0.5; vec2 a=vec2(mod(i,3.0),floor(i/3.0+0.01))*256.0+1.0+e*254.0, b=vec2(768.0+mod(i,2.0)*128.0,floor(i*0.5+0.01)*128.0)+1.0+e*126.0, c=vec2(i*64.0,768.0)+1.0+e*62.0, f=vec2(i*32.0,832.0)+1.0+e*30.0; float l=0.0; vec2 p,q;
  if(r<0.28){ p=a; q=b; l=clamp((r-0.06)/0.22,0.0,1.0); } else if(r<0.52){ p=b; q=c; l=(r-0.28)/0.24; } else { p=c; q=f; l=clamp((r-0.52)/0.33,0.0,1.0); }
  return mix(rDecR(texture2D(rRF,p/1024.0).rgb),rDecR(texture2D(rRF,q/1024.0).rgb),l)*(i>7.5?1.25:rLift);
}
vec2 rAB(float r,float nv){ vec4 q=r*vec4(-1.0,-0.0275,-0.572,0.022)+vec4(1.0,0.0425,1.04,-0.04); float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; return vec2(-1.04,1.04)*a+q.zw; }
// light in the air: colour and sky share, direction
void rAir(vec3 p, out vec4 c, out vec3 d){
  vec2 uv=clamp(p.xz-vec2(${(-(GR[0] - 1) / 2).toFixed(1)},${(-(GR[2] - 1) / 2).toFixed(1)}),0.0,1000.0); uv=min(uv,vec2(${(GR[0] - 1).toFixed(1)},${(GR[2] - 1).toFixed(1)}))+0.5; float y=clamp((p.y-${GR[3].toFixed(2)})/${GR[4].toFixed(3)},0.0,${(GR[1] - 1.001).toFixed(3)}),k=floor(y); y-=k;
  vec2 s=vec2(${(1 / GR[0]).toFixed(7)},${(1 / (GR[1] * GR[2])).toFixed(7)}); vec2 a=vec2(uv.x,uv.y+k*${GR[2].toFixed(1)})*s,b=vec2(uv.x,uv.y+(k+1.0)*${GR[2].toFixed(1)})*s;
  c=mix(texture2D(rAR,a),texture2D(rAR,b),y); c.rgb=rDec(c.rgb); d=(mix(texture2D(rAD,a).rgb,texture2D(rAD,b).rgb,y)-0.5)*3.9;
}
// soldiers darken the ground they stand on and throw a soft shadow away from the strongest light
float rBody(vec3 p, vec3 n, vec3 L, float k){ float o=1.0;
  for(int i=0;i<${NF};i++){ if(i>=rFN) break; vec4 f=rFeet[i]; vec3 q=p-f.xyz; float r2=dot(q.xz,q.xz); if(r2>36.0||q.y>2.2||q.y<-4.0) continue;
    o*=1.0-0.55*exp(-r2/0.11)*smoothstep(0.5,0.0,abs(q.y));
    vec3 a=vec3(0.0,0.30,0.0)-q, u=vec3(0.0,max(f.w-0.55,0.05),0.0); float b=dot(L,u), c=dot(u,u), d=dot(L,a), e=dot(u,a), m=max(c-b*b,1e-3); float t=clamp((b*d-e)/m,0.0,1.0), s=max(dot(a+u*t,L),0.0); float g=length(a+u*t-L*s);
    o*=1.0-k*0.85*smoothstep(0.30+0.16*s,0.10-0.02*s,g)*smoothstep(0.02,0.25,s)*smoothstep(5.0,2.0,s); }
  return o; }
vec3 rMoving(vec3 p, vec3 n, float place){ vec3 e=vec3(0.0);
  for(int i=0;i<2;i++){ vec4 f=rFl[i]; if(f.w<=0.0) continue; vec3 l=f.xyz-p; float d2=dot(l,l); e+=rFc[i]*f.w*max(dot(n,l)*inversesqrt(d2+0.01)*0.85+0.15,0.0)/(d2+0.35)*smoothstep(80.0,20.0,d2); }
  for(int i=0;i<${NB};i++){ vec4 b=rBe[i]; if(b.y<-50.0||abs(rBc[i].w-place)>0.5) continue; vec3 l=b.xyz-p; float d2=dot(l,l); if(d2>200.0) continue; vec2 h=-l.xz*inversesqrt(dot(l.xz,l.xz)+0.02); float c=abs(dot(h,vec2(cos(b.w),sin(b.w)))); c*=c; c*=c; c*=c; e+=rBc[i].rgb*c*max(dot(n,l)*inversesqrt(d2+0.01)*0.8+0.2,0.0)*9.0/(d2+1.2)*smoothstep(200.0,70.0,d2); }
  return e; }
vec3 rTone(vec3 x){ x=max(x*rExp*rWB,0.0); x=pow(clamp((x*(2.51*x+0.15))/(x*(2.43*x+0.70)+0.20),0.0,1.0),vec3(1.0/2.2)); return clamp(mix(vec3(dot(x,vec3(0.3,0.59,0.11))),x,1.08),0.0,1.0); }
float rSpec(vec3 n, vec3 v, vec3 l, float r){ vec3 h=normalize(v+l); float nh=max(dot(n,h),0.0),nv=max(dot(n,v),0.05),nl=max(dot(n,l),0.0),a=r*r,d=nh*nh*(a*a-1.0)+1.0,k=a*0.5; return min(a*a/(3.14159*d*d)*0.25/((nv*(1.0-k)+k)*(nl*(1.0-k)+k)),10.0)*nl; }
`;
const BOX = `uniform vec3 rPc[${NP}]; uniform vec3 rPa[${NP}]; uniform vec3 rPb[${NP}]; uniform float rPe[${NP}];
void rBox(float i, out vec3 c, out vec3 a, out vec3 b, out float e){
#if __VERSION__>=300
  int k=int(i); c=rPc[k]; a=rPa[k]; b=rPb[k]; e=rPe[k];
#else
  c=a=b=vec3(0.0); e=1.0; for(int k=0;k<${NP};k++) if(abs(float(k)-i)<0.5){ c=rPc[k]; a=rPa[k]; b=rPb[k]; e=rPe[k]; }
#endif
}`;
const VERT = () => `
attribute vec4 aN; attribute vec4 aC; attribute vec4 aD; attribute vec4 aL; uniform vec3 rSf[16];
varying vec3 vP; varying vec3 vN; varying vec4 vUv; varying vec4 vC; varying vec4 vD; varying vec4 vR; varying vec4 vS; varying vec4 vL;
vec3 oct(vec2 e){ e=e*2.0-1.0; vec3 n=vec3(e.x,1.0-abs(e.x)-abs(e.y),e.y); if(n.y<0.0) n.xz=(1.0-abs(n.zx))*vec2(n.x>=0.0?1.0:-1.0,n.z>=0.0?1.0:-1.0); return normalize(n); }
void main(){
  vec4 w=modelMatrix*vec4(position,1.0); vP=w.xyz; vN=oct(aN.xy); float q=floor(aC.w*255.0+0.5), lm=step(127.5,q), pr=floor(aD.w*255.0+0.5), la=floor(pr/16.0+0.001); q=(q-128.0*lm)/127.0;
  vec3 sf=rSf[int(la)]; vC=vec4(aC.rgb,q*q*16.0); vR=vec4(aN.zw,pr-16.0*la,lm); vS=vec4(la,sf); vec4 b=floor(aL*255.0+0.5); vUv=vec4(uv,lm>0.5?vec2(b.x+b.y*256.0,b.z+b.w*256.0)/65535.0:vec2(0.0)); vL=aL; vD=vec4(oct(aD.xy),aD.z);
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const FRAG = () => `
uniform sampler2D rLM; uniform sampler2D rDM; uniform sampler2D rOP; uniform float rRain;
#ifdef BART
uniform sampler2D map;
#elif __VERSION__>=300
uniform highp sampler2DArray rTA; uniform highp sampler2DArray rTB; uniform highp sampler2DArray rTX;
#endif
varying vec3 vP; varying vec3 vN; varying vec4 vUv; varying vec4 vC; varying vec4 vD; varying vec4 vR; varying vec4 vS; varying vec4 vL;
${COMMON()}
${BOX}
void main(){
  vec3 g=normalize(vN), V=cameraPosition-vP; float dist=length(V); V/=dist;
  vec3 n=g; float ro=vR.x, me=vR.y, al=1.0, place=floor(vR.z+0.5); vec3 A=rLin(vC.rgb); bool lm=vR.w>0.5;
#ifdef BART
  vec4 tx=texture2D(map,vUv.xy); if(tx.a<0.02) discard; al=tx.a; A*=rLin(tx.rgb);
#elif __VERSION__>=300
  { float la=floor(vS.x+0.5); vec2 uv=vUv.xy; vec3 x=texture(rTX,vec3(uv,la)).rgb; if(la<${BIG - 1}.5) A*=rLin(texture(rTA,vec3(uv,la)).rgb); else A*=rLin(texture(rTB,vec3(uv,la-${BIG}.0)).rgb); ro=x.b*vR.x/vS.y;
    vec3 q1=dFdx(vP),q2=dFdy(vP); vec2 s1=dFdx(uv),s2=dFdy(uv); float dt=s1.x*s2.y-s1.y*s2.x; vec3 S=(q1*s2.y-q2*s1.y)*sign(dt),R=(q2*s1.x-q1*s2.x)*sign(dt); float m=max(dot(S,S),dot(R,R)); if(m>0.0){ float im=inversesqrt(m); vec2 b=(x.rg*2.0-1.0)*vS.z; n=normalize(g+S*im*b.x+R*im*b.y); } }
#else
  A*=0.5;   // very old phones: plain surfaces
#endif
  vec3 E, dd; float op;
  if(lm){
#ifndef BART
    vec2 wq=abs(g.y)>0.7?vP.xz:(abs(g.x)>0.7?vP.zy:vP.xy); float big=texture2D(rDT,wq*0.041).g*0.6+texture2D(rDT,wq.yx*0.013+0.37).g*0.4; A*=0.70+0.60*big; ro*=1.12-0.24*texture2D(rDT,wq*0.023+0.61).g;
#endif
    E=rDec(texture2D(rLM,vUv.zw).rgb); dd=texture2D(rDM,vUv.zw).rgb*2.0-1.0; op=texture2D(rOP,vUv.zw).r; }
  else { E=rDec(vL.rgb); dd=normalize(vD.xyz+1e-5)*vD.w; op=vL.a; }
  float k=min(length(dd),1.0); vec3 L=k>0.01?dd/k:g;
#ifndef BART
  E*=mix(1.0,(max(dot(n,L),0.0)+0.18)/(max(dot(g,L),0.0)+0.18),k);
#endif
  float wet=smoothstep(0.03,0.30,op)*rRain, film=0.0;
  if(wet>0.0){
    if(g.y>0.7&&lm&&vS.w>0.0){
      float a=texture2D(rDT,vP.xz*0.055).g*0.55+texture2D(rDT,vP.zx*0.171+0.3).g*0.45; film=smoothstep(0.47,0.60,a+0.05*sin(vP.x*0.7)*sin(vP.z*0.9))*wet; vec2 w2=vec2(0.0);
      if(rHQ>0.5&&dist<26.0){ // rings of falling drops and wind on the puddles
        for(int i=0;i<2;i++){ float fi=float(i); vec2 q=vP.xz*(1.7+fi*0.9)+fi*3.7, c=floor(q); float h=fract(sin(dot(c,vec2(127.1,311.7)))*43758.5453), t=fract(rT*(0.9+0.3*fi)+h), h2=fract(h*57.31); vec2 r=q-c-vec2(0.3+0.4*h2,0.3+0.4*fract(h2*9.7)); float l=length(r), u=(l-t*0.42)*26.0; w2+=r/max(l,0.02)*sin(u)*exp(-u*u*0.12)*(1.0-t)*0.35; } w2*=smoothstep(26.0,10.0,dist);
        w2+=(texture2D(rDT,vP.xz*0.31+rT*vec2(0.05,0.03)).rg-0.5)*0.10; w2/=1.0+dist*dist*0.05; }
      n=normalize(mix(n,vec3(w2.x,1.0,w2.y),film)); A*=mix(1.0,0.42,film)*mix(1.0,0.72,wet); ro=mix(mix(ro,ro*0.66,wet),0.05,film); me*=1.0-film;
    } else { A*=mix(1.0,0.74,wet); ro*=mix(1.0,0.72,wet); }
  }
  else if(lm&&g.y>0.7&&vS.w>0.0){ float a=texture2D(rDT,vP.xz*0.047+0.17).g*0.6+texture2D(rDT,vP.zx*0.131).g*0.4; film=smoothstep(0.53,0.69,a)*vS.w; ro=mix(ro,0.24,film); A*=1.0-0.46*film; n=normalize(mix(n,g,film*0.92)); }   // damp patches indoors
  { vec3 q1=dFdx(n),q2=dFdy(n); float v2=min(0.5*(dot(q1,q1)+dot(q2,q2)),0.20); ro=clamp(ro,0.05,1.0); ro=sqrt(sqrt(ro*ro*ro*ro+v2)); }   // bumps smaller than a pixel turn into roughness instead of sparkle
  ro=clamp(ro,0.05,1.0); float nv=clamp(dot(n,V),0.03,1.0); vec3 F0=mix(vec3(0.04),A,me), df=A*(1.0-me);
  float body=rBody(vP,g,L,k*0.9); E*=body; E+=rMoving(vP,n,place); vec3 pc,pa,pb; float pe; rBox(place,pc,pa,pb,pe);
  E+=vec3(0.75,0.85,1.0)*rBolt*op*(0.55+0.45*dot(n,rBD));
  float le=dot(E,vec3(0.3,0.59,0.11));
  vec3 C=df*E*0.31831;
  vec3 r=reflect(-V,n); r.y=g.y>0.7?max(r.y,0.02):r.y;
  { vec3 bx=mix(pa,pb,step(vec3(0.0),r)); vec3 t=(bx-vP)/(r+vec3(equal(r,vec3(0.0)))*1e-4); vec3 rb=vP+r*max(min(min(t.x,t.y),t.z),0.0)-pc; if(place>7.5) rb=r;
    vec3 Lr=rReflect(place,normalize(rb),ro); float ratio=le/max(pe*(place>7.5?1.25:rLift),0.004); Lr*=mix(min(0.25+ratio,1.15),clamp(ratio,0.0,2.2),smoothstep(0.12,0.6,ro));
    vec2 ab=rAB(ro,nv); C+=Lr*(F0*ab.x+ab.y)*(0.35+0.65*body); }
  if(k>0.05){ float rs=max(ro,0.16); vec3 h=normalize(V+L); C+=E*k*rSpec(n,V,L,rs)/max(dot(g,L),0.25)*(F0+(1.0-F0)*pow(1.0-max(dot(V,h),0.0),5.0))*0.8; }
  C+=A*vC.a;
  if(place>7.5){ float f=1.0-exp(-max(dist-6.0,0.0)*0.0042); f*=smoothstep(60.0,10.0,vP.y)*0.75+0.25; C=mix(C,vec3(0.060,0.072,0.086)*(1.0+4.0*rBolt),f); }
  gl_FragColor=vec4(rTone(C),al);
}`;
const mats = [];
function surface(r, k) {
  if (mats[k]) return mats[k];
  const mt = new T.ShaderMaterial({ uniforms: Object.assign({ map: { value: r.tex.art } }, U), defines: k === 1 ? { BART: 1 } : {}, vertexShader: VERT(), fragmentShader: FRAG(), extensions: { derivatives: true } });
  if (k === 1) { mt.transparent = true; mt.depthWrite = false; mt.polygonOffset = true; mt.polygonOffsetFactor = -1; mt.polygonOffsetUnits = -2; }
  mt.name = 'base-' + k; return (mats[k] = mt);
}
// wire mesh fences: wires 4 mm thick, 5 cm apart, drawn sharp at every distance
let wireMat = null;
const wire = () => wireMat || (wireMat = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide, extensions: { derivatives: true }, vertexShader: VERT(), fragmentShader: `
varying vec3 vP; varying vec3 vN; varying vec4 vUv; varying vec4 vC; varying vec4 vL; varying vec4 vD; varying vec4 vR; varying vec4 vS;
${COMMON()}
void main(){ vec2 q=vUv.xy*20.0, px=max(fwidth(q),1e-4), d=abs(fract(q)-0.5), c=clamp((0.042+0.5*px-d)/px,0.0,1.0)*min(vec2(1.0),0.084/px+0.5*step(px,vec2(0.084))); float a=1.0-(1.0-c.x)*(1.0-c.y); if(a<0.01) discard;
  vec3 V=normalize(cameraPosition-vP), E=rDec(vL.rgb)+rMoving(vP,vN,floor(vR.z+0.5)); vec3 n=normalize(mix(vN,vec3(d.x>d.y?vec2(0.0):vec2((fract(q.x)-0.5)*16.0),0.0),0.4)); vec3 C=rLin(vC.rgb)*E*(0.07+0.12*pow(max(dot(n,normalize(V+vec3(0.0,1.0,0.0))),0.0),8.0)); gl_FragColor=vec4(rTone(C),a); }` }));
// all surfaces in three stacks of pictures, so that a whole room is one draw call. The pictures go straight to the graphics chip.
function sheets(r) {
  const R = D().renderer, gl = R.getContext(); if (!R.capabilities.isWebGL2 || U.rTA.value) return;
  const an = R.extensions.get('EXT_texture_filter_anisotropic'), stack = (list, size, aniso) => {
    const t = new T.DataTexture2DArray(null, size, size, list.length), p = R.properties.get(t), k = gl.TEXTURE_2D_ARRAY, h = gl.createTexture(), c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
    R.state.activeTexture(gl.TEXTURE0); R.state.bindTexture(k, h); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texStorage3D(k, Math.log2(size) + 1, gl.RGBA8, size, size, list.length);
    list.forEach((n, i) => { let im = r.tex[n].image; if (im.width !== size || im.height !== size) { x.drawImage(im, 0, 0, size, size); im = c; } gl.texSubImage3D(k, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, im); });
    gl.generateMipmap(k); [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(([a, v]) => gl.texParameteri(k, a, v)); if (an) gl.texParameteri(k, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, R.capabilities.getMaxAnisotropy()));
    p.__webglTexture = h; p.__webglInit = true; p.__version = t.version; return t; };
  U.rTA.value = stack(NAMES.slice(0, BIG), 1024, 4); U.rTB.value = stack(NAMES.slice(BIG), 512, 4); U.rTX.value = stack(NAMES.map(n => n + '_x'), 512, 2); R.state.unbindTexture();
}
// another map is being played: give the graphics memory back (the files stay, so coming back is quick)
function letGo() {
  const R = D() && D().renderer; if (!R) return; const gl = R.getContext();
  for (const k of ['rTA', 'rTB', 'rTX']) { const t = U[k].value; if (t) { gl.deleteTexture(R.properties.get(t).__webglTexture); R.properties.remove(t); U[k].value = null; } }
  for (const d in bases) if (bases[d].ready) { Object.values(bases[d].tex).forEach(t => t.dispose()); const q = bases[d].data; q.air.dispose(); q.aird.dispose(); q.chunks.forEach(c => c.g.dispose()); if (/iPhone|iPod/.test(navigator.userAgent)) { delete bases[d]; for (const k in mats) delete mats[k]; } }   // Safari ends a page that keeps too much: an iPhone reads the files again next time
}
// the phone took the graphics memory away (a call, another app): the sheets made by hand are made again
addEventListener('load', () => { const R = D() && D().renderer; if (R) R.domElement.addEventListener('webglcontextrestored', () => { for (const k of ['rTA', 'rTB', 'rTX']) U[k].value = null; if (cur && active && active.ready) sheets(active); }); });
let glassMat = null;
const glass = () => glassMat || (glassMat = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: VERT(), fragmentShader: `
varying vec3 vP; varying vec3 vN; varying vec4 vUv; varying vec4 vC; varying vec4 vD; varying vec4 vR; varying vec4 vS; varying vec4 vL; uniform float rRain;
${COMMON()}
${BOX}
void main(){ vec3 n=normalize(vN), V=normalize(cameraPosition-vP); if(dot(n,V)<0.0) n=-n; vec3 r=reflect(-V,n); vec3 pc,pa,pb; float pe; rBox(floor(vR.z+0.5),pc,pa,pb,pe); vec3 bx=mix(pa,pb,step(vec3(0.0),r)), t=(bx-vP)/(r+1e-4); vec3 rb=vR.z>7.5?r:vP+r*max(min(min(t.x,t.y),t.z),0.0)-pc; float f=0.05+0.95*pow(1.0-max(dot(n,V),0.0),5.0); vec3 c=rReflect(vR.z,normalize(rb),0.06)*f; float dirt=texture2D(rDT,(abs(n.y)>0.7?vP.xz:abs(n.x)>0.7?vP.zy:vP.xy)*0.6).g; c+=rLin(vC.rgb)*0.02*dirt; gl_FragColor=vec4(rTone(c),0.10+0.10*dirt+0.6*f); }` }));

/* ---------- soldiers, guns and loose things: lit from the light in the air ---------- */
const FIELDS = ['onBeforeCompile', 'customProgramCacheKey', 'envMap'], touched = new Set();
function lit(m) {
  if (!m || !m.isMeshStandardMaterial || touched.has(m)) return;
  touched.add(m); const own = Object.prototype.hasOwnProperty, keep = {}; FIELDS.forEach(k => { if (own.call(m, k)) keep[k] = m[k]; }); m.userData.baseKeep = keep; const before = m.onBeforeCompile;
  m.onBeforeCompile = function (sh, rn) {
    before.call(this, sh, rn); Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vBP;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vBP=(modelMatrix*vec4(transformed,1.0)).xyz;');
    let f = 'varying vec3 vBP; uniform vec3 rPc[' + NP + '];\n' + COMMON() + sh.fragmentShader; const a = f.indexOf('#include <lights_physical_fragment>'), b = f.indexOf('#include <tonemapping_fragment>'); if (a < 0 || b < 0) return;
    f = f.slice(0, a) + `
  vec3 bN=inverseTransformDirection(normal,viewMatrix), bV=normalize(cameraPosition-vBP), bA=rLin(diffuseColor.rgb); float bR=clamp(roughnessFactor,0.12,1.0), bM=metalnessFactor, bnv=clamp(dot(bN,bV),0.03,1.0);
  vec4 ac; vec3 ad; rAir(vBP,ac,ad); vec3 E=ac.rgb*max(1.0+dot(ad,bN),0.12); float dk=clamp(length(ad)*0.5,0.0,1.0); vec3 aL=normalize(ad+vec3(0.0,1e-3,0.0)); E+=ac.rgb*0.18*(0.5+0.5*bN.y);
  E+=ac.rgb*rMen*(0.30+1.35*max(dot(bN,normalize(bV+vec3(0.0,0.45,0.0))),0.0));   // the four in the menu get a lamp beside the camera
  E+=rMoving(vBP,bN,-9.0)+vec3(0.75,0.85,1.0)*rBolt*ac.a*(0.6+0.4*dot(bN,rBD));
  vec3 bF=mix(vec3(0.04),bA,bM), bC=bA*(1.0-bM)*E*0.31831*1.18; vec3 br=reflect(-bV,bN); vec2 ab=rAB(bR,bnv);
  vec3 bL=rReflect(vBP.x>10.0?8.0:vBP.y<5.6?1.0:0.0,br,max(bR,0.30)); float bE=dot(E,vec3(0.3,0.59,0.11)); bC+=bL/max(dot(bL,vec3(0.3,0.59,0.11))*0.35+0.02,0.02)*min(bE*0.31831,1.6)*0.42*(bF*ab.x+ab.y);
  bC+=ac.rgb*4.0*dk*rSpec(bN,bV,aL,max(bR,0.22))*(bF+(1.0-bF)*pow(1.0-max(dot(bV,normalize(bV+aL)),0.0),5.0))*0.75;
  // a thin rim of the light behind them keeps soldiers readable in dark corners
  bC+=ac.rgb*0.31831*pow(1.0-bnv,3.5)*0.32;
#ifdef USE_EMISSIVEMAP
  bC+=totalEmissiveRadiance;
#endif
  gl_FragColor=vec4(rTone(bC),diffuseColor.a);
` + f.slice(b); sh.fragmentShader = f;
  };
  const ck = m.customProgramCacheKey.call(m); m.customProgramCacheKey = () => 'base-' + ck; m.needsUpdate = true;
}
function unlit() { touched.forEach(m => { const k = m.userData.baseKeep || {}; FIELDS.forEach(f => { if (f in k) m[f] = k[f]; else if (f !== 'envMap') delete m[f]; }); delete m.userData.baseKeep; m.needsUpdate = true; }); touched.clear(); }
const tint0 = W.tint; W.tint = (o, ent) => { if (tint0) tint0(o, ent); if (active && active.ready && o) o.traverse(q => { if (q.isMesh) (Array.isArray(q.material) ? q.material : [q.material]).forEach(lit); }); };

/* ---------- sky, sea, rain, glow ---------- */
const quadGeo = (n, attrs) => { // n camera-facing quads, corner in `position`
  const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n;
  for (const [k, s, a] of attrs) g.setAttribute(k, new T.InstancedBufferAttribute(new Float32Array(a), s)); return g;
};
const SKYF = `vec3 rSky(vec3 d){ float e=max(asin(clamp(d.y,-1.0,1.0)),0.0); vec2 uv=vec2(atan(d.z,d.x)*0.15915494+0.5,1.0-sqrt(e*0.63661977)); uv.y=clamp(uv.y,0.0008,0.9985); vec3 c=texture2D(rSK,uv).rgb; return c*c*2.0; }`;
function sky(g, r) {
  const mt = new T.ShaderMaterial({ uniforms: U, side: T.BackSide, depthWrite: false, depthTest: false, vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform sampler2D rSK; ${COMMON()} ${SKYF}
    void main(){ vec3 d=normalize(vP); vec3 c=rSky(d); float a=atan(d.z,d.x), e=max(d.y,0.0); float cl=texture2D(rDT,d.xz/(e+0.18)*0.05+rT*0.0006).g; c+=vec3(0.55,0.65,0.85)*rBolt*(0.35+1.5*cl*cl)*exp(-2.2*(1.0-dot(d,normalize(vec3(rBD.x,0.25,rBD.z))))); gl_FragColor=vec4(rTone(c*1.05),1.0); }` });
  const me = new T.Mesh(new T.SphereGeometry(400, 40, 24), mt); me.frustumCulled = false; me.renderOrder = -10; me.userData.fly = true; g.add(me); return me;
}
function sea(g, m) {
  const P = [], I = [], add = (x0, z0, x1, z1, sx, sz) => { const nx = Math.max(1, Math.round((x1 - x0) / sx)), nz = Math.max(1, Math.round((z1 - z0) / sz)), b = P.length / 3; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) P.push(x0 + (x1 - x0) * i / nx, m.sea, z0 + (z1 - z0) * j / nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = b + j * (nx + 1) + i; I.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); } };
  add(29.36, -7.3, 36, 7.3, 1.7, 1.8); add(36, -60, 150, 60, 2.4, 2.4); add(150, -60, 480, 60, 30, 20); add(36, 60, 480, 480, 40, 40); add(36, -480, 480, -60, 40, 40); add(8, 24.45, 36, 60, 2.8, 3); add(-120, 60, 36, 480, 40, 40); add(-60, 28, 8, 60, 9, 8); add(8, -480, 36, -24.6, 14, 60);
  const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(P, 3)); q.setIndex(I);
  const mt = new T.ShaderMaterial({ uniforms: U, vertexShader: `uniform float rT; varying vec3 vP; varying float vH;
    float wv(vec2 p){ return sin(dot(p,vec2(0.21,0.05))-rT*1.15)*0.5+sin(dot(p,vec2(0.13,-0.17))-rT*0.95+1.3)*0.35+sin(dot(p,vec2(0.41,0.23))-rT*1.7+0.4)*0.18; }
    void main(){ vP=position; float a=smoothstep(37.0,75.0,max(position.x,position.z+14.0))*0.55+0.05; a*=smoothstep(170.0,110.0,length(position.xz))*0.9+0.1; vH=wv(position.xz)*a; vP.y+=vH; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0); }`,
    fragmentShader: `uniform sampler2D rSK; varying vec3 vP; varying float vH; ${COMMON()} ${SKYF}
    void main(){ vec3 V=cameraPosition-vP; float d=length(V); V/=d; vec2 p=vP.xz; float fa=smoothstep(140.0,20.0,d), op=smoothstep(36.0,60.0,max(p.x,p.y+12.0));
      vec2 n1=texture2D(rDT,p*0.035+rT*vec2(0.012,0.004)).rg-0.5, n2=texture2D(rDT,p*0.11-rT*vec2(0.017,0.021)).gr-0.5, n3=texture2D(rDT,p*0.42+rT*vec2(-0.06,0.035)).rg-0.5; vec2 s=n1*0.55+n2*0.45*mix(0.35,1.0,fa)+n3*0.30*fa*fa; s*=mix(0.45,1.0,op)*mix(0.42,1.0,fa);
      vec3 n=normalize(vec3(-s.x-0.04,1.0,-s.y)); float nv=max(dot(n,V),0.0), F=0.02+0.98*pow(1.0-nv,5.0); F*=mix(0.62,1.0,smoothstep(0.0,0.25,V.y)); vec3 r=reflect(-V,n); r.y=abs(r.y)+0.015;
      vec3 c=vec3(0.004,0.0105,0.0125)*(1.0+0.6*vH); c+=rSky(normalize(r))*F; if(p.x<44.0) c+=rReflect(8.0,r,0.26)*F*0.7*smoothstep(44.0,30.0,p.x);
      float fo=texture2D(rDT,p*0.09+n1*0.25+rT*vec2(0.01,0.0)).g*0.5+texture2D(rDT,p*0.31-n2*0.2).g*0.5; float crest=smoothstep(0.10,0.42,vH+(fo-0.5)*0.75)*op; float edge=1.0-smoothstep(0.0,0.9+0.6*fo,min(abs(p.x-36.0)+step(abs(p.y),7.2)*9.0,min(abs(abs(p.y)-7.3)+step(36.0,p.x)*9.0+step(p.x,29.0)*9.0,abs(p.y-24.5)+step(36.0,p.x)*9.0)));
      c+=vec3(0.075,0.088,0.098)*(crest*0.8+edge*0.7)*smoothstep(0.42,0.70,fo+0.12*crest)*(1.0+6.0*rBolt); c+=vec3(0.05,0.06,0.08)*rBolt*(0.3+F*4.0);
      vec3 hz=rSky(normalize(vec3(-V.x,0.012,-V.z))); c=mix(c,hz*0.92,1.0-exp(-pow(d*0.0036,1.6))); gl_FragColor=vec4(rTone(c),1.0); }` });
  const me = new T.Mesh(q, mt); me.frustumCulled = false; g.add(me); return me;
}
function rain(g, m) {
  const n = 1500, P = [], S = []; for (let i = 0; i < n; i++) { const a = [Math.random(), Math.random(), Math.random()], s = Math.random(); P.push(...a, ...a); S.push(0, s, 1, s); }
  const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(P, 3)); q.setAttribute('e', new T.Float32BufferAttribute(S, 2));
  const roofs = (m.roofs || []).slice(0, 4), test = roofs.map(b => `if(p.x>${b[0].toFixed(2)}&&p.x<${b[1].toFixed(2)}&&p.z>${b[2].toFixed(2)}&&p.z<${b[3].toFixed(2)}&&p.y<${b[4].toFixed(2)}) a=0.0;`).join('');
  const mt = new T.ShaderMaterial({ uniforms: Object.assign({ c: { value: new V3() } }, U), transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `attribute vec2 e; uniform float rT; uniform vec3 c; varying float a; void main(){ vec3 B=vec3(28.0,15.0,28.0), v=vec3(-3.2,-15.0-3.0*e.y,1.6); vec3 p=mod(position*B+v*rT*(0.92+0.16*e.y)-c,B)-B*0.5+c; vec3 q=cameraPosition-p; float d=length(q); a=0.34*smoothstep(0.6,2.2,d)*smoothstep(26.0,9.0,d)+0.05; p-=normalize(v)*e.x*(0.34+0.3*e.y); if(p.x<${(m.out || 10.6).toFixed(2)}) a=0.0; ${test} gl_Position=a>0.0?projectionMatrix*viewMatrix*vec4(p,1.0):vec4(2.0,2.0,2.0,1.0); }`,
    fragmentShader: 'varying float a; void main(){ gl_FragColor=vec4(vec3(0.55,0.62,0.70)*a,1.0); }' });
  const me = new T.LineSegments(q, mt); me.frustumCulled = false; me.renderOrder = 7; g.add(me); return me;
}
/* soft glow around lamps, blinking lamps, light cones, steam: one draw call each */
function glows(g, r, m, hq) {
  const j = r.data.j, A = [], C = [], E = [], add = (p, c, s, d, mode, per) => { A.push(...p, s); C.push(...c, mode); E.push(...d, per || 0); };
  for (const l of j.lamps) { const c = [l[3] / 255, l[4] / 255, l[5] / 255].map(v => v * v), s = Math.min(0.35 + Math.sqrt(l[6]) * 0.075, 2.4); add([l[0], l[1], l[2]], c, s, l[8] === 1 ? [l[9], l[10], l[11]] : [0, 0, 0], 0); }
  for (const f of j.fx) { const c = new T.Color(f.color || '#ffb060'); c.convertGammaToLinear(2.2); const q = [c.r, c.g, c.b];
    if (f.kind === 'blink') add(f.pos, q, f.size || (f.far ? 5 : 0.42), [0, 0, 0], 1, f.period || 1.6); else if (f.kind === 'glow') add(f.pos, q, f.size || 0.8, [0, 0, 0], f.flicker ? 2 : 0); else if (f.kind === 'beacon') add(f.pos, q, f.far ? 26 : 1.1, [0, 0, 0], 3, f.speed || (f.far ? 0.55 : 3.4)); else if (f.kind === 'spark') add(f.pos, [0.75, 0.85, 1], 0.9, [0, 0, 0], 4); }
  const mt = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: `attribute vec4 a; attribute vec4 c; attribute vec4 e; uniform float rT; varying vec2 q; varying vec3 k;
    void main(){ q=position.xy; vec3 v=cameraPosition-a.xyz; float d=length(v); v/=d; float s=a.w, b=1.0; if(dot(e.xyz,e.xyz)>0.1) b=0.10+0.90*pow(max(dot(v,e.xyz),0.0),1.5);
      float id=fract(dot(a.xyz,vec3(0.37,0.71,0.53))); if(c.w>0.5&&c.w<1.5) b=step(fract(rT/e.w+id),0.22)*1.6; else if(c.w>1.5&&c.w<2.5) b=0.55+0.45*step(0.12,fract(sin(floor(rT*17.0+id*40.0)*78.2)*437.5)); else if(c.w>2.5&&c.w<3.5){ vec2 h=normalize(v.xz+1e-4); float t=rT*e.w+id*6.28; float f=max(dot(h,vec2(cos(t),sin(t))),0.0); b=0.12+2.2*pow(f,24.0); } else if(c.w>3.5) b=step(0.93,fract(sin(floor(rT*24.0+id*9.0)*12.98)*437.5))*step(0.5,fract(rT*0.21+id))*2.0;
      k=c.rgb*b*smoothstep(0.25,1.6,d); vec4 p=viewMatrix*vec4(a.xyz+v*min(0.22,d*0.3),1.0); p.xy+=position.xy*s; gl_Position=projectionMatrix*p; }`,
    fragmentShader: 'varying vec2 q; varying vec3 k; void main(){ float r=dot(q,q); if(r>1.0) discard; float f=1.0-sqrt(r); gl_FragColor=vec4(k*(f*f*f*0.55+0.65*exp(-r*42.0)),1.0); }' });
  const me = new T.Mesh(quadGeo(A.length / 4, [['a', 4, A], ['c', 4, C], ['e', 4, E]]), mt); me.frustumCulled = false; me.renderOrder = 8; g.add(me);
  if (hq) {   // light cones in the damp air under strong lamps
    const P = [], N = [], K = [], I = []; for (const l of j.lamps) if (l[8] === 1 && l[6] >= 180) { const d = new V3(l[9], l[10], l[11]), u = new V3(0, 1, 0); if (Math.abs(d.y) > 0.9) u.set(1, 0, 0); const s = new V3().crossVectors(d, u).normalize(), t = new V3().crossVectors(s, d), len = Math.min(3.5 + l[6] * 0.012, 11), ta = Math.tan(l[12] * Math.PI / 180), b = P.length / 3, c = [l[3] / 255, l[4] / 255, l[5] / 255].map(v => v * v);
      for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI * 2, x = s.clone().multiplyScalar(Math.cos(a)).addScaledVector(t, Math.sin(a)); for (const [q, f] of [[0, 1], [len, 0]]) { const w = 0.22 + ta * q; P.push(l[0] + d.x * q + x.x * w, l[1] + d.y * q + x.y * w, l[2] + d.z * q + x.z * w); N.push(x.x, x.y, x.z); K.push(...c, f); } if (i) { const q = b + i * 2; I.push(q - 2, q - 1, q, q, q - 1, q + 1); } } }
    const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(P, 3)); q.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); q.setAttribute('k', new T.Float32BufferAttribute(K, 4)); q.setIndex(I);
    const mc = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, vertexShader: 'attribute vec4 k; varying vec4 vK; varying vec3 vN,vP; void main(){ vK=k; vN=normal; vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec4 vK; varying vec3 vN,vP; uniform sampler2D rDT; uniform float rT; void main(){ vec3 v=cameraPosition-vP; float d=length(v); float f=abs(dot(v/d,normalize(vN))); float n=texture2D(rDT,vec2(vP.x+vP.z,vP.y)*0.06+vec2(rT*0.01,rT*0.004)).g; gl_FragColor=vec4(vK.rgb*vK.a*vK.a*f*f*(0.4+1.1*n)*0.085*smoothstep(0.5,4.0,d),1.0); }' });
    const cm = new T.Mesh(q, mc); cm.frustumCulled = false; cm.renderOrder = 6; g.add(cm);
  }
  const dr = j.fx.filter(f => f.kind === 'drip'); if (dr.length) {   // water drops: a falling streak and the ring where it lands
    const B = [], Q = []; dr.forEach((f, i) => { for (const k of [0, 1]) { B.push(...f.pos, f.pos[1] - f.floor); Q.push(k, 1.7 + (i * 0.37) % 1.3, (i * 0.618) % 1, 0); } });
    const md = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: `attribute vec4 a; attribute vec4 e; uniform float rT; varying vec2 q; varying float k; varying float kind; void main(){ q=position.xy; kind=e.x; float t=fract(rT/e.y+e.z)*e.y, T=sqrt(a.w/4.9); vec4 v;
        if(e.x<0.5){ k=step(t,T)*0.5; v=viewMatrix*vec4(a.x,a.y-4.9*t*t,a.z,1.0); v.xy+=position.xy*vec2(0.006,0.02+0.03*min(1.0,t)); }
        else { float r=fract((rT/e.y+e.z-T/e.y))*e.y; k=max(0.0,1.0-r/0.45)*0.30; float s=0.03+0.32*r; v=viewMatrix*vec4(a.x+position.x*s,a.y-a.w+0.014,a.z-position.y*s,1.0); }
        gl_Position=k>0.0?projectionMatrix*v:vec4(2.0,2.0,2.0,1.0); }`,
      fragmentShader: 'varying vec2 q; varying float k; varying float kind; void main(){ float r=length(q); float f=kind<0.5?1.0-r:smoothstep(0.66,0.86,r)*smoothstep(1.0,0.90,r); gl_FragColor=vec4(vec3(0.55,0.62,0.68)*k*max(f,0.0),1.0); }' });
    const dm = new T.Mesh(quadGeo(B.length / 4, [['a', 4, B], ['e', 4, Q]]), md); dm.frustumCulled = false; dm.renderOrder = 7; g.add(dm);
  }
  const st = j.fx.filter(f => f.kind === 'steam'); if (st.length) {
    const B = [], Q = []; st.forEach(f => { const d = f.dir || [0, 1, 0]; for (let i = 0; i < 9; i++) { B.push(...f.pos, (i + Math.random() * 0.6) / 9); Q.push(...d, f.size || 0.6); } });
    const ms = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: `attribute vec4 a; attribute vec4 e; uniform float rT; varying vec2 q; varying float k; varying float id; void main(){ q=position.xy; float t=fract(rT*0.34+a.w); id=a.w*7.0+floor(rT*0.34+a.w)*3.1; vec3 p=a.xyz+e.xyz*t*1.5*e.w+vec3(sin(id*5.0)*0.18*t,0.85*t*t*e.w,cos(id*3.0)*0.18*t); float s=e.w*(0.10+0.62*t); k=smoothstep(0.0,0.12,t)*pow(1.0-t,1.5); vec4 v=viewMatrix*vec4(p,1.0); float an=id+t*0.9; v.xy+=mat2(cos(an),-sin(an),sin(an),cos(an))*position.xy*s; gl_Position=projectionMatrix*v; }`,
      fragmentShader: `varying vec2 q; varying float k; varying float id; uniform sampler2D rDT; void main(){ float r=dot(q,q); if(r>1.0) discard; float n=texture2D(rDT,q*0.10+vec2(id*0.37,id*0.11)).g; gl_FragColor=vec4(vec3(0.62,0.64,0.66),k*0.30*smoothstep(1.0,0.0,r)*smoothstep(0.30,0.75,n+0.12)); }` });
    const sm = new T.Mesh(quadGeo(B.length / 4, [['a', 4, B], ['e', 4, Q]]), ms); sm.frustumCulled = false; sm.renderOrder = 7; g.add(sm);
  }
}

/* ---------- building the map ---------- */
let cur = null, nextBolt = 6;
function build(r, m, g, anim) {
  sheets(r); const X = r.tex, d = r.data, j = d.j, hq = D().renderer.shadowMap.enabled; if (EM !== j.em || KL !== j.kl) console.warn('base: other light scale');
  U.rLM.value = X.light; U.rDM.value = X.dir; U.rOP.value = X.open; U.rRF.value = X.refl; U.rDT.value = X.detail; U.rSK.value = X.sky; U.rAR.value = d.air; U.rAD.value = d.aird; U.rExp.value = m.exposure || 1; U.rLift.value = m.lift || 2.1;
  j.probes.forEach((p, i) => { U.rPc.value[i].set(...p.p); U.rPa.value[i].set(...p.b.slice(0, 3)); U.rPb.value[i].set(...p.b.slice(3)); U.rPe.value[i] = 3.14159 * (j.ravg[i][0] * 0.3 + j.ravg[i][1] * 0.59 + j.ravg[i][2] * 0.11); });
  const base = new T.Group(); base.name = 'base'; g.add(base); cur = { g, base, chunks: [], j, vis: d.vis, rain: null, m };
  d.chunks.forEach(({ g: geo, c }) => {
    const me = new T.Mesh(geo, c.k === 2 ? glass() : c.k === 3 ? wire() : surface(r, c.k)); me.scale.setScalar(c.q); me.position.set(...c.o); me.updateMatrix(); me.matrixAutoUpdate = false; me.castShadow = me.receiveShadow = false; me.renderOrder = [0, 1, 4, 3][c.k]; base.add(me);
    cur.chunks.push({ me, c: c.c, s: c.s ? [0, 34, 21, 12][c.s] : 0, r: geo.boundingSphere.radius * c.q, p: geo.boundingSphere.center.clone().multiplyScalar(c.q).add(me.position) });
  });
  D().world.skyDome = sky(base, r); cur.sea = sea(base, m); cur.rain = rain(base, m); glows(base, r, m, hq);
  cur.beacons = j.fx.filter(f => f.kind === 'beacon' && !f.far).map(f => { const c = new T.Color(f.color || '#ff9a28').convertGammaToLinear(2.2); let pl = 8; for (let i = 0; i < 8; i++) { const b = j.probes[i].b; if (f.pos[0] > b[0] - 0.1 && f.pos[0] < b[3] + 0.1 && f.pos[1] > b[1] - 0.1 && f.pos[1] < b[4] + 0.1 && f.pos[2] > b[2] - 0.1 && f.pos[2] < b[5] + 0.1) pl = i; } return { p: new V3(...f.pos), c, pl, s: f.speed || 3.4, id: ((f.pos[0] * 0.37 + f.pos[1] * 0.71 + f.pos[2] * 0.53) % 1 + 1) % 1 * 6.28 }; });
  if (CH && CH.materials) CH.materials.forEach(({ m: q }) => lit(q));
  const s = D().world.sun; if (s) s.castShadow = false;                                        // all shadows on this map are ready-made or soft ones from rBody
  anim.push(t => { U.rT.value = t % 3600; });
}
const ground0 = W.ground; W.ground = m => (m.base && !m.day && !m.town ? new T.MeshBasicMaterial({ visible: false }) : ground0(m));
W.hooks.begin.push(() => { unlit(); cur = null; active = null; });
W.hooks.end.push((m, g) => {
  if (!m.base || m.day || m.town) { bar(null); letGo(); return; }   // maps in daylight have their own drawing files
  const r = active = load(m.base), anim = D().world.anim; bar(r);
  const go = () => { if (active !== r || D().world.group !== g) return; build(r, m, g, anim); };
  if (r.ready) go(); else r.wait.push(go);
});
const frame0 = W.frame, _v = new V3();
W.frame = (list, menu, dt) => {
  if (frame0) frame0(list, menu, dt);
  if (!cur || !active || !active.ready || D().world.group !== cur.g) return;
  const cam = D().camera.position, hq = D().renderer.shadowMap.enabled, t = U.rT.value, j = cur.j; U.rHQ.value = hq ? 1 : 0; U.rMen.value = menu ? 1 : 0;
  // draw only the parts that can be seen from here
  const [vx, vy, vz, vc] = j.vis, a = Math.round((cam.x + vx * vc / 2 - vc / 2) / vc), b = Math.round((cam.y - 1.1) / vc), c = Math.round((cam.z + vz * vc / 2 - vc / 2) / vc); let mask = 0xffffffff;
  if (a >= 0 && a < vx && b >= 0 && b < vy && c >= 0 && c < vz) mask = cur.vis[(b * vz + c) * vx + a] || 0xffffffff;
  for (const q of cur.chunks) q.me.visible = ((mask >>> q.c) & 1) === 1 && (!q.s || q.p.distanceTo(cam) - q.r < (hq ? q.s : q.s * 0.6));
  // the eye gets used to the light: a little brighter in dark corners, a little darker under the lamps
  { const [gx, gy, gz, y0, ys] = j.grid, A = active.data.air.image.data, X = Math.max(0, Math.min(gx - 1, Math.round(cam.x + (gx - 1) / 2))), Y = Math.max(0, Math.min(gy - 1, Math.round((cam.y - y0) / ys))), Z = Math.max(0, Math.min(gz - 1, Math.round(cam.z + (gz - 1) / 2))), k = ((Y * gz + Z) * gx + X) * 4;
    const dec = v => (Math.pow(1 + KL * EM, v / 255) - 1) / KL * U.rLift.value, lr = dec(A[k]), lg = dec(A[k + 1]), lb = dec(A[k + 2]), le = lr * 0.3 + lg * 0.59 + lb * 0.11, want = (cur.m.exposure || 1) * Math.max(0.8, Math.min(1.6, Math.pow(0.75 / (le + 0.08), 0.33)));
    const f = cur.seen ? 1 - Math.exp(-dt * 1.6) : 1, wb = v => Math.max(0.8, Math.min(1.45, Math.pow((le + 0.03) / (v + 0.03), 0.3)));   // ... and to its colour
    U.rExp.value += (want - U.rExp.value) * f; U.rWB.value.lerp(_v.set(wb(lr), wb(lg), wb(lb)), f); cur.seen = true; }
  const out = (mask & 1) === 1 || (mask >>> 1 & 15) !== 0; cur.sea.visible = out; cur.rain.visible = out; cur.rain.material.uniforms.c.value.set(Math.max(cam.x, 23), Math.max(cam.y, 9), Math.max(-22, Math.min(22, cam.z)));
  // soldiers: contact and soft shadow
  const near = []; let fl = 0;
  for (const q of list) {
    const e = q.model || q; if (!e.root) continue; if (!q.dead && e.root.visible !== false) near.push([e.root.getWorldPosition(new V3()).distanceToSquared(cam), e.root, [1.8, 1.24, 0.6][q.stance | 0]]);
    if (e.flashes && fl < 2) { const f = e.flashes.find(f => f.visible); if (f && e.root.visible) { f.getWorldPosition(_v); U.rFl.value[fl++].set(_v.x, _v.y, _v.z, 2.6 + Math.random() * 1.6); } }
  }
  const vm = D().vm; if (!menu && fl < 2 && vm && vm.flashes && vm.group && vm.group.visible) { const f = vm.flashes.find(f => f.visible); if (f) { f.getWorldPosition(_v); U.rFl.value[fl++].set(_v.x, _v.y, _v.z, 2.6 + Math.random() * 1.6); } }
  for (; fl < 2; fl++) U.rFl.value[fl].set(0, -99, 0, 0);
  near.sort((p, q) => p[0] - q[0]); const n = Math.min(near.length, hq ? NF : 4); for (let i = 0; i < n; i++) { near[i][1].getWorldPosition(_v); U.rFeet.value[i].set(_v.x, _v.y, _v.z, near[i][2]); } U.rFN.value = n;
  // rotating beacons nearest to the eye
  const bs = cur.beacons.map(q => [q.p.distanceToSquared(cam), q]).sort((p, q) => p[0] - q[0]); for (let i = 0; i < NB; i++) { const q = bs[i] && bs[i][1]; if (q) { U.rBe.value[i].set(q.p.x, q.p.y, q.p.z, t * q.s + q.id); U.rBc.value[i].set(q.c.r, q.c.g, q.c.b, q.pl); } else U.rBe.value[i].set(0, -99, 0, 0); }
  // distant lightning, twice in a minute or so
  if (t > nextBolt || nextBolt - t > 90) { if (nextBolt - t <= 90) { cur.bolt = t; const w = Math.random() * 2.2 - 0.9; U.rBD.value.set(Math.cos(w), 0.55, Math.sin(w)).normalize(); } nextBolt = t + 14 + Math.random() * 30; }
  const bt = cur.bolt != null ? t - cur.bolt : 9; U.rBolt.value = bt < 0.9 ? Math.max(0, Math.exp(-bt * 9) + 0.8 * Math.exp(-Math.pow((bt - 0.22) * 14, 2)) + 0.35 * Math.exp(-Math.pow((bt - 0.5) * 9, 2))) * 0.42 : 0;
};
// fetch the files quietly while people sit in the menu, so a friend who picks this map does not keep the others waiting
addEventListener('load', () => setTimeout(async () => {
  const c = navigator.connection; if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
  for (const m of window.VB_CONTENT ? VB_CONTENT.maps : []) if (m.base && !m.day && !m.town && !bases[m.base]) for (const f of ['base.json', ...FILES]) { try { await (await fetch(m.base + f)).arrayBuffer(); } catch (e) { return; } }
}, 14000));
W.base = { U, get cur() { return cur; }, get active() { return active; } };
})();
