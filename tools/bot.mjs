#!/usr/bin/env node
// バランス検証ボット。ブラウザなしで src/game を固定刻みで回し、日ごとの売上とノルマを集計する。
//   node tools/bot.mjs                       # 既定: 5種類の腕前 × 20シード × 12日
//   node tools/bot.mjs --profile core        # 以前からの3種類（casual/normal/good）だけ
//   node tools/bot.mjs --days 8 --seeds 50
//   node tools/bot.mjs --seeds 24 --seed0 24   # 25〜48番目のシード（同じ設定のゆれの幅を見る）
//   node tools/bot.mjs --profile normal --verbose
//   node tools/bot.mjs --set quota.a=60 --set cup.rate=2   # CFG を一時的に上書き
//   node tools/bot.mjs --p boost=0           # 腕前の設定を全プロファイルで上書き
//   node tools/bot.mjs --p neko=0.5          # 手が空いたときにまねきねこを0.5秒リズムでたたく
//   node tools/bot.mjs --give bell=2         # 開店前にパーツを持たせる（呼び込みベル2つ。cut2=2 などカッターも付く）
//   node tools/bot.mjs --p unstick=wise      # 満杯の詰み解除の使い方（use=今まで／skip=使わない／wise=人らしく）
//   node tools/bot.mjs --json out.json
//   node tools/bot.mjs --starve ...                         # 要判断5 の材料: 欲しい味が受けにあるのに飲めない時間（既定の表は変わらない）
//   node tools/bot.mjs --profile expert --trace 31676 --days 2   # 1シードだけ、5秒ごとのゼリー受けと客を表示（詰まりの調査用）
import { CFG, PARTS } from '../src/game/config.js';
import { Game, STEP, PZ, FA, TK } from '../src/game/game.js';

const args = process.argv.slice(2);
const opt = { days: 12, seeds: 20, profile: 'all', retries: 2, verbose: false, json: null, sets: [] };
for (let i = 0; i < args.length; i++) {
  const a = args[i], v = args[i + 1];
  if (a === '--days') { opt.days = +v; i++; }
  else if (a === '--seeds') { opt.seeds = +v; i++; }
  else if (a === '--seed0') { opt.seed0 = +v; i++; } // --seed0 24: シードを 25番目から数える（同じ設定の別のシードの組で、ゆれの幅を見る）。既定 0
  else if (a === '--profile') { opt.profile = v; i++; }
  else if (a === '--retries') { opt.retries = +v; i++; }
  else if (a === '--json') { opt.json = v; i++; }
  else if (a === '--set') { opt.sets.push(v); i++; }
  else if (a === '--trace') { opt.trace = +v; i++; }
  else if (a === '--starve') opt.starve = true;
  else if (a === '--p') { (opt.pset ||= []).push(v); i++; }
  else if (a === '--give') { (opt.give ||= []).push(v); i++; } // --give bell=2: 開店前にパーツを持たせる（カッターは取り付け位置に付ける）
  else if (a === '--verbose' || a === '-v') opt.verbose = true;
}
for (const s of opt.sets) { // a.b.c=値
  const [k, val] = s.split('='), path = k.split('.');
  let o = CFG; for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
  const last = path[path.length - 1];
  o[last] = val === 'true' ? true : val === 'false' ? false : val.includes(',') ? val.split(',').map(Number) : isNaN(+val) ? val : +val;
}

