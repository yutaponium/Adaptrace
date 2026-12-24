---
type: Decision
title: Backlog.mdとは形式だけ合わせる
decision_state: accepted
sources:
  - title: Backlog.md
    resource: https://github.com/MrLesk/Backlog.md
created: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, migrated: true }
generated: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
verified:
  - { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00 }
  - { by: claude-code/claude-opus-5-5, at: 2026-12-03T09:00:00+09:00, sha256: { frontmatter: "v1:486d87483ced3d3fdb96f0ea61d9096b37e6bf2d46bfa1dcec1e86d52db5a54c", body: "v1:31aab47df93e0a54d3b13e09cfd3b4a60c4b6ad1739ba7de74630f77b8714cc1" } }
content_sha256: { frontmatter: "v2:3b985baf5e35fb03ad53beaebd452ce740a93fd5815849008b56863c440fd63f", body: "v2:31aab47df93e0a54d3b13e09cfd3b4a60c4b6ad1739ba7de74630f77b8714cc1" }
---

# Backlog.mdとは形式だけ合わせる

> 注：2026-11-23に文言だけを修正した。決定の内容は変えていない。

## 決定

v0.3まではBacklog.mdをフォークも依存もせず、タスクの形式だけを合わせる。必要になったら部分的にコードを取り込む。

## 理由

- 依存したりフォークしたりすると、Backlog.mdの変更の影響を受ける
- 形式が合っていれば、v0.3の相互変換は実装できる

## 結果

コードを取り込むときは、著作権表示とライセンス（MIT）をTHIRD_PARTY_NOTICES.mdに残す。
