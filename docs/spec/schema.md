# Adaptraceのスキーマ（v1.0）

日本語 | [English](schema.en.md)

Adaptraceのバンドルは、[OKF 0.2](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md) に準拠したMarkdownのディレクトリです。
この文書は、OKFの上にAdaptraceが追加する決まりを定めます。書き方を決めた理由は [ADR-008](../../.adaptrace/decisions/adr-008-okf-alignment.md) にあります。

## バンドル

- 既定の場所は、リポジトリのルートの `.adaptrace/` です
- `index.md` と `log.md` はOKFの予約ファイルで、概念の文書にはなりません
- ルートの `index.md` には、フロントマターで `okf_version: "0.2"` を書けます。それ以外の `index.md` にはフロントマターを書きません
- `log.md` は日付ごとの見出し（`## YYYY-MM-DD`）で、新しい順に書きます。見出しの下の行は `* **<ラベル>**: <説明>` の形で、同じ見出しの中では新しい行を上に書きます。ラベルは英字の1語（`Creation`、`Update` など）です。説明の中で文書を挙げるときは、バンドル絶対パスのリンク（`[ADR-116](/decisions/adr-116-log.md)`）にします。1行の追加は `adaptrace log` で行えます（[ADR-116](../../.adaptrace/decisions/adr-116-log.md)）
- 上記以外の `.md` ファイルはすべて概念の文書で、YAMLフロントマターと空でない `type` が必要です
- ルートには、設定のファイル `adaptrace.yml` を置きます（[ADR-082](../../.adaptrace/decisions/adr-082-entry-check.md)）。キー `format` に、データ形式の版を整数で書きます。このバージョンの版は `3` です。`2` で `dependency_versions` を加えました（[ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md)、[ADR-092](../../.adaptrace/decisions/adr-092-dependency-versions.md)）。`3` で、`state` を `work_state` と `decision_state` に分け、`finalized` と `amends` を加えました（[ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md)、[ADR-136](../../.adaptrace/decisions/adr-136-records-and-analysis.md)）。Markdownのファイルではないので、概念の文書にはなりません。OKFでは、`index.md` のフロントマターに `okf_version` のほかのキーを書けないためです
- `format` がこのバージョンより新しいバンドルは、読み取りだけのコマンドとMCPのツールも `newer-format` で断ります（終了コード1、[ADR-141](../../.adaptrace/decisions/adr-141-refuse-newer-format.md)）。新しい形式を今の決まりで読むと、`validate` や `stale` が問題を示さずに終わるためです。例外は `info` で、断らずに `config: newer` を示します。`--timezone` を渡した `today` は、バンドルを読まないので断りません
- `adaptrace.yml` のキー `timezone` に、IANAのタイムゾーン名（例：`Asia/Tokyo`、`UTC`）を書けます（[ADR-112](../../.adaptrace/decisions/adr-112-time-zone.md)）。省略できます。Adaptraceが今の日時を書くとき、そのタイムゾーンのUTCオフセットで書きます（例：`2026-12-15T10:00:00+09:00`）。`UTC` と、`timezone` がないときは、`Z` で書きます。対象は、記録と `modified`、`created` の既定の日時、MCPの `propose_*` の日時、`log.md` の日付の見出しです。`--at` などで渡した日時は、渡した形のまま書きます。知らないタイムゾーン名や、文字列でない値は、`adaptrace.yml` を読めないときと同じに扱い、書き込みを断ります。`+09:00` のようなオフセット、`JST` のような略称、`Japan` のような地域でない別名、`Etc/GMT+9` のような `Etc/` の名前（`Etc/UTC` を除く）も、同じく断ります。`Etc/GMT+9` はUTC-9で、符号が逆になるためです（[ADR-114](../../.adaptrace/decisions/adr-114-today.md)）。書けるのは、`地域/都市` の形の名前、`UTC`、`Etc/UTC` です。`Etc/UTC` は、`Z` ではなく `+00:00` で書きます。`format` は変わりません。古いバージョンは `timezone` を読まず、UTCで書きます
- `adaptrace.yml` のキー `unrecorded_exclude` に、記録のないファイルの一覧から外すパターンを、文字列のリストで書けます（下の「記録のないファイルの一覧」）。省略できます。`format` は変わりません。古いバージョンは `unrecorded_exclude` を読みません
- `format` がこのバージョンより古いバンドルと、`adaptrace.yml` のないバンドルは、読み取りだけのコマンドとMCPのツールも断ります（`older-format`、`no-config`。終了コード1、[ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md)）。`adaptrace migrate` を案内します。例外は `info`、`today`、`unrecorded`、`init`、`migrate` です
- `adaptrace.yml` のキー `record_types` に、確定した後は書き換えない型を、文字列のリストで書けます（[ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md)）。書くと、既定の一覧を置き換えます。既定は `Decision`、`Approval`、`Meeting`、`Communication`、`Agreement`、`Impact Assessment`、`Evidence`、`Status Report`、`Request for Proposal`、`Proposal` です。ほかの型は、更新を続ける型として扱います（[状態遷移の仕様](lifecycle.md)）
- `adaptrace.yml` のキー `decision_states` に、プロジェクトで使う `decision_state` の値の意味を、値から `approved`、`rejected`、`deferred` のどれかへのマッピングで書けます（[ADR-136](../../.adaptrace/decisions/adr-136-records-and-analysis.md)）。既定の `accepted`、`approved`（承認）、`rejected`（却下）、`deferred`（保留）に加えます。どれにも当てはまらない値は、未決です。大文字と小文字、前後の空白は区別しません
- `adaptrace.yml` があるディレクトリを、Adaptraceのバンドルのルートとします（[ADR-083](../../.adaptrace/decisions/adr-083-bundle-root.md)）。OKFには、ルートに必ず置くファイルがないためです。v2.x以前のバンドルには `adaptrace.yml` がないので、`adaptrace migrate` で作ります

## フロントマター

| キー | 必須 | 内容 | 由来 |
| --- | --- | --- | --- |
| `type` | 必須 | 文書の型（下の表） | OKF |
| `title` | | 表示名 | OKF |
| `description` | | 一文の要約 | OKF |
| `tags` | | タグのリスト | OKF |
| `status` | | `draft` / `stable` / `deprecated`。省略時は `stable` | OKF |
| `generated` | | `{ by: <actor>, at: <日時> }`。`at` が内容の最終更新（下の「最終更新」） | OKF |
| `created` | | `{ by, at }`。文書を作成した人と日時。記録と表示だけに使う（下の「作成と変更の日時」） | Adaptrace |
| `modified` | | `{ by, at }`。内容かどうかを問わず、最後に何かを変えた人と日時。記録と表示だけに使う | Adaptrace |
| `verified` | | `{ by, at }` またはそのリスト。見直して変更が要らなかった記録 | OKF |
| `content_sha256` | | `{ frontmatter, body }`。Adaptraceが最後に書いた、または記録した時点の内容のハッシュ（下の「内容のハッシュ」）。手で書かない | Adaptrace |
| `dependency_versions` | | 依存先ごとの、最後に見直した時点の版（下の「依存先の見直しの記録」）。手で書かない | Adaptrace |
| `health_kept` | | `health` の提案のうち、残すと決めたものの記録（下の「ヘルスチェック」）。手で書かない | Adaptrace |
| `stale_after` | | この日時以降は古いとみなす | OKF |
| `review_requested` | | `{ by, at, because }` のリスト。Adaptraceが自動で書き換えた文書の、まだ済んでいない見直しの依頼（下の「見直しの依頼」） | Adaptrace |
| `resource` | | その文書が表しているもの（URIかパス）。ローカルのファイルなら、`stale` が変更を知らせる | OKF |
| `resource_sha256` | | 見直した時点での、`resource` が指すファイルのSHA-256 | Adaptrace |
| `sources` | | もとにした資料のリスト。各項目の `resource` がローカルのファイルなら、`stale` が変更を知らせる。各項目の `sha256` に、見直したときのSHA-256を記録する | OKF（`sha256` はAdaptrace） |
| `work_state` | | 作業の進み具合（`todo`、`in_progress`、`done` など）。`Task`、`Issue`、`Risk`、`Milestone`、`Change Request` で使う。値はプロジェクトで決める | Adaptrace |
| `decision_state` | | 判断の状況（`proposed`、`accepted`、`rejected` など）。`Decision`、`Approval`、`Change Request` で使う。値の意味は `adaptrace.yml` の `decision_states` で決める | Adaptrace |
| `decisions` | | 変更要求の判断の記録（下の「変更要求の判断の記録」）。`decide` が書く。手で書かない | Adaptrace |
| `finalized` | | 文書を確定した記録（下の「確定の記録」）。手で書かない | Adaptrace |
| `superseded_by`、`amended_by` | | この文書を置き換えた文書と、改めた文書の写し（下の「確定の記録」）。手で書かない | Adaptrace |
| `received_at` | | 変更要求を受け付けた日時。`progress` の基準日時になる | Adaptrace |
| `requested_by` | | 変更要求を出した人や組織。名前か、ステークホルダーの文書のパス（`/` で始める）。依存関係ではない | Adaptrace |
| `occurred_at` | | 会議ややり取りがあった日時（`Meeting`、`Communication`） | Adaptrace |
| `participants` | | 会議ややり取りの参加者のリスト。名前か、ステークホルダーの文書のパス（`/` で始める）。依存関係ではない | Adaptrace |
| `channel` | | やり取りの手段（`Communication`）。`email`、`phone`、`chat`、`visit` など。値は自由 | Adaptrace |
| `side` | | ステークホルダーの文書で、社内（`internal`）か顧客（`customer`）か。`meeting` が使う | Adaptrace |
| `role` | | ステークホルダーの文書で、その人や組織の役割 | Adaptrace |
| 依存関係のキー | | 下の表 | Adaptrace |

- 日時は、UTCオフセット付きのISO 8601で書きます（例：`2026-10-29T10:00:00+09:00`）
- actorはOKFの決まりに従います。人は `human:<id>`、エージェントやツールは `<producer>/<version>`、自動処理は `process:<id>` です
- `owner` や `due` など、ほかのキーも自由に追加できます。Adaptraceは知らないキーを削除しません
- 上の表のキーや依存関係のキーに近い綴りのキー（`depend_on`、`dependsOn`、`recieved_at` など）は、書き間違いとして警告が出ます。そのままでは読まれず、依存関係なら影響分析から漏れるためです（[ADR-047](../../.adaptrace/decisions/adr-047-key-spelling.md)）
- v3.xの `state` は読みません。`work_state` と `decision_state` に分けました（[ADR-136](../../.adaptrace/decisions/adr-136-records-and-analysis.md)）。残っていれば、`validate` が `legacy-state` で警告します
- OKF 0.1の `timestamp` は読めますが、`generated.at` への移行を勧める警告が出ます

## 型

| `type` | 内容 |
| --- | --- |
| `Requirement` | 要件・顧客の要望 |
| `Acceptance` | 受け入れ基準・成果の定義 |
| `Decision` | 意思決定の記録（ADRに相当） |
| `Task` | 作業項目 |
| `Risk` | リスクと対応策 |
| `Milestone` | マイルストーン |
| `Change Request` | 変更要求 |
| `Meeting` | 議事録 |
| `Communication` | 会議以外のやり取り（メール、電話、チャット、訪問など）の記録。[ADR-048](../../.adaptrace/decisions/adr-048-communication-type.md) |

型はプロジェクトごとに追加できます。表にない型もエラーにはなりません。
表の型を小文字やハイフンで書いた場合（`task`、`change-request`）は、書き方の修正を促す警告が出ます。
表の型と1〜2文字だけ違う型（`Decison`、`Tasks`）も、書き間違いとして警告が出ます。7文字以下の型で1文字を置き換えたものは警告しません（`Melting`）。2文字違う型は、先頭の3文字が同じものか、先頭の2文字が同じで文字の並びだけが違うもの（`Desicion`）だけを警告します（`Revision`、`Retirement` は警告しません）。4〜5文字の型（`Task`、`Risk`）は、1文字多い型と、隣り合う2文字を入れ替えた型だけを警告します（`Taask`、`Tsak`、`Tasks`。`Ask` や `Disk` は警告しません）。

## 依存関係のキー

値はパス1つ、またはパスのリストです。`null` は、依存先がないことを示します（[ADR-058](../../.adaptrace/decisions/adr-058-basis-keys.md)）。どのキーも、「このキーを持つ文書」から「値の文書」への向きを持ちます。

| キー | 意味 | 値の文書が変わったら |
| --- | --- | --- |
| `depends_on` | この文書は相手に依存している | この文書を見直す |
| `derived_from` | この文書は相手から導かれた | この文書を見直す |
| `satisfies` | この文書は相手（要件など）を満たす | この文書を見直す |
| `blocks` | この文書が終わらないと相手が進めない | （この文書が遅れたら、相手に影響する） |
| `supersedes` | この文書は相手を置き換える | （相手は無効になる） |
| `amends` | この文書は相手の一部を改める（[ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)、[ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md)） | この文書を見直す。相手に依存する文書は、この文書が確定したときに見直す |
| `changes` | この変更要求は相手を変える（相手は起点）。[ADR-023](../../.adaptrace/decisions/adr-023-changes-key.md) | （伝えない。承認したら、相手に `derived_from` で変更要求を追加する） |

- パスは、`/` で始めるバンドル絶対パスで書きます（`/requirements/security-mfa.md`）。そのファイルからの相対パス（`../requirements/security-mfa.md`）や、`.md` を省いた概念IDも読めます
- 本文のMarkdownリンクは「参照」で、依存関係とは別に扱います
- `supersedes` と `amends` は、書き換えない型の文書だけで使います。`amends` の相手は1つだけです。どちらも、文書を確定したときに効力を持ちます

### 確定の記録（`finalized`）

書き換えない型の文書は、確定した後に内容を変えません。確定は `finalized` に記録します。取りうる状態と、状態を変えるコマンドは、[状態遷移の仕様](lifecycle.md) にあります。

```yaml
finalized: { by: human:sato, at: 2026-11-20T10:00:00+09:00, supersedes: /decisions/adr-001.md, migrated: true }
```

- `by` と `at`：確定を記録した人と日時
- `agreed_by`、`agreed_at`、`basis`：合意した人、その日付か日時、根拠の文書。`finalize` に渡したときだけ書きます
- `supersedes`、`amends`：確定によって置き換えた文書と、改めた文書。効力の正本です。`supersedes` は、1つならパス、複数ならリストで書きます。`amends` は1つのパスです。却下した決定には書きません
- `migrated: true`：`migrate` が、移行のときに確定済みとみなしたことを示します
- 書くのは `finalize`、`new --finalize`、`migrate` です（下の「文書の確定」）
- `revoked`：確定を取り消した記録（`by`、`at`、`reason`）。`revoke` が書きます（下の「確定の取り消し」）
- 置き換えられた文書には `status: deprecated` と `superseded_by` を、改められた文書には `amended_by` を写します。写しは表示のための値で、判定には使いません。手での編集やマージで正本と違ったときは、`validate` が `copy-mismatch` で示し、その文書を次に書くコマンドがそろえます（[ADR-145](../../.adaptrace/decisions/adr-145-copy-out-of-place.md)）

## 検証（`adaptrace validate`）

終了コードは、問題がないか警告だけなら0、エラーがあれば1、コマンドや引数の誤りなら2です。

`--strict` を付けると、型の推奨キーの不足を `missing-recommended` で、変更要求の最後の判断と、確定した決定、承認、合意文書にない合意の情報を `missing-agreement` で警告し、警告が1件でもあれば終了コードを1にします。ただし、次の警告は終了コードを変えません。

- `unknown-hash-method`：新しいバージョンが書いた記録で、このバージョンでは修正できないからです。ただし、その記録のほかに調べる手段がない文書は、`missing-content-hash` で失敗します。調べていない文書を、CIで見落とさないためです
- `log.md` の `broken-link`：どの階層の `log.md` でも除きます。記録である `log.md` の古い項目が、後で削除した文書を指すことがあるからです（[ADR-057](../../.adaptrace/decisions/adr-057-validate-strict.md)）
- `occurred_at` の `missing-recommended`：会議ややり取りの時刻が分からないことがあり、推測した時刻を書くよりよいからです（[ADR-059](../../.adaptrace/decisions/adr-059-occurred-at-warning.md)）
- 日付だけの `occurred_at` の `invalid-datetime`：同じ理由です。時刻が分からなければ、日付だけを残してよいとしているからです（[ADR-052](../../.adaptrace/decisions/adr-052-meeting-keys.md)、[ADR-062](../../.adaptrace/decisions/adr-062-occurred-at-date-only.md)）
- `finalized` の `missing-agreement`：確定した記録には、後から合意の情報を追加できないからです。確定する前に、`finalize` のプレビューが `confirm` で示します。変更要求の判断は `decide` で記録し直せるので、除きません

推奨キーを調べるのは、下書きでも廃止でもない文書だけです。`changed-after-approval`、`missing-agreement` と、`invalid-decisions` の `decision_state` との違いは、廃止した文書では調べません。ほかの警告は、下の表に対象外の文書を書いたものを除き、すべての文書を調べます。エージェントがファイルを直接書いた後の確認や、CIでの検査に使います。MCPの `validate` では、`strict: true` で同じ警告を返します。

`--format json` は、指摘ごとに `severity`、`code`、`file`、`line`、`message` を返します。`message` に対処の方法を含む指摘は、`summary`（何が問題かを示す短い1行）と `advice`（対処の方法）も返します。今は `stale-generated`、`missing-generated`、`missing-content-hash`、`non-json-content`、`dependency-deadlock` と、下の表で「段階の検査」と書いたコードが該当します。`message` は従来どおり全文です。エディターの一覧などには `summary` を表示し、`advice` は別に示す使い方を想定しています。MCPの `validate` も同じです。

`stale-generated` と `missing-generated` は、その文書を今の状態で記録できるコマンドの一覧 `records` も返します（[ADR-130](../../.adaptrace/decisions/adr-130-record-quick-fix.md)）。記録のある文書で、本文だけが変わった `stale-generated` は `["review", "stamp"]` です。フロントマターが変わった `stale-generated`、記録のない文書の `stale-generated` と `missing-generated` は `["stamp"]` です。`review` は、記録のないフロントマターの変更と、`--meaning-changed` のない記録のない文書を断るためです（[ADR-078](../../.adaptrace/decisions/adr-078-frontmatter-by-tools.md)）。確定した文書や廃止した文書では、その段階でできるコマンドだけを返します（[ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)）。どちらのコマンドも断る状態では返しません。どちらもできない段階なら、`advice` に、代わりに行うことを示します。エディターは、`message` の文言ではなく `records` で、記録の操作を出すかを決めます。

本文のリンクは、概念の文書に加えて、`index.md` と `log.md` のものも確認します。
リンクは、CommonMarkの仕様どおりに読みます（[ADR-121](../../.adaptrace/decisions/adr-121-commonmark-parser.md)）。読むのは、`[text](target)` の形のリンクと、参照形式のリンク（`[text][1]`、`[text][]`、`[text]`）です。参照形式のリンクは、最初の定義（`[1]: target`）のリンク先を、リンクを使った行で確認します。リンク先に空白がある場合は、`<...>` で囲みます（`[text](<my file.md>)`）。コードブロック、インラインコード、HTMLコメント内のリンクと、エスケープした括弧（`\[a](b)`）は、リンクとして読みません。画像、自動リンク（`<https://...>`）、脚注（`[^1]`）、リスト項目の先頭のチェックボックス（`- [x]`）も、リンクとして扱いません。引用、リスト、画像、強調の入れ子が極端に深い本文は、解析に数秒から数分かかります。ほかのMarkdownのツールと同じく、上限は設けません（既知の制限）。

| 重さ | コード | 内容 |
| --- | --- | --- |
| error | `frontmatter` | フロントマターがない、閉じていない、YAMLとして読めない |
| error | `missing-type` | `type` がない、または空 |
| error | `index-frontmatter` | `index.md` に許されないフロントマターがある |
| error | `log-date` | `log.md` の日付の見出しが `YYYY-MM-DD` でない |
| error | `invalid-dependency` | 依存関係のキーの値が、パスでもパスのリストでも `null` でもない |
| error | `dependency-target` | 依存先が存在しない、概念の文書でない、バンドルの外にある |
| error | `non-json-content` | 内容のキーが、単純な書き方（1行のスカラー、1行のリスト、そのブロック形式のリストなど）でない。または、パーサーによって読み方が違う値を使っている（下の「内容のハッシュ」） |
| error | `dependency-cycle` | 見直しの連鎖（`depends_on`・`derived_from`・`satisfies`）か `supersedes` が循環している。見直しの連鎖は、確定も廃止もしていない文書どうしの循環だけを数える |
| error | `invalid-finalized` | `finalized` の形が正しくない（段階の検査） |
| error | `phase-unknown` | 写しのキーの誤りなど、ほかの理由で文書の段階を判定できない。`adaptrace.yml` の `record_types` か `decision_states` を読めない場合は、`adaptrace.yml` の指摘として1件だけ示す（段階の検査） |
| error | `invalid-replacement` | 更新を続ける型の文書が、`supersedes` か `amends` を持つか、指されている。または、`amends` が2つ以上の文書を指す（段階の検査） |
| error | `target-not-finalized` | `finalized` の `supersedes` か `amends` が、`finalized` のない文書を指している（段階の検査） |
| error | `finalized-mismatch` | 確定した文書の `supersedes` か `amends` が、`finalized` の記録と違う。却下した決定は調べない（段階の検査） |
| warning | `copy-mismatch` | `status`、`superseded_by`、`amended_by` の写しが、正本から求めた値と違う（段階の検査） |
| warning | `legacy-state` | v3.xの `state` が残っている（段階の検査） |
| warning | `decision-state-mismatch` | 下書きの `decision_state` が承認か却下を示している。または、確定した文書の `decision_state` がどちらも示していない（段階の検査） |
| warning | `invalid-decisions` | 変更要求の `decisions` が、`state`、`by`、`at`、`content` を持つ項目のリストでない。この場合は、判断の後の変更を調べない。または、`decision_state` が最後の判断と違う（段階の検査） |
| warning | `changed-after-approval` | 変更要求の最後の判断が承認で、その後に意味か依存関係（`changes` を含む）が変わったか、`resource` が別のファイルやURLを指すようになった。または、承認していない本文か `resource` のファイルの記録がマージで入った（段階の検査） |
| warning | `older-hash-method` | `content_sha256` が前の方式（`v1`）である。前の形式のブランチをマージしたときに起こる。バンドル全体の `adaptrace migrate` で移す（段階の検査） |
| warning | `okf-version` | `okf_version` が0.2でない |
| warning | `type-spelling` | 表の型を小文字やハイフンで書いている。または、表の型と1〜2文字だけ違う |
| warning | `key-spelling` | キーの綴りが、既知のキー（「フロントマター」の表のキーや依存関係のキーなど）に近い（下の「キーの書き間違い」） |
| warning | `invalid-status` | `status` がOKFのライフサイクルの値でない |
| warning | `legacy-timestamp` | `timestamp` を使っている |
| warning | `invalid-generated` / `invalid-verified` / `invalid-datetime` | `generated`、`verified`、`stale_after`、`received_at`、`occurred_at` の形が正しくない。日付だけの `occurred_at` は「時刻がない」と示し、`--strict` でも終了コードを変えない（[ADR-062](../../.adaptrace/decisions/adr-062-occurred-at-date-only.md)） |
| warning | `invalid-sources` | `sources` がマッピングのリストでない。この形は `stale` で追跡されず、根拠の推奨キーにも数えない |
| warning | `dependency-deadlock` | 文書どうしが互いに待っている（下の「デッドロック」） |
| warning | `broken-link` | 本文のリンク先が存在しない。OKFでは壊れたリンクが許されるため、警告にする |
| warning | `missing-resource` | `resource` か `sources[].resource` が指すローカルのファイルが存在しないか、通常のファイルでない（下の「Markdown以外のファイル」）。`fixed-file-changed` で示すファイルは除く |
| warning | `resource-in-bundle` | `resource` が、バンドルの中のMarkdownファイル（文書、`index.md`、`log.md`）を指す。確定した文書、廃止した文書、版（`snapshot` のある文書）では調べない。`resource` を変えられないため。段階を判定できない文書では、`phase-unknown` を解消した後に示す（下の「Markdown以外のファイル」） |
| warning | `fixed-file-changed` | 確定した文書の `resource` のファイルが、`resource_sha256` と違うか、ない。後から廃止した文書でも調べる。`resource` がバンドルの文書を指す場合は調べない。Adaptraceが記録を書くと変わるため。ファイルを元に戻すと消える。新しい内容は、新しい文書と別のファイルに書く（段階の検査） |
| warning | `invalid-sha256` | `resource_sha256` か `sources[].sha256` が、16進数64桁の文字列でない |
| warning | `unlinked-sha256` | SHA-256を記録しているのに、指す値がローカルのファイルとして読めない（`/pm/...` と書いたなど）。追跡されていない |
| warning | `missing-generated` | `generated.at` も `timestamp` もない。内容の最終更新が分からない（下の「最終更新」）。`verified` だけがある文書と、`generated` に `at` がない文書も含む。`at` の形式が違う文書は、`invalid-datetime` が示す。CLIとMCPの `validate` だけが調べる |
| warning | `invalid-created` / `invalid-modified` | `created` か `modified` が、空でない `by` とUTCオフセット付きの `at` を持つマッピングでない。`null` と書いた場合は警告しない。`migrate` と `propose_update` は書き換えないので、手で修正する（下の「作成と変更の日時」） |
| warning | `invalid-review-requested` | `review_requested` がリストでない。または、空でない `by` か、UTCオフセット付きの `at` がない項目や、`/` で始まらない `because` がある。`because` は省略するか `null` にしてもよい。`because` の文書が今ないことは警告しない（[ADR-065](../../.adaptrace/decisions/adr-065-review-requested.md)） |
| warning | `stale-generated` | 内容（本文、`title`、依存関係のキー、`sources`）を変えたのに、`generated` も `verified` も変えていない（下の「更新漏れの検出」）。CLIとMCPの `validate` だけが調べる。`content_sha256` で調べる。`content_sha256` がない文書は調べない（`missing-content-hash`） |
| warning | `missing-recommended` | 型の推奨キーがない（下の「推奨キー」）。`--strict` のときだけ調べる |
| warning | `missing-agreement` | 変更要求の最後の判断か、確定した `Decision`、`Approval`、`Agreement` の `finalized` に、`agreed_by`、`agreed_at`、`basis` のどれかがない（段階の検査）。未決を意味する値と、`migrated: true` の文書は除く。`--strict` のときだけ調べる |
| warning | `invalid-dependency-versions` | `dependency_versions` が、`/` で始まるパスから、`by`、`at`、`verified`、`standing`、`to`、`amended`、`of` を持つ項目への写像でない（下の「依存先の見直しの記録」） |
| warning | `invalid-health-kept` | `health_kept` が、`{ code, kind, to, reason, by, at }` のリストでない（下の「残すと決めた提案の記録」）。`health` はその値を読まない |
| warning | `invalid-content-hash` | `content_sha256` が、`frontmatter` と `body` の2つのキーを持つマッピングでない。または、`v1:` か `v2:` の値が小文字の16進数64桁でない。方式名で始まらない値がある場合も含む（下の「内容のハッシュ」） |
| warning | `unknown-hash-method` | `content_sha256` が、このバージョンが知らない方式（`v3:` など）。その文書は調べない。`--strict` でも終了コードを変えない。その文書は、`missing-content-hash` でも示す |
| warning | `missing-content-hash` | 記録（`generated`、`verified`）か見直しの依頼がある文書に、`content_sha256` がない。`content_sha256` が知らない方式の場合も示す（`unknown-hash-method` と重ねて示す）。この文書は、記録のない変更を調べない（`stale-generated` を示さない）。`adaptrace migrate` で追加する（下の「バンドルの移行」）。書き込むコマンドは、この文書を断る（下の「共通の検査」）。v2.xまでは `--strict` のときだけ示し、gitで調べていた |

### キーの書き間違い

OKFでは知らないキーも許されるので、依存関係のキーを書き間違えてもエラーになりません。その依存関係は存在しないものとして扱われ、`impact` や `stale` から漏れます。
そこで、次のキーを `key-spelling` として警告します（[ADR-047](../../.adaptrace/decisions/adr-047-key-spelling.md)）。文字数は、区切り（`_`、`-`、空白）を除いて数えます。依存関係のキーとみなす警告は、値がパスかリストのときだけ出します（`blocked: true` は警告しません）。

- 大文字・小文字と区切り（`_`、`-`、空白）を除くと、既知のキーと同じ（`dependsOn`、`derived-from`）
- 既知のキーに `s` を付けた形か、`s` を除いた形（`block`、`tag`）
- 6文字以上で、既知のキーと1文字だけ多いか少ないか、隣り合う2文字が入れ替わっている（`depend_on`、`recieved_at`、`work_stat`）
- 8文字以上で、既知のキーと1文字だけ違う（`supercedes`）
- 書いたキーと既知のキーの両方が9文字以上で、先頭の3文字が同じで、2文字だけ違う（`depends_to`）
- 依存関係の別の言い方（`dependencies`、`depends`、`depend`、`derived`、`satisfy`、`blocking`）
- 依存関係を相手の側から書いたキー（`blocked_by`、`blocked`、`blocks_on`、`blocks_by`、`blocker`、`superseded`、`satisfied_by`、`satisfied`、`satisfiers`、`depended_on`、`dependents`、`derived_by`、`changed_by` など）。Adaptraceは、関係を一方の文書にだけ書きます。相手の文書に、対応するキーを書きます。`blocked_by` などは、この文書の `depends_on` でも書けます

既知のキーは、「フロントマター」の表のキー、依存関係のキー、`okf_version`、`timestamp` と、コマンドが読む `owner`、`due`、`backlog` です。

次のキーは、別のものを表すとみなし、警告しません。

- 5文字以下のキーで、`s` の有無のほかに1文字違う（`size`）
- 7文字以下で、既知のキーと同じ長さで1文字を置き換えた（`charges`、`chances`）。短い語は、1文字の置き換えで別の語になりやすいため
- 既知のキーに単語を付け足した（`description_en`、`verified_by`）
- 依存関係でないキーの単語を、丸ごと別の単語にした（`requested_at`、`received_by`）
- 日時に使われることが多い `changed`

### デッドロック

`blocks` と `depends_on` は、どちらも「待つ」関係を表します。

- `A blocks B`：BはAを待つ
- `A depends_on B`：AはBを待つ

この「待つ」関係が循環し、その中に `blocks` が1つでもあると、どの文書も先に進めないデッドロックになります。
たとえば `A depends_on B` と `A blocks B` が同時にあると、AとBは互いを待ちます。

デッドロックはエラーにせず、警告にします（[ADR-009](../../.adaptrace/decisions/adr-009-deadlock-warning.md)）。計画の途中では、一時的に起こりうるためです。
警告では、誰が誰を待っているかを示します。そのうえで、依存を1つ外すか、文書を分けて一部の作業を始められるようにすることを促します。

`depends_on` だけの循環は、見直しの連鎖の循環（`dependency-cycle`）としてエラーになります。

デッドロックの検出は、廃止した文書も数えます。`board` は中止したTaskを待ちの相手にしないので、中止したTaskを含むデッドロックは、`board` には表れません。中止したTaskの依存関係を外すと、警告は消えます。

## グラフ（`adaptrace graph`）

- `--format mermaid`（既定）：Mermaidの `graph LR`。依存関係は実線で示します。`--references` を付けると、本文のリンクを点線で追加します
- `--format json`：`nodes`（パス、ID、型、表示名、`status` と、型に当てはまる `work_state`、`decision_state`）、`edges`（`from`、`to`、`kind`）、`backlinks`（文書ごとの入ってくる辺）

## 最終更新

影響分析と陳腐化の検出は、文書の「最終更新」を比較します（[ADR-010](../../.adaptrace/decisions/adr-010-last-updated.md)、[ADR-029](../../.adaptrace/decisions/adr-029-no-git-dates.md)）。

1. `generated.at`
2. なければ、古い `timestamp`
3. どちらもなければ「不明」とし、比較しない

gitのコミットの日時は使いません。コミットするまで決まらず、cloneの深さでも変わるためです。どこで実行しても、同じ結果になります。
`generated` も `timestamp` もない文書は、`validate` が `missing-generated` で警告します。gitの日時で最終更新を補っていたバンドルは、`adaptrace migrate` で一度だけ移行します（下の「バンドルの移行」）。

