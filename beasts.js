/* VIER BRÜDER — the toys that come alive (Toy Room). Jump onto the red switch of the power strip and the T-rex, the two horned dinosaurs
   and the lion wake up, hunt everybody in the match and eat them; when they are done the light goes out for a moment and they stand
   where they always stood, plastic again. They can be beaten: every hit costs them health (hurt), a bar over their head shows what is left,
   many hits at once make them stagger, and one that has none left falls over and lies there until the light goes out. Whoever was eaten is
   left alone afterwards, unless they shoot at one.
   A map gets them with `beasts: [{ k, x, y, z, yaw }]` (k: rex, tri, sty, lion), `button: { x, y, z, yaw }`, and boxes with `beast: n` for
   what stops you while number n is a toy. How they are built and move: beastrig.js. game.js calls the functions at the bottom of this file.
   Online, one phone decides where they go for everybody: the one whose player pressed the switch (highest number wins, as with the
   helicopters). It sends them in its presence field bs; the others draw them from that. If it leaves, another one carries on.
   Every phone lets its own soldiers be eaten: when an animal has caught somebody (EAT) who is run by this phone.
   Hits are found by the phone of whoever fired and sent to 'beast0' .. 'beast3'; the phone that decides takes them off. */
(() => {
'use strict';
const T = window.THREE, W = window.VB_WORLD, RIG = window.VB_BEASTRIG; if (!T || !W || !W.hooks || !RIG) return;
const V3 = T.Vector3, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k, rnd = (a, b) => a + Math.random() * (b - a), r2 = v => Math.round(v * 100) / 100;
const RAD = Math.PI / 180, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, ease = (dt, w) => 1 - Math.exp(-w * dt);
const TOY = 0, WAKE = 1, HUNT = 2, LEAP = 3, BITE = 4, EAT = 5, ROAR = 6, HURT = 7, DOWN = 8;   // what one of them is doing
const ON = 1, END = 2, LONGEST = 80, FIGHT = 200, GIVE_UP = 16, END_T = 3.4, HOME_T = 2.55;   // the whole thing: on, coming to an end; seconds
const G9 = 24;                                         // how fast they fall
/* r: room it needs to either side, step: climbs over things this high, tall: walks under things higher than this; run m/s, acc, turn rad/s;
   delay: seconds until it wakes, wake: how long that takes; roarT: how long it roars; bite, hit: length of a snap and when the jaws close; eat, hide: length of a meal and when
   its victim is gone; grab: how close the mouth has to get; blob: the soft shadow under it [half length, half width, how dark]; ref: its mirror image
   on the floor [half width, half height, half length, middle, colour];
   hp: what it takes to beat it with one player in the match (CREW more for every other one; an assault rifle does 22 a hit, 660 a magazine);
   fall: how long it takes to tip over */
const CREW = 0.4, HEAD = 1.5, BLAST = 2.2, BOTS = 0.3, STAGGER = 0.2;   // times the damage: at the head, by rockets and grenades, by bots; share of its health at once that makes it stagger
const WHO = {
  rex: { name: 'the T-rex', hp: 3600, fall: 1.15, r: 1.7, step: 2.1, tall: 8.4, run: 8.8, acc: 7, turn: 1.9, delay: 0.5, wake: 4.5, roarT: 2.4, bite: 0.66, hit: 0.34, eat: 3.3, hide: 2.12, grab: 1.7, eye: 6, foot: 0.8, weight: 4, blob: [5, 2.2, 0.42], ref: [1.25, 1.6, 4.4, 5.2, [0.20, 0.22, 0.10]], roar: ['rex_roar', 2.4], growl: ['rex_growl', 1], tread: ['beast_step', 1.1, 0.85] },
  tri: { name: 'the triceratops', hp: 1900, fall: 0.8, r: 1.15, step: 1.0, tall: 3.7, run: 7.8, acc: 9, turn: 2.4, delay: 1.6, wake: 3.6, roarT: 1.5, bite: 0.56, hit: 0.28, eat: 2.7, hide: 1.55, grab: 1.35, eye: 2.4, foot: 0.42, weight: 3, blob: [2.6, 1.15, 0.5], ref: [0.85, 0.85, 2.0, 1.75, [0.20, 0.14, 0.09]], roar: ['tri_roar', 1.7], growl: ['tri_roar', 0.5], tread: ['beast_step', 0.42, 1.3] },
  sty: { name: 'the styracosaurus', hp: 1150, fall: 0.62, r: 0.85, step: 0.8, tall: 2.5, run: 8.2, acc: 11, turn: 2.9, delay: 2.0, wake: 3.2, roarT: 1.1, bite: 0.5, hit: 0.26, eat: 2.6, hide: 1.5, grab: 1.2, eye: 1.7, foot: 0.3, weight: 1, blob: [1.8, 0.85, 0.5], ref: [0.6, 0.6, 1.5, 1.2, [0.22, 0.17, 0.10]], roar: ['sty_roar', 1.5], growl: ['sty_roar', 0.45], tread: ['beast_step', 0.3, 1.55] },
  lion: { name: 'the lion', hp: 700, fall: 0.55, r: 0.75, step: 0.9, tall: 2.6, run: 10.4, acc: 15, turn: 3.6, delay: 1.1, wake: 4.1, roarT: 2.0, bite: 0.5, hit: 0.24, eat: 3.0, hide: 2.05, grab: 1.2, eye: 1.8, foot: 0.24, weight: 2, blob: [1.7, 0.6, 0.5], ref: [0.42, 0.55, 1.4, 1.35, [0.40, 0.26, 0.11]], roar: ['lion_roar', 2.1], growl: ['lion_growl', 0.9], tread: ['beast_paw', 0.5, 1] },
};
let G = null, kit = null, btn = null, bars = null, mats = null, rigs = null, msgT = 0, shake = 0;
const B = [];                                          // the map's animals
const ev = { phase: 0, t: 0, k: 0, idle: 0, eaten: new Set(), by: new Map(), hit: -99, calm: 0 };   // k: number of this waking; by: who was eaten by which one, for the kill list
const claim = { n: 0, on: false, lost: 0 };            // is this phone the one that decides?
const _p = new V3(), _q = new V3(), _d = new V3(), _m = [0, 0, 0];

const live = () => !!(G && B.length && G.match), find = id => G.ents.find(e => e.id === id) || null;
const chest = (e, o = _p) => o.set(e.pos.x, e.pos.y + G.tallOf(e) * 0.6, e.pos.z);

/* ================= one animal ================= */
function animal(I, home) {
  const k = WHO[home.k];
  return { I, k, id: home.k, home, st: TOY, t: 0, tp: 0, pos: [home.x, home.y || 0, home.z], yaw: home.yaw, vel: [0, 0, 0], sp: 0, tgt: null, spot: null, boxes: [], solid: true, rig: null, path: null, wp: null, think: 0, cool: 0, stuck: 0, miss: 0, skip: new Map(), jump: null, growlT: 2, net: null, hp: k.hp, max: k.hp, sore: 0, steady: 0, foe: null, foeT: -99, slide: -1, lie: null, held: null, cry: k.hp,
    c: { pos: null, yaw: 0, vel: null, wake: 0, look: [0, 0, 0], reach: null, reachW: 0, jaw: 0, neck: 0, head: 0, shakeY: 0, shakeR: 0, crouch: 0, air: false, tremble: 0, snap: false, ground: null, step: null } };
}
function set(b, st, tgt = b.tgt, t = 0) {
  if (st !== DOWN) stand(b);
  b.st = st; b.t = t; b.tp = t > 0.5 ? t : -1; b.tgt = tgt; b.path = null; b.done = b.still = false;
  if (st === EAT) { const e = find(tgt); if (e) { const p = chest(e); b.spot = [p.x, p.y, p.z]; ev.eaten.add(tgt); ev.by.set(tgt, { b, at: G.now() }); } else b.spot = [b.pos[0] - Math.sin(b.yaw) * 2, b.pos[1] + 0.8, b.pos[2] - Math.cos(b.yaw) * 2]; }
}
function toToy(b) {
  b.st = TOY; b.t = b.tp = 0; b.tgt = b.spot = b.path = b.wp = b.jump = b.net = null; b.vel = [0, 0, 0]; b.sp = b.cool = b.stuck = b.miss = 0; b.skip.clear(); b.hp = b.cry = b.max; b.sore = b.steady = 0; b.foe = b.cover = b.roam = null; b.foeT = -99; stand(b); b.pos = [b.home.x, b.home.y || 0, b.home.z]; b.yaw = b.home.yaw;
  if (b.rig) b.rig.toy(b.pos, b.yaw); solid(b, true);
}
/* a beaten one lies in the way */
function lie(b) {
  if (b.lie || !b.rig) return; b.lie = b.rig.solids(b).map(q => G.addCol(q)); G.world.grid = null; way.key = ''; mind();
  for (const e of G.ents) if (e.kind !== 'remote' && !e.dead && !e.seat && !G.freeAt(e)) aside(e, b);
}
function stand(b) { if (!b.lie) return; const w = G.world; for (const r of b.lie) { const i = w.boxes.indexOf(r); if (i >= 0) w.boxes.splice(i, 1); } b.lie = null; w.grid = null; way.key = ''; mind(); }
const mind = () => { if (window.VB_CTF && G.world.map.flags) VB_CTF.shut(B.flatMap(q => q.lie || [])); };   // the bots walk round them
/* what stops you is only there while it is a toy */
function solid(b, on) {
  if (b.solid === on) return; b.solid = on; const w = G.world;
  if (!on) for (const r of b.boxes) { const i = w.boxes.indexOf(r); if (i >= 0) w.boxes.splice(i, 1); } else w.boxes.push(...b.boxes);
  w.grid = null; way.key = '';
  if (on && G.match) for (const e of G.ents) if (e.kind !== 'remote' && !e.dead && !e.seat && !G.freeAt(e)) aside(e, b);
}
function aside(e, b) {                                 // somebody stands where the toy is back: to the nearest free place
  const x = e.pos.x, z = e.pos.z, y = e.pos.y;
  for (let r = 0.5; r < 14; r += 0.5) for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 + r; e.pos.set(x + Math.cos(a) * r, y, z + Math.sin(a) * r); const h = G.supportY(e.pos.x, e.pos.z, y + 0.4); if (h > y - 3) { e.pos.y = h; if (G.freeAt(e) && inside(e.pos.x, e.pos.z, 0.6)) { e.vel.set(0, 0, 0); return; } } }
  e.pos.set(x, y, z);
}
const inside = (x, z, r) => { const m = G.world.map.bounds; return x > m[0] + r && x < m[2] - r && z > m[1] + r && z < m[3] - r; };

/* ================= finding the way =================
   A grid of one-metre squares for each of them: where it has room. Whatever is lower than `step` it walks over (the feet find their own height). */
const CS = 1, FAR = 1e9, way = { key: '', bins: null, g: {} };
function bins() {                                      // the map's boxes sorted into squares of 3 m
  const w = G.world, m = w.map.bounds, key = w.boxes.length + '|' + (way.heli = helis()); if (way.key === key && way.of === w.boxes) return way;
  const nx = Math.ceil((m[2] - m[0]) / 3) + 1, nz = Math.ceil((m[3] - m[1]) / 3) + 1, L = Array.from({ length: nx * nz }, () => []);
  for (const b of w.boxes) { const i0 = clamp(Math.floor((b.mn[0] - 1.8 - m[0]) / 3), 0, nx - 1), i1 = clamp(Math.floor((b.mx[0] + 1.8 - m[0]) / 3), 0, nx - 1), j0 = clamp(Math.floor((b.mn[2] - 1.8 - m[1]) / 3), 0, nz - 1), j1 = clamp(Math.floor((b.mx[2] + 1.8 - m[1]) / 3), 0, nz - 1); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) L[j * nx + i].push(b); }
  Object.assign(way, { key, of: w.boxes, bins: L, bx: nx, bz: nz, x0: m[0], z0: m[1], nx: Math.ceil((m[2] - m[0]) / CS), nz: Math.ceil((m[3] - m[1]) / CS), g: {} }); return way;
}
const helis = () => window.VB_HELI ? VB_HELI.all.map(h => h.cols ? Math.round(h.s.pos.x) + ',' + Math.round(h.s.pos.z) : '-').join() : '';   // a helicopter that stands somewhere else
const around = (x, z) => way.bins[clamp(Math.floor((z - way.z0) / 3), 0, way.bz - 1) * way.bx + clamp(Math.floor((x - way.x0) / 3), 0, way.bx - 1)];
function fits(k, x, z) { if (!inside(x, z, k.r + 0.2)) return false; for (const b of around(x, z)) if (b.mx[1] > k.step && b.mn[1] < k.tall && G.inFoot(x, z, b, k.r)) return false; return true; }
function gridOf(b) {
  bins(); let g = way.g[b.id]; if (g) return g; const { nx, nz } = way, N = nx * nz, ok = new Uint8Array(N), cost = new Uint8Array(N);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) ok[j * nx + i] = fits(b.k, way.x0 + (i + 0.5) * CS, way.z0 + (j + 0.5) * CS) ? 1 : 0;
  for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const c = j * nx + i; if (ok[c]) cost[c] = 8 - ok[c - 1] - ok[c + 1] - ok[c - nx] - ok[c + nx] - ok[c - nx - 1] - ok[c - nx + 1] - ok[c + nx - 1] - ok[c + nx + 1]; }
  return (way.g[b.id] = { ok, cost, D: new Int32Array(N), P: new Int32Array(N) });
}
const cellAt = (x, z) => clamp(Math.floor((z - way.z0) / CS), 0, way.nz - 1) * way.nx + clamp(Math.floor((x - way.x0) / CS), 0, way.nx - 1), midX = c => way.x0 + (c % way.nx + 0.5) * CS, midZ = c => way.z0 + ((c / way.nx | 0) + 0.5) * CS;
function openNear(g, x, z, R = 5) { let best = -1, bd = 1e9; const c = cellAt(x, z), a = c % way.nx, q = c / way.nx | 0; if (g.ok[c]) return c; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const i = a + u, j = q + v; if (i < 0 || j < 0 || i >= way.nx || j >= way.nz) continue; const n = j * way.nx + i; if (!g.ok[n]) continue; const d = Math.hypot(midX(n) - x, midZ(n) - z); if (d < bd) { bd = d; best = n; } } return best; }
const DIR = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]], Q = Array.from({ length: 64 }, () => []);
function flood(b) {                                    // how far it is to every square from where b stands
  const g = gridOf(b), { nx, nz } = way, { D, P, ok, cost } = g; D.fill(FAR); const s = openNear(g, b.pos[0], b.pos[2]); if (s < 0) return g; g.start = s; D[s] = 0; P[s] = -1; Q[0].push(s); let left = 1;
  for (let d = 0; left > 0; d++) { const q = Q[d & 63]; for (let n = 0; n < q.length; n++) { const c = q[n]; left--; if (D[c] !== d) continue; const a = c % nx, r = c / nx | 0;
    for (const [u, v, w] of DIR) { const i = a + u, j = r + v; if (i < 0 || j < 0 || i >= nx || j >= nz) continue; const m = j * nx + i; if (!ok[m] || (u && v && !(ok[r * nx + i] && ok[j * nx + a]))) continue; const e = d + w + cost[m]; if (e < D[m]) { D[m] = e; P[m] = c; Q[e & 63].push(m); left++; } } } q.length = 0; }
  return g;
}
function straight(b, g, x, z) { const dx = x - b.pos[0], dz = z - b.pos[2], n = Math.ceil(Math.hypot(dx, dz) / 0.5); let was = g.ok[cellAt(b.pos[0], b.pos[2])]; for (let i = 1; i <= n; i++) { const o = g.ok[cellAt(b.pos[0] + dx * i / n, b.pos[2] + dz * i / n)]; if (!o && (was || i > 4)) return false; was = was || o; } return true; }
/* nothing solid between two points? slack: how close to the second one counts */
function sees(x, y, z, p, slack = 0.6) { const dx = p.x - x, dy = p.y - y, dz = p.z - z, L = Math.hypot(dx, dy, dz) || 1; return L < slack || G.rayWorld([x, y, z], [dx / L, dy / L, dz / L], L) >= L - slack; }
const slackOf = e => e.seat ? 4.5 : 0.6;

