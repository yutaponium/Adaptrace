---
type: Decision
title: ADR-0002 メールは外部のメール配信サービスで送る
decision_state: accepted
satisfies: /requirements/req-1-form.md
supersedes: /decisions/adr-0001-mail.md
derived_from: /meetings/2026-11-20-weekly.md
created: { by: claude-code/opus-5.5, at: 2026-11-26T11:01:00+09:00 }
modified: { by: human:sato, at: 2026-11-26T11:10:00+09:00 }
finalized: { agreed_by: 出席者全員, agreed_at: 2026-11-20, basis: /meetings/2026-11-20-weekly.md, supersedes: /decisions/adr-0001-mail.md, by: human:sato, at: 2026-11-26T11:10:00+09:00 }
generated: { by: claude-code/opus-5.5, at: 2026-11-26T11:01:00+09:00 }
content_sha256: { frontmatter: "v2:3afa102c596724fa14b1886ca25feda357eca8b7c227f3114dfb457ef2b27139", body: "v2:0ef6cd7561faf113f591dc1d20bc35ac1aa5c090c1a23f3b5c75c5f3b022f841" }
dependency_versions:
  /meetings/2026-11-20-weekly.md: { by: claude-code/opus-5.5, at: 2026-11-26T11:00:00+09:00, of: 3afa102c/0ef6cd75 }
  /requirements/req-1-form.md: { by: human:sato, at: 2026-11-02T10:00:00+09:00, of: 3afa102c/0ef6cd75 }
---

# ADR-0002 メールは外部のメール配信サービスで送る

自前のSMTPサーバーは運用の負担が大きいため、外部のメール配信サービスを使う。
