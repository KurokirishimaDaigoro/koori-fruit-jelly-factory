// tools/freezeshot.mjs の frozenShot の確認（2026-12-23、PR #19 のレビュー指摘）: 見本の手（setInterval で 100ms ごとに g.tapCell・
// g.tapCustomer を呼ぶ）を回したまま撮っても、撮るあいだに盤面・工場・コップが変わらず、操作は止められ、撮ったあとはまた動くこと
//   python3 -m http.server 8080 &  node tools/freezecheck.mjs
import { frozenShot } from './freezeshot.mjs';
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 } });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
await page.goto('http://localhost:8080/?seed=7&speed=1');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); }); await page.reload();
await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
await page.click('#mGo');
await page.evaluate(async () => { const PZ = await import('./src/game/puzzle.js'); globalThis.__taps = 0;
  globalThis.__play = setInterval(() => { const g = __kfj.g; if (g.state !== 'play') return; const h = PZ.bestGroup(g); if (h) { g.tapCell(h.x, h.y); __taps++; }
    const i = g.cust.findIndex(c => c && c.st === 'wait'); if (i >= 0) g.tapCustomer(i); }, 100); });
await page.waitForTimeout(3000);
// 状態: 盤面（どのマスに何があるか）・工場の中・落ちる途中・ゼリー・コップ・時間。タップで変わるものをすべて入れる
const S = () => page.evaluate(() => { const g = __kfj.g; return { t: g.time, grid: JSON.stringify(g.grid.map(c => c && [c.t, c.frozen])), bodies: g.bodies.length, spawn: g.spawnQ.length,
  jelly: g.jelly.reduce((s, j) => s + j.x + j.y, 0), cups: g.cust.map(cu => cu && [cu.cup.vol, cu.boost]), earned: g.earned }; });
const taps0 = await page.evaluate(() => __taps);
const f = await frozenShot(page, S, '/tmp/claude-0/s/460817853360/scratchpad/freezecheck.png');
const taps1 = await page.evaluate(() => __taps);
await page.waitForTimeout(1500); const s3 = await S();
const ok1 = f.same, ok2 = f.blocked > 0, ok3 = s3.t < f.s.t - 0.5;
console.log(`${ok1 ? 'OK' : 'NG'} 撮るあいだ、盤面・工場・ゼリー・コップ・時間が変わらない`);
console.log(`${ok2 ? 'OK' : 'NG'} 見本の手は動こうとしたが止められた（止めた操作 ${f.blocked}回、見本の手が回った回数 ${taps1 - taps0}）`);
console.log(`${ok3 ? 'OK' : 'NG'} 撮ったあとは、また動く（時間 ${f.s.t.toFixed(2)} → ${s3.t.toFixed(2)}）`);
console.log('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 3).join(' | '));
console.log(ok1 && ok2 && ok3 && !errs.length ? 'すべて OK' : 'NG あり');
await b.close();
