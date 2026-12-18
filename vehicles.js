/* VIER BRÜDER — vehicles.
   Helicopters circle the sky of Dust Yard, Frost Base and Ruins nose first, banking into the turn, rotors blurred.
   Parked cars (Willow Run) and burnt-out wrecks (Ruins) are lofted from cross-sections: smooth panels, real wheel
   arches, glass set between pillars, wrap-around lamps, tyres with alloy wheels, grilles, plates and mirrors.
   Every parked vehicle on a map merges into a few meshes by material; each helicopter is its own animated group.
   Kinds: heli {r, h, speed, paint?}, car {x, z, a, c?, type: sedan|suv|pickup}; wrecks replace the 'wreck' prop. */
(() => {
'use strict';
const T = window.THREE, W = window.VB_WORLD;
if (!T || !W || !W.kinds) return;
const V3 = T.Vector3;
const kc = (h, k = 0.62) => new T.Color(h).multiplyScalar(k);

/* seeded random: the same cars and the same colliders on every phone */
let seed = 5;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)];
let mapId = '';

/* ---------- tiny vector helpers ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const L = Math.hypot(a[0], a[1], a[2]); return L > 1e-12 ? [a[0] / L, a[1] / L, a[2] / L] : null; };
// smooth curve through [x, y] keys (cubic Hermite, Catmull-Rom tangents)
function curve(keys) {
  const k = keys.slice().sort((a, b) => a[0] - b[0]), n = k.length;
  return x => {
    if (x <= k[0][0]) return k[0][1];
    if (x >= k[n - 1][0]) return k[n - 1][1];
    let i = 0; while (x > k[i + 1][0]) i++;
    const x0 = k[i][0], x1 = k[i + 1][0], y0 = k[i][1], y1 = k[i + 1][1], h = x1 - x0;
    const m0 = i > 0 ? (y1 - k[i - 1][1]) / (x1 - k[i - 1][0]) : (y1 - y0) / h;
    const m1 = i < n - 2 ? (k[i + 2][1] - y0) / (k[i + 2][0] - x0) : (y1 - y0) / h;
    const t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m1;
  };
}

/* ---------- a sink for triangles: one buffer per material key, built into meshes at the end ---------- */
const WHITE = new T.Color(1, 1, 1), _v = new V3(), _n = new V3();
class Sink {
  constructor(getMat) { this.B = {}; this.getMat = getMat; this.m = new T.Matrix4(); this.nm = new T.Matrix3(); }
  setMatrix(m) { this.m.copy(m); this.nm.getNormalMatrix(m); return this; }
  buf(key) { return this.B[key] || (this.B[key] = { P: [], N: [], U: [], C: [], I: [], n: 0 }); }
  v(b, p, n, uv, c) {
    _v.set(p[0], p[1], p[2]).applyMatrix4(this.m); b.P.push(_v.x, _v.y, _v.z);
    _n.set(n[0], n[1], n[2]).applyMatrix3(this.nm).normalize(); b.N.push(_n.x, _n.y, _n.z);
    b.U.push(uv ? uv[0] : 0, uv ? uv[1] : 0); const cc = c || WHITE; b.C.push(cc.r, cc.g, cc.b);
    return b.n++;
  }
  // a, b, c, d counter-clockwise seen from the front
  quad(key, ps, ns, uvs, c) { const b = this.buf(key), i = ps.map((p, k) => this.v(b, p, ns[k], uvs && uvs[k], c)); b.I.push(i[0], i[1], i[2], i[0], i[2], i[3]); }
  geo(key, geo, m, c, uvf) {
    const b = this.buf(key), g = geo.index ? geo : geo.clone().setIndex([...Array(geo.attributes.position.count).keys()]);
    const p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv;
    const mm = new T.Matrix4().multiplyMatrices(this.m, m || new T.Matrix4()), nm = new T.Matrix3().getNormalMatrix(mm), base = b.n, cc = c || WHITE;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(mm); b.P.push(_v.x, _v.y, _v.z);
      _n.fromBufferAttribute(nr, i).applyMatrix3(nm).normalize(); b.N.push(_n.x, _n.y, _n.z);
      if (uvf) { const u = uvf(_v, _n); b.U.push(u[0], u[1]); } else b.U.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      b.C.push(cc.r, cc.g, cc.b);
    }
    const idx = g.index.array; for (let i = 0; i < idx.length; i++) b.I.push(idx[i] + base);
    b.n += p.count;
  }
  build(parent, o = {}) {
    const out = {};
    for (const k in this.B) {
      const b = this.B[k]; if (!b.n) continue;
      const mat = this.getMat(k), g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(b.P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(b.N, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(b.U, 2));
      if (mat.vertexColors) g.setAttribute('color', new T.Float32BufferAttribute(b.C, 3));
      g.setIndex(b.n > 65000 ? new T.Uint32BufferAttribute(b.I, 1) : new T.Uint16BufferAttribute(b.I, 1)); g.computeBoundingSphere();
      if (mat.userData.env && W.env) { mat.envMap = W.env; mat.envMapIntensity = mat.userData.env; mat.needsUpdate = true; }
      const me = new T.Mesh(g, mat);
      me.castShadow = o.shadow !== false && !mat.userData.noShadow; me.receiveShadow = !!o.recv && !mat.userData.noRecv;
      me.userData.veh = k; parent.add(me); out[k] = me;
    }
    this.B = {};
    return out;
  }
}

/* loft: stations [{x, pts: [[z, y], ...]}] with sections ordered so that (section direction) x (+x) points out.
   classify(s, i, centre, flatNormal) gives the material key of each quad (or null to leave it out). */
function loft(sink, st, classify, o = {}) {
  const S = st.length, N = st[0].pts.length;
  const P = st.map(s => s.pts.map(([z, y]) => [s.x, y, z]));
  const NN = o.smooth === false ? null : P.map((row, s) => row.map((p, i) => {
    let ia = i + 1, ib = i - 1;
    if (o.closed) { if (ia >= N) ia = 1; if (ib < 0) ib = N - 2; } else { ia = Math.min(N - 1, ia); ib = Math.max(0, ib); }
    const ti = sub(P[s][ia], P[s][ib]), ts = sub(P[Math.min(S - 1, s + 1)][i], P[Math.max(0, s - 1)][i]);
    return norm(cross(ti, ts));
  }));
  for (let s = 0; s < S - 1; s++) for (let i = 0; i < N - 1; i++) {
    const a = P[s][i], b = P[s][i + 1], c = P[s + 1][i + 1], d = P[s + 1][i];
    const fnRaw = cross(sub(c, a), sub(d, b));
    if (Math.hypot(...fnRaw) < 1e-7) continue;
    const fn = norm(fnRaw), cen = [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4];
    const key = classify(s, i, cen, fn); if (!key) continue;
    const flat = o.flat && o.flat(key);
    const ns = flat || !NN ? [fn, fn, fn, fn] : [NN[s][i] || fn, NN[s][i + 1] || fn, NN[s + 1][i + 1] || fn, NN[s + 1][i] || fn];
    const uvs = o.uv ? [a, b, c, d].map(p => o.uv(p, fn)) : null;
    sink.quad(key, [a, b, c, d], ns, uvs, o.color);
  }
}

