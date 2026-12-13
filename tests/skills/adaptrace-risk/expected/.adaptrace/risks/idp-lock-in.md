---
type: Risk
title: IdP-Xの契約が年単位で、乗り換えにくい
state: open
owner: sato
probability: 中
impact: 大
stale_after: 2026-12-24T10:00:00+09:00
depends_on: /decisions/adr-0001-idp.md
created: { by: human:sato, at: 2026-10-27T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T00:00:00+09:00 }
generated: { by: human:sato, at: 2026-10-27T10:00:00+09:00 }
verified: { by: human:hayashi, at: 2026-11-26T11:00:00+09:00 }
content_sha256: { frontmatter: "v1:77d6b912bbf7d0de90f0e83bc453e58787a097958cf48fa410f642292210c5fa", body: "v1:7fd9e39f5d11943d5862c7e734f53886829633c73264a0dfc30e2f2caf691867" }
dependency_versions:
  /decisions/adr-0001-idp.md: { by: human:sato, at: 2026-09-27T10:00:00+09:00, of: 77d6b912/7fd9e39f }
---

# IdP-Xの契約が年単位で、乗り換えにくい

IdP-Xに問題が起きても、契約の期間中は乗り換えにくい。

対応方針：契約の更新の3か月前に、ほかのIdPと比べる。
