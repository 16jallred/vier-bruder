/* VIER BRÜDER — the toy helicopters (Toy Room): in each one a pilot and a rider who shoots from the back.
   A map gets them with `helis: [{ x, y, z, yaw, side }]`: the pads they stand on, and whose they are (1 green, 2 tan). Anyone may fly
   either one. game.js calls the functions at the bottom of this file.
   Seats: ent.seat = 0 on foot, 1 pilot, 2 rider; ent.heli = which helicopter (0, 1). Someone in a seat has no physics of their own,
   their pos follows the seat. ent.noHeli = true: may not get in (someone who carries a flag).
   Online, one phone flies each helicopter for everybody: whoever claimed it last (highest number wins). It sends its state in its
   presence (hv, one entry for each helicopter it flies); every phone sends its own seat (hs = seat + 2 x helicopter). If that phone
   leaves, the others agree on a new one within a second. Hits go to 'heli0' or 'heli1'.
   Model space: nose along -z, right +x, up +y, origin on the ground under the rotor. The model itself is maps/toyroom/heli.json. */
(() => {
'use strict';
const T = window.THREE, W = window.VB_WORLD; if (!T || !W || !W.hooks) return;
const V3 = T.Vector3, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)), r2 = v => Math.round(v * 100) / 100;

/* ---------------- numbers ---------------- */
const HP = 650, BACK_AFTER = 25, LOST_AFTER = 45;      // hit points; seconds until a wrecked or abandoned one stands on its pad again
const SPEED = 15, SIDE = 11, CLIMB = 7.5, TURN = 1.9;  // m/s ahead, sideways, up and down; turn in radians a second
const CEIL = 70, EYE = [0.5, 2.1, -1.24], PILOT = [0.5, 0.86, -1.18], RIDER_Z = 0.42, FLOOR = 0.862;
// what bumps into things: upright cylinders [x, z, radius, bottom, top]
const CY = [[0, -1.45, 1.2, 0, 3.0], [0, 0.6, 1.25, 0, 3.25], [0, -2.75, 0.85, 0.55, 2.3], [0, 0, 5.0, 3.62, 3.98], [0, 2.9, 0.6, 1.2, 2.8], [0, 4.5, 0.45, 1.5, 2.6], [0, 6.75, 1.22, 1.9, 2.4], [0, 8.4, 0.95, 2.0, 4.35]];
// what stops bullets: the solid parts; doors and windows stay open
const HULL = [[-1.15, 0.58, -2.4, 1.15, 0.86, 1.75], [-1.08, 2.6, -1.75, 1.08, 2.88, 1.9], [-0.62, 2.85, -1.05, 0.62, 3.3, 2.7], [-0.9, 0.72, -3.45, 0.9, 1.58, -2.2],
  [-1.16, 0.8, -2.3, -1.0, 1.54, -0.85], [1.0, 0.8, -2.3, 1.16, 1.54, -0.85], [-1.17, 0.8, -1.02, -1.02, 2.65, -0.74], [1.02, 0.8, -1.02, 1.17, 2.65, -0.74],
  [-1.08, 0.7, 1.58, 1.08, 2.8, 2.5], [-0.5, 1.35, 2.5, 0.5, 2.62, 4.0], [-0.34, 1.6, 4.0, 0.34, 2.45, 8.6], [-0.09, 2.2, 7.5, 0.09, 3.85, 9.1], [-0.25, 3.2, -0.25, 0.25, 3.95, 0.25]];

let G = null, hint = 0;                                // G: what game.js lends us
const H = [];                                          // the map's helicopters
const ctl = { f: 0, s: 0, up: 0, yaw: 0 };             // what this phone's pilot does
const _a = new T.Matrix4(), _e = new T.Euler(0, 0, 0, 'YXZ'), _v = new V3(), _w = new V3(), Q = new T.Quaternion();

const live = () => !!(G && H.length && G.match);
const teams = () => G.match && G.match.def.mode === 'team';
const of = e => e && e.seat && H[e.heli] || null;      // the helicopter somebody sits in

function rectDist(b, x, z) {                           // from a point to a box seen from above: distance (0 inside), direction out, and how deep inside
  const o = b.o, cx = o ? o.x : (b.mn[0] + b.mx[0]) / 2, cz = o ? o.z : (b.mn[2] + b.mx[2]) / 2, hx = o ? o.hx : (b.mx[0] - b.mn[0]) / 2, hz = o ? o.hz : (b.mx[2] - b.mn[2]) / 2, c = o ? o.c : 1, n = o ? o.s : 0;
  const dx = x - cx, dz = z - cz, lx = dx * c + dz * n, lz = -dx * n + dz * c, ex = lx - clamp(lx, -hx, hx), ez = lz - clamp(lz, -hz, hz), d = Math.hypot(ex, ez);
  let nx, nz, dep = d;
  if (d > 1e-6) { nx = ex / d; nz = ez / d; }
  else { const px = hx - Math.abs(lx), pz = hz - Math.abs(lz); if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; dep = -px; } else { nx = 0; nz = Math.sign(lz) || 1; dep = -pz; } }
  rectDist.x = nx * c - nz * n; rectDist.z = nx * n + nz * c; return dep;
}

