---
type: Risk
title: IdP-Xの契約が年単位で、乗り換えにくい
work_state: open
owner: sato
probability: 中
impact: 大
stale_after: 2026-12-24T10:00:00+09:00
depends_on: /decisions/adr-0001-idp.md
created: { by: human:sato, at: 2026-10-27T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T00:00:00+09:00 }
generated: { by: human:sato, at: 2026-10-27T10:00:00+09:00 }
verified: { by: human:hayashi, at: 2026-11-26T11:00:00+09:00 }
content_sha256: { frontmatter: "v2:3f9e8276d63baebf445b0837fd10dfdabcfd1a8af8dfce5fb9b1612a9329b754", body: "v2:7fd9e39f5d11943d5862c7e734f53886829633c73264a0dfc30e2f2caf691867" }
dependency_versions:
  /decisions/adr-0001-idp.md: { by: human:sato, at: 2026-09-27T10:00:00+09:00, of: 3f9e8276/7fd9e39f }
---

# IdP-Xの契約が年単位で、乗り換えにくい

IdP-Xに問題が起きても、契約の期間中は乗り換えにくい。

対応方針：契約の更新の3か月前に、ほかのIdPと比べる。
