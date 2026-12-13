---
type: Task
title: ログインの監査レポート
owner: yamada
state: to_do
due: 2026-12-19
depends_on:
  - /tasks/session-table.md
  - /decisions/adr-0002-session-db.md
created: { by: human:sato, at: 2026-10-24T10:00:00+09:00 }
health_kept:
  - code: redundant-dependency
    kind: depends_on
    to: /decisions/adr-0002-session-db.md
    reason: 本文がADR-0002の保存期間に直接触れているので、直接の依存を明示する
    by: human:sato
    at: 2026-11-26T11:00:00+09:00
modified: { by: human:sato, at: 2026-11-26T11:00:00+09:00 }
generated: { by: human:sato, at: 2026-10-24T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:5194738682b1fdd6a87ebb0f55615380e06de515feefa7e0ae15311429b677ae", body: "v1:4f883a082752bae11ab9f7abc316fa30042c3fd925b881a415edec551431cbf6" }
dependency_versions:
  /decisions/adr-0002-session-db.md: { by: human:sato, at: 2026-10-20T10:00:00+09:00, of: 51947386/4f883a08 }
  /tasks/session-table.md: { by: human:sato, at: 2026-10-22T10:00:00+09:00, of: 51947386/4f883a08 }
---

# ログインの監査レポート

月ごとに、ログインの件数とセッションの件数を集計する。集計の期間は、ADR-0002で決めたセッションの保存期間（30日）に合わせる。
