/* VIER BRÜDER — suburban map pieces (used by Willow Run).
   Townhomes with tile hip roofs, a clubhouse, a fenced tennis court, a basketball hoop, a playground,
   a pool with its deck and fence, parking with cars, paths, leafy trees, pines, palms, bushes and planter beds, lamps, benches
   and a red-cliff backdrop. Pieces that share a material are merged into one mesh per map, so the whole
   neighbourhood costs a few dozen draw calls. Colliders go to the engine through col({x, z, w, d, h, y, a, see}):
   a = turn in degrees from +x toward +z, see = bullets and sight pass through (chain-link, nets, water). */
(() => {
'use strict';
const T = window.THREE, W = window.VB_WORLD;
if (!T || !W || !W.kinds) return;
const V3 = T.Vector3, D2R = Math.PI / 180, UP = new V3(0, 1, 0);

/* ---------- seeded random: every phone builds the same town ---------- */
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a, b) => a + rnd() * (b - a);
const pick = a => a[(rnd() * a.length) | 0];

/* ---------- matrices and frames ---------- */
const _e = new T.Euler(), _q = new T.Quaternion();
function M(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new T.Matrix4().compose(new V3(x, y, z), _q.clone(), new V3(sx, sy, sz));
}
// a frame: origin x, z turned a degrees (local +x points along (cos a, sin a) in x, z)
function frame(x, z, a = 0) {
  const r = a * D2R, c = Math.cos(r), s = Math.sin(r);
  return {
    x, z, a, c, s,
    at(lx, lz) { return [x + lx * c - lz * s, z + lx * s + lz * c]; },
    m(lx, y, lz, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) { const p = this.at(lx, lz); return M(p[0], y, p[1], -r + ry, rx, rz, sx, sy, sz); },
    sub(lx, lz, da = 0) { const p = this.at(lx, lz); return frame(p[0], p[1], a + da); },
    col(colf, lx, lz, w, d, h, y = 0, see = false, da = 0) { const p = this.at(lx, lz); colf({ x: p[0], z: p[1], w, d, h, y, a: a + da, see }); },
  };
}
// matrix that stretches a unit cylinder/box (height along +y, centred) between two points
function between(p0, p1, r) {
  const d = new V3().subVectors(p1, p0), L = d.length();
  const q = new T.Quaternion().setFromUnitVectors(UP, d.clone().divideScalar(L || 1));
  return new T.Matrix4().compose(p0.clone().add(p1).multiplyScalar(0.5), q, new V3(r, L, r));
}

/* ---------- batches: one merged mesh per material ---------- */
let B = null;
const MC = {};
const WHITE = new T.Color(1, 1, 1);
function put(key, mk, geo, m, c) {
  let b = B[key];
  if (!b) { const mat = MC[key] || (MC[key] = mk()); b = B[key] = { mat, parts: [] }; }
  b.parts.push({ g: geo, m, c });
}
function mergeC(parts, withColor) {
  let nv = 0, ni = 0;
  const qs = parts.map(({ g, m, c }) => {
    let q = g.clone(); if (!q.index) q.setIndex([...Array(q.attributes.position.count).keys()]);
    if (m) q.applyMatrix4(m);
    nv += q.attributes.position.count; ni += q.index.count; return { q, c };
  });
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = withColor ? new Float32Array(nv * 3) : null, I = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const { q, c } of qs) {
    const n = q.attributes.position.count;
    P.set(q.attributes.position.array, ov * 3); N.set(q.attributes.normal.array, ov * 3);
    if (q.attributes.uv) U.set(q.attributes.uv.array, ov * 2);
    if (C) { const cc = c || WHITE, qc = q.attributes.color; for (let i = 0; i < n; i++) { const k = (ov + i) * 3; C[k] = cc.r * (qc ? qc.getX(i) : 1); C[k + 1] = cc.g * (qc ? qc.getY(i) : 1); C[k + 2] = cc.b * (qc ? qc.getZ(i) : 1); } }
    const idx = q.index.array; for (let i = 0; i < idx.length; i++) I[oi + i] = idx[i] + ov;
    ov += n; oi += idx.length; q.dispose();
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(P, 3)); out.setAttribute('normal', new T.BufferAttribute(N, 3)); out.setAttribute('uv', new T.BufferAttribute(U, 2));
  if (C) out.setAttribute('color', new T.BufferAttribute(C, 3));
  out.setIndex(new T.BufferAttribute(I, 1)); out.computeBoundingSphere();
  return out;
}
W.hooks.begin.push(() => { B = {}; seed = 7; W.plants = []; });
// every tree, palm and bush notes where its foot is, so a check can make sure it stands on grass or in a planter
const plant = (k, x, z, r, y = 0) => W.plants && W.plants.push({ k, x: +x.toFixed(2), z: +z.toFixed(2), r: +r.toFixed(2), y });
W.hooks.end.push((m, g) => {
  if (!B) return;
  placePlants();   // plants go in last, where they can stand
  for (const k in B) {
    const b = B[k]; if (!b.parts.length) continue;
    const mat = b.mat; if (mat.userData.env) { mat.envMap = W.env; mat.needsUpdate = true; }
    const me = new T.Mesh(mergeC(b.parts, !!mat.vertexColors), mat); me.name = k;
    me.castShadow = !mat.userData.noShadow; me.receiveShadow = !mat.userData.noRecv; g.add(me);
  }
  B = null;
});

/* ---------- materials ---------- */
const PHOTO_T = (window.VB_PHOTO && window.VB_PHOTO.tile) || {};   // Poly Haven photo textures give their real size in metres
function texMat(name, tile, color, o = {}) {
  const pt = !o.keepTile && PHOTO_T[name], t = pt ? [pt, pt] : Array.isArray(tile) ? tile : [tile, tile], rep = [1 / t[0], 1 / t[1]];
  const m = new T.MeshStandardMaterial({ color: color || '#ffffff', map: W.tex(name, false, rep), normalMap: W.tex(name, true, rep), roughness: o.rough != null ? o.rough : 0.9, metalness: o.metal || 0, vertexColors: !!o.vc });
  if (o.ns) m.normalScale.set(o.ns, o.ns);
  if (o.layer) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2 * o.layer; }
  if (o.noShadow) m.userData.noShadow = true;
  return m;
}
function pm(color, rough = 0.7, metal = 0, o = {}) {
  const m = new T.MeshStandardMaterial({ color, roughness: rough, metalness: metal, vertexColors: !!o.vc });
  if (metal > 0.2 || o.env) { m.userData.env = true; m.envMapIntensity = o.env || 0.8; }
  if (o.side) m.side = o.side;
  if (o.noShadow) m.userData.noShadow = true;
  if (o.layer) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2 * o.layer; }
  return m;
}
// canvas textures are drawn once and kept for every map
const CT = {};
function ctex(key, w, h, draw, o = {}) {
  if (CT[key]) return CT[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.anisotropy = 4;
  if (o.wrap !== false) t.wrapS = t.wrapT = T.RepeatWrapping;
  return (CT[key] = t);
}
const K = 0.62;   // the renderer is bright: everything here is drawn darker than its real colour
const kc = (h, k = K) => new T.Color(h).multiplyScalar(k);

/* ---------- geometry helpers ---------- */
const box = (w, h, d) => W.boxM(w, h, d);
const unitCyl = {}; function cyl(seg = 6, open = false) { const k = seg + (open ? 'o' : ''); return unitCyl[k] || (unitCyl[k] = new T.CylinderGeometry(1, 1, 1, seg, 1, open)); }
function quad(w, h, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {   // facing +z, uv sub-rectangle
  const g = new T.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}
function quadM(w, h) {                                   // facing +z, uv in metres
  const g = new T.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  return g;
}
function flatM(w, d) { const g = quadM(w, d); g.rotateX(-Math.PI / 2); return g; }   // lying flat, uv in metres
// hip roof over a w x d footprint (base at y = 0, pitch in degrees); UVs in metres along the eaves and up the slopes
function hipRoof(w, d, pitch) {
  const t = Math.tan(pitch * D2R), sec = 1 / Math.cos(pitch * D2R), swap = d > w, L = swap ? d : w, S = swap ? w : d;
  const hr = S / 2 * t, rl = (L - S) / 2;
  const A = [-L / 2, 0, -S / 2], Bc = [L / 2, 0, -S / 2], C = [L / 2, 0, S / 2], D = [-L / 2, 0, S / 2], R1 = [-rl, hr, 0], R2 = [rl, hr, 0];
  const P = [], U = [];
  const face = (e0, e1, tops) => {   // eave e0 -> e1 (counter-clockwise seen from outside), tops above e1 then e0
    const ex = e1[0] - e0[0], ez = e1[2] - e0[2], el = Math.hypot(ex, ez), ux = ex / el, uz = ez / el;
    const uv = p => [(p[0] - e0[0]) * ux + (p[2] - e0[2]) * uz, Math.abs((p[0] - e0[0]) * -uz + (p[2] - e0[2]) * ux) * sec];
    const tri = (a, b, c) => { [a, b, c].forEach(p => { P.push(...p); U.push(...uv(p)); }); };
    if (tops.length === 1) tri(e0, e1, tops[0]); else { tri(e0, e1, tops[0]); tri(e0, tops[0], tops[1]); }
  };
  face(D, C, [R2, R1]); face(Bc, A, [R1, R2]); face(C, Bc, [R2]); face(A, D, [R1]);
  if (swap) for (let i = 0; i < P.length; i += 3) { const x = P[i], z = P[i + 2]; P[i] = z; P[i + 2] = -x; }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2));
  g.computeVertexNormals();
  g.userData = { hr, rl, swap, L, S };
  return g;
}

/* ---------- facade atlas: windows, garage door, front door, slider ---------- */
function facadeTex() {
  return ctex('facade', 1024, 512, (x, w, h) => {
    const glass = (x0, y0, ww, hh) => {
      const gr = x.createLinearGradient(x0, y0, x0 + ww * 0.6, y0 + hh);
      gr.addColorStop(0, '#5d7486'); gr.addColorStop(0.45, '#22303b'); gr.addColorStop(0.5, '#3b5062'); gr.addColorStop(1, '#141b22');
      x.fillStyle = gr; x.fillRect(x0, y0, ww, hh);
      x.fillStyle = 'rgba(255,255,255,0.10)'; x.beginPath(); x.moveTo(x0, y0 + hh * 0.7); x.lineTo(x0 + ww * 0.5, y0); x.lineTo(x0 + ww * 0.7, y0); x.lineTo(x0, y0 + hh); x.fill();
    };
    // window A (slider, 2 panes side by side) at [0,256) x [0,256)
    x.fillStyle = '#e9e4d8'; x.fillRect(0, 0, 256, 256);
    glass(14, 14, 110, 228); glass(132, 14, 110, 228);
    x.fillStyle = '#d8d2c4'; x.fillRect(122, 10, 12, 236);
    // window B (single hung with grid) at [256,512)
    x.fillStyle = '#e9e4d8'; x.fillRect(256, 0, 256, 256);
    glass(270, 14, 228, 106); glass(270, 136, 228, 106);
    x.fillStyle = '#e2dccf'; x.fillRect(262, 122, 244, 12);
    for (let k = 1; k < 3; k++) { x.fillRect(270 + k * 76 - 3, 14, 6, 228); }
    x.fillRect(270, 64, 228, 5); x.fillRect(270, 186, 228, 5);
    // window C (big fixed + transom) at [512,768)
    x.fillStyle = '#e9e4d8'; x.fillRect(512, 0, 256, 256);
    glass(526, 14, 228, 60); glass(526, 86, 228, 156);
    // window D (dark bronze frame, two panes) at [768,1024)
    x.fillStyle = '#3d3630'; x.fillRect(768, 0, 256, 256);
    glass(780, 12, 112, 232); glass(900, 12, 112, 232);
    // garage door (raised panels) at [0,512) x [256,512)
    x.fillStyle = '#c4bdaf'; x.fillRect(0, 256, 512, 256);
    for (let r = 0; r < 4; r++) {
      x.fillStyle = 'rgba(0,0,0,0.34)'; x.fillRect(0, 256 + r * 64, 512, 4);
      x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(0, 256 + r * 64 + 4, 512, 2);
      for (let k = 0; k < 8; k++) {
        const px = 10 + k * 62, py = 256 + r * 64 + 12;
        x.fillStyle = 'rgba(0,0,0,0.13)'; x.fillRect(px, py, 54, 42);
        x.fillStyle = 'rgba(255,255,255,0.45)'; x.fillRect(px, py, 54, 3); x.fillRect(px, py, 3, 42);
        x.fillStyle = 'rgba(0,0,0,0.26)'; x.fillRect(px, py + 39, 54, 3); x.fillRect(px + 51, py, 3, 42);
      }
    }
    // front door at [512,640) x [256,512)
    x.fillStyle = '#5a3a26'; x.fillRect(512, 256, 128, 256);
    x.fillStyle = 'rgba(0,0,0,0.25)'; [[526, 272, 44, 90], [582, 272, 44, 90], [526, 378, 44, 120], [582, 378, 44, 120]].forEach(r => x.fillRect(...r));
    x.fillStyle = '#c9a85a'; x.fillRect(616, 380, 8, 18);
    // sliding glass door at [640,1024) x [256,512)
    x.fillStyle = '#e9e4d8'; x.fillRect(640, 256, 384, 256);
    glass(652, 268, 176, 236); glass(836, 268, 176, 236);
    x.fillStyle = '#d8d2c4'; x.fillRect(826, 262, 12, 246);
  });
}
const FAC = { winA: [0, 0.5, 0.25, 1], winB: [0.25, 0.5, 0.5, 1], winC: [0.5, 0.5, 0.75, 1], winD: [0.75, 0.5, 1, 1], garage: [0, 0, 0.5, 0.5], door: [0.5, 0, 0.625, 0.5], slider: [0.625, 0, 1, 0.5] };
const facMat = () => { const m = new T.MeshStandardMaterial({ map: facadeTex(), roughness: 0.45, metalness: 0.15 }); m.color = kc('#ffffff', 0.78); m.userData.env = true; m.envMapIntensity = 0.7; return m; };
function facade(f, kind, w, h, lx, y, lz, ry) {   // a flat facade piece (window, door) on a wall
  const r = FAC[kind];
  put('facade', facMat, quad(w, h, r[0], r[1], r[2], r[3]), f.m(lx, y, lz, ry));
}

