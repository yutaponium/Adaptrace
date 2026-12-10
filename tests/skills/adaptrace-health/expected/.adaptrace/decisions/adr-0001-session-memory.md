---
type: Decision
title: ADR-0001 セッションをアプリのメモリに保存する
state: accepted
status: deprecated
satisfies: /requirements/req-1-login.md
created: { by: human:sato, at: 2026-10-05T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
generated: { by: human:sato, at: 2026-10-05T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:ef399c497c2a251aa63ff83c8212f2c13bbaf17d65afb46caf051a4e90e69aa5", body: "v1:f957871223de5daaee5d48ff1ba461a507d54beb0eca3862c2ac5f676faf4dda" }
dependency_sha256:
  /requirements/req-1-login.md: v1:9d95b0630fe06238c5a2d6c13bc714485e56d6e9b5a34ce3bb7e5ade0f02ab65
---

# ADR-0001 セッションをアプリのメモリに保存する

## 決定

ログインのセッションを、アプリのサーバーのメモリに保存する。

## 理由

構成が単純で、最初のリリースに間に合う。
