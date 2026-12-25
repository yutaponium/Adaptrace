# Research: 確定と取り消し

## R1. 今の判定で足りるもの、足りないもの

機能1の `judge()` を、コードで確認した。

| 判定 | 今の状態 | この機能で行うこと |
| --- | --- | --- |
| `finalize` の可否（型と段階） | ある。版の下書きも認める | 版は、機能4まで断る（R2） |
| `revoke` の可否（段階、置き換え済み） | ある | 使う |
| 改められている文書の `revoke` | **ない。** 認めてしまう。モデルは断る | `RULES.revoke` に加える |
| 置き換えと改定の対象 | ある（`supersede-target`、`amend-target`） | 使う |
| 確定しても固定にならない | ない | 確定した後のバンドルで `phaseOf` を調べる |
| 2つの文書が同じ文書を置き換えた場合の検査 | ない。計算は、パスの順で最初の文書を使う | `validate` に加える |

- **Decision**: 改められている文書の取り消しを断る決まりは、コマンドではなく `checks/actions.ts` に加える
- **Rationale**: 原則VIII。`show` のできる操作も、同じ答えになる
- **Alternatives considered**: `revoke` コマンドの中で調べる。`show` が「できる」と示し、実行すると断られる

## R2. 版の文書を断る場所

- **Decision**: 機能4まで使えない操作を答える関数を、`checks/actions.ts` に1つ置く。`finalize`、`revoke`、`show` が使う。`judge()` の決まりは変えない
- **Rationale**: 決まりとしては、版も確定と取り消しができる。断るのは検査が未実装だからで、機能4でこの関数を消せば済む。モデルとの照合にも影響しない
- **Alternatives considered**: `RULES.finalize` で断る。モデルと食い違い、機能4で決まりを戻すことになる

## R3. 影響の計算

- **Decision**: 書き込む文書を差し替えたバンドルをメモリ上で作り、前後の `lifecycle` と見直しの判定を比べる
- **Rationale**: 書き込んだ後の判定と同じ関数を使うので、表示と結果が食い違わない（SC-004）
- **Alternatives considered**: 対象の文書から依存元をたどって列挙する。改定の改定や、行き先の変化で漏れが起きやすい

見直しの対象は、前になく後にある文書だけを示す。確定か取り消しを行う文書自身は除く。前後の判定は、バンドルごとに1回だけ計算する今のキャッシュを使う。1000件での時間は、PR 2の初めに測る。

写しは影響の計算に含めなくてよい。判定に使わないためである。写しの差分だけを別に作る。

## R4. 確定の検査の順序

- **Decision**: 次の順に調べる。1〜4で断る理由があれば、そこで終わる。5は、すべての対象の理由をまとめて示す
  1. 使い方（`--decision-state` の有無、合意の値の形）
  2. 共通の検査（設定、記録の形、`validate` のエラー）
  3. 段階と型、版（R1、R2）
  4. 記録のない変更、`resource` のファイル、見直していない変化（R5、R6）
  5. `supersedes` と `amends` の対象
  6. 確定した後の段階が固定か
- **Rationale**: 文書自身の問題を先に示す。対象の問題は、別の文書への対処が要るので、一度に示すほうが手戻りが少ない（FR-006）
- **Alternatives considered**: 最初の1件で止める。対象が複数のとき、修正のたびに次の理由が出る

却下として確定するときは、5のうち、対象が効力のある文書かどうかの検査だけを省く。効力が生じないためである。書く文書と対象の型、対象が `amends` を持つかどうかは、却下でも調べる。モデルの `misfit` と同じである。6は結果にかかわらず調べる。

## R5. `resource` のファイル

- **Decision**: `resourceRecord` と `fileSha256` で調べる。記録がなければ `resource_sha256` を同じ書き込みで書く。違えば `unrecorded-change`、読めなければ `unreadable-file` で断る
- **Rationale**: 確定した内容は後から変えられないので、必ず実物と照合する（2026-12-25、メンテナーの判断）。どちらのコードも、対処の種類が今のままで合う
- **Alternatives considered**: `decide` と同じく、読めなければ `confirm` で示す。メンテナーが採らないと決めた

