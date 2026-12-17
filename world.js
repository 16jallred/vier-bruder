/* VIER BRÜDER — map dressing.
   The maps are made of simple boxes (content.js) that the engine uses for collisions and bullets.
   This file draws each box as a detailed prop instead: shipping containers with frames, doors and
   markings, stacked sandbags, wooden crates, oil drums, fuel tanks, rubble piles, burnt-out cars,
   snow banks, ice, pine trees and a backdrop of dunes, mountains or a city skyline.
   Surfaces use tiling colour + normal maps from maps/tex/. Everything here is visual only. */
(() => {
'use strict';
const T = window.THREE;
if (!T) return;
const V3 = T.Vector3;
const TL = new T.TextureLoader();
const TEX = 'maps/tex/';
const W = { ok: true, env: null };
window.VB_WORLD = W;

/* ---------- textures & materials ---------- */
// tile = metres covered by one texture tile; tint = how much the box colour tints the texture
const KINDS = {
  concrete: { tile: 2.0, tint: 0.85, rough: 0.92, metal: 0 },
  brick: { tile: 1.2, tint: 0.3, rough: 0.9, metal: 0 },
  container: { tile: [1.2, 2.6], tint: 1.0, rough: 0.55, metal: 0.35, env: 0.5 },
  wood: { tile: 1.2, tint: 0.75, rough: 0.85, metal: 0 },
  metal: { tile: 2.0, tint: 0.9, rough: 0.5, metal: 0.45, env: 0.6 },
  paint: { tile: 2.0, tint: 1.0, rough: 0.5, metal: 0.35, env: 0.5 },     // painted steel (maps/tex/paint.jpg, made locally)
  rustmetal: { tile: 1.0, tint: 0.5, rough: 0.8, metal: 0.3 },
  sandbag: { tex: 'burlap', tile: 0.6, tint: 0.85, rough: 0.95, metal: 0, mul: 0.62 },
  snow: { tile: 2.0, tint: 0.35, rough: 0.8, metal: 0 },
  hesco: { tile: 1.0, tint: 0.55, rough: 0.95, metal: 0, mul: 0.85 },
  dirt: { tile: 6.0, tint: 0.4, rough: 0.95, metal: 0 },
  bark: { tile: [0.8, 1.6], tint: 0.6, rough: 0.95, metal: 0 },
  // suburban (Willow Run)
  grass: { tile: 5.0, tint: 0.3, rough: 0.95, metal: 0 },
  asphalt: { tile: 4.0, tint: 0.5, rough: 0.9, metal: 0 },
  stucco: { tile: 2.0, tint: 0.85, rough: 0.92, metal: 0 },
  rooftile: { tile: 2.0, tint: 0.5, rough: 0.8, metal: 0 },
  cmu: { tile: 1.6, tint: 0.6, rough: 0.95, metal: 0 },
  deck: { tile: 2.0, tint: 0.5, rough: 0.9, metal: 0 },
  mulch: { tile: 1.5, tint: 0.3, rough: 0.95, metal: 0 },
};
// Poly Haven photo textures (maps/photo.js, made by tools/polyhaven.py) give their real size in metres
const PHOTO_TILE = (window.VB_PHOTO && window.VB_PHOTO.tile) || {};
const texCache = {}, waiting = {};
// one GPU texture per (image, tiling): a clone made before its image has loaded gets the image when it arrives
function tex(name, nrm, rep) {
  const base = name + (nrm ? '_n' : ''), k = base + '|' + rep;
  if (texCache[k]) return texCache[k];
  let src = texCache[base];
  if (!src) {
    waiting[base] = [];
    src = texCache[base] = TL.load(TEX + base + '.jpg', t => { (waiting[base] || []).forEach(c => { c.image = t.image; c.needsUpdate = true; }); waiting[base] = null; });
  }
  const t = src.clone();
  t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; t.repeat.set(rep[0], rep[1]);
  if (src.image) t.needsUpdate = true; else waiting[base].push(t);
  return (texCache[k] = t);
}
const envMats = [];
W.setEnv = t => { W.env = t; envMats.forEach(m => { m.envMap = t; m.needsUpdate = true; }); };
const matCache = {};
// UVs of every mesh made here are in metres, so a material only needs 1 / tile as its repeat
function mat(kind, color, opts = {}) {
  const K = KINDS[kind] || KINDS.concrete, key = kind + '|' + color + '|' + JSON.stringify(opts);
  if (matCache[key]) return matCache[key];
  const name = K.tex || (KINDS[kind] ? kind : 'concrete');
  const pt = PHOTO_TILE[name], tile = pt ? [pt, pt] : Array.isArray(K.tile) ? K.tile : [K.tile, K.tile];
  const rep = [1 / tile[0], 1 / tile[1]], map = tex(name, false, rep), nmap = tex(name, true, rep);
  const c = new T.Color('#ffffff').lerp(new T.Color(color || '#ffffff'), opts.tint != null ? opts.tint : K.tint);
  if (opts.mul || K.mul) c.multiplyScalar((opts.mul || 1) * (K.mul || 1));
  const m = new T.MeshStandardMaterial({ color: c, map, normalMap: nmap, roughness: opts.rough != null ? opts.rough : K.rough, metalness: opts.metal != null ? opts.metal : K.metal });
  m.normalScale.set(opts.ns || 1, opts.ns || 1);
  if (K.env || opts.env) { m.envMapIntensity = opts.env || K.env; m.envMap = W.env; envMats.push(m); }
  return (matCache[key] = m);
}
W.mat = mat;
const plainCache = {};
function plain(color, rough = 0.7, metal = 0, extra) {
  const k = color + rough + metal + (extra ? JSON.stringify(extra) : '');
  if (plainCache[k]) return plainCache[k];
  const m = new T.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal }, extra || {}));
  if (metal > 0.2) { m.envMapIntensity = 0.6; m.envMap = W.env; envMats.push(m); }
  return (plainCache[k] = m);
}

/* ---------- geometry helpers ---------- */
// box with UVs in metres on every face
function boxM(w, h, d) {
  const g = new T.BoxGeometry(w, h, d), uv = g.attributes.uv;
  const s = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * s[f][0], uv.getY(k) * s[f][1]); }
  return g;
}
// merge geometries (each {g, m: Matrix4}) into one indexed BufferGeometry with position/normal/uv
function merge(list) {
  let nv = 0, ni = 0;
  const parts = list.map(({ g, m }) => {
    let q = g.index ? g : g.setIndex([...Array(g.attributes.position.count).keys()]);
    q = q.clone(); if (m) q.applyMatrix4(m);
    nv += q.attributes.position.count; ni += q.index.count; return q;
  });
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = new Uint32Array(ni);
  let ov = 0, oi = 0;
  parts.forEach(q => {
    const n = q.attributes.position.count;
    P.set(q.attributes.position.array, ov * 3); N.set(q.attributes.normal.array, ov * 3);
    if (q.attributes.uv) U.set(q.attributes.uv.array, ov * 2);
    const idx = q.index.array; for (let i = 0; i < idx.length; i++) I[oi + i] = idx[i] + ov;
    ov += n; oi += idx.length; q.dispose();
  });
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(P, 3)); out.setAttribute('normal', new T.BufferAttribute(N, 3)); out.setAttribute('uv', new T.BufferAttribute(U, 2));
  out.setIndex(new T.BufferAttribute(I, 1)); out.computeBoundingSphere();
  return out;
}
const M4 = (x, y, z, ry = 0, rx = 0, rz = 0, s = 1) => new T.Matrix4().compose(new V3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new V3(s, s, s));
function mesh(geo, material, g, shadow = true) {
  const me = new T.Mesh(geo, material); me.castShadow = shadow; me.receiveShadow = true; g.add(me); return me;
}
const rand = (a, b) => a + Math.random() * (b - a);