/* who is still to be eaten: everybody in the match once, on both teams */
const wanted = e => !ev.eaten.has(e.id), fresh = e => G.now() - (e.upAt || 0) < 1.2;   // just back in the fight: a moment to see where they are
const huntable = (b, e) => !!e && !e.dead && wanted(e) && !(b.skip.get(e.id) > G.now()) && !fresh(e);
function choose(b) {                                   // a target and the way there, a few times a second
  const g = flood(b), up = b.pos[1] > 0.6; let best = null, bs = FAR; const p = _q;
  for (const e of G.ents) {
    if (!huntable(b, e)) continue; chest(e, p); const y = p.y, busy = B.some(o => o !== b && o.tgt === e.id && (o.st === HUNT || o.st === LEAP || o.st === BITE));
    let s = FAR, goal = -1, how = 'walk';
    if (!up && y < b.rig.top) {
      const R = b.rig.reachAt(y), n = Math.ceil(R) + 1, a = cellAt(p.x, p.z), ai = a % way.nx, aj = a / way.nx | 0, L = [];
      for (let v = -n; v <= n; v++) for (let u = -n; u <= n; u++) { const i = ai + u, j = aj + v; if (i < 0 || j < 0 || i >= way.nx || j >= way.nz) continue; const c = j * way.nx + i; if (g.D[c] >= FAR) continue; const d = Math.hypot(midX(c) - p.x, midZ(c) - p.z); if (d > R + 0.1 || d < R * 0.4) continue; L.push([g.D[c] + Math.abs(d - R * 0.85) * 4, c]); }
      L.sort((q, w) => q[0] - w[0]); for (let i = 0, tries = 0; i < L.length && tries < 7; i += 1 + (tries * tries >> 1), tries++) { const c = L[i][1], x = midX(c), z = midZ(c), d = Math.hypot(p.x - x, p.z - z) || 1, f = b.id === 'rex' ? Math.min(2.4, d * 0.4) : 0; if (sees(x + (p.x - x) / d * f, b.k.eye, z + (p.z - z) / d * f, p, slackOf(e))) { s = L[i][0]; goal = c; break; } }
    }
    if (s >= FAR) continue; if (busy) s = s * 1.6 + 120; if (e.id === b.tgt) s *= 0.8; if (angry(b) === e.id) s = s * 0.45 - 60; if (s < bs) { bs = s; best = { e, goal, how }; }
  }
  if (!best && b.id !== 'rex') {   // nobody it can walk to: somewhere up high, or behind something. The lion climbs, the others only jump
    const L = G.ents.filter(e => huntable(b, e)).map(e => [Math.hypot(e.pos.x - b.pos[0], e.pos.y - b.pos[1], e.pos.z - b.pos[2]) + (e.id === b.tgt ? -6 : 0) - (angry(b) === e.id ? 12 : 0), e]).sort((q, w) => q[0] - w[0]).slice(0, 2);
    for (const [, e] of L) { if (best) break; if (canJump(b, e)) best = { e, goal: -1, how: 'jump' }; else if (b.id === 'lion' && catWay(b, e)) best = { e, goal: -1, how: 'climb' }; }
  }
  if (!best) { b.tgt = null; b.path = b.wp = null; b.how = 'walk'; if (!up) lurk(b, g); return; }
  if (b.tgt !== best.e.id) { b.miss = 0; b.stuck = 0; } b.tgt = best.e.id; b.how = best.how; b.path = null;
  if (best.goal >= 0) b.path = wayTo(g, best.goal);
}
const angry = b => b.foe && ev.t - b.foeT < 6 ? b.foe : null;   // who hurt it last
/* nobody it can get at: as near as it can to the closest of them, and wait there. Somebody shoots at it from up there: out of their sight.
   Nobody left to eat at all: it prowls around */
function lurk(b, g) {
  const f = b.foe && ev.t - b.foeT < 2.5 ? find(b.foe) : null, some = (lo, hi, n, ok) => { for (let i = 0, c; i < n; i++) if (g.D[c = Math.random() * g.D.length | 0] < hi && g.D[c] > lo && ok(c)) return c; return null; };
  if (f && !f.dead) { const p = chest(f, new V3()), hid = c => !sees(midX(c), b.k.eye, midZ(c), p, 0.8); b.roam = null; b.coverT = ev.t + 4.5; if (b.cover == null || !hid(b.cover)) b.cover = some(30, 400, 160, hid); }
  if (b.cover != null) { if (ev.t < b.coverT) { b.lurk = b.foe; b.path = g.D[b.cover] < FAR ? wayTo(g, b.cover) : null; return; } b.cover = null; }
  if (!G.ents.some(e => !e.dead && wanted(e))) { b.lurk = null; if (b.roam == null || ev.t > b.roamT || Math.hypot(midX(b.roam) - b.pos[0], midZ(b.roam) - b.pos[2]) < 1.5) { b.roam = some(60, 300, 200, () => true); b.roamT = ev.t + 7; } if (b.roam != null && g.D[b.roam] < FAR) b.path = wayTo(g, b.roam); return; }
  b.roam = null;
  let e = null, d = FAR; for (const q of G.ents) if (huntable(b, q)) { const s = Math.hypot(q.pos.x - b.pos[0], q.pos.z - b.pos[2]) + (q.id === b.lurk ? -8 : 0); if (s < d) { d = s; e = q; } } b.lurk = e && e.id; if (!e) return;
  let c = -1; d = Math.hypot(e.pos.x - b.pos[0], e.pos.z - b.pos[2]) - 1.5; for (let i = 0; i < g.ok.length; i++) if (g.D[i] < FAR) { const s = Math.abs(Math.hypot(midX(i) - e.pos.x, midZ(i) - e.pos.z) - 2) + g.D[i] * 0.004; if (s < d) { d = s; c = i; } }
  if (c >= 0) b.path = wayTo(g, c);
}
const wayTo = (g, c) => { const L = []; for (; c >= 0 && L.length < 400; c = g.P[c]) L.push(c); return L.reverse(); };
/* the lion can go wherever a soldier can: the finer grid that the bots use for Capture The Flag */
function catWay(b, e) {
  const N = window.VB_CTF && VB_CTF.dbg, w = G.world; if (!N || !w.map.flags) return null; const F = N.field('beast' + b.I, e.pos.x, e.pos.y, e.pos.z); if (!F) return null; const n = N.nav, i = N.nearest(b.pos[0], b.pos[1], b.pos[2], 4); if (i < 0 || F.D[i] >= FAR) return null;
  const [gx, gz] = N.midOf(F.goal); if (Math.hypot(gx - e.pos.x, gz - e.pos.z) > 2.4 || Math.abs(n.H[F.goal] - e.pos.y) > 1.6) return null; b.cat = F; return { d: F.D[i] / 2 };
}
/* ---- jumping ---- */
function arc(x0, y0, z0, x1, y1, z1, more = 0) {       // speed and time of a jump from one point to another
  const L = Math.hypot(x1 - x0, z1 - z0), top = Math.max(y0, y1) + 0.8 + 0.07 * L + more, vy = Math.sqrt(2 * G9 * (top - y0)), t = vy / G9 + Math.sqrt(2 * (top - y1) / G9); return { v: [(x1 - x0) / t, vy, (z1 - z0) / t], T: t, y: y1 };
}
function clear(b, a) { let x = b.pos[0], y = b.pos[1] + 0.9, z = b.pos[2]; const n = 7, y0 = y; for (let i = 1; i <= n; i++) { const t = a.T * i / n * (i === n ? 0.94 : 1); _p.set(b.pos[0] + a.v[0] * t, y0 + a.v[1] * t - G9 / 2 * t * t, b.pos[2] + a.v[2] * t); if (!sees(x, y, z, _p, 0.02)) return false; x = _p.x; y = _p.y; z = _p.z; } return true; }
function standsAt(e) { let h = 0; for (const q of G.world.boxes) if (q.mx[1] > h && q.mx[1] <= e.pos.y + 0.3 && G.inFoot(e.pos.x, e.pos.z, q, 0.38)) h = q.mx[1]; return h; }
function canJump(b, e) {
  const dx = e.pos.x - b.pos[0], dz = e.pos.z - b.pos[2], d = Math.hypot(dx, dz); if (e.seat ? e.pos.y > b.pos[1] + 8 : e.pos.y > b.pos[1] + 11) return false; if (d < 1.5 || d > (b.id === 'lion' ? 15 : 9)) return false;
  const s = Math.max(0, d - (e.seat ? 2.2 : 1.1)) / d, y = e.seat || e.onGround ? e.pos.y : standsAt(e); for (const more of [0, 1.6]) { const a = arc(b.pos[0], b.pos[1], b.pos[2], b.pos[0] + dx * s, y, b.pos[2] + dz * s, more); if (clear(b, a)) { b.jump = a; return true; } } return false;
}
function downFrom(b) {                                 // from something high to the floor: the nearest good place that it can jump to
  const g = gridOf(b), L = [], c = cellAt(b.pos[0], b.pos[2]), main = biggest(g), h = b.home.x === b.pos[0] ? b.home.yaw : null, n = h == null ? 15 : 11;
  for (let v = -n; v <= n; v++) for (let u = -n; u <= n; u++) { const i = c % way.nx + u, j = (c / way.nx | 0) + v; if (i < 0 || j < 0 || i >= way.nx || j >= way.nz) continue; const q = j * way.nx + i; if (!main[q] || g.cost[q] > (h == null ? 3 : 1)) continue; const d = Math.hypot(u, v); if (d < 3) continue; L.push([d + (h == null ? g.cost[q] : 3 * Math.abs(wrap(Math.atan2(-u, -v) - h))), q]); }
  L.sort((a, b) => a[0] - b[0]); for (let i = 0; i < Math.min(L.length, 60); i++) for (const more of [0.6, 2.2, 3.8]) { const a = arc(b.pos[0], b.pos[1], b.pos[2], midX(L[i][1]), 0, midZ(L[i][1]), more); if (clear(b, a)) return a; } return L.length ? arc(b.pos[0], b.pos[1], b.pos[2], midX(L[0][1]), 0, midZ(L[0][1]), 2.5) : null;
}
function biggest(g) {                                  // the squares of the largest connected piece of floor
  if (g.main) return g.main; const N = g.ok.length, id = new Int32Array(N); let best = 0, bn = 0, k = 0; const { nx, nz } = way;
  for (let s = 0; s < N; s++) { if (!g.ok[s] || id[s]) continue; k++; const q = [s]; id[s] = k; for (let i = 0; i < q.length; i++) { const c = q[i], a = c % nx, r = c / nx | 0; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = a + u, y = r + v; if (x < 0 || y < 0 || x >= nx || y >= nz) continue; const m = y * nx + x; if (g.ok[m] && !id[m]) { id[m] = k; q.push(m); } } } if (q.length > bn) { bn = q.length; best = k; } }
  return (g.main = Uint8Array.from(id, v => v === best ? 1 : 0));
}

