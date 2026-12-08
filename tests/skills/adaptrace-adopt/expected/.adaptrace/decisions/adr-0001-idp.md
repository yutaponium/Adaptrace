---
type: Decision
title: ADR-0001 認証基盤にIdP-Xを使う
satisfies: /requirements/req-1-mfa.md
generated: { by: human:test, at: 2026-11-10T10:00:00+09:00, sha256: { frontmatter: "v1:3a2d5ce7ca0b2300889cad65db2ba11dd8d923ef155029aaf2a6dc94613ab8a0", body: "v1:24e9e556b3eb017d8c5216ebc8aa18f68ae5c0ac69e8609fe4d1d9d0bac49b8f" } }
---

# ADR-0001 認証基盤にIdP-Xを使う

## 状況

REQ-1（多要素認証）を実装するために、認証基盤を選ぶ必要がある。

## 決定

IdP-Xを使う。MFAのワンタイムコードの送信もIdP-Xに任せる。
