// パズル: 同じフルーツ3個以上の塊をタップ消し → 工場へ落とす。凍結・霜・まとめ消し。
import { CFG } from './config.js';
import { factoryFull, bodiesFull } from './factory.js';
import { tankFlavorVol } from './tank.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export const nTypes = g => (g.day >= CFG.puzzle.typesFrom ? 5 : CFG.puzzle.typesEarly);
export const cellX = (g, x) => g.L.gx + x * g.L.cell + g.L.cell / 2;
export const cellY = (g, y) => g.L.gy + y * g.L.cell + g.L.cell / 2;

export function newPiece(g, noFrozen) {
  const P = CFG.puzzle, fr = P.frozenRate;
  const fz = !noFrozen && g.day >= P.frozenFrom && g.rng.next() < Math.min(fr[2], fr[0] + fr[1] * (g.day - 1));
  return { t: g.rng.int(nTypes(g)), frozen: fz, off: 0, vy: 0, pop: 0, shake: 0 };
}

export function initGrid(g) {
  g.grid = [];
  for (let x = 0; x < g.cols; x++) { g.grid[x] = []; for (let y = 0; y < g.rows; y++) g.grid[x][y] = newPiece(g, true); }
  if (!hasMove(g)) shuffle(g);
}

const at = (g, x, y) => (g.grid[x] ? g.grid[x][y] : undefined);

export function findGroup(g, x, y) {
  const p = at(g, x, y); if (!p || p.frozen) return [];
  const seen = new Set([x + ',' + y]), out = [[x, y]], st = [[x, y]];
  while (st.length) {
    const [a, b] = st.pop();
    for (const [dx, dy] of DIRS) {
      const nx = a + dx, ny = b + dy, k = nx + ',' + ny;
      if (nx < 0 || ny < 0 || nx >= g.cols || ny >= g.rows || seen.has(k)) continue;
      const q = g.grid[nx][ny];
      if (q && !q.frozen && q.t === p.t) { seen.add(k); out.push([nx, ny]); st.push([nx, ny]); }
    }
  }
  return out;
}

export function hasMove(g) {
  for (let x = 0; x < g.cols; x++) for (let y = 0; y < g.rows; y++) {
    const p = g.grid[x][y]; if (!p) continue;
    if (p.frozen || findGroup(g, x, y).length >= 3) return true;
  }
  return false;
}

export function shuffle(g) {
  for (let i = 0; i < 60; i++) {
    for (let x = 0; x < g.cols; x++) for (let y = 0; y < g.rows; y++) {
      const p = g.grid[x][y]; if (p && !p.frozen) { p.t = g.rng.int(nTypes(g)); p.pop = 1; }
    }
    if (hasMove(g)) break;
  }
  g.emit('shuffle');
}

function collapse(g) {
  const { cell } = g.L;
  for (let x = 0; x < g.cols; x++) {
    const col = g.grid[x]; let w = g.rows - 1;
    for (let y = g.rows - 1; y >= 0; y--) {
      const p = col[y];
      if (p) { if (w !== y) { col[w] = p; col[y] = null; p.off -= (w - y) * cell; } w--; }
    }
    for (let y = w; y >= 0; y--) { const p = newPiece(g); p.off = -(w + 1) * cell - 8; col[y] = p; }
  }
  if (!hasMove(g)) shuffle(g);
}

function deliver(g, t, frozen, n, x) {
  for (let i = 0; i < n; i++) g.spawnQ.push({ t, frozen, x: x + (i - (n - 1) / 2) * g.L.R * 1.7 + g.rng.range(-4, 4), d: 0.15 + i * 0.13 });
}

