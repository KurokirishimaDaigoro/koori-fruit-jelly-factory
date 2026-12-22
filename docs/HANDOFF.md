# 申し送りメモ（Opus → Codex）

最終更新: 2026-12-22 Opus（客の行列とあふれ閉店）

## ファイル所有

| 場所 | 担当 | 中身 |
|---|---|---|
| `src/game/` | Opus | ルール・数値・物理（パズル／工場／ゼリー受け／客・吸引／ノルマ／パーツ） |
| `src/game/config.js` | Opus | **数値はすべてここ**（ノルマ、硬度、価格、吸引速度…） |
| `tools/bot.mjs` | Opus | バランス検証ボット（ブラウザ不要） |
| `tools/shot.mjs` | Opus | プレイ確認用スクリーンショット（Codex が tests/ に移してもよい） |
| `tools/stress.mjs` | Opus | 後半要素の耐久チェック（パーツを盛って後半の日を回し、例外・位置・ゼリーの量の帳尻・長く売れない区間を見る）。ブラウザ不要。tests/ に入れやすい |
| `tools/scenarios.mjs` | Opus | 調整案の比較計測（bot.mjs を --set つきで並列に回して表にする） |
| `tools/queuecheck.mjs` | Opus | 行列の実ブラウザ確認（遊んでいる間の行列、手を止めて伸びる→警告→あふれ閉店→結果画面→もう一度）。スクリーンショットを docs/screens/queue/ に |
| `tools/savecheck.mjs` | Opus | 保存まわりの境界ケース（途中でリロード、壊れた値、localStorage が使えない）を実ブラウザで確かめる。tests/ の土台にしてよい |
| `tools/walk.mjs` | Opus | 実ブラウザで DAY1 から複数日を通しで遊ぶ（本物のクリックで、ガチャ・配置・売却・ごほうび・ポーズ・未達→リトライ・DAY1から、を踏む）。tests/ の土台にしてよい |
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
| `custIn` / `leave` | i, x | 席に着いた（行列の先頭から）／待ちきれず帰る |
| `queueIn` | n, cap, t | 客が来て行列に並んだ（n=並んでいる人数、t=欲しい味）。席が空いていれば同じ刻みで `custIn` も出る |
| `queueWarn` | n, cap | 行列の空きが `CFG.queue.warn`（2）マス以下になった（空きが戻るまで1回だけ） |
| `overflow` | n | 行列があふれた。直後に `dayEnd`（`overflow: true`, `cleared: false`）が出る |
| `full` / `fail` | — | 工場がいっぱいでタップを止めた／マッチ不成立。満杯でも、客が欲しいのに足りない味は作れる（`PZ.canMake(g, t)` が true の味。`g.hint` も満杯のときはその味だけ） |
| `quota` / `last10` / `tick` / `dayStart` / `dayEnd` | met, s, day, fest, retry, note, cleared, overflow | 進行。`tick` は残り9〜1秒（10秒は `last10` が鳴る）。`dayStart.note` は2日目からの開店のひとこと（おまつり／ゆったり営業／かたさ、リトライ時は null） |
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
- 行列: `g.queue[]`（先頭＝次に座る客。中身は席の客と同じ形で、`want[]` が欲しい味）、容量 `g.queueCap()`、警告中 `g.queueWarned`、あふれた日 `g.overflowed`。レーンの位置は `g.L.lane = { x0, x1, y, h, sx0 }`（お店のいちばん下）。

## Codex にお願いしたいこと（優先順の案）

1. ゼリーのぷるぷる・吸引の伸び（Marble Sort 的な気持ちよさ）。今は楕円を潰すだけの仮。
2. 瓶の底→ゼリー受けへの「落ちる」つなぎ演出（`jelly` 出来事の x,y から `g.jelly` の新しい塊へ）。
3. 客の見た目、コップの満ち方、ブーストの手触り。
4. 音: `jellyLand`（ぷるん）と `suckStart`（ちゅるっ）は仮の合成。元ゲームの ASMR 方針（ペンタトニック・定位・ダッキング）で詰める。
5. 描画性能（スマホ60fps）。工場とゼリー受けの衝突判定は今 O(n²)（src/game 側、必要なら Opus が空間ハッシュ化する）。
6. tests/: `tools/bot.mjs` を短く回すスモークテスト、ブラウザでエラーなく1日回るテスト（`tools/walk.mjs` が実クリックで複数日を回すので土台にできる）。
7. 満杯のときの盤面: 今は止められた手に「工場がいっぱい！」が出るだけ。`PZ.canMake(g, t)` が false の味を少し暗くする等で「欲しい味なら作れる」が見えるとよい。
8. 後半の画面（docs/screens/late/）: ホールド3＋カップ3 でボタン列が2段になり、ゲーム画面が縮む。×4 カッターを並べるとゼリー受けの塊が 300〜400 個になる（src/game の1刻みは約1ms）。描画の負荷と見た目（細かい塊を寄せて描く等）の検討。ゲーム側で細かい塊を同じ味どうし合体させる必要があれば Opus に。
9. **行列（2026-12-22 追加）**: 今はお店のいちばん下に高さ9pxのレーンとマスの玉だけ（docs/screens/queue/）。あふれると閉店なので、いちばん大事な情報のひとつ。
   - 大きく見せたい: 参考画像のようなマスつきの受け皿に、客（か欲しい味の玉）が並んで、前へ進む動き。
   - 空きが少ないときの警告: 今は赤い点滅と「あふれそう！」の文字だけ。音（`queueWarn`）と、あと1マスで強くする等。
   - あふれた瞬間の演出（`overflow`）と、行列が進んだときの小さな気持ちよさ（`custIn`）。
   - レイアウトに余裕がないので、ゼリー受けの高さ（`L.ty1`、物理に効く）を変える必要があれば Opus に。
