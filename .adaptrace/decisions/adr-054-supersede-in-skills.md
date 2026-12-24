---
type: Decision
title: '判断の置き換えでは、skillが `supersede` を使い、作業の中止は `status: deprecated` にそろえる'
decision_state: accepted
created: { by: process:git, at: 2026-11-30T01:03:19+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-30T01:31:30+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-30T01:31:30+09:00, sha256: { frontmatter: "v1:aecadb381cf57b08c291ccd2c38537f6ebdc66b0010af071616d516173e7777f", body: "v1:95e57faa7fa3149ac7114ecf97263ee424c825de0e2fdf7dcd1f324253ab1273" } }
depends_on:
  - /decisions/adr-031-minutes-skill.md
  - /decisions/adr-032-supersede-skill.md
  - /decisions/adr-053-supersede-command.md
content_sha256: { frontmatter: "v2:c2481c7f5fc6c9d3e06d7906bf95665f0c171becfe5988dc31a03ee5c8103083", body: "v2:95e57faa7fa3149ac7114ecf97263ee424c825de0e2fdf7dcd1f324253ab1273" }
dependency_versions:
  /decisions/adr-031-minutes-skill.md: { by: claude-code/opus-5.5, at: 2026-11-26T02:12:39+09:00, of: c2481c7f/95e57faa }
  /decisions/adr-032-supersede-skill.md: { by: claude-code/opus-5.5, at: 2026-11-26T02:28:47+09:00, of: c2481c7f/95e57faa }
  /decisions/adr-053-supersede-command.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T00:30:03+09:00, of: c2481c7f/95e57faa }
---

# 判断の置き換えでは、skillが `supersede` を使い、作業の中止は `status: deprecated` にそろえる

## 決定

- skill `adaptrace-supersede` と `adaptrace-minutes` は、判断の置き換えを `adaptrace supersede` で行う。付け替えは `supersede` で機械的に行い、手でフロントマターを付け替えない。付け替える文書ごとには、見直す、そのまま、中止する、外すのどれにするかを、書き込む前に決める。中止と外す変更を先に書くので、`supersede` はそれらを付け替えない
- 新しい判断が古い判断の役割を引き継げるかを、skillが参考の判断として示す。引き継ぐ要件ごとに、新しい判断の本文が満たしていると読めるかを、根拠とともに示す。満たさないと読めるときは、置き換えになっていないと伝える。決めるのは利用者である
- 判断の一部を変えるだけなら、置き換えでなく、古い判断の本文を更新し、経緯を書く
- 作業の中止は `status: deprecated` で記録する。`state` は変えない。中止した文書自身の依存関係も変えない。この決定は、skill `adaptrace-supersede` と `adaptrace-minutes` に適用する。中止を表す `state` の値があれば使うよう勧めるskill `adaptrace-health` は、別に見直す
- 利用者に確認するとき、依存関係はキーの名前でなく文で示す
- 議事録から作った文書に `status: draft` を付けるかは、議事録が確定しているかで決める。確定していると分かれば付けない。分からなければ付ける。利用者が判断を任せたときも、この基準にする。ADR-031の「任されたら付ける方を勧める」を、この決定で置き換える
- `supersede` には、手順の初めに取得した日時を `--at` で渡す。表示と書き込みの日時がそろい、同じ作業で作った文書が見直しの対象にならない
- 判断を置き換えた後に `health` は実行しない。付け替え漏れは `supersede` でなくなり、古い判断を `changes` で指す変更要求は `supersede` の一覧に出るためである

## 理由

- 依存していた文書ごとに4択を尋ねる手順は、利用者が依存関係のキーと `deprecated` の意味を理解していないと答えられない。試験でも、扱いがばらついた
- `state` の値はプロジェクトごとに決めるもので、中止を表す値は決まっていない（STATUSの未確定事項）。`status: deprecated` なら、`board`、`list`、`impact`、`stale` が中止として扱う
- 中止した文書の依存関係を残すと、何のための作業だったかが分かる。`deprecated` の文書の依存関係は、`health` も調べない
- `status: draft` は、まだ確定していない案の印である。議事録が確定していて、利用者が差分を承認して書いた文書に付けると、外す手間だけが増える。試験でも、確定済みの議事録で `draft` を勧め、書いた後に外すことになった

## 検討した他の案

- 中止を `state` の値（`cancelled` など）で記録する：`state` の値を推測で決めることになる。`board` は依存するタスクを待たせ続け、`health` も警告を出し続ける
- 中止した文書の依存関係を外す：何のための作業だったかが分からなくなる
- 判断を置き換えた後に `health` を実行し、今回の文書に関わる項目を報告する：`supersede` の一覧と重なる
