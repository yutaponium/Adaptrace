---
type: Decision
title: コントリビューションの権利処理にDCOを使う
decision_state: accepted
sources:
  - title: Developer Certificate of Origin
    resource: https://developercertificate.org/
created: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, migrated: true }
generated: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
verified:
  - { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00 }
  - { by: claude-code/claude-opus-5-5, at: 2026-12-03T09:00:00+09:00, sha256: { frontmatter: "v1:121d6f5c4515e9f3aac00b37b3eac39712121ec76892056be644c28db646b88b", body: "v1:4924bdaac06feaa51d85b1f106df7a2c90b274a51c48fa3a51bf804b86fccb37" } }
content_sha256: { frontmatter: "v2:e50571c20346950c1771da69bf47250bea9a15b6399cf8d353c22470a075cffe", body: "v2:4924bdaac06feaa51d85b1f106df7a2c90b274a51c48fa3a51bf804b86fccb37" }
---

# コントリビューションの権利処理にDCOを使う

> 注：2026-11-23に文言だけを修正した。決定の内容は変えていない。

## 決定

コントリビューションにはDCO（Developer Certificate of Origin）のSigned-off-byを付けてもらう。CLAは使わない。

## 理由

- CLAより軽く、コントリビューターの負担が小さい
- 後からライセンスや名称の扱いを決めるときに、出所の根拠になる