/* ---------- canvas textures (drawn once) ---------- */
const CT = {};
function ctex(key, w, h, draw, wrap) {
  if (CT[key]) return CT[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.anisotropy = 4;
  if (wrap) t.wrapS = t.wrapT = T.RepeatWrapping;
  return (CT[key] = t);
}
// four alloy wheel designs in one texture (2 x 2)
function rimTex() {
  return ctex('rims', 512, 512, (g) => {
    g.fillStyle = '#0c0c0c'; g.fillRect(0, 0, 512, 512);
    const styles = ['five', 'ten', 'mesh', 'steel'];
    styles.forEach((st, k) => {
      const cx = (k % 2) * 256 + 128, cy = Math.floor(k / 2) * 256 + 128, R = 126;
      const circ = (r, fill) => { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
      circ(R, '#1b1c1e');
      // brake disc and calliper behind the spokes
      circ(R * 0.74, '#4b4d50'); circ(R * 0.36, '#232426');
      g.fillStyle = '#5c1a14'; g.save(); g.translate(cx, cy); g.rotate(-0.6); g.fillRect(R * 0.5, -R * 0.16, R * 0.22, R * 0.32); g.restore();
      const metal = g.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R);
      metal.addColorStop(0, '#f2f4f6'); metal.addColorStop(0.6, '#b9bec4'); metal.addColorStop(1, '#8d9298');
      g.fillStyle = metal; g.strokeStyle = metal;
      const spoke = (ang, w0, w1, r0, r1) => {
        const c = Math.cos(ang), s = Math.sin(ang), px = -s, py = c;
        g.beginPath();
        g.moveTo(cx + c * r0 + px * w0, cy + s * r0 + py * w0); g.lineTo(cx + c * r1 + px * w1, cy + s * r1 + py * w1);
        g.lineTo(cx + c * r1 - px * w1, cy + s * r1 - py * w1); g.lineTo(cx + c * r0 - px * w0, cy + s * r0 - py * w0); g.closePath(); g.fill();
      };
      if (st === 'steel') {
        circ(R * 0.95, '#7d8288');
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.beginPath(); g.arc(cx + Math.cos(a) * R * 0.6, cy + Math.sin(a) * R * 0.6, R * 0.11, 0, Math.PI * 2); g.fillStyle = '#1b1c1e'; g.fill(); }
        circ(R * 0.36, '#c3c8cd');
      } else {
        if (st === 'five') for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; spoke(a - 0.07, R * 0.07, R * 0.05, R * 0.25, R * 0.93); spoke(a + 0.07, R * 0.07, R * 0.05, R * 0.25, R * 0.93); }
        if (st === 'ten') for (let i = 0; i < 10; i++) spoke(i / 10 * Math.PI * 2, R * 0.075, R * 0.045, R * 0.25, R * 0.93);
        if (st === 'mesh') for (let i = 0; i < 14; i++) { spoke(i / 14 * Math.PI * 2, R * 0.05, R * 0.03, R * 0.25, R * 0.93); spoke(i / 14 * Math.PI * 2 + 0.11, R * 0.035, R * 0.03, R * 0.5, R * 0.93); }
        g.lineWidth = R * 0.09; g.beginPath(); g.arc(cx, cy, R * 0.9, 0, Math.PI * 2); g.stroke();
        circ(R * 0.3, metal);
      }
      // rim lip, lug nuts, centre cap
      g.lineWidth = R * 0.05; g.strokeStyle = '#d9dde1'; g.beginPath(); g.arc(cx, cy, R * 0.97, 0, Math.PI * 2); g.stroke();
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + 0.3; g.beginPath(); g.arc(cx + Math.cos(a) * R * 0.19, cy + Math.sin(a) * R * 0.19, R * 0.035, 0, Math.PI * 2); g.fillStyle = '#5a5e63'; g.fill(); }
      circ(R * 0.1, '#2a2c2f');
    });
  });
}
function grilleTex() {
  return ctex('grille', 128, 64, (g, w, h) => {
    g.fillStyle = '#060606'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a2b2d';
    for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < w; x += 8) { g.beginPath(); g.moveTo(x + 4, y); g.lineTo(x + 8, y + 2); g.lineTo(x + 8, y + 6); g.lineTo(x + 4, y + 8); g.lineTo(x, y + 6); g.lineTo(x, y + 2); g.closePath(); g.fill(); }
    g.fillStyle = '#060606';
    for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < w; x += 8) { g.beginPath(); g.moveTo(x + 4, y + 1.6); g.lineTo(x + 6.6, y + 3); g.lineTo(x + 6.6, y + 5); g.lineTo(x + 4, y + 6.4); g.lineTo(x + 1.4, y + 5); g.lineTo(x + 1.4, y + 3); g.closePath(); g.fill(); }
  }, true);
}
// eight made-up plates (2 x 4 cells)
function plateTex() {
  return ctex('plates', 512, 512, (g) => {
    const L = 'ABCDEFGHJKLMNPRSTUVWXYZ', D = '0123456789';
    let s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 8; k++) {
      const x0 = (k % 2) * 256, y0 = Math.floor(k / 2) * 128;
      g.fillStyle = '#f3f2ec'; g.fillRect(x0 + 4, y0 + 4, 248, 120);
      g.strokeStyle = '#2d3a58'; g.lineWidth = 5; g.strokeRect(x0 + 9, y0 + 9, 238, 110);
      g.fillStyle = '#8a2a24'; g.fillRect(x0 + 16, y0 + 14, 224, 14);
      const txt = D[Math.floor(r() * 10)] + L[Math.floor(r() * L.length)] + L[Math.floor(r() * L.length)] + ' ' + D[Math.floor(r() * 10)] + D[Math.floor(r() * 10)] + D[Math.floor(r() * 10)];
      g.fillStyle = '#1d2a4a'; g.font = 'bold 66px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, x0 + 128, y0 + 76);
    }
  });
}
// stencilled tail number for the helicopters
function tailTex() {
  return ctex('tailno', 256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(14,14,12,0.92)'; g.font = 'bold 46px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('VB-4417', w / 2, h / 2 + 2);
  });
}
// soft rotor disc: dark rings, clear in the middle and at the edge
function discTex() {
  return ctex('rotordisc', 256, 256, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(20,20,20,0)'); gr.addColorStop(0.08, 'rgba(20,20,20,0.55)'); gr.addColorStop(0.5, 'rgba(25,25,25,0.3)');
    gr.addColorStop(0.88, 'rgba(25,25,25,0.34)'); gr.addColorStop(0.95, 'rgba(70,64,30,0.22)'); gr.addColorStop(1, 'rgba(20,20,20,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

/* ---------- materials ---------- */
const MC = {};
function std(color, rough, metal, env, extra) {
  const m = new T.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal }, extra || {}));
  if (env) m.userData.env = env;
  return m;
}
const MATS = {
  paint: () => std('#ffffff', 0.3, 0.5, 1.0, { vertexColors: true }),
  glass: () => std(kc('#1c242d', 0.8), 0.05, 0.9, 1.5),
  trim: () => std(kc('#151515', 0.9), 0.42, 0.25, 0.6),
  seam: () => std(kc('#1a1a1a', 0.8), 0.9, 0),
  under: () => { const m = std(kc('#121212', 0.8), 0.95, 0); m.userData.noShadow = true; return m; },
  tire: () => std(kc('#1d1d1d', 0.85), 0.88, 0.05, 0.25),
  rim: () => std('#ffffff', 0.32, 0.55, 1.0, { map: rimTex() }),
  chrome: () => std(kc('#e4e8ec', 0.95), 0.14, 1.0, 1.3),
  lampF: () => std(kc('#dfe7ee', 0.95), 0.06, 0.6, 1.4, { emissive: new T.Color('#3a4248') }),
  lampR: () => std(kc('#b3150f', 0.95), 0.12, 0.3, 0.9, { emissive: new T.Color('#4a0604') }),
  amber: () => std(kc('#d88a1c', 0.9), 0.15, 0.3, 0.8, { emissive: new T.Color('#3a2000') }),
  grille: () => { const t = grilleTex().clone(); t.needsUpdate = true; t.repeat.set(1, 1); return std('#ffffff', 0.5, 0.3, 0.5, { map: t }); },
  plate: () => std('#ffffff', 0.5, 0.1, 0.3, { map: plateTex() }),
  tonneau: () => std(kc('#151515', 0.9), 0.75, 0),
  seat: () => std(kc('#100e0c', 0.9), 0.95, 0),
};
const getMat = key => {
  if (MC[key]) return MC[key];
  if (key === 'burnt') {   // burnt-out shell: the rusty photo texture, both sides (you see inside through the empty windows)
    const base = W.mat ? W.mat('rustmetal', '#4a3b31', { tint: 0.75, rough: 0.85, metal: 0.25, mul: 0.72 }) : std('#3b302a', 0.85, 0.2);
    const m = base.clone(); m.side = T.DoubleSide; m.userData.env = 0.35; return (MC[key] = m);
  }
  if (key === 'burntRim') return (MC[key] = std(kc('#3b2a22', 0.85), 0.75, 0.45, 0.4));
  return (MC[key] = (MATS[key] || MATS.trim)());
};

