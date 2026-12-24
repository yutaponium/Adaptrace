---
type: Decision
title: assess は、依存先が変わったかを版で判定する
decision_state: accepted
depends_on:
  - /decisions/adr-013-llm-assess.md
  - /decisions/adr-092-dependency-versions.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T09:23:11Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-13T09:28:49Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T09:28:49Z }
content_sha256: { frontmatter: "v2:e25cf9d14c0ea61e6ce204ac085139b31fd742647817b5500f3da44a897b1887", body: "v2:d5e4977b3d66b9b3ba22fb96c3f0b60520c97eb564697e18b160df44afeeea5a" }
dependency_versions:
  /decisions/adr-013-llm-assess.md: { by: claude-code/opus-5.5, at: 2026-10-29T12:00:00+09:00, of: e25cf9d1/d5e4977b }
  /decisions/adr-092-dependency-versions.md: { by: claude-code/claude-opus-5-5, at: 2026-12-11T02:48:05Z, of: e25cf9d1/d5e4977b }
---

# assess は、依存先が変わったかを版で判定する

## 背景

- `assess` は、依存元を最後に変えたコミットの依存先と、今の依存先をgitで比べていた。差分が空なら、LLMを呼ばずに `none` と判定し、`verified` の更新案を作っていた
- 依存先の変更と依存元の変更を1つのコミットに入れると、差分が空になる。`stale` は依存元を示しているのに、`assess` は「変わっていない」と判定した。案を適用すると、誰も見ていない変更が見直し済みになった
- v3.0.0では、依存先が変わったかを `dependency_versions` の版で判定する（ADR-088、ADR-092）。`assess` だけがgitで判定していた
- 2026-12-13の5回目の設計のレビューで指摘された

## 決定

1. 依存先が変わったかは、`stale` と同じく版で判定する。gitの差分は、何が変わったかを示す材料にだけ使う
2. LLMを呼ばずに判定するのは、版が変わっておらず、見直しの依頼もなく、gitの差分も空のときだけにする。このときは更新案を作らない。見直す理由がないので、見直しの記録も要らないためである
3. 版が変わっていて、依存元を最後に変えたコミットの依存先が見直したときの版でなければ、差分を「不明」（JSONの `change` は `null`）として扱う。差分が変更の一部しか示さないか、何も示さないためである。LLMには、依存先の今の全文を渡して判定させる。以前の版が分からないときと同じ扱いである。gitの差分が空でも、見直しの依頼などで対象になった依存元は、LLMに判定させる
4. `assess --format json` とMCPの `assess_context` の各要素に、`impact` と同じ `version`、`reviewedVersion`、`since` を加える

## 結果

- `stale` に出る依存元を、`assess` が「変わっていない」と判定することがなくなる
- 差分が空のときに `none` で作っていた `verified` の案は、作らなくなる（互換性のない変更）
- `--all` で対象にした、版の変わっていない依存元も、gitの差分があればLLMに判定させる（今までと同じ）
