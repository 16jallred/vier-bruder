/* VIER BRÜDER — maps in full daylight with ready-made shade (Willow Run).
   A map with a `base` folder and `day: true` is one packed file (base.json: geometry, light per corner, light in the air, how high
   the shade reaches, what can be seen from where) plus pictures: the light of the sky and of sunlit walls (light.jpg), where the
   sun gets to (sun0-3.jpg, twice as fine), reflections from nine places, leaves, signs and the surfaces. The sun itself is added
   here, everything in linear light, tone mapped at the end. Soldiers cast real shadows (full quality) or soft ones (low).
   The files are built by tools/willow (project folder); colliders, spawns and the bots' graph are in maps/willow.js. */
(() => {
'use strict';
const T = window.THREE, W = window.VB_WORLD, CH = window.VB_CHARS;
if (!T || !W || !W.unpackRoom) return;
const V3 = T.Vector3, V4 = T.Vector4, D = () => window.VB_DEBUG, NF = 8, mine = m => !!(m && m.base && m.day);
const breathe = () => new Promise(r => setTimeout(r, 0));
// surfaces in the order of the packer: base roughness, bump strength
const SURF = { grass: [0.95, 1.1], asphalt: [0.9, 1], roof: [0.8, 1.1], stucco: [0.9, 0.55], slab: [0.85, 1], concrete: [0.85, 0.9], block: [0.9, 1], brick: [0.85, 1], wood: [0.75, 0.8], paint: [0.45, 0.6], bark: [0.95, 1.2], gravel: [0.95, 1.2], mulch: [0.98, 1.2], deck: [0.8, 1], sand: [0.95, 1], plain: [0.5, 0.4] };
const NAMES = Object.keys(SURF), BIG = 5;   // the first five pictures are 1024 wide, the others 512

/* ---------- unpacking ---------- */
async function parse(j) {
  const raw = await W.unpackRoom(j), S = []; j.data = null; let o = 0; for (const n of j.dirs) { S.push(raw.subarray(o, o + n)); o += n; }
  await breathe();
  const NV = j.chunks.reduce((a, c) => a + c.n, 0);
  const ints = b => { const r = new Int32Array(NV); let p = 0, a = 0; for (let i = 0; i < NV; i++) { let v = 0, s = 0, x; do { x = b[p++]; v |= (x & 127) << s; s += 7; } while (x & 128); a += (v >>> 1) ^ -(v & 1); r[i] = a; } return r; };
  const bytes = (q, rel) => { const d = new Uint8Array(NV * 4); q.forEach((k, c) => { const b = S[k]; let a = 0; for (let i = 0; i < NV; i++) { a = (a + b[i]) & 255; d[i * 4 + c] = a; } }); if (rel) for (let i = 0; i < NV; i++) { const k = i * 4; d[k + 1] += d[k]; d[k + 2] += d[k + 1]; } return d; };
  const P = [ints(S[0]), ints(S[1]), ints(S[2])]; await breathe();
  const aN = bytes([3, 4, 5, 6]), aC = bytes([7, 8, 9, 10], true); await breathe();
  const aL = bytes([11, 12, 13, 14], true), pr = bytes([15]), L = [ints(S[16]), ints(S[17])], U = [ints(S[18]), ints(S[19])], I = S[20]; for (let i = 0; i < NV; i++) if (aC[i * 4 + 3] > 127) { const k = i * 4, u = L[0][i], v = L[1][i]; aL[k] = u & 255; aL[k + 1] = u >> 8; aL[k + 2] = v & 255; aL[k + 3] = v >> 8; }
  await breathe(); let ip = 0, v0 = 0; const out = [];
  for (const c of j.chunks) {
    const n = c.n, pos = new Int16Array(n * 4), g = new T.BufferGeometry(), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], cut = a => new T.BufferAttribute(a.slice(v0 * 4, (v0 + n) * 4), 4, true);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { const v = P[k][v0 + i]; pos[i * 4 + k] = v; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; } pos[i * 4 + 3] = pr[(v0 + i) * 4]; }
    const ap = new T.BufferAttribute(pos, 4); g.setAttribute('position', ap); g.setAttribute('aP', ap); g.setAttribute('aN', cut(aN)); g.setAttribute('aC', cut(aC));   // fourth number of a place: 16 x surroundings + surface
    g.setAttribute('aL', cut(aL));   // light: a colour and the share of the sun, or a place on the light picture (two 16 bit numbers in the same four bytes)
    if (c.k !== 2) { const at = c.k === 1 || c.k === 3, uv = at ? new Uint16Array(n * 2) : new Float32Array(n * 2), m = at ? 65535 / 16384 : 1 / 1024; for (let i = 0; i < n; i++) { uv[i * 2] = U[0][v0 + i] * m; uv[i * 2 + 1] = U[1][v0 + i] * m; } g.setAttribute('uv', new T.BufferAttribute(uv, 2, at)); }
    const ix = n > 65535 ? new Uint32Array(c.t) : new Uint16Array(c.t); let top = 0;
    for (let i = 0; i < c.t; i++) { let v = 0, s = 0, x; do { x = I[ip++]; v |= (x & 127) << s; s += 7; } while (x & 128); const q = top - v; ix[i] = q; if (q >= top) top = q + 1; }
    g.setIndex(new T.BufferAttribute(ix, 1)); v0 += n;
    g.boundingBox = new T.Box3(new V3(...mn), new V3(...mx)); g.boundingSphere = g.boundingBox.getBoundingSphere(new T.Sphere()); out.push({ g, c });
  }
  const pic = (b, w, h) => { const t = new T.DataTexture(new Uint8Array(b), w, h, T.RGBAFormat); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t; }, G = j.grid;
  return { chunks: out, air: pic(S[21], G[0], G[1] * G[2]), aird: pic(S[22], G[0], G[1] * G[2]), vis: new Uint32Array(new Uint8Array(S[23]).buffer), shade: pic(S[24], j.shade[0], j.shade[1]), lawn: j.lawn ? pic(S[25], j.lawn[0], j.lawn[1]) : null, j };
}

