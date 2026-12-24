// 1つの出来事ごとの音の大きさを、BGM の上で測る（重要な音ほど大きいか。約40秒）
// 低音は小さなスピーカーで聞こえにくく耳にも弱いので、500Hz より下を落としてから測る
//   python3 -m http.server 8080 &  node tools/audiolevels.mjs [比べたい別の audio.js]
import { createRequire } from 'module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await b.newPage({ viewport: { width: 390, height: 844 } }); const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { const c0 = AudioNode.prototype.connect; AudioNode.prototype.connect = function (n, ...a) { if (n === this.context.destination && !globalThis.__an) { const an = globalThis.__an = this.context.createAnalyser(); an.fftSize = 2048; const hp = this.context.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500; c0.call(this, hp); c0.call(hp, an); } return c0.call(this, n, ...a); }; });
if (process.argv[2]) await page.route('**/src/audio/audio.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(process.argv[2], 'utf8') }));
await page.goto('http://localhost:8080/?seed=21'); await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
const r = await page.evaluate(async () => {
  const { Audio } = await import('./src/audio/audio.js'), A = new Audio(); A.init(); await A.ready; // ゲーム本体の音とは別に1つ作って鳴らす
  const st = { playing: true, day: 1, own: {}, queueLv: 0, combo: 0 }, d = new Float32Array(2048), fr = () => new Promise(q => requestAnimationFrame(q));
  const meas = async (ev, ms = 700) => { const t0 = performance.now(); let top = 0, first = ev; while (performance.now() - t0 < ms) { A.onEvents(first ? [first] : [], st); first = null; await fr(); __an.getFloatTimeDomainData(d); top = Math.max(top, Math.sqrt(d.reduce((s, x) => s + x * x, 0) / 2048)); } return 20 * Math.log10(top || 1e-9); };
  const T = [['BGMだけ', null], ['サイレン 危険', { type: 'siren', level: 3, strong: true }], ['サイレン 警告', { type: 'siren', level: 2, strong: true }], ['サイレン 警告(弱)', { type: 'siren', level: 2, strong: false }], ['あふれ閉店', { type: 'overflow' }], ['時間が減るあふれ', { type: 'spill', sec: 1.5, t: 0, x: 180 }], ['売れた', { type: 'sale', combo: 1, tier: 1, t: 0, x: 180 }], ['マッチ5', { type: 'match', n: 5, t: 0, x: 180 }], ['切れる(手)', { type: 'slice', t: 0, x: 180, r: 14, kick: 'player' }], ['ゼリーになる', { type: 'jelly', t: 0, x: 180, vol: .55 }], ['吸いはじめ', { type: 'suckStart', t: 0, x: 180 }], ['着地', { type: 'jellyLand', t: 0, x: 180, vol: .55 }], ['ノルマ達成', { type: 'quota' }], ['まねきねこ', { type: 'neko', combo: 3 }]];
  await meas(null, 1500); const out = [];
  for (const [n, e] of T) { const v = []; for (let i = 0; i < 3; i++) { A.met = false; v.push(await meas(e)); await meas(null, 250); } out.push([n, v.sort((a, b) => a - b)[1]]); }
  return out;
});
for (const [n, v] of r) console.log(v.toFixed(1).padStart(6) + ' dB  ' + n);
console.log('エラー ' + errs.length); await b.close();
