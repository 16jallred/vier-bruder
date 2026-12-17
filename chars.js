/* VIER BRÜDER — realistic soldier builder.
   Loads one rigged, animated human body (soldier.glb) and dresses it per character:
   camo uniform, gloves, boots, plate carrier, beard, caps, hair and glasses.
   Arms are posed with two-bone IK so the hands always hold the weapon. */
(() => {
'use strict';
const T = window.THREE;
const V3 = T.Vector3, Q = T.Quaternion;
const API = { ok: false, ready: null };
window.VB_CHARS = API;
if (!T || !T.GLTFLoader) { API.ready = Promise.resolve(false); return; }

let base = null, clips = {}, cache = {};
const stdMat = (c, o = {}) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.85, metalness: 0 }, o));

/* ---------- tiny 3D value noise for camo ---------- */
function hash(x, y, z) { let h = x * 374761393 + y * 668265263 + z * 2147483647; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const s = t => t * t * (3 - 2 * t), u = s(xf), v = s(yf), w = s(zf);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash(xi + dx, yi + dy, zi + dz);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
function hairTex(col) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 500; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,.25)' : 'rgba(255,255,255,.12)'; g.fillRect(Math.random() * 64, Math.random() * 64, 1, 2 + Math.random() * 4); }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 3); return t;
}
function fabricTex(col) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 2) { g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, y, 64, 1); }
  for (let x = 0; x < 64; x += 2) { g.fillStyle = 'rgba(255,255,255,.04)'; g.fillRect(x, 0, 1, 64); }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(4, 4); return t;
}

let headGeo = null, headTex = null;
function loadHead() {
  return new Promise(res => {
    new T.GLTFLoader().load('head.json', g => {
      let mesh = null; g.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
      if (!mesh) return res();
      // keep the head and neck, drop the shoulders of the scan
      const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      const pos = src.attributes.position, keep = [];
      for (let i = 0; i < pos.count; i += 3) if (pos.getY(i) > -1.7 && pos.getY(i + 1) > -1.7 && pos.getY(i + 2) > -1.7) keep.push(i, i + 1, i + 2);
      const out = new T.BufferGeometry();
      ['position', 'normal', 'uv'].forEach(n => { const a = src.attributes[n]; if (!a) return; const arr = new Float32Array(keep.length * a.itemSize); keep.forEach((k, j) => { for (let c = 0; c < a.itemSize; c++) arr[j * a.itemSize + c] = a.array[k * a.itemSize + c]; }); out.setAttribute(n, new T.BufferAttribute(arr, a.itemSize)); });
      headGeo = out;
      const tl = new T.TextureLoader();
      headTex = { map: tl.load('head-color.jpg'), normal: tl.load('head-normal.jpg') };
      headTex.map.flipY = false; headTex.normal.flipY = false;
      res();
    }, null, () => res());
  });
}
API.ready = new Promise(res => {
  const loader = new T.GLTFLoader();
  loader.load('soldier.json', g => {
    base = g.scene;
    g.animations.forEach(a => { clips[a.name.toLowerCase()] = a; });
    // drop root motion from the hips so the body stays where the game puts it
    Object.values(clips).forEach(c => c.tracks = c.tracks.filter(t => !/Hips\.position$/.test(t.name) || (t.values = t.values.map((v, i) => i % 3 === 1 ? v : (i % 3 === 0 ? t.values[0] : t.values[2])), true)));
    loadHead().then(() => { API.ok = true; res(true); });
  }, ev => { if (API.onProgress && ev.total) API.onProgress(ev.loaded / ev.total); }, () => res(false));
});

