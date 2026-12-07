# ゲーム設計（テンプレート）

新しい学習ゲームの設計メモ雛形です。記入例は [`20261207-workshop/e-learning-gaming-standard-sample`](https://github.com/20261207-workshop/e-learning-gaming-standard-sample) の `docs/DESIGN.md` を参照してください。

## 概要

| 項目 | 内容 |
|---|---|
| ゲーム名 | （日本語名／英語名） |
| ジャンル | （パズル・クイズ・仕分け・タワーディフェンスなど） |
| 学習テーマ・対象 | （テーマ・カード枚数／対象者） |
| プレイ時間・端末 | （目安時間／想定端末） |

## 要件と実装の対応

| 企画要件 | 実装 | 検証 |
|---|---|---|
| （学習内容の組み込み） | `js/content.js`、`js/state.js` | `tools/logic.test.mjs`、`tools/simulate.mjs` |
| （プレイを止めない学習提示） | `js/hud.js` | `tools/smoke-test.mjs` |
| （成果の保存・復習） | `js/progress.js`、`js/hud.js` | `tools/logic.test.mjs`、`tools/smoke-test.mjs` |
| （日英対応・アクセシビリティ） | `js/i18n.js`、`css/style.css` | `tools/standard.test.mjs`、`tools/smoke-test.mjs` |

## 前提にしたこと

- 企画資料に明記がない項目は [`AGENTS.md`](../AGENTS.md) の既定値（日本語既定、キーボード＋タッチ操作、効果音初期ミュート、`localStorage` のみ）を採り、判断根拠をここに書く。

## ルールと操作

| 項目 | 仕様（`js/config.js`、`js/rules.js`） |
|---|---|
| 勝利・終了条件 | （ここに記入） |
| 得点・進行・学習カード解放 | （ここに記入） |

| 操作 | キーボード | 画面ボタン |
|---|---|---|
| （ゲーム操作） | （割り当てキー） | （`[data-control]` ボタン） |
| 一時停止・音・言語 | P または Esc／M／L | 一時停止／サウンド／EN・日本語 |

## 状態・イベント・保存

状態（`js/state.js`）: `status`（`ready` → `playing` → `over`）、`seed`、`random`、`time`、`score`、`cards`、`rules`。

| イベント | データ | 表示層の反応（`js/main.js`） |
|---|---|---|
| `reset` / `start` | なし | 画面初期化・開始音 |
| `cardUnlocked` | `{ card }` | カード表示・保存・バナー・読み上げ・効果音 |
| `gameOver` | `{ reason, score, cards }` | 保存・読み上げ・結果画面 |

保存（`js/config.js` の `STORAGE_KEY`、`js/progress.js`）: キー `elearning-template-v1`（新ゲーム作成時に必ず固有のキーへ変更する）。

```json
{ "version": 1, "best": 0, "plays": 0, "cards": [], "lang": "ja", "muted": true, "reduced": false }
```

## ビューポート設計

- 対象ビューポート範囲（CSS px）と向き: （例: 幅 320〜1440 CSS px、縦横どちらも可）
- プレイ中の必須要素と補助情報: （必須: `#board`・操作ボタン・スコア／補助: 学習カード・操作案内）
- ブレークポイントと確認結果: （[`AGENTS.md`](../AGENTS.md) の WCAG 2.2 Reflow 320px / 200% 拡大を含め、端と境界での確認結果を記録）
