/* VIER BRÜDER: squad voice chat.
   Voice travels straight from phone to phone (WebRTC, always encrypted). The game's public relay only carries the
   short set-up messages, and those are locked with a key made from the squad voice code, so nobody outside the squad
   can read them, join in or listen. When two phones can't reach each other directly (some mobile networks), their
   voice goes over the relay instead, locked with the same key.
   Who hears whom is decided in one place, route(): lobby = everyone, free for all = nearby players or everyone
   (picked in the menu), Team Deathmatch = your own team only. A voice that shouldn't be heard is not sent at all.
   The code never goes into the game files: the repository is public. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const now = () => performance.now() / 1000;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const enc = new TextEncoder(), dec = new TextDecoder();

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // no 0/O, 1/I/L, so a code can be read out loud
const CODE_LEN = 10;                                   // about 49 bits, slowed down further by PBKDF2
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const CONNECT_SECS = 9, RETRY = [12, 30, 60, 120];     // direct link: give up after 9 s, try again later while on the relay
const RELAY_RATE = 12000, RELAY_FRAME = 960;           // relay voice: 12 kHz, 80 ms packets, 4-bit ADPCM (about 6 kB/s while talking)

const supported = !!(window.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.crypto && crypto.subtle);
let host = null, net = null, AC = null;
let key = null, tag = '', code = '';
let mic = false, opening = null, stream = null, track = null, err = '', note = '';
let volume = 1, bus = null, micAn = null, micSrc = null, tapNode = null, tapBusy = false;
const links = new Map(), muted = new Set(), seqSeen = new Map();
let seq = 0, relaySeq = 0, scene = null;

/* ---------------- squad code and encryption ---------------- */
function cleanCode(s) {
  const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === CODE_LEN && [...c].every(x => ALPHABET.includes(x)) ? c : '';
}
const showCode = c => c.slice(0, 5) + '-' + c.slice(5);
function newCode() {
  let out = ''; const b = new Uint8Array(1), top = 256 - 256 % ALPHABET.length;
  while (out.length < CODE_LEN) { crypto.getRandomValues(b); if (b[0] < top) out += ALPHABET[b[0] % ALPHABET.length]; }
  return out;
}
async function setCode(c) {
  const raw = await crypto.subtle.importKey('raw', enc.encode(c), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 300000, salt: enc.encode('vierbruder-voice|' + (window.VB_SQUAD || 'open')) }, raw, 512));
  const k = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  for (const L of [...links.values()]) dropLink(L);
  key = k; code = c; host.store.set('voiceCode', c);
  tag = [...bits.slice(32, 36)].map(x => x.toString(16).padStart(2, '0')).join('');   // lets phones see whether they share a code
  changed();
}
async function seal(bytes, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, bytes));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
}
async function unseal(bytes, aad) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: enc.encode(aad) }, key, bytes.slice(12)));
}

/* ---------------- who hears whom ---------------- */
// key: 'lobby' or the match; returns how loud (0..1), whether to send at all, and whether the voice has a direction
function route(me, p, R) {
  const off = { g: 0, send: false, dir: false }, full = { g: 1, send: true, dir: false };
  if (!me || !p || me.key !== p.key) return off;
  if (me.key === 'lobby') return full;
  if (me.mode === 'team') return me.team === p.team ? full : off;
  if (me.rule === 'all') return full;
  if (!me.pos || !p.pos) return off;
  const d = Math.hypot(me.pos[0] - p.pos[0], me.pos[1] - p.pos[1], me.pos[2] - p.pos[2]);
  const near = R.voiceNear || 4, far = R.voiceFar || 30;
  return { g: d <= near ? 1 : Math.pow(clamp(1 - (d - near) / (far - near), 0, 1), 1.6), send: d < far + 3, dir: true };
}

