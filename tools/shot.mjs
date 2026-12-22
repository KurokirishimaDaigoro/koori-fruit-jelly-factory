#!/usr/bin/env node
// 実ブラウザで起動し、ボット操作で1日を進めながらスクリーンショットを撮る（目視確認用）。
//   python3 -m http.server 8080 &  →  node tools/shot.mjs [出力フォルダ] [--url http://localhost:8080/]
// 自動テストの本体は Codex 担当の tests/ に置く想定。これは Opus のプレイ確認用。
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // 環境に入っている playwright を使う
const args = process.argv.slice(2);
const outDir = args.find(a => !a.startsWith('--')) || 'shots';
const url = (args.includes('--url') ? args[args.indexOf('--url') + 1] : 'http://localhost:8080/') + '?autostart&seed=11';
const fs = await import('node:fs'); fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(url);
await page.waitForFunction(() => globalThis.__kfj && __kfj.g.state === 'play');
// ページ内でボット: 1秒ごとにおすすめのマッチをタップ、ときどき客をタップ
await page.evaluate(async () => {
  const PZ = await import('./src/game/puzzle.js'), FA = await import('./src/game/factory.js');
  setInterval(() => { const g = __kfj.g; if (g.state !== 'play' || FA.factoryFull(g)) return; const b = PZ.bestGroup(g); if (b && !PZ.overAim(g, b.g)) g.tapCell(b.x, b.y); }, 900);
  setInterval(() => { const g = __kfj.g; const i = g.cust.findIndex(c => c && c.st === 'wait' && c.cup.cur); if (i >= 0) g.tapCustomer(i); }, 1500);
});
const snaps = [[4, 'early'], [18, 'mid'], [40, 'busy']];
let t0 = Date.now();
for (const [s, name] of snaps) {
  await page.waitForTimeout(Math.max(0, s * 1000 - (Date.now() - t0)));
  await page.screenshot({ path: `${outDir}/${name}.png` });
  const st = await page.evaluate(() => { const g = __kfj.g; return { time: g.time.toFixed(1), earned: g.earned, quota: g.quota, jelly: g.jelly.length, bodies: g.bodies.length, cups: g.dayCups }; });
  console.log(name, JSON.stringify(st));
}
// 日の終わりまで早送り → 結果画面
await page.evaluate(() => { __kfj.g.time = 1.5; });
await page.waitForFunction(() => __kfj.g.state === 'result', null, { timeout: 15000 });
await page.waitForTimeout(400);
await page.screenshot({ path: `${outDir}/result.png` });
console.log('result', await page.evaluate(() => JSON.stringify({ cleared: __kfj.g.cleared, earned: __kfj.g.earned, quota: __kfj.g.quota })));
console.log('errors', errors.length ? errors : 'none');
await browser.close();
