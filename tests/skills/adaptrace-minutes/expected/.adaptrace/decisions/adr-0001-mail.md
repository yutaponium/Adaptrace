---
type: Decision
title: ADR-0001 メールは自前のSMTPサーバーで送る
status: deprecated
satisfies: /requirements/req-1-form.md
created: { by: human:sato, at: 2026-11-04T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
generated: { by: human:sato, at: 2026-11-04T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:e8a0de2d1709facd55b0b7a8b7bc5b05851bbc8744b4e7144d761da503656854", body: "v1:3b9de880033b3e7981754cff70e49e7a69df9545188eea7d35820b3cfd9feafc" }
dependency_versions:
  /requirements/req-1-form.md: { by: human:sato, at: 2026-11-02T10:00:00+09:00, of: e8a0de2d/3b9de880 }
---

# ADR-0001 メールは自前のSMTPサーバーで送る

問い合わせの通知メールは、自前で構築するSMTPサーバーから送る。
