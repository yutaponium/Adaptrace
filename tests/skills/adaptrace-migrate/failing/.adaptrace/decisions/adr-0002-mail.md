---
type: Decision
title: ログインの通知をメールで送る
decision_state: accepted
derived_from: /requirements/req-1-login.md
supersedes: /decisions/adr-0001-sms.md
created: { by: human:sato, at: 2026-10-25T10:00:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-11-26T11:10:00+09:00 }
finalized: { by: human:sato, at: 2026-10-25T10:00:00+09:00, supersedes: /decisions/adr-0001-sms.md, migrated: true }
generated: { by: human:sato, at: 2026-10-25T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:c0c85a5f4ca98a7bb20584ec52a27292287c2746d28ba0d2b90373bfffa38b81", body: "v2:8e5d8e2e2b3cf74b63acd8f1de427973f39756fe4056e0170ff04c9cba2b1425" }
dependency_versions:
  /requirements/req-1-login.md: { by: human:sato, at: 2026-10-01T10:00:00+09:00, of: c0c85a5f/8e5d8e2e }
---

# ログインの通知をメールで送る

ログインの通知は、メールで送る。SMSは費用が高い。
