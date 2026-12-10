---
type: Decision
title: ADR-0002 セッションをデータベースに保存する
state: accepted
supersedes: /decisions/adr-0001-session-memory.md
satisfies: /requirements/req-1-login.md
created: { by: human:sato, at: 2026-10-20T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
generated: { by: human:sato, at: 2026-10-20T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:f2b62e422d7a4ce0d93700e5b3e7047bb5f73deea9e125df4a12ac89b30d88dd", body: "v1:57d0da7f9c8009951372711fa41af764d7beaf2d4e5d063c3ff0e0f12aa09b5a" }
dependency_sha256:
  /requirements/req-1-login.md: v1:c094651f40d408eeec03fd3647f0c3bbeef0e6590c7136fc9e3d6fbcd97a7d21
---

# ADR-0002 セッションをデータベースに保存する

## 決定

ログインのセッションを、会員のデータと同じデータベースのテーブルに保存する。保存期間は30日とし、期限を過ぎたセッションは毎日削除する。

## 理由

アプリのサーバーを2台にするため。メモリに保存すると、サーバーを再起動したときにログインが切れる。

## 検討した他の案

- Redisに保存する：運用するサーバーが増えるので採らなかった
