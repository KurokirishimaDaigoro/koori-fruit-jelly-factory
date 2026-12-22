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
  // 判定はゲームの1刻みごと（g.step を包む）。見つけたら、その刻みのあとは g.step を空にして、シミュレーションを止める
  // （main.js のループも g.step を呼ぶので、一緒に止まる。描画は止まった状態を描きつづける）。ゲームの中身は変えない
  const r = await page.evaluate(async day => {
    const PZ = await import('./src/game/puzzle.js'); const { CFG } = await import('./src/game/config.js'); const g = __kfj.g;
    g.day = day - 1; g.nextDay();
    const streak = new Map(), last = new Map(); let hit = null, tap = 0;
    const snap = () => ({ t: +g.t.toFixed(4), time: +g.time.toFixed(4), jelly: g.jelly.length, pos: +g.jelly.reduce((s, j) => s + j.x + j.y, 0).toFixed(4), cups: g.cust.map(cu => cu ? +cu.cup.vol.toFixed(4) : null) });
    const step0 = g.step.bind(g);
    g.step = dt => {
      if (hit) return; // 止めている
      if (g.state === 'play' && (tap -= dt) <= 0) { tap = 0.4; const h = PZ.bestGroup(g); if (h && !PZ.overAim(g, h.g)) g.tapCell(h.x, h.y); }
      const before = g.cust.map(cu => cu && cu.st === 'wait' ? { cu, vol: cu.cup.vol } : null);
      step0(dt);
      if (g.state !== 'play') return;
      before.forEach((b, i) => {
        if (!b || hit) return; const cu = b.cu;
        if (g.cust[i] !== cu || cu.st !== 'wait' || cu.cup.vol >= CFG.cup.size - 1e-4) { streak.delete(cu); return; }
        let have = 0; for (const j of g.jelly) if (!j.ice && cu.want.includes(j.t)) have += j.vol;
        const n = g.L.nozzle(i); let block = false;
        for (const j of g.jelly) if (!j.ice && !cu.want.includes(j.t) && Math.hypot(n.x - j.x, n.y - j.y) < j.r + CFG.cup.catch + 4) { block = true; break; }
        const drank = cu.cup.cur || cu.cup.vol > b.vol + 1e-9;
        if (have < 0.3 || drank || !block) { streak.delete(cu); return; }
        const t = (streak.get(cu) || 0) + dt; streak.set(cu, t);
        if (t >= 2) hit = { i, want: cu.want, have: +have.toFixed(2), sec: +t.toFixed(2), day: g.day, at: snap() };
      });
    };
    await new Promise(r => { const w = setInterval(() => { if (hit || g.state !== 'play') { clearInterval(w); r(); } }, 50); });
    return hit;
  }, day);
  if (r) {
    await page.waitForTimeout(300); // 止まった状態が描かれるのを待つ
    await page.screenshot({ path: `${OUT}/buried.png` });
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => { const g = __kfj.g; return { t: +g.t.toFixed(4), time: +g.time.toFixed(4), jelly: g.jelly.length, pos: +g.jelly.reduce((s, j) => s + j.x + j.y, 0).toFixed(4), cups: g.cust.map(cu => cu ? +cu.cup.vol.toFixed(4) : null) }; });
    r.same = JSON.stringify(after) === JSON.stringify(r.at); // 撮影の前後で、見つけたときの状態から1刻みも進んでいない
    found = r; break;
  }
}
console.log(found ? `見つかった ${JSON.stringify(found)}\n撮影の前後で状態が見つけたときと同じ（止まっている）: ${found.same ? 'OK' : 'NG'}` : '2秒以上ふさがれた場面は見つからなかった');
console.log('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 3).join(' | '));
await b.close();
