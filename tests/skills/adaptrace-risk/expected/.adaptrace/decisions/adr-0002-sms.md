---
type: Decision
title: ADR-0002 SMSの送信にSMS-Gateway社を使う
decision_state: accepted
satisfies: /requirements/req-1-mfa.md
created: { by: human:hayashi, at: 2026-11-23T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T00:00:00+09:00 }
finalized: { by: human:hayashi, at: 2026-11-23T10:00:00+09:00, migrated: true }
generated: { by: human:hayashi, at: 2026-11-23T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:3176b0b8c2d15299e2dbcc36c4c8f985ed84169c8d00c26624655457add0e6d9", body: "v2:39d9ceb73d3b034a6425c78ba65d00ff23ec623006957e6e7eefe419b61c58ed" }
dependency_versions:
  /requirements/req-1-mfa.md: { by: human:sato, at: 2026-09-27T10:00:00+09:00, of: 3176b0b8/39d9ceb7 }
---

# ADR-0002 SMSの送信にSMS-Gateway社を使う

SMSの送信は、SMS-Gateway社に任せる。

直近の改定で、1通あたりの単価が8円から12円に上がった。契約は続ける。
