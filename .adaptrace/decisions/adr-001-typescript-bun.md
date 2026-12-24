---
type: Decision
title: 実装言語にTypeScript、ランタイムにBunを使う
decision_state: accepted
sources:
  - title: Backlog.md（TypeScriptとBunで実装されている）
    resource: https://github.com/MrLesk/Backlog.md
  - title: MCPのTypeScript SDK
    resource: https://github.com/modelcontextprotocol/typescript-sdk
created: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, migrated: true }
generated: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
verified:
  - { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00 }
  - { by: claude-code/claude-opus-5-5, at: 2026-12-03T09:00:00+09:00, sha256: { frontmatter: "v1:5f98fb0995c8c94313f9203add806331480a18ab291835339ffe6481ceeef3b9", body: "v1:d896f5931f5ef35af549ef86f0f5ccafbcbf505d8a0f19f9d375e316a482d53b" } }
content_sha256: { frontmatter: "v2:a037f3096a5b3fd289435e3c08a40a9946b973209a38220db09db3b7f655334a", body: "v2:d896f5931f5ef35af549ef86f0f5ccafbcbf505d8a0f19f9d375e316a482d53b" }
---

# 実装言語にTypeScript、ランタイムにBunを使う

> 注：2026-11-23に文言だけを修正した。決定の内容は変えていない。

## 決定

実装言語はTypeScript、ランタイム・パッケージ管理・テストはBun、lintとフォーマットはBiomeを使う。

## 理由

- 形式を合わせるBacklog.mdがTypeScript（Bun）で実装されており、将来コードを取り込む場合にも移植しやすい
- MCPのTypeScript SDKが充実している
- Bunはテストランナーを備え、TypeScriptを直接実行できるので、必要なツールが少なくて済む

## 検討した他の案

Python、Go。
