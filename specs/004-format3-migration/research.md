# Research: `format: 3` への移行と、共通の判定への切り替え

## R1. 古い形式の隔離

- **Decision**: `format: 2` の見直しの判定、`dependency_versions` の書き込み、`v1` のハッシュを、`src/records/migrate/format2/` に置く。`src/core/seen.ts` は次のように分ける
  - 版と `of` の計算（`versionOf`、`sameVersion`、`ownOf`、`hasRecord`、`seenKey`）は `core/version.ts` に移し、今後も使う
  - 比較と書き込み（`dependencyState`、`nextSeen`、`seenFromDates` など）は `format2/` に移す
  - `format: 3` の書き込みは `look.ts` に加える
- **Rationale**: `format: 2` を読む処理は `migrate` だけに残す（ER-015）。移行の前の記録（`--stamp`、`--reviewed`）は、`v1` のハッシュと古い項目を書くので、新しい `stamp.ts` と `review.ts` では代用できない
- **Alternatives considered**: 今の関数に形式の引数を加える。ふだんのコマンドに古い形式の分岐が残るので採らない。v3.3.0の実行ファイルを呼ぶ。ADR-135で採らないと決めている

`hash.ts` の `contentHash` は、対象のキーと方式の名前を引数で受け取る。`contentOf` は、書いていないキーも値なしとして計算に含める。そのため、`amends` のない文書でも、`v2` のフロントマター側の値は `v1` と違う。`of` の書き換えは、すべての記録のある文書で要る。

## R2. 移行の計画と自己検査

- **Decision**: 次の順に行う。1つでも断る理由があれば、一覧を示して終わる
  1. 前提を確認する（gitの状態、設定、読めない文書、記録と違う文書、安全に書き換えられない文書）
  2. 文書ごとに新しい内容を作る（状態、`finalized`、写し、ハッシュ、`dependency_versions` の順）
  3. 移行後のバンドルをメモリ上で作り、移行前と比べる（`verify.ts`）
  4. 直前の読み直しをして、文書、`adaptrace.yml` の順に書く
- **Rationale**: 置き換えの組み合わせの表は、人が読む案内を決めるために使う。表に漏れがあっても、3の比較が違いを見つけるので、意味の変わる移行は書き込まれない
- **Alternatives considered**: 表の条件だけで断る。条件の漏れがそのままデータの誤りになる

`verify.ts` が比べるものは、次の3つである。移行の前は `format2/` の判定、後は機能1の判定を使う。

| 比べるもの | 移行の前 | 移行の後 |
| --- | --- | --- |
| 廃止か | `status: deprecated` | 段階が `retired` |
| 置き換え先 | 廃止した文書を `supersedes` で指す文書 | 行き先の文書 |
| 直接の見直しの対象と、その依存先 | `dependencyState` の `since` が `null` でないもの。廃止した依存先と、廃止した文書は除く | `reviewStateOf` の `changed` |

違いがあり、表の組み合わせに当たらないときは、文書と違いを示して断る。段階を判定できない文書があるときも断る。

## R3. `dependency_versions` の移し方

- **Decision**: 依存先ごとに、次のとおりにする
  - `format: 2` で見直し済み：今の見え方を `entryOf` で作って書く。`of` は `v2` の値にする
  - 項目がない（`never`）：書かない
  - 依存先の版が違う（`dependency`）：`by` と `at` を残し、`of` だけを `v2` の値にする
  - 別の内容のときの項目（`content`）：何も変えない
  - 廃止した依存先：今の見え方を書く。文書を、見直しの候補としてプレビューに示す
- **Rationale**: 見直していない変化は、移行の後も違いとして残る。廃止した依存先は、v3.xが比べていないので、書いても、示されていた変化は消えない（ER-008、FR-011）
- **Alternatives considered**: すべての項目を今の見え方で書き直す。見直していない変化を隠す

版が違う項目で、依存先が置き換えられている場合は、廃止した依存先に当たるので、最後の行に従う。

## R4. `status` の判定の集約

