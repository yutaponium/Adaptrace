---
type: Decision
title: ADR-0002 SMSの送信にSMS-Gateway社を使う
state: accepted
satisfies: /requirements/req-1-mfa.md
created: { by: human:hayashi, at: 2026-11-23T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T00:00:00+09:00 }
generated: { by: human:hayashi, at: 2026-11-23T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:ed637da50e383abd6a77134c4cc84bf79ba6897f457ca4c93753b164859245fa", body: "v1:39d9ceb73d3b034a6425c78ba65d00ff23ec623006957e6e7eefe419b61c58ed" }
dependency_versions:
  /requirements/req-1-mfa.md: { by: human:sato, at: 2026-09-27T10:00:00+09:00, of: ed637da5/39d9ceb7 }
---

# ADR-0002 SMSの送信にSMS-Gateway社を使う

SMSの送信は、SMS-Gateway社に任せる。

直近の改定で、1通あたりの単価が8円から12円に上がった。契約は続ける。
