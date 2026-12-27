/* VIER BRÜDER — indoor maps with baked light (Toy Room).
   A map with a `room` folder is one packed file (room.json: geometry, light per corner, floor light, light probes and a
   height map of what stands on the floor) plus a few textures. Everything is lit in linear light and tone mapped here:
   sun through the windows (blind slats and all), baked bounce light, a reflection panorama fitted to the room's walls,
   and a varnished floor that mirrors the things standing on it.
   On such a map every soldier and weapon turns into green plastic; other maps get the normal look back.
   The room is built by tools/kidsroom (project folder); colliders and spawns are in maps/toyroom.js. */
(() => {
'use strict';
const T = window.THREE, W = window.VB_WORLD, CH = window.VB_CHARS;
if (!T || !W || !W.kinds) return;
const V3 = T.Vector3, V4 = T.Vector4;
const PLASTIC = '#4c8c33', TAN = '#b58a4e', NF = 8;   // Team 1, Team 2; soldiers with a shadow and a mirror image

/* ---------- unpacking ---------- */
// small inflate for browsers without DecompressionStream
function inflate(src, size) {
  const out = new Uint8Array(size), LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  let ip = 0, op = 0, bb = 0, bn = 0;
  const bits = n => { while (bn < n) { bb |= src[ip++] << bn; bn += 8; } const v = bb & ((1 << n) - 1); bb >>>= n; bn -= n; return v; };
  const tree = L => { const c = new Uint16Array(16), o = new Uint16Array(16), s = new Uint16Array(L.length); for (const l of L) c[l]++; c[0] = 0; for (let i = 1; i < 16; i++) o[i] = o[i - 1] + c[i - 1]; for (let i = 0; i < L.length; i++) if (L[i]) s[o[L[i]]++] = i; return { c, s }; };
  const sym = t => { let code = 0, first = 0, idx = 0; for (let l = 1; l < 16; l++) { code |= bits(1); const n = t.c[l]; if (code - n < first) return t.s[idx + code - first]; idx += n; first = (first + n) << 1; code <<= 1; } throw new Error('bad data'); };
  let last = 0, fixL = null, fixD = null;
  while (!last) {
    last = bits(1); const type = bits(2); let tl, td;
    if (type === 0) { bb = bn = 0; const n = src[ip] | src[ip + 1] << 8; ip += 4; out.set(src.subarray(ip, ip + n), op); ip += n; op += n; continue; }
    if (type === 1) { if (!fixL) { const l = new Uint8Array(288); l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280); fixL = tree(l); fixD = tree(new Uint8Array(30).fill(5)); } tl = fixL; td = fixD; }
    else {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, ord = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15], cl = new Uint8Array(19), l = new Uint8Array(nl + nd);
      for (let i = 0; i < nc; i++) cl[ord[i]] = bits(3);
      const tc = tree(cl);
      for (let i = 0; i < nl + nd;) { const s = sym(tc); if (s < 16) l[i++] = s; else { let p = 0, n; if (s === 16) { p = l[i - 1]; n = 3 + bits(2); } else if (s === 17) n = 3 + bits(3); else n = 11 + bits(7); while (n--) l[i++] = p; } }
      tl = tree(l.subarray(0, nl)); td = tree(l.subarray(nl));
    }
    for (;;) { let s = sym(tl); if (s < 256) { out[op++] = s; continue; } if (s === 256) break; s -= 257; let n = LB[s] + bits(LE[s]); const d = sym(td), q = op - DB[d] - bits(DE[d]); for (let i = q; n--; i++) out[op++] = out[i]; }
  }
  return out;
}
async function unpack(j) {
  let src = j.bin; if (!src) { const s = atob(j.data); src = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) src[i] = s.charCodeAt(i); }
  if (window.DecompressionStream) try { const r = new Response(new Blob([src]).stream().pipeThrough(new DecompressionStream('deflate-raw'))); const b = new Uint8Array(await r.arrayBuffer()); if (b.length === j.raw) return b; } catch (e) {}
  return inflate(src, j.raw);
}
W.unpackRoom = unpack;   // base.js uses it too
const breathe = () => new Promise(r => setTimeout(r, 0));
// streams: px py pz nx ny r m cr cg cb ce lr lg lb ls u v i, then floor light, probes, floor heights
async function parse(j) {
  const raw = await unpack(j), S = []; let o = 0; for (const n of j.dirs) { S.push(raw.subarray(o, o + n)); o += n; }
  await breathe();
  const NV = j.chunks.reduce((a, c) => a + c.n, 0), NI = j.chunks.reduce((a, c) => a + c.t, 0), tex = j.chunks.map(c => c.m !== 'plain' && c.m !== 'glow'), NU = j.chunks.reduce((a, c, i) => a + (tex[i] ? c.n : 0), 0);
  const ints = (b, n) => { const r = new Int32Array(n); let p = 0, a = 0; for (let i = 0; i < n; i++) { let v = 0, s = 0, x; do { x = b[p++]; v |= (x & 127) << s; s += 7; } while (x & 128); a += (v >>> 1) ^ -(v & 1); r[i] = a; } return r; };
  const bytes = (b, d, k) => { let a = 0; for (let i = 0; i < b.length; i++) { a = (a + b[i]) & 255; d[i * 4 + k] = a; } };
  const P = [0, 1, 2].map(k => ints(S[k], NV)), aN = new Uint8Array(NV * 4), aC = new Uint8Array(NV * 4), aL = new Uint8Array(NV * 4);
  [3, 4, 5, 6].forEach((q, k) => bytes(S[q], aN, k)); [7, 8, 9, 10].forEach((q, k) => bytes(S[q], aC, k)); [11, 12, 13, 14].forEach((q, k) => bytes(S[q], aL, k));
  await breathe();
  const U = ints(S[15], NU), V = ints(S[16], NU), I = S[17]; let ip = 0, v0 = 0, u0 = 0; const out = [];
  j.chunks.forEach((c, ci) => {
    const n = c.n, pos = new Int16Array(n * 4), g = new T.BufferGeometry(), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = P[k][v0 + i]; pos[i * 4 + k] = v; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
    g.setAttribute('position', new T.BufferAttribute(pos, 4));
    g.setAttribute('aN', new T.BufferAttribute(aN.slice(v0 * 4, (v0 + n) * 4), 4, true)); g.setAttribute('aC', new T.BufferAttribute(aC.slice(v0 * 4, (v0 + n) * 4), 4, true)); g.setAttribute('aL', new T.BufferAttribute(aL.slice(v0 * 4, (v0 + n) * 4), 4, true));
    if (tex[ci]) { const at = c.m === 'art' || c.m === 'scan', uv = at ? new Uint16Array(n * 2) : new Float32Array(n * 2), m = at ? 1 : 1 / 4096; for (let i = 0; i < n; i++) { uv[i * 2] = U[u0 + i] * m; uv[i * 2 + 1] = V[u0 + i] * m; } g.setAttribute('uv', new T.BufferAttribute(uv, 2, at)); u0 += n; }
    const ix = n > 65535 ? new Uint32Array(c.t) : new Uint16Array(c.t); let top = 0;
    for (let i = 0; i < c.t; i++) { let v = 0, s = 0, x; do { x = I[ip++]; v |= (x & 127) << s; s += 7; } while (x & 128); const q = top - v; ix[i] = q; if (q >= top) top = q + 1; }
    g.setIndex(new T.BufferAttribute(ix, 1)); v0 += n;
    const a = new V3(...mn), b = new V3(...mx); g.boundingBox = new T.Box3(a, b); g.boundingSphere = g.boundingBox.getBoundingSphere(new T.Sphere());
    out.push({ g, c });
  });
  const img = (b, w, h) => { const t = new T.DataTexture(new Uint8Array(b), w, h, T.RGBAFormat); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t; };
  return { q: j.q, em: j.em, chunks: out, light: img(S[18], 400, 352), probes: img(S[19], 50, 220), heights: img(S[20], 400, 352) };
}

