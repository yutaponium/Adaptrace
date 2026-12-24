---
type: Decision
title: 同じキーに2回書いた依存先は、link --dedupeで1つにする
decision_state: accepted
depends_on:
  - /decisions/adr-090-link-remove-edit.md
  - /decisions/adr-112-time-zone.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-15T04:37:18Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-15T04:42:30Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-15T04:42:30Z }
content_sha256: { frontmatter: "v2:b1434e9550aea22581878d7b49f3d1eebd510517641da877b0c7aa0795003c40", body: "v2:5e96e9bb26daaae39699b48d238456c0babbf5128c499b77e9eaa4524a80557f" }
dependency_versions:
  /decisions/adr-090-link-remove-edit.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T08:47:46Z, of: b1434e95/5e96e9bb }
  /decisions/adr-112-time-zone.md: { by: claude-code/claude-opus-5-5, at: 2026-12-15T03:50:04Z, of: b1434e95/5e96e9bb }
---

# ADR-113: 同じキーに2回書いた依存先は、`link --dedupe` で1つにする

## 状況

- `health` は、同じキーに同じ依存先を2回以上書いた文書を、`redundant-dependency`（`via` が空）として報告する
- これまで、重複した記述を外すコマンドがなかった。`link --remove` は、その依存先を指す記述をすべて外す。`--remove` と `--add` を同じ依存先に付けると、何も変わらないとして断る
- そのため、skill「adaptrace-health」は、重複した記述を手で外し、`modified` と `content_sha256` も手で書く手順を持っていた
- ADR-112で、コマンドは今の日時を書き、前の記録より後にずらすようになった。手で書く `modified` を同じ規則に合わせるには、ずらす規則や時計のずれの許容をskillに書く必要があった
- skillのPRのレビューで、この手順に重い指摘が5回続いた。文章で規則を追加するたびに、別の場合の漏れが指摘された

## 決定

- `link` に `--dedupe <キー>=<依存先>` を加える。同じキーに2回以上書いた依存先を、最初に書いた記述だけ残して1つにする。繰り返し指定できる
- 依存関係は変わらないので、外すだけの `link`（ADR-090）と同じく、`modified` と `content_sha256` だけを書く。`generated`、`verified`、`dependency_versions`、見直しの依頼は変えない。`status: draft` の文書では、ほかの `link` と同じく `generated` を書く
- 次の場合は断る
  - 重複していない依存先（`no-duplicate-dependency`、対処は `nothing-to-do`）
  - 書かれていない依存先（`no-such-dependency`）
  - `status: deprecated` の文書
- 次の場合は使い方の誤りとする
  - 文書がなくなった依存先を指定する。1つにしてもエラーが残るので、`--remove` で外す
  - `--add` か `--remove` と同じ依存先を指定する
  - `--dedupe` だけで、`--reviewed` か `--meaning-changed` を付ける
- MCPの `propose_link` にも `dedupe` を加える
- `health` が重複を報告するときの文は、`link --dedupe` のコマンドを示す
- skill「adaptrace-health」は、重複を手で外す手順を `link --dedupe` に置き換える

## 理由

- 記録の日時の規則は、CLIだけが持つ。手で書く日時をskillの文章で合わせようとすると、規則の写しがskillに残り、漏れが出る（ADR-026）
- 重複の解消は、依存関係を変えない編集である。外すだけの `link` と同じ扱いにすると、依存元の見直しが起きない
- 最初の記述を残すと、利用者が書いた順と書き方が保たれる

## 採らなかった案

- skillに日時の規則を追記する案：レビューで指摘が収束しなかった
- 重複した記述の手での削除を、ほかのコマンドより先に行う順番の決まりにする案：既に未来の日時がある文書や、記録の新しい `generated` が残る場合を扱えない
- `link --remove` を、重複していれば1つだけ外す動作に変える案：今の `--remove` の意味（その依存先をすべて外す）が変わる

## 影響

- `link` の使い方の文、`docs/spec/schema.md` と英語版、`CHANGELOG.md` を更新する
- skill「adaptrace-health」の変更は、ADR-112のskillのPRで行う
