// DAY1 は start() で始まり、beginDay を通らない。DAY1 のはじめの状態が、ほかの日（beginDay）と同じかを確かめる（ブラウザなし）
//   node tools/day1check.mjs
import { Game } from '../src/game/game.js';
// 違ってよいもの: frostT（霜は DAY2 から。DAY1 では使わない）、spillFree・stockReach（無い＝0・空として扱われる）
const OKDIFF = { frostT: '霜は DAY2 から（DAY1 では使わない）', spillFree: 'undefined は 0 と同じ扱い', stockReach: 'undefined は空と同じ扱い' };
let bad = 0;
for (const seed of [1, 5, 9]) {
  const a = new Game(seed); a.start(); const b = new Game(seed); b.beginDay();
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (['events', 'rng', 'L', 'grid', 'opts', 'tip', 'tipsSeen'].includes(k)) continue;
    const x = JSON.stringify(a[k]), y = JSON.stringify(b[k]); if (x === y) continue;
    if (OKDIFF[k]) { if (seed === 1) console.log(`ちがう（よい） ${k}: ${OKDIFF[k]}`); continue; }
    console.log(`NG ${k}: start ${String(x).slice(0, 60)} / beginDay ${String(y).slice(0, 60)}`); bad++;
  }
}
console.log(bad ? `NG ${bad} 件` : 'すべて OK');
