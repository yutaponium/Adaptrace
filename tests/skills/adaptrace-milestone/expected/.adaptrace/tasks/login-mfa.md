---
type: Task
title: ログイン画面のMFA対応
owner: tanaka
work_state: in_progress
due: 2026-12-15
satisfies: /requirements/req-1-mfa.md
depends_on: /decisions/adr-0001-idp.md
created: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T00:00:00+09:00 }
generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:3211b920550351d5f1a32eb3f324305df1b82606ac18c164e2878e3f8ce0abf7", body: "v2:30797d4917fb0914bdd46f709dbdfb7a7950c6ba04a00659c2088922dbf86b14" }
dependency_versions:
  /decisions/adr-0001-idp.md: { by: human:sato, at: 2026-11-01T10:00:00+09:00, of: 3211b920/30797d49 }
  /requirements/req-1-mfa.md: { by: human:sato, at: 2026-11-01T10:00:00+09:00, of: 3211b920/30797d49 }
---

# ログイン画面のMFA対応

ログイン画面で、ワンタイムコードを入力できるようにする。
