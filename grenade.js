/* VIER BRÜDER hand grenades: the model, the flight, the blast, and how the bots use and dodge them.
   Numbers to tweak (how many per life, fuse, damage, reach) are in content.js under `grenade`.
   Every phone works out the same flight from the same start (position and speed, sent once), because it runs in fixed
   steps against the map's colliders with nothing random in it. Only the thrower's phone hands out the damage.
   game.js calls init() once with the few engine functions this file needs. */
(() => {
'use strict';
const T = window.THREE, CH = window.VB_CHARS;
if (!T) return;
const V3 = T.Vector3, Q = T.Quaternion;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, rnd = (a, b) => a + Math.random() * (b - a), r2 = v => Math.round(v * 100) / 100;
const CFG = Object.assign({ perLife: 2, fuse: 2.8, dmg: 150, splash: 7, speed: 19, gravity: 14 }, (window.VB_CONTENT || {}).grenade);
const RB = 0.042, H = 1 / 120, SIZE = 1.3;      // collision radius, one step of the flight, drawn a little over life size
const WIND = 0.42, SWING = 0.62, LET = 0.25;    // seconds to wind up, seconds for the throw, and the part of the throw where it leaves the hand
let G = null;

/* ---------------- the model: an M67 (metres, fuze up, lever on the -Z side) ---------------- */
function bodyTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#59603c'; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 2600; i++) { const v = Math.random(); g.fillStyle = v < 0.5 ? `rgba(30,32,18,${v * 0.16})` : `rgba(150,152,110,${(v - 0.5) * 0.16})`; g.beginPath(); g.ellipse(Math.random() * 1024, Math.random() * 512, 1 + Math.random() * 14, 1 + Math.random() * 7, Math.random() * 3, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(26,27,16,.55)'; g.fillRect(0, 252, 1024, 3); g.fillStyle = 'rgba(150,150,112,.35)'; g.fillRect(0, 255, 1024, 2);   // the weld round the middle
  g.fillStyle = '#d2b63c'; g.textAlign = 'center';
  for (const x of [256, 768]) {
    g.font = 'bold 44px "Arial Narrow", Arial, sans-serif'; g.fillText('GRENADE', x, 172); g.fillText('HAND FRAG', x, 218);
    g.font = 'bold 40px "Arial Narrow", Arial, sans-serif'; g.fillText('DELAY M67', x, 300); g.font = 'bold 30px "Arial Narrow", Arial, sans-serif'; g.fillText('COMP B', x, 340);
  }
  // paint worn off by the pouch: small bright scuffs with a dark edge, over the lettering too
  for (let i = 0; i < 90; i++) { const x = Math.random() * 1024, y = 40 + Math.random() * 430, w = 1 + Math.random() * 7, h = 0.6 + Math.random() * 2.4, a = Math.random() * 3; g.fillStyle = 'rgba(28,28,18,.55)'; g.beginPath(); g.ellipse(x, y + 0.8, w + 1, h + 1, a, 0, 7); g.fill(); g.fillStyle = `rgba(158,156,140,${0.35 + Math.random() * 0.4})`; g.beginPath(); g.ellipse(x, y, w, h, a, 0, 7); g.fill(); }
  const t = new T.CanvasTexture(c); t.wrapS = T.RepeatWrapping; t.anisotropy = 4; return t;
}
const lathe = (pts, n) => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), n);
function leverGeo() {   // a bent strip of sheet steel: over the fuze, then down along the body
  const path = [[0.007, 0.0545, 0.012], [-0.004, 0.0555, 0.013], [-0.013, 0.0545, 0.014], [-0.021, 0.0495, 0.0145], [-0.0265, 0.042, 0.015]];
  for (let a = 38; a >= -38; a -= 9.5) { const k = a * Math.PI / 180; path.push([-Math.cos(k) * 0.0362, Math.sin(k) * 0.0362, 0.0155 - 0.003 * (38 - a) / 76]); }
  path.push([-0.0315, -0.0265, 0.012]);
  const P = [], I = [], th = 0.0014, n = path.length;
  path.forEach(([z, y, w], i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], tz = b[0] - a[0], ty = b[1] - a[1], L = Math.sqrt(tz * tz + ty * ty) || 1, nz = ty / L, ny = -tz / L;   // outward
    for (const [x, o] of [[-w / 2, -0.0012], [0, 0], [w / 2, -0.0012], [w / 2, -0.0012 - th], [0, -th], [-w / 2, -0.0012 - th]]) P.push(x, y - ny * o * -1, z + nz * o);
  });
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 6; k++) { const a = i * 6 + k, b = i * 6 + (k + 1) % 6, c = a + 6, d = b + 6; I.push(a, c, b, b, c, d); }
  for (const s of [0, (n - 1) * 6]) I.push(s, s + 1, s + 4, s, s + 4, s + 5, s + 1, s + 2, s + 3, s + 1, s + 3, s + 4);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I);
  const f = g.toNonIndexed(); f.computeVertexNormals(); return f;
}
let geo = null, mats = null;
function parts() {
  if (geo) return;
  const body = []; for (let i = 0; i <= 26; i++) { const a = -Math.PI / 2 + Math.PI * i / 26 * 0.955, seam = Math.abs(a) < 0.06 ? 0.0006 : 0; body.push([Math.max(0.0001, Math.cos(a) * (0.032 + seam)), Math.sin(a) * (0.032 + seam)]); }
  geo = {
    body: lathe(body, 36),
    fuze: lathe([[0.0001, 0.0555], [0.008, 0.0555], [0.0102, 0.0535], [0.0102, 0.0495], [0.0126, 0.0485], [0.0126, 0.0375], [0.0112, 0.0362], [0.0135, 0.035], [0.0135, 0.0318], [0.012, 0.0295]].reverse(), 20),
    pin: new T.CylinderGeometry(0.0011, 0.0011, 0.038, 6).rotateZ(Math.PI / 2).translate(0.002, 0.0455, 0.0085),
    ring: new T.TorusGeometry(0.0138, 0.0011, 6, 26).rotateY(0.35).translate(0.0245, 0.0345, 0.0085),
    lever: leverGeo(),
  };
}
function makeMats() {
  const tone = CH && CH.tone || 0.55, add = (m, env) => { m.color.multiplyScalar(tone); return CH && CH.addMaterial ? CH.addMaterial(m, env) : m; };
  mats = {
    body: add(new T.MeshStandardMaterial({ name: 'nade_body', map: bodyTexture(), roughness: 0.52, metalness: 0.15 }), 0.6),
    metal: add(new T.MeshStandardMaterial({ name: 'nade_metal', color: '#a3a49b', roughness: 0.36, metalness: 0.75 }), 1.1),
    lever: add(new T.MeshStandardMaterial({ name: 'nade_lever', color: '#5b6240', roughness: 0.48, metalness: 0.3 }), 0.7),
  };
}
makeMats();   // now, so the Kid's Room can repaint them with everything else
const tint = (m, e) => { if (window.VB_WORLD && VB_WORLD.tint) VB_WORLD.tint(m, e); };   // the Toy Room's team colours
/* one grenade; pin and lever can be hidden (pulled, flown off) */
function make(size = 1) {
  parts();
  const g = new T.Group(), add = (k, m) => { const me = new T.Mesh(geo[k], m); me.castShadow = true; g.add(me); return me; };
  add('body', mats.body); add('fuze', mats.metal);
  const ring = add('ring', mats.metal), pin = add('pin', mats.metal), lever = add('lever', mats.lever);
  g.scale.setScalar(size);
  g.userData = { show(armed, spoon) { ring.visible = pin.visible = !armed; lever.visible = spoon; } };
  return g;
}