- **Decision**: 切り替えの前のPRで、`frontmatter.status === "deprecated"` を直接調べる処理を、`core/impact.ts` にある `isDeprecated` と同じ1つの関数に集める。切り替えのPRで、中身を `phaseOf` に変える。廃止した依存先をたどる処理は、`destinationOf` に置き換える
- **Rationale**: 同じ調べ方が `analysis/`、`llm/`、`backlog/`、`records/`、`checks/`、`core/`、`cli/`、`mcp/` に散らばっている。先に集めると、切り替えのPRの差分が判定の変更だけになる
- **Alternatives considered**: 切り替えのPRでまとめて変える。差分が大きく、動作を変えない変更と変える変更を見分けにくい

段階を判定できない文書は、廃止とも有効ともみなさない。各コマンドは、結果とは別に、判定できない文書と理由を示す。

## R5. 断る理由のコード

- **Decision**: `phase-not-allowed` を4つに分け、`deprecated-document` を廃止する

| コード | `action` | 使う場面 |
| --- | --- | --- |
| `phase-not-allowed` | `fix-command` | 別のコマンドを使う。先に再開する、`decide` を使う、`snapshot` をやり直すなど |
| `phase-fix-by-hand` | `fix-by-hand` | 人がファイルを戻すか修正する。変わった `resource` のファイル、`finalized` と違う `supersedes` など |
| `phase-ask-person` | `ask-person` | 方法が2つ以上ある。置き換えるか一部を改めるかなど |
| `phase-nothing-to-do` | `nothing-to-do` | すでに求める段階である |

- **Rationale**: 1つのコードには、対処の種類が1つだけ決まる（ER-017）。エージェントが、メッセージを読まずに次の行動を選べる
- **Alternatives considered**: `action` だけをコードと独立に変える。ADR-107の決まりに反する

代わりに実行するコマンドが1つに決まるときは `phase-not-allowed`、2つ以上あり、人の知識で選ぶときは `phase-ask-person` とする。廃止した依存先を指すときの `deprecated-target` は、段階ではなく依存先の選び方の問題なので残す。この決定は、PR 2のADRに書く。

## R6. 移行の前のバンドルの扱い

- **Decision**: 移行の前のバンドルでは、コマンドを次のように分ける

| コマンド | 動作 |
| --- | --- |
| `info` | 動く。移行が必要だと示す |
| `today`、`unrecorded`、`init` | 動く。文書の段階も記録も読まない |
| `migrate` | 動く |
| そのほか（照会、書き込み、`validate`、`body`、MCPのツール） | `older-format` か `no-config` で断り、`migrate` を案内する |

- **Rationale**: `format: 2` の文書を新しい判定で読むと、すべての決定が下書きに見える（ER-015、FR-026）。`newer-format` を断る共通の入口（ADR-141）に、この条件を加えれば済む
- **Alternatives considered**: 警告を出して続ける（今の `compareWarning`）。誤った結果を示すので採らない

`format: 3` のバンドルに、マージで `v1` のハッシュの文書が入ることがある。この文書は、文書ごとに次のとおり扱う（FR-026）。

- 記録するコマンドは、共通の検査の段階で `older-hash-method` で断り、`migrate` を案内する
- 照会のコマンドは、この文書と、これに依存する文書の関係を、`unknown` に理由とともに示す。ほかの文書の結果は、ふだんどおりに示す
- 記録のない変更があれば、`migrate <文書> --stamp` か `--reviewed` で記録してから移す。受け付けなければ、記録も移行もできない行き止まりになる
- この決まりは見直しの対象の判定を変えるので、実装の前に `tests/model/` のモデルに加える（原則VIII）
- `core/hash.ts` は、`v1` を「古い方式」と見分けるだけで、計算はしない。計算は `format2/` に置く（ER-015）

## R7. `format` を1段階ずつ進める方法

- **Decision**: `format` がないか `1` のバンドルでは、`migrate --write` は `format: 2` までを書いて終わり、もう一度実行するよう案内する。`format: 2` のバンドルでは、`format: 3` までを書く
- **Rationale**: 記録のない変更を、間で人が記録する（spec のEdge Cases）。1回目の差分をコミットしてからでないと、2回目はコミットしていない変更で断られる。段階ごとの差分が分かれる
- **Alternatives considered**: 記録のない変更がなければ、続けて `format: 3` まで進める。動作が2通りになるので採らない

