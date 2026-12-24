---
type: Decision
title: ADR-0003 給与システムへは夜間のCSVバッチで渡す
decision_state: accepted
status: deprecated
satisfies: /requirements/req-1-payroll.md
depends_on: /decisions/adr-0002-db.md
created: { by: human:hayashi, at: 2026-10-22T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
finalized: { by: human:hayashi, at: 2026-10-22T10:00:00+09:00, migrated: true }
superseded_by: /decisions/adr-0004-payroll-api.md
generated: { by: human:hayashi, at: 2026-10-22T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:a56ae33e66b5e5855eab86243d21a1d645a2ad2e050407737485d9207c21e536", body: "v2:78143ae71a2fbc8e45975a037184597eb12101e9db3c391dc9a980a5deeebea3" }
dependency_versions:
  /decisions/adr-0002-db.md: { by: human:hayashi, at: 2026-10-21T10:00:00+09:00, of: a56ae33e/78143ae7 }
  /requirements/req-1-payroll.md: { by: human:hayashi, at: 2026-10-20T10:00:00+09:00, of: a56ae33e/78143ae7 }
---

# ADR-0003 給与システムへは夜間のCSVバッチで渡す

## 決定

毎晩2時に、前日までの勤怠データをCSVに出力し、給与システムの取り込みフォルダに置く。

## 理由

給与システムには、CSVの取り込みの機能しかない。