/* ---------- house / townhome / clubhouse ---------- */
const TONES = ['#ebe6dc', '#e6dfd2', '#eee9e1', '#e2dacc', '#f0ebe2', '#e8e1d5', '#ded5c6', '#eae4da'];
// roof colours multiply the tile texture; the grey ones use a grey tile (rooftile_g)
const ROOFS = { terra: '#f2e2d6', rose: '#d6bcbc', brown: '#aa968c', clay: '#f0cdb6', red: '#c88e7e', grey: '#d6d0ca', slate: '#a9a29b', dkbrown: '#bca494' };
const GREY = {};
const ROOF_ONE = '#ddeeff';   // every roof in Willow Run: the same terracotta tile (Joe, 2026-12-17)
const roofCol = () => kc(ROOF_ONE, 0.84);
const stuccoMat = () => texMat('stucco', 2, '#ffffff', { vc: true, ns: 1.3 });
const roofMat = () => texMat('rooftile', 2, '#ffffff', { vc: true, rough: 0.75, ns: 1.4 });
const trimMat = () => pm(kc('#e7e0d0', 0.6), 0.8);
const capMat = () => texMat('rooftile', [0.5, 2], '#ffffff', { vc: true, rough: 0.75 });
const roofMatG = () => texMat('rooftile_g', 2, '#ffffff', { vc: true, rough: 0.8, ns: 1.4 });
const capMatG = () => texMat('rooftile_g', [0.5, 2], '#ffffff', { vc: true, rough: 0.8 });
const brickMat = () => texMat('brick', 0.9, kc('#ffffff', 0.7), { ns: 1.2 });
const railTex = () => ctex('rail', 64, 64, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = '#ffffff'; x.fillRect(26, 0, 12, h); x.fillRect(0, 0, w, 7); x.fillRect(0, h - 7, w, 7); });
const railMat = () => { const t = railTex().clone(); t.needsUpdate = true; t.repeat.set(1 / 0.13, 1); const m = new T.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.6, color: kc('#ffffff', 0.72) }); return m; };
// gable roof with the ridge along x over an L x S footprint (base y = 0); UVs in metres
function gableRoof(L, S, pitch) {
  const hr = S / 2 * Math.tan(pitch * D2R), sl = S / 2 / Math.cos(pitch * D2R), P = [], U = [];
  const q = (a, b, c, d2) => { [a, b, c, a, c, d2].forEach(v => P.push(...v)); U.push(0, 0, L, 0, L, sl, 0, 0, L, sl, 0, sl); };
  q([-L / 2, 0, S / 2], [L / 2, 0, S / 2], [L / 2, hr, 0], [-L / 2, hr, 0]);
  q([L / 2, 0, -S / 2], [-L / 2, 0, -S / 2], [-L / 2, hr, 0], [L / 2, hr, 0]);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2));
  g.computeVertexNormals(); g.userData = { hr, L, S };
  return g;
}
// the triangle of wall under a gable end: base S at y = 0, apex hr above, facing +x
function gableTri(S, hr, e = 0) {
  const g = new T.BufferGeometry(), v = [[S / 2, 0], [-S / 2, 0], [-S / 2, e], [0, hr], [S / 2, e]], P = [], U = [];
  [[0, 1, 2], [0, 2, 3], [0, 3, 4]].forEach(t => t.forEach(i => { P.push(0, v[i][1], v[i][0]); U.push(v[i][0], v[i][1]); }));
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2));
  g.computeVertexNormals(); return g;
}
// the underside and edges of a roof from gableRoof(): a soffit t below the tiles and a fascia board round every open
// edge (eaves and rakes), so a roof never looks paper-thin or vanishes when it is seen from below or edge-on
function roofShell(geo, t = 0.16) {
  const p = geo.attributes.position.array, P = [], edges = new Map(), K3 = v => v.map(c => Math.round(c * 1000)).join(',');
  const V = i => [p[i], p[i + 1], p[i + 2]], dn = v => [v[0], v[1] - t, v[2]];
  for (let k = 0; k < p.length; k += 9) {
    const a = V(k), b = V(k + 3), c = V(k + 6);
    P.push(...dn(a), ...dn(c), ...dn(b));
    [[a, b], [b, c], [c, a]].forEach(([u, v]) => { const ku = K3(u), kv = K3(v), id = ku < kv ? ku + '|' + kv : kv + '|' + ku, e = edges.get(id); if (e) e.n++; else edges.set(id, { u, v, n: 1 }); });
  }
  edges.forEach(({ u, v, n }) => { if (n === 1) { const u2 = dn(u), v2 = dn(v); P.push(...v, ...u, ...u2, ...v, ...u2, ...v2); } });
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
  return g;
}
function houseGeo(d, colf) {
  const f = frame(d.x, d.z, d.a || 0), w = d.w, dp = d.d, h = d.h || 5.6, two = h > 4.6;
  const tone = kc(d.tone || pick(TONES), 0.6), grey = false, roofC = roofCol();
  const rk = grey ? 'roofg' : 'roof', rm = grey ? roofMatG : roofMat, ck = grey ? 'capg' : 'cap', cm = grey ? capMatG : capMat;
  if (d.brick) {      // brick walls with a white stucco band under the eaves
    const bh = h - 0.55;
    put('brick', brickMat, box(w, bh, dp), f.m(0, bh / 2, 0));
    put('stucco', stuccoMat, box(w + 0.04, h - bh, dp + 0.04), f.m(0, bh + (h - bh) / 2, 0), tone);
  } else {
    put('stucco', stuccoMat, box(w, h, dp), f.m(0, h / 2, 0), tone);
    put('stucco', stuccoMat, box(w + 0.08, 0.32, dp + 0.08), f.m(0, 0.16, 0), tone.clone().multiplyScalar(0.78));
    if (two && !d.noBand) put('stucco', stuccoMat, box(w + 0.1, 0.22, dp + 0.1), f.m(0, 3.05, 0), tone.clone().multiplyScalar(0.92));
  }
  // roof with fascia and caps: hip by default, or a gable (ridge along the longer side unless d.ridge says)
  const oh = d.oh != null ? d.oh : 0.5, rw = w + 2 * oh, rd = dp + 2 * oh, pitch = d.pitch || 22;
  let ud, topH;
  if (d.gable) {
    const alongX = d.ridge ? d.ridge === 'x' : w >= dp, L = alongX ? rw : rd, S = alongX ? rd : rw;
    const roof = gableRoof(L, S, pitch); if (!alongX) roof.rotateY(Math.PI / 2);
    put(rk, rm, roof, f.m(0, h + 0.05, 0), roofC); put('trim', trimMat, roofShell(roof), f.m(0, h + 0.05, 0));
    const Sw = alongX ? dp : w, tp = Math.tan(pitch * D2R), hrw = Sw / 2 * tp + 0.05 + oh * tp;
    [1, -1].forEach(sg => {
      const tri = gableTri(Sw, hrw, 0.05 + oh * tp); if (sg < 0) tri.rotateY(Math.PI);
      if (!alongX) tri.rotateY(-Math.PI / 2);
      const lx = alongX ? sg * w / 2 : 0, lz = alongX ? 0 : sg * dp / 2;
      put('stucco', stuccoMat, tri, f.m(lx, h, lz), tone);
    });
    put('trim', trimMat, box(alongX ? rw : rw, 0.2, alongX ? rd : rd), f.m(0, h - 0.02, 0));
    const hr = roof.userData.hr, y = h + 0.1 + hr, a0 = alongX ? f.at(-L / 2, 0) : f.at(0, -L / 2), a1 = alongX ? f.at(L / 2, 0) : f.at(0, L / 2);
    put(ck, cm, cyl(5), between(new V3(a0[0], y, a0[1]), new V3(a1[0], y, a1[1]), 0.11), roofC.clone().multiplyScalar(0.9));
    ud = { hr, rl: L / 2, swap: !alongX, L, S }; topH = h + hr;
  } else {
    const roof = hipRoof(rw, rd, pitch); ud = roof.userData;
    put(rk, rm, roof, f.m(0, h + 0.05, 0), roofC);
    put('trim', trimMat, box(rw, 0.2, rd), f.m(0, h - 0.02, 0));
    const capC = roofC.clone().multiplyScalar(0.9), y0 = h + 0.1;
    const P = (lx, y, lz) => { const p = ud.swap ? [lz, y, -lx] : [lx, y, lz]; const q = f.at(p[0], p[2]); return new V3(q[0], y, q[1]); };
    const r1 = P(-ud.rl, y0 + ud.hr, 0), r2 = P(ud.rl, y0 + ud.hr, 0);
    [[P(-ud.L / 2, y0, -ud.S / 2), r1], [P(-ud.L / 2, y0, ud.S / 2), r1], [P(ud.L / 2, y0, -ud.S / 2), r2], [P(ud.L / 2, y0, ud.S / 2), r2], [r1, r2]].forEach(([a, b]) => {
      if (a.distanceTo(b) > 0.2) put(ck, cm, cyl(5), between(a, b, 0.11), capC);
    });
    topH = h + ud.hr;
  }
  if (d.chimney) { const cx = rr(-w / 4, w / 4), cz = rr(-dp / 5, dp / 5); put('stucco', stuccoMat, box(0.9, 1.6 + ud.hr * 0.3, 0.9), f.m(cx, h + ud.hr * 0.8, cz), tone); put('trim', trimMat, box(1.05, 0.12, 1.05), f.m(cx, h + ud.hr * 0.8 + 0.85 + ud.hr * 0.15, cz)); }
  // air conditioners on the roof slope
  if (d.ac) for (let k = 0; k < d.ac; k++) {
    const S2 = ud.S / 2, off = Math.min(1.4, S2 * 0.45), along = rr(-ud.rl * 0.8, ud.rl * 0.8), ys = h + 0.05 + (S2 - off) * Math.tan(pitch * D2R);
    const lp = ud.swap ? [off, -along] : [along, off];
    put('acunit', () => pm(kc('#bfc2c0', 0.7), 0.6, 0.3), box(0.95, 0.75, 0.95), f.m(lp[0], ys + 0.3, lp[1]));
  }
  // windows and doors on each wall: [side, wall length, position(t), ry]
  const front = d.front || 'z+', gw = d.garage === false ? 0 : (d.gw || 5.0);
  const sides = [['z+', w, t => [t, dp / 2 + 0.025], 0], ['z-', w, t => [-t, -dp / 2 - 0.025], Math.PI], ['x+', dp, t => [w / 2 + 0.025, -t], Math.PI / 2], ['x-', dp, t => [-w / 2 - 0.025, t], -Math.PI / 2]];
  const wk = d.win || pick(['winA', 'winB', 'winB', 'winD']);
  for (const [side, len, pos, ry] of sides) {
    const n = Math.max(1, Math.floor((len - 1.2) / (d.big ? 3.4 : 2.7)));
    const isFront = side === front;
    const gx = isFront && gw ? (d.gx != null ? d.gx : len / 2 - gw / 2 - 0.9) : 0;
    if (isFront && gw) {
      const p = pos(gx); facade(f, 'garage', gw, 2.25, p[0], 1.125, p[1], ry);
      const p2 = pos(gx); put('trim', trimMat, box(gw + 0.3, 0.18, 0.12), f.m(p2[0], 2.32, p2[1], ry));
      const pd = pos(gx - gw / 2 - 1.1); facade(f, 'door', 0.95, 2.1, pd[0], 1.05, pd[1], ry);
    }
    const floors = d.tall ? [0.6] : two ? [1.0, 3.75] : [1.0];
    floors.forEach((sill, fi) => {
      for (let i = 0; i < n; i++) {
        const t = -len / 2 + 0.6 + (i + 0.5) * ((len - 1.2) / n);
        if (fi === 0 && isFront && gw && Math.abs(t - gx) < gw / 2 + 1.7) continue;
        if (rnd() < (d.skip != null ? d.skip : 0.22)) continue;
        const big = d.big || (fi === 0 && rnd() < 0.15 && !isFront);
        if (fi === 0 && !isFront && rnd() < 0.12 && !d.big) { const p = pos(t); facade(f, 'slider', 2.3, 2.1, p[0], 1.05, p[1], ry); continue; }
        const ww = big ? 2.2 : 1.25, wh = d.tall ? h - 1.6 : big ? 1.6 : 1.3, p = pos(t);
        facade(f, big ? 'winC' : wk, ww, wh, p[0], sill + wh / 2, p[1], ry);
        put('trim', trimMat, box(ww + 0.28, 0.08, 0.14), f.m(p[0], sill - 0.04, p[1], ry));
      }
    });
  }
  // foundation shrubs
  if (d.shrubs !== false) for (let k = 0, n = Math.round((w + dp) / 7); k < n; k++) {
    const [, len, pos, ry] = pick(sides), p = pos(rr(-len / 2 + 0.8, len / 2 - 0.8));
    const q = f.at(p[0] + Math.sin(ry) * 0.6, p[1] + Math.cos(ry) * 0.6);
    shrub(q[0], q[1], rr(0.5, 0.9));
  }
  // upper-floor balconies with white railings and posts down to the patio
  if (d.balc && two) d.balc.forEach(side => {
    const sd = sides.find(q => q[0] === side); if (!sd) return;
    const [, len, pos, ry] = sd, n = Math.max(1, Math.floor(len / 7.5)), bd = 1.35, nx = Math.sin(ry), nz = Math.cos(ry);
    for (let i = 0; i < n; i++) {
      const t = -len / 2 + (i + 0.5) * len / n, p = pos(t), bw = Math.min(3.6, len / n - 1.2), y = 2.85;
      const c = [p[0] + nx * bd / 2, p[1] + nz * bd / 2], o = [p[0] + nx * bd, p[1] + nz * bd];
      put('stucco', stuccoMat, box(bw, 0.18, bd), f.m(c[0], y, c[1], ry), tone);
      put('rail', railMat, quad(bw, 1.0), f.m(o[0], y + 0.6, o[1], ry));
      [-1, 1].forEach(sg => {
        const e = [c[0] + Math.cos(ry) * sg * bw / 2, c[1] - Math.sin(ry) * sg * bw / 2];
        put('rail', railMat, quad(bd, 1.0), f.m(e[0], y + 0.6, e[1], ry + Math.PI / 2));
        const q = [o[0] + Math.cos(ry) * sg * (bw / 2 - 0.1), o[1] - Math.sin(ry) * sg * (bw / 2 - 0.1)];
        put('trim', trimMat, box(0.14, y, 0.14), f.m(q[0], y / 2, q[1], ry));
        if (colf) f.col(colf, q[0], q[1], 0.18, 0.18, y);
      });
      put('trim', trimMat, box(bw + 0.1, 0.07, 0.09), f.m(o[0], y + 1.1, o[1], ry));
      if (colf) { const wc = f.at(c[0], c[1]); colf({ x: wc[0], z: wc[1], y: y - 0.09, w: bw, d: bd, h: 0.18, a: (d.a || 0) - ry / D2R }); }
    }
  });
  if (colf && !d.noCol) colf({ x: d.x, z: d.z, w, d: dp, h: topH + 0.3, a: d.a || 0 });
  return f;
}
W.kinds.house = (d, g, anim, col) => { houseGeo(d, col); return true; };
// ridge and hip caps of a hip roof made by hipRoof(), centred at local (cx, cz) of frame f
function hipCaps(f, u, cx, y0, cz, capC) {
  const Pt = (lx, y, lz) => { const p = u.swap ? [lz, -lx] : [lx, lz]; const q = f.at(cx + p[0], cz + p[1]); return new V3(q[0], y, q[1]); };
  const r1 = Pt(-u.rl, y0 + u.hr, 0), r2 = Pt(u.rl, y0 + u.hr, 0);
  [[Pt(-u.L / 2, y0, -u.S / 2), r1], [Pt(-u.L / 2, y0, u.S / 2), r1], [Pt(u.L / 2, y0, -u.S / 2), r2], [Pt(u.L / 2, y0, u.S / 2), r2], [r1, r2]].forEach(([a, b]) => {
    if (a.distanceTo(b) > 0.2) put('cap', capMat, cyl(5), between(a, b, 0.11), capC);
  });
}
/* ---------- one-storey duplexes (Willow Run, from the listing photos): units side by side under one hip roof,
   garages, doors and drives on the street side (+z); on the back (-z) each unit has a covered patio under its own
   hip wing, with square posts, a low stucco wall and an open iron side gate at each end of the building.
   { x, z, a, n, uw (unit width), ud (depth), h, pd (patio depth), patio, garage, drive, front, back, tone } ---------- */
const gateM = () => { const m = picketMat(); m.userData.noShadow = true; return m; };
const ventMat = () => pm(kc('#a39a8b', 0.62), 0.9);
const lampBronze = () => pm(kc('#3a2f26', 0.8), 0.5, 0.4);
W.kinds.units = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), n = d.n || 2, uw = d.uw || 9.6, ud = d.ud || 13, h = d.h || 2.8, pitch = d.pitch || 24, oh = 0.55;
  const tp = Math.tan(pitch * D2R), L = n * uw, hasP = d.patio !== false, pd = hasP ? (d.pd || 3.3) : 0, zb = -ud / 2 + pd, bd = ud / 2 - zb, bc = (zb + ud / 2) / 2;
  const tone = kc(d.tone || pick(TONES), 0.6), roofC = roofCol(), capC = roofC.clone().multiplyScalar(0.9), wallC = tone.clone().multiplyScalar(1.02);
  const ux = i => (i - (n - 1) / 2) * uw, V = (lx, y, lz) => { const q = f.at(lx, lz); return new V3(q[0], y, q[1]); };
  const cap = (a, b) => { if (a.distanceTo(b) > 0.2) put('cap', capMat, cyl(5), between(a, b, 0.11), capC); };
  const y0 = h + 0.05;
  // body: stucco walls with a darker base band
  put('stucco', stuccoMat, box(L, h, bd), f.m(0, h / 2, bc), tone);
  put('stucco', stuccoMat, box(L + 0.08, 0.3, bd + 0.08), f.m(0, 0.15, bc), tone.clone().multiplyScalar(0.8));
  // main hip roof over the body
  const RW = L + 2 * oh, RD = bd + 2 * oh, main = hipRoof(RW, RD, pitch), mu = main.userData;
  put('roof', roofMat, main, f.m(0, y0, bc), roofC);
  put('trim', trimMat, box(RW, 0.18, RD), f.m(0, h - 0.02, bc));
  hipCaps(f, mu, 0, y0 + 0.05, bc, capC);
  f.col(col, 0, bc, L, bd, h + mu.hr + 0.3);
  // a white stucco chimney through the back slope, just behind the ridge
  if (d.chimney) { const cx = d.chimney * L / 2, cz = bc - 0.9, ch = mu.hr + 0.95; put('stucco', stuccoMat, box(0.95, ch, 0.95), f.m(cx, y0 + ch / 2, cz), tone); put('trim', trimMat, box(1.1, 0.12, 1.1), f.m(cx, y0 + ch + 0.06, cz)); }
  // air conditioners on the back slope
  for (let i = 0; i < n; i++) { const az = bc - RD / 2 + Math.min(1.7, RD / 2 - 0.6), ay = y0 + (az - (bc - RD / 2)) * tp; put('acunit', () => pm(kc('#bfc2c0', 0.7), 0.6, 0.3), box(1.0, 0.75, 1.0), f.m(ux(i) + rr(-1.5, 1.5), ay + 0.3, az)); }
  // the street side: garage with a gable over it, front door, window, drive and a walk
  const gw = d.gw || (uw < 9 ? 2.9 : 4.9), drive = d.drive != null ? d.drive : 5.5;
  // the front window sits between the door and the party wall: full size where it fits, narrower or left out where it doesn't
  const wo = uw - 2.025 >= gw + 2 ? [uw - 1.4, 1.25] : uw - 2.3 - gw >= 0.75 ? [gw + 2 + (uw - 2.3 - gw) / 2, Math.min(1.25, uw - 2.3 - gw)] : null;
  for (let i = 0; i < n; i++) {
    const side = d.garageSide || (n === 1 ? 1 : (i < n / 2 ? -1 : 1)), zf = ud / 2 + 0.025, dl = Array.isArray(drive) ? drive[i] : drive;   // garageSide: every garage at the same end
    if (d.garage !== false) {
      const gx = ux(i) + side * (uw / 2 - 0.5 - gw / 2), ex = gx - side * (gw / 2 + 0.9), dx = wo ? ux(i) + side * (uw / 2 - wo[0]) : ex;
      facade(f, 'garage', gw, 2.2, gx, 1.1, zf, 0); put('trim', trimMat, box(gw + 0.3, 0.16, 0.12), f.m(gx, 2.28, zf));
      facade(f, 'door', 0.95, 2.1, ex, 1.05, zf, 0);
      if (wo) { facade(f, pick(['winB', 'winA']), wo[1], 1.25, dx, 1.55, zf, 0); put('trim', trimMat, box(wo[1] + 0.25, 0.08, 0.14), f.m(dx, 0.9, zf)); }
      // gable over the garage: ridge runs back into the main roof, a stucco triangle closes the end
      const S = gw + 1.5, lg = S / 2 + oh + 0.8, gr = gableRoof(lg, S, pitch); gr.rotateY(Math.PI / 2);
      put('roof', roofMat, gr, f.m(gx, y0, ud / 2 + oh - lg / 2), roofC); put('trim', trimMat, roofShell(gr), f.m(gx, y0, ud / 2 + oh - lg / 2));
      // the stucco triangle fills the gable right up into the roof; a louvred vent under the peak
      const Sw = gw + 0.5, tri = gableTri(Sw, 0.05 + S / 2 * tp, 0.05 + (S - Sw) / 2 * tp); tri.rotateY(-Math.PI / 2);
      put('stucco', stuccoMat, tri, f.m(gx, h, ud / 2 + 0.01), tone);
      put('vent', ventMat, box(0.56, 0.34, 0.05), f.m(gx, h + S / 2 * tp - 0.6, ud / 2 + 0.03));
      // coach lights either side of the garage door
      [-1, 1].forEach(sg => put('lampb', lampBronze, box(0.15, 0.3, 0.12), f.m(gx + sg * (gw / 2 + 0.3), 1.8, zf + 0.06)));
      const ry = y0 + 0.05 + S / 2 * tp; cap(V(gx, ry, ud / 2 + oh), V(gx, ry, ud / 2 + oh - lg + 0.1));
      if (Array.isArray(dl)) {   // lengths measured at even steps across the drive: its street end follows the curb
        const hw = (gw + 0.7) / 2, sp = [[gx + hw, ud / 2], [gx - hw, ud / 2], ...dl.map((L, k) => [gx - hw + 2 * hw * k / (dl.length - 1), ud / 2 + L])];
        const dg = new T.ShapeGeometry(new T.Shape(sp.map(([a, b]) => new T.Vector2(a, -b)))); dg.rotateX(-Math.PI / 2);
        put('padconcrete', padMat('concrete'), dg, f.m(0, padY.concrete + 0.006, 0));
        put('padwalk', padMat('walk'), flatM(1.2, 1.6), f.m(ex, padY.walk + 0.004, ud / 2 + 0.8));
      } else if (dl > 0) {
        put('padconcrete', padMat('concrete'), flatM(gw + 0.7, dl), f.m(gx, padY.concrete + 0.006, ud / 2 + dl / 2));
        put('padwalk', padMat('walk'), flatM(1.2, 1.6), f.m(ex, padY.walk + 0.004, ud / 2 + 0.8));
      }
    } else if (d.front !== false) {
      facade(f, 'door', 0.95, 2.1, ux(i) - side * 0.6, 1.05, zf, 0);
      [ux(i) + side * 2.4, ux(i) - side * 3.2].forEach(wx => { facade(f, 'winB', 1.25, 1.25, wx, 1.55, zf, 0); put('trim', trimMat, box(1.5, 0.08, 0.14), f.m(wx, 0.9, zf)); });
    }
    if (d.front !== false && d.garage === false) for (let k = 0; k < 2; k++) { const q = f.at(ux(i) + rr(-uw / 2 + 1, uw / 2 - 1), ud / 2 + 0.7); shrub(q[0], q[1], rr(0.45, 0.75)); }
    if (d.front !== false && d.garage !== false && wo) { const q = f.at(ux(i) + side * (uw / 2 - wo[0]), ud / 2 + 0.75); shrub(q[0], q[1], rr(0.5, 0.75)); }
  }
  // windows in both end walls, in the rooms behind the garages
  if (d.ends) [-1, 1].forEach(e => [zb + 1.2, zb + 3.4].forEach(wz => {
    facade(f, 'winB', 1.25, 1.25, e * (L / 2 + 0.025), 1.55, wz, e * Math.PI / 2); put('trim', trimMat, box(0.14, 0.08, 1.5), f.m(e * (L / 2 + 0.025), 0.9, wz));
  }));
  // the back: covered patios (or plain wall with windows)
  if (!hasP) {
    if (d.back !== false) for (let i = 0; i < n; i++) [ux(i) - 2.2, ux(i) + 2.4].forEach(wx => { facade(f, 'winB', 1.25, 1.25, wx, 1.55, zb - 0.025, Math.PI); put('trim', trimMat, box(1.5, 0.08, 0.14), f.m(wx, 0.9, zb - 0.025)); });
    return true;
  }
  const wh = 1.05, wt = 0.2, zo = -ud / 2 + wt / 2, zBack = -ud / 2 - oh;
  for (let i = 0; i < n; i++) {
    const xa = ux(i) - uw / 2, x0 = xa - (i === 0 ? oh : 0), x1 = ux(i) + uw / 2 + (i === n - 1 ? oh : 0), ww = x1 - x0, wx = (x0 + x1) / 2;
    // a wing roof over the patio, its inner end hidden under the main roof: hip, or a gable with a white stucco end (mixed by default)
    put('trim', trimMat, box(ww, 0.18, zb - zBack), f.m(wx, h - 0.02, (zb + zBack) / 2));
    const hw = ww / 2 * tp, ym = y0 + 0.05;
    if (d.wing === 'gable' || (d.wing !== 'hip' && i % 2 === 1)) {
      const zF = zb - oh + ww / 2 + 0.4, gr = gableRoof(zF - zBack, ww, pitch); gr.rotateY(Math.PI / 2);
      put('roof', roofMat, gr, f.m(wx, y0, (zBack + zF) / 2), roofC); put('trim', trimMat, roofShell(gr), f.m(wx, y0, (zBack + zF) / 2));
      const Sw = ww - 0.3, tri = gableTri(Sw, Sw / 2 * tp + 0.02, 0.04); tri.rotateY(Math.PI / 2);
      put('stucco', stuccoMat, tri, f.m(wx, h + 0.07, -ud / 2 + 0.02), tone);
      cap(V(wx, ym + hw, zBack), V(wx, ym + hw, zF - 0.4));
    } else {
      const zFront = zb - oh + ww + 0.2, wing = hipRoof(ww, zFront - zBack, pitch), rb = zBack + ww / 2;
      put('roof', roofMat, wing, f.m(wx, y0, (zBack + zFront) / 2), roofC);
      cap(V(x0, ym, zBack), V(wx, ym + hw, rb)); cap(V(x1, ym, zBack), V(wx, ym + hw, rb)); cap(V(wx, ym + hw, rb), V(wx, ym + hw, zb - oh + ww / 2 - 0.1));
    }
    // patio floor, slider and window on the back wall
    put('padconcrete', padMat('concrete'), flatM(uw - 0.1, pd - 0.1), f.m(ux(i), padY.concrete + 0.004, (-ud / 2 + zb) / 2));
    facade(f, 'slider', 2.3, 2.1, ux(i) - 1.2, 1.05, zb - 0.025, Math.PI); facade(f, 'winC', 1.9, 1.5, ux(i) + 2.4, 1.55, zb - 0.025, Math.PI);
    // square posts along the back edge and the low wall between them (a walk-out patio has no wall, and fewer posts)
    const np = Math.max(2, Math.round(uw / (d.open ? 4.2 : 3.1)) + 1);
    for (let k = 0; k < np; k++) { const px = xa + 0.12 + k * (uw - 0.24) / (np - 1); put('trim', trimMat, box(0.22, h, 0.22), f.m(px, h / 2, -ud / 2 + 0.11)); f.col(col, px, -ud / 2 + 0.11, 0.24, 0.24, h); }
    if (d.open) continue;
    put('stucco', stuccoMat, box(uw, wh, wt), f.m(ux(i), wh / 2, zo), wallC);
    put('trim', trimMat, box(uw + 0.04, 0.07, wt + 0.08), f.m(ux(i), wh + 0.035, zo));
    f.col(col, ux(i), zo, uw, wt, wh);
  }
  if (d.open) return true;
  // privacy walls between the patios
  const za = -ud / 2 + wt, sd = zb - za, sz = (za + zb) / 2;
  for (let k = 1; k < n; k++) { const x = ux(k) - uw / 2; put('stucco', stuccoMat, box(wt, 1.7, sd), f.m(x, 0.85, sz), wallC); put('trim', trimMat, box(wt + 0.08, 0.07, sd), f.m(x, 1.735, sz)); f.col(col, x, sz, wt, sd, 1.7); }
  // the two end walls, each with an open gate next to the house
  [-1, 1].forEach(sg => {
    const x = sg * (L / 2 - wt / 2), gz1 = zb - 0.12, gz0 = gz1 - 1.1, segL = gz0 - 0.12 - za;
    if (segL > 0.1) { put('stucco', stuccoMat, box(wt, wh, segL), f.m(x, wh / 2, za + segL / 2), wallC); put('trim', trimMat, box(wt + 0.08, 0.07, segL), f.m(x, wh + 0.035, za + segL / 2)); f.col(col, x, za + segL / 2, wt, segL, wh); }
    put('trim', trimMat, box(0.24, wh + 0.2, 0.24), f.m(x, (wh + 0.2) / 2, gz0 - 0.12)); f.col(col, x, gz0 - 0.12, 0.24, 0.24, wh + 0.2);
    // the leaf swings out, hinged on the house side
    const lf = f.sub(x, zb - 0.04, sg > 0 ? -18 : -162), q = quadM(1.12, 0.95), uv = q.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / 0.95);
    put('picket', gateM, q, lf.m(0.6, 0.6, 0, Math.PI / 2 * 0));
    put('iron', blackMetal, box(1.14, 0.05, 0.05), lf.m(0.6, 1.08, 0)); put('iron', blackMetal, box(1.14, 0.05, 0.05), lf.m(0.6, 0.05, 0));
    put('iron', blackMetal, box(0.05, 1.08, 0.05), lf.m(0.04, 0.56, 0)); put('iron', blackMetal, box(0.05, 1.08, 0.05), lf.m(1.16, 0.56, 0));
  });
  return true;
};
// a row of townhome units along a line: { x, z, a, n, step, w, d, h, front, roof }
W.kinds.row = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0);
  for (let i = 0; i < d.n; i++) {
    const p = f.at(i * d.step + (d.jit ? rr(-d.jit, d.jit) : 0), d.off ? (i % 2 ? d.off : -d.off) : 0);
    houseGeo({ x: p[0], z: p[1], a: d.a || 0, w: d.w, d: d.d, h: d.h, front: d.front, roof: d.roof || pick(['terra', 'terra', 'rose', 'clay']), tone: d.tone, garage: d.garage, chimney: rnd() < 0.3, noCol: d.noCol }, col);
  }
  return true;
};
// porch with columns and its own little hip roof (clubhouse entry)
W.kinds.porch = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), h = d.h || 3.2;
  [[-d.w / 2 + 0.3, d.d / 2 - 0.3], [d.w / 2 - 0.3, d.d / 2 - 0.3], [-d.w / 2 + 0.3, -d.d / 2 + 0.3], [d.w / 2 - 0.3, -d.d / 2 + 0.3]].forEach(([lx, lz]) => {
    put('trim', trimMat, cyl(10), f.m(lx, h / 2, lz, 0, 0, 0, 0.17, h, 0.17));
    put('trim', trimMat, box(0.42, 0.25, 0.42), f.m(lx, 0.12, lz));
    f.col(col, lx, lz, 0.36, 0.36, h);
  });
  put('trim', trimMat, box(d.w + 0.4, 0.3, d.d + 0.4), f.m(0, h + 0.1, 0));
  put('roof', roofMat, hipRoof(d.w + 0.9, d.d + 0.9, 24), f.m(0, h + 0.25, 0), roofCol());
  put('porchfloor', () => texMat('concrete', 2, kc('#c9bfae', 0.6), { layer: 3 }), flatM(d.w, d.d), f.m(0, 0.03, 0));
  return true;
};
// small outbuilding with a flat roof and parapet (pool equipment, restroom)
W.kinds.shed = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), h = d.h || 3, tone = kc(d.tone || TONES[0], 0.6);
  put('stucco', stuccoMat, box(d.w, h, d.d), f.m(0, h / 2, 0), tone);
  put('trim', trimMat, box(d.w + 0.15, 0.2, d.d + 0.15), f.m(0, h + 0.1, 0));
  facade(f, 'door', 0.95, 2.1, 0, 1.05, d.d / 2 + 0.025, 0);
  f.col(col, 0, 0, d.w, d.d, h + 0.2);
  return true;
};

