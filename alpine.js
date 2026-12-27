/* VIER BRÜDER — mountain maps: baked light, terrain, cliffs, clouds, and Frost Base's buildings and props.
   Loaded after mil.js, whose batches it draws with (every piece with the same material ends up in one mesh).
   1. Baked light (maps with lightmap: true): when the map is built, the world's colliders and ground go into a grid of
      0.6 m cells; every corner of every face looks around in it to find how much sky it sees and which lamps reach it.
      The result (aLit: red, green, blue, open sky) scales only the sky's light, so the sun and its shadows stay sharp.
      Costs nothing while playing. The same materials get a close-up grain, wear, and snow dust where they see the sky.
   2. Terrain: the height grid of the map (terrain() in maps/frost.js) with its cliff, cut ice walls and tunnel.
   3. Kinds for the map's decor list. */
(() => {
'use strict';
const T = window.THREE, W = window.VB_WORLD, X = W && W.mil;
if (!T || !X) return;
const V3 = T.Vector3, D2R = Math.PI / 180, PI = Math.PI;
const { frame, M, cub, put, colBox, texMat, pm, kc, ctex, rnd, rr, MATS } = X;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const K = W.kinds;

/* ======================================================================================================
   1. BAKED LIGHT */
// the look of a surface close up (m.userData.look): grain = its own picture again, five times finer, near the eye; wear = blotches and
// runs of dirt, so a repeated picture never looks repeated; dust = thin snow on flat tops under the open sky; glint = sparkling snow;
// sat = how much of the picture's own colour stays
const LOOK = { grain: 0.55, wear: 0.42, dust: 0.75, glint: 0, sat: 1 };
let wearTex = null;
function wearT() {   // red: soft clouds, green: finer clouds, blue: grain, alpha: single specks. Repeats without a seam
  if (wearTex) return wearTex;
  const n = 256, d = new Uint8Array(n * n * 4), h = (x, y, s) => { let v = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 974634777) | 0; v = Math.imul(v ^ v >>> 13, 1274126177); return ((v ^ v >>> 16) >>> 0) / 4294967296; };
  const cloud = (x, y, c, s) => { const u = x / n * c, v = y / n * c, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), H = (k, l) => h((i + k) % c, (j + l) % c, s); return (H(0, 0) * (1 - p) + H(1, 0) * p) * (1 - q) + (H(0, 1) * (1 - p) + H(1, 1) * p) * q; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = (y * n + x) * 4, a = cloud(x, y, 4, 1) * 0.5 + cloud(x, y, 9, 2) * 0.3 + cloud(x, y, 21, 3) * 0.2, b = cloud(x, y, 16, 4) * 0.5 + cloud(x, y, 37, 5) * 0.3 + cloud(x, y, 80, 6) * 0.2, g = cloud(x, y, 64, 7) * 0.5 + h(x, y, 8) * 0.5;
    d[k] = clamp((a - 0.5) * 1.7 + 0.5, 0, 1) * 255; d[k + 1] = clamp((b - 0.5) * 1.9 + 0.5, 0, 1) * 255; d[k + 2] = g * 255; d[k + 3] = h(x, y, 9) * 255;
  }
  const t = new T.DataTexture(d, n, n, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return (wearTex = t);
}
W.litMat = m => {
  const L = Object.assign({}, LOOK, m.normalMap ? null : { grain: 0 }, m.userData.look), num = v => v.toFixed(3);   // signs and pictures get no grain
  m.customProgramCacheKey = () => 'vblit' + num(L.grain) + num(L.wear) + num(L.dust) + num(L.glint) + num(L.sat);
  m.onBeforeCompile = sh => {
    sh.uniforms.wearT = { value: wearT() };
    sh.vertexShader = 'attribute vec4 aLit;\nvarying vec4 vLit;\nvarying vec3 vWP;\nvarying vec3 vWN;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvLit = aLit;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wq = vec4(transformed, 1.0); vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wq = instanceMatrix * wq; wn = mat3(instanceMatrix) * wn;
        #endif
        vWP = (modelMatrix * wq).xyz; vWN = normalize(mat3(modelMatrix) * wn); }`);
    sh.fragmentShader = 'varying vec4 vLit;\nvarying vec3 vWP;\nvarying vec3 vWN;\nuniform sampler2D wearT;\nfloat vbGlint = 0.0;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        { float vd = length(vViewPosition), up = vWN.y; vec2 wu = abs(up) > 0.55 ? vWP.xz : vec2(vWP.x + vWP.z, vWP.y);
          vec4 w1 = texture2D(wearT, wu * 0.075), w2 = texture2D(wearT, wu * 0.37 + 0.31);
        #ifdef USE_MAP
          float da = texture2D(map, vUv * 5.3).g, dm = max(texture2D(map, vUv, 12.0).g, 0.05);
          diffuseColor.rgb *= clamp(1.0 + (da / dm - 1.0) * ${num(L.grain)} * (1.0 - smoothstep(5.0, 18.0, vd)), 0.6, 1.4);
        #endif
          diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.35, 0.5, 0.15))), diffuseColor.rgb, ${num(L.sat)});
          diffuseColor.rgb *= 1.0 + ${num(L.wear)} * ((w1.r - 0.5) * 0.55 + (w2.g - 0.5) * 0.4);
          float runs = texture2D(wearT, vec2((vWP.x + vWP.z) * 0.31, vWP.y * 0.022 + 0.2)).g * (0.55 + 0.45 * w2.r);
          diffuseColor.rgb *= 1.0 - ${num(L.wear)} * 0.42 * smoothstep(0.36, 0.72, runs) * (1.0 - smoothstep(0.25, 0.6, abs(up))) * vec3(0.85, 0.95, 1.0);
        #if ${L.dust > 0 ? 1 : 0}
          float sky = smoothstep(0.72, 0.97, vLit.a) * smoothstep(0.7, 0.92, up) * ${num(L.dust)}, sc = w1.r * 0.55 + w2.g * 0.45;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.62, 0.655), smoothstep(0.86 - sky * 0.62, 1.12 - sky * 0.62, sc) * step(0.01, sky));
        #endif
        #if ${L.glint > 0 ? 1 : 0}
          float sp = texture2D(wearT, wu * 3.1).a, tw = fract(sp * 7.0 + dot(normalize(vViewPosition), vec3(2.3, 3.1, 1.7)) * 1.5);
          vbGlint = step(0.93, sp) * smoothstep(0.80, 0.98, tw) * (1.0 - smoothstep(4.0, 13.0, vd)) * ${num(L.glint)};
        #endif
        }`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.directDiffuse *= 1.0 + vbGlint;\nreflectedLight.indirectDiffuse *= vLit.rgb;\nreflectedLight.indirectSpecular *= min(vLit.g, 1.0);')
      // very bright places (snow in the full sun) keep their grain instead of burning out to plain white
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = min(gl_FragColor.rgb, 0.76) + 0.24 * (1.0 - exp(-max(gl_FragColor.rgb - 0.76, 0.0) / 0.30));\n#include <tonemapping_fragment>');
  };
  return m;
};
let lamps = [], G = null, curMap = null;
// a light source that never changes: colour as [r, g, b] (1 = as bright as the open sky), reach in metres
W.addLamp = (x, y, z, col, r = 7, k = 1.5) => { lamps.push({ x, y, z, c: col.map(v => v * k), r }); };
const VX = 0.6;
function buildGrid() {
  const tr = curMap.terrain(), x0 = tr.x0, z0 = tr.z0, y0 = -6.6, nx = Math.ceil((tr.nx - 1) * tr.s / VX), nz = Math.ceil((tr.nz - 1) * tr.s / VX), ny = 34;
  const occ = new Uint8Array(nx * ny * nz), id = (i, j, k) => (j * nz + k) * nx + i;
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const a = Math.min(tr.nx - 1, Math.round((i + 0.5) * VX / tr.s)), b = Math.min(tr.nz - 1, Math.round((k + 0.5) * VX / tr.s)), q = b * tr.nx + a;
    if (tr.out[q] > 0) continue;
    const top = Math.floor((tr.H[q] - y0) / VX - 0.35); for (let j = 0; j <= top && j < ny; j++) occ[id(i, j, k)] = 1;
  }
  const e = 0.06;
  for (const b of W.world.boxes) {
    if (b.see || b.mx[1] - b.mn[1] > 30) continue;
    const thin = Math.min(b.mx[0] - b.mn[0], b.mx[1] - b.mn[1], b.mx[2] - b.mn[2]) < 0.13; if (thin) continue;    // rails and posts
    const i0 = Math.max(0, Math.floor((b.mn[0] + e - x0) / VX)), i1 = Math.min(nx - 1, Math.floor((b.mx[0] - e - x0) / VX)), j0 = Math.max(0, Math.floor((b.mn[1] + e - y0) / VX)), j1 = Math.min(ny - 1, Math.floor((b.mx[1] - e - y0) / VX)), k0 = Math.max(0, Math.floor((b.mn[2] + e - z0) / VX)), k1 = Math.min(nz - 1, Math.floor((b.mx[2] - e - z0) / VX));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      if (b.o) { const dx = x0 + (i + 0.5) * VX - b.o.x, dz = z0 + (k + 0.5) * VX - b.o.z; if (Math.abs(dx * b.o.c + dz * b.o.s) > b.o.hx + 0.2 || Math.abs(-dx * b.o.s + dz * b.o.c) > b.o.hz + 0.2) continue; }
      for (let j = j0; j <= j1; j++) occ[id(i, j, k)] = 1;
    }
  }
  // rays per axis: cosine-weighted around +x -x +y -y +z -z
  const rays = [];
  for (let a = 0; a < 6; a++) {
    const n = [0, 0, 0], ax = a >> 1; n[ax] = a & 1 ? -1 : 1; const u = [0, 0, 0], v = [0, 0, 0]; u[(ax + 1) % 3] = 1; v[(ax + 2) % 3] = 1;
    const L = []; for (let i = 0; i < 16; i++) { const r = Math.sqrt((i + 0.5) / 16), f = i * 2.39996 + 0.4, c = Math.sqrt(1 - r * r); L.push([0, 1, 2].map(q => n[q] * c + (u[q] * Math.cos(f) + v[q] * Math.sin(f)) * r)); }
    rays.push(L);
  }
  return { x0, y0, z0, nx, ny, nz, occ, cube: new Uint8Array(nx * ny * nz * 6).fill(255), rays };
}
const solid = (x, y, z) => { const i = Math.floor((x - G.x0) / VX), j = Math.floor((y - G.y0) / VX), k = Math.floor((z - G.z0) / VX); return i >= 0 && j >= 0 && k >= 0 && i < G.nx && j < G.ny && k < G.nz && G.occ[(j * G.nz + k) * G.nx + i] === 1; };
// how much open sky (0..1) a cell sees around one axis; walls give a little light back
function skyAt(i, j, k, a) {
  const q = ((j * G.nz + k) * G.nx + i) * 6 + a; if (G.cube[q] !== 255) return G.cube[q] / 254;
  const x = G.x0 + (i + 0.5) * VX, y = G.y0 + (j + 0.5) * VX, z = G.z0 + (k + 0.5) * VX; let sum = 0;
  for (const d of G.rays[a]) {
    let hit = 0, free = G.occ[(q - a) / 6] !== 1;
    for (let t = VX; t < 11; t += t < 4 ? VX : VX * 1.6) {
      if (y + d[1] * t > G.y0 + G.ny * VX) break;
      if (solid(x + d[0] * t, y + d[1] * t, z + d[2] * t)) { if (free) { hit = t; break; } } else free = true;
    }
    if (!hit) sum += d[1] < -0.15 ? 0.75 : 1; else sum += 0.10 + 0.32 * Math.min(1, hit / 9);
  }
  const v = Math.min(1, sum / 16); G.cube[q] = Math.round(v * 254); return v;
}
function skyVis(x, y, z, nx, ny, nz) {
  const i = clamp(Math.floor((x - G.x0) / VX), 0, G.nx - 1), j = clamp(Math.floor((y - G.y0) / VX), 0, G.ny - 1), k = clamp(Math.floor((z - G.z0) / VX), 0, G.nz - 1);
  let s = 0; if (nx) s += nx * nx * skyAt(i, j, k, nx > 0 ? 0 : 1); if (ny) s += ny * ny * skyAt(i, j, k, ny > 0 ? 2 : 3); if (nz) s += nz * nz * skyAt(i, j, k, nz > 0 ? 4 : 5);
  return s;
}
const DARK = [0.34, 0.37, 0.45];
// lamps sorted into 3 m squares, so a corner only asks the ones that can reach it
let bins = null;
function lampBins() {
  bins = new Map(); const S = 3;
  for (const L of lamps) for (let i = Math.floor((L.x - L.r) / S); i <= Math.floor((L.x + L.r) / S); i++) for (let k = Math.floor((L.z - L.r) / S); k <= Math.floor((L.z + L.r) / S); k++) { const q = i * 4096 + k; if (!bins.has(q)) bins.set(q, []); bins.get(q).push(L); }
}
// a map is built the same way every time, so the light worked out the first time is kept for the next match
const kept = {}; let turn_ = 0; const NONE = [];
W.bake = (P, N) => {
  const K_ = kept[curMap.id] = kept[curMap.id] || [], old = K_[turn_], sum = P.length + P[0] + P[P.length >> 1] + P[P.length - 1]; turn_++;
  if (old && old.sum === sum) return old.out;
  const out = bakeNow(P, N); K_[turn_ - 1] = { sum, out }; return out;
};
function bakeNow(P, N) {
  if (!G) { G = buildGrid(); lampBins(); }
  const n = P.length / 3, out = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    const a = v * 3, q4 = v * 4, nx = N[a], ny = N[a + 1], nz = N[a + 2]; let x = P[a], y = P[a + 1], z = P[a + 2];
    // look from just in front of the surface (further out when a thick cell swallows it)
    let o = 0.34; if (solid(x + nx * o, y + ny * o, z + nz * o)) o = 0.75;
    x += nx * o; y += ny * o; z += nz * o;
    // four looks side by side smooth out the cells
    const s = 0.3, ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz); let vis;
    if (ay >= ax && ay >= az) vis = skyVis(x - s, y, z - s, nx, ny, nz) + skyVis(x + s, y, z - s, nx, ny, nz) + skyVis(x - s, y, z + s, nx, ny, nz) + skyVis(x + s, y, z + s, nx, ny, nz);
    else if (ax >= az) vis = skyVis(x, y - s, z - s, nx, ny, nz) + skyVis(x, y + s, z - s, nx, ny, nz) + skyVis(x, y - s, z + s, nx, ny, nz) + skyVis(x, y + s, z + s, nx, ny, nz);
    else vis = skyVis(x - s, y - s, z, nx, ny, nz) + skyVis(x + s, y - s, z, nx, ny, nz) + skyVis(x - s, y + s, z, nx, ny, nz) + skyVis(x + s, y + s, z, nx, ny, nz);
    vis = Math.min(1, vis / 4 * 1.12); vis = vis * vis * (1.6 - 0.6 * vis);
    let r = lerp(DARK[0], 1, vis), g = lerp(DARK[1], 1, vis), b = lerp(DARK[2], 1, vis);
    for (const L of bins.get(Math.floor(x / 3) * 4096 + Math.floor(z / 3)) || NONE) {
      const dx = L.x - x, dy = L.y - y, dz = L.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > L.r * L.r) continue;
      const d = Math.sqrt(d2) || 1e-3, nd = (dx * nx + dy * ny + dz * nz) / d; if (nd < -0.25) continue;
      let hit = false; for (let t = 0.35; t < d - 0.65; t += 0.5) if (solid(x + dx / d * t, y + dy / d * t, z + dz / d * t)) { hit = true; break; }
      const f = 1 - d2 / (L.r * L.r), k = f * f / (1 + 0.32 * d2) * 1.7 * (0.25 + 0.75 * Math.max(0, nd)) * (hit ? 0.12 : 1);
      r += L.c[0] * k; g += L.c[1] * k; b += L.c[2] * k;
    }
    out[q4] = r; out[q4 + 1] = g; out[q4 + 2] = b; out[q4 + 3] = vis;
  }
  return out;
}
W.hooks.begin.push(m => { lamps = []; G = null; curMap = m; turn_ = 0; });
// props made by the other files (crates, drums, sandbags) get the same light
const litClones = new Map();
W.hooks.end.push((m, g) => {
  if (!m.lightmap) return;
  g.updateMatrixWorld(true);
  const p = new V3(), nm = new T.Matrix3(), im = new T.Matrix4();
  g.traverse(o => {
    if (!o.isMesh || o.userData.lit || !o.material.isMeshStandardMaterial || o.material.transparent) return;
    for (let q = o; q && q !== g; q = q.parent) if (q.userData.fly) return;
    const src = o.material; let mt = litClones.get(src); if (!mt) { mt = W.litMat(src.clone()); mt.envMap = W.env; litClones.set(src, mt); }
    const geo = o.geometry;
    if (o.isInstancedMesh) {
      const P = [], N = []; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, im); p.setFromMatrixPosition(im); P.push(p.x, p.y, p.z); N.push(0, 1, 0); }
      o.geometry = geo.clone(); o.geometry.setAttribute('aLit', new T.InstancedBufferAttribute(W.bake(P, N), 4));
    } else {
      const a = geo.attributes, P = new Float32Array(a.position.count * 3), N = new Float32Array(P.length); nm.getNormalMatrix(o.matrixWorld);
      for (let i = 0; i < a.position.count; i++) { p.fromBufferAttribute(a.position, i).applyMatrix4(o.matrixWorld).toArray(P, i * 3); p.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize().toArray(N, i * 3); }
      geo.setAttribute('aLit', new T.BufferAttribute(W.bake(P, N), 4));
    }
    o.material = mt; o.userData.lit = true;
  });
  G = null;
});

/* ======================================================================================================
   MATERIALS (names used by the batches) */
const looks = (m, look) => { m.userData.look = look; return m; };
const vcMat = (name, tile, color, o = {}) => looks(texMat(name, tile, color, Object.assign({ keepTile: true, vc: true }, o)), o.look);
Object.assign(MATS, {
  aSnow: () => vcMat('snowdrift', 7, kc('#f4f7fb', 0.63), { rough: 0.82, ns: 0.35, look: { grain: 0.3, wear: 0.14, dust: 0, glint: 1.6 } }),
  aIce: () => { const m = vcMat('ice', 3.2, kc('#ffffff', 0.74), { rough: 0.24, env: 0.5, ns: 0.6, look: { grain: 0.35, wear: 0.3, dust: 0 } }); m.emissive = new T.Color('#0a1c2c'); return m; },
  aRock: () => vcMat('rockg', 9, kc('#ffffff', 0.78), { rough: 0.95, ns: 1.7, look: { grain: 0.8, wear: 0.4, dust: 0.95 } }),
});
const WH = new T.Color(1, 1, 1);
const mixC = (a, b, t) => a.clone().lerp(b, t);

/* ======================================================================================================
   2. TERRAIN */
let TR = null;
function hAt(A, x, z) {
  const fx = clamp((x - TR.x0) / TR.s, 0, TR.nx - 1.001), fz = clamp((z - TR.z0) / TR.s, 0, TR.nz - 1.001), i = fx | 0, j = fz | 0, k = j * TR.nx + i, u = fx - i, v = fz - j;
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + TR.nx] * (1 - u) + A[k + TR.nx + 1] * u) * v;
}
const gy = (x, z) => hAt(TR.H, x, z), gy0 = (x, z) => hAt(TR.H0, x, z), outAt = (x, z) => hAt(TR.out, x, z);
W.groundAt = gy;
// triangles from a grid of points: P[row][col] = [x, y, z], C[row][col] = colour; flat = every face its own shade
function sheet(key, P, C, uvF, o = {}) {
  const pos = [], nor = [], uv = [], col = [], tri = (a, b, c, ca, cb, cc) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz); if (L < 1e-7) return; nx /= L; ny /= L; nz /= L;
    [[a, ca], [b, cb], [c, cc]].forEach(([p, q]) => { pos.push(p[0], p[1], p[2]); nor.push(nx, ny, nz); const t = uvF(p, nx, nz); uv.push(t[0], t[1]); col.push(q.r, q.g, q.b); });
  };
  for (let r = 0; r + 1 < P.length; r++) for (let c = 0; c + 1 < P[r].length; c++) {
    const a = P[r][c], b = P[r][c + 1], d = P[r + 1][c], e = P[r + 1][c + 1]; if (!a || !b || !d || !e) continue;
    const ca = C[r][c], cb = C[r][c + 1], cd = C[r + 1][c], ce = C[r + 1][c + 1];
    if (o.flip) { tri(a, d, b, ca, cd, cb); tri(b, d, e, cb, cd, ce); } else { tri(a, b, d, ca, cb, cd); tri(b, e, d, cb, ce, cd); }
  }
  if (!pos.length) return;
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  if (!o.flat) {   // smooth: average the normals of corners that share a place
    const mp = new Map(), key3 = i => Math.round(pos[i] * 200) + ',' + Math.round(pos[i + 1] * 200) + ',' + Math.round(pos[i + 2] * 200);
    for (let i = 0; i < pos.length; i += 3) { const k = key3(i), q = mp.get(k) || [0, 0, 0]; q[0] += nor[i]; q[1] += nor[i + 1]; q[2] += nor[i + 2]; mp.set(k, q); }
    const A = g.attributes.normal; for (let i = 0; i < pos.length; i += 3) { const q = mp.get(key3(i)), L = Math.hypot(q[0], q[1], q[2]) || 1; A.setXYZ(i / 3, q[0] / L, q[1] / L, q[2] / L); }
  }
  g.userData.col = col; putC(key, g);
}
// put() with a colour per corner
const _id = new T.Matrix4();
function putC(key, g) {
  const c = g.userData.col; let i = 0;
  const px = { get r() { return c[i * 3]; }, get g() { return c[i * 3 + 1]; }, get b() { const v = c[i * 3 + 2]; i++; return v; } };
  put(key, g, _id, px);
}
const roofed = (x, z) => { for (const c of TR.cuts) { if (!c.roof) continue; const q = TR.cutAt(c, x, z); if (q[0] < q[2] + c.run + 0.45 && gy0(x, z) - q[1] > c.roof + 0.15 && z < -10.05) { const o = TR.cutAt(TR.cuts[0], x, z); if (o[0] > o[2] + TR.cuts[0].run - 0.05) return q; } } return null; };

K.alpine = (d, g, anim, col) => {
  TR = curMap.terrain();
  const { s, x0, z0, nx, nz, H, H0, out, noise, fbm } = TR;
  // ---- snow: every cell of the height grid that is on the mountain
  const layer = (A, use, tint) => {
    const id = new Int32Array(nx * nz).fill(-1), P = [], N = [], U = [], C = [], I = [];
    const vtx = (i, j) => {
      const k = j * nx + i; if (id[k] >= 0) return id[k];
      const x = x0 + i * s, z = z0 + j * s;   // beside the tunnel the snow bends as if there were no tunnel under it, so its roof joins on without a crease
      const Q = A === H && H0[k] - H[k] < 0.05 && [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => roofed(x + a * s, z + b * s)) ? H0 : A;
      const hx = (Q[k + 1] - Q[k - 1]) / (2 * s), hz = (Q[k + nx] - Q[k - nx]) / (2 * s), L = Math.hypot(hx, 1, hz), c = tint(x, z, A[k], Math.hypot(hx, hz), k);
      P.push(x, A[k], z); N.push(-hx / L, 1 / L, -hz / L); U.push(x, z); C.push(c.r, c.g, c.b); return (id[k] = P.length / 3 - 1);
    };
    for (let j = 1; j < nz - 2; j++) for (let i = 1; i < nx - 2; i++) {
      const k = j * nx + i; if (Math.min(out[k], out[k + 1], out[k + nx], out[k + nx + 1]) > -0.15 || !use(x0 + (i + 0.5) * s, z0 + (j + 0.5) * s, k)) continue;
      const a = vtx(i, j), b = vtx(i + 1, j), c = vtx(i, j + 1), e = vtx(i + 1, j + 1);
      if (Math.abs(A[k] - A[k + nx + 1]) < Math.abs(A[k + 1] - A[k + nx])) I.push(a, c, e, a, e, b); else I.push(a, c, b, b, c, e);
    }
    const ge = new T.BufferGeometry(); ge.setAttribute('position', new T.Float32BufferAttribute(P, 3)); ge.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); ge.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); ge.setIndex(I);
    ge.userData.col = C; putC('aSnow', ge);
  };
  const deep = new T.Color(0.50, 0.74, 0.92), dirt = new T.Color(0.80, 0.80, 0.82);
  const worn = curMap.worn || [];
  const tint = (x, z, y, sl, k) => {
    const cut = H0[k] - H[k]; let c = WH;
    if (cut > 0.4) c = mixC(WH, deep, Math.min(1, cut / 2.4) * (0.75 + 0.5 * (noise(x * 0.7, z * 0.7) - 0.5)));
    let w = 0; for (const [wx, wz, r] of worn) { const q = 1 - Math.hypot(x - wx, z - wz) / r; if (q > w) w = q; }
    if (w > 0) c = mixC(c, dirt, Math.min(1, w * 1.6) * (0.55 + 0.45 * noise(x * 1.7, z * 1.7)));
    return c;
  };
  layer(H, () => true, tint);
  layer(H0, (x, z, k) => !!roofed(x, z) && Math.max(H0[k] - H[k], H0[k + 1] - H[k + 1], H0[k + nx] - H[k + nx], H0[k + nx + 1] - H[k + nx + 1]) > 0.02, () => WH);
  cliff(anim); cutWalls(col); roofCols(col); rimRail(col);
  far(g, anim, d); snowfall(g, anim);
  return true;
};

// low colliders inside the lip of snow so nobody strolls off by accident (a jump still gets you over)
function rimRail(col) {
  const R = TR.rim, n = R.length;
  for (let i = 0; i < n; i += 2) {
    const a = R[i], b = R[(i + 2) % n], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (TR.open.some(([ox, oz, r]) => Math.hypot(mx - ox, mz - oz) < r - 0.2)) continue;
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ix = mx + dz / L * 0.95 * SGN, iz = mz - dx / L * 0.95 * SGN, y = gy(ix, iz);
    col({ x: ix, z: iz, w: L + 0.35, d: 0.6, h: 1.15, y: y - 0.75, a: Math.atan2(dz, dx) / D2R });
  }
}
let SGN = 1;   // which side of the rim's direction is inside

/* ---------- the cliff: a cornice of snow at the top, then buttressed rock down into the clouds ---------- */
function cliff() {
  const R = TR.rim, n = R.length, { noise, fbm } = TR;
  // orientation: is the inside to the left or the right?
  let ar = 0; for (let i = 0; i < n; i++) { const a = R[i], b = R[(i + 1) % n]; ar += a[0] * b[1] - b[0] * a[1]; }
  SGN = ar > 0 ? -1 : 1;
  const O = R.map((p, i) => { const a = R[(i + n - 2) % n], b = R[(i + 2) % n], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); return [-dz / L * SGN, dx / L * SGN]; });
  const at = (i, o, y) => [R[i][0] + O[i][0] * o, y, R[i][1] + O[i][1] * o];
  const snow = [[], [], [], [], []], sC = snow.map(() => []), DEP = [0.75, 1.6, 2.8, 4.4, 6.6, 9.4, 13, 18, 25, 34, 46], rock = DEP.map(() => []), rC = DEP.map(() => []);
  const sh = new T.Color(0.82, 0.88, 1.0), rk = new T.Color(1, 1, 1), sn = new T.Color(1.75, 1.82, 1.95);
  for (let q = 0; q <= n; q++) {
    const i = q % n, x = R[i][0], z = R[i][1], h = i2 => gy(R[i][0] + O[i][0] * i2, R[i][1] + O[i][1] * i2), top = h(-0.5), ov = 0.35 + 0.5 * noise(x * 0.3 + 70, z * 0.3);
    [[-1.5, h(-1.5) + 0.03, WH], [-0.5, top + 0.07, WH], [0.2 + ov * 0.5, top - 0.02, WH], [0.32 + ov, top - 0.38, WH], [0.05 + ov * 0.3, top - 0.95, sh]].forEach(([o, y, c], r) => { snow[r].push(at(i, o, y)); sC[r].push(c); });
    DEP.forEach((dp, r) => {
      const rib = 1 - Math.abs(fbm(x * 0.13 + z * 0.02 + 10, z * 0.13 + dp * 0.012) * 2 - 1), fine = noise(x * 0.62 + dp * 0.3, z * 0.62 + dp * 0.5);
      const o = 0.0 + dp * 0.30 + (rib - 0.55) * Math.min(9, dp * 0.95) + (fine - 0.5) * Math.min(1.6, 0.5 + dp * 0.22) + (r % 3 === 2 ? 0.5 : 0);
      const y = top - dp + (noise(x * 0.5 + r * 9, z * 0.5) - 0.5) * Math.min(1.6, dp * 0.32);
      rock[r].push(at(i, o, y)); rC[r].push(rk);
    });
  }
  const flip = SGN > 0;
  sheet('aSnow', snow, sC, p => [p[0], p[2]], { flip });
  // rock shade per face: snow lies on the ledges
  const pos = rock, cols = rC;
  for (let r = 0; r + 1 < pos.length; r++) for (let q = 0; q <= n; q++) {
    const a = pos[r][q], b = pos[r + 1][q], run = Math.hypot(b[0] - a[0], b[2] - a[2]), ledge = run / Math.max(0.2, a[1] - b[1]), x = a[0], z = a[2], v = 0.62 + 0.5 * noise(x * 0.35, z * 0.35 + a[1] * 0.4);
    cols[r][q] = ledge > 0.95 + 0.5 * noise(x * 0.8, z * 0.8) ? sn : new T.Color(v, v * 0.98, v * 1.0);
  }
  cols[pos.length - 1] = cols[pos.length - 1].map(() => new T.Color(0.7, 0.7, 0.75));
  // each face takes the rock picture from the side it faces most
  const uvR = (p, nx, nz) => Math.abs(nx) > Math.abs(nz) ? [p[2], p[1]] : [p[0] + 31, p[1]];
  sheet('aRock', rock, cols, uvR, { flip, flat: true });
}

/* ---------- ice walls along the cuts, and the tunnel's vault ---------- */
const invSm = t => { let a = 0, b = 1; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (m * m * (3 - 2 * m) < t) a = m; else b = m; } return (a + b) / 2; };
function along(c, step) {   // points every step metres along a cut: { x, z, nx, nz, s }
  const out = []; let s = 0;
  for (let i = 0; i + 1 < c.pts.length; i++) {
    const a = c.pts[i], b = c.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(L / step));
    for (let j = 0; j < k + (i + 2 === c.pts.length ? 1 : 0); j++) out.push({ x: a[0] + (b[0] - a[0]) * j / k, z: a[1] + (b[1] - a[1]) * j / k, tx: (b[0] - a[0]) / L, tz: (b[1] - a[1]) / L, s: s + L * j / k });
    s += L;
  }
  for (let i = 0; i < out.length; i++) { const a = out[Math.max(0, i - 2)], b = out[Math.min(out.length - 1, i + 2)], tx = a.tx + b.tx + out[i].tx, tz = a.tz + b.tz + out[i].tz, L = Math.hypot(tx, tz); out[i].nx = -tz / L; out[i].nz = tx / L; }
  return out;
}
const iceDeep = new T.Color(0.78, 0.84, 0.92), icePale = new T.Color(1.5, 1.34, 1.24);
function cutWalls() {
  const { noise } = TR, ROWS = 9;
  TR.cuts.forEach((c, ci) => {
    const A = along(c, 0.62);
    for (const sd of [-1, 1]) {
      const wall = Array.from({ length: ROWS + 1 }, () => []), wC = wall.map(() => []), cap = [[], [], [], [], []], cC = cap.map(() => []);
      A.forEach((p, i) => {
        const probe = TR.cutAt(c, p.x + p.nx * sd * 1.2, p.z + p.nz * sd * 1.2), hw = probe[2], fl = probe[1];
        const pt = o => [p.x + p.nx * sd * o, p.z + p.nz * sd * o], b = pt(hw + 0.15), t = pt(hw + c.run + 0.35);
        const y1 = gy0(t[0], t[1]); let y0 = fl - 0.25, ok = y1 - fl > 0.45 && outAt(b[0], b[1]) < 0.6;
        // another cut opens here: leave a gap, or start above its roof
        TR.cuts.forEach((o, oi) => {
          if (oi === ci || !ok) return;
          const q = TR.cutAt(o, b[0], b[1]), q2 = TR.cutAt(o, pt(hw + c.run * 0.6)[0], pt(hw + c.run * 0.6)[1]);
          if (Math.min(q[0] - q[2], q2[0] - q2[2]) < o.run * 0.35) { if (ci === 0 && o.roof) y0 = q[1] + o.roof - 0.15; else ok = false; }
        });
        if (c.roof && roofed(p.x, p.z)) ok = false;
        if (c.roof && p.z > -10.05) ok = false;
        const push = (A_, C_, r, v, cc) => { A_[r].push(v); C_[r].push(cc); };
        for (let r = 0; r <= ROWS; r++) {
          if (!ok) { push(wall, wC, r, null, WH); continue; }
          const tt = r / ROWS, y = lerp(y0, y1 - 0.05, tt), k = invSm(clamp((y - fl) / Math.max(0.3, y1 - fl), 0, 1));
          const rough = (noise(p.s * 0.55 + sd * 40 + ci * 9, y * 0.8 + 30) - 0.5) * 0.75 + (noise(p.s * 1.7 + ci * 5, y * 1.9 + sd * 13) - 0.5) * 0.3;
          const o = hw + c.run * k - 0.14 - Math.sin(PI * tt) * (0.2 + 0.5 * Math.max(0, rough)) + Math.min(0, rough) * 0.12, q = pt(o);
          const band = noise(p.s * 0.22 + 5, y * 1.6), sh = clamp(tt * 0.75 + (band - 0.5) * 0.7, 0, 1);
          push(wall, wC, r, [q[0], y, q[1]], mixC(iceDeep, icePale, sh));
        }
        const kc_ = hw + c.run * invSm(0.86);
        [[kc_ + 0.12, lerp(fl, y1, 0.87)], [kc_ - 0.42, lerp(fl, y1, 0.82)], [kc_ - 0.52 + 0.2 * noise(p.s, 3), y1 - 0.12], [hw + c.run + 0.05, y1 + 0.10], [hw + c.run + 1.0, y1 + 0.015]].forEach(([o, y], r) => { if (!ok) { push(cap, cC, r, null, WH); return; } const q = pt(o); if (r === 4) y = gy0(q[0], q[1]) + 0.015; push(cap, cC, r, [q[0], y, q[1]], WH); });
      });
      const flip = sd > 0;
      sheet('aIce', wall, wC, (p, nx, nz) => Math.abs(nx) > Math.abs(nz) ? [p[2], p[1]] : [p[0], p[1]], { flip, flat: true });
      sheet('aSnow', cap, cC, p => [p[0], p[2]], { flip });
      // where another cut opens into this one, the end of the wall is also seen from behind
      TR.cuts.forEach((o, oi) => { if (oi === ci) return; const near = p => { const q = TR.cutAt(o, p.x + p.nx * sd * 1.6, p.z + p.nz * sd * 1.6); return q[0] < q[2] + 2.6; }; sheet('aIce', wall.map(r => r.map((v, i) => near(A[i]) ? v : null)), wC, (p, nx, nz) => Math.abs(nx) > Math.abs(nz) ? [p[2], p[1]] : [p[0], p[1]], { flip: !flip, flat: true }); sheet('aSnow', cap.map(r => r.map((v, i) => near(A[i]) ? v : null)), cC, p => [p[0], p[2]], { flip: !flip }); });
    }
    if (c.roof) vault(c);
  });
}
function vault(c) {
  const { noise } = TR, A = along(c, 0.6), n = 12, P = Array.from({ length: n + 1 }, () => []), C = P.map(() => []);
  A.forEach(p => {
    const ok = roofed(p.x, p.z) || (p.z < -9.9 && p.z > -10.9), q = TR.cutAt(c, p.x, p.z);
    for (let k = 0; k <= n; k++) {
      if (!ok) { P[k].push(null); C[k].push(WH); continue; }
      const a = PI * k / n, ro = (noise(p.s * 0.9 + 60, k * 0.8) - 0.5) * 0.36, o = Math.cos(a) * (c.pts[0][3] + 0.32 + ro), y = q[1] - 0.15 + Math.pow(Math.sin(a), 0.72) * (c.roof + 0.16 + ro * 0.6);
      P[k].push([p.x + p.nx * o, y, p.z + p.nz * o]); C[k].push(mixC(iceDeep, icePale, clamp(0.25 + 0.6 * noise(p.s * 0.5, k * 0.5 + 9), 0, 1)));
    }
  });
  // at both ends a collar of ice from the last ring out to the wall round it
  let i1 = P[0].length - 1; while (i1 > 0 && !P[0][i1]) i1--;
  for (const [i, s] of [[P[0].findIndex(v => v), -1], [i1, 1]]) {
    if (i < 0 || !P[0][i]) continue; if (s > 0 && i + 1 === P[0].length) P.forEach((r, k) => { r.push(null); C[k].push(WH); }); if (i + s < 0) continue;
    const p = A[i], q = TR.cutAt(c, p.x, p.z);
    for (let k = 0; k <= n; k++) { const a = PI * k / n, o = Math.cos(a) * (c.pts[0][3] + c.run + 0.9); P[k][i + s] = [p.x + s * p.tx * 0.04 + p.nx * o, q[1] - 0.15 + Math.pow(Math.sin(a), 0.4) * (c.roof + 1.0), p.z + s * p.tz * 0.04 + p.nz * o]; C[k][i + s] = iceDeep; }
  }
  sheet('aIce', P, C, p => [p[0] + p[2] * 0.6, p[1] + p[2] * 0.5], { flip: true, flat: true });
}
// what the tunnel's roof is to players and bullets: short slabs from its vault up to the snow above
function roofCols(col) {
  TR.cuts.forEach(c => {
    if (!c.roof) return;
    along(c, 0.5).forEach(p => {
      const q = roofed(p.x, p.z); if (!q) return;
      const top = p.z > -11.2 ? Math.max(gy0(p.x, p.z), gy0(p.x, -11.2)) : gy0(p.x, p.z), y = q[1] + c.roof; col({ x: p.x, z: p.z, w: 0.62, d: 2 * (c.pts[0][3] + c.run) + 0.9, h: top - y, y, a: Math.atan2(p.tz, p.tx) / D2R });
    });
  });
}

