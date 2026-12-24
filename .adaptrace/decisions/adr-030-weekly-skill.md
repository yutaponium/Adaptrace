---
type: Decision
title: 定例の会議の準備は、skillで状況を集めて議題の案を示し、文書は変えない
decision_state: accepted
created: { by: claude-code/opus-5.5, at: 2026-11-26T01:45:36+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/opus-5.5, at: 2026-11-26T01:45:36+09:00, migrated: true }
generated: { by: claude-code/opus-5.5, at: 2026-11-26T01:45:36+09:00, sha256: { frontmatter: "v1:0fd8f2c4bb1f4ab78eb028358af822df2f1222540a4f16feef17d04ce9c060c3", body: "v1:f1d857422962bc17cb39710dbea0214ce0e9cae606352d56ea84379cf1f5c50a" } }
depends_on:
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-029-no-git-dates.md
content_sha256: { frontmatter: "v2:2069a84271ccb986db69f5e946989573aa2739f30acaaf8b5f3fb924b8b29178", body: "v2:f1d857422962bc17cb39710dbea0214ce0e9cae606352d56ea84379cf1f5c50a" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 2069a842/f1d85742 }
  /decisions/adr-029-no-git-dates.md: { by: claude-code/opus-5.5, at: 2026-11-26T01:02:35+09:00, of: 2069a842/f1d85742 }
---

# 定例の会議の準備は、skillで状況を集めて議題の案を示し、文書は変えない

## 決定

- 定例の会議の準備を、skill `accordant-weekly` で支援する。ADR-026の使い分けに従い、CLIに新しい機能は追加しない
- 集める状況は次のとおり。どれも既存のCLIで集める
  - 期限を過ぎたタスクとマイルストーン、次の定例までに期限が来るもの（`list`）
  - 待っているタスク（`board`）
  - 見直しが必要な文書と、見直し時期（`stale_after`）を過ぎた文書（`stale`）
  - 見直し中の変更要求と、その進み具合（`progress`）、未決の変更要求、重なる変更要求（`conflicts`）
  - バンドルの問題（`validate`）
- 対象の期間は、次の定例の日を利用者に尋ねて決める。分からなければ、今日から7日後にする
- 結果は、区分ごとの表にして会話で報告する。区分ごとに、次に使うskillやコマンドを案内する
- 見つかった問題は、その場で修正しない。文書は変更しない
- 議事録の下書き（`type: Meeting`）を作るかを尋ね、承認されたら作る。依存関係のキーは付けない

## 理由

- 定例の前の確認は、毎回同じコマンドを組み合わせる作業である。skillにすると、確認のもれがなくなり、議題の形もそろう
- 定例の間隔はプロジェクトごとに違う。固定の日数より、次の定例の日で区切る方が、議題に合う
- 状況をまとめる作業と、問題を修正する作業を分けると、定例の準備が短く済む。修正するときは、見直しなら `accordant-review`、受付なら `accordant-change-request` のように、それぞれのskillを使う
- 議事録は、議題の文書が変わっても見直す必要がない。そのため、依存関係のキーは付けず、本文のリンク（参照）にとどめる

## 検討した他の案

- 毎回、議事録の下書きを作る：議事録を別の場所で作るプロジェクトでは不要になる
- 見つかった問題をその場で修正する：定例の準備が長くなり、ほかのskillと手順が重なる
- 常に7日先までを対象にする：週次でない定例に合わない
