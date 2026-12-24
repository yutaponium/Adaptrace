---
type: Decision
title: エージェントが直接書いた文書は、作成の機能へ誘導し、書いた後に `validate --strict` で検出する
decision_state: accepted
created: { by: process:git, at: 2026-11-30T18:15:49+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-30T18:44:09+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-30T18:44:09+09:00, sha256: { frontmatter: "v1:87713e42afc939d80e32f5da051d5132feea230bd5fb872d7cbb3f4e697497c1", body: "v1:577c8cbc0e5199c44a469158dbd673cf9aff0eba2dcfda9f61f5b7203dac0600" } }
depends_on:
  - /decisions/adr-049-recommended-keys.md
  - /decisions/adr-050-new-command.md
content_sha256: { frontmatter: "v2:707b4df919eeb4f6c31b5161380dbba7a26f4f5ba71a27ac05bb66e1e0d8d3aa", body: "v2:577c8cbc0e5199c44a469158dbd673cf9aff0eba2dcfda9f61f5b7203dac0600" }
dependency_versions:
  /decisions/adr-049-recommended-keys.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, of: 707b4df9/577c8cbc }
  /decisions/adr-050-new-command.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T23:56:06+09:00, of: 707b4df9/577c8cbc }
---

# エージェントが直接書いた文書は、作成の機能へ誘導し、書いた後に `validate --strict` で検出する

## 背景

Claude Codeなどのエージェントは、CLIの `new` やMCPの `propose_document` を使わずに、仕様を読んでファイルを直接書くことがある。
このとき、推奨キーの不足は知らされない。`validate` は推奨キーを調べないためである（ADR-049）。
エージェントが直接書くことは、指示だけでは防げない。

## 決定

- 利用者向けのガイド `docs/guide/agents.md` を置く。内容は次のとおり
  - 利用者のリポジトリの `AGENTS.md` などに貼る文例。文書は `adaptrace new` か `propose_document` で作り、直接書いたら `validate --strict` を実行するよう指示する
  - エージェントがファイルを書いた後に `validate --strict` を実行する、ハーネスごとの設定例
  - pre-commitとCIで `validate --strict` を実行する例
  - hookからエージェントへの指示では、推奨キーの値を推測せず、利用者に確認するよう伝える。`propose_document` の指示と同じである
- `adaptrace init` は利用者の `AGENTS.md` を書き換えない（設計原則6）。文例はガイドからコピーしてもらう
- `validate --strict` を追加する
  - 型の推奨キーの不足を、`missing-recommended` の警告として示す
  - 警告が1件でもあれば、終了コードを1にする。ただし、`stale-generated-skipped` は除く。浅いcloneなど、cloneの状態についての警告で、文書を修正しても消えないためである。`log.md` の `broken-link` も除く。`log.md` は記録で、古い項目が後で削除した文書を指すことがある。記録は書き換えないので、修正できない
  - `missing-resource` は除かない。リポジトリの中のファイルが消えたことを検出するためである。リポジトリの外のファイルを指す文書は、CIで失敗する。ガイドで、参照するファイルをリポジトリの中に置くよう案内する
  - `status: draft` と `status: deprecated` の文書は、推奨キーを調べない
- MCPの `validate` に `strict` を追加する。`strict: true` で同じ警告を返す
- 既定の `validate` は変えない。ADR-049の「`validate` は調べない」は、既定の動作として維持する

## 理由

- 誘導だけでは防げないので、書いた後に検出し、エージェントに修正させる。検出は、どのハーネスで書いたファイルにも効く
- 書き込みを拒否する方式は取らない。本文の編集は正当な操作である。拒否すると、エージェントがシェルから書き込んで回避しがちである
- ADR-049で「必要になったら追加する」とした、オプションでの検査が必要になった。直接書かれた文書は、作成の機能を通らないためである
- 既定で調べると、既存のバンドルに警告が増える（ADR-049）。オプションにすれば、使う人だけが厳しくできる
- `--strict` で警告も失敗にするのは、CIとhookで漏れを止めるためである。推奨キーだけを失敗にする案は、書き間違い（`key-spelling`）の警告を見逃す
- `status: draft` の文書は書いている途中で、会議の前の `Meeting` には日時がない（ADR-052）。廃止した文書は更新しない。どちらも調べると、修正できない警告が残る

## 検討した他の案

- 推奨キーの不足をエラーにする：`--format json` の重大度（`severity`）が、オプションによって変わる。重大度は警告のまま、終了コードで止める
- 新しく追加された文書だけを調べる：gitの差分に頼ることになり、CIとhookで結果が変わる。既存の文書の不足も、`--strict` を使う人には知らせてよい
- 書き込みをhookで拒否する：上の理由で取らない
- プラグインにhookを同梱する：利用者が無効にする方法と、バンドルの場所の決め方を別に決める必要がある。先にガイドの設定例で使われ方を見る
