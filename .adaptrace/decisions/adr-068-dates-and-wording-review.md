---
type: Decision
title: ADRに日時のキーを追加してよい。言い回しの修正は、見直しの記録と一緒に提案できる
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-12-03T01:23:01+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-03T01:59:33+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-03T01:59:33+09:00, sha256: { frontmatter: "v1:0eea3ea79cbd75619463ddbf26b366c106e6c2e38d53cefa6a487d9873c30586", body: "v1:6050e1489f7fe9bf9b6fa0dc333eeb4649575c1bd6509861a8d4f942ed4bd920" } }
depends_on:
  - /decisions/adr-029-no-git-dates.md
  - /decisions/adr-061-basis-for-old-adrs.md
  - /decisions/adr-063-semantics.md
content_sha256: { frontmatter: "v2:eb509361ef0b7d1c0bb11efca5384da25baf4ac6588bf66b3e5ed71007522f41", body: "v2:6050e1489f7fe9bf9b6fa0dc333eeb4649575c1bd6509861a8d4f942ed4bd920" }
dependency_versions:
  /decisions/adr-029-no-git-dates.md: { by: claude-code/opus-5.5, at: 2026-11-26T01:02:35+09:00, of: eb509361/6050e148 }
  /decisions/adr-061-basis-for-old-adrs.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T19:36:35+09:00, of: eb509361/6050e148 }
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: eb509361/6050e148 }
---

# ADRに日時のキーを追加してよい。言い回しの修正は、見直しの記録と一緒に提案できる

## 背景

ADR-063の日時の記録を実装した。`created` と `modified` は、すべての型の推奨キーになった。実装の中で、ADR-063が決めていない点が2つ見つかった。

1. このリポジトリのADRには、`created` と `modified` がない。`validate --strict` で67件が警告になる。ADRは記録なので、後から書き換えない決まりがある。例外は、`verified` の追加（ADR-029）と、根拠の追加（ADR-061）だけである
2. ADR-063は、`assess` の `minor`（言い回しの修正）を、`generated` ではなく `verified` を追加する案にすると決めた。MCPでは、エージェントが `propose_update` で案を作る。しかし、`propose_update` の `review: true` は本文の置き換えを受け付けず、本文を変える案では `generated` が進んでいた

## 決定

- ADRのフロントマターに、`created` と `modified` を追加してよい。ADRの書き換えには当たらない
  - このリポジトリのADRは、メンテナーの指示で `adaptrace migrate-dates --write` により移行した。`created` は文書を追加したコミットの日時、`modified` は `generated` か、それより新しい見直しの記録である（下の項目）
  - 本文、決定の内容、`generated` は変えない
- `migrate-dates` が書く `modified` は、`generated` か、それより新しい `verified` や `review_requested` の最新の項目とする。ADR-063は「`generated` と同じ値」としたが、`modified` は見直しも含む最後の変更なので、見直しの記録より古い値にしない
- MCPの `propose_update` は、`review: true` と一緒に `body` を受け付ける。意味を変えない言い回しの修正として、本文を置き換え、`verified` を追加し、`generated` は変えない。`modified` は今の日時にする
  - `review: true` と一緒に渡せるのは、これまでどおり `review_requested` の `set` と `unset` と、`body` だけである。ほかのキーは渡せない

## 理由

- 1：`created` と `modified` は、記録を補うキーで、計算に使わない。決定の内容は変わらない。`verified` の追加や根拠の追加と同じく、記録を補う操作である。移行しないと、このリポジトリでCIやhookに `--strict` を使えない
- `modified` の移行：見直しを記録した文書の `modified` が、その見直しより古いと、「最後に何かを変えた日時」という意味に反する
- 2：CLIの `assess` とMCPで、同じ判定に同じ記録が残る。`validate` の `stale-generated` も、言い回しの修正には `verified` の更新を案内している

## 検討した他の案

- 1：ADRには日時のキーを追加せず、`--strict` の警告を残す。CIとhookで `--strict` を使えない
- 2：MCPでは、`minor` も本文を変える案として `generated` を進める。CLIの `assess` とMCPで、記録が食い違う
- 2：言い回しの修正のために、新しい引数（`wording: true` など）を設ける。`review: true` と意味が重なり、使い分けが増える
