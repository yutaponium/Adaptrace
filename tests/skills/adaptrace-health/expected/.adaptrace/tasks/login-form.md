---
type: Task
title: ログインフォームの実装
owner: kato
work_state: done
satisfies: /requirements/req-1-login.md
depends_on: /decisions/adr-0002-session-db.md
created: { by: human:sato, at: 2026-10-10T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
generated: { by: human:sato, at: 2026-10-10T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:fb1fcb3f8fc83bd547ead82544bb55f2c20edb3cc61e8aacd28932f59eda8721", body: "v2:f177acee0c7de4e800af55b49faac8521abae2c3db4a72c03da59ebf48670b8a" }
dependency_versions:
  /requirements/req-1-login.md: { by: human:sato, at: 2026-10-02T10:00:00+09:00, of: fb1fcb3f/f177acee }
---

# ログインフォームの実装

メールアドレスとパスワードの入力欄と、ログインのボタンを作る。ログインに成功したら、セッションを作る。
