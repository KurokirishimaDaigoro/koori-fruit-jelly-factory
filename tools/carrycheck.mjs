// 前の日から持ち越した分のあふれの免除（CFG.tank.spill.carryFree / g.spillFree）の境界の確認（ブラウザなし）
//   node tools/carrycheck.mjs
// ゼリー受けを受け口まで入れ、工場にフルーツを n 個置いた状態で「もう一度」（beginDay）を始め、場面ごとに
// 免除の量・減った秒を見る。客と行列は止める（飲まれ方を決めるため）。客が飲む場面だけ客を1人座らせる
import { CFG, PARTS } from '../src/game/config.js';
import { Game, PZ, FA, TK } from '../src/game/game.js';
let bad = 0;
const ok = (cond, what, info) => { console.log(`${cond ? 'OK  ' : 'NG  '} ${what}${info ? '  ' + JSON.stringify(info) : ''}`); if (!cond) bad++; };
const flavorOf = g => 0;
// 受け口ぴったり＋工場に持ち越しのフルーツ n 個で、もう一度を始める
function setup({ carry = 4, seed = 7, stock = 0, fill = 1 } = {}) {
  const g = new Game(seed); g.start();
  for (let i = 0; i < stock; i++) g.applyPart(PARTS.find(p => p.id === 'stock'));
  g.cust = g.cust.map(() => null); g.queue = [];
  while (TK.tankFlavorVol(g) < g.S.cap * fill - 1e-6) { TK.spawnJelly(g, 0, false, Math.min(1, g.S.cap * fill - TK.tankFlavorVol(g)), 100); for (let i = 0; i < 10; i++) TK.stepTank(g, 1 / 60); }
  for (let i = 0; i < 240; i++) TK.stepTank(g, 1 / 60);
  for (let i = 0; i < carry; i++) { const b = FA.mkBody(g, 0, false, 1, g.L.A0 + 40 + i * 30, g.L.beltAy - 20); g.bodies.push(b); }
  g.retryDay();
  g.cust = g.cust.map(() => null); g.queue = []; g.arriveT = 1e9; // 客を来させない
  return g;
}
const run = (g, sec, each) => { for (let i = 0; i < sec * 60 && g.state === 'play'; i++) { if (each) each(g, i); g.arriveT = 1e9; g.step(1 / 60); } };
// 新しいゼリーを v ぶん受けに足す（プレイヤーが後で作った分の代わり。工場を通さずに直接）
const addNew = (g, v) => { for (let k = 0; k < v; k++) { TK.spawnJelly(g, 1, false, 1, 120); run(g, 0.3); } };

// A) ふつう: 持ち越し4個がそのまま処理されてあふれる → 時間は減らない
{ const g = setup({ carry: 4 }); const f0 = g.spillFree; run(g, 20);
  ok(f0 > 3.5 && g.stats.spillSec < 1e-6 && g.stats.spillVol > 3, 'A 持ち越しがそのままあふれる: 減らない', { 免除のはじめ: +f0.toFixed(2), あふれた量: +g.stats.spillVol.toFixed(2), 減った秒: +g.stats.spillSec.toFixed(2), 残りの免除: +g.spillFree.toFixed(2) });
  ok(g.spillFree < 1e-6, 'A そのあと免除は残らない');
  addNew(g, 3); ok(g.stats.spillSec > 0.5, 'A あとで作った分のあふれは減る', { 減った秒: +g.stats.spillSec.toFixed(2) }); }
// B) レビューの例: 持ち越し4個のうちに、ゼリーカップ2つで4ぶんすくう → 持ち越しはあふれずに入る → 免除は0、あとの新しいゼリーのあふれは減る
{ const g = setup({ carry: 4, stock: 2 }); const f0 = g.spillFree;
  g.tapStock(0); g.tapStock(1); run(g, 0.05);
  const fAfter = g.spillFree; run(g, 20);
  ok(fAfter < 1e-6, 'B すくって持ち越しの超えた分が消えたら、免除も消える', { はじめ: +f0.toFixed(2), すくったあと: +fAfter.toFixed(2), カップ: g.stocks.map(s => s && +s.vol.toFixed(2)) });
  const s0 = g.stats.spillSec; addNew(g, 6);
  ok(g.stats.spillSec - s0 > 1, 'B あとで作ったゼリーのあふれは時間が減る（前は免除が残っていた）', { 減った秒: +(g.stats.spillSec - s0).toFixed(2), 残りの免除: g.spillFree }); }
// C) 一部だけすくう: 持ち越し4個、カップ1つ（2ぶん）→ 免除は約2に減る → 持ち越しが処理されて約2あふれる → 減らない
{ const g = setup({ carry: 4, stock: 1 }); g.tapStock(0); run(g, 0.05); const f1 = g.spillFree; run(g, 20);
  ok(f1 > 1.5 && f1 < 2.5 && g.stats.spillSec < 0.05, 'C 一部すくう: 免除は残りの超えた分だけ、それがあふれても減らない', { すくったあとの免除: +f1.toFixed(2), あふれた量: +g.stats.spillVol.toFixed(2), 減った秒: +g.stats.spillSec.toFixed(3) }); }
