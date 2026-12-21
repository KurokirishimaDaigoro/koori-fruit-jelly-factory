# 申し送りメモ（Opus → Codex）

最終更新: 2026-12-21 Opus（まねきねこ・チュートリアルの吹き出し）

## ファイル所有

| 場所 | 担当 | 中身 |
|---|---|---|
| `src/game/` | Opus | ルール・数値・物理（パズル／工場／ゼリー受け／客・吸引／ノルマ／パーツ） |
| `src/game/config.js` | Opus | **数値はすべてここ**（ノルマ、硬度、価格、吸引速度…） |
| `tools/bot.mjs` | Opus | バランス検証ボット（ブラウザ不要） |
| `tools/shot.mjs` | Opus | プレイ確認用スクリーンショット（Codex が tests/ に移してもよい） |
| `SPEC.md` | Opus | 仕様 |
| `src/render/` | **Codex**（初版は Opus の仮実装） | Canvas 2D 描画・演出粒子 |
| `src/audio/` | **Codex**（初版は Opus の仮実装） | WebAudio 合成音 |
| `tests/` | **Codex** | 自動テスト |
| `index.html` `src/main.js` `src/style.css` | 境界（どちらが触ってもよいが、触ったらここに一言） | 起動・入力・HUD・モーダル |

## 境界の約束

1. **`src/game` は描画も音も持たない。** 出来事は `g.emit(type, data)` で積まれ、`main.js` が毎フレーム `g.drainEvents()` して `Renderer.onEvents` と `Audio.onEvents` に渡す。
2. **描画は `g` を読むだけ。** 書き換えない（演出用の値は render 側に持つ）。
3. 座標は**論理画面 360×640**。`Renderer` が拡大縮小する。入力は `R.toLogical()` で論理座標にしてから `g` に渡す。配置は `src/game/layout.js`（`g.L`）。
4. ゲームは**固定刻み `STEP = 1/60` 秒**の `g.step()` で進む。描画のフレームレートと独立。
5. 乱数は `g.rng`（種つき）。`?seed=123` で同じ盤面を再現できる。描画側の見た目の乱数は `Math.random` でよい（ゲーム結果に影響しないこと）。

## 出来事（events）一覧

| type | 主なデータ | 用途の例 |
|---|---|---|
| `match` | t, n, x, y, cells[], big, thawAll | 消した粒・音階 |
| `thaw` / `frozenDrop` / `frost` | x, y, t | 解凍・凍ったまま投下・霜 |
| `slice` | x, y, t, frozen, r, kick(`player`/`cutter`/`blade`) | カット音・ヒットマーク・ゆれ |
| `thump` / `clink` | x, y, t | 刃が当たった（果物／氷） |
| `jelly` / `iceJelly` | x, y(工場内), t, vol | ゼリー化した瞬間（瓶の底を抜けて落ちる演出） |
| `jellyLand` | x, y, t, ice, vol | ゼリー受けに着地（ぷるん） |
| `suckStart` / `suckEnd` | i(席), x, y, t, ice, vol, jx, jy | 吸い込み開始／1塊吸い終わり |
| `sale` | i, x, price, tier(氷 -1/0/1/2), combo, mix[], ice | 販売成立 |
| `boost` | i, x | 客タップの吸引ブースト |
| `custIn` / `leave` | i, x | 来店／待ちきれず帰る |
| `full` / `fail` | — | 工場がいっぱい／マッチ不成立 |
| `quota` / `last10` / `tick` / `dayStart` / `dayEnd` | met, s, day, fest, retry, cleared | 進行 |
| `gacha` / `place` / `coin` / `melt` / `shuffle` | — | その他 |
| `holdArm` / `holdTake` / `holdSwap` | i / x, y, t, frozen | ホールド枠 |
| `stockFill` / `stockSel` / `stockShort` | k, t, ice | ゼリーカップ（渡したときは `sale`） |
| `neko` | combo, boost | まねきねこをタップした（combo≥3 で♪、音は元の sfxNeko） |
| `tip` / `tutDone` | key | ワンショットの吹き出しが出た／チュートリアル完了（main.js が保存） |

## ゼリーの状態（描画用に読めるもの）

- `g.jelly[]`: `{ id, t(味), ice, vol(フルーツ何個ぶん), r, x, y, vx, vy, wob, wobV, landed, born }`
  - `wob` は着地で縮んで戻る簡易ばね（見た目用）。描画側で自前のぷるぷるを作ってもよい。
- 吸われている途中の塊は `g.jelly` から外れ、`g.cust[i].cup.cur` にある（`vol` が減っていく）。吸い込み口は `g.L.nozzle(i)`。
- コップ: `g.cust[i].cup = { vol, mix[5], ice, cur }`。`cust.boost > 0` の間はブースト中。

## Codex にお願いしたいこと（優先順の案）

1. ゼリーのぷるぷる・吸引の伸び（Marble Sort 的な気持ちよさ）。今は楕円を潰すだけの仮。
2. 瓶の底→ゼリー受けへの「落ちる」つなぎ演出（`jelly` 出来事の x,y から `g.jelly` の新しい塊へ）。
3. 客の見た目、コップの満ち方、ブーストの手触り。
4. 音: `jellyLand`（ぷるん）と `suckStart`（ちゅるっ）は仮の合成。元ゲームの ASMR 方針（ペンタトニック・定位・ダッキング）で詰める。
5. 描画性能（スマホ60fps）。工場とゼリー受けの衝突判定は今 O(n²)（src/game 側、必要なら Opus が空間ハッシュ化する）。
6. tests/: `tools/bot.mjs` を短く回すスモークテスト、ブラウザでエラーなく1日回るテスト。

## まだ無いもの（Opus 側の予定）

- まねきねこ: `g.neko = { combo, boost(0〜0.35), wave(手をふる 1→0) }`、位置とタップ範囲は `g.L.neko`。絵は仮（render の drawNeko）
- チュートリアル: `g.tip = { s, y, t }` を読むだけで吹き出しを描ける（仮の吹き出しは render の drawFx）。`g.tut` 0〜3
- ホールド枠・ゼリーカップは HUD 下の DOM ボタン列（`#toolRow`）で仮置き。見た目は Codex 側で自由に（`g.hold` `g.holdArm` `g.stocks` `g.stockSel` を読む／`g.armHold(i)` `g.tapStock(k)` を呼ぶ）
