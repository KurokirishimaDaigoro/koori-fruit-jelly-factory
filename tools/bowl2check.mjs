// ボウルの形の通し確認・その2（http://localhost:8080 で index.html を出しておく）
//   node tools/bowl2check.mjs [出力フォルダ]
// 1) 大型ゼリー受け 0〜4つ: 受け口の8割5分までためて、口の幅と面の高さを撮る（段階ごとに口が広がるか）
// 2) あふれ・いい匂い・行列の警告が同時に起きる場面（呼び込みベル3つ、DAY9 おまつり、あふれを気にせず打つ）。サイレンは行列からだけ鳴るか
// 3) ポーズ → つづける（時計が止まって、また動く）
// 4) 行列があふれて閉店 → 結果画面 → もう一度（同じ日、行列は空、ノルマはおまけ）→ また遊べる
// 6) 客のコップから戻ったゼリーで受け口を超える（客があきらめる）: 上からこぼれて、時間は減らない。次の1つぶんだけ罰
// 5) DAY3 の開店: 序盤のあふれの軽さ（要判断25）が終わることを吹き出しで知らせる。DAY3 で1回あふれさせて、減る秒が3倍に戻ったか
import { createRequire } from 'module';
import { frozenShot } from './freezeshot.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'docs/screens/bowl2';
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
const say = s => console.log(s);
const boot = async seed => {
  await page.goto(`http://localhost:8080/?seed=${seed}&speed=1`);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); });
  await page.reload();
  await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
  await page.evaluate(() => { const A = __kfj.A, f = A.onEvents.bind(A); globalThis.__ev = {}; globalThis.__sirenWhile = { spill: 0, tankFull: 0 };
    A.onEvents = evs => { for (const e of evs) __ev[e.type] = (__ev[e.type] || 0) + 1;
      if (evs.some(e => e.type === 'siren')) { const g = __kfj.g; if ((g.spillFx || []).length) __sirenWhile.spill++; if (g.tankFull) __sirenWhile.tankFull++; }
      return f(evs); }; });
  await page.click('#mGo'); await page.waitForTimeout(300);
};
const S = () => page.evaluate(async () => { const TK = await import('./src/game/tank.js'); const g = __kfj.g, bw = TK.bowl(g);
  return { day: g.day, st: g.state, t: +g.time.toFixed(1), earned: g.earned, quota: g.quota, cap: g.S.cap, vol: +TK.tankFlavorVol(g).toFixed(1), rim: Math.round(bw.wr), depth: Math.round(bw.h), rimY: Math.round(bw.yR),
    aroma: +g.aroma.toFixed(2), spill: +g.stats.spillSec.toFixed(1), fx: (g.spillFx || []).length, q: g.queue.length, qcap: g.queueCap(), lv: g.queueLevel(), modal: !document.getElementById('modal').hidden }; });
// 見本の手を、ページの中で回す。brim: あふれる手は待つ
const autoplay = (gap, brim, tapCust = true) => page.evaluate(async ([gap, brim, tapCust]) => { const PZ = await import('./src/game/puzzle.js'); clearInterval(globalThis.__play);
  globalThis.__play = setInterval(() => { const g = __kfj.g; if (g.state !== 'play') return; const h = PZ.bestGroup(g); if (h && !(brim && PZ.overAim(g, h.g))) g.tapCell(h.x, h.y);
    if (tapCust) { const i = g.cust.findIndex(c => c && c.st === 'wait' && c.cup.cur); if (i >= 0) g.tapCustomer(i); } }, gap); }, [gap, brim, tapCust]);
const stop = () => page.evaluate(() => clearInterval(globalThis.__play));
const waitFor = async (fn, max = 600) => { for (let i = 0; i < max; i++) { const s = await S(); if (fn(s)) return s; if (s.st !== 'play') return null; await page.waitForTimeout(100); } return null; };