/* ---------- far away: the sea of clouds and the peaks standing out of it ---------- */
const CLOUD_Y = -15;
function far(g, anim, d) {
  const { noise, fbm } = TR, sun = new V3(...curMap.sun[2]).normalize();
  // the great range all round: a picture on a ring that moves with the eye at two thirds of its pace, so it feels kilometres away
  { const n = 96, R = 440, E0 = Math.tan(-3.2 * D2R) * R, E1 = Math.tan(14 * D2R) * R, P = [], U = [], I = [];
    for (let i = 0; i <= n; i++) { const a = i / n * 2 * PI; P.push(Math.cos(a) * R, E0, Math.sin(a) * R, Math.cos(a) * R, E1, Math.sin(a) * R); U.push(i / n, 0, i / n, 1); if (i < n) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    const ge = new T.BufferGeometry(); ge.setAttribute('position', new T.Float32BufferAttribute(P, 3)); ge.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); ge.setIndex(I);
    const tx = new T.TextureLoader().load('maps/sky/range.webp'); tx.wrapS = T.RepeatWrapping; tx.generateMipmaps = false; tx.minFilter = T.LinearFilter; tx.anisotropy = 4;
    const ring = new T.Mesh(ge, new T.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, fog: false, side: T.DoubleSide })); ring.renderOrder = -5; ring.frustumCulled = false; ring.userData.fly = ring.userData.lit = true;
    ring.onBeforeRender = (r, sc, cam) => { ring.matrixWorld.makeTranslation(cam.matrixWorld.elements[12] * 0.66, cam.matrixWorld.elements[13] * 0.66, cam.matrixWorld.elements[14] * 0.66); }; g.add(ring); }
  // two near peaks standing out of the clouds, real rock: [x, z, radius, height of the top]
  const ridged = (x, z) => { let s = 0, a = 0.55, f = 1, w = 1; for (let i = 0; i < 5; i++) { let n = 1 - Math.abs(noise(x * f + 13.7 * i, z * f + 7.1 * i) * 2 - 1); n *= n * w; w = clamp(n * 1.9, 0, 1); s += n * a; a *= 0.5; f *= 2.07; } return s; };
  for (const [hx, hz, r, top, flat = 0] of d.peaks || []) {
    const SEG = 72, RG = 34, P = [], U = [], CO = [], I = [];
    const hill = (x, z) => { const k = Math.hypot(x, z) / r, q = ridged((x + hx) / 26, (z + hz) / 26); return k * r < flat ? top : top - (top + 44) * Math.pow(Math.max(0, k - flat / r), 0.92) * (0.72 + 0.62 * (1 - q)) - (1 - q) * 5 * Math.min(1, k * 4); };
    for (let j = 0; j <= RG; j++) for (let i = 0; i <= SEG; i++) { const a = i / SEG * PI * 2, R = r * 1.05 * Math.pow(j / RG, 1.25), x = Math.cos(a) * R, z = Math.sin(a) * R, y = hill(x, z); P.push(x + hx, y, z + hz); U.push(a * r * 0.55, y + R * 0.4); }
    for (let j = 0; j < RG; j++) for (let i = 0; i < SEG; i++) { const a = j * (SEG + 1) + i, b = a + SEG + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
    const ge = new T.BufferGeometry(); ge.setAttribute('position', new T.Float32BufferAttribute(P, 3)); ge.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); ge.setIndex(I); ge.computeVertexNormals();
    const N = ge.attributes.normal; for (let k = 0; k < N.count; k++) { const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2], n = noise(x * 0.35, z * 0.35 + y * 0.2), t = clamp((N.getY(k) - 0.52 - 0.35 * (n - 0.5)) / 0.12, 0, 1), v = 0.72 + 0.4 * noise(x * 0.6, y * 0.5 + z * 0.3); CO.push(lerp(v, 1.85, t), lerp(v * 0.97, 1.92, t), lerp(v, 2.05, t)); }
    ge.setAttribute('color', new T.Float32BufferAttribute(CO, 3)); const me = new T.Mesh(ge, MATS.aRock()); me.userData.lit = me.userData.fly = true; g.add(me);
  }
  // clouds: a rolling white floor lit from the sun's side, turning very slowly
  const S2 = 180, R2 = 44, CP = [], CC = [], CI = [], cr = j => 26 * Math.pow(445 / 26, j / R2);
  const puff = (x, z) => { const a = fbm(x / 46 + 5, z / 46), b = 1 - Math.abs(noise(x / 17, z / 17 + 3) * 2 - 1), c = 1 - Math.abs(noise(x / 7.5 + 4, z / 7.5) * 2 - 1); return a * 13 + b * b * 3.4 + c * 1.1 - 8; };
  for (let j = 0; j <= R2; j++) for (let i = 0; i <= S2; i++) {
    const a = i / S2 * PI * 2, R = cr(j), x = Math.cos(a) * R, z = Math.sin(a) * R, y = puff(x, z), e = 3.5;
    const nrm = new V3(-(puff(x + e, z) - y) / e, 1, -(puff(x, z + e) - y) / e).normalize(), l = clamp(nrm.dot(sun) * 1.5 - 0.05, 0, 1), hgt = clamp((y + 5) / 10, 0, 1);
    CP.push(x, CLOUD_Y + y, z); const c = mixC(new T.Color('#93a3cc'), new T.Color('#fff4e6'), clamp(0.2 + 0.75 * l * (0.45 + 0.55 * hgt) + 0.12 * hgt, 0, 1)); CC.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < R2; j++) for (let i = 0; i < S2; i++) { const a = j * (S2 + 1) + i, b = a + S2 + 1; CI.push(a, a + 1, b, a + 1, b + 1, b); }
  const cg = new T.BufferGeometry(); cg.setAttribute('position', new T.Float32BufferAttribute(CP, 3)); cg.setAttribute('color', new T.Float32BufferAttribute(CC, 3)); cg.setIndex(CI);
  const sea = new T.Mesh(cg, new T.MeshBasicMaterial({ vertexColors: true })); sea.userData.fly = true; g.add(sea);
  anim.push(t => { sea.rotation.y = 0.0016 * t; sea.position.y = Math.sin(t * 0.11) * 0.5; });
  // loose wisps drifting past the cliff and over the crests of the sea
  const wt = ctex('wisp', 128, 128, (x, w, h) => { for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 4 + i * 1.35, cx = w / 2 + Math.cos(a) * r, cy = h / 2 + Math.sin(a) * r * 0.8, q = 26 - i * 0.55, gr = x.createRadialGradient(cx, cy, 0, cx, cy, q); gr.addColorStop(0, 'rgba(255,255,255,0.17)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, w, h); } }, false);
  const nW = 70, wg = new T.PlaneGeometry(1, 1), wm = new T.MeshBasicMaterial({ map: wt, color: '#fff0e2', transparent: true, opacity: 0.75, depthWrite: false, side: T.DoubleSide }), wi = new T.InstancedMesh(wg, wm, nW), L = [], o3 = new T.Object3D();
  for (let i = 0; i < nW; i++) L.push({ a: rnd() * 6.283, r: 46 + rnd() * 75, y: CLOUD_Y + rr(-1, 6.5), s: rr(16, 42), v: rr(0.004, 0.011), t: rr(-0.35, 0.35) });
  wi.userData.fly = true; wi.frustumCulled = false; g.add(wi);
  const place = t => { L.forEach((w, i) => { const a = w.a + w.v * t; o3.position.set(Math.cos(a) * w.r, w.y, Math.sin(a) * w.r); o3.rotation.set(-PI / 2 + w.t, 0, a); o3.scale.set(w.s, w.s * 0.6, 1); o3.updateMatrix(); wi.setMatrixAt(i, o3.matrix); }); wi.instanceMatrix.needsUpdate = true; };
  let nextW = 0; place(0); anim.push(t => { if (t > nextW) { nextW = t + 0.05; place(t); } });
}

/* ---------- falling snow: a box of flakes that moves with the camera, drawn by the graphics chip ---------- */
function snowfall(g, anim) {
  const n = 1500, B = 26, P = new Float32Array(n * 3), S = new Float32Array(n);
  for (let i = 0; i < n; i++) { P[i * 3] = Math.random() * B; P[i * 3 + 1] = Math.random() * B; P[i * 3 + 2] = Math.random() * B; S[i] = Math.random(); }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(P, 3)); geo.setAttribute('sd', new T.BufferAttribute(S, 1));
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, px: { value: 600 } },
    vertexShader: `attribute float sd; uniform float t, px; varying float a;
      void main() { float B = ${B.toFixed(1)}; vec3 w = position + vec3(t * (1.5 + sd), -t * (0.9 + 0.8 * sd), t * (0.5 + 0.5 * sd)) + 0.35 * vec3(sin(t * 1.3 + sd * 40.0), 0.0, cos(t * 1.1 + sd * 70.0));
        w = mod(w - cameraPosition + 0.5 * B, B) - 0.5 * B; vec4 v = viewMatrix * vec4(w + cameraPosition, 1.0); float d = length(w);
        a = smoothstep(0.6, 1.6, d) * (1.0 - smoothstep(0.32 * B, 0.5 * B, d)); gl_Position = projectionMatrix * v; gl_PointSize = clamp(px * (0.018 + 0.03 * sd) / -v.z, 1.0, 16.0); }`,
    fragmentShader: 'varying float a; void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(1.0, 0.985, 0.97, a * 0.8 * (1.0 - smoothstep(0.2, 0.5, r))); }' });
  const pt = new T.Points(geo, m); pt.frustumCulled = false; pt.userData.fly = true; g.add(pt);
  anim.push(t => { m.uniforms.t.value = t % 2000; m.uniforms.px.value = window.innerHeight * (window.VB_RATIO ? window.VB_RATIO() : 1.5); });
}

/* ======================================================================================================
   3. BUILDING KIT: shared materials, small helpers */