/* ================= what they do (only on the phone that decides) ================= */
function walk(b, x, z, dt, slow = 1) {                 // turn towards a point and go
  const k = b.k, dx = x - b.pos[0], dz = z - b.pos[2], d = Math.hypot(dx, dz), turn = wrap(Math.atan2(-dx, -dz) - b.yaw), lim = k.turn * (1 + 0.5 * (1 - b.sp / k.run)) * dt; if (d > 0.05) b.yaw = wrap(b.yaw + clamp(turn, -lim, lim));
  const want = k.run * slow * (b.hp < b.max * 0.3 ? 0.8 : 1) * (Math.abs(turn) > 1.5 ? 0.06 : Math.max(0.12, Math.cos(Math.min(1.5, Math.abs(turn) * 1.15)))) * Math.min(1, d / 1.2 + 0.15); b.sp += clamp(want - b.sp, -k.acc * 2 * dt, k.acc * dt);
  go(b, -Math.sin(b.yaw) * b.sp, -Math.cos(b.yaw) * b.sp, dt);
}
function along(b) {                                    // the farthest point of its way that it can go straight to
  const g = gridOf(b), L = b.path; let i = Math.min(L.length - 1, b.stuck > 0.5 ? 1 : 22); while (i > 0 && !straight(b, g, midX(L[i]), midZ(L[i]))) i -= i > 8 ? 3 : 1; i = Math.max(0, i); const x = midX(L[i]), z = midZ(L[i]); return { x, z, near: i === L.length - 1 && Math.hypot(x - b.pos[0], z - b.pos[2]) < 0.9 };
}
function halt(b, dt, yaw) { b.sp = Math.max(0, b.sp - b.k.acc * 2 * dt); if (yaw != null) { const lim = b.k.turn * 1.3 * dt; b.yaw = wrap(b.yaw + clamp(wrap(yaw - b.yaw), -lim, lim)); } go(b, -Math.sin(b.yaw) * b.sp, -Math.cos(b.yaw) * b.sp, dt); }
function go(b, vx, vz, dt) {                           // never into a wall: slide along it. The same squares as for the way, so that it can always go where the way goes
  const x = b.pos[0], z = b.pos[2]; let nx = x + vx * dt, nz = z + vz * dt;
  if (b.pos[1] < 0.6 && b.how !== 'climb') { const g = gridOf(b), free = (q, w) => g.ok[cellAt(q, w)]; if (free(x, z) && !free(nx, nz)) { if (free(nx, z)) nz = z; else if (free(x, nz)) nx = x; else { nx = x; nz = z; } } }
  if (!inside(nx, nz, b.k.r)) { const m = G.world.map.bounds, r = b.k.r; nx = clamp(nx, m[0] + r, m[2] - r); nz = clamp(nz, m[1] + r, m[3] - r); }
  if (dt > 0) { b.vel[0] = (nx - x) / dt; b.vel[2] = (nz - z) / dt; } b.vel[1] = 0; b.pos[0] = nx; b.pos[2] = nz;
}
function apart(dt) {                                   // they don't walk through each other: the lighter one gives way
  for (const b of B) for (const o of B) {
    if (b === o || b.k.weight > o.k.weight || !b.rig || b.st === TOY || o.st === TOY || b.st === LEAP || o.st === LEAP || b.st === WAKE || b.st === DOWN || o.st === DOWN || Math.abs(b.pos[1] - o.pos[1]) > 3) continue;
    const dx = b.pos[0] - o.pos[0], dz = b.pos[2] - o.pos[2], d = Math.hypot(dx, dz) || 0.01, need = b.k.r + o.k.r + 0.9; if (d >= need) continue;
    const s = (need - d) * Math.min(1, dt * 5), a = Math.atan2(dz, dx), waits = q => q.st === HUNT && !q.tgt, shove = (q, a) => { const x = q.pos[0] + Math.cos(a) * s, z = q.pos[2] + Math.sin(a) * s; if (q.pos[1] < 0.6 && !gridOf(q).ok[cellAt(x, z)]) return false; q.pos[0] = x; q.pos[2] = z; return true; };
    if (b.k.weight === o.k.weight && b.I > o.I) continue; if (b.tgt && waits(o)) { shove(o, a + Math.PI); continue; } if (![0, 0.9, -0.9, 1.5, -1.5].some(t => shove(b, a + t)) && o.st === HUNT) shove(o, a + Math.PI);
  }
}
function decide(b, dt) {
  const k = b.k, e = b.tgt ? find(b.tgt) : null; b.t += dt; b.cool -= dt;
  if (b.st === TOY) return;
  if (b.st === WAKE) { b.vel = [0, 0, 0]; b.sp = 0; if (b.t >= k.wake) { if (b.pos[1] > 1) { const a = downFrom(b); if (a) return jump(b, a, null); } set(b, HUNT, null); b.think = 0; } return; }
  if (b.st === LEAP) return fly(b, e, dt);
  if (b.st === DOWN) { const y = Math.max(0, G.supportY(b.pos[0], b.pos[2], b.pos[1] - 0.1)); if (b.pos[1] > y + 0.05) { b.vy -= G9 * dt; b.pos[0] += b.vel[0] * dt; b.pos[2] += b.vel[2] * dt; b.pos[1] = Math.max(y, b.pos[1] + b.vy * dt); } else if (!b.lie) { b.pos[1] = y; halt(b, dt); } else b.vel = [0, 0, 0]; return; }
  if (b.how !== 'climb' || b.st === EAT) { const y = b.pos[1] > 0.6 ? Math.max(0, G.supportY(b.pos[0], b.pos[2], b.pos[1] + 0.4)) : 0; b.pos[1] += (y - b.pos[1]) * ease(dt, 9); }   // down to what is under it; low things its feet find by themselves
  if (b.st === ROAR) { halt(b, dt); if (b.t > 0.6 + b.k.roarT && ev.phase === ON) { set(b, HUNT, null); b.think = 0; } return; }
  if (b.st === EAT) { halt(b, dt); if (b.t >= k.eat) { b.fed = (b.fed || 0) + 1; if (Math.random() < 0.4 && B.every(o => o === b || o.st !== ROAR) && !hungryNear(b)) set(b, ROAR, null); else set(b, HUNT, null); b.think = 0; } return; }
  if (b.st === BITE) return snap(b, e, dt);
  if (b.st === HURT) { halt(b, dt); if (b.t > 0.8) { set(b, HUNT, null); b.think = 0; } return; }
  // hunting
  if ((b.clock = (b.clock || 0) + dt) >= 0.5) { const m = b.mark || b.pos; b.slow = Math.hypot(b.pos[0] - m[0], b.pos[2] - m[2]) < 0.35; b.mark = b.pos.slice(); b.clock = 0; }   // is it getting anywhere? Also when another one is in its way
  if (G.match.over || ev.phase !== ON) { b.tgt = null; b.wp = null; return halt(b, dt); }
  if ((b.think -= dt) <= 0 || !huntable(b, e)) { if (b.think <= 0 || b.tgt) { b.think = 0.32 + 0.05 * b.I; choose(b); } }
  const t = b.tgt && find(b.tgt);
  if (!t) {
    const up = b.pos[1] > 0.6; if (b.cool < -1.5 && b.id !== 'rex') { const g = gridOf(b), c = openNear(g, b.pos[0], b.pos[2]); if (up || c < 0 || !biggest(g)[c]) { const a = downFrom(b); b.cool = 0; if (a) return jump(b, a, null); } } if (up) return halt(b, dt);
    const o = b.lurk && find(b.lurk), q = b.path && along(b); b.stuck = b.slow && q && !q.near ? b.stuck + dt : 0; if (b.stuck > 2.5) { b.stuck = 0; b.cover = b.roam = null; b.think = 0; } if (q && !q.near && b.stuck < 1.6) walk(b, q.x, q.z, dt, b.cover != null ? 1 : b.roam != null ? 0.42 : 0.7); else halt(b, dt, o ? Math.atan2(b.pos[0] - o.pos.x, b.pos[2] - o.pos.z) : null); return;
  }
  const p = chest(t, _d), dx = p.x - b.pos[0], dz = p.z - b.pos[2], d = Math.hypot(dx, dz), yaw = Math.atan2(-dx, -dz), off = Math.abs(wrap(yaw - b.yaw)), hi = p.y - b.pos[1], R = hi < b.rig.top ? b.rig.reachAt(hi) : 0;
  if (b.cool <= 0 && R && d < R + 0.7 && off < (b.id === 'rex' ? 0.9 : 0.7) && sees(b.pos[0] + dx / (d || 1) * Math.min(b.id === 'rex' ? 2.4 : 0, d * 0.4), b.pos[1] + k.eye, b.pos[2] + dz / (d || 1) * Math.min(b.id === 'rex' ? 2.4 : 0, d * 0.4), p, slackOf(t))) { set(b, BITE); return; }
  // the lion jumps at them from a few metres away; whoever stands high up is jumped at by the others too
  if (b.cool <= 0 && off < 0.4 && (b.how === 'jump' || b.id === 'lion' && d > 3.4 && d < 8.5 && b.sp > 4)) { if (canJump(b, t)) return jump(b, b.jump, t.id); if (b.how === 'jump') b.think = Math.min(b.think, 0.1); else b.cool = 0.4; }
  if (b.how === 'jump') return halt(b, dt, yaw);
  let x = p.x, z = p.z, near = false;
  if (b.how === 'climb' && b.cat) { const N = VB_CTF.dbg, w = N.ahead({ pos: { x: b.pos[0], y: b.pos[1], z: b.pos[2] } }, b.cat); if (w) { x = w[0]; z = w[1]; } const i = N.nearest(b.pos[0], b.pos[1], b.pos[2], 2); if (i >= 0) b.pos[1] = lerp(b.pos[1], N.nav.H[i], ease(dt, 12)); }
  else if (b.path) ({ x, z, near } = along(b));
  if (near) halt(b, dt, yaw); else walk(b, x, z, dt);
  // no way through after all: leave this one to the others for a while
  b.stuck = b.slow ? b.stuck + dt : Math.max(0, b.stuck - dt * 2); if (b.stuck > 2.2) { b.skip.set(b.tgt, G.now() + 4); b.stuck = 0; b.think = 0; b.tgt = null; }
}
const hungryNear = b => G.ents.some(e => !e.dead && wanted(e) && Math.hypot(e.pos.x - b.pos[0], e.pos.z - b.pos[2]) < 14);
function jump(b, a, id) { set(b, LEAP, id); b.jump = a; b.from = b.pos.slice(); b.vel = a.v.slice(); b.yaw = Math.atan2(-a.v[0], -a.v[2]); }
function fly(b, e, dt) {
  const a = b.jump; if (!a) { set(b, HUNT, null); return; } const left = a.T - b.t;
  if (e && !e.dead && left > 0.08 && Math.abs(e.pos.y - a.y) < 1.5) { const d = Math.hypot(e.pos.x - b.pos[0], e.pos.z - b.pos[2]) || 1, s = Math.max(0, d - 1.1) / d; for (const [i, q] of [[0, e.pos.x], [2, e.pos.z]]) { const c = i ? b.pos[2] : b.pos[0]; b.vel[i] += clamp((q - c) * s / left - b.vel[i], -14 * dt, 14 * dt); } b.yaw += clamp(wrap(Math.atan2(-b.vel[0], -b.vel[2]) - b.yaw), -3 * dt, 3 * dt); }   // it follows them a little in the air
  b.pos[0] += b.vel[0] * dt; b.pos[2] += b.vel[2] * dt; b.vel[1] = a.v[1] - G9 * b.t; b.pos[1] = b.from[1] + a.v[1] * b.t - G9 / 2 * b.t * b.t;
  if (left > 0) return; b.pos[1] = a.y; const m = G.world.map.bounds, r = b.k.r; b.pos[0] = clamp(b.pos[0], m[0] + r, m[2] - r); b.pos[2] = clamp(b.pos[2], m[1] + r, m[3] - r); b.sp = Math.min(b.k.run * 0.5, Math.hypot(b.vel[0], b.vel[2])); b.vel[1] = 0; b.cool = 0.35;
  if (e && !e.dead && wanted(e) && !G.match.over && Math.hypot(e.pos.x - b.pos[0], e.pos.z - b.pos[2]) < 2.7 + 0.4 * b.miss && Math.abs(e.pos.y - b.pos[1]) < 2.6) { b.sp *= 0.3; set(b, EAT, e.id); } else { if (e) b.miss++; set(b, HUNT, null); b.think = 0; }
}
function snap(b, e, dt) {                              // a bite: the body goes along, the jaws close, and either somebody is between them or not
  const k = b.k; if (!e || e.dead || G.match.over) { if (b.t > k.hit) { b.cool = 0.2; set(b, HUNT, null); b.think = 0; } else halt(b, dt); return; }
  const p = chest(e), dx = p.x - b.pos[0], dz = p.z - b.pos[2], d = Math.hypot(dx, dz) || 1, R = b.rig.reachAt(p.y - b.pos[1]), lim = 3.6 * dt; b.yaw = wrap(b.yaw + clamp(wrap(Math.atan2(-dx, -dz) - b.yaw), -lim, lim));
  const v = b.t < k.hit ? clamp((d - R * 0.86) * 7, -4, k.run * 1.15) : 0; b.sp += (v - b.sp) * ease(dt, 14); go(b, -Math.sin(b.yaw) * b.sp, -Math.cos(b.yaw) * b.sp, dt);
  if (b.t >= k.hit && !b.done) { b.done = true; mouthOf(b, _m); if (Math.hypot(_m[0] - p.x, _m[1] - p.y, _m[2] - p.z) < k.grab + 0.45 * b.miss + (e.seat ? 1.6 : 0)) { b.done = false; b.miss = 0; set(b, EAT, e.id); return; } b.miss++; }
  if (b.t >= k.bite) { b.done = false; b.cool = 0.25; set(b, HUNT, b.tgt); b.think = 0; }
}
function mouthOf(b, o, f = 0.8) { if (!b.rig || b.rig.asleep) { o[0] = b.pos[0] - Math.sin(b.yaw) * 2; o[1] = b.pos[1] + 1; o[2] = b.pos[2] - Math.cos(b.yaw) * 2; return o; } b.rig.mouthAt(o, b.rig.k.mouth[0] * f); return b.rig.toWorld(o, o, b); }

