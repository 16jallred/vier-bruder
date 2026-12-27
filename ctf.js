/* VIER BRÜDER — Capture The Flag.
   Played on maps that say where the two flags stand: flags: { A: { x, y, z }, B: { x, y, z } } (A = Team 1, B = Team 2).
   It is team play like Team Deathmatch (match.def.mode is 'team' for both), with match.def.ctf = captures needed to win.

   The rules: touch the enemy flag to take it, bring it to your own stand to score. Your own flag has to be on its stand
   for that. Whoever carries a flag drops it when eliminated. Touching your own flag on the ground sends it home, and so
   does time (rules.flagBack in content.js). The carrier can't use a helicopter (ent.noHeli).

   Online, the phone that runs the bots (match.host) decides everything here and sends it along with them (out / read), so
   nobody can disagree about a flag. When that phone leaves, the next one carries on from the last thing it heard.
   game.js calls init() once with the few engine functions this file needs. */
(() => {
'use strict';
const T = window.THREE; if (!T) return;
const V3 = T.Vector3, TEAMS = ['A', 'B'], HOME = 0, CARRIED = 1, DOWN = 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const REACH = 1.5, GOAL = 1.8;          // how close counts as touching a flag, and as standing at your own stand (metres)
const TAKE = 1, PICK = 2, DROP = 3, RETURN = 4, BACK = 5, SCORE = 6;   // what can happen to a flag
const other = t => t === 'B' ? 'A' : 'B';
let G = null;
const st = () => (G.match && G.match.ctf) || null, spot = t => G.world.map.flags[t], find = id => G.ents.find(e => e.id === id);

/* ---------------- the game ---------------- */
const newFlag = t => ({ st: HOME, id: null, p: new V3(spot(t).x, spot(t).y || 0, spot(t).z), left: 0 });
// caps: captures per team, by: per soldier, ev: the last things that happened as [number, what, whose flag, who]
const fresh = () => ({ flags: { A: newFlag('A'), B: newFlag('B') }, caps: { A: 0, B: 0 }, by: {}, ev: [], n: 0 });
const here = e => e.kind === 'remote' ? e.tgt : e.pos;   // where someone is: for other phones' soldiers the last place they sent
// did e touch p since the last look? Soldiers move up to half a metre between two messages, so their path counts, not just where they stand
function touched(e, p, r) {
  const q = here(e), o = e.flagWas || q; if (Math.abs(q.y - (p.y || 0)) > 1.9) return false;
  let ax = o.x, az = o.z; const bx = q.x - ax, bz = q.z - az, L = bx * bx + bz * bz;
  if (L > 16) { ax = q.x; az = q.z; }   // that was a respawn, not a walk
  const u = L > 1e-6 && L <= 16 ? clamp(((p.x - ax) * bx + (p.z - az) * bz) / L, 0, 1) : 0;
  return Math.hypot(ax + bx * u * (L > 16 ? 0 : 1) - p.x, az + bz * u * (L > 16 ? 0 : 1) - p.z) < r;
}
function happened(c, what, team, id) { c.ev.push([++c.n, what, team, id || 0, 4]); while (c.ev.length > 4) c.ev.shift(); say(what, team, id); }
function goHome(c, t) { const f = c.flags[t], s = spot(t); f.st = HOME; f.id = null; f.left = 0; f.p.set(s.x, s.y || 0, s.z); }
function drop(c, t) {   // where its carrier fell, on whatever is under them
  const f = c.flags[t], id = f.id; let y = G.supportY(f.p.x, f.p.z, f.p.y + 0.4);
  if (!(y > -50)) { goHome(c, t); happened(c, BACK, t); return; }
  f.p.y = y; f.st = DOWN; f.id = null; f.left = G.R.flagBack || 20; happened(c, DROP, t, id);
}
function step(dt) {   // on the phone that decides, once a frame
  const c = st(); if (!c) return;
  for (const t of TEAMS) {
    const f = c.flags[t];
    if (f.st === CARRIED) { const e = find(f.id); if (!e || e.dead || e.seat) drop(c, t); else f.p.copy(here(e)); }
    else if (f.st === DOWN && (f.left -= dt) <= 0) { goHome(c, t); happened(c, BACK, t); }
  }
  for (const e of G.ents) {
    if (e.dead || e.seat) { e.flagWas = null; continue; }
    const own = c.flags[e.team], theirs = c.flags[other(e.team)];
    if (own.st === DOWN && touched(e, own.p, REACH)) { goHome(c, e.team); happened(c, RETURN, e.team, e.id); }
    if (theirs.st !== CARRIED && touched(e, theirs.p, REACH)) { const was = theirs.st; theirs.st = CARRIED; theirs.id = e.id; happened(c, was === HOME ? TAKE : PICK, other(e.team), e.id); }
    else if (theirs.st === CARRIED && theirs.id === e.id && own.st === HOME && touched(e, spot(e.team), GOAL)) {
      c.caps[e.team]++; c.by[e.id] = (c.by[e.id] || 0) + 1; goHome(c, other(e.team)); happened(c, SCORE, other(e.team), e.id);
    }
    (e.flagWas = e.flagWas || new V3()).copy(here(e));
  }
}
/* what the deciding phone sends: per flag [state, who, x, y, z in centimetres, tenths of a second left], captures of both teams,
   captures per soldier, and the last few events so everyone can say what happened */
function out() {
  const c = st(); if (!c) return null; const cm = v => Math.round(v * 100);
  return [...TEAMS.map(t => { const f = c.flags[t]; return [f.st, f.id || 0, cm(f.p.x), cm(f.p.y), cm(f.p.z), Math.round(f.left * 10)]; }), c.caps.A, c.caps.B, c.by, c.ev.map(e => e.slice(0, 4))];
}
const points = o => Array.isArray(o) ? clamp(+o[2] || 0, 0, 99) + clamp(+o[3] || 0, 0, 99) : 0;
function read(o, quiet) {   // quiet: a different phone decides from now on, its old news is not news
  const c = st(); if (!c || !Array.isArray(o) || o.length < 6) return;
  const num = v => Number.isFinite(+v) ? +v : 0, m = v => clamp(num(v) / 100, -500, 500);
  TEAMS.forEach((t, i) => {
    const q = o[i], f = c.flags[t]; if (!Array.isArray(q)) return;
    f.st = q[0] === CARRIED || q[0] === DOWN ? q[0] : HOME; f.id = f.st === CARRIED ? String(q[1]).slice(0, 64) : null;
    if (f.st === HOME) goHome(c, t); else { f.p.set(m(q[2]), m(q[3]), m(q[4])); f.left = clamp(num(q[5]) / 10, 0, 99); }
  });
  c.caps.A = clamp(num(o[2]) | 0, 0, 99); c.caps.B = clamp(num(o[3]) | 0, 0, 99); c.by = G.counts(o[4]);
  const ev = (Array.isArray(o[5]) ? o[5] : []).filter(e => Array.isArray(e) && e[1] >= TAKE && e[1] <= SCORE);
  for (const e of ev) if (num(e[0]) > c.n) { c.n = num(e[0]); if (!quiet) say(e[1], e[2] === 'B' ? 'B' : 'A', e[3] ? String(e[3]) : null); }
  if (quiet) c.n = ev.reduce((a, e) => Math.max(a, num(e[0])), 0);
  c.ev = ev.map(e => [num(e[0]), e[1], e[2] === 'B' ? 'B' : 'A', e[3], 4]);
}
const flagOf = e => { const c = st(); if (!c || !e) return null; for (const t of TEAMS) if (c.flags[t].st === CARRIED && c.flags[t].id === e.id) return t; return null; };
function rename(was, now) { const c = st(); if (!c) return; if (c.by[was]) { c.by[now] = (c.by[now] || 0) + c.by[was]; delete c.by[was]; } for (const t of TEAMS) if (c.flags[t].id === was) c.flags[t].id = now; }

/* ---------------- what the players are told ---------------- */
const $ = id => document.getElementById(id);
const FLAG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2.6v18.8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path class="cl" d="M6.4 4c3-1.7 5.6 1.5 8.4.5 1.6-.6 2.8-1 4.4-.6v8.6c-1.6-.4-2.8 0-4.4.6-2.8 1-5.4-2.2-8.4-.5z"/></svg>';
let msgT = 0;
function banner(text, cls) { const b = $('flagMsg'); if (!b) return; b.textContent = text; b.className = 'on ' + cls; msgT = 2.8; }
function say(what, team, id) {
  const me = G.me; if (!me) return;
  const e = id ? G.whoIs(id) : null, mine = team === me.team, I = e === me, name = e ? e.name.replace(/ \(bot\)$/, '') : 'Someone', S = G.SFX;
  const line = t => { if (e) G.feedLine(`<span class="${e.team === me.team ? 'tmUs' : 'tmThem'}">${G.esc(name)}</span><span class="fl">${FLAG}${t}</span>`, I); };
  if (what === TAKE || what === PICK) {
    line('took the flag');
    if (I) banner('You have the flag. Take it home!', 'gold'); else if (mine) banner(what === TAKE ? 'The enemy has your flag!' : 'They picked your flag up again!', 'bad'); else banner(name + ' has the enemy flag', 'good');
    S.play('flag_take', { v: I ? 0.8 : 0.45, own: true, jit: 0 }); S.play(mine ? 'flag_bad' : 'flag_good', { v: 0.6, own: true, jit: 0 });
  } else if (what === DROP) {
    banner(mine ? 'Your flag was dropped. Touch it to send it home!' : I ? 'You dropped the flag' : 'The enemy flag was dropped. Pick it up!', mine ? 'good' : 'bad');
    S.play('flag_take', { v: 0.35, own: true, rate: 0.85 });
  } else if (what === RETURN) {
    line('returned the flag'); banner(mine ? (I ? 'You sent your flag home' : name + ' sent your flag home') : 'The enemy flag is back at its base', mine ? 'good' : 'bad');
    S.play(mine ? 'flag_good' : 'flag_bad', { v: 0.45, own: true, jit: 0 });
  } else if (what === BACK) banner(mine ? 'Your flag is back home' : 'The enemy flag is back at its base', mine ? 'good' : 'bad');
  else if (what === SCORE) {
    line('scored'); banner(I ? 'You scored!' : mine ? name + ' scored for the enemy' : name + ' scored for your team!', mine ? 'bad' : 'gold');
    S.play(mine ? 'flag_lost' : 'flag_score', { v: 0.8, own: true, jit: 0 }); celebrate(other(team));
  }
}
/* signs on the screen: one per flag, on the flag or whoever carries it, and held at the edge while it is out of view */
const sign = {};
let bar = null;
function buildHud() {
  const hud = $('hud'); if (!hud || sign.A) return;
  for (const t of TEAMS) {
    const d = document.createElement('div'); d.className = 'fsign hide'; d.innerHTML = `<div class="fi">${FLAG}</div><b></b><span></span>`;
    $('feed').after(d); sign[t] = { el: d, b: d.children[1], s: d.children[2], key: '' };
  }
  const m = document.createElement('div'); m.id = 'flagMsg'; m.setAttribute('role', 'status'); hud.appendChild(m);
  bar = {}; for (const [k, near] of [['us', 'scoreL'], ['them', 'scoreR']]) { const i = document.createElement('i'); i.className = 'fbar hide'; i.innerHTML = FLAG; const s = $(near); if (k === 'us') s.before(i); else s.after(i); bar[k] = { el: i, key: '' }; }
}
const paint = t => { const f = G.world.map.fx; return f && f.hit && f.hit2 ? (t === 'B' ? f.hit2 : f.hit) : t === G.me.team ? '#4aa8ff' : '#ff4a3d'; };   // the flags' own colours: green and tan in the Toy Room
const _p = new V3();
function hud(dt) {
  const c = st(), me = G.me; if (!sign.A) buildHud();
  if (msgT > 0 && (msgT -= dt) <= 0) $('flagMsg').className = '';
  if (!c || !me) { if (sign.on) { sign.on = false; TEAMS.forEach(t => sign[t].el.classList.add('hide')); bar.us.el.classList.add('hide'); bar.them.el.classList.add('hide'); $('flagMsg').className = ''; msgT = 0; bar.us.key = bar.them.key = sign.A.key = sign.B.key = ''; } return; }
  sign.on = true; first = null;
  const W = G.view.w, H = G.view.h, cam = G.camera, k = 1 / Math.tan(cam.fov * Math.PI / 360), mineT = flagOf(me);
  for (const t of TEAMS) {
    const f = c.flags[t], own = t === me.team, s = sign[t], by = f.st === CARRIED ? find(f.id) : null, I = by === me;
    let label, cls = own ? 'us' : 'them', show = !G.match.over && Date.now() >= G.match.def.t;   // not over the countdown
    if (I) { const ok = c.flags[me.team].st === HOME; label = ok ? 'Bring it here' : 'Get your flag back first'; cls = ok ? 'gold' : 'gold wait'; const q = spot(me.team); _p.set(q.x, (q.y || 0) + 3.9, q.z); }
    else if (by) { label = own ? 'Stop ' + short(by) : 'Protect ' + short(by); cls = own ? 'them' : 'us'; const q = by.model.root.position; _p.set(q.x, by.pos.y + G.tallOf(by) + 1.15, q.z); }
    else if (f.st === CARRIED) show = false;   // its carrier is not known on this phone yet
    else { _p.set(f.p.x, f.p.y + (f.st === HOME ? 3.9 : 3.2), f.p.z); label = f.st === DOWN ? (own ? 'Return ' : 'Pick up ') + Math.max(1, Math.ceil(f.left)) : own ? 'Defend' : 'Take'; if (own && f.st === HOME && mineT) show = false; }   // carrying: the sign on my stand is already there
    place(s, show, label, cls, paint(t), W, H, k, cam, me, own && f.st === HOME);
  }
  for (const [n, t] of [['us', me.team], ['them', other(me.team)]]) {   // next to the score: solid = home, blinking = taken, hollow = on the ground
    const f = c.flags[t], key = f.st + paint(t), b = bar[n]; if (b.key === key) continue;
    b.key = key; b.el.className = 'fbar s' + f.st; b.el.style.color = paint(t); b.el.title = f.st === HOME ? 'at its base' : f.st === CARRIED ? 'taken' : 'on the ground';
  }
}
const short = e => e.name.replace(/ \(bot\)$/, '').slice(0, 12);
let first = null, ammo = null, ammoAt = -9;   // where the first of the two signs stands; where the ammunition panel is
const touchOn = () => { const t = $('touch'); return !!t && t.classList.contains('on'); };
function place(s, show, label, cls, color, W, H, k, cam, me, calm) {
  if (!show) { if (s.key !== '-') { s.key = '-'; s.el.className = 'fsign hide'; } return; }
  const far = Math.max(0, Math.round(Math.hypot(_p.x - me.pos.x, _p.z - me.pos.z)));
  _p.applyMatrix4(cam.matrixWorldInverse);
  const z = -_p.z, inFront = z > 0.2, touch = touchOn(), x0 = touch ? Math.max(64, W * 0.2) : 64, x1 = touch ? W * 0.77 : W - 64;   // on a phone the sides belong to the buttons
  let x = inFront ? W / 2 + _p.x / z * k * H / 2 : _p.x >= 0 ? 1e6 : -1e6, y = inFront ? H / 2 - _p.y / z * k * H / 2 : 0, low = false, near = false;
  const edge = x < x0 ? 'lt' : x > x1 ? 'rt' : ''; x = clamp(x, x0, x1);
  if (edge) y = touch ? (edge === 'rt' ? 54 : 112) : clamp(inFront ? y : H * 0.42, Math.max(H * 0.3, 165), Math.max(H * 0.5, 175));   // on a phone the right one stands between the score and the microphone, clear of the kill list
  else {
    y = clamp(y, 112, H * 0.7);
    if (G.now() - ammoAt > 1) { ammoAt = G.now(); ammo = $('ammo').getBoundingClientRect(); }
    near = !!ammo && ammo.width > 0 && x > ammo.left - 28 && x < ammo.right + 28;
    if (near && y > ammo.top - 4 && y - 58 < ammo.bottom) { if (ammo.top < 100) { x = ammo.left - 32; near = false; } else { y = ammo.top - 4; low = true; } }   // never behind the ammunition panel: above it, without its label, or beside it on a low screen
  }
  if (me.seat && x < 270 && y < 160) y = 160;   // below the helicopter's health
  if (first && edge && first.edge === edge && Math.abs(first.y - y) < 46) x += edge === 'lt' ? 40 : -40;             // both flags to the same side: next to each other
  else if (first && Math.abs(first.x - x) < 64 && Math.abs(first.y - y) < 58) if (near) x = first.x - 44; else y = first.y - 60 >= (me.seat && x < 270 ? 160 : 105) ? first.y - 60 : first.y + 60;   // both in the same direction: one above the other
  first = { edge, x, y };
  const mid = Math.hypot(x - W / 2, y - H / 2) < 90, key = label + '|' + cls + '|' + color + '|' + edge + '|' + (mid ? 1 : 0) + (calm ? 1 : 0) + (low ? 1 : 0) + '|' + far;
  if (s.key !== key) { s.key = key; s.el.className = 'fsign ' + cls + (edge ? ' ' + edge : '') + (mid ? ' mid' : '') + (calm ? ' calm' : '') + (low ? ' low' : ''); s.el.firstChild.style.color = color; s.b.textContent = label; s.s.textContent = far + ' m'; }
  s.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
}

/* ---------------- the flags themselves: a moulded stand, a pole and a cloth that moves ---------------- */
const FAB = { A: ['#4a8f31', '#2c5f1d', '#f1f5e2'], B: ['#c09a5c', '#8a6936', '#33230f'] };
function clothTexture(t) {
  const c = document.createElement('canvas'), W = c.width = 640, H = c.height = 400, g = c.getContext('2d'), [base, dark, ink] = FAB[t];
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 2) { g.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.05})`; g.fillRect(0, y, W, 1); }                 // the weave
  for (let x = 0; x < W; x += 2) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; g.fillRect(x, 0, 1, H); }
  g.fillStyle = dark; g.fillRect(0, 0, 34, H); g.fillRect(W - 12, 0, 12, H); g.fillRect(0, 0, W, 12); g.fillRect(0, H - 12, W, 12);          // sleeve and hems
  g.setLineDash([9, 6]); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.4)'; g.strokeRect(42, 18, W - 60, H - 36); g.setLineDash([]);
  const cx = W / 2 + 14, cy = H / 2 - 12, star = (x, y, r) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.4 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill(); };
  g.fillStyle = g.strokeStyle = ink;
  if (t === 'A') { g.lineWidth = 13; g.beginPath(); g.arc(cx, cy, 122, 0, 7); g.stroke(); star(cx, cy + 4, 104); }                          // Team 1: a star in a ring
  else { g.lineWidth = 30; g.lineJoin = 'miter'; for (let i = 0; i < 3; i++) { const y = cy - 58 + i * 58; g.beginPath(); g.moveTo(cx - 116, y + 58); g.lineTo(cx, y - 14); g.lineTo(cx + 116, y + 58); g.stroke(); } }   // Team 2: three stripes
  g.font = '400 34px "Black Ops One", Impact, sans-serif'; g.textAlign = 'center'; g.fillText('VIER BRÜDER', cx, H - 30);
  for (let i = 0; i < 500; i++) { g.fillStyle = base; g.globalAlpha = 0.5; g.fillRect(40 + Math.random() * (W - 60), 20 + Math.random() * (H - 40), 1 + Math.random() * 3, 1); } g.globalAlpha = 1;   // print a little worn
  const x = new T.CanvasTexture(c); x.anisotropy = 4; return x;
}
const lathe = (pts, n) => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), n);
const LEN = 1.9, HI = 1.18, NX = 22, NY = 6, TOP = 3.3;   // the cloth, and how tall the pole is
let art = null, shine = null;
function parts() {
  if (art) return art;
  const fade = document.createElement('canvas'); fade.width = 4; fade.height = 128; { const g = fade.getContext('2d'), q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(0.55, 'rgba(255,255,255,.22)'); q.addColorStop(1, 'rgba(255,255,255,.95)'); g.fillStyle = q; g.fillRect(0, 0, 4, 128); }
  return (art = {
    pole: lathe([[0.0001, 0], [0.036, 0], [0.036, TOP - 0.14], [0.052, TOP - 0.13], [0.052, TOP - 0.1], [0.03, TOP - 0.09], [0.06, TOP - 0.05], [0.074, TOP], [0.06, TOP + 0.05], [0.03, TOP + 0.075], [0.0001, TOP + 0.08]], 14),
    stand: lathe([[0.0001, 0.085], [0.16, 0.085], [0.18, 0.055], [0.7, 0.05], [0.72, 0.062], [0.82, 0.062], [0.86, 0.04], [0.87, 0], [0.0001, 0]].reverse(), 40),
    socket: lathe([[0.05, 0.34], [0.075, 0.34], [0.085, 0.32], [0.085, 0.1], [0.12, 0.06]].reverse(), 18),
    ring: new T.RingGeometry(GOAL - 0.22, GOAL, 56).rotateX(-Math.PI / 2), beam: new T.CylinderGeometry(0.5, 0.62, 8, 24, 1, true).translate(0, 4, 0), fade: new T.CanvasTexture(fade),
  });
}
let set = null;   // what stands in the scene for this match
/* the Toy Room lights everything with its own baked light: borrow the shader of a see-through piece of the helicopter, which keeps a
   material's own colours. Without it (other maps, or the room still loading) they are ordinary materials */
const W0 = window.VB_WORLD;
if (W0) { const was = W0.onRoom; W0.onRoom = (m, g, k) => { if (was) was(m, g, k); const h = Array.isArray(k) ? k[0] : k; shine = h && h.glass || null; if (set) set.mats.forEach(dress); }; }
function dress(m) { if (!shine) return; m.onBeforeCompile = shine.onBeforeCompile; m.customProgramCacheKey = shine.customProgramCacheKey; m.envMap = shine.envMap; m.needsUpdate = true; }
function build() {
  clear(); const P = parts(), group = new T.Group(), mats = [], out = { group, mats, A: null, B: null };
  if (!G.world.map.room) shine = null;
  const mat = o => { const m = new T.MeshStandardMaterial(Object.assign({ roughness: 0.42, metalness: 0 }, o)); dress(m); mats.push(m); return m; };
  const glow = (o) => new T.MeshBasicMaterial(Object.assign({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }, o));
  const mesh = (g, m, sh) => { const q = new T.Mesh(g, m); q.castShadow = !!sh; q.receiveShadow = !!sh; return q; };
  for (const t of TEAMS) {
    const s = spot(t), [base, dark] = FAB[t], hard = mat({ color: dark }), rod = mat({ color: '#e4dcc8', roughness: 0.3 });
    const stand = new T.Group(); stand.position.set(s.x, s.y || 0, s.z); stand.add(mesh(P.stand, hard, true), mesh(P.socket, hard, true));
    const ring = mesh(P.ring, glow({ opacity: 0.4 })), beam = mesh(P.beam, glow({ map: P.fade, opacity: 0.2 })); ring.position.y = 0.05; beam.renderOrder = 6; ring.renderOrder = 5; stand.add(ring, beam);
    const geo = new T.PlaneGeometry(LEN, HI, NX, NY); geo.translate(LEN / 2, 0, 0); geo.boundingSphere = new T.Sphere(new V3(LEN / 2, 0, 0), LEN);
    const map = clothTexture(t), cloth = mesh(geo, mat({ map, side: T.FrontSide, roughness: 0.8 }), true); cloth.position.y = TOP - 0.2 - HI / 2;
    const back = map.clone(); back.wrapS = T.RepeatWrapping; back.repeat.x = -1; back.offset.x = 1; back.needsUpdate = true; cloth.add(mesh(geo, mat({ map: back, side: T.BackSide, roughness: 0.8 })));   // so the letters read the right way round from behind, too
    const flag = new T.Group(); flag.rotation.order = 'YXZ'; flag.add(mesh(P.pole, rod, true), cloth); flag.position.copy(stand.position);
    group.add(stand, flag); out[t] = { stand, ring, beam, flag, cloth, geo, y0: geo.attributes.position.array.slice(), t: rnd(0, 9), blow: 0.4, yaw: null, tilt: 0, side: 0, sz: 1, st: HOME };
  }
  G.scene.add(group); set = out;
}
function clear() { if (!set) return; G.scene.remove(set.group); for (const t of TEAMS) { const q = set[t]; q.geo.dispose(); q.cloth.material.map.dispose(); q.cloth.children[0].material.map.dispose(); q.ring.material.dispose(); q.beam.material.dispose(); } set.mats.forEach(m => m.dispose()); set = null; }
function wave(q, dt) {   // ripples running out from the pole, larger and faster the more wind there is
  q.t += dt * (2.2 + 7 * q.blow); const p = q.geo.attributes.position, n = q.geo.attributes.normal, o = q.y0, a = 0.05 + 0.17 * q.blow, droop = 0.34 * (1 - q.blow);
  for (let i = 0; i < p.count; i++) {
    const x = o[i * 3], y = o[i * 3 + 1], u = x / LEN, w1 = 4.2 * u - q.t + y * 0.7, w2 = 9.5 * u - q.t * 1.7 - y * 1.6;
    const z = u * a * (Math.sin(w1) + 0.35 * Math.sin(w2)) * 1.2, dz = (a * 1.2 * (Math.sin(w1) + 0.35 * Math.sin(w2)) + u * a * 1.2 * (4.2 * Math.cos(w1) + 3.3 * Math.cos(w2))) / LEN, L = Math.hypot(dz, 1);
    p.setXYZ(i, x * (1 - 0.06 * droop - 0.5 * a * a * u), y - droop * u * u * (0.7 + 0.3 * Math.sin(w1 * 0.5)), z); n.setXYZ(i, -dz / L, 0, 1 / L);
  }
  p.needsUpdate = n.needsUpdate = true;
}
function celebrate(team) {   // paper scraps over the stand that scored
  if (!G.world.map.flags) return; const s = spot(team), P = new V3();
  for (let i = 0; i < 16; i++) G.puff(P.set(s.x + rnd(-1.6, 1.6), (s.y || 0) + rnd(0.4, 3.6), s.z + rnd(-1.6, 1.6)), FAB[team][i % 3 ? 0 : 2], rnd(0.12, 0.3), rnd(0.7, 1.6), 0.9);
}
function frame(t, dt) {   // after the soldiers have been placed
  const c = st(); for (const e of G.ents) e.noHeli = !!(c && flagOf(e));
  if (!c) { if (set) clear(); return; }
  if (!set || set.map !== G.world.map) { build(); set.map = G.world.map; TEAMS.forEach(homeField); }   // the bots' map too, while everyone waits for the start: any phone may have to run them later
  const me = G.me, mineT = flagOf(me);
  for (const team of TEAMS) {
    const f = c.flags[team], q = set[team], by = f.st === CARRIED ? find(f.id) : null, own = team === me.team; let blow = 0.35 + 0.12 * Math.sin(t * 0.7 + (own ? 0 : 2)), k = 1 - Math.exp(-12 * dt);
    if (!G.match.host && f.st === DOWN) f.left = Math.max(0, f.left - dt);
    if (by) {   // on the carrier's back, leaning away from the head, lower with every stance
      const r = by.model.root, yaw = by.yaw, h = G.tallOf(by), low = clamp((by.stF || 0) - 1, 0, 1), bk = 0.27 + 0.25 * low;
      q.flag.position.set(r.position.x + Math.sin(yaw) * bk + Math.cos(yaw) * 0.1, r.position.y + lerp(h * 0.46, 0.3, low), r.position.z + Math.cos(yaw) * bk - Math.sin(yaw) * 0.1);
      q.sz = lerp(q.sz, 0.62, k); q.tilt = 0.2 + 1.05 * low; q.side = -0.12;
      q.yaw = q.st === CARRIED && q.yaw != null ? q.yaw + angDiff(q.yaw, yaw) * k : yaw; blow = clamp(0.35 + (by.spd || 0) * 0.11, 0.35, 1);
      q.flag.rotation.set(q.tilt, q.yaw, q.side); q.cloth.rotation.y = -Math.PI / 2;   // the cloth streams out behind
      q.flag.visible = !(by === me && (!G.outside() || !me.dead && (me.ads || G.camera.position.distanceTo(_p.set(r.position.x, r.position.y + h - 0.2, r.position.z)) < 2.2)));   // my own never blocks my view: not while aiming, nor with my back to a wall
    } else {
      if (q.st !== f.st || q.st === HOME && q.flag.position.distanceTo(f.p) > 0.5) { q.vy = 0; if (q.st !== CARRIED || f.st !== DOWN) q.flag.position.copy(f.p); }
      if (q.flag.position.y > f.p.y + 0.01) { q.vy = (q.vy || 0) - 14 * dt; q.flag.position.y = Math.max(f.p.y, q.flag.position.y + q.vy * dt); } else q.flag.position.y = f.p.y;
      q.flag.position.x = lerp(q.flag.position.x, f.p.x, k); q.flag.position.z = lerp(q.flag.position.z, f.p.z, k);
      q.sz = lerp(q.sz, f.st === HOME ? 1 : 0.85, k); q.tilt = lerp(q.tilt, f.st === HOME ? 0 : 0.16, k); q.side = lerp(q.side, f.st === HOME ? 0 : 0.12, k);
      const mc = G.world.map.center || [0, 0]; if (q.yaw == null || f.st === HOME) q.yaw = Math.atan2(f.p.x - mc[0], f.p.z - mc[1]) + 0.35 * Math.sin(t * 0.23 + (own ? 1 : 0));   // broadside to whoever comes from the middle
      q.flag.rotation.set(q.tilt, q.yaw, q.side); q.cloth.rotation.y = 0.12 * Math.sin(t * 0.45 + (own ? 1 : 0)); q.flag.visible = f.st !== CARRIED;
    }
    q.st = f.st; q.flag.scale.setScalar(q.sz); q.blow = lerp(q.blow, blow, 1 - Math.exp(-3 * dt));
    if (q.flag.visible) wave(q, dt);
    // light on the stand: strong where I have to go now, faint where there is nothing to do
    const goal = own && mineT, col = goal ? '#ffc24a' : own ? '#4aa8ff' : '#ff5a48', on = goal ? 1 : f.st === HOME ? (own ? 0.35 : 0.75) : 0.12, pulse = 0.82 + 0.18 * Math.sin(t * (goal ? 5 : 2.2));
    if (q.col !== col) { q.col = col; q.ring.material.color.set(col); q.beam.material.color.set(col); }
    q.lit = lerp(q.lit || 0, on, 1 - Math.exp(-5 * dt)); q.ring.material.opacity = 0.55 * q.lit * pulse; q.beam.material.opacity = 0.3 * q.lit * pulse; q.beam.visible = q.lit > 0.03;
  }
}

/* ---------------- bots ----------------
   They find their way with a grid of half-metre squares laid over the map: every square someone can walk to from a flag, with the
   height they would stand at. A square can be there on two levels (LV), such as a gate and the wall walk above it: the second one
   is the same square plus M. field() then says how far each square is from a goal, and a bot walks downhill. */
const CS = 0.5, STEP = 0.5, WIDE = 0.46, TALL = 1.85, FAR = 1e9, LV = 2;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
let nav = null;
function grid() {
  const w = G.world; if (nav && nav.map === w.map && nav.boxes === w.boxes) return nav;
  const m = w.map, B = m.bounds || [-m.size, -m.size, m.size, m.size], x0 = B[0], z0 = B[1], nx = Math.ceil((B[2] - x0) / CS), nz = Math.ceil((B[3] - z0) / CS), M = nx * nz, N = M * LV;
  const bs = 2, bx = Math.ceil((B[2] - x0) / bs) + 1, bins = Array.from({ length: bx * (Math.ceil((B[3] - z0) / bs) + 1) }, () => []), bz = bins.length / bx;
  for (const b of w.boxes) {   // the helicopters on their pads count, too: better to walk round an empty pad than into a parked one
    const i0 = clamp(Math.floor((b.mn[0] - 0.6 - x0) / bs), 0, bx - 1), i1 = clamp(Math.floor((b.mx[0] + 0.6 - x0) / bs), 0, bx - 1), j0 = clamp(Math.floor((b.mn[2] - 0.6 - z0) / bs), 0, bz - 1), j1 = clamp(Math.floor((b.mx[2] + 0.6 - z0) / bs), 0, bz - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) bins[j * bx + i].push(b);
  }
  const H = new Float32Array(N).fill(NaN), at = (x, z) => bins[clamp(Math.floor((z - z0) / bs), 0, bz - 1) * bx + clamp(Math.floor((x - x0) / bs), 0, bx - 1)];
  // the height someone coming from height y would stand at, or NaN when they don't fit there
  const stand = (x, z, y) => {
    const L = at(x, z); let h = G.groundY(x, z); if (h < -50) return NaN; if (h > y + STEP) return NaN;
    const on = r => { for (const b of L) if (b.mx[1] > h && b.mx[1] <= y + STEP + 0.001 && G.inFoot(x, z, b, r)) h = b.mx[1]; };
    on(0.1); if (h < y - STEP) on(0.36);   // a gap: one foot still finds hold on the edge, as it does for the players
    if (Math.abs(h - y) > STEP + 0.01) return NaN;
    for (const b of L) if (b.mx[1] > h + STEP && b.mn[1] < h + TALL && G.inFoot(x, z, b, WIDE)) return NaN;
    return h;
  };
  nav = { map: m, boxes: w.boxes, x0, z0, nx, nz, M, N, H, shut: new Uint8Array(N), cost: new Uint8Array(N), F: {}, buf: {} };
  // spread out from the flags and the start points over everything one can walk to
  const open = [], known = (c, h) => { for (let l = c; l < N; l += M) { if (H[l] !== H[l]) { H[l] = h; open.push(l); return; } if (Math.abs(H[l] - h) < 1.5) return; } };   // a body fits under it or it is the same level
  for (const p of [[m.flags.A.x, m.flags.A.z, m.flags.A.y || 0], [m.flags.B.x, m.flags.B.z, m.flags.B.y || 0], ...m.teamSpawns.A, ...m.teamSpawns.B]) { const c = cell(p[0], p[1]); if (c < 0) continue; const h = stand(...midOf(c), p[2] || 0); if (h === h) known(c, h); }
  for (let k = 0; k < open.length; k++) {
    const i = open[k], c = i % M, a = c % nx, b = c / nx | 0;
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p = a + u, q = b + v; if (p < 0 || q < 0 || p >= nx || q >= nz) continue; const h = stand(x0 + (p + 0.5) * CS, z0 + (q + 0.5) * CS, H[i]); if (h === h) known(q * nx + p, h); }
  }
  // who is next to whom (nb: eight places per square, -1 = no way), and what a square costs: keep off walls where there is room
  const nb = nav.nb = new Int32Array(N * 8).fill(-1);
  for (let i = 0; i < N; i++) {
    if (H[i] !== H[i]) continue; const c = i % M, a = c % nx, b = c / nx | 0; let shut = 0;
    const link = (p, q) => p < 0 || q < 0 || p >= nx || q >= nz ? -1 : levelAt(q * nx + p, H[i]);
    DIRS.forEach(([u, v], k) => { const j = link(a + u, b + v); if (j < 0) shut++; else if (!(u && v) || link(a + u, b) >= 0 && link(a, b + v) >= 0) nb[i * 8 + k] = j; });
    nav.cost[i] = shut * 5;
  }
  return nav;
}
const cell = (x, z) => { const i = Math.floor((x - nav.x0) / CS), j = Math.floor((z - nav.z0) / CS); return i < 0 || j < 0 || i >= nav.nx || j >= nav.nz ? -1 : j * nav.nx + i; };
const midOf = i => [nav.x0 + (i % nav.M % nav.nx + 0.5) * CS, nav.z0 + ((i % nav.M / nav.nx | 0) + 0.5) * CS];
const levelAt = (c, h) => { for (let l = c; l < nav.N; l += nav.M) if (Math.abs(nav.H[l] - h) <= STEP + 0.01) return l; return -1; };   // square c, on the level one can step to from height h
// the nearest square that can be walked on, at about the right height
function nearest(x, y, z, r = 3) {
  const c = cell(x, z); if (c < 0) return -1; const a = c % nav.nx, b = c / nav.nx | 0; let best = -1, bd = 1e9;
  for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) {
    const p = a + u, q = b + v; if (p < 0 || q < 0 || p >= nav.nx || q >= nav.nz) continue;
    for (let i = q * nav.nx + p; i < nav.N; i += nav.M) { const h = Math.abs(nav.H[i] - y); if (!(h < 1.3) || nav.shut[i]) continue; const [mx, mz] = midOf(i), d = Math.hypot(mx - x, mz - z) + h * 0.4; if (d < bd) { bd = d; best = i; } }
  }
  return best;
}
// for a place they can't walk to (on top of something one has to jump on): the closest square, best at the same height, from where they can see it
function below(x, y, z) {
  let best = -1, bd = 1e9; for (let i = 0; i < nav.N; i++) if (nav.H[i] === nav.H[i] && !nav.shut[i]) { const [mx, mz] = midOf(i), d = Math.hypot(mx - x, mz - z) + Math.abs(nav.H[i] - y) * 2; if (d < bd) { bd = d; best = i; } } return best;
}
// distance from every square to the one at x, y, z (tenths of a square; walking along walls costs more). Buckets instead of sorting: a few milliseconds
function field(key, x, y, z) {
  const n = grid(), was = n.F[key]; let goal = nearest(x, y, z); if (goal < 0) goal = below(x, y, z); if (was && was.goal === goal) return was; if (goal < 0) return null;
  const D = was ? was.D : new Int32Array(n.N); D.fill(FAR); const Q = Array.from({ length: 64 }, () => []); let left = 1; D[goal] = 0; Q[0].push(goal);
  for (let d = 0; left > 0; d++) {
    const q = Q[d & 63];
    for (let k = 0; k < q.length; k++) {
      const i = q[k]; left--; if (D[i] !== d) continue;
      for (let w = 0; w < 8; w++) { const j = n.nb[i * 8 + w]; if (j < 0 || n.shut[j]) continue; const e = d + (w < 4 ? 10 : 14) + n.cost[j]; if (e < D[j]) { D[j] = e; Q[e & 63].push(j); left++; } }
    }
    q.length = 0;
  }
  return (n.F[key] = { goal, D });
}
// something large came to lie in the way for a while (a toy animal that was beaten, beasts.js): L = all of its boxes, [] = free again
function shut(L) {
  const n = nav; if (!n || n.boxes !== G.world.boxes) return; n.shut.fill(0); n.F = {};
  for (const b of L) {
    const i0 = Math.max(0, Math.floor((b.mn[0] - WIDE - n.x0) / CS)), i1 = Math.min(n.nx - 1, Math.floor((b.mx[0] + WIDE - n.x0) / CS)), j0 = Math.max(0, Math.floor((b.mn[2] - WIDE - n.z0) / CS)), j1 = Math.min(n.nz - 1, Math.floor((b.mx[2] + WIDE - n.z0) / CS));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (G.inFoot(n.x0 + (i + 0.5) * CS, n.z0 + (j + 0.5) * CS, b, WIDE)) for (let c = j * n.nx + i; c < n.N; c += n.M) if (b.mx[1] > n.H[c] + STEP && b.mn[1] < n.H[c] + TALL) n.shut[c] = 1;
  }
}
// can one walk straight from x, z (standing on square i) to square j?
function straight(x, z, i, j) {
  const [tx, tz] = midOf(j), L = Math.hypot(tx - x, tz - z), k = Math.ceil(L / 0.22); let h = nav.H[i];
  for (let s = 1; s <= k; s++) { const c = cell(x + (tx - x) * s / k, z + (tz - z) * s / k), l = c < 0 ? -1 : levelAt(c, h); if (l < 0 || nav.shut[l]) return false; h = nav.H[l]; }
  return Math.abs(h - nav.H[j]) < 0.02;   // arrived on the right level
}
// where to walk next on the way to the goal of field F: as far along the path as one can go in a straight line
function ahead(b, F) {
  let i = nearest(b.pos.x, b.pos.y, b.pos.z); if (i < 0 || !F || F.D[i] >= FAR) return null;
  const from = i; let to = -1;
  for (let s = 0; s < 18 && F.D[i] > 0; s++) {
    let bj = -1, bd = F.D[i];
    for (let w = 0; w < 8; w++) { const j = nav.nb[i * 8 + w]; if (j >= 0 && F.D[j] < bd) { bd = F.D[j]; bj = j; } }
    if (bj < 0) break; i = bj; if (to >= 0 && !straight(b.pos.x, b.pos.z, from, i)) break; to = i;
  }
  return to < 0 ? midOf(i) : midOf(to);
}
const homeField = t => { const s = spot(t); return field('home' + t, s.x, s.y || 0, s.z); };
// a flag that moves or lies about: its field is worked out again when it has moved on, at most about once a second
function flagField(t) {
  const f = st().flags[t]; if (f.st === HOME) return homeField(t);
  const n = grid(), k = 'flag' + t, w = n.F[k], now = G.now(); if (w && now - w.at < 1.1) return w;
  const r = field(k, f.p.x, f.p.y, f.p.z); if (r) r.at = now; return r || w || null;
}
/* who does what: one bot stays with the flag (when its team has two or more), the rest go for the other one. Whatever is urgent
   comes first: a carrier runs home, the closest two fetch a flag from the ground, and everybody free hunts an enemy carrier */
function job(b) {
  const c = st(), t = b.team, own = c.flags[t], theirs = c.flags[other(t)], mates = G.ents.filter(e => e.team === t && e.bot && !e.dead).sort((x, y) => x.id < y.id ? -1 : 1);
  const all = G.ents.filter(e => e.team === t && e.bot).sort((x, y) => x.id < y.id ? -1 : 1), guard = all.length > 1 && all[0] === b;
  const near = (f, n) => mates.filter(e => flagOf(e) == null).sort((x, y) => x.pos.distanceToSquared(f.p) - y.pos.distanceToSquared(f.p)).indexOf(b) < n;
  if (theirs.st === CARRIED && theirs.id === b.id) return own.st === HOME || b.pos.distanceTo(spotV(t)) > 9 ? { go: homeField(t), run: true } : { stay: t, r: 6 };
  if (own.st === DOWN && near(own, 2)) return { go: flagField(t), run: true };
  if (own.st === CARRIED && (guard || near(own, theirs.st === CARRIED ? 9 : 2))) return { go: flagField(t), run: true, hunt: own.id };
  if (guard) return { stay: t, r: 11 };
  if (theirs.st === CARRIED) { const e = find(theirs.id); return e && e.pos.distanceTo(b.pos) < 7 ? { go: homeField(t), run: false } : { go: flagField(other(t)), run: true }; }
  return keen(b) ? { go: flagField(other(t)), run: true } : null;
}
// on the lower levels not everybody goes for the flag all the time: some of them just look for a fight for a while
function keen(b) {
  const ai = b.ai, t = G.now(), k = G.skill(b).flag; if (k >= 1) return true;
  if (!(ai.keenT > t)) { ai.keenT = t + rnd(9, 16); ai.keen = Math.random() < k; }
  return ai.keen;
}
const _s = new V3(), spotV = t => { const s = spot(t); return _s.set(s.x, s.y || 0, s.z); };
// a few times a second: choose the next place to walk to. false = no idea from here, wander as in other modes
function plan(b) {
  const ai = b.ai, n = grid(); let j = job(b); ai.run = false; ai.hunt = j && j.hunt || null; ai.idle = false; if (!j) return false;
  if (ai.stuck > 1.4) { ai.stuck = 0; ai.dodge = G.now() + 0.7; }
  if (j.stay) {   // keep within reach of the flag: stroll from one spot to the next, look around, stroll on
    const F = homeField(j.stay), i = nearest(b.pos.x, b.pos.y, b.pos.z); if (i < 0 || !F) return false;
    if (F.D[i] > j.r / CS * 13) j = { go: F, run: F.D[i] > j.r / CS * 26 };
    else {
      const p = ai.post, left = p && Math.hypot(p[0] - b.pos.x, p[1] - b.pos.z);
      if (p && left < 0.8 && !(ai.until > 0)) ai.until = G.now() + rnd(1.2, 4);
      if (!p || ai.until > 0 && G.now() > ai.until || left > 25 || ai.postT < G.now()) {
        ai.post = null; ai.until = 0; ai.postT = G.now() + 9;
        for (let k = 0; k < 12 && !ai.post; k++) { const c = nearest(b.pos.x + rnd(-j.r, j.r), b.pos.y, b.pos.z + rnd(-j.r, j.r), 1); if (c >= 0 && F.D[c] < j.r / CS * 13 && straight(b.pos.x, b.pos.z, i, c)) ai.post = midOf(c); }
      }
      ai.idle = !ai.post || ai.until > 0; if (ai.post) ai.wp = ai.post; else if (!ai.wp) ai.wp = midOf(F.goal); return true;
    }
  }
  const to = ahead(b, j.go); if (!to) return false;
  ai.wp = to; ai.run = j.run; return true;
}
/* every frame: the direction to run in and whether to look at the target on the way, or null to stand and fight as usual */
function go(b, tg) {
  const ai = b.ai, c = st(), mine = flagOf(b); if (!ai.wp || (!tg && !ai.idle && !(ai.dodge > G.now()))) return null;
  if (ai.idle && !tg) return { x: 0, z: 0, look: false, still: true };
  if (tg && !ai.run) return null;
  const d = tg ? Math.hypot(tg.pos.x - b.pos.x, tg.pos.z - b.pos.z) : 99;
  if (tg && ai.hunt === tg.id && d < 9) return null;                                      // caught up with the thief: fight
  if (tg && !mine && d < 11 && Math.sin(G.now() * 0.9 + (b.id.charCodeAt(2) || 0) * 2.1) > 0.35) return null;   // now and then a runner stops for a duel
  let dx = ai.wp[0] - b.pos.x, dz = ai.wp[1] - b.pos.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
  const wob = ai.dodge > G.now() ? 1.3 * ai.strafe : tg && !mine ? 0.38 * ai.strafe : 0, cs = Math.cos(wob), sn = Math.sin(wob);
  const x = dx * cs - dz * sn, z = dx * sn + dz * cs;
  // a carrier only shoots at what is roughly ahead, everybody else keeps the enemy in view while running
  const look = !!tg && (!mine || (d < 30 && ((tg.pos.x - b.pos.x) * dx + (tg.pos.z - b.pos.z) * dz) / (d || 1) > 0.25));
  return { x, z, look, still: false };
}

window.VB_CTF = {
  init(g) { G = g; }, on: m => !!(m && m.flags && m.flags.A && m.flags.B),
  fresh, step, out, read, points, rename, flagOf, hud, frame, plan, go, shut,
  start() { msgT = 0; if ($('flagMsg')) $('flagMsg').className = ''; if (set) clear(); },
  dbg: { grid, field, ahead, nearest, midOf, homeField, flagField, get set() { return set; }, get nav() { return nav; }, HOME, CARRIED, DOWN },
};
})();
