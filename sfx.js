/* VIER BRÜDER sounds: real recordings (guns, magazines, bolts, blasts, boots) from sounds/, played through one mixer.
   sounds/index.json lists the files. name_1, name_2 ... are takes of the same sound: play('name') picks one at random.
   A weapon's sounds are found by its sound id (content.js weapons: sound.id):
     shot_<id>_1..  the gun up close      shot_<id>_far  the same gun from a distance
     <id>_out, <id>_in, <id>_bolt         magazine out, magazine in, bolt or slide (see RELOAD)
     loop_<name>                          goes on until it is stopped (see LOOPS)
   A sound that is missing or still loading is simply silent. */
(function () {
'use strict';
const DIR = 'sounds/', MAX = 30;                    // MAX = sounds playing at once
const raw = new Map(), buf = new Map(), takes = new Map(), last = {}, live = [];
let AC = null, bus = null, duck = null, volume = 1, camera = null, names = null, waiting = [];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------------- loading: files are fetched and decoded while the soldiers load, so the first tap already has its sound ---------------- */
const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
let dec = null; try { dec = new Off(1, 1, 44100); } catch (e) {}   // decoding needs no tap, playing does
const loading = fetch(DIR + 'index.json').then(r => r.json()).then(list => {
  names = list;
  for (const n of list) { const k = n.replace(/_\d+$/, ''); if (!takes.has(k)) takes.set(k, []); takes.get(k).push(n); }
  const rank = n => n.startsWith('ui_') ? 0 : /^(rex|tri|sty|lion|beast)_/.test(n) ? 2 : 1;
  const q = list.slice().sort((a, b) => rank(a) - rank(b));   // the menu needs its clicks first, the animals of the Toy Room come last
  let i = 0;
  const next = () => {
    if (i >= q.length) return null;
    const n = q[i++];
    return fetch(DIR + n + '.mp3').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => { raw.set(n, b); decode(n); }).catch(() => {}).then(next);
  };
  return Promise.all([next(), next(), next(), next(), next(), next()]);
}).catch(() => {});
function decode(n) {
  const ac = dec || AC; if (!ac || !raw.has(n)) return;
  const b = raw.get(n); raw.delete(n);
  const done = a => {
    // MP3 adds a little silence at the front: remember where the sound really starts, and where it is loudest
    const d = a.getChannelData(0), sr = a.sampleRate; let pk = 0, at = 0, on = 0;
    for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > pk) { pk = v; at = i; } }
    while (on < d.length && Math.abs(d[on]) < pk * 0.03) on++;
    buf.set(n, { a, on: Math.max(0, on / sr - 0.001), pk: at / sr });
    waiting = waiting.filter(w => { if (w.name !== n) return true; if (AC && performance.now() - w.t < 900) start(n, w.o); return false; });
  };
  try { const p = ac.decodeAudioData(b, done, () => {}); if (p && p.catch) p.catch(() => {}); } catch (e) {}
}

