// quick taps with the pauses of a real hand (one finger id per tap, or the driver leaves the pauses out): do they arrive, and does the soldier lie down?
import { remote } from 'webdriverio'; import path from 'path'; import { serve } from './srv.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms)), say = (k, v) => console.log('RESULT', k, typeof v === 'string' ? v : JSON.stringify(v));
await serve(path.resolve('../..'), 8123); await serve(path.resolve('../../old'), 8124);
const d = await remote({ hostname: '127.0.0.1', port: 4723, logLevel: 'error', connectionRetryTimeout: 900000, connectionRetryCount: 1, capabilities: {
  platformName: 'iOS', browserName: 'Safari', 'appium:automationName': 'XCUITest', 'appium:udid': process.env.UDID, 'appium:deviceName': process.env.DEV, 'appium:platformVersion': process.env.IOS,
  'appium:orientation': 'LANDSCAPE', 'appium:newCommandTimeout': 900, 'appium:simulatorStartupTimeout': 600000, 'appium:wdaLaunchTimeout': 600000, 'appium:wdaConnectionTimeout': 600000, 'appium:webviewConnectTimeout': 90000, 'appium:safariInitialUrl': 'about:blank', 'appium:webkitResponseTimeout': 120000 } });
const ev = (f, ...a) => d.execute(f, ...a);
const NATIVE = async f => { const web = (await d.getContexts()).map(c => c.id || c).find(c => String(c).startsWith('WEBVIEW')); await d.switchContext('NATIVE_APP'); try { return await f(); } finally { await d.switchContext(web); } };
const taps = async (x, y, k, gap, hold = 60) => { await NATIVE(async () => { await d.performActions(Array.from({ length: k }, (_, i) => ({ type: 'pointer', id: 'f' + (i + 1), parameters: { pointerType: 'touch' }, actions: [
  { type: 'pointerMove', duration: 0, origin: 'viewport', x: Math.round(x), y: Math.round(y) }, ...(i ? [{ type: 'pause', duration: i * (hold + gap) }] : []), { type: 'pointerDown', button: 0 }, { type: 'pause', duration: hold }, { type: 'pointerUp', button: 0 }] }))); await d.releaseActions().catch(() => {}); }); await sleep(500); return ev(() => __tl.splice(0)); };
const tidy = l => { const t0 = l.length ? +l[0].split('@')[1] : 0; return l.map(s => { const [k, t] = s.split('@'); return k + (t - t0 + 100000) % 100000; }).join(' '); }, n = l => l.filter(s => s.startsWith('d@')).length;
let win; await NATIVE(async () => { win = await d.getWindowRect(); });
await d.url('http://localhost:8123/__tap?n=plain'); await sleep(1500); await ev(() => { window.__tl = []; for (const [k, s] of [['pointerdown', 'd'], ['pointerup', 'u'], ['pointercancel', 'x']]) addEventListener(k, e => __tl.push(s + '@' + Math.round(performance.now() % 100000)), true); });
for (const g of [60, 120, 200, 300]) { const l = await taps(win.width / 2, win.height * 0.6, 4, g); say('plain page, four taps, gap ' + g, `${n(l)}/4  ${tidy(l)}`); await sleep(1200); }
for (const [name, port, cure] of [['OLD', 8124, ''], ['NEW', 8123, ''], ['NEW noscale', 8123, 'noscale']]) { try {
  await d.url(`http://localhost:${port}/index.html?vb.map=%22dust%22&vb.ch=%22rust%22&vb.name=%22Sim%22&vb.mode=%22ffa%22&vb.tp=false&cure=${cure}`); await sleep(2500);
  for (let i = 0; i < 60; i++) { if (await ev(() => !!(window.VB_CHARS && VB_CHARS.ok && window.VB_DEBUG && VB_DEBUG.menuModels.length)).catch(() => false)) break; await sleep(1500); }
  await ev(() => VB_INTRO()); await sleep(1500); await ev(() => VB_DEBUG.startPractice()); await sleep(6000);
  await ev(() => { VB_DEBUG.ents.forEach(e => { if (e !== VB_DEBUG.me) { e.dead = true; e.respawnAt = 1e12; e.pos.set(999, 0, 999); } }); window.__tl = []; window.__pd = []; for (const [k, s] of [['pointerdown', 'd'], ['pointerup', 'u'], ['pointercancel', 'x']]) addEventListener(k, e => __tl.push(s + '@' + Math.round(performance.now() % 100000)), true); addEventListener('pointerdown', e => __pd.push([e.clientX, e.clientY]), true); });
  await taps(win.width / 2, win.height * 0.55, 1, 0); const p = await ev(() => __pd[0]); if (!p) { say(name, 'no first tap'); continue; } const ox = win.width / 2 - p[0], oy = win.height * 0.55 - p[1];
  const at = s => ev(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, s), c = await at('#bCrouch'), f = await at('#bFire');
  for (const g of [40, 80, 120, 180, 250]) { const o = []; for (let i = 0; i < 5; i++) { await ev(() => { VB_DEBUG.me.stance = 0; VB_DEBUG.me.crTap = -9; }); await sleep(900); const l = await taps(c[0] + ox, c[1] + oy, 2, g); o.push(n(l) + ':' + await ev(() => VB_DEBUG.me.stance) + (n(l) < 2 || i === 0 ? ' (' + tidy(l) + ')' : '')); } say(`${name} crouch twice, gap ${g}, arrived:stance`, o.join('  ')); }
  for (const g of [60, 110, 160]) { const o = []; for (let i = 0; i < 2; i++) { await ev(() => { VB_DEBUG.me.stance = 0; VB_DEBUG.me.hp = 100; VB_DEBUG.me.ammo[VB_DEBUG.me.w] = 30; }); await sleep(1200); const l = await taps(f[0] + ox, f[1] + oy, 5, g); o.push(`${n(l)}/5 arrived, ${30 - await ev(() => VB_DEBUG.me.ammo[VB_DEBUG.me.w])} bullets (${tidy(l)})`); } say(`${name} five fire taps, gap ${g}`, o.join('  ')); }
  say(name + ' errors', await ev(() => [...new Set(window.__errs)].filter(e => !/WebSocket|localhost:1/.test(e)).slice(0, 6)));
} catch (e) { say(name + ' FAILED', String(e).slice(0, 400)); } }
await d.deleteSession(); process.exit(0);
