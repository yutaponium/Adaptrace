---
type: Decision
title: 依存関係を変える `link` と、見直しの依頼を済ませる `settle` をCLIに追加する
decision_state: accepted
depends_on:
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-063-semantics.md
  - /decisions/adr-065-review-requested.md
  - /decisions/adr-067-review-request-removal.md
  - /decisions/adr-070-content-hash-split.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-04T01:54:53Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-04T03:19:37Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-04T03:19:37Z, sha256: { frontmatter: "v1:19dcded0caacc4fe5556c019be7e802f354782f06b48379377053a80916a6fd1", body: "v1:ac0c2b64d44c21429b6f12ceb98750e785bd9faf6544e47c449b8398460933a9" } }
content_sha256: { frontmatter: "v2:51fe0d7e35b9e6c70b8db164c6fbbd0ee5071d758a7a6bcce1acdcd5e5480a55", body: "v2:ac0c2b64d44c21429b6f12ceb98750e785bd9faf6544e47c449b8398460933a9" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 51fe0d7e/ac0c2b64 }
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: 51fe0d7e/ac0c2b64 }
  /decisions/adr-065-review-requested.md: { by: claude-code/claude-opus-5-5, at: 2026-12-01T22:25:39+09:00, of: 51fe0d7e/ac0c2b64 }
  /decisions/adr-067-review-request-removal.md: { by: claude-code/claude-opus-5-5, at: 2026-12-02T09:43:21+09:00, of: 51fe0d7e/ac0c2b64 }
  /decisions/adr-070-content-hash-split.md: { by: claude-code/claude-opus-5-5, at: 2026-12-03T23:40:00+09:00, of: 51fe0d7e/ac0c2b64 }
---

# 依存関係を変える `link` と、見直しの依頼を済ませる `settle` をCLIに追加する

## 背景

ADR-064・070の実装に合わせてskillを修正する作業（ブランチ `feat/skills-content-hash`）で、レビューの重い指摘が13回続き、収束しなかった。原因は次の3つである。

- skillが依存関係のキーを手で書き換え、記録（`generated`、`verified`、`modified`）の書き方をskillごとの文章で決めていた。skillは12あり、規則を追加するたびに別の組み合わせの問題が出た
- `review_requested` から依頼の項目を削除する操作と、`stamp` での記録が別の操作だった。間に判断（ほかの依存先の確認、`status: draft`、値を戻したか）が要り、順序を誤ると依頼が失われた
- 利用者が判断できなかった文書の「見直しの印」に、`stale-generated` の警告を使っていた。警告は後の `stamp --verified` で消え、何が変わったかも正確に示さない

MCPの `propose_update` は、`review: true` と `unset: ["review_requested"]` で、依頼の項目の削除と `verified` の記録を1回で行える。CLIには同じ機能がない。

## 決定

記録の書き方と順序はCLIで決める（ADR-026）。skillに残すのは、利用者に判断を尋ねることだけにする。

### `adaptrace link`：依存関係を変える

- 既存の文書で、依存関係のキーだけを、`--add <キー>=<依存先>` と `--remove <キー>=<依存先>` で変える。本文と、ほかのキーは変えない
- 依存先を追加したとき（付け替えを含む）は、`review_requested` に項目を追加する。`by` は `adaptrace/link`、`because` は追加した依存先、`sha256` は書き換えた後の内容のハッシュである。依頼は項目を削除するまで残り、後の記録で消えない（ADR-067）。これを見直しの印にする。依頼を指示した人は `modified.by` に残る
- 利用者がその場で「新しい依存先の下でも本文が成り立つ」と判断したときは、`--reviewed` を付ける。依頼を書かず、`verified` を書く
- 依存関係を外すだけのときは、依頼を書かず、`verified` を書く。依存関係を外しても意味は変わらないためである（`docs/spec/schema.md` の「更新漏れの検出」）
- `generated` は変えず、`modified` を更新する
- 最新の記録の後に、記録なしで内容が変わっている文書では断る（`stale-generated`）。依頼のハッシュが、その変更を記録したことにしてしまうためである。先に `stamp` で記録する。依頼を書くときは、最新の記録にハッシュがない文書も断る。ハッシュがないと、それまでに記録なしの変更がないかを確認できないためである。先に `stamp --backfill` か `stamp` を実行する
- 外した依存先についての見直しの依頼は、同じ書き込みで削除する。見直す相手がなくなるためである
- `status: draft` の文書では、依頼も `verified` も書かず、`generated` を書く。`status: draft` の文書は作成中で、依存関係の変更も作成の一部だからである。見直しは承認のときに行う

