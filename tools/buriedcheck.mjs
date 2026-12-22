// 要判断5（吸い込み口は底）の実ブラウザ確認（2026-12-23）: 見本の手で遊び、席のお客さんが「欲しい味は受けにあるのに、口が違う味でふさがれて
// 2秒以上飲めない」場面を見つけたらスクリーンショットを撮る。見つからなければ、そう書く
//   python3 -m http.server 8080 &  node tools/buriedcheck.mjs [出力フォルダ]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'docs/screens/buried';
import fs from 'node:fs'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
let found = null;
for (const [seed, day] of [[41, 3], [42, 6], [43, 9], [44, 4], [45, 7]]) {
  await page.goto(`http://localhost:8080/?seed=${seed}&speed=1`);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); }); await page.reload();
  await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
  await page.click('#mGo'); await page.waitForTimeout(200);
  const r = await page.evaluate(async day => {
    const PZ = await import('./src/game/puzzle.js'); const { CFG } = await import('./src/game/config.js'); const g = __kfj.g;
    g.day = day - 1; g.nextDay();
    const streak = new Map(); let hit = null;
    const iv = setInterval(() => { if (g.state !== 'play') return; const h = PZ.bestGroup(g); if (h && !PZ.overAim(g, h.g)) g.tapCell(h.x, h.y); }, 400);
    const last = new Map();
    const mon = setInterval(() => {
      if (g.state !== 'play' || hit) return;
      g.cust.forEach((cu, i) => {
        if (!cu || cu.st !== 'wait' || cu.cup.vol >= CFG.cup.size - 1e-4) { streak.delete(cu); return; }
        let have = 0; for (const j of g.jelly) if (!j.ice && cu.want.includes(j.t)) have += j.vol;
        const n = g.L.nozzle(i); let block = false;
        for (const j of g.jelly) if (!j.ice && !cu.want.includes(j.t) && Math.hypot(n.x - j.x, n.y - j.y) < j.r + CFG.cup.catch + 4) { block = true; break; }
        const drank = cu.cup.cur || cu.cup.vol > (last.get(cu) || 0) + 1e-9; last.set(cu, cu.cup.vol);
        if (have < 0.3 || drank || !block) { streak.delete(cu); return; }
        const t = (streak.get(cu) || 0) + 0.1; streak.set(cu, t);
        if (t >= 2 && !hit) { hit = { i, want: cu.want, have: +have.toFixed(2), sec: +t.toFixed(1), time: +g.time.toFixed(1), day: g.day }; g.paused = true; }
      });
    }, 100);
    await new Promise(r => { const w = setInterval(() => { if (hit || g.state !== 'play') { clearInterval(w); r(); } }, 100); });
    clearInterval(iv); clearInterval(mon); return hit;
  }, day);
  if (r) { found = r; await page.screenshot({ path: `${OUT}/buried.png` }); break; }
}
console.log(found ? '見つかった ' + JSON.stringify(found) : '2秒以上ふさがれた場面は見つからなかった');
console.log('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 3).join(' | '));
await b.close();
