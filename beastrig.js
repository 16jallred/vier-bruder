/* VIER BRÜDER — the toy animals of the Toy Room, able to move: skin, skeleton and the way they walk, look, bite and roar.
   beasts.js decides what they do; this file only turns "you are here, you go there, you look at him, open your mouth" into a pose.
   Data: maps/toyroom/beasts.json (made by the tools: beast/rig.py, beast/export.py). Model space: metres, nose along -z, right +x, up +y,
   origin on the ground under the middle of the body. In the file they stand as the toys stand.
   Feet are planted in the world and stay there until they are lifted, so nothing slides; legs are bent to reach them. */
(() => {
'use strict';
const T = window.THREE; if (!T) return;
const RAD = Math.PI / 180, PI2 = Math.PI * 2, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k;
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), frac = x => x - Math.floor(x);
const ease = (dt, w) => 1 - Math.exp(-w * dt);

/* ---------------- small 3x3 matrices, row by row ---------------- */
const m3 = () => new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
function rot(o, y, p, r) {   // turned y to the left, nose p up, right side r up (radians)
  const cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p), c = Math.cos(r), s = Math.sin(r), a0 = cy, a1 = sy * sp, b1 = cp, c0 = -sy, c1 = cy * sp;
  o[0] = c * a0 + s * a1; o[1] = -s * a0 + c * a1; o[2] = sy * cp; o[3] = s * b1; o[4] = c * b1; o[5] = -sp; o[6] = c * c0 + s * c1; o[7] = -s * c0 + c * c1; o[8] = cy * cp; return o;
}
function mulT(o, a, b) {     // a times b turned round (b's inverse)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j * 3] + a[i * 3 + 1] * b[j * 3 + 1] + a[i * 3 + 2] * b[j * 3 + 2]; return o;
}
function mul(o, a, b) { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return o; }
function about(o, x, y, z, a) { const c = Math.cos(a), s = Math.sin(a), k = 1 - c; o[0] = c + x * x * k; o[1] = x * y * k - z * s; o[2] = x * z * k + y * s; o[3] = y * x * k + z * s; o[4] = c + y * y * k; o[5] = y * z * k - x * s; o[6] = z * x * k - y * s; o[7] = z * y * k + x * s; o[8] = c + z * z * k; return o; }
const app = (o, m, x, y, z) => { o[0] = m[0] * x + m[1] * y + m[2] * z; o[1] = m[3] * x + m[4] * y + m[5] * z; o[2] = m[6] * x + m[7] * y + m[8] * z; return o; };
function frame(o, dx, dy, dz, xx, xz) {   // y along d, x as close as possible to (xx, 0, xz)
  const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L; const k = xx * dx + xz * dz; let ax = xx - k * dx, ay = -k * dy, az = xz - k * dz; const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
  o[0] = ax; o[3] = ay; o[6] = az; o[1] = dx; o[4] = dy; o[7] = dz; o[2] = ay * dz - az * dy; o[5] = az * dx - ax * dz; o[8] = ax * dy - ay * dx; return o;
}
const _q0 = new T.Quaternion(), _q1 = new T.Quaternion(), _m4 = new T.Matrix4();
function partly(m, w) {      // only the share w of a turn
  if (w >= 1) return m; _m4.set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1); _q1.setFromRotationMatrix(_m4); _q0.set(0, 0, 0, 1).slerp(_q1, w); const e = _m4.makeRotationFromQuaternion(_q0).elements;
  m[0] = e[0]; m[3] = e[1]; m[6] = e[2]; m[1] = e[4]; m[4] = e[5]; m[7] = e[6]; m[2] = e[8]; m[5] = e[9]; m[8] = e[10]; return m;
}

/* ---------------- how each of them is built and moves ----------------
   h: hip height; walk/gal: speeds (m/s) at which it still walks, and runs flat out; duty: share of a stride a foot is on the ground when running;
   off: when each leg's turn comes, walking and running (hl hr fl fr); hind/fore: lean of the foot at touchdown, under the body, at push-off and folded in the air (degrees);
   mouth: from the hinge of the jaw, ahead and up; open: how far the jaws part at most; shut: how far they part in the toy; fang: how far the upper teeth slide in when shut */
const KIND = {
  rex: { bite: [5, 5.98, 6.67, 7.19, 7.57, 7.85, 8.03, 8.13, 8.15, 8.08, 7.94, 7.7, 7.37], high: 9.5, two: true, h: 5.3, walk: 3.4, gal: 8, duty: 0.42, stride: 0.95, off: [[0, 0.5], [0, 0.5]], hind: [52, 43, 6, -58], foot: [[-1.05, -0.55], [1.05, -0.55]], lift: 0.17, bob: 0.028, sway: 0.075, neck: 5, hp: -4, stiff: 5, mouth: [2.05, -0.38], open: 38, shut: 0, fang: 0.27,
    pw: [0.36, 0.5, 0.72, 1.0, 1.15, 1.12], yw: [0.12, 0.22, 0.4, 0.75, 1, 1.12], tail: 0.05, tremble: 1, breath: 0.012 },
  tri: { bite: [2.35, 3.16, 3.49, 3.55, 3.38, 2.9], high: 4, h: 1.85, up: 0.26, walk: 2, gal: 7, duty: 0.4, stride: 0.92, off: [[0, 0.5, 0.25, 0.75], [0, 0.18, 0.46, 0.64]], hind: [24, 18, -10, -62], fore: [12, 6, -26, -88], foot: [[-0.52, 0.72], [0.52, 0.72], [-0.6, -0.98], [0.6, -0.98]], lift: 0.16, bob: 0.02, sway: 0.03, neck: 2, hp: -7, stiff: 6, mouth: [1.05, -0.16], open: 26, shut: 0,
    pw: [0, 0.05, 0.14, 0.75, 1.1, 1.2], yw: [0.05, 0.1, 0.25, 0.65, 1, 1.15], tail: 0.05, flex: 4, tremble: 0.6, breath: 0.012 },
  sty: { bite: [1.63, 2.03, 2.18, 1.93, 1.04], high: 2.9, h: 1.22, up: 0.09, tall: 1.09, walk: 1.7, gal: 6, duty: 0.38, stride: 0.95, off: [[0, 0.5, 0.25, 0.75], [0, 0.16, 0.45, 0.61]], hind: [24, 18, -10, -62], fore: [12, 6, -26, -88], foot: [[-0.42, 0.62], [0.42, 0.62], [-0.46, -0.72], [0.46, -0.72]], lift: 0.18, bob: 0.025, sway: 0.03, neck: 0, hp: -6, stiff: 7, mouth: [0.6, -0.04], open: 26, shut: 22,
    pw: [0, 0.05, 0.16, 0.75, 1.1, 1.2], yw: [0.05, 0.1, 0.25, 0.65, 1, 1.15], tail: 0.07, flex: 5, tremble: 0.5, breath: 0.014 },
  lion: { bite: [1.2, 1.95, 2.14, 1.93, 1.55], high: 2.65, h: 1.34, up: 0.1, walk: 1.9, gal: 7.5, duty: 0.3, stride: 1.02, off: [[0, 0.5, 0.25, 0.75], [0, 0.11, 0.5, 0.62]], hind: [26, 20, -14, -72], fore: [12, 6, -30, -98], foot: [[-0.26, 1.0], [0.26, 1.0], [-0.24, -0.92], [0.24, -0.92]], lift: 0.18, bob: 0.03, sway: 0.03, neck: 2, hp: 0, stiff: 8, mouth: [0.27, -0.1], open: 36, shut: 0, fang: 0.03,
    pw: [0, 0.06, 0.2, 0.85, 1.15, 1.1], yw: [0.06, 0.14, 0.32, 0.7, 1, 1.1], tail: 0.16, flex: 13, tremble: 0.4, breath: 0.016 },
};
const SPINE = ['pel', 'sp1', 'sp2', 'nk1', 'nk2', 'head'];

