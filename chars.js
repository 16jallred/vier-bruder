/* VIER BRÜDER — realistic soldiers.
   Every soldier is a professionally made, fully rigged human from the Microsoft Rocketbox
   avatar library (MIT licence). Our build tools swap in each character's face, recolour the
   uniform to the poster's dark camo, and bake in the beard, cap, glasses and scarf.
   The body plays real motion-capture idle / walk / jog / run clips; the arms use two-bone IK
   so the hands always hold the weapon, and the fingers are curled into a grip. */
(() => {
'use strict';
const T = window.THREE;
const V3 = T.Vector3, Q = T.Quaternion;
const API = { ok: false, ready: null, onProgress: null, tone: 0.55 };
window.VB_CHARS = API;
if (!T || !T.GLTFLoader || !T.SkeletonUtils) { API.ready = Promise.resolve(false); return; }

const DIR = 'soldiers/', GDIR = 'guns/';
const GUNS = ['rifle', 'smg', 'sniper', 'launcher', 'pistol', 'shotgun', 'lmg', 'dmr'];
const gunProto = {}, holds = {}, LOD_DIST = 5;           // metres at which a gun switches to its light version
const MODELS = ['blitz', 'boom', 'hawk', 'rust'];
const HEIGHT = 1.8;                         // game units (metres) to the top of the head
const proto = {};                           // model id -> { scene, mats }
let clips = {}, speeds = { walk: 1.5, jog: 2.88, run: 5.84 };
const TL = new T.TextureLoader();
const texCache = {}, texWait = [];
let lowDetail = false;

function tex(file, rep, dir) {
  const k = (dir || DIR) + file + (rep ? '@' + rep.join('x') : '');
  if (texCache[k]) return texCache[k];
  let done; texWait.push(new Promise(r => { done = r; }));
  const t = TL.load((dir || DIR) + file, () => done(), undefined, () => done());
  t.flipY = false; t.anisotropy = 4;
  if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return (texCache[k] = t);
}
/* reflections: materials that ask for them get the current map's sky as an environment map */
const envMats = [];
API.env = null; API.materials = [];
API.addMaterial = (m, envI) => { if (envI) { m.envMapIntensity = envI; m.envMap = API.env; envMats.push(m); } API.materials.push({ m, gun: true }); return m; };   // for gear made elsewhere (grenade.js)
API.setEnv = t => { API.env = t; envMats.forEach(m => { m.envMap = t; m.needsUpdate = true; }); };
function material(m, gun) {
  const e = m.userData || {}, dir = gun ? GDIR : DIR;
  const nm = new T.MeshStandardMaterial({ name: m.name, skinning: !gun, roughness: e.rough != null ? e.rough : 0.85, metalness: e.metal || 0 });
  const envI = e.env != null ? e.env : (gun ? 0.45 + 0.9 * (e.metal || 0) : null);
  if (envI != null) { nm.envMapIntensity = envI; nm.envMap = API.env; envMats.push(nm); }
  const rep = e.repeat || (gun ? [1, 1] : null);      // gun UVs tile (box-projected)
  if (e.map) nm.map = tex(e.map, rep, dir);
  if (e.normalMap) { const ns = e.nscale != null ? e.nscale : 0.9; nm.normalMap = tex(e.normalMap, gun ? [1, 1] : null, dir); nm.normalScale.set(ns, ns); }
  if (e.ormMap) nm.roughnessMap = nm.metalnessMap = tex(e.ormMap, null, dir);     // green = roughness, blue = metalness
  if (e.emissive) nm.emissive.set(e.emissive);
  if (e.color) nm.color.set(e.color);
  nm.color.multiplyScalar(API.tone);   // textures are true albedo; the maps' sun + sky are bright
  if (e.alphaTest) nm.alphaTest = e.alphaTest;
  if (e.side) nm.side = T.DoubleSide;
  if (e.flat) nm.flatShading = true;
  if (e.transparent) { nm.transparent = true; nm.opacity = e.opacity != null ? e.opacity : 1; nm.depthWrite = false; }
  if (e.kind && window.VB_HEADS) VB_HEADS.patch(nm, e.kind);
  API.materials.push({ m: nm, gun: !!gun });          // room.js repaints them as green plastic on the Toy Room map
  return nm;
}

/* ---------- loading ---------- */
const progress = {};
function report() {
  if (!API.onProgress) return;
  const v = Object.values(progress); API.onProgress(v.reduce((a, b) => a + b, 0) / (MODELS.length + 1));
}
function loadModel(id) {
  return new Promise(res => {
    new T.GLTFLoader().load(DIR + id + '.json', g => {
      const mats = {};
      g.scene.traverse(o => {
        if (!o.isMesh) return;
        const src = o.material; if (!mats[src.name]) mats[src.name] = material(src);
        o.material = mats[src.name];
      });
      proto[id] = { scene: g.scene, mats, top: g.scene.userData.top };
      if (window.VB_HEADS) VB_HEADS.lod(g.scene);
      progress[id] = 0.9; report(); res(true);
    }, ev => { if (ev.total) { progress[id] = 0.9 * ev.loaded / ev.total; report(); } }, () => res(false));
  });
}
function loadGun(id) {
  return new Promise(res => new T.GLTFLoader().load(GDIR + id + '.json', g => {
    const mats = {};
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      const src = o.material; o.material = mats[src.name] || (mats[src.name] = material(src, true));
      o.castShadow = true;
    });
    const node = g.scene.getObjectByName(id) || g.scene.children[0], lo = g.scene.getObjectByName(id + '_lo');
    const fins = g.scene.getObjectByName(id + '_fins'); if (fins) fins.visible = false;   // they open once the rocket is out
    if (lo) {                                    // far-away version: a few thousand triangles, swapped in by distance
      const lod = new T.LOD(); lod.addLevel(node, 0); lod.addLevel(lo, LOD_DIST); g.scene.add(lod);
    }
    gunProto[id] = { scene: g.scene, ex: (node && node.userData) || {}, box: new T.Box3().setFromObject(node) };
    res(true);
  }, undefined, () => res(false)));
}
API.ready = Promise.all([
  ...GUNS.map(loadGun),
  fetch(DIR + 'anims.json').then(r => r.json()).then(j => {
    j.clips.forEach(c => { clips[c.name] = T.AnimationClip.parse(c); });
    if (j.speeds) speeds = j.speeds;
  }).catch(() => {}),
  fetch(GDIR + 'holds.json').then(r => r.json()).then(j => { Object.keys(j).forEach(id => { holds[id] = { r: readHold(j[id].r), l: readHold(j[id].l) }; if (j[id].rest) holds[id].rest = new V3(...j[id].rest); }); }).catch(() => {}),
  ...MODELS.map(loadModel),
]).then(r => Promise.all(texWait).then(() => {
  MODELS.forEach(id => { progress[id] = 1; }); report();
  API.ok = MODELS.some(id => proto[id]) && !!clips.idle;
  return API.ok;
}));
/* how each hand holds each gun, fitted offline to the real shapes of the hand and the gun (guns/holds.json):
   c grip point, w wrist, f finger direction, n palm normal (gun space), q the 15 finger joint turns, thumb first */
