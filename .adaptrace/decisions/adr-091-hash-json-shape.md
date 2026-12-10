---
type: Decision
title: content_sha256 の v1 を、JSONと同じ形の値に限る
state: accepted
depends_on:
  - /decisions/adr-064-content-hash.md
  - /decisions/adr-070-content-hash-split.md
  - /decisions/adr-086-content-baseline.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-10T16:59:39Z }
modified: { by: claude-code/claude-opus-5-5, at: 2026-12-10T18:10:40Z }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-10T18:10:40Z }
content_sha256: { frontmatter: "v1:cff0de72d9bd0a5223aea61cd2a7bab99382de8d72d1adbf9321a62ba281959b", body: "v1:7f631e1639b533c119e0ddc57eda0b49be87c16863cedc9f7ef911b317884f1e" }
dependency_sha256:
  /decisions/adr-064-content-hash.md: v1:9b125e778484181bc0a42765daad937c6f2aa1489ffa973bcd2a6b89d74b73e8
  /decisions/adr-070-content-hash-split.md: v1:8900e7ae1dd8b223fc4d085aff056f4b55598dc080ac8ac92f7d609089f70d4f
  /decisions/adr-086-content-baseline.md: v1:3e3d1e134824446c3ac3271e9c38c238d7db932ac5f9efdf064a851defb78474
---

# content_sha256 の v1 を、JSONと同じ形の値に限る

## 背景

- `content_sha256` の `v1` のフロントマター側は、YAMLを読んだ値を `JSON.stringify` でJSONにしてハッシュを取る。仕様は、Bun 1.4.4の `Bun.YAML.parse` の結果を正としていた
- 2026-12-10の2回目の設計のレビューで、次の問題が指摘された
  - タグ、マージキー、文字列でないキーなどの扱いは、YAMLのパーサーによって違う。Bunの結果を正とすると、ほかの実装は同じハッシュを計算できない。Bunの更新で結果が変わると、記録済みのハッシュがすべて食い違う
  - 仕様にBunの結果の例を並べても、すべての場合を挙げられない
- 内容のキー（`title`、依存関係のキー、`sources`）に、これらの書き方を使う理由はない

## 決定

- `v1` の内容のキーは、JSONと同じ形の値で書く。文字列のキーを持つマッピング、リスト、文字列、有限の数、真偽値、`null` である。スカラーは、YAML 1.2のコアスキーマで読む
- YAMLのパーサーによって読み方が違う書き方を内容のキーに使った文書は、`validate` のエラー（`non-json-content`）にする。手で修正する
  - タグ、アンカーとエイリアス、マージキー、明示的なキー
  - 文字列でないキー、同じマッピングで重複したキー
  - 有限でない数
  - コアスキーマとBunで読んだ値が違うもの（`-0x1f` はBunでは数、コアスキーマでは文字列。2の64乗を超える16進数はその逆）
  - 最上位のマージキーと明示的なキー、タグやアンカーを付けた最上位のキー。内容のキーを設定しうるため
  - パーサーによって読み方が違う文字列（YAMLが許さない制御文字、サロゲートのエスケープ、フロントマターの最後にある `|`・`>` のブロックスカラー）
  - 検査が読めない書き方
- 検査は、フロントマターをYAML 1.2のコアスキーマで読み直す小さなパーサーで行う。タグなどは、読んだ後の値に跡が残らないため、文字列から調べる。内容のキーは、読み直した値をBunの値と比べ、違えばエラーにする。検査の誤りは、見逃しでなく、値の違いとして現れる。内容のキーの外は調べない
- 仕様から、Bun固有の結果の例を削除する。ハッシュの計算の規則（`JSON.stringify`、キーの順、数の書き方）は変えない。記録済みの `v1` の値は、そのまま使える

## 結果

- ほかの実装は、YAML 1.2のコアスキーマとJSONの規則だけで、同じハッシュを計算できる
- これらの書き方を内容のキーに使っていた文書は、`validate` のエラーになる。`stamp`、`review`、`generated` を書く `set` は、その文書を断る。手で修正してから記録する
- 内容のキーの外（`state` など）には、タグやアンカーを使ってよい

## 検討した案

- Bunの結果を正とし、例を増やす：すべての場合を挙げられず、ほかの実装が計算できないため、採らない
- 値を読んだ後に検査する：タグやマージキーの跡が値に残らないため、採らない
- 文字列を記号で調べるだけにする（最初の実装）：複数行のスカラー、ブロックスカラー、フローなどの組み合わせで、見逃しと誤検出が続いたため、採らない。読み直して比べれば、Bunとコアスキーマの違いも見つかる
- 新しい方式（`v2`）にする：記録済みの値はJSONと同じ形の文書では変わらないため、方式は変えない
