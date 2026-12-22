// 「工場がいっぱい！」の再現（2026-12-23 kawa の報告）。人の手のように、工場がいっぱいでも盤面の3つ以上のまとまりを速く押し続ける
//   node tools/fullrepro.mjs [URL] [出力png]   （URL の既定は http://localhost:8080）
// 修正前の main（port 8081 で出した）では DAY1 の開始4秒ほどで工場が64個をこえ、「工場がいっぱい！」が出て盤面が止まった。修正後は出ない
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL = process.argv[2] || 'http://localhost:8080', PNG = process.argv[3] || 'docs/screens/bowl/fullrepro.png';
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await page.goto(URL + '/?seed=3&speed=1');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); }); await page.reload();
await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
await page.evaluate(() => { const A = __kfj.A, f = A.onEvents.bind(A); globalThis.__ev = {}; A.onEvents = evs => { for (const e of evs) __ev[e.type] = (__ev[e.type] || 0) + 1; return f(evs); }; });
await page.click('#mGo'); await page.waitForTimeout(300);
const pos = (lx, ly) => page.evaluate(([lx, ly]) => { const R = __kfj.R, r = R.cv.getBoundingClientRect(); return { x: r.left + R.ox + lx * R.scale, y: r.top + R.oy + ly * R.scale }; }, [lx, ly]);
let shot = false, maxN = 0;
for (let i = 0; i < 300; i++) {
  // 人の手: 盤面のどこかの3つ以上のまとまりをタップ（ボットの見本の手とちがい、工場がいっぱいでも押す）
  const p = await page.evaluate(async () => { const PZ = await import('./src/game/puzzle.js'); const g = __kfj.g;
    for (let x = 0; x < g.cols; x++) for (let y = 0; y < g.rows; y++) { const c = g.grid[x][y]; if (!c || c.frozen) continue; const gr = PZ.findGroup(g, x, y); if (gr && gr.length >= 3) return [PZ.cellX(g, x), PZ.cellY(g, y)]; } return null; });
  if (p) { const c = await pos(p[0], p[1]); await page.mouse.click(c.x, c.y); }
  await page.waitForTimeout(80);
  const st = await page.evaluate(() => ({ n: __kfj.g.bodies.filter(b => !b.ice).length, full: __ev.full || 0, t: +__kfj.g.time.toFixed(1) }));
  maxN = Math.max(maxN, st.n);
  if (!shot && (st.full > 0 || st.n >= 64)) { await page.waitForTimeout(150); await page.screenshot({ path: PNG }); shot = true; console.log((st.full ? '工場がいっぱい！ が出た ' : '工場が64個以上（いっぱい！は出ない） ') + JSON.stringify(st)); }
}
console.log('工場の中の最大', maxN, '／ full イベント', await page.evaluate(() => __ev.full || 0), '／ そのままゼリーにした', await page.evaluate(() => __kfj.g.stats.crushOver || 0));
await b.close();
