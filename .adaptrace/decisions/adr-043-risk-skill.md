---
type: Decision
title: リスクの見直しは、skillが見直しの対象を1件ずつ示し、評価、対応策、次の見直し日を利用者と決めて記録する
decision_state: accepted
created: { by: process:git, at: 2026-11-26T19:26:25+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-26T21:20:30+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-26T21:20:30+09:00, sha256: { frontmatter: "v1:7f0b7b8ec18b480b2d705eb2be4479ce0251382a98f561ccc7de55b602ff12e6", body: "v1:2aebfc8a482fe0463ea5d832cc163ffdb73db6390473a531571299cb8748458f" } }
depends_on:
  - /decisions/adr-020-verified-review.md
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-030-weekly-skill.md
content_sha256: { frontmatter: "v2:937aa93b25dc2440617ba99d8161ac01c26f885cc14cb642643ffcf5f70cacf4", body: "v2:2aebfc8a482fe0463ea5d832cc163ffdb73db6390473a531571299cb8748458f" }
dependency_versions:
  /decisions/adr-020-verified-review.md: { by: claude-code/opus-5.5, at: 2026-11-25T20:00:00+09:00, of: 937aa93b/2aebfc8a }
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 937aa93b/2aebfc8a }
  /decisions/adr-030-weekly-skill.md: { by: claude-code/opus-5.5, at: 2026-11-26T01:45:36+09:00, of: 937aa93b/2aebfc8a }
---

# リスクの見直しは、skillが見直しの対象を1件ずつ示し、評価、対応策、次の見直し日を利用者と決めて記録する

## 決定

- リスクの見直しを支援するClaude Codeのskill `adaptrace-risk` を、`skills/` に置く
- 見直しの対象は、`stale` で示されるリスク（型がRiskなど、バンドルでリスクに使っている型）にする
  - `expired`：見直し時期（`stale_after`）を過ぎた
  - `older-than-dependency`：依存先（判断など）が、リスクより後に更新された
  - 利用者が名前を挙げたリスクも対象にする
- 1件ずつ、本文、評価のキー（発生の可能性、影響など、バンドルで使っているキー）、対象になった理由を示し、扱いを利用者と決める
  - 変更なしで続ける：`verified` に見直した人と日時を記録し、`stale_after` を次の見直し日にする。`generated` は変えない（ADR-020）
  - 評価や本文を更新する：決めたキーと本文を変え、`generated` を今の日時にし、`stale_after` を次の見直し日にする
  - 対応策のタスクを作る：利用者が題を決めたときだけ、Taskの文書を作る。担当と期日は、利用者が決めたときだけ書く。リスクを `derived_from` で指す
  - 閉じる：`state` を閉じた値にし、`stale_after` を削除する。`stale` は `state` を見ないので、残すと期限切れとして示され続けるため。依存関係は経緯として残す。依存先が後で更新されると `stale` に出るので、閉じたリスクは見直しの対象にしない
  - 顕在化した：`state` を顕在化を表す値にする。`stale_after` は、対応が終わるまで見直す日にするか、削除するかを利用者と決める。残すと、期限を過ぎたときに `stale` に出るため。対応は、変更要求や課題として人が扱う
- `state` の値と評価のキーは、バンドルの既存のリスクで使っている値とキーにそろえる。新しいキーは、利用者が決めたときだけ追加する
- 次の見直し日は、利用者が決める。既存のリスクの間隔から案を示してよい
- 書き込みは、差分を示して承認を得てから行う。リスクの文書のほかに変えてよいのは、新しく作るTaskの文書、その型の `index.md` への1行の追加、`log.md` への追加だけにする

## 理由

- 定例の準備（ADR-030）では、見直し時期を過ぎたリスクを議題として示すが、見直しそのものは手作業だった。見直しの記録（`verified`、`stale_after`）を正しく書かないと、次の定例でも期限切れとして示され続ける
- 評価のキーはプロジェクトごとに違う（PMBOKのリスク登録簿の項目も、組織で異なる）。skillはキーを固定せず、既存の書き方にそろえる
- 計算（期限切れと依存先の更新の検出）は既存の `stale` で行い、skillには手順と判断の基準だけを書く（ADR-026）

## 検討した他の案

- 閉じたリスクを `status: deprecated` にする：`deprecated` は、廃止して参照しない文書を表す。閉じたリスクは記録として残し、`state` で表す
- 対応策のタスクを、内容を推測して作る：題、担当、期日を推測で書くことになる