/* ---------- loading, once per folder ---------- */
const rooms = {};
function bar(r) {
  let el = document.getElementById('roomLoad');
  if (!el) { el = document.createElement('div'); el.id = 'roomLoad'; el.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:30;padding:14px 22px;border-radius:12px;background:rgba(12,14,10,.86);color:#e9e4d2;font:600 17px "Barlow Condensed",sans-serif;letter-spacing:.04em;pointer-events:none;text-align:center'; document.body.appendChild(el); }
  el.style.display = r && !r.ready && active === r ? 'block' : 'none';
  if (r) el.textContent = r.failed ? 'The toy room could not load. Trying again…' : 'Opening the toy box ' + Math.round(r.got * 100) + '%';
}
function load(dir) {
  if (rooms[dir]) return rooms[dir];
  const r = rooms[dir] = { dir, got: 0, ready: false, wait: [], tries: 0 }; fill(r); return r;
}
function fill(r) {
  const dir = r.dir, n = 10; let done = 0; r.failed = false; const tick = () => { done++; r.got = done / (n + 1); bar(r); };
  const tex = (name, rep) => new Promise((ok, no) => new T.TextureLoader().load(dir + name + '.jpg', t => { t.flipY = false; t.needsUpdate = true; if (rep) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; tick(); ok(t); }, undefined, no));
  const names = ['floor', 'oak', 'pale', 'rug', 'plaid', 'art', 'scan', 'detail'];
  Promise.all([
    fetch(dir + 'room.json').then(x => { if (!x.ok) throw new Error('room ' + x.status); return x.json(); }).then(j => { tick(); return parse(j); }),
    new Promise((ok, no) => { const im = new Image(); im.onload = () => { tick(); ok(im); }; im.onerror = no; im.src = dir + 'env.jpg'; }),
    ...names.map(k => tex(k, k !== 'art' && k !== 'scan')),
  ]).then(([data, env, ...t]) => { r.data = data; r.env = env; r.tex = {}; names.forEach((k, i) => { r.tex[k] = t[i]; }); r.ready = true; r.got = 1; bar(r); r.wait.splice(0).forEach(f => f()); })
    .catch(e => { console.warn('room', e); r.failed = true; bar(r); setTimeout(() => fill(r), Math.min(2000 * ++r.tries, 10000)); });   // keep trying: a phone that lost its signal gets the room later
}
let active = null;

/* ---------- shader pieces ---------- */
const v4s = n => Array.from({ length: n }, () => new V4(0, -99, 0, 0));
const U = {   // shared by everything on the map
  rLM: { value: null }, rPB: { value: null }, rHF: { value: null }, rDT: { value: null }, rFL: { value: null },
  rSun: { value: new V3(-0.5554, 0.5554, -0.6172).normalize() }, rSunC: { value: new V3(4.6, 3.35, 2.05) }, rExp: { value: 1 }, rEM: { value: 4 }, rHQ: { value: 1 }, rT: { value: 0 },
  rFeet: { value: Array.from({ length: NF }, () => new V4(0, -99, 0, 0)) }, rFN: { value: 0 }, rPl: { value: new T.Color(PLASTIC) }, rPlG: { value: new T.Color(PLASTIC) }, rPlT: { value: new T.Color(TAN) },
  rHe: { value: [new V4(0, -99, 0, 0), new V4(0, -99, 0, 0)] }, rHd: { value: [new V4(1, 0, 0, 0), new V4(1, 0, 0, 0)] },   // the helicopters: x y z and how solid (0 = none); heading, tan or not
  // the toy animals (beasts.js): where, how dark the shadow; heading, half length, half width; their body as an egg: half sizes, height of its middle; its colour; their feet
  rBe: { value: v4s(4) }, rBd: { value: v4s(4) }, rBm: { value: v4s(4) }, rBc: { value: Array.from({ length: 4 }, () => new V3()) }, rBf: { value: v4s(16) },
};
const COMMON = `
uniform sampler2D rLM; uniform sampler2D rPB; uniform sampler2D rHF; uniform sampler2D rDT; uniform sampler2D rFL;
uniform vec3 rSun; uniform vec3 rSunC; uniform float rExp; uniform float rEM; uniform float rHQ; uniform float rT; uniform vec4 rFeet[8]; uniform int rFN; uniform vec3 rPl; uniform vec3 rPlG; uniform vec3 rPlT; uniform vec4 rHe[2]; uniform vec4 rHd[2]; uniform vec4 rBe[4]; uniform vec4 rBd[4]; uniform vec4 rBm[4]; uniform vec3 rBc[4]; uniform vec4 rBf[16];
varying vec3 vRW;
vec3 rLin(vec3 c){ return c*(c*(c*0.305306011+0.682171111)+0.012522878); }
float rWin(float t, float u, float y, float u0, float u1){
  float w=max(t*0.0045,0.02);
  float g=smoothstep(-w,w,u-u0-0.6)*smoothstep(-w,w,u1-0.6-u)*smoothstep(-w,w,y-28.4)*smoothstep(-w,w,61.5-y);
  g*=1.0-smoothstep(-w,w,29.7-y); g*=1.0-smoothstep(-w,w,y-44.2)*smoothstep(-w,w,46.0-y);
  float ph=(y-42.5)/1.6, f=ph-floor(ph), ws=w/1.6, fl=clamp(ws/0.5,0.0,1.0);
  float sl=mix(smoothstep(-ws,ws,0.23-abs(f-0.5)),0.46,fl);
  return g*mix(1.0,sl,smoothstep(-w,w,y-42.5));
}
float rGate(vec3 p){   // sun through the two windows
  float a=(-44.0-p.z)/rSun.z, b=(-50.0-p.x)/rSun.x, g=0.0;
  vec3 q=p+rSun*a; if(a>0.3&&q.x>-35.0&&q.x<-9.0&&q.y<63.0) g+=rWin(a,q.x,q.y,-34.0,-10.0);
  q=p+rSun*b; if(b>0.3&&q.z>-13.0&&q.z<13.0&&q.y<63.0) g+=rWin(b,q.z,q.y,-12.0,12.0);
  return g;
}
vec4 rFloorLight(vec2 p){ vec4 c=texture2D(rLM,vec2((p.x+50.0)/100.0,(p.y+44.0)/88.0)); return vec4(c.rgb*c.rgb*rEM,c.a); }
vec4 rPro1(vec2 uv,float k){ return texture2D(rPB,vec2(uv.x,(clamp(uv.y*44.0,0.5,43.5)+k*44.0)/220.0)); }
vec4 rProbe(vec3 p){   // bounce light at any point: five layers
  vec2 uv=clamp(vec2((p.x+50.0)/100.0,(p.z+44.0)/88.0),0.01,0.99); float y=p.y,k;
  if(y<1.7) k=clamp((y-0.7)/1.0,0.0,1.0); else if(y<3.2) k=1.0+(y-1.7)/1.5; else if(y<5.4) k=2.0+(y-3.2)/2.2; else k=3.0+clamp((y-5.4)/3.6,0.0,1.0);
  float a=min(floor(k),3.0); vec4 c=mix(rPro1(uv,a),rPro1(uv,a+1.0),k-a); return vec4(c.rgb*c.rgb*rEM,c.a);
}
vec3 rBox(vec3 p,vec3 r){ vec3 b=mix(vec3(-50.0,0.0,-44.0),vec3(50.0,76.0,44.0),step(vec3(0.0),r)); vec3 t=(b-p)/(r+vec3(equal(r,vec3(0.0)))*1e-4); return p+r*min(min(t.x,t.y),t.z)-vec3(-3.0,7.5,4.0); }
vec2 rAB(float r,float nv){ vec4 q=r*vec4(-1.0,-0.0275,-0.572,0.022)+vec4(1.0,0.0425,1.04,-0.04); float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; return vec2(-1.04,1.04)*a+q.zw; }
float rFeetDark(vec3 p){ float o=1.0;
  for(int i=0;i<8;i++){ if(i>=rFN) break; vec4 f=rFeet[i]; float h=f.y-p.y; vec2 d=p.xz-f.xz; o*=1.0-0.62*exp(-dot(d,d)/0.13)*smoothstep(0.7,0.0,h)*smoothstep(-1.4,-0.2,h); }
  for(int i=0;i<2;i++){ vec4 H=rHe[i]; if(H.w<=0.0) continue; vec4 D=rHd[i]; float h=H.y-p.y; vec2 d=p.xz-H.xz; float a=dot(d,D.xy), b=dot(d,vec2(-D.y,D.x)), w=1.0+max(h,0.0)*0.55; float bd=exp(-(b*b/(1.5*w)+pow(max(abs(a-0.4)-1.6,0.0),2.0)/(1.6*w))), bm=exp(-(b*b/(0.35*w)+pow(max(abs(a+4.6)-2.8,0.0),2.0)/(0.8*w)))*0.45; o*=1.0-(0.70*bd+0.70*bm*(1.0-bd))*H.w*step(-0.1,h)/(1.0+0.16*max(h,0.0)); }
  return o; }
float rBeasts(vec3 p){ float o=1.0;   // the toy animals: a soft shadow under the body, a darker one round every foot
  for(int i=0;i<4;i++){ vec4 B=rBe[i], D=rBd[i]; vec2 d=p.xz-B.xz; float h=p.y-B.y, r=D.z*1.7; if(B.w<=0.0||dot(d,d)>r*r||h<-1.5||h>3.0) continue;
    float a=dot(d,D.xy)/D.z, b=dot(d,vec2(-D.y,D.x))/D.w; o*=1.0-B.w*exp(-(a*a*2.6+b*b*1.9))*smoothstep(2.6,0.4,h);
    for(int j=0;j<4;j++){ vec4 F=rBf[i*4+j]; if(F.w<=0.0) continue; vec2 e=p.xz-F.xz; float q=F.y-p.y; o*=1.0-0.62*exp(-dot(e,e)/(F.w*F.w))*smoothstep(1.3,0.0,q)*smoothstep(-0.9,-0.1,q); } }
  return o; }
vec3 rTone(vec3 x){ x*=rExp; x=pow(clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0),vec3(1.0/2.2)); x=mix(vec3(dot(x,vec3(0.3,0.59,0.11))),x,1.05); return x*mix(vec3(1.02,0.99,0.95),vec3(1.0,0.985,0.94),x.g); }
`;
const OCT = 'vec3 rOct(vec2 e){ e=e*2.0-1.0; vec3 n=vec3(e.x,1.0-abs(e.x)-abs(e.y),e.y); if(n.y<0.0) n.xz=(1.0-abs(n.zx))*vec2(n.x>=0.0?1.0:-1.0,n.z>=0.0?1.0:-1.0); return normalize(n); }\n';
// light, reflections and tone mapping, shared by the room and everything that moves in it
const LIGHT = `
  vec3 rN=inverseTransformDirection(normal,viewMatrix), rV=normalize(cameraPosition-vRW); float rNV=clamp(dot(rN,rV),0.02,1.0);
  float rR=clamp(roughnessFactor,0.07,1.0), rM=metalnessFactor;
  vec3 rF0=mix(vec3(0.04),rA,rM), rD=rA*(1.0-rM); float rNL=dot(rN,rSun), rS=0.0;
  if(rNL>0.0){
    float sh=rSV;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    vec3 sc=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w; float g=rGate(vRW);
    float inn=step(max(abs(sc.x-0.5),abs(sc.y-0.5)),0.495)*step(sc.z,1.0);
    if(inn>0.5&&g>0.003) sh=g*getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]); else if(inn>0.5) sh=0.0;
#endif
    rS=sh*rNL;
  }
  float rFD=rFeetDark(vRW)*RBEAST; rE*=rFD;
  vec3 rC=rD*(rE+rSunC*rS);
  if(rS>0.001){ vec3 h=normalize(rV+rSun); float nh=max(dot(rN,h),0.0),a=rR*rR,d=nh*nh*(a*a-1.0)+1.0,vh=max(dot(rV,h),0.0); float D=a*a/(3.14159*d*d), k=a*0.5, G=0.25/((rNV*(1.0-k)+k)*(rNL*(1.0-k)+k)); rC+=rSunC*rS*3.14159*min(D*G,12.0)*(rF0+(1.0-rF0)*pow(1.0-vh,5.0)); }
  vec3 rRf=reflect(-rV,rN); vec3 rL=vec3(0.0);
#ifdef ENVMAP_TYPE_CUBE_UV
  rL=textureCubeUV(envMap,normalize(rBox(vRW,rRf)),rR).rgb;
#endif
  float rO=clamp(dot(rE,vec3(0.45,0.8,0.25))*2.2+0.06,0.0,1.0)*rFD;
  RFLOOR
  vec2 rab=rAB(rR,rNV); rC+=rL*rO*(rF0*rab.x+rab.y)*(1.0-0.8*smoothstep(0.6,0.92,rR));
  rC+=rA*rGl;
  gl_FragColor=vec4(rTone(rC),diffuseColor.a);
`;
const FLOORREF = `
  if(rHQ>0.5){   // the varnish mirrors what stands on the floor: walk the reflected ray through the height map
    float t=0.10; float cov=0.0; vec3 hc=vec3(0.0); float j=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(0.06711056,0.00583715)))); t*=1.0+0.10*j;
    for(int i=0;i<16;i++){ vec3 q=vRW+rRf*t; if(q.y>8.0||cov>0.98) break; vec4 h=texture2D(rHF,vec2((q.x+50.0)/100.0,(q.z+44.0)/88.0)); float hh=h.a*h.a*9.0; float c=smoothstep(q.y-0.20-0.05*t,q.y+0.16+0.05*t,hh)*step(0.03,hh); hc+=(1.0-cov)*c*h.rgb*h.rgb*2.0; cov+=(1.0-cov)*c; t*=1.28; }
    vec2 rd=rRf.xz; float rl=max(dot(rd,rd),1e-4);
    for(int i=0;i<8;i++){ if(i>=rFN) break; vec4 f=rFeet[i]; vec2 d=f.xz-vRW.xz; float s=dot(d,rd)/rl; if(s<0.0) continue; float y=vRW.y+rRf.y*s-f.y, m=length(d-rd*s); float k=smoothstep(0.40,0.16,m)*step(-0.05,y)*smoothstep(1.86,1.6,y)*smoothstep(0.0,0.25,s); hc=mix(hc,rLin(f.w>1.5?rPlT:rPlG)*(rE*1.2+0.05),k); cov=mix(cov,1.0,k); }
    for(int i=0;i<2;i++){ vec4 H=rHe[i]; if(H.w<=0.0) continue; vec4 D=rHd[i]; vec3 rm=vec3(1.25,1.15,2.9), o3=vRW-vec3(H.x,H.y+1.75,H.z), q=vec3(dot(o3.xz,vec2(-D.y,D.x)),o3.y,dot(o3.xz,D.xy)-0.6)/rm, e=vec3(dot(rRf.xz,vec2(-D.y,D.x)),rRf.y,dot(rRf.xz,D.xy))/rm; float qe=dot(q,e), ee=dot(e,e), m2=dot(q,q)-qe*qe/ee; float k=smoothstep(1.05,0.75,m2)*step(qe,0.0)*H.w; hc=mix(hc,rLin(D.z>0.5?rPlT:rPlG)*(rE*1.1+0.05),k); cov=mix(cov,1.0,k); }
    for(int i=0;i<4;i++){ vec4 H=rBe[i], D=rBd[i], M=rBm[i]; if(H.w<=0.0||rRf.y<0.02) continue; vec3 o3=vRW-vec3(H.x,M.w,H.z), q=vec3(dot(o3.xz,vec2(-D.y,D.x)),o3.y,dot(o3.xz,D.xy))/M.xyz, e=vec3(dot(rRf.xz,vec2(-D.y,D.x)),rRf.y,dot(rRf.xz,D.xy))/M.xyz; float qe=dot(q,e), ee=dot(e,e), m2=dot(q,q)-qe*qe/ee; float k=smoothstep(1.1,0.6,m2)*step(qe,0.0); hc=mix(hc,rBc[i]*(rE*1.2+0.05),k); cov=mix(cov,1.0,k); }
    rL=mix(rL*rO,hc/max(cov,0.001),cov); rO=1.0;
  }
`;
const BUMP = `
vec3 rBump(vec3 p,vec3 n,float h,float s){ vec3 a=dFdx(p),b=dFdy(p),r1=cross(b,n),r2=cross(n,a); float d=dot(a,r1); vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2)*s; return normalize(abs(d)*n-g+n*1e-9); }
`;
const mats = [];
/* k: plain, tile (bump), art, scan, rug, glow, floor (static, light baked in) or dyn (soldiers, guns, the hanging plane) */
function patch(m, k, o = {}) {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U); if (m.userData.tan) sh.uniforms.rPl = U.rPlT;
    const st = k !== 'dyn', fl = k === 'floor';
    sh.vertexShader = (st && !fl ? 'attribute vec4 aN; attribute vec4 aC; attribute vec4 aL;\n' + OCT : '') + 'varying vec3 vRW; varying vec4 vRN; varying vec4 vRC; varying vec4 vRL;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', st && !fl ? 'vec3 objectNormal = rOct(aN.xy);' : '#include <beginnormal_vertex>')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vRW = (modelMatrix * vec4(transformed, 1.0)).xyz;' + (st && !fl ? ' vRN = aN; vRC = aC; vRL = aL;' : ''));
    let f = sh.fragmentShader, a = '', b = '';
    if (fl) {
      a = `
  // boards 3.2 m wide with staggered ends, each cut from one of four strips of the wood picture
  float bw=3.2, bl=27.0, bk=floor(vRW.z/bw), br=fract(abs(sin(bk*12.9898))*43758.5453), bx=vRW.x/bl+br*7.0, bm=floor(bx), bq=fract(abs(sin(bk*78.233+bm*37.719))*43758.5453), bz=vRW.z/bw-bk;
  vec2 buv=vec2(vRW.x/12.8+bq*5.3,(floor(bq*3.999)+clamp(bz,0.012,0.988))/4.0), bgx=dFdx(vRW.xz)*vec2(1.0/12.8,1.0/12.8), bgy=dFdy(vRW.xz)*vec2(1.0/12.8,1.0/12.8);
  vec3 bc=rLin(texture2DGradEXT(rFL,buv,bgx,bgy).rgb); bc*=0.80+0.5*fract(bq*17.3);
  vec3 dt=texture2D(rDT,vec2(vRW.x*0.11+bq*3.0,vRW.z*0.37)).rgb, d2=texture2D(rDT,vRW.zx*0.045).rgb;
  bc*=0.72+0.56*dt.r;
  float be=min(min(bz,1.0-bz)*bw,min(bx-bm,1.0-bx+bm)*bl), bp=length(fwidth(vRW.xz)); float seam=smoothstep(0.0,0.05+bp,be+bp*0.35);
  vec3 rA=bc*mix(0.16,1.0,seam);`;
      b = `
  roughnessFactor=mix(0.62,0.15+0.17*d2.g*d2.g+0.10*dt.b+0.05*dt.r,seam);
  { vec3 nw=vec3((bq-0.5)*0.010+(d2.g-0.5)*0.006,1.0,(fract(bq*7.7)-0.5)*0.016+(dt.r-0.5)*0.010); float ed=smoothstep(0.16,0.02,min(bz,1.0-bz)*bw)*(bz<0.5?-1.0:1.0); nw.z+=ed*0.09*smoothstep(0.05,0.012,bp); normal=normalize((viewMatrix*vec4(nw,0.0)).xyz); }
  metalnessFactor=0.0; vec4 rl=rFloorLight(vRW.xz); vec3 rE=rl.rgb; float rSV=rl.a, rGl=0.0;`;
    } else if (st) {
      a = k === 'plain' || k === 'glow' ? '\n  vec3 rA=rLin(vRC.rgb);' : '\n  vec3 rTx=texture2D(map,vUv).rgb; vec3 rA=rLin(rTx)*rLin(vRC.rgb);';
      b = '\n  roughnessFactor=vRN.z; metalnessFactor=vRN.w; vec3 rE=vRL.rgb*vRL.rgb*rEM; float rSV=vRL.a; float rGl=vRC.a*2.6;';
      if (k === 'plain') b += `
  { vec3 an=abs(rOctN); vec2 du=an.y>0.6?vRW.xz:(an.x>0.6?vRW.zy:vRW.xy); vec3 d=texture2D(rDT,du*0.21).rgb, e=texture2D(rDT,du.yx*0.043).rgb;
    float hard=step(roughnessFactor,0.8); roughnessFactor=clamp(roughnessFactor+hard*((d.g-0.5)*0.07+d.b*0.16),0.06,1.0); rA*=mix(0.93+0.14*e.g,0.95+0.06*d.g+0.12*d.b,hard); }`;
      if (k === 'tile') b += `\n  { float h=dot(rTx,vec3(0.33)); normal=rBump(-vViewPosition,normal,h,${(o.bump || 0.03).toFixed(3)}); roughnessFactor=clamp(roughnessFactor+(0.5-h)*0.25,0.1,1.0); }`;
      if (k === 'rug') b += `\n  { vec4 rl=rFloorLight(vRW.xz); rE=rl.rgb; rSV=rl.a; float h=dot(rTx,vec3(0.33)); vec2 q=vRW.xz*vec2(3.1,3.1); float tw=texture2D(rDT,q*0.5).r, t2=texture2D(rDT,q.yx*0.31).r; rA*=0.62+0.42*tw+0.34*t2; normal=rBump(-vViewPosition,normal,h*1.2+0.35*tw,0.16); }`;
      if (k === 'glow') b += `
  { // wax rising and sinking in the lamp
    vec3 c=vRW-vec3(39.6,41.2,-9.0); vec3 rt=normalize(cross(vec3(0.0,1.0,0.0),cameraPosition-vRW)); vec2 q=vec2(dot(c,rt),c.y); float fld=0.0;
    for(int i=0;i<6;i++){ float n=float(i); float y=sin(rT*(0.11+0.031*n)+n*2.1)*3.1, x=0.42*sin(rT*0.17+n*1.7), r=0.50+0.22*fract(n*0.618); vec2 d=q-vec2(x,y); fld+=r*r/(dot(d,d)+0.02); }
    fld+=0.55*smoothstep(-2.6,-3.6,c.y)+0.25*smoothstep(3.0,3.6,c.y); float wx=smoothstep(0.85,1.25,fld); rA=mix(vec3(0.62,0.05,0.10),vec3(1.0,0.50,0.12),wx); rGl=mix(2.4,5.2,wx)*(0.85+0.15*sin(rT*0.7)); }`;
    } else {
      a = o.keep ? '\n  vec3 rA=rLin(diffuseColor.rgb);' : o.ao ? `\n  vec3 rA=rLin(${o.ao})*(0.52+0.96*diffuseColor.r);` : `\n  float rLu=dot(diffuseColor.rgb,vec3(0.3,0.59,0.11)); vec3 rA=rLin(rPl)*clamp(0.72+0.62*sqrt(rLu),0.6,1.35);`;
      b = `\n  vec4 rp=rProbe(vRW); vec3 rn0=inverseTransformDirection(normal,viewMatrix), wa=normalize(vec3(-22.0,44.0,-44.0)-vRW), wb=normalize(vec3(-50.0,44.0,0.0)-vRW);
  vec3 rE=rp.rgb*1.15*(0.60+0.62*max(0.0,dot(rn0,wa))+0.42*max(0.0,dot(rn0,wb))+0.18*rn0.y+0.05); float rSV=rp.a*rGate(vRW); float rGl=0.0;`;
      if (o.ao) b += '\n  rE*=diffuseColor.g; roughnessFactor=mix(0.62,0.30,diffuseColor.b); metalnessFactor=0.0; diffuseColor.rgb=vec3(1.0);';
      else if (o.bump) b += `\n  { float h=dot(diffuseColor.rgb,vec3(0.33)); normal=rBump(-vViewPosition,normal,h,${o.bump.toFixed(3)}); }`;   // scales and fur a little raised
      else if (!o.keep) b += '\n  roughnessFactor=' + (o.rough || 0.34).toFixed(3) + '; metalnessFactor=0.0;';
    }
    f = COMMON + BUMP + (st && !fl ? OCT.replace('rOct(', 'rOct(') : '') + 'varying vec4 vRN; varying vec4 vRC; varying vec4 vRL;\n' + f;
    const i0 = f.indexOf('#include <lights_physical_fragment>'), i1 = f.indexOf('#include <tonemapping_fragment>');
    f = f.slice(0, i0) + b.replace('abs(rOctN)', 'abs(rOct(vRN.xy))') + LIGHT.replace('RFLOOR', fl ? FLOORREF : '').replace('RBEAST', st ? 'rBeasts(vRW)' : '1.0') + f.slice(i1);
    f = f.replace('#include <map_fragment>', (st ? '' : '#include <map_fragment>')).replace('#include <color_fragment>', '#include <color_fragment>').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>')
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>' + a);
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'room-' + k + (o.keep ? 'k' : '') + (o.ao || '') + (o.bump || '') + (o.rough || '');
  return m;
}

