---
type: Decision
title: ADR-0002 SMSの送信にSMS-Gateway社を使う
state: accepted
satisfies: /requirements/req-1-mfa.md
created: { by: human:hayashi, at: 2026-11-23T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T00:00:00+09:00 }
generated: { by: human:hayashi, at: 2026-11-23T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:ed637da50e383abd6a77134c4cc84bf79ba6897f457ca4c93753b164859245fa", body: "v1:39d9ceb73d3b034a6425c78ba65d00ff23ec623006957e6e7eefe419b61c58ed" }
dependency_sha256:
  /requirements/req-1-mfa.md: v1:e89a698f1a3964496a9e48babfa98786e5c021885836a81aa6cf967312fdddd2
---

# ADR-0002 SMSの送信にSMS-Gateway社を使う

SMSの送信は、SMS-Gateway社に任せる。

直近の改定で、1通あたりの単価が8円から12円に上がった。契約は続ける。
