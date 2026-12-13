---
type: Decision
title: 新しい文書は、すべてadaptrace newで作る。newに--atを加える
state: accepted
depends_on:
  - /decisions/adr-050-new-command.md
  - /decisions/adr-063-semantics.md
  - /decisions/adr-026-adopt-skill.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T23:19:55Z }
modified: { by: claude-code/claude-opus-5-5, at: 2026-12-13T23:31:45Z }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T23:31:45Z }
content_sha256: { frontmatter: "v1:f398b688a0a5417b449092de03c2c5915c5ef3ed57059301bb913d16fcfd7614", body: "v1:72abb89fa482083ddea98a23ce976799a1aece9eff551505b35605f5cca9cff6" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: f398b688/72abb89f }
  /decisions/adr-050-new-command.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T23:56:06+09:00, of: f398b688/72abb89f }
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: f398b688/72abb89f }
---

# 新しい文書は、すべてadaptrace newで作る。newに--atを加える

## 背景

新しい文書のフロントマターを手で書くskillが6つあった。`adaptrace-adopt`、`adaptrace-change-request`、`adaptrace-minutes`、`adaptrace-risk`、`adaptrace-supersede`、`adaptrace-weekly` である。`adaptrace-record` は、すでに `new` で作っていた。

そのため、skillの共通の節に、手で作る文書の決まりが多く残っていた。`created` を手で書き、`generated` は書かずに `stamp` で記録する。`adopt` だけは、元の日時を残すために `generated` を手で書き、`migrate <文書> --by` で `content_sha256` を追加する。`content_sha256` のない文書に `stamp` すると、依存元に版が書かれる（ADR-103）。手で書くと、型やキーの書き方の誤りも、書いた後でなければ分からない。

skillが `new` を使えなかったのは、日時を指定できないためである。`new` は `created`、`modified`、`generated` を今の日時で書く。`adopt` は元のファイルの日時を残す必要がある。

## 決定

- `new` に `--at <日時>` を加える。`created`、`modified`、`generated` を、その日時で書く。指定がなければ、これまでどおり今の日時である。決まりは `stamp` などの `--at` と同じにする。UTCからの時差が要り、今より先の日時は使い方の誤りである
- 依存関係のキーは、これまでどおり `--set` で渡す。`dependency_versions` は、依存先の今の版で書く。比べるのは版で、日時ではない（ADR-101）
- skillは、新しい文書を必ず `new` で作る。`new` のプレビューで承認を得て、`--write` で作り、本文を手で書いてから `stamp` で記録する。`adaptrace-record` と同じ手順である。本文を後から書くのは、`--body-file` に渡す一時的なファイルの置き場所が、環境によって違うためである
- `adopt` は、`new --at <最初のコミットの日時> --by <最初のコミットの作者>` で作る。本文を書いた後に、`stamp --at <最後のコミットの日時> --by <最後のコミットの作者>` で `generated` を書く。コミットが1つのファイルでは、`created` と `generated` の `by` と `at` が同じになる
- そのために、`new` の後の初めての記録では、`stamp` が今の `generated` と同じ `by` と `at` を断るのは、ほかの文書がその版を `dependency_versions` に記録しているときだけにする（ADR-088）。初めての記録とは、`created`、`modified`、`generated` の `by` と `at` がすべて同じで、`verified` のない文書への記録である。`new` が書いたままの状態である。それ以外の文書では、これまでどおり断る。記録しているかは、ほかの文書の項目の `by` と `at` で調べる。断るのは、記録された版のまま内容が変わり、依存元が変更に気付けなくなるのを防ぐためである。誰も記録していない版なら、隠れる変更はない。`new` で作った直後の文書は、通常これに当たる。案の段階では、同じ日時なら `stamp` は断らないと考えていた。コードレビューで、同じ `by` と `at` は断ると分かり、この変更を加えた（メンテナーの判断）
- skillの手順と共通の節の書き換えは、別のPRで行う。skillの試験は、設計変更をまとめた後に行う（メンテナーの方針）

## 結果

- skillの共通の節から、手で作る文書の決まりを削除できる
- `adopt` が作る文書の `modified` は、これまで取り込んだときの日時とエージェントだった。この決定の後は、`stamp` が書くので、最後のコミットの日時と作者になる。最後のコミットの内容を記録した操作なので、この値でよい（メンテナーの判断）
- `adopt` は `migrate <文書> --by` を使わなくなる。`new` が `content_sha256` を書くためである
- 別のブランチで、依存元がこの文書の版を記録することがある。その後に、このブランチで同じ `by` と `at` のまま本文を記録すると、マージの後に依存元は変更に気付かない。Adaptraceはgitを読まないので（ADR-082）、この場合は検出できない。バンドル全体の `migrate` が、コミットが1つの文書に3つの同じ日時を書いた場合も、同じ条件に当たる。どちらも、今の `generated` と同じ `by` と `at` を、人が `--by` と `--at` で渡したときだけ起きる。初めての記録は、通常は文書を作った同じ作業の中で、コミットの前に行う。そのため、この危険は受け入れる

## 検討した他の案

- `new` に `--created-at` と `--created-by` を加え、`created` と `generated` を1回で書く：`stamp` で分けて書けるので、オプションを増やさない
- 本文を `--body-file` で渡し、`stamp` を省く：一時的なファイルの置き場所が環境によって違う。シェルのヒアドキュメントは、共通の節で禁じている
- MCPの `propose_document` にも `at` を加える：skillはCLIを使う（ADR-026）。必要になったら追加する
- 同じ `by` と `at` のときは、`stamp` の `--at` を1秒後にする：記録が元の日時からずれる
