// カップの自動受け渡し（CFG.stock.auto、要判断29）の実ブラウザ確認（2026-12-23）
//   python3 -m http.server 8080 &  node tools/cupcheck.mjs [出力フォルダ]
// 1) 取りに来る（黄色の輪と「カップ」の札）→ 2) 持っていった瞬間 → 3) 選んだカップは持っていかない → 4) 見本の手で1日（カップ2つ）→ 5) 取りに来ている途中で「そこまで」
import { createRequire } from 'module';
import { frozenShot } from './freezeshot.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'docs/screens/cup';
import fs from 'node:fs'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
const say = s => console.log(s);
const boot = async seed => {
  await page.goto(`http://localhost:8080/?seed=${seed}&speed=1`);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); }); await page.reload();
  await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
  await page.click('#mGo'); await page.waitForTimeout(200);
};
// 行列にメロン・いちご・メロンを並べ、受けにいちご（味0）を入れてカップを満たす（席はふさぐ）
const scene = () => page.evaluate(async () => {
  const { PARTS } = await import('./src/game/config.js'); const TK = await import('./src/game/tank.js'); const g = __kfj.g;
  g.applyPart(PARTS.find(p => p.id === 'stock')); g.applyPart(PARTS.find(p => p.id === 'stock'));
  g.arriveT = 1e9; g.cust = g.cust.map(() => ({ want: [4], p: 999, mp: 999, st: 'serve', t: -1e9, look: 1, boost: 0, cup: { vol: 0, mix: [0, 0, 0, 0, 0], ice: 0, cur: null } }));
  while (TK.tankFlavorVol(g) < 9) TK.spawnJelly(g, 0, false, 1, 150); TK.spawnJelly(g, 0, true, 1, 150);
  for (let i = 0; i < 200; i++) TK.stepTank(g, 1 / 60);
  g.queue = [2, 0, 2, 3].map(w => Object.assign(TK.newCust(g), { want: [w] }));
  g.tapStock(0); return { stock: g.stocks.map(s => s && s.t), queue: g.queue.map(c => c.want[0]) };
});
const S = () => page.evaluate(() => { const g = __kfj.g; return { stocks: g.stocks.map(s => s && s.t), sel: g.stockSel, reach: (g.stockReach || []).map(r => r ? +r.t.toFixed(2) : null), queue: g.queue.map(c => c.want[0]), earned: g.earned, tip: g.tip && g.tip.s, btn: document.getElementById('toolRow').innerText.replace(/\n/g, ' ') }; });
const clip = { x: 0, y: 330, width: 390, height: 470 };
await boot(21);
say('場面 ' + JSON.stringify(await scene()));
await page.waitForTimeout(450); { const f = await frozenShot(page, S, `${OUT}/cup-1-reach.png`, { clip }); say('1) 取りに来ている ' + JSON.stringify(f.s) + (f.same ? '' : '  NG 撮るあいだに状態が変わった') + `  （止めているあいだに止めた操作 ${f.blocked}回）`); }
await page.waitForFunction(() => __kfj.g.stocks[0] === null, null, { timeout: 3000 }); await page.waitForTimeout(120);
{ const f = await frozenShot(page, S, `${OUT}/cup-2-take.png`, { clip }); say('2) 持っていった ' + JSON.stringify(f.s) + (f.same ? '' : '  NG 撮るあいだに状態が変わった') + `  （止めているあいだに止めた操作 ${f.blocked}回）`); }
// 3) カップ2つ目を満たし、選んでおく（とっておく）
await page.evaluate(() => { const g = __kfj.g; g.queue.push(Object.assign({}, g.queue[0], { want: [0], cup: { vol: 0, mix: [0, 0, 0, 0, 0], ice: 0, cur: null } })); g.tapStock(1); g.tapStock(1); }); // 1回目で満たし、2回目で選ぶ
await page.waitForTimeout(1500); say('3) 選んだカップ（とっておく） ' + JSON.stringify(await S())); await page.screenshot({ path: `${OUT}/cup-3-keep.png` });
await page.evaluate(() => __kfj.g.tapStock(1)); await page.waitForTimeout(1200); say('3b) 選ぶのをやめた ' + JSON.stringify(await S()));
// 4) 見本の手で1日（カップ2つを持たせる）。カップは受けが半分をこえたらすくう（客には渡さない＝自動に任せる）
await boot(22);
const day = await page.evaluate(async () => {
  const { PARTS } = await import('./src/game/config.js'); const PZ = await import('./src/game/puzzle.js'); const TK = await import('./src/game/tank.js'); const g = __kfj.g;
  g.applyPart(PARTS.find(p => p.id === 'stock')); g.applyPart(PARTS.find(p => p.id === 'stock')); g.day = 3; g.nextDay();
  const iv = setInterval(() => { if (g.state !== 'play') return; const h = PZ.bestGroup(g); if (h && !PZ.overAim(g, h.g)) g.tapCell(h.x, h.y);
    const e = g.stocks.findIndex(s => !s); if (e >= 0 && TK.tankFlavorVol(g) / g.S.cap > 0.5) g.tapStock(e); }, 350);
  await new Promise(r => { const w = setInterval(() => { if (g.state !== 'play') { clearInterval(w); r(); } }, 200); });
  clearInterval(iv); return { day: g.day, earned: g.earned, quota: g.quota, auto: g.stats.stockAuto || 0, fills: g.stats.stockFills, sales: g.stats.sales, cleared: g.cleared, overflow: g.overflowed };
});
await page.waitForTimeout(1500); await page.screenshot({ path: `${OUT}/cup-4-day.png` });
say('4) 見本の手で1日 ' + JSON.stringify(day));
// 5) 取りに来ている途中で「そこまで」: 結果画面に輪が残らない（2026-12-23 の修正の確認）
await boot(21); await scene(); await page.waitForTimeout(450); const r5a = await S();
await page.evaluate(() => __kfj.g.endDay()); await page.waitForFunction(() => __kfj.g.state === 'result', null, { timeout: 5000 }); await page.waitForTimeout(300);
const r5b = await S(); await page.screenshot({ path: `${OUT}/cup-5-dayend.png` });
say('5) 取りに来ている途中で「そこまで」 前 ' + JSON.stringify(r5a.reach) + ' → 結果画面 ' + JSON.stringify(r5b.reach) + (r5b.reach.some(x => x !== null) ? '  NG 輪が残っている' : '  OK'));
say('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 3).join(' | '));
await b.close();
