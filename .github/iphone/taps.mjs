// quick taps at the speed of a real thumb: do they arrive, and does the soldier lie down? Two ways: the Mac's mouse in the simulator's window, and the test driver while another thumb is held down (without a finger down it leaves the pauses out)
import { remote } from 'webdriverio'; import path from 'path'; import fs from 'fs'; import { execFileSync } from 'child_process'; import { serve } from './srv.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms)), say = (k, v) => console.log('RESULT', k, typeof v === 'string' ? v : JSON.stringify(v));
await serve(path.resolve('../..'), 8123); await serve(path.resolve('../../old'), 8124);
const d = await remote({ hostname: '127.0.0.1', port: 4723, logLevel: 'error', connectionRetryTimeout: 900000, connectionRetryCount: 1, capabilities: {
  platformName: 'iOS', browserName: 'Safari', 'appium:automationName': 'XCUITest', 'appium:udid': process.env.UDID, 'appium:deviceName': process.env.DEV, 'appium:platformVersion': process.env.IOS,
  'appium:orientation': 'LANDSCAPE', 'appium:newCommandTimeout': 900, 'appium:simulatorStartupTimeout': 600000, 'appium:wdaLaunchTimeout': 600000, 'appium:wdaConnectionTimeout': 600000, 'appium:webviewConnectTimeout': 90000, 'appium:safariInitialUrl': 'about:blank', 'appium:webkitResponseTimeout': 120000 } });
const ev = (f, ...a) => d.execute(f, ...a), run = (c, a) => { try { return String(execFileSync(c, a, { timeout: 60000 })); } catch (e) { return 'FAILED ' + String(e.stderr || e).slice(0, 600); } };
const NATIVE = async f => { const web = (await d.getContexts()).map(c => c.id || c).find(c => String(c).startsWith('WEBVIEW')); await d.switchContext('NATIVE_APP'); try { return await f(); } finally { await d.switchContext(web); } };
const listen = () => ev(() => { window.__tl = []; window.__pd = []; for (const [k, s] of [['pointerdown', 'd'], ['pointerup', 'u'], ['pointercancel', 'x']]) addEventListener(k, e => { __tl.push([s, Math.round(e.timeStamp), Math.round(e.clientX), Math.round(e.clientY)]); }, true); });
const read = () => ev(() => __tl.splice(0));
const tidy = l => l.map(e => e[0] + (e[1] - l[0][1])).join(' '), n = l => l.filter(e => e[0] === 'd').length;
say('compile', run('swiftc', ['click.swift', '-o', 'click']) || 'ok'); run('open', ['-a', 'Simulator']); await sleep(4000); const wins = run('./click', ['win']); say('windows', wins.trim().replace(/\n/g, ' ; ').slice(0, 900)); run('screencapture', ['-x', 'out/t01-desktop.png']);
const tapPage = async () => { await d.url('http://localhost:8123/__tap?n=plain'); await sleep(2500); await listen(); };
await tapPage();
const w = wins.split('\n').filter(l => /^WIN Simulator 0 /.test(l)).map(l => l.split(' ').slice(3).map(Number)).sort((a, b) => b[2] * b[3] - a[2] * a[3])[0]; let M = null;   // window -> page: three clicks
if (w) { const c = [w[0] + w[2] * 0.5, w[1] + w[3] * 0.6], hit = async (x, y) => { run('./click', [x, y, 1, 0, 60]); await sleep(900); const l = (await read()).find(e => e[0] === 'd'); return l && [l[2], l[3]]; };
  await hit(...c); await sleep(800); const p0 = await hit(...c); await sleep(800); const p1 = await hit(c[0] + 60, c[1]); await sleep(800); const p2 = await hit(c[0], c[1] + 30); say('mouse map', { w, c, p0, p1, p2 });
  if (p0 && p1 && p2) { const a = (p1[0] - p0[0]) / 60, b = (p2[0] - p0[0]) / 30, e = (p1[1] - p0[1]) / 60, f = (p2[1] - p0[1]) / 30, D = a * f - b * e; if (Math.abs(D) > 0.01) M = (x, y) => { const u = x - p0[0], v = y - p0[1]; return [c[0] + (f * u - b * v) / D, c[1] + (a * v - e * u) / D]; }; } }
