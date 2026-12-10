---
type: Decision
title: ADR-0004 給与システムへはAPIで渡す
state: accepted
supersedes: /decisions/adr-0003-batch.md
satisfies: /requirements/req-1-payroll.md
depends_on: /decisions/adr-0002-db.md
generated: { by: claude-code/opus-5.5, at: 2026-11-26T11:00:00+09:00 }
dependency_sha256:
  /decisions/adr-0002-db.md: v1:f7dcc9615445a27e178acb4214901c7eb11b63611d5f8810bc67a98c9fb5b950
  /requirements/req-1-payroll.md: v1:df89aa7d8c4cc5108e99ad2a1b9983705622c42fc5fd5c12e880b72981736015
---

# ADR-0004 給与システムへはAPIで渡す

## 決定

勤怠データを確定したときに、給与システムのAPIを呼んで渡す。

## 理由

給与システムがAPIを提供した。夜間のバッチでは、当日の修正が翌日まで給与システムに届かない。

## 検討した他の案

- バッチの回数を増やす：給与システムの負荷が大きくなる