/* ---------------- pieces that fly off ---------------- */
const bits = []; let bitGeo = null;
function shard(p, mat, vel, size = 1) {
  bitGeo = bitGeo || new T.BoxGeometry(1, 1, 1); const n = bitGeo.attributes.position.count; if (!bitGeo.attributes.color) { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = 0.5; a[i * 3 + 1] = a[i * 3 + 2] = 1; } bitGeo.setAttribute('color', new T.BufferAttribute(a, 3)); }
  const m = new T.Mesh(bitGeo, mat), r = () => Math.random() * 2 - 1; m.scale.set(0.12 + Math.random() * 0.8, 0.05 + Math.random() * 0.12, 0.1 + Math.random() * 0.4).multiplyScalar(size); m.position.copy(p).add(new V3(r(), r() * 0.6, r() * 2)); m.castShadow = true; G.scene.add(m);
  bits.push({ m, v: new V3(r() * 7, 3 + Math.random() * 7, r() * 7).add(vel), w: new V3(r() * 9, r() * 9, r() * 9), t: 2.4 + Math.random() });
}
function stepBits(dt) {
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i]; b.t -= dt; b.v.y -= 20 * dt; b.m.position.addScaledVector(b.v, dt); b.m.rotation.x += b.w.x * dt; b.m.rotation.y += b.w.y * dt; b.m.rotation.z += b.w.z * dt;
    if (b.m.position.y < 0.08 && b.v.y < 0) { b.m.position.y = 0.08; b.v.y *= -0.3; b.v.x *= 0.5; b.v.z *= 0.5; b.w.multiplyScalar(0.4); }
    if (b.t < 0.4) b.m.scale.multiplyScalar(Math.exp(-7 * dt)); if (b.t <= 0) { G.scene.remove(b.m); bits.splice(i, 1); }
  }
}