日時は、UTCオフセット付きのISO 8601だけを読みます。
`2026-10-29` や `2026-10-29 10:00` のような値は、実行する環境のタイムゾーンで結果が変わります。そのため「日時なし」として扱います（validateも警告します）。

見直して変更が要らなかった場合は、`generated` を変えずに、`verified: { by, at }` を今の日時にします（[ADR-020](../../.adaptrace/decisions/adr-020-verified-review.md)、[ADR-021](../../.adaptrace/decisions/adr-021-verified-review-followup.md)）。見直しの記録には、`adaptrace review` を使います（下の「見直しの記録」、[ADR-077](../../.adaptrace/decisions/adr-077-review-command.md)）。

- 文書の「見直した日時」は、内容の最終更新と `verified.at` のうち、新しい方です。`verified` がリストのときは、最も新しい `at` を使います
- 文書が古いかどうかは、依存先の今の版と、`dependency_versions` に記録した版を比べて判定します（下の「依存先の見直しの記録」、[ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md)）。`impact`、`stale`、`progress` で同じです。見直した日時は、表示に使います
- そのため、見直しだけなら、その文書に依存する文書は古くなりません。内容を変えたときは `generated` を更新するので、依存する文書が見直しの対象になります
- 内容の日時がなく `verified` だけがある文書は、最も古い `verified.at` を内容の最終更新として使います。見直すたびに内容の日時が進まないようにするためです
- `verified` を追加するときは、それまでの記録を残し、リストの末尾に追加します
- `assess` の `verified` の更新案は、`verified`、`modified`、`content_sha256`、`dependency_versions` の行だけを変えます。1行の `verified: { ... }` と、ブロック形式のリストでは、ほかの行とコメントを残します。それ以外の書き方では、`verified` の部分を書き直します。それまでの記録を失わずに追加できないとき（引用符で囲んだキーなど）は、案を作らずにエラーにします
- 出力では、見直した日時を「reviewed」（JSONでは `reviewed`）として示します

### 内容の変更

`generated` を進めるのは、内容を変えたときだけです（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）。OKF 0.2の定義（"the content's last meaningful change"）に従います。Adaptraceは、次の変更を「内容の変更」とします。

- 本文
- `title`
- 依存関係のキー（`depends_on`、`derived_from`、`satisfies`、`blocks`、`supersedes`、`changes`、`amends`）
- `sources`

ほかのキー（`work_state`、`decision_state`、`owner`、`due`、`status`、`tags`、`stale_after` など）だけの変更では、`generated` を進めません。Taskを `done` にしても、依存する文書は古くなりません。

- 比べるのは、読んだ値です。書き方の違い（1つの値とその1つだけのリスト、引用符の有無）と、本文の前の空行と末尾の空白は、変更として数えません。最初の行の字下げは、変更として数えます。キーがないこと、値のないキー、空のリストは、どれも「依存先がない」として同じに扱います
- 依存関係のキーは、指す文書の集まりとして比べます。並び順、相対パスとバンドル絶対パスの違い、`.md` の有無、同じ文書の重複は、変更として数えません
- `sources` の各項目の `sha256` は、見直しの記録なので、内容に含めません
- `type` と `resource` も、内容に含めません。`resource` が指すファイルの変化は、`stale` が `resource-changed` で知らせます
- 機能ごとに日時をどう書くかは、次の節「作成と変更の日時」で表にまとめます

### 作成と変更の日時

`created` と `modified` は、Adaptraceが追加したキーです（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）。記録と表示だけに使い、`impact`、`stale`、`progress` の計算には使いません。比べるのは、`dependency_versions` の版です（ADR-088）。

- `created: { by, at }`：文書を作成した人と日時
- `modified: { by, at }`：最後に何かを変えた人と日時。内容の変更でも、それ以外の変更でも進めます。`verified` の追加と、見直しの依頼の削除も含みます
- 文書を作るときは、`created`、`modified`、`generated` を同じ値にし、この順に `generated` の位置に並べます
- 既存の文書に `modified` を追加するときは、`generated` の直前に置きます
- どちらもすべての型の推奨キーです（下の「推奨キー」）。`validate` は形も調べます。`by` が空でない文字列で、`at` がUTCオフセット付きのISO 8601でなければ、`invalid-created` か `invalid-modified` で警告します。日時が分からないときは `null` と書きます
- `list` の擬似的な列 `updated` は、今のまま内容の最終更新を示します。新しいキーは `--columns created.at,modified.at` で読めます

書き込む機能は、次のように日時を書きます。

| 機能 | `created` | `modified` | `generated` |
| --- | --- | --- | --- |
| `new`、`extract`、`meeting`、MCPの `propose_document` | 書く | 書く | 書く |
| `sync`（新しく取り込んだタスク） | 書く | 書く | 書く |
| `sync`（既存のタスクへの取り込み） | 変えない | 進める | 題か本文が変わったときだけ進める。`depends_on` だけの変更は `link` と同じく記録する（下の「Backlog.mdとの変換」） |
| `sync`（書き出しと対応づけの記録） | 変えない | 進める | 変えない |
| MCPの `propose_update` | 変えない | 進める | 内容が変わったときだけ進める |
| `assess`（`none`、`minor`） | 変えない | 進める | 変えない。`verified` を追加する |
| `assess`（`major`） | 変えない | 進める | 進める |
| `stamp` | 変えない | 進める | 進める |
| `migrate` | ないときだけ書く | ないとき、または書く `generated` より古いときに書く。`content_sha256` を追加した文書では進める | ないときだけ書く。`content_sha256` を追加する |
| `migrate --reviewed` | ない文書には書く（最も古い記録の値） | 進める | 変えない。`verified` を追加する。`--meaning-changed` のとき、使える `generated` がないとき、手で変えたキーがあるときは進める |
| `set` | 変えない | 進める | `title` か `sources` が変わったときだけ進める。確定した文書では変えない |
| `link` | 変えない | 進める | 変えない。見直しの依頼か `verified` を追加する。下書きの文書では進める |
| `review` | 変えない | 進める | 変えない。`verified` を追加する。`--meaning-changed` では進める |
| `decide` | 変えない | 進める | 変えない |
| `finalize` | 変えない | 進める。置き換えられるか改められる文書では変えない | 変えない |
| `revoke` | 変えない | 進める。写しを外す文書では変えない | 変えない |

`by` は、`--by` やMCPの `by` で渡したactorです。既定は `adaptrace/<バージョン>` です。`stamp` と `migrate` に文書を指定するとき、`set`、`link`、`review`、`decide`、`finalize`、`revoke`、`new --finalize` では、`--by` が必須です。バンドル全体の `migrate` で日時を書く処理は例外で、`process:git` か、文書に書かれた `generated`、`verified`、`review_requested` の `by` を使います（下の「日時の書き方」）。

### 更新漏れの検出

