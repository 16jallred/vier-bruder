/* VIER BRÜDER — game engine. Content (maps, weapons, characters, rules) lives in content.js */
(() => {
'use strict';
const $ = id => document.getElementById(id);
if (!window.THREE) { $('bootMsg').textContent = 'Could not load the 3D engine. Check your connection and reload.'; return; }
const C = window.VB_CONTENT, R = C.rules;
const V3 = THREE.Vector3;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const r2 = v => Math.round(v * 100) / 100;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const WEAP = Object.fromEntries(C.weapons.map(w => [w.id, w]));
const CHAR = Object.fromEntries(C.characters.map(c => [c.id, c]));
const MAPS = Object.fromEntries(C.maps.map(m => [m.id, m]));
const CLASS = Object.fromEntries((C.classes || []).map(c => [c.id, c]));
const now = () => performance.now() / 1000;
const IPHONE = /iPhone|iPod/.test(navigator.userAgent);

/* ---------------- settings ---------------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('vb.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('vb.' + k, JSON.stringify(v)); } catch (e) {} },
};
// a bot level from the menu or from another phone (an older version of the game sends none: level 4)
function botLevel(v) { return clamp(Math.round(+v), 1, C.botLevels.length) || 4; }
const S = {
  name: store.get('name', ''), ch: CHAR[store.get('ch', '')] ? store.get('ch') : 'blitz', tm: store.get('tm', 'A') === 'B' ? 'B' : 'A',
  sens: store.get('sens', 1), padSens: store.get('padSens', 1), invert: store.get('invert', false),
  tp: store.get('tp', false), hq: store.get('hq', true), mode: ['team', 'ctf'].includes(store.get('mode', 'ffa')) ? store.get('mode') : 'ffa', map: MAPS[store.get('map', '')] ? store.get('map') : C.maps[0].id,
  cls: store.get('cls', {}) || {}, vr: store.get('vr', 'near') === 'all' ? 'all' : 'near',
  vol: clamp(+store.get('vol', 1), 0, 1.5) || 0, mus: clamp(+store.get('mus', 0.7), 0, 1) || 0,
  bf: clamp(Math.round(+store.get('bf', 3)), 0, 3) || 0, be: clamp(Math.round(+store.get('be', 4)), 0, 4) || 0,   // Team Deathmatch: friendly and enemy bots
  bl: botLevel(store.get('bl', 4)),   // how good the bots are, 1 to 5
};
/* Capture The Flag (ctf.js) is team play with flags: match.def.mode is 'team' and match.def.ctf the captures needed to win.
   Only maps that say where the flags stand can be played that way */
const CTF = window.VB_CTF || null, flagMaps = CTF ? C.maps.filter(CTF.on) : [], hasFlags = id => flagMaps.some(m => m.id === id);
if (S.mode === 'ctf' && !hasFlags(S.map)) S.mode = 'team';
const modeName = d => d.ctf ? 'Capture The Flag' : d.mode === 'team' ? 'Team Deathmatch' : 'free for all';
// the weapon class a soldier plays with: the player's pick for that soldier, else the soldier's own class
const clsOf = (ch, pick) => CLASS[pick] || CLASS[S.cls && S.cls[ch]] || CLASS[CHAR[ch] && CHAR[ch].cls] || null;
const save = k => store.set(k, S[k]);
/* teams are stored as 'A' and 'B' (soldiers, presence, the maps' teamSpawns) and shown as Team 1 and Team 2 */
const TEAM_MAX = R.teamSize || 4, SQUAD = R.squadSize || 4;
const foeOf = t => t === 'B' ? 'A' : 'B', teamName = t => t === 'B' ? 'Team 2' : 'Team 1';

/* ---------------- renderer ---------------- */
const canvas = $('game');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: store.get('hq', true) !== false, powerPreference: 'high-performance' }); }
catch (e) { $('bootMsg').textContent = 'This device could not start 3D graphics (WebGL).'; return; }
/* three.js r128 keeps one set of shader values per material, the one made with the last shader it built. A soldier who came back to
   Black Tide or the Toy Room from another map got that map's shader again, but with the other map's values: it then took its light
   from whatever picture was in that slot, his own bump map, and he turned purple. So every shader of a material keeps its own values. */
THREE.Material.prototype.onBuild = function (sh, rn) {   // three calls this for every shader a material gets, just before it stores it
  const own = rn.properties.get(this), p = own.programs;
  if (!p.vals) {
    const { get, set } = p; p.vals = new Map();
    p.get = k => { const g = get.call(p, k); if (g) own.uniforms = p.vals.get(k); return g; };
    p.set = (k, g) => { p.vals.set(k, p.made); return set.call(p, k, g); };
  }
  p.made = sh.uniforms;
};
/* Sharpness: how many dots are drawn per point of the screen. High quality starts at 1.5 and then follows the phone: up to 2
   while pictures keep coming on time, down to 1 when they don't. A step that didn't help (or cost too much) is taken back for good. */
const Sharp = {
  r: 1, max: 2, min: 1, dt: [], good: 0, slow: 0, was: 0, last: 0,
  start(hq) { this.max = Math.min(window.devicePixelRatio || 1, hq ? 2 : 1); this.min = Math.min(1, this.max); this.dt.length = this.good = this.slow = this.was = 0; this.set(Math.min(this.max, hq ? 1.5 : 1)); },
  set(r) { this.r = r; renderer.setPixelRatio(r); },
  frame(now) {   // called for every picture of a running match
    const d = now - this.last; this.last = now; if (d <= 0 || d > 120) { this.dt.length = 0; return; }
    if (this.dt.push(d) < 100) return;
    const m = this.dt.sort((a, b) => a - b)[60]; this.dt.length = 0;
    if (this.was) {   // the first look after a step
      const w = this.was; this.was = 0;
      if (w > 0 && m > 19.5) { this.max = this.r - 0.25; this.set(this.max); return; }              // sharper was too slow
      if (w < 0 && m > -w * 0.93) { this.min = this.r + 0.25; this.set(this.min); this.half(m); return; }         // less sharp did not make it faster: something else holds it
    }
    this.good = m < 17.6 ? this.good + 1 : 0; this.slow = m > 23 ? this.slow + 1 : 0;
    if (this.good >= 3 && this.r + 0.25 <= this.max) { this.good = 0; this.was = 1; this.set(this.r + 0.25); }
    else if (this.slow >= 2 && this.r - 0.25 >= this.min) { this.slow = 0; this.was = -m; this.set(this.r - 0.25); }
    else if (this.slow === 2) this.half(m);
  },
  // an iPhone in Low Power Mode draws exactly every second picture, whatever the game does
  half(m) { if (IPHONE && !this.told && m > 32 && m < 35) { this.told = true; toast('Low Power Mode on? Game runs at half speed'); toastT = 4.5; } },
};
window.VB_RATIO = () => Sharp.r;
Sharp.start(store.get('hq', true) !== false);
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 500);
camera.rotation.order = 'YXZ';
scene.add(camera);
let menuOffset = false;
/* The size of the picture is the size of its box on the page, and that box is pinned to the visible part of the window like the crosshair.
   Safari on an iPhone keeps its address bar during play: the picture used to be as tall as the screen without that bar, so its middle,
   where the bullets go, lay below the crosshair. */
const view = { w: window.innerWidth, h: window.innerHeight, stale: false };
function resize() {
  const w = view.w = canvas.clientWidth || window.innerWidth, h = view.h = canvas.clientHeight || window.innerHeight; view.stale = false;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  if (menuOffset && w > 700) camera.setViewOffset(w, h, -w * 0.2, 0, w, h); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  checkRotate();
}
window.addEventListener('resize', resize);
if (window.ResizeObserver) new ResizeObserver(() => { if (canvas.clientWidth !== view.w || canvas.clientHeight !== view.h) view.stale = true; }).observe(canvas);   // bars that come and go, a late turn of the phone: the next picture fits again

/* ---------------- textures & materials ---------------- */
function noiseCanvas(size, base, n, lo, hi) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, size, size);
  for (let i = 0; i < n; i++) { const v = (lo + Math.random() * (hi - lo)) | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 3, 1 + Math.random() * 3); }
  g.strokeStyle = 'rgba(90,90,90,.35)';
  for (let i = 0; i < 4; i++) { g.beginPath(); let x = Math.random() * size, y = Math.random() * size; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += rnd(-12, 12); y += rnd(-12, 12); g.lineTo(x, y); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const gritTex = noiseCanvas(128, '#f2f2f2', 2200, 185, 255);
const HQ = () => S.hq !== false;
function surfTex(kind) {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  const speck = (n, lo, hi, sz = 2) => { for (let i = 0; i < n; i++) { const v = (lo + Math.random() * (hi - lo)) | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(Math.random() * N, Math.random() * N, 1 + Math.random() * sz, 1 + Math.random() * sz); } };
  g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, N, N);
  if (kind === 'brick') {
    for (let r = 0; r < 16; r++) for (let k = -1; k < 5; k++) { const v = 200 + Math.random() * 55 | 0; g.fillStyle = `rgb(${v},${v - 8},${v - 12})`; g.fillRect(k * 64 + (r % 2) * 32 + 2, r * 16 + 2, 60, 12); }
    g.fillStyle = 'rgba(120,120,120,.6)'; for (let r = 0; r < 16; r++) g.fillRect(0, r * 16, N, 2);
    speck(1500, 120, 255);
  } else if (kind === 'wood') {
    for (let x = 0; x < N; x += 32) { const v = 190 + Math.random() * 60 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 31, N); g.fillStyle = 'rgba(60,60,60,.5)'; g.fillRect(x + 31, 0, 1, N); for (let i = 0; i < 14; i++) { g.strokeStyle = 'rgba(90,90,90,.25)'; g.beginPath(); const xx = x + Math.random() * 30; g.moveTo(xx, 0); g.bezierCurveTo(xx + 6, N / 3, xx - 6, N * 2 / 3, xx + 2, N); g.stroke(); } }
    g.fillStyle = 'rgba(40,40,40,.7)'; [40, 216].forEach(y => { for (let x = 6; x < N; x += 32) g.fillRect(x, y, 3, 3); });
  } else if (kind === 'container') {
    for (let x = 0; x < N; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, '#9a9a9a'); gr.addColorStop(0.3, '#f4f4f4'); gr.addColorStop(0.7, '#d0d0d0'); gr.addColorStop(1, '#8a8a8a'); g.fillStyle = gr; g.fillRect(x, 0, 16, N); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(110,60,30,${Math.random() * 0.35})`; g.beginPath(); g.ellipse(Math.random() * N, Math.random() * N, 2 + Math.random() * 10, 2 + Math.random() * 18, 0, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(50,50,50,.6)'; g.fillRect(0, 0, N, 4); g.fillRect(0, N - 4, N, 4);
  } else if (kind === 'metal') {
    for (let y = 0; y < N; y++) { const v = 205 + Math.random() * 40 | 0; g.fillStyle = `rgba(${v},${v},${v},.6)`; g.fillRect(0, y, N, 1); }
    g.fillStyle = 'rgba(60,60,60,.7)'; for (let x = 8; x < N; x += 64) for (let y = 8; y < N; y += 64) g.fillRect(x, y, 4, 4);
    g.fillRect(0, 126, N, 3);
  } else if (kind === 'sandbag') {
    for (let r = 0; r < 8; r++) for (let k = -1; k < 4; k++) { const x = k * 80 + (r % 2) * 40, y = r * 32; const gr = g.createRadialGradient(x + 40, y + 14, 4, x + 40, y + 16, 44); gr.addColorStop(0, '#fafafa'); gr.addColorStop(1, '#9c9c9c'); g.fillStyle = gr; g.beginPath(); g.ellipse(x + 40, y + 16, 39, 15, 0, 0, 7); g.fill(); }
    speck(2500, 150, 255, 1);
  } else if (kind === 'snow') { speck(1500, 215, 255, 3); }
  else { // concrete
    speck(5000, 150, 255, 3);
    for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(80,80,80,${Math.random() * 0.12})`; g.beginPath(); g.ellipse(Math.random() * N, Math.random() * N, 10 + Math.random() * 40, 6 + Math.random() * 30, Math.random() * 3, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(60,60,60,.45)'; g.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) { g.beginPath(); let x = Math.random() * N, y = Math.random() * N; g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (Math.random() - 0.5) * 30; y += (Math.random() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = 'rgba(70,70,70,.18)'; g.fillRect(0, N - 30, N, 30);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
const surfCache = {};
const surf = k => surfCache[k] || (surfCache[k] = surfTex(k));
const matCache = {};
function mat(color, tex = gritTex) {
  const k = color + (tex ? tex.uuid : '');
  return matCache[k] || (matCache[k] = new THREE.MeshLambertMaterial({ color, map: tex }));
}
function wmat(color) {
  const kind = (world.map && world.map.mats && world.map.mats[color]) || 'concrete';
  const k = 'w' + color + kind;
  return matCache[k] || (matCache[k] = new THREE.MeshStandardMaterial({ color, map: surf(kind), roughness: kind === 'container' || kind === 'metal' ? 0.6 : 0.92, metalness: kind === 'container' || kind === 'metal' ? 0.25 : 0 }));
}
const flat = c => mat(c, null);
const camoCache = {};
function camoMat(cols) {
  const k = cols.join();
  if (camoCache[k]) return camoCache[k];
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.fillStyle = cols[0]; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 26; i++) { g.fillStyle = cols[1 + (i % 2)]; g.beginPath(); g.ellipse(Math.random() * 64, Math.random() * 64, rnd(3, 9), rnd(2, 6), Math.random() * 3, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter;
  return (camoCache[k] = new THREE.MeshLambertMaterial({ map: t }));
}
function skyTexture(cols) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, cols[0]); gr.addColorStop(0.55, cols[1]); gr.addColorStop(1, cols[2]);
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  return new THREE.CanvasTexture(c);
}
function boxGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
  const s = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * s[f][0] / 2, uv.getY(k) * s[f][1] / 2); }
  return g;
}
const glowMat = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });

/* ---------------- world / map ---------------- */
const HELI = window.VB_HELI || null;   // the flyable helicopters (heli.js), only on maps that have them
const BEASTS = window.VB_BEASTS || null;   // the toy animals that come alive (beasts.js), only on maps that have them
const world = { map: null, group: null, boxes: [], anim: [], water: [], terr: null };
/* a collider: an upright box {x, z, w, d, h, y}, optionally turned by a degrees (from +x toward +z).
   see: bullets and sight pass through it (chain-link fences, nets, the pool's water) but players can't. */
function addCol(b) {
  const y = b.y || 0, hx = b.w / 2, hz = b.d / 2, a = (b.a || 0) * Math.PI / 180;
  let r;
  if (!a) r = { mn: [b.x - hx, y, b.z - hz], mx: [b.x + hx, y + b.h, b.z + hz] };
  else {
    const c = Math.cos(a), s = Math.sin(a), ex = Math.abs(c) * hx + Math.abs(s) * hz, ez = Math.abs(s) * hx + Math.abs(c) * hz;
    r = { mn: [b.x - ex, y, b.z - ez], mx: [b.x + ex, y + b.h, b.z + ez], o: { x: b.x, z: b.z, c, s, hx, hz } };
  }
  if (b.see) r.see = true;
  if (b.beast) r.beast = b.beast;   // goes away while that toy is alive (beasts.js)
  world.boxes.push(r); return r;
}
/* terrain (maps with hills and cliffs, e.g. maps/frost.js): a grid of ground heights H every s metres from x0, z0, and
   out > 0 where there is no ground at all (past the cliff edge). Maps without one are flat at height 0. */
const VOID = -999, FALL_Y = -26;   // lower than FALL_Y = fell off the mountain
function groundY(x, z) {
  const t = world.terr; if (!t) return 0;
  const fx = (x - t.x0) / t.s, fz = (z - t.z0) / t.s, i = Math.floor(fx), j = Math.floor(fz);
  if (!(i >= 0 && j >= 0 && i < t.nx - 1 && j < t.nz - 1)) return VOID;
  const k = j * t.nx + i, n = k + t.nx, u = fx - i, v = fz - j, a = (1 - u) * (1 - v), b = u * (1 - v), c = (1 - u) * v, d = u * v;
  if (t.out[k] * a + t.out[k + 1] * b + t.out[n] * c + t.out[n + 1] * d > 0) return VOID;
  return t.H[k] * a + t.H[k + 1] * b + t.H[n] * c + t.H[n + 1] * d;
}
// what holds someone up at x, z when their feet are at y: the ground or the top of the highest box under them
// maps with very many pieces (m.base): a grid of 3 m squares, each with the pieces up to 1.2 m around it, so nobody checks them all
const SQ = 3; let SQN = 40;   // wide maps bring their own number of squares (m.squares)
function gridOf(w) {
  if (w.grid && w.grid.of === w.boxes && w.grid.n === w.boxes.length) return w.grid;
  const g = { of: w.boxes, n: w.boxes.length, c: Array.from({ length: SQN * SQN }, () => []) }, at = v => clamp(Math.floor(v / SQ) + SQN / 2, 0, SQN - 1);
  for (const b of w.boxes) for (let i = at(b.mn[0] - 1.2); i <= at(b.mx[0] + 1.2); i++) for (let j = at(b.mn[2] - 1.2); j <= at(b.mx[2] + 1.2); j++) g.c[j * SQN + i].push(b);
  return (w.grid = g);
}
function boxesAt(x, z) {
  if (!world.map || !world.map.base) return world.boxes;
  return gridOf(world).c[clamp(Math.floor(z / SQ) + SQN / 2, 0, SQN - 1) * SQN + clamp(Math.floor(x / SQ) + SQN / 2, 0, SQN - 1)];
}
function supportY(x, z, y) {
  let h = groundY(x, z);
  for (const b of boxesAt(x, z)) if (b.mx[1] > h && b.mx[1] <= y + STEP && inFoot(x, z, b, 0.1)) h = b.mx[1];
  return h;
}
function addBox(b, g, visible = true) {
  const kind = b.k || (world.map && world.map.mats && world.map.mats[b.c]) || 'concrete';
  if (b.inv) visible = false;
  if (visible && window.VB_WORLD && VB_WORLD.prop(b, kind, g)) visible = false;   // detailed prop drawn by world.js
  if (visible) {
    const m = new THREE.Mesh(boxGeo(b.w, b.h, b.d), wmat(b.c || '#9a948c'));
    m.position.set(b.x, (b.y || 0) + b.h / 2, b.z); m.rotation.y = -(b.a || 0) * Math.PI / 180; m.castShadow = m.receiveShadow = true; g.add(m);
  }
  addCol(b);
}
/* environment map for reflections (gun metal, lenses): the map's sky, ground and sun, pre-filtered */
function makeEnv(m) {
  const es = new THREE.Scene();
  const sg = new THREE.SphereGeometry(50, 32, 16), pa = sg.attributes.position, cols = [];
  const top = new THREE.Color(m.sky[0]), hor = new THREE.Color(m.sky[1]), low = new THREE.Color(m.sky[2]), gr = new THREE.Color(m.ground).multiplyScalar(0.55);
  for (let i = 0; i < pa.count; i++) {
    const y = pa.getY(i) / 50; let c;
    if (y > 0.25) c = hor.clone().lerp(top, Math.min(1, (y - 0.25) / 0.75));
    else if (y > 0) c = low.clone().lerp(hor, y / 0.25);
    else c = low.clone().lerp(gr, Math.min(1, -y * 6));
    cols.push(c.r, c.g, c.b);
  }
  sg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  es.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const sunC = new THREE.Color(m.sun[0]).multiplyScalar(4);
  const sp = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 8), new THREE.MeshBasicMaterial({ color: sunC }));
  sp.position.copy(new V3(...m.sun[2]).normalize().multiplyScalar(45)); es.add(sp);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(es, 0.03); pm.dispose(); sg.dispose();
  return rt;
}
/* does a photo that went to the graphics chip hold a picture? Draws it tiny and looks (an iPhone now and then gets a black one, without any error) */
function hasPicture(t) {
  const rt = new THREE.WebGLRenderTarget(4, 2), px = new Uint8Array(32), s = new THREE.Scene(), was = renderer.getRenderTarget();
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: t, fog: false, depthTest: false })); q.frustumCulled = false; s.add(q);
  renderer.setRenderTarget(rt); renderer.render(s, new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1)); renderer.readRenderTargetPixels(rt, 0, 0, 4, 2, px); renderer.setRenderTarget(was);
  q.geometry.dispose(); q.material.dispose(); rt.dispose();
  return px.some((v, i) => i % 4 < 3 && v > 6);
}
/* photo sky: shows the gradient until the image arrives, then uses it as background and for reflections */
function loadPhotoSky(m, sk) {
  const g = world.group, show = (t, n) => {
    if (world.map !== m || world.group !== g) { t.dispose(); return; }
    if (renderer.getContext().isContextLost()) { setTimeout(show, 250, t, n); return; }   // nothing can be drawn now: wait
    if (n < 8 && !hasPicture(t)) { t.needsUpdate = true; setTimeout(show, 250, t, n + 1); return; }   // black: send it again
    world.skyTries = n; world.photo = t;
    // the sky is a big inside-out sphere that follows the camera (drawn first, no depth): plain UV lookup, so there are
    // no cube-face seams (three's equirect background showed wedge-shaped seams at the cube corners on some GPUs)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(450, 64, 32), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false }));
    dome.scale.z = -1; dome.renderOrder = -10; dome.frustumCulled = false; dome.userData.fly = true;
    world.group.add(dome); world.skyDome = dome; scene.background = null;
    t.mapping = THREE.EquirectangularReflectionMapping;
    try {
      const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromEquirectangular(t); pm.dispose();
      if (world.envRT) world.envRT.dispose();
      world.envRT = rt;
      if (window.VB_CHARS && VB_CHARS.setEnv) VB_CHARS.setEnv(rt.texture);
      if (window.VB_WORLD) VB_WORLD.setEnv(rt.texture);
    } catch (e) { console.warn('sky env', e); }
  };
  new THREE.TextureLoader().load(sk.src, t => show(t, 0), undefined, () => console.warn('sky image missing', sk.src));
}
canvas.addEventListener('webglcontextlost', () => {   // it comes back within a second or two; if it does not, only a fresh start helps
  let n = 0; const iv = setInterval(() => {
    if (!renderer.getContext().isContextLost()) { clearInterval(iv); return; }
    if (document.visibilityState !== 'visible') { n = 0; return; }
    let again = false; try { again = Date.now() - sessionStorage.getItem('vb.fresh') < 60000; } catch (e) {}
    if (++n === 3) { toast(again ? 'Please close the browser and open the game again' : 'The graphics are coming back…'); toastT = 9; }
    if (n > 10 && !again) { try { sessionStorage.setItem('vb.fresh', Date.now()); } catch (e) {} location.reload(); }
  }, 1000);
});
canvas.addEventListener('webglcontextrestored', function back(ev, n = 0) {
  const pic = world.skyDome && world.skyDome.material.map, g = world.group; if (!world.map || !window.VB_WORLD) return;
  if (pic && pic === world.photo && n < 8 && !hasPicture(pic)) { pic.needsUpdate = true; setTimeout(() => { if (world.group === g) back(null, n + 1); }, 250); return; }   // the sky photo came back black
  const make = () => {
    if (!pic || !pic.image) return makeEnv(world.map);
    const t = new THREE.Texture(pic.image); t.mapping = THREE.EquirectangularReflectionMapping; t.needsUpdate = true;
    const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromEquirectangular(t); pm.dispose(); t.dispose(); return rt;
  };
  if (world.envRT) { VB_WORLD.again(world.envRT, make); return; }
  try { world.envRT = make(); if (window.VB_CHARS && VB_CHARS.setEnv) VB_CHARS.setEnv(world.envRT.texture); VB_WORLD.setEnv(world.envRT.texture); } catch (e) { console.warn('env again', e); }   // this map was built while the graphics were away
});
function buildMap(id) {
  if (world.group) {   // free the old map's shapes and pictures (those still needed go up again by themselves), or an evening of maps fills the phone's memory
    scene.remove(world.group);
    world.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && (MAPS[id] || C.maps[0]) !== world.map) [].concat(o.material).forEach(mm => { for (const k in mm) if (k !== 'envMap' && mm[k] && mm[k].isTexture) mm[k].dispose(); }); });
  }
  if (world.sun && world.sun.shadow.map) { world.sun.shadow.map.dispose(); world.sun.shadow.map = null; }   // free the old map's big pictures, or phones run out of memory
  if (world.skyDome && world.skyDome.material.map) world.skyDome.material.map.dispose();
  if (world.envRT) { world.envRT.dispose(); world.envRT = null; }
  const m = MAPS[id] || C.maps[0];
  world.map = m; SQN = m.squares || 40; world.boxes = []; world.anim = []; world.skyDome = world.photo = null; world.terr = m.terrain ? m.terrain() : null;
  // pools: oriented rectangles with a floor and a water surface (players can wade and swim in them)
  world.water = (m.water || []).map(w => { const a = (w.a || 0) * Math.PI / 180; return { x: w.x, z: w.z, c: Math.cos(a), s: Math.sin(a), hx: w.w / 2, hz: w.d / 2, floor: w.floor, surf: w.surf }; });
  const g = new THREE.Group(); world.group = g;
  if (window.VB_WORLD) VB_WORLD.begin(m, g);
  const photoSky = m.skyPhoto || (window.VB_PHOTO && VB_PHOTO.sky && VB_PHOTO.sky[m.id]);   // Poly Haven sky (maps/photo.js)
  scene.background = skyTexture(m.sky);
  scene.fog = new THREE.Fog(photoSky ? photoSky.fog : m.fog[0], m.fog[1], m.fog[2]);
  if (photoSky) loadPhotoSky(m, photoSky);
  try { world.envRT = makeEnv(m); if (window.VB_CHARS && VB_CHARS.setEnv) VB_CHARS.setEnv(world.envRT.texture); if (window.VB_WORLD) VB_WORLD.setEnv(world.envRT.texture); } catch (e) { console.warn('env map', e); }
  g.add(new THREE.HemisphereLight(m.hemi[0], m.hemi[1], m.hemi[2] * 1.25)); g.add(new THREE.AmbientLight('#ffffff', 0.2));
  const sun = new THREE.DirectionalLight(m.sun[0], m.sun[1] * 1.35); sun.position.set(...m.sun[2]); g.add(sun); g.add(sun.target);
  world.sun = sun; world.sunDir = new V3(...m.sun[2]).normalize();
  sun.castShadow = HQ(); renderer.shadowMap.enabled = HQ();
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 170 }); sun.shadow.camera.updateProjectionMatrix();
  // sun glow and clouds (not affected by fog)
  const glowC = document.createElement('canvas'); glowC.width = glowC.height = 128; const gg = glowC.getContext('2d'); const rg = gg.createRadialGradient(64, 64, 2, 64, 64, 64); rg.addColorStop(0, 'rgba(255,250,235,1)'); rg.addColorStop(0.15, 'rgba(255,230,180,.9)'); rg.addColorStop(1, 'rgba(255,200,140,0)'); gg.fillStyle = rg; gg.fillRect(0, 0, 128, 128);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(glowC), fog: false, depthWrite: false, blending: THREE.AdditiveBlending, color: m.sun[0] }));
  glow.position.copy(world.sunDir).multiplyScalar(380); glow.scale.set(120, 120, 1); if (!photoSky && !m.day && !m.town) g.add(glow);
  const cloudC = document.createElement('canvas'); cloudC.width = 256; cloudC.height = 128; const cg = cloudC.getContext('2d');
  for (let i = 0; i < 22; i++) { const x = 40 + Math.random() * 176, y = 50 + Math.random() * 40, r = 18 + Math.random() * 30; const gr = cg.createRadialGradient(x, y, 1, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); cg.fillStyle = gr; cg.fillRect(0, 0, 256, 128); }
  const cloudT = new THREE.CanvasTexture(cloudC);
  for (let i = 0; i < (photoSky || m.day || m.town ? 0 : 10); i++) { const a = Math.random() * Math.PI * 2, r = 220 + Math.random() * 120; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudT, fog: false, depthWrite: false, transparent: true, opacity: 0.55, color: m.cloud || m.sky[1] })); sp.position.set(Math.cos(a) * r, 60 + Math.random() * 60, Math.sin(a) * r); sp.scale.set(180, 90, 1); g.add(sp); }
  const gt = noiseCanvas(128, '#ededed', 3000, 170, 255); gt.repeat.set(120, 120);
  const ground = new THREE.Mesh(groundGeo(m.holes), window.VB_WORLD ? VB_WORLD.ground(m) : new THREE.MeshLambertMaterial({ color: m.ground, map: gt }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; if (!world.terr) g.add(ground);   // maps with terrain draw their own
  // boundary walls (visible low wall + tall invisible blocker); a map can give its own rectangle and wall height
  const [bx0, bz0, bx1, bz1] = m.bounds || [-m.size, -m.size, m.size, m.size], wh = m.wallH != null ? m.wallH : 3;
  const bcx = (bx0 + bx1) / 2, bcz = (bz0 + bz1) / 2, bw = bx1 - bx0, bdp = bz1 - bz0;
  if (!world.terr) [[bcx, bz0 - 0.5, bw + 2, 1], [bcx, bz1 + 0.5, bw + 2, 1], [bx0 - 0.5, bcz, 1, bdp + 2], [bx1 + 0.5, bcz, 1, bdp + 2]].forEach(([x, z, w, d]) => {
    if (wh > 0) addBox({ x, z, w, d, h: wh, c: m.wall, y: 0, k: m.wallKind }, g);
    addBox({ x, z, w, d, h: 60, c: m.wall, y: wh }, g, false);
  });
  m.boxes.forEach(b => addBox(b, g));
  (m.decor || []).forEach(d => addDecor(d, g));
  if (window.VB_WORLD) VB_WORLD.end(m, g, world);
  scene.add(g);
}
// the ground: a 500 m square, with holes where the map has pools (outlines in x, z)
function groundGeo(holes) {
  if (!holes || !holes.length) return new THREE.PlaneGeometry(500, 500);
  const V2 = THREE.Vector2, sh = new THREE.Shape([new V2(-250, -250), new V2(250, -250), new V2(250, 250), new V2(-250, 250)]);
  holes.forEach(pl => sh.holes.push(new THREE.Path(pl.map(([x, z]) => new V2(x, -z)))));
  const g = new THREE.ShapeGeometry(sh), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 500 + 0.5, p.getY(i) / 500 + 0.5);
  return g;
}
function addDecor(d, g) {
  if (window.VB_WORLD && VB_WORLD.decor(d, g, world.anim, addCol)) {
    if (d.t === 'tree') { const s = d.s || 1, y = d.y || 0; world.boxes.push({ mn: [d.x - 0.3 * s, y, d.z - 0.3 * s], mx: [d.x + 0.3 * s, y + 5.5 * s, d.z + 0.3 * s] }); }
    return;
  }
  if (d.t === 'fire') {
    const f = new THREE.Group(); f.position.set(d.x, 1.1, d.z);
    const cols = ['#ff5a10', '#ff9a20', '#ffd060'];
    cols.forEach((c, i) => { const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5 - i * 0.12, 1.4 - i * 0.3, 6), glowMat(c)); cone.position.y = 0.6 - i * 0.1; f.add(cone); });
    f.scale.setScalar(d.s || 1); g.add(f);
    world.anim.push(t => { f.children.forEach((c, i) => { c.scale.set(1, 0.8 + 0.35 * Math.sin(t * (9 + i * 3) + i), 1); c.rotation.y = t * (1 + i); }); });
  } else if (d.t === 'heli') {
    const h = new THREE.Group(); const body = flat('#3c4034');
    const add = (w, hh, dd, x, y, z, m = body) => { const me = new THREE.Mesh(new THREE.BoxGeometry(w, hh, dd), m); me.position.set(x, y, z); h.add(me); return me; };
    add(2.2, 1.8, 5, 0, 0, 0); add(0.5, 0.5, 5, 0, 0.3, 4.5); add(0.2, 1.4, 1, 0, 0.9, 6.8); add(1.6, 0.8, 1.2, 0, -0.2, -2.8, flat('#202420'));
    const rotor = add(11, 0.08, 0.4, 0, 1.2, 0, flat('#151515')); const rotor2 = add(0.4, 0.08, 11, 0, 1.2, 0, flat('#151515'));
    h.userData.fly = true; g.add(h); let a = Math.random() * 6;
    world.anim.push((t, dt) => { a += d.speed * dt; h.position.set(Math.cos(a) * d.r, d.h + Math.sin(t * 0.7) * 1.2, Math.sin(a) * d.r); h.rotation.y = -a + (d.speed > 0 ? Math.PI : 0); h.rotation.z = 0.12 * Math.sign(d.speed); rotor.rotation.y = rotor2.rotation.y = t * 25; });
  } else if (d.t === 'tower') {
    const c = d.c || '#4b4540';
    const t = new THREE.Mesh(boxGeo(12, d.h, 12), mat(c)); t.position.set(d.x, d.h / 2, d.z); g.add(t);
    const top = new THREE.Mesh(boxGeo(6, 5, 7), mat(c)); top.position.set(d.x + 3, d.h + 2.5, d.z - 2); g.add(top);
  } else if (d.t === 'tree') {
    const s = d.s || 1, tr = new THREE.Group(); tr.position.set(d.x, 0, d.z); tr.scale.setScalar(s);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 2, 6), flat('#4a3626')); trunk.position.y = 1; tr.add(trunk);
    [[1.8, 2.2, 2.2], [1.4, 1.9, 3.4], [0.9, 1.6, 4.5]].forEach(([r, h, y]) => { const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), flat('#25412f')); c.position.y = y; tr.add(c); const sn = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, h * 0.4, 7), flat('#f3f7fa')); sn.position.y = y + h * 0.32; tr.add(sn); });
    g.add(tr);
    world.boxes.push({ mn: [d.x - 0.3 * s, 0, d.z - 0.3 * s], mx: [d.x + 0.3 * s, 5.5 * s, d.z + 0.3 * s] });
  } else if (d.t === 'radar') {
    const r = new THREE.Group(); r.position.set(d.x, d.y || 0, d.z);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 6), flat('#555')); post.position.y = 1.1; r.add(post);
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.4, 0.4, 10), flat('#c9ccd0')); dish.position.y = 2.4; dish.rotation.x = 1.1; r.add(dish);
    g.add(r); world.anim.push(t => { r.rotation.y = t * 0.6; });
  }
}

