// why is the sky over Frost Base black on an iPhone? old and new game, first map and after others, menu and match
import { remote } from 'webdriverio'; import path from 'path'; import fs from 'fs'; import { serve } from './srv.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms)), say = (k, v) => console.log('RESULT', k, typeof v === 'string' ? v : JSON.stringify(v));
await serve(path.resolve('../..'), 8123); await serve(path.resolve('../../old'), 8124); const body = fs.readFileSync('probe.js', 'utf8');
const d = await remote({ hostname: '127.0.0.1', port: 4723, logLevel: 'error', connectionRetryTimeout: 900000, connectionRetryCount: 1, capabilities: {
  platformName: 'iOS', browserName: 'Safari', 'appium:automationName': 'XCUITest', 'appium:udid': process.env.UDID, 'appium:deviceName': process.env.DEV, 'appium:platformVersion': process.env.IOS,
  'appium:orientation': 'LANDSCAPE', 'appium:newCommandTimeout': 900, 'appium:simulatorStartupTimeout': 600000, 'appium:wdaLaunchTimeout': 600000, 'appium:wdaConnectionTimeout': 600000, 'appium:webviewConnectTimeout': 90000, 'appium:safariInitialUrl': 'about:blank', 'appium:webkitResponseTimeout': 120000 } });
let n = 0; const shot = async k => fs.writeFileSync(`out/${String(++n).padStart(2, '0')}-${k}.png`, Buffer.from(await d.takeScreenshot(), 'base64'));
const ev = (f, ...a) => d.execute(f, ...a), probe = () => d.execute(`return (async()=>{${body}})()`);
const boot = async (port, map) => { await d.url(`http://localhost:${port}/index.html?vb.map=%22${map}%22&vb.ch=%22rust%22&vb.name=%22Sim%22&vb.mode=%22ffa%22&vb.tp=false`); await sleep(2500);
  for (let i = 0; i < 60; i++) { if (await ev(() => !!(window.VB_CHARS && VB_CHARS.ok && window.VB_DEBUG && VB_DEBUG.menuModels.length)).catch(() => false)) break; await sleep(1500); } await ev(() => VB_INTRO()); };
const errs = () => ev(() => [...new Set(window.__errs)].filter(e => !/localhost:1/.test(e)).slice(0, 8));
const step = async (k, f) => { try { await f(); } catch (e) { say(k + ' FAILED', String(e).slice(0, 400)); } };
for (const [v, port] of [['new', 8123], ['old', 8124]]) {
  await step(v, async () => { await boot(port, 'frost'); await sleep(9000); await shot(v + '-frost-first'); say('SKY ' + v + ' first', await probe()); say(v + ' errors', await errs()); });
  await step(v + ' match', async () => { await ev(() => VB_DEBUG.startPractice()); await sleep(9000); await ev(() => { VB_DEBUG.me.pitch = 0.35; }); await sleep(500); await shot(v + '-frost-match'); });
  await step(v + ' after dust', async () => { await boot(port, 'dust'); await sleep(4000); await shot(v + '-dust'); await ev(() => document.querySelector('[data-map="frost"]').click()); await sleep(11000); await shot(v + '-frost-second'); say('SKY ' + v + ' second', await probe()); });
}
await d.deleteSession(); process.exit(0);