/* ---------- block walls (perimeter, trash enclosure) ---------- */
const cmuMat = () => texMat('cmu', 1.6, kc('#d7c6a8', 0.95), { ns: 1.4 });
function cmuWall(x, z, w, d, h, a, y = 0) {
  const f = frame(x, z, a);
  put('cmu', cmuMat, box(w, h, d), f.m(0, y + h / 2, 0));
  put('cmucap', () => pm(kc('#cbb998', 0.8), 0.9), box(w + 0.06, 0.08, d + 0.12), f.m(0, y + h + 0.04, 0));
}
W.propKinds.cmu = b => { cmuWall(b.x, b.z, b.w, b.d, b.h, b.a || 0, b.y || 0); return true; };
W.kinds.wall = (d, g, anim, col) => {
  const h = d.h || 1.9, t = d.t2 || 0.22;
  if (d.pts) {
    for (let i = 0; i + 1 < d.pts.length; i++) {
      const [x0, z0] = d.pts[i], [x1, z1] = d.pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0) / D2R;
      cmuWall((x0 + x1) / 2, (z0 + z1) / 2, L + t, t, h, a); col({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: L + t, d: t, h, a });
    }
  } else { cmuWall(d.x, d.z, d.w, d.d || t, h, d.a || 0); col({ x: d.x, z: d.z, w: d.w, d: d.d || t, h, a: d.a || 0 }); }
  return true;
};
W.kinds.enclosure = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), w = d.w || 3.6, dp = d.d || 3, h = 1.8, t = 0.2;
  [[0, -dp / 2, w, t], [-w / 2, 0, t, dp], [w / 2, 0, t, dp]].forEach(([lx, lz, ww, dd]) => { const p = f.at(lx, lz); cmuWall(p[0], p[1], ww, dd, h, d.a || 0); f.col(col, lx, lz, ww, dd, h); });
  // steel gates on the open side
  const steel = () => pm(kc('#4a4f55', 0.8), 0.5, 0.5);
  put('steel', steel, box(w - 0.3, 1.6, 0.06), f.m(0, 0.9, dp / 2));
  [-1, 1].forEach(sg => put('steel', steel, box(0.07, 1.8, 0.09), f.m(sg * (w / 2 - 0.16), 0.9, dp / 2)));   // the gate posts it hangs from
  f.col(col, 0, dp / 2, w, 0.1, 1.7);
  // dumpster inside, on four casters
  put('dumpster', () => pm(kc('#2f5d3c', 0.8), 0.6, 0.3), box(1.9, 1.2, 1.2), f.m(0, 0.75, -0.2));
  [[-0.8, -0.65], [0.8, -0.65], [-0.8, 0.25], [0.8, 0.25]].forEach(([lx, lz]) => put('iron', blackMetal, cyl(8), f.m(lx, 0.08, lz, 0, 0, 0, 0.07, 0.16, 0.07)));
  return true;
};

/* ---------- ground: pads, discs, polygons and paths ---------- */
const PAD = {
  asphalt: () => texMat('asphalt', 4, kc('#ffffff', 0.85), { layer: 1, rough: 0.92 }),
  concrete: () => texMat('concrete', 2, kc('#d8d2c6', 0.62), { layer: 2 }),
  walk: () => texMat('concrete', 2, kc('#cfc8ba', 0.6), { layer: 3 }),
  deck: () => texMat('deck', 2, kc('#e8d8c0', 0.56), { layer: 4 }),
  mulch: () => texMat('mulch', 1.5, kc('#ffffff', 1.25), { layer: 2 }),
  dirt: () => texMat('dirt', 6, kc('#b8a185', 0.7), { layer: 1 }),
  lawn: () => texMat('grass', 5, kc('#9aa56b', 1.1), { layer: 1 }),
};
const padMat = k => PAD[k] || PAD.concrete;
const padY = { asphalt: 0.012, dirt: 0.008, lawn: 0.01, concrete: 0.02, walk: 0.026, mulch: 0.022, deck: 0.03 };
W.kinds.pad = d => {
  const k = d.k || 'concrete', y = padY[k] || 0.02;
  if (d.r) { const g = new T.CircleGeometry(d.r, 40); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), -p.getZ(i)); put('pad' + k, padMat(k), g, M(d.x, y, d.z)); return true; }
  if (d.pts) {
    const sh = new T.Shape(d.pts.map(([x, z]) => new T.Vector2(x, -z))), g = new T.ShapeGeometry(sh);
    g.rotateX(-Math.PI / 2); put('pad' + k, padMat(k), g, M(0, y, 0)); return true;
  }
  put('pad' + k, padMat(k), flatM(d.w, d.d), frame(d.x, d.z, d.a || 0).m(0, y, 0));
  return true;
};
// a path: a strip of width w through pts with round joints
W.kinds.path = d => {
  const k = d.k || 'walk', y = padY[k] || 0.026, w = d.w || 1.8, mk = padMat(k);
  for (let i = 0; i + 1 < d.pts.length; i++) {
    const [x0, z0] = d.pts[i], [x1, z1] = d.pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0) / D2R;
    put('pad' + k, mk, flatM(L, w), frame((x0 + x1) / 2, (z0 + z1) / 2, a).m(0, y, 0));
  }
  for (let i = 1; i + 1 < d.pts.length; i++) {
    const g = new T.CircleGeometry(w / 2, 14); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv, p = g.attributes.position; for (let j = 0; j < uv.count; j++) uv.setXY(j, p.getX(j), -p.getZ(j));
    put('pad' + k, mk, g, M(d.pts[i][0], y + 0.001, d.pts[i][1]));
  }
  return true;
};
// painted lines (parking stalls): { x, z, a, n, sw (stall width), sl (stall length) }
const paintMat = () => pm(kc('#f2f0ea', 0.95), 0.6, 0, { layer: 5, noShadow: true });
W.kinds.stalls = d => {
  const f = frame(d.x, d.z, d.a || 0), sw = d.sw || 2.75, sl = d.sl || 5.4;
  for (let i = 0; i <= d.n; i++) put('paint', paintMat, flatM(0.12, sl), f.m((i - d.n / 2) * sw, 0.034, 0));
  return true;
};
W.kinds.curb = (d, g, anim, col) => {   // low concrete curb along pts
  for (let i = 0; i + 1 < d.pts.length; i++) {
    const [x0, z0] = d.pts[i], [x1, z1] = d.pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0) / D2R;
    put('curb', () => texMat('concrete', 2, kc('#d9d3c7', 0.6)), box(L, 0.15, 0.16), frame((x0 + x1) / 2, (z0 + z1) / 2, a).m(0, 0.075, 0));
  }
  return true;
};

/* ---------- tennis court ---------- */
function courtTex() {
  return ctex('court', 1024, 512, (x, w, h) => {
    const sx = w / 36.6, sz = h / 18.3;
    x.fillStyle = '#7a3236'; x.fillRect(0, 0, w, h);                         // maroon surround
    const cw = 23.77 * sx, ch = 10.97 * sz, cx = (w - cw) / 2, cy = (h - ch) / 2;
    x.fillStyle = '#3f7d56'; x.fillRect(cx - 1.2 * sx, cy - 1.0 * sz, cw + 2.4 * sx, ch + 2 * sz);   // green court
    x.strokeStyle = '#f4f4ef'; x.lineWidth = 0.05 * sx * 1.2;
    x.strokeRect(cx, cy, cw, ch);                                             // doubles
    const si = (10.97 - 8.23) / 2 * sz; x.beginPath();
    x.moveTo(cx, cy + si); x.lineTo(cx + cw, cy + si); x.moveTo(cx, cy + ch - si); x.lineTo(cx + cw, cy + ch - si);  // singles
    const sv = 6.40 * sx; x.moveTo(w / 2 - sv, cy + si); x.lineTo(w / 2 - sv, cy + ch - si); x.moveTo(w / 2 + sv, cy + si); x.lineTo(w / 2 + sv, cy + ch - si);  // service lines
    x.moveTo(w / 2 - sv, h / 2); x.lineTo(w / 2 + sv, h / 2);                // centre service line
    x.moveTo(cx, h / 2); x.lineTo(cx + 0.3 * sx, h / 2); x.moveTo(cx + cw, h / 2); x.lineTo(cx + cw - 0.3 * sx, h / 2);
    x.stroke();
    // wear and dirt
    for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.05})`; x.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 6, 2 + Math.random() * 6); }
  }, { wrap: false });
}
function chainTex() {
  return ctex('chain', 64, 64, (x, w, h) => {
    x.clearRect(0, 0, w, h); x.strokeStyle = 'rgba(150,156,160,1)'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w / 2, 0); x.lineTo(w, h / 2); x.lineTo(w / 2, h); x.closePath(); x.stroke();
  });
}
function netTex() {
  return ctex('net', 64, 64, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = 'rgba(25,25,25,1)'; x.lineWidth = 3; for (let k = 0; k <= 64; k += 16) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k, h); x.moveTo(0, k); x.lineTo(w, k); x.stroke(); } });
}
const chainMat = () => { const t = chainTex().clone(); t.needsUpdate = true; t.repeat.set(1 / 0.07, 1 / 0.07); const m = new T.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, side: T.DoubleSide, roughness: 0.5, metalness: 0.5, color: kc('#ffffff', 0.9) }); m.userData.noShadow = true; return m; };
const postMat = () => pm(kc('#2f3a33', 0.9), 0.5, 0.4);
// a run of chain-link fence between two points (posts every ~3 m, top rail), collider is see-through
function chainRun(colf, x0, z0, x1, z1, h) {
  const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.05) return;
  const a = Math.atan2(z1 - z0, x1 - x0) / D2R, f = frame((x0 + x1) / 2, (z0 + z1) / 2, a);
  put('chain', chainMat, quadM(L, h), f.m(0, h / 2 + 0.02, 0));
  const n = Math.max(1, Math.round(L / 3));
  for (let i = 0; i <= n; i++) put('post', postMat, cyl(8), f.m(-L / 2 + i * L / n, h / 2, 0, 0, 0, 0, 0.045, h + 0.05, 0.045));
  put('post', postMat, cyl(8), f.m(0, h, 0, 0, 0, Math.PI / 2, 0.025, L, 0.025));
  put('post', postMat, cyl(8), f.m(0, 0.1, 0, 0, 0, Math.PI / 2, 0.02, L, 0.02));
  if (colf) colf({ x: f.x, z: f.z, w: L, d: 0.16, h: h + 0.05, a, see: true });
}
W.kinds.tennis = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), L = 36.6, Wd = 18.3, hf = 3.66;
  // surface
  const sm = () => { const m = new T.MeshStandardMaterial({ map: courtTex(), roughness: 0.85, color: kc('#ffffff', 0.72) }); m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -10; return m; };
  const sg = new T.PlaneGeometry(L, Wd); sg.rotateX(-Math.PI / 2);
  put('court', sm, sg, f.m(0, 0.035, 0));
  // net, posts, centre strap
  const nm = () => { const t = netTex().clone(); t.needsUpdate = true; t.repeat.set(12.8 / 0.045, 1.0 / 0.045); const m = new T.MeshStandardMaterial({ map: t, alphaTest: 0.35, side: T.DoubleSide, roughness: 0.9, color: '#222222' }); m.userData.noShadow = true; return m; };
  put('net', nm, quadM(1, 1), f.m(0, 0.5, 0, Math.PI / 2, 0, 0, 12.8, 0.95, 1));
  put('trim', trimMat, box(0.05, 0.07, 12.8), f.m(0, 0.99, 0));
  put('trim', trimMat, box(0.06, 0.95, 0.05), f.m(0, 0.5, 0));
  [-6.4, 6.4].forEach(lz => put('post', postMat, cyl(10), f.m(0, 0.54, lz, 0, 0, 0, 0.04, 1.08, 0.04)));
  f.col(col, 0, 0, 0.12, 12.8, 1.0, 0, true);
  // fence with two gates on the long sides
  const corners = [[-L / 2, -Wd / 2], [L / 2, -Wd / 2], [L / 2, Wd / 2], [-L / 2, Wd / 2]];
  const run = (a2, b2) => { const p = f.at(...a2), q = f.at(...b2); chainRun(col, p[0], p[1], q[0], q[1], hf); };
  const gate = 1.3, gA = d.gateA != null ? d.gateA : -6, gB = d.gateB != null ? d.gateB : 6;
  run(corners[0], [gA - gate / 2, -Wd / 2]); run([gA + gate / 2, -Wd / 2], corners[1]);
  run(corners[1], corners[2]);
  run(corners[2], [gB + gate / 2, Wd / 2]); run([gB - gate / 2, Wd / 2], corners[3]);
  run(corners[3], corners[0]);
  // light poles just outside the long sides, lamp heads leaning over the court
  [[-12, -1], [12, -1], [-12, 1], [12, 1]].forEach(([lx, sg]) => {
    const z0 = sg * (Wd / 2 + 0.45), lh = 7.2;
    put('post', postMat, cyl(8), f.m(lx, lh / 2, z0, 0, 0, 0, 0.085, lh, 0.085));
    put('post', postMat, box(0.1, 0.1, 0.9), f.m(lx, lh - 0.2, z0 - sg * 0.4));
    put('lampglass', () => pm(kc('#f3e6c4', 0.45), 0.6, 0), box(0.55, 0.14, 0.42), f.m(lx, lh - 0.33, z0 - sg * 0.8));
    f.col(col, lx, z0, 0.22, 0.22, lh);
  });
  // green practice wall outside the far end
  if (d.board) {
    const [bx, bz] = d.board;
    put('pboard', () => pm(kc('#2e5c3e', 0.85), 0.85), box(0.18, 2.4, 3.6), f.m(bx, 1.35, bz));
    [-1.6, 1.6].forEach(o => put('post', postMat, box(0.12, 2.6, 0.12), f.m(bx + 0.15, 1.3, bz + o)));
    f.col(col, bx, bz, 0.3, 3.6, 2.6);
  }
  // benches by the net
  bench(f.sub(0, -Wd / 2 + 1.2, 0), col, d.green); bench(f.sub(0, Wd / 2 - 1.2, 180), col, d.green);
  return true;
};

/* ---------- basketball hoop: one white pole that curves over to a rounded (fan) white backboard with an orange
   border, orange rim and white net, standing at the fence end of a plain concrete slab with saw-cut joints ---------- */
function padTex() {
  return ctex('bball', 512, 512, (x, w, h) => {
    const s = w / 9;
    x.fillStyle = '#9b958a'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.06})`; x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 4, 1 + Math.random() * 4); }
    x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 2; x.beginPath(); x.moveTo(w / 2, 0); x.lineTo(w / 2, h); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke();
    x.strokeStyle = '#f2f0e8'; x.lineWidth = 0.05 * s * 1.4;
    const lane = 4.9 * s, ft = 5.8 * s;   // lane from the baseline (left edge = under the hoop)
    x.strokeRect(0.02 * s, h / 2 - lane / 2, ft, lane);
    x.beginPath(); x.arc(ft, h / 2, 1.8 * s, -Math.PI / 2, Math.PI / 2); x.stroke();
    x.beginPath(); x.arc(1.6 * s, h / 2, 6.0 * s, -1.2, 1.2); x.stroke();
  }, { wrap: false });
}
const jointMat = () => pm(kc('#5d5850', 0.8), 0.95, 0, { layer: 3, noShadow: true });
const curbMat = () => texMat('concrete', 2, kc('#d9d3c7', 0.6));
// a poured slab l x w (along local x, z) whose top sits a few cm above the grass, with saw-cut joints
function slab(f, l, w, jx = 3.5, jz = 0) {
  const t = 0.05;
  put('padconcrete', padMat('concrete'), flatM(l, w), f.m(0, t, 0));
  [[0, w / 2, l, 0], [0, -w / 2, l, Math.PI], [l / 2, 0, w, Math.PI / 2], [-l / 2, 0, w, -Math.PI / 2]].forEach(([lx, lz, L, ry]) => {
    const q = quadM(L, t); put('curb', curbMat, q, f.m(lx, t / 2, lz, ry));
  });
  const nx = Math.max(0, Math.round(l / jx) - 1);
  for (let i = 1; i <= nx; i++) put('joint', jointMat, flatM(0.014, w - 0.04), f.m(-l / 2 + i * l / (nx + 1), t + 0.002, 0));
  if (jz) for (let i = 1; i < jz; i++) put('joint', jointMat, flatM(l - 0.04, 0.014), f.m(0, t + 0.002, -w / 2 + i * w / jz));
}
// the rounded backboard outline (width 1.37 m, height 0.89 m): straight sides 0.3 m, then a half ellipse over the top
// white net cord in diamonds, on a clear background
function hoopNetTex() {
  return ctex('hoopnet', 64, 64, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = '#f4f4f0'; x.lineWidth = 4; x.beginPath(); x.moveTo(0, 0); x.lineTo(w, h); x.moveTo(w, 0); x.lineTo(0, h); x.moveTo(-w / 2, h / 2); x.lineTo(w / 2, -h / 2); x.moveTo(w / 2, h * 1.5); x.lineTo(w * 1.5, h / 2); x.moveTo(w / 2, -h / 2); x.lineTo(w * 1.5, h / 2); x.moveTo(-w / 2, h / 2); x.lineTo(w / 2, h * 1.5); x.stroke(); });
}
function fanPts(hw, y0, ys, yt, n = 20) {
  const P = [[-hw, y0], [hw, y0], [hw, ys]];
  for (let i = 1; i < n; i++) { const a = Math.PI * i / n; P.push([hw * Math.cos(a), ys + (yt - ys) * Math.sin(a)]); }
  P.push([-hw, ys]);
  return P;
}
W.kinds.hoop = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), S = d.s || 9, Lx = d.plain ? d.l : S;
  if (d.plain) slab(f, d.l, d.w, 3.5, 2);
  else {
    const pmk = () => { const m = new T.MeshStandardMaterial({ map: padTex(), roughness: 0.9, color: kc('#ffffff', 0.95) }); m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -8; return m; };
    const pg = new T.PlaneGeometry(S, S); pg.rotateX(-Math.PI / 2);
    put('bball', pmk, pg, f.m(0, 0.03, 0));
  }
  // the pole stands near the fence end (local -x); everything reaches out over the slab (+x)
  const px = -Lx / 2 + (d.back != null ? d.back : 0.75), R = 0.058, y0 = d.plain ? 0.05 : 0.03;
  const white = () => pm(kc('#f0f0ea', 0.84), 0.45, 0.2, { env: 0.5 });
  const W3 = (lx, y, lz) => { const q = f.at(lx, lz); return new V3(q[0], y, q[1]); };
  put('hwhite', white, box(0.44, 0.025, 0.44), f.m(px, y0 + 0.0125, 0));
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => put('hwhite', white, cyl(6), f.m(px + a * 0.16, y0 + 0.04, b * 0.16, 0, 0, 0, 0.018, 0.05, 0.018)));
  put('hwhite', white, cyl(10), f.m(px, y0 + 0.11, 0, 0, 0, 0, R + 0.012, 0.18, R + 0.012));   // collar over the base
  const top = 2.45;
  put('hwhite', white, cyl(12), f.m(px, (y0 + top) / 2, 0, 0, 0, 0, R, top - y0, R));
  // gooseneck: up and over in one smooth bend, ending at the middle of the board's back
  const bx = px + 0.68, by0 = 2.93, bh = 0.89, bt = 0.045;
  const neck = new T.CatmullRomCurve3([W3(px, top - 0.05, 0), W3(px, top + 0.35, 0), W3(px + 0.1, top + 0.72, 0), W3(px + 0.34, top + 0.93, 0), W3(bx - 0.04, by0 + 0.42, 0)]);
  put('hwhite', white, new T.TubeGeometry(neck, 20, R, 12, false), null);
  put('hwhite', white, box(0.08, 0.32, 0.34), f.m(bx - 0.04, by0 + 0.42, 0));   // mounting plate behind the board
  // the board: a closed solid with a flat front, so nothing about its texture can slip
  const fs = new T.Shape(fanPts(0.685, 0, 0.3, bh).map(([u, v]) => new T.Vector2(u, v)));
  const bg = new T.ExtrudeGeometry(fs, { depth: bt, bevelEnabled: false, curveSegments: 20 }); bg.rotateY(Math.PI / 2);
  put('hwhite', white, bg, f.m(bx, by0, 0));
  // orange border just inside the edge, and the shooter's square over the rim
  const orange = () => pm(kc('#e0602a', 0.9), 0.4, 0.3);
  const ox = bx + bt + 0.004, stripe = (a, b, wd) => {   // a flat stripe on the board face from a to b (z, y pairs)
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-3) return;
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    put('rim', orange, box(0.006, wd, L + wd * 0.9), f.m(ox, (a[1] + b[1]) / 2 + by0, -(a[0] + b[0]) / 2, 0, ang, 0));
  };
  const inset = fanPts(0.635, 0.05, 0.3, bh - 0.05, 16);
  for (let i = 0; i < inset.length; i++) stripe(inset[i], inset[(i + 1) % inset.length], 0.035);
  const sq = [[-0.25, 0.08], [0.25, 0.08], [0.25, 0.42], [-0.25, 0.42]];
  for (let i = 0; i < 4; i++) stripe(sq[i], sq[(i + 1) % 4], 0.035);
  // rim on its bracket, and the net
  const rx = bx + bt + 0.15 + 0.229, ry = 3.05;
  put('rim', orange, box(0.17, 0.035, 0.14), f.m(bx + bt + 0.085, ry - 0.02, 0));
  put('rim', orange, box(0.035, 0.12, 0.14), f.m(bx + bt + 0.02, ry - 0.06, 0));
  const tg = new T.TorusGeometry(0.229, 0.01, 6, 24); tg.rotateX(Math.PI / 2);
  put('rim', orange, tg, f.m(rx, ry, 0));
  const hn = () => { const t = hoopNetTex().clone(); t.needsUpdate = true; t.repeat.set(6, 2); const m = new T.MeshStandardMaterial({ map: t, alphaTest: 0.4, side: T.DoubleSide, roughness: 0.9, color: kc('#ffffff', 0.9) }); m.userData.noShadow = true; return m; };
  put('hnet', hn, new T.CylinderGeometry(0.225, 0.15, 0.42, 12, 1, true), f.m(rx, ry - 0.22, 0));
  f.col(col, px, 0, 0.26, 0.26, top + 0.9);
  return true;
};