/* ---------------- collision & rays ---------------- */
const RAD = 0.38, HGT = 1.8, STEP = 0.5;
/* stances: 0 standing, 1 crouched, 2 lying down (prone). Collision height, speed, aim and recoil per stance */
const STANCE_H = [HGT, 1.24, 0.62], STANCE_SPD = [1, 0.55, 0.28], STANCE_SPREAD = [1, 0.72, 0.5], STANCE_KICK = [1, 0.78, 0.55];
const colH = e => STANCE_H[e.stance || 0];
// smoothed between stances: eye level and how tall someone is right now
function stanceLerp(e, a, b, c) { const f = e.stF || 0; return f <= 1 ? a + (b - a) * f : b + (c - b) * (f - 1); }
const eyeOf = e => stanceLerp(e, e.eyeH || 1.6, (e.eyeH || 1.6) * 0.63, 0.42);
const tallOf = e => stanceLerp(e, e.h || 1.82, (e.h || 1.82) * 0.71, 0.6);
// is a circle-ish footprint (half size r) at x, z over the box? turned boxes are tested in their own frame
function inFoot(x, z, b, r) {
  if (!b.o) return x + r > b.mn[0] && x - r < b.mx[0] && z + r > b.mn[2] && z - r < b.mx[2];
  const o = b.o, dx = x - o.x, dz = z - o.z;
  return Math.abs(dx * o.c + dz * o.s) < o.hx + r && Math.abs(-dx * o.s + dz * o.c) < o.hz + r;
}
function overlap(e, b) {
  return e.pos.y + colH(e) > b.mn[1] && e.pos.y < b.mx[1] - 0.001 && inFoot(e.pos.x, e.pos.z, b, RAD);
}
// push a point out of a turned box, out of the side it came from (x0, z0 = where it was before this move)
function pushOut(p, o, r, x0, z0) {
  let dx = p.x - o.x, dz = p.z - o.z, lx = dx * o.c + dz * o.s, lz = -dx * o.s + dz * o.c;
  const qx = x0 - o.x, qz = z0 - o.z, px = qx * o.c + qz * o.s, pz = -qx * o.s + qz * o.c;
  const ex = o.hx + r, ez = o.hz + r;
  if (Math.abs(px) >= ex - 0.002 && !(Math.abs(pz) >= ez - 0.002 && ez - Math.abs(lz) < ex - Math.abs(lx))) lx = Math.sign(px) * (ex + 0.001);
  else if (Math.abs(pz) >= ez - 0.002) lz = Math.sign(pz) * (ez + 0.001);
  else if (ex - Math.abs(lx) < ez - Math.abs(lz)) lx = Math.sign(lx || 1) * (ex + 0.001);
  else lz = Math.sign(lz || 1) * (ez + 0.001);
  p.x = o.x + lx * o.c - lz * o.s; p.z = o.z + lx * o.s + lz * o.c;
}
// the pool (if any) whose water covers x, z
function waterAt(x, z) {
  const ws = world.water; if (!ws || !ws.length) return null;
  for (const w of ws) { const dx = x - w.x, dz = z - w.z; if (Math.abs(dx * w.c + dz * w.s) < w.hx && Math.abs(-dx * w.s + dz * w.c) < w.hz) return w; }
  return null;
}
// how low someone stands in a pool: on its floor, or treading water with the head out where it is deep
const waterBase = (w, e) => Math.max(w.floor, w.surf - ((e.h || 1.82) - 0.42));
// out of the water over a low quay: only where a wall one can climb stands in the way
function stepOut(e) { for (const b of boxesAt(e.pos.x, e.pos.z)) if (overlap(e, b) && b.mx[1] - e.pos.y <= 1.8 && !blockedAt(e, b.mx[1])) return true; return false; }
function moveAxis(e, ax, d) {
  if (!d) return;
  const i = ax === 'x' ? 0 : 2, x0 = e.pos.x, z0 = e.pos.z;
  e.pos[ax] += d;
  const banks = world.map && world.map.banks;   // natural water: one walks on its bottom and up its banks
  if (world.terr && (banks || !waterAt(e.pos.x, e.pos.z))) {   // slopes up to about 60 degrees can be walked, steeper ground is a wall
    const s = Math.sign(d) * RAD, up = groundY(e.pos.x, e.pos.z) - e.pos.y, ahead = groundY(e.pos.x + (i ? 0 : s), e.pos.z + (i ? s : 0)) - e.pos.y;
    if (up > STEP || ahead > (e.inWater ? 0.95 : 0.68)) { if (!e.inWater || up > STEP || !stepOut(e)) { e.pos.x = x0; e.pos.z = z0; return; } }
    if (up > 0) e.pos.y += up;
  }
  for (const b of boxesAt(e.pos.x, e.pos.z)) {
    if (!overlap(e, b)) continue;
    const rise = b.mx[1] - e.pos.y;
    if (rise > 0 && rise <= (e.inWater ? 1.8 : STEP) && ((rise <= STEP && inFoot(x0, z0, b, RAD) && !((world.terr || world.map.base) && blockedAt(e, b.mx[1]))) || ((e.onGround || e.vel.y <= 0) && !blockedAt(e, b.mx[1])))) { e.pos.y = b.mx[1]; continue; }   // low enough to step on, or already standing over it
    if (b.o) { pushOut(e.pos, b.o, RAD, x0, z0); continue; }
    const lo = b.mn[i] - RAD, hi = b.mx[i] + RAD, from = i ? z0 : x0;
    if (d > 0 ? from <= lo + 0.002 : from >= hi - 0.002) { e.pos[ax] = d > 0 ? lo - 0.001 : hi + 0.001; continue; }
    // already inside before this move (another object pushed them in): leave by the nearest side, never through to the far one
    const xl = b.mn[0] - RAD, xh = b.mx[0] + RAD, zl = b.mn[2] - RAD, zh = b.mx[2] + RAD, px = e.pos.x, pz = e.pos.z;
    const m = Math.min(px - xl, xh - px, pz - zl, zh - pz);
    if (m === px - xl) e.pos.x = xl - 0.001; else if (m === xh - px) e.pos.x = xh + 0.001; else if (m === pz - zl) e.pos.z = zl - 0.001; else e.pos.z = zh + 0.001;
  }
}
// getting up needs room above the head
function roomFor(e, s) {
  const old = e.stance; e.stance = s;
  let ok = true; for (const b of boxesAt(e.pos.x, e.pos.z)) if (overlap(e, b)) { ok = false; break; }
  e.stance = old; return ok;
}
function setStance(e, s) {
  s = clamp(s | 0, 0, 2); const cur = e.stance || 0;
  if (s === cur) return;
  if (s < cur && !roomFor(e, s)) { if (s === 0 && cur === 2 && roomFor(e, 1)) s = 1; else return; }
  e.stance = s;
  if (e === me) sfxStance(s);
}
function blockedAt(e, y) {
  const oy = e.pos.y; e.pos.y = y + 0.001;
  let hit = false; for (const b of boxesAt(e.pos.x, e.pos.z)) if (overlap(e, b)) { hit = true; break; }
  e.pos.y = oy; return hit;
}
function physics(e, wx, wz, speed, jump, dt) {
  const w0 = waterAt(e.pos.x, e.pos.z); e.inWater = !!w0 && e.pos.y < w0.surf - 0.05;
  if (e.inWater) speed *= 0.48;   // wading and swimming
  const k = 1 - Math.exp(-(e.onGround ? 14 : 3) * dt);
  e.vel.x = lerp(e.vel.x, wx * speed, k); e.vel.z = lerp(e.vel.z, wz * speed, k);
  if (jump && e.onGround) { e.vel.y = e.inWater ? 4.4 : 7.4; e.onGround = false; }
  e.vel.y -= (e.inWater ? 11 : 22) * dt; if (e.vel.y < -40) e.vel.y = -40;
  // small steps so a slow frame can't carry anyone through a thin fence
  const nst = Math.min(4, Math.ceil(Math.hypot(e.vel.x, e.vel.z) * dt / 0.22) || 1);
  for (let k = 0; k < nst; k++) { moveAxis(e, 'x', e.vel.x * dt / nst); moveAxis(e, 'z', e.vel.z * dt / nst); }
  if ((!world.terr || world.terr.flat) && world.map) { const m = world.map, B = m.bounds || [-m.size, -m.size, m.size, m.size]; e.pos.x = clamp(e.pos.x, B[0] + RAD, B[2] - RAD); e.pos.z = clamp(e.pos.z, B[1] + RAD, B[3] - RAD); }   // whatever happens, nobody leaves the map
  const py = e.pos.y, was = e.onGround; e.pos.y += e.vel.y * dt; e.onGround = false;
  const wf = waterAt(e.pos.x, e.pos.z), gy = wf && !world.map.banks ? waterBase(wf, e) : groundY(e.pos.x, e.pos.z);
  if (e.pos.y <= gy || (world.terr && was && e.vel.y <= 0 && e.onTerr && py - gy < 0.4)) {   // feet stay on the snow going downhill
    e.pos.y = gy; e.vel.y = 0; e.onGround = e.onTerr = true;
    if (world.terr) {   // too steep to stand on: slide down
      const q = 0.3, gx = groundY(e.pos.x + q, e.pos.z) - groundY(e.pos.x - q, e.pos.z), gz = groundY(e.pos.x, e.pos.z + q) - groundY(e.pos.x, e.pos.z - q), m = Math.hypot(gx, gz);
      if (m > 1.75 * 2 * q && m < 20) { e.onGround = false; e.pos.x -= gx / m * 4 * dt; e.pos.z -= gz / m * 4 * dt; e.pos.y = Math.max(groundY(e.pos.x, e.pos.z), e.pos.y - 6 * dt); }
    }
  } else e.onTerr = false;
  for (const b of boxesAt(e.pos.x, e.pos.z)) {
    if (!inFoot(e.pos.x, e.pos.z, b, RAD)) continue;
    if (e.vel.y <= 0 && py >= b.mx[1] - 0.06 && e.pos.y < b.mx[1]) { e.pos.y = b.mx[1]; e.vel.y = 0; e.onGround = true; e.onTerr = false; }
    else if (e.vel.y > 0 && py + colH(e) <= b.mn[1] + 0.06 && e.pos.y + colH(e) > b.mn[1]) { e.pos.y = b.mn[1] - colH(e) - 0.002; e.vel.y = 0; }
  }
}
function rayBox(o, d, mn, mx, maxT) {
  let t0 = 0, t1 = maxT;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-9) { if (o[a] < mn[a] || o[a] > mx[a]) return -1; continue; }
    let ta = (mn[a] - o[a]) / d[a], tb = (mx[a] - o[a]) / d[a];
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return -1;
  }
  return t0;
}
// ray against one collider; a turned box is tested in its own frame (turning keeps distances)
function rayCol(o, d, b, maxT) {
  if (!b.o) return rayBox(o, d, b.mn, b.mx, maxT);
  if (rayBox(o, d, b.mn, b.mx, maxT) < 0) return -1;
  const q = b.o, dx = o[0] - q.x, dz = o[2] - q.z;
  return rayBox([dx * q.c + dz * q.s, o[1], -dx * q.s + dz * q.c], [d[0] * q.c + d[2] * q.s, d[1], -d[0] * q.s + d[2] * q.c], [-q.hx, b.mn[1], -q.hz], [q.hx, b.mx[1], q.hz], maxT);
}
// first thing a ray hits (bullets and sight pass through see-through colliders unless all is set)
function rayTerr(o, d, maxT) {
  const tr = world.terr; let t = 0;
  if (o[1] > tr.max) { if (d[1] >= 0) return maxT; t = (tr.max - o[1]) / d[1]; }
  const st = 0.32 / Math.max(0.32, Math.hypot(d[0], d[2]));
  for (let a = t; t < maxT; a = t, t += st) {
    const y = o[1] + d[1] * t; if ((d[1] >= 0 && y > tr.max) || y < tr.min) return maxT;
    if (y < groundY(o[0] + d[0] * t, o[2] + d[2] * t)) {
      let b = t; for (let k = 0; k < 7; k++) { const c = (a + b) / 2; if (o[1] + d[1] * c < groundY(o[0] + d[0] * c, o[2] + d[2] * c)) b = c; else a = c; }
      return Math.min(b, maxT);
    }
  }
  return maxT;
}
function rayWorld(o, d, maxT, all) {
  let t = maxT;
  if (world.terr) {
    t = rayTerr(o, d, maxT);
    if (t < maxT && world.water.length && !world.map.banks) { const w = waterAt(o[0] + d[0] * t, o[2] + d[2] * t); if (w) t = d[1] < 0 ? Math.min(maxT, (w.floor - o[1]) / d[1]) : maxT; }   // into the pool, down to its floor
  }
  else if (d[1] < 0) {
    let tg = -o[1] / d[1];
    const w = tg < t && world.water.length ? waterAt(o[0] + d[0] * tg, o[2] + d[2] * tg) : null;
    if (w) tg = (w.floor - o[1]) / d[1];
    if (tg < t) t = tg;
  }
  if (world.map && world.map.base) return rayGrid(o, d, t, all);
  for (const b of world.boxes) { if (b.see && !all) continue; const h = rayCol(o, d, b, t); if (h >= 0 && h < t) t = h; }
  return t;
}
// the same, square by square along the way
function rayGrid(o, d, t, all) {
  const g = gridOf(world), x0 = o[0] / SQ + SQN / 2, z0 = o[2] / SQ + SQN / 2, dx = d[0] / SQ, dz = d[2] / SQ;
  let i = Math.floor(x0), j = Math.floor(z0); const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
  let ti = dx ? ((dx > 0 ? i + 1 : i) - x0) / dx : 1e9, tj = dz ? ((dz > 0 ? j + 1 : j) - z0) / dz : 1e9; const di = dx ? Math.abs(1 / dx) : 1e9, dj = dz ? Math.abs(1 / dz) : 1e9;
  for (let k = 0; k < 2 * SQN + 10; k++) {
    if (i >= 0 && i < SQN && j >= 0 && j < SQN) for (const b of g.c[j * SQN + i]) { if (b.see && !all) continue; const h = rayCol(o, d, b, t); if (h >= 0 && h < t) t = h; }
    const out = Math.min(ti, tj); if (t <= out) break;
    if (ti < tj) { i += si; ti += di; } else { j += sj; tj += dj; }
  }
  return t;
}
function rayEnts(o, d, maxT, skip, tMin = 0) {
  let best = null, bt = maxT;
  for (const e of ents) {
    if (e === skip || e.dead || (skip && skip.seat && e.seat && skip.heli === e.heli)) continue;   // the two in one helicopter can't hit each other
    const p = e.pos;
    if ((e.stF || 0) > 1.5) {
      // lying down: test in the body's own frame (local -z is where they face)
      const c = Math.cos(e.yaw), s = Math.sin(e.yaw), dx = o[0] - p.x, dz = o[2] - p.z;
      const lo = [dx * c - dz * s, o[1] - p.y, dx * s + dz * c], ld = [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c];
      const hb = rayBox(lo, ld, [-0.17, 0, -1.02], [0.17, 0.42, -0.64], bt);
      if (hb >= tMin && hb < bt) { bt = hb; best = { ent: e, t: hb, head: true }; }
      const bb = rayBox(lo, ld, [-0.32, 0, -0.66], [0.32, 0.44, 0.95], bt);
      if (bb >= tMin && bb < bt) { bt = bb; best = { ent: e, t: bb, head: false }; }
      continue;
    }
    const hy = p.y + tallOf(e) - 0.4;
    const hb = rayBox(o, d, [p.x - 0.2, hy, p.z - 0.2], [p.x + 0.2, hy + 0.43, p.z + 0.2], bt);
    if (hb >= tMin && hb < bt) { bt = hb; best = { ent: e, t: hb, head: true }; }
    const bb = rayBox(o, d, [p.x - 0.34, p.y, p.z - 0.34], [p.x + 0.34, hy, p.z + 0.34], bt);
    if (bb >= tMin && bb < bt) { bt = bb; best = { ent: e, t: bb, head: false }; }
  }
  return best;
}
function los(a, b) {
  const o = [a.pos.x, a.pos.y + eyeOf(a), a.pos.z], dx = b.pos.x - a.pos.x, dy = b.pos.y + tallOf(b) * 0.72 - o[1], dz = b.pos.z - a.pos.z;
  const L = Math.hypot(dx, dy, dz) || 1;
  return rayWorld(o, [dx / L, dy / L, dz / L], L) >= L - 0.05;
}

/* ---------------- models ---------------- */
function B(w, h, d, m, x, y, z, parent) { const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); me.position.set(x, y, z); parent.add(me); return me; }
const gunMats = {};
function gm(k) {
  if (gunMats[k]) return gunMats[k];
  const d = { metal: ['#2b2b2b', 0.7, 0.38], poly: ['#1e1e1d', 0.1, 0.7], tan: ['#8b7a5a', 0.05, 0.8], olive: ['#55553a', 0.1, 0.75], lens: ['#22334a', 0.9, 0.08], steel: ['#5b5d60', 0.85, 0.3] }[k];
  return (gunMats[k] = new THREE.MeshStandardMaterial({ color: d[0], metalness: d[1], roughness: d[2] }));
}
function Cy(r, len, m, x, y, z, parent, r2) { const me = new THREE.Mesh(new THREE.CylinderGeometry(r, r2 == null ? r : r2, len, 12), m); me.rotation.x = Math.PI / 2; me.position.set(x, y, z); parent.add(me); return me; }
function makeGun(model) {
  if (window.VB_CHARS && window.VB_CHARS.ok && VB_CHARS.gun) { const rg = VB_CHARS.gun(model); if (rg) return rg; }
  const g = new THREE.Group(); const mz = []; const grips = { r: new V3(0, -0.09, 0.08), l: new V3(0, -0.06, -0.3) };
  const M = gm('metal'), P = gm('poly'), TN = gm('tan'), OL = gm('olive'), L = gm('lens'), ST = gm('steel');
  const pistol = (x) => {
    B(0.044, 0.05, 0.2, M, x, 0.02, -0.04, g); B(0.04, 0.03, 0.17, P, x, -0.015, -0.03, g);
    const gr = B(0.038, 0.11, 0.055, P, x, -0.075, 0.035, g); gr.rotation.x = 0.25;
    B(0.012, 0.03, 0.05, P, x, -0.04, -0.03, g); Cy(0.008, 0.02, ST, x, 0.025, -0.145, g);
    mz.push(new V3(x, 0.025, -0.16));
  };
  if (model === 'pistol') { pistol(0); grips.r.set(0.005, -0.09, 0.05); grips.l.set(-0.03, -0.1, 0.03); }
  else if (model === 'twin') { pistol(-0.17); pistol(0.17); grips.r.set(0.17, -0.09, 0.05); grips.l.set(-0.17, -0.09, 0.05); }
  else if (model === 'smg') {
    B(0.058, 0.09, 0.32, M, 0, 0, -0.04, g); B(0.04, 0.17, 0.05, P, 0, -0.12, -0.08, g); const gr = B(0.036, 0.1, 0.05, P, 0, -0.08, 0.07, g); gr.rotation.x = 0.3;
    Cy(0.014, 0.12, ST, 0, 0.015, -0.25, g); B(0.02, 0.02, 0.2, M, 0, -0.01, 0.2, g); B(0.03, 0.08, 0.02, P, 0, -0.03, 0.3, g); B(0.03, 0.03, 0.08, M, 0, 0.06, -0.02, g);
    mz.push(new V3(0, 0.015, -0.32)); grips.r.set(0, -0.1, 0.08); grips.l.set(0, -0.08, -0.12);
  } else if (model === 'rifle') {
    B(0.062, 0.1, 0.38, P, 0, 0, -0.02, g); B(0.058, 0.075, 0.3, TN, 0, 0.005, -0.36, g); Cy(0.012, 0.22, ST, 0, 0.01, -0.6, g); Cy(0.018, 0.05, M, 0, 0.01, -0.72, g);
    const mg = B(0.045, 0.2, 0.075, P, 0, -0.14, -0.08, g); mg.rotation.x = 0.28;
    const gr = B(0.04, 0.11, 0.055, P, 0, -0.09, 0.1, g); gr.rotation.x = 0.3;
    B(0.05, 0.1, 0.24, TN, 0, -0.01, 0.3, g); B(0.055, 0.13, 0.03, P, 0, -0.02, 0.43, g); B(0.03, 0.012, 0.6, M, 0, 0.058, -0.18, g);
    Cy(0.027, 0.2, M, 0, 0.1, -0.06, g); Cy(0.034, 0.04, M, 0, 0.1, -0.18, g); Cy(0.031, 0.035, M, 0, 0.1, 0.05, g);
    const ln = new THREE.Mesh(new THREE.CircleGeometry(0.03, 12), L); ln.position.set(0, 0.1, -0.201); ln.rotation.y = Math.PI; g.add(ln);
    B(0.02, 0.03, 0.03, M, 0, 0.075, -0.06, g);
    mz.push(new V3(0, 0.01, -0.75)); grips.r.set(0, -0.11, 0.11); grips.l.set(0, -0.05, -0.34);
  } else if (model === 'sniper') {
    B(0.07, 0.11, 0.62, TN, 0, 0, -0.08, g); Cy(0.015, 0.6, ST, 0, 0.02, -0.68, g); Cy(0.024, 0.08, M, 0, 0.02, -0.99, g);
    B(0.06, 0.15, 0.26, TN, 0, -0.03, 0.34, g); B(0.065, 0.17, 0.03, P, 0, -0.03, 0.48, g); B(0.045, 0.12, 0.07, P, 0, -0.12, -0.03, g);
    const gr = B(0.04, 0.11, 0.055, P, 0, -0.1, 0.13, g); gr.rotation.x = 0.3;
    Cy(0.036, 0.34, M, 0, 0.115, -0.12, g); Cy(0.048, 0.08, M, 0, 0.115, -0.32, g, 0.036); Cy(0.042, 0.06, M, 0, 0.115, 0.08, g);
    const ln = new THREE.Mesh(new THREE.CircleGeometry(0.046, 14), L); ln.position.set(0, 0.115, -0.361); ln.rotation.y = Math.PI; g.add(ln);
    B(0.015, 0.05, 0.015, M, 0, 0.07, -0.2, g); B(0.015, 0.05, 0.015, M, 0, 0.07, -0.02, g); B(0.012, 0.012, 0.25, M, 0.02, -0.05, -0.45, g); B(0.012, 0.012, 0.25, M, -0.02, -0.05, -0.45, g);
    mz.push(new V3(0, 0.02, -1.04)); grips.r.set(0, -0.12, 0.14); grips.l.set(0, -0.06, -0.42);
  } else if (model === 'launcher') {
    Cy(0.072, 1.05, OL, 0, 0.1, -0.12, g); Cy(0.09, 0.08, OL, 0, 0.1, -0.66, g); Cy(0.075, 0.18, M, 0, 0.1, 0.48, g, 0.11);
    Cy(0.078, 0.03, M, 0, 0.1, -0.3, g); Cy(0.078, 0.03, M, 0, 0.1, 0.15, g);
    const gr = B(0.04, 0.12, 0.055, P, 0, -0.02, -0.05, g); gr.rotation.x = 0.25; B(0.035, 0.1, 0.05, P, 0, -0.0, -0.38, g);
    B(0.04, 0.06, 0.12, M, -0.09, 0.16, -0.2, g); const ln = new THREE.Mesh(new THREE.CircleGeometry(0.02, 10), L); ln.position.set(-0.09, 0.16, -0.261); ln.rotation.y = Math.PI; g.add(ln);
    B(0.05, 0.02, 0.2, P, 0, 0.03, 0.05, g);
    mz.push(new V3(0, 0.1, -0.72)); grips.r.set(0, -0.08, -0.04); grips.l.set(0, -0.05, -0.38);
    g.userData.hold = new V3(-0.04, 0.1, 0.05);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.userData.muzzles = mz; g.userData.grips = grips; g.userData.model = model;
  return g;
}
function makeSoldier(chId) {
  if (window.VB_CHARS && window.VB_CHARS.ok) { try { return window.VB_CHARS.make(chId, CHAR[chId]); } catch (e) { console.warn(e); } }
  const L = CHAR[chId].look, camo = camoMat(L.camo);
  const root = new THREE.Group(); root.rotation.order = 'YXZ';
  const body = new THREE.Group(); root.add(body);
  const skin = flat(L.skin), vest = flat(L.vest), dark = flat('#161616'), boot = flat('#1e1a16');
  const legs = [-0.12, 0.12].map(x => { const l = new THREE.Group(); l.position.set(x, 0.92, 0); body.add(l); B(0.2, 0.82, 0.24, camo, 0, -0.41, 0, l); B(0.22, 0.16, 0.32, boot, 0, -0.84, -0.04, l); B(0.18, 0.14, 0.05, dark, 0, -0.45, -0.13, l); return l; });
  B(0.48, 0.6, 0.28, camo, 0, 1.22, 0, body); B(0.54, 0.46, 0.34, vest, 0, 1.24, 0, body); B(0.5, 0.08, 0.31, dark, 0, 0.95, 0, body);
  [-0.16, 0, 0.16].forEach(x => B(0.13, 0.15, 0.07, flat('#2c2b25'), x, 1.12, -0.2, body));
  B(0.36, 0.14, 0.3, camo, -0.27, 1.43, 0, body); B(0.36, 0.14, 0.3, camo, 0.27, 1.43, 0, body);
  const head = new THREE.Group(); head.position.set(0, 1.52, 0); body.add(head);
  B(0.3, 0.1, 0.3, flat(L.bandana), 0, 0.03, 0, head);
  B(0.25, 0.28, 0.26, skin, 0, 0.2, 0, head);
  if (L.hair) { B(0.27, 0.08, 0.28, flat(L.hair), 0, 0.37, 0.01, head); B(0.27, 0.18, 0.05, flat(L.hair), 0, 0.27, 0.13, head); }
  if (L.cap) { const cm = flat(L.cap); B(0.28, 0.1, 0.29, cm, 0, 0.38, 0, head); B(0.25, 0.03, 0.13, cm, 0, 0.34, L.capBack ? 0.19 : -0.19, head); }
  if (L.beard) { const bm = flat(L.beard), s = L.beardSize || 1; B(0.26, 0.08 + 0.08 * s, 0.06, bm, 0, 0.1 - 0.03 * s, -0.13, head); if (s >= 0.9) B(0.27, 0.12, 0.2, bm, 0, 0.12, -0.03, head); }
  if (L.glasses === 'sun') B(0.24, 0.06, 0.03, flat('#090909'), 0, 0.24, -0.135, head);
  else if (L.glasses === 'clear') { B(0.24, 0.065, 0.02, flat('#111'), 0, 0.24, -0.135, head); B(0.08, 0.04, 0.025, flat('#8fa6b2'), -0.06, 0.24, -0.137, head); B(0.08, 0.04, 0.025, flat('#8fa6b2'), 0.06, 0.24, -0.137, head); }
  else { B(0.04, 0.03, 0.02, dark, -0.06, 0.24, -0.132, head); B(0.04, 0.03, 0.02, dark, 0.06, 0.24, -0.132, head); }
  const aim = new THREE.Group(); aim.position.set(0, 1.42, 0); body.add(aim);
  const glove = flat('#1a1a1a');
  const ra = B(0.13, 0.13, 0.42, camo, 0.24, -0.06, -0.16, aim); ra.rotation.y = 0.25; B(0.12, 0.12, 0.12, glove, 0.13, -0.06, -0.38, aim);
  const la = B(0.13, 0.13, 0.48, camo, -0.18, -0.05, -0.22, aim); la.rotation.y = -0.45; B(0.12, 0.12, 0.12, glove, -0.03, -0.03, -0.47, aim);
  const holder = new THREE.Group(); holder.position.set(0.08, -0.02, -0.42); aim.add(holder);
  return { root, body, legs, aim, head, holder, gun: null, gunId: null };
}
// star-shaped muzzle flash: three crossed glowing planes pointing down the barrel (-Z)
function muzzleFlash(s) {
  const f = new THREE.Group(), mt = glowMat('#ffc060');
  for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(s * 0.6, s * 1.4), mt); p.rotation.set(Math.PI / 2, 0, i * Math.PI / 3); p.position.z = -s * 0.55; f.add(p); }
  const front = new THREE.Mesh(new THREE.PlaneGeometry(s, s), mt); f.add(front);
  f.traverse(o => { o.castShadow = false; o.renderOrder = 5; });
  return f;
}
function setModelGun(m, wid) {
  if (m.down) { m.nextGun = wid; return; }
  if (m.gunId === wid) return;
  if (m.gun) m.holder.remove(m.gun);
  m.gun = makeGun(WEAP[wid].model); m.gunId = wid; m.holder.add(m.gun);
  const h = m.gun.userData.hold; if (h) m.gun.position.copy(h);
  m.flashes = (m.gun.userData.muzzles || []).map(p => { const f = muzzleFlash(0.3); f.position.copy(p); f.visible = false; m.gun.add(f); return f; });
  if (WEAP[wid].model === 'twin') m.gun.position.x = -0.12;
}
function nameTag(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d'); g.font = '600 38px "Barlow Condensed", sans-serif'; g.textAlign = 'center';
  g.fillStyle = 'rgba(0,0,0,.55)'; const w = Math.min(250, g.measureText(text).width + 24); g.fillRect(128 - w / 2, 6, w, 50);
  g.fillStyle = color; g.fillText(text, 128, 44);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.scale.set(1.3, 0.33, 1); s.position.y = 2.2; s.renderOrder = 10; return s;
}

