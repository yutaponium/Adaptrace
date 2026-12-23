# Contract: 共通の関数

機能3〜6が使う関数の、追加と変更を決める。機能1の関数は [specs/003-lifecycle-core/contracts/functions.md](../../003-lifecycle-core/contracts/functions.md) に従う。名前は実装で変えてよいが、役割は分けない。

## `core/`

| ファイル | 関数 | 役割 |
| --- | --- | --- |
| `version.ts` | `versionOf`、`sameVersion`、`ownOf`、`hasRecord` | 文書の版と、`of` の値 |
| `hash.ts` | `contentHash` | 対象のキーと方式の名前を受け取る。既定は `v2` |
| `look.ts` | `writeLooks` | `dependency_versions` を書く。見直し、作成、編集の3つの場面を受け取る |
| `state.ts` | `isDone`、`outcomeOf` | 完了か、判断の結果（承認、却下、保留、未決）。`lifecycle.ts` も `outcomeOf` を使う |
| `finalized.ts` | `finalizedOf`、`withFinalized` | `finalized` の値を作り、文書に書く。機能3の `finalize` も使う |
| `lifecycle.ts` | `isRetired` | 廃止か。判定できない文書では、理由を返す |

`writeLooks` の場面ごとの動作は、次のとおりとする。

| 場面 | 動作 |
| --- | --- |
| 見直し | すべての依存先を、今の見え方で書く。残す見直しの依頼の `because` の文書によって見え方が変わりうる依存先だけは変えない。判定は `needsReview` と同じ関数で行う |
| 作成 | すべての依存先を、今の見え方で書く |
| 編集 | 項目は変えない。書く前の内容に合う項目の `of` だけを、書いた後の値にする。記録のなかった文書に初めて記録を書くときは、前から依存していて項目のない依存先を、今の見え方で書く（ADR-090） |

廃止した依存先も、見直しの場面で書く。今の `nextSeen` が除いている点を改める（specs/003 のER-016）。

## `checks/`

| ファイル | 関数 | 役割 |
| --- | --- | --- |
| `actions.ts` | `judge`、`actionsOf` | 変えない。断るコードだけを、対処の種類ごとに分ける |
| `lifecycle-check.ts` | `lifecycleIssues` | `validate` に加える検査。段階の判定は `phaseOf` の結果を使う |

## `records/`

| ファイル | 関数 | 役割 |
| --- | --- | --- |
| `migrate/index.ts` | `planMigrate` | 今の `format` から、1段階先への計画を作る |
| `migrate/to3.ts` | `planFormat3` | `format: 3` への計画。何も書かない |
| `migrate/verify.ts` | `meaningChanges` | 移行の前後の、効力、置き換え先、見直しの対象の違い。なければ空 |
| `decide.ts` | `planDecide` | 判断の記録の計画 |
| `show.ts` | `showDocument` | 文書1件の内容、依存関係、段階、できる操作 |

守ること：

- 書き込みのコマンドは、固有の条件より先に `judge` を呼ぶ。`judge` が断ったら、その `refusal` をそのまま返す
- 書き込みのコマンドは、`withCopies` で写しをそろえた内容に、自分の変更を加える
- `migrate/format2/` は、`migrate/` の外から読み込まない。`scripts/check-deps.ts` が検査する
- `supersedes` の対象の一覧、廃止、行き先を、`lifecycle.ts` のほかで計算しない