let win; await NATIVE(async () => { win = await d.getWindowRect(); });
await read(); await NATIVE(async () => { await d.performActions([{ type: 'pointer', id: 'f1', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerMove', duration: 0, origin: 'viewport', x: Math.round(win.width / 2), y: Math.round(win.height * 0.6) }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: 60 }, { type: 'pointerUp', button: 0 }] }]); await d.releaseActions().catch(() => {}); }); await sleep(400);
const q = (await read()).find(e => e[0] === 'd'), ox = Math.round(win.width / 2) - q[2], oy = Math.round(win.height * 0.6) - q[3];
const mouse = async (x, y, k, gap) => { run('./click', [...M(x, y).map(v => v.toFixed(1)), k, gap, 60]); await sleep(450); return read(); };
// with the left thumb held on the stick, as in play: thumb down for the whole time, one finger id per tap, the pause before the first move
const held = async (x, y, k, gap, sx, sy) => { const T = 400 + k * (60 + gap) + 300; await NATIVE(async () => { await d.performActions([{ type: 'pointer', id: 'f0', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerMove', duration: 0, origin: 'viewport', x: Math.round(sx + ox), y: Math.round(sy + oy) }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: T }, { type: 'pointerUp', button: 0 }] },
  ...Array.from({ length: k }, (_, i) => ({ type: 'pointer', id: 'f' + (i + 1), parameters: { pointerType: 'touch' }, actions: [{ type: 'pause', duration: 400 + i * (60 + gap) }, { type: 'pointerMove', duration: 0, origin: 'viewport', x: Math.round(x + ox), y: Math.round(y + oy) }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: 60 }, { type: 'pointerUp', button: 0 }] }))]); await d.releaseActions().catch(() => {}); }); await sleep(450); return (await read()).filter(e => Math.abs(e[2] - x) < 40 && Math.abs(e[3] - y) < 40); };
if (M) for (const g of [60, 100, 150, 220, 300]) { const o = []; for (let i = 0; i < 4; i++) { const l = await mouse(375, 180, 2, g); o.push(n(l) + (i ? '' : ` (${tidy(l)})`)); await sleep(1000); } say('plain page, mouse, two taps, gap ' + g + ', arrived', o.join(' ')); }
for (const [name, port, cure] of [['OLD', 8124, ''], ['NEW', 8123, ''], ['NEW noscale', 8123, 'noscale']]) { try {
  await d.url(`http://localhost:${port}/index.html?vb.map=%22dust%22&vb.ch=%22rust%22&vb.name=%22Sim%22&vb.mode=%22ffa%22&vb.tp=false&cure=${cure}`); await sleep(2500);
  for (let i = 0; i < 60; i++) { if (await ev(() => !!(window.VB_CHARS && VB_CHARS.ok && window.VB_DEBUG && VB_DEBUG.menuModels.length)).catch(() => false)) break; await sleep(1500); }
  await ev(() => VB_INTRO()); await sleep(1500); await ev(() => VB_DEBUG.startPractice()); await sleep(6000); await listen();
  await ev(() => { VB_DEBUG.ents.forEach(e => { if (e !== VB_DEBUG.me) { e.dead = true; e.respawnAt = 1e12; e.pos.set(999, 0, 999); } }); });
  const at = s => ev(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, s), c = await at('#bCrouch'), f = await at('#bFire'), st = await at('#stick');
  for (const [how, tap] of [['mouse', M && mouse], ['thumb on the stick', (x, y, k, g) => held(x, y, k, g, ...st)]]) if (tap) {
    for (const g of [60, 100, 150, 220, 300]) { const o = []; for (let i = 0; i < 4; i++) { await ev(() => { VB_DEBUG.me.stance = 0; VB_DEBUG.me.crTap = -9; }); await sleep(900); const l = await tap(...c, 2, g); o.push(n(l) + ':' + await ev(() => VB_DEBUG.me.stance) + (n(l) !== 2 || i === 0 ? ` (${tidy(l)})` : '')); } say(`${name}, ${how}, crouch twice, gap ${g}, arrived:stance`, o.join('  ')); }
    for (const g of [80, 140]) { const o = []; for (let i = 0; i < 2; i++) { await ev(() => { VB_DEBUG.me.stance = 0; VB_DEBUG.me.hp = 100; VB_DEBUG.me.ammo[VB_DEBUG.me.w] = 30; }); await sleep(1200); const l = await tap(...f, 5, g); o.push(`${n(l)}/5 arrived, ${30 - await ev(() => VB_DEBUG.me.ammo[VB_DEBUG.me.w])} bullets (${tidy(l)})`); } say(`${name}, ${how}, five fire taps, gap ${g}`, o.join('  ')); } }
  fs.writeFileSync(`out/t-${name.replace(' ', '-')}.png`, Buffer.from(await d.takeScreenshot(), 'base64'));
  say(name + ' errors', await ev(() => [...new Set(window.__errs)].filter(e => !/WebSocket|localhost:1/.test(e)).slice(0, 6)));
} catch (e) { say(name + ' FAILED', String(e).slice(0, 400)); } }
await d.deleteSession(); process.exit(0);