/* viewmodel (first person arms + gun) */
const _wd = new V3();
const vm = { group: new THREE.Group(), gun: null, gunId: null, kick: 0, swayT: 0, flashes: [], mi: 0, muzzles: [] };
vm.group.position.set(0, 0, 0); camera.add(vm.group);
const vmLight = new THREE.PointLight('#fff2dd', 0.7, 3); vmLight.position.set(0.2, 0.2, 0.2); camera.add(vmLight);
/* first-person hip positions of each weapon's origin (metres, camera space before the view-model scale) and a small inward yaw */
const FP_HIP = { rifle: [0.165, -0.15, -0.40, 0.06], smg: [0.155, -0.145, -0.34, 0.06], sniper: [0.16, -0.155, -0.46, 0.05],
  shotgun: [0.165, -0.15, -0.40, 0.06], lmg: [0.17, -0.165, -0.40, 0.06], dmr: [0.165, -0.152, -0.44, 0.05],
  launcher: [0.15, -0.09, -0.24, 0.0], pistol: [0.105, -0.15, -0.53, 0.05], twin: [0.0, -0.15, -0.42, 0.0] };
function setViewGun(wid) {
  if (vm.gunId === wid && vm.armsCh === S.ch) return;
  if (vm.gun) vm.group.remove(vm.gun);
  const w = WEAP[wid];
  const real = window.VB_CHARS && VB_CHARS.ok && VB_CHARS.makeArms;
  let g, gun;
  if (real) {
    if (vm.armsCh !== S.ch) {
      if (vm.arms) vm.group.remove(vm.arms.root);
      vm.arms = VB_CHARS.makeArms(S.ch, CHAR[S.ch]); vm.armsCh = S.ch;
      if (vm.arms) vm.group.add(vm.arms.root);
    }
    gun = g = makeGun(w.model);
  } else {
    g = new THREE.Group(); gun = makeGun(w.model); g.add(gun);
    const camo = camoMat(CHAR[S.ch].look.camo), glove = flat('#1a1a1a');
    if (w.model === 'twin') { B(0.09, 0.09, 0.4, camo, 0.2, -0.12, 0.22, g); B(0.09, 0.09, 0.4, camo, -0.2, -0.12, 0.22, g); B(0.1, 0.1, 0.1, glove, 0.17, -0.07, 0.03, g); B(0.1, 0.1, 0.1, glove, -0.17, -0.07, 0.03, g); }
    else { const a = B(0.09, 0.09, 0.42, camo, 0.08, -0.12, 0.28, g); a.rotation.y = 0.15; B(0.1, 0.1, 0.1, glove, 0.02, -0.08, 0.05, g); if (w.model !== 'pistol') { const l = B(0.09, 0.09, 0.45, camo, -0.15, -0.12, 0.05, g); l.rotation.y = -0.5; B(0.1, 0.1, 0.1, glove, -0.04, -0.06, -0.22, g); } }
  }
  const fl = []; gun.userData.muzzles.forEach(p => { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), glowMat('#ffc060')); f.position.copy(p); f.visible = false; gun.add(f); fl.push(f); });
  g.traverse(o => { if (o.isMesh) o.castShadow = false; });
  vm.flashes = fl; vm.gun = g; vm.gunId = wid; vm.muzzles = gun.userData.muzzles; vm.inner = gun; vm.group.add(g);
}

/* ---------------- audio ---------------- */
// all sounds are recordings played by sfx.js; volumes and timing live there
let AC = null;
const SFX = window.VB_SFX;
// music.js plays the lobby music; the game starts without it too (a file lost on a bad connection)
const MUSIC = window.VB_MUSIC || { ready: Promise.resolve(), attach() {}, play() {}, stop() {}, setVolume() {} };
/* iPhone: Safari mutes a game's sound along with the ringer unless the page says that it plays media, and it sometimes comes back from
   another app with the sound engine "running" but standing still, which only an off and on again cures. Other browsers have no audioSession. */
const iSound = navigator.audioSession || null;
if (iSound) {
  document.addEventListener('visibilitychange', () => { if (!AC || AC.state === 'closed') return; if (!document.hidden) AC.resume().catch(() => {}); else if (IPHONE) AC.suspend().catch(() => {}); });   // on a computer the squad can still be heard behind another tab
  // a timer or an alarm cuts the sound without hiding the page
  let cut = false; if (iSound.addEventListener) iSound.addEventListener('statechange', () => { if (iSound.state === 'interrupted') cut = true; else if (cut && iSound.state === 'active') { cut = false; if (AC && AC.state === 'running') { const a = AC; a.suspend().then(() => a.resume()).catch(() => {}); } } });
  let clock = -1, seen = 0;
  addEventListener('pointerup', () => {
    if (!AC || AC.state !== 'running') { clock = -1; return; }
    const t = performance.now(); if (t - seen < 500) return;
    if (AC.currentTime === clock) { const a = AC; a.suspend().then(() => a.resume()).catch(() => {}); }
    clock = AC.currentTime; seen = t;
  }, true);
}
function audioInit() {
  try {
    if (!AC && iSound && iSound.type === 'auto') iSound.type = 'playback';
    if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); SFX.setVolume(S.vol); SFX.use(camera); SFX.attach(AC); MUSIC.setVolume(S.mus); MUSIC.attach(AC); }
    if (AC.state !== 'running') { const p = AC.resume(); if (p && p.catch) p.catch(() => {}); }
  } catch (e) { AC = null; }
}
function sfxShot(w, pos) { SFX.shot(w, pos); }
// water: the crash of someone going in, quieter swishes while wading, a slap where a bullet hits
function sfxSplash(pos, k = 1) { SFX.at('splash', pos, 0.75 * Math.min(1.3, k)); }
function sfxWade(pos) { SFX.at('wade', pos, 0.3); }
function sfxPlip(pos) { SFX.at('plip', pos, 0.45, { jit: 0.12 }); }
function sfxBoom(pos) { SFX.boom(pos); }
// gear and boots when changing stance; lying down lands with the whole kit
function sfxStance(s) { SFX.play('crouch', { v: 0.4 }); if (s === 2) SFX.play('fall', { v: 0.35, in: 0.14 }); }
// what boots walk on: standing on something built is hard ground, else the map's ground (map.step, or grass where the ground is grass)
const onPath = (x, z) => (world.map.decor || []).some(d => {
  if (d.t !== 'street' && d.t !== 'path') return false;
  for (let i = 1; i < d.pts.length; i++) {
    const [ax, az] = d.pts[i - 1], bx = d.pts[i][0] - ax, bz = d.pts[i][1] - az, u = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1), 0, 1);
    if (Math.hypot(x - ax - bx * u, z - az - bz * u) < d.w / 2) return true;
  }
  return false;
});
function groundAt(x, y, z) { const m = world.map; if (m.stepAt) return y > groundY(x, z) + 0.12 ? 'hard' : m.stepAt(x, z); const g = m.step || (m.groundTex && m.groundTex.name === 'grass' ? 'grass' : 'hard'); return g !== 'hard' && (y > groundY(x, z) + 0.12 || (g === 'grass' && onPath(x, z))) ? 'hard' : g; }
const softGround = (x, y, z) => groundAt(x, y, z) !== 'hard';
function groundOf(e, dt) {
  e.gndT = (e.gndT || 0) - dt;
  if (e.gndT <= 0) { e.gndT = 0.25; e.gnd = groundAt(e.pos.x, e.pos.y, e.pos.z); }
  return e.gnd;
}

/* ---------------- effects ---------------- */
const fx = [];
// a tracer is a short glowing streak that flies from the muzzle to the hit point.
// Object3D.lookAt turns +Z toward the target, so the streak's box runs from z = 0 to z = 1.
const tracerGeo = new THREE.BoxGeometry(0.022, 0.022, 1); tracerGeo.translate(0, 0, 0.5);
function tracer(a, b, col = '#ffd27a') {
  const len = a.distanceTo(b); if (len < 0.05) return;
  const m = new THREE.Mesh(tracerGeo, glowMat(col)); m.position.copy(a); m.lookAt(b); m.scale.z = 0.01;
  const speed = 260, life = len / speed + 0.03;
  scene.add(m); fx.push({ m, life, max: life, tr: { a: a.clone(), dir: b.clone().sub(a).normalize(), len, speed, t: 0 } });
}
// soft round puffs (dust, smoke, blood mist): camera-facing sprites with a feathered edge
const softTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
})();
function puff(p, col = '#bbb', size = 0.25, life = 0.35, op = 0.8) {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: col, transparent: true, opacity: op, depthWrite: false }));
  m.material.rotation = Math.random() * 6.28; m.position.copy(p); m.scale.setScalar(size * 1.7); scene.add(m);
  fx.push({ m, life, max: life, grow: 2, base: size * 1.7, op, keepGeo: true });
}
// hot sparks off hard surfaces: a few bright flecks thrown back toward the shooter
const sparkGeo = new THREE.SphereGeometry(0.014, 4, 3);
function sparks(p, back, n = 2) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(sparkGeo, glowMat('#ffd890')); m.position.copy(p); scene.add(m);
    const v = back.clone().multiplyScalar(2 + Math.random() * 3).add(new V3(rnd(-1.5, 1.5), rnd(0.5, 2.5), rnd(-1.5, 1.5)));
    fx.push({ m, life: 0.22, max: 0.22, drop: { vx: v.x, vy: v.y, vz: v.z, y0: p.y - 0.6 }, keepGeo: true });
  }
}
function boom(p) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), glowMat('#ff8a2a')); m.position.copy(p); scene.add(m);
  fx.push({ m, life: 0.45, max: 0.45, boom: true });
  for (let i = 0; i < 7; i++) puff(p.clone().add(new V3(rnd(-1, 1), rnd(0, 1.5), rnd(-1, 1))), i < 2 ? '#ff9a40' : '#3e3a36', i < 2 ? 0.9 : 0.8, i < 2 ? 0.35 : 1.4, i < 2 ? 0.9 : 0.75);
  sfxBoom(p);
}
// splashes: droplets thrown up and out, a foam ring spreading on the surface, a little mist
const dropGeo = new THREE.SphereGeometry(0.045, 5, 4), ringGeo = new THREE.RingGeometry(0.82, 1, 36), mistGeo = new THREE.SphereGeometry(1, 12, 8);
function waterRing(p, r0, r1, life, op = 0.65) {
  const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#f4fbff', transparent: true, opacity: op, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.copy(p); m.scale.setScalar(r0); scene.add(m);
  fx.push({ m, life, max: life, ring: { r0, r1, op }, keepGeo: true });
}
function splash(p, k = 1, quiet = false) {
  if (!quiet) sfxSplash(p, k);
  const n = Math.round(16 * k);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(dropGeo, new THREE.MeshBasicMaterial({ color: i % 3 ? '#eef9ff' : '#bde6f2', transparent: true }));
    const a = Math.random() * Math.PI * 2, r = Math.random() * 0.3 * k, sp = (0.8 + Math.random() * 2.2) * k;
    m.position.set(p.x + Math.cos(a) * r, p.y + 0.05, p.z + Math.sin(a) * r); m.scale.setScalar((0.6 + Math.random() * 1.4) * Math.min(1.3, k)); scene.add(m);
    fx.push({ m, life: 1.1, max: 1.1, drop: { vx: Math.cos(a) * sp, vy: (2.2 + Math.random() * 3.8) * k, vz: Math.sin(a) * sp, y0: p.y }, keepGeo: true });
  }
  waterRing(p, 0.25 * k, 2.0 * k, 1.1); waterRing(p, 0.1, 1.1 * k, 0.7, 0.5);
  if (k > 0.7) {   // a soft column of spray over the splash
    const m = new THREE.Mesh(mistGeo, new THREE.MeshBasicMaterial({ color: '#f4fbff', transparent: true, opacity: 0.3, depthWrite: false }));
    m.position.set(p.x, p.y + 0.45 * k, p.z); m.scale.set(0.35 * k, 0.55 * k, 0.35 * k); scene.add(m);
    fx.push({ m, life: 0.55, max: 0.55, mist: { s: 0.35 * k }, keepGeo: true });
  }
}
// where a shot crosses a pool's surface (from a to b), a small splash
const underWater = p => { const w = world.water.length && waterAt(p.x, p.z); return !!w && p.y < w.surf + 0.05; };
function waterHit(a, b) {
  if (!world.water.length || b.y >= a.y) return;
  for (const w of world.water) {
    if (a.y < w.surf || b.y > w.surf) continue;
    const t = (a.y - w.surf) / (a.y - b.y), x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    if (waterAt(x, z) === w) { const p = new V3(x, w.surf + 0.02, z); splash(p, 0.32, true); sfxPlip(p); return; }
  }
}
// someone going into the water splashes; moving through it leaves ripples and swishes
function waterFx(e, dt) {
  if (!world.water.length) return;
  const w = e.dead ? null : waterAt(e.pos.x, e.pos.z), under = !!w && e.pos.y < w.surf - 0.12;
  if (under && e.wet === false) {
    const vy = e.kind === 'remote' ? (e.vyS || 0) : e.vel.y;
    splash(new V3(e.pos.x, w.surf + 0.02, e.pos.z), clamp(0.55 + Math.abs(vy) * 0.13, 0.55, 1.5));
  }
  e.wet = under;
  if (under && (e.spd || 0) > 0.7) {
    e.wadeT = (e.wadeT || 0) - dt;
    if (e.wadeT <= 0) { e.wadeT = 0.5 + Math.random() * 0.15; const p = new V3(e.pos.x, w.surf + 0.02, e.pos.z); waterRing(p, 0.35, 1.3, 0.9, 0.45); sfxWade(p); }
  }
}
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.life -= dt; const k = f.life / f.max;
    if (f.tr) {
      const q = f.tr; q.t += dt; const head = Math.min(q.len, q.t * q.speed), tail = Math.max(0, head - Math.min(4, 0.25 + q.t * q.speed * 0.5));
      f.m.position.copy(q.a).addScaledVector(q.dir, tail); f.m.scale.z = Math.max(0.01, head - tail);
      f.m.material.opacity = head >= q.len ? Math.max(0, f.life / 0.03) : 1;
    } else if (f.drop) {
      const q = f.drop; q.vy -= 9.8 * dt; f.m.position.x += q.vx * dt; f.m.position.y += q.vy * dt; f.m.position.z += q.vz * dt;
      if (f.m.position.y < q.y0 && q.vy < 0) f.life = 0; f.m.material.opacity = Math.min(1, k * 2);
    } else if (f.ring) { const q = f.ring; f.m.scale.setScalar(q.r0 + (q.r1 - q.r0) * (1 - k * k)); f.m.material.opacity = q.op * k; }
    else if (f.boom) { f.m.scale.setScalar(1 + (1 - k) * 4); f.m.material.opacity = k; }
    else if (f.mist) { const s2 = f.mist.s * (1 + (1 - k) * 1.6); f.m.scale.set(s2, s2 * 1.5, s2); f.m.material.opacity = 0.3 * k; f.m.position.y += dt * 0.5; }
    else if (f.grow) { f.m.scale.setScalar((f.base || 1) * (1 + (1 - k) * f.grow)); f.m.material.opacity = (f.op || 1) * k; f.m.position.y += dt * 0.6; }
    else f.m.material.opacity = k;
    if (f.life <= 0) { scene.remove(f.m); if (f.m.geometry !== tracerGeo && !f.keepGeo) f.m.geometry.dispose(); f.m.material.dispose(); fx.splice(i, 1); }
  }
}
const rockets = [];
function spawnRocket(owner, w, from, dir, endPt, local) {
  const m = new THREE.Group(), real = window.VB_CHARS && VB_CHARS.rocket && VB_CHARS.rocket();
  if (real) { m.add(real); if (window.VB_WORLD && VB_WORLD.tint) VB_WORLD.tint(real, owner); }
  else { const body = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), flat('#4d4a33')); body.rotation.x = Math.PI / 2; m.add(body); }
  [['#ff8a2a', 0.55], ['#fff0c0', 0.24]].forEach(([c, k]) => {   // the motor's flame, soft edged
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); f.scale.setScalar(k); f.position.z = real ? -0.62 : -0.3; m.add(f);
  });
  m.position.copy(from); m.lookAt(from.clone().add(dir)); scene.add(m);
  rockets.push({ owner, w, pos: from.clone(), dir: dir.clone(), maxD: from.distanceTo(endPt), d: 0, m, local, smoke: 0 });
}
function updateRockets(dt) {
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i], step = r.w.speed * dt;
    let hitPt = null, direct = null;
    if (r.local) {
      const h = rayEnts([r.pos.x, r.pos.y, r.pos.z], [r.dir.x, r.dir.y, r.dir.z], Math.min(step, r.maxD - r.d), r.owner);
      if (h) { hitPt = r.pos.clone().addScaledVector(r.dir, h.t); direct = h.ent; }
      const hh = HELI ? HELI.ray([r.pos.x, r.pos.y, r.pos.z], [r.dir.x, r.dir.y, r.dir.z], h ? h.t : Math.min(step, r.maxD - r.d), r.owner) : -1;
      if (hh >= 0) { hitPt = r.pos.clone().addScaledVector(r.dir, hh); direct = null; }
      const hb = BEASTS ? BEASTS.ray([r.pos.x, r.pos.y, r.pos.z], [r.dir.x, r.dir.y, r.dir.z], hh >= 0 ? hh : h ? h.t : Math.min(step, r.maxD - r.d)) : -1;
      if (hb >= 0) { hitPt = r.pos.clone().addScaledVector(r.dir, hb); direct = null; }
    }
    if (!hitPt && r.d + step >= r.maxD) hitPt = r.pos.clone().addScaledVector(r.dir, r.maxD - r.d);
    if (hitPt) {
      scene.remove(r.m); rockets.splice(i, 1); boom(hitPt);
      if (r.local) explode(r.owner, r.w, hitPt, direct);
      continue;
    }
    r.pos.addScaledVector(r.dir, step); r.d += step; r.m.position.copy(r.pos);
    r.smoke -= dt; if (r.smoke <= 0) { r.smoke = 0.03; puff(r.pos.clone(), '#9a948c', 0.18, 0.5); }
  }
}
function explode(owner, w, p, direct) {
  if (HELI) HELI.blast(p, w.splash, w.dmg, owner);
  if (BEASTS) BEASTS.blast(p, w.splash, w.dmg, owner);
  for (const e of ents) {
    if (e.dead) continue;
    const c = new V3(e.pos.x, e.pos.y + 0.9, e.pos.z), d = c.distanceTo(p);
    if (e === direct) { damageEnt(e, w.dmg, owner, false, p, true); continue; }
    if (d < w.splash) {
      let dmg = w.dmg * Math.pow(1 - d / w.splash, 0.7) * 0.9;
      if (e === owner) dmg *= 0.5;
      damageEnt(e, dmg, owner, false, p, true);
    }
  }
}

/* ---------------- entities ---------------- */
const ents = [];
let me = null;
/* hand grenades live in grenade.js; this is what they need from the engine */
const NADES = window.VB_NADES;
NADES.init({
  scene, world, camera, ents, SFX, groundY, supportY, waterAt, rayWorld, dirFrom, eyeOf, tallOf, puff, splash,
  me: () => me, damageEnt: (...a) => damageEnt(...a), team: () => !!match && match.def.mode === 'team',
  near: (p, d) => camera.position.distanceTo(p) < d, online: () => !!match && !match.practice,
  soft: (x, y, z) => softGround(x, y, z),
});
/* ---------------- ragdolls and dropped weapons ---------------- */
const drops = [];
function nearBoxes(p, r) { return world.boxes.filter(b => p.x > b.mn[0] - r && p.x < b.mx[0] + r && p.z > b.mn[2] - r && p.z < b.mx[2] + r); }
// keep a falling point out of the ground and the map's boxes; Verlet: o = last position (sets the bounce and friction)
function ragCollide(p, o, r, boxes) {
  const w = world.water.length && !world.map.banks ? waterAt(p.x, p.z) : null, fl = (w ? w.surf - 0.22 : world.terr ? groundY(p.x, p.z) : 0) + r;
  if (w && p.y < fl) { p.y += Math.min(fl - p.y, 0.03); o.y = p.y; o.x = p.x - (p.x - o.x) * 0.9; o.z = p.z - (p.z - o.z) * 0.9; }   // in a pool: slowly up to the surface, floating
  else if (p.y < fl) { const vy = p.y - o.y; p.y = fl; o.y = fl + vy * 0.15; o.x = p.x - (p.x - o.x) * 0.6; o.z = p.z - (p.z - o.z) * 0.6; }
  if (!boxes) return;
  for (const b of boxes) {
    if (b.o) {   // turned box: work in its own frame
      const q = b.o, dx = p.x - q.x, dz = p.z - q.z, y0 = b.mn[1] - r, y1 = b.mx[1] + r;
      let lx = dx * q.c + dz * q.s, lz = -dx * q.s + dz * q.c;
      if (Math.abs(lx) >= q.hx + r || Math.abs(lz) >= q.hz + r || p.y <= y0 || p.y >= y1) continue;
      const dX = q.hx + r - Math.abs(lx), dZ = q.hz + r - Math.abs(lz), dT = y1 - p.y, dB = p.y - y0, mn = Math.min(dX, dZ, dT, dB);
      if (mn === dT) { const vy = p.y - o.y; p.y = y1; o.y = y1 + vy * 0.15; o.x = p.x - (p.x - o.x) * 0.6; o.z = p.z - (p.z - o.z) * 0.6; }
      else if (mn === dB) p.y = y0;
      else { if (mn === dX) lx = Math.sign(lx || 1) * (q.hx + r); else lz = Math.sign(lz || 1) * (q.hz + r); p.x = q.x + lx * q.c - lz * q.s; p.z = q.z + lx * q.s + lz * q.c; }
      continue;
    }
    const x0 = b.mn[0] - r, x1 = b.mx[0] + r, y0 = b.mn[1] - r, y1 = b.mx[1] + r, z0 = b.mn[2] - r, z1 = b.mx[2] + r;
    if (p.x <= x0 || p.x >= x1 || p.y <= y0 || p.y >= y1 || p.z <= z0 || p.z >= z1) continue;
    const d = [p.x - x0, x1 - p.x, p.y - y0, y1 - p.y, p.z - z0, z1 - p.z]; let k = 0;
    for (let i = 1; i < 6; i++) if (d[i] < d[k]) k = i;
    if (k === 0) p.x = x0; else if (k === 1) p.x = x1; else if (k === 2) p.y = y0;
    else if (k === 3) { const vy = p.y - o.y; p.y = y1; o.y = y1 + vy * 0.15; o.x = p.x - (p.x - o.x) * 0.6; o.z = p.z - (p.z - o.z) * 0.6; }
    else if (k === 4) p.z = z0; else p.z = z1;
  }
}
function startDeath(e) {
  const m = e.model; m.down = true;
  if (m.gun && WEAP[m.gunId].model === 'twin' && m.gun.children[0]) m.gun.children[0].visible = true;   // it was put away for a throw
  const h = e.deathHit || {};
  const dir = h.from ? e.pos.clone().sub(h.from) : new V3(Math.sin(e.yaw), 0, Math.cos(e.yaw));
  dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)); dir.normalize();
  const power = h.blast ? 5.5 : clamp((h.dmg || 30) / 20, 1.6, 4.8);
  const boxes = nearBoxes(e.pos, 4);
  if (e === me) m.root.visible = true;
  m.root.updateMatrixWorld(true);
  dropGun(e, dir, boxes);
  m.die({ dir, power, up: h.blast ? 3.2 : 0.3, head: !!h.head, vel: e.vel ? new V3(e.vel.x, 0, e.vel.z) : null,
    collide: (p, o, r) => ragCollide(p, o, r, boxes) });
  if (e === me) SFX.cancel();
  SFX.at('fall', e.pos, e === me ? 0.6 : 0.8, { in: 0.32 });
  e.deathHit = null;
}
function endDeath(e) {
  const m = e.model; m.revive(); m.down = false;
  setModelGun(m, m.nextGun && e.kind === 'remote' ? m.nextGun : e.weps[e.w]); m.nextGun = null;
  if (e === me) m.root.visible = S.tp;
}
function dropGun(e, dir, boxes) {
  const m = e.model, g = m.gun; if (!g) return;
  (g.userData.rocket || []).forEach(o => { if (o.position.lengthSq() > 0) { o.visible = false; o.position.set(0, 0, 0); o.quaternion.identity(); } });   // a rocket still in the hand is not part of the launcher
  g.updateMatrixWorld(true);
  const wm = g.matrixWorld.clone();
  m.holder.remove(g); m.gun = null; m.gunId = null;
  g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.set(1, 1, 1); g.updateMatrixWorld(true);
  const lb = new THREE.Box3().setFromObject(g);
  wm.decompose(g.position, g.quaternion, g.scale); scene.add(g); g.updateMatrixWorld(true);
  const cx = (lb.min.x + lb.max.x) / 2, cy = (lb.min.y + lb.max.y) / 2, cz = (lb.min.z + lb.max.z) / 2;
  const L = [new V3(cx, cy, lb.min.z), new V3(cx, cy, lb.max.z), new V3(cx, lb.max.y + 0.01, cz)];
  const P = L.map(v => v.clone().multiply(g.scale).applyQuaternion(g.quaternion).add(g.position));
  const D = [[0, 1], [0, 2], [1, 2]].map(([a, b]) => [a, b, P[a].distanceTo(P[b])]);
  const spin = rnd(-1.5, 1.5), v0 = new V3(e.vel ? e.vel.x : 0, rnd(1.2, 2.2), e.vel ? e.vel.z : 0).addScaledVector(dir, rnd(0.6, 1.4));
  const O = P.map((pp, i) => pp.clone().addScaledVector(v0.clone().add(new V3(0, i === 0 ? spin : -spin * 0.5, 0)), -1 / 60));
  drops.push({ g, L: L.map(v => v.multiply(g.scale)), P, O, D, t: 0, boxes, r: Math.min(0.04, Math.max(0.02, (lb.max.x - lb.min.x) * 0.5)) });
  while (drops.length > 6) { const d = drops.shift(); scene.remove(d.g); }
}
function stepDrops(dt) {
  const h = Math.min(dt, 1 / 30), g = -11 * h * h, X = new V3(), Y = new V3(), Z = new V3(), M4 = new THREE.Matrix4();
  for (let k = drops.length - 1; k >= 0; k--) {
    const d = drops[k]; d.t += dt;
    if (d.t > 15) { scene.remove(d.g); drops.splice(k, 1); continue; }
    if (d.t > 4 && d.rest) continue;
    let moved = 0;
    for (let i = 0; i < 3; i++) { const c = d.P[i], o = d.O[i], vx = (c.x - o.x) * 0.99, vy = (c.y - o.y) * 0.99, vz = (c.z - o.z) * 0.99; o.copy(c); c.x += vx; c.y += vy + g; c.z += vz; moved += vx * vx + vy * vy + vz * vz; }
    for (let it = 0; it < 4; it++) {
      for (const [a, b, L] of d.D) { const A = d.P[a], B = d.P[b], df = B.clone().sub(A), dl = df.length() || 1e-6, k2 = (dl - L) / dl / 2; A.addScaledVector(df, k2); B.addScaledVector(df, -k2); }
      for (let i = 0; i < 3; i++) ragCollide(d.P[i], d.O[i], d.r, d.boxes);
    }
    d.rest = moved < 1e-7 && d.t > 1;
    // pose the gun from its three points
    Z.copy(d.P[1]).sub(d.P[0]).normalize();
    const t = (d.L[2].z - d.L[0].z) / ((d.L[1].z - d.L[0].z) || 1);
    Y.copy(d.P[2]).sub(d.P[0].clone().lerp(d.P[1], t)); Y.addScaledVector(Z, -Y.dot(Z)).normalize();
    X.crossVectors(Y, Z);
    d.g.quaternion.setFromRotationMatrix(M4.makeBasis(X, Y, Z));
    d.g.position.copy(d.P[0]).sub(d.L[0].clone().applyQuaternion(d.g.quaternion));
  }
}