/* ---------------- mixer ---------------- */
function attach(ac) {
  if (AC === ac) return; AC = ac;
  bus = AC.createGain(); bus.gain.value = volume; duck = AC.createGain();
  // a limiter keeps four guns and a rocket loud without crackling
  const lim = AC.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.12;
  const out = AC.createGain(); out.gain.value = 0.88;
  bus.connect(duck); duck.connect(lim); lim.connect(out); out.connect(AC.destination);
  [...raw.keys()].forEach(decode);
}
function pick(name) {
  const t = takes.get(name); if (!t) return null;
  if (t.length === 1) return t[0];
  let k = (Math.random() * t.length) | 0; if (t[k] === last[name]) k = (k + 1) % t.length;
  return (last[name] = t[k]);
}
function stop(s, secs = 0.04) {
  if (s.off) return; s.off = true;
  try { const t = AC.currentTime; s.g.gain.cancelScheduledValues(t); s.g.gain.setTargetAtTime(0, t, secs / 3); s.src.stop(t + secs + 0.02); } catch (e) {}
}
/* o: { v: volume, rate, jit: random pitch change, in: seconds from now, land: true = the loudest moment falls at `in`, pan, lp: low-pass Hz, max: longest seconds, own } */
function start(n, o) {
  const b = buf.get(n); if (!b) return null;
  const s = { src: AC.createBufferSource(), g: AC.createGain(), own: !!o.own, off: false }, rate = (o.rate || 1) * (1 + (Math.random() * 2 - 1) * (o.jit == null ? 0.03 : o.jit));
  s.src.buffer = b.a; s.src.playbackRate.value = rate; s.g.gain.value = o.v;
  let x = s.src;
  if (o.lp && o.lp < 15000) { const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = 0.4; x.connect(f); x = f; }
  x.connect(s.g); x = s.g;
  if (o.pan && AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); x.connect(p); x = p; }
  x.connect(bus);
  let off = b.on, t = AC.currentTime + (o.in || 0);
  if (o.land) { const lead = (b.pk - b.on) / rate, room = o.in || 0; if (lead <= room) t -= lead; else { t = AC.currentTime; off = b.pk - room * rate; } }
  s.src.start(t, Math.max(0, off));
  if (o.max) { s.g.gain.setValueAtTime(o.v, t + o.max * 0.7); s.g.gain.linearRampToValueAtTime(0, t + o.max); s.src.stop(t + o.max + 0.02); }
  s.src.onended = () => { const i = live.indexOf(s); if (i >= 0) live.splice(i, 1); };
  live.push(s);
  if (live.length > MAX) stop(live.find(q => !q.own && !q.off) || live.find(q => !q.off));
  return s;
}
function play(name, o = {}) {
  o.v = o.v == null ? 1 : o.v;
  if (!AC || o.v < 0.008 || volume <= 0 || AC.state === 'closed') return null;
  if (AC.state !== 'running' && !o.wait) return null;   // during a phone call the clock stands still: these would all go off at once afterwards
  const n = pick(name); if (!n) return null;
  if (!buf.has(n)) { if (o.wait) waiting.push({ name: n, o, t: performance.now() }); return null; }
  return start(n, o);
}

/* ---------------- sounds in the world ---------------- */
const falloff = d => 1 / (1 + d * 0.07);
function place(pos) {   // distance and left/right of a point as the camera hears it
  if (!pos || !camera) return { d: 0, pan: 0 };
  const e = camera.matrixWorld.elements, dx = pos.x - camera.position.x, dy = pos.y - camera.position.y, dz = pos.z - camera.position.z, d = Math.hypot(dx, dy, dz);
  return { d, pan: d < 0.5 ? 0 : 0.75 * (dx * e[0] + dy * e[1] + dz * e[2]) / d * Math.min(1, d / 3) };
}
function at(name, pos, v = 1, o = {}) {
  const p = place(pos);
  return play(name, Object.assign({ v: v * falloff(p.d), pan: p.pan, lp: 17000 * Math.exp(-p.d / 40) + 900 }, o));
}
const SAME = { twin: 'pistol' };   // two pistols fire like one
let ownShots = [];
function shot(w, pos) {
  const id = SAME[w.sound.id] || w.sound.id, v = w.sound.v;
  if (!pos) {   // my own gun: full size, and the tail of older shots makes room for the next one
    const s = play('shot_' + id, { v, own: true, jit: 0.02 }); if (!s) return;
    ownShots = ownShots.filter(q => !q.off); ownShots.push(s); while (ownShots.length > 7) stop(ownShots.shift(), 0.12);
    return;
  }
  // someone else's: up close the same crack, farther off it turns into a dull boom that arrives a moment later
  const p = place(pos), far = clamp((p.d - 10) / 28, 0, 1), base = v * falloff(p.d) * 1.1, late = p.d / 340;
  if (far < 1) play('shot_' + id, { v: base * Math.sqrt(1 - far), pan: p.pan, lp: 17000 * Math.exp(-p.d / 30) + 900, in: late, max: 1.2 });
  if (far > 0) play('shot_' + id + '_far', { v: base * Math.sqrt(far) * 1.25, pan: p.pan * 0.8, lp: 9000 * Math.exp(-p.d / 70) + 700, in: late });
}
function boom(pos) {
  const p = place(pos), far = clamp((p.d - 12) / 35, 0, 1), v = 1.5 * falloff(p.d * 0.6), late = p.d / 340;
  if (far < 1) play('boom', { v: v * Math.sqrt(1 - far), pan: p.pan * 0.7, in: late, own: true });
  if (far > 0) play('boom_far', { v: v * Math.sqrt(far) * 1.3, pan: p.pan * 0.7, in: late, own: true });
}