/* ---------- playground: a sand bed against the clubhouse's east wing with one play structure: a deck on four blue
   posts with white bar panels, a red wavy slide under a red hood, a closed red tube slide that lets out onto a short
   chute, blue monkey bars, a yellow overhead ladder with a tire swing under it, and yellow steps up to the deck.
   Equipment is built to real sizes; d.sand is the bed's outline in world coordinates ---------- */
const plastic = c => () => pm(kc(c, 0.85), 0.45, 0.05);
W.kinds.playground = (d, g, anim, col) => {
  const sh = new T.Shape(d.sand.map(([x, z]) => new T.Vector2(x, -z))), sg = new T.ShapeGeometry(sh); sg.rotateX(-Math.PI / 2);
  { const uv = sg.attributes.uv, p = sg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), -p.getZ(i)); }
  put('psand', () => texMat('sand', 2.2, kc('#e9e2d6', 0.8), { layer: 2, keepTile: true }), sg, M(0, 0.022, 0));
  const f = frame(d.x, d.z, d.a || 0), W3 = (lx, y, lz) => { const q = f.at(lx, lz); return new V3(q[0], y, q[1]); };
  const blue = () => pm(kc('#2d5ea8', 0.85), 0.45, 0.35), red = plastic('#b8342c'), yellow = plastic('#e2b42a');
  const redIn = () => pm(kc('#b8342c', 0.85), 0.45, 0.05, { side: T.DoubleSide });   // both faces: the tube and hood are seen from inside too
  const deckM = () => pm(kc('#3a3f46', 0.85), 0.75, 0.3), rubber = () => pm(kc('#1c1c1e', 0.9), 0.92, 0), chainM = () => pm(kc('#55585d', 0.9), 0.45, 0.7);
  const post = (key, mk, lx, lz, h, r = 0.06) => put(key, mk, cyl(10), f.m(lx, h / 2, lz, 0, 0, 0, r, h, r));
  const bar = (key, mk, a, b, r) => put(key, mk, cyl(8), between(a, b, r));
  const DS = 1.3, hs = DS / 2, DY = 1.22, PH = 2.35;
  // deck, posts, a blue frame round the top
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => post('pblue', blue, a * (hs - 0.06), b * (hs - 0.06), PH));
  put('pdeck', deckM, box(DS, 0.08, DS), f.m(0, DY - 0.04, 0));
  f.col(col, 0, 0, DS, DS, DY);
  [[0, -hs + 0.06, DS, 0.06], [0, hs - 0.06, DS, 0.06], [-hs + 0.06, 0, 0.06, DS], [hs - 0.06, 0, 0.06, DS]].forEach(([lx, lz, w, dd]) => put('pblue', blue, box(w, 0.07, dd), f.m(lx, PH - 0.04, lz)));
  // white bar panels where there is no way on or off: the north side, the west side's south half, the south side's east half
  const panel = (lx, lz, w, ry) => {
    put('rail', railMat, quad(w, 0.8), f.m(lx, DY + 0.45, lz, ry));
    [DY + 0.05, DY + 0.85].forEach(y => put('pblue', blue, box(w, 0.05, 0.05), f.m(lx, y, lz, ry)));
    ry ? f.col(col, lx, lz, 0.08, w, 0.85, DY) : f.col(col, lx, lz, w, 0.08, 0.85, DY);
  };
  panel(0, -hs + 0.06, DS - 0.12, 0); panel(0.37, hs - 0.06, 0.44, 0); panel(-hs + 0.06, 0.3, 0.58, Math.PI / 2);
  // red wavy slide off the west half of the deck's north-west side, two humps, a hood over its top
  const ud = [-0.837, 0.548], run = 3.0, S0 = [-hs, -0.3], N = 16, wv = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, tt = Math.min(1, t / 0.86), y = t < 0.86 ? 0.3 + (DY - 0.3) * (1 - tt) + 0.09 * Math.sin(3 * Math.PI * tt) * (1 - tt) : 0.3;
    wv.push(W3(S0[0] + ud[0] * run * t, y, S0[1] + ud[1] * run * t));
  }
  for (let i = 0; i < N; i++) {
    const a = wv[i], b = wv[i + 1], dir = b.clone().sub(a), L = dir.length(); dir.normalize();
    const side = new V3(-dir.z, 0, dir.x).normalize(), up = new V3().crossVectors(side, dir).normalize(), mid = a.clone().add(b).multiplyScalar(0.5);
    put('pred', red, new T.BoxGeometry(1, 1, 1), new T.Matrix4().makeBasis(dir, up, side).scale(new V3(L + 0.02, 0.05, 0.56)).setPosition(mid));
    [-1, 1].forEach(sg2 => put('pred', red, new T.BoxGeometry(1, 1, 1), new T.Matrix4().makeBasis(dir, up, side).scale(new V3(L + 0.02, 0.24, 0.04)).setPosition(mid.clone().addScaledVector(side, sg2 * 0.3).addScaledVector(up, 0.1))));
  }
  { // the hood: two low side walls and a half shell over them, open at both ends
    const a = wv[0], dir = wv[2].clone().sub(a).setY(0).normalize(), side = new V3(-dir.z, 0, dir.x), c = a.clone().addScaledVector(dir, 0.3), HL = 0.55;
    const hood = new T.CylinderGeometry(0.34, 0.34, HL, 14, 1, true, -Math.PI / 2, Math.PI); hood.rotateX(-Math.PI / 2);   // axis along z, the shell on top
    put('ptube', redIn, hood, new T.Matrix4().makeBasis(side.clone().negate(), new V3(0, 1, 0), dir).setPosition(c.clone().add(new V3(0, 0.5, 0))));
    [-1, 1].forEach(k => put('pred', red, new T.BoxGeometry(1, 1, 1), new T.Matrix4().makeBasis(dir, new V3(0, 1, 0), side).scale(new V3(HL, 0.34, 0.03)).setPosition(c.clone().addScaledVector(side, k * 0.335).add(new V3(0, 0.33, 0))))); }
  [-1, 1].forEach(k => post('pblue', blue, S0[0] + ud[0] * run * 0.88 + k * 0.164, S0[1] + ud[1] * run * 0.88 + k * 0.251, 0.3, 0.04));
  // closed red tube slide off the east side's south half: in through a square panel at the deck, round to the south,
  // out onto a short open chute that sits on a leg; both faces drawn, so either end shows its red inside
  const tp = [W3(hs + 0.02, DY + 0.42, 0.25), W3(hs + 0.5, DY + 0.33, 0.3), W3(hs + 0.98, DY - 0.05, 0.58), W3(hs + 1.3, 1.0, 1.1), W3(hs + 1.53, 0.68, 1.68), W3(hs + 1.66, 0.6, 2.15)];
  const tc = new T.CatmullRomCurve3(tp), TR = 0.37;
  put('ptube', redIn, new T.TubeGeometry(tc, 44, TR, 16, false), null);
  const ringAt = (p, tan) => { const tg = new T.TorusGeometry(TR + 0.02, 0.04, 8, 24); put('pred', red, tg, new T.Matrix4().compose(p, new T.Quaternion().setFromUnitVectors(new V3(0, 0, 1), tan), new V3(1, 1, 1))); };
  ringAt(tp[0], tc.getTangent(0)); ringAt(tp[tp.length - 1], tc.getTangent(1));
  { const ps = new T.Shape([[-0.45, -0.47], [0.45, -0.47], [0.45, 0.47], [-0.45, 0.47]].map(([u, v]) => new T.Vector2(u, v))), hole = new T.Path();
    hole.absarc(0, 0, TR + 0.01, 0, Math.PI * 2, true); ps.holes.push(hole);
    const pg = new T.ExtrudeGeometry(ps, { depth: 0.05, bevelEnabled: false, curveSegments: 24 }); pg.rotateY(Math.PI / 2);
    put('pred', red, pg, f.m(hs - 0.03, DY + 0.42, 0.25)); }
  { const e = tp[tp.length - 1], t1 = tc.getTangent(1), dir = new V3(t1.x, 0, t1.z).normalize(), Lc = 0.62, up = new V3(0, 1, 0);
    const sideV = new V3().crossVectors(dir, up).normalize(), ch = new T.CylinderGeometry(TR, TR, Lc, 14, 1, true, Math.PI / 2, Math.PI);   // the -z half: a trough
    const mid = e.clone().addScaledVector(dir, Lc / 2 - 0.02).add(new V3(0, -0.04, 0));
    put('ptube', redIn, ch, new T.Matrix4().makeBasis(sideV, dir, up).setPosition(mid));
    const lip = e.clone().addScaledVector(dir, Lc - 0.02).add(new V3(0, -0.04, 0));
    put('pred', red, new T.TorusGeometry(TR, 0.035, 6, 14, Math.PI), new T.Matrix4().compose(lip, new T.Quaternion().setFromUnitVectors(new V3(0, 0, 1), dir).multiply(new T.Quaternion().setFromAxisAngle(new V3(0, 0, 1), Math.PI)), new V3(1, 1, 1)));
    const legTop = mid.clone().add(new V3(0, -TR, 0)); bar('pblue', blue, new V3(legTop.x, 0, legTop.z), legTop, 0.045);
    const m2 = tc.getPoint(0.55); bar('pblue', blue, new V3(m2.x, 0, m2.z), new V3(m2.x, m2.y - TR, m2.z), 0.045); }
  f.col(col, hs + 0.75, 0.75, 1.3, 0.9, DY + 0.75, 0, false, 30); f.col(col, hs + 1.45, 1.75, 0.9, 1.3, 1.0, 0, false, 15);
  // blue monkey bars off the south side, the far end a little west, with a ladder down
  const my = 2.12, mz0 = hs, mz1 = hs + 3.0, msx = [-0.52, 0.08], MX = (lx, lz) => lx - 0.22 * (lz - mz0) / (mz1 - mz0);
  msx.forEach(lx => { bar('pblue', blue, W3(lx, my, mz0), W3(MX(lx, mz1), my, mz1), 0.034); post('pblue', blue, MX(lx, mz1), mz1, my + 0.06, 0.05); });
  for (let z = mz0 + 0.3; z < mz1 - 0.1; z += 0.3) bar('pblue', blue, W3(MX(msx[0], z), my, z), W3(MX(msx[1], z), my, z), 0.019);
  for (let y = 0.3; y < my - 0.1; y += 0.3) bar('pblue', blue, W3(MX(msx[0], mz1), y, mz1), W3(MX(msx[1], mz1), y, mz1), 0.019);
  f.col(col, MX(-0.22, mz1), mz1, 0.72, 0.14, my);
  // yellow overhead ladder off the north side on two tall posts, and a tire swing hanging under it on three chains
  const oy = 2.2, oz1 = -hs - 3.0, osx = [-0.45, 0.55];
  osx.forEach(lx => { bar('pyellow', yellow, W3(lx, oy, -hs), W3(lx, oy, oz1), 0.034); post('pyellow', yellow, lx, oz1, oy + 0.08, 0.05); f.col(col, lx, oz1, 0.12, 0.12, oy); });
  for (let z = -hs - 0.35; z > oz1 + 0.1; z -= 0.35) bar('pyellow', yellow, W3(osx[0], oy, z), W3(osx[1], oy, z), 0.02);
  const tz = -hs - 1.6, tx = 0.05, ty = 0.6;
  { const tg = new T.TorusGeometry(0.33, 0.11, 10, 24); tg.rotateX(Math.PI / 2); put('ptire', rubber, tg, f.m(tx, ty, tz)); }
  bar('pyellow', yellow, W3(osx[0], oy - 0.02, tz), W3(osx[1], oy - 0.02, tz), 0.03);
  put('pchain', chainM, cyl(8), f.m(tx, oy - 0.1, tz, 0, 0, 0, 0.035, 0.14, 0.035));
  [0, 2.094, 4.189].forEach(t => bar('pchain', chainM, W3(tx, oy - 0.17, tz), W3(tx + 0.33 * Math.cos(t), ty + 0.1, tz + 0.33 * Math.sin(t)), 0.009));
  f.col(col, tx, tz, 0.86, 0.86, 0.22, ty - 0.11);
  // yellow steps up the east side's north half, with yellow hand rails that curve up to the deck rail
  [[hs + 0.9, 0.42], [hs + 0.45, 0.82]].forEach(([lx, y]) => {
    put('pyellow', yellow, box(0.45, 0.07, 0.6), f.m(lx, y - 0.035, -0.3));
    [-0.62, 0.02].forEach(lz => put('pyellow', yellow, box(0.45, y, 0.04), f.m(lx, y / 2, lz)));
    f.col(col, lx, -0.3, 0.45, 0.6, y);
  });
  [-0.62, 0.02].forEach(lz => bar('pyellow', yellow, W3(hs + 1.2, 0, lz), W3(hs + 1.2, 0.95, lz), 0.03));
  [-0.62, 0.02].forEach(lz => put('pyellow', yellow, new T.TubeGeometry(new T.CatmullRomCurve3([W3(hs + 1.2, 0.95, lz), W3(hs + 0.85, 1.5, lz), W3(hs + 0.35, 1.95, lz), W3(hs - 0.06, DY + 0.85, lz)]), 16, 0.028, 6, false), null));
  return true;
};

