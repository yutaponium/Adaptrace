---
type: Decision
title: 見直しの依頼は、見直した人が項目を削除して済ませる
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-12-02T09:43:21+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-02T09:43:21+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-02T09:43:21+09:00, sha256: { frontmatter: "v1:8c30511dc5318277d583190bf1355a70a51c49e329d8e2379c550e69be48e619", body: "v1:a90157f771b1be5000183a352616da736dea831a170a3a9e2f1761d1b307710a" } }
depends_on:
  - /decisions/adr-020-verified-review.md
  - /decisions/adr-065-review-requested.md
  - /decisions/adr-066-review-request-not-record.md
content_sha256: { frontmatter: "v2:cb7bd9113d2fbe5ed8fdd0dc3005127fee2fdde3e8a7ba2a09d216568bb6ddd5", body: "v2:a90157f771b1be5000183a352616da736dea831a170a3a9e2f1761d1b307710a" }
dependency_versions:
  /decisions/adr-020-verified-review.md: { by: claude-code/opus-5.5, at: 2026-11-25T20:00:00+09:00, of: cb7bd911/a90157f7 }
  /decisions/adr-065-review-requested.md: { by: claude-code/claude-opus-5-5, at: 2026-12-01T22:25:39+09:00, of: cb7bd911/a90157f7 }
  /decisions/adr-066-review-request-not-record.md: { by: claude-code/claude-opus-5-5, at: 2026-12-01T23:45:06+09:00, of: cb7bd911/a90157f7 }
---

# 見直しの依頼は、見直した人が項目を削除して済ませる

## 背景

ADR-065は、見直しの依頼（`review_requested`）が済んだかを、日時で決めると定めた。項目の `at` より新しい `generated.at` か `verified.at` があれば、その依頼は済んだとみなす。済んだ項目は、記録として残す。

`generated` と `verified` は文書全体に1つずつある記録で、どの依頼に答えたかを持たない。そのため、別の目的で `generated` や `verified` を書くと、残っていた依頼がすべて済んだことになる。書いた人が依頼を見ていなくても、同じである。たとえば次の場合である。

- 議事録の取り込みで、判断の一部を書き換えて `generated` を進めた
- 判断の置き換えで、新しい判断の `generated.at` を進めた
- `migrate-dates` が、最後のコミットの日時を `generated.at` に書いた

skillの追従（ADR-065の実装の後）では、こうした書き込みの前に依頼を確認する手順を、skillごとに加えた。しかし、`generated` や `verified` を書く手順はどのskillにもあり、レビューのたびに塞ぎ漏れが見つかった。CLIの側でも、依頼が済むのを避けるために、日時を調整する決まりが増えた。依頼の日時を記録の1秒後にする、今より先にしない、未来の記録や同じ1秒の中の記録を拒否する、などである。

## 決定

- `review_requested` には、まだ済んでいない依頼だけを置く。項目があれば、その依頼は見直していない
- 依頼を済ませるときは、見直した人がその項目を削除する。あわせて、変更が要らなければ `verified` を書き、内容を変えたなら `generated` を書く（ADR-020、ADR-063）
- `generated.at` と `verified.at` の日時では、依頼が済んだとみなさない。別の目的の書き込みで、依頼が黙って済むことはない
- 済んだ依頼の履歴は、gitの履歴と、必要なら `log.md` に残る。計算には使わない記録なので、gitに頼っても、gitへの依存を減らす方針（ADR-064）とは衝突しない
- 本文には書かない。本文の変更は内容の変更なので（ADR-063）、履歴を追記すると `generated` を進めるか、`stale-generated` の警告を受けることになる
- ADR-065の「項目の `at` より新しい `generated.at` か `verified.at` があれば済んでいる」と「済んだ項目は、記録として残す。自動では削除しない」を、この決定で置き換える。ADR-066（依頼の追加は、更新漏れの検出で記録として数えない）は変えない。項目の削除も、記録として数えない

### コマンドの扱い

- `stale`：`review_requested` の項目がある文書を、`review-requested` の理由で示す。日時は比べない
- `supersede`
  - 依頼の `at` は、書く日時とする。済んだかの判定に使わないので、記録の1秒後にする調整や、今より先にしない調整は要らない。付け替える文書の記録が未来にあることや、同じ1秒の中にあることも、誤りにしない
  - 新しい文書に済んでいない依頼があっても、誤りにしない。新しい文書の `generated.at` を進めても、依頼は済まないため
  - 同じ新しい文書についての依頼（`by` と `because` が同じ項目）がすでにあれば、2つ目は書かない
- `migrate-dates`：依頼がある文書も、ほかの文書と同じく日時を書く。日時を書いても依頼は済まないため
- 依頼の項目を削除する手段は、MCPの `propose_update` のキーの指定で足りるかを、実装のときに決める。足りなければ、項目を指定して削除する機能を加える

### 依頼が増え続けることへの対処

項目は、見直すまで残る。置き換えが続くと、1つの文書に依頼が積み重なるおそれがある。

- 同じ新しい文書についての依頼は、1件にまとめる（上の `supersede` の扱い）
- `deprecated` の文書の依頼は、`stale` に示さない。中止した文書を見直す必要はないためである
- `stale` は、文書ごとに依頼の件数が分かるように示す。週次の確認（skill `adaptrace-weekly`）で、依頼の多い文書を見直しの対象として挙げる
- それでも増えるなら、利用者がまとめて見直し、項目を削除する。`because` の文書が `deprecated` になった依頼は、それを置き換えた文書の下でまとめて判断できる

## 理由

- どの依頼に答えたかが、項目の削除で明確になる。別の目的で `generated` や `verified` を書いても、依頼は残る
- 判定が「項目があるか」だけになり、CLIの日時の調整と、skillごとの確認の手順が要らなくなる
- 済んだ項目が残らないので、フロントマターが短く保たれる

## 検討した他の案

- ADR-065のまま、書き込みの前にCLIが警告する：日時で判定する仕組みは残り、警告を見落とせば依頼は済む。日時の調整も残る
- 依頼ごとに、済んだことを記録する（項目に `settled: { by, at }` を加える、`verified` の項目に答えた依頼を書く）：済んだ項目が残り続け、フロントマターが長くなる。書き方も複雑になる
- 依頼を1件だけ記録し、履歴を本文の末尾に残す：同時に複数の依頼があると片方を失う。本文の追記は内容の変更になる
- 今の前提のまま、見直しは文書全体に対して行うと割り切る：エージェントが依頼を見ずに書き込むことを防げない

## 残る課題

- CLIの実装（`stale`、`supersede`、`migrate-dates`、仕様、CHANGELOG）。ADR-065の実装のうち、日時の調整と関連する誤りを削除する
- skillの追従。見直したら項目を削除する、と書く。ADR-065に合わせて加えた、書き込みの前の確認と日時の調整の手順は、多くを削除できる
- `review_requested` と、ADR-065の実装は、まだリリースしていない（`CHANGELOG.md` のUnreleased）。既存の利用者のための移行は要らない
