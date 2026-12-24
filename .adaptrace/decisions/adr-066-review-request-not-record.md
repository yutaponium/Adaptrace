---
type: Decision
title: 見直しの依頼を追加した変更は、更新漏れの検出で記録として数えない
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-12-01T23:45:06+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-01T23:45:06+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-01T23:45:06+09:00 }
verified: { by: claude-code/claude-opus-5-5, at: 2026-12-01T23:57:13+09:00, sha256: { frontmatter: "v1:0b6e36f59129919a146cb8a7b3ae08ac40ea3e168a0358da2c2e9b6718207099", body: "v1:6518bc6ffc930b2a9cd7748cac2e9a873ff40cbe42af82b8654a774498e40f5d" } }
depends_on:
  - /decisions/adr-029-no-git-dates.md
  - /decisions/adr-063-semantics.md
  - /decisions/adr-065-review-requested.md
content_sha256: { frontmatter: "v2:99f99a7cd9b6140fd256a2aee9d30974ba11cb51538ce9de2dc1ab7e73a4c301", body: "v2:6518bc6ffc930b2a9cd7748cac2e9a873ff40cbe42af82b8654a774498e40f5d" }
dependency_versions:
  /decisions/adr-029-no-git-dates.md: { by: claude-code/opus-5.5, at: 2026-11-26T01:02:35+09:00, of: 99f99a7c/6518bc6f }
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: 99f99a7c/6518bc6f }
  /decisions/adr-065-review-requested.md: { by: claude-code/claude-opus-5-5, at: 2026-12-01T22:25:39+09:00, of: 99f99a7c/6518bc6f }
---

# 見直しの依頼を追加した変更は、更新漏れの検出で記録として数えない

## 背景

ADR-065は、`validate` の `stale-generated` で、`review_requested` に新しい項目を追加した変更を「記録がある変更」とみなすと決めた。`supersede` が依存関係を付け替えた文書を、更新漏れとして警告しないためである。

ADR-065の実装のレビューで、この規則には次の問題があると分かった。

- 更新漏れの検出は、変更を新しい順にさかのぼり、記録がある変更に行き当たると止まる（ADR-029）。依頼を記録として数えると、依頼を追加した変更で止まる。そのため、それより前のコミットで、人が記録を変えずに本文を変えていても、警告しない
- 同じ変更の中で、人が本文を変えていた場合も、警告しない
- 依頼は、誰も内容を確認していないことを示す。見直しや更新の記録（`generated`、`verified`）とは意味が逆である

## 決定

- `review_requested` に項目を追加した変更は、`stale-generated` で記録として数えない。ADR-065の該当する規則を、この決定で置き換える
- その代わり、依頼を追加した変更では、Adaptraceが自動で行った変更を、内容の変更として数えない
  - 今の `stale-generated` は、本文の変更だけを数える（ADR-029）。`supersede` の付け替えは本文を変えないので、今は特別な扱いは要らない
  - ADR-063の日時の記録を実装し、依存関係のキーの変更も内容の変更として数えるようにするときは、依頼を追加した変更では、依存関係のキーを変えていても数えない。本文、`title`、`sources` の変更は、これまでどおり数える
- ADR-065のほかの決定（依頼の記録の形、済んだかの判定、`stale` での表示、`supersede` が依頼を書くこと）は変えない

## 理由

- 依頼の追加でさかのぼりを止めないので、それより前の本文の更新漏れを見逃さない
- 同じ変更で人が本文を変えた場合も、本文の変更として警告する
- 自動の付け替えを警告しないというADR-065の目的は、付け替えた部分だけを除くことで保てる

## 検討した他の案

- ADR-065のとおり、依頼の追加を記録として数える：上の見逃しが残る
- 依頼の追加を記録として数えるのは、本文を変えていない変更だけにする：同じ変更での本文の修正は警告できる。しかし、さかのぼりがそこで止まるので、それより前のコミットで本文の更新が漏れていても見逃す
- 実装と仕様だけを変え、ADRを改めない：ADR-065の本文と仕様が食い違ったままになる
