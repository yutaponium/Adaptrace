---
type: Decision
title: ADR-0003 給与システムへは夜間のCSVバッチで渡す
state: accepted
status: deprecated
satisfies: /requirements/req-1-payroll.md
depends_on: /decisions/adr-0002-db.md
created: { by: human:hayashi, at: 2026-10-22T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
generated: { by: human:hayashi, at: 2026-10-22T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:5f475664e5e04e9504e72e6a2ce1a79f28cc11c877dd2e386d227a2f42b2e575", body: "v1:78143ae71a2fbc8e45975a037184597eb12101e9db3c391dc9a980a5deeebea3" }
dependency_versions:
  /decisions/adr-0002-db.md: { by: human:hayashi, at: 2026-10-21T10:00:00+09:00, of: 5f475664/78143ae7 }
  /requirements/req-1-payroll.md: { by: human:hayashi, at: 2026-10-20T10:00:00+09:00, of: 5f475664/78143ae7 }
---

# ADR-0003 給与システムへは夜間のCSVバッチで渡す

## 決定

毎晩2時に、前日までの勤怠データをCSVに出力し、給与システムの取り込みフォルダに置く。

## 理由

給与システムには、CSVの取り込みの機能しかない。