/* ---- being beaten ---- */
const isBot = e => !!e.bot || e.kind === 'bot', deciding = () => claim.on || G.match.practice, tough = b => b.st === WAKE ? (b.t < 2 ? 0.25 : 0.5) : 1;   // still half plastic while it wakes
function hurt(b, d, by) {                              // a hit, on the phone that decides
  if (!b || b.st === TOY || b.st === DOWN || ev.phase !== ON || G.match.over || !(d > 0)) return; d *= tough(b) * (by && isBot(by) ? BOTS : 1); b.hp -= d; b.sore += d; ev.hit = ev.t; ev.calm = ev.idle = 0;
  if (by) { if (!b.foe || ev.t - b.foeT > 2 || b.foe === by.id) { b.foe = by.id; b.foeT = ev.t; } if (!isBot(by)) { by.toyHit = G.now(); const m = ev.by.get(by.id); if (!by.dead && !(m && G.now() - m.at < 3)) { ev.eaten.delete(by.id); b.skip.delete(by.id); } } }   // a shot that was still under way when they were eaten does not count as shooting again
  if (b.hp <= 0) { b.hp = 0; b.vy = b.st === LEAP ? b.vel[1] : 0; b.slide = room(b); set(b, DOWN, by ? by.id : null); if (b.sp > 3) b.sp = 3; fell(b); G.send(); }
  else if (b.sore > b.max * STAGGER && ev.t > b.steady && (b.st === HUNT || b.st === BITE)) { b.sore = 0; b.steady = ev.t + 5; set(b, HURT, null); }
}
/* a hit found by this phone: at once if it decides, else it is told to the one that does */
function strike(b, d, by, head) {
  if (!b || !live() || ev.phase !== ON || b.st === TOY || b.st === DOWN || !(d > 0)) return; d = Math.round(d); if (d < 1) return;
  if (by === G.me) G.hitMarker(!!head, b.hp - d * tough(b) <= 0); if (deciding()) hurt(b, d, by); else G.sendHit('beast' + b.I, d, by, head);
}
/* it tips over to the side with more room; its feet slip away to the other one. Below 0: feet to -x, body to +x */
function room(b) {
  const h = b.rig ? b.rig.k.h : 2, need = h * 1.3, cs = Math.cos(b.yaw), sn = Math.sin(b.yaw), y = b.pos[1] + Math.max(b.k.step + 0.3, h * 0.35), free = s => Math.min(...[0, 0.5, -0.5].map(f => G.rayWorld([b.pos[0] - sn * f * h, y, b.pos[2] - cs * f * h], [cs * s, 0, -sn * s], need * 1.6)));
  const L = free(-1), R = free(1), s = R >= L ? 1 : -1, big = Math.max(L, R), other = Math.min(L, R), lo = need - big + 0.2, hi = other - 0.2; return -s * clamp(lo > hi ? (lo + hi) / 2 : clamp(need * 0.45, lo, hi), 0.05, need);
}
function fell(b) {                                     // told to everybody
  const e = find(b.tgt); if (G.beaten) G.beaten(e, b.k.name); const left = B.filter(q => q !== b && q.st !== DOWN && q.st !== TOY).length, n = b.k.name; say(left ? (e && e === G.me ? 'You beat ' + n : n[0].toUpperCase() + n.slice(1) + ' is beaten') + '. ' + (left > 1 ? left + ' left' : 'One left') : 'All the toys are beaten!', 'good', left ? 2.6 : 4);
}

