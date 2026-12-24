---
type: Decision
title: 新しいデータ形式のバンドルは、読み取りのコマンドも断る
decision_state: accepted
depends_on:
  - /decisions/adr-082-entry-check.md
  - /decisions/adr-107-refusal-json.md
  - /decisions/adr-133-unrecorded-files.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-23T00:50:49Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-6, at: 2026-12-23T00:50:49Z, migrated: true }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-23T00:50:49Z }
content_sha256: { frontmatter: "v2:63de3108a45fef495421ddcde2be21a23b90824c9eee57319068c9d3611f8204", body: "v2:38fd7bda9ef6bcce08f4f8f2d43b4d87d738651bd8480535c8b187ed2cc21510" }
dependency_versions:
  /decisions/adr-082-entry-check.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T17:58:45Z, of: 63de3108/38fd7bda }
  /decisions/adr-107-refusal-json.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T19:50:40Z, of: 63de3108/38fd7bda }
  /decisions/adr-133-unrecorded-files.md: { by: claude-code/claude-opus-5-5, at: 2026-12-19T20:11:37Z, of: 63de3108/38fd7bda }
---

# ADR-141: 新しいデータ形式のバンドルは、読み取りのコマンドも断る

## 状況

- `adaptrace.yml` の `format` がこのバージョンより新しいバンドルを、書き込むコマンドは `newer-format` で断る（ADR-082）。読み取りだけのコマンドは断らず、今の決まりで読む
- v3.3.0で `format: 3` のバンドルを読むと、`validate` は指摘なし、終了コード0で終わる（2026-12-23に確認）。CIも成功する
- v4.0では、データの形式を `format: 3` に変え、内容のハッシュと見直しの記録の方式も変える。古い版は新しい記録を比較できず、`stale` が0件になる。利用者は、問題がないと誤って判断する
- ADR-133は、`unrecorded` で `format` を見ないと決めた。`validate` と `stale` が断らないのにそろえるためである

## 決定

- バンドルを開くすべてのコマンドとMCPのツールは、`format` がこのバージョンより新しければ、`newer-format` で断る。対処の種類は `update-adaptrace`、終了コードは1とする
- 確認は、CLIとMCPがバンドルを開く関数で行う。コマンドごとには書かない
- `info` は断らない。状態（`config: newer`）を示すためのコマンドだからである
- `unrecorded` と `unrecorded_files` も断る。ADR-133のうち「`format` は見ない」を、新しい形式についてだけ改める。`format` が読めない値のときは、これまでどおり断らない
- 古い形式、`adaptrace.yml` がないバンドル、読めない `adaptrace.yml` の扱いは変えない
- プラグインのhookは、この場合に、文書を編集せず利用者に伝えるよう、エージェントに案内する
- v4.0より前に、v3.xでリリースする。v4.0に移行したバンドルを古い版で開いたときに、断れるようにするためである

## 理由

- 読めない形式を「問題なし」と示すのは、断るより害が大きい。検査の結果を信用できなくなる
- `unrecorded` も、`resource` と `sources` の書き方が変われば、指されているファイルを一覧に出す。そろえる相手の `validate` と `stale` が断るなら、続ける理由がない

## 採らなかった案

- 警告を出して読み続ける：終了コードが0のままなので、CIとエージェントが気付かない
- `validate` だけを断る：`stale` や `progress` を単独で使う場合に気付けない
- `validate` の指摘（エラー）として示す：新しい形式の文書を、今の決まりで検査した誤った指摘が混ざる

## 影響

- 新しい形式のバンドルでは、`validate` と `stale` の `--format json` の出力が、一覧ではなく `refused` になる
- すでにリリースしたv3.3.0以前は断らない。v4.0に移行する前に、全員の環境とCIを更新する必要がある
