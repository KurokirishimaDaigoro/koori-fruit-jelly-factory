// ゼリー受け（タンク）と客の吸引コップ。
// ゼリーは味ごとに混ざらず、軽い疑似物理（円＋ばね減衰）で積もる。各席の吸い込み口はタンクの底にあり、
// 待っている客のコップが「欲しい味」のゼリーだけを引き寄せて吸う。違う味は弱くどかすだけ。
// 底にたまった味が誰にも欲しがられないと吸い込み口がふさがれる＝作りすぎ・偏りが詰まりになる。
import { CFG, FRUITS } from './config.js';
import { clamp } from './rng.js';
import { nTypes } from './puzzle.js';

let nextId = 1;
export const jellyR = (g, vol) => Math.max(4, CFG.tank.radius * Math.sqrt(vol) * (CFG.tank.bowl.on
  ? Math.pow(CFG.tank.cap / Math.max(CFG.tank.cap, g.S.cap), CFG.tank.bowl.shrink) : Math.sqrt(Math.max(0.5, CFG.tank.cap / g.S.cap))));

// 器（ボウル）の形。台形: 底 (x0b..x1b, yB)、ふち (x0r..x1r, yR)。g.S.cap が変わったら作り直す。bowl.on=false のときは前の箱（ゼリー受けの四角）
export function bowl(g) {
  const L = g.L, cap = g.S.cap, b = g._bowl;
  if (b && b.cap === cap && b.L === L) return b;
  const B = CFG.tank.bowl, cx = L.W / 2, r1 = jellyR(g, 1), A = B.pack * cap * Math.PI * r1 * r1;
  let o;
  if (!B.on) o = { x0b: L.tx0, x1b: L.tx1, x0r: L.tx0, x1r: L.tx1, yB: L.ty1, yR: L.ty0 };
  else {
    const wb = B.bottom; let h = B.depth + B.depthPer * (cap - CFG.tank.cap), wr = 2 * A / h - wb;
    if (wr > B.maxRim) { wr = B.maxRim; h = 2 * A / (wb + wr); }
    if (wr < wb) { wr = wb; h = A / wb; }
    o = { x0b: cx - wb / 2, x1b: cx + wb / 2, x0r: cx - wr / 2, x1r: cx + wr / 2, yB: L.ty1, yR: L.ty1 - h };
  }
  o.cap = cap; o.L = L; o.cx = cx; o.wb = o.x1b - o.x0b; o.wr = o.x1r - o.x0r; o.h = o.yB - o.yR;
  // 斜めの壁の内向きの法線（左の壁は右上を、右の壁は左上を向く）
  const dx = o.x0b - o.x0r, len = Math.hypot(dx, o.h) || 1;
  o.nL = { x: o.h / len, y: -dx / len }; o.nR = { x: -o.h / len, y: -dx / len };
  return g._bowl = o;
}
// 器の中の高さ y での幅
export const bowlW = (g, y) => { const b = bowl(g), u = clamp((b.yB - y) / Math.max(1, b.h), 0, 1); return b.wb + (b.wr - b.wb) * u; };
// ゼリーが受け口の f 割まで入ったときの面の高さ（描画用。台形の面積を逆に解く）
export function levelY(g, f) {
  const b = bowl(g), A = (b.wb + b.wr) / 2 * b.h * clamp(f, 0, 1.2), k = (b.wr - b.wb) / Math.max(1, b.h);
  const hh = k < 1e-6 ? A / b.wb : (-b.wb + Math.sqrt(b.wb * b.wb + 2 * k * A)) / k;
  return b.yB - hh;
}

export function spawnJelly(g, t, ice, vol, x) {
  const L = g.L;
  // 受け口からあふれる: 新しいゼリーはいつも入る（置ける量は無限）。受け口（g.S.cap）を超えた分は、いちばん上にあるゼリーから
  // あふれて消え、あふれた量×secPer 秒だけ残り時間が減る。上のゼリーが消えるので、つまった味を「あふれさせて流す」こともできる（時間と引きかえ）
  if (!ice && CFG.tank.spill.on && g.state === 'play') spillOver(g, tankFlavorVol(g) + vol - g.S.cap);
  const r = jellyR(g, vol);
  g.jelly.push({
    id: nextId++, t, ice, vol, r, x: clamp(x, bowl(g).x0r + r + 2, Math.min(L.jarR, bowl(g).x1r) - r - 2), y: L.ty0 - r * 0.5,
    vx: g.rng.range(-20, 20), vy: CFG.tank.spawnVy, born: 0,
    wob: 0, wobV: 0, landed: false, dead: false,
  });
}

