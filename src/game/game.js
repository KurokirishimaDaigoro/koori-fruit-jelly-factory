// ゲーム本体。状態・1日の流れ・ノルマ・パーツ。描画と音は持たず、g.events を外へ出す。
// 描画/音（src/render, src/audio）は毎フレーム g.drainEvents() で出来事を受け取って演出する。
// 固定刻み（STEP秒）で step() を呼ぶ前提。ボットは同じ step() を高速で回す。
import { CFG, PARTS } from './config.js';
import { makeRng } from './rng.js';
import { computeLayout } from './layout.js';
import * as PZ from './puzzle.js';
import * as FA from './factory.js';
import * as TK from './tank.js';
import * as TU from './tutorial.js';

export const STEP = 1 / 60;

export function quotaFor(day, ease = 0) {
  const q = CFG.quota, d = day;
  return Math.max(CFG.quotaMin, Math.round((q.a + q.b * (d - 1) + q.c * (d - 1) * (d - 2) + (q.d || 0) * (d - 1) * (d - 2) * (d - 3) / 6) * CFG.wave[d % 3] * (1 - ease)));
}

const newStats = () => ({ nekoTaps: 0, holds: 0, stockFills: 0, stockGives: 0, matches: 0, playerCuts: 0, boosts: 0, sales: 0, left: 0, soldVol: 0, lostVol: 0, jellyMade: [0, 0, 0, 0, 0], iceMade: 0, iceMelt: 0, fullT: 0, spillVol: 0, spillSec: 0, aromaT: 0, idleT: 0, metAt: null, arrivals: 0, queueSum: 0, queueMax: 0 }); // queueSum: 行列の長さ×秒（平均を出す用） // metAt: ノルマを達成したときの残り秒（手応えの計測用）

export class Game {
  // opts.tutorial: 最初の3ステップの吹き出しを出す / opts.tips: ワンショットの吹き出しを出す（どちらもボットは既定で出さない）
  constructor(seed = (Math.random() * 2 ** 31) | 0, opts = {}) {
    this.seed = seed; this.opts = opts;
    this.rng = makeRng(seed);
    this.events = [];
    this.reset();
  }

  emit(type, data) { if (this.events.length < 400) this.events.push({ type, ...data }); }
  drainEvents() { const e = this.events; this.events = []; return e; }
  relayout() { this.L = computeLayout(this); }

  reset() {
    const F = CFG.factory, C = CFG.cust;
    Object.assign(this, {
      day: 1, coins: 0, score: 0, earned: 0, quota: quotaFor(1), time: CFG.dayLen, state: 'title', t: 0, pt: 0,
      cols: CFG.puzzle.cols, rows: CFG.puzzle.rows, grid: [],
      bodies: [], spawnQ: [], jelly: [],
      S: { belt: 1, power: 1, rpm: 1, arms: 1, price: 1, patience: 1, ice: CFG.price.ice, cust: 1, cap: CFG.tank.cap, pump: 0, hint: 0, pick: 0, syn: 0 },
      own: {},
      slots: F.startCutters.slice(), slotAnim: F.startCutters.map(() => 0), nA: F.slotsA, nB: F.slotsB,
      gachaCost: CFG.gacha.cost,
      seats: C.seats, cust: new Array(C.seats).fill(null), queue: [], arriveT: CFG.queue.first, queueWarned: false, queueLv: 0, queueLvT: 0, sirenT: 0, sirenN: 0, tankFull: false, aroma: 0, aromaOn: false, overflowed: false,
      pending: null, afterPlace: null, choices: null, cleared: false,
      hold: [], holdArm: -1, stocks: [], stockSel: -1,
      bladeAng: 0, beltPhase: 0, bladeHit: 0, stop: 0, lock: 0,
      frostT: CFG.frost[0], combo: 0, lastSale: -99, cups: 0, dayCups: 0, ease: 0, fest: false,
      started: false, idleT: 0, hint: null, hintT: 0, pickT: CFG.puzzle.pickGap, pickHalf: false, closeT: 0,
      neko: { combo: 0, last: -9, gap: 0, wave: 0, boost: 0 },
      tut: this.opts.tutorial ? 0 : 3, tips: !!this.opts.tips, tip: null, tipsSeen: {},
      stats: newStats(), history: [],
    });
    this.relayout();
    PZ.initGrid(this);
  }

