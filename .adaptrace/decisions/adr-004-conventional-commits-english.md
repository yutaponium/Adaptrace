---
type: Decision
title: コミットメッセージは英語のConventional Commitsにする
decision_state: accepted
sources:
  - title: Conventional Commits
    resource: https://www.conventionalcommits.org/
created: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, migrated: true }
generated: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
verified:
  - { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00 }
  - { by: claude-code/claude-opus-5-5, at: 2026-12-03T09:00:00+09:00, sha256: { frontmatter: "v1:a0f302d162cb1505772b2210631d581953d786935d997277c7514f3d0f9d70a0", body: "v1:d0862c8f058f5b7246d4387c77f52cee1a4089fb639da3557d966fc7fc6ea2ce" } }
content_sha256: { frontmatter: "v2:856fa05f625f7f770e2d3a212468633b19b939b0bc89d7e2c0166a69ac7d08da", body: "v2:d0862c8f058f5b7246d4387c77f52cee1a4089fb639da3557d966fc7fc6ea2ce" }
---

# コミットメッセージは英語のConventional Commitsにする

> 注：2026-11-23に文言だけを修正した。決定の内容は変えていない。

## 決定

コミットメッセージとPRのタイトルは、英語のConventional Commitsにする。PRの本文は日本語でも英語でもよい。

## 理由

- 海外のコントリビューターも履歴を読める
- CHANGELOGを自動生成できる

## 検討した他の案

日本語の自由形式（メンテナーの別のプロジェクトと同じ）。
