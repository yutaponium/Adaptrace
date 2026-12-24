---
type: Decision
title: ADR-0003 コーディング規約
decision_state: accepted
created: { by: human:sato, at: 2026-10-03T10:00:00+09:00 }
health_kept:
  - code: orphan
    reason: 全体に共通するコーディング規約で、どの文書にも依存しない
    by: human:sato
    at: 2026-11-26T11:00:00+09:00
modified: { by: human:sato, at: 2026-11-26T11:00:00+09:00 }
finalized: { by: human:sato, at: 2026-10-03T10:00:00+09:00, migrated: true }
generated: { by: human:sato, at: 2026-10-03T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:37154ac4898cc48e751e0022b6fe49fd5b97be72e4e04bda03f763e550603f29", body: "v2:13808d16f0ed86db3567cdcec3e0a742ecc812cb4a17fa47fde29fea7c26bcbf" }
---

# ADR-0003 コーディング規約

## 決定

TypeScriptで書き、lintと整形にはBiomeを使う。すべてのリポジトリに適用する。