class Ent {
  constructor(o) {
    Object.assign(this, { id: o.id, name: o.name, ch: o.ch, team: o.team || 'A', kind: o.kind });
    this.pos = new V3(); this.vel = new V3(); this.yaw = 0; this.pitch = 0; this.hp = 100; this.dead = false; this.respawnAt = 0;
    const cl = o.kind === 'me' ? clsOf(o.ch) : o.kind === 'remote' ? CLASS[o.cls] || clsOf(o.ch, CHAR[o.ch].cls) : CLASS[o.cls] || CLASS[CHAR[o.ch].cls];
    this.onGround = false; this.w = 0; this.weps = cl ? [cl.primary, cl.secondary] : [CHAR[o.ch].primary, CHAR[o.ch].secondary];
    this.h = (CHAR[o.ch].height || 1.8) + 0.02; this.eyeH = this.h - 0.2;   // top of head (with boots) and eye level
    this.ammo = this.weps.map(id => WEAP[id].mag); this.reloadUntil = 0; this.nextFire = 0; this.dby = {}; this.seen = {};
    this.lastHurt = -99; this.walk = 0; this.moving = false; this.ads = false; this.mi = 0; this.fall = 0;
    this.model = makeSoldier(o.ch); setModelGun(this.model, this.weps[0]); scene.add(this.model.root);
    this.nades = NADES.CFG.perLife; this.nd = null;   // hand grenades left, and the throw in progress (grenade.js)
    this.tgt = new V3(); this.tyaw = 0; this.stance = 0; this.stF = 0; this.bloom = 0; this.rcP = 0; this.rcY = 0;
  }
  get wep() { return WEAP[this.weps[this.w]]; }
  get side() { return match && match.def.mode === 'team' ? (this.team === 'B' ? 2 : 1) : 0; }   // 1 or 2 in Team Deathmatch, 0 without teams
  setTag(color) { if (this.tag) { this.model.root.remove(this.tag); this.tag.material.map.dispose(); this.tag.material.dispose(); } this.tag = nameTag(this.name, color); this.tag.position.y = this.h + 0.38; this.model.root.add(this.tag); }
  remove() { scene.remove(this.model.root); freeBones(this.model.root); const i = ents.indexOf(this); if (i >= 0) ents.splice(i, 1); }
}
function muzzleWorld(e) {
  if (e === me && !tpView() && vm.inner) { const p = vm.muzzles[vm.mi = (vm.mi + 1) % vm.muzzles.length].clone(); return vm.inner.localToWorld(p); }
  const g = e.model.gun; if (!g) return e.pos.clone().add(new V3(0, 1.4, 0));
  const mz = g.userData.muzzles; e.mi = (e.mi + 1) % mz.length; return g.localToWorld(mz[e.mi].clone());
}
// third person right now? The helicopter's pilot starts behind it (the camera button changes to the seat), its rider always looks through their own eyes
let pilotTp = true;
const tpView = () => me && me.seat ? me.seat === 1 && pilotTp : S.tp;
// over-the-shoulder camera: behind and right of the eye, pulled in when a wall is in the way
function tpCamPos(eye, yaw, pitch) {
  const d = dirFrom(yaw, pitch), right = new V3(Math.cos(yaw), 0, -Math.sin(yaw));
  const pf = me ? Math.min(1, Math.max(0, (me.stF || 0) - 1)) : 0, ads = me && me.ads;   // pf: 0 standing/crouched .. 1 lying down
  const back = ads ? 1.6 + 0.6 * pf : 3.0 + 0.1 * pf;
  const want = eye.clone().addScaledVector(right, ads ? 0.7 : 0.85).addScaledVector(d, -back).add(new V3(0, 0.45 + 0.5 * pf, 0));
  const dv = want.clone().sub(eye), L = dv.length(); dv.divideScalar(L);
  const tw = rayWorld([eye.x, eye.y, eye.z], [dv.x, dv.y, dv.z], L);
  return eye.clone().addScaledVector(dv, Math.max(0.2, tw - 0.25));
}
function dirFrom(yaw, pitch) { return new V3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); }
function jitter(d, s) {
  if (!s) return d.clone();
  const r = s * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
  const up = Math.abs(d.y) > 0.95 ? new V3(1, 0, 0) : new V3(0, 1, 0);
  const x = new V3().crossVectors(d, up).normalize(), y = new V3().crossVectors(x, d).normalize();
  return d.clone().addScaledVector(x, Math.cos(a) * r).addScaledVector(y, Math.sin(a) * r).normalize();
}
// fill the magazine once the reload time is up. Checked before every shot and reload too: with the trigger still held,
// an empty magazine would otherwise start the reload over each time it was about to finish
function finishReload(e) {
  if (e.reloadUntil && now() >= e.reloadUntil) { e.ammo[e.reloadW] = WEAP[e.weps[e.reloadW]].mag; e.reloadUntil = 0; }
}
// a launcher that has fired and is not loaded yet: the rocket is not drawn on it
function tubeEmpty(e) { return e.kind === 'remote' ? !!e.emp : !!e.wep.rocket && e.ammo[e.w] <= 0 && !(e.reloadUntil && now() >= e.reloadUntil); }
function startReload(e) {
  finishReload(e);
  const w = e.wep; if (e.reloadUntil > now() || e.ammo[e.w] >= w.mag) return;
  e.reloadUntil = now() + w.reload; e.reloadW = e.w;
  if (e === me) SFX.reload(w, w.mag - e.ammo[e.w]);
}
// how far shots can stray right now (radians): weapon, aiming, stance, moving, in the air, and bloom from firing
function spreadOf(e) {
  const w = e.wep;
  return (e.ads ? w.adsSpread : w.spread) * STANCE_SPREAD[e.stance || 0] * (e.moving ? (e.ads ? 1.15 : 1.35) : 1) * (e.onGround || e.inWater ? 1 : 1.8) + (e.bloom || 0);
}
// what flies off someone who is hit: blood, or bits of plastic in their colour
function hitColor(e) { const f = world.map.fx; return (f && (e && e.side === 2 && f.hit2 || f.hit)) || '#7a0c0c'; }
function fireWeapon(e, origin, dir, tMin = 0) {
  finishReload(e);
  const w = e.wep, t = now();
  if (t < e.nextFire || t < e.reloadUntil) return false;
  if (e.ammo[e.w] <= 0) { startReload(e); return false; }
  // a shot waits for the next picture; my own guns make up for that wait, so they fire equally fast at 30, 60 and 120 pictures a second: as fast as they always did at 60
  e.nextFire = e === me ? (t - e.nextFire < 0.05 ? e.nextFire : t) + Math.ceil(w.rate * 60 - 0.05) / 60 : t + w.rate; e.ammo[e.w]--;
  const spread = spreadOf(e);
  e.bloom = Math.min((e.bloom || 0) + (w.bloom != null ? w.bloom : w.spread * 0.2) * (e.ads ? 0.45 : 1), w.spread * 0.8);
  const mz = muzzleWorld(e), o = [origin.x, origin.y, origin.z], pellets = w.pellets || 1, dmgTo = new Map();
  let end = null; const heliDmg = [], toyDmg = [];
  for (let k = 0; k < pellets; k++) {
    const d = jitter(dir, spread), da = [d.x, d.y, d.z];
    let tw = rayWorld(o, da, w.range);
    let th = HELI ? HELI.ray(o, da, tw, e) : -1; if (th > tMin) tw = th;
    const tb = BEASTS ? BEASTS.ray(o, da, tw) : -1; if (tb >= tMin) { tw = tb; th = -1; }
    const he = rayEnts(o, da, tw, e, tMin);
    const pe = origin.clone().addScaledVector(d, he ? he.t : tw);
    if (!end) end = pe;
    if (w.rocket) { const rd = pe.clone().sub(mz); if (rd.lengthSq() < 0.01) rd.copy(d); rd.normalize(); spawnRocket(e, w, mz, rd, pe, true); continue; }
    if (he) {
      const far = clamp((he.t - w.range * 0.5) / (w.range * 0.5), 0, 1), q = dmgTo.get(he.ent) || { d: 0, head: false };
      q.d += w.dmg * (he.head ? w.head : 1) * (1 - 0.4 * far); q.head = q.head || he.head; dmgTo.set(he.ent, q);
      puff(pe, hitColor(he.ent), 0.16, 0.3, 0.85);
    } else if (th > tMin) {
      heliDmg[HELI.last] = (heliDmg[HELI.last] || 0) + w.dmg * 0.6; puff(pe, hitColor({ side: HELI.side(HELI.last) }), 0.16, 0.3, 0.85); if (k < 2) SFX.chip(pe);
    } else if (tb >= tMin) {
      const far = clamp((tb - w.range * 0.5) / (w.range * 0.5), 0, 1), q = toyDmg[BEASTS.last] = toyDmg[BEASTS.last] || { d: 0, head: false };
      q.d += w.dmg * (BEASTS.head ? BEASTS.HEAD : 1) * (1 - 0.4 * far); q.head = q.head || BEASTS.head; puff(pe, '#b7a98c', 0.18, 0.35, 0.8); if (k < 2) SFX.chip(pe);
    }
    else if (tw < w.range && (k < 3 || Math.random() < 0.4)) {
      puff(pe, '#c8c0b0', pellets > 1 ? 0.12 : 0.2, 0.45, 0.75);
      if (k < 2 && !underWater(pe)) SFX.chip(pe);
      if (k === 0 && !underWater(pe)) sparks(pe.clone().addScaledVector(d, -0.04), d.clone().negate(), pellets > 1 ? 1 : 2);
    }
    if (k < 4) tracer(mz, pe);
    if (k === 0 && e !== me) SFX.bullet(mz, pe);
    if (k < 2) waterHit(origin, pe);
  }
  dmgTo.forEach((q, ent) => damageEnt(ent, q.d, e, q.head));
  heliDmg.forEach((d, i) => HELI.hit(d, e, i));
  toyDmg.forEach((q, i) => BEASTS.hit(q.d, e, i, q.head));
  if (e === me) {
    Net.shotSeq++; Net.sh = [Net.shotSeq, w.id, r2(mz.x), r2(mz.y), r2(mz.z), r2(end.x), r2(end.y), r2(end.z)];
    const kick = w.recoil * (me.ads ? 0.65 : 1) * STANCE_KICK[me.stance || 0];
    me.rcP = Math.min(0.32, (me.rcP || 0) + kick); me.rcY = clamp((me.rcY || 0) + kick * rnd(-0.32, 0.32), -0.08, 0.08); me.lastShotT = t;
    vm.kick = Math.min(1, vm.kick + 0.6); vm.flashT = 0.05; me.flashT = 0.05; me.kick = 1;
    sfxShot(w, null);
  } else { sfxShot(w, e.pos); e.flashT = 0.05; e.kick = 1; }
  if (e.bot) { e.shotN = (e.shotN || 0) + 1; e.shotTo = end; }   // the other phones draw it (botState)
  if (e.ammo[e.w] <= 0) startReload(e); else SFX.cycle(w, e === me ? null : e.pos);
  return true;
}
function swapWeapon(e) {
  e.w = 1 - e.w; e.reloadUntil = 0; e.nextFire = now() + 0.35;
  setModelGun(e.model, e.weps[e.w]); if (e === me) { setViewGun(e.weps[e.w]); SFX.cancel(); SFX.play('swap', { v: 0.5, own: true }); }
}
// blast: 'nade' for a grenade, true for any other explosion; from: where it came from
function damageEnt(target, dmg, attacker, head, from, blast) {
  if (!target || target.dead || !match) return;
  if (match.def.mode === 'team' && target !== attacker && target.team === attacker.team) return;
  dmg = Math.round(dmg); if (dmg <= 0) return;
  if (target.kind === 'remote') {
    if (attacker === me) { Net.addHit(target.id, dmg, head, blast === 'nade' ? from : null); hitMarker(head, dmg >= target.hpShown); }
    else if (attacker.kind === 'bot') addBotHit(target.id, dmg, head, blast, attacker.id);   // a bot this phone runs hit someone on another phone
    return;
  }
  applyDamage(target, dmg, attacker.id, from || attacker.pos, head, blast);
  if (attacker === me && target !== me) hitMarker(head, target.dead);
}
function applyDamage(t, dmg, byId, fromPos, head, blast) {
  if (t.dead || now() - (t.spawnAt || 0) < 2) return;
  t.hp -= dmg; t.lastHurt = now();
  if (t === me) { const d = $('dmg'); d.style.transition = 'none'; d.style.opacity = '1'; requestAnimationFrame(() => { d.style.transition = ''; d.style.opacity = '0'; }); SFX.play('hurt', { v: 0.7, own: true }); }
  if (t.hp <= 0) {
    t.hp = 0; t.dead = true; t.respawnAt = now() + R.respawnSeconds;
    t.deathHit = { from: fromPos ? fromPos.clone() : null, head: !!head, blast: !!blast, dmg };
    const k = byId === t.id ? '_' : byId; t.dby[k] = (t.dby[k] || 0) + 1;
    if (t === me) {
      const killer = whoIs(byId);
      me.deathBy = killer && killer !== me ? 'by ' + killer.name + (blast === 'nade' ? ', grenade' : '') : blast === 'nade' ? 'Your own grenade' : 'Watch your splash damage';
      me.autoAt = me.respawnAt + (C.classes && C.classes.length ? R.classPickSeconds || 0 : 0);
    }
  }
}
// over the edge of a mountain map: nobody gets the kill
function fellOff(e) {
  if (!world.terr || e.dead || e.pos.y > FALL_Y) return;
  e.spawnAt = 0; applyDamage(e, 999, e.id, null); if (e === me) me.deathBy = 'You fell off the mountain';
}
function spawnPoint(e) {
  const m = world.map, team = match && match.def.mode === 'team';
  // far from everyone who could shoot you, and not on top of a teammate
  const pick = pts => {
    let best = pts[0], bs = -1e9, far = 0;
    for (const p of pts) {
      let md = 999, mate = 999;
      for (const o of ents) {
        if (o === e || o.dead) continue;
        const d = Math.hypot(o.pos.x - p[0], o.pos.z - p[1]);
        if (team && o.team === e.team) mate = Math.min(mate, d); else md = Math.min(md, d);
      }
      const s = (team ? Math.min(md, 45) : md) + Math.random() * 6 - (mate < 3 ? 40 : 0);   // teams: 45 m away is safe enough, so the start points nearer the fight get used too
      if (s > bs) { bs = s; best = p; far = md; }
    }
    return { p: best, far };
  };
  if (!team) return pick(m.spawns).p;
  const own = pick(m.teamSpawns[e.team]);
  if (own.far >= 14 || match.def.ctf) return own.p;   // with flags nobody ever starts next to the other base
  const any = pick(m.spawns);   // the enemy stands in our start area: come in somewhere else
  return any.far > own.far + 6 ? any.p : own.p;
}
function respawn(e, at) {
  const p = Array.isArray(at) ? at : spawnPoint(e);
  const sp = world.map.spread || 1;   // how far around the start point
  e.pos.set(p[0] + rnd(-sp, sp), 0, p[1] + rnd(-sp, sp)); e.pos.y = Math.max(p[2] || 0, world.terr ? groundY(e.pos.x, e.pos.z) : 0); e.vel.set(0, 0, 0);
  const mc = world.map.center || [0, 0]; e.yaw = p[3] != null ? p[3] : Math.atan2(p[0] - mc[0], p[1] - mc[1]); e.pitch = 0; e.hp = 100; e.dead = false; e.fall = 0; e.spawnAt = now() + Math.max(0, (match ? match.def.t - Date.now() : 0) / 1000);
  const cl = e === me ? clsOf(S.ch) : null;   // the class picked on the death screen
  if (cl && (cl.primary !== e.weps[0] || cl.secondary !== e.weps[1])) { e.weps = [cl.primary, cl.secondary]; e.w = 0; }
  e.ammo = e.weps.map(id => WEAP[id].mag); e.reloadUntil = 0; e.lastHurt = -99; e.nades = NADES.CFG.perLife; e.nd = null;
  if (e.w !== 0) swapWeapon(e);
  e.model.root.rotation.x = 0; e.seat = 0; e.noNade = false; e.stance = 0; e.stF = 0; e.bloom = 0; e.rcP = 0; e.rcY = 0;
  if (e === me) { hideCenter(); SFX.play('swap', { v: 0.5, own: true }); }   // gun up, back in the fight
}

/* ---------------- bots ---------------- */
// how good a bot is (content.js botLevels). ai.lv: a level of its own, for tests
const skillOf = b => C.botLevels[(b.ai.lv || match.def.bl || 4) - 1];
// bots don't step off cliffs or bridges
function edgeAhead(b, wx, wz) {
  const L = Math.hypot(wx, wz); if (L < 0.05) return false;
  // stairs may climb on the way there, and a crack is not a cliff: two spots in a row must be a long drop
  const drop = [0.7, 1, 1.3].map(k => supportY(b.pos.x + wx / L * k, b.pos.z + wz / L * k, b.pos.y + k * 0.7) < b.pos.y - 3.2);
  return drop[1] && (drop[0] || drop[2]);
}
/* maps with stairs, bridges and tunnels give a walking graph: graph = { n: [[x, y, z], ...], e: [[i, j], ...] }.
   A bot picks a far-off node and follows the shortest way there. */
function graphOf(m) {
  if (m._g) return m._g;
  const G = m.graph, adj = G.n.map(() => []), len = (i, j) => Math.hypot(G.n[i][0] - G.n[j][0], G.n[i][1] - G.n[j][1], G.n[i][2] - G.n[j][2]);
  G.e.forEach(([i, j]) => { adj[i].push([j, len(i, j)]); adj[j].push([i, len(i, j)]); });
  return (m._g = { n: G.n, adj });
}
function graphPath(g, a, b) {
  const D = g.n.map(() => 1e9), prev = {}, open = [a]; D[a] = 0;
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (D[open[i]] < D[open[bi]]) bi = i;
    const u = open.splice(bi, 1)[0]; if (u === b) break;
    for (const [v, L] of g.adj[u]) if (D[u] + L < D[v]) { D[v] = D[u] + L; prev[v] = u; if (!open.includes(v)) open.push(v); }
  }
  if (a !== b && prev[b] == null) return [a];
  const out = [b]; while (out[0] !== a) out.unshift(prev[out[0]]);
  return out;
}
function graphWaypoint(b) {
  const g = graphOf(world.map), ai = b.ai, near = n => Math.hypot(n[0] - b.pos.x, n[2] - b.pos.z) + 3 * Math.abs(n[1] - b.pos.y);
  const p = ai.path;
  if (p && p.length && ai.stuck <= 1.2 && near(g.n[p[0]]) < 2.6) { p.shift(); if (p.length) return [g.n[p[0]][0], g.n[p[0]][2]]; }
  // start again from the closest node in plain view
  let best = -1, bs = 1e9;
  g.n.forEach((n, i) => {
    const dx = n[0] - b.pos.x, dy = n[1] - b.pos.y, dz = n[2] - b.pos.z, L = Math.hypot(dx, dy, dz) || 1, s = near(n) + (ai.stuck > 1.2 ? Math.random() * 8 : 0);
    if (Math.abs(dy) > 1 && Math.hypot(dx, dz) < Math.abs(dy)) return;   // straight above or below: no walking there
    if (world.map.ledges && dy > STEP && Math.hypot(dx, dz) < 1.2) return;   // on top of the thing in front: no way up without a run at it
    if (s < bs && (L < 1 || [0.65, 1.7].every(h => rayWorld([b.pos.x, b.pos.y + h, b.pos.z], [dx / L, dy / L, dz / L], L, true) >= L - 0.4))) { bs = s; best = i; }
  });
  if (best < 0 && world.map.ledges) {   // behind a cabinet or on top of one: try the closest points one after the other
    const c = g.n.filter(n => Math.abs(n[1] - b.pos.y) < 2.5).sort((p, q) => near(p) - near(q))[(Math.random() * 5) | 0]; if (c) return [c[0], c[2]];
  }
  if (best < 0) return world.map.spawns[(Math.random() * world.map.spawns.length) | 0];
  let goal = best; const prey = huntFor(b);
  if (prey) { let gd = 1e9; g.n.forEach((n, i) => { const d = Math.hypot(n[0] - prey.x, n[2] - prey.z) + 3 * Math.abs(n[1] - prey.y); if (d < gd) { gd = d; goal = i; } }); }
  if (goal === best) for (let k = 0; k < 6; k++) { const c = (Math.random() * g.n.length) | 0; if (near(g.n[c]) > near(g.n[goal])) { goal = c; if (k > 1) break; } }
  ai.path = graphPath(g, best, goal);
  if (ai.path.length > 1 && near(g.n[best]) < 1.5) ai.path.shift();
  return [g.n[ai.path[0]][0], g.n[ai.path[0]][2]];
}
// next place to walk to: on maps with a nav list, prefer a point the bot can reach in a straight line
// Team Deathmatch: bots head for where an enemy is most of the time, so the two teams meet on big maps too
function huntFor(b) {
  if (match.def.mode !== 'team' || Math.random() > skillOf(b).hunt) return null;
  const foes = ents.filter(e => !e.dead && e.team !== b.team).map(e => ({ p: e.pos, d: e.pos.distanceTo(b.pos) * rnd(0.6, 1.4) })).sort((p, q) => p.d - q.d);
  return foes.length ? foes[0].p : null;
}
function botWaypoint(b) {
  const m = world.map, sp = m.spawns;
  if (m.graph) return graphWaypoint(b);
  if (!m.nav) return Math.random() < 0.5 ? sp[(Math.random() * sp.length) | 0] : [rnd(-20, 20), rnd(-20, 20)];
  const pool = m.nav.concat(sp); let best = null;
  if (m.room && b.ai.stuck > 1.2) {   // wedged between toys: go to one of the nearest points with a clear path as wide as a soldier
    const open = (x, z, dx, dz, L) => rayWorld([x, b.pos.y + STEP + 0.05, z], [dx, 0, dz], L, true) >= L - 0.05, free = [];
    for (const p of pool) {
      const L = Math.hypot(p[0] - b.pos.x, p[1] - b.pos.z), dx = (p[0] - b.pos.x) / L, dz = (p[1] - b.pos.z) / L, w = RAD - 0.02;
      if (L > 2.5 && L < 30 && open(b.pos.x - dz * w, b.pos.z + dx * w, dx, dz, L) && open(b.pos.x + dz * w, b.pos.z - dx * w, dx, dz, L)) free.push([L, p]);
    }
    if (free.length) { free.sort((p, q) => p[0] - q[0]); return free[(Math.random() * Math.min(free.length, 4)) | 0][1]; }
  }
  const prey = huntFor(b); let near = null, nd = 1e9;
  for (let k = 0; k < 8; k++) {
    const p = pool[(Math.random() * pool.length) | 0], dx = p[0] - b.pos.x, dz = p[1] - b.pos.z, L = Math.hypot(dx, dz);
    if (L < 6) continue;
    if (!best) best = p;
    if (rayWorld([b.pos.x, b.pos.y + 0.9, b.pos.z], [dx / L, 0, dz / L], L, true) < L - 0.6) continue;
    if (!prey) return p;
    const d = Math.hypot(p[0] - prey.x, p[1] - prey.z); if (d < nd) { nd = d; near = p; }
  }
  return near || best || pool[(Math.random() * pool.length) | 0];
}
function botThink(b, dt) {
  const ai = b.ai, t = now(), L = skillOf(b);
  if (ai.life !== b.spawnAt) { ai.life = b.spawnAt; if (L.burst) { ai.target = ai.at = ai.till = null; ai.rest = 0; } }   // back in the match: the lower levels have to spot everybody anew
  ai.t -= dt;
  if (ai.t <= 0) {
    ai.t = 0.25 + Math.random() * 0.2;
    let best = null, bd = 1e9;
    const aware = L.wide >= 360 || t - b.lastHurt < 1.5, half = L.wide * Math.PI / 360;   // whoever was just hit looks all round
    const notices = (e, d) => aware || e === ai.target || d < 6 || Math.abs(angDiff(b.yaw, Math.atan2(b.pos.x - e.pos.x, b.pos.z - e.pos.z))) < half;
    for (const e of ents) if (e !== b && !e.dead && (match.def.mode !== 'team' || e.team !== b.team)) { const d = e.pos.distanceTo(b.pos); if (d < bd && d < L.see && notices(e, d) && los(b, e)) { bd = d; best = e; } }
    if (best !== ai.target) { ai.target = best; ai.react = t + rnd(L.react[0], L.react[1]); ai.at = ai.till = null; ai.rest = 0; }
    if (match.ctf && CTF.plan(b)) ;   // Capture The Flag: where to go next (ctf.js)
    else if (!best && (!ai.wp || Math.hypot(ai.wp[0] - b.pos.x, ai.wp[1] - b.pos.z) < (world.map.graph ? 0.9 : 2) || ai.stuck > 1.2)) {
      ai.wp = botWaypoint(b); ai.stuck = 0;
    }
    if (Math.random() < 0.25) ai.strafe = -ai.strafe;
    if (L.nades) NADES.bot(b, best, t, L.nades);
  }
  let fwd = 0, side = 0, dyaw = b.yaw, dp = 0;
  let tg = ai.target && !ai.target.dead ? ai.target : null;
  const run = match.ctf ? CTF.go(b, tg) : null; if (run && !run.look) tg = null;   // on the way with the flag or to it, shooting or not
  if (tg) {
    // where it thinks you are: the lower levels are a moment behind when you run
    if (!ai.at || !L.lag) ai.at = (ai.at || new V3()).copy(tg.pos); else ai.at.lerp(tg.pos, 1 - Math.exp(-dt / L.lag));
    const at = ai.at, dx = at.x - b.pos.x, dz = at.z - b.pos.z, dist = Math.hypot(dx, dz);
    dyaw = Math.atan2(-dx, -dz); dp = Math.atan2(at.y + tallOf(tg) * 0.72 - (b.pos.y + eyeOf(b)), dist);
    fwd = dist > 16 ? 1 : dist < 6 ? -0.6 : 0.15; side = ai.strafe * L.dodge;
    b.ads = dist > 18 && b.wep.id === 'sniper' || dist > (L.sights || 1e9);
    if (Math.abs(angDiff(b.yaw, dyaw)) < 0.15 && t > ai.react && !(ai.rest > t) && !b.nd) {
      if (L.burst) { if (ai.till == null) ai.till = t + rnd(L.burst[0], L.burst[1]); else if (t > ai.till) { ai.till = null; ai.rest = t + rnd(L.rest[0], L.rest[1]); } }   // a few shots, then a pause
      const o = new V3(b.pos.x, b.pos.y + eyeOf(b), b.pos.z);
      const q = L.miss * dist / 25, up = L.head && (tg.stF || 0) < 1.5 && Math.random() < L.head ? 0.92 : 0.66;   // nobody's head is up there when they lie down
      const aimPt = new V3(at.x + rnd(-0.6, 0.6) * q, at.y + tallOf(tg) * up + rnd(-0.5, 0.5) * q, at.z + rnd(-0.6, 0.6) * q);
      const d = aimPt.sub(o).normalize(), hit = match.def.mode === 'team' && rayEnts([o.x, o.y, o.z], [d.x, d.y, d.z], dist, b);
      if (hit && hit.ent.team === b.team) side = ai.strafe * 0.8;   // a teammate is in the way: hold fire, step aside
      else fireWeapon(b, o, d);
    }
  } else if (ai.wp) { const dx = ai.wp[0] - b.pos.x, dz = ai.wp[1] - b.pos.z; dyaw = Math.atan2(-dx, -dz); fwd = 1; side = ai.stuck > 0.6 ? ai.strafe : 0; b.ads = false; }
  const toy = BEASTS && !(run && !run.look) ? BEASTS.foe(b) : null;   // one of the toy animals close by comes first: shoot at it, on the run
  if (toy) {
    const dx = toy.x - b.pos.x, dy = toy.y - b.pos.y - eyeOf(b), dz = toy.z - b.pos.z, L = Math.hypot(dx, dz); dyaw = Math.atan2(-dx, -dz); dp = Math.atan2(dy, L); fwd = 0; side = ai.strafe * 0.8; b.ads = false;
    if (Math.abs(angDiff(b.yaw, dyaw)) < 0.15 && toy.ready && !b.nd) { const o = new V3(b.pos.x, b.pos.y + eyeOf(b), b.pos.z), q = 0.7 * L / 25, d = new V3(dx + rnd(-q, q), dy + rnd(-q, q), dz + rnd(-q, q)).normalize(), h = match.def.mode === 'team' && rayEnts([o.x, o.y, o.z], [d.x, d.y, d.z], L, b); if (!(h && h.ent.team === b.team)) fireWeapon(b, o, d); }
  }
  if (b.nd && b.nd.p < 1 + NADES.LET) { dyaw = b.nd.yaw; dp = 0.15; }   // turned toward the throw
  const turn = (tg && !toy ? L.turn : Math.max(5, L.turn)) * dt;   // only slow in a fight: whoever walks has to make the corners
  b.yaw += clamp(angDiff(b.yaw, dyaw), -turn, turn); b.pitch = lerp(b.pitch, dp, 0.2);
  const sy = Math.sin(b.yaw), cy = Math.cos(b.yaw);
  let wx = -sy * fwd + cy * side, wz = -cy * fwd - sy * side;
  if (run) { wx = run.x; wz = run.z; fwd = run.still ? 0 : 1; side = 0; }
  const away = NADES.flee(b, L.runs) || (BEASTS ? BEASTS.flee(b) : null); if (away) { wx = away[0]; wz = away[1]; fwd = 1; }   // a live grenade at their feet, or one of the toy animals after them
  const ox = b.pos.x, oz = b.pos.z;
  if ((world.terr || world.map.ledges) && b.onGround && edgeAhead(b, wx, wz)) { wx = wz = 0; ai.stuck += dt * 2; ai.strafe = -ai.strafe; ai.jump = false; }
  physics(b, wx, wz, 5.0, ai.jump, dt); ai.jump = false; fellOff(b); if (b.dead) return;
  b.moving = Math.abs(fwd) + Math.abs(side) > 0.1;
  if (b.moving && Math.hypot(b.pos.x - ox, b.pos.z - oz) < 0.5 * 5 * dt) { ai.stuck += dt; if (ai.stuck > 0.5) ai.jump = true; } else ai.stuck = Math.max(0, ai.stuck - dt);
  if (b.ammo[b.w] <= 0 && !b.nd) startReload(b);
  NADES.tick(b, dt, false, () => netNade(b, NADES.botRelease(b)));
}

