---
type: Decision
title: "`stamp --backfill` に文書を指定したときは、gitで確認できない文書にも、人の確認を根拠にハッシュを追加する"
state: accepted
depends_on:
  - /decisions/adr-064-content-hash.md
  - /decisions/adr-075-release-v2.md
  - /decisions/adr-063-semantics.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-08T13:44:05Z }
modified: { by: claude-code/claude-opus-5-5, at: 2026-12-08T13:53:14Z }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-08T13:53:14Z, sha256: { frontmatter: "v1:e46f209453ce0c7a4b3801b835bdbeb9c89cf2bd489b1d64bef2b59b24276293", body: "v1:e2225f7181196818678f890853899e5dc3f2aa66052b703e3bb66a70c067f27b" } }
---

# `stamp --backfill` に文書を指定したときは、gitで確認できない文書にも、人の確認を根拠にハッシュを追加する

## 背景

v3.0.0で、`validate` のgitの検査を削除した（ADR-064、ADR-070、ADR-075）。記録にハッシュ（`sha256`）のない文書は、更新漏れを調べられないので、`missing-content-hash` で示し、`--strict` で失敗にした。

skill `adaptrace-adopt` は、既存の文書を取り込むとき、元のファイルの日時を残すために `generated` を手で書く（ADR-063）。手で書いた記録には、ハッシュがない。これまでは、取り込みをコミットした後に `stamp --backfill` でハッシュを追加していた。しかし、`stamp --backfill` はgitの履歴で「記録の後に内容が変わっていない」と確認できる文書にだけ書く。そのため、コミットするまでは、取り込んだ文書が `--strict` で失敗する。プラグインのhookは、作ったばかりの文書に `stamp` を案内するので、元の日時を今の日時で上書きするおそれもある。

## 決定

`stamp --backfill <文書>... --by <actor>` のように文書を指定したときは、gitで確認できない文書にもハッシュを追加する。根拠は、内容が記録のとおりであるという、`--by` の人の確認である。

- 対象は、指定した文書だけにする。文書を指定しない `stamp --backfill` は、これまでどおりgitで確認できる文書にだけ書く
- gitで確認できない場合とは、まだコミットしていない文書、gitのリポジトリでないとき、浅いcloneなどである
- `--by` を必須にする。`modified.by` に、確認した人が残る。`--by` は、確認した人か、記録と内容を書いた直後のエージェントである。エージェントは、自分が書いていない文書を確認したことにしない
- 記録のある文書が、コミットされずに削除されたか移されたときは、HEADにない文書には書かない。移して変えた文書かもしれず、gitでは対応を判定できないためである
- 記録の日時と `by` は変えず、ハッシュだけを追加する
- gitで記録の後に変更が確認できた文書には、指定しても書かない。gitの証拠を、人の確認より優先する
- 1つだけ渡した引数がディレクトリなら、これまでどおりバンドルとして扱う

メンテナーの承認：CLIに機能を追加すること、文書を指定する形にすること（2026-12-08）。

## 検討した案

- skillとhookの文言だけで対応する：CLIは変わらないが、コミットするまで `--strict` で失敗し続ける
- `stamp` に新しいオプション（`--hash-only` など）を作る：意味は明示的だが、`--backfill` と役割が近く、使い分けの説明が要る
- コミットしていない文書を、`--backfill` が自動で対象にする：誰も確認していない内容にハッシュを付けるので、記録のない変更を隠すおそれがある

## 結果

- skill `adaptrace-adopt` は、取り込んだ文書を書いた直後に `stamp --backfill <文書>... --by <actor> --write` を実行する。元の日時を残したまま、`missing-content-hash` が出なくなる
- 人の確認を根拠にするので、記録のない変更があれば、それも記録済みになる。`stamp` と同じ信頼の置き方である
