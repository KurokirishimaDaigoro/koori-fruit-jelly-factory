#!/usr/bin/env node
// 保存まわりの境界ケースを実ブラウザで確かめる（目視・記録用）。
// 保存するのは設定（kfj_mute / kfj_shake）、チュートリアル完了（kfj_tut）、ベストスコア（kfj_best）だけ。
// 遊んでいる途中の日・パーツ・コインは保存しない（元ゲーム『改』と同じ）。リロードするとタイトルから DAY 1。
//   python3 -m http.server 8080 &  →  node tools/savecheck.mjs [出力フォルダ]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const outDir = process.argv[2] || 'savecheck';
const base = 'http://localhost:8080/';
const fs = await import('node:fs'); fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
let fails = 0;
const ok = (c, s) => { console.log((c ? '  OK  ' : '  NG  ') + s); if (!c) fails++; };

async function open(ctx, url = base + '?seed=5&speed=4') {
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url); await page.waitForFunction(() => globalThis.__kfj);
  page.errors = errors; return page;
}
const title = page => page.evaluate(() => ({ modal: !document.getElementById('modal').hidden, h: (document.querySelector('#mCard h1,#mCard h2') || {}).textContent, text: document.getElementById('mCard').textContent, day: __kfj.g.day, state: __kfj.g.state, tut: __kfj.g.tut, coins: __kfj.g.coins, muted: __kfj.A.muted, shake: __kfj.R.optShake }));
const bestShown = t => (t.text.match(/ベストスコア\s*(\S+)/) || [])[1] || null;
const playSome = async (page, sec) => page.evaluate(async s => { // 見本の手をタップし続ける（ゲーム時間 s 秒）
  const PZ = await import('./src/game/puzzle.js'); const g = __kfj.g, t0 = g.time;
  while (g.state === 'play' && t0 - g.time < s) { const b = PZ.bestGroup(g); if (b && !PZ.overAim(g, b.g)) g.tapCell(b.x, b.y); await new Promise(r => setTimeout(r, 120)); }
}, sec);

// 1. 途中の状態でリロード → タイトルから DAY 1、設定とチュートリアル完了は残る
{
  console.log('1. 途中の状態でリロード');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await open(ctx);
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForFunction(() => globalThis.__kfj);
  await page.click('#mGo'); await playSome(page, 20);
  await page.click('#bMenu'); await page.click('#oSnd'); await page.click('#oShk'); await page.click('#mGo'); // サウンドOFF・ゆれOFF
  await page.waitForFunction(() => __kfj.g.tut === 3 || __kfj.g.time < 30, null, { timeout: 30000 });
  const tutDone = await page.evaluate(() => localStorage.getItem('kfj_tut'));
  // DAY2 へ進め、ホールド枠・ゼリーカップ・ガチャ途中・カッター配置中を作る
  await page.evaluate(async () => {
    const { PARTS } = await import('./src/game/config.js'); const g = __kfj.g;
    g.earned = g.quota; g.time = 0.1;
  });
  await page.waitForFunction(() => __kfj.g.state === 'result' && !document.getElementById('modal').hidden);
  await page.click('#mCard button.part[data-i="0"]'); await page.waitForTimeout(200);
  if (await page.evaluate(() => !!__kfj.g.pending)) await page.click('#bSell');
  await page.waitForFunction(() => __kfj.g.day === 2 && __kfj.g.state === 'play');
  const mid = await page.evaluate(async () => {
    const { PARTS } = await import('./src/game/config.js'); const g = __kfj.g;
    g.applyPart(PARTS.find(p => p.id === 'hold')); g.applyPart(PARTS.find(p => p.id === 'stock'));
    g.armHold(0); g.coins = 999; return { day: g.day, hold: g.hold.length, stocks: g.stocks.length };
  });
  await page.waitForTimeout(300); await page.screenshot({ path: `${outDir}/1a-day2-hold-armed.png` });
  await page.click('#bGacha'); await page.waitForTimeout(200); await page.screenshot({ path: `${outDir}/1b-gacha-open.png` });
  await page.reload(); await page.waitForFunction(() => globalThis.__kfj); await page.waitForTimeout(300);
  let t = await title(page);
  await page.screenshot({ path: `${outDir}/1c-after-reload.png` });
  ok(tutDone === '1', 'チュートリアル完了が保存されている（kfj_tut=1）');
  ok(t.modal && t.h.includes('こおりフルーツ工場') && t.day === 1 && t.state === 'title' && t.coins === 0, `ガチャを開いたままリロード → タイトル、DAY 1・コイン0（day=${t.day} state=${t.state}）`);
  ok(t.muted === true && t.shake === false, 'サウンドOFF・ゆれOFF が残る');
  await page.click('#mGo'); await page.waitForTimeout(300);
  t = await title(page);
  ok(t.tut === 3, 'チュートリアルは出ない（g.tut=3）');
  // カッター配置中にリロード
  await page.evaluate(async () => { const { PARTS } = await import('./src/game/config.js'); __kfj.g.takePart(PARTS.find(p => p.id === 'cut3')); });
  await page.waitForTimeout(200); await page.screenshot({ path: `${outDir}/1d-placing.png` });
  await page.reload(); await page.waitForFunction(() => globalThis.__kfj); t = await title(page);
  ok(t.state === 'title' && t.day === 1, 'カッター配置中にリロード → タイトル');
  ok(page.errors.length === 0, 'エラーなし ' + page.errors.join(' / '));
  console.log('  途中の状態:', JSON.stringify(mid), '→ 保存されない（仕様: 元ゲームと同じ）');
  await ctx.close();
}