const tone = {}; const c = (h, k = 0.62) => tone[h + k] || (tone[h + k] = kc(h, k));
const std = (o, env) => { const m = new T.MeshStandardMaterial(Object.assign({ vertexColors: true }, o)); if (env) { m.userData.env = true; m.envMapIntensity = env; } return m; };
Object.assign(MATS, {
  aP: () => vcMat('paint', 2, '#ffffff', { rough: 0.55, metal: 0.12, env: 0.35, ns: 0.6 }),       // painted steel
  aM: () => std({ roughness: 0.38, metalness: 0.75 }, 0.8),                                        // bare metal
  aF: () => std({ roughness: 0.95, metalness: 0 }),                                                // cloth, rubber, plastic
  aW: () => vcMat('wood', 1.5, '#ffffff', { rough: 0.85, ns: 0.9, look: { sat: 0.72 } }),
  aC: () => vcMat('concrete', 2.7, '#ffffff', { rough: 0.93 }),
  aCorr: () => vcMat('corrugated2', 2.7, '#ffffff', { rough: 0.6, metal: 0.25, env: 0.4, ns: 1.3 }),
  aGrate: () => { const m = std({ map: grateTex(), roughness: 0.6, metalness: 0.5, alphaTest: 0.45, side: T.DoubleSide }, 0.5); return m; },
  aGlow: () => { const m = new T.MeshBasicMaterial({ vertexColors: true }); m.userData.noShadow = true; return m; },
  aGlass: () => { const m = pm(kc('#a9c4d2', 0.7), 0.06, 0.3, { env: 1.2, extra: { transparent: true, opacity: 0.28, depthWrite: false, side: T.DoubleSide } }); m.userData.noShadow = true; return m; },
  aSign: () => { const m = new T.MeshStandardMaterial({ map: atlas('sign').tex, roughness: 0.6, metalness: 0.1, color: kc('#ffffff', 0.72) }); m.userData.noShadow = true; return m; },
  aPost: () => { const m = new T.MeshStandardMaterial({ map: atlas('post').tex, roughness: 0.8, color: kc('#ffffff', 0.66) }); m.userData.noShadow = true; return m; },
  aScr: () => { const m = new T.MeshBasicMaterial({ map: atlas('scr').tex }); m.userData.noShadow = true; return m; },
  // walls and floors of the buildings
  aRed: () => texMat('paint', 2.4, kc('#b8392b', 0.72), { rough: 0.55, metal: 0.12, env: 0.3, keepTile: true, ns: 0.7 }),
  aLinLo: () => texMat('paint', 2.4, kc('#6d8a7e', 0.68), { rough: 0.6, keepTile: true, ns: 0.4 }),
  aLinUp: () => texMat('paint', 2.4, kc('#d8d4c2', 0.66), { rough: 0.7, keepTile: true, ns: 0.4 }),
  aLino: () => texMat('floor', 4, kc('#c7b9a4', 0.72), { rough: 0.7, keepTile: true, ns: 0.5 }),
  aTread: () => texMat('metal', 1.1, kc('#8d9296', 0.5), { rough: 0.6, metal: 0.35, env: 0.35, keepTile: true, ns: 0.8 }),
  aLog: () => looks(texMat('wood', 1.7, kc('#8a5a38', 0.8), { rough: 0.9, keepTile: true, ns: 1.4 }), { sat: 0.72 }),
  aPine: () => looks(texMat('wood', 1.5, kc('#dcae78', 0.78), { rough: 0.85, keepTile: true, ns: 0.8 }), { sat: 0.75 }),
  aConc: () => texMat('concrete', 2.7, kc('#b4b6ba', 0.66), { ns: 1.0 }),
  aConcD: () => texMat('concrete', 2.7, kc('#83868c', 0.62), { ns: 1.0 }),
  aGrn: () => texMat('corrugated2', 2.7, kc('#8fa39a', 0.76), { rough: 0.6, metal: 0.25, env: 0.35, ns: 1.4 }),
  aBlu: () => texMat('corrugated2', 2.7, kc('#a9bccb', 0.86), { rough: 0.6, metal: 0.2, env: 0.35, keepTile: true, ns: 1.3 }),
  aTin: () => texMat('corrugated2', 2.7, kc('#8b9096', 0.62), { rough: 0.55, metal: 0.4, env: 0.45, ns: 1.4 }),
});
function grateTex() {
  return ctex('grate', 64, 64, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = '#ffffff'; for (let i = 0; i < 4; i++) { x.fillRect(0, i * 16, w, 6); x.fillRect(i * 16, 0, 3, h); } });
}
/* text, posters and screens: each lives in one texture per kind. slot(name, cells, draw) returns its place [u0, v0, u1, v1] */
const AT = {};
const ATS = { sign: [1024, 2048, 1, 32], post: [1024, 1024, 4, 4], scr: [1024, 512, 4, 2] };
function atlas(n) {
  if (AT[n]) return AT[n];
  const [w, h] = ATS[n], cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const t = new T.CanvasTexture(cv); t.anisotropy = 4; return (AT[n] = { cv, x: cv.getContext('2d'), tex: t, ids: {}, n: 0 });
}
function slot(n, key, draw) {
  const A = atlas(n), [w, h, cx, cy] = ATS[n]; let i = A.ids[key]; const cw = w / cx, ch = h / cy;
  if (i == null) { i = A.ids[key] = A.n++; const x = A.x; x.save(); x.translate((i % cx) * cw, Math.floor(i / cx) * ch); x.beginPath(); x.rect(0, 0, cw, ch); x.clip(); draw(x, cw, ch); x.restore(); A.tex.needsUpdate = true; }
  const px = (i % cx) * cw, py = Math.floor(i / cx) * ch; return [px / w, 1 - (py + ch) / h, (px + cw) / w, 1 - py / h, cw, ch];
}
function face(key, S, w, h, m, part = 1) {   // a flat picture w x h; part = how much of the slot's width it uses
  const g = new T.PlaneGeometry(w, h), uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, S[0] + (S[2] - S[0]) * part * uv.getX(k), S[1] + (S[3] - S[1]) * uv.getY(k)); put(key, g, m);
}
// signs have all lengths: they are packed side by side in rows 64 high
function signSlot(key, pw, draw) {
  const A = atlas('sign'), [w, h] = ATS.sign; let p = A.ids[key];
  if (!p) { if (A.px == null) { A.px = 0; A.py = 0; } if (A.px + pw > w) { A.px = 0; A.py += 64; } p = A.ids[key] = [A.px, A.py]; A.px += pw + 4; const x = A.x; x.save(); x.translate(p[0], p[1]); x.beginPath(); x.rect(0, 0, pw, 64); x.clip(); draw(x, pw, 64); x.restore(); A.tex.needsUpdate = true; }
  return [(p[0] + 0.5) / w, 1 - (p[1] + 63.5) / h, (p[0] + pw - 0.5) / w, 1 - (p[1] + 0.5) / h];
}
const FONT = '"Barlow Condensed", "Arial Narrow", Impact, sans-serif';
// a painted sign on a face frame (local +z points out of the wall); text fills the plate
function plate(ff, text, x, y, w, h, bg = '#22303a', fg = '#eee8da', o = {}) {
  const S = signSlot(text + bg + Math.round(w / h * 8), Math.min(1016, Math.round(w / h * 64)), (q, pw, H_) => {
    q.fillStyle = bg; q.fillRect(0, 0, pw, H_); if (o.line !== false) { q.strokeStyle = fg; q.globalAlpha = 0.6; q.lineWidth = 2; q.strokeRect(4, 4, pw - 8, H_ - 8); q.globalAlpha = 1; }
    q.fillStyle = fg; q.textAlign = 'center'; q.textBaseline = 'middle'; let fs = o.fs || 50; q.font = `700 ${fs}px ${FONT}`; while (q.measureText(text).width > pw - 22 && fs > 9) { fs -= 1; q.font = `700 ${fs}px ${FONT}`; }
    q.fillText(text, pw / 2, H_ / 2 + 2);
    for (let i = 0; i < 26; i++) { q.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},${0.05 + (i % 5) * 0.02})`; q.fillRect((i * 97) % pw, (i * 41) % H_, 4 + (i * 13) % 26, 1 + i % 3); }
  });
  face('aSign', S, w, h, ff.m(x, y, 0.021));
  if (o.back !== false) cub('aP', ff, x - w / 2 - 0.02, y - h / 2 - 0.02, 0, x + w / 2 + 0.02, y + h / 2 + 0.02, 0.018, { col: c('#3a3d40') });
}
const F0 = frame(0, 0, 0);
// the lowest ground under a footprint (half sizes hw, hd in frame f): a thing standing there never shows a gap below it
const low = (f, hw, hd) => Math.min(gy(...f.at(0, 0)), gy(...f.at(hw, hd)), gy(...f.at(hw, -hd)), gy(...f.at(-hw, hd)), gy(...f.at(-hw, -hd)));
// inner height of a gable roof (wall height H, ridge rh higher, building dp deep) above a place z from the middle
const gableY = (H, rh, dp, z) => H + rh * (1 - Math.abs(z) / (dp / 2)) - 0.03;
const _u = new V3(0, 1, 0), _d = new V3(), _qq = new T.Quaternion();
function uvM(g, su, sv) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; }
// a round bar from a to b ([x, y, z])
function rod(key, a, b, r, col, seg = 6, r2 = r) {
  _d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = _d.length(); if (L < 1e-4) return;
  const g = uvM(new T.CylinderGeometry(r2, r, L, seg, 1, r < 0.05), 6.28 * r, L);
  put(key, g, new T.Matrix4().compose(new V3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _qq.setFromUnitVectors(_u, _d.normalize()), new V3(1, 1, 1)), col);
}
// a square beam from a to b, w wide and h high
function beam(key, a, b, w, h, col) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz), g = new T.BoxGeometry(L, h, w); const uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getY(i) + p.getZ(i));
  put(key, g, M((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, -Math.atan2(dz, dx), 0, Math.asin(dy / L)), col);
}
// a standing cylinder in frame f: centre x, z, from y up h
function cyl(key, f, x, y, z, r, h, col, seg = 12, r2 = r) { put(key, uvM(new T.CylinderGeometry(r2, r, h, seg), 6.28 * r, h), f.m(x, y + h / 2, z), col); }
// a lying cylinder along local x
function log(key, f, x, y, z, r, L, col, seg = 12, ry = 0) { const g = uvM(new T.CylinderGeometry(r, r, L, seg), 6.28 * r, L); g.rotateZ(PI / 2); put(key, g, f.m(x, y, z, ry), col); }
/* contact shade: the soft dark rim where a thing meets the floor it stands on. One texture, one mesh for the whole map.
   contact(f, x0, z0, x1, z1, y): round a footprint; y = floor height, or null to follow the snow. contactRoom: along the inside of four walls */
Object.assign(MATS, {
  aShade: () => { const m = new T.MeshBasicMaterial({ color: '#04070c', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, map: ctex('shade', 64, 64, (x, w, h) => { const d = x.createImageData(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const e = Math.max(0, 1 - Math.hypot(1 - i / (w - 1), j / (h - 1))); d.data[(j * w + i) * 4 + 3] = 255 * 0.62 * Math.pow(e, 1.7); } x.putImageData(d, 0, 0); }, false) }); m.userData.noShadow = true; return m; },
  aStain: () => { const m = looks(new T.MeshStandardMaterial({ map: stainTex(), transparent: true, depthWrite: false, roughness: 0.75, color: kc('#ffffff', 0.72), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { grain: 0, wear: 0.2, dust: 0 }); m.userData.noShadow = true; return m; },
});
const UP = [0, 1, 0];
function flat(key, pts, uvs, idx) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([].concat(...pts), 3)); g.setAttribute('normal', new T.Float32BufferAttribute([].concat(...pts.map(() => UP)), 3)); g.setAttribute('uv', new T.Float32BufferAttribute([].concat(...uvs), 2)); g.setIndex(idx); put(key, g, _id); }
function contact(f, x0, z0, x1, z1, y, r = 0.32, inset = 0.05) {
  const X_ = [x0 - r, x0 + inset, x1 - inset, x1 + r], Z_ = [z0 - r, z0 + inset, z1 - inset, z1 + r], U_ = [0, 1, 1, 0], P = [], U = [], I = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const q = f.at(X_[i], Z_[j]); P.push([q[0], y == null ? gy(...q) + 0.03 : y + 0.007, q[1]]); U.push([U_[i], U_[j]]); }
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { if (i === 1 && j === 1 && inset < 0.2) continue; const a = j * 4 + i, b = a + 1, c_ = a + 4, e = a + 5; (i === j) ? I.push(a, c_, e, a, e, b) : I.push(a, c_, b, b, c_, e); }
  flat('aShade', P, U, I);
}
function contactRoom(f, x0, z0, x1, z1, y, sides = 'nesw', r = 0.55) {
  const A = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], B_ = [[x0 + r, z0 + r], [x1 - r, z0 + r], [x1 - r, z1 - r], [x0 + r, z1 - r]];
  for (let i = 0; i < 4; i++) { if (!sides.includes('nesw'[i])) continue; const k = (i + 1) % 4, P = [A[i], A[k], B_[k], B_[i]].map(([x, z]) => { const q = f.at(x, z); return [q[0], y + 0.006, q[1]]; }); flat('aShade', P, [[1, 1], [1, 1], [0, 1], [0, 1]], [0, 2, 1, 0, 3, 2]); }
}
/* stains and litter painted on floors and walls: oil, trodden snow, rust running down, wet patches (one atlas of four) */
function stainTex() {
  return ctex('stain', 1024, 256, (x, w, h) => {
    let s = 7; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, n = 256; x.clearRect(0, 0, w, h);
    const cell = (i, fn) => { x.save(); x.translate(i * n, 0); x.beginPath(); x.rect(2, 2, n - 4, n - 4); x.clip(); fn(); x.restore(); }, blob = (cx, cy, r, col, a) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(0.55, `rgba(${col},${a * 0.75})`); g.addColorStop(1, `rgba(${col},0)`); x.fillStyle = g; x.fillRect(cx - r, cy - r, 2 * r, 2 * r); };
    cell(0, () => { for (let i = 0; i < 46; i++) { const a = R() * 6.28, d = Math.pow(R(), 0.8) * 84; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 8 + R() * 30, '14,12,10', 0.34); } for (let i = 0; i < 60; i++) { x.fillStyle = 'rgba(10,9,8,.5)'; x.beginPath(); x.arc(20 + R() * 216, 20 + R() * 216, 1 + R() * 3, 0, 7); x.fill(); } });
    cell(1, () => { for (let i = 0; i < 90; i++) { const a = R() * 6.28, d = Math.pow(R(), 0.75) * 96; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 6 + R() * 26, '236,242,250', 0.30); } for (let i = 0; i < 420; i++) { const a = R() * 6.28, d = 30 + R() * 90; x.fillStyle = `rgba(240,245,252,${0.4 + R() * 0.5})`; x.beginPath(); x.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 0.7 + R() * 2.4, 0, 7); x.fill(); } x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 7; i++) { x.save(); x.translate(60 + R() * 136, 60 + R() * 136); x.rotate(R() * 1.2 - 0.6); x.fillStyle = 'rgba(0,0,0,.75)'; for (let k = 0; k < 6; k++) x.fillRect(-9, -20 + k * 7, 18, 4); x.restore(); } });
    cell(2, () => { for (let i = 0; i < 44; i++) { const cx = 14 + R() * 228, l = 50 + R() * R() * 190, g = x.createLinearGradient(0, 4, 0, 4 + l), a = 0.12 + R() * 0.3; g.addColorStop(0, `rgba(92,48,22,${a})`); g.addColorStop(0.4, `rgba(80,46,26,${a * 0.6})`); g.addColorStop(1, 'rgba(70,44,30,0)'); x.fillStyle = g; x.fillRect(cx, 4, 1.5 + R() * 7, l); } });
    cell(3, () => { for (let i = 0; i < 34; i++) { const a = R() * 6.28, d = Math.pow(R(), 0.8) * 80; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 14 + R() * 34, '20,24,30', 0.2); } });
  }, false);
}
const STAIN = { oil: 0, snow: 1, rust: 2, wet: 3 };
function stain(kind, m, w, h) { const k = STAIN[kind], g = new T.PlaneGeometry(w, h, Math.max(1, Math.round(w / 1.2)), Math.max(1, Math.round(h / 1.2))), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (k + 0.01 + uv.getX(i) * 0.98) / 4, uv.getY(i)); put('aStain', g, m); }
const spot = (kind, f, x, y, z, w, h = w, a = rnd() * 6.28) => stain(kind, f.m(x, y + 0.009, z, a, -PI / 2), w, h);                 // on a floor
// a rail or kerb along the inside of a building's walls from y0 to y1, out = how far it stands off, cut where an opening is
function wallRail(f, w, dp, th, Y, open, y0, y1, out, key, co, sides = 'nesw') {
  for (const sd of sides) {
    const ns = sd === 'n' || sd === 's', L = (ns ? w : dp) / 2 - th, at = (ns ? dp : w) / 2 - th, s = sd === 'n' || sd === 'w' ? -1 : 1; let a = -L;
    const cuts = (open[sd] || []).filter(([, , b0, b1]) => b0 < y1 && b1 > y0).map(([o, ow]) => [o - ow / 2 - 0.08, o + ow / 2 + 0.08]).sort((p, q) => p[0] - q[0]); cuts.push([L, L]);
    for (const [c0, c1] of cuts) { if (c0 - a > 0.1) ns ? box(key, f, a, Y + y0, s * at, c0, Y + y1, s * (at - out), co) : box(key, f, s * at, Y + y0, a, s * (at - out), Y + y1, c0, co); a = Math.max(a, c1); }
  }
}
// steel (or timber) roof trusses under a gable roof, standing on its tie beams at the places xs, with purlins between them
function trusses(f, w, dp, th, Y, H, rh, xs, key, co, k = 0.1) {
  const in2 = dp / 2 - th, yR = z => Y + gableY(H, rh, dp, z) - k * 0.8, P = (x, y, z) => { const q = f.at(x, z); return [q[0], y, q[1]]; };
  for (const x of xs) {
    for (const s of [-1, 1]) { beam(key, P(x, yR(in2), s * in2), P(x, yR(0), 0), k, k, co); beam(key, P(x, Y + H - 0.05, 0), P(x, yR(in2 * 0.5), s * in2 * 0.5), k * 0.7, k * 0.7, co); beam(key, P(x, Y + H - 0.05, s * in2 * 0.5), P(x, yR(in2 * 0.5), s * in2 * 0.5), k * 0.7, k * 0.7, co); }
    box(key, f, x - k / 2, Y + H - 0.1, -k / 2, x + k / 2, yR(0), k / 2, co); if (key === 'aP') box('aP', f, x - k * 0.62, Y + H - 0.24, -0.2, x + k * 0.62, Y + H + 0.1, 0.2, c('#4a5154'));
  }
  for (const s of [-1, 1]) for (const u of [0.25, 0.5, 0.75]) box(key, f, -w / 2 + th, yR(in2 * u) + 0.0, s * in2 * u - k * 0.35, w / 2 - th, yR(in2 * u) + k * 0.7, s * in2 * u + k * 0.35, co);
}
const runs = (ff, x, y, w, h) => stain('rust', ff.m(x, y - h / 2, 0.012), w, h);                                                    // down a wall, from y
function wheel(key, f, x, y, z, R, r, col, n = 20, axis = 'z') { const g = new T.TorusGeometry(R, r, 6, n); if (axis === 'y') g.rotateX(PI / 2); if (axis === 'x') g.rotateY(PI / 2); put(key, g, f.m(x, y, z), col); }
const box = (key, f, x0, y0, z0, x1, y1, z1, col, o) => cub(key, f, Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), Object.assign({ col }, o));
const lamp = (x, y, z, col, r, k) => W.addLamp && W.addLamp(x, y, z, col, r, k);
const WARM = [1.0, 0.62, 0.28], TUNG = [1.0, 0.82, 0.55], COOL = [0.8, 0.95, 1.0], REDL = [1.0, 0.16, 0.08], ICEB = [0.25, 0.7, 1.0];
// icicles along an edge from a to b (tops at a's and b's height)
function icicles(a, b, n, L = 0.5) {
  for (let i = 0; i < n; i++) {
    const t = (i + rnd()) / n, l = L * (0.25 + rnd() * rnd() * 1.1), r = 0.012 + l * 0.045;
    const g = new T.ConeGeometry(r, l, 5, 1, true); g.rotateX(PI); put('aIce', g, M(lerp(a[0], b[0], t), lerp(a[1], b[1], t) - l / 2, lerp(a[2], b[2], t)), c('#ffffff', 1.5));
  }
}
// thick soft snow on top of a flat thing: rounded edges, fatter in the middle
function snowPad(f, x0, z0, x1, z1, y, h = 0.18, over = 0.06) {
  const w = x1 - x0 + 2 * over, d = z1 - z0 + 2 * over, nx = Math.max(3, Math.min(14, Math.round(w / 0.9) + 2)), nz = Math.max(3, Math.min(14, Math.round(d / 0.9) + 2)), g = new T.PlaneGeometry(w, d, nx, nz); g.rotateX(-PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv, ph = rnd() * 9;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), z = p.getZ(i); const u = Math.abs(x) / (w / 2), v = Math.abs(z) / (d / 2), e = Math.max(u, v);
    // the outer ring of points hangs down as the edge of the snow, the next one is pulled out to its shoulder
    let y2; if (e > 0.999) y2 = -0.02; else { const q = f.at(x + (x0 + x1) / 2, z + (z0 + z1) / 2); y2 = h * (0.8 + 0.35 * Math.sin(q[0] * 1.1 + ph) * Math.cos(q[1] * 0.9 + ph)); if (Math.abs(Math.abs(x) - (w / 2 - w / nx)) < 1e-3) x = Math.sign(x) * (w / 2 - Math.min(0.07, w / nx)); if (Math.abs(Math.abs(z) - (d / 2 - d / nz)) < 1e-3) z = Math.sign(z) * (d / 2 - Math.min(0.07, d / nz)); }
    p.setXYZ(i, x, y2, z); uv.setXY(i, x + ph, z);
  }
  g.computeVertexNormals(); put('aSnow', g, f.m((x0 + x1) / 2, y, (z0 + z1) / 2), WH);
  const b = new T.PlaneGeometry(w, d); b.rotateX(PI / 2); put('aSnow', b, f.m((x0 + x1) / 2, y - 0.02, (z0 + z1) / 2), WH);   // its underside, seen where it hangs over
}
// a bank of snow against something: rises softly out of the ground, no collider. half (-1, 1): only the side of local -z or +z, for
// a bank against a thin wall that must not come out on its other side
function bank(x, z, rx, rz, h, y = null, a = 0, half = 0) {
  const P = [], C = [], n = 18, m = 7, ca = Math.cos(a), sa = Math.sin(a), ph = x * 1.7 + z;
  for (let r = 0; r <= m; r++) { const row = [], cr = []; for (let i = 0; i <= n; i++) { const t = half ? i / n * PI * half : i / n * PI * 2, q = r / m, k = 1 + 0.17 * Math.sin(t * 2 + ph) + 0.1 * Math.sin(t * 5 + ph * 2), lx = Math.cos(t) * q * rx * 1.35 * k, lz = Math.sin(t) * q * rz * 1.35 * k, px = x + lx * ca + lz * sa, pz = z - lx * sa + lz * ca, e = 1 - q * q; row.push([px, (y == null ? gy(px, pz) : y) - 0.03 + h * Math.pow(e, 1.7) * (0.92 + 0.16 * Math.sin(px * 3 + pz * 2)), pz]); cr.push(WH); } P.push(row); C.push(cr); }
  sheet('aSnow', P, C, p => [p[0], p[2]], { flip: half < 0 });
}
// things that move: one mesh with a colour per corner. build(add): add(geometry, matrix, colour); second list = see-through glass
let dynMat = null, dynGlass = null, dynGlow = null;
function dyn(g, build) {
  const A = [], Gs = [], Gl = []; build((ge, m, co) => A.push([ge, m, co]), (ge, m) => Gs.push([ge, m]), (ge, m, co) => Gl.push([ge, m, co]));
  const mk = (list, mat) => {
    const P = [], N = [], C = [], I = [], v = new V3(), nm = new T.Matrix3(); let n = 0;
    list.forEach(([ge, m, co = WH]) => { const a = ge.attributes; nm.getNormalMatrix(m); for (let i = 0; i < a.position.count; i++) { v.fromBufferAttribute(a.position, i).applyMatrix4(m); P.push(v.x, v.y, v.z); v.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); C.push(co.r, co.g, co.b); } const ix = ge.index ? ge.index.array : [...Array(a.position.count).keys()]; for (let i = 0; i < ix.length; i++) I.push(ix[i] + n); n += a.position.count; });
    const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(P, 3)); b.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); b.setAttribute('color', new T.Float32BufferAttribute(C, 3)); b.setIndex(I); return new T.Mesh(b, mat);
  };
  dynMat = dynMat || new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }); dynMat.envMap = W.env;
  dynGlass = dynGlass || new T.MeshStandardMaterial({ color: '#8fb0c2', roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.35, depthWrite: false, side: T.DoubleSide });
  dynGlow = dynGlow || new T.MeshBasicMaterial({ vertexColors: true });
  const o = new T.Group(); if (A.length) { const me = mk(A, dynMat); me.castShadow = me.receiveShadow = true; o.add(me); } if (Gs.length) o.add(mk(Gs, dynGlass)); if (Gl.length) o.add(mk(Gl, dynGlow));
  o.userData.fly = true; g.add(o); return o;
}
const BX = new T.BoxGeometry(1, 1, 1), CY = new T.CylinderGeometry(1, 1, 1, 12), SP = new T.SphereGeometry(1, 10, 7);
const mB = (x0, y0, z0, x1, y1, z1) => new T.Matrix4().makeScale(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).setPosition((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
const mR = (a, b, r) => { _d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = _d.length(); return new T.Matrix4().compose(new V3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), new T.Quaternion().setFromUnitVectors(_u, _d.normalize()), new V3(r, L, r)); };

/* blinking lights (red mast lights, helipad edge lights) and plumes of steam: each kind is a single draw */
let blinks = [], plumes = [];
W.hooks.begin.push(() => { blinks = []; plumes = []; });
const blink = (x, y, z, col, size = 0.5, period = 0, phase = 0) => blinks.push([x, y, z, ...col, size, period, phase]);
const plume = (x, y, z, size, rise, op, col = [1, 1, 1]) => { for (let i = 0; i < 12; i++) plumes.push([x, y, z, ...col, size, rise, (i + rnd() * 0.6) / 12, op]); };
function pointFx(g, anim) {
  const px = { value: 600 }, t = { value: 0 }; anim.push(q => { t.value = q % 3600; px.value = window.innerHeight * (window.VB_RATIO ? window.VB_RATIO() : 1.5); });
  const mk = (rows, vs, blend) => {
    if (!rows.length) return; const ge = new T.BufferGeometry(); ge.setAttribute('position', new T.Float32BufferAttribute(rows.flatMap(r => r.slice(0, 3)), 3)); ge.setAttribute('cl', new T.Float32BufferAttribute(rows.flatMap(r => r.slice(3, 6)), 3)); ge.setAttribute('q', new T.Float32BufferAttribute(rows.flatMap(r => [r[6], r[7], r[8], r[9] || 0]), 4));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: blend, uniforms: { t, px }, vertexShader: `attribute vec3 cl; attribute vec4 q; uniform float t, px; varying vec4 v; void main() { vec3 p = position; float s = q.x, a = 1.0; ${vs} vec4 m = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * m; gl_PointSize = min(px * s / -m.z, 400.0); v = vec4(cl, a); }`,
      fragmentShader: 'varying vec4 v; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float k = max(0.0, 1.0 - r); gl_FragColor = vec4(v.rgb, v.a * k * k); }' });
    const p = new T.Points(ge, m); p.frustumCulled = false; p.userData.fly = true; g.add(p);
  };
  mk(blinks, 'a = q.y > 0.0 ? smoothstep(0.62, 0.8, sin(6.2832 * (t / q.y + q.z))) : 0.9; ', T.AdditiveBlending);
  mk(plumes, 'float l = fract(t * 0.13 + q.z); p += vec3(l * q.y * 0.55 + 0.25 * sin(l * 9.0 + q.z * 40.0) * l, l * q.y * (1.0 - 0.35 * l), l * q.y * 0.22); s = q.x * (0.5 + 2.6 * l); a = q.w * smoothstep(0.0, 0.12, l) * (1.0 - l); ', T.NormalBlending);
}

/* ---------- ground works ---------- */
// concrete retaining wall along pts holding back the higher ground behind it (its left side when walking the points):
// { pts, h: fixed top | leave out to follow the ground behind, low: height of the ground in front,
//   gaps: [[u0, u1]] nothing there | [[u0, u1, y]] wall only above y | [[u0, u1, null, y]] wall only up to y (steps lead over it) }
K.retwall = (d, g, anim, col) => {
  const [a, b] = d.pts, L = Math.hypot(b[0] - a[0], b[1] - a[1]), f = frame(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0]) / D2R), n = Math.round(L / 1.2), t = 0.42, bk = d.back || -1;
  const gap = u => (d.gaps || []).find(q => u > q[0] && u < q[1]);
  for (let i = 0; i < n; i++) {
    const u0 = i * L / n, u1 = (i + 1) * L / n, um = (u0 + u1) / 2, q = f.at(um, bk * 1.0), low = d.low || 0, gp = gap(um), cut = gp && gp[3] != null, top = cut ? gp[3] - 0.1 : d.h != null ? d.h : Math.max(gy0(...f.at(u0, bk)), gy0(...f.at(u1, bk))) + 0.16; if (top - low < 0.25) continue;
    let y0 = low - 0.5; if (gp && !cut) { if (gp[2] == null || gp[2] > top - 0.2) continue; y0 = gp[2]; }
    cub('aConc', f, u0, y0, -t / 2, u1, top, t / 2); colBox(col, f, um, 0, u1 - u0, t, top - y0, y0);
    cub('aConcD', f, u0, top, -t / 2 - 0.05, u1, top + 0.1, t / 2 + 0.05); if (cut) { colBox(col, f, um, 0, u1 - u0, t + 0.1, 0.1, top); continue; } snowPad(f, u0, -t / 2, u1, t / 2, top + 0.1, 0.12 + rnd() * 0.05, 0.08);
    if (!gp && i % 3 === 1 && top - low > 1) { cub('aConcD', f, u0 - 0.2, low - 0.4, bk > 0 ? -t / 2 - 0.24 : t / 2, u0 + 0.2, top - 0.25, bk > 0 ? -t / 2 : t / 2 + 0.24); colBox(col, f, u0, -bk * (t / 2 + 0.12), 0.4, 0.24, top - low + 0.15, low - 0.4); snowPad(f, u0 - 0.2, bk > 0 ? -t / 2 - 0.24 : t / 2, u0 + 0.2, bk > 0 ? -t / 2 : t / 2 + 0.24, top - 0.25, 0.09, 0.02); const w0 = f.at(um, -bk * t / 2 * 0.8), w1 = f.at(um, -bk * (t / 2 + 0.14)); rod('aM', [w0[0], low + 0.55, w0[1]], [w1[0], low + 0.5, w1[1]], 0.05, c('#5a4a40'), 8); runs(f.sub(um, -bk * t / 2, bk > 0 ? 180 : 0), 0, low + 0.52, 0.34, 0.6); }
    if (!gp && top - low > 1 && rnd() < 0.4) runs(f.sub(um, -bk * t / 2, bk > 0 ? 180 : 0), 0, top - 0.02, 0.8 + rnd() * 0.5, Math.min(top - low - 0.2, 1.1 + rnd() * 1.2));
    const e0 = f.at(u0, -bk * (t / 2 + 0.05)), e1 = f.at(u1, -bk * (t / 2 + 0.05)); if (rnd() < 0.7) icicles([e0[0], top + 0.02, e0[1]], [e1[0], top + 0.02, e1[1]], 7, 0.55);
  }
  return true;
};
// tunnel mouth: concrete frame with a heavy steel door standing open
K.portal = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), w = 2.5, h = 2.55, y = d.y || 0;   // local +z = out of the hill
  for (const s of [-1, 1]) { box('aConc', f, s * w / 2, y - 0.3, -0.45, s * (w / 2 + 0.55), y + h, 0.55); colBox(col, f, s * (w / 2 + 0.275), 0.05, 0.55, 1.0, h, y); }
  box('aConc', f, -w / 2 - 0.55, y + h, -0.45, w / 2 + 0.55, y + h + 0.65, 0.55); colBox(col, f, 0, 0.05, w + 1.1, 1.0, 0.65, y + h);
  for (let i = 0; i < 12; i++) box('aP', f, -w / 2 - 0.55 + i * (w + 1.1) / 12, y + h - 0.02, 0.55, -w / 2 - 0.55 + (i + 1) * (w + 1.1) / 12, y + h + 0.16, 0.565, c(i % 2 ? '#d9a514' : '#1d1d1d'));
  plate(f.sub(0, 0.56, 0), 'STOLLEN 1', 0, y + h + 0.4, 1.7, 0.34, '#1f2a33');
  snowPad(f, -w / 2 - 0.55, -0.45, w / 2 + 0.55, 0.55, y + h + 0.65, 0.22); const p = f.at(-w / 2, 0.57), q = f.at(w / 2, 0.57); icicles([p[0], y + h, p[1]], [q[0], y + h, q[1]], 16, 0.6);
  // door leaf folded back against the wall
  const df = f.sub(w / 2 + 0.6, 0.62, 8); box('aP', df, 0, y + 0.08, 0, 1.25, y + 2.4, 0.12, c('#4d6b62')); for (const yy of [0.5, 1.95]) box('aM', df, 0, y + yy, 0.12, 1.2, y + yy + 0.09, 0.17, c('#777b7e')); { const k = c('#c9ccd0'), A = df.at(0.75, 0.1), B_ = df.at(0.75, 0.27); wheel('aM', df, 0.75, y + 1.25, 0.24, 0.2, 0.025, k); rod('aM', [A[0], y + 1.25, A[1]], [B_[0], y + 1.25, B_[1]], 0.035, c('#888'), 8); for (const q of [0, 1, 2]) { const u = Math.cos(q * PI / 3) * 0.2, v = Math.sin(q * PI / 3) * 0.2, P = df.at(0.75 - u, 0.24), Q = df.at(0.75 + u, 0.24); rod('aM', [P[0], y + 1.25 - v, P[1]], [Q[0], y + 1.25 + v, Q[1]], 0.014, k, 5); } for (const h of [0.35, 1.25, 2.1]) box('aM', df, -0.06, y + h, -0.03, 0.1, y + h + 0.18, 0.15, c('#5d6366')); }
  colBox(col, df, 0.62, 0.08, 1.25, 0.2, 2.4, y);
  const lp = f.at(0, 0.95); box('aGlow', f, -0.16, y + h + 0.06, 0.54, 0.16, y + h + 0.14, 0.72, c('#ffc46a', 1)); lamp(lp[0], y + 2.3, lp[1], WARM, 8, 2.0);
  return true;
};
// timber props and a string of lamps through the tunnel
K.props = (d, g, anim, col) => {
  const cu = TR.cuts.find(q => q.id === d.cut), A = along(cu, 0.5), HANG = []; let last = -9;
  A.forEach(p => {
    if (p.s < d.from || p.s > d.to || p.s - last < 2.6) return; last = p.s;
    const y = gy(p.x, p.z), f = frame(p.x, p.z, Math.atan2(p.tz, p.tx) / D2R), hw = 1.36, h = 2.42;
    for (const s of [-1, 1]) { box('aW', f, -0.1, y - 0.2, s * hw - 0.1, 0.1, y + h, s * hw + 0.1, c('#7d6a55', 0.7)); colBox(col, f, 0, s * hw, 0.2, 0.2, h, y - 0.2); }
    box('aW', f, -0.12, y + h, -hw - 0.22, 0.12, y + h + 0.22, hw + 0.22, c('#75624e', 0.7)); for (const s of [-1, 1]) beam('aW', [...f.at(0, s * hw).slice(0, 1), y + h - 0.5, f.at(0, s * hw)[1]], [f.at(0, s * (hw - 0.5))[0], y + h, f.at(0, s * (hw - 0.5))[1]], 0.1, 0.1, c('#75624e', 0.7));
    const q = f.at(0, 0.0); HANG.push([f.at(0, 0.09)[0], y + h - 0.02, f.at(0, 0.09)[1]]); cyl('aF', f, 0, y + h - 0.16, 0, 0.035, 0.16, c('#222')); put('aGlow', new T.SphereGeometry(0.075, 8, 6), M(q[0], y + h - 0.2, q[1]), c('#ffd79a', 1)); lamp(q[0], y + h - 0.32, q[1], WARM, 7.5, 2.1);
  });
  // the cable between them
  let pr = null; HANG.forEach(q => { if (pr) { const m = [(pr[0] + q[0]) / 2, (pr[1] + q[1]) / 2 - 0.09, (pr[2] + q[2]) / 2]; rod('aF', pr, m, 0.013, c('#1b1b1b'), 5); rod('aF', m, q, 0.013, c('#1b1b1b'), 5); } pr = q; });
  return true;
};
// the snow arch over the crevasse: { x0, x1, z, w, th }
K.icebridge = (d, g, anim, col) => {
  const n = 16, L = d.x1 - d.x0, m = 8, P = Array.from({ length: m + 1 }, () => []), C = P.map(() => []), S = [[], [], [], []], SC = S.map(() => []), { noise } = TR;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = d.x0 + L * t, arch = 4 * t * (1 - t), zc = d.z + 0.5 * Math.sin(t * 3.1), top = lerp(gy0(d.x0, d.z), gy0(d.x1, d.z), t) + 0.26 * arch - 0.10 * Math.pow(1 - arch, 6), w = d.w / 2 + 0.5 * (1 - arch) + 0.25 * (noise(i * 0.7, 3) - 0.5), th = d.th + (1 - arch) * (1 - arch) * 2.6;
    for (let k = 0; k <= m; k++) { const a = PI + PI * k / m, ro = 1 + 0.16 * (noise(i * 0.9, k * 1.1 + 40) - 0.5); P[k].push([x, top - 0.06 + Math.sin(a) * th * ro, zc + Math.cos(a) * w * 1.04 * ro]); C[k].push(mixC(iceDeep, icePale, clamp(Math.abs(Math.cos(a)) * 0.8 + 0.3 * noise(i, k), 0, 1))); }
    const kn = clamp(arch * 3.2, 0, 1), wk = w * (0.55 + 0.45 * kn); [[-1.12, -0.26], [-0.86, 0.06], [0.86, 0.06], [1.12, -0.26]].forEach(([o, y], r) => { const z = zc + o * wk; S[r].push([x, lerp(gy0(x, z) - 0.07, top + y, kn), z]); SC[r].push(WH); });
    if (i < n) { const x2 = x + L / n / 2; col({ x: x2, z: zc, w: L / n + 0.04, d: 2 * w, h: th * 0.75, y: top + 0.03 - th * 0.75 }); }
  }
  sheet('aIce', P, C, p => [p[0], p[1] + p[2]], { flat: true }); for (const flip of [true, false]) sheet('aSnow', S, SC, p => [p[0], p[2]], { flip });
  for (const s of [-1, 1]) for (let i = 3; i < n - 3; i += 0.4) { const t = (i + rnd() * 0.3) / n, x = d.x0 + L * t, arch = 4 * t * (1 - t), w = d.w / 2 + 0.5 * (1 - arch), th = d.th + (1 - arch) * (1 - arch) * 2.6, o = 0.45 + 0.35 * rnd(), y = lerp(gy0(d.x0, d.z), gy0(d.x1, d.z), t) + 0.26 * arch - 0.06 - th * Math.sqrt(1 - o * o) * 0.82, z = d.z + 0.5 * Math.sin(t * 3.1) + s * o * w; icicles([x, y, z], [x, y, z], 1, 1.0); }
  return true;
};

/* ---------- furniture and gear (frame f, y = the floor it stands on) ---------- */
const GREY = '#5b6064', DGREY = '#33373a', OLIVE = '#59603f', CREAM = '#d9d2bd', BRASS = '#b58c3c';
const wcol = (h, k = 0.8) => c(h, k);
function ceilLamp(f, x, y, z, len = 1.2, alongZ = false, col = TUNG, r = 9, k = 2.6) {
  const w = alongZ ? 0.11 : len / 2, d = alongZ ? len / 2 : 0.11; box('aP', f, x - w - 0.04, y - 0.05, z - d - 0.04, x + w + 0.04, y, z + d + 0.04, c('#c9cbc6')); box('aGlow', f, x - w, y - 0.08, z - d, x + w, y - 0.05, z + d, c('#fff0d0', 1));
  const p = f.at(x, z); lamp(p[0], y - 0.35, p[1], col, r, k);
}
// steel shade lamp hanging on a cable
function pendant(f, x, y, z, drop = 0.9, r = 8, k = 2.0, col = WARM, roof = y) {   // roof = height of the ceiling its cable is fixed to
  const p = f.at(x, z); rod('aF', [p[0], roof, p[1]], [p[0], y - drop, p[1]], 0.014, c('#1a1a1a'), 5); cyl('aP', f, x, roof - 0.09, z, 0.06, 0.09, c('#2b2f31'), 10); put('aP', new T.CylinderGeometry(0.05, 0.24, 0.2, 14, 1, true), f.m(x, y - drop - 0.08, z), c('#38524a')); put('aP', flipped(new T.CylinderGeometry(0.045, 0.235, 0.2, 14, 1, true)), f.m(x, y - drop - 0.08, z), c('#e8e2d2'));
  put('aGlow', new T.SphereGeometry(0.075, 8, 6), f.m(x, y - drop - 0.14, z), c('#ffe0a6', 1)); lamp(p[0], y - drop - 0.3, p[1], col, r, k);
}
const flipped = g => X.flipGeo(g);
function chair(f, x, y, z, a, solid, col = '#4c5a52') {
  const q = f.sub(x, z, a); box('aF', q, -0.23, y + 0.44, -0.22, 0.23, y + 0.5, 0.22, c(col)); box('aF', q, -0.22, y + 0.62, 0.19, 0.22, y + 0.98, 0.24, c(col)); cyl('aM', q, 0, y + 0.06, 0, 0.03, 0.4, c('#888')); rod('aM', [q.at(0, 0.2)[0], y + 0.46, q.at(0, 0.2)[1]], [q.at(0, 0.24)[0], y + 0.7, q.at(0, 0.24)[1]], 0.018, c('#888'), 5);
  colBox(solid, q, 0, 0, 0.44, 0.44, 0.95, y); contact(q, -0.12, -0.12, 0.12, 0.12, y, 0.28, 0.08);
  for (let i = 0; i < 5; i++) { const an = i * 1.257, e = q.at(Math.cos(an) * 0.27, Math.sin(an) * 0.27), o = q.at(0, 0); rod('aM', [o[0], y + 0.1, o[1]], [e[0], y + 0.04, e[1]], 0.018, c('#777'), 4); }
}
const SCR = {
  radar: (x, w, h) => { x.fillStyle = '#021208'; x.fillRect(0, 0, w, h); x.strokeStyle = '#1f8f4a'; x.lineWidth = 2; for (let r = 24; r < 125; r += 25) { x.beginPath(); x.arc(w / 2, h / 2, r, 0, 7); x.stroke(); } x.beginPath(); x.moveTo(w / 2, 5); x.lineTo(w / 2, h - 5); x.moveTo(5, h / 2); x.lineTo(w - 5, h / 2); x.stroke(); for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(90,255,140,${0.03 * (30 - i) / 5})`; x.beginPath(); x.moveTo(w / 2, h / 2); x.arc(w / 2, h / 2, 118, -1 - i * 0.03, -0.96 - i * 0.03); x.fill(); } x.fillStyle = '#b6ffca'; [[170, 70], [86, 160], [190, 150]].forEach(([a, b]) => { x.beginPath(); x.arc(a, b, 5, 0, 7); x.fill(); }); },
  wave: (x, w, h) => { x.fillStyle = '#04101c'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(80,140,190,.35)'; for (let i = 0; i < w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.moveTo(0, i); x.lineTo(w, i); x.stroke(); } ['#6fe0ff', '#ffd05a', '#8dff9a'].forEach((q, k) => { x.strokeStyle = q; x.lineWidth = 3; x.beginPath(); for (let i = 0; i < w; i += 3) { const b = Math.exp(-Math.pow((i - 90 - k * 40) / 34, 2)); x.lineTo(i, 55 + k * 72 + Math.sin(i * 0.35 + k) * (4 + 34 * b)); } x.stroke(); }); },
  text: (x, w, h) => { x.fillStyle = '#0a0d08'; x.fillRect(0, 0, w, h); x.font = '700 19px monospace'; ['> STATION 3842M', 'WIND  74 KM/H  NW', 'TEMP  -31.4 C', 'DRILL 2117.6 M', 'CORE  0419  OK', 'SEILBAHN: STANDBY', 'GEN 1 OK  GEN 2 OK', '!! ICE SHIFT 0.4MM', '> LISTENING...', '_'].forEach((t, i) => { x.fillStyle = t[0] === '!' ? '#ff7a4a' : '#ffc061'; x.fillText(t, 14, 28 + i * 23); }); },
  topo: (x, w, h) => { x.fillStyle = '#071a26'; x.fillRect(0, 0, w, h); for (let k = 0; k < 11; k++) { x.strokeStyle = k > 7 ? '#ffd27a' : '#4fb0c9'; x.lineWidth = 1.6; x.beginPath(); for (let a = 0; a <= 6.3; a += 0.12) { const r = (118 - k * 10) * (1 + 0.22 * Math.sin(a * 3 + k * 0.35) + 0.1 * Math.sin(a * 5 - k * 0.6)); x.lineTo(w / 2 + 12 + Math.cos(a) * r, h / 2 + Math.sin(a) * r * 0.8); } x.closePath(); x.stroke(); } x.fillStyle = '#ff5136'; x.beginPath(); x.arc(w / 2 + 12, h / 2, 6, 0, 7); x.fill(); },
  bars: (x, w, h) => { x.fillStyle = '#100c08'; x.fillRect(0, 0, w, h); for (let i = 0; i < 14; i++) { const v = 0.25 + 0.7 * Math.abs(Math.sin(i * 1.7)); x.fillStyle = v > 0.8 ? '#ff6a3a' : '#ffae42'; x.fillRect(14 + i * 17, h - 20 - v * 190, 11, v * 190); } },
  core: (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#cfeeff'); g.addColorStop(1, '#0f3f66'); x.fillStyle = '#03090f'; x.fillRect(0, 0, w, h); x.fillStyle = g; x.fillRect(40, 10, 60, h - 20); x.strokeStyle = 'rgba(0,20,40,.6)'; for (let i = 0; i < 26; i++) { x.beginPath(); x.moveTo(40, 14 + i * 9 + (i * 7) % 5); x.lineTo(100, 14 + i * 9 + (i * 5) % 7); x.stroke(); } x.fillStyle = '#9fe2ff'; x.font = '700 17px monospace'; ['0 M', '500 M', '1000 M', '1500 M', '2000 M'].forEach((t, i) => x.fillText('- ' + t, 108, 24 + i * 52)); },
};
const screen = (f, kind, x, y, z, w, h, tilt = 0) => face('aScr', slot('scr', kind, SCR[kind]), w, h, f.m(x, y, z, 0, tilt));
// desk against local -z with the operator on +z: monitors, keyboard, a bank of switches
function consoleDesk(f, y, w, scr, col, o = {}) {
  box('aP', f, -w / 2, y, -0.36, w / 2, y + 0.72, 0.1, c('#5f7069')); box('aP', f, -w / 2 - 0.02, y + 0.72, -0.4, w / 2 + 0.02, y + 0.77, 0.42, c('#c5c0ae')); for (const s of [-1, 1]) box('aP', f, s * w / 2 - 0.03, y, -0.36, s * w / 2 + 0.03, y + 0.74, 0.38, c('#4f5d57'));
  const n = scr.length, sw = Math.min(0.62, w / n - 0.12);
  scr.forEach((k, i) => { const x = (i + 0.5) / n * w - w / 2, h = sw * 0.72, yb = y + 0.82; box('aP', f, x - sw / 2 - 0.05, yb, -0.34, x + sw / 2 + 0.05, yb + h + 0.1, 0.02, c('#454c4b')); screen(f, k, x, yb + h / 2 + 0.05, 0.027, sw, h); box('aF', f, x - 0.2, y + 0.77, 0.16, x + 0.2, y + 0.795, 0.33, c('#26292b')); });
  for (let i = 0; i < w * 9; i++) { const x = -w / 2 + 0.1 + i / 9; if (x < w / 2 - 0.05) put('aGlow', BX, f.m(x, y + 0.79, 0.08, 0, 0, 0, 0.022, 0.02, 0.022), c(['#ff4a2a', '#ffb52e', '#4cff7a', '#e8e4d8'][(i * 7) % 4], 0.9)); }
  contact(f, -w / 2, -0.36, w / 2, 0.1, y, 0.5); colBox(col, f, 0, 0, w, 0.8, o.h || 1.15, y); const p = f.at(0, 0.5); lamp(p[0], y + 1.1, p[1], [0.4, 0.75, 0.7], 3.2, 0.8);
}
function rack(f, x, y, z, a, col, k = 0) {   // server / radio rack 0.6 x 0.6 x 2
  const q = f.sub(x, z, a); box('aP', q, -0.3, y, -0.3, 0.3, y + 2.0, 0.28, c('#2e3437')); 
  for (let i = 0; i < 11; i++) { const yy = y + 0.12 + i * 0.165; box('aP', q, -0.26, yy, 0.28, 0.26, yy + 0.145, 0.30, c(['#3f484b', '#59625f', '#474f4a'][(i + k) % 3])); for (let j = 0; j < 5; j++) if ((i * 5 + j * 3 + k) % 4) put('aGlow', BX, q.m(-0.2 + j * 0.1, yy + 0.075, 0.302, 0, 0, 0, 0.028, 0.016, 0.01), c(['#49ff7a', '#ffb52e', '#59c8ff', '#ff5236'][(i + j * 2 + k) % 4], 0.95)); }
  colBox(col, q, 0, 0, 0.62, 0.6, 2.0, y); contact(q, -0.3, -0.3, 0.3, 0.28, y);
}
function locker(f, x, y, z, a, col, name, shade = '#5d7a70') {
  const q = f.sub(x, z, a); box('aP', q, -0.3, y, -0.25, 0.3, y + 1.85, 0.23, c(shade)); box('aF', q, -0.27, y + 0.05, 0.23, -0.262, y + 1.8, 0.236, c('#222')); for (let i = 0; i < 4; i++) box('aF', q, -0.16, y + 1.52 + i * 0.06, 0.231, 0.16, y + 1.54 + i * 0.06, 0.236, c('#20292a')); box('aM', q, 0.2, y + 0.95, 0.23, 0.23, y + 1.08, 0.26, c('#aaa')); if (name) plate(q.sub(0, 0.23, 0), name, 0, y + 1.38, 0.5, 0.11, '#e4dcc6', '#23262a', { line: false, back: false }); colBox(col, q, 0, 0, 0.6, 0.5, 1.85, y); contact(q, -0.3, -0.25, 0.3, 0.23, y);
}
function crate(f, x, y, z, a, w, h, d, col, shade = '#a98256', o = {}) {
  const q = f.sub(x, z, a), k = wcol(shade), k2 = wcol(shade, 0.62), t = 0.03, b = 0.09;
  box('aW', q, -w / 2 + t, y + t, -d / 2 + t, w / 2 - t, y + h - t, d / 2 - t, k2);
  for (const s of [-1, 1]) { for (const yy of [y, y + h - b]) { box('aW', q, -w / 2, yy, s * (d / 2 - t), w / 2, yy + b, s * d / 2, k); box('aW', q, s * (w / 2 - t), yy, -d / 2, s * w / 2, yy + b, d / 2, k); } for (const r of [-1, 1]) { box('aW', q, s * w / 2 - s * b, y, r * (d / 2 - t), s * w / 2, y + h, r * d / 2, k); box('aW', q, s * (w / 2 - t), y, r * (d / 2 - b), s * w / 2, y + h, r * d / 2, k); } }
  for (const s of [-1, 1]) box('aW', q, -w / 2, y + h - t, s * d / 2 - s * b, w / 2, y + h, s * d / 2, k);
  if (o.text) plate(q.sub(0, d / 2, 0), o.text, 0, y + h * 0.55, w * 0.62, 0.17, '#a98256', '#2a2018', { line: false, back: false });
  if (o.snow) snowPad(q, -w / 2, -d / 2, w / 2, d / 2, y + h, 0.16, 0.04);
  contact(q, -w / 2, -d / 2, w / 2, d / 2, o.onSnow ? null : y);
  colBox(col, q, 0, 0, w, d, h, y);
}
const DR = [[0, 0], [0.27, 0], [0.29, 0.02], [0.29, 0.29], [0.302, 0.3], [0.302, 0.32], [0.29, 0.33], [0.29, 0.55], [0.302, 0.56], [0.302, 0.58], [0.29, 0.59], [0.29, 0.86], [0.27, 0.88], [0.26, 0.87], [0, 0.87]];
let drumG = null;
function drum(f, x, y, z, col, shade = '#a8382a', o = {}) { drumG = drumG || uvM(new T.LatheGeometry(DR.map(([a, b]) => new T.Vector2(a, b)), 16), 1.8, 0.9); put('aP', drumG, f.m(x, y, z, x * 7), c(shade)); if (o.snow) put('aSnow', new T.SphereGeometry(0.3, 10, 4, 0, 6.29, 0, 1.57), f.m(x, y + 0.86, z, 0, 0, 0, 1, 0.45, 1), WH); contact(f, x - 0.24, z - 0.24, x + 0.24, z + 0.24, o.onSnow ? null : y, 0.3, 0.1); if (o.col !== false) colBox(col, f, x, z, 0.56, 0.56, 0.88, y); }
function pipeRun(pts, r, key, co, fl = true) { for (let i = 0; i + 1 < pts.length; i++) { rod(key, pts[i], pts[i + 1], r, co, 9); if (i) put(key, new T.SphereGeometry(r * 1.12, 9, 7), M(...pts[i]), co); if (fl) for (const t of [0.12, 0.88]) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), e = 0.03 / L; const at = q => a.map((v, k) => v + (b[k] - v) * q); rod(key, at(t - e), at(t + e), r * 1.45, co, 9); } } }
// a rod that carries a pipe or tray from the ceiling
function hanger(f, x, z, y0, y1, r) { const p = f.at(x, z); rod('aM', [p[0], y0 - 0.02, p[1]], [p[0], y1, p[1]], 0.012, c('#8d9498'), 5); }
function extinguisher(ff, y) { box('aP', ff, -0.05, y + 0.1, 0, 0.05, y + 0.34, 0.03, c('#2b2f31')); cyl('aP', ff, 0, y, 0.09, 0.07, 0.42, c('#c02a1c', 0.8), 10); cyl('aF', ff, 0, y + 0.42, 0.09, 0.03, 0.07, c('#111')); }
const POST = {
  safety: (x, w, h) => { x.fillStyle = '#e0b32a'; x.fillRect(0, 0, w, h); x.fillStyle = '#1c1c1c'; x.beginPath(); x.moveTo(w / 2, 24); x.lineTo(w - 46, 150); x.lineTo(46, 150); x.fill(); x.fillStyle = '#e0b32a'; x.font = `700 92px ${FONT}`; x.textAlign = 'center'; x.fillText('!', w / 2, 142); x.fillStyle = '#1c1c1c'; x.font = `700 40px ${FONT}`; x.fillText('ABSTURZGEFAHR', w / 2, 196); x.font = `600 24px ${FONT}`; x.fillText('LONG WAY DOWN', w / 2, 228); },
  peak: (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f2a65a'); g.addColorStop(1, '#f7e3c0'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#27486b'; x.beginPath(); x.moveTo(0, h); x.lineTo(60, 120); x.lineTo(110, 160); x.lineTo(165, 60); x.lineTo(w, 190); x.lineTo(w, h); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(165, 60); x.lineTo(196, 103); x.lineTo(172, 96); x.lineTo(150, 112); x.lineTo(143, 88); x.fill(); x.fillStyle = '#a3281c'; x.fillRect(0, 208, w, 48); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `700 36px ${FONT}`; x.fillText('SEILBAHN 3842', w / 2, 244); },
  map: (x, w, h) => { x.fillStyle = '#d9cfae'; x.fillRect(0, 0, w, h); x.strokeStyle = '#8a6a3c'; for (let k = 0; k < 9; k++) { x.beginPath(); for (let a = 0; a <= 6.3; a += 0.15) { const r = (112 - k * 11) * (1 + 0.24 * Math.sin(a * 3 + k * 0.4) + 0.1 * Math.sin(a * 7)); x.lineTo(125 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.85); } x.closePath(); x.stroke(); } x.strokeStyle = '#b3261a'; x.lineWidth = 3; x.beginPath(); x.moveTo(20, 230); x.lineTo(80, 160); x.lineTo(125, 128); x.lineTo(210, 60); x.stroke(); x.fillStyle = '#b3261a'; x.font = '700 22px sans-serif'; x.fillText('X', 118, 136); },
  notes: (x, w, h) => { x.fillStyle = '#8a6a48'; x.fillRect(0, 0, w, h); ['#efe9d8', '#f2e2a0', '#dfe7ea', '#efe9d8', '#e9c7b8', '#efe9d8'].forEach((q, i) => { x.save(); x.translate(48 + (i % 3) * 78, 66 + Math.floor(i / 3) * 118); x.rotate((i * 1.7 % 1 - 0.5) * 0.25); x.fillStyle = q; x.fillRect(-32, -46, 64, 92); x.fillStyle = 'rgba(40,40,60,.6)'; for (let k = 0; k < 8; k++) x.fillRect(-26, -34 + k * 9, 30 + (k * 17) % 22, 2.5); x.fillStyle = '#c02a1c'; x.beginPath(); x.arc(0, -42, 4, 0, 7); x.fill(); x.restore(); }); },
  gauges: (x, w, h) => { x.fillStyle = '#8b978f'; x.fillRect(0, 0, w, h); for (let i = 0; i < 6; i++) { const cx = 46 + (i % 3) * 82, cy = 50 + Math.floor(i / 3) * 84; x.fillStyle = '#23282a'; x.beginPath(); x.arc(cx, cy, 36, 0, 7); x.fill(); x.fillStyle = '#f1ead6'; x.beginPath(); x.arc(cx, cy, 30, 0, 7); x.fill(); x.strokeStyle = '#333'; x.lineWidth = 2; for (let a = -2.4; a < 0.9; a += 0.4) { x.beginPath(); x.moveTo(cx + Math.cos(a) * 24, cy + Math.sin(a) * 24); x.lineTo(cx + Math.cos(a) * 29, cy + Math.sin(a) * 29); x.stroke(); } const n = -2.2 + i * 0.5; x.strokeStyle = '#c02a1c'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(n) * 24, cy + Math.sin(n) * 24); x.stroke(); } for (let i = 0; i < 9; i++) { x.fillStyle = ['#c02a1c', '#d8a31d', '#3f9a55'][i % 3]; x.beginPath(); x.arc(26 + i * 26, 216, 9, 0, 7); x.fill(); } },
  cards: (x, w, h) => { x.fillStyle = '#2d4a3c'; x.fillRect(0, 0, w, h); [['A', '#b3261a'], ['K', '#222'], ['Q', '#b3261a'], ['J', '#222'], ['10', '#b3261a']].forEach(([t, q], i) => { x.save(); x.translate(50 + i * 38, 130 + (i % 2) * 14); x.rotate((i - 2) * 0.16); x.fillStyle = '#f4efe2'; x.fillRect(-24, -36, 48, 72); x.fillStyle = q; x.font = '700 32px Georgia, serif'; x.textAlign = 'center'; x.fillText(t, 0, 10); x.restore(); }); },
  calendar: (x, w, h) => { x.fillStyle = '#efe9da'; x.fillRect(0, 0, w, h); x.fillStyle = '#a3281c'; x.fillRect(0, 0, w, 56); x.fillStyle = '#fff'; x.font = `700 36px ${FONT}`; x.textAlign = 'center'; x.fillText('DEZEMBER', w / 2, 41); x.fillStyle = '#333'; x.font = `600 22px ${FONT}`; for (let i = 0; i < 31; i++) { const cx = 28 + (i % 7) * 33, cy = 88 + Math.floor(i / 7) * 34; x.fillText(i + 1, cx, cy); if (i < 21) { x.strokeStyle = '#c02a1c'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(cx - 10, cy - 15); x.lineTo(cx + 10, cy + 3); x.stroke(); } } },
  four: (x, w, h) => { x.fillStyle = '#1b1f22'; x.fillRect(0, 0, w, h); x.fillStyle = '#c9a24a'; x.textAlign = 'center'; x.font = `700 58px ${FONT}`; x.fillText('VIER', w / 2, 74); x.fillText('BRÜDER', w / 2, 128); for (let i = 0; i < 4; i++) { const cx = 50 + i * 52; x.beginPath(); x.moveTo(cx - 19, 160); x.lineTo(cx, 178); x.lineTo(cx + 19, 160); x.lineTo(cx + 19, 176); x.lineTo(cx, 196); x.lineTo(cx - 19, 176); x.fill(); } x.font = `600 22px ${FONT}`; x.fillText('GIPFELSTATION', w / 2, 230); },
};
const poster = (ff, kind, x, y, w, h, z = 0.012) => face('aPost', slot('post', kind, POST[kind]), w, h, ff.m(x, y, z));