内容を変えたのに、`generated` も `verified` も変えていない文書は、`validate` が `stale-generated` で警告します（[ADR-029](../../.adaptrace/decisions/adr-029-no-git-dates.md)、[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）。内容とは、本文、`title`、依存関係のキー、`sources` です。

`content_sha256` がある文書は、ハッシュで調べます。gitは使いません（[ADR-064](../../.adaptrace/decisions/adr-064-content-hash.md)、[ADR-070](../../.adaptrace/decisions/adr-070-content-hash-split.md)、[ADR-086](../../.adaptrace/decisions/adr-086-content-baseline.md)）。

- `content_sha256` は、Adaptraceが最後に書いた、または記録した時点の内容のハッシュです（下の「内容のハッシュ」）。日時は使いません
- 今の内容のハッシュが `content_sha256` と同じなら、警告しません。Adaptraceが書き換えた後に、だれも内容を変えていないためです
- 違えば、`stale-generated` を示します。警告には、変わった側（`frontmatter` か `body`）を示します。案内も変わった側で分けます。フロントマターなら、変更を元に戻して `set` か `link` で変えるか、`stamp` で記録するよう示します。本文なら、`review` か `stamp` で記録するよう示します（[ADR-078](../../.adaptrace/decisions/adr-078-frontmatter-by-tools.md)）。確定した文書と廃止した文書は、変えた内容を記録できないので、元に戻すよう示します
- 内容を手で以前の記録の時点に戻した場合も、`content_sha256` と違うので警告します
- 見直しの依頼（`review_requested`）を手で削除しても、警告しません。依頼は内容ではなく、Adaptraceの書き換えは `content_sha256` に記録済みのためです（ADR-086）
- `generated` や `verified` は手で書き換えず、見直しの記録には `adaptrace review` を、それ以外の記録には `adaptrace stamp` を使ってください。記録を手で書いても `content_sha256` は変わらないので、警告は消えません。`content_sha256` も手で書かないでください

`content_sha256` がない文書は、記録のない変更を調べません。`validate` は、記録か見直しの依頼がある文書を `missing-content-hash` で示し、`--strict` では終了コードを1にします。`adaptrace migrate` で追加してください（下の「バンドルの移行」）。書き込むコマンドは、この文書を断ります（下の「共通の検査」）。v2.xまでは、gitの履歴で調べていました。この検査と、`supersede` の付け替えを見分ける推測は、v3.0.0で削除しました（[ADR-064](../../.adaptrace/decisions/adr-064-content-hash.md)、[ADR-070](../../.adaptrace/decisions/adr-070-content-hash-split.md)、[ADR-075](../../.adaptrace/decisions/adr-075-release-v2.md)）。

- 内容の意味を変えたなら `generated` を、言い回しの修正だけなら `verified` を更新すると、警告は消えます
- この検査と `missing-generated`、`missing-content-hash` は、CLIとMCPの `validate` が加えます。MCPの更新案の検査には含めません

### 内容のハッシュ

文書のキー `content_sha256` に、Adaptraceが最後に書いた、または記録した時点の内容のハッシュを持ちます（[ADR-064](../../.adaptrace/decisions/adr-064-content-hash.md)、[ADR-070](../../.adaptrace/decisions/adr-070-content-hash-split.md)、[ADR-086](../../.adaptrace/decisions/adr-086-content-baseline.md)）。更新漏れの検出に使います。変更を検出するためのもので、改ざんの防止にはなりません。

```yaml
generated: { by: human:alice, at: 2026-12-01T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:3a7f...", body: "v2:9c1e..." }
```

- フロントマター側と本文側の2つの値を持ちます。値は二重引用符で囲んで書きます。各値は、正規化の方式の名前、`:`、SHA-256の小文字の16進数64桁です。このバージョンが書く方式は `v2` です。`format: 3` のバンドルでは、`v1` の文書の変更を判定しません（下の「共通の検査」）。`v1` を読むのは `migrate` だけです（[ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md)）
- 計算は、`generated` を進めるかの判定（上の「内容の変更」）と同じ規則です。`work_state` などだけを変えても、ハッシュは変わりません。文書を移動しても、依存関係がバンドル絶対パスなら変わりません。相対パスの依存関係は移動した先から解決するので、階層が変わると指す文書が変わり、ハッシュも変わります
- `v2` のフロントマター側
  - 対象は、`title`、依存関係のキー、`sources` です。`sources` の各項目の `sha256` は除きます
  - 内容のキーは、次の単純な書き方だけで書きます（[ADR-091](../../.adaptrace/decisions/adr-091-hash-json-shape.md)）。どのYAML 1.2のパーサーでも、同じ値に読めるためです
    - 列0から始まる最上位の行に書きます
    - 値は、1行のスカラー（引用符なし、`"…"`、`'…'`）、そのスカラーの1行のリスト（`[a, b]`）、そのスカラーを項目とするブロック形式のリスト（`- …`）のどれかです。リストの項目にリストは書けません
    - `sources` の項目は、マッピングでもかまいません。1行（`{ title: a }`）か、ブロック形式（`title: a` の行の並び）で書きます。値は、1行のスカラー、1行のリスト、スカラーのブロック形式のリストのどれかです。Adaptraceは、この中のリストをブロック形式で書きます
    - キーは文字列で、同じマッピングで重複させません
    - 内容のキーは `key:` の形だけで書きます。引用符を付けたキー、`?` で始まる明示的なキー、`:` の前に空白があるキー、タグやアンカーを付けたキーは使えません
    - 最上位のキーに、エイリアス（`*`）と、1行のスカラーでない明示的なキーは使えません。内容のキーでありうるためです
    - 行末のコメントと、コメントだけの行は書けます
  - スカラーは、YAML 1.2のコアスキーマで読みます。`yes`、`on`、日付に見える値は文字列、`017` は10進数の17、`0o17` は15、`0x1F` は31です。`title` と `sources` は、キーがないことと `null` を、どちらも `null` にします
  - 単純な書き方に合わない文書は、`validate` のエラー（`non-json-content`）にします。手で修正してください。複数行のスカラー、ブロックスカラー（`|`、`>`）、タグ、アンカー、エイリアス、マージキー、明示的なキー、複数行のフローは、どれも合いません
  - 単純な書き方の中でも、次のものはエラーにします
    - 文字列でないキー（`1:`、`true:` など）と、重複したキー
    - 有限でない数（`.inf`、`.nan`）
    - パーサーによって読み方が違う文字列。YAMLが許さない制御文字、引用符なしと `'…'` の中のバイトオーダーマーク（U+FEFF）、サロゲートのエスケープ（`\ud83d` など）です
    - YAML 1.2のコアスキーマと実装のパーサーで、読んだ値が違うもの（`-0x1f`、2の64乗を超える16進数など）。検査では、コアスキーマで読んだ値を、実装のパーサーの値と比べます
  - これらの文書には、どのコマンドも `content_sha256` を書きません。`migrate` も書かず、手で修正するよう示します
  - 値は、ECMAScriptの `JSON.stringify` で、空白のないJSONにします。オブジェクトのキーは、UTF-16のコード単位の順に入れてから書きます。UTF-8でハッシュを取ります
    - 配列の添字になるキー（`"0"` から `"4294967294"` まで。符号と先頭の `0` がないもの）は、ほかのキーより前に、数の順に並びます。ECMAScriptのオブジェクトのプロパティの順です。`"-1"` や `"01"` は、ほかのキーと同じくUTF-16の順です
    - 数は、IEEE 754の倍精度で読み、ECMAScriptの数の書き方で書きます。`1.0` と `1` は同じです。大きな整数は精度を失います。`-0` は `0` です
    - `"`、`\`、制御文字は、JSONの書き方でエスケープします。ASCII以外の文字は、エスケープしません
  - 実装はBunのYAMLパーサー（`Bun.YAML.parse`）を使います。単純な書き方の範囲で、YAML 1.2のコアスキーマと同じ結果になることを `tests/hash.test.ts` と `tests/yaml-shape.test.ts` で確認します
  - 依存関係のキーは、文書のパスから解決したバンドル絶対パス（`.md` なし）のリストにします。重複を除き、UTF-16のコード単位の順に並べます。1つの値とリスト、相対パスと絶対パスは同じに扱います。キーがないこと、`null`、空のリストは、どれも空のリスト（`[]`）です。パスでない値は、書かれたとおりに使います
  - 例：`title: 仕様`、`a.md` の `depends_on: [b.md]` は、`{"amends":[],"blocks":[],"changes":[],"depends_on":["/b"],"derived_from":[],"satisfies":[],"sources":null,"supersedes":[],"title":"仕様"}` になります
  - `v2` の対象のキーは、`title`、7つの依存関係のキー、`sources` の9つに固定します。`v1` は、`amends` を除く8つです。ほかの決まりは同じです。内容のキーを増やすときは、新しい方式にします
- `v2` の本文側（`v1` と同じ）
  - 先頭のBOMを除き、改行をLFにそろえます。本文の先頭の空行と、末尾の空白と空行を除きます。UTF-8でハッシュを取ります
  - 行末の空白は除きません。Markdownでは、行末の2つの空白が改行の意味を持つためです。Unicodeの正規化もしません
- 内容を書き換えるか記録する機能は、書いた後の内容のハッシュを `content_sha256` に書きます。`new`、`extract --write`、`meeting --write`、`sync`、`stamp`、`set`、`link`、`review`、`migrate`、MCPの `propose_document` と `propose_update`、`assess` の更新案です
  - 書き込む前に記録のない変更がある文書（`stale-generated`）は、その変更を記録する機能だけが書けます。`stamp`、`review`、`migrate --reviewed` です。ほかの機能は断ります。記録のない変更を、Adaptraceの書き込みとして隠さないためです
  - 内容を変えない書き込み（`work_state` の `set` など）は、`content_sha256` を変えません
- `generated`、`verified`、`review_requested` の項目には、`sha256` を書きません。v2.xまでが項目に書いた `sha256` は、`migrate` だけが読みます（下の「バンドルの移行」）。`validate` は、残っていても警告しません。`migrate` も削除しません
- 記録を書く機能は、記録する日時を同じ決まりで選びます（[ADR-080](../../.adaptrace/decisions/adr-080-record-time.md)）。最新の記録、`modified`、変更要求の判断（`decisions`）のどれよりも後にします。今の日時がそれ以前なら、その1秒後にします。記録、`modified`、`decisions` のどれかに、10分より先の未来の日時がある文書には書きません。その日時を先に手で修正してください。`stamp`、`set`、`link`、`review`、`decide`、`finalize`、`revoke` は断ります。`assess` はその文書の更新案を作らず、`sync` はそのタスクを同期せず、それぞれ理由を示します。確認するのは記録を書く場合だけです。同期済みのタスクなど、書き込みが不要な場合はエラーにしません

### 依存先の見直しの記録（`dependency_versions`）

`dependency_versions` は、文書を最後に見直した時点の、依存先ごとの見え方です（[ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md)、[ADR-092](../../.adaptrace/decisions/adr-092-dependency-versions.md)、[ADR-138](../../.adaptrace/decisions/adr-138-versions-and-finalize.md)、[ADR-142](../../.adaptrace/decisions/adr-142-compare-without-version.md)）。`stale`、`impact`、`progress` と、`verified` を書く前の確認は、これで依存先の変更を調べます。日時は使いません。ブランチのマージや時計のずれで、記録の日時の順番が内容の順番と食い違うためです。

```yaml
content_sha256: { frontmatter: "v2:d8b9602e…", body: "v2:906c2271…" }
dependency_versions:
  /requirements/login.md: { by: human:sato, at: 2026-12-10T10:00:00+09:00, of: d8b9602e/906c2271 }
  /decisions/old.md: { by: human:kato, at: 2026-12-12T09:00:00+09:00, to: /decisions/new.md, amended: { /decisions/part.md: 5f0c11ab }, of: d8b9602e/906c2271 }
```

- キーは、依存先のバンドル絶対パスです。対象は、`depends_on`、`derived_from`、`satisfies` の依存先と、`amends` の相手です。廃止した依存先も対象です。`amends` の相手が `snapshot` で作った版のときは、対象にしません
- 依存先が置き換えられていれば、置き換えた文書までたどり、その文書の見え方を記録します。`amends` の相手はたどりません
- 値は、依存先の見え方と、項目を書いた時点の文書自身の内容です。1つの項目を1行のフローのマッピングで書きます。マージで同じ項目を両方のブランチが変えると、同じ行が競合するためです
  - `by` と `at`：依存先の版です。依存先の最新の `generated` の `by` と `at` を、書かれた文字列のまま書きます
  - `verified: true`：`generated` がなく `verified` だけの依存先の版に付けます。版は、最も古い `verified` の `by` と `at` です。同じ時刻の項目が複数あれば、`by`、`at` の文字列の順で最初のものを使います。項目の並び順では変わりません。後の見直しでは変わらず、`generated` を書くと変わります
  - `standing`：依存先の効力です。`rejected`（却下した決定）か `retired`（廃止）のときだけ書きます
  - `to`：依存先が置き換えられているとき、たどった先の文書のパスです
  - `amended`：依存先の一部を改めた、有効な文書のパスと、その見え方を示す16進数8桁です。改めた文書がなければ書きません
  - `of`：項目を書いた時点の、文書自身の `content_sha256` の短縮形です。`frontmatter` と `body` の値の、`v2:` の後の16進数の先頭8桁ずつを、`/` でつなぎます。`content_sha256` のない文書では書きません
- 版は、`generated` を書く記録だけで変わります。`generated` は意味の変更の記録なので、依存元には意味の変更だけが伝わります。`verified` を書く見直しと、依頼を書く `link` は、内容が変わっても版を変えません。誤字の修正を `review` で記録しても、依存元は見直しの対象になりません
- 版は、`by`、`at`、`verified` が等しいかどうかだけで比べます。日時の前後は使いません。そのため、マージで日時の前後が入れ替わっても、結果は変わりません
- 内容が前の記録と同じでも、`generated` を書けば版は変わります。ただし、今の `generated` と同じ `by` と `at` を `--at` で渡した記録は、版が変わらないので断ります。記録のない手での変更は、版ではなく `content_sha256` の `stale-generated` で検出します
- 記録（`generated`、`timestamp`、`verified`）のある文書を、依存先ごとに比べます。変わったとみなす理由は、`since` のリストで示します
  - `never`：項目がない。読めない項目も同じに扱います。版がなく、却下、廃止、置き換え、一部の改定のどれもない依存先は、項目がなくても、変わったとみなしません
  - `content`：項目の `of` が、文書の今の `content_sha256` の短縮形と違う。項目は、別の内容について書かれたものなので、今の内容の見直しを示さないためです（[ADR-092](../../.adaptrace/decisions/adr-092-dependency-versions.md)）
  - `version`：版が違う
  - `standing`：効力が違う。依存先が却下か廃止になった場合と、有効に戻った場合です
  - `amended`：改めた文書か、その見え方が違う
  - `target`：たどった先の文書が違う
- `never` と `content` は単独で示します。ほかの理由は、当てはまるものをすべて示します
- 依存先を廃止すると、依存元は一度だけ見直しの対象になります。見直しを記録すれば、廃止した依存先に依存したままでも、対象から外れます
- 判定できない依存先は、変わったとも、変わっていないともみなさず、`unknown` に理由とともに示します。段階を判定できない文書と、`content_sha256` が `v1` の文書です
- 比べる `content_sha256` は、記録された値です。記録のない手での変更は、`stale-generated` で検出します
- `stale` の `older-than-dependency` と `impact` の各文書は、比べた結果を示します。JSONでは次のキーです。`impact` では、1段階近い依存先（`via`）と比べた結果です。比べない文書では、`since` は `null` です
  - `to`：依存先をたどった先の、今の文書
  - `version`：その文書の今の版（`by`、`at`、`verified`）
  - `reviewedVersion`：項目の版。項目がなければ `null`。`updated` の `reviewed`（最後に見直した日時）とは別のものです
  - `since`：変わったとみなす理由のリスト。変わっていなければ、空のリスト
  - `provisional: true`：行き着く文書が、決定の競合のために決まっていない。競合していなければありません
- 記録のない文書は比べません。`content_sha256` のない依存先、`generated` が使えない依存先、`generated` がなく使える `verified` もない依存先には、版がありません。使える記録とは、空でない `by` と、時刻とUTCオフセットのある `at` を持つものです
- 書くコマンドは、利用者がしたことの種類で、`dependency_versions` に書く値を決めます。依存元が比べる版は、その書き込みが `generated` を書くかで決まります。表は1か所（`src/core/record-kind.ts`）にあり、どのコマンドもこれに従います

  | 種類 | コマンド | `dependency_versions` | `generated`（依存元が比べる版） |
  | --- | --- | --- | --- |
  | 見直し | `review`（`--keep-requests` も含む）、`link --reviewed`、`migrate --reviewed`、`assess` の `verified` の更新案 | すべての依存先の今の見え方（下の例外を除く） | 書かない |
  | 意味の変わった見直し | `review --meaning-changed`、`migrate --reviewed --meaning-changed`、`link --reviewed --meaning-changed`、判定した依存先のほかに変わった依存先がないときの、`assess` の `generated` の更新案。タイトル、依存関係、`sources` を手で変えた文書の `migrate --reviewed` | すべての依存先の今の見え方（下の例外を除く） | 書く |
  | 意味の変更 | `stamp`、下書きの `link`、下書きの依存関係を変える `sync` の取り込み、外すだけの `link --meaning-changed`、ほかにも変わった依存先があるときの、`assess` の `generated` の更新案 | 今の値を残す（外した依存先の項目は削除する） | 書く |
  | 見直しの依頼 | 依頼を書く `link`、依存先を追加するだけの `sync` の取り込み | 今の値を残す | 書かない |
  | 編集 | `set`、`sync` の取り込み、MCPの `propose_update` | 今の値を残す | 内容が変われば書く。確定した文書では書かない |
  | 依存関係を外すだけ | 外すだけの `link`（[ADR-090](../../.adaptrace/decisions/adr-090-link-remove-edit.md)）、`link --dedupe`、依存先を外すだけの `sync` の取り込み | 外した依存先の項目を削除し、ほかは残す | 書かない |
  | 新しい文書 | `new`、`extract --write`、`meeting --write`、`sync` の新しいタスク、MCPの `propose_document` | すべての依存先の今の見え方 | 書く |

  - 「すべての依存先の今の見え方」を書く見直しは、書く前に、下の「`verified` を書く前の確認」で確認します
  - 例外：見直しでも、書き込みの後に残る見直しの依頼の `because` の文書は、編集と同じく項目を残します（[ADR-094](../../.adaptrace/decisions/adr-094-review-unchecked-dependencies.md)）。見直していないためです。`review --keep-requests` と、`--because` で選ばなかった依頼です。依存先の見え方は変えず、項目がなければ書きません。依頼を済ませる見直しで、その依存先の今の見え方を書きます
  - 「今の値を残す」書き込みでも、文書の `content_sha256` が変われば、残す項目の `of` を新しい内容に書き直します。ほかの値は変えません。書き直すのは、書き込みの前の内容について書かれた項目だけです。別の内容について書かれた項目は、そのまま残します（[ADR-092](../../.adaptrace/decisions/adr-092-dependency-versions.md)）。こうすると、内容の変更と見直しを別のブランチで行ってマージすると、同じ行が競合します。どちらの行を選んでも、合わない項目は見直していないものとして `stale` に示されます
  - 「今の値を残す」書き込みでも、記録のなかった文書に初めて記録（`generated`）を書くときは、項目のない依存先に今の見え方を書きます。それに照らして書いたとみなします。対象は、書き込みの前から依存していた依存先だけです。記録のないまま残る書き込み（内容でないキーだけの `set`、見直しの依頼を書く `link` など）では書きません。依存先について何も判断していないためです（[ADR-090](../../.adaptrace/decisions/adr-090-link-remove-edit.md)）
  - `link` と `sync` の取り込みで加えた依存先は、下書きの文書でも項目を書きません。見直しを記録するまで、`stale` に `never` で示します
  - `migrate --reviewed` が、使えない `generated` を作り直すと、その文書に初めて版ができます。それまで依存元はこの文書の版と比べていなかったので、依存元の項目は、日時から書きます。`verified` だけの文書に、意味を変えない `migrate --reviewed` が `generated` を書いたときは、版が変わります。このときは日時を使いません。前の版を持つ依存元の項目だけを、新しい版にします
  - `stamp` が文書の内容をそのまま記録して、初めて版ができたときは、記録があってその文書の項目がない依存元に、今の見え方を書きます（[ADR-103](../../.adaptrace/decisions/adr-103-first-version-as-recorded.md)）。依存元はそれまでこの文書の版と比べていなかったので、これに照らして書いたとみなします。記録する順番によって `stale` の結果が変わらないようにするためです
    - 内容をそのまま記録するとは、`content_sha256` がない文書を記録することです。Adaptraceが一度も書いていない、手書きの文書です。`content_sha256` があって記録のない文書では書きません。`link` は、記録のない文書に見直しの依頼を書くときにも `content_sha256` を更新します。そのため、内容が `content_sha256` と同じでも、依存元が見ていない変更があり得ます
    - ほかのコマンドの記録では書きません。`link`、`sync` の取り込み、`set`、`assess` の更新案は、内容を変えます。`review --meaning-changed` は、意味の変更を伝えます。依存元は `stale` に示されます
    - 依存元には項目と `modified` だけを書き、`generated` と `content_sha256` は変えません。同じ `stamp` で記録する依存元にも、記録の後に項目がなければ書きます
    - 次の依存先には書きません。見直しの依頼が残っている依存先、書き込みの前に日時のあった依存先、読めない項目がある依存先です。規則に合わない依存元も変えません。依存元の今の項目は、読めない項目も含めて残します
    - 依存元の項目を安全に書けないときは、記録全体を断ります
  - どのコマンドも、依存しなくなった依存先の項目を削除します。版がなく、却下、廃止、置き換え、一部の改定のどれもない依存先の項目は書きません。項目が残らなければ、キーを削除します
- 手で書かないでください。`validate` は、形の違う値を `invalid-dependency-versions` で警告します。読めない項目は、ないものとして扱います
- `progress` の起点と変更要求の比較は、`received_at` の日時でも行います（下の「見直しの状況」）

### バンドルの移行（`adaptrace migrate`）

バンドルを、このバージョンのデータ形式にそろえます（[ADR-082](../../.adaptrace/decisions/adr-082-entry-check.md)）。日時の移行とハッシュの追加を、1つの計画にまとめて行います。v2.xの `migrate-dates` と `stamp --backfill` は、v3.0.0でこのコマンドにまとめ、削除しました。

- 移行は `format` を1つずつ進めます。`adaptrace.yml` のないバンドルと `format: 1` は `2` に、`format: 2` は `3` に移します。続きがあれば、次に実行するコマンドを示します（[ADR-149](../../.adaptrace/decisions/adr-149-format3-migration-rules.md)）
- gitの履歴を使うのは、`adaptrace.yml` のないバンドルに対する、バンドル全体の初回の `migrate` だけです（[ADR-085](../../.adaptrace/decisions/adr-085-git-first-migration.md)）。`format: 3` への移行では、コミットしていない変更がないことだけをgitで確認します。移行した後は、どのコマンドもgitを見ません
- `adaptrace.yml` のないバンドルで、`adaptrace migrate [bundle]` は次を順に行います
  - gitの履歴から日時を書きます（下の「日時の書き方」）
  - 最新の記録の後に内容が変わっていないことをgitで確認できる文書に、`content_sha256` を追加します（下の「ハッシュの追加」）。日時を書いた文書にも追加します
  - `generated` のない文書には、`generated: { by: process:git, at: <最後のコミットの日時> }` と `content_sha256` を書きます。v2.x以前は、これらの文書を最後のコミットの時点で記録済みとして扱っていました（ADR-021）。その扱いを、ハッシュに置き換えるだけです（メンテナーの判断、2026-12-09）
  - v2.xが記録と依頼の項目に書いた `sha256` から、`content_sha256` を追加します（下の「ハッシュの追加」）
  - `adaptrace.yml` を作り、`format: 2` を書きます。文書を指定したときは作りません
- `format` が `1` のバンドルは、gitを使わず、次だけを行います。`format: 1` はv3.0.0の開発中だけの版です
  - v2.xの `sha256` から `content_sha256` を追加します
  - 下の `dependency_versions` を書き、`format` を `2` に上げます
- `format` が `2` のバンドルは、`format: 3` に移します（下の「`format: 3` への移行」）
- `format` を `2` に上げるとき（初回の移行を含む）は、記録のある文書に `dependency_versions` を一度だけ書きます（[ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md)）。日時で比べて文書より古い依存先だけを書きます。日時は、移行の前の値で読みます。ただし初回の移行では、gitから日時を補った直後の値で読みます（[ADR-099](../../.adaptrace/decisions/adr-099-git-dates-versions.md)）。先にv2.xの `migrate-dates` で日時を補ってから移行した場合と、同じ結果になります。gitの日時で文書より新しい依存先は書かないので、移行の後に `stale` の `older-than-dependency`（`since: never`）に出ます。文書と依存先の両方をgitが同じコミットで日時を補ったときは、日時が同じなので書きます。手で日時を書いた文書と、日時のない依存先を同じコミットに入れたときは、依存先にコミットの日時が入ります。多くの場合は文書の日時より新しくなるので、`stale` に出ます。`verified` だけの文書にも、gitの日時が `generated` に入り、その日時で比べます。そのため、v2.xの `stale` が `verified` の日時で示していた変更が、移行の後に示されないことがあります。`migrate-dates` を先に実行した場合も同じです。移行のほかの手順が今の日時で書いた日時では比べません。gitが補えず日時のない文書と依存先は、それまで比べていなかったので、今の版を書きます。gitの日時は、文書を最後に変えたコミットのauthor dateです。リベースやcherry-pickをしたブランチでは、変更が取り込まれた順と合わないことがあり、`stale` の結果が実際の順と食い違うことがあります。安全に書けない文書は、理由とともに示します
- バンドル全体の移行は、途中まで行うことはしません。次の前提を満たさないときは、何も書き込まずに断ります（終了コード1）。前提を満たせば最後まで行い、`adaptrace.yml` を作ります
  - gitのリポジトリの中では、コミットが1つ以上あること、浅いcloneでないこと、バンドルにコミットしていない変更がないこと。gitが無視するファイルの文書もないこと。gitがリポジトリを読めないときも断ります。コミットしていない変更は、コミットするかstashしてから実行します。移行の差分が、1つの変更として分かれます
  - gitの外では、`--no-git` を付けたときだけ移行します。gitで日時を管理していたバンドルを、誤ってgitの外へコピーしたかもしれないためです。`--no-git` では、gitの日時とハッシュを使いません。読める `generated` がある文書には、各文書の記録から `created` と `modified` を書きます。旧形式の `timestamp` だけの文書は、`by` を写せないので書き換えません（下の「日時の書き方」）。`created` は `generated` と同じ値にします。`modified` は、`generated` か、それより新しい `verified` や `review_requested` の最新の項目です。項目の `sha256` から `content_sha256` を追加できない文書は、規則に合わない文書として示します。内容の日時のない文書は規則に合いますが、gitが日時を持っていたかもしれないので、処理しなかった文書として示します。gitが日時を持っていたなら、書き込む前にgitのcloneで移行します。そうでなければ、移行の後に `migrate <文書> --reviewed` で記録します。`stamp` と違い、`created` も書きます。規則に合わない文書では、その文書の対処とともに示します。対処が記録を書くものなら、日時を記録するのは `migrate <文書> --reviewed` で、`migrate <文書> --by` は日時を記録しないことも示します。gitの中で `--no-git` を付けると断ります。移行が済んだバンドルでも断ります。文書を指定して `--no-git` を付けるのは、使い方の誤りです
- 移行の後も規則に合わない文書を、理由とともに示します。理由は次のどれかです
  - `content_sha256` がない。gitでも項目の `sha256` でも確認できない文書です
  - 最新の記録が古い `timestamp` だけである
  - `generated` か `verified` に、`by` がないか、時刻とUTCオフセットのある `at` がない
  - `content_sha256` の形が正しくないか、新しいバージョンの方式である
  - `review_requested` が一覧でないか、読めない項目がある
  - `validate` のエラーがある。依存先の文書がないだけの文書は含めません。`link` で外せるためです
- 記録のない文書は、規則に合う文書として扱います。新しく書いた文書は、`stamp` で記録します
- 初回の移行で `adaptrace.yml` を書かなかったとき（`--write` がないか、書き込みに失敗したとき）は、示す案内が移行の後に使うものであることを、見出しに示します
- `adaptrace.yml` がないバンドルと、`format: 1` のバンドルでは、文書を指定した `migrate` は断ります。先にバンドル全体の `migrate` を実行します。gitの日時とハッシュを、人の記録より先に取るためです
- 移行が済んだバンドル（`adaptrace.yml` がこのバージョンの版）では、バンドル全体の `migrate` は、項目の `sha256` から `content_sha256` を追加し（ADR-086）、マージで残った `v1` の文書を `format: 3` の形に移すだけです。ほかは書かず、規則に合わない文書を、理由ごとの対処の案内とともに示します（ADR-084）。残った `v1` の文書を、移す前に `migrate <文書> --reviewed` で記録して、版が変わるか初めて付いたときは、依存元が見直しの対象になることがあります。新しい文書は、`stamp` で記録します
- `adaptrace migrate <文書>... --by <actor>` は、`format: 2` のバンドルと、移行が済んだバンドルで、人の確認を根拠に `content_sha256` を追加します（下の「ハッシュの追加」）。gitでは確認しません。日時は書きません。ハッシュを追加した文書は、そのときから版を持つので、比べられるようになります。その文書の項目と、その文書の依存元が持つ項目のうち、まだないものを、移行のときと同じく日時から書きます
- `adaptrace migrate <文書> --reviewed --by <actor>` は、人が文書の全体を見直したことを根拠に、記録を作り直します（ADR-084）。`review` と同じく、文書は1つだけ指定します
  - 見直しの依頼（`review_requested`）をすべて削除します。リストでない `review_requested` と、読めない依頼も削除します
  - 旧形式の `timestamp` を削除します
  - `by` か読める `at` のない `generated` を削除します。`verified` は、同じ条件に合う項目だけを削除し、ほかの項目を残します。項目の `sha256` は、正しくなくても削除しません
  - そのうえで、今の内容を記録し、`content_sha256` を今の内容のハッシュにします。次のときは `generated` に記録し、それ以外は `verified` に記録します
    - `--meaning-changed` を付けたとき
    - 使える `generated` が残らないとき。記録のない文書も含みます
    - 記録の後に、タイトル、依存関係のキー、`sources` を手で変えたとき。`set` が `title` と `sources` の変更を `generated` で記録するのと同じです（ADR-078）。判定には `content_sha256` を使います。`content_sha256` がなければ、v2.xが最も新しい項目に書いた `sha256` を使います。どちらもなく判定できないときは、`verified` に記録します。キーを変えたなら `--meaning-changed` を付けます
  - `review` と違い、記録の後に手で変えた内容やキーがあっても断りません。人が文書の全体を見直したためです（メンテナーの判断、2026-12-09）
  - `created` のない文書には、元の記録（`generated` と `verified`）と新しい記録のうち、最も古い記録の `by` と `at` で `created` を書きます。削除する記録も含めます。旧形式の `timestamp` は `by` がないので含めません。`created` は内容の日時より後にしないためです。日時を移行できなかった文書に、ほかに `created` を書くコマンドがないためです
  - 断るのは次の文書です。規則に合い、記録のない変更も旧形式の `timestamp` もなく、内容の日時（`generated` か `timestamp`）がある文書（見直しは `review` で記録します）、`validate` のエラーがある文書（手で修正します）、後のバージョンが書いた `content_sha256` がある文書（Adaptraceを更新します）、フロントマターを安全に書き換えられない文書（コメントや引用符のあるキーなど。手で修正します）です
  - 記録の後に変わった依存先があれば、`--ack` で確認を求めます。`generated` に記録するときも同じです（下の「`verified` を書く前の確認」）
  - `--meaning-changed` を付けたのに、内容が `content_sha256` と同じ文書も断ります。ただし、最後の見直しの後に変わった依存先（`stale` の `older-than-dependency`）か、見直しの依頼がある文書は断りません。`review` と同じです（[ADR-098](../../.adaptrace/decisions/adr-098-meaning-without-body.md)）
  - `--keep-requests` を付けると、見直しの依頼を残します。記録するキーは上の決まりで選ぶので、タイトル、依存関係のキー、`sources` を手で変えた文書では、依頼を残したまま `generated` に記録します。`stamp` が依頼を残すのと同じです。依頼がなければ、`nothing-to-keep` で断ります。`--meaning-changed` と同時に指定するのは、使い方の誤りです
- `adaptrace migrate <文書>... --stamp --by <actor>` は、記録のない内容の変更を、見直しとせずに `generated` に記録します（[ADR-149](../../.adaptrace/decisions/adr-149-format3-migration-rules.md)）。`stamp` と同じ決まりに従います。使えるのは、`format: 2` のバンドルと、`format: 3` に残る `v1` の文書です。前の形式で書き、続くバンドル全体の `migrate` が `format: 3` の形に移します。内容が最新の記録から変わっていない文書は、`no-change-since-record` で断ります。`--reviewed` と同時に指定するのは、使い方の誤りです
- `adaptrace.yml` の `format` がこのバージョンより新しいときと、`adaptrace.yml` を読めないときは、断ります（終了コード1）
- 指定したディレクトリを、バンドルのルートとして扱います。バンドルのルートの印は、`adaptrace.yml` と、`okf_version` を書いた `index.md` です（[ADR-083](../../.adaptrace/decisions/adr-083-bundle-root.md)）。`log.md` は、OKFではどの階層にも置け、プロジェクトのファイルの場合もあるので、印として使いません
- 上の階層に印があるとき、指定したディレクトリはバンドルの中のディレクトリなので、使い方の誤り（終了コード2）にします。下の階層に印があるときも、別のバンドルを含むディレクトリなので、使い方の誤りにします。指定したディレクトリに印があっても同じです。`--write` の有無にかかわらず、位置引数でも `--bundle` でも同じです。そのディレクトリに `adaptrace.yml` を作らないためです
- 上の階層は、gitのリポジトリの中ではリポジトリのルートまで、gitの外ではファイルシステムのルートまで確認します。パスはシンボリックリンクを解決してから比べます。どちらの印もない古いバンドルの中のディレクトリを指定した場合は、検出できません
- 既定では差分を示すだけです。`--write` を付けると、文書と `adaptrace.yml` を書き込みます。`--by` は `modified` の `by` で、既定は `adaptrace/<バージョン>` です。文書を指定するときは必須です
- `--format json` は、`from` と `to`（移行の前と後の `format`。`adaptrace.yml` がなければ `from` は `null`）、`documents`（文書ごとの `path`、行った処理の `steps`、`written`）、`config`、`notes`（処理しなかった文書と理由）、`remaining` を返します。`remaining` は規則に合わない文書の一覧で、`path`、`reason`、`remedy` を持ちます。`remedy` は対処の種類です（ADR-084）。`kind` は `migrate`、`reviewed`、`hand`、`update` のどれかで、`hand` では手で修正する内容を `fix` に書きます。`migrate` の `whole` が `true` のときは、バンドル全体の `migrate` を実行します。処理が残した文書では、`note` の理由に合う対処を書きます。処理が残した文書には、その理由を `note` に書きます。`config` の `written` が `false` のときは、移行がまだ済んでいないので、`remedy` は移行の後に使います
  - `next` は、続けて移行するコマンドです。移行は `format` を1つずつ進めます。続きがなければ `null` です
  - `format: 3` への移行では、断る理由を `refused` に全件示します（下の「断るときの出力」）。項目には、`keys`（修正するキーと今の値）と `choices`（対処の `fix` と、続けて実行する `command`）を加えます。`confirm` は、移行の後に人が確認する項目です。`kind`、`path`、`message` を持ちます。`kind` は `decision-unknown`、`state-left`、`not-finalized`、`retired-dependency` のどれかで、`retired-dependency` は廃止した依存先を `about` に持ちます

#### `format: 3` への移行

`format: 2` のバンドルを、1回の実行で `format: 3` に移します（[ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md)、[ADR-149](../../.adaptrace/decisions/adr-149-format3-migration-rules.md)）。文書を先に書き、`adaptrace.yml` を最後に書きます。移行では、文書が有効か廃止か、どの文書に置き換えられたか、見直しの対象を変えません。

1. `state` を分けます。値は変えません
   - `Task`、`Issue`、`Risk`、`Milestone`：`work_state`
   - `Decision`、`Approval`：`decision_state`
   - `Change Request`：完了の値（下の「完了の値」）なら `work_state`、それ以外なら `decision_state`
   - ほかの型：残します。人が確認する項目として示します
2. 確定済みとみなす文書に `finalized` を書きます。`by` と `at` は `generated` の値です。合意した人や日付は推測しません
   - 対象は書き換えない型の文書です。`Decision` と `Approval` は、`state` が承認か却下を示すときだけです。ほかの型は、`status: draft` でないときです
   - `generated` に `by` と `at` がそろわない文書には書きません
   - `supersedes` があれば、`finalized` にも書きます。却下した決定には書きません
3. 置き換えられた文書に、`superseded_by` を書きます
4. `content_sha256` を `v2` で書き直します
5. `dependency_versions` を、新しい形に書き直します。見直し済みの依存先は、今の見え方にします。見直しが済んでいない依存先は、対象のまま残します。廃止した依存先は今の見え方にし、人が確認する項目として示します

- 断る理由が1つでもあれば、何も書かずに、`refused` に全件を示します（終了コード1）
  - `format: 3` で加わるキーを、すでに持つ文書がある
  - 記録が規則に合わない文書、`validate` のエラーがある文書、記録のない変更がある文書がある
  - `supersedes` の意味が、移行で変わる。更新を続ける型の文書が関わる、置き換えた側か置き換えられた側が確定済みにならない、置き換えられた側が廃止になっていない、同じ文書を複数の文書が置き換えている、などです。直し方を `choices` に示します
  - フロントマターを安全に書き換えられない文書がある
  - 計画した結果を読み直すと、廃止、置き換え、見直しの対象のどれかが移行の前と違う（`migration-changes-meaning`）
- 人が確認する項目（`confirm`）だけなら、移行して終了コード0で終わります
  - `decision-unknown`：完了した変更要求で、判断の状況が分からない
  - `state-left`：型から移し先が決まらず、`state` を残した
  - `not-finalized`：決定か承認の `state` の意味が分からない。または、`generated` がそろわない。文書は下書きになります
  - `retired-dependency`：廃止した文書に依存している。廃止の後に見直したかは分からない
- gitの外では `--no-git` が必要です。書き込みに失敗したら、書いた文書と、元に戻す手順を示します
- 移行が済んだバンドルに、`v1` の文書を含むブランチをマージしたときは、もう一度バンドル全体の `migrate` を実行します。`v1` の文書だけを、同じ条件で移します

#### 日時の書き方

`adaptrace.yml` のないバンドルの `migrate` は、gitの日時で最終更新を補っていた文書に、日時を書きます（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）。

- `missing-generated` の文書に、その文書を最後に変えたコミットのauthor dateで、`generated: { by: process:git, at }` を書きます。マージのコミットが自分で追加・変更した文書（衝突の解消など）は、そのマージのコミットの日時になります。マージで片方の版をそのまま採った文書は、その版を書いたコミットの日時になります
- `modified` のない文書には、`generated` と同じ `by` と `at` を書きます。`generated` を書く文書で、今の `modified` がそれより古いときも、書き直します。それより新しい `verified` か `review_requested` の項目があれば、最も新しい項目の `by` と `at` を書きます。見直しと、Adaptraceによる書き換えも、何かを変えたことに当たるためです（[ADR-068](../../.adaptrace/decisions/adr-068-dates-and-wording-review.md)）
- `created` のない文書には、その文書を追加したコミットのauthor dateで、`created: { by: process:git, at }` を書きます。名前を変えた文書は、名前を変えたコミットの日時になります。そのコミットが `generated.at` より後なら、`generated` と同じ値にします。コミットのない文書も、`generated` と同じ値にします。マージのコミットの中でだけ追加した文書は、そのマージのコミットの日時になります。削除した後に同じパスで作り直した文書は、最後に追加したコミットの日時になります
- `created` と `modified` は、`generated` の直前に置きます。`null` と書いたキーや、形の正しくない値は書き換えません。形の正しくない値は、`validate` が示します
- `generated` がなく古い `timestamp` だけがある文書は、`by` を写せないので、書き換えません。規則に合わない文書として示します。見直してから `migrate <文書> --reviewed --by <actor>` で記録します
- `generated` に `by` だけがあり `at` がない文書は、`by` を残して日時を書きます。`generated` の日時が読めない文書（`at` の形式が違うなど）と、`by` が空の文書は、書き換えません。見直してから `migrate <文書> --reviewed --by <actor>` で記録します
- `verified` だけがある文書も、最後のコミットの日時を書きます。gitから日時を取れない文書だけは、最も古い `verified.at` を書きます。`verified` もない文書があれば、移行を断ります。どちらも、これまで最終更新にしていた日時です
- `generated` のほかの項目は残します

#### ハッシュの追加

`migrate` は、`content_sha256` がない文書に、今の内容のハッシュを `content_sha256` として追加します（ADR-086）。記録の項目は書き換えません。`modified` も書きます。根拠は次の3つです。

- 項目の `sha256`：v2.xが記録と依頼の項目に書いた `sha256` のうち、最も新しい項目が今の内容と一致する文書に追加します。最も新しい項目とは、最新の記録と、それより新しい見直しの依頼のうちリストで最も後の項目です。同じ日時なら両方と比べます。日時を読めない依頼がある文書には追加しません。バンドル全体の `migrate` のたびに行います。移行が済んだバンドルでも行い、gitは読みません
- gitの履歴：gitの中で初めて移行するときだけです（下の項目）
- 人の確認：移行が済んだバンドルで、文書を指定したとき（`--by`）です（下の項目）

- 初回の移行では、記録の後に内容が変わっていないかを、gitの履歴で確認します。`validate` はgitを使いませんが、項目に `sha256` のない記録を確認できるのはgitだけなので、`migrate` だけが使います。その文書を変えたコミットを、新しい順にさかのぼります（最大50件）。初回の移行は、バンドルにコミットしていない変更があれば断るためです。`generated.at`、`timestamp`、最新の `verified.at` のどれかを新しい日時にした変更に行き当たったら、そこで止めます。それまでに、記録を変えずに内容を変えた変更があれば書きません。記録のない変更を隠すためです。内容の比べ方は、`generated` を進めるかの判定（上の「内容の変更」）と同じです。見直しの依頼を追加した変更は、記録として数えません。`supersede` の付け替えも、内容の変更として数えます。v2.xまでは、付け替えと同じ形の変更を推測で除いていました
- 次の文書には書かず、規則に合わない文書として示します
  - 最新の記録が古い `timestamp` の文書。見直してから `migrate <文書> --reviewed --by <actor>` で記録します
  - gitで確認できない文書。読んだコミット（最大50件）の中に記録が見つからない文書です。内容が記録のとおりと確認できれば、文書を指定してハッシュを追加します（下の項目）。それ以外は、見直してから `migrate <文書> --reviewed --by <actor>` で記録します
  - 見直しの依頼がある文書。だれも見直していない `supersede` の書き換えを、記録済みとして扱ってしまうためです。文書の全体を見直して、`migrate <文書> --reviewed --by <actor>` で記録します
  - 最も新しい項目の `sha256` が今の内容と違う文書。記録の後に変更があったと分かっているためです。見直してから `migrate <文書> --reviewed --by <actor>` で記録します。文書を指定したとき（`--by`）も同じです
- `content_sha256` は独立した1行として追加するので、記録の項目のコメントや書き方はそのまま残ります。安全に追加できない文書（引用符のある `content_sha256` のキーがあるなど）には書きません。手で修正してください
- `--at` が文書の `modified` より前なら、`modified` は変えません
- 文書を指定すると（`migrate <文書>... --by <actor>`）、その文書だけを対象にし、内容が記録のとおりであるという `--by` の確認を根拠に `content_sha256` を追加します。gitでは確認しません（ADR-085）。`--by` は、確認した人か、記録と内容を書いた直後のエージェントです。エージェントは、自分が書いていない文書を確認したことにしません。そのため、`--by` が必要です。記録の日時は変えず、`content_sha256` だけを追加します。元のファイルの日時を残して手で `generated` を書いた文書（skill `adaptrace-adopt` で取り込む文書）のためです。`content_sha256` がないことのほかに問題がある文書（見直しの依頼があるなど）には書かず、その対処を示します。v3.0.0の開発中は、gitの履歴で移した文書や変えた文書を除いていました（[ADR-079](../../.adaptrace/decisions/adr-079-backfill-named-documents.md)）。ADR-085で、この確認をやめました

### 共通の検査

書き込むコマンドは、最初に共通の検査を行います（[ADR-082](../../.adaptrace/decisions/adr-082-entry-check.md)）。バンドルがこのバージョンの読めるデータ形式であることと、書き込む文書が規則に合うことを確認します。満たさなければ、何も書き込まずに断ります（終了コード1）。

- 対象は、`stamp`、`set`、`link`、`review`、`decide`、`finalize`、`revoke`、`new`、`extract --write`、`meeting --write`、`sync --write` と、MCPの `propose_*` のツールです。`adaptrace.yml` がないバンドルと、古い形式か新しい形式のバンドルは、書き込まないコマンドも断ります（上の「バンドル」）。`--write` のない `new` は、`adaptrace.yml` を読めないバンドルを断らず、記録だけを調べます。`init` と `migrate` は対象外です。`migrate` は、規則に合わない文書をそろえるコマンドだからです
- 最初に、バンドルのルートの `adaptrace.yml` を読みます（上の「バンドルの移行」）。次のときは断ります
  - `adaptrace.yml` がない。古いバージョンの規則に従う文書があるかもしれないためです。`adaptrace migrate` を案内します
  - `adaptrace.yml` を読めない。手で修正するよう案内します
  - `format` がこのバージョンより新しい。Adaptraceの更新を案内します
  - `format` がこのバージョンより古い。`adaptrace migrate` を案内します
- `content_sha256` が前の方式（`v1`）の文書を書き込むときは、`older-hash-method` で断り、バンドル全体の `migrate` を案内します。変更があるかを、このバージョンの方式では判定できないためです
- 書き込むコマンドは、文書の段階でその操作ができるかを、共通の判定で確認します（[ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)）。できなければ `phase-not-allowed` などで断ります（下の「断るときの出力」）。できる操作は `adaptrace show` で確認できます
- 書き込むときは、その文書の写し（`status`、`superseded_by`、`amended_by`）も、正本に合わせてそろえます（[ADR-145](../../.adaptrace/decisions/adr-145-copy-out-of-place.md)）
- 次に、書き込む文書の記録と見直しの依頼が、規則に合うかを調べます。規則は、`migrate` が移行の後も示す理由のうち、記録と依頼についてのものです（上の「バンドルの移行」）。`content_sha256`、`by` と `at`、旧形式の `timestamp`、`review_requested` の形です。読めないフロントマターも断ります
  - 記録のない文書は、規則に合います。`stamp` で記録します
  - 記録か見直しの依頼があり、`content_sha256` がない文書は、規則に合いません
  - 記録の後に内容が変わった文書と、見直しの依頼がある文書も、`content_sha256` があれば規則に合います。状態の扱いは、それぞれのコマンドが決めます
- 調べる文書は、コマンドが書き込む文書です
  - `validate` のエラー（循環依存など）は、この検査では調べません。エラーの扱いは、v2.xと同じく各コマンドが決めます。`stamp`、`generated` を書く `set`（`title` か `sources` の変更）、`review` は、エラーのある文書を断ります。`stamp`、`generated` を書く `set`、`review` では、依存先の文書がないだけのエラー（`dependency-target`）は除きます。ほかのコマンドは、変更でエラーが増えるときに断ります。`link` で循環依存を外すなど、エラーを解消する変更ができるようにするためです
  - `new`、`extract --write`、`meeting --write`、MCPの `propose_document` では、書き込む予定の内容を調べます。`--set` で渡した記録も含みます。`extract --write` と `meeting --write` では、LLMが作った下書きの記録が規則に合わないとき、ほかの書き込みの失敗と同じく終了コード1にします。利用者の入力の誤りではないためです
  - `sync --write` は、バンドルの `adaptrace.yml` を調べた後、規則に合わないタスクだけを同期から外し、理由を示します。ほかのタスクは同期します
  - `sync` は、同期した後のバンドルに新しい `validate` のエラー（Backlog.mdの依存関係による循環依存など）が出るなら、プレビューでエラーとして示し、終了コードを1にします。`--write` では `change-has-errors` で断り、何も書きません。ほかのコマンドと同じく、同期の全体を断ります。循環依存のようなエラーで、どのタスクを外すかは人が決めることだからです
  - `assess` は、この検査では断りません。新しい形式のバンドルだけは、読み取りのコマンドと同じく断ります。規則に合わない文書と、記録のない変更がある文書（`stale-generated`）には更新案を作らず、各依存元の `withheld` に理由を示します
- 断るときは、文書ごとに `<パス>: <理由>: <案内>` を示します。案内は、理由ごとに決めた対処の種類から作ります（[ADR-084](../../.adaptrace/decisions/adr-084-remedies.md)）。`validate`、`migrate`、`sync`、`assess` も、同じ案内を示します。MCPのツールは、`migrate` の案内をCLIのコマンドのまま示します
  - `content_sha256` がなく、記録が規則に合い、見直しの依頼がなく、項目の `sha256` が今の内容と違うと示さず、バンドル全体の `migrate` でも `content_sha256` が追加されない：次の文を示します

```text
if you checked that its content is as its record records, add the hash with adaptrace migrate <document> --by <you>; otherwise review it, then run adaptrace migrate <document> --reviewed --by <you> (--meaning-changed when the meaning changed)
```

  - そのほかの記録と依頼の問題：見直してから `migrate <文書> --reviewed --by <actor>` で記録するよう示します。見直しの依頼があり `content_sha256` がない文書、項目の `sha256` が今の内容と違うか読めない文書、旧形式の `timestamp`、`by` か `at` のない記録、読めない依頼、リストでない `review_requested`、正しくない `content_sha256` です。`migrate --reviewed` が記録を作り直します
  - 移行前のバンドルでは、どの問題にもバンドル全体の `migrate` を示します（ADR-085）。gitの日時とハッシュを、人の記録より先に取るためです。後のバージョンが書いた方式のハッシュだけは、Adaptraceの更新を示します
  - `validate` のエラー、読めないフロントマター、作る文書に渡した記録：手で修正するよう示します
  - `content_sha256` がなく、最も新しい項目の `sha256` が今の内容と一致する文書：バンドル全体の `migrate` を示します。`migrate` が、その `sha256` から `content_sha256` を追加します
  - 後のバージョンが書いた方式の `content_sha256`：Adaptraceの更新を示します。`content_sha256` がなく、最も新しい項目の `sha256` が後のバージョンの方式の文書も同じです

- v2.xまでは、ハッシュのない記録や依頼、古い `timestamp` について、各コマンドが個別に判定し、案内していました。v3.0.0で、この検査に置き換えました

### 書き込む直前の確認

既存のファイルを書き換えるコマンドは、書き込む直前に、計画したすべてのファイルを読み直します（[ADR-105](../../.adaptrace/decisions/adr-105-write-conflict-check.md)）。計画を作るときに読んだ内容と違うファイルが1つでもあれば、何も書かずに断ります。

- 対象は、`stamp`、`set`、`link`、`review`、`decide`、`finalize`、`revoke`、`migrate`、`sync --write` です。`sync --write` では、Backlog.mdの側のファイルも確認します
- 新しく作る予定のファイルは、まだないことを確認します
- 比べるのは内容です。日時では比べません。内容が読んだときと同じに戻っていれば、変わっていないとみなします
- 断るときは、変わったファイルを挙げ、もう一度実行するよう示します。終了コードは1です。何も書いていないので、`--format json` では、いつもの出力に加えて、`refused` にも断った理由（`changed-after-read`、下の「断るときの出力」）を示します
- ロックは使いません。確認してから書き終えるまでの短い間の変更は防げません
- この確認は、1回の実行の中だけです。プレビューと書き込みを別に実行するときは、`review`、`stamp`、`decide`、`finalize`、`revoke` の `--expect-sha256` を使います（[ADR-130](../../.adaptrace/decisions/adr-130-record-quick-fix.md)）。`--format json` のプレビューは、記録の計画に使った内容のSHA-256を、出力の一番上の `readSha256` で返します。対象は、記録する文書、その依存関係のキーが指す文書、`decide` と `finalize` の `--basis` の文書、`finalize` では `resource` のファイル、`revoke` では同じ文書を置き換えたか改めた文書、ほかに書き込む文書です。依存先の版は `dependency_versions` に書かれるので、依存先も含めます。ほかに書き込む文書は、`stamp` の初回の記録で版を書く依存元です。書き込むときに、その値を `--expect-sha256` に渡します。どれかの内容が変わっていれば、何も書かずに `changed-after-read` で断ります。依存先がその間に記録し直された場合も断ります。`--body-file` の本文と、`--files` で記録するファイルは対象にしないので、`--expect-sha256` はこの2つと同時に指定できません。使い方の誤り（終了コード2）です
- 新しい文書だけを作るコマンド（`new`、`extract --write`、`meeting --write`、`init`）は、すでにあるファイルを上書きしないので、この確認を行いません

### 既存のファイルの置き換え

既存のファイルを書き換えるコマンドは、同じディレクトリの一時ファイルに内容を書いてから、元のファイルと置き換えます。書き込みに失敗しても、途中で強制終了しても、ファイルには元の内容か新しい内容のどちらかが残ります。空や途中までの内容にはなりません。

- 対象は、上の「書き込む直前の確認」のコマンドと、`health --write`、`log`、`index`、`config` です
- 複数のファイルを書くコマンドは、書き込みに失敗したファイルで止まります。先に書いたファイルは新しい内容のままです。`index` だけは、先に書いたファイルを元に戻します
- 一時ファイルの名前は `.<元の名前>.<乱数>.tmp` です。長すぎる名前は短くします。失敗したときは削除します。強制終了で残った一時ファイルは、文書として読まれないので、削除してかまいません
- 権限は、元のファイルと同じにします。読み取り専用のファイルは書き換えません。シンボリックリンクは残し、リンク先のファイルを置き換えます
- ディレクトリに書き込む権限がなければ、失敗します
- ハードリンクは切れます。別の名前のファイルには、元の内容が残ります
- 別のユーザーが所有するファイルを書き換えると、所有者は実行したユーザーに変わります。グループは、実行したユーザーが属していれば保ちます。属していなければグループも変わり、グループとその他のユーザーの権限は、元のファイルで両方に許していたものだけになります。rootで実行したときは、どちらも保ちます
- ファイルに個別に設定したACLと拡張属性は引き継ぎません。ACLの付いたファイルでは、ACLで制限していたグループが、読み書きできるようになることがあります。書き換えた後に、ACLを設定し直してください
- Windowsでは、ほかのプログラムがファイルを開いていると、失敗することがあります。閉じてから、もう一度実行してください

### 断るときの出力

コマンドが断るときは、標準エラー出力に `adaptrace: <理由>` を示し、終了コード1で終わります。使い方の誤りは2です（[ADR-095](../../.adaptrace/decisions/adr-095-refusal-exit-code.md)）。`--format json` を付けたときは、標準出力にも次のJSONを出します（[ADR-107](../../.adaptrace/decisions/adr-107-refusal-json.md)）。

```json
{
  "refused": [
    {
      "path": "tasks/a.md",
      "code": "record-without-hash",
      "action": "migrate-document",
      "message": "tasks/a.md: it has no content_sha256 ...",
      "command": null
    }
  ]
}
```

- `path` は断った文書です。文書によらない理由では `null` です
- `code` は理由のコード、`action` は対処の種類です。`message` は標準エラー出力と同じ文です
- `command` は、次に実行するコマンドが決まるときだけ示します。`<you>` などは人が決める値です。決まらなければ `null` です。たとえば `record-without-hash` は、内容が記録のとおりだと人が確かめたか、見直したかで、次のコマンドが変わります（上の「共通の検査」）。そのため `null` です
- `command` は、そのまま実行できる形で示します。断ったバンドルを `--bundle` で示します。gitの外のバンドルで `migrate` を勧めるときは、`--no-git` を付けます
- 計画を示してから断るコマンドは、いつもの出力に `refused` を加えます。対象は `stamp`、`set`、`link`、`review`、`decide`、`finalize`、`revoke`、`migrate`、`health --keep`、`new`、`meeting`、`extract`、`sync --write` です。`refused` があるときは、何も書いていません
- 書き込みの途中でファイルを書けなかったときは、断ったのではないので、`writeError` だけを示します。`refused` は出しません
- 共通の検査は、複数の文書を一度に断ることがあります。そのときは、文書ごとに1つずつ並べます
- 1つの `code` には、1つの `action` が決まっています。すべての `code` と `action` の組は、`src/checks/refusal.ts` の `REFUSAL_CODES` にあります。下の表は主なものです
- `code` と `action` は、出力の形の一部です。変えるときはCHANGELOGに書きます。`message` の文言は変わることがあります
- MCPのツールが断るときは、メッセージに続けて、同じ形のJSONを2つ目の内容として返します。メッセージと `command` は、ツールの名前（`propose_migrate` など）で書きます
  - 断るのではなく、エラーで止まるときは、JSONを付けません。メッセージだけのエラーを、MCPのSDKが返します。入力が入力スキーマに合わないときと、サーバーに設定したバンドルを読めないときがこれに当たります。バンドルを読めないのは、ディレクトリがない、読む権限がない、などの場合です

| `action` | 対処 | 主な `code` |
| --- | --- | --- |
| `fix-command` | コマンドを直して実行し直す | `usage`（使い方の誤り）、`at-before-record`（`--at` が既存の記録より前）、`draft-not-reviewed`、`meaning-unchanged`、`errors-with-change`、`change-has-errors`（頼んだ変更が `validate` のエラーになる）、`not-in-bundle`、`no-such-dependency`、`path-taken`（指定したパスにファイルがある）、`phase-not-allowed`（文書の段階か型では、その操作ができない。別のコマンドか文書を使う）、`decision-not-final`（承認でも却下でもない値で、確定しようとした）、`resource-in-bundle`（`resource` にバンドルの文書を指定した。または、指している文書を確定しようとした）、`dependency-cycle`（依存関係が循環する）、`deprecated-target`（`link` で加える依存先が廃止されている）、`invalid-record-given`（新しい文書に渡した記録が規則に合わない）、`nothing-to-keep` |
| `retry` | もう一度実行する | `changed-after-read`（上の「書き込む直前の確認」） |
| `ack-dependency` | 依存先の変更を見直してから、`--ack` で示す | `older-than-dependency` |
| `record-change-first` | 記録のない変更を `review` か `stamp` で記録するか、元に戻す | `unrecorded-change` |
| `stamp-first` | `stamp` で内容を記録してから実行し直す | `no-content-record` |
| `migrate-document` | `migrate <文書>` で記録する（上の「共通の検査」） | `record-without-hash`、`record-to-review` |
| `migrate-bundle` | バンドル全体を `migrate` で移行する | `no-config`、`older-format`、`older-hash-method`、`bundle-not-migrated` |
| `update-adaptrace` | Adaptraceを更新する | `newer-format`、`record-from-later-version` |
| `fix-by-hand` | 人がファイルを直す | `unsafe-edit`（コメントや引用符のあるキー、読み直すとリンクが計画と違う `index.md`）、`unreadable-frontmatter`、`future-date`、`validate-errors`、`record-to-fix`、`phase-fix-by-hand`（ファイルか記録が、文書の段階に合わない）、`migration-changes-meaning`（移行すると、文書の廃止、置き換え先、見直しの対象のどれかが変わる）、`invalid-config`、`no-parent-index`（`index` が新しい `index.md` をリンクする親の `index.md` がない）、`draft-has-errors`、`draft-exists`、`draft-record-invalid`（LLMが作った下書き）、`record-has-errors`（`stamp` と `migrate` の記録が `validate` のエラーになる） |
| `ask-person` | メッセージに示した対処から、人が選ぶ。`command` は `null` | `phase-ask-person`（文書の段階では、その操作ができない。代わりの方法が2つ以上ある）、`not-reviewed`（見直していない文書を、確定しようとした。見直しで意味が変わったかは人が判断する）、`replacement-to-fix`（置き換えの記録を、`format: 3` に同じ意味で移せない。対処は `choices` に示す）、`review-without-record`（内容をそのまま `stamp` で記録するか、意味が変わったなら `--meaning-changed` を付ける）、`no-timezone`（利用者にタイムゾーンを確認し、`--timezone` で渡す）、`body-exists`（`.body` を利用者に示し、渡すか削除するかを尋ねる） |
| `nothing-to-do` | 変える必要がない。指定を確認する | `nothing-to-change`、`nothing-to-record`、`no-change-since-record`、`dependency-exists`、`no-duplicate-dependency`、`already-kept`、`phase-nothing-to-do`（文書が、すでにその段階にある） |

### 記録の更新（`adaptrace stamp`）

人が文書の内容を変えたときに、見直しでない変更として `generated` を書きます（[ADR-064](../../.adaptrace/decisions/adr-064-content-hash.md)、[ADR-089](../../.adaptrace/decisions/adr-089-record-commands.md)）。見直しの記録は、言い回しだけの修正も含めて `review` で書きます（下の「見直しの記録」）。

```bash
adaptrace stamp decisions/adr-0002-ses.md --by human:sato  # 内容を変えた：generated
adaptrace stamp decisions/adr-0002-ses.md --body-file .adaptrace/decisions/adr-0002-ses.md.body --by human:sato  # 新しい本文と記録を1回で書く
```

- 文書を指定すると、`generated` を書きます。`generated` にあるほかの項目は残します。書き直すとフロントマターのコメントが消えるときは断ります。`content_sha256` を今の内容のハッシュにします。`modified` も書きます。古い `timestamp` は、`generated` を書くときに削除します。v2.xが `generated` に書いた `sha256` は、書き直すときに削除します
- `--by` は必須です。内容を変えた人です。空の値は使い方の誤りです。日時は `--at` で指定できます。指定がなければ今の日時を、`adaptrace.yml` の `timezone` で書きます。`timezone` がなければUTCで書きます。`--at` は、UTCオフセットの付いたISO 8601で書きます。今より10分を超えて先の日時は、使い方の誤りです。文書の最新の記録か `modified` より前の日時は断ります。その記録は最新にならず、`modified` も戻るためです
- 新しい本文は、`--body-file <ファイル>` で渡せます（[ADR-111](../../.adaptrace/decisions/adr-111-body-file-for-records.md)）。本文を手で書き換えずに、本文と記録を1回で書きます。差分は、本文の変更も示します。記録の方法は、その本文に書き換えた文書と同じに決めます。指定できる文書は1つです
  - 今の本文は、`adaptrace body <文書> --write` で `<文書>.md.body` に書き出せます（下の「本文の書き出し」）。必要な箇所だけを変更して渡します
  - 例外として、`content_sha256` のない文書では、本文が今と違えば、依存元に初めての版を渡しません（ADR-103）。依存元はその本文を見ていないためです。本文が同じかは、内容のハッシュと同じく比べます。改行の形、本文の前後の空行、BOMの違いは数えません
  - ファイルの扱いは `new` と同じです。`-` なら標準入力から読みます。BOMは削除し、改行はLFにそろえます。フロントマターの直後に空行を置き、末尾の改行は1つにします。文書のBOMと改行の形は、ほかの書き込みと同じく保ちます。`---` で始まるときは、使い方の誤りです。フロントマターは、今の文書のものを使います
  - 文書の隣の `<文書のパス>.body`（`tasks/x.md.body` など）なら、書いた後に削除します。読んだ後にそのファイルが変わっていたら、何も書かずに断ります（ADR-105）
- 内容が `content_sha256` と同じで、最新の記録が `generated` で、見直しの依頼が残っていない文書への `generated` の書き込みは断ります。最新の記録が `verified` なら書けます。見直しとして記録した変更を、`generated` で記録し直せます。依頼が残っていれば書けます。依頼の元になった書き換えを、内容の変更として記録できます。内容は変わっていないので、依存元が古くなったと示されるだけだからです。見直しの記録には、`review` を使います（[ADR-077](../../.adaptrace/decisions/adr-077-review-command.md)）。依存先の変更で意味が変わったと判断したときは、本文がそのままでも `review --meaning-changed` で記録します（[ADR-098](../../.adaptrace/decisions/adr-098-meaning-without-body.md)）。断るメッセージでも、そう案内します
- 見直しの依頼（`review_requested`）は変えません。依頼を済ませるときは、`review` を使います（下の「見直しの記録」）
- 段階による可否は、共通の判定に従います（[ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)）
  - 廃止した文書は断ります
  - 確定した文書では、本文の変更を記録できません。フロントマターだけの変更は、人の確認を根拠に記録できます。確認することを `confirm` に示します
- 依存先の見直しは記録しないので、「`verified` を書く前の確認」は行いません。v2.xの `--verified` と `--ack` は削除しました（ADR-089）
- 最初に共通の検査を行います（上の「共通の検査」）。`validate` のエラーがある文書には書きません。ただし、依存先の文書が存在しない誤り（`dependency-target`）は除きます。URLやバンドルの外を指す依存先は除きません。手の変更を先に記録し、その後に `link --remove` で外せるようにするためです
- 既定では差分を示すだけです。`--write` を付けると書き込みます。変更によってバンドルに `validate` のエラーが出るなら、書き込みません
- `--format json`：`changes`、`skipped`、`newIssues`、`errors`、`writeError` を返します。`changes` は文書ごとの `path`、`record`、`written`、`diff` です。`record` は書いた記録で、`generated` です。初めての版を依存先から受け取る依存元（ADR-103）は、`dependency_versions` です。`skipped` は文書ごとの `path` と `reason` です
- 終了コードは、エラーが出るとき、書き込めなかったとき、バンドルや文書の状態で断るときに1、使い方の誤りなら2、それ以外は0です（[ADR-095](../../.adaptrace/decisions/adr-095-refusal-exit-code.md)）

### `verified` を書く前の確認

見直しの記録は、依存先の今の見え方を `dependency_versions` に書きます（上の「依存先の見直しの記録」）。その依存先の `stale` の `older-than-dependency` は消えます。残す依頼の依存先は除きます（ADR-094）。そのため、見直しを記録するコマンドは、最後の見直しの後に変わった依存先があれば断ります（[ADR-072](../../.adaptrace/decisions/adr-072-link-and-settle.md)、[ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md)）。

- 対象は、`link --reviewed`、`review`（`--meaning-changed` と `--keep-requests` のときも含む）、`migrate --reviewed`（`--meaning-changed` のときも含む）です。編集の記録（`stamp`、`set`、MCPの `propose_update`）は、依存先の見直しを記録しないので、確認しません。`assess` は、`none` と `minor` の判定で `verified` を書く更新案を作らず、その理由を示します
- その操作が扱う依存先は除きます。`link` では、`stale` がたどるキー（`depends_on`、`derived_from`、`satisfies`）に新しく加えた依存先と、外した依存先です。それまで別のキーでたどっていた依存先を加えても、除きません。外した後も、たどるキーに残る依存先も除きません。`assess` では、判定した依存先です。また、どのコマンドでも、見直しの依頼の項目に `because` として書かれた文書は除きます。削除する依頼も、残す依頼も含みます。残す依頼は `stale` に示され続け、削除する依頼はその操作で見直したためです。残す依頼の `because` の文書は、見直したと記録しません（上の「依存先の見直しの記録」）
- 利用者がほかの依存先の変更も確認したときは、`--ack <依存先>` で明示します。MCPでは `ack` です。複数あれば、それぞれ指定します。依存先は、バンドルのルートからのパスです。文書でない値は、使い方の誤りです。確認を行わない操作に指定するのも、使い方の誤りです
- 記録のない文書は確認しません。`--ack` も要りません（[ADR-097](../../.adaptrace/decisions/adr-097-first-record-ack.md)）。`stale` が依存先と比べていない文書なので、記録によって隠れる変更がないためです。初めての `stamp` と同じく、依存先の今の見え方に照らして書いたとみなします。ただし、記録のない文書に `verified` だけを書く見直しは、`review` と同じく断ります。対象は `link --reviewed` と、`assess` の `verified` の案です。`validate` が警告する、`verified` だけの文書ができるためです。内容をそのまま記録するなら、先に `stamp` で記録します。意味が変わったなら、`--meaning-changed` を付けて `generated` で記録します。初めての版が依存元に書かれるのは、`stamp` のときだけです（ADR-103）
- 断るときは、確認していない依存先を示します

### フロントマターの変更（`adaptrace set <文書>`）

既存の文書で、フロントマターのキーを変えます。依存関係のキーと記録のキーは除きます（[ADR-078](../../.adaptrace/decisions/adr-078-frontmatter-by-tools.md)）。人が手で変えるのは本文だけにし、フロントマターはこのコマンドなどで変えます。変更の記録は、このコマンドが書きます。

```bash
adaptrace set tasks/sender.md --set work_state=done --set owner=kato --by human:sato  # 内容以外：modified だけ
adaptrace set tasks/sender.md --set "title=送信機能の構築" --by human:sato       # 内容（title）：generated
adaptrace set tasks/sender.md --unset due --by human:sato                        # キーの削除
```

- `--set key=value` でキーに値を書き、`--unset key` でキーを削除します。どちらも繰り返し指定できます。値の読み方は `new` の `--set` と同じです。同じキーを2回以上指定するとリストになり、`tags` と `participants` は1つでもリストです。`sources=<値>` は、値を題とする出典のリストになり、今の `sources` を置き換えます。同じ題の出典が今あれば、その項目（`resource`、`sha256`、`url` など）をそのまま残します。題のない出典は名前で指定できないので、元の位置に残します。`resource` や `url` を持つ出典を新しく加えることはできません。手で加えた場合は、`stamp` で記録します。`key=null` は、値がないことを記録します。ほかの値と一緒には使えません
- 依存関係のキー（`depends_on`、`derived_from`、`satisfies`、`blocks`、`supersedes`、`changes`、`amends`）は、使い方の誤りです。`link` で変えます。記録のキー（`created`、`generated`、`verified`、`modified`、`timestamp`、`review_requested`、`resource_sha256`、`content_sha256`、`dependency_versions`、`health_kept`、`finalized`、`decisions`）と、写しのキー（`superseded_by`、`amended_by`）も、使い方の誤りです
- `type` は変えられません（[ADR-147](../../.adaptrace/decisions/adr-147-type-is-not-set.md)）。型を間違えたときは、正しい型の文書を作り、元の文書を中止します。`state` も書けません。`work_state` か `decision_state` を使います。移行の後に残った `state` は、`--unset state` で削除できます。`title` には、値を1つだけ渡します
- 段階による可否は、共通の判定に従います（[ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)）
  - 確定した文書では、`title`、`resource`、`decision_state` を変えられません。`sources` は追加だけができます。`generated` は変えません
  - 廃止した文書では、`title`、`resource`、`sources` を変えられません
  - 変更要求の `decision_state` は、`set` では変えられません。作るときに書いた値が残ります。判断は `decide` で記録します（下の「変更要求の判断の記録」）
  - `status` の変更は、[状態遷移の仕様](lifecycle.md) の表に従います。`status=deprecated` で中止し、`--unset status` で下書きの要件を承認するか、中止した文書を再開します。ほかの文書に影響する場合は、確認することを `confirm` に示します
- 内容のキー（`title`、`sources`）が変わったときは、`generated` を書き、`content_sha256` を今の内容のハッシュにします。`generated` にあるほかの項目は残し、古い `timestamp` は削除します。ほかのキーだけが変わったときは、`modified` だけを書きます（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）。どちらも `modified` を書きます
- 今の値が数値か真偽値のキーでは、渡した値をその型として読める限り、その型で書きます（`priority: 2` に `3` を渡すと数値の `3`）。
- 今と同じ値を渡したキーは、変更として扱わず、書き直しません。数値を文字列で渡した場合も同じです。手で変えた `title` などを、`content_sha256` の時点の値に戻す変更は、`modified` だけを書きます。フロントマターが記録と同じに戻るためです。本文も手で変えている場合は、その後で本文を記録します
- `resource` を削除するか、別のファイルに変えると、`resource_sha256` も削除します。前に見直したファイルのハッシュだからです。同じファイルを別の書き方で指す変更（`./` を付けるなど）は、別のファイルへの変更として扱いません
- `resource` に、バンドルの中のMarkdownファイルは指定できません（`resource-in-bundle`）。`new` と、MCPの `propose_update`、`propose_document` も同じです（下の「Markdown以外のファイル」）
- 内容が、`content_sha256` の後に記録なしに変わっている文書で、内容のキーを変える変更は断ります。上の、記録の値に戻す変更は除きます。`generated` が、記録のない変更もあわせて記録してしまうためです。先に記録してください。本文の変更は `review` か `stamp` で、フロントマターの変更は `stamp` で記録するか、元に戻します。記録も `content_sha256` もない文書で、内容のキーを変える変更も断ります。記録のない変更を、ハッシュで確認できないためです。先に `stamp` で記録します
- 規則に合わない文書は、変えるキーにかかわらず断ります（上の「共通の検査」）
- `validate` のエラーがある文書で、内容のキーを変える変更は断ります。`generated` が、エラーも内容として記録してしまうためです。先にエラーを修正します
- 新しいキーは、`modified` の上に書きます。`modified` がなければ `generated` の上です。フロントマターのコメントが消える変更と、引用符で囲んだキーのように安全に書き換えられない変更は断ります。値が今と同じで、何も変わらない変更も断ります。持っていないキーの `--unset` も同じです
- 内容のキーを変えると `generated` が進みますが、編集の記録なので、`dependency_versions` の依存先の版は変えません（[ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md)）。各項目の `of` だけを新しい内容に書き直します（[ADR-092](../../.adaptrace/decisions/adr-092-dependency-versions.md)）。最後の見直しの後に変わった依存先は、`stale` に示され続けます。依存先に照らして文書を見直したら、`review` で記録します。`--ack` は、v3.0.0で削除しました
- `--by` は必須です。日時の決まり（`--at`）は `stamp` と同じです
- MCPの `propose_update` は、同じ処理で案を作ります（[ADR-076](../../.adaptrace/decisions/adr-076-mcp-write-tools.md)）。このコマンドと違い、`body` で本文も置き換えられます。本文の変更は内容の変更なので、`generated` を書きます。断る条件も、内容のキーと同じです
- 既定では差分を示すだけで、`--write` で書き込みます。変更で `validate` のエラーが増えるときは、書き込みません。`--format json` では、`path`、`record`（`generated` か `modified`）、`set`、`unset`、`confirm`（人が確認すること）、`diff`、`newIssues`、`errors`、`written`、`writeError` を返します

### 依存関係の変更（`adaptrace link <文書>`）

既存の文書で、依存関係のキーを変えます（[ADR-072](../../.adaptrace/decisions/adr-072-link-and-settle.md)）。依存関係を変えたときの記録を、このコマンドが書きます。

```bash
adaptrace link tasks/sender.md --add depends_on=/decisions/adr-0003-sms.md --by human:sato             # 見直しの依頼を書く
adaptrace link tasks/sender.md --add depends_on=/decisions/adr-0003-sms.md --reviewed --by human:sato  # その場で見直した：verified
adaptrace link tasks/sender.md --remove depends_on=/decisions/adr-0001-sendgrid.md --by human:sato     # 外すだけ：modified と content_sha256 だけ
adaptrace link tasks/sender.md --remove depends_on=/decisions/adr-0001-sendgrid.md --meaning-changed --by human:sato  # 外して意味が変わった：generated
adaptrace link tasks/sender.md --dedupe depends_on=/decisions/adr-0003-sms.md --by human:sato          # 2回書いた依存先を1つにする：modified と content_sha256 だけ
```

- `--add <キー>=<依存先>` で追加し、`--remove <キー>=<依存先>` で外します。どちらも繰り返し指定できます。キーは、すべての依存関係のキーです。どのキーを使えるかは、文書の段階と型で決まります（[ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)）
  - `supersedes` と `amends` は、書き換えない型の下書きにだけ追加できます。相手は、確定して有効な文書です。`amends` は1つだけです。追加しただけでは、相手は置き換わりません。文書を確定したときに効力を持ちます
  - 確定した文書には、根拠の `derived_from` と `depends_on` だけを追加できます。確定より後の日付の文書か、日付の分からない文書を加えるときは、確認することを `confirm` に示します。確定した文書の `supersedes` と `amends` は外せません
  - 廃止した文書には、依存先を追加できません
- 依存先は、バンドルのルートからのパスです。`/` で始めても、始めなくてもかまいません。追加した依存先は、`/` で始まるバンドル絶対パスで書きます。元の値が1つの値か、キーが新しければ、1つだけの値はリストにしません
- 本文とほかのキーは変えません。`generated` も変えず、`modified` を更新します。ただし、下書きの文書では `generated` を書きます（下記）
- 依存先を追加すると、追加した依存先ごとに `review_requested` に項目を追加します。`by` は `adaptrace/link`、`because` は追加した依存先です。`content_sha256` を書き換えた後の内容のハッシュにします。依頼は、`review` で項目を削除するまで、`stale` に示されます
  - 記録も `content_sha256` もない文書に依頼を書く変更は断ります。書き換えた後の `content_sha256` が、それまでの記録のない内容を記録済みとして扱うためです。先に `stamp` で記録します。下書きの文書は除きます
- `--reviewed` は、新しい依存先の下でも本文が成り立つと、利用者がその場で判断したときに付けます。依頼を書かず、`verified` を追加します。`--add` がなければ、使い方の誤りです
- 依存関係を外すだけのときは、依頼も `verified` も `generated` も書かず、`modified` と `content_sha256` だけを更新します（[ADR-090](../../.adaptrace/decisions/adr-090-link-remove-edit.md)）。外すだけの変更は見直しでも意味の変更でもないためです。`set` と同じく、記録（`generated`、`content_sha256`）のない文書は断ります。先に `stamp` で記録します。`dependency_versions` は外した依存先の項目を削除し、ほかの項目は残します。依存元は見直しの対象になりません。「`verified` を書く前の確認」は行わず、`--ack` は使い方の誤りです
- 外したことで文書の意味が変わったと利用者が判断したときは、`--meaning-changed` を付けます（[ADR-093](../../.adaptrace/decisions/adr-093-link-meaning-changed.md)）。`modified` に加えて `generated` を書き、依存元を見直しの対象にします。依存先の見直しはしていないので、`dependency_versions` は外すだけのときと同じく、外した依存先の項目を削除し、ほかは残します。「`verified` を書く前の確認」は行わず、`--ack` は使い方の誤りです。記録のない文書は断ります
- 同じキーに2回以上書いた依存先は、`--dedupe <キー>=<依存先>` で1つにします（[ADR-113](../../.adaptrace/decisions/adr-113-link-dedupe.md)）。最初に書いた記述を残し、ほかを外します。依存関係は変わらないので、外すだけのときと同じく、`modified` と `content_sha256` だけを更新します。`dependency_versions` と見直しの依頼は変えません。日時は、ほかの書き込みと同じくコマンドが決めます。重複していない依存先は断ります（`no-duplicate-dependency`）。文書がなくなった依存先は、使い方の誤りです。1つにしてもエラーが残るためです。`--remove` で外します。`--add` か `--remove` と同じ依存先を指定するのと、`--dedupe` だけで `--reviewed` か `--meaning-changed` を付けるのは、使い方の誤りです
- `--add` と一緒に `--meaning-changed` を付けるときは、`--reviewed` も要ります。新しい依存先に照らして見直したことが、意味の変更の判断の前提だからです。`--reviewed --meaning-changed` は、`verified` の代わりに `generated` を書く「意味の変わった見直し」です。「`verified` を書く前の確認」を行います。依頼を書く `--add` の後で意味が変わったと判断したときは、依頼が残っているので `stamp` で記録できます
- 外した依存先についての見直しの依頼は、同じ書き込みで削除します。見直す相手がなくなるためです。ほかの依存関係のキーに残る依存先の依頼は残します
- 依存先はIDの形（`.md` なし）でも指定できます。もうない文書は、値の書き方で照合します
- `verified` を書くときは、「`verified` を書く前の確認」を行います
- 下書きの文書では、依頼も `verified` も書かず、`generated` を書きます。`--reviewed` と `--meaning-changed` は断ります。`--ack` は使い方の誤りです。下書きは作成中で、依存関係の変更も作成の一部だからです。追加した依存先は、見直しを記録するまで `stale` に示されます
- 外した依存先に、まだ見直していない変更があれば、`unreviewed` に示します。外した後は、どのコマンドもその変更を示さないためです
- 次の場合は断ります
  - 文書の段階か型では、その変更ができない（上記）
  - 変更の後も、その文書に `validate` のエラーが残る。変更で解消するエラーは除きます。存在しない依存先を外す変更は受け付けます。循環依存を作る変更は断ります
  - 最新の記録の後に、記録なしで内容が変わっている文書（`stale-generated`）。先に `stamp` で記録してください。下書きの文書は除きます
  - 規則に合わない文書（上の「共通の検査」）
  - 追加する依存先が廃止されている、`snapshot` で作った版である（`amends` を除く）、すでにある
  - 外す依存先がキーにない。同じ依存先が1つのキーに2回書かれていれば、どちらも外します
  - キーの値がパスやパスのリストでない
  - フロントマターを安全に書き換えられない（コメントが消える、引用符で囲んだキーなど）
- 次の場合は、使い方の誤りです
  - 追加する依存先がない、文書自身である
  - 同じキーで、同じ依存先を外して追加する。何も変わらないためです
- 既定では差分を示すだけです。`--write` を付けると書き込みます。変更によってバンドルに `validate` のエラーが出るなら、書き込みません。`--at` の決まりは `stamp` と同じです
- `--format json`：`path`、`record`、`added`、`removed`、`dropped`、`unreviewed`、`confirm`、`written`、`diff`、`newIssues`、`errors`、`writeError` を返します。`record` は書いた記録で、`review_requested`、`verified`、`modified`（依存関係を外すだけのとき）、`generated` のどれかです。`dropped` は、依存先と一緒に削除した依頼の `because` です。`unreviewed` は `dependency` と `since` を持つ項目のリスト、`confirm` は人が確認することのリストです
- 終了コードは `stamp` と同じです

### 見直しの記録（`adaptrace review <文書>`）

見直しを記録し、見直しの依頼を同じ書き込みで済ませます（[ADR-067](../../.adaptrace/decisions/adr-067-review-request-removal.md)、[ADR-077](../../.adaptrace/decisions/adr-077-review-command.md)、[ADR-089](../../.adaptrace/decisions/adr-089-record-commands.md)）。項目の削除と記録を1回で行うので、項目だけが消えることはありません。v2.xの `settle` は削除しました。`settle --changed` は `review --meaning-changed` で置き換えます。利用者が指定するのは、見直した人が判断したことだけです。`verified` と `generated` のどちらを書くか、どの依頼を外すかは、文書の状態からコマンドが決めます。

```bash
adaptrace review tasks/sender.md --by human:sato                                       # 変更は要らなかった。言い回しだけを修正した場合も同じ
adaptrace review tasks/sender.md --meaning-changed --by human:sato                     # 見直しで本文の意味を変えた：generated
adaptrace review tasks/sender.md --because /decisions/adr-0003-sms.md --by human:sato  # その文書についての依頼だけを済ませる
adaptrace review tasks/sender.md --files --by human:sato                               # resource と sources のファイルも見直した
adaptrace review tasks/sender.md --keep-requests --by human:sato                       # 依頼を残したまま、言い回しの修正を記録する
```

- 記録の方法

| 文書の状態 | `--meaning-changed` なし | `--meaning-changed` あり |
| --- | --- | --- |
| `content_sha256` の後に変更がない | `verified` | 最後の見直しの後に変わった依存先か、見直しの依頼があれば `generated`。どちらもなければ断る |
| `content_sha256` の後に本文の変更がある（`stale-generated`） | `verified`（`content_sha256` を今のハッシュにする） | `generated` |

- 見直しの依頼は、同じ書き込みで外します。`--because` を指定すると、`because` がその文書の項目だけを外します。指定がなければ、すべての項目を外します。依頼がない文書も記録します。もうない文書は、項目の書き方で照合します
- `--keep-requests` を指定すると、依頼を1つも外さずに `verified` を書きます。依頼の内容をまだ判断していない文書で、言い回しの修正を記録するためです。`--meaning-changed` と `--because` とは一緒に使えません。依頼を残したままの意味の変更は、`stamp` で記録します
- `--files` を指定すると、`resource` と `sources` が指すファイルについて、今のSHA-256を、`resource_sha256` と `sources[].sha256` に記録します。指定がなければ記録しません。`stale` は、ファイルの変更を示し続けます
- 段階による可否は、共通の判定に従います（[ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)）
  - 廃止した文書は断ります
  - 確定した文書では、変更が要らなかった見直しだけを記録できます。本文かフロントマターが変わっているときと、`--meaning-changed` は断ります。`--files` は、`sources` のファイルと、まだ記録のない `resource` のファイルだけを記録できます
- 次の文書も記録します
  - 下書きの文書。`status` は変えません。承認は別の操作です
  - 依頼の後に記録のない変更がある文書。`--meaning-changed` がなければ、言い回しだけの修正として `verified` を書きます
- 「`verified` を書く前の確認」を行います。`--meaning-changed` のときも行います
- 次の場合は断ります
  - 依頼がない文書で `--because` を指定した場合と、`--because` の文書についての依頼がない場合
  - `review_requested` がリストでない文書と、`validate` のエラーがある文書。ただし、存在しない依存先（`dependency-target`）は除きます。`review` は依存関係を変えないためです。記録した後に、`link --remove` で外します
  - 読めない項目（`by` がない、`at` にUTCオフセットがないなど）がある文書。共通の検査で断ります。見直してから `migrate <文書> --reviewed --by <actor>` で記録します
  - `--keep-requests` で、依頼がない文書
  - `--meaning-changed` で、内容が `content_sha256` と同じで、最後の見直しの後に変わった依存先（`stale` の `older-than-dependency`）も見直しの依頼もない文書。`--files` で記録する `resource` のファイルが、記録したときから変わっているか、まだ記録がない文書は除きます（[ADR-150](../../.adaptrace/decisions/adr-150-decided-resource.md)）
- 意味の変更は、本文の変更を伴わなくてもかまいません（[ADR-098](../../.adaptrace/decisions/adr-098-meaning-without-body.md)）。依存先の変更で意味が変わったと判断したときは、本文がそのままでも `--meaning-changed` を付けます。`generated` を書き、依存元を見直しの対象にします。「`verified` を書く前の確認」は行います
  - `content_sha256` の後に、`title`、依存関係のキー、`sources` が記録なしに変わっている文書。`--meaning-changed` があっても断ります。人が手で変更するのは本文だけとし、これらのキーはCLI、MCPのツール、skillで変更するためです。先に `stamp` で記録してください。手で変えた依存関係は、元に戻してから `link` で変更することもできます。`content_sha256` と比べます
  - `--meaning-changed` がなく、記録（`generated`、`verified`）がない文書。内容が記録されていないためです
  - 規則に合わない文書（上の「共通の検査」）。`--meaning-changed` があっても断ります。文書の全体を見直したなら、`migrate <文書> --reviewed --by <actor>` で記録します
  - `--files` で、`resource` と `sources` がローカルのファイルを指していない文書と、指しているファイルが読めない文書。ただし、`resource` のファイルのSHA-256を新しく記録する場合は、`sources` のファイルが読めなくても断りません。読めないファイルのSHA-256は記録せず、`unread` で示します。前の記録があれば残します
- `--keep-requests` と、`--meaning-changed` か `--because` を一緒に指定するのは、使い方の誤りです
- 新しい本文は、`--body-file <ファイル>` で渡せます（[ADR-111](../../.adaptrace/decisions/adr-111-body-file-for-records.md)）。本文と記録を1回で書きます。扱いは `stamp` と同じです（上の「記録の更新」）
- 既定では差分を示すだけです。`--write` を付けると書き込みます。`--at` の決まりは `stamp` と同じです
- `--format json`：`path`、`record`、`settled`、`kept`、`recorded`、`unread`、`written`、`diff`、`newIssues`、`errors`、`writeError` を返します。`settled` は外した項目の `because`（ない項目は `null`）、`kept` は残した項目の数、`recorded` は `--files` で記録したキー（`resource_sha256`、`sources`）、`unread` は読めずに記録しなかった `sources` のファイルです
- 終了コードは `stamp` と同じです
- MCPの `propose_review` は、同じ処理で案を作ります。`body` で、見直しでの本文の修正を渡せます。空の本文は断ります。`keepRequests` は `--keep-requests` に当たります

### 変更要求の判断の記録（`adaptrace decide <変更要求>`）

変更要求の承認、却下、保留などの判断を記録します（[ADR-136](../../.adaptrace/decisions/adr-136-records-and-analysis.md)）。変更要求は承認の後も更新を続けるので、確定（`finalize`）はせず、このコマンドで記録します。

```bash
adaptrace decide change-requests/cr-003.md --decision-state approved --agreed-by "A社 田中" --agreed-at 2026-12-22 \
  --basis meetings/2026-12-22-weekly.md --by human:sato
```

```yaml
decision_state: approved
decisions:
  - { state: rejected, agreed_by: A社 田中, agreed_at: 2026-12-10, by: human:sato, at: 2026-12-10T15:00:00+09:00, content: 3a1f09bc/77c0d2e4 }
  - { state: approved, agreed_by: A社 田中, agreed_at: 2026-12-22, basis: /meetings/2026-12-22-weekly.md, by: human:sato, at: 2026-12-22T16:00:00+09:00, content: 91be44d0/77c0d2e4, resource: ../files/cr-003.xlsx, resource_sha256: 3f2a…c91e }
```

- `decision_state` を `--decision-state` の値にし、同じ書き込みで `decisions` の末尾に1件を追加します。前の判断は残します。合意した人、日付、根拠は、前の判断から引き継ぎません。前と同じ値も記録できます。変更の後に、もう一度承認を得る場合があるためです

| 項目 | 必須 | 内容 |
| --- | --- | --- |
| `state` | はい | 判断の値（`--decision-state`） |
| `agreed_by` | いいえ | 判断した人（`--agreed-by`）。空の値と `null` は使い方の誤り |
| `agreed_at` | いいえ | 判断した日付か、UTCオフセット付きの日時（`--agreed-at`）。未来の値と、`--at` より後の値は使い方の誤り。日付は、`--at` に書かれた日付とバンドルのタイムゾーンでの日付の、遅い方と比べる。`--at` がなければ、日時は時計のずれとして10分先まで認める |
| `basis` | いいえ | 根拠の文書のバンドル絶対パス（`--basis`）。その変更要求自身は使い方の誤り。バンドルにない文書は `not-in-bundle` で断る。記録した後に文書がなくなったことは、調べない |
| `by`、`at` | はい | 記録した人（`--by`）と日時（`--at`。既定は今） |
| `content` | はい | 判断した時点の `content_sha256` の短縮形。形は `dependency_versions` の `of` と同じ |
| `resource` | いいえ | 判断した時点の `resource` の値。文書に `resource` がなければ書かない |
| `resource_sha256` | いいえ | 判断した時点の `resource_sha256` の値。`resource` がローカルのファイルを指し、SHA-256の記録があるときだけ書く |

- 最後の判断は、`at` が最も新しい項目です。`at` が同じ項目があれば、後に書かれた方です
- `--decision-state` の値は制限しません。承認、却下、保留のどれも意味しない値では、未決の変更要求として扱うことを `confirm` で示します。値の意味は、`adaptrace.yml` の `decision_states` で決めます
- 承認の後に変わった変更要求をもう一度承認するときは、今の内容についての承認かを確認するよう `confirm` で示します。記録すると `changed-after-approval` が消えるためです
- 判断の対象には、`resource` のファイルも含みます（[ADR-150](../../.adaptrace/decisions/adr-150-decided-resource.md)）。ファイルがないか読めない場合は断らず、照合できなかったことを `confirm` で示します。`sources` のファイルは参考の資料なので、調べません
- 承認の後の `resource` の変更は、文書に書かれた記録だけで判定します。ファイルは読みません。記録していないファイルの変更は、`stale` が示します
  - 別のファイルやURLに変えるか、`resource` を追加、削除すると、`changed-after-approval` で警告します。`review --files` で記録しても消えません。もう一度 `decide` で記録すると消えます
  - 同じファイルを別の書き方で指した場合と、別の場所のファイルでもSHA-256の記録が同じ場合（移動、名前の変更）は、警告しません。`set` は `resource_sha256` を削除するので、移動した後は、`review --files` で記録するまで警告が出ます
  - 同じファイルの内容が変わった場合は、本文と同じ扱いです。`review --files` だけの記録では警告せず、`--meaning-changed` を付けた記録では警告します。`verified` のない違いは、マージで入ったとみなして警告します
  - 移動した後か前にファイルの内容も変えた場合は、誤字の修正だけでも警告します。承認した内容と同じかを、SHA-256では判定できないためです。もう一度 `decide` で記録してください
  - 次の変更は、分かりません
    - URLの先の内容が変わったこと
    - 変更要求の文書だけを別のディレクトリに移動し、`resource` の同じ相対パスが別のファイルを指すようになったこと。`stale` がファイルの変更として示すので、意味の変更でないと記録する前に、指しているファイルを確認してください
    - 承認のときにファイルが読めず、SHA-256の記録もなかった場合の、ファイルの違い。承認のときに `confirm` で示します
- 次の場合は断ります
  - 変更要求（`Change Request`）でない文書と、廃止した変更要求。廃止した変更要求は、先に再開します
  - 記録のない変更がある文書（`unrecorded-change`）と、内容の記録がない文書（`no-content-record`）。`resource` のファイルが、記録したSHA-256と違うか、記録がない場合も `unrecorded-change` で断ります。先に `review --files` で記録します。意味が変わった場合は `--meaning-changed` も付けます。どの内容を判断したかを確定できないためです
  - `--at` が、その文書の最新の記録、`modified`、最後の判断より前の場合（`at-before-record`）
  - `decisions` の形が正しくない文書（`unsafe-edit`）。先に手で修正します
- `generated` と `content_sha256` は変えません。依存元は見直しの対象になりません
- 承認の後に、意味の変更を記録したか、依存関係（`changes` を含む）を変えると、`validate` が `changed-after-approval` で警告します。意味の変更の `--at` には、最後の判断より後の日時を指定します。同じ日時は `at-before-record` で断ります。誤字の修正など、`verified` に記録した変更では警告しません。承認と、別のブランチでの意味の変更をマージすると、`modified` の行で衝突します。承認していない本文を残すと、`changed-after-approval` で警告します。ただし、承認と意味の変更の両方より後に `verified` があれば、誤字の修正と区別できないため警告しません。このようなマージの後は、承認した本文に戻すか、今の内容について判断を求め、`decide` で記録してください。記録すると、警告は消えます。廃止した変更要求と、`decisions` のない変更要求は調べません
- 既定では差分を示すだけです。`--write` を付けると書き込みます
- `--format json`：`path`、`decision_state`、`decision`（追加した1件）、`confirm`、`diff`、`newIssues`、`errors`、`written`、`writeError`、`readSha256` を返します
- プレビューで確認した内容に対する判断だけを記録するには、プレビューの `readSha256` を `--expect-sha256` に渡します（上の「書き込む直前の確認」）
- 終了コードは `stamp` と同じです
- MCPの `propose_decide` は、同じ処理で案を作ります

### 文書の確定（`adaptrace finalize <文書>`）

書き換えない型の下書きを、固定の文書にします（[ADR-138](../../.adaptrace/decisions/adr-138-versions-and-finalize.md)、[ADR-151](../../.adaptrace/decisions/adr-151-finalize-checks-and-conflicts.md)）。確定した後は、本文と題を変えられません。1回の実行で確定する文書は1つです。

```bash
adaptrace finalize decisions/adr-012.md --decision-state accepted --agreed-by "A社 田中" --agreed-at 2026-12-22 \
  --basis meetings/2026-12-22-weekly.md --by human:sato
```

```yaml
decision_state: accepted
finalized: { agreed_by: A社 田中, agreed_at: 2026-12-22, basis: /meetings/2026-12-22-weekly.md, supersedes: /decisions/adr-004.md, by: human:sato, at: 2026-12-22T16:00:00+09:00 }
```

- `Decision` と `Approval` では、`--decision-state` が必須です。`decision_state` に同じ書き込みで書きます。ほかの型では使い方の誤りです

| 値の意味（`decision_states`） | 動作 |
| --- | --- |
| 承認 | 固定にする。`supersedes` と `amends` の効力が生じる |
| 却下 | 固定にし、却下の記録として残す。`supersedes` と `amends` の効力は生じず、`finalized` にも書かない |
| 保留、対応のない値 | `decision-not-final` で断る。下書きのまま残し、値だけを `set` で変える |

- `--agreed-by`、`--agreed-at`、`--basis` の決まりは、`decide` と同じです。渡さなければ書きません。推測しないでください
- `supersedes` に書いた文書は、すべて廃止（置き換え済み）になります。`amends` に書いた文書は、有効なまま、この文書で改められます。古い文書には写しを書きます（上の「確定の記録」）
- `resource` がローカルのファイルを指すとき、記録がなければ、今のSHA-256を `resource_sha256` に書きます
- `status: draft` があれば削除します。本文、`title`、依存関係、`generated`、`content_sha256`、`dependency_versions` は変えません。確定は、内容の変更でも見直しの記録でもないためです
- 次の場合は断ります。どれも、何も書き込みません
  - 段階が下書きでない文書と、更新を続ける型の文書。`snapshot` のある文書（版）の確定は、後の版で加わります
  - `validate` のエラーがある文書
  - 記録のない変更がある文書（`unrecorded-change`）と、内容の記録がない文書（`no-content-record`）
  - `resource` のファイルが、記録したSHA-256と違う文書（`unrecorded-change`）と、ファイルがないか読めない文書（`unreadable-file`）。却下でも同じです
  - `resource` が、バンドルの中のMarkdownファイル（文書、`index.md`、`log.md`）を指す文書（`resource-in-bundle`）。Adaptraceが記録を書くと、内容が同じでもSHA-256が変わるためです。文書との関係は、依存関係のキーで表します。バンドルの外のMarkdown、テキストファイル、バイナリファイルは指せます。`.md` のない値（`orders`、`/api/orders` など）は識別子とみなし、断りません
  - `stale` に出ている文書（`not-reviewed`）。先に見直しを `review` で記録します。見直し時期を過ぎただけの文書（`expired`）は断りません
  - `supersedes` か `amends` の文書が、確定した有効な文書でない場合。複数あれば、すべての理由を示します。却下では、有効かどうかを調べません
  - `supersedes` の文書が `amends` を持つ場合。その文書をもう一度改めるか、元の文書を置き換えます
  - 自分が置き換える文書を `amends` でも指しているなど、確定しても固定にならない場合
- 確定する文書を最初に書き、写しを後に書きます。写しだけを書けなかったときも、確定は完了しています。終了コードは1で、残った文書を `copiesLeft` に示します。もう一度実行する必要はありません。写しは、その文書を次に書くコマンドがそろえます
- 依存元の文書には何も書きません。見直しが必要な依存元は、`stale` が示します
- 既定では示すだけです。`--write` を付けると書き込みます
- `--format json` は、次を返します

| キー | 内容 |
| --- | --- |
| `path`、`finalized`、`decision_state` | 確定する文書と、書く値。`decision_state` は `Decision` と `Approval` だけ |
| `effects` | ほかの文書への影響。`retired`（廃止になる文書と理由）、`restored`（有効に戻る文書と段階）、`cancelledAgain`（中止に戻る文書）、`amended`（改められる文書）、`noLongerAmended`（改められなくなる文書）、`toReview`（新しく見直しの対象になる依存元と、その依存先） |
| `leftOut` | 置き換える文書にあって、この文書にない依存関係。`path`、`key`、`dependency` |
| `proposals` | 同じ文書を置き換えるか改める、ほかの下書き。`path`、`key`、`target`。確定は断らない |
| `copies` | 写しを書く文書と差分 |
| `confirm` | 人が確認する項目 |
| `diff`、`newIssues`、`errors`、`readSha256` | `decide` と同じ |
| `written`、`writeError`、`copiesLeft` | 確定を書いたか、書き込みの失敗、写しを書けなかった文書 |

- 作成と同時に確定するには、`new --finalize` を使います（「新しい文書の作成」の節）

### 確定の取り消し（`adaptrace revoke <文書>`）

確定した文書の確定を取り消します（[ADR-138](../../.adaptrace/decisions/adr-138-versions-and-finalize.md)）。文書は廃止（取り消し済み）になり、置き換えた文書は有効に戻ります。取り消した文書は、下書きに戻せません。同じ内容で決め直すときは、新しい文書を作ります。

```bash
adaptrace revoke decisions/adr-012.md --reason "合意の前に確定した" --by human:sato
```

```yaml
finalized: { supersedes: /decisions/adr-004.md, by: human:sato, at: 2026-12-22T16:00:00+09:00, revoked: { by: human:sato, at: 2026-12-23T09:00:00+09:00, reason: 合意の前に確定した } }
```

- `--reason` は必須です。1行で書きます
- 固定の文書と、確定した後に中止した文書を取り消せます。記録のない変更がある文書も取り消せます
- 後に続く変更があれば断ります。この文書を置き換えた文書か、改めている有効な文書がある場合です。先に取り消す文書を、取り消す順に示します。その文書が、改めた文書とともに廃止になっていれば、中止してから取り消すよう案内します
- 古い文書から写しを外します。書き込みの順序と、写しを書けなかったときの扱いは、`finalize` と同じです。古い文書の記録が壊れていれば、写しを書かずに `confirm` で示します。取り消しは断りません
- 人が中止した文書は、中止に戻ります。有効に戻る文書を中止のままにするときは、取り消した後に `set --set status=deprecated` を実行します。プレビューの `confirm` に、文書ごとのコマンドを示します
- 既定では示すだけです。`--write` を付けると書き込みます
- `--format json` は、`path`、`revoked`（書く値）、`effects`、`named`（取り消す文書に依存する文書）、`copies`、`confirm`、`diff`、`newIssues`、`errors`、`readSha256`、`written`、`writeError`、`copiesLeft` を返します。同じ名前のキーの意味は、`finalize` と同じです

### 決定の競合

複数の人が、同じ文書を別々に置き換え、マージすると、決定が競合します。Adaptraceは、どの決定を残すかを決めません（[ADR-151](../../.adaptrace/decisions/adr-151-finalize-checks-and-conflicts.md)）。決定者が選ぶための情報を示します。

| 種類（`kind`） | 状態 |
| --- | --- |
| `replaced-twice` | 取り消していない1つの文書を、2つ以上の文書が置き換えている。候補からの置き換えをどうたどっても同じ1つの文書を通れば、解消済みとみなす |
| `replaces-revoked` | 取り消した文書を、別の文書が置き換えている。2つ以上の文書が置き換えていても、この1件にまとめる |

- `replaces-revoked` では、中止した文書は数えません。効力がないためです。ただし、中止した文書を後から置き換えた文書が有効なら数えます
- `validate` は、競合の元になる文書に、1件の `competing-decisions` を示します
- 競合は、`revoke` で1つずつ解消できます。候補が増えない書き込みでは、残っている競合を新しいエラーに数えません
- `show` は、関係するどの文書を指定しても、同じ `competing` を示します。候補はパスの順に並べます
  - `kind`、`of`（競合の元になる文書）、`candidates`（置き換えた文書）
  - 候補ごとに、`path`、`title`、`decision_state`、今の段階（`phase`、`reason`、`replacedBy`）、確定の記録の `by`、`at`、`agreed_by`、`agreed_at`、`basis` を示します。記録がなければ `null` です
  - `toKeep`：その決定を残す手順です。`commands`（順に実行するコマンド）、`kept`（残る決定）、`revoked`（取り消す決定）、`inEffect`（残した決定が有効か。中止したか、後の決定に置き換わっていれば `false`。残す決定がないか、判定できなければ `null`）、`effects`（取り消した後の影響）、`reopens`（取り消すと再び生じる別の競合。`kind`、`of`、`candidates` のリスト）、`problem`（そのまま残せない理由。なければ `null`）を持ちます。手順は、最後まで実行でき、競合が解消するときだけ示します。それ以外のときは `problem` だけを示し、`commands`、`kept`、`revoked`、`reopens` は空、`inEffect` と `effects` は `null` です
  - 候補を後から置き換えた有効な文書も、`candidates` に加えます。ある決定を残すときは、その決定に置き換わった文書を取り消しません
  - `replaces-revoked` では、`toKeep.commands` は、候補を取り消し、同じ決定を新しい文書で確定する手順です。`toKeepNone` に、取り消すだけの手順を示します
- `stale`、`impact`、`progress` のJSONは、`competing` のリストを返します。項目は `kind`、`of`、`candidates`、`dependents`（競合している文書を経由する依存元）です。なければ空のリストです。`impact` と `progress` では、範囲に関わる競合だけを示します
- 競合が解消するまで、依存先は、置き換えた文書のうち、パスの順で最初の文書と比べます。中止した文書も含むので、`candidates` にない文書と比べる場合があります。仮の比較なので、比べた結果に `provisional: true` を加えます。`progress` では、変更要求に向かう依存先が競合している項目と、候補のどれかが変更要求の範囲にある項目に加えます。見直しの判定と終了コードは変わりません

## 影響分析（`adaptrace impact <文書>`）

文書が変わったときに見直す候補を列挙します。

- `depends_on`・`derived_from`・`satisfies` を逆にたどります。`blocks` と `supersedes` はたどりません
- 依存先が置き換えられていれば、置き換えた文書への依存として扱います。`amends` の相手が変われば、改めた文書を列挙します。依存先を改めた文書が変わったときも、依存元を列挙します（[ADR-138](../../.adaptrace/decisions/adr-138-versions-and-finalize.md)）
- 1段目を「Direct」、2段目以降を「Indirect」とし、近いものから並べます
- 変更された文書から届く依存先の経路で、見直しが要る文書に `needs review` を付けます（[ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md)）。経路上の依存先が最後の見直しの後に変わった文書と、経路上の依存先が `needs review` の文書です。記録がなく、依存先と比べられない文書にも付けます。変更された文書か、それが `supersedes` で置き換えた文書（置き換えの連鎖をたどる）を `because` とする見直しの依頼が残る文書にも付けます。`because` がない依頼と、`because` の文書がもうない依頼も、この変更についての依頼かもしれないので数えます。依頼で付けたときは、出力に「(review requested)」と示し、JSONでは `requested` が `true` です（[ADR-067](../../.adaptrace/decisions/adr-067-review-request-removal.md)）。
- 見直しが要るかを判定できない文書は、`unknown` に `path` と `reason` で示します。段階を判定できない文書と、`content_sha256` が `v1` の文書です
- 廃止した文書は列挙しませんが、その先はたどります。廃止した文書に依存している文書は列挙します
- 文書は、次のどれでも指定できます。バンドルからのパス、`/` で始めるパス、概念ID（`.md` なし）、今のディレクトリからのパス、絶対パスです
- バンドルは `--bundle` で指定します。`validate`・`graph`・`stale` も `--bundle` を受け付けます（`[bundle]` と同時には指定できません）

### 見直す順番（`--order review`）

`--order review` を付けると、上流から順に並べます。どの文書も、届いた範囲の依存先をすべて見直した後の順番になります。順番に見直せば、同じ文書を2回見直さずに済みます。

- 既定は `--order depth` です。上の「Direct」「Indirect」の並び順です
- 順番は「ステップ」で示します。ステップは、起点からの最長経路の段数で決めます。廃止した文書は列挙しないので、列挙する文書だけで1から振り直します
- 同じステップの文書は、循環依存の場合を除き、互いに依存しません。どの順番で見直しても構いません。同じステップの中はパスの順に並べます
- どこから届くか（`impact` の経路、`estimate` の「Via」）は、`--order` にかかわらず最短の経路を示します。ステップを決めた依存先とは限りません
- JSONの各文書には、`--order` にかかわらず `step` を含めます。`--order review` のときは、JSONの並び順もステップの順にします
- 届いた範囲に循環依存があっても、順番は出力します。循環の中の文書は、同じステップにします。互いに依存しているので、まとめて見直します。循環に依存する文書は、その後のステップになります。循環依存は `validate` のエラーです

## 陳腐化の検出（`adaptrace stale [bundle]`）

次のどれかに当たる文書を列挙します。古い文書が見つかっても、終了コードは0です。

- 直接の依存先か `amends` の相手が、最後の見直しの後に変わった（上の「依存先の見直しの記録」）。間接の影響は `impact` で確認します
- `resource` か `sources[].resource` が指すローカルのファイルが、記録したSHA-256と違う、または記録がない（下の「Markdown以外のファイル」）
- `review_requested` に、まだ済んでいない見直しの依頼がある（下の「見直しの依頼」）
- `stale_after` を過ぎている。`validate` が警告する形（日付だけ、UTCオフセットのない日時）でも、日時として読めれば期限として使います。見直しの期限が黙って消えないようにするためです。日付だけならUTCの0時、UTCオフセットのない日時は実行する環境の時刻として読むので、環境によって結果が変わることがあります。`validate` の警告に従い、時刻とUTCオフセットを書いてください

廃止した文書は列挙しません。廃止した文書への依存は、ほかの依存と同じく比べます。
同じ依存先を複数のキーで指していても、理由は1つにまとめます。
`coverage`、`list`、`board`、`health`、`conflicts`、`estimate`、`meeting` は、段階を判定できない文書を、標準エラー出力の警告で示します。結果では、廃止していないものとして扱うためです。対応するMCPのツールは、結果の後に別のテキストで示します。ただし、`meeting_context` の `audience` が `customer` のときは示しません。

依存先と比べられない文書は、理由とともに `unknown` に示します。JSONでは `path` と `reason` です。記録のない文書、段階を判定できない文書、`content_sha256` が `v1` の文書です。

`work_state` が完了の値の文書は、終わった作業です（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）。終わったTask、閉じたRisk、実装済みの変更要求などです。依存先が変わると作業の再開が要る場合があるので、対象から外さずに示します。ただし、ほかの文書の後に「Done」の見出しを付けて分けて示します。JSONでは `done` が `true` です。下書きの文書は、承認されていないので、`work_state` が完了の値でも完了として示しません。

- 完了の値の既定は `done`、`closed`、`implemented` です。大文字と小文字、前後の空白は区別しません。`coverage` の既定と同じです。Taskでは、Backlog.mdの `config.yml` に `statuses` があれば、最後の値を加え、それより前の値を除きます（「概念とコマンドの対応表」、[ADR-073](../../.adaptrace/decisions/adr-073-finished-states.md)、[ADR-074](../../.adaptrace/decisions/adr-074-done-middle-statuses.md)）
- `--done <値,...>` で変えられます。カンマ区切りで複数の値を指定でき、既定を置き換えます。MCPの `stale` では `done` です。Taskでは、`--done` を渡したときも、Backlog.mdの最後の値を加え、それより前の値を除きます

### 見直しの依頼

Adaptraceは、まだ見直していない書き換えをした文書の `review_requested` に、項目を追加します（[ADR-065](../../.adaptrace/decisions/adr-065-review-requested.md)、[ADR-067](../../.adaptrace/decisions/adr-067-review-request-removal.md)、[ADR-072](../../.adaptrace/decisions/adr-072-link-and-settle.md)）。対象は2つです。`link` で依存先を追加した文書と、`sync` の取り込みで依存先が増えた文書です。v3.xの `supersede` が書いた依頼も、同じに扱います。`sync` で変わったのが依存関係だけのときに限ります（[ADR-096](../../.adaptrace/decisions/adr-096-sync-dependency-import.md)）。

```yaml
review_requested:
  - { by: adaptrace/link, at: 2026-12-01T10:00:00+09:00, because: /decisions/adr-0002-ses.md }
```

- `by` は書き換えた機能、`at` は書き換えた日時、`because` は書き換えの元になった文書のバンドル絶対パスです
- `review_requested` には、済んでいない依頼だけを置きます。項目があれば、その依頼は見直していません
- 依頼を済ませるときは、見直した人がその項目を削除します。あわせて、変更が要らなければ `verified` を追加し、内容を変えたら `generated` を更新します。見直しの記録には `adaptrace review` を使います（MCPは `propose_review`。[ADR-077](../../.adaptrace/decisions/adr-077-review-command.md)）。項目の削除と記録を1回で行います（上の「見直しの記録」）。MCPの `propose_update` は、`review_requested` を断ります
- `generated.at` と `verified.at` の日時では、依頼が済んだとみなしません。別の目的で書き込んでも、依頼は残ります
- 依頼があれば、`stale` は日時の比較とは別に、その文書を示します。依頼が複数あれば、1件ずつ1行で示すので、行の数が依頼の件数です。JSONでは `reasons` の `review-requested` の数です。依存関係のキーの種類は問いません。理由は「rewritten by」の行で、JSONでは `{ "kind": "review-requested", "by": "<機能>", "at": "<日時>", "because": "<パス>" | null }` です
- 依頼を記録した変更では、`generated` を進めません。人が内容を確認していないためです
- 済んだ依頼の履歴は、gitの履歴に残ります。必要なら `log.md` にも書きます
- 依頼があることは、`validate` の警告にしません。見直しの対象を示すのは `stale` の役割です

### Markdown以外のファイル

ExcelのWBSやMS Projectのスケジュールは、依存関係の相手にできません。それを表す「代わりの文書」をバンドルに置き、OKFのキーでファイルを指します（[ADR-022](../../.adaptrace/decisions/adr-022-resource-freshness.md)）。
代わりの文書を見直した時点で、ファイルの内容からSHA-256を計算し、代わりの文書に記録します。

```yaml
type: Schedule Baseline
resource: ../../pm/schedule.mpp      # この文書が表しているファイル
resource_sha256: 3f2a…c91e           # 見直したときの、そのファイルのSHA-256
sources:
  - resource: ../../pm/wbs.xlsx      # この文書のもとにしたファイル
    sha256: 9b0d…41aa
```

- `stale` は、ファイルの今のSHA-256を記録と比べます。違えば `resource-changed`、記録がなければ `resource-unrecorded` として列挙し、今のSHA-256を示します。ファイルがないか、ディレクトリなどの通常のファイルでないか、読めなければ、`resource-missing` として列挙します。確定した文書の `resource` は、SHA-256の記録があれば列挙しません。`validate` が `fixed-file-changed` で示します。日時もgitも使わないので、cloneやCIでも同じ結果になります
- 記録は16進数64桁で、小文字で書きます。大文字も読み、大文字と小文字を区別せずに比べます。記録するのは、`stale` が示す値です。テキストのファイルでは、`sha256sum` や PowerShellの `Get-FileHash` の値と違うことがあります
- テキストのファイルは、改行コードのCRLFをLFとして計算します。テキストかどうかは、先頭の8000バイトにNULがないかで決めます。gitが `core.autocrlf` でテキストとみなすファイルは、ふつうこの規則でもテキストになります。`core.autocrlf` で改行コードが変わっても、同じ値になります。そのため、`sha256sum` などで計算した値と違うことがあります。`stale` が示す値を記録してください
- ファイルに照らして文書を見直したら、示された値を `resource_sha256` か `sha256` に記録します。あわせて、内容を変えたら `generated` を、変えなかったら `verified` を更新します。記録には `adaptrace review --files` を使います（MCPは `propose_review` の `files`。上の「見直しの記録」）
- **ローカルのファイルは、その文書からの相対パスで、`./` か `../` から書きます。** `file:///` で始まる絶対のURIも使えます（ホスト名のある `file://host/...` は対象外です）。`\` は `/` として読みます。バンドルの外のファイルも指せます
- それ以外の値は、ファイルとして扱いません。`/` で始まる値、`pm/schedule.mpp` のような値、URL、リソース名（`projects/...`、`/subscriptions/...`）、説明の文などです。OKFの `resource` と `sources` には、こうした値も書けるためです
- パスは、そのまま書きます。`%20` のようなURLのエンコードは読みません（`file:///` のURIを除く）
- `resource` がその文書自身を指すときは、対象外です。記録するたびに文書が変わるためです
- `resource` は、バンドルの中のMarkdownファイル（文書、`index.md`、`log.md`）を指せません（[ADR-151](../../.adaptrace/decisions/adr-151-finalize-checks-and-conflicts.md)）。Adaptraceが記録を書くと、内容が同じでもSHA-256が変わるためです。文書との関係は、依存関係のキーで表します
  - `set`、`new`、`finalize` は断り、`validate` は `resource-in-bundle` で警告します
  - バンドルの外のMarkdown、テキストファイル、バイナリファイルは指せます。`.md` で終わらない値（`orders`、`/api/orders` など）は識別子とみなします
  - `sources` には、この決まりを適用しません
- MCPの更新案のフロントマターがYAMLとして読めなくなる場合（`sources` のリストの途中に、列0のコメントがあるときなど）は、案を作らずにエラーにします。文書を手で修正してください
- 次の場合は、正しく判定できないことがあります
  - `.gitattributes` の `text` で、NULを含むファイルの改行コードの変換を強制している
  - 文書自身を、シンボリックリンクや大文字と小文字の違う名前で指している（文書自身と判定しない）
  - 同じファイルを複数回指し、記録が食い違っている（最初の記録と比べる）
  - 記録が文字列でない（`stale` は「記録がない」と示し、`validate` が `invalid-sha256` で警告する）
- 同じファイルを複数回指していても、1つとして扱います
- 廃止した文書は調べません
- `impact` と `progress` は、ファイルを見ません。代わりの文書を更新すると、依存関係をたどって下流に伝わります
- JSONでは、理由が `{ "kind": "resource-changed", "resource": "<書いた値>", "recorded": "<記録>", "current": "<今の値>" }`、`recorded` のない `resource-unrecorded`、`resource` だけの `resource-missing` のどれかになります
- 最終更新が不明な文書も、ファイルは比べます。「Update date unknown, not compared with dependencies」は、依存先と比べられなかった文書の一覧です

## ヘルスチェック（`adaptrace health [bundle]`）

依存関係を整理するための提案を示します（[ADR-033](../../.adaptrace/decisions/adr-033-health.md)）。どれもエラーではありません。整理するかどうかは人が決めます。何も書き込みません。終了コードは0です。残すと決めた提案は、`--keep` で記録できます（下の「残すと決めた提案の記録」）。

| コード | 内容 |
| --- | --- |
| `deprecated-target` | 確定も廃止もしていない文書の依存先が、廃止した文書に行き着く。`supersedes`、`amends`、`changes` は除く |
| `redundant-dependency` | `depends_on`・`derived_from`・`satisfies` の依存A→Cが、同じキーの2つ以上の依存を通じても届く |
| `orphan` | 廃止していない文書で、ほかの廃止していない文書との依存関係が1つもない |

- `deprecated-target` は、指しているキーと文書を示します。`leadsTo` に、行き着く廃止した文書を示します。依存先が置き換えられていれば、置き換えた文書までたどった先です。置き換えた文書が有効なら示しません。置き換えた文書への依存として扱うためです
- `changes` は、変更要求が何についてのものだったかの記録なので、対象にしません
- `redundant-dependency` は、同じ文書に届く、いちばん短い経路を `via` に示します
  - 経路は、直接の依存と同じキーだけでたどります。キーの違う経路は数えません。たとえば、タスクが要件を `satisfies` で指し、その要件から導いた判断に `depends_on` で依存するのは、冗長ではありません
  - 経路の文書は、どれも廃止していないものに限ります。直接の依存を外すと、廃止した文書を通じた依存だけが残るためです
  - 依存元か依存先が、同じキーの循環依存に含まれるときは示しません。循環依存は `validate` が示します。循環依存の外では、示した依存をすべて外しても、届く文書は変わりません
  - 同じ文書を、同じキーに2回以上書いたときも示します。行は、2回目以降の記述の行です。`via` は空です
  - 直接の関係を明示するために、残してもかまいません
- `orphan` では、本文のリンク（参照）は依存関係に数えません。廃止した文書との依存関係も数えません。ただし、次の文書は `orphan` にしません
  - 廃止した文書を `supersedes` か `amends` で指す文書と、`changes` で指す変更要求
  - 廃止していない文書の `owner`、`requested_by`、`participants` のどれかで指されたステークホルダーの文書。`meeting` と同じく、`/` で始まるパスか、同じ表示名の文書が1つだけある名前で指します
  - `derived_from`、`depends_on`、`changes` のどれかを `null` と書いた文書。根拠や起点がないことを記録したものだからです。`blocks`、`satisfies`、`supersedes` の `null` は、その関係がないことだけを示すので、数えません（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）。値を書いていないキー（`derived_from:`）は数えません
- デッドロックと循環依存は、`validate` が示します。`health` では示しません
- `--format` は `text`（既定）と `json` です。`json` は、`code`、`file`、`line`（キーの行。`orphan` にはない）、`message` の配列です。`deprecated-target` と `redundant-dependency` には `kind` と `to`、`deprecated-target` には `leadsTo`、`redundant-dependency` には `via`（`from`、`to`、`kind` の配列）が付きます。残すと決めた提案には `kept` が付きます

### 残すと決めた提案の記録

提案を残すと決めたことを、提案の対象の文書のフロントマターに `health_kept` で記録します（[ADR-106](../../.adaptrace/decisions/adr-106-health-kept.md)）。次に `health` を実行したとき、同じ判断をやり直さずに済みます。

```bash
adaptrace health --keep tasks/a.md:redundant-dependency=depends_on:/tasks/c.md \
  --reason "Cへの依存を明示したい" --by human:sato --write
adaptrace health --keep risks/lonely.md:orphan --reason "単独で管理するリスク" --by human:sato --write
adaptrace health --unkeep tasks/a.md:redundant-dependency=depends_on:/tasks/c.md --by human:sato --write
```

- 提案は `<文書>:<コード>` で指定します。`deprecated-target` と `redundant-dependency` では、`=<キー>:<依存先>` を付けます。依存先は、`/` で始まるバンドル絶対パスか、文書のIDです。対象の文書は、`deprecated-target` と `redundant-dependency` では依存関係のキーを持つ文書、`orphan` では孤立した文書です
- 同じ依存を2回以上書いた `redundant-dependency` は、記録できません。重複を外す提案だからです。重複は `link --dedupe` で1つにします。同じ依存についての、別の経路でも届くという提案は記録できます。その記録は、重複の提案を隠しません
- 1回に指定できるのは、1つの `--keep` か1つの `--unkeep` です。理由を、その提案に結び付けるためです
- `--keep` には `--reason` と `--by` が必要です。今 `health` が示している提案だけを記録できます。同じ提案の記録がすでにあれば断ります
- `--unkeep` は記録を外します。`--by` が必要です。`--reason` は取りません
- 既定では差分を示すだけです。`--write` を付けると書き込みます。`--at` で日時を指定できます
- 書き込むときは、ほかの書き込むコマンドと同じく、共通の検査と書き込む直前の確認を行います（上の「共通の検査」と「書き込む直前の確認」）
- 記録は `{ code, kind, to, reason, by, at }` のリストです。`orphan` では `kind` と `to` を書きません。`at` は、`--at` か今の日時です
- 確定した文書と廃止した文書にも書けます。内容ではないためです
- `health_kept` は内容のハッシュに入りません。書き込むと `modified` だけが変わり、依存元は見直しの対象になりません
- `set` は `health_kept` を断ります。手で書かないでください。`validate` は、形の違う値を `invalid-health-kept` で警告し、その値を読みません
- `health` は、記録と `code`、`kind`、`to` が一致する提案を消さずに、テキストでは「Kept:」の下に、判断した人、日時、理由と一緒に示します。JSONでは、その提案に `kept` が付きます
- 一致する提案がない記録は、`unmatched-kept` として示し、`--unkeep` で外すよう案内します。依存関係を外したときや、文書を廃止したときに起きます。JSONでは `kept` に記録が付きます

## Backlog.mdとの変換（`adaptrace sync [bundle]`）

`type: Task` の文書と、Backlog.mdのタスク（`backlog/tasks/` と `backlog/completed/`）を双方向に変換します（[ADR-011](../../.adaptrace/decisions/adr-011-backlog-sync.md)）。

- 既定では、計画を表示するだけです。`--write` を付けたときだけ書き込みます
- Backlog.mdのディレクトリは、`--backlog`（既定は `backlog`）で指定します。`config.yml` の `statuses`、`default_status`、`task_prefix` を読みます
- `--direction import|export` で、片方向だけにできます。除外した側の変更は「pending」として示し、書き込みません。`--resolve` も、除外した側には書き込みません
- `--resolve <タスク>=<側>` で、衝突をタスクごとにそろえます。タスクは、バンドルの中のパス（`tasks/design.md`）か、Backlog.mdのID（`back-7`。大文字と小文字は区別しない）で指定します。何回でも指定できますが、1つのタスクに指定できる側は1つです。パスは、`./` や先頭の `/`、バンドルのディレクトリ（`.adaptrace/tasks/design.md`）が付いていても読みます。全体の `--resolve adaptrace|backlog` と一緒に指定すると、タスクごとの指定が優先されます。Backlog.mdのタスクと対応付いていないタスクを指定したときは、断ります（終了コード1）。次の場合は、使い方の誤り（終了コード2）です。バンドルの文書もBacklog.mdのタスクも指さない値を指定したとき。同じタスクに、パスとIDなどで、別々の側を指定したとき。全体の指定に、両方の側を指定したとき

### 対応する項目

| Adaptrace | Backlog.md | 備考 |
| --- | --- | --- |
| `title` | `title` | |
| `work_state` | `status` | `In Progress` ⇔ `in_progress` のように、小文字にして空白などを `_` にした値で対応させる。Backlog.mdの `statuses` にない `work_state` は書き出さずに知らせる。`work_state` がなければ `default_status` |
| `tags` | `labels` | |
| `depends_on` のうち、Backlog.mdに対応するタスクを指すもの | `dependencies` | ほかの `depends_on`（要件や意思決定へのもの）は、Adaptrace側にだけ残す |
| 本文 | 本文 | そのまま |
| `backlog.id` | `id` | 対応づけ |
| `backlog.fields` | 上記以外のキー（`assignee`、`priority`、`milestone`、`created_date` など） | そのまま往復させる |
| `backlog.sync` | | 前回そろえたときの、共通の内容のハッシュ |
| `backlog.unmapped_dependencies` | `dependencies` のうち、Adaptraceに対応する文書がないもの | |

- 取り込んだタスクは `tasks/<id>.md`（例：`tasks/back-7.md`）に作ります。`created`、`modified`、`generated` は、`adaptrace/<バージョン>` と同期した日時にします
- 既存のタスクに取り込むときは、`modified` を同期した日時にします。`generated` は、題か本文が変わったときだけ進めます。進み具合（`work_state`）やタグだけの変更では、依存する文書が古くなりません（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）
- 題と本文が変わらず、`depends_on` だけが変わったときは、`link` と同じく記録します（[ADR-096](../../.adaptrace/decisions/adr-096-sync-dependency-import.md)）。依存元は見直しの対象になりません
  - 依存先を追加したとき：追加した依存先を `because` とする見直しの依頼を書きます。`by` は `adaptrace/<バージョン>` です。`generated` は進めません。追加と削除が両方あるときも同じです
  - 依存先を外しただけのとき：`modified` と `content_sha256` だけを更新します
  - 外した依存先についての見直しの依頼は、ほかの依存関係のキーがその文書を指していなければ削除します
  - 下書きのタスクでは、`generated` を進めます
  - `content_sha256` のないタスクは、取り込まずに理由を `errors` に示します。外すだけのときは、記録（`generated` か `verified`）のないタスクも同じです。`link` が断る場合と同じです
- 書き出したときと、対応づけを記録したときは、Adaptrace側の文書の `backlog.sync` が変わるので、`modified` だけを進めます
- 書き出した新しいタスクには、Backlog.mdのID（`task_prefix` と次の番号）を振り、`backlog/tasks/<id> - <title>.md` に作ります
- `updated_date` はBacklog.md側にだけ書き、比較する内容には含めません
- Backlog.md側に値がないとき、Adaptrace側で `null` と書いた `work_state`、`tags`、`depends_on` は、`null` のまま残します（ADR-063）。値を書いていないキー（`owner:` など）は、書き戻すときに消します。`null` と書くと、値がないと確認したものになるためです
- Backlog.mdのファイルでは、日付・数値・真偽値に見える文字列（`'2026-10-29T00:00:00Z'` など）を引用符で囲みます。Backlog.mdのYAMLパーサーが、日付型として読まないようにするためです
- 新しいIDは、`drafts/` と `archive/` にあるタスクのIDとも重ならない番号にします
- Backlog.mdの `id` は、文字・数字・`.`・`_`・`-` だけを受け付けます。ファイル名になるためです。それ以外の `id` のファイルは、読み込みのエラーとして知らせます。`task_prefix` が同じ条件に合わないときは、新しいタスクを書き出しません

### 変化の見分け方

両側の今の内容（上の表の項目）をそれぞれハッシュにして、`backlog.sync` と比較します。

| Adaptrace | Backlog.md | 結果 |
| --- | --- | --- |
| 変わっていない | 変わっていない | そろっている |
| 変わった | 変わっていない | Backlog.mdへ書き出す |
| 変わっていない | 変わった | Adaptraceへ取り込む |
| 変わった | 変わった | 衝突。上書きせずに知らせる。`--resolve adaptrace` か `--resolve backlog` でどちらかにそろえる。タスクごとに `--resolve <タスク>=<側>` でもそろえられる |

記録のない変更があるタスク（`content_sha256` と今の内容が違うタスク）には、内容を変える取り込みをしません（[ADR-087](../../.adaptrace/decisions/adr-087-sync-import-drift.md)）。取り込むと、その変更が `content_sha256` に入り、記録済みとして扱われるためです。

- `--resolve backlog` や `--resolve <タスク>=backlog` を付けても同じです
- そのタスクだけを同期から外し、理由を `errors` に示します。ほかのタスクは同期します
- 手の変更を元に戻すか、`stamp` や `review` で記録してから、もう一度 `sync` を実行します
- 文書の段階ではできない変更を含む取り込みは、そのタスクだけを外し、理由を `not imported: …` として `errors` に示します（[ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)）。中止したタスクの題や本文の変更などです。変わるキーごとに、`set`、`link`、`stamp` と同じ判定をします
- `work_state`、タグ、`backlog.fields` だけの取り込みは、内容を変えないので行います。`content_sha256` は変えません
- 取り込んだ後の内容が `content_sha256` と同じになる場合も行います。記録のない変更は残らないためです

両側の内容が同じで、`backlog.sync` だけがないときは、記録だけします。
`backlog.id` のタスクがBacklog.mdにないときは知らせ、作り直しも削除もしません。
そのタスクがBacklog.mdでアーカイブされている（`archive/tasks/` か `archive/drafts/` にある）ときは、`missing` ではなく `archived` として知らせます。どちらの側にも書き込みません。前回の同期の後にAdaptraceの文書が変わっていれば、`changed: true` を付けます。その変更は書き出されません。同じIDのタスクが `drafts/` にもあれば、`missing` です。
同じ `backlog.id` を持つTaskが2つ以上あるときは、どれも同期せずに知らせます。文書をコピーしたときに起きやすい状態です。

`--format json` の最上位の `statuses` は、Backlog.mdのステータスと、それに対応する `work_state` の一覧です（`{ "status": "In Progress", "work_state": "in_progress" }`。[ADR-122](../../.adaptrace/decisions/adr-122-cli-for-skill-calculations.md)）。`work_state` は、ステータスを小文字にし、文字と数字でない部分を `_` にした値です。対応しない `work_state`（`unmapped-state`）の項目の `linked` は、タスクに `backlog` のキーがあるか（Backlog.mdにすでにあるか）を示します。`false` のタスクは、`work_state` を対応する値に変えると、Backlog.mdに新しいタスクとして書き出します（`export-new`）。

衝突、見つからないタスク、対応しない `work_state`、重複した `backlog.id`、読めないBacklog.mdのファイル、未来の日時のため同期しなかったタスク、記録のない変更のため取り込まなかったタスク、記録がないため依存関係の変更を取り込まなかったタスク、段階のため取り込まなかったタスクのどれかがあると、終了コードは1です。`pending` と `archived` だけなら0です。

## カンバン（`adaptrace board [bundle]`）

`type: Task` の文書を `work_state` ごとの列に並べます。JSONの列のキーも `work_state` です。`--format` は `text`（既定）、`markdown`、`json` です。

- 列の順は、次のとおりです。Backlog.mdの `config.yml` があれば、`statuses` の順です。なければ `to_do`、`in_progress`、`done`、そのほかの `work_state`（名前順）、`work_state` なしの順です
- 終わっていないTaskを `depends_on` で待っている場合や、終わっていないTaskから `blocks` されている場合は、「waiting for」として示します。「終わった」は、`work_state` が完了の値で、下書きでないことです。完了の値は `stale` と同じで、`--done` で変えられます（「概念とコマンドの対応表」、[ADR-073](../../.adaptrace/decisions/adr-073-finished-states.md)）
- 中止したTask（`status: deprecated`）は表示せず、待ちの相手にもしません。中止したTaskに依存しているTaskは、待っていると示しません。廃止していない文書から中止したTaskへの依存関係（`depends_on` など）は、`health` が `deprecated-target` として示します。中止したTask自身に書いた `blocks` は、どのコマンドも示しません
- `--format markdown` では、パスをコード（`` `tasks/a.md` ``）で示します。バンドルからの相対リンクは、Issueなどに貼ると切れるためです。`--link-base <URL>` を付けると、表示名を `<URL>` とパスをつないだリンクにします（例：`--link-base https://github.com/<owner>/<repo>/blob/main/.adaptrace/`）

## 影響の判定（`adaptrace assess <文書>`）

変わった文書の直接の依存元（`depends_on`・`derived_from`・`satisfies`）と、その文書を `amends` で改めた文書ごとに、見直しが必要かを判定する材料を示します。LLMがあれば、判定と更新案も出します（[ADR-013](../../.adaptrace/decisions/adr-013-llm-assess.md)）。ファイルには書きません。

- 対象は、`impact` で `needs review` が付く直接の依存元と、変わった文書に対する見直しが要るかを判定できない直接の依存元です。`--all` を付けると、付かないものも含めます
- 間接の依存元は対象にしません。直接の依存元を更新してから、その文書について `assess` を実行します
- 依存元ごとに、依存先の差分を示します。比較するのは、その依存元を最後に変えたgitのコミットでの依存先と、今の作業ツリーの依存先です。依存元にコミットがないか、そのコミットに依存先がなければ、前の版は「不明」です
- 依存先が変わったかは、`stale` と同じく `dependency_versions` の版で判定します。gitの差分は、何が変わったかを示す材料にだけ使います（[ADR-101](../../.adaptrace/decisions/adr-101-assess-versions.md)）。版が変わっていて、依存元を最後に変えたコミットの依存先が、依存元が見直したときの版でなければ、前の版を「不明」とします。差分が変更の一部しか示さないか、何も示さないためです。依存先の変更と依存元の変更を、1つのコミットに入れた場合などです
- 依存元から見た依存先の今の状態を、`shown` のリストに示します。変わった文書を見ている依存先ごとに1つです。`target` は依存元が指す文書、`to` は行き着く文書、`standing` はその効力、`problem` は判定できない理由、`since` は前の見直しから変わった理由です。`standing` は `live`（有効）、`rejected`、`retired`、`null`（判定できない）のどれかです
- それらを置き換えた文書と、改めた文書は、`related` に示します。`path`、`relation`（`replaces` か `amends`）、相手の `of`、`standing` を持ちます。LLMに渡す指示と、MCPの `assess_context` には、有効な文書の内容だけを含めます
- 依存先が却下か廃止になっている依存元、依存先の効力を判定できない依存元、決定が競合していて行き着く文書が決まっていない依存元は、LLMに判定させません。競合は、`shown` の `competing`（`kind`、`of`、`candidates`）にも示します。人が判断する文書として、理由を `askPerson` に示します。前の見直しから何も変わっていない依存元（`unchanged`）は除きます。MCPの `assess_context` は、この依存元の本文を返しません。`askPerson` は終了コードを変えません
- JSONの各要素には、`impact` と同じ `to`、`version`、`reviewedVersion`、`since` を示します

### LLMによる判定

`--llm <コマンド>` か、環境変数 `ADAPTRACE_LLM` でコマンドを指定したときだけ、LLMに判定させます。

- コマンドはシェルで実行します。プロンプトを標準入力に渡し、標準出力からJSONを1つ読みます。前後の文章やコードフェンスは読み飛ばします
- `claude -p`、`ollama run <model>`、`llm` のように、標準入力からプロンプトを読んで答えを標準出力に書くコマンドなら使えます
- コマンドは、引数か環境変数からだけ受け取ります。バンドルやリポジトリの設定からは読みません
- 依存元ごとに1回ずつ呼びます。同時に呼ぶのは `--jobs <n>`（既定4）までで、`--jobs 1` なら1つずつです。`--timeout <秒>`（既定300）を過ぎたら打ち切ります。AdaptraceをCtrl-Cで止めると、実行中のコマンドも止めます
- 依存先の版が、依存元が最後に見直したときと同じで、見直しの依頼もなく、gitの差分も空のときは、LLMを呼ばずに `none` とします。見直す理由がないので、更新案は作りません。JSONの `unchanged` が `true` になります。`unchanged` は、`--llm` を付けないときも示します

答えの形：

```json
{ "verdict": "none" | "minor" | "major", "reason": "理由", "body": "新しい本文" | null }
```

| `verdict` | 意味 | 更新案 |
| --- | --- | --- |
| `none` | 今のままで正しい | `verified` を追加する案（見直した記録）。`generated` は変えない |
| `minor` | 言い回しや細部の修正 | `body` があれば、本文を置き換え、`verified` を追加する案。意味を変えないので、`generated` は変えない（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)） |
| `major` | 内容が成り立たなくなった | `body` があれば、本文を置き換え、`generated` を更新する案 |

