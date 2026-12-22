// 工場: ベルト2本＋カッター＋ミキサーの刃。HPが尽きたフルーツはその味のゼリーになってゼリー受けへ落ちる。
// 凍ったフルーツは切ると氷になり、氷は刃に当たると氷ゼリーになって落ちる。
import { CFG } from './config.js';
import { clamp } from './rng.js';
import { spawnJelly, tankFlavorVol } from './tank.js';

export const hardness = g => 1 + CFG.factory.hard * (g.day - 1);

let nextId = 1;
export function mkBody(g, t, frozen, frac, x, y) {
  const F = CFG.factory, L = g.L;
  const r = Math.max(4.5, L.R * Math.sqrt(frac) * (frac < 1 ? 0.9 : 1));
  const hp = (frozen && frac === 1 ? F.hpFrozen : F.hpWhole * Math.pow(frac, 1.6)) * hardness(g);
  return {
    id: nextId++, t, frozen, frac, vol: frac, x, y, px: x, vx: g.rng.range(-12, 12), vy: 0, r,
    ang: g.rng.range(0, 6.28), va: g.rng.range(-2, 2), hp, mhp: hp, mask: 0, cd: 0, born: 0,
    ice: frozen && frac < 1, dead: false, hs: 0, hs0: 0, sq: 0,
  };
}

export function bodiesFull(g) { // 工場の中のフルーツが多すぎる
  let n = g.spawnQ.length;
  for (const b of g.bodies) if (!b.ice) n++;
  return n > CFG.factory.maxBodies + (g.S.cap - CFG.tank.cap) * 2;
}
// パズルが止まる「いっぱい」。受け口からあふれる形（CFG.tank.spill.on）では止まらない（置ける量は無限）。
// 工場に入りきらないフルーツは、入る瞬間にそのままつぶれてゼリーになって落ちる（stepFactory。2026-12-23 kawa「工場がいっぱいと出る不具合」）
export function factoryFull(g) { return CFG.tank.spill.on ? false : bodiesFull(g) || tankFlavorVol(g) >= g.S.cap - 0.5; }

function splitBody(g, b, n, born, nx, ny, kick) {
  const nf = b.frac / n, out = [];
  for (let k = 0; k < n; k++) {
    const o = k - (n - 1) / 2;
    const p = mkBody(g, b.t, b.frozen, nf, b.x + (nx ? nx * o * b.r * 0.9 : o * b.r * 0.9), b.y + (ny ? ny * o * b.r * 0.9 : 0));
    p.mask = b.mask; p.carry = b.carry; // carry: 前の日から持ち越したフルーツ（g.spillFree 用）
    p.vx = b.vx * 0.6 + (nx ? nx * o * 70 : o * 46);
    p.vy = -g.rng.range(70, 130) + (ny ? ny * o * 40 : 0);
    p.va = g.rng.range(-6, 6);
    p.hs = p.hs0 = b.frozen ? CFG.stop.ice : CFG.stop.cut;
    born.push(p); out.push(p);
  }
  g.emit('slice', { x: b.x, y: b.y, t: b.t, frozen: b.frozen, r: b.r, kick });
  return out;
}

// プレイヤーの手動カット（タップ／なぞり）。swipe は同じなぞりで二重に切らないための集合
export function playerCut(g, x1, y1, x2, y2, swipe) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy, tap = l2 < 1, born = [];
  let cuts = 0;
  for (const b of g.bodies) {
    if (b.dead || b.ice || (swipe && swipe.has(b.id))) continue;
    const t = l2 ? clamp(((b.x - x1) * dx + (b.y - y1) * dy) / l2, 0, 1) : 0;
    const d = Math.hypot(b.x - (x1 + dx * t), b.y - (y1 + dy * t));
    if (d > b.r + (tap ? 14 : 4)) continue;
    if (swipe) swipe.add(b.id);
    if (b.frac / 2 < CFG.factory.minFrac) continue;
    b.dead = true; cuts++;
    const ang = tap ? g.rng.range(-1.3, -0.3) : Math.atan2(dy, dx);
    const out = splitBody(g, b, 2, born, -Math.sin(ang), Math.cos(ang), 'player');
    for (const p of out) { p.ang = ang; if (swipe) swipe.add(p.id); }
    g.stop = Math.max(g.stop, CFG.stop.player * (b.frozen ? 1.5 : 1));
    if (tap) break;
  }
  if (cuts) { g.bodies = g.bodies.filter(b => !b.dead); for (const p of born) g.bodies.push(p); g.stats.playerCuts += cuts; }
  return cuts;
}