// あふれたゼリーの見た目（g.spillFx）。ふちの近い方の端から外へこぼれて、器の外を落ちる。当たり判定はない（描画用）
function spillFx(g, j, vol) {
  const b = bowl(g), side = j.x < b.cx ? -1 : 1, x = side < 0 ? b.x0r - 2 : b.x1r + 2;
  const p = { x, y: b.yR - 4, vx: side * g.rng.range(50, 90), vy: -g.rng.range(40, 90), r: jellyR(g, vol), t: j.t, ice: j.ice, life: 0, vol };
  (g.spillFx || (g.spillFx = [])).push(p);
  return p;
}
export function stepSpillFx(g, dt) {
  if (!g.spillFx || !g.spillFx.length) return;
  for (const p of g.spillFx) { p.life += dt; p.vy += 520 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  g.spillFx = g.spillFx.filter(p => p.life < 1.1 && p.y < g.L.H + 20);
}

function spillOver(g, over, back) {
  if (over <= 1e-3) return;
  // 上から消す量を先に決める（小さすぎる残りは一緒に消す。吸われている途中＝dead は残す）
  const top = g.jelly.filter(j => !j.ice && !j.dead).sort((a, b) => a.y - b.y), plan = [];
  let rest = over, removed = 0;
  for (const j of top) {
    if (rest <= 1e-3) break;
    let k = Math.min(j.vol, rest); rest -= k; if (j.vol - k < 0.02) k = j.vol;
    plan.push([j, k]); removed += k;
  }
  // 罰は実際にこぼれた分だけ（上が全部吸われている途中で残った分は、次にこぼれたときに数える。2重に数えない）
  // back: 客のコップから受けへ戻ったゼリーで超えた分（もともと受けにあったもの）は、時間を減らさない
  const base = Math.min(over, removed);
  const free = back ? base : Math.min(base, g.spillFree || 0);
  if (free > 0) { if (!back) g.spillFree -= free; g.stats.spillFree = (g.stats.spillFree || 0) + free; }
  // 前の日から持ち越した分（g.spillFree、beginDay で決める）があふれるのも、時間を減らさない
  const E = CFG.tank.spill.early, sec = (base - free) * CFG.tank.spill.secPer * (g.day <= E.days ? E.mul : 1);
  g.time = Math.max(0, g.time - sec);
  g.stats.spillSec += sec;
  for (const [j, k] of plan) {
    j.vol -= k; g.stats.spillVol += k; // spillVol は実際に消えた量
    const p = spillFx(g, j, k);
    g.emit('spill', { x: p.x, y: p.y, t: j.t, vol: k, sec: sec * k / Math.max(1e-6, removed) }); // 出来事の秒の合計 = 減った秒
    if (j.vol < 1e-6) j.gone = true; else j.r = jellyR(g, j.vol);
  }
  g.jelly = g.jelly.filter(j => !j.gone);
}

// 受け口の高さ（論理座標の y）。器の形（bowl.on）では、ボウルのふちの高さ。描画用
export function brimY(g) {
  if (CFG.tank.bowl.on) return bowl(g).yR;
  // 前の箱: 受け口ぴったりまで入れたとき、ゼリーの山の高いところがだいたい来る高さ
  const L = g.L, R = CFG.tank.radius, area = Math.PI * R * R * Math.max(0.5 * g.S.cap, CFG.tank.cap);
  return L.ty1 - Math.min(L.ty1 - L.ty0 - 6, 2 * area / (L.tx1 - L.tx0));
}

// 前の日から持ち越した分のうち、まだ受け口を超えている量（ゼリー受け＋持ち越した工場のフルーツ − 受け口）。
// 持ち越したフルーツがゼリーになる前に、客が飲む・ゼリーカップですくうと減る。持ち越したフルーツが全部ゼリーになれば 0（受け口より多くは入らない）
export function carryExcess(g) {
  let v = tankFlavorVol(g);
  for (const b of g.bodies) if (b.carry && !b.ice && !b.frozen && !b.dead) v += b.vol;
  for (const q of g.spawnQ) if (q.carry && !q.frozen) v += 1;
  return Math.max(0, v - g.S.cap);
}

export function tankFlavorVol(g) { let v = 0; for (const j of g.jelly) if (!j.ice) v += j.vol; return v; }
export function tankVolBy(g) {
  const v = [0, 0, 0, 0, 0]; let ice = 0;
  for (const j of g.jelly) { if (j.ice) ice += j.vol; else v[j.t] += j.vol; }
  return { v, ice };
}

// ---- 客 ----
export function newCust(g) {
  const C = CFG.cust, nt = nTypes(g);
  let first;
  const fill = clamp((tankFlavorVol(g) / g.S.cap - 0.5) / 0.4, 0, 1);
  if (g.rng.next() < C.wantBias + (C.wantBiasFull - C.wantBias) * fill) { // タンクにある味を欲しがる（重みつき）
    const { v } = tankVolBy(g); let tot = 0; for (let t = 0; t < nt; t++) tot += v[t];
    if (tot > 0.2) { let r = g.rng.next() * tot; first = 0; for (let t = 0; t < nt; t++) { r -= v[t]; if (r <= 0) { first = t; break; } } }
  }
  if (first === undefined) first = g.rng.int(nt);
  const want = [first];
  if (g.day >= C.twoFrom && g.rng.next() < C.twoRate) { let t; do { t = g.rng.int(nt); } while (t === first); want.push(t); }
  const p = (C.patience - Math.min(C.patienceDayMax, g.day)) * g.S.patience;
  return { want, p, mp: p, st: 'in', t: 0, look: g.rng.int(1 << 20), boost: 0, cup: { vol: 0, mix: [0, 0, 0, 0, 0], ice: 0, cur: null } };
}

const cupMul = (g, cu) => {
  const P = CFG.cup, pump = 1 + P.pumpStep * g.S.pump, b = cu.boost > 0;
  return { pull: P.pull * pump * (b ? P.boostPull : 1), range: P.range * Math.sqrt(pump) * (b ? P.boostRange : 1), rate: P.rate * pump * (b ? P.boostRate : 1) };
};
const iceRoom = cu => CFG.cup.iceAccept * CFG.cup.size - cu.cup.ice;
const accepts = (cu, j) => (j.ice ? iceRoom(cu) > 1e-4 : cu.want.includes(j.t)) && cu.cup.vol < CFG.cup.size - 1e-4;

export function boostCust(g, i) {
  const cu = g.cust[i]; if (!cu || cu.st !== 'wait') return false;
  cu.boost = CFG.cup.boostDur; g.stats.boosts++;
  g.emit('boost', { i, x: g.L.seatX(i) });
  return true;
}

const comboLive = g => g.pt - g.lastSale <= CFG.price.comboWin;
export const comboMult = g => 1 + Math.min(CFG.price.comboMax, CFG.price.comboStep * (comboLive(g) ? g.combo + 1 : 0));
export const iceTier = r => (r >= 0.2 && r <= 0.4 ? 2 : r >= 0.08 && r <= 0.5 ? 1 : r > 0.5 ? -1 : 0);
export function priceOf(g, cup) {
  const P = CFG.price, tier = iceTier(cup.ice / CFG.cup.size);
  const im = tier === 2 ? g.S.ice : tier === 1 ? P.iceNear : tier === -1 ? P.iceOver : 1;
  const ar = 1 + (g.aroma || 0) * CFG.aroma.price; // いい匂いで売値（既定 price 0 で変わらない）
  return { tier, price: Math.max(1, Math.round(P.base * (1 + P.dayGrow * (g.day - 1)) * g.S.price * im * comboMult(g) * ar)) };
}

function sell(g, i) {
  const cu = g.cust[i];
  cu.st = 'serve'; cu.t = 0;
  saleOf(g, cu, { i, x: g.L.seatX(i) });
}
// 売れたときの共通の処理（席のお客さん・行列からカップを持っていったお客さん）
function saleOf(g, cu, where) {
  const q = priceOf(g, cu.cup), rush = rushMul(g);
  if (rush > 1) { q.price = Math.round(q.price * rush); g.stats.rushSales = (g.stats.rushSales || 0) + 1; }
  g.combo = comboLive(g) ? g.combo + 1 : 0; g.lastSale = g.pt;
  g.cups++; g.dayCups++;
  const wasMet = g.earned >= g.quota;
  g.coins += q.price; g.earned += q.price; g.score += q.price * 10 + (q.tier === 2 ? 50 : 0);
  g.stats.sales++; g.stats.soldVol += cu.cup.vol;
  g.emit('sale', { ...where, price: q.price, tier: q.tier, rush, combo: g.combo, mix: cu.cup.mix.slice(), ice: cu.cup.ice });
  if (!wasMet && g.earned >= g.quota) { g.stats.metAt = g.time; g.emit('quota'); }
}

// ---- カップの自動受け渡し（CFG.stock.auto、要判断29）: 行列のお客さんが、欲しい味のカップを取りに来て持っていく ----
// g.stockReach[k] = { cu, t }: カップ k を取りに来ているお客さん（行列の中）と、来てからの秒。delay で持っていく
// 出来事: stockReach {k, on, qi}（来た／やめた）、stockTake {k, qi, t, x, y}（持っていった。続けて sale {from:'queue'}）
export function stepStockAuto(g, dt) {
  const A = CFG.stock.auto;
  if (!A || !A.on || !g.stocks.length) { g.stockReach = []; return; }
  const R = g.stockReach || (g.stockReach = []);
  for (let k = 0; k < g.stocks.length; k++) {
    const st = g.stocks[k]; let r = R[k];
    if (r && (!st || (A.keepSel && g.stockSel === k) || !g.queue.includes(r.cu))) { R[k] = r = null; g.emit('stockReach', { k, on: false }); }
    if (!st || (A.keepSel && g.stockSel === k)) continue;
    if (!r) {
      const n = A.scope === 'front' ? Math.min(1, g.queue.length) : g.queue.length;
      for (let qi = 0; qi < n; qi++) {
        const cu = g.queue[qi];
        if (cu.want.includes(st.t) && !R.some(x => x && x.cu === cu)) { R[k] = r = { cu, t: 0 }; g.emit('stockReach', { k, on: true, qi }); break; }
      }
      if (!r) continue;
    }
    r.t += dt;
    if (r.t >= A.delay) takeStock(g, k, r.cu);
  }
}
// 「そこまで」（時間切れ・あふれ閉店）: 取りに来ているお客さんは全員やめる
export function dropAllReach(g) { const R = g.stockReach; if (!R) return; for (let k = 0; k < R.length; k++) if (R[k]) { R[k] = null; g.emit('stockReach', { k, on: false }); } }
// 取りに来ていたお客さんが席に座ったら、取りに来るのはやめる（席のお客さんには手で渡す）。同じ刻みのうちに外す
function dropReach(g, cu) { const R = g.stockReach; if (!R) return; for (let k = 0; k < R.length; k++) if (R[k] && R[k].cu === cu) { R[k] = null; g.emit('stockReach', { k, on: false }); } }
function takeStock(g, k, cu) {
  const st = g.stocks[k], qi = g.queue.indexOf(cu), p = g.L.qSlot(qi, queueCap(g));
  g.queue.splice(qi, 1); g.stocks[k] = null; g.stockReach[k] = null; if (g.stockSel === k) g.stockSel = -1;
  cu.cup = { vol: st.vol, mix: st.mix.slice(), ice: st.ice, cur: null };
  g.stats.stockGives++; g.stats.stockAuto = (g.stats.stockAuto || 0) + 1;
  g.emit('stockTake', { k, qi, t: st.t, x: p.x, y: p.y });
  saleOf(g, cu, { i: -1, from: 'queue', qi, x: p.x, y: p.y });
}

function releaseCur(g, cu, i) {
  const j = cu.cup.cur; if (!j) return;
  cu.cup.cur = null;
  // 吸いきれなかった残りはタンクへ戻す。つかんだときの dead を外さないと次の stepTank で消えてしまう
  if (j.vol > 1e-3) { const n = g.L.nozzle(i); j.x = n.x; j.y = n.y - j.r - 2; j.vx = 0; j.vy = -80; j.suck = -1; j.dead = false; g.jelly.push(j); spillBack(g); }
}
// 客のコップから受けへ戻ったゼリーで受け口を超えたら、超えた分は上からこぼれる（もともと受けにあった分なので時間は減らない）
function spillBack(g) { if (CFG.tank.spill.on && g.state === 'play') spillOver(g, tankFlavorVol(g) - g.S.cap, true); }

// ---- ゼリーカップ（旧ジュースビン）: ゼリー受けからいちばん多い味を1杯分すくってストックし、合う客に渡す ----
// すくうのは底に近い塊から（詰まりをほどく使い方もできる）。氷ゼリーがあればコップの3割まで一緒に入れる
function takeFromTank(g, pred, amount) {
  const pool = g.jelly.filter(pred).sort((a, b) => b.y - a.y);
  let got = 0;
  for (const j of pool) {
    if (got >= amount - 1e-6) break;
    const a = Math.min(j.vol, amount - got); j.vol -= a; got += a;
    if (j.vol <= 1e-3) j.dead = true;
  }
  g.jelly = g.jelly.filter(j => !j.dead);
  return got;
}
export function fillStock(g, k) {
  if (k < 0 || k >= g.stocks.length || g.stocks[k]) return false;
  const P = CFG.cup, { v, ice } = tankVolBy(g);
  let top = 0; for (let t = 1; t < 5; t++) if (v[t] > v[top]) top = t;
  const iceTake = Math.min(ice, CFG.stock.ice * P.size), need = P.size - iceTake;
  if (v[top] < need - 1e-6) { g.emit('fail', {}); g.emit('stockShort', { k }); return false; }
  takeFromTank(g, j => !j.ice && j.t === top, need);
  const gotIce = iceTake > 0 ? takeFromTank(g, j => j.ice, iceTake) : 0;
  const mix = [0, 0, 0, 0, 0]; mix[top] = need;
  g.stocks[k] = { t: top, vol: need + gotIce, mix, ice: gotIce, cur: null };
  g.stats.stockFills++;
  g.emit('stockFill', { k, t: top, ice: gotIce });
  return true;
}
// 選んだカップを客 i に渡す。客のコップに途中まで入っていた分はゼリー受けに戻す
export function giveStock(g, k, i) {
  const st = g.stocks[k], cu = g.cust[i];
  if (!st || !cu || cu.st !== 'wait' || !cu.want.includes(st.t)) { g.emit('fail', {}); return false; }
  releaseCur(g, cu, i);
  const n = g.L.nozzle(i);
  for (let t = 0; t < 5; t++) if (cu.cup.mix[t] > 1e-3) returnJelly(g, t, false, cu.cup.mix[t], n.x, n.y);
  if (cu.cup.ice > 1e-3) returnJelly(g, 0, true, cu.cup.ice, n.x, n.y);
  spillBack(g);
  cu.cup = { vol: st.vol, mix: st.mix.slice(), ice: st.ice, cur: null };
  g.stocks[k] = null; g.stockSel = -1;
  g.stats.stockGives++;
  sell(g, i);
  return true;
}
function returnJelly(g, t, ice, vol, x, y) {
  const r = jellyR(g, vol);
  const b = bowl(g);
  g.jelly.push({ id: nextId++, t, ice, vol, r, x: clamp(x, b.x0b + r, b.x1b - r), y: y - r - 2, vx: g.rng.range(-30, 30), vy: -90, born: 0, wob: 0, wobV: 0, landed: true, dead: false });
}

// ---- 行列 ----
// 呼び込みベルの「行列ボーナス」（要判断24 追記、リスクを取った人が報われる形）: 行列が CFG.queue.bellRush.from の段階以上のあいだ、
// 売上 ×(1 + per × ベルの数)。段階は画面に出ている g.queueLv（注意=1）。出来事 sale の rush に倍率が入る（1 ならボーナスなし）
export const rushMul = g => { const R = CFG.queue.bellRush, n = g.own.bell || 0; return R && R.per > 0 && n > 0 && (g.queueLv || 0) >= R.from ? 1 + R.per * n : 1; };
export const queueCap = g => CFG.queue.cap + CFG.queue.capPerBench * (g.own.bench || 0) + CFG.queue.bellCap * (g.own.bell || 0);
// 警告の段階 0〜3（埋まった割合が CFG.queue.warn の何番目まで来たか）
// 行列の危険度の段階。上がるのはしきい値ちょうど、下がるのはしきい値より warnHyst 下まで減ってから（客が1人座るたびに段階が上下してサイレンが強に戻るのを防ぐ）
export function rawQueueLevel(g) { const f = g.queue.length / queueCap(g); let k = 0; for (const w of CFG.queue.warn) if (f >= w) k++; return k; }
export function queueLevel(g) {
  const W = CFG.queue.warn, f = g.queue.length / queueCap(g), raw = rawQueueLevel(g); let lv = g.queueLv || 0;
  if (raw >= lv) return raw;
  while (lv > raw && f < W[lv - 1] - CFG.queue.warnHyst) lv--;
  return lv;
}
// いまの来客間隔（平均、秒）。DAY ごとに短く、1日のうちでも閉店に向けて短く。ベル・おまつり・もう一度のおまけを掛ける
export function arriveGap(g) {
  const Q = CFG.queue;
  const base = Math.max(Q.gapMin, Q.gap0 * Math.pow(Q.dayMul, g.day - 1));
  const ramp = 1 + (Q.rampEnd - 1) * clamp(1 - g.time / CFG.dayLen, 0, 1);
  return base * ramp * g.S.cust * (g.fest ? Q.fest : 1) * (1 + g.ease * Q.retryGap);
}
function arrive(g) { // 1人来る。席が空いていて行列が空なら、そのまま座る
  const cu = newCust(g); g.stats.arrivals++;
  if (g.queue.length >= queueCap(g)) { g.emit('overflow', { n: g.queue.length }); g.overflowDay(); return; }
  g.queue.push(cu);
  g.emit('queueIn', { n: g.queue.length, cap: queueCap(g), t: cu.want[0] });
}
function seatFromQueue(g) { // 空いた席へ、行列の先頭から順に
  for (let i = 0; i < g.cust.length && g.queue.length; i++) {
    if (g.cust[i]) continue;
    const cu = g.queue.shift(); cu.st = 'in'; cu.t = 0; g.cust[i] = cu; dropReach(g, cu);
    g.emit('custIn', { i, x: g.L.seatX(i) });
  }
}
export function stepQueue(g, dt) {
  if (g.state !== 'play') return;
  seatFromQueue(g);
  if (g.started || g.day > 1) { // DAY1 は最初の1手まで来客も止める（時計と同じ）
    g.arriveT -= dt * (1 + g.neko.boost + g.aroma * CFG.aroma.boost); // まねきねこと、いい匂い（ギリギリ）で来客が速くなる（売れる回数も、あふれる危険もふえる）
    if (g.arriveT <= 0) { g.arriveT = arriveGap(g) * g.rng.range(CFG.queue.jitter[0], CFG.queue.jitter[1]); arrive(g); if (g.state !== 'play') return; }
  }
  seatFromQueue(g);
  stepQueueAlarm(g, dt);
  const n = g.queue.length; g.stats.queueSum += n * dt; if (n > g.stats.queueMax) g.stats.queueMax = n;
}

// 行列の危険度（HANDOFF「警告の受け持ち」）。サイレンを鳴らす時は game がここだけで決める。
// - queueLevel: 段階が変わった瞬間だけ（上がっても下がっても）。up=上がった
// - queueWarn: 段階が上がった瞬間だけ（前からのイベント。queueLevel の up と同じ時）
// - siren: 段階2以上の間。段階が上がった瞬間に1回目、sirenBurst 回までは strong、そのあとは間隔を sirenCalm 倍にのばして落ち着かせる
function stepQueueAlarm(g, dt) {
  const Q = CFG.queue, lv = queueLevel(g), prev = g.queueLv, n = g.queue.length, cap = queueCap(g);
  g.queueLvT += dt;
  if (lv !== prev) {
    const up = lv > prev;
    g.emit('queueLevel', { level: lv, prev, up, n, cap });
    if (up) { g.emit('queueWarn', { level: lv, n, cap }); g.sirenN = 0; g.sirenT = 0; } // 上がったら、すぐ強いサイレンから
    g.queueLv = lv; g.queueLvT = 0;
  }
  g.queueWarned = lv >= 2;
  const sg = Q.sirenGap[lv] || 0;
  if (sg <= 0) { g.sirenT = 0; return; }
  g.sirenT -= dt;
  if (g.sirenT <= 0) {
    const strong = g.sirenN < Q.sirenBurst;
    g.emit('siren', { level: lv, strong, k: g.sirenN });
    g.sirenN++;
    g.sirenT = sg * (g.sirenN < Q.sirenBurst ? 1 : Q.sirenCalm);
  }
}

// いい匂いの帯の入口（受け口に対する割合）。fromStep で日がたつほど下がる（既定 0 で いつも from）
export const aromaFrom = g => Math.max(CFG.aroma.fromMin, CFG.aroma.from - CFG.aroma.fromStep * (g.day - 1));

// ゼリー受けの満杯（パズルが止まる状態）。変わった瞬間だけ tankFull {on}。行列の危険とは別の知らせで、サイレンは使わない
export function stepTankFull(g, dt) {
  const v = tankFlavorVol(g), on = g.tankFull ? v >= g.S.cap - 1 : v >= g.S.cap - 0.5; // 0.5 の幅で出たり消えたりしない
  if (on !== g.tankFull) { g.tankFull = on; g.emit('tankFull', { on, vol: v, cap: g.S.cap }); }
  // いい匂い（ギリギリ）: 受け口の from 以上で入り、off 未満で外れる。強さ g.aroma（0〜1）はなめらかに上下
  const A = CFG.aroma, f = v / g.S.cap;
  if (!A.on) { g.aroma = 0; g.aromaOn = false; return; }
  const from = aromaFrom(g), inZone = g.aromaOn ? f >= from - (A.from - A.off) : f >= from;
  if (inZone !== g.aromaOn) { g.aromaOn = inZone; g.emit('aroma', { on: inZone, fill: f }); }
  g.aroma = clamp(g.aroma + (inZone ? A.rise : -A.fall) * dt, 0, 1);
  if (inZone) g.stats.aromaT += dt;
}

export function stepCustomers(g, dt) {
  const C = CFG.cust;
  stepQueue(g, dt); // 来客は play の間だけ。席の客は閉店の間も動く（前と同じ）
  for (let i = 0; i < g.cust.length; i++) {
    const cu = g.cust[i];
    if (!cu) continue;
    cu.t += dt; if (cu.boost > 0) cu.boost -= dt;
    if (cu.st === 'in') { if (cu.t > C.inT) { cu.st = 'wait'; cu.t = 0; } }
    else if (cu.st === 'wait') {
      cu.p -= dt;
      if (cu.p <= 0) {
        releaseCur(g, cu, i);
        cu.st = 'leave'; cu.t = 0; cu.sad = true;
        g.stats.left++; g.stats.lostVol += cu.cup.vol;
        if (C.partialPay > 0 && cu.cup.vol > 0) {
          const pay = Math.round(priceOf(g, cu.cup).price * C.partialPay * cu.cup.vol / CFG.cup.size);
          g.coins += pay; g.earned += pay;
        }
        g.emit('leave', { i, x: g.L.seatX(i) });
      }
    } else if (cu.st === 'serve') { if (cu.t > C.serveT) { cu.st = 'leave'; cu.t = 0; } }
    else if (cu.t > C.leaveT) g.cust[i] = null; // 席が空く → 行列の先頭が座る（stepQueue）
  }
}

// ---- タンクの物理と吸引 ----
// 半平面の壁: 点 (px,py) を通り内向きの法線 n。ゼリーの中心が r より近ければ押し戻し、壁に向かう速さを消す
function wall(j, px, py, n) {
  const s = (j.x - px) * n.x + (j.y - py) * n.y;
  if (s >= j.r) return;
  j.x += n.x * (j.r - s); j.y += n.y * (j.r - s);
  const vn = j.vx * n.x + j.vy * n.y;
  if (vn < 0) { j.vx -= 1.2 * vn * n.x; j.vy -= 1.2 * vn * n.y; j.vx *= 0.96; }
}

function tankPhys(g, dt) {
  const T = CFG.tank, P = CFG.cup, L = g.L, J = g.jelly, Bw = bowl(g);
  const damp = Math.exp(-T.damp * dt);
  for (const j of J) j.pulled = false;
  // 吸引力
  for (let i = 0; i < g.cust.length; i++) {
    const cu = g.cust[i]; if (!cu || cu.st !== 'wait' || cu.cup.vol >= P.size - 1e-4) continue;
    const n = L.nozzle(i), m = cupMul(g, cu);
    for (const j of J) {
      const dx = n.x - j.x, dy = n.y - j.y, d = Math.hypot(dx, dy) || 1;
      if (accepts(cu, j)) {
        if (d > m.range) continue;
        const a = m.pull * Math.sqrt(1 - d / m.range) * (j.ice ? P.iceMul : 1);
        j.vx += dx / d * a * dt; j.vy += dy / d * a * dt; j.pulled = true;
      } else if (d < j.r + P.catch + 10) { // 違う味は吸い込み口から少しどかす
        j.vx += (j.x >= n.x ? 1 : -1) * P.repel * dt; j.vy -= P.repel * 0.3 * dt;
      }
    }
  }
  for (const j of J) {
    j.born += dt;
    j.vy += T.gravity * dt; j.vx *= damp; j.vy *= damp;
    j.x += j.vx * dt; j.y += j.vy * dt;
    // 器の壁: ふちの上の見えない縦の壁（x0r..x1r）と、ボウルの斜めの壁（台形なので、半平面を順に当てればよい）
    if (j.x < Bw.x0r + j.r) { j.x = Bw.x0r + j.r; if (j.vx < 0) j.vx *= -0.2; }
    if (j.x > Bw.x1r - j.r) { j.x = Bw.x1r - j.r; if (j.vx > 0) j.vx *= -0.2; }
    if (Bw.wr > Bw.wb + 0.5) {
      wall(j, Bw.x0r, Bw.yR, Bw.nL); wall(j, Bw.x1r, Bw.yR, Bw.nR);
    }
    if (j.y > Bw.yB - j.r) {
      j.y = Bw.yB - j.r;
      if (j.vy > 0) { if (!j.landed && j.vy > 60) { j.wobV -= j.vy * 0.05; g.emit('jellyLand', { x: j.x, y: j.y, t: j.t, ice: j.ice, vol: j.vol }); } j.landed = true; j.vy *= -0.15; }
      j.vx *= 0.96;
    }
  }
  const n = J.length;
  for (let a = 0; a < n; a++) {
    const A = J[a];
    for (let b = a + 1; b < n; b++) {
      const B = J[b], dx = B.x - A.x, dy = B.y - A.y, m = A.r + B.r;
      if (dx > m || dx < -m || dy > m || dy < -m) continue;
      const d2 = dx * dx + dy * dy; if (d2 >= m * m || d2 < 1e-6) continue;
      const k = A.pulled !== B.pulled ? P.slip : 1; // 吸われているゼリーは、ほかのゼリーの間をぬるっとすり抜ける
      const d = Math.sqrt(d2), ux = dx / d, uy = dy / d, ov = (m - d) * 0.85 * k, ma = A.r * A.r, mb = B.r * B.r, ts = ma + mb;
      A.x -= ux * ov * mb / ts; A.y -= uy * ov * mb / ts; B.x += ux * ov * ma / ts; B.y += uy * ov * ma / ts;
      const vn = (B.vx - A.vx) * ux + (B.vy - A.vy) * uy;
      if (vn < 0) {
        const im = -1.1 * k * vn / (1 / ma + 1 / mb);
        A.vx -= im * ux / ma; A.vy -= im * uy / ma; B.vx += im * ux / mb; B.vy += im * uy / mb;
        if (!A.landed && uy > 0.5 && -vn > 60) { A.landed = true; A.wobV -= -vn * 0.04; }
        if (!B.landed && uy < -0.5 && -vn > 60) { B.landed = true; B.wobV -= -vn * 0.04; }
      }
    }
  }
}

export function stepTank(g, dt) {
  const P = CFG.cup, L = g.L;
  tankPhys(g, dt / 2); tankPhys(g, dt / 2);
  // ぷるぷる（見た目用のばね。描画側はこの値を使っても自前で計算してもよい）
  for (const j of g.jelly) { j.wobV += (-j.wob * 260 - j.wobV * 9) * dt; j.wob += j.wobV * dt; }
  // 吸い込み口に届いたゼリーをつかまえる
  for (let i = 0; i < g.cust.length; i++) {
    const cu = g.cust[i]; if (!cu || cu.st !== 'wait' || cu.cup.cur || cu.cup.vol >= P.size - 1e-4) continue;
    const n = L.nozzle(i); let best = null, bd = 1e9;
    for (const j of g.jelly) {
      if (j.dead || !accepts(cu, j)) continue;
      const d = Math.hypot(n.x - j.x, n.y - j.y);
      if (d < j.r + P.catch * (cu.boost > 0 ? 1.6 : 1) && d < bd) { bd = d; best = j; }
    }
    if (best) {
      best.dead = true; best.suck = i; cu.cup.cur = best;
      g.emit('suckStart', { i, x: n.x, y: n.y, t: best.t, ice: best.ice, vol: best.vol, jx: best.x, jy: best.y });
    }
  }
  g.jelly = g.jelly.filter(j => !j.dead);
  // 吸い込み（少しずつ）
  for (let i = 0; i < g.cust.length; i++) {
    const cu = g.cust[i]; if (!cu || cu.st !== 'wait') continue;
    const j = cu.cup.cur; if (!j) continue;
    const m = cupMul(g, cu), room = P.size - cu.cup.vol;
    let amt = Math.min(j.vol, m.rate * dt, room);
    if (j.ice) amt = Math.min(amt, Math.max(0, iceRoom(cu)));
    j.vol -= amt; cu.cup.vol += amt;
    if (j.ice) cu.cup.ice += amt; else cu.cup.mix[j.t] += amt;
    j.r = jellyR(g, Math.max(j.vol, 0.01));
    if (j.vol <= 1e-3) { cu.cup.cur = null; g.emit('suckEnd', { i, x: L.seatX(i), t: j.t, ice: j.ice }); }
    else if (amt <= 1e-6) releaseCur(g, cu, i); // 氷の上限に達した等
    if (cu.cup.vol >= P.size - 1e-4) { releaseCur(g, cu, i); sell(g, i); }
  }
  // 氷ゼリーがたまりすぎたら古いものから溶ける
  let ni = 0; for (const j of g.jelly) if (j.ice) ni++;
  if (ni > CFG.tank.iceMax) {
    const ices = g.jelly.filter(j => j.ice).sort((a, b) => b.born - a.born);
    for (let k = CFG.tank.iceMax; k < ices.length; k++) { ices[k].dead = true; g.stats.iceMelt += ices[k].vol; g.emit('melt', { x: ices[k].x, y: ices[k].y }); }
    g.jelly = g.jelly.filter(j => !j.dead);
  }
  // 氷ゼリーは受け口に数えないが、器の場所はとる。ふちより上に押し上げられて止まった氷は、外へこぼれる（時間は減らない。要判断28）
  if (CFG.tank.bowl.on) {
    const yR = bowl(g).yR;
    for (const j of g.jelly) if (j.ice && !j.dead && j.landed && j.y + j.r * 0.3 < yR && Math.abs(j.vy) < 40) {
      j.dead = true; g.stats.iceSpill = (g.stats.iceSpill || 0) + j.vol; spillFx(g, j, j.vol); g.emit('iceSpill', { x: j.x, y: j.y, vol: j.vol });
    }
    g.jelly = g.jelly.filter(j => !j.dead);
  }
  for (const j of g.jelly) j.r = jellyR(g, j.vol);
}

export const fruitName = t => FRUITS[t].name;
