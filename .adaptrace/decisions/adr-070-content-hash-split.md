---
type: Decision
title: 内容のハッシュをフロントマター側と本文側の2つにし、見直しの依頼にも記録する
decision_state: accepted
depends_on:
  - /decisions/adr-064-content-hash.md
  - /decisions/adr-065-review-requested.md
  - /decisions/adr-066-review-request-not-record.md
  - /decisions/adr-067-review-request-removal.md
  - /decisions/adr-069-stale-generated-before-supersede.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-03T23:40:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-03T23:40:00+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-03T23:40:00+09:00, sha256: { frontmatter: "v1:8e74a0636ff6dd0fcfd58b07284243891533442a0170753e7c397e0a2fd47f0a", body: "v1:5f30f507878e6dc52a3f22094a29e5a917f6131c2b7724b8b29e194fbc5a009a" } }
content_sha256: { frontmatter: "v2:39540c179373cf13a4bf843fd675469d787896f10a44a3d012ef2a9b0bd76d0e", body: "v2:5f30f507878e6dc52a3f22094a29e5a917f6131c2b7724b8b29e194fbc5a009a" }
dependency_versions:
  /decisions/adr-064-content-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: 39540c17/5f30f507 }
  /decisions/adr-065-review-requested.md: { by: claude-code/claude-opus-5-5, at: 2026-12-01T22:25:39+09:00, of: 39540c17/5f30f507 }
  /decisions/adr-066-review-request-not-record.md: { by: claude-code/claude-opus-5-5, at: 2026-12-01T23:45:06+09:00, of: 39540c17/5f30f507 }
  /decisions/adr-067-review-request-removal.md: { by: claude-code/claude-opus-5-5, at: 2026-12-02T09:43:21+09:00, of: 39540c17/5f30f507 }
  /decisions/adr-069-stale-generated-before-supersede.md: { by: claude-code/claude-opus-5-5, at: 2026-12-03T23:15:26+09:00, of: 39540c17/5f30f507 }
---

# 内容のハッシュをフロントマター側と本文側の2つにし、見直しの依頼にも記録する

## 背景

ADR-064は、内容（本文、`title`、依存関係のキー、`sources`）全体で1つのハッシュを記録すると決めた。実装の前に、次の3点が残っていた。

- ハッシュが1つでは、どちら側が変わったかを `stale-generated` の案内で示せない。`supersede` の付け替えがフロントマターだけを変えたことも確認できない
- 本文の正規化の手順 `v1` を決めていなかった
- `supersede` の付け替えを `stale-generated` で警告しないため、ADR-066とADR-069は、gitの履歴から「付け替えだけの変更か」を推測している。この推測の例外が多く、ADR-069の実装（PR #44）ではレビューの指摘が収束しなかった

ADR-065は、ADR-064の実装後に `review_requested` の項目も `sha256` を持つとしていた。これを使えば、推測なしで付け替えだけの変更を判定できる。

## 決定

### ハッシュの形

- `sha256` を、フロントマター側と本文側の2つの値を持つマップにする。ADR-064の1つの値を、この決定で置き換える
- 各値の先頭には、ADR-064のとおり正規化の方式の名前を付ける。片側の正規化だけを変えても、もう片側の記録は無効にならない
- `generated`、`verified` の各項目、`review_requested` の各項目が、同じ形の `sha256` を持つ

```yaml
generated: { by: human:alice, at: 2026-12-01T10:00:00+09:00, sha256: { frontmatter: "v1:3a7f...", body: "v1:9c1e..." } }
```

### フロントマター側の `v1`

- 対象は、`title`、依存関係のキー、`sources` である。`sources` の各項目の `sha256` は除く（ADR-022の見直しの記録であり、内容ではないため）
- `generated` を進めるかの判定（`contentChanged`）と同じ規則で計算する。判定とハッシュが食い違わないようにするためである
  - 解析した値を使う。YAMLの解析は、YAML 1.2のコアスキーマに従う
  - キーの名前順に並べたJSONにする。キーがないことと `null` は、どちらも `null` とする
  - 依存関係のキーは、文書のパスから解決したバンドル絶対パス（`.md` なし）の集合にし、並べ替えて重複を除く。1つの値とリスト、相対パスと絶対パスは同じに扱う。並べ替えはUTF-16のコード単位の順とする