/* ---------- the map's batch for parked vehicles ---------- */
let SK = null;
W.hooks.begin.push(m => { SK = new Sink(getMat); seed = 5; mapId = (m && m.id) || ''; });
W.hooks.end.push((m, g) => { if (SK) SK.build(g, { recv: true }); SK = null; });

/* ---------- frames ---------- */
function frameM(x, z, a, y = 0) { const m = new T.Matrix4().makeRotationY(-a * Math.PI / 180); m.setPosition(x, y, z); return m; }
function colBoxF(col, x, z, a, lx, lz, w, d, h, y = 0) {
  const r = a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  col({ x: x + lx * c - lz * s, z: z + lx * s + lz * c, w, d, h, y, a });
}

/* ======================================================================================================
   CARS — side profile keys (top of the lower body = hood / belt / deck, and its underside), plan shape
   (superellipse ends), wheels, and the glass-house (windshield base a, roof front rf, roof rear rr,
   backlight base c, B pillar b) */
const CAR = {
  sedan: {
    xF: 2.41, xR: -2.41, hw: 0.915, nF: 8, nR: 9,
    top: [[2.41, 0.72], [2.405, 0.75], [2.38, 0.78], [2.3, 0.805], [2.0, 0.84], [1.4, 0.885], [0.95, 0.93], [0.2, 0.965], [-1.2, 0.99], [-1.75, 1.01], [-2.15, 1.005], [-2.33, 0.975], [-2.39, 0.94], [-2.41, 0.9]],
    bot: [[2.41, 0.33], [2.39, 0.27], [2.3, 0.235], [2.0, 0.21], [1.0, 0.19], [-1.0, 0.19], [-2.0, 0.22], [-2.32, 0.28], [-2.41, 0.36]],
    rt: 0.12, crown: 0.03, tuck: 0.045, well: 0.3,
    wf: 1.46, wr: -1.36, r: 0.335, tw: 0.235, arch: 0.4,
    gh: { a: 0.95, rf: -0.02, rr: -1.05, c: -1.82, roof: 1.45, inset: 0.065, tumble: 0.2, cr: 0.065, crown: 0.02, ws: 1.5, bl: 1.35, b: -0.42, bw: 0.05, cp: 0.36, sail: 0.13 },
    doors: [0.83, -0.42, -1.5], hood: 0.99, trunk: -1.86,
    grille: [0.5, 0.67, 0.43], intake: [0.33, 0.45, 0.5], plateF: 0.39, plateR: 0.6,
    lampF: [0.6, 0.69, 0.46, 0.87], lampR: [0.8, 0.93, 0.4, 0.88],
  },
  suv: {
    xF: 2.36, xR: -2.39, hw: 0.96, nF: 7, nR: 10,
    top: [[2.36, 0.86], [2.355, 0.9], [2.33, 0.93], [2.2, 0.965], [1.8, 1.0], [1.2, 1.05], [0.95, 1.08], [0, 1.1], [-2.0, 1.12], [-2.3, 1.11], [-2.37, 1.08], [-2.39, 1.04]],
    bot: [[2.36, 0.42], [2.33, 0.36], [2.2, 0.32], [1.0, 0.29], [-1.6, 0.29], [-2.2, 0.33], [-2.39, 0.45]],
    rt: 0.12, crown: 0.025, tuck: 0.04, well: 0.32,
    wf: 1.43, wr: -1.42, r: 0.37, tw: 0.255, arch: 0.44,
    gh: { a: 1.0, rf: 0.22, rr: -2.1, c: -2.31, roof: 1.76, inset: 0.06, tumble: 0.15, cr: 0.07, crown: 0.02, ws: 1.6, bl: 1.15, b: -0.18, bw: 0.06, b2: -1.3, cp: 0.13, sail: 0.13, rails: true },
    doors: [0.88, -0.18, -1.25], hood: 1.04, trunk: -2.3,
    grille: [0.6, 0.84, 0.5], intake: [0.38, 0.52, 0.56], plateF: 0.44, plateR: 0.72,
    lampF: [0.72, 0.84, 0.53, 0.91], lampR: [0.9, 1.06, 0.62, 0.93], bumperF: 'trim',
  },
  pickup: {
    xF: 2.95, xR: -2.95, hw: 1.0, nF: 10, nR: 14,
    top: [[2.95, 1.02], [2.945, 1.07], [2.92, 1.11], [2.75, 1.16], [2.0, 1.2], [1.3, 1.26], [0.6, 1.3], [-0.6, 1.31], [-2.85, 1.33], [-2.93, 1.31], [-2.95, 1.28]],
    bot: [[2.95, 0.52], [2.9, 0.46], [2.6, 0.43], [1.0, 0.45], [-2.2, 0.49], [-2.88, 0.55], [-2.95, 0.6]],
    rt: 0.1, crown: 0.025, tuck: 0.035, well: 0.34,
    wf: 1.85, wr: -1.8, r: 0.42, tw: 0.28, arch: 0.49,
    gh: { a: 1.3, rf: 0.55, rr: -0.44, c: -0.56, roof: 1.93, inset: 0.07, tumble: 0.14, cr: 0.07, crown: 0.02, ws: 1.5, bl: 1.0, b: 0.12, bw: 0.06, cp: 0.1, sail: 0.13 },
    doors: [1.2, 0.12, -0.62], hood: 1.33, bed: -0.64,
    grille: [0.64, 1.02, 0.62], intake: [0.5, 0.6, 0.66], plateF: 0.53, plateR: 0.78,
    lampF: [0.8, 1.0, 0.65, 0.95], lampR: [0.78, 1.24, 0.8, 0.97], bumperF: 'chrome', bumperR: 'chrome',
  },
};
for (const k in CAR) { const S = CAR[k]; S.topF = curve(S.top); S.botF = curve(S.bot); }
const se = (u, n) => Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(u)), n)), 1 / n);
const planHW = (S, x) => S.hw * (x >= 0 ? se(x / S.xF, S.nF) : se(x / S.xR, S.nR));
const xAtR = (S, r, end) => end * Math.pow(1 - Math.pow(r, end > 0 ? S.nF : S.nR), 1 / (end > 0 ? S.nF : S.nR)) * (end > 0 ? S.xF : -S.xR);
function sideBottom(S, x) {
  let y = S.botF(x);
  for (const wx of [S.wf, S.wr]) { const dx = x - wx; if (Math.abs(dx) < S.arch) y = Math.max(y, S.r + Math.sqrt(S.arch * S.arch - dx * dx)); }
  return y;
}
// right half of the body section at x, from the top centre down to the bottom edge of the side (10 points)
function lowerRight(S, x) {
  const hw = planHW(S, x), yT = S.topF(x), yS = sideBottom(S, x), f = Math.min(1, hw / S.hw);
  const rt = Math.max(0, Math.min(S.rt, hw * 0.9, (yT - yS) * 0.45)), zc = Math.max(0, hw - rt), cr = S.crown * f, pts = [];
  for (let k = 0; k <= 2; k++) pts.push([zc * k / 2, yT + cr * (1 - (k / 2) ** 2)]);
  for (let k = 1; k <= 3; k++) { const a = Math.PI / 2 * (1 - k / 3); pts.push([zc + rt * Math.cos(a), yT - rt + rt * Math.sin(a)]); }
  const y0 = yT - rt;
  for (let k = 1; k <= 4; k++) { const t = k / 4; pts.push([Math.max(0, hw - S.tuck * t * t * f), y0 + (yS - y0) * t]); }
  return pts;
}
const mirrorJoin = right => right.slice(1).reverse().map(([z, y]) => [-z, y]).concat(right);
function ghHeight(S, x) {
  const G = S.gh, base = S.topF(x) - 0.03;
  const m = (G.rf + G.rr) / 2, hl = (G.rf - G.rr) / 2, roofAt = xx => G.roof - 0.025 * ((xx - m) / hl) ** 2;
  if (x >= G.rf) { const t = Math.min(1, Math.max(0, (G.a - x) / (G.a - G.rf))); return base + (roofAt(G.rf) - base) * (1 - Math.pow(1 - t, G.ws)); }
  if (x <= G.rr) { const t = Math.min(1, Math.max(0, (x - G.c) / (G.rr - G.c))); return base + (roofAt(G.rr) - base) * (1 - Math.pow(1 - t, G.bl)); }
  return roofAt(x);
}
// right half of the glass-house section: top (3), corner (2), side glass (2), belt trim (1) -> 8 points
function ghRight(S, x) {
  const G = S.gh, hw = planHW(S, x) - G.inset, yb = S.topF(x) - 0.03, h = ghHeight(S, x), up = Math.max(0, h - yb);
  const tum = G.tumble * Math.min(1, up / Math.max(0.05, G.roof - yb)), hwT = Math.max(0, hw - tum), cr = Math.min(G.cr, up * 0.45, hwT * 0.5), zc = Math.max(0, hwT - cr);
  const pts = [[0, h + G.crown * Math.min(1, up / 0.3)], [zc * 0.55, h + G.crown * 0.7 * Math.min(1, up / 0.3)], [zc, h]];
  pts.push([zc + cr * Math.cos(Math.PI / 4), h - cr + cr * Math.sin(Math.PI / 4)], [hwT, h - cr]);
  const yTop = h - cr, yTr = Math.min(yTop, yb + 0.045);
  pts.push([hwT + (hw - hwT) * 0.5, yTr + (yTop - yTr) * 0.5], [hw, yTr], [hw, yb]);
  return pts;
}
const GH_CLASS = ['top', 'top', 'corner', 'corner', 'side', 'side', 'band'];   // per segment of the right half

