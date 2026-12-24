---
type: Decision
title: 記録のない変更を、Adaptraceが最後に書いた内容のハッシュ1つで判定する
decision_state: accepted
depends_on:
  - /decisions/adr-064-content-hash.md
  - /decisions/adr-070-content-hash-split.md
  - /decisions/adr-067-review-request-removal.md
  - /decisions/adr-082-entry-check.md
  - /decisions/adr-085-git-first-migration.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-09T17:30:13Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-10T00:10:02Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-10T00:10:02Z }
content_sha256: { frontmatter: "v2:cfe693ffbcad001ab6ea538db405f9bf158fc4b9c46c49efbfbc364ed81c6212", body: "v2:9d056121dbeb184f5029562a026a79dfa9e184dfea2246e7459b4632d0c018ae" }
dependency_versions:
  /decisions/adr-064-content-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: cfe693ff/9d056121 }
  /decisions/adr-067-review-request-removal.md: { by: claude-code/claude-opus-5-5, at: 2026-12-02T09:43:21+09:00, of: cfe693ff/9d056121 }
  /decisions/adr-070-content-hash-split.md: { by: claude-code/claude-opus-5-5, at: 2026-12-03T23:40:00+09:00, of: cfe693ff/9d056121 }
  /decisions/adr-082-entry-check.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T17:58:45Z, of: cfe693ff/9d056121 }
  /decisions/adr-085-git-first-migration.md: { by: claude-code/claude-opus-5-5, at: 2026-12-09T06:32:18Z, of: cfe693ff/9d056121 }
---

# 記録のない変更を、Adaptraceが最後に書いた内容のハッシュ1つで判定する

## 背景

- 記録のない変更（`stale-generated`）は、今の内容を、記録や依頼の項目の `sha256` と比べて判定していた（ADR-064、ADR-070）
- 項目は `generated`、`verified`、`review_requested` の3か所に分かれている。どれが最後に書かれたかは、`at` から推測するしかない
- 最初は「最も新しい項目とだけ比べる」とする案で実装した。しかし、推測に頼るため、次の場合を個別に扱う必要が生じた
  - 記録と依頼が同じ日時
  - v2.xで、依頼より前の日時で書いた記録
  - `at` を読めない依頼、未来の日時
- 同じ判定を、8か所（`hashDrift`、`frontmatterMoved`、`stamp`、`settle`、`review`、`migrate --reviewed`、`set`、`supersede`）が別々に実装していた。1か所を修正すると別の箇所と食い違い、レビューで重い指摘が続いた

## 決定

### 基準のハッシュ

- 文書に、キー `content_sha256` を1つ置く。値は、Adaptraceが最後に書いた、または記録した時点の内容のハッシュである。形は項目の `sha256` と同じ（`{ frontmatter, body }`、方式の名前付き）

```yaml
generated: { by: human:alice, at: 2026-12-01T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:3a7f...", body: "v1:9c1e..." }
```

- このキーは内容に含めない。ハッシュの対象は今と同じで、`title`、依存関係のキー、`sources`、本文である
- OKF 0.2は独自のキーの追加を認めている（§4.1）

### 判定

- 記録のない変更は、`content_sha256` と今の内容のハッシュが違うことである。日時は使わない
- `content_sha256` がない文書は、判定しない（`missing-content-hash`）

### 書き込むコマンド

- 書き込む前の内容が `content_sha256` と同じなら、書いた後の内容のハッシュを `content_sha256` に書く
- 違えば（記録のない変更があれば）、その変更を記録するコマンドだけが書ける。`stamp`（`generated`、`--verified`）、`review`、`settle --changed`、`migrate --reviewed` である。ほかのコマンド（`set`、`link`、`supersede`、`assess`）は断る。`sync` の取り込みは、この決定では扱わない（下の「結果」）
- 内容を変えない書き込み（`state` の `set` など）は、`content_sha256` を変えない

### 記録と依頼の項目