/* ---------- pool: deck, raised patio, two joined pools, coping, ladders, loungers, black iron fence with looped tops ---------- */
function waterTex(key, L, Wd, lanes) {
  const w = Math.min(1024, Math.round(L * 40)), h = Math.max(32, Math.round(w * Wd / L));
  return ctex(key, w, h, (x, w, h) => {
    const s = w / L, band = (lanes ? 1.3 : 0.9) * s;
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, lanes ? '#5cc6d4' : '#6fcfda'); gr.addColorStop(1, lanes ? '#3aaec6' : '#52bfd1');
    x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(18,104,136,0.85)'; x.fillRect(0, h - band, w, band);      // the deep band along the south wall
    if (lanes) x.fillRect(w - 0.9 * s, 0, 0.9 * s, h);                            // and across the east end
    x.strokeStyle = 'rgba(255,255,255,0.15)'; x.lineWidth = 1.2;
    for (let i = 0; i < w * h / 700; i++) { const cx = Math.random() * w, cy = Math.random() * h, r = 3 + Math.random() * 7; x.beginPath(); x.ellipse(cx, cy, r * 1.6, r, Math.random() * 3, 0, Math.PI * 2); x.stroke(); }
    x.strokeStyle = 'rgba(40,120,150,0.5)'; x.lineWidth = 0.12 * s; x.strokeRect(0.06 * s, 0.06 * s, w - 0.12 * s, h - 0.12 * s);
    if (lanes) {   // three rows of dark dot markers with a triangle at each end
      x.fillStyle = 'rgba(14,50,92,0.85)';
      [0.264, 0.52, 0.754].forEach(fr => {
        const y = fr * h;
        for (let u = 2.9; u < L - 2.6; u += 1.0) { x.beginPath(); x.arc(u * s, y, 0.075 * s, 0, Math.PI * 2); x.fill(); }
        [[2.0, 1], [L - 2.0, -1]].forEach(([u, dir]) => { x.beginPath(); x.moveTo(u * s - dir * 0.15 * s, y - 0.16 * s); x.lineTo(u * s + dir * 0.15 * s, y); x.lineTo(u * s - dir * 0.15 * s, y + 0.16 * s); x.closePath(); x.fill(); });
      });
    }
  }, { wrap: false });
}
// gentle ripples for the pool water: a tileable height field from a few waves, turned into a normal map
let _wnt = null;
function waterNormalTex() {
  if (_wnt) return _wnt;
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), im = x.createImageData(N, N);
  const H = (u, v) => { let h = 0; [[1, 2, 0.3], [3, 1, 1.7], [2, 5, 4.1], [5, 3, 2.2], [7, 6, 0.9]].forEach(([a, b, ph], i) => { h += Math.sin(2 * Math.PI * (a * u + b * v) + ph) / (1 + i * 0.6); }); return h; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N, v = j / N, e = 1 / N, dx = (H(u + e, v) - H(u - e, v)) * 0.9, dy = (H(u, v + e) - H(u, v - e)) * 0.9, L = Math.hypot(dx, dy, 1), k = (j * N + i) * 4;
    im.data[k] = (-dx / L * 0.5 + 0.5) * 255; im.data[k + 1] = (-dy / L * 0.5 + 0.5) * 255; im.data[k + 2] = (1 / L * 0.5 + 0.5) * 255; im.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(5, 2); _wnt = t; return t;
}
function picketTex() {
  return ctex('picket', 64, 64, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = '#1a1a1a'; x.fillRect(28, 0, 8, h); });
}
const picketMat = () => { const t = picketTex().clone(); t.needsUpdate = true; t.repeat.set(1 / 0.12, 1); const m = new T.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.5, metalness: 0.4, color: '#2a2a2a' }); return m; };
function archTex() {   // a loop over every two pickets
  return ctex('ironarch', 64, 32, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = '#1a1a1a'; x.lineWidth = 6; x.beginPath(); x.arc(w / 2, h, w / 2 - 5, Math.PI, 0); x.stroke(); });
}
const archMat = () => { const t = archTex().clone(); t.needsUpdate = true; t.repeat.set(1 / 0.24, 1); const m = new T.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.5, metalness: 0.4, color: '#2a2a2a' }); m.userData.noShadow = true; return m; };
function ironRun(colf, x0, z0, x1, z1, h = 1.5) {
  const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.05) return;
  const a = Math.atan2(z1 - z0, x1 - x0) / D2R, f = frame((x0 + x1) / 2, (z0 + z1) / 2, a);
  const q = quadM(L, h - 0.1), uv = q.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / (h - 0.1));
  put('picket', picketMat, q, f.m(0, h / 2, 0));
  const aq = quadM(L, 0.22), auv = aq.attributes.uv; for (let i = 0; i < auv.count; i++) auv.setY(i, auv.getY(i) / 0.22);
  put('ironarch', archMat, aq, f.m(0, h + 0.08, 0));
  const iron = () => pm(kc('#222222', 0.9), 0.5, 0.4);
  put('iron', iron, box(L, 0.05, 0.05), f.m(0, h - 0.03, 0)); put('iron', iron, box(L, 0.05, 0.05), f.m(0, 0.12, 0));
  const n = Math.max(1, Math.round(L / 2.4)); for (let i = 0; i <= n; i++) put('iron', iron, box(0.08, h + 0.25, 0.08), f.m(-L / 2 + i * L / n, (h + 0.25) / 2, 0));
  if (colf) colf({ x: f.x, z: f.z, w: L, d: 0.12, h: h + 0.2, a, see: true });
}
const chromeMat = () => pm(kc('#d9dde2', 0.9), 0.2, 0.9);
function lounger(f, lx, lz, deg, col, y0 = 0) {
  const cf = f.sub(lx, lz, deg), wht = () => pm(kc('#eeeeea', 0.8), 0.6);
  put('lounge', wht, box(0.7, 0.08, 1.9), cf.m(0, y0 + 0.36, 0.1)); put('lounge', wht, box(0.7, 0.07, 0.75), cf.m(0, y0 + 0.62, -1.02, 0, 0.9, 0));
  [[-0.3, -0.75], [0.3, -0.75], [-0.3, 0.9], [0.3, 0.9]].forEach(([a, b]) => put('lounge', wht, box(0.05, 0.34, 0.05), cf.m(a, y0 + 0.17, b)));
  cf.col(col, 0, 0, 0.7, 2.1, y0 + 0.5);
}
W.kinds.pool = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), dh = 0.12, deckM = PAD.deck, pools = d.pools, W3 = (lx, y, lz) => { const q = f.at(lx, lz); return new V3(q[0], y, q[1]); };
  const inPool = (x, z) => pools.some(([px, pz, L, Wd]) => Math.abs(x - px) < L / 2 - 1e-3 && Math.abs(z - pz) < Wd / 2 - 1e-3);
  // deck slabs: each deck rectangle minus the pools, cut on a grid and merged along rows (walkable, 12 cm)
  (d.decks || []).forEach(([x0, x1, z0, z1]) => {
    const xs = [x0, x1], zs = [z0, z1];
    pools.forEach(([px, pz, L, Wd]) => { [px - L / 2, px + L / 2].forEach(v => { if (v > x0 && v < x1) xs.push(v); }); [pz - Wd / 2, pz + Wd / 2].forEach(v => { if (v > z0 && v < z1) zs.push(v); }); });
    xs.sort((a, b) => a - b); zs.sort((a, b) => a - b);
    for (let j = 0; j < zs.length - 1; j++) {
      const za = zs[j], zb = zs[j + 1]; if (zb - za < 1e-3) continue;
      let run = null;
      const flush = () => { if (!run) return; const [a, b] = run; put('deck', deckM, box(b - a, dh, zb - za), f.m((a + b) / 2, dh / 2, (za + zb) / 2)); f.col(col, (a + b) / 2, (za + zb) / 2, b - a, zb - za, dh); run = null; };
      for (let i = 0; i < xs.length - 1; i++) {
        if (xs[i + 1] - xs[i] < 1e-3) continue;
        if (inPool((xs[i] + xs[i + 1]) / 2, (za + zb) / 2)) { flush(); continue; }
        if (run) run[1] = xs[i + 1]; else run = [xs[i], xs[i + 1]];
      }
      flush();
    }
  });
  // raised patio in front of the clubhouse: white riser along the front, steps with chrome handrails
  if (d.patio) {
    const rects = Array.isArray(d.patio[0]) ? d.patio : [d.patio], [, , , z1, ph] = rects[0];
    rects.forEach(([x0, x1, z0, za, h]) => {
      const cx = (x0 + x1) / 2, cz = (z0 + za) / 2;
      put('deck', deckM, box(x1 - x0, h, za - z0), f.m(cx, h / 2, cz));
      put('trim', trimMat, box(x1 - x0, h - 0.03, 0.05), f.m(cx, h / 2 + 0.01, za + 0.025));
      f.col(col, cx, cz, x1 - x0, za - z0, h);
    });
    (d.steps || []).forEach(sx => {
      put('deck', deckM, box(1.8, ph / 2, 0.42), f.m(sx, ph / 4, z1 + 0.21)); f.col(col, sx, z1 + 0.21, 1.8, 0.42, ph / 2);
      const a = W3(sx, ph + 0.88, z1 - 0.5), b = W3(sx, dh + 0.88, z1 + 0.75);
      put('chrome', chromeMat, cyl(6), between(a, b, 0.024));
      put('chrome', chromeMat, cyl(6), between(W3(sx, ph, z1 - 0.5), a, 0.024)); put('chrome', chromeMat, cyl(6), between(W3(sx, dh, z1 + 0.75), b, 0.024));
    });
  }
  // the pools: a basin below the ground (game.js cuts the ground away where the map's holes say) with its painted floor
  // and tiled walls, clear moving water on top, coping on every edge the pools do not share, and a wall just outside
  // each edge from the floor up to the deck: swimmers climb out over it (game.js lets players in water step up 1.8 m)
  const cop = () => texMat('concrete', 2, kc('#efebe2', 0.66)), surf = d.surf != null ? d.surf : -0.1;
  const wallM = () => pm(kc('#bfe3ea', 0.72), 0.5, 0, {}), bandM = () => pm(kc('#2b6f8f', 0.8), 0.35, 0.1);
  const nt = waterNormalTex(), waterM = () => {
    const m = new T.MeshStandardMaterial({ color: kc('#8fdbe8', 0.8), roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.5, normalMap: nt, depthWrite: false });
    m.normalScale.set(0.35, 0.35); m.userData.env = true; m.envMapIntensity = 1.0; m.userData.noShadow = true; m.userData.noRecv = true; return m;
  };
  if (anim) anim.push(t => { nt.offset.set(t * 0.012, t * 0.007); });
  pools.forEach(([px, pz, L, Wd, dep], k) => {
    const depth = dep || 1.6, wt = waterTex('water' + k, L, Wd, k === 0);
    const fm = () => { const m = new T.MeshStandardMaterial({ map: wt, roughness: 0.55, metalness: 0, color: kc('#ffffff', 0.92) }); m.userData.noShadow = true; return m; };
    const fg = new T.PlaneGeometry(L, Wd); fg.rotateX(-Math.PI / 2);
    put('poolfloor' + k, fm, fg, f.m(px, -depth, pz));
    const sg2 = new T.PlaneGeometry(L, Wd); sg2.rotateX(-Math.PI / 2);
    put('poolwater', waterM, sg2, f.m(px, surf, pz));
    [['x', pz - Wd / 2, px - L / 2, px + L / 2, -1], ['x', pz + Wd / 2, px - L / 2, px + L / 2, 1], ['z', px - L / 2, pz - Wd / 2, pz + Wd / 2, -1], ['z', px + L / 2, pz - Wd / 2, pz + Wd / 2, 1]].forEach(([ax, c, a0, a1, sg]) => {
      let segs = [[a0, a1]]; const shared = [];
      pools.forEach(([qx, qz, QL, QW, qd], j) => {
        if (j === k) return;
        const across = ax === 'x' ? (sg > 0 ? qz - QW / 2 : qz + QW / 2) : (sg > 0 ? qx - QL / 2 : qx + QL / 2);
        if (Math.abs(across - c) > 0.15) return;
        const b0 = ax === 'x' ? qx - QL / 2 : qz - QW / 2, b1 = ax === 'x' ? qx + QL / 2 : qz + QW / 2;
        shared.push([Math.max(a0, b0), Math.min(a1, b1), qd || 1.6]);
        segs = segs.flatMap(([s0, s1]) => { const out = []; if (b0 > s0) out.push([s0, Math.min(s1, b0)]); if (b1 < s1) out.push([Math.max(s0, b1), s1]); return out.filter(([u, v]) => v - u > 0.05); });
      });
      // basin wall facing into the water: plaster below, a dark tile band at the waterline
      const wall = (s0, s1, y0, y1) => {
        const len = s1 - s0, mid = (s0 + s1) / 2, hh = y1 - y0, ry = ax === 'x' ? (sg < 0 ? 0 : Math.PI) : (sg < 0 ? Math.PI / 2 : -Math.PI / 2);
        const lx = ax === 'x' ? mid : c, lz = ax === 'x' ? c : mid;
        put('poolwall', wallM, new T.PlaneGeometry(len, hh), f.m(lx, (y0 + y1) / 2, lz, ry));
        if (y1 > surf - 0.3) put('poolband', bandM, new T.PlaneGeometry(len, 0.24), f.m(lx + (ax === 'z' ? -sg * 0.003 : 0), surf - 0.1, lz + (ax === 'x' ? -sg * 0.003 : 0), ry));
      };
      segs.forEach(([s0, s1]) => {
        wall(s0, s1, -depth, 0);
        const e0 = Math.abs(s0 - a0) < 1e-3 ? 0.36 : 0, e1 = Math.abs(s1 - a1) < 1e-3 ? 0.36 : 0, len = s1 - s0 + e0 + e1, mid = (s0 - e0 + s1 + e1) / 2;
        if (ax === 'x') { put('coping', cop, box(len, 0.16, 0.36), f.m(mid, 0.08, c + sg * 0.18)); f.col(col, mid, c + sg * 0.22, len, 0.44, depth + 0.52, -depth - 0.4); }
        else { put('coping', cop, box(0.36, 0.16, len), f.m(c + sg * 0.18, 0.08, mid)); f.col(col, c + sg * 0.22, mid, 0.44, len, depth + 0.52, -depth - 0.4); }
      });
      // where a shallower pool joins this one, the step down between their floors
      shared.forEach(([s0, s1, qd]) => { if (qd < depth - 0.05) wall(s0, s1, -depth, -qd); });
    });
  });
  // ladders and handrails into the water
  (d.ladders || []).forEach(([lx, lz, deg]) => { const lf = f.sub(lx, lz, deg || 0); [-0.3, 0.3].forEach(o => { const tb = new T.TorusGeometry(0.28, 0.025, 6, 10, Math.PI); tb.rotateY(Math.PI / 2); put('chrome', chromeMat, tb, lf.m(o, 0.15, 0)); }); });
  // dark rock beds in the corners
  (d.rocks || []).forEach(tri => {
    const gg = new T.ShapeGeometry(new T.Shape(tri.map(([a, b]) => new T.Vector2(a, -b)))); gg.rotateX(-Math.PI / 2);
    put('rockbed', () => texMat('dirt', 1.2, kc('#5a524c', 0.7), { layer: 5, keepTile: true }), gg, f.m(0, dh + 0.012, 0));
    for (let i = 0; i < 7; i++) {
      let t1 = rnd(), t2 = rnd(); if (t1 + t2 > 1) { t1 = 1 - t1; t2 = 1 - t2; }
      const lx = tri[0][0] + (tri[1][0] - tri[0][0]) * t1 + (tri[2][0] - tri[0][0]) * t2, lz = tri[0][1] + (tri[1][1] - tri[0][1]) * t1 + (tri[2][1] - tri[0][1]) * t2;
      put('rocks', () => pm(kc('#3d3936', 0.9), 0.9), new T.DodecahedronGeometry(1, 0), f.m(lx, dh, lz, rr(0, 6), 0, 0, rr(0.14, 0.3), rr(0.1, 0.2), rr(0.14, 0.3)));
    }
  });
  // raised planter on the patio
  if (d.planter) {
    const [x0, x1, z0, z1, y0] = d.planter, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ph = 0.5;
    put('stucco', stuccoMat, box(x1 - x0, ph, z1 - z0), f.m(cx, y0 + ph / 2, cz), kc('#efe9df', 0.6));
    put('soil', () => pm(kc('#3b2f27', 0.8), 1), flatM(x1 - x0 - 0.3, z1 - z0 - 0.3), f.m(cx, y0 + ph + 0.01, cz));
    f.col(col, cx, cz, x1 - x0, z1 - z0, y0 + ph);
    for (let i = 0; i < 6; i++) { const q = f.at(rr(x0 + 0.5, x1 - 0.5), rr(z0 + 0.5, z1 - 0.5)); shrub(q[0], q[1], rr(0.45, 0.7), y0 + ph); }
  }
  // pool equipment boxes
  (d.equip || []).forEach(([lx, lz, w, dd, h, y0]) => { put('equip', () => pm(kc('#8d9195', 0.58), 0.6, 0.3), box(w, h, dd), f.m(lx, (y0 || 0) + h / 2, lz)); f.col(col, lx, lz, w, dd, (y0 || 0) + h); });
  (d.loungers || []).forEach(([lx, lz, deg]) => lounger(f, lx, lz, deg, col, dh));
  // black iron fence: polylines in the pool frame, with 1.4 m gates cut where d.gates says
  const seg = (a, b) => { const p = f.at(a[0], a[1]), q = f.at(b[0], b[1]); ironRun(col, p[0], p[1], q[0], q[1]); };
  (d.fence || []).forEach(pl => {
    for (let i = 0; i < pl.length - 1; i++) {
      const a = pl[i], b = pl[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      const cuts = (d.gates || []).map(gp => { const t = (gp[0] - a[0]) * ux + (gp[1] - a[1]) * uz, off = Math.abs(-(gp[0] - a[0]) * uz + (gp[1] - a[1]) * ux); return off < 0.4 && t > 0.8 && t < L - 0.8 ? t : null; }).filter(t => t != null).sort((p, q) => p - q);
      let t0 = 0;
      cuts.forEach(t => { seg([a[0] + ux * t0, a[1] + uz * t0], [a[0] + ux * (t - 0.7), a[1] + uz * (t - 0.7)]); t0 = t + 0.7; });
      seg([a[0] + ux * t0, a[1] + uz * t0], b);
    }
  });
  return true;
};