どの案でも、`modified` を今の日時にします。
更新案は、MCPの提案のツールと同じ形（全文、差分、増える・減る問題）です。
`generated.by`、`verified.by`、`modified.by` は `--by`、`at` は今の日時です。LLMに判定させるとき（`--llm` か `ADAPTRACE_LLM`）は、`--by` が必須です。ないときは、使い方の誤り（終了コード2）です。
差分は `patch -p1 -d <バンドル>` で適用できます。
文書の段階ではできない更新案は作らず、`withheld` に理由を示します（[ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)）。確定した文書の本文を変える案などです。

`none` と `minor` の案は、`verified` を書くので、「`verified` を書く前の確認」を行います。判定した依存先のほかにも、文書より新しい依存先があれば、案を作らずに理由を示します。`minor` で `body` があれば、その本文も示します。エラーではないので、終了コードは変えません。JSONでは、各依存元の `withheld` に理由を返します（[ADR-072](../../.adaptrace/decisions/adr-072-link-and-settle.md)）。

答えが読めない、コマンドが失敗した、時間切れになった、未来の日時のため更新案を作れなかった依存元は、エラーとして示します。このとき終了コードは1です。それ以外は0です。`--format json` に対応します。

## 記録のないファイルの一覧（`adaptrace unrecorded [bundle]`）