// 腕前。tap=パズルを1手打つ間隔(秒)、boost=客タップの間隔、cut=手動カットの間隔（0=しない）、miss=おすすめ以外を打つ確率
const PROFILES = {
// wait=ゼリー受けが半分以上たまっていて、足りない味が作れないときは手を止める（考えて打つ）
// churn=wait で待ちはじめてこの秒数たっても欲しい味の手が出ないとき、いちばん害の少ない手（bestGroup）で盤面を動かす（人がやること）。
//       0=待ち続ける（PR #3 までの挙動。--p churn=0 で再現）
// target=受け口からあふれる形で、欲しい味でなくても ためておく量（受け口の何割まで。既定1＝ギリギリまで。0.5 で前の形と同じ「半分まで」）
// fill=受け口からあふれる形での、ためる量の目安（ゼリー受け＋工場の中＋落ちる途中 が 受け口＋(fill−1)×はじめの受け口(14) まで。工場の中は客が吸うあいだに減るので、
//   1.5 でゼリー受けがほぼギリギリ＝いい匂いの帯。beginner は気にしない(9)、casual はおおざっぱ(2)。2026-12-23）
// beginner と expert は 2026-12-21 に追加（目標難易度＝要判断10 の材料。既存3種の結果は変わらない）
  beginner: { tap: 2.2, boost: 0, cut: 0, miss: 0.5, gacha: false, wait: false, pick: 'random', fill: 9 }, // 盤面を眺めながらゆっくり。ガチャを買わない、ごほうびは適当
  casual: { tap: 1.6, boost: 0, cut: 0, miss: 0.35, gacha: true, wait: false, fill: 2 },
  normal: { tap: 1.0, boost: 2.0, cut: 3.0, miss: 0.15, gacha: true, wait: true, churn: 2, fill: 1.5 },
  good: { tap: 0.7, boost: 0.8, cut: 1.0, miss: 0.0, gacha: true, wait: true, churn: 2, fill: 1.5 },
  expert: { tap: 0.5, boost: 0.6, cut: 0.7, miss: 0.0, gacha: true, wait: true, churn: 2, neko: 0.5, fill: 1.5 }, // 手が空いたらまねきねこも
};
// ごほうびの好み（左ほど優先）
const PREF = ['pump', 'cut3', 'cut4', 'power', 'seat', 'rpm', 'arms', 'cut2', 'sign', 'bell', 'belt', 'stock', 'tank', 'rail', 'bench', 'pick', 'glass', 'wide', 'syn', 'hint', 'hold'];

function placeCutter(g) {
  let best = -1, bv = 99;
  for (let i = 0; i < g.slots.length; i++) { const v = g.slots[i] || 0; if (v < bv) { bv = v; best = i; } }
  if (best >= 0 && bv < g.pending.cut) g.placePending(best); else g.sellPending();
}
function take(g, p, after) { g.takePart(p, after); if (g.pending) placeCutter(g); }

function randomGroup(g) {
  const c = [];
  for (let x = 0; x < g.cols; x++) for (let y = 0; y < g.rows; y++) { const p = g.grid[x][y]; if (p && !p.frozen && p.off >= -4 && PZ.findGroup(g, x, y).length >= 3) c.push([x, y]); }
  return c.length ? g.rng.pick(c) : null;
}

// unstick=skip: ゲームの詰み解除（CFG.tank.unstick）はそのままで、ボットだけ詰み解除の手を選ばない（ボットの打ち方か本体かの切り分け用。2026-12-23）
// unstick=wise: 人がやりそうな使い方。欲しい味の凍ったピースを解凍する手と、欲しい味の凍ったピースのタップはすぐ打つ。
//               それ以外の詰み解除の手（盤面を動かすだけ）は、churn 秒待っても欲しい味の手が出ないときだけ。欲しくない味の凍ったピースは送らない
function bestFor(g, P) {
  const mode = P.unstick || 'use';
  if (mode === 'use' || !FA.factoryFull(g)) return PZ.bestGroup(g);
  const on = CFG.tank.unstick; CFG.tank.unstick = false; const plain = PZ.bestGroup(g); CFG.tank.unstick = on;
  if (mode === 'skip' || plain) return plain;
  const b = PZ.bestGroup(g); if (!b) return null;
  const need = PZ.needBy(g), t = g.grid[b.x][b.y].t;
  if (b.frozen) return need[t] > 0.05 ? { ...b, why: 'useful' } : null;
  const thaw = b.g.some(([a, c]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const q = g.grid[a + dx]?.[c + dy]; return q && q.frozen && need[q.t] > 0.05; }));
  return { ...b, why: thaw || need[t] > 0.05 ? 'useful' : 'reshuffle' };
}

