// does Safari hand every quick tap to the page? the same finger taps in pairs with growing gaps, on small test pages and on the game
import { remote } from 'webdriverio'; import path from 'path'; import fs from 'fs'; import { serve } from './srv.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms)), say = (k, v) => console.log('RESULT', k, typeof v === 'string' ? v : JSON.stringify(v));
await serve(path.resolve('../..'), 8123); await serve(path.resolve('../../old'), 8124);
const d = await remote({ hostname: '127.0.0.1', port: 4723, logLevel: 'error', connectionRetryTimeout: 900000, connectionRetryCount: 1, capabilities: {
  platformName: 'iOS', browserName: 'Safari', 'appium:automationName': 'XCUITest', 'appium:udid': process.env.UDID, 'appium:deviceName': process.env.DEV, 'appium:platformVersion': process.env.IOS,
  'appium:orientation': 'LANDSCAPE', 'appium:newCommandTimeout': 900, 'appium:simulatorStartupTimeout': 600000, 'appium:wdaLaunchTimeout': 600000, 'appium:wdaConnectionTimeout': 600000, 'appium:webviewConnectTimeout': 90000, 'appium:safariInitialUrl': 'about:blank', 'appium:webkitResponseTimeout': 120000 } });
const ev = (f, ...a) => d.execute(f, ...a);
const NATIVE = async f => { const web = (await d.getContexts()).map(c => c.id || c).find(c => String(c).startsWith('WEBVIEW')); await d.switchContext('NATIVE_APP'); try { return await f(); } finally { await d.switchContext(web); } };
const finger = (id, seq) => ({ type: 'pointer', id, parameters: { pointerType: 'touch' }, actions: seq });
const mv = (x, y, t = 0) => ({ type: 'pointerMove', duration: t, origin: 'viewport', x: Math.round(x), y: Math.round(y) }), dn = { type: 'pointerDown', button: 0 }, upp = { type: 'pointerUp', button: 0 }, ps = t => ({ type: 'pause', duration: t });
const GAPS = [80, 160, 250, 400, 700];
const tidy = l => { const t0 = l.length ? +l[0].split('@')[1] : 0; return l.map(s => { const [k, t] = s.split('@'); return k + (t - t0 + 100000) % 100000; }).join(' '); };
const n = l => l.filter(s => s.startsWith('P-down')).length;
const read = () => ev(() => __tl.splice(0));
const same = async (x, y) => { const seq = [mv(x, y)]; for (const g of GAPS) seq.push(dn, ps(50), upp, ps(g), dn, ps(50), upp, ps(1600)); await NATIVE(async () => { await d.performActions([finger('f1', seq)]); await d.releaseActions().catch(() => {}); }); await sleep(500); return read(); };
const six = async (x, y) => { const seq = [mv(x, y)]; for (let i = 0; i < 6; i++) seq.push(dn, ps(60), upp, ps(90)); await NATIVE(async () => { await d.performActions([finger('f1', seq)]); await d.releaseActions().catch(() => {}); }); await sleep(700); return read(); };
const nat = async (x, y) => { await NATIVE(() => d.execute('mobile: doubleTap', { x, y })); await sleep(700); return read(); };
const run = async (name, x, y, long) => { try { const a = await same(x, y), b = await six(x, y), c = await nat(x, y); say('TAPS ' + name, `pairs ${n(a)}/10 six ${n(b)}/6 native ${n(c)}/2`); if (long) { say('   pairs', tidy(a)); say('   six', tidy(b)); say('   native', tidy(c)); } } catch (e) { say('TAPS ' + name + ' FAILED', String(e).slice(0, 300)); } };
let win; await NATIVE(async () => { win = await d.getWindowRect(); }); const X = win.width * 0.5, Y = win.height * 0.6;
const G = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no'; const gameVp = /name="viewport" content="([^"]*)"/.exec(fs.readFileSync('../../index.html', 'utf8'))[1]; say('game viewport', gameVp);
const pages = [['plain', {}], ['plain, no viewport', { vp: 'none' }], ['touch-action none', { ta: 'none' }], ['touch-action manipulation', { ta: 'manipulation' }], ['no select', { us: 1 }], ['no callout', { tc: 1 }], ['prevent start', { pd: 's' }], ['prevent start+end', { pd: 'se' }], ['prevent end', { pd: 'e' }],
  ['game viewport', { vp: gameVp }], ['as old game', { vp: gameVp, ta: 'none', us: 1 }], ['as new game', { vp: gameVp, ta: 'none', us: 1, tc: 1, pd: 's' }], ['as new game, busy 25 ms', { vp: gameVp, ta: 'none', us: 1, tc: 1, pd: 's', busy: 25 }], ['as new game, start+end', { vp: gameVp, ta: 'none', us: 1, tc: 1, pd: 'se' }]];