/* ---------- per-map state ---------- */
let ctx = null;
W.hooks = { begin: [], end: [] };   // other files (town.js) add map pieces through these
W.begin = (m, g) => { ctx = { m, g, bags: [], chunks: [], hq: true }; W.hooks.begin.forEach(f => f(m, g)); };
function flushTrees(g) {
  const t = ctx.trees; if (!t) return;
  if (t.bark.length) mesh(merge(t.bark), mat('bark', '#8a7a6a'), g);
  if (t.pine.length) mesh(merge(t.pine), pineMat, g);
  if (t.snow.length) mesh(merge(t.snow), snowCap, g, false);
  ctx.trees = null;
}
W.end = (m, g) => {
  if (!ctx) return;
  flushBags(g); flushChunks(g); flushTrees(g);
  W.hooks.end.forEach(f => f(m, g));
  backdrop(m, g);
  ctx = null;
};

/* ---------- props ---------- */
// returns true when the box has been drawn here (the engine then skips its plain box)
W.prop = (b, kind, g) => {
  if (!ctx) return false;
  const big = Math.max(b.w, b.d), small = Math.min(b.w, b.d);
  if (W.propKinds[kind]) return W.propKinds[kind](b, g) !== false;
  switch (kind) {
    case 'container':
      if (Math.abs(big - 6) < 0.2 && Math.abs(small - 2.5) < 0.2) { container(b, g); return true; }
      break;
    case 'tank': tank(b, g); return true;
    case 'sandbag': sandbags(b); return true;
    case 'wood':
      if (big <= 2.1 && small >= 0.7 && b.h >= 0.7 && b.h <= 2.1) { crate(b, g); return true; }
      break;
    case 'barrel': drums(b, g); return true;
    case 'rubble': rubble(b, g); return true;
    case 'wreck': if (b.y > 0.5) return true; wreck(b, g); return true;
    case 'snowbank': mound(b, g, mat('snow', b.c, { tint: 0.15, mul: 0.6 }), 0.25, 0.06); return true;
    case 'ice': ice(b, g); return true;
    case 'hesco': hesco(b, g); return true;
  }
  // everything else: a box with real surface textures
  const k = KINDS[kind] ? kind : 'concrete';
  const me = mesh(boxM(b.w, b.h, b.d), mat(k, b.c), g); me.position.set(b.x, b.y + b.h / 2, b.z);
  return true;
};

/* shipping container: corrugated body, frame, corner castings, door end with lock rods, markings */
let markTex = null;
function markings() {
  if (markTex) return markTex;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d');
  x.fillStyle = 'rgba(255,255,255,0.92)'; x.font = 'bold 64px Arial, sans-serif'; x.fillText('VBRU 401553 4', 14, 78);
  x.font = 'bold 46px Arial, sans-serif'; x.fillText('22G1', 14, 140);
  x.font = '28px Arial, sans-serif'; x.fillText('MAX GROSS 30,480 KG', 14, 192); x.fillText('TARE  2,200 KG', 14, 230);
  markTex = new T.CanvasTexture(c); markTex.anisotropy = 4; return markTex;
}
function container(b, g) {
  const alongX = b.w >= b.d, L = alongX ? b.w : b.d, Wd = alongX ? b.d : b.w, H = b.h;
  const grp = new T.Group(); grp.position.set(b.x, b.y, b.z); grp.rotation.y = alongX ? 0 : Math.PI / 2; g.add(grp);
  const body = mat('container', b.c), frameM = mat('paint', b.c, { mul: 0.82, tint: 0.95 }), dark = plain('#3a3936', 0.7, 0.4);
  // body (corrugated) - the side faces carry the corrugation in the normal map
  mesh(boxM(L - 0.05, H - 0.06, Wd - 0.05), body, grp).position.y = H / 2;
  const fr = [];
  const add = (w, h, d, x, y, z) => fr.push({ g: boxM(w, h, d), m: M4(x, y, z) });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(0.16, H - 0.2, 0.16, sx * (L / 2 - 0.08), H / 2, sz * (Wd / 2 - 0.08));          // corner posts
  for (const sz of [-1, 1]) { add(L - 0.3, 0.13, 0.1, 0, H - 0.075, sz * (Wd / 2 - 0.04)); add(L - 0.3, 0.17, 0.12, 0, 0.1, sz * (Wd / 2 - 0.05)); }   // side rails
  for (const sx of [-1, 1]) { add(0.11, 0.16, Wd - 0.3, sx * (L / 2 - 0.05), H - 0.09, 0); add(0.11, 0.2, Wd - 0.3, sx * (L / 2 - 0.05), 0.12, 0); }   // end header / sill
  mesh(merge(fr), frameM, grp);
  const cc = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0.06, H - 0.06]) cc.push({ g: boxM(0.18, 0.12, 0.18), m: M4(sx * (L / 2 - 0.09), y, sz * (Wd / 2 - 0.09)) });
  // door end: lock rods, handles, hinges
  const ex = L / 2 + 0.03;
  for (const z of [-0.95, -0.38, 0.38, 0.95]) {
    cc.push({ g: new T.CylinderGeometry(0.022, 0.022, H - 0.35, 8), m: M4(ex, H / 2, z) });
    cc.push({ g: boxM(0.05, 0.06, 0.05), m: M4(ex, 0.3, z) }); cc.push({ g: boxM(0.05, 0.06, 0.05), m: M4(ex, H - 0.3, z) });
    cc.push({ g: boxM(0.04, 0.045, 0.3), m: M4(ex + 0.02, 1.15, z + (z > 0 ? -0.15 : 0.15)) });
  }
  for (const sz of [-1, 1]) for (const y of [0.45, 1.0, 1.6, 2.15]) cc.push({ g: boxM(0.06, 0.12, 0.08), m: M4(ex - 0.01, y, sz * (Wd / 2 - 0.2)) });
  cc.push({ g: boxM(0.025, H - 0.3, 0.03), m: M4(ex - 0.015, H / 2, 0) });               // door seam
  mesh(merge(cc), dark, grp);
  // markings on the door end and one side
  const mk = new T.MeshStandardMaterial({ map: markings(), transparent: true, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
  const p1 = new T.Mesh(new T.PlaneGeometry(1.0, 0.5), mk); p1.position.set(ex + 0.012, H - 0.55, -0.55); p1.rotation.y = Math.PI / 2; grp.add(p1);
  const p2 = new T.Mesh(new T.PlaneGeometry(1.4, 0.7), mk); p2.position.set(-L / 2 + 1.1, H - 0.6, Wd / 2 + 0.005); grp.add(p2);
}

/* vertical fuel tank on a pad, with a ladder */
function tank(b, g) {
  const r = Math.min(b.w, b.d) / 2 - 0.06, H = b.h;
  const grp = new T.Group(); grp.position.set(b.x, b.y, b.z); g.add(grp);
  const paint = mat('paint', b.c, { tint: 1.0, rough: 0.45 });
  mesh(boxM(b.w, 0.15, b.d), mat('concrete', '#9a9a96'), grp).position.y = 0.075;
  const shell = new T.CylinderGeometry(r, r, H - 0.55, 28, 1, true); const uv = shell.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * Math.PI * r, uv.getY(i) * (H - 0.55));
  mesh(shell, paint, grp).position.y = 0.15 + (H - 0.55) / 2;
  const dome = new T.SphereGeometry(r, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.4 / r, 1);
  mesh(dome, paint, grp).position.y = H - 0.4;
  const hoops = [];
  for (const y of [0.5, H * 0.5, H - 0.5]) hoops.push({ g: new T.TorusGeometry(r + 0.01, 0.025, 6, 40), m: M4(0, y, 0, 0, Math.PI / 2) });
  for (const s of [-0.22, 0.22]) {                                                                                   // ladder rails from the ground, bolted to the shell
    hoops.push({ g: boxM(0.05, H - 0.1, 0.05), m: M4(s, (H - 0.1) / 2, r + 0.18) });
    for (const y of [0.6, H * 0.5, H - 0.5]) hoops.push({ g: boxM(0.04, 0.04, 0.2), m: M4(s, y, r + 0.08) });
  }
  for (let y = 0.4; y < H - 0.2; y += 0.3) hoops.push({ g: new T.CylinderGeometry(0.015, 0.015, 0.44, 6), m: M4(0, y, r + 0.18, 0, 0, Math.PI / 2) });
  hoops.push({ g: new T.CylinderGeometry(0.06, 0.06, 1.2, 10), m: M4(r + 0.06, 0.7, 0) });                            // outlet pipe
  mesh(merge(hoops), plain('#4b4d4f', 0.6, 0.5), grp);
}

