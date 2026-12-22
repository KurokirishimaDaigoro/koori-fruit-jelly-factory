// チュートリアルの吹き出し。本編の中で、必要な場面にだけひとこと出す（元ゲーム「改」と同じ方針）。
// g.tut: 0=最初のマッチ待ち 1=カット/ゼリー化の説明 2=客と吸引の説明 3=おわり（main.js が保存して次回から出さない）
// g.tip: { s: 文, y: 論理座標の高さ, t: 残り秒 } 。描画は src/render がこれを読むだけ。
// ワンショットの吹き出し（2日目の凍結、新しいフルーツ、はじめての満杯）は g.tips が true のときだけ。ボットは出さない。
import { CFG, FRUITS } from './config.js';
import { factoryFull } from './factory.js';
import { tankFlavorVol } from './tank.js';

export const TIPS = {
  match: '光っている同じフルーツをタップ！',
  cut: 'カッターや刃でつぶすと 味ごとのゼリーに\nタップ・なぞりでも切れる',
  cust: 'お客さんは Tシャツの味のゼリーだけ吸うよ\nタップすると吸引ブースト！',
  frozen: '凍ったピースは となりでマッチすると解凍\nタップすると氷のまま工場へ。霜は広がる！',
  full: 'ゼリー受けがいっぱい！ お客さんの欲しい味を作ろう\nまねきねこを リズムよくタップすると お客さんが来る',
  aroma: 'いい匂い！ ボウルのふちギリギリまでためると\nお客さんが来やすくなる',
  spill: 'ふちからあふれた！ 残り時間がへった\nギリギリで止めよう',
  stockAuto: '行列のお客さんが 欲しい味のカップを持っていった！\nとっておきたいカップは タップして選んでおこう',
  spillBack: k => `今日から あふれると 時間のへり方が もとどおり（${k}倍）\nふちのギリギリで止めよう`,
  spillEarly: n => `ふちからあふれた！ 残り時間がへった\nはじめの${n}日は へり方が少なめ。ギリギリで止めよう`,
  queue: '行列があふれそう！ あふれると閉店\nお客さんをタップして 早く売ろう',
  newFruit: t => `新しいフルーツ「${FRUITS[t].name}」が登場！`,
};

const show = (g, s, y, t) => { g.tip = { s, y, t }; };
const once = (g, key, s, y, t) => { if (!g.tipsSeen[key]) { g.tipsSeen[key] = true; show(g, s, y, t); g.emit('tip', { key }); } };

export function onDayStart(g) {
  if (!g.tips) return;
  const L = g.L;
  if (g.day === CFG.puzzle.frozenFrom) once(g, 'frozen', TIPS.frozen, L.fy + 24, 7);
  if (g.day === CFG.puzzle.typesFrom) once(g, 'newFruit', TIPS.newFruit(CFG.puzzle.typesEarly), L.fy + 24, 4);
  // 要判断25: 序盤（early.days まで）はあふれの罰が軽い。軽さが終わる日の開店で一度だけ知らせる（その日にほかの吹き出しが出ていなければ）
  const E = CFG.tank.spill.early;
  if (CFG.tank.spill.on && E.days > 0 && E.mul < 1 && g.day === E.days + 1 && !g.tip) once(g, 'spillBack', TIPS.spillBack(Math.round(1 / E.mul)), L.fBot - 26, 5);
}

export function stepTutorial(g, dt) {
  if (g.tip) { g.tip.t -= dt; if (g.tip.t <= 0) g.tip = null; }
  if (g.state !== 'play') return;
  const L = g.L;
  if (g.tut < 3) {
    if (g.tut === 0) {
      if (g.stats.matches > 0) g.tut = 1;
      else show(g, TIPS.match, L.fy + 20, 0.3);
    }
    if (g.tut === 1) {
      if (tankFlavorVol(g) >= 1 || g.stats.playerCuts > 0) g.tut = 2;
      else if (g.bodies.some(b => !b.ice && b.frac === 1 && b.y > L.fy + 10)) show(g, TIPS.cut, L.fy + L.fH * 0.36, 0.3);
    }
    if (g.tut === 2) {
      if (g.cups > 0) { g.tut = 3; g.emit('tutDone'); }
      else if (tankFlavorVol(g) > 0 && g.cust.some(cu => cu && cu.st === 'wait')) show(g, TIPS.cust, L.fBot - 26, 0.3);
    }
  } else if (g.tips) {
    if (g.queueWarned) once(g, 'queue', TIPS.queue, L.fy + L.fH * 0.3, 4); // 行列の受け皿（工場の右下）をかくさない高さ
    else if (factoryFull(g)) once(g, 'full', TIPS.full, L.fBot - 26, 4); // 前の形（CFG.tank.spill.on=false）のときだけ。あふれる形では factoryFull は false
    else if (g.stats.spillSec > 0) once(g, 'spill', g.day <= CFG.tank.spill.early.days ? TIPS.spillEarly(CFG.tank.spill.early.days) : TIPS.spill, L.fBot - 26, 4); // 受け口からあふれる形（CFG.tank.spill）。序盤（要判断25）はへり方が少ないことも言う。時間の減らないあふれ（持ち越し・戻り）では出さない
    else if ((g.stats.stockAuto || 0) > 0 && !g.tipsSeen.stockAuto) once(g, 'stockAuto', TIPS.stockAuto, L.fy + L.fH * 0.3, 5); // 行列の受け皿をかくさない高さ。カップの自動受け渡し（要判断29）: はじめて持っていかれたとき、とっておく方法も言う
    else if (g.aromaOn) once(g, 'aroma', TIPS.aroma, L.fBot - 26, 4);
  }
  // 行列の警告（段階2以上）の帯は工場の上のはし（fy+6〜fy+26）に出る。吹き出しがそこにかかるなら下へずらす
  // 吹き出しの高さは 1行18px＋10px（render の仮UI）。帯の下に4pxあける
  if (g.tip && g.queueLv >= 2) { const h = g.tip.s.split('\n').length * 18 + 10, top = L.fy + 30 + h / 2; if (g.tip.y < top) g.tip.y = top; }
}