/* ---------- the green plastic look ---------- */
const FIELDS = ['roughness', 'metalness', 'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaTest', 'transparent', 'opacity', 'depthWrite', 'side', 'envMap', 'envMapIntensity', 'visible', 'onBeforeCompile', 'customProgramCacheKey'];
let plastic = false, plasticEnv = null;
const gloss = m => /_lens$|slens$/.test(m.name) ? 0.12 : /_haircore$/.test(m.name) ? 0.55 : 0.33;
function green(m) {
  if (!m.userData.stock) { const s = {}; FIELDS.forEach(k => { s[k] = m[k]; }); s.color = m.color.clone(); s.ns = m.normalScale.clone(); s.own = {}; ['onBeforeCompile', 'customProgramCacheKey'].forEach(k => { if (Object.prototype.hasOwnProperty.call(m, k)) s.own[k] = m[k]; }); m.userData.stock = s; }
  if (/_reticle$|_glass$|glens$/.test(m.name)) return;                 // sight glass and red dots still work as sights
  const s = m.userData.stock, bd = m.name.match(/beard(\d+)$/); m.envMap = plasticEnv; m.envMapIntensity = 1;
  if (bd) { m.visible = +bd[1] === 2; m.alphaTest = 0; }              // beards are moulded in one piece
  if (/_hair$/.test(m.name)) { m.visible = false; m.alphaTest = 2; }  // only the solid part of the hair strands, no soft edges on plastic
  m.color.set('#ffffff'); if (!m.map) m.color.set('#6a6a6a');
  m.normalScale.set(s.ns.x * 1.15, s.ns.y * 1.15); m.roughnessMap = m.metalnessMap = null;
  patch(m, 'dyn', { rough: gloss(m) }); m.needsUpdate = true;
}
function setPlastic(on, env) {
  if (!CH || !CH.materials || (!on && !plastic)) return;
  plastic = on; plasticEnv = env || null;
  CH.materials.forEach(({ m }) => {
    if (on) return green(m);
    const s = m.userData.stock; if (!s) return;
    FIELDS.forEach(k => { if (k === 'onBeforeCompile' || k === 'customProgramCacheKey') { if (s.own[k]) m[k] = s.own[k]; else delete m[k]; return; } m[k] = s[k]; }); m.color.copy(s.color); m.normalScale.copy(s.ns); if (CH.env && s.envMap) m.envMap = CH.env; if (/_hair$/.test(m.name)) m.visible = VB_DEBUG.renderer.shadowMap.enabled; m.needsUpdate = true;   // soft hair edges: only in high quality, which may have been switched meanwhile
  });
}
/* Team 2 is tan: their soldiers, guns and arms wear a second set of the same materials (same shader, other colour) */
function twin(m) {
  if (m.userData.tan || /_reticle$|_glass$|glens$/.test(m.name)) return m;
  if (!m.userData.twin) {
    const u = m.userData; m.userData = {}; const t = m.clone(); m.userData = u; t.userData = { tan: true, green: m }; u.twin = t;
    patch(t, 'dyn', { rough: gloss(m) });
  }
  return m.userData.twin;
}
function tint(o, side) {   // o: any object made of soldier or gun materials; side 2 = tan, anything else green
  if (!plastic || !o) return;
  o.traverse(q => {
    let m = q.material; if (!q.isMesh || !m || Array.isArray(m)) return;
    if (!m.userData.stock && !m.userData.tan) { if (!CH.materials.some(c => c.m === m)) return; green(m); }   // made after the room was built
    q.material = side === 2 ? twin(m) : m.userData.green || m;
  });
}
W.tint = (o, ent) => tint(o, ent && ent.side);
W.hooks.end.push(() => {      // the tan set is rebuilt with the next room; the first-person arms and gun outlive the map, so they go back to the shared materials
  const vm = window.VB_DEBUG && VB_DEBUG.vm; if (vm && vm.group) vm.group.traverse(q => { const u = q.isMesh && q.material.userData; if (u && u.green) q.material = u.green; });
  CH && CH.materials && CH.materials.forEach(({ m }) => { if (m.userData.twin) { m.userData.twin.dispose(); delete m.userData.twin; } });
});