function readHold(o) {
  const q = [];
  for (let i = 0; i < 45; i += 3) { const v = new V3(o.q[i], o.q[i + 1], o.q[i + 2]), a = v.length(); q.push(a > 1e-5 ? new Q().setFromAxisAngle(v.divideScalar(a), a) : new Q()); }
  return { c: new V3(...o.c), w: new V3(...o.w), f: new V3(...o.f), n: new V3(...o.n), q };
}
const mirrorHold = h => {      // the same hold for the other hand
  const m = v => new V3(-v.x, v.y, v.z);
  return { c: m(h.c), w: m(h.w), f: m(h.f), n: m(h.n), q: h.q.map(q => new Q(-q.x, -q.y, q.z, q.w)) };
};
const shiftHold = (h, x) => ({ c: h.c.clone().add(new V3(x, 0, 0)), w: h.w.clone().add(new V3(x, 0, 0)), f: h.f, n: h.n, q: h.q });
/* realistic weapon models; returns null so the engine can fall back to its simple guns */
API.gun = model => {
  const id = model === 'twin' ? 'pistol' : model, P = gunProto[id];
  if (!P || !P.ex.grips) return null;
  const V = a => new V3(a[0], a[1], a[2]), ex = P.ex, g = new T.Group();
  const add = x => { const c = P.scene.clone(true); c.position.x = x; g.add(c); };
  if (model === 'twin') {
    add(-0.17); add(0.17);
    g.userData = {
      model, grips: { r: V(ex.grips.r).add(new V3(0.17, 0, 0)), l: V(ex.grips.r).add(new V3(-0.17, 0, 0)) },
      poses: { r: 'grip', l: 'gripL' }, hand: { r: ex.hand.r, l: ex.hand.r },
      muzzles: [V(ex.muzzles[0]).add(new V3(-0.17, 0, 0)), V(ex.muzzles[0]).add(new V3(0.17, 0, 0))], hold: new V3(-0.12, 0, 0),
    };
  } else {
    add(0);
    g.userData = { model, grips: { r: V(ex.grips.r), l: V(ex.grips.l) }, poses: ex.poses || {}, hand: ex.hand || {}, muzzles: (ex.muzzles || [[0, 0, -0.5]]).map(V),
      sight: ex.sight ? V(ex.sight) : null, ads: ex.ads ? V(ex.ads) : null, eye: ex.eye || 0.2, len: P.box.max.z - P.box.min.z, butt: P.box.max.z };
    if (ex.mag) g.userData.mag = ex.mag;
    if (ex.hold) g.userData.hold = V(ex.hold);
    else if (model === 'pistol') g.userData.hold = new V3(-0.1, 0.045, -0.2);   // pistol held out in front of the face, arms nearly straight
    else g.userData.hold = new V3(0, 0, 0.35 - P.box.max.z);   // stock butt in the shoulder pocket
  }
  if (ex.caps) g.userData.caps = ex.caps;
  g.traverse(o => { if (/_rocket(_lo)?$/.test(o.name)) (g.userData.rocket = g.userData.rocket || []).push(o); });
  const hf = holds[id];
  if (hf) g.userData.fit = model === 'twin' ? { r: shiftHold(hf.r, 0.17), l: shiftHold(mirrorHold(hf.r), -0.17) } : hf;
  return g;
};
/* the launcher's rocket on its own, for the flight: the tip at the origin, flying toward +z, fins open */
API.rocket = () => {
  const src = API.ok && gunProto.launcher && gunProto.launcher.scene.getObjectByName('launcher_rocket'); if (!src) return null;
  const g = new T.Group(), r = src.clone(true), k = src.parent.scale.x, z = gunProto.launcher.ex.muzzles[0][2];
  r.scale.setScalar(k); r.rotation.y = Math.PI; r.position.set(0, 0, z); r.traverse(o => { o.visible = true; o.castShadow = false; });
  g.add(r); return g;
};
API.setLowDetail = v => {
  lowDetail = !!v; if (window.VB_HEADS) VB_HEADS.far = lowDetail ? 4 : 7;
  Object.values(proto).forEach(p => Object.values(p.mats).forEach(m => { if (/_hair$/.test(m.name)) m.visible = !lowDetail; }));   // the soft edges of the strands; the solid part stays
};

