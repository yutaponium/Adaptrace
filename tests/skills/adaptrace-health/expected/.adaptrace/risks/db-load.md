---
type: Risk
title: データベースの負荷の増加
owner: ito
probability: medium
impact: medium
created: { by: human:sato, at: 2026-10-21T10:00:00+09:00 }
derived_from: /decisions/adr-0002-session-db.md
modified: { by: adaptrace/test, at: 2026-11-26T10:00:00+09:00 }
generated: { by: human:sato, at: 2026-10-21T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:f172fe41e4654038b533e02640a33c6e793d47da6434af84072102da16da3a05", body: "v1:9d493a5f3cce05b5f529e9eb11e57f24e42951b40001a83b3bb5f1cb172df266" }
---

# データベースの負荷の増加

会員がページを開くたびに、セッションをデータベースから読む。会員のデータと同じデータベースなので、負荷が増えて、ほかの処理が遅くなるおそれがある。