/* ---------------- flight ---------------- */
// first thing a small ball moving from p along d (length L) touches: { t, n: outward normal }
const _hit = { t: 0, x: 0, y: 0, z: 0, deep: 0 };
function sweepBox(p, d, b, L) {
  const o = b.o; let px = p.x, pz = p.z, dx = d.x, dz = d.z, x0, x1, z0, z1;
  const y0 = b.mn[1] - RB, y1 = b.mx[1] + RB;
  if (o) {
    const qx = p.x - o.x, qz = p.z - o.z; px = qx * o.c + qz * o.s; pz = -qx * o.s + qz * o.c;
    dx = d.x * o.c + d.z * o.s; dz = -d.x * o.s + d.z * o.c; x0 = -o.hx - RB; x1 = o.hx + RB; z0 = -o.hz - RB; z1 = o.hz + RB;
  } else { x0 = b.mn[0] - RB; x1 = b.mx[0] + RB; z0 = b.mn[2] - RB; z1 = b.mx[2] + RB; }
  const A = [[px, dx, x0, x1], [p.y, d.y, y0, y1], [pz, dz, z0, z1]];
  let t0 = -1e9, t1 = 1e9, ax = -1, sg = 0;
  for (let i = 0; i < 3; i++) {
    const [q, v, lo, hi] = A[i];
    if (v > -1e-9 && v < 1e-9) { if (q <= lo || q >= hi) return false; continue; }
    let a = (lo - q) / v, c = (hi - q) / v, s = -1; if (a > c) { const w = a; a = c; c = w; s = 1; }
    if (a > t0) { t0 = a; ax = i; sg = s; } if (c < t1) t1 = c;
  }
  if (t0 > t1 || t1 <= 1e-6 || t0 > L) return false;
  let deep = 0;
  if (t0 < 0) {   // already inside: out through the nearest face
    const D = [px - x0, x1 - px, p.y - y0, y1 - p.y, pz - z0, z1 - pz]; let k = 0; for (let i = 1; i < 6; i++) if (D[i] < D[k]) k = i;
    ax = k >> 1; sg = k & 1 ? 1 : -1; deep = D[k]; t0 = 0;
  }
  const nx = ax === 0 ? sg : 0, nz = ax === 2 ? sg : 0;
  _hit.t = t0; _hit.deep = deep; _hit.y = ax === 1 ? sg : 0;
  if (o) { _hit.x = nx * o.c - nz * o.s; _hit.z = nx * o.s + nz * o.c; } else { _hit.x = nx; _hit.z = nz; }
  return true;
}
const sqrt = Math.sqrt, _d = new V3(), _n = new V3();
/* a body in flight: p position, v speed, boxes the colliders it can meet. onHit(speed, soft) is told about every knock */
function bounce(b, n, soft, onHit) {
  const vn = b.v.x * n.x + b.v.y * n.y + b.v.z * n.z; if (vn >= 0) return;
  const hit = -vn, roll = hit < 0.6, e = roll ? 0 : soft ? 0.14 : 0.36, mu = roll ? (soft ? 0.62 : 0.2) : soft ? 0.75 : 0.32;
  let x = b.v.x - n.x * vn, y = b.v.y - n.y * vn, z = b.v.z - n.z * vn;
  const s = sqrt(x * x + y * y + z * z), k = s > 1e-6 ? Math.max(0, 1 - mu * (1 + e) * hit / s) : 0;
  b.v.set(x * k + n.x * hit * e, y * k + n.y * hit * e, z * k + n.z * hit * e);
  if (n.y > 0.6) { b.down = true; if (sqrt(b.v.x * b.v.x + b.v.y * b.v.y + b.v.z * b.v.z) < 0.07) b.still++; }
  if (!roll && onHit) onHit(hit, soft);
}
// sand, snow and grass swallow the bounce; asked again only after the grenade has moved a little
function softAt(b) {
  const x = b.p.x - b.sx, y = b.p.y - b.sy, z = b.p.z - b.sz;
  if (!(x * x + y * y + z * z < 0.04)) { b.sx = b.p.x; b.sy = b.p.y; b.sz = b.p.z; b.sf = G.soft(b.p.x, b.p.y, b.p.z); }
  return b.sf;
}
function step(b, onHit) {
  if (b.still > 6) return;
  const ox = b.p.x, oy = b.p.y, oz = b.p.z;
  const w = G.waterAt(b.p.x, b.p.z), wet = !!w && b.p.y < w.surf;
  if (wet && !b.wet && onHit) onHit(-1, false, w);   // into the pool
  b.wet = wet; b.down = false;
  b.v.y -= CFG.gravity * H * (wet ? 0.45 : 1); if (wet) b.v.multiplyScalar(0.965);
  // every tenth of a second, pick the colliders it could touch before the next pick
  if (--b.pick < 0) { b.pick = 11; const m = 0.6 + 0.1 * sqrt(b.v.x * b.v.x + b.v.z * b.v.z), x = b.p.x, z = b.p.z; b.near = b.boxes.filter(c => c.mx[0] > x - m && c.mn[0] < x + m && c.mx[2] > z - m && c.mn[2] < z + m && (!c.heli || G.world.boxes.includes(c))); }   // the helicopter may have taken off
  let rem = H;
  for (let k = 0; k < 4 && rem > 1e-7; k++) {
    const sp = sqrt(b.v.x * b.v.x + b.v.y * b.v.y + b.v.z * b.v.z), L = sp * rem; if (L < 1e-7) break;
    _d.set(b.v.x / sp, b.v.y / sp, b.v.z / sp);
    let t = L + 1e-9, deep = 0, hit = false, top = 0;
    const x0 = Math.min(b.p.x, b.p.x + _d.x * L) - RB, x1 = Math.max(b.p.x, b.p.x + _d.x * L) + RB, z0 = Math.min(b.p.z, b.p.z + _d.z * L) - RB, z1 = Math.max(b.p.z, b.p.z + _d.z * L) + RB;
    for (const c of b.near) {
      if (x1 < c.mn[0] || x0 > c.mx[0] || z1 < c.mn[2] || z0 > c.mx[2]) continue;
      if (!sweepBox(b.p, _d, c, L)) continue;
      if (_hit.t < t || (_hit.deep > 0 && _hit.deep > deep)) { t = _hit.t; deep = _hit.deep; _n.set(_hit.x, _hit.y, _hit.z); hit = true; top = c.mx[1]; }
    }
    if (!hit) { b.p.addScaledVector(_d, L); rem = 0; }
    else {
      b.p.addScaledVector(_d, t).addScaledVector(_n, deep + 1e-4); rem *= 1 - t / L; if (deep > 0.05) b.pick = 0;
      bounce(b, _n, _n.y > 0.6 && top < G.groundY(b.p.x, b.p.z) + 0.03 && softAt(b), onHit);
    }
  }
  let fl = (w ? w.floor : G.groundY(b.p.x, b.p.z)) + RB;
  if (b.p.y < fl && fl > -900) {
    _n.set(0, 1, 0);
    if (!w && G.world.terr) {
      const q = 0.12, gx = G.groundY(b.p.x + q, b.p.z) - G.groundY(b.p.x - q, b.p.z), gz = G.groundY(b.p.x, b.p.z + q) - G.groundY(b.p.x, b.p.z - q), g2 = gx * gx + gz * gz, ok = g2 < 400;
      if (oy < fl - 0.3 || (ok && g2 > 0.15)) {   // steeper than 58 degrees, or met from below: a wall of ice or rock, never a way up
        b.p.x = ox; b.p.z = oz;
        if (ok && g2 > 1e-4) { const k = 1 / sqrt(g2); _n.set(-gx * k, 0, -gz * k); bounce(b, _n, false, onHit); _n.set(0, 1, 0); } else { b.v.x *= -0.3; b.v.z *= -0.3; }
        fl = G.groundY(ox, oz) + RB; if (b.p.y >= fl || oy < fl - 0.3) return;
      } else if (ok) { _n.set(-gx, 2 * q, -gz); _n.multiplyScalar(1 / sqrt(_n.x * _n.x + _n.y * _n.y + _n.z * _n.z)); }
    }
    b.p.y = fl; bounce(b, _n, !w && softAt(b), onHit);
  }
}
// colliders within reach of a flight that starts at p with speed v
function reachable(p, v) {
  const r = 2 + sqrt(v.x * v.x + v.z * v.z) * CFG.fuse;
  return G.world.boxes.filter(b => b.mx[0] > p.x - r && b.mn[0] < p.x + r && b.mx[2] > p.z - r && b.mn[2] < p.z + r && !(b.heli && within(b, p)));
}
// thrown from inside the parked helicopter: out through the open door
function within(b, p) {
  let x = p.x - (b.mn[0] + b.mx[0]) / 2, z = p.z - (b.mn[2] + b.mx[2]) / 2, hx = (b.mx[0] - b.mn[0]) / 2, hz = (b.mx[2] - b.mn[2]) / 2;
  if (b.o) { const qx = p.x - b.o.x, qz = p.z - b.o.z; x = qx * b.o.c + qz * b.o.s; z = -qx * b.o.s + qz * b.o.c; hx = b.o.hx; hz = b.o.hz; }
  return Math.abs(x) < hx + RB && Math.abs(z) < hz + RB && p.y > b.mn[1] - RB && p.y < b.mx[1] + RB;
}
const body = (p, v) => ({ p: p.clone(), v: v.clone(), boxes: reachable(p, v), pick: 0, near: null, still: 0, wet: false, down: false, sx: 1e9, sy: 0, sz: 0, sf: false });
/* where a throw would go. pts: a point every 1/24 s until the second knock; end: where it lies when it goes off (not worked out if brief) */
function predict(p, v, brief) {
  const b = body(p, v), pts = [b.p.clone()]; let knocks = 0, first = null;
  const n = Math.round(CFG.fuse / H);
  for (let i = 1; i <= n; i++) {
    step(b, () => { knocks++; if (!first) first = b.p.clone(); });
    if (knocks < 2 && i % 5 === 0) pts.push(b.p.clone());
    if (b.still > 6 || b.p.y < -60 || (brief && knocks > 1)) break;
  }
  return { pts, first, end: b.p };
}