/* ---------- the drill station: a red hall on steel legs across the crevasse ---------- */
K.drillstation = (d, g, anim, col) => {
  const f = frame(d.x, d.z, 0), Y = d.y, w = 20, dp = 11, H = 3.7, zb = d.z;
  const win = [-4.4, -2.2, 0, 2.2, 4.4].map(o => [o, 1.9, 0.95, 2.55]);
  K.bldg({ x: d.x, z: d.z, w, d: dp, h: H, th: 0.3, y0: Y, wall: 'aRed', frameMat: 'steelDk', snow: true, parapet: 0.5, floor: false, base: false, lining: ['aLinLo', 'aLinUp', 1.2], ov: 0.12,
    parapetGap: { w: [-1.1, 0.95], e: [-5.7, -4.35] },
    open: { n: [[-7.5, 1.5, 0, 2.3, 'door'], [7.5, 1.5, 0, 2.3, 'door'], ...win], s: [...win, [-7.6, 1.6, 0.95, 2.35], [7.6, 1.6, 0.95, 2.35]], w: [[3.0, 1.5, 0, 2.3, 'door'], [-3.2, 1.8, 0.95, 2.35]], e: [[-2.5, 1.5, 0, 2.3, 'door'], [2.2, 1.8, 0.95, 2.35]] },
    lamps: [['w', 1.9, 2.75], ['e', -1.4, 2.75], ['n', 6.2, 2.75], ['n', -6.2, 2.75], ['s', -6.2, 2.75], ['s', 6.2, 2.75]] }, g, anim, col);
  // panel seams, a cream band with the station's name, a white stripe under the windows
  for (const [side, L] of [['n', w], ['s', w], ['w', dp], ['e', dp]]) {
    const ff = X.faceFrame(f, w, dp, side, 0), n = Math.round(L / 1.25);
    for (let i = 0; i <= n; i++) { const u = -L / 2 + i * L / n; if (i % 2 === 0 || i === n) box('aP', ff, u - 0.035, Y + 2.75, 0, u + 0.035, Y + H, 0.05, c('#8e2a20')); }
    box('aP', ff, -L / 2 - 0.05, Y + 2.72, 0, L / 2 + 0.05, Y + 2.8, 0.06, c('#d8d2c2')); box('aP', ff, -L / 2 - 0.05, Y - 0.32, -0.02, L / 2 + 0.05, Y + 0.02, 0.05, c('#2f3436'));
    if (side === 's' || side === 'n') { const pf = ff.sub(0, 0.05, 0); plate(pf, 'GIPFELSTATION  3842 M', 0, Y + 3.26, 7.2, 0.62, '#d8d2c2', '#8e2a20', { line: false }); plate(ff, 'VB-04', side === 's' ? 8.4 : -8.6, Y + 3.26, 1.7, 0.62, '#d8d2c2', '#8e2a20', { line: false }); }
    const a = ff.at(-L / 2, 0.14), b = ff.at(L / 2, 0.14); icicles([a[0], Y + H - 0.02, a[1]], [b[0], Y + H - 0.02, b[1]], Math.round(L * 3.4), 0.5);
  }
  // floor with the drill's shaft in the middle, footings on both rims, trusses across the gap
  const hx = 1.6, hz = 1.6;
  [[-w / 2, -dp / 2, -hx, dp / 2], [hx, -dp / 2, w / 2, dp / 2], [-hx, -dp / 2, hx, -hz], [-hx, hz, hx, dp / 2]].forEach(([x0, z0, x1, z1]) => { box('aLino', f, x0, Y - 0.06, z0, x1, Y, z1, null, { skip: 'Y' }); box('aConcD', f, x0, Y - 0.32, z0, x1, Y - 0.06, z1, null, { skip: 'y' }); colBox(col, f, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0.32, Y - 0.32); });
  for (const s of [-1, 1]) { const x0 = s * 5.6, x1 = s * (w / 2 - 0.15); box('aConc', f, x0, -1.6, -dp / 2 + 0.15, x1, Y - 0.32, dp / 2 - 0.15); colBox(col, f, (x0 + x1) / 2, 0, Math.abs(x1 - x0), dp - 0.3, Y - 0.32 + 1.6, -1.6); }
  for (const z of [-5.2, -1.75, 1.75, 5.2]) {
    const k = c('#6b3a2c'), A = (x, y) => [f.at(x, z)[0], y, f.at(x, z)[1]]; box('aP', f, -6, Y - 0.72, z - 0.12, 6, Y - 0.32, z + 0.12, k); box('aP', f, -6, Y - 0.74, z - 0.17, 6, Y - 0.7, z + 0.17, k);
    for (const s of [-1, 1]) { beam('aP', A(s * 1.4, Y - 0.74), A(s * 4.05, -2.6), 0.18, 0.2, k); beam('aP', A(s * 3.0, Y - 0.74), A(s * 4.2, -1.1), 0.12, 0.12, k); box('aConcD', f, s * 3.75, -3.1, z - 0.35, s * 4.7, -2.3, z + 0.35); }
    icicles(A(-3.5, Y - 0.74), A(3.5, Y - 0.74), 16, 0.8);
  }
  // rail round the derrick's feet, with gaps to drop through
  const rl = 2.24;
  for (const s of [-1, 1]) { K.rail({ pts: [[d.x - rl, zb + s * rl], [d.x + rl, zb + s * rl]], y: Y }, g, anim, col); K.rail({ pts: [[d.x + s * rl, zb + s * rl], [d.x + s * rl, zb + s * 0.35]], y: Y }, g, anim, col); }
  for (let i = 0; i < 16; i++) for (const s of [-1, 1]) { const k = c(i % 2 ? '#d9a514' : '#1c1c1c'), u0 = -hx + i * 0.2, u1 = u0 + 0.2; box('aP', f, u0, Y - 0.1, s * hz - s * 0.02, u1, Y + 0.005, s * (hz + 0.12), k); box('aP', f, s * hx - s * 0.02, Y - 0.1, u0, s * (hx + 0.12), Y + 0.005, u1, k); }
  // derrick, drill head and string going down into the ice
  const top = Y + H, yk = c('#d79a1c', 0.7);
  // its four legs stand on steel plates bolted to the floor beside the shaft
  const R0 = 1.88, R1 = 0.55;
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const p = f.at(a * R0, b * R0), q = f.at(a * R1, b * R1), e = f.sub(a * R0, b * R0, 0); beam('aP', [p[0], Y + 0.03, p[1]], [q[0], top, q[1]], 0.13, 0.13, yk);
    box('aP', e, -0.21, Y, -0.21, 0.21, Y + 0.035, 0.21, c('#4a5154')); box('aP', e, -0.11, Y + 0.035, -0.11, 0.11, Y + 0.2, 0.11, yk); for (const u of [-0.16, 0.16]) for (const v of [-0.16, 0.16]) cyl('aM', e, u, Y + 0.035, v, 0.024, 0.035, c('#aab0b4'), 6);
    for (const k of [0, 1]) { const t = (k + 0.5) * 1.0 / H, o = lerp(R0, R1, t); colBox(col, f, a * o, b * o, 0.24, 0.24, 1.0, Y + k); }
  }
  for (let i = 1; i < 5; i++) { const y = Y + H * i / 5, r = lerp(R0, R1, i / 5), r1 = lerp(R0, R1, (i - 1) / 5), y1 = Y + H * (i - 1) / 5; if (i < 2) continue; for (let s = 0; s < 4; s++) { const e = [[-1, -1], [1, -1], [1, 1], [-1, 1]], a = e[s], b = e[(s + 1) % 4], P = (q, rr2, yy) => { const v = f.at(q[0] * rr2, q[1] * rr2); return [v[0], yy, v[1]]; }; rod('aP', P(a, r, y), P(b, r, y), 0.035, yk, 5); if (i > 2) rod('aP', P(a, r1, y1), P(b, r, y), 0.025, yk, 5); } }
  cyl('aM', f, 0, -5.4, 0, 0.12, top + 5.4, c('#9aa0a4'), 12); for (let y = -4.5; y < top; y += 1.35) cyl('aM', f, 0, y, 0, 0.155, 0.22, c('#6d7478'), 12);
  box('aP', f, -0.42, Y + 2.05, -0.36, 0.42, Y + 2.85, 0.36, yk); cyl('aP', f, 0, Y + 1.8, 0, 0.26, 0.3, c('#3a3f42'), 14); box('aP', f, -0.3, Y + 2.85, -0.24, 0.3, Y + 3.1, 0.24, c('#3a3f42'));
  for (const s of [-1, 1]) { const p = f.at(s * 0.42, 0.1), q = f.at(s * 1.93, s * 1.05), e = f.sub(s * 1.93, s * 1.05, 0); let pr = [p[0], Y + 2.5, p[1]]; for (let i = 1; i <= 9; i++) { const t = i / 9, n = [lerp(p[0], q[0], t), lerp(Y + 2.5, Y + 0.44, t * t), lerp(p[1], q[1], t)]; rod('aF', pr, n, 0.035, c('#161616'), 7); pr = n; }
    // the hoses end in a valve block on the floor
    box('aP', e, -0.15, Y, -0.32, 0.15, Y + 0.38, 0.32, c('#8a2f22')); cyl('aM', e, 0, Y + 0.38, 0, 0.055, 0.1, c('#8a8f92'), 10); wheel('aM', e, 0, Y + 0.45, -0.21, 0.08, 0.012, c('#c9ccd0'), 12, 'y'); cyl('aM', e, 0, Y + 0.38, -0.21, 0.015, 0.08, c('#c9ccd0'), 6); colBox(col, e, 0, 0, 0.3, 0.64, 0.45, Y); }
  colBox(col, f, 0, 0, 0.34, 0.34, top + 5.4, -5.4); colBox(col, f, 0, 0, 0.8, 0.7, 1.3, Y + 1.8);
  const cy = gy(d.x + 0.8, d.z); cyl('aP', f, 0, cy - 0.3, 0, 0.62, 0.85, c('#c9971f', 0.7), 16); cyl('aP', f, 0, cy + 0.5, 0, 0.72, 0.1, c('#3a3f42'), 16); colBox(col, f, 0, 0, 1.1, 1.1, 0.95, cy - 0.3);
  { const p = f.at(0, 0); lamp(p[0], -1.2, p[1], TUNG, 7, 1.6); }
  // partitions: radio room to the west, core store to the east
  const part = (x, holes, mat) => X.at(Y, () => { X.wallZ(f, -dp / 2 + 0.3, dp / 2 - 0.3, x, 0.16, { top: H, holes, mat, col }); });
  part(-4.7, [{ a: -4.3, b: -2.7, y0: 0, y1: 2.3 }, { a: -1.4, b: 3.4, y0: 1.0, y1: 2.2 }], 'aLinUp'); part(4.7, [{ a: 2.6, b: 4.2, y0: 0, y1: 2.3 }, { a: -3.4, b: 1.4, y0: 1.0, y1: 2.2 }], 'aLinUp');
  for (const s of [-1, 1]) { const z0 = s < 0 ? -1.4 : -3.4, z1 = s < 0 ? 3.4 : 1.4; box('aP', f, s * 4.7 - 0.12, Y + 0.96, z0, s * 4.7 + 0.12, Y + 1.0, z1, c('#5f7069')); for (const z of [z0, (z0 + z1) / 2, z1]) box('aP', f, s * 4.7 - 0.05, Y + 1.0, z - 0.04, s * 4.7 + 0.05, Y + 2.2, z + 0.04, c('#5f7069')); }
  plate(f.sub(4.62, 3.4, 90), 'KERNLAGER', 0, Y + 2.52, 1.4, 0.26); plate(f.sub(-4.62, -3.5, -90), 'FUNKRAUM', 0, Y + 2.52, 1.4, 0.26);
  // hall: consoles under the north windows, a map table, lights
  for (const x of [-3.1, 0, 3.1]) { const q = f.sub(x, -4.62, 0); consoleDesk(q, Y, 2.3, x < 0 ? ['wave', 'text'] : x > 0 ? ['bars', 'topo'] : ['core', 'radar'], col, { h: 1.0 }); }
  chair(f, -2.7, Y, -3.86, 200, col); chair(f, 0.5, Y, -3.86, 160, col); chair(f, 3.4, Y, -3.84, 205, col);
  { const q = f.sub(0, 4.5, 0); box('aP', q, -1.35, Y + 0.84, -0.65, 1.35, Y + 0.92, 0.65, c('#3f4a46')); face('aPost', slot('post', 'map', POST.map), 1.5, 1.1, q.m(-0.35, Y + 0.926, 0, 0, -PI / 2)); for (const a of [-1, 1]) for (const b of [-1, 1]) box('aP', q, a * 1.25 - 0.05, Y, b * 0.55 - 0.05, a * 1.25 + 0.05, Y + 0.84, b * 0.55 + 0.05, c('#3f4a46')); colBox(col, q, 0, 0, 2.7, 1.3, 0.92, Y); cyl('aP', q, 0.75, Y + 0.92, 0.2, 0.045, 0.1, c('#d8d2c2')); cyl('aP', q, 1.05, Y + 0.92, -0.25, 0.045, 0.1, c('#8e2a20')); log('aF', q, 0.85, Y + 0.96, -0.35, 0.04, 0.7, c('#e4dcc6'), 8, 0.4); }
  contactRoom(f, -9.7, -5.2, -4.78, 5.2, Y); contactRoom(f, -4.62, -5.2, 4.62, 5.2, Y); contactRoom(f, 4.78, -5.2, 9.7, 5.2, Y); contact(f.sub(0, 4.5, 0), -1.25, -0.55, 1.25, 0.55, Y, 0.45, 0.4);
  for (const a of [-1, 1]) for (const b of [-1, 1]) contact(f, a * 1.88 - 0.2, b * 1.88 - 0.2, a * 1.88 + 0.2, b * 1.88 + 0.2, Y, 0.2);
  for (const [x, z, k] of [[-8.7, 3.0, 1.9], [8.8, -2.5, 1.9], [-7.4, -4.2, 1.8], [7.5, -4.3, 1.8]]) { spot('snow', f, x, Y, z, k); spot('wet', f, x * 0.93, Y, z * 0.86, k * 0.9); } spot('oil', f, -2.9, Y, 1.4, 1.3); spot('oil', f, 2.75, Y, -1.9, 0.9); spot('wet', f, 1.5, Y, 2.9, 1.8, 1.0);
  for (const x of [-3, 0, 3]) for (const z of [-3.3, 3.5]) if (x || z > 0) ceilLamp(f, x, Y + H, z, 1.4);
  // pipes and cable trays under the ceiling
  pipeRun([[f.x - 9.6, Y + 3.45, zb - 2.2], [f.x - 1.7, Y + 3.45, zb - 2.2], [f.x - 1.7, Y + 3.45, zb - 5.1]], 0.07, 'aP', c('#7d8a86'));
  for (const x of [-8.6, -6.2, -3.4]) hanger(f, x, -2.2, Y + 3.53, Y + H, 0); hanger(f, -1.7, -4.2, Y + 3.53, Y + H, 0);
  // a cable tray on rods, with its cables
  for (const z of [1.2, 1.6]) box('aP', f, -9.7, Y + 3.3, z - 0.012, 9.7, Y + 3.39, z + 0.012, c('#6d767a')); box('aGrate', f, -9.7, Y + 3.3, 1.2, 9.7, Y + 3.32, 1.6); for (const [z, r, k] of [[1.28, 0.028, '#1b1b1b'], [1.35, 0.02, '#7a2f22'], [1.42, 0.032, '#22282b'], [1.51, 0.024, '#1f3a4a']]) log('aF', f, 0, Y + 3.32 + r, z, r, 19.4, c(k), 6);
  for (let x = -9; x <= 9; x += 2.25) for (const z of [1.2, 1.6]) hanger(f, x, z, Y + 3.32, Y + H, 0);
  // radio room
  { const q = f.sub(-7.3, 4.75, 180); consoleDesk(q, Y, 3.4, ['radar', 'wave', 'text'], col, { h: 1.0 }); chair(f, -7.0, Y, 3.92, 20, col); chair(f, -8.4, Y, 3.88, -25, col); rack(f, -9.35, Y, -4.75, 0, col, 0); rack(f, -5.2, Y, -4.8, 0, col, 1); rack(f, -5.85, Y, -4.8, 0, col, 2);
    const wf = f.sub(-9.67, 0.2, -90); poster(wf, 'map', 0, Y + 1.75, 1.5, 1.15); poster(wf, 'notes', 1.35, Y + 1.7, 0.8, 0.8); poster(wf, 'calendar', -1.2, Y + 1.7, 0.55, 0.62); ceilLamp(f, -7.2, Y + H, -2.4, 1.4, false, COOL, 9, 2.3); ceilLamp(f, -7.2, Y + H, 2.4, 1.4, false, COOL, 9, 2.3);
    box('aP', f, -9.6, Y, 0.3, -9.05, Y + 0.95, 1.7, c('#4f5d57')); colBox(col, f, -9.32, 1.0, 0.55, 1.4, 0.95, Y); box('aP', f, -9.5, Y + 0.95, 0.5, -9.1, Y + 1.3, 1.0, c('#2b2f31')); put('aGlow', BX, f.m(-9.09, Y + 1.15, 0.75, 0, 0, 0, 0.02, 0.12, 0.3), c('#ffb450', 0.9)); }
  // core store: shelves of ice cores, a bench with one laid out
  for (const [x, z0, z1] of [[9.35, -0.4, 5.0], [6.9, -3.9, 0.6]]) {
    for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / 2) for (const s of [-0.28, 0.28]) box('aP', f, x + s - 0.03, Y, z - 0.03, x + s + 0.03, Y + 2.1, z + 0.03, c('#4a5559'));
    for (const y of [0.25, 0.85, 1.45, 2.05]) { box('aP', f, x - 0.31, Y + y - 0.03, z0 - 0.03, x + 0.31, Y + y, z1 + 0.03, c('#4a5559')); if (y < 2) for (const s of [-0.2, 0, 0.2]) for (let z = z0 + 0.1; z < z1 - 0.9; z += 1.08) { if (rnd() < 0.12) continue; const cg = uvM(new T.CylinderGeometry(0.075, 0.075, 0.98, 8), 0.5, 1); cg.rotateX(PI / 2); put('aIce', cg, f.m(x + s, Y + y + 0.08, z + 0.5), c('#fff4ea', 1.0)); cyl('aP', f, x + s, Y + y + 0.02, z + 0.02, 0.05, 0.1, c(['#c02a1c', '#d8a31d', '#2f6f9a'][(z * 7 | 0) % 3])); } }
    contact(f, x - 0.31, z0, x + 0.31, z1, Y); colBox(col, f, x, (z0 + z1) / 2, 0.66, z1 - z0 + 0.1, 2.1, Y); const p = f.at(x - 0.6, (z0 + z1) / 2); lamp(p[0], Y + 1.3, p[1], ICEB, 4, 0.9);
  }
  ceilLamp(f, 8.1, Y + H, -2.6, 1.4, true, COOL, 9, 2.3); ceilLamp(f, 6.4, Y + H, 3.2, 1.4, false, COOL, 9, 2.3);
  { const q = f.sub(6.9, 4.75, 180); box('aW', q, -1.2, Y + 0.84, -0.32, 1.2, Y + 0.9, 0.36, wcol('#b98d5c')); for (const s of [-1, 1]) box('aP', q, s * 1.1 - 0.05, Y, -0.3, s * 1.1 + 0.05, Y + 0.84, 0.32, c('#4a5559')); const cg = uvM(new T.CylinderGeometry(0.075, 0.075, 1.3, 10), 0.5, 1.3); cg.rotateZ(PI / 2); put('aIce', cg, q.m(-0.2, Y + 0.98, 0.05), c('#fff4ea', 1.0)); box('aM', q, 0.75, Y + 0.9, -0.15, 0.95, Y + 1.25, 0.1, c('#c9ccd0')); cyl('aM', q, 0.85, Y + 1.2, 0.1, 0.03, 0.2, c('#333')); colBox(col, q, 0, 0, 2.4, 0.7, 0.9, Y); poster(f.sub(6.9, 5.19, 180), 'safety', 0.82, Y + 1.75, 0.6, 0.6); }
  extinguisher(f.sub(-4.62, 4.6, -90), Y + 0.7); extinguisher(f.sub(4.62, -4.4, 90), Y + 0.7);
  // steps up to the four doors
  const st = (x, z, dir, w2) => { const lo = gy(x, z), n = 3; for (let i = 0; i < n; i++) { const o = (n - 1 - i) * 0.34, h = Y * (i + 1) / n, dx = dir === 'e' ? 1 : dir === 'w' ? -1 : 0, dz = dir === 'n' ? -1 : dir === 's' ? 1 : 0, cx = x + dx * (0.17 + o), cz = z + dz * (0.17 + o), W2 = dx ? 0.34 : w2, D2 = dx ? w2 : 0.34; box('aTread', F0, cx - W2 / 2, h - 0.08, cz - D2 / 2, cx + W2 / 2, h, cz + D2 / 2); box('aP', F0, cx - W2 / 2 + 0.02, lo - 0.3, cz - D2 / 2 + 0.06, cx + W2 / 2 - 0.02, h - 0.08, cz + D2 / 2 - 0.06, c('#3a3f42')); colBox(col, F0, cx, cz, W2, D2, h - lo + 0.3, lo - 0.3); } };
  st(d.x - 10, d.z + 3.0, 'w', 1.9); st(d.x + 10, d.z - 2.5, 'e', 1.9); st(d.x - 7.5, d.z - 5.5, 'n', 1.9); st(d.x + 7.5, d.z - 5.5, 'n', 1.9);
  // roof: radome, vents, masts
  const ry = Y + H + 0.25 + 0.14;
  radome(f, 0, ry, 0, 3.0, col);
  for (const [x, z, a] of [[-6.6, 2.4, 0], [6.3, 2.9, 0], [6.8, -2.6, 90]]) { const q = f.sub(x, z, a); box('aP', q, -0.9, ry, -0.55, 0.9, ry + 1.05, 0.55, c('#8d979b')); for (let i = 0; i < 9; i++) box('aF', q, -0.75, ry + 0.16 + i * 0.09, 0.55, 0.75, ry + 0.2 + i * 0.09, 0.56, c('#22282b')); cyl('aP', q, -0.35, ry + 1.05, 0, 0.32, 0.1, c('#5b6468'), 14); snowPad(q, -0.05, -0.55, 0.9, 0.55, ry + 1.05, 0.2); colBox(col, q, 0, 0, 1.8, 1.1, 1.1, ry); }
  crate(f, -4.6, ry, -4.3, 8, 1.1, 0.85, 0.8, col, '#7d8a5c', { snow: true }); crate(f, 4.3, ry, 4.5, -12, 1.2, 0.9, 0.8, col, '#a98256', { snow: true });
  for (const [x, z, h] of [[-9.4, 4.8, 4.2], [-8.7, 4.9, 2.8], [9.5, 4.8, 3.6]]) { const p = f.at(x, z); rod('aM', [p[0], ry, p[1]], [p[0], ry + h, p[1]], 0.035, c('#a9aeb2'), 6, 0.015); for (let i = 1; i < 4; i++) rod('aM', [p[0] - 0.35, ry + h * i / 4, p[1]], [p[0] + 0.35, ry + h * i / 4, p[1]], 0.012, c('#a9aeb2'), 4); }
  blink(f.x - 9.4, ry + 4.3, zb + 4.8, [1, 0.12, 0.06], 0.9, 2.2, 0.3); blink(f.x + 9.5, ry + 3.7, zb + 4.8, [1, 0.12, 0.06], 0.9, 2.2, 0.8);
  plume(f.x + 6.3, ry + 1.2, zb + 2.9, 0.9, 5, 0.5);
  return true;
};
// geodesic dome that hides the turning antenna: white panels with dark seams
function radome(f, x, y, z, R, col) {
  const cyR = y + 0.55 + R * 0.62, inner = new T.SphereGeometry(R * 0.975, 28, 18, 0, 6.2832, 0, 2.2); put('aF', inner, f.m(x, cyR, z), c('#8d989e', 0.6));
  const ico = new T.IcosahedronGeometry(R, 2).toNonIndexed ? new T.IcosahedronGeometry(R, 2) : null, p = ico.attributes.position, P = [], N = [], U = []; const A = new V3(), B_ = new V3(), C_ = new V3(), m = new V3(), n = new V3();
  for (let i = 0; i < p.count; i += 3) { A.fromBufferAttribute(p, i); B_.fromBufferAttribute(p, i + 1); C_.fromBufferAttribute(p, i + 2); m.copy(A).add(B_).add(C_).multiplyScalar(1 / 3); if (m.y < -R * 0.66) continue; n.copy(B_).sub(A).cross(C_.clone().sub(A)).normalize(); [A, B_, C_].forEach(v => { const q = v.clone().sub(m); q.multiplyScalar(1 - 0.035 / Math.max(0.2, q.length() / 0.55)).add(m).addScaledVector(n, 0.02); P.push(q.x, q.y, q.z); N.push(n.x, n.y, n.z); U.push(q.x * 0.4 + 0.5, q.y * 0.4 + 0.5); }); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); put('aP', g, f.m(x, cyR, z), c('#f0f1ee', 0.78));
  cyl('aConcD', f, x, y - 0.1, z, R * 0.86, 0.75, null, 24); cyl('aP', f, x, y + 0.6, z, R * 0.9, 0.1, c('#b8392b', 0.7), 24);
  for (const a of [0, 45]) { const q = f.sub(x, z, a); colBox(col, q, 0, 0, R * 1.5, R * 1.5, 0.62 + R * 1.2, y); } colBox(col, f, x, z, R * 1.05, R * 1.05, R * 1.6 + 0.4, y);
  // snow caught on its crown and round its foot
  const cap = new T.SphereGeometry(R * 1.018, 20, 5, 0, 6.2832, 0, 0.42), cp = cap.attributes.position, cu = cap.attributes.uv; for (let i = 0; i < cp.count; i++) { const a = Math.atan2(cp.getZ(i), cp.getX(i)), r = Math.hypot(cp.getX(i), cp.getZ(i)); if (r > R * 0.38) { const k = 1 + 0.3 * Math.sin(a * 3 + 1) + 0.14 * Math.sin(a * 7), nr = Math.min(r * k, R * 0.75); cp.setX(i, Math.cos(a) * nr); cp.setZ(i, Math.sin(a) * nr); cp.setY(i, Math.sqrt(Math.max(0, R * R * 1.012 - nr * nr))); } cu.setXY(i, cp.getX(i), cp.getZ(i)); } cap.computeVertexNormals(); put('aSnow', cap, f.m(x, cyR, z), WH);
  for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.3; const q = f.at(x + Math.cos(a) * R * 0.95, z + Math.sin(a) * R * 0.95); bank(q[0], q[1], 0.7 + rnd() * 0.4, 0.4, 0.3, y + 0.04, -a + PI / 2); }
  blink(f.at(x, z)[0], cyR + R + 0.15, f.at(x, z)[1], [1, 0.12, 0.06], 1.3, 2.2, 0);
}

/* ---------- walkways: grating on brackets, with rails. pts [x, y, z], w wide, rails 'lr' (left and right when walking the points) ---------- */
function deck(f, x0, z0, x1, z1, y, col, key = 'aGrate', th = 0.12) {   // a flat platform with a steel edge
  box(key, f, x0, y - 0.03, z0, x1, y, z1); const k = c('#4a5154');
  box('aP', f, x0, y - th - 0.06, z0, x1, y - 0.005, z0 + 0.07, k); box('aP', f, x0, y - th - 0.06, z1 - 0.07, x1, y - 0.005, z1, k); box('aP', f, x0, y - th - 0.06, z0, x0 + 0.07, y - 0.005, z1, k); box('aP', f, x1 - 0.07, y - th - 0.06, z0, x1, y - 0.005, z1, k);
  colBox(col, f, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0.18, y - 0.18);
}
K.walkway = (d, g, anim, col) => {
  const hw = (d.w || 1.5) / 2, P = d.pts, k = c(d.color || '#c2912a', 0.7);
  // where the rail on side s (-1, 1) turns at point i
  const turn = (i, s) => { const n = j => { const a = P[j], b = P[j + 1], q = Math.hypot(b[0] - a[0], b[2] - a[2]); return [-(b[2] - a[2]) / q, (b[0] - a[0]) / q]; }, A = n(Math.max(0, i - 1)), B_ = n(Math.min(P.length - 2, i)), mx = A[0] + B_[0], mz = A[1] + B_[1], q = 2 / (mx * mx + mz * mz), o = s * (hw - 0.04); return [P[i][0] + mx * q * o, P[i][2] + mz * q * o]; };
  for (let i = 0; i + 1 < P.length; i++) {
    const [x0, y0, z0] = P[i], [x1, y1, z1] = P[i + 1], L = Math.hypot(x1 - x0, z1 - z0), f = frame(x0, z0, Math.atan2(z1 - z0, x1 - x0) / D2R), n = Math.max(1, Math.ceil(Math.abs(y1 - y0) / 0.3)), e0 = i ? hw * 0.5 : 0, e1 = i + 2 < P.length ? hw * 0.5 : 0;
    const top = u => n > 1 ? y0 + (y1 - y0) * (clamp(Math.floor((u * L + e0) / (L + e0 + e1) * n), 0, n - 1) + (y1 > y0 ? 1 : 0)) / n : y0;   // height of the deck u (0..1) along
    for (let j = 0; j < n; j++) { const a = -e0 + (L + e0 + e1) * j / n, b = -e0 + (L + e0 + e1) * (j + 1) / n, y = y0 + (y1 - y0) * (n > 1 ? (j + (y1 > y0 ? 1 : 0)) / n : 0); deck(f, a, -hw, b, hw, n > 1 ? y : y0, col); if (d.snow !== false && n === 1) for (const s of [-1, 1]) if (rnd() < 0.7) snowPad(f, a + rnd() * L * 0.4, s > 0 ? hw - 0.3 : -hw, b - rnd() * L * 0.4, s > 0 ? hw : -hw + 0.3, y, 0.07, 0.01); }
    // rails
    for (const s of [-1, 1]) {
      if (d.rails && !d.rails.includes(s < 0 ? 'l' : 'r')) continue; const no = (d.open || []).filter(q => q[0] === i && q[1] === s);
      const m = Math.max(1, Math.round(L / 1.5)), Y = u => y0 + (y1 - y0) * u, R0 = turn(i, s), R1 = turn(i + 1, s), at = u => [lerp(R0[0], R1[0], u), lerp(R0[1], R1[1], u)], cut = u => no.some(q => u * L > q[2] && u * L < q[3]), LR = Math.hypot(R1[0] - R0[0], R1[1] - R0[1]), fr = frame(R0[0], R0[1], Math.atan2(R1[1] - R0[1], R1[0] - R0[0]) / D2R);
      for (let j = 0; j < m; j++) { const a = j / m, b = (j + 1) / m; if (cut((a + b) / 2)) continue; const A = at(a), B_ = at(b); rod('aP', [A[0], top(a) - 0.08, A[1]], [A[0], Y(a) + 1.05, A[1]], 0.026, k, 6); if (j === m - 1 || cut(b + 0.5 / m)) rod('aP', [B_[0], top(b) - 0.08, B_[1]], [B_[0], Y(b) + 1.05, B_[1]], 0.026, k, 6); for (const h of [0.55, 1.05]) rod('aP', [A[0], Y(a) + h, A[1]], [B_[0], Y(b) + h, B_[1]], 0.022, k, 6); colBox(col, fr, (a + b) / 2 * LR, 0, LR / m, 0.08, 1.1 + Math.abs(Y(b) - Y(a)), Math.min(Y(a), Y(b))); }
    }
    // arms: [[metres along, side]]: brackets from the wall on that side carry the deck
    for (const [u, s] of (!i && d.arms) || []) { const k = c('#4a5154'), W_ = f.at(u, s * (hw + 0.06)), O = f.at(u, -s * (hw - 0.1)), e = f.sub(u, s * (hw + 0.09), 0); box('aP', e, -0.11, y0 - 1.42, -0.05, 0.11, y0 - 0.1, 0.05, k); beam('aP', [W_[0], y0 - 0.17, W_[1]], [O[0], y0 - 0.17, O[1]], 0.08, 0.1, k); beam('aP', [W_[0], y0 - 1.25, W_[1]], [lerp(W_[0], O[0], 0.88), y0 - 0.2, lerp(W_[1], O[1], 0.88)], 0.07, 0.07, k); for (const b of [-1.3, -0.95, -0.4]) for (const q of [-0.07, 0.07]) box('aM', e, q - 0.018, y0 + b - 0.018, -s * 0.09, q + 0.018, y0 + b + 0.018, s * 0.05, c('#8a8f92')); }
    // legs down to the ground: legs: [[metres along, side]]
    for (const [u, s] of (!i && d.legs) || []) { const q = f.at(u, s * (hw - 0.07)), e = f.sub(u, s * (hw - 0.07), 0), lo = gy(...q); box('aP', e, -0.05, lo - 0.3, -0.05, 0.05, y0 - 0.1, 0.05, c('#4a5154')); box('aConcD', e, -0.2, lo - 0.3, -0.2, 0.2, lo + 0.08, 0.2); colBox(col, e, 0, 0, 0.12, 0.12, y0 - lo, lo); const w = f.at(u, -s * (hw - 0.07)); beam('aP', [q[0], y0 - 0.75, q[1]], [lerp(q[0], w[0], 0.45), y0 - 0.14, lerp(q[1], w[1], 0.45)], 0.06, 0.06, c('#4a5154')); }
    // brackets back to the rock
    if (d.brace) for (let u = 0.6; u < L; u += 2.4) {
      const y = lerp(y0, y1, u / L) - 0.2, s = d.brace, q = c('#4a5154'); let r = hw * 0.6; while (r < 7 && outAt(...f.at(u, s * r)) > -0.35) r += 0.2; if (r >= 7) continue;
      const A = f.at(u, -s * hw * 0.9), T_ = f.at(u, s * r), B_ = f.at(u, s * (r + 0.9)), lo = Math.min(gy(...T_), y); beam('aP', [A[0], y, A[1]], [T_[0], y, T_[1]], 0.12, 0.14, q); beam('aP', [A[0], y - 0.05, A[1]], [B_[0], lo - 1.2 - r * 0.7, B_[1]], 0.12, 0.12, q); if (gy(...T_) < y - 0.3) { rod('aP', [T_[0], y, T_[1]], [T_[0], gy(...T_) - 0.3, T_[1]], 0.06, q, 7); colBox(col, frame(T_[0], T_[1], 0), 0, 0, 0.14, 0.14, y - gy(...T_), gy(...T_)); }
    }
    if (d.icicles !== false) for (const s of [-1, 1]) for (let j = 0; j < n; j++) { const a = f.at(-e0 + (L + e0 + e1) * j / n, s * (hw - 0.035)), b = f.at(-e0 + (L + e0 + e1) * (j + 1) / n, s * (hw - 0.035)), y = top((j + 0.5) / n) - 0.13; icicles([a[0], y, a[1]], [b[0], y, b[1]], Math.max(1, Math.round(L / n * 1.6)), 0.45); }
  }
  return true;
};
// plank bridge on steel cables across the mouth of the crevasse
K.footbridge = (d, g, anim, col) => {
  const L = d.x1 - d.x0, n = Math.round(L / 0.3), hw = d.w / 2, Y = t => lerp(d.y0_, d.y1, t) - 4 * t * (1 - t) * 0.16;
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; if (i % 11 === 7) continue; const f = frame(d.x0 + L * t, d.z, rr(-1.2, 1.2)); box('aW', f, -0.125, Y(t) - 0.06, -hw - rr(0, 0.1), 0.125, Y(t) + rr(-0.008, 0.008), hw + rr(0, 0.1), c(['#8c7860', '#7b6853', '#9a856a'][i % 3], 0.72)); if (i % 3 === 0) snowPad(f, -0.1, -hw, 0.1, -hw + rr(0.25, 0.6), Y(t), 0.05, 0.01); }
  const m = 10; for (let i = 0; i < m; i++) { const a = i / m, b = (i + 1) / m; col({ x: d.x0 + L * (a + b) / 2, z: d.z, w: L / m + 0.02, d: d.w, h: 0.2, y: Math.max(Y(a), Y(b)) - 0.2 }); for (const s of [-1, 1]) { const z = d.z + s * (hw + 0.02), q = t => Y(t) + 1.05 - 4 * t * (1 - t) * 0.12; rod('aM', [d.x0 + L * a, q(a), z], [d.x0 + L * b, q(b), z], 0.022, c('#8d9296'), 6); rod('aM', [d.x0 + L * a, Y(a) - 0.09, z], [d.x0 + L * b, Y(b) - 0.09, z], 0.03, c('#6d7276'), 6); rod('aF', [d.x0 + L * a, Y(a) + 0.5, z], [d.x0 + L * b, Y(b) + 0.5, z], 0.014, c('#c8b48a'), 5); if (i) rod('aF', [d.x0 + L * a, Y(a) - 0.08, z], [d.x0 + L * a, q(a), z], 0.012, c('#b9a67d'), 4); col({ x: d.x0 + L * (a + b) / 2, z, w: L / m, d: 0.06, h: 1.05, y: Math.min(Y(a), Y(b)) }); } }
  for (const x of [d.x0, d.x1]) for (const s of [-1, 1]) { const g0 = gy0(x, d.z), y = (x === d.x0 ? d.y0_ : d.y1) - 0.22; box('aW', frame(x, d.z + s * (hw + 0.12), 0), -0.12, g0 - 0.6, -0.12, 0.12, y + 1.45, 0.12, c('#7d6a55', 0.7)); snowPad(frame(x, d.z + s * (hw + 0.12), 0), -0.12, -0.12, 0.12, 0.12, y + 1.45, 0.12, 0.02); col({ x, z: d.z + s * (hw + 0.12), w: 0.24, d: 0.24, h: y + 1.5 - g0, y: g0 }); bank(x, d.z + s * (hw + 0.16), 0.4, 0.34, 0.2); const e = x + (x === d.x0 ? -1.5 : 1.5); rod('aM', [x, y + 1.3, d.z + s * (hw + 0.12)], [e, gy0(e, d.z + s * hw) - 0.1, d.z + s * (hw + 0.4)], 0.02, c('#6d7276'), 5); }
  plate(frame(d.x0 - 0.0, d.z + hw + 0.24, 0), 'MAX 4 MANN', 0, gy0(d.x0, d.z) + 1.1, 0.75, 0.2, '#d9b02c', '#1c1c1c');
  return true;
};

