---
type: Decision
title: ADR-0001 メールは自前のSMTPサーバーで送る
decision_state: accepted
satisfies: /requirements/req-1-form.md
created: { by: human:sato, at: 2026-11-04T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
finalized: { by: human:sato, at: 2026-11-04T10:00:00+09:00, migrated: true }
status: deprecated
superseded_by: /decisions/adr-0002-mail-service.md
generated: { by: human:sato, at: 2026-11-04T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:b6ea10adf0dfaf0b72c182bedc23defde68d72f5f209bb57661741a0a4345373", body: "v2:3b9de880033b3e7981754cff70e49e7a69df9545188eea7d35820b3cfd9feafc" }
dependency_versions:
  /requirements/req-1-form.md: { by: human:sato, at: 2026-11-02T10:00:00+09:00, of: b6ea10ad/3b9de880 }
---

# ADR-0001 メールは自前のSMTPサーバーで送る

問い合わせの通知メールは、自前で構築するSMTPサーバーから送る。