/* ---------- loading, once per folder ---------- */
const bases = {}; let active = null;
function bar(r) {
  let el = document.getElementById('dayLoad');
  if (!el) { if (!r) return; el = document.createElement('div'); el.id = 'dayLoad'; el.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:30;padding:14px 22px;border-radius:12px;background:rgba(8,11,14,.86);color:#dfe6ea;font:600 17px "Barlow Condensed",sans-serif;letter-spacing:.04em;pointer-events:none;text-align:center'; document.body.appendChild(el); }
  el.style.display = r && !r.ready && active === r ? 'block' : 'none';
  if (r) el.textContent = r.failed ? 'The neighborhood could not load. Trying again…' : 'Opening the neighborhood gate ' + Math.round(r.got * 100) + '%';
}
const FILES = ['light.jpg', 'refl.jpg', 'sky.jpg', 'detail.jpg', 'art.webp', 'leaf.webp', 'sun0.jpg', 'sun1.jpg', 'sun2.jpg', 'sun3.jpg', ...NAMES.flatMap(k => [k + '.jpg', k + '_x.jpg'])];
function load(dir) { if (bases[dir]) return bases[dir]; const r = bases[dir] = { dir, got: 0, ready: false, wait: [], tries: 0, got1: {} }; fill(r); return r; }
function fill(r) {
  // after a lost signal only the missing files are fetched again
  const dir = r.dir, n = FILES.length + 1; let done = 0; r.failed = false; const once = (k, f) => (r.got1[k] = r.got1[k] || f().catch(e => { delete r.got1[k]; throw e; })).then(v => { tick(); return v; });
  const tick = () => { done++; r.got = done / (n + 1); bar(r); };
  const tex = f => new Promise((ok, no) => new T.TextureLoader().load(dir + f, t => {
    const k = f.replace(/\.\w+$/, ''), flat = /^(light|refl|sky|sun\d)$/.test(k); t.flipY = false; t.needsUpdate = true;
    if (flat) { t.minFilter = T.LinearFilter; t.generateMipmaps = false; if (k === 'sky') t.wrapS = T.RepeatWrapping; } else { if (k !== 'art' && k !== 'leaf') t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; }
    ok([k, t]);
  }, undefined, no));
  Promise.all([once('base', () => fetch(dir + 'base.json').then(x => { if (!x.ok) throw new Error('base ' + x.status); return x.json(); }).then(parse)), ...FILES.map(q => once(q, () => tex(q)))])
    .then(([data, ...t]) => { r.data = data; r.tex = Object.fromEntries(t); r.ready = true; r.got = 1; r.got1 = {}; bar(r); r.wait.splice(0).forEach(f => f()); })
    .catch(e => { console.warn('suburb', e); r.failed = true; bar(r); setTimeout(() => { if (active === r) fill(r); else delete bases[dir]; }, Math.min(2000 * ++r.tries, 10000)); });   // keep trying: a phone that lost its signal gets the map later
}

/* ---------- shader pieces ---------- */
const arr = (n, f) => Array.from({ length: n }, f), NP = 9, S0 = new V3(-0.5, 0.6, 0.6);
const U = {   // shared by everything on the map
  rLM: { value: null }, rSN: { value: null }, rRF: { value: null }, rDT: { value: null }, rSK: { value: null }, rAR: { value: null }, rAD: { value: null }, rSH: { value: null }, rLW: { value: null },
  rT: { value: 0 }, rMen: { value: 0 }, rHQ: { value: 1 }, rExp: { value: 0.62 }, rSun: { value: S0 }, rSunE: { value: new V3(9.6, 8.5, 6.9) },
  rPp: { value: arr(NP, () => new V4()) },
  rTA: { value: null }, rTB: { value: null }, rTX: { value: null }, rSf: { value: NAMES.map(k => new T.Vector2(...SURF[k])) },
  rFeet: { value: arr(NF, () => new V4(0, -99, 0, 1)) }, rFN: { value: 0 },
  rFl: { value: arr(2, () => new V4(0, -99, 0, 0)) }, rFc: { value: arr(2, () => new V3(1, 0.62, 0.28)) },
  rDS: { value: null }, rDM: { value: new T.Matrix4() }, rDO: { value: 0 }, rEye: { value: new V3() },
};
let J = null;   // numbers of the loaded map
const f = (v, n = 5) => (v < 0 ? '(' + (+v).toFixed(n) + ')' : (+v).toFixed(n));   // a number for a shader
const COMMON = () => `
uniform sampler2D rRF; uniform sampler2D rDT; uniform sampler2D rAR; uniform sampler2D rAD; uniform sampler2D rSH; uniform sampler2D rSK; uniform sampler2D rDS; uniform mat4 rDM; uniform float rDO;
uniform float rMen; uniform float rT; uniform float rHQ; uniform float rExp; uniform vec3 rSun; uniform vec3 rSunE; uniform vec4 rFeet[${NF}]; uniform int rFN; uniform vec4 rFl[2]; uniform vec3 rFc[2];
vec3 rLin(vec3 c){ return c*(c*(c*0.305306011+0.682171111)+0.012522878); }
vec3 rDec(vec3 c){ return (exp2(c*${f(Math.log2(1 + J.kl * J.em))})-1.0)*${f(1 / J.kl, 6)}; }
vec3 rLift(vec3 e){ float l=dot(e,vec3(0.3,0.59,0.11)); e=mix(e,vec3(l),0.35*exp(-l*2.5)); return e*(1.0+2.6*exp(-l*4.2)+0.75*exp(-l*1.6)); }   // eyes get used to the shade under a roof: deep shade is a little brighter than it really is
vec2 rOctE(vec3 d){ d/=abs(d.x)+abs(d.y)+abs(d.z); vec2 s=vec2(d.x>=0.0?1.0:-1.0,d.z>=0.0?1.0:-1.0); return d.y>=0.0?d.xz:(1.0-abs(d.zx))*s; }
vec3 rOctD(vec2 e){ e=e*2.0-1.0; vec3 n=vec3(e.x,1.0-abs(e.x)-abs(e.y),e.y); if(n.y<0.0) n.xz=(1.0-abs(n.zx))*vec2(n.x>=0.0?1.0:-1.0,n.z>=0.0?1.0:-1.0); return normalize(n); }
// what surrounds place i, seen in direction d at roughness r: four steps on one sheet
vec3 rReflect(float i, vec3 d, float r){
  vec2 e=rOctE(d)*0.5+0.5; vec2 a=vec2(mod(i,3.0),floor(i/3.0+0.01))*256.0+1.0+e*254.0, b=vec2(768.0+mod(i,2.0)*128.0,floor(i*0.5+0.01)*128.0)+1.0+e*126.0, c=vec2(i*64.0,768.0)+1.0+e*62.0, f=vec2(i*32.0,832.0)+1.0+e*30.0; float l=0.0; vec2 p,q;
  if(r<0.28){ p=a; q=b; l=clamp((r-0.06)/0.22,0.0,1.0); } else if(r<0.52){ p=b; q=c; l=(r-0.28)/0.24; } else { p=c; q=f; l=clamp((r-0.52)/0.33,0.0,1.0); }
  return mix(rDec(texture2D(rRF,p/1024.0).rgb),rDec(texture2D(rRF,q/1024.0).rgb),l);
}
vec2 rAB(float r,float nv){ vec4 q=r*vec4(-1.0,-0.0275,-0.572,0.022)+vec4(1.0,0.0425,1.04,-0.04); float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; return vec2(-1.04,1.04)*a+q.zw; }
vec3 rSky(vec3 d){ float e=max(asin(clamp(d.y,-1.0,1.0)),0.0); vec2 uv=vec2(atan(d.z,d.x)*0.15915494+0.5,1.0-sqrt(e*0.63661977)); uv.y=clamp(uv.y,0.0008,0.9992); vec3 c=texture2D(rSK,uv).rgb; c*=c*4.0; return mix(c,vec3(0.60,0.56,0.50),smoothstep(-0.003,-0.05,d.y)); }
// light in the air: colour and sky share, direction
void rAir(vec3 p, out vec4 c, out vec3 d){
  vec2 uv=(p.xz-vec2(${f(J.bounds[0], 1)},${f(J.bounds[1], 1)}))*${f(1 / J.grid[5])}; uv=clamp(uv,vec2(0.0),vec2(${f(J.grid[0] - 1, 1)},${f(J.grid[2] - 1, 1)}))+0.5; float y=clamp((p.y-${f(J.grid[3], 2)})/${f(J.grid[4], 3)},0.0,${f(J.grid[1] - 1.001, 3)}),k=floor(y); y-=k;
  vec2 s=vec2(${f(1 / J.grid[0], 7)},${f(1 / (J.grid[1] * J.grid[2]), 7)}); vec2 a=vec2(uv.x,uv.y+k*${f(J.grid[2], 1)})*s,b=vec2(uv.x,uv.y+(k+1.0)*${f(J.grid[2], 1)})*s;
  c=mix(texture2D(rAR,a),texture2D(rAR,b),y); c.rgb=rLift(rDec(c.rgb)); d=(mix(texture2D(rAD,a).rgb,texture2D(rAD,b).rgb,y)-0.5)*3.9;
}
// share of the sun in the air at p (for things that move)
float rShade(vec3 p){ vec3 s=texture2D(rSH,(p.xz-vec2(${f(J.bounds[0], 1)},${f(J.bounds[1], 1)}))*vec2(${f(1 / (J.shade[0] * J.shade[2]), 7)},${f(1 / (J.shade[1] * J.shade[2]), 7)})).rgb; return mix(s.g,s.b,smoothstep(-0.14,0.14,p.y-s.r*8.0)); }
// real shadows of soldiers and loose things, four soft samples
float rDepth(vec4 v){ return dot(v,vec4(1.0/(256.0*256.0*256.0),1.0/(256.0*256.0),1.0/256.0,1.0)*${f(255 / 256, 8)}); }
float rDyn(vec3 p){ if(rDO<0.5) return 1.0; vec4 q=rDM*vec4(p,1.0); vec3 c=q.xyz/q.w; if(c.x<0.01||c.y<0.01||c.x>0.99||c.y>0.99||c.z>1.0) return 1.0; c.z-=0.0006; vec2 t=c.xy*2048.0-0.5, i=floor(t), w=t-i; float s=1.0/2048.0; vec4 z;
  float o=0.0; vec2 b=(i+0.5)*s; z.x=step(c.z,rDepth(texture2D(rDS,b))); z.y=step(c.z,rDepth(texture2D(rDS,b+vec2(s,0.0)))); z.z=step(c.z,rDepth(texture2D(rDS,b+vec2(0.0,s)))); z.w=step(c.z,rDepth(texture2D(rDS,b+vec2(s,s)))); o=mix(mix(z.x,z.y,w.x),mix(z.z,z.w,w.x),w.y); return o; }
// soldiers darken the ground they stand on; without real shadows they throw a soft one away from the sun
float rBody(vec3 p, out float sh){ float o=1.0; sh=1.0;
  for(int i=0;i<${NF};i++){ if(i>=rFN) break; vec4 f=rFeet[i]; vec3 q=p-f.xyz; float r2=dot(q.xz,q.xz); if(r2>16.0||q.y>2.2||q.y<-3.0) continue;
    o*=1.0-0.50*exp(-r2/0.13)*smoothstep(0.6,0.0,abs(q.y));
    if(rDO<0.5){ vec3 a=vec3(0.0,0.30,0.0)-q, u=vec3(0.0,max(f.w-0.55,0.05),0.0); float b=dot(rSun,u), c=dot(u,u), d=dot(rSun,a), e=dot(u,a), m=max(c-b*b,1e-3); float t=clamp((b*d-e)/m,0.0,1.0), s=max(dot(a+u*t,rSun),0.0); float g=length(a+u*t-rSun*s); sh*=1.0-0.92*smoothstep(0.27+0.03*s,0.17-0.02*s,g)*smoothstep(0.02,0.20,s); } }
  return o; }
vec3 rFlash(vec3 p, vec3 n){ vec3 e=vec3(0.0); for(int i=0;i<2;i++){ vec4 f=rFl[i]; if(f.w<=0.0) continue; vec3 l=f.xyz-p; float d2=dot(l,l); e+=rFc[i]*f.w*max(dot(n,l)*inversesqrt(d2+0.01)*0.85+0.15,0.0)/(d2+0.35)*smoothstep(80.0,20.0,d2); } return e; }
vec3 rTone(vec3 x){ x=max(x*rExp,0.0); x=pow(clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0),vec3(1.0/2.2)); return clamp(mix(vec3(dot(x,vec3(0.3,0.59,0.11))),x,1.05),0.0,1.0); }
float rSpec(vec3 n, vec3 v, vec3 l, float r){ vec3 h=normalize(v+l); float nh=max(dot(n,h),0.0),nv=max(dot(n,v),0.05),nl=max(dot(n,l),0.0),a=r*r,d=nh*nh*(a*a-1.0)+1.0,k=a*0.5; return min(a*a/(3.14159*d*d)*0.25/((nv*(1.0-k)+k)*(nl*(1.0-k)+k)),12.0)*nl; }
vec3 rHaze(vec3 c, vec3 V, float d){ float k=1.0-exp(-max(d-12.0,0.0)*0.00085); return mix(c,vec3(0.52,0.66,0.88)*0.95+vec3(0.35,0.28,0.16)*pow(max(dot(-V,rSun),0.0),6.0),k); }
`;
const VERT = () => `
attribute vec4 aP; attribute vec4 aN; attribute vec4 aC; attribute vec4 aL; uniform vec2 rSf[16]; uniform float rT; uniform vec3 rEye;
#if __VERSION__>=300
#define CENT centroid
#else
#define CENT
#endif
CENT varying vec3 vP; CENT varying vec3 vN; CENT varying vec2 vUv; CENT varying vec4 vC; CENT varying vec4 vR; CENT varying vec4 vS; CENT varying vec4 vL; CENT varying vec2 vM;   // all taken inside the face (centroid): at the edge of a very thin one the pixel's middle lies far outside of it
vec3 oct(vec2 e){ e=e*2.0-1.0; vec3 n=vec3(e.x,1.0-abs(e.x)-abs(e.y),e.y); if(n.y<0.0) n.xz=(1.0-abs(n.zx))*vec2(n.x>=0.0?1.0:-1.0,n.z>=0.0?1.0:-1.0); return normalize(n); }
void main(){
  float uq=modelMatrix[0][0]; vec4 w=vec4((aP.xyz+floor(modelMatrix[3].xyz/uq+0.5))*uq,1.0); float pl=floor(aP.w/16.0+0.01), la=aP.w-16.0*pl; vN=oct(aN.xy); float q=floor(aC.w*255.0+0.5), lm=step(127.5,q); q=(q-128.0*lm)/127.0;
#ifdef BLEAF
  { float g=sin(rT*0.9+w.x*0.21+w.z*0.17)*0.5+sin(rT*2.3+w.x*0.9+w.y*1.3)*0.25; float a=smoothstep(0.6,4.0,w.y); w.xyz+=vec3(0.030,0.0,0.018)*g*a+vec3(0.012,0.010,-0.012)*sin(rT*4.1+dot(w.xyz,vec3(2.7,3.1,2.3)))*(0.35+a); }
#endif
  vP=w.xyz; vec2 sf=rSf[int(la+0.5)]; vC=vec4(aC.rgb,q*q*16.0); vR=vec4(aN.zw,pl,lm); vS=vec4(la,sf,0.0); vec4 b=floor(aL*255.0+0.5); vUv=uv; vM=lm>0.5?vec2(b.x+b.y*256.0,b.z+b.w*256.0)/65535.0:vec2(0.0); vL=aL;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const VARY = `#if __VERSION__>=300
#define CENT centroid
#else
#define CENT
#endif
CENT varying vec3 vP; CENT varying vec3 vN; CENT varying vec2 vUv; CENT varying vec4 vC; CENT varying vec4 vR; CENT varying vec4 vS; CENT varying vec4 vL; CENT varying vec2 vM;`;
// sun picture: smooth (bicubic) lookup close by, then the soft edge is made as sharp as a real one
const SUNPIC = `uniform sampler2D rLM; uniform sampler2D rSN;
float rSunAt(vec2 uv, float dist){ float s;
  if(rHQ>0.5&&dist<30.0){ vec2 p=uv*4096.0-0.5, i=floor(p), f=p-i, f2=f*f, f3=f2*f; vec2 w0=(1.0-f)*(1.0-f)*(1.0-f)/6.0, w1=(4.0-6.0*f2+3.0*f3)/6.0, w3=f3/6.0, w2=1.0-w0-w1-w3, g0=w0+w1, g1=w2+w3, a=(i-0.5+w1/g0)/4096.0, b=(i+1.5+w3/g1)/4096.0;
    s=mix(mix(texture2D(rSN,b).r,texture2D(rSN,vec2(a.x,b.y)).r,g0.x),mix(texture2D(rSN,vec2(b.x,a.y)).r,texture2D(rSN,a).r,g0.x),g0.y); return smoothstep(0.24,0.76,s); }
  s=texture2D(rSN,uv).r; return smoothstep(0.12,0.88,s); }`;
const FRAG = () => `
#if defined(BART) || defined(BLEAF)
uniform sampler2D map;
#elif __VERSION__>=300
uniform highp sampler2DArray rTA; uniform highp sampler2DArray rTB; uniform highp sampler2DArray rTX;
#endif
${VARY}
${COMMON()}
${SUNPIC}
void main(){
  vec3 g=normalize(vN), V=cameraPosition-vP; float dist=length(V); V/=dist; vec3 n=g; float ro=vR.x, me=vR.y, al=1.0, place=floor(vR.z+0.5); vec3 A=rLin(vC.rgb); bool lm=vR.w>0.5;
#ifdef BLEAF
  vec4 tx=texture2D(map,vUv,-0.8); vec2 du=fwidth(vUv)*2048.0; float lod=max(0.5*log2(dot(du,du)*0.5+1e-6),0.0); vec3 gn=normalize(cross(dFdx(vP),dFdy(vP))); float edge=smoothstep(0.42,0.12,abs(dot(gn,V))); al=(tx.a*(1.0+max(lod-0.8,0.0)*0.16)-0.46-edge*(0.62+3.0*max(tx.g,tx.r*smoothstep(0.15,0.35,tx.r-tx.g))))/max(fwidth(tx.a),0.0001)+0.5; if(al<0.5) discard; al=1.0; A*=rLin(tx.rgb); A=mix(A,dot(A,vec3(0.3,0.6,0.1))*vec3(0.96,1.05,0.62),0.30);
#elif defined(BART)
  vec4 tx=texture2D(map,vUv); if(tx.a<0.02) discard; al=tx.a; A*=rLin(tx.rgb);
#elif __VERSION__>=300
  { float la=floor(vS.x+0.5); vec2 uv=vUv; vec3 x=texture(rTX,vec3(uv,la)).rgb, c0; if(la<${BIG - 1}.5) c0=rLin(texture(rTA,vec3(uv,la)).rgb); else c0=rLin(texture(rTB,vec3(uv,la-${BIG}.0)).rgb);
    if(la<0.5&&dist>5.0){ vec3 c1=rLin(texture(rTA,vec3(uv.yx*0.231+0.37,la)).rgb); c0=mix(c0,sqrt(c0*c1)*1.02,smoothstep(5.0,28.0,dist)*0.85); }   // no visible pattern on wide lawns
    A*=c0; ro=x.b*vR.x/vS.y;
    vec3 q1=dFdx(vP),q2=dFdy(vP); vec2 s1=dFdx(uv),s2=dFdy(uv); float dt=s1.x*s2.y-s1.y*s2.x; vec3 S=(q1*s2.y-q2*s1.y)*sign(dt),R=(q2*s1.x-q1*s2.x)*sign(dt); float m=max(dot(S,S),dot(R,R)); if(m>0.0){ float im=inversesqrt(m); vec2 b=(x.rg*2.0-1.0)*vS.z; n=normalize(g+S*im*b.x+R*im*b.y); } }
#else
  A*=0.5;   // very old phones: plain surfaces
#endif
  vec3 E; float sv;
  if(lm){
#if !defined(BART) && !defined(BLEAF)
    vec2 wq=abs(g.y)>0.7?vP.xz:(abs(g.x)>0.7?vP.zy:vP.xy); float big=texture2D(rDT,wq*0.041).g*0.6+texture2D(rDT,wq.yx*0.013+0.37).g*0.4; float amt=vS.x<0.5||vS.x>10.5?0.75:0.42; A*=1.0-amt*0.5+amt*big; ro*=1.10-0.20*big;
#endif
    E=rDec(texture2D(rLM,vM).rgb); sv=rSunAt(vM,dist); }
  else { E=rDec(vL.rgb); sv=vL.a; }
  E=rLift(E); float sh, ao=rBody(vP,sh); sh*=rDyn(vP+g*0.02); sv*=sh; E*=ao;
#ifdef BLEAF
  float nl=dot(n,rSun), dif=0.62*max(nl,0.0)+0.30*abs(nl)+0.08; vec3 Es=rSunE*sv; float back=pow(max(dot(-V,rSun),0.0),5.0);
  vec3 C=A*(E*1.30+Es*dif)*0.31831+A*A*vec3(1.4,1.6,0.55)*Es*back*0.5*0.31831; C+=Es*A*min(rSpec(normalize(n+(tx.rgb-0.3)*0.6),V,rSun,0.55),0.6)*0.10;
  C=rHaze(C,V,dist); gl_FragColor=vec4(rTone(C),1.0);
#else
  { vec3 q1=dFdx(n),q2=dFdy(n); float v2=min(0.5*(dot(q1,q1)+dot(q2,q2)),0.20); ro=clamp(ro,0.05,1.0); ro=sqrt(sqrt(ro*ro*ro*ro+v2)); }   // bumps smaller than a pixel turn into roughness instead of sparkle
  E*=max(1.0+0.55*(n.y-g.y),0.4); E+=rFlash(vP,n);
  float nl=max(dot(n,rSun),0.0)*smoothstep(-0.02,0.08,dot(g,rSun)); vec3 Es=rSunE*sv; if(vS.x<0.5) nl=mix(nl,0.62,0.25*step(0.7,g.y));
  float wet=0.0; if(vP.y<-0.17){   // under the water of the pool: moving net of light, colour of deeper water
    float dp=-0.10-vP.y; vec2 q=vP.xz+rSun.xz*dp*0.7; float wl=1.0; if(abs(g.y)<0.5){ q=vec2(dot(vP.xz,vec2(-g.z,g.x)),vP.y*0.8); wl=0.3; } float a1=texture2D(rDT,q*0.21+rT*vec2(0.017,0.011)).r, a2=texture2D(rDT,q.yx*0.23-rT*vec2(0.013,0.019)).r; float k=1.0-abs(a1-a2)*7.0; Es*=0.62+wl*1.5*pow(clamp(k,0.0,1.0),5.0)*smoothstep(0.0,0.4,dp)*(1.0-step(0.001,fwidth(step(0.5,abs(g.y))))); float w=dp*(1.0+1.0/max(V.y,0.25)); A*=exp(-w*vec3(0.42,0.075,0.035)); wet=dp; }
  float nv=clamp(dot(n,V),0.03,1.0); vec3 F0=mix(vec3(0.04),A,me), df=A*(1.0-me); float le=dot(E,vec3(0.3,0.59,0.11));
  vec3 C=df*(E+Es*nl)*0.31831;
  if(ro<0.93||me>0.1){ vec3 r=reflect(-V,n); if(g.y>0.7) r.y=max(r.y,0.02); vec3 Lr=rReflect(place,r,ro); float oc=clamp(le/2.4,0.10,1.0); vec2 ab=rAB(ro,nv); C+=Lr*mix(oc,1.0,smoothstep(0.35,0.05,ro)*0.5)*(F0*ab.x+ab.y); }
  { vec3 h=normalize(V+rSun); C+=Es*rSpec(n,V,rSun,max(ro,0.12))*step(0.0,dot(g,rSun))*(F0+(1.0-F0)*pow(1.0-max(dot(V,h),0.0),5.0))*0.8; }
  C+=A*vC.a;
  if(wet>0.0) C=mix(C,vec3(0.10,0.42,0.52),1.0-exp(-wet*0.10));
  C=rHaze(C,V,dist); gl_FragColor=vec4(rTone(C),al);
#endif
}`;
const mats = [];
function surface(r, k) {
  if (mats[k]) return mats[k];
  const mt = new T.ShaderMaterial({ uniforms: Object.assign({ map: { value: k === 3 ? r.tex.leaf : r.tex.art } }, U), defines: k === 1 || k === 4 ? { BART: 1 } : k === 3 ? { BLEAF: 1 } : {}, vertexShader: VERT(), fragmentShader: FRAG(), extensions: { derivatives: true } });
  if (k === 1 || k === 4) { mt.transparent = true; mt.polygonOffset = true; mt.polygonOffsetFactor = -1; mt.polygonOffsetUnits = -2; } if (k === 4) mt.depthWrite = false;   // 4: pictures one can look through, such as the fence of the court
  if (k === 3) mt.side = T.DoubleSide;
  mt.name = 'day-' + k; return (mats[k] = mt);
}
// all surfaces in three stacks of pictures, so that a whole block is one draw call; the sun picture in one grey 4096 sheet. They go straight to the graphics chip.
function sheets(r) {
  const R = D().renderer, gl = R.getContext(); if (U.rSN.value) return;
  const an = R.extensions.get('EXT_texture_filter_anisotropic'), two = R.capabilities.isWebGL2; gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  const own = (t, k, h, par) => { par.forEach(([a, v]) => gl.texParameteri(k, a, v)); const p = R.properties.get(t); p.__webglTexture = h; p.__webglInit = true; p.__version = t.version; return t; };
  { const t = new T.DataTexture(null, 4096, 4096), k = gl.TEXTURE_2D, h = gl.createTexture(), F = two ? gl.RED : gl.LUMINANCE; R.state.activeTexture(gl.TEXTURE0); R.state.bindTexture(k, h);
    if (two) gl.texStorage2D(k, 3, gl.R8, 4096, 4096); else gl.texImage2D(k, 0, F, 4096, 4096, 0, F, gl.UNSIGNED_BYTE, null);
    for (let i = 0; i < 4; i++) gl.texSubImage2D(k, 0, i % 2 * 2048, (i >> 1) * 2048, F, gl.UNSIGNED_BYTE, r.tex['sun' + i].image);
    if (two) gl.generateMipmap(k);
    U.rSN.value = own(t, k, h, [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, two ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]); }
  if (two) {
    const stack = (list, size, aniso) => {
      const t = new T.DataTexture2DArray(null, size, size, list.length), k = gl.TEXTURE_2D_ARRAY, h = gl.createTexture(), c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
      R.state.activeTexture(gl.TEXTURE0); R.state.bindTexture(k, h); gl.texStorage3D(k, Math.log2(size) + 1, gl.RGBA8, size, size, list.length);
      list.forEach((n, i) => { let im = r.tex[n].image; if (im.width !== size || im.height !== size) { x.drawImage(im, 0, 0, size, size); im = c; } gl.texSubImage3D(k, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, im); });
      gl.generateMipmap(k); const par = [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]; if (an) par.push([an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, R.capabilities.getMaxAnisotropy())]);
      return own(t, k, h, par); };
    U.rTA.value = stack(NAMES.slice(0, BIG), 1024, 8); U.rTB.value = stack(NAMES.slice(BIG), 512, 4); U.rTX.value = stack(NAMES.map(n => n + '_x'), 512, 4);
  }
  R.state.unbindTexture();
}
// another map is being played: give the graphics memory back (the files stay, so coming back is quick)
function letGo() {
  const R = D() && D().renderer; if (!R) return; const gl = R.getContext();
  for (const k of ['rTA', 'rTB', 'rTX', 'rSN']) { const t = U[k].value; if (t) { gl.deleteTexture(R.properties.get(t).__webglTexture); R.properties.remove(t); U[k].value = null; } }
  U.rDS.value = null; U.rDO.value = 0;
  for (const d in bases) if (bases[d].ready) { Object.values(bases[d].tex).forEach(t => t.dispose()); const q = bases[d].data; [q.air, q.aird, q.shade, q.lawn].forEach(t => t && t.dispose()); q.chunks.forEach(c => c.g.dispose()); if (/iPhone|iPod/.test(navigator.userAgent)) { delete bases[d]; for (const k in mats) delete mats[k]; } }   // Safari ends a page that keeps too much: an iPhone reads the files again next time
}
// the phone took the graphics memory away (a call, another app): the sheets made by hand are made again
addEventListener('load', () => { const R = D() && D().renderer; if (R) R.domElement.addEventListener('webglcontextrestored', () => { for (const k of ['rTA', 'rTB', 'rTX', 'rSN']) U[k].value = null; if (cur && active && active.ready) sheets(active); }); });
let glassMat = null;
const glass = () => glassMat || (glassMat = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation, vertexShader: VERT(), fragmentShader: `
${VARY}
${COMMON()}
void main(){ vec3 n=normalize(vN), V=cameraPosition-vP; float dist=length(V); V/=dist; if(dot(n,V)<0.0) n=-n; vec2 wq=abs(n.y)>0.7?vP.xz:abs(n.x)>0.7?vP.zy:vP.xy; vec3 w=texture2D(rDT,wq*0.11).rgb-0.5; n=normalize(n+vec3(w.r,w.g,w.b)*0.018);   // panes are never perfectly flat
  float nv=max(dot(n,V),0.0), F=0.055+0.945*pow(1.0-nv,5.0); vec3 r=reflect(-V,n); vec3 c=rReflect(floor(vR.z+0.5),r,0.06); float dirt=texture2D(rDT,wq*0.6).g; vec3 E=rDec(vL.rgb);
  c=c*F*1.25+(E+rSunE*vL.a*max(dot(n,rSun),0.0))*0.31831*0.018*dirt; c+=rSunE*vL.a*min(rSpec(n,V,rSun,0.09),30.0)*F*0.6; c=rHaze(c,V,dist); float a=1.0-(1.0-F)*0.86; gl_FragColor=vec4(rTone(c),a); }` }));

/* ---------- the pool ---------- */
function pool(g, m) {
  const P = [], I = [], pl = J.probes.length > 6 ? 6 : 0; (m.water || []).forEach(w => { const a = (w.a || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), b = P.length / 3; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.push(w.x + u * w.w / 2 * c - v * w.d / 2 * s, w.surf, w.z + u * w.w / 2 * s + v * w.d / 2 * c); I.push(b, b + 2, b + 1, b, b + 3, b + 2); });
  if (!P.length) return null; const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(P, 3)); q.setIndex(I);
  const mt = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation, vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }', fragmentShader: `varying vec3 vP; ${COMMON()}
    void main(){ vec3 V=cameraPosition-vP; float d=length(V); V/=d; vec2 p=vP.xz; vec2 s=(texture2D(rDT,p*0.19+rT*vec2(0.021,0.013)).rg-0.5)*0.60+(texture2D(rDT,p*0.43-rT*vec2(0.031,0.037)).gr-0.5)*0.30+(texture2D(rDT,p*1.1+rT*vec2(-0.06,0.05)).rg-0.5)*0.10*smoothstep(14.0,3.0,d); s*=0.20*mix(1.0,0.45,smoothstep(8.0,50.0,d));
      vec3 n=normalize(vec3(-s.x,1.0,-s.y)); float up=step(0.0,V.y); if(up<0.5){ gl_FragColor=vec4(rTone(vec3(0.35,0.75,0.85)),0.55); return; }
      float nv=max(dot(n,V),0.0), F=0.022+0.978*pow(1.0-nv,5.0); vec3 r=reflect(-V,n); r.y=abs(r.y)+0.01; vec3 c=rReflect(${f(pl, 1)},normalize(r),0.17)*F; float sh=rDyn(vP)*rShade(vP+vec3(0.0,0.1,0.0));
      c+=rSunE*sh*min(rSpec(n,V,rSun,0.10),40.0)*F*1.1; vec3 tint=vec3(0.05,0.24,0.29)*0.55; float a=clamp(F+0.10+0.10*(s.x+s.y)*2.0,0.0,1.0); c+=tint*0.10; gl_FragColor=vec4(rTone(rHaze(c,V,d)),a); }` });
  const me = new T.Mesh(q, mt); me.name = 'pool-water'; me.frustumCulled = false; me.renderOrder = 3.5; g.add(me); return me;   // after the pictures: tile bands and step edges lie under the water
}

/* ---------- lawn: blades of grass around the eye, only where the lawn is ---------- */
function lawn(g, r) {
  if (!r.data.lawn || !D().renderer.capabilities.isWebGL2) return null; U.rLW.value = r.data.lawn;
  const N = 7000, R = 9, P = [], K = [], I = []; let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let b = 0; b < 5; b++) { const a = rnd() * 6.283, x = (rnd() - 0.5) * 0.09, z = (rnd() - 0.5) * 0.09, w = 0.0042, h = 0.75 + 0.5 * rnd(), l = 0.35 + 0.5 * rnd(), c = Math.cos(a), s = Math.sin(a), o = P.length / 3; P.push(x - s * w, 0, z + c * w, x + s * w, 0, z - c * w, x + c * l * 0.016 - s * w * 0.7, h * 0.6, z + s * l * 0.016 + c * w * 0.7, x + c * l * 0.016 + s * w * 0.7, h * 0.6, z + s * l * 0.016 - c * w * 0.7, x + c * l * 0.045, h, z + s * l * 0.045); I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); for (let i = 0; i < 5; i++) K.push(c, s); }
  const q = new T.InstancedBufferGeometry(), S = []; for (let i = 0; i < N; i++) S.push(rnd() * 2 * R, rnd() * 2 * R, rnd(), rnd()); q.setAttribute('position', new T.Float32BufferAttribute(P, 3)); q.setAttribute('k', new T.Float32BufferAttribute(K, 2)); q.setAttribute('s', new T.InstancedBufferAttribute(new Float32Array(S), 4)); q.setIndex(I); q.instanceCount = N;
  const [bx, bz] = J.bounds, [PG, GS, GM] = J.page;
  const mt = new T.ShaderMaterial({ uniforms: U, side: T.DoubleSide, vertexShader: `attribute vec2 k; attribute vec4 s; uniform highp sampler2DArray rTA; uniform sampler2D rLW; uniform vec3 rEye; varying vec3 vP; varying vec3 vN; varying vec3 vA; varying vec3 vE; varying float vK; ${COMMON()} ${SUNPIC}
    void main(){ vec2 c=rEye.xz, p=mod(s.xy-c,${f(2 * R, 1)})-${f(R, 1)}+c; vec2 lu=(p-vec2(${f(bx, 1)},${f(bz, 1)}))*vec2(${f(1 / (J.lawn[0] * J.lawn[2]), 7)},${f(1 / (J.lawn[1] * J.lawn[2]), 7)}); vec4 w=texture2D(rLW,lu); float d=distance(p,c), fade=smoothstep(${f(R, 1)},${f(R - 3.5, 1)},d);
      float h=step(0.55+0.4*s.z*(1.0-fade),w.r*fade)*(0.026+0.026*s.w)*(0.6+0.4*fade); if(h<0.001){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; }
      float so=step(0.0,p.y); vec2 uv=vec2((p.x-${f(bx, 1)})*${f(GS)}+${f(GM, 1)}+so*${f(PG / 2, 1)},(p.y-(1.0-so)*${f(bz, 1)})*${f(GS)}+${f(GM, 1)})/${f(PG, 1)}; vE=rDec(texture2D(rLM,uv).rgb); float sv=smoothstep(0.12,0.88,texture2D(rSN,uv).r);
      float an=s.z*6.283, ca=cos(an), sa=sin(an); vec3 q=position; q.xz=mat2(ca,-sa,sa,ca)*q.xz; float a=q.y; q.y*=h; q.xz*=0.75+0.5*s.w; q.xz+=a*a*0.010*vec2(sin(rT*1.7+p.x*0.7),cos(rT*1.3+p.y*0.9)); vP=vec3(p.x+q.x,(w.g-0.5)*0.4+q.y-0.002,p.y+q.z); vec3 n=normalize(vec3(k.y*ca-k.x*sa,1.6,-(k.x*ca+k.y*sa))); vN=n; vK=a;
      vec3 g=rLin(texture(rTA,vec3(p.x*0.25,-p.y*0.25,0.0)).rgb); float l=dot(g,vec3(0.3,0.6,0.1)); vA=mix(g,g*1.25+l*0.1,a)*mix(vec3(1.0),vec3(1.12,1.04,0.72),s.w*s.w)*mix(0.62,1.30,a); vE+=rSunE*sv*(0.55*max(dot(n,rSun),0.0)+0.30); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0); }`,
    fragmentShader: `varying vec3 vP; varying vec3 vN; varying vec3 vA; varying vec3 vE; varying float vK; ${COMMON()} void main(){ float sh, ao=rBody(vP,sh); sh*=rDyn(vP); vec3 V=cameraPosition-vP; float d=length(V); V/=d; vec3 C=vA*vE*0.31831*ao*mix(0.45,1.0,sh); gl_FragColor=vec4(rTone(rHaze(C,V,d)),1.0); }` });
  mt.glslVersion = undefined; const me = new T.Mesh(q, mt); me.name = 'grass-blades'; me.frustumCulled = false; g.add(me); return me;
}

/* ---------- soldiers, guns and loose things: lit from the light in the air and the sun ---------- */
const FIELDS = ['onBeforeCompile', 'customProgramCacheKey', 'envMap'], touched = new Set();
function lit(m) {
  if (!m || !m.isMeshStandardMaterial || touched.has(m)) return;
  touched.add(m); const own = Object.prototype.hasOwnProperty, keep = {}; FIELDS.forEach(k => { if (own.call(m, k)) keep[k] = m[k]; }); m.userData.dayKeep = keep; const before = m.onBeforeCompile;
  m.onBeforeCompile = function (sh, rn) {
    before.call(this, sh, rn); Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vBP;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vBP=(modelMatrix*vec4(transformed,1.0)).xyz;');
    let q = 'varying vec3 vBP; uniform vec4 rPp[' + NP + '];\n' + COMMON() + sh.fragmentShader; const a = q.indexOf('#include <lights_physical_fragment>'), b = q.indexOf('#include <tonemapping_fragment>'); if (a < 0 || b < 0) return;
    q = q.slice(0, a) + `
  vec3 bN=inverseTransformDirection(normal,viewMatrix), bV=cameraPosition-vBP; float bD=length(bV); bV/=bD; vec3 bA=rLin(diffuseColor.rgb); bA*=1.0+2.7*exp(-8.0*dot(bA,vec3(0.3,0.59,0.11)));   /* dark cloth and dark steel stay readable in bright sun */ float bR=clamp(roughnessFactor,0.12,1.0), bM=metalnessFactor, bnv=clamp(dot(bN,bV),0.03,1.0);
  vec4 ac; vec3 ad; rAir(vBP,ac,ad); vec3 E=ac.rgb*max(1.0+dot(ad,bN),0.35)*1.55; float sv=mix(rShade(vBP),1.0,rMen*0.6)*rDyn(vBP+bN*0.03); vec3 Es=rSunE*sv; float nl=max(dot(bN,rSun),0.0);
  E+=ac.rgb*rMen*(0.20+0.7*max(dot(bN,normalize(bV+vec3(0.0,0.45,0.0))),0.0));   // the four in the menu get a little more light from the camera
  E+=rFlash(vBP,bN); vec3 bF=mix(vec3(0.04),bA,bM), bC=bA*(1.0-bM)*(E+Es*nl)*0.31831*1.12; vec3 br=reflect(-bV,bN); vec2 ab=rAB(bR,bnv); float pl=0.0, bd=1e9; for(int i=0;i<${NP};i++){ vec3 dd=rPp[i].xyz-vBP; float d2=dot(dd.xz,dd.xz); if(d2<bd){ bd=d2; pl=float(i); } }
  bC+=rReflect(pl,br,max(bR,0.28))*clamp(dot(E,vec3(0.3,0.59,0.11))/2.4,0.12,1.0)*(bF*ab.x+ab.y); { vec3 h=normalize(bV+rSun); bC+=Es*rSpec(bN,bV,rSun,max(bR,0.18))*(bF+(1.0-bF)*pow(1.0-max(dot(bV,h),0.0),5.0))*0.75; }
