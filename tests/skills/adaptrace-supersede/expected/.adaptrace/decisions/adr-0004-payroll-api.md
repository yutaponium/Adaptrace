---
type: Decision
title: ADR-0004 給与システムへはAPIで渡す
supersedes: /decisions/adr-0003-batch.md
decision_state: accepted
satisfies: /requirements/req-1-payroll.md
depends_on: /decisions/adr-0002-db.md
created: { by: claude-code/opus-5.5, at: 2026-11-26T11:00:00+09:00 }
modified: { by: human:hayashi, at: 2026-11-26T11:10:00+09:00 }
finalized: { agreed_by: human:hayashi, agreed_at: 2026-11-24, supersedes: /decisions/adr-0003-batch.md, by: human:hayashi, at: 2026-11-26T11:10:00+09:00 }
generated: { by: claude-code/opus-5.5, at: 2026-11-26T11:00:00+09:00 }
content_sha256: { frontmatter: "v2:0d3111f4931199cc92d09f05ea13b6a4e5293a9af25759887431082b85e8024b", body: "v2:615e0a388f7edb486f790d9a581fd22bd028160756b55e617911c4cefed9f05e" }
dependency_versions:
  /decisions/adr-0002-db.md: { by: human:hayashi, at: 2026-10-21T10:00:00+09:00, of: 0d3111f4/615e0a38 }
  /requirements/req-1-payroll.md: { by: human:hayashi, at: 2026-10-20T10:00:00+09:00, of: 0d3111f4/615e0a38 }
---

# ADR-0004 給与システムへはAPIで渡す

## 決定

勤怠データを確定したときに、給与システムのAPIを呼んで渡す。

## 理由

給与システムがAPIを提供した。夜間のバッチでは、当日の修正が翌日まで給与システムに届かない。

## 検討した他の案

- バッチの回数を増やす：給与システムの負荷が大きくなる