// 受け口からあふれる形（CFG.tank.spill.on）: ゼリー受け＋工場の中＋落ちてくる途中 ＋ この手の個数 が 受け口×fill を超える手は打たない。
// fill=1 はギリギリをねらう、0.7 は安全めにためる、9 はあふれを気にしない。凍ったピースのタップ（氷で工場へ）は数えない
// needOver=欲しい味の手なら、さらにこれだけ（フルーツの個数）あふれてもよい。既定3。0 は欲しい味でも あふれる手は打たない
const projected = g => PZ.projectedVol(g);
function overBrim(g, P, mv) {
  if (!CFG.tank.spill.on) return false;
  const p = g.grid[mv[0]][mv[1]]; if (!p || p.frozen) return false;
  // 欲しい味（待っている客が足りない味）なら、needOver だけ あふれてもよい（少し時間を払っても客を待たせない）
  const over = PZ.needBy(g)[p.t] > 0.05 ? (P.needOver ?? 3) : 0;
  return projected(g) + PZ.findGroup(g, mv[0], mv[1]).length > g.S.cap + ((P.fill ?? 1) - 1) * CFG.tank.cap + over + 1e-6; // 受け口＋(fill−1)×はじめの受け口（大型ゼリー受けで受け口が広がっても、のりしろは同じ）
}

// 欲しい味（待っている客に足りない味）の、いちばん大きいマッチ
function bestNeeded(g) {
  const need = PZ.needBy(g), seen = new Set(); let best = null, bs = 0;
  for (let x = 0; x < g.cols; x++) for (let y = 0; y < g.rows; y++) {
    const p = g.grid[x][y]; if (!p || p.frozen || p.off < -4 || seen.has(x + ',' + y)) continue;
    const grp = PZ.findGroup(g, x, y); for (const [a, c] of grp) seen.add(a + ',' + c);
    if (grp.length < 3 || need[p.t] <= 0.05) continue;
    const sc = Math.min(need[p.t], grp.length) + grp.length * 0.1; if (sc > bs) { bs = sc; best = { x, y, g: grp }; }
  }
  return best;
}

