// 行列の実ブラウザ確認（http://localhost:8080 で index.html を出しておく）
//   node tools/queuecheck.mjs [出力フォルダ]
// 1) DAY1 を普通に遊ぶ（本物のクリックで見本の手を打つ）→ 行列が伸びて縮む
// 2) 手を止める → 売れずに行列が伸び、警告 → あふれて閉店 → 結果画面
// 3) もう一度 → 行列はからっぽから、来客がおまけでゆっくり
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'docs/screens/queue';
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
await page.goto('http://localhost:8080/?seed=7&speed=1');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); });
await page.reload();
await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
await page.evaluate(async () => {
  const PZ = await import('./src/game/puzzle.js');
  const cl = (x, y) => { const R = __kfj.R, r = R.cv.getBoundingClientRect(); return { x: r.left + R.ox + x * R.scale, y: r.top + R.oy + y * R.scale }; };
  globalThis.__sirens = []; globalThis.__lv = []; const A = __kfj.A || null;
  const g0 = __kfj; const orig = g0.g.drainEvents.bind(g0.g);
  g0.g.drainEvents = () => { const e = orig(); for (const x of e) if (x.type === 'siren') __sirens.push(x.level + (x.strong ? '強' : '弱')); else if (x.type === 'queueLevel' || x.type === 'tankFull') __lv.push(x.type + ':' + (x.level ?? (x.on ? 'on' : 'off'))); return e; };
  // 音のフック（2026-12-23）: イベント1つずつ鳴らして、何回 tone が呼ばれたかを数える。
  // サイレンの二重発音（1つの siren で4音以上）や、サイレン以外からのサイレンらしい音（ゼリー受けの満杯でくり返す警告など）を見つける
  globalThis.__au = { sirenTones: [], sirenLikeOther: [], sirenWhileCalm: 0, pausedSirens: 0, fullOnly: 0 };
  { const A = __kfj.A, on = A.onEvents.bind(A), tone = A.tone.bind(A); let cur = null, n = 0;
    A.tone = (f0, f1, dur, vol, type, ...rest) => { n++; if (cur !== 'siren' && type === 'triangle' && [660, 880, 784.875, 1046.5].some(f => Math.abs(f0 - f) < 1)) __au.sirenLikeOther.push(cur + ':' + type + ':' + Math.round(f0)); return tone(f0, f1, dur, vol, type, ...rest); };
    A.onEvents = evs => { for (const e of evs) { cur = e.type; n = 0; on([e]); if (e.type === 'siren') { __au.sirenTones.push(n); if (__kfj.g.queueLevel() < 2) __au.sirenWhileCalm++; if (!document.getElementById('modal').hidden) __au.pausedSirens++; } } cur = null; };
  }
  globalThis.__q = {
    state() { const g = __kfj.g, m = document.getElementById('modal');
      return { day: g.day, st: g.state, t: +g.time.toFixed(1), q: g.queue.length, cap: g.queueCap(), lv: g.queueLevel(), seated: g.cust.filter(Boolean).length, earned: g.earned, quota: g.quota,
        warned: g.queueWarned, ovf: g.overflowed, arrivals: g.stats.arrivals, tip: g.tip && g.tip.s.replace(/\n/g, ' '), modal: m.hidden ? '' : (document.querySelector('#mCard h2') || {}).textContent }; },
    cell() { const g = __kfj.g, b = PZ.bestGroup(g); if (!b || PZ.overAim(g, b.g)) return null; return cl(PZ.cellX(g, b.x), PZ.cellY(g, b.y)); }, // 受け口からあふれる手は打たない（人と同じくギリギリで待つ）
    cust() { const g = __kfj.g, L = g.L; const i = g.cust.findIndex(c => c && c.st === 'wait' && c.cup.cur); return i < 0 ? null : cl(L.seatX(i), L.cy + 40); },
  };
});
const S = () => page.evaluate(() => __q.state());
const say = s => console.log(s);
const play = async sec => { const t0 = Date.now(); let k = 0;
  while (Date.now() - t0 < sec * 1000) { const p = await page.evaluate(() => (k => k % 2 ? __q.cust() : __q.cell())(Math.random() * 2 | 0)); if (p) await page.mouse.click(p.x, p.y); k++; await page.waitForTimeout(600); } };