/* sandbags: instanced bags laid in staggered courses that fill the box */
let bagGeo = null;
function makeBag() {
  if (bagGeo) return bagGeo;
  const g = new T.BoxGeometry(1, 1, 1, 6, 2, 2), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // pillow: round the edges and puff the middle
    const ax = Math.abs(x) * 2, az = Math.abs(z) * 2;
    const puff = (1 - Math.pow(ax, 2.4)) * (1 - Math.pow(az, 3));
    y *= 0.3 + 0.7 * Math.sqrt(Math.max(0, puff));
    z *= 1 - 0.28 * Math.pow(ax, 3);                                  // pinched, folded ends
    x *= 1 - 0.14 * Math.pow(Math.abs(y) * 2, 2); z *= 1 - 0.2 * Math.pow(Math.abs(y) * 2, 2);
    p.setXYZ(i, x * 0.56, y * 0.15, z * 0.32);
    uv.setXY(i, uv.getX(i) * 0.6, uv.getY(i) * 0.35);
  }
  g.computeVertexNormals();
  return (bagGeo = g);
}
function sandbags(b) {
  const alongX = b.w >= b.d, L = alongX ? b.w : b.d, D = alongX ? b.d : b.w;
  const courses = Math.max(1, Math.round(b.h / 0.135)), ch = b.h / courses;
  const across = D > 0.55 ? 2 : 1;
  for (let c = 0; c < courses; c++) {
    const n = Math.max(1, Math.round(L / 0.6)), step = L / n, off = (c % 2) * step / 2;
    for (let a = 0; a < across; a++) {
      const zc = across === 1 ? 0 : (a - 0.5) * D / 2;
      for (let i = 0; i < n + (c % 2 ? 0 : 0); i++) {
        let u = -L / 2 + step / 2 + i * step + off; if (u > L / 2 - 0.15) u -= L;
        if (u < -L / 2 + 0.1) continue;
        const x = alongX ? b.x + u : b.x + zc, z = alongX ? b.z + zc : b.z + u;
        const yaw = (alongX ? 0 : Math.PI / 2) + rand(-0.06, 0.06);
        ctx.bags.push({ x, y: b.y + ch * (c + 0.5), z, yaw, rx: rand(-0.04, 0.04), s: rand(0.94, 1.06), sy: ch / 0.135, sz: across === 1 ? Math.min(1.25, D / 0.32) : (D / 2) / 0.32 });
      }
    }
  }
}
function flushBags(g) {
  const list = ctx.bags; if (!list.length) return;
  const sb = Object.entries(ctx.m.mats || {}).find(([c, k]) => k === 'sandbag');
  const im = new T.InstancedMesh(makeBag(), mat('sandbag', sb ? sb[0] : '#b39a6a'), list.length);
  const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler();
  const tc = new T.Color();
  list.forEach((s, i) => {
    e.set(s.rx, s.yaw, rand(-0.03, 0.03)); q.setFromEuler(e); m4.compose(new V3(s.x, s.y, s.z), q, new V3(s.s, s.sy, s.sz)); im.setMatrixAt(i, m4);
    const k = rand(0.84, 1.08); tc.setRGB(k, k * rand(0.97, 1.01), k * rand(0.93, 1.0)); im.setColorAt(i, tc);
  });
  im.castShadow = im.receiveShadow = true; g.add(im);
}

/* wooden crate: plank core with a frame of boards on every face */
function crate(b, g) {
  const grp = new T.Group(); grp.position.set(b.x, b.y, b.z); g.add(grp);
  const w = b.w, h = b.h, d = b.d, t = 0.035, bw = 0.1;
  mesh(boxM(w - 2 * t, h - 2 * t, d - 2 * t), mat('wood', b.c), grp).position.y = h / 2;
  const fr = [], add = (sx, sy, sz, x, y, z, ry = 0, rz = 0) => fr.push({ g: boxM(sx, sy, sz), m: M4(x, y, z, ry, 0, rz) });
  for (const s of [-1, 1]) {
    // faces perpendicular to z
    add(w, bw, t, 0, bw / 2, s * (d / 2 - t / 2)); add(w, bw, t, 0, h - bw / 2, s * (d / 2 - t / 2));
    add(bw, h - 2 * bw, t, -w / 2 + bw / 2, h / 2, s * (d / 2 - t / 2)); add(bw, h - 2 * bw, t, w / 2 - bw / 2, h / 2, s * (d / 2 - t / 2));
    const dl = Math.hypot(w - 2 * bw, h - 2 * bw); add(dl, bw * 0.9, t * 0.8, 0, h / 2, s * (d / 2 - t / 2), 0, Math.atan2(h - 2 * bw, w - 2 * bw) * s);
    // faces perpendicular to x
    add(t, bw, d - 2 * t, s * (w / 2 - t / 2), bw / 2, 0); add(t, bw, d - 2 * t, s * (w / 2 - t / 2), h - bw / 2, 0);
    add(t, h - 2 * bw, bw, s * (w / 2 - t / 2), h / 2, -d / 2 + t + bw / 2); add(t, h - 2 * bw, bw, s * (w / 2 - t / 2), h / 2, d / 2 - t - bw / 2);
    // lid boards
    add(w, t, bw, 0, h - t / 2, s * (d / 2 - bw / 2)); add(bw, t, d - 2 * bw, s * (w / 2 - bw / 2), h - t / 2, 0);
  }
  mesh(merge(fr), mat('wood', b.c, { mul: 0.8 }), grp);
}

