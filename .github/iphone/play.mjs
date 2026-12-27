import { remote } from 'webdriverio'; import fs from 'fs'; import path from 'path'; import { execFile } from 'child_process'; import { serve } from './srv.mjs';
const DIR = path.resolve('../..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const OLD = process.env.OLD_DIR; await serve(DIR, 8123); if (OLD) await serve(path.resolve(OLD), 8124);
const say = (k, v) => console.log('RESULT', k, typeof v === 'string' ? v : JSON.stringify(v));
const Q = port => `http://localhost:${port}/index.html?vb.map=%22${process.env.MAP || 'willow'}%22&vb.ch=%22rust%22&vb.name=%22Sim%22&vb.mode=%22ffa%22&vb.tp=false`;
const d = await remote({ hostname: '127.0.0.1', port: 4723, logLevel: 'error', connectionRetryTimeout: 900000, connectionRetryCount: 1, capabilities: {
  platformName: 'iOS', browserName: 'Safari', 'appium:automationName': 'XCUITest', 'appium:udid': process.env.UDID, 'appium:deviceName': process.env.DEV, 'appium:platformVersion': process.env.IOS,
  'appium:orientation': 'LANDSCAPE', 'appium:newCommandTimeout': 900, 'appium:simulatorStartupTimeout': 600000, 'appium:wdaLaunchTimeout': 600000, 'appium:wdaConnectionTimeout': 600000, 'appium:webviewConnectTimeout': 90000, 'appium:safariInitialUrl': 'about:blank', 'appium:webkitResponseTimeout': 120000 } });
say('session', 'open');
let n = 0; const shot = async k => { const c = await d.getContext().catch(() => 'NATIVE_APP'); fs.writeFileSync(`out/${String(++n).padStart(2, '0')}-${k}.png`, Buffer.from(await d.takeScreenshot(), 'base64')); };
const ev = (f, ...a) => d.execute(f, ...a);
const size = () => ev(() => { const R = s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(v => Math.round(v * 10) / 10); };
  const p = document.createElement('div'); p.style.cssText = 'position:fixed;visibility:hidden;width:0;height:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.append(p); const c = getComputedStyle(p), sa = [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].join(' ');
  const m = {}; for (const u of ['vh', 'svh', 'lvh', 'dvh']) { p.style.cssText = 'position:fixed;visibility:hidden;width:0;height:100' + u; m[u] = p.getBoundingClientRect().height; } p.remove();
  return { inner: [innerWidth, innerHeight], screen: [screen.width, screen.height], dpr: devicePixelRatio, vv: visualViewport && [visualViewport.width, visualViewport.height, visualViewport.offsetTop, visualViewport.scale], client: [document.documentElement.clientWidth, document.documentElement.clientHeight], units: m, safe: sa, canvas: R('#game'), hud: R('#hud'), xh: R('#xh'), fire: R('#bFire'), fs: !!document.documentElement.requestFullscreen, scroll: [scrollX, scrollY] }; });
const boot = async port => { await d.url(Q(port)); await sleep(2500);
  for (let i = 0; i < 90; i++) { if (await ev(() => !!(window.VB_CHARS && VB_CHARS.ok && window.VB_DEBUG && VB_DEBUG.menuModels.length)).catch(() => false)) break; await sleep(2000); } };
