/* VIER BRÜDER menu music: music/menu.mp3, one track for the title tap and the lobby.
   It starts with the tap that leaves the title screen, plays its opening once, then loops until a match starts, and starts over back in the lobby.
   Another track: replace music/menu.mp3 and set LOOP to where its loop starts and ends (seconds after its first sound). */
(function () {
'use strict';
const SRC = 'music/menu.mp3', LOOP = [10.6669, 80.0003];   // the file repeats itself around both points, so the jump can't be heard
let AC = null, out = null, talk = null, file = null, net = null, buf = null, job = null, first = 0;
let want = false, drop = false, src = null, vol = 0.7, at = 0, t0 = 0, busy = 1, tries = 0;
const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;

/* ---------------- loading: fetched and unpacked while the title screen is up, so the tap already has its music ---------------- */
function get() {   // a download that broke off is tried again
  return net = net || fetch(SRC).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => { file = b; }).catch(e => { net = null; throw e; });
}
function load() {   // unpacked it takes about 30 MB, so a match lets go of it and the lobby unpacks it again
  if (buf) return Promise.resolve();
  return job = job || get().then(() => new Promise((yes, no) => {
    if (drop) return no();   // a match began meanwhile
    const ac = AC || new Off(1, 1, 48000), p = ac.decodeAudioData(file.slice(0), yes, no); if (p && p.catch) p.catch(no);
  })).then(a => {
    const d = a.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < 0.02) i++;   // MP3 adds a little silence at the front
    first = i < d.length ? i / a.sampleRate : 0; job = null; if (!drop) buf = a; if (want) begin();
  }).catch(() => { job = null; if (want && tries++ < 5) setTimeout(() => { if (want) load(); }, 4000); });
}
const ready = load();

/* ---------------- playing ---------------- */
function attach(ac) {
  if (AC === ac) return; AC = ac;
  out = AC.createGain(); out.gain.value = vol; talk = AC.createGain(); out.connect(talk); talk.connect(AC.destination);
}
function begin() {   // from `at` seconds into the track
  if (src || !AC || !buf || document.hidden) return;
  const s = AC.createBufferSource(), g = AC.createGain(), now = AC.currentTime;
  s.buffer = buf; s.loop = true; s.loopStart = first + LOOP[0]; s.loopEnd = first + LOOP[1];
  g.gain.value = at ? 0 : 1; if (at) g.gain.linearRampToValueAtTime(1, now + 0.6);
  s.connect(g); g.connect(out); s.start(now, first + at); s.fade = g.gain; src = s; t0 = now - at;
}
function end(secs) {
  if (!src) return;
  const s = src, now = AC.currentTime; src = null;
  at = now - t0; if (at > LOOP[1]) at = LOOP[0] + (at - LOOP[0]) % (LOOP[1] - LOOP[0]);
  try { s.fade.cancelScheduledValues(now); s.fade.setTargetAtTime(0, now, secs / 4); s.stop(now + secs * 1.6); } catch (e) {}
}
function play() { if (want) return; want = true; drop = false; at = tries = 0; if (buf) begin(); else load(); }
function stop(secs = 1.6) {
  drop = true; buf = null; if (!want) return; want = false;
  end(src && AC.currentTime - t0 < 0.1 ? 0.02 : secs);   // straight from the title into a match: not a sound
}
// the music never plays on behind another app
document.addEventListener('visibilitychange', () => { if (!want) return; if (document.hidden) end(0.05); else { wake(); begin(); } });
// phones only let sound start when the finger comes up, and stop it for calls: every tap makes sure it runs
function wake() { if (AC && AC.state !== 'running' && AC.state !== 'closed') { const p = AC.resume(); if (p && p.catch) p.catch(() => {}); } }
for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, wake, true);
// squad voice in the lobby: the music drops back while somebody talks, and a little while my own microphone is on
setInterval(() => {
  if (!src || !talk) return;
  const V = window.VB_VOICE, k = !V ? 1 : V.heard() ? 0.25 : V.presence().vc === 2 ? 0.5 : 1;
  if (k !== busy) { busy = k; talk.gain.setTargetAtTime(k, AC.currentTime, k < 1 ? 0.06 : 0.4); }
}, 120);

window.VB_MUSIC = {
  ready, attach, play, stop,
  setVolume(v) { vol = v; if (out) out.gain.setTargetAtTime(v, AC.currentTime, 0.03); },
  debug: { get src() { return src; }, get buf() { return buf; }, get first() { return first; }, get want() { return want; }, get at() { return src ? AC.currentTime - t0 : at; }, get gain() { return talk ? talk.gain.value * out.gain.value : 0; }, LOOP },
};
})();
