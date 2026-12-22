// カップの自動受け渡し（CFG.stock.auto、要判断29）の確認（ブラウザなし）
//   node tools/stockcheck.mjs
import { CFG, PARTS } from '../src/game/config.js';
import { Game, TK } from '../src/game/game.js';
let bad = 0;
const ok = (c, what, info) => { console.log(`${c ? 'OK  ' : 'NG  '} ${what}${info ? '  ' + JSON.stringify(info) : ''}`); if (!c) bad++; };
// 受けに味0 を入れて、カップを1つ満たした状態。客は来させない。行列に want の客を並べる
function setup(wants, { stocks = 1 } = {}) {
  const g = new Game(11); g.start();
  for (let i = 0; i < stocks; i++) g.applyPart(PARTS.find(p => p.id === 'stock'));
  g.cust = g.cust.map(() => ({ want: [4], p: 999, mp: 999, st: 'wait', t: 0, look: 0, boost: 0, cup: { vol: 0, mix: [0, 0, 0, 0, 0], ice: 0, cur: null } })); // 席はふさいでおく（味4、受けにない）
  while (TK.tankFlavorVol(g) < 8) TK.spawnJelly(g, 0, false, 1, 150);
  for (let i = 0; i < 120; i++) TK.stepTank(g, 1 / 60);
  for (let k = 0; k < stocks; k++) g.tapStock(k);
  g.queue = wants.map(w => { const c = TK.newCust(g); c.want = w; return c; });
  return g;
}
const run = (g, sec) => { for (let i = 0; i < sec * 60; i++) { g.arriveT = 1e9; g.step(1 / 60); } };
const evs = g => g.drainEvents().map(e => e.type);
{ const g = setup([[2], [0], [1]]); const e0 = g.earned; g.drainEvents(); run(g, 0.5); const mid = g.stocks[0] !== null && g.queue.length === 3;
  run(g, 0.5); const ev = evs(g);
  ok(mid && g.stocks[0] === null && g.queue.length === 2 && g.queue.every(c => !c.want.includes(0)) && g.earned > e0 && ev.includes('stockReach') && ev.includes('stockTake') && ev.includes('sale'),
    'A 行列の2番目の客（味0）が、0.8秒でカップを持っていく（売れて、行列が1人へる）', { 途中でまだある: mid, 売上: g.earned - e0, 行列: g.queue.length, 出来事: [...new Set(ev)].join(',') }); }
{ const g = setup([[0]]); g.tapStock(0); /* 選ぶ＝とっておく */ run(g, 2);
  ok(g.stocks[0] !== null && g.queue.length === 1, 'B 選んでいる（光っている）カップは持っていかない', { カップ: !!g.stocks[0], 行列: g.queue.length });
  g.tapStock(0); run(g, 1); ok(g.stocks[0] === null && g.queue.length === 0, 'B もう一度タップして選ぶのをやめると、持っていく'); }
{ const g = setup([[1], [2]]); run(g, 2); ok(g.stocks[0] !== null && g.queue.length === 2, 'C 合う客がいなければ、持っていかない'); }
{ const g = setup([[1], [0]]); run(g, 0.4); g.tapStock(0); run(g, 2);
  ok(g.stocks[0] !== null, 'D 取りに来ている途中で選ぶと、やめる（とっておける）', { 出来事: [...new Set(evs(g))].join(',') }); }
{ CFG.stock.auto.scope = 'front'; const g = setup([[1], [0]]); run(g, 2); CFG.stock.auto.scope = 'queue';
  ok(g.stocks[0] !== null, 'E scope=front: 先頭が合わなければ、2番目の客は取りに来ない'); }
{ const g = setup([[0], [0]], { stocks: 2 }); run(g, 1.2); ok(g.stocks.every(s => s === null) && g.queue.length === 0, 'F カップ2つ・合う客2人: 1人1つずつ持っていく', { 行列: g.queue.length }); }
{ CFG.stock.auto.on = false; const g = setup([[0]]); run(g, 2); CFG.stock.auto.on = true; ok(g.stocks[0] !== null, 'G auto.on=false なら、前と同じ（持っていかない）'); }
{ const g = new Game(11); g.start(); g.applyPart(PARTS.find(p => p.id === 'stock')); g.cust = g.cust.map(() => ({ want: [4], p: 999, mp: 999, st: 'serve', t: -1e9, look: 0, boost: 0, cup: { vol: 0, mix: [0, 0, 0, 0, 0], ice: 0, cur: null } })); // 席は「売れて帰るところ」でふさぐ（氷を吸わない）
  while (TK.tankFlavorVol(g) < 8) TK.spawnJelly(g, 0, false, 1, 150); TK.spawnJelly(g, 0, true, 1, 150); for (let i = 0; i < 120; i++) TK.stepTank(g, 1 / 60);
  g.tapStock(0); const st = g.stocks[0], want = TK.priceOf(g, st); g.queue = [Object.assign(TK.newCust(g), { want: [0] })]; g.drainEvents();
  for (let i = 0; i < 60; i++) { g.arriveT = 1e9; g.step(1 / 60); } const sale = g.drainEvents().find(e => e.type === 'sale');
  ok(sale && st.ice > 0 && sale.price === want.price && sale.tier === want.tier && sale.from === 'queue', 'H 持っていったカップも、ふつうの値段（氷ぴったりボーナス込み）で売れる', { 氷の割合: +(st.ice / CFG.cup.size).toFixed(2), 段: sale && sale.tier, 値段: sale && sale.price, 見込み: want.price }); }
