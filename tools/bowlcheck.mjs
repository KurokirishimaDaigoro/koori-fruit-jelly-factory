// 器（ボウル）の形と「工場がいっぱい」が出ないことの実ブラウザ確認（http://localhost:8080 で index.html を出しておく）
//   node tools/bowlcheck.mjs [出力フォルダ]
// 1) DAY1: ふつう → ギリギリ（いい匂い）→ あふれた瞬間（ふちからこぼれる・時計が跳ねる）を撮る
// 2) DAY1 をやり直して、何も気にせず速く打ち続ける（工場があふれるほど）。'full'（工場がいっぱい）が1回も出ないこと
// 3) 大型ゼリー受け 0〜4 でボウルの口の幅を測り、4つのときを撮る
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'docs/screens/bowl';
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
const say = s => console.log(s);
const boot = async seed => {
  await page.goto(`http://localhost:8080/?seed=${seed}&speed=1`);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); });
  await page.reload();
  await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
  await page.evaluate(() => { const A = __kfj.A, f = A.onEvents.bind(A); globalThis.__ev = {}; A.onEvents = evs => { for (const e of evs) __ev[e.type] = (__ev[e.type] || 0) + 1; return f(evs); }; });
};
const pos = (lx, ly) => page.evaluate(([lx, ly]) => { const R = __kfj.R, r = R.cv.getBoundingClientRect(); return { x: r.left + R.ox + lx * R.scale, y: r.top + R.oy + ly * R.scale }; }, [lx, ly]);
const S = () => page.evaluate(async () => { const TK = await import('./src/game/tank.js'); const g = __kfj.g, bw = TK.bowl(g); return { t: +g.time.toFixed(1), vol: +TK.tankFlavorVol(g).toFixed(1), cap: g.S.cap, aroma: +g.aroma.toFixed(2), on: g.aromaOn, spillSec: +g.stats.spillSec.toFixed(1), fx: (g.spillFx || []).length, earned: g.earned, state: g.state, rim: Math.round(bw.wr), rimY: Math.round(bw.yR), lock: +g.lock.toFixed(2) }; });
const tapBest = async brim => { const p = await page.evaluate(async brim => { const PZ = await import('./src/game/puzzle.js'); const g = __kfj.g, h = PZ.bestGroup(g); if (!h) return null;
  if (brim && PZ.overAim(g, h.g, 11)) return null; return [PZ.cellX(g, h.x), PZ.cellY(g, h.y)]; }, brim); if (p) { const c = await pos(p[0], p[1]); await page.mouse.click(c.x, c.y); return true; } return false; };

// 1) ふつう → ギリギリ → あふれた瞬間
await boot(5); await page.click('#mGo'); await page.waitForTimeout(300);
let shotN = false, shotA = false, shotS = false;
for (let i = 0; i < 400 && !shotS; i++) {
  const s = await S(); if (s.state !== 'play') break;
  if (!shotN && s.vol > 4 && s.vol < 8) { await page.screenshot({ path: OUT + '/bowl-1-normal.png' }); shotN = true; say('ふつう ' + JSON.stringify(s)); }
  if (!shotA && s.on && s.aroma > 0.6 && s.spillSec === 0) { await page.screenshot({ path: OUT + '/bowl-2-brim.png' }); shotA = true; say('ギリギリ ' + JSON.stringify(s)); }
  if (shotA && s.fx > 0) { await page.screenshot({ path: OUT + '/bowl-3-spill.png' }); shotS = true; say('あふれた瞬間 ' + JSON.stringify(s)); break; }
  if (i % 8 === 0) await tapBest(!shotA); await page.waitForTimeout(50);
}
say(`撮れた: ふつう ${shotN} / ギリギリ ${shotA} / あふれ ${shotS}`);
// 2) 速く打ち続ける（0.15秒ごと、あふれを気にしない）。工場の上限（ふだん64個）を20個にして、工場がいっぱいの場面を早く作る
await boot(3); await page.click('#mGo'); await page.waitForTimeout(300);
await page.evaluate(async () => { const { CFG } = await import('./src/game/config.js'); CFG.factory.maxBodies = 20; });
let shotF = false;
let maxBodies = 0, taps = 0, refused = 0;
for (let i = 0; i < 260; i++) {
  const s = await S(); if (s.state !== 'play') break;
  if (await tapBest(false)) taps++;
  const st = await page.evaluate(() => ({ n: __kfj.g.bodies.filter(b => !b.ice).length, lock: __kfj.g.lock }));
  maxBodies = Math.max(maxBodies, st.n); if (st.lock > 1) refused++;
  if (!shotF && st.n >= 20) { await page.screenshot({ path: OUT + '/bowl-4-flood.png' }); shotF = true; say('工場がいっぱい（20個以上） ' + JSON.stringify(await S())); }
  await page.waitForTimeout(150);
}
const s2 = await S();
say(`速打ち: タップ ${taps}、工場の中の最大 ${maxBodies} 個、受付止め ${refused}、そのままゼリーにした ${await page.evaluate(() => __kfj.g.stats.crushOver || 0)} 個、あふれ ${s2.spillSec} 秒、時計 ${s2.t}`);
await page.evaluate(async () => { const { CFG } = await import('./src/game/config.js'); CFG.factory.maxBodies = 64; });
say('  イベント ' + JSON.stringify(await page.evaluate(() => ({ full: __ev.full || 0, spill: __ev.spill || 0, tip: __ev.tip || 0 }))));
// 3) 大型ゼリー受け 0〜4
const rims = await page.evaluate(async () => { const TK = await import('./src/game/tank.js'); const { CFG } = await import('./src/game/config.js'); const g = __kfj.g, o = [];
  for (let k = 0; k <= 4; k++) { g.S.cap = CFG.tank.cap + k * CFG.tank.capPerPart; const bw = TK.bowl(g); o.push(`${k}つ: 受け口${g.S.cap} 口の幅${Math.round(bw.wr)} 深さ${Math.round(bw.h)}`); }
  return o; });
say('大型ゼリー受け ' + rims.join(' / '));
await boot(7); await page.click('#mGo'); await page.waitForTimeout(300);
await page.evaluate(() => { const g = __kfj.g; for (let k = 0; k < 4; k++) g.applyPart({ id: 'tank' }); }); // 確認用に DAY1 の途中で付ける
for (let i = 0; i < 300; i++) { const s = await S(); if (s.state !== 'play') break; if (s.vol > s.cap * 0.85) { await page.screenshot({ path: OUT + '/bowl-5-tank4.png' }); say('4つのとき ' + JSON.stringify(s)); break; } if (i % 8 === 0) await tapBest(true); await page.waitForTimeout(50); }
say('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 3).join(' | '));
await b.close();
