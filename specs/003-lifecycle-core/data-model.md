# Data Model: 文書の段階と見直しの判定

## 段階（保存しない）

| 項目 | 値 |
| --- | --- |
| `phase` | `draft`、`updating`、`fixed`、`retired` |
| `reason` | `retired` のときだけ。`revoked`、`superseded`、`cancelled`、`cancelled-draft`、`ended` |
| `class` | `living`（更新を続ける文書）、`record`（書き換えない文書） |
| `version` | `snapshot` があるか |

- `cancelled-draft` は、書き換えない文書を確定前に中止したとき。更新を続ける文書の中止は `cancelled` とする
- 理由は、`revoked`、`superseded`、`cancelled` か `cancelled-draft`、`ended` の順に調べる（FR-008）
- 判定できないときは、`phase` の代わりに理由のコードとメッセージを返す（R8）

段階の遷移の正は `docs/spec/lifecycle.md` である。

## 見え方（計算する）

ある文書から見た、1つの依存先の今の様子である。

| 要素 | 値 | 求め方 |
| --- | --- | --- |
| `to` | 行き先の文書 | 置き換えをたどる。自分が置き換えた文書では、自分の手前で止める |
| `version` | `by`、`at`、`verified` | 行き先の文書の版。ない場合もある |
| `standing` | `live`、`rejected`、`retired` | 行き先の文書の効力。廃止なら `retired`。廃止でなく、却下した文書（ER-012a）なら `rejected` |
| `amended` | パスとハッシュの組 | 行き先の文書を改めた、効力のある文書。自分が行った改定は除く |

`amended` のハッシュは、改めた文書の版、効力、それをさらに改めた文書を、パスの順に並べた文字列のSHA-256の、先頭8桁である。改定の改定が変わると、このハッシュも変わる。

`supersedes`、`amends`、`changes` の行き先はたどらない。`amends` の対象は、書いてある文書そのものの見え方を比べる。

## 前に見た見え方（`dependency_versions` の新しい形）

```yaml
dependency_versions:
  /requirements/login.md: { by: human:sato, at: 2026-12-20T10:00:00+09:00, of: 1a2b3c4d/5e6f7a8b }
  /requirements/export.md: { by: human:sato, at: 2026-12-18T09:00:00+09:00, standing: retired, of: 1a2b3c4d/5e6f7a8b }
  /decisions/db.md: { by: human:suzuki, at: 2026-12-21T11:00:00+09:00, to: /decisions/db-2.md, of: 1a2b3c4d/5e6f7a8b }
  /decisions/auth.md: { by: human:suzuki, at: 2026-12-10T11:00:00+09:00, amended: { /decisions/auth-mfa.md: "9f8e7d6c" }, of: 1a2b3c4d/5e6f7a8b }
```

| キー | 書くとき | 今との違い |
| --- | --- | --- |
| `by`、`at`、`verified` | 行き先に版がある | 行き先の文書の版になる |
| `standing` | `rejected` か `retired` のとき | 新しい |
| `to` | 行き先が、書いてある依存先と違うとき | 新しい |
| `amended` | 改めた文書があるとき。パスの順に並べ、ハッシュは必ず引用符で囲む | 新しい |
| `of` | 文書自身に `content_sha256` がある | 変わらない |

- 項目のキーは、文書に書いてある依存先のパスである
- 対象のキーは、`depends_on`、`derived_from`、`satisfies` と、版でない文書を指す `amends` である
- 1つの項目を1行で書く。今の書き出しの処理は、`amended` のある項目を複数行で書くので、機能2で変える
- 版のない依存先が、有効で、行き先が自身で、改定がないときは、項目を書かない（ADR-142）
- この機能では、読み取りと、値の計算だけを作る。文書には、機能2から書く

## 比較の結果

依存先ごとに、次のどれかになる。

| 結果 | 条件 |
| --- | --- |
| 変更なし | 項目の全要素が今の見え方と同じで、`of` が文書の今の値と同じ |
| 見直しの対象 | 違う要素がある。`since` に理由を並べる |
| 比べない | 文書に記録（`generated`、`timestamp`、`verified`）がない |
| 判定できない | 依存先か行き先の段階を求められない |

`since` の値は次のとおりである。`never` と `content` のときは、ほかの理由を並べない。

| 値 | 意味 |
| --- | --- |
| `never` | 項目がないか、項目の形を読めない |
| `content` | 項目の `of` が、文書の今の内容と合わない |
| `version`、`standing`、`amended`、`target` | その要素が違う |

版のない依存先では、版を比べない。項目がなければ、`live`、行き先は自身、改定なしを、前に見た見え方とみなす（FR-018a）。項目があっても形を読めないときは、前に何を見たかが分からないので、`never` とする。前に見たときに版がなく、今は版があるときは、`version` が違うとみなす。項目がないまま版ができたときは、`never` になる。

## 操作の判定

