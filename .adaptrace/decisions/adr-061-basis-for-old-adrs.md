---
type: Decision
title: 根拠のないADRに、後から根拠を追加してよい
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-11-30T19:36:35+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-30T19:36:35+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-30T19:36:35+09:00, sha256: { frontmatter: "v1:483a72cb0c004997901290ad163ddc7f6495c9e0b91b0fd3936505ee80487b58", body: "v1:f3f3740cc456282edb17451989affddf5ebb43c99a7e5d0964a366935a8cc413" } }
depends_on:
  - /decisions/adr-058-basis-keys.md
content_sha256: { frontmatter: "v2:ea75c1ae846e352fa9f6d9d9c080271cb5d1b1c630fb9abc891100ccd8ca37a7", body: "v2:f3f3740cc456282edb17451989affddf5ebb43c99a7e5d0964a366935a8cc413" }
dependency_versions:
  /decisions/adr-058-basis-keys.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T18:51:22+09:00, of: ea75c1ae/f3f3740c }
---

# 根拠のないADRに、後から根拠を追加してよい

## 決定

- 根拠（`sources`、`derived_from`、`depends_on`）のないADRに、後から根拠を追加してよい。ADRの書き換えには当たらない
- 根拠がないと判断したADRには、`derived_from: null` を追加する
- 本文と決定の内容は変えない。`generated` も変えない
- このリポジトリの古いADR 13件（ADR-001〜006、008〜010、012、014、017、036）に、メンテナーの指示で根拠を追加した

## 理由

- ADR-058で、根拠の書き方と、根拠がないことの示し方を決めた。それ以前のADRは、根拠を書く手段がなかった
- 根拠は、決定を記録した時点の事実である。後から追加しても、決定の内容は変わらない。`verified` の追加（ADR-029）と同じく、記録を補う操作である
- 根拠を補えば、`validate --strict` の警告が消え、根拠の資料が変わったときに `stale` で気付ける

## 検討した他の案

- 古いADRは変えず、`--strict` の警告を残す：CIとhookで `--strict` を使えない
