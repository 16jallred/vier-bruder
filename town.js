/* VIER BRÜDER — suburban map pieces (used by Willow Run).
   Townhomes with tile hip roofs, a clubhouse, a fenced tennis court, a basketball hoop, a playground,
   a pool with its deck and fence, parking with cars, paths, bare winter trees, palms, lamps, benches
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
    if (C) { const cc = c || WHITE; for (let i = 0; i < n; i++) { const k = (ov + i) * 3; C[k] = cc.r; C[k + 1] = cc.g; C[k + 2] = cc.b; } }
    const idx = q.index.array; for (let i = 0; i < idx.length; i++) I[oi + i] = idx[i] + ov;
    ov += n; oi += idx.length; q.dispose();
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(P, 3)); out.setAttribute('normal', new T.BufferAttribute(N, 3)); out.setAttribute('uv', new T.BufferAttribute(U, 2));
  if (C) out.setAttribute('color', new T.BufferAttribute(C, 3));
  out.setIndex(new T.BufferAttribute(I, 1)); out.computeBoundingSphere();
  return out;
}
W.hooks.begin.push(() => { B = {}; seed = 7; });
W.hooks.end.push((m, g) => {
  if (!B) return;
  for (const k in B) {
    const b = B[k]; if (!b.parts.length) continue;
    const mat = b.mat; if (mat.userData.env) { mat.envMap = W.env; mat.needsUpdate = true; }
    const me = new T.Mesh(mergeC(b.parts, !!mat.vertexColors), mat);
    me.castShadow = !mat.userData.noShadow; me.receiveShadow = !mat.userData.noRecv; g.add(me);
  }
  B = null;
});

/* ---------- materials ---------- */
function texMat(name, tile, color, o = {}) {
  const t = Array.isArray(tile) ? tile : [tile, tile], rep = [1 / t[0], 1 / t[1]];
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
    x.fillStyle = '#d3cdc0'; x.fillRect(0, 256, 512, 256);
    for (let r = 0; r < 4; r++) {
      x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(0, 256 + r * 64, 512, 3);
      for (let k = 0; k < 8; k++) {
        const px = 10 + k * 62, py = 256 + r * 64 + 10;
        x.fillStyle = 'rgba(0,0,0,0.10)'; x.fillRect(px, py, 54, 44);
        x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(px, py, 54, 3); x.fillRect(px, py, 3, 44);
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
const TONES = ['#d6c8b0', '#d2c0a2', '#dccfba', '#cbb79a', '#d8c4ac', '#c9b49b', '#dad0bf', '#cfc2ae'];
const ROOFS = { terra: '#f2e2d6', rose: '#d6bcbc', brown: '#aa968c', clay: '#f0cdb6' };
const stuccoMat = () => texMat('stucco', 2, '#ffffff', { vc: true, ns: 1.3 });
const roofMat = () => texMat('rooftile', 2, '#ffffff', { vc: true, rough: 0.75, ns: 1.4 });
const trimMat = () => pm(kc('#e7e0d0', 0.6), 0.8);
const capMat = () => texMat('rooftile', [0.5, 2], '#ffffff', { vc: true, rough: 0.75 });
function houseGeo(d, colf) {
  const f = frame(d.x, d.z, d.a || 0), w = d.w, dp = d.d, h = d.h || 5.6, two = h > 4.6;
  const tone = kc(d.tone || pick(TONES), 0.6), roofC = kc(ROOFS[d.roof] || d.roof || ROOFS.terra, 0.78);
  put('stucco', stuccoMat, box(w, h, dp), f.m(0, h / 2, 0), tone);
  put('stucco', stuccoMat, box(w + 0.08, 0.32, dp + 0.08), f.m(0, 0.16, 0), tone.clone().multiplyScalar(0.78));
  if (two && !d.noBand) put('stucco', stuccoMat, box(w + 0.1, 0.22, dp + 0.1), f.m(0, 3.05, 0), tone.clone().multiplyScalar(0.92));
  // roof with fascia and ridge/hip caps
  const oh = d.oh != null ? d.oh : 0.5, rw = w + 2 * oh, rd = dp + 2 * oh, pitch = d.pitch || 22;
  const roof = hipRoof(rw, rd, pitch), ud = roof.userData;
  put('roof', roofMat, roof, f.m(0, h + 0.05, 0), roofC);
  put('trim', trimMat, box(rw, 0.2, rd), f.m(0, h - 0.02, 0));
  const capC = roofC.clone().multiplyScalar(0.9), y0 = h + 0.1;
  const P = (lx, y, lz) => { const p = ud.swap ? [lz, y, -lx] : [lx, y, lz]; const q = f.at(p[0], p[2]); return new V3(q[0], y, q[1]); };
  const r1 = P(-ud.rl, y0 + ud.hr, 0), r2 = P(ud.rl, y0 + ud.hr, 0);
  [[P(-ud.L / 2, y0, -ud.S / 2), r1], [P(-ud.L / 2, y0, ud.S / 2), r1], [P(ud.L / 2, y0, -ud.S / 2), r2], [P(ud.L / 2, y0, ud.S / 2), r2], [r1, r2]].forEach(([a, b]) => {
    if (a.distanceTo(b) > 0.2) put('cap', capMat, cyl(5), between(a, b, 0.11), capC);
  });
  if (d.chimney) { const cx = rr(-w / 4, w / 4), cz = rr(-dp / 5, dp / 5); put('stucco', stuccoMat, box(0.9, 1.6, 0.9), f.m(cx, h + ud.hr * 0.75, cz), tone); }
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
    const floors = two ? [1.0, 3.75] : [1.0];
    floors.forEach((sill, fi) => {
      for (let i = 0; i < n; i++) {
        const t = -len / 2 + 0.6 + (i + 0.5) * ((len - 1.2) / n);
        if (fi === 0 && isFront && gw && Math.abs(t - gx) < gw / 2 + 1.7) continue;
        if (rnd() < (d.skip != null ? d.skip : 0.22)) continue;
        const big = d.big || (fi === 0 && rnd() < 0.15 && !isFront);
        if (fi === 0 && !isFront && rnd() < 0.12 && !d.big) { const p = pos(t); facade(f, 'slider', 2.3, 2.1, p[0], 1.05, p[1], ry); continue; }
        const ww = big ? 2.2 : 1.25, wh = big ? 1.6 : 1.3, p = pos(t);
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
  if (colf && !d.noCol) colf({ x: d.x, z: d.z, w, d: dp, h: h + ud.hr + 0.3, a: d.a || 0 });
  return f;
}
W.kinds.house = (d, g, anim, col) => { houseGeo(d, col); return true; };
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
  put('roof', roofMat, hipRoof(d.w + 0.9, d.d + 0.9, 24), f.m(0, h + 0.25, 0), kc(ROOFS.terra, 0.78));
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
  put('steel', () => pm(kc('#4a4f55', 0.8), 0.5, 0.5), box(w - 0.3, 1.6, 0.06), f.m(0, 0.9, dp / 2));
  f.col(col, 0, dp / 2, w, 0.1, 1.7);
  // dumpster inside
  put('dumpster', () => pm(kc('#2f5d3c', 0.8), 0.6, 0.3), box(1.9, 1.2, 1.2), f.m(0, 0.75, -0.2));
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
    x.fillStyle = '#6e2f33'; x.fillRect(0, 0, w, h);                         // maroon surround
    const cw = 23.77 * sx, ch = 10.97 * sz, cx = (w - cw) / 2, cy = (h - ch) / 2;
    x.fillStyle = '#2f6f6a'; x.fillRect(cx - 1.2 * sx, cy - 1.0 * sz, cw + 2.4 * sx, ch + 2 * sz);   // teal court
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
  const sm = () => { const m = new T.MeshStandardMaterial({ map: courtTex(), roughness: 0.85, color: kc('#ffffff', 1.0) }); m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -10; return m; };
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
  // benches by the net
  bench(f.sub(0, -Wd / 2 + 1.2, 0), col); bench(f.sub(0, Wd / 2 - 1.2, 180), col);
  return true;
};

/* ---------- basketball hoop on its pad ---------- */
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
W.kinds.hoop = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), S = d.s || 9;
  const pmk = () => { const m = new T.MeshStandardMaterial({ map: padTex(), roughness: 0.9, color: kc('#ffffff', 0.95) }); m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -8; return m; };
  const pg = new T.PlaneGeometry(S, S); pg.rotateX(-Math.PI / 2);
  put('bball', pmk, pg, f.m(0, 0.03, 0));
  // pole at the back edge (local -x), board facing +x
  const px = -S / 2 + 0.35, steel = () => pm(kc('#30353a', 0.9), 0.45, 0.6);
  put('steel', steel, box(0.14, 3.3, 0.14), f.m(px, 1.65, 0));
  put('steel', steel, box(1.1, 0.1, 0.1), f.m(px + 0.55, 3.15, 0));
  put('steel', steel, box(0.9, 0.08, 0.08), f.m(px + 0.45, 2.75, 0, 0, 0, 0.42));
  const board = () => { const t = ctex('board', 128, 76, (x, w, h) => { x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, w, h); x.strokeStyle = '#1d1d1d'; x.lineWidth = 3; x.strokeRect(2, 2, w - 4, h - 4); x.strokeStyle = '#e0602a'; x.lineWidth = 3; x.strokeRect(w / 2 - 21, h - 40, 42, 30); }, { wrap: false }); return new T.MeshStandardMaterial({ map: t, roughness: 0.4, color: kc('#ffffff', 0.85) }); };
  put('board', board, box(1.83, 1.07, 0.03), f.m(px + 1.1, 3.35, 0, Math.PI / 2));
  const rim = () => pm(kc('#e0602a', 0.9), 0.4, 0.5);
  const tg = new T.TorusGeometry(0.23, 0.012, 6, 20); tg.rotateX(Math.PI / 2);
  put('rim', rim, tg, f.m(px + 1.1 + 0.38, 3.05, 0));
  const hn = () => { const t = netTex().clone(); t.needsUpdate = true; t.repeat.set(6, 3); const m = new T.MeshStandardMaterial({ map: t, alphaTest: 0.35, side: T.DoubleSide, color: '#e8e8e8' }); m.userData.noShadow = true; return m; };
  put('hnet', hn, new T.CylinderGeometry(0.23, 0.15, 0.42, 12, 1, true), f.m(px + 1.1 + 0.38, 2.83, 0));
  f.col(col, px, 0, 0.3, 0.3, 3.3);
  return true;
};

/* ---------- playground ---------- */
const plastic = c => () => pm(kc(c, 0.85), 0.45, 0.05);
W.kinds.playground = (d, g, anim, col) => {
  W.kinds.pad({ k: 'mulch', x: d.x, z: d.z, r: d.r });
  const ring = new T.RingGeometry(d.r, d.r + 0.35, 48); ring.rotateX(-Math.PI / 2);
  put('padconcrete', padMat('concrete'), ring, M(d.x, padY.concrete + 0.004, d.z));
  const f = frame(d.x + (d.tx || 0), d.z + (d.tz || 0), d.a || 0);
  // play tower: platform at 1.5 m on four posts, canopy roof, steps up one side and a slide down the other
  const P = 2.4, ph = 1.5, tan = () => pm(kc('#9a7b55', 0.85), 0.8);
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => put('ptan', tan, box(0.14, 3.3, 0.14), f.m(sx * (P / 2 - 0.07), 1.65, sz * (P / 2 - 0.07))));
  put('pgreen', plastic('#3d7a4a'), box(P, 0.1, P), f.m(0, ph - 0.05, 0));
  const canopy = new T.ConeGeometry(P * 0.82, 0.9, 4, 1, true); canopy.rotateY(Math.PI / 4);
  put('pred', () => pm(kc('#a8432f', 0.85), 0.6, 0, { side: T.DoubleSide }), canopy, f.m(0, 3.75, 0));
  // side panels under the platform (it is solid for walking)
  put('pgreen', plastic('#3d7a4a'), box(P - 0.2, 1.3, 0.06), f.m(0, 0.75, -P / 2 + 0.07));
  put('pyellow', plastic('#d8b23a'), box(0.06, 1.3, P - 0.2), f.m(-P / 2 + 0.07, 0.75, 0));
  // climbing holds on the yellow panel
  for (let i = 0; i < 9; i++) put('pred', () => pm(kc('#a8432f', 0.85), 0.6, 0, { side: T.DoubleSide }), new T.SphereGeometry(0.06, 5, 4), f.m(-P / 2 + 0.02, 0.25 + (i % 3) * 0.4, -0.7 + Math.floor(i / 3) * 0.7));
  f.col(col, 0, 0, P, P, ph);
  // rails on the -z and -x edges of the platform, open toward the steps (+z) and the slide (+x)
  put('pgreen', plastic('#3d7a4a'), box(P, 0.08, 0.06), f.m(0, ph + 0.85, -P / 2 + 0.04));
  put('pgreen', plastic('#3d7a4a'), box(0.06, 0.08, P), f.m(-P / 2 + 0.04, ph + 0.85, 0));
  for (let i = 0; i < 6; i++) { put('ptan', tan, box(0.05, 0.85, 0.05), f.m(-P / 2 + 0.2 + i * 0.4, ph + 0.43, -P / 2 + 0.04)); put('ptan', tan, box(0.05, 0.85, 0.05), f.m(-P / 2 + 0.04, ph + 0.43, -P / 2 + 0.2 + i * 0.4)); }
  f.col(col, 0, -P / 2 + 0.04, P, 0.12, ph + 0.9, 0); f.col(col, -P / 2 + 0.04, 0, 0.12, P, ph + 0.9, 0);
  // steps (walkable: each 0.5 m)
  [[0.5, 1.95], [1.0, 1.45]].forEach(([top, lz]) => {
    put('ptan', tan, box(1.1, top, 0.5), f.m(0, top / 2, lz));
    f.col(col, 0, lz, 1.1, 0.5, top);
  });
  // slide toward +x
  const sl = 3.4, ang = Math.atan2(ph, sl - 0.4), sx0 = P / 2;
  put('pyellow', plastic('#d8b23a'), box(Math.hypot(sl, ph), 0.06, 0.7), f.m(sx0 + sl / 2 - 0.2, ph / 2 + 0.05, 0, 0, 0, -ang));
  [-0.36, 0.36].forEach(lz => put('pyellow', plastic('#d8b23a'), box(Math.hypot(sl, ph), 0.22, 0.05), f.m(sx0 + sl / 2 - 0.2, ph / 2 + 0.15, lz, 0, 0, -ang)));
  // swing set (A-frames + beam + two swings) beside the tower
  const sf = f.sub(d.sx != null ? d.sx : -1.5, d.sz != null ? d.sz : 5.2), steel = () => pm(kc('#3b5a7a', 0.85), 0.45, 0.5);
  [-1.9, 1.9].forEach(lx => [-0.9, 0.9].forEach(lz => put('swing', steel, cyl(8), between(new V3(sf.at(lx, 0)[0], 2.45, sf.at(lx, 0)[1]), new V3(sf.at(lx, lz)[0], 0, sf.at(lx, lz)[1]), 0.045))));
  put('swing', steel, cyl(8), sf.m(0, 2.45, 0, 0, 0, Math.PI / 2, 0.05, 4.0, 0.05));
  [-0.8, 0.8].forEach(lx => {
    [-0.22, 0.22].forEach(lz => put('chainb', () => pm(kc('#9a9ea3', 0.8), 0.4, 0.7), cyl(4), sf.m(lx + lz, 1.5, 0, 0, 0, 0, 0.008, 1.9, 0.008)));
    put('pblack', () => pm(kc('#222222', 0.8), 0.8), box(0.5, 0.04, 0.2), sf.m(lx, 0.55, 0));
  });
  [[-1.9, -0.9], [-1.9, 0.9], [1.9, -0.9], [1.9, 0.9]].forEach(([lx, lz]) => sf.col(col, lx, lz, 0.15, 0.15, 2.3));
  // two spring riders
  [[d.r * 0.55, -d.r * 0.35, '#d8b23a'], [d.r * 0.25, d.r * 0.6, '#a8432f']].forEach(([lx, lz, c]) => {
    const q = frame(d.x, d.z).at(lx, lz);
    put('chainb', () => pm(kc('#9a9ea3', 0.8), 0.4, 0.7), cyl(6), M(q[0], 0.3, q[1], 0, 0, 0, 0.09, 0.6, 0.09));
    put('p' + c, plastic(c), new T.SphereGeometry(0.32, 8, 6), M(q[0], 0.8, q[1], 0, 0, 0, 1.3, 0.8, 0.7));
  });
  return true;
};

/* ---------- pool: deck slab, water, coping, ladders, chairs, iron fence with gates ---------- */
function waterTex() {
  return ctex('water', 512, 128, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#5fd0e0'); gr.addColorStop(0.5, '#2fa6c8'); gr.addColorStop(1, '#1f7fb0');
    x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.strokeStyle = 'rgba(255,255,255,0.18)'; x.lineWidth = 1.5;
    for (let i = 0; i < 260; i++) { const cx = Math.random() * w, cy = Math.random() * h, r = 4 + Math.random() * 10; x.beginPath(); x.ellipse(cx, cy, r * 1.6, r, Math.random() * 3, 0, Math.PI * 2); x.stroke(); }
    x.fillStyle = 'rgba(20,40,90,0.55)'; for (let k = 1; k < 4; k++) x.fillRect(40, k * h / 4 - 3, w - 80, 6);
  });
}
function picketTex() {
  return ctex('picket', 64, 64, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = '#1a1a1a'; x.fillRect(28, 0, 8, h); });
}
const picketMat = () => { const t = picketTex().clone(); t.needsUpdate = true; t.repeat.set(1 / 0.12, 1); const m = new T.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.5, metalness: 0.4, color: '#2a2a2a' }); return m; };
function ironRun(colf, x0, z0, x1, z1, h = 1.5) {
  const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.05) return;
  const a = Math.atan2(z1 - z0, x1 - x0) / D2R, f = frame((x0 + x1) / 2, (z0 + z1) / 2, a);
  const q = quadM(L, h - 0.1), uv = q.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / (h - 0.1));
  put('picket', picketMat, q, f.m(0, h / 2, 0));
  const iron = () => pm(kc('#222222', 0.9), 0.5, 0.4);
  put('iron', iron, box(L, 0.05, 0.05), f.m(0, h - 0.03, 0)); put('iron', iron, box(L, 0.05, 0.05), f.m(0, 0.12, 0));
  const n = Math.max(1, Math.round(L / 2.4)); for (let i = 0; i <= n; i++) put('iron', iron, box(0.08, h + 0.08, 0.08), f.m(-L / 2 + i * L / n, (h + 0.08) / 2, 0));
  if (colf) colf({ x: f.x, z: f.z, w: L, d: 0.12, h: h + 0.2, a, see: true });
}
W.kinds.pool = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), DW = d.w, DD = d.d, [px, pz, PL, PW] = d.pool, dh = 0.12;
  // deck slab (walkable) around the pool: four slabs
  const deckM = PAD.deck;
  const slabs = [[-DW / 2, px - PL / 2 - 0.35, -DD / 2, DD / 2], [px + PL / 2 + 0.35, DW / 2, -DD / 2, DD / 2], [px - PL / 2 - 0.35, px + PL / 2 + 0.35, -DD / 2, pz - PW / 2 - 0.35], [px - PL / 2 - 0.35, px + PL / 2 + 0.35, pz + PW / 2 + 0.35, DD / 2]];
  slabs.forEach(([x0, x1, z0, z1]) => {
    if (x1 - x0 < 0.05 || z1 - z0 < 0.05) return;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    put('deck', deckM, box(x1 - x0, dh, z1 - z0), f.m(cx, dh / 2, cz));
    f.col(col, cx, cz, x1 - x0, z1 - z0, dh);
  });
  // coping
  const cop = () => texMat('concrete', 2, kc('#efebe2', 0.66));
  [[px, pz - PW / 2 - 0.18, PL + 0.7, 0.36], [px, pz + PW / 2 + 0.18, PL + 0.7, 0.36], [px - PL / 2 - 0.18, pz, 0.36, PW], [px + PL / 2 + 0.18, pz, 0.36, PW]].forEach(([cx, cz, w, dd]) => put('coping', cop, box(w, 0.16, dd), f.m(cx, 0.08, cz)));
  // water (animated shimmer) and an inner wall band so the pool reads as sunk
  const wt = waterTex(); const wm = () => { const m = new T.MeshStandardMaterial({ map: wt, roughness: 0.08, metalness: 0.2, color: kc('#ffffff', 0.95) }); m.userData.env = true; m.envMapIntensity = 1.2; m.userData.noShadow = true; return m; };
  const wg = new T.PlaneGeometry(PL, PW); wg.rotateX(-Math.PI / 2);
  put('water', wm, wg, f.m(px, 0.045, pz));
  if (anim) anim.push(t => { wt.offset.x = Math.sin(t * 0.3) * 0.004; wt.offset.y = t * 0.004; });
  f.col(col, px, pz, PL, PW, 1.6, 0, true);                  // can't walk on water; bullets fly over it
  // ladders and a shallow-end step
  const chrome = () => pm(kc('#d9dde2', 0.9), 0.2, 0.9);
  [[px + PL / 2 - 1.2, pz - PW / 2], [px - PL / 2 + 1.5, pz - PW / 2]].forEach(([lx, lz]) => [-0.3, 0.3].forEach(o => {
    const tub = new T.TorusGeometry(0.28, 0.025, 6, 10, Math.PI); tub.rotateY(Math.PI / 2);
    put('chrome', chrome, tub, f.m(lx + o, 0.15, lz - 0.05));
  }));
  // lounge chairs along the far side, closed umbrellas
  for (let i = 0; i < (d.chairs || 6); i++) {
    const lx = -DW / 2 + 3 + i * ((DW - 6) / Math.max(1, (d.chairs || 6) - 1)), lz = pz + PW / 2 + 2.2;
    if (lz > DD / 2 - 0.8) break;
    const cf = f.sub(lx, lz, 180), wht = () => pm(kc('#eeeeea', 0.8), 0.6);
    put('lounge', wht, box(0.7, 0.08, 1.9), cf.m(0, 0.42, 0)); put('lounge', wht, box(0.7, 0.07, 0.7), cf.m(0, 0.6, -0.95, 0, 0.9, 0));
    [[-0.3, -0.85], [0.3, -0.85], [-0.3, 0.85], [0.3, 0.85]].forEach(([a, b]) => put('chrome', chrome, box(0.04, 0.4, 0.04), cf.m(a, 0.2 + dh, b)));
    cf.col(col, 0, 0, 0.7, 1.9, 0.5);
    if (i % 3 === 1) { put('chrome', chrome, cyl(6), cf.m(0.9, 1.3, 0, 0, 0, 0, 0.03, 2.6, 0.03)); put('umb', () => pm(kc('#2f5d7c', 0.85), 0.8), new T.ConeGeometry(0.16, 1.4, 8), cf.m(0.9, 2.0, 0, 0, Math.PI, 0)); cf.col(col, 0.9, 0, 0.2, 0.2, 2.6); }
  }
  (d.runs || []).forEach(([a0, b0, a1, b1]) => { const p = f.at(a0, b0), q = f.at(a1, b1); ironRun(col, p[0], p[1], q[0], q[1]); });
  // iron fence on the sides that are not the building, with gates
  const sides = d.fence || ['x-', 'x+', 'z+', 'z-'], gates = d.gates || {};
  const edge = { 'z-': [[-DW / 2, -DD / 2], [DW / 2, -DD / 2]], 'x+': [[DW / 2, -DD / 2], [DW / 2, DD / 2]], 'z+': [[DW / 2, DD / 2], [-DW / 2, DD / 2]], 'x-': [[-DW / 2, DD / 2], [-DW / 2, -DD / 2]] };
  sides.forEach(s => {
    const [p0, p1] = edge[s], gpos = gates[s];
    const seg = (a2, b2) => { const p = f.at(...a2), q = f.at(...b2); ironRun(col, p[0], p[1], q[0], q[1]); };
    if (gpos == null) { seg(p0, p1); return; }
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), ux = (p1[0] - p0[0]) / L, uz = (p1[1] - p0[1]) / L, t0 = L / 2 + gpos - 0.7, t1 = L / 2 + gpos + 0.7;
    seg(p0, [p0[0] + ux * t0, p0[1] + uz * t0]); seg([p0[0] + ux * t1, p0[1] + uz * t1], p1);
  });
  return true;
};