/* ---------------- live grenades ---------------- */
const live = [];
let seq = 0;
/* p, v: where it leaves the hand and how fast (rounded, so every phone starts from the same numbers); local: this phone deals the damage;
   age: how long ago it was thrown, when word of it came late */
function launch(owner, p, v, local, age) {
  const b = body(p, v), m = make(SIZE); m.userData.show(true, false); tint(m, owner); m.position.copy(p); m.quaternion.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), 1).normalize(); G.scene.add(m);
  Object.assign(b, { owner, local, m, t: 0, acc: 0, id: ++seq, at: performance.now() / 1000 - (age || 0), spin: new V3(rnd(-1, 1), rnd(-0.4, 0.4), rnd(-1, 1)).normalize(), rate: rnd(9, 14), clinkT: 0 });
  b.team = owner.team;
  live.push(b); lever(p, v, owner);
  G.SFX.at('nade_lever', p, 0.5); return b;
}
// the safety lever springs off and tumbles away
function lever(p, v, owner) {
  const m = new T.Mesh(geo.lever, mats.lever); tint(m, owner); m.scale.setScalar(SIZE); m.position.copy(p); G.scene.add(m);
  bits.push({ m, v: new V3(v.x * 0.35 + rnd(-1, 1), v.y * 0.3 + rnd(1.6, 2.6), v.z * 0.35 + rnd(-1, 1)), ax: new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), t: 0, y0: p.y - 6 });
}
const bits = [], _q = new Q(), _ax = new V3();
function stepBits(dt) {
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i]; b.t += dt;
    if (!b.lie) {
      b.v.y -= CFG.gravity * dt; b.m.position.addScaledVector(b.v, dt); _q.setFromAxisAngle(b.ax, 17 * dt); b.m.quaternion.premultiply(_q);
      const fl = G.supportY(b.m.position.x, b.m.position.z, b.m.position.y) + 0.01; if (b.m.position.y < fl) { b.m.position.y = fl; b.lie = true; if (fl < -900) b.t = 9; }
    }
    if (b.t > 4) { G.scene.remove(b.m); bits.splice(i, 1); }
  }
}
function knock(b, speed, soft, water) {
  if (water) { G.splash(new V3(b.p.x, water.surf + 0.02, b.p.z), 0.45); return; }
  if (speed < 0.9 || b.t < b.clinkT) return; b.clinkT = b.t + 0.05;
  const v = clamp(speed / 9, 0.12, 1);
  G.SFX.at(soft ? 'nade_thud' : 'nade_clink', b.p, (soft ? 0.7 : 0.62) * v, { jit: 0.08 });
  b.rate = clamp(speed * 2.2, 4, 18); b.spin.set(rnd(-1, 1), rnd(-0.6, 0.6), rnd(-1, 1)).normalize();
  if (speed > 3 && G.near(b.p, 30)) G.puff(b.p.clone(), dustOf(b.p), 0.13, 0.4, 0.5);
}
function update(dt) {
  const real = G.online(), t = performance.now() / 1000;
  for (let i = live.length - 1; i >= 0; i--) {
    const b = live[i], due = t - b.at - CFG.fuse;
    // online the fuse burns in real time, so it goes off together on every phone, slow ones too. A phone that was away comes back too late to do harm
    const d = real ? Math.max(0, Math.min(t - b.at, CFG.fuse) - b.t) : dt; b.t += d; b.acc += d; if (real && due > 0.7) b.local = false;
    while (b.acc >= H) { b.acc -= H; step(b, (s, soft, w) => { if (b.land == null) b.land = b.t; knock(b, s, soft, w); }); }
    b.m.position.copy(b.p);
    const sp = sqrt(b.v.x * b.v.x + b.v.z * b.v.z);
    if (b.down) { if (sp > 0.05) { _ax.set(b.v.z, 0, -b.v.x).multiplyScalar(1 / sp); _q.setFromAxisAngle(_ax, sp / RB * dt); b.m.quaternion.premultiply(_q); } }   // rolls the way it moves
    else if (b.still < 6) { _q.setFromAxisAngle(b.spin, b.rate * dt); b.m.quaternion.premultiply(_q); }
    if (b.p.y < -60) { G.scene.remove(b.m); live.splice(i, 1); continue; }   // over the cliff
    if (b.t >= CFG.fuse - 1e-6) { G.scene.remove(b.m); live.splice(i, 1); blast(b); }
  }
  stepBits(dt); stepFx(dt);
}
function clear() {
  live.forEach(b => G.scene.remove(b.m)); live.length = 0; bits.forEach(b => G.scene.remove(b.m)); bits.length = 0;
  while (parts2.length) endBurst(parts2.pop()); marks.forEach(m => { G.scene.remove(m.m); m.m.material.dispose(); }); marks.length = 0; shakeV = 0; arc(null);
}

