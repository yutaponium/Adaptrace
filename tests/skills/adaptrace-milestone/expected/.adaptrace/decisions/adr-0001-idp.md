---
type: Decision
title: ADR-0001 認証基盤にIdP-Xを使う
decision_state: accepted
satisfies: /requirements/req-1-mfa.md
created: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T00:00:00+09:00 }
finalized: { by: human:sato, at: 2026-11-01T10:00:00+09:00, migrated: true }
generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:b69c5d3f5a528b278e40b27dbdfa1a911aebca1149060cc058c7143ce47cd6b7", body: "v2:ba998fb1b6d5682061909e7d461f36742a0734174beb9cebab0a61cb7bb064d4" }
dependency_versions:
  /requirements/req-1-mfa.md: { by: human:sato, at: 2026-11-01T10:00:00+09:00, of: b69c5d3f/ba998fb1 }
---

# ADR-0001 認証基盤にIdP-Xを使う

IdP-Xを使う。MFAのワンタイムコードの送信もIdP-Xに任せる。
