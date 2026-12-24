// 呼び込みベルの「行列ボーナス」を実ブラウザで確かめる: ベル2つで DAY9 を開き、行列が注意の段階以上のときに売れた瞬間を止めて撮る。
// 売値が「ふつうの値段 × rush」になっているか、段階が下のときはボーナスが付かないかも見る（1分以内に終わる）
//   python3 -m http.server 8080 &  node tools/bellrushcheck.mjs [出力フォルダ]
import { createRequire } from 'module';
import fs from 'node:fs';
import { frozenShot } from './freezeshot.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'docs/screens/bell-rush'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
await page.goto('http://localhost:8080/?seed=21&speed=1');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); }); await page.reload();
await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
await page.click('#mGo'); await page.waitForTimeout(300);
await page.evaluate(async () => { const { PARTS } = await import('./src/game/config.js'); const g = __kfj.g;
  for (let i = 0; i < 2; i++) g.applyPart(PARTS.find(p => p.id === 'bell'));
  globalThis.__sales = []; const e0 = g.emit.bind(g);
  g.emit = (type, o) => { if (type === 'sale') __sales.push({ rush: o.rush, price: o.price, lv: g.queueLv, t: +g.time.toFixed(1) }); return e0(type, o); };
  g.day = 8; g.nextDay();
  // 見本の手: 最善のマッチを打つ。行列が注意になるまでは、ゆっくり
  setInterval(() => { if (g.state !== 'play') return; const h = g.hint; if (h) g.tapCell(h.x, h.y); }, 1500); });
await page.waitForFunction(() => __kfj.g.state === 'play');
const S = () => page.evaluate(() => { const g = __kfj.g; return { t: +g.time.toFixed(1), earned: g.earned, q: g.queue.length, lv: g.queueLv, n: __sales.length }; });
let shot = null; const t0 = Date.now();
while (Date.now() - t0 < 55000) {
  const r = await page.evaluate(() => ({ st: __kfj.g.state, last: __sales.at(-1) }));
  if (r.st !== 'play') break;
  if (r.last && r.last.rush > 1) { shot = await frozenShot(page, S, `${OUT}/rush.png`); break; }
  await page.waitForTimeout(40);
}
const sales = await page.evaluate(() => __sales);
console.log('売れた記録', JSON.stringify(sales));
console.log(shot ? `ボーナスの場面 ${JSON.stringify(shot.s)}${shot.same ? '' : ' NG 撮るあいだに変わった'}` : 'NG ボーナスの場面が来なかった');
console.log(sales.length && sales.every(s => (s.lv >= 1) === (s.rush > 1)) ? 'OK 段階1以上のときだけボーナス' : 'NG 段階とボーナスが合わない（か、1杯も売れていない）');
console.log('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 3).join(' | '));
await b.close();
