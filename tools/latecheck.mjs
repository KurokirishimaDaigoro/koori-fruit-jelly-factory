// 後半DAYの実ブラウザ確認（http://localhost:8080 で index.html を出しておく）
//   node tools/latecheck.mjs [出力フォルダ] [clear]   （clear: 要判断27 の「ノルマ後のあふれはクリア」= CFG.queue.ovfMet='clear' で遊ぶ。ごほうび→次の日を通す）
// 大型ゼリー受け4つ（受け口 38）・呼び込みベル2つ・ベンチ2つ・カッター＋自動ピックで、DAY9（おまつり）を見本の手（あふれる手は待つ）で遊ぶ。
// クリアならごほうび → DAY10、未達ならもう一度。受け口・いい匂い・行列・あふれ（時間）が同時に起きる場面で、エラー・重なり・止まりがないかを見る
import { createRequire } from 'module';
import { frozenShot } from './freezeshot.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'docs/screens/late', OVF = process.argv[3] === 'clear';
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const say = s => console.log(s);
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
await page.goto('http://localhost:8080/?seed=21&speed=1');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); });
await page.reload();
await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
await page.click('#mGo'); await page.waitForTimeout(300);
if (OVF) await page.evaluate(async () => { const { CFG } = await import('./src/game/config.js'); CFG.queue.ovfMet = 'clear'; });
await page.evaluate(async () => { const { PARTS } = await import('./src/game/config.js'); const g = __kfj.g;
  // カッターは applyPart では付かない（持ち数が増えるだけ）。ゲームと同じく takePart → placePending で空いている取り付け位置に付ける
  for (const [id, n] of [['tank', 4], ['bell', 2], ['bench', 2], ['cut2', 2], ['pick', 2], ['power', 3], ['belt', 3]]) { const p = PARTS.find(q => q.id === id);
    for (let i = 0; i < n; i++) { if (p.cut) { g.takePart(p); const k = g.slots.findIndex(x => x == null); g.placePending(k >= 0 ? k : 0); } else g.applyPart(p); } }
  g.day = 8; g.nextDay(); });
say('取り付けたカッター ' + JSON.stringify(await page.evaluate(() => ({ slots: __kfj.g.slots, own: __kfj.g.own, pending: !!__kfj.g.pending }))));
await page.waitForFunction(() => __kfj.g.state === 'play' && document.getElementById('modal').hidden).catch(() => {});
// 見本の手（あふれる手は待つ）と、待っている客のタップを 0.4秒ごと（ページの中で回す）
await page.evaluate(async () => { const PZ = await import('./src/game/puzzle.js'); globalThis.__play = setInterval(() => { const g = __kfj.g; if (g.state !== 'play') return;
  const h = PZ.bestGroup(g); if (h && !PZ.overAim(g, h.g)) g.tapCell(h.x, h.y); const i = g.cust.findIndex(c => c && c.st === 'wait' && c.cup.cur); if (i >= 0) g.tapCustomer(i); }, 400); });
const S = () => page.evaluate(async () => { const TK = await import('./src/game/tank.js'); const g = __kfj.g; return { day: g.day, st: g.state, t: +g.time.toFixed(1), earned: g.earned, quota: g.quota, fest: g.fest, cap: g.S.cap, vol: +TK.tankFlavorVol(g).toFixed(1), brimPx: +(g.L.ty1 - TK.brimY(g)).toFixed(0), aroma: +g.aroma.toFixed(2), spill: +g.stats.spillSec.toFixed(1), q: g.queue.length, qcap: g.queueCap(), lv: g.queueLevel(), jelly: g.jelly.length }; });
say('DAY9 開店 ' + JSON.stringify(await S()));
let shotA = false, shotQ = false;
for (let i = 0; i < 900; i++) { const s = await S(); if (s.st !== 'play') break;
  if (i % 50 === 0) say('  ' + JSON.stringify(s));
  if (!shotA && s.aroma > 0.8) { const f = await frozenShot(page, S, OUT + '/late-1-aroma.png'); shotA = true; say('いい匂い ' + JSON.stringify(f.s) + (f.same ? '' : '  NG 撮るあいだに状態が変わった') + `  （止めているあいだに止めた操作 ${f.blocked}回）`); }
  if (!shotQ && s.lv >= 2) { const f = await frozenShot(page, S, OUT + '/late-2-queue.png'); shotQ = true; say('行列の警告 ' + JSON.stringify(f.s) + (f.same ? '' : '  NG 撮るあいだに状態が変わった') + `  （止めているあいだに止めた操作 ${f.blocked}回）`); }
  await page.waitForTimeout(100); }
say('DAY9 の終わり ' + JSON.stringify(await S()));
await page.waitForFunction(() => !document.getElementById('modal').hidden, null, { timeout: 30000 }); await page.waitForTimeout(400);
await page.screenshot({ path: OUT + '/late-3-result.png' });
say('結果画面: ' + (await page.locator('#mCard').innerText()).replace(/\n+/g, ' / ').slice(0, 200));
// クリアならごほうびの1つめ → 次の日、未達なら「もう一度」（いちばん上のボタン）
const btn = page.locator('#mCard button').first(); await btn.click(); await page.waitForTimeout(600);
if (!(await page.locator('#modal').isHidden())) { const b2 = page.locator('#mCard button').first(); if (await b2.count()) await b2.click(); await page.waitForTimeout(600); }
if (await page.evaluate(() => !!__kfj.g.pending)) { say('カッターのごほうび → 売る'); await page.click('#bSell'); } // カッターの置き場所えらびは売って進む
await page.waitForFunction(() => __kfj.g.state === 'play', null, { timeout: 15000 }).catch(() => {});
for (let i = 0; i < 100; i++) await page.waitForTimeout(100);
say('次の日 ' + JSON.stringify(await S()));
await page.screenshot({ path: OUT + '/late-4-next.png' });
say('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 5).join(' | '));
await b.close();
