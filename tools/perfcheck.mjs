// 実ブラウザで、後半の重い日（パーツ全部・DAY9 おまつり）の1刻みの重さを測る（2026-12-23）
//   python3 -m http.server 8080 &  node tools/perfcheck.mjs [出力フォルダ] [CPU を何倍遅くするか（既定 4。スマホの目安）]
// ゲーム側（g.step）と描画（R.draw）の時間、フレームの間隔、ゼリーとフルーツの数の最大を出す。見本の手をページの中で回す
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'docs/screens/perf', SLOW = +(process.argv[3] || 4);
import fs from 'node:fs'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
await page.goto('http://localhost:8080/?seed=31&speed=1');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); }); await page.reload();
await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
await page.click('#mGo'); await page.waitForTimeout(200);
await page.evaluate(async () => {
  const { PARTS } = await import('./src/game/config.js'); const g = __kfj.g;
  for (const p of PARTS) { const n = p.max || 3; for (let k = 0; k < n; k++) { if (p.cut) { const i = g.slots.findIndex(s => s == null); g.own[p.id] = (g.own[p.id] || 0) + 1; g.slots[i >= 0 ? i : k % g.slots.length] = p.cut; } else g.applyPart(p); } }
  g.day = 8; g.nextDay();
});
const cdp = await page.context().newCDPSession(page); if (SLOW > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
const res = await page.evaluate(async () => {
  const PZ = await import('./src/game/puzzle.js'); const g = __kfj.g, R = __kfj.R;
  const st = [], dr = [], fr = []; let maxJ = 0, maxB = 0, last = performance.now();
  const s0 = g.step.bind(g); g.step = dt => { const a = performance.now(); s0(dt); st.push(performance.now() - a); maxJ = Math.max(maxJ, g.jelly.length); maxB = Math.max(maxB, g.bodies.length); };
  const d0 = R.draw.bind(R); R.draw = x => { const a = performance.now(); d0(x); dr.push(performance.now() - a); const n = performance.now(); fr.push(n - last); last = n; };
  const play = setInterval(() => { if (g.state !== 'play') return; const h = PZ.bestGroup(g); if (h) g.tapCell(h.x, h.y); const i = g.cust.findIndex(c => c && c.st === 'wait' && c.cup.cur); if (i >= 0) g.tapCustomer(i); }, 300);
  await new Promise(r => setTimeout(r, 30000)); clearInterval(play);
  const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return +s[Math.floor(s.length * p)].toFixed(2); };
  return { day: g.day, state: g.state, t: +g.time.toFixed(1), steps: st.length, frames: fr.length, step: { med: q(st, 0.5), p95: q(st, 0.95), max: q(st, 0.999) }, draw: { med: q(dr, 0.5), p95: q(dr, 0.95) }, frameGap: { med: q(fr, 0.5), p95: q(fr, 0.95) }, maxJelly: maxJ, maxBodies: maxB };
});
await page.screenshot({ path: `${OUT}/perf-day9-max.png` });
console.log(`CPU ×${SLOW} 遅く: ` + JSON.stringify(res));
console.log('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 3).join(' | '));
await b.close();
