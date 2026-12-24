---
type: Decision
title: 見直しの実施は、skillでステップごとに判断の材料と差分を示し、利用者が決める
decision_state: accepted
created: { by: claude-code/opus-5.5, at: 2026-11-25T23:58:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/opus-5.5, at: 2026-11-25T23:58:00+09:00, migrated: true }
generated: { by: claude-code/opus-5.5, at: 2026-11-25T23:58:00+09:00, sha256: { frontmatter: "v1:eca21b20182f7c4e141bba00a2a1a4ef9da24daefc7e8fd927b79d0f3d897fbd", body: "v1:3bead129c7a307c4bc4be00256aa13bf2ce48d1ea0315feafa441feeafc1a39d" } }
depends_on:
  - /decisions/adr-018-progress.md
  - /decisions/adr-020-verified-review.md
  - /decisions/adr-026-adopt-skill.md
content_sha256: { frontmatter: "v2:5ef37d43a7236dcfe9a7312987bfa997471fb62d4e23d3b20258a4122999757c", body: "v2:3bead129c7a307c4bc4be00256aa13bf2ce48d1ea0315feafa441feeafc1a39d" }
dependency_versions:
  /decisions/adr-018-progress.md: { by: claude-code/opus-5.5, at: 2026-11-25T16:00:00+09:00, of: 5ef37d43/3bead129 }
  /decisions/adr-020-verified-review.md: { by: claude-code/opus-5.5, at: 2026-11-25T20:00:00+09:00, of: 5ef37d43/3bead129 }
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 5ef37d43/3bead129 }
---

# 見直しの実施は、skillでステップごとに判断の材料と差分を示し、利用者が決める

## 決定

- 影響を受ける文書の見直しを、skill `accordant-review` で支援する。ADR-026の使い分けに従い、CLIに新しい機能は追加しない
- 見直しのきっかけは2つ
  - 承認された変更要求：`progress` の順に見直す。最初に、起点の文書を更新し、`derived_from` に変更要求を加える
  - 内容を変えた文書：変更要求を通さない小さな変更のために、`impact --order review` の順に見直す
- `progress` のステップごとに区切って進める。ステップごとに、文書ごとの判断の材料（変更が要るか）と差分を示し、利用者の承認を得て書く。ステップの後に、続けるか中断するかを尋ねる。中断しても、次回は `progress` で続きから再開できる
- 内容を変えた文書は `generated` を、変えなかった文書は `verified` を更新する（ADR-020）。`by` は、見直しを判断した利用者にする
- すべて見直し済みになったら、変更要求の `state` を反映済みの値にすることを提案する。差分を示し、承認を得てから書く
- 変更要求を反映済みにするときは、変更要求の `generated` を変えない。反映を終えた日時は `log.md` に記録する
- 変更が要るかの判断と、書き込みの承認は、利用者が行う。「おすすめで」と任されても、書き込みの承認とはしない

## 理由

- 上流から順に見直すと、同じ文書を2回見直さずに済む。`progress` のステップは、その順番を示す
- 同じステップの文書は互いに依存しないので、まとめて判断できる。1文書ずつだと往復が増え、すべてまとめると、上流の変更を反映した後に下流を判断できない
- 見直しは時間がかかるので、途中で中断できる必要がある。`progress` は、見直しの状況をバンドルから計算するので、状態を別に持たずに再開できる
- 見直しの判断は、文書の担当者やPMの責任である。`by` に利用者を書くと、誰が判断したかが記録に残る
- 変更要求の `state` は、変更管理の記録である。反映を終えたことを、見直しの終わりと同じ時点で記録できる
- 起点の文書は `derived_from` で変更要求に依存している。変更要求の `generated` を最後に新しくすると、`stale` が起点を古いと示し、見直しを終えた直後に古い文書が出る。`state` の変更は、要求の内容の変更ではないので、`generated` を変えないことにした。PMBOKのガイドも同じ扱いに合わせた

## 検討した他の案

- 承認された変更要求だけをきっかけにする：変更要求を通さない小さな変更で、見直しの手順を使えない
- 1文書ずつ承認を得る：文書が多いと往復が増える
- すべての文書をまとめて示す：上流の変更を反映した後に、下流を判断できない
- 変更要求の `state` を変えない：反映を終えたことが記録に残らず、人が別に変える必要がある
