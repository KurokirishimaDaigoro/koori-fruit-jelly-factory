#!/usr/bin/env node
// 後半要素の耐久チェック（ブラウザ不要）。パーツを盛った状態で後半の日（おまつり・霜・5種・2味の客）を回し、
// 毎刻みで「壊れていないか」を確かめる:
//   - 例外が出ない／位置と速度が有限で画面の中
//   - ゼリーの量が合う: 開店時の在庫 + 今日つくった量 = 今の在庫（受け・コップ・吸い込み中・カップ）+ 売った + 帰った客の分 + 溶けた氷
//   - 詰み: 客が待っているのに30秒以上1杯も売れない区間（原因の調査用に状態を出す）
//   node tools/stress.mjs [--give stock=3] [--seeds 24] [--first 1] [--from 6] [--days 6] [--parts max|random|none]   （--first で何番目のシードから。並列に分けるとき）
import { CFG, PARTS } from '../src/game/config.js';
import { Game, STEP, PZ, FA, TK } from '../src/game/game.js';
import { makeRng } from '../src/game/rng.js';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d);
for (let i = 0; i < args.length; i++) if (args[i] === '--set') { // --set a.b.c=値（比べる用。bot.mjs と同じ）
  const [k, val] = args[i + 1].split('='), path = k.split('.'); let o = CFG; for (let j = 0; j < path.length - 1; j++) o = o[path[j]];
  o[path[path.length - 1]] = val === 'true' ? true : val === 'false' ? false : isNaN(+val) ? val : +val;
}
const FIRST = +opt('first', 1), SEEDS = +opt('seeds', 24), FROM = +opt('from', 6), DAYS = +opt('days', 6), MODE = opt('parts', 'random');

const stockVol = g => g.stocks.reduce((a, s) => a + (s ? s.vol : 0), 0);
const cupVol = g => g.cust.reduce((a, c) => a + (c && (c.st === 'in' || c.st === 'wait') ? c.cup.vol + (c.cup.cur ? c.cup.cur.vol : 0) : 0), 0); // 売れた・帰った客のコップは soldVol / lostVol に入っている
const tankVol = g => g.jelly.reduce((a, j) => a + j.vol, 0);
const inv = g => tankVol(g) + cupVol(g) + stockVol(g);
const out = g => g.stats.soldVol + g.stats.lostVol + g.stats.iceMelt + (g.stats.spillVol || 0) + (g.stats.iceSpill || 0); // spillVol: 受け口からあふれて消えた量 / iceSpill: ふちより上の氷がこぼれた量
const made = g => g.stats.jellyMade.reduce((a, b) => a + b, 0) + g.stats.iceMade;
const fin = o => Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.vx ?? 0) && Number.isFinite(o.vy ?? 0);

function giveParts(g, rng) {
  if (MODE === 'none') return 'なし';
  const got = [];
  for (const p of PARTS) {
    const n = MODE === 'max' ? (p.max || 3) : rng.int((p.max || 3) + 1);
    for (let k = 0; k < n; k++) {
      if (p.cut) { const i = g.slots.findIndex(s => s == null); g.own[p.id] = (g.own[p.id] || 0) + 1; if (i >= 0) g.slots[i] = p.cut; else g.slots[rng.int(g.slots.length)] = p.cut; }
      else g.applyPart(p); // applyPart が own を数える（ここで足すと二重になる）
    }
    if (n) got.push(p.id + (n > 1 ? '×' + n : ''));
  }
  return got.join(' ');
}