/* ================= one helicopter ================= */
function machine(I, pad) {
let model = null, tgt = null, cols = null, colKey = '', wasWreck = false, dust = 0, thud = 0, snd = null;
const s = { pos: new V3(), vel: new V3(), yaw: 0, vyaw: 0, pitch: 0, roll: 0, spin: 0, hp: HP, wreck: 0, idle: 0, by: null, byT: -99, land: true };
const claim = { n: 0, on: true, lost: 0 };             // is this phone the one that flies it?
const M = new T.Matrix4(), MI = new T.Matrix4();
const inSeat = k => G.ents.find(e => e.seat === k && e.heli === I && !e.dead) || null;
const mine = () => !!(G.match && G.match.practice) || claim.on;
const padFree = () => !H.some(o => o.I !== I && o.s.wreck <= 0 && Math.hypot(o.s.pos.x - pad.x, o.s.pos.z - pad.z) < 10.5 && o.s.pos.y < (pad.y || 0) + 7);

function place() {                                     // the pose as a matrix; it tips around its middle
  _e.set(s.pitch, s.yaw, s.roll);
  M.makeRotationFromEuler(_e); M.multiply(_a.makeTranslation(0, -2, 0)); M.elements[12] += s.pos.x; M.elements[13] += s.pos.y + 2; M.elements[14] += s.pos.z;
  MI.copy(M).invert();
}
function toPad() {
  s.pos.set(pad.x, pad.y || 0, pad.z); s.vel.set(0, 0, 0); s.yaw = pad.yaw || 0; s.vyaw = s.pitch = s.roll = s.spin = 0; s.hp = HP; s.wreck = 0; s.idle = 0; s.by = null; s.land = true; place();
}

/* ---------------- flying ---------------- */
let hitV = 0;
function bump(o) {                                     // the other helicopter is solid too; the one that moves gives way
  const p = o.s.pos; if (o.s.wreck > 0 || (s.land && !inSeat(1)) || Math.hypot(p.x - s.pos.x, p.z - s.pos.z) > 19 || Math.abs(p.y - s.pos.y) > 4.4) return;
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), oc = Math.cos(o.s.yaw), on = Math.sin(o.s.yaw);
  for (const [ax, az, ar, a0, a1] of CY) for (const [bx, bz, br, b0, b1] of CY) {
    const dx = s.pos.x + ax * c + az * n - p.x - bx * oc - bz * on, dz = s.pos.z - ax * n + az * c - p.z + bx * on - bz * oc, d = Math.hypot(dx, dz), hor = ar + br - d; if (hor <= 0) continue;
    const up = p.y + b1 - s.pos.y - a0, dn = s.pos.y + a1 - p.y - b0; if (up <= 0 || dn <= 0) continue;
    const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
    if (Math.min(up, dn) < hor) {
      const over = up <= dn, v = (s.vel.y - o.s.vel.y) * (over ? -1 : 1); s.pos.y += over ? up : -dn; if (v > 0) { hitV = Math.max(hitV, v); s.vel.y = o.s.vel.y; }
      s.vel.x += nx * 0.5; s.vel.z += nz * 0.5;        // and slides off to the side
    } else {
      const v = (s.vel.x - o.s.vel.x) * nx + (s.vel.z - o.s.vel.z) * nz; s.pos.x += nx * hor; s.pos.z += nz * hor;
      if (v < 0) { hitV = Math.max(hitV, -v); s.vel.x -= nx * v * 1.25; s.vel.z -= nz * v * 1.25; }
    }
  }
}
function solve(boxes) {                                // push it out of whatever it touches; hitV = hardest knock, returns whether it stands on something
  let stands = false; for (const o of H) if (o.I !== I) bump(o);
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), B = G.world.map.bounds;
  if (s.pos.y <= 0) { s.pos.y = 0; if (s.vel.y < 0) { hitV = Math.max(hitV, -s.vel.y); s.vel.y = 0; } stands = true; }
  if (s.pos.y > CEIL) { s.pos.y = CEIL; s.vel.y = Math.min(0, s.vel.y); }
  for (const [lx, lz, r, y0, y1] of CY) {
    let x = s.pos.x + lx * c + lz * n, z = s.pos.z - lx * n + lz * c;
    const wall = (ax, d) => { s.pos[ax] += d; const v = s.vel[ax]; if (v * d < 0) { hitV = Math.max(hitV, Math.abs(v)); s.vel[ax] = -v * 0.25; } };
    if (x - r < B[0]) wall('x', B[0] - x + r); else if (x + r > B[2]) wall('x', B[2] - x - r);
    if (z - r < B[1]) wall('z', B[1] - z + r); else if (z + r > B[3]) wall('z', B[3] - z - r);
    for (const b of boxes) {
      const up = b.mx[1] - (s.pos.y + y0), dn = s.pos.y + y1 - b.mn[1]; if (up <= 0 || dn <= 0) continue;
      x = s.pos.x + lx * c + lz * n; z = s.pos.z - lx * n + lz * c;
      const hor = r - rectDist(b, x, z); if (hor <= 0) continue;
      if (up <= dn && (up < hor || up < 0.36)) {
        s.pos.y += up; if (s.vel.y < 0) { hitV = Math.max(hitV, -s.vel.y); s.vel.y = 0; } if (!y0) stands = true;
      } else if (dn < hor) { s.pos.y -= dn; if (s.vel.y > 0) { hitV = Math.max(hitV, s.vel.y); s.vel.y = 0; } }
      else {
        const nx = rectDist.x, nz = rectDist.z, v = s.vel.x * nx + s.vel.z * nz; s.pos.x += nx * hor; s.pos.z += nz * hor;
        if (v < 0) { hitV = Math.max(hitV, -v); s.vel.x -= nx * v * 1.25; s.vel.z -= nz * v * 1.25; }
      }
    }
  }
  return stands;
}
function fly(dt) {                                     // one step on the phone that flies it
  if (s.wreck > 0) { s.wreck -= dt; if (s.wreck <= 0) { if (padFree()) { toPad(); puffs(6); } else s.wreck = 0.5; } return; }
  const pilot = inSeat(1), rider = inSeat(2), my = pilot === G.me;
  s.spin = clamp(s.spin + (pilot ? 0.75 : s.land ? -0.3 : rider ? 0 : -0.12) * dt, 0, 1);
  const lift = s.spin > 0.8, up = my && lift ? ctl.up : 0, c = Math.cos(s.yaw), n = Math.sin(s.yaw);
  let turn = 0;
  if (pilot && my) {
    const free = !s.land || up > 0, f = free && lift ? ctl.f * SPEED : 0, d = free && lift ? ctl.s * SIDE : 0, k = 1 - Math.exp(-(s.land ? 9 : 1.7) * dt);
    s.vel.x = lerp(s.vel.x, -n * f + c * d, k); s.vel.z = lerp(s.vel.z, -c * f - n * d, k);
    s.vel.y = s.land && up <= 0 ? -1 : lerp(s.vel.y, up * CLIMB, 1 - Math.exp(-3 * dt));
    if (!s.land) turn = clamp(angDiff(s.yaw, ctl.yaw) * 3.2, -TURN, TURN);
  } else if (s.land) { s.vel.x *= Math.exp(-9 * dt); s.vel.z *= Math.exp(-9 * dt); s.vel.y = -1; }
  else if (rider) {                                    // the pilot is gone: it comes down gently with whoever is still in the back
    s.vel.x *= Math.exp(-1.2 * dt); s.vel.z *= Math.exp(-1.2 * dt); s.vel.y = lerp(s.vel.y, -3.2, 1 - Math.exp(-2 * dt)); turn = 0.25;
  } else {                                             // empty: it sinks, spinning
    s.vel.x *= Math.exp(-0.5 * dt); s.vel.z *= Math.exp(-0.5 * dt); s.vel.y = Math.max(-15, s.vel.y - 9 * dt); turn = 2.4;
  }
  s.vyaw = lerp(s.vyaw, turn, 1 - Math.exp(-(s.land ? 12 : 5) * dt)); if (s.land && Math.abs(s.vyaw) < 0.01) s.vyaw = 0;
  const R = 10.5, m = Math.max(0, Math.hypot(s.vel.x, s.vel.z) * dt), near = G.world.boxes.filter(b => !b.heli && b.mx[0] > s.pos.x - R - m && b.mn[0] < s.pos.x + R + m && b.mx[2] > s.pos.z - R - m && b.mn[2] < s.pos.z + R + m && b.mx[1] > s.pos.y - 1.5 && b.mn[1] < s.pos.y + 6);
  const steps = clamp(Math.ceil(Math.max(m, Math.abs(s.vel.y) * dt, Math.abs(s.vyaw) * dt * 4) / 0.2), 1, 6), q = dt / steps; hitV = 0; let st = false;
  for (let i = 0; i < steps; i++) { s.yaw += s.vyaw * q; s.pos.x += s.vel.x * q; s.pos.z += s.vel.z * q; s.pos.y += s.vel.y * q; st = solve(near) || st; }
  s.yaw = angDiff(0, s.yaw); s.land = st;
  lean(dt);
  if (hitV > 3) knock(hitV);
  if (hitV > 7.5) hurt((hitV - 7.5) * (pilot ? 20 : 75), null);
  // left somewhere with nobody around: back to the pad
  const away = Math.hypot(s.pos.x - pad.x, s.pos.z - pad.z) > 2 || s.pos.y > (pad.y || 0) + 1;
  if (pilot || rider || !s.land || !away || G.ents.some(e => !e.dead && e.pos.distanceTo(s.pos) < 9)) s.idle = 0; else if ((s.idle += dt) > LOST_AFTER && padFree()) toPad();
}
function lean(dt) {                                    // nose down when it goes ahead, into the turn sideways
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), f = -s.vel.x * n - s.vel.z * c, d = s.vel.x * c - s.vel.z * n, k = 1 - Math.exp(-4 * dt), a = s.land ? 0 : 1;
  s.pitch = lerp(s.pitch, -a * clamp(f / SPEED, -1, 1) * 0.24, k); s.roll = lerp(s.roll, a * clamp(-d / SIDE * 0.26 + s.vyaw * 0.10, -0.36, 0.36), k);
}
function follow(dt) {                                  // the other phones: glide after what the pilot's phone reports
  if (!tgt) return;
  const t = tgt; t.age += dt; const a = Math.min(t.age, 0.25), k = 1 - Math.exp(-9 * dt);
  _v.set(t.p[0] + t.v[0] * a, t.p[1] + t.v[1] * a, t.p[2] + t.v[2] * a);
  if (s.pos.distanceTo(_v) > 8) s.pos.copy(_v); else { s.pos.x += t.v[0] * dt; s.pos.y += t.v[1] * dt; s.pos.z += t.v[2] * dt; s.pos.lerp(_v, k); }
  s.vel.set(...t.v); s.yaw += angDiff(s.yaw, t.r[0]) * k; s.pitch = lerp(s.pitch, t.r[1], k); s.roll = lerp(s.roll, t.r[2], k); s.spin = lerp(s.spin, t.spin, k); s.hp = t.hp; s.wreck = t.w; s.by = t.by; s.land = t.land;
}