// open steel stairs: { x, z, dir, y0, top, steps, run, w, rails } climbs toward dir from height y0 to top
K.steelstair = (d, g, anim, col) => {
  const f = frame(d.x, d.z, { n: -90, s: 90, e: 0, w: 180 }[d.dir]), n = d.steps, sh = (d.top - d.y0) / n, sd = d.run || 0.55, hw = d.w / 2, L = n * sd, k = c('#c2912a', 0.7), st = c('#4a5154'), P = (x, y, z) => { const q = f.at(x, z); return [q[0], y, q[1]]; };
  for (let i = 0; i < n; i++) { const h = d.y0 + (i + 1) * sh, x0 = i * sd; box('aGrate', f, x0, h - 0.03, -hw, x0 + sd + 0.02, h, hw); box('aP', f, x0, h - 0.07, -hw, x0 + 0.05, h + 0.004, hw, c('#c9b04a', 0.6)); colBox(col, f, x0 + sd / 2, 0, sd, d.w, Math.min(0.3, h), h - Math.min(0.3, h)); if (i % 3 === 1) snowPad(f, x0 + 0.06, -hw + 0.05, x0 + sd, -hw + 0.4, h, 0.06, 0); }
  for (const s of [-1, 1]) { beam('aP', P(0, d.y0 + sh - 0.15, s * hw), P(L, d.top - 0.15, s * hw), 0.07, 0.3, st); if (d.rails && !d.rails.includes(s < 0 ? 'l' : 'r')) continue; for (const h of [0.55, 1.05]) rod('aP', P(0.1, d.y0 + sh + h, s * hw), P(L, d.top + h, s * hw), 0.024, k, 6); for (let i = 0; i <= 5; i++) { const x = 0.1 + (L - 0.15) * i / 5, y = d.y0 + sh + (L - 0.1 > 0 ? (x - 0.1) / (L - 0.1) * (d.top - d.y0 - sh) : 0); rod('aP', P(x, y - 0.15, s * hw), P(x, y + 1.05, s * hw), 0.026, k, 6); } for (let i = 0; i < 12; i++) colBox(col, f, L * (i + 0.5) / 12, s * hw, L / 12, 0.08, 0.9 + (d.top - d.y0) / 12, d.y0 + (d.top - d.y0) * i / 12 + 0.2); }
  for (const t of [0.45, 0.95]) for (const s of [-1, 1]) { const x = L * t, q = P(x, 0, s * (hw - 0.08)), y = d.y0 + (d.top - d.y0) * t - 0.2; if (y - d.y0 > 0.8) { const lo = gy(q[0], q[2]); rod('aP', [q[0], lo - 0.3, q[2]], [q[0], y, q[2]], 0.055, st, 7); colBox(col, frame(q[0], q[2], 0), 0, 0, 0.12, 0.12, y - lo, lo); } }
  { const a = P(L * 0.3, lerp(d.y0 + sh, d.top, 0.3) - 0.26, hw), b = P(L, d.top - 0.26, hw); icicles(a, b, 10, 0.5); }
  return true;
};

/* ---------- the cable car ---------- */
// one cabin, 3.2 long (x), 2.1 wide, floor at y 0: add(geometry, matrix, colour), glass(geometry, matrix), glow(...)
function gondola(add, glass, glow, open) {
  const R = c('#b5301f', 0.74), CR = c('#ded8c8', 0.72), DK = c('#2c3133'), b = (x0, y0, z0, x1, y1, z1, k) => add(BX, mB(x0, y0, z0, x1, y1, z1), k), x = 1.6, z = 1.05;
  b(-x, -0.12, -z, x, 0, z, DK); b(-x - 0.03, 0.0, -z - 0.03, x + 0.03, 0.12, z + 0.03, CR);
  const side = (x0, z0, x1, z1) => { b(x0, 0.12, z0, x1, 0.95, z1, R); b(x0, 0.95, z0, x1, 1.0, z1, CR); b(x0, 1.92, z0, x1, 2.2, z1, R); };
  side(-x, -z, x, -z + 0.06); side(-x, z - 0.06, x, z); side(-x, -z, -x + 0.06, z); if (open) { for (const s of [-1, 1]) { side(x - 0.06, s > 0 ? 0.5 : -z, x, s > 0 ? z : -0.5); } b(x - 0.06, 1.98, -0.5, x, 2.2, 0.5, R); } else side(x - 0.06, -z, x, z);
  for (const a of [-1, 1]) for (const q of [-1, 1]) b(a * (x - 0.08) - 0.05, 0.95, q * (z - 0.08) - 0.05, a * (x - 0.08) + 0.05, 1.95, q * (z - 0.08) + 0.05, CR); for (const q of [-1, 1]) b(-0.04, 0.95, q * (z - 0.05) - 0.03, 0.04, 1.95, q * (z - 0.05) + 0.03, CR);
  b(-x - 0.05, 2.2, -z - 0.05, x + 0.05, 2.3, z + 0.05, CR); b(-x + 0.3, 2.3, -z + 0.25, x - 0.3, 2.4, z - 0.25, DK);
  const gl = (w, m) => glass(new T.PlaneGeometry(w, 0.94), m); for (const q of [-1, 1]) gl(2 * x - 0.2, new T.Matrix4().setPosition(0, 1.46, q * (z - 0.03))); gl(2 * z - 0.2, new T.Matrix4().makeRotationY(PI / 2).setPosition(-x + 0.03, 1.46, 0)); if (!open) gl(2 * z - 0.2, new T.Matrix4().makeRotationY(PI / 2).setPosition(x - 0.03, 1.46, 0));
  b(-x + 0.1, 0.12, -z + 0.08, -x + 0.55, 0.5, z - 0.08, c('#6b5238')); add(CY, mR([0, 2.3, 0], [0, 4.3, 0.0], 0.07), DK); add(CY, mR([-0.8, 2.35, 0], [0, 3.5, 0], 0.045), DK); add(CY, mR([0.8, 2.35, 0], [0, 3.5, 0], 0.045), DK); b(-0.75, 4.2, -0.07, 0.75, 4.42, 0.07, DK); for (const q of [-0.6, -0.2, 0.2, 0.6]) { const m = new T.Matrix4().makeRotationX(PI / 2); m.scale(new V3(0.15, 0.09, 0.15)); m.setPosition(q, 4.42, 0); add(CY, m, c('#8a8f92')); }
  glow(BX, mB(-0.35, 2.16, -0.06, 0.35, 2.19, 0.06), c('#ffe2ae', 1));
}
K.cablestation = (d, g, anim, col) => {
  const f = frame(d.x, d.z, 0), Y = d.y, w = 12, dp = 11, H = 5.4, hx0 = -6, hx1 = -2.2, hz0 = -3.6, hz1 = -0.9; let open;    // hall and the slot the cabin hangs in
  K.bldg({ x: d.x, z: d.z, w, d: dp, h: H, y0: Y, th: 0.28, wall: 'aGrn', roof: 'gable', rh: 1.7, ov: 0.55, roofMat: 'aTin', snow: true, floor: false, base: false, frameMat: 'steelDk', inside: { lights: 0 },
    open: open = { w: [[-0.35, 8.6, 0, 4.9, 'gate']], e: [[1.6, 3.2, 0, 3.2, 'gate'], [-2.9, 1.5, 1.1, 2.3]], s: [[2.4, 1.5, 0, 2.3, 'door'], [-4.7, 1.4, 0, 2.3, 'door'], [-0.6, 3.4, 1.2, 2.6]], n: [[3.4, 1.5, 0, 2.3, 'door'], [-0.6, 3.4, 1.2, 2.6]] },
    lamps: [['e', 3.6, 3.0], ['e', -0.5, 3.0], ['s', 3.7, 2.8], ['n', 2.1, 2.8]] }, g, anim, col);
  // floor round the slot, on a steel frame that reaches out from the rock
  [[-6, -5.5, hx1, hz0], [-6, hz1, hx1, 5.5], [hx1, -5.5, 6, 5.5]].forEach(([x0, z0, x1, z1]) => { box('aConcD', f, x0, Y - 0.35, z0, x1, Y, z1); colBox(col, f, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0.35, Y - 0.35); });
  for (const z of [-5.2, -3.75, -0.75, 2.2, 5.2]) { const P = (x, y) => [f.at(x, z)[0], y, f.at(x, z)[1]], k = c('#7a3b28'); box('aP', f, -6, Y - 0.75, z - 0.13, 1, Y - 0.35, z + 0.13, k); beam('aP', P(-5.6, Y - 0.75), P(0.6, -4.6), 0.22, 0.24, k); beam('aP', P(-2.9, Y - 0.75), P(0.4, -2.6), 0.14, 0.14, k); }
  for (const [z0, z1, n] of [[-5.5, hz0, 7], [hz1, 5.5, 23]]) { const a = f.at(-5.97, z0), b = f.at(-5.97, z1); icicles([a[0], Y - 0.33, a[1]], [b[0], Y - 0.33, b[1]], n, 1.0); }
  for (let i = 0; i < 26; i++) { const k = c(i % 2 ? '#d9a514' : '#1c1c1c'); if (i < 19) { box('aP', f, hx0 + i * 0.2, Y - 0.02, hz1, hx0 + (i + 1) * 0.2, Y + 0.006, hz1 + 0.16, k); box('aP', f, hx0 + i * 0.2, Y - 0.02, hz0 - 0.16, hx0 + (i + 1) * 0.2, Y + 0.006, hz0, k); } if (i < 13) box('aP', f, hx1, Y - 0.02, hz0 + i * 0.2077, hx1 + 0.16, Y + 0.006, hz0 + (i + 1) * 0.2077, k); }
  K.rail({ pts: [[d.x - 5.9, d.z + hz1 + 0.1], [d.x - 5.9, d.z + 3.95]], y: Y }, g, anim, col); K.rail({ pts: [[d.x - 5.9, d.z - 4.65], [d.x - 5.9, d.z + hz0 - 0.05]], y: Y }, g, anim, col); K.rail({ pts: [[d.x - 5.8, d.z + hz1 + 0.08], [d.x - 2.4, d.z + hz1 + 0.08]], y: Y }, g, anim, col);
  // steel frame carrying the wheel
  const cy = Y + 4.36, wz = 0.0, yk = c('#c2912a', 0.7), wx = 2.0;
  // its four columns stand against the side walls, between the doors and the windows: every doorway stays clear
  const CX = [-5.57, 1.36], CZ = 5.07;
  for (const x of CX) {
    for (const s of [-1, 1]) {
      const z = s * CZ, e = f.sub(x, z, 0); box('aP', e, -0.13, Y + 0.04, -0.13, 0.13, Y + 4.97, 0.13, yk); box('aP', e, -0.2, Y, -0.15, 0.2, Y + 0.04, 0.15, c('#4a5154')); for (const u of [-0.165, 0.165]) for (const v of [-0.1, 0.1]) cyl('aM', e, u, Y + 0.04, v, 0.022, 0.03, c('#aab0b4'), 6);
      for (let i = 0; i < 6; i++) box('aP', e, -0.133, Y + 0.3 + i * 0.16, -0.133, 0.133, Y + 0.46 + i * 0.16, 0.133, c(i % 2 ? '#c2912a' : '#1c1c1c', 0.7));
      colBox(col, f, x, z, 0.28, 0.28, 5, Y); const A = f.at(x, z - s * 0.1), B_ = f.at(x, z - s * 0.95); beam('aP', [A[0], Y + 4.1, A[1]], [B_[0], Y + 4.98, B_[1]], 0.12, 0.12, yk);
    }
    box('aP', f, x - 0.13, Y + 4.95, -5.21, x + 0.13, Y + 5.25, 5.21, yk);
  }
  for (const z of [-2.25, 1.65]) { box('aP', f, CX[0], Y + 4.98, z - 0.08, wx + 0.16, Y + 5.2, z + 0.08, yk); }
  // the wheel's shaft hangs in a bearing on a short cross beam at their end
  box('aP', f, wx - 0.13, Y + 4.98, -2.33, wx + 0.13, Y + 5.2, 1.73, yk); cyl('aP', f, wx, Y + 4.86, -0.3, 0.24, 0.42, c('#4a5154'), 14); cyl('aM', f, wx, Y + 5.28, -0.3, 0.09, 0.1, c('#aab0b4'), 10);
  const whl = dyn(g, add => { const G_ = c('#59605f'), t0 = new T.TorusGeometry(1.95, 0.13, 8, 36); t0.rotateX(PI / 2); add(t0, new T.Matrix4(), yk); const t1 = new T.TorusGeometry(1.8, 0.07, 6, 36); t1.rotateX(PI / 2); add(t1, new T.Matrix4(), G_); for (let i = 0; i < 6; i++) { const a = i * PI / 3; add(CY, mR([0, 0, 0], [Math.cos(a) * 1.85, 0, Math.sin(a) * 1.85], 0.06), G_); } add(CY, new T.Matrix4().makeScale(0.32, 0.4, 0.32), G_); add(CY, mR([0, -2.6, 0], [0, 0.65, 0], 0.11), c('#9aa0a4')); });
  { const p = f.at(wx, -0.3); whl.position.set(p[0], cy, p[1]); }
  box('aP', f, wx - 1.3, Y, -1.25, wx + 1.3, Y + 1.25, 0.65, c('#4f6b61')); box('aP', f, wx - 0.55, Y + 1.25, -0.85, wx + 0.55, Y + 1.8, 0.25, c('#c2912a', 0.7)); log('aP', f, wx + 1.75, Y + 0.75, -0.3, 0.42, 1.0, c('#39474b'), 14); box('aP', f, wx + 1.25, Y, -0.75, wx + 2.3, Y + 0.35, 0.15, c('#33393b')); poster(f.sub(wx, 0.65, 0), 'gauges', -0.5, Y + 0.7, 0.9, 0.72); colBox(col, f, wx, -0.3, 2.6, 1.9, 1.3, Y); colBox(col, f, wx, -0.3, 1.1, 1.1, 1.8, Y); colBox(col, f, wx + 1.78, -0.3, 1.1, 0.95, 1.2, Y);
  // steel roof, rails on the walls, a kerb, the dirt of thirty winters
  trusses(f, w, dp, 0.28, Y, H, 1.7, [-2, 2], 'aP', c('#4b5558'), 0.11); wallRail(f, w, dp, 0.28, Y, open, 2.86, 2.97, 0.07, 'aP', c('#4b5558'), 'nse'); wallRail(f, w, dp, 0.28, Y, open, 0, 0.16, 0.06, 'aConcD', null);
  contactRoom(f, -5.72, -5.22, 5.72, 5.22, Y, 'nes'); contact(f, 2.54, -5.3, 5.8, -2.14, Y, 0.35, 0.1); contact(f, wx - 1.3, -1.25, wx + 1.3, 0.65, Y, 0.45); contact(f, wx + 1.25, -0.75, wx + 2.3, 0.15, Y); for (const x of [-1.75, 0.3]) contact(f, x - 0.85, 4.55, x + 0.85, 4.95, Y, 0.35, 0.25);
  for (const x of CX) for (const s of [-1, 1]) contact(f, x - 0.18, s * CZ - 0.14, x + 0.18, s * CZ + 0.14, Y, 0.25);
  spot('oil', f, wx + 1.6, Y, 1.1, 1.5, 1.0); spot('oil', f, wx - 1.6, Y, 0.5, 1.1); spot('snow', f, 5.0, Y, 1.5, 2.0); spot('snow', f, 5.2, Y, 2.6, 1.3); spot('wet', f, 3.9, Y, 1.7, 2.0); spot('snow', f, 2.4, Y, 4.6, 1.4); spot('snow', f, -4.7, Y, 4.6, 1.4); spot('wet', f, -4.6, Y, 3.2, 1.7); spot('snow', f, -5.3, Y, 1.6, 1.4); spot('wet', f, -1.2, Y, -2.2, 1.8);
  { const p = f.at(5.45, 3.35); bank(p[0], p[1], 0.35, 0.4, 0.16, Y); const q = f.at(5.5, -0.15); bank(q[0], q[1], 0.3, 0.45, 0.14, Y); }
  // the cabin in the dock: walk in
  const gx = d.x - 4.15, gz = d.z - 2.25, gm = new T.Matrix4().setPosition(gx, Y, gz), mm = m => gm.clone().multiply(m);
  gondola((ge, m, k) => put('aP', ge, mm(m), k), (ge, m) => put('aGlass', ge, mm(m)), (ge, m, k) => put('aGlow', ge, mm(m), k), true); lamp(gx, Y + 1.9, gz, WARM, 4, 1.4);
  { const q = frame(gx, gz, 0), sv = (x, z, w2, d2) => { colBox(col, q, x, z, w2, d2, 1.0, Y); col({ x: gx + x, z: gz + z, w: w2, d: d2, h: 1.2, y: Y + 1.0, see: true }); }; colBox(col, q, 0, 0, 3.2, 2.1, 0.13, Y - 0.12); sv(0, -1.02, 3.2, 0.08); sv(0, 1.02, 3.2, 0.08); sv(-1.57, 0, 0.08, 2.1); sv(1.57, 0.78, 0.08, 0.55); sv(1.57, -0.78, 0.08, 0.55); colBox(col, q, 0, 0, 3.2, 2.1, 0.2, Y + 2.2); }
  box('aTread', f, -2.6, Y - 0.05, -2.75, -2.1, Y + 0.02, -1.75); colBox(col, f, -2.35, -2.25, 0.5, 1.0, 0.1, Y - 0.08);
  // cables out to the far mast, and a second cabin on its way
  const [fx, fy, fz] = d.far, far2 = z => [fx, fy, fz + (z - d.z + 0.3)], nr = z => [d.x + wx, cy, z];
  for (const z of [d.z - 2.25, d.z + 1.65]) { const A = nr(z), B_ = far2(z), n = 16; let p = A; for (let i = 1; i <= n; i++) { const t = i / n, q = [lerp(A[0], B_[0], t), lerp(A[1], B_[1], t) - 4 * t * (1 - t) * 5, lerp(A[2], B_[2], t)]; if (i === 1) q[1] = lerp(A[1], B_[1], t) - 4 * t * (1 - t) * 5; rod('aF', p, q, 0.028, c('#23272a'), 4); p = q; } }
  { const A = nr(d.z + 1.65), B_ = far2(d.z + 1.65), cab = dyn(g, (add, glass, glow) => gondola(add, glass, glow, false)), ang = -Math.atan2(B_[2] - A[2], B_[0] - A[0]);
    anim.push(q => { const u = 0.5 - 0.5 * Math.cos(q * 0.055), t = 0.17 + 0.77 * u; cab.position.set(lerp(A[0], B_[0], t), lerp(A[1], B_[1], t) - 4 * t * (1 - t) * 5 - 4.46, lerp(A[2], B_[2], t)); cab.rotation.set(Math.sin(q * 0.9) * 0.025, ang, Math.sin(q * 0.7) * 0.012); whl.rotation.y = Math.cos(q * 0.055) * 60; }); }
  // far mast on its own rock
  { const y0 = 3, q = frame(fx, fz, 0), k = c('#59605f'); for (const a of [-1, 1]) for (const b of [-1, 1]) beam('aP', [fx + a * 1.6, y0 - 3, fz + b * 2.6], [fx + a * 0.5, fy + 0.6, fz + b * 2.2], 0.3, 0.3, k); for (let i = 1; i < 4; i++) { const t = i / 4, y = lerp(y0, fy, t), rx = lerp(1.6, 0.5, t), rz = lerp(2.6, 2.2, t); box('aP', q, -rx, y - 0.1, -rz - 0.1, rx, y + 0.1, -rz + 0.1, k); box('aP', q, -rx, y - 0.1, rz - 0.1, rx, y + 0.1, rz + 0.1, k); for (const s of [-1, 1]) box('aP', q, s * rx - 0.1, y - 0.1, -rz, s * rx + 0.1, y + 0.1, rz, k); } box('aP', q, -0.8, fy + 0.1, -2.9, 0.8, fy + 0.5, 2.9, c('#b5301f', 0.7)); blink(fx, fy + 1.4, fz, [1, 0.14, 0.07], 2.4, 2.4, 0.4); }
  // control booth with glass on two sides
  X.at(Y, () => { X.wallX(f, 2.6, 5.72, -2.2, 0.12, { top: 2.7, holes: [{ a: 2.75, b: 5.6, y0: 1.05, y1: 2.15 }], mat: 'aLinLo', col }); X.wallZ(f, -5.22, -2.2, 2.6, 0.12, { top: 2.7, holes: [{ a: -5.1, b: -3.9, y0: 0, y1: 2.15 }, { a: -3.7, b: -2.35, y0: 1.05, y1: 2.15 }], mat: 'aLinLo', col }); });
  box('aP', f, 2.5, Y + 2.7, -5.3, 5.8, Y + 2.8, -2.1, c('#c9c5b6')); colBox(col, f, 4.15, -3.7, 3.3, 3.2, 0.1, Y + 2.7); put('aGlass', new T.PlaneGeometry(2.85, 1.1), f.m(4.17, Y + 1.6, -2.2)); put('aGlass', new T.PlaneGeometry(1.35, 1.1), f.m(2.6, Y + 1.6, -3.02, PI / 2));
  consoleDesk(f.sub(4.2, -2.75, 180), Y, 2.4, ['bars', 'text'], col, { h: 0.95 }); chair(f, 4.0, Y, -3.52, 10, col); poster(f.sub(5.71, -4.42, 90), 'gauges', 0, Y + 1.6, 1.1, 0.9); ceilLamp(f, 4.2, Y + 2.7, -3.8, 1.0, false, WARM, 6, 2.0); plate(f.sub(4.2, -2.12, 0), 'LEITSTAND', 0, Y + 2.42, 1.5, 0.28); extinguisher(f.sub(2.54, -3.8, 90), Y + 0.6);
  // signs outside and in
  plate(X.faceFrame(f, w, dp, 'e', 0), 'SEILBAHN', 1.6, Y + 4.1, 3.4, 0.8, '#e2dccb', '#8e2a20', { line: false }); plate(X.faceFrame(f, w, dp, 's', 0), 'SEILBAHN  -  BERGSTATION', -0.4, Y + 3.7, 5.2, 0.6, '#e2dccb', '#8e2a20', { line: false }); plate(X.faceFrame(f, w, dp, 'n', 0), 'ZUR BRÜCKE', 3.4, Y + 2.75, 1.4, 0.3);
  plate(f.sub(5.72, 1.6, 90), 'AUSGANG', 0, Y + 3.5, 1.5, 0.34, '#1f6a45', '#f0f0e6'); poster(f.sub(-0.6, 5.2, 180), 'peak', -4.25, Y + 1.85, 0.8, 1.05); poster(f.sub(-0.6, 5.2, 180), 'safety', 2.55, Y + 1.8, 0.8, 0.8); poster(f.sub(-0.6, -5.2, 0), 'four', 2.6, Y + 1.8, 0.8, 0.8);
  // benches, ski rack, freight, lamps
  for (const x of [-1.75, 0.3]) { const q = f.sub(x, 4.75, 0); for (const z of [-0.18, 0, 0.18]) box('aW', q, -0.9, Y + 0.44, z - 0.07, 0.9, Y + 0.49, z + 0.07, wcol('#b98d5c')); for (const s of [-0.75, 0.75]) box('aP', q, s - 0.04, Y, -0.22, s + 0.04, Y + 0.44, 0.22, c('#3a4042')); colBox(col, q, 0, 0, 1.8, 0.5, 0.5, Y); }
  skis(f.sub(-0.25, -4.95, 0), Y, 2.6, 8, col);
  crate(f, 4.9, Y, 4.62, 4, 1.3, 1.0, 1.0, col, '#a98256', { text: 'VB-04' }); crate(f, 4.95, Y + 1.0, 4.62, -14, 0.9, 0.7, 0.8, col, '#7d8a5c'); crate(f, 5.2, Y, -1.1, 86, 1.2, 0.8, 0.85, col, '#7d8a5c', { text: 'PROVIANT' }); drum(f, -3.0, Y, 4.6, col, '#3a6a86'); drum(f, -3.65, Y, 4.75, col, '#a8382a');
  crate(f, -3.3, Y, 1.0, 88, 1.4, 1.1, 1.0, col, '#a98256', { text: 'FRACHT' });
  for (const [x, z] of [[-3.6, -4.2], [-3.4, 2.4], [0.4, 2.9], [4.2, 1.0], [-0.4, -3.0]]) pendant(f, x, Y + 5.35, z, 1.0, 12, 4.6, WARM, Y + gableY(H, 1.7, dp, z));
  for (const [x, z, r2, h] of [[6.4, 5.0, 1.3, 0.8], [6.5, -5.2, 1.5, 1.0], [6.4, -1.4, 0.9, 0.4]]) { const p = f.at(x, z); bank(p[0], p[1], 0.8, r2, h); }
  return true;
};
// a rack of skis leaning on a wall behind it (frame f, along x)
const SKI = ['#c4442c', '#2f6f9a', '#e0ddd2', '#d99a1e', '#3f7a5a'];
function skis(f, y, w, n, col) {
  box('aW', f, -w / 2, y + 1.25, -0.04, w / 2, y + 1.35, 0.06, wcol('#8a6a48')); box('aW', f, -w / 2, y + 0.05, 0.12, w / 2, y + 0.12, 0.3, wcol('#8a6a48')); for (const s of [-1, 1]) box('aW', f, s * w / 2 - 0.05, y, -0.05, s * w / 2 + 0.05, y + 1.5, 0.1, wcol('#8a6a48'));
  for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.6) * (w - 0.2) / n, k = c(SKI[(i * 3) % 5], 0.7); for (const o of [-0.05, 0.05]) { const L = 1.75; put('aP', BX, f.m(x + o, y + 0.12 + L / 2, 0.13, 0, -0.09, 0, 0.08, L, 0.018), k); put('aP', BX, f.m(x + o, y + 0.12 + L + 0.05, 0.1, 0, 0.5, 0, 0.075, 0.16, 0.018), k); put('aF', BX, f.m(x + o, y + 0.85, 0.16, 0, -0.09, 0, 0.07, 0.28, 0.05), c('#1b1b1b')); } }
  contact(f, -w / 2, -0.05, w / 2, 0.3, y); colBox(col, f, 0, 0.1, w, 0.36, 1.5, y);
}

/* ---------- the hut: log walls, bunks, four lockers, a stove ---------- */
K.hut = (d, g, anim, col) => {
  const f = frame(d.x, d.z, 0), w = 12, dp = 7.4, H = 2.7, Y = 0.14, lg = c('#8a6547', 0.72), le = c('#c29a6c', 0.72);
  const open = { e: [[-0.9, 1.4, 0, 2.2, 'door'], [2.2, 1.3, 0.9, 1.9]], n: [[-3.6, 1.4, 0, 2.2, 'door'], [-0.6, 1.4, 0.9, 1.9], [2.6, 1.4, 0.9, 1.9]], s: [[-1.64, 1.3, 0.9, 1.9], [3.4, 1.4, 0.9, 1.9]], w: [[0.4, 1.4, 0.9, 1.9]] };
  K.bldg({ x: d.x, z: d.z, w, d: dp, h: H, y0: Y, th: 0.26, wall: 'aLog', roof: 'gable', rh: 2.0, ov: 0.7, roofMat: 'aTin', truss: 'aLog', snow: false, floor: 'aPine', base: false, frameMat: 'aPine', lining: ['aPine', 'aPine', 1.0], open }, g, anim, col);
  colBox(col, f, 0, 0, w, dp, 0.3, Y - 0.3); box('aConcD', f, -w / 2 - 0.05, -0.4, -dp / 2 - 0.05, w / 2 + 0.05, Y - 0.004, dp / 2 + 0.05);
  // round logs on the outside, crossing at the corners
  for (const [side, L] of [['n', w], ['s', w], ['e', dp], ['w', dp]]) {
    const ff = X.faceFrame(f, w, dp, side, 0), fl = side === 'n' || side === 'e' ? -1 : 1, hs = open[side].map(([o, ow, y0, y1]) => ({ a: fl * o - ow / 2 - 0.08, b: fl * o + ow / 2 + 0.08, y0: y0 - 0.06, y1: y1 + 0.08 })).sort((p, q) => p.a - q.a), odd = side === 'n' || side === 's' ? 0 : 0.14;
    for (let y = 0.14 + odd; y < H; y += 0.28) {
      const cuts = hs.filter(h => y > h.y0 - 0.1 && y < h.y1 + 0.1); let a = -L / 2 - 0.32; const segs = []; cuts.forEach(h => { segs.push([a, h.a]); a = h.b; }); segs.push([a, L / 2 + 0.32]);
      segs.forEach(([p, q]) => { if (q - p > 0.12) { log('aW', ff, (p + q) / 2, Y + y, 0.02, 0.15, q - p, y % 0.56 < 0.28 ? lg : c('#7c5a3e', 0.72), 9); } }); for (const s of [-1, 1]) log('aW', ff, s * (L / 2 + 0.325), Y + y, 0.02, 0.135, 0.02, le, 9);
    }
    hs.forEach(h => { const t = 0.13; for (const [x0, y0, x1, y1] of [[h.a - 0.06, h.y0 + 0.06, h.a + t - 0.02, h.y1 + 0.08], [h.b - t + 0.02, h.y0 + 0.06, h.b + 0.06, h.y1 + 0.08], [h.a - 0.1, h.y1 - 0.06, h.b + 0.1, h.y1 + 0.12]]) box('aW', ff, x0, Y + y0, 0.02, x1, Y + y1, 0.22, c('#b8392b', 0.66)); if (h.y0 > 0.3) { box('aW', ff, h.a - 0.1, Y + h.y0 - 0.02, 0.02, h.b + 0.1, Y + h.y0 + 0.07, 0.28, c('#b8392b', 0.66)); snowPad(ff, h.a - 0.05, 0.06, h.b + 0.05, 0.28, Y + h.y0 + 0.07, 0.09, 0.02); for (const s of [-1, 1]) { const cx = s < 0 ? h.a - 0.36 : h.b + 0.36; box('aW', ff, cx - 0.27, Y + h.y0 + 0.05, 0.14, cx + 0.27, Y + h.y1, 0.2, c('#3f6b58', 0.66)); for (const yy of [0.2, 0.72]) box('aW', ff, cx - 0.22, Y + h.y0 + yy, 0.2, cx + 0.22, Y + h.y0 + yy + 0.09, 0.225, c('#dcd6c4', 0.66)); } } });
  }
  gableSnow(f, w + 1.4, dp, Y + H, 2.0, 0.7, 0.34); contactRoom(f, -5.74, -3.44, 5.74, 3.44, Y); spot('snow', f, 5.1, Y, -0.9, 1.4); spot('snow', f, -3.6, Y, -2.8, 1.3); spot('wet', f, 4.0, Y, -0.8, 1.5);
  trusses(f, w, dp, 0.26, Y, H, 2.0, [-2, 2], 'aLog', null, 0.14);
  // boarded ceiling under the roof
  for (const s of [-1, 1]) { const L = Math.hypot(dp / 2, 2.0), q = new T.PlaneGeometry(w - 0.5, L), uv = q.attributes.uv, p = q.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getY(i)); q.rotateX(PI / 2); put('aPine', q, f.m(0, Y + H + 0.97, s * dp / 4, 0, s * Math.atan2(2.0, dp / 2), 0)); }
  // chimney with smoke
  const rz = -2.45, ch = f.at(4.6, rz); box('aConcD', f, 4.25, Y + H + 0.72, rz - 0.35, 4.95, Y + H + 2.7, rz + 0.35); snowPad(f, 4.2, rz - 0.4, 4.95, rz + 0.4, Y + H + 2.7, 0.14, 0.03); plume(ch[0], Y + H + 2.9, ch[1], 0.8, 6.5, 0.42, [0.82, 0.82, 0.88]);
  plate(X.faceFrame(f, w, dp, 'e', 0), 'VIER BRÜDER HÜTTE', 0.9, Y + 2.52, 2.4, 0.36, '#4a2f1c', '#f0dfb8'); plate(X.faceFrame(f, w, dp, 'n', 0), 'UNTERKUNFT', 3.6, Y + 2.5, 1.5, 0.3, '#4a2f1c', '#f0dfb8');
  // inside: bunks along the west wall, lockers on the south one
  for (const z of [-2.25, 2.35]) bunk(f.sub(-5.15, z, 90), Y, col, z < 0 ? ['#3d5a6c', '#5a6b3c'] : ['#7a3b2f', '#3d5a6c']);
  ['NOELLO', 'HUNTY BUNDY', 'YOSEPHINE', 'JAKOBUGATH'].forEach((n, i) => locker(f, -3.55 + i * 0.64 + (i > 1 ? 1.9 : 0), Y, 3.18, 180, col, n, ['#4d6b86', '#6b7a4a', '#8a4438', '#4a4f55'][i]));
  { const s = f.sub(4.6, rz, 0); cyl('aP', s, 0, Y + 0.12, 0, 0.4, 0.85, c('#2b2d2e'), 16); cyl('aP', s, 0, Y + 0.97, 0, 0.44, 0.06, c('#3b3e40'), 16); for (const a of [0, 1, 2]) cyl('aP', s, Math.cos(a * 2.1) * 0.3, Y, Math.sin(a * 2.1) * 0.3, 0.035, 0.14, c('#222'), 6); rod('aP', [s.at(0, 0)[0], Y + 1.0, s.at(0, 0)[1]], [s.at(0, 0)[0], Y + H + 0.8, s.at(0, 0)[1]], 0.09, c('#2b2d2e'), 10); box('aGlow', s, -0.44, Y + 0.35, -0.13, -0.36, Y + 0.62, 0.13, c('#ff9a3c', 1)); box('aP', s, -0.47, Y + 0.3, -0.02, -0.4, Y + 0.67, 0.02, c('#1a1a1a')); colBox(col, s, 0, 0, 0.8, 0.8, 1.05, Y); contact(s, -0.35, -0.35, 0.35, 0.35, Y + 0.05, 0.3); cyl('aP', s, 0.05, Y + 1.03, 0.1, 0.14, 0.2, c('#39608a'), 12); const p = s.at(-0.8, 0); lamp(p[0], Y + 0.6, p[1], [1.0, 0.45, 0.14], 6.5, 3.0); box('aConcD', f, 3.9, Y + 0.02, rz - 0.75, 5.7, Y + 0.05, rz + 0.75); for (let i = 0; i < 14; i++) log('aW', f.sub(5.45, -2.6, 90), (i % 5) * 0.0, Y + 0.12 + Math.floor(i / 4) * 0.17, (i % 4) * 0.17 - 0.25, 0.08, 0.5, c('#94714c', 0.72), 7); colBox(col, f, 5.45, -2.6, 0.6, 0.8, 0.8, Y); }
  { const q = f.sub(1.6, 0.35, 4); box('aW', q, -1.0, Y + 0.72, -0.5, 1.0, Y + 0.78, 0.5, wcol('#a87a4d')); for (const a of [-1, 1]) for (const b of [-1, 1]) box('aW', q, a * 0.88 - 0.05, Y, b * 0.4 - 0.05, a * 0.88 + 0.05, Y + 0.72, b * 0.4 + 0.05, wcol('#8a6240')); face('aPost', slot('post', 'cards', POST.cards), 0.7, 0.55, q.m(0.1, Y + 0.784, 0, 0.3, -PI / 2)); for (const [x, z] of [[-0.6, 0.25], [0.7, -0.3], [0.75, 0.28]]) { cyl('aP', q, x, Y + 0.78, z, 0.045, 0.1, c('#d8d2c2')); } colBox(col, q, 0, 0, 2.0, 1.0, 0.78, Y); contact(q, -0.95, -0.95, 0.95, 0.95, Y, 0.4, 0.5); for (const s of [-1, 1]) { box('aW', q, -0.9, Y + 0.42, s * 0.85 - 0.15, 0.9, Y + 0.47, s * 0.85 + 0.15, wcol('#a87a4d')); for (const a of [-0.75, 0.75]) box('aW', q, a - 0.05, Y, s * 0.85 - 0.12, a + 0.05, Y + 0.42, s * 0.85 + 0.12, wcol('#8a6240')); colBox(col, q, 0, s * 0.85, 1.8, 0.3, 0.47, Y); } }
  box('aF', f, -4.0, Y + 0.03, -1.2, -1.2, Y + 0.045, 0.9, c('#7a2f26')); box('aF', f, -3.8, Y + 0.045, -1.0, -1.4, Y + 0.05, 0.7, c('#c9a24a', 0.55)); box('aF', f, -3.6, Y + 0.05, -0.8, -1.6, Y + 0.054, 0.5, c('#2f4a5c'));
  poster(f.sub(1.55, 3.41, 180), 'four', 0, Y + 1.7, 0.95, 0.95); poster(f.sub(5.73, -2.6, 90), 'calendar', 0, Y + 1.7, 0.5, 0.6); poster(f.sub(0.95, -3.41, 0), 'map', 0, Y + 1.6, 0.9, 0.7);
  skis(f.sub(4.4, 3.2, 180), Y, 1.7, 5, col); for (const x of [-3.2, 1.6]) pendant(f, x, Y + H - 0.02, 0.2, 0.55, 8.5, 2.8, WARM, Y + gableY(H, 2.0, dp, 0.2));
  // porch over the east door, wood stack and bench outside
  for (const [x, z, a, b, h] of [[6.5, 3.2, 0.7, 1.2, 0.7], [-2, 4.3, 3, 0.9, 0.8], [-6.4, 0, 0.9, 2.6, 0.8], [1.8, -4.1, 1.6, 0.6, 0.45]]) { const p = f.at(x, z); bank(p[0], p[1], a, b, h); }
  { const q = f.sub(6.55, 1.5, 90); for (let r = 0; r < 5; r++) for (let i = 0; i < 8 - (r % 2); i++) { log('aW', q.sub(-0.9 + i * 0.22 + (r % 2) * 0.11, 0, 90), 0, Y + 0.02 + r * 0.19, 0, 0.1, 0.5, c(['#94714c', '#7d5f40', '#a5835a'][(i + r) % 3], 0.72), 7); } colBox(col, q, -0.1, 0, 1.9, 0.5, 1.0, 0); snowPad(q, -1.0, -0.27, 0.8, 0.27, Y + 0.88, 0.16); }
  const lp = f.at(6.6, -0.9); lamp(lp[0], 2.3, lp[1], WARM, 7, 2.2); box('aGlow', f, 6.2, 2.45, -1.0, 6.3, 2.6, -0.8, c('#ffc878', 1)); const l2 = f.at(-3.6, -4.4); lamp(l2[0], 2.3, l2[1], WARM, 7, 2.2); box('aGlow', f, -3.7, 2.45, -4.0, -3.5, 2.6, -3.92, c('#ffc878', 1));
  return true;
};
// deep snow on a gable roof (ridge along x): rolls over the eaves
function gableSnow(f, w, dp, H, rh, ov, th) {
  const half = dp / 2 + ov, sl = rh / (dp / 2), nx = Math.max(6, Math.round(w / 1.1)), ph = rnd() * 9;
  for (const s of [-1, 1]) {
    const prof = [[0, 0.02, 1], [0.5, 0, 1], [1.4, 0, 1], [half * 0.62, 0, 1], [half - 0.35, 0, 1], [half + 0.08, -0.03, 0.85], [half + 0.2, -0.12, 0.35], [half - 0.02, -0.1, -0.1]], P = prof.map(() => []), C = prof.map(() => []);
    for (let i = 0; i <= nx; i++) prof.forEach(([z, dy, k], r) => { const e = i === 0 || i === nx, x = (i / nx - 0.5) * (w + (e ? 0.1 : -0.15 * 0)), q = f.at(x, s * z), bump = 0.75 + 0.4 * TR.noise(x * 0.6 + ph, z * 0.7 + s * 9), y = H + rh - z * sl + 0.06 + dy + th * bump * k * (e ? 0.55 : 1); P[r].push([q[0], y, q[1]]); C[r].push(WH); });
    sheet('aSnow', P, C, p => [p[0], p[2]], { flip: s > 0 });
    for (const e of [0, nx]) { const E = [[], []], EC = [[], []], xi = (e ? 1 : -1) * (w / 2 - 0.06); prof.forEach((q, r) => { const p = P[r][e], z = q[0], u = f.at(xi, s * z); E[0].push(p); E[1].push([u[0], H + rh - z * sl + 0.0, u[1]]); EC[0].push(WH); EC[1].push(WH); }); sheet('aSnow', E, EC, p => [p[2], p[1]], { flip: (e === 0) === (s > 0) }); }
    const a = f.at(-w / 2, s * (half + 0.06)), b = f.at(w / 2, s * (half + 0.06)); icicles([a[0], H + rh - half * sl - 0.02, a[1]], [b[0], H + rh - half * sl - 0.02, b[1]], Math.round(w * 3), 0.6);
  }
}
function bunk(f, y, col, cl) {   // two beds, 2.0 along x
  const k = c('#4d5558'); for (const a of [-1, 1]) for (const b of [-1, 1]) box('aP', f, a * 1.0 - 0.03, y, b * 0.42 - 0.03, a * 1.0 + 0.03, y + 1.75, b * 0.42 + 0.03, k);
  [0.35, 1.3].forEach((h, i) => { box('aP', f, -1.0, y + h - 0.05, -0.44, 1.0, y + h, 0.44, k); box('aF', f, -0.97, y + h, -0.4, 0.97, y + h + 0.13, 0.4, c('#cfcabb')); box('aF', f, -0.45, y + h + 0.05, -0.425, 0.985, y + h + 0.16, 0.425, c(cl[i])); box('aF', f, -0.45, y + h + 0.16, -0.42, -0.22, y + h + 0.175, 0.42, c('#e6e0d0')); put('aF', SP, f.m(-0.75, y + h + 0.18, 0, 0, 0, 0, 0.2, 0.08, 0.33), c('#ece8dc')); });
  contact(f, -1, -0.44, 1, 0.44, y, 0.35, 0.3); box('aP', f, -1, y + 1.7, -0.44, 1, y + 1.74, -0.4, k); colBox(col, f, 0, 0, 2.05, 0.9, 0.52, y); colBox(col, f, 0, 0, 2.05, 0.9, 0.3, y + 1.22);
}