/* ---------------- reloads: [when it lands (0..1 of the reload), sound, volume], timed to the hands ---------------- */
const RELOAD = {
  mag: id => [[0.15, id + '_out', 0.55], [0.4, 'pouch', 0.2], [0.72, id + '_in', 0.7], [0.88, id + '_bolt', 0.7]],
  sniper: id => [[0.15, id + '_out', 0.55], [0.36, 'pouch', 0.2], [0.6, id + '_in', 0.7], [0.86, id + '_bolt', 0.6]],
  shotgun: (id, n) => { const k = clamp(n, 1, 5), L = []; for (let i = 0; i < k; i++) L.push([0.12 + 0.62 * (i + 0.5) / k, 'shell', 0.6]); L.push([0.92, id + '_bolt', 0.75]); return L; },
  lmg: id => [[0.07, id + '_open', 0.6], [0.17, id + '_belt', 0.35], [0.4, 'pouch', 0.2], [0.62, id + '_in', 0.75], [0.73, id + '_belt', 0.5], [0.84, id + '_close', 0.7], [0.96, id + '_bolt', 0.7]],
  launcher: id => [[0.3, 'pouch', 0.3], [0.72, id + '_in', 0.7], [0.88, id + '_bolt', 0.75]],
};
let handling = [];
function cancel() { handling.forEach(s => s && stop(s, 0.05)); handling = []; }   // weapon swapped or soldier down
function reload(w, rounds) {
  cancel();
  const id = w.sound.id;
  for (const [f, n, v] of (RELOAD[id] || RELOAD.mag)(id, rounds)) handling.push(play(n, { v, in: f * w.reload, land: true, own: true, jit: 0.015 }));
}
// guns worked by hand: the bolt or pump after a shot
const CYCLE = { sniper: ['sniper_cycle', 0.24, 0.55], shotgun: ['shotgun_bolt', 0.24, 0.7] };
function cycle(w, pos) {
  const c = CYCLE[w.sound.id]; if (!c) return;
  if (!pos) handling.push(play(c[0], { v: c[2], in: c[1], own: true })); else if (place(pos).d < 14) at(c[0], pos, c[2] * 0.8, { in: c[1] });
}

/* ---------------- bullets passing close and striking near the camera ---------------- */
let snapT = 0;
function bullet(a, b, hitWorld) {
  if (!camera || !AC) return;
  const c = camera.position, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L2 = dx * dx + dy * dy + dz * dz || 1;
  const t = clamp(((c.x - a.x) * dx + (c.y - a.y) * dy + (c.z - a.z) * dz) / L2, 0, 1), q = { x: a.x + dx * t, y: a.y + dy * t, z: a.z + dz * t };
  const d = Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z), now = performance.now();
  if (t > 0.05 && d < 2.6 && Math.sqrt(L2) * t > 5 && now - snapT > 45) { snapT = now; play('snap', { v: 0.55 * (1 - d / 3.4), pan: place(q).pan, jit: 0.12 }); }
  if (hitWorld) chip(b);
}
let chipT = 0;
function chip(p) { const now = performance.now(); if (now - chipT < 40 || place(p).d > 30) return; chipT = now; at('chip', p, 0.42, { jit: 0.1 }); }