`resource_sha256` は内容のハッシュに含まれないので、書いても `content_sha256` は変わらない。

## R6. 見直していない変化

- **Decision**: `stale` の中から、文書1件の見直しの理由を求める関数を `core/impact.ts` に分ける。`finalize` は、その結果から `expired` と、`resource` のファイルについての理由を除いて判定する。残れば、新しいコード `not-reviewed`（`ask-person`）で断る
- **Rationale**: `stale` と同じ関数を使えば、「`stale` に出ている文書」と一致する（FR-006a）。見直しで意味が変わったかは人が判断するので、対処の種類は `ask-person` とする
- **Alternatives considered**: 今の `older-than-dependency` を使う。このコードの対処は `--ack` で、`finalize` にはない

`sources` のファイルが変わっているか、SHA-256の記録がない場合も断る。`stale` に出るためである。依存先の段階や版を判定できない場合は、その依存先の問題のコードで断る。見直し済みかが分からないためである。

`new --finalize` で作る文書は、作成した時点の依存先に対して書いたとみなすので、この理由は生じない。`resource` と `sources` のファイルは、`--files` を付けたときと同じく記録する。

## R7. 判断の結果

- **Decision**: 決定と承認では、`--decision-state` の値を `outcomeOf` で調べる。承認でも却下でもなければ、新しいコード `decision-not-final`（`fix-command`）で断る。保留のときは `set --set decision_state=<値>` を示す。対応のない値のときは、`adaptrace.yml` の `decision_states` に対応を書くことも示す
- **Rationale**: 使い方の誤りではなく、設定によって答えが変わるので、拒否として扱う
- **Alternatives considered**: 使い方の誤りにする。設定を直せば通ることが、終了コードと対処の種類から分からない

## R8. 書き込みと `status: draft`

- **Decision**:
  - 今の `writeChanges` に、確定か取り消しを行う文書を先頭にして渡す。渡した順に書き、失敗したら止まるので、変更しない
  - 写しを安全に書けない古い文書があっても、確定は断らない。`confirm` に示す。`validate` が `copy-mismatch` で警告を続ける
  - 確定する文書に `status: draft` があれば、同じ書き込みで削除する
  - `modified` は、確定か取り消しを行う文書だけに書く
- **Rationale**: 写しは表示のためのもので、段階の判定に使わない。写しのために確定を止めない。`status: draft` が残ると、OKFのほかのツールが下書きと受け取る（ADR-008）。`status` は内容のハッシュに含まれない
- **Alternatives considered**: `status: draft` があれば断る。手順が1つ増えるだけで、確認できることがない

写しだけを書けなかったときは、終了コード1とし、確定は完了していること、残った文書、写しは次の書き込みでそろうことを示す。

## R9. 検査の方法

- **Decision**: 次の6つを行う
  1. モデルとの照合：`tests/model/commands.test.ts` に `finalize`（承認、却下）と `revoke` を加え、可否と、その後の段階、見直しの対象を比べる。版の文書は除く
  2. 書き込みの中断：1件書くごとに止め、段階、効力、見直しの対象が「変化なし」か「完了」と一致することを確認する
  3. プレビューと結果の比較：示した影響と、書き込んだ後の判定を比べる
  4. 確定して取り消すと、ほかの文書の段階と見直しの対象が元に戻ることを確認する（SC-005の例外を除く）
  5. 競合2種類の例で、どの決定を選んでも、示されたコマンドを順に実行するとエラーが消えることを確認する
  6. 断る条件ごとに、ファイルが変わらないことと、案内に従うと先に進めることを確認する
- **Rationale**: 1は決まりの誤り、2と3は実装の誤り、5と6は案内の行き止まりを見つける
- **Alternatives considered**: コマンドごとの例だけで確認する。改定と置き換えの組み合わせを網羅できない

