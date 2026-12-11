---
type: Decision
title: ADR-0001 認証基盤にIdP-Xを使う
satisfies: /requirements/req-1-mfa.md
derived_from: /requirements/req-1-mfa.md
generated: { by: human:test, at: 2026-11-10T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:9899887dad2a54446a2baccc67efc80bef945703d78ebc285ef909694229ba94", body: "v1:24e9e556b3eb017d8c5216ebc8aa18f68ae5c0ac69e8609fe4d1d9d0bac49b8f" }
dependency_versions:
  /requirements/req-1-mfa.md: { by: human:test, at: 2026-11-10T10:00:00+09:00, of: 9899887d/24e9e556 }
---

# ADR-0001 認証基盤にIdP-Xを使う

## 状況

REQ-1（多要素認証）を実装するために、認証基盤を選ぶ必要がある。

## 決定

IdP-Xを使う。MFAのワンタイムコードの送信もIdP-Xに任せる。