const problems = [], stalls = [];
let skipped = 0, steps = 0, sales = 0, iceSpill = 0, spillSec = 0, days = 0;
for (let s = FIRST; s < FIRST + SEEDS; s++) {
  const seed = s * 104729, g = new Game(seed), rng = makeRng(seed ^ 0x5bd1e995);
  g.start();
  let parts = giveParts(g, rng);
  for (let i = 0; i < args.length; i++) if (args[i] === '--give') { // --give stock=3: パーツ（カッター以外）を必ず持たせる（上限まで）
    const [id, n] = args[i + 1].split('='), p = PARTS.find(q => q.id === id);
    while ((g.own[id] || 0) < Math.min(+n || 1, p.max || 3)) g.applyPart(p);
    parts += ` +${id}×${g.own[id]}`;
  }
  g.day = FROM - 1; g.nextDay();
  let tapT = 0, boostT = 0, cutT = 0, toolT = 0, lastSale = g.time, base = inv(g);
  const fail = (what, extra) => { problems.push({ seed, day: g.day, t: +g.time.toFixed(2), what, ...extra, parts }); };
  try {
    while (g.day < FROM + DAYS) {
      const prevSales = g.stats.sales, earned0 = g.earned, stIn = g.state; // 入力の前に取る（ゼリーカップを渡すと、その場で売れる）
      if (g.state === 'play') {
        // 上手な人くらいの手: 見本の手、客タップ、手動カット、ホールドとゼリーカップもときどき
        if ((tapT -= STEP) <= 0) { tapT = rng.range(0.35, 0.7); const b = PZ.bestGroup(g); if (b && !(rng.next() < 0.7 && PZ.overAim(g, b.g))) g.tapCell(b.x, b.y); } // 受け口からあふれる手は7割がた待つ（ときどき あふれさせる）
        if ((boostT -= STEP) <= 0) { boostT = rng.range(0.4, 1); const i = g.cust.findIndex(c => c && c.st === 'wait' && c.cup.cur); if (i >= 0) g.tapCustomer(i); }
        if ((cutT -= STEP) <= 0) { cutT = rng.range(0.5, 1.2); const b = g.bodies.find(b => !b.ice && b.frac >= 0.5); if (b) g.cut(b.x - 20, b.y, b.x + 20, b.y, null); }
        if ((toolT -= STEP) <= 0) {
          toolT = rng.range(1, 3);
          const r = rng.next();
          if (r < 0.3 && g.hold.length) { g.armHold(rng.int(g.hold.length)); g.tapCell(rng.int(g.cols), rng.int(g.rows)); }
          else if (r < 0.6 && g.stocks.length) { const k = rng.int(g.stocks.length); g.tapStock(k); if (g.stocks[k]) g.tapCustomer(rng.int(g.cust.length)); }
          else if (r < 0.7) for (let k = 0; k < 4; k++) g.nekoTap();
          else if (r < 0.75 && g.coins >= g.gachaCost) { const p = g.buyGacha(); if (p) { g.takePart(p); if (g.pending) { if (rng.next() < 0.5) g.placePending(rng.int(g.slots.length)); else g.sellPending(); } } }
        }
      }
      const spill0 = g.stats.spillSec, st0 = g.state, ex0 = g.state === 'play' ? TK.carryExcess(g) : 0;
      g.step(STEP); steps++;
      // 境界の見張り（2026-12-23 追加）: 出来事を毎刻み受け取り、あふれの秒・閉店の回数・受け口・免除・行列の数を確かめる
      { const ev = g.drainEvents(); let evSec = 0, ends = 0;
        let evPrice = 0;
        for (const e of ev) {
          if (e.type === 'spill') evSec += e.sec || 0; if (e.type === 'dayEnd') ends++; if (e.type === 'sale') evPrice += e.price;
          if (e.type === 'siren' && !(e.level >= 1 && e.level === g.queueLv)) fail('サイレンが行列の段階と合わない', { lv: e.level, now: g.queueLv });
          if (e.type === 'aroma') { if (e.on === g._aromaLast) fail('いい匂いの入った／外れたが続けて同じ', { on: e.on }); g._aromaLast = e.on; }
          if (e.type === 'dayStart') g._aromaLast = false;
        }
        if (stIn === 'play' && g.state !== 'result' && g.earned - earned0 !== evPrice && CFG.cust.partialPay === 0) fail('売上の増え方と売れた出来事が合わない', { d: g.earned - earned0, ev: evPrice });
        if (g.coins < 0) fail('コインがマイナス', { c: g.coins });
        if (g.queueLv < 0 || g.queueLv > 3) fail('行列の段階が範囲の外', { lv: g.queueLv });
        for (const c of g.cust) if (c && c.cup.vol > CFG.cup.size + 0.02) { fail('コップが1杯より多い', { v: +c.cup.vol.toFixed(3) }); break; }
        for (const k of g.stocks) if (k && k.vol > CFG.cup.size + 0.02) { fail('ゼリーカップが1杯より多い', { v: +k.vol.toFixed(3) }); break; }
        if (g.state !== 'play' && g.state !== 'pause' && (g.stockReach || []).some(Boolean)) fail('閉店中・結果画面でカップを取りに来ている', { state: g.state });
        if (g.state === 'play' && g.stockReach) { // カップの自動受け渡し（要判断29）: 取りに来ている人は行列にいて、カップはあり、選ばれておらず、1人1つまで
          const seen = new Set();
          g.stockReach.forEach((r, k) => { if (!r) return;
            if (!g.stocks[k]) fail('取りに来ているのにカップがない', { k });
            if (CFG.stock.auto.keepSel && g.stockSel === k) fail('選んでいるカップを取りに来ている', { k });
            if (!g.queue.includes(r.cu)) fail('取りに来ている人が行列にいない', { k });
            if (seen.has(r.cu)) fail('1人が2つのカップを取りに来ている', { k }); seen.add(r.cu);
            if (!r.cu.want.includes(g.stocks[k] ? g.stocks[k].t : -1)) fail('欲しくない味のカップを取りに来ている', { k }); });
        }
        if (g.state === 'play' || st0 === 'play') {
          if (Math.abs((g.stats.spillSec - (st0 === 'play' ? spill0 : 0)) - evSec) > 1e-6 && g.stats.spillSec >= spill0) fail('あふれの秒と出来事の秒が合わない', { stat: +(g.stats.spillSec - spill0).toFixed(4), ev: +evSec.toFixed(4) });
          if (ends > 1) fail('1刻みに閉店が2回', { ends });
          if (g.time < 0) fail('残り時間がマイナス', { time: g.time });
        }
        if (g.state === 'play') {
          const over = TK.tankFlavorVol(g) - g.S.cap, deadTop = g.jelly.some(j => j.dead && !j.ice);
          if (CFG.tank.spill.on && over > 0.05 && !deadTop) // あふれ（spill.on）のときだけ。spill.on=false（前の「満杯で止まる」形）では、受け口より上にたまってよい
            fail('受け口を超えたまま', { over: +over.toFixed(3) });
          if ((g.spillFree || 0) < -1e-9) fail('免除がマイナス', { f: g.spillFree });
          if (st0 === 'play' && (g.spillFree || 0) > ex0 + 1e-6) fail('免除が持ち越しの超えた分より多い', { f: +g.spillFree.toFixed(3), ex: +ex0.toFixed(3) }); // 刻みのはじめに carryExcess まで減らす作りなので、はじめの値と比べる
          if (g.queue.length > TK.queueCap(g)) fail('行列がマスより多い', { n: g.queue.length, cap: TK.queueCap(g) });
        }
      }
      if (g.state === 'play') g._iceCounted = false; else if (!g._iceCounted) { g._iceCounted = true; iceSpill += g.stats.iceSpill || 0; spillSec += g.stats.spillSec || 0; days++; }
      if (g.stats.sales > prevSales) { lastSale = g.time; sales += g.stats.sales - prevSales; }
      if (g.state === 'play') {
        const d = base + made(g) - inv(g) - out(g);
        // 吸い込み途中で止まった 0.001 未満の残りは捨てる作り（releaseCur・takeFromTank・giveStock）なので、その誤差は許す。
        // 1杯ごとに少しずつたまるので、その日に売れた杯数ぶん（1杯 0.001）を足す
        if (Math.abs(d) > 0.01 + 0.001 * g.stats.sales) { fail('ゼリーの量が合わない', { diff: +d.toFixed(4) }); base -= d; }
        for (const b of g.bodies) if (!fin(b) || b.x < -50 || b.x > 410 || b.y > 700) { fail('工場の物体が外へ', { x: b.x, y: b.y }); b.dead = true; break; }
        for (const j of g.jelly) if (!fin(j) || j.x < g.L.tx0 - 30 || j.x > g.L.tx1 + 30 || j.y > g.L.ty1 + 30) { fail('ゼリーが受けの外へ', { x: +j.x.toFixed(1), y: +j.y.toFixed(1) }); break; }
        if (g.jelly.length > 600) fail('ゼリーが多すぎる', { n: g.jelly.length });
        const waiting = g.cust.some(c => c && c.st === 'wait');
        if (waiting && lastSale - g.time > 30) {
          const { v, ice } = TK.tankVolBy(g);
          stalls.push({ seed, day: g.day, t: +g.time.toFixed(0), full: FA.factoryFull(g), tank: v.map(x => +x.toFixed(1)), ice: +ice.toFixed(1), want: g.cust.map(c => c ? c.want.join('+') + ':' + c.cup.vol.toFixed(1) : '-'), move: !!PZ.bestGroup(g), parts });
          lastSale = g.time;
        }
      } else if (g.state === 'result') {
        if (g.cleared) { g.chooseReward(rng.int(3)); if (g.pending) g.placePending(rng.int(g.slots.length)); g._retries = 0; }
        else if ((g._retries = (g._retries || 0) + 1) > 4) { g._retries = 0; g.nextDay(); skipped++; } // もう一度のおまけには上限があり、後半は届かない日もある。5回目で次の日へ（止まらないように）
        else g.retryDay();
        base = inv(g); lastSale = g.time; // 新しい日（stats がリセットされる）
      }
    }
  } catch (e) { fail('例外', { err: String(e.stack || e).split('\n').slice(0, 3).join(' | ') }); }
}
console.log(`パーツ ${MODE}・DAY${FROM}〜${FROM + DAYS - 1}・${SEEDS}シード: ${steps} 刻み、${sales} 杯${skipped ? `（届かず次の日へ ${skipped} 回）` : ''}`);
console.log(`1日あたり: あふれ ${(spillSec / Math.max(1, days)).toFixed(1)} 秒、ふちからこぼれた氷 ${(iceSpill / Math.max(1, days)).toFixed(2)}（${days} 日）`);
const uniq = new Map(); for (const p of problems) { const k = p.what; if (!uniq.has(k)) uniq.set(k, []); uniq.get(k).push(p); }
if (!problems.length) console.log('問題なし');
for (const [k, ps] of uniq) { console.log(`NG ${k}: ${ps.length} 件`); for (const p of ps.slice(0, 3)) console.log('   ', JSON.stringify(p)); }
console.log(`30秒以上売れない区間: ${stalls.length} 件`);
for (const s of stalls.slice(0, 6)) console.log('   ', JSON.stringify(s));
process.exit(problems.length ? 1 : 0);
