// ゲームの1刻みの重さを、ブラウザなしで測る（パーツ全部・DAY9、見本の手で1日）。最適化の前後で結果が同じかを「指紋」で見る
//   node tools/stepprof.mjs [シード,シード,...]           1刻みの平均と指紋
//   node --cpu-prof --cpu-prof-dir=DIR tools/stepprof.mjs   関数ごとの内訳（.cpuprofile）
// 指紋 = 売上/杯/最後のゼリーの数/残り時間/ゼリーの位置の和。最適化で1つでも変わったら、結果が変わっている
import { PARTS } from '../src/game/config.js';
import { Game, PZ } from '../src/game/game.js';
import { performance } from 'node:perf_hooks';
const seeds = (process.argv[2] || '3,7,11').split(',').map(Number); let tot = 0, n = 0; const fp = [];
for (const seed of seeds) {
  const g = new Game(seed); g.start();
  for (const p of PARTS) { const m = p.max || 3; for (let k = 0; k < m; k++) { if (p.cut) { const i = g.slots.findIndex(s => s == null); g.own[p.id] = (g.own[p.id] || 0) + 1; g.slots[i >= 0 ? i : k % g.slots.length] = p.cut; } else g.applyPart(p); } }
  g.day = 8; g.nextDay(); let tap = 0;
  while (g.state === 'play') {
    if ((tap -= 1 / 60) <= 0) { tap = 0.35; const h = PZ.bestGroup(g); if (h && !PZ.overAim(g, h.g)) g.tapCell(h.x, h.y); }
    const a = performance.now(); g.step(1 / 60); tot += performance.now() - a; n++;
  }
  fp.push([g.earned, g.stats.sales, g.jelly.length, +g.time.toFixed(3), g.jelly.reduce((s, j) => s + j.x + j.y, 0).toFixed(4)].join('/'));
}
console.log('1刻みの平均', (tot / n).toFixed(3), 'ms', n, '刻み');
console.log('指紋', fp.join(' '));
