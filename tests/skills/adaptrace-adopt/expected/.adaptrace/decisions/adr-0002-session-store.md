---
type: Decision
title: ADR-0002 セッションをRedisに保存する
satisfies: /requirements/req-2-session-timeout.md
generated: { by: human:test, at: 2026-11-10T10:00:00+09:00, sha256: { frontmatter: "v1:feae808b03e0749750437e7200881c2a0c65df21d4e83ee897437c2ac32358d7", body: "v1:61e36f636617c934a6927f6a5b4711a044ef97c0ee4d3f105a16ac32e7193b58" } }
---

# ADR-0002 セッションをRedisに保存する

REQ-2のセッションの有効期限を管理するため、セッションはRedisに保存する。
有効期限はRedisのTTLで実現する。