モデルには、見直していない文書の確定を断る決まりを加える。「どの状態からも、残りを片付ければ次の版を確定できる」という検査が、この決まりの後も通ることを確認する。版にもこの決まりが当たるかは、機能4で決める。モデルでは、版でない文書だけに加える。

## R10. 競合の示し方

- **Decision**: 競合は、`lifecycle.ts` の `replacers` から求める。`validate` は、競合していることと関係する文書だけを示す。決定者が比べるための情報は `show` に置く
- **Rationale**: Adaptraceは決めず、決定者に知らせる（2026-12-25、メンテナーの方針）。`validate` の1行には、比較に必要な情報が収まらない
- **Alternatives considered**: 競合を解消する専用のコマンドを作る。`revoke` で足りる。日時の新しいものを推奨する。方針に反する

`show` は、競合の関係者のどの文書を指定しても、同じ内容を示す。決定ごとに「残す場合の結果」を示すには、ほかの決定を取り消した後のバンドルをメモリ上で作り、R3の計算を使う。見直しの対象は、件数とパスだけを示す。

3つ以上の決定が競合しているときは、1つを取り消しても競合が残る。候補が減るとエラーの文面が変わるので、今の `proposeFiles` は新しいエラーとみなし、`change-has-errors` で断る。そのため、書き込む前と `kind` と `of` が同じで、候補が増えていない `competing-decisions` は、新しいエラーに数えない。

取り消した文書を2つ以上の文書が置き換えると、2種類の競合が重なる。元になる文書が同じでも対処が違うので、種類ごとに1件ずつ示す。

依存元の表示には、注意が要る。依存元が、仮の行き先（パスの順で最初の文書）を見直し済みなら、競合が起きても `stale` の見直しの対象に入らない。そのため、`stale`、`impact`、`progress` の出力に、見直しの対象とは別の一覧 `competing` を加える。競合している依存先、候補の決定、その依存元を示す。見直しの判定は変えない。

## R11. 1人が中止し、もう1人が置き換えた文書

- **Decision**: `status: deprecated` があり、`superseded_by` がなく、効力のある置き換えで指されていれば、両方を受けたと判定できる。`show` と `revoke` のプレビューに両方を示す。`validate` の指摘にはしない
- **Rationale**: コマンドは、廃止した文書を置き換えの対象にせず、置き換え済みの文書を中止しない。この組み合わせは、2人の変更を合わせたときか、手で編集したときだけに生じる。どちらの判断も成り立つので、エラーにすると解消の方法がない（ADR-143）
- **Alternatives considered**: `validate` で警告する。正しい状態でも、警告が消えない

`superseded_by` もあるときは判定できない。`revoke` のプレビューで、有効に戻る文書ごとに、中止するコマンドを示す（FR-016）。

## R12. 先に取り消す文書の順序

- **Decision**: 取り消す文書を置き換えているか、効力を持って改めている文書を、再帰的にたどる。一番後の文書から順に並べる。1つだけなら `command` に `revoke` を示し、2つ以上なら一覧をメッセージに示す
- **Rationale**: 今のメッセージは、置き換えの行き着く先だけを示す。間の文書と改定が抜けるので、もう一度断られる
- **Alternatives considered**: まとめて取り消すオプションを作る。取り消しの理由は、文書ごとに違う

## R13. `fixed-file-changed`

- **Decision**: 対象は、固定した文書と、`finalized` のある廃止した文書のうち、`resource_sha256` のあるものとする。`stale` は、固定した文書の `resource` のファイルの変更と欠落を示さない。`validate` の `missing-resource` も、このコードを示すときは出さない
- **Rationale**: 見直しではなく、壊れたことを示す警告である（ADR-134の6）。`resource_sha256` がなければ比べられないので、今の指摘のまま残す。固定した文書でも、最初の1回の記録は `review --files` でできる
- **Alternatives considered**: `stale` にも残す。見直しを記録しても消えない