/* ================= poses and sounds (on every phone) ================= */
const _at = { x: 0, y: 0, z: 0 };
const noise = (b, n, v, o) => { if (!G.SFX) return; mouthOf(b, _m); _at.x = _m[0]; _at.y = _m[1]; _at.z = _m[2]; G.SFX.at(n, _at, v, Object.assign({ own: v > 1, jit: 0.05 }, o)); };
const passed = (b, t) => b.tp < t && b.t >= t;
function tremor(x, z, s) { const c = G.camera.position; shake = Math.min(1, shake + s / (1 + ((c.x - x) ** 2 + (c.z - z) ** 2) / 70)); }
function tread(b, l, x, y, z, hard) {                  // a foot comes down
  const [n, v, rate] = b.k.tread, w = b.k.weight; _at.x = x; _at.y = y; _at.z = z; G.SFX.at(n, _at, v * (0.45 + 0.55 * Math.min(1.4, hard)), { rate, jit: 0.08 });
  if (b.id === 'rex') tremor(x, z, 0.34 * hard); else if (hard > 1.2) tremor(x, z, 0.16 * w / 2);
  if (Math.hypot(x - G.camera.position.x, z - G.camera.position.z) < 40) for (let i = 0; i < (b.id === 'rex' ? 3 : hard > 1.2 ? 2 : 1); i++) G.puff(new V3(x + rnd(-1, 1) * b.k.foot, y + 0.12, z + rnd(-1, 1) * b.k.foot), '#c3b7a2', b.k.foot * rnd(0.7, 1.2), rnd(0.4, 0.7), 0.16 * Math.min(1, hard));
}
function footing(b, x, z) { let h = 0; const top = b.pos[1] + b.k.step + 0.05, r = b.k.foot * 0.45; for (const q of around(x, z)) if (q.mx[1] > h && q.mx[1] <= top && G.inFoot(x, z, q, r)) h = q.mx[1]; return b.pos[1] > 3 && h < b.pos[1] - 1.5 ? b.pos[1] : h; }
function nearest(b) { let q = null, bd = 60; for (const e of G.ents) if (!e.dead) { const d = Math.hypot(e.pos.x - b.pos[0], e.pos.z - b.pos[2]) + (wanted(e) ? 0 : 25); if (d < bd) { bd = d; q = e; } } return q; }
function roar(c, t, a, z, b) {                         // head up and out, jaws wide, the whole neck behind it
  const r = sm(a, a + 0.28, t) * (1 - sm(z - 0.35, z, t)), in1 = sm(a - 0.45, a - 0.1, t) * (1 - sm(a, a + 0.25, t)); c.jaw = Math.max(c.jaw, r * (0.86 + 0.14 * Math.sin(t * 23))); c.neck += (b.id === 'rex' ? 13 : 17) * r - 7 * in1; c.head += 9 * r - 8 * in1; c.shakeY += Math.sin(t * 7.3) * 0.12 * r; c.shakeR += Math.sin(t * 5.1 + 1) * 0.07 * r; c.crouch = Math.max(c.crouch, in1 * 0.4, r * 0.15); return r;
}
function chips(b, e, n) {                              // bits of plastic fall out of its mouth
  mouthOf(b, _m, 0.7); const p = new V3(_m[0], _m[1], _m[2]), side = e ? e.side : 1; G.puff(p.clone(), G.hitColor(e), 0.35, 0.4, 0.6); for (let i = 0; i < n; i++) if (window.VB_HELI && VB_HELI.shard) VB_HELI.shard(p.clone(), side, new V3(rnd(-1.5, 1.5), rnd(-4, -1), rnd(-1.5, 1.5)), 0.3); else G.puff(p.clone().add(new V3(rnd(-0.4, 0.4), rnd(-0.3, 0.3), rnd(-0.4, 0.4))), G.hitColor(e), 0.16, 0.5, 0.9);
}
function act(b, dt) {
  const k = b.k, q = b.rig, c = b.c, t = b.t, e = b.tgt ? find(b.tgt) : null; if (!q) { b.tp = b.t; return; }
  if (b.st === TOY) { if (!q.asleep) q.toy(b.pos, b.yaw); return; }
  c.pos = b.pos; c.yaw = b.yaw; c.vel = b.vel; c.wake = 1; c.reach = null; c.reachW = c.jaw = c.neck = c.head = c.shakeY = c.shakeR = c.crouch = c.tremble = 0; c.snap = c.down = false; c.side = c.roll = c.slide = c.limp = 0; c.air = b.st === LEAP || b.pos[1] > 0.5 && b.how !== 'climb' && dt > 0 && (b.lastY - b.pos[1]) / dt > 4; b.lastY = b.pos[1]; c.look = null;
  const eye = (o) => { if (!o) return; const p = chest(o); b.eyes = b.eyes || [p.x, p.y, p.z]; const s = ease(dt, 7); b.eyes[0] += (p.x - b.eyes[0]) * s; b.eyes[1] += (p.y + 0.3 - b.eyes[1]) * s; b.eyes[2] += (p.z - b.eyes[2]) * s; c.look = b.eyes; };
  if (b.st === WAKE) {
    if (t <= 0) { if (!q.asleep) q.toy(b.pos, b.yaw); b.tp = b.t; return; }
    c.tremble = sm(0, 0.3, t) * (1 - sm(1.1, 1.8, t)); c.wake = sm(0.5, 1.75, t); if (t > 1.2) eye(nearest(b)); if (passed(b, 0.02)) noise(b, 'chip', 0.5, { rate: 0.8 }); if (passed(b, 0.45)) noise(b, 'chip', 0.7, { rate: 0.65 }); if (passed(b, 0.95)) noise(b, k.growl[0], k.growl[1] * 1.2);
    if ((t < 1.2) && Math.random() < dt * 14) { const l = q.legs[Math.random() * q.legs.length | 0]; q.toWorld(_m, l.ball0, b); G.puff(new V3(_m[0] + rnd(-0.5, 0.5), _m[1] + 0.1, _m[2] + rnd(-0.5, 0.5)), '#cfc4b0', 0.3 * rnd(0.6, 1.4), 0.6, 0.3); }
    if (passed(b, 2.0)) { noise(b, k.roar[0], k.roar[1], { jit: 0.03 }); } const r = roar(c, t, 2.0, 2.0 + k.roarT, b); if (r > 0.3 && b.id === 'rex') tremor(b.pos[0], b.pos[2], dt * 2.2);
  } else if (b.st === HUNT) {
    eye(e || nearest(b)); let fast = clamp(b.sp / k.run, 0, 1); c.jaw = 0.1 + 0.10 * fast + 0.07 * Math.sin(b.I + G.now() * (3 + 5 * fast)); if (e && Math.hypot(e.pos.x - b.pos[0], e.pos.z - b.pos[2]) < 13) c.jaw += 0.22;
    if (b.hp < b.cry - b.max * 0.05) { b.cry = b.hp; b.growlT = Math.min(b.growlT, 0.05); fast = 1; }   // that hurt
    if ((b.growlT -= dt) <= 0) { b.growlT = rnd(2.4, 5); if (fast > 0.3) noise(b, k.growl[0], k.growl[1]); }
  } else if (b.st === LEAP) { eye(e); c.jaw = e ? sm(0, 0.25, t) * 0.8 : 0.25; c.crouch = 0; if (passed(b, 0)) noise(b, k.growl[0], k.growl[1] * 1.3); }
  else if (b.st === BITE) {
    const open = sm(0, k.hit * 0.55, t), shut = t > k.hit * 0.86; eye(e); if (e) { const p = chest(e); c.reach = b.goal = [p.x, p.y, p.z]; } else c.reach = b.goal || null; c.reachW = c.reach ? sm(0, k.hit * 0.8, t) * (1 - sm(k.hit + 0.08, k.bite, t)) : 0; c.jaw = shut ? 0.04 : open; c.snap = shut; if (passed(b, 0)) noise(b, k.growl[0], k.growl[1] * 0.9); if (passed(b, k.hit * 0.9)) noise(b, 'beast_bite', b.id === 'rex' ? 1.3 : 0.8, { rate: b.id === 'rex' ? 0.85 : 1.1 });
  } else if (b.st === EAT) eat(b, e, c, t, dt);
  else if (b.st === HURT) { eye(find(b.foe) || nearest(b)); const r = sm(0, 0.12, t) * (1 - sm(0.45, 0.8, t)); c.shakeY = Math.sin(t * 15) * 0.42 * r; c.shakeR = Math.sin(t * 15 + 0.8) * 0.3 * r; c.neck = -9 * r; c.jaw = 0.75 * r; c.crouch = 0.55 * r; if (passed(b, 0)) noise(b, k.growl[0], k.growl[1] * 1.7, { rate: 1.12 }); }
  else if (b.st === DOWN) { if (tip(b, c, t, dt)) return; }
  else if (b.st === ROAR) { eye(nearest(b)); if (passed(b, 0.45)) noise(b, k.roar[0], k.roar[1], { jit: 0.03 }); const r = roar(c, t, 0.45, 0.45 + k.roarT, b); if (r > 0.3 && b.id === 'rex') tremor(b.pos[0], b.pos[2], dt * 2); }
  c.ground = c.ground || ((x, z) => footing(b, x, z)); c.step = c.step || ((l, x, y, z, h) => tread(b, l, x, y, z, h));
  q.update(dt, c); b.tp = b.t;
}
/* beaten: a last roar, the legs give way, it tips over and lies still. true = nothing moves any more */
function tip(b, c, t, dt) {
  const k = b.k, q = b.rig, big = b.id === 'rex', a = big ? 0.75 : 0.35, z = a + k.fall, s = -Math.sign(b.slide), end = z + 2.6, u = clamp((t - a) / k.fall, 0, 1), v = clamp((t - z) / 0.4, 0, 1); if (b.still) return true;
  const pose = t => { const u = clamp((t - a) / k.fall, 0, 1), v = clamp((t - z) / 0.4, 0, 1), up = sm(0, 0.25, t) * (1 - sm(a, z, t)); c.air = false; c.down = t > a + 0.1 * k.fall; c.side = s; c.roll = -s * (88 * u * u * (0.35 + 0.65 * u) - 5 * Math.sin(Math.PI * v) * (1 - v)) * RAD; c.slide = b.slide * sm(0, 1, u); c.limp = sm(a, z + 0.6, t); c.crouch = sm(0.05, a + 0.2, t) * (1 - 0.5 * sm(z, z + 0.8, t)); c.jaw = 0.9 * sm(0, 0.2, t) * (1 - 0.7 * sm(z, z + 1, t)); c.neck = 15 * up; c.shakeY = Math.sin(t * 13) * 0.22 * up; c.shakeR = Math.sin(t * 11 + 1) * 0.12 * up; };
  if (b.tp < 0 || b.tp < a || t < end) pose(t); if (passed(b, 0)) noise(b, k.roar[0], k.roar[1], { rate: 0.82, max: a + k.fall + 0.6 });
  if (passed(b, z)) { b.sp = 0; const w = k.weight; _at.x = b.pos[0]; _at.y = b.pos[1] + 0.3; _at.z = b.pos[2]; G.SFX.at('beast_step', _at, big ? 1.8 : 0.5 + 0.2 * w, { rate: big ? 0.62 : 1.05 - 0.1 * w, own: big, jit: 0.04 }); G.SFX.at('chip', _at, 0.8, { rate: 0.6 }); tremor(b.pos[0], b.pos[2], big ? 1 : 0.12 * w); const H = q.k.h; for (let i = 0; i < (big ? 14 : 7); i++) G.puff(new V3(b.pos[0] + Math.cos(b.yaw) * s * rnd(0, H) - Math.sin(b.yaw) * rnd(-H, H), b.pos[1] + 0.2, b.pos[2] - Math.sin(b.yaw) * s * rnd(0, H) - Math.cos(b.yaw) * rnd(-H, H)), '#c3b7a2', H * rnd(0.15, 0.3), rnd(0.6, 1.1), 0.22); }
  if (t < end) { if (t >= z + 0.35 && !b.lie) lie(b); return false; }
  const late = q.sagN + q.sagT === 0; if (late) for (const l of q.legs) l.w = 1; for (let i = 0; late && a + 0.2 + i * 0.05 < end; i++) { pose(a + 0.2 + i * 0.05); c.ground = c.ground || ((x, z) => footing(b, x, z)); q.update(0.05, c); }   // came later: straight to how it lies
  pose(end); q.update(0, c); lie(b); b.still = true; b.tp = b.t; return true;
}
function eat(b, e, c, t, dt) {
  const k = b.k, h = k.hide, s = b.spot, env = (a, z, w = 0.2) => sm(a, a + w, t) * (1 - sm(z - w, z, t)); c.reach = s;
  if (passed(b, 0)) { noise(b, 'beast_bite', b.id === 'rex' ? 1.5 : 1); chips(b, e, 4); }
  if (b.id === 'rex') {   // up into the air with them, shaken, thrown back and swallowed
    c.reachW = 1 - sm(0.12, 0.55, t); c.jaw = 0.33; c.neck = 20 * sm(0.15, 0.7, t) * (1 - sm(2.5, 3.2, t)); c.head = 12 * sm(0.2, 0.7, t) * (1 - sm(2.4, 3.1, t)); const w = env(0.6, 1.65); c.shakeY = Math.sin((t - 0.6) * 17) * 0.36 * w; c.shakeR = Math.sin((t - 0.6) * 17 + 1.2) * 0.24 * w;
    const u = env(1.6, 2.45, 0.28); c.neck += 12 * u; c.head += 30 * u; c.jaw = lerp(0.33, 0.85, sm(1.68, 1.9, t)); if (t > 2.02) c.jaw = 0.10 + 0.3 * Math.abs(Math.sin((t - 2.02) * 7)) * (1 - sm(2.7, 3.2, t));
    if (passed(b, 0.62)) noise(b, k.growl[0], k.growl[1] * 1.4); for (const x of [0.85, 1.2, 1.5]) if (passed(b, x)) chips(b, e, 2); if (passed(b, 2.06)) noise(b, 'beast_bite', 1.1, { rate: 0.8 }); if (passed(b, 2.55)) noise(b, 'beast_gulp', 1.1, { rate: 0.85 }); if (passed(b, 2.3)) noise(b, 'beast_chew', 0.9, { rate: 0.85 });
  } else if (b.id === 'lion') {   // held down on the floor and torn at
    const pull = (a, z) => env(a, z, 0.14), w = pull(0.35, 0.75) + pull(0.85, 1.25), u = env(1.3, 2.0); c.reachW = (1 - 0.35 * w) * (1 - sm(1.3, 1.5, t)) + 0.75 * sm(1.95, 2.15, t) * (1 - sm(2.7, 3.0, t)); c.jaw = 0.32; c.neck = 10 * w + 14 * u; c.head = 10 * w; c.shakeY = Math.sin(t * 24) * (0.16 * w + 0.4 * u); c.shakeR = Math.sin(t * 24 + 1) * (0.12 * w + 0.25 * u); c.crouch = 0.5 * (1 - sm(1.2, 1.5, t));
    if (passed(b, 0.36)) noise(b, k.growl[0], k.growl[1] * 1.2); if (passed(b, 1.35)) noise(b, k.growl[0], k.growl[1]); for (const x of [0.6, 1.1, 1.6]) if (passed(b, x)) { chips(b, e, 2); noise(b, 'beast_chew', 0.7); } if (t > h) c.jaw = 0.08 + 0.28 * Math.abs(Math.sin((t - h) * 9)); if (passed(b, h + 0.55)) noise(b, 'beast_gulp', 0.7);
  } else {   // picked up with the beak, shaken and chewed to pieces
    const u = env(0.4, 1.35); c.reachW = 1 - sm(0.15, 0.5, t) + 0.6 * sm(1.45, 1.75, t) * (1 - sm(2.2, 2.6, t)); c.jaw = 0.34; c.neck = 14 * sm(0.2, 0.6, t) * (1 - sm(1.3, 1.6, t)); c.head = 16 * u; c.shakeY = Math.sin(t * 21) * 0.36 * u; c.shakeR = Math.sin(t * 21 + 1) * 0.25 * u; if (t > h - 0.2) c.jaw = 0.12 + 0.5 * Math.abs(Math.sin((t - h) * 8)) * (1 - sm(2.2, 2.6, t));
    if (passed(b, 0.45)) noise(b, k.growl[0], k.growl[1] * 1.4); for (const x of [0.8, 1.2, 1.55, 1.95]) if (passed(b, x)) { chips(b, e, x > 1.5 ? 3 : 1); noise(b, 'beast_chew', 0.8); } if (passed(b, h + 0.7)) noise(b, 'beast_gulp', 0.7);
  }
  if (passed(b, h)) chips(b, e, 5);
}
/* the soldier in its mouth: every phone holds the fallen body there until it is gone */
function hold(b, dt) {
  if (b.held && (b.st !== EAT || b.tgt !== b.held.id)) { if (!b.held.gone && b.held.dead) b.held.model.hold(null); b.held = null; }   // beaten with somebody in its mouth: it lets go
  const e = b.st === EAT && b.tgt ? find(b.tgt) : null; if (!e || !e.dead || !e.model.down || !e.model.hold) return;
  if (b.t >= b.k.hide) { e.gone = true; e.model.hold(null); b.held = null; return; } b.held = e; if (b.t < 0.08 || !b.side) { const c = G.camera.position; b.side = (c.x - b.pos[0]) * Math.cos(b.yaw) - (c.z - b.pos[2]) * Math.sin(b.yaw) < 0 ? -1 : 1; }   // on the side that this phone looks at
  const big = b.id === 'rex', s = big ? 0.78 * b.side * (1 - sm(1.6, 1.85, b.t)) : 0; mouthOf(b, _m, big ? lerp(1.12, 0.45, sm(1.65, b.k.hide, b.t)) : 0.85);   // across the front teeth of the T-rex, then down its throat
  e.model.hold(_q.set(_m[0] + Math.cos(b.yaw) * s, _m[1] - 0.1, _m[2] - Math.sin(b.yaw) * s));
}
/* one of this phone's soldiers was caught */
function devour(b) {
  const e = b.st === EAT && b.t < 1.6 && b.tgt ? find(b.tgt) : null; if (!e || e.kind === 'remote' || e.dead || G.now() - (e.mealAt || -99) < 4.5) return; e.mealAt = G.now(); e.lastMeal = ev.k; e.spawnAt = 0; e.hp = Math.min(e.hp, 100);
  G.applyDamage(e, 999, e.id, null); if (!e.dead) return; e.respawnAt = Math.max(e.respawnAt, G.now() + b.k.hide + 1.6);
  if (e === G.me) { e.deathBy = 'Eaten by ' + b.k.name; e.autoAt = e.respawnAt + (G.R.classPickSeconds || 0); cam.b = b; cam.at = cam.tilt = 0; cam.on = true; }
}

