---
type: Decision
title: 変更要求の判断は、skillが変更要求の文書に記録し、次の手順と影響を受ける変更要求を示す
decision_state: accepted
created: { by: process:git, at: 2026-11-26T16:45:49+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-26T17:13:04+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-26T17:13:04+09:00, sha256: { frontmatter: "v1:bfabde3cfb62293eff2289c1090f71916b8ca8c0c3954c73b78aa2ab14c2d4e4", body: "v1:d06cba810d5e3e4a3e42c0d46529eb8419c50eb5d968ae9bb576e1bc194ef317" } }
depends_on:
  - /decisions/adr-023-changes-key.md
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-027-change-request-skill.md
  - /decisions/adr-028-review-skill.md
content_sha256: { frontmatter: "v2:5716aa6c1178574d0e7fb1cc3f0bc233af867dd9ff1be1b9d6c377a29fdcd537", body: "v2:d06cba810d5e3e4a3e42c0d46529eb8419c50eb5d968ae9bb576e1bc194ef317" }
dependency_versions:
  /decisions/adr-023-changes-key.md: { by: claude-code/opus-5.5, at: 2026-11-25T18:30:00+09:00, of: 5716aa6c/d06cba81 }
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 5716aa6c/d06cba81 }
  /decisions/adr-027-change-request-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:59:00+09:00, of: 5716aa6c/d06cba81 }
  /decisions/adr-028-review-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:58:00+09:00, of: 5716aa6c/d06cba81 }
---

# 変更要求の判断は、skillが変更要求の文書に記録し、次の手順と影響を受ける変更要求を示す

## 決定

- 変更要求の承認、却下、保留の記録を支援するClaude Codeのskill `adaptrace-change-decision` を、`skills/` に置く。判断は人が行い、skillは判断を記録する
- 1回の作業で、複数の変更要求の判断を記録できる。変更管理の会議では、複数の変更要求をまとめて判断するため
- 変更要求の文書で変えるのは、次の2つだけにする
  - `state`：判断を表す値にする。値は、バンドルの既存の変更要求で使っている値にそろえる。使っている値がなければ、`approved`、`rejected`、`deferred` を勧め、利用者の確認を得る。これらは `conflicts` が決着とみなす既定の値である。`state` の値の一覧は未確定事項なので、skillで値を固定しない
  - 本文：末尾に「判断」の見出しを追加する。判断した日、判断した人か会議、結果、理由を書く。保留なら、再検討の時期か条件も書く。利用者から聞いた内容だけを書く。会議の議事録の文書があれば、本文から参照する（依存関係にしない）
- 本文を変えたので、変更要求の `generated` を更新する。ただし、すでに変更要求を見直しの連鎖のキー（`derived_from` など）で指している文書があれば、本文も `generated` も変えず、判断の記録は `log.md` だけにする。見直しが始まった後に `generated` を新しくすると、起点が古いと示されるため（ADR-028）
- `received_at`、`changes`、`requested_by` は変えない
- ほかの文書は変えない。起点への `derived_from` の追加、影響を受ける文書の見直し、反映済みにする手順は、skill `adaptrace-review` が行う（ADR-028）
- 判断の後に、次を報告する
  - 承認した変更要求：見直しは `adaptrace-review` で進められること。目安として、見直しの順番（`impact --order review`）を示してよい
  - 影響範囲が重なっていた未決の変更要求：判断の前の `conflicts` で調べる。承認した変更要求と重なっていた未決の変更要求は、起点が変わるので、見積もりと判定をやり直す必要があること
  - 却下や保留の結果を依頼者に伝えるのは、人が行うこと。利用者が望めば、連絡の文案を会話の中で示す
- `validate` で、判断の前からあるエラーと、判断の後のエラーを比べる

## 理由

- 変更管理の流れのうち、受付（ADR-027）、協議（ADR-025）、見直し（ADR-028）はskillかCLIで支援しているが、判断の記録は手作業だった。判断の理由が残らないと、後から経緯を追えない
- 判断の記録を変更要求の文書に置けば、受け付けた依頼と、その結末を1か所で読める。新しいキー（判断の日時など）は追加しない。スキーマを変えずに済み、`state` と本文で表せるため
- 起点の更新を `adaptrace-review` に任せれば、承認から見直しの完了までの手順が1つのskillにまとまり、二重に実装しない
- 計算や判定（影響範囲、重なり）は既存のCLI（`list`、`conflicts`、`graph`、`impact`、`validate`）で行い、skillには手順と判断の基準だけを書く（ADR-026）

## 検討した他の案

- 判断ごとにDecisionの文書を作る：変更要求ごとに文書が2つになり、受け付けた依頼と結末が別の場所に分かれる。変更要求の判断は、設計の判断（ADR）ほど長く参照されない
- 判断の日時を表すキー（`decided_at` など）を追加する：スキーマの変更になる。`state` の値の一覧が未確定のうちは、キーを増やさない
- 承認したときに、起点への `derived_from` の追加までこのskillで行う：`adaptrace-review` の手順と重なる。見直しを始める時期は、承認とは別に決めることがある