/* oil drums: three ribbed drums filling the footprint */
let drumGeo = null;
function makeDrum() {
  if (drumGeo) return drumGeo;
  const r = 0.29, h = 0.88, prof = [];
  const pts = [[0, 0], [r - 0.02, 0], [r, 0.02], [r, 0.29], [r + 0.012, 0.3], [r + 0.012, 0.32], [r, 0.33], [r, 0.55], [r + 0.012, 0.56], [r + 0.012, 0.58], [r, 0.59], [r, h - 0.02], [r - 0.02, h], [r - 0.03, h - 0.01], [0, h - 0.01]];
  pts.forEach(([x, y]) => prof.push(new T.Vector2(x, y)));
  const g = new T.LatheGeometry(prof, 24), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * Math.PI * r, uv.getY(i) * h);
  return (drumGeo = g);
}
function drums(b, g) {
  const s = Math.min(b.w, b.d) / 1.0;
  const spots = [[-0.23, -0.2], [0.23, -0.2], [0.0, 0.22]];
  const geo = merge(spots.map(([x, z]) => ({ g: makeDrum(), m: M4(x * s, 0, z * s, rand(0, 6)) })));
  const me = mesh(geo, mat('paint', b.c, { tint: 1.0, rough: 0.5, metal: 0.4 }), g); me.position.set(b.x, b.y, b.z);
}

/* rubble pile: lumpy mound plus broken chunks */
function mound(b, g, material, round = 0.55, noise = 0.12) {
  const nx = 18, nz = 18, geo = new T.PlaneGeometry(b.w + 0.3, b.d + 0.3, nx, nz); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, uv = geo.attributes.uv, hw = (b.w + 0.3) / 2, hd = (b.d + 0.3) / 2;
  const ph = [rand(0, 6), rand(0, 6), rand(0, 6)];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), ax = Math.min(1, Math.abs(x) / hw), az = Math.min(1, Math.abs(z) / hd);
    const e = Math.max(0, (1 - Math.pow(ax, 2.2)) * (1 - Math.pow(az, 2.2)));
    let y = b.h * Math.pow(e, round);
    y += e * b.h * noise * (Math.sin(x * 3.1 + ph[0]) * Math.sin(z * 2.7 + ph[1]) + 0.5 * Math.sin(x * 7.3 + z * 6.1 + ph[2]));
    p.setY(i, Math.max(0, y)); uv.setXY(i, x, z);
  }
  geo.computeVertexNormals();
  const me = mesh(geo, material, g); me.position.set(b.x, b.y, b.z); me.castShadow = true;
  return me;
}
function rubble(b, g) {
  mound(b, g, mat('dirt', '#8a8070', { tint: 0.35 }), 0.6, 0.18);
  const n = Math.round(b.w * b.d * 2.2);
  for (let i = 0; i < n; i++) {
    const x = rand(-b.w / 2, b.w / 2) * 0.9, z = rand(-b.d / 2, b.d / 2) * 0.9;
    const e = (1 - Math.pow(Math.abs(x) / (b.w / 2), 2.2)) * (1 - Math.pow(Math.abs(z) / (b.d / 2), 2.2));
    ctx.chunks.push({ x: b.x + x, y: b.y + b.h * Math.pow(Math.max(0, e), 0.6) * 0.85, z: b.z + z, s: rand(0.12, 0.45), brick: Math.random() < 0.35 });
  }
}
function flushChunks(g) {
  const list = ctx.chunks; if (!list.length) return;
  const geo = new T.DodecahedronGeometry(0.5, 0), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 1.3, p.getY(i) * 0.6, p.getZ(i));
  geo.computeVertexNormals();
  const uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i) + p.getY(i); }
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  for (const brick of [false, true]) {
    const L = list.filter(c => c.brick === brick); if (!L.length) continue;
    const im = new T.InstancedMesh(geo, brick ? mat('brick', '#ffffff', { tint: 0 }) : mat('concrete', '#a49c90'), L.length);
    const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler();
    L.forEach((c, i) => { e.set(rand(-0.5, 0.5), rand(0, 6.3), rand(-0.5, 0.5)); q.setFromEuler(e); m4.compose(new V3(c.x, c.y, c.z), q, new V3(c.s * rand(0.8, 1.4), c.s, c.s * rand(0.7, 1.2))); im.setMatrixAt(i, m4); });
    im.castShadow = im.receiveShadow = true; g.add(im);
  }
}