/* ================= the switch, the light, the whole thing ================= */
const press = { air: 0, v: 0 };
function switchBox() { const s = G.world.map.button; if (!s) return null; const r = G.addCol({ x: s.x, z: s.z, w: 0.62, d: 0.52, y: s.y, h: 0.14, a: -s.yaw * 180 / Math.PI }); return { s, box: r, mesh: null, down: 0 }; }
function landed(dt) {                                  // did my soldier just jump onto it?
  const me = G.me; if (!btn || !me || me.dead || me.seat) { press.air = 0; return false; } if (!me.onGround) { press.air += dt; press.v = me.vel.y; return false; }
  const hit = press.air > 0.06 && press.v < -0.4 && Math.abs(me.pos.y - btn.box.mx[1]) < 0.07 && G.inFoot(me.pos.x, me.pos.z, btn.box, 0.38); press.air = 0; return hit;
}
function begin(k, t = 0) {
  ev.phase = ON; ev.t = t; ev.k = k; ev.idle = ev.calm = 0; ev.hit = -99; ev.eaten.clear(); ev.by.clear(); const more = 1 + CREW * (G.ents.filter(e => !isBot(e)).length - 1); for (const b of B) { b.max = Math.round(b.k.hp * Math.max(1, more)); toToy(b); set(b, WAKE, null, t - b.k.delay); b.fed = 0; }
  if (t < 1) { if (btn) { _at.x = btn.s.x; _at.y = btn.s.y; _at.z = btn.s.z; G.SFX.at('power_on', _at, 1.4, { own: true, jit: 0 }); } say('The toys are alive. Run or fight!', 'bad', 4.2); }
}
function trigger() { let n = claim.n; for (const e of G.ents) if (e.bs) n = Math.max(n, e.bs.n); claim.n = n + 1; claim.on = true; claim.alone = false; claim.lost = 0; begin(ev.k + 1); G.send(); }
function finish() { if (ev.phase !== ON) return; ev.phase = END; ev.t = 0; for (const b of B) if (b.st !== TOY && b.st !== DOWN) set(b, ROAR, null); }
function allHome() { B.forEach(toToy); if (cam.on) cam.b = null; }
function over() { ev.phase = 0; ev.t = 0; light(1); }
const FLICK = [[0, 0.45], [0.07, 1.12], [0.15, 0.35], [0.27, 0.9], [0.5, 1], [0.8, 0.6], [0.87, 1]], FLICK2 = [[0, 1], [1.5, 0.45], [1.6, 1], [1.95, 0.3], [2.05, 0.9]];
const stepped = (L, t) => { let v = 1; for (const [a, q] of L) if (t >= a) v = q; return v; };
let lit = 1;
function light(v) { if (v === lit || !kit) return; lit = v; kit.light(v); }
function lamps() { if (!ev.phase) return light(1); const t = ev.t; light(ev.phase === ON ? (t < 1.2 ? stepped(FLICK, t) : 1) : t < 2.2 ? stepped(FLICK2, t) : t < 2.8 ? Math.max(0.0, 0.9 * (1 - sm(2.2, 2.45, t))) : sm(2.8, 3.35, t)); }
function agree(dt) {                                   // who decides? see heli.js
  if (G.match.practice) { claim.on = true; return; }
  const t = G.now(); if (t - (claim.at || t) > 1) { claim.on = claim.alone = false; claim.lost = -3; } claim.at = t;   // this phone was asleep: listen first
  let best = null, people = false; for (const e of G.ents) if (e.kind === 'remote' && !e.bot && t - (e.bsAt || -99) < 1.5) { people = true; if (e.bs && (!best || e.bs.n > best.bs.n || (e.bs.n === best.bs.n && e.id < best.id))) best = e; } const s = best && best.bs;
  if (claim.alone && people) { claim.alone = claim.on = false; claim.lost = 0; }   // heard somebody again: what they do counts
  if (s && (s.n > claim.n || (s.n === claim.n && (!claim.on || best.id < G.me.id)))) { claim.on = false; claim.n = s.n; claim.lost = 0; if (s.got) return; s.got = true; adopt(s); }
  else if (!(s && s.n >= claim.n) && !claim.on && claim.n && (!ev.phase || B.every(b => b.rig)) && (claim.lost += dt) > 0.7) { claim.alone = !people; if (people) claim.n++; claim.on = true; claim.lost = 0; ev.hit = ev.t; for (const b of B) { b.net = null; b.think = 0; b.vy = 0; if (b.st === LEAP) { b.jump = null; b.pos[1] = Math.max(0, b.pos[1]); if (b.pos[1] < 3) b.pos[1] = 0; } } }
}
function adopt(s) {                                    // news from the phone that decides
  if (s.phase === ON && (s.k !== ev.k || !ev.phase)) begin(s.k, s.t);
  ev.k = s.k; if (!s.phase) { if (ev.phase) { allHome(); over(); } return; } if (!ev.phase) return; ev.eaten = new Set(s.eaten);
  if (s.phase === END && ev.phase === ON) { ev.phase = END; ev.t = s.t; } else if (Math.abs(s.t - ev.t) > 0.3) ev.t = s.t;
  s.b.forEach((q, i) => { const b = B[i]; if (!b || ev.phase === END && ev.t > HOME_T) return; b.net = q; q.age = 0; if (q.st !== TOY) { b.hp = q.hp * b.max; if (q.st === DOWN) { b.hp = 0; b.slide = q.slide; } } const beat = q.st === DOWN && b.st !== DOWN && q.t < 2; if (q.st === DOWN && b.st !== DOWN && q.t > 0.8) { b.pos = q.p.slice(); b.yaw = q.yaw; } if (q.st === TOY) { if (b.st !== TOY) toToy(b); return; }
    if (q.st !== b.st || q.tgt !== b.tgt && q.st !== HUNT || q.t < b.t - 1) set(b, q.st, q.tgt, q.t); else { b.tgt = q.tgt; if (Math.abs(q.t - b.t) > 0.25) b.t = q.t; } if (beat) fell(b); });
}
function follow(b, dt) {                               // the other phones glide after it
  b.t += dt; const q = b.net; if (!q || b.st === TOY || b.st === DOWN && b.lie) return; q.age += dt; const a = Math.min(q.age, 0.25), s = ease(dt, 10), x = q.p[0] + q.v[0] * a, y = Math.max(0, q.p[1] + q.v[1] * a - (b.st === LEAP ? G9 / 2 * a * a : 0)), z = q.p[2] + q.v[2] * a;
  if (Math.hypot(x - b.pos[0], y - b.pos[1], z - b.pos[2]) > 7) b.pos = [x, y, z]; else { b.pos[0] += q.v[0] * dt; b.pos[1] = Math.max(0, b.pos[1] + q.v[1] * dt); b.pos[2] += q.v[2] * dt; b.pos[0] += (x - b.pos[0]) * s; b.pos[1] += (y - b.pos[1]) * s; b.pos[2] += (z - b.pos[2]) * s; }
  b.vel[0] = q.v[0]; b.vel[1] = q.v[1]; b.vel[2] = q.v[2]; b.sp = Math.hypot(q.v[0], q.v[2]); b.yaw = wrap(b.yaw + wrap(q.yaw - b.yaw) * s);
}
function step(dt, simDt) {
  if (!live()) return; const M = G.match, run = claim.on || M.practice; for (const e of G.ents) { if (e.dead) e.wasDown = true; else if (e.wasDown || !e.upAt) { e.wasDown = false; e.upAt = G.now(); e.gone = false; if (e.kind !== 'remote' && !e.seat && B.some(q => q.lie) && !G.freeAt(e)) aside(e); if (e === G.me) { cam.on = false; if (ev.phase === ON && ev.eaten.has(e.id) && ev.told !== ev.k) { ev.told = ev.k; say('Safe now, unless you shoot at them', '', 3.5); } } } }
  if (way.match !== M) { way.match = M; if (window.VB_CTF && G.world.map.flags) VB_CTF.dbg.field('beast', btn ? btn.s.x : 0, 0, btn ? btn.s.z : 0); }   // the lion's grid takes a moment to build: at the start, not when somebody lands on the switch
  if (landed(simDt) && !ev.phase && !M.over && Date.now() >= M.def.t && B.every(b => b.rig)) trigger();
  agree(dt); const d = M.practice ? simDt : dt; if (!ev.phase || d <= 0) return; ev.t += d; bins();
  if (run) {
    for (const b of B) if (!(ev.phase === END && ev.t >= HOME_T)) for (let left = d; left > 1e-4; left -= 0.034) decide(b, Math.min(left, 0.034)); apart(d);
    if (ev.phase === ON) {   // done? Everybody eaten, or only people left that nobody can get at
      const up = B.filter(b => b.st !== DOWN && b.st !== TOY), busy = up.some(b => b.st !== HUNT && b.st !== ROAR), left = G.ents.filter(wanted), after = up.some(b => b.tgt), at = G.now(), back = G.ents.some(e => !isBot(e) && at - (e.toyHit || -99) < 25 && (e.dead || at - (e.upAt || 0) < 10)), fight = back || ev.t - ev.hit < 9;   // back: somebody who was fighting is down or has only just returned
      for (const b of B) b.sore *= Math.exp(-d / 4);
      if (!up.length) { if (B.every(b => b.st === TOY || b.t > (b.id === 'rex' ? 4 : 2.6))) finish(); }
      else if (ev.t > (fight ? FIGHT : LONGEST) && !up.some(b => b.st === EAT)) finish();
      else if (!busy && !left.length) { if (!back && !G.ents.some(e => e.dead && !isBot(e))) ev.calm += d; if (ev.calm > 8) finish(); }   // everybody eaten: whoever is back has a moment to shoot at one, and then it goes on
      else if (!busy && !after && ev.t - ev.hit > 4 && !left.some(e => e.dead || fresh(e))) { if ((ev.idle += d) > GIVE_UP) finish(); } else if (after || busy) ev.idle = 0;
    }
  } else for (const b of B) follow(b, d);
  if (ev.phase === END) { if (ev.t >= HOME_T && B.some(b => b.st !== TOY)) { const beat = B.some(b => b.st === DOWN); allHome(); say(beat ? 'The toys are toys again' : G.ents.every(e => ev.eaten.has(e.id)) ? 'Everybody was eaten' : 'The toys are toys again', '', 3); } if (ev.t >= END_T && (run || ev.t > END_T + 1)) over(); }
  for (const b of B) { solid(b, b.st === TOY || b.st === WAKE && b.t < 0.5); devour(b); }
  for (const b of B) { act(b, d); hold(b, d); } lamps();
}