- 文書を移動しても、ハッシュは変わらない。依存先を移動してパスを書き換えた場合は変わる（ADR-069と同じ扱い）

### 本文側の `v1`

- 今の `parseDocument` と `bodyText` と同じ処理にする
  - 先頭のBOMを除く
  - CRLFをLFにそろえる
  - 本文の先頭の空行と、末尾の空白・空行を除く
- 行末の空白は除かない。Markdownでは、行末の2つの空白が改行の意味を持つためである
- Unicodeの正規化（NFC）はしない
- UTF-8で符号化してハッシュを取る

### 見直しの依頼のハッシュ

- `supersede --write` は、`review_requested` の項目に、書き換えた後の内容の `sha256` を記録する
- ハッシュのある文書の `stale-generated` は、次の順に判定する
  1. 今の内容のハッシュが、最新の記録（`generated` と `verified` の項目のうち、`at` が最も新しいもの）と同じなら、警告しない
  2. 1で違っても、`review_requested` のどれかの項目と同じなら、警告しない。Adaptraceが書き換えた後に、だれも内容を変えていないと分かるためである
  3. どちらとも違えば、`stale-generated` を出す。案内では、フロントマター側と本文側のどちらが変わったかを示す
- 依頼のハッシュは、日時ではなく値の一致で使う。ADR-067で、依頼の `at` を判定に使わないと決めたためである
- 見直した人が依頼の項目を削除したのに、`verified` も `generated` も書かなければ、2が使えなくなり `stale-generated` が出る。ADR-067の「項目を削除し、`verified` か `generated` を書く」を検査で確かめられる
- ハッシュのある文書では、ADR-066とADR-069の付け替えの推測を使わない。ハッシュのない文書には、移行の期間のgitの検査とともに残す。次のメジャーバージョンでgitの検査を削除するとき、推測もあわせて削除する

### 記録を更新するコマンド

- ADR-064で実装のときに決めるとした名前は、`stamp` とする。`adaptrace stamp <文書>` は `generated` を、`--verified` では `verified` を書く

## 理由

- ハッシュを2つにすると、`stale-generated` の案内で変わった側を示せる。`supersede` が本文を変えていないことも、本文側のハッシュで確かめられる
- 判定とハッシュを同じ規則で計算すれば、`generated` を進めない変更でハッシュが変わる、という食い違いが起きない
- NFCにそろえる必要はない。エディターが本文をNFDに書き換えることはまれで、その場合も `verified` で済む。そろえるなら、`contentChanged` の判定も変える必要がある
- 依頼のハッシュを値の一致で使えば、gitの履歴からの推測が要らない。`--at` に過去の日時を渡しても判定は変わらない

## 検討した他の案

- ハッシュを1つの文字列にし、2つの値を区切りでつなぐ（`v1:<64桁>.<64桁>`）：区切りの意味が仕様を読まないと分からず、片側だけ方式を変えられない
- ハッシュを1つのまま（ADR-064のとおり）：変わった側を示せず、付け替えだけの変更も確認できない
- 依頼も最新の記録の候補に入れ、`at` で比べる：`--at` に過去の日時を渡すと `generated` の方が新しくなり、誤って警告する
- 依頼にはハッシュを記録せず、ADR-069の推測を残す：推測の複雑さが残る
- 本文をNFCにそろえる：上の理由で不要とした

## 残る課題

- フロントマター側のハッシュは、YAMLを解析した値に依存する。ほかのツールで同じ値を計算するには、仕様の解析の規則に従う必要がある
- 単独のCRの改行は、`v1` ではそのまま扱う。実際にはほぼ使われない
