# テンプレート利用ガイド

企画資料と [`AGENTS.md`](../AGENTS.md) から新しい学習ゲームを作る手順です。完成サンプル（ブロックスタック）は [`20261207-workshop/e-learning-gaming-standard-sample`](https://github.com/20261207-workshop/e-learning-gaming-standard-sample) を参照してください。技術要件と完了条件は [`AGENTS.md`](../AGENTS.md) に従います。

## 手順

1. Use this template で新リポジトリを作成し、Settings → Pages → Source を GitHub Actions に設定します。
2. 作業開始と同時に `mise exec -- npm ci` をバックグラウンドで起動し、以降の `node`・`npm` コマンドは最初から `mise exec --` 経由で実行します。企画資料を用意します（PowerPoint 資料は [windows-powerpoint-reader](../.github/skills/windows-powerpoint-reader/SKILL.md) で読み取る）。
3. 要件対応表・前提・ビューポート設計を `docs/DESIGN.md` に書きます（記入例はサンプルリポジトリの `docs/DESIGN.md`）。
4. 共通基盤（`js/events.js`・`js/progress.js`・`js/audio.js`・`js/hud.js`）は原則そのまま再利用し、`js/config.js`・`js/rules.js`・`js/state.js`・`js/content.js`・`js/render.js`・`js/main.js` などに新しいゲームの仕組みと描画を実装します。
5. `mise exec -- npm test`、`mise exec -- npm run simulate`、`mise exec -- npm run smoke` を通し、`docs/screenshot.png` と `README.md` を更新してプルリクエストを作成します。

## 残すもの・拡張するもの

| 区分 | ファイル | 方針 |
|---|---|---|
| 原則変更せず再利用する | `AGENTS.md`、`.github/`、`mise.toml`、`mise.lock`、`package.json`、`package-lock.json`、`tools/serve.mjs`、`tools/smoke-common.mjs`、`tools/standard.test.mjs`、`js/events.js`、`js/progress.js`、`js/audio.js`、`js/hud.js` | 原則変更しない（ロジック層改名時のみ `standard.test.mjs` の `LOGIC` を更新。固有の効果音や追加 HUD 項目は `js/main.js` から `createAudio` / `createHud` のオプションで渡す） |
| 枠を拡張する | `index.html`、`css/style.css`、`js/i18n.js`、`js/main.js` | 構造・アクセシビリティ属性・検証処理を維持し、文言・色・入力割り当て・追加の操作ボタンや HUD 項目を足す |
| ロジック・描画を足す | `js/config.js`、`js/rules.js`、`js/state.js`、`js/content.js`、`js/render.js`、`js/effects.js` | 企画に沿って `STORAGE_KEY`・ルール（必要に応じて `rules.js` を改名）・学習内容（日英）・描画・演出を実装する |
| 検証・説明を更新する | `tools/logic.test.mjs`、`tools/simulate.mjs`、`tools/smoke-test.mjs`、`README.md`、`docs/DESIGN.md`、`docs/screenshot.png` | `smoke-test.mjs` は `smoke-common.mjs` を呼び出してゲーム固有の確認だけを書く。テスト・バランス検証・説明を新ゲーム向けに更新する |

## 企画資料から実装先への対応

| 企画資料の項目 | 実装先 |
|---|---|
| 目的・対象者・ゴール | `README.md`、`docs/DESIGN.md`、`js/i18n.js` |
| 学習内容（用語・手順・クイズ） | `js/content.js` |
| 遊び方・ルール・難易度 | `js/config.js`、`js/rules.js`（またはジャンル名）、`js/state.js`、`tools/simulate.mjs` |
| 学習連動・結果画面 | `js/state.js` のイベント、`js/hud.js`、`js/progress.js` |
| 見た目・端末対応 | `css/style.css`、`js/render.js`、`js/effects.js`、`docs/DESIGN.md`、`tools/smoke-test.mjs` |

企画資料にない項目は標準の既定値（日本語既定・キーボードとタッチ対応・効果音初期ミュート・`localStorage` のみ）で補い、`docs/DESIGN.md` の「前提にしたこと」に記録します。

## ジャンル別のモジュール例

| ジャンル | ルールモジュール | 学習との連動 |
|---|---|---|
| 落ち物パズル（サンプルリポジトリ） | `js/board.js` | レベルアップでカード獲得 |
| タワーディフェンス | `js/map.js`、`js/waves.js` | ウェーブ間に解説 |
| クイズ・すごろく | `js/quiz.js` | 解答ごとに解説カード |
| 仕分け・マッチング | `js/rules.js` | 誤答傾向から復習カード提示 |

## Copilot プロンプト例

```text
WorkIQ で企画資料「<資料名>.pptx」を取得し、windows-powerpoint-reader スキルで読み取ってください。
読み取れない場合は制約を報告してスライドのテキストを依頼し、受け取るまで実装しないでください。

仕様と完了条件は AGENTS.md と docs/TEMPLATE-GUIDE.md に従ってください（実装例は 20261207-workshop/e-learning-gaming-standard-sample を参照）。
1. 着手と同時に `mise exec -- npm ci` をバックグラウンド起動し、すべてのコマンドを `mise exec --` 経由で実行する。
2. 企画要件の対応表・前提・ビューポート設計を docs/DESIGN.md に書く。
3. 共通基盤（js/events.js・js/progress.js・js/audio.js・js/hud.js）を再利用し、新しいゲームのロジック・描画・日英の学習内容（js/content.js）を実装する。
4. tools/smoke-common.mjs を再利用して tools/ のテストを更新し、mise exec -- npm test、mise exec -- npm run simulate、mise exec -- npm run smoke を通す。
5. docs/screenshot.png と README.md を更新して日本語でプルリクエストを作成する。
```

Copilot coding agent を使う場合は、企画資料の内容と手順 1〜5 を Issue 本文に書きます。
