---
type: Decision
title: 見直しの記録を、adaptrace review と propose_review にまとめる
decision_state: accepted
depends_on:
  - /decisions/adr-076-mcp-write-tools.md
  - /decisions/adr-072-link-and-settle.md
  - /decisions/adr-026-adopt-skill.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-07T17:44:14Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-07T17:44:14Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-07T17:44:14Z, sha256: { frontmatter: "v1:f3e968c379490b53013e298209558ea5753d2169c18382688fe0df5d388b4ce4", body: "v1:5f63978c32ba5c50f8fdbadc1ee1281c75a1074a20286b5696307b45f972695b" } }
content_sha256: { frontmatter: "v2:ad07c53884a989c1b63415405ca875d856dff399d9cfee7d03ad8b22eb29b66b", body: "v2:5f63978c32ba5c50f8fdbadc1ee1281c75a1074a20286b5696307b45f972695b" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: ad07c538/5f63978c }
  /decisions/adr-072-link-and-settle.md: { by: claude-code/claude-opus-5-5, at: 2026-12-04T03:19:37Z, of: ad07c538/5f63978c }
  /decisions/adr-076-mcp-write-tools.md: { by: claude-code/claude-opus-5-5, at: 2026-12-07T16:50:26Z, of: ad07c538/5f63978c }
---

# 見直しの記録を、`adaptrace review` と `propose_review` にまとめる

## 背景

見直しを記録する手段は、3つある。

- `stamp --verified`（MCPは `propose_stamp`）：`verified` を書く。見直しの依頼は外さない。検証のエラーがある文書は断る
- `settle`（MCPは `propose_settle`）：見直しの依頼を外し、`verified` を書く。`--changed` では `generated` を書く。下書きの文書と、依頼の後に記録のない変更がある文書（`--changed` なし）は断る
- MCPの `propose_update` の `review: true`：`verified` を書き、`review_requested` を削除できる。`resource` と `sources` のファイルのSHA-256も記録する

どれを使うかは、利用者やエージェントが文書の状態から判断している。

- 見直しの依頼があるか
- 見直しの中で本文を修正したか。修正したなら、意味が変わったか。意味が変わったなら `settle --changed`、言い回しだけなら先に `stamp --verified` を実行してから `settle` を実行する
- 下書きの文書か
- `resource` と `sources` のファイルも見直したか
- ハッシュのない依頼があるか
- 存在しない依存先があるか。この場合、言い回しだけの修正を記録する手段がない

この分岐は、12のskillの共通の書き方、MCPのツールの説明文、`assess_context` の指示、CLIのメッセージに書かれている。

ADR-076の実装で、ツールの説明文から新しいツールを案内しようとした。しかし、`/code-review` を6回実行して、毎回この分岐に関する重い指摘が出た。説明文で分岐を案内すると、案内の場所の間で食い違いが出る。そのため、見直しの手順を案内する説明文は元のままにし、この決定で扱うことにした（PR #69）。

## 決定

- 見直しの記録を、CLIの `adaptrace review` とMCPの `propose_review` にまとめる。見直した人が判断することだけを引数にし、記録の方法はコマンドが文書の状態から決める
- `adaptrace review <文書>` の引数
  - `--by`（必須）、`--at`、`--write`、`--format`
  - `--meaning-changed`：見直しで本文の意味を変えた。ない場合は、変更が要らなかったか、言い回しだけを修正した
  - `--because`：済ませる依頼を選ぶ。ない場合は、すべての依頼を済ませる
  - `--ack`：`settle` と同じ（ADR-072）
  - `--files`：`resource` と `sources` のファイルも見直した。今のSHA-256を記録する
- `propose_review` は、同じ引数に `body`（本文の修正）を加える。ADR-012に従い、ファイルには書き込まない
- 記録の方法

| 文書の状態 | `--meaning-changed` なし | `--meaning-changed` あり |
| --- | --- | --- |
| 最新の記録の後に変更がない | `verified` | 断る。意味を変えた変更がないため |
| 最新の記録の後に変更がある | `verified`（今のハッシュ） | `generated` |

- どの場合も、選んだ見直しの依頼を、同じ書き込みで外す
- 下書きの文書も記録する。`status` は変えない。承認は別の操作のままとする
- ハッシュのない依頼がある文書では、`settle` と同じく、すべての依頼をまとめて済ませる
- 存在しない依存先（`dependency-target`）がある文書も、`settle` と同じく断らない。`review` は依存関係を変えないためである
- v2.xでは、`stamp --verified`、`settle`、`propose_update` の `review: true` は、今までどおり動かす。skill、ツールの説明文、`assess_context` の指示、CLIのメッセージは、`review` を案内する
- v3.0.0では、ADR-076のとおり、`propose_update` から `review: true` と `review_requested` の変更を削除する。`settle` と `stamp --verified` は残す

## 理由

- 分岐の判断がコードの1か所になり、`bun test` で確認できる（ADR-026）
- skillの共通の書き方と、ツールの説明文が短くなる。案内の場所の間で食い違いが出にくい
- PR #69で残した3つの課題を、一度に解決できる。skillの `--changed` の案内、ファイルのSHA-256の記録、存在しない依存先がある文書の言い回しの修正である
- 下書きの文書を記録するのは、今の `propose_update` の `review: true` と同じ扱いである。見直しの記録と承認は、別の判断である
- `settle` と `stamp --verified` は、依頼の一部だけを済ませるなど、細かい操作として残す。削除すると、使っている利用者の手順が変わる

## 検討した他の案

- 今のツールの例外を減らす（`propose_stamp` でもファイルのSHA-256を記録するなど）：分岐は少し減るが残り、案内の場所の間の食い違いも残る
- 下書きの文書は、`settle` と同じく断る：見直しの依頼が付いた下書きを、承認する前に記録する手段がなくなる。今の `propose_update` の `review: true` でできることができなくなる
- v3.0.0で `settle` も削除し、`review` に一本化する：手段は1つになるが、`settle` を使う利用者の手順が変わる。v2.xの間の使われ方を見てから判断する

## 残る課題

- CLIとMCPの実装、仕様（`docs/spec/schema.md`）への反映、CHANGELOGへの記載
- skillの共通の書き方と参考訳の変更。skillの試験は、変更の内容から必要度を判断する（ADR-042）
- ツールの説明文、`assess_context` の指示、CLIのメッセージの案内の変更