10. 仮版で抜けている元ゲームの演出: 残り10秒で未達のときのサイレン（`dayEnd` で止める）、クリア時の拍手と紙吹雪（`dayEnd.cleared`）、コイン不足でガチャを押したときのボタンのゆれ（今は `fail` の音だけ）。

## 仮UIの場所（Codex が作り直すときの入口）

ゲーム側の機能はそろっていて、見た目だけ仮のもの。どれも `g` を読む／公開メソッドを呼ぶだけで作り直せる。

| もの | 今の仮実装 | 読む状態・呼ぶもの |
|---|---|---|
| 行列のレーン | render `drawQueue`（お店のいちばん下）、`queueWarn` の文字、結果画面の「行列があふれて閉店…」（main.js `showResult`） | `g.queue` `g.queueCap()` `g.queueWarned` `g.overflowed` `g.L.lane` |
| まねきねこ | render `drawNeko`（お店の右下） | `g.neko = { combo, boost(0〜0.35), wave(手をふる 1→0) }`、位置とタップ範囲 `g.L.neko`、タップ `g.nekoTap()` |
| チュートリアル・ワンショットの吹き出し | render `drawFx` の末尾 | `g.tip = { s, y, t }`、`g.tut` 0〜3 |
| ホールド枠・ゼリーカップ | HUD 下の DOM ボタン列 `#toolRow`（main.js `renderTools`） | `g.hold` `g.holdArm` `g.stocks` `g.stockSel`、`g.armHold(i)` `g.tapStock(k)`、カップ選択中は `g.tapCustomer(i)` が渡す |
| 店ランク | 結果・ポーズのモーダル（main.js `rankHTML`） | `g.rankName()` `g.rankNext()` |
| カッターの配置 | `#placeBar`（main.js `placeBar`）＋キャンバスのスロットをタップ | `g.pending`、`g.placePending(i)` `g.sellPending()` |
| 開店のひとこと | render `onEvents` の `dayStart`（文字を2.6秒） | `dayStart.note` |
| タイトル・ポーズ・結果・ガチャ | `#modal`（main.js） | `g.choices` `g.chooseReward(i)` `g.retryDay()` `g.buyGacha()` `g.takePart(p)` |

## 保存（localStorage、main.js）

| キー | 中身 | 読み方 |
|---|---|---|
| `kfj_tut` | `'1'` ならチュートリアル完了 | それ以外は未完了 |
| `kfj_mute` | `'1'` ならサウンドOFF | それ以外はON |
| `kfj_shake` | `'0'` なら画面のゆれOFF | それ以外はON |
| `kfj_best` | ベストスコア（閉店時に保存） | 0〜10億の整数だけ。壊れた値は 0 |

遊んでいる途中の状態は保存しない（元ゲームと同じ。要判断15）。localStorage が使えない環境でも例外を出さずに遊べる（`tools/savecheck.mjs` で確認）。

## 「維持する要素」の突き合わせ（SPEC.md、2026-12-21 Opus 確認）

元ゲーム『改』のコードと見比べて確認した。**ゲーム側（src/game）はすべてあり**。仮版の描画・音で抜けている演出は下の「Codex にお願いしたいこと」に足した。

| 要素 | ゲーム側 | 描画・音（仮版） |
|---|---|---|
| 3個以上タップ消し・5種・実体化して工場へ | あり（`puzzle.js`） | あり |
| 凍結 DAY2〜・隣マッチで解凍・直接タップで氷のまま・霜・まとめ消し5個（おまけ＋全解凍） | あり | あり |
| 盤面 7×4 → 8列 → 9列 → 5行、ヒント 6秒黄色／凍結のみ12秒水色 | あり（`growBoard`、`hintDelay`） | あり |
| ベルト＋カッター 初期5か所→最大8か所、手動カット、HP、硬度 +15%/日 | あり | あり |
| 凍ったフルーツ→氷、氷は「いっぱい」に数えない、40個超で古い順に溶ける | あり（工場・ゼリー受けとも） | あり |
| 客: Tシャツ、待ちゲージ、帰る、増席で最大5人 | あり（2026-12-22 から行列に並んで席へ） | あり |
| ノルマ（改の新ノルマ）・リトライ -15%（最大 -45%） | あり | あり |
| ごほうび3択・ガチャ・系統・シリーズ磁石 | あり | あり |
| ペンタトニック（ド・レ・ミ・ソ・ラ）・定位・ダッキング | — | あり（仮の合成） |
| ヒットストップ・ヒットマーク・画面ゆれ | あり（`g.stop`、`slice` の kick） | あり |
| 残り10秒演出（達成済みなら穏やか） | あり（`last10.met`、`tick.met`） | 文字と秒読みはあり。**未達のサイレンが無い** |
| 「そこまで」（終了の一拍） | あり（`closing` 0.9秒、吹き出しと選択中の枠を片づける） | 文字とゆれはあり。**クリア時の拍手と紙吹雪が無い** |
| まねきねこ | あり | 仮 |
| 3日ごとのおまつり／ゆったり営業 | あり（ノルマの波、おまつりは来客が速く、クリアでボーナス。開店のひとこと `dayStart.note`） | 仮（文字のみ） |
| 店ランク・ポーズメニュー | あり | 仮（モーダル） |

この確認で直したゲーム側の抜け（元ゲームに合わせた）: 開店のひとこと、終了時に吹き出しとホールド／カップの選択を片づける、オートピッカーはホールド選択中は待つ、秒読みの `tick` は9秒から（10秒は `last10` と重なっていた）。

