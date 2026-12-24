---
type: Decision
title: 既存の文書の本文も--body-fileで渡し、本文と記録を1回で書く
decision_state: accepted
depends_on:
  - /decisions/adr-110-new-at.md
  - /decisions/adr-105-write-conflict-check.md
  - /decisions/adr-077-review-command.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-14T23:05:14Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-14T23:23:44Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-14T23:23:44Z }
content_sha256: { frontmatter: "v2:6d124435d39134035e096e1da1b3a68d28bf47e49aedb57cb2c9aa4470361aaf", body: "v2:a5afedc2eca9e0b383223f77756338abfd5ad5bfdeacf489068d46484e32ca7f" }
dependency_versions:
  /decisions/adr-077-review-command.md: { by: claude-code/claude-opus-5-5, at: 2026-12-07T17:44:14Z, of: 6d124435/a5afedc2 }
  /decisions/adr-105-write-conflict-check.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T17:21:07Z, of: 6d124435/a5afedc2 }
  /decisions/adr-110-new-at.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T23:48:28Z, of: 6d124435/a5afedc2 }
---

# 既存の文書の本文も--body-fileで渡し、本文と記録を1回で書く

## 状況

既存の文書の本文を変えるとき、skillは本文を先に手で書き、その後に `review` か `stamp` で記録していた。記録のプレビューは、本文を書いた後でなければ実行できない。

そのため、承認のときは、実行するコマンドと記録されるもの（`generated` か `verified`、済ませる依頼）を文で示していた。12のskillに共通する節には、書いた後のプレビューを承認した内容と比べる手順を書いていた。承認されなかったときに、手で書いた本文を戻す手順も要った。

新しい文書は、ADR-110で `new --body-file` にした。プレビューが本文と記録を示し、承認したものがそのまま書かれる。

## 決定

- `review` と `stamp` に `--body-file <ファイル>` を加える。ファイルの内容を、文書の新しい本文として扱う
- `--write` を付けなければ、本文の差分と記録をプレビューする。`--write` を付けると、本文と記録を1回で書く
- 記録の方法は、その本文に手で書き換えた文書と同じに決める。`--body-file` は、本文を書く手段だけを変える
- 例外は、`content_sha256` のない文書への `stamp` で、依存元に初めての版を渡すこと（ADR-103）である。`--body-file` の本文が今の本文と違えば、渡さない。依存元はその本文を見ていないためである。手で書き換えた本文は、作者が書いたままか書き換えたものかを区別できないので、今と同じく渡す。本文が同じかは、内容のハッシュと同じく比べる
- フロントマターは、今の文書のものを使う。`---` で始まるファイルは、使い方の誤りとする
- ファイルの扱いは `new` と同じにする。`-` なら標準入力から読む。BOMを削除し、改行をLFにそろえる。フロントマターの直後に空行を置き、末尾の改行を1つにする。文書のBOMと改行の形は、フロントマターを変えるほかのコマンドと同じく保つ
- 文書の隣の `<文書のパス>.body` なら、書いた後に削除する。読んだ後にそのファイルが変わっていたら、何も書かずに断る（ADR-105）
- `stamp` で指定できる文書は1つにする
- skillは、既存の文書の本文を変えるときも `.body` に書き、プレビューで1回の承認を得てから `--write` で書く

## 理由

- 比べる手順が必要になる原因は、本文を先に書くことである。プレビューの前に本文を書かなければ、比べる手順も、戻す手順も要らない
- 計画の要約を `--write --expect` で照合する案は採らなかった。比べる作業をCLIに移すだけで、本文を先に書く流れは残るためである
- ADR-110の `new --body-file` と同じ流れになり、skillの手順がそろう

## 範囲に入れないもの

- 新しく作る文書を指す `link` を、その文書を作る前にプレビューすること。`link` は存在しない依存先を断るので、プレビューは作った後になる。この場合は、作った後のプレビューを承認した内容と比べる手順を残す
- MCPの `propose_review` と `propose_stamp`。更新案を返すだけで、ファイルを書かないためである

## 影響

- `review` と `stamp` の使い方、仕様（`docs/spec/schema.md`）、`CHANGELOG.md` を更新する
- skillの共通の節と、本文を変える手順のあるskillは、別のPRで `.body` とプレビューの1回の承認に合わせる