let first = true; for (const [k, o] of pages) { await d.url('http://localhost:8123/__tap?' + new URLSearchParams({ n: k, ...o })); await sleep(1200); await run(k, X, Y, first || k.startsWith('as ')); first = false; }
for (const [name, port, cure] of [['OLD GAME', 8124, ''], ['NEW GAME', 8123, ''], ['NEW nopd', 8123, 'nopd'], ['NEW tend', 8123, 'tend'], ['NEW manip', 8123, 'manip'], ['NEW auto', 8123, 'auto'], ['NEW noscale', 8123, 'noscale']]) { try {
  await d.url(`http://localhost:${port}/index.html?vb.map=%22dust%22&vb.ch=%22rust%22&vb.name=%22Sim%22&vb.mode=%22ffa%22&vb.tp=false&cure=${cure}`); await sleep(2500);
  for (let i = 0; i < 60; i++) { if (await ev(() => !!(window.VB_CHARS && VB_CHARS.ok && window.VB_DEBUG && VB_DEBUG.menuModels.length)).catch(() => false)) break; await sleep(1500); }
  await ev(() => VB_INTRO()); await sleep(1500); await ev(() => VB_DEBUG.startPractice()); await sleep(6000);
  await ev(() => { VB_DEBUG.ents.forEach(e => { if (e !== VB_DEBUG.me) { e.dead = true; e.respawnAt = 1e12; e.pos.set(999, 0, 999); } }); window.__tl = []; window.__pd = []; window.__cr = []; for (const k of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'touchcancel', 'click', 'dblclick']) addEventListener(k, e => __tl.push(k.replace('pointer', 'P-').replace('touch', 'T-') + '@' + Math.round(performance.now() % 100000)), true); addEventListener('pointerdown', e => __pd.push([e.clientX, e.clientY]), true); });
  await NATIVE(async () => { await d.performActions([finger('f1', [mv(X, win.height * 0.55), dn, ps(80), upp])]); await d.releaseActions().catch(() => {}); }); await sleep(500);
  const p = await ev(() => __pd[0]); await read(); if (!p) { say(name, 'no first tap'); continue; } const ox = X - p[0], oy = win.height * 0.55 - p[1];
  const at = s => ev(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, s); const c = await at('#bCrouch'), f = await at('#bFire');
  const am = () => ev(() => { const m = VB_DEBUG.me; return [m.ammo[m.w], m.stance]; });
  await run(name + ' crouch button', c[0] + ox, c[1] + oy, true); const a0 = await am(); const s6 = await six(f[0] + ox, f[1] + oy); say(name + ' six quick fire taps', `arrived ${n(s6)}/6, bullets ${a0[0]} -> ${(await am())[0]}`);
  await NATIVE(async () => { await d.performActions([finger('f1', [mv(c[0] + ox, c[1] + oy), dn, ps(40), upp, ps(1500)])]); await d.releaseActions().catch(() => {}); }); say(name + ' errors', await ev(() => [...new Set(window.__errs)].filter(e => !/WebSocket|localhost:1/.test(e)).slice(0, 6)));
} catch (e) { say(name + ' FAILED', String(e).slice(0, 400)); } }
await d.deleteSession(); process.exit(0);
