# e-ラーニング ゲーム標準

社内向けの学習ゲームを静的サイトとして作り、GitHub Pages でホストするためのテンプレートリポジトリです。ジャンルに依存しない最小限のモジュール構成とテストだけを含みます。

このテンプレートに落ち物パズルのロジックと学習カード 8 枚を追加した完成サンプル「ブロックスタック」は、別リポジトリ [`20261207-workshop/e-learning-gaming-standard-sample`](https://github.com/20261207-workshop/e-learning-gaming-standard-sample) で公開しています。

## 開発環境の準備とローカル確認

開発・検証用の Node.js は `mise.toml` と `mise.lock` で固定しています。ルートの `package.json` は検証専用で、公開サイトには含まれません。

```sh
mise install
npm run serve
# http://127.0.0.1:8000/ を開く（?seed=123 で乱数シードを固定可能）
```

## テスト

```sh
npm test              # ロジックテスト・標準準拠チェック
npm run simulate      # シード付きライフサイクル検証

# ブラウザー自動テスト（URL を省くとローカル静的サーバーを自動起動して終了）
npm ci
npm exec --no -- playwright install chromium
npm run smoke -- smoke-screenshot.png
```

## テンプレート利用と公開

1. Use this template → Create a new repository でリポジトリを作成します。
2. Settings → Pages → Source を GitHub Actions に設定します（Enterprise Cloud の公開範囲も同じ画面で確認）。
3. 企画資料と [`docs/TEMPLATE-GUIDE.md`](docs/TEMPLATE-GUIDE.md) を使って新しいゲームを実装し、`main` へマージすると自動デプロイされます。

## ドキュメントとライセンス

- [`AGENTS.md`](AGENTS.md): 技術標準（要件・モジュール構成・アクセシビリティ・CI/CD）
- [`docs/TEMPLATE-GUIDE.md`](docs/TEMPLATE-GUIDE.md): 企画資料から新しいゲームを作る手順
- [`docs/DESIGN.md`](docs/DESIGN.md): 設計メモのテンプレート
- [`20261207-workshop/e-learning-gaming-standard-sample`](https://github.com/20261207-workshop/e-learning-gaming-standard-sample): 完成サンプル「ブロックスタック」

同梱フォント（Chakra Petch、JetBrains Mono）は SIL Open Font License です（`assets/fonts/OFL-*.txt`）。