/* ---------------- boots ---------------- */
// one step per stride of ground covered; o: { me, stance, ground: sand|hard|snow|grass, air, wet }
function walk(e, dt, o) {
  const sp = e.spd || 0, prone = o.stance === 2;
  if (o.air) { e.sfxAir = Math.max(e.sfxAir || 0, 0) + dt; return; }
  if (e.sfxAir > 0.45 && !o.wet) land(e, o); e.sfxAir = 0;
  if (sp < 0.9 || o.wet) { e.sfxStride = 0.6; return; }
  const stride = prone ? 1.5 : o.stance === 1 ? 1.35 : sp > 6.3 ? 2.25 : 1.85;
  e.sfxStride = (e.sfxStride || 0) + sp * dt / stride;
  if (e.sfxStride < 1) return; e.sfxStride %= 1;
  const v = prone ? 0.1 : o.stance === 1 ? 0.1 : sp > 6.3 ? 0.4 : 0.28, n = prone ? 'crouch' : 'step_' + o.ground;
  if (o.me) play(n, { v: v * 0.8, jit: 0.08, pan: (e.sfxFoot = !e.sfxFoot) ? 0.12 : -0.12 }); else if (place(e.pos).d < 24) at(n, e.pos, v * 1.7, { jit: 0.08 });
}
function land(e, o) {
  if (o.me) { play('land', { v: 0.45 }); play('step_' + o.ground, { v: 0.3 }); } else if (place(e.pos).d < 24) { at('land', e.pos, 0.5); at('step_' + o.ground, e.pos, 0.35); }
}

/* a sound that goes on and on, such as an engine: loop('heli') plays loop_heli.mp3 until stop(). LOOPS = seconds after which the recording repeats */
const LOOPS = { heli: 110240 / 44100 };
function loop(name) {
  const b = AC && AC.state === 'running' && buf.get('loop_' + name); if (!b || !LOOPS[name]) return null;
  const src = AC.createBufferSource(), lp = AC.createBiquadFilter(), g = AC.createGain(), pan = AC.createStereoPanner ? AC.createStereoPanner() : null;
  src.buffer = b.a; src.loop = true; src.loopStart = 0.12; src.loopEnd = 0.12 + LOOPS[name]; lp.type = 'lowpass'; lp.Q.value = 0.3; g.gain.value = 0;
  src.connect(lp); lp.connect(g); if (pan) { g.connect(pan); pan.connect(bus); } else g.connect(bus); src.start(0, 0.12); let off = false;
  return {
    set(pos, v, rate = 1, inside = false) {   // call it every frame
      if (off) return; const t = AC.currentTime, p = place(pos), k = 0.06;
      g.gain.setTargetAtTime(v * (inside ? 1 : falloff(p.d)), t, k); lp.frequency.setTargetAtTime(inside ? 5200 : 15000 * Math.exp(-p.d / 32) + 500, t, k); src.playbackRate.setTargetAtTime(rate, t, k); if (pan) pan.pan.setTargetAtTime(inside ? 0 : clamp(p.pan, -1, 1), t, k);
    },
    stop() { if (off) return; off = true; const t = AC.currentTime; g.gain.setTargetAtTime(0, t, 0.08); src.stop(t + 0.5); },
  };
}

/* ---------------- menu: every button clicks like a safety catch ---------------- */
const GO = '#startBtn,#practiceBtn,#joinBtn', BACK = '#pauseBtn,#leaveBtn,#backBtn,#resumeBtn,[data-back]';
let clickT = 0;
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('button,summary,select,label.set input[type=checkbox]'); if (!b || b.disabled || b.closest('[data-b]') || performance.now() - clickT < 150) return;
  clickT = performance.now();
  if (b.matches(GO)) play('ui_go', { v: 0.45, wait: true, own: true, jit: 0 }); else play(b.matches(BACK) ? 'ui_back' : 'ui_tap', { v: 0.32, wait: true, own: true });
}, true);

window.VB_SFX = {
  attach, play, at, loop, shot, boom, reload, cycle, cancel, bullet, chip, walk, loading, RELOAD,
  use(cam) { camera = cam; },
  setVolume(v) { volume = v; if (bus) bus.gain.setTargetAtTime(v, AC.currentTime, 0.03); },
  talk(on) { if (duck) duck.gain.setTargetAtTime(on ? 0.5 : 1, AC.currentTime, on ? 0.05 : 0.25); },   // guns drop back while a squad mate is talking
  debug: { buf, live, takes, get names() { return names; } },
};
})();