/* ---------------- input ---------------- */
const inp = { mx: 0, mz: 0, lx: 0, ly: 0, fire: false, aim: false, jump: false, reload: false, swap: false, cam: false, sprint: false, crouch: false, nade: false, use: false, use2: false };
const touchState = { stick: null, look: new Map(), btn: new Map(), fireHeld: 0, nadeHeld: false, aimToggle: false, lastT: -1e9 };
const keys = new Set();
const putBack = () => { if (me && me.nd && me.nd.held) NADES.cancel(me); };   // a hold that was cut off (pause, call, lost controller) is not a throw
let isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
let padActive = false, padPrev = [];

function setupTouch() {
  const layer = $('touch'), zone = $('stickZone'), lookZone = $('lookZone'), stick = $('stick'), knob = $('knob');
  const hud = $('hud');
  const M = 60;                        // how far the knob travels (px)
  let base = { x: 0, y: 0 };           // where the stick ring is centred, in screen pixels
  // The ring rests at a fixed spot bottom left, like Call of Duty Mobile, and slides to wherever
  // the left thumb lands inside the left zone. It is always clamped inside that zone.
  const home = () => { const r = layer.getBoundingClientRect(); return { x: r.left + Math.max(100, r.width * 0.13), y: r.bottom - Math.max(96, r.height * 0.27) }; };
  const clampToZone = p => {
    const z = zone.getBoundingClientRect(), m = 68;
    return { x: Math.min(Math.max(p.x, z.left + m), Math.max(z.left + m, z.right - m)), y: Math.min(Math.max(p.y, z.top + m), Math.max(z.top + m, z.bottom - m)) };
  };
  const place = p => { const r = layer.getBoundingClientRect(); base = p; stick.style.left = (p.x - r.left) + 'px'; stick.style.top = (p.y - r.top) + 'px'; };
  const setKnob = (x, y) => {
    let dx = x - base.x, dy = y - base.y, L = Math.hypot(dx, dy);
    if (L > M * 1.8) { // thumb ran away: drag the ring along so it stays under the thumb
      const k = (L - M * 1.8) / L; place(clampToZone({ x: base.x + dx * k, y: base.y + dy * k }));
      dx = x - base.x; dy = y - base.y; L = Math.hypot(dx, dy);
    }
    const c = L > M ? M / L : 1;
    inp.tmx = dx * c / M; inp.tmz = dy * c / M; inp.tsprint = L > M * 1.4;
    knob.style.transform = `translate(${dx * c}px,${dy * c}px)`;
  };
  const rest = () => { place(home()); knob.style.transform = ''; stick.classList.remove('active'); };
  const releaseStick = () => { touchState.stick = null; inp.tmx = inp.tmz = 0; inp.tsprint = false; rest(); };
  const down = new Set(), beside = new Set();   // fingers on the glass, and those that were not alone on it
  touchState.reset = () => {
    putBack();
    releaseStick(); touchState.look.clear();
    touchState.btn.forEach(b => b.el.classList.remove('down')); touchState.btn.clear(); touchState.fireHeld = 0; touchState.nadeHeld = inp.tfire = false;
  };
  touchState.rest = () => { if (!touchState.stick) rest(); };
  rest();
  window.addEventListener('resize', () => setTimeout(touchState.rest, 50));
  window.addEventListener('blur', () => { keys.clear(); touchState.reset(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) touchState.reset(); });
  hud.addEventListener('pointerdown', ev => {
    if (state !== 'play' || ev.pointerType === 'mouse') return;
    isTouch = true; padActive = false; showTouch();
    audioInit();
    const el = ev.target.closest('[data-b]');
    if (el) {
      const b = el.dataset.b; touchState.btn.set(ev.pointerId, { b, el }); el.classList.add('down');
      if ((b === 'jump' || b === 'crouch') && me && me.seat === 1) touchState.look.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });   // the pilot's up and down buttons also steer
      if (b === 'fire') { touchState.fireHeld++; inp.tfire = true; touchState.look.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); }
      else if (b === 'aim') touchState.aimToggle = !touchState.aimToggle;
      else inp[b] = true;
      if (b === 'nade') { touchState.nadeHeld = true; touchState.look.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); }   // hold and drag to aim the throw
      ev.preventDefault(); return;
    }
    if (ev.target === zone) {
      // the newest thumb on the left side always owns the stick (this also frees a stuck one)
      touchState.look.delete(ev.pointerId);
      const p = { x: ev.clientX, y: ev.clientY };
      if (Math.hypot(p.x - base.x, p.y - base.y) > M * 1.15) place(clampToZone(p));
      touchState.stick = { id: ev.pointerId };
      stick.classList.add('active'); setKnob(p.x, p.y);
      try { zone.setPointerCapture(ev.pointerId); } catch (e) {}
      ev.preventDefault(); return;
    }
    if (ev.target.closest('#pauseBtn, #micBtn, #dead')) return;
    touchState.look.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });   // right side: swipe to look
    if (ev.target === lookZone) ev.preventDefault();
  });
  // an iPhone puts its magnifying glass over the game when a tap is followed by a held finger (that is how people fire); only this stops it
  for (const el of [layer, $('heliBar')]) el.addEventListener('touchstart', ev => { if (ev.cancelable) ev.preventDefault(); }, { passive: false });
  let tapped = null, tappedT = -1e9;
  window.addEventListener('pointerdown', ev => {
    if (ev.pointerType === 'mouse') return;
    touchState.lastT = performance.now(); down.add(ev.pointerId); if (down.size > 1) down.forEach(id => beside.add(id));
    if (padActive && state === 'play') { padActive = false; isTouch = true; showTouch(); }   // the controller is put away
  }, true);
  // browsers only make a click from a lone finger: with a thumb on the stick, pause, microphone, classes and Deploy did not react
  const TAPS = '#pauseBtn,#micBtn,#deploy,#deadCls [data-cls],#pause button,#results button';
  window.addEventListener('pointerup', ev => {
    if (ev.pointerType === 'mouse') return;
    down.delete(ev.pointerId); if (!beside.delete(ev.pointerId) || state !== 'play') return;
    const b = ev.target.closest && ev.target.closest(TAPS), on = b && document.elementFromPoint(ev.clientX, ev.clientY);
    if (on && b.contains(on)) { tapped = b; tappedT = performance.now(); b.click(); }
  }, true);
  window.addEventListener('pointercancel', ev => { down.delete(ev.pointerId); beside.delete(ev.pointerId); }, true);
  window.addEventListener('click', ev => { if (ev.isTrusted && tapped && tapped.contains(ev.target) && performance.now() - tappedT < 500) { tapped = null; ev.stopImmediatePropagation(); ev.preventDefault(); } }, true);   // never twice
  window.addEventListener('pointermove', ev => {
    if (ev.pointerType === 'mouse') return;
    const s = touchState.stick;
    if (s && s.id === ev.pointerId) { setKnob(ev.clientX, ev.clientY); return; }
    const l = touchState.look.get(ev.pointerId);
    if (l) { inp.lx += ev.clientX - l.x; inp.ly += ev.clientY - l.y; l.x = ev.clientX; l.y = ev.clientY; }
  }, { passive: true });
  const up = ev => {
    if (touchState.stick && touchState.stick.id === ev.pointerId) releaseStick();
    touchState.look.delete(ev.pointerId);
    const b = touchState.btn.get(ev.pointerId);
    if (b) { b.el.classList.remove('down'); if (b.b === 'fire') touchState.fireHeld = Math.max(0, touchState.fireHeld - 1); if (b.b === 'nade') { touchState.nadeHeld = false; if (ev.type === 'pointercancel') putBack(); } touchState.btn.delete(ev.pointerId); }
  };
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  // when the phone takes a finger for itself it may never say that it came up, and the gun fired on. Touch events list every finger that is really there
  const recount = ev => {
    if (!ev.touches.length) { down.clear(); beside.clear(); }
    const held = new Set([...touchState.btn.keys(), ...touchState.look.keys()]); if (touchState.stick) held.add(touchState.stick.id);
    if (held.size <= ev.touches.length) return;
    const real = new Set([...ev.touches].map(t => t.identifier));
    if ([...real].every(id => held.has(id))) for (const id of held) if (!real.has(id)) { down.delete(id); beside.delete(id); up({ pointerId: id, type: 'pointercancel' }); }   // Safari numbers both alike; elsewhere this only acts once no finger is left
  };
  for (const k of ['touchstart', 'touchend', 'touchcancel']) window.addEventListener(k, recount, { capture: true, passive: true });
  zone.addEventListener('lostpointercapture', ev => { if (touchState.stick && touchState.stick.id === ev.pointerId) releaseStick(); });
}
function setupKeyboard() {
  window.addEventListener('keydown', ev => {
    if (ev.target && ev.target.tagName === 'INPUT') return;
    keys.add(ev.code);
    if (state !== 'play') return;
    if (deathKey(ev)) return;
    if (ev.code === 'Space') inp.jump = true;
    if (ev.code === 'KeyR') inp.reload = true;
    if (ev.code === 'KeyQ' || ev.code === 'Digit1' || ev.code === 'Digit2') inp.swap = true;
    if (ev.code === 'KeyG' && !ev.repeat) inp.nade = true;
    if (ev.code === 'KeyV') inp.cam = true;
    if (ev.code === 'KeyM' && !ev.repeat) toggleMic();
    if (ev.code === 'KeyC' || ev.code === 'ControlLeft') inp.crouch = true;
    if (ev.code === 'KeyF' && !ev.repeat) inp.use = true;
    if (ev.code === 'KeyE' && !ev.repeat) inp.use2 = true;
    if (ev.code === 'Tab') { ev.preventDefault(); }
    if (ev.code === 'Escape' || ev.code === 'KeyP') togglePause();
  });
  window.addEventListener('keyup', ev => keys.delete(ev.code));
  canvas.addEventListener('mousedown', ev => {
    if (state !== 'play' || paused) return;
    if (performance.now() - touchState.lastT < 1500 || (ev.sourceCapabilities && ev.sourceCapabilities.firesTouchEvents)) return; // a finger, not a mouse
    audioInit();
    if (document.pointerLockElement !== canvas) { lockMouse(); return; }
    if (ev.button === 0) inp.mfire = true; if (ev.button === 2) inp.maim = true;
  });
  window.addEventListener('mouseup', ev => { if (ev.button === 0) inp.mfire = false; if (ev.button === 2) inp.maim = false; });
  canvas.addEventListener('contextmenu', ev => ev.preventDefault());
  window.addEventListener('mousemove', ev => { if (document.pointerLockElement === canvas) { inp.lx += ev.movementX * 0.4; inp.ly += ev.movementY * 0.4; } });
}
function lockMouse() { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
function readPad() {
  let pads = [];
  try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { return null; }
  for (const p of pads) if (p && p.connected) return p;
  return null;
}
const dz = (v, d = 0.15) => Math.abs(v) < d ? 0 : Math.sign(v) * (Math.abs(v) - d) / (1 - d);
function pollPad(dt) {
  const p = readPad();
  const st = $('padStatus');
  if (!p) { if (padActive) { padActive = false; showTouch(); } if (padPrev[5]) putBack(); padPrev = []; if (st && st.dataset.on) { st.textContent = 'No controller found. Pair an Xbox controller over Bluetooth, then press any button on it.'; delete st.dataset.on; } return null; }
  if (st && !st.dataset.on) { st.textContent = 'Controller connected: ' + p.id.slice(0, 40); st.dataset.on = 1; }
  const btn = i => p.buttons[i] ? (p.buttons[i].value > 0.3 || p.buttons[i].pressed) : false;
  const edge = i => btn(i) && !padPrev[i];
  const out = { mx: dz(p.axes[0] || 0), mz: dz(p.axes[1] || 0), rx: dz(p.axes[2] || 0, 0.12), ry: dz(p.axes[3] || 0, 0.12),
    fire: btn(7), aim: btn(6), jump: edge(0), reload: edge(2), swap: edge(3) || edge(4), nade: edge(5), nadeHold: btn(5), cam: edge(11), sprint: btn(10), pause: edge(9), back: edge(1), crouch: edge(1), start: edge(0), mic: edge(13), use2: edge(12), up: btn(0) || btn(7), down: btn(1) || btn(6),
    nx: (edge(15) ? 1 : 0) - (edge(14) ? 1 : 0), ny: (edge(13) ? 1 : 0) - (edge(12) ? 1 : 0) };
  const any = out.mx || out.mz || out.rx || out.ry || p.buttons.some(b => b && b.pressed);
  if (any && !padActive) { padActive = true; showTouch(); }
  padPrev = p.buttons.map((b, i) => btn(i));
  return out;
}
const toggleMic = () => { if (window.VB_VOICE && Net.room && Net.room.voice) VB_VOICE.toggle(); };
function showTouch() {
  const on = isTouch && !padActive && state === 'play';
  $('touch').classList.toggle('on', on); $('hud').classList.toggle('thumbs', on);
  $('touch').style.display = on ? '' : 'none';
  if (on && touchState.rest) touchState.rest();   // the stick can't find its place while it is hidden
}

/* ---------------- networking (Claude artifact room) ---------------- */
const Net = {
  room: null, on: false, me: null, peers: [], last: 0, shotSeq: 0, sh: null, hitSeq: 0, hits: [], nadeSeq: 0, gr: [],
  // at: for a grenade, where it went off
  addHit(to, dmg, head, at) { this.hitSeq++; this.hits.push([this.hitSeq, to, dmg, head ? 1 : 0].concat(at ? [r2(at.x), r2(at.y), r2(at.z)] : [])); if (this.hits.length > 12) this.hits.shift(); },
};
// tell the others about a throw: [number, who (0 = me, else the id of a bot this phone runs), where from x3, how fast x3, seconds ago]
function netNade(e, a) { Net.gr.push([++Net.nadeSeq, e === me ? 0 : e.id, ...a, now()]); sendPresence(true); }
function nadesOut() { const t = now(); Net.gr = Net.gr.filter(g => t - g[8] < NADES.CFG.fuse); return Net.gr.length ? Net.gr.slice(-8).map(g => [...g.slice(0, 8), r2(t - g[8])]) : null; }
const lastSeq = l => Array.isArray(l) ? Math.max(0, ...l.map(h => +(h && h[0]) || 0)) : 0;
// throws the others tell about: the same flight is worked out here, the damage comes from the thrower
function syncNades(e, pr) {
  e.winding = !!pr.gw;
  for (const g of Array.isArray(pr.gr) ? pr.gr : []) {
    if (!Array.isArray(g) || g.length !== 9 || !(+g[0] > e.lastNade)) continue;
    e.lastNade = +g[0]; const n = g.slice(2).map(Number); if (!n.every(v => Number.isFinite(v) && Math.abs(v) < 500)) continue;
    if (n[6] < 0 || n[6] >= NADES.CFG.fuse) continue;   // long gone
    const by = g[1] ? ents.find(x => x.id === g[1] && x !== me) : e; if (!by) continue;
    NADES.launch(by, new V3(n[0], n[1], n[2]), new V3(n[3], n[4], n[5]), false, n[6]);
    if (!by.nd) by.nd = { e: by }; by.nd.p = 1 + NADES.LET; by.nd.held = false; by.nd.armed = true;
  }
  if (!e.winding && e.nd && e.nd.held) e.nd = null;   // they put it back
}
/* Public relay (MQTT over secure WebSocket) for when the game is hosted outside Claude.
   Every phone publishes its own state to vierbruder/<squad>/p/<id> and listens to the others.
   Voice chat (voice.js) adds two encrypted topics: s/<id> = call set-up for that phone, a/<id> = that phone's voice
   when a direct link isn't possible. */
function mqttRoom() {
  return new Promise(res => {
    if (!window.mqtt) return res(null);
    const me = 'p' + Math.random().toString(36).slice(2, 10);
    const base = 'vierbruder/' + (window.VB_SQUAD || 'open') + '/';
    const urls = window.VB_BROKERS || ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
    let i = 0, tries = 0, miss = 0, timer = 0, drop = null, client = null, mine = Object.freeze({}), connected = false, settled = false;
    let asked = 0, tick = Date.now(), alone = 0, wait = 20000, up = 0, look = 0;
    const peers = new Map(), cbs = [], ccbs = [];
    const snap = () => [{ peer: me, sameTab: true, isMe: true, kind: 'viewer', guest: false, by: null, presence: mine },
      ...[...peers].map(([k, v]) => ({ peer: k, sameTab: false, isMe: false, kind: 'viewer', guest: false, by: null, presence: v.p }))];
    let fq = false; const fire = () => { if (fq) return; fq = true; requestAnimationFrame(() => { fq = false; const s = snap(); cbs.forEach(f => f({ peers: s, joined: [], left: [], updated: [] })); }); };
    const setConn = c => { if (c !== connected) { connected = c; ccbs.forEach(f => f(c)); } };
    const pub = () => { if (client && connected) { client.publish(base + 'p/' + me, JSON.stringify(mine), { qos: 0 }); asked = asked || Date.now(); } };
    const api = {
      presence(patch) { const n = { ...mine }; for (const k in patch) { if (patch[k] === null) delete n[k]; else n[k] = patch[k]; } mine = Object.freeze(n); pub(); return Promise.resolve(); },
      onPeers(f) { cbs.push(f); fire(); return () => {}; },
      onConnection(f) { ccbs.push(f); setTimeout(() => f(connected), 0); return () => {}; },
      peers: snap, connected: () => connected, relay: true,
      voice: {
        id: me, onMessage: null,
        send(topic, bytes) { if (client && connected) client.publish(base + topic, bytes, { qos: 0 }); },
        relay(on) { if (on === voiceRelay) return; voiceRelay = on; if (client && connected) { if (on) client.subscribe(base + 'a/+'); else client.unsubscribe(base + 'a/+'); } },
      },
    };
    let voiceRelay = false;
    /* The relays don't know each other, so the whole squad has to be on the same one, normally the first. Phones cut the line when the screen locks
       or another app is opened (an iPhone always does): then this one goes back to the same relay and only tries the next after several misses. */
    function connect() {
      clearTimeout(timer); timer = 0; asked = 0;
      const url = urls[i % urls.length]; let dead = false;
      try { client = window.mqtt.connect(url, { clientId: me + '_' + i, keepalive: 20, reconnectPeriod: 0, connectTimeout: 6000, clean: true, will: { topic: base + 'p/' + me, payload: '', qos: 0, retain: false } }); }
      catch (e) { client = null; }
      const c = client;
      function fail(e, home) {
        if (dead) return; dead = true; drop = null; setConn(false); try { c && c.end(true); } catch (e) {}
        tries++; if (up && Date.now() - up > 10000) miss = 0; up = 0;   // only a line that held counts: a sick relay lets everybody in and drops them again
        if (home) { i = 0; miss = look = 3; }   // one try there, then one at each of the next until it finds somebody
        else if (navigator.onLine !== false && ++miss > (settled ? 3 : 1)) { i++; miss = look; }
        if (!settled && tries >= urls.length * 2) { settled = true; res(null); return; }
        timer = setTimeout(connect, settled && !home ? 2500 : 300);
      }
      drop = fail; if (!c) return fail();
      c.on('connect', () => { up = alone = Date.now(); c.subscribe([base + 'p/+', base + 's/' + me].concat(voiceRelay ? [base + 'a/+'] : [])); setConn(true); if (!settled) { settled = true; res(api); } pub(); });
      c.on('message', (t, m) => {
        asked = 0;
        const id = t.slice(t.lastIndexOf('/') + 1), kind = t.slice(base.length, base.length + 1);
        if (kind !== 'p') { if (api.voice.onMessage && m && (kind === 's') === (id === me)) api.voice.onMessage(kind, id, new Uint8Array(m)); return; }
        if (id === me) return;
        if (!m || !m.length) { peers.delete(id); fire(); return; }
        try { const p = JSON.parse(m.toString()); if (p && typeof p === 'object') { peers.set(id, { p: Object.freeze(p), t: Date.now() }); fire(); } } catch (e) {}
      });
      c.on('error', () => fail()); c.on('close', () => fail());
    }
    // back from another app or a dead spot: no need to wait for the timer
    const now2 = () => { if (timer && !document.hidden) connect(); };
    document.addEventListener('visibilitychange', now2); addEventListener('online', now2);
    setInterval(() => { const t = Date.now(); let ch = false;
      // the relay sends my own messages back too: if they stop coming, the line is dead even if the phone hasn't noticed
      if (t - tick > 4000) asked = 0; tick = t;   // the phone itself was asleep or busy
      if (connected && drop && asked && t - asked > 5000) drop();
      if (peers.size) { wait = 20000; look = 0; }
      if (peers.size || !connected) alone = t;
      else if (drop && i % urls.length && t - alone > wait) { wait = Math.min(wait * 2, 160000); drop(null, true); }   // nobody here: are they on the first relay?
      for (const [k, v] of peers) if (t - v.t > 6000) { peers.delete(k); ch = true; } if (ch) fire(); }, 2000);
    connect();
  });
}
function setNet(text, on) { const n = $('net'); n.textContent = text; n.classList.toggle('on', !!on); }
async function netInit() {
  let r = null;
  try { if (window.claude && typeof window.claude.use === 'function') r = await window.claude.use('room'); } catch (e) { r = null; }
  if (!r) { setNet('Connecting to your squad…'); r = await mqttRoom(); }
  if (!r) { setNet('Could not reach the online relay. Check your internet and reload. Practice mode still works.'); return; }
  Net.room = r;
  if (window.VB_VOICE) VB_VOICE.setNet(r.voice || null);
  r.onConnection(c => { Net.on = c; renderLobby(); sendPresence(true); }, e => { Net.on = false; Net.room = null; setNet('Online play is not available for this account (' + e.code + '). Practice mode still works.'); });
  r.onPeers(ch => {
    Net.peers = ch.peers;
    for (const p of ch.peers) if (p.sameTab) Net.me = p.peer;
    if (me && Net.me && me.id !== Net.me && match && !match.practice) {   // connected after the match began: the kills made so far move to the new id
      const old = me.id; me.id = Net.me;
      if (match.ctf) CTF.rename(old, me.id);
      for (const d of [match.gone.by, ...ents.flatMap(e => [e.dby, e.seen])]) if (d[old]) { d[me.id] = (d[me.id] || 0) + d[old]; delete d[old]; }
    }
    renderLobby();
  }, () => {});
  sendPresence(true);
}
function presenceObj() {
  const inM = state === 'play' && match && !match.practice;
  const live = inM && me;
  return {
    v: 1, n: (S.name || 'Soldier').slice(0, 14), ch: S.ch, tm: S.tm, cl: (clsOf(S.ch) || {}).id || null,
    st: inM ? (match.over ? 'done' : 'play') : 'lobby', m: inM ? match.def : null, mi: inM ? match.def.id : null,
    p: live ? [r2(me.pos.x), r2(me.pos.y), r2(me.pos.z)] : null, yw: live ? r2(me.yaw + (me.rcY || 0)) : null, pt: live ? r2(me.pitch + (me.rcP || 0)) : null,
    po: live ? (me.stance || 0) : 0, hp: live ? Math.round(me.hp) : null, dd: live ? (me.dead ? 1 : 0) : null, w: live ? me.wep.id : null, mv: live ? (me.moving ? 1 : 0) : null, rl: live && me.reloadUntil > now() ? 1 : 0, em: live && tubeEmpty(me) ? 1 : 0,
    gw: live && NADES.armed(me) ? 1 : null, gr: live ? nadesOut() : null,
    ...(window.VB_VOICE ? VB_VOICE.presence() : null),
    ...(live && HELI ? HELI.presence() : null),
    bs: null, ...(live && BEASTS ? BEASTS.presence() : null),
    lb: state === 'menu' && S.mode !== 'ffa' ? botCounts() : null, lf: state === 'menu' && S.mode === 'ctf' ? 1 : null,   // lobby: I have Team Deathmatch (lf: Capture The Flag) picked, with these bots
    bo: live && match.host && match.def.mode === 'team' ? botState() : null,
    sh: live ? Net.sh : null, hits: live && Net.hits.length ? Net.hits : null, dby: live ? me.dby : null,
  };
}
function sendPresence(force) {
  if (!Net.room) return;
  const t = performance.now(), gap = state === 'play' && match && !match.practice ? 50 : 500;
  if (!force && t - Net.last < gap) return;
  Net.last = t;
  Net.room.presence(presenceObj()).catch(() => {});
}
function otherPeers() { return Net.peers.filter(p => !p.sameTab && p.kind === 'viewer' && p.presence && p.presence.v === 1); }
function syncRemotes() {
  if (!match || match.practice) return;
  const id = match.def.id, alive = new Set();
  for (const p of otherPeers()) {
    const pr = p.presence;
    if (pr.mi !== id || !(pr.st === 'play' || pr.st === 'done') || !Array.isArray(pr.p) || !CHAR[pr.ch]) continue;
    alive.add(p.peer);
    let e = ents.find(x => x.id === p.peer);
    if (!e) {
      e = new Ent({ id: p.peer, name: String(pr.n || 'Soldier').slice(0, 14), ch: pr.ch, team: pr.tm === 'B' ? 'B' : 'A', kind: 'remote', cls: pr.cl });
      e.pos.set(pr.p[0], pr.p[1], pr.p[2]); e.tgt.copy(e.pos); e.yaw = e.tyaw = +pr.yw || 0;
      e.lastShot = Array.isArray(pr.sh) ? pr.sh[0] : 0;
      e.lastHit = Array.isArray(pr.hits) ? Math.max(0, ...pr.hits.map(h => +h[0] || 0)) : 0; e.lastNade = lastSeq(pr.gr);
      e.dby = sanitizeDby(pr.dby); e.seen = { ...e.dby };
      ents.push(e); refreshTags(); cameBack(e);
    }
    if (e.lastPr === pr) continue;
    e.lastPr = pr;
    e.tgt.set(+pr.p[0] || 0, +pr.p[1] || 0, +pr.p[2] || 0); e.tyaw = +pr.yw || 0; e.pitch = clamp(+pr.pt || 0, -1.5, 1.5);
    e.hpShown = +pr.hp || 0; e.moving = !!pr.mv; e.stance = clamp(+pr.po || 0, 0, 2) | 0;
    if (HELI) HELI.read(e, pr);
    if (BEASTS) BEASTS.read(e, pr);
    if (pr.rl && !e.rlAt) e.rlAt = now(); else if (!pr.rl) e.rlAt = 0;
    e.emp = !!pr.em;
    const wasDead = e.dead; e.dead = !!pr.dd; if (wasDead && !e.dead) { e.pos.copy(e.tgt); e.model.root.rotation.x = 0; }
    if (WEAP[pr.w]) setModelGun(e.model, pr.w);
    e.dby = sanitizeDby(pr.dby);
    if (Array.isArray(pr.sh) && pr.sh[0] !== e.lastShot && pr.sh.length === 8) {
      e.lastShot = pr.sh[0];
      const w = WEAP[pr.sh[1]], a = new V3(+pr.sh[2], +pr.sh[3], +pr.sh[4]), b = new V3(+pr.sh[5], +pr.sh[6], +pr.sh[7]);
      if (w && [a.x, a.y, a.z, b.x, b.y, b.z].every(Number.isFinite)) {
        if (w.rocket) { const d = b.clone().sub(a); if (d.lengthSq() > 0.01) spawnRocket(e, w, a, d.normalize(), b, false); }
        else { tracer(a, b); waterHit(a, b); SFX.bullet(a, b, !underWater(b) && !ents.some(o => o !== e && !o.dead && Math.hypot(o.pos.x - b.x, o.pos.z - b.z) < 0.8)); }
        sfxShot(w, a); SFX.cycle(w, a); e.flashT = 0.05; e.kick = 1;
      }
    }
    syncNades(e, pr);
    if (Array.isArray(pr.hits) && me && Net.me) {
      for (const h of pr.hits) {
        if (!Array.isArray(h)) continue;
        const seq = +h[0] || 0; if (seq <= e.lastHit) continue;
        e.lastHit = Math.max(e.lastHit, seq);
        if (HELI && HELI.gotHit(h[1], e, +h[2] || 0) || BEASTS && BEASTS.gotHit(h[1], e, +h[2] || 0)) continue;
        const to = h[1] === Net.me ? me : match.host ? ents.find(x => x.kind === 'bot' && x.id === h[1]) : null;   // me, or a bot this phone runs
        if (to && !to.dead) { const at = h.length >= 7 && h.slice(4, 7).every(Number.isFinite) ? new V3(h[4], h[5], h[6]) : null; applyDamage(to, clamp(+h[2] || 0, 0, 300), e.id, at || e.pos, !!h[3], at ? 'nade' : false); }
      }
    }
  }
  for (let i = ents.length - 1; i >= 0; i--) { const e = ents[i]; if (e.kind === 'remote' && !e.bot && !alive.has(e.id)) { wentAway(e); e.remove(); } }
  syncBots();
}
/* ---------------- bots in Team Deathmatch ----------------
   Up to four soldiers a side. match.def.nb = how many bots each team may have; real players come first, so a bot steps
   out when its team is full and comes back when there is room again (balanceBots).
   Online, one phone runs all the bots: first the one that started the match, and when that phone leaves or goes quiet, the
   next one takes over where it left off. It sends them in its presence field bo; everyone else draws them like any other
   player (kind 'remote', bot true). If two phones ever run bots at once (one was cut off for a while), beats() says whose count.
   A bot's id ('bA0' to 'bB3') says its team and place, and botSpec works out who that is, the same on every phone. */
const botId = (team, i) => 'b' + team + i;
function botSpec(def, team, i) {
  const mates = C.characters.filter(c => c.id !== def.hc), c = team === def.ht ? mates[i] : null;   // the starter's brothers
  const q = c ? { name: c.name, ch: c.id, cls: c.cls } : C.bots[i % C.bots.length];
  return { id: botId(team, i), name: q.name + ' (bot)', ch: q.ch, cls: q.cls, team, bot: true };
}
// who an id belongs to, also a bot that has stepped out since (its grenade may still go off)
const whoIs = id => ents.find(e => e.id === id) || (match.def.mode === 'team' && /^b[AB][0-3]$/.test(id) ? botSpec(match.def, id[1], +id[2]) : null);
const botCounts = () => S.tm === 'B' ? [S.be, S.bf] : [S.bf, S.be];   // bots for Team 1 and Team 2, from my menu
const roomFor4 = (nb, people) => Math.max(0, Math.min(nb, TEAM_MAX - people));
// which bots a team gets, given the characters its real players use: no doubles as long as there is a choice
function botSlots(def, team, n, taken) {
  return [0, 1, 2, 3].slice(0, team === def.ht ? 3 : 4).map(i => ({ i, dbl: taken.includes(botSpec(def, team, i).ch) ? 1 : 0 }))
    .sort((a, b) => a.dbl - b.dbl || a.i - b.i).slice(0, n).map(q => q.i);
}
function balanceBots() {
  match.balAt = now();
  ['A', 'B'].forEach((team, t) => {
    const people = ents.filter(e => !e.bot && e.team === team).map(e => e.ch).concat(coming(team)), n = roomFor4(match.def.nb[t], people.length);
    const have = ents.filter(e => e.bot && e.team === team);
    if (have.length === n) return;
    const want = botSlots(match.def, team, n, people).map(i => botId(team, i));
    if (have.length > n) {
      const flag = e => match.ctf && CTF.flagOf(e) ? 1 : 0;   // whoever carries a flag goes last
      const out = have.sort((a, b) => flag(a) - flag(b) || want.includes(a.id) - want.includes(b.id) || b.dead - a.dead).slice(0, have.length - n);
      out.forEach(e => {   // whoever eliminated that bot keeps the points
        match.gone[foeOf(team)] += deathsOf(e); for (const k in e.dby) if (k !== '_') match.gone.by[k] = (match.gone.by[k] || 0) + e.dby[k];
        e.remove();
      });
    } else for (const id of want) {
      if (have.length >= n) break;
      if (have.some(e => e.id === id)) continue;
      const e = new Ent({ ...botSpec(match.def, team, +id[2]), kind: 'bot' }); e.bot = true; e.ai = { t: 0, strafe: 1, stuck: 0 };
      ents.push(e); have.push(e); e.setTag(teamColor(e));
      respawn(e, match.def.t > Date.now() ? startSpot(team, TEAM_MAX - have.length) : null);
    }
  });
}
// characters of the squad mates in the lobby who are about to be brought into this match
function coming(team) {
  if (match.practice || Date.now() > match.def.t) return [];
  const lobby = otherPeers().filter(p => p.presence.st === 'lobby' && CHAR[p.presence.ch] && !ents.some(e => e.id === p.peer)).sort((a, b) => a.peer < b.peer ? -1 : 1);
  return lobby.slice(0, Math.max(0, SQUAD - ents.filter(e => !e.bot).length)).map(p => p.presence).filter(pr => (pr.tm === 'B' ? 'B' : 'A') === team).map(pr => pr.ch);
}
// everyone starts on a spot of their own: real players from the first one on, bots from the last one back
const startSpot = (team, i) => { const p = world.map.teamSpawns[team]; return p[i % p.length]; };
function mySpot() {
  if (match.practice || !Net.me) return startSpot(S.tm, 0);
  const team = otherPeers().filter(p => (p.presence.tm === 'B' ? 'B' : 'A') === S.tm && (p.presence.mi || match.def.id) === match.def.id).map(p => p.peer);
  return startSpot(S.tm, team.filter(id => id < Net.me).length);
}
function addBotHit(to, dmg, head, blast, by) {
  const t = now(), L = match.botHits; L.push({ t, h: [++match.botHitN, to, dmg, (head ? 1 : 0) + (blast ? 2 : 0) + (blast === 'nade' ? 4 : 0), by] });
  while (L.length > 40 || L.length && t - L[0].t > 1.5) L.shift();
}
/* what the other phones need to draw the bots and to be hit by them. Numbers are whole (centimetres, hundredths) to keep it small:
   t term, q counter, a 1 = heard nobody lately, g points kept from soldiers who left, k who eliminated somebody, h hits,
   f the flags and captures (ctf.js),
   b per bot [place 0-7, x, y, z, yaw, pitch, health, 1 out + 2 moving + 4 reloading, weapon in hand, shots fired, where the last one went x y z, times eliminated by each of k] */
function botState() {
  const cm = v => Math.round(v * 100), k = [], b = [], t = now();
  for (const e of ents) if (e.bot) for (const id in e.dby) if (e.dby[id] && !k.includes(id)) k.push(id);
  for (const e of ents) if (e.bot) {
    const s = e.shotTo || e.pos;
    b.push([(e.team === 'B' ? 4 : 0) + +e.id[2], cm(e.pos.x), cm(e.pos.y), cm(e.pos.z), cm(angDiff(0, e.yaw)), cm(e.pitch), Math.round(e.hp), (e.dead ? 1 : 0) + (e.moving ? 2 : 0) + (e.reloadUntil > t ? 4 : 0) + (tubeEmpty(e) ? 8 : 0), e.w,
      e.shotN || 0, cm(s.x), cm(s.y), cm(s.z), ...k.map(id => e.dby[id] || 0)]);
  }
  const G = match.gone, h = match.botHits.filter(x => t - x.t < 1.5).map(x => x.h);
  const ids = {}; for (const id in G.ids) ids[id] = G.ids[id].slice(0, 2);
  return { t: match.term, q: match.botQ = (match.botQ || 0) + 1, a: alone() ? 1 : 0, g: [G.A, G.B, ids, G.by], k, b, ...(h.length ? { h } : null), ...(match.ctf ? { f: CTF.out() } : null) };
}
/* points made on soldiers who left stay on the board: gone.A and gone.B (gone.by = who made them, for bots that stepped out), plus gone.ids = [team, times eliminated] for a real
   player who may only have lost the connection. The phone running the bots keeps the list, the others copy it */
const deathsOf = e => { let n = 0; for (const k in e.dby) if (k !== '_') n += e.dby[k]; return n; };
function wentAway(e) { if (match.def.mode === 'team' && deathsOf(e)) match.gone.ids[e.id] = [e.team, deathsOf(e), now()]; }
function cameBack(e) {   // back with the same count = was only cut off; back with less = a fresh start, so the old points are kept for good
  const g = match.gone.ids[e.id]; if (!g) return;
  delete match.gone.ids[e.id]; if (deathsOf(e) < g[1]) match.gone[foeOf(g[0])] += g[1];
}
function goneScore(team) {
  const G = match.gone; let n = G[team];
  for (const id in G.ids) if (foeOf(G.ids[id][0]) === team && !ents.some(e => e.id === id)) n += G.ids[id][1];
  return n;
}
function runBots(term) {   // this phone runs the bots from here on; whatever was drawn so far carries on from where it stands
  match.host = true; match.hostId = Net.me; match.term = term; match.botHits = []; match.botHitN = 0;
  for (const e of ents) if (e.bot && e.kind === 'remote') {
    e.kind = 'bot'; e.ai = { t: 0, strafe: 1, stuck: 0 }; e.pos.copy(e.tgt); e.vel.set(0, 0, 0); e.hp = e.dead ? 0 : clamp(e.hpShown || 100, 1, 100);
    e.w = Math.max(0, e.weps.indexOf(e.model.gunId)); e.ammo = e.weps.map(id => WEAP[id].mag); e.reloadUntil = 0; e.rlAt = 0; e.nextFire = 0;
    e.respawnAt = now() + 1.5; e.lastHurt = now(); e.shotN = e.lastShot || 0; e.shotTo = null;
  }
  for (const b of NADES.live) if (b.owner.bot) b.local = true;   // their grenades in the air hurt from here now
  balanceBots(); sendPresence(true);
}
function dropBots() {      // another phone runs them now
  match.host = false; match.botHits = [];
  for (const e of ents) if (e.kind === 'bot') { e.kind = 'remote'; e.tgt.copy(e.pos); e.tyaw = e.yaw; e.hpShown = e.hp; e.lastShot = e.shotN || 0; e.reloadUntil = 0; e.ads = false; }
  for (const b of NADES.live) if (b.owner.bot) b.local = false;
}
/* Two phones that both run the bots: one of them was cut off or asleep. The one that kept hearing the others counts, then the one
   with more points (they only ever go up, so nobody loses any), then the later one */
const beats = (x, y) => x.a !== y.a ? x.a < y.a : x.n !== y.n ? x.n > y.n : x.t !== y.t ? x.t > y.t : x.id < y.id;
const alone = () => now() - (match.aloneAt || -99) < 4;
function claimOf(id, o) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.b) || !(+o.t > 0)) return null;
  const n = v => clamp(+v || 0, 0, 999) | 0, k = Array.isArray(o.k) ? o.k : [], g = Array.isArray(o.g) ? o.g : [];
  let pts = n(g[0]) + n(g[1]);
  for (const q of o.b.slice(0, 8)) if (Array.isArray(q)) k.forEach((who, i) => { if (who !== '_') pts += n(q[13 + i]); });
  if (match.ctf) pts += 1000 * CTF.points(o.f);   // captures count first
  return { id, o, t: Math.min(+o.t, 1e6), a: o.a ? 1 : 0, n: pts };
}
function syncBots() {
  if (match.def.mode !== 'team') return;
  const id = match.def.id, t = now(), here = otherPeers().filter(p => p.presence.mi === id), seen = match.lastPr;
  if (t - (match.syncAt || t) > 1) match.botAt = match.heardAt = match.aloneAt = match.wokeAt = t;   // this phone itself was asleep: listen first, before calling the others quiet
  match.syncAt = t;
  let c = null, top = match.term;   // the claim to run the bots that counts, among phones heard in the last second
  for (const p of here) {
    let h = seen.get(p.peer); if (!h || h.pr !== p.presence) { seen.set(p.peer, h = { pr: p.presence, at: t }); match.heardAt = t; }
    const q = t - h.at < 1 && claimOf(p.peer, p.presence.bo); if (!q) continue;
    top = Math.max(top, q.t); if (!c || beats(q, c)) c = q;
  }
  match.term = match.host ? match.term : top;
  if (match.host) {
    if (t - (match.heardAt || 0) > 2) match.aloneAt = t;
    const mine = { id: Net.me, t: match.term, a: alone() ? 1 : 0, n: match.gone.A + match.gone.B + ents.reduce((a, e) => a + (e.bot ? deathsOf(e) : 0), 0) + (match.ctf ? 1000 * CTF.points(CTF.out()) : 0) };
    if (c && beats(c, mine)) dropBots();
    else { if (t - (match.balAt || 0) > 0.5 && !match.over) balanceBots(); return; }
  }
  if (c && c.o !== match.bo) { const fresh = c.id !== match.hostId || c.t !== match.hostTerm; match.bo = c.o; match.hostTerm = c.t; match.hostId = c.id; match.botAt = t; drawBots(c.o, fresh); }
  if (match.over) return;
  // nobody has moved them for a while: the players in line take over, one after the other
  const line = here.filter(p => p.peer !== match.hostId && p.peer < Net.me).length, left = match.hostId && !here.some(p => p.peer === match.hostId);
  if (Net.me && t - (match.botAt || match.startLocal) > (left ? 0.3 : match.hostId ? 3 : 5) + 1.2 * line) runBots(match.term + 1);
}
// the bots as the other phone sent them
function drawBots(o, fresh) {
  const num = v => Number.isFinite(+v) ? +v : 0, m = v => clamp(num(v) / 100, -500, 500), here = new Set(), k = Array.isArray(o.k) ? o.k.slice(0, 40).map(String) : [];
  if (Array.isArray(o.g)) {
    match.gone.A = clamp(num(o.g[0]) | 0, 0, 999); match.gone.B = clamp(num(o.g[1]) | 0, 0, 999); match.gone.by = sanitizeDby(o.g[3]);
    const ids = {}, old = match.gone.ids; match.gone.ids = ids;
    for (const id in old) if (now() - (old[id][2] || 0) < 3) ids[id] = old[id];   // left a moment ago, and the other phone may not know yet
    if (o.g[2] && typeof o.g[2] === 'object') for (const id in o.g[2]) { const v = o.g[2][id]; if (Array.isArray(v)) ids[id] = [v[0] === 'B' ? 'B' : 'A', clamp(num(v[1]) | 0, 0, 999)]; }
  }
  if (match.ctf) {
    const c = match.ctf.caps, A = c.A, B = c.B, f = Array.isArray(o.f) ? o.f : [];
    // once it's over only a capture from the very last moment still counts, not the older score of a phone that was asleep
    if (!match.over || Math.max(A, B) < match.def.ctf && num(f[2]) >= A && num(f[3]) >= B) CTF.read(o.f, fresh || now() - (match.wokeAt || -99) < 1);
    if (match.over && (c.A !== A || c.B !== B)) showResult();
  }
  for (const q of o.b.slice(0, 8)) {
    if (!Array.isArray(q) || !(q[0] >= 0 && q[0] < 8)) continue;
    const team = q[0] > 3 ? 'B' : 'A', id = botId(team, q[0] & 3), out = !!(q[7] & 1), dby = {};
    k.forEach((who, i) => { const n = clamp(num(q[13 + i]) | 0, 0, 999); if (n) dby[who] = n; });
    here.add(id);
    let e = ents.find(x => x.id === id);
    if (!e) {
      e = new Ent({ ...botSpec(match.def, team, q[0] & 3), kind: 'remote' }); e.bot = true;
      e.pos.set(m(q[1]), m(q[2]), m(q[3])); e.yaw = num(q[4]) / 100; e.seen = { ...dby }; e.lastShot = q[9]; e.dead = out;
      ents.push(e); e.setTag(teamColor(e));
    }
    e.tgt.set(m(q[1]), m(q[2]), m(q[3])); e.tyaw = num(q[4]) / 100; e.pitch = clamp(num(q[5]) / 100, -1.5, 1.5);
    e.hpShown = num(q[6]); e.moving = !!(q[7] & 2); if (!(q[7] & 4)) e.rlAt = 0; else if (!e.rlAt) e.rlAt = now();
    e.emp = !!(q[7] & 8);
    if (e.dead && !out) { e.pos.copy(e.tgt); e.model.root.rotation.x = 0; }
    e.dead = out; e.dby = dby;
    const w = WEAP[e.weps[q[8] ? 1 : 0]]; setModelGun(e.model, w.id);
    if (q[9] !== e.lastShot && !fresh) {
      const a = muzzleWorld(e), b = new V3(m(q[10]), m(q[11]), m(q[12]));
      if (w.rocket) { const d = b.clone().sub(a); if (d.lengthSq() > 0.01) spawnRocket(e, w, a, d.normalize(), b, false); }
      else { tracer(a, b); waterHit(a, b); SFX.bullet(a, b, !underWater(b) && !ents.some(x => x !== e && !x.dead && Math.hypot(x.pos.x - b.x, x.pos.z - b.z) < 0.8)); }
      sfxShot(w, a); SFX.cycle(w, a); e.flashT = 0.05; e.kick = 1;
    }
    e.lastShot = q[9];
  }
  for (let i = ents.length - 1; i >= 0; i--) if (ents[i].bot && !here.has(ents[i].id)) ents[i].remove();
  // hits on me
  const hits = Array.isArray(o.h) ? o.h.filter(Array.isArray) : [];
  if (fresh) match.botHitN = hits.reduce((a, h) => Math.max(a, num(h[0])), 0);
  else for (const h of hits) {
    if (num(h[0]) <= match.botHitN) continue;
    match.botHitN = num(h[0]); const by = ents.find(e => e.bot && e.id === h[4]);
    if (HELI && HELI.gotHit(h[1], by, num(h[2])) || BEASTS && BEASTS.gotHit(h[1], by, num(h[2]))) continue;
    if (h[1] !== Net.me || me.dead) continue;
    applyDamage(me, clamp(num(h[2]), 0, 300), String(h[4]).slice(0, 4), by ? by.pos : null, !!(h[3] & 1), h[3] & 4 ? 'nade' : !!(h[3] & 2));
  }
}
/* what voice chat needs to know: who is in the lobby or in which match, teams, and where everyone is.
   rel = where a player stands seen from the camera (right, up, back), so a voice comes from the right direction */
