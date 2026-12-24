---
type: Decision
title: PRの前のレビューは当面/code-reviewのみ
decision_state: accepted
status: deprecated
created: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, migrated: true }
superseded_by: /decisions/adr-017-gemini-review.md
generated: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
verified: { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00, sha256: { frontmatter: "v1:6c2f258f81c0b75dc49db96afde2a3377962adcf8a79a5ca5003b393a1f3788c", body: "v1:972ae8950cb7440d96246570f56334629f1f8409e07f584a6a52b456561aad07" } }
content_sha256: { frontmatter: "v2:e3b6410b5e7833045183c6a29e3482c508339be9dba35258cf6bcec679c31ee8", body: "v2:972ae8950cb7440d96246570f56334629f1f8409e07f584a6a52b456561aad07" }
---

# PRの前のレビューは当面/code-reviewのみ

> 注：2026-11-23に文言だけを修正した。決定の内容は変えていない。

## 決定

PRの前のレビューは、当面Claude Codeの/code-reviewだけにする。別のエージェント（Geminiなど）によるレビューは、コードが増えてから追加する。

## 理由

- 今はコードが少なく、二重のレビューの手間に見合わない
- メンテナーの別のプロジェクトではGeminiのレビューも使っており、必要になれば同じ形で追加できる
