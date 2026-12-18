# Data Model: VS Codeの拡張機能の記録のQuick Fix

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

拡張機能は、文書もフロントマターも直接読み書きしない。ここに挙げるものは、CLIの出力から作り、1回の記録の操作の間だけ持つ。

## 記録待ちの文書（RecordTarget）

- `path`：バンドルからの相対パス
- `kind`：`added`（`N`）か `to-record`（`E`）
- `records`：記録できるコマンド。`validate` の `records` そのまま（[contracts/cli.md](./contracts/cli.md)）
- `requests`：見直しの依頼の一覧（下の ReviewRequest）。`stale` の出力から作る

検証の規則：

- `records` がない、または空の指摘からは作らない（R1）
- `kind` が `added` なら、`records` は `["stamp"]` である

## 見直しの依頼（ReviewRequest）

- `by`：依頼した人
- `at`：依頼した日時（書かれたまま）
- `because`：依頼のもとになった文書のパス。ない場合は `null`

## 利用者の選択（RecordChoice）

- `mode`：`stamp`、`review`、`review-meaning-changed` のどれか
- `settle`：済ませる依頼。`all`、選んだ依頼の `because` の一覧、`none` のどれか

選択からコマンドの引数への対応は、[research.md](./research.md) のR4とR5に従う。

## プレビュー（RecordPreview）

- `command`：`review` か `stamp`
- `args`：`--write` を除いた引数
- `diff`：CLIが示した差分
- `record`：書かれる記録の種類（`generated` か `verified`）
- `settled`：済ませる依頼（`review` のとき）
- `others`：ほかに書き込む文書。`stamp` の初回の記録が版を書く依存元
- `readSha256`：プレビューのときに記録の計画に使った内容のSHA-256（R2）

## 操作の状態の移り方

```text
選択された（Quick Fix）
  → 記録する人の確認 ── 未設定 → 中止（設定を開く案内）
  → 保存の確認 ── 保存しない → 中止
  → 種類と依頼の選択 ── 取り消し → 中止
  → プレビュー（--write なし） ── 断られた → 中止（理由を表示）
  → 承認の確認 ── 承認しない → 中止
  → 書き込み（--write --expect-sha256） ── 断られた → 中止（理由を表示）
  → 完了（ファイルの監視で再検査される）
```

どの中止でも、文書は変わらない（SC-002）。