/* ---------------- the blast ---------------- */
function blast(b) {
  const p = b.p.clone(), w = G.waterAt(p.x, p.z), wet = !!w && p.y < w.surf - 0.1;
  G.SFX.boom(p);
  if (wet) { G.splash(new V3(p.x, w.surf + 0.02, p.z), 1.5); } else explosion(p);
  const me = G.me(); if (me) { const d = me.pos.distanceTo(p); if (d < 18) shakeV = Math.min(1, shakeV + Math.pow(1 - d / 18, 1.6)); }
  if (b.local) hurt(b, p);
}
/* damage falls off with distance and needs a clear line from the blast to the body: whoever is behind cover is safe */
function exposed(e, p) {
  const o = [p.x, p.y + Math.max(0, Math.min(0.12, G.rayWorld([p.x, p.y, p.z], [0, 1, 0], 0.2) - 0.03)), p.z], h = G.tallOf(e); let k = 0;
  for (const [f, w] of [[0.88, 0.3], [0.6, 0.45], [0.18, 0.25]]) {
    const dx = e.pos.x - o[0], dy = e.pos.y + h * f - o[1], dz = e.pos.z - o[2], L = sqrt(dx * dx + dy * dy + dz * dz);
    if (L < 0.4 || G.rayWorld(o, [dx / L, dy / L, dz / L], L) >= L - 0.3) k += w;
  }
  return k > 0 ? 0.35 + 0.65 * k : 0;
}
function damageAt(e, p) {
  const dx = e.pos.x - p.x, dz = e.pos.z - p.z, h = G.tallOf(e), dy = Math.max(0, e.pos.y + h * 0.25 - p.y, p.y - e.pos.y - h), d = sqrt(dx * dx + dy * dy + dz * dz);
  if (d >= CFG.splash) return 0;
  return CFG.dmg * Math.pow(1 - d / CFG.splash, 1.15) * exposed(e, p);
}
function hurt(b, p) {
  if (window.VB_HELI && VB_HELI.blast) VB_HELI.blast(p, CFG.splash, CFG.dmg, b.owner);
  if (window.VB_BEASTS) VB_BEASTS.blast(p, CFG.splash, CFG.dmg, b.owner);
  for (const e of G.ents.slice()) { if (e.dead) continue; const d = damageAt(e, p); if (d >= 1) G.damageEnt(e, d, b.owner, false, p, 'nade'); }
}

