# e-ラーニング ゲーム標準（AGENTS.md）

このリポジトリおよびテンプレートから作るリポジトリの技術標準。企画資料が「何を作るか」、本書が「どう作るか」を定める。企画資料と矛盾する場合は実装前に確認する。

## 技術制約

- 静的サイト（HTML、CSS、ES Modules、Canvas 2D）で構成し、本番は GitHub Pages でのホストを前提とする。ローカル確認は同梱の簡易 HTTP サーバー（`npm run serve`）で行う。
- アプリ固有のバックエンドサーバーは持たない。公開物にビルド手順、フレームワーク、ランタイム依存、外部通信（API・CDN・Web フォント・アクセス解析）は使わない。開発・検証ツールは `mise.toml`（`mise.lock`）とルートの検証専用 `package.json`（`"private": true`、`dependencies` なし、`devDependencies` の厳密バージョン固定、`package-lock.json` コミット）で管理する。
- パスはすべて相対パスとする（GitHub Pages のサブパス `/<repo>/` 対応）。公開対象は `index.html`、`css/`、`js/`、`assets/` のみとし、画面から `tools/` や `docs/` を参照しない。
- 画像と効果音はコードで生成する（Canvas 2D、Web Audio）。同梱素材にはライセンスファイルを添える（フォントは `assets/fonts/OFL-*.txt`、その他は `assets/README.md` に出典とライセンスを記載）。既存キャラクターや商標名は使わない。
- PowerPoint の企画資料は [windows-powerpoint-reader](.github/skills/windows-powerpoint-reader/SKILL.md) で読み取る。

## モジュール構成

