# Data Model: 合意した内容を版として残す

データの形式の版は `format: 3` のまま変えない。加えるキーは `snapshot` と `origin`、`finalized` の `file` と `members` である。どれも内容のハッシュに含めない。

## 版の文書

```yaml
type: Requirements Specification
title: 要件定義書 v2
supersedes: /snapshots/要件定義書-v1.md
derived_from: [/change-requests/cr-003.md]
snapshot:
  version: v2
  of: /requirements/要件定義書/
  members:
    - { path: /requirements/要件定義書/概要.md, body: "4e07…" }
    - { path: /requirements/要件定義書/受注/登録.md, body: "9c1e…" }
  files:
    - { from: /images/flow.png, path: /references/要件定義書/v2/flow.png, sha256: "7d86…" }
  by: human:sato
  at: 2026-12-29T10:00:00+09:00
```

| 種類 | キー |
| --- | --- |
| 作成の記録 | `snapshot` |
| 依存関係 | `supersedes`（1つ）、`derived_from`（変更要求だけ）。暫定版には、どちらも書かない |
| ファイル | `resource`、`resource_sha256`。ファイルを指す発行元で、写しを置いたときだけ |
| ほかのコマンドと同じ記録 | `created`、`generated`、`modified`、`content_sha256`、`dependency_versions` |

- `dependency_versions` には、変更要求に加えて、前の版の見え方を書く
- 作り直すときは、`created` を残し、型と題は `contracts/cli.md` の順に決める。ほかのキーと本文は、すべて書き直す
- `status` は書かない。`finalized` がないことが、下書きを表す

## 作成の記録（`snapshot`）

| キー | 型 | 条件 |
| --- | --- | --- |
| `version` | 空でない1行の文字列 | 必須 |
| `of` | バンドル絶対パス。ディレクトリは `/` で終わる | 必須 |
| `members` | `path` と `body` の組のリスト。結合した順 | ディレクトリと、ファイルを指さない文書で必須。同じパスは1回だけ |
| `sha256` | 16進数64桁 | ファイルを指す文書で必須 |
| `files` | `from`、`path`、`sha256` の組のリスト | 本文が参照するファイルがあるとき。`--no-copy` では `path` を書かない |
| `provisional` | `true` | `--force` のときだけ |
| `unfinished` | `path` と `reasons` の組のリスト | `provisional` のときだけ必須。`reasons` は、断る理由のコードのリスト |
| `by`、`at` | 行為者、UTCとの時差のある日時 | 必須 |

- `members` の `body` は、`content_sha256` の本文側から、方式の名前（`v2:`）を除いた値とする。本文側の計算はどの方式でも同じなので、移行で書き換えなくてよい（ER-016）
- `sha256` は `fileSha256` の値である。`resource_sha256`、`review --files` の値と同じになる
- ADR-138の2にない項目は、`files` の `from` だけである。作り直しと検証の案内で、元のファイルを示すために書く
- 形が違う文書は、`validate` が `invalid-snapshot` のエラーで示す。コマンドは `validate-errors` で断る

## 確定の記録（`finalized`）に加える項目

| キー | 型 | 条件 |
| --- | --- | --- |
| `file` | `name` と `sha256` の組 | `--original` を渡したとき。`name` は元のファイル名だけとし、場所は書かない |
| `members` | 次のどれかのリスト。`path` と `body`、`path` と `sha256`、`path` と `removed: true` | `--member` を渡したとき |

`file` を書いて写しを置いたときは、同じ書き込みで `resource` と `resource_sha256` も書く。どちらも内容のハッシュに含まれないので、`content_sha256` は変わらない。

```yaml
finalized:
  amends: /snapshots/契約書-v1.md
  file: { name: 覚書_署名済み.pdf, sha256: "2c26…" }
  members:
    - { path: /agreements/契約書/第5条.md, body: "a1b2…" }
    - { path: /agreements/契約書/第9条.md, removed: true }
  by: human:sato
  at: 2026-12-29T15:00:00+09:00
```

## 項の由来（`origin`）

| キー | 型 | 条件 |
| --- | --- | --- |
| `document` | バンドル絶対パス。文書を指す | 必須 |
| `sheet`、`item` | 空でない1行の文字列 | 任意 |

依存関係ではない。`graph`、`impact`、`stale` はたどらない。

## 計算で求める値

キーには書かない。どれも、共通の関数が1つだけ答える（[contracts/functions.md](./contracts/functions.md)）。

| 値 | 内容 |
| --- | --- |
| 未完了 | 項ごとの、理由のコード、メッセージ、次のコマンド |
| 暫定版 | 理由。`forced`（`--force` で作った）、`amended-since`（前の版の改定が変わった） |
| 最新の版 | 発行元ごとの、効力のある最新の版 |
| 最後に合意した内容 | 項ごとの、本文のハッシュかファイルのSHA-256か削除、合意した日時、合意した文書 |
| 合意していない変更 | 違いのある発行元と、比べた文書 |

## 前の版との違い（`SnapshotDiff`）

| 項目 | 内容 |
| --- | --- |
| `added`、`changed`、`removed` | 項のパス。`changed` には、指している変更要求を付ける |
| `reordered` | 両方の版にあり、互いの順序が変わった項 |
| `withoutRequest` | 違いがあり、新しい変更要求を指していない項。範囲は `spec.md` のFR-006に従う |

比べる相手は、前の版の `members` とする。変更要求の収集だけは、最後に合意した内容と比べる（ER-007）。覚書で合意した項は、前の版とは違うが、最後に合意した内容とは同じである。このような項は、`withoutRequest` に含めない。

最初の版では、比べる相手がないので、すべての項を `added` とし、`withoutRequest` は空にする。

## 状態遷移

`spec.md` のER-012の表に従う。この機能が加える遷移は、次の2つである。ほかは機能3と同じ関数で決まる。

| 遷移 | コマンド |
| --- | --- |
| なし → 下書き | `snapshot` |
| 下書き → 下書き | `snapshot` のやり直し |