/* ---------------- what the players see and are told ---------------- */
const $ = id => document.getElementById(id);
function say(text, cls, secs) { let el = $('beastMsg'); if (!el) { el = document.createElement('div'); el.id = 'beastMsg'; el.setAttribute('role', 'status'); const h = $('hud'); if (!h) return; h.appendChild(el); } el.textContent = text; el.className = 'on ' + cls; msgT = secs; }
/* the health of one that was hit: a small bar over its head, at the top of the screen when its head is higher than the view */
const bar = []; let box = [0, 0, []], boxAt = -9;   // width, height, and the panels it must not cover
function healthBars(dt) {
  const on = live() && ev.phase === ON && !!G.me; if (!on && !bar.some(s => s.on)) return;
  const hud = $('hud'), t = G.now(), cam = G.camera, k = 1 / Math.tan(cam.fov * Math.PI / 360); if (!hud) return; if (Math.abs(t - boxAt) > 0.5) { boxAt = t; const o = hud.getBoundingClientRect(); box = [hud.clientWidth, hud.clientHeight, ['ammo', 'feed', 'heliHp'].map(id => $(id).getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0).map((r, i) => [r.left - o.left, i || !$('touch').offsetWidth ? r.right - o.left : o.width, r.top - o.top, r.bottom - o.top])]; } const [W, H, not] = box, put = [];
  for (let i = 0; i < Math.max(B.length, bar.length); i++) {
    const b = B[i]; let s = bar[i], show = on && !!b && !!b.rig && !b.rig.asleep && b.st !== TOY && b.st !== DOWN && b.hp < b.max, x = 0, y = 0; if (!s && !show) continue;
    if (!s) { const el = document.createElement('div'); el.className = 'bhp'; el.innerHTML = '<b></b><div><i></i></div>'; $('feed').after(el); s = bar[i] = { el, n: el.children[0], f: el.children[1].firstChild, on: false, w: -1, id: '', see: false, at: -9 }; }
    if (show) {
      const p = b.rig.P[b.rig.ix.head]; b.rig.toWorld(_m, p, b); _q.set(_m[0], _m[1], _m[2]); if (t > s.at || t < s.at - 1) { s.at = t + 0.2; const c = cam.position, z = b.k.eye * 0.55; s.see = sees(c.x, c.y, c.z, _q, b.k.r + 0.5) || sees(c.x, c.y, c.z, _p.set(b.pos[0], b.pos[1] + z, b.pos[2]), b.k.r + 0.8); }
      _q.y += b.id === 'rex' ? 1.5 : 0.95; _q.applyMatrix4(cam.matrixWorldInverse); const z = -_q.z; show = s.see && z > 0.3; if (show) { x = W / 2 + _q.x / z * k * H / 2; y = H / 2 - _q.y / z * k * H / 2; show = x > -30 && x < W + 30 && y < H * 0.92; }
    }
    if (s.on !== show) { s.on = show; s.el.classList.toggle('on', show); } if (!show) continue;
    x = clamp(x, 66, W - 66); y = clamp(y, 74, H * 0.8); for (const [l, r, u, d] of not) if (x + 60 > l && x - 60 < r && y > u - 2 && y - 24 < d) { const R = r + 62, L = l - 62; x = R < W - 60 && (x > (l + r) / 2 || L < 62) ? R : L; }
    for (let n = 0; n < 3; n++) for (const q of put) if (Math.abs(q[0] - x) < 116 && Math.abs(q[1] - y) < 28) y = q[1] + 28; put.push([x, y]);
    if (s.id !== b.id) { s.id = b.id; s.n.textContent = b.k.name.replace(/^the /, ''); s.w = -1; } const w = Math.max(1, Math.round(b.hp / b.max * 200) / 2); if (s.w !== w) { s.w = w; s.f.style.width = w + '%'; s.el.classList.toggle('low', w < 30); }
    s.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
  }
}
const cam = { on: false, b: null, at: 0, tilt: 0, pos: new V3(), to: new V3() };
/* watching from the side how one is eaten; false = the usual view */
function deathCam(c, dt, tilt) {
  const b = cam.b; if (!cam.on || !b || !live() || b.st === TOY) return false; mouthOf(b, _m); const big = b.id === 'rex', far = big ? 9.5 : 5;
  if (!cam.at) {   // the side with the most room and nothing in front of its head
    const f = big ? 3.8 : 1.4, H = _q.set(b.pos[0] - Math.sin(b.yaw) * f, b.pos[1] + (big ? 5.4 : 1.7), b.pos[2] - Math.cos(b.yaw) * f); let best = -99; for (const a of [0.9, -0.9, 1.4, -1.4, 0.45, -0.45, 2.1, -2.1]) { const x = b.pos[0] - Math.sin(b.yaw) * (big ? 3 : 0.8), z = b.pos[2] - Math.cos(b.yaw) * (big ? 3 : 0.8), y = b.pos[1] + (big ? 3.2 : 1.7), d = [-Math.sin(b.yaw + a), 0.06, -Math.cos(b.yaw + a)], L = Math.min(far, G.rayWorld([x, y, z], d, far + 0.5) - 0.5), s = L - Math.abs(a) * 0.4 - (sees(x + d[0] * L, y + d[1] * L, z + d[2] * L, H, 0.3) ? 0 : 5); if (s > best) { best = s; cam.pos.set(x + d[0] * L, y + d[1] * L, z + d[2] * L); } } cam.to.set(_m[0], _m[1], _m[2]);
  }
  cam.at += dt; cam.to.lerp(_p.set(_m[0], _m[1] * 0.75 + b.pos[1] * 0.25, _m[2]), ease(dt, 5)); c.position.copy(cam.pos); c.lookAt(cam.to); cam.tilt += (tilt - cam.tilt) * ease(dt, 6); c.rotateX(-cam.tilt); return true;
}
function rattle(c, dt) {                               // the ground shakes under the T-rex
  if (shake < 0.004) { shake = 0; return; } const t = G.now(), s = shake * shake * 0.5 + shake * 0.12; c.position.y += Math.sin(t * 61) * 0.06 * s; c.position.x += Math.sin(t * 47 + 1) * 0.045 * s; c.rotateZ(Math.sin(t * 39 + 2) * 0.022 * s); c.rotateX(Math.sin(t * 53) * 0.026 * s); shake *= Math.exp(-5.5 * dt);
}
function flee(b) {                                     // bots run from them: which way, or null
  if (!ev.phase || ev.eaten.has(b.id)) return null; const ai = b.ai, t = G.now(); if (ai.beastT > t) return ai.beastD; ai.beastT = t + rnd(0.25, 0.4); let o = null, d = 19;
  for (const q of B) if (q.st !== TOY && q.st !== DOWN) { const s = Math.hypot(q.pos[0] - b.pos.x, q.pos[2] - b.pos.z) - (q.id === 'rex' ? 4 : 0) - (q.tgt === b.id ? 6 : 0); if (s < d) { d = s; o = q; } } if (!o) return (ai.beastD = null);
  let best = null, bs = -1e9; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + rnd(-0.2, 0.2), x = Math.cos(a), z = Math.sin(a), room = Math.min(7, G.rayWorld([b.pos.x, b.pos.y + 0.75, b.pos.z], [x, 0, z], 7)); let s = Math.min(room, 5) * 1.3; for (const q of B) if (q.st !== TOY && q.st !== DOWN) { const w = Math.hypot(b.pos.x + x * 4 - q.pos[0], b.pos.z + z * 4 - q.pos[2]); s += Math.min(w, 26) * (q === o ? 1 : 0.25); } if (ai.beastD) s += (x * ai.beastD[0] + z * ai.beastD[1]) * 1.6; if (s > bs) { bs = s; best = [x, z]; } } return (ai.beastD = best);
}