/* colour every vertex by the bone it follows: skin, gloves, boots or camo */
function paint(mesh, look, joints) {
  const geo = mesh.geometry.clone(), pos = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  const bones = mesh.skeleton.bones, n = pos.count, col = new Float32Array(n * 3);
  const C = h => new T.Color(h);
  const camo = look.camo.map(C), skin = C(look.skin), glove = C('#1c1c1c'), boot = C('#2b241c'), tattoo = C('#3a4a55');
  const pants = look.camo.map(c => C(c).multiplyScalar(0.92));
  const v = new V3();
  const info = { head: new T.Box3(), torso: new T.Box3(), hips: new T.Box3(), pts: [] };
  for (let i = 0; i < n; i++) {
    let best = 0, bw = -1;
    for (let k = 0; k < 4; k++) { const w = sw.array[i * 4 + k]; if (w > bw) { bw = w; best = si.array[i * 4 + k]; } }
    const name = bones[best].name;
    v.fromBufferAttribute(pos, i); mesh.boneTransform(i, v); v.applyMatrix4(mesh.matrixWorld);
    let c;
    const nz = vnoise(v.x * 9, v.y * 9, v.z * 9) * 0.65 + vnoise(v.x * 23, v.y * 23, v.z * 23) * 0.35;
    const cam = arr => nz < 0.42 ? arr[0] : nz < 0.58 ? arr[1] : arr[2];
    if (/Head|Neck|Eye/.test(name)) { c = skin; if (/Head/.test(name)) { info.head.expandByPoint(v); info.pts.push(v.clone()); } }
    else if (/Hand/.test(name)) c = glove;
    else if (/Foot|Toe/.test(name)) c = boot;
    else if (/ForeArm/.test(name) && look.rolled) c = (look.tattoo && /Right/.test(name) && nz > 0.62) ? tattoo : skin;
    else if (/Leg/.test(name)) c = cam(pants);
    else c = cam(camo);
    if (/Spine/.test(name)) info.torso.expandByPoint(v);
    if (/Hips/.test(name)) info.hips.expandByPoint(v);
    if (joints) c = c.clone().multiplyScalar(0.8);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new T.BufferAttribute(col, 3));
  if (headGeo && !joints) {
    // hide the mannequin's own head: fold its vertices into a point inside the neck
    let anchor = -1; const hidden = [];
    for (let i = 0; i < n; i++) {
      let best = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.array[i * 4 + k]; if (w > bw) { bw = w; best = si.array[i * 4 + k]; } }
      const nm = bones[best].name; if (/Head|Eye/.test(nm)) hidden.push(i); else if (/Neck/.test(nm) && anchor < 0) anchor = i;
    }
    const p = geo.attributes.position, ax = p.getX(Math.max(anchor, 0)), ay = p.getY(Math.max(anchor, 0)), az = p.getZ(Math.max(anchor, 0));
    hidden.forEach(i => p.setXYZ(i, ax, ay, az)); p.needsUpdate = true;
  } else if (headGeo && joints) {
    const p = geo.attributes.position; let anchor = -1; const hidden = [];
    for (let i = 0; i < n; i++) { let best = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.array[i * 4 + k]; if (w > bw) { bw = w; best = si.array[i * 4 + k]; } } const nm = bones[best].name; if (/Head|Eye/.test(nm)) hidden.push(i); else if (anchor < 0 && /Neck/.test(nm)) anchor = i; }
    const a = Math.max(anchor, 0); hidden.forEach(i => p.setXYZ(i, p.getX(a), p.getY(a), p.getZ(a)));
  }
  return { geo, info };
}

