---
type: Decision
title: マイルストーンの判定は、skillが残っている作業と要件を示し、扱いを利用者と決めて、マイルストーンの計画だけを変える
decision_state: accepted
created: { by: process:git, at: 2026-11-26T18:44:57+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-26T18:57:43+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-26T18:57:43+09:00, sha256: { frontmatter: "v1:3e8f11b76fc70965db92b53b5f8d7d39169b634e154c64de1f140301766fb61b", body: "v1:1f8ecb35d4712cc7cb8aaab0926e9d98237d5e009cee3263b355a1070ac5cebd" } }
depends_on:
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-040-coverage.md
  - /decisions/adr-039-change-decision-skill.md
content_sha256: { frontmatter: "v2:0667a98feb9a9a9dbf98272b98f5f76951188ea9a6e409f559006ff5cb181aab", body: "v2:1f8ecb35d4712cc7cb8aaab0926e9d98237d5e009cee3263b355a1070ac5cebd" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 0667a98f/1f8ecb35 }
  /decisions/adr-039-change-decision-skill.md: { by: claude-code/claude-opus-5-5, at: 2026-11-26T17:13:04+09:00, of: 0667a98f/1f8ecb35 }
  /decisions/adr-040-coverage.md: { by: claude-code/claude-opus-5-5, at: 2026-11-26T18:38:34+09:00, of: 0667a98f/1f8ecb35 }
---

# マイルストーンの判定は、skillが残っている作業と要件を示し、扱いを利用者と決めて、マイルストーンの計画だけを変える

## 決定

- マイルストーンの前に、達成できるかを判断する材料を示し、残っている事柄の扱いを利用者と決めるClaude Codeのskill `adaptrace-milestone` を、`skills/` に置く
- 材料は、既存のCLIで集める（ADR-026）
  - `coverage --milestone`（ADR-040）：範囲の要件の状況（`uncovered`、`open`）、終わっていない作業、マイルストーンより後の期日（`late`）
  - `conflicts`：未決の変更要求のうち、影響範囲（`requests[].reach`）が、マイルストーンの範囲か、示す要件と重なるもの
  - `stale`：範囲の文書のうち、依存先より古いもの
- 達成できるかの判断は、人が行う。skillは、材料と、項目ごとの扱いの選択肢を示す
- 項目ごとの扱いは、次から利用者と決める
  - そのままにする（リスクとして受け入れる）
  - 作業を別のマイルストーンに移す：マイルストーンの `depends_on` で待っていた作業なら、外して、移す先のマイルストーンの `depends_on` に追加する。作業の `blocks` でマイルストーンを指していた作業なら、`blocks` を移す先に付け替える。要件を満たす作業を移すと、要件の一部をこのリリースで満たさないことになるので、利用者に確認する
  - 期日を変える：マイルストーンか、作業の `due`
  - 要件を範囲から外す：マイルストーンが要件を直接 `depends_on` で指していれば、外す。顧客と合意した要件なら、変更要求として受け付けるよう案内する（skill `adaptrace-change-request`）
  - 未決の変更要求を、マイルストーンの前に判断する：skill `adaptrace-change-decision` を案内する
  - マイルストーンを終わったことにする：すべて終わっていれば、`state` を終わった値にする
- skillが書き換えるのは、マイルストーンの文書（`due`、`depends_on`、`blocks`、`state`）と、作業の文書の `due` と `blocks` と、`log.md`（行の追加だけ）にする。要件、判断、変更要求の文書は変えない。新しい文書は作らない。作業が足りない要件は、報告に書く
- 依存関係のキーや `due`、`state` だけを変えるときは、`generated` を変えない（ADR-032と同じ）
- 書き込みは、差分を示して承認を得てから行う

## 理由

- マイルストーンの判定には、要件の充足、残っている作業、未決の変更要求、古くなった文書を合わせて見る必要がある。計算はCLIにあるので、skillは組み合わせと判断の手順だけを持てばよい（ADR-026）
- マイルストーンの計画（範囲と期日）は、PMの判断で変えられる。要件の内容や範囲の縮小は、顧客との合意が要るので、変更要求の手順に任せる
- 新しいタスクを作ると、内容や担当を推測で埋めることになる。足りない作業は報告し、作るかどうかは利用者が決める

## 検討した他の案

- 達成できるかをskillが判定する：判定の基準（どの程度の遅れを許すか）はプロジェクトごとに違う。材料と選択肢を示すのにとどめる
- 足りない作業のタスクを、skillが作る：内容、担当、期日を推測で書くことになる
- 範囲から外す要件を、skillが `status: deprecated` にする：要件の廃止はマイルストーンの判断ではない。変更要求として扱う
