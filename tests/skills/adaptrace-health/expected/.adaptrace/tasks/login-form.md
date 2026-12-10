---
type: Task
title: ログインフォームの実装
owner: kato
state: done
satisfies: /requirements/req-1-login.md
depends_on: /decisions/adr-0002-session-db.md
created: { by: human:sato, at: 2026-10-10T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
generated: { by: human:sato, at: 2026-10-10T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:fb1fcb3f8fc83bd547ead82544bb55f2c20edb3cc61e8aacd28932f59eda8721", body: "v1:f177acee0c7de4e800af55b49faac8521abae2c3db4a72c03da59ebf48670b8a" }
dependency_sha256:
  /requirements/req-1-login.md: v1:c094651f40d408eeec03fd3647f0c3bbeef0e6590c7136fc9e3d6fbcd97a7d21
---

# ログインフォームの実装

メールアドレスとパスワードの入力欄と、ログインのボタンを作る。ログインに成功したら、セッションを作る。