`config.ts` の `configText` は `FORMAT` を書くので、`format: 2` を書く処理では版を引数で渡す。

gitの条件は、`format: 3` への移行では、コミットしていない変更と、gitが無視する文書だけを確認する。gitの日時は使わないので、浅いcloneは断らない。gitの外では `--no-git` を必須とし、バンドルのコピーを作ってから付けるよう案内する。

## R8. 状態の読み取りと、判断の後の変更

- **Decision**: 完了と、判断の結果（承認、却下、保留、未決）を求める関数を `core/state.ts` に置く。判断の結果を求める処理は、機能1の `lifecycle.ts` の中から移し、両方が同じ関数を使う。`changed-after-approval` は、最後の判断が承認で、次のどれかのときに示す
  - `generated.at` が、その判断の `at` より新しい（意味の変更を記録した。本文を変えない場合も含む）
  - `content` のフロントマター側の値が違う（`changes` などの依存関係を変えた）
  - `content` の本文側の値が違い、`generated` と判断のどちらよりも後の `verified` がない（承認していない本文が、マージで入った）。承認後に誤字を修正すると、必ずこの `verified` が残る。両方より後に別の見直しがあれば区別できないので、示さない
  - `resource` が、承認したときと別のファイルかURLを指す。または、同じファイルのSHA-256の記録が違い、本文と同じ条件の `verified` がない（ADR-150）
- **Rationale**: 本文の誤字の修正は `verified` に記録されるので、どちらにも当たらない。`link --add changes=...` は `generated` を進めないので、フロントマター側の値で見つける
- **Alternatives considered**: `generated` だけで判定する。`changes` を加えても警告が出ない。`decisions` に `changes` の写しを加える。ADR-136の形を変えることになる

この方法では、`depends_on` だけを変えたときも警告する。承認の前提が変わった可能性があるので、仕様でも、依存関係のどの変更でも警告すると決めた（FR-032）。

## R9. 文書1件を読むコマンド

- **Decision**: `adaptrace show <文書>` を加える。MCPの `read_document` と同じ関数を使い、同じ内容を返す
- **Rationale**: `actions` は、文書1件を読む出力だけに加えると決めた（FR-027）。今のCLIには、そのコマンドがない。`info` はバンドルの確認、`body` は本文の書き出しで、役割が違う
- **Alternatives considered**: `info <文書>` とする。引数によって出力の形が変わる

## R10. 検査の方法

- **Decision**: 次の5つを行う
  1. 移行できるバンドルで、`verify.ts` とは独立に、移行の前後の `stale` の結果を比べる。`since` の値の名前は変わるので、文書と依存先の組で比べる。移行前の期待値は、切り替える前の実装の出力をファイルに保存して使う
  2. 断る条件ごとにバンドルを用意し、ファイルが変わらないことと、案内どおりに対処すると移行できることを確認する（今の `tests/remedy.test.ts` と同じ考え）
  3. 書き込みを途中で止め、`adaptrace.yml` が `format: 2` のままで、移行済みとみなされないことを確認する
  4. モデルの操作のうち、`review`、`stamp`、`link`、`set`、`decide` を実際のコマンドの計画の関数で実行し、結果の段階と見直しの対象をモデルと比べる
  5. このリポジトリのバンドルのコピーを移行し、本文が1バイトも変わらないことを確認する
- **Rationale**: 1で期待値を保存するのは、`verify.ts` の誤りを同じ関数で見逃さないためである
- **Alternatives considered**: 単体のテストだけにする。コマンドの間の食い違いを見つけられない

テスト用のバンドルは、`tests/fixtures/` に24件ある。移行の実装で書き換え、差分を目で確認する。移行を対象とするテストのものは、`format: 2` のまま残す。

## R11. skillの試験

