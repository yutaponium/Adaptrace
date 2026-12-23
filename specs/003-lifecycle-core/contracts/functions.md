# Contract: 共通の関数

機能2〜6が使う関数の、入力と結果を決める。CLIとMCPの出力は、この機能では変えない。名前は実装で変えてよいが、役割は分けない。

## `src/core/lifecycle.ts`

| 関数 | 入力 | 結果 |
| --- | --- | --- |
| `lifecycleOf` | バンドル、書き換えない型の一覧、判断の値の対応 | 逆引きを持つ、読み取り専用の値。下の関数に渡す |
| `phaseOf` | 逆引き、パス | 段階、廃止の理由、クラス、版か。または、判定できない理由 |
| `standingOf` | 逆引き、パス、除く文書 | `live`、`rejected`、`retired` |
| `destinationOf` | 逆引き、依存先のパス、依存元のパス | 行き先のパス |
| `amendedBy` | 逆引き、パス | 効力のある改定をした文書のパス。パスの順 |
| `copiesOf` | 逆引き、パス | `status`、`superseded_by`、`amended_by` のあるべき値と、今の値との違い |
| `withCopies` | 逆引き、パス、変更する前の文書の内容 | 写しをあるべき値にそろえた内容。コマンドの変更は、この結果に加える。順番が逆だと、人が書いた中止を、残っていた写しとして消すおそれがある。安全に書き換えられなければ、理由（今の `unsafe-edit`） |

## `src/core/look.ts`

| 関数 | 入力 | 結果 |
| --- | --- | --- |
| `lookOf` | 逆引き、依存先、見る文書（省略できる） | 見え方 |
| `entryOf` | 見え方、文書の `of` | `dependency_versions` に書く項目 |
| `reviewStateOf` | 逆引き、パス | 比べる依存先ごとの、比較の結果と `since` |
| `needsReview` | 逆引き、起点か全文書 | 間接の依存元を含む、見直しが必要な文書と理由（FR-022） |

- 見る文書を省略すると、自分の改定と置き換えを除かない見え方になる。版が、前の版の見え方を記録するときに使う（ADR-138）
- 依存関係を外す前の確認（FR-021）は、`reviewStateOf` の結果から、外す依存先の行を使う
- パスを比べる処理は `lifecycle.ts` の1つの関数に置く。機能5で、`moved` をたどる変換を加える（FR-018b）

## `src/checks/actions.ts`

| 関数 | 入力 | 結果 |
| --- | --- | --- |
| `judge` | 逆引き、パス、操作、操作の内容（省略できる） | 操作の判定 |
| `actionsOf` | 逆引き、パス | すべての操作の判定。`judge` を操作ごとに呼ぶ |

操作は次のとおりである。

| 操作 | 渡せる内容 |
| --- | --- |
| `review` | 本文が変わっているか、フロントマターが変わっているか、意味が変わったか、変わったファイルのキー（`resource`、`sources`） |
| `stamp` | 本文が変わっているか、フロントマターだけが違うか |
| `link-add`、`link-remove` | キーと依存先 |
| `set` | キーと、新しい値 |
| `move` | 新しいパス |
| `cancel`、`reopen-draft`、`unset-status` | なし |
| `finalize`、`revoke`、`snapshot-source`、`decide` | なし。段階だけで決まる可否を返す。後に続く変更がある文書の `revoke`（ADR-138の10）など、ほかの条件は、それぞれのコマンドが確認する。`decide` は変更要求だけに使える（ER-010a） |
| `supersede-target`、`amend-target` | なし。この文書を、置き換えや改定の対象にできるか |

守ること：

- `actionsOf` の結果と、内容を渡さない `judge` の結果は、いつも同じである（FR-012）
- `refused` には、`message` と、次の手順がある（FR-011）。次の手順がコマンドで表せるときは `command` に、表せないときは `message` に書く
- 段階で断るときのコードは `phase-not-allowed`、循環は `dependency-cycle` とする。判定できない文書では、`record-to-fix`、`unreadable-frontmatter`、`invalid-config` のうち、原因を表すコードを使う
- 循環の経路は、最も短い1つとする。同じ長さなら、パスの順で最初のものとする

## `src/core/write-file.ts`

| 関数 | 入力 | 結果 |
| --- | --- | --- |
| `replaceFile` | 絶対パス、新しい内容 | なし。失敗したらエラーを投げ、元の内容を残す |

- 既存のファイルだけを対象にする。ファイルがなければエラーにする
- 書き込む前の読み直し（`changedSince`）は、今と同じく呼ぶ側が行う

## `src/core/config.ts`

| 関数 | 入力 | 結果 |
| --- | --- | --- |
| `readRecordTypes` | バンドルのルート | 型の一覧。または、読めない理由 |
| `readDecisionStates` | バンドルのルート | 判断の値の対応。または、読めない理由 |
