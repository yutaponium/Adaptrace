---
type: Decision
title: skillは原則として--atを付けず、CLIが書く日時のタイムゾーンをadaptrace.ymlで決める
decision_state: accepted
depends_on:
  - /decisions/adr-080-record-time.md
  - /decisions/adr-082-entry-check.md
  - /decisions/adr-100-supersede-generated-by.md
  - /decisions/adr-110-new-at.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-15T03:42:54Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-15T03:50:04Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-15T03:50:04Z }
content_sha256: { frontmatter: "v2:a1fbc90e9e79f2a47e9c4f25bfd00c0ebec569fec24ab380cc97db97c559b133", body: "v2:a49b27630b28884f9d86cde8dcf4c76dd477d9994121198bcc0f011ed88f0dda" }
dependency_versions:
  /decisions/adr-080-record-time.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T15:41:49Z, of: a1fbc90e/a49b2763 }
  /decisions/adr-082-entry-check.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T17:58:45Z, of: a1fbc90e/a49b2763 }
  /decisions/adr-100-supersede-generated-by.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T09:09:50Z, of: a1fbc90e/a49b2763 }
  /decisions/adr-110-new-at.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T23:48:28Z, of: a1fbc90e/a49b2763 }
---

# skillは原則として--atを付けず、CLIが書く日時のタイムゾーンをadaptrace.ymlで決める

## 状況

12のskillは、手順0で今の日時を1回だけ取得し、`new`、`stamp`、`review`、`set`、`link`、`supersede` の `--at` に渡していた。`--at` の決まりは、各skillに10〜27か所あった。

`--at` を付けないと、CLIはUTC（`Z`）で書く。既存の `+09:00` の日時と混ざるので、skillは「正しい形なので書き直さない」と補っていた。

手順0の日時と、`--at` なしで書いた今の日時が混ざると、断られる場合があった。

- 記録のない文書で、`stamp --at T0` の後の `review --meaning-changed --at T0`（同じ `by`）は、`at-before-record` で断られる。同じ `by` と `at` の `generated` は、依存元が比べる版を変えないためである
- `--at` なしで `stamp` すると今の日時が書かれ、その後の `--at <手順0の日時>` のコマンドが `at-before-record` で断られる

`--at` を付けなければ、CLIは記録の日時を前の記録より後に自動でずらす（ADR-080）。どちらの場合も、`--at` を付けたことが原因である。

## 決定

- `adaptrace.yml` にキー `timezone` を加える。値はIANAのタイムゾーン名（例：`Asia/Tokyo`、`UTC`）で、省略できる
- 設定があれば、CLIが今の日時を書くとき、そのタイムゾーンのUTCオフセットで書く。対象は、記録と `modified`、`created` の既定の日時、MCPの `propose_*` の日時、`log.md` の日付の見出しである。前の記録より後にずらした日時も、同じオフセットで書く
- `UTC` と、設定がないときは、今と同じ `Z` で書く。マシンごとに書く値が変わらないようにするためである
- `--at` などで渡した日時は、渡した形のまま書く
- 知らないタイムゾーン名や、文字列でない値は、`adaptrace.yml` を読めないときと同じに扱い、書き込みを断る。誤記で黙ってUTCになるのを防ぐためである
- `init` は、実行したマシンのタイムゾーンを `timezone` に書く。`migrate` は書かない。既存のバンドルは、利用者が1行追加する
- `format` は上げない。日時はどのオフセットでも正しい形で、古い版も読める。古い版は `timezone` を読まず、UTCで書く
- skillは、原則として `--at` を付けず、CLIの今の日時に任せる。`--at` を付けるのは、取り込みで元の日時を残すとき（`adaptrace-adopt`）と、記録のない文書で内容を書いた日時が分かっているときだけにする
- `supersede` の日時は、skillの順番で扱う。新しい判断を作ったら、それに依存する文書を作る前に、`--at` を付けずに `supersede` を実行する。後から作る依存元は、`supersede` が書いた新しい判断の版を記録するので、見直しの対象にならない。新しい判断の `generated.by` は、置き換えを判断した人のIDになる（ADR-100）

## 理由

- `--at` を付けなければ、CLIが日時を前の記録より後にずらすので、上の2つの断られる場合は起きない
- `--at` の決まりと、断られたときの対処が、skillから大きく減る。残るのは、元の日時に意味がある場合だけである
- UTCとローカルの日時の混在は、`timezone` で解消する。設定がなくても、今と同じ動きになる
- `supersede` に新しい判断の `generated.at` を `--at` で渡す案は採らなかった。順番を変えなくてよいが、`--at` の決まりと断られたときの対処が、skillに残るためである
- 設定がないときに、マシンのタイムゾーンで書く案は採らなかった。同じバンドルでも、書いた人のマシンによってオフセットが変わるためである

## 範囲に入れないもの

- 既存の文書の日時を、設定したタイムゾーンに書き直すこと。記録なので書き直さない
- 書き込みの並列実行。日時を自動でずらす処理は、1つずつ実行する前提である
- `log.md` に書くコマンド

## 影響

- `adaptrace.yml` の読み込み、今の日時を書く処理、`init`、仕様（`docs/spec/schema.md`）、ガイド、`CHANGELOG.md` を更新する
- skillの共通の節と各skillの `--at`、`supersede` の順番は、別のPRで合わせる
