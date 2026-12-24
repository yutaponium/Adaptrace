---
type: Decision
title: Taskの完了の値から、Backlog.mdの途中のステータスを常に除く
decision_state: accepted
depends_on: /decisions/adr-073-finished-states.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-04T11:08:38Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-04T11:11:48Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-04T11:11:48Z, sha256: { frontmatter: "v1:5911bee3139a265f8c543addb7aeaf07e21c6870d2561889d5818e753419f589", body: "v1:d20aac6bde97f4fe7b4af5742bf8d72627bc3acde496be90c3849c59a3d97d81" } }
content_sha256: { frontmatter: "v2:fb21659323cfc42d5c58b11dcbeb16f5f8ba8e2a421d4c9e0ee3e0e6e12550df", body: "v2:d20aac6bde97f4fe7b4af5742bf8d72627bc3acde496be90c3849c59a3d97d81" }
dependency_versions:
  /decisions/adr-073-finished-states.md: { by: claude-code/claude-opus-5-5, at: 2026-12-04T09:06:39Z, of: fb216593/d20aac6b }
---

# Taskの完了の値から、Backlog.mdの途中のステータスを常に除く

## 背景

ADR-073は、Taskの完了の値を、Backlog.mdの `config.yml` の `statuses` で調整すると決めた。最後の値は常に加える。それより前の値（途中のステータス）は、`--done` を渡さないときだけ既定から除く。

skill（`adaptrace-weekly`、`adaptrace-milestone`）の追従で、次の問題が分かった。

- skillは、Milestoneなどの完了の値を決めて `--done` で渡すことが多い。`--done` は、Task以外の型にも使う一覧である
- `--done` に `implemented` が入ると、`statuses: [To Do, Implemented, Verified]` のバンドルでも、検証待ちのTaskが完了になる。ADR-073の論点4が防ぎたかった状況である
- skillの文章で防ぐには、`config.yml` を読んで一覧から途中の値を除く手順が要る。`/code-review` の重い指摘が続き、収束しなかった
- 最後の値は `sync` と同じ規則で変換した値（`ready_for_release`）だけを加えていた。Taskを手で書き、`config.yml` の名前のまま（`Ready for Release`）にすると、完了にならない

## 決定

ADR-073の決定のうち、Taskで完了とする値の作り方を次のように改める。ほかの決定は変えない。

- `statuses` の最後より前の値は、`--done` を渡したときも、Taskの完了の値から除く。Task以外の型は、これまでどおり `--done` か既定だけで判定する
- 途中のステータスと同じ値をTaskで完了にしたいときは、`config.yml` の `statuses` を修正する
- 最後の値は、`sync` と同じ規則で変換した値に加えて、`config.yml` に書かれた名前のままの値も加える。比べるときは、これまでどおり大文字・小文字と前後の空白を区別しない

## 理由

- `--done` は、Task以外の型にも使う一覧である。Taskの進み具合の意味は、Backlog.mdで運用しているバンドルでは `config.yml` が決める。2か所で決めると、skillや利用者が、気づかずに途中のステータスを完了にしてしまう
- 最後の値を `--done` で外せないこと（ADR-073の論点3）と、同じ考え方になる。Taskで完了とする値のうち、Backlog.mdで決まる部分は、`config.yml` だけで変える
- skillは、`--done` を渡すかどうかで、Taskの判定が変わることを気にしなくてよくなる

## 検討した他の案

- ADR-073のままにして、skillの文章で途中の値を除く：手順が複雑になり、レビューが収束しなかった
- Task用の `--done` を別に追加する：オプションが増え、skillが2つの一覧を決めることになる

## 影響

- `--done` を渡したときの、`stale`、`coverage`、`board`、`estimate` のTaskの判定が変わることがある。`CHANGELOG.md` のUnreleasedに書く。ADR-073はまだリリースしていない
- skill `adaptrace-weekly` と `adaptrace-milestone` の追従は、この決定に合わせて単純にする
