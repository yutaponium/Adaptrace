---
type: Change Request
title: セッションの有効期限を2時間にする
decision_state: declined
requested_by: /stakeholders/business.md
received_at: 2026-11-20T10:00:00+09:00
changes: /requirements/req-2-session-timeout.md
created: { by: human:sato, at: 2026-11-20T10:00:00+09:00 }
decisions:
  - { state: declined, agreed_by: 変更管理委員会（議長：林）, agreed_at: 2026-11-26, by: human:hayashi, at: 2026-11-26T17:01:00+09:00, content: a18ec4e1/342b534b }
modified: { by: human:hayashi, at: 2026-11-26T17:01:00+09:00 }
generated: { by: human:hayashi, at: 2026-11-26T17:00:00+09:00 }
content_sha256: { frontmatter: "v2:a18ec4e1fd84be6c85c1fdd7729ba66b5776d05543aff8b355bf103e4b1d657e", body: "v2:342b534b3bc0dc347b10b183a9d9b010193b60f3bb77efa382256baf7e74b20b" }
---

# セッションの有効期限を2時間にする

入力に時間のかかる申し込みの画面で、途中でログアウトされてしまう。操作がないまま2時間たったらログアウトするようにしたい。

## 判断

2026-11-26の変更管理委員会（議長：林）で、却下した。セキュリティ部門の基準で、有効期限は30分を超えられないため。