export function addSlot(g) {
  const F = CFG.factory;
  const toA = g.nA < F.maxSlotsA && (g.nB >= F.maxSlotsB || g.nA - F.slotsA <= g.nB - F.slotsB);
  if (toA) { g.slots.splice(g.nA, 0, null); g.nA++; } else { g.slots.push(null); g.nB++; }
  g.relayout();
}

function toJelly(g, b) {
  b.dead = true;
  spawnJelly(g, b.t, false, b.vol, b.x);
  g.stats.jellyMade[b.t] += b.vol;
  g.emit('jelly', { x: b.x, y: b.y, t: b.t, vol: b.vol, r: b.r });
}
function iceToJelly(g, b) {
  b.dead = true;
  spawnJelly(g, b.t, true, b.vol, b.x);
  g.stats.iceMade += b.vol;
  g.emit('iceJelly', { x: b.x, y: b.y, t: b.t, vol: b.vol });
}

function phys(g, dt, born) {
  const F = CFG.factory, L = g.L, W = L.W, grav = F.gravity, bv = F.beltSpeed * g.S.belt;
  for (const b of g.bodies) {
    b.px = b.x; b.cd -= dt; b.born += dt; if (b.sq > 0) b.sq = Math.max(0, b.sq - dt * 6);
    if (b.hs > 0) { b.hs -= dt; continue; } // ヒットストップ中は動かさない
    b.vy += grav * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.ang += b.va * dt;
    for (const R of L.rects) {
      const nx = clamp(b.x, R.x, R.x + R.w), ny = clamp(b.y, R.y, R.y + R.h), ddx = b.x - nx, ddy = b.y - ny, d2 = ddx * ddx + ddy * ddy;
      if (d2 >= b.r * b.r) continue;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2), ux = ddx / d, uy = ddy / d;
        b.x += ux * (b.r - d); b.y += uy * (b.r - d);
        const vn = b.vx * ux + b.vy * uy; if (vn < 0) { b.vx -= 1.15 * vn * ux; b.vy -= 1.15 * vn * uy; }
        if (uy < -0.7 && R.v) { const k = Math.min(1, 12 * dt); b.vx += (R.v * bv - b.vx) * k; b.va += ((b.frac < 1 ? 0 : b.vx / b.r) - b.va) * k; }
      } else { b.y = R.y - b.r; if (b.vy > 0) b.vy = 0; }
    }
    if (b.x < L.jarL + b.r) { b.x = L.jarL + b.r; if (b.vx < 0) b.vx *= -0.3; }
    if (b.x > W - 8 - b.r) { b.x = W - 8 - b.r; if (b.vx > 0) b.vx *= -0.3; }
    if (b.y > L.bot - b.r) {
      b.y = L.bot - b.r; if (b.vy > 0) b.vy *= -0.2; b.vx *= 0.98;
      if (b.x < L.jarR) b.vx += clamp(L.bx - b.x, -1, 1) * F.floorSlope * dt; // 瓶の底はすり鉢状: 刃の届かない隅に残らない
    }
    if (b.born > 0.6 && b.y < L.fy + b.r) { b.y = L.fy + b.r; if (b.vy < 0) b.vy *= -0.3; }
  }
  const B = g.bodies, n = B.length;
  for (let i = 0; i < n; i++) {
    const a = B[i];
    for (let j = i + 1; j < n; j++) {
      const b = B[j], dx = b.x - a.x, dy = b.y - a.y, m = a.r + b.r;
      if (dx > m || dx < -m || dy > m || dy < -m) continue;
      const d2 = dx * dx + dy * dy; if (d2 >= m * m || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), ux = dx / d, uy = dy / d, ov = m - d, ma = a.r * a.r, mb = b.r * b.r, ts = ma + mb;
      a.x -= ux * ov * mb / ts; a.y -= uy * ov * mb / ts; b.x += ux * ov * ma / ts; b.y += uy * ov * ma / ts;
      const vn = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
      if (vn < 0) { const im = -1.2 * vn / (1 / ma + 1 / mb); a.vx -= im * ux / ma; a.vy -= im * uy / ma; b.vx += im * ux / mb; b.vy += im * uy / mb; }
    }
  }
  // ミキサーの刃
  const arms = g.S.arms;
  for (const b of g.bodies) {
    if (b.dead || b.cd > 0 || b.x > L.jarR || b.y < L.by - L.bl - b.r - 4) continue;
    for (let k = 0; k < arms; k++) {
      const an = g.bladeAng + k * Math.PI / arms, cx = Math.cos(an), sn = Math.sin(an);
      const t = clamp((b.x - L.bx) * cx + (b.y - L.by) * sn, -L.bl, L.bl), qx = L.bx + cx * t, qy = L.by + sn * t;
      let dx = b.x - qx, dy = b.y - qy; const d = Math.hypot(dx, dy);
      if (d >= b.r + 3) continue;
      if (d > 0.01) { dx /= d; dy /= d; } else { dx = 0; dy = -1; }
      const sp = g.rng.range(230, 360);
      b.vx = dx * sp * 0.8 + g.rng.range(-70, 70); b.vy = -Math.abs(dy * sp) - g.rng.range(130, 250); b.va = g.rng.range(-13, 13); b.cd = F.bladeCd;
      b.hs = b.hs0 = CFG.stop.blade * Math.min(2, 0.7 + 0.3 * g.S.power); b.sq = 1; g.bladeHit = 0.08;
      if (b.ice) { g.emit('clink', { x: qx, y: qy, t: b.t }); iceToJelly(g, b); }
      else {
        b.hp -= g.S.power;
        g.emit('thump', { x: qx, y: qy, t: b.t, frozen: b.frozen, power: g.S.power });
        if (b.hp <= 0) {
          if (b.frozen) { // 凍ったまるごと → 氷2つ
            b.dead = true; b.y -= 4;
            const out = splitBody(g, b, 2, born, 1, 0, 'blade');
            for (const p of out) { p.vx = (p.x < b.x ? -1 : 1) * g.rng.range(60, 120); p.vy = -g.rng.range(120, 220); }
          } else toJelly(g, b);
        }
      }
      break;
    }
  }
  // カッター
  for (let i = 0; i < g.slots.length; i++) {
    const n2 = g.slots[i]; if (!n2) continue;
    const s = L.slots[i], bit = 1 << i;
    for (const b of g.bodies) {
      if (b.dead || (b.mask & bit) || b.y + b.r < s.y - 12 || b.y > s.y + 2) continue;
      if (s.b === 'A' ? !(b.px < s.x && b.x >= s.x) : !(b.px > s.x && b.x <= s.x)) continue;
      b.mask |= bit; if (b.frac / n2 < F.minFrac) continue;
      b.dead = true; g.slotAnim[i] = 1;
      splitBody(g, b, n2, born, 0, 0, 'cutter');
    }
  }
}