  // ---------- 操作（入力とボットが呼ぶ） ----------
  canAct() { return this.state === 'play' && !this.pending; }
  tapCell(x, y) { if (!this.canAct()) return false; return this.holdArm >= 0 ? PZ.holdTap(this, x, y) : PZ.tapCell(this, x, y); }
  // ホールド枠をタップ: 構える／構えをやめる。次に盤面をタップすると抜き取り・入れかえ
  armHold(i) { if (!this.canAct() || i < 0 || i >= this.hold.length) return false; this.holdArm = this.holdArm === i ? -1 : i; this.stockSel = -1; this.emit('holdArm', { i }); return true; }
  // ゼリーカップをタップ: 空ならすくう、入っていれば選ぶ（次に客をタップで渡す）
  tapStock(k) {
    if (!this.canAct() || k < 0 || k >= this.stocks.length) return false;
    this.holdArm = -1;
    if (this.stocks[k]) { this.stockSel = this.stockSel === k ? -1 : k; this.emit('stockSel', { k }); return true; }
    return TK.fillStock(this, k);
  }
  rankIndex() { let r = 0; CFG.ranks.forEach(([n], i) => { if (this.cups >= n) r = i; }); return r; }
  rankName() { return CFG.ranks[this.rankIndex()][1]; }
  rankNext() { const nx = CFG.ranks[this.rankIndex() + 1]; return nx ? nx[0] - this.cups : 0; }
  cut(x1, y1, x2, y2, swipe) { return this.canAct() ? FA.playerCut(this, x1, y1, x2, y2, swipe) : 0; }
  // まねきねこ: 一定のリズムでタップしつづけると来客が速くなる（元ゲーム「改」と同じ）
  nekoTap() {
    if (!this.canAct()) return false;
    const N = CFG.neko, nk = this.neko, gap = this.t - nk.last;
    if (gap > N.gapMin && gap < N.gapMax) nk.combo = (nk.gap > 0 && Math.abs(gap - nk.gap) <= nk.gap * N.tol) ? nk.combo + 1 : 1;
    else nk.combo = 1;
    nk.gap = gap; nk.last = this.t; nk.wave = 1;
    const full = N.fullOn && this.tankFull; // 満杯中は効きやすい（案イ）
    if (nk.combo >= N.minCombo) nk.boost = Math.min(full ? N.fullMax : N.max, nk.boost + N.step * (full ? N.fullStep : 1));
    this.stats.nekoTaps++;
    this.emit('neko', { combo: nk.combo, boost: nk.boost, full });
    return true;
  }
  tapCustomer(i) { if (!this.canAct()) return false; return this.stockSel >= 0 ? TK.giveStock(this, this.stockSel, i) : TK.boostCust(this, i); }

  start() { this.state = 'play'; this.emit('dayStart', { day: this.day, fest: this.fest }); }

  buyGacha() {
    if (!this.canAct() || this.coins < this.gachaCost) { this.emit('fail', {}); return null; }
    this.coins -= this.gachaCost; this.gachaCost += CFG.gacha.step;
    const p = this.rollPart(); this.emit('gacha', { id: p.id });
    return p;
  }

  // パーツを受け取る。カッターは置き場所を選ぶまで pending（その間ゲームは止まる）
  takePart(p, after) {
    if (p.cut) { this.own[p.id] = (this.own[p.id] || 0) + 1; this.pending = p; this.afterPlace = after || null; }
    else { this.applyPart(p); if (after) after(); }
  }
  placePending(slot) {
    if (!this.pending || slot < 0 || slot >= this.slots.length) return false;
    this.slots[slot] = this.pending.cut; this.slotAnim[slot] = 1;
    this.emit('place', { x: this.L.slots[slot].x, y: this.L.slots[slot].y });
    this.endPlace(); return true;
  }
  sellPending() { if (!this.pending) return; this.coins += CFG.gacha.sell; this.emit('coin', {}); this.endPlace(); }
  endPlace() { this.pending = null; const a = this.afterPlace; this.afterPlace = null; if (a) a(); }

  chooseReward(i) {
    if (this.state !== 'result' || !this.cleared || !this.choices) return;
    const p = this.choices[i]; this.choices = null;
    this.takePart(p, () => this.nextDay());
  }