### `adaptrace settle`：見直しの依頼を済ませる

- 依頼の項目を削除し、同じ書き込みで `verified` を書く。`--because <文書>` を指定すれば、その文書についての項目だけを削除する。本文も修正したときは、`--changed` を付けて、`verified` の代わりに `generated` を書く
- 項目の削除と記録を1回で行うので、項目だけが消えることはない。ファイルのSHA-256は記録しない。見直したのは依頼についてで、`resource` や `sources` のファイルではないためである。この点で、MCPの `propose_update` の `review: true` と違う
- `status: draft` の文書では断る。承認して `status` を外してから実行する

### ハッシュのない見直しの依頼

- ハッシュのない依頼は、ハッシュを記録する前の `supersede` や、記録のない変更がある文書への `supersede` が書く。その依頼の横で何が変わったかは、ハッシュで判定できない
- `link` は、ハッシュのない依頼がある文書では断る。外す依頼も含む。先に `settle` を案内する
- `settle` とMCPの `propose_update` は、ハッシュのない依頼（`stale` が読めるもの）がある文書では、すべての依頼をまとめて済ませる。一部だけは断る。これを文書全体の見直しとして扱い、`--changed` を付けるかは見直す人が判断する
- ハッシュで細かく判定する案は、レビューで重い指摘が続き、収束しなかったので採らない

### `verified` を書く前の確認

- `verified` を書くと、ほかの依存先が変わったことについての見直しも済んだことになる。`stale` の `older-than-dependency` が、すべて消えるためである
- `link --reviewed`、`link` で依存関係を外すだけのとき、`settle`、`stamp --verified` は、残る `older-than-dependency` があれば断る。`settle --changed` も同じにする
- 除くのは、その操作が扱う依存先である。`link` では、追加した依存先と外した依存先である。また、どのコマンドでも、見直しの依頼の項目に `because` として書かれた文書も除く。残す項目は `stale` に示され続け、削除する項目はその操作で見直したためである
- 利用者がほかの依存先も確認したときは、`--ack <依存先>` で明示する
- MCPの `propose_update` の `review: true` と、見直しの依頼を削除する変更も、同じ確認をする。`propose_update` は、どの依存先について見直したかを知らないので、見直した依存先も `ack` に渡す
- `assess` は、`none` と `minor` の判定で、ほかの依存先が変わっていれば `verified` の更新案を作らず、理由を示す
- `stamp --verified` の動作が変わるので、`CHANGELOG.md` に書く

### skillの決まり

- 依存関係を変えるときは、手で書かず、`link` を使う
- 依頼を済ませるときは、手で項目を削除せず、`settle` を使う
- skillに残る判断は、本文が成り立つかを利用者に尋ねることだけになる

## 理由

- 記録の書き方が1か所に決まり、同じ入力なら同じ結果になる。`bun test` で確認できる（ADR-026）
- 見直しの印が依頼の項目になり、後の記録で消えない（ADR-067）。判断できなかった文書が、見直すまで `stale` に残る
- `verified` を書く前の確認がCLIにあれば、skillごとに手順を書かなくてよい。確認を忘れることもない

## 検討した他の案

- skillの文章で規則を決め続ける：13回のレビューで収束しなかった
- `stamp --settle` のように、既存のコマンドのオプションにする：依存関係を変える操作は `stamp` の役割（記録）と違う。名前で操作が分かる方がよい
- 依存関係を外すときも依頼を書く：`adaptrace health` で多くの依存関係を外すと、意味の変わらない依頼が大量に残る
- `link` が書く依頼の `by` を、`--by` の値にする：コマンドが自動で書いた依頼であることが分からなくなる。`supersede` の依頼（`adaptrace/supersede`）と合わせる

## 残る課題

- MCPに `link` に当たるツールを追加するか。今は、`propose_update` で依存関係のキーを変えると `generated` を書く