/* burnt-out car hulk */
function wreck(b, g) {
  const alongX = b.w >= b.d, L = alongX ? b.w : b.d, Wd = (alongX ? b.d : b.w) - 0.15;
  const grp = new T.Group(); grp.position.set(b.x, b.y, b.z); grp.rotation.y = (alongX ? 0 : Math.PI / 2) + rand(-0.05, 0.05); g.add(grp);
  const hl = L / 2;
  const side = [[-hl, 0.38], [-hl + 0.05, 0.62], [-hl + 0.9, 0.8], [-0.55, 0.85], [hl - 0.55, 0.86], [hl, 0.72], [hl, 0.38], [hl - 0.45, 0.3], [hl - 0.75, 0.55], [hl - 1.3, 0.55], [hl - 1.55, 0.3],
    [-hl + 1.55, 0.3], [-hl + 1.3, 0.55], [-hl + 0.75, 0.55], [-hl + 0.45, 0.3]];
  const shape = new T.Shape(side.map(([x, y]) => new T.Vector2(x, y)));
  const body = new T.ExtrudeGeometry(shape, { depth: Wd, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
  body.translate(0, 0, -Wd / 2);
  const uv = body.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.6, uv.getY(i) * 0.6);
  const burnt = mat('rustmetal', '#4a3b31', { tint: 0.75, rough: 0.85, metal: 0.25, mul: 0.75 });
  mesh(body, burnt, grp);
  // cabin: pillars and roof, open windows
  const cab = [], add = (w, h, d, x, y, z, rz = 0) => cab.push({ g: boxM(w, h, d), m: M4(x, y, z, 0, 0, rz) });
  add(1.5, 0.06, Wd - 0.1, 0.35, 1.47, 0);
  for (const s of [-1, 1]) {
    add(0.08, 0.68, 0.07, -0.55, 1.15, s * (Wd / 2 - 0.08), -0.75); add(0.07, 0.6, 0.07, 0.35, 1.16, s * (Wd / 2 - 0.08)); add(0.08, 0.66, 0.07, 1.25, 1.15, s * (Wd / 2 - 0.08), 0.55);
  }
  mesh(merge(cab), burnt, grp);
  mesh(boxM(L - 1.2, 0.08, Wd - 0.2), plain('#141210', 1.0), grp).position.set(0.2, 0.84, 0);             // charred interior
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {                                                       // wheel rims (tyres burnt away)
    const w = new T.Mesh(new T.CylinderGeometry(0.27, 0.27, 0.18, 14), plain('#3b2a22', 0.8, 0.4)); w.rotation.x = Math.PI / 2;
    w.position.set(sx * (hl - 1.02), 0.27, sz * (Wd / 2 - 0.05)); w.castShadow = true; grp.add(w);
  }
}

/* clear ice block */
function ice(b, g) {
  const m = plain('#bfe3f2', 0.12, 0.0, { transparent: true, opacity: 0.82 });
  m.envMapIntensity = 1.4; m.envMap = W.env; if (!envMats.includes(m)) envMats.push(m);
  const geo = new T.BoxGeometry(b.w, b.h, b.d, 3, 2, 3), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 1 + 0.04 * Math.sin(p.getX(i) * 5 + p.getZ(i) * 3); p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k); }
  geo.computeVertexNormals();
  const me = mesh(geo, m, g); me.position.set(b.x, b.y + b.h / 2, b.z);
}

/* ---------- pine tree ---------- */
let pineMat = null, snowCap = null;
W.tree = (d, g) => {
  const s = d.s || 1, tr = new T.Group(); tr.position.set(d.x, 0, d.z); tr.scale.setScalar(s); tr.rotation.y = rand(0, 6);
  const trunk = new T.CylinderGeometry(0.13, 0.26, 5.4, 9, 1, true), uv = trunk.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.2, uv.getY(i) * 5.4);
  // during a map build every tree goes into three merged meshes (bark, needles, snow): 3 draw calls for the whole wood
  const B_ = ctx && (ctx.trees || (ctx.trees = { bark: [], pine: [], snow: [] })), tM = B_ && M4(d.x, 0, d.z, tr.rotation.y, 0, 0, s);
  const add = (geo, m3, key, c) => { if (B_) B_[key].push({ g: geo, m: tM.clone().multiply(m3) }); else tr.add(c()); };
  add(trunk, M4(0, 2.7, 0), 'bark', () => { const tm = new T.Mesh(trunk, mat('bark', '#8a7a6a')); tm.position.y = 2.7; tm.castShadow = true; return tm; });
  if (!pineMat) {
    const t = TL.load(TEX + 'pine.png'); t.wrapS = T.RepeatWrapping; t.anisotropy = 4;
    pineMat = new T.MeshStandardMaterial({ map: t, color: '#3d6b45', roughness: 0.9, alphaTest: 0.45, side: T.DoubleSide });
    snowCap = new T.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.85 });
  }
  const tiers = 7;
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1), r = 2.1 * (1 - f * 0.82) + 0.25, h = 1.5 - f * 0.45, y = 1.3 + f * 4.1;
    const cone = new T.ConeGeometry(r, h, 14, 3, true), p = cone.attributes.position, cu = cone.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const yy = p.getY(i), droop = yy < 0 ? -0.18 * Math.random() : 0;
      p.setXYZ(i, p.getX(i) * (1 + 0.12 * Math.random()), yy + droop, p.getZ(i) * (1 + 0.12 * Math.random()));
      cu.setXY(i, cu.getX(i) * 5, cu.getY(i));
    }
    cone.computeVertexNormals();
    add(cone, M4(0, y, 0, k * 0.7), 'pine', () => { const c = new T.Mesh(cone, pineMat); c.position.y = y; c.castShadow = true; c.rotation.y = k * 0.7; return c; });
    if (d.snow !== false) {
      const scg = new T.ConeGeometry(r * 0.62, h * 0.42, 10, 1, true);
      add(scg, M4(0, y + h * 0.3, 0, k), 'snow', () => { const sc = new T.Mesh(scg, snowCap); sc.position.y = y + h * 0.3; sc.rotation.y = k; return sc; });
    }
  }
  if (!B_) g.add(tr);
  return true;
};


/* HESCO barrier: a row (and stack) of wire-mesh baskets filled with sand, each with bulging sides */
function hesco(b, g) {
  const alongX = b.w >= b.d, L = alongX ? b.w : b.d, Tk = alongX ? b.d : b.w;
  const n = Math.max(1, Math.round(L / 1.1)), len = L / n, rows = Math.max(1, Math.round(b.h / 1.25)), hh = b.h / rows;
  const parts = [];
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    const geo = new T.BoxGeometry(len - 0.04, hh - 0.02, Tk, 2, 3, 2), P = geo.attributes.position, uv = geo.attributes.uv, nr = geo.attributes.normal;
    for (let k = 0; k < P.count; k++) {
      const x = P.getX(k), y = P.getY(k), z = P.getZ(k);
      const fx = 1 - Math.pow(Math.abs(x) / (len / 2), 2), fy = 1 - Math.pow(Math.abs(y) / (hh / 2), 2), fz = 1 - Math.pow(Math.abs(z) / (Tk / 2), 2);
      const bul = 0.05 + Math.random() * 0.02;
      // sides bulge out (more near the bottom where the sand sits heavier); top sags a little
      if (Math.abs(nr.getZ(k)) > 0.5) P.setZ(k, z + Math.sign(z) * bul * fx * fy * (1.2 - 0.4 * (y / hh + 0.5)));
      else if (Math.abs(nr.getX(k)) > 0.5) P.setX(k, x + Math.sign(x) * bul * 0.6 * fz * fy);
      else if (nr.getY(k) > 0.5) P.setY(k, y - 0.04 * fx * fz);
      // UVs in metres, so the wire grid keeps its size
      const ax = Math.abs(nr.getX(k)) > 0.5, ay = Math.abs(nr.getY(k)) > 0.5;
      uv.setXY(k, (ax ? z : x) + i * len, ay ? z : y + r * hh);
    }
    geo.computeVertexNormals();
    parts.push({ g: geo, m: M4(alongX ? -L / 2 + len * (i + 0.5) : 0, hh * (r + 0.5), alongX ? 0 : -L / 2 + len * (i + 0.5), alongX ? 0 : Math.PI / 2) });
  }
  const me = mesh(merge(parts), mat('hesco', b.c), g); me.position.set(b.x, b.y, b.z);
}