- **Decision**: 実装のPRで推奨案を示し、メンテナーの確認を得てから実行する。案は、新しい `adaptrace-migrate` を3回（`--issues` を付ける）、手順が変わる `adaptrace-change-decision`、`adaptrace-change-request`、`adaptrace-milestone`、`adaptrace-sync` を各3回とする。ほかは、キーの名前の変更だけなら不要とする
- **Rationale**: ADR-042の目安に合わせる。`adaptrace-supersede` は機能3で書き直すので、この機能では案内だけを変える

## Existing Rules

### 断る条件（原則VI、ER-021）

コードから一覧にした。「避ける」は案内や選択肢に出さないこと、「示す」は断られた理由をそのまま示すことを表す。

#### `migrate`

| コード | 条件 | この機能での扱い |
| --- | --- | --- |
| `uncommitted-changes`、`ignored-files` | gitの状態 | 残す。示す |
| `not-git` | gitの外で `--no-git` がない | 残す。コピーを作るよう案内する |
| `no-git-in-git`、`no-git-in-migrated` | `--no-git` を使えない | `format: 2` からの移行では、gitの外なら受け付ける |
| `no-commit`、`shallow-clone`、`git-failed`、`uncommitted-documents` | gitの日時を読めない | `format: 2` へ移すときだけ残す。`git-failed` は両方で残す |
| `newer-format`、`invalid-config` | 設定 | 残す。`record_types` と `decision_states` の誤りも `invalid-config` とする |
| `bundle-not-migrated` | 移行の前に文書を指定した | `format: 2` では受け付ける。それより前では残す |
| `already-follows-rules` | `--reviewed` の対象が規則に合う | `format: 2` で記録のない変更があれば受け付ける |
| `record-to-fix`、`record-from-later-version`、`unsafe-edit`、`unreadable-frontmatter` | 書き換えられない文書 | 1件でもあれば、バンドル全体の移行を断る。すべて示す |
| `unrecorded-change` | 記録と今の内容が違う | 新しく使う。`migrate <文書> --stamp` と `--reviewed` を示す |
| `older-than-dependency` | `--reviewed` の前に依存先が変わった | 残す。`--ack` を案内する |
| `migration-changes-meaning` | 効力、置き換え先、見直しの対象が変わる。状態のキーが重なる。予約するキーがある | 新設。`action` は `ask-person`。文書ごとの対処を示す |
| `hash-not-checked` | gitで内容を確認できず、ハッシュを加えられない | `format: 2` へ移すときだけ残す。示す |
| `record-has-errors` | 書き込む記録に検証のエラーがある | 残す。`--stamp` と `--reviewed` でも使う |
| `changed-after-read` | 計画の後にファイルが変わった | 残す。もう一度実行する |
| `usage` | オプションの組み合わせの誤り | `--stamp` と `--reviewed` の併用、文書のない `--stamp` と `--keep-requests` を加える |

#### 書き込みのコマンド

どのコマンドも、設定の確認（`no-config`、`older-format`、`newer-format`、`invalid-config`）、共通の検査（`record-without-hash`、`record-to-review`、`record-to-fix`、`record-from-later-version`、新設の `older-hash-method`）、段階の判定（R5のコード、`dependency-cycle`）、コマンド固有の条件の順に調べる。書き込む直前に `changed-after-read` を調べる。