/* ---------------- set-up messages over the relay ---------------- */
let outQ = Promise.resolve(), inQ = Promise.resolve();
function post(to, o) {
  if (!net || !key) return;
  const n = net; o.f = n.id; o.q = ++seq;
  outQ = outQ.then(async () => n.send('s/' + to, await seal(enc.encode(JSON.stringify(o)), 's>' + to))).catch(() => {});
}
function onMessage(kind, id, bytes) {
  if (!key) return;
  if (kind === 'a') { relayIn(id, bytes); return; }
  inQ = inQ.then(async () => {
    let o; try { o = JSON.parse(dec.decode(await unseal(bytes, 's>' + net.id))); } catch (e) { return; }   // not from our squad
    if (typeof o.f !== 'string' || !(o.q > (seqSeen.get(o.f) || 0))) return;                             // repeated or old
    seqSeen.set(o.f, o.q);
    await onSignal(o);
  }).catch(e => { if (window.VB_VOICE_LOG) console.log('voice signal', e.message); });
}
async function onSignal(o) {
  const L = links.get(o.f) || addLink(o.f);
  if (o.t === 'offer') {
    closePc(L); L.cid = String(o.c); const pc = makePc(L);
    await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
    if (L.pc !== pc) return;
    const tr = pc.getTransceivers()[0]; tr.direction = 'sendrecv'; L.sender = tr.sender;
    await pc.setLocalDescription(await pc.createAnswer());
    post(L.id, { t: 'answer', c: L.cid, sdp: tune(pc.localDescription.sdp) });
  } else if (o.t === 'answer') {
    if (o.c === L.cid && L.pc && L.pc.signalingState === 'have-local-offer') { await L.pc.setRemoteDescription({ type: 'answer', sdp: o.sdp }); }
  } else if (o.t === 'ice') {
    if (o.c !== L.cid || !L.pc || !Array.isArray(o.ice)) return;
    for (const c of o.ice) { try { await L.pc.addIceCandidate(c); } catch (e) {} }
  } else if (o.t === 'relay') {          // the other phone gave up on the direct link for now
    closePc(L); L.relay = true;
    if (offers(L) && !(L.nextTry > now())) L.nextTry = now() + backoff(L);
  } else if (o.t === 'redo') {           // the direct link dropped on their side: make a new one
    closePc(L); L.relay = true; if (offers(L)) L.nextTry = 0;
  }
}
// speech settings for the other side: no data while silent, small error correction, 28 kbit/s
const tune = sdp => sdp.replace(/(a=fmtp:\d+ [^\r\n]*minptime=[^\r\n]*)/, m => m.replace(/;?(usedtx|useinbandfec|maxaveragebitrate|stereo)=\d+/g, '') + ';usedtx=1;useinbandfec=1;maxaveragebitrate=28000');

