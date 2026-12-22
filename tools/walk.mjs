#!/usr/bin/env node
// 実ブラウザで DAY1 から複数日を通しで遊ぶ（目視確認用）。操作は本物のマウスクリック（キャンバス座標・HUD・モーダルのボタン）。
// 道すじ: タイトル → チュートリアル → 毎日マッチ・客タップ・ねこ → ガチャ（カッターは置く／売る）→ 結果画面でごほうび選択（カッターなら配置）
//         → --fail の日はわざと手を止めて閉店 → リトライ → 祭りの日 → … → --fail2 の日も止めて「DAY 1 からはじめる」。DAY 2 でポーズメニューも開く。
//   python3 -m http.server 8080 &  →  node tools/walk.mjs [出力フォルダ] [--days 7] [--fail 3] [--seed 7] [--speed 4]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d);
const outDir = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) || 'walk';
const DAYS = +opt('days', 7), FAIL = +opt('fail', 3), FAIL2 = +opt('fail2', 5), SEED = +opt('seed', 7), SPEED = +opt('speed', 4);
const base = opt('url', 'http://localhost:8080/');
const fs = await import('node:fs'); fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const errors = [], log = [];
page.on('pageerror', e => errors.push(String(e.stack || e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const say = s => { log.push(s); console.log(s); };
const shot = async name => { await page.screenshot({ path: `${outDir}/${name}.png` }); };
await page.goto(`${base}?seed=${SEED}&speed=${SPEED}`);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);

// ページ内: 論理座標 → 画面座標、次にやることを返す
await page.evaluate(async () => {
  const PZ = await import('./src/game/puzzle.js');
  const cl = (x, y) => { const R = __kfj.R, r = R.cv.getBoundingClientRect(); return { x: r.left + R.ox + x * R.scale, y: r.top + R.oy + y * R.scale }; };
  globalThis.__walk = {
    cl,
    state() {
      const g = __kfj.g, m = document.getElementById('modal');
      return { day: g.day, st: g.state, time: +g.time.toFixed(1), earned: g.earned, quota: g.quota, coins: g.coins, cost: g.gachaCost, fest: g.fest, ease: g.ease,
        cleared: g.cleared, pending: g.pending && g.pending.name, modal: m.hidden ? '' : (document.querySelector('#mCard h1,#mCard h2') || {}).textContent,
        tut: g.tut, tip: g.tip && g.tip.s.replace(/\n/g, ' '), hold: g.holdArm, stock: g.stockSel, cups: g.cups, rank: g.rankName(), slots: g.slots.join(','), cust: g.cust.filter(Boolean).length, jelly: g.jelly.length };
    },
    cell() { const g = __kfj.g, b = PZ.bestGroup(g); if (!b || PZ.overAim(g, b.g)) return null; return cl(PZ.cellX(g, b.x), PZ.cellY(g, b.y)); }, // 受け口からあふれる手は打たない（人と同じくギリギリで待つ）
    cust() { const g = __kfj.g, L = g.L; const i = g.cust.findIndex(c => c && c.st === 'wait' && c.cup.cur); return i < 0 ? null : cl(L.seatX(i), L.cy + 40); },
    neko() { const L = __kfj.g.L; return cl(L.neko.x, L.neko.y); },
    slot(prefer) { const g = __kfj.g; let i = g.slots.findIndex(s => s == null); if (i < 0 || prefer != null) i = prefer ?? 0; const s = g.L.slots[i]; return { i, ...cl(s.x, s.y - 10) }; },
  };
});

const S = () => page.evaluate(() => __walk.state());
const click = async p => { if (p) await page.mouse.click(p.x, p.y); };
await shot('00-title');
await page.click('#mGo');
say('開店: ' + JSON.stringify(await S()));

const seen = new Set();
let failedOnce = false, restarted = false, lastDay = 0, gachaN = 0, sold = false, t0 = Date.now();
while (Date.now() - t0 < 12 * 60 * 1000) {
  const s = await S();
  if (s.day !== lastDay && s.st === 'play' && !s.modal) {
    lastDay = s.day; say(`DAY ${s.day} 開始 quota=${s.quota} fest=${s.fest} ease=${s.ease} coins=${s.coins} slots=[${s.slots}] tip=${s.tip || '-'}`);
    const note = await page.evaluate(() => (__kfj.R.texts.find(t => /どんどん|ゆったり|かたさ/.test(t.s)) || {}).s || '');
    if (note) say(`  開店のひとこと: ${note}`);
    if (s.day > 1 && !seen.has('start' + s.day)) { seen.add('start' + s.day); await shot(`d${s.day}-start`); }
    if (s.tip && !seen.has('tip' + s.day)) { seen.add('tip' + s.day); await shot(`d${s.day}-tip`); }
  }
  if (s.modal) {
    if (s.modal.includes('クリア')) {
      if (!seen.has('res' + s.day)) { seen.add('res' + s.day); say(`DAY ${s.day} クリア earned=${s.earned}/${s.quota} cups=${s.cups} rank=${s.rank} coins=${s.coins}`); await shot(`d${s.day}-clear`); }
      if (s.day >= DAYS) break;
      const parts = await page.$$eval('#mCard button.part', bs => bs.map(b => b.querySelector('b').textContent));
      // 最初の日はカッターがあれば選ぶ（配置の道すじ）、あとは先頭
      let k = parts.findIndex(n => /カッター|刃/.test(n)); if (k < 0 || s.day > 1) k = 0;
      say(`  ごほうび候補 ${parts.join(' / ')} → ${parts[k]}`);
      await page.click(`#mCard button.part[data-i="${k}"]`);
    } else if (s.modal.includes('閉店')) {
      say(`DAY ${s.day} 未達 earned=${s.earned}/${s.quota}`); await shot(`d${s.day}-fail`);
      if (!failedOnce) { failedOnce = true; await page.click('#mRetry'); say('  もう一度'); }
      else { restarted = true; await page.click('#mRe'); say('DAY 1 からはじめる'); }
    } else if (s.modal.includes('ガチャ')) {
      const name = await page.$eval('#mCard .part b', b => b.textContent); gachaN++;
      say(`  ガチャ ${gachaN}回目: ${name}`); await shot(`gacha-${gachaN}`);
      await page.click('#mOk');
    } else if (s.modal.includes('ひとやすみ')) { await page.click('#mGo'); }
    else { say('想定外のモーダル: ' + s.modal); await shot('unknown-modal'); break; }
    await page.waitForTimeout(150);
    continue;
  }
  if (s.pending) {
    await shot(`d${s.day}-placing-${s.pending}`);
    if (!sold && s.day > 1) { sold = true; say(`  「${s.pending}」を売る`); await page.click('#bSell'); }
    else { const p = await page.evaluate(() => __walk.slot()); say(`  「${s.pending}」をスロット${p.i}へ`); await click(p); }
    await page.waitForTimeout(150);
    continue;
  }
  if (restarted && s.st === 'play' && s.day === 1) { say('再スタート後の DAY 1: ' + JSON.stringify(s)); await shot('restart-day1'); break; }
  if (s.st !== 'play') { await page.waitForTimeout(100); continue; }
  const idle = (s.day === FAIL && !failedOnce) || (s.day === FAIL2 && failedOnce && !restarted); // この日はわざと手を止めて閉店させる
  if (s.day === 2 && s.time < 60 && !seen.has('menu')) { // ポーズメニュー: 開くと時計が止まる → つづける
    seen.add('menu'); await page.click('#bMenu'); await page.waitForTimeout(500); const t1 = (await S()).time; await shot('d2-menu');
    await page.waitForTimeout(800); const t2 = (await S()).time; await page.click('#mGo'); await page.waitForTimeout(400); const t3 = (await S()).time;
    say(`  ポーズ: ${t1} → ${t2}（止まっている） → つづける → ${t3}`); continue;
  }
  if (!idle) {
    if (s.coins >= s.cost + 10 && s.time < 60) { await page.click('#bGacha'); await page.waitForTimeout(100); continue; }
    await click(await page.evaluate(() => __walk.cell()));
    if (Math.random() < 0.5) await click(await page.evaluate(() => __walk.cust()));
    if (s.day === 2 && s.time < 50 && s.time > 44) await click(await page.evaluate(() => __walk.neko()));
  }
  if (s.day === 1 && s.time < 40 && !seen.has('mid1')) { seen.add('mid1'); await shot('d1-mid'); }
  if (s.fest && s.time < 40 && !seen.has('fest' + s.day)) { seen.add('fest' + s.day); await shot(`d${s.day}-fest-mid`); }
  await page.waitForTimeout(idle ? 400 : 230);
}
const fin = await S();
say('おわり: ' + JSON.stringify(fin));
say('errors: ' + (errors.length ? '\n' + errors.join('\n') : 'none'));
fs.writeFileSync(`${outDir}/log.txt`, log.join('\n') + '\n');
await browser.close();
process.exit(errors.length ? 1 : 0);
