// 強い組み合わせで、プレイヤーが何もしないとどうなるか（2026-12-23、要判断10 の材料）: パーツを付けて DAY9（おまつり）を開き、
// 手を一切出さずに（自動ピックだけが打つ）1日を見る。行列の長さ・売上・あふれを記録し、残り30秒の場面を止めて撮る
//   python3 -m http.server 8080 &  node tools/handsoffcheck.mjs [出力フォルダ] [パーツ 例: tank=4,pick=2]
import { createRequire } from 'module';
import { frozenShot } from './freezeshot.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'docs/screens/handsoff', GIVE = (process.argv[3] || 'tank=4,pick=2').split(',').map(x => x.split('='));
import fs from 'node:fs'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
await page.goto('http://localhost:8080/?seed=21&speed=1');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); }); await page.reload();
await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
await page.click('#mGo'); await page.waitForTimeout(300);
await page.evaluate(async give => { const { PARTS } = await import('./src/game/config.js'); const g = __kfj.g;
  for (const [id, n] of give) { const p = PARTS.find(q => q.id === id); for (let i = 0; i < +n; i++) g.applyPart(p); }
  g.day = 8; g.nextDay(); }, GIVE);
await page.waitForFunction(() => __kfj.g.state === 'play');
const S = () => page.evaluate(async () => { const TK = await import('./src/game/tank.js'); const g = __kfj.g;
  return { day: g.day, st: g.state, t: +g.time.toFixed(1), earned: g.earned, quota: g.quota, q: g.queue.length, qcap: TK.queueCap(g), lv: g.queueLv, spill: +g.stats.spillSec.toFixed(1), sales: g.stats.sales, own: g.own }; });
const log = []; let shot = null, maxQ = 0;
for (let i = 0; i < 1200; i++) { const s = await S(); if (s.st !== 'play') break; maxQ = Math.max(maxQ, s.q);
  if (i % 50 === 0) log.push(s);
  if (!shot && s.t <= 30) shot = await frozenShot(page, S, `${OUT}/handsoff-30s.png`);
  await page.waitForTimeout(100); }
const end = await S();
console.log('パーツ ' + JSON.stringify(GIVE) + '・DAY9・手は出さない（自動ピックだけ）');
for (const s of log) console.log(`  残り ${s.t}秒  売上 ${s.earned}/${s.quota}  行列 ${s.q}/${s.qcap}  段階 ${s.lv}  あふれ ${s.spill}秒`);
if (shot) console.log(`残り30秒の場面（止めて撮った）: 売上 ${shot.s.earned}/${shot.s.quota}・行列 ${shot.s.q}/${shot.s.qcap}・段階 ${shot.s.lv}${shot.same ? '' : '  NG 撮るあいだに状態が変わった'}`);
console.log(`終わり: 売上 ${end.earned}/${end.quota}（${end.earned >= end.quota ? 'ノルマ達成' : '未達'}）・行列の最大 ${maxQ}/${end.qcap}・あふれ ${end.spill}秒・${end.st}`);
console.log('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 3).join(' | '));
await b.close();