/* ---------- the generator hall ---------- */
function diesel(f, y, col) {   // engine and generator on one bed, 4.6 along x
  const G_ = c('#5e7d6f', 0.72), DK = c('#2f3537'), Yk = c('#c2912a', 0.7), M_ = c('#9aa0a4');
  box('aConcD', f, -2.5, y, -0.95, 2.5, y + 0.22, 0.95); box('aP', f, -2.35, y + 0.22, -0.62, 2.35, y + 0.42, 0.62, DK);
  box('aP', f, -1.95, y + 0.42, -0.52, 0.65, y + 1.15, 0.52, G_); for (let i = 0; i < 6; i++) { const x = -1.7 + i * 0.41; box('aP', f, x - 0.16, y + 1.15, -0.4, x + 0.16, y + 1.48, 0.4, c('#6d8d7e', 0.72)); cyl('aP', f, x, y + 1.48, 0, 0.12, 0.1, Yk, 10); rod('aM', f.at(x, 0.4).reduce((a, b, i) => i ? [a[0], y + 1.32, b] : [b], []), [f.at(x, 0.53)[0], y + 0.98, f.at(x, 0.53)[1]], 0.02, M_, 5); box('aP', f, x - 0.13, y + 0.6, 0.52, x + 0.13, y + 0.95, 0.56, DK); }
  log('aP', f, -0.68, y + 1.36, -0.56, 0.13, 2.7, c('#7b5a44'), 10); log('aP', f, 1.45, y + 0.98, 0, 0.56, 1.45, c('#c2912a', 0.62), 18); for (let i = 0; i < 5; i++) { const r = new T.TorusGeometry(0.565, 0.022, 5, 18); r.rotateY(PI / 2); put('aP', r, f.m(0.95 + i * 0.25, y + 0.98, 0), DK); } log('aP', f, 2.25, y + 0.98, 0, 0.3, 0.3, DK, 12); log('aP', f, 0.72, y + 0.98, 0, 0.62, 0.14, DK, 18);
  box('aP', f, -2.45, y + 0.42, -0.62, -2.08, y + 1.75, 0.62, c('#4a5558')); for (let i = 0; i < 10; i++) box('aF', f, -2.47, y + 0.55 + i * 0.115, -0.55, -2.45, y + 0.6 + i * 0.115, 0.55, c('#171b1c'));
  box('aP', f, 1.0, y + 1.5, -0.3, 1.7, y + 2.0, 0.1, c('#58666a')); poster(f.sub(1.35, 0.1, 0), 'gauges', 0, y + 1.76, 0.6, 0.42); for (let i = 0; i < 3; i++) put('aGlow', SP, f.m(1.12 + i * 0.22, y + 2.04, -0.05, 0, 0, 0, 0.03, 0.03, 0.03), c(['#49ff7a', '#49ff7a', '#ffb52e'][i], 1));
  contact(f, -2.5, -0.95, 2.5, 0.95, y, 0.4); contact(f, -2.35, -0.62, 2.35, 0.62, y + 0.22, 0.25); spot('oil', f, 0.9, y + 0.22, 0.72, 0.9, 0.42, 0.1); spot('oil', f, -1.4, y, 1.35, 1.5, 1.1); spot('oil', f, 2.0, y, -1.3, 1.1, 0.8);
  colBox(col, f, -0.1, 0, 4.8, 1.3, 1.5, y); colBox(col, f, 0, 0, 5, 1.9, 0.22, y);
}
K.genhall = (d, g, anim, col) => {
  const f = frame(d.x, d.z, 0), w = 15, dp = 11.5, H = 5.8, Y = 0.05, my = 2.9; let open;
  K.bldg({ x: d.x, z: d.z, w, d: dp, h: H, y0: Y, th: 0.3, wall: 'aBlu', roof: 'gable', rh: 1.5, ov: 0.5, roofMat: 'aTin', snow: false, floor: 'aConcD', base: true, plinth: 'aConc', frameMat: 'steelDk',
    open: open = { w: [[-2.2, 3.8, 0, 3.6, 'gate'], [3.6, 1.6, 1.2, 2.4]], n: [[4.6, 1.5, 0, 2.3, 'door'], [-3.8, 3.0, 3.4, 4.6], [0.8, 3.0, 3.4, 4.6]], s: [[-5.2, 1.5, 0, 2.3, 'door'], [-1.5, 2.6, 3.9, 5.0], [2.5, 2.6, 3.9, 5.0]], e: [[-2.4, 1.6, 0, 2.3, 'door'], [4.35, 1.5, my, my + 2.25, 'door'], [-2.4, 2.4, 3.6, 4.7]] },
    lamps: [['w', 0.2, 3.9], ['w', -4.6, 3.9], ['n', 3.3, 2.9], ['e', -1.2, 2.9], ['s', -3.9, 2.9]] }, g, anim, col);
  gableSnow(f, w + 1, dp, Y + H, 1.5, 0.5, 0.32);
  trusses(f, w, dp, 0.3, Y, H, 1.5, [-3.75, 0, 3.75], 'aP', c('#4b5558'), 0.12); wallRail(f, w, dp, 0.3, Y, open, 3.02, 3.13, 0.07, 'aP', c('#4b5558'), 'nw'); wallRail(f, w, dp, 0.3, Y, open, 5.0, 5.11, 0.07, 'aP', c('#4b5558')); wallRail(f, w, dp, 0.3, Y, open, 0, 0.16, 0.06, 'aConc', null);
  contactRoom(f, -7.2, -5.45, 7.2, 5.45, Y); contact(f, -2.3, 4.9, 2.6, 5.45, Y, 0.4); contact(f, 6.45, -0.6, 7.2, 1.8, Y, 0.4, 0.2);
  for (const [k, x, z, a, b] of [['snow', -6.4, -2.2, 2.4, 2.4], ['snow', -6.5, -0.9, 1.6, 1.6], ['wet', -5.2, -1.9, 2.2, 2.0], ['snow', 4.6, -4.8, 1.4, 1.4], ['snow', 6.5, -2.4, 1.5, 1.5], ['wet', 5.3, -2.4, 1.6, 1.6], ['snow', -5.2, 4.8, 1.4, 1.4], ['oil', -2.9, -1.1, 1.8, 1.3], ['oil', 3.9, 1.2, 1.3, 1.3], ['oil', 6.0, 2.4, 1.0, 1.0], ['oil', -6.2, -4.0, 1.5, 1.1]]) spot(k, f, x, Y, z, a, b);
  { const p = f.at(-6.95, -4.4), q = f.at(-6.95, 0.05); bank(p[0], p[1], 0.35, 0.4, 0.16, Y); bank(q[0], q[1], 0.35, 0.45, 0.2, Y); }
  // a yellow band and the numbers on the gate side, diagonal stripes on the gate posts
  const wf = X.faceFrame(f, w, dp, 'w', 0), ef = X.faceFrame(f, w, dp, 'e', 0), nf = X.faceFrame(f, w, dp, 'n', 0); plate(wf, 'KRAFTWERK', -2.2, Y + 4.7, 3.6, 0.8, '#c2912a', '#1c1c1c', { line: false }); plate(wf, 'GEN 1 / GEN 2', 3.6, Y + 2.9, 1.7, 0.34); plate(ef, 'HELIPORT >', 1.0, Y + 1.7, 1.4, 0.32); plate(nf, 'KRAFTWERK', -4.6, Y + 2.65, 1.5, 0.32);
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) box('aP', wf, -2.2 + s * 2.06 - 0.14, Y + i * 0.4, 0, -2.2 + s * 2.06 + 0.14, Y + (i + 1) * 0.4, 0.05, c(i % 2 ? '#c2912a' : '#1c1c1c'));
  // two engines, their exhausts through the roof, steam from the stacks
  diesel(f.sub(0.6, -3.1, 0), Y, col); diesel(f.sub(0.6, 0.9, 0), Y, col); const rust = c('#8a5a3c', 0.66);
  for (const z of [-3.1, 0.9]) { const a = f.at(-0.6, z - 0.56), b = f.at(-0.6, z - 1.2); pipeRun([[a[0], Y + 1.45, a[1]], [a[0], Y + 4.6, a[1]], [b[0], Y + 4.6, b[1]], [b[0], Y + H + 2.7, b[1]]], 0.15, 'aP', rust); cyl('aP', f, -0.6, Y + H + 2.6, z - 1.2, 0.24, 0.12, c('#3a3f42'), 12); plume(b[0], Y + H + 2.9, b[1], 1.3, 7.5, 0.5); }
  pipeRun([[f.x - 7.2, Y + 3.9, f.z - 5.25], [f.x + 7.2, Y + 3.9, f.z - 5.25]], 0.1, 'aP', c('#3f6b86')); pipeRun([[f.x - 7.2, Y + 3.55, f.z - 5.25], [f.x + 5.8, Y + 3.55, f.z - 5.25], [f.x + 5.8, Y - 0.05, f.z - 5.25]], 0.07, 'aP', c('#9a3a2c'));
  // brackets that hold both pipes on the wall, clips and a floor flange where the red one comes down
  for (const x of [-6.6, -4.5, -2.0, 0.4, 2.8, 5.2, 6.7]) { box('aP', f, x - 0.03, Y + 3.38, -5.46, x + 0.03, Y + 4.06, -5.42, c('#4a5154')); box('aP', f, x - 0.03, Y + 3.74, -5.44, x + 0.03, Y + 3.8, -5.14, c('#4a5154')); if (x < 5.8) box('aP', f, x - 0.03, Y + 3.42, -5.44, x + 0.03, Y + 3.48, -5.16, c('#4a5154')); }
  for (const h of [0.9, 2.4]) box('aP', f, 5.71, Y + h, -5.46, 5.89, Y + h + 0.05, -5.16, c('#4a5154')); cyl('aP', f, 5.8, Y, -5.25, 0.15, 0.03, c('#4a5154'), 14); colBox(col, f, 5.8, -5.3, 0.16, 0.26, 3.5, Y);
  // the upper walkway along the south wall with its stair
  const mz0 = 3.45, mz1 = 5.45; deck(f, -7.2, mz0, 7.2, mz1, Y + my, col); for (const x of [-7.0, -3.4, 0.2, 3.8, 7.0]) { box('aP', f, x - 0.09, Y, mz0 + 0.02, x + 0.09, Y + my - 0.1, mz0 + 0.2, c('#c2912a', 0.7)); box('aP', f, x - 0.15, Y, mz0 - 0.04, x + 0.15, Y + 0.03, mz0 + 0.26, c('#4a5154')); box('aP', f, x - 0.05, Y + my - 0.2, mz0 + 0.02, x + 0.05, Y + my - 0.03, mz1, c('#4a5154')); contact(f, x - 0.13, mz0 - 0.02, x + 0.13, mz0 + 0.24, Y, 0.25); colBox(col, f, x, mz0 + 0.11, 0.18, 0.18, my, Y); }
  K.rail({ pts: [[d.x - 5.6, d.z + mz0 + 0.05], [d.x + 7.15, d.z + mz0 + 0.05]], y: Y + my }, g, anim, col);
  K.stairs({ x: d.x - 6.4, z: d.z + mz0 - 4.4, dir: 's', top: my, w: 1.4, steps: 8, run: 0.55, rails: 'both', y0: Y, mat: 'aTread' }, g, anim, col);
  // switchboard, workbench, tool board, drums, crates
  const sb = f.sub(3.2, 5.28, 180); for (let i = 0; i < 5; i++) { const x = -1.6 + i * 0.8; box('aP', sb, x - 0.38, Y + my, -0.12, x + 0.38, Y + my + 0.9, 0.34, c('#6b7d78')); } colBox(col, sb, 0, 0.11, 4.0, 0.46, 0.9, Y + my);
  for (let i = 0; i < 6; i++) { const q = f.sub(-1.9 + i * 0.82, 5.2, 180); box('aP', q, -0.4, Y, -0.25, 0.4, Y + 2.05, 0.3, c('#667a73')); poster(q.sub(0, 0.3, 0), i % 2 ? 'gauges' : 'gauges', 0, Y + 1.5, 0.6, 0.46); box('aM', q, 0.26, Y + 0.75, 0.3, 0.3, Y + 1.0, 0.35, c('#aaa')); for (let j = 0; j < 3; j++) put('aGlow', SP, q.m(-0.15 + j * 0.15, Y + 1.88, 0.31, 0, 0, 0, 0.028, 0.028, 0.02), c(['#ff5236', '#ffb52e', '#49ff7a'][(i + j) % 3], 1)); colBox(col, q, 0, 0.02, 0.82, 0.56, 2.05, Y); }
  { const q = f.sub(6.8, 0.6, 90); box('aW', q, -1.3, Y + 0.84, -0.35, 1.3, Y + 0.92, 0.4, wcol('#8a6a48')); for (const s of [-1.15, 1.15]) box('aP', q, s - 0.06, Y, -0.3, s + 0.06, Y + 0.84, 0.34, c('#3f4a46')); colBox(col, q, 0, 0, 2.6, 0.75, 0.92, Y); box('aW', q, -1.2, Y + 1.25, -0.41, 1.2, Y + 2.15, -0.36, wcol('#a98256')); for (let i = 0; i < 9; i++) { const x = -1.05 + i * 0.26, L = 0.22 + (i * 37 % 5) * 0.08; box(i % 3 ? 'aM' : 'aP', q, x - 0.022, Y + 2.0 - L, -0.365, x + 0.022, Y + 2.0, -0.335, c(i % 3 ? '#b8bcc0' : '#b5301f')); } box('aP', q, 0.5, Y + 0.92, -0.15, 1.05, Y + 1.15, 0.12, c('#b5301f')); cyl('aM', q, -0.6, Y + 0.92, 0.05, 0.09, 0.18, c('#8a8f92')); }
  drum(f, -6.7, Y, -4.9, col, '#3a6a86'); drum(f, -6.05, Y, -5.0, col, '#a8382a'); drum(f, -6.6, Y, -4.25, col, '#c2912a'); crate(f, 6.55, Y, -4.45, 6, 1.1, 0.95, 1.0, col, '#a98256', { text: 'ERSATZTEILE' }); crate(f, -3.0, Y, 4.75, 5, 1.2, 0.9, 0.9, col, '#7d8a5c'); extinguisher(f.sub(7.19, -1.15, 90), Y + 0.8); poster(f.sub(7.19, -4.2, 90), 'safety', 0, Y + 1.8, 0.8, 0.8);
  crate(f, 5.9, Y + my, 5.02, 3, 1.0, 0.8, 0.8, col, '#a98256'); crate(f, -1.2, Y + my, 5.08, -4, 1.1, 0.95, 0.65, col, '#7d8a5c');
  for (const [x, z] of [[-4.6, -2.6], [-4.6, 1.6], [2.4, -1.1], [5.6, -1.6], [2.4, 4.4]]) pendant(f, x, Y + H, z, 1.1, 13, 6.0, WARM, Y + gableY(H, 1.5, dp, z));
  for (const x of [-4, 0, 4]) { const p = f.at(x, 5.1); box('aP', f, x - 0.46, Y + my - 0.19, 4.36, x + 0.46, Y + my - 0.02, 4.59, c('#c9cbc6')); box('aGlow', f, x - 0.4, Y + my - 0.22, 4.4, x + 0.4, Y + my - 0.19, 4.55, c('#ffe2ae', 1)); lamp(p[0], Y + my - 0.45, f.at(0, 4.4)[1], TUNG, 7, 3.0); }
  for (const [x, z, a, b, h] of [[-7.9, 4.4, 0.8, 1.8, 0.9], [2.5, 6.3, 3.4, 0.9, 0.9], [-1.0, -6.2, 3.2, 0.7, 0.7], [7.9, 1.2, 0.7, 1.6, 0.8]]) { const p = f.at(x, z); bank(p[0], p[1], a, b, h); }
  return true;
};

/* ---------- the helipad ---------- */
K.helipad = (d, g, anim, col) => {
  const f = frame(d.x, d.z, 0), Y = d.y, a = d.w / 2, b = d.d / 2, st = c('#59656a');
  box('aConcD', f, -a, Y - 0.12, -b, a, Y, b, null); box('aP', f, -a - 0.05, Y - 0.6, -b - 0.05, a + 0.05, Y - 0.1, b + 0.05, c('#3f494c')); colBox(col, f, 0, 0, d.w, d.d, 0.6, Y - 0.6);
  // markings
  const S = ctex('heli_h', 512, 512, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = '#e8e2d0'; x.lineWidth = 22; x.beginPath(); x.arc(w / 2, h / 2, 212, 0, 7); x.stroke(); x.fillStyle = '#e8e2d0'; x.fillRect(160, 130, 44, 252); x.fillRect(308, 130, 44, 252); x.fillRect(180, 234, 150, 44); x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 900; i++) { x.globalAlpha = 0.5; x.fillRect((i * 97.3) % w, (i * 57.7) % h, 2 + (i * 7) % 9, 1 + i % 4); } });
  if (!MATS.aHeliH) MATS.aHeliH = () => { const m = new T.MeshStandardMaterial({ map: S, transparent: true, depthWrite: false, roughness: 0.9, color: c('#ffffff', 0.7) }); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.userData.noShadow = true; return m; };
  { const q = new T.PlaneGeometry(11.6, 11.6); q.rotateX(-PI / 2); put('aHeliH', q, f.m(-0.4, Y + 0.012, 0, PI / 2)); }
  for (let i = 0; i < 4; i++) { const [x0, z0, x1, z1] = [[-a, -b, a, -b + 0.18], [-a, b - 0.18, a, b], [-a, -b, -a + 0.18, b], [a - 0.18, -b, a, b]][i]; box('aP', f, x0, Y - 0.02, z0, x1, Y + 0.006, z1, c('#c2912a', 0.66)); }
  // struts to the rock, icicles, safety net round three sides
  for (const z of [-b + 0.6, -b / 3, b / 3, b - 0.6]) { const P = (x, y) => [f.at(x, z)[0], y, f.at(x, z)[1]]; box('aP', f, -a, Y - 0.95, z - 0.14, a, Y - 0.6, z + 0.14, st); beam('aP', P(a - 1.0, Y - 0.95), P(-a - 0.2, -8.2), 0.26, 0.28, st); beam('aP', P(a * 0.2, Y - 0.95), P(-a - 0.6, -4.4), 0.18, 0.2, st); }
  for (const s of [-1, 1]) { const p = f.at(-a, s * b), q = f.at(a, s * b); icicles([p[0], Y - 0.6, p[1]], [q[0], Y - 0.6, q[1]], 34, 0.9); } { const p = f.at(a, -b), q = f.at(a, b); icicles([p[0], Y - 0.6, p[1]], [q[0], Y - 0.6, q[1]], 34, 0.9); }
  const net = (x0, z0, x1, z1, ox, oz) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 1.6); for (let i = 0; i <= n; i++) { const p = f.at(lerp(x0, x1, i / n), lerp(z0, z1, i / n)), q = f.at(lerp(x0, x1, i / n) + ox, lerp(z0, z1, i / n) + oz); rod('aP', [p[0], Y - 0.25, p[1]], [q[0], Y + 0.12, q[1]], 0.03, st, 5); } const A = f.at(x0 + ox, z0 + oz), B_ = f.at(x1 + ox, z1 + oz); rod('aP', [A[0], Y + 0.12, A[1]], [B_[0], Y + 0.12, B_[1]], 0.035, st, 6); const m = 20, P = [[], []]; for (let i = 0; i <= m; i++) { const t = i / m; P[0].push([lerp(f.at(x0, z0)[0], f.at(x1, z1)[0], t), Y - 0.22, lerp(f.at(x0, z0)[1], f.at(x1, z1)[1], t)]); P[1].push([lerp(A[0], B_[0], t), Y + 0.1, lerp(A[1], B_[1], t)]); } sheet('aGrate', P, P.map(r => r.map(() => c('#6d7579'))), p => [p[0] + p[2], (p[1] + p[0] * (ox ? 1 : 0) + p[2] * (oz ? 1 : 0))], { flip: true }); };
  net(-a + 3, -b, a, -b, 0, -1.3); net(a, -b, a, b, 1.3, 0); net(-a + 3, b, a, b, 0, 1.3); col({ x: d.x + 1.5, z: d.z - b - 0.65, w: d.w - 3, d: 1.3, h: 0.1, y: Y - 0.2 }); col({ x: d.x + 1.5, z: d.z + b + 0.65, w: d.w - 3, d: 1.3, h: 0.1, y: Y - 0.2 }); col({ x: d.x + a + 0.65, z: d.z, w: 1.3, d: d.d, h: 0.1, y: Y - 0.2 });
  // edge lights
  for (let i = 0; i < 16; i++) { const t = i / 16 * 4, e = Math.floor(t), u = (t - e) * 2 - 1, [x, z] = [[u * a, -b], [a, u * b], [-u * a, b], [-a, -u * b]][e], p = f.at(x * 0.975, z * 0.975); cyl('aP', f, x * 0.975, Y, z * 0.975, 0.08, 0.06, c('#2b2f31'), 8); put('aGlow', SP, f.m(x * 0.975, Y + 0.08, z * 0.975, 0, 0, 0, 0.055, 0.055, 0.055), c(i % 2 ? '#6dffa0' : '#ffd070', 1)); blink(p[0], Y + 0.12, p[1], i % 2 ? [0.2, 1, 0.45] : [1, 0.75, 0.3], 0.4, 0, 0); }
  // steps on the hill side
  for (const z of d.steps || [-3.5, 3.5]) for (let i = 0; i < 3; i++) { const lo = gy(d.x - a - 0.6, d.z + z), h = lerp(lo, Y, (i + 1) / 4), x1 = -a - (2 - i) * 0.38, x0 = x1 - 0.38; box('aTread', f, x0, h - 0.08, z - 0.95, x1, h, z + 0.95); box('aP', f, x0 + 0.02, lo - 0.3, z - 0.9, x1, h - 0.08, z + 0.9, c('#3a3f42')); colBox(col, f, (x0 + x1) / 2, z, 0.38, 1.9, h - lo + 0.3, lo - 0.3); }
  // the helicopter: parked, blades still, nose to the hill
  if (W.vehicles && W.vehicles.buildHeli) {
    const h = W.vehicles.buildHeli(d.paint || '#b8301c'), hx = d.x + 0.9, hz = d.z; h.root.position.set(hx, Y + 0.62, hz); h.root.rotation.y = PI; h.rotor.rotation.y = 0.5; g.add(h.root); h.root.userData.fly = true; { const m = new T.Mesh(new T.SphereGeometry(0.3, 16, 12), new T.MeshStandardMaterial({ color: '#15181a', roughness: 0.25, metalness: 0.4, envMap: W.env })); m.position.set(6.12, d.nose || 1.12, 0); m.scale.set(0.75, 1, 1); h.body.add(m); } h.rotor.children.concat(h.tail.children).forEach(o => { if (o.material && o.material.transparent) o.visible = false; });
    anim.push(t => { h.beacon.visible = t % 1.6 < 0.12; h.rotor.rotation.y = 0.5 + Math.sin(t * 0.5) * 0.012; });
    const cb = (x0, x1, w2, y0, y1) => col({ x: hx - (x0 + x1) / 2, z: hz, w: x1 - x0, d: w2, h: y1 - y0, y: Y + 0.62 + y0 }); cb(-2.4, 5.4, 2.2, 0.2, 2.9); cb(5.4, 6.3, 1.2, 0.3, 1.7); cb(-9.3, -2.4, 0.5, 1.4, 2.2); cb(-9.6, -8.4, 0.3, 1.9, 4.3); for (const s of [-1, 1]) { col({ x: hx - 0.6, z: hz + s * 1.28, w: 4.7, d: 0.16, h: 0.14, y: Y }); col({ x: hx - 1.05, z: hz + s * 2.0, w: 1.7, d: 0.55, h: 0.5, y: Y + 1.2 }); }
  }
  // what stands around: fuel drums on a pallet, power cart, windsock, floodlights
  { const q = f.sub(-a + 1.2, -b + 1.2, 0); for (const [x, z, k] of [[0, 0, '#a8382a'], [0.62, 0.02, '#a8382a'], [0.05, 0.62, '#3a6a86'], [0.66, 0.64, '#a8382a']]) drum(q, x, Y + 0.12, z, col, k, { snow: true }); box('aW', q, -0.35, Y, -0.35, 1.0, Y + 0.12, 1.0, wcol('#8a6a48')); }
  crate(f, -a + 1.3, Y, b - 1.3, 12, 1.3, 1.0, 1.0, col, '#7d8a5c', { text: 'VB-04', snow: true }); crate(f, -a + 2.7, Y, b - 1.0, -6, 0.9, 0.7, 0.8, col, '#a98256', { snow: true });
  { const q = f.sub(-a + 3.6, -b + 1.0, 8); box('aP', q, -0.8, Y + 0.3, -0.4, 0.8, Y + 1.0, 0.4, c('#c2912a', 0.68)); box('aP', q, -0.75, Y + 1.0, -0.35, 0.2, Y + 1.12, 0.35, c('#2f3537')); for (const x of [-0.55, 0.55]) for (const s of [-1, 1]) { const t = new T.TorusGeometry(0.17, 0.07, 6, 14); put('aF', t, q.m(x, Y + 0.24, s * 0.42), c('#1b1b1b')); } snowPad(q, -0.8, -0.4, 0.8, 0.4, Y + 1.12, 0.12); colBox(col, q, 0, 0, 1.7, 0.95, 1.15, Y); }
  windsock(f.at(a - 0.6, -b + 0.6), Y, g, anim, col); for (const z of [-b + 0.5, b - 0.5]) flood(f.at(-a + 0.4, z), Y, f.at(0, 0), col, 4.2);
  return true;
};
function windsock(p, y, g, anim, col) {
  rod('aP', [p[0], y, p[1]], [p[0], y + 4.6, p[1]], 0.045, c('#d8d2c2'), 7); col({ x: p[0], z: p[1], w: 0.12, d: 0.12, h: 4.6, y });
  const s = dyn(g, add => { for (let i = 0; i < 6; i++) { const r0 = 0.26 - i * 0.03, q = new T.CylinderGeometry(r0 - 0.03, r0, 0.42, 10, 1, true); q.rotateZ(-PI / 2); add(q, new T.Matrix4().setPosition(0.25 + i * 0.42, -i * i * 0.012, 0), c(i % 2 ? '#e8e2d2' : '#c8401f', 0.8)); } }); s.children.forEach(o => { o.material = o.material.clone(); o.material.side = T.DoubleSide; });
  s.position.set(p[0], y + 4.45, p[1]); anim.push(t => { s.rotation.y = -0.45 + 0.16 * Math.sin(t * 0.7) + 0.05 * Math.sin(t * 2.3); s.rotation.z = -0.14 + 0.07 * Math.sin(t * 1.7); });
}
// a floodlight on a mast looking at a point
function flood(p, y, to, col, h = 4) {
  const f = frame(p[0], p[1], Math.atan2(-(to[0] - p[0]), to[1] - p[1]) / D2R); rod('aP', [p[0], y - 0.3, p[1]], [p[0], y + h, p[1]], 0.055, c('#4a5154'), 7); col({ x: p[0], z: p[1], w: 0.14, d: 0.14, h, y }); box('aP', f, -0.55, y + h - 0.05, -0.05, 0.55, y + h + 0.03, 0.05, c('#4a5154'));
  for (const s of [-0.36, 0.36]) { put('aP', BX, f.m(s, y + h + 0.22, 0.06, 0, 0.45, 0, 0.5, 0.36, 0.16), c('#33393b')); put('aGlow', BX, f.m(s, y + h + 0.183, 0.14, 0, 0.45, 0, 0.44, 0.3, 0.02), c('#fff3d6', 1)); const q = f.at(s, 0.3); blink(q[0], y + h + 0.17, q[1], [1, 0.9, 0.68], 1.1, 0, 0); } snowPad(f, -0.6, -0.12, 0.6, 0.12, y + h + 0.38, 0.1, 0.02);
  const q = f.at(0, 2.2); lamp(q[0], y + 2.4, q[1], [1.0, 0.88, 0.64], 9, 1.8);
}