/* ---------- furniture and small things ---------- */
const woodMat = () => texMat('wood', 1.2, kc('#a7865f', 0.9));
const blackMetal = () => pm(kc('#262626', 0.9), 0.5, 0.4);
const benchGreen = () => pm(kc('#2f5a3a', 0.85), 0.6, 0.3);
function bench(f, colf, green) {
  const sk = green ? 'benchg' : 'wood', sm = green ? benchGreen : woodMat;
  for (let i = 0; i < 3; i++) put(sk, sm, box(1.8, 0.04, 0.11), f.m(0, 0.45, -0.15 + i * 0.14));
  for (let i = 0; i < 2; i++) put(sk, sm, box(1.8, 0.11, 0.04), f.m(0, 0.62 + i * 0.16, -0.27, 0, -0.15, 0));
  [-0.75, 0.75].forEach(lx => { put('iron', blackMetal, box(0.06, 0.45, 0.45), f.m(lx, 0.22, 0)); put('iron', blackMetal, box(0.06, 0.45, 0.05), f.m(lx, 0.62, -0.27)); });
  if (colf) f.col(colf, 0, 0, 1.8, 0.5, 0.48);
}
W.kinds.bench = (d, g, anim, col) => { bench(frame(d.x, d.z, d.a || 0), col, d.green); return true; };
// an air-conditioner box on its own small pad beside a house
W.kinds.ac = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0);
  put('padconcrete', padMat('concrete'), flatM(1.1, 1.1), f.m(0, padY.concrete + 0.006, 0));
  put('acunit', () => pm(kc('#bfc2c0', 0.7), 0.6, 0.3), box(0.85, 0.8, 0.85), f.m(0, 0.42, 0));
  put('iron', blackMetal, box(0.6, 0.02, 0.6), f.m(0, 0.83, 0));
  f.col(col, 0, 0, 0.9, 0.9, 0.84);
  return true;
};
W.kinds.picnic = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0);
  for (let i = 0; i < 4; i++) put('wood', woodMat, box(1.9, 0.05, 0.18), f.m(0, 0.76, -0.3 + i * 0.2));
  [-0.62, 0.62].forEach(lz => put('wood', woodMat, box(1.9, 0.05, 0.26), f.m(0, 0.45, lz)));
  [-0.7, 0.7].forEach(lx => { put('wood', woodMat, box(0.08, 0.08, 1.5), f.m(lx, 0.4, 0)); [-1, 1].forEach(s => put('wood', woodMat, box(0.07, 0.9, 0.08), f.m(lx, 0.38, s * 0.3, 0, s * 0.55, 0))); });
  f.col(col, 0, 0, 1.9, 1.5, 0.78);
  return true;
};
W.kinds.lamp = (d, g, anim, col) => {
  const h = d.h || 3.8, f = frame(d.x, d.z, d.a || 0), tall = h > 5;
  put('iron', blackMetal, cyl(8), f.m(0, h / 2, 0, 0, 0, 0, tall ? 0.09 : 0.06, h, tall ? 0.09 : 0.06));
  put('iron', blackMetal, box(0.26, 0.3, 0.26), f.m(0, 0.15, 0));
  if (tall) { put('iron', blackMetal, box(0.9, 0.2, 0.45), f.m(0.35, h, 0)); put('lampglass', () => pm(kc('#f3e6c4', 0.45), 0.6, 0), box(0.7, 0.04, 0.35), f.m(0.35, h - 0.12, 0)); }
  else { put('lampglass', () => pm(kc('#f3e6c4', 0.45), 0.6, 0), box(0.28, 0.4, 0.28), f.m(0, h + 0.18, 0)); put('iron', blackMetal, new T.ConeGeometry(0.26, 0.22, 4), f.m(0, h + 0.5, 0, Math.PI / 4)); }
  f.col(col, 0, 0, 0.22, 0.22, h);
  return true;
};
W.kinds.trash = (d, g, anim, col) => {
  put('trashc', () => pm(kc('#3f4a3c', 0.85), 0.7, 0.2), cyl(10), M(d.x, 0.48, d.z, 0, 0, 0, 0.3, 0.95, 0.3));
  col({ x: d.x, z: d.z, w: 0.6, d: 0.6, h: 0.95 });
  return true;
};
W.kinds.mail = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), gm = () => pm(kc('#9aa0a6', 0.85), 0.5, 0.5);
  put('mailbox', gm, box(1.6, 1.25, 0.55), f.m(0, 0.95, 0)); put('mailbox', gm, box(1.7, 0.14, 0.65), f.m(0, 1.62, 0)); put('mailbox', gm, box(0.9, 0.35, 0.4), f.m(0, 0.17, 0));
  f.col(col, 0, 0, 1.6, 0.55, 1.7);
  return true;
};
W.kinds.hydrant = d => { put('hydrant', () => pm(kc('#c7a22a', 0.9), 0.5, 0.2), cyl(8), M(d.x, 0.35, d.z, 0, 0, 0, 0.13, 0.7, 0.13)); return true; };

/* ---------- cars: side profiles extruded across the width ---------- */
const PAINT = ['#e9e9e6', '#c4c7cb', '#26292d', '#7d8288', '#8a1f1f', '#1f3e6b', '#e9e9e6', '#3a3f45', '#5b6b55', '#b8b0a0'];
const CARS = {   // [lower body outline], [cabin outline], width, wheel x, roof x0..x1 and y
  sedan: { body: [[-2.33, 0.3], [2.3, 0.3], [2.38, 0.56], [2.28, 0.76], [0.95, 0.93], [-1.75, 0.96], [-2.3, 0.9], [-2.38, 0.6]], cab: [[0.95, 0.93], [0.15, 1.36], [-0.95, 1.36], [-1.75, 0.96]], w: 1.8, wx: 1.42 },
  suv: { body: [[-2.4, 0.42], [2.36, 0.42], [2.44, 0.7], [2.36, 0.98], [1.2, 1.12], [-2.3, 1.14], [-2.44, 1.0], [-2.46, 0.7]], cab: [[1.2, 1.12], [0.45, 1.74], [-2.18, 1.76], [-2.3, 1.14]], w: 1.9, wx: 1.5 },
  pickup: { body: [[-2.7, 0.45], [2.6, 0.45], [2.7, 0.75], [2.62, 1.05], [1.3, 1.16], [-0.35, 1.16], [-0.35, 1.12], [-2.66, 1.12], [-2.72, 0.75]], cab: [[1.3, 1.16], [0.6, 1.78], [-0.3, 1.8], [-0.35, 1.16]], w: 1.98, wx: 1.65 },
};
const carGeoCache = {};
function extrudeXY(pts, depth, bev) {
  const sh = new T.Shape(pts.map(([x, y]) => new T.Vector2(x, y)));
  const g = new T.ExtrudeGeometry(sh, { depth, bevelEnabled: !!bev, bevelThickness: bev || 0, bevelSize: bev || 0, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -depth / 2); return g;
}
W.kinds.car = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), c = kc(d.c || pick(PAINT), 0.72), type = d.type || pick(['sedan', 'sedan', 'suv', 'suv', 'pickup']), P = CARS[type];
  const paint = () => { const m = new T.MeshStandardMaterial({ roughness: 0.3, metalness: 0.55, vertexColors: true }); m.userData.env = true; m.envMapIntensity = 1.0; return m; };
  const glass = () => { const m = pm(kc('#18202a', 0.9), 0.08, 0.7); m.envMapIntensity = 1.3; return m; };
  const k = type; if (!carGeoCache[k]) carGeoCache[k] = { body: extrudeXY(P.body, P.w - 0.12, 0.06), cab: extrudeXY(P.cab, P.w - 0.3, 0.03) };
  const G = carGeoCache[k];
  put('carpaint', paint, G.body, f.m(0, 0, 0), c);
  put('glass', glass, G.cab, f.m(0, 0, 0));
  // roof panel and pillars in body colour
  const rf = P.cab[1], rb = P.cab[2], rl = rf[0] - rb[0];
  put('carpaint', paint, box(rl + 0.1, 0.05, P.w - 0.34), f.m((rf[0] + rb[0]) / 2, Math.max(rf[1], rb[1]) + 0.03, 0), c);
  const pil = (a, b, lz) => { const p0 = f.at(a[0], lz), p1 = f.at(b[0], lz); put('carpaint', paint, cyl(4), between(new V3(p0[0], a[1], p0[1]), new V3(p1[0], b[1], p1[1]), 0.045), c); };
  [-1, 1].forEach(sd => { const lz = sd * (P.w / 2 - 0.16); pil(P.cab[0], P.cab[1], lz); pil(P.cab[2], P.cab[3], lz); const mid = (P.cab[1][0] + P.cab[2][0]) / 2 - 0.1; pil([mid, P.cab[3][1]], [mid, P.cab[2][1]], lz); });
  if (type === 'pickup') { put('tire', () => pm(kc('#1a1a1a', 0.9), 0.9), box(2.2, 0.06, P.w - 0.3), f.m(-1.5, 0.9, 0)); }
  // wheels, lights, bumpers, mirrors
  const tire = () => pm(kc('#1a1a1a', 0.9), 0.9), hub = () => pm(kc('#b8bcc0', 0.9), 0.3, 0.8), r = type === 'sedan' ? 0.33 : 0.38;
  [[P.wx, 1], [P.wx, -1], [-P.wx, 1], [-P.wx, -1]].forEach(([lx, sd]) => {
    put('tire', tire, cyl(14), f.m(lx, r, sd * (P.w / 2 - 0.14), 0, Math.PI / 2, 0, r, 0.25, r));
    put('hub', hub, cyl(10), f.m(lx, r, sd * (P.w / 2 - 0.01), 0, Math.PI / 2, 0, r * 0.58, 0.03, r * 0.58));
    put('tire', tire, box(0.95, 0.06, 0.1), f.m(lx, r * 2 + 0.06, sd * (P.w / 2 - 0.03)));
  });
  const nose = P.body[2][0], tail = P.body[7] ? P.body[P.body.length - 1][0] : -nose, ly = P.body[2][1];
  const lampF = () => pm(kc('#f4f0dc', 1.0), 0.2, 0.3), lampR = () => pm(kc('#a01818', 0.95), 0.3, 0.2);
  [-1, 1].forEach(sd => {
    put('lampF', lampF, box(0.08, 0.13, 0.36), f.m(nose - 0.03, ly + 0.1, sd * (P.w / 2 - 0.3)));
    put('lampR', lampR, box(0.08, 0.15, 0.32), f.m(tail + 0.03, ly + 0.15, sd * (P.w / 2 - 0.28)));
    put('carpaint', paint, box(0.18, 0.1, 0.16), f.m(P.cab[0][0] - 0.1, P.cab[0][1] + 0.05, sd * (P.w / 2 + 0.02)), c);
  });
  put('tire', tire, box(0.16, 0.22, P.w - 0.06), f.m(nose + 0.02, 0.42, 0)); put('tire', tire, box(0.16, 0.22, P.w - 0.06), f.m(tail - 0.02, 0.45, 0));
  f.col(col, 0, 0, Math.abs(nose - tail) + 0.1, P.w, P.cab[2][1]);
  return true;
};

/* ---------- plants: leafy trees, pines, palms and bushes ----------
   A tree is a bark skeleton (a trunk that forks into limbs and branches) inside a crown of leaf cards. The cards are
   drawn both ways round with normals that point out of the crown, so it lights as one soft mass, and vertex colours
   shade its inside and underside. Each plant takes its random numbers from the spot it stands on, so moving or adding
   one leaves the rest of the town as it was. Plants are built last (see placePlants): one that would stand on paving,
   a curb, a step, a wall or a car moves onto open ground close by, and a bush that can't is left out. Every plant
   notes where it ended up in W.plants (the tools check it). */
let pseed = 1, PQ = [], lastCrown = null;   // lastCrown: the crown of the plant just built (centre, radii), for the checks
const prn = () => (pseed = (pseed * 16807) % 2147483647) / 2147483647;
const pr = (a, b) => a + prn() * (b - a);
const seedAt = (x, z, k = 1) => { pseed = Math.abs(Math.round(x * 97) * 7919 + Math.round(z * 89) * 104729 + k * 1299709) % 2147483646 + 1; prn(); prn(); };
W.hooks.begin.push(() => { PQ = []; W.plantsLeftOut = 0; });
// a plant waits in the queue: kind, foot (x, z), trunk or bush radius r, height of what it stands on, how to build it there
const queue = (k, x, z, r, y0, build) => { PQ.push({ k, x, z, r, y0: y0 || 0, build }); return true; };

const barkMat = () => texMat('bark', [0.8, 1.6], new T.Color(0.74, 0.8, 0.88));
function limb(p0, dir, L, r0, r1, sides = 6) {   // a tapered limb from p0 along dir; returns its end
  const p1 = p0.clone().addScaledVector(dir, L);
  const g = new T.CylinderGeometry(r1, r0, 1, sides, 1, true), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(0.6, r0 * 6.3), uv.getY(i) * L);
  put('bark', barkMat, g, between(p0, p1, 1));
  return p1;
}
const bend = (dir, spread, up) => new V3(dir.x + pr(-spread, spread), dir.y + up + pr(-spread, spread) * 0.5, dir.z + pr(-spread, spread)).normalize();

// foliage textures: leaves drawn into a clear canvas, lit from above. o: canvas size, leaf count, length (px) and
// width (share of length) ranges, twiglets under the leaves, a midrib, and the colour for a given light
function foliageTex(key, o) {
  return ctex(key, o.size, o.size, (x, w, h) => {
    x.clearRect(0, 0, w, h); x.lineCap = 'round';
    const c0 = w / 2, R = w * 0.47;
    for (let k = 0; k < (o.twigs || 0); k++) {
      let px = c0 + (Math.random() - 0.5) * w * 0.3, py = c0 + (Math.random() - 0.5) * w * 0.3, a = Math.random() * Math.PI * 2;
      x.strokeStyle = 'rgb(58,46,36)';
      for (let s = 0; s < 5; s++) { const nx = px + Math.cos(a) * w * 0.06, ny = py + Math.sin(a) * w * 0.06; x.lineWidth = Math.max(0.8, 2.4 - s * 0.4); x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke(); px = nx; py = ny; a += (Math.random() - 0.5) * 0.7; }
    }
    for (let i = 0; i < o.n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.pow(Math.random(), 0.62) * R, px = c0 + Math.cos(a) * r, py = c0 + Math.sin(a) * r * 0.94;
      const lit = Math.max(0, Math.min(1, 0.7 - (py - c0) / (h * 0.85) + (Math.random() - 0.5) * 0.55));
      const [cr, cg, cb] = o.col(lit), L = o.L[0] + Math.random() * (o.L[1] - o.L[0]), wd = L * (o.w[0] + Math.random() * (o.w[1] - o.w[0]));
      x.save(); x.translate(px, py); x.rotate(a + (Math.random() - 0.5) * 1.8);
      x.fillStyle = `rgb(${cr | 0},${cg | 0},${cb | 0})`;
      x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(L * 0.42, -wd, L, 0); x.quadraticCurveTo(L * 0.42, wd, 0, 0); x.fill();
      if (o.rib) { x.strokeStyle = 'rgba(20,30,10,0.25)'; x.lineWidth = 0.7; x.beginPath(); x.moveTo(1, 0); x.lineTo(L * 0.85, 0); x.stroke(); }
      x.restore();
    }
  }, { wrap: false });
}
const leafTex = () => foliageTex('leaf2', { size: 512, n: 1300, L: [15, 25], w: [0.27, 0.38], twigs: 16, rib: true,
  col: lit => { const g = 52 + 96 * lit; return [g * (0.5 + Math.random() * 0.16), g, g * (0.28 + Math.random() * 0.12)]; } });
const bushTex = () => foliageTex('bush2', { size: 256, n: 1000, L: [7, 12], w: [0.3, 0.42],
  col: lit => { const g = 42 + 84 * lit; return [g * (0.46 + Math.random() * 0.14), g, g * (0.3 + Math.random() * 0.1)]; } });
function needleTex() {   // a pine bough seen from the side: a twig from the left edge to the tip, side twigs, tufts of needles
  return ctex('needles', 256, 128, (x, w, h) => {
    x.clearRect(0, 0, w, h); x.lineCap = 'round';
    const m = h / 2, stems = [[0, m, w * 0.97, m + (Math.random() - 0.5) * 8]];
    for (let i = 0; i < 7; i++) { const sx = w * (0.18 + i * 0.1), sg = i % 2 ? 1 : -1; stems.push([sx, m, sx + w * 0.2, m + sg * h * (0.26 + Math.random() * 0.1)]); }
    stems.forEach(([x0, y0, x1, y1], si) => { x.strokeStyle = '#4a3a2c'; x.lineWidth = si ? 1.4 : 2.6; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); });
    stems.forEach(([x0, y0, x1, y1], si) => {
      const L = Math.hypot(x1 - x0, y1 - y0), n = Math.floor(L / 2.2), ang = Math.atan2(y1 - y0, x1 - x0);
      for (let k = 0; k < n; k++) {
        const t = k / n, px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t, env = Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.95)) * (si ? 0.8 : 1);
        for (let q = 0; q < 3; q++) {
          const a = ang + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.9), len = (8 + Math.random() * 12) * (0.5 + env * 0.6), g = 36 + Math.random() * 52;
          x.strokeStyle = `rgb(${g * 0.58 | 0},${g | 0},${g * 0.62 | 0})`; x.lineWidth = 1.1;
          x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len); x.stroke();
        }
      }
    });
  }, { wrap: false });
}
const foliage = (tex, k, alpha = 0.5) => () => new T.MeshStandardMaterial({ map: tex(), alphaTest: alpha, roughness: 0.85, vertexColors: true, color: kc('#ffffff', k) });
const leafMat = foliage(leafTex, 0.84), bushMat = foliage(bushTex, 0.86), needleMat = foliage(needleTex, 0.92, 0.42);

// leaf cards, both windings on the same four corners. add(): centre c, height sz, width sz * sx, turned by q; the normals
// point from O (lifted by lift) through each corner; col is the vertex colour
function Cards() {
  const P = [], N = [], U = [], C = [], I = [], ax = new V3(), ay = new V3(), p = new V3(), n = new V3();
  return {
    add(c, sz, q, O, lift, col, sx = 1) {
      ax.set(sz * sx / 2, 0, 0).applyQuaternion(q); ay.set(0, sz / 2, 0).applyQuaternion(q);
      const v0 = P.length / 3;
      for (const [a, b, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) {
        p.copy(c).addScaledVector(ax, a).addScaledVector(ay, b); P.push(p.x, p.y, p.z);
        n.copy(p).sub(O); n.y += lift; n.normalize(); N.push(n.x, n.y, n.z); U.push(u, v); C.push(col.r, col.g, col.b);
      }
      I.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3, v0, v0 + 2, v0 + 1, v0, v0 + 3, v0 + 2);
    },
    geo() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I);
      return g;
    },
  };
}
const turn = (x, y, z, order = 'YXZ') => new T.Quaternion().setFromEuler(new T.Euler(x, y, z, order));
function clump(cards, c, k, sz, O, RY, tint, sh) {   // k leaf cards around c
  for (let j = 0; j < k; j++) {
    const cc = c.clone().add(new V3(pr(-0.5, 0.5), pr(-0.35, 0.35), pr(-0.5, 0.5)).multiplyScalar(sz * 0.45));
    cards.add(cc, pr(0.82, 1.15) * sz, turn(pr(-1.25, 1.25), pr(0, Math.PI), pr(-0.6, 0.6)), O, RY * 0.5, tint.clone().multiplyScalar(sh * pr(0.86, 1.08)));
  }
}
// a crown: clumps spread evenly (golden angle) over an ellipsoid at O with radii RX and RY, cut off underneath at
// bottom (a share of RY), with an uneven outline (lump) and a fill of darker clumps inside
function crown(cards, O, RX, RY, o) {
  const n = o.n, bot = o.bottom, lump = o.lump != null ? o.lump : 0.15, f1 = pr(1.5, 2.5), f2 = pr(2, 3.5), ph = pr(0, 6.3);
  for (let i = 0; i < n; i++) {
    const yy = 1 - (i + 0.5) / n * (1 - bot), r = Math.sqrt(Math.max(0, 1 - yy * yy)), th = i * 2.39996 + ph;
    const bump = 1 + lump * (Math.sin(th * f1 + ph) * Math.cos(yy * f2 + ph) + pr(-0.6, 0.6));
    const c = new V3(Math.cos(th) * r * RX * bump, yy * RY * pr(0.92, 1.06), Math.sin(th) * r * RX * bump).add(O);
    clump(cards, c, 3, o.sz, O, RY, o.tint, 0.6 + 0.4 * (yy - bot) / (1 - bot));
  }
  for (let i = 0; i < (o.inner || 0); i++) clump(cards, O.clone().add(new V3(pr(-0.5, 0.5) * RX, pr(-0.35, 0.4) * RY, pr(-0.5, 0.5) * RX)), 2, o.sz * 1.1, O, RY, o.tint, 0.42);
}

// leafy trees: { x, z, s (size), shape: broad (big spreading shade tree) | round (ash, maple) | oval (flowering pear),
// r (crown radius, m) }; far: a simpler crown for trees out past the map
const SHAPES = {
  broad: { rx: 6.2, ry: 0.56, th: 2.2, tr: 0.42, limbs: 5 },
  round: { rx: 3.7, ry: 0.82, th: 1.9, tr: 0.28, limbs: 4 },
  oval: { rx: 2.3, ry: 1.5, th: 1.5, tr: 0.2, limbs: 4 },
};
const TINTS = [[0.92, 1, 0.84], [0.84, 0.97, 0.8], [1.0, 1.02, 0.76], [0.86, 0.95, 0.9]];   // fresh, deep, yellow-green, blue-green
function leafy(d, x, z) {
  seedAt(x, z, 3);
  const s = d.s || 1, shape = d.shape || (s >= 1.25 ? 'broad' : ['round', 'round', 'oval'][(prn() * 3) | 0]), sp = SHAPES[shape];
  const tv = TINTS[(prn() * TINTS.length) | 0], tint = new T.Color(tv[0], tv[1], tv[2]);
  const RX = (d.r || sp.rx * s) * pr(0.9, 1.1), RY = RX * sp.ry * pr(0.9, 1.1), th = sp.th * s * pr(0.9, 1.12), tr = sp.tr * Math.max(s, RX / sp.rx) * pr(0.9, 1.1);
  const O = new V3(x + pr(-0.3, 0.3), th + RY * 0.95, z + pr(-0.3, 0.3)), lean = new V3(O.x - x, th * 3, O.z - z).normalize();
  limb(new V3(x, -0.05, z), UP, 0.5, tr * 1.5, tr * 1.02, 8);   // the root flare
  const fork = limb(new V3(x, 0.4, z), lean, th - 0.4, tr, tr * 0.8, 8);
  const cards = Cards(), nl = sp.limbs + (prn() < 0.5 ? 1 : 0), az0 = pr(0, 6.3), sz = 1.5 + 0.22 * RX;
  for (let i = 0; i < nl; i++) {
    const az = az0 + i / nl * Math.PI * 2 + pr(-0.3, 0.3), reach = RX * pr(0.45, 0.62);
    const tgt = new V3(O.x + Math.cos(az) * reach, O.y + pr(-0.15, 0.35) * RY, O.z + Math.sin(az) * reach), d1 = tgt.clone().sub(fork), L1 = d1.length();
    const e1 = limb(fork, d1.normalize(), L1, tr * 0.62, tr * 0.28, 6);
    if (d.far) continue;
    for (let j = 0; j < 2 + (prn() < 0.5 ? 1 : 0); j++) {
      const e2 = limb(e1, bend(new V3(Math.cos(az), 0.5, Math.sin(az)).normalize(), 0.55, 0.1), RX * pr(0.28, 0.42), tr * 0.26, tr * 0.08, 5);
      clump(cards, e2, 2, sz * 0.9, O, RY, tint, 0.85);
    }
  }
  const area = 2 * Math.PI * RX * (RX + RY), n = Math.max(14, Math.round(area / (sz * sz) * (d.far ? 0.6 : 1)));
  crown(cards, O, RX, RY, { n, sz, tint, bottom: shape === 'oval' ? -0.75 : -0.5, inner: Math.round(n / 6) });
  put('leaf', leafMat, cards.geo(), null);
  lastCrown = [O.x, O.y, O.z, RX, RY];
}

