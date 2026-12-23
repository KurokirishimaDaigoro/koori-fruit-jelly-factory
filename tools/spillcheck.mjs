// 受け口からあふれる形（CFG.tank.spill）といい匂い（CFG.aroma）の実ブラウザ確認（http://localhost:8080 で index.html を出しておく）
//   node tools/spillcheck.mjs [出力フォルダ]
// DAY1: 見本の手を本物のクリックで打ち続ける → いい匂いに入った瞬間・あふれた瞬間を撮る。音のフックでサイレンが鳴らないことも数える
import { createRequire } from 'module';
import { frozenShot } from './freezeshot.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || 'docs/screens/spill';
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
await page.goto('http://localhost:8080/?seed=5&speed=1');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('kfj_tut', '1'); });
await page.reload();
await page.waitForFunction(() => globalThis.__kfj && !document.getElementById('modal').hidden);
// 音のフック: A.onEvents に来たイベントの数（siren / spill / aroma）
await page.evaluate(() => { const A = __kfj.A, f = A.onEvents.bind(A); globalThis.__ev = {}; A.onEvents = evs => { for (const e of evs) __ev[e.type] = (__ev[e.type] || 0) + 1; return f(evs); }; });
await page.click('#mGo'); await page.waitForTimeout(300);
const pos = (lx, ly) => page.evaluate(([lx, ly]) => { const R = __kfj.R, r = R.cv.getBoundingClientRect(); return { x: r.left + R.ox + lx * R.scale, y: r.top + R.oy + ly * R.scale }; }, [lx, ly]);
const S = () => page.evaluate(async () => { const TK = await import('./src/game/tank.js'); const g = __kfj.g; return { t: +g.time.toFixed(1), vol: +TK.tankFlavorVol(g).toFixed(1), cap: g.S.cap, aroma: +g.aroma.toFixed(2), on: g.aromaOn, spillSec: +g.stats.spillSec.toFixed(1), arrivals: g.stats.arrivals, earned: g.earned, state: g.state }; });
const say = s => console.log(s);
// brim=true: 受け口ギリギリまで（PZ.overAim。ゼリー受け＋工場の中＋落ちる途中＋この手 ≤ 受け口＋11）だけ打つ。false: 何も気にせず打つ
const tapBest = async brim => { const p = await page.evaluate(async brim => { const PZ = await import('./src/game/puzzle.js'); const g = __kfj.g, h = PZ.bestGroup(g); if (!h) return null;
  if (brim && PZ.overAim(g, h.g, 11)) return null; // 本体の「ギリギリ」（CFG.tank.spill.aimPlus 7）より少し攻める
  return [PZ.cellX(g, h.x), PZ.cellY(g, h.y)]; }, brim); if (p) { const c = await pos(p[0], p[1]); await page.mouse.click(c.x, c.y); } };
let shotA = false, shotS = false;
for (let i = 0; i < 200; i++) {
  const s = await S(); if (i % 10 === 0) say("  " + JSON.stringify(s)); if (s.state !== "play") break;
  if (!shotA && s.on && s.aroma > 0.6 && s.spillSec === 0) { const f = await frozenShot(page, S, OUT + '/spill-1-aroma.png'); shotA = true; say('いい匂い ' + JSON.stringify(f.s) + (f.same ? '' : '  NG 撮るあいだに状態が変わった') + `  （止めているあいだに止めた操作 ${f.blocked}回）`); }
  if (shotA && !shotS && s.spillSec > 0) { await page.waitForTimeout(120); const f = await frozenShot(page, S, OUT + '/spill-2-spill.png'); shotS = true; say('あふれた ' + (f.same ? '' : 'NG 撮るあいだに状態が変わった ') + `（止めた操作 ${f.blocked}回） ` + JSON.stringify(f.s)); }
  await tapBest(!shotA || shotS); await page.waitForTimeout(400); // まずギリギリまで→匂いが強まったら1度あふれさせる→またギリギリ
}
await page.waitForFunction(() => __kfj.g.state !== 'play', null, { timeout: 90000 });
const e = await S(); say('1日の終わり ' + JSON.stringify(e));
await page.waitForTimeout(1500); await page.screenshot({ path: OUT + '/spill-3-result.png' });
say('イベント ' + JSON.stringify(await page.evaluate(() => ({ siren: __ev.siren || 0, spill: __ev.spill || 0, aroma: __ev.aroma || 0, tankFull: __ev.tankFull || 0, full: __ev.full || 0 }))));
say('コンソールエラー ' + errs.length + ' ' + errs.slice(0, 3).join(' | '));
await b.close();
