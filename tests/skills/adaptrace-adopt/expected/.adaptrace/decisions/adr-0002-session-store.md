---
type: Decision
title: ADR-0002 セッションをRedisに保存する
satisfies: /requirements/req-2-session-timeout.md
derived_from: /requirements/req-2-session-timeout.md
generated: { by: human:test, at: 2026-11-10T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:1db63da348857cc62022e432aaa55c9e0f5b850bd3b97a93ce70c23b9f887406", body: "v1:61e36f636617c934a6927f6a5b4711a044ef97c0ee4d3f105a16ac32e7193b58" }
dependency_sha256:
  /requirements/req-2-session-timeout.md: v1:4ba96185180d0410f091d66cf072de5b30f8e7803eebd9049c3c18c47b2e3b79
---

# ADR-0002 セッションをRedisに保存する

REQ-2のセッションの有効期限を管理するため、セッションはRedisに保存する。
有効期限はRedisのTTLで実現する。