const freeze = () => ev(() => { const D = VB_DEBUG; D.ents.forEach(e => { if (e !== D.me) { e.dead = true; e.respawnAt = 1e12; e.pos.set(999, 0, 999); } }); });
// one shot without spread: where does it land in the picture, and where is the crosshair?
const aim = async (tp, k) => {
  const r = await ev(async (tp) => { const D = VB_DEBUG, m = D.me, T = THREE; if (!m) return 'no player'; const zz = ms => new Promise(r => setTimeout(r, ms));
    D.ents.forEach(e => { if (e !== m) { e.dead = true; e.respawnAt = 1e12; e.pos.set(999, 0, 999); } }); m.hp = 100;
    if ((localStorage.getItem('vb.tp') === 'true') !== tp) { D.inp.cam = true; await zz(400); }
    let best = null; for (let y = 0; y < 6.28; y += 0.1) { const p = -0.02, dd = [-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)], w = D.rayWorld([m.pos.x, m.pos.y + 1.6, m.pos.z], dd, 80); const s = Math.abs(w - 18); if (!best || s < best[0]) best = [s, y, w]; }
    m.yaw = best[1]; m.pitch = -0.02; m.vel && m.vel.set && m.vel.set(0, 0, 0); await zz(900);
    const sq = D.net.shotSeq, R = Math.random; Math.random = () => 0; D.fire(true); for (let i = 0; i < 60 && D.net.shotSeq === sq; i++) await zz(20); D.fire(false); Math.random = R; await zz(1500);
    const sh = D.net.sh; if (!sh || D.net.shotSeq === sq) return 'no shot'; const v = new T.Vector3(sh[5], sh[6], sh[7]), c = D.camera, dist = v.distanceTo(c.position);
    const mk = new T.Mesh(new T.SphereGeometry(0.012 * dist, 12, 8), new T.MeshBasicMaterial({ color: 0xff00ff, depthTest: false, depthWrite: false, transparent: true, fog: false })); mk.renderOrder = 999; mk.position.copy(v); D.world.group.add(mk); (window.__mk = window.__mk || []).push(mk);
    c.updateMatrixWorld(); const q = v.clone().project(c), r = document.getElementById('game').getBoundingClientRect(), x = document.getElementById('xh').getBoundingClientRect();
    const px = r.left + (q.x + 1) / 2 * r.width, py = r.top + (1 - q.y) / 2 * r.height; return { tp, dist: +dist.toFixed(1), lands: [+px.toFixed(1), +py.toFixed(1)], crosshair: [+x.left.toFixed(1), +x.top.toFixed(1)], low: +(py - x.top).toFixed(1), metresLow: +((py - x.top) / (r.height / 2) * Math.tan(c.fov * Math.PI / 360) * dist).toFixed(2) }; }, tp);
  say('aim ' + k, r); await sleep(300); await shot('aim-' + k); await ev(() => { (window.__mk || []).forEach(m => m.parent && m.parent.remove(m)); }); };

if (OLD) { await boot(8124); say('BEFORE title', await size()); await shot('before-title'); await ev(() => VB_INTRO()); await sleep(1500); await shot('before-menu'); await ev(() => VB_DEBUG.startPractice()); await sleep(9000);
  say('BEFORE match', await size()); await aim(false, 'before-first'); await aim(true, 'before-third'); say('BEFORE errors', await ev(() => [...new Set(window.__errs)].slice(0, 20))); await ev(() => localStorage.clear()); }
await boot(8123); say('AFTER title', await size()); await shot('title');
say('device', await ev(() => { const g = VB_DEBUG.renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); const pf = (s, p) => { const f = g.getShaderPrecisionFormat(g[s], g[p]); return [f.rangeMin, f.rangeMax, f.precision]; };
  return { ua: navigator.userAgent, gl: g.getParameter(g.VERSION), gpu: x && g.getParameter(x.UNMASKED_RENDERER_WEBGL), tex: g.getParameter(g.MAX_TEXTURE_SIZE), units: g.getParameter(g.MAX_TEXTURE_IMAGE_UNITS), vtex: g.getParameter(g.MAX_VERTEX_TEXTURE_IMAGE_UNITS), vary: g.getParameter(g.MAX_VARYING_VECTORS), fu: g.getParameter(g.MAX_FRAGMENT_UNIFORM_VECTORS), med: pf('FRAGMENT_SHADER', 'MEDIUM_FLOAT'), high: pf('FRAGMENT_SHADER', 'HIGH_FLOAT'), ext: g.getSupportedExtensions().join(' '), pads: typeof navigator.getGamepads, vib: typeof navigator.vibrate, wake: !!navigator.wakeLock, as: !!navigator.audioSession, orient: !!(screen.orientation && screen.orientation.lock) }; }));