/* fire: flickering flame sprites, rising smoke and a warm glow on the ground */
let flameTex = null, smokeTex = null, glowTex = null;
function blobTex(inner, outer, tall) {
  const c = document.createElement('canvas'); c.width = 64; c.height = tall ? 128 : 64; const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, c.height * (tall ? 0.66 : 0.5), 2, 32, c.height * (tall ? 0.6 : 0.5), 32);
  inner.forEach(([o, col]) => gr.addColorStop(o, col)); gr.addColorStop(1, outer);
  x.fillStyle = gr;
  if (tall) { x.beginPath(); x.moveTo(32, 0); x.bezierCurveTo(60, 50, 64, 90, 32, 128); x.bezierCurveTo(0, 90, 4, 50, 32, 0); x.fill(); }
  else x.fillRect(0, 0, 64, c.height);
  return new T.CanvasTexture(c);
}
function fire(d, g, anim) {
  flameTex = flameTex || blobTex([[0, 'rgba(255,250,220,1)'], [0.35, 'rgba(255,190,60,0.9)'], [0.7, 'rgba(240,80,10,0.45)']], 'rgba(200,40,0,0)', true);
  smokeTex = smokeTex || blobTex([[0, 'rgba(40,36,34,0.55)'], [0.6, 'rgba(50,46,44,0.25)']], 'rgba(60,56,54,0)', false);
  glowTex = glowTex || blobTex([[0, 'rgba(255,140,40,0.55)'], [0.5, 'rgba(255,90,20,0.18)']], 'rgba(255,60,0,0)', false);
  const s = d.s || 1, f = new T.Group(); f.position.set(d.x, 1.1, d.z); g.add(f);
  const glow = new T.Mesh(new T.PlaneGeometry(7 * s, 7 * s), new T.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.set(d.x, 0.03, d.z); g.add(glow);
  const flames = [], smoke = [];
  for (let i = 0; i < 9; i++) {
    const m = new T.SpriteMaterial({ map: flameTex, color: '#ffffff', transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    const sp = new T.Sprite(m); f.add(sp);
    flames.push({ sp, life: i / 9, ox: rand(-0.35, 0.35) * s, oz: rand(-0.35, 0.35) * s, sp0: rand(0.9, 1.4) });
  }
  for (let i = 0; i < 6; i++) {
    const m = new T.SpriteMaterial({ map: smokeTex, color: '#ffffff', transparent: true, depthWrite: false });
    const sp = new T.Sprite(m); f.add(sp); smoke.push({ sp, life: i / 6, ox: rand(-0.3, 0.3), oz: rand(-0.3, 0.3) });
  }
  const hot = new T.Color('#fff3c4'), cool = new T.Color('#ff5a12');
  anim.push((t, dt) => {
    flames.forEach(q => {
      q.life += dt * q.sp0; if (q.life >= 1) { q.life -= 1; q.ox = rand(-0.35, 0.35) * s; q.oz = rand(-0.35, 0.35) * s; }
      const L = q.life, w = (0.95 - 0.6 * L) * s * (0.9 + 0.2 * Math.sin(t * 13 + q.sp0 * 7));
      q.sp.position.set(q.ox * (1 - L), L * 1.5 * s, q.oz * (1 - L));
      q.sp.scale.set(w, w * 1.7, 1);
      q.sp.material.opacity = Math.sin(Math.PI * Math.min(1, L * 1.15)) * 0.9;
      q.sp.material.color.copy(hot).lerp(cool, L);
    });
    smoke.forEach(q => {
      q.life += dt * 0.22; if (q.life >= 1) { q.life -= 1; q.ox = rand(-0.3, 0.3); q.oz = rand(-0.3, 0.3); }
      const L = q.life, w = (1.0 + 3.2 * L) * s;
      q.sp.position.set(q.ox + L * 1.6, 1.4 * s + L * 7 * s, q.oz + L * 0.6);
      q.sp.scale.set(w, w, 1); q.sp.material.opacity = Math.sin(Math.PI * L) * 0.75;
    });
    glow.material.opacity = 0.85 + 0.15 * Math.sin(t * 17) * Math.sin(t * 5.3);
  });
}

/* radar: lattice mast with a turning parabolic dish */
function radar(d, g, anim) {
  const r = new T.Group(); r.position.set(d.x, d.y || 0, d.z); g.add(r);
  const steel = plain('#7d858b', 0.45, 0.6), white = plain('#dfe3e6', 0.5, 0.1), dk = plain('#2a2f33', 0.6, 0.4);
  const legs = [];
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; legs.push({ g: new T.CylinderGeometry(0.05, 0.07, 2.3, 6), m: M4(Math.cos(a) * 0.32, 1.15, Math.sin(a) * 0.32, 0, Math.sin(a) * 0.12, -Math.cos(a) * 0.12) }); }
  for (let k = 0; k < 4; k++) legs.push({ g: new T.BoxGeometry(0.75 - k * 0.1, 0.05, 0.05), m: M4(0, 0.4 + k * 0.5, 0.36 - k * 0.04, 0) }, { g: new T.BoxGeometry(0.05, 0.05, 0.75 - k * 0.1), m: M4(0.36 - k * 0.04, 0.4 + k * 0.5, 0, 0) });
  mesh(merge(legs), steel, r);
  const head = new T.Group(); head.position.y = 2.3; r.add(head);
  mesh(new T.CylinderGeometry(0.3, 0.3, 0.35, 12), dk, head);
  const pts = []; for (let i = 0; i <= 12; i++) { const x = i / 12 * 1.5; pts.push(new T.Vector2(x, x * x * 0.22)); }
  const dish = mesh(new T.LatheGeometry(pts, 28), Object.assign(white.clone(), { side: T.DoubleSide }), head);
  dish.rotation.x = -Math.PI / 2 + 0.45; dish.position.set(0, 0.95, 0.2);
  const feed = mesh(new T.CylinderGeometry(0.06, 0.1, 0.25, 8), dk, head); feed.position.set(0, 0.95 + Math.cos(0.45) * 0.0, 0.2); feed.position.addScaledVector(new V3(0, Math.sin(0.45), Math.cos(0.45)), -0.95);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3, rim = new V3(Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0.37).applyEuler(dish.rotation).add(dish.position);
    const len = rim.distanceTo(feed.position), st = mesh(new T.CylinderGeometry(0.02, 0.02, len, 5), steel, head);
    st.position.copy(rim).add(feed.position).multiplyScalar(0.5); st.quaternion.setFromUnitVectors(new V3(0, 1, 0), rim.clone().sub(feed.position).normalize());
  }
  const arm = mesh(new T.BoxGeometry(0.12, 0.9, 0.12), dk, head); arm.position.set(0, 0.55, 0.05);
  anim.push(t => { head.rotation.y = t * 0.6; });
}

/* distant rock formation: sandstone mesa (desert) or snowy peak (mountains) */
const hash3 = (x, y, z) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t, H = (i, j, k) => hash3(xi + i, yi + j, zi + k);
  return L(L(L(H(0, 0, 0), H(1, 0, 0), u), L(H(0, 1, 0), H(1, 1, 0), u), v), L(L(H(0, 0, 1), H(1, 0, 1), u), L(H(0, 1, 1), H(1, 1, 1), u), v), w);
}
const fbm = (x, y, z, o = 4) => { let a = 0, f = 1, amp = 0.5; for (let i = 0; i < o; i++) { a += amp * vnoise(x * f, y * f, z * f); f *= 2.03; amp *= 0.5; } return a; };
function rockFormation(d, g, id) {
  const snowy = id === 'frost', H = snowy ? d.h * 1.3 : d.h * 1.7, R = snowy ? d.h * 0.85 : d.h * 1.45;
  const RS = snowy ? 48 : d.small ? 28 : 40, HS = snowy ? 18 : d.small ? 20 : 26;
  const geo = new T.CylinderGeometry(1, 1, 1, RS, HS, false), P = geo.attributes.position, UV = geo.attributes.uv, C = [];
  const torso = (HS + 1) * (RS + 1), sd = rand(0, 50);
  const rock = new T.Color('#5b636b'), snow = new T.Color('#f3f6f9');
  // desert butte: a talus apron, three sandstone cliffs stepping in at ledges, vertical gullies and a flat caprock
  const LEDGE = [0.15, 0.47, 0.77, 0.93], STEP = [1, 0.885, 0.79, 0.76];
  // each tier steps in by a different amount round the rock, so the tiers are not rings of a cake
  const inset = (i, cx, cz) => i ? 0.1 * fbm(cx * 2.4 + sd + i * 7.3, 1.1, cz * 2.4, 3) : 0;
  const butte = (t, cx, cz) => {
    if (t < LEDGE[0]) return 1 + 0.5 * Math.pow((LEDGE[0] - t) / LEDGE[0], 1.6);
    for (let i = 1; i < LEDGE.length; i++) if (t < LEDGE[i]) return STEP[i - 1] - inset(i - 1, cx, cz) - 0.025 * (t - LEDGE[i - 1]) / (LEDGE[i] - LEDGE[i - 1]);
    return STEP[3] - inset(3, cx, cz);
  };
  for (let k = 0; k < P.count; k++) {
    const ux = P.getX(k), uz = P.getZ(k), t = P.getY(k) + 0.5, a = Math.atan2(uz, ux), r0 = Math.hypot(ux, uz);
    const cx = Math.cos(a), cz = Math.sin(a);
    let rr, y = t * H;
    if (snowy) {
      // peak profile with ridges: radius shrinks with height, ridged noise carves gullies
      const ridge = 1 - Math.abs(fbm(cx * 2.2 + sd, t * 3.5, cz * 2.2, 4) * 2 - 1);
      rr = R * Math.pow(1 - t, 1.15) * (0.55 + 0.8 * ridge) * (0.8 + 0.4 * fbm(cx * 5, t * 6 + sd, cz * 5, 3));
      y += (fbm(cx * 2 + sd, 0, cz * 2, 3) - 0.5) * H * 0.18 * t;
    } else {
      // footprint, the same at every height so the cliffs stay vertical: broad lobes plus a broken, angular edge
      const plan = 0.5 + 0.95 * fbm(cx * 1.2 + sd, 0.3, cz * 1.2, 5) + 0.14 * (fbm(cx * 3.2 + sd, 0.7, cz * 3.2, 3) - 0.5);
      const gully = 1 - 0.1 * (1 - Math.abs(fbm(cx * 7 + sd, t * 1.3, cz * 7, 3) * 2 - 1));   // ridged noise: vertical grooves down the cliffs
      rr = R * 0.7 * plan * butte(t, cx, cz) * (t < LEDGE[0] ? 1 : gully);
    }
    const top = r0 < 0.01 && t > 0.5;
    P.setXYZ(k, cx * rr * (r0 < 0.01 ? 0 : 1), top ? (snowy ? H * 1.02 : H) : y, cz * rr * (r0 < 0.01 ? 0 : 1));
    // texture coordinates in metres: around and up the cliffs, flat on the caps
    if (k < torso) UV.setXY(k, UV.getX(k) * Math.PI * 2 * R * 0.7, y); else UV.setXY(k, P.getX(k), P.getZ(k));
  }
  geo.computeVertexNormals();
  const N = geo.attributes.normal;
  for (let k = 0; k < P.count; k++) {
    const y = P.getY(k), t = y / H, ny = N.getY(k), n = fbm(P.getX(k) * 0.08 + sd, y * 0.08, P.getZ(k) * 0.08, 3);
    let c;
    if (snowy) { const sn = ny > 0.82 - n * 0.3 || t > 0.72 + n * 0.2 || t < 0.04; c = sn ? snow.clone().multiplyScalar(0.88 + n * 0.12) : rock.clone().multiplyScalar(0.6 + n * 0.7); }
    else {
      // strata: each cliff its own shade, thin darker beds, sand caught on the ledges, a paler caprock
      const layer = t < LEDGE[0] ? 0 : t < LEDGE[1] ? 1 : t < LEDGE[2] ? 2 : t < LEDGE[3] ? 3 : 4;
      const tint = [[0.88, 0.8, 0.72], [0.84, 0.68, 0.6], [0.95, 0.84, 0.76], [0.8, 0.64, 0.56], [0.92, 0.86, 0.8]][layer];
      const bed = Math.sin(t * 70 + n * 4) > 0.55 ? 0.82 : 1;
      c = new T.Color(tint[0], tint[1], tint[2]).multiplyScalar((0.6 + n * 0.32) * bed);
      if (ny > 0.6) c.lerp(new T.Color(0.74, 0.64, 0.52), 0.55);
    }
    C.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(C, 3));
  let rockMat;
  if (snowy) rockMat = new T.MeshLambertMaterial({ vertexColors: true });
  else if (W.milMats && W.milMats.rockR) rockMat = ctx.rockMat || (ctx.rockMat = W.milMats.rockR());
  else rockMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const me = mesh(geo, rockMat, g, false); me.receiveShadow = false;
  me.position.set(d.x, -0.6, d.z); me.rotation.y = rand(0, 6);
  if (!snowy && !d.small) { // a couple of smaller buttes beside the main one
    [[0.55, 1.15, 0.6], [0.4, -1.05, 0.45]].forEach(([k, side, hk]) => {
      const off = new V3(Math.cos(side), 0, Math.sin(side)).multiplyScalar(R * 1.25);
      rockFormation({ x: d.x + off.x, z: d.z + off.z, h: d.h * hk, small: true }, g, id);
    });
  }
}