// 2. ベストスコアの保存（閉店 → リロードでタイトルに出る）
{
  console.log('2. ベストスコア');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await open(ctx, base + '?seed=5&speed=8&notut');
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForFunction(() => globalThis.__kfj);
  await page.click('#mGo'); await playSome(page, 35);
  await page.evaluate(() => { __kfj.g.time = 0.1; __kfj.g.earned = 0; }); // 未達で閉店
  await page.waitForFunction(() => document.getElementById('mRetry'));
  const score = await page.evaluate(() => __kfj.g.score);
  await page.reload(); await page.waitForFunction(() => globalThis.__kfj);
  const t = await title(page);
  ok(score > 0 && bestShown(t) === String(score), `閉店時のスコア ${score} がタイトルのベストに出る（${bestShown(t)}）`);
  ok(page.errors.length === 0, 'エラーなし');
  await ctx.close();
}

// 3. 壊れた・古い保存データ
console.log('3. 壊れた・古い保存データ');
const bad = [
  ['abc', null], ['-50', null], ['1e400', null], ['12.7', '12'], ['<img src=x onerror=alert(1)>', null], ['', null], ['99999999999', null], ['0', null], ['300', '300'],
];
for (const [v, want] of bad) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(val => { if (!sessionStorage.getItem('init')) { sessionStorage.setItem('init', '1'); localStorage.clear(); localStorage.setItem('kfj_best', val); localStorage.setItem('kfj_tut', 'yes'); localStorage.setItem('kfj_mute', 'true'); localStorage.setItem('kfj_shake', 'false'); localStorage.setItem('kff_best', '777'); localStorage.setItem('kff_tut', '1'); } }, v);
  const page = await open(ctx);
  const t = await title(page);
  const shown = bestShown(t);
  ok(shown === want && page.errors.length === 0, `kfj_best=${JSON.stringify(v)} → ベスト表示 ${shown ?? 'なし'}（期待 ${want ?? 'なし'}）`);
  if (v === 'abc') {
    ok(t.muted === false && t.shake === true, 'kfj_mute="true"・kfj_shake="false" は既定（音あり・ゆれあり）として読む');
    await page.click('#mGo'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => __kfj.g.tut === 0), 'kfj_tut="yes" は未完了扱い（チュートリアルが出る）。元ゲームの kff_* は読まない');
  }
  await ctx.close();
}

// 4. localStorage が使えない（読み書きで例外）
{
  console.log('4. localStorage が使えない');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { const boom = () => { throw new DOMException('denied', 'SecurityError'); }; Storage.prototype.getItem = boom; Storage.prototype.setItem = boom; });
  const page = await open(ctx, base + '?seed=5&speed=8');
  await page.click('#mGo'); await playSome(page, 8);
  await page.click('#bMenu'); await page.click('#oSnd'); await page.click('#mGo');
  await page.evaluate(() => { __kfj.g.time = 0.1; __kfj.g.earned = 0; });
  await page.waitForFunction(() => document.getElementById('mRetry'));
  await page.screenshot({ path: `${outDir}/4-no-storage-result.png` });
  await page.click('#mRetry'); await page.waitForTimeout(300);
  const t = await title(page);
  ok(t.state === 'play' && page.errors.length === 0, `保存できなくても遊べる（開店→ポーズ→閉店→もう一度、state=${t.state}） ${page.errors.join(' / ')}`);
  await ctx.close();
}

console.log(fails ? `NG ${fails} 件` : 'すべて OK');
await browser.close();
process.exit(fails ? 1 : 0);