このリポジトリはジャンル非依存の最小テンプレートを提供する。完成実装の例は [`20261207-workshop/e-learning-gaming-standard-sample`](https://github.com/20261207-workshop/e-learning-gaming-standard-sample) を参照する。

ロジック層（DOM 非依存・Node.js 実行可）と表示層に分離する。ファイル名はジャンルに合わせて改名できる（例: `js/rules.js` → `js/board.js`）。

| 層 | ファイル | 責務 |
|---|---|---|
| ロジック | `js/config.js` | 画面サイズ・ルール・得点・難易度・`STORAGE_KEY` などの調整値 |
| ロジック | `js/rules.js` | ゲーム固有の純粋ルール関数（状態を持たない。例: `js/board.js`） |
| ロジック | `js/state.js` | `createGame` / `resetGame` / `startGame` / `update(game, dt)` とアクション。状態変更の唯一窓口 |
| ロジック | `js/content.js` | 学習データ（`{ id, title: { ja, en }, body: { ja, en } }`） |
| ロジック | `js/i18n.js` | 全画面文言、`t(key, vars)`、`loc(obj)`、`setLang` |
| ロジック | `js/progress.js` | 保存データの読み書きと検証（`storage` は引数で注入。原則再利用） |
| ロジック | `js/events.js` | `on(game, type, fn)` / `emit(game, type, data)`（原則再利用） |
| 表示 | `js/render.js` | Canvas 描画（状態の読み取りのみ） |
| 表示 | `js/effects.js` | イベント駆動の演出（`Math.random` はここでのみ許可） |
| 表示 | `js/audio.js` | Web Audio による効果音生成（初期ミュート、ユーザー操作後に開始。原則再利用し `extraSfx` で拡張） |
| 表示 | `js/hud.js` | ダイアログ・図鑑・設定バー・読み上げ・`<html lang>` 反映（原則再利用し `resultVars` / `syncKey` / `onSync` で拡張） |
| 表示 | `js/main.js` | 入力、1/60 秒固定ステップループ、イベントと表示・音の配線、保存 |

`js/events.js`・`js/progress.js`・`js/audio.js`・`js/hud.js` は原則そのまま再利用する共通基盤とし、ゲーム固有の差分は `js/config.js`（`STORAGE_KEY` 等）と `js/main.js` のオプション引数から渡す。

### 進行ルール

- 乱数は `createGame({ seed })` の `game.random` のみを使い、同シード・同入力で結果を再現させる。`Math.random` と `Date.now` はロジック層で使わない。
- `update(game, dt)` は大きな `dt` を内部で分割する。一時停止・メニュー表示・タブ非表示中は進行を止める。
- テスト用に `window.__app = { game, ui, actions, ... }` を読み取り専用ハンドルとして公開する。

## 学習コンテンツ・言語・保存

- 学習コンテンツはプレイを止めずに進行と連動させ、図鑑で復習できるようにする。1 枚はタイトルと 2〜3 文程度とし、社内資料は資料名で案内する（URL は記載しない）。
- `<html lang="ja">`、`DEFAULT_LANG = 'ja'` とし、英語切り替えを提供する。画面文言はすべて `js/i18n.js` に定義し（HTML は `data-i18n` / `data-i18n-label`）、日英でキーとプレースホルダーを一致させる。日本語フォントは同梱せず CSS `--ja` で OS フォントを使う。
- 画面文言、`README.md`、プルリクエストの説明は日本語、コードの識別子とコメントは英語で書く。
- 進捗は `localStorage` のみに保存する。`js/config.js` の `STORAGE_KEY`（`'<game>-v<version>'`）は新ゲームで必ず変更する。読み込み時に型と値を検証し、破損（`storageInvalid`）・利用不可（`storageUnavailable`）・保存失敗（`saveFailed`）を画面通知したうえでプレイを継続する。個人情報は保存しない。

## アクセシビリティとビューポート

- キーボードのみで最後まで遊べ、操作方法を常時表示する。`:focus-visible`、`<dialog>` と `showModal()`、`aria-live`、`aria-pressed`、Canvas の `aria-label` と `aria-describedby`、連続操作対応のタッチボタン（`touch-action: none`）、`prefers-reduced-motion` と画面トグルを備える。
- ゲームの状態は色だけでなく形・文字・位置でも判別可能にする。
- 対象ビューポート範囲（CSS px）、向き、プレイ中の必須要素と補助情報、ブレークポイントを `docs/DESIGN.md` に記録する（端末情報がない場合は設計判断と根拠を記録）。対象範囲の端とブレークポイント付近で実操作と表示領域を確認する。
- 対象範囲では必須要素をスクロールなしで使える配置を優先し、補助情報や小画面・拡大時は再配置またはスクロールで対応する。ページ全体のスクロール禁止、オーバーフローの非表示、一律縮小、向きの固定は行わない（不可欠な向きのみ `docs/DESIGN.md` に理由を書く）。
- WCAG 2.2 達成基準を満たす。[Reflow (1.4.10)](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)（幅 320 / 高さ 256 CSS px）、[Orientation (1.3.4)](https://www.w3.org/WAI/WCAG22/Understanding/orientation.html)、[Resize Text (1.4.4)](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html)（200%）、[Target Size (Minimum) (2.5.8)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)（原則 24 × 24 CSS px 以上）。

## テスト・CI/CD・完了条件

- 着手と同時に `mise exec -- npm ci` をバックグラウンドで起動し、以降の `node`・`npm` コマンドは最初からすべて `mise exec --` 経由で実行する。
- `mise exec -- npm test`（`node --test tools/*.test.mjs`）: ロジックテストと標準準拠チェック（`tools/standard.test.mjs` は弱めない。ロジック層の改名時のみ `LOGIC` 配列を更新可）。
- `mise exec -- npm run simulate`（`node tools/simulate.mjs`）: シード付き再現性・難易度・全学習コンテンツ解放の検証。
- `mise exec -- npm run smoke -- [URL] [画像]`（`node tools/smoke-test.mjs`）: 実ブラウザー操作テスト（URL を省くとローカル静的サーバーを自動で起動・終了する。CI で実行）。共通検証は `tools/smoke-common.mjs` を再利用し、`tools/smoke-test.mjs` にはゲーム固有の確認のみ書く。
- `.github/workflows/ci.yml` と `pages.yml` を維持する。Node.js は `mise.toml` と `mise.lock` で厳密バージョンを固定し、CI は `jdx/mise-action` を使う。外部アクションはフル SHA 固定（`# vX.Y.Z`）、`actions/checkout` は `persist-credentials: false`、最小権限（既定 `contents: read` または `{}`、`pages: write` / `id-token: write` はデプロイジョブのみ）。ワークフロー・デプロイ先・シークレットは増やさない。
- 完了条件: 上記 3 テスト成功、コンソールエラー・外部通信なし、日英で文言欠けなし、実操作と表示領域の確認済み、`docs/DESIGN.md`（要件対応表・ビューポート設計）・`docs/screenshot.png`・`README.md` 更新済み。

## 推奨スタイルと手順

- 状態はプレーンオブジェクト、更新は `(game, ...args)` 関数、調整値は `config.js`、色は CSS `:root` 変数に集約し、コメントは「なぜ」のみ書く。
- 新しいゲームを作る手順は [`docs/TEMPLATE-GUIDE.md`](docs/TEMPLATE-GUIDE.md) を参照する。