  // ---------- パーツ ----------
  catCount(cat) { let n = 0; for (const p of PARTS) if (p.cat === cat) n += this.own[p.id] || 0; return n; }
  synBoost(p) { return p.cat === 'etc' ? 1 : 1 + this.S.syn * 0.5 * Math.min(4, this.catCount(p.cat)); }
  rollPart(excl = []) {
    const pool = PARTS.filter(p => p.impl !== false && !excl.includes(p.id) && (!p.max || (this.own[p.id] || 0) < p.max));
    let r = this.rng.next() * pool.reduce((s, p) => s + p.w * this.synBoost(p), 0);
    for (const p of pool) { r -= p.w * this.synBoost(p); if (r <= 0) return p; }
    return pool[0];
  }
  applyPart(p) {
    this.own[p.id] = (this.own[p.id] || 0) + 1;
    const S = this.S;
    switch (p.id) {
      case 'belt': S.belt += 0.3; break;
      case 'power': S.power += 0.4; break;
      case 'rpm': S.rpm += 0.25; break;
      case 'arms': S.arms++; break;
      case 'sign': S.price += 0.15; break;
      case 'bench': S.patience += 0.25; break;
      case 'glass': S.ice += 0.15; break;
      case 'bell': S.cust *= CFG.queue.bellMul; break; // 行列のマスは TK.queueCap
      case 'tank': S.cap += CFG.tank.capPerPart; break;
      case 'pump': S.pump++; break;
      case 'wide': PZ.growBoard(this); break;
      case 'rail': FA.addSlot(this); this.slotAnim = this.slots.map((_, i) => this.slotAnim[i] || 0); break;
      case 'seat': this.seats++; this.cust.push(null); this.relayout(); break;
      case 'hint': S.hint++; this.hintT = 0; break;
      case 'pick': S.pick++; this.pickT = Math.min(this.pickT, this.pickGap()); break;
      case 'syn': S.syn++; break;
      case 'hold': this.hold.push(null); break;
      case 'stock': this.stocks.push(null); break;
    }
  }
  pickGap() { return CFG.puzzle.pickGap / (1 + 0.6 * (this.S.pick - 1)); }
  hintDelay() { if (this.tut === 0) return 0; const h = CFG.puzzle.hint; return h[Math.min(this.S.hint, h.length - 1)] * (this.hint && this.hint.frozen ? CFG.puzzle.hintFrozenMul : 1); }

  // ---------- 1日の流れ ----------
  queueCap() { return TK.queueCap(this); }
  queueLevel() { return TK.queueLevel(this); }
  overflowDay() { // 行列があふれた: その日はそこで閉店（未達と同じ扱い。もう一度できる）
    if (this.state !== 'play') return;
    this.overflowed = true; this.endDay();
  }
  endDay() {
    this.state = 'closing'; this.closeT = 0.9;
    this.tip = null; this.holdArm = -1; this.stockSel = -1; // 「そこまで」で吹き出しと選択中の枠を片づける（元ゲームと同じ）
    TK.dropAllReach(this); // カップを取りに来ているお客さんも、そこでやめる（閉店中・結果画面に止まった輪を残さない）
    this.cleared = (!this.overflowed || CFG.queue.ovfMet === 'clear') && this.earned >= this.quota; // ovfMet: ノルマ後のあふれ（要判断27）
    this.emit('dayEnd', { cleared: this.cleared, overflow: this.overflowed });
  }
  showResult() {
    this.state = 'result';
    this.history.push({ day: this.day, quota: this.quota, earned: this.earned, cups: this.dayCups, cleared: this.cleared, overflow: this.overflowed, timeLeft: this.time, ease: this.ease, coins: this.coins, stats: this.stats });
    if (this.cleared) {
      this.festBonus = this.fest ? CFG.festBonus[0] + CFG.festBonus[1] * this.day : 0;
      this.coins += this.festBonus;
      const ch = []; for (let i = 0; i < 3; i++) ch.push(this.rollPart(ch.map(p => p.id)));
      this.choices = ch;
    }
  }
  nextDay() {
    this.day++; this.ease = 0; this.fest = this.day % 3 === 0;
    this.beginDay();
    PZ.freezeRandom(this, Math.min(CFG.puzzle.nextDayFreeze, this.day));
  }
  dayNote() { // 2日目からの開店時のひとこと。強さは一直線の坂にしない：おまつり（山）のあとは、ゆったり（平地）（元ゲームと同じ文）
    if (this.day < 2 || this.ease > 0) return null;
    if (this.fest) return 'お客さんがどんどん来る！クリアでボーナス';
    if (this.day % 3 === 1) return '今日はゆったり営業（ノルマひかえめ）';
    return 'フルーツのかたさ ×' + FA.hardness(this).toFixed(2);
  }
  retryDay() { // 救済: パーツとコインはそのまま、ノルマを少しおまけ
    this.ease = Math.min(CFG.retryMax, this.ease + CFG.retryCut);
    this.beginDay();
  }
  beginDay() {
    this.quota = quotaFor(this.day, this.ease); this.earned = 0; this.dayCups = 0; this.time = CFG.dayLen;
    this.combo = 0; this.lastSale = -99; this.frostT = PZ.frostGap(this); this.cleared = false; this.choices = null;
    this.stats = newStats();
    // 前の日から持ち越したゼリー受け・工場の中・落ちる途中で、受け口を超える分は、あふれても時間を減らさない（CFG.tank.spill.carryFree）
    // 免除は「持ち越した分があふれる」ときだけ。いま工場にある・落ちる途中のものに carry の印を付け、毎刻み TK.carryExcess まで減らす
    // （持ち越した分が飲まれたりすくわれたりして減ったら、残りの免除もそこで消える。後で作ったゼリーのあふれには使わない）
    for (const b of this.bodies) b.carry = true; for (const q of this.spawnQ) q.carry = true;
    this.spillFree = CFG.tank.spill.on && CFG.tank.spill.carryFree ? TK.carryExcess(this) : 0;
    // 行列は毎日からっぽから（席のお客さんは前と同じく持ち越す。吸っている途中のゼリーを失わないため）
    this.queue = []; this.stockReach = []; this.arriveT = CFG.queue.first; this.queueWarned = false; this.queueLv = 0; this.queueLvT = 0; this.sirenT = 0; this.sirenN = 0; this.tankFull = false; this.aroma = 0; this.aromaOn = false; this.overflowed = false;
    this.state = 'play';
    this.emit('dayStart', { day: this.day, fest: this.fest, retry: this.ease > 0, note: this.dayNote() });
    TU.onDayStart(this);
  }

