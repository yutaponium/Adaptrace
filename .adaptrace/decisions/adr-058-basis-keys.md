---
type: Decision
title: "判断と要件の根拠に `sources` も認め、根拠がないことは `derived_from: null` で示す"
decision_state: accepted
created: { by: process:git, at: 2026-11-30T18:47:09+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-30T18:51:22+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-30T18:51:22+09:00, sha256: { frontmatter: "v1:9491dc5f7fa89ca3f45c56263dff86e1003a97afda472b7060129c2cb5f26ba0", body: "v1:4da275c28344f59e9f03a2e7459fef4879c4b52833482b087f7f5fb5216a6514" } }
depends_on:
  - /decisions/adr-022-resource-freshness.md
  - /decisions/adr-049-recommended-keys.md
  - /decisions/adr-057-validate-strict.md
content_sha256: { frontmatter: "v2:0fc4a4433ebc7ed258de31a961d782851902da995ae514dd23d8e021a7729d7d", body: "v2:4da275c28344f59e9f03a2e7459fef4879c4b52833482b087f7f5fb5216a6514" }
dependency_versions:
  /decisions/adr-022-resource-freshness.md: { by: claude-code/opus-5.5, at: 2026-11-25T22:00:00+09:00, of: 0fc4a443/4da275c2 }
  /decisions/adr-049-recommended-keys.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, of: 0fc4a443/4da275c2 }
  /decisions/adr-057-validate-strict.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T18:44:09+09:00, of: 0fc4a443/4da275c2 }
---

# 判断と要件の根拠に `sources` も認め、根拠がないことは `derived_from: null` で示す

## 背景

ADR-049で、`Requirement`、`Decision`、`Acceptance` の推奨キーを、`derived_from` か `depends_on` にした。
しかし、プロジェクトの最初の判断や最上位の要件は、バンドルの中に依存先がないことが多い。
そのため、`validate --strict`（ADR-057）は、こうした文書で失敗し続ける。修正する方法もない。
実際には、こうした文書にも根拠はあることが多い。顧客のRFP、自社の提案書、RFPの前のヒアリングなどである。

## 決定

- `Requirement`、`Decision`、`Acceptance` の推奨キーの選択肢に、`sources` を加える。`sources` はOKFのキーで、もとにした資料を指す（ADR-022）
  - バンドルの中の文書（ヒアリングの `Meeting` や `Communication`、別の要件）は、これまでどおり `derived_from` か `depends_on` で指す
  - バンドルの外の資料（RFP、提案書のファイルやURL）は、`sources` で指す
- 根拠がないことは、`derived_from: null` か `depends_on: null` で示す。推奨キーを満たしたものとみなす
  - `null` と書いたものだけを認める。`~`、`Null`、`NULL`、タグの `!!null` も認める。いずれもYAMLで明示する `null` の書き方である
  - 値を書いていないキー（`derived_from:`）は、書き忘れとみなし、これまでどおり警告する
  - 区別のため、バンドルの文書はフロントマターの行を調べる。MCPの `propose_document` はJSONを受け取るので、値が `null` なら明示したものとする
  - `null` を認めるのは、`derived_from` と `depends_on` だけである。`changes` など、ほかの推奨キーは `null` でも警告する
- CLIの `new` では、`--set derived_from=null` と `--set depends_on=null` で `null` を書く。ほかの値と一緒には指定できない
- 推奨キーの警告文に、`null` で示せることを加える（`'derived_from: null' if it has none`）。MCPの `propose_document` の指示で、根拠の文書か資料を利用者に尋ね、ないと言われたら `null` にするよう伝える

## 理由

- RFPや提案書は、判断と要件の根拠として記録すべきものである。`sources` で指せば、ファイルの変更を `stale` が知らせる。RFPの改訂で見直すべき要件が分かる
- `sources` は依存関係ではない（設計原則3）。`impact` の起点にはならない。必要なら、資料を表す代わりの文書をバンドルに置き、`derived_from` でつなぐ（ADR-022）
- 根拠がないことを書けるようにすると、書き忘れと区別できる。根拠がない判断を後で探し、見直すこともできる
- 新しいキーを作らず、既存の依存関係で、キーの値として示す。スキーマが増えず、OKFの拡張も要らない。`null` の依存関係は、これまでも依存関係がないものとして読まれており、互換性を保てる
- YAMLでは、値のないキーも `null` として読まれる。書き忘れを `null` とみなすと、警告すべき文書を見逃す。そのため、書いた文字で区別する

## 検討した他の案

- 根拠がないことを示す専用のキー（`basis: none` など）：意味は明確だが、スキーマにキーが増える
- 意図して書かない推奨キーを列挙するキー（`omitted: [derived_from]` など）：時刻が分からない議事録の `occurred_at` にも使える。ただし、汎用すぎて理由が分からず、推奨キーを黙らせる手段として使われやすい
- 値のないキーも `null` として認める：書き忘れと区別できない
- 起点の文書は `--strict` で失敗にしない：何が起点かを機械的には決められない。根拠の書き忘れも見逃す

## 残る課題

- skill `adaptrace-minutes` は、会議の時刻が分からなければ `occurred_at` を書かない。この `Meeting` は `validate --strict` で警告され続ける。扱いは別に決める
- 根拠が `null` の文書を `list` で探す機能は、使われ方を見てから追加する