/* ---------------- one link per squad mate ---------------- */
const offers = L => net && net.id < L.id;     // the lower id starts the call, so both never start at once
const backoff = L => RETRY[Math.min(L.fails, RETRY.length - 1)];
function addLink(id) {
  const L = { id, pc: null, cid: '', sender: null, sent: null, up: false, relay: false, fails: 0, nextTry: 0, t0: now(), seen: now(), r: { g: 0, send: false, dir: false }, lvl: 0, talkT: 0 };
  links.set(id, L); return L;
}
function makePc(L) {
  const pc = new RTCPeerConnection({ iceServers: window.VB_ICE || ICE, bundlePolicy: 'max-bundle', iceTransportPolicy: window.VB_ICE_POLICY || 'all' });
  L.pc = pc; L.t0 = now(); L.up = false; L.sent = null; L.sender = null; L.sq = Promise.resolve();
  let batch = [], timer = 0;
  pc.onicecandidate = e => {
    if (L.pc !== pc || !e.candidate) return;
    batch.push(e.candidate.toJSON());
    if (!timer) timer = setTimeout(() => { timer = 0; const b = batch; batch = []; if (L.pc === pc) post(L.id, { t: 'ice', c: L.cid, ice: b }); }, 120);
  };
  pc.ontrack = e => { if (L.pc === pc) { L.inTrack = e.track; L.src = null; } };
  pc.onconnectionstatechange = () => {
    if (L.pc !== pc) return;
    const s = pc.connectionState;
    if (s === 'connected') { L.up = true; L.relay = false; L.fails = 0; L.badT = 0; }
    else if (s === 'disconnected') L.badT = now();
    else if (s === 'failed') linkFailed(L);
  };
  return pc;
}
async function call(L) {
  L.cid = Math.random().toString(36).slice(2, 10);
  const pc = makePc(L);
  try {
    L.sender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
    await pc.setLocalDescription(await pc.createOffer());
    if (L.pc === pc) post(L.id, { t: 'offer', c: L.cid, sdp: tune(pc.localDescription.sdp) });
  } catch (e) { if (L.pc === pc) linkFailed(L); }
}
function closePc(L) {
  const pc = L.pc; L.pc = null; L.up = false; L.sender = null; L.sent = null; L.badT = 0; L.inTrack = null;
  if (L.src) { try { L.src.disconnect(); } catch (e) {} L.src = null; }
  if (L.el) { L.el.srcObject = null; L.el = null; }
  if (pc) { pc.onicecandidate = pc.ontrack = pc.onconnectionstatechange = null; try { pc.close(); } catch (e) {} }
}
function linkFailed(L) {
  const wasUp = L.up; closePc(L); L.relay = true; L.t0 = now();
  if (wasUp) { L.fails = 0; if (offers(L)) L.nextTry = now() + 0.4; else post(L.id, { t: 'redo' }); }
  else { if (offers(L)) L.nextTry = now() + backoff(L); L.fails++; post(L.id, { t: 'relay' }); }
}
function dropLink(L) {
  closePc(L); links.delete(L.id); muted.delete(L.id);
  for (const n of [L.in, L.an, L.flat, L.pan, L.spat]) if (n) { try { n.disconnect(); } catch (e) {} }
}

/* ---------------- sound graph ---------------- */
function audioReady() {
  if (!AC) { AC = host.ac(); if (!AC) return false; }
  if (!bus) {
    bus = AC.createGain(); bus.gain.value = volume * 1.4;
    const lim = AC.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = 0.003; lim.release.value = 0.2;
    bus.connect(lim); lim.connect(AC.destination);
  }
  return true;
}
function graph(L) {
  if (L.in) return;
  L.in = AC.createGain(); L.an = AC.createAnalyser(); L.an.fftSize = 512; L.in.connect(L.an);
  L.flat = AC.createGain(); L.flat.gain.value = 0; L.in.connect(L.flat); L.flat.connect(bus);
  // the listener stays at the origin looking down -Z: positions are given relative to the camera. Loudness is ours (rolloff 0)
  L.pan = AC.createPanner(); L.pan.panningModel = 'HRTF'; L.pan.rolloffFactor = 0;
  L.spat = AC.createGain(); L.spat.gain.value = 0; L.in.connect(L.pan); L.pan.connect(L.spat); L.spat.connect(bus);
}
function wire(L) {
  if (!L.inTrack || L.src) return;
  graph(L);
  const ms = new MediaStream([L.inTrack]);
  // Chrome only pulls a remote voice into Web Audio while a media element plays it too, so a muted one runs alongside
  L.el = new Audio(); L.el.muted = true; L.el.srcObject = ms; const p = L.el.play(); if (p && p.catch) p.catch(() => {});
  L.src = AC.createMediaStreamSource(ms); L.src.connect(L.in);
}
const buf = new Uint8Array(512);
function level(an) {
  if (!an) return 0;
  an.getByteTimeDomainData(buf); let s = 0;
  for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; s += v * v; }
  return Math.sqrt(s / buf.length);
}
const TALK = 0.012;