/* what it looks like: a hard flash, a short fireball, stones and sparks, a ring of dust and a column of smoke that hangs in the air */
const DUST = { sand: '#c2a676', snow: '#e9eef3', grass: '#7a6b4e', hard: '#8d877e' };
const dustOf = p => DUST[G.soft(p.x, p.y, p.z) ? G.world.map.step || 'grass' : 'hard'];
const smokeTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  for (let i = 0; i < 46; i++) { const a = Math.random() * 6.283, r = Math.pow(Math.random(), 0.7) * 34, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, s = 10 + Math.random() * 17, v = 175 + Math.random() * 80 | 0, gr = g.createRadialGradient(x, y - s * 0.25, 0, x, y, s); gr.addColorStop(0, `rgba(${v},${v},${v},.4)`); gr.addColorStop(1, `rgba(${v - 50},${v - 50},${v - 50},0)`); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  return new T.CanvasTexture(c);
})();
const flashTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.translate(64, 64);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 60); gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.25, 'rgba(255,214,130,.9)'); gr.addColorStop(0.6, 'rgba(255,120,30,.3)'); gr.addColorStop(1, 'rgba(255,80,10,0)'); g.fillStyle = gr; g.fillRect(-64, -64, 128, 128);
  for (let i = 0; i < 17; i++) { g.save(); g.rotate(i * 6.283 / 17 + Math.random() * 0.3); const L = 34 + Math.random() * 28, q = g.createLinearGradient(0, 0, L, 0); q.addColorStop(0, 'rgba(255,240,200,.9)'); q.addColorStop(1, 'rgba(255,150,50,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, -3.4); g.lineTo(L, 0); g.lineTo(0, 3.4); g.fill(); g.restore(); }
  return new T.CanvasTexture(c);
})();
const scorchTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.translate(64, 64);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 46); gr.addColorStop(0, 'rgba(255,255,255,.92)'); gr.addColorStop(0.45, 'rgba(255,255,255,.62)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(-64, -64, 128, 128);
  for (let i = 0; i < 46; i++) { g.save(); g.rotate(Math.random() * 6.283); const L = 26 + Math.random() * 36, q = g.createLinearGradient(8, 0, L, 0); q.addColorStop(0, 'rgba(255,255,255,.4)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(8, -2.5); g.lineTo(L, 0); g.lineTo(8, 2.5); g.fill(); g.restore(); }
  return new T.CanvasTexture(c);
})();
const parts2 = [], marks = [], stoneGeo = new T.DodecahedronGeometry(1, 0), discGeo = new T.CircleGeometry(1, 28).rotateX(-Math.PI / 2), ringGeo = new T.RingGeometry(0.55, 1, 40).rotateX(-Math.PI / 2);
const _m = new T.Matrix4(), _s = new V3(), _p = new V3();
const STONES = 18, SPARKS = 22;
let shakeV = 0;
function sprite(tex, col, p, size, life, o) {
  const m = new T.Sprite(new T.SpriteMaterial({ map: tex, color: col, transparent: true, opacity: o.op, depthWrite: false, depthTest: !o.over, blending: o.add ? T.AdditiveBlending : T.NormalBlending, rotation: Math.random() * 6.28 }));
  m.position.copy(p); m.scale.setScalar(size); m.renderOrder = o.add ? 4 : 3; G.scene.add(m);
  return Object.assign({ m, t: -(o.wait || 0), life, size, grow: 1.6, v: new V3(), turn: rnd(-0.5, 0.5), drag: 2.5 }, o);
}
function explosion(p) {
  const dust = dustOf(p), fl = G.supportY(p.x, p.z, p.y), up = p.clone(); up.y = Math.max(p.y, fl) + 0.25;
  const B = { t: 0, sp: [], y0: fl };
  // in plain sight the fire is drawn over the ground, or the floor would cut it off in a straight line
  const c = G.camera.position, dx = up.x - c.x, dy = up.y + 0.2 - c.y, dz = up.z - c.z, far = sqrt(dx * dx + dy * dy + dz * dz), over = far > 0.5 && G.rayWorld([c.x, c.y, c.z], [dx / far, dy / far, dz / far], far) > far - 0.25;
  B.sp.push(sprite(flashTex, '#fff2d0', up.clone().add(new V3(0, 0.35, 0)), 6.5, 0.12, { op: 1, add: true, over, grow: 0.5 }));
  for (let i = 0; i < 5; i++) { const a = i * 1.257 + rnd(-0.4, 0.4); B.sp.push(sprite(smokeTex, i % 2 ? '#ff9a38' : '#ffc766', up.clone().add(new V3(Math.cos(a) * 0.4, rnd(0, 0.7), Math.sin(a) * 0.4)), rnd(1.5, 2.2), rnd(0.2, 0.34), { op: 0.95, add: true, over, grow: 1.1, v: new V3(Math.cos(a) * 4, rnd(1.5, 4.5), Math.sin(a) * 4), drag: 6 })); }
  // dirt thrown up: low and wide in the colour of the ground, then the dark smoke of the charge climbing through it
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + rnd(-0.3, 0.3), s = rnd(4, 7); B.sp.push(sprite(smokeTex, dust, up.clone().add(new V3(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5)), rnd(1.3, 1.9), rnd(1.1, 1.7), { op: 0.8, grow: 1.5, v: new V3(Math.cos(a) * s, rnd(0.8, 2.6), Math.sin(a) * s), drag: 3.6 })); }
  for (let i = 0; i < 5; i++) B.sp.push(sprite(smokeTex, i < 2 ? '#3a3732' : '#5a564f', up.clone().add(new V3(rnd(-0.4, 0.4), 0.3 + i * 0.35, rnd(-0.4, 0.4))), rnd(1.6, 2.2), rnd(1.9, 3.0), { op: 0.78, grow: 1.7, v: new V3(rnd(-0.6, 0.6), 1.6 + i * 0.75, rnd(-0.6, 0.6)), drag: 1.5, wait: 0.03 }));
  // stones and glowing splinters, one draw each
  B.st = new T.InstancedMesh(stoneGeo, new T.MeshLambertMaterial({ color: new T.Color(dust).multiplyScalar(0.55) }), STONES); B.st.frustumCulled = false; B.sv = [];
  for (let i = 0; i < STONES; i++) { const a = Math.random() * 6.283, e = rnd(0.5, 1.4), s = rnd(4, 11); B.sv.push({ p: up.clone(), v: new V3(Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(a) * Math.cos(e) * s), r: rnd(0.012, 0.045), q: new Q(), ax: new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize() }); }
  const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(SPARKS * 6), 3));
  B.ln = new T.LineSegments(lg, new T.LineBasicMaterial({ color: '#ffd68a', transparent: true, blending: T.AdditiveBlending, depthWrite: false })); B.ln.frustumCulled = false; B.lv = [];
  for (let i = 0; i < SPARKS; i++) { const a = Math.random() * 6.283, e = rnd(-0.05, 1.3), s = rnd(14, 34); B.lv.push({ p: up.clone(), v: new V3(Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(a) * Math.cos(e) * s) }); }
  G.scene.add(B.st); G.scene.add(B.ln);
  const flat = p.y - fl < 0.6, n = flat ? groundNormal(p, fl) : null;
  if (flat) {
    B.rg = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color: dust, transparent: true, opacity: 0.5, depthWrite: false })); B.rg.position.set(p.x, fl + 0.06, p.z); B.rg.quaternion.setFromUnitVectors(new V3(0, 1, 0), n); G.scene.add(B.rg);
    const room = Math.min(1.15, edgeRoom(p.x, p.z, fl, n));
    if (room > 0.35) {
      const m = new T.Mesh(discGeo, new T.MeshBasicMaterial({ map: scorchTex, color: dust === DUST.snow ? '#4c4a48' : '#15110d', transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.position.set(p.x, fl + 0.012, p.z); m.quaternion.copy(B.rg.quaternion).multiply(_q.setFromAxisAngle(new V3(0, 1, 0), Math.random() * 6.28)); m.scale.setScalar(room); m.renderOrder = 1; G.scene.add(m);
      marks.push({ m, t: 0 }); if (marks.length > 8) { const o = marks.shift(); G.scene.remove(o.m); o.m.material.dispose(); }
    }
  }
  parts2.push(B);
}
function groundNormal(p, fl) {
  if (!G.world.terr || Math.abs(fl - G.groundY(p.x, p.z)) > 0.05) return new V3(0, 1, 0);
  const q = 0.4, gx = G.groundY(p.x + q, p.z) - G.groundY(p.x - q, p.z), gz = G.groundY(p.x, p.z + q) - G.groundY(p.x, p.z - q);
  return Math.abs(gx) + Math.abs(gz) < 5 ? new V3(-gx, 2 * q, -gz).normalize() : new V3(0, 1, 0);
}
// how large a scorch mark fits here without hanging over an edge or through a wall
function edgeRoom(x, z, fl, n) {
  for (const r of [1.15, 0.8, 0.5]) { let ok = true; for (let i = 0; i < 8 && ok; i++) { const a = i * 0.7854, dx = Math.cos(a) * r * 0.8, dz = Math.sin(a) * r * 0.8, want = fl - (n.x * dx + n.z * dz) / n.y; if (Math.abs(G.supportY(x + dx, z + dz, want + 0.3) - want) > 0.05) ok = false; } if (ok) return r; }
  return 0;
}
function endBurst(B) {
  B.sp.forEach(s => { G.scene.remove(s.m); s.m.material.dispose(); });
  if (B.st) { G.scene.remove(B.st); B.st.material.dispose(); B.st.dispose && B.st.dispose(); } if (B.ln) { G.scene.remove(B.ln); B.ln.geometry.dispose(); B.ln.material.dispose(); }
  if (B.rg) { G.scene.remove(B.rg); B.rg.material.dispose(); }
}
function stepFx(dt) {
  for (let i = marks.length - 1; i >= 0; i--) { const k = marks[i]; k.t += dt; k.m.material.opacity = 0.85 * clamp((16 - k.t) / 4, 0, 1); if (k.t > 16) { G.scene.remove(k.m); k.m.material.dispose(); marks.splice(i, 1); } }
  for (let i = parts2.length - 1; i >= 0; i--) {
    const B = parts2[i]; B.t += dt;
    for (let j = B.sp.length - 1; j >= 0; j--) {
      const s = B.sp[j]; s.t += dt; if (s.t < 0) { s.m.visible = false; continue; } s.m.visible = true;
      const k = s.t / s.life; if (k >= 1) { G.scene.remove(s.m); s.m.material.dispose(); B.sp.splice(j, 1); continue; }
      s.v.multiplyScalar(Math.exp(-s.drag * dt)); s.m.position.addScaledVector(s.v, dt); if (!s.add) s.m.position.y += 0.35 * dt;
      s.m.scale.setScalar(s.size * (1 + s.grow * (1 - (1 - k) * (1 - k)))); s.m.material.rotation += s.turn * dt; s.m.material.opacity = s.op * (s.add ? 1 - k * k : Math.min(1, s.t * 14) * Math.pow(1 - k, 1.25));
    }
    if (B.st) {
      if (B.t > 1.6) { G.scene.remove(B.st); B.st.material.dispose(); B.st.dispose && B.st.dispose(); B.st = null; }
      else { B.sv.forEach((s, j) => { if (!s.lie) { s.v.y -= 13 * dt; s.p.addScaledVector(s.v, dt); _q.setFromAxisAngle(s.ax, 12 * dt); s.q.premultiply(_q); if (s.p.y < B.y0 + s.r && s.v.y < 0) { s.p.y = B.y0 + s.r * 0.6; s.lie = true; } } _m.compose(s.p, s.q, _s.setScalar(s.r * clamp((1.6 - B.t) * 4, 0, 1))); B.st.setMatrixAt(j, _m); }); B.st.instanceMatrix.needsUpdate = true; }
    }
    if (B.ln) {
      if (B.t > 0.42) { G.scene.remove(B.ln); B.ln.geometry.dispose(); B.ln.material.dispose(); B.ln = null; }
      else { const a = B.ln.geometry.attributes.position; B.lv.forEach((s, j) => { s.v.y -= 16 * dt; s.v.multiplyScalar(Math.exp(-2.2 * dt)); s.p.addScaledVector(s.v, dt); a.setXYZ(j * 2, s.p.x, s.p.y, s.p.z); _p.copy(s.p).addScaledVector(s.v, -0.022); a.setXYZ(j * 2 + 1, _p.x, _p.y, _p.z); }); a.needsUpdate = true; B.ln.material.opacity = 1 - B.t / 0.42; }
    }
    if (B.rg) { const k = B.t / 0.5; if (k >= 1) { G.scene.remove(B.rg); B.rg.material.dispose(); B.rg = null; } else { B.rg.scale.setScalar(0.6 + 5.4 * (1 - (1 - k) * (1 - k))); B.rg.material.opacity = 0.42 * (1 - k); } }
    if (!B.sp.length && !B.st && !B.ln && !B.rg) parts2.splice(i, 1);
  }
}
/* the first blast of a match must not make a phone stutter: every kind of material used here is drawn once, tiny, while the match starts,
   and one of each is kept, so that the graphics chip never has to prepare them again */
let kit = null, warmN = 0, frameT = 0;
function warm() {
  if (!kit) {
    kit = new T.Group(); kit.scale.setScalar(1e-4); arc(G.me()); arc(null);
    const basic = o => new T.MeshBasicMaterial(Object.assign({ transparent: true, depthWrite: false }, o)), lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(6), 3));
    kit.add(new T.Sprite(new T.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false })), new T.Sprite(new T.SpriteMaterial({ map: flashTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending })),
      new T.InstancedMesh(stoneGeo, new T.MeshLambertMaterial({ color: '#777' }), 1), new T.LineSegments(lg, new T.LineBasicMaterial({ color: '#ffd68a', transparent: true, blending: T.AdditiveBlending, depthWrite: false })),
      new T.Mesh(ringGeo, basic({ color: '#888' })), new T.Mesh(discGeo, basic({ map: scorchTex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
      new T.InstancedMesh(stoneGeo, basic({ fog: false }), 1), new T.Mesh(ringGeo, basic({ fog: false, side: T.DoubleSide })), make(1));
    kit.traverse(o => { o.frustumCulled = false; });
  }
  G.scene.add(kit); warmN = 3;
}
function frame(t, winder) {   // every drawn frame, after the camera is set
  if (warmN) { if (--warmN) G.camera.getWorldDirection(kit.position).multiplyScalar(2).add(G.camera.position); else G.scene.remove(kit); }
  shakeV = Math.max(0, shakeV - Math.max(0, t - frameT) * 1.9); frameT = t;
  shake(G.camera, t); arc(winder);
}
const calm = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches ? 0.25 : 1;
function shake(cam, t) {   // the ground jumps; only the picture moves, never where a shot goes
  if (shakeV < 0.01) return; const a = shakeV * shakeV * 0.05 * calm;
  cam.rotation.x += a * Math.sin(t * 61); cam.rotation.y += a * 0.8 * Math.sin(t * 47 + 1.3); cam.rotation.z += a * 0.9 * Math.sin(t * 53 + 2.1);
}

