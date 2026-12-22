// 実ブラウザの確認用: 撮る瞬間だけゲームを止めて撮る（2026-12-23）。ゲームの中身は変えない
//   const f = await frozenShot(page, S, path, { clip })  → { s: 撮った瞬間の状態（S の結果）, same: 撮影の前後で状態が同じか }
// ページのゲームの g.step を空にして止める（main.js のループも g.step を呼ぶので、一緒に止まる。描画は止まった状態を描きつづける）。
// 撮ったあとで元に戻す。S はその確認の状態を返す関数（page.evaluate）。記録する値は、止めたあとに読んだ s を使うこと
export async function frozenShot(page, S, path, opt = {}) {
  await page.evaluate(() => { const g = __kfj.g; if (!g.__step0) { g.__step0 = g.step; g.step = () => {}; } });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); // 止まった状態が描かれるのを待つ
  const s = await S();
  await page.screenshot({ path, ...opt });
  const s2 = await S();
  await page.evaluate(() => { const g = __kfj.g; if (g.__step0) { g.step = g.__step0; delete g.__step0; } });
  return { s, same: JSON.stringify(s) === JSON.stringify(s2) };
}
