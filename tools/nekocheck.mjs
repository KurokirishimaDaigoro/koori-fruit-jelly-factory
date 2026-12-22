// 満杯中のまねきねこ（要判断22 の案イ）の実ブラウザ確認（http://localhost:8080 で index.html を出しておく）
//   node tools/nekocheck.mjs [出力フォルダ] [--off]   （既定は neko.fullOn=true にして試す。--off で false にして比べる。本体の既定は false）
// DAY1: 見本の手でゼリー受けを満杯にする → まねきねこを0.5秒リズムで本物のクリックでたたく → 効き（boost）と来客を記録
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'docs/screens/neko', OFF = process.argv.includes('--off');
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
await page.goto('http://localhost:8080/?seed=5&speed=1');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); });
await page.reload();
await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
await page.evaluate(OFF => { __kfj.CFG.neko.fullOn = !OFF; }, OFF);
await page.click('#mGo'); await page.waitForTimeout(300);
const pos = (lx, ly) => page.evaluate(([lx, ly]) => { const R = __kfj.R, r = R.cv.getBoundingClientRect(); return { x: r.left + R.ox + lx * R.scale, y: r.top + R.oy + ly * R.scale }; }, [lx, ly]);
const S = () => page.evaluate(() => { const g = __kfj.g; return { t: +g.time.toFixed(1), full: g.tankFull, boost: +g.neko.boost.toFixed(3), combo: g.neko.combo, q: g.queue.length, lv: g.queueLevel(), arrivals: g.stats.arrivals }; });
const say = s => console.log(s);
// 1) 見本の手で満杯にする
for (let i = 0; i < 80; i++) { const s = await S(); if (s.full) break;
  const p = await page.evaluate(async () => { const PZ = await import('./src/game/puzzle.js'); const g = __kfj.g, h = PZ.bestGroup(g); return h && !PZ.overAim(g, h.g) ? [PZ.cellX(g, h.x), PZ.cellY(g, h.y)] : null; });
  if (p) { const c = await pos(p[0], p[1]); await page.mouse.click(c.x, c.y); } await page.waitForTimeout(500); }
const s0 = await S(); say('満杯になった ' + JSON.stringify(s0));
// 2) まねきねこを 0.5秒リズムで10秒たたく（満杯のあいだ）
const nk = await page.evaluate(() => { const n = __kfj.g.L.neko; return [n.x, n.y - 8]; }), nc = await pos(nk[0], nk[1]);
const log = [];
for (let k = 0; k < 20; k++) { await page.mouse.click(nc.x, nc.y); await page.waitForTimeout(500); if (k % 4 === 3) log.push(await S()); if (k === 15) await page.screenshot({ path: OUT + '/neko-1-full' + (OFF ? '-off' : '') + '.png' }); }
say('たたいている ' + log.map(s => `t${s.t} 満杯${s.full ? '○' : '×'} 効き${s.boost} コンボ${s.combo}`).join(' / '));
const s1 = await S(); say(`10秒で来た客 ${s1.arrivals - s0.arrivals} 人（効き ${s1.boost}）`);
// 3) 手を止めて、満杯でなくなったあと効きがふつうの上限（0.35）まで戻るか
for (let i = 0; i < 30; i++) { await page.waitForTimeout(500); const s = await S(); if (!s.full) { await page.waitForTimeout(2000); break; } }
say('手を止めたあと ' + JSON.stringify(await S()));
await page.screenshot({ path: OUT + '/neko-2-after' + (OFF ? '-off' : '') + '.png' });
say('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 3).join(' | '));
await b.close();
