// bot.mjs --json の出力から、既定を変えずに仮決めの材料を出す（2026-12-23）
//   node tools/bot.mjs --seeds 32 --days 12 --json /tmp/b.json && node tools/runstats.mjs /tmp/b.json
// 1) 店ランク（CFG.ranks の累計杯数）に何日目で届くか（やり直しの日の杯数も累計に入る。g.cups と同じ）
// 2) 要判断28 のまれな場面の回数（1日あたり）: 工場に入りきらずそのままゼリー（crushOver）、受け口の上の氷がこぼれる（iceSpill）、
//    時間の減らないあふれ（spillFree: 持ち越し・戻り）
// 3) 要判断27 の材料: 行列があふれた日のうち、ノルマに届いていた割合
import fs from 'node:fs';
import { CFG } from '../src/game/config.js';
const data = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const R = CFG.ranks, pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '-';
const med = xs => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
console.log('## 店ランク: 届いた日（中央。カッコは届いた回の割合）');
console.log('| 腕前 | ' + R.slice(1).map(r => `${r[1]}（${r[0]}杯）`).join(' | ') + ' | 12日の累計杯数（中央） |');
console.log('|---|' + R.slice(1).map(() => '---|').join('') + '---|');
for (const [name, runs] of Object.entries(data)) {
  const at = R.slice(1).map(() => []), tot = [];
  for (const r of runs) {
    let c = 0; const hit = R.slice(1).map(() => null);
    for (const d of r.days) { c += d.cups; R.slice(1).forEach(([n], k) => { if (hit[k] === null && c >= n) hit[k] = d.day; }); }
    hit.forEach((h, k) => { if (h !== null) at[k].push(h); }); tot.push(c);
  }
  console.log(`| ${name} | ` + at.map(a => a.length ? `DAY${med(a)}（${pct(a.length, runs.length)}）` : '届かない').join(' | ') + ` | ${med(tot)} |`);
}
console.log('\n## 要判断28・27 の材料（挑戦した日ぜんぶ、1日あたり）');
console.log('| 腕前 | 入りきらずゼリー（個） | 受け口の上の氷がこぼれた（量） | 時間の減らないあふれ（量） | あふれて減った秒 | 行列あふれの日 | そのうちノルマ到達済み |');
console.log('|---|---|---|---|---|---|---|');
for (const [name, runs] of Object.entries(data)) {
  const ds = runs.flatMap(r => r.days), n = ds.length, avg = f => (ds.reduce((a, d) => a + (f(d) || 0), 0) / n);
  const ov = ds.filter(d => d.overflow);
  console.log(`| ${name} | ${avg(d => d.stats.crushOver).toFixed(2)} | ${avg(d => d.stats.iceSpill).toFixed(2)} | ${avg(d => d.stats.spillFree).toFixed(2)} | ${avg(d => d.stats.spillSec).toFixed(1)} | ${pct(ov.length, n)} | ${pct(ov.filter(d => d.earned >= d.quota).length, ov.length)} |`);
}