const _vv = new V3();
function voiceScene() {
  const inM = state === 'play' && match && !match.practice && !match.over && me;
  const peers = otherPeers().map(p => {
    const pr = p.presence, e = inM && ents.find(x => x.id === p.peer), pos = e ? [e.pos.x, e.pos.y, e.pos.z] : Array.isArray(pr.p) ? pr.p.map(Number) : null;
    return {
      id: p.peer, n: String(pr.n || 'Soldier').slice(0, 14), vc: +pr.vc || 0, vk: typeof pr.vk === 'string' ? pr.vk : '', team: pr.tm === 'B' ? 'B' : 'A',
      key: pr.mi && pr.st === 'play' ? 'm:' + pr.mi : 'lobby', pos,
      rel: inM && pos ? _vv.set(pos[0], pos[1] + 1.5, pos[2]).applyMatrix4(camera.matrixWorldInverse).toArray() : null,
    };
  });
  return { key: inM ? 'm:' + match.def.id : 'lobby', mode: inM ? match.def.mode : null, rule: inM ? match.def.vr : null, team: S.tm, pos: inM ? [me.pos.x, me.pos.y, me.pos.z] : null, peers };
}
function sanitizeDby(d) { const o = {}; if (d && typeof d === 'object') for (const k in d) { const v = +d[k]; if (Number.isFinite(v) && v >= 0 && v < 999) o[k] = v | 0; } return o; }

/* ---------------- match flow ---------------- */
let state = 'menu', paused = false, match = null, menuModels = [];
function teamColor(e) {
  if (e === me) return '#ffb347';
  if (match && match.def.mode === 'team') return e.team === me.team ? '#4aa8ff' : '#ff4a3d';
  return '#ff4a3d';
}
function refreshTags() { for (const e of ents) if (e !== me) e.setTag(teamColor(e)); }
function clearEnts() { while (ents.length) ents[0].remove(); me = null; rockets.forEach(r => scene.remove(r.m)); rockets.length = 0; drops.forEach(d => scene.remove(d.g)); drops.length = 0; NADES.clear(); }

function startMatch(def, practice, first) {   // first: this phone started the match (it runs the bots)
  audioInit();
  clearMenuScene(); clearEnts();
  buildMap(def.map);
  match = { def, practice, over: false, startLocal: now(), host: false, hostId: null, term: 0, botHits: [], botHitN: 0, gone: { A: 0, B: 0, ids: {}, by: {} }, lastPr: new Map() };
  if (def.ctf) { match.ctf = CTF.fresh(); CTF.start(); }
  me = new Ent({ id: practice ? 'me' : (Net.me || 'me'), name: S.name || 'You', ch: S.ch, team: S.tm, kind: 'me' });
  ents.push(me);
  const team = def.mode === 'team', early = def.t > Date.now();
  if (practice && !team) {
    const others = C.characters.filter(c => c.id !== S.ch);
    others.slice(0, 3).forEach((c, i) => { const b = new Ent({ id: 'bot' + i, name: c.name + ' (bot)', ch: c.id, kind: 'bot' }); b.ai = { t: 0, strafe: 1, stuck: 0 }; ents.push(b); });
  }
  if (HELI) HELI.reset();
  if (BEASTS) BEASTS.reset();
  ents.forEach(e => respawn(e, team && early ? mySpot() : null));
  me.model.root.visible = S.tp;
  setViewGun(me.weps[0]);
  refreshTags();
  Net.hits = []; Net.sh = null; Net.gr = []; NADES.warm();
  if (window.VB_INTRO) VB_INTRO();   // never leave the title screen over a match
  MUSIC.stop();
  if (document.activeElement && document.activeElement.tagName === 'INPUT') document.activeElement.blur();   // the keyboard goes, and Safari puts the page back in place
  window.scrollTo(0, 0);
  state = 'play'; paused = false; menuOffset = false; resize(); stayAwake();
  $('menu').classList.add('hide'); $('hud').classList.remove('hide'); $('results').classList.add('hide'); $('pause').classList.add('hide');
  $('hpWho').textContent = (S.name || 'You') + ' · ' + CHAR[S.ch].name + (team ? ' · ' + teamName(S.tm) : '');
  $('feed').innerHTML = '';
  if (team && practice) { match.host = true; balanceBots(); } else if (team && first) runBots(1);
  showTouch(); checkRotate(); if (touchState.reset) { touchState.reset(); setTimeout(touchState.rest, 300); }
  try { if (isTouch && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {}); } catch (e) {}
  sendPresence(true);
}
// phones count only touches as use: with a controller, or waiting in the lobby, the screen went dark and the player dropped out
let wake = null, awakeT = 0;
function stayAwake() {
  awakeT = Date.now();
  if (!navigator.wakeLock || document.hidden || (wake && !wake.released)) return;
  navigator.wakeLock.request('screen').then(l => { if (wake && !wake.released) l.release().catch(() => {}); else wake = l; }).catch(() => {});
}
document.addEventListener('visibilitychange', () => { if (AC) stayAwake(); });   // the phone takes it back whenever the game is left
for (const k of ['touchend', 'click']) addEventListener(k, () => { if (AC) stayAwake(); }, true);   // Safari only gives it after a finger came up
setInterval(() => { if (state === 'menu' && wake && !wake.released && Date.now() - awakeT > 600000) wake.release().catch(() => {}); }, 30000);   // put down in the lobby and forgotten: ten minutes, then it may go dark
function newMatchDef(practice) {
  // more soldiers make more kills: teamKills is for 2 against 2 and grows with the match, in steps of 5 (4 against 4 = twice as many)
  const base = { id: Math.random().toString(36).slice(2, 8), map: S.map, mode: S.mode === 'ffa' ? 'ffa' : 'team', t: Date.now() + 4000, dur: R.minutes * 60, vr: S.vr, bl: S.bl,
    ...(S.mode !== 'ffa' ? { nb: botCounts(), ht: S.tm, hc: S.ch } : null) };   // bots per team, and whose brothers the friendly ones are
  if (S.mode === 'ctf') return { ...base, dur: (R.flagMinutes || R.minutes) * 60, ctf: R.flagCaptures || 3, lim: 999 };   // lim: kills don't end it
  const nb = botCounts(), sides = [S.tm, ...(practice ? [] : otherPeers().filter(p => p.presence.st === 'lobby').slice(0, SQUAD - 1).map(p => p.presence.tm === 'B' ? 'B' : 'A'))];
  const soldiers = ['A', 'B'].reduce((s, t, i) => { const n = sides.filter(x => x === t).length; return s + n + roomFor4(nb[i], n); }, 0);
  const lim = S.mode === 'team' ? Math.max(10, Math.round(R.teamKills * soldiers / 4 / 5) * 5) : R.ffaKills;
  return { ...base, lim };
}
function scores() {
  const rows = ents.map(e => ({ e, k: 0, d: Object.values(e.dby).reduce((a, b) => a + b, 0) }));
  for (const r of rows) { for (const o of ents) r.k += o.dby[r.e.id] || 0; r.k += match.gone.by[r.e.id] || 0; }
  rows.sort((a, b) => b.k - a.k || a.d - b.d);
  const team = { A: 0, B: 0 };   // counted from who was eliminated, so points stay when the one who made them leaves
  if (match.ctf) { team.A = match.ctf.caps.A; team.B = match.ctf.caps.B; for (const r of rows) r.f = match.ctf.by[r.e.id] || 0; rows.sort((a, b) => b.f - a.f || b.k - a.k || a.d - b.d); }
  else if (match.def.mode === 'team') { for (const e of ents) team[foeOf(e.team)] += deathsOf(e); team.A += goneScore('A'); team.B += goneScore('B'); }
  return { rows, team };
}
function scoreTable(sc) {
  const table = (rows, head) => `<table><thead><tr><th>${head}</th>${match.ctf ? '<th class="n">Flags</th>' : ''}<th class="n">Kills</th><th class="n">Deaths</th></tr></thead><tbody>${rows.map(r =>
    `<tr class="${r.e === me ? 'me' : ''}"><td>${esc(r.e.name)}${r.e.bot ? '' : ` <span style="color:var(--dim)">${esc(CHAR[r.e.ch].name)}</span>`}</td>${match.ctf ? `<td class="n">${r.f}</td>` : ''}<td class="n">${r.k}</td><td class="n">${r.d}</td></tr>`).join('')}</tbody></table>`;
  if (match.def.mode !== 'team') return table(sc.rows, 'Soldier');
  return `<div class="tmScores">${[me.team, foeOf(me.team)].map(t => `<div>${table(sc.rows.filter(r => r.e.team === t), `<b class="${sideCls(t)}">${teamName(t)} <i>${sc.team[t]}</i></b>`)}</div>`).join('')}</div>`;
}
const sideCls = t => t === me.team ? 'tmUs' : 'tmThem';   // your own team is always blue, the other one red, like the name tags
function endMatch() {
  if (match.over) return;
  match.over = true; SFX.cancel(); SFX.play('end', { v: 0.6, own: true, jit: 0 });
  showResult();
  $('results').classList.remove('hide'); $('pause').classList.add('hide');
  if (document.pointerLockElement) document.exitPointerLock();
  sendPresence(true);
}
function showResult() {
  const sc = scores(), isTeam = match.def.mode === 'team';
  let title;
  if (isTeam) title = sc.team.A === sc.team.B ? 'Draw' : ((sc.team.A > sc.team.B) === (me.team === 'A') ? 'Victory' : 'Defeat');
  else title = sc.rows[0] ? (sc.rows[0].e === me ? 'Victory' : esc(sc.rows[0].e.name) + ' wins') : 'Match over';
  $('resTitle').innerHTML = title + (isTeam ? ` <span style="font-size:22px">${[me.team, foeOf(me.team)].map(t => `<span class="${sideCls(t)}">${teamName(t)}: ${sc.team[t]}</span>`).join(' · ')}</span>` : '');
  $('resScores').innerHTML = scoreTable(sc); $('results').classList.toggle('team', isTeam);
}
function toMenu() {
  state = 'menu'; match = null; paused = false; SFX.cancel(); SFX.talk(false); MUSIC.play(); if (touchState.reset) touchState.reset();
  clearEnts();
  closeDeath(); renderMenu();   // the class may have changed during the match
  $('hud').classList.add('hide'); $('results').classList.add('hide'); $('pause').classList.add('hide'); $('rotate').classList.add('hide');
  $('menu').classList.remove('hide');
  if (document.pointerLockElement) document.exitPointerLock();
  buildMenuScene(IPHONE);   // an iPhone keeps only one big map: the squad's next round is mostly on the same one
  sendPresence(true); renderLobby();
}
function togglePause() {
  if (state !== 'play' || match.over) return;
  paused = !paused; putBack();
  if (touchState.reset) touchState.reset();
  $('pause').classList.toggle('hide', !paused);
  if (paused) { $('pauseScores').innerHTML = scoreTable(scores()); $('pause').classList.toggle('team', match.def.mode === 'team'); if (document.pointerLockElement) document.exitPointerLock(); }
}