/* ---------------- throwing ----------------
   e.nd = { p, held }: p runs 0..1 while winding up (and waits at 1 while the button is held), then 1..2 through the throw;
   at 1 + LET the grenade leaves the hand. chars.js poses the arm from p. */
function start(e) {
  if (e.nd || e.dead || !(e.nades > 0) || e.noNade) return false;
  e.nd = { p: 0, held: true, armed: false, e }; e.reloadUntil = 0;   // a reload in progress is dropped
  return true;
}
const cancel = e => { e.nd = null; };
const armed = e => !!e.nd && e.nd.p < 1 + LET;       // still in the hand
/* hold: keep it in the hand; v0: a bot's own speed vector. onThrow(p, v) when it leaves the hand */
function tick(e, dt, hold, onThrow) {
  const n = e.nd; if (!n) return;
  if (e.dead) { e.nd = null; return; }
  if (!n.armed && n.p > 0.42) { n.armed = true; if (e === G.me()) G.SFX.play('nade_pin', { v: 0.6, own: true }); else if (G.near(e.pos, 16)) G.SFX.at('nade_pin', e.pos, 0.55); }
  if (n.p < 1) { n.p = Math.min(1, n.p + dt / WIND); return; }
  if (n.held && hold) return;
  if (n.held) { n.held = false; if (e === G.me()) G.SFX.play('nade_throw', { v: 0.5, own: true }); else G.SFX.at('nade_throw', e.pos, 0.45); }
  const p0 = n.p; n.p += dt / SWING;
  if (p0 < 1 + LET && n.p >= 1 + LET && onThrow) onThrow();
  if (n.p >= 2) e.nd = null;
}
/* where a throw starts and how fast, from where someone stands and looks */
function aim(e) {
  const o = new V3(e.pos.x, e.pos.y + G.eyeOf(e), e.pos.z), pitch = e.pitch + 0.17 * Math.cos(e.pitch), d = G.dirFrom(e.yaw, clamp(pitch, -1.5, 1.5));
  const v = d.multiplyScalar(CFG.speed * ((e.stance || 0) > 1 ? 0.78 : 1)); v.x += e.vel.x * 0.5; v.z += e.vel.z * 0.5;
  const heli = window.VB_HELI && VB_HELI.of(e); if (heli) v.add(heli.s.vel);   // from the back of the helicopter it keeps the helicopter's speed
  return { p: hand(e, o), v };
}
// the open hand beside the head, never on the far side of a wall
function hand(e, o) {
  const s = Math.sin(e.yaw), c = Math.cos(e.yaw), f = 0.42, l = -0.16, u = 0.1, dx = c * l - s * f, dz = -s * l - c * f, L = sqrt(dx * dx + u * u + dz * dz);
  const t = Math.max(0, Math.min(L, G.rayWorld([o.x, o.y, o.z], [dx / L, u / L, dz / L], L + 0.12, true) - 0.12));
  return new V3(o.x + dx / L * t, o.y + u / L * t, o.z + dz / L * t);
}
/* let go: every number is rounded first, so the thrower's phone flies the same grenade it tells the others about */
function release(e, a) {
  const p = new V3(r2(a.p.x), r2(a.p.y), r2(a.p.z)), v = new V3(r2(a.v.x), r2(a.v.y), r2(a.v.z));
  e.nades--; launch(e, p, v, true);
  return [p.x, p.y, p.z, v.x, v.y, v.z];
}