// I) 取りに来ている途中で、そのお客さんが席に座った（席が空いた）: 同じ刻みで取りに来るのをやめ、カップは残る（席のお客さんには手で渡す）
{ const g = setup([[0], [1]]); run(g, 0.3); const before = !!(g.stockReach && g.stockReach[0]);
  g.cust[0] = null; g.drainEvents(); g.arriveT = 1e9; g.step(1 / 60);
  const ev = g.drainEvents().filter(e => e.type === 'stockReach');
  ok(before && !g.stockReach[0] && g.stocks[0] && g.cust[0] && g.cust[0].want[0] === 0 && ev.some(e => e.on === false), 'I 取りに来ている人が席に座ったら、同じ刻みでやめる（カップは残る）', { 前: before, 席: g.cust[0] && g.cust[0].want }); }
// J) 取りに来ている途中で「そこまで」（時間切れ・あふれ閉店）: 取りに来るのをやめ（やめた出来事も出す）、結果画面に輪が残らない。カップは残る
{ const g = setup([[0]]); run(g, 0.3); const before = !!(g.stockReach && g.stockReach[0]); g.drainEvents(); g.endDay();
  const ev = g.drainEvents().filter(e => e.type === 'stockReach');
  for (let i = 0; i < 120; i++) g.step(1 / 60);
  ok(before && !(g.stockReach || []).some(Boolean) && ev.some(e => e.on === false) && g.stocks[0], 'J 取りに来ている途中で「そこまで」: やめる（結果画面に輪が残らない、カップは残る）', { 前: before, 後: (g.stockReach || []).filter(Boolean).length, 状態: g.state }); }
// K) とっておいた（選んだ）カップは、ホールド枠を押すと選ぶのが外れる（元ゲームと同じ、選べるのは1つ）。そのあと合う客が持っていく（今のふるまいの記録）
{ const g = setup([[0]]); g.applyPart(PARTS.find(p => p.id === 'hold')); g.tapStock(0); run(g, 1); const kept = !!g.stocks[0];
  g.armHold(0); run(g, 1);
  ok(kept && g.stockSel === -1 && g.stocks[0] === null, 'K （記録）とっておいたカップも、ホールド枠を押すと選ぶのが外れて、持っていかれる', { とっておけた: kept, 後: !!g.stocks[0] }); }
// L) とっておいたカップは「そこまで」で選ぶのが外れる（元ゲームと同じ）。次の日、合う客が来ると持っていく（今のふるまいの記録）
{ const g = setup([[3]]); g.tapStock(0); run(g, 0.5); g.endDay(); for (let i = 0; i < 120; i++) g.step(1 / 60);
  const sel = g.stockSel, has = !!g.stocks[0]; g.showResult && g.state !== 'result' && g.showResult();
  g.nextDay ? g.nextDay() : g.retry(); g.queue = [Object.assign(TK.newCust(g), { want: [0] })]; run(g, 1);
  ok(has && sel === -1 && g.stocks[0] === null, 'L （記録）とっておいたカップは日をまたぐと選ぶのが外れ、次の日に持っていかれる', { 次の日: g.day, 選択: sel }); }
console.log(bad ? `NG ${bad} 件` : 'すべて OK'); process.exit(bad ? 1 : 0);
