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
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
generated: { by: human:sato, at: 2026-10-24T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:5194738682b1fdd6a87ebb0f55615380e06de515feefa7e0ae15311429b677ae", body: "v1:4f883a082752bae11ab9f7abc316fa30042c3fd925b881a415edec551431cbf6" }
dependency_sha256:
  /decisions/adr-0002-session-db.md: v1:4ee4d3c016d2aaa3fb7b6468415cb59c8756110fbad03ea93b4ccbbc6bf8658d
  /tasks/session-table.md: v1:09b4444c5aef7b87ff3b00b4665cb9100d97bec393e2ecdbb93cfc286c4dc18c
---

# ログインの監査レポート

月ごとに、ログインの件数とセッションの件数を集計する。集計の期間は、ADR-0002で決めたセッションの保存期間（30日）に合わせる。