#ifdef USE_EMISSIVEMAP
  bC+=totalEmissiveRadiance;
#endif
  gl_FragColor=vec4(rTone(rHaze(bC,bV,bD)),diffuseColor.a);
` + q.slice(b); sh.fragmentShader = q;
  };
  const ck = m.customProgramCacheKey.call(m); m.customProgramCacheKey = () => 'day-' + ck; m.needsUpdate = true;
}
function unlit() { touched.forEach(m => { const k = m.userData.dayKeep || {}; FIELDS.forEach(q => { if (q in k) m[q] = k[q]; else if (q !== 'envMap') delete m[q]; }); delete m.userData.dayKeep; m.needsUpdate = true; }); touched.clear(); }
const tint0 = W.tint; W.tint = (o, ent) => { if (tint0) tint0(o, ent); if (active && active.ready && o) o.traverse(q => { if (q.isMesh) (Array.isArray(q.material) ? q.material : [q.material]).forEach(lit); }); };

function sky(g) {
  const mt = new T.ShaderMaterial({ uniforms: U, side: T.BackSide, depthWrite: false, depthTest: false, vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; ${COMMON()} void main(){ vec3 d=normalize(vP), c=rSky(d); float s=max(dot(d,rSun),0.0); c+=vec3(1.0,0.93,0.78)*(30.0*smoothstep(0.99990,0.99997,s)+1.6*pow(s,900.0)+0.55*pow(s,90.0)); gl_FragColor=vec4(rTone(c),1.0); }` });
  const me = new T.Mesh(new T.SphereGeometry(400, 40, 24), mt); me.frustumCulled = false; me.renderOrder = -10; me.userData.fly = true; g.add(me); return me;
}

