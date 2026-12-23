// 実ブラウザの確認用: 撮る瞬間だけゲームを止めて撮る（2026-12-23）。ゲームの中身は変えない
//   const f = await frozenShot(page, S, path, { clip })
//     → { s: 撮った瞬間の状態（S の結果）, same: 撮影の前後で状態が同じか, blocked: 止めているあいだに止めた操作の回数 }
// ページのゲームの g.step を空にして止める（main.js のループも g.step を呼ぶので、一緒に止まる。描画は止まった状態を描きつづける）。
// あわせて、操作（タップ・カット・ガチャ・日の切りかえなど）もすべて空にする。確認の道具の見本の手（setInterval で g.tapCell などを呼ぶ）が、
// 撮るあいだに状態を変えないように（PR #19 のレビュー指摘）。撮ったあとで元に戻す。記録する値は、止めたあとに読んだ s を使うこと
const FROZEN = ['step', 'tapCell', 'armHold', 'tapStock', 'cut', 'nekoTap', 'tapCustomer', 'start', 'buyGacha', 'takePart', 'placePending', 'sellPending',
  'endPlace', 'chooseReward', 'overflowDay', 'endDay', 'showResult', 'nextDay', 'retryDay', 'beginDay'];
export async function frozenShot(page, S, path, opt = {}) {
  await page.evaluate(names => {
    const g = __kfj.g; if (g.__frozen) return; g.__frozen = {}; g.__blocked = 0;
    for (const k of names) { g.__frozen[k] = Object.prototype.hasOwnProperty.call(g, k) ? g[k] : undefined; g[k] = () => { if (k !== 'step') g.__blocked++; return false; }; }
  }, FROZEN);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); // 止まった状態が描かれるのを待つ
  const s = await S();
  await page.screenshot({ path, ...opt });
  await page.waitForTimeout(450); // 見本の手（150〜400ms ごと）が少なくとも1回は動こうとする間、止まったままかを見る
  const s2 = await S();
  const blocked = await page.evaluate(() => {
    const g = __kfj.g, n = g.__blocked;
    for (const [k, f] of Object.entries(g.__frozen)) { if (f === undefined) delete g[k]; else g[k] = f; } // 包まれていたもの（perfcheck など）は包みを戻す
    delete g.__frozen; delete g.__blocked; return n;
  });
  return { s, same: JSON.stringify(s) === JSON.stringify(s2), blocked };
}
