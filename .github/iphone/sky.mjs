// is the sky photo over Frost Base there every time? old and new game, many loads, sky and reflections
import { remote } from 'webdriverio'; import path from 'path'; import fs from 'fs'; import { serve } from './srv.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms)), say = (k, v) => console.log('RESULT', k, typeof v === 'string' ? v : JSON.stringify(v));
await serve(path.resolve('../..'), 8123); await serve(path.resolve('../../old'), 8124);
const d = await remote({ hostname: '127.0.0.1', port: 4723, logLevel: 'error', connectionRetryTimeout: 900000, connectionRetryCount: 1, capabilities: {
  platformName: 'iOS', browserName: 'Safari', 'appium:automationName': 'XCUITest', 'appium:udid': process.env.UDID, 'appium:deviceName': process.env.DEV, 'appium:platformVersion': process.env.IOS,
  'appium:orientation': 'LANDSCAPE', 'appium:newCommandTimeout': 900, 'appium:simulatorStartupTimeout': 600000, 'appium:wdaLaunchTimeout': 600000, 'appium:wdaConnectionTimeout': 600000, 'appium:webviewConnectTimeout': 90000, 'appium:safariInitialUrl': 'about:blank', 'appium:webkitResponseTimeout': 120000 } });
let n = 0; const shot = async k => fs.writeFileSync(`out/s${String(++n).padStart(2, '0')}-${k}.png`, Buffer.from(await d.takeScreenshot(), 'base64'));
const ev = (f, ...a) => d.execute(f, ...a);
const boot = async (port, map) => { await d.url(`http://localhost:${port}/index.html?vb.map=%22${map}%22&vb.ch=%22rust%22&vb.name=%22Sim%22&vb.mode=%22ffa%22&vb.tp=false`); await sleep(2500);
  for (let i = 0; i < 60; i++) { if (await ev(() => !!(window.VB_CHARS && VB_CHARS.ok && window.VB_DEBUG && VB_DEBUG.menuModels.length)).catch(() => false)) break; await sleep(1500); } await ev(() => VB_INTRO()); };
const look = () => ev(() => { const T = THREE, D = VB_DEBUG, R = D.renderer, W = D.world, dome = W.skyDome; if (!dome || !dome.material.map) return { sky: null }; const rt = new T.WebGLRenderTarget(4, 2), cam = new T.OrthographicCamera(-1, 1, 1, -1, -2, 2), px = new Uint8Array(32);
  const see = m => { const s = new T.Scene(), q = new T.Mesh(new T.SphereGeometry(1, 16, 12), m); s.add(q); R.setRenderTarget(rt); R.render(s, cam); R.readRenderTargetPixels(rt, 0, 0, 4, 2, px); R.setRenderTarget(null); return [...px.slice(4, 7)]; };
  return { sky: see(new T.MeshBasicMaterial({ map: dome.material.map, fog: false })), mirror: W.envRT ? see(new T.MeshStandardMaterial({ metalness: 1, roughness: 0.2, envMap: W.envRT.texture })) : null, tries: W.skyTries }; });
for (const [v, port] of [['new', 8123], ['old', 8124], ['new', 8123]]) { const o = [];
  for (let i = 0; i < 4; i++) try { await boot(port, 'frost'); await sleep(7000); const r = await look(); o.push(r); if (i === 0 || !r.sky || r.sky[0] + r.sky[1] + r.sky[2] < 20) await shot(v + '-frost-' + i); } catch (e) { say(v + ' FAILED', String(e).slice(0, 300)); }
  say('SKY ' + v + ' first map', o); const p = [];
  for (let i = 0; i < 4; i++) try { for (const m of ['dust', 'frost']) { await ev(m => document.querySelector(`[data-map="${m}"]`).click(), m); await sleep(7000); p.push(await look()); } } catch (e) { say(v + ' FAILED', String(e).slice(0, 300)); }
  say('SKY ' + v + ' dust and frost in turn', p); say(v + ' errors', await ev(() => [...new Set(window.__errs)].filter(e => !/localhost:1/.test(e)).slice(0, 8)));
}
await d.deleteSession(); process.exit(0);
