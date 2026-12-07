---
name: windows-powerpoint-reader
description: Windows 上で Microsoft PowerPoint の内容を読み取る Copilot 作業で使います。ローカルファイル、SharePoint、OneDrive 上の資料が対象です。
---

# Windows で PowerPoint の内容を読む

同梱の PowerShell スクリプト `scripts/read-pptx.ps1` を使い、Windows の Microsoft PowerPoint COM 経由でスライドのテキストを JSON として読み取ります。

## 実行手順

1. 対象のローカルパスまたは SharePoint・OneDrive URL を渡して `scripts/read-pptx.ps1` を実行します（長い出力をファイルへ保存したい場合は `-OutFile` を指定）。

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .github/skills/windows-powerpoint-reader/scripts/read-pptx.ps1 "<ローカルパスまたはURL>"
   # ファイルへ保存する場合
   powershell -NoProfile -ExecutionPolicy Bypass -File .github/skills/windows-powerpoint-reader/scripts/read-pptx.ps1 "<ローカルパスまたはURL>" -OutFile "<出力JSONパス>"
   ```

2. スクリプトが次を自動で実施します。
   - 入力正規化（ローカルパスの解決、`Doc.aspx` への `/:p:/r` 挿入と `sourcedoc` 単一化、短縮共有リンクのクエリ除去、直接ファイル URL の 255 文字超時の非 ASCII UTF-8 デコード、255 文字上限チェック）。
   - [Presentations.Open](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.presentations.open) による読み取り専用オープン（`ReadOnly = -1`, `Untitled = 0`, `WithWindow = -1`）。
   - 事前取得した COM 識別子との照合、`ReadOnly -eq -1`（ローカルは `FullName` 一致も含む）の確認。
   - 通常図形・グループ図形（再帰）・表セルのテキスト抽出と JSON 出力（`readOnly`、`slideCount`、`shapeCount`、`slides`）。
   - 新規に開いた読み取り専用プレゼンのみ `Close()` と `ReleaseComObject` で後始末（PowerPoint 本体は終了しない）。
3. スクリプトがエラーを返した場合（規則外の URL、255 文字超、起動・認証・保護ビュー・照合の失敗、有限時間内の無応答）は、別手段で代用せずエラーと確認できた状態を報告します。

## Invariants

- 対象を一意に特定し `ReadOnly -eq -1` を確認した文書のみ読み取ります（because 他文書や編集可能文書の誤操作を防ぐため）。
- 新規に開いた読み取り専用文書以外を変更・保存・終了しません（because 未保存の作業を失わないため）。
- 読めない場合に別手段での解析や推測で代用しません（because PowerPoint 経由の取得が要件のため）。

## Ask

- 対象を特定できない場合はローカルパスまたは SharePoint・OneDrive のリンクを依頼します。
- Windows PowerPoint COM を利用できない場合は制約を報告し、PowerPoint で読み取ったテキストを依頼します。

## Done when

- `scripts/read-pptx.ps1` が読み取り専用（`readOnly: -1`）を確認した対象から JSON を抽出し後始末を終えるか、代用せず具体的な失敗を報告します。
