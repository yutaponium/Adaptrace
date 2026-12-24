---
type: Task
title: ログイン画面のMFA対応
owner: tanaka
work_state: in_progress
due: 2026-12-15
satisfies: /requirements/req-1-mfa.md
depends_on: /decisions/adr-0001-idp.md
generated: { by: human:sato, at: 2026-11-25T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:3211b920550351d5f1a32eb3f324305df1b82606ac18c164e2878e3f8ce0abf7", body: "v2:223eff431477a244af8526984012f61240bf5192c369bcf8d460243c1a6bea1e" }
dependency_versions:
  /decisions/adr-0001-idp.md: { by: human:sato, at: 2026-11-01T10:00:00+09:00, of: 3211b920/223eff43 }
  /requirements/req-1-mfa.md: { by: human:sato, at: 2026-11-25T10:00:00+09:00, of: 3211b920/223eff43 }
---

# ログイン画面のMFA対応

ログイン画面で、メールかSMSで届いたワンタイムコードを入力できるようにする。