/* the arc while the button is held: dots along the flight and a ring where it first lands */
let dots = null, ring = null; const N = 34;
function arc(e) {
  if (!e) { if (dots) dots.visible = ring.visible = false; return; }
  if (!dots) {
    dots = new T.InstancedMesh(new T.SphereGeometry(1, 6, 5), new T.MeshBasicMaterial({ color: '#fff0d6', transparent: true, opacity: 0.85, depthWrite: false, fog: false }), N); dots.frustumCulled = false; dots.renderOrder = 7; G.scene.add(dots);
    ring = new T.Mesh(new T.RingGeometry(0.68, 1, 32).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#ff9a3c', transparent: true, opacity: 0.8, depthWrite: false, depthTest: false, fog: false, side: T.DoubleSide })); ring.renderOrder = 7; G.scene.add(ring);
  }
  const a = aim(e), r = predict(a.p, a.v, true), cam = G.camera.position; dots.visible = true; let k = 0;
  const L = r.pts.length - 1, n = Math.min(N, L);   // a long flight gets the same dots, further apart
  for (let i = 1; i <= n; i++) { const f = i * L / n, a0 = Math.min(L - 1, Math.floor(f)), p = _p.copy(r.pts[a0]).lerp(r.pts[a0 + 1], f - a0), d = p.distanceTo(cam); if (d < 0.9) continue; _m.compose(p, _q.set(0, 0, 0, 1), _s.setScalar(0.0078 * clamp(d, 1.5, 40))); dots.setMatrixAt(k++, _m); }
  dots.count = k; dots.instanceMatrix.needsUpdate = true;
  ring.visible = !!r.first; if (r.first) { ring.position.copy(r.first); ring.position.y += 0.02 - RB; ring.scale.setScalar(clamp(r.first.distanceTo(cam) * 0.034, 0.22, 0.8)); }
}

/* ---------------- danger: the warning on the screen, and bots that run ---------------- */
// the live grenade that could hurt e the most, if any (own and enemy ones; a team mate's does nothing)
function threat(e, r) {
  let best = null, bd = r;
  for (const b of live) {
    if ((G.team() && b.owner !== e && b.team === e.team) || (b.owner === e && b.t < 1)) continue;   // my own only counts once it has had time to get away
    const d = e.pos.distanceTo(b.p); if (d < bd) { bd = d; best = b; }
  }
  return best && { b: best, d: bd, left: CFG.fuse - best.t };
}
function flee(b, runs = 0.7) {   // runs: share of the grenades a bot gets away from in time
  const w = threat(b, CFG.splash + 0.5); if (!w || w.b.land == null) return null;
  if (b.ai.nadeId !== w.b.id) { b.ai.nadeId = w.b.id; b.ai.nadeSaw = w.b.land + (Math.random() > runs ? 9 : rnd(0.35, 1)); }   // it takes them a moment, and now and then they miss it
  if (w.b.t < b.ai.nadeSaw) return null;
  const dx = b.pos.x - w.b.p.x, dz = b.pos.z - w.b.p.z, L = Math.hypot(dx, dz) || 1; let bx = dx / L, bz = dz / L, bs = -1;
  // the way out with the most open ground, away from it
  for (const a of [0, 0.6, -0.6, 1.2, -1.2]) { const c = Math.cos(a), s = Math.sin(a), x = (dx * c - dz * s) / L, z = (dx * s + dz * c) / L, f = Math.min(6, G.rayWorld([b.pos.x, b.pos.y + 0.9, b.pos.z], [x, 0, z], 6, true)) - Math.abs(a); if (f > bs) { bs = f; bx = x; bz = z; } }
  return [bx, bz];
}

/* bots: now and then at someone in the open, more often to flush out someone who just ducked behind cover */
function speedFor(p, to) {   // low lobs first, then high ones over a wall; the first that ends up close wins
  const dx = to.x - p.x, dz = to.z - p.z, x = Math.hypot(dx, dz) * 0.86, y = to.y - p.y, g = CFG.gravity;
  for (const [s, hi] of [[CFG.speed * 0.8, 0], [CFG.speed, 0], [CFG.speed * 0.8, 1], [CFG.speed, 1]]) {
    const D = s * s * s * s - g * (g * x * x + 2 * y * s * s); if (D < 0) continue;
    const a = Math.atan2(s * s + (hi ? 1 : -1) * Math.sqrt(D), g * x), c = Math.cos(a) * s, L = Math.hypot(dx, dz) || 1, v = new V3(dx / L * c, Math.sin(a) * s, dz / L * c);
    const r = predict(p, v); if (r.end.distanceTo(to) < 3.6) return { v, end: r.end };
  }
  return null;
}
function bot(b, target, t, slow = 1) {   // called a few times a second; slow: times the wait between two throws
  const ai = b.ai; if (ai.nadeAt == null || ai.nadeLife !== b.spawnAt) { ai.nadeLife = b.spawnAt; ai.nadeAt = t + rnd(5, 16) * slow; }
  if (target) ai.seen = { p: target.pos.clone(), t, e: target };
  if (b.nd || !(b.nades > 0) || t < ai.nadeAt || !b.onGround || b.stance) return;
  const s = ai.seen; if (!s || t - s.t > 4 || s.e.dead || (target ? Math.random() > 0.12 : Math.random() > 0.5)) return;
  const d = b.pos.distanceTo(s.p); if (d < CFG.splash + 2 || d > 30) return;
  const to = s.p.clone().add(new V3(rnd(-1.3, 1.3), 0.1, rnd(-1.3, 1.3))).addScaledVector(_p.set(s.e.vel.x, 0, s.e.vel.z), target ? 1.2 : 0.4), yaw = Math.atan2(-(to.x - b.pos.x), -(to.z - b.pos.z)), y0 = b.yaw; b.yaw = yaw;
  const p = hand(b, new V3(b.pos.x, b.pos.y + G.eyeOf(b), b.pos.z)); b.yaw = y0;
  const w = speedFor(p, to); ai.nadeAt = t + (w ? rnd(9, 22) * slow : rnd(1.5, 4)); if (!w || w.end.distanceTo(b.pos) < CFG.splash + 1) return;
  if (start(b)) { b.nd.v = w.v; b.nd.yaw = yaw; }
}
function botRelease(b) { const o = new V3(b.pos.x, b.pos.y + G.eyeOf(b), b.pos.z); return release(b, { p: hand(b, o), v: b.nd.v }); }

window.VB_NADES = { CFG, LET, init(g) { G = g; parts(); }, make, launch, update, clear, predict, start, cancel, tick, armed, aim, release, arc, threat, flee, bot, botRelease, warm, frame, damageAt, get live() { return live; } };
})();
