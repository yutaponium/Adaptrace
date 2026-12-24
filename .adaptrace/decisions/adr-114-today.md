---
type: Decision
title: 今日の日付は、adaptrace todayでCLIが出す
decision_state: accepted
depends_on:
  - /decisions/adr-112-time-zone.md
  - /decisions/adr-113-link-dedupe.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-15T05:19:28Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-15T05:30:42Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-15T05:30:42Z }
content_sha256: { frontmatter: "v2:a260d620dba69271b7f58591283bbe50496607875b3f845f8203334cea6595b0", body: "v2:3ec76f6ab30c005727c70098855bdd8ca0a7f84f8fe5cd70b16fcaa5d011fd56" }
dependency_versions:
  /decisions/adr-112-time-zone.md: { by: claude-code/claude-opus-5-5, at: 2026-12-15T03:50:04Z, of: a260d620/3ec76f6a }
  /decisions/adr-113-link-dedupe.md: { by: claude-code/claude-opus-5-5, at: 2026-12-15T04:42:30Z, of: a260d620/3ec76f6a }
---

# ADR-114: 今日の日付は、adaptrace todayでCLIが出す

## 状況

- ADR-112で、CLIは `adaptrace.yml` の `timezone` で今の日時を書くようになった。skillは `--at` を付けなくなった
- skillは、`log.md` の日付の見出しや、期日の判断に、今日の日付を使う。これまでは `TZ=Asia/Tokyo date +%F` のように、`date` コマンドで求めていた
- skillのPRのレビューで、この手順に重い指摘が続いた
  - 実行環境の時計がUTCのことがある
  - `TZ=` に `+09:00` を渡すと、POSIXの規則でUTC-9になる
  - `Japan` のような別名は、実行環境のタイムゾーンのデータによっては、警告なくUTCになる
  - オフセットを夏時間のある地域の名前に置き換えると、CLIが書く日付と食い違う
- CLIは `Intl` でタイムゾーンを解釈する。skillが `date` で同じ結果を出そうとすると、解釈の違いを文章で埋めることになる。ADR-113と同じ形である
- `adaptrace.yml` の `timezone` は、ADR-112でIANAの名前と決めた。しかし検査は `Intl` が受け付けるかだけで、`+09:00` も通っていた

## 決定

- コマンド `adaptrace today [bundle]` を加える。今日の日付を、`adaptrace.yml` の `timezone` で `YYYY-MM-DD` の形で出力する。何も書き込まない
- `--timezone <名前>` を付けると、`adaptrace.yml` の代わりに、そのタイムゾーンを使う。`timezone` のないバンドルで、利用者に確認したタイムゾーンを渡すためである
- どちらもなければ断る（`no-timezone`、対処の種類は `ask-person`）。実行環境の時計のタイムゾーンでは決めない
- `--format json` では、`date`、`timezone`、`offset`、`source` を出す
- `adaptrace.yml` の `timezone` と `--timezone` は、`地域/都市` の形の名前と `UTC` だけを受け付ける。オフセット（`+09:00`）、略称（`JST`）、地域でない別名（`Japan`）、`Etc/UTC` 以外の `Etc/` の名前は断る。`Etc/GMT+9` はUTC-9で、符号が逆になるためである
- `init` は、マシンのタイムゾーンがこの形でなければ、`timezone` を書かない
- skillは、今日の日付を `adaptrace today` で求める。`date` コマンドでは求めない
- MCPのツールは加えない。skillはCLIを使うためである

## 理由

- 日付の規則はCLIだけが持つ。skillとCLIが同じ方法で日付を求めるので、食い違いが起きない（ADR-026）
- 時計のタイムゾーンで決めると、利用者のタイムゾーンと違うことがある。断って人に確認させる方が安全である
- `timezone` はまだリリースしていないので、受け付ける値を狭めても、既存のバンドルに影響しない

## 採らなかった案

- skillの文章で、`TZ` に渡す値の決まりを追加する案：レビューの指摘が収束しなかった
- 設計の問題E（作業の初めの確認を1つのコマンドにする）にまとめる案：skillのPRがEの完了まで出せなくなる
- `timezone` を `Intl.supportedValuesOf` の一覧で検査する案：Bunの一覧には `Asia/Kolkata` がなく、正しい名前を断ってしまう

## 影響

- `docs/spec/schema.md` と英語版、`docs/guide/adoption.md` と英語版、`CHANGELOG.md`、`AGENTS.md` を更新する
- skillの日付の手順は、ADR-112のskillのPRで `adaptrace today` に置き換える
