---
type: Decision
title: 会議以外のやり取りは、型 `Communication` に、日時、手段、参加者を書いて記録する
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, sha256: { frontmatter: "v1:e13b24763c981a7ea47da84c9268e8cf357bd12ac2561601eb3172ea8c060302", body: "v1:75a942a43f65eeb17673b3eef459b8b939f1418d2f4e9b0f0d4db8b24f9fba54" } }
depends_on:
  - /decisions/adr-008-okf-alignment.md
content_sha256: { frontmatter: "v2:caadbf061ba28987c85f87f1cec0fc55a6a0fac76f4c427bd5779b7d8a048f6c", body: "v2:75a942a43f65eeb17673b3eef459b8b939f1418d2f4e9b0f0d4db8b24f9fba54" }
dependency_versions:
  /decisions/adr-008-okf-alignment.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: caadbf06/75a942a4 }
---

# 会議以外のやり取りは、型 `Communication` に、日時、手段、参加者を書いて記録する

## 決定

- 表の型に `Communication` を追加する。メール、電話、チャット、訪問など、会議以外のやり取りの記録である。置き場所は `communications/` で、`init` が作る
- 次のキーを追加する。どれも依存関係ではない
  - `occurred_at`：会議ややり取りがあった日時。タイムゾーン付きのISO 8601。`Meeting` でも使う。`validate` が形を確認する
  - `participants`：参加者のリスト。名前か、ステークホルダーの文書のパス（`/` で始める）。`requested_by` と同じ書き方。`Meeting` でも使う
  - `channel`：やり取りの手段。`email`、`phone`、`chat`、`visit` など。値は自由
- やり取りから生まれた要件や判断は、`derived_from` でこの文書を指す。`Meeting` と同じ扱い

## 理由

- このツールの肝は、顧客とのやり取りや会議での決定を、その時点で記録し、後の変更のときに関係する文書を探せることにある。会議以外のやり取りには、置き場所の型がなかった
- `Meeting` で代用すると、`list --type Meeting` に電話やメールが混ざり、議事録の一覧として使えない
- `Meeting` にも、日時と参加者を書くキーがなかった。ファイル名の日付と本文の「出席」に頼っていた。同じキーを使えば、両方を同じ方法で並べられる
- `received_at` は変更要求の受付の日時で、`progress` の基準になる。意味が違うので、やり取りの日時には使わない
- 連絡先（メールアドレス、電話番号）は、文書に書かない。skill `adaptrace-minutes` と同じ方針

## 検討した他の案

- 既存の型だけで記録する（電話は `Meeting`、合意は `Decision`）：やり取りそのものが残らず、要件の由来をたどれない
- 手段ごとに型を分ける（`Email`、`Call`）：型が増え、`list` や `derived_from` の扱いが分かれる。手段は `channel` で区別できる