/* ---------------- microphone ---------------- */
// iPhone: tells the system what the page is doing, so voices play from the loudspeaker and ignore the silent switch
function session(type) { try { if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type; } catch (e) {} }
const micLive = () => mic && !!track && track.readyState === 'live' && !document.hidden;
async function openMic() {
  if (opening) return opening;
  opening = (async () => {
    session('play-and-record');
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
    if (!mic) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s; track = s.getAudioTracks()[0];
    track.onended = () => { if (track && track.readyState === 'ended') { closeMic(); if (mic && !document.hidden) setMic(true); } };
    if (audioReady()) { micSrc = AC.createMediaStreamSource(stream); micAn = AC.createAnalyser(); micAn.fftSize = 512; micSrc.connect(micAn); if (AC.state !== 'running') AC.resume().catch(() => {}); }
  })();
  try { await opening; } finally { opening = null; }
}
function closeMic() {
  if (tapNode) { try { tapNode.port.onmessage = null; tapNode.disconnect(); } catch (e) {} tapNode = null; }
  if (micSrc) { try { micSrc.disconnect(); } catch (e) {} micSrc = null; micAn = null; }
  if (stream) stream.getTracks().forEach(t => { t.onended = null; t.stop(); });
  stream = null; track = null;
  for (const L of links.values()) applySend(L);
}
async function setMic(on) {
  if (!supported || !key) return;
  mic = on; err = '';
  if (!on) {
    if (track) track.enabled = false;
    // in a match the microphone stays reserved (silent) so unmuting is instant; in the lobby it is let go completely
    if (!scene || scene.key === 'lobby') { closeMic(); session('playback'); }
  } else if (!track || track.readyState !== 'live') {
    changed();
    try { await openMic(); } catch (e) {
      mic = false; closeMic(); session('playback');
      err = e.name === 'NotAllowedError' || e.name === 'SecurityError' ? 'The phone blocked the microphone. Allow the microphone for this site in your browser settings, then tap again.'
        : e.name === 'NotFoundError' ? 'No microphone found on this device.'
        : 'The microphone could not start. Another app may be using it. Close it and tap again.';
    }
  }
  tick(); changed();
}
function applySend(L) {
  if (!L.sender) return;
  const want = L.r.send && micLive() ? track : null;
  if (L.sent === want) return;
  L.sent = want; const s = L.sender;
  L.sq = L.sq.then(() => s.replaceTrack(want)).catch(() => {});
}