/* ---------- furniture and small things ---------- */
const woodMat = () => texMat('wood', 1.2, kc('#a7865f', 0.9));
const blackMetal = () => pm(kc('#262626', 0.9), 0.5, 0.4);
function bench(f, colf) {
  for (let i = 0; i < 3; i++) put('wood', woodMat, box(1.8, 0.04, 0.11), f.m(0, 0.45, -0.15 + i * 0.14));
  for (let i = 0; i < 2; i++) put('wood', woodMat, box(1.8, 0.11, 0.04), f.m(0, 0.62 + i * 0.16, -0.27, 0, -0.15, 0));
  [-0.75, 0.75].forEach(lx => { put('iron', blackMetal, box(0.06, 0.45, 0.45), f.m(lx, 0.22, 0)); put('iron', blackMetal, box(0.06, 0.45, 0.05), f.m(lx, 0.62, -0.27)); });
  if (colf) f.col(colf, 0, 0, 1.8, 0.5, 0.48);
}
W.kinds.bench = (d, g, anim, col) => { bench(frame(d.x, d.z, d.a || 0), col); return true; };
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

/* ---------- plants ---------- */
function twigTex() {
  return ctex('twigs', 256, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    const br = (x0, y0, a, L, wd, depth) => {
      const x1 = x0 + Math.cos(a) * L, y1 = y0 + Math.sin(a) * L;
      const v = 70 + depth * 4; x.strokeStyle = `rgba(${v},${v - 6},${v - 12},1)`; x.lineWidth = wd; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
      if (depth > 0) for (let k = 0; k < 2 + (Math.random() < 0.5); k++) br(x1, y1, a + (Math.random() - 0.5) * 1.1, L * (0.66 + Math.random() * 0.18), Math.max(0.5, wd * 0.6), depth - 1);
    };
    for (let k = 0; k < 3; k++) br(w / 2 + (Math.random() - 0.5) * 20, h, -Math.PI / 2 + (Math.random() - 0.5) * 0.6, 56, 2.6, 6);
  }, { wrap: false });
}
const barkMat = () => texMat('bark', [0.8, 1.6], kc('#a29a90', 0.7));
const twigMat = () => { const m = new T.MeshStandardMaterial({ map: twigTex(), alphaTest: 0.35, side: T.DoubleSide, roughness: 0.95, color: kc('#c2b8ab', 0.95) }); m.userData.noShadow = true; return m; };
function limb(p0, dir, L, r0, r1) {   // a tapered limb from p0 along dir; returns its end
  const p1 = p0.clone().addScaledVector(dir, L);
  const g = new T.CylinderGeometry(r1, r0, 1, 6, 1, true), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(0.6, r0 * 6.3), uv.getY(i) * L);
  put('bark', barkMat, g, between(p0, p1, 1));
  return p1;
}
const bend = (dir, spread, up) => new V3(dir.x + rr(-spread, spread), dir.y + up + rr(-spread, spread) * 0.5, dir.z + rr(-spread, spread)).normalize();
function twigs(p, dir, s, n) {
  for (let k = 0; k < n; k++) {
    const cg = quad(rr(1.8, 2.6) * s, rr(2.0, 2.8) * s); cg.translate(0, 0.9 * s, 0);
    const yaw = Math.atan2(dir.x, dir.z) + rr(-0.6, 0.6);
    put('twig', twigMat, cg, M(p.x, p.y - 0.5 * s, p.z, yaw, rr(-0.5, 0.2), rr(-0.4, 0.4)));
  }
}
function twig(p0, dir, L, r) {   // thin 3-sided twig
  const p1 = p0.clone().addScaledVector(dir, L);
  put('bark', barkMat, cyl(3, true), between(p0, p1, r));
  return p1;
}
// big bare winter tree (cottonwood / willow): trunk, upswept limbs, branches, a haze of twigs
W.kinds.bare = (d, g, anim, col) => {
  const s = d.s || 1, base = new V3(d.x, 0, d.z), lean = new V3(rr(-0.08, 0.08), 1, rr(-0.08, 0.08)).normalize();
  const top = limb(base, lean, rr(2.6, 3.4) * s, 0.36 * s, 0.27 * s);
  const n = 3 + ((rnd() * 2) | 0), az0 = rr(0, 6.3);
  for (let i = 0; i < n; i++) {
    const az = az0 + (i / n) * Math.PI * 2 + rr(-0.35, 0.35), el = rr(0.95, 1.25);
    const d1 = new V3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
    const e1 = limb(top, d1, rr(3.0, 4.2) * s, 0.2 * s, 0.13 * s);
    for (let j = 0; j < 3; j++) {
      const d2 = bend(d1, 0.55, 0.15), e2 = limb(e1, d2, rr(2.2, 3.2) * s, 0.12 * s, 0.06 * s);
      for (let k = 0; k < 3; k++) {
        const d3 = bend(d2, 0.7, 0.1), e3 = limb(e2, d3, rr(1.2, 1.9) * s, 0.05 * s, 0.022 * s);
        for (let q = 0; q < 3; q++) twig(e3, bend(d3, 0.9, 0.2), rr(0.6, 1.1) * s, 0.01 * s);
        if (k < 2) twigs(e3, d3, s, 1);
      }
    }
  }
  col({ x: d.x, z: d.z, w: 0.75 * s, d: 0.75 * s, h: 4 });
  return true;
};
function frondTex() {
  return ctex('frond', 256, 64, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.strokeStyle = '#5c6b2f'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke();
    for (let i = 6; i < w - 4; i += 4) {
      const L = (h / 2 - 2) * Math.sin(Math.PI * (i / w) * 0.95 + 0.1), sh = 42 + Math.random() * 30;
      x.strokeStyle = `rgb(${sh + 8},${sh + 40},${sh * 0.45})`; x.lineWidth = 2.2;
      x.beginPath(); x.moveTo(i, h / 2); x.lineTo(i + 10, h / 2 - L); x.moveTo(i, h / 2); x.lineTo(i + 10, h / 2 + L); x.stroke();
    }
  }, { wrap: false });
}
const frondMat = () => { const m = new T.MeshStandardMaterial({ map: frondTex(), alphaTest: 0.4, side: T.DoubleSide, roughness: 0.85, color: kc('#ffffff', 0.9) }); m.userData.noShadow = true; return m; };
const palmTrunk = () => {
  const t = ctex('palmbark', 64, 128, (x, w, h) => {
    x.fillStyle = '#5e4c3a'; x.fillRect(0, 0, w, h);
    for (let y = -8; y < h + 8; y += 10) for (let k = 0; k < 4; k++) {
      const cx = k * 16 + (y / 10 % 2 ? 8 : 0);
      x.fillStyle = `rgba(${120 + Math.random() * 40},${100 + Math.random() * 30},${72 + Math.random() * 20},0.9)`;
      x.beginPath(); x.moveTo(cx - 9, y); x.quadraticCurveTo(cx, y + 16, cx + 9, y); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(25,18,10,0.6)'; x.lineWidth = 1.5; x.stroke();
    }
  });
  return new T.MeshStandardMaterial({ map: t, roughness: 0.95, color: kc('#ffffff', 0.85) });
};
W.kinds.palm = (d, g, anim, col) => {
  const H = d.h || rr(6, 9), base = new V3(d.x, 0, d.z), lean = new V3(rr(-0.08, 0.08), 1, rr(-0.08, 0.08)).normalize();
  const tg = new T.CylinderGeometry(0.2, 0.28, 1, 8, 1, true), uv = tg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * H / 1.2);
  const top = base.clone().addScaledVector(lean, H);
  put('palmtrunk', palmTrunk, tg, between(base, top, 1));
  put('palmtrunk', palmTrunk, new T.SphereGeometry(0.42, 8, 6), M(top.x, top.y, top.z, 0, 0, 0, 1, 1.3, 1));
  const n = 16;
  for (let i = 0; i < n; i++) {
    const az = i / n * Math.PI * 2 + rr(-0.15, 0.15), dead = i % 5 === 0, el0 = dead ? -1.0 : rr(-0.1, 0.9), len = rr(2.6, 3.4), segs = 7;
    const P = [], U = []; let p = top.clone(), el = el0;
    const side = new V3(-Math.sin(az), 0, Math.cos(az));
    const pts = [p.clone()];
    for (let k = 0; k < segs; k++) { el -= 0.22 + (dead ? 0.1 : 0); p = p.clone().add(new V3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).multiplyScalar(len / segs)); pts.push(p); }
    for (let k = 0; k < segs; k++) {
      const a = pts[k], b = pts[k + 1], wa = 0.55 * Math.sin(Math.PI * (k / segs) * 0.9 + 0.15), wb = 0.55 * Math.sin(Math.PI * ((k + 1) / segs) * 0.9 + 0.15), droopA = -0.18 * wa, droopB = -0.18 * wb;
      const al = a.clone().addScaledVector(side, wa).setY(a.y + droopA), ar = a.clone().addScaledVector(side, -wa).setY(a.y + droopA);
      const bl = b.clone().addScaledVector(side, wb).setY(b.y + droopB), br2 = b.clone().addScaledVector(side, -wb).setY(b.y + droopB);
      const u0 = k / segs, u1 = (k + 1) / segs;
      [[al, u0, 0], [ar, u0, 1], [bl, u1, 0], [bl, u1, 0], [ar, u0, 1], [br2, u1, 1]].forEach(([q, u, v]) => { P.push(q.x, q.y, q.z); U.push(u, v); });
    }
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.Float32BufferAttribute(P, 3)); fg.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); fg.computeVertexNormals();
    put(dead ? 'frondDead' : 'frond', dead ? () => { const m = frondMat(); m.color = kc('#b08a5a', 0.85); return m; } : frondMat, fg, null);
  }
  col({ x: d.x, z: d.z, w: 0.5, d: 0.5, h: H });
  return true;
};
let shrubGeo = null;
const shrubMat = () => pm(kc('#3e5a30', 0.75), 0.95, 0, { vc: true });
function shrub(x, z, s) {
  if (!shrubGeo) {   // one lumpy bush shape, merged with itself turned and scaled
    shrubGeo = new T.IcosahedronGeometry(1, 1); const p = shrubGeo.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 0.82 + 0.3 * Math.abs(Math.sin(p.getX(i) * 4.1 + p.getY(i) * 3.3) * Math.cos(p.getZ(i) * 3.7)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
    shrubGeo = shrubGeo.toNonIndexed(); shrubGeo.computeVertexNormals();
  }
  const c = new T.Color(rr(0.75, 1.05), rr(0.85, 1.1), rr(0.7, 0.95));
  put('shrub', shrubMat, shrubGeo, M(x, s * 0.5, z, rr(0, 6), 0, 0, s, s * 0.75, s), c);
  put('shrub', shrubMat, shrubGeo, M(x + rr(-0.4, 0.4) * s, s * 0.4, z + rr(-0.4, 0.4) * s, rr(0, 6), 0, 0, s * 0.7, s * 0.6, s * 0.7), c.clone().multiplyScalar(0.9));
}
W.kinds.shrub = d => { shrub(d.x, d.z, d.s || 0.8); return true; };
W.kinds.pine = (d, g, anim, col) => { W.tree({ x: d.x, z: d.z, s: d.s || 1, snow: false }, g); col({ x: d.x, z: d.z, w: 0.6, d: 0.6, h: 5 }); return true; };

/* ---------- distant neighbourhood (no colliders): simple houses on lots, streets ---------- */
W.kinds.sprawl = d => {
  const [x0, z0, x1, z1] = d.rect, [ex0, ez0, ex1, ez1] = d.skip, lot = d.lot || 24;
  for (let x = x0; x < x1; x += lot) for (let z = z0; z < z1; z += lot) {
    const cx = x + lot / 2, cz = z + lot / 2;
    if (cx > ex0 && cx < ex1 && cz > ez0 && cz < ez1) continue;
    if (Math.hypot(cx, cz) > d.r) continue;
    if (rnd() < 0.12) { if (rnd() < 0.5) W.kinds.bare({ x: cx + rr(-5, 5), z: cz + rr(-5, 5), s: rr(0.8, 1.1) }, null, null, () => {}); continue; }
    const w = rr(10, 14), dd = rr(10, 13), f = frame(cx + rr(-2, 2), cz + rr(-2, 2), pick([0, 0, 90]) + rr(-3, 3));
    const tone = kc(pick(TONES), 0.6), h = rnd() < 0.6 ? 5.4 : 3.4;
    put('stucco', stuccoMat, box(w, h, dd), f.m(0, h / 2, 0), tone);
    put('roof', roofMat, hipRoof(w + 1, dd + 1, 22), f.m(0, h + 0.05, 0), kc(ROOFS[pick(['terra', 'terra', 'rose', 'brown', 'clay'])], 0.78));
  }
  return true;
};
W.kinds.street = d => {   // asphalt road with sidewalks along pts
  W.kinds.path({ k: 'asphalt', w: d.w || 10, pts: d.pts });
  return true;
};

/* ---------- red cliffs and mountains around Willow Run ---------- */
W.backdrops.willow = (m, g) => {
  const ns = (a, k, ph) => Math.sin(a * k + ph) * 0.5 + 0.5, sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const bands = [new T.Color('#a5462a'), new T.Color('#c0683c'), new T.Color('#9a3f27'), new T.Color('#b85a33')];
  const cream = new T.Color('#d8c3a0'), scrub = new T.Color('#7a6c52'), blue = new T.Color('#6f7f94'), far = new T.Color(m.fog[0]);
  const geo = W.ring(170, 440, 200, 16, (a, t) => {
    const north = sm(0.05, 0.6, -Math.sin(a)), east = sm(0.3, 0.8, Math.cos(a)) * 0.6, west = sm(0.4, 0.9, -Math.cos(a));
    const hills = 5 * ns(a, 9, 1.3) * ns(a, 4, 4.1) * Math.min(1, t * 5);
    const step1 = sm(0.18, 0.26, t) * (26 + 14 * ns(a, 7, 2.2)), step2 = sm(0.55, 0.63, t) * (30 + 20 * ns(a, 5, 0.7));
    const mesa = (step1 + step2) * Math.max(north, east) * (0.75 + 0.25 * ns(a, 31, 5.0));
    const mtn = t > 0.5 ? (70 + 60 * ns(a, 3, 0.4)) * Math.pow(ns(a, 13, 1.1) * 0.6 + ns(a, 29, 2.6) * 0.4, 1.4) * sm(0.5, 0.85, t) * west : 0;
    return hills + Math.max(mesa, mtn) - 0.05;
  }, (y, t, a) => {
    const west = Math.max(0, -Math.cos(a));
    let c;
    if (west > 0.45 && t > 0.5 && y > 20) c = blue.clone().lerp(cream, Math.max(0, (y - 110) / 30));
    else if (y > 8) c = (y > 48 ? cream : bands[Math.floor(y / 6) % 4]).clone();
    else c = scrub.clone().lerp(bands[0], y / 10);
    return c.multiplyScalar(0.46).lerp(far.clone().multiplyScalar(0.7), Math.min(0.38, 0.06 + t * 0.34));
  });
  W.mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false }), g, false).receiveShadow = false;
  // desert floor between the town and the cliffs
  const fg = new T.RingGeometry(150, 470, 64, 1); fg.rotateX(-Math.PI / 2);
  const uv = fg.attributes.uv, p = fg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 9, p.getZ(i) / 9);
  const fm = texMat('dirt', 9, kc('#b9a07e', 0.7), { layer: 1 }); fm.userData.noShadow = true;
  const fl = new T.Mesh(fg, fm); fl.position.y = 0.006; fl.receiveShadow = false; g.add(fl);
};
})();