/* ---------------- damage ---------------- */
const friend = by => {                                 // a team can't shoot down its own people, nor its own helicopter while it is empty
  if (!teams() || !by) return false; const o = inSeat(1) || inSeat(2);
  return o ? o !== by && o.team === by.team : !!pad.side && by.team === (pad.side === 2 ? 'B' : 'A');
};
function hurt(d, by) {                                 // only on the phone that flies it
  if (s.wreck > 0 || d <= 0) return;
  if (by) { s.by = by; s.byT = G.now(); }
  s.hp -= d;
  if (s.hp <= 0) { s.hp = 0; s.wreck = BACK_AFTER; if (!by && G.now() - s.byT > 8) s.by = null; }
}
function hit(d, by) {                                  // somebody's bullets or blast
  if (!live() || s.wreck > 0 || G.match.over || friend(by)) return; d = Math.round(d); if (d <= 0) return;
  const kill = s.hp <= d;
  if (mine()) hurt(d, by && by.id); else G.sendHit('heli' + I, d, by);
  if (by === G.me) G.hitMarker(false, kill);
}
function burst() {                                     // it breaks up: a blast, plastic pieces, everyone inside goes with it
  const p = new V3(0, 1.8, 0).applyMatrix4(M), by = s.by, killer = G.ents.find(e => e.id === by) || null; G.boom(p); setTimeout(() => G.boom(p.clone().add(new V3(0.8, 0.4, -0.5))), 160);
  if (model) for (let i = 0; i < 16; i++) shard(p, model.mat, s.vel);
  const kill = (e, dmg, how) => { G.applyDamage(e, dmg, by || e.id, p, false, true); if (e === G.me && e.dead && !killer) e.deathBy = how; };
  for (const e of G.ents) {
    if (e.dead || e.kind === 'remote') continue;
    if (e.seat && e.heli === I) { e.seat = 0; e.spawnAt = 0; kill(e, 999, 'Your helicopter crashed'); continue; }
    const d = _v.set(e.pos.x, e.pos.y + 0.9, e.pos.z).distanceTo(p); if (d < 6 && !(teams() && killer && killer !== e && killer.team === e.team)) kill(e, 110 * Math.pow(1 - d / 6, 0.7), 'Hit by a crashing helicopter');
  }
}
function puffs(n) { for (let i = 0; i < n; i++) G.puff(_w.set(s.pos.x + Math.random() * 6 - 3, s.pos.y + 0.3, s.pos.z + Math.random() * 6 - 3).clone(), '#b9ae9c', 0.9, 0.9, 0.35); }
function knock(v) { if (G.now() < thud) return; thud = G.now() + 0.35; G.SFX.at('fall', s.pos, clamp(v / 9, 0.25, 1)); if (v > 7.5) G.SFX.at('chip', s.pos, 0.8); }

