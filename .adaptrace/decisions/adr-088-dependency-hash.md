---
type: Decision
title: 依存先を見直した時点の版をハッシュで記録し、日時で比べない
decision_state: accepted
depends_on:
  - /decisions/adr-086-content-baseline.md
  - /decisions/adr-072-link-and-settle.md
  - /decisions/adr-078-frontmatter-by-tools.md
  - /decisions/adr-082-entry-check.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-10T03:02:20Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z }
content_sha256: { frontmatter: "v2:5a572ccad11bb19a1265daeb800259f8972e5ef2324707697e0859decefddcfa", body: "v2:b7e772621a8ffd6bbbd0911c726fd282d2303305cac0247e6e3c35fc0922ae31" }
dependency_versions:
  /decisions/adr-072-link-and-settle.md: { by: claude-code/claude-opus-5-5, at: 2026-12-04T03:19:37Z, of: 5a572cca/b7e77262 }
  /decisions/adr-078-frontmatter-by-tools.md: { by: claude-code/claude-opus-5-5, at: 2026-12-07T18:41:55Z, of: 5a572cca/b7e77262 }
  /decisions/adr-082-entry-check.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T17:58:45Z, of: 5a572cca/b7e77262 }
  /decisions/adr-086-content-baseline.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T00:10:02Z, of: 5a572cca/b7e77262 }
---

# 依存先を見直した時点の版をハッシュで記録し、日時で比べない

## 背景

- `stale` の `older-than-dependency` は、文書の最新の記録の日時と、依存先の `generated` の日時を比べている。`impact` の見直しの要否、`progress` の依存先の比較、記録の前の確認（`--ack`）も同じである
- 2026-12-10の設計のレビューで、見直していない依存先の変更が `stale` から消える場合が3つ見つかった
  - 2つのブランチのマージ：依存先の変更より後の日時で、別のブランチで文書を記録した
  - `stamp`：`generated` を書くと、依存先を追い越す。`stamp` は編集の記録なので、`--ack` の確認をしていない
  - `sync` の取り込み：`generated` を進めるので、依存先を追い越す
- ADR-086で記録のない変更の判定から日時を外したのと、同じ理由である。日時は、書いた順番を表さない

## 決定

### 記録するもの

- 文書に、キー `dependency_sha256` を置く。依存先ごとに、文書を最後に見直した時点の依存先の版を記録する

```yaml
depends_on: /decisions/adr-0001.md
dependency_sha256:
  /decisions/adr-0001.md: "v1:3a7f..."
```

- キーは、`stale` が追う依存関係のキー（`depends_on`、`derived_from`、`satisfies`）が指す、バンドルの中の文書のバンドル絶対パスである
- 値は、依存先の最新の `generated` の `by` と `at` から作る1つのハッシュである。`by` と `at` を改行でつないだ文字列の、SHA-256である。`generated` は意味の変更の記録なので、版は意味の変更だけで変わる。依存先の記録のない変更は、今と同じく依存先の `stale-generated` で示す
- 版は、依存先に `content_sha256` があるときだけ作る。まだ移行していない文書とは比べない
- `generated` がなく `verified` だけの依存先は、最も古い `verified` から版を作る。v2の `stale` が、これを内容の日時としていたためである
- このキーは内容に含めない。`content_sha256` は変わらない
- 意味を変えない書き込みは、依存元に変更を伝えない。`verified` を書く見直し、依頼を書く `link`、`supersede` が付け替える依存元は、`generated` を書かないので、内容が変わっても版は変わらない。v2でこれらの書き込みが `generated` を動かさず、依存元が古くならなかったのと同じ結果になる。`--meaning-changed` で、依存元に変更を伝えるかを選べる
- 当初は、版を `content_sha256` から作り、意味を変えない書き込みで前の版をキー `meaning_sha256` に残す形にした。内容と意味の変更がずれる場面ごとに例外が要り、レビューの指摘が続いたため、`generated` から作る形に改めた

### 判定

- 依存先が変わったとは、`dependency_sha256` の値が、依存先の今の値と違うことである。項目がない依存先も、変わったとみなす。日時は使わない
- 次の場合は比べない。今の「日時がなければ比べない」と同じである
  - 文書に記録（`generated`、`verified`、`timestamp`）がない。今と同じく、`stale` の `unknown` に示す
  - 依存先に版がない（`content_sha256` がない、または使える `generated` がない）。今の `generated` と同じ `by` と `at` の記録は、版が変わらないので断る