// pines (Afghan and Aleppo pines are common here): a straight trunk and whorls of drooping boughs, shorter toward the top
function pine(d, x, z) {
  seedAt(x, z, 5);
  const s = d.s || 1, H = pr(8.5, 10.5) * s, h0 = 1.5 * s, Rb = pr(2.3, 2.8) * s, tint = new T.Color(pr(0.85, 0.95), 1, pr(0.88, 1.0));
  limb(new V3(x, -0.05, z), UP, 0.4, 0.42 * s, 0.3 * s, 8);
  limb(new V3(x, 0.3, z), new V3(pr(-0.02, 0.02), 1, pr(-0.02, 0.02)).normalize(), H - 0.3, 0.3 * s, 0.05 * s, 8);
  const cards = Cards();
  for (let y = h0; y < H; y += pr(0.42, 0.6) * s) {
    const t = (y - h0) / (H - h0), R = Rb * Math.pow(1 - t, 0.85) + 0.3 * s, nb = Math.max(3, Math.round(4 + 3 * (1 - t))), az0 = pr(0, 6.3);
    for (let i = 0; i < nb; i++) {
      const az = az0 + i / nb * Math.PI * 2 + pr(-0.25, 0.25), droop = pr(0.15, 0.4) * (1 - t * 0.6), L = R * pr(0.85, 1.1);
      const dir = new V3(Math.cos(az) * Math.cos(droop), -Math.sin(droop), Math.sin(az) * Math.cos(droop));
      const c = new V3(x, y, z).addScaledVector(dir, L / 2), O = new V3(x, y - 0.4, z), sh = 0.55 + 0.45 * t + pr(-0.05, 0.05);
      if (L > 0.9) limb(new V3(x, y, z), dir, L * 0.55, 0.06 * s, 0.02 * s, 3);
      // two crossed boughs: one lying nearly flat, one standing up, both drooping toward the tip
      cards.add(c, L * 0.62, turn(Math.PI / 2 + pr(-0.3, 0.3), -az, -droop, 'YZX'), O, 0.6, tint.clone().multiplyScalar(sh), 1.6);
      cards.add(c, L * 0.5, turn(pr(-0.3, 0.3), -az, -droop, 'YZX'), O, 0.6, tint.clone().multiplyScalar(sh * 0.92), 1.9);
    }
  }
  put('needle', needleMat, cards.geo(), null);
  lastCrown = [x, (h0 + H) / 2, z, Rb * 0.8, (H - h0) / 2];
}

// bushes: a dark lumpy core inside a ball of small-leaved cards
let bushCore = null;
const bushCoreMat = () => pm(kc('#2f4426', 0.75), 0.95, 0, { vc: true });
function bushAt(x, z, s, y0) {
  seedAt(x, z, 7);
  if (!bushCore) {
    bushCore = new T.IcosahedronGeometry(1, 1); const p = bushCore.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 0.82 + 0.3 * Math.abs(Math.sin(p.getX(i) * 4.1 + p.getY(i) * 3.3) * Math.cos(p.getZ(i) * 3.7)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
    bushCore = bushCore.toNonIndexed(); bushCore.computeVertexNormals();
  }
  const O = new V3(x, y0 + s * 0.48, z), RX = s * 0.95, RY = s * 0.62, tint = new T.Color(pr(0.85, 1.0), pr(0.95, 1.05), pr(0.8, 0.95));
  put('bushcore', bushCoreMat, bushCore, M(x, O.y - s * 0.05, z, pr(0, 6), 0, 0, s * 0.8, s * 0.6, s * 0.8), tint.clone().multiplyScalar(0.8));
  const cards = Cards(), n = Math.round(9 + 7 * s);
  for (let i = 0; i < n; i++) {
    const yy = 1 - (i + 0.5) / n * 1.45, r = Math.sqrt(Math.max(0, 1 - yy * yy)), th = i * 2.39996;
    const c = new V3(Math.cos(th) * r * RX * pr(0.75, 0.95), yy * RY * 0.85, Math.sin(th) * r * RX * pr(0.75, 0.95)).add(O);
    cards.add(c, s * pr(0.75, 1.0), turn(pr(-1.3, 1.3), pr(0, Math.PI), pr(-0.6, 0.6)), O, RY * 0.6, tint.clone().multiplyScalar(0.62 + 0.38 * (yy + 0.45) / 1.45));
  }
  put('bushleaf', bushMat, cards.geo(), null);
}

// palms: date palms (feather fronds) and, with fan: true, Mexican fan palms like the one in front of the corner house
function frondTex() {
  return ctex('frond2', 512, 128, (x, w, h) => {
    x.clearRect(0, 0, w, h); x.lineCap = 'round';
    const m = h / 2;
    for (let i = 10; i < w - 6; i += 3.2) {
      const t = i / w, L = (m - 3) * Math.sin(Math.PI * Math.min(1, t * 1.04) * 0.92 + 0.08) * (0.82 + Math.random() * 0.18);
      for (const sg of [-1, 1]) {
        const g = 66 + Math.random() * 46; x.strokeStyle = `rgb(${g * 0.62 | 0},${g | 0},${g * 0.36 | 0})`; x.lineWidth = 2.6 * (1 - t * 0.45);
        x.beginPath(); x.moveTo(i, m); x.quadraticCurveTo(i + L * 0.22, m + sg * L * 0.55, i + L * 0.4, m + sg * L); x.stroke();
      }
    }
    x.fillStyle = '#6b6a3a'; x.beginPath(); x.moveTo(0, m - 3); x.lineTo(w, m - 0.6); x.lineTo(w, m + 0.6); x.lineTo(0, m + 3); x.closePath(); x.fill();
  }, { wrap: false });
}
function fanTex() {   // a fan leaf: pleated segments from the stalk, split at the tips
  return ctex('fanleaf', 512, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h, R = h * 0.98, S = 36;
    for (let i = 0; i < S; i++) {
      const a0 = Math.PI + i / S * Math.PI, a1 = Math.PI + (i + 1) / S * Math.PI, am = (a0 + a1) / 2, split = 0.6 + Math.random() * 0.14, g = 62 + Math.random() * 38 + (i % 2) * 16;
      x.fillStyle = `rgb(${g * 0.6 | 0},${g | 0},${g * 0.42 | 0})`;
      x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a0) * R * split, cy + Math.sin(a0) * R * split);
      x.lineTo(cx + Math.cos(am) * R, cy + Math.sin(am) * R); x.lineTo(cx + Math.cos(a1) * R * split, cy + Math.sin(a1) * R * split); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(30,40,15,0.35)'; x.lineWidth = 1; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a0) * R * split, cy + Math.sin(a0) * R * split); x.stroke();
    }
    x.fillStyle = '#8b8550'; x.beginPath(); x.arc(cx, cy, 14, Math.PI, Math.PI * 2); x.fill();
  }, { wrap: false });
}
const palmLeaf = (tex, dead) => () => { const m = new T.MeshStandardMaterial({ map: tex(), alphaTest: 0.4, side: T.DoubleSide, roughness: 0.85, color: dead ? kc('#b08a5a', 0.85) : kc('#ffffff', 0.9) }); m.userData.noShadow = true; return m; };
const frondMat = palmLeaf(frondTex, false), frondDeadMat = palmLeaf(frondTex, true), fanMat = palmLeaf(fanTex, false), fanDeadMat = palmLeaf(fanTex, true);
const palmTrunk = () => {
  const t = ctex('palmbark', 64, 128, (x, w, h) => {
    x.fillStyle = '#4b4035'; x.fillRect(0, 0, w, h);
    for (let y = -8; y < h + 8; y += 10) for (let k = 0; k < 4; k++) {
      const cx = k * 16 + (y / 10 % 2 ? 8 : 0), v = 96 + Math.random() * 34;
      x.fillStyle = `rgba(${v},${v * 0.86},${v * 0.7},0.9)`;
      x.beginPath(); x.moveTo(cx - 9, y); x.quadraticCurveTo(cx, y + 16, cx + 9, y); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(25,18,10,0.6)'; x.lineWidth = 1.5; x.stroke();
    }
  });
  return new T.MeshStandardMaterial({ map: t, roughness: 0.95, color: kc('#ffffff', 0.66) });
};
function palmSeg(a, b, ra, rb) {
  const L = a.distanceTo(b), g = new T.CylinderGeometry(rb, ra, 1, 10, 1, true), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * L / 1.2);
  put('palmtrunk', palmTrunk, g, between(a, b, 1));
}
function frond(top, az, el0, len, sc, dead) {   // a feather frond: a bending midrib with leaflets rising from it in a shallow V
  const segs = 7, side = new V3(-Math.sin(az), 0, Math.cos(az)), pts = [top.clone()], fold = 0.42;
  let p = top.clone(), el = el0;
  for (let k = 0; k < segs; k++) { el -= dead ? 0.12 : 0.2 + 0.05 * k / segs; p = p.clone().add(new V3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).multiplyScalar(len / segs)); pts.push(p); }
  const P = [], U = [];
  for (let k = 0; k < segs; k++) {
    const a = pts[k], b = pts[k + 1], wa = 0.62 * sc * Math.sin(Math.PI * (k / segs) * 0.92 + 0.12), wb = 0.62 * sc * Math.sin(Math.PI * ((k + 1) / segs) * 0.92 + 0.12), u0 = k / segs, u1 = (k + 1) / segs;
    for (const sg of [1, -1]) {
      const ea = a.clone().addScaledVector(side, sg * wa * Math.cos(fold)), eb = b.clone().addScaledVector(side, sg * wb * Math.cos(fold));
      ea.y += wa * (Math.sin(fold) - 0.22); eb.y += wb * (Math.sin(fold) - 0.22);
      const vE = sg > 0 ? 0 : 1;
      [[a, u0, 0.5], [ea, u0, vE], [eb, u1, vE], [a, u0, 0.5], [eb, u1, vE], [b, u1, 0.5]].forEach(([q, u, v]) => { P.push(q.x, q.y, q.z); U.push(u, v); });
    }
  }
  const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.Float32BufferAttribute(P, 3)); fg.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); fg.computeVertexNormals();
  put(dead ? 'frondDead' : 'frond', dead ? frondDeadMat : frondMat, fg, null);
}
function fanLeaf(top, az, el, sc, dead) {   // a fan leaf on its long stalk: pleated spokes over half a circle, the tips hanging down
  const dir = new V3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)), C = limb(top, dir, (dead ? 0.45 : pr(1.0, 1.45)) * sc, 0.05 * sc, 0.03 * sc, 4);
  const be = Math.max(-1.5, el - (dead ? 0.3 : pr(0.25, 0.5))), f = new V3(Math.cos(az) * Math.cos(be), Math.sin(be), Math.sin(az) * Math.cos(be)), sd = new V3(-Math.sin(az), 0, Math.cos(az)), nv = new V3().crossVectors(f, sd).normalize();
  const R = pr(0.95, 1.2) * sc * (dead ? 0.8 : 1), S = 12, rings = [0, 0.5, 1], V = [];
  for (let j = 0; j <= S; j++) {
    const t = j / S, ph = (t - 0.5) * Math.PI * (dead ? 0.7 : 1), A = Math.PI + t * Math.PI, pleat = (j % 2 ? 1 : -1) * 0.06 * R;
    V.push(rings.map(rho => {
      const q = C.clone().addScaledVector(f, Math.cos(ph) * R * rho).addScaledVector(sd, Math.sin(ph) * R * rho).addScaledVector(nv, pleat * rho);
      q.y -= (dead ? 0.6 : 0.28) * R * rho * rho;
      return [q, 0.5 + 0.49 * rho * Math.cos(A), -0.98 * rho * Math.sin(A)];
    }));
  }
  const P = [], U = [], tri = (...vs) => vs.forEach(([q, u, v]) => { P.push(q.x, q.y, q.z); U.push(u, v); });
  for (let j = 0; j < S; j++) { tri(V[j][0], V[j][1], V[j + 1][1]); tri(V[j][1], V[j][2], V[j + 1][2]); tri(V[j][1], V[j + 1][2], V[j + 1][1]); }
  const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.Float32BufferAttribute(P, 3)); fg.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); fg.computeVertexNormals();
  put(dead ? 'fanDead' : 'fan', dead ? fanDeadMat : fanMat, fg, null);
}
function palmAt(d, x, z) {
  seedAt(x, z, 9);
  const H = d.h || pr(6, 9), sc = Math.min(1, 0.35 + H / 9), fan = !!d.fan, base = new V3(x, 0, z), lean = new V3(pr(-0.07, 0.07), 1, pr(-0.07, 0.07)).normalize();
  const r0 = (fan ? 0.3 : 0.27) * sc, r1 = (fan ? 0.25 : 0.2) * sc, mid = base.clone().addScaledVector(lean, H * 0.5);
  const lean2 = lean.clone().add(new V3(pr(-0.06, 0.06), 0, pr(-0.06, 0.06))).normalize(), top = mid.clone().addScaledVector(lean2, H * 0.5);
  palmSeg(new V3(x, -0.05, z), new V3(x, 0.35, z), r0 * 1.5, r0 * 1.12);   // the foot
  palmSeg(new V3(x, 0.3, z), mid, r0 * 1.12, r0 * 0.96); palmSeg(mid, top, r0 * 0.96, r1);
  palmSeg(top.clone().addScaledVector(lean2, -0.35), top.clone().addScaledVector(lean2, 0.4), r1 * 1.3, r1 * 1.55);   // leaf bases
  if (fan) {   // a big round head of fans that spread and droop, over a shaggy skirt of dead leaves hanging against the trunk
    const fs = Math.max(sc, 0.95);
    for (let i = 0; i < 36; i++) fanLeaf(top, i * 2.39996 + pr(-0.15, 0.15), i < 5 ? pr(-1.3, -1.0) : pr(-0.6, 1.15), fs, i < 5);
    for (let i = 0; i < 14; i++) {
      const az = i * 2.39996 + pr(-0.2, 0.2), p = top.clone().addScaledVector(lean2, -pr(0.25, 1.1));
      p.x += Math.cos(az) * r1 * 1.45; p.z += Math.sin(az) * r1 * 1.45;
      fanLeaf(p, az, pr(-1.35, -1.2), fs * 0.8, true);
    }
  } else {
    for (let i = 0; i < 24; i++) {
      const tier = i % 3, dead = i % 8 === 7, el0 = dead ? pr(-1.2, -0.9) : tier === 0 ? pr(0.8, 1.15) : tier === 1 ? pr(0.3, 0.7) : pr(-0.15, 0.25);
      frond(top, i * 2.39996 + pr(-0.12, 0.12), el0, (dead ? 2.4 : tier === 0 ? 2.5 : 3.1) * sc * pr(0.9, 1.1), sc, dead);
    }
  }
  lastCrown = fan ? [top.x, top.y, top.z, 2.3 * Math.max(sc, 0.95), 1.3] : [top.x, top.y, top.z, 2.8 * sc, 1.2 * sc];
  return H;
}

/* ---------- the map's plant kinds: they wait in the queue and are built last ---------- */
const tree = shape => (d, g, anim, col) => queue('tree', d.x, d.z, 0.45 * (d.s || 1), 0, (x, z) => {
  leafy(shape ? Object.assign({ shape }, d) : d, x, z); const w = 0.8 * (d.s || 1); col({ x, z, w, d: w, h: 4 });
});
W.kinds.bare = tree(null);          // bare: the old winter trees, now in leaf
W.kinds.shade = tree('broad');
W.kinds.pine = (d, g, anim, col) => queue('pine', d.x, d.z, 0.4 * (d.s || 1), 0, (x, z) => { pine(d, x, z); col({ x, z, w: 0.6, d: 0.6, h: 5 }); });
W.kinds.palm = (d, g, anim, col) => {
  if (d.bed) W.kinds.bed({ x: d.x, z: d.z, r: d.bed, k: 'mulch', y: d.bedY || 0 });   // a round planter cut into paving (or a deck at bedY)
  return queue('palm', d.x, d.z, 0.35, 0, (x, z) => { const H = palmAt(d, x, z); col({ x, z, w: 0.5, d: 0.5, h: H }); });
};
function shrub(x, z, s, y0 = 0) { queue('bush', x, z, 0.85 * s, y0, (x2, z2) => bushAt(x2, z2, s, y0)); }
W.kinds.shrub = d => { shrub(d.x, d.z, d.s || 0.8, d.y || 0); return true; };

// what lies on the ground: the top of every level face under 2.2 m laid so far, hard (paving, curbs, steps, wall feet,
// cars) or soft (lawn pads, soil, beds), on a 25 cm grid. Returns at(x, z): 0 open ground, 1 soft, 2 hard
const SOFT = /^(padlawn|soil|bed\w*|rockbed)$/;
function groundMap() {
  const tiles = new Map(), C = 0.25, TS = 32, va = new V3(), vb = new V3(), vc = new V3(), bb = new T.Box3();
  const tile = (tx, tz) => { const k = tx * 100003 + tz; let t = tiles.get(k); if (!t) tiles.set(k, t = { y: new Float32Array(TS * TS).fill(-9), s: new Uint8Array(TS * TS) }); return t; };
  for (const key in B) {
    const soft = SOFT.test(key) ? 1 : 2;
    for (const { g, m } of B[key].parts) {
      if (!g.boundingBox) g.computeBoundingBox();
      bb.copy(g.boundingBox); if (m) bb.applyMatrix4(m);
      if (bb.isEmpty() || bb.min.y > 2.2) continue;
      const pos = g.attributes.position, idx = g.index ? g.index.array : null, nt = idx ? idx.length : pos.count;
      for (let t = 0; t + 2 < nt; t += 3) {
        va.fromBufferAttribute(pos, idx ? idx[t] : t); vb.fromBufferAttribute(pos, idx ? idx[t + 1] : t + 1); vc.fromBufferAttribute(pos, idx ? idx[t + 2] : t + 2);
        if (m) { va.applyMatrix4(m); vb.applyMatrix4(m); vc.applyMatrix4(m); }
        if (Math.max(va.y, vb.y, vc.y) > 2.2) continue;
        const ax = vb.x - va.x, ay = vb.y - va.y, az = vb.z - va.z, bx = vc.x - va.x, by = vc.y - va.y, bz = vc.z - va.z, cr = ax * bz - az * bx, nx = ay * bz - az * by, nz = ax * by - ay * bx;
        if (Math.abs(cr) < 1e-6 || cr * cr < 0.36 * (cr * cr + nx * nx + nz * nz)) continue;   // only faces that lie close to level
        const y = (va.y + vb.y + vc.y) / 3;
        const x0 = Math.floor(Math.min(va.x, vb.x, vc.x) / C), x1 = Math.floor(Math.max(va.x, vb.x, vc.x) / C), z0 = Math.floor(Math.min(va.z, vb.z, vc.z) / C), z1 = Math.floor(Math.max(va.z, vb.z, vc.z) / C);
        for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
          const px = (ix + 0.5) * C - va.x, pz = (iz + 0.5) * C - va.z, u = (px * bz - bx * pz) / cr, v = (ax * pz - az * px) / cr;
          if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
          const tx = Math.floor(ix / TS), tz = Math.floor(iz / TS), tl = tile(tx, tz), ci = ix - tx * TS + (iz - tz * TS) * TS;
          if (y > tl.y[ci]) { tl.y[ci] = y; tl.s[ci] = soft; }
        }
      }
    }
  }
  return (x, z) => { const ix = Math.floor(x / C), iz = Math.floor(z / C), tx = Math.floor(ix / TS), tz = Math.floor(iz / TS), tl = tiles.get(tx * 100003 + tz); return tl ? tl.s[ix - tx * TS + (iz - tz * TS) * TS] : 0; };
}
// build the queued plants where they can stand: on open ground, a lawn, a bed or a planter; never on paving
function placePlants() {
  if (!PQ.length) return;
  const at = groundMap(), q = PQ; PQ = [];
  const ok = (x, z, r) => { if (at(x, z) === 2) return false; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; if (at(x + Math.cos(a) * r, z + Math.sin(a) * r) === 2) return false; } return true; };
  for (const p of q) {
    let x = p.x, z = p.z;
    if (p.y0 < 0.05 && !ok(x, z, p.r)) {   // raised planters are left as they are
      let found = null; const max = p.k === 'bush' ? 1.6 : 2.0;
      for (let rad = 0.15; rad <= max && !found; rad += 0.15) for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, cx = x + Math.cos(a) * rad, cz = z + Math.sin(a) * rad; if (ok(cx, cz, p.r)) { found = [cx, cz]; break; } }
      if (found) [x, z] = found;
      else if (p.k === 'bush') { W.plantsLeftOut = (W.plantsLeftOut || 0) + 1; console.info('bush left out', x.toFixed(1), z.toFixed(1)); continue; }
      else console.warn('plant on paving', p.k, x.toFixed(1), z.toFixed(1));
    }
    plant(p.k, x, z, p.r, p.y0); const rec = W.plants && W.plants[W.plants.length - 1];
    lastCrown = null; p.build(x, z); if (rec && lastCrown) rec.crown = lastCrown.map(v => +v.toFixed(2));
  }
}