/* ---------------- fallback: voice over the relay ---------------- */
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
function adpcmStep(st, n) {
  const s = STEP[st.i]; let d = s >> 3;
  if (n & 4) d += s; if (n & 2) d += s >> 1; if (n & 1) d += s >> 2;
  st.p = clamp(st.p + (n & 8 ? -d : d), -32768, 32767); st.i = clamp(st.i + IDX[n & 7], 0, 88); return st.p;
}
const encSt = { p: 0, i: 0 };
function adpcmEncode(f) {   // 3 bytes of state, then two samples per byte, so a lost packet never spoils the next one
  const out = new Uint8Array(3 + (f.length >> 1)); new DataView(out.buffer).setInt16(0, encSt.p); out[2] = encSt.i;
  for (let k = 0; k < f.length; k++) {
    const s = STEP[encSt.i]; let d = Math.round(clamp(f[k], -1, 1) * 32767) - encSt.p, n = 0;
    if (d < 0) { n = 8; d = -d; } if (d >= s) { n |= 4; d -= s; } if (d >= s >> 1) { n |= 2; d -= s >> 1; } if (d >= s >> 2) n |= 1;
    adpcmStep(encSt, n); out[3 + (k >> 1)] |= k & 1 ? n << 4 : n;
  }
  return out;
}
function adpcmDecode(b) {
  const st = { p: new DataView(b.buffer, b.byteOffset).getInt16(0), i: clamp(b[2], 0, 88) }, f = new Float32Array((b.length - 3) * 2);
  for (let k = 0; k < f.length; k++) f[k] = adpcmStep(st, k & 1 ? b[3 + (k >> 1)] >> 4 : b[3 + (k >> 1)] & 15) / 32768;
  return f;
}
// the microphone tap for the relay only exists while some link needs it
async function tapMic(need) {
  if (!need || !micSrc) { if (tapNode) { try { micSrc && micSrc.disconnect(tapNode.lp); tapNode.disconnect(); } catch (e) {} tapNode.port.onmessage = null; tapNode = null; } return; }
  if (tapNode || tapBusy || !AC.audioWorklet || now() < (tapMic.retry || 0)) return;
  tapBusy = true;
  try {
    if (!tapMic.loaded) { await AC.audioWorklet.addModule('voice-worklet.js'); tapMic.loaded = true; }
    if (!micSrc) return;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = RELAY_RATE * 0.45;
    const n = new AudioWorkletNode(AC, 'vb-tap', { processorOptions: { rate: RELAY_RATE, frame: RELAY_FRAME } });
    const zero = AC.createGain(); zero.gain.value = 0;      // a node only runs when it leads to the speakers
    micSrc.connect(lp); lp.connect(n); n.connect(zero); zero.connect(AC.destination);
    n.lp = lp; n.port.onmessage = e => relayOut(e.data); tapNode = n;
  } catch (e) { tapMic.retry = now() + 10; } finally { tapBusy = false; }
}
let hang = 0, relayQ = Promise.resolve();
function relayOut(f) {
  if (!micLive() || !net || !key) return;
  const to = []; for (const L of links.values()) if (L.relay && !L.up && L.r.send) to.push(L.id);
  if (!to.length) return;
  let s = 0; for (let k = 0; k < f.length; k++) s += f[k] * f[k];
  if (Math.sqrt(s / f.length) > TALK * 0.6) hang = 6; else if (--hang < 0) return;   // send only while someone is talking
  const head = enc.encode(JSON.stringify({ q: ++relaySeq, to })), body = adpcmEncode(f);
  const msg = new Uint8Array(1 + head.length + body.length); msg[0] = head.length; msg.set(head, 1); msg.set(body, 1 + head.length);
  const n = net; relayQ = relayQ.then(async () => n.send('a/' + n.id, await seal(msg, 'a<' + n.id))).catch(() => {});
}
async function relayIn(id, bytes) {
  const L = links.get(id); if (!L || !net) return;
  let b; try { b = await unseal(bytes, 'a<' + id); } catch (e) { return; }
  let h; try { h = JSON.parse(dec.decode(b.subarray(1, 1 + b[0]))); } catch (e) { return; }
  if (!Array.isArray(h.to) || !h.to.includes(net.id) || !(h.q > (L.aq || 0)) || !L.r.send || !audioReady()) return;
  L.aq = h.q; graph(L);
  const f = adpcmDecode(b.subarray(1 + b[0])); if (!f.length) return;
  const ab = AC.createBuffer(1, f.length, RELAY_RATE); ab.copyToChannel(f, 0);
  const t = AC.currentTime; if (!(L.playT > t)) L.playT = t + 0.14;   // a small head start hides uneven arrival
  if (L.playT > t + 0.8) return;                                      // too far behind: skip instead of lagging
  const src = AC.createBufferSource(); src.buffer = ab; src.connect(L.in); src.start(L.playT); L.playT += ab.duration;
}