- この判定を、`stale` の `older-than-dependency`、`impact` の見直しの要否、`progress` の依存先の比較、記録の前の確認（`--ack`）で使う
- `impact` は、間接の依存元も示す。間接の依存元は、たどった道の途中の依存先が変わっているか、見直しが要るときに、見直しが要るとする。依存先から順に決めるので、たどる順番で結果は変わらない
- 廃止した文書（`status: deprecated`）は、変更を伝えない。見直しをしないためである。`stale`、`impact`、`progress` は、廃止した依存先とも、その先の依存先とも、`dependency_sha256` で比べない。`impact` の対象が廃止した文書のときも同じである。`progress` は、その先の依存先の見直しを待ち、その先が変更要求なら `received_at` と比べる。`stale` がこれまで廃止した依存先を比べなかったのと、そろえる。廃止した文書への依存は、`health` が示す
- 変更要求の `received_at` との比較（`progress`）は、日時のまま残す。利用者が書く業務上の日時で、記録の順番ではないためである

### 書き込むコマンド

- 見直しの記録は、記録の後に変わった依存先があれば `--ack` で確認を求め、すべての依存先の値を今の値にする
  - `review`、`settle`、`stamp --verified`、`link --reviewed`、依存関係を外すだけの `link`、`migrate <文書> --reviewed`
- 編集の記録は、依存先の値を変えない。依存先を見直していないためである。`--ack` も求めない
  - `stamp`（`generated`）、`set`、`link`（`--reviewed` なし）、`supersede`、`sync` の取り込み
  - `set` の `--ack` は不要になるので削除する。MCPの `propose_update` の `ack` も削除する
  - `assess` の更新案は、判定した依存先の値だけを今の値にする。その依存先の変更に対する更新だからである
- 新しい文書と、記録のない文書への最初の記録は、すべての依存先の値を書く。書いた人は、今の依存先を見て書いたためである
  - `new`、`extract --write`、`meeting --write`、`sync` の新しいタスク、MCPの `propose_document`、記録のない文書への `stamp` など
  - `migrate <文書> --by` は、ハッシュを追加した文書と、その依存元に、欠けた項目を日時の比較で入れる。ハッシュのなかった文書は、それまで比べていなかったためである。skill `adaptrace-adopt` は、手で書いた文書にこれでハッシュを追加する
- どの書き込みも、依存関係のキーにない項目を削除する

### 移行

- データの形式を変えるので、`adaptrace.yml` の `format` を2にする。`format: 1` はリリースしていない
- `format` が2より古いバンドルの `migrate` は、`dependency_sha256` のない文書に、今の日時の比較で値を入れる。依存先より新しい記録がある依存先だけに入れる。日時は移行の前の値で読み、この移行がgitから書いた日時では比べない。日時のない文書と依存先は、それまで比べていなかったので、今の版を入れる。古い依存先は入れず、`older-than-dependency` のまま残す。移行の前に `stale` に出ていたものは、移行の後も出る
- 日時で値を入れるのは、この1回だけである。移行した後は、日時を読まない
- `validate` は、形が正しくない `dependency_sha256` を警告する
- 書き込みが自分の `dependency_sha256` をどう決めるかは、利用者がしたことの種類（見直し、意味の変わった見直し、意味の変更、見直しの依頼、編集、新しい文書）だけで決める。この表は1か所に置き、どのコマンドも種類だけを渡す。コマンドごとに決めると、レビューで組み合わせの誤りが続いたためである（ADR-086と同じ）

## 理由

- 依存先の版をハッシュで記録すれば、ブランチの日時や、記録を書いた順番に影響されない
- 見直しの記録と編集の記録の違いが、依存先の値を更新するかどうかに表れる。編集の記録で依存先を追い越すことがなくなるので、`stamp` と `set` に `--ack` は要らない
- 変更を、v3.0.0（未リリース）のデータ形式の変更にまとめられる

## 検討した他の案

- 依存先の版を `content_sha256` から作り、意味を変えない書き込みで前の版を `meaning_sha256` に残す：内容は変わったが意味は変わらない書き込みと、意味は変わったが内容は変わらない記録のそれぞれに例外が要る

- `stamp` に `--ack` を加え、`sync` の取り込みで見直しの依頼を書く：マージの見落としは残る。編集の記録のたびに確認が要る
- 依存先の版を1つのハッシュにまとめる：どの依存先が変わったかを示せない
- 依存先の今の内容のハッシュを記録する：依存先の記録のない変更でも、依存元が古くなる。依存先の `stale-generated` と重なる

## 結果

- マージでも、依存先の版が違えば `stale` に示す
- 日時（`generated.at`、`verified.at`）は、記録と表示だけに使う
- 2つのブランチで同じ文書を見直すと、`dependency_sha256` の行でも衝突しやすい。既知の課題（ADR-064）に含める
- `stamp` と `set` で内容を変えると、依存元は古くなる。その文書の依存先の見直しは済まない
