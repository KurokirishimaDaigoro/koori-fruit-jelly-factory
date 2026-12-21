// ゲーム本体。状態・1日の流れ・ノルマ・パーツ。描画と音は持たず、g.events を外へ出す。
// 描画/音（src/render, src/audio）は毎フレーム g.drainEvents() で出来事を受け取って演出する。
// 固定刻み（STEP秒）で step() を呼ぶ前提。ボットは同じ step() を高速で回す。
import { CFG, PARTS } from './config.js';
import { makeRng } from './rng.js';
import { computeLayout } from './layout.js';
import * as PZ from './puzzle.js';
import * as FA from './factory.js';
import * as TK from './tank.js';

export const STEP = 1 / 60;

export function quotaFor(day, ease = 0) {
  const q = CFG.quota, d = day;
  return Math.max(CFG.quotaMin, Math.round((q.a + q.b * (d - 1) + q.c * (d - 1) * (d - 2)) * CFG.wave[d % 3] * (1 - ease)));
}

const newStats = () => ({ matches: 0, playerCuts: 0, boosts: 0, sales: 0, left: 0, soldVol: 0, lostVol: 0, jellyMade: [0, 0, 0, 0, 0], iceMade: 0, iceMelt: 0, fullT: 0 });

export class Game {
  constructor(seed = (Math.random() * 2 ** 31) | 0) {
    this.seed = seed;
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
      seats: C.seats, cust: new Array(C.seats).fill(null), custCd: C.firstCd.slice(0, C.seats),
      pending: null, afterPlace: null, choices: null, cleared: false,
      bladeAng: 0, beltPhase: 0, bladeHit: 0, stop: 0, lock: 0,
      frostT: CFG.frost[0], combo: 0, lastSale: -99, cups: 0, dayCups: 0, ease: 0, fest: false,
      started: false, idleT: 0, hint: null, hintT: 0, pickT: CFG.puzzle.pickGap, pickHalf: false, closeT: 0,
      stats: newStats(), history: [],
    });
    this.relayout();
    PZ.initGrid(this);
  }

  // ---------- 操作（入力とボットが呼ぶ） ----------
  canAct() { return this.state === 'play' && !this.pending; }
  tapCell(x, y) { return this.canAct() && PZ.tapCell(this, x, y); }
  cut(x1, y1, x2, y2, swipe) { return this.canAct() ? FA.playerCut(this, x1, y1, x2, y2, swipe) : 0; }
  tapCustomer(i) { return this.canAct() && TK.boostCust(this, i); }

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
      case 'bell': S.cust *= 0.75; break;
      case 'tank': S.cap += CFG.tank.capPerPart; break;
      case 'pump': S.pump++; break;
      case 'wide': PZ.growBoard(this); break;
      case 'rail': FA.addSlot(this); this.slotAnim = this.slots.map((_, i) => this.slotAnim[i] || 0); break;
      case 'seat': this.seats++; this.cust.push(null); this.custCd.push(0.8); this.relayout(); break;
      case 'hint': S.hint++; this.hintT = 0; break;
      case 'pick': S.pick++; this.pickT = Math.min(this.pickT, this.pickGap()); break;
      case 'syn': S.syn++; break;
    }
  }
  pickGap() { return CFG.puzzle.pickGap / (1 + 0.6 * (this.S.pick - 1)); }
  hintDelay() { const h = CFG.puzzle.hint; return h[Math.min(this.S.hint, h.length - 1)] * (this.hint && this.hint.frozen ? CFG.puzzle.hintFrozenMul : 1); }

  // ---------- 1日の流れ ----------
  endDay() {
    this.state = 'closing'; this.closeT = 0.9;
    this.cleared = this.earned >= this.quota;
    this.emit('dayEnd', { cleared: this.cleared });
  }
  showResult() {
    this.state = 'result';
    this.history.push({ day: this.day, quota: this.quota, earned: this.earned, cups: this.dayCups, cleared: this.cleared, ease: this.ease, coins: this.coins, stats: this.stats });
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
    if (this.fest) for (let i = 0; i < this.custCd.length; i++) this.custCd[i] = Math.min(this.custCd[i], 0.3 + i * 0.4);
  }
  retryDay() { // 救済: パーツとコインはそのまま、ノルマを少しおまけ
    this.ease = Math.min(CFG.retryMax, this.ease + CFG.retryCut);
    this.beginDay();
  }
  beginDay() {
    this.quota = quotaFor(this.day, this.ease); this.earned = 0; this.dayCups = 0; this.time = CFG.dayLen;
    this.combo = 0; this.lastSale = -99; this.frostT = PZ.frostGap(this); this.cleared = false; this.choices = null;
    this.stats = newStats();
    this.state = 'play';
    this.emit('dayStart', { day: this.day, fest: this.fest, retry: this.ease > 0 });
  }

  // ---------- 1刻み ----------
  step(dt = STEP) {
    this.t += dt;
    if (this.pending) return;
    if (this.state === 'closing') { this.closeT -= dt; if (this.closeT <= 0) this.showResult(); return; }
    if (this.state !== 'play') return;
    this.pt += dt;
    const pd = this.stop > 0 ? 0 : dt; if (this.stop > 0) this.stop -= dt; // 手で切った瞬間は工場を一瞬止める（時計は止めない）
    PZ.stepPuzzle(this, dt);
    if (pd > 0) { FA.stepFactory(this, pd); TK.stepTank(this, pd); }
    TK.stepCustomers(this, dt);
    if (this.lock > 0) this.lock -= dt;
    if (FA.factoryFull(this)) this.stats.fullT += dt;

    this.idleT += dt; this.hintT -= dt;
    if (this.hintT <= 0) { this.hint = PZ.bestGroup(this); this.hintT = 0.3; }
    if (this.S.pick > 0) {
      this.pickT -= dt;
      if (this.pickT <= 0) {
        this.pickT = this.pickGap();
        const bg = !FA.factoryFull(this) ? PZ.bestGroup(this) : null;
        if (bg && bg.frozen) { this.pickHalf = !this.pickHalf; if (!this.pickHalf) PZ.tapCell(this, bg.x, bg.y); }
        else if (bg) { this.pickHalf = false; PZ.tapCell(this, bg.x, bg.y); } else this.pickT = 0.5;
      }
    }
    if (this.day >= CFG.puzzle.frozenFrom) { this.frostT -= dt; if (this.frostT <= 0) { this.frostT = PZ.frostGap(this); PZ.frostCreep(this); } }

    const prev = this.time;
    if (this.started || this.day > 1) this.time -= dt; // DAY1は最初の1手まで時計を止める
    if (prev > 10 && this.time <= 10) this.emit('last10', { met: this.earned >= this.quota });
    if (this.time <= 10 && this.time > 0 && Math.ceil(prev) !== Math.ceil(this.time)) this.emit('tick', { s: Math.ceil(this.time), met: this.earned >= this.quota });
    if (this.time <= 0) { this.time = 0; this.endDay(); }
  }
}

export { PZ, FA, TK };