| 項目 | 値 |
| --- | --- |
| `verdict` | `allowed`、`conditional`、`refused` |
| `conditions` | `conditional` のときの条件と、`allowed` のときの警告 |
| `refusal` | `refused` のとき。今の `Refusal` の形（`path`、`code`、`action`、`message`、`command`） |
| `phase`、`reason` | 判定に使った段階と、廃止の理由 |
| `cycle` | 循環で断るとき。経路のパスの並びと、外せる依存関係（文書、キー、依存先） |

`conditional` は、操作の内容（加えるキー、変わったファイルなど）を渡さずに一覧を求めたときに、内容で可否が決まる操作に使う。内容を渡して判定すると、`allowed` か `refused` になる。

## 設定

`adaptrace.yml` の `record_types` は、型の名前のリストである。書くと、既定の一覧（ER-003）を置き換える。リストでないか、空でない文字列以外の値があれば、判定できないとして `invalid-config` を返す。既定の一覧で代用しない。確定が必要な文書を、更新中とみなすおそれがあるためである。

`decision_states` は、`decision_state` の値から、`approved`、`rejected`、`deferred` のどれかへの対応である。既定の対応（ER-012a）に加える。既定にある値を書けば、その対応を置き換える。値の読み取りは、Bunに内蔵のYAMLのパーサーに任せる。同じ値を2回書いた場合は、パーサーが残す後の値を使い、重複は検出しない。形が正しくなければ、`record_types` と同じく `invalid-config` を返す。

```yaml
record_types: [Decision, Approval, Meeting, Agreement]
decision_states:
  採用: approved
  見送り: rejected
```

## 実装で決めた形

この仕様とADRに書かれていなかった形を、次のとおりとする。書くコマンドは、機能3で作る。

- `finalized` の `supersedes` は、1つのパスかパスのリスト、`amends` は1つのパスとする。版の `supersedes` も1つとする（ADR-143）。空のリストと、`amends` に複数を書いた `finalized` は、形が正しくないとみなす
- 人が中止した文書には、`superseded_by` を書かない（ADR-143）
- `amended_by` は、パスのリストとする。1つでもリストで書き、パスの順に並べる
- 文書の `decision_state` の値と、`decision_states` のキーは、大文字と小文字、前後の空白を区別しない。`decision_states` の値は、`approved`、`rejected`、`deferred` のどれかをそのまま書く。`state` の完了の値（`isDoneState`）と同じである
- 見直しの対象には、先に見直す文書（`after`）を付ける。互いに影響し合う文書（同じ文書を改定した2つの文書、循環依存）では、変化に近い文書を先とし、同じ近さなら順番を付けない。互いに相手を待つ状態にしないためである
- 内容を渡さない判定は、渡した内容によって断ることがある操作を `conditional` とし、できる条件を `conditions` に並べる。`link-add` は、依存先によって循環などで断ることがあるので、下書きと更新中でも `conditional` とする。すべて断る操作だけを `refused` とする
- `phase-not-allowed` は、段階のほかに、クラスや型に合わない操作（変更要求の `decision_state` の `set` など）にも使う。依存先がバンドルになければ `not-in-bundle`、依存先を判定できなければ、その原因のコードを使う
- 循環は、依存関係を加えた後の、その文書を通る最も短い経路で調べる。すでに循環している文書には、循環を解消するまで、循環を調べるキーの依存関係を加えられない。モデルの `link` と同じである
- 固定した文書に加える依存関係で、日付だけの `occurred_at` は、`finalized.at` に書かれた日付と比べる
- `set` が、どの文書でも受け付けないキー（`type`、依存関係、ほかのコマンドが書く記録と写し）と `status` の値は、`usage` で断る。文書によらないので、内容を渡さない `set` の `conditions` には書かない。`status` の可否も書かず、`cancel`、`reopen-draft`、`unset-status` の判定で示す
- `status: stable` は、`status` がないことと同じ意味である。更新中と固定の文書では、書くことも外すことも認める
- 段階を判定できない文書から先へは、循環をたどらない。その文書は `validate` がエラーにし、修正した後に循環していれば、それも `validate` が示すためである
- `resource` のファイルが記録済みかどうかは、`resource_sha256` だけで判定する。`snapshot.sha256` と `finalized.file` は見ない（ADR-146）
- 下書きの版は直接編集しないので（ADR-138の5）、`set` での `title`、`sources`、`resource` の変更も断り、発行元の修正を案内する
- 内容のハッシュでは、フロントマターのどのキーが変わったかが分からない。固定した文書のフロントマターが記録と違えば、`review` は断り、人が今の値を確認する `stamp` を案内する（ADR-134の4「固定した文書の記録の例外」）
- 接続したタスクの `work_state` と、接続の記録（`backlog_md` など）への `set` は、ここでは断らない。接続の機能を作るときに加える（ADR-137の4）
- 循環を解消する候補は、経路の1区間ごとに示す。2つの文書が複数のキーでつながっていれば、そのすべてを外す必要がある。これから加える依存関係の区間は、候補にしない