/* ---------- building the room ---------- */
let envRT = null;
function makeEnv(r) {      // panorama (square-root coded, 0..16) to a filtered reflection map
  const im = r.env, c = document.createElement('canvas'), w = c.width = im.width, h = c.height = im.height, g = c.getContext('2d'); g.drawImage(im, 0, 0); const s = g.getImageData(0, 0, w, h).data, d = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, k = ((h - 1 - y) * w + x) * 4; for (let q = 0; q < 3; q++) { const v = s[i + q] / 255; d[k + q] = v * v * 16; } d[k + 3] = 1; }
  const t = new T.DataTexture(d, w, h, T.RGBAFormat, T.FloatType); t.mapping = T.EquirectangularReflectionMapping; t.encoding = T.LinearEncoding; t.minFilter = t.magFilter = T.NearestFilter; t.needsUpdate = true;
  const pm = new T.PMREMGenerator(VB_DEBUG.renderer), rt = pm.fromEquirectangular(t); t.dispose(); pm.dispose(); return rt;
}
addEventListener('load', () => { const R = VB_DEBUG && VB_DEBUG.renderer; if (R) R.domElement.addEventListener('webglcontextrestored', () => { const r = Object.values(rooms).find(r => r.env); if (envRT && r) W.again(envRT, () => makeEnv(r)); }); });
const std = o => new T.MeshStandardMaterial(Object.assign({ color: '#ffffff', roughness: 0.5, metalness: 0 }, o));
function build(r, m, g, anim) {
  const X = r.tex, D = r.data, hq = VB_DEBUG.renderer.shadowMap.enabled;
  if (!envRT) envRT = makeEnv(r);
  const env = envRT.texture; r.envTex = env;
  U.rLM.value = D.light; U.rPB.value = D.probes; U.rHF.value = D.heights; U.rDT.value = X.detail; U.rFL.value = X.floor; U.rEM.value = D.em; U.rExp.value = m.exposure || 1;
  if (!r.mats) {
    r.mats = {
      plain: patch(std({ envMap: env }), 'plain'), oak: patch(std({ envMap: env, map: X.oak }), 'tile', { bump: 0.035 }), pale: patch(std({ envMap: env, map: X.pale }), 'tile', { bump: 0.02 }), plaid: patch(std({ envMap: env, map: X.plaid }), 'tile', { bump: 0.09 }),
      rug: patch(std({ envMap: env, map: X.rug }), 'rug'), art: patch(std({ envMap: env, map: X.art }), 'art'), scan: patch(std({ envMap: env, map: X.scan }), 'scan'), glow: patch(std({ envMap: env }), 'glow'), floor: patch(std({ envMap: env }), 'floor'),
      plane: patch(std({ envMap: env, map: X.scan, roughness: 0.4 }), 'dyn', { keep: true }),
    };
    r.mats.plain.side = T.FrontSide; r.mats.plain.shadowSide = r.mats.scan.shadowSide = r.mats.oak.shadowSide = T.FrontSide;
  }
  const room = new T.Group(); room.name = 'room'; g.add(room);
  D.chunks.forEach(({ g: geo, c }) => {
    const me = new T.Mesh(geo.clone(), r.mats[c.m]); me.scale.setScalar(D.q); me.position.y = 38; me.castShadow = !!c.s; me.receiveShadow = true; me.updateMatrix(); me.matrixAutoUpdate = false; me.geometry.boundingSphere = geo.boundingSphere; room.add(me);
  });
  const fg = new T.PlaneGeometry(100, 88); fg.rotateX(-Math.PI / 2); const fl = new T.Mesh(fg, r.mats.floor); fl.receiveShadow = true; room.add(fl);
  if (!r.heli) r.heli = [['rPlG', '#8fb07a'], ['rPlT', '#c9b184']].map(([ao, color]) => ({ mat: patch(std({ envMap: env, vertexColors: true }), 'dyn', { ao }), glass: patch(std({ envMap: env, color, roughness: 0.06, transparent: true, opacity: 0.20, depthWrite: false, side: T.DoubleSide }), 'dyn', { keep: true }) }));   // green, tan
  if (W.onRoom) W.onRoom(m, g, r.heli, { std, patch, env, U, light(v) { U.rExp.value = (m.exposure || 1) * v; } });
  outside(room, X); if (hq) { shafts(room, anim); dust(room, anim); }
  anim.push(t => { U.rT.value = t; });
}
/* what you see through the windows: a bright, blurred garden */
function outside(room, X) {
  const mt = new T.ShaderMaterial({ uniforms: { rDT: U.rDT, rExp: U.rExp }, vertexShader: 'varying vec3 p; void main(){ p=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }',
    fragmentShader: `uniform sampler2D rDT; uniform float rExp; varying vec3 p;
    void main(){ float u=p.x+p.z*1.0; float n=texture2D(rDT,vec2(u*0.006,p.y*0.008)).g*0.6+texture2D(rDT,vec2(u*0.017+0.3,p.y*0.02)).g*0.4; float e=33.0+n*22.0; float k=smoothstep(e-5.0,e+5.0,p.y);
    vec3 c=mix(vec3(1.0,1.15,0.45)*(0.7+1.3*n),vec3(9.0,8.3,7.0),k); c*=rExp; c=(c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); gl_FragColor=vec4(pow(clamp(c,0.0,1.0),vec3(0.4545)),1.0); }` });
  [[-22, 40, -56, 0], [-62, 40, 0, Math.PI / 2]].forEach(([x, y, z, a]) => { const q = new T.Mesh(new T.PlaneGeometry(110, 90), mt); q.position.set(x, y, z); q.rotation.y = a; room.add(q); });
}
/* light shafts: thin sheets along the sun's path, faded where you look along them */
function shafts(room, anim) {
  const L = U.rSun.value, P = [], N = [], I = [];
  const sheet = (a, b, n) => { const k = P.length / 3; for (const q of [a, b]) { const t = q.y / L.y; P.push(q.x, q.y, q.z, q.x - L.x * t, 0, q.z - L.z * t); } for (let i = 0; i < 4; i++) N.push(n.x, n.y, n.z); I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); };
  for (let i = 0; i < 9; i++) { const x = -33 + i * 2.75; sheet(new V3(x, 28, -43.5), new V3(x, 62, -43.5), new V3().crossVectors(L, new V3(0, 1, 0)).normalize()); const z = -11 + i * 2.75; sheet(new V3(-49.5, 28, z), new V3(-49.5, 62, z), new V3().crossVectors(L, new V3(0, 1, 0)).normalize()); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setIndex(I);
  const mt = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, vertexShader: 'varying vec3 vRW; varying vec3 vN; void main(){ vRW=position; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }',
    fragmentShader: COMMON + `varying vec3 vN; void main(){ vec3 v=cameraPosition-vRW; float d=length(v); float f=abs(dot(v/d,vN)); float g=rGate(vRW); float n=0.75+0.5*texture2D(rDT,vRW.xy*0.02+vec2(rT*0.004,0.0)).g; gl_FragColor=vec4(vec3(1.0,0.78,0.5)*0.018*g*n*smoothstep(0.05,0.6,f)*smoothstep(1.0,8.0,d),1.0); }` });
  const me = new T.Mesh(g, mt); me.frustumCulled = false; me.renderOrder = 5; room.add(me);
}
function dust(room, anim) {
  const n = 420, P = [], S = [], L = U.rSun.value;
  for (let i = 0; i < n; i++) { const w = i % 2, y0 = 28 + Math.random() * 34, u = Math.random() * 24, t = Math.random() * y0 / L.y, a = w ? [-49.5, y0, -12 + u] : [-34 + u, y0, -43.5]; P.push(a[0] - L.x * t, Math.max(0.3, y0 - L.y * t), a[2] - L.z * t); S.push(Math.random()); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('sd', new T.Float32BufferAttribute(S, 1));
  const mt = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: 'attribute float sd; uniform float rT; varying vec3 vRW; varying float k; void main(){ vec3 p=position+vec3(sin(rT*0.13+sd*40.0),sin(rT*0.09+sd*70.0)*0.6,cos(rT*0.11+sd*55.0))*1.4; vRW=p; vec4 q=viewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*q; gl_PointSize=clamp(26.0/max(1.0,-q.z),1.0,5.0); k=0.45+0.55*sin(rT*(0.6+sd)+sd*90.0); }',
    fragmentShader: COMMON + 'varying float k; void main(){ vec2 c=gl_PointCoord-0.5; gl_FragColor=vec4(vec3(1.0,0.85,0.6)*0.55*k*rGate(vRW)*smoothstep(0.5,0.1,length(c)),1.0); }' });
  const me = new T.Points(g, mt); me.frustumCulled = false; me.renderOrder = 6; room.add(me);
}

