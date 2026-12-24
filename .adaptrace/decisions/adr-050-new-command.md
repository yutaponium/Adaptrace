---
type: Decision
title: 新しい文書は、CLIの `new` が `propose_document` と同じ処理で作り、誤りがあれば書き込まない
decision_state: accepted
created: { by: process:git, at: 2026-11-28T23:33:12+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-28T23:56:06+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-28T23:56:06+09:00, sha256: { frontmatter: "v1:6e25bbd15177521fedcc8701970f8cf4089eab533573d978156d611630f3e0d0", body: "v1:1c59dc27f6f3c573cf1e02d4c4a210274483049ed1ae6db044a3e0d6fecaad0a" } }
depends_on:
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-049-recommended-keys.md
content_sha256: { frontmatter: "v2:2fc9003bb0628181c3f3078d91113b2530888104eefc33fc1880bcd8e4685609", body: "v2:1c59dc27f6f3c573cf1e02d4c4a210274483049ed1ae6db044a3e0d6fecaad0a" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 2fc9003b/1c59dc27 }
  /decisions/adr-049-recommended-keys.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, of: 2fc9003b/1c59dc27 }
---

# 新しい文書は、CLIの `new` が `propose_document` と同じ処理で作り、誤りがあれば書き込まない

## 決定

- CLIに `adaptrace new <パス> --type <型> --title <タイトル>` を追加する。ほかのキーは `--set key=value` で渡し、本文は `--body-file` で渡す
- MCPの `propose_document` と同じ処理で文書を作る。フロントマターの並び、`generated`、`validate` の問題、推奨キーの不足は、どちらで作っても同じになる。パスの確認の一部（シンボリックリンク、大文字・小文字の違い、今のディレクトリから見たパス）と、`--set` の値の扱いは、CLIだけで行う
- 既定では表示だけにする。`--write` で作成する。既存のファイルは上書きしない
- 作る文書によってバンドルに `validate` のエラーが出るなら、`--write` を付けても書き込まず、終了コードを1にする。ほかの文書で報告されるエラー（循環など）も含む。警告と推奨キーの不足があっても、書き込む
- `--set` の値は文字列として扱う。同じキーを繰り返すと、リストにする。`type`、`title`、`generated`、`timestamp` は、`--set` では受け付けない
- パスは `propose_document` と同じく、バンドルの中のパスとして読む。今のディレクトリから見たパスとして読み替えはしない。読み替えると、どこから実行したかで指す文書が変わるため
- `index.md` と `log.md` は変更しない。`extract --write` と同じ

## 理由

- 記録の誤りは、作るときに防ぐのがよい。LLMのエージェントを使わない利用者も、CLIで同じ確認を受けられる
- 1つの処理を共有すれば、CLIとMCPで結果が食い違わない（ADR-026）
- エラーのある文書を書き込むと、依存関係が `impact` や `stale` から漏れたまま残る。書き込まずに知らせれば、その場で修正できる
- `--set` の値をYAMLとして読むと、日付や数値の解釈が書き手の意図と違うことがある。文字列に限れば、書いたとおりに残る

## 検討した他の案

- エラーがあっても書き込み、終了コードだけで知らせる：誤った文書が残り、気づかないまま使われる
- `--set` の値をYAMLとして読む：リストを1回で書けるが、引用符の扱いを利用者が覚える必要がある。必要になったら検討する
- パスを型とタイトルから決める：日本語のタイトルからは、よいファイル名を作れない。パスは利用者が決める
- `log.md` に作成を記録する：バンドルごとに記録の決まりが違う。記録するかは利用者が決める