await ev(() => VB_INTRO()); await sleep(2000); say('AFTER menu', await size()); await shot('menu');
await ev(() => VB_DEBUG.startPractice()); await sleep(9000); say('AFTER match', await size());
say('kill list', await ev(() => { const f = document.getElementById('feed'), R = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }; f.innerHTML = ['Hunty Bundy|Yosephine', 'Noello|Jakobugath', 'Yosephine|Noello'].map(t => { const [k, v] = t.split('|'); return `<div style="animation:none"><span class="k">${k}</span><span class="x">\u2715</span><span class="v">${v}</span></div>`; }).join(''); return { lines: [...f.children].filter(d => d.offsetWidth).map(R), ammo: R(document.getElementById('ammo')), reload: R(document.getElementById('bReload')), jump: R(document.getElementById('bJump')), top: R(document.getElementById('top')) }; })); await shot('kill-list'); await ev(() => { document.getElementById('feed').innerHTML = ''; });
await ev(() => { window.__fr = []; let l = performance.now(); (function f() { requestAnimationFrame(f); const t = performance.now(); __fr.push(t - l); l = t; if (__fr.length > 400) __fr.shift(); })(); });
await aim(false, 'after-first'); await aim(true, 'after-third'); await ev(() => { VB_DEBUG.inp.cam = true; });
say('fps', await ev(() => { const a = __fr.slice().sort((x, y) => x - y); return { med: a[a.length >> 1], p90: a[a.length * 0.9 | 0], n: a.length, ratio: VB_RATIO(), info: [VB_DEBUG.renderer.info.render.calls, VB_DEBUG.renderer.info.render.triangles, VB_DEBUG.renderer.info.memory.textures] }; }));
// real fingers on the glass, sent by the phone's own test driver. Page points -> screen points: found with one tap on an empty spot
const NATIVE = async f => { const web = (await d.getContexts()).map(c => c.id || c).find(c => String(c).startsWith('WEBVIEW')); await d.switchContext('NATIVE_APP'); try { return await f(); } finally { await d.switchContext(web); } };
const finger = (id, seq) => ({ type: 'pointer', id, parameters: { pointerType: 'touch' }, actions: seq });
const mv = (x, y, t = 0) => ({ type: 'pointerMove', duration: t, origin: 'viewport', x: Math.round(x), y: Math.round(y) }), dn = { type: 'pointerDown', button: 0 }, upp = { type: 'pointerUp', button: 0 }, ps = t => ({ type: 'pause', duration: t });
const doTouch = async acts => { await NATIVE(async () => { await d.performActions(acts); await d.releaseActions().catch(() => {}); }); };
try {
  await freeze(); await ev(() => { window.__pd = []; window.__ev = []; addEventListener('pointerdown', e => __pd.push([e.clientX, e.clientY]), true); for (const k of ['pointercancel', 'contextmenu', 'gesturestart', 'selectionchange', 'touchcancel', 'scroll', 'resize', 'blur']) addEventListener(k, () => __ev.push(k), true); });
  const win = await NATIVE(() => d.getWindowRect()); say('native window', win);
  await doTouch([finger('f1', [mv(win.width * 0.5, win.height * 0.55), dn, ps(80), upp])]); await sleep(400);
  const pd = await ev(() => __pd[0]); say('tap map', [pd, [win.width * 0.5, win.height * 0.55]]); const ox = Math.round(win.width * 0.5) - pd[0], oy = Math.round(win.height * 0.55) - pd[1];
  const at = sel => ev(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
  const st = () => ev(() => { const m = VB_DEBUG.me; return { pos: [m.pos.x, m.pos.z].map(v => +v.toFixed(2)), yaw: +m.yaw.toFixed(3), pitch: +m.pitch.toFixed(3), ammo: m.ammo[m.w], stance: m.stance, scale: visualViewport.scale, vtop: visualViewport.offsetTop, scroll: scrollY, stick: document.getElementById('stick').className, dn: document.querySelectorAll('.tb.down').length, ev: __ev.splice(0).join(',') }; });
  const S = await at('#stick'), F = await at('#bFire'), C = await at('#bCrouch'); S[0] += ox; S[1] += oy; F[0] += ox; F[1] += oy; C[0] += ox; C[1] += oy;
  say('touch start', await st());
  // left thumb walks while the right thumb holds fire and drags to aim
  await doTouch([finger('f1', [mv(S[0], S[1]), dn, mv(S[0], S[1] - 45, 200), ps(1500), upp]), finger('f2', [mv(F[0], F[1]), ps(300), dn, mv(F[0] - 80, F[1] - 10, 900), ps(300), upp])]); await sleep(500); say('walk + fire + look', await st());
  const N = await at('#bNade'); N[0] += ox; N[1] += oy; const nades = () => ev(() => document.getElementById('nadeN').textContent);
  const n0 = await nades(); await doTouch([finger('f1', [mv(N[0], N[1]), dn, ps(300), upp])]); await sleep(1500); say('grenade', [n0, await nades()]);
  await doTouch([finger('f1', [mv(F[0], F[1]), dn, ps(50), upp, ps(110), dn, ps(1300), upp])]); await sleep(300); say('tap, then hold fire', await st());
  // a picture while the finger is still down: is Safari's magnifying glass there?
  { const k = `out/${String(++n).padStart(2, '0')}-hold-fire.png`; setTimeout(() => execFile('xcrun', ['simctl', 'io', process.env.UDID, 'screenshot', k], () => {}), 2600); await doTouch([finger('f1', [mv(F[0], F[1]), dn, ps(50), upp, ps(110), dn, ps(5000), upp])]); await sleep(1500); }
  await ev(() => { window.__tl = []; for (const k of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'touchcancel']) addEventListener(k, e => __tl.push(k.replace('pointer', 'P-').replace('touch', 'T-') + '@' + Math.round(performance.now() % 100000)), true); });
  await NATIVE(() => d.execute('mobile: doubleTap', { x: C[0], y: C[1] })); await sleep(900); say('crouch by a native double tap', [await st(), await ev(() => __tl.splice(0).join(' '))]); await ev(() => { VB_DEBUG.inp.jump = true; }); await sleep(700); await ev(() => { VB_DEBUG.inp.jump = true; }); await sleep(1200); say('stood up', await st());
  await doTouch([finger('f1', [mv(C[0], C[1]), dn, ps(40), upp, ps(120), dn, ps(40), upp])]); await sleep(900); say('crouch twice', [await st(), await ev(() => __tl.splice(0).join(' '))]);
  await doTouch([finger('f1', [mv(win.width * 0.62, win.height * 0.3), dn, ps(40), upp, ps(90), dn, ps(40), upp])]); await sleep(900); say('double tap on the picture', await st());
  await doTouch([finger('f1', [mv(win.width * 0.45, win.height * 0.5), dn, mv(win.width * 0.3, win.height * 0.4, 500), upp]), finger('f2', [mv(win.width * 0.55, win.height * 0.5), dn, mv(win.width * 0.7, win.height * 0.6, 500), upp])]); await sleep(900); say('pinch', await st()); await shot('after-touches');
  await doTouch([finger('f1', [mv(win.width * 0.6, win.height * 0.45), dn, ps(1400), upp])]); await sleep(500); say('long press', await st()); await shot('long-press');
} catch (e) { say('touch FAILED', String(e).slice(0, 400)); }
try {
  await d.setOrientation('PORTRAIT'); await sleep(2500); say('portrait', await size()); await shot('portrait');
  await d.setOrientation('LANDSCAPE'); await sleep(2500); say('AFTER turned back', await size()); await aim(false, 'after-turning');
} catch (e) { say('turn FAILED', String(e).slice(0, 400)); }
try {   // another app and back
  await NATIVE(async () => { await d.execute('mobile: pressButton', { name: 'home' }); await sleep(4000); await d.execute('mobile: activateApp', { bundleId: 'com.apple.mobilesafari' }); await sleep(3000); });
  say('AFTER other app', { ...(await size()), lost: await ev(() => VB_DEBUG.renderer.getContext().isContextLost()), paused: await ev(() => !document.getElementById('pause').classList.contains('hide')) }); await shot('after-other-app');
} catch (e) { say('app switch FAILED', String(e).slice(0, 400)); }
try {   // every map once in the lobby, then Willow Run again
  await ev(() => { document.getElementById('leaveBtn').click(); }); await sleep(2500);
  for (const m of ['neumuenster', 'blacktide', 'toyroom', 'frost', 'dust', 'willow']) { await ev(m => document.querySelector(`[data-map="${m}"]`).click(), m); await sleep(11000); say('MAP ' + m, await ev(() => ({ map: VB_DEBUG.world.map.id, tex: VB_DEBUG.renderer.info.memory.textures, geo: VB_DEBUG.renderer.info.memory.geometries, calls: VB_DEBUG.renderer.info.render.calls, lost: VB_DEBUG.renderer.getContext().isContextLost() }))); await shot('map-' + m); }
} catch (e) { say('maps FAILED', String(e).slice(0, 400)); }
say('AFTER errors', await ev(() => [...new Set(window.__errs)].slice(0, 20)));
try {   // as a Home Screen app: Share, Add to Home Screen, start it from its icon. The page reports by itself
  await d.setOrientation('LANDSCAPE'); await sleep(1500); await d.url('http://localhost:8123/index.html'); await sleep(3000); await d.switchContext('NATIVE_APP');
  const names = async () => { const s = await d.getPageSource(); return [...new Set([...s.matchAll(/type="XCUIElementType(Button|Cell|StaticText|Icon)"[^>]*?name="([^"]+)"/g)].map(m => m[1] + ':' + m[2]))].slice(0, 90).join(' | '); };
  const tap = async (sel, ms = 12000) => { const e = await d.$(sel); await e.waitForExist({ timeout: ms }); await e.click(); await sleep(1800); };
  const P = s => '-ios predicate string:' + s;
  const has = async s => (await d.$(P(s))).isExisting();
  if (!await has("name == 'ShareButton'")) { for (const s of ["name == 'MoreMenuButton'", "label == 'More'", "name == 'PageMenuButton'"]) if (await has(s)) { await tap(P(s)); break; } }
  await shot('home-1'); await tap(P("(name == 'ShareButton' OR label == 'Share') AND type != 'XCUIElementTypeOther'")); await shot('home-2');
  for (let i = 0; i < 6 && !await has("label == 'Add to Home Screen' AND visible == 1"); i++) { if (await has("label == 'View More' OR label == 'More' AND type == 'XCUIElementTypeButton'") && i === 1) await tap(P("label == 'View More' OR label == 'More'")).catch(() => {}); else await d.execute('mobile: swipe', { direction: 'up' }); await sleep(900); }
  if (!await has("label == 'Add to Home Screen'")) say('home sheet', await names());
  await tap(P("label == 'Add to Home Screen'")); await shot('home-3'); await tap(P("label == 'Add' AND type == 'XCUIElementTypeButton'")); await sleep(2500);
  await d.updateSettings({ defaultActiveApplication: 'com.apple.springboard' }); await shot('home-4');
  await tap(P("type == 'XCUIElementTypeIcon' AND name BEGINSWITH 'VIER'")); await d.updateSettings({ defaultActiveApplication: 'auto' }); await sleep(6000); await shot('home-5-upright'); await d.setOrientation('LANDSCAPE').catch(e => say('turn', String(e).slice(0, 200)));
  await sleep(26000); await shot('home-6'); await sleep(22000); await shot('home-7'); await sleep(14000); await shot('home-8');
} catch (e) { say('home FAILED', String(e).slice(0, 500)); try { await shot('home-failed'); say('home names', [...(await d.getPageSource()).matchAll(/<XCUIElementType(Button|Cell|StaticText|Icon|TextField|Switch)[^>]*>/g)].map(m => m[1] + ' ' + ['name', 'label', 'x', 'y'].map(k => (m[0].match(new RegExp(' ' + k + '="([^"]*)"')) || [])[1]).join('|')).join(' ; ').slice(0, 6000)); } catch (_) {} }
fs.writeFileSync('out/done', '1');
await d.deleteSession(); process.exit(0);