// 1) 大型ゼリー受け 0〜4つ
const rims = [];
for (let k = 0; k <= 4; k++) {
  await boot(11 + k);
  await page.evaluate(k => { const g = __kfj.g; for (let i = 0; i < k; i++) g.applyPart({ id: 'tank' }); }, k);
  await autoplay(300, true);
  const s = await waitFor(s => s.vol >= s.cap * 0.85);
  await stop();
  if (s) { await page.screenshot({ path: `${OUT}/stage-${k}.png`, clip: { x: 0, y: 545, width: 390, height: 215 } }); rims.push(s); say(`大型ゼリー受け ${k}つ ` + JSON.stringify(s)); }
  else say(`大型ゼリー受け ${k}つ: 8割5分まで ためられなかった`);
}
// 2) 同時に起きる場面
await boot(6);
await page.evaluate(() => { const g = __kfj.g; for (let i = 0; i < 3; i++) g.applyPart({ id: 'bell' }); g.day = 8; g.nextDay(); }); // DAY9（おまつり）、呼び込みベル3つ
await page.waitForFunction(() => __kfj.g.state === 'play');
await autoplay(350, false, false);
const s2 = await waitFor(s => s.lv >= 2 && s.aroma > 0.5 && s.fx > 0, 900);
if (s2) { const f = await frozenShot(page, S, `${OUT}/together.png`); say('あふれ・いい匂い・行列の警告が同時 ' + JSON.stringify(f.s) + (f.same ? '' : '  NG 撮るあいだに状態が変わった') + `  （止めているあいだに止めた操作 ${f.blocked}回）`); } else say('同時の場面は作れなかった ' + JSON.stringify(await S()));
// 3) ポーズ → つづける
const st = await S();
if (st.st === 'play') {
  await page.click('#bMenu'); await page.waitForTimeout(300);
  const t0 = (await S()).t; await page.waitForTimeout(1500); const t1 = (await S()).t;
  await page.screenshot({ path: `${OUT}/pause.png` });
  await page.click('#mGo'); await page.waitForTimeout(1500); const t2 = (await S()).t;
  say(`ポーズ: 止まっている間 ${t0}→${t1}、つづけたあと ${t1}→${t2}、モーダル ${(await S()).modal}`);
}
// 4) 行列があふれて閉店 → 結果 → もう一度
await autoplay(900, true, false); // ゆっくり打って客を待たせる
await page.waitForFunction(() => !document.getElementById('modal').hidden && __kfj.g.state === 'result', null, { timeout: 120000 }).catch(() => {});
await stop(); await page.waitForTimeout(400);
const r = await S(); await page.screenshot({ path: `${OUT}/result.png` });
say('結果 ' + JSON.stringify(r) + ' ' + (await page.locator('#mCard').innerText()).replace(/\n+/g, ' / ').slice(0, 120));
if (await page.locator('#mRetry').count()) {
  await page.click('#mRetry'); await page.waitForTimeout(800);
  const a = await S(); say('もう一度 ' + JSON.stringify(a));
  await autoplay(300, true); await page.waitForTimeout(4000); await stop();
  const c = await S(); await page.screenshot({ path: `${OUT}/retry.png` }); say('もう一度のあと4秒 ' + JSON.stringify(c));
}
// 5) DAY3 の開店
await boot(9);
const d2 = await page.evaluate(async () => { const g = __kfj.g; g.day = 1; g.nextDay(); return { day: g.day, tip: g.tip && g.tip.s }; }); // DAY2
const d3 = await page.evaluate(async () => { const g = __kfj.g; g.tip = null; g.nextDay(); /* DAY2 の吹き出しは75秒のうちに消えている */ return { day: g.day, tip: g.tip && g.tip.s }; }); // DAY3
await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/day3-tip.png` });
say('DAY2 の開店の吹き出し ' + JSON.stringify(d2.tip) + ' / DAY3 ' + JSON.stringify(d3.tip));
const per = await page.evaluate(async () => { const TK = await import('./src/game/tank.js'); const g = __kfj.g; g.cust = g.cust.map(() => null);
  const out = {}; for (const day of [2, 3]) { g.day = day; g.spillFree = 0; while (TK.tankFlavorVol(g) < g.S.cap - 1e-6) TK.spawnJelly(g, 0, false, 1, 120); const s0 = g.stats.spillSec; TK.spawnJelly(g, 0, false, 1, 120); out['DAY' + day] = +(g.stats.spillSec - s0).toFixed(2); }
  g.day = 3; return out; });
say('1ぶんあふれたときに減る秒 ' + JSON.stringify(per));
// 6) 戻ったゼリーで受け口を超える（DAY3、罰は全量の日）。読み込み直して、吹き出しなしの状態から
await boot(11);
const back = await page.evaluate(async () => { const TK = await import('./src/game/tank.js'); const g = __kfj.g; g.day = 3; g.queue = []; g.arriveT = 1e9; g.spillFree = 0;
  g.cust = g.cust.map(() => null); g.jelly = [];
  while (TK.tankFlavorVol(g) < g.S.cap - 1e-6) TK.spawnJelly(g, 0, false, Math.min(1, g.S.cap - TK.tankFlavorVol(g)), 150);
  for (let i = 0; i < 240; i++) TK.stepTank(g, 1 / 60);
  const c = TK.newCust(g); c.want = [0]; c.st = 'wait'; c.t = 0; c.p = 999; g.cust[0] = c;
  for (let i = 0; i < 600 && !(c.cup.cur && c.cup.cur.vol > 0.3); i++) TK.stepTank(g, 1 / 60);
  while (TK.tankFlavorVol(g) < g.S.cap - 1e-3) TK.spawnJelly(g, 0, false, Math.min(1, g.S.cap - TK.tankFlavorVol(g)), 150);
  g.tip = null; const t0 = g.time, s0 = g.stats.spillSec, cur = c.cup.cur ? c.cup.cur.vol : 0;
  c.p = 0.001; return { t0, s0, cur: +cur.toFixed(2) }; });
await page.waitForTimeout(250); await page.screenshot({ path: `${OUT}/back-spill.png` });
const back2 = await page.evaluate(async () => { const TK = await import('./src/game/tank.js'); const g = __kfj.g;
  return { over: +(TK.tankFlavorVol(g) - g.S.cap).toFixed(3), spillSec: +g.stats.spillSec.toFixed(2), free: +(g.stats.spillFree || 0).toFixed(2), fx: (g.spillFx || []).length, t: +g.time.toFixed(2), tip: g.tip && g.tip.s, minusTxt: (__kfj.R && __kfj.R.texts || []).filter(x => /秒/.test(x.s)).map(x => x.s), timerHit: document.getElementById('timer').classList.contains('hit') }; });
say('戻ったゼリーで超えた（あきらめ） ' + JSON.stringify({ ...back, ...back2, 減った秒: +(back2.spillSec - back.s0).toFixed(2) }));
say('イベント ' + JSON.stringify(await page.evaluate(() => ({ siren: __ev.siren || 0, spill: __ev.spill || 0, full: __ev.full || 0, sirenWhileSpill: __sirenWhile.spill, sirenWhileTankFull: __sirenWhile.tankFull }))));
say('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 3).join(' | '));
await b.close();
