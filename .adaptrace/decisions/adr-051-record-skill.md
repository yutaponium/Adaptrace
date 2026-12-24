---
type: Decision
title: やり取りの記録は、skill `adaptrace-record` が `adaptrace new` で作り、そこから生まれた文書を `derived_from` でつなぐ
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-11-29T00:09:54+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-29T00:09:54+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-29T00:09:54+09:00, sha256: { frontmatter: "v1:f1ec80466f4483eda9394ddc93d06c6690286546a0d1ccaba75f45d46a34a426", body: "v1:e7a9e1dc8680a3f31006d652995143fce7e7bdf76cc7e894c1383db878c9eff0" } }
depends_on:
  - /decisions/adr-048-communication-type.md
  - /decisions/adr-049-recommended-keys.md
  - /decisions/adr-050-new-command.md
content_sha256: { frontmatter: "v2:76d21573480abb58b7c0b81193d3f9b88be121a531dc61b4836aba97f78da4fc", body: "v2:e7a9e1dc8680a3f31006d652995143fce7e7bdf76cc7e894c1383db878c9eff0" }
dependency_versions:
  /decisions/adr-048-communication-type.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, of: 76d21573/e7a9e1dc }
  /decisions/adr-049-recommended-keys.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, of: 76d21573/e7a9e1dc }
  /decisions/adr-050-new-command.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T23:56:06+09:00, of: 76d21573/e7a9e1dc }
---

# やり取りの記録は、skill `adaptrace-record` が `adaptrace new` で作り、そこから生まれた文書を `derived_from` でつなぐ

## 決定

- 会議以外のやり取り（メール、電話、チャット、訪問）を記録するskill `adaptrace-record` を追加する
- やり取りは `Communication` の文書にする。日時（`occurred_at`）、手段（`channel`）、参加者（`participants`）を利用者に確認して書く
- そこで決まった判断、作業、リスクは、新しい文書にして、`derived_from` で記録を指す
- 文書は `adaptrace new` で作る。表示して推奨キーの不足と誤りを確認し、利用者の承認を得てから `--write` で作る。本文は、作った後に書く
- 要件を変える要望は、要件を書き換えず、変更要求として受け付けるよう案内する。既存の文書は変更しない
- 連絡先と署名は書かない
- 議事録の取り込みは、これまでどおり `adaptrace-minutes` で扱う

## 理由

- このツールの目的は、後の変更のときに、どのやり取りで何が決まったかをたどれることである。記録はその場で作る必要があり、その場では書き漏らしが起きやすい
- `adaptrace new` を使えば、推奨キーの不足と誤りを、書き込む前に確認できる（ADR-049、ADR-050）。新しい判定はskillに書かない（ADR-026）
- 既存の文書の更新（`state` や判断の置き換え）は、別のskillに手順がある。このskillの範囲を記録の作成に絞ると、誤って既存の文書を変えることがない

## 検討した他の案

- `adaptrace-minutes` を広げて、やり取りも扱う：議事録の手順（会議の文書、既存の文書の更新）と混ざり、手順が長くなる
- ファイルを直接書き、後で `validate` する：記録の時点で推奨キーの不足が分からない
- 本文も `--body-file` で渡す：一時的なファイルの置き場所が、環境によって違う。作った後に本文を書く方が簡単である
