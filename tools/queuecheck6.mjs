// 行列の実ブラウザ確認その2（http://localhost:8080 で index.html を出しておく）
//   node tools/queuecheck6.mjs [出力フォルダ]
// まちあいベンチ4つ（行列28マス＝6列）で、DAY9 を少し遊んでから手を止め、6列が全部埋まるまで・危険・あふれを撮る。
// 受け皿の高さは同じなので、6列だとマスが小さくなる。重なりや見切れがないかを見る
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'docs/screens/queue', TUT = process.argv.includes('--tut'); // --tut: チュートリアルを残す（吹き出しと警告の帯が重ならないかを見る）
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
await page.goto('http://localhost:8080/?seed=11&speed=1');
await page.evaluate(TUT => { localStorage.clear(); if (!TUT) localStorage.setItem('kfj_tut', '1'); }, TUT);
await page.reload();
await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
await page.click('#mGo'); await page.waitForTimeout(300);
const S = () => page.evaluate(() => { const g = __kfj.g; const sl = g.L.qSlot(0, g.queueCap()), last = g.L.qSlot(g.queueCap() - 1, g.queueCap());
  return { day: g.day, st: g.state, t: +g.time.toFixed(1), q: g.queue.length, cap: g.queueCap(), rows: sl.rows, slot: +sl.s.toFixed(1), lastY: +last.y.toFixed(1), trayTop: g.L.tray.y0 + g.L.tray.head, lv: g.queueLevel(), ovf: g.overflowed }; });
// ベンチ4つ（パーツの付け方は耐久チェックと同じ applyPart）→ DAY9 へ
await page.evaluate(async () => { const { PARTS } = await import('./src/game/config.js'); const g = __kfj.g; const bench = PARTS.find(p => p.id === 'bench'); for (let i = 0; i < 4; i++) g.applyPart(bench); g.day = 8; g.nextDay(); });
await page.waitForFunction(() => __kfj.g.state === 'play' && document.getElementById('modal').hidden).catch(() => {});
console.log('DAY9 開店（ベンチ4）' + JSON.stringify(await S()));
const marks = [[s => s.q >= 6, 'queue6-1-rows2', '2列'], [s => s.q >= 21, 'queue6-2-rows5', '5列目'], [s => s.lv >= 3, 'queue6-3-danger', '危険'], [s => s.q >= 26, 'queue6-4-rows6', '6列目まで']];
for (let i = 0, m = 0; i < 1500 && m < marks.length; i++) { const s = await S(); if (s.st !== 'play') break;
  if (marks[m][0](s)) { await page.waitForTimeout(150); await page.screenshot({ path: OUT + '/' + marks[m][1] + '.png' }); const s2 = await S(); if (marks[m][0](s2)) { console.log(marks[m][2] + ' ' + JSON.stringify(s2)); m++; } continue; }
  await page.waitForTimeout(100); }
for (let i = 0; i < 400; i++) { const s = await S(); if (s.st !== 'play') break; await page.waitForTimeout(100); }
console.log('閉店 ' + JSON.stringify(await S()));
await page.waitForFunction(() => !document.getElementById('modal').hidden); await page.waitForTimeout(300);
console.log('結果画面: ' + (await page.locator('#mCard').innerText()).replace(/\n+/g, ' / '));
console.log('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 5).join(' | '));
await b.close();