/* ---------- the radio terrace: lattice mast, turning dish, look-out bunker, flag ---------- */
K.mast = (d, g, anim, col) => {   // { x, z, h }
  const y0 = gy0(d.x, d.z), H = d.h, r = t => lerp(0.85, 0.26, t), n = 14, cR = c('#b5301f', 0.72), cW = c('#e2ddcf', 0.72), cor = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  box('aConc', frame(d.x, d.z, 0), -1.25, y0 - 0.5, -1.25, 1.25, y0 + 0.3, 1.25); snowPad(frame(d.x, d.z, 0), -1.2, -1.2, 1.2, 1.2, y0 + 0.3, 0.1, 0.04); col({ x: d.x, z: d.z, w: 2.5, d: 2.5, h: 0.4, y: y0 });
  const P = (k, t) => [d.x + cor[k][0] * r(t), y0 + 0.3 + H * t, d.z + cor[k][1] * r(t)];
  for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, k = Math.floor(i / 2) % 2 ? cW : cR; for (let q = 0; q < 4; q++) { rod('aP', P(q, a), P(q, b), 0.05, k, 6); rod('aP', P(q, b), P((q + 1) % 4, b), 0.028, k, 5); rod('aP', i % 2 ? P(q, a) : P((q + 1) % 4, a), i % 2 ? P((q + 1) % 4, b) : P(q, b), 0.024, k, 5); } }
  // the ladder leans with the face it is clamped to
  { const k = c('#8a8f92'), L = (x, y) => [d.x + x, y0 + 0.3 + y, d.z + r(y / H) + 0.09], T_ = H - 0.6; for (const x of [-0.19, 0.19]) rod('aP', L(x, 0), L(x, T_), 0.022, k, 5); for (let y = 0.35; y < T_; y += 0.4) rod('aP', L(-0.19, y), L(0.19, y), 0.014, k, 4); for (let i = 1; i < n; i++) { const y = H * i / n; for (const x of [-0.19, 0.19]) { const A = L(x, y); rod('aP', [A[0], A[1], A[2] - 0.1], A, 0.016, k, 4); } } }
  col({ x: d.x, z: d.z, w: 1.8, d: 1.8, h: 3, y: y0 }); col({ x: d.x, z: d.z, w: 1.5, d: 1.5, h: 5, y: y0 + 3 }); col({ x: d.x, z: d.z, w: 0.9, d: 0.9, h: H - 7, y: y0 + 8 });
  // drum aerials on arms clamped to a leg, whip aerials on cross bars at the ring joints
  for (const [i, k, s] of [[7, 0, 0.55], [9, 1, 0.7], [10, 3, 0.5]]) {
    const t = i / n, y = y0 + 0.3 + H * t, sx = cor[k][0] * Math.SQRT1_2, sz = cor[k][1] * Math.SQRT1_2, R = r(t) * Math.SQRT2, at = (o, h = 0) => [d.x + sx * (R + o), y + h, d.z + sz * (R + o)], a = Math.atan2(sz, sx), q = new T.SphereGeometry(s, 16, 6, 0, 6.2832, 0, 0.9);
    rod('aP', at(-0.04), at(0.42), 0.045, c('#4a5154'), 7); rod('aP', at(-0.04, -0.34), at(0.36, -0.02), 0.025, c('#4a5154'), 6); rod('aP', at(0.36, -0.14), at(0.36, 0.14), 0.09, c('#4a5154'), 10); q.rotateX(PI / 2); const p = at(0.42 + s * 1.0), m = M(p[0], y, p[2], PI / 2 - a + PI); put('aP', q, m, c('#dedacd', 0.7)); put('aP', flipped(q.clone()), m, c('#b9b6aa', 0.62)); const e = at(0.42 + s * 0.62); rod('aP', at(0.4), e, 0.03, c('#dedacd', 0.7), 7);
  }
  for (const i of [11, 12, 13]) for (const s of [0, PI / 2]) { const y = y0 + 0.3 + H * i / n, L = 1.3; rod('aP', [d.x - Math.cos(s) * L, y, d.z - Math.sin(s) * L], [d.x + Math.cos(s) * L, y, d.z + Math.sin(s) * L], 0.022, cW, 5); for (const e of [-1, 1]) rod('aP', [d.x + e * Math.cos(s) * L, y - 0.45, d.z + e * Math.sin(s) * L], [d.x + e * Math.cos(s) * L, y + 0.45, d.z + e * Math.sin(s) * L], 0.018, cW, 5); }
  box('aP', frame(d.x, d.z, 0), -0.3, y0 + H + 0.24, -0.3, 0.3, y0 + H + 0.32, 0.3, cW); rod('aP', [d.x, y0 + H + 0.2, d.z], [d.x, y0 + H + 3.2, d.z], 0.04, cW, 6, 0.012);
  blink(d.x, y0 + H + 3.3, d.z, [1, 0.1, 0.05], 2.6, 2.0, 0); for (const s of [-1, 1]) blink(d.x + s * 0.5, y0 + H * 0.55, d.z + s * 0.5, [1, 0.1, 0.05], 1.5, 2.0, 0.5);
  for (const [gx, gz] of d.guys || []) { const y = gy0(gx, gz); box('aConcD', frame(gx, gz, 20), -0.35, y - 0.4, -0.35, 0.35, y + 0.28, 0.35); col({ x: gx, z: gz, w: 0.7, d: 0.7, h: 0.3, y }); const kk = cor.map((q, i) => [q[0] * (gx - d.x) + q[1] * (gz - d.z), i]).sort((p, q) => q[0] - p[0])[0][1]; cyl('aM', frame(gx, gz, 0), 0, y + 0.26, 0, 0.05, 0.1, c('#6d7276'), 8); for (const i of [8, 13]) rod('aM', [gx, y + 0.3, gz], P(kk, i / n), 0.014, c('#8a8f92'), 5); }
  return true;
};
K.bigdish = (d, g, anim, col) => {   // a dish on a concrete drum that slowly searches the sky
  const f = frame(d.x, d.z, 0), y = gy0(d.x, d.z), R = d.r || 2.7; cyl('aConc', f, 0, y - 0.5, 0, 1.35, 2.0, null, 18); cyl('aP', f, 0, y + 1.5, 0, 1.45, 0.14, c('#c2912a', 0.7), 18); colBox(col, f, 0, 0, 2.3, 2.3, 1.7, y); colBox(col, f.sub(0, 0, 45), 0, 0, 2.3, 2.3, 1.7, y);
  { const q = f.sub(0, 1.3, 0); box('aP', q, -0.4, y, -0.05, 0.4, y + 1.35, 0.12, c('#4d6b62')); plate(q.sub(0, 0.12, 0), 'HOCHSPANNUNG', 0, y + 1.0, 0.62, 0.16, '#d9b02c', '#1c1c1c'); }
  for (let i = 0; i < 5; i++) { const a = i * 1.3 + 0.4; bank(d.x + Math.cos(a) * 1.5, d.z + Math.sin(a) * 1.5, 0.9, 0.55, 0.45, null, -a + PI / 2); }
  const o = dyn(g, add => {
    const W_ = c('#e6e2d6', 0.6), S_ = c('#5b666a'), tilt = new T.Matrix4().makeRotationX(-0.72).setPosition(0, 1.75, 0.35), A = (ge, m, k) => add(ge, tilt.clone().multiply(m), k);
    const pts = []; for (let i = 0; i <= 10; i++) { const r = R * i / 10; pts.push(new T.Vector2(r, r * r / (4 * R * 0.42))); } const pr = pts.concat(pts.slice().reverse().map(p => new T.Vector2(Math.max(0, p.x - 0.0), p.y - 0.09))); const bowl = new T.LatheGeometry(pr.reverse(), 28); bowl.rotateX(PI / 2); A(bowl, new T.Matrix4(), W_);
    const rim = new T.TorusGeometry(R, 0.05, 6, 32); A(rim, new T.Matrix4().setPosition(0, 0, R / (4 * 0.42)), S_); for (let i = 0; i < 10; i++) { const a = i * PI / 5; A(CY, mR([Math.cos(a) * 0.4, Math.sin(a) * 0.4, -0.35], [Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86, R * 0.36], 0.035), S_); }
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; A(CY, mR([Math.cos(a) * R * 0.8, Math.sin(a) * R * 0.8, R * 0.38], [0, 0, R * 1.02], 0.028), S_); } A(CY, mR([0, 0, R * 0.92], [0, 0, R * 1.12], 0.16), c('#b5301f', 0.72)); A(CY, mR([0, 0, -0.7], [0, 0, 0.05], 0.5), S_);
    add(BX, mB(-0.75, 0, -0.5, 0.75, 0.3, 0.6), S_); for (const s of [-1, 1]) add(BX, mB(s * 0.75 - 0.09, 0, -0.35, s * 0.75 + 0.09, 1.95, 0.5), c('#c2912a', 0.7)); add(CY, mR([-0.85, 1.75, 0.2], [0.85, 1.75, 0.2], 0.14), S_); add(BX, mB(-0.35, 0.3, -1.1, 0.35, 0.95, -0.45), c('#4a5558'));
  });
  o.position.set(d.x, y + 1.64, d.z); anim.push(t => { o.rotation.y = 2.4 + 1.1 * Math.sin(t * 0.09) + 0.25 * Math.sin(t * 0.23); });
  return true;
};
// concrete look-out over the helipad and the hall: a room with a wide slot, roof you can climb
K.lookout = (d, g, anim, col) => {
  const f = frame(d.x, d.z, 0), Y = d.y != null ? d.y : gy0(d.x, d.z) + 0.02, w = d.w || 6.4, dp = d.d || 4.6, H = 2.6;
  K.bldg({ x: d.x, z: d.z, w, d: dp, h: H, y0: Y, th: 0.45, wall: 'aConc', snow: true, parapet: 0, base: false, floor: 'aConcD', roofMat: 'aConcD', ov: 0.35, open: { s: [[0, w - 1.6, 1.05, 1.75, 'slit']], e: [[0.4, 2.2, 1.05, 1.75, 'slit']], w: [[-0.3, 1.4, 0, 2.2, 'door']], n: [[1.2, 1.4, 1.05, 1.75, 'slit']] }, lamps: [['w', 1.0, 2.3]] }, g, anim, col);
  for (const [x, z, a, b] of [[0, dp / 2 - 0.22, w - 1.6, 0.4], [1.2, 0.22 - dp / 2, 1.4, 0.4], [w / 2 - 0.22, 0.4, 0.4, 2.2]]) colBox(col, f, x, z, a, b, 0.7, Y + 1.05, true);   // you can shoot through the slots but not squeeze through
  colBox(col, f, 0, 0, w, dp, 0.6, Y - 0.6); box('aConc', f, -w / 2, Y - 1.4, -dp / 2, w / 2, Y + 0.01, dp / 2, null, { skip: 'y' });
  plate(X.faceFrame(f, w, dp, 'w', 0), 'POSTEN 3', -0.3, Y + 2.38, 1.1, 0.24); plate(X.faceFrame(f, w, dp, 's', 0), 'VB-04', 0, Y + 2.2, 1.4, 0.5, '#9a9da0', '#8e2a20', { line: false, back: false });
  ceilLamp(f, 0, Y + H, 0, 1.2, false, TUNG, 7, 2.2); contactRoom(f, -w / 2 + 0.45, -dp / 2 + 0.45, w / 2 - 0.45, dp / 2 - 0.45, Y + 0.02); spot('snow', f, -2.1, Y + 0.02, -0.3, 1.3); spot('wet', f, -1.2, Y + 0.02, -0.4, 1.4);
  for (const [sd, x, wd, h] of [['s', -2.4, 1.2, 0.95], ['s', 1.2, 1.6, 0.95], ['w', 1.6, 0.8, 1.6]]) runs(X.faceFrame(f, w, dp, sd, 0), x, sd === 's' ? Y + 1.03 : Y + 2.3, wd, h);
  { const q = f.sub(-0.8, dp / 2 - 0.85, 0); box('aW', q, -1.4, Y + 0.88, -0.25, 1.4, Y + 0.94, 0.38, wcol('#8a6a48')); for (const s of [-1.3, 1.3]) box('aW', q, s - 0.05, Y, -0.2, s + 0.05, Y + 0.88, 0.3, wcol('#7a5c3e')); colBox(col, q, 0, 0.05, 2.8, 0.65, 0.94, Y); box('aP', q, -1.1, Y + 0.94, -0.12, -0.55, Y + 1.24, 0.2, c('#4d6b4a')); rod('aM', [q.at(-0.65, 0)[0], Y + 1.2, q.at(-0.65, 0)[1]], [q.at(-0.65, 0)[0] - 0.1, Y + 2.1, q.at(-0.65, 0)[1]], 0.01, c('#999'), 4); face('aPost', slot('post', 'map', POST.map), 0.9, 0.55, q.m(0.35, Y + 0.945, 0.05, 0.1, -PI / 2)); put('aM', CY, q.m(1.0, Y + 0.982, 0.08, 0.4, 0, PI / 2, 0.045, 0.3, 0.045), c('#2b2f31')); }
  crate(f, 1.9, Y, -1.45, 5, 1.0, 0.75, 0.7, col, '#7d8a5c', { text: 'MUNITION' }); chair(f, -0.6, Y, 0.72, 0, col); { const q = f.at(0.9, 0.9); cyl('aF', f, 0.9, Y, 0.9, 0.12, 0.02, c('#333'), 8); }
  crate(f, -w / 2 - 0.75, Y - 0.05, 1.55, 3, 1.0, 0.9, 0.9, col, '#a98256', { snow: true });
  return true;
};
K.flag = (d, g, anim, col) => {   // { x, z, h }
  const y = gy0(d.x, d.z), H = d.h || 9, f = frame(d.x, d.z, 0); cyl('aConcD', f, 0, y - 0.4, 0, 0.5, 0.65, null, 10); rod('aP', [d.x, y, d.z], [d.x, y + H, d.z], 0.07, c('#d8d8d2'), 8, 0.04); put('aM', SP, M(d.x, y + H + 0.08, d.z).scale(new V3(0.11, 0.11, 0.11)), c('#c9a24a')); col({ x: d.x, z: d.z, w: 0.3, d: 0.3, h: H, y });
  const tx = ctex('vbflag', 512, 320, (x, w, h) => { x.fillStyle = '#15191c'; x.fillRect(0, 0, w, h); x.fillStyle = '#8e2417'; x.fillRect(0, h * 0.72, w, h * 0.28); x.fillStyle = '#c9a24a'; x.fillRect(0, h * 0.69, w, 10); x.textAlign = 'center'; x.font = `700 92px ${FONT}`; x.fillText('VIER BRÜDER', w / 2, 104); for (let i = 0; i < 4; i++) { const cx = 124 + i * 88; x.beginPath(); x.moveTo(cx - 30, 134); x.lineTo(cx, 160); x.lineTo(cx + 30, 134); x.lineTo(cx + 30, 160); x.lineTo(cx, 188); x.lineTo(cx - 30, 160); x.fill(); } x.fillStyle = '#e8dfc8'; x.font = `600 44px ${FONT}`; x.fillText('GIPFELSTATION 3842 M', w / 2, 288); });
  const ge = new T.PlaneGeometry(3.6, 2.2, 14, 5), p = ge.attributes.position, b0 = p.array.slice(); const fl = new T.Mesh(ge, new T.MeshStandardMaterial({ map: tx, side: T.DoubleSide, roughness: 0.9, color: c('#ffffff', 0.8) })); fl.castShadow = true; fl.userData.fly = fl.userData.lit = true; fl.position.set(d.x, y + H - 1.25, d.z); fl.rotation.y = -0.4; g.add(fl);
  let nx = 0; anim.push(t => { if (t < nx) return; nx = t + 0.033; for (let i = 0; i < p.count; i++) { const u = b0[i * 3] / 3.6 + 0.5, v = b0[i * 3 + 1]; p.setXYZ(i, u * 3.5 + 0.06, v - u * u * 0.28 + Math.sin(u * 7 - t * 6) * 0.05 * u, Math.sin(u * 7.5 - t * 6.5 + v * 0.7) * 0.26 * u + Math.sin(u * 3 - t * 2.3) * 0.12 * u); } p.needsUpdate = true; ge.computeVertexNormals(); });
  return true;
};

/* ---------- vehicles ---------- */
K.snowcat = (d, g, anim, col) => {   // tracked, nose along local +x
  const f = frame(d.x, d.z, d.a || 0), y = d.y != null ? d.y : low(f, 2.0, 1.3) - 0.02, R = c(d.color || '#c2541c', 0.78), DK = c('#272b2d'), GY = c('#6a7174'), CR = c('#e0dac9', 0.72);
  for (const s of [-1, 1]) {   // tracks with cleats and wheels
    const z = s * 1.12, L = 1.85, r = 0.42; const path = []; for (let i = 0; i <= 8; i++) { const a = -PI / 2 + PI * i / 8; path.push([L + Math.cos(a) * r, r + Math.sin(a) * r]); } for (let i = 0; i <= 8; i++) { const a = PI / 2 + PI * i / 8; path.push([-L + Math.cos(a) * r, r + Math.sin(a) * r]); }
    const seg = []; for (let i = 0; i < path.length; i++) { const a = path[i], b = path[(i + 1) % path.length], q = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.17)); for (let j = 0; j < q; j++) seg.push([lerp(a[0], b[0], (j + 0.5) / q), lerp(a[1], b[1], (j + 0.5) / q), Math.atan2(b[1] - a[1], b[0] - a[0])]); }
    seg.forEach(([x, yy, a], i) => { put('aF', BX, f.m(x, y + yy, z, 0, 0, a, 0.175, 0.04, 0.92), DK); if (i % 2 === 0) put('aP', BX, f.m(x, y + yy, z, 0, 0, a, 0.045, 0.12, 0.96), GY); });
    for (let i = 0; i < 5; i++) { const q = new T.CylinderGeometry(0.3, 0.3, 0.5, 14); q.rotateX(PI / 2); put('aP', q, f.m(-1.6 + i * 0.8, y + 0.4, z), c('#8a3a18', 0.7)); const h = new T.CylinderGeometry(0.1, 0.1, 0.54, 8); h.rotateX(PI / 2); put('aP', h, f.m(-1.6 + i * 0.8, y + 0.4, z), GY); const A = f.at(-1.45 + i * 0.8, s * 0.55), B_ = f.at(-1.6 + i * 0.8, s * 0.95); beam('aP', [A[0], y + 0.52, A[1]], [B_[0], y + 0.4, B_[1]], 0.12, 0.1, GY); }
    box('aP', f, -2.1, y + 0.92, z - 0.5, 2.0, y + 0.98, z + 0.5, DK); snowPad(f, -2.05, z - 0.45, -0.4, z + 0.45, y + 0.98, 0.1, 0.02);
  }
  box('aP', f, -2.2, y + 0.45, -0.62, 2.15, y + 1.0, 0.62, DK); box('aP', f, 1.0, y + 0.98, -0.9, 2.25, y + 1.42, 0.9, R); for (const s of [-1, 1]) { put('aGlow', BX, f.m(2.26, y + 1.25, s * 0.66, 0, 0, 0, 0.02, 0.16, 0.26), c('#fff0c8', 1)); const p = f.at(2.4, s * 0.66); blink(p[0], y + 1.25, p[1], [1, 0.9, 0.65], 0.8, 0, 0); }
  for (let i = 0; i < 6; i++) box('aF', f, 2.25, y + 1.05 + i * 0.05, -0.42, 2.262, y + 1.075 + i * 0.05, 0.42, DK);
  // cab with raked glass
  box('aP', f, -0.55, y + 0.98, -0.95, 1.05, y + 1.5, 0.95, R); box('aP', f, -0.6, y + 2.35, -0.98, 0.85, y + 2.5, 0.98, CR); for (const s of [-1, 1]) { const A = (x, yy) => { const p = f.at(x, s * 0.9); return [p[0], y + yy, p[1]]; }; rod('aP', A(1.0, 1.5), A(0.72, 2.38), 0.045, R, 6); rod('aP', A(0.2, 1.5), A(0.2, 2.38), 0.04, R, 6); rod('aP', A(-0.52, 1.5), A(-0.52, 2.38), 0.05, R, 6); put('aGlass', new T.PlaneGeometry(1.3, 0.86), f.m(0.2, y + 1.93, s * 0.9)); }
  put('aGlass', new T.PlaneGeometry(1.75, 0.92), f.m(0.87, y + 1.93, 0, PI / 2, 0, 0)); put('aGlass', new T.PlaneGeometry(1.75, 0.86), f.m(-0.53, y + 1.93, 0, PI / 2)); for (const s of [-0.42, 0.42]) { box('aF', f, -0.3, y + 1.45, s - 0.25, 0.2, y + 1.6, s + 0.25, DK); box('aF', f, -0.38, y + 1.5, s - 0.23, -0.26, y + 2.1, s + 0.23, DK); }
  snowPad(f, -0.6, -0.98, 0.85, 0.98, y + 2.5, 0.13, 0.03); for (const s of [-0.6, -0.2, 0.2, 0.6]) { put('aP', BX, f.m(0.8, y + 2.6, s, 0, 0, 0, 0.12, 0.16, 0.2), DK); put('aGlow', BX, f.m(0.865, y + 2.6, s, 0, 0, 0, 0.01, 0.12, 0.16), c('#fff0c8', 1)); } cyl('aGlow', f, -0.35, y + 2.5, 0.7, 0.07, 0.16, c('#ffa02e', 1), 10); { const p = f.at(-0.35, 0.7); blink(p[0], y + 2.62, p[1], [1, 0.6, 0.12], 1.3, 1.1, 0.2); }
  plate(f.sub(0.25, 0.95, 0), 'VB-04', 0, y + 1.22, 0.8, 0.26, '#c2541c', '#f2ead8', { line: false, back: false }); plate(f.sub(0.25, -0.95, 180), 'VB-04', 0, y + 1.22, 0.8, 0.26, '#c2541c', '#f2ead8', { line: false, back: false });
  // load bed with rails and a covered load, blade at the front
  box('aW', f, -2.25, y + 1.0, -0.98, -0.65, y + 1.08, 0.98, wcol('#8a6a48')); for (const s of [-1, 1]) { box('aP', f, -2.25, y + 1.42, s * 0.96 - 0.03, -0.65, y + 1.48, s * 0.96 + 0.03, GY); for (const x of [-2.2, -1.45, -0.7]) box('aP', f, x - 0.03, y + 1.05, s * 0.96 - 0.03, x + 0.03, y + 1.45, s * 0.96 + 0.03, GY); } box('aF', f, -2.1, y + 1.08, -0.7, -0.95, y + 1.6, 0.6, c('#59603f')); snowPad(f, -2.1, -0.7, -0.95, 0.6, y + 1.6, 0.12, 0.02);
  { const bl = f.sub(2.95, 0, 0), n = 7; for (let i = 0; i < n; i++) { const a = -0.55 + 1.1 * i / (n - 1); put('aP', BX, bl.m(-Math.cos(a) * 0.5 + 0.42, y + 0.45 + Math.sin(a) * 0.5, 0, 0, 0, -a, 0.05, 0.19, 2.95), c('#c2912a', 0.7)); } for (const s of [-1, 1]) { const A = f.at(2.0, s * 0.5), B_ = f.at(2.85, s * 0.8); rod('aP', [A[0], y + 0.6, A[1]], [B_[0], y + 0.5, B_[1]], 0.07, GY, 7); } colBox(col, bl, 0.0, 0, 0.35, 2.95, 1.05, y); bank(f.at(3.35, 0)[0], f.at(3.35, 0)[1], 0.6, 1.6, 0.5, null, -(d.a || 0) * D2R); }
  colBox(col, f, 0, 0, 4.5, 3.2, 1.0, y); colBox(col, f, 0.85, 0, 2.9, 1.9, 0.45, y + 1.0); colBox(col, f, 0.15, 0, 1.55, 1.96, 1.5, y + 1.0); colBox(col, f, -1.45, 0, 1.6, 1.98, 0.6, y + 1.0);
  return true;
};
K.sled = (d, g, anim, col) => {   // snowmobile, nose along local +x
  const f = frame(d.x, d.z, d.a || 0), y = low(f, 1.4, 0.5) + 0.01, R = c(d.color || '#2f6f9a', 0.8), DK = c('#1e2224'), hood = new T.SphereGeometry(1, 14, 8, 0, 6.2832, 0, PI / 2);
  box('aF', f, -1.25, y + 0.08, -0.22, 0.35, y + 0.4, 0.22, DK); for (let i = 0; i < 14; i++) box('aF', f, -1.27 + i * 0.12, y + 0.03, -0.23, -1.23 + i * 0.12, y + 0.1, 0.23, c('#333'));
  put('aP', hood, f.m(0.62, y + 0.38, 0, 0, 0, -0.06, 0.8, 0.46, 0.42), R); box('aP', f, -1.35, y + 0.4, -0.3, 0.5, y + 0.5, 0.3, R); box('aF', f, -1.2, y + 0.5, -0.17, 0.02, y + 0.74, 0.17, DK); box('aP', f, -1.42, y + 0.5, -0.24, -1.18, y + 0.8, 0.24, R); put('aGlow', BX, f.m(-1.43, y + 0.66, 0, 0, 0, 0, 0.02, 0.06, 0.3), c('#ff3a22', 0.9)); put('aGlow', BX, f.m(1.17, y + 0.62, 0, 0, 0, -0.5, 0.06, 0.1, 0.28), c('#fff0c8', 1));
  put('aGlass', new T.PlaneGeometry(0.62, 0.42), f.m(0.42, y + 0.98, 0, PI / 2, 0.0, 0)); { const A = f.at(0.12, -0.36), B_ = f.at(0.12, 0.36), C_ = f.at(0.4, 0); rod('aF', [A[0], y + 1.0, A[1]], [B_[0], y + 1.0, B_[1]], 0.02, DK, 6); rod('aF', [C_[0], y + 0.7, C_[1]], [f.at(0.12, 0)[0], y + 1.0, f.at(0.12, 0)[1]], 0.025, DK, 6); }
  for (const s of [-1, 1]) { const z = s * 0.46; put('aP', BX, f.m(0.85, y + 0.05, z, 0, 0, 0, 1.15, 0.03, 0.14), c('#e0dac9', 0.72)); put('aP', BX, f.m(1.5, y + 0.12, z, 0, 0, 0.5, 0.25, 0.03, 0.14), c('#e0dac9', 0.72)); const A = f.at(0.8, z), B_ = f.at(0.65, s * 0.25); rod('aM', [A[0], y + 0.06, A[1]], [B_[0], y + 0.45, B_[1]], 0.025, c('#999'), 5); }
  snowPad(f, -1.35, -0.2, -0.3, 0.2, y + 0.74, 0.06, 0.0); colBox(col, f, -0.05, 0, 2.6, 0.75, 0.75, y); return true;
};

/* ---------- plants and stones ---------- */
Object.assign(MATS, { aSpruce: () => { const t = new T.TextureLoader().load('maps/tex/spruce.png'); t.anisotropy = 4; return new T.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.95, alphaTest: 0.42, side: T.DoubleSide }); } });
// spruce with drooping boughs full of snow: { x, z, h }
function spruce(x, z, h, col, o = {}) {
  const y = gy(x, z) - 0.1, P = [], N = [], U = [], C = [], I = [], lean = [rr(-0.02, 0.02), rr(-0.02, 0.02)], W_ = h * 0.62; let a0 = rnd() * 6.28;
  rod('aW', [x, y - 0.3, z], [x + lean[0] * h, y + h * 0.96, z + lean[1] * h], 0.028 * h, c('#5d4a3a', 0.6), 7, 0.012);
  const wh = Math.round(h * 3.1) + 4;
  for (let w = 0; w < wh; w++) {
    const t = Math.pow((w + 0.2) / wh, 0.92), yy = y + h * (0.11 + 0.87 * t), L = Math.max(0.22, W_ * 0.5 * Math.pow(1 - t, 0.85) * rr(0.86, 1.12)), nb = t > 0.8 ? 5 : 7, dr = lerp(0.72, -0.15, t);
    for (let b = 0; b < nb; b++) {
      const a = a0 + b / nb * 6.283 + rr(-0.16, 0.16), l = L * rr(0.84, 1.1), ca = Math.cos(a), sa = Math.sin(a), wd = l * 0.36 + 0.06, cx = x + lean[0] * (yy - y), cz = z + lean[1] * (yy - y), sh = lerp(0.62, 0.95, t) * rr(0.86, 1.08), base = P.length / 3;
      for (let i = 0; i <= 3; i++) { const u = i / 3, r = l * u * (1 - 0.06 * dr), dy = -dr * l * (u * 1.15 - 0.42 * u * u) + 0.06 * l * u * u * u; for (const s of [-1, 0, 1]) { const px = cx + ca * r - sa * s * wd, pz = cz + sa * r + ca * s * wd; P.push(px, yy + dy - (s ? wd * 0.6 : 0), pz); const nx = ca * 0.55 - sa * s * 0.5, nz = sa * 0.55 + ca * s * 0.5, ny = 0.75, q = Math.hypot(nx, ny, nz); N.push(nx / q, ny / q, nz / q); U.push(u * 0.985 + 0.01, 0.5 + s * 0.49); const k = sh * lerp(0.62, 1.05, u); C.push(k, k, k * 1.03); } }
      for (let i = 0; i < 3; i++) for (let s = 0; s < 2; s++) { const q = base + i * 3 + s; I.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); }
    }
    a0 += 0.55;
  }
  const ge = new T.BufferGeometry(); ge.setAttribute('position', new T.Float32BufferAttribute(P, 3)); ge.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); ge.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); ge.setIndex(I); ge.userData.col = C; putC('aSpruce', ge);
  bank(x, z, 0.75, 0.75, 0.3); col({ x, z, w: 0.36, d: 0.36, h, y }); return [x + lean[0] * h, y + h, z + lean[1] * h, W_ * 0.5];
}
K.trees = (d, g, anim, col) => { d.at.forEach(([x, z, h]) => spruce(x, z, h, col)); return true; };
// a rock with snow on its flat sides: { x, z, r, h, seed }
function boulder(x, z, rx, ry, rz, col, a = rnd() * 6.28) {
  const f = frame(x, z, a / D2R), y = low(f, rx * 0.62, rz * 0.62), ge = new T.IcosahedronGeometry(1, 7), p = ge.attributes.position, uv = ge.attributes.uv, C = [], Q = new V3(), ph = rnd() * 50, { noise } = TR;
  // how far the rock reaches in a direction: big lumps, then chipped faces, then grain
  const reach = q => { const k = 0.62 + 0.55 * noise(q.x * 1.3 + ph, q.z * 1.3 + q.y * 0.9), e = noise(q.x * 2.6 + ph, q.y * 2.6 + q.z * 2.1), h = noise(q.x * 6 + ph * 2, q.y * 6 - q.z * 5); return k + 0.26 * Math.abs(e * 2 - 1) + 0.07 * h; };
  const spot = (q, o = 0) => { const k = reach(q) + o, q2 = f.at(q.x * k * rx, q.z * k * rz); return [q2[0], y + 0.1 + Math.max(-0.45, q.y * k) * ry, q2[1]]; };
  for (let i = 0; i < p.count; i++) { Q.fromBufferAttribute(p, i).normalize(); p.setXYZ(i, ...spot(Q)); }
  ge.computeVertexNormals(); const n = ge.attributes.normal;
  for (let i = 0; i < p.count; i += 3) { const ny = (n.getY(i) + n.getY(i + 1) + n.getY(i + 2)) / 3, cy = (p.getY(i) - y) / ry, v = (0.5 + 0.2 * clamp(cy, 0, 1) + 0.28 * noise(p.getX(i) * 2.3, p.getZ(i) * 2.3 + p.getY(i) * 3)); for (let j = 0; j < 3; j++) { C.push(v, v * 0.985, v * 0.97); const ax = Math.abs(n.getX(i)) > Math.abs(n.getZ(i)); uv.setXY(i + j, ax ? p.getZ(i + j) : p.getX(i + j), p.getY(i + j) + (ny > 0.7 ? p.getZ(i + j) : 0)); } }
  ge.userData.col = C; putC('aRock', ge);
  // snow on its crown: rings of points just above the rock, the last ring under its surface
  { const RN = 6, m = 20, P = [], CC = []; for (let r = 0; r <= RN; r++) { const row = [], cr = []; for (let i = 0; i <= m; i++) { const t = i / m * 2 * PI, th = r / RN * (0.86 + 0.16 * Math.sin(t * 3 + ph) + 0.1 * Math.sin(t * 5 + ph * 2)); Q.set(Math.sin(th) * Math.cos(t), Math.cos(th), Math.sin(th) * Math.sin(t)); row.push(spot(Q, r === RN ? -0.05 : 0.13 * Math.sqrt(1 - Math.pow(r / RN, 3)) + 0.03)); cr.push(WH); } P.push(row); CC.push(cr); } sheet('aSnow', P, CC, q => [q[0], q[2]], { flip: false }); }
  colBox(col, f, 0, 0, rx * 1.55, rz * 1.55, ry * 0.95 + 0.3, y - 0.3); colBox(col, f.sub(0, 0, 45), 0, 0, Math.min(rx, rz) * 1.55, Math.min(rx, rz) * 1.55, ry * 0.95 + 0.3, y - 0.3); for (let i = 0; i < 4; i++) { const q = a + i * 1.6; bank(x + Math.cos(q) * rx * 0.85, z + Math.sin(q) * rz * 0.85, rx * 0.65, 0.5, 0.35, null, -q + PI / 2); }
}
K.boulders = (d, g, anim, col) => { d.at.forEach(([x, z, rx, ry, rz]) => boulder(x, z, rx, ry, rz, col)); return true; };

