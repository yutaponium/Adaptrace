---
type: Decision
title: ADR-0001 セッションをアプリのメモリに保存する
decision_state: accepted
status: deprecated
satisfies: /requirements/req-1-login.md
created: { by: human:sato, at: 2026-10-05T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
finalized: { by: human:sato, at: 2026-10-05T10:00:00+09:00, migrated: true }
superseded_by: /decisions/adr-0002-session-db.md
generated: { by: human:sato, at: 2026-10-05T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:64dc429468df6cbe5bd271c9999e586b9b25bb25f6e308b98edcd18775d38bb8", body: "v2:f957871223de5daaee5d48ff1ba461a507d54beb0eca3862c2ac5f676faf4dda" }
dependency_versions:
  /requirements/req-1-login.md: { by: human:sato, at: 2026-10-02T10:00:00+09:00, of: 64dc4294/f9578712 }
---

# ADR-0001 セッションをアプリのメモリに保存する

## 決定

ログインのセッションを、アプリのサーバーのメモリに保存する。

## 理由

構成が単純で、最初のリリースに間に合う。