- `generated`、`verified`、`review_requested` の項目には、`sha256` を書かない。項目は「誰が、いつ」の記録だけにする
- 今ある項目の `sha256` は、移行（下）で読むだけにする。`validate` は、残っていても警告しない
- 項目の `sha256` に頼っていた判定は、`content_sha256` で行う
  - `stamp`：内容が `content_sha256` と同じ文書に `generated` を書くのは、使い方の誤りとして断る。ただし、最新の記録が `generated` より新しい `verified` の場合と、見直しの依頼が残っている場合は書ける
  - `settle --changed`、`review --meaning-changed`：内容が `content_sha256` と同じなら断る
  - `settle --changed`：`review` と同じく、手で変えた `title`、依存関係のキー、`sources` を断る
  - `supersede`：書き換える前に記録のない変更があれば断る

### 移行

- `migrate` は、`content_sha256` のない文書に、次の順で値を入れる
  1. 項目の `sha256` が今の内容と一致するとき：今の内容のハッシュ。比べるのは最も新しい項目である。最新の記録と、それより新しい依頼の最後の項目を使う。同じ日時なら両方と比べる
  2. 初めての移行で、gitで記録の後に変更がないと分かるとき：今の内容のハッシュ（ADR-085）
  3. それ以外：入れない。`missing-content-hash` を示し、人が確認して `migrate <文書> --by` または `--reviewed` で入れる（ADR-082）
- 1は、バンドル全体の `migrate` のたびに実行する。移行した後のバンドルでも実行する。gitは読まない
- 最も新しい項目の `sha256` が今の内容と違う文書は、2と `migrate <文書> --by` の対象にしない。記録の後に変更があったと分かっているためである。人が見直して `--reviewed` で記録する
- `migrate <文書> --reviewed` は、`content_sha256` のない文書で、手で変えた `title`、依存関係のキー、`sources` を、最も新しい項目の `sha256` で判定する
- 項目の `sha256` は、移行で削除しない。ユーザーの文書を必要以上に書き換えないためである

## 理由

- 判定の材料が1つになり、日時から順番を推測しなくてよい。同じ日時、時計のずれ、読めない日時の場合分けがなくなる
- すべてのコマンドが同じ値を使うので、判定が食い違わない
- `content_sha256` は独立した1行なので、記録の項目を書き換えずに追加できる。コメントや引用符付きのキーがある記録も、そのまま残る
- データの形式の変更は、v3.0.0（未リリース）にまとめられる

## 検討した他の案

- 項目の `sha256` のまま、判定を1つの関数にまとめる：食い違いは減るが、日時による推測の問題は残る
- 項目の `sha256` も書き続ける：同じ情報が2か所に残り、食い違いの元になる
- `modified` に `sha256` を加える：`modified` は人が手で書くことも多く、ハッシュのない `modified` と区別しにくい

## 結果

- v3.0.0に入れる。ADR-064とADR-070の「検査」の節は、この決定で置き換える
- 記録を手で書いた場合、`content_sha256` は変わらないので、`stale-generated` は残る（今と同じ）
- 内容を手で以前の記録の時点に戻した場合も、`stale-generated` になる。以前は、古い項目の `sha256` と一致して見逃すことがあった
- このバンドルも移行し、ADRを含むすべての文書に `content_sha256` を追加して、`modified` を更新した。どちらも記録のキーで、ADRの本文と判断は変えていない。ADRを後から書き換えない決まりの例外として扱う。ADR-029の `verified`、ADR-068の日時のキーと同じである
- `sync` の取り込みは、記録のない変更があるタスクにも書き込み、`content_sha256` を更新する。`--resolve backlog` で手の変更を上書きする使い方があるため、一律には断らない。扱いは別に決める
- 見直しの依頼（`review_requested`）を手で削除しても、検出しない。依頼は内容ではなく、`supersede` などの書き換えは `content_sha256` に記録済みのためである。ADR-067の「依頼を記録なしで削除すると検出する」動作は、この決定でなくなる
- skillの説明のうち、項目の `sha256` に触れている箇所を修正する