/* ---------- distant scenery ---------- */
// UVs follow the ground plane's (500 m plane), so the ground material carries on seamlessly onto the ring
function ring(R0, R1, seg, rings, heightFn, colorFn) {
  const P = [], C = [], I = [], U = [];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings, R = R0 + (R1 - R0) * t;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R, y = heightFn(a, t, x, z);
      P.push(x, y, z); U.push((x + 250) / 500, (250 - z) / 500); const c = colorFn(y, t, a); C.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b2 = a + seg + 1; I.push(a, a + 1, b2, a + 1, b2 + 1, b2);
  }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new T.Float32BufferAttribute(C, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); geo.setIndex(I); geo.computeVertexNormals();
  return geo;
}
function backdrop(m, g) {
  const id = m.id, S2 = m.size;
  if (W.backdrops[id]) { W.backdrops[id](m, g); return; }
  const ns = (a, k, ph) => Math.sin(a * k + ph) * 0.5 + 0.5;
  const ph = [rand(0, 6), rand(0, 6), rand(0, 6), rand(0, 6)];
  const gmat = () => { const gm = W.ground(m); gm.vertexColors = true; return gm; };
  const one = new T.Color(1, 1, 1);
  if (id === 'dust') {
    const mesaC = new T.Color(1.02, 0.8, 0.62);
    const geo = ring(S2 + 6, 260, 96, 10, (a, t) => {
      const dune = 5 * ns(a, 7, ph[0]) * ns(a, 3, ph[1]) + 3 * ns(a, 13, ph[2]) * t;
      const mesa = t > 0.6 ? 26 * Math.pow(Math.max(0, Math.sin(a * 2 + ph[3])), 6) * (t - 0.6) / 0.4 : 0;
      return (dune + mesa) * Math.sin(Math.min(1, t * 3) * Math.PI / 2) - 0.05;
    }, (y, t) => one.clone().multiplyScalar(0.97 + Math.min(y, 8) * 0.006).lerp(mesaC, Math.max(0, Math.min(1, (y - 9) / 8))));
    mesh(geo, gmat(), g, false).receiveShadow = false;
  } else if (id === 'frost') {
    const rock = new T.Color(0.42, 0.46, 0.51);
    const geo = ring(S2 + 6, 320, 120, 12, (a, t) => {
      const hill = 4 * ns(a, 6, ph[0]) * Math.min(1, t * 4);
      const peaks = t > 0.35 ? (40 + 50 * ns(a, 3, ph[1])) * Math.pow(ns(a, 11, ph[2]) * 0.6 + ns(a, 23, ph[3]) * 0.4, 1.6) * Math.min(1, (t - 0.35) / 0.4) : 0;
      return hill + peaks - 0.05;
    }, (y, t, a) => (y > 28 + 10 * Math.sin(a * 17) || y < 6) ? one.clone() : rock.clone().lerp(one, Math.max(0, (y - 18) / 30)));
    mesh(geo, gmat(), g, false).receiveShadow = false;
  } else if (id === 'ruins') {
    const geo = ring(S2 + 6, 120, 64, 4, (a, t) => 1.5 * ns(a, 9, ph[0]) * Math.min(1, t * 3) - 0.05, (y) => one.clone().multiplyScalar(0.9 + y * 0.05));
    mesh(geo, gmat(), g, false).receiveShadow = false;
  }
}

