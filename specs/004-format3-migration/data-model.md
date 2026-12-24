# Data Model: `format: 3`

## 加わるキーと変わるキー

| キー | 対象 | 変更 | 内容のハッシュ |
| --- | --- | --- | --- |
| `state` | すべて | 廃止。`work_state` と `decision_state` に分ける | 含めない |
| `work_state` | Task、Issue、Risk、Milestone、Change Request | 新設。文字列 | 含めない |
| `decision_state` | Change Request、Decision、Approval | 新設。文字列 | 含めない |
| `decisions` | Change Request | 新設。`decide` だけが書く | 含めない |
| `finalized` | 書き換えない型と版の文書 | 新設。この機能では `migrate` だけが書く | 含めない |
| `amends` | 書き換えない型と版の文書 | 新設。1つのパス | 含める |
| `superseded_by`、`amended_by` | 確定した文書 | 新設。写し | 含めない |
| `content_sha256` | 記録のある文書 | 方式が `v2` になる | 対象外 |
| `dependency_versions` | 記録のある文書 | `standing`、`to`、`amended` が加わる。形は [specs/003-lifecycle-core/data-model.md](../003-lifecycle-core/data-model.md) に従う | 含めない |

## 移行で書く `finalized`

```yaml
finalized: { by: human:sato, at: 2026-11-20T10:00:00+09:00, supersedes: /decisions/adr-001.md, migrated: true }
```

| 項目 | 値 |
| --- | --- |
| `by`、`at` | `generated` の `by` と `at` |
| `supersedes` | 効力のある置き換えの対象。1つならパス、複数ならリスト。却下した文書には書かない |
| `migrated` | `true`。移行で書いたことを示す |

- 書く条件はER-003に従う。`generated` に `by` と `at` がそろわなければ、書かない
- `agreed_by`、`agreed_at`、`basis` は書かない

## `decisions`

| 項目 | 必須 | 値 |
| --- | --- | --- |
| `state` | はい | 判断の値。`decision_state` と同じ文字列 |
| `by`、`at` | はい | 記録した人と日時 |
| `content` | はい | 判断した時点の `content_sha256` の短縮形（8桁/8桁） |
| `agreed_by` | いいえ | 判断した人 |
| `agreed_at` | いいえ | 判断した日付か日時 |
| `basis` | いいえ | 根拠の文書のバンドル絶対パス |
| `resource` | いいえ | 判断した時点の `resource` の値（ADR-150） |
| `resource_sha256` | いいえ | 判断した時点の `resource_sha256` の値。`resource` がローカルのファイルを指すときだけ書く（ADR-150） |

- 1件を1行で書き、末尾に加える。マージで順序が変わることがあるので、最後の判断は `at` が最も新しい項目とする
- `decision_state` は、最後の判断の `state` と同じ値にする。同じ書き込みで両方を書く
- 移行した変更要求には `decisions` がない。`changed-after-approval` は調べない

## 判断の結果

`decision_state` の値を、次の4つに分ける。大文字と小文字、前後の空白は区別しない。

| 結果 | 既定の値 |
| --- | --- |
| 承認 | `accepted`、`approved` |
| 却下 | `rejected` |
| 保留 | `deferred` |
| 未決 | 上のどれでもない値と、値がないとき |

`adaptrace.yml` の `decision_states` で、独自の値を承認、却下、保留に対応させる。`conflicts` の `--settled` は残し、指定したときは決着した値の一覧を置き換える。

## 移行の計画

| 項目 | 内容 |
| --- | --- |
| `changes` | 文書ごとの、パス、前後の内容、行った処理 |
| `config` | `adaptrace.yml` の新しい内容 |
| `refused` | 断る理由。文書、コード、修正するキーと今の値、続けて実行するコマンド |
| `confirm` | 人が確認する項目 |

処理の種類は、`state`、`finalized`、`copies`、`hash`、`dependencies` である。`format: 2` までの処理は、今の名前（`dates`、`baseline`、`hash`、`reviewed`、`dependencies`）を使う。

`confirm` の種類は次のとおりである。

| 種類 | 場面 |
| --- | --- |
| `decision-unknown` | 完了した変更要求で、判断の状況が分からない |
| `state-left` | 型から移し先が決まらず、`state` を残した |
| `not-finalized` | 決定か承認に、対応の分からない値がある。または、`generated` がそろわない |
| `retired-dependency` | 廃止した文書に依存している。見直し済みかは分からない |

## 移行の状態

```text
format なし / 1 ──migrate──▶ format: 2 ──migrate <文書>（記録）──▶ format: 2 ──migrate──▶ format: 3
                                                                     │
                                                                     └─ 断る理由があれば、何も書かない
```

`format: 3` で `migrate` を実行すると、`content_sha256` が `v1` の文書だけを、同じ条件で移す。比べる移行前の状態は、その文書の `v1` の記録と、今のバンドルの依存先である。