/* ---------------- HUD ---------------- */
let hitT = 0, toastT = 0;
function hitMarker(head, kill) {
  const h = $('hit'); h.className = 'on' + (kill ? ' kill' : ''); hitT = 0.12;
  SFX.play(head ? 'head' : 'hit', { v: head ? 0.6 : 0.42, own: true });   // my bullet landing
}
function toast(t) { const el = $('toast'); el.textContent = t; el.className = 'on'; toastT = 1.4; }
function showCenter(h, p) { $('center').innerHTML = `<h2>${esc(h)}</h2><p>${esc(p || '')}</p>`; }
function hideCenter() { $('center').innerHTML = ''; }
function feedLine(html, mine) {
  const f = $('feed'), d = document.createElement('div'); if (mine) d.className = 'me'; d.innerHTML = html;
  f.prepend(d); while (f.children.length > 4) f.lastChild.remove();
  setTimeout(() => d.remove(), 6000);
}
function feed(killer, victim) {
  const c = e => match.def.mode === 'team' ? ' ' + sideCls(e.team) : '', nm = e => esc(e.name.replace(/ \(bot\)$/, ''));
  feedLine(killer ? `<span class="k${c(killer)}">${nm(killer)}</span><span class="x">✕</span><span class="v${c(victim)}">${nm(victim)}</span>` : `<span class="v${c(victim)}">${nm(victim)}</span><span class="x">${BEASTS && BEASTS.ate(victim) ? (victim.name === 'You' ? 'were' : 'was') + ' eaten by ' + BEASTS.ate(victim) : 'blew themselves up'}</span>`, killer === me || victim === me);
}
function checkFeed() {
  for (const v of ents) {
    for (const k in v.dby) {
      const n = v.dby[k], s = v.seen[k] || 0;
      if (n > s) {
        const killer = k === '_' ? null : whoIs(k);
        feed(killer, v);
        if (killer === me && v !== me) { toast('Eliminated ' + v.name); SFX.play('kill', { v: 0.75, own: true }); }
      }
    }
    v.seen = { ...v.dby };
  }
}
let hudCache = {};
// a live grenade close enough to hurt: an icon round the crosshair on the side it lies, faster and redder as the fuse runs out
function nadeWarning() {
  const el = $('nadeWarn'), w = me.dead || match.over ? null : NADES.threat(me, NADES.CFG.splash + 1.5);
  if (!w) { if (hudCache.nw) { hudCache.nw = false; el.className = ''; } return; }
  hudCache.nw = true; el.className = 'on' + (w.left < 1.4 ? ' hot' : '');
  const a = Math.atan2(-(w.b.p.x - me.pos.x), -(w.b.p.z - me.pos.z)) - me.yaw;   // 0 ahead, + to the left
  el.style.transform = `rotate(${(-a * 180 / Math.PI).toFixed(1)}deg)`; el.firstElementChild.style.transform = `translate(-50%,-50%) rotate(${(a * 180 / Math.PI).toFixed(1)}deg)`;
}
function setText(id, t) { if (hudCache[id] !== t) { hudCache[id] = t; $(id).textContent = t; } }
function updateHud(dt) {
  const w = me.wep, t = now();
  const hp = Math.max(0, Math.round(me.hp));
  if (hudCache.hp !== hp) {
    hudCache.hp = hp; $('hpFill').style.width = hp + '%'; $('hpN').textContent = hp;
    $('hp').className = 'hudp' + (hp < 35 ? ' low' : hp < 65 ? ' mid' : '');
  }
  $('lowhp').style.opacity = me.hp < 40 && !me.dead ? String((40 - me.hp) / 40) : '0';
  const rel = t < me.reloadUntil, n = me.ammo[me.w];
  setText('ammoN', String(n));
  setText('ammoM', '/ ' + w.mag);
  setText('ammoW', rel ? 'Reloading' : w.name);
  const ac = rel ? 'reloading' : n === 0 ? 'empty' : '';
  if (hudCache.ac !== ac) { hudCache.ac = ac; $('ammo').className = ac; }
  if (rel) $('rlFill').style.width = (100 * (1 - (me.reloadUntil - t) / w.reload)).toFixed(1) + '%';
  const ng = me.nades || 0;
  if (hudCache.ng !== ng) { hudCache.ng = ng; $('nadeN').textContent = ng; $('bNadeN').textContent = ng; $('nades').classList.toggle('none', !ng); $('bNade').classList.toggle('none', !ng); }
  nadeWarning();
  const st = String(me.stance || 0);
  if (hudCache.st !== st) { hudCache.st = st; $('bCrouch').dataset.st = st; }
  if (hudCache.am !== touchState.aimToggle) { hudCache.am = touchState.aimToggle; $('bAim').classList.toggle('on', touchState.aimToggle); }
  const sc = scores(), def = match.def;
  const left = Math.max(0, def.t + def.dur * 1000 - Date.now()) / 1000;
  setText('timer', `${(left / 60) | 0}:${String((left % 60) | 0).padStart(2, '0')}`);
  if (def.mode === 'team') { const foe = foeOf(me.team), nm = t => view.w < 800 ? teamName(t).replace('eam ', '') : teamName(t); setText('scoreL', nm(me.team) + ' · ' + sc.team[me.team]); setText('scoreR', sc.team[foe] + ' · ' + nm(foe)); }   // yours is always on the left
  else { const mine = sc.rows.find(r => r.e === me), top = sc.rows.find(r => r.e !== me); setText('scoreL', 'You ' + (mine ? mine.k : 0)); setText('scoreR', top ? top.k + ' ' + top.e.name.replace(/ \(bot\)$/, '').slice(0, 12) : ''); }
  const scoped = me.ads && w.scope && !tpView() && !me.dead;
  $('scope').style.display = scoped ? 'block' : 'none';
  vm.group.visible = !tpView() && !scoped && !me.dead && !me.lip && me.seat !== 1 && !window.VB_PCAM;
  // the crosshair opens to the real cone the next shot can land in
  const gap = 3 + Math.tan(spreadOf(me)) / Math.tan(camera.fov * Math.PI / 360) * (view.h / 2);
  const xh = $('xh').children; xh[0].style.top = (-gap - 8) + 'px'; xh[1].style.top = gap + 'px'; xh[2].style.left = (-gap - 8) + 'px'; xh[3].style.left = gap + 'px';
  $('xh').style.display = scoped || me.dead || me.seat === 1 ? 'none' : '';
  if (HELI) HELI.hud();
  if (CTF) CTF.hud(dt);
  if (BEASTS) BEASTS.hud(dt);
  if (hitT > 0) { hitT -= dt; if (hitT <= 0) $('hit').className = ''; }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').className = ''; }
  if (t < def.t / 1000 - (Date.now() / 1000 - t)) {} // (kept simple; countdown below)
  const pre = (def.t - Date.now()) / 1000;
  updateDeath(t);
  if (pre > 0) { if (def.ctf) showCenter(teamName(me.team), 'Bring their flag home\nstarts in ' + Math.ceil(pre)); else if (def.mode === 'team') showCenter(teamName(me.team), 'First to ' + def.lim + ' · starts in ' + Math.ceil(pre)); else showCenter(CHAR[S.ch].name + ' ready', 'Match starts in ' + Math.ceil(pre)); }
  else if ($('center').innerHTML) hideCenter();
  if (pre <= 0 && pre > -1.2 && !match.goShown) { match.goShown = true; toast('Fight!'); SFX.play('go', { v: 0.6, own: true, jit: 0 }); }
}

/* ---------------- death screen: pick a weapon class for the next life ----------------
   You can deploy once R.respawnSeconds have passed; R.classPickSeconds later you go back in on your own.
   A pick only marks the class: respawn() hands out its weapons. */
const dk = { on: false, at: 0, go: false, fire: false, lock: false, tilt: 0 };
const deathReady = () => dk.on && !paused && !match.over && now() - dk.at > 0.5;   // ignores taps still meant for the fight
function openDeath() {
  dk.on = true; dk.at = now(); dk.go = false; dk.fire = true; touchState.aimToggle = false;
  dk.lock = document.pointerLockElement === canvas; if (dk.lock) document.exitPointerLock();   // the mouse is needed to click a class
  $('deadBy').textContent = me.deathBy || '';
  $('deadCls').innerHTML = classCards(clsOf(S.ch)); markDeathClass();
  $('dead').classList.remove('hide'); $('hud').classList.add('dead');
  // tip the camera down so your fallen soldier shows between the score bar and the panel, not behind it
  const h = view.h, y = (56 + $('dead').offsetTop) / 2;
  dk.tilt = Math.atan(clamp(1 - 2 * y / h, 0, 0.8) * Math.tan(75 * Math.PI / 360));
}
function closeDeath() {
  $('hud').classList.remove('eaten'); if (!dk.on) return;
  dk.on = false; $('dead').classList.add('hide'); $('hud').classList.remove('dead');
  if (dk.lock && state === 'play' && !paused && !match.over) lockMouse();
}
function markDeathClass() {
  const cur = clsOf(S.ch);
  for (const b of $('deadCls').children) b.setAttribute('aria-pressed', !!cur && b.dataset.cls === cur.id);
  $('deadBlurb').textContent = cur ? cur.blurb : '';
}
function moveDeathClass(dx, dy) {
  const all = C.classes || [], n = all.length, cur = clsOf(S.ch); if (!n || !(dx || dy)) return;
  let i = Math.max(0, all.indexOf(cur));
  if (dx) i = (i + dx + n) % n;
  if (dy && all[i + 4 * dy]) i += 4 * dy;   // the grid is four across
  pickClass(all[i].id); markDeathClass();
}
// true when the key was for the death screen
function deathKey(ev) {
  if (!dk.on || paused || match.over) return false;
  const nav = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.code], num = /^Digit([1-9])$/.exec(ev.code);
  if (!nav && !num && ev.code !== 'Enter') return false;
  ev.preventDefault();
  if (ev.repeat || !deathReady()) return true;
  if (nav) moveDeathClass(nav[0], nav[1]);
  else if (num) { const k = (C.classes || [])[num[1] - 1]; if (k) { pickClass(k.id); markDeathClass(); } }
  else dk.go = true;
  return true;
}
// controller and shared buttons, once a frame: D-pad picks; jump or a fresh pull of the trigger deploys
function deathInput(i) {
  if (deathReady()) {
    moveDeathClass(i.nx, i.ny);
    if (i.jump) dk.go = true;
    if (i.fire && !dk.fire) { dk.go = true; me.trigHeld = true; }   // that pull should not also fire the first shot
  }
  dk.fire = i.fire;
}
function setupDeath() {
  $('dead').addEventListener('mousedown', ev => ev.preventDefault());   // no focus on the cards, so Space and Enter can't press an old one
  $('deadCls').addEventListener('click', ev => { const b = ev.target.closest('[data-cls]'); if (b && deathReady()) { pickClass(b.dataset.cls); markDeathClass(); } });
  $('deploy').addEventListener('click', () => { if (deathReady()) dk.go = true; });
}
function updateDeath(t) {
  if (!me.dead || match.over) { closeDeath(); return; }
  if (!dk.on) { const eaten = !!BEASTS && BEASTS.dinner; $('hud').classList.toggle('eaten', eaten); if (eaten) return; openDeath(); }
  const wait = Math.ceil(me.respawnAt - t), auto = Math.max(0, me.autoAt - t);
  setText('deployT', wait > 0 ? (dk.go ? 'Deploying in ' : 'Deploy in ') + wait : 'Deploy now');
  setText('deployS', wait > 0 || !R.classPickSeconds ? '' : 'Auto in ' + Math.ceil(auto));
  setText('deadKeys', padActive ? 'D-pad to choose, A to deploy' : isTouch ? 'Tap a class, then Deploy' : 'Click a class or press 1 to ' + (C.classes || []).length + ', then Space');
  $('deploy').classList.toggle('wait', wait > 0);
}

/* ---------------- menu ---------------- */
// class cards (lobby and death screen): name, side view of the primary gun (guns/pic_<weapon>.webp), weapon names
const classCards = cur => (C.classes || []).map(k => `<button class="clsc" data-cls="${k.id}" aria-pressed="${!!cur && k.id === cur.id}"><b>${esc(k.name)}</b><img src="${WEAP[k.primary].pic || 'guns/pic_' + k.primary + '.webp'}" alt="" onerror="this.remove()"><span>${esc(WEAP[k.primary].name)} + ${esc(WEAP[k.secondary].name)}</span></button>`).join('');
function pickClass(id) { if (!CLASS[id]) return; S.cls = Object.assign({}, S.cls, { [S.ch]: id }); save('cls'); sendPresence(true); }
function renderMenu() {
  $('name').value = S.name;
  $('chars').innerHTML = C.characters.map(c => `<button class="card" data-ch="${c.id}" aria-pressed="${c.id === S.ch}"><img src="${c.portrait || 'soldiers/portrait_' + c.id + '.jpg'}" alt="" loading="lazy" onerror="this.remove()"><b>${esc(c.name)}</b><span>${esc(c.build || '')}</span><div class="sw" style="background:linear-gradient(90deg,${c.look.hair || c.look.cap},${c.look.beard},${c.look.camo[2]})"></div></button>`).join('');
  const cur = clsOf(S.ch);
  $('classes').innerHTML = classCards(cur);
  $('clsBlurb').textContent = cur ? cur.blurb + (cur.id === CHAR[S.ch].cls ? ' (' + CHAR[S.ch].name + "'s own)" : '') : '';
  // map cards: a picture of the map (maps/thumb_<id>.jpg) over its sky colours, darkened at the bottom for the text
  $('maps').innerHTML = C.maps.map(m => `<button class="mapc" data-map="${m.id}" aria-pressed="${m.id === S.map}" style="background-image:linear-gradient(180deg,rgba(0,0,0,0) 28%,rgba(0,0,0,.82)),url(${m.thumb || 'maps/thumb_' + m.id + '.jpg'}),linear-gradient(180deg,${m.sky[1]},${m.sky[2]} 55%,${m.ground})"><b${m.nameSize ? ` style="font-size:${m.nameSize}em"` : ''}>${esc(m.name)}</b><span>${esc(m.blurb)}</span></button>`).join('');
  ['mFfa', 'mTeam', 'mCtf'].forEach(id => $(id).setAttribute('aria-pressed', $(id).dataset.mode === S.mode));
  $('mCtf').classList.toggle('hide', !flagMaps.length); $('mCtfMap').textContent = flagMaps.map(m => m.name).join(', ') + ' only';
  renderTeams();
  if (!$('botLv').firstChild) $('botLv').innerHTML = C.botLevels.map((l, i) => `<button data-bl="${i + 1}" aria-label="Bot difficulty ${i + 1}: ${esc(l.name)}"><b>${i + 1}</b><span>${esc(l.name)}</span></button>`).join('');
  for (const b of $('botLv').children) b.setAttribute('aria-pressed', +b.dataset.bl === S.bl);
  $('blNote').textContent = S.mode === 'ffa' ? 'For Practice vs bots' : 'For the bots on both teams';
  ['vrNear', 'vrAll'].forEach(id => { $(id).setAttribute('aria-pressed', $(id).dataset.vr === S.vr); $(id).classList.toggle('hide', S.mode !== 'ffa'); });
  $('vrTeam').classList.toggle('hide', S.mode === 'ffa');
  $('sfxVol').value = S.vol; if ($('musVol')) $('musVol').value = S.mus; $('sens').value = S.sens; $('padSens').value = S.padSens; $('invert').checked = S.invert; $('startTp').checked = S.tp; $('hq').checked = S.hq;
}
/* Team Deathmatch and Capture The Flag in the lobby: who stands on which team. It also shows when a squad mate has it picked, because whoever
   presses Start brings everyone along and you should have chosen your side by then */
function renderTeams() {
  const mine = S.mode !== 'ffa', peers = otherPeers().filter(p => p.presence.st === 'lobby');
  const lead = mine ? null : peers.map(p => p.presence).find(pr => Array.isArray(pr.lb));
  $('teamBox').classList.toggle('hide', !mine && !lead);
  $('botRow').classList.toggle('hide', !mine);
  if (!mine && !lead) return;
  const nb = mine ? botCounts() : lead.lb.map(n => clamp(+n || 0, 0, TEAM_MAX) | 0), def = { ht: (mine ? S.tm : lead.tm) === 'B' ? 'B' : 'A', hc: mine ? S.ch : lead.ch };
  ['A', 'B'].forEach((t, i) => {
    const who = [...(S.tm === t ? [{ n: S.name || 'You', ch: S.ch, me: true }] : []), ...peers.filter(p => (p.presence.tm === 'B' ? 'B' : 'A') === t).map(p => ({ n: String(p.presence.n || 'Soldier').slice(0, 14), ch: p.presence.ch }))].slice(0, TEAM_MAX);
    const bots = botSlots(def, t, roomFor4(nb[i], who.length), who.map(w => w.ch)).map(k => botSpec(def, t, k).name.replace(/ \(bot\)$/, ''));
    const rows = [...who.map(w => `<span class="${w.me ? 'you' : ''}">${esc(w.n)}${w.me && S.name ? ' (you)' : ''}</span>`), ...bots.map(n => `<span class="bot">${esc(n)} <i>bot</i></span>`)];
    while (rows.length < TEAM_MAX) rows.push('<span class="open">Open</span>');
    const b = $('t' + t), html = `<b>${teamName(t)}</b>${rows.join('')}`;
    b.setAttribute('aria-pressed', S.tm === t); if (b._html !== html) { b._html = html; b.innerHTML = html; }
  });
  [['bf', 3], ['be', TEAM_MAX]].forEach(([k, max]) => { $(k + 'N').textContent = S[k]; $(k + 'Less').disabled = S[k] <= 0; $(k + 'More').disabled = S[k] >= max; });
  const rule = 'Bring the enemy flag to your own to score. Your flag has to be at home, and the first team to ' + (R.flagCaptures || 3) + ' wins. ';
  const t = mine ? (S.mode === 'ctf' ? rule : '') + (peers.length ? 'Real players come first: a bot steps out when its team already has four. Whoever presses Start sets the map, the bots and how good they are.' : '') : String(lead.n || 'A squad mate').slice(0, 14) + (lead.lf ? ' has Capture The Flag picked. ' : ' has Team Deathmatch picked. ') + 'Choose your team.';
  if ($('teamNote').textContent !== t) $('teamNote').textContent = t;
}
function renderLobby() {
  if (state !== 'menu') return;
  renderTeams();
  const list = $('lobbyList'), VC = window.VB_VOICE;
  const peers = otherPeers();
  const rows = [`<li><span class="you">${esc(S.name || 'You')} (you)</span><span>${esc(CHAR[S.ch].name)}${clsOf(S.ch) ? ' · ' + esc(clsOf(S.ch).name) : ''}${!$('teamBox').classList.contains('hide') ? ' · ' + teamName(S.tm) : ''}${VC ? VC.selfBadge() : ''}</span></li>`];
  for (const p of peers) {
    const pr = p.presence, ch = CHAR[pr.ch];
    rows.push(`<li><span>${esc(String(pr.n || 'Soldier').slice(0, 14))}</span><span>${esc(ch ? ch.name : '')}${CLASS[pr.cl] ? ' · ' + esc(CLASS[pr.cl].name) : ''} · ${pr.st === 'play' ? 'in a match' : 'in lobby'}${!$('teamBox').classList.contains('hide') || pr.m && pr.m.mode === 'team' ? ' · ' + teamName(pr.tm) : ''}${VC ? VC.badge(p.peer) : ''}</span></li>`);
  }
  const html = rows.join(''); if (list._html !== html) { list._html = html; list.innerHTML = html; }   // unchanged rows stay put, so a tap on one lands
  if (Net.room) setNet(Net.on ? (peers.length ? `${peers.length + 1} of 4 soldiers here. Whoever presses Start brings everyone in the lobby into the match.` : 'Online. Waiting for your squad to open the game…') : 'Reconnecting…', Net.on);
  // running match to join?
  const live = peers.map(p => p.presence).filter(pr => pr.m && pr.st === 'play' && MAPS[pr.m.map] && typeof pr.m.t === 'number' && pr.m.t + pr.m.dur * 1000 > Date.now());
  const jb = $('joinBar');
  if (live.length) {
    const m = (live.find(pr => pr.m.id === live[0].m.id && pr.m.bl) || live[0]).m, isTeam = m.mode === 'team', inIt = live.filter(pr => pr.m.id === m.id), full = isTeam && inIt.length >= SQUAD; jb.classList.remove('hide');
    const names = t => inIt.filter(pr => (pr.tm === 'B' ? 'B' : 'A') === t).map(pr => String(pr.n || 'Soldier').slice(0, 14)).join(', ');
    $('joinTxt').textContent = `${String(live[0].n || 'Someone').slice(0, 14)} is playing ${MAPS[m.map].name} (${modeName(m)}).`
      + (full ? ` The match is full: ${SQUAD} of ${SQUAD} players.` : isTeam ? ['A', 'B'].map(t => names(t) ? ` ${teamName(t)}: ${names(t)}.` : '').join('') : '');
    $('joinBtn').classList.toggle('hide', full || isTeam); $('joinTeams').classList.toggle('hide', full || !isTeam);
    jb.dataset.m = JSON.stringify(m);
    // a new match brings the lobby along. Team Deathmatch has room for four real players: those in it plus the ones ahead of me in line
    const line = peers.filter(p => p.presence.st === 'lobby' && p.peer < Net.me).length;
    if (window.VB_INTRO && !joinedIds.has(m.id) && Date.now() - m.t < 8000 && (!isTeam || inIt.length + line < SQUAD)) { joinedIds.add(m.id); joinMatch(m); }
  } else jb.classList.add('hide');
}
const joinedIds = new Set();
function joinMatch(m) {
  const def = { id: String(m.id).slice(0, 12), map: MAPS[m.map] ? m.map : C.maps[0].id, mode: m.mode === 'team' ? 'team' : 'ffa', t: +m.t, dur: clamp(+m.dur || 300, 30, 3600), lim: clamp(+m.lim || 15, 1, 999), vr: m.vr === 'all' ? 'all' : 'near', bl: botLevel(m.bl) };
  if (def.mode === 'team') Object.assign(def, { nb: [0, 1].map(i => clamp(+(m.nb || [])[i] || 0, 0, TEAM_MAX) | 0), ht: m.ht === 'B' ? 'B' : 'A', hc: CHAR[m.hc] ? m.hc : null });
  if (def.mode === 'team' && m.ctf && hasFlags(def.map)) def.ctf = clamp(m.ctf | 0, 1, 20);
  joinedIds.add(def.id);
  startMatch(def, false);
}
function setupMenu() {
  renderMenu();
  $('name').addEventListener('input', e => { S.name = e.target.value.trim().slice(0, 14); save('name'); sendPresence(true); renderLobby(); });
  $('chars').addEventListener('click', e => { const b = e.target.closest('[data-ch]'); if (!b) return; S.ch = b.dataset.ch; save('ch'); renderMenu(); highlightMenu(); sendPresence(true); renderLobby(); });
  $('classes').addEventListener('click', e => {
    const b = e.target.closest('[data-cls]'); if (!b) return;
    pickClass(b.dataset.cls); renderMenu(); highlightMenu(); renderLobby();
  });
  // Capture The Flag goes with its map: picking it brings you there, and picking a map without flags makes it Team Deathmatch
  const pickMap = id => { S.map = id; save('map'); renderMenu(); buildMenuScene(); };
  $('maps').addEventListener('click', e => { const b = e.target.closest('[data-map]'); if (!b) return; if (S.mode === 'ctf' && !hasFlags(b.dataset.map)) { S.mode = 'team'; save('mode'); sendPresence(true); } pickMap(b.dataset.map); renderLobby(); });
  ['mFfa', 'mTeam', 'mCtf'].forEach(id => $(id).addEventListener('click', () => { S.mode = $(id).dataset.mode; save('mode'); if (S.mode === 'ctf' && !hasFlags(S.map)) pickMap(flagMaps[0].id); renderMenu(); highlightMenu(); sendPresence(true); renderLobby(); }));
  ['vrNear', 'vrAll'].forEach(id => $(id).addEventListener('click', () => { S.vr = $(id).dataset.vr; save('vr'); renderMenu(); }));
  $('botLv').addEventListener('click', e => { const b = e.target.closest('[data-bl]'); if (!b) return; S.bl = botLevel(b.dataset.bl); save('bl'); renderMenu(); });
  ['tA', 'tB'].forEach(id => $(id).addEventListener('click', () => { S.tm = $(id).dataset.team; save('tm'); renderMenu(); highlightMenu(); sendPresence(true); renderLobby(); }));
  [['bf', 3], ['be', TEAM_MAX]].forEach(([k, max]) => [['Less', -1], ['More', 1]].forEach(([w, d]) => $(k + w).addEventListener('click', () => { S[k] = clamp(S[k] + d, 0, max); save(k); renderTeams(); sendPresence(true); })));
  ['A', 'B'].forEach(t => $('join' + t).addEventListener('click', () => { S.tm = t; save('tm'); try { joinMatch(JSON.parse($('joinBar').dataset.m)); } catch (e) {} }));
  $('sfxVol').addEventListener('input', e => { S.vol = +e.target.value; save('vol'); SFX.setVolume(S.vol); });
  if ($('musVol')) $('musVol').addEventListener('input', e => { S.mus = +e.target.value; save('mus'); MUSIC.setVolume(S.mus); });
  $('sfxVol').addEventListener('change', () => SFX.play('shot_rifle', { v: 0.7, own: true }));
  $('sens').addEventListener('input', e => { S.sens = +e.target.value; save('sens'); });
  $('padSens').addEventListener('input', e => { S.padSens = +e.target.value; save('padSens'); });
  $('invert').addEventListener('change', e => { S.invert = e.target.checked; save('invert'); });
  $('startTp').addEventListener('change', e => { S.tp = e.target.checked; save('tp'); });
  $('hq').addEventListener('change', e => { S.hq = e.target.checked; save('hq'); Sharp.start(S.hq); if (window.VB_CHARS && VB_CHARS.setLowDetail) VB_CHARS.setLowDetail(!S.hq); resize(); buildMenuScene(); });
  $('startBtn').addEventListener('click', () => { const d = newMatchDef(); joinedIds.add(d.id); startMatch(d, false, true); });
  $('practiceBtn').addEventListener('click', () => { const d = newMatchDef(true); d.id = 'practice'; d.t = Date.now() + 2000; startMatch(d, true); });
  $('joinBtn').addEventListener('click', () => { try { joinMatch(JSON.parse($('joinBar').dataset.m)); } catch (e) {} });
  $('pauseBtn').addEventListener('click', togglePause);
  setupDeath();
  $('resumeBtn').addEventListener('click', togglePause);
  $('camBtn').addEventListener('click', () => { inp.cam = true; togglePause(); });
  $('leaveBtn').addEventListener('click', toMenu);
  $('backBtn').addEventListener('click', toMenu);
}
const freeBones = root => root.traverse(o => { if (o.skeleton) o.skeleton.dispose(); });
function clearMenuScene() { menuModels.forEach(m => { scene.remove(m.root); freeBones(m.root); }); menuModels = []; }
// the four stand side by side along x, or across the way they look (showcase.turn)
const menuLine = sc => sc.turn ? [Math.cos(sc.yaw), -Math.sin(sc.yaw)] : [1, 0];
function buildMenuScene(stay) {
  clearMenuScene(); buildMap(stay && world.map ? world.map.id : S.map);
  const sc = world.map.showcase, [lx, lz] = menuLine(sc);
  C.characters.forEach((c, i) => {
    const m = makeSoldier(c.id); setModelGun(m, (clsOf(c.id) || c).primary);
    m.root.position.set(sc.x + (1.5 - i) * 1.3 * lx, sc.y || 0, sc.z + (1.5 - i) * 1.3 * lz); m.root.rotation.y = sc.yaw + (1.5 - i) * -0.12;
    m.id = c.id; scene.add(m.root); menuModels.push(m);
  });
  menuOffset = true; resize(); highlightMenu();
}
function highlightMenu() {
  const sc = world.map.showcase;
  menuModels.forEach(m => { m.sel = m.id === S.ch; m.side = S.mode !== 'ffa' ? (S.tm === 'B' ? 2 : 1) : 0; const cl = clsOf(m.id); if (cl && m.gunId !== cl.primary) setModelGun(m, cl.primary); });
}
function menuFrame(t, dt) {
  const sc = world.map.showcase, [lx, lz] = menuLine(sc), far = sc.dist || 6.2;
  const fx = -Math.sin(sc.yaw), fz = -Math.cos(sc.yaw);
  const a = Math.sin(t * 0.15) * 0.35;
  const cx = sc.x + (fx * Math.cos(a) - fz * Math.sin(a)) * far, cz = sc.z + (fz * Math.cos(a) + fx * Math.sin(a)) * far;
  const sy = sc.y || 0; camera.position.set(cx, sy + 1.75, cz); camera.lookAt(sc.x, sy + 1.15, sc.z);
  if (window.VB_CAM) { const vc = typeof window.VB_CAM === 'function' ? window.VB_CAM() : window.VB_CAM; camera.position.set(...vc[0]); camera.lookAt(...vc[1]); }
  camera.fov = window.VB_FOV || 55; camera.updateProjectionMatrix();
  menuModels.forEach((m, i) => {
    const tz = sc.z + (1.5 - i) * 1.3 * lz + (m.sel ? fz * 0.6 : 0), tx = sc.x + (1.5 - i) * 1.3 * lx + (m.sel ? fx * 0.6 : 0);
    m.root.position.x = lerp(m.root.position.x, tx, 0.1); m.root.position.z = lerp(m.root.position.z, tz, 0.1);
    m.aim.rotation.x = (m.sel ? 0.05 : -0.35) + Math.sin(t * 1.5 + i) * 0.03;
    m.head.rotation.y = Math.sin(t * 0.5 + i * 2) * 0.2;
    if (m.real) m.animate(dt, 0, false, m.aim.rotation.x);
  });
  vm.group.visible = false;
}