/* ---------- hooks ---------- */
const ground0 = W.ground; W.ground = m => (m.room ? new T.MeshBasicMaterial({ visible: false }) : ground0(m));   // the room brings its own floor
const bases = []; let baseGeo = null, baseMat = null, baseTan = null, vmGun = null, vmSide = 0, vmArms = null;
W.hooks.end.push((m, g) => {
  while (bases.length) { const b = bases.pop(); if (b.parent) b.parent.remove(b); }
  vmGun = null; if (!m.room) { active = null; bar(null); setPlastic(false); return; }
  const r = active = load(m.room), anim = VB_DEBUG.world.anim; bar(r);
  const go = () => { if (active !== r || VB_DEBUG.world.group !== g) return; if (VB_DEBUG.renderer.getContext().isContextLost()) { setTimeout(go, 300); return; } build(r, m, g, anim); setPlastic(true, r.envTex); };
  if (r.ready) go(); else r.wait.push(go);
});
/* called every frame by the game: where the soldiers stand (soft shadow and mirror image on the floor) */
W.frame = (list, menu) => {
  if (!active || !active.ready || !plastic) return;
  U.rHQ.value = VB_DEBUG.renderer.shadowMap.enabled ? 1 : 0;
  if (menu) list.forEach(q => {
    if (!q.root || q.base) return; if (!baseGeo) { baseGeo = new T.CylinderGeometry(0.5, 0.56, 0.05, 28); baseGeo.scale(1.05, 1, 0.8); baseMat = patch(std({ envMap: active.envTex }), 'dyn', { rough: 0.33 }); baseTan = std({ envMap: active.envTex }); baseTan.userData.tan = true; patch(baseTan, 'dyn', { rough: 0.33 }); }
    q.base = new T.Mesh(baseGeo, baseMat); q.base.position.y = 0.025; q.base.receiveShadow = true; q.root.add(q.base); bases.push(q.base); q.root.children.forEach(c => { if (c !== q.base) c.position.y += 0.04; });
  });
  // the soldiers nearest the camera get a contact shadow and a mirror image; w: 1 green, 2 tan
  const cam = VB_DEBUG.camera.position, near = [];
  for (const q of list) {
    const e = q.model || q; if (!e.root) continue; const side = q.side === 2 ? 2 : 1;
    if (q.tintKey !== side + '|' + e.gunId + '|' + (e.gun ? e.gun.uuid : '')) { q.tintKey = side + '|' + e.gunId + '|' + (e.gun ? e.gun.uuid : ''); tint(e.root, side); if (q.base) q.base.material = side === 2 ? baseTan : baseMat; }
    if (!q.dead && !q.seat && e.root.visible) near.push([e.root.position.distanceToSquared(cam), e.root.position, side]);
  }
  const D = VB_DEBUG, vm = D.vm, mine = !menu && D.me ? (D.me.side === 2 ? 2 : 1) : 0;   // first-person arms and gun
  if (mine && vm && vm.group && (vm.gun !== vmGun || mine !== vmSide || vm.arms !== vmArms)) { vmGun = vm.gun; vmSide = mine; vmArms = vm.arms; tint(vm.group, mine); }
  near.sort((a, b) => a[0] - b[0]); const n = Math.min(near.length, U.rHQ.value ? NF : 4);
  for (let i = 0; i < n; i++) { const p = near[i][1]; U.rFeet.value[i].set(p.x, p.y, p.z, near[i][2]); }
  U.rFN.value = n;
  for (let i = 0; i < 2; i++) { const h = window.VB_HELI && VB_HELI.all[i], s = h && h.s; if (s && h.model && s.wreck <= 0) { U.rHe.value[i].set(s.pos.x, s.pos.y, s.pos.z, 1); U.rHd.value[i].set(-Math.sin(s.yaw), -Math.cos(s.yaw), h.pad.side === 2 ? 1 : 0, 0); } else U.rHe.value[i].set(0, -99, 0, 0); }
};
// fetch the files quietly while people sit in the menu, so a friend who picks this map does not keep the others waiting
addEventListener('load', () => setTimeout(async () => {
  const c = navigator.connection; if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
  for (const m of window.VB_CONTENT ? VB_CONTENT.maps : []) if (m.room && !rooms[m.room]) for (const f of ['room.json', 'floor.jpg', 'oak.jpg', 'pale.jpg', 'rug.jpg', 'plaid.jpg', 'art.jpg', 'scan.jpg', 'detail.jpg', 'env.jpg', ...(m.helis ? ['heli.json'] : []), ...(m.beasts ? ['beasts.json', 'rex.jpg', 'zoo.jpg'] : [])]) { try { await (await fetch(m.room + f)).arrayBuffer(); } catch (e) { return; } }
}, 9000));
})();
