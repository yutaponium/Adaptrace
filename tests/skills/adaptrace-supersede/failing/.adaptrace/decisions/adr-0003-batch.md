---
type: Decision
title: ADR-0003 給与システムへはAPIで渡す
decision_state: accepted
satisfies: /requirements/req-1-payroll.md
depends_on: /decisions/adr-0002-db.md
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
finalized: { by: human:hayashi, at: 2026-10-22T10:00:00+09:00, migrated: true }
generated: { by: human:hayashi, at: 2026-10-22T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:5f475664e5e04e9504e72e6a2ce1a79f28cc11c877dd2e386d227a2f42b2e575", body: "v2:78143ae71a2fbc8e45975a037184597eb12101e9db3c391dc9a980a5deeebea3" }
---

# ADR-0003 給与システムへはAPIで渡す

## 決定

勤怠データを確定したときに、給与システムのAPIを呼ぶ。

## 理由

給与システムがAPIを提供した。