function make(chId, CH) {
  const look = CH.look;
  const model = T.SkeletonUtils.clone(base);
  // normalise to 1.8 m tall
  model.updateMatrixWorld(true);
  let top = null; model.traverse(o => { if (o.isBone && /HeadTop_End$/.test(o.name)) top = o; });
  const h = top ? top.getWorldPosition(new V3()).y : 1.8;
  model.scale.multiplyScalar(1.8 / (h || 1.8)); model.updateMatrixWorld(true);

  const bones = {}; model.traverse(o => { if (o.isBone) bones[o.name.replace(/^mixamorig:?_?/, '')] = o; });
  const fab = fabricTex('#ffffff');
  const bodyMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, skinning: true, map: fab });
  let info = null;
  const key = chId;
  model.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const joints = /Joint/i.test(o.name) || /Joint/i.test(o.material && o.material.name);
    const ck = key + (joints ? 'j' : 's');
    if (!cache[ck]) cache[ck] = paint(o, look, joints);
    o.geometry = cache[ck].geo; if (!joints) info = cache[ck].info;
    o.material = bodyMat; o.castShadow = true; o.frustumCulled = false;
  });
  const head = info.head, torso = info.torso;
  const hc = head.getCenter(new V3()), hs = head.getSize(new V3());
  const eyeL = bones.LeftEye ? bones.LeftEye.getWorldPosition(new V3()) : new V3(hc.x + 0.03, hc.y + 0.02, head.max.z);
  const eyeR = bones.RightEye ? bones.RightEye.getWorldPosition(new V3()) : new V3(hc.x - 0.03, hc.y + 0.02, head.max.z);
  const eyeY = (eyeL.y + eyeR.y) / 2;
  const zAt = (y0, y1, xr) => { let z = -1; for (const p of info.pts) if (p.y > y0 && p.y < y1 && Math.abs(p.x - hc.x) < xr && p.z > z) z = p.z; return z > -1 ? z : head.max.z; };
  const faceZ = zAt(eyeY - 0.02, eyeY + 0.02, 0.05);
  const add = (geo, mat, x, y, z, bone, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); m.castShadow = true;
    model.add(m); m.updateMatrixWorld(true); (bones[bone] || model).attach(m); return m;
  };
  const skinM = stdMat(look.skin, { roughness: 0.7 });
  const dark = stdMat('#111111', { roughness: 0.5 });
  const sph = (wS = 0, wL = Math.PI * 2, tS = 0, tL = Math.PI) => new T.SphereGeometry(1, 22, 16, wS, wL, tS, tL);
  const hw = hs.x / 2, hd = hs.z / 2, topY = head.max.y;
  if (headGeo) buildScanHead(); else {
  // face: nose, brows, eyes
  add(new T.SphereGeometry(1, 10, 8), skinM, hc.x, eyeY - 0.032, faceZ + 0.004, 'Head', 0.014, 0.024, 0.02);
  const browCol = look.hair || look.beard || '#2a211b';
  [eyeL, eyeR].forEach(e => {
    add(new T.BoxGeometry(0.036, 0.009, 0.01), stdMat(browCol), e.x, eyeY + 0.024, faceZ - 0.002, 'Head', 1, 1, 1, 0, 0, e.x > 0 ? -0.12 : 0.12);
    if (look.glasses !== 'sun') { add(new T.SphereGeometry(0.0105, 10, 8), stdMat('#f2efe8', { roughness: 0.3 }), e.x, eyeY, faceZ - 0.009, 'Head'); add(new T.SphereGeometry(0.0055, 8, 6), stdMat('#3b2a1e', { roughness: 0.2 }), e.x, eyeY, faceZ - 0.0, 'Head'); }
  });
  // beard (lower half ellipsoid around the jaw) and moustache
  if (look.beard) {
    const bm = new T.MeshStandardMaterial({ color: look.beard, roughness: 1, map: hairTex(look.beard) }), s = look.beardSize || 1;
    add(sph(0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), bm, hc.x, eyeY - 0.035, hc.z + 0.012, 'Head', hw * 1.04, 0.06 + 0.04 * s, (faceZ - hc.z) * 1.08);
    add(new T.BoxGeometry(0.06, 0.016, 0.02), bm, hc.x, eyeY - 0.056, faceZ + 0.008, 'Head');
  }
  // hair (top half ellipsoid, tilted back so the forehead shows)
  if (look.hair) {
    const hm = new T.MeshStandardMaterial({ color: look.hair, roughness: 0.95, map: hairTex(look.hair) });
    add(sph(0, Math.PI * 2, 0, Math.PI * 0.5), hm, hc.x, eyeY + 0.01, hc.z - 0.01, 'Head', hw * 1.07, (topY - eyeY) * 1.02, hd * 1.06, -0.32);
  }
  // cap
  if (look.cap) {
    const cm = new T.MeshStandardMaterial({ color: look.cap, roughness: 0.9, map: fabricTex(look.cap) });
    const dir = look.capBack ? -1 : 1;
    add(sph(0, Math.PI * 2, 0, Math.PI * 0.5), cm, hc.x, eyeY + 0.028, hc.z, 'Head', hw * 1.12, (topY - eyeY) * 0.95, hd * 1.1, -0.12 * dir);
    add(new T.CylinderGeometry(1, 1, 0.01, 20, 1, false, -Math.PI / 2, Math.PI), cm, hc.x, eyeY + 0.03, hc.z, 'Head', hw * 1.12, 1, hd * 1.75, 0.1 * dir, dir > 0 ? 0 : Math.PI, 0);
    add(new T.BoxGeometry(0.045, 0.03, 0.005), stdMat('#c9b48a'), hc.x, eyeY + 0.07, hc.z + dir * (hd * 1.1 - 0.002), 'Head', 1, 1, 1, -0.3 * dir, dir > 0 ? 0 : Math.PI);
  }
  // glasses
  if (look.glasses === 'sun') {
    add(new T.CylinderGeometry(1, 1, 0.03, 24, 1, true, -0.95, 1.9), stdMat('#0b0b0b', { metalness: 0.9, roughness: 0.12, side: T.DoubleSide }), hc.x, eyeY + 0.002, hc.z, 'Head', hw * 1.1, 1, faceZ + 0.012 - hc.z);
  } else if (look.glasses === 'clear') {
    const fm = stdMat('#0c0c0c', { roughness: 0.4 });
    [eyeL, eyeR].forEach(e => add(new T.TorusGeometry(0.019, 0.0035, 4, 4), fm, e.x, eyeY, faceZ + 0.01, 'Head', 1.25, 0.8, 1, 0, 0, Math.PI / 4));
    add(new T.BoxGeometry(0.016, 0.004, 0.004), fm, hc.x, eyeY + 0.006, faceZ + 0.01, 'Head');
    [-1, 1].forEach(sx => add(new T.BoxGeometry(0.004, 0.004, faceZ - hc.z + 0.01), fm, hc.x + sx * hw * 1.0, eyeY + 0.004, (faceZ + hc.z) / 2, 'Head'));
  }
  // comms earpiece
  add(new T.CylinderGeometry(0.022, 0.022, 0.018, 12), dark, hc.x - hw - 0.006, eyeY - 0.015, hc.z - 0.01, 'Head', 1, 1, 1, 0, 0, Math.PI / 2);
  // shemagh / bandana around the neck
  const nk = bones.Neck ? bones.Neck.getWorldPosition(new V3()) : new V3(0, head.min.y, 0);
  add(new T.TorusGeometry(0.07, 0.032, 8, 18), new T.MeshStandardMaterial({ color: look.bandana, roughness: 1, map: fabricTex(look.bandana) }), nk.x, nk.y + 0.025, nk.z + 0.01, 'Neck', 1, 1.15, 1.4, Math.PI / 2);
  }
  function buildScanHead() {
    // scanned head (units of the scan, ~0.055 m each); accessories are authored in the same units
    const S = 0.056, hg = new T.Group(); hg.scale.setScalar(S);
    const tint = new T.Color(look.skin).lerp(new T.Color('#ffffff'), 0.55);
    const hm = new T.MeshStandardMaterial({ map: headTex.map, normalMap: headTex.normal, color: tint, roughness: 0.62, metalness: 0 });
    const face = new T.Mesh(headGeo, hm); face.castShadow = true; hg.add(face);
    const A = (geo, m, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => { const me = new T.Mesh(geo, m); me.position.set(x, y, z); me.scale.set(sx, sy, sz); me.rotation.set(rx, ry, rz); me.castShadow = true; hg.add(me); return me; };
    const U = { eyeY: 1.45, eyeX: 0.68, eyeZ: 1.86, nose: 2.6, top: 3.97 };
    // open eyes over the scan's closed lids
    if (look.glasses !== 'sun') [-1, 1].forEach(sx => {
      A(new T.SphereGeometry(0.2, 12, 8), stdMat('#e2dcd0', { roughness: 0.25 }), sx * U.eyeX, U.eyeY, U.eyeZ - 0.04, 1.05, 0.48, 0.5);
      A(new T.SphereGeometry(0.085, 10, 8), stdMat('#2e2219', { roughness: 0.15 }), sx * U.eyeX, U.eyeY, U.eyeZ + 0.05, 1, 1, 0.4);
    });
    const hairM = c => new T.MeshStandardMaterial({ color: c, roughness: 1, map: hairTex(c) });
    // eyebrows
    const browCol = look.hair || look.beard || '#2a211b';
    [-1, 1].forEach(sx => A(new T.BoxGeometry(0.62, 0.11, 0.14), hairM(browCol), sx * 0.7, 1.85, 2.02, 1, 1, 1, 0, sx * 0.25, sx * -0.1));
    if (look.beard) {
      const bm = hairM(look.beard), bs = look.beardSize || 1;
      A(sph(0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), bm, 0, 0.3, 0.5, 1.74, 1.45 + 0.45 * bs, 1.62);
      
      A(new T.CylinderGeometry(1, 1, 0.85, 18, 1, true, -1.2, 2.4), bm, 0, 0.72, 0.45, 1.76, 1, 1.55);
    }
    if (look.hair) A(sph(0, Math.PI * 2, 0, Math.PI * 0.5), hairM(look.hair), 0, 1.9, 0.12, 1.98, 2.2, 2.42, -0.05);
    if (look.cap) {
      const cm = new T.MeshStandardMaterial({ color: look.cap, roughness: 0.9, map: fabricTex(look.cap) });
      const dir = look.capBack ? -1 : 1;
      A(sph(0, Math.PI * 2, 0, Math.PI * 0.5), cm, 0, 2.1, 0.1, 2.02, 2.08, 2.42, -0.03 * dir);
      A(new T.CylinderGeometry(1, 1, 0.12, 22, 1, false, -Math.PI / 2, Math.PI), cm, 0, 2.18, 0.05, 1.9, 1, 3.3, 0.08 * dir, dir > 0 ? 0 : Math.PI, 0);
      A(new T.BoxGeometry(0.75, 0.55, 0.08), stdMat('#c9b48a'), 0, 3.05, 0.05 + dir * 2.12, 1, 1, 1, -0.45 * dir, dir > 0 ? 0 : Math.PI);
    }
    if (look.glasses === 'sun') A(new T.CylinderGeometry(1, 1, 0.55, 28, 1, true, -1.0, 2.0), stdMat('#080808', { metalness: 0.9, roughness: 0.1, side: T.DoubleSide }), 0, U.eyeY + 0.05, 0.35, 1.72, 1, 1.85);
    else if (look.glasses === 'clear') {
      const fm = stdMat('#0c0c0c', { roughness: 0.35 });
      [-1, 1].forEach(sx => A(new T.TorusGeometry(0.36, 0.06, 4, 4), fm, sx * U.eyeX, U.eyeY, 2.15, 1.3, 0.85, 1, 0, 0, Math.PI / 4));
      A(new T.BoxGeometry(0.3, 0.07, 0.07), fm, 0, U.eyeY + 0.1, 2.25);
      [-1, 1].forEach(sx => A(new T.BoxGeometry(0.07, 0.07, 2.2), fm, sx * 1.62, U.eyeY + 0.08, 1.0));
    }
    A(new T.CylinderGeometry(0.42, 0.42, 0.35, 14), dark, -1.95, 1.0, 0.2, 1, 1, 1, 0, 0, Math.PI / 2);
    // place: eyes on the mannequin's eye line, face slightly ahead of the old face
    hg.position.set(hc.x, eyeY - U.eyeY * S + 0.005, faceZ - U.nose * S + 0.03);
    model.add(hg); hg.updateMatrixWorld(true); (bones.Head || model).attach(hg);
    const nk = bones.Neck ? bones.Neck.getWorldPosition(new V3()) : new V3(0, head.min.y, 0);
    add(new T.TorusGeometry(0.075, 0.034, 8, 18), new T.MeshStandardMaterial({ color: look.bandana, roughness: 1, map: fabricTex(look.bandana) }), nk.x, nk.y + 0.0, nk.z + 0.015, 'Neck', 1, 1.15, 1.5, Math.PI / 2);
  }
  // plate carrier
  const tc = torso.getCenter(new V3()), ts = torso.getSize(new V3());
  const vestM = new T.MeshStandardMaterial({ color: look.vest, roughness: 0.95, map: fabricTex(look.vest) });
  const pouchM = new T.MeshStandardMaterial({ color: new T.Color(look.vest).multiplyScalar(1.25), roughness: 0.95, map: fabricTex('#ffffff') });
  const vy = tc.y - ts.y * 0.02, vh = ts.y * 0.95;
  add(new T.BoxGeometry(ts.x * 1.05, vh, 0.06), vestM, tc.x, vy, torso.max.z - 0.002, 'Spine2');
  add(new T.BoxGeometry(ts.x * 1.05, vh, 0.06), vestM, tc.x, vy, torso.min.z + 0.002, 'Spine2');
  add(new T.BoxGeometry(ts.x * 1.12, vh * 0.75, ts.z * 0.9), vestM, tc.x, vy - vh * 0.05, tc.z, 'Spine2');
  add(new T.BoxGeometry(ts.x * 1.15, vh * 0.4, ts.z + 0.07), vestM, tc.x, vy - vh * 0.38, tc.z, 'Spine1');
  [-1, 0, 1].forEach(i => add(new T.BoxGeometry(ts.x * 0.24, vh * 0.34, 0.045), pouchM, tc.x + i * ts.x * 0.27, vy - vh * 0.2, torso.max.z + 0.045, 'Spine2'));
  add(new T.BoxGeometry(ts.x * 0.16, vh * 0.3, 0.05), pouchM, tc.x - ts.x * 0.28, vy + vh * 0.28, torso.max.z + 0.045, 'Spine2');
  add(new T.BoxGeometry(0.02, 0.12, 0.02), dark, tc.x - ts.x * 0.28, vy + vh * 0.5, torso.max.z + 0.05, 'Spine2');
  [-1, 1].forEach(sx => add(new T.BoxGeometry(0.06, 0.03, ts.z * 1.1), vestM, tc.x + sx * ts.x * 0.25, vy + vh * 0.55, tc.z, 'Spine2'));
  // belt, holster, knee pads
  const hipC = info.hips.getCenter(new V3()), hipS = info.hips.getSize(new V3());
  add(new T.BoxGeometry(hipS.x * 0.8, 0.05, hipS.z * 0.85), stdMat('#1d1c19'), hipC.x, hipC.y + hipS.y * 0.38, hipC.z, 'Hips');
  ['LeftUpLeg', 'RightUpLeg'].forEach((b, i) => { if (!bones[b]) return; const p = bones[b].getWorldPosition(new V3()); const sx = i ? -1 : 1;
    add(new T.BoxGeometry(0.05, 0.14, 0.12), new T.MeshStandardMaterial({ color: look.camo[1], roughness: 1, map: fabricTex(look.camo[1]) }), p.x + sx * 0.09, p.y - 0.2, p.z + 0.0, b); });
  add(new T.BoxGeometry(0.06, 0.18, 0.1), stdMat('#1a1a1a'), hipC.x - hipS.x * 0.55, hipC.y - 0.06, hipC.z, 'RightUpLeg');
  ['LeftLeg', 'RightLeg'].forEach(b => { if (!bones[b]) return; const p = bones[b].getWorldPosition(new V3()); add(new T.BoxGeometry(0.1, 0.11, 0.05), stdMat('#1e1d1a'), p.x, p.y, p.z + 0.07, b); });

  // bulk up the chest and shoulders a little, keeping arms and head their normal size
  const bulk = (b, x, z) => { if (bones[b]) bones[b].scale.set(x, 1, z); };
  bulk('Spine1', 1.14, 1.18); bulk('Spine2', 1.06, 1.06);
  const inv = 1 / (1.14 * 1.06), invz = 1 / (1.18 * 1.06);
  ['Neck', 'LeftShoulder', 'RightShoulder'].forEach(b => { if (bones[b]) bones[b].scale.set(inv, 1, invz); });
  // wrap so the soldier faces -Z like the rest of the game
  const root = new T.Group(); root.rotation.order = 'YXZ';
  model.rotation.y = Math.PI; root.add(model);
  const shoulderY = bones.RightArm ? bones.RightArm.getWorldPosition(new V3()).y : 1.42;
  const aim = new T.Group(); aim.position.set(0, shoulderY - 0.02, 0); root.add(aim);
  const holder = new T.Group(); holder.position.set(0.12, -0.08, -0.3); aim.add(holder);
  const headProxy = new T.Group(); // menu writes head.rotation.y here
  const mixer = new T.AnimationMixer(model);
  const act = {}; ['idle', 'walk', 'run'].forEach(k => { if (clips[k]) { act[k] = mixer.clipAction(clips[k]); act[k].play(); act[k].setEffectiveWeight(k === 'idle' ? 1 : 0); } });
  mixer.update(Math.random() * 2);
  const w = { idle: 1, walk: 0, run: 0 };
  const tmp = { a: new V3(), b: new V3(), c: new V3(), t: new V3(), p: new V3(), q: new Q(), q2: new Q(), q3: new Q() };

  function aimBone(bone, childW, targetW) {
    const bw = bone.getWorldPosition(new V3());
    const cur = childW.clone().sub(bw).normalize(), want = targetW.clone().sub(bw).normalize();
    if (cur.lengthSq() < 1e-6 || want.lengthSq() < 1e-6) return;
    const dq = new Q().setFromUnitVectors(cur, want);
    const bq = bone.getWorldQuaternion(new Q()), pq = bone.parent.getWorldQuaternion(new Q()).invert();
    bone.quaternion.copy(pq.multiply(dq.multiply(bq)));
    bone.updateMatrixWorld(true);
  }
  function ik(up, lo, hand, target, pole) {
    if (!up || !lo || !hand) return;
    const A = up.getWorldPosition(new V3()), B = lo.getWorldPosition(new V3()), Cc = hand.getWorldPosition(new V3());
    const l1 = A.distanceTo(B), l2 = B.distanceTo(Cc);
    let d = A.distanceTo(target); d = Math.min(Math.max(d, Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
    const dir = target.clone().sub(A).normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hgt = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const pd = pole.clone().sub(A); pd.addScaledVector(dir, -pd.dot(dir)); if (pd.lengthSq() < 1e-8) pd.set(0, -1, 0); pd.normalize();
    const E = A.clone().addScaledVector(dir, a).addScaledVector(pd, hgt);
    aimBone(up, B, E);
    aimBone(lo, hand.getWorldPosition(new V3()), A.clone().addScaledVector(dir, d));
  }
  const soldier = {
    dbg: { head: head.clone(), torso: torso.clone(), hips: info.hips.clone(), eyeL, eyeR, neck: bones.Neck && bones.Neck.getWorldPosition(new V3()), sh: bones.RightArm.getWorldPosition(new V3()) },
    root, aim, holder, head: headProxy, legs: [new T.Group(), new T.Group()], gun: null, gunId: null, real: true,
    animate(dt, speed, back, pitch) {
      const tgt = speed > 6 ? 'run' : speed > 0.5 ? 'walk' : 'idle';
      for (const k in w) { w[k] += ((k === tgt ? 1 : 0) - w[k]) * Math.min(1, dt * 8); if (act[k]) act[k].setEffectiveWeight(w[k]); }
      if (act.walk) act.walk.timeScale = (back ? -1 : 1) * Math.max(0.6, speed / 2.2);
      if (act.run) act.run.timeScale = (back ? -1 : 1) * Math.max(0.8, speed / 6.5);
      mixer.update(dt);
      // upper body follows the aim a little, head follows more
      if (bones.Spine1) bones.Spine1.rotation.x += -pitch * 0.25;
      if (bones.Spine2) bones.Spine2.rotation.x += -pitch * 0.25;
      if (bones.Head) { bones.Head.rotation.x += -pitch * 0.3; bones.Head.rotation.y += headProxy.rotation.y; }
      root.updateMatrixWorld(true);
      const g = soldier.gun; if (!g) return;
      const gr = g.userData.grips;
      const right = new V3(1, 0, 0).applyQuaternion(root.getWorldQuaternion(new Q()));
      const tR = g.localToWorld(gr.r.clone()), tL = g.localToWorld(gr.l.clone());
      const sR = bones.RightArm.getWorldPosition(new V3()), sL = bones.LeftArm.getWorldPosition(new V3());
      ik(bones.RightArm, bones.RightForeArm, bones.RightHand, tR, sR.clone().addScaledVector(right, 0.35).add(new V3(0, -0.5, 0)));
      ik(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, tL, sL.clone().addScaledVector(right, -0.35).add(new V3(0, -0.5, 0)));
    },
  };
  return soldier;
}
API.make = make;
})();
