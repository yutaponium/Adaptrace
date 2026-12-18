---
type: Decision
title: VS Codeの拡張機能の記録のQuick Fixのために、CLIに記録できるコマンドと内容の確認を加える
state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-12-18T17:43:00Z }
modified: { by: claude-code/claude-opus-5-5, at: 2026-12-18T18:02:41Z }
depends_on:
  - /decisions/adr-125-vscode-extension.md
  - /decisions/adr-129-spec-kit-pilot.md
  - /decisions/adr-105-write-conflict-check.md
  - /decisions/adr-078-frontmatter-by-tools.md
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-18T18:02:41Z }
content_sha256: { frontmatter: "v1:1aa30b29333ca7bdc6a80be6272c1e6d6fc655ed630000c2309d2baa0f9347b8", body: "v1:2dbde4bd9545842ccab349043c1dc24d0747e6d082be95e8ffd719c8afa9785a" }
verified: { by: claude-code/claude-opus-5-5, at: 2026-12-18T17:43:10Z }
dependency_versions:
  /decisions/adr-078-frontmatter-by-tools.md: { by: claude-code/claude-opus-5-5, at: 2026-12-07T18:41:55Z, of: 1aa30b29/2dbde4bd }
  /decisions/adr-105-write-conflict-check.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T17:21:07Z, of: 1aa30b29/2dbde4bd }
  /decisions/adr-125-vscode-extension.md: { by: claude-code/claude-opus-5-5, at: 2026-12-17T04:39:40Z, of: 1aa30b29/2dbde4bd }
  /decisions/adr-129-spec-kit-pilot.md: { by: claude-code/claude-opus-5-5, at: 2026-12-18T17:22:23Z, of: 1aa30b29/2dbde4bd }
---

# ADR-130: VS Codeの拡張機能の記録のQuick Fixのために、CLIに記録できるコマンドと内容の確認を加える

## 状況

- VS Codeの拡張機能に、記録が必要な文書（バッジ `N`、`E`）から `review` か `stamp` を実行するQuick Fixを加える（ADR-125の次の版の候補。仕様は `specs/001-vscode-record-quick-fix/`、ADR-129）
- 拡張機能は、記録が必要かを `validate` の `message` の文言で判定している。文言を変えると、拡張機能が黙って誤る。Quick Fixは書き込みにつながるので、誤りの影響がバッジより大きい
- 拡張機能は、プレビュー（`--write` なし）と書き込み（`--write`）を、別のプロセスで実行する。ADR-105の検査は1回の実行の中だけなので、その間に文書が変わっても検出できない

## 決定

- `validate --format json` の指摘に、その文書を今の状態で記録できるコマンドの一覧 `records` を加える
  - `stale-generated`：記録のある文書で本文だけが変わったなら `["review", "stamp"]`、フロントマターが変わったか記録がないなら `["stamp"]`。`review` は、記録のないフロントマターの変更（ADR-078）と、`--meaning-changed` のない記録のない文書を断るため
  - 記録のない文書の `missing-generated`：`["stamp"]`
  - 移行していないバンドルなど、どちらのコマンドも断る状態では付けない
- `review` と `stamp` の `--format json` に、読んだ文書のファイルのSHA-256（`fileSha256`）を加える。オプション `--expect-sha256 <値>` を加え、書く前のファイルのSHA-256が違えば、`changed-after-read` で断る。`stamp` は、文書が1つのときだけ受け付ける
- `info` の `features` に、`issue-records` と `expect-sha256` を加える。拡張機能は、両方があるときだけQuick Fixを出す
- 拡張機能は、利用者の選択を次のとおりコマンドにする。skill「adaptrace-review」の基準とそろえる
  - `N`、`E` の「見直しでない変更」：`stamp`
  - `E` の「見直し（意味は同じ）」：`review`
  - `E` の「見直し（意味が変わった）」：済ませる依頼があれば `review --meaning-changed --because ...`、なければ `stamp`。`review` は `--keep-requests` と `--meaning-changed` を同時に受け付けないため
  - 依頼は一覧から選ばせる。すべてなら依頼の指定なし、一部なら `--because`、なしなら `--keep-requests`。`because` のない依頼は、すべてを選んだときだけ済む
  - 見直しで、見直しの依頼の `because` にない依存先が文書の記録の後に変わっていれば（`older-than-dependency`）、その変更も見たかを確認し、依存先ごとに `--ack` を付ける（ADR-072）
- 記録する人は、拡張機能の設定 `adaptrace.actor` だけで指定する。ユーザーの設定だけで変えられるようにする（`scope: machine`）。空なら記録しない

## 理由

- 記録できるかの判定と、変更の検出は、CLIの入口の検査と同じ判定である。CLIに置けば、拡張機能は文言に依存せず、MCPやskillからも同じ判定を使える（ADR-026）
- ワークスペースの設定で記録する人を指定できると、リポジトリに置いた設定で、利用者の名前の記録が書かれうる

## 採らなかった案

- 拡張機能が `message` の文言で判定し続ける：文言の変更で誤る
- 拡張機能が、プレビューのときの内容を覚えて比べる：判定が拡張機能に入り、ほかから使えない
- 記録する人を、gitの `user.email` から決める：推測になる
- 記録のたびに記録する人を入力させる：メンテナーが設定だけにすると決めた
