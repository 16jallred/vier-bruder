import { remote } from 'webdriverio'; import fs from 'fs'; import path from 'path'; import { serve } from './srv.mjs';
const DIR = path.resolve('../..'), sleep = ms => new Promise(r => setTimeout(r, ms));
await serve(DIR, 8123);
const say = (k, v) => console.log('RESULT', k, typeof v === 'string' ? v : JSON.stringify(v));
const Q = 'http://localhost:8123/index.html?vb.map=%22willow%22&vb.ch=%22rust%22&vb.name=%22Sim%22&vb.mode=%22ffa%22&vb.tp=false';
const d = await remote({ hostname: '127.0.0.1', port: 4723, logLevel: 'error', connectionRetryTimeout: 900000, connectionRetryCount: 1, capabilities: {
  platformName: 'iOS', browserName: 'Safari', 'appium:automationName': 'XCUITest', 'appium:udid': process.env.UDID, 'appium:deviceName': process.env.DEV, 'appium:platformVersion': process.env.IOS,
  'appium:orientation': 'LANDSCAPE', 'appium:newCommandTimeout': 900, 'appium:wdaLaunchTimeout': 600000, 'appium:wdaConnectionTimeout': 600000, 'appium:webviewConnectTimeout': 90000, 'appium:safariInitialUrl': 'about:blank', 'appium:webkitResponseTimeout': 120000 } });
say('session', 'open');
let n = 0; const shot = async k => { const c = await d.getContext().catch(() => 'NATIVE_APP'); fs.writeFileSync(`out/${String(++n).padStart(2, '0')}-${k}.png`, Buffer.from(await d.takeScreenshot(), 'base64')); };
const ev = (f, ...a) => d.execute(f, ...a);
const size = () => ev(() => { const R = s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(v => Math.round(v * 10) / 10); };
  const p = document.createElement('div'); p.style.cssText = 'position:fixed;visibility:hidden;width:0;height:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.append(p); const c = getComputedStyle(p), sa = [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].join(' ');
  const m = {}; for (const u of ['vh', 'svh', 'lvh', 'dvh']) { p.style.cssText = 'position:fixed;visibility:hidden;width:0;height:100' + u; m[u] = p.getBoundingClientRect().height; } p.remove();
  return { inner: [innerWidth, innerHeight], screen: [screen.width, screen.height], dpr: devicePixelRatio, vv: visualViewport && [visualViewport.width, visualViewport.height, visualViewport.offsetTop, visualViewport.scale], client: [document.documentElement.clientWidth, document.documentElement.clientHeight], units: m, safe: sa, canvas: R('#game'), hud: R('#hud'), xh: R('#xh'), fire: R('#bFire'), fs: !!document.documentElement.requestFullscreen, scroll: [scrollX, scrollY] }; });
await d.url(Q); await sleep(3000);
for (let i = 0; i < 90; i++) { if (await ev(() => !!(window.VB_CHARS && VB_CHARS.ok && window.VB_DEBUG && VB_DEBUG.menuModels.length)).catch(() => false)) break; await sleep(2000); }
say('title', await size()); await shot('title');
say('device', await ev(() => { const g = VB_DEBUG.renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); const pf = (s, p) => { const f = g.getShaderPrecisionFormat(g[s], g[p]); return [f.rangeMin, f.rangeMax, f.precision]; };
  return { ua: navigator.userAgent, gl: g.getParameter(g.VERSION), gpu: x && g.getParameter(x.UNMASKED_RENDERER_WEBGL), tex: g.getParameter(g.MAX_TEXTURE_SIZE), units: g.getParameter(g.MAX_TEXTURE_IMAGE_UNITS), vtex: g.getParameter(g.MAX_VERTEX_TEXTURE_IMAGE_UNITS), vary: g.getParameter(g.MAX_VARYING_VECTORS), fu: g.getParameter(g.MAX_FRAGMENT_UNIFORM_VECTORS), med: pf('FRAGMENT_SHADER', 'MEDIUM_FLOAT'), high: pf('FRAGMENT_SHADER', 'HIGH_FLOAT'), ext: g.getSupportedExtensions().join(' '), pads: typeof navigator.getGamepads, vib: typeof navigator.vibrate, wake: !!navigator.wakeLock, as: !!navigator.audioSession, orient: !!(screen.orientation && screen.orientation.lock) }; }));
await ev(() => VB_INTRO()); await sleep(2500); say('menu', await size()); await shot('menu');
await ev(() => VB_DEBUG.startPractice()); await sleep(12000);
say('match', await size()); await shot('match');
await ev(() => { window.__fr = []; let l = performance.now(); (function f() { requestAnimationFrame(f); const t = performance.now(); __fr.push(t - l); l = t; if (__fr.length > 400) __fr.shift(); })(); });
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
await aim(false, 'first'); await aim(true, 'third'); await ev(() => { VB_DEBUG.inp.cam = true; });
say('fps', await ev(() => { const a = __fr.slice().sort((x, y) => x - y); return { med: a[a.length >> 1], p90: a[a.length * 0.9 | 0], n: a.length, ratio: VB_RATIO(), info: [VB_DEBUG.renderer.info.render.calls, VB_DEBUG.renderer.info.render.triangles, VB_DEBUG.renderer.info.memory.textures] }; }));
say('errors', await ev(() => [...new Set(window.__errs)].slice(0, 20)));
fs.writeFileSync('out/done', '1');
await d.deleteSession(); process.exit(0);
