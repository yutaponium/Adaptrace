---
type: Decision
title: ADR-0002 セッションをデータベースに保存する
decision_state: accepted
supersedes: /decisions/adr-0001-session-memory.md
satisfies: /requirements/req-1-login.md
created: { by: human:sato, at: 2026-10-20T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
finalized: { by: human:sato, at: 2026-10-20T10:00:00+09:00, supersedes: /decisions/adr-0001-session-memory.md, migrated: true }
generated: { by: human:sato, at: 2026-10-20T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:9d40dcb6c9c06099a24462387de51d7ad39aa54fde62a416774612f7998eb754", body: "v2:57d0da7f9c8009951372711fa41af764d7beaf2d4e5d063c3ff0e0f12aa09b5a" }
dependency_versions:
  /requirements/req-1-login.md: { by: human:sato, at: 2026-10-02T10:00:00+09:00, of: 9d40dcb6/57d0da7f }
---

# ADR-0002 セッションをデータベースに保存する

## 決定

ログインのセッションを、会員のデータと同じデータベースのテーブルに保存する。保存期間は30日とし、期限を過ぎたセッションは毎日削除する。

## 理由

アプリのサーバーを2台にするため。メモリに保存すると、サーバーを再起動したときにログインが切れる。

## 検討した他の案

- Redisに保存する：運用するサーバーが増えるので採らなかった
