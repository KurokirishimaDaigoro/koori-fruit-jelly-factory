// 音を実ブラウザで確かめる: 1日の一部を見本の手で遊び、スピーカーに出る音そのものを録音する（約45秒）。
// 素材2つの読み込み・BGM が開店で始まりポーズで止まること・消音・コンソールエラーも見る
//   python3 -m http.server 8080 &  node tools/audiocheck.mjs [出力フォルダ] [DAY] [パーツ 例: bell=2,cut3=1] [秒] [CPUを何分の1に遅くするか]
import { createRequire } from 'module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'audiocheck', DAY = +(process.argv[3] || 1), GIVE = (process.argv[4] || '').split(',').filter(Boolean).map(s => s.split('=')), SEC = +(process.argv[5] || 25);
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await b.newPage({ viewport: { width: 390, height: 844 } }); const CPU = +(process.argv[6] || 1);
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => ['error', 'warning'].includes(m.type()) && errs.push(m.text()));
await page.addInitScript(() => { // 出口につながる音を、録音にも分ける。音量の計測も同じところで
  const c0 = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (n, ...a) { if (n === this.context.destination && !this.context.__rec) { const d = this.context.__rec = this.context.createMediaStreamDestination(), an = globalThis.__an = this.context.createAnalyser(); an.fftSize = 8192; c0.call(this, d); c0.call(this, an); globalThis.__dest = d; } return c0.call(this, n, ...a); };
  globalThis.__rms = () => { if (!globalThis.__an) return null; const d = new Float32Array(8192); __an.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((s, x) => s + x * x, 0) / 8192); };
});
await page.goto('http://localhost:8080/?seed=21&speed=1');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); }); await page.reload();
await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
if (CPU > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
await page.click('#mGo'); await page.waitForFunction(() => __kfj.A.ready); await page.evaluate(() => __kfj.A.ready);
const ok = (n, c, x = '') => { console.log((c ? '  OK  ' : '  NG  ') + n + ' ' + x); if (!c) process.exitCode = 1; };
ok('素材2つが読めた', await page.evaluate(() => !!(__kfj.A.fx && __kfj.A.music)), JSON.stringify(await page.evaluate(() => ({ fx: __kfj.A.fx?.duration, music: __kfj.A.music?.duration, rate: __kfj.A.AC.sampleRate, state: __kfj.A.AC.state }))));
await page.evaluate(async ({ DAY, GIVE }) => {
  const { PARTS } = await import('./src/game/config.js'), PZ = await import('./src/game/puzzle.js'), g = __kfj.g;
  for (const [id, n] of GIVE) for (let i = 0; i < +n; i++) { const p = PARTS.find(q => q.id === id); if (p.cut) { g.takePart(p); const k = g.slots.findIndex(x => x == null); g.placePending(k >= 0 ? k : 0); } else g.applyPart(p); }
  if (DAY > 1) { g.day = DAY - 1; g.nextDay(); }
  const n = globalThis.__n = {}, o = __kfj.A.onEvents.bind(__kfj.A); globalThis.__gap = []; let t0 = performance.now();
  __kfj.A.onEvents = (evs, st) => { for (const e of evs) n[e.type] = (n[e.type] || 0) + 1; const t = performance.now(); __gap.push(t - t0); t0 = t; globalThis.__peak = Math.max(globalThis.__peak || 0, __kfj.A.voices.size); return o(evs, st); };
  const ch = []; const r = globalThis.__mr = new MediaRecorder(__dest.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 160000 }); r.ondataavailable = e => ch.push(e.data);
  globalThis.__stop = () => new Promise(res => { r.onstop = async () => { const u = new Uint8Array(await new Blob(ch).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); res(btoa(s)); }; r.stop(); }); r.start();
  setInterval(() => { if (g.state !== 'play' || globalThis.__hold) return; const h = PZ.bestGroup(g); if (h && !PZ.overAim(g, h.g)) g.tapCell(h.x, h.y); const i = g.cust.findIndex(c => c && c.st === 'wait' && c.cup.cur); if (i >= 0) g.tapCustomer(i); }, 900);
}, { DAY, GIVE });
await page.waitForTimeout(1500);
ok('BGM が鳴っている', await page.evaluate(() => !!__kfj.A.track && __rms() > 0.003), 'rms ' + (await page.evaluate(() => __rms())).toFixed(4));
await page.waitForTimeout(SEC * 1000);
fs.writeFileSync(`${OUT}/day${DAY}.webm`, Buffer.from(await page.evaluate(() => __stop()), 'base64'));
console.log('出来事', JSON.stringify(await page.evaluate(() => __n)), '同時発音の最大', await page.evaluate(() => __peak));
const gap = (await page.evaluate(() => __gap)).slice(5).sort((a, b) => a - b); console.log(`コマの間 中央 ${gap[gap.length >> 1].toFixed(0)}ms 95% ${gap[Math.floor(gap.length * .95)].toFixed(0)}ms`);
if (await page.evaluate(() => __kfj.g.state === 'play')) {
  await page.evaluate(() => { globalThis.__hold = true; }); // 見本の手は画面を通らないので、ポーズの前に止める
  await page.click('#bMenu'); await page.waitForTimeout(900);
  ok('ポーズで無音になる', await page.evaluate(() => !__kfj.A.track && __rms() < 0.001), 'rms ' + (await page.evaluate(() => __rms())).toFixed(5));
  await page.click('#mGo'); await page.waitForTimeout(700);
  ok('つづけると BGM が戻る', await page.evaluate(() => !!__kfj.A.track && __rms() > 0.003));
  await page.click('#bMenu'); await page.click('#oSnd'); await page.click('#mGo'); await page.waitForTimeout(600); // 画面のボタンで消す
  ok('サウンド OFF で無音', await page.evaluate(() => __rms() < 0.001));
}
console.log('コンソールのエラー・警告 ' + errs.length + ' ' + errs.slice(0, 3).join(' | '));
await b.close();