どの文書の `resource` と `sources[].resource` からも指されていないファイルを一覧にします（[ADR-133](../../.adaptrace/decisions/adr-133-unrecorded-files.md)）。Markdown以外のファイルを対象の範囲に追加して、代わりの文書を作り忘れたときに気付けます。`stale` は指されているファイルの変更しか示さないためです。文書もファイルも書き込みません。

- 文書がファイルを指すかは、`stale` と同じ規則で決めます（上の「Markdown以外のファイル」）。`./` か `../` で始まる値と、`file:///` のURIだけが、ファイルを指します。`stale` が知らせるファイルは、下のパスの比べ方の制限を除き、この一覧に出ません
- SHA-256の記録（`resource_sha256`、`sha256`）の有無は問いません
- `status: deprecated` の文書が指すファイルも、指されているとみなします
- パスは、書いたままの文字列として比べます。シンボリックリンクは解決しません。文書が書いたパスと、走査で見つけたパスが同じときだけ、指されているとみなします。そのため、次のときは `stale` と食い違うことがあります。ディレクトリへのリンクを通して指したとき、macOSやWindowsで大文字と小文字やUnicodeの正規化の違う名前で指したときです
- シンボリックリンクのディレクトリには入りません。循環を避け、範囲の外を読まないためです。シンボリックリンクのファイルは、リンクのパスで1つのファイルとして扱います
- バンドルがシンボリックリンクであるか、その下にあって走査で届かないときは、バンドルの中を読みません。`unreadable` に `directory` として示します
- バンドルは、書いたままのパスで、ルートかその下になければなりません。そうでないときは、`bundle-outside-root`（`fix-command`）で断ります。ルートとバンドルは、同じリンクを通す書き方で渡します。相対パスは、システムが返す今のディレクトリ（リンクを解決したパス）から読みます。そのため、macOSで `cd /tmp/proj` の後に `--root /tmp/proj` と書くと、バンドルは `/private/tmp/proj/.adaptrace` になり、断ります。このときは `--root .` のように、相対パスで渡します。Windowsのドライブ文字は、大文字にそろえてから比べます
- ホームディレクトリかどうかの判定だけは、実体のパスで比べます。リンクを通して書いたホームディレクトリも断るためです。`HOME`、`USERPROFILE`、システムが返すホームディレクトリのどれと同じでも、ホームディレクトリとみなします。`HOME` が別の場所を指していても見逃さないよう、ホームディレクトリの置き場所もホームディレクトリとみなします。そのため、コンテナーの `/home/app` のように置き場所にあるプロジェクトも、`--root` がなければ断ります。MCPのツールでは一覧にできません。`/home` のように、ホームディレクトリを入れるディレクトリそのものも、ルートにせず、バンドルなら断ります。`/home/<名前>`（リンクの先の `/var/home` と `/usr/home` も）、`/Users/<名前>`、`C:\Users\<名前>`、WSLの `/mnt/c/Users/<名前>`、`/root` です。書いたままのパスと実体のパスの両方で判定します
- 対象の範囲のルートは、既定で次のように決めます。gitのコマンドは使わず、`.git` という名前のファイルかディレクトリがあるかだけを見ます。`--root <dir>` で変えられます
  - バンドルに `.git` があれば、バンドル自身です
  - バンドルの親のディレクトリに `.git` があれば、親です。ただし、親がホームディレクトリかファイルシステムのルートのときは、`.git` があってもバンドル自身です。dotfilesのリポジトリなどで、ホームディレクトリ全体を読まないためです
  - どちらにもなければ、バンドル自身です。境界の分からないディレクトリ（ホームディレクトリなど）を読まないためです。gitを使わずにバンドルの外のファイルも一覧にするときは、`--root` で指定します。人が読む形では、バンドルだけを見たことを示します