function playDay(g, P, brain) {
  const SV = opt.starve ? { avail: 0, starved: 0, blocked: 0, mid: 0, long: 0, streak: new Map() } : null;
  let tapT = 0.5, boostT = 1, cutT = 1, stockT = 2, nekoT = 0, idle = false, waitFrom = null;
  while (g.state === 'play' || g.state === 'closing') {
    if (g.state === 'play') {
      tapT -= STEP;
      if (tapT <= 0) {
        tapT = P.tap * brain.rng.range(0.7, 1.3);
        const full = FA.factoryFull(g);
        if (!full || (CFG.tank.makeNeeded && !FA.bodiesFull(g))) { // 満杯でも、欲しいのに無い味だけは作れる（PZ.canMake）
          let mv = null;
          if (!full && brain.rng.next() < P.miss) mv = randomGroup(g);
          if (!mv) {
            const b = bestFor(g, P);
            if (b) {
              const fill = TK.tankFlavorVol(g) / g.S.cap, t = g.grid[b.x][b.y].t;
              // 受け口からあふれる形では、target（受け口の何割）まで ためるのも役に立つ手（ギリギリ＝いい匂いをねらう）。前の形は半分まで
              const room = CFG.tank.spill.on ? projected(g) + b.g.length <= g.S.cap + ((P.target ?? 1) - 1) * CFG.tank.cap + 1e-6 : fill < 0.5;
              const useful = b.why === 'useful' || (b.why !== 'reshuffle' && (b.frozen || PZ.needBy(g)[t] > 0 || room));
              if (!useful && P.wait && CFG.tank.spill.on) { const nb = bestNeeded(g); if (nb) { mv = [nb.x, nb.y]; waitFrom = null; } } // ためる余地がないなら、欲しい味の手をさがす（前の形では満杯のとき本体がこれを選んでいた）
              if (mv) {}
              else if (!P.wait || useful) { mv = [b.x, b.y]; waitFrom = null; }
              else if (P.churn && (!full || b.why === 'reshuffle')) { // 待っている。長くなったら盤面を動かす（wise の詰み解除は満杯でも）
                if (waitFrom === null) waitFrom = g.time;
                else if (waitFrom - g.time >= P.churn) { mv = [b.x, b.y]; waitFrom = null; brain.churns++; }
              }
            } else waitFrom = null;
          }
          if (mv && overBrim(g, P, mv)) mv = null; // 受け口からあふれる形: あふれそうな手は打たない（fill で加減）
          if (mv) { g.tapCell(mv[0], mv[1]); waitFrom = null; }
          idle = !mv;
        } else idle = true;
      }
      if (idle) g.stats.idleT += STEP;
      // まねきねこ: 打つ手がない（いっぱい・作るものがない）あいだだけ、0.5秒の一定リズムでたたく（乱数は使わない）
      // nekoStop=k: 行列の危険度が段階k以上のあいだは、まねきねこをたたかない（人は行列が伸びたら客を呼ばない。0=いつでもたたく＝前と同じ）
      if (P.neko && idle && !(P.nekoStop && g.queueLevel() >= P.nekoStop)) { nekoT -= STEP; if (nekoT <= 0) { nekoT = P.neko; g.nekoTap(); } }
      if (P.boost) {
        boostT -= STEP;
        if (boostT <= 0) {
          boostT = P.boost * brain.rng.range(0.7, 1.3);
          let bi = -1, bs = -1; // 吸っている途中、または欲しい味がタンクにある客を優先
          for (let i = 0; i < g.cust.length; i++) {
            const cu = g.cust[i]; if (!cu || cu.st !== 'wait' || cu.boost > 0) continue;
            const s = (cu.cup.cur ? 2 : 0) + cu.cup.vol + (1 - cu.p / cu.mp);
            if (s > bs) { bs = s; bi = i; }
          }
          if (bi >= 0) g.tapCustomer(bi);
        }
      }
      if (P.cut) {
        cutT -= STEP;
        if (cutT <= 0) {
          cutT = P.cut * brain.rng.range(0.7, 1.3);
          let tb = null; for (const b of g.bodies) if (!b.ice && b.frac >= 0.5 && (!tb || b.frac > tb.frac)) tb = b;
          if (tb) g.cut(tb.x, tb.y, tb.x, tb.y, null);
        }
      }
      if (P.boost && g.stocks.length) { // ゼリーカップ: たまってきたらすくい、合う客がいれば渡す（客タップできる腕前だけ）
        stockT -= STEP;
        if (stockT <= 0) {
          stockT = P.cupq ? 0.5 : 1.5; // cupq の人は、カップをこまめに見る
          const k = g.stocks.findIndex(s => s);
          const i = k < 0 ? -1 : g.cust.findIndex(cu => cu && cu.st === 'wait' && cu.cup.vol < 1 && cu.want.includes(g.stocks[k].t));
          if (i >= 0) { g.tapStock(k); g.tapCustomer(i); }
          else {
            const e = g.stocks.findIndex(s => !s);
            // P.cupq（--p cupq=1、既定なし＝前と同じ）: 受けのいちばん多い味（カップにすくわれる味）を、行列の誰かが欲しがっていたら、すぐ満たす
            // （カップの自動受け渡し、要判断29 をねらって使う人のまね）。なければ前と同じく、受けが 55% をこえたら満たす
            let want = false;
            if (P.cupq && e >= 0) { const { v } = TK.tankVolBy(g); let top = 0; for (let t = 1; t < 5; t++) if (v[t] > v[top]) top = t; want = v[top] >= CFG.cup.size * (1 - CFG.stock.ice) && g.queue.some(c => c.want.includes(top)); }
            if (e >= 0 && (want || TK.tankFlavorVol(g) / g.S.cap > 0.55)) g.tapStock(e);
          }
        }
      }
      if (P.gacha && g.coins >= g.gachaCost + 10 && g.time > 5) { const p = g.buyGacha(); if (p) take(g, p); }
    }
    const sv0 = SV && g.state === 'play' ? g.cust.map(cu => cu && cu.st === 'wait' ? { cu, vol: cu.cup.vol } : null) : null;
    g.step(STEP);
    if (sv0) starveStep(g, SV, sv0);
    if (opt.trace && g.state === 'play' && Math.floor(g.time / 5) !== Math.floor((g.time + STEP) / 5)) trace(g);
  }
  return SV;
}
// --starve（要判断5 の材料。既定の出力は変えない）: 席で待つお客さんの欲しい味が受けに 0.3 以上あるのに、この刻みで1滴も飲めなかった時間。
// そのうち、吸い込み口のすぐそばに違う味がいる（口が別の味でふさがれている）時間。同じ人が2秒・5秒以上つづけて飲めなかった回数
function starveStep(g, SV, sv0) {
  const P = CFG.cup;
  sv0.forEach((s, i) => {
    if (!s) return; const cu = s.cu;
    if (g.cust[i] !== cu || cu.st !== 'wait' || cu.cup.vol >= P.size - 1e-4) { SV.streak.delete(cu); return; }
    let have = 0; for (const j of g.jelly) if (!j.ice && cu.want.includes(j.t)) have += j.vol;
    if (have < 0.3) { SV.streak.delete(cu); return; }
    SV.avail += STEP;
    if (cu.cup.cur || cu.cup.vol > s.vol + 1e-9) { SV.streak.delete(cu); return; }
    SV.starved += STEP;
    const n = g.L.nozzle(i); let block = false;
    for (const j of g.jelly) if (!j.ice && !cu.want.includes(j.t) && Math.hypot(n.x - j.x, n.y - j.y) < j.r + P.catch + 4) { block = true; break; }
    if (block) SV.blocked += STEP;
    const t = (SV.streak.get(cu) || 0) + STEP; SV.streak.set(cu, t); if (t - STEP < 2 && t >= 2) SV.mid++; if (t - STEP < 5 && t >= 5) SV.long++;
  });
}
const FN = ['苺', '橙', '瓜', '藍', '檸'];
function trace(g) {
  const { v } = TK.tankVolBy(g); let ice = 0; for (const j of g.jelly) if (j.ice) ice += j.vol;
  const tank = v.map((x, t) => x > 0.05 ? FN[t] + x.toFixed(1) : '').filter(Boolean).join(' ') + (ice > 0.05 ? ' 氷' + ice.toFixed(1) : '');
  const cust = g.cust.map(cu => !cu ? '・' : `${cu.want.map(t => FN[t]).join('')}${cu.st === 'wait' ? '' : cu.st}${cu.cup.vol.toFixed(1)}${cu.cup.cur ? '*' : ''}`).join(' ');
  const fac = [0, 0, 0, 0, 0]; for (const b of g.bodies) if (!b.ice) fac[b.t] += b.frac; for (const q of g.spawnQ) fac[q.t] += 1;
  console.log(`D${g.day} t${g.time.toFixed(0).padStart(3)} 売${String(g.earned).padStart(4)}/${g.quota} ${FA.factoryFull(g) ? '満' : '　'} 受[${tank}] 工[${fac.map((x, t) => x > 0.05 ? FN[t] + x.toFixed(1) : '').filter(Boolean).join(' ')}] 客[${cust}]`);
}

