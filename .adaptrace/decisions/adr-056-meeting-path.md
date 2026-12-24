---
type: Decision
title: 会議の前に作る下書きは、会議の予定日と会議体の名前でパスを付け、変えるときは置き換える
decision_state: accepted
created: { by: process:git, at: 2026-11-30T03:33:51+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-30T03:37:50+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-30T03:37:50+09:00, sha256: { frontmatter: "v1:fb24030ef8e0e5dd27bbdf4f3258b84c25990bd2b136b6a580bd57da2c2cddb3", body: "v1:3f064ec90a1cf347deda3bd9620f4d40c18b7e5ac8fe3219abc4ff66707b1e2b" } }
depends_on:
  - /decisions/adr-025-meeting.md
  - /decisions/adr-052-meeting-keys.md
  - /decisions/adr-053-supersede-command.md
content_sha256: { frontmatter: "v2:d36a5e42df94301cb47ea895acbf53cbaec9ef302993724fe924542bdc400abf", body: "v2:3f064ec90a1cf347deda3bd9620f4d40c18b7e5ac8fe3219abc4ff66707b1e2b" }
dependency_versions:
  /decisions/adr-025-meeting.md: { by: claude-code/opus-5.5, at: 2026-11-25T21:30:00+09:00, of: d36a5e42/3f064ec9 }
  /decisions/adr-052-meeting-keys.md: { by: claude-code/claude-opus-5-5, at: 2026-11-29T02:58:31+09:00, of: d36a5e42/3f064ec9 }
  /decisions/adr-053-supersede-command.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T00:30:03+09:00, of: d36a5e42/3f064ec9 }
---

# 会議の前に作る下書きは、会議の予定日と会議体の名前でパスを付け、変えるときは置き換える

## 決定

- `adaptrace meeting --write` には、`--date <会議の予定日>` と `--name <会議体の名前>` を必須にする。下書きのパスは `meetings/<予定日>-<名前>.md` にする。skill `adaptrace-weekly` の下書きと、skill `adaptrace-minutes` が作る議事録の文書と、同じ付け方である
- 日付と名前は仮でよい。予定日や名前が変わったら、新しい下書きを作り、`supersede` で古い下書きを置き換える。ファイル名を書き換えない
- 同じパスがすでにあれば、`-2` を付けずに書き込まない。1つの会議に文書を1つにするためである
- 会議体の日本語の名前（「顧客A様B部会定例」など）は、`--title` で題に書く
- `--write` を付けないときは、`--date` と `--name` を省ける。これまでのパスを示す
- `--write` だけの使い方は動かなくなるので、互換性のない変更である。CHANGELOGに明記し、リリースの版はメンテナーが決める
- MCPの `meeting_context` の指示も、同じパスにする。会議の前の下書きでは、`occurred_at` と `participants` を利用者に尋ねない。会議の後に、議事録の取り込みで書くためである

## 理由

- これまでのパスは、日付が下書きを作った日で、名前が最初の変更要求だった。議事録を取り込むとき、同じ会議の下書きを、日付でも名前でも探せなかった。PR #23では、ファイル名や題から推測して判定しようとして、誤りが繰り返し見つかった
- 予定日と会議体の名前でパスを付ければ、議事録の会議の日と名前から、同じ会議の下書きを探せる。社内の会議と顧客との会議も、名前で区別できる
- 予定の変更を `supersede` で表せば、古い下書きは `deprecated` になって探す対象から外れ、変更の経緯も残る

## 検討した他の案

- 議事録の取り込みで、ファイル名、題、変更要求、出席者から同じ会議を推測する：日付が作った日なので探せず、社内向けと顧客向けを取り違えるおそれがある
- 会議の予定日を書く新しいキーを追加する：スキーマの変更になる。パスで分かれば足りる
- `--name` を省けるようにし、省いたときはこれまでのパスにする：議事録の取り込みで探せない下書きが残る
