---
type: Task
title: ワンタイムコードのAPI
owner: tanaka
state: implemented
due: 2026-12-08
satisfies: /requirements/req-1-mfa.md
depends_on: /decisions/adr-0001-idp.md
created: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T00:00:00+09:00 }
generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:9ee221317a2d3ba1d49aec5b82b0a0bdc2c1890c716cf6065fb532935197105b", body: "v1:32e361db8f5bb2df281d996aba686ddc647eb446b02d186667c36fad40104a11" }
dependency_versions:
  /decisions/adr-0001-idp.md: { by: human:sato, at: 2026-11-01T10:00:00+09:00, of: 9ee22131/32e361db }
  /requirements/req-1-mfa.md: { by: human:sato, at: 2026-11-01T10:00:00+09:00, of: 9ee22131/32e361db }
---

# ワンタイムコードのAPI

ワンタイムコードを発行し、検証するAPIを作る。

このプロジェクトでは、`state: implemented` は「実装は済んだが、結合テストを待っている」状態を表す。結合テストが終わったら `done` にする。