/* ---------------- getting in and out ---------------- */
function reachable(e) {                                // close enough to climb in?
  if (s.wreck > 0 || e.dead || s.vel.length() > 5) return false;
  _v.copy(e.pos); _v.y += 0.9; _v.applyMatrix4(MI); return Math.abs(_v.x) < 3.3 && _v.z > -4.6 && _v.z < 3.6 && _v.y > -0.8 && _v.y < 3.2;
}
function welcome(e) { return !e.noHeli && (!teams() || !G.ents.some(o => o !== e && o.seat && o.heli === I && !o.dead && o.team !== e.team)); }
function options() {                                   // what the two buttons would do right now: 'fly' | 'ride' | 'out' | null
  const e = G.me, p = inSeat(1), r = inSeat(2);
  if (e.seat) return ['out', e.seat === 1 ? (r ? null : 'ride') : (p ? null : 'fly')];
  if (!reachable(e) || !welcome(e)) return [null, null];
  return p ? [r ? null : 'ride', null] : ['fly', r ? null : 'ride'];
}
function act(o) {
  const e = G.me; if (!o) return;
  if (o === 'out') return getOut(e);
  if (!e.seat) { G.standUp(e); G.SFX.at('swap', e.pos, 0.6); }
  e.seat = o === 'fly' ? 1 : 2; e.heli = I; e.vel.set(0, 0, 0); e.noNade = e.seat === 1; e.door = 0;
  if (e.seat === 1) { claim.n = Math.max(claim.n, 0) + 1; claim.on = true; e.yaw = s.yaw; e.pitch = -0.1; ctl.yaw = s.yaw; e.reloadUntil = 0; hint = G.now() + 6; }
  G.seated(); G.send();
}
function getOut(e) {
  const side = e.seat === 1 ? 1 : Math.sign(e.door) || 1, was = e.pos.clone(); leave(e);
  for (const [x, y, z] of [[side * 2.05, 0.35, 0.3], [-side * 2.05, 0.35, 0.3], [side * 2.05, 0.35, -1.8], [-side * 2.05, 0.35, -1.8], [side * 2.3, 1.2, 0.3], [-side * 2.3, 1.2, 0.3], [0, 0.4, -4.4], [0, 4.2, 1.4]]) {
    _v.set(x, y, z).applyMatrix4(M); e.pos.copy(_v); if (e.pos.y > 0 && G.freeAt(e)) { e.vel.set(s.vel.x * 0.6, Math.max(0, s.vel.y), s.vel.z * 0.6); e.onGround = false; G.send(); return; }
  }
  e.pos.copy(was); e.vel.set(0, 0, 0); G.send();
}
/* ---------------- seats ---------------- */
function sit(e, dt) {
  if (e.seat === 1) _v.set(...PILOT);
  else {
    const d = -Math.sin(e.yaw - s.yaw), want = Math.abs(d) > 0.3 ? Math.sign(d) : Math.sign(e.door) || 1; e.door = lerp(e.door || 0, want, 1 - Math.exp(-6 * dt)); _v.set(e.door * 0.62, FLOOR, RIDER_Z);   // slides over to the door they look out of
  }
  e.pos.copy(_v.applyMatrix4(M)); e.stance = 1; e.onGround = true; e.moving = false; e.prevPos = null; e.fall = 0;
}

/* ---------------- colliders while it stands ---------------- */
function solid() {
  const key = s.land && !s.wreck && s.vel.lengthSq() < 4 && Math.abs(s.vyaw) < 0.05 ? [s.pos.x, s.pos.y, s.pos.z, s.yaw].map(v => v.toFixed(1)).join() : '';
  if (key === colKey && (!key || (cols && G.world.boxes.includes(cols[0])))) return; colKey = key;
  if (cols) { cols.forEach(c => { const i = G.world.boxes.indexOf(c); if (i >= 0) G.world.boxes.splice(i, 1); }); cols = null; }
  if (!key) return;
  const a = -s.yaw * 180 / Math.PI, c = Math.cos(s.yaw), n = Math.sin(s.yaw);
  cols = [[0, -0.55, 2.3, 5.6, 0.1, 2.9], [0, 5.2, 0.9, 6.2, 1.5, 1.0]].map(([x, z, w, d, y, h]) => { const b = G.addCol({ x: s.pos.x + x * c + z * n, z: s.pos.z - x * n + z * c, w, d, y: s.pos.y + y, h, a, see: 1 }); b.heli = I + 1; return b; });
}

