---
type: Decision
title: ADR-0001 認証基盤にIdP-Xを使う
decision_state: accepted
satisfies: /requirements/req-1-mfa.md
modified: { by: adaptrace/test, at: 2026-11-24T18:00:00+09:00 }
finalized: { by: human:sato, at: 2026-11-01T10:00:00+09:00, migrated: true }
generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
verified: { by: human:sato, at: 2026-11-25T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:b69c5d3f5a528b278e40b27dbdfa1a911aebca1149060cc058c7143ce47cd6b7", body: "v2:6a39f5a521be62a0b920a73b2702258f66c9ea1976ba53c341477ce5aac022e0" }
dependency_versions:
  /requirements/req-1-mfa.md: { by: human:sato, at: 2026-11-25T10:00:00+09:00, of: b69c5d3f/6a39f5a5 }
---

# ADR-0001 認証基盤にIdP-Xを使う

IdP-Xを使う。MFAのワンタイムコードの送信もIdP-Xに任せる。IdP-Xは、メールとSMSでコードを送れる。
