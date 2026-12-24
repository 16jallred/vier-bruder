/* VIER BRÜDER — real buildings for Dust Yard, Frost Base and Ruins.
   Every building is one spec in a map's decor list (content.js). The same wall pieces become what you see
   and what stops players and bullets, so windows and doors are real openings and nothing is a bare box.
   Pieces that share a material are merged into one mesh per map: every building on a map costs a handful
   of draw calls. Colliders go to the engine through col({x, z, w, d, h, y, a, see}).
   Kinds: bldg (walls with doors/windows, flat or gable roof, parapet, snow, signs, lamps, AC units, interior),
   stairs (concrete flight with steel handrails), canopy (corrugated roof on posts), rail (steel railing),
   truck, cabin, genset, ruinwall / ruinroom (jagged broken walls with plaster falling off stone),
   facade (multi-storey bombed-out outer walls with floor slabs, soot and rebar), column, beam, slab,
   fountain, skyline (ruined towers on the horizon), floor (a textured floor pad), debris. */
(() => {
'use strict';
const T = window.THREE, W = window.VB_WORLD;
if (!T || !W || !W.kinds) return;
const V3 = T.Vector3, D2R = Math.PI / 180;

/* ---------- seeded random: every phone builds the same walls and colliders ---------- */
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a, b) => a + rnd() * (b - a);

/* ---------- frames: origin x, z turned a degrees (local +x along (cos a, sin a)) ---------- */
const _e = new T.Euler(), _q = new T.Quaternion();
function M(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new T.Matrix4().compose(new V3(x, y, z), _q.clone(), new V3(sx, sy, sz));
}
function frame(x, z, a = 0) {
  const r = a * D2R, c = Math.cos(r), s = Math.sin(r);
  return {
    x, z, a, c, s,
    at(lx, lz) { return [x + lx * c - lz * s, z + lx * s + lz * c]; },
    m(lx, y, lz, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) { const p = this.at(lx, lz); return M(p[0], y, p[1], -r + ry, rx, rz, sx, sy, sz); },
    sub(lx, lz, da = 0) { const p = this.at(lx, lz); return frame(p[0], p[1], a + da); },
  };
}
// a collider for a local box (centre lx, lz; size w x d; from y to y + h); right-angle turns stay plain boxes
function colBox(colf, f, lx, lz, w, d, h, y = 0, see = false) {
  if (!colf || w <= 0.01 || d <= 0.01 || h <= 0.01) return;
  const p = f.at(lx, lz), q = ((Math.round(f.a) % 360) + 360) % 360; y += Y0;
  if (q === 0 || q === 180) colf({ x: p[0], z: p[1], w, d, h, y, see });
  else if (q === 90 || q === 270) colf({ x: p[0], z: p[1], w: d, d: w, h, y, see });
  else colf({ x: p[0], z: p[1], w, d, h, y, a: f.a, see });
}

/* ---------- batches: one merged mesh per material ---------- */
let B = null;
const MC = {};
// Y0: height the piece being drawn stands on (a decor entry's y0). SUB: on maps with baked light (lightmap: true in the
// map), faces are cut into squares of at most SUB metres so lamps and corners can shade them (alpine.js bakes the light).
let Y0 = 0, SUB = 0, LIT = false;
function batch(key) {
  let b = B[key];
  if (!b) {
    const mk = MATS[key] || MATS.concrete, ck = LIT ? 'lit:' + key : key;
    let mat = MC[ck];
    if (!mat) {
      mat = MC[ck] = mk();
      if (LIT && mat.isMeshStandardMaterial) W.litMat(mat);
    }
    b = B[key] = { mat, vc: !!mat.vertexColors, lit: LIT && mat.isMeshStandardMaterial, P: [], N: [], U: [], C: [], I: [], n: 0 };
  }
  return b;
}
// raw cuboid in frame f from (x0, y0, z0) to (x1, y1, z1) with planar UVs in metres (continuous across pieces)
const FACES = [
  // normal, 4 corners as [ix, iy, iz] picking 0/1 of the min/max, uv axes
  [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], 'z', 'y', -1],
  [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], 'z', 'y', 1],
  [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], 'x', 'z', -1],
  [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], 'x', 'z', 1],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], 'x', 'y', 1],
  [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], 'x', 'y', -1],
];
function cub(key, f, x0, y0, z0, x1, y1, z1, o = {}) {
  if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
  const b = batch(key), lo = [x0, y0, z0], hi = [x1, y1, z1], c = f.c, s = f.s;
  const skip = o.skip || '';
  const uo = o.uo || 0, vo = o.vo || 0, us = o.us || 1;
  FACES.forEach(([nrm, corners, ua, va, flip], fi) => {
    if (skip.includes('xXyYzZ'[fi])) return;          // x = +x face, X = -x face, y = top, Y = bottom, z = +z, Z = -z
    const nx = nrm[0] * c - nrm[2] * s, nz = nrm[0] * s + nrm[2] * c;
    if (SUB && b.lit) {
      const at = k => [k[0] ? hi[0] : lo[0], k[1] ? hi[1] : lo[1], k[2] ? hi[2] : lo[2]], q = corners.map(at);
      const len = (i, j) => Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1], q[i][2] - q[j][2]);
      const na = Math.max(1, Math.ceil(len(0, 1) / SUB - 0.2)), nb = Math.max(1, Math.ceil(len(0, 3) / SUB - 0.2));
      if (na > 1 || nb > 1) {
        const base = b.n;
        for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) {
          const L = [0, 1, 2].map(a => q[0][a] + (q[1][a] - q[0][a]) * i / na + (q[3][a] - q[0][a]) * j / nb);
          b.P.push(f.x + L[0] * c - L[2] * s, L[1] + Y0, f.z + L[0] * s + L[2] * c); b.N.push(nx, nrm[1], nz);
          const A = { x: L[0], y: L[1], z: L[2] }; b.U.push((A[ua] * flip) * us + uo, A[va] + vo);
          if (b.vc) { const cc = o.col || WHITE; b.C.push(cc.r, cc.g, cc.b); }
        }
        for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const a = base + j * (na + 1) + i, d = a + na + 1; b.I.push(a, a + 1, d + 1, a, d + 1, d); }
        b.n += (na + 1) * (nb + 1); return;
      }
    }
    const base = b.n;
    for (const k of corners) {
      const lx = k[0] ? hi[0] : lo[0], ly = k[1] ? hi[1] : lo[1], lz = k[2] ? hi[2] : lo[2];
      b.P.push(f.x + lx * c - lz * s, ly + Y0, f.z + lx * s + lz * c); b.N.push(nx, nrm[1], nz);
      const L = { x: lx, y: ly, z: lz };
      b.U.push((L[ua] * flip) * us + uo, L[va] + vo);
      if (b.vc) { const cc = o.col || WHITE; b.C.push(cc.r, cc.g, cc.b); }
    }
    b.I.push(base, base + 1, base + 2, base, base + 2, base + 3); b.n += 4;
  });
}
const WHITE = new T.Color(1, 1, 1);
// any three.js geometry placed with a matrix (uv kept as made)
function put(key, geo, m, col) {
  const b = batch(key), g = geo.index ? geo : geo.clone().setIndex([...Array(geo.attributes.position.count).keys()]);
  const p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv, nm = new T.Matrix3().getNormalMatrix(m);
  const v = new V3(), base = b.n;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(m); b.P.push(v.x, v.y + Y0, v.z);
    v.fromBufferAttribute(nr, i).applyMatrix3(nm).normalize(); b.N.push(v.x, v.y, v.z);
    b.U.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    if (b.vc) { const cc = col || WHITE; b.C.push(cc.r, cc.g, cc.b); }
  }
  const idx = g.index.array; for (let i = 0; i < idx.length; i++) b.I.push(idx[i] + base);
  b.n += p.count;
}
W.hooks.begin.push(m => { B = {}; seed = 11; Y0 = 0; LIT = !!m.lightmap && !!W.bake; SUB = LIT ? 1.3 : 0; });
W.hooks.end.push((m, g) => {
  if (!B) return;
  for (const k in B) {
    const b = B[k]; if (!b.n) continue;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(b.P, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(b.N, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(b.U, 2));
    if (b.vc) geo.setAttribute('color', new T.Float32BufferAttribute(b.C, 3));
    if (b.lit) geo.setAttribute('aLit', new T.BufferAttribute(W.bake(b.P, b.N), 4));
    geo.setIndex(b.n > 65000 ? new T.Uint32BufferAttribute(b.I, 1) : new T.Uint16BufferAttribute(b.I, 1)); geo.computeBoundingSphere();
    const mat = b.mat; if (mat.userData.env) { mat.envMap = W.env; mat.needsUpdate = true; }
    const me = new T.Mesh(geo, mat); me.castShadow = !mat.userData.noShadow; me.receiveShadow = !mat.userData.noRecv;
    me.userData.mil = k; me.userData.lit = b.lit; g.add(me);
  }
  B = null;
});

/* ---------- materials ---------- */
const PT = (window.VB_PHOTO && window.VB_PHOTO.tile) || {};
const has = n => !!PT[n] || ['cmu', 'stucco', 'rooftile', 'asphalt', 'deck', 'grass', 'mulch'].includes(n);
const alt = (n, b) => has(n) ? n : b;
function texMat(name, tile, color, o = {}) {
  const pt = !o.keepTile && PT[name], t = pt ? [pt, pt] : Array.isArray(tile) ? tile : [tile, tile], rep = [1 / t[0], 1 / t[1]];
  const m = new T.MeshStandardMaterial({ color: color || '#ffffff', map: W.tex(name, false, rep), normalMap: W.tex(name, true, rep), roughness: o.rough != null ? o.rough : 0.9, metalness: o.metal || 0, vertexColors: !!o.vc });
  if (o.ns) m.normalScale.set(o.ns, o.ns);
  if (o.layer) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2 * o.layer; }
  if (o.env) { m.userData.env = true; m.envMapIntensity = o.env; }
  if (o.noShadow) m.userData.noShadow = true;
  return m;
}
function pm(color, rough = 0.7, metal = 0, o = {}) {
  const m = new T.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal }, o.extra || {}));
  if (metal > 0.2 || o.env) { m.userData.env = true; m.envMapIntensity = o.env || 0.7; }
  if (o.noShadow) m.userData.noShadow = true;
  if (o.layer) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2 * o.layer; }
  return m;
}
const CT = {};
function ctex(key, w, h, draw, wrap = true) {
  if (CT[key]) return CT[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.anisotropy = 4;
  if (wrap) t.wrapS = t.wrapT = T.RepeatWrapping;
  return (CT[key] = t);
}
const K = 0.6;   // the renderer is bright: colours are drawn darker than their real value
const kc = (h, k = K) => new T.Color(h).multiplyScalar(k);
// signs: white stencil text on a painted plate, drawn into one atlas (slot = row)
const SIGNS = [];
function signSlot(text, bg = '#2c3a2a', fg = '#e9e4d6') {
  let i = SIGNS.findIndex(s => s.text === text && s.bg === bg);
  if (i < 0) { SIGNS.push({ text, bg, fg }); i = SIGNS.length - 1; if (CT.signs) { CT.signs.dispose(); delete CT.signs; MC.sign && (MC.sign.map = signTex(), MC.sign.needsUpdate = true); } }
  return i;
}
function signTex() {
  return ctex('signs', 512, 1024, (x, w, h) => {
    const rh = h / 16;
    SIGNS.forEach((s, i) => {
      const y = i * rh; x.fillStyle = s.bg; x.fillRect(0, y, w, rh);
      x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 3; x.strokeRect(5, y + 5, w - 10, rh - 10);
      x.fillStyle = s.fg; x.textAlign = 'center'; x.textBaseline = 'middle';
      let fs = rh * 0.62; x.font = `900 ${fs}px Impact, "Arial Black", sans-serif`;
      while (x.measureText(s.text).width > w - 30 && fs > 10) { fs -= 2; x.font = `900 ${fs}px Impact, "Arial Black", sans-serif`; }
      x.fillText(s.text, w / 2, y + rh / 2 + 2);
      // wear: scratches and dust
      for (let k = 0; k < 60; k++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.18})`; x.fillRect(Math.random() * w, y + Math.random() * rh, Math.random() * 20, 1 + Math.random() * 2); }
    });
  }, false);
}
function grilleTex() {
  return ctex('grille', 128, 128, (x, w, h) => {
    x.fillStyle = '#9a9c98'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#3a3c3a'; for (let i = 8; i < w - 8; i += 7) x.fillRect(i, 10, 3, h - 20);
    x.strokeStyle = '#6d6f6b'; x.lineWidth = 6; x.strokeRect(3, 3, w - 6, h - 6);
  }, false);
}
function sootTex() {
  return ctex('soot', 64, 128, (x, w, h) => {
    const g = x.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(10,8,6,0.85)'); g.addColorStop(0.45, 'rgba(10,8,6,0.45)'); g.addColorStop(1, 'rgba(10,8,6,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    const r = x.createLinearGradient(0, 0, w, 0); r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.25, 'rgba(0,0,0,0)'); r.addColorStop(0.75, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,1)');
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = r; x.fillRect(0, 0, w, h);
  }, false);
}
function netTex() {
  return ctex('camonet', 256, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    const cols = ['#4a4f32', '#5d5a3b', '#3a3d29', '#6b6444'];
    for (let i = 0; i < 900; i++) {
      x.fillStyle = cols[i % 4]; x.save(); x.translate(Math.random() * w, Math.random() * h); x.rotate(Math.random() * 6.3);
      x.beginPath(); x.ellipse(0, 0, 6 + Math.random() * 7, 3 + Math.random() * 3, 0, 0, 7); x.fill(); x.restore();
    }
    x.strokeStyle = '#2b2b22'; x.lineWidth = 1.5; for (let i = 0; i < w; i += 12) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(w, i); x.stroke(); }
  });
}
function windowsTex() {   // far towers: a facade of dark, broken and burning windows
  return ctex('ruinwin', 128, 256, (x, w, h) => {
    x.fillStyle = '#5a5049'; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 16; r++) for (let c = 0; c < 6; c++) {
      const k = Math.random(); x.fillStyle = k < 0.06 ? '#ff8a32' : k < 0.12 ? '#c25a26' : k < 0.5 ? '#141210' : '#24201d';
      x.fillRect(4 + c * 21, 4 + r * 16, 13, 9);
    }
    for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(15,12,10,0.5)'; x.fillRect(Math.random() * w, Math.random() * h, 8 + Math.random() * 30, 4 + Math.random() * 30); }
  });
}
const MATS = {
  cinder: () => texMat(alt('cinder', 'cmu'), 2, kc('#ece5d9', 0.8), { ns: 1.2 }),
  cinderF: () => texMat(alt('cinder', 'cmu'), 2, kc('#d8dde4', 0.85), { ns: 1.2 }),
  concrete: () => texMat('concrete', 2.7, kc('#c4bfb6', 0.66)),
  stepC: () => texMat('concrete', 2.7, kc('#b2ada4', 0.58)),
  colC: () => texMat('concrete', 2.7, kc('#a29c92', 0.64)),
  concreteF: () => texMat('concrete', 2.7, kc('#c3cad2', 0.66)),
  slab: () => texMat('concrete', 2.7, kc('#a49f96', 0.58), { ns: 0.8 }),
  floorin: () => texMat(alt('floor', 'concrete'), 3, kc('#c9c2b6', 0.62), { ns: 0.7, layer: 1 }),
  corr: () => texMat(alt('corrugated2', 'container'), 2.7, kc('#c7ccbf', 0.82), { rough: 0.55, metal: 0.35, env: 0.5, ns: 1.4 }),
  corrF: () => texMat(alt('corrugated2', 'container'), 2.7, kc('#d5dbe2', 0.78), { rough: 0.55, metal: 0.35, env: 0.5, ns: 1.4 }),
  corrRoof: () => texMat(alt('corrugated2', 'container'), 2.7, kc('#a9ad9d', 0.82), { rough: 0.6, metal: 0.35, env: 0.45, ns: 1.5 }),
  rust: () => texMat(alt('rustmetal', 'metal'), 1, kc('#ffffff', 0.85), { rough: 0.7, metal: 0.3, env: 0.3 }),
  steel: () => pm(kc('#5d6264', 0.9), 0.45, 0.6),
  steelDk: () => pm(kc('#2e3133', 0.9), 0.55, 0.5),
  olive: () => pm(kc('#59603f', 0.95), 0.6, 0.25, { env: 0.3 }),
  oliveT: () => texMat('paint', 2, kc('#7f8760', 0.78), { rough: 0.6, metal: 0.25, env: 0.35, ns: 0.6 }),
  glassDk: () => pm(kc('#20282c', 1), 0.12, 0.7, { env: 1.0 }),
  fstone: () => texMat('concrete', 2.7, kc('#cdbfa8', 0.64), { ns: 1.1 }),
  trim: () => pm(kc('#6f706a', 0.95), 0.6, 0.3),
  doorM: () => texMat(alt('rustmetal', 'metal'), 1, kc('#7d8a6e', 0.85), { rough: 0.55, metal: 0.4, env: 0.4 }),
  wood: () => texMat('wood', 1.5, kc('#c9a27a', 0.9)),
  glass: () => { const m = pm(kc('#6f8a96', 0.8), 0.08, 0.6, { env: 1.1, extra: { transparent: true, opacity: 0.45, depthWrite: false } }); m.userData.noShadow = true; return m; },
  glassF: () => { const m = pm(kc('#c9dbe6', 0.9), 0.25, 0.2, { env: 0.9, extra: { transparent: true, opacity: 0.6, depthWrite: false } }); m.userData.noShadow = true; return m; },
  snow: () => texMat('snow', 2, kc('#ffffff', 0.86), { rough: 0.85, ns: 0.8 }),
  lamp: () => { const m = new T.MeshBasicMaterial({ color: '#ffe2a8' }); m.userData.noShadow = true; return m; },
  lightPanel: () => { const m = new T.MeshBasicMaterial({ color: '#f4f1e6' }); m.userData.noShadow = true; return m; },
  screen: () => { const m = new T.MeshBasicMaterial({ color: '#4fd18a' }); m.userData.noShadow = true; return m; },
  dark: () => pm(kc('#1d1c1a', 1), 0.95, 0),
  rubber: () => pm(kc('#1f1f1f', 1), 0.9, 0),
  canvasT: () => texMat('burlap', 0.6, kc('#646a48', 0.9), { rough: 0.95, keepTile: true }),
  sign: () => { const m = new T.MeshStandardMaterial({ map: signTex(), roughness: 0.6, metalness: 0.2 }); m.color = kc('#ffffff', 0.85); m.userData.noShadow = true; return m; },
  grille: () => { const m = new T.MeshStandardMaterial({ map: grilleTex(), roughness: 0.5, metalness: 0.5 }); m.color = kc('#ffffff', 0.8); m.userData.env = true; m.envMapIntensity = 0.4; return m; },
  net: () => { const m = new T.MeshStandardMaterial({ map: netTex(), alphaTest: 0.5, side: T.DoubleSide, roughness: 0.95 }); m.color = kc('#ffffff', 0.85); return m; },
  // ruins
  stone: () => texMat(alt('brokenwall', 'brick'), 3, kc('#e8e0d6', 0.82), { ns: 1.2 }),
  brick: () => texMat('brick', 1, kc('#e6d6cc', 0.72), { ns: 1.1 }),
  plasterR: () => texMat(alt('plaster', 'stucco'), 2.2, kc('#cfc2ad', 0.7), { ns: 0.9 }),
  plasterB: () => texMat(alt('plaster', 'stucco'), 2.2, kc('#b19e88', 0.7), { ns: 0.9 }),
  plasterG: () => texMat(alt('plaster', 'stucco'), 2.2, kc('#a3a59c', 0.7), { ns: 0.9 }),
  ruinSlab: () => texMat('concrete', 2.7, kc('#8a847b', 0.58)),
  ruinFloor: () => texMat(alt('floor', 'concrete'), 5, kc('#c8bfb2', 0.75), { ns: 0.8, layer: 1, noShadow: true }),
  rebar: () => pm(kc('#4a2e22', 1), 0.8, 0.4),
  soot: () => { const m = new T.MeshBasicMaterial({ map: sootTex(), transparent: true, depthWrite: false }); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; m.userData.noShadow = true; return m; },
  charred: () => pm(kc('#2b2622', 1), 0.95, 0.05),
  tower: () => { const t = windowsTex(); const m = new T.MeshStandardMaterial({ map: t, roughness: 0.95, emissive: '#ff8a40', emissiveMap: t, emissiveIntensity: 0.45 }); m.color = kc('#ffffff', 0.75); return m; },
  towerConc: () => texMat('concrete', 2.7, kc('#6e655e', 0.75)),
  rockD: () => texMat(alt('sandstone', 'sand'), 6, kc('#ffffff', 0.85), { keepTile: true, ns: 1.4 }),
  rockR: () => texMat(alt('rock', 'dirt'), 9, kc('#ffffff', 0.8), { keepTile: true, ns: 1.6, vc: true }),
  rockG: () => texMat(alt('rockg', 'concrete'), 9, kc('#e9eef2', 0.8), { keepTile: true, ns: 1.6, vc: true }),
  waterDry: () => texMat('dirt', 4, kc('#8d8172', 0.85)),
};
W.milMats = MATS;

/* ---------- walls with openings ---------- */
// solid rectangles of a wall that runs u = u0..u1, y = 0..top(u), minus holes [{a, b, y0, y1}]
function wallRects(u0, u1, top, holes, strips) {
  const edges = new Set([u0, u1]);
  holes.forEach(h => { if (h.b > u0 && h.a < u1) { edges.add(Math.max(u0, h.a)); edges.add(Math.min(u1, h.b)); } });
  (strips || []).forEach(s => { if (s > u0 && s < u1) edges.add(s); });
  const E = [...edges].sort((p, q) => p - q), out = [];
  for (let i = 0; i < E.length - 1; i++) {
    const a = E[i], b = E[i + 1]; if (b - a < 1e-3) continue;
    const mid = (a + b) / 2, H = typeof top === 'function' ? top(mid) : top;
    const cut = holes.filter(h => h.a <= a + 1e-4 && h.b >= b - 1e-4).map(h => [Math.max(0, h.y0), Math.min(H, h.y1)]).filter(([p, q]) => q > p).sort((p, q) => p[0] - q[0]);
    let y = 0; const solid = [];
    for (const [p, q] of cut) { if (p > y) solid.push([y, p]); y = Math.max(y, q); }
    if (y < H) solid.push([y, H]);
    // merge with the previous column when it has the same solid spans
    const prev = out.length && out[out.length - 1];
    if (prev && prev.b === a && prev.key === JSON.stringify(solid)) { prev.b = b; continue; }
    out.push({ a, b, solid, key: JSON.stringify(solid) });
  }
  return out;
}
// a straight wall in frame f along local x from u0 to u1, centred on z = zc, thickness t
// o: { top, holes, mat, col (collider fn), noCol, strips, skip, see }
function wallX(f, u0, u1, zc, t, o) {
  const rects = wallRects(u0, u1, o.top, o.holes || [], o.strips);
  for (const r of rects) for (const [y0, y1] of r.solid) {
    cub(o.mat, f, r.a, y0, zc - t / 2, r.b, y1, zc + t / 2, { skip: o.skip });
    if (!o.noCol) colBox(o.col, f, (r.a + r.b) / 2, zc, r.b - r.a, t, y1 - y0, y0);
  }
  return rects;
}
// the same along local z (a wall whose length runs along z), centred on x = xc
function wallZ(f, u0, u1, xc, t, o) {
  const g = f.sub(xc, 0, 90);     // turn the frame: local x of g = local z of f
  return wallX(g, u0, u1, 0, t, o);
}

/* ---------- details fixed to a wall face ---------- */
// a frame standing on the outside face of side s of a w x d building (local +z points out of the wall)
function faceFrame(f, w, d, side, off) {
  if (side === 'n') return f.sub(off, -d / 2, 180);
  if (side === 's') return f.sub(off, d / 2, 0);
  if (side === 'w') return f.sub(-w / 2, off, 90);
  return f.sub(w / 2, off, -90);
}
function sign(ff, text, y, w = 1.6, h = 0.4, bg) {
  const i = signSlot(text, bg);
  const g = new T.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k), 1 - (i + 1 - uv.getY(k)) / 16);
  put('sign', g, ff.m(0, y, 0.02));
  cub('trim', ff, -w / 2 - 0.03, y - h / 2 - 0.03, 0.0, w / 2 + 0.03, y + h / 2 + 0.03, 0.015);
}
function acUnit(ff, y, snow) {
  cub('trim', ff, -0.45, y, 0.0, 0.45, y + 0.62, 0.55);
  put('grille', new T.PlaneGeometry(0.8, 0.52), ff.m(0, y + 0.31, 0.556));
  cub('steelDk', ff, -0.38, y - 0.05, 0.05, -0.3, y, 0.5); cub('steelDk', ff, 0.3, y - 0.05, 0.05, 0.38, y, 0.5);
  cub('steelDk', ff, 0.3, y + 0.25, -0.02, 0.36, y + 0.31, 0.02);
  if (y > 0.3) { cub('steel', ff, -0.42, y - 0.06, 0, 0.42, y - 0.02, 0.6); cub('steel', ff, -0.4, y - 0.36, 0, -0.36, y - 0.06, 0.06); cub('steel', ff, 0.36, y - 0.36, 0, 0.4, y - 0.06, 0.06); }
  if (snow) cub('snow', ff, -0.46, y + 0.62, -0.01, 0.46, y + 0.7, 0.56);
}
function wallLamp(ff, y) {
  cub('steelDk', ff, -0.06, y - 0.08, 0, 0.06, y + 0.08, 0.05);
  cub('steelDk', ff, -0.02, y + 0.04, 0.03, 0.02, y + 0.08, 0.28);
  cub('steelDk', ff, -0.13, y - 0.02, 0.2, 0.13, y + 0.05, 0.38);
  cub('lamp', ff, -0.1, y - 0.05, 0.22, 0.1, y - 0.02, 0.36);
  if (LIT) { const p = ff.at(0, 0.32); W.addLamp(p[0], y - 0.2 + Y0, p[1], [1.0, 0.68, 0.36], 7, 1.5); }
}
function eBox(ff, y) {
  cub('trim', ff, -0.25, y, 0, 0.25, y + 0.6, 0.18);
  cub('steelDk', ff, -0.03, y - y, 0.04, 0.03, y, 0.1);               // conduit to the ground
  cub('steelDk', ff, -0.03, y + 0.6, 0.04, 0.03, y + 1.4, 0.1);       // conduit up the wall
}

/* ---------- building ---------- */
const OUT = { n: -1, s: 1, w: 1, e: -1 };   // which local z side of each wall frame is the outside
// d: { x, z, w, d, h, a, th, wall, roof: 'flat'|'gable', rh, ov, parapet, snow, open: { n: [[off, width, y0, y1, kind]], s, e, w },
//      signs: [[side, off, y, text]], lamps: [[side, off, y]], ac: [[side, off, y]], boxes: [[side, off]], inside: { lights, floor },
//      roofCol: true (walkable roof), noRoof }
function building(d, colf) {
  const f = frame(d.x, d.z, d.a || 0), w = d.w, dp = d.d, H = d.h, t = d.th || 0.3;
  const wm = d.wall || 'cinder', snow = !!d.snow;
  const open = d.open || {};
  const holesOf = side => (open[side] || []).map(([off, ow, y0, y1, kind]) => ({ a: off - ow / 2, b: off + ow / 2, y0, y1, kind: kind || (y0 < 0.05 ? 'door' : 'win') }));
  const sides = {
    n: { f: f.sub(0, -dp / 2 + t / 2, 0), u0: -w / 2, u1: w / 2 },
    s: { f: f.sub(0, dp / 2 - t / 2, 0), u0: -w / 2, u1: w / 2 },
    w: { f: f.sub(-w / 2 + t / 2, 0, 90), u0: -dp / 2 + t, u1: dp / 2 - t },
    e: { f: f.sub(w / 2 - t / 2, 0, 90), u0: -dp / 2 + t, u1: dp / 2 - t },
  };
  for (const s in sides) {
    const S = sides[s], holes = holesOf(s);
    // n and e faces look the other way: openings are given in the building's own x (n, s) or z (w, e)
    wallX(S.f, S.u0, S.u1, 0, t, { top: H, holes, mat: wm, col: colf, noCol: d.noCol });
    if (d.lining) {   // [lower, upper, height of the join]: painted boards on the inside
      const [lo, up, hj] = d.lining, zi = -OUT[s] * (t / 2 + 0.015), a = S.u0 + (s === 'n' || s === 's' ? t : 0), b = S.u1 - (s === 'n' || s === 's' ? t : 0);
      wallX(S.f, a, b, zi, 0.03, { top: hj, holes, mat: lo, noCol: true });
      wallX(S.f, a, b, zi, 0.03, { top: H, holes: holes.concat([{ a, b, y0: -1, y1: hj }]), mat: up, noCol: true });
    }
    // plinth band along the bottom of the outside face
    if (d.base !== false) {
      const out = OUT[s], zf = out * (t / 2), u0 = S.u0 - (s === 'w' || s === 'e' ? t : 0), u1 = S.u1 + (s === 'w' || s === 'e' ? t : 0);
      const doors = holes.filter(h => h.y0 < 0.05);
      wallRects(u0, u1, 0.28, doors).forEach(r => r.solid.forEach(([y0, y1]) => cub(d.plinth || (snow ? 'concreteF' : 'concrete'), S.f, r.a, y0, out > 0 ? zf : zf - 0.05, r.b, y1, out > 0 ? zf + 0.05 : zf)));
    }
    holes.forEach(h => openingTrim(S.f, h, t, OUT[s], d));
  }
  // floor and ceiling
  if (d.floor !== false) cub(d.floor || 'floorin', f, -w / 2 + t, 0, -dp / 2 + t, w / 2 - t, 0.03, dp / 2 - t, { skip: 'xXYzZ' });
  if (d.roof === 'gable') gable(f, d, colf); else if (!d.noRoof) flatRoof(f, d, colf);
  // interior lights (emissive panels under the ceiling)
  const L = d.inside && d.inside.lights || 0;
  for (let i = 0; i < L; i++) { const lx = (i + 0.5) / L * (w - 2 * t) - (w / 2 - t); if (LIT) { const p = f.at(lx, 0); W.addLamp(p[0], H - 0.3 + Y0, p[1], d.inside.col || [1.0, 0.93, 0.78], d.inside.r || 9, d.inside.k || 1.6); } cub('lightPanel', f, lx - 0.5, H - 0.06, -0.12, lx + 0.5, H - 0.02, 0.12); cub('steelDk', f, lx - 0.55, H - 0.02, -0.15, lx + 0.55, H, 0.15); }
  (d.signs || []).forEach(([side, off, y, text, sw, sh]) => sign(faceFrame(f, w, dp, side, off), text, y, sw, sh));
  (d.lamps || []).forEach(([side, off, y]) => wallLamp(faceFrame(f, w, dp, side, off), y));
  (d.ac || []).forEach(([side, off, y]) => acUnit(faceFrame(f, w, dp, side, off), y, snow));
  (d.boxes || []).forEach(([side, off]) => eBox(faceFrame(f, w, dp, side, off), 0.9));
  (d.vents || []).forEach(([lx, lz]) => { cub('steel', f, lx - 0.25, H + 0.25, lz - 0.25, lx + 0.25, H + 0.7, lz + 0.25); cub('steelDk', f, lx - 0.32, H + 0.7, lz - 0.32, lx + 0.32, H + 0.78, lz + 0.32); });
  if (d.mast) { const [lx, lz, mh] = d.mast; put('steel', new T.CylinderGeometry(0.04, 0.05, mh, 6), f.m(lx, H + 0.25 + mh / 2, lz)); put('steel', new T.CylinderGeometry(0.3, 0.3, 0.05, 10), f.m(lx, H + 0.25 + mh * 0.7, lz, 0, 0, 0)); }
  if (d.dish) { const [lx, lz] = d.dish; dish(f, lx, H + 0.25, lz); }
}
// frames, sills, glass and bars inside an opening; dir = which way is outside along local z
function openingTrim(f, h, t, dir, d) {
  const a = h.a, b = h.b, y0 = h.y0, y1 = h.y1, k = h.kind, fw = 0.07;
  const zo = dir * t / 2;                 // outside face
  const tm = d.frameMat || 'trim';
  if (k === 'door' || k === 'gate') {
    // steel door frame: two jambs and a head, set in the reveal
    cub(tm, f, a, y0, -t / 2 - 0.01, a + fw, y1, t / 2 + 0.01); cub(tm, f, b - fw, y0, -t / 2 - 0.01, b, y1, t / 2 + 0.01);
    cub(tm, f, a, y1 - fw, -t / 2 - 0.01, b, y1, t / 2 + 0.01);
    if (k === 'gate') {   // roller door rolled up under the head
      cub('steelDk', f, a + 0.05, y1 - 0.45, -0.2, b - 0.05, y1 - fw, 0.2);
    }
    return;
  }
  // window: frame in the middle of the wall, outside sill, glass or bars
  cub(tm, f, a, y0, -0.06, a + fw, y1, 0.06); cub(tm, f, b - fw, y0, -0.06, b, y1, 0.06);
  cub(tm, f, a, y1 - fw, -0.06, b, y1, 0.06); cub(tm, f, a, y0, -0.06, b, y0 + fw, 0.06);
  const sz0 = dir > 0 ? zo - 0.02 : zo - 0.07, sz1 = dir > 0 ? zo + 0.07 : zo + 0.02;
  cub(d.snow ? 'concreteF' : 'concrete', f, a - 0.06, y0 - 0.06, sz0, b + 0.06, y0, sz1);
  if (d.snow) cub('snow', f, a - 0.05, y0, dir > 0 ? zo : zo - 0.06, b + 0.05, y0 + 0.05, dir > 0 ? zo + 0.06 : zo);
  if (k === 'slit') return;
  if (h.bars || d.bars) { const n = Math.max(2, Math.round((b - a) / 0.14)); for (let i = 1; i < n; i++) { const u = a + (b - a) * i / n; cub('steelDk', f, u - 0.012, y0, zo - 0.02 * dir - 0.012, u + 0.012, y1, zo - 0.02 * dir + 0.012); } }
  if (k === 'win' && !h.broken) {
    const mid = (a + b) / 2; cub(tm, f, mid - 0.03, y0, -0.04, mid + 0.03, y1, 0.04);
    put(d.snow ? 'glassF' : 'glass', new T.PlaneGeometry(b - a - 2 * fw, y1 - y0 - 2 * fw), f.m((a + b) / 2, (y0 + y1) / 2, 0));
  }
}
function flatRoof(f, d, colf) {
  const w = d.w, dp = d.d, H = d.h, ov = d.ov != null ? d.ov : 0.12, rt = 0.25, P = d.parapet || 0;
  cub(d.roofMat || (d.snow ? 'concreteF' : 'slab'), f, -w / 2 - ov, H, -dp / 2 - ov, w / 2 + ov, H + rt, dp / 2 + ov);
  colBox(colf, f, 0, 0, w + 2 * ov, dp + 2 * ov, rt, H);
  const top = H + rt;
  if (P > 0) {
    const pt = 0.22, x0 = -w / 2 - ov, x1 = w / 2 + ov, z0 = -dp / 2 - ov, z1 = dp / 2 + ov, pm_ = d.wall || 'cinder';
    const gaps = d.parapetGap || {};   // side -> [u0, u1] gap (stairs arrive there)
    const run = (side, ax, A, Bv, c) => {
      const holes = gaps[side] ? [{ a: gaps[side][0], b: gaps[side][1], y0: -1, y1: 9 }] : [];
      wallRects(A, Bv, P, holes).forEach(r => r.solid.forEach(([y0, y1]) => {
        if (ax === 'x') { cub(pm_, f, r.a, top + y0, c - pt / 2, r.b, top + y1, c + pt / 2); cub('concrete', f, r.a - 0.03, top + y1, c - pt / 2 - 0.04, r.b + 0.03, top + y1 + 0.06, c + pt / 2 + 0.04); colBox(colf, f, (r.a + r.b) / 2, c, r.b - r.a, pt, y1 - y0 + 0.06, top + y0); }
        else { cub(pm_, f, c - pt / 2, top + y0, r.a, c + pt / 2, top + y1, r.b); cub('concrete', f, c - pt / 2 - 0.04, top + y1, r.a - 0.03, c + pt / 2 + 0.04, top + y1 + 0.06, r.b + 0.03); colBox(colf, f, c, (r.a + r.b) / 2, pt, r.b - r.a, y1 - y0 + 0.06, top + y0); }
      }));
    };
    run('n', 'x', x0, x1, z0 + pt / 2); run('s', 'x', x0, x1, z1 - pt / 2);
    run('w', 'z', z0 + pt, z1 - pt, x0 + pt / 2); run('e', 'z', z0 + pt, z1 - pt, x1 - pt / 2);
  }
  if (d.snow) {
    const i = P > 0 ? 0.22 : 0;
    cub('snow', f, -w / 2 - ov + i, top, -dp / 2 - ov + i, w / 2 + ov - i, top + 0.16, dp / 2 + ov - i);
    if (P > 0) colBox(colf, f, 0, 0, w + 2 * ov - 2 * i, dp + 2 * ov - 2 * i, 0.16, top);
  }
}
function gable(f, d, colf) {
  const w = d.w, dp = d.d, H = d.h, rh = d.rh || 1.4, ov = d.ov != null ? d.ov : 0.35, t = d.th || 0.3;
  const half = dp / 2 + ov, ang = Math.atan2(rh, dp / 2), L = half / Math.cos(ang), rt = 0.06;
  const rm = d.roofMat || 'corrRoof';
  for (const s of [-1, 1]) {
    const g = new T.BoxGeometry(w + 2 * ov, rt, L), uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
    // panel centre: halfway between eave and ridge, lifted by half the sheet so it sits on the walls
    const cz = s * half / 2, cy = H + rh - (half / 2) * Math.tan(ang);
    put(rm, g, f.m(-s * 0 + 0, cy + (rt / 2) * Math.cos(ang), cz + s * (rt / 2) * Math.sin(ang), 0, s * ang, 0));
    if (d.snow) { const sg = new T.BoxGeometry(w + 2 * ov, 0.12, L * 0.96), su = sg.attributes.uv, sp = sg.attributes.position; for (let i = 0; i < su.count; i++) su.setXY(i, sp.getX(i), sp.getZ(i)); put('snow', sg, f.m(0, cy + (rt + 0.06) * Math.cos(ang), cz + s * (rt + 0.06) * Math.sin(ang), 0, s * ang, 0)); }
  }
  // ridge cap
  cub('steel', f, -w / 2 - ov, H + rh + 0.02, -0.12, w / 2 + ov, H + rh + 0.14, 0.12);
  // gable end walls: triangles above the wall top
  for (const sx of [-1, 1]) {
    const sh = new T.Shape([new T.Vector2(-dp / 2, 0), new T.Vector2(dp / 2, 0), new T.Vector2(0, rh)]);
    const g = new T.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }), uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getY(i));
    put(d.wall || 'corr', g, f.m(sx > 0 ? w / 2 : -w / 2 + t, H, 0, -Math.PI / 2, 0, 0));
  }
  // steel trusses across the inside
  const n = Math.max(1, Math.round(w / 4));
  for (let i = 1; i < n; i++) { const x = -w / 2 + w * i / n; cub(d.truss || 'steelDk', f, x - 0.06, H - 0.25, -dp / 2 + t, x + 0.06, H, dp / 2 - t); }
  // down pipes at the corners
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cub('steelDk', f, sx * (w / 2 + 0.02) - 0.05, 0.1, sz * (dp / 2 + 0.06) - 0.05, sx * (w / 2 + 0.02) + 0.05, H, sz * (dp / 2 + 0.06) + 0.05);
  colBox(colf, f, 0, 0, w, dp, rh, H);
}
function dish(f, lx, y, lz) {
  put('steel', new T.CylinderGeometry(0.05, 0.05, 0.9, 6), f.m(lx, y + 0.45, lz));
  const g = new T.SphereGeometry(0.55, 14, 5, 0, Math.PI * 2, 0, 0.75); g.scale(1, 0.45, 1);
  put('trim', g, f.m(lx, y + 0.95, lz + 0.1, 0, -0.9, 0));
}
W.kinds.bldg = (d, g, anim, col) => { building(d, col); return true; };

/* ---------- concrete stairs with steel handrails ---------- */
// d: { x, z, dir: 'n'|'s'|'e'|'w' (climbs toward), top, w, steps, rails: 'both'|'l'|'r'|'' , mat }
// colliders: one box per step from the ground up (players walk up them), plus handrail strips
W.kinds.stairs = (d, g, anim, col) => {
  const n = d.steps || Math.ceil(d.top / 0.38), sh = d.top / n, sd = d.run || 0.55, wd = d.w || 1.4;
  const ang = { n: -90, s: 90, e: 0, w: 180 }[d.dir];
  const f = frame(d.x, d.z, ang);     // local +x = up the stairs, local z = across
  const m = d.mat || 'stepC';
  for (let i = 0; i < n; i++) {
    const x0 = i * sd, x1 = (i + 1) * sd, h = (i + 1) * sh;
    cub(m, f, x0, 0, -wd / 2, x1, h, wd / 2);
    cub('steelDk', f, x0, h - 0.015, -wd / 2 + 0.02, x0 + 0.05, h + 0.005, wd / 2 - 0.02);    // nosing
    colBox(col, f, (x0 + x1) / 2, 0, sd, wd, h, 0);
  }
  const L = n * sd, rails = d.rails == null ? 'both' : d.rails;
  for (const side of [-1, 1]) {
    if (!(rails === 'both' || (rails === 'l' && side < 0) || (rails === 'r' && side > 0))) continue;
    const z = side * (wd / 2 - 0.05), posts = Math.max(2, Math.round(L / 1.3) + 1);
    for (let i = 0; i < posts; i++) { const x = 0.15 + (L - 0.3) * i / (posts - 1), base = Math.min(d.top, Math.ceil(x / sd) * sh); cub('steel', f, x - 0.025, base, z - 0.025, x + 0.025, base + 0.95, z + 0.025); }
    // sloped top rail
    const p0 = new V3(0.15, sh + 0.95, z), p1 = new V3(L - 0.15, d.top + 0.95, z), len = p0.distanceTo(p1);
    const rg = new T.CylinderGeometry(0.03, 0.03, len, 6); rg.rotateZ(-Math.PI / 2);
    put('steel', rg, f.m((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, z, 0, 0, Math.atan2(p1.y - p0.y, p1.x - p0.x)));
    const mg = new T.CylinderGeometry(0.02, 0.02, len, 5); mg.rotateZ(-Math.PI / 2);
    put('steel', mg, f.m((p0.x + p1.x) / 2, (p0.y + p1.y) / 2 - 0.45, z, 0, 0, Math.atan2(p1.y - p0.y, p1.x - p0.x)));
    colBox(col, f, L / 2, z, L, 0.08, d.top + 1.0, 0);
  }
  return true;
};

/* ---------- steel railing along a line (roofs, platforms) ---------- */
// d: { pts: [[x, z], ...], y, h }
W.kinds.rail = (d, g, anim, col) => {
  const y = d.y || 0, h = d.h || 1.0;
  for (let i = 0; i < d.pts.length - 1; i++) {
    const [x0, z0] = d.pts[i], [x1, z1] = d.pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0) / D2R;
    const f = frame(x0, z0, a), n = Math.max(1, Math.round(L / 1.4));
    for (let k = 0; k <= n; k++) { const u = L * k / n; cub('steel', f, u - 0.03, y, -0.03, u + 0.03, y + h, 0.03); }
    cub('steel', f, 0, y + h - 0.05, -0.035, L, y + h, 0.035); cub('steel', f, 0, y + h * 0.5 - 0.02, -0.02, L, y + h * 0.5 + 0.02, 0.02);
    cub('steel', f, 0, y + 0.05, -0.04, L, y + 0.15, 0.04);    // kick plate
    colBox(col, f, L / 2, 0, L, 0.1, h, y);
  }
  return true;
};

/* ---------- corrugated canopy on steel posts ---------- */
// d: { x, z, w, d, y (base), h (post height), a, snow, net }
W.kinds.canopy = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), y = d.y || 0, h = d.h || 2.3, w = d.w, dp = d.d;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    cub('steel', f, sx * (w / 2 - 0.1) - 0.05, y, sz * (dp / 2 - 0.1) - 0.05, sx * (w / 2 - 0.1) + 0.05, y + h, sz * (dp / 2 - 0.1) + 0.05);
    colBox(col, f, sx * (w / 2 - 0.1), sz * (dp / 2 - 0.1), 0.1, 0.1, h, y);
  }
  cub('steelDk', f, -w / 2, y + h - 0.12, -dp / 2 + 0.05, w / 2, y + h, -dp / 2 + 0.15); cub('steelDk', f, -w / 2, y + h - 0.12, dp / 2 - 0.15, w / 2, y + h, dp / 2 - 0.05);
  const g2 = new T.BoxGeometry(w + 0.3, 0.05, dp + 0.3), uv = g2.attributes.uv, p = g2.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getZ(i), p.getX(i));
  put('corrRoof', g2, f.m(0, y + h + 0.03, 0, 0, 0, 0.05));
  if (d.snow) cub('snow', f, -w / 2 - 0.1, y + h + 0.08, -dp / 2 - 0.1, w / 2 + 0.1, y + h + 0.2, dp / 2 + 0.1);
  colBox(col, f, 0, 0, w + 0.3, dp + 0.3, 0.2, y + h);
  return true;
};

/* ---------- camouflage net draped over poles ---------- */
W.kinds.net = (d) => {
  const f = frame(d.x, d.z, d.a || 0), w = d.w, dp = d.d, h = d.h || 2.6;
  const g = new T.PlaneGeometry(w, dp, 8, 8), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), ex = Math.abs(x) / (w / 2), ey = Math.abs(y) / (dp / 2);
    p.setXYZ(i, x, y, -0.5 * Math.max(ex, ey) * Math.max(ex, ey) + 0.12 * Math.sin(x * 2.1) * Math.sin(y * 1.7));
    uv.setXY(i, x / 2.5, y / 2.5);
  }
  g.rotateX(-Math.PI / 2); g.computeVertexNormals();
  put('net', g, f.m(0, h, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cub('wood', f, sx * (w / 2 - 0.3) - 0.04, 0, sz * (dp / 2 - 0.3) - 0.04, sx * (w / 2 - 0.3) + 0.04, h - 0.35, sz * (dp / 2 - 0.3) + 0.04);
  return true;
};

/* ---------- military truck (canvas-covered cargo) ---------- */
const LUG = new T.BoxGeometry(0.06, 0.035, 0.17), BOLT = new T.CylinderGeometry(0.025, 0.025, 0.04, 6);
let _tyre = null;
function truckTyre() {   // tread 0.5 m radius, 0.38 m wide, axle along z
  if (_tyre) return _tyre;
  const R = 0.5, h = 0.19, rr = 0.3;
  const prof = [[rr, -h + 0.02], [R - 0.07, -h], [R - 0.02, -h + 0.03], [R, -h + 0.07], [R, h - 0.07], [R - 0.02, h - 0.03], [R - 0.07, h], [rr, h - 0.02]];
  _tyre = new T.LatheGeometry(prof.map(([r, y]) => new T.Vector2(r, y)), 22); _tyre.rotateX(Math.PI / 2);
  return _tyre;
}
W.kinds.truck = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), P = 'oliveT';
  // chassis rails, bumper, hood, grille, fenders and lights
  cub('steelDk', f, -3.3, 0.62, -0.55, 3.2, 0.86, -0.4); cub('steelDk', f, -3.3, 0.62, 0.4, 3.2, 0.86, 0.55);
  cub('steelDk', f, 3.2, 0.5, -1.15, 3.4, 0.8, 1.15);
  cub(P, f, 2.0, 0.92, -0.72, 3.2, 1.72, 0.72); cub(P, f, 2.0, 1.72, -0.6, 3.15, 1.78, 0.6);
  cub('grille', f, 3.2, 0.95, -0.62, 3.23, 1.64, 0.62);
  for (const z of [-1, 1]) {
    const za = z > 0 ? 0.72 : -1.22, zb = z > 0 ? 1.22 : -0.72;
    cub(P, f, 1.95, 1.1, za, 3.25, 1.17, zb); cub(P, f, 3.18, 0.82, za, 3.25, 1.17, zb); cub(P, f, 1.95, 0.75, za, 2.02, 1.17, zb);
    cub('steelDk', f, 3.1, 1.17, z * 0.97 - 0.12, 3.24, 1.45, z * 0.97 + 0.12);
    put('lamp', new T.CylinderGeometry(0.1, 0.1, 0.03, 10), f.m(3.25, 1.31, z * 0.97, 0, 0, Math.PI / 2));
  }
  // cab: body with tinted glass set into it, roof overhang, door seams, handles, mirrors
  cub(P, f, 0.55, 0.92, -1.12, 2.0, 2.5, 1.12);
  cub(P, f, 0.5, 2.5, -1.16, 2.06, 2.58, 1.16);
  cub('glassDk', f, 2.0, 1.9, -1.0, 2.02, 2.42, -0.06); cub('glassDk', f, 2.0, 1.9, 0.06, 2.02, 2.42, 1.0);
  cub('glassDk', f, 0.53, 1.95, -0.7, 0.55, 2.35, 0.7);
  for (const z of [-1, 1]) {
    const zo = z * 1.12, zi = z * 1.135;
    cub('glassDk', f, 0.95, 1.9, Math.min(zo, zi), 1.85, 2.4, Math.max(zo, zi));
    cub('dark', f, 0.86, 1.0, Math.min(zo, zi), 0.88, 2.45, Math.max(zo, zi)); cub('dark', f, 1.9, 1.0, Math.min(zo, zi), 1.92, 2.45, Math.max(zo, zi));
    cub('steel', f, 1.0, 1.65, Math.min(zo, z * 1.17), 1.18, 1.7, Math.max(zo, z * 1.17));
    cub('steelDk', f, 1.95, 2.0, z > 0 ? 1.12 : -1.45, 2.0, 2.04, z > 0 ? 1.45 : -1.12);
    cub('steelDk', f, 1.93, 1.95, z * 1.42 - 0.04, 1.98, 2.35, z * 1.42 + 0.04);
    cub('steelDk', f, 0.9, 0.7, z * 1.12 - 0.12, 1.4, 0.76, z * 1.12 + 0.12);   // step
  }
  // steel cargo bed
  cub(P, f, -3.3, 1.05, -1.15, 0.45, 1.2, 1.15);
  for (const z of [-1, 1]) cub(P, f, -3.3, 1.2, z > 0 ? 1.09 : -1.15, 0.45, 1.72, z > 0 ? 1.15 : -1.09);
  cub(P, f, 0.39, 1.2, -1.09, 0.45, 1.72, 1.09); cub(P, f, -3.3, 1.2, -1.09, -3.24, 1.72, 1.09);
  for (let x = -3.0; x < 0.4; x += 0.75) for (const z of [-1, 1]) cub(P, f, x - 0.05, 1.2, z > 0 ? 1.15 : -1.2, x + 0.05, 1.72, z > 0 ? 1.2 : -1.15);
  // canvas cover: straight sides and a low arched top, closed at the front, rear flap rolled up
  const L = 3.66, cx = -1.42, R = 1.14, sy = 0.42, yb = 2.38;
  for (const z of [-1, 1]) cub('canvasT', f, cx - L / 2, 1.72, z > 0 ? 1.1 : -1.16, cx + L / 2, yb, z > 0 ? 1.16 : -1.1);
  const arch = new T.CylinderGeometry(R + 0.02, R + 0.02, L, 12, 1, true, 0, Math.PI); arch.rotateZ(Math.PI / 2); arch.scale(1, sy, 1);
  const au = arch.attributes.uv, ap_ = arch.attributes.position; for (let i = 0; i < au.count; i++) au.setXY(i, au.getX(i) * Math.PI * R, ap_.getX(i));
  put('canvasT', arch, f.m(cx, yb, 0));
  const capF = new T.CircleGeometry(R + 0.02, 12, 0, Math.PI); capF.scale(1, sy, 1); capF.rotateY(Math.PI / 2);
  put('canvasT', capF, f.m(cx + L / 2, yb, 0));
  cub('canvasT', f, cx + L / 2 - 0.04, 1.72, -1.12, cx + L / 2, yb, 1.12);
  cub('dark', f, cx - L / 2 + 0.06, 1.2, -1.08, cx - L / 2 + 0.08, yb, 1.08);
  const capR = new T.CircleGeometry(R - 0.04, 12, 0, Math.PI); capR.scale(1, sy, 1); capR.rotateY(-Math.PI / 2); put('dark', capR, f.m(cx - L / 2 + 0.07, yb, 0));
  const roll = new T.CylinderGeometry(0.12, 0.12, 2.2, 8); roll.rotateX(Math.PI / 2); put('canvasT', roll, f.m(cx - L / 2 + 0.02, yb + 0.25, 0));
  // wheels (front single, rear tandem), fuel tank, exhaust stack
  // off-road tyres: rounded shoulders, chevron tread lugs, olive steel wheels with bolts; arched front fenders
  for (const [x, z] of [[2.55, -1.0], [2.55, 1.0], [-1.3, -0.98], [-1.3, 0.98], [-2.45, -0.98], [-2.45, 0.98]]) {
    const sd = Math.sign(z), wf = f.m(x, 0.5, z);
    put('rubber', truckTyre(), wf);
    for (let k = 0; k < 18; k++) {
      const a = k / 18 * Math.PI * 2, off = (k % 2 ? 0.08 : -0.08);
      put('rubber', LUG, f.m(x + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5, z + off, 0, 0, a, 1, 1, 1));
    }
    put('oliveT', new T.CylinderGeometry(0.3, 0.3, 0.3, 16), f.m(x, 0.5, z + sd * 0.04, 0, Math.PI / 2, 0));
    put('steelDk', new T.CylinderGeometry(0.13, 0.15, 0.36, 10), f.m(x, 0.5, z + sd * 0.05, 0, Math.PI / 2, 0));
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; put('steelDk', BOLT, f.m(x + Math.cos(a) * 0.21, 0.5 + Math.sin(a) * 0.21, z + sd * 0.19, 0, Math.PI / 2, 0)); }
  }
  for (const z of [-1, 1]) {
    const arc = new T.CylinderGeometry(0.62, 0.62, 0.48, 14, 1, true, -Math.PI / 2, Math.PI); arc.rotateX(Math.PI / 2);
    put(P, arc, f.m(2.55, 0.5, z * 1.0, 0, 0, 0));
    put('steelDk', new T.BoxGeometry(0.03, 0.42, 0.44), f.m(1.62, 0.55, z * 0.98));   // mud flaps behind the front wheels
    put('steelDk', new T.BoxGeometry(0.03, 0.42, 0.44), f.m(-3.05, 0.55, z * 0.98));
  }
  // spare wheel behind the cab, jerrycans, headlight guards, winch, antenna
  put('rubber', truckTyre(), f.m(0.3, 1.62, 0, 0, 0, Math.PI / 2));
  for (const z of [-0.5, -0.25]) put('oliveT', new T.BoxGeometry(0.18, 0.46, 0.34), f.m(-3.36, 1.0, z));
  for (const z of [-1, 1]) for (const dy of [-0.08, 0, 0.08]) put('steelDk', new T.BoxGeometry(0.02, 0.012, 0.24), f.m(3.27, 1.31 + dy, z * 0.97));
  put('steelDk', new T.CylinderGeometry(0.12, 0.12, 0.9, 10), f.m(3.33, 0.66, 0, 0, Math.PI / 2, 0));
  put('steelDk', new T.CylinderGeometry(0.012, 0.012, 2.4, 5), f.m(0.62, 3.6, -1.08, 0, 0, -0.08));
  const tank = new T.CylinderGeometry(0.25, 0.25, 0.95, 12); tank.rotateZ(Math.PI / 2); put('steelDk', tank, f.m(0.0, 0.78, -0.92));
  put('steelDk', new T.CylinderGeometry(0.055, 0.055, 2.1, 8), f.m(0.5, 1.85, 1.08)); put('steelDk', new T.CylinderGeometry(0.075, 0.06, 0.12, 8), f.m(0.5, 2.95, 1.08));
  colBox(col, f, 0.05, 0, 6.7, 2.4, 2.9, 0);
  return true;
};

/* ---------- prefab office cabin (solid) ---------- */
W.kinds.cabin = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), w = d.w || 7, dp = d.d || 2.6, h = d.h || 2.7, m = d.snow ? 'corrF' : 'corr';
  cub(m, f, -w / 2, 0.15, -dp / 2, w / 2, h, dp / 2);
  cub('steelDk', f, -w / 2 - 0.04, 0, -dp / 2 - 0.04, w / 2 + 0.04, 0.18, dp / 2 + 0.04);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cub('steelDk', f, sx * w / 2 - 0.08, 0.15, sz * dp / 2 - 0.08, sx * w / 2 + 0.08, h + 0.05, sz * dp / 2 + 0.08);
  cub('steelDk', f, -w / 2 - 0.05, h, -dp / 2 - 0.05, w / 2 + 0.05, h + 0.08, dp / 2 + 0.05);
  const fz = d.face === 'n' ? -1 : 1, ff = f.sub(0, fz * dp / 2, fz > 0 ? 0 : 180);
  cub('doorM', ff, -w / 2 + 0.8, 0.2, 0, -w / 2 + 1.75, 2.2, 0.04);
  cub('steel', ff, -w / 2 + 1.6, 1.0, 0.04, -w / 2 + 1.7, 1.06, 0.09);
  for (const u of [0.4, 2.2]) { cub('trim', ff, u - 0.6, 1.0, 0, u + 0.6, 1.9, 0.05); cub(d.snow ? 'glassF' : 'dark', ff, u - 0.52, 1.08, 0.05, u + 0.52, 1.82, 0.055); }
  cub('steelDk', ff, -w / 2 + 0.7, 0, 0, -w / 2 + 1.85, 0.2, 0.6);      // step
  wallLamp(ff.sub(-w / 2 + 1.3, 0, 0), 2.45);
  if (d.ac) acUnit(ff.sub(w / 2 - 1.2, 0, 0), 1.4, d.snow);
  if (d.snow) cub('snow', f, -w / 2 - 0.02, h + 0.08, -dp / 2 - 0.02, w / 2 + 0.02, h + 0.24, dp / 2 + 0.02);
  if (d.sign) sign(ff.sub(0.4, 0, 0), d.sign, 2.35, 1.4, 0.32);
  colBox(col, f, 0, 0, w + 0.1, dp + 0.1, h + 0.25, 0);
  return true;
};

/* ---------- diesel generator set with fuel drums ---------- */
W.kinds.genset = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0);
  cub('steelDk', f, -1.5, 0, -0.75, 1.5, 0.2, 0.75);
  cub('olive', f, -1.4, 0.2, -0.65, 1.4, 1.55, 0.65);
  cub('grille', f, 1.4, 0.4, -0.55, 1.42, 1.4, 0.55); cub('grille', f, -1.42, 0.4, -0.55, -1.4, 1.4, 0.55);
  cub('dark', f, -0.9, 0.5, 0.65, 0.2, 1.3, 0.67);
  put('steel', new T.CylinderGeometry(0.07, 0.07, 1.2, 8), f.m(0.9, 2.1, -0.3));
  cub('sign', f, 0.4, 1.0, 0.651, 1.1, 1.3, 0.66);
  if (d.snow) cub('snow', f, -1.42, 1.55, -0.67, 1.42, 1.66, 0.67);
  colBox(col, f, 0, 0, 3.0, 1.5, 1.6, 0);
  return true;
};

// turn a geometry inside out (winding and normals), e.g. the inner wall of a basin
function flipGeo(g) {
  const q = g.index ? g : g.clone().setIndex([...Array(g.attributes.position.count).keys()]), idx = q.index.array;
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  const n = q.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return q;
}

/* ======================= RUINS ======================= */
// broken top along u: a slow wave, a few U-shaped breaches where the wall fell, and brick-course steps
// (deterministic per wall). amp: size of the wave and the step noise; opts: { breaches, every, maxR, depth, min, max }
function jagTop(u0, u1, base, amp, minH, opts = {}) {
  const L = u1 - u0, pts = [];
  if (L <= 1e-4) return pts;
  const nB = opts.breaches != null ? opts.breaches : Math.max(L > 3 ? 1 : 0, Math.round(L / (opts.every || 9) * rr(0.6, 1.3)));
  const br = [], room = Math.max(0, base - minH);
  for (let i = 0; i < nB; i++) br.push({ c: rr(u0, u1), r: rr(0.9, Math.max(1.3, Math.min(opts.maxR || 6, L * 0.35))), dep: rr(0.35, 1) * room * (opts.depth != null ? opts.depth : 1) });
  const ph = rr(0, 6), slow = Math.min(amp * 0.35, room * 0.5);
  const prof = u => {
    let h = base - slow * (0.5 + 0.5 * Math.sin((u - u0) * 0.45 + ph));
    for (const b of br) { const k = Math.abs(u - b.c) / b.r; if (k < 1) h = Math.min(h, base - b.dep * (1 - k * k)); }
    return h;
  };
  let u = u0;
  while (u < u1 - 1e-6) {
    let sw = rr(opts.min || 0.3, opts.max || 0.75); if (u1 - (u + sw) < 0.2) sw = u1 - u;
    const h = Math.max(minH, Math.min(base, prof(u + sw / 2) + rr(-0.22, 0.12) * Math.min(1, amp)));
    pts.push([u, u + sw, Math.round(h / 0.075) * 0.075]);
    u += sw;
  }
  return pts;
}
// a broken wall from (x0, z0) to (x1, z1): stone core, plaster patches on the faces, brick at the breaks
// d: { pts: [[x0, z0], [x1, z1]], h, th, jag, holes: [[u0, u1, y0, y1]], plaster: 0..1, col: true, tone: 'R'|'B'|'G', core: 'stone'|'brick',
//      minH, wins: { y0, y1, w, every } }
function ruinWall(d, colf) {
  const [x0, z0] = d.pts[0], [x1, z1] = d.pts[1], L = Math.hypot(x1 - x0, z1 - z0);
  const f = frame(x0, z0, Math.atan2(z1 - z0, x1 - x0) / D2R), t = d.th || 0.45;
  const top = jagTop(0, L, d.h, d.jag != null ? d.jag : 1.2, d.minH != null ? d.minH : 0.4, d.jagOpts || {});
  const topAt = u => { for (const p of top) if (u >= p[0] && u <= p[1] + 1e-6) return p[2]; return d.h; };
  const holes = (d.holes || []).map(([a, b, y0, y1]) => ({ a, b, y0, y1 }));
  if (d.wins) { const W_ = d.wins; for (let u = W_.start || W_.every / 2; u + W_.w / 2 < L - 0.4; u += W_.every) holes.push({ a: u - W_.w / 2, b: u + W_.w / 2, y0: W_.y0, y1: W_.y1 }); }
  const strips = top.map(p => p[0]);
  const core = d.core || 'stone';
  const rects = wallRects(0, L, topAt, holes, strips);
  // visible pieces: core material
  rects.forEach(r => r.solid.forEach(([y0, y1]) => cub(core, f, r.a, y0, -t / 2, r.b, y1, t / 2)));
  // colliders: merge neighbouring columns with similar tops (lowest top wins)
  if (d.col !== false) {
    const cols = []; rects.forEach(r => r.solid.forEach(([y0, y1]) => cols.push({ a: r.a, b: r.b, y0, y1 })));
    cols.sort((p, q) => p.y0 - q.y0 || p.a - q.a);
    const merged = [];
    for (const c of cols) {
      const m = merged.find(m => Math.abs(m.y0 - c.y0) < 1e-3 && Math.abs(m.b - c.a) < 1e-3 && Math.abs(m.y1 - c.y1) < 0.45 && (m.b - m.a) < 2.4);
      if (m) { m.b = c.b; m.y1 = Math.min(m.y1, c.y1); } else merged.push(Object.assign({}, c));
    }
    merged.forEach(c => colBox(colf, f, (c.a + c.b) / 2, 0, c.b - c.a, t, c.y1 - c.y0, c.y0));
  }
  // plaster patches on both faces, lower than the broken top and clear of the holes
  const tone = 'plaster' + (d.tone || 'R');
  for (const side of d.faces || [-1, 1]) {
    if (rnd() > (d.plaster != null ? d.plaster : 0.75)) continue;
    let u = rr(0, 0.6);
    while (u < L - 0.5) {
      const pw = rr(2, 6), a = u, b = Math.min(L - 0.05, u + pw);
      // patch top follows the wall top less a ragged margin
      for (let s = a; s < b; s += 0.6) {
        const e = Math.min(b, s + 0.6), hTop = Math.min(topAt(s + 0.01), topAt(e - 0.01)) - rr(0.15, 0.9);
        const y0 = rr(0, 0.35);
        if (hTop - y0 < 0.4) continue;
        const pr = wallRects(s, e, hTop, holes.map(h => ({ a: h.a - 0.05, b: h.b + 0.05, y0: h.y0 - 0.05, y1: h.y1 + 0.05 })));
        pr.forEach(r => r.solid.forEach(([p0, p1]) => { if (p0 < y0) p0 = y0; if (p1 - p0 > 0.1) cub(tone, f, r.a, p0, side > 0 ? t / 2 : -t / 2 - 0.025, r.b, p1, side > 0 ? t / 2 + 0.025 : -t / 2); }));
      }
      u = b + rr(0.3, 1.4);
    }
  }
  // brick lintels over the openings, soot above some, rebar in the breaks of concrete cores
  const lowest = (a, b) => { let m = Infinity; for (let u = Math.max(0, a); u <= Math.min(L, b) + 1e-6; u += 0.05) m = Math.min(m, topAt(Math.min(L, u))); return m; };
  holes.forEach(h => {
    if (h.a < 0.05 || h.b > L - 0.05) return;
    if (lowest(h.a - 0.12, h.b + 0.12) > h.y1 + 0.3) cub('brick', f, h.a - 0.1, h.y1, -t / 2 - 0.01, h.b + 0.1, h.y1 + 0.22, t / 2 + 0.01);
    if (d.soot && rnd() < d.soot) {
      const a = Math.max(0.05, h.a - 0.4), b = Math.min(L - 0.05, h.b + 0.4), sh = Math.min(1.6, lowest(a, b) - h.y1 - 0.08);
      if (sh > 0.45 && h.y0 > 0.3) for (const side of [-1, 1]) put('soot', new T.PlaneGeometry(b - a, sh), f.m((a + b) / 2, h.y1 + sh / 2, side * (t / 2 + 0.03), side > 0 ? 0 : Math.PI));
    }
  });
  if (d.rebar) top.forEach(p => { if (rnd() < 0.25) rebarTuft(f, (p[0] + p[1]) / 2, p[2], 0, t); });
  return { f, L, topAt };
}
function rebarTuft(f, u, y, z, t) {
  const n = 2 + (rnd() * 3 | 0);
  for (let i = 0; i < n; i++) {
    const len = rr(0.25, 0.9), g = new T.CylinderGeometry(0.012, 0.012, len, 4);
    g.translate(0, len / 2, 0);
    put('rebar', g, f.m(u + rr(-0.2, 0.2), y - 0.05, z + rr(-t / 3, t / 3), rr(0, 6), rr(-0.6, 0.6), rr(-0.6, 0.6)));
  }
}
W.kinds.ruinwall = (d, g, anim, col) => { ruinWall(d, col); return true; };

// a ruined room: four broken walls around x, z (w x d) with doorways like shell() (n, s, e, w) and windows
// d: { x, z, w, d, h, th, doors: 'se', dw, jag, hs: { n, s, e, w } (heights per side), wins: {...}, tone, core, slab: {...} }
W.kinds.ruinroom = (d, g, anim, col) => {
  const t = d.th || 0.45, x0 = d.x - d.w / 2, x1 = d.x + d.w / 2, z0 = d.z - d.d / 2, z1 = d.z + d.d / 2, dw = d.dw || 2.2;
  const hs = d.hs || {};
  const side = (k, a, b) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), holes = [];
    if ((d.doors || '').includes(k)) { const c = L / 2 + ((d.doorOff || {})[k] || 0); holes.push([c - dw / 2, c + dw / 2, 0, 2.5]); }
    ((d.holes || {})[k] || []).forEach(h => holes.push(h));
    const H = hs[k] != null ? hs[k] : d.h, jg = (d.jags || {})[k] != null ? d.jags[k] : d.jag;
    ruinWall({ pts: [a, b], h: H, th: t, jag: jg, holes, tone: d.tone, core: d.core, plaster: d.plaster, wins: (d.wins || {})[k], soot: d.soot, rebar: d.rebar, col: d.col,
      minH: d.minH != null ? d.minH : Math.min(H, 1.3), jagOpts: Object.assign({ depth: 0.55, every: 8 }, d.jagOpts || {}) }, col);
  };
  // n and s run the full width; w and e fit between them
  side('n', [x0, z0 + t / 2], [x1, z0 + t / 2]);
  side('s', [x1, z1 - t / 2], [x0, z1 - t / 2]);
  side('w', [x0 + t / 2, z1 - t], [x0 + t / 2, z0 + t]);
  side('e', [x1 - t / 2, z0 + t], [x1 - t / 2, z1 - t]);
  if (d.floor !== false) cub('ruinFloor', frame(0, 0, 0), x0 + t, 0, z0 + t, x1 - t, 0.025, z1 - t, { skip: 'xXYzZ' });
  return true;
};

// bombed-out outer facade (several storeys): windows per storey, floor slab remnants on the inside, no colliders
// d: { pts: [[x0, z0], [x1, z1]], h, storey, th, inside: +1|-1 (which local z side faces the map), jag, slabs: 0..1 }
W.kinds.facade = (d, g, anim, col) => {
  const st = d.storey || 3.6, holes = [], [x0, z0] = d.pts[0], [x1, z1] = d.pts[1], L = Math.hypot(x1 - x0, z1 - z0);
  const floors = Math.ceil(d.h / st);
  for (let fl = 0; fl < floors; fl++) {
    const every = fl === 0 ? (d.groundEvery || 5.2) : (d.every || 3.4), ww = fl === 0 ? (d.groundW || 2.6) : 1.4;
    const y0 = fl === 0 ? 0.9 : fl * st + 0.95, y1 = fl === 0 ? 2.9 : fl * st + 2.75;
    for (let u = every / 2 + (fl % 2 ? 0.3 : 0); u + ww / 2 < L - 0.5; u += every) {
      if (rnd() < 0.12) holes.push([u - ww / 2 - rr(0.3, 1.2), u + ww / 2 + rr(0.3, 1.4), y0 - rr(0.2, 0.9), y1 + rr(0.1, 0.8)]);   // shell hole
      else holes.push([u - ww / 2, u + ww / 2, y0, y1]);
    }
  }
  const r = ruinWall({ pts: d.pts, h: d.h, th: d.th || 0.55, jag: d.jag != null ? d.jag : 2.2, holes, tone: d.tone || 'R', core: d.core || 'brick', plaster: 1, faces: [d.inside || 1], soot: 0.45, rebar: true, col: false, minH: d.minH || 2.2, jagOpts: d.jagOpts }, col);
  // floor slab remnants hanging off the inside face at each storey line
  const inside = d.inside || 1, t = (d.th || 0.55) / 2;
  for (let fl = 1; fl < floors; fl++) {
    const y = fl * st; let u = rr(0, 3);
    while (u < r.L - 1) {
      const len = rr(2, 9), b = Math.min(r.L - 0.3, u + len);
      if (rnd() < (d.slabs != null ? d.slabs : 0.35)) {
        for (let s = u; s < b; s += 0.7) {
          const e = Math.min(b, s + 0.7), wallTop = Math.min(r.topAt(s + 0.01), r.topAt(e - 0.01));
          if (wallTop < y + 1.0) continue;                      // nothing left to hold it
          const depth = rr(0.3, 0.8);
          cub('ruinSlab', r.f, s, y - 0.32, inside > 0 ? t : -t - depth, e, y, inside > 0 ? t + depth : -t);
          if (rnd() < 0.35) rebarTuft(r.f.sub(0, inside * (t + depth), 0), (s + e) / 2 - 0, y - 0.1, 0, 0.1);
        }
      }
      u = b + rr(1, 6);
    }
  }
  return true;
};

// concrete column of the old building: whole to a storey (capital) or broken (quarters at different heights, bent
// bars); beam stubs at the first floor line; chunks at its foot. d: { x, z, h, s, broken, beams: [[dx, dz, len]], beamY, a }
W.kinds.column = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), s = d.s || 0.55, h = d.h || 3.6, hs = s / 2;
  let top = h;
  if (d.broken) {
    const q = [[-hs, 0, -hs, 0], [0, hs, -hs, 0], [-hs, 0, 0, hs], [0, hs, 0, hs]], k0 = (rnd() * 4) | 0;
    q.forEach(([a, b, c, e], i) => { const hh = i === k0 ? h : h - rr(0.12, 0.65); top = Math.min(top, hh); cub('colC', f, a, 0, c, b, hh, e); });
    for (const [cx, cz] of [[-hs + 0.06, -hs + 0.06], [hs - 0.06, -hs + 0.06], [-hs + 0.06, hs - 0.06], [hs - 0.06, hs - 0.06]]) {
      if (rnd() < 0.3) continue;
      const len = rr(0.3, 1.0), g2 = new T.CylinderGeometry(0.014, 0.014, len, 4); g2.translate(0, len / 2, 0);
      put('rebar', g2, f.m(cx, top - 0.15, cz, rr(0, 6), rr(-0.7, 0.7), rr(-0.7, 0.7)));
    }
  } else {
    cub('colC', f, -hs, 0, -hs, hs, h, hs);
    cub('colC', f, -hs - 0.1, h - 0.4, -hs - 0.1, hs + 0.1, h, hs + 0.1);      // capital
  }
  (d.beams || []).forEach(([dx, dz, len]) => {
    const y = d.beamY || 3.6; if (top < y) return;
    const L = len || rr(0.7, 1.6), bw = 0.35, bh = 0.5, ff = f.sub(0, 0, Math.atan2(dz, dx) / D2R);
    cub('colC', ff, hs - 0.02, y - bh, -bw / 2, hs + L, y, bw / 2);
    cub('colC', ff, hs + L - 0.01, y - bh, -bw / 2, hs + L + rr(0.1, 0.3), y - rr(0.1, 0.3), bw / 2);   // ragged end
    rebarTuft(ff, hs + L, y - bh, 0, bw);
  });
  for (let i = 0; i < 3; i++) {
    const a = rr(0, 6.28), r = hs + rr(0.2, 0.55), cs = rr(0.15, 0.32), g2 = new T.BoxGeometry(cs * 1.6, cs * 0.7, cs);
    put('colC', g2, M(d.x + Math.cos(a) * r, cs * 0.3, d.z + Math.sin(a) * r, rr(0, 6), rr(-0.3, 0.3), rr(-0.3, 0.3)));
  }
  colBox(col, f, 0, 0, s + 0.1, s + 0.1, top, 0);
  return true;
};
// concrete beam between two points at height y (broken: only part of it, sagging end)
W.kinds.beam = (d) => {
  const [x0, z0] = d.pts[0], [x1, z1] = d.pts[1], L = Math.hypot(x1 - x0, z1 - z0), f = frame(x0, z0, Math.atan2(z1 - z0, x1 - x0) / D2R);
  const y = d.y || 3.6, bw = 0.4, bh = 0.5;
  if (!d.broken) { cub('colC', f, 0, y - bh, -bw / 2, L, y, bw / 2); return true; }
  const k = d.broken;   // fraction that remains from the start
  cub('colC', f, 0, y - bh, -bw / 2, L * k * 0.6, y, bw / 2);
  const g2 = new T.BoxGeometry(L * k * 0.45, bh, bw), uv = g2.attributes.uv, p = g2.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getY(i));
  const ang = -0.35;
  put('colC', g2, f.m(L * k * 0.6 + Math.cos(ang) * L * k * 0.225, y - bh / 2 + Math.sin(ang) * L * k * 0.225, 0, 0, 0, ang));
  rebarTuft(f, L * k * 0.6, y - bh / 2, 0, bw);
  return true;
};
// a broken concrete floor slab on top of walls/columns (walkable when col)
// d: { x, z, w, d, y, jag: which sides are broken ('ns'...), col }
W.kinds.slab = (d, g, anim, col) => {
  const f = frame(d.x, d.z, 0), y = d.y, th = d.th || 0.25, br = d.jag || '';
  const x0 = -d.w / 2, x1 = d.w / 2, z0 = -d.d / 2, z1 = d.d / 2;
  // core rectangle shrunk on broken sides, then ragged strips along them
  const cut = 0.9, cx0 = br.includes('w') ? x0 + cut : x0, cx1 = br.includes('e') ? x1 - cut : x1, cz0 = br.includes('n') ? z0 + cut : z0, cz1 = br.includes('s') ? z1 - cut : z1;
  cub('ruinSlab', f, cx0, y - th, cz0, cx1, y, cz1);
  const rag = (side) => {
    const alongX = side === 'n' || side === 's', A = alongX ? cx0 : cz0, Bv = alongX ? cx1 : cz1;
    for (let u = A; u < Bv - 0.05; u += 0.5) {
      const e = Math.min(Bv, u + 0.5), dep = rr(0.05, cut);
      if (side === 'n') cub('ruinSlab', f, u, y - th, cz0 - dep, e, y, cz0);
      if (side === 's') cub('ruinSlab', f, u, y - th, cz1, e, y, cz1 + dep);
      if (side === 'w') cub('ruinSlab', f, cx0 - dep, y - th, u, cx0, y, e);
      if (side === 'e') cub('ruinSlab', f, cx1, y - th, u, cx1 + dep, y, e);
      if (rnd() < 0.3) {
        const sub = side === 'n' ? f.sub((u + e) / 2, cz0 - dep, 0) : side === 's' ? f.sub((u + e) / 2, cz1 + dep, 0) : side === 'w' ? f.sub(cx0 - dep, (u + e) / 2, 0) : f.sub(cx1 + dep, (u + e) / 2, 0);
        rebarTuft(sub, 0, y - th / 2, 0, 0.05);
      }
    }
  };
  for (const s of br) rag(s);
  if (d.col !== false) colBox(col, f, (cx0 + cx1) / 2, (cz0 + cz1) / 2, cx1 - cx0, cz1 - cz0, th, y - th);
  return true;
};
// dry fountain in the old atrium: octagonal cast-stone basin (one bay blown out), pedestal, bowl and a broken statue.
// Colliders follow the basin walls, so players can climb in.
W.kinds.fountain = (d, g, anim, col) => {
  const f = frame(d.x, d.z, 0), r = d.r || 2.6, n = 8, ap = r * Math.cos(Math.PI / n), side = 2 * r * Math.sin(Math.PI / n), t = 0.32, gap = d.gap != null ? d.gap : 5;
  for (let i = 0; i < n; i++) {
    const am = (i + 0.5) * 2 * Math.PI / n, ff = f.sub(Math.cos(am) * (ap - t / 2), Math.sin(am) * (ap - t / 2), am / D2R - 90), hl = side / 2 + 0.07;
    if (i === gap) {
      cub('fstone', ff, -hl, 0, -t / 2, -hl + 0.55, 0.78, t / 2); cub('fstone', ff, hl - 0.75, 0, -t / 2, hl, 0.42, t / 2);
      colBox(col, ff, -hl + 0.28, 0, 0.55, t, 0.78, 0);
      for (let k = 0; k < 4; k++) { const cs = rr(0.18, 0.34), g2 = new T.BoxGeometry(cs * 1.5, cs * 0.8, cs); put('fstone', g2, ff.m(rr(-0.4, 0.6), cs * 0.35, rr(0.2, 0.9), rr(0, 6), rr(-0.3, 0.3), rr(-0.3, 0.3))); }
      continue;
    }
    cub('fstone', ff, -hl, 0, -t / 2, hl, 0.78, t / 2);
    cub('fstone', ff, -hl - 0.04, 0.78, -t / 2 - 0.08, hl + 0.04, 0.9, t / 2 + 0.06);
    colBox(col, ff, 0, 0, side + 0.14, t + 0.1, 0.9, 0);
  }
  const basin = new T.CircleGeometry(ap - t + 0.02, 16); basin.rotateX(-Math.PI / 2);
  const bu = basin.attributes.uv, bp = basin.attributes.position; for (let i = 0; i < bu.count; i++) bu.setXY(i, bp.getX(i), bp.getZ(i));
  put('waterDry', basin, f.m(0, 0.04, 0));
  // pedestal, bowl, broken statue
  put('fstone', new T.CylinderGeometry(0.42, 0.55, 1.05, 8), f.m(0, 0.525, 0, Math.PI / 8));
  put('fstone', new T.CylinderGeometry(1.05, 0.4, 0.34, 16), f.m(0, 1.22, 0));
  const bowlIn = new T.CircleGeometry(0.95, 16); bowlIn.rotateX(-Math.PI / 2); put('waterDry', bowlIn, f.m(0, 1.37, 0));
  cub('fstone', f, -0.28, 1.39, -0.28, 0.28, 1.6, 0.28);
  const top = jagTop(-0.22, 0.22, 2.35, 0.5, 1.75, { min: 0.1, max: 0.2, breaches: 0 }); top.forEach(([a, b, h]) => cub('stone', f, a, 1.6, -0.2, b, h, 0.2));
  const chunk = new T.BoxGeometry(0.5, 0.3, 0.35); put('stone', chunk, f.m(1.2, 0.2, 0.9, 0.6, 0.3, 0.2));
  colBox(col, f, 0, 0, 1.1, 1.1, 1.4, 0); colBox(col, f, 0, 0, 0.45, 0.45, 2.3, 0);
  return true;
};
// textured floor pad (the inside of the ruined hall)
W.kinds.floor = (d) => {
  const g2 = new T.PlaneGeometry(d.w, d.d, 1, 1); g2.rotateX(-Math.PI / 2);
  const uv = g2.attributes.uv, p = g2.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) + d.x, p.getZ(i) + d.z);
  put(d.mat || 'ruinFloor', g2, M(d.x, 0.01, d.z));
  return true;
};
// scattered debris: broken bricks, planks, paper
W.kinds.debris = (d) => {
  const n = d.n || 40, f = frame(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const x = d.x + rr(-d.w / 2, d.w / 2), z = d.z + rr(-d.d / 2, d.d / 2), k = rnd();
    if (k < 0.55) { const s = rr(0.08, 0.22); const g2 = new T.BoxGeometry(s * 2, s * 0.6, s); put('brick', g2, M(x, s * 0.3, z, rr(0, 6), rr(-0.2, 0.2), rr(-0.2, 0.2))); }
    else if (k < 0.8) { const L = rr(0.6, 2.2), g2 = new T.BoxGeometry(L, 0.04, 0.16), uv = g2.attributes.uv, p = g2.attributes.position; for (let j = 0; j < uv.count; j++) uv.setXY(j, p.getX(j), p.getZ(j)); put('charred', g2, M(x, 0.03, z, rr(0, 6), 0, rr(-0.08, 0.08))); }
    else { const s = rr(0.3, 0.7), g2 = new T.BoxGeometry(s, 0.12, s * 0.8), uv = g2.attributes.uv, p = g2.attributes.position; for (let j = 0; j < uv.count; j++) uv.setXY(j, p.getX(j), p.getZ(j)); put('ruinSlab', g2, M(x, 0.05, z, rr(0, 6), rr(-0.15, 0.15), rr(-0.15, 0.15))); }
  }
  return true;
};
// ruined towers on the horizon (no colliders), standing on the ground
W.kinds.skyline = (d) => {
  for (const tw of d.towers) {
    const [x, z, w, dp, h] = tw, f = frame(x, z, rr(-8, 8));
    const g2 = new T.BoxGeometry(w, h, dp), uv = g2.attributes.uv, p = g2.attributes.position, n = g2.attributes.normal;
    for (let i = 0; i < uv.count; i++) { const ax = Math.abs(n.getX(i)) > 0.5; uv.setXY(i, (ax ? p.getZ(i) : p.getX(i)) / 12, (p.getY(i) + h / 2) / 32); }
    put('tower', g2, f.m(0, h / 2 - 1, 0));
    // broken crown: a few stepped chunks and a leaning slab
    let hh = h - 1; for (let i = 0; i < 4; i++) { const cw = rr(w * 0.2, w * 0.5), cx = rr(-w / 2 + cw / 2, w / 2 - cw / 2), ch = rr(1.5, 6); cub('towerConc', f, cx - cw / 2, hh, -dp / 2, cx + cw / 2, hh + ch, -dp / 2 + rr(1, dp)); }
    cub('towerConc', f, -w / 2 - 0.4, h * 0.25, -dp / 2 - 0.4, w / 2 + 0.4, h * 0.25 + 0.6, dp / 2 + 0.4);
  }
  return true;
};

/* ---------- shared with alpine.js, and pieces that stand above height 0 (decor entries with y0) ---------- */
for (const k of ['bldg', 'stairs', 'rail', 'canopy', 'net', 'truck', 'cabin', 'genset', 'slab', 'column', 'floor']) {
  const kind = W.kinds[k];
  W.kinds[k] = (d, g, anim, col) => { Y0 = d.y0 || 0; try { return kind(d, g, anim, col); } finally { Y0 = 0; } };
}
W.mil = {
  frame, M, cub, put, colBox, wallX, wallZ, wallRects, openingTrim, faceFrame, sign, wallLamp, acUnit, eBox, dish, texMat, pm, kc, ctex, flipGeo, rnd, rr, MATS, FACES,
  at: (y, fn) => { const o = Y0; Y0 = y; try { return fn(); } finally { Y0 = o; } },     // draw everything in fn standing on height y
  sub: v => { const o = SUB; SUB = v; return o; },
};
})();