function runSeed(seed, P) {
  const g = new Game(seed), brain = { rng: g.rng, churns: 0 };
  for (const s of opt.give || []) { const [id, n] = s.split('='), p = PARTS.find(q => q.id === id); for (let k = 0; k < (+n || 1); k++) { if (p.cut) take(g, p); else g.applyPart(p); } } // カッターは取り付け位置に付ける（take → placeCutter）
  g.start();
  const days = [];
  let retries = 0;
  while (g.day <= opt.days) {
    const sv = playDay(g, P, brain);
    const h = g.history[g.history.length - 1];
    if (sv) { delete sv.streak; h.starve = sv; }
    days.push(h);
    if (g.cleared) {
      const ch = g.choices; let pi = 0, pr = 99;
      if (P.pick === 'random') pi = brain.rng.int(ch.length);
      else ch.forEach((p, i) => { const r = PREF.indexOf(p.id); const rr = r < 0 ? 50 : r; if (rr < pr) { pr = rr; pi = i; } });
      g.chooseReward(pi); if (g.pending) placeCutter(g);
    } else if (retries < opt.retries) { retries++; g.retryDay(); }
    else break;
  }
  return { seed, days, reached: g.day, retries, own: g.own, churns: brain.churns };
}

for (const s of opt.pset || []) { const [k, val] = s.split('='); for (const P of Object.values(PROFILES)) P[k] = val === 'true' ? true : val === 'false' ? false : isNaN(+val) ? val : +val; }
const profs = opt.profile === 'all' ? Object.keys(PROFILES) : opt.profile === 'core' ? ['casual', 'normal', 'good'] : opt.profile.split(',');
const summary = [];
const out = {};
for (const name of profs) {
  const P = PROFILES[name], runs = [];
  if (opt.trace) { runs.push(runSeed(opt.trace, P)); continue; }
  for (let s = 1; s <= opt.seeds; s++) runs.push(runSeed((s + (opt.seed0 || 0)) * 7919, P));
  out[name] = runs;
  // 日ごとの集計（その日の最初の挑戦）
  console.log(`\n=== ${name}  (tap ${P.tap}s, boost ${P.boost || '-'}s, cut ${P.cut || '-'}s, miss ${P.miss})  seeds=${opt.seeds} retries=${opt.retries}`);
  console.log('day quota | 到達 初回クリア率 | 売上 中央(p25-p75) 比 | 杯 帰客 満杯秒 | ゼリー 氷 | 来客 行列平均 最大 あふれ% あふれ時刻 | こぼれ秒 匂い秒 手待ち秒');
  for (let d = 1; d <= opt.days; d++) {
    const first = runs.map(r => r.days.find(x => x.day === d)).filter(Boolean);
    if (!first.length) break;
    const e = first.map(x => x.earned).sort((a, b) => a - b), q = first[0].quota;
    const med = e[e.length >> 1], p25 = e[Math.floor(e.length * 0.25)], p75 = e[Math.floor(e.length * 0.75)];
    const clr = first.filter(x => x.cleared).length / first.length;
    const avg = (f, a = first) => (a.reduce((s, x) => s + f(x), 0) / a.length);
    console.log(`${String(d).padStart(3)} ${String(q).padStart(5)} | ${String(first.length).padStart(4)} ${(clr * 100).toFixed(0).padStart(6)}% | ${String(med).padStart(5)} (${p25}-${p75}) ${(med / q).toFixed(2)} | ${avg(x => x.cups).toFixed(1).padStart(4)} ${avg(x => x.stats.left).toFixed(1).padStart(4)} ${avg(x => x.stats.fullT).toFixed(1).padStart(5)} | ${avg(x => x.stats.jellyMade.reduce((a, b) => a + b, 0)).toFixed(1).padStart(5)} ${avg(x => x.stats.iceMade).toFixed(1).padStart(4)} | ${avg(x => x.stats.arrivals).toFixed(1).padStart(4)} ${avg(x => x.stats.queueSum / Math.max(1, CFG.dayLen - x.timeLeft)).toFixed(2).padStart(6)} ${avg(x => x.stats.queueMax).toFixed(1).padStart(4)} ${(first.filter(x => x.overflow).length / first.length * 100).toFixed(0).padStart(5)}% ${(() => { const o = first.filter(x => x.overflow); return o.length ? (CFG.dayLen - avg(x => x.timeLeft, o)).toFixed(0).padStart(4) + '秒' : '   -'; })()} | ${avg(x => x.stats.spillSec || 0).toFixed(1).padStart(5)} ${avg(x => x.stats.aromaT || 0).toFixed(1).padStart(5)} ${avg(x => x.stats.idleT || 0).toFixed(1).padStart(5)}`);
  }
  const reach = runs.map(r => r.reached).sort((a, b) => a - b);
  console.log(`到達日 中央 ${reach[reach.length >> 1]}  最小 ${reach[0]}  最大 ${reach[reach.length - 1]}  (やり直し${opt.retries}回まで)`);
  // 生き残り: その日を最後までクリアできた割合（やり直し込み）。DAY N をクリア＝ reached > N
  const surv = []; for (let d = 1; d <= opt.days; d++) surv.push(runs.filter(r => r.reached > d).length / runs.length);
  const rUsed = runs.map(r => r.retries).sort((a, b) => a - b);
  const nDays = runs.reduce((a, r) => a + r.days.length, 0), churn = runs.reduce((a, r) => a + r.churns, 0) / nDays;
  const tries = runs.flatMap(r => r.days), ovf = tries.filter(x => x.overflow).length / tries.length, fails = tries.filter(x => !x.cleared), ovfShare = fails.length ? fails.filter(x => x.overflow).length / fails.length : 0;
  const ovfs = tries.filter(x => x.overflow), ovfMet = ovfs.length ? ovfs.filter(x => x.earned >= x.quota).length / ovfs.length : 0; // あふれた日のうち、ノルマはもう届いていた割合
  summary.push({ name, surv, churn, ovf, ovfShare, ovfMet, med: reach[reach.length >> 1], rMed: rUsed[rUsed.length >> 1], rAvg: rUsed.reduce((a, b) => a + b, 0) / runs.length });
  if (opt.verbose) for (const r of runs.slice(0, 3)) console.log('seed', r.seed, 'parts', JSON.stringify(r.own), r.days.map(d => `D${d.day}:${d.earned}/${d.quota}${d.cleared ? '' : '×'}`).join(' '));
}
if (summary.length) { // 腕前ごとの「何日目までクリアできたか」を1表に
  console.log(`\n=== 生き残り（DAY N をクリアした割合、やり直し${opt.retries}回まで） seeds=${opt.seeds}`);
  console.log('腕前      ' + Array.from({ length: opt.days }, (_, i) => String(i + 1).padStart(5)).join('') + ' | 到達中央 やり直し平均 盤面動かし/日 あふれ/挑戦 失敗のうちあふれ あふれのうちノルマ済');
  for (const r of summary) console.log(r.name.padEnd(10) + r.surv.map(v => (Math.round(v * 100) + '%').padStart(5)).join('') + ` | ${String(r.med).padStart(6)} ${r.rAvg.toFixed(2).padStart(8)} ${r.churn.toFixed(1).padStart(8)} ${(r.ovf * 100).toFixed(0).padStart(8)}% ${(r.ovfShare * 100).toFixed(0).padStart(10)}% ${(r.ovfMet * 100).toFixed(0).padStart(12)}%`);
}
if (opt.starve) { // 要判断5 の材料（1日あたり、挑戦した日ぜんぶ）
  console.log('\n=== 飲めない時間（要判断5、席のお客さんの延べ秒／1日）: 欲しい味が受けにある / そのうち1滴も飲めない / そのうち口のそばに違う味 / 2秒・5秒以上つづいた回数');
  for (const [name, runs] of Object.entries(out)) for (const D of [[1, 3], [4, 6], [7, 9], [10, 12]]) {
    const ds = runs.flatMap(r => r.days).filter(d => d.day >= D[0] && d.day <= D[1] && d.starve); if (!ds.length) continue;
    const a = k => ds.reduce((x, d) => x + d.starve[k], 0) / ds.length, av = a('avail'), st = a('starved');
    console.log(`${name.padEnd(9)} DAY${D[0]}-${D[1]}  ある ${av.toFixed(1)}  飲めない ${st.toFixed(1)}（${av ? Math.round(st / av * 100) : 0}%）  口に違う味 ${a('blocked').toFixed(1)}（${st ? Math.round(a('blocked') / st * 100) : 0}%）  2秒以上 ${a('mid').toFixed(2)} 回  5秒以上 ${a('long').toFixed(2)} 回`);
  }
}
if (opt.json) { const fs = await import('node:fs'); fs.writeFileSync(opt.json, JSON.stringify(out, null, 1)); }
