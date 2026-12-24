---
type: Decision
title: 記録の手段を review、stamp、migrate の3つにし、MCPに移行のツールを追加する
decision_state: accepted
depends_on:
  - /decisions/adr-077-review-command.md
  - /decisions/adr-076-mcp-write-tools.md
  - /decisions/adr-084-remedies.md
  - /decisions/adr-088-dependency-hash.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-10T07:18:05Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-10T07:32:59Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-10T07:32:59Z }
content_sha256: { frontmatter: "v2:f938d2102b1adc115cbe93fd14cf06e6dc7726e986f45ba8962143fc08075229", body: "v2:f54d3a12ea8a9f32be027ae1662c662484273cb59fe332fd6dc66be6bdf10666" }
dependency_versions:
  /decisions/adr-076-mcp-write-tools.md: { by: claude-code/claude-opus-5-5, at: 2026-12-07T16:50:26Z, of: f938d210/f54d3a12 }
  /decisions/adr-077-review-command.md: { by: claude-code/claude-opus-5-5, at: 2026-12-07T17:44:14Z, of: f938d210/f54d3a12 }
  /decisions/adr-084-remedies.md: { by: claude-code/claude-opus-5-5, at: 2026-12-09T05:07:18Z, of: f938d210/f54d3a12 }
  /decisions/adr-088-dependency-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z, of: f938d210/f54d3a12 }
---

# 記録の手段を review、stamp、migrate の3つにし、MCPに移行のツールを追加する

## 背景

- 2026-12-10の設計のレビューで、記録の手段が7通りあり、断る条件がそれぞれ違うと指摘された。`review`、`settle`、`stamp`、`stamp --verified`、`link --reviewed`、`migrate <文書> --by`、`migrate <文書> --reviewed` である
- `settle` は、ADR-077で `review` を追加した後も残していた。`review --because` が同じことをする
- `stamp --verified` は、見直しの記録を `review` にまとめた後も残していた。言い回しだけの本文の修正を記録するためである
- v3.0.0のリリースの後に減らすと、互換性のない変更になる
- MCPだけのクライアントは、`migrate` が要る文書を規則に合わせられない。`review` と `stamp` が断る文書から、抜け出せない

## 決定

- `settle` を削除する。`settle --because` は `review --because`、`settle --changed` は `review --meaning-changed` で置き換える
- `stamp --verified` と `stamp --ack` を削除する。見直しの記録は `review` にまとめる。言い回しだけの本文の修正は、`review`（`--meaning-changed` なし）で記録する
- `review --keep-requests` を追加する。見直しの依頼を残したまま、言い回しの修正を `verified` で記録する。`stamp --verified` でしかできなかった記録である。依頼の内容をまだ判断していない文書でも、手で修正した本文を記録できる
  - `--meaning-changed` とは一緒に使えない。依頼を残したままの意味の変更は、今までどおり `stamp` で記録する
  - `--because` とも一緒に使えない。依頼のない文書でも断る
- `stamp` は、見直しでない内容の変更を `generated` で記録するコマンドにする
- `link --remove` で `supersedes` を外せるようにする。循環依存を外すときに、`supersedes` を手で外して `stamp --verified` で記録していたためである。外すだけの `link` は `verified` を書くので、依存元は見直しの対象にならない。`supersedes` の追加は、今までどおり `supersede` だけで行う
- `migrate <文書> --by` と `--reviewed` は残す。移行と、規則に合わない文書の修正のためのコマンドである
- MCP
  - `propose_settle` を削除する
  - `propose_stamp` から `verified` と `ack` を削除する
  - `propose_review` に `keepRequests` を追加する
  - `propose_migrate` を追加する。文書を1つ受け取り、`reviewed`、`meaningChanged`、`ack` を選べる。バンドル全体の移行は、CLIだけで行う
- skill、hook、ガイド、仕様の案内を合わせる

記録の手段は、`review`（見直し）、`stamp`（見直しでない変更）、`migrate`（移行と修正）の3つになる。`link --reviewed` は依存関係の変更と一緒に書く記録なので、そのまま残す。

## 理由

- 同じ記録を書く手段が複数あると、断る条件の違いがレビューで指摘され続ける。ADR-077で、記録の方法をコマンドが文書の状態から決めるようにしたので、利用者が手段を選ぶ必要はない
- `stamp --verified` でしか書けなかった記録は2つある。依頼を残したままの言い回しの修正と、手で外した `supersedes` である。前者は `review --keep-requests`、後者は `link --remove` で書く（メンテナーの判断）
- MCPだけのクライアントでも、断られた文書を規則に合わせられる

## 検討した他の案

- `stamp --verified` を残す：記録の手段が4つのままになる
- 依頼の残る文書では、依頼を先に判断するよう案内する：判断するまで、その文書を書き換えられない

## 結果

- v3.0.0の互換性のない変更に、`settle`、`stamp --verified`、`stamp --ack`、`propose_settle`、`propose_stamp` の `verified` と `ack` の削除が加わる
- `settle` を使うスクリプトは、`review` に書き換える必要がある。CHANGELOGの更新手順に書く