/* ---------------- every frame ---------------- */
function agree(dt) {                                   // who flies it?
  if (G.match.practice) { claim.on = true; return; }
  let best = null; for (const e of G.ents) if (e.kind === 'remote' && e.hv && e.hv[I] && (!best || e.hv[I].n > best.hv[I].n || (e.hv[I].n === best.hv[I].n && e.id < best.id))) best = e;
  const hv = best && best.hv[I];
  if (hv && (hv.n > claim.n || (hv.n === claim.n && (!claim.on || best.id < G.me.id)))) { claim.on = false; claim.n = hv.n; claim.lost = 0; if (hv !== tgt) { tgt = hv; if (!tgt.age) tgt.age = 0; } }
  else if (!best && !claim.on && (claim.lost += dt) > 0.7) { claim.n++; claim.on = true; claim.lost = 0; tgt = null; }
}
function step(dt, simDt) {
  agree(dt); const y0 = s.yaw, me = G.me;
  if (me.seat && me.heli === I) for (const o of G.ents) if (o !== me && o.kind === 'remote' && !o.dead && o.seat === me.seat && o.heli === I && o.id < me.id) { getOut(me); G.toast('That seat is taken'); break; }
  if (mine()) { if (simDt > 0) for (let left = Math.min(simDt, 0.1); left > 1e-4; left -= 0.05) fly(Math.min(left, 0.05)); } else follow(dt);
  const dyaw = angDiff(y0, s.yaw); place();
  if (s.wreck > 0 && !wasWreck) burst(); if (!s.wreck && wasWreck && !mine()) puffs(6); wasWreck = s.wreck > 0;
  solid();
  for (const e of G.ents) if (e.seat && e.heli === I) { if (e === me && e.seat === 2) e.yaw += dyaw; sit(e, dt); }
  // dust blown off the floor under it
  if (s.spin > 0.75 && !s.wreck && s.pos.y < 7 && (dust -= dt) <= 0) { dust = 0.11; const a = Math.random() * 6.28, r = 2 + Math.random() * 3; G.puff(new V3(s.pos.x + Math.cos(a) * r, 0.35, s.pos.z + Math.sin(a) * r), '#c9bda8', 0.5 + Math.random() * 0.5, 0.7, 0.16 * (1 - s.pos.y / 7)); }
}
function sound(dt) {
  const on = live() && H[I] === self && s.spin > 0.06 && !s.wreck && G.SFX.loop;
  if (!on) { if (snd) { snd.stop(); snd = null; } return; }
  if (!snd) snd = G.SFX.loop('heli'); if (!snd) return;
  const load = 1 + 0.05 * clamp(s.vel.y / CLIMB, -1, 1) + 0.03 * Math.min(1, Math.hypot(s.vel.x, s.vel.z) / SPEED), inside = !!(G.me && G.me.seat && G.me.heli === I);
  snd.set(_v.set(s.pos.x, s.pos.y + 3, s.pos.z), (inside ? 0.5 : 0.85) * Math.pow(s.spin, 1.6), (0.45 + 0.55 * s.spin) * load, inside);
}
function draw(dt) {
  if (!model) return;
  model.root.visible = !(s.wreck > 0); if (!model.root.visible) return;
  model.root.matrix.copy(M); model.root.matrixWorldNeedsUpdate = true;
  const w = s.spin * s.spin; model.rotor.rotation.y -= 21 * w * dt; model.tail.rotation.x += 34 * w * dt;
  model.disc.visible = model.tdisc.visible = s.spin > 0.45; model.discMat.opacity = 0.34 * clamp((s.spin - 0.45) / 0.5, 0, 1);
}

/* ---------------- what the rest needs from it ---------------- */
function ray(o, d, max, by) {                          // first solid part a bullet meets, or -1
  if (s.wreck > 0 || of(by) === self) return -1;
  const cx = s.pos.x - o[0], cy = s.pos.y + 2 - o[1], cz = s.pos.z - o[2], t = clamp(cx * d[0] + cy * d[1] + cz * d[2], 0, max); if (Math.hypot(cx - d[0] * t, cy - d[1] * t, cz - d[2] * t) > 9.4) return -1;
  const p = _v.set(...o).applyMatrix4(MI), q = _w.set(...d).transformDirection(MI), lo = [p.x, p.y, p.z], ld = [q.x, q.y, q.z]; let best = -1;
  for (const b of HULL) { const h = G.rayBox(lo, ld, [b[0], b[1], b[2]], [b[3], b[4], b[5]], best < 0 ? max : best); if (h >= 0 && (best < 0 || h < best)) best = h; }
  return best;
}
function blast(p, R, dmg, by) {
  if (s.wreck > 0) return; const q = _v.copy(p).applyMatrix4(MI), z = clamp(q.z, -2.6, 7.5), d = Math.max(0, Math.hypot(q.x, q.y - 1.8, q.z - z) - (z < 2.4 ? 1.1 : 0.4)); if (d < R) hit(dmg * 1.7 * Math.pow(1 - d / R, 0.7), by);
}
function report() {                                    // for the other phones, if this one flies it
  const f = v => Math.round(v * 1000) / 1000;
  return claim.on ? [I, claim.n, r2(s.pos.x), r2(s.pos.y), r2(s.pos.z), r2(s.vel.x), r2(s.vel.y), r2(s.vel.z), f(s.yaw), f(s.pitch), f(s.roll), r2(s.spin), Math.round(s.hp), r2(Math.max(0, s.wreck)), s.land ? 1 : 0, s.by] : null;
}
const self = {
  I, pad, s, claim, M, MI, act, getOut, options, reachable, step, sound, draw, ray, hit, blast, report, fly, toPad,
  gotHit(from, d) { if (live() && mine() && s.wreck <= 0 && !friend(from)) hurt(clamp(d, 0, 400), from.id); },
  reset() { claim.n = 0; claim.on = true; claim.lost = 0; tgt = null; wasWreck = false; toPad(); },
  hush() { if (snd) { snd.stop(); snd = null; } },
  get model() { return model; }, set model(m) { model = m; }, get cols() { return cols; },
};
toPad(); return self;
}

/* ================= all of them ================= */
function leave(e) { e.seat = 0; e.noNade = false; e.stance = 0; if (e === G.me) G.seated(); }
function choose() {                                    // which helicopter the two buttons are about, and what they would do
  const e = G.me; state.m = null; state.opt = [null, null]; if (!live() || !e || e.dead || G.match.over) return;
  if (e.seat) { state.m = of(e); if (state.m) state.opt = state.m.options(); return; }
  for (const h of [...H].sort((a, b) => a.s.pos.distanceToSquared(e.pos) - b.s.pos.distanceToSquared(e.pos))) { const o = h.options(); if (o[0]) { state.m = h; state.opt = o; return; } }
}

