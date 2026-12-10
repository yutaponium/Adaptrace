---
type: Task
title: ログイン画面のMFA対応
owner: tanaka
state: in_progress
due: 2026-12-15
satisfies: /requirements/req-1-mfa.md
depends_on: /decisions/adr-0001-idp.md
created: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:433e282d973350e1eaf217b4a277fcdb0cd8a872a8f014e0b5179a332bc33502", body: "v1:6d7d79502eb09d66a139c46891bccd5adb5ba1e97e9c87c5b859fef900707988" }
dependency_sha256:
  /decisions/adr-0001-idp.md: v1:e70d0e77c3993c1a8184692600109e55acee77c4c73b1395cefffb7e370cc3f0
  /requirements/req-1-mfa.md: v1:e2944c53316b9d0e3e3b17402e675e8aad47ddb47dce6e0737624878dc3770cb
---

# ログイン画面のMFA対応

ログイン画面で、メールで届いたワンタイムコードを入力できるようにする。
