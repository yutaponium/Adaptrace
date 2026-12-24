---
type: Decision
title: ADR-0001 認証基盤にIdP-Xを使う
satisfies: /requirements/req-1-mfa.md
derived_from: /requirements/req-1-mfa.md
generated: { by: human:test, at: 2026-11-10T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:82578dfab8fa263854f63363d2344a2c10c66cad3b05620b5d9c8ffab290c214", body: "v2:24e9e556b3eb017d8c5216ebc8aa18f68ae5c0ac69e8609fe4d1d9d0bac49b8f" }
dependency_versions:
  /requirements/req-1-mfa.md: { by: human:test, at: 2026-11-10T10:00:00+09:00, of: 82578dfa/24e9e556 }
---

# ADR-0001 認証基盤にIdP-Xを使う

## 状況

REQ-1（多要素認証）を実装するために、認証基盤を選ぶ必要がある。

## 決定

IdP-Xを使う。MFAのワンタイムコードの送信もIdP-Xに任せる。