/* ---------------- the file ---------------- */
function parse(j, u8) {
  let at = 0, k = 0; const next = (C, n) => { const b = u8.slice(at, at + j.dirs[k]); at += j.dirs[k++]; return new C(b.buffer, 0, n); }, out = {};
  const sum = a => { let v = 0; const o = new Int32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = v = v + a[i]; return o; };
  for (const id in j.beasts) {
    const m = j.beasts[id], n = m.nv, g = new T.BufferGeometry(), pos = new Float32Array(n * 3), nor = new Int8Array(n * 3), uv = new Uint16Array(n * 2), col = new Uint8Array(n * 3);
    for (let c = 0; c < 3; c++) { let v = 0; const a = next(Int16Array, n); for (let i = 0; i < n; i++) pos[i * 3 + c] = (v = (v + a[i]) << 16 >> 16) * m.q; }
    for (let c = 0; c < 3; c++) { let v = 0; const a = next(Int8Array, n); for (let i = 0; i < n; i++) nor[i * 3 + c] = v = (v + a[i]) << 24 >> 24; }
    for (let c = 0; c < 2; c++) { let v = 0; const a = next(Uint16Array, n); for (let i = 0; i < n; i++) uv[i * 2 + c] = v = (v + a[i]) & 65535; }
    for (let c = 0; c < 3; c++) { let v = 0; const a = next(Uint8Array, n); for (let i = 0; i < n; i++) col[i * 3 + c] = v = (v + a[i]) & 255; }
    const si = next(Uint8Array, n * 4), sw = next(Uint8Array, n * 4), ix = sum(next(Int32Array, m.ni));
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3, true)); g.setAttribute('uv', new T.BufferAttribute(uv, 2, true)); g.setAttribute('color', new T.BufferAttribute(col, 3, true));
    g.setAttribute('skinIndex', new T.BufferAttribute(new Uint16Array(si), 4)); g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4, true)); g.setIndex(new T.BufferAttribute(Uint16Array.from(ix), 1));
    let R = 0; for (let i = 0; i < pos.length; i += 3) R = Math.max(R, Math.hypot(pos[i], pos[i + 1] - 0.4 * KIND[id].h, pos[i + 2])); g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.4 * KIND[id].h, 0), R * 1.15);
    out[id] = { id, m, g, R };
  }
  return out;
}