/* ---------- building the map ---------- */
let cur = null; const NEAR = [0, 45, 28, 16];
function build(r, m, g, anim) {
  const X = r.tex, d = r.data; J = d.j; sheets(r);
  U.rLM.value = X.light; U.rRF.value = X.refl; U.rDT.value = X.detail; U.rSK.value = X.sky; U.rAR.value = d.air; U.rAD.value = d.aird; U.rSH.value = d.shade; U.rExp.value = m.exposure || 0.62; U.rSun.value.set(...J.sun).normalize(); U.rSunE.value.set(...J.sunE);
  J.probes.forEach((p, i) => U.rPp.value[i].set(...p.p, 3.14159 * (J.ravg[i][0] * 0.3 + J.ravg[i][1] * 0.59 + J.ravg[i][2] * 0.11)));
  const base = new T.Group(); base.name = 'base'; g.add(base); cur = { g, base, chunks: [], j: J, vis: d.vis, m };
  d.chunks.forEach(({ g: geo, c }) => {
    const me = new T.Mesh(geo, c.k === 2 ? glass() : surface(r, c.net ? 4 : c.k)); me.scale.setScalar(c.q); me.position.set(...c.o); me.updateMatrix(); me.matrixAutoUpdate = false; me.castShadow = me.receiveShadow = false; me.renderOrder = c.net ? 4.5 : [0, 3, 4, 1][c.k]; me.name = 'day' + c.c + '-' + c.k + '-' + (c.s || 0); base.add(me);
    cur.chunks.push({ me, c: c.c, s: NEAR[c.s || 0], r: geo.boundingSphere.radius * c.q, p: geo.boundingSphere.center.clone().multiplyScalar(c.q).add(me.position) });
  });
  D().world.skyDome = sky(base); cur.water = pool(base, m); cur.lawn = lawn(base, r);
  if (CH && CH.materials) CH.materials.forEach(({ m: q }) => lit(q));
  const s = D().world.sun; if (s) { s.position.copy(U.rSun.value).multiplyScalar(80); D().world.sunDir.copy(U.rSun.value); }
  anim.push(t => { U.rT.value = t % 3600; });
}
const ground0 = W.ground; W.ground = m => (mine(m) ? new T.MeshBasicMaterial({ visible: false }) : ground0(m));
W.hooks.begin.push(() => { unlit(); cur = null; active = null; });
W.hooks.end.push((m, g) => {
  if (!mine(m)) { bar(null); letGo(); return; }
  const r = active = load(m.base), anim = D().world.anim; bar(r);
  const go = () => { if (active !== r || D().world.group !== g) return; build(r, m, g, anim); };
  if (r.ready) go(); else r.wait.push(go);
});
const frame0 = W.frame, _v = new V3();
W.frame = (list, menu, dt) => {
  if (frame0) frame0(list, menu, dt);
  if (!cur || !active || !active.ready || D().world.group !== cur.g) return;
  const cam = D().camera.position, hq = D().renderer.shadowMap.enabled, j = cur.j; U.rHQ.value = hq ? 1 : 0; U.rMen.value = menu ? 1 : 0; U.rEye.value.copy(cam);
  // draw only the parts that can be seen from here
  const [vx, vy, vz, vc, vh] = j.vis, a = Math.floor((cam.x - j.bounds[0]) / vc), c = Math.floor((cam.z - j.bounds[1]) / vc); let b = 0; while (b < vy - 1 && cam.y > (vh[b] + vh[b + 1]) / 2) b++; let lo = 0xffffffff, hi = 0xffffffff;
  if (a >= 0 && a < vx && c >= 0 && c < vz && cam.y < vh[vy - 1] + 1.5) { const k = ((b * vz + c) * vx + a) * 2; if (cur.vis[k] || cur.vis[k + 1]) { lo = cur.vis[k]; hi = cur.vis[k + 1]; } }
  for (const q of cur.chunks) q.me.visible = ((q.c < 32 ? lo >>> q.c : hi >>> (q.c - 32)) & 1) === 1 && (!q.s || q.p.distanceTo(cam) - q.r < (hq ? q.s : q.s * 0.6));
  if (cur.lawn) { cur.lawn.visible = cam.y < 6; cur.lawn.geometry.instanceCount = hq ? 7000 : 2200; }
  // real shadows of the soldiers (full quality)
  const sun = D().world.sun, map = sun && sun.castShadow && hq && sun.shadow.map; U.rDO.value = map ? 1 : 0; if (map) { U.rDS.value = map.texture; U.rDM.value = sun.shadow.matrix; }
  const near = []; let fl = 0;
  for (const q of list) {
    const e = q.model || q; if (!e.root) continue; if (!q.dead && e.root.visible !== false) near.push([e.root.getWorldPosition(new V3()).distanceToSquared(cam), e.root, [1.8, 1.24, 0.6][q.stance | 0]]);
    if (e.flashes && fl < 2) { const f = e.flashes.find(f => f.visible); if (f && e.root.visible) { f.getWorldPosition(_v); U.rFl.value[fl++].set(_v.x, _v.y, _v.z, 3 + Math.random() * 2); } }
  }
  const vm = D().vm; if (!menu && fl < 2 && vm && vm.flashes && vm.group && vm.group.visible) { const f = vm.flashes.find(f => f.visible); if (f) { f.getWorldPosition(_v); U.rFl.value[fl++].set(_v.x, _v.y, _v.z, 3 + Math.random() * 2); } }
  for (; fl < 2; fl++) U.rFl.value[fl].set(0, -99, 0, 0);
  near.sort((p, q) => p[0] - q[0]); const n = Math.min(near.length, hq ? NF : 4); for (let i = 0; i < n; i++) { near[i][1].getWorldPosition(_v); U.rFeet.value[i].set(_v.x, _v.y, _v.z, near[i][2]); } U.rFN.value = n;
};
// fetch the files quietly while people sit in the menu, so a friend who picks this map does not keep the others waiting
addEventListener('load', () => setTimeout(async () => {
  const c = navigator.connection; if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
  for (const m of window.VB_CONTENT ? VB_CONTENT.maps : []) if (mine(m) && !bases[m.base]) for (const q of ['base.json', ...FILES]) { try { await (await fetch(m.base + q)).arrayBuffer(); } catch (e) { return; } }
}, 18000));
W.day = { U, get cur() { return cur; }, get active() { return active; } };
})();
