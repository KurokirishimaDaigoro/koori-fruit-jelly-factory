# こおりフルーツ工場 ゼリー版

ぷるぷるゼリーを、並んだ客が吸引コップで吸っていくローグライク×パズル×ASMR。

スマホ縦画面の3段構成（パズル→工場→お店）。パズルでフルーツを実体化させ、工場で切って潰すと、味ごとに分かれたままのゼリーになって降ってくる。客は欲しい味のゼリーだけをコップで吸い、満ちたら販売成立。1日75秒の売上ノルマを達成して日々を進め、パーツで工場と店を強化していく。

仕様は [SPEC.md](SPEC.md) を参照。

## 遊ぶ・動かす

ビルド不要。リポジトリをそのまま静的配信すれば遊べる（GitHub Pages 想定）。

```bash
python3 -m http.server 8080
```

ブラウザで http://localhost:8080/ を開く。`?seed=123` で盤面を固定、`?autostart` でタイトルを飛ばす、`?speed=4` で早送り（確認用）、`?notut` でチュートリアルなし、`#debug` でポーズメニューにデバッグボタン。

### バランス検証ボット（ブラウザ不要）

```bash
node tools/bot.mjs --days 12 --seeds 16
```

```bash
node tools/bot.mjs --profile normal --set price.base=7 --set quota.a=60
```

### プレイ確認（実ブラウザ、上のサーバーを起動しておく）

```bash
node tools/shot.mjs shots
```

```bash
node tools/walk.mjs walk --days 7
```

```bash
node tools/savecheck.mjs savecheck
```

```bash
node tools/queuecheck.mjs docs/screens/queue
```

`shot.mjs` は1日のスクリーンショット、`walk.mjs` は複数日の通し（ガチャ・配置・リトライ・DAY1から）、`savecheck.mjs` は保存まわりの境界ケース、`queuecheck.mjs` は客の行列（伸びる→警告→あふれ閉店→もう一度）。

## フォルダ

- `src/game/` ルール・数値・物理（数値は `src/game/config.js` に集約）
- `src/render/` 描画、`src/audio/` 音（合成音＋素材2つ）、`src/main.js` 起動・入力・HUD
- `tools/` ボットとスクリーンショット、`docs/` 申し送り（`HANDOFF.md`）とバランス記録

## 開発体制

- Opus（Claude Code）: ゲームシステム・バランス・仕様維持
- Codex: ビジュアル・手触り・音・性能・テスト（週間枠の都合で後から合流）
- Muse: 調整役（担当分け、PR確認、マージ判断）