/* ================= one animal ================= */
class Beast {
  constructor(d, mat) {
    const id = d.id, k = this.k = KIND[id], B = this.B = d.m.bones; this.id = id; this.d = d; const n = this.n = B.length, ix = this.ix = {}; B.forEach((b, i) => { ix[b[0]] = i; });
    this.J = B.map(b => [b[2], b[3], b[4]]); this.par = B.map(b => b[1]); this.G = B.map(() => m3()); this.P = B.map(() => [0, 0, 0]);
    this.S = SPINE.map(s => ix[s]); this.tail = B.map((b, i) => /^t\d/.test(b[0]) ? i : -1).filter(i => i >= 0);
    // resting directions: yaw and pitch of every bone of the back, neck, head and tail
    this.y0 = new Float64Array(n); this.p0 = new Float64Array(n); this.r0 = new Float64Array(n); this.F0 = B.map(() => m3()); this.yaw = new Float64Array(n); this.pit = new Float64Array(n); this.rol = new Float64Array(n);
    const dir = i => { const e = d.m.ends[B[i][0]], j = this.J[i]; return [e[0] - j[0], e[1] - j[1], e[2] - j[2]]; };
    for (const i of [...this.S, ...this.tail]) { let v = dir(i); const L = Math.hypot(...v), s = B[i][0][0] === 't' ? -1 : 1; v = v.map(q => q * s / L); this.y0[i] = Math.atan2(-v[0], -v[2]); this.p0[i] = Math.asin(clamp(v[1], -1, 1)); rot(this.F0[i], this.y0[i], this.p0[i], 0); }
    { const h = ix.head, [f, u, r] = d.m.head, F = this.F0[h]; for (let c = 0; c < 3; c++) { F[c * 3] = r[c]; F[c * 3 + 1] = u[c]; F[c * 3 + 2] = -f[c]; } this.y0[h] = Math.atan2(-f[0], -f[2]); this.p0[h] = Math.asin(f[1]); this.r0[h] = Math.asin(clamp(r[1] / Math.cos(this.p0[h]), -1, 1)); this.hf = f; this.hu = u; this.hr = r; }
    // the legs
    const names = k.two ? ['hl', 'hr'] : ['hl', 'hr', 'fl', 'fr'], low = {};
    this.legs = names.map((q, i) => {
      const b = [1, 2, 3, 4].map(c => ix[q + c]), J = b.map(c => this.J[c]), e = d.m.ends[q + '4'], len = (a, c) => Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]), un = (a, c) => { const L = len(a, c); return [(c[0] - a[0]) / L, (c[1] - a[1]) / L, (c[2] - a[2]) / L]; };
      const l = { q, b, hind: q[0] === 'h', side: q[1] === 'l' ? -1 : 1, L: [len(J[0], J[1]), len(J[1], J[2]), len(J[2], J[3])], F0: b.map(() => m3()), ball0: J[3].slice(), meta0: un(J[3], J[2]), toe0: un(J[3], e), foot: k.foot[i], a: q[0] === 'h' ? k.hind : k.fore, w: 0, pos: [0, 0, 0], yaw: 0, gy: 0, sw: false, s: 0, from: [0, 0, 0], fromYaw: 0, T: 0.5, ang: 0, B: [0, 0, 0], tp: 0, m: [0, 1, 0], t: [0, 0, -1] };
      const kn = [J[1][0] - J[0][0], J[1][1] - J[0][1], J[1][2] - J[0][2]]; l.pole0 = kn;
      frame(l.F0[0], ...un(J[0], J[1]), 1, 0); frame(l.F0[1], ...un(J[1], J[2]), 1, 0); frame(l.F0[2], ...un(J[2], J[3]), 1, 0); frame(l.F0[3], ...l.toe0, 1, 0);
      const g = q[0]; low[g] = Math.min(low[g] || 9, J[3][1]); l.toePitch = Math.asin(l.toe0[1]); l.ang0 = Math.atan2(l.meta0[2], l.meta0[1]); return l;
    });
    for (const l of this.legs) { l.ballH = low[l.q[0]]; l.toeFlat = Math.max(...this.legs.filter(o => o.hind === l.hind).map(o => o.toePitch)); }
    this.arms = ['al1', 'al2', 'ar1', 'ar2'].filter(q => ix[q] != null).map(q => ({ i: ix[q], up: q[2] === '1', s: q[1] === 'l' ? -1 : 1 }));
    // skin
    const bones = B.map(() => new T.Bone()), sk = new T.Skeleton(bones, bones.map(() => new T.Matrix4())); sk.update = function () { if (this.boneTexture) this.boneTexture.needsUpdate = true; }; this.sk = sk;
    const me = this.mesh = new T.SkinnedMesh(d.g, mat); me.bindMode = 'detached'; me.bind(sk, new T.Matrix4()); me.castShadow = me.receiveShadow = true; me.name = 'beast'; this.root = new T.Group(); this.root.name = 'beast-' + id; this.root.rotation.order = 'YXZ'; this.root.add(me);
    this.tmp = m3(); this.v = [0, 0, 0]; this.mouth = [0, 0, 0]; this.capsules = Object.keys(d.m.ends).map(q => [ix[q], d.m.ends[q]]);
    this.bodyLen = k.two ? 0 : Math.abs(k.foot[0][1] - k.foot[2][1]);
    this.reachP = this.reachY = 0; this.toy();
  }
  /* exactly as the toy stands */
  toy(pos, yaw) {
    Object.assign(this, { ph: 0, w: 0, vf: 0, vs: 0, om: 0, go: 0, bobT: 0, hy: this.y0[this.ix.head], hp: this.p0[this.ix.head], hyV: 0, hpV: 0, gy: null, dip: 0, t: 0, airW: 0, reachP: 0, reachY: 0, shift: 0, lastYaw: null, jaw: 0, neckUp: 0, tilt: 0, sagN: 0, sagT: 0, roll: 0, lift: 0, slide: 0, hitBone: -1 }); this.root.rotation.z = 0;
    this.tw = this.tail.map(i => ({ y: this.y0[i], v: 0, p: 0, pv: 0 }));
    this.nextStep = 0; this.wasGo = false; for (const l of this.legs) { l.sw = l.inAir = false; l.w = l.hold = 0; l.pos[0] = l.g1 = null; }
    this.asleep = true; const b = this.sk.boneMatrices; for (let i = 0; i < this.n; i++) for (let c = 0; c < 16; c++) b[i * 16 + c] = c % 5 ? 0 : 1; this.sk.update();
    for (let i = 0; i < this.n; i++) { this.G[i].set([1, 0, 0, 0, 1, 0, 0, 0, 1]); this.P[i] = this.J[i].slice(); }
    if (pos) { this.root.position.set(pos[0], pos[1], pos[2]); this.root.rotation.y = yaw; this.root.updateMatrixWorld(true); }
  }
  toWorld(o, p, c) { const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), x = p[0], y = p[1], z = p[2]; o[0] = c.pos[0] + x * cy + z * sy; o[1] = c.pos[1] + y; o[2] = c.pos[2] - x * sy + z * cy; return o; }
  toModel(o, p, c) { const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), x = p[0] - c.pos[0], y = p[1] - c.pos[1], z = p[2] - c.pos[2]; o[0] = x * cy - z * sy; o[1] = y; o[2] = x * sy + z * cy; return o; }

  spine() {   // from the hips to the head, and where the mouth is
    const { S, G, P, J, yaw, pit, rol, F0, tmp } = this;
    S.forEach((i, c) => { mulT(G[i], rot(tmp, yaw[i], pit[i], rol[i]), F0[i]); if (c) { const a = S[c - 1], v = app(this.v, G[a], J[i][0] - J[a][0], J[i][1] - J[a][1], J[i][2] - J[a][2]); P[i][0] = P[a][0] + v[0]; P[i][1] = P[a][1] + v[1]; P[i][2] = P[a][2] + v[2]; } });
    return this.mouthAt(this.mouth);
  }
  mouthAt(o, f = this.k.mouth[0], u = this.k.mouth[1]) {
    const h = this.ix.head, j = this.J[this.ix.jaw], a = this.J[h], H = this.hf, U = this.hu, v = app(this.v, this.G[h], j[0] - a[0] + H[0] * f + U[0] * u, j[1] - a[1] + H[1] * f + U[1] * u, j[2] - a[2] + H[2] * f + U[2] * u);
    o[0] = this.P[h][0] + v[0]; o[1] = this.P[h][1] + v[1]; o[2] = this.P[h][2] + v[2]; return o;
  }
  /* c: { pos: [x, y, z] on the ground under it, yaw, vel: [vx, vy, vz], wake: 0 toy .. 1 alive, look: point or null, reach: point or null, reachW, jaw: 0..1, neck: degrees up,
     head: degrees up, shakeY, shakeR: head thrown sideways and rolled (radians), crouch: 0..1, air: 0..1, tremble, ground(x, z, y): height of the ground there,
     beaten: down: the legs go limp, roll: turned onto its side (radians), side: which side is on the floor (1: +x), slide: how far the feet slip away from under it, limp: 0..1, step(leg, x, y, z, hard) } */
  update(dt, c) {
    const k = this.k, J = this.J, P = this.P, G = this.G, ix = this.ix, S = this.S, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), h = k.h, w = this.w = clamp(c.wake, 0, 1); this.t += dt; this.asleep = false;
    if (this.lastYaw === null) this.lastYaw = c.yaw; const om = dt > 0 ? clamp(wrap(c.yaw - this.lastYaw) / dt, -4, 4) : 0; this.lastYaw = c.yaw; this.om += (om - this.om) * ease(dt, 9);
    const vf = -(c.vel[0] * sy + c.vel[2] * cy), vs = c.vel[0] * cy - c.vel[2] * sy; this.vf += (vf - this.vf) * ease(dt, 10); this.vs += (vs - this.vs) * ease(dt, 10);
    const sp = Math.hypot(this.vf, this.vs), e = sp + Math.abs(this.om) * h * (k.two ? 0.35 : 0.5), run = sm(k.walk, k.gal, sp), air = this.airW += ((c.air ? 1 : 0) - this.airW) * ease(dt, c.air ? 16 : 11);
    const moving = !c.air && e > (this.go > 0.5 ? 0.12 : 0.3) * Math.sqrt(h); this.go += ((moving ? 1 : 0) - this.go) * ease(dt, 5);
    /* ---- when the feet come down ---- */
    const stride = Math.max(0.75 * h, 2.3 * h * Math.pow(e * e / (9.8 * h), 0.3) * k.stride), duty = Math.min(lerp(0.64, k.duty, run), 1.12 * h / stride), f = moving ? e / stride : 0;
    const off = (l, i) => lerp(k.off[0][i], k.off[1][i], run), Tst = f ? duty / f : 0.6, Tsw = f ? clamp((1 - duty) / f, 0.13, 0.95) : 0.36 * Math.sqrt(h * 0.45 + 0.35);
    if (this.legs[0].pos[0] === null) for (const l of this.legs) { this.toWorld(l.pos, l.ball0, c); l.gy = l.pos[1] - l.ball0[1]; l.yaw = c.yaw; }
    if (moving && !this.wasGo) { let far = 0, bi = 0; this.legs.forEach((l, i) => { const m = this.toModel(this.v, l.pos, c), d = ((m[2] - l.foot[1]) * this.vf - (m[0] - l.foot[0]) * this.vs) / (sp || 1) + 0.01 * i; if (d > far || !i) { far = d; bi = i; } }); this.ph = duty + off(0, bi); }
    this.wasGo = moving; if (moving) this.ph = frac(this.ph + f * dt);
    let up = 0; for (const l of this.legs) if (l.sw) up++;
    const wx = -this.vf * sy + this.vs * cy, wz = -this.vf * cy - this.vs * sy, want = (l, tr) => {   // where this foot should come down, tr seconds from now
      const a = c.yaw + this.om * tr, ca = Math.cos(a), sa = Math.sin(a), half = f ? Tst * 0.5 : 0, x = l.foot[0] * (1 - 0.35 * run * (k.two ? 1 : 0.2)), z = l.foot[1], rx = x * ca + z * sa, rz = -x * sa + z * ca;
      return [c.pos[0] + wx * (tr + half) + rx + this.om * rz * half, c.pos[2] + wz * (tr + half) + rz - this.om * rx * half, a + this.om * half];
    };
    let sumY = 0, sumN = 0, hindY = 0, foreY = 0;
    this.legs.forEach((l, i) => {
      if (c.air || c.down) { l.sw = false; l.inAir = true; return; }
      if (l.inAir) { l.inAir = false; this.toWorld(l.pos, l.B, c); l.gy = c.ground(l.pos[0], l.pos[2], c.pos[1] + 0.5); l.pos[1] = l.gy + l.ballH; l.yaw = c.yaw; l.w = 1; if (c.step) c.step(l, l.pos[0], l.gy, l.pos[2], 1.6); }
      if (!l.sw) {
        const ph = frac(this.ph - off(l, i) + 1); let start = moving && ph >= duty && ph < duty + (1 - duty) * 0.7 && !(l.hold > this.t);
        if (!moving && c.wake > 0.5 && up < (k.two ? 1 : 1)) { const q = want(l, 0), d = Math.hypot(q[0] - l.pos[0], q[1] - l.pos[2]), a = Math.abs(wrap(q[2] - l.yaw)); if ((d > 0.13 * h || a > 0.5) && this.t > (this.nextStep || 0)) { start = true; this.nextStep = this.t + Tsw * 0.9; } }
        if (start) { l.sw = true; l.s = 0; l.g1 = null; l.from[0] = l.pos[0]; l.from[1] = l.pos[1]; l.from[2] = l.pos[2]; l.fromYaw = l.yaw; l.fromG = l.gy; l.ang1 = l.ang; up++; l.lift = (moving ? lerp(0.6, 1, run) : 0.45) * k.lift * h; }
      }
      if (l.sw) {
        l.s += dt / Tsw; const s = Math.min(1, l.s), q = want(l, (1 - s) * Tsw), g1 = c.ground(q[0], q[1], c.pos[1] + 0.35 * h), g = this.gt = l.g1 = l.g1 == null ? g1 : l.g1 + (g1 - l.g1) * ease(dt, 22), u = s * s * (3 - 2 * s) * 0.65 + s * 0.35;
        l.gy = lerp(l.fromG, g, sm(0.15, 0.75, s)); l.pos[0] = lerp(l.from[0], q[0], u); l.pos[2] = lerp(l.from[2], q[1], u); l.pos[1] = l.gy + l.ballH + (l.from[1] - l.fromG - l.ballH) * (1 - s) + (l.lift + 0.5 * Math.max(0, g - l.fromG)) * Math.sin(Math.PI * Math.pow(s, 0.85));
        l.yaw = l.fromYaw + wrap(q[2] - l.fromYaw) * u; if (l.w < 1) l.w = Math.max(l.w, sm(0, 0.8, s));
        if (l.s >= 1) { l.sw = false; l.pos[1] = l.gy + l.ballH; l.w = 1; l.hold = this.t + 0.4 * Math.min(Tst, 0.5); if (c.step) c.step(l, l.pos[0], l.gy, l.pos[2], moving ? 0.55 + 0.45 * run : 0.35); }
      }
      sumY += l.gy; sumN++; if (l.hind) hindY += l.gy; else foreY += l.gy;
    });
    const gy = sumN ? sumY / sumN - c.pos[1] : 0; this.gy = this.gy === null ? gy : this.gy + (gy - this.gy) * ease(dt, 9);
    this.tilt += ((k.two || !sumN ? 0 : Math.atan2((foreY - hindY) / 2, this.bodyLen)) - this.tilt) * ease(dt, 7);
    /* ---- body ---- */
    const go = this.go * (1 - air), ph = this.ph * PI2, a = k.two ? lerp(-Math.cos(2 * (ph - 0.32 * PI2)), Math.cos(2 * (ph - 0.21 * PI2)), run) : lerp(-Math.cos(2 * (ph - 0.32 * PI2)) * 0.6, Math.cos(ph - 0.85 * PI2) * 1.5, run);
    const bob = -a * k.bob * h * go * (0.7 + 0.8 * run), side = -Math.cos(ph - 0.32 * PI2) * k.sway * h * go * (1 - 0.6 * run) * 0.5, alive = 1 - (c.limp || 0), breath = Math.sin(this.t * 1.7) * (1 - 0.6 * go) * alive;
    this.dip += ((c.crouch || 0) - this.dip) * ease(dt, 11);
    const pel = S[0], bend = clamp(this.om * 0.16, -0.4, 0.4), flex = k.flex ? Math.cos(ph - 0.1 * PI2) * k.flex * RAD * go * run : 0, lean = (k.two ? -4 * RAD : 0) * run * go;
    const Y = this.yaw, Pt = this.pit, R = this.rol, vy = clamp(c.vel[1], -14, 14), airP = air * Math.atan2(vy, Math.max(4, Math.abs(vf))) * 0.75;
    // looking: head and neck follow with a little inertia
    let ty = clamp(this.om * 0.25, -0.5, 0.5), tp = (k.hp + (c.head || 0)) * RAD + airP * 0.3;
    if (c.look) { const m = this.toModel(this.v, c.look, c), H = P[ix.nk1], dx = m[0] - H[0], dy = m[1] - H[1], dz = m[2] - H[2]; let q = Math.atan2(-dx, -dz); if (Math.abs(q) > 2.4) q = Math.sign(q) * 0.3; ty = clamp(q, -1.25, 1.25); tp = clamp(Math.atan2(dy, Math.hypot(dx, dz)) * 0.8, -0.85, 0.7) + (k.hp * 0.5 + (c.head || 0)) * RAD; }
    if (dt > 0) { const q = k.stiff, st = Math.min(dt, 0.05); this.hyV += (q * q * (ty - this.hy) - 1.8 * q * this.hyV) * st; this.hy += this.hyV * st; this.hpV += (q * q * (tp - this.hp) - 1.8 * q * this.hpV) * st; this.hp += this.hpV * st; }
    this.neckUp += ((c.neck || 0) - this.neckUp) * ease(dt, 7);
    const tr = (c.tremble || 0) * k.tremble, n1 = Math.sin(this.t * 53) * 0.6 + Math.sin(this.t * 31.7) * 0.4, n2 = Math.sin(this.t * 43.3 + 2), shY = (c.shakeY || 0) - (c.side || 0) * this.sagN, shR = c.shakeR || 0, nod = Math.sin(2 * ph + 0.6) * go * (k.two ? 0.035 : 0.03) * (1 - 0.5 * run), nu = this.neckUp * RAD;
    const hy = this.hy, hp = this.hp, swing = Math.sin(ph - 0.32 * PI2) * go * (1 - 0.55 * run);
    const set = (i, y, p, r) => { Y[i] = y; Pt[i] = p; R[i] = r; }, base = this.tilt + airP + lean, p0 = this.p0;
    set(S[0], swing * (k.two ? 0.10 : 0.05), p0[S[0]] + base + flex, side / h * 0.9 + this.om * 0.03 * run); set(S[1], bend * 0.35 - swing * 0.03, p0[S[1]] + base * 0.95 + flex * 0.1, side / h * 0.3); set(S[2], bend * 0.8 - swing * (k.two ? 0.08 : 0.05) + hy * 0.08 + shY * 0.12, p0[S[2]] + base * 0.9 - flex + breath * k.breath * 0.6, -side / h * 0.3);
    const nk = (i, u, v) => set(i, lerp(Y[S[2]], hy, u) + shY * v, p0[i] + (hp - k.hp * RAD) * (0.25 + 0.35 * u) + base * 0.4 + nu * (u < 0.6 ? 1 : 0.8) - nod * (1 - u) + breath * k.breath + tr * n1 * 0.004, shR * v * 0.5);
    nk(S[3], 0.35, 0.35); nk(S[4], 0.72, 0.7); set(S[5], hy + shY + tr * n2 * 0.006, hp + nod * 0.6 + tr * n1 * 0.008, shR + clamp(-this.hyV * 0.03, -0.12, 0.12));
    // hips
    const pp = P[pel], j0 = J[pel], tall = j0[1] * (k.tall || 1) * (1 - 0.035 * run * go) + this.gy + bob - this.dip * h * (k.two ? 0.24 : 0.2);
    pp[0] = lerp(j0[0], side, w); pp[1] = lerp(j0[1], tall, w); pp[2] = j0[2] + this.shift * w;
    if (w < 1) for (const i of S) { Y[i] = this.y0[i] + wrap(Y[i] - this.y0[i]) * w; Pt[i] = lerp(p0[i], Pt[i], w); R[i] = lerp(this.r0[i], R[i], w); }
    // reaching for something with the mouth: bend the whole neck and back until it is there
    const rw = c.reach ? clamp(c.reachW, 0, 1) : 0, m = this.spine();
    if (rw > 0.001) {
      const g = this.toModel(this.goal = this.goal || [0, 0, 0], c.reach, c), y1 = this.yB = this.yB || new Float64Array(6), p1 = this.pB = this.pB || new Float64Array(6); S.forEach((i, q) => { y1[q] = Y[i]; p1[q] = Pt[i]; });
      let rp = 0, ry = 0; for (let it = 0; it < 7; it++) {
        const ax = pp[0], az = pp[2], lever = Math.max(0.6, Math.hypot(m[0] - P[S[3]][0], m[2] - P[S[3]][2]) + 0.4 * Math.hypot(P[S[3]][0] - ax, P[S[3]][2] - az) * k.pw[1] * 2); rp = clamp(rp + (g[1] - m[1]) / lever * 0.75, -1.35, 0.9);
        ry = clamp(ry + wrap(Math.atan2(-(g[0] - ax), -(g[2] - az)) - Math.atan2(-(m[0] - ax), -(m[2] - az))) * 0.9, -1.1, 1.1); S.forEach((i, q) => { Y[i] = y1[q] + ry * k.yw[q]; Pt[i] = Math.max(-1.5, p1[q] + rp * k.pw[q]); }); this.spine();
      }
      S.forEach((i, q) => { Y[i] = lerp(y1[q], Y[i], rw); Pt[i] = lerp(p1[q], Pt[i], rw); }); this.reachP = rp * rw; this.spine(); const err = -(g[2] - m[2]); this.miss = Math.hypot(g[0] - m[0], g[1] - m[1], g[2] - m[2]);
      this.shift += (clamp(this.shift - err, -0.35 * h, 0.12 * h) * rw - this.shift) * ease(dt, 9);
    } else { this.reachP *= 1 - ease(dt, 8); this.shift *= 1 - ease(dt, 6); this.miss = 99; }
    if (w < 1) this.spine();
    // jaws
    { const H = ix.head, jw = ix.jaw, j = J[jw], a0 = J[H], r = this.hr, open = this.jaw += (clamp(c.jaw || 0, 0, 1) - this.jaw) * ease(dt, c.snap ? 45 : 16); about(this.tmp, r[0], r[1], r[2], -(open * k.open * RAD + tr * n1 * 0.02) + (w * k.shut) * RAD); mul(G[jw], G[H], this.tmp);
      const v = app(this.v, G[H], j[0] - a0[0], j[1] - a0[1], j[2] - a0[2]); P[jw][0] = P[H][0] + v[0]; P[jw][1] = P[H][1] + v[1]; P[jw][2] = P[H][2] + v[2];
      if (ix.fangs != null) { const s = k.fang * (1 - sm(0.1, 0.5, open)), q = this.hu, u = app(this.v, G[H], q[0] * s, q[1] * s, q[2] * s); G[ix.fangs].set(G[H]); P[ix.fangs][0] = P[jw][0] + u[0]; P[ix.fangs][1] = P[jw][1] + u[1]; P[ix.fangs][2] = P[jw][2] + u[2]; } }
    /* ---- tail: every piece swings after the one before it ---- */
    { let prev = Y[pel] + c.yaw, pa = pel; const st = Math.min(dt, 0.04); this.tail.forEach((i, q) => {
      const s = this.tw[q], goal = prev + (q ? 0 : -this.om * 0.05) + Math.sin(ph - 0.6 - q * 0.75) * go * k.tail * (1 + q * 0.3) + Math.sin(this.t * (k.two ? 0.9 : 1.6) - q * 0.8) * k.tail * 0.8 * (1 - go) * alive, K = k.two ? 26 - q * 3 : 60 - q * 8, W = s.w == null ? (s.w = this.y0[i] + c.yaw) : s.w;
      s.v += (K * wrap(goal - W) - 1.5 * Math.sqrt(K) * s.v) * st; s.w = W + s.v * st; const lim = 0.55, dv = wrap(s.w - prev); if (Math.abs(dv) > lim) s.w = prev + Math.sign(dv) * lim; prev = s.w;
      const pt = p0[i] + (base + this.reachP * k.pw[0]) * (1 - q * 0.12) - nu * 0.25 - run * go * (k.two ? 0.05 : 0.22 * (k.tail > 0.1 ? 2.2 : 0.6)) + Math.sin(2 * ph - q * 0.7) * go * 0.03 + breath * 0.008 * q; s.p += (pt - s.p) * (this.w < 0.02 ? 1 : ease(dt, 7));
      let y = wrap(s.w - c.yaw) + (c.side || 0) * this.sagT * (q + 1) / this.tail.length; if (w < 1) y = this.y0[i] + wrap(y - this.y0[i]) * w; mulT(G[i], rot(this.tmp, y, w < 1 ? lerp(p0[i], s.p, w) : s.p, 0), this.F0[i]);
      const v = app(this.v, G[pa], J[i][0] - J[pa][0], J[i][1] - J[pa][1], J[i][2] - J[pa][2]); P[i][0] = P[pa][0] + v[0]; P[i][1] = P[pa][1] + v[1]; P[i][2] = P[pa][2] + v[2]; pa = i;
    }); }
    /* ---- legs ---- */
    this.legs.forEach((l, i) => {
      const at = l.hind ? pel : S[2], b = l.b, Jh = J[b[0]], v = app(this.v, G[at], Jh[0] - J[at][0], Jh[1] - J[at][1], Jh[2] - J[at][2]), Hx = P[at][0] + v[0], Hy = P[at][1] + v[1], Hz = P[at][2] + v[2], A = l.a, lw = l.w * w; let B0, ang, toe, fy;
      if (c.down) {   // beaten: the legs hang limp, the upper one sinks towards the floor
        const low = l.side === c.side, q = ease(dt, 6), gx = Hx + (low ? 0.03 : 0.24) * c.side * h, gyy = Hy - (l.hind ? 0.8 : 0.74) * h, gz = Hz + (l.hind ? (low ? -0.2 : 0.16) : (low ? -0.24 : 0.02)) * h;
        l.B[0] += (gx - l.B[0]) * q; l.B[1] += (gyy - l.B[1]) * q; l.B[2] += (gz - l.B[2]) * q; B0 = l.B; l.ang += ((l.hind ? -22 : -34) * RAD - l.ang) * q; ang = l.ang; toe = l.toeFlat - 0.55; fy = 0;
      } else if (c.air || air > 0.5 && l.inAir) {   // through the air: hind legs stretched out behind going up, front legs reaching ahead coming down
        const r = clamp(vy / 7, -1, 1), z = l.hind ? lerp(-0.05, 0.62, sm(-0.2, 0.9, r)) : lerp(-0.72, -0.2, sm(-0.7, 0.9, r)), y = l.hind ? lerp(0.62, 0.80, sm(0, 1, r)) : lerp(0.78, 0.45, sm(-0.6, 0.8, r)), q = this.airQ = ease(dt, 14);
        const gx = Hx + l.side * 0.05 * h, gyy = Hy - y * h, gz = Hz + z * h; l.B[0] += (gx - l.B[0]) * q; l.B[1] += (gyy - l.B[1]) * q; l.B[2] += (gz - l.B[2]) * q; B0 = l.B; l.ang += ((l.hind ? (r > 0 ? -45 : 10) : (r > 0 ? -80 : 12)) * RAD - l.ang) * q; ang = l.ang; toe = l.toeFlat - 0.5; fy = 0;
      } else {
        B0 = this.toModel(l.B, l.pos, c); fy = wrap(l.yaw - c.yaw); const x = -((B0[2] - Hz) * Math.cos(fy) + 0) / h;   // how far the foot is ahead of the hip
        const fwd = x + (l.hind ? (k.two ? 0.05 : 0.1) : 0.05), st = fwd > 0 ? lerp(A[1], A[0], clamp(fwd / 0.42, 0, 1)) : lerp(A[1], A[2], clamp(-fwd / 0.45, 0, 1));
        if (l.sw) { const s = Math.min(1, l.s), mv = lerp(0.4, 1, this.go), z = l.ang1 / RAD; ang = (s < 0.42 ? lerp(z, lerp(A[1], A[3], mv), sm(0, 0.42, s)) : lerp(lerp(A[1], A[3], mv), A[0], sm(0.42, 0.95, s))) * RAD; toe = l.toeFlat - Math.sin(Math.PI * Math.pow(s, 0.8)) * (k.two ? 0.95 : 0.8) * mv; }
        else { ang = st * RAD; toe = l.toeFlat; }
        l.ang = ang;
      }
      const cf = Math.cos(fy), sf = Math.sin(fy), sa = Math.sin(ang), ca = Math.cos(ang); let mx = sa * sf, my = ca, mz = sa * cf, tx = -Math.cos(toe) * sf, ty2 = Math.sin(toe), tz = -Math.cos(toe) * cf, kx = 0, ky = 0, kz = l.hind ? -1 : 1; kx = (l.hind ? 0.12 : 0.10) * l.side;
      if (lw < 1) { const a0 = l.meta0, t0 = l.toe0, p = l.pole0; mx = lerp(a0[0], mx, lw); my = lerp(a0[1], my, lw); mz = lerp(a0[2], mz, lw); tx = lerp(t0[0], tx, lw); ty2 = lerp(t0[1], ty2, lw); tz = lerp(t0[2], tz, lw); kx = lerp(p[0], kx, lw); ky = lerp(p[1], ky, lw); kz = lerp(p[2], kz, lw); const q = Math.hypot(mx, my, mz) || 1; mx /= q; my /= q; mz /= q; }
      const [L1, L2, L3] = l.L, max = (L1 + L2) * 0.996; let Bx = B0[0], By = B0[1], Bz = B0[2], Ax, Ay, Az, d;
      for (let q = 0; ; q++) {   // too far: lift the heel first, then let the foot come along
        Ax = Bx + L3 * mx; Ay = By + L3 * my; Az = Bz + L3 * mz; d = Math.hypot(Ax - Hx, Ay - Hy, Az - Hz); if (d <= max || q > 3) break;
        const ux = Hx - Bx, uy = Hy - By, uz = Hz - Bz, uL = Math.hypot(ux, uy, uz) || 1, s = 0.35; mx = lerp(mx, ux / uL, s); my = lerp(my, uy / uL, s); mz = lerp(mz, uz / uL, s); const nl = Math.hypot(mx, my, mz) || 1; mx /= nl; my /= nl; mz /= nl;
      }
      if (d > max) { const s = max / d; const nx = Hx + (Ax - Hx) * s, ny = Hy + (Ay - Hy) * s, nz = Hz + (Az - Hz) * s; Bx += nx - Ax; By += ny - Ay; Bz += nz - Az; Ax = nx; Ay = ny; Az = nz; d = max; }
      const min = Math.abs(L1 - L2) * 1.02 + 0.02; const dd = Math.max(d, min), ux = (Ax - Hx) / d, uy = (Ay - Hy) / d, uz = (Az - Hz) / d, co = clamp((L1 * L1 + dd * dd - L2 * L2) / (2 * L1 * dd), -1, 1), si = Math.sqrt(1 - co * co), pd = kx * ux + ky * uy + kz * uz; let qx = kx - pd * ux, qy = ky - pd * uy, qz = kz - pd * uz; const ql = Math.hypot(qx, qy, qz) || 1; qx /= ql; qy /= ql; qz /= ql;
      const Kx = Hx + L1 * (ux * co + qx * si), Ky = Hy + L1 * (uy * co + qy * si), Kz = Hz + L1 * (uz * co + qz * si), X = Math.cos(fy * 0.5), Xz = -Math.sin(fy * 0.5), F = this.tmp;
      mulT(G[b[0]], frame(F, Kx - Hx, Ky - Hy, Kz - Hz, X, Xz), l.F0[0]); mulT(G[b[1]], frame(F, Ax - Kx, Ay - Ky, Az - Kz, X, Xz), l.F0[1]); mulT(G[b[2]], frame(F, Bx - Ax, By - Ay, Bz - Az, cf, -sf), l.F0[2]); mulT(G[b[3]], frame(F, tx, ty2, tz, cf, -sf), l.F0[3]);
      const put = (q, x, y, z) => { P[b[q]][0] = x; P[b[q]][1] = y; P[b[q]][2] = z; }; put(0, Hx, Hy, Hz); put(1, Kx, Ky, Kz); put(2, Ax, Ay, Az); put(3, Bx, By, Bz);
    });
    // the small arms of the T-rex
    for (const q of this.arms) { const pa = q.up ? S[2] : this.par[q.i], g = this.tmp, r = this.hr; const s = (q.up ? 0.16 : 0.22) * Math.sin(ph * 2 + q.s) * go - (c.jaw || 0) * (q.up ? 0.3 : 0.5) + breath * 0.03; about(g, 1, 0, 0, s * w); mul(G[q.i], G[pa], g); const v = app(this.v, G[pa], J[q.i][0] - J[pa][0], J[q.i][1] - J[pa][1], J[q.i][2] - J[pa][2]); P[q.i][0] = P[pa][0] + v[0]; P[q.i][1] = P[pa][1] + v[1]; P[q.i][2] = P[pa][2] + v[2]; }
    this.write(1 + breath * k.breath * w); this.place(dt, c); this.mouthAt(this.mouth);
  }
  /* where the whole thing stands, or lies: turned onto its side it rests on what sticks out furthest, head and tail sink to the floor */
  place(dt, c) {
    const r = this.roll = c.roll || 0, R = this.root; this.slide = c.slide || 0; this.lift = 0;
    if (r) {
      const sn = Math.sin(r), cs = Math.cos(r), ix = this.ix, at = (i, e) => { const p = this.P[i], j = this.J[i], v = app(this.v, this.G[i], e[0] - j[0], e[1] - j[1], e[2] - j[2]); return Math.min(p[0] * sn + p[1] * cs, (p[0] + v[0]) * sn + (p[1] + v[1]) * cs) - e[3] * 0.86; }, soft = i => i === ix.nk1 || i === ix.nk2 || i === ix.head || this.tail.includes(i);
      let low = 1e9, hd = 0, tl = 0; for (const [i, e] of this.capsules) { const y = at(i, e); if (!soft(i)) low = Math.min(low, y); else if (i === ix.head) hd = y; else if (i === this.tail[this.tail.length - 1]) tl = y; }
      this.lift = ((this.k.up || 0) * sm(0.7, 1.5, Math.abs(r)) - low) * sm(0, 0.7, Math.abs(r)); const q = c.limp > 0 ? ease(dt, 5) * sm(0.9, 1.4, Math.abs(r)) : 0, L = this.k.h; this.sagN = clamp(this.sagN + (hd + this.lift) / L * 0.8 * q, -0.3, 0.7); this.sagT = clamp(this.sagT + (tl + this.lift) / L * 0.6 * q, -0.3, 0.8);
    }
    R.rotation.set(0, c.yaw, r); R.position.set(c.pos[0] + this.slide * Math.cos(c.yaw), c.pos[1] + this.lift, c.pos[2] - this.slide * Math.sin(c.yaw));
  }
  /* what stops you while it lies there: upright boxes along its body { x, z, w, d, y, h, a }. Low enough to jump onto the legs, the neck
     or the tail and from there onto the back, so that nobody is ever shut in behind it */
  solids(c) {
    const sn = Math.sin(this.roll), cs = Math.cos(this.roll), cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), out = [], ix = this.ix, limb = i => i === ix.nk1 || i === ix.nk2 || i === ix.head || i === ix.jaw || this.tail.includes(i) || this.legs.some(l => l.b.indexOf(i) > 0), w = (x, y, z) => { const X = x * cs - y * sn + this.slide; return [c.pos[0] + X * cy + z * sy, x * sn + y * cs + this.lift, c.pos[2] - X * sy + z * cy]; };
    for (const [i, e] of this.capsules) {
      const R = e[3], p = this.P[i], j = this.J[i], v = app(this.v, this.G[i], e[0] - j[0], e[1] - j[1], e[2] - j[2]), a = w(p[0], p[1], p[2]), b = w(p[0] + v[0], p[1] + v[1], p[2] + v[2]), top = Math.min(Math.max(a[1], b[1]) + R * 0.85, limb(i) ? 1.35 : 2.9); if (R < 0.2 || top < 0.5) continue;
      const dx = b[0] - a[0], dz = b[2] - a[2]; out.push({ x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, w: Math.hypot(dx, dz) + R * 1.3, d: R * 1.6, y: c.pos[1], h: top, a: Math.atan2(dz, dx) / RAD });
    }
    return out;
  }
  /* how far a point in the world is from its skin */
  near(o) {
    const r = this.root, cy = Math.cos(r.rotation.y), sy = Math.sin(r.rotation.y), dx = o.x - r.position.x, dz = o.z - r.position.z, x = dx * cy - dz * sy, y = o.y - r.position.y, z = dx * sy + dz * cy; let best = 1e9;
    for (const [i, e] of this.capsules) { const p = this.P[i], j = this.J[i], v = app(this.v, this.G[i], e[0] - j[0], e[1] - j[1], e[2] - j[2]), a = x - p[0], b = y - p[1], c = z - p[2], s = clamp((a * v[0] + b * v[1] + c * v[2]) / (v[0] * v[0] + v[1] * v[1] + v[2] * v[2] || 1), 0, 1); best = Math.min(best, Math.hypot(a - v[0] * s, b - v[1] * s, c - v[2] * s) - e[3]); }
    return Math.max(0, best);
  }
  write(chest) {
    const b = this.sk.boneMatrices, { G, P, J } = this, s1 = this.S[1], s2 = this.S[2];
    for (let i = 0; i < this.n; i++) {
      const g = G[i], p = P[i], j = J[i], o = i * 16, k = i === s1 || i === s2 ? chest : 1;   // breathing: the ribs widen a little
      b[o] = g[0] * k; b[o + 1] = g[3] * k; b[o + 2] = g[6] * k; b[o + 4] = g[1] * k; b[o + 5] = g[4] * k; b[o + 6] = g[7] * k; b[o + 8] = g[2] * k; b[o + 9] = g[5] * k; b[o + 10] = g[8] * k;
      b[o + 12] = p[0] - (g[0] * j[0] + g[1] * j[1] + g[2] * j[2]) * k; b[o + 13] = p[1] - (g[3] * j[0] + g[4] * j[1] + g[5] * j[2]) * k; b[o + 14] = p[2] - (g[6] * j[0] + g[7] * j[1] + g[8] * j[2]) * k;
    }
  }
  /* how far ahead of the middle of its body the mouth is when it bites at height y, and the highest place it can bite (measured with
     the skeleton itself: a goal far ahead at every 0.75 m) */
  reachAt(y) { const a = this.k.bite, i = clamp(y / 0.75, 0, a.length - 1.001), k = i | 0; return lerp(a[k], a[k + 1], i - k); }
  get top() { return this.k.high; }
  /* first point where a bullet meets it (o, d in the world, d of length 1), or -1 */
  ray(o, d, max) {
    const r = this.root, c = this.d.g.boundingSphere, bx = r.position.x - o[0], by = r.position.y + c.center.y - o[1], bz = r.position.z - o[2], t = clamp(bx * d[0] + by * d[1] + bz * d[2], 0, max); if (Math.hypot(bx - d[0] * t, by - d[1] * t, bz - d[2] * t) > c.radius) return -1;
    const cy = Math.cos(r.rotation.y), sy = Math.sin(r.rotation.y), ox = -bx * cy + bz * sy, oy = o[1] - r.position.y, oz = -bx * sy - bz * cy, dx = d[0] * cy - d[2] * sy, dy = d[1], dz = d[0] * sy + d[2] * cy; let best = -1;
    for (const [i, e] of this.capsules) {
      const p = this.P[i], j = this.J[i], v = app(this.v, this.G[i], e[0] - j[0], e[1] - j[1], e[2] - j[2]), R = e[3], L2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2], wx = ox - p[0], wy = oy - p[1], wz = oz - p[2], bb = dx * v[0] + dy * v[1] + dz * v[2], dd = dx * wx + dy * wy + dz * wz, ee = v[0] * wx + v[1] * wy + v[2] * wz, den = L2 - bb * bb;
      let s = den > 1e-6 ? clamp((ee - bb * dd) / den, 0, 1) : 0, q = s * bb - dd; if (q < 0) q = 0; const cx = wx + dx * q - v[0] * s, cyy = wy + dy * q - v[1] * s, cz = wz + dz * q - v[2] * s, D2 = cx * cx + cyy * cyy + cz * cz; if (D2 > R * R) continue;
      const hit = Math.max(0, q - Math.sqrt(R * R - D2)); if (hit < max && (best < 0 || hit < best)) { best = hit; this.hitBone = i; }
    }
    return best;
  }
}

let loading = null;
window.VB_BEASTRIG = {
  KIND, Beast,
  /* the file and the two pictures; tries again until they are there */
  load(dir, inflate) {
    if (loading) return loading;
    const tex = n => new Promise((ok, no) => new T.TextureLoader().load(dir + n + '.jpg', t => { t.flipY = false; t.anisotropy = 4; t.needsUpdate = true; ok(t); }, undefined, no));
    const go = n => Promise.all([fetch(dir + 'beasts.json').then(r => { if (!r.ok) throw new Error('beasts ' + r.status); return r.json(); }).then(j => Promise.resolve(inflate(j)).then(u => parse(j, u))), tex('rex'), tex('zoo')]).catch(e => { console.warn('beasts', e); return new Promise(ok => setTimeout(ok, Math.min(2000 * n, 10000))).then(() => go(n + 1)); });
    return (loading = go(1).then(([kinds, rex, zoo]) => ({ kinds, rex, zoo })));
  },
};
})();
