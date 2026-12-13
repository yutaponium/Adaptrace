---
type: Task
title: ログイン画面のMFA対応
owner: tanaka
state: in_progress
due: 2026-12-15
satisfies: /requirements/req-1-mfa.md
depends_on: /decisions/adr-0001-idp.md
generated: { by: human:sato, at: 2026-11-25T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:433e282d973350e1eaf217b4a277fcdb0cd8a872a8f014e0b5179a332bc33502", body: "v1:223eff431477a244af8526984012f61240bf5192c369bcf8d460243c1a6bea1e" }
dependency_versions:
  /decisions/adr-0001-idp.md: { by: human:sato, at: 2026-11-01T10:00:00+09:00, of: 433e282d/223eff43 }
  /requirements/req-1-mfa.md: { by: human:sato, at: 2026-11-25T10:00:00+09:00, of: 433e282d/223eff43 }
---

# ログイン画面のMFA対応

ログイン画面で、メールかSMSで届いたワンタイムコードを入力できるようにする。