## R14. ADR-151

- **Decision**: 次を1つのADRに書く。承認されても、確定は最後のPRで行う。競合の決まりを次のPRで実装するためである。それまでは `decision_state: proposed` の下書きとし、承認されたことは本文と `.adaptrace/log.md` に書く
  - `resource` のファイルを照合できないときは、確定を断る（R5）
  - 見直していない文書の確定を断る（R6）
  - 決定の競合は、Adaptraceが決めない。`competing` の一覧と `show` で示す（R10）
  - 確定するときに `status: draft` を削除する（R8）
  - `not-reviewed`、`decision-not-final` のコード（R6、R7）
- **Rationale**: どれも、確定の決まり（ADR-138）を補う。別々にすると、確定の決まりを知るために読む文書が増える
- **Alternatives considered**: ADR-138を書き換える。確定した文書なので、書き換えられない。`amends` で改める。改定ではなく補足なので、`depends_on` で指す

## R15. skillの試験

- **Decision**: PR 5で推奨案を示し、メンテナーの確認を得てから実行する。案は、手順が変わる `adaptrace-supersede` を3回（`--issues` を付ける）とする。共通の節の変更は、意味が変わるので、決定を書くことの多い `adaptrace-minutes` を3回とする
- **Rationale**: ADR-042の目安に合わせる

## Existing Rules

### 断る条件（原則VI、ER-022）

コードから一覧にした。「避ける」は案内や選択肢に出さないこと、「示す」は断られた理由をそのまま示すことを表す。

#### `finalize`

| コード | 条件 | 扱い |
| --- | --- | --- |
| `usage` | 決定か承認で `--decision-state` がない。ほかの型で渡した。合意の値が空か、日付が暦にないか、記録より後である。`--basis` が自分自身である | 示す |
| `not-in-bundle` | `--basis` の文書か、置き換えと改定の対象がない | 示す |
| `no-config`、`older-format`、`newer-format`、`invalid-config` | 設定 | 示す。共通の入口で調べる |
| `record-without-hash`、`record-to-review`、`record-to-fix`、`record-from-later-version`、`older-hash-method`、`unreadable-frontmatter` | 確定する文書の記録の形 | 示す。共通の検査で調べる |
| `validate-errors` | 確定する文書に検証のエラーがある | 示す。`amends` が2つ以上ある場合も当たる |
| `phase-not-allowed` | 要件などの型、中止した下書き、版の文書。対象の文書が廃止か、却下された | 示す。`show` のできる操作で、事前に避けられる |
| `phase-ask-person` | 対象が `amends` を持つか、下書きである。確定しても固定にならない | 示す |
| `phase-nothing-to-do` | すでに確定している | 示す |
| `phase-fix-by-hand` | `finalized` のある、更新を続ける型 | 示す |
| `no-content-record` | 内容の記録がない | 示す。`stamp` を案内する |
| `unrecorded-change` | 記録のない変更がある。`resource` のファイルが記録と違う | 示す |
| `unreadable-file` | `resource` のファイルがないか、読めない | 示す |
| `not-reviewed` | 見直していない変化がある。新設 | 示す。変わった依存先と理由を並べる |
| `decision-not-final` | 承認でも却下でもない値。新設 | 示す |
| `at-before-record`、`future-date` | `--at` の誤り | 示す |
| `unsafe-edit` | 確定する文書を安全に書き換えられない | 示す |
| `change-has-errors` | 書き込むと検証のエラーが増える | 示す |
| `changed-after-read` | 計画の後か、プレビューの後にファイルが変わった | 示す。もう一度実行する |

#### `revoke`