await page.click('#mGo');
await play(4); say('開店直後 ' + JSON.stringify(await S()));
let maxQ = 0;
for (let i = 0; i < 6; i++) { await play(4); const s = await S(); maxQ = Math.max(maxQ, s.q); say(`遊んでいる ${JSON.stringify(s)}`); if (i === 3) await page.screenshot({ path: OUT + '/queue-1-playing.png' }); }
say('遊んでいる間の最大の行列 ' + maxQ);
// DAY1 の終わりまで遊んでクリア → ごほうび
for (let i = 0; i < 200; i++) { const s = await S(); if (s.modal) break; await play(2); }
say('DAY1 の結果 ' + JSON.stringify(await S()));
await page.click('#mCard button.part[data-i="0"]'); await page.waitForTimeout(400);
if (await page.evaluate(() => !!__kfj.g.pending)) { const p = await page.evaluate(() => { const g = __kfj.g, R = __kfj.R, r = R.cv.getBoundingClientRect(), s = g.L.slots[0]; return { x: r.left + R.ox + s.x * R.scale, y: r.top + R.oy + (s.y - 10) * R.scale }; }); await page.mouse.click(p.x, p.y); }
await page.waitForTimeout(400); say('DAY2 ' + JSON.stringify(await S()));
// DAY9（おまつり）へ進める（耐久チェックと同じやり方。パーツなし）
await page.evaluate(() => { const g = __kfj.g; g.day = 8; g.nextDay(); });
await page.waitForFunction(() => __kfj.g.state === 'play' && document.getElementById('modal').hidden).catch(() => {});
say('DAY9 開店 ' + JSON.stringify(await S()));
await play(12); say('DAY9 遊んでいる ' + JSON.stringify(await S()));
say('— 手を止める —');
// 手を止めて、行列が伸びる様子を段階ごとに撮る（2列・警告・4列＝危険）
const marks = [
  [s => s.q >= 6, 'queue-2-rows2', '2列目まで'],
  [s => s.lv >= 1, 'queue-3-caution', '注意（黄）'],
  [s => s.lv >= 2, 'queue-4-warn', '警告（画面のふちが赤・サイレン）'],
  [s => s.q >= 16, 'queue-5-rows4', '4列まで埋まった'],
  [s => s.lv >= 3, 'queue-6-danger', '危険（強い赤・速いサイレン）'],
];
let paused = false;
for (let i = 0, m = 0; i < 1200 && m < marks.length; i++) { const s = await S();
  if (!paused && s.lv >= 2 && m >= 3) { // 警告のあいだにポーズ → 2秒待つ → つづける。ポーズ中はサイレンも時計も止まる
    paused = true; const n0 = await page.evaluate(() => __sirens.length), t0 = s.t;
    await page.click('#bMenu'); await page.waitForTimeout(300);
    const title = await page.evaluate(() => (document.querySelector('#mCard h2') || {}).textContent);
    await page.screenshot({ path: OUT + '/queue-4b-pause.png' }); await page.waitForTimeout(2000);
    const mid = await S(), n1 = await page.evaluate(() => __sirens.length);
    await page.click('#mGo'); await page.waitForTimeout(1200); const after = await S();
    say(`ポーズ「${title}」: 時計 ${t0}→${mid.t}（止まる）、サイレン ${n1 - n0} 回（0のはず）→ つづける: 時計 ${after.t}、モーダル「${after.modal}」`);
    continue; }
  if (s.st !== 'play') break;
  // 撮ったあとも条件を満たしているときだけ採用（撮るまでに客が座って段階が下がることがある）
  if (marks[m][0](s)) { await page.waitForTimeout(150); await page.screenshot({ path: OUT + '/' + marks[m][1] + '.png' }); const s2 = await S(); if (marks[m][0](s2)) { say(marks[m][2] + ' ' + JSON.stringify(s2)); m++; } continue; }
  await page.waitForTimeout(100); }
for (let i = 0; i < 400; i++) { const s = await S(); if (s.st !== 'play') break; await page.waitForTimeout(100); }
say('閉店 ' + JSON.stringify(await S()));
say('サイレンの回数 ' + await page.evaluate(() => __sirens.length) + '（順に ' + (await page.evaluate(() => __sirens)).join(' ') + '）'); say('段階と満杯の知らせ ' + (await page.evaluate(() => __lv)).join(' ')); await page.waitForTimeout(250); await page.screenshot({ path: OUT + '/queue-7-overflow.png' });
await page.waitForFunction(() => !document.getElementById('modal').hidden); await page.waitForTimeout(300);
await page.screenshot({ path: OUT + '/queue-8-result.png' });
say('結果画面: ' + (await page.locator('#mCard').innerText()).replace(/\n+/g, ' / '));
await page.click('#mRetry'); await page.waitForTimeout(500); say('もう一度 ' + JSON.stringify(await S()));
await play(20); say('もう一度の途中 ' + JSON.stringify(await S())); await page.screenshot({ path: OUT + '/queue-9-retry.png' });
say('音: ' + JSON.stringify(await page.evaluate(() => ({ '1回のサイレンの音の数': [...new Set(__au.sirenTones)], サイレンの数: __au.sirenTones.length, サイレン以外のサイレンらしい音: Object.entries(__au.sirenLikeOther.reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {})), 段階2未満のサイレン: __au.sirenWhileCalm, ポーズ中のサイレン: __au.pausedSirens }))));
say('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 5).join(' | '));
await b.close();