/* ---------------- into the room ---------------- */
W.hooks.end.unshift(m => { B.length = 0; btn = null; kit = null; lit = 1; ev.phase = 0; way.key = ''; way.g = {}; if (!G || !m.beasts) return; m.beasts.forEach((h, i) => { if (WHO[h.k]) { const b = animal(B.length, h); b.boxes = G.world.boxes.filter(r => r.beast === i + 1); B.push(b); } }); btn = switchBox(); RIG.load(m.room, W.unpackRoom); });   // before the hook in room.js, which may call W.onRoom below at once
const on0 = W.onRoom; W.onRoom = (m, g, plastic, K) => {
  if (on0) on0(m, g, plastic, K); if (!m.beasts || !K || !G) return; kit = K; lit = 1;
  if (btn) {   // the red rocker of the power strip
    const w = 0.6, h = 0.19, d = 0.5, s = new T.Shape(), r = 0.05; s.moveTo(-w / 2 + r, -d / 2); s.lineTo(w / 2 - r, -d / 2); s.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r); s.lineTo(w / 2, d / 2 - r); s.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2); s.lineTo(-w / 2 + r, d / 2); s.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r); s.lineTo(-w / 2, -d / 2 + r); s.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
    const geo = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelOffset: -0.03, bevelSegments: 3, curveSegments: 5 }); geo.rotateX(-Math.PI / 2); btn.mat = K.patch(K.std({ envMap: K.env, color: '#c43a26', roughness: 0.32 }), 'dyn', { keep: true }); btn.mesh = new T.Mesh(geo, btn.mat); btn.mesh.castShadow = btn.mesh.receiveShadow = true; btn.y = btn.s.y - 0.05; btn.mesh.position.set(btn.s.x, btn.y, btn.s.z); btn.mesh.rotation.y = btn.s.yaw; g.add(btn.mesh);
  }
  RIG.load(m.room, W.unpackRoom).then(D => {
    if (!G || G.world.group !== g) return; mats = mats || {}; const mt = (n, bump, rough) => mats[n] || (mats[n] = K.patch(K.std({ envMap: K.env, map: D[n], vertexColors: true, skinning: true, roughness: rough }), 'dyn', { keep: true, bump }));
    mt('rex', 0.05, 0.5); mt('zoo', 0.018, 0.55); for (const n in mats) mats[n].envMap = K.env; rigs = rigs || {};
    for (const b of B) { b.rig = rigs[b.id] = rigs[b.id] || new RIG.Beast(D.kinds[b.id], mats[b.id === 'rex' ? 'rex' : 'zoo']); b.rig.root.traverse(o => { if (o.isMesh) o.frustumCulled = true; }); g.add(b.rig.root); b.rig.toy(b.pos, b.yaw); }
  });
};
/* the soft shadows under them and their mirror image in the varnish: for the shader in room.js */
function shadows() {
  const U = kit && kit.U; if (!U || !U.rBe) return;
  for (let i = 0; i < 4; i++) {
    const b = B[i], on = b && b.rig, E = U.rBe.value[i]; if (!on) { E.set(0, -99, 0, 0); continue; } const k = b.k, sn = Math.sin(b.yaw), cs = Math.cos(b.yaw), y0 = b.st === LEAP ? Math.min(b.pos[1], G.supportY(b.pos[0], b.pos[2], b.pos[1] + 0.3)) : b.pos[1], lift = b.pos[1] - y0;
    if (b.rig.roll) {   // lying on its side
      const w = Math.abs(Math.sin(b.rig.roll)), off = b.rig.slide - Math.sin(b.rig.roll) * b.rig.k.h * 0.86; E.set(b.pos[0] + off * cs, y0, b.pos[2] - off * sn, lerp(k.blob[2], 0.72, w) / (1 + lift * 0.5)); U.rBd.value[i].set(-sn, -cs, k.blob[0], k.blob[1] * lerp(1, 1.25, w)); U.rBm.value[i].set(lerp(k.ref[0], k.ref[1], w), lerp(k.ref[1], k.ref[0], w), k.ref[2], b.pos[1] + lerp(k.ref[3], k.ref[0], w)); U.rBc.value[i].set(k.ref[4][0], k.ref[4][1], k.ref[4][2]);
      for (let j = 0; j < 4; j++) U.rBf.value[i * 4 + j].set(0, -99, 0, 0); continue;
    }
    E.set(b.pos[0], y0, b.pos[2], k.blob[2] / (1 + lift * 0.5)); U.rBd.value[i].set(-sn, -cs, k.blob[0], k.blob[1]); U.rBm.value[i].set(k.ref[0], k.ref[1], k.ref[2], b.pos[1] + k.ref[3] * (b.st === TOY && b.id === 'rex' ? 0.9 : 1)); U.rBc.value[i].set(k.ref[4][0], k.ref[4][1], k.ref[4][2]);
    for (let j = 0; j < 4; j++) { const F = U.rBf.value[i * 4 + j], l = b.rig.legs[j]; if (!l) { F.set(0, -99, 0, 0); continue; } if (b.rig.asleep || l.pos[0] === null) { b.rig.toWorld(_m, l.ball0, b); F.set(_m[0], b.pos[1], _m[2], k.foot * 1.15); } else F.set(l.pos[0], l.sw ? l.pos[1] - l.ballH : l.gy, l.pos[2], c4(b) ? 0 : k.foot * 1.15); }
  }
}
const c4 = b => b.st === LEAP;
function frame(dt) {
  if (!live() && ev.phase) { allHome(); over(); } if (!B.length) return; shadows();
  if (btn && btn.mesh) { const want = ev.phase === ON || ev.phase === END && ev.t < HOME_T ? 1 : 0; btn.down += (want - btn.down) * ease(dt, want ? 28 : 9); btn.mesh.position.y = btn.y - 0.11 * btn.down; const g = btn.down * (0.85 + 0.15 * Math.sin(G.now() * 9)); btn.mat.color.setRGB(0.769 + 1.9 * g, 0.227 + 0.55 * g, 0.149 + 0.15 * g); }
}

window.VB_BEASTS = {
  init(g) { G = g; }, step, frame, flee, deathCam, rattle,
  /* my soldier is being eaten: the panel to choose a class waits until that is over */
  get dinner() { const b = cam.b; return !!(cam.on && b && b.st === EAT && b.t < b.k.hide + 0.45 && live()); },
  reset() { B.forEach(b => { if (b.st !== TOY || !b.solid) toToy(b); }); over(); ev.k = ev.told = 0; ev.eaten.clear(); ev.by.clear(); claim.n = 0; claim.on = claim.alone = false; claim.lost = claim.at = 0; press.air = 0; cam.on = false; cam.b = null; shake = 0; msgT = 0; const el = $('beastMsg'); if (el) el.className = ''; },
  hud(dt) { healthBars(dt); if (msgT > 0 && (msgT -= dt) <= 0) { const el = $('beastMsg'); if (el) el.className = ''; } },
  /* for the kill list: which one had this soldier for lunch a moment ago */
  ate(e) { const q = ev.by.get(e.id); return q && G.now() - q.at < 3 ? q.b.k.name : null; },
  /* bullets: the first point where one meets an animal that is awake, or -1 */
  ray(o, d, max) { let best = -1; if (ev.phase) for (const b of B) if (b.rig && !b.solid && b.st !== DOWN) { const t = b.rig.ray(o, d, best < 0 ? max : best); if (t >= 0) { best = t; this.last = b.I; this.head = b.rig.hitBone === b.rig.ix.head || b.rig.hitBone === b.rig.ix.jaw; } } return best; },
  /* which one the last ray met, and whether at the head */
  last: 0, head: false, HEAD,
  hit(d, by, i = this.last, head = false) { strike(B[i], d, by, head); },
  blast(p, R, dmg, by) {                               // rockets and grenades: less behind something solid
    if (live() && ev.phase === ON) for (const b of B) if (b.rig && b.st !== TOY && b.st !== DOWN) { const d = b.rig.near(p); if (d < R) strike(b, dmg * BLAST * Math.pow(1 - d / R, 0.7) * (d < 0.6 || [0.25, 1.3].some(h => sees(p.x, p.y + h, p.z, _q.set(b.pos[0], b.pos[1] + b.k.eye * 0.6, b.pos[2]), b.k.r + 0.6)) ? 1 : 0.3), by, false); }
  },
  /* a hit that came from another phone; true = it was meant for one of them */
  gotHit(to, from, d) { const m = /^beast(\d)$/.exec(to); if (!m) return false; if (from && live() && deciding()) hurt(B[m[1]], clamp(d, 0, 500), from); return true; },
  /* bots shoot back at one that is near and in plain sight: where to aim, or null */
  foe(e) {
    if (!ev.phase || ev.phase !== ON || ev.eaten.has(e.id)) return null; const ai = e.ai, t = G.now(); if (!(ai.toyT > t)) {
      ai.toyT = t + rnd(0.3, 0.5); let d = 24, o = null; for (const b of B) if (b.rig && b.st !== TOY && b.st !== DOWN && !(b.st === WAKE && b.t < 1.5)) { const q = Math.hypot(b.pos[0] - e.pos.x, b.pos[2] - e.pos.z); if (q < d && sees(e.pos.x, e.pos.y + 1.4, e.pos.z, _q.set(b.pos[0], b.pos[1] + b.k.eye * 0.75, b.pos[2]), b.k.r + 0.4)) { d = q; o = b; } }
      if (o !== ai.toy) { ai.toy = o; ai.toyR = t + rnd(0.4, 0.9); }
    }
    const b = ai.toy; return b && b.st !== TOY && b.st !== DOWN ? { x: b.pos[0], y: b.pos[1] + b.k.eye * 0.75, z: b.pos[2], ready: t > ai.toyR } : null;
  },
  /* online: what this phone sends, and what the others sent */
  presence() {
    if (!live() || !claim.on || claim.alone || !claim.n || G.match.practice) return null;
    return { bs: [claim.n, ev.k, ev.phase, r2(ev.t), ev.phase ? B.map(b => b.st === TOY ? [0] : [b.st, r2(b.t), r2(b.pos[0]), r2(b.pos[1]), r2(b.pos[2]), r2(b.yaw), r2(b.vel[0]), r2(b.vel[1]), r2(b.vel[2]), b.tgt || 0, Math.floor(b.hp / b.max * 1000) / 1000, b.st === DOWN ? r2(b.slide) : 0]) : 0, ev.phase ? [...ev.eaten].slice(-16) : 0] };
  },
  read(e, pr) {
    const q = pr.bs; e.bs = null; e.bsAt = G.now(); if (!Array.isArray(q) || !Number.isFinite(q[0]) || !Number.isFinite(q[1]) || q[0] < 1 || q[0] > 1e6) return; const m = G.world.map.bounds || [-60, -60, 60, 60];
    const L = Array.isArray(q[4]) ? q[4].slice(0, 8).map(a => { if (!Array.isArray(a) || !Number.isInteger(a[0]) || a[0] < TOY || a[0] > DOWN) return { st: TOY }; if (a[0] === TOY) return { st: TOY }; if (!a.slice(1, 9).every(Number.isFinite) || a.length < 9) return { st: TOY }; return { st: a[0], t: clamp(a[1], -9, 250), p: [clamp(a[2], m[0], m[2]), clamp(a[3], 0, 40), clamp(a[4], m[1], m[3])], yaw: a[5], v: [clamp(a[6], -25, 25), clamp(a[7], -40, 40), clamp(a[8], -25, 25)], tgt: typeof a[9] === 'string' ? a[9].slice(0, 64) : null, hp: Number.isFinite(a[10]) ? clamp(a[10], 0, 1) : 1, slide: Number.isFinite(a[11]) && a[11] ? clamp(a[11], -9, 9) : -1, age: 0 }; }) : [];
    e.bs = { n: Math.floor(q[0]), k: clamp(q[1] | 0, 0, 1e6), phase: q[2] === ON || q[2] === END ? q[2] : 0, t: clamp(+q[3] || 0, 0, 400), b: L, eaten: Array.isArray(q[5]) ? q[5].slice(0, 16).filter(x => typeof x === 'string').map(x => x.slice(0, 64)) : [] };
  },
  get on() { return ev.phase > 0; }, all: B,
  dbg: { ev, claim, trigger, way, flood: b => flood(b), choose, TOY, WAKE, HUNT, LEAP, BITE, EAT, ROAR, HURT, DOWN, strike, hurt, get button() { return btn; }, finish, cam, WHO },
};
})();