/* ---------- cover and clutter ---------- */
// wall of cut snow blocks, one row left out here and there: { x, z, a, w, h }
K.snowwall = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), h = d.h || 1.15, rows = Math.round(h / 0.3), bw = 0.62, n = Math.round(d.w / bw), cl = [new T.Color(1.0, 1.02, 1.06), new T.Color(0.90, 0.94, 1.0), new T.Color(1.05, 1.05, 1.07)];
  const tops = []; for (let i = 0; i < n; i++) tops.push(Math.max(1, rows - (i === 0 || i === n - 1 ? 1 + (rnd() < 0.5 ? 1 : 0) : rnd() < 0.2 ? 1 : 0)));
  for (let i = 0; i < n; i++) { const x = -d.w / 2 + (i + 0.5) * d.w / n, q = f.at(x, 0), y = Math.min(gy(...q), gy(...f.at(x, 0.3)), gy(...f.at(x, -0.3))) - 0.08; for (let r = 0; r < tops[i]; r++) { const o = r % 2 ? 0.12 : -0.08, gq = new T.BoxGeometry(d.w / n - 0.025, 0.285, 0.48 - r * 0.02), u = gq.attributes.uv, p = gq.attributes.position; for (let k = 0; k < u.count; k++) u.setXY(k, p.getX(k) + i, p.getY(k) + p.getZ(k) + r); put('aSnow', gq, f.m(x + o, y + 0.15 + r * 0.3, rr(-0.025, 0.025), rr(-0.035, 0.035)), cl[(i * 5 + r * 3) % 3]); } colBox(col, f, x, 0, d.w / n, 0.5, tops[i] * 0.3 + 0.1, y - 0.1); }
  for (const s of [-1, 1]) for (let i = 0; i < Math.ceil(d.w / 1.6); i++) { const q = f.at(-d.w / 2 + 0.6 + i * 1.6, s * 0.4); bank(q[0], q[1], 0.85, 0.35, 0.22 + rnd() * 0.15, null, -(d.a || 0) * D2R); }
  return true;
};
// shipping container: { x, z, a, color, open: 'both' | 'one' | '' }
K.crateBox = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), L = 3.0, hw = 1.2, y = d.y != null ? d.y : Math.max(low(f, L, hw) - 0.01, gy(d.x, d.z) - 0.1), H = 2.5, k = c(d.color || '#3f6b86', 0.86), kd = c(d.color || '#3f6b86', 0.6), t = 0.06;
  const wall = (z0, z1, x0 = -L, x1 = L) => box('aCorr', f, x0, y + 0.12, z0, x1, y + H - 0.1, z1, k);
  wall(-hw, -hw + t); wall(hw - t, hw); box('aP', f, -L, y, -hw, L, y + 0.13, hw, kd); box('aW', f, -L + 0.05, y + 0.13, -hw + t, L - 0.05, y + 0.15, hw - t, wcol('#8a6a48')); box('aCorr', f, -L, y + H - 0.1, -hw, L, y + H, hw, k);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { box('aP', f, a * L - a * 0.14, y, b * hw - b * 0.12, a * L + a * 0.02, y + H, b * hw + b * 0.02, kd); } for (const b of [-1, 1]) for (const yy of [0, H - 0.14]) box('aP', f, -L, y + yy, b * hw - b * 0.08, L, y + yy + 0.14, b * hw + b * 0.02, kd);
  for (const a of [-1, 1]) { const op = d.open === 'both' || (d.open === 'one' && a > 0); for (const b of [-1, 1]) { const q = op ? f.sub(a * L, b * hw, a > 0 ? (b > 0 ? -72 : 72) + 0 : (b > 0 ? -108 : 108)) : null; if (op) { const s = a * b > 0 ? 1 : -1; const qq = f.sub(a * L, b * (hw - 0.03), a > 0 ? b * 25 : 180 - b * 25); box('aCorr', qq, 0.02, y + 0.12, -0.03, 1.16, y + H - 0.12, 0.03, k); box('aM', qq, 0.85, y + 0.15, b * a * -0.05 - 0.02, 0.89, y + H - 0.2, b * a * -0.05 + 0.02, c('#9aa0a4')); colBox(col, qq, 0.6, 0, 1.16, 0.1, H - 0.2, y); } else if (b > 0) { box('aCorr', f, a * L - 0.03, y + 0.12, -hw + 0.1, a * L + 0.03, y + H - 0.12, hw - 0.1, k); for (const z of [-0.75, -0.25, 0.25, 0.75]) rod('aM', [f.at(a * (L + 0.06), z)[0], y + 0.2, f.at(a * (L + 0.06), z)[1]], [f.at(a * (L + 0.06), z)[0], y + H - 0.2, f.at(a * (L + 0.06), z)[1]], 0.018, c('#9aa0a4'), 5); colBox(col, f, a * L, 0, 0.1, 2 * hw, H, y); } } }
  for (const s of [-1, 1]) { colBox(col, f, 0, s * (hw - 0.04), 2 * L, 0.12, H, y); plate(f.sub(0, s * (hw + 0.02), s > 0 ? 0 : 180), d.text || 'VB-04 EISLABOR', 0.4, y + 1.85, 2.6, 0.42, d.color || '#3f6b86', '#ece6d6', { line: false, back: false }); const rf = f.sub(0, s * (hw + 0.005), s > 0 ? 0 : 180); for (const x of [-2.3, -0.9, 1.9]) runs(rf, x + rr(-0.3, 0.3), y + H - 0.14, 0.9 + rnd() * 0.5, 0.9 + rnd() * 1.1); }
  colBox(col, f, 0, 0, 2 * L, 2 * hw, 0.15, y); colBox(col, f, 0, 0, 2 * L, 2 * hw, 0.12, y + H - 0.12); snowPad(f, -L, -hw, L, hw, y + H, 0.26, 0.06); { const a = f.at(-L, hw + 0.05), b = f.at(L, hw + 0.05); icicles([a[0], y + H, a[1]], [b[0], y + H, b[1]], 16, 0.4); }
  if (d.open) { ceilLamp(f, 0, y + H - 0.12, 0, 1.0, true, COOL, 6, 2.4); if (d.open === 'one') { crate(f, -2.2, y + 0.15, 0.5, 4, 0.9, 0.8, 0.8, col, '#a98256'); rack(f, -2.6, y + 0.15, -0.65, -90, col, 1); } }
  for (const s of [-1, 1]) for (const x of [-2, 0.2, 2.1]) { const q = f.at(x, s * (hw + 0.01)); bank(q[0], q[1], 1.2, 0.7, 0.4 + rnd() * 0.25, null, -(d.a || 0) * D2R, s); }
  return true;
};
// fuel tank on saddles: { x, z, a }
K.fueltank = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), y = gy(d.x, d.z), k = c('#d8d3c4', 0.7); log('aP', f, 0, y + 1.25, 0, 0.85, 3.6, k, 22); for (const s of [-1, 1]) { put('aP', new T.SphereGeometry(0.85, 18, 8), f.m(s * 1.8, y + 1.25, 0, 0, 0, 0, 0.32, 1, 1), k); box('aConc', f, s * 1.15 - 0.2, y - 0.4, -0.75, s * 1.15 + 0.2, y + 0.85, 0.75); }
  log('aP', f, 0, y + 1.25, 0, 0.862, 0.5, c('#b5301f', 0.7), 22); plate(f.sub(0.0, 0.84, 0), 'DIESEL', 1.0, y + 1.3, 0.9, 0.3, '#d8d3c4', '#1c1c1c', { line: false, back: false }); plate(f.sub(0.0, -0.84, 180), 'DIESEL', 1.0, y + 1.3, 0.9, 0.3, '#d8d3c4', '#1c1c1c', { line: false, back: false }); cyl('aP', f, 0.6, y + 2.05, 0, 0.22, 0.2, c('#4a5154'), 12); pipeRun([[f.at(-1.9, 0)[0], y + 0.9, f.at(-1.9, 0)[1]], [f.at(-2.35, 0)[0], y + 0.9, f.at(-2.35, 0)[1]], [f.at(-2.35, 0)[0], gy(...f.at(-2.35, 0)) - 0.2, f.at(-2.35, 0)[1]]], 0.05, 'aP', c('#4a5154')); bank(...f.at(-2.4, 0), 0.35, 0.35, 0.16);
  { const n = 10, P = [], C = []; for (let r = 0; r <= 6; r++) { const a = lerp(-0.62, 0.62, r / 6), row = [], cr = []; for (let i = 0; i <= n; i++) { const x = lerp(-1.95, 1.95, i / n), e = r === 0 || r === 6 || i === 0 || i === n, R = i === 0 || i === n ? 0.69 : 0.85 + (e ? 0.0 : 0.14 + 0.05 * Math.sin(i * 1.7 + r)), q = f.at(x * (e ? 1 : 0.99), Math.sin(a) * R); row.push([q[0], y + 1.25 + Math.cos(a) * R, q[1]]); cr.push(WH); } P.push(row); C.push(cr); } sheet('aSnow', P, C, p => [p[0], p[2]], { flip: true }); }
  colBox(col, f, 0, 0, 4.1, 1.5, 2.05, y); for (const s of [-1, 1]) { const q = f.at(0, s * 0.8); bank(q[0], q[1], 2.0, 0.5, 0.45, null, -(d.a || 0) * D2R); } return true;
};
K.crates = (d, g, anim, col) => { d.at.forEach(([x, z, a, w, h, dp, k, t]) => { const f = frame(x, z, a), y = low(f, w / 2, dp / 2) - 0.02; crate(frame(x, z, 0), 0, y, 0, a, w, h, dp, col, ['#a98256', '#7d8a5c', '#8a6a48'][k || 0], { text: t, snow: d.snow !== false, onSnow: true }); for (const s of [-1, 1]) { const q = f.at(s * 0.1, s * (dp / 2 + 0.02)); bank(q[0], q[1], w * 0.5, 0.2, 0.09 + rnd() * 0.08, null, -a * D2R); } }); return true; };
K.drums = (d, g, anim, col) => { d.at.forEach(([x, z, k]) => { drum(F0, x, low(frame(x, z, 0), 0.25, 0.25) - 0.02, z, col, ['#a8382a', '#3a6a86', '#c2912a', '#59603f'][k || 0], { snow: true, onSnow: true }); bank(x + 0.08, z - 0.05, 0.36, 0.36, 0.14); }); return true; };
// weather station: louvred box, spinning cups, solar panel
K.weather = (d, g, anim, col) => {
  const f = frame(d.x, d.z, d.a || 0), y = gy(d.x, d.z), W_ = c('#e9e6dc', 0.72); for (const a of [-1, 1]) for (const b of [-1, 1]) rod('aP', [f.at(a * 0.42, b * 0.34)[0], y - 0.2, f.at(a * 0.42, b * 0.34)[1]], [f.at(a * 0.32, b * 0.26)[0], y + 1.15, f.at(a * 0.32, b * 0.26)[1]], 0.03, W_, 6);
  box('aP', f, -0.4, y + 1.12, -0.32, 0.4, y + 1.18, 0.32, W_); box('aP', f, -0.32, y + 1.18, -0.25, 0.32, y + 1.75, 0.25, c('#a9aba6')); for (let i = 0; i < 7; i++) { const yy = y + 1.22 + i * 0.08; for (const s of [-1, 1]) { put('aP', BX, f.m(0, yy, s * 0.29, 0, s * 0.6, 0, 0.76, 0.012, 0.09), W_); put('aP', BX, f.m(s * 0.37, yy, 0, 0, 0, -s * 0.6, 0.09, 0.012, 0.6), W_); } } box('aP', f, -0.46, y + 1.78, -0.38, 0.46, y + 1.84, 0.38, W_); snowPad(f, -0.45, -0.37, 0.45, 0.37, y + 1.84, 0.13, 0.01); colBox(col, f, 0, 0, 0.9, 0.75, 1.9, y);
  const p = f.at(1.3, 0); rod('aP', [p[0], y - 0.3, p[1]], [p[0], y + 3.6, p[1]], 0.035, W_, 6); col({ x: p[0], z: p[1], w: 0.1, d: 0.1, h: 3.6, y }); put('aP', BX, f.m(1.3, y + 1.7, 0.14, 0, -0.9, 0, 0.7, 0.03, 0.5), c('#1f3557', 0.8)); box('aP', f, 1.15, y + 1.0, 0.03, 1.45, y + 1.35, 0.2, c('#8a9196')); rod('aP', [f.at(0.8, 0)[0], y + 3.35, f.at(0.8, 0)[1]], [f.at(1.8, 0)[0], y + 3.35, f.at(1.8, 0)[1]], 0.02, W_, 5);
  const s = dyn(g, add => { for (let i = 0; i < 3; i++) { const a = i * 2.094; add(CY, mR([0, 0, 0], [Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24], 0.01), c('#222')); add(SP, new T.Matrix4().makeScale(0.065, 0.065, 0.065).setPosition(Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26), c('#2b2f31')); } }); const q = f.at(1.8, 0); s.position.set(q[0], y + 3.5, q[1]); anim.push(t => { s.rotation.y = -t * 9; }); return true;
};
K.signpost = (d, g, anim, col) => {
  const y = gy(d.x, d.z); box('aW', frame(d.x, d.z, 0), -0.07, y - 0.4, -0.07, 0.07, y + 3.4, 0.07, c('#7d6a55', 0.7)); snowPad(frame(d.x, d.z, 0), -0.07, -0.07, 0.07, 0.07, y + 3.4, 0.1, 0.03); col({ x: d.x, z: d.z, w: 0.16, d: 0.16, h: 3.4, y }); bank(d.x, d.z, 0.45, 0.4, 0.2);
  d.arms.forEach(([t, a, k = 0], i) => { for (const s of [0, 180]) { const f = frame(d.x, d.z, a + s), yy = y + 3.2 - i * 0.27, sg = s ? -1 : 1; plate(f.sub(sg * 0.62, 0.021, 0), (s ? '' : '') + t, 0, yy, 1.15, 0.22, ['#c9a878', '#a3281c', '#2f5a48'][k], k ? '#f0e8d4' : '#2a2018', { line: false, back: false }); } const f = frame(d.x, d.z, a); box('aW', f, 0.02, y + 3.09 - i * 0.27, -0.04, 1.22, y + 3.31 - i * 0.27, 0.04, c('#8a6a48', 0.7)); put('aW', new T.CylinderGeometry(0.11, 0.11, 0.078, 3), f.m(1.25, y + 3.2 - i * 0.27, 0, 0, PI / 2, 0).multiply(new T.Matrix4().makeRotationY(PI / 2)), c('#8a6a48', 0.7)); });
  return true;
};
// lamp poles with a string of bulbs from one to the next: { pts: [[x, z, height]], gap }; k = a pole stands here unless it is false
K.bulbs = (d, g, anim, col) => {
  const P = d.pts.map(([x, z, h, pole = true]) => { const y = pole ? gy(x, z) : 0; if (pole) { rod('aW', [x, y - 0.3, z], [x, y + h + 0.1, z], 0.055, c('#6b5a48', 0.7), 7); col({ x, z, w: 0.14, d: 0.14, h, y }); bank(x, z, 0.4, 0.4, 0.2); } return [x, y + h, z]; }), CL = d.colors || ['#ffcf8a'];
  for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(4, Math.round(L / 0.85)); let pr = a; for (let j = 1; j <= n; j++) { const t = j / n, q = [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - 4 * t * (1 - t) * L * 0.05, lerp(a[2], b[2], t)]; rod('aF', pr, q, 0.01, c('#1a1a1a'), 4); if (j < n) { const k = CL[j % CL.length]; put('aGlow', SP, M(q[0], q[1] - 0.07, q[2]).scale(new V3(0.045, 0.06, 0.045)), c(k, 1)); const w = c(k, 1); blink(q[0], q[1] - 0.07, q[2], [w.r, w.g, w.b], 0.5, 0, 0); } if (j === Math.round(n / 2)) lamp(q[0], q[1] - 0.2, q[2], WARM, 7, 1.3); pr = q; } }
  return true;
};
/* tracks pressed into the snow: ribbons that follow the ground. { pts: [[x, z]], w, kind: 'cat' | 'feet' | 'sled' } */
const TRK = { cat: (x, w, h) => { for (const c0 of [0.17, 0.83]) { const g = x.createLinearGradient((c0 - 0.17) * w, 0, (c0 + 0.17) * w, 0); g.addColorStop(0, 'rgba(70,88,128,0)'); g.addColorStop(0.15, 'rgba(88,108,150,.36)'); g.addColorStop(0.85, 'rgba(88,108,150,.36)'); g.addColorStop(1, 'rgba(70,88,128,0)'); x.fillStyle = g; x.fillRect((c0 - 0.17) * w, 0, 0.34 * w, h); for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(60,78,122,.42)'; x.fillRect((c0 - 0.14) * w, i * h / 8, 0.28 * w, h / 18); x.fillStyle = 'rgba(255,255,255,.4)'; x.fillRect((c0 - 0.14) * w, i * h / 8 + h / 18, 0.28 * w, h / 30); } } },
  feet: (x, w, h) => { for (let i = 0; i < 4; i++) { const cx = w * (i % 2 ? 0.66 : 0.34), cy = h * (i + 0.5) / 4; x.fillStyle = 'rgba(255,255,255,.4)'; x.beginPath(); x.ellipse(cx, cy + 5, w * 0.12, h * 0.085, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(52,70,112,.75)'; x.beginPath(); x.ellipse(cx, cy - h * 0.02, w * 0.085, h * 0.05, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(cx, cy + h * 0.05, w * 0.07, h * 0.026, 0, 0, 7); x.fill(); } },
  sled: (x, w, h) => { x.fillStyle = 'rgba(70,88,128,.45)'; x.fillRect(w * 0.34, 0, w * 0.32, h); for (let i = 0; i < 12; i++) { x.fillStyle = 'rgba(40,54,92,.45)'; x.fillRect(w * 0.35, i * h / 12, w * 0.3, h / 30); } x.fillStyle = 'rgba(52,70,112,.6)'; x.fillRect(w * 0.06, 0, w * 0.07, h); x.fillRect(w * 0.87, 0, w * 0.07, h); } };
for (const k in TRK) MATS['aTrk_' + k] = () => { const m = new T.MeshStandardMaterial({ map: ctex('trk_' + k, 128, 256, (x, w, h) => { x.clearRect(0, 0, w, h); TRK[k](x, w, h); }), transparent: true, depthWrite: false, roughness: 0.95, color: kc('#ffffff', 0.7), polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }); m.map.wrapT = T.RepeatWrapping; m.userData.noShadow = true; return m; };
K.tracks = d => {
  const cv = new T.CatmullRomCurve3(d.pts.map(([x, z]) => new V3(x, 0, z))), L = cv.getLength(), n = Math.round(L / 0.25), P = [], N = [], U = [], I = [], len = { cat: 1.3, feet: 1.5, sled: 1.2 }[d.kind]; const w = d.w || { cat: 3.0, feet: 0.62, sled: 1.05 }[d.kind], pt = cv.getSpacedPoints(n);
  for (let i = 0; i <= n; i++) { const a = pt[Math.max(0, i - 1)], b = pt[Math.min(n, i + 1)], dx = b.x - a.x, dz = b.z - a.z, q = Math.hypot(dx, dz) || 1; for (let j = 0; j <= 8; j++) { const o = (j / 8 - 0.5) * w, x = pt[i].x - dz / q * o, z = pt[i].z + dx / q * o; P.push(x, (roofed(x, z) ? gy0(x, z) : gy(x, z)) + 0.03, z); N.push(0, 1, 0); U.push(j / 8, i * L / n / len); } if (i < n) for (let j = 0; j < 8; j++) { const k = i * 9 + j; I.push(k, k + 9, k + 1, k + 1, k + 9, k + 10); } }
  const ge = new T.BufferGeometry(); ge.setAttribute('position', new T.Float32BufferAttribute(P, 3)); ge.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); ge.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); const fl = []; for (let i = 0; i < I.length; i += 3) { const [a, b, q] = [I[i], I[i + 1], I[i + 2]], cy = (P[b * 3 + 2] - P[a * 3 + 2]) * (P[q * 3] - P[a * 3]) - (P[b * 3] - P[a * 3]) * (P[q * 3 + 2] - P[a * 3 + 2]); fl.push(a, ...(cy > 0 ? [b, q] : [q, b])); } ge.setIndex(fl); put('aTrk_' + d.kind, ge, _id); for (const [i, k] of [[0, 1], [n, n - 1]]) if (d.kind !== 'feet') bank(pt[i].x, pt[i].z, 0.7, w * 0.62, 0.16, null, -Math.atan2(pt[k].z - pt[i].z, pt[k].x - pt[i].x)); return true;
};

/* ---------- the find in the ice, the climbers' camp, winter cheer ---------- */
K.mammoth = (d, g, anim, col) => {   // a cut face of clear ice with something very old inside: { x, z, a } faces local +z
  const f = frame(d.x, d.z, d.a), y = gy(...f.at(0, 1.2)) - 0.1, w = 4.2, h = 3.1;
  const tx = ctex('mammoth', 768, 560, (x, W_, H_) => {
    const gr = x.createLinearGradient(0, 0, 0, H_); gr.addColorStop(0, '#8fd0ea'); gr.addColorStop(0.55, '#3f8fbd'); gr.addColorStop(1, '#1d4f7d'); x.fillStyle = gr; x.fillRect(0, 0, W_, H_); const rg = x.createRadialGradient(W_ * 0.5, H_ * 0.5, 40, W_ * 0.5, H_ * 0.5, 400); rg.addColorStop(0, 'rgba(190,240,255,.55)'); rg.addColorStop(1, 'rgba(10,40,80,.35)'); x.fillStyle = rg; x.fillRect(0, 0, W_, H_);
    const body = () => { x.beginPath(); x.moveTo(150, 300); x.bezierCurveTo(150, 190, 250, 150, 330, 140); x.bezierCurveTo(380, 120, 420, 60, 480, 60); x.bezierCurveTo(545, 62, 572, 120, 566, 180); x.bezierCurveTo(588, 240, 584, 330, 610, 400); x.bezierCurveTo(622, 440, 652, 440, 654, 414); x.bezierCurveTo(664, 410, 672, 424, 664, 442); x.bezierCurveTo(640, 482, 588, 470, 570, 410); x.bezierCurveTo(552, 350, 540, 300, 510, 290); x.bezierCurveTo(505, 330, 492, 350, 482, 372); x.lineTo(486, 490); x.lineTo(424, 490); x.lineTo(418, 392); x.lineTo(400, 400); x.lineTo(404, 488); x.lineTo(348, 488); x.lineTo(338, 392); x.bezierCurveTo(300, 402, 280, 400, 262, 392); x.lineTo(268, 490); x.lineTo(206, 490); x.lineTo(196, 400); x.lineTo(188, 486); x.lineTo(136, 486); x.bezierCurveTo(140, 420, 134, 360, 150, 300); };
    const soft = (px, col) => {   // Safari can't blur what it draws: there it is painted small and stretched
      if ('filter' in x) { x.filter = `blur(${px}px)`; x.fillStyle = col; body(); x.fill(); return; }
      const big = x, c = document.createElement('canvas'), k = 0.45 / px; c.width = Math.ceil(W_ * k); c.height = Math.ceil(H_ * k); x = c.getContext('2d'); x.scale(c.width / W_, c.height / H_); x.fillStyle = col; body(); x.fill(); x = big; x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, W_, H_);
    };
    soft(9, 'rgba(20,30,46,.8)'); soft(3, 'rgba(44,34,34,.82)');
    x.save(); body(); x.clip(); x.filter = 'blur(1.5px)'; for (let i = 0; i < 420; i++) { const px = 130 + (i * 71.7) % 470, py = 70 + (i * 47.3) % 420; x.strokeStyle = i % 3 ? 'rgba(20,14,16,.35)' : 'rgba(130,98,78,.32)'; x.lineWidth = 3; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px - 3, py + 14, px - 9, py + 30); x.stroke(); } x.restore();
    x.filter = 'blur(1.5px)'; x.strokeStyle = 'rgba(236,226,200,.9)'; x.lineCap = 'round'; for (const [o, lw] of [[0, 17], [-26, 13]]) { x.lineWidth = lw; x.beginPath(); x.moveTo(530 + o, 268); x.bezierCurveTo(560 + o, 390, 660 + o, 400, 700 + o, 300); x.stroke(); } x.fillStyle = 'rgba(12,8,8,.9)'; x.beginPath(); x.arc(520, 168, 6, 0, 7); x.fill();
    x.filter = 'none'; for (let i = 0; i < 60; i++) { x.strokeStyle = `rgba(225,246,255,${0.10 + (i % 5) * 0.05})`; x.lineWidth = 1 + i % 3; const px = (i * 131.3) % W_, py = (i * 83.9) % H_; x.beginPath(); x.moveTo(px, py); x.lineTo(px + ((i * 37) % 90) - 45, py + ((i * 53) % 110) - 40); x.lineTo(px + ((i * 61) % 140) - 60, py + ((i * 29) % 150) - 50); x.stroke(); } for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(230,248,255,${0.12 + (i % 4) * 0.08})`; x.beginPath(); x.arc((i * 97.7) % W_, (i * 61.1) % H_, 1 + i % 4, 0, 7); x.fill(); }
  });
  if (!MATS.aMam) MATS.aMam = () => { const m = new T.MeshStandardMaterial({ map: tx, emissiveMap: tx, emissive: new T.Color('#5c7f93'), roughness: 0.12, metalness: 0.1, color: c('#ffffff', 0.7) }); m.userData.env = true; m.envMapIntensity = 0.7; m.userData.noShadow = true; return m; };
  put('aMam', new T.PlaneGeometry(w, h), f.m(0, y + h / 2 + 0.05, 0.02));
  // rough ice round the cut face
  for (const [x0, y0, x1, y1] of [[-w / 2 - 0.5, 0, -w / 2 + 0.05, h + 0.25], [w / 2 - 0.05, 0, w / 2 + 0.5, h + 0.1], [-w / 2 - 0.3, h, w / 2 + 0.3, h + 0.45]]) { const q = new T.BoxGeometry(x1 - x0, y1 - y0, 0.9, 3, 3, 1).toNonIndexed(), p = q.attributes.position, u = q.attributes.uv; for (let i = 0; i < p.count; i++) { const n = TR.noise(p.getX(i) * 2 + x0 * 3, p.getY(i) * 1.7 + 4); p.setZ(i, p.getZ(i) + (n - 0.3) * 0.35); u.setXY(i, p.getX(i), p.getY(i)); } q.computeVertexNormals(); q.applyMatrix4(f.m((x0 + x1) / 2, y + (y0 + y1) / 2, -0.35)); q.userData.col = [].concat(...Array.from({ length: p.count }, () => [1.0, 1.0, 1.02])); putC('aIce', q); }
  colBox(col, f, 0, -0.4, w + 0.9, 0.9, h + 0.4, y);
  // work lamps, a rope line and the sign
  for (const s of [-1, 1]) { const p = f.at(s * 1.9, 1.5), to = f.at(0, 0); for (let i = 0; i < 3; i++) { const a = i * 2.094; rod('aF', [p[0], y + 1.2, p[1]], [p[0] + Math.cos(a) * 0.35, y, p[1] + Math.sin(a) * 0.35], 0.018, c('#2b2b2b'), 5); } put('aP', BX, M(p[0], y + 1.32, p[1], Math.atan2(to[0] - p[0], to[1] - p[1])).scale(new V3(0.36, 0.26, 0.14)), c('#c2912a', 0.7)); put('aGlow', BX, M(p[0] + (to[0] - p[0]) * 0.05, y + 1.32, p[1] + (to[1] - p[1]) * 0.05, Math.atan2(to[0] - p[0], to[1] - p[1])).scale(new V3(0.3, 0.2, 0.02)), c('#fff0cc', 1)); col({ x: p[0], z: p[1], w: 0.4, d: 0.4, h: 1.4, y }); }
  { const p = f.at(0, 1.3); lamp(p[0], y + 1.6, p[1], TUNG, 6.5, 2.6); } const s1 = f.at(-1.2, 1.15), s2 = f.at(1.2, 1.15); for (const p of [s1, s2]) rod('aP', [p[0], y, p[1]], [p[0], y + 0.85, p[1]], 0.02, c('#b5301f'), 5); rod('aF', [s1[0], y + 0.8, s1[1]], [s2[0], y + 0.8, s2[1]], 0.012, c('#e0d8c0'), 4); plate(f.sub(0, 1.16, 0), 'FUND 17 - NICHT BERÜHREN', 0, y + 0.72, 1.5, 0.22, '#e8e2d0', '#8e2a20'); crate(f, -2.4, y, 1.9, 20, 0.8, 0.6, 0.6, col, '#a98256', { text: 'KNOCHEN' });
  return true;
};
// a soft rounded box, half sizes 1: for packs, bags and cushions
let softG = null;
const soft = () => { if (softG) return softG; const g = new T.SphereGeometry(1, 18, 12), p = g.attributes.position, q = v => Math.sign(v) * Math.pow(Math.abs(v), 0.55); for (let i = 0; i < p.count; i++) p.setXYZ(i, q(p.getX(i)), q(p.getY(i)), q(p.getZ(i))); g.computeVertexNormals(); return (softG = g); };
function rucksack(f, x, y, z, a, co) {   // stands on y, its back toward local -z
  const q = f.sub(x, z, a), S = (X_, Y_, Z_, w, h, d, k) => put('aF', soft(), q.m(X_, y + Y_, Z_, 0, 0, 0, w / 2, h / 2, d / 2), k), dk = c(co, 0.55), st = c('#23211d');
  S(0, 0.27, 0, 0.36, 0.54, 0.24, c(co, 0.8)); S(0, 0.53, 0.015, 0.37, 0.12, 0.28, dk); S(0, 0.2, 0.14, 0.25, 0.26, 0.1, c(co, 0.7)); S(0, 0.32, 0.145, 0.26, 0.06, 0.1, dk); for (const s of [-1, 1]) S(s * 0.2, 0.2, 0, 0.08, 0.26, 0.16, dk);
  for (const s of [-1, 1]) { box('aF', q, s * 0.09 - 0.014, y + 0.3, 0.12, s * 0.09 + 0.014, y + 0.56, 0.158, st); rod('aF', [q.at(s * 0.1, -0.1)[0], y + 0.5, q.at(s * 0.1, -0.1)[1]], [q.at(s * 0.13, -0.17)[0], y + 0.3, q.at(s * 0.13, -0.17)[1]], 0.018, st, 5); rod('aF', [q.at(s * 0.13, -0.17)[0], y + 0.3, q.at(s * 0.13, -0.17)[1]], [q.at(s * 0.12, -0.1)[0], y + 0.08, q.at(s * 0.12, -0.1)[1]], 0.018, st, 5); }
  const m = q.sub(0, 0.0, 0); log('aF', m, 0, y + 0.655, 0, 0.085, 0.42, c('#c9b98a', 0.85), 14); for (const s of [-1, 1]) log('aF', m, s * 0.12, y + 0.655, 0, 0.089, 0.025, st, 14);
}
K.camp = (d, g, anim, col) => {   // tent, lantern, packs, ropes: { x, z, a }
  const f = frame(d.x, d.z, d.a || 0), y = gy(d.x, d.z) - 0.04, OR = c('#d9741c', 0.8), OR2 = c('#a34f14', 0.75);
  { const n = 12, m = 6, P = [], C = [], w = 1.15, L = 1.35, h = 1.35; for (let r = 0; r <= n; r++) { const a = PI * r / n, row = [], cr = []; for (let i = 0; i <= m; i++) { const u = i / m * 2 - 1, k = Math.pow(1 - Math.pow(Math.abs(u), 3) * 0.55, 1), q = f.at(u * L, -Math.cos(a) * w * (0.75 + 0.25 * k)); row.push([q[0], gy(...q) - 0.05 + Math.sin(a) * h * k, q[1]]); cr.push(r % 4 === 0 || i === 3 ? OR2 : OR); } P.push(row); C.push(cr); } for (const flip of [true, false]) sheet('aF', P, C, p => [p[0], p[2]], { flip }); for (const e of [0, m]) { const E = [[], []], EC = [[], []]; for (let r = 0; r <= n; r++) { const p = P[r][e], q = f.at((e ? 1 : -1) * L, 0); E[0].push(p); E[1].push([q[0], gy(...q) - 0.05, q[1]]); EC[0].push(OR2); EC[1].push(OR2); } for (const flip of [true, false]) sheet('aF', E, EC, p => [p[0], p[2]], { flip }); } colBox(col, f, 0, 0, 2.6, 1.9, 1.15, y); }
  const floor = (lx, lz) => gy(...f.at(lx, lz)) - 0.02;   // the ice slopes: every piece stands on its own spot
  const lp = f.at(1.9, 0.5), y1 = floor(1.9, 0.5); cyl('aP', f, 1.9, y1, 0.5, 0.07, 0.05, c('#333'), 8); cyl('aGlow', f, 1.9, y1 + 0.05, 0.5, 0.055, 0.15, c('#ffd890', 1), 8); cyl('aP', f, 1.9, y1 + 0.2, 0.5, 0.07, 0.04, c('#b5301f'), 8); lamp(lp[0], y1 + 0.6, lp[1], WARM, 6, 2.4); blink(lp[0], y1 + 0.13, lp[1], [1, 0.75, 0.35], 0.6, 0, 0);
  for (const [x, z, k] of [[1.75, -0.6, '#3f6b86'], [2.1, -0.35, '#7a3b2f']]) { const y2 = floor(x, z); rucksack(f, x, y2, z, x > 2 ? 62 : 96, k); colBox(col, f, x, z, 0.36, 0.34, 0.7, y2); } for (let i = 0; i < 3; i++) { const t = new T.TorusGeometry(0.2, 0.028, 7, 26); t.rotateX(PI / 2); put('aF', t, f.m(2.45 + i * 0.02, floor(2.45, 0.1) + 0.05 + i * 0.05, 0.1), c('#d8452f')); }
  crate(f, -2.0, low(f.sub(-2.0, 0.4, 14), 0.45, 0.35) - 0.02, 0.4, 14, 0.9, 0.7, 0.7, col, '#7d8a5c'); return true;
};
K.xmas = (d, g, anim, col) => {   // the brothers' tree with its lights and star, and a snowman in a helmet
  const [tx, ty, tz, R] = spruce(d.x, d.z, d.h || 4.2, col), y = gy(d.x, d.z), H = ty - y, CL = ['#ff5236', '#ffd070', '#59c8ff', '#6dff8a', '#ff8ad0'];
  let pr = null; for (let i = 0; i < 46; i++) { const t = i / 46, a = i * 0.86, r = R * Math.pow(1 - t, 0.85) * 0.8 + 0.03, yy = y + H * (0.14 + 0.8 * t) - 0.3 * R * (1 - t), k = CL[i % 5], q = c(k, 1), x = d.x + Math.cos(a) * r, z = d.z + Math.sin(a) * r; for (let j = 1; j <= 3 && pr; j++) { const u = j / 3, a2 = a - 0.86 * (1 - u), r2 = lerp(pr[3], r, u) * (j < 3 ? 0.94 : 1), q2 = [d.x + Math.cos(a2) * r2, lerp(pr[4], yy + 0.05, u) - (j < 3 ? 0.03 : 0), d.z + Math.sin(a2) * r2]; rod('aF', pr.slice(0, 3), q2, 0.007, c('#16301c'), 4); pr = [...q2, pr[3], pr[4]]; } pr = [x, yy + 0.05, z, r, yy + 0.05]; put('aGlow', SP, M(x, yy, z).scale(new V3(0.045, 0.055, 0.045)), q); blink(x, yy, z, [q.r, q.g, q.b], 0.42, i % 3 ? 0 : 2.4 + (i % 4) * 0.4, i * 0.17); }
  rod('aW', [tx, ty - 0.45, tz], [tx, ty + 0.06, tz], 0.022, c('#5d4a3a', 0.6), 6); put('aGlow', SP, M(tx, ty + 0.06, tz).scale(new V3(0.06, 0.06, 0.045)), c('#ffe08a', 1));
  for (let i = 0; i < 5; i++) put('aGlow', new T.ConeGeometry(0.06, 0.22, 4), M(tx + Math.cos(i * 1.257 + PI / 2) * 0.1, ty + 0.06 + Math.sin(i * 1.257 + PI / 2) * 0.1, tz, 0, 0, i * 1.257), c('#ffe08a', 1)); blink(tx, ty + 0.12, tz, [1, 0.85, 0.4], 1.3, 0, 0); lamp(d.x + 0.9, y + 1.6, d.z - 1.2, WARM, 6, 1.4);
  const [sx, sz] = d.snowman, sy = gy(sx, sz), S = (r, yy) => { const q = new T.SphereGeometry(r, 16, 12), p = q.attributes.position, u = q.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) * 2, p.getY(i) * 2); put('aSnow', q, M(sx, sy + yy, sz), WH); }; S(0.52, 0.4); S(0.38, 1.08); S(0.27, 1.62);
  const f = frame(sx, sz, d.face || 0); put('aP', new T.SphereGeometry(0.29, 14, 7, 0, 6.2832, 0, 1.55), f.m(0, 1.0 * 0 + sy + 1.68, -0.01), c('#59603f')); put('aP', new T.CylinderGeometry(0.3, 0.32, 0.05, 14), f.m(0, sy + 1.69, 0), c('#59603f')); const nz = new T.ConeGeometry(0.04, 0.3, 7); nz.rotateX(PI / 2); put('aF', nz, f.m(0, sy + 1.6, 0.38), c('#e0701a', 0.85)); for (const s of [-1, 1]) { put('aF', SP, f.m(s * 0.09, sy + 1.66, 0.245, 0, 0, 0, 0.028, 0.028, 0.028), c('#111')); const A = f.at(s * 0.26, 0), B_ = f.at(s * 0.82, 0.12), tw = c('#5d4a3a', 0.6), M_ = f.at(s * 0.66, 0.085); rod('aW', [A[0], sy + 1.16, A[1]], [B_[0], sy + 1.5, B_[1]], 0.02, tw, 5, 0.006); for (const [ox, oy, oz] of [[0.8, 1.38, 0.17], [0.72, 1.56, 0.02]]) { const E_ = f.at(s * ox, oz); rod('aW', [M_[0], sy + 1.402, M_[1]], [E_[0], sy + oy, E_[1]], 0.009, tw, 4, 0.004); } } for (let i = 0; i < 3; i++) put('aF', SP, f.m(0, sy + 0.95 + i * 0.15, 0.37 - i * 0.012, 0, 0, 0, 0.032, 0.032, 0.03), c('#111')); { const t = new T.TorusGeometry(0.27, 0.06, 6, 18); t.rotateX(PI / 2); put('aF', t, f.m(0, sy + 1.4, 0), c('#b5301f', 0.75)); box('aF', f, 0.1, sy + 1.0, 0.33, 0.22, sy + 1.4, 0.39, c('#b5301f', 0.75)); } col({ x: sx, z: sz, w: 0.8, d: 0.8, h: 1.85, y: sy }); bank(sx, sz, 0.8, 0.8, 0.22); return true;
};
K.iceblocks = (d, g, anim, col) => {   // fallen blocks of ice: [x, z, size, height]
  d.at.forEach(([x, z, s, h]) => { const y = gy(x, z), q = new T.BoxGeometry(s, h, s * 0.8, 2, 2, 2).toNonIndexed(), p = q.attributes.position, u = q.attributes.uv, n = q.attributes.normal, ph = rnd() * 40, a = rnd() * 3; for (let i = 0; i < p.count; i++) { const X_ = p.getX(i), Y_ = p.getY(i), Z_ = p.getZ(i), k = TR.noise(X_ * 1.7 + ph, Z_ * 1.7 + Y_ * 1.3 + ph) - 0.5, taper = 1 - 0.22 * (Y_ / h + 0.5); p.setXYZ(i, X_ * taper + k * 0.3 * s, Y_ + k * 0.25 * h * (Y_ > 0 ? 1 : 0), Z_ * taper - k * 0.25 * s); u.setXY(i, Math.abs(n.getX(i)) > 0.5 ? Z_ : X_, Math.abs(n.getY(i)) > 0.5 ? Z_ : Y_); } q.computeVertexNormals(); q.applyMatrix4(M(x, y + h / 2 - 0.12, z, a)); q.userData.col = [].concat(...Array.from({ length: p.count }, () => [1.15, 1.12, 1.1])); putC('aIce', q); colBox(col, frame(x, z, -a / D2R), 0, 0, s * 0.95, s * 0.76, h * 0.95, y - 0.1); snowPad(frame(x, z, -a / D2R), -s * 0.32, -s * 0.25, s * 0.32, s * 0.25, y + h * 0.9, 0.1, 0); bank(x + 0.2, z + s * 0.45, s * 0.6, 0.35, 0.22); }); return true;
};
K.fx = (d, g, anim) => { pointFx(g, anim); return true; };   // last in the list: draws every light and plume the others asked for
W.backdrops.frost = () => {};   // far() above is this map's backdrop

W.alp = { gy, gy0, sheet, WH, mixC, along };
})();
