---
type: Decision
title: "`stamp --backfill` に文書を指定したときは、gitで確認できない文書にも、人の確認を根拠にハッシュを追加する"
decision_state: accepted
depends_on:
  - /decisions/adr-064-content-hash.md
  - /decisions/adr-075-release-v2.md
  - /decisions/adr-063-semantics.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-08T13:44:05Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-08T14:17:17Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-08T14:17:17Z, sha256: { frontmatter: "v1:e46f209453ce0c7a4b3801b835bdbeb9c89cf2bd489b1d64bef2b59b24276293", body: "v1:2bc499ce6304ac5cefb9be1c8f2bfe674852d8b0076cbc661eb115c170fa422a" } }
content_sha256: { frontmatter: "v2:b0b160333082d5f3571c7dab5525bc993b39f23bd74365d963543073024d12ec", body: "v2:2bc499ce6304ac5cefb9be1c8f2bfe674852d8b0076cbc661eb115c170fa422a" }
dependency_versions:
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: b0b16033/2bc499ce }
  /decisions/adr-064-content-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: b0b16033/2bc499ce }
  /decisions/adr-075-release-v2.md: { by: claude-code/claude-opus-5-5, at: 2026-12-07T15:14:39Z, of: b0b16033/2bc499ce }
---

# `stamp --backfill` に文書を指定したときは、gitで確認できない文書にも、人の確認を根拠にハッシュを追加する

## 背景

v3.0.0で、`validate` のgitの検査を削除した（ADR-064、ADR-070、ADR-075）。記録にハッシュ（`sha256`）のない文書は、更新漏れを調べられないので、`missing-content-hash` で示し、`--strict` で失敗にした。

skill `adaptrace-adopt` は、既存の文書を取り込むとき、元のファイルの日時を残すために `generated` を手で書く（ADR-063）。手で書いた記録には、ハッシュがない。これまでは、取り込みをコミットした後に `stamp --backfill` でハッシュを追加していた。しかし、`stamp --backfill` はgitの履歴で「記録の後に内容が変わっていない」と確認できる文書にだけ書く。そのため、コミットするまでは、取り込んだ文書が `--strict` で失敗する。プラグインのhookは、作ったばかりの文書に `stamp` を案内するので、元の日時を今の日時で上書きするおそれもある。

## 決定

`stamp --backfill <文書>... --by <actor>` のように文書を指定したときは、gitで確認できない文書にもハッシュを追加する。根拠は、内容が記録のとおりであるという、`--by` の人の確認である。

- 対象は、指定した文書だけにする。文書を指定しない `stamp --backfill` は、これまでどおりgitで確認できる文書にだけ書く
- 人の確認を根拠にするのは、取り込みが書く文書に限る。まだコミットしていない文書、HEADの版に記録がない文書、gitのリポジトリでないときである。HEADの版に記録がある文書は、gitで確認できなければ書かない。浅いcloneでは実行しない。作業ツリーの変更も調べられず、gitが示せる変更にハッシュを付けてしまうためである
- `--by` を必須にする。`modified.by` に、確認した人が残る。`--by` は、確認した人か、記録と内容を書いた直後のエージェントである。エージェントは、自分が書いていない文書を確認したことにしない
- 最新の記録の日時（`at` の値）が、バンドルのgitの履歴（すべてのブランチ）に現れる文書には書かない。以前からある記録なので、記録のある文書を移したか、写したか、変えた文書である。ファイル名や移動の検出に頼らずに判定できる。取り込みで書く記録は、新しい記録なので、履歴に現れない。調べる範囲は、リポジトリ全体とマージのコミットである。日時の文字列だけで照合するので、同じ元のコミットから2回に分けて取り込むと、後の回の文書も除かれる。安全な側の誤りなので受け入れ、`stamp --verified` で記録する手順を案内する。`generated` の元の日時は残る
- 記録の日時と `by` は変えず、ハッシュだけを追加する
- gitで記録の後に変更が確認できた文書には、指定しても書かない。gitの証拠を、人の確認より優先する。gitのリポジトリがあるのにgitが読めないときと、リポジトリにコミットがあるのにHEADにコミットがないときは、実行しない
- 1つだけ渡した引数がディレクトリなら、これまでどおりバンドルとして扱う

メンテナーの承認：CLIに機能を追加すること、文書を指定する形にすること（2026-12-08）。

## 検討した案

- skillとhookの文言だけで対応する：CLIは変わらないが、コミットするまで `--strict` で失敗し続ける
- `stamp` に新しいオプション（`--hash-only` など）を作る：意味は明示的だが、`--backfill` と役割が近く、使い分けの説明が要る
- コミットしていない文書を、`--backfill` が自動で対象にする：誰も確認していない内容にハッシュを付けるので、記録のない変更を隠すおそれがある

## 結果

- skill `adaptrace-adopt` は、取り込んだ文書を書いた直後に `stamp --backfill <文書>... --by <actor> --write` を実行する。元の日時を残したまま、`missing-content-hash` が出なくなる
- 人の確認を根拠にするので、記録のない変更があれば、それも記録済みになる。`stamp` と同じ信頼の置き方である