  // ---------- 1刻み ----------
  step(dt = STEP) {
    this.t += dt;
    if (this.pending) return;
    TU.stepTutorial(this, dt);
    if (this.state === 'closing') { this.closeT -= dt; if (this.closeT <= 0) this.showResult(); return; }
    if (this.state !== 'play') return;
    this.pt += dt;
    const pd = this.stop > 0 ? 0 : dt; if (this.stop > 0) this.stop -= dt; // 手で切った瞬間は工場を一瞬止める（時計は止めない）
    PZ.stepPuzzle(this, dt);
    if (this.spillFree > 0) this.spillFree = Math.min(this.spillFree, TK.carryExcess(this));
    if (pd > 0) { FA.stepFactory(this, pd); TK.stepTank(this, pd); if (this.state === 'play') TK.stepStockAuto(this, pd); }
    TK.stepSpillFx(this, dt);
    TK.stepCustomers(this, dt);
    if (this.state === 'play') TK.stepTankFull(this, dt);
    if (this.lock > 0) this.lock -= dt;
    if (FA.factoryFull(this)) this.stats.fullT += dt;

    { // まねきねこ: リズムが途切れると少しずつ戻る
      const N = CFG.neko, nk = this.neko; nk.wave = Math.max(0, nk.wave - dt * 3.2);
      if (this.t - nk.last > N.lapse) { nk.combo = 0; nk.boost = Math.max(0, nk.boost - dt * N.decay); }
      if (nk.boost > N.max && !(N.fullOn && this.tankFull)) nk.boost = Math.max(N.max, nk.boost - dt * N.fullDecay); // 満杯が終わったら、ふつうの上限まで戻る
    }
    this.idleT += dt; this.hintT -= dt;
    if (this.hintT <= 0) { this.hint = PZ.bestGroup(this); this.hintT = 0.3; }
    if (this.S.pick > 0) {
      this.pickT -= dt;
      if (this.pickT <= 0) {
        this.pickT = this.pickGap();
        let bg = this.holdArm < 0 ? PZ.bestGroup(this, true) : null; if (bg && PZ.overAim(this, bg.g)) bg = null; // 受け口からあふれる手は待つ
        // ホールド選択中は待つ（元ゲームと同じ）。満杯なら送れる味だけ返る（詰み解除の「盤面を動かすだけ」の手は自動では打たない）
        if (bg && bg.frozen) { this.pickHalf = !this.pickHalf; if (!this.pickHalf) PZ.tapCell(this, bg.x, bg.y); }
        else if (bg) { this.pickHalf = false; PZ.tapCell(this, bg.x, bg.y); } else this.pickT = 0.5;
      }
    }
    if (this.day >= CFG.puzzle.frozenFrom) { this.frostT -= dt; if (this.frostT <= 0) { this.frostT = PZ.frostGap(this); PZ.frostCreep(this); } }

    const prev = this.time;
    if (this.started || this.day > 1) this.time -= dt; // DAY1は最初の1手まで時計を止める
    if (prev > 10 && this.time <= 10) this.emit('last10', { met: this.earned >= this.quota });
    if (this.time <= 10 && this.time > 0 && Math.ceil(this.time) < 10 && Math.ceil(prev) !== Math.ceil(this.time)) this.emit('tick', { s: Math.ceil(this.time), met: this.earned >= this.quota });
    if (this.time <= 0 && this.state === 'play') { this.time = 0; this.endDay(); }
  }
}

export { PZ, FA, TK, TU };