/* city building for the skyline (replaces plain 'tower' boxes): concrete with window grid */
let winTex = null;
function windows() {
  if (winTex) return winTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const x = c.getContext('2d');
  x.fillStyle = '#6d6862'; x.fillRect(0, 0, 256, 512);
  for (let r = 0; r < 16; r++) for (let k = 0; k < 8; k++) {
    const lit = Math.random(); x.fillStyle = lit < 0.08 ? '#ffb45a' : lit < 0.5 ? '#1b1a1c' : '#2c2a2b';
    if (Math.random() < 0.08) continue;
    x.fillRect(k * 32 + 6, r * 32 + 8, 20, 18);
  }
  x.fillStyle = 'rgba(0,0,0,0.25)'; for (let r = 0; r < 16; r++) x.fillRect(0, r * 32 + 29, 256, 3);
  winTex = new T.CanvasTexture(c); winTex.wrapS = winTex.wrapT = T.RepeatWrapping; return winTex;
}
W.decor = (d, g, anim, col) => {
  if (W.kinds[d.t]) return W.kinds[d.t](d, g, anim, col || (() => {})) !== false;
  if (d.t === 'tree') return W.tree(d, g);
  if (d.t === 'fire' && anim) { fire(d, g, anim); return true; }
  if (d.t === 'radar' && anim) { radar(d, g, anim); return true; }
  if (d.t === 'tower' && ctx && ctx.m.id !== 'ruins') { rockFormation(d, g, ctx.m.id); return true; }
  if (d.t === 'tower') {
    const city = ctx && ctx.m.id === 'ruins';
    const geo = boxM(12, d.h, 12), uv = geo.attributes.uv;
    if (city) { for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 12, uv.getY(i) / 12); }
    const t = city ? windows() : null;
    const m = city ? new T.MeshStandardMaterial({ map: t, color: '#ffffff', roughness: 0.9, emissive: '#ff9a40', emissiveMap: t, emissiveIntensity: 0.35 })
      : mat('concrete', d.c || '#c9b28a', { tint: 0.7 });
    const me = new T.Mesh(geo, m); me.position.set(d.x, d.h / 2, d.z); g.add(me);
    const top = new T.Mesh(boxM(6, 5, 7), city ? m : mat('concrete', d.c || '#c9b28a', { tint: 0.7 })); top.position.set(d.x + 3, d.h + 2.5, d.z - 2); g.add(top);
    if (city) { // broken floors: a jagged notch on one corner
      const n = new T.Mesh(boxM(5, 6, 5), plain('#2a2522', 1)); n.position.set(d.x - 4, d.h - 2, d.z + 4); n.rotation.y = 0.3; g.add(n);
    }
    return true;
  }
  return false;
};

/* ground material for the map */
W.ground = m => {
  const gr = m.groundTex || {};   // a map can name its own ground texture: { name, tile, lerp, mul, ns }
  const name = gr.name || (m.id === 'dust' ? 'sand' : m.id === 'frost' ? 'snowground' : 'dirt');
  const tl = gr.tile || PHOTO_TILE[name] || 9, rep = [500 / tl, 500 / tl], map = tex(name, false, rep), nmap = tex(name, true, rep);
  const tint = new T.Color('#ffffff').lerp(new T.Color(m.ground), gr.lerp != null ? gr.lerp : m.id === 'ruins' ? 0.35 : 0.25);
  tint.multiplyScalar(gr.mul || (m.id === 'dust' ? 0.6 : m.id === 'frost' ? 0.5 : 1));
  const gm = new T.MeshStandardMaterial({ color: tint, map, normalMap: nmap, roughness: 0.95, metalness: 0 });
  const ns = gr.ns || (m.id === 'ruins' ? 0.75 : m.id === 'frost' ? 1.8 : 1.3); gm.normalScale.set(ns, ns);
  return gm;
};
// shared with town.js
W.kinds = {}; W.propKinds = {}; W.backdrops = {};
Object.assign(W, { tex, plain, boxM, merge, mesh, M4, ring, KINDS, rand });
W.ctx = () => ctx;
})();