export function tapCell(g, x, y) {
  const p = at(g, x, y); if (!p || p.off < -4) return false;
  if (factoryFull(g) && !(p.frozen ? fullStuck(g) : fullOk(g, findGroup(g, x, y), p.t))) { g.lock = 1.4; g.emit('full'); return false; }
  g.idleT = 0; g.hintT = 0.05; g.started = true;
  if (p.frozen) { // 凍ったピースを直接タップ: 凍ったまま工場へ
    g.grid[x][y] = null;
    g.emit('frozenDrop', { x: cellX(g, x), y: cellY(g, y), t: p.t });
    deliver(g, p.t, true, 1, cellX(g, x)); collapse(g); return true;
  }
  const grp = findGroup(g, x, y);
  if (grp.length < 3) { p.shake = 0.3; g.emit('fail', { x: cellX(g, x), y: cellY(g, y) }); return false; }
  let sx = 0; const thaw = new Set();
  for (const [a, b] of grp) {
    sx += cellX(g, a); g.grid[a][b] = null;
    for (const [dx, dy] of DIRS) { const q = at(g, a + dx, b + dy); if (q && q.frozen) thaw.add((a + dx) + ',' + (b + dy)); }
  }
  const cells = grp.map(([a, b]) => ({ x: cellX(g, a), y: cellY(g, b) }));
  for (const k of thaw) {
    const [a, b] = k.split(',').map(Number), q = g.grid[a][b];
    if (q) { q.frozen = false; q.pop = 1; g.emit('thaw', { x: cellX(g, a), y: cellY(g, b), t: q.t }); }
  }
  sx /= grp.length;
  const big = grp.length >= CFG.puzzle.bigMatch, n = Math.min(6, grp.length - 2) + (big ? 1 : 0);
  deliver(g, p.t, false, n, sx);
  let thawAll = 0;
  if (big) { // まとめ消し: 凍ったピースをぜんぶ解凍＋1こおまけ
    for (let a = 0; a < g.cols; a++) for (let b = 0; b < g.rows; b++) {
      const q = g.grid[a][b]; if (q && q.frozen) { q.frozen = false; q.pop = 1; thawAll++; }
    }
    g.frostT = frostGap(g);
  }
  g.emit('match', { t: p.t, n: grp.length, x: sx, y: cellY(g, y), cells, big, thawAll });
  g.stats.matches++;
  collapse(g);
  return true;
}

export const frostGap = g => Math.max(CFG.frost[2], CFG.frost[0] - CFG.frost[1] * (g.day - 2));

export function frostCreep(g) { // 霜: 放っておくと凍ったピースがとなりへ広がる
  const adj = [], any = []; let fz = 0;
  for (let x = 0; x < g.cols; x++) for (let y = 0; y < g.rows; y++) {
    const p = g.grid[x][y]; if (!p) continue;
    if (p.frozen) { fz++; continue; }
    if (p.off < -4) continue;
    any.push([x, y]);
    for (const [dx, dy] of DIRS) { const q = at(g, x + dx, y + dy); if (q && q.frozen) { adj.push([x, y]); break; } }
  }
  const pool = adj.length ? adj : any;
  if (!pool.length || fz >= g.cols * g.rows * CFG.frostMax) return;
  const [x, y] = g.rng.pick(pool), p = g.grid[x][y];
  p.frozen = true; p.pop = 0.7; g.hintT = 0;
  g.emit('frost', { x: cellX(g, x), y: cellY(g, y) });
}

export function freezeRandom(g, k) {
  for (let i = 0; i < 40 && k > 0; i++) {
    const p = g.grid[g.rng.int(g.cols)][g.rng.int(g.rows)];
    if (p && !p.frozen) { p.frozen = true; p.pop = 1; k--; }
  }
}

// 味ごとの「足りない量」= 待っている客の残り需要 −（ゼリー受け＋工場にある量）。ヒント・オートピッカー・ボットが使う
// その味をいま工場へ送れるか。満杯でも、客が欲しいのにゼリー受け・工場・落下中のどこにも足りない味だけは
// 足りない分だけ受け付ける（満杯→パズルが止まる→欲しい味が作れない、の詰みを防ぐ。CFG.tank.makeNeeded）
export function canMake(g, t, need) {
  if (!factoryFull(g)) return true;
  return CFG.tank.makeNeeded && !bodiesFull(g) && (need || needBy(g))[t] > 0.05;
}

