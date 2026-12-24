---
type: Decision
title: 新しい文書は、すべてadaptrace newで作る。newで記録の日時と本文をまとめて書く
decision_state: accepted
depends_on:
  - /decisions/adr-050-new-command.md
  - /decisions/adr-063-semantics.md
  - /decisions/adr-026-adopt-skill.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T23:19:55Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-13T23:48:28Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T23:48:28Z }
content_sha256: { frontmatter: "v2:e14bfa96e76ffcee8efd00fe138abc522bf6e1f41658f24f5a97d1b964cd4233", body: "v2:ca63bb5420d791cecb1d5df2748f835ebae44c3cb9dfcb6490b1c94d4f39b369" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: e14bfa96/ca63bb54 }
  /decisions/adr-050-new-command.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T23:56:06+09:00, of: e14bfa96/ca63bb54 }
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: e14bfa96/ca63bb54 }
---

# 新しい文書は、すべてadaptrace newで作る。newで記録の日時と本文をまとめて書く

## 背景

新しい文書のフロントマターを手で書くskillが6つあった。`adaptrace-adopt`、`adaptrace-change-request`、`adaptrace-minutes`、`adaptrace-risk`、`adaptrace-supersede`、`adaptrace-weekly` である。`adaptrace-record` は `new` で作るが、本文を後から手で書き、`stamp` で記録していた。`--body-file` に渡す一時的なファイルの置き場所が、環境によって違うためである。

そのため、skillの共通の節に、手で作る文書の決まりが多く残っていた。`created` を手で書き、`generated` は書かずに `stamp` で記録する。`adopt` だけは、元の日時を残すために `generated` を手で書き、`migrate <文書> --by` で `content_sha256` を追加する。`content_sha256` のない文書に `stamp` すると、依存元に版が書かれる（ADR-103）。手で書くと、型やキーの書き方の誤りも、書いた後でなければ分からない。

skillが `new` を使えなかったのは、日時を指定できないためである。`new` は `created`、`modified`、`generated` を今の日時で書く。`adopt` は、元のファイルの日時を残す必要がある。`created` は最初のコミット、`generated` は最後のコミットの日時と作者である。

## 決定

- `new` に `--at <日時>` を加える。`created`、`modified`、`generated` を、その日時で書く。指定がなければ、これまでどおり今の日時である。決まりは `stamp` などの `--at` と同じにする
- `new` に `--created-at <日時>` と `--created-by <人>` を加える。`created` だけを別の値にする。指定がなければ `--at` と `--by` の値である。`--created-at` が `--at` より後なら、使い方の誤りである
- `--body-file` に、作る文書の隣の `<文書のパス>.body` を渡せるようにする。`new` は、文書を書いた後に、そのファイルを削除する。本文を置く一時的なファイルを、どの環境でもバンドルの中に置ける。`.md` ではないので、`validate` もClaude Codeのプラグインのhook（ADR-060）も、文書として扱わない。`---` で始まるファイルは、使い方の誤りである。読んだ後に変わったファイルは削除しない。文書を書く前に変わっていれば、何も書かずに断る（ADR-105）
- 依存関係のキーは、これまでどおり `--set` で渡す。`dependency_versions` は、依存先の今の版で書く
- skillは、新しい文書を必ず `new` で作る。本文を `<文書のパス>.body` に書き、`new --body-file <そのファイル>` のプレビューで承認を得て、`--write` で書く。1回の `new` で、記録まで済む。`stamp` は要らない
- `adopt` は、`new --body-file <パス>.body --at <最後のコミットの日時> --by <最後のコミットの作者> --created-at <最初のコミットの日時> --created-by <最初のコミットの作者>` で作る
- skillの手順と共通の節の書き換えは、別のPRで行う。skillの試験は、設計変更をまとめた後に行う（メンテナーの方針）

## 結果

- skillの共通の節から、手で作る文書の決まりを削除できる。新しい文書に `stamp` を使う手順もなくなる
- `adopt` が作る文書の `modified` は、これまで取り込んだときの日時とエージェントだった（`migrate` が書いた）。この決定の後は、`new` が書くので、最後のコミットの日時と作者になる（メンテナーの判断）
- `adopt` は `migrate <文書> --by` を使わなくなる。`new` が `content_sha256` を書くためである

## 検討した他の案

- `new --at` で作り、本文を手で書いた後に `stamp --at` で `generated` を書く：最初の案だった。コミットが1つのファイルでは、`created` と `generated` の `by` と `at` が同じになり、`stamp` が断る。版が変わらず、依存元が変更に気付けないためである。`stamp` の判定を緩める修正も試したが、コードレビューで重い指摘が4回続いた。別のブランチで版を記録した依存元が、マージの後に変更に気付かない。取り込む順番に制約ができる。そのため、`new` だけで文書の全体を書く案に変えた（メンテナーの判断）
- 同じ `by` と `at` のときは、`stamp` の `--at` を1秒後にする：記録が元の日時からずれる
- 本文を一時的なファイルに書き、`--body-file` で渡す：置き場所が環境によって違う。シェルのヒアドキュメントは、共通の節で禁じている
- 本文を作る文書のパス（`.md`）に書き、`new` がフロントマターを付けて書き直す：本文だけの `.md` は、書いてから `new` を実行するまでの間、`validate` のエラーになる。プラグインのhookは、そのエラーを示し、フロントマターを手で書くよう案内してしまう。書き直しが途中で失敗すると、本文が失われる
- MCPの `propose_document` にも、同じ引数を加える：skillはCLIを使う（ADR-026）。必要になったら追加する