/* ---------------- game frame ---------------- */
const heldBtn = b => { for (const v of touchState.btn.values()) if (v.b === b) return true; return false; };
function gather(dt) {
  const pad = pollPad(dt);
  const kx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), kz = (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0);
  const o = {
    mx: (inp.tmx || 0) + kx + (pad ? pad.mx : 0), mz: (inp.tmz || 0) + kz + (pad ? pad.mz : 0),
    fire: touchState.fireHeld > 0 || !!inp.tfire || !!inp.mfire || (pad && pad.fire),
    aim: touchState.aimToggle || !!inp.maim || (pad && pad.aim),
    jump: inp.jump || (pad && pad.jump), reload: inp.reload || (pad && pad.reload), swap: inp.swap || (pad && pad.swap), cam: inp.cam || (pad && pad.cam), crouch: inp.crouch || (pad && pad.crouch),
    nade: inp.nade || (pad && pad.nade), nadeHold: touchState.nadeHeld || keys.has('KeyG') || (pad && pad.nadeHold),
    sprint: keys.has('ShiftLeft') || inp.tsprint || (pad && pad.sprint), lx: inp.lx, ly: inp.ly, rx: pad ? pad.rx : 0, ry: pad ? pad.ry : 0, pause: pad && pad.pause, mic: pad && pad.mic, nx: pad ? pad.nx : 0, ny: pad ? pad.ny : 0,
    use: inp.use, use2: inp.use2 || (pad && pad.use2),
    up: heldBtn('jump') || keys.has('Space') || (pad && pad.up), down: heldBtn('crouch') || keys.has('KeyC') || keys.has('ControlLeft') || (pad && pad.down),   // held: the pilot's climb and sink
  };
  // X on a controller climbs into the helicopter when you stand next to it, and out again
  if (pad && pad.reload && HELI && !dk.on && ((me.seat || 0) === 1 || (!me.seat && HELI.prompt()))) { o.use = true; o.reload = false; }
  inp.tfire = inp.jump = inp.reload = inp.swap = inp.cam = inp.crouch = inp.use = inp.use2 = inp.nade = false; inp.lx = inp.ly = 0;
  const L = Math.hypot(o.mx, o.mz); if (L > 1) { o.mx /= L; o.mz /= L; }
  return o;
}
function gameFrame(t, dt) {
  const i = gather(dt);
  if (i.pause) togglePause();
  if (i.mic && !(dk.on && !paused)) toggleMic();   // D-pad down moves through the classes on the death screen
  const def = match.def, started = Date.now() >= def.t;
  const simDt = paused && match.practice ? 0 : dt;
  const canAct = !paused && !match.over;
  if (i.cam && canAct) { if (me.seat === 1) pilotTp = !pilotTp; else if (!me.seat) { S.tp = !S.tp; save('tp'); } me.model.root.visible = tpView() || me.dead; }
  if (HELI) HELI.input(canAct && !me.dead && started && i.use, canAct && !me.dead && started && i.use2);
  if (me.dead) {
    deathInput(i);
    if (paused && match.practice) { me.respawnAt += dt; me.autoAt += dt; }
  }
  if (!i.fire) me.trigHeld = false;
  // look
  const w = me.wep;
  me.ads = canAct && !me.dead && !!i.aim && !me.nd && me.seat !== 1;
  const zoom = me.ads ? w.zoom : 1, lookK = 1 / zoom;
  if (canAct) {
    const p0 = me.pitch;
    me.yaw -= i.lx * 0.0055 * S.sens * lookK;
    me.pitch -= i.ly * 0.0055 * S.sens * lookK * (S.invert ? -1 : 1);
    const curve = v => Math.sign(v) * Math.pow(Math.abs(v), 1.7);
    me.yaw -= curve(i.rx) * 3.2 * S.padSens * lookK * dt;
    me.pitch -= curve(i.ry) * 2.4 * S.padSens * lookK * dt * (S.invert ? -1 : 1);
    // pulling down against recoil uses up the kick first, so the view doesn't sink when it settles
    const dp = me.pitch - p0; if (dp < 0 && me.rcP > 0) { const a = Math.min(me.rcP, -dp); me.rcP -= a; me.pitch += a; }
    me.pitch = clamp(me.pitch, me.stance === 2 ? -0.5 : -1.45, me.stance === 2 ? 0.75 : 1.45);
  }
  // recoil settles back once the trigger rests; bloom fades
  if (t - (me.lastShotT || -9) > Math.max(0.1, w.rate * 1.25)) { const k = Math.exp(-8 * dt); me.rcP *= k; me.rcY *= k; }
  me.bloom = (me.bloom || 0) * Math.exp(-(t - (me.lastShotT || -9) > w.rate * 1.5 ? 7 : 1.5) * dt);
  const aimYaw = me.yaw + (me.rcY || 0), aimPitch = clamp(me.pitch + (me.rcP || 0), -1.5, 1.5);
  // move
  if (HELI && me.seat === 1) HELI.control(canAct && started ? -i.mz : 0, canAct && started ? i.mx : 0, canAct && started ? (i.up ? 1 : 0) - (i.down ? 1 : 0) : 0, me.yaw);
  if (simDt > 0) {
    if (!me.dead) {
      const sy = Math.sin(me.yaw), cy = Math.cos(me.yaw);
      const f = canAct && started ? -i.mz : 0, s = canAct && started ? i.mx : 0;
      const wx = -sy * f + cy * s, wz = -cy * f - sy * s;
      // stance: tap crouch to crouch or stand, tap twice to lie down; jump or sprint gets you up
      let jump = canAct && started && i.jump;
      if (canAct && started && !me.seat) {
        if (i.crouch) { const tn = now(), dbl = tn - (me.crTap || -9) < 0.42; me.crTap = dbl ? -9 : tn; setStance(me, dbl ? 2 : me.stance === 1 ? 0 : 1); }
        if (jump && me.stance > 0) { setStance(me, me.stance - 1); jump = false; }
        if (i.sprint && f > 0.5 && !me.ads && me.stance > 0) setStance(me, 0);
      }
      const sprint = i.sprint && f > 0.5 && !me.ads && !me.stance;
      if (!me.seat) physics(me, wx, wz, (me.ads ? 3.2 : sprint ? 7.2 : 5.6) * (me.wep.slow || 1) * STANCE_SPD[me.stance || 0], jump, simDt);
      me.moving = !me.seat && Math.abs(f) + Math.abs(s) > 0.15;
      fellOff(me);
      if (canAct && started && me.seat !== 1) {
        // grenade: a tap throws, holding the button shows where it will go
        if (i.nade && NADES.start(me)) { SFX.cancel(); sendPresence(true); }
        if (i.swap) { if (!me.nd) swapWeapon(me); else if (me.nd.held) NADES.cancel(me); }   // swapping puts it back
        if (i.reload && !me.nd) startReload(me);
        if (i.fire && !me.trigHeld && !me.nd) {
          // third person: the shot goes down the crosshair ray from where the camera is this frame
          const eye = new V3(me.pos.x, me.pos.y + eyeOf(me), me.pos.z), d = dirFrom(aimYaw, aimPitch);
          if (tpView()) { const camO = tpCamPos(eye, aimYaw, aimPitch), tMin = Math.max(0, eye.clone().sub(camO).dot(d)); fireWeapon(me, camO.addScaledVector(d, tMin), d); }
          else fireWeapon(me, eye, d);
        }
      }
      if ((!canAct || me.seat === 1) && me.nd && me.nd.held) NADES.cancel(me);   // the pilot needs both hands
      NADES.tick(me, simDt, i.nadeHold, () => netNade(me, NADES.release(me, NADES.aim(me))));
      if (t - me.lastHurt > R.regenDelay) me.hp = Math.min(100, me.hp + R.regenPerSecond * simDt);
    } else if (t > me.respawnAt && (dk.go || t > me.autoAt) && !match.over) respawn(me);
    finishReload(me);
    for (const e of ents) {
      if (e.kind === 'bot') {
        if (e.dead) { if (t > e.respawnAt && !match.over) respawn(e); }
        else if (started && !match.over) botThink(e, simDt);
        finishReload(e);
        if (!e.dead && t - e.lastHurt > R.regenDelay) e.hp = Math.min(100, e.hp + R.regenPerSecond * simDt);
      }
    }
    updateRockets(simDt); NADES.update(simDt);
  }
  syncRemotes();
  if (match.ctf && match.host && started && !match.over && simDt > 0) CTF.step(simDt);
  if (HELI) HELI.step(dt, simDt);
  if (BEASTS) BEASTS.step(dt, simDt);
  { const h = !!(window.VB_VOICE && VB_VOICE.heard && VB_VOICE.heard()); if (h !== match.heard) { match.heard = h; SFX.talk(h); } }
  // animate models
  for (const e of ents) {
    if (e.kind === 'remote') {
      const k = 1 - Math.exp(-14 * dt);
      if (e.seat && HELI && HELI.holds(e)) ; else if (e.pos.distanceTo(e.tgt) > 6) e.pos.copy(e.tgt); else e.pos.lerp(e.tgt, k);   // in the helicopter the seat gives the place
      e.yaw += angDiff(e.yaw, e.tyaw) * k;
      if (e.winding && !e.nd && !e.dead) e.nd = { p: 0, held: true, armed: false, e };
      NADES.tick(e, dt, e.winding);
    }
    const m = e.model;
    { const gap = (e.stance || 0) - (e.stF || 0); e.stF = (e.stF || 0) + gap * (1 - Math.exp(-(Math.abs(gap) > 0.9 ? 4.5 : 9) * dt)); }
    if (e !== me) e.bloom = (e.bloom || 0) * Math.exp(-4 * dt);
    waterFx(e, dt);
    if (!e.dead && !e.seat) SFX.walk(e, dt, { me: e === me, stance: e.stance || 0, ground: groundOf(e, dt), air: e.kind === 'remote' ? Math.abs(e.vyS || 0) > 1.5 : !e.onGround, wet: e.wet });
    if (m.real && m.die) { if (e.dead && !m.down) startDeath(e); else if (!e.dead && m.down) endDeath(e); }
    if (!m.down) { m.root.position.copy(e.pos); m.root.rotation.set(m.real ? 0 : m.root.rotation.x, e.yaw, 0); if (e.seat && HELI) HELI.pose(e); }
    m.aim.rotation.x = e.pitch;
    if (m.real) {
      if (!e.prevPos) e.prevPos = e.pos.clone();
      const idt = 1 / Math.max(dt, 1e-3), vx = (e.pos.x - e.prevPos.x) * idt, vz = (e.pos.z - e.prevPos.z) * idt, vy = (e.pos.y - e.prevPos.y) * idt; e.prevPos.copy(e.pos);
      e.spd = lerp(e.spd || 0, Math.hypot(vx, vz), 0.2);
      // which way the body moves relative to where it faces (0 ahead, +pi/2 to the right)
      e.mvx = lerp(e.mvx || 0, vx, 0.25); e.mvz = lerp(e.mvz || 0, vz, 0.25); e.vyS = lerp(e.vyS || 0, vy, 0.3);
      const fw = -Math.sin(e.yaw) * e.mvx - Math.cos(e.yaw) * e.mvz, rt = Math.cos(e.yaw) * e.mvx - Math.sin(e.yaw) * e.mvz;
      e.kick = (e.kick || 0) * Math.exp(-16 * dt);
      let rl = -1;
      if (e.reloadUntil > t) { const rw = WEAP[e.weps[e.reloadW]]; rl = rw ? 1 - (e.reloadUntil - t) / rw.reload : -1; }
      else if (e.rlAt && WEAP[e.model.gunId]) rl = Math.min(1, (t - e.rlAt) / WEAP[e.model.gunId].reload);
      const air = !e.dead && (e.kind === 'remote' ? Math.abs(e.vyS) > 1.5 : !e.onGround);
      if (m.root.visible) m.animate(dt, e.dead ? 0 : e.spd, fw < -0.5, e === me ? me.pitch + (me.rcP || 0) : e.pitch, { mv: Math.atan2(rt, fw), air, kick: e.kick, rl, empty: tubeEmpty(e), sprint: e.spd > 6.3 && !e.ads && !e.nd, stance: e.dead ? 0 : e.stF || 0, nade: e.dead ? null : e.nd, sit: e.seat === 1 && !e.dead });
    } else {
      m.head.rotation.x = e.pitch * 0.5;
      if (e.moving && !e.dead) e.walk += dt * 9; else e.walk *= 0.9;
      m.legs[0].rotation.x = Math.sin(e.walk) * 0.6; m.legs[1].rotation.x = -Math.sin(e.walk) * 0.6;
    }
    if (!m.real) m.root.rotation.x = lerp(m.root.rotation.x, e.dead ? 1.45 : 0, 0.15);
    if (m.flashes) { const on = (e.flashT || 0) > 0 && !e.dead; e.flashT = (e.flashT || 0) - dt; m.flashes.forEach(f => { f.visible = on; if (on) { f.rotation.z = Math.random() * 3; f.scale.setScalar(0.8 + Math.random() * 0.5); } }); }
    if (e.tag) { e.tag.visible = !e.dead && (match.def.mode === 'team' && e.team === me.team || e.tagVis); e.tag.position.y = tallOf(e) + 0.38; }
  }
  stepDrops(dt);
  if (((t * 5) | 0) !== ((t - dt) * 5 | 0)) for (const e of ents) if (e !== me) e.tagVis = !me.dead && e.pos.distanceTo(me.pos) < 45 && los(me, e);
  // camera
  const fovT = 75 / (me.ads ? w.zoom : 1);
  camera.fov = lerp(camera.fov, fovT, 1 - Math.exp(-18 * dt)); camera.updateProjectionMatrix();
  const eye = new V3(me.pos.x, me.pos.y + eyeOf(me), me.pos.z);
  // fell over the cliff: watch from beside the edge as you drop into the clouds
  const falling = !!world.terr && me.pos.y < -3 && groundY(me.pos.x, me.pos.z) === VOID;
  if (!falling) me.lip = null;
  else if (!me.lip) { const L = Math.hypot(me.pos.x, me.pos.z) || 1; me.lip = new V3(me.pos.x + me.pos.x / L * 6 + 1.5, me.pos.y + 1.5, me.pos.z + me.pos.z / L * 6 - 1.5); }
  if (falling) {
    camera.position.copy(me.lip); camera.lookAt(me.pos.x, Math.max(me.pos.y, -16) + 1, me.pos.z); vm.group.visible = false;
  } else if (me.dead && BEASTS && BEASTS.deathCam(camera, dt, dk.on ? dk.tilt : 0)) {}   // watching how a toy that came alive eats you
  else if (me.dead) {
    camera.position.lerp(new V3(me.pos.x + 2.5, me.pos.y + 4, me.pos.z + 2.5), 0.05); camera.lookAt(me.pos); camera.rotateX(-dk.tilt);
  } else if (me.seat === 1 && HELI) {
    HELI.camera(camera, pilotTp, aimYaw, aimPitch);
  } else if (tpView()) {
    camera.position.copy(tpCamPos(eye, aimYaw, aimPitch));
    camera.rotation.set(aimPitch, aimYaw, 0);
  } else {
    camera.position.copy(eye); camera.rotation.set(aimPitch, aimYaw, 0);
  }
  if (BEASTS) BEASTS.rattle(camera, dt);
  NADES.frame(t, me.nd && me.nd.held && me.nd.p >= 1 && i.nadeHold && !me.dead ? me : null);
  if (window.VB_PCAM) { const c = typeof window.VB_PCAM === 'function' ? window.VB_PCAM() : window.VB_PCAM; camera.position.set(...c[0]); camera.lookAt(...c[1]); vm.group.visible = false; }
  // viewmodel
  if (vm.gun) {
    vm.kick = Math.max(0, vm.kick - dt * 6);
    if (me.moving && me.onGround) vm.swayT += dt * 8;
    vm.adsT = lerp(vm.adsT || 0, me.ads ? 1 : 0, Math.min(1, dt * 14));
    // up against a wall the weapon tucks back and dips instead of poking through it
    { const cp = camera.position, cd = camera.getWorldDirection(_wd), wd = rayWorld([cp.x, cp.y, cp.z], [cd.x, cd.y, cd.z], 1.2);
      vm.tuck = lerp(vm.tuck || 0, clamp((1.0 - wd) / 0.55, 0, 1), Math.min(1, dt * 10)); }
    const twin = w.model === 'twin';
    if (vm.arms) {
      const ads = vm.adsT, u = vm.inner.userData, hip = FP_HIP[w.model] || FP_HIP.rifle, sg = u.sight, eye = u.eye || 0.25;
      const ad = u.ads, ax = ad ? ad.x : sg ? -sg.x : 0, ay = ad ? ad.y : sg ? -sg.y : -0.12, az = ad ? ad.z : sg ? -(eye + sg.z) : -0.34, sw = 1 - ads * 0.85;
      vm.group.scale.setScalar(0.6);
      vm.gun.scale.setScalar(1);
      vm.nade = lerp(vm.nade || 0, me.nd && me.nd.p < 1.6 ? 1 : 0, Math.min(1, dt * 10));   // the gun drops aside for a throw
      const tk = Math.max(vm.tuck || 0, vm.nade * 0.62);
      vm.gun.position.set(lerp(hip[0], ax, ads) + Math.sin(vm.swayT) * 0.01 * sw + 0.03 * tk, lerp(hip[1], ay, ads) + Math.abs(Math.cos(vm.swayT)) * 0.01 * sw - 0.07 * tk, lerp(hip[2], az, ads) + vm.kick * 0.045 + 0.16 * tk);
      vm.gun.rotation.set(vm.kick * 0.09 - 0.55 * tk, lerp(hip[3], 0, ads) + 0.25 * tk, 0.15 * tk);
    } else {
      const ads = me.ads ? 1 : 0;
      const hx = twin ? 0 : 0.24, ax = 0;
      vm.gun.scale.setScalar(0.75);
      vm.gun.position.set(lerp(hx, ax, ads) + Math.sin(vm.swayT) * 0.008, lerp(-0.25, -0.15, ads) + Math.abs(Math.cos(vm.swayT)) * 0.008, lerp(-0.48, -0.4, ads) + vm.kick * 0.05);
      vm.gun.rotation.x = vm.kick * 0.12;
    }
    const vmOn = (vm.flashT || 0) > 0; vm.flashT = (vm.flashT || 0) - dt;
    vm.flashes.forEach(f => { f.visible = vmOn; f.rotation.z = Math.random() * 3; });
  }
  const vrl = me.reloadUntil > t ? 1 - (me.reloadUntil - t) / w.reload : -1;
  if (vrl >= 0 && vm.gun) {
    const u = vm.inner && vm.inner.userData;
    if (vm.arms && u && u.rocket && u.fit) {   // a launcher: the muzzle comes up and across, so the left hand can push the next rocket in
      const st = (a, b) => { const k = clamp((vrl - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); }, k = st(0, 0.2) * (1 - st(0.82, 1));
      const nudge = Math.exp(-Math.pow((vrl - 0.735) / 0.025, 2));   // the rocket knocks home
      vm.gun.rotation.x = lerp(vm.gun.rotation.x, 0.5, k) + 0.03 * nudge; vm.gun.rotation.y = lerp(vm.gun.rotation.y, 0.62, k);
      const h = FP_HIP[w.model]; vm.gun.position.lerp(_wd.set(h[0] + 0.06, h[1] - 0.1, h[2] + 0.06), k); vm.gun.position.z += 0.012 * nudge;   // the same place from the hip and while aiming
    } else vm.gun.rotation.x = -0.5 * Math.sin(Math.PI * vrl);
  }
  if (vm.arms && vm.gun && vm.group.visible) { vm.group.updateMatrixWorld(true); vm.arms.update(vm.inner, me.nd, vrl, tubeEmpty(me)); }
  setModelGun(me.model, me.weps[me.w]); setViewGun(me.weps[me.w]);
  me.model.root.visible = (tpView() || me.dead || falling) && !me.gone;
  checkFeed();
  updateHud(dt);
  // end?
  const sc = scores();
  const overByScore = def.ctf ? Math.max(sc.team.A, sc.team.B) >= def.ctf : def.mode === 'team' ? Math.max(sc.team.A, sc.team.B) >= def.lim : (sc.rows[0] && sc.rows[0].k >= def.lim);
  if (!match.over && (Date.now() >= def.t + def.dur * 1000 || overByScore)) endMatch();
  sendPresence(false);
}
function checkRotate() {
  const show = state === 'play' && isTouch && view.h > view.w * 1.05;
  $('rotate').classList.toggle('hide', !show);
}

/* ---------------- main loop ---------------- */
// the sun's shadow box follows the view: centred a little ahead of the player and snapped to whole shadow texels,
// so shadow edges stay still while you move
const _sf = new V3(), _sc = new V3(), _rx = new V3(), _ry = new V3(), UPV = new V3(0, 1, 0);
function placeSun() {
  const sun = world.sun, L = world.sunDir, half = sun.shadow.camera.right;
  if (state === 'play' && me) _sc.copy(me.pos); else if (window.VB_CAM) _sc.set(...(typeof window.VB_CAM === 'function' ? window.VB_CAM() : window.VB_CAM)[0]); else if (world.map) _sc.set(world.map.showcase.x, 0, world.map.showcase.z); else _sc.set(0, 0, 0);
  camera.getWorldDirection(_sf); _sf.y = 0; if (_sf.lengthSq() > 1e-6) _sc.addScaledVector(_sf.normalize(), half * 0.35);
  _sc.y = 0;
  const tx = 2 * half / sun.shadow.mapSize.x;
  _rx.crossVectors(UPV, L).normalize(); _ry.crossVectors(L, _rx);
  const a = Math.round(_sc.dot(_rx) / tx) * tx, b = Math.round(_sc.dot(_ry) / tx) * tx, c = _sc.dot(L);
  sun.target.position.copy(_rx).multiplyScalar(a).addScaledVector(_ry, b).addScaledVector(L, c);
  sun.position.copy(sun.target.position).addScaledVector(L, 80);
}
/* with up to eight soldiers in a match, the ones out of view are neither drawn nor animated, unless their shadow falls into view */
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere();
const inView = (x, y, z, r) => { _sp.center.set(x, y, z); _sp.radius = r; return _fr.intersectsSphere(_sp); };
function hideUnseen() {
  camera.updateMatrixWorld(); _fr.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const L = world.sunDir, shade = !!(L && world.sun && world.sun.castShadow && renderer.shadowMap.enabled);
  for (const e of ents) {
    if (e === me) continue;
    if (e.gone) { e.model.root.visible = false; continue; }   // eaten
    const p = e.pos; let on = e.dead || e.model.down || inView(p.x, p.y + 1, p.z, 1.9);
    if (!on && shade && p.distanceTo(camera.position) < 50) {   // follow the shadow from the feet to where the head's falls
      const len = Math.min(30, (2 + Math.max(0, p.y)) / Math.max(L.y, 0.1)), n = Math.ceil(len / 2.5);
      for (let i = 1; i <= n && !on; i++) { const d = len * i / n; on = inView(p.x - L.x * d, Math.max(0, p.y - L.y * d), p.z - L.z * d, 1.6); }
    }
    e.model.root.visible = on;
  }
}
let lastT = now();
function loop() {
  requestAnimationFrame(loop);
  const t = now(), dt = Math.min(0.05, t - lastT); lastT = t;
  if (view.stale) { resize(); if (touchState.rest) touchState.rest(); }
  for (const a of world.anim) a(t, dt);
  if (state === 'menu') { menuFrame(t, dt); const p = pollPad(dt); if (p && p.mic) toggleMic(); if (p && p.start && document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.click(); sendPresence(false); }
  else gameFrame(t, dt);
  updateFx(dt);
  if (HELI) HELI.frame(dt);
  if (CTF) CTF.frame(t, dt);
  if (BEASTS) BEASTS.frame(dt);
  if (window.VB_WORLD && VB_WORLD.frame) VB_WORLD.frame(state === 'menu' ? menuModels : ents, state === 'menu', dt);   // room.js
  if (world.sun) placeSun();
  if (state === 'play') hideUnseen();
  if (world.skyDome) world.skyDome.position.copy(camera.position);
  if (state !== 'menu') Sharp.frame(performance.now());   // before drawing: a new size empties the picture
  renderer.render(scene, camera);
}

/* ---------------- boot ---------------- */
if (HELI) HELI.init({
  scene, world, ents, get me() { return me; }, get match() { return match; }, now, rayWorld, rayBox, addCol, applyDamage, hitMarker, toast, boom, puff, SFX,
  sendHit: (id, d, by) => { if (by === me) Net.addHit(id, d, false); else if (by && by.kind === 'bot' && match.host) addBotHit(id, d, false, false, by.id); }, send: () => sendPresence(true), freeAt: e => !blockedAt(e, e.pos.y), standUp: e => { e.stance = 0; e.stF = 0; },
  // me getting in or out: gun, crosshair and touch buttons follow
  seated() { if (!me) return; touchState.aimToggle = false; me.rcP = me.rcY = 0; me.model.root.visible = tpView() || me.dead; SFX.cancel(); },
  keyNames: () => isTouch && !padActive ? ['', ''] : padActive ? ['X', '\u2191'] : ['F', 'E'],
  flyHint: () => padActive ? 'A or RT up, B or LT down, left stick flies, right stick turns' : isTouch ? 'Arrows: up and down. Left thumb flies, swipe to turn' : 'Space up, C down, WASD flies, mouse turns',
});
if (CTF) CTF.init({
  R, scene, world, camera, ents, SFX, now, supportY, groundY, inFoot, tallOf, puff, feedLine, esc, whoIs, skill: skillOf, counts: sanitizeDby, get me() { return me; }, get match() { return match; },
  view, outside: () => tpView() || !!(me && me.dead),   // the camera sees my own soldier
});
if (BEASTS) BEASTS.init({
  R, world, camera, ents, SFX, now, supportY, inFoot, tallOf, puff, rayWorld, addCol, applyDamage, hitColor, get me() { return me; }, get match() { return match; }, freeAt: e => !blockedAt(e, e.pos.y), send: () => sendPresence(true), hitMarker,
  sendHit: (id, d, by, head) => { if (by === me) Net.addHit(id, d, !!head); else if (by && by.kind === 'bot' && match.host) addBotHit(id, d, !!head, false, by.id); },
  // somebody brought one of the toys down: a line in the kill list
  beaten(e, what) {
    const c = e && match.def.mode === 'team' ? ' ' + sideCls(e.team) : ''; feedLine(e ? `<span class="k${c}">${esc(e.name.replace(/ \(bot\)$/, ''))}</span><span class="x">beat</span><span class="v">${esc(what)}</span>` : `<span class="v">${esc(what)}</span><span class="x">is beaten</span>`, e === me);
    if (e === me) SFX.play('kill', { v: 0.75, own: true });
  },
});
setupMenu(); setupTouch(); setupKeyboard();
if (window.VB_VOICE) VB_VOICE.init({
  store, rules: R, scene: voiceScene, room: () => Net.room, online: () => !!(Net.room && Net.room.voice && Net.on),
  ac: () => AC,   // made by the first tap (audioInit); voice waits for it
  changed: () => { sendPresence(true); renderLobby(); },
});
netInit();
if (window.VB_CHARS) window.VB_CHARS.onProgress = f => { $('bootMsg').textContent = 'Loading soldiers ' + Math.round(f * 100) + '%'; $('bootFill').style.width = Math.max(3, Math.round(f * 100)) + '%'; };
$('bootMsg').textContent = 'Loading soldiers';
const musicIn = () => Promise.race([MUSIC.ready, new Promise(r => setTimeout(r, 3000))]);   // the tap should find the music ready, but a slow connection waits 3 s at most
Promise.resolve(window.VB_CHARS ? window.VB_CHARS.ready : false).then(musicIn).then(() => {
  if (window.VB_CHARS && VB_CHARS.setLowDetail && !HQ()) VB_CHARS.setLowDetail(true);
  buildMenuScene();
  resize();
  loop();
  // title screen: the poster stays up until a tap, click, key or controller button
  $('bootFill').style.width = '100%'; $('bootProg').classList.add('hide'); $('bootMsg').classList.add('hide'); $('bootGo').classList.remove('hide');
  let gone = false;
  const go = () => {
    if (gone) return; gone = true; audioInit(); stayAwake(); SFX.play('ui_go', { v: 0.45, wait: true, own: true, jit: 0 }); if (state === 'menu') MUSIC.play();
    removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true);
    const b = $('boot'); b.classList.add('out'); setTimeout(() => b.remove(), 480);
  };
  addEventListener('pointerdown', go, true); addEventListener('keydown', go, true);
  const padWait = () => { if (gone) return; const ps = navigator.getGamepads ? navigator.getGamepads() : []; for (const p of ps) if (p && p.buttons.some(b => b.pressed)) return go(); requestAnimationFrame(padWait); };
  padWait();
  window.VB_INTRO = go;
});
setInterval(() => { if (state === 'menu') renderLobby(); }, 2000);
// installable app (only when hosted on our own site, not inside Claude)
if (!/claude\.(ai|site)|claudeusercontent/.test(location.hostname) && location.protocol === 'https:') {
  try { if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
  const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  let deferred = null;
  if (!standalone && ios) { $('installBar').classList.remove('hide'); $('installBtn').classList.add('hide'); $('installTip').textContent = /Safari\//.test(navigator.userAgent)   // the browser inside a chat app doesn't say so
    ? 'To play without Safari\u2019s bars: tap Share (it may be behind the \u2022\u2022\u2022 button), then Add to Home Screen. Start the game from that icon and type your name and voice code there once more.'
    : 'You opened the game inside another app. Open this page in Safari to play sideways and with voice.'; }
  if (ios) $('rotLock').classList.remove('hide');
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('installBar').classList.remove('hide'); });
  $('installBtn').addEventListener('click', () => { if (deferred) { deferred.prompt(); deferred = null; $('installBar').classList.add('hide'); } });
}
window.addEventListener('gamepadconnected', () => { padActive = true; showTouch(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play' && match && match.practice && !paused) togglePause(); });
window.VB_DEBUG = { get renderer() { return renderer; }, get drops() { return drops; }, get state() { return state; }, get menuModels() { return menuModels; }, get camera() { return camera; }, setGun: setModelGun, get ents() { return ents; }, get me() { return me; }, get match() { return match; }, startPractice: () => $('practiceBtn').click(), start: () => $('startBtn').click(), fire: v => { inp.mfire = v; }, aim: v => { inp.maim = v; }, swap: () => { inp.swap = true; }, get vm() { return vm; }, fpHip: FP_HIP, net: Net, get world() { return world; }, nades: NADES, inp, inFoot, physics, botThink, rayWorld, groundY, supportY };
})();
