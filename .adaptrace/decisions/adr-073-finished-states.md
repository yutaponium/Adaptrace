---
type: Decision
title: "完了の判定を、`stale`、`coverage`、`board`、`estimate` でそろえ、Backlog.mdのステータスを加える"
decision_state: accepted
depends_on:
  - /decisions/adr-063-semantics.md
  - /decisions/adr-011-backlog-sync.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-04T08:40:12Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-04T09:06:39Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-04T09:06:39Z, sha256: { frontmatter: "v1:3892be4f5db7afd83683795d85634c28443c0a3732979bd5fef002ac0814c331", body: "v1:8af9e63656d6c433086218cd86eeedb31de38904eaf20e5039cae5e8ba7619fa" } }
content_sha256: { frontmatter: "v2:a391c542b57ce3622389e00be8c3c95313ac5fb3109a5fb2fb2d776f17a52881", body: "v2:8af9e63656d6c433086218cd86eeedb31de38904eaf20e5039cae5e8ba7619fa" }
dependency_versions:
  /decisions/adr-011-backlog-sync.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: a391c542/8af9e636 }
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: a391c542/8af9e636 }
---

# 完了の判定を、`stale`、`coverage`、`board`、`estimate` でそろえ、Backlog.mdのステータスを加える

## 背景

ADR-063は、完了の値の既定を `done`、`closed`、`implemented` に決めた。大文字・小文字と前後の空白は区別しない。`stale` と `coverage` はこれに従い、`--done` で置き換えられる。

`board` と `estimate` は、別の判定を使っていた。

- 「終わった」値は1つだけだった。Backlog.mdの `config.yml` に `statuses` があれば、その最後の値を `sync` と同じ規則で変換した値を使う。なければ `done` を使う
- 値はそのまま比べていた。`Done` や ` closed ` は終わっていない
- `status: draft` の文書も、`state` が一致すれば終わったとみなした
- `--done` は受け付けなかった

仕様の対応表（ADR-063の4）の作業で既定にそろえようとしたところ、次の4つの論点が出た。決めずに進めると、別の食い違いができる。

1. `status: draft` の扱い。ADR-063の決定3は、`board` を「今のまま」とした
2. Backlog.mdの最後のステータスを使うのが `board` と `estimate` だけで、`stale` と `coverage` と結果が食い違う
3. `--done` で、最後のステータスを外せるか
4. 途中のステータスが既定の値と同じ場合。例えば `statuses: [To Do, Implemented, Verified]` で、`implemented` が「検証待ち」を意味する

## 決定

完了の判定を、`stale`、`coverage`、`board`、`estimate` とMCPの対応するツールで、同じ規則にする。

- 完了の値の一覧は、次の順に作る
  1. `--done`（MCPでは `done`）があれば、その値を使う。なければ既定（`done`、`closed`、`implemented`）を使う
  2. Taskでは、既定を使うとき、Backlog.mdの `config.yml` にある `statuses` のうち、最後より前の値を既定から除く（論点4）
  3. Taskでは、`config.yml` に書かれた `statuses` の最後の値を、`sync` と同じ規則で変換して加える（論点2）。`--done` を渡しても加える（論点3）。最後の値を完了にしたくなければ、`config.yml` を修正する
- Backlog.mdの `statuses` はTaskのステータスなので、2と3はTaskだけに適用する。Milestone、Risk、変更要求などは、`--done` か既定だけで判定する
- `config.yml` がないか、`statuses` が書いていなければ、Backlog.mdの値は使わない。既定のステータスの `Done` も加えない。最後のステータスが記号だけで、変換すると空になる場合も使わない。どの `state` にも一致しないためである
- `stale` と `coverage` は、`config.yml` を読めなければ警告して、Backlog.mdの値を使わずに続ける。Backlog.mdではない `backlog` ディレクトリがあっても、止まらないためである
- 比べるときは、大文字・小文字と前後の空白を区別しない（ADR-063）
- `status: draft` の文書は、`state` が完了の値でも完了にしない（論点1）。`board` の「waiting for」と、`estimate` の `reopens`・期日に響くMilestoneにも適用する。ADR-063の決定3で `board` を「今のまま」としたのは、`status: draft` の文書を列に表示するかどうかの決定として読む
- `board` と `estimate` に `--done` を、MCPの `board` と `estimate_context` に `done` を追加する。`stale` と `coverage` は、`--backlog`（既定は `backlog`）の `config.yml` を読む。`coverage` のJSONに、Taskの完了の値 `doneTasks` を加える

## 理由

- 同じTaskが、コマンドによって終わったり終わらなかったりしない
- Backlog.mdで運用しているバンドルは、`released` などの最後のステータスを、設定なしで完了として扱える。`sync` で取り込んだTaskの `state` は、この変換した値になる
- Backlog.mdで、既定の値を途中のステータスに使っている場合もある。そのバンドルでは、Taskの既定の値を終わった意味として読まない
- Backlog.mdのステータスをTask以外に広げると、閉じたRisk（`state: closed`）が、Taskのステータスの都合で完了でなくなることがある
- `--done` は、既定の値の選び直しに使う。Backlog.mdの最後のステータスは、バンドルの設定として `config.yml` で決める。2か所で同じことを決めないためである
- `status: draft` の文書は未承認なので、その作業を待っている文書が見えるべきである。`stale` と `coverage` の扱い（ADR-063）と同じになる

## 検討した他の案

- 論点2：どのコマンドもBacklog.mdの値を使わない。最後の値が `done` 以外のバンドルでは、利用者が毎回 `--done` を指定することになる
- 論点3：`--done` を渡したら、最後の値も加えない。`--done` だけで決まるが、Backlog.mdで運用しているバンドルでは、最後の値を毎回書き足すことになる
- 論点4：既定から除かず、`CHANGELOG.md` で `--done` での回避を案内する。気づかないと、検証待ちのTaskが完了扱いになる
- 論点1：`status: draft` の文書も `state` だけで判定する。未承認の作業が終わったように見え、`stale` と `coverage` と食い違う

## 影響

- `board` の「waiting for」、`estimate` の `reopens`・期日に響くMilestone、`stale` の `done`、`coverage` の結果が変わることがある。`CHANGELOG.md` に書く
- skill `adaptrace-weekly` などは、決めた完了の値を `stale` だけに渡している。`board` と `estimate` にも渡すよう追従させる。`adaptrace-risk`、`adaptrace-milestone`、`adaptrace-weekly` の「一覧が既定と同じなら `--done` を付けない」手順も、Taskの完了の値が `config.yml` で変わることに合わせて見直す。ADR-042に従い、試験の必要度を示して確認を取る