// 満杯の詰み解除（CFG.tank.unstick）: このグループが、欲しい味の凍ったピースを解凍するか
function thawsNeeded(g, grp, need) {
  for (const [a, b] of grp) for (const [dx, dy] of DIRS) { const q = at(g, a + dx, b + dy); if (q && q.frozen && need[q.t] > 0.05) return true; }
  return false;
}
// 満杯のとき、送れる（canMake の味の）3つ以上のグループが盤面に1つでもあるか
function anyMakeable(g, need) {
  const seen = new Set();
  for (let x = 0; x < g.cols; x++) for (let y = 0; y < g.rows; y++) {
    const p = g.grid[x][y]; if (!p || p.frozen || p.off < -4 || seen.has(x + ',' + y)) continue;
    const grp = findGroup(g, x, y); for (const [a, b] of grp) seen.add(a + ',' + b);
    if (grp.length >= 3 && (canMake(g, p.t, need) || thawsNeeded(g, grp, need))) return true;
  }
  return false;
}
// 満杯で、送れるマッチが1つもない（詰み）。このときは凍ったピースの直接タップ（氷は「いっぱい」に数えない）も許す
const unstickRoom = g => CFG.tank.unstick && !bodiesFull(g) && tankFlavorVol(g) < g.S.cap + CFG.tank.unstickOver;
// 詰み＝客が欲しいのに足りない味があり（落ちている途中のフルーツで足りるなら詰みではない）、それを送れるマッチも盤面にない
const isStuck = (g, need) => need.some(n => n > 0.05) && !anyMakeable(g, need);
export function fullStuck(g, need) { return factoryFull(g) && unstickRoom(g) && isStuck(g, need || needBy(g)); }
// 満杯のときに、このグループを消してよいか
export function fullOk(g, grp, t, need) {
  if (!factoryFull(g)) return true;
  need ||= needBy(g);
  if (canMake(g, t, need)) return true;
  if (!unstickRoom(g)) return false;
  return thawsNeeded(g, grp, need) || isStuck(g, need);
}

export function needBy(g) {
  const need = [0, 0, 0, 0, 0];
  for (const cu of g.cust) if (cu && (cu.st === 'wait' || cu.st === 'in')) {
    const rest = CFG.cup.size - cu.cup.vol;
    for (const t of cu.want) need[t] += rest / cu.want.length;
  }
  for (const j of g.jelly) if (!j.ice) need[j.t] -= j.vol;
  for (const b of g.bodies) if (!b.ice && !b.frozen) need[b.t] -= b.vol;
  for (const s of g.spawnQ) if (!s.frozen) need[s.t] -= 1;
  return need;
}

// 受け口からあふれる形（CFG.tank.spill）: この先ゼリー受けに入る量（ゼリー受け＋工場の中＋落ちる途中。凍ったものは数えない）
export function projectedVol(g) { let v = tankFlavorVol(g); for (const b of g.bodies) if (!b.ice && !b.frozen) v += b.vol; for (const q of g.spawnQ) if (!q.frozen) v += 1; return v; }
// この手（grp）を打つと、受け口＋plus（欲しい味なら さらに + aimNeed）を超えるか。自動ピックと確認スクリプト用。凍ったピース・前の形では false
export function overAim(g, grp, plus = CFG.tank.spill.aimPlus) {
  if (!CFG.tank.spill.on || !grp || !grp.length) return false;
  const p = at(g, grp[0][0], grp[0][1]); if (!p || p.frozen) return false;
  return projectedVol(g) + grp.length > g.S.cap + plus + (needBy(g)[p.t] > 0.05 ? CFG.tank.spill.aimNeed : 0) + 1e-6;
}