- 一覧の各パスは、ルートからの相対パスで、`/` で区切り、文字コード順に並べます

次のものは一覧から除きます。

- バンドルの中の `.md` ファイル（文書、`index.md`、`log.md`）、`adaptrace.yml`、`*.md.body`。バンドルの外の `.md` ファイルは除きません
- 名前が `.` で始まるファイルとディレクトリ、`node_modules` のディレクトリ。ただし、バンドルのディレクトリは除きません。バンドルが隠しディレクトリの下にあるときは、バンドルに至るディレクトリを通過するだけで、そこにあるほかのファイルは除きます
- 別のバンドルのディレクトリ（`adaptrace.yml` のあるディレクトリ）。下の階層も含めて除きます。バンドルの中に入れ子になったバンドルの文書は、`stale` と同じく、バンドルの文書として読みます
- バンドルを中に含む別のバンドル（ルートかバンドルに至るディレクトリに `adaptrace.yml` がある）は、中を走査します。そのバンドルの `.md` ファイル、`*.md.body`、`adaptrace.yml` だけを、別のバンドルとして除きます
- `.gitignore` に合うもの。対象の範囲の中で、走査で入るディレクトリの `.gitignore` を読みます。gitのコマンド、`.git/info/exclude`、`core.excludesFile` は使いません。gitが追跡しているファイルでも、`.gitignore` に合えば除きます
- `adaptrace.yml` の `unrecorded_exclude` に合うもの

`.gitignore` と `unrecorded_exclude` の書き方は、gitの `.gitignore` と同じです。`unrecorded_exclude` はYAMLのリストなので、`*`、`!`、`[`、`{`、`&` で始まるパターンは引用符で囲みます（`"*.log"`）。`#` で始まる名前は、単一引用符で囲んで `'\#notes.txt'` と書きます。二重引用符の中の `\#` は、YAMLとして読めません。空のパターンとコメントは、黙って無視せず、`invalid-config` で断ります。囲まずにYAMLとして読めないときは、この一覧だけを `invalid-config` で断ります。ほかのコマンドは止めません。

- 空行と `#` で始まる行は無視します。`\#` と `\!` で、`#` と `!` から始まる名前を書けます。行末の空白は除きます。バックスラッシュを前に付けた空白と、タブは残します
- `*` と `?` は `/` に合いません。`[...]` は1文字の範囲で、`[!...]` で否定できます。`[[:digit:]]` のようなPOSIXの文字クラスも、gitと同じくASCIIの範囲で読みます。gitの知らないクラスの名前は、読めないパターンです。範囲は、後ろの文字が `[` でもgitと同じく読み、逆順の範囲（`[z-a]`）は何にも合いません
- 名前の全体に当たる `**` は、任意の数のディレクトリです（先頭の `**/`、末尾の `/**`、途中の `/**/`）。それ以外の `**` は `*` と同じです
- 先頭か途中に `/` があるパターンは、`.gitignore` のあるディレクトリからの相対で照合します。ないパターンは、どの階層の名前にも合います。末尾の `/` は、ディレクトリだけに合います
- `!` で始まるパターンは、前のパターンで除いたものを戻します。最後に合ったパターンが決めます。下の階層の `.gitignore` は、上の階層より後に評価します。除いたディレクトリの中には入らないので、その中のファイルは戻せません
- `.gitignore` の読めない行（閉じていない `[`）は、gitと同じく何にも合いません
- `.gitignore` で除いたディレクトリの中の `.gitignore` は、バンドルに至るために入るときも読みません。バンドル自身の `.gitignore` も同じです。gitは除いたディレクトリの中を読まないためです。隠しディレクトリや `unrecorded_exclude` だけで除いたディレクトリの `.gitignore` は読みます
- パターンで除いたバンドルにも入りますが、中のファイルは、gitと同じく、そのファイル自身にパターンが合うかで判定します。`*` のように中のファイルにも合うパターンでは、バンドルの中のファイルも除きます。`/.adaptrace/` のようにディレクトリだけに合うパターンでは、中のファイルは除きません
- `unrecorded_exclude` は、対象の範囲のルートにある `.gitignore` と同じく照合し、`.gitignore` の後に評価します。`!` で `.gitignore` の除外は戻せません。基準はルートなので、`--root` を変えるとパターンの意味も変わります。ルートの既定（上）で一覧にする前提で書きます

```yaml
format: 2
unrecorded_exclude:
  - src/
  - "*.test.ts"
```

`--format json` では、次の形で返します。

```json
{
  "root": "/work/repo",
  "bundle": "/work/repo/.adaptrace",
  "files": ["pm/wbs.xlsx"],
  "unreadable": [{ "path": ".adaptrace/tasks/broken.md", "reason": "frontmatter" }],
  "excluded": { "bundle": 42, "otherBundles": 3, "hidden": 120, "gitignore": 3400, "config": 0 },
  "bundleOnly": false
}
```

- `unreadable` は、フロントマターを読めない文書（`frontmatter`）と、中を読めないディレクトリ（`directory`）です。空でないときは、一覧が不完全でありえます
- `bundleOnly` は、バンドルにもその親にも `.git` がなく、ルートがバンドルになったときに `true` です。バンドルの周りのファイルは見ていません。`--root` を渡したときは `false` です
- `excluded` は、除いたエントリの数を理由ごとに数えたものです。中に入らなかったディレクトリは1件と数え、その中は数えません
- 人が読む形では、ファイル、読めなかったもの、件数を示します。`unrecorded_exclude` がなく、20件以上のときは、`unrecorded_exclude` に書けることを案内します

終了コードは、一覧に何があっても0です。除く範囲が分からないときは、一覧を出さずに断り、1で終わります。`adaptrace.yml` がファイルとしてもYAMLのマッピングとしても読めないときと、`unrecorded_exclude` が読めないとき（リストでない、文字列でない要素、閉じていない `[`、キーが2回ある）は `invalid-config` です。メッセージに、何番目のパターンかを示します。`.gitignore` がUTF-8として読めないときは `unreadable-file` です。通常のファイルでない `.gitignore`（シンボリックリンク、ディレクトリ）は、gitの2.32以降と同じく読みません。バンドルがホームディレクトリかファイルシステムのルートで、`--root` がないときは、`root-too-wide`（`fix-command`）で断ります。読む範囲が広すぎて、何を一覧にするかが分からないためです。MCPのツールでは、常に断ることになります。`adaptrace.yml` がないときは、除くパターンがないとみなします。`format` が読めない値でも、`validate` と `stale` と同じく断りません。`format` がこのバージョンより新しいときは、ほかのコマンドと同じく `newer-format` で断ります（[ADR-141](../../.adaptrace/decisions/adr-141-refuse-newer-format.md)）。

## バンドルの作成（`adaptrace init [bundle]`）

新しいバンドルを作ります（[ADR-014](../../.adaptrace/decisions/adr-014-init.md)）。既定の場所は `.adaptrace` です。

- 次のファイルを作ります
  - ルートの `index.md`（`okf_version: "0.2"` と各ディレクトリへの目次）
  - `log.md`（今日の日付の見出し）
  - `adaptrace.yml`（このバージョンのデータ形式の版と、実行したマシンのタイムゾーンの `timezone`。マシンのタイムゾーンが分からなければ、`timezone` を書きません）
  - `requirements`・`decisions`・`tasks`・`risks`・`meetings`・`communications` の各ディレクトリの `index.md`
- すでにあるファイルは上書きせず、`exists` と示します。既存のバンドルがあり、`adaptrace.yml` がないときは、`adaptrace.yml` を作りません。ルートか、その下のディレクトリに、`README.md` 以外のMarkdownのファイルがあれば、既存のバンドルとみなします。文書が古い規則のままかもしれないためです。`adaptrace migrate` を案内します。足りないファイルだけを作るので、何度実行しても構いません
- `--title` で `index.md` の題を指定します。既定は、今のディレクトリの名前です
- 日付は、実行する環境のタイムゾーンでの今日です

## 議事録からの抽出（`adaptrace extract <議事録>`）

議事録で決まったこと、割り当てられた作業、要件、リスクを、新しい文書の案にします（[ADR-015](../../.adaptrace/decisions/adr-015-extract.md)）。

- LLMのコマンドは、`assess` と同じく `--llm` か `ADAPTRACE_LLM` で指定します。指定がなければ、使い方の誤り（終了コード2）です
- LLMには、議事録の全文と、バンドルにある文書の一覧（パス、型、題、`decision_state` か `work_state` の値）を渡します。既存の文書と同じものは作らず、リンクさせます
- 案の型は `Requirement`・`Acceptance`・`Decision`・`Task`・`Risk`・`Milestone` です。ほかの型は「Skipped」として示します
- 案はすべて `status: draft`、`derived_from: /<議事録>` で、`created`、`modified`、`generated` は `{ by: --by の値, at: 今 }` です。`owner`・`due`・`tags`・`depends_on`・`satisfies`・`blocks` は、LLMが返したものを使います。LLMが返した `state` は、案の型に合わせて `work_state` か `decision_state` に書きます。承認した決定の案は下書きなので、`validate` が `decision-state-mismatch` で警告します
- パスは `<型のフォルダ>/<id>.md` です（`requirements`、`acceptance`、`decisions`、`tasks`、`risks`、`milestones`）。`id` は、LLMが返す小文字の英数字とハイフンです。使えなければ `<議事録のファイル名>-<番号>` にします。同じパスがあれば `-2`、`-3` を付けます
- `id` が `index` や `log`（OKFの予約ファイルの名前）のときも、代わりの名前にします。同じパスがあるかは、大文字と小文字を区別せずに比較します
- 案どうしのリンクは、LLMの答えでは `#<id>` で書き、Adaptraceがパスに変換します。どの案の `id` でもなければ、そのリンクを外して「Links removed from drafts」に示します。その案がSkippedになった場合も同じです。同じ `id` が複数あれば、最初の案を指します
- 答えの形に合わない項目は、その項目だけを「Skipped」にします
- 案はまとめて検証し、存在しない依存先などを示します。既存の文書に出る問題（循環など）は、「New issues in existing documents」に示します
- 既定では表示するだけです。`--write` を付けると、案のファイルを作ります。既存のファイルは変更しません。作る直前に、案のどれかのファイルができていた場合は、どの案も作らずに「Not written」に示します。案どうしのリンクが、他人のファイルを指さないようにするためです。案によってバンドルに `validate` のエラーが出る場合も、どの案も作りません。`new` と同じです。`--format json` に対応します

LLMの答えの形：

```json
{ "documents": [ { "type": "Task", "id": "build-login", "title": "…", "body": "…", "state": "to_do", "owner": "tanaka", "due": "2026-12-15", "depends_on": ["/decisions/auth.md", "#auth-provider"] } ] }
```

次のどれかに当たるとき、終了コードは1です。LLMが失敗したか答えが読めないとき、案が `validate` のエラーを増やすとき、案どうしのリンクを外したとき、書けなかったファイルがあるときです。

## 変更の見積もり（`adaptrace estimate <文書>...`）