function stationsLower(S) {
  const xs = new Set();
  const add = x => xs.add(+x.toFixed(4));
  for (let x = S.xR; x <= S.xF; x += 0.16) add(x);
  for (const end of [1, -1]) for (const r of [0, 0.25, 0.45, 0.6, 0.72, 0.82, 0.89, 0.94, 0.97, 0.985, 0.995]) add(xAtR(S, r, end));
  for (const end of [1, -1]) { const xe = end > 0 ? S.xF : S.xR; for (const d of [0.01, 0.025, 0.045, 0.07, 0.1, 0.14, 0.2, 0.28]) add(xe - end * d); }
  for (const wx of [S.wf, S.wr]) {
    for (let k = 0; k <= 14; k++) add(wx + S.arch * Math.cos(Math.PI * k / 14) * 0.995);
    add(wx - S.arch - 0.003); add(wx + S.arch + 0.003);
  }
  for (const x of [...S.doors, S.hood, S.trunk, S.bed].filter(v => v != null)) { add(x); add(x - 0.012); }
  return [...xs].filter(x => x >= S.xR && x <= S.xF).sort((a, b) => a - b);
}
function stationsGh(S) {
  const G = S.gh, xs = new Set(), add = x => xs.add(+x.toFixed(4));
  for (let k = 0; k <= 8; k++) add(G.a - (G.a - G.rf) * k / 8);
  for (let k = 0; k <= 7; k++) add(G.c + (G.rr - G.c) * k / 7);
  for (let x = G.rr; x < G.rf; x += 0.18) add(x);
  [G.b - G.bw, G.b + G.bw, G.c + G.cp, G.a - G.sail, G.rf, G.rr].forEach(add);
  if (G.b2 != null) { add(G.b2 - G.bw); add(G.b2 + G.bw); }
  return [...xs].filter(x => x >= G.c && x <= G.a).sort((a, b) => a - b);
}
// door handles, mirrors, lamps, grille, plates, wheels: everything that sits on the lofted body
const frontX = (S, z, end) => {   // where the end face of the body is, at lateral offset z
  const n = end > 0 ? S.nF : S.nR, xe = end > 0 ? S.xF : S.xR, r = Math.min(0.9999, Math.abs(z) / S.hw);
  return xe * Math.pow(1 - Math.pow(r, n), 1 / n);
};
// a strip on the end faces of the body that follows its plan outline round the corners (grilles, plates, lamps)
function faceStrip(sink, key, S, end, z0, z1, y0, y1, off, uvRect, c, cols = 6) {
  // seen from the front (end +1, looking along -x) +z is on the left; seen from behind it is on the right
  const uAt = z => uvRect[0] + (uvRect[2] - uvRect[0]) * (end > 0 ? (z1 - z) : (z - z0)) / (z1 - z0);
  const lim = S.hw * 0.975, pt = z => {
    const zz = Math.max(-lim, Math.min(lim, z)), e = 0.002, dxdz = (frontX(S, zz + e, end) - frontX(S, zz - e, end)) / (2 * e);
    const n = norm([end, 0, -end * dxdz]);
    return { p: [frontX(S, zz, end) + n[0] * off, 0, zz + n[2] * off], n };
  };
  for (let k = 0; k < cols; k++) {
    const qa = pt(z0 + (z1 - z0) * k / cols), qb = pt(z0 + (z1 - z0) * (k + 1) / cols);
    const A = [qa.p[0], y0, qa.p[2]], B = [qb.p[0], y0, qb.p[2]], C = [qb.p[0], y1, qb.p[2]], D = [qa.p[0], y1, qa.p[2]];
    const P = end > 0 ? [B, A, D, C] : [A, B, C, D], N = end > 0 ? [qb.n, qa.n, qa.n, qb.n] : [qa.n, qb.n, qb.n, qa.n];
    sink.quad(key, P, N, P.map(p => [uAt(p[2]), p[1] === y0 ? uvRect[1] : uvRect[3]]), c);
  }
}
const _geo = {};
function tireGeo(R, w) {
  const k = R + '|' + w; if (_geo[k]) return _geo[k];
  const rr = R * 0.64, h = w / 2;
  const prof = [[rr, -h + 0.014], [R - 0.05, -h], [R - 0.014, -h + 0.022], [R, -h + 0.05], [R, h - 0.05], [R - 0.014, h - 0.022], [R - 0.05, h], [rr, h - 0.014]];
  const g = new T.LatheGeometry(prof.map(([r, y]) => new T.Vector2(r, y)), 20);
  g.rotateX(Math.PI / 2);
  return (_geo[k] = g);
}
function rimGeo(R, style, flip) {
  const k = 'rim' + R + style + flip; if (_geo[k]) return _geo[k];
  const g = new T.CircleGeometry(R, 20), uv = g.attributes.uv, cu = (style % 2) * 0.5, cv = 0.5 - Math.floor(style / 2) * 0.5;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, cu + uv.getX(i) * 0.5, cv + uv.getY(i) * 0.5);
  if (flip) g.rotateY(Math.PI);
  return (_geo[k] = g);
}
const unitSphere = new T.SphereGeometry(1, 14, 10), unitBox = new T.BoxGeometry(1, 1, 1), unitCyl = new T.CylinderGeometry(1, 1, 1, 12);
const M4 = (x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new T.Matrix4().compose(new V3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new V3(sx, sy, sz));

/* build one car (or a burnt wreck) into the sink, in the car's own frame */
function buildCar(sink, S, o) {
  const paintC = o.color, burnt = !!o.burnt, G = S.gh;
  const uvM = (p, n) => Math.abs(n[1]) > 0.7 ? [p[0], p[2]] : Math.abs(n[2]) > Math.abs(n[0]) ? [p[0], p[1]] : [p[2], p[1]];
  const dent = burnt ? (p => { const k = Math.sin(p[0] * 3.1 + o.ph) * Math.sin(p[2] * 4.3) * 0.025 + Math.sin(p[0] * 7.7 + p[1] * 5.1) * 0.01; return k; }) : null;
  const lowerOpts = { color: burnt ? null : paintC, uv: burnt ? uvM : null };
  // lower body: paint with door and lid shut lines
  const xs = stationsLower(S);
  const seamAt = new Set([...S.doors, S.hood, S.trunk, S.bed].filter(v => v != null).map(v => +v.toFixed(4)));
  const st = xs.map(x => {
    let pts = mirrorJoin(lowerRight(S, x));
    if (dent) pts = pts.map(([z, y]) => [z * (1 + dent([x, y, z])), y + dent([x, z, y]) * 0.6]);
    return { x, pts };
  });
  const isSeam = (s) => seamAt.has(+xs[s + 1].toFixed(4)) && Math.abs(xs[s + 1] - xs[s] - 0.012) < 0.002;
  loft(sink, st, (s, i, c, n) => {
    if (burnt) return 'burnt';
    if (isSeam(s)) {
      const x1 = xs[s + 1], side = Math.abs(n[2]) > 0.55, top = n[1] > 0.55;
      if (S.doors.some(d => Math.abs(d - x1) < 1e-3) && side && c[1] < S.topF(c[0]) - 0.02 && c[1] > sideBottom(S, c[0]) + 0.03) return 'seam';
      if ((x1 === +(S.hood || 99).toFixed(4) || x1 === +(S.trunk || 99).toFixed(4)) && top) return 'seam';
      if (S.bed != null && x1 === +S.bed.toFixed(4) && (top || side)) return 'seam';
    }
    if (S.bed != null && c[0] < S.bed - 0.02 && n[1] > 0.6 && Math.abs(c[2]) < planHW(S, c[0]) - 0.09) return 'tonneau';
    return 'paint';
  }, lowerOpts);
  // wheel wells and underbody
  const stU = xs.map(x => {
    const hw = planHW(S, x), yB = S.botF(x), yS = sideBottom(S, x), zs = Math.max(0, hw - S.tuck * Math.min(1, hw / S.hw)), zi = Math.max(0, hw - S.well);
    return { x, pts: [[zs, yS], [zi, yS], [zi, yB], [-zi, yB], [-zi, yS], [-zs, yS]] };
  });
  loft(sink, stU, () => burnt ? 'burnt' : 'under', { smooth: false, uv: burnt ? uvM : null });
  // glass-house: roof and pillars in paint, black B pillars and belt trim, tinted glass (none left on a wreck)
  const gx = stationsGh(S);
  const stG = gx.map(x => ({ x, pts: mirrorJoin(ghRight(S, x)) }));
  const nh = ghRight(S, 0).length - 1;   // segments per half
  loft(sink, stG, (s, i, c, n) => {
    const half = i < nh ? nh - 1 - i : i - nh, cls = GH_CLASS[half], x = c[0];
    const pillarB = Math.abs(x - G.b) < G.bw || (G.b2 != null && Math.abs(x - G.b2) < G.bw);
    let key;
    if (cls === 'top') key = x <= G.rf + 0.005 && x >= G.rr - 0.005 ? 'paint' : 'glass';
    else if (cls === 'corner') key = 'paint';
    else if (cls === 'band') key = 'trim';
    else key = pillarB ? 'trim' : x < G.c + G.cp ? 'paint' : x > G.a - G.sail ? 'trim' : 'glass';
    if (burnt) return key === 'glass' ? null : 'burnt';
    return key;
  }, { color: burnt ? null : paintC, uv: burnt ? uvM : null });
  // roof rails (SUV)
  if (G.rails && !burnt) for (const sd of [-1, 1]) {
    const x0 = G.rf - 0.15, x1 = G.rr + 0.1, z = sd * (planHW(S, 0) - G.inset - G.tumble - 0.03);
    sink.geo('trim', unitBox, M4((x0 + x1) / 2, G.roof + 0.03, z, 0, 0, 0, x0 - x1, 0.035, 0.035));
    for (const xx of [x0 - 0.05, x1 + 0.05]) sink.geo('trim', unitBox, M4(xx, G.roof + 0.015, z, 0, 0, 0, 0.08, 0.04, 0.05));
  }
  // wheels: tyre, alloy face (a wreck sits on its bare rims)
  const style = o.rim != null ? o.rim : 0;
  for (const wx of [S.wf, S.wr]) for (const sd of [-1, 1]) {
    const zc = sd * (S.hw - 0.035 - S.tw / 2);
    if (burnt) {
      const rr = S.r * 0.66;
      sink.geo('burntRim', unitCyl, M4(wx, rr, zc, 0, Math.PI / 2, 0, rr, S.tw * 0.85, rr));
      continue;
    }
    sink.geo('tire', tireGeo(S.r, S.tw), M4(wx, S.r, zc, 0, 0, 0));
    sink.geo('rim', rimGeo(S.r * 0.645, style, sd < 0), M4(wx, S.r, zc + sd * (S.tw / 2 - 0.03), 0, 0, 0));
  }
  if (burnt) {
    // charred seats and dash inside the empty shell
    const yb = S.topF(0) - 0.5;
    for (const sd of [-1, 1]) { sink.geo('burntRim', unitBox, M4(-0.3, yb + 0.25, sd * 0.38, 0, 0, -0.2, 0.06, 0.5, 0.42)); sink.geo('burntRim', unitBox, M4(-0.05, yb + 0.02, sd * 0.38, 0, 0, 0, 0.45, 0.05, 0.42)); }
    sink.geo('burntRim', unitBox, M4(-1.3, yb + 0.22, 0, 0, 0, -0.15, 0.07, 0.44, 1.3));
    sink.geo('burntRim', unitBox, M4(0.62, S.topF(0.62) - 0.14, 0, 0, 0, 0, 0.3, 0.12, 1.4));
    return;
  }
  // lamps: lenses bulging out of the corners
  for (const [key, L, end] of [['lampF', S.lampF, 1], ['lampR', S.lampR, -1]]) {
    faceStrip(sink, key, S, end, L[2], L[3], L[0], L[1], 0.006, [0, 0, 1, 1], null, 8);
    faceStrip(sink, key, S, end, -L[3], -L[2], L[0], L[1], 0.006, [0, 0, 1, 1], null, 8);
  }
  if (S.bumperF) faceStrip(sink, S.bumperF, S, 1, -S.hw * 0.9, S.hw * 0.9, S.intake[0] - 0.08, S.intake[0], 0.012, [0, 0, 1, 1], null, 10);
  if (S.bumperR) faceStrip(sink, S.bumperR, S, -1, -S.hw * 0.9, S.hw * 0.9, S.botF(S.xR) + 0.02, S.botF(S.xR) + 0.16, 0.012, [0, 0, 1, 1], null, 10);
  // grille, lower intake, plates
  faceStrip(sink, 'grille', S, 1, -S.grille[2], S.grille[2], S.grille[0], S.grille[1], 0.004, [0, 0, 3, 1]);
  faceStrip(sink, 'grille', S, 1, -S.intake[2], S.intake[2], S.intake[0], S.intake[1], 0.003, [0, 0, 3.5, 0.6]);
  const pc = o.plate % 8, pu = (pc % 2) * 0.5, pv = 0.75 - Math.floor(pc / 2) * 0.25;
  faceStrip(sink, 'plate', S, 1, -0.155, 0.155, S.plateF, S.plateF + 0.15, 0.009, [pu + 0.01, pv + 0.01, pu + 0.49, pv + 0.24]);
  faceStrip(sink, 'plate', S, -1, -0.155, 0.155, S.plateR, S.plateR + 0.15, 0.006, [pu + 0.01, pv + 0.01, pu + 0.49, pv + 0.24]);
  faceStrip(sink, 'trim', S, -1, -S.hw * 0.62, S.hw * 0.62, S.botF(S.xR) - 0.01, S.botF(S.xR) + 0.1, 0.003, [0, 0, 1, 1]);
  // mirrors on short black arms at the base of the A pillars
  for (const sd of [-1, 1]) {
    const mx = G.a - 0.16, yb = S.topF(mx), zb = sd * planHW(S, mx);
    sink.geo('trim', unitBox, M4(mx, yb + 0.05, zb + sd * 0.05, 0, 0, 0, 0.07, 0.04, 0.1));
    sink.geo('paint', unitSphere, M4(mx - 0.02, yb + 0.1, zb + sd * 0.14, 0, 0, 0, 0.07, 0.065, 0.11), paintC);
  }
  // door handles
  const hx = S.doors.length >= 3 ? [(S.doors[0] + S.doors[1]) / 2 - 0.22, (S.doors[1] + S.doors[2]) / 2 - 0.2] : [(S.doors[0] + S.doors[1]) / 2 - 0.2];
  for (const x of hx) for (const sd of [-1, 1]) sink.geo('chrome', unitBox, M4(x, S.topF(x) - 0.1, sd * (planHW(S, x) + 0.004), 0, 0, 0, 0.16, 0.025, 0.018));
}
const PAINTS = ['#e9e9e6', '#c4c7cb', '#26292d', '#7d8288', '#8a1f1f', '#1f3e6b', '#e9e9e6', '#3a3f45', '#5b6b55', '#b8b0a0', '#101214'];
W.kinds.car = (d, g, anim, col) => {
  const type = d.type || pick(['sedan', 'sedan', 'suv', 'suv', 'pickup']), S = CAR[type] || CAR.sedan;
  const color = kc(d.c || pick(PAINTS), 0.72), rim = Math.floor(rnd() * 4), plate = Math.floor(rnd() * 8);
  if (!SK) return false;
  SK.setMatrix(frameM(d.x, d.z, d.a || 0));
  buildCar(SK, S, { color, rim, plate });
  // colliders: the body up to the belt line, the cabin above it
  const L = S.xF - S.xR, mid = (S.xF + S.xR) / 2, belt = S.topF(0);
  colBoxF(col, d.x, d.z, d.a || 0, mid, 0, L, S.hw * 2, belt);
  const G = S.gh; colBoxF(col, d.x, d.z, d.a || 0, (G.a + G.c) / 2, 0, G.a - G.c - 0.1, S.hw * 2 - 0.2, G.roof - belt, belt);
  return true;
};
// burnt-out wrecks on Ruins: the 'wreck' boxes become sedan shells sitting on their rims
W.propKinds.wreck = (b, g) => {
  if (b.y > 0.5) return true;   // the cabin box of a wreck: the shell below already covers it
  if (!SK) return false;
  const alongX = b.w >= b.d, L = alongX ? b.w : b.d, Wd = alongX ? b.d : b.w, S = CAR.sedan;
  const sx = L / (S.xF - S.xR), sz = (Wd - 0.08) / (S.hw * 2);
  const a = (alongX ? 0 : 90) + (rnd() - 0.5) * 6;
  const m = frameM(b.x, b.z, a, -0.1).multiply(new T.Matrix4().makeScale(sx, 1, sz));
  SK.setMatrix(m);
  buildCar(SK, S, { burnt: true, ph: rnd() * 6 });
  return true;
};

/* ======================================================================================================
   HELICOPTER — a medium utility helicopter, about 15 m long, nose along +x */
const HELI_KEYS = [   // x, half width, bottom, top, roundness
  [6.32, 0.06, 1.02, 1.14, 2.2], [6.2, 0.36, 0.7, 1.46, 2.3], [5.85, 0.66, 0.42, 1.74, 2.5], [5.2, 0.92, 0.24, 2.06, 2.8],
  [4.4, 1.05, 0.15, 2.3, 3.0], [3.4, 1.12, 0.1, 2.41, 3.3], [1.6, 1.14, 0.08, 2.45, 3.5], [-0.7, 1.14, 0.08, 2.45, 3.5],
  [-1.7, 1.06, 0.22, 2.43, 3.1], [-2.7, 0.8, 0.7, 2.32, 2.8], [-3.6, 0.5, 1.22, 2.2, 2.4], [-6.0, 0.35, 1.6, 2.16, 2.2],
  [-8.4, 0.25, 1.78, 2.16, 2.2], [-8.95, 0.19, 1.84, 2.15, 2.2], [-9.12, 0.05, 1.94, 2.08, 2.2],
];
const HK = [1, 2, 3, 4].map(j => curve(HELI_KEYS.map(k => [k[0], k[j]])));
function heliSection(x, N, cowl) {
  const hw = HK[0](x), yb = HK[1](x), yt = HK[2](x), m = HK[3](x), yc = (yt + yb) / 2, hh = (yt - yb) / 2, pts = [];
  for (let k = 0; k <= N; k++) {
    const th = Math.PI / 2 - 2 * Math.PI * k / N, c = Math.cos(th), s = Math.sin(th);
    pts.push([hw * Math.sign(c) * Math.pow(Math.abs(c), 2 / m), yc + hh * Math.sign(s) * Math.pow(Math.abs(s), 2 / m)]);
  }
  return pts;
}
const HELI_PAINT = { dust: '#7d7258', frost: '#5f666b', ruins: '#3d4229' };
const heliMats = {};
function heliMat(key, paint) {
  const k = key + '|' + paint; if (heliMats[k]) return heliMats[k];
  let m;
  if (key === 'paint') m = std(kc(paint, 0.6), 0.72, 0.12, 0.45);
  else if (key === 'glass') m = std(kc('#33414d', 0.85), 0.04, 0.55, 1.9);
  else if (key === 'dark') m = std(kc('#1c1d1c', 0.85), 0.7, 0.2, 0.4);
  else if (key === 'metal') m = std(kc('#6e7275', 0.85), 0.45, 0.7, 0.8);
  else if (key === 'blade') m = std(kc('#1e1f1f', 0.85), 0.55, 0.2, 0.3);
  else if (key === 'tip') m = std(kc('#d8b51c', 0.9), 0.5, 0.1, 0.2);
  else if (key === 'decal') { m = new T.MeshStandardMaterial({ map: tailTex(), transparent: true, roughness: 0.8, depthWrite: false }); m.userData.noShadow = true; }
  else m = std('#888', 0.6, 0);
  return (heliMats[k] = m);
}
function buildHeli(paint) {
  const root = new T.Group(), body = new T.Group(); root.add(body);
  const sk = new Sink(k => heliMat(k, paint));
  // fuselage: cockpit glass (windshield, chin and door windows), sliding cabin doors with windows
  const xs = []; for (let x = -9.12; x <= 6.32 + 1e-6; x += 0.25) xs.push(+x.toFixed(3));
  [6.27, 6.12, 6.02, 5.92, 5.75, 4.4, 4.48, 3.45, 3.55, 2.25, 2.33, 0.03, -0.05, 0.35, 1.85].forEach(x => xs.push(x));
  const xsS = [...new Set(xs)].sort((a, b) => a - b);
  loft(sk, xsS.map(x => ({ x, pts: heliSection(x, 40) })), (s, i, c, n) => {
    const [x, y, z] = c, side = Math.abs(n[2]);
    if (x > 4.45 && x < 5.78 && y > 1.32 - (x - 4.45) * 0.2 && n[1] > -0.1 && Math.abs(z) > 0.035) return 'glass';
    if (x > 5.0 && x < 5.72 && y > 0.55 && y < 0.95 && Math.abs(z) > 0.25 && side > 0.35) return 'glass';
    if (x > 3.55 && x < 4.4 && y > 1.25 && y < 2.12 && side > 0.55) return 'glass';
    if (x > 0.35 && x < 1.85 && y > 1.42 && y < 2.02 && side > 0.6) return 'glass';
    if (((x > -0.05 && x < 0.03) || (x > 2.25 && x < 2.33)) && y > 0.35 && y < 2.2 && side > 0.5) return 'dark';
    return 'paint';
  }, { closed: true });
  // engine cowling with intakes and exhausts
  const cowl = []; for (let x = -2.5; x <= 2.7; x += 0.26) cowl.push(x);
  const CW = curve([[-2.5, 0.15], [-2.1, 0.55], [-1.2, 0.74], [1.6, 0.78], [2.3, 0.6], [2.7, 0.2]]), CT_ = curve([[-2.5, 2.5], [-2.0, 2.85], [-1.0, 3.0], [1.4, 3.02], [2.2, 2.85], [2.7, 2.5]]);
  loft(sk, cowl.map(x => {
    const hw = CW(x), yt = CT_(x), yb = 2.25, yc = (yt + yb) / 2, hh = (yt - yb) / 2, pts = [];
    for (let k = 0; k <= 24; k++) { const th = Math.PI / 2 - 2 * Math.PI * k / 24, c = Math.cos(th), s = Math.sin(th); pts.push([hw * Math.sign(c) * Math.pow(Math.abs(c), 0.7), yc + hh * Math.sign(s) * Math.pow(Math.abs(s), 0.7)]); }
    return { x, pts };
  }), () => 'paint', { closed: true });
  for (const sd of [-1, 1]) {
    sk.geo('dark', unitSphere, M4(2.05, 2.72, sd * 0.66, 0, 0, 0, 0.42, 0.2, 0.12));
    sk.geo('dark', unitCyl, M4(-1.95, 2.72, sd * 0.78, sd * 0.35, 0, Math.PI / 2, 0.17, 0.75, 0.17));
    sk.geo('metal', unitCyl, M4(-2.3, 2.72, sd * 0.9, sd * 0.35, 0, Math.PI / 2, 0.19, 0.06, 0.19));
  }
  // tail fin, stabiliser, stub wings with rocket pods, skids, door guns, antennas, step plates
  const finShape = new T.Shape([[-7.95, 1.95], [-9.12, 1.98], [-9.72, 4.35], [-9.2, 4.45], [-8.5, 2.45]].map(([x, y]) => new T.Vector2(x, y)));
  const fin = new T.ExtrudeGeometry(finShape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 }); fin.translate(0, 0, -0.08); fin.computeVertexNormals();
  sk.geo('paint', fin);
  sk.geo('paint', unitBox, M4(-8.05, 1.98, 0, 0, 0, 0, 0.75, 0.07, 4.1));
  for (const sd of [-1, 1]) {
    sk.geo('paint', unitBox, M4(-8.05, 2.1, sd * 2.05, 0, 0, 0, 0.6, 0.32, 0.05));
    sk.geo('paint', unitBox, M4(1.05, 1.18, sd * 1.75, 0, sd * 0.08, 0, 0.95, 0.11, 1.4));
    sk.geo('dark', unitCyl, M4(1.05, 0.86, sd * 2.1, 0, 0, Math.PI / 2, 0.23, 1.7, 0.23));
    sk.geo('metal', unitCyl, M4(1.92, 0.86, sd * 2.1, 0, 0, Math.PI / 2, 0.2, 0.05, 0.2));
    sk.geo('dark', unitBox, M4(1.05, 1.06, sd * 2.1, 0, 0, 0, 0.8, 0.12, 0.08));
    sk.geo('metal', unitCyl, M4(0.6, -0.55, sd * 1.28, 0, 0, Math.PI / 2, 0.065, 4.7, 0.065));
    sk.geo('metal', unitCyl, M4(3.1, -0.42, sd * 1.28, 0, 0, Math.PI / 2 + 0.55, 0.065, 0.55, 0.065));
    for (const x of [2.1, -0.7]) {
      const p0 = new V3(x, -0.55, sd * 1.28), p1 = new V3(x, 0.2, sd * 0.85), dv = p1.clone().sub(p0), L = dv.length();
      const q = new T.Quaternion().setFromUnitVectors(new V3(0, 1, 0), dv.normalize());
      sk.geo('metal', unitCyl, new T.Matrix4().compose(p0.clone().add(p1).multiplyScalar(0.5), q, new V3(0.06, L, 0.06)));
    }
    sk.geo('dark', unitCyl, M4(1.25, 1.5, sd * 1.4, 0, 0, Math.PI / 2 - 0.22, 0.035, 1.3, 0.035));
    sk.geo('dark', unitBox, M4(0.85, 1.55, sd * 1.25, 0, 0, -0.1, 0.45, 0.2, 0.12));
    sk.geo('dark', unitBox, M4(2.29, 1.25, sd * 1.15, 0, 0, 0, 0.03, 2.0, 0.02));
    sk.geo('dark', unitBox, M4(1.1, 2.22, sd * 1.12, 0, 0, 0, 2.6, 0.04, 0.04));
  }
  sk.geo('dark', unitCyl, M4(-1.0, 2.75, 0, 0, 0, -0.5, 0.015, 0.9, 0.015));
  sk.geo('dark', unitCyl, M4(2.6, -0.1, 0, 0, 0, 0.4, 0.015, 0.6, 0.015));
  // tail numbers on both sides of the boom
  for (const sd of [-1, 1]) {
    const x = -5.0, hw = HK[0](x) + 0.012, y = (HK[1](x) + HK[2](x)) / 2;
    const q = new T.PlaneGeometry(1.4, 0.35); if (sd < 0) q.rotateY(Math.PI);
    sk.geo('decal', q, M4(x, y, sd * hw));
  }
  sk.build(body, { shadow: false });
  // main rotor: mast, hub, four drooping blades with yellow tips, ghost blades and a blur disc
  const rotor = new T.Group(); rotor.position.set(0.35, 3.0, 0); body.add(rotor);
  const rk = new Sink(k => heliMat(k, paint));
  rk.geo('metal', unitCyl, M4(0, 0.25, 0, 0, 0, 0, 0.16, 0.5, 0.16));
  rk.geo('metal', unitCyl, M4(0, 0.52, 0, 0, 0, 0, 0.44, 0.16, 0.44));
  rk.geo('dark', unitCyl, M4(0, 0.38, 0, 0, 0, 0, 0.3, 0.08, 0.3));
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
    rk.geo('blade', unitBox, M4(c * 3.6, 0.52 - 0.06, s * 3.6, -a, 0, -0.012, 6.3, 0.05, 0.5));
    rk.geo('tip', unitBox, M4(c * 6.6, 0.52 - 0.1, s * 6.6, -a, 0, -0.012, 0.32, 0.052, 0.5));
    rk.geo('metal', unitBox, M4(c * 0.62, 0.52, s * 0.62, -a, 0, 0, 0.5, 0.1, 0.24));
  }
  rk.build(rotor, { shadow: false });
  const discMat = new T.MeshBasicMaterial({ map: discTex(), transparent: true, depthWrite: false, side: T.DoubleSide, opacity: 0.8 });
  const disc = new T.Mesh(new T.CircleGeometry(6.8, 40), discMat); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.48; rotor.add(disc);
  // tail rotor on the right of the fin
  const tail = new T.Group(); tail.position.set(-9.35, 3.75, 0.28); body.add(tail);
  const tk = new Sink(k => heliMat(k, paint));
  tk.geo('metal', unitCyl, M4(0, 0, 0, 0, Math.PI / 2, 0, 0.12, 0.2, 0.12));
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; tk.geo('blade', unitBox, M4(Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0.06, 0, 0, a, 1.3, 0.16, 0.03)); }
  tk.build(tail, { shadow: false });
  const tdisc = new T.Mesh(new T.CircleGeometry(1.42, 24), discMat); tdisc.position.z = 0.06; tail.add(tdisc);
  // lights: red left, green right, white tail, flashing red beacon
  const lamp = (c, x, y, z, s = 0.09) => { const m = new T.Mesh(unitSphere, new T.MeshBasicMaterial({ color: c })); m.position.set(x, y, z); m.scale.setScalar(s); body.add(m); return m; };
  lamp('#ff3020', 1.05, 1.18, -2.47, 0.06); lamp('#30ff60', 1.05, 1.18, 2.47, 0.06); lamp('#d8d8d0', -9.16, 2.0, 0, 0.05);
  const beacon = lamp('#ff2010', -1.6, 3.08, 0, 0.1);
  return { root, body, rotor, tail, beacon };
}
W.kinds.heli = (d, g, anim) => {
  const paint = d.paint || HELI_PAINT[mapId] || HELI_PAINT.ruins;
  const h = buildHeli(paint); h.root.userData.fly = true; g.add(h.root);
  const dir = Math.sign(d.speed || 0.1), ph = rnd() * 6.28, bank = d.bank != null ? d.bank : 0.17;
  let a = ph;
  anim.push((t, dt) => {
    a += (d.speed || 0.1) * dt;
    const x = Math.cos(a) * d.r, z = Math.sin(a) * d.r, vx = -Math.sin(a) * dir, vz = Math.cos(a) * dir;
    h.root.position.set(x, d.h + Math.sin(t * 0.6 + ph) * 1.1, z);
    h.root.rotation.y = Math.atan2(-vz, vx);                       // nose along the way it flies
    h.body.rotation.set(bank * dir + Math.sin(t * 0.9 + ph) * 0.015, 0, -0.075 + Math.sin(t * 0.7) * 0.01);   // banked into the turn, nose a little down
    h.rotor.rotation.y -= 15 * dt; h.tail.rotation.z += 42 * dt;
    h.beacon.visible = ((t + ph) % 1.3) < 0.12;
  });
  return true;
};
W.vehicles = { CAR, buildCar, buildHeli, Sink };
})();
