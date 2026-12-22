#!/usr/bin/env node
// 調整案の比較計測（要判断10・14 の材料）。ゲーム本体の数値は変えず、tools/bot.mjs の --set で一時的に上書きして回す。
//   node tools/scenarios.mjs                         # 既定の案 × 5腕前 × 32シード × 12日 → 表を標準出力へ
//   node tools/scenarios.mjs --seeds 64 --only base,seat4 --out docs/balance/x.md
// 案を足すときは SCEN に1行。値は bot.mjs の --set と同じ書式（a.b=値、配列はカンマ区切り）。
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir, cpus } from 'node:os';
import { join } from 'node:path';

const SCEN = [
  { id: 'base', name: '今のまま', sets: [] },
  // 2026-12-22 行列の導入で来客は queue.* に移った（cust.gap / cust.firstCd はもうない）
  { id: 'seat4', name: '最初から4席', sets: ['cust.seats=4'] },
  { id: 'gap', name: '来客を1.3倍（間隔 5.2→4）', sets: ['queue.gap0=4'] },
  { id: 'qcap8', name: '行列 6→8マス', sets: ['queue.cap=8'] },
  { id: 'cap20', name: 'ゼリー受け 14→20', sets: ['tank.cap=20'] },
  { id: 'quota', name: 'ノルマの定数 70→110（序盤ほど重い）', sets: ['quota.a=110'] },
  { id: 'seat4q', name: '4席＋ノルマ 110', sets: ['cust.seats=4', 'quota.a=110'] },
  { id: 'cap20q', name: 'ゼリー受け 20＋ノルマ 110', sets: ['tank.cap=20', 'quota.a=110'] },
];
const PROFS = ['beginner', 'casual', 'normal', 'good', 'expert'];

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d);
const SEEDS = +opt('seeds', 32), DAYS = +opt('days', 12), JOBS = +opt('jobs', cpus().length), OUT = opt('out', null);
const only = opt('only', null), scen = only ? SCEN.filter(s => only.split(',').includes(s.id)) : SCEN;
const dir = mkdtempSync(join(tmpdir(), 'kfj-scen-'));

const jobs = [];
for (const s of scen) for (const p of PROFS) jobs.push({ s, p, file: join(dir, `${s.id}-${p}.json`) });
let next = 0, done = 0;
await new Promise(res => {
  const run = () => {
    if (next >= jobs.length) { if (done === jobs.length) res(); return; }
    const j = jobs[next++];
    const a = ['tools/bot.mjs', '--days', DAYS, '--seeds', SEEDS, '--retries', 2, '--profile', j.p, '--json', j.file];
    for (const x of j.s.sets) a.push('--set', x);
    const c = spawn(process.execPath, a.map(String), { stdio: 'ignore' });
    c.on('exit', code => { if (code) console.error('失敗', j.s.id, j.p, code); done++; process.stderr.write(`\r${done}/${jobs.length}`); run(); });
  };
  for (let i = 0; i < Math.min(JOBS, jobs.length); i++) run();
});
process.stderr.write('\n');

const med = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : NaN; };
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const pct = v => Math.round(v * 100) + '%';
function summarize(runs) {
  const surv = d => runs.filter(r => r.reached > d).length / runs.length;
  const first = d => runs.map(r => r.days.find(x => x.day === d)).filter(Boolean);
  const early = [1, 2, 3].flatMap(first);
  const mid = [4, 5, 6].flatMap(first);
  return {
    s3: surv(3), s6: surv(6), s9: surv(9), s12: surv(DAYS),
    reach: med(runs.map(r => r.reached)), retry: avg(runs.map(r => r.retries)),
    full13: avg(early.map(x => x.stats.fullT)), full46: avg(mid.map(x => x.stats.fullT)),
    ratio13: med(early.map(x => x.earned / x.quota)), ratio46: med(mid.map(x => x.earned / x.quota)),
    met13: med(early.filter(x => x.stats.metAt != null).map(x => 75 - x.stats.metAt)), // ノルマ達成までにかかった秒
    left13: avg(early.map(x => x.stats.left)),
    ovf: avg(runs.flatMap(r => r.days).map(x => (x.overflow ? 1 : 0))), // あふれた挑戦の割合（すべての日・やり直しを含む）
    ovf13: avg(early.map(x => (x.overflow ? 1 : 0))),
  };
}
const R = {};
for (const j of jobs) { const o = JSON.parse(readFileSync(j.file, 'utf8')); (R[j.s.id] ||= {})[j.p] = summarize(o[j.p]); }

const L = [];
L.push(`計測: 各案 × 5腕前 × ${SEEDS}シード × ${DAYS}日、やり直し2回まで（tools/scenarios.mjs）。ゲーム本体の数値は変えていない（bot の --set で一時的に上書き）。`);
L.push('');
L.push('| 案 | 上書き | DAY1〜3 のノルマ |');
L.push('|---|---|---|');
for (const s of scen) {
  const qa = s.sets.find(x => x.startsWith('quota.a=')); const a = qa ? +qa.split('=')[1] : 70;
  const q = [1, 2, 3].map(d => { const C = { a, b: 55, c: 4 }; const w = [1.2, 0.9, 1][d % 3]; return Math.max(10, Math.round((C.a + C.b * (d - 1) + C.c * (d - 1) * (d - 2)) * w)); });
  L.push(`| ${s.id}（${s.name}） | ${s.sets.length ? s.sets.map(x => '`' + x + '`').join(' ') : '—'} | ${q.join(' / ')} |`);
}
for (const [title, keys, fmt] of [
  [`生き残り（DAY3 / DAY6 / DAY9 / DAY${DAYS} をクリアした割合）と到達日の中央`, ['s3', 's6', 's9', 's12', 'reach'], (v, k) => (k === 'reach' ? String(v) : pct(v))],
  ['序盤 DAY1〜3: 満杯だった秒（75秒中・平均）／売上÷ノルマ（中央）／ノルマ達成までの秒（中央）', ['full13', 'ratio13', 'met13'], (v, k) => (k === 'full13' ? v.toFixed(1) + '秒' : k === 'ratio13' ? v.toFixed(2) + '倍' : isNaN(v) ? '—' : v.toFixed(0) + '秒')],
  ['中盤 DAY4〜6: 満杯の秒／売上÷ノルマ', ['full46', 'ratio46'], (v, k) => (k === 'full46' ? v.toFixed(1) + '秒' : v.toFixed(2) + '倍')],
  ['やり直しの平均回数／序盤に待ちきれず帰った客（1日平均）', ['retry', 'left13'], v => v.toFixed(2)],
  ['行列があふれた割合: DAY1〜3 の初回／すべての挑戦', ['ovf13', 'ovf'], v => pct(v)],
]) {
  L.push('', `### ${title}`, '', '| 案 | ' + PROFS.join(' | ') + ' |', '|---|' + PROFS.map(() => '---').join('|') + '|');
  for (const s of scen) L.push(`| ${s.id} | ` + PROFS.map(p => keys.map(k => fmt(R[s.id][p][k], k)).join(' / ')).join(' | ') + ' |');
}
const md = L.join('\n') + '\n';
if (OUT) writeFileSync(OUT, md);
console.log(md);
