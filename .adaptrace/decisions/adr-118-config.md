---
type: Decision
title: adaptrace.ymlのtimezoneは、adaptrace configで書く
decision_state: accepted
depends_on:
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-112-time-zone.md
  - /decisions/adr-115-info.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-15T12:20:31Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-15T12:24:15Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-15T12:24:15Z }
content_sha256: { frontmatter: "v2:b7b705ded4a6a25e46440edbb200b15b29c3af95c25e9be183647c3f9e6c55d5", body: "v2:694643d6bf4a760621e25732558dc827823be112702b5b20ae9d564b0bff133a" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: b7b705de/694643d6 }
  /decisions/adr-112-time-zone.md: { by: claude-code/claude-opus-5-5, at: 2026-12-15T03:50:04Z, of: b7b705de/694643d6 }
  /decisions/adr-115-info.md: { by: claude-code/claude-opus-5-5, at: 2026-12-15T06:22:44Z, of: b7b705de/694643d6 }
---

# ADR-118: adaptrace.ymlのtimezoneは、adaptrace configで書く

## 状況

- バンドルに `timezone` がないとき、skillは利用者にタイムゾーンを確認し、承認を得て `adaptrace.yml` に1行を手で書いていた
- 手で書くために、skillの共通の節に細かい決まりが要った。名前が受け付けられるかを `today --timezone` で先に確認すること、既存の `timezone` の行は置き換えること、値が空・`null`・`~` の行やキーを引用符で囲んだ行も置き換えることである。行が2つになると、`adaptrace.yml` が読めなくなり、すべてのコマンドが断る
- `info` は `--timezone` を受け付けなかった。`timezone` がないと `bundle.today` が `null` になり、skillは `today` を追加で実行していた
- どれも、同じ入力なら同じ結果になる処理である。ADR-026では、CLIに作る範囲に当たる

## 決定

- コマンド `adaptrace config [bundle] --set timezone=<名前>` と `--unset timezone` を加える。既定はプレビューで、差分を示す。`--write` で書き込む
- 書けるキーは `timezone` だけにする。`format` は、これまでどおり `migrate` が書く
- 名前は `today` と同じく、IANAの名前か `UTC` だけを受け付ける
- 既存の `timezone` の行は、値や引用符の形にかかわらず置き換える。キーの下の字下げした行も含める。なければ、`format` の行の直後に、`init` と同じコメントと一緒に追加する。`--unset` では、その行と、`init` と `config` が書くコメントを削除する
- 書いた結果を読み直し、指定した値として読めなければ断る（`invalid-config`）
- 同じ値なら書き込まず、`changed` が `false` になる。終了コードは0
- 移行前のバンドルは、`log` と同じく断る。書き込む直前に、読んだときから `adaptrace.yml` が変わっていないかを確認する（ADR-105）
- `info` に `--timezone <名前>` を加える。`adaptrace.yml` に `timezone` がないときだけ、その名前で `bundle.today` を出す。`bundle.timezone` は `adaptrace.yml` の値のままにする
- `info` の `features` に `config` を加える
- MCPのツールは作らない
- 案と名前は、メンテナーの判断である

## 理由

- `adaptrace.yml` を書く決まりをCLIが持つので、skillに置き換えの規則を書かなくてよい。名前の確認も同時に行う
- 利用者が確認したタイムゾーンを `info` に渡せば、作業の初めの確認が1回で済む
- 値を読み直して確認するので、予想しない書き方の `adaptrace.yml` でも、読めないファイルを書かない

## 採らなかった案

- `today --timezone <名前> --save`：日付を読むコマンドと、設定を書くコマンドが混ざる
- `migrate --timezone`：`migrate` はバンドル全体を書き換えるコマンドで、エージェントは実行しない決まりである
- `link`、`set`、`stamp`、`new` に `--timezone` を加える案：`adaptrace.yml` に書きやすくなれば、`Z` と `+09:00` が混ざる場面は減る。必要になったら、改めて検討する

## 影響

- `docs/spec/schema.md` と英語版、`CHANGELOG.md`、`docs/STATUS.md`、`AGENTS.md` を更新する
- skillの共通の節「Adaptraceの版」にある、`adaptrace.yml` に手で書く決まりは、別のPRで `config` を使う形に置き換える
