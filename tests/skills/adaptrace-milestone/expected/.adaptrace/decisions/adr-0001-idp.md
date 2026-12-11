---
type: Decision
title: ADR-0001 認証基盤にIdP-Xを使う
state: accepted
satisfies: /requirements/req-1-mfa.md
created: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T00:00:00+09:00 }
generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:3a2d5ce7ca0b2300889cad65db2ba11dd8d923ef155029aaf2a6dc94613ab8a0", body: "v1:ba998fb1b6d5682061909e7d461f36742a0734174beb9cebab0a61cb7bb064d4" }
dependency_versions:
  /requirements/req-1-mfa.md: { by: human:sato, at: 2026-11-01T10:00:00+09:00, of: 3a2d5ce7/ba998fb1 }
---

# ADR-0001 認証基盤にIdP-Xを使う

IdP-Xを使う。MFAのワンタイムコードの送信もIdP-Xに任せる。