/* ---------------- model ---------------- */
let data = null, loading = null;
function load(url) {
  if (loading) return loading;
  const get = n => fetch(url).then(r => { if (!r.ok) throw new Error('helicopter ' + r.status); return r.json(); }).catch(e => new Promise(ok => setTimeout(ok, Math.min(2000 * n, 10000))).then(() => get(n + 1)));
  return (loading = get(1).then(j => {
    const raw = t => { const b = atob(t), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }; data = { hub: j.hub, tailhub: j.tailhub };
    for (const k of ['body', 'rotor', 'tail', 'glass']) {
      const q = j[k], g = new T.BufferGeometry(), P = new Int16Array(raw(q.p)), F = new Float32Array(P.length); for (let i = 0; i < P.length; i++) F[i] = P[i] * q.q;
      g.setAttribute('position', new T.BufferAttribute(F, 3)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(raw(q.nr)), 3, true)); g.setAttribute('color', new T.BufferAttribute(new Uint8Array(raw(q.c)), 3, true)); g.setIndex(new T.BufferAttribute(new Uint16Array(raw(q.i)), 1)); data[k] = g;
    }
    return data;
  }));
}
function discTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const d = Math.hypot(x - 127.5, y - 127.5) / 127.5, a = Math.atan2(y - 127.5, x - 127.5), i = (y * 256 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = d > 0.985 || d < 0.07 ? 0 : 255 * (0.42 + 0.3 * Math.pow(0.5 + 0.5 * Math.cos(a * 4), 3)) * (0.75 + 0.25 * d); }
  g.putImageData(im, 0, 0); return new T.CanvasTexture(c);
}
// room.js has its materials ready (green, tan): put the helicopters into the room
W.onRoom = (m, group, plastic) => {
  if (!m.helis) return;
  load(m.room + 'heli.json').then(d => {
    if (!G || G.world.group !== group) return;
    const g = {}, tex = discTex(), rotorDisc = new T.CircleGeometry(4.98, 48), tailDisc = new T.CircleGeometry(0.92, 24); for (const k of ['body', 'rotor', 'tail', 'glass']) g[k] = d[k].clone();
    for (const h of H) {
      const tan = h.pad.side === 2, pl = plastic[tan ? 1 : 0], root = new T.Group(); root.matrixAutoUpdate = false; root.name = 'heli';
      const mk = (g, mt, sh) => { const q = new T.Mesh(g, mt); q.castShadow = !!sh; q.receiveShadow = true; return q; };
      const rotor = new T.Group(), tail = new T.Group(); rotor.position.set(...d.hub); tail.position.set(...d.tailhub); rotor.rotation.y = 0.5 + h.I;
      root.add(mk(g.body, pl.mat, true), rotor, tail); rotor.add(mk(g.rotor, pl.mat, true)); tail.add(mk(g.tail, pl.mat, true));
      const gl = mk(g.glass, pl.glass, false); gl.renderOrder = 3; root.add(gl);
      const discMat = new T.MeshBasicMaterial({ map: tex, color: tan ? '#c4aa7c' : '#86a56a', transparent: true, depthWrite: false, side: T.DoubleSide, opacity: 0.3 });
      const disc = new T.Mesh(rotorDisc, discMat), tdisc = new T.Mesh(tailDisc, discMat); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.46; disc.renderOrder = 4; rotor.add(disc); tdisc.rotation.y = Math.PI / 2; tdisc.position.x = 0.14; tail.add(tdisc);
      h.model = { root, rotor, tail, disc, tdisc, discMat, mat: pl.mat }; group.add(root); h.draw(0);
    }
  });
};
W.hooks.end.push(m => {
  H.forEach(h => h.hush()); H.length = 0; while (bits.length) { const b = bits.pop(); if (b.m.parent) b.m.parent.remove(b.m); }
  (m.helis || []).forEach((p, i) => H.push(machine(i, p)));
});

/* ---------------- buttons and labels ---------------- */
const LABEL = { fly: 'Fly', ride: 'Ride in the back', out: 'Get out' }; let shown = '';
function hud() {
  const $ = id => document.getElementById(id), me = G.me, mach = live() && me && !me.dead ? of(me) : null, s = mach ? mach.s : { hp: 0 }, o = state.opt, k = G.keyNames(), seat = mach ? me.seat : 0;
  const txt = o.map((x, i) => { if (!x) return ''; const t = i && me.seat === 2 && x === 'fly' ? 'Take the controls' : i && me.seat === 1 ? 'Move to the back' : LABEL[x]; return k[i] ? `<b>${k[i]}</b>${t}` : t; }), key = txt.join('|') + seat + (seat ? Math.ceil(s.hp) : '') + (seat === 1 && G.now() < hint);
  if (key === shown) return; shown = key;
  ['heliUse', 'heliUse2'].forEach((id, i) => { const el = $(id); if (!el) return; el.innerHTML = txt[i]; el.classList.toggle('hide', !txt[i]); });
  const h = $('hud'); h.classList.toggle('pilot', seat === 1); h.classList.toggle('rider', seat === 2);
  const b = $('heliHp'); if (b) { b.classList.toggle('hide', !seat); $('heliFill').style.width = 100 * s.hp / HP + '%'; b.classList.toggle('low', s.hp < HP * 0.35); }
  const q = $('heliHint'); if (q) { const t = seat === 1 && G.now() < hint; q.classList.toggle('hide', !t); if (t) q.textContent = G.flyHint(); }
}

