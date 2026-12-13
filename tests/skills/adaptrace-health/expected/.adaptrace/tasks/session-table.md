---
type: Task
title: セッションのテーブルの作成
owner: ito
state: done
depends_on: /decisions/adr-0002-session-db.md
created: { by: human:sato, at: 2026-10-22T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
generated: { by: human:sato, at: 2026-10-22T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:68403f5d80f2b066ceb1d98ce00809b374d1e14b92bef4fc6d29061d0f4724e1", body: "v1:8c812aebae2cd8a206fc25abd53b714b9a78721f5294ef1fd9f4775a10d08258" }
dependency_versions:
  /decisions/adr-0002-session-db.md: { by: human:sato, at: 2026-10-20T10:00:00+09:00, of: 68403f5d/8c812aeb }
---

# セッションのテーブルの作成

セッションを保存するテーブルと、期限を過ぎた行を削除する処理を作る。
