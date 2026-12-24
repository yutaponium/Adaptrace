---
type: Decision
title: ADR-0002 セッションをRedisに保存する
satisfies: /requirements/req-2-session-timeout.md
derived_from: /requirements/req-2-session-timeout.md
generated: { by: human:test, at: 2026-11-10T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:14290f1031aae95a5774abb814a66a192db6bd1dd95307557c300cfbae9b912b", body: "v2:61e36f636617c934a6927f6a5b4711a044ef97c0ee4d3f105a16ac32e7193b58" }
dependency_versions:
  /requirements/req-2-session-timeout.md: { by: human:test, at: 2026-11-10T10:00:00+09:00, of: 14290f10/61e36f63 }
---

# ADR-0002 セッションをRedisに保存する

REQ-2のセッションの有効期限を管理するため、セッションはRedisに保存する。
有効期限はRedisのTTLで実現する。