/* ---------- landscaped beds: gravel or bark mulch inside a low concrete edging; an island in a parking lot gets a full curb ---------- */
function gravelTex() {
  return ctex('gravel', 256, 256, (x, w, h) => {
    x.fillStyle = '#9c8a74'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const px = Math.random() * w, py = Math.random() * h, r = 1.5 + Math.random() * 3.2, v = Math.random(), k = 0.75 + Math.random() * 0.35;
      const c = v < 0.45 ? [196, 178, 150] : v < 0.75 ? [168, 140, 112] : v < 0.92 ? [140, 128, 118] : [120, 84, 62];
      x.fillStyle = 'rgba(40,30,20,0.35)'; x.beginPath(); x.ellipse(px + 0.8, py + 1, r, r * 0.75, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = `rgb(${c[0] * k | 0},${c[1] * k | 0},${c[2] * k | 0})`; x.beginPath(); x.ellipse(px, py, r, r * 0.75, Math.random() * 3, 0, Math.PI * 2); x.fill();
    }
  });
}
const BEDS = {
  gravel: () => { const t = gravelTex(); t.repeat.set(1.25, 1.25); const m = new T.MeshStandardMaterial({ map: t, roughness: 0.95, color: kc('#ffffff', 0.78) }); m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -6; return m; },
  mulch: () => texMat('mulch', 1.5, kc('#ffffff', 1.0), { layer: 3 }),
};
// { pts (outline) | x, z, r (round), k: gravel | mulch, smooth (round the outline off), edge: false (no edging), raised (curb height, m),
//   y (what it sits on, m: a planter cut into a raised deck) }
W.kinds.bed = d => {
  const k = BEDS[d.k] ? d.k : 'gravel', raised = d.raised || 0, y0 = d.y || 0, y = y0 + (raised ? raised - 0.025 : 0.03);
  let pts = d.pts;
  if (!pts) { pts = []; const n = Math.max(12, Math.round(d.r * 14)); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push([d.x + Math.cos(a) * d.r, d.z + Math.sin(a) * d.r]); } }
  else if (d.smooth) pts = new T.CatmullRomCurve3(pts.map(([x, z]) => new V3(x, 0, z)), true, 'centripetal').getPoints(pts.length * 6).slice(0, -1).map(v => [v.x, v.z]);
  const gg = new T.ShapeGeometry(new T.Shape(pts.map(([x, z]) => new T.Vector2(x, -z)))); gg.rotateX(-Math.PI / 2);
  put('bed' + k, BEDS[k], gg, M(0, y, 0));
  if (d.edge !== false) {
    const eh = raised || 0.09, ew = raised ? 0.16 : 0.11;
    for (let i = 0; i < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length], L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.01) continue;
      put('curb', curbMat, box(L + ew * 0.5, eh, ew), frame((x0 + x1) / 2, (z0 + z1) / 2, Math.atan2(z1 - z0, x1 - x0) / D2R).m(0, y0 + eh / 2, 0));
    }
  }
  return true;
};


/* ---------- glass sunroom on the pool side of the clubhouse: kick wall, glass, white mullions, low brown roof ---------- */
W.kinds.sunroom = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), w = d.w, dp = d.d, h = d.h || 3, kick = 0.55, gh = h - kick - 0.2, wt = kc('#f0ebe2', 0.6);
  const glass = () => pm(kc('#33444f', 0.75), 0.06, 0.75, { env: true });
  put('stucco', stuccoMat, box(w, kick, 0.24), f.m(0, kick / 2, dp / 2 - 0.12), wt);
  [-1, 1].forEach(sx => put('stucco', stuccoMat, box(0.24, kick, dp), f.m(sx * (w / 2 - 0.12), kick / 2, 0), wt));
  put('sunglass', glass, box(w - 0.3, gh, 0.04), f.m(0, kick + gh / 2, dp / 2 - 0.12));
  [-1, 1].forEach(sx => put('sunglass', glass, box(0.04, gh, dp - 0.3), f.m(sx * (w / 2 - 0.12), kick + gh / 2, 0)));
  const nF = Math.round(w / 1.25); for (let i = 0; i <= nF; i++) put('trim', trimMat, box(0.09, h - kick, 0.12), f.m(-w / 2 + 0.1 + i * (w - 0.2) / nF, kick + (h - kick) / 2, dp / 2 - 0.1));
  const nS = Math.round(dp / 1.25); [-1, 1].forEach(sx => { for (let i = 0; i <= nS; i++) put('trim', trimMat, box(0.12, h - kick, 0.09), f.m(sx * (w / 2 - 0.1), kick + (h - kick) / 2, -dp / 2 + 0.1 + i * (dp - 0.2) / nS)); });
  [kick + 0.04, 2.25, h - 0.1].forEach(y => { put('trim', trimMat, box(w, 0.08, 0.13), f.m(0, y, dp / 2 - 0.1)); [-1, 1].forEach(sx => put('trim', trimMat, box(0.13, 0.08, dp), f.m(sx * (w / 2 - 0.1), y, 0))); });
  put('sunin', () => pm(kc('#2b2723', 0.9), 0.95), box(w - 0.6, h - 0.2, dp - 0.6), f.m(0, (h - 0.2) / 2, -0.2));   // dim room behind the glass
  const roof = hipRoof(w + 1.0, dp + 1.0, d.pitch || 14);
  put('roof', roofMat, roof, f.m(0, h + 0.05, 0), roofCol());
  put('trim', trimMat, box(w + 1.0, 0.2, dp + 1.0), f.m(0, h - 0.02, 0));
  f.col(col, 0, 0, w, dp, h + roof.userData.hr + 0.3);
  return true;
};

/* ---------- covered BBQ: concrete pad, white posts, small tile gable roof, grill cabinet, trash can ---------- */
W.kinds.bbq = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0);
  put('padconcrete', padMat('concrete'), flatM(d.w || 6.5, d.d || 5.2), f.m(0, padY.concrete, 0));
  const sf = f.sub(d.rx || 0, d.rz || 0), RW = 3.9, RD = 3.0, H = 2.45, white = kc('#f0ebe2', 0.6);
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { put('trim', trimMat, box(0.15, H, 0.15), sf.m(a * (RW / 2 - 0.35), H / 2, b * (RD / 2 - 0.3))); sf.col(col, a * (RW / 2 - 0.35), b * (RD / 2 - 0.3), 0.18, 0.18, H); });
  [-1, 1].forEach(b => put('trim', trimMat, box(RW - 0.3, 0.22, 0.15), sf.m(0, H - 0.05, b * (RD / 2 - 0.3))));
  const roof = gableRoof(RW + 0.2, RD + 0.2, 24);
  put('roof', roofMat, roof, sf.m(0, H + 0.08, 0), roofCol()); put('trim', trimMat, roofShell(roof, 0.12), sf.m(0, H + 0.08, 0));
  [1, -1].forEach(sg => { const tri = gableTri(RD + 0.2, roof.userData.hr, 0); if (sg < 0) tri.rotateY(Math.PI); put('stucco', stuccoMat, tri, sf.m(sg * (RW / 2 - 0.1), H + 0.08, 0), white); });
  put('trim', trimMat, box(RW + 0.25, 0.14, RD + 0.25), sf.m(0, H + 0.06, 0));
  // grill cabinet: blue-grey body, black grill top with a steel hood
  put('grill', () => pm(kc('#4f6170', 0.72), 0.55, 0.35), box(1.6, 0.9, 0.75), sf.m(0, 0.45, 0));
  put('iron', blackMetal, box(1.65, 0.07, 0.8), sf.m(0, 0.93, 0));
  put('chrome', chromeMat, box(0.8, 0.28, 0.55), sf.m(-0.2, 1.1, 0));
  sf.col(col, 0, 0, 1.65, 0.8, 1.25);
  put('trashw', () => pm(kc('#e8e6e0', 0.7), 0.6), cyl(10), sf.m(1.25, 0.47, RD / 2 + 0.55, 0, 0, 0, 0.3, 0.94, 0.3));
  sf.col(col, 1.25, RD / 2 + 0.55, 0.6, 0.6, 0.94);
  return true;
};

/* ---------- putting green: peanut-shaped turf with a rock border, cups and a flag, planter island with a small palm ---------- */
function turfTex() {
  return ctex('turf', 256, 256, (x, w, h) => {
    x.fillStyle = '#3f7a48'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const v = Math.random(); x.fillStyle = v < 0.5 ? 'rgba(20,60,30,0.10)' : 'rgba(160,210,150,0.08)'; x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); }
    for (let k = 0; k < 8; k++) { x.fillStyle = `rgba(255,255,255,${k % 2 ? 0.025 : 0})`; x.fillRect(0, k * h / 8, w, h / 8); }
  });
}
W.kinds.green = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), pts = d.shape.map(([a, b]) => new V3(a, 0, b));
  const curve = new T.CatmullRomCurve3(pts, true), outline = curve.getPoints(72);
  const mk = (k, sc) => { const sh = new T.Shape(outline.map(q => new T.Vector2(q.x * sc, -q.z * sc))); const gg = new T.ShapeGeometry(sh); gg.rotateX(-Math.PI / 2); const uv = gg.attributes.uv, p = gg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), -p.getZ(i)); return gg; };
  put('greenrim', () => texMat('concrete', 2, kc('#b9b1a3', 0.62), { layer: 4 }), mk('rim', 1.07), f.m(0, 0.03, 0));
  const tm = () => { const t = turfTex().clone(); t.needsUpdate = true; t.repeat.set(1 / 3, 1 / 3); const m = new T.MeshStandardMaterial({ map: t, roughness: 0.95, color: kc('#ffffff', 0.68) }); m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -14; return m; };
  put('turf', tm, mk('turf', 1), f.m(0, 0.045, 0));
  (d.cups || []).forEach(([cx, cz], i) => {
    const cg = new T.CircleGeometry(0.09, 12); cg.rotateX(-Math.PI / 2);
    put('cup', () => pm(kc('#151515', 0.9), 0.9, 0, { layer: 7 }), cg, f.m(cx, 0.05, cz));
    if (i === 0) { put('trim', trimMat, cyl(5), f.m(cx, 0.75, cz, 0, 0, 0, 0.012, 1.5, 0.012)); put('flag', () => pm(kc('#c8302a', 0.85), 0.8, 0, { side: T.DoubleSide }), quad(0.42, 0.28), f.m(cx + 0.21, 1.33, cz)); }
  });
  if (d.island) {
    const [ix, iz, ir] = d.island, ig = new T.CircleGeometry(ir, 20); ig.rotateX(-Math.PI / 2);
    put('soil', () => pm(kc('#3b2f27', 0.8), 1), ig, f.m(ix, 0.05, iz));
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, q = f.at(ix + Math.cos(a) * ir * 0.65, iz + Math.sin(a) * ir * 0.65); shrub(q[0], q[1], rr(0.35, 0.55)); }
    const q = f.at(ix, iz); W.kinds.palm({ x: q[0], z: q[1], h: d.palmH || 2.6 }, g, anim, col);
  }
  return true;
};

/* ---------- distant neighbourhood (no colliders): simple houses on lots, streets ---------- */
// point inside a polygon of [x, z] points
const inPoly = (x, z, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
// houses beyond the map: one per lot, skipping the playable area (skip rectangle or skipPoly) and any clear rectangles (streets)
W.kinds.sprawl = d => {
  const [x0, z0, x1, z1] = d.rect, lot = d.lot || 24;
  for (let x = x0; x < x1; x += lot) for (let z = z0; z < z1; z += lot) {
    const cx = x + lot / 2, cz = z + lot / 2;
    if (d.skip) { const [ex0, ez0, ex1, ez1] = d.skip; if (cx > ex0 && cx < ex1 && cz > ez0 && cz < ez1) continue; }
    if (d.skipPoly && inPoly(cx, cz, d.skipPoly)) continue;
    if (d.clear && d.clear.some(([a0, b0, a1, b1]) => cx + 9 > a0 && cx - 9 < a1 && cz + 9 > b0 && cz - 9 < b1)) continue;
    if (Math.hypot(cx, cz) > d.r) continue;
    if (rnd() < 0.12) { if (rnd() < 0.5) W.kinds.bare({ x: cx + rr(-5, 5), z: cz + rr(-5, 5), s: rr(0.8, 1.1), far: true }, null, null, () => {}); continue; }
    const w = rr(10, 14), dd = rr(10, 13), f = frame(cx + rr(-2, 2), cz + rr(-2, 2), pick([0, 0, 90]) + rr(-3, 3));
    const tone = kc(pick(TONES), 0.6), h = rnd() < 0.6 ? 5.4 : 3.4;
    put('stucco', stuccoMat, box(w, h, dd), f.m(0, h / 2, 0), tone);
    put('roof', roofMat, hipRoof(w + 1, dd + 1, 22), f.m(0, h - 0.02, 0), roofCol());
  }
  return true;
};
W.kinds.street = d => {   // asphalt road along pts with concrete gutters along both edges
  const w = d.w || 10;
  W.kinds.path({ k: 'asphalt', w, pts: d.pts });
  if (d.gutter !== false) for (let i = 0; i + 1 < d.pts.length; i++) {
    const [x0, z0] = d.pts[i], [x1, z1] = d.pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0) / D2R, f = frame((x0 + x1) / 2, (z0 + z1) / 2, a);
    [-1, 1].forEach(sg => put('gutter', () => texMat('concrete', 2, kc('#d6d0c4', 0.62), { layer: 2 }), flatM(L + 0.3, 0.55), f.m(0, 0.017, sg * (w / 2 - 0.27))));
  }
  return true;
};
/* ---------- a closed community gate across a road: block pillars with caps and an iron gate ---------- */
W.kinds.gate = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), w = d.w || 10, h = d.h || 1.8;
  [-1, 1].forEach(sg => { const p = f.at(sg * (w / 2 + 0.35), 0); cmuWall(p[0], p[1], 0.7, 0.7, h + 0.45, d.a || 0); f.col(col, sg * (w / 2 + 0.35), 0, 0.7, 0.7, h + 0.5);
    put('lampglass', () => pm(kc('#f3e6c4', 0.45), 0.6, 0), box(0.3, 0.4, 0.3), f.m(sg * (w / 2 + 0.35), h + 0.75, 0)); });
  const a = f.at(-w / 2, 0), b = f.at(w / 2, 0); ironRun(col, a[0], a[1], b[0], b[1], h);
  put('iron', blackMetal, box(0.08, h + 0.1, 0.1), f.m(0, (h + 0.1) / 2, 0));   // the meeting stiles of the two leaves
  return true;
};

/* ---------- red cliffs and mountains around Willow Run ---------- */
W.backdrops.willow = (m, g) => {
  const ns = (a, k, ph) => Math.sin(a * k + ph) * 0.5 + 0.5, sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const bands = [new T.Color('#a5462a'), new T.Color('#c0683c'), new T.Color('#9a3f27'), new T.Color('#b85a33')];
  const cream = new T.Color('#d8c3a0'), scrub = new T.Color('#7a6c52'), blue = new T.Color('#6f7f94'), far = new T.Color(m.fog[0]);
  const geo = W.ring(170, 440, 200, 16, (a, t) => {
    const north = sm(0.05, 0.6, -Math.sin(a)), east = sm(0.3, 0.8, Math.cos(a)) * 0.6, west = sm(0.4, 0.9, Math.cos(a - 4.5));
    const hills = 5 * ns(a, 9, 1.3) * ns(a, 4, 4.1) * Math.min(1, t * 5);
    const step1 = sm(0.18, 0.26, t) * (26 + 14 * ns(a, 7, 2.2)), step2 = sm(0.55, 0.63, t) * (30 + 20 * ns(a, 5, 0.7));
    const mesa = (step1 + step2) * Math.max(north, east) * (0.75 + 0.25 * ns(a, 31, 5.0));
    const mtn = t > 0.5 ? (70 + 60 * ns(a, 3, 0.4)) * Math.pow(ns(a, 13, 1.1) * 0.6 + ns(a, 29, 2.6) * 0.4, 1.4) * sm(0.5, 0.85, t) * west : 0;
    return hills + Math.max(mesa, mtn) - 0.05;
  }, (y, t, a) => {
    const west = Math.max(0, Math.cos(a - 4.5));
    let c;
    if (west > 0.45 && t > 0.5 && y > 20) c = blue.clone().lerp(cream, Math.min(0.25, Math.max(0, (y - 110) / 60)));
    else if (y > 8) c = (y > 48 ? cream : bands[Math.floor(y / 6) % 4]).clone();
    else c = scrub.clone().lerp(bands[0], y / 10);
    return c.multiplyScalar(0.46).lerp(far.clone().multiplyScalar(0.7), Math.min(0.38, 0.06 + t * 0.34));
  });
  W.mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false }), g, false).receiveShadow = false;
  // the big dark volcanic hill to the north-east: a long flat-topped ridge with a separate butte at its north end
  {
    const L = 280, Wd = 160, hg = new T.PlaneGeometry(2 * L, 2 * Wd, 96, 48); hg.rotateX(-Math.PI / 2);
    const p = hg.attributes.position, cols = [], st = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    const mesas = [[40, 0, 215, 140, 52], [-178, -12, 80, 75, 44]];   // centre x, z, half-length, half-width, height (local to the ridge)
    const dark = new T.Color('#3b3430'), rock = new T.Color('#4b4038'), scrub = new T.Color('#6a604a'), haze = new T.Color(m.fog[0]);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let y = 0;
      mesas.forEach(([cx, cz, a, b2, H]) => {
        const ang = Math.atan2(z - cz, x - cx), e = Math.hypot((x - cx) / a, (z - cz) / b2) * (1 + 0.07 * Math.sin(ang * 5 + cx) + 0.04 * Math.sin(ang * 13 + 1.7));
        y = Math.max(y, H * (1 - st(0.4, 1.0, e)) * (1 + 0.025 * Math.sin(x * 0.11) * Math.cos(z * 0.13)));
      });
      p.setY(i, y - 0.6);
      const r = Math.sin(x * 0.37 + z * 0.11) * Math.cos(z * 0.41 - x * 0.07), f = y / 52;
      const c = (f < 0.12 ? scrub.clone().lerp(dark, f / 0.12) : r > 0.4 ? rock : dark).clone().multiplyScalar(0.34).lerp(haze.clone().multiplyScalar(0.6), 0.14);
      cols.push(c.r, c.g, c.b);
    }
    hg.setAttribute('color', new T.Float32BufferAttribute(cols, 3)); hg.computeVertexNormals();
    const hm = W.mesh(hg, new T.MeshLambertMaterial({ vertexColors: true, fog: false }), g, false);
    const hp = m.hill || [285, -245, 0.86];   // position and turn: the ridge runs across the view from the commons
    hm.position.set(hp[0], 0, hp[1]); hm.rotation.y = hp[2]; hm.receiveShadow = false;
  }
  // desert floor between the town and the cliffs
  const fg = new T.RingGeometry(150, 470, 64, 1); fg.rotateX(-Math.PI / 2);
  const uv = fg.attributes.uv, p = fg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 9, p.getZ(i) / 9);
  const fm = texMat('dirt', 9, kc('#b9a07e', 0.7), { layer: 1, keepTile: true }); fm.userData.noShadow = true;
  const fl = new T.Mesh(fg, fm); fl.position.y = 0.006; fl.receiveShadow = false; g.add(fl);
};
})();