変更の起点となる文書（変える要件など）を渡すと、変更が届く範囲と、作業の手がかりをまとめます（[ADR-016](../../.adaptrace/decisions/adr-016-estimate.md)）。何も書き込みません。

- 届く文書は、`impact` と同じ向き（`depends_on`・`derived_from`・`satisfies` を逆に）にたどります。起点は深さ0で、複数の起点から届く文書は、近い方の深さにします。廃止した文書は、起点に渡した場合も含めず、「Left out as deprecated」（JSONでは `ignored`）に示します
- `--request <変更要求>` で、変更要求の文書を添えます。LLMに渡す材料と、出力の見出しに使います
- 起点の文書を渡さず `--request` だけを渡すと、その変更要求の `changes` を起点にします。`deprecated` の文書は、ほかの起点と同じく「Left out as deprecated」に示します
- 示すもの
  - 文書ごとの型、`work_state` か `decision_state`、`owner`、`due`、どこから届くか
  - 型ごとの数と、Taskの `work_state` ごとの数
  - 作り直しになるTask：終わったTask
  - 関わる人：`owner` の一覧（`owner` はリストでも構いません）
  - 期日に響くMilestone：届いたTaskが `blocks` しているか、届いたTaskに `depends_on` しているMilestoneと、その `due`。終わったMilestoneは除きます
- 「終わった」は `board` と同じです。`--done` で完了の値を変えられます。Backlog.mdの `config.yml` は、`--backlog`（既定は `backlog`）から読みます
- `--format` は `text`（既定）、`markdown`、`json` です。`markdown` での文書の示し方は `board` と同じで、`--link-base` でリンクにします
- `--order review` で、更新と見直しの順番に並べます。考え方は `impact` と同じです。起点もステップに含めます。起点が別の起点から届く場合は、その起点の後になります。`text` と `markdown` では、ステップを示します

### LLMによる目安

`--llm <コマンド>` か `ADAPTRACE_LLM` を指定すると、届く文書（起点を含む）ごとに、LLMに見積もらせます。

```json
{ "size": "none" | "small" | "medium" | "large", "hours": 6 | null, "work": "やること", "reason": "理由" }
```

- LLMには、変更要求、起点の文書の全文、その文書の全文、起点からの経路を渡します。経路には、作り直しになるTaskかどうかも含めます
- `hours` は、その文書自身の作業にかかる人時です。Taskなら実装の作業です。依存先の作業を重ねて数えないよう、プロンプトで指示します
- LLMは、`--jobs`（既定4）まで並行して呼びます
- 規模ごとの数と、工数の合計（小数第2位まで）を示します。`hours` のない文書（`none` を除く）と、答えが得られなかった文書は、「見積もりなし」として数えます
- LLMの目安であり、見積書ではありません。出力にもそう書きます

答えが得られなかった文書があれば、終了コードは1です。

## 見直しの状況（`adaptrace progress <変更要求>`）

変更要求1件について、影響範囲の文書をどこまで見直したかを示します（[ADR-018](../../.adaptrace/decisions/adr-018-progress.md)）。何も書き込みません。

- 影響範囲は、`impact <変更要求>` と同じです。変更要求から `depends_on`・`derived_from`・`satisfies` を逆にたどります
- 変更要求を直接指す文書を「起点」とします。起点は、変更要求を受け付けた日時（基準日時）より古くなければ、更新したものとみなします
- 基準日時は、変更要求の `received_at` です。変更要求を作るときに書いてください。`received_at` がなければ、変更要求の最終更新を使います。この場合、変更要求の内容を変えて `generated.at` を進めると、起点が `to review` に戻ります。`work_state` や `decision_state` だけの変更では、`generated` は進みません（「内容の変更」）
- `received_at` の形式が正しくないときは、`validate` が警告します。`progress` は出力に警告を出し、変更要求の最終更新を基準日時にします。基準日時が分からないときは、そう示し、起点を基準日時と比べません
- 基準日時は、出力の先頭に示します。JSONでは `baseline` で、`source` は `received_at`、`generated.at`、`timestamp`、`verified.at` のどれかです
- JSONでは、各文書の状況を `review`（`reviewed`、`to-review`、`waiting`）に示します。`status` はライフサイクルのキーなので使いません（[ADR-008](../../.adaptrace/decisions/adr-008-okf-alignment.md)）。`to-review` の文書では、見直した後に変わった依存先を `changed` に示します。起点が変更要求より古いときは、変更要求も示します
- どの文書も、変更要求と、影響範囲にある直接の依存先を、`dependency_versions` で比べます（上の「依存先の見直しの記録」）。変更要求の意味を変えるか、変更要求を廃止すると、起点は `to review` に戻ります。起点は、基準日時とも比べます。影響範囲の外の依存先による古さは、`stale` で確認します
- 廃止した文書は列挙せず、見直しも待ちません。廃止した文書だけを経由して届く文書は、廃止した文書を見直した後に見え方が変わっていなければ `reviewed` です。影響範囲の文書がすべて廃止のときは、そう示します
- 見直したかを判定できない文書は `to-review` とし、`unknown` に `path` と `reason` で示します
- 循環依存がある場合、循環を1つの単位として判定します。循環の中の文書は同じステップになり、互いには比べません。それぞれ、循環の全員が持つ循環の外の依存先と比べます。循環の中に起点があれば、全員を基準日時とも比べます。循環の中に `reviewed` でない文書があるあいだは、ほかの文書も `waiting` にします。循環依存は `validate` のエラーです
- 見直した結果、変更が要らなかった文書は、`verified` を更新すると `reviewed` になります。`generated` は変えないので、下流の文書は古くなりません（[ADR-020](../../.adaptrace/decisions/adr-020-verified-review.md)）
- 変更要求が届く文書か、それらが `supersedes` で置き換えた文書を `because` とする見直しの依頼（`review_requested`）が残る文書は、`reviewed` になりません。`because` がない依頼と、`because` の文書がもうない依頼も数えます。ほかの文書についての依頼は、その文書の見直しで扱うので数えません。`verified` や `generated` が新しくても同じです。項目を削除すると、依頼は済みます（[ADR-067](../../.adaptrace/decisions/adr-067-review-request-removal.md)）。出力には「a review request left (review_requested)」と示し、JSONでは `requested` が `true` です。`impact` の `needsReview` も、`because` が変更された文書かそれが置き換えた文書の依頼、`because` がない依頼、`because` の文書がもうない依頼が残るときは `true` です
- 下書きの文書は、日時にかかわらず `reviewed` にしません。承認されていないためです（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）。`meeting --write` の下書きなどです。`to review` として「a draft」と示します。JSONでは `draft` が `true` です
- 下書きを待つ文書は、`waiting` のまま残ります。`waiting` の相手をたどって下書きに行き着く文書は、「waits for a draft」と示します。JSONでは `waitsForDraft` が `true` です。その下書きが承認されるか廃止されるまで、見直せません。下書きと、それを待つ文書があるときは、その件数を最後に別の行で示します。JSONでは常に `drafts` と `waitingForDrafts` を返します
- 終了コードは、すべて `reviewed` なら0、そうでなければ1です。影響範囲が空のときも0です
- 変更要求の型は検査しません。どの文書でも指定できます
- `--format` は `text`（既定）、`markdown`、`json` です。`markdown` での文書の示し方は `board` と同じで、`--link-base` でリンクにします

## 一覧（`adaptrace list [bundle]`）

文書を1行1件の表にします（[ADR-019](../../.adaptrace/decisions/adr-019-list.md)）。変更ログやリスク登録簿を、定例の資料に貼るためのものです。何も書き込みません。

