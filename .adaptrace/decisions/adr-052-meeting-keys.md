---
type: Decision
title: 議事録を取り込むとき、`Meeting` に会議の日時と出席者を書く。会議の前に作る下書きには書かない
decision_state: accepted
created: { by: process:git, at: 2026-11-29T02:47:43+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-29T02:58:31+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-29T02:58:31+09:00, sha256: { frontmatter: "v1:6552425e6fa6330253cb3ec68cdb89e52ebd755bc33df1430b63fff991e46af0", body: "v1:d368124b6476a40837440385626b78391160a98b9a39cb8ff86af05d596a9ba8" } }
depends_on:
  - /decisions/adr-031-minutes-skill.md
  - /decisions/adr-048-communication-type.md
  - /decisions/adr-049-recommended-keys.md
content_sha256: { frontmatter: "v2:5ac68bf5bc75c5ec274685528fe318652a0723f76681dbdb8ea8075b3efa8a22", body: "v2:d368124b6476a40837440385626b78391160a98b9a39cb8ff86af05d596a9ba8" }
dependency_versions:
  /decisions/adr-031-minutes-skill.md: { by: claude-code/opus-5.5, at: 2026-11-26T02:12:39+09:00, of: 5ac68bf5/d368124b }
  /decisions/adr-048-communication-type.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, of: 5ac68bf5/d368124b }
  /decisions/adr-049-recommended-keys.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, of: 5ac68bf5/d368124b }
---

# 議事録を取り込むとき、`Meeting` に会議の日時と出席者を書く。会議の前に作る下書きには書かない

## 決定

- skill `adaptrace-minutes` は、`Meeting` の文書に `occurred_at`（会議の始まった日時）と `participants`（出席者）を書く。議事録を新しく置くときも、既存の文書や下書きを使うときも同じ
- 議事録に時刻がなければ尋ねる。タイムゾーンは、議事録か利用者が言っていなければ、利用者に確認する
- 利用者も時刻が分からなければ、新しく作る `Meeting` には `occurred_at` を書かない。既存の `Meeting` に日付だけの `occurred_at` があれば、削除せずに残す。日付の情報を失わないためである。どちらも報告で伝える
- `participants` は、議事録の出席者にする。下書きにある招集の予定は使わない
- 会議の前に下書きを作る `adaptrace meeting --write` とskill `adaptrace-weekly` は変えない。`occurred_at` と `participants` を書かない

## 理由

- 会議の日時と出席者は、後で「いつ、誰が決めたか」をたどるための情報で、`Meeting` の推奨キーである（ADR-049）
- 会議の後に作る議事録なら、日時と出席者が分かる
- 会議の前に作る下書きでは、日時が決まっていないことが多く、分かるのは招集する予定の人だけである。それを `participants` に書くと、実際の出席者と食い違う

## 検討した他の案

- 下書きにも、招集する予定の人を `participants` に書き、議事録の取り込みで出席者に更新する：CLIの出力とskill 2つの変更になる。更新を忘れると、予定の人が出席者として残る
- 今は変えない：記録の時点で日時と出席者を書く、という一連の方針（ADR-047〜ADR-051）が、議事録だけ欠ける