// 工場の中のフルーツ（氷以外）が上限を超えているか（入ろうとしているものは数えない）
function overFull(g) { let n = 0; for (const b of g.bodies) if (!b.ice) n++; return n >= CFG.factory.maxBodies + (g.S.cap - CFG.tank.cap) * 2; }
// 工場に入りきらないフルーツ: そのままつぶれて、ゼリー（凍っていれば氷ゼリー）になって瓶の底から落ちる。受け口を超えればあふれる
function crushOver(g, s) {
  const x = clamp(s.x, g.L.tx0 + 14, g.L.jarR - 14);
  if (s.frozen) { spawnJelly(g, s.t, true, 1, x); g.stats.iceMade += 1; g.emit('iceJelly', { x, y: g.L.bot, t: s.t, vol: 1, over: true }); }
  else { spawnJelly(g, s.t, false, 1, x); g.stats.jellyMade[s.t] += 1; g.emit('jelly', { x, y: g.L.bot, t: s.t, vol: 1, r: g.L.R, over: true }); }
  g.stats.crushOver = (g.stats.crushOver || 0) + 1;
}

export function stepFactory(g, dt) {
  const L = g.L;
  for (const s of g.spawnQ) {
    s.d -= dt;
    if (s.d <= 0) {
      s.done = true;
      if (CFG.tank.spill.on && overFull(g)) { crushOver(g, s); continue; }
      const b = mkBody(g, s.t, s.frozen, 1, clamp(s.x, L.A0 + L.R + 4, L.A1 - 8), L.fy - L.R); b.vy = 60; b.carry = s.carry; g.bodies.push(b);
    }
  }
  g.spawnQ = g.spawnQ.filter(s => !s.done);
  g.bladeAng += CFG.factory.bladeRpm * g.S.rpm * dt; g.beltPhase += CFG.factory.beltSpeed * g.S.belt * dt;
  if (g.bladeHit > 0) g.bladeHit -= dt;
  const born = [];
  phys(g, dt / 2, born); phys(g, dt / 2, born);
  g.bodies = g.bodies.filter(b => !b.dead); for (const b of born) g.bodies.push(b);
  const ices = g.bodies.filter(b => b.ice);
  if (ices.length > CFG.factory.iceMax) {
    ices.sort((a, b) => b.born - a.born);
    for (let i = CFG.factory.iceMax; i < ices.length; i++) { ices[i].dead = true; g.emit('melt', { x: ices[i].x, y: ices[i].y }); }
    g.bodies = g.bodies.filter(b => !b.dead);
  }
  for (let i = 0; i < g.slotAnim.length; i++) g.slotAnim[i] = Math.max(0, g.slotAnim[i] - dt * 4.5);
}