// D) 客が持ち越しのゼリーを飲む: 持ち越しのフルーツが処理される前に飲まれると、免除も減る
{ const g = setup({ carry: 4 }); const f0 = g.spillFree;
  g.cust[0] = TK.newCust(g); g.cust[0].want = [0]; g.cust[0].st = 'wait'; g.cust[0].t = 0; g.cust[0].pat = 999; // 味0（受けの味）を飲む客
  let minFree = f0; run(g, 20, g => { minFree = Math.min(minFree, g.spillFree); if (g.cust[0] && g.cust[0].st !== 'wait') g.cust[0] = null; });
  ok(minFree < f0 - 0.5, 'D 客が飲むと、免除も減る', { はじめ: +f0.toFixed(2), いちばん少ないとき: +minFree.toFixed(2), 売れた: g.stats.sales, 減った秒: +g.stats.spillSec.toFixed(2) }); }
// E) 持ち越しが受け口を超えない（受けが半分）→ 免除は 0
{ const g = setup({ carry: 3, fill: 0.5 }); ok(g.spillFree < 1e-6, 'E 持ち越しが受け口を超えなければ、免除は 0', { 免除: g.spillFree }); }
// F) ノルマに届いても、持ち越しのあふれの免除はそのまま（持ち越しの分だけ）。届いたかどうかは関係ない
{ const g = setup({ carry: 4 }); g.earned = g.quota; const f0 = g.spillFree; run(g, 20);
  ok(f0 > 3.5 && g.stats.spillSec < 1e-6, 'F ノルマ達成のあとでも、持ち越しのあふれは減らない', { 減った秒: g.stats.spillSec }); }
// G) carryFree=false（前の形）: 持ち越しのあふれも減る
{ CFG.tank.spill.carryFree = false; const g = setup({ carry: 4 }); run(g, 20); CFG.tank.spill.carryFree = true;
  ok(g.spillFree === 0 && g.stats.spillSec > 1, 'G carryFree=false なら、持ち越しのあふれも減る', { 減った秒: +g.stats.spillSec.toFixed(2) }); }
// H) 次の日（nextDay）でも同じ
{ const g = new Game(3); g.start(); g.cust = g.cust.map(() => null);
  while (TK.tankFlavorVol(g) < g.S.cap - 1e-6) { TK.spawnJelly(g, 0, false, 1, 100); for (let i = 0; i < 10; i++) TK.stepTank(g, 1 / 60); }
  for (let i = 0; i < 3; i++) g.bodies.push(FA.mkBody(g, 0, false, 1, g.L.A0 + 40 + i * 30, g.L.beltAy - 20));
  g.nextDay(); g.cust = g.cust.map(() => null); g.queue = []; const f0 = g.spillFree; run(g, 20);
  ok(f0 > 2.5 && g.stats.spillSec < 1e-6, 'H 次の日でも、持ち越しのあふれは減らない', { 免除のはじめ: +f0.toFixed(2), 減った秒: g.stats.spillSec }); }
// I) 客のコップから受けへ戻ったゼリーで受け口を超えた（客があきらめた・ゼリーカップを渡した）: 超えた分はこぼれて、時間は減らない。
//    そのあと次のゼリーが落ちても、戻った分の罰を払わされない（前は受け口を超えたまま残り、次のゼリーのときに払っていた）
for (const how of ['あきらめ', 'カップ']) {
  const g = setup({ carry: 0, stock: how === 'カップ' ? 1 : 0, fill: 1 }); // 受け口ぴったり、味0
  if (how === 'カップ') { g.tapStock(0); run(g, 0.05); while (TK.tankFlavorVol(g) < g.S.cap - 1e-6) { TK.spawnJelly(g, 0, false, Math.min(1, g.S.cap - TK.tankFlavorVol(g)), 100); run(g, 0.2); } }
  const c = TK.newCust(g); c.want = [0]; c.st = 'wait'; c.t = 0; c.p = 999; g.cust[0] = c;
  for (let i = 0; i < 600 && !(g.cust[0] && g.cust[0].cup.cur && g.cust[0].cup.cur.vol > 0.3); i++) { g.arriveT = 1e9; g.step(1 / 60); } // 吸いはじめるまで
  // 吸っている途中で、受けを受け口まで足す（ここではまだあふれない）
  for (let k = 0; k < 4 && TK.tankFlavorVol(g) < g.S.cap - 1e-3; k++) { TK.spawnJelly(g, 0, false, Math.min(1, g.S.cap - TK.tankFlavorVol(g)), 100); }
  const cur = g.cust[0] && g.cust[0].cup.cur ? g.cust[0].cup.cur.vol : 0, s0 = g.stats.spillSec, f0 = g.stats.spillFree || 0;
  if (how === 'あきらめ') g.cust[0].p = 0.001; else TK.giveStock(g, 0, 0);
  run(g, 0.1);
  const over = TK.tankFlavorVol(g) - g.S.cap, sBack = g.stats.spillSec - s0;
  TK.spawnJelly(g, 1, false, 1, 120); run(g, 0.1); const sNext = g.stats.spillSec - s0 - sBack;
  ok(cur > 0.05 && over < 0.03 && sBack < 1e-6 && Math.abs(sNext - 1.5 * (g.day <= CFG.tank.spill.early.days ? CFG.tank.spill.early.mul : 1)) < 0.05,
    `I 戻ったゼリーで超えた分（${how}）: こぼれて時間は減らず、次の1つぶんだけ罰`, { 吸いかけ: +cur.toFixed(2), 戻ったあと超えた量: +over.toFixed(3), 戻ったときに減った秒: +sBack.toFixed(3), 次の1つで減った秒: +sNext.toFixed(3), 免除に数えた量: +((g.stats.spillFree || 0) - f0).toFixed(3) });
}
console.log(bad ? `NG ${bad} 件` : 'すべて OK');
process.exit(bad ? 1 : 0);