// おすすめのマッチ。足りない味を優先し、余っている味は避ける。満杯のときは、いま送れる味だけ（canMake）
// noShuffle: 詰み解除のうち「盤面を動かすだけ」の手（欲しくない味を送る）と、欲しくない味の凍ったピースは返さない（自動ピック用）
export function bestGroup(g, noShuffle) {
  const need = needBy(g), want = need.map(n => (n > 0 ? Math.min(n, 3) * 2 : -Math.max(0, -n - 2) * 0.6));
  const full = factoryFull(g), ok = need.map((_, t) => !full || canMake(g, t, need)), stuck = full && !noShuffle && unstickRoom(g) && isStuck(g, need);
  const seen = new Set(); let best = null, bs = -1e9;
  for (let x = 0; x < g.cols; x++) for (let y = 0; y < g.rows; y++) {
    const p = g.grid[x][y]; if (!p || p.frozen || p.off < -4 || seen.has(x + ',' + y)) continue;
    const grp = findGroup(g, x, y); for (const [a, b] of grp) seen.add(a + ',' + b);
    if (grp.length < 3) continue;
    if (!ok[p.t] && !stuck && !(full && unstickRoom(g) && thawsNeeded(g, grp, need))) continue;
    const th = new Set();
    for (const [a, b] of grp) for (const [dx, dy] of DIRS) { const q = at(g, a + dx, b + dy); if (q && q.frozen) th.add((a + dx) + ',' + (b + dy)); }
    const s = grp.length * 0.6 + want[p.t] + th.size * 1.2;
    if (s > bs) { bs = s; best = { x, y, g: grp }; }
  }
  if (best || (full && !stuck)) return best;
  let fb = null, fs = -1e9; // 通常のマッチがないときは凍ったピース
  for (let x = 0; x < g.cols; x++) for (let y = 0; y < g.rows; y++) {
    const p = g.grid[x][y]; if (!p || !p.frozen || p.off < -4) continue;
    const s = want[p.t] * 2 + y * 0.1; if (s > fs) { fs = s; fb = { x, y, g: [[x, y]], frozen: true }; }
  }
  return fb;
}

// ホールド枠: 構えた枠が空なら盤面のピースを抜き取ってしまう。入っていれば盤面のピースと入れかえる
export function holdTap(g, x, y) {
  const p = at(g, x, y), i = g.holdArm; if (!p || p.off < -4 || i < 0) return false;
  const h = g.hold[i]; g.holdArm = -1; g.idleT = 0; g.started = true;
  if (!h) { g.hold[i] = { t: p.t, frozen: p.frozen }; g.grid[x][y] = null; g.emit('holdTake', { x: cellX(g, x), y: cellY(g, y), t: p.t, frozen: p.frozen }); collapse(g); }
  else { g.hold[i] = { t: p.t, frozen: p.frozen }; p.t = h.t; p.frozen = h.frozen; p.pop = 1; g.emit('holdSwap', { x: cellX(g, x), y: cellY(g, y), t: p.t }); if (!hasMove(g)) shuffle(g); }
  g.hintT = 0; g.stats.holds++;
  return true;
}

export function growBoard(g) {
  if (g.cols < CFG.puzzle.maxCols) { g.cols++; const col = []; for (let y = 0; y < g.rows; y++) col.push(newPiece(g, true)); g.grid.push(col); }
  else { g.rows++; for (let x = 0; x < g.cols; x++) g.grid[x].unshift(newPiece(g, true)); }
  g.relayout();
  for (const col of g.grid) for (const p of col) if (p) p.pop = 1;
}

export function stepPuzzle(g, dt) {
  for (let x = 0; x < g.cols; x++) for (let y = 0; y < g.rows; y++) {
    const p = g.grid[x][y]; if (!p) continue;
    if (p.off < 0) { p.vy += 2600 * dt; p.off += p.vy * dt; if (p.off >= 0) { p.off = 0; p.vy = 0; } }
    if (p.pop > 0) p.pop = Math.max(0, p.pop - dt * 4);
    if (p.shake > 0) p.shake = Math.max(0, p.shake - dt);
  }
}