- 絞り込みは `--type`、`--work-state`、`--decision-state`、`--status` です。どれも、書かれた値との完全一致です。MCPの `list_documents` と同じです。文字列の値だけが一致します。`work_state: 2` のように数として書いた値は、`--work-state 2` に一致しません。引用符で囲んで `work_state: "2"` と書いてください。v3.xの `--state` は使い方の誤りとし、2つのオプションを案内します（[ADR-136](../../.adaptrace/decisions/adr-136-records-and-analysis.md)）。`--status` は `draft`、`stable`、`deprecated` のどれかです
- 一覧のためのオプション（`--type`、`--work-state`、`--decision-state`、`--status`、`--columns`、`--sort`）は、ほかのコマンドでは使えません。ただし、`--type` は `coverage`（要件の型）と `new`（新しい文書の型）でも使えます
- 廃止した文書は、既定で除きます。`--status` を指定したときは、書かれた `status` がその値の文書だけを示します
- 先頭の列は、文書（パスと表示名）です
- 既定の列は `type`、`work_state`、`decision_state`、`owner`、`due`、`updated` です。`--columns` を指定せずに `--type` で絞り込んだときは、`type` の列を省きます
- `--columns` に、列にするキーをカンマ区切りで指定します。例：`--columns work_state,probability,impact,owner`
  - `generated.by` のように `.` で区切ると、入れ子のキーを読みます。文書に書かれたキーだけを読みます
  - `updated` は、フロントマターのキーではなく最終更新（[最終更新](#最終更新)）です
  - リストの値は「, 」でつなぎます。ほかのオブジェクトはJSONで示します。値がなければ空にします
  - 値は、YAMLとして読んだ値を示します。数は正規化されます（`1.10` は `1.1`、`007` は `7`）。書いたとおりに示すには、引用符で囲みます
  - 同じ列を2回指定したり、`path` や `title` を指定したりすると、エラーになります
- 並び順は、既定でパスの順です。`--sort <列>` で、その列の値の順にします。数、日時、そのほかの文字列、空の値の順にまとめ、それぞれの中で比べます。日時は、UTCオフセット付きの日時と日付だけの値（`2026-12-15`）です。オフセットにかかわらず時刻で比べ、日付だけの値はその日のUTCの0時として比べます。`2026-02-30` のように存在しない日付は、文字列として扱います。文字列とパスは、実行環境のロケールによらず、コードポイントの順に比べます。同じ値の中はパスの順です。`--sort path` と `--sort title` は、表示しているパスと表示名の順です。どの文書にも値がないキーで並べると、標準エラーに警告を出します
- `--format` は `text`（既定）、`markdown`、`csv`、`json` です
  - `text` は、列をそろえた表です。全角文字と、絵文字として表示される文字は、2文字分の幅で数えます。改行、タブ、制御文字は空白にします。該当する文書がないときは `No documents.` と示します（`markdown` も同じです）
  - `markdown` での文書の示し方は `board` と同じで、`--link-base` でリンクにします
  - `csv` は、RFC 4180に従います。先頭の行は `path,title,` と列の名前です。行の区切りはCRLFです。日本語版のExcelで文字化けしないよう、先頭にBOMを付けます。`=`、`+`、`-`、`@` で始まる値は、表計算ソフトが数式として実行しないよう、先頭に `'` を付けます。数として読める値（`-3` など）には付けません
  - `json` は `{ "columns": [...], "documents": [{ "path", "title", "values": { 列: 値 } }] }` です

## 今日の日付（`adaptrace today [bundle]`）

今日の日付を、`adaptrace.yml` の `timezone` で `YYYY-MM-DD` の形で出力します（[ADR-114](../../.adaptrace/decisions/adr-114-today.md)）。skillが、`log.md` の日付の見出しや期日の判断に使う日付を、CLIが日時を書くときと同じ方法で求めるためのものです。何も書き込みません。

```bash
adaptrace today                          # adaptrace.yml の timezone で
adaptrace today --timezone Asia/Tokyo    # timezone がないバンドルで、利用者に確認したタイムゾーンで
```

- `--timezone <名前>` を付けると、`adaptrace.yml` の代わりに、そのタイムゾーンを使います。値の決まりは `adaptrace.yml` の `timezone` と同じです。決まりに合わない値は、使い方の誤りです
- `--timezone` がなく、`adaptrace.yml` に `timezone` もなければ断ります（`no-timezone`、対処の種類は `ask-person`）。実行環境の時計のタイムゾーンでは決めません。利用者のタイムゾーンと違うことがあるためです。`adaptrace.yml` がないバンドルと、古いデータ形式のバンドルでも、移行を求めません。新しいデータ形式のバンドルは `newer-format` で断ります
- `--format` は `text`（既定）と `json` です。`json` は `{ "date", "timezone", "offset", "source" }` です。`offset` は `+09:00` の形で、`UTC` では `Z` です。`source` は `adaptrace.yml` か `--timezone` です

## 作業の初めの確認（`adaptrace info [bundle]`）

skillが作業の初めに確認することを、1回の実行で出力します（[ADR-115](../../.adaptrace/decisions/adr-115-info.md)）。何も書き込まず、断りません。終了コードは、使い方の誤りでなければ0です。

```bash
adaptrace info --format json
```

`--timezone <名前>` は、`adaptrace.yml` に `timezone` がないときに、`today` を出すタイムゾーンです（[ADR-118](../../.adaptrace/decisions/adr-118-config.md)）。`adaptrace.yml` に `timezone` があれば、そちらを使います。`bundle.timezone` は `adaptrace.yml` の値のままです。

`--format` は `text`（既定）と `json` です。`json` は次の形です。

- `version`：Adaptraceの版
- `features`：skillが頼る機能の名前の一覧。skillは、必要な名前がなければ作業を中止する。機能を加えるときに名前を加え、機能がある限り名前を外さない。今の名前は `body`（ADR-119）、`body-file`（ADR-111）、`config`（ADR-118）、`decide`（ADR-136）、`dedupe`（ADR-113）、`expect-sha256`（ADR-130）、`finalize`（`new --finalize` を含む。ADR-138）、`index`（ADR-120）、`info`（ADR-115）、`issue-records`（ADR-130）、`log`（ADR-116）、`new-at`（ADR-110）、`new-files`（ADR-122）、`refused-json`（ADR-107）、`revoke`（ADR-138）、`show`、`split-state`（`work_state` と `decision_state`。ADR-136）、`sync-statuses`（ADR-122）、`timezone`（ADR-112）、`today`（ADR-114）、`unrecorded`
- `bundle`：`--bundle`（既定 `.adaptrace`）のバンドル
  - `root`、`found`（ディレクトリがあるか）
  - `config`：`adaptrace.yml` の状態。`ok`、`missing`（ない）、`older`（古いデータ形式）、`newer`（新しいデータ形式）、`invalid`（読めない）のどれか
  - `migrated`：このバージョンのデータ形式に移行済みか。`config` が `ok` のときだけ `true`
  - `format`、`timezone`（なければ `null`）。`timezone` は、古いデータ形式の `adaptrace.yml` でも、書いてあれば示す
  - `today`：`adaptrace today` と同じ今日の日付。`timezone` がなければ、`--timezone` の名前で出す。どちらもなければ `null`
  - `migrate`：`config` が `missing` か `older` なら、移行のコマンド。ほかは `null`
  - `message`：`config` が `invalid` なら、その理由。ほかは `null`
- `candidates`：作業ディレクトリから2階層下までで、`adaptrace.yml` のあるディレクトリの一覧。作業ディレクトリからのパスで、自身は `.` です。`.git` と `node_modules` の中は探しません。ほかのコマンドの既定の場所は変えません

## `log.md` への1行の追加（`adaptrace log [bundle]`）

`log.md` の今日の見出しに、1行を追加します（[ADR-116](../../.adaptrace/decisions/adr-116-log.md)）。見出しと行の位置、今日の日付をCLIが決めます。既定はプレビューで、`--write` で書き込みます。

```bash
adaptrace log --label Update --message "[要件A](/requirements/a.md) を更新した" --write
```

- `--label`：英字だけの1語（`Creation`、`Update` など）。一覧は決めていません
- `--message`：空でない1行。改行を含むと使い方の誤りです。リンクの形は検査しません。リンクの確認は `validate` が行います
- 今日の日付は `adaptrace today` と同じです。`--timezone` か `adaptrace.yml` の `timezone` を使います。どちらもなければ `no-timezone` で断ります
- 今日の見出しがあれば、その直下、既存の行より上に `* **<ラベル>**: <説明>` を書きます。なければ、今日より古い日付の見出しのうち一番上のものの上に見出しを作ります。古い見出しがなければ、ファイルの末尾に作ります。コードブロックの中の見出しは数えません
- `log.md` がなければ、`init` と同じ題 `# Log` で作ります
- 同じ見出しに同じ行がすでにあれば、書き込みません。`duplicate` が `true` になり、終了コードは0です
- 移行前のバンドルでは断ります（`no-config`、`older-format`）。書き込む直前に、読んだときから `log.md` が変わっていないかを確認します（ADR-105）
- `log.md` はフロントマターのない予約ファイルなので、`generated` などの記録は書きません
- `--format` は `text`（既定）と `json` です。`json` は `path`、`date`、`line`、`newFile`、`newHeading`、`duplicate`、`written` を持ちます

## 本文の書き出し（`adaptrace body <文書>`）

文書の本文だけを出力します（[ADR-119](../../.adaptrace/decisions/adr-119-body.md)）。`--write` を付けると、文書の隣の `<文書>.md.body` に書きます。`review` と `stamp` の `--body-file` に渡す本文を、書き写さずに用意するためです。

```bash
adaptrace body requirements/a.md --write   # .adaptrace/requirements/a.md.body を書く
# .body の必要な箇所だけを変更する
adaptrace review requirements/a.md --body-file .adaptrace/requirements/a.md.body --by human:sato
```

- 本文は、フロントマターを閉じる `---` の次の行からです。フロントマターの直後の空行1行は含めません。改行はLFにそろえ、BOMは除きます
- 書き出した本文をそのまま `--body-file` で渡すと、文書は変わりません。本文のない文書では、空の `.body` を書きます。空の本文は `--body-file` が断るので、本文を書いてから渡します
- 本文が `---` の行で始まる文書では、`--write` を断ります（`unsafe-edit`）。`--body-file` がフロントマターと読んで断るためです。本文は人が変更します
- `.body` がすでにあれば、上書きせずに断ります（`body-exists`、対処の種類は `ask-person`）。まだ渡していない本文が入っているかもしれないためです
- 移行前のバンドルでも書き出せます。`.body` は文書ではないので、記録は書きません
- `--format` は `text`（既定）と `json` です。`text` は、`--write` がなければ本文そのものを、あれば書いたファイルを示します。`json` は `path`、`file`、`body`、`written` を持ちます

## 目次の行（`adaptrace index <文書>...`）

文書ごとに、そのディレクトリの `index.md` に、文書へのリンクの1行を加えます（[ADR-120](../../.adaptrace/decisions/adr-120-index.md)）。既定はプレビューで、差分を示します。`--write` で書き込みます。

```bash
adaptrace index tasks/csv-columns.md --write
adaptrace index --remove meetings/2026-12-01-weekly.md --write
```

- 行の形は `* [<title>](<ファイル名>)` です。`title` がなければ、ファイル名から `.md` を除いたものにします。表示名の `[`、`]`、`\`、`` ` ``、`<` はエスケープし、ファイル名の空白、括弧、`%`、`<`、`>`、`#`、`?`、`\`、`&`、`` ` `` はエンコードします。最初の `/` より前に `:` があるファイル名には、`./` を付けます。URLのスキームと読まれないためです。リンクは、`validate` と同じく、フロントマターを除いた本文から読みます
- 行は、ファイルの末尾に加えます。最後のブロックが記号（`*`、`-`、`+`）の一覧なら、その一覧と同じ記号で続けます。入れ子の一覧の記号は使いません。そうでなければ空行を挟みます。改行の形（CRLF）は保ちます
- 同じ文書へのリンクがすでにあれば、加えません。リンクの書き方（`./`、バンドル絶対パス）は問いません。リンクは `validate` と同じく読みます。コードブロック、インラインコード、画像のリンクは数えません。何も変えないときも、終了コードは0です
- 書く前に、変えた後の `index.md` を読み直します。加えたリンクと削除したリンクのほかに、読めるリンクが変わるときは断ります（`unsafe-edit`）。削除した項目と加えた項目のほかに、構造が変わるときも断ります。たとえば、リストの項目が段落の文になる場合、段落が見出しになる場合、2つの一覧が1つにつながる場合、項目の間の空行の有無が変わる場合です。番号付きの一覧の最初の項目を削除しても、残りの番号は付け直しません（`2.` から始まります）。たとえば、閉じていないコードブロックやHTMLのコメントの後に加えた行は、リンクとして読めません。削除する行に、ほかのパスへのリンクもある場合も断ります。リンクを含むリスト項目が2行以上ある場合も断ります。例は、次の行に続くリンクや、説明の行のあるリスト項目です。リストの外のリンクは、それを含む段落が1行のときだけ削除します。見出し、表の行、引用の中のリンクや、リストの記号のない連続した行のリンクは断ります。見出しを削除すると、その下の文が前の見出しの一部になるためです。人がファイルを直してから、実行し直します。読む `index.md` がUTF-8でない場合も断ります（`unsafe-edit`）
- `index.md` がなければ、`# <見出し>` で作り、親のディレクトリにある `index.md` の末尾に、リンクを加えます。親の `index.md` にディレクトリへのリンク（`[Meetings](meetings/)`）があれば、新しく加えません。見出しは、`init` が作るディレクトリならその名前（`Requirements` など）です。ほかのディレクトリでは `--heading <見出し>` で渡します。ないと使い方の誤りです。`--heading` を指定すると、`init` が作るディレクトリでも、その見出しを使います（日本語の見出しなど）。`--heading` を指定した実行で、新しい `index.md` が2つ以上できるときは、使い方の誤りです。親の `index.md` もなければ断ります（`no-parent-index`）。ルートの `index.md` がないときも、作らずに断ります。ルートの `index.md` は `init` が作ります
- `--remove <パス>` は、パスを名前のまま読みます。`#`、`?`、`%` も名前の一部です。そのパスのディレクトリの `index.md` から、そのパスへのリンクを含む行を削除します。文書がもうなくても使えます。何度でも指定できます
- 移行前のバンドルでは断ります（`no-config`、`older-format`）。書き込む直前に、読んだときから `index.md` が変わっていないかを確認します（ADR-105）。書き込みに失敗したら、それまでに書いたファイルを元に戻します
- `--format` は `text`（既定）と `json` です。`json` は `files`（`path`、`newFile`、`diff`）、`present`（すでにリンクのあった文書）、`absent`（`--remove` で、リンクがなかったパス）、`written` を持ちます

## `adaptrace.yml` のタイムゾーンの変更（`adaptrace config [bundle]`）

`adaptrace.yml` の `timezone` を書くか、削除します（[ADR-118](../../.adaptrace/decisions/adr-118-config.md)）。既定はプレビューで、差分を示します。`--write` で書き込みます。

```bash
adaptrace config --set timezone=Asia/Tokyo --write
adaptrace config --unset timezone --write
```

- 書けるキーは `timezone` だけです。`format` は `migrate` が書きます。ほかのキーと、`--set` と `--unset` を合わせて2つ以上渡すのは、使い方の誤りです
- 名前は `today` と同じく、IANAの名前（`Asia/Tokyo` など）か `UTC` だけを受け付けます。オフセット（`+09:00`）と略称（`JST`）は使い方の誤りです
- 既存の `timezone` の行は、値（空、`null`、`~` を含む）や引用符の形にかかわらず置き換えます。キーの下の字下げした行も含めます。なければ、`format` の行の直後に、`init` と同じコメントと一緒に追加します。キーが2つになることはありません
- `--unset` では、その行と、直前にある `init` と `config` のコメントを削除します
- 書いた結果を読み直し、指定した値として読めなければ断ります（`invalid-config`）。同じ値なら書き込まず、`changed` が `false` になります。終了コードは0です
- 移行前のバンドルでは断ります（`no-config`、`older-format`）。書き込む直前に、読んだときから `adaptrace.yml` が変わっていないかを確認します（ADR-105）
- `--format` は `text`（既定）と `json` です。`json` は `path`、`key`、`before`、`after`、`changed`、`diff`、`written` を持ちます

## 重なる変更要求（`adaptrace conflicts [bundle]`）

未決の変更要求のうち、影響範囲が重なる組を示します（[ADR-023](../../.adaptrace/decisions/adr-023-changes-key.md)）。重なる変更要求は、互いに矛盾しているかもしれません。どちらかを決める前に、まとめて協議します。何も書き込みません。終了コードは0です。

- 変更要求が変える文書（起点）は、`changes` で指します。承認したら、これまでどおり起点の文書の `derived_from` に変更要求を追加します
- 未決の変更要求は、`changes` を持ち、廃止しておらず、`decision_state` が決着した値でない文書です。型は見ません
- 決着した値は、既定で、承認、却下、保留のどれかを示す値です。`accepted`、`approved`、`rejected`、`deferred` と、`adaptrace.yml` の `decision_states` に書いた値です。大文字と小文字は区別しません。`--settled <値,...>` を渡すと、その値だけを決着した値とします
- `work_state` は見ません。完了した変更要求でも、`decision_state` がなければ未決として示します
- 影響範囲は、起点と、起点から `impact` と同じ向きにたどって届く文書です。廃止した文書は含めません
- 組ごとに、両方が変える文書（`sharedTargets`）と、両方が届く文書（`overlap`）、その型ごとの数（`byType`）を示します。同じ起点を持つ組を先に並べ、その中では重なりの大きい組から並べます
- `changes` を持たないか、`changes` の文書がすべて廃止された未決の変更要求は、比べられなかった変更要求として示します（JSONでは `unlinked`）。`changes: null` と書いた変更要求は、既存の文書を変えないと記録したもの（新しい機能など）です。起点がなく比べられませんが、リンクの不足ではないので、別に示します（JSONでは `noChanges`。[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）
- `--format` は `text`（既定）、`markdown`、`json` です。`markdown` での文書の示し方は `board` と同じで、`--link-base` でリンクにします

### LLMによる判定

`--llm <コマンド>` か `ADAPTRACE_LLM` を指定すると、重なる組ごとに、2つの変更要求が両立できるかをLLMに判定させます（[ADR-024](../../.adaptrace/decisions/adr-024-conflicts-llm.md)）。

```json
{ "verdict": "conflict" | "duplicate" | "compatible" | "unclear", "reason": "理由", "decide": ["協議で決めるべき点"] }
```

- `conflict` は両立できない、`duplicate` は同じことを求めている、`compatible` は両立できる、`unclear` は文書だけでは判断できない、です
- LLMには、2つの変更要求の全文と、両方が変える文書の全文を渡します。両方が変える文書がない組では、それぞれが変える文書の全文を渡します。それぞれが変えるほかの文書と、両方が届くそのほかの文書は、パスと表示名だけです
- 組ごとに判定、理由、決めるべき点を示し、最後に判定ごとの数を示します。`markdown` では、LLMの答えをエスケープし、URLはコードとして示します。JSONでは、各組に `judgment`（失敗したときは `null` と `error`）が付きます
- LLMが失敗したか、答えが読めない組があると、終了コードは1です
- `--jobs` と `--timeout` は、`assess` と同じです
- LLMの判定は、協議の材料です。決定ではありません。何も書き込みません

## 要件の充足（`adaptrace coverage [bundle]`）

要件ごとに、満たす文書（`satisfies` で要件を指す文書）と、その進み具合を示します（[ADR-040](../../.adaptrace/decisions/adr-040-coverage.md)）。要求事項トレーサビリティ・マトリックスに当たる表を、依存関係から計算します。何も書き込みません。終了コードは0です。

| 状況 | 内容 |
| --- | --- |
| `uncovered` | 数える文書のうち、要件を `satisfies` で指すものがない |
| `open` | 数える文書のうち、終わっていないものか、下書きのものがある |
| `covered` | それ以外 |

JSONでは、要件ごとの状況を `coverage` に、状況ごとの件数を `counts` に示します。`status` はライフサイクルのキーなので使いません（[ADR-008](../../.adaptrace/decisions/adr-008-okf-alignment.md)）。

- 要件は、`type: Requirement` の文書です。`--type` で別の型にできます。`Task` と `Milestone` は作業なので、要件の型にはできません。廃止した要件と、廃止した満たす文書は含めません。却下した決定も、満たす文書に含めません（[ADR-136](../../.adaptrace/decisions/adr-136-records-and-analysis.md)）
- 満たす文書が終わったかは、型で決めます。JSONでは `done` です
  - Task：`work_state` が完了の値なら、終わったとみなします。既定は `done`、`closed`、`implemented` で、`stale` と同じです（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）。値は `--done` で変えられます。カンマ区切りで複数の値を指定できます。大文字と小文字は区別しません。Backlog.mdの `config.yml` の扱いも `stale` と同じです（[ADR-073](../../.adaptrace/decisions/adr-073-finished-states.md)）
  - 要件の型の文書：その要件が `covered` なら、終わったとみなします。JSONの `coverage` に、その要件の状況を示します
  - Milestone：Taskと同じく、`work_state` が完了の値なら終わったとみなします。マイルストーンの範囲の作業から判断はしません。リリースが終わったら、Milestoneの `work_state` を終わった値にしてください
  - それ以外（Decisionなど）：あれば満たしているとみなします。`done` は `null` です
  - 段階を判定できない文書は、廃止しているかもしれないので、終わっていないとみなします（[ADR-145](../../.adaptrace/decisions/adr-145-copy-out-of-place.md)）
  - 下書きの文書は、型にかかわらず、終わっていないとみなします。承認されていないためです（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）。`extract` が作った判断の案などです。下書きだけが満たす要件は、`uncovered` ではなく `open` になり、承認を待つ文書があることが分かります。範囲の作業の一覧（`scope`）でも、終わっていないとみなします。JSONの `draft` が `true` で、出力では `draft` と示します。更新を続ける型の下書きは、承認したら `status` を外し、採用しないなら `status: deprecated` にします
- `--milestone <文書>` を付けると、マイルストーンの範囲だけを示します。文書は、廃止していない `type: Milestone` の文書です
  - 範囲は、マイルストーンが待っている文書（`depends_on` と `blocks`）から始めて、近い順にたどります。向きは `board` と同じです
  - TaskとMilestoneからは、それが待っている文書をたどります。待っているMilestone（前のリリースなど）も、その先までたどります。要件からは、それを満たすTaskと要件をたどります。ただし、ほかのMilestoneが直接待っているTaskは、そのリリースの作業なので、たどりません
  - それ以外の文書（判断など）は範囲に入りますが、その先はたどりません。廃止した文書は範囲に含めず、その先もたどりません
  - 示す要件は、範囲の要件と、範囲のTaskとMilestoneが `satisfies` で満たす要件です。マイルストーン自身が満たす要件も含みます
  - マイルストーンが待っている要件（範囲の要件）は、満たす文書をすべて数えます。その要件を、どのリリースの作業かにかかわらず、すべて終える必要があるためです。範囲の作業が満たすので示す要件は、範囲のTaskとMilestone（マイルストーン自身を含む）だけを数えます。それ以外のTaskとMilestoneは、別のリリースの作業とみなし、数えません。JSONの `counted` は、その要件に対して数えたかどうかです。示す要件は、範囲の中の作業だけで状況を決めます。示さない要件が、示す要件を満たしている場合は、その要件の作業をすべて数えて、`covered` かどうかを決めます
- `--milestone` のときは、範囲の文書を近い順に示します（JSONでは `scope`）。担当者（`owner`）と期日（`due`）を示します。終わっていないTaskかMilestoneの期日がマイルストーンの `due` より後なら、`late` が `true` です。`done` を持つのはTaskとMilestoneです。`text` と `markdown` では、TaskとMilestoneを示します
- JSONの最上位の `done` はMilestoneの完了の値、`doneTasks` はTaskの完了の値です。Backlog.mdの `config.yml` で、2つが違うことがあります。`doneTasks` には、最後のステータスが、`sync` と同じ規則で変換した値と、名前そのままの値が、どちらも入ります（[ADR-073](../../.adaptrace/decisions/adr-073-finished-states.md)、[ADR-074](../../.adaptrace/decisions/adr-074-done-middle-statuses.md)）
- `--format` は `text`（既定）、`markdown`、`json` です。`markdown` での文書の示し方は `board` と同じで、`--link-base` でリンクにします

## 協議の会議の準備（`adaptrace meeting <変更要求>...`）

まとめて協議する変更要求について、会議の準備の材料を示します（[ADR-025](../../.adaptrace/decisions/adr-025-meeting.md)）。日程調整と招待の送信はしません。連絡先は扱わず、名前と役割だけを示します。

- `--audience internal`（既定）は社内の会議、`--audience customer` は顧客との会議です。まず社内で方針を決め、次に顧客と相談する、という2段階を想定しています
- 社内か顧客かは、ステークホルダーの文書の `side`（`internal` か `customer`）だけで決めます。`owner` と `requested_by` に、その文書のパスを `/` から書きます（`/stakeholders/a-corp.md` など）
  - 名前だけの値は、廃止していないステークホルダーの文書に、同じ表示名の文書が1つだけあれば、その文書として扱います。`side` のないステークホルダーの文書も数えます
  - パスで指したステークホルダーの文書が廃止されていれば、その `side` は使いません。パスで指した文書がステークホルダーの文書でない場合（型が `Stakeholder` でなく、`side` もない場合）は、見つからないパスと同じに扱います
  - それ以外は、すべて `unknown` です。名前だけの値、文書が見つからないパス、`/` で始まらないパス、`side` のない文書、`side` が `internal` と `customer` 以外の文書が該当します。`side` は大文字と小文字を区別しません
  - 規則を厳しくしているのは、入力の誤りや同名の別人で、顧客を社内の会議に呼ばないためです
- 参加者の候補は、変更要求が届く文書の `owner` と、変更要求の `requested_by` です。それぞれの役割（どの文書の担当か、どの要求を出したか、ステークホルダーの文書の `role`）を示します。社内の会議では `internal` の人だけを候補にし、`unknown` の人は「招待の前に確認が必要」として別に示します。パスのように見えるのに文書が見つからない値も示します。`/`、`./`、`../` で始まる値と、`.md` で終わる値をパスとみなします。`Meeting` の下書きにも、確認が必要な人を書きます
- ほかの変更要求（`changes` を持つ文書と、型が `Change Request` の文書）は、届く文書に数えません。その `owner` も参加者の候補にしません
- 議題は、社内の会議では、変更要求の組ごとの重なりと、届くベースライン（型の名前に `Baseline` を含む文書）です。顧客との会議では、社内の検討の詳細を示しません。示さないのは、届く文書、重なり、ベースライン、変更要求が変える文書、担当者が担当する文書の名前、LLMの判定の理由、見つからない文書のパスです。JSONの出力、`Meeting` の下書き、招集の文案のためにLLMに渡す材料も同じです。顧客向けの招集の文案では、LLMに変更要求の表示名だけを渡します。本文とパスは渡しません。本文には、社内の文書を指す書き方がいろいろあり、すべてを機械的に除けないためです。MCPの `meeting_context` も、顧客向けには、返した材料だけで文案を作るようエージェントに指示します
- `--llm` を付けると、招集の文案（件名と本文）をLLMに書かせます。文案は文書と同じ言葉で、日時と場所は空けておきます
  - 社内の会議では、組ごとの判定（`conflicts --llm` と同じ）と協議で決めるべき点を、議題に加えます
  - 顧客との会議では、組ごとの判定をしません。判定の材料に社内の検討が含まれるためです。顧客に決めてもらう点は、変更要求の本文だけから、文案の中で挙げさせます
- 決着した変更要求や、廃止した変更要求も渡せます。その場合は、その旨を示します
- `Meeting` の下書きを示します。`depends_on` で変更要求を指し、`status: draft` です。`--write` を付けたときだけ、新しいファイルとして作ります（[ADR-056](../../.adaptrace/decisions/adr-056-meeting-path.md)）
  - `--write` には、`--date <会議の予定日>` と `--name <会議体の名前>` が必須です。パスは `meetings/<予定日>-<名前>.md` です。議事録の文書と同じ付け方で、議事録を取り込むときに、同じ会議の下書きを探せます
  - `--date` は `2026-12-02` の形の実在する日です。`--name` は英小文字、数字、`-` で書きます。`--title` で題を指定できます（例：「顧客A様B部会定例」）。指定がなければ、変更要求の表示名と `audience` です
  - 下書きによってバンドルに `validate` のエラーが出る場合は、`--write` を付けても書き込まず、終了コード1にします。`--write` を付けないときは、そのことを示すだけで、終了コードは0です
  - 同じパスがすでにあれば、書き込まず、終了コード1にします。`--write` を付けないときは、そのことを示すだけで、終了コードは0です。JSONでは `exists` に示します。`--write` のときは、LLMを呼ぶ前に確認します。同じ会議の文書を2つ作らないためです。予定日や名前を変えるときは、新しい下書きを作り、古い下書きを `set --set status=deprecated` で中止します
  - `--date` と `--name` は、両方を渡すか、両方を省きます。`--title` は空にも、複数行にもできません。前後の空白は除きます。`--write` を付けないときは、両方を省けます。省くと、パスは `meetings/<今日>-<最初の変更要求>-<audience>.md` です
- 終了コードは、LLMが失敗したときと、下書きを書けなかったときに1です。下書きによってバンドルに `validate` のエラーが出るときも、`--write` を付けていれば書き込まず、1です。それ以外は0です。`--audience customer` では、ほかの文書に出るエラーの内容は示さず、`--audience internal` で確認するよう示します
- 同じ変更要求を別の書き方で渡しても、1つとして扱います。下書きのパスの衝突は、大文字と小文字を区別せずに確認します
- `--format` は `text`（既定）、`markdown`、`json` です。`markdown` では、文書とLLMの言葉をエスケープし、招集の文案はコードブロックで示します
- 会議の後は、議事録を `extract` に渡して方針の `Decision` を下書きし、各変更要求の判断を記録します

## 新しい文書の作成（`adaptrace new <パス>`）

新しい文書を1つ作ります（[ADR-050](../../.adaptrace/decisions/adr-050-new-command.md)）。MCPの `propose_document` と同じ処理を使うので、文書の内容と問題は、どちらで作っても同じです。パスの確認の一部と、`--set` の値の扱いは、CLIだけのものです。

```bash
adaptrace new communications/2026-11-27-call --type Communication --title "顧客からの電話" \
  --set occurred_at=2026-11-27T15:00:00+09:00 --set channel=phone \
  --set participants=/stakeholders/customer-yamada.md --set participants=sato
```

- `--type` と `--title` は必須です。フロントマターは `type`、`title`、`--set` のキー、`created`、`modified`、`generated` の順に並べます
- `--set key=value` で、ほかのキーを渡します。値は文字列として扱います。ただし、`null`（`~`、`Null`、`NULL`、`!!null` も同じ）だけを渡したキーは、`null` として書きます（ADR-058、ADR-063）。ほかの値と一緒には渡せません。`sources=null` は使い方の誤りです。根拠がないことは `derived_from=null` で示します。`sources` は、値を `title` とするマッピングのリストとして書きます（`- title: RFP v2`）。値がファイルかどうかは推測しません。`stale` で追跡するファイルは、`--set resource=<パス>` で `resource` として書きます。作成した後は、`adaptrace set` かMCPの `propose_update` で書きます。同じキーを繰り返すと、リストになります。`tags` と `participants` は、値が1つでもリストにします。`type`、`title`、`created`、`modified`、`generated`、`timestamp` は `--set` で渡せません
- 本文は `--body-file <ファイル>` で渡します。`-` なら標準入力から読みます。BOMは削除し、改行はLFにそろえます。指定がなければ、タイトルの見出しだけにします
- 作る文書の隣の `<文書のパス>.body`（`tasks/x.md.body` など）を `--body-file` に渡すと、文書を書いた後に、そのファイルを削除します（[ADR-110](../../.adaptrace/decisions/adr-110-new-at.md)）。本文を置く一時的なファイルを、バンドルの中に置けます。`.md` ではないので、`validate` は読みません。そのファイルが `---` で始まるときは、使い方の誤りです。読んだ後、文書を書く前にそのファイルが変わったときは、何も書かずに断ります（`changed-after-read`、ADR-105）。文書を書いた後に変わっていたときと、削除できなかったときは、そのファイルを残し、標準エラー出力に示します。文書は書いたままです
- `created`、`modified`、`generated` は、どれも `{ by: --by の値, at: --at の値 }` です。`--at` がなければ、今の日時を `stamp` と同じタイムゾーンで書きます。`--at` の決まりは `stamp` と同じです。UTCからの時差を付け、今より先の日時は使い方の誤りです
- `--files` を付けると、`resource` と `sources` が指すローカルのファイルについて、今のSHA-256を、`resource_sha256` と `sources[].sha256` に書きます（[ADR-122](../../.adaptrace/decisions/adr-122-cli-for-skill-calculations.md)）。`review --files` と同じ値で、`stale` の値とも同じです。ローカルのファイルを指していないときは `no-local-file`、指すファイルが読めないときは `unreadable-file` で断ります
- `--finalize` を付けると、作成と同時に確定します（[ADR-138](../../.adaptrace/decisions/adr-138-versions-and-finalize.md)）。結果は、作成してから `finalize` した場合と同じです
  - `--by` が必須です。`--decision-state`、`--agreed-by`、`--agreed-at`、`--basis` の決まりは、`finalize` と同じです。`--finalize` がなければ、この4つは使い方の誤りです
  - ローカルのファイルのSHA-256は、`--files` がなくても記録します
  - `finalized` に合意した人、日付、根拠のどれかがなければ、`finalize` と同じく `confirm` で示します。後からは追加できません
  - `supersedes` か `amends` を渡した場合と、更新を続ける型では、使い方の誤りです。置き換えと改定は、影響を先に確認するため、下書きを作ってから `finalize` で確定します
- `--created-at` と `--created-by` で、`created` だけを別の値にできます。内容を最後に変えたときより前に文書ができていた場合に使います。取り込んだ文書の元の日時を残すときなどです。指定がなければ、`--at` と `--by` の値です。`--created-at` が `--at` より後なら、使い方の誤りです
- パスは、`propose_document` と同じく、バンドルの中のパスです。区切りは `/` で、先頭の `/` は省いてもよいです。今のディレクトリから見たパス（リポジトリから `.adaptrace/tasks/x`）を渡すと、バンドルの別の場所を指すことがあります。そのため、最初のディレクトリがバンドルになく、今のディレクトリから見るとバンドルの別の場所を指すパスは、正しいパスを示して使い方の誤りにします。`.md` がなければ付けます。予約ファイル、バンドルの外のパス、`.git/` と `node_modules/` の下、`/` で終わるパス、`\` や `:` を含むパス、シンボリックリンクのディレクトリの下、既存の名前と大文字・小文字だけが違うパス、既存のファイルは、使い方の誤り（終了コード2）です。`--write` で作ったディレクトリは、書き込みに失敗すると、空であれば削除します
- 作る文書と、その文書で `validate` が見つける問題を示します。型の推奨キーのうち書かれていないキーは、「Recommended keys missing」に示します（「推奨キー」の節）。ほかの文書に新しく出る問題（循環など）も示します
- 既定では表示するだけです。`--write` を付けると、ファイルを作ります。ディレクトリがなければ作ります。`index.md` と `log.md` は変更しません
- 作る文書によってバンドルに `validate` のエラーが出るなら、`--write` を付けても書き込みません。ほかの文書で報告されるエラー（循環など）も含みます。警告と推奨キーの不足があっても、書き込みます
- `--format json` では、`propose_document` の結果に `writeError`（書き込めなかった理由、なければ `null`）を加えて返します

バンドルにエラーが出るとき、または書き込めなかったとき、終了コードは1です。

## 文書の確認（`adaptrace show <文書>`）

1つの文書について、内容、依存関係、段階、できる操作を示します。何も書き込みません。MCPの `read_document` と同じ内容です。

```bash
adaptrace show decisions/adr-0002-ses.md
```

`--format` は `text`（既定）と `json` です。`json` は次の形です。

- `path`、`frontmatter`、`content`（全文）
- `outgoing`：出ていく依存関係（`to`、`kind`）。`incoming`：入ってくる依存関係（`from`、`kind`）
- `lifecycle`：文書の段階（[ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)、[状態遷移の仕様](lifecycle.md)）。判定できないときは、`problem`（`code`、`path`、`message`）だけを持ちます
  - `phase`：`draft`（下書き）、`updating`（更新中）、`fixed`（固定）、`retired`（廃止）のどれか
  - `reason`：廃止の理由。`cancelled-draft`、`cancelled`、`superseded`、`ended`、`revoked` のどれか。廃止でなければありません
  - `class`：`living`（更新を続ける文書）か `record`（書き換えない文書）
  - `version`：`snapshot` で作った版か
  - `replacedBy`、`amendedBy`：この文書を置き換えた文書と、改めた文書のパス
  - `alsoCancelled: true`：置き換えられた文書を、人が中止もしている。両方の事実が残り、エラーではありません
- `competing`：この文書が関わる決定の競合。なければありません（上の「決定の競合」）
- `actions`：操作ごとの可否。操作は `review`、`stamp`、`link-add`、`link-remove`、`set`、`cancel`（中止）、`reopen-draft`（下書きへの再開）、`unset-status`（承認か再開）、`supersede-target`（置き換えの対象）、`amend-target`（改定の対象）、`finalize`（確定）、`revoke`（確定の取り消し）、`decide`（変更要求の判断の記録）です。まだコマンドのない操作は含めません
  - `verdict`：`allowed`（できる）、`conditional`（`conditions` を満たせばできる）、`refused`（できない）のどれか
  - `conditions`：条件か、人が確認すること
  - `refusal`：断る理由。形は「断るときの出力」の1項目と同じです

## 判断の置き換え（`adaptrace supersede <古い文書> <新しい文書>`）

このバージョンでは、いつも断ります（終了コード1）。何も書き込みません。MCPの `propose_supersede` は廃止しました。`propose_finalize` を使います。
`format: 3` では、新しい文書を確定したときに、`supersedes` に書いた文書が置き換わります（[ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)）。確定には `finalize` を使います（上の「文書の確定」）。

- 断るときに、目的に合わせて代わりに行うことを示します
  - 確定した文書を新しい内容にする：新しい文書の下書きに `supersedes` を加え、`finalize` で確定します。下書きに `supersedes` を加える `link` と、`supersedes` のある下書きを作る `new` のコマンドを示します。下書きが置き換えられる状態かどうかは、`link`、`new`、`finalize` が調べます
  - 更新を続ける文書を新しい内容にする：その文書の内容を修正します
  - 名前や日付だけを変える：置き換えません。文書を移動するコマンドは、後の版で加わります
- 置き換えられない段階の文書（下書き、廃止した文書など）では、その理由と、できることを示します
- 依存先が置き換えられたときに、依存元の依存関係を付け替える必要はありません。`impact`、`stale`、`progress` などは、置き換えた文書への依存として扱います
- v3.xの `supersede` が置き換えた文書は、`migrate` が `format: 3` の記録に移します（上の「`format: 3` への移行」）

## 概念とコマンドの対応表

ADR-063で統一した意味を、コマンドごとにまとめます。完了の値は、`stale`、`coverage`、`board`、`estimate` で同じ規則で決めます（ADR-073、ADR-074）。

- 既定は `done`、`closed`、`implemented` です。`--done`（MCPでは `done`）で置き換えられます
- Taskでは、Backlog.mdの `config.yml` に `statuses` があれば、最後の値を加えます。`sync` と同じ規則で変換した値（`In Review` なら `in_review`）と、名前そのままの値を、どちらも加えます。それより前の値は除きます。どちらも、`--done` を渡したときも同じです。途中のステータスと同じ値をTaskで完了にしたいときは、`config.yml` を修正します。Backlog.mdのステータスはTaskのものなので、ほかの型には使いません。最後の値が記号だけで、変換すると空になるときは、Backlog.mdのステータスを使いません
- `config.yml` は `--backlog`（既定は `backlog`）から読みます。今のディレクトリから見たパスで、`board`、`estimate`、`sync` と同じです。読めなければ、4つのコマンドとも警告して、Backlog.mdの値を使わずに続けます。MCPのツールも同じです。`--backlog` に指定したパスがディレクトリでないときは、4つのコマンドで警告します
- 大文字・小文字と前後の空白は区別しません

表の各行は、`tests/concepts.test.ts` が `tests/fixtures/concepts/` のバンドルで確認します。行を追加・削除するときは、テストも同じように変えてください。

### 値がないこと（明示の `null`）

| コマンド | 動作 |
| --- | --- |
| `validate --strict` | 推奨キーの明示の `null` を、値があるものとして数えます。`sources: null` と、値を書いていないキー（`owner:`）は数えません |
| `validate` | `status: null` を `invalid-status` で警告します。`status` は推奨キーではないためです |
| `stale` | `stale_after: null` を期限にしません。依存関係のキーの `null` は、依存先を作りません |
| `progress` | `received_at: null` を、受け付けた日時が分からないものとして扱います。誤った値としては示しません |
| `conflicts` | `changes: null` の変更要求を、`noChanges` に示します。`unlinked` にはしません |
| `estimate --request` | `changes: null` の変更要求では起点がないので、断ります（終了コード1） |
| `health` | `derived_from`、`depends_on`、`changes` に明示の `null` がある文書を、孤立した文書にしません |
| `new --set` | `<キー>=null` で、YAMLの `null` を書きます。`sources=null` は使い方の誤りにします |
| `list` | `status: null` の文書を、`--status stable` で示します |

### 廃止

中止、置き換え、取り消し、改定元とともに廃止、のどれも同じに扱います。

| コマンド | 動作 |
| --- | --- |
| `validate --strict` | 推奨キーを調べません |
| `stale` | 示しません。廃止した文書への依存は、ほかの依存と同じく比べます |
| `impact` | たどりますが、見直しの対象には示しません |
| `progress` | `deprecated` に示し、見直しの状況には数えません。ほかの文書を待たせることもありません |
| `coverage` | 要件を満たす側に数えません |
| `board` | 示しません。待つ相手にもしません |
| `list` | 既定では示しません。`--status deprecated` で示します |
| `estimate` | 変更が届く文書に示しません |
| `health` | 確定も廃止もしていない文書が依存していれば、`deprecated-target` で示します |
| `conflicts` | 廃止した変更要求を調べません |

### 完了（`work_state`）

下書きの文書は、`work_state` が完了の値でも完了にしません。

| コマンド | 動作 |
| --- | --- |
| `stale` | 示しますが、`done` で分けます |
| `coverage` | 要件を満たすTaskとMilestoneがすべて完了していれば、その要件を `covered` にします |
| `board` | 完了したTaskを、待つ相手にしません |
| `estimate` | 完了したTaskを、`reopens` で示します。完了したMilestoneは、期日に響くものに示しません |
| `conflicts` | `work_state` は見ません。`decision_state` が、承認、却下、保留のどれかを示す変更要求を除きます。`--settled` で変えられます |
| `list` | `--work-state` と `--decision-state` は、値をそのまま比べます |

### 未承認（下書き）

更新を続ける型では `status: draft` の文書、書き換えない型では確定していない文書です。

| コマンド | 動作 |
| --- | --- |
| `validate --strict` | 推奨キーを調べません |
| `stale` | 見直しの対象に示します |
| `impact` | 見直しの対象に示します |
| `progress` | 見直し済みに数えません。`drafts` に数えます |
| `coverage` | 要件を満たす文書として示しますが、完了とはみなしません。その要件を `open` にします |

### 内容の変更とそれ以外の変更

内容は、本文、`title`、依存関係のキー、`sources` です（「内容の変更」）。

| コマンド | 動作 |
| --- | --- |
| `propose_update` | 内容が変わったときだけ、`generated` を進めます。`modified` は常に進めます |
| `validate` | `stale-generated` は、内容の変更だけを数えます。`work_state` などだけの変更では出しません |
| `stamp` | 最新の記録が `generated` で、内容が `content_sha256` と同じで、見直しの依頼がなければ断ります。見直しは `review` で記録します |

## MCPサーバー（`adaptrace mcp [bundle]`）

stdioのMCPサーバーとして起動します（[ADR-012](../../.adaptrace/decisions/adr-012-mcp-server.md)）。
ツールはどれもファイルに書きません。呼ばれるたびに、バンドルをディスクから読み直します。
引数のあるツールは、知らない引数を断ります（`Unrecognized key`）。CLIが読まないオプションを使い方の誤りにするのと同じです。引数のないツール（`health`）は、これまでどおり受け付けます。クライアントによっては、仮の引数を送るためです。

| ツール | 内容 |
| --- | --- |
| `validate` | `adaptrace validate` と同じ問題の一覧 |
| `list_documents` | 文書の一覧（パス、型、表示名、`status`、型に当てはまる `work_state` と `decision_state`、最終更新、見直した日時（`reviewed`））。`type`・`work_state`・`decision_state`・`status` で絞り込める。`state` は断る |
| `read_document` | 1つの文書の全文、フロントマター、出ていく依存（`outgoing`）、入ってくる依存（`incoming`）、段階（`lifecycle`）、できる操作（`actions`）。`adaptrace show --format json` と同じ |
| `graph` | `adaptrace graph --format json` と同じ |
| `impact` | `adaptrace impact --format json` と同じ |
| `stale` | `adaptrace stale --format json` と同じ |
| `health` | `adaptrace health --format json` と同じ |
| `unrecorded_files` | `adaptrace unrecorded --format json` と同じ。入力はなく、対象の範囲のルートはCLIの既定。ワークスペースの外のファイル名を返さないため |
| `progress` | `adaptrace progress --format json` と同じ。`request`（変更要求）を受け取る |
| `conflicts` | `adaptrace conflicts --format json` と同じ。`settled`（決着した `decision_state` の値）を受け取る |
| `coverage` | `adaptrace coverage --format json` と同じ。`milestone`、`types`（要件の型）、`done`（終わったTaskとMilestoneの `work_state` の値）を受け取る |
| `meeting_context` | `meeting` の材料（参加者、変更要求、重なり、ベースライン）と、議題・招集の文案・`Meeting` の下書きを作る手順（`instructions`）。`requests` と `audience` を受け取る。顧客向けでは、社内の検討の詳細を返さない |
| `conflicts_context` | `conflicts` の内容に、組ごとに読む文書のパス（`materials`）、パスごとの全文（`texts`、1回ずつ）、判定の手順（`instructions`）を加えたもの。判定はエージェントが行う |
| `estimate_context` | `estimate --format json` の内容に、変更要求の全文（`requestContent`）、届く文書の全文（`contents`）、見積もりの手順を加えたもの。`documents`（起点）、`request`、`done`（完了の `work_state` の値）を受け取る |
| `extract_context` | 議事録の全文、既存の文書の一覧、下書きの手順（`instructions`）。下書きは、エージェントが `propose_document` で作る |
| `assess_context` | `adaptrace assess --format json` の材料に、依存先と依存元の全文と、判定の手順（`instructions`）を加えたもの。判定はエージェントが行い、更新案は `propose_update` で作る |
| `board` | `adaptrace board --format json` と同じ。`done`（完了の `work_state` の値）を受け取る |
| `sync_plan` | `adaptrace sync --format json` の計画。書き込まない。Backlog.mdのディレクトリがなければ、エラーを返す |
| `propose_document` | 新しい文書の案。`path`、`type`、`title`、ほかのキー（`frontmatter`）、本文、`by`（`created`、`modified`、`generated` の `by` にするactor）を受け取る。`frontmatter` の `state` と、記録と写しのキーは断る |
| `propose_update` | 既存の文書の変更案。`adaptrace set` と同じ処理で作る（上の「フロントマターの変更」）。`set`（キーを設定）、`unset`（キーを削除）、`body`（本文を置き換え）、`by`（必須）を受け取る。`ack` はv3.0.0で削除し、指定すると断る（ADR-088）。指定したキーの行だけを書き換える。依存関係のキーは断る。`propose_link` を使う。記録のキー、写しのキー、`type`、`state` も断る。見直しの記録には `propose_review` を、変更の記録には `propose_stamp` を使う。`sources` は、題（文字列か、`title` だけのマッピング）のリストだけを受け付ける。v2.xの `review` と `resources` は削除した（ADR-076） |
| `propose_link` | `adaptrace link` の案。`path`、`add` と `remove`（`{ key, to }` のリスト）、`reviewed`、`meaningChanged`、`by`（必須）、`ack` を受け取る（[ADR-076](../../.adaptrace/decisions/adr-076-mcp-write-tools.md)、[ADR-093](../../.adaptrace/decisions/adr-093-link-meaning-changed.md)） |
| `propose_review` | `adaptrace review` の案（[ADR-077](../../.adaptrace/decisions/adr-077-review-command.md)）。`path`、`body`、`meaningChanged`、`because`、`files`、`keepRequests`、`by`（必須）、`ack` を受け取る。v2.xの `propose_settle` の代わりに使う（[ADR-089](../../.adaptrace/decisions/adr-089-record-commands.md)） |
| `propose_stamp` | `adaptrace stamp` の案。`paths`、`by`（必須）を受け取る。見直しでない内容の変更の記録に使う。v2.xの `verified` と `ack` は削除し、指定すると断る（ADR-089） |
| `propose_migrate` | `adaptrace migrate <文書> --by` の案。`--reviewed` の案も作る（[ADR-089](../../.adaptrace/decisions/adr-089-record-commands.md)）。`path`（文書1つ）、`reviewed`、`meaningChanged`、`keepRequests`、`stamp`、`by`（必須）、`ack` を受け取る。`meaningChanged`、`keepRequests`、`ack` は `reviewed: true` のときだけ使える。`stamp: true` は `--stamp` の案を作る。規則に合わない文書を、MCPだけで規則に合わせるために使う。バンドル全体の移行は、CLIの `migrate` で行う。`migrate --format json` の内容に、`diffs` と `errors` を加えて返す |
| `propose_decide` | `adaptrace decide` の案（上の「変更要求の判断の記録」）。`path`、`decision_state`、`by`（必須）、`agreed_by`、`agreed_at`、`basis`、`at` を受け取る |
| `propose_finalize` | `adaptrace finalize` の案（上の「文書の確定」）。`path`、`by`（必須）、`decision_state`（決定と承認では必須）、`agreed_by`、`agreed_at`、`basis` を受け取る |
| `propose_revoke` | `adaptrace revoke` の案（上の「確定の取り消し」）。`path`、`reason`、`by`（どれも必須）を受け取る |

`propose_document` と `propose_update` は、次を返します。

- `content`：変更後の全文
- `diff`：unified diff（`patch` でそのまま適用できる）
- `issues`：変更後の文書で見つかる問題
- `newIssues` / `resolvedIssues`：その変更でバンドル全体に新しく出る問題と、消える問題。別の文書で報告される循環なども含む
- `written: false`
- `missingRecommended`（`propose_document` だけ）：その型の推奨キーのうち、新しい文書にないもの（下の「推奨キー」）

`propose_link`、`propose_review`、`propose_decide`、`propose_finalize`、`propose_revoke`、`propose_stamp`、`propose_migrate` は、CLIの同じ名前のコマンドと同じ処理で案を作ります。日時は今です。`propose_decide` では、`at` で日時を指定できます。複数の文書を変えることがあるので、次を返します。

- CLIの `--format json` と同じ内容：`propose_link`、`propose_review` は `link`・`review` の、`propose_decide` は `decide` の、`propose_finalize` は `finalize` の、`propose_revoke` は `revoke` の、`propose_stamp` は `stamp` の、`propose_migrate` は `migrate` の出力。何も書き込まないので、`written` は `false`（`stamp` では各 `changes[].written`、`migrate` では空の `written`）、`writeError` は `null` です
- `files`：変える文書ごとの `path`、`content`（変更後の全文）、`issues`（変更後の文書で見つかる問題）。`propose_finalize` と `propose_revoke` では、確定か取り消しを行う文書が先頭で、写しを書く古い文書が続きます。この順に書き込みます。先頭の文書を書いた時点で、効力が生じるためです
- `resolvedIssues`：その変更でバンドル全体から消える問題

`errors` が `true` の案は、適用しません。CLIは、このときは書き込みません。

提案では、`modified` を `{ by, at: 今 }` にします。`propose_document` では、`created` と `generated` も同じ値にします。`propose_update` では、内容が変わったときだけ `generated` を `{ by, at: 今 }` にし、古い `timestamp` を削除します（上の「内容の変更」）。`set` や `unset` で `created`、`generated`、`modified`、`timestamp` を渡すと断ります。`timestamp` は、`generated` を書くときだけ削除します。内容の日時を失わないためです。
`propose_update` では、`type` を変えられません。
`propose_document` の `frontmatter` で、`type`、`title`、`created`、`modified`、`generated` を上書きすることはできません。
予約ファイル（`index.md`、`log.md`）と、バンドルの外のパスは受け付けません。
パスはそのまま使い、`#` や `%` も文字として扱います。

`propose_update` は、指定したキーの行だけを書き換えます。その下の字下げされた行やリストの行も、書き換えの対象に含みます。
1行のマッピング（`generated: { by, at }`）は、1行のまま書き換えます。
コメント、空行、改行コード（CRLF）、BOMはそのまま残します。
差分は、末尾の改行の有無も示します（`\ No newline at end of file`）。

### 推奨キー

新しい文書を作るときに書くべきキーを、型ごとに決めています（[ADR-049](../../.adaptrace/decisions/adr-049-recommended-keys.md)）。
`propose_document` は、ないキーを `missingRecommended` に、コード `missing-recommended` の警告として返します。`adaptrace new` も、同じ警告を示します。
`validate` は、既定では調べません。既存の文書に警告を増やさず、記録するときの漏れを防ぐためです。`validate --strict` は、下書きと廃止した文書を除いて調べます（[ADR-057](../../.adaptrace/decisions/adr-057-validate-strict.md)）。
表で「か」「のどれか」でつないだキーは、どれか1つがあればよいです。読点で区切ったキーは、すべて必要です。型の大文字・小文字と区切りの違い（`task`、`change-request`）は区別しません。空の文字列と空のリストは、ないものとみなします。値の正しさ（`work_state` の値など）は調べません。

根拠（判断や要件のもとになったもの）は、次のように書きます（[ADR-058](../../.adaptrace/decisions/adr-058-basis-keys.md)）。

- バンドルの中の文書（ヒアリングの `Meeting` や `Communication`、別の要件）は、`derived_from` か `depends_on` で指します
- バンドルの外の資料（顧客のRFP、自社の提案書）は、`sources` で指します。`sources` はマッピングのリストで、`resource` か `title` のある項目が1つ以上必要です。文字列のリストや、リストでない値は数えません（`validate` が `invalid-sources` を警告します）。ファイルを指せば、`stale` が変更を知らせます（「Markdown以外のファイル」）
- 根拠がないことは、`derived_from: null` か `depends_on: null` と書きます。`sources: null` は根拠を示さないので、警告します

ほかの推奨キーも、値がないと確認したときは `null` と書きます（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）。推奨キーを満たしたものとみなします。キーがないことは「まだ確認していない」、`null` は「値がないと確認した」を表します。

- 例：担当が決まっていないTaskの `owner: null`、既存の文書を変えない変更要求（新しい機能など）の `changes: null`、受け付けた日時が分からない変更要求の `received_at: null`
- `~`、`Null`、`NULL` と、タグの `!!null` も同じです。値を書いていないキー（`owner:`）は、書き忘れとみなして警告します。`null` は、キーと同じ行に書きます。次の行やアンカー（`&a`）を付けた `null` は認めません
- `adaptrace new` では `--set owner=null`（`~` なども可）、`propose_document` ではJSONの `null` で指定します
- 警告を消すために `null` を書かないでください。値は利用者に確認します
- 依存関係のキーの `null` は、依存先がないことを示します（「依存関係のキー」）
- 日時のキー（`received_at`、`occurred_at`、`stale_after`）に `null` と書いた場合は、日時の形の警告（`invalid-datetime`）を出しません。`progress` も、`received_at: null` を「日時が分からない」として扱い、警告しません。変更要求の最終更新を基準日時に使わず、起点を基準日時と比べません。値を書いていないキー（`stale_after:`）は、これまでどおり警告します

| `type` | 推奨キー |
| --- | --- |
| `Requirement` | `derived_from`、`depends_on`、`sources` のどれか |
| `Acceptance` | `satisfies`、`derived_from`、`depends_on`、`sources` のどれか |
| `Decision` | `decision_state`。`derived_from`、`depends_on`、`sources` のどれか |
| `Task` | `work_state`、`owner` |
| `Risk` | `work_state`、`owner` |
| `Change Request` | `received_at`、`requested_by`、`changes`、`decision_state` |
| `Milestone` | `due` |
| `Meeting` | `occurred_at`、`participants` |
| `Communication` | `occurred_at`、`channel`、`participants` |

どの型も、表にない型も、`created` と `modified` が推奨キーです（[ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)）。既存のバンドルでは、`adaptrace migrate --write` で一度に書けます（「日時の書き方」）。
