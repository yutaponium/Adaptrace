---
type: Decision
title: コミットメッセージは英語のConventional Commitsにする
state: accepted
sources:
  - title: Conventional Commits
    resource: https://www.conventionalcommits.org/
created: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
modified: { by: claude-code/claude-opus-5-5, at: 2026-12-03T09:00:00+09:00 }
generated: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
verified:
  - { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00 }
  - { by: claude-code/claude-opus-5-5, at: 2026-12-03T09:00:00+09:00 }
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