| コード | 条件 | 扱い |
| --- | --- | --- |
| `usage` | `--reason` がないか、空である | 示す |
| `phase-not-allowed` | 置き換えられているか、改められている。確定していない下書き。版の文書 | 示す。先に取り消す文書を順に並べる |
| `phase-ask-person` | 改定元とともに廃止になった | 示す |
| `phase-nothing-to-do` | 取り消し済み。確定しないまま中止した | 示す |
| `phase-fix-by-hand` | `finalized` のある、更新を続ける型 | 示す |
| `unrecorded-change` | 使わない | 記録のない変更があっても取り消せる。壊れた文書も取り消せるようにするためである。内容のハッシュは書き直さず、変更は `validate` が示し続ける |
| 設定、記録の形、`--at`、`unsafe-edit`、`change-has-errors`、`changed-after-read` | `finalize` と同じ | 示す |

#### `new --finalize`

| コード | 条件 | 扱い |
| --- | --- | --- |
| `usage` | `supersedes` か `amends` がある。確定しない型である。`--by` がない。`decision_state` を `--set` でも渡した。`new` の今の使い方の誤り | 示す。下書きを作って `finalize` する手順か、`--finalize` を外す方法を示す |
| `path-taken`、`change-has-errors`、`invalid-record-given`、`unreadable-file` | `new` の今の条件 | 示す |
| `decision-not-final` | `finalize` と同じ | 示す |

ローカルのファイルがない文書でも、`--files` を付けたときの `no-local-file` では断らない。

#### 変わる条件

- `supersede`：いつも `phase-not-allowed` で断る。案内だけを変える
- `review --files`：固定した文書の `resource` は、今と同じく断る。`fixed-file-changed` の案内は、ファイルを戻す方法だけを示す
- `decide`：条件は変えない。合意の検査を `agreement.ts` に移すだけである

### 触れるADRと仕様

| 対象 | 決まり | `spec.md` |
| --- | --- | --- |
| ADR-134、`docs/spec/lifecycle.md` | 段階、遷移、効力、写し、行き先 | ER-001、ER-003、ER-004、ER-009、ER-009a、ER-018、ER-018a |
| ADR-135 | 書き換えない型、`amends` | ER-002、ER-004、ER-005 |
| ADR-136 | 決定と承認の値、`decide` | ER-008、ER-008a、ER-013 |
| ADR-138 | 確定、取り消し、`supersede` の廃止 | ER-006〜ER-007、ER-010 |
| ADR-143、ADR-145 | 複数の置き換え、人の中止、写しの場所 | ER-004、ER-005、ER-007、ER-009 |
| ADR-146、ADR-150 | `resource_sha256`、ファイルの照合 | ER-014、ER-015 |
| ADR-095、ADR-107、ADR-148 | 断るときの出力 | ER-011 |
| ADR-105、ADR-130 | 書き込む直前の確認、`--expect-sha256` | ER-016 |
| ADR-026、ADR-117、ADR-124、ADR-132、ADR-140 | 分担、skillの共通の節、層、モデル | ER-012、ER-019〜ER-021 |
| `docs/spec/schema.md` の確定の記録、`validate` の表、断るときの出力、概念とコマンドの対応表 | 上の決まりを書いた仕様 | それぞれのPRで書き換える |

### 2回の実行の間に変わりうるもの

| 変わるもの | 場面 | 検出の方法 |
| --- | --- | --- |
| 確定か取り消しを行う文書、写しを書く文書 | 計画と書き込みの間 | `changed-after-read` で断る |
| 上の文書、`--basis` の文書、置き換えと改定の対象 | プレビューと書き込みの間 | `readSha256` に含め、`--expect-sha256` で断る |
| `resource` のファイル | プレビューと書き込みの間 | `readSha256` にファイルのSHA-256も含める。何を確定するかに関わるためである |
| 影響を受ける依存元 | プレビューと書き込みの間 | 計算し直した結果を、書き込みの出力に示す。断らない。確定する内容は変わらず、依存元には書かないためである |
| `adaptrace.yml` の `record_types`、`decision_states` | プレビューと書き込みの間 | 書き込みの実行で、検査をすべてやり直す。結果が変われば断られる |
| 競合する案の追加 | プレビューと書き込みの間 | 依存元と同じ扱いとする |