| コマンド | 固有のコード | この機能での扱い |
| --- | --- | --- |
| `review` | `not-in-bundle`、`invalid-review-requested`、`no-review-request`、`nothing-to-keep`、`no-such-review-request`、`unrecorded-change`、`review-without-record`、`meaning-unchanged`、`no-local-file`、`unreadable-file`、`nothing-to-record`、`validate-errors`、`older-than-dependency`、`unsafe-edit` | 残す。`meaning-unchanged` は、`resource` のファイルが変わっていれば断らない（ADR-134の6） |
| `stamp` | `record-has-errors`、`at-before-record`、`future-date`、`no-change-since-record`、`older-than-dependency`、`validate-errors`、`unreadable-frontmatter`、`unsafe-edit` | 残す |
| `link` | `dependency-exists`、`no-duplicate-dependency`、`no-such-dependency`、`not-in-bundle`、`invalid-dependency-value`、`draft-not-reviewed`、`errors-with-change`、`no-content-record`、`review-without-record`、`unrecorded-change`、`nothing-to-record`、`unsafe-edit`、`deprecated-target` | 残す。`deprecated-document` は、段階の判定に置き換える |
| `set` | `no-such-key`、`nothing-to-change`、`no-content-record`、`unrecorded-change`、`validate-errors`、`unreadable-frontmatter`、`unsafe-edit` | 残す。`type`、`state`、記録と写しのキーは `usage` とする |
| `decide` | なし（新設） | `not-in-bundle`、`unrecorded-change`、`no-content-record`、`at-before-record`、`future-date`、`unsafe-edit` を使う。`--basis` の文書がなければ `not-in-bundle` とする |
| `supersede` | すべて | `phase-not-allowed` で断る。代わりの方法を示す |
| `health --keep` | `already-kept`、`no-such-suggestion`、`no-such-kept`、`repeated-dependency`、`invalid-health-kept`、`unsafe-edit` | 残す |
| `new`、`meeting`、`extract` | `path-taken`、`draft-has-errors`、`draft-exists`、`draft-record-invalid`、`invalid-record-given` | 残す。`new --set state=` は `usage` とする |
| `sync` | `shared-backlog-id`、`not-linked`、`not-in-backlog`、`archived-task`、`no-backlog`、`change-has-errors` | 残す。`state` の代わりに `work_state` を扱う |
| `assess` | `not-in-bundle`、`change-has-errors` | 残す |
| `log`、`index`、`config`、`body` | `no-timezone`、`no-parent-index`、`invalid-config`、`body-exists`、`unreadable-frontmatter`、`unsafe-edit` | 残す |

照会のコマンドが断るのは、R6の設定の確認と、`estimate` の `no-changes`、`unrecorded` の `root-too-wide` と `bundle-outside-root` である。後の3つは変えない。

### 触れるADRと仕様

| 対象 | 決まり | `spec.md` |
| --- | --- | --- |
| ADR-134、ADR-138、ADR-143〜ADR-147 | 段階、操作、写し、型 | ER-002、ER-010〜ER-012 |
| ADR-135 | 書き換えない型、ハッシュ、移行 | ER-001、ER-003、ER-004、ER-006〜ER-008、ER-014、ER-015 |
| ADR-136、ADR-063、ADR-073 | 状態と判断の記録 | ER-005〜ER-005c |
| ADR-082、ADR-084〜ADR-086 | 今の移行と共通の検査 | ER-013、ER-014 |
| ADR-088、ADR-092、ADR-094、ADR-142 | 依存先の見直しの記録 | ER-008〜ER-009b |
| ADR-095、ADR-107、ADR-141 | 断るときの出力 | ER-017 |
| ADR-105 | 書き込む直前の確認 | ER-016 |
| ADR-026、ADR-132 | CLIとskillの分担、層 | ER-019 |
| `docs/spec/schema.md` の移行、依存先の見直しの記録、断るときの出力、概念とコマンドの対応表 | 上の決まりを書いた仕様 | 切り替えのPRで書き換える |

### 2回の実行の間に変わりうるもの

| 変わるもの | 場面 | 検出の方法 |
| --- | --- | --- |
| 文書の内容 | `migrate` と `decide` のプレビューと書き込みの間 | 書き込みの実行で計画を作り直す。計画と書き込みの間は `changed-after-read` で断る |
| `adaptrace.yml`（`format`、`record_types`、`decision_states`） | 計画を作った後 | 読み直しの対象に加える。段階の判定が変わるためである |
| gitの状態 | 移行の計画を作った後 | 書き込む文書は読み直すので、文書の変更は検出できる。新しく加わった文書は、書き込む直前に一覧を取り直して比べる |
| 依存先の版と段階 | `decide`、`review`、`link` の計画の後 | 判定に使った文書のうち、書き込まないものは読み直さない。今と同じ扱いである（ADR-105） |
| 移行済みかどうか | 途中で失敗した後の再実行 | `adaptrace.yml` は最後に書く。途中の文書は `format: 3` で意味を持つキーがあるので、`migration-changes-meaning` で断り、元に戻す手順を示す |