/* ---------- helpers ---------- */
const _q = new Q(), _q2 = new Q(), _v = new V3(), _v2 = new V3(), _m = new T.Matrix4();
function rotateWorld(bone, axis, angle) {            // rotate a bone about a world-space axis
  if (!bone || !angle) return;
  bone.updateMatrixWorld(true);
  const pw = bone.parent.getWorldQuaternion(new Q());
  const bw = bone.getWorldQuaternion(new Q());
  _q.setFromAxisAngle(axis, angle);
  bone.quaternion.copy(pw.invert().multiply(_q.multiply(bw)));
  bone.updateMatrixWorld(true);
}
function setWorldQuat(bone, qw) {
  const pw = bone.parent.getWorldQuaternion(new Q());
  bone.quaternion.copy(pw.invert().multiply(qw));
  bone.updateMatrixWorld(true);
}
function aimBone(bone, childW, targetW) {           // turn a bone so that childW moves onto the line to targetW
  const bw = bone.getWorldPosition(new V3());
  const cur = childW.clone().sub(bw).normalize(), want = targetW.clone().sub(bw).normalize();
  if (cur.lengthSq() < 1e-8 || want.lengthSq() < 1e-8) return;
  const dq = new Q().setFromUnitVectors(cur, want);
  setWorldQuat(bone, dq.multiply(bone.getWorldQuaternion(new Q())));
}
function ik(up, lo, hand, target, pole) {           // analytic two-bone IK
  if (!up || !lo || !hand) return;
  const A = up.getWorldPosition(new V3()), B = lo.getWorldPosition(new V3()), C = hand.getWorldPosition(new V3());
  const l1 = A.distanceTo(B), l2 = B.distanceTo(C);
  let d = A.distanceTo(target); d = Math.min(Math.max(d, Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
  const dir = target.clone().sub(A).normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const pd = pole.clone().sub(A); pd.addScaledVector(dir, -pd.dot(dir)); if (pd.lengthSq() < 1e-8) pd.set(0, -1, 0); pd.normalize();
  const E = A.clone().addScaledVector(dir, a).addScaledVector(pd, h);
  aimBone(up, B, E);
  aimBone(lo, hand.getWorldPosition(new V3()), A.clone().addScaledVector(dir, d));
}
function frameQuat(f, n) {                           // rotation whose X axis is f and Y axis is n (orthonormalised)
  const x = f.clone().normalize(), y = n.clone().addScaledVector(x, -n.dot(x)).normalize(), z = new V3().crossVectors(x, y);
  return new Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
}

/* hand poses in gun space: [finger direction, palm normal] */
const POSE = {
  grip: [new V3(0, -0.22, -0.975), new V3(-1, 0, 0)],          // right hand on a pistol grip
  stock: [new V3(-0.15, -0.2, -0.97), new V3(-0.5, 0.87, 0)],  // right hand round the wrist of a straight stock, from below
  pistol: [new V3(0.25, -0.15, -0.95), new V3(-0.95, 0, -0.25)], // right hand high on a pistol, wrist straight behind the grip
  gripL: [new V3(0, -0.22, -0.975), new V3(1, 0, 0)],          // left hand on a pistol grip
  under: [new V3(0.8, 0.12, -0.58), new V3(0.35, 0.92, 0.15)],  // support hand under a handguard, fingers across it
  vert: [new V3(0, -0.25, -0.97), new V3(1, 0, 0)],            // support hand on a vertical grip
  cup: [new V3(0.25, -0.5, -0.83), new V3(0.95, 0.15, 0.25)],  // support hand wrapped round the pistol hand
};

/* shared rig helpers */
function cloneModel(chId, CH) {
  const id = (CH && CH.model) || chId;
  const P = proto[id] || proto[MODELS.find(m => proto[m])];
  const model = T.SkeletonUtils.clone(P.scene);
  const bones = {};
  model.traverse(o => { if (o.isBone) bones[o.name.replace(/^Bip01_?/, '') || 'Root'] = o; });
  model.updateMatrixWorld(true);
  if (!P.top) P.top = headTop(model, bones);
  const H = ((CH && CH.height) || HEIGHT - 0.02) + 0.02;   // real height + boot soles
  model.scale.setScalar(H / P.top);
  const root = new T.Group(); root.rotation.order = 'YXZ';
  model.rotation.y = Math.PI; root.add(model); root.updateMatrixWorld(true);
  return { model, bones, root, id };
}
/* top of the scalp in the loaded (unscaled) model */
function headTop(model, bones) {
  let top = 0;
  model.traverse(o => {
    if (!o.isMesh || !/_head$/.test(o.material.name)) return;
    const pos = o.geometry.attributes.position, v = new V3();
    for (let i = 0; i < pos.count; i += 3) { v.fromBufferAttribute(pos, i); o.boneTransform ? o.boneTransform(i, v) : 0; v.applyMatrix4(o.matrixWorld); if (v.y > top) top = v.y; }
  });
  const fb = bones.Head ? bones.Head.getWorldPosition(new V3()).y + 0.22 : 1.84;
  (API.tops = API.tops || []).push([+top.toFixed(3), +fb.toFixed(3)]);
  return top > 1.3 && top < 2.3 ? top : fb;
}
/* how far the top of the shoulder (cloth, straps) is above the shoulder joint, measured on each soldier */
const SHOULDER_TOP = { blitz: 0.108, boom: 0.142, hawk: 0.107, rust: 0.132 };
/* finger grip + hand frames, computed once from the bind pose */
function rigHands(bones) {
  const hands = {};
  ['R', 'L'].forEach(s => {
    const hand = bones[s + '_Hand']; if (!hand) return;
    const hw = hand.getWorldPosition(new V3());
    const mid = bones[s + '_Finger2'], idx = bones[s + '_Finger1'], pky = bones[s + '_Finger4'];
    if (!mid || !idx || !pky) return;
    const fW = mid.getWorldPosition(new V3()).sub(hw).normalize();
    const sW = idx.getWorldPosition(new V3()).sub(pky.getWorldPosition(new V3())).normalize();
    // palm normal (the rest pose's natural finger curl bends this way)
    const nW = (s === 'R' ? new V3().crossVectors(sW, fW) : new V3().crossVectors(fW, sW)).normalize();
    const hqi = hand.getWorldQuaternion(new Q()).invert();
    const h = hands[s] = { s, hand, clav: bones[s + '_Clavicle'], len: mid.getWorldPosition(new V3()).distanceTo(hw), fingers: [] };
    h.nH = nW.clone().applyQuaternion(hqi); h.curlH = new V3().crossVectors(fW, nW).normalize().applyQuaternion(hqi);
    for (let f = 0; f <= 4; f++) {
      const ch = [bones[s + '_Finger' + f], bones[s + '_Finger' + f + '1'], bones[s + '_Finger' + f + '2']];
      if (ch.some(b => !b)) continue;
      const tl = ch[2].position.length() || 0.02;
      h.fingers.push({ f, bones: ch, bind: ch.map(b => b.quaternion.clone()), tip: new V3(tl * 0.9, 0, 0) });
    }
    h.localFrameInv = frameQuat(fW.clone().applyQuaternion(hqi), nW.clone().applyQuaternion(hqi)).invert();
    const curl = (bone, deg) => {
      if (!bone) return;
      bone.updateMatrixWorld(true);
      const ax = new V3().crossVectors(fW, nW).normalize().applyQuaternion(bone.getWorldQuaternion(new Q()).invert());
      bone.quaternion.multiply(new Q().setFromAxisAngle(ax, deg * Math.PI / 180));
      bone.updateMatrixWorld(true);
    };
    for (let f = 1; f <= 4; f++) {
      const trig = s === 'R' && f === 1;
      curl(bones[s + '_Finger' + f], trig ? 25 : 55 + f * 4);
      curl(bones[s + '_Finger' + f + '1'], trig ? 35 : 70);
      curl(bones[s + '_Finger' + f + '2'], trig ? 25 : 45);
    }
    curl(bones[s + '_Finger01'], 15); curl(bones[s + '_Finger02'], 25);
  });
  return hands;
}
/* grip shapes in gun space: the axis direction and radius the fingers close around (c: centre if not the grip point) */
const CAPS = {
  rifle: { r: { d: [0, -0.94, 0.34], R: 0.016 }, l: { d: [0, 0, 1], R: 0.023 } },
  smg: { r: { d: [0, -0.95, 0.31], R: 0.016 }, l: { d: [0, 0, 1], R: 0.021 } },
  sniper: { r: { d: [0, -0.93, 0.36], R: 0.017 }, l: { d: [0, 0, 1], R: 0.026 } },
  launcher: { r: { d: [0, -0.96, 0.28], R: 0.017 }, l: { c: [0, 0, -0.33], d: [0, 0, 1], R: 0.03 } },
  pistol: { r: { d: [0, -0.97, 0.24], R: 0.015 }, l: { d: [0, -0.97, 0.24], R: 0.03 } },
  shotgun: { r: { d: [0, -0.95, 0.31], R: 0.016 }, l: { d: [0, 0, 1], R: 0.022 } },
  lmg: { r: { d: [0, -0.94, 0.34], R: 0.016 }, l: { d: [0, 0, 1], R: 0.029 } },
  dmr: { r: { d: [0, -0.94, 0.34], R: 0.016 }, l: { d: [0, 0, 1], R: 0.024 } },
};
const DEG = Math.PI / 180;
function wrapFingers(h, s, C, D, R, trigger, fwd, k = 1) {   // k: scale of the rig (first person is drawn small)
  const hq = h.hand.getWorldQuaternion(new Q()), nW = h.nH.clone().applyQuaternion(hq), axF = h.curlH.clone().applyQuaternion(hq);
  const v = new V3(), dist = p => { v.copy(p).sub(C); return v.addScaledVector(D, -v.dot(D)).length(); };
  const touch = (R + 0.0085) * k;
  for (const F of h.fingers) {
    F.bones.forEach((b, k) => b.quaternion.copy(F.bind[k])); F.bones[0].updateMatrixWorld(true);
    const thumb = F.f === 0, trig = trigger && s === 'R' && F.f === 1;
    if (thumb) {
      // the thumb lies along the grip on its own side, pointing the way the hand points along the grip
      const tipOf = () => F.bones[2].localToWorld(F.tip.clone());
      rotateWorld(F.bones[1], axF, 12 * DEG); rotateWorld(F.bones[2], axF, 15 * DEG);
      const base = F.bones[0].getWorldPosition(new V3());
      const along = fwd.clone().addScaledVector(D, -fwd.dot(D) * 0.15).normalize();   // forward along the gun
      const rel = base.clone().sub(C), out = rel.clone().addScaledVector(D, -rel.dot(D)).normalize();
      const len = base.distanceTo(tipOf());
      const T = C.clone().addScaledVector(D, rel.dot(D)).addScaledVector(out, touch).addScaledVector(along, len * 0.8);
      aimBone(F.bones[0], tipOf(), T);
      continue;
    }
    for (let k = 0; k < 3; k++) {
      const b = F.bones[k];
      const next = () => k < 2 ? F.bones[k + 1].getWorldPosition(new V3()) : b.localToWorld(F.tip.clone());
      const ax = axF;
      if (trig) { rotateWorld(b, ax, [18, 38, 22][k] * DEG); continue; }
      const maxA = [88, 100, 75][k];
      let a = 0;
      if (dist(next()) < touch) { rotateWorld(b, ax, [25, 35, 20][k] * DEG); continue; }   // already on the grip: relaxed curl
      while (a < maxA) {
        rotateWorld(b, ax, 6 * DEG); a += 6;
        if (dist(next()) < touch) { rotateWorld(b, ax, -3 * DEG); break; }
      }
    }
  }
}
/* bring the shoulder toward the gun when the arm is too short for it, so the elbow stays bent */
function reach(h, up, lo, target, max, bend) {
  const cl = h.clav; if (!cl) return;
  if (h.clavSet && cl.quaternion.equals(h.clavSet)) cl.quaternion.copy(h.clavBase);   // our own turn from the last frame
  h.clavBase = (h.clavBase || new Q()).copy(cl.quaternion); cl.updateMatrixWorld(true);
  const C = cl.getWorldPosition(new V3()), S = up.getWorldPosition(new V3()), E = lo.getWorldPosition(new V3()), W = h.hand.getWorldPosition(new V3());
  const m = (S.distanceTo(E) + E.distanceTo(W)) * bend, r = S.distanceTo(C), t = target.distanceTo(C);
  if (S.distanceTo(target) > m) {
    S.sub(C).normalize(); const d = target.clone().sub(C).normalize(), th = S.angleTo(d);
    const a = Math.min(max, th - Math.acos(Math.max(-1, Math.min(1, (r * r + t * t - m * m) / (2 * r * t)))));
    if (a > 0) rotateWorld(cl, S.cross(d).normalize(), a);
  }
  h.clavSet = (h.clavSet || new Q()).copy(cl.quaternion);
}
/* one hand on the gun in its fitted hold; move: how far the hand is off its place (gun space, for reloads), or { p, q } to turn it too */
function holdTo(bones, h, g, hold, move, gq, pole, ctx) {
  const up = bones[h.s + '_UpperArm'], lo = bones[h.s + '_Forearm'];
  if (!h.size) h.size = h.hand.getWorldScale(new V3()).x / g.getWorldScale(new V3()).x;   // taller soldiers have larger hands
  const tgt = hold.w.clone().sub(hold.c).multiplyScalar(h.size).add(hold.c);
  if (move && move.q) { tgt.applyQuaternion(move.q).add(move.p); gq = gq.clone().multiply(move.q); } else if (move) tgt.add(move);
  g.localToWorld(tgt);
  reach(h, up, lo, tgt, (ctx && ctx.reach) || 0.5, (ctx && ctx.bend) || 0.94); ik(up, lo, h.hand, tgt, pole);
  setWorldQuat(h.hand, frameQuat(hold.f.clone().applyQuaternion(gq), hold.n.clone().applyQuaternion(gq)).multiply(h.localFrameInv));
  if (h.wrapKey !== hold) { h.fingers.forEach(F => F.bones.forEach((b, k) => b.quaternion.copy(F.bind[k]).multiply(hold.q[F.f * 3 + k]))); h.wrapKey = hold; }
}
/* the launcher's rocket: gone after the shot, brought from the hip by the left hand and pushed into the pipe.
   r: how far the reload is (0..1, below 0 = not reloading), empty: fired and not loaded yet. pouch: where the new one comes from,
   up: how it is held there (both in gun space). Returns how far the left hand is off its place on the pipe, or null */
const RKT = { neck: 0.1, out: 0.255, take: 0.25, seat: 0.72 };   // neck: hand on the rocket's neck, this far ahead of its place on the pipe; out: tail clear of the pipe; seat: timed to the sound (sfx.js)
function showRocket(g, on, p, q) {
  for (const o of g.userData.rocket) { o.visible = on; if (p) { o.position.copy(p).divideScalar(o.parent.scale.x); o.quaternion.copy(q); } else { o.position.set(0, 0, 0); o.quaternion.identity(); } }
}
function loadRocket(g, r, empty, pouch, up) {
  if (r < 0) { showRocket(g, !empty); return null; }
  const c = g.userData.fit.l.c, I = new Q(), at = (x, y, z) => c.clone().add(new V3(x, y, z)), N = RKT.neck, F = N + RKT.out;
  const K = [[0, c, I], [0.2, pouch, up], [0.29, pouch, up], [0.42, at(-0.05, -0.07, -F - 0.02), new Q().setFromAxisAngle(new V3(1, 0, 0), 0.22)], [0.52, at(0, 0, -F), I],
    [RKT.seat, at(0, 0, -N), I], [0.8, at(0, 0, -N), I], [0.93, c, I], [1, c, I]];
  let i = 0; while (i < K.length - 2 && r > K[i + 1][0]) i++;
  const s = Math.min(1, Math.max(0, (r - K[i][0]) / (K[i + 1][0] - K[i][0]))), e = i === 4 ? s * s * (1.6 - 0.6 * s) : ease(s);   // the push gets faster and ends with a knock
  const G = K[i][1].clone().lerp(K[i + 1][1], e), q = K[i][2].clone().slerp(K[i + 1][2], e), p = G.clone().sub(c.clone().applyQuaternion(q));
  if (r >= RKT.seat) showRocket(g, true);
  else showRocket(g, r > RKT.take, p.clone().add(new V3(0, 0, N).applyQuaternion(q)), q);
  return { p, q };
}
/* throwing a grenade: the support hand leaves the gun, takes the grenade to the pouch, cocks it back by the ear, throws and comes back.
   nd.p = 0..1 winding up (1 = cocked and waiting), 1..2 the throw; it leaves the hand at VB_NADES.LET into the throw.
   Keys: [p, palm from the left shoulder (right, up, forward), finger direction, palm direction]; first and last are the hand on the gun */
const K3 = (p, c, f, n) => [p, new V3(...c), new V3(...f).normalize(), new V3(...n).normalize()];
const THROW = {
  tp: [K3(0.42, [0.13, -0.2, 0.26], [0.75, 0.25, 0.6], [0.1, 0.3, -0.95]), K3(1, [-0.2, 0.2, -0.1], [0.05, 0.62, -0.78], [0.25, 0.78, 0.6]), K3(1.25, [0.03, 0.34, 0.42], [0.1, 0.72, 0.69], [0.05, -0.69, 0.72]), K3(1.5, [0.16, -0.14, 0.44], [0.35, -0.55, 0.76], [-0.15, -0.8, -0.55])],
  fp: [K3(0.42, [0.0, -0.02, 0.5], [0.55, 0.62, 0.56], [0.3, 0.42, -0.86]), K3(1, [-0.13, 0.12, 0.42], [0.28, 0.9, 0.12], [0.86, -0.16, -0.3]), K3(1.25, [0.1, 0.24, 0.62], [0.15, 0.62, 0.77], [0.05, -0.77, 0.62]), K3(1.5, [0.2, -0.16, 0.5], [0.4, -0.5, 0.77], [-0.2, -0.8, -0.5])],
};
const ease = s => s * s * (3 - 2 * s), _tm = new T.Matrix4();
function throwHand(bones, h, g, hold, gq, nd, ax, keys, ctx) {
  const up = bones.L_UpperArm, lo = bones.L_Forearm, k = ax.k, S = up.getWorldPosition(new V3());
  if (!h.size) h.size = h.hand.getWorldScale(new V3()).x / g.getWorldScale(new V3()).x;
  const W = c => S.clone().addScaledVector(ax.right, c.x * k).addScaledVector(ax.up, c.y * k).addScaledVector(ax.fwd, c.z * k);
  const D = c => new V3().addScaledVector(ax.right, c.x).addScaledVector(ax.up, c.y).addScaledVector(ax.fwd, c.z);
  // every key as a wrist position and a hand orientation; the gun hold closes the loop
  const gun = [hold.w.clone().sub(hold.c).multiplyScalar(h.size).add(hold.c), frameQuat(hold.f.clone().applyQuaternion(gq), hold.n.clone().applyQuaternion(gq))]; g.localToWorld(gun[0]);
  const palm = 0.62 * h.len * k, at = i => { if (i <= 0 || i > keys.length) return gun; const K = keys[i - 1], f = D(K[2]); return [W(K[1]).addScaledVector(f, -palm), frameQuat(f, D(K[3]))]; };
  const T0 = [0, ...keys.map(q => q[0]), 2]; let i = 0; while (i < T0.length - 2 && nd.p > T0[i + 1]) i++;
  let s = Math.min(1, Math.max(0, (nd.p - T0[i]) / (T0[i + 1] - T0[i])));
  const swing = i === 2 || i === 3; s = i === 2 ? s * s * 0.45 + s * 0.55 : i === 3 ? s : ease(s);   // no stop where it lets go
  const a = at(i), b = at(i + 1), P = a[0].clone();
  if (swing) {   // one curve through cocked, let go and follow-through
    const pa = i === 2 ? a[0] : at(2)[0], pd = i === 2 ? at(4)[0] : b[0], s2 = s * s, s3 = s2 * s;
    P.set(0, 0, 0).addScaledVector(pa, (-s3 + 2 * s2 - s) / 2).addScaledVector(a[0], (3 * s3 - 5 * s2 + 2) / 2).addScaledVector(b[0], (-3 * s3 + 4 * s2 + s) / 2).addScaledVector(pd, (s3 - s2) / 2);
  } else P.lerp(b[0], s);
  const q = a[1].clone().slerp(b[1], s);
  reach(h, up, lo, P, (ctx && ctx.reach) || 0.5, (ctx && ctx.bend) || 0.96);
  ik(up, lo, h.hand, P, S.clone().addScaledVector(ax.right, -0.6 * k).addScaledVector(ax.up, (nd.p > 0.6 && nd.p < 1.3 ? -0.1 : -0.55) * k));
  setWorldQuat(h.hand, q.clone().multiply(h.localFrameInv));
  // fingers: closed round the grenade, thrown open, then back to the grip
  const f = new V3(1, 0, 0).applyQuaternion(q), n = new V3(0, 1, 0).applyQuaternion(q), c = h.hand.getWorldPosition(new V3()).addScaledVector(f, palm).addScaledVector(n, 0.047 * k), side = new V3().crossVectors(n, f);
  const LET = window.VB_NADES ? VB_NADES.LET : 0.25, has = nd.p > 0.2 && nd.p < 1 + LET;
  if (has && h.wrapKey !== nd) { wrapFingers(h, 'L', c, side, 0.031, false, f, k); h.wrapKey = nd; h.shut = h.fingers.map(F => F.bones.map(x => x.quaternion.clone())); }
  else if (nd.p >= 1 + LET && h.wrapKey === nd && h.shut) { const o = Math.min(1, (nd.p - 1 - LET) / 0.1), r = Math.max(0, (nd.p - 1.6) / 0.4); h.fingers.forEach((F, i) => F.bones.forEach((x, j) => { x.quaternion.copy(h.shut[i][j]).slerp(F.bind[j], o * 0.8); if (r > 0) x.quaternion.slerp(F.bind[j].clone().multiply(hold.q[F.f * 3 + j]), ease(r)); })); }
  return { has, c, q: new Q().setFromRotationMatrix(_tm.makeBasis(new V3().crossVectors(side, n), side, n)) };
}
/* the grenade in the hand: a child of root, shown only while it is held */
function heldNade(o, root, r, nd) {
  if (!r || !r.has) { if (o.nade) o.nade.visible = false; return; }
  if (!o.nade) { if (!window.VB_NADES) return; o.nade = VB_NADES.make(1.06); root.add(o.nade); if (window.VB_WORLD && VB_WORLD.tint) VB_WORLD.tint(o.nade, nd.e); }
  o.nade.visible = true; o.nade.userData.show(nd.p > 0.42, true);
  o.nade.position.copy(root.worldToLocal(r.c)); o.nade.quaternion.copy(root.getWorldQuaternion(new Q()).invert()).multiply(r.q);
}
/* put both hands on the weapon: wrist placed back from the grip along the hand, palm facing the grip */
function armsTo(bones, hands, g, right, down, ctx) {
  const u = g.userData, gr = u.grips || {}, ps = u.poses || {}, hd = u.hand || {};
  const gq = g.getWorldQuaternion(new Q());
  if (u.fit && hands.R && hands.L) {
    const pr = (ctx && ctx.poleR) || [0.45, 0.5], pl = (ctx && ctx.poleL) || [0.3, 0.6];
    const pole = (s, x, y) => bones[s + '_UpperArm'].getWorldPosition(new V3()).addScaledVector(right, x).addScaledVector(down, y);
    holdTo(bones, hands.R, g, u.fit.r, null, gq, pole('R', pr[0], pr[1]), ctx);
    if (ctx && ctx.nade) return throwHand(bones, hands.L, g, u.fit.l, gq, ctx.nade, ctx.ax, ctx.keys, ctx);
    if (hands.L.shut) { hands.L.shut = null; hands.L.wrapKey = null; }
    holdTo(bones, hands.L, g, u.fit.l, ctx && ctx.leftMove ? ctx.leftMove : ctx && ctx.leftGrip ? ctx.leftGrip.clone().sub(gr.l) : null, gq, pole('L', -pl[0], pl[1]), ctx);
    return;
  }
  const sR = bones.R_UpperArm.getWorldPosition(new V3()), sL = bones.L_UpperArm.getWorldPosition(new V3());
  const pr = (ctx && ctx.poleR) || [0.45, 0.5], pl = (ctx && ctx.poleL) || [0.3, 0.6];
  const lg = (ctx && ctx.leftGrip) || gr.l;
  const cap = u.caps || CAPS[u.model === 'twin' ? 'pistol' : u.model] || null, key = g.uuid + ((ctx && ctx.leftPose) || '');
  const capOf = (c, gp) => c && { C: g.localToWorld(c.c ? new V3(...c.c) : gp.clone()), D: new V3(...c.d).normalize().applyQuaternion(gq), R: c.R };
  if (gr.r) armTo(bones, hands, 'R', g.localToWorld(gr.r.clone()), POSE[ps.r] || POSE.grip, hd.r, gq, sR.addScaledVector(right, pr[0]).addScaledVector(down, pr[1]),
    cap && capOf(u.model === 'twin' ? cap.r : cap.r, gr.r), key);
  if (lg) armTo(bones, hands, 'L', g.localToWorld(lg.clone()), POSE[(ctx && ctx.leftPose) || ps.l] || POSE.under, hd.l, gq, sL.addScaledVector(right, -pl[0]).addScaledVector(down, pl[1]),
    cap && capOf(u.model === 'twin' ? cap.r : (ctx && ctx.leftGrip) ? null : cap.l, lg), key);
}
function armTo(bones, hands, s, gripW, pose, off, gq, pole, cap, key) {
  const h = hands[s]; if (!h) return;
  const fW = pose[0].clone().applyQuaternion(gq).normalize();
  const nW = pose[1].clone().applyQuaternion(gq); nW.addScaledVector(fW, -nW.dot(fW)).normalize();
  const tgt = gripW.addScaledVector(fW, -(off ? off[0] : 0.6 * h.len)).addScaledVector(nW, -(off ? off[1] : 0.03));
  ik(bones[s + '_UpperArm'], bones[s + '_Forearm'], h.hand, tgt, pole);
  setWorldQuat(h.hand, frameQuat(fW, nW).multiply(h.localFrameInv));
  if (cap && h.wrapKey !== key) { wrapFingers(h, s, cap.C, cap.D, cap.R, s === 'R', new V3(0, 0, -1).applyQuaternion(gq)); h.wrapKey = key; }
}

/* ---------- ragdoll ----------
   On death the skeleton becomes 16 linked points (hips, spine, head, shoulders, elbows, wrists, knees,
   ankles) that fall under gravity, bounce off the ground and the map's boxes, and drive the bones. */
const RAG = [
  ['pel', 'Pelvis', 3], ['chest', 'Spine2', 3], ['neck', 'Neck', 1.2], ['head', null, 1.2],
  ['lsh', 'L_UpperArm', 1.4], ['lel', 'L_Forearm', 1], ['lwr', 'L_Hand', 0.6],
  ['rsh', 'R_UpperArm', 1.4], ['rel', 'R_Forearm', 1], ['rwr', 'R_Hand', 0.6],
  ['lhp', 'L_Thigh', 2], ['lkn', 'L_Calf', 1.5], ['lft', 'L_Foot', 1],
  ['rhp', 'R_Thigh', 2], ['rkn', 'R_Calf', 1.5], ['rft', 'R_Foot', 1],
];
const RI = {}; RAG.forEach((r, i) => { RI[r[0]] = i; });
const LINKS = [  // [a, b, min factor, max factor] of the rest distance
  ['pel', 'chest'], ['chest', 'neck'], ['neck', 'head'], ['neck', 'lsh'], ['neck', 'rsh'], ['lsh', 'rsh'],
  ['lsh', 'lel'], ['lel', 'lwr'], ['rsh', 'rel'], ['rel', 'rwr'],
  ['pel', 'lhp'], ['pel', 'rhp'], ['lhp', 'rhp'], ['lhp', 'lkn'], ['lkn', 'lft'], ['rhp', 'rkn'], ['rkn', 'rft'],
  ['lsh', 'lhp'], ['rsh', 'rhp'], ['lsh', 'rhp'], ['rsh', 'lhp'], ['chest', 'lsh'], ['chest', 'rsh'], ['chest', 'lhp'], ['chest', 'rhp'], ['pel', 'neck'],
  ['head', 'lsh', 0.85, 1.12], ['head', 'rsh', 0.85, 1.12], ['head', 'chest', 0.9, 1.1],
  ['lsh', 'lwr', 0.4, 1], ['rsh', 'rwr', 0.4, 1], ['lhp', 'lft', 0.62, 1], ['rhp', 'rft', 0.62, 1],
  ['chest', 'lkn', 0.72, 1.6], ['chest', 'rkn', 0.72, 1.6], ['lkn', 'rkn', 0.3, 3], ['lft', 'rft', 0.25, 4],
];
const SEGS = [  // bone driven by the line from one point to another (limbs)
  ['L_UpperArm', 'lsh', 'lel'], ['L_Forearm', 'lel', 'lwr'], ['R_UpperArm', 'rsh', 'rel'], ['R_Forearm', 'rel', 'rwr'],
  ['L_Thigh', 'lhp', 'lkn'], ['L_Calf', 'lkn', 'lft'], ['R_Thigh', 'rhp', 'rkn'], ['R_Calf', 'rkn', 'rft'],
];
function ragFrame(up, side) {            // rotation from an up vector and a side vector
  const y = up.clone().normalize(), x = side.clone().addScaledVector(y, -side.dot(y)).normalize(), z = new V3().crossVectors(x, y);
  return new Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
}
function makeRagdoll(bones, model) {
  const n = RAG.length, P = [], O = [], M = RAG.map(r => 1 / r[2]);
  for (let i = 0; i < n; i++) { P.push(new V3()); O.push(new V3()); }
  const rest = {};                      // local rotations of every bone we touch, to put back on revive
  const touched = ['Root', 'Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...SEGS.map(s => s[0])].filter(b => bones[b]);
  let links = [], q0 = {}, a0 = {}, f0 = {}, on = false, still = 0, age = 0, boxes = null, collide = null, held = null, grip = 0;
  const p = k => P[RI[k]];
  const frames = () => ({
    low: ragFrame(p('chest').clone().sub(p('pel')), p('lhp').clone().sub(p('rhp'))),
    up: ragFrame(p('neck').clone().sub(p('chest')), p('lsh').clone().sub(p('rsh'))),
    head: ragFrame(p('head').clone().sub(p('neck')), p('lsh').clone().sub(p('rsh'))),
  });
  const rd = {
    get on() { return on; },
    get center() { return P[0]; },
    hold(p) { if (p) { (held = held || new V3()).copy(p); still = 0; } else { held = null; grip = 0; } },   // carried by something at the chest (beasts.js): a point in the world, or null to let go
    start(o) {
      model.updateMatrixWorld(true);
      touched.forEach(b => { rest[b] = [bones[b].quaternion.clone(), bones[b].position.clone()]; });
      RAG.forEach((r, i) => { if (r[1] && bones[r[1]]) bones[r[1]].getWorldPosition(P[i]); });
      const hn = p('neck').clone(), hh = bones.Head.getWorldPosition(new V3());
      p('head').copy(hh).addScaledVector(hh.clone().sub(hn).normalize(), 0.09);
      links = LINKS.map(l => { const d = p(l[0]).distanceTo(p(l[1])); return [RI[l[0]], RI[l[1]], d * (l[2] || 1), d * (l[3] || 1)]; });
      const F = frames(); f0 = { low: F.low.clone().invert(), up: F.up.clone().invert(), head: F.head.clone().invert() };
      touched.forEach(b => { q0[b] = bones[b].getWorldQuaternion(new Q()); });
      SEGS.forEach(([b, a, c]) => { a0[b] = p(c).clone().sub(p(a)).normalize(); });
      // starting velocity: the body's own motion plus a push from the hit
      const dt = 1 / 60, dir = (o.dir || new V3(0, 0, 1)).clone().normalize(), pow = o.power || 3, vel = o.vel || new V3();
      const push = { pel: 0.55, chest: 1, neck: 1.05, head: o.head ? 1.6 : 1.1, lsh: 1, rsh: 1, lel: 0.9, rel: 0.9, lwr: 0.8, rwr: 0.8, lhp: 0.45, rhp: 0.45, lkn: 0.25, rkn: 0.25, lft: 0.1, rft: 0.1 };
      const fwd = new V3(-dir.x, 0, -dir.z);
      RAG.forEach((r, i) => {
        const v = vel.clone().addScaledVector(dir, pow * push[r[0]]);
        if (o.up) v.y += o.up * (0.6 + 0.4 * Math.random());
        if (r[0] === 'lkn' || r[0] === 'rkn') v.addScaledVector(fwd, 0.9).y -= 0.6;   // knees buckle
        v.x += (Math.random() - 0.5) * 0.4; v.z += (Math.random() - 0.5) * 0.4;
        O[i].copy(P[i]).addScaledVector(v, -dt);
      });
      collide = o.collide || null; boxes = null; on = true; still = 0; age = 0; held = null; grip = 0;
    },
    stop() {
      if (!on) return; on = false;
      touched.forEach(b => { if (rest[b]) { bones[b].quaternion.copy(rest[b][0]); bones[b].position.copy(rest[b][1]); } });
      model.updateMatrixWorld(true);
    },
    step(dt) {
      if (!on) return;
      age += dt;
      if (still < 1.2) {
        const h = Math.min(dt, 1 / 30) / 2, g = -11 * h * h;
        for (let sub = 0; sub < 2; sub++) {
          let moved = 0;
          for (let i = 0; i < n; i++) {
            const c = P[i], o = O[i], vx = (c.x - o.x) * 0.995, vy = (c.y - o.y) * 0.995, vz = (c.z - o.z) * 0.995;
            o.copy(c); c.x += vx; c.y += vy + g; c.z += vz; moved += vx * vx + vy * vy + vz * vz;
          }
          if (held) { const c = P[RI.chest], o = O[RI.chest], g = grip = Math.min(1, grip + h * 5), x = c.x, y = c.y, z = c.z; c.lerp(held, g); o.set(x, y, z); }
          for (let it = 0; it < 6; it++) {
            for (const [a, b, lo, hi] of links) {
              const A = P[a], B = P[b], dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
              const tgt = d < lo ? lo : d > hi ? hi : d; if (tgt === d) continue;
              const k = (d - tgt) / d / (M[a] + M[b]);
              A.x += dx * k * M[a]; A.y += dy * k * M[a]; A.z += dz * k * M[a];
              B.x -= dx * k * M[b]; B.y -= dy * k * M[b]; B.z -= dz * k * M[b];
            }
            if (held) P[RI.chest].lerp(held, grip);
            if (collide && (it & 1)) for (let i = 0; i < n; i++) collide(P[i], O[i], i === RI.head ? 0.11 : i === RI.pel || i === RI.chest ? 0.12 : 0.07);
          }
          still = moved < 4e-7 * n && age > 1 ? still + h : 0;
        }
      }
      // drive the bones from the points
      const F = frames(), lowQ = F.low.clone().multiply(f0.low), upQ = F.up.clone().multiply(f0.up), headQ = F.head.clone().multiply(f0.head);
      const set = (b, dq) => { if (bones[b]) setWorldQuat(bones[b], dq.clone().multiply(q0[b])); };
      const root = bones.Root || bones.Pelvis;
      // hips: rotate, then move so the pelvis bone sits on its point
      set('Pelvis', lowQ);
      const pw = bones.Pelvis.getWorldPosition(new V3()), off = p('pel').clone().sub(pw);
      const rp = root.getWorldPosition(new V3()).add(off); root.parent.worldToLocal(rp); root.position.copy(rp); root.updateMatrixWorld(true);
      set('Spine', lowQ.clone().slerp(upQ, 0.33)); set('Spine1', lowQ.clone().slerp(upQ, 0.66)); set('Spine2', upQ);
      set('Neck', upQ.clone().slerp(headQ, 0.5)); set('Head', headQ);
      SEGS.forEach(([b, a, c]) => {
        if (!bones[b]) return;
        const now = p(c).clone().sub(p(a)).normalize();
        set(b, new Q().setFromUnitVectors(a0[b], now));
      });
    },
  };
  return rd;
}

function make(chId, CH) {
  const { model, bones, root, id } = cloneModel(chId, CH);
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  const hands = rigHands(bones);

  model.traverse(o => { if (o.isMesh && /_(hair|haircore)$|lens$/.test(o.material.name)) o.castShadow = false; });   // hair strands and glass
  const shoulderY = bones.R_UpperArm ? bones.R_UpperArm.getWorldPosition(new V3()).y : 1.42;
  const aim = new T.Group(); aim.position.set(0, shoulderY - 0.02, 0); root.add(aim);
  const holder = new T.Group(); holder.position.set(0.12, -0.08, -0.3); aim.add(holder);
  const headProxy = new T.Group(); // the menu writes head.rotation.y here

  const mixer = new T.AnimationMixer(model);
  const act = {}, w = { idle: 1, walk: 0, jog: 0, run: 0 };
  Object.keys(w).forEach(k => { if (!clips[k]) return; const a = mixer.clipAction(clips[k]); a.play(); a.setEffectiveWeight(w[k]); if (k !== 'idle') a.timeScale = 0; act[k] = a; });
  let phase = Math.random();
  mixer.update(Math.random() * 2);
  // standing reference: lowest foot and pelvis height (for crouching and lying down)
  model.updateMatrixWorld(true);
  const foot0 = bones.L_Foot && bones.R_Foot ? Math.min(bones.L_Foot.getWorldPosition(new V3()).y, bones.R_Foot.getWorldPosition(new V3()).y) : 0.08;
  const pel0 = bones.Pelvis ? bones.Pelvis.getWorldPosition(new V3()).y : 0.95;

  const up = new V3(0, 1, 0), down = new V3(0, -1, 0);
  const ragdoll = makeRagdoll(bones, model);
  // procedural layers on top of the motion capture
  const HB = holder.position.clone();
  const TOP = SHOULDER_TOP[id] || 0.12;
  let hipYaw = 0, legLag = 0, prevYaw = null, airW = 0, sprW = 0, rlW = 0, ndW = 0, dropS = 0, crawlP = 0, shS = null;
  const aimBase = aim.position.clone();
  /* reloads: the support hand goes to the magazine, out to the belt for a fresh one, back in, then onto the handguard */
  const MAGS = { rifle: [0, -0.15, -0.045], smg: [0, -0.14, -0.05], dmr: [0, -0.15, -0.05], lmg: [0, -0.13, -0.07], sniper: [0, -0.13, -0.01], shotgun: [0, -0.075, -0.06], launcher: [0, -0.02, -0.74] };
  const POUCH = new V3(-0.15, shoulderY * 0.7, -0.17);
  function reloadHand(g, r) {
    const u = g.userData, P0 = u.grips.l, M = new V3(...(u.mag || MAGS[u.model] || MAGS.rifle)), Md = M.clone().add(new V3(0, -0.1, 0.02));
    const PO = g.worldToLocal(root.localToWorld(POUCH.clone()));
    const K = [[0, P0], [0.13, M], [0.24, Md], [0.36, PO], [0.5, PO], [0.63, Md], [0.73, M], [0.8, M], [0.92, P0], [1, P0]];
    let i = 0; while (i < K.length - 2 && r > K[i + 1][0]) i++;
    const s = Math.min(1, Math.max(0, (r - K[i][0]) / (K[i + 1][0] - K[i][0]))), e = s * s * (3 - 2 * s);
    return { leftGrip: K[i][1].clone().lerp(K[i + 1][1], e), leftPose: 'under' };
  }
  /* a launcher lies on the right shoulder: its rest point stays on the body as it breathes, runs, crouches or lies down.
     Running, the muzzle points up a little */
  function shoulderRest(g, rest, kick, pr, pitch, right) {
    const sh = bones.R_UpperArm.getWorldPosition(new V3()), nk = bones.Neck.getWorldPosition(new V3()), fwd = new V3().crossVectors(up, right), side = nk.sub(sh).dot(right);
    const place = (P, at, E) => aim.worldToLocal(P).sub(at.clone().add(g.position).applyEuler(E));   // where the holder goes so that this point of the gun is at P
    const P = sh.clone().addScaledVector(right, side + 0.165).addScaledVector(fwd, 0.03 * (1 - pr));
    P.addScaledVector(up.clone().applyAxisAngle(right, pitch * 0.4 * (1 - pr)), TOP * (1 - pr) + (TOP * 0.5 + 0.078) * pr + Math.max(0, pitch) * (0.02 + 0.05 * pr));
    aim.updateMatrixWorld(true);
    const R = new T.Euler(0.16 * sprW + 0.04 * kick, 0, 0), L = place(P.clone(), rest, R);
    if (rlW > 0.001) {   // loading: off the shoulder, the back end under the arm, the muzzle up in front of the chest. Lying down it only slides back
      const R2 = new T.Euler((0.9 - pitch * 0.85) * (1 - pr) + 0.1 * pr, 0.26 * (1 - pr) - 0.04 * pr, 0);
      const P2 = pr > 0.5 ? P.clone().addScaledVector(fwd, -0.3) : sh.clone().addScaledVector(right, side + 0.24).addScaledVector(up, -0.27).addScaledVector(fwd, 0.17);
      L.lerp(place(P2, pr > 0.5 ? rest : new V3(0, 0, 0.08), R2), rlW); R.set(R.x + (R2.x - R.x) * rlW, R2.y * rlW, 0);
    }
    holder.rotation.copy(R); holder.position.copy(L); holder.position.z += 0.03 * kick;
    const k = (1 - sprW) * (1 - rlW) * (1 - pr);      // cheek to the tube, eye down behind the sight
    rotateWorld(bones.Neck, right, -0.14 * k); rotateWorld(bones.Neck, fwd, 0.1 * k); rotateWorld(bones.Head, fwd, 0.1 * k); rotateWorld(bones.Head, right, 0.06 * k);
    if (rlW > 0.001) rotateWorld(bones.Head, right, (-0.22 - pitch * 0.5) * rlW * (1 - pr));   // eyes on the muzzle
  }
  /* in the pilot's seat: hips on the cushion, knees up, right hand on the stick, left hand on the lever beside the seat */
  let wasSit = false;
  function seatPose(right, pitch) {
    wasSit = true; holder.visible = false;
    for (const s of ['L', 'R']) { rotateWorld(bones[s + '_Thigh'], right, 1.42); rotateWorld(bones[s + '_Calf'], right, -1.12); rotateWorld(bones[s + '_Foot'], right, -0.12); }
    rotateWorld(bones.L_Thigh, up, 0.12); rotateWorld(bones.R_Thigh, up, -0.12); rotateWorld(bones.Head, right, pitch * 0.3);
    model.position.y = 0.47 - pel0; dropS = 0; shS = null; root.updateMatrixWorld(true);
    const at = (x, y, z) => root.localToWorld(new V3(x, y, z));
    ik(bones.R_UpperArm, bones.R_Forearm, bones.R_Hand, at(0.03, 0.66, -0.30), at(0.6, 0.3, 0.1));
    ik(bones.L_UpperArm, bones.L_Forearm, bones.L_Hand, at(-0.30, 0.47, -0.12), at(-0.7, 0.3, 0.2));
  }
  const soldier = {
    ragdoll,
    die(o) { if (soldier.nade) soldier.nade.visible = false; holder.visible = true; root.updateMatrixWorld(true); ragdoll.start(o || {}); },
    revive() { ragdoll.stop(); },
    hold(p) { ragdoll.hold(p); },
    dbg: { bones },
    root, aim, holder, head: headProxy, legs: [new T.Group(), new T.Group()], gun: null, gunId: null, real: true,
    /* o: { mv: move direction from facing (0 ahead, +pi/2 right), air, kick (recoil 0..1), rl (reload 0..1, or -1), sprint, nade (a grenade throw, see throwHand) } */
    animate(dt, speed, back, pitch, o) {
      if (ragdoll.on) { ragdoll.step(dt); return; }
      o = o || {};
      const sp = Math.abs(speed || 0), moving = sp > 0.45, mv = o.mv != null ? o.mv : (back ? Math.PI : 0);
      // stance 0 standing .. 1 crouched .. 2 lying down: the whole body tips forward onto the ground around the hips
      const stv = Math.max(0, Math.min(2, o.stance || 0)), pr = Math.max(0, stv - 1), cr = Math.min(1, stv) - pr;
      model.rotation.x = -pr * Math.PI / 2; model.position.set(0, pr * 0.13, pr * pel0);
      // forward clips with the hips turned toward the move, or the clips run backwards for moves behind
      const rev = moving && Math.abs(mv) > 1.92;
      const hipT = !moving ? 0 : Math.max(-1.1, Math.min(1.1, rev ? mv - Math.sign(mv) * Math.PI : mv));
      hipYaw += (hipT - hipYaw) * Math.min(1, dt * 7);
      // turning on the spot: the feet stay planted, then catch up with a few short steps
      const ry = root.rotation.y; if (prevYaw === null) prevYaw = ry;
      let turn = ry - prevYaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); prevYaw = ry;
      let stepping = 0;
      if (!moving && !o.air) {
        legLag = Math.max(-0.95, Math.min(0.95, legLag + turn));
        const fast = Math.abs(legLag) > 0.5, rel = Math.min(Math.abs(legLag), (fast ? 3.4 : 0.8) * dt);
        legLag -= Math.sign(legLag) * rel; stepping = fast || Math.abs(legLag) > 0.2 ? Math.min(1, rel / dt / 2.5) : 0;
      } else legLag *= Math.exp(-dt * 9);
      const legYaw = hipYaw + legLag;

      const tgt = { idle: 0, walk: 0, jog: 0, run: 0 };
      if (sp < 0.3) tgt.idle = 1;
      else if (sp < 1.5) { const t = (sp - 0.3) / 1.2; tgt.idle = 1 - t; tgt.walk = t; }
      else if (sp < 2.9) { const t = (sp - 1.5) / 1.4; tgt.walk = 1 - t; tgt.jog = t; }
      else if (sp < 5.0) { const t = (sp - 2.9) / 2.1; tgt.jog = 1 - t; tgt.run = t; }
      else tgt.run = 1;
      if (!moving && stepping > 0) { tgt.walk = 0.5 * stepping; tgt.idle = 1 - tgt.walk; tgt.jog = tgt.run = 0; }
      if (pr > 0.5) { tgt.idle = 1; tgt.walk = tgt.jog = tgt.run = 0; }   // lying down: a crawl instead of steps
      airW += ((o.air ? 1 : 0) - airW) * Math.min(1, dt * 9);
      const k = Math.min(1, dt * 10);
      let rate = 0, tot = 0;
      for (const n in w) {
        w[n] += (tgt[n] - w[n]) * k; if (act[n]) act[n].setEffectiveWeight(w[n]);
        if (n !== 'idle' && act[n]) {
          const ts = Math.min(1.5, Math.max(0.6, sp / (speeds[n] || 2)));
          rate += w[n] * ts / clips[n].duration; tot += w[n];
        }
      }
      if (tot > 1e-3) phase = (phase + (rev ? -1 : 1) * dt * rate / tot * (1 - 0.85 * airW) + 1) % 1;
      for (const n in act) if (n !== 'idle') act[n].time = phase * clips[n].duration;
      mixer.update(dt);
      model.updateMatrixWorld(true);

      const right = new V3(1, 0, 0).applyQuaternion(root.getWorldQuaternion(new Q()));
      // hips and legs toward the move; the chest stays on the aim, bladed a little to the gun side
      if (Math.abs(legYaw) > 1e-3) {
        rotateWorld(bones.Pelvis, up, -legYaw);
        rotateWorld(bones.Spine1, up, legYaw * 0.6);
        rotateWorld(bones.Spine2, up, legYaw * 0.4);
      }
      rotateWorld(bones.Spine1, up, -0.1); rotateWorld(bones.Spine2, up, -0.08); rotateWorld(bones.Head, up, 0.18);
      if (airW > 0.01) {      // knees up in the air
        const rl = right.clone().applyAxisAngle(up, -legYaw);
        rotateWorld(bones.L_Thigh, rl, 0.62 * airW); rotateWorld(bones.L_Calf, rl, -1.1 * airW);
        rotateWorld(bones.R_Thigh, rl, 0.22 * airW); rotateWorld(bones.R_Calf, rl, -0.6 * airW);
      }
      if (cr > 0.01 || pr > 0.01) {
        const rl = right.clone().applyAxisAngle(up, -legYaw);
        if (cr > 0.01) {        // crouch: knees bent (one lower), feet flat, a slight lean over the knees
          rotateWorld(bones.L_Thigh, rl, 1.3 * cr); rotateWorld(bones.L_Calf, rl, -2.05 * cr); rotateWorld(bones.L_Foot, rl, 0.72 * cr);
          rotateWorld(bones.R_Thigh, rl, 0.95 * cr); rotateWorld(bones.R_Calf, rl, -1.6 * cr); rotateWorld(bones.R_Foot, rl, 0.62 * cr);
          rotateWorld(bones.Spine, right, -0.22 * cr);
        }
        if (pr > 0.01) {        // prone: legs straight and apart, chest up on the elbows, head up to look ahead
          rotateWorld(bones.L_Thigh, up, -0.14 * pr); rotateWorld(bones.R_Thigh, up, 0.14 * pr);
          rotateWorld(bones.Spine1, right, 0.24 * pr); rotateWorld(bones.Spine2, right, 0.2 * pr);
          rotateWorld(bones.Neck, right, 0.45 * pr); rotateWorld(bones.Head, right, 0.5 * pr);
          if (moving && pr > 0.5) {   // crawl: knees drawn up to the side in turn, hips rocking
            crawlP += dt * Math.min(3, sp) * 3.2;
            const a = Math.sin(crawlP), b = Math.max(0, a), c = Math.max(0, -a);
            rotateWorld(bones.L_Thigh, up, -0.5 * b * pr); rotateWorld(bones.L_Calf, up, 1.0 * b * pr);
            rotateWorld(bones.R_Thigh, up, 0.5 * c * pr); rotateWorld(bones.R_Calf, up, -1.0 * c * pr);
            rotateWorld(bones.Pelvis, up, 0.08 * a * pr);
          }
        }
      }
      // keep the lowest foot on the ground when crouched; the aim pivot follows the shoulders down
      {
        const ry = root.getWorldPosition(new V3()).y;
        const want = cr > 0.01 && bones.L_Foot ? (Math.min(bones.L_Foot.getWorldPosition(new V3()).y, bones.R_Foot.getWorldPosition(new V3()).y) - ry - foot0) * (1 - pr) : 0;
        dropS += (want - dropS) * Math.min(1, dt * 18);
        model.position.y = pr * 0.13 - dropS; model.updateMatrixWorld(true);
        const k2 = Math.max(cr, pr);
        if (k2 > 0.001 && bones.L_UpperArm) {
          const sm = bones.L_UpperArm.getWorldPosition(new V3()).add(bones.R_UpperArm.getWorldPosition(new V3())).multiplyScalar(0.5); root.worldToLocal(sm);
          if (!shS) shS = sm.clone(); else shS.lerp(sm, Math.min(1, dt * 10));
          aim.position.set(aimBase.x, aimBase.y + (shS.y - 0.02 - aimBase.y) * k2, aimBase.z + shS.z * k2);
        } else { aim.position.copy(aimBase); shS = null; }
      }
      if (o.sit) return seatPose(right, pitch);
      if (wasSit) { wasSit = false; holder.visible = true; }
      // upper body and head follow the aim
      rotateWorld(bones.Spine1, right, pitch * 0.25);
      rotateWorld(bones.Spine2, right, pitch * 0.25);
      rotateWorld(bones.Head, right, pitch * 0.3);
      if (headProxy.rotation.y) rotateWorld(bones.Head, up, headProxy.rotation.y);

      const g = soldier.gun; if (!g) return;
      // the gun: carried low across the body when sprinting, kicks back when fired, tilted for reloads, moves with the steps
      const rest = g.userData.fit && g.userData.fit.rest;
      const twin = g.userData.model === 'twin', kick = o.kick || 0, rl = o.rl != null && o.rl >= 0 ? Math.min(1, o.rl) : -1;
      sprW += ((o.sprint && rl < 0 ? 1 : 0) - sprW) * Math.min(1, dt * 7);
      rlW += ((rl >= 0 && rl < 0.9 ? 1 : 0) - rlW) * Math.min(1, dt * 8);
      const nd = o.nade || null; ndW += ((nd && nd.p < 1.65 ? 1 : 0) - ndW) * Math.min(1, dt * 9);
      const bob = (w.walk + w.jog + w.run) * Math.sin(phase * Math.PI * 4) * 0.012;
      holder.position.set(HB.x - 0.04 * sprW - 0.03 * rlW + 0.03 * ndW, HB.y - 0.07 * sprW - 0.05 * rlW - 0.05 * ndW * (1 - pr) + 0.06 * pr + bob, HB.z + 0.1 * sprW + 0.05 * kick + 0.03 * rlW);
      if (twin) holder.rotation.set(-0.75 * sprW - 0.5 * rlW + 0.16 * kick, 0, 0);
      else holder.rotation.set(-0.5 * sprW - 0.3 * rlW + 0.1 * kick, 0.55 * sprW, 0.2 * sprW - 0.45 * rlW);
      if (rest) shoulderRest(g, rest, kick, pr, pitch, right);
      else if (ndW > 0.001) { holder.rotation.x -= 0.22 * ndW * (1 - pr); holder.rotation.z -= 0.18 * ndW; }
      if (twin && g.children[0]) g.children[0].visible = !nd || nd.p > 1.78;   // the left pistol is put away for the throw
      if (kick > 0.05) rotateWorld(bones.Spine2, right, 0.04 * kick);
      if (nd) {      // the chest winds up to the left and whips round with the arm
        const t = nd.p < 1 ? 0.34 * ease(nd.p) : nd.p < 1.4 ? 0.34 - 0.66 * ease((nd.p - 1) / 0.4) : -0.32 * (1 - ease(Math.min(1, (nd.p - 1.4) / 0.6)));
        rotateWorld(bones.Spine1, up, t * 0.5); rotateWorld(bones.Spine2, up, t * 0.5); rotateWorld(bones.Head, up, -t * 0.85);
      }
      root.updateMatrixWorld(true);
      let load = null;
      if (g.userData.rocket && rest) {
        const gq = g.getWorldQuaternion(new Q()).invert(), up2 = gq.multiply(root.getWorldQuaternion(new Q())).multiply(new Q().setFromAxisAngle(new V3(1, 0, 0), 0.95 * (1 - pr)));
        load = loadRocket(g, rl, o.empty, g.worldToLocal(root.localToWorld(new V3(-0.27, shoulderY * 0.7, 0.02).lerp(new V3(-0.3, 0.12, -shoulderY * 0.9), pr))), up2);
      }
      const held = armsTo(bones, hands, g, right, down, nd ? { nade: nd, keys: THROW.tp, ax: { right, up, fwd: new V3().crossVectors(up, right), k: 1 } } : load ? { leftMove: load } : rl >= 0 && !twin ? reloadHand(g, rl) : undefined);
      heldNade(soldier, root, held, nd);
    },
  };
  return soldier;
}
API.make = make;

/* first-person arms: the same soldier, arms only, attached to the view-model group in front of the camera */
const FP = { shoulder: [0.0, -0.28, -0.02], yaw: -0.33, pouch: [-0.22, -0.55, -0.3] };
API.makeArms = (chId, CH) => {
  if (!API.ok) return null;
  const { model, bones, root } = cloneModel(chId, CH);
  const ARM = /(UpperArm|Forearm|Hand|Finger)/;
  model.traverse(o => {
    if (!o.isMesh) return;
    if (!o.isSkinnedMesh || !/_body$/.test(o.material.name)) { o.visible = false; return; }
    const g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, idx = g.index.array, bl = o.skeleton.bones, pos = g.attributes.position;
    // bind-space shoulder and elbow joints: the top of the upper arm is cut away, because in first person
    // the shoulder skin stretches into a flat sheet right in front of the camera
    const jp = name => { const k = bl.findIndex(b => b.name.replace(/^Bip01_?/, '') === name); return k < 0 ? null : new V3().setFromMatrixPosition(new T.Matrix4().copy(o.skeleton.boneInverses[k]).invert()); };
    const cut = ['R', 'L'].map(sd => { const a = jp(sd + '_UpperArm'), b = jp(sd + '_Forearm'); return a && b ? { a, r: a.distanceTo(b) * 0.2 } : null; }).filter(Boolean);
    const arm = new Uint8Array(si.count), pv = new V3();
    for (let v = 0; v < si.count; v++) {
      let wa = 0;
      const js = [si.getX(v), si.getY(v), si.getZ(v), si.getW(v)], ws = [sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)];
      for (let c = 0; c < 4; c++) { const b = bl[js[c]]; if (b && ARM.test(b.name)) wa += ws[c]; }
      arm[v] = wa > 0.5 ? 1 : 0;
      if (arm[v]) { pv.fromBufferAttribute(pos, v); if (cut.some(c => pv.distanceTo(c.a) < c.r)) arm[v] = 0; }
    }
    const keep = [];
    for (let t = 0; t < idx.length; t += 3) if (arm[idx[t]] && arm[idx[t + 1]] && arm[idx[t + 2]]) keep.push(idx[t], idx[t + 1], idx[t + 2]);
    const ng = new T.BufferGeometry();
    for (const k in g.attributes) ng.setAttribute(k, g.attributes[k]);
    // arm skin follows only the arm bones (a pull from the hidden chest stretches sleeves into spikes)
    const nw = sw.clone();
    for (let v = 0; v < si.count; v++) {
      if (!arm[v]) continue;
      const js = [si.getX(v), si.getY(v), si.getZ(v), si.getW(v)], ws = [sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)];
      let t = 0; for (let c = 0; c < 4; c++) { if (!(bl[js[c]] && ARM.test(bl[js[c]].name))) ws[c] = 0; t += ws[c]; }
      if (t > 0) nw.setXYZW(v, ws[0] / t, ws[1] / t, ws[2] / t, ws[3] / t);
    }
    ng.setAttribute('skinWeight', nw);
    ng.setIndex(keep);
    o.geometry = ng; o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false;
  });
  const hands = rigHands(bones);
  // shoulder midpoint to the origin, then turn the torso so the support shoulder comes forward
  const sR = bones.R_UpperArm.getWorldPosition(new V3()), sL = bones.L_UpperArm.getWorldPosition(new V3());
  const mid = sR.add(sL).multiplyScalar(0.5);
  root.position.set(-mid.x, -mid.y, -mid.z);
  const torso = new T.Group(); torso.add(root);
  const outer = new T.Group(); outer.add(torso);
  torso.rotation.y = FP.yaw; outer.position.set(...FP.shoulder);
  const right = new V3(), down = new V3(), cq = new Q();
  const view = {
    root: outer, bones, cfg: FP,
    update(g, nade, rl, empty) {
      torso.rotation.y = FP.yaw; outer.position.set(...FP.shoulder);
      outer.updateMatrixWorld(true);
      outer.parent.getWorldQuaternion(cq);
      right.set(1, 0, 0).applyQuaternion(cq); down.set(0, -1, 0).applyQuaternion(cq);
      const c = { poleR: [0.6, 0.45], poleL: [0.35, 0.7], reach: 1.1, bend: 0.985 };
      if (nade) { const u = down.clone().negate(); Object.assign(c, { nade, keys: THROW.fp, ax: { right, up: u, fwd: new V3().crossVectors(u, right), k: root.getWorldScale(new V3()).x } }); }
      if (g.userData.model === 'twin' && g.children[0]) g.children[0].visible = !nade || nade.p > 1.78;
      if (g.userData.rocket && g.userData.fit) {
        const up2 = g.getWorldQuaternion(new Q()).invert().multiply(cq).multiply(new Q().setFromAxisAngle(new V3(1, 0, 0), 0.8));
        const load = loadRocket(g, rl == null ? -1 : rl, empty, g.worldToLocal(outer.parent.localToWorld(new V3(...FP.pouch))), up2);
        if (load) c.leftMove = load;
      }
      heldNade(view, root, armsTo(bones, hands, g, right, down, c), nade);
    },
  };
  return view;
};
})();