/* ---------------- heartbeat ---------------- */
function tick() {
  if (!host) return;
  scene = host.scene();
  const t = now(), live = key && net;
  if (track) track.enabled = mic && !document.hidden;
  if (!mic && stream && scene.key === 'lobby' && !opening) { closeMic(); session('playback'); }   // muted in the match, now back in the lobby
  let relays = false, selfTalk = false;
  if (live) {
    for (const p of scene.peers) if (p.vk === tag && p.vc) { const L = links.get(p.id) || addLink(p.id); L.seen = t; L.p = p; }
    const ok = audioReady();
    for (const L of [...links.values()]) {
      if (t - L.seen > 20) { dropLink(L); continue; }
      const here = L.p && t - L.seen < 3;
      L.r = here ? route(scene, L.p, host.rules) : { g: 0, send: false, dir: false };
      if (!L.pc && offers(L) && t >= L.nextTry && here) call(L);
      else if (L.pc && !L.up && t - L.t0 > CONNECT_SECS) linkFailed(L);
      else if (L.up && L.badT && L.pc.connectionState === 'disconnected' && t - L.badT > 5) linkFailed(L);
      else if (!L.pc && !L.asked && !offers(L) && here && t - L.t0 > 2.5) { L.asked = true; post(L.id, { t: 'redo' }); }   // they may still hold an old link to us
      else if (!L.pc && !L.relay && !offers(L) && t - L.t0 > CONNECT_SECS + 5) { L.relay = true; post(L.id, { t: 'relay' }); }
      applySend(L);
      if (L.relay && !L.up) relays = true;
      if (!ok) continue;
      wire(L);
      if (L.in) {
        const g = muted.has(L.id) ? 0 : L.r.g, c = AC.currentTime, rel = L.p && L.p.rel;
        L.flat.gain.setTargetAtTime(L.r.dir ? 0 : g, c, 0.07); L.spat.gain.setTargetAtTime(L.r.dir ? g : 0, c, 0.07);
        if (L.r.dir && rel) { if (L.pan.positionX) { L.pan.positionX.setTargetAtTime(rel[0], c, 0.05); L.pan.positionY.setTargetAtTime(rel[1], c, 0.05); L.pan.positionZ.setTargetAtTime(rel[2], c, 0.05); } else L.pan.setPosition(rel[0], rel[1], rel[2]); }
        L.lvl = level(L.an); if (L.lvl > TALK && g > 0.02) L.talkT = t + 0.35;
      }
    }
    if (micLive() && level(micAn) > TALK) tick.selfT = t + 0.35;
    selfTalk = micLive() && tick.selfT > t;
    if (scene.peers.some(p => p.vc === 2) && !stream && !opening) session('playback');
  } else for (const L of [...links.values()]) dropLink(L);
  if (net) net.relay(relays);
  tapMic(relays && micLive());
  paint(t, selfTalk);
}

