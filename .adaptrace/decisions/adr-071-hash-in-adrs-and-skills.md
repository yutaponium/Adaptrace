---
type: Decision
title: ADRにも内容のハッシュを追加してよい。移行とskillでは、ハッシュを書く場面を限る
decision_state: accepted
depends_on:
  - /decisions/adr-064-content-hash.md
  - /decisions/adr-068-dates-and-wording-review.md
  - /decisions/adr-070-content-hash-split.md
  - /decisions/adr-072-link-and-settle.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-04T09:18:35+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-04T04:12:50Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-04T04:12:50Z, sha256: { frontmatter: "v1:f66cf8893256aa8b83753578e58984cccd1005e33ff5b144e7cd1874db96ca0d", body: "v1:58ab0fb190bd33d47609c6598ec69e947734d9ee7237d043c0d1f7903e86deac" } }
content_sha256: { frontmatter: "v2:97f0c3c076b1e4797d4f665d86c99b410de39c67cc5e4b28345a48807dcaf595", body: "v2:58ab0fb190bd33d47609c6598ec69e947734d9ee7237d043c0d1f7903e86deac" }
dependency_versions:
  /decisions/adr-064-content-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: 97f0c3c0/58ab0fb1 }
  /decisions/adr-068-dates-and-wording-review.md: { by: claude-code/claude-opus-5-5, at: 2026-12-03T01:59:33+09:00, of: 97f0c3c0/58ab0fb1 }
  /decisions/adr-070-content-hash-split.md: { by: claude-code/claude-opus-5-5, at: 2026-12-03T23:40:00+09:00, of: 97f0c3c0/58ab0fb1 }
  /decisions/adr-072-link-and-settle.md: { by: claude-code/claude-opus-5-5, at: 2026-12-04T03:19:37Z, of: 97f0c3c0/58ab0fb1 }
---

# ADRにも内容のハッシュを追加してよい。移行とskillでは、ハッシュを書く場面を限る

## 背景

ADR-064とADR-070の実装（PR #46）で、次の4点を決める必要があった。

- ADRは記録なので、後から書き換えない（`AGENTS.md`）。ADR-029は `verified` の追加を、ADR-068は日時のキーの追加を、書き換えに当たらないとした。内容のハッシュ `sha256` の追加は、どちらにも含まれていない
- ADR-064は、`generated` を書く機能に `migrate-dates` を挙げていた。`migrate-dates` は、書く日時をgitの履歴から取る
- コミットしていない新しい文書は、gitの検査の対象にならない
- skillで、どの記録をどのコマンドで書くかが決まっていなかった

## 決定

- ADRのフロントマターに `sha256` を追加するのは、書き換えに当たらない。ADR-029の `verified`、ADR-068の日時のキーと同じ扱いにする。本文と記録の日時は変えない
- `migrate-dates` はハッシュを書かない。移行の後に `adaptrace stamp --backfill` を実行し、gitの検査を通った文書にだけハッシュを書く
- コミットしていない新しい文書も、最新の記録にハッシュがあれば、ハッシュで更新漏れを調べる
- skillは `generated` と `verified` を手で書かず、CLIで書く。内容を変えたときは `adaptrace stamp`、見直して内容を変えなかったときは `stamp --verified` を使う。内容以外のキーだけを変えたときは、`modified` だけを更新する。新しい文書には `created` を書く
- 依存関係のキーは手で書かず、`adaptrace link` で変える。見直しの依頼は手で削除せず、`adaptrace settle` で済ませる（ADR-072）。新しい依存先の下でも本文が成り立つかを利用者に尋ね、成り立つなら `link --reviewed` で `verified` を書く。判断できなければ、`link` が書く見直しの依頼を見直しの印にする
- CLIが断ったときの対応は、skillに共通の節にまとめる。`verified` を書く前に、ほかの依存先が変わっていないかをCLIが確認する（ADR-072）
- `adaptrace-adopt` は例外とする。取り込む文書の日時を残すため、`generated` を手で書き、ハッシュは書かない。取り込みをコミットした後に `stamp --backfill` を案内する

## 理由

- `sha256` は記録の検証に使う値で、ADRの判断の内容を変えない。日時のキーや `verified` と同じく、記録を補う追加である
- gitの日時で書いた `generated` にハッシュを付けると、その日時より後に内容が変わっていても、今の内容を記録したことになる。`stamp --backfill` はgitの検査で変わっていないことを確認してから書く
- コミットしていない新しい文書は、gitでは調べられない。ハッシュで調べれば、作成した後の手での変更も検出できる
- 記録の書き方と順序をCLIに任せれば、skillごとに規則を書かなくてよい。skillの文章で決める方法は、レビューで指摘が収束しなかった（ADR-072）

## 検討した他の案

- ADRにはハッシュを追加しない：ADRだけgitの検査に残り、次のメジャーバージョンでgitの検査を削除できない
- `migrate-dates` でもハッシュを書く：gitの日時より後の変更を、確認せずに記録してしまう
- 付け替えや新しい依存関係を、尋ねずに `stamp --verified` で記録する：見直していない文書が見直し済みに見える
- 依存関係の記録をskillの文章で決める（このADRの初めの案）：レビューの重い指摘が13回続き、収束しなかった。ADR-072で、CLIに `link` と `settle` を追加した
- 付け替えや新しい依存関係は記録せず、`stale-generated` の警告を見直しの印として残す：警告は、後の `stamp --verified` で消える。gitで調べた警告は最新の変更だけを示し、ハッシュで調べた警告は変わったキーを示さない。そのため、ほかの変更と取り違えやすい（PRのレビューで指摘が収束しなかった）
