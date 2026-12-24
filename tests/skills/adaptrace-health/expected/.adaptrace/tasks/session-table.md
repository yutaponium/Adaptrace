---
type: Task
title: セッションのテーブルの作成
owner: ito
work_state: done
depends_on: /decisions/adr-0002-session-db.md
created: { by: human:sato, at: 2026-10-22T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
generated: { by: human:sato, at: 2026-10-22T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:942c985569db92e9a6d18e0b3632857b24018ef5a6a771a45fd1b3dbc83e0224", body: "v2:8c812aebae2cd8a206fc25abd53b714b9a78721f5294ef1fd9f4775a10d08258" }
dependency_versions:
  /decisions/adr-0002-session-db.md: { by: human:sato, at: 2026-10-20T10:00:00+09:00, of: 942c9855/8c812aeb }
---

# セッションのテーブルの作成

セッションを保存するテーブルと、期限を過ぎた行を削除する処理を作る。