/* ---------------- what the player sees ---------------- */
const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.8" y="2.6" width="6.4" height="11.4" rx="3.2" fill="currentColor" stroke="none"/><path d="M5.4 11.2a6.6 6.6 0 0 0 13.2 0M12 17.8v3.4M8.6 21.2h6.8"/><path class="slash" d="M4 3.6 20 20.4"/></svg>';
function peerState(p) {
  if (!supported || !key || !p.vc) return '';
  if (p.vk !== tag) return 'diff';
  if (muted.has(p.id)) return 'muted';
  const L = links.get(p.id), t = now();
  return p.vc !== 2 ? 'off' : L && L.talkT > t ? 'talk' : L && (L.up || L.relay) ? 'on' : 'wait';
}
const LABEL = { off: 'mic off', on: 'mic on', talk: 'talking', wait: 'connecting', muted: 'muted by you', diff: 'other voice code' };
// the little microphone behind a squad mate's name in the lobby; tap it to mute that player on this phone only
function badge(id) {
  const p = scene && scene.peers.find(x => x.id === id), s = p ? peerState(p) : '';
  return s ? `<button class="vb" data-vp="${esc(id)}" data-s="${s === 'talk' ? 'on' : s}" title="${LABEL[s]}" aria-label="${LABEL[s]}. Tap to mute or unmute">${MIC}</button>` : '';
}
const selfBadge = () => supported && key ? `<span class="vb self" data-s="${micLive() ? 'on' : 'off'}">${MIC}</span>` : '';
const cache = {};
function set(id, prop, v) { const k = id + prop; if (cache[k] === v) return; cache[k] = v; const e = $(id); if (!e) return; if (prop === 'html') e.innerHTML = v; else if (prop === 'text') e.textContent = v; else if (prop === 'hide') e.classList.toggle('hide', v); else e.setAttribute(prop, v); }
function paint(t, selfTalk) {
  const ready = !!(supported && key && net);
  document.querySelectorAll('.vb').forEach(b => {
    if (b.classList.contains('self')) { b.classList.toggle('talk', selfTalk); return; }
    const L = links.get(b.dataset.vp); b.classList.toggle('talk', !!L && L.talkT > t && !muted.has(L.id));
  });
  // lobby panel
  const setup = supported && host.online(), others = scene.peers;
  set('vcMain', 'hide', !setup); set('vcMic', 'data-s', opening ? 'wait' : mic ? 'on' : 'off'); set('vcMic', 'aria-pressed', String(mic));
  const mb = $('vcMic'); if (mb) mb.classList.toggle('talk', selfTalk);
  set('vcMicT', 'text', opening ? 'Asking for the microphone…' : mic ? 'Mic is on. Tap to turn off' : 'Turn on mic');
  const has = others.find(p => p.vc && p.vk), diff = others.filter(p => p.vc && p.vk && p.vk !== tag);
  let msg = err || note;
  if (!msg) {
    if (!supported) msg = 'This browser has no voice chat. Use Chrome on Android or Safari on iPhone.';
    else if (!host.online()) msg = net === null && host.room() ? 'Voice chat works in the link version of the game.' : 'Voice starts when the game is online.';
    else if (!key) msg = '';
    else if (diff.length) msg = diff.map(p => p.n).join(' and ') + (diff.length > 1 ? ' have' : ' has') + ' a different voice code. Send your code, or enter theirs, so everyone has the same one.';
    else {
      const wait = others.filter(p => peerState(p) === 'wait').map(p => p.n);
      msg = wait.length ? 'Connecting to ' + wait.join(' and ') + '…' : mic ? 'Everyone in the lobby can hear you. Tap a microphone in the list to mute that player.' : 'You can hear the others. They can’t hear you until you turn your mic on.';
    }
  }
  set('vcMsg', 'text', msg); set('vcMsg', 'data-bad', String(!!err || (!!key && diff.length > 0)));
  set('vcHave', 'hide', !setup || !key || editing); set('vcCode', 'text', code ? showCode(code) : '');
  set('vcSetup', 'hide', !setup || (!!key && !editing));
  set('vcAsk', 'text', has && !key ? has.n + ' already has the squad voice code. Open the voice link they send you, or type the code here once.' : 'Voice is locked to your squad with a code. One of you makes it and sends it. The others open that link or type the code once.');
  set('vcCancel', 'hide', !(key && editing));
  // the button at the top of the lobby
  const st = opening ? 'wait' : mic ? 'on' : 'off'; set('micTop', 'hide', !setup); set('micTop', 'data-s', st); set('micTopT', 'text', !key ? 'Squad voice' : mic ? 'Mic on' : 'Mic off');
  const tb = $('micTop'); if (tb) tb.classList.toggle('talk', selfTalk);
  // while playing (practice too): microphone button and who is talking
  set('micBtn', 'hide', !ready); set('micBtn', 'data-s', st);
  const hb = $('micBtn'); if (hb) hb.classList.toggle('talk', selfTalk);
  set('talk', 'html', ready ? others.filter(p => { const L = links.get(p.id); return L && L.talkT > t && !muted.has(p.id); }).map(p => `<div>${MIC}<span>${esc(p.n)}</span></div>`).join('') : '');
  set('pauseVoice', 'hide', !ready);
  set('pauseMicT', 'text', mic ? 'Mic on' : 'Mic off'); set('pauseMic', 'data-s', mic ? 'on' : 'off');
  set('pausePeers', 'html', others.filter(p => p.vc && p.vk === tag && p.key === scene.key).map(p => `<button class="pill" data-vp="${esc(p.id)}">${muted.has(p.id) ? 'Unmute' : 'Mute'} ${esc(p.n)}</button>`).join(''));
}
let editing = false;
function changed() { if (host) { host.changed(); } }
function say(s, secs = 6) { note = s; clearTimeout(say.t); say.t = setTimeout(() => { note = ''; }, secs * 1000); }
function toggleMute(id) { if (muted.has(id)) muted.delete(id); else muted.add(id); tick(); changed(); }
function toggle() { if (key) return setMic(!mic); editing = false; const i = $('vcIn'); if (i) i.focus(); }
async function make() { editing = false; await setCode(newCode()); say('Code made. Tap Send to squad so the others get it.', 12); tick(); }
async function use(v) {
  const c = cleanCode(v);
  if (!c) { err = 'That code doesn’t look right. It has 10 letters and numbers, like ' + showCode('KRAB7Q2MFX') + '.'; tick(); return; }
  err = ''; editing = false; await setCode(c); say('Voice code saved on this phone.'); tick();
}
async function share() {
  const url = location.origin + location.pathname + '#voice=' + code;
  const text = 'VIER BRÜDER voice chat: open this link once on your phone, then tap Turn on mic. If you play from the home screen icon, type this code in the game: ' + showCode(code);
  try { if (navigator.share) { await navigator.share({ title: 'VIER BRÜDER', text, url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text + '\n' + url); say('Copied. Paste it to your squad.'); } catch (e) { say('Tell your squad this code: ' + showCode(code), 20); }
  tick();
}

/* ---------------- start ---------------- */
function init(h) {
  host = h; volume = clamp(+h.store.get('voiceVol', 1) || 0, 0, 2);
  const on = (id, ev, f) => { const e = $(id); if (e) e.addEventListener(ev, f); };
  on('vcMic', 'click', async () => { if (!key && !scene.peers.some(p => p.vc && p.vk)) await make(); toggle(); });
  on('micBtn', 'click', e => { e.currentTarget.blur(); toggle(); }); on('pauseMic', 'click', toggle);   // blur: Space means jump, not this button again
  on('micTop', 'click', () => { if (key) return toggle(); $('voice').scrollIntoView({ block: 'center', behavior: 'smooth' }); });
  on('vcMake', 'click', make); on('vcSend', 'click', share);
  on('vcChange', 'click', () => { editing = true; tick(); }); on('vcCancel', 'click', () => { editing = false; err = ''; tick(); });
  on('vcUse', 'click', () => use($('vcIn').value)); on('vcIn', 'keydown', e => { if (e.key === 'Enter') use(e.target.value); });
  on('vcVol', 'input', e => { volume = +e.target.value; h.store.set('voiceVol', volume); if (bus) bus.gain.value = volume * 1.4; });
  if ($('vcVol')) $('vcVol').value = volume;
  for (const id of ['lobbyList', 'pausePeers']) on(id, 'click', e => { const b = e.target.closest('[data-vp]'); if (b) toggleMute(b.dataset.vp); });
  // a voice link carries the code after the #, which browsers never send to any server; it is saved and wiped from the address
  const fromLink = cleanCode((/[#&]voice=([^&]+)/.exec(location.hash) || [])[1]);
  if (fromLink) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  const c = fromLink || cleanCode(h.store.get('voiceCode', ''));
  if (supported && c) setCode(c).then(() => { if (fromLink) say('Voice code saved on this phone. Tap Turn on mic to talk.', 12); });
  // leaving the app silences the microphone at once; coming back picks it up again
  document.addEventListener('visibilitychange', () => {
    tick(); if (!document.hidden && mic && (!track || track.readyState !== 'live')) setMic(true);
  });
  addEventListener('pagehide', () => closeMic());
  addEventListener('pointerdown', () => { if (AC && AC.state !== 'running' && AC.state !== 'closed') AC.resume().catch(() => {}); }, true);
  setInterval(tick, 100);
}
window.VB_VOICE = {
  init, toggle, badge, selfBadge, route,
  heard: () => { const t = now(); for (const L of links.values()) if (L.talkT > t && !muted.has(L.id)) return true; return false; },   // is anyone talking to me right now
  setNet(n) { net = n; if (n) n.onMessage = onMessage; },
  presence: () => ({ vc: !supported || !key || !net ? 0 : micLive() ? 2 : 1, vk: key && net ? tag : null }),
  debug: { get links() { return links; }, get scene() { return scene; }, get mic() { return mic; }, get code() { return code; }, get err() { return err; }, get tap() { return !!tapNode; }, level, setCode, setMic, adpcmEncode, adpcmDecode, cleanCode, newCode, toggleMute, fail: id => linkFailed(links.get(id)) },
};
})();
