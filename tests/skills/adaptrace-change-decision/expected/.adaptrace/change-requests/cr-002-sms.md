---
type: Change Request
title: ワンタイムコードをSMSでも受け取れるようにする
decision_state: approved
requested_by: /stakeholders/business.md
received_at: 2026-11-18T09:30:00+09:00
changes: /requirements/req-1-mfa.md
created: { by: human:sato, at: 2026-11-18T09:30:00+09:00 }
decisions:
  - { state: approved, agreed_by: 変更管理委員会（議長：林）, agreed_at: 2026-11-26, by: human:hayashi, at: 2026-11-26T17:01:00+09:00, content: 22897f11/01bda8cb }
modified: { by: human:hayashi, at: 2026-11-26T17:01:00+09:00 }
generated: { by: human:hayashi, at: 2026-11-26T17:00:00+09:00 }
content_sha256: { frontmatter: "v2:22897f11d9815390f15ef52a55d70a73768782b6cde60539463fe44a3e971d2e", body: "v2:01bda8cb92c1c5cb9eb066e42ee34f8297fd11a9bda28d4356d5d1177ff5dfbb" }
---

# ワンタイムコードをSMSでも受け取れるようにする

メールが届かない会員がいるので、ワンタイムコードをSMSでも受け取れるようにしたい。

## 判断

2026-11-26の変更管理委員会（議長：林）で、承認した。メールが届かないという問い合わせが多く、IdP-XはSMSを送れるので、追加の費用が小さいため。