const state = { opt: [null, null], m: null };
const cur = () => of(G && G.me) || H[0] || null;       // mine, else the first: for the tests
window.VB_HELI = {
  init(g) { G = g; },
  reset() { shown = '?'; state.opt = [null, null]; state.m = null; H.forEach(h => h.reset()); G.seated(); },
  /* the two buttons: first = get in or out, second = the other seat */
  input(use, use2) { choose(); if ((use || use2) && state.m) { state.m.act(state.opt[use ? 0 : 1]); choose(); } return !!state.opt[0]; },
  prompt() { choose(); return !!state.opt[0]; },
  control(f, d, up, yaw) { ctl.f = f; ctl.s = d; ctl.up = up; ctl.yaw = yaw; },
  step(dt, simDt) { if (!live()) return; for (const e of G.ents) if (e.seat && (e.dead || !H[e.heli])) leave(e); H.forEach(h => h.step(dt, simDt)); },
  hud, of,
  frame(dt) { stepBits(dt); H.forEach(h => { h.sound(dt); h.draw(dt); }); },
  /* does the seat say where this soldier is? */
  holds(e) { const h = of(e); return !!h && !(h.s.wreck > 0); },
  /* after game.js has placed the soldiers: seat them, tipped with the helicopter */
  pose(e) { const h = of(e), r = e.model.root; if (!h) return; r.position.copy(e.pos); _e.set(h.s.pitch, h.s.yaw, h.s.roll); r.quaternion.setFromEuler(_e); if (e.seat === 2) r.quaternion.multiply(Q.setFromAxisAngle(_v.set(0, 1, 0), angDiff(h.s.yaw, e.yaw))); },
  /* the pilot's view: behind and above the helicopter, or from the seat */
  camera(cam, tp, yaw, pitch) {
    const h = of(G.me); if (!h) return; const s = h.s;
    if (!tp) { cam.position.set(...EYE).applyMatrix4(h.M); cam.rotation.set(pitch, yaw, s.roll * 0.35); return; }
    const c = _w.set(s.pos.x, s.pos.y + 3.4, s.pos.z), k = Math.cos(pitch), d = _v.set(Math.sin(yaw) * k, -Math.sin(pitch), Math.cos(yaw) * k).multiplyScalar(12.5); d.y += 1.6;
    const L = d.length(); d.divideScalar(L); const t = G.rayWorld([c.x, c.y, c.z], [d.x, d.y, d.z], L); cam.position.copy(c).addScaledVector(d, Math.max(2.5, t - 0.4)); cam.rotation.set(pitch, yaw, 0);
  },
  /* first solid part of any helicopter a bullet meets, or -1; `last` says which helicopter that was */
  last: 0,
  ray(o, d, max, by) { let best = -1; if (live()) for (const h of H) { const t = h.ray(o, d, best < 0 ? max : best, by); if (t >= 0 && (best < 0 || t < best)) { best = t; this.last = h.I; } } return best; },
  hit(d, by, i = this.last) { if (H[i]) H[i].hit(d, by); },
  side: i => H[i] ? H[i].pad.side : 0,
  blast(p, R, dmg, by) { if (live()) H.forEach(h => h.blast(p, R, dmg, by)); },
  /* a hit from another phone; to = 'heli0', 'heli1' or somebody's id. Returns whether it was meant for a helicopter */
  gotHit(to, from, d) { const m = /^heli(\d)$/.exec(to); if (!m) return false; if (from && H[m[1]]) H[m[1]].gotHit(from, d); return true; },
  /* online: what this phone sends, and what the others sent */
  presence() { return live() && G.me ? { hs: G.me.seat ? G.me.seat + 2 * G.me.heli : 0, hv: H.map(h => h.report()).filter(Boolean) } : null; },
  read(e, pr) {
    const n = Number.isInteger(pr.hs) && pr.hs > 0 && pr.hs <= 2 * H.length ? pr.hs : 0, c = clamp; e.seat = n ? (n - 1) % 2 + 1 : 0; if (n) e.heli = (n - 1) >> 1;
    e.hv = []; if (!Array.isArray(pr.hv)) return;
    for (const h of pr.hv.slice(0, 4)) if (Array.isArray(h) && h.length >= 15 && h.slice(0, 15).every(Number.isFinite) && H[h[0]]) {
      e.hv[h[0]] = { n: h[1], p: [c(h[2], -60, 60), c(h[3], -1, 80), c(h[4], -60, 60)], v: [c(h[5], -30, 30), c(h[6], -30, 30), c(h[7], -30, 30)], r: [h[8], c(h[9], -1, 1), c(h[10], -1, 1)], spin: c(h[11], 0, 1), hp: c(h[12], 0, HP), w: c(h[13], 0, BACK_AFTER), land: !!h[14], by: typeof h[15] === 'string' ? h[15] : null, age: 0 };
    }
  },
  /* a bit of plastic that flies off somebody (beasts.js); side 2 = tan */
  shard(p, side, vel, size) { const h = H.find(h => h.model && (h.pad.side === 2) === (side === 2)); if (h && bits.length < 60) shard(p, h.model.mat, vel, size); },
  HP, all: H, get s() { return cur() && cur().s; }, get claim() { return cur() && cur().claim; }, get matrix() { return cur().M; }, get inverse() { return cur().MI; }, get on() { return !!cur() && !(cur().s.wreck > 0); }, get model() { return cur() && cur().model; },
  dbg: { CY, HULL, fly: dt => cur().fly(dt), toPad: () => cur().toPad(), act: o => cur().act(o), options: () => { choose(); return state.opt; }, get cols() { return cur().cols; } },
};
})();
