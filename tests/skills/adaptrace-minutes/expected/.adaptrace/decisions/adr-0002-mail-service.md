---
type: Decision
title: ADR-0002 メールは外部のメール配信サービスで送る
satisfies: /requirements/req-1-form.md
supersedes: /decisions/adr-0001-mail.md
derived_from: /meetings/2026-11-20-weekly.md
generated: { by: claude-code/opus-5.5, at: 2026-11-26T11:00:00+09:00 }
dependency_sha256:
  /requirements/req-1-form.md: v1:1c7b0e0a59901d8d13f3a260b08a759e467d4e23756e09dff001796c9cd44178
---

# ADR-0002 メールは外部のメール配信サービスで送る

自前のSMTPサーバーは運用の負担が大きいため、外部のメール配信サービスを使う。
