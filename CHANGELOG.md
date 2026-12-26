# Changelog

このプロジェクトの主な変更。形式は [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/) に従い、バージョンは [Semantic Versioning](https://semver.org/lang/ja/) に従います。

## [Unreleased]

データ形式を `format: 3` に改めた（互換性のない変更）。文書の段階を、下書き、更新中、固定、廃止の4つに分け、どのコマンドも同じ判定を使う（ADR-134、ADR-135、ADR-136、ADR-138）。これまでのバンドルは、`adaptrace migrate` で移す。`format: 1` のバンドルと `adaptrace.yml` のないバンドルは、`format: 2` を経て移す。

### Added

- `format: 3` への移行を `migrate` に加えた（ADR-135、ADR-149）。`state` を分け、確定済みとみなす文書に `finalized` を書き、`content_sha256` と `dependency_versions` を新しい形に書き直す。文書が廃止かどうか、どの文書に置き換えられたか、見直しの対象は変えない。断る理由があれば、何も書かずに全件を示す
- `adaptrace show <文書>` を加えた。1つの文書の内容、依存関係、段階、できる操作とその条件を示す。MCPの `read_document` も、段階（`lifecycle`）とできる操作（`actions`）を返す
- 依存関係のキー `amends`（一部の改定）と、確定の記録 `finalized` を加えた。`adaptrace.yml` に、書き換えない型の一覧 `record_types` と、判断の値の意味 `decision_states` を書けるようにした（ADR-135、ADR-136）
- `adaptrace finalize <文書>` を加えた（ADR-138、ADR-151）。書き換えない型の下書きを確定し、`finalized` に、確定を記録した人と日時、合意した人、日付、根拠を書く。`supersedes` と `amends` の効力は、このときに生じる。プレビューで、廃止になる文書、改められる文書、新しく見直しの対象になる文書、引き継いでいない依存関係、競合する案を示す。見直していない文書、記録のない変更がある文書、`resource` のファイルを照合できない文書、`resource` がバンドルの文書を指す文書は断る
- `new --finalize` を加えた。議事録などを、作成と同時に確定する
- `adaptrace revoke <文書>` を加えた（ADR-138）。確定を取り消し、理由を `finalized.revoked` に記録する。置き換えた文書は有効に戻る。後に続く変更があれば断り、先に取り消す文書を順に示す
- MCPに、`propose_finalize` と `propose_revoke` を加えた（ADR-138）。`finalize` と `revoke` のプレビューと同じ内容に、書き込む内容（`files`）を加えて返す。ファイルには書き込まない
- 決定の競合を示すようにした（ADR-151）。1つの文書を2つ以上の文書が置き換えた状態と、取り消した文書を別の文書が置き換えた状態を、`validate` が `competing-decisions`（エラー）で示す。`show` は `competing` に、決定ごとの合意の記録と、残すためのコマンドと影響を並べる。`stale`、`impact`、`progress` と、MCPの同じツールの出力にも `competing` を加えた。どれを残すかは示さない。`assess` は、競合のために行き着く文書が決まっていない依存元をLLMに判定させず、人が判断する文書として示す
- `validate` に、確定した文書の `resource` のファイルが変わったか、なくなったことを示す `fixed-file-changed`（警告）を加えた。このファイルは、`stale` と `missing-resource` では示さない
- `resource` で、バンドルの中のMarkdownファイル（文書、`index.md`、`log.md`）を指せないようにした（ADR-151、互換性のない変更）。`set`、`new`、MCPの `propose_update` と `propose_document` は `resource-in-bundle` で断り、`validate` は同じコードで警告する。文書との関係は、依存関係のキーで表す
- 断る理由のコード `not-reviewed`（`ask-person`）と `decision-not-final`、`resource-in-bundle`（`fix-command`）を加えた
- `validate` に、`invalid-finalized`、`phase-unknown`、`invalid-replacement`、`target-not-finalized`、`finalized-mismatch`（エラー）と、`copy-mismatch`、`legacy-state`、`decision-state-mismatch`、`older-hash-method`（警告）を加えた。`extract` が作る承認済みの決定の下書きは、`decision-state-mismatch` で警告する
- `stale`、`impact`、`progress` が、見直しが要るかを判定できない文書を、理由とともに `unknown` に示すようにした。`coverage`、`list`、`board`、`health`、`conflicts`、`estimate`、`meeting` は、段階を判定できない文書を標準エラー出力の警告で示す。対応するMCPのツールは、結果の後に別のテキストで示す
- `assess` とMCPの `assess_context` の出力に、依存先が行き着く文書とその効力（`shown`）、置き換えた文書と改めた文書（`related`）を加えた。LLMへの指示にも、有効な文書の内容を含める。依存先が却下か廃止になった文書と、判定できない文書は、LLMに判定させず、人が判断する文書として `askPerson` に理由を示す（互換性のない変更）
- `link` の出力に、外した依存先のうち見直していない変更があったもの（`unreviewed`）と、人が確認すること（`confirm`）を加えた。`set` と `stamp` の出力にも `confirm` を加えた
- `adaptrace decide <変更要求>` と、MCPの `propose_decide` を加えた（ADR-136）。変更要求の判断を `decision_state` に書き、判断した人、日付、根拠、判断した時点の内容を `decisions` に追加する。内容には、`resource` とそのSHA-256を含む（ADR-150）。`resource` のファイルが記録と違うか、記録がなければ、`unrecorded-change` で断る。前の判断は残す。`--expect-sha256` を付けると、プレビューの `readSha256` と内容が違う場合は記録しない。`show` の `actions` にも `decide` を加えた
- `validate` に、承認の後に変更要求の意味、依存関係、`resource` の指す先が変わったことを示す `changed-after-approval` と、`decisions` の形の誤りと `decision_state` との違いを示す `invalid-decisions` を加えた（警告、ADR-136）。`--strict` では、最後の判断に合意した人、日付、根拠がないことも `missing-agreement` で示す。確定した決定、承認、合意文書（`Agreement`）でも調べ、移行で確定済みとみなした文書は除く。確定した記録には後から追加できないので、この警告は `--strict` の終了コードを変えず、`finalize` のプレビューの `confirm` でも示す
- `info` の `features` に `show`、`split-state`、`decide`、`finalize`、`revoke` を加えた
- `migrate <文書>... --stamp --by <actor>` を加えた。記録のない内容の変更を、見直しとせずに記録する。`migrate <文書> --reviewed` には、見直しの依頼を残す `--keep-requests` を加えた。MCPの `propose_migrate` にも `stamp` と `keepRequests` を加えた。`format: 3` への移行の前に、記録のない変更を記録するために使う（ADR-149）
- 文書の状態遷移を定めた仕様に、英語版（`docs/spec/lifecycle.en.md`）を加えた
- skill `adaptrace-migrate` を加えた。前の版で作ったバンドルを、対話しながら `format: 3` に移行する。移行を断られた文書の対処と、移行の後に人が決める項目を1件ずつ尋ねる。ほかのskillは、移行していないバンドルでこのskillを案内する
- 移行していないバンドルでのプラグインのhookの表示に、利用者が承認した移行のための修正は続けてよいことを加えた
- `migrate --format json` とMCPの `propose_migrate` の出力に、`from`、`to`、`next`、`confirm` を加えた

### Changed

- `state` を、作業の進み具合 `work_state` と、判断の状況 `decision_state` に分けた（ADR-136、互換性のない変更）。`state` は読まず、`set`、`new`、MCPの `propose_*` は `state` を書くことを断る。型ごとの推奨キーと、JSONの出力のキーも変わる
  - `list` の `--state` を、`--work-state` と `--decision-state` に分けた。既定の列も2つに分けた。MCPの `list_documents` も同じ
  - `board` の列のキーは `work_state`。`sync` は `work_state` を読み書きし、JSONの `statuses` も `work_state` で示す
  - `conflicts` の決着した値は、`decision_state` が承認、却下、保留を示す値にした。`implemented`、`closed`、`done` は既定から外した。`work_state` は見ない
  - `coverage` は、却下した決定を、要件を満たす文書に数えない
- `adaptrace.yml` のないバンドルと、`format` がこのバージョンより古いバンドルを、読み取りだけのコマンドとMCPのツールも断るようにした（終了コード1、ADR-135、互換性のない変更）。`migrate` を案内する。プラグインのhookも、移行を案内する
- `content_sha256` を方式 `v2` で書くようにした。`amends` も対象になる。`format: 3` のバンドルに `v1` の文書が残っていれば、`validate` が `older-hash-method` で警告し、書き込みは断る（ADR-135、互換性のない変更）
- 見直しの記録 `dependency_versions` に、版のほか、効力（`standing`）、置き換え先（`to`）、改定（`amended`）を書くようにした（ADR-138、ADR-142）。`stale`、`impact`、`progress`、`assess` は、これらの違いも見直しの対象とする
  - 廃止した文書への依存も比べる。依存先が廃止されると、依存元は一度だけ見直しの対象になる。中止した要件に依存したままの文書を、`progress` が見直し済みと示すことはなくなった
  - 依存先が置き換えられていれば、置き換えた文書への依存として扱う。依存関係を付け替える必要はない
  - JSONの `since` を、文字列からリストに変えた。値は `never`、`content`、`version`、`standing`、`amended`、`target`。これまでの `dependency` は `version` に当たる。比べた文書のパス `to` を加えた
  - `link` と `sync` で加えた依存先は、下書きでも見直しの対象になる。これまでは、見直し済みとみなしていた
  - `progress` は、変更要求自身とも比べる。廃止した文書だけを経由して届く文書は、その先の見直しを待たない
- 書き込むコマンドが、文書の段階でできない操作を断るようにした（ADR-134、互換性のない変更）。確定した文書では、本文と題を変えられず、追加できる依存先は根拠（`derived_from`、`depends_on`）だけになる。廃止した文書は、見直しも変更の記録もできない。`sync` は、段階で許されない取り込みのタスクだけを外す。`assess` は、許されない更新案を作らず、`withheld` に理由を示す
- `supersede` は、いつも断るようにした（ADR-134、互換性のない変更）。置き換えは、新しい文書の `finalize` によって行う。断るときに、代わりに実行するコマンドを示す。MCPの `propose_supersede` は廃止した。`propose_finalize` を使う。`link` で、下書きに `supersedes` と `amends` を加えられるようにした
- `review --files --meaning-changed` で、SHA-256の記録がない `resource` のファイルも、意味の変更として記録できるようにした（ADR-150）。`set` で `resource` を別のファイルに変えた後は、これまで `meaning-unchanged` で断っていた。`resource` のファイルを記録するときは、`sources` のファイルが読めなくても断らず、JSONの `unread` に示す
- `set` で `type` を変えられないようにした（ADR-147、互換性のない変更）。`decisions` などの記録と写しのキーも断る。変更要求の `decision_state` は変えられず、`decide` を案内する。`--unset` は、キーがあるかより先に、段階で許されるかを確認する
- `validate` の `dependency-cycle` は、見直しの連鎖の循環では、確定も廃止もしていない文書だけの循環を数えるようにした。`stale-generated` などの `records` は、文書の段階でできるコマンドだけを返し、どちらもできなければ、代わりに行うことを `advice` に示す
- `health` の `deprecated-target` は、置き換え先までたどった結果が廃止した文書である依存だけを示すようにした。対象は、確定も廃止もしていない文書である。JSONの `replacedBy` は、行き着く廃止した文書 `leadsTo` に変えた（互換性のない変更）
- VS Codeの拡張機能の表示を、`since` の新しい理由に合わせた
- 12のskillを `format: 3` に合わせた。進み具合は `work_state`、判断の状況は `decision_state` で読み書きする。`features` に `decide`、`finalize`、`revoke`、`show`、`split-state` がない版では、作業を中止する
  - 書き換えない型の文書は、利用者が内容と確定の結果を承認した後だけ、`finalize` で確定する。合意した人、日付、根拠は、確定する前に尋ねる
  - skill `adaptrace-change-decision` は、判断を `decide` で記録する。却下した変更要求を `status: deprecated` にしない（ADR-134）。既定にない値を使っているバンドルでは、`adaptrace.yml` の `decision_states` に意味を書くかを尋ねる
  - skill `adaptrace-supersede` は、新しい判断を下書きとして作り、依存する文書の扱いを決めてから確定する。判断の一部の改定（`amends`）と、誤って確定した判断の取り消し（`revoke`）にも使える
  - skill `adaptrace-minutes` は、議事録と、会議で決まった判断を確定するかを尋ねる。置き換えは、新しい判断を確定したときに効力が生じる
  - skill `adaptrace-minutes`、`adaptrace-weekly`、`adaptrace-change-request` は、作り直した会議の下書きと重複した文書を、`supersede` で置き換えず、`status: deprecated` で中止する。議事録の `status: draft` は、確定するまで外さない
- `migrate <文書> --reviewed` が、規則に合う文書も、記録のない変更があれば受け付けるようにした。これまでは断り、`review` を案内していた（ADR-149）
- 断る理由のコード `deprecated-document`（`fix-command`）を廃止した（ADR-148、互換性のない変更）。廃止した文書の依存関係を変える `link` は `phase-ask-person`（`ask-person`）で断り、メッセージで代わりの方法を示す。断る条件は変えていない
- 既存のファイルを書き換えるコマンド（`stamp`、`review`、`set`、`link`、`supersede`、`migrate`、`health`、`log`、`index`、`config`、`sync`）が、同じディレクトリの一時ファイルに書いてから置き換えるようにした。書き込みの途中で失敗や強制終了があっても、空や途中までのファイルが残らない。書き込む内容と、書き込む前の確認は変えていない。変わる動作は5つある。ディレクトリに書き込む権限がなければ失敗する。ハードリンクは切れる。別のユーザーが所有するファイルの所有者は、実行したユーザーになる（rootを除く）。グループは、そのユーザーが属していれば保つ。ファイルに個別に設定したACLと拡張属性は引き継がない。ACLで制限していたグループが、読み書きできるようになることがあるので、書き換えた後に設定し直す。Windowsでは、ほかのプログラムが開いているファイルを置き換えられず、失敗することがある

### Fixed

- `adaptrace.yml` の `format` がこのバージョンより新しいバンドルを、読み取りだけのコマンド（`validate`、`stale`、`impact`、`progress` など）とMCPのツールも `newer-format` で断るようにした（終了コード1、ADR-141）。これまでは今の決まりで読み、`validate` が問題なしで終わり、`stale` が古い文書を示さないことがあった。`unrecorded` も断る。`info` は断らず、これまでどおり状態を示す。プラグインのhookは、この場合に文書を編集しないようエージェントに伝える

## [3.3.0] - 2026-12-21

### Added

- VS Codeの拡張機能の試作を `editors/vscode/` に加えた（ADR-125）。ファイルを保存すると、`validate --strict` と `stale` を実行し、結果をProblemsパネルとステータスバーに出す。記録待ち（`stale-generated`）、陳腐化、それ以外の問題の件数を分けて示す。記録や見直しが必要な文書には、エクスプローラーとタブで、ファイル名に色とバッジ（新しい文書 `N`、記録の後の変更 `E`、陳腐化 `S`）を付ける。文書は書き換えない。マーケットプレイスには公開しておらず、`bun run package:vscode` で作った `.vsix` をインストールして使う

- `validate --format json` の指摘に、`summary`（何が問題かを示す短い1行）と `advice`（対処の方法）を加えた。対象は、`message` に対処の方法を含む `stale-generated`、`missing-generated`、`missing-content-hash`、`non-json-content`、`dependency-deadlock`。`message` は変えていない。MCPの `validate` も同じ。VS Codeの拡張機能は、Problemsパネルに `summary` を表示し、`advice` はエディターのホバーで表示する。これまでは、`stale-generated` で約400文字の英語の `message` をそのまま表示していた
- `validate --format json` の `stale-generated` と `missing-generated` に、その文書を今の状態で記録できるコマンドの一覧 `records` を加えた（ADR-130）。記録のある文書で本文だけが変わったなら `["review", "stamp"]`、フロントマターが変わったか記録がないなら `["stamp"]`。どちらのコマンドも断る状態では付けない
- `review` と `stamp` の `--format json` に、記録の計画に使った内容のSHA-256（`readSha256`）を加えた。対象は、記録する文書、その依存先、ほかに書き込む文書。`--expect-sha256 <値>` を加え、それが違えば `changed-after-read` で断るようにした。プレビューと書き込みを別に実行しても、その間の変更を検出できる。依存先が記録し直された場合も検出する（ADR-130）。`info` の `features` に `issue-records` と `expect-sha256` を加えた
- VS Codeの拡張機能に、記録の後に変更した文書（`E`）を記録するQuick Fix「Record the change」と、手で追加した文書（`N`）を `stamp` で記録するQuick Fix「Record the document」を加えた。記録が断られたときは、CLIの理由をそのまま通知する（ADR-130）。見直し（意味は同じ、意味が変わった）か見直しでない変更かと、済ませる見直しの依頼を選び、記録の後に変わった依存先も見たかを確認して、CLIのプレビューの差分を確認してから書き込む。記録する人は設定 `adaptrace.actor` で指定する。拡張機能は、`message` の文言ではなく `records` で記録が必要な文書を判定するようにした。`records` のない古いCLIでは、これまでの判定を使う

- コマンド `unrecorded` とMCPのツール `unrecorded_files` を加えた（ADR-133）。どの文書の `resource` と `sources[].resource` からも指されていないファイルを一覧にする。ファイルを指すかは `stale` と同じ規則で決める。対象の範囲は、既定で、バンドルか、その親のディレクトリのうち `.git` のある方（どちらにもなければバンドル自身）で、`--root` で変えられる。バンドルの文書と予約ファイル、隠しファイル、`node_modules`、別のバンドル、`.gitignore` に合うものは除く。`.gitignore` はgitを使わずにファイルとして読む。`adaptrace.yml` に新しいキー `unrecorded_exclude` を加え、一覧から外すパターンを `.gitignore` と同じ書き方で書けるようにした。`format` は変えない。一覧が出ても終了コードは0で、除く範囲が分からないときは `invalid-config` か `unreadable-file` で、バンドルがホームディレクトリかファイルシステムのルートで `--root` がないときは `root-too-wide` で、バンドルがルートの下にないときは `bundle-outside-root` で断る。パスは書いたまま比べ、シンボリックリンクは解決しない。`info` の `features` に `unrecorded` を加えた
- VS Codeの拡張機能に、記録のないファイルの件数をステータスバーに表示する項目を加えた。0件のときは表示しない。選ぶとQuick Pickで一覧を示し、選んだファイルをエクスプローラーで示す。ファイルは開かない。Problemsパネルには出さない。対象の範囲は `unrecorded` の既定と同じで、`--root` は渡さない。その中でファイルを作成・削除したときは、`unrecorded` だけを再実行する。一覧が断られたとき（`invalid-config`、`unreadable-file`、`bundle-outside-root`、`root-too-wide`）は、検証の結果は表示したまま、件数の項目を警告にする。`info` の `features` に `unrecorded` のない古いCLIでは表示しない

### Changed

- プラグインのhookがエージェントに伝える案内を短くした。`validate --strict` で問題が見つかったとき、毎回伝えるのは、基本の決まり（手で書き換えない、`new` と各コマンドを使う、プレビューして承認を得てから `--write` する、ハッシュを手で書かない）だけにした。見つかった問題のコードに関係する詳しい手順は、セッションごとに1回だけ伝える。サブエージェントには、別に1回伝える。文脈が要約された後と、セッションを再開した後は、もう一度伝える。そのため、SessionStartのhookを加えた。サブエージェントの文脈が要約された場合は、もう一度は伝えない。基本の決まりと短い案内だけが伝わるこれまでは、問題にかかわらず、約4,200バイトの同じ案内を毎回伝えていた

## [3.2.0] - 2026-12-16

### Added

- コマンド `config` を加え、`adaptrace.yml` の `timezone` を `--set timezone=<名前>` で書き、`--unset timezone` で削除できるようにした（ADR-118）。既存の行は、値や引用符の形にかかわらず置き換え、キーが2つにならない。名前を確認し、書いた結果を読み直す。`--write` を付けなければ差分を示す
- `info` に `--timezone` を加え、`adaptrace.yml` に `timezone` がないときに、その名前で今日の日付（`bundle.today`）を出せるようにした（ADR-118）。`features` に `config` を加えた
- コマンド `body` を加え、文書の本文だけを出力できるようにした（ADR-119）。`--write` で、`review` と `stamp` の `--body-file` に渡す `<文書>.md.body` に書く。`.body` がすでにあれば上書きせず、`body-exists`（`ask-person`）で断る。`features` に `body` を加えた
- コマンド `index` を加え、文書へのリンクの1行を、そのディレクトリの `index.md` に加えられるようにした（ADR-120）。同じ文書へのリンクがあれば加えない。`index.md` がなければ見出しを付けて作り、親の `index.md` からリンクする。`--remove` でリンクの行を削除する。書く前に変えた後の `index.md` を読み直し、加えたリンクと削除したリンクのほかに読めるリンクが変わるなら、`unsafe-edit` で断る。`features` に `index` を加えた
- `new` に `--files` を加え、`resource` と `sources` が指すファイルのSHA-256を、文書を作るときに記録できるようにした（ADR-122）。`review --files` と同じ値を書く。`features` に `new-files` を加えた
- `sync --format json` の計画に、Backlog.mdのステータスと対応する `state` の一覧（`statuses`）と、対応しない `state` の項目ごとに、Backlog.mdにすでにあるか（`linked`）を加えた（ADR-122）。`features` に `sync-statuses` を加えた

### Changed

- skillは、バンドルに `timezone` がないとき、利用者が `adaptrace.yml` に書くと答えたら `adaptrace config --set timezone=<名前>` で書くようにした（ADR-118）。既存の行の置き換えと名前の確認を手で行う手順を削除した。書かないときは `info --timezone` を実行し直し、`bundle.today` で今日の日付を読む。`today` を追加で実行しない
- skillは、既存の文書の本文を変えるとき、`adaptrace body <文書> --write` で今の本文を `.body` に書き出し、変える箇所だけを変更するようにした（ADR-119）。Readで読んだ本文の全体を書き写す手順と、その確認の手順を削除した
- skillは、新しい文書へのリンクを `adaptrace index` で `index.md` に追加するようにした（ADR-120）。行の形と位置、新しい `index.md` の見出しと親からのリンクを、手で書く手順を削除した。`features` に `index` がない版では、作業を中止する
- skill `adaptrace-adopt` は、代わりの文書の `resource_sha256` を、`stale` の値を写して手で書かず、`new --files` で記録するようにした（ADR-122）。skill `adaptrace-sync` は、`config.yml` を読んでステータスを変換せず、計画の `statuses` と `linked` を使うようにした。`features` に `new-files` か `sync-statuses` がない版では、作業を中止する
- skillは、コマンドに渡す自由な文（`--title`、`--set` の値、`--reason`、`--message`）を、一重引用符で囲むようにした（ADR-123）。二重引用符では、シェルが `` ` `` と `$` を置き換えるためである。例もそろえた
- skillの手順0のうち、どのskillでも同じ手順（実行方法、バンドルの場所と `info`、今日の日付）を、共通の節の「準備」にまとめた。`init` がこのマシンのタイムゾーンを `adaptrace.yml` に書くことを、作る前に伝え、作った後に確認するようにした。`log.md` に記録するかの確認と、追加する行の承認を1回にまとめた。skillの手順が案として示してよいとしたプレビューのエラーは、「CLIが断ったとき」より手順を優先するようにした
- `adaptrace.yml` がない、形式が古い、新しい、読めないときのエラーメッセージを、すべてのコマンドで同じ文にした。これまでは、`log`、`config`、`today` と、文書を書くコマンドとで文が違っていた。移行を求める文は、`adaptrace migrate (outside git, with --no-git)` ではなく、そのバンドルで実行するコマンド（`adaptrace migrate <バンドル>`。gitの外では `--no-git` 付き）を示す。`stale`、`impact`、`progress` の警告も、同じコマンドを示す
- `set` の `sources` の規則を、CLIとMCPの `propose_update` で1か所にまとめた。`--set sources=null` を断るメッセージは、`propose_update` と同じ文になった
- 書き込むコマンドのテキストの出力で、書き込む文書が1つのときは、`--write applies them` ではなく `--write applies it` と示すようにした（`stamp` など）

### Fixed

- MCPのツールが、成功した結果のメッセージ（`validate` と `stale` の助言、`health` の提案、`propose_stamp` の理由など）に、CLIのオプションとコマンドをそのまま示していた。断ったときと同じく、ツールとパラメーターの名前で示すようにした。`health` の重複の提案は `propose_link` の `dedupe` で示す。ツールのないコマンド（バンドル全体の `migrate`、`health --keep` と `--unkeep`）は、これまでどおり「the CLI's」を付けて示す
- `validate` は、本文のリンクを、CommonMarkのパーサー `mdast-util-from-markdown` で読むようにした（ADR-121）。実行時の依存に加えた。これまでの正規表現の読み方とは、次の点が変わる
  - 表示名にエスケープした括弧を含むリンク（`[A \[b\]](a.md)`）、リスト項目の中の定義を、リンクとして読む
  - `` ```npm test``` `` のような行を、コードブロックの始まりと読まない。その後のリンクを確認する
  - 2つ以上のバッククォートで囲んだインラインコード、インデントで書いたコードブロック、複数行のHTMLコメント内のリンクを、読まない
  - 引用、リスト、画像（`![![![...`）、強調の入れ子が極端に深い本文は、解析に時間がかかる（数秒から数分）。ほかのMarkdownのツールと同じく、上限は設けない

## [3.1.0] - 2026-12-15

### Added

- コマンド `log` を加え、`log.md` の今日の見出しに `* **<ラベル>**: <説明>` の1行を追加できるようにした（ADR-116）。見出しと行の位置、今日の日付をCLIが決める。同じ行がすでにあれば書き込まない。`info` の `features` に `log` を加えた
- コマンド `info` を加え、skillが作業の初めに確認すること（版、skillが頼る機能の名前の一覧、バンドルの場所、移行済みか、`timezone`、今日の日付、`adaptrace.yml` のあるディレクトリの候補）を、1回の実行で出力できるようにした（ADR-115）。何も書き込まず、断らない。skillが `--help` の行を照らし合わせたり、`migrate` の出力の読み方を決めたりせずに済むためである
- コマンド `today` を加え、今日の日付を `adaptrace.yml` の `timezone` で出力できるようにした（ADR-114）。`--timezone` で、利用者に確認したタイムゾーンを渡せる。どちらもなければ `no-timezone` で断る。skillが `log.md` の見出しや期日の判断に使う日付を、CLIが日時を書くときと同じ方法で求めるためである。`adaptrace.yml` の `timezone` は、`地域/都市` の形の名前と `UTC` だけを受け付け、`+09:00` のようなオフセットや `JST` のような略称は断るようにした
- `link` に `--dedupe <キー>=<依存先>` を加え、同じキーに2回以上書いた依存先を、最初の記述だけ残して1つにできるようにした（ADR-113）。依存関係は変わらないので、外すだけの `link` と同じく `modified` と `content_sha256` だけを書く。重複していない依存先は `no-duplicate-dependency` で断る。MCPの `propose_link` にも `dedupe` を加えた。`health` が重複を報告する文は、このコマンドを示す
- `adaptrace.yml` にキー `timezone` を加え、Adaptraceが今の日時を書くときのタイムゾーンを、IANAの名前（例：`Asia/Tokyo`）で決められるようにした（ADR-112）。設定があれば、記録、`modified`、`created` の既定の日時、MCPの `propose_*` の日時、`log.md` の日付の見出しを、そのタイムゾーンのUTCオフセットで書く（例：`2026-12-15T10:00:00+09:00`）。設定がなければ、これまでと同じUTC（`Z`）で書く。`--at` で渡した日時は、渡した形のまま書く。知らない名前は、`adaptrace.yml` を読めないときと同じに扱い、書き込みを断る。`init` は、実行したマシンのタイムゾーンを `timezone` に書く。`format` は変えない
- `review` と `stamp` に `--body-file` を加え、既存の文書の新しい本文を渡して、本文と記録を1回で書けるようにした（ADR-111）。`--write` を付けなければ、本文の差分と記録をプレビューする。文書の隣の `<文書のパス>.body` を渡すと、書いた後に削除する。本文を手で先に書かずに、承認したプレビューと同じものを書くためである。`content_sha256` のない文書に `stamp --body-file` で違う本文を書くときは、依存元に初めての版（ADR-103）を渡さない
- `new` に `--at`、`--created-at`、`--created-by` を加え、新しい文書の記録の日時と人を指定できるようにした（ADR-110）。`--body-file` に作る文書の隣の `<文書のパス>.body` を渡すと、文書を書いた後に削除する。skillが新しい文書をすべて `new` で作るためである
- 断るとき、`--format json` なら、標準出力に `{ "refused": [{ path, code, action, message, command }] }` を出すようにした（ADR-107）。`code` は理由のコード、`action` は対処の種類（`fix-command`、`retry`、`ack-dependency`、`record-change-first`、`stamp-first`、`migrate-document`、`migrate-bundle`、`update-adaptrace`、`fix-by-hand`、`ask-person`、`nothing-to-do`）である。標準エラー出力の文と終了コードは変わらない。MCPのツールも、断るときに同じ形のJSONを返す。計画を示してから断るコマンドは、いつもの出力に `refused` を加える。`command` は、`--bundle` を含む、そのまま実行できる形で示す
- `health --keep` と `--unkeep` で、提案を残すと決めたことを、その文書のフロントマターの `health_kept` に記録できるようにした（ADR-106）。`health` は、記録した提案を消さずに「Kept:」の下に理由と一緒に示す。JSONでは、その提案に `kept` が付く。一致する提案がなくなった記録は `unmatched-kept` として示す。`health_kept` は内容のハッシュに入らず、書くと `modified` だけが変わる。`set` は `health_kept` を断り、`validate` は形の違う値を `invalid-health-kept` で警告する

### Changed

- skill `adaptrace-supersede`、`adaptrace-minutes`、`adaptrace-weekly`、`adaptrace-review` は、CLIが断ったときの対処を、英語のメッセージの文言ではなく、`refused` の `code` で決めるようにした。今のCLIが出さないメッセージ（コミットしていない移動）の扱いを削除した。`adaptrace-record` と `adaptrace-minutes` は、意味を変えない言い回しの修正を、利用者に確認してから `review --by human:<ID>` で記録するようにした。各skillの「パスの書き方」に、コマンドに渡すパスは先頭の `/` と `.md` があってもなくてもよいことを書き、例を `.md` 付きにそろえた
- skillは、バンドルに `timezone` がないとき、手順0で利用者にタイムゾーンを確認し、`adaptrace.yml` に書くかを尋ねるようにした。書かないときは、記録の日時がUTC（`Z`）になることを伝え、`today` と `log` に `--timezone` を付ける。`human:<ID>` は、利用者に尋ねるか、確認を得てから使う。任されたときは、既存の記録の `human:<ID>` を候補として示し、本人に選んでもらう。skill `adaptrace-change-decision` と `adaptrace-minutes` は、`.body` を、Readで読んだ本文から作り、差分がないことを確認してから変更を加える
- skillの共通の節のうち、場面を限って使う決まり（CLIが断ったとき、依存関係を変えるとき、見直しを記録するとき、日時の記録の例外の扱い）を、各skillのフォルダの `reference.md` に移した（ADR-117）。SKILL.mdには、どの場面でどの節を読むかの案内を残した。共通の節は約36KBから約19KBになった。英語の参考訳は `docs/skills/reference.en.md`
- skillは、`log.md` への1行を `adaptrace log` で書くようにした（ADR-116）。日付の見出しの順、見出しを作る位置、行の形を手で書く手順を削除した。追加する行は `log` のプレビューで示し、承認を得てから `--write` で書く
- skillは、作業の初めの確認を `adaptrace info --format json` の1回の実行で行うようにした（ADR-115）。`--help` の出力を決まった行と照らし合わせる版の確認と、`migrate --format json` の `config` が `null` かで移行済みを読む手順を削除した。版は `features` の名前で、移行済みかは `bundle.config` で、今日の日付は `bundle.today` で読む。バンドルが見つからなければ、`candidates` を示して利用者に確認する
- skillは、原則として `--at` を付けず、記録の日時をCLIに任せるようにした（ADR-112）。手順0で今の日時を取得して各コマンドに渡す手順を削除した。手順0の日時と今の日時が混ざると、`at-before-record` で断られることがあったためである。`--at` を付けるのは、`adaptrace-adopt` で元の日時を残すときと、記録のない文書に内容を書いた日時で最初の記録を書くときだけである。`adaptrace-minutes` は、新しい判断に依存する文書を、`supersede` で置き換えた後に作る。`supersede` が新しい判断の `generated` を書き直しても、同じ作業で作った文書が見直しの対象にならないためである。今日の日付は、`date` コマンドではなく `adaptrace today` で求める（ADR-114）。`timezone` がなければ、利用者にタイムゾーンを確認して `--timezone` で渡す。`occurred_at` のタイムゾーンの候補も、そのタイムゾーンにする。`adaptrace-health` は、同じキーに2回書いた依存先を、手で外さずに `link --dedupe` で1つにする（ADR-113）。どのskillも、`link --dedupe` と `today` のない版では作業を中止する
- skillが既存の文書の本文を変えるときも、手で書き換えず、新しい本文を文書の隣の `<文書のパス>.body` に書き、`review` か `stamp` に `--body-file` で渡すようにした（ADR-111）。プレビューが本文の差分と記録を示すので、その出力で承認を得る。共通の節から、本文を書いた後にプレビューを承認した内容と比べる手順を削除した。前の操作を書いた後でなければ実行できないプレビュー（`link` の後の `review --body-file` など）だけ、比べる手順を残した。hookの案内とエージェント向けのガイドも合わせた
- skillが新しい文書を作るときは、フロントマターを手で書かず、すべて `new` で作るようにした（ADR-110）。本文を作る文書の隣の `<文書のパス>.body` に書き、`new --body-file` で渡す。`adaptrace-adopt` は、`--at`、`--created-at`、`--created-by` で元のファイルの日時と作者を残し、`migrate <文書> --by` を使わなくなった。取り込んだ文書の `modified` は、元のファイルを最後に変えたコミットの日時と作者になる。共通の節とプラグインのhookの案内から、手で作る文書の決まりを削除した
- skillの共通の節で、CLIが断ったときの扱いを、英語のメッセージの断片ごとではなく、`refused` の `action` ごとに書いた（ADR-107）。書き込むコマンドが断ったら、`--write` を外し、`--format json` を付けて実行し直し、`refused` を読む。メッセージの文言を変えても、skillが対処を見つけられる

### Fixed

- `review` と `stamp` は、`--body-file` に空のファイル（空白だけのものを含む）を渡すと断るようにした。これまでは本文を消し、`review` では意味を変えない修正として記録していた。MCPの `propose_review` と `propose_update` は、すでに断っていた
- `sync` は、同期した後のバンドルに新しいエラー（Backlog.mdの依存関係による循環依存など）が出るなら、プレビューでエラーとして示し、終了コードを1にするようにした。`--write` では `change-has-errors` で断り、何も書かない。ほかの書き込むコマンドと同じ扱いである。skill `adaptrace-sync` も、断られたときの扱いを加えた
- 書き込む直前の確認（ADR-105）で断るときは、`--format json` の出力で、いつもの出力に加えて、`refused` にも断った理由（`changed-after-read`、`action: "retry"`）を示すようにした（ADR-107）。終了コードは1のまま
- 既存のファイルを書き換えるコマンド（`stamp`、`set`、`link`、`review`、`supersede`、`migrate`、`sync --write`）は、書き込む直前に、計画したファイルが読んだときから変わっていないかを確認し、変わっていれば何も書かずに断るようにした（ADR-105）。これまでは確認せずに上書きしたので、2つのコマンドを同時に実行したときや、読んでから書くまでの間に人が保存したときに、その変更が消えた。終了コードは1である

## [3.0.0] - 2026-12-13

互換性のない変更があるので、メジャーバージョンを上げた（ADR-075）。v2.0.0で予告したとおり、gitの検査を削除した。

- **記録のない変更を、文書のキー `content_sha256` だけで調べるようになった**（ADR-082、ADR-086）。gitの履歴は読まない。`content_sha256` のない文書は、`validate` が `missing-content-hash` で示し、`--strict` では失敗にする。記録と依頼の項目には `sha256` を書かなくなった。ハッシュに入る内容のキーは、単純な書き方に限る（ADR-091）
- **書き込むコマンドは、移行していないバンドルと、規則に合わない文書を断るようになった**（ADR-082、ADR-084）。バンドルのルートに `adaptrace.yml` が必要である。断るときは、理由と対処を示す
- **`migrate-dates` と `stamp --backfill` を削除し、`adaptrace migrate` にまとめた**（ADR-082、ADR-085）
- **依存先を見直した時点の版を、文書のキー `dependency_versions` に記録するようになった**（ADR-088、ADR-092）。`stale`、`impact`、`progress`、`assess`、記録の前の確認は、日時でなくこの版で比べる（ADR-101）。データ形式の版（`adaptrace.yml` の `format`）は2である
- **記録の手段を、`review`（見直し）、`stamp`（見直しでない変更）、`migrate`（移行と修正）の3つにした**（ADR-089）。`settle`、`stamp --verified`、`stamp --ack`、MCPの `propose_settle` を削除した。`settle --because` は `review --because`、`settle --changed` は `review --meaning-changed`、`stamp --verified` は `review` で置き換える。依頼を残したまま言い回しの修正を記録するときは `review --keep-requests` を使う
- **依存関係の変更の記録を改めた**。依存関係を外すだけの `link` は、`modified` だけを書く（ADR-090）。外したことで意味が変わったときは `--meaning-changed` を付ける（ADR-093）。`sync` の取り込みで `depends_on` だけが変わったときも、`link` と同じく記録する（ADR-096）
- **記録する人を省略できなくなった**。`supersede --by`、MCPの `propose_supersede` の `by`、`assess --llm` の `--by` が必須である。`supersede` が新しい文書の `generated` を進めるときは、`by` も `--by` にする（ADR-100）
- **コマンドが読まないオプションは、すべて使い方の誤り（終了コード2）になった**。MCPのツールも、知らない引数を断る。バンドルや文書の状態による拒否は、終了コード1になった（ADR-095）
- **MCPの `propose_update` の機能を絞った**（ADR-076、ADR-078）。`review`、`resources`、依存関係のキー、記録のキーを受け付けず、`by` が必須になった。見直しの記録は `propose_review`、依存関係の変更は `propose_link` か `propose_supersede` で行う
- **JSONのキーを改めた**。`stale` と `impact` の `reviewedVersion`、`progress` の `review` と `changed`、`coverage` の `coverage` と `counts` などである（下の「Changed」）

v2.0.0から更新するときは、次の順で進める。

1. CLIをv3.0.0に更新する（`bun add -g github:yutaponium/Adaptrace#v3.0.0` など）。プラグインより先に更新する。プラグインのskillは、v2.0.0のCLIにない `review`、`set`、`migrate` を使うためである
2. バンドルの変更を、すべてコミットするかstashする。コミットしていない変更があると、`migrate` は断る
3. バンドルごとに、gitのcloneの中で `adaptrace migrate <バンドル>` を実行し、差分を確認してから `--write` を付けて実行する。コピーしたバンドルでは、gitの日時を使えない。浅いcloneでは断るので、`git fetch --unshallow` で履歴を取得してから実行する。`--no-git` は、gitで管理していないバンドルにだけ使う
4. `Left as they are` と `Still not following the rules` に出た文書に対処する。内容が記録のとおりだと確認した文書は `adaptrace migrate <文書>... --by <actor> --write` で記録する。そうでなければ、見直してから `adaptrace migrate <文書> --reviewed --by <actor> --write` を1文書ずつ実行する。意味が変わったときは `--meaning-changed` を付ける
5. `adaptrace stale` を実行する。gitの日時で依存先より古かった文書は、`never reviewed against it` と示される。見直してから、`adaptrace review <文書> --ack <依存先> --by <actor> --write` で記録する。依存先が複数あれば、`--ack` をそれぞれに付ける（例：`--ack /requirements/login.md --ack /decisions/adr-003.md`）。v2.xで書いた見直しの依頼も、`review` で済ませる
6. 移行の差分を、1つのコミットにまとめる
7. プラグインを更新する。見直しの記録には `adaptrace review`、フロントマターの変更には `adaptrace set` を使う
8. スクリプト、CI、MCPのクライアントを修正する
   - 削除したコマンドとオプション：`settle` と `stamp --verified` は `review` に、`migrate-dates` と `stamp --backfill` は `migrate` に書き換える。MCPの `propose_settle` と `propose_stamp` の `verified: true` は、`propose_review` に変える
   - 記録する人：`supersede` と `assess --llm` に `--by` を付ける
   - 終了コード：状態による拒否は1、使い方の誤りは2である
   - MCPの知らない引数は断られる。引数の名前を確かめる
   - JSONのキーの改名（上の一覧と「Changed」）
   - CIの `fetch-depth: 0` は要らなくなった

### Added

- `link` に `--meaning-changed` を追加した（ADR-093）。MCPの `propose_link` では `meaningChanged`。依存関係を外すだけの変更に付けると、`generated` を書き、依存元を見直しの対象にする。`dependency_versions` は外すだけのときと同じく、外した依存先の項目だけを削除する。`--add` と一緒に付けるときは `--reviewed` も要り、意味の変わった見直しとして記録する。下書きでは使い方の誤りにする
- 文書のキー `dependency_versions` を追加した（ADR-088、ADR-092）。依存先ごとに、文書を最後に見直した時点の版を記録する。版は、依存先の最新の `generated` の `by` と `at` で、そのまま書く。`generated` を書く記録（意味の変更）だけで変わる。各項目には、項目を書いた時点の文書自身の `content_sha256` の短縮形（`of`）も書く。`of` が今の内容と合わない項目は、見直していないものとして扱う。そのため、内容の変更と見直しを別のブランチで行ってマージすると、項目の行が競合し、見直していない内容に見直しが付かない。項目を残す書き込みで内容が変わったときは、`of` を新しい内容に書き直す。等しいかどうかだけで比べ、日時の前後は使わない。見直しの記録（`review`、`link --reviewed`、`migrate --reviewed`）は、すべての依存先の今の版を書く。ただし、書き込みの後に残る見直しの依頼の依存先と、廃止した依存先は、見直していないので、編集と同じく版を変えない。`assess` の `verified` の更新案は、判定した依存先の今の版を書く（ADR-094）。編集の記録（`stamp`、`set`、依頼を書く `link`、`supersede`、`sync` の取り込み）は、今の値を残す。新しい文書には、すべての依存先の今の版を書く。記録のなかった文書に初めて記録（`generated`）を書くときは、書き込みの前から依存していた依存先のうち、項目のないものに今の版を書き、すでにある項目は残す。`supersede` が引き継がせた依存先と `sync` が取り込んだ依存先には書かない。記録のないまま残る編集と見直しの依頼は、版を書かない（ADR-090）。`assess` の `generated` の更新案は、判定した依存先だけを今の版にする。データ形式の版（`adaptrace.yml` の `format`）を2にした。`migrate` は、版を2に上げるときに一度だけ日時から値を入れ、`migrate <文書> --by` は、ハッシュを追加した文書とその依存元に、欠けた値を日時から入れる。意味を変えない書き込み（`verified` の記録、依頼を書く `link`、`supersede` が付け替える依存元）は、内容が変わっても依存元を古くしない。`content_sha256` のない依存先とは比べない。`generated` のない依存先は、最も古い `verified` から版を作る。使える記録のない依存先とは比べない。今の `generated` と同じ `by` と `at` の記録は断る。`validate` は、形の違う値を `invalid-dependency-versions` で警告する。`stale`、`impact`、`progress` は、版が2より古いバンドルで `migrate` を案内する警告を出す（MCPでは `warning`）
- `adaptrace migrate` を追加した（ADR-082）。バンドルを、このバージョンのデータ形式にそろえる。`migrate-dates` と `stamp --backfill` の処理を1つの計画で行い、バンドルのルートに設定のファイル `adaptrace.yml`（`format: 2`）を作る。移行の後も規則に合わない文書を、理由と対処の案内とともに示す。gitを使うのは、移行前のバンドルに対する初回の移行だけで、移行した後のバンドル全体の `migrate` は、v2.xが記録に書いたハッシュから `content_sha256` を追加するほかは、一覧を示すだけにする（ADR-085、ADR-086）。gitの外のバンドルは `--no-git` で移行する。`--format json` では、文書ごとの対処の種類を `remedy` に示す（ADR-084）。移行が済んだバンドルで、`migrate <文書>... --by` は人の確認を根拠にハッシュを追加し（gitでは確認しない）、`migrate <文書> --reviewed --by` は、人が文書の全体を見直したことを根拠に記録を作り直す（ADR-084）。見直しの依頼、旧形式の `timestamp`、`by` か読める `at` のない記録を削除し、今の内容を `verified` に記録して `content_sha256` を書く（ADR-086）。`--meaning-changed` のとき、使える `generated` が残らないとき、記録の後にタイトルや依存関係のキーを手で変えたことがハッシュで分かるときは `generated` に記録する。旧形式の `timestamp` は、最新の記録でなくても削除する。`created` のない文書には、最も古い記録の日時で `created` を書く。記録のない文書も記録できる。バンドル全体の移行は途中まで行わない。gitの中では、浅いcloneでなく、バンドルにコミットしていない変更がないことを前提とし、満たさなければ何も書き込まずに断る。`adaptrace.yml` があるディレクトリをバンドルのルートとする（ADR-083）
- `adaptrace init` が、`adaptrace.yml` も作るようにした。既存のバンドルでは作らず、`adaptrace migrate` を案内する行を出力する
- skill `adaptrace-adopt` は、元のファイルの日時を残して手で書いた記録に、取り込んだ直後に `migrate <文書>... --by` でハッシュを追加する。コミットを待たずに、`missing-content-hash` が出なくなる（ADR-079、ADR-085）。移行前の既存のバンドルでは、文書を書く前にバンドル全体の移行を案内し、移行が済むまで進まない。`modified` は手で書かず、`migrate` に書かせる
- skillの共通の書き方：削除した `stamp --backfill` と `migrate-dates` の案内を、`migrate` の案内に置き換えた。書き込むコマンドが共通の検査で断ったときは、メッセージの案内を利用者に示す。`migrate <文書> --by` は、内容が記録のとおりだと利用者が確認した文書にだけ使う。各skillは、文書を書く前に `migrate --bundle <バンドル> --format json` を `--write` なしで実行し、`config` が `null` でなければ、バンドル全体の `migrate` を実行せずに利用者に移行を案内する。新しい文書を手で作るときは `created` だけを書き、`generated` と `content_sha256` は `stamp` に書かせる。手で `generated` を書いた文書には `content_sha256` がなく、`stamp` が共通の検査で断るためである。skillの例からも、手で書く `generated` を削除した
- `adaptrace set <文書>` を追加した（ADR-078）。フロントマターのキーを、依存関係のキーと記録のキーを除いて、`--set key=value` と `--unset key` で変える。`title` か `sources` が変わったら `generated` を、ほかのキーだけなら `modified` だけを書く。依存関係のキーは `link` を、記録のキーは `stamp` などを案内して断る。人が手で変えるのは本文だけにし、フロントマターをコマンドで変えられるようにするためである
- `adaptrace review <文書>` とMCPの `propose_review` を追加した（ADR-077）。見直しを記録する。利用者が指定するのは、本文の意味が変わったか（`--meaning-changed`）、済ませる依頼（`--because`）、ファイルも見直したか（`--files`）だけである。`verified` と `generated` のどちらを書くかと、どの依頼を外すかは、文書の状態から決める。`status: draft` の文書、依頼のない文書、手で本文の言い回しを修正した文書も記録する。`--keep-requests`（MCPでは `keepRequests`）では、依頼を残したまま言い回しの修正を記録する（ADR-089）。ただし、記録なしに `title`、依存関係のキー、`sources` が変わった文書は、`--meaning-changed` があっても断る。人が手で変更するのは本文だけとし、これらのキーはCLI、MCPのツール、skillで変更するためである（ADR-078）。規則に合わない文書は、ほかの書き込むコマンドと同じく、共通の検査で断る（ADR-082）
- MCPに、`propose_link`、`propose_stamp`、`propose_supersede` を追加した（ADR-076）。CLIの `link`、`stamp`、`supersede` と同じ処理で案を作り、ファイルには書き込まない。シェルを使えないクライアントでも、依存関係の変更を見直しの依頼として記録し、判断を置き換えられる
- `link --remove` で `supersedes` を外せるようにした（ADR-089）。外すだけなので編集として記録し、依存元を見直しの対象にしない。`supersedes` の追加は、今までどおり `supersede` で行う
- MCPに `propose_migrate` を追加した（ADR-089）。CLIの `migrate <文書> --by` と `--reviewed` と同じ処理で、文書を1つ規則に合わせる案を作る。MCPだけのクライアントでも、`review` と `stamp` が断る文書を規則に合わせられる。バンドル全体の移行は、CLIで行う

### Removed

- `adaptrace settle` と `stamp --verified`、`stamp --ack` を削除した（ADR-089、互換性のない変更）。見直しの記録は `review` で書く。`settle --because <文書>` は `review --because <文書>`、`settle --changed` は `review --meaning-changed`、`stamp --verified` は `review` で置き換える。依頼を残したまま言い回しの修正を記録するときは `review --keep-requests` を使う。循環依存で `supersedes` を外すときは、`link --remove supersedes=<文書>` を使う。`stamp` は、見直しでない内容の変更を `generated` で記録する。MCPでは、`propose_settle` と、`propose_stamp` の `verified` と `ack` を削除した。`propose_stamp` に `verified` か `ack` を指定すると断る
- `set` の `--ack` と、MCPの `propose_update` の `ack` を削除した（ADR-088）。内容を変えても編集の記録なので、依存先の見直しを記録せず、確認も要らない。指定すると使い方の誤りにする
- gitの検査（互換性のない変更）：`validate` は、記録にハッシュ（`sha256`）のない文書の更新漏れを、gitの履歴で調べなくなった（ADR-064、ADR-070、ADR-075）。`supersede` の付け替えを見分ける推測と、`stale-generated-skipped` もあわせて削除した。`validate` は、gitの履歴を読まない。CIで `fetch-depth: 0` を指定する必要はない
  - ハッシュで調べられない文書は、`missing-content-hash` で示す。記録か見直しの依頼があり、`content_sha256` がない文書である（ADR-086）。`--strict` でなくても示し、`--strict` では終了コードを1にする。v2.xでは、`--strict` のときだけ示し、終了コードを変えなかった
  - 書き込むコマンドは、ハッシュで記録のない変更を判定できない文書を断る（下の「Changed」にある共通の検査）。記録のない変更があるかを判定できず、新しい記録がそれを記録済みとして扱ってしまうためである。先に `adaptrace migrate` でハッシュを書く
  - `content_sha256` が知らない方式の文書も、調べられないので `missing-content-hash` で示す
  - `supersede` は、付け替える依存元に、ハッシュで分かる記録のない変更があるときも断る。v2.xでは、ハッシュのない依頼を書き、gitの検査に任せていた。v3.0.0では、記録のない依存元にも依頼を書き、`content_sha256` を付け替えた後の内容のハッシュにする
  - `adaptrace migrate-dates` と `stamp --backfill` を削除した（ADR-082）。どちらの処理も `adaptrace migrate` が行う。`stamp --format json` とMCPの `propose_stamp` の出力から、`backfill` のキーを削除した
  - `supersede` は、HEADの版と比べて日時を1秒後にする調整と、コミットしていない移動の確認を行わなくなった

### Changed

- `stamp` が記録のない文書の内容をそのまま記録して、初めて版ができたときは、記録があってその文書の項目がない依存元に、その版を書くようにした（ADR-103）。依存元には `dependency_versions` の項目と `modified` だけを書く。これまでは、依存元を先に記録すると依存先の項目がなく、依存元が `stale` に出た。記録する順番で結果が変わっていた。内容をそのまま記録するとは、`content_sha256` がない手書きの文書を記録することである。内容や意味を変える書き込み（`supersede`、`link`、`sync`、`set`、`assess` の更新案、`review --meaning-changed`）では書かない。依存元はその変更を見ていないためである。`stamp` の出力とJSONでは、項目を書いた依存元の `record` を `dependency_versions` とする。出力の見出しには、初めての版を受け取る依存元の数を加え、依存元の行には依存先の文書を示す。skillの共通の節「CLIが断ったとき」の `has no record of its content` の項も、この動作に合わせた。
- `supersede` で新しい文書の `generated` を進めるときは、`by` も `--by` の値にするようにした（ADR-100）。これまでは `at` だけを進め、`by` は元の作者のまま残していた。新しい文書を書いた人が、置き換えの日時に変えたという記録になっていた
- 下書き（`status: draft`）の依存関係の変更を、`sync` の取り込みと `supersede` でも `link` と同じく記録するようにした（ADR-096）。`sync` は、下書きに取り込んだ依存先の今の版を `dependency_versions` に書く。これまでは書かず、下書きが `stale` に出ていた。`supersede` は、付け替える下書きに見直しの依頼を書かず、`generated` を `--by` と書く日時で進める。これまでは依頼だけを書き、下書きに依存する文書が `stale` に出なかった
- `link --reviewed` は、記録のない文書を `review` と同じく断るようにした。`assess` も、記録のない文書には `verified` の案を作らない。これまでは `verified` だけを書き、`validate` が警告する文書ができていた。`--meaning-changed` を付けて `generated` で記録するか、先に `stamp` で記録する
- `assess` は、依存先が変わったかを `stale` と同じく `dependency_versions` の版で判定するようにした（ADR-101、互換性のない変更）。これまでは、依存元を最後に変えたコミットとの差分が空なら、LLMを呼ばずに `none` とし、`verified` の案を作っていた。依存先と依存元の変更を1つのコミットに入れると、見直していない変更が見直し済みになった。版が変わっていて、依存元のコミットの依存先が見直したときの版でなければ、前の版を不明（JSONの `change` は `null`）としてLLMに判定させる。差分が変更の一部しか示さないためである。LLMを呼ばないのは、版が同じで、依頼もなく、差分も空のときだけで、更新案は作らない。JSONの各要素に `version`、`reviewedVersion`、`since` を追加した。MCPの `assess_context` も同じ
- `assess --llm` は `--by` を必須にした（互換性のない変更）。更新案は見直しや変更を記録するので、`review`、`stamp`、`supersede` と同じく、記録する人を推測しない。環境変数 `ADAPTRACE_LLM` でLLMのコマンドを渡すときも同じである。`--llm` を使わない `assess` は、案を作らないので `--by` は要らない
- `supersede` の `--by` と、MCPの `propose_supersede` の `by` を必須にした（互換性のない変更）。置き換えを判断した人を記録するためで、`stamp`、`link`、`review` と同じである。これまでは省略でき、`adaptrace/<版>` を書いていた。文書を作る `new`、`extract`、`meeting` とMCPの `propose_document` は、今までどおり省略できる
- 初回の `migrate` で `dependency_versions` を入れるときは、gitから補った日時でも依存先と比べるようにした（ADR-099）。v2.xで日時のなかった文書のうち、gitの日時で依存先より古いものは、移行の後に `stale` の `older-than-dependency`（`since: never`）に出る。先にv2.xの `migrate-dates` を実行してから移行しても、同じ結果になる。`verified` だけの文書もgitの日時で比べるので、v2.xの `stale` が `verified` の日時で示していた変更が、移行の後に示されないことがある。これまでは、移行の前に日時のなかった文書を比べず、すべての依存先に今の版を書いていた
- 意味の変更は、本文の変更を伴わなくてもよいとした（ADR-098）。`review --meaning-changed` は、内容が記録のときのままでも、最後の見直しの後に変わった依存先（`stale` の `older-than-dependency`）か見直しの依頼がある文書では、`generated` を書く。`--ack` の確認は行う。どちらもない文書は、今までどおり断る。`migrate --reviewed --meaning-changed` とMCPの `propose_review`、`propose_migrate` も同じである。`stamp` が内容が変わっていないと断るメッセージで、`review --meaning-changed` を案内する
- 記録のない文書に初めて記録するときは、見直しの記録（`review --meaning-changed`、`link --reviewed`、`migrate --reviewed`、`assess` の `verified` の更新案）でも `--ack` を求めないようにした（ADR-097）。`stamp` と同じく、依存先の今の版に照らして書いたとみなす。`stale` が依存先と比べていない文書なので、記録によって隠れる変更がないためである
- `sync` の取り込みで、題と本文が変わらず `depends_on` だけが変わったときは、`link` と同じく記録するようにした（ADR-096、互換性のない変更）。依存先を追加したときは、そのタスクに見直しの依頼を書き、`generated` を進めない。外すだけのときは、`modified` と `content_sha256` だけを更新する。外した依存先についての見直しの依頼は削除する。依存元は見直しの対象にならない。これまでは `generated` を進め、依存元すべてを見直しの対象にしていた。`status: draft` のタスクでは、今までどおり `generated` を進める。`content_sha256` のないタスクは、`link` と同じく取り込まずに理由を示す
- `stale` の `older-than-dependency` と `impact` の各文書に、比べた結果を加えた（ADR-092）。JSONでは、依存先の今の版（`version`）、見直したときの版（`reviewedVersion`）、変わったとみなす理由（`since`：`never`、`dependency`、`content`）。テキストでも、理由と版を示す。MCPの `stale` と `impact` も同じ
- `content_sha256` の `v1` の内容のキー（`title`、依存関係のキー、`sources`）は、単純な書き方に限る（ADR-091、互換性のない変更）。最上位の行に、1行のスカラー、1行のリスト、そのブロック形式のリストで書く。`sources` の項目は、それらを値に持つマッピングでもよい。複数行のスカラー、ブロックスカラー、タグ、アンカー、マージキーなどを使った文書は、`validate` のエラー（`non-json-content`）にする。文字列でないキー、重複したキー、有限でない数、YAML 1.2のコアスキーマとBunで読んだ値が違うもの（`-0x1f` など）も同じである。これらはYAMLのパーサーによって読み方が違い、ほかの実装が同じハッシュを計算できないためである。手で修正してから記録する。これらの文書には、どのコマンドも `content_sha256` を書かない。単純な書き方の文書では、記録済みの値は変わらない。Adaptraceのコマンドは、YAMLがそのまま書くことを許さない文字（C1制御文字、値の中のバイトオーダーマーク、U+FFFE、U+FFFF）を、エスケープして書く
- 依存関係を外すだけの `link` は、見直しでなく編集として記録するようにした（ADR-090、互換性のない変更）。`verified` も `generated` も書かず、`modified` と `content_sha256` だけを更新する。`--format json` の `record` は `modified` になる。外す前に変わっていたほかの依存先を見直したと宣言する必要（`--ack`）はなくなり、`--ack` を指定すると使い方の誤りにする。これまでは見直しの記録として、すべての依存先の今の版を書いていた
- `stale` の `older-than-dependency`、`impact` の `needsReview`、`progress` の依存先との比較、記録の前の確認（`--ack`）は、日時でなく `dependency_versions` で比べる（ADR-088、ADR-092）。依存先の今の版が記録と違うか、項目の `of` が文書の今の内容と合わないか、記録がなければ、最後の見直しの後に変わったとみなす。これまでは、ブランチのマージ、`stamp`、`sync` の取り込みで記録の日時が依存先を追い越すと、見直していない変更が示されなかった。`impact` は、経路上の依存先が見直しを待つ文書にも `needsReview` を付ける。変更要求の `received_at` との比較は、日時のまま残す
- 内容のハッシュの置き場所（互換性のない変更）：記録のない変更は、文書のキー `content_sha256` だけで判定するようにした（ADR-086）。値は、Adaptraceが最後に書いた、または記録した時点の内容のハッシュである。`generated`、`verified`、`review_requested` の項目には `sha256` を書かない。最も新しい項目を日時で推測する判定がなくなり、同じ日時の記録と依頼、読めない日時の場合分けもなくなった
  - 内容を書き換えるか記録するコマンドは、書いた後の内容のハッシュを `content_sha256` に書く。書き込む前に記録のない変更があれば、その変更を記録するコマンド（`stamp`、`review`、`migrate --reviewed`）だけが書ける
  - `content_sha256` は独立した1行なので、記録の項目を書き換えない。コメントや引用符で囲んだキーがある記録にも追加できる
  - `content_sha256` を安全に書き換えられない文書（`content_sha256` の行にコメントがあるなど）は、書き込むコマンドが断る。古いハッシュを残したまま書き込まないためである
  - `migrate` は、v2.xが項目に書いた `sha256` のうち、最も新しい項目が今の内容と一致する文書に `content_sha256` を追加する。移行が済んだバンドルでも、バンドル全体の `migrate` のたびに行う。項目の `sha256` は削除しない。最も新しい項目の `sha256` が今の内容と違うか読めない文書は、gitや人の確認でも追加せず、見直して `--reviewed` で記録するよう示す。後のバージョンの方式の `sha256` なら、Adaptraceの更新を示す
  - `assess` は、記録のない変更がある依存元に更新案を出さない（`withheld`）。更新案の記録が、その変更を記録済みにしてしまうためである
  - `content_sha256` があれば、記録のない文書も `stale-generated` で調べる。`supersede` が見直しの依頼とともに書いた文書である
  - 内容を手で以前の記録の時点に戻した場合も、`stale-generated` を示す。見直しの依頼を手で削除しても、警告しなくなった（ADR-067の動作の変更）
  - `sync` は、記録のない変更があるタスクに、内容を変える取り込みをしない（ADR-087）。`--resolve backlog` を付けても同じである。そのタスクだけを外し、`errors` に理由と対処を示す。`state`、タグ、`backlog.fields` だけの取り込みと、書き出しは行う。これまでは取り込み、手の変更を `content_sha256` に入れて記録済みにしていた
- 書き込むコマンドの共通の検査（互換性のない変更）：文書を書き込むコマンドは、最初にバンドルの `adaptrace.yml` を読み、規則に合うかを検査するようにした（ADR-082）。`adaptrace.yml` がないか、読めないか、`format` がこのバージョンと違うバンドルには書き込まない。書き込む文書が規則に合わなければ、理由と対処の案内を示して断る。案内は、理由ごとに決めた対処の種類（`migrate`、`migrate --reviewed`、手での修正、Adaptraceの更新）から作る。記録と依頼の問題は、ハッシュの追加を除いて `migrate --reviewed` で修正する。手での修正は、`validate` のエラーと、読めないか安全に書き換えられないフロントマターだけにする。案内は、`validate`、`migrate`、`sync`、`assess`、MCPのツールでも同じにする（ADR-084）。対象は `stamp`、`set`、`link`、`review`、`supersede`、`new`、`extract --write`、`meeting --write`、`sync --write` と、MCPの `propose_*` のツールである。`new`、`extract`、`meeting`、`propose_document` は、作る文書の内容を検査する。`supersede` は、新しい文書、古い文書、付け替える文書を検査する。`sync` は、規則に合わないタスクだけを除き、ほかのタスクは変換する。`assess` は断らず、規則に合わない文書に更新案を出さない（`withheld`）。`init` と `migrate` は対象外である。検査するのは記録と見直しの依頼の形式で、`validate` のエラーは、これまでどおり各コマンドが判定する。検査で断るので、文書の来歴で処理を分ける分岐は削除した。ハッシュのない依頼や記録を扱う分岐と、その案内である
- skill `adaptrace-adopt` の手順の不足を補った
  - 取り込みの後の確認を `validate --strict` にした。型ごとの推奨キーを差分に含める
  - Decisionにも、元の文書に判断の状態があれば `state` を書く。要件を実現する判断は、`satisfies` に加えて、根拠として同じ要件を `derived_from` でも指す
  - 新しい型のディレクトリ名と、`index.md` の見出しの決め方を追加した
  - `resource_sha256` を手で書く場合と、取り込みのために本文を変える場合の扱いを追加した
  - `git add` の対象を決めた。Backlog.mdで運用しているときは、`sync` で書き出すかを提案する
- MCPの `propose_update`（互換性のない変更）：`adaptrace set` と同じ処理で案を作るようにした（ADR-076、ADR-078）。`set` と違い、`body` で本文も置き換えられる
  - `review` と `resources` を削除した。見直しの記録は `propose_review`（ファイルのハッシュは `files: true`）で行う。`false` 以外の値を渡すと、無視せずに断る
  - 依存関係のキーは断る。`propose_link` か `propose_supersede` を使う
  - 記録のキー（`created`、`generated`、`verified`、`modified`、`timestamp`、`review_requested`、`resource_sha256`、`content_sha256`）は断る。これまでは、日時のキーを黙って無視し、`review_requested` は削除だけを受け付けていた
  - `by` を必須にした
  - 本文、`title`、`sources` の変更は、`set` と同じ条件で断る。最新の記録の後に記録なしに内容が変わった文書、`validate` のエラーがある文書、規則に合わない文書（共通の検査）である。文書より後に変わった依存先があるときは、`ack` で示す
  - メッセージは、CLIのコマンドではなく、MCPのツールの名前で案内する
  - `sources` は、題（文字列か、`title` だけのマッピング）のリストだけを受け付ける。`resource` や `url` を持つ出典は、`set` と同じく手で加え、`propose_stamp` で記録する
- `adaptrace set`：`resource` を同じファイルの別の書き方（`./` を付けるなど）に変えたときは、`resource_sha256` を残すようにした。これまでは、別のファイルへの変更として削除していた
- コマンドが読まないオプション（互換性のない変更）：すべてを使い方の誤り（終了コード2）にした。v2.0.0では、一部のオプションだけを使い方の誤りにし、ほかは黙って無視していた。メッセージは、そのオプションを読むコマンドを挙げる（例：`--write is only for ...`）。v3.0.0で行うと決めていた変更である
- JSONのキー（互換性のない変更）：`stale` と `impact` の、見直したときの依存先の版を `reviewed` から `reviewedVersion` に改めた。`updated` の `reviewed`（最後に見直した日時）と同じ名前だったためである。`progress` の各文書の状況を `status` から `review` に、見直した後に変わった依存先を `newer` から `changed` に改めた。`coverage` の要件の状況を `status` から `coverage` に改めた。集計の `byStatus` も `counts` に改めた（`progress` の `counts` とそろえた）。`status` はライフサイクルのキーなので、ほかの意味に使わない（ADR-008）。MCPの `impact`、`stale`、`progress`、`coverage` も同じ
- 終了コード（互換性のない変更）：バンドルや文書の状態で書き込みを断るときは、終了コード1にし、メッセージだけを出すようにした（ADR-095）。共通の検査、記録のない変更、`--ack` の不足、変えるものがないこと、`migrate` のgitの前提などが当たる。これまでは使い方の誤りと同じく、終了コード2で使い方も出していたので、対処の案内が埋もれていた。コマンドラインだけで決まる誤りは、これまでどおり終了コード2で使い方を出す
- MCPのツールが知らない引数（互換性のない変更）：引数のあるツールでは断るようにした（`Unrecognized key`）。ツールの一覧が示すスキーマは変えていない。これまでは黙って無視していたので、`meaningChanged` を `meaning_changed` と書くと、意味の変わった見直しが `verified` で記録された。CLIが読まないオプションと同じ扱いにした
- `estimate --llm` の表示（`text` と `markdown`）で、LLMが返した `work` とエラーの文を、`conflicts` や `meeting` と同じく無害化するようにした。改行と制御文字を除き、Markdownでは記法をエスケープして、URLをコードにする。`json` の値は変えない。あわせて、LLMや文書の文を表示するときに、行区切りと、表示の向きを変える制御文字も除き、Markdownでは `www.` で始まるホストとメールアドレスもコードにするようにした（`conflicts`、`meeting`、`coverage` も同じ）
- `README.md`、利用者向けのガイド、仕様の手順を、`review` と `set` に合わせた（ADR-077、ADR-078）。MCPの `propose_stamp` の説明文も、依頼を済ませるときは `propose_review` を案内するようにした。`--help` の `new` の `--set` の説明で、追跡するファイルは `resource=<パス>` で書くと案内するようにした
- skillの手順を、`review` と `set` に合わせた（ADR-077、ADR-078）。見直しの記録は、`settle` と `stamp --verified` の代わりに `review` で書く。既存の文書のフロントマターは、手で書かずに `set` で変える。手順の `supersede` には `--by` を付ける。プラグインのhookの案内も同じく変えた
- MCPの `assess_context`、`progress`、`stale` の説明文と、`link` と `supersede` のメッセージで、見直しの記録に `review`（MCPでは `propose_review`）を案内するようにした（ADR-077）。これまでは、`propose_update` の `review: true` や `settle` を案内していた。`propose_update` の説明文とエラーメッセージ、`assess` の `withheld` の文でも、見直しの記録は `review` か `propose_review` で行うことを案内するようにした
- `validate` の `stale-generated` の案内を、変わった部分で分けた（ADR-078）。フロントマターが変わったときは、変更を元に戻して `set` か `link` で変えるか、`stamp` で記録するよう示す。本文が変わったときは、`review` か `stamp` で記録するよう示す
- `supersede` は、付け替える文書の記録か見直しの依頼より前の `--at` を断るようにした（終了コード1、`<文書> has a record or request at <日時>, later than the time to write (<日時>); give a later --at`）にするようにした。`--at` を指定しないときは、その1秒後の日時で書く。新しい文書も、同じかより新しい依頼があれば同じ扱いにする。同じ新しい文書についての依頼は、文書の最も新しい項目のときだけ残し、その後に記録か別の依頼があれば新しい依頼を追加する。これまでは、依頼が後の記録より古くなり、`review` が書き換えを手の変更と区別できなかった
- `stamp` は、依存先の文書が存在しない誤り（`dependency-target`）がある文書にも書くようにした。URLやバンドルの外を指す依存先は、今までどおり断る。手の変更を先に記録し、その後に `link --remove` で外せるようにするためである
- MCPのツールの説明文を短くした（ADR-076）。見直しの記録の手順を案内する `validate`、`stale`、`progress`、`propose_update`、`assess_context` は、今までの文のままにした。`tools/list` のツールの一覧（`JSON.stringify`）は、23のツールで約26,400文字から約24,500文字になった
- 一部のコマンドにしか使えないオプションのエラーの文で、コマンドの並びを `--help` のコマンドの一覧の順にそろえた。`--help` の `--done` と `--type` の説明も、同じ順にした。たとえば `--done is only for coverage, stale, board and estimate` は `--done is only for estimate, stale, board and coverage` になった
- 存在しないコマンドに、余分な引数や、一部のコマンドにしか使えないオプションを付けたときは、先に `unknown command` を示すようにした

### Fixed

- `adaptrace migrate` の初回の移行で、マージのコミットが自分で追加・変更した文書（衝突の解消など）にも、そのマージのコミットの日時を書くようにした。これまでは、マージのコミットだけで追加した文書には日時を取れず、移行を断っていた。マージのコミットで変更した文書には、それより前のコミットの日時を書いていた。マージで片方の版をそのまま採った文書には、その版を書いたコミットの日時を書く。これまでは、捨てた側のコミットの日時を書くことがあった
- `adaptrace migrate` の初回の移行で、gitが引用符で囲んで出力する名前の文書（`"` を含む名前など）にも、追加したコミットの日時で `created` を書くようにした。これまでは、`generated` と同じ値を書いていた。別のブランチで同じパスに追加し、その後に削除した場合も、そのブランチの追加の日時を書くことがあった。文書ごとの履歴から日時を取るので、どちらも起きない。gitの設定 `log.showRoot=false` でも、最初のコミットで追加した文書の日時を取る
- `adaptrace migrate` がハッシュを追加する前にgitの履歴を調べるとき、gitが引用符で囲んで出力する名前の文書も読むようにした。これまでは、そうした名前の文書をコミットせずに移動すると、移動を検出できず、内容が変わったかを判定できない文書として扱っていた
- gitの設定 `log.follow` が、`migrate` の日時と `assess` が比べる過去の内容に影響しないようにした。これまでは `log.follow=true` のとき、ファイルの履歴の簡略化が効かず、マージで捨てた側のコミットや名前を変える前のコミットを使うことがあった
- `supersede` も、新しい文書と付け替える文書の `modified` より前の日時を書かないようにした（ADR-081）。`--at` がそれより前なら使い方の誤りにし、`modified` に未来の日時があれば断る。これまでは `modified` を見ず、`modified` が過去に戻ることがあった
- `assess` の更新案と `sync` が記録する日時を、`stamp` と同じ決まりにした（ADR-080）。最新の記録と `modified` より後の日時にする。記録か `modified` に未来の日時がある文書には書かず、理由を示す。`assess` は `error`、`sync` は `errors` に示し、終了コードは1にする。記録を書かない場合は、エラーにしない。これまでは `modified` を見ず、未来の日時があっても今の日時で書いていたため、新しい記録が最新にならず、内容のハッシュを古い記録と比べていた
- `sync` がBacklog.mdのタスクに書くフィールドの名前を、YAMLが同じ文字列として読めないときは引用符で囲むようにした。これまでは、`#` で始まる名前のフィールドが消え、`: ` を含む名前などではタスクのファイルが壊れていた

## [2.0.0] - 2026-12-08

コマンドの使い方が変わる、互換性のない変更があるので、メジャーバージョンを上げた（ADR-075）。

- **`adaptrace meeting --write` に、`--date <会議の予定日>` と `--name <会議体の名前>` が必要になった**（ADR-056）。v1.1.0と同じ使い方では、使い方の誤り（終了コード2）になる。スクリプトやCIで `meeting --write` を使っている場合は、2つのオプションを追加する。下書きのパスは `meetings/<予定日>-<名前>.md` になる。v1.1.0で作った下書きは、そのまま使える。議事録を取り込むskill `adaptrace-minutes` は、v1.1.0の下書きがあるかを利用者に尋ねて探す

v1.1.0から更新するときは、次も確認する。

- プラグインより先に、CLIをv2.0.0に更新する（`bun add -g github:yutaponium/Adaptrace#v2.0.0` など）。プラグインのMCPサーバーとhookは、同じ版以降のCLIを前提にする
- 既存のバンドルでは、使い始める前に `adaptrace migrate-dates --write` を一度実行し、`created` と `modified` を書く。書かないと、`validate --strict` とプラグインのhookが `missing-recommended` を示し、`--strict` は失敗する
- 続けて、`adaptrace stamp --backfill --write` で内容のハッシュを書く。書かなくても動く。`validate --strict` はハッシュの不足を示すが、終了コードは変えない
- Claude Codeのプラグインが、MCPサーバーも登録するようになった（ADR-060）。`claude mcp add` で手動で登録していた場合は、ツールが二重にならないよう、`claude mcp remove adaptrace` で削除する
- エラーの扱いが厳しくなったコマンドがある。`extract --write` と `meeting --write` はエラーのある案や下書きを書き込まず、MCPの `sync_plan` はBacklog.mdがなければエラーを返す。スクリプトやCIで使っている場合は、Changedを確認する

### Added

- `adaptrace board` と `adaptrace estimate` に `--done`、MCPの `board` と `estimate_context` に `done` を追加した（ADR-073）。`adaptrace stale` と `adaptrace coverage` は、`--backlog`（既定は `backlog`）にあるBacklog.mdの `config.yml` を読む。読めなければ警告して続ける。4つのコマンドとも、`--backlog` に指定したパスがディレクトリでなければ警告する。`coverage` のJSONに、Taskの完了の値 `doneTasks` を追加した
- 内容のハッシュ：`generated`、`verified` の各項目、`review_requested` の各項目に、記録した時点の内容のハッシュ `sha256: { frontmatter, body }` を書くようにした（ADR-064、ADR-070）。`generated` か `verified` を書くコマンドとMCPのツールが書く。ただし `migrate-dates` は書かない。移行の後に `adaptrace stamp --backfill --write` を実行する。`validate` の `stale-generated` は、最新の記録にハッシュがある文書を、gitを使わずにハッシュで調べる。`review_requested` の項目のハッシュと一致すれば、Adaptraceの書き換えだけなので警告しない。ハッシュのない文書は、これまでどおりgitで調べる。gitの検査は、v3.0.0で削除する予定（ADR-075）
- `adaptrace stamp <文書>... --by <actor>`：手で修正した文書に、`generated`（`--verified` では `verified`）を、今の内容のハッシュと一緒に書く。`modified` も書く。`--write` を付けたときだけ書き込む。`--backfill` は、最新の記録にハッシュのない文書に、gitの検査で更新漏れがないことを確認してからハッシュを追加する（ADR-064、ADR-070）
- `adaptrace link <文書> --add <キー>=<依存先> --remove <キー>=<依存先> --by <actor>`：依存関係のキーを変え、記録を書く（ADR-072）。依存先を追加すると、見直しの依頼（`by: adaptrace/link`）を内容のハッシュと一緒に書く。`--reviewed` では、依頼の代わりに `verified` を書く。依存関係を外すだけなら `verified` を書く。`status: draft` の文書では `generated` を書く。`--write` を付けたときだけ書き込む
- `adaptrace settle <文書> --by <actor>`：見直しの依頼の項目を削除し、同じ書き込みで `verified`（`--changed` では `generated`）を書く（ADR-072）。`--because` で、済ませる依頼を選べる。`status: draft` の文書では断る
- MCPの `propose_update`：`ack` を追加した。`review: true` か、見直しの依頼を削除する変更で、文書が依存先より古いときに、確認した依存先を渡す（ADR-072）
- `adaptrace validate`：記録の `sha256` の形を `invalid-content-hash` で警告する。`--strict` では、最新の記録にハッシュのない文書を `missing-content-hash` で示す。移行の期間は、`--strict` でも終了コードを変えない。このバージョンが知らない方式の `sha256` は `unknown-hash-method` で示し、その記録はgitで調べる。これも `--strict` で終了コードを変えない
- キー `created` と `modified`：文書を作成した人と日時、最後に何かを変えた人と日時（ADR-063）。どちらも `{ by, at }` で、記録と表示だけに使い、`impact`、`stale`、`progress` の計算には使わない。すべての型（推奨キーの表にない型も含む）の推奨キーにしたので、既存の文書は `validate --strict` とプラグインのhookで `missing-recommended` になる。**新しい版に更新したら、使い始める前に、新しい版の `adaptrace migrate-dates --write` を一度実行してください。** hookの案内も、日時を1件ずつ尋ねずに移行を勧めるようにした。`validate` は形を調べ、`invalid-created` と `invalid-modified` で警告する。日時が分からなければ `null` と書く。`new`、`extract`、`meeting`、`sync`、MCPの `propose_document` は、新しい文書に `created`、`modified`、`generated` を同じ値で書く。`propose_update`、`assess`、`supersede`、`sync` は、書き換える文書の `modified` を進める。`list --columns created.at,modified.at` で読める
- `adaptrace migrate-dates`：`created` と `modified` のない文書に、2つのキーを書くようにした（ADR-063）。`created` は、その文書を追加したコミットのauthor dateで、`generated.at` より後なら `generated` と同じ値にする。`modified` は `generated` と同じ値にし、それより新しい `verified` か `review_requested` があれば、その最新の項目にする。名前を変えた文書は、名前を変えたコミットの日時になる。同じパスを使い直した文書は、最後に追加したコミットの日時になる。`generated` がなく `timestamp` だけの文書は、書き換えずに示し、JSONの `timestampOnly` に返す。`generated.by` が空の文書も、書き換えずに示す。gitのリポジトリの外でも、すべての文書に `generated` があれば、`created` を `generated` と同じ値で書く。JSONの `documents` に `created` と `modified` を追加し、`generated` を書かない文書では `at` を `null` にする
- 仕様（`docs/spec/schema.md`）に「概念とコマンドの対応表」を追加した（ADR-063）。値がないこと、中止、完了、未承認、内容の変更を、コマンドごとにまとめた。各行は `tests/concepts.test.ts` で確認する
- MCPの `propose_update`：`review: true` と一緒に `body` を受け付けるようにした（ADR-063、ADR-068）。意味を変えない言い回しの修正で、本文を置き換え、`verified` を追加し、`generated` は変えない
- Claude Codeのプラグインに、MCPサーバーとhookを追加した（ADR-060）。MCPサーバーは、Claude Codeを起動したディレクトリの `.adaptrace/` を使う。hookは、Claude Codeのツールが `.adaptrace/` のファイルを変更した後に `adaptrace validate --strict` を実行し、問題をClaude Codeに伝える。変更したかどうかは、ツールの実行前後で、ファイルの一覧と内容のチェックサムを比べて判定する。どちらも、プラグインと同じ版以降の `adaptrace` コマンドが必要。`claude mcp add` で登録していた場合は、二重にならないよう削除する。hookは、設定の `env` の `ADAPTRACE_HOOK=off` で停止できる
- 推奨キー：`Requirement`、`Decision`、`Acceptance` の根拠に、`sources` を追加した（ADR-058）。顧客のRFPや自社の提案書など、バンドルの外の資料を根拠にできる。根拠がないことは `derived_from: null` か `depends_on: null` で示し、推奨キーを満たしたものとみなす。値を書いていないキー（`derived_from:`）は、これまでどおり警告する。`adaptrace new` の `--set derived_from=null` と `--set depends_on=null` は、文字列ではなく `null` を書く。警告文に、`null` で示せることを追加した（`; 'derived_from: null' if it has none`）
- `adaptrace validate --strict`：型の推奨キーの不足を `missing-recommended` の警告として示し、警告が1件でもあれば終了コード1にする（ADR-057）。cloneの状態についての警告（`stale-generated-skipped`）と、`log.md` の `broken-link` では、終了コードを変えない。`status: draft` と `status: deprecated` の文書は、推奨キーを調べない。エージェントがファイルを直接書いた後の確認や、CIでの検査に使う。MCPの `validate` に `strict` を追加し、`strict: true` で同じ警告を返す。既定の `validate` は変わらない
- ガイド `docs/guide/agents.md`：エージェントに `adaptrace new` と `propose_document` で文書を作らせる、`AGENTS.md` の文例と、ファイルを書いた後に `validate --strict` を実行する、ハーネスごとの設定例、pre-commitとCIの例（ADR-057）
- `adaptrace supersede <古い文書> <新しい文書>`：判断を置き換えるコマンド（ADR-053）。新しい文書に `supersedes` を追加し、古い文書の `satisfies`、`depends_on`、`blocks` を引き継ぐ。古い文書を `status: deprecated` にする。古い文書を `depends_on`、`derived_from`、`satisfies`、`blocks` で指していた文書は、新しい文書に付け替える。新しい文書の `generated.at` を今の日時にする。付け替えた文書には `review_requested` で見直しの依頼を記録するので、どのキーで付け替えた文書も `stale` で見直しの対象になる（ADR-065）。既定では変更の一覧を示し、`--write` で書き込む。エラーが出る変更は書き込まない。`--at` で、新しい文書に書く日時を指定できる。新しい文書の日時が今より10分を超えて先なら、修正するよう示して書き込まない
- キー `review_requested`：Adaptraceが、利用者が指示した文書以外を自動で書き換えたときの、まだ済んでいない見直しの依頼（ADR-065）。`{ by, at, because }` のリストで、今は `supersede` が付け替えた文書に書く。項目があれば、その依頼は見直していない。見直した人が項目を削除して済ませる。MCPの `propose_update` は、`review: true` と一緒に `review_requested` の `set` と `unset` を受け付け、変更不要の見直しの記録と依頼の削除を1つの案にする。`review: true` の有無にかかわらず、`review_requested` は今ある項目の削除しかできない。読めない項目は `set` では残り、読めない項目があるときの `unset` は断る。`review: true` を付けずに `review_requested` だけを変える指定も断る。`progress` は、見直しの依頼が残る文書を `reviewed` にせず、JSONの各文書に `requested` を追加した。`impact` の `needsReview` も、`because` が対象の文書かそれが置き換えた文書の依頼、`because` がない依頼、`because` の文書がもうない依頼が残るときは `true` にし、JSONの各文書に `requested` を追加した。`generated.at` や `verified.at` の日時では済んだとみなさない（ADR-067）。`stale` は、項目がある文書を `review-requested` の理由で示す。依頼を追加した変更は、`validate` の `stale-generated` で記録として数えない。それより前の本文の変更を隠さないためである。`supersede --format json` の各文書に、依頼の日時 `requested` と、この実行で追加したかを示す `requestAdded` を追加した。形が正しくなければ、`validate` が `invalid-review-requested` で警告する
- skill `adaptrace-record`：顧客とのメールや電話などのやり取りを、その場で `Communication` の文書に記録し、そこで決まった作業や判断を `derived_from` で記録につなぐ（ADR-051）。文書は `adaptrace new` で作り、推奨キーの不足を利用者に確認する。要件を変える要望は、変更要求として受け付けるよう案内する
- `adaptrace new <パス>`：新しい文書を作るコマンド（ADR-050）。`--type`、`--title`、`--set key=value`、`--body-file` で内容を渡す。作る文書と、その `validate` の問題、型の推奨キーのうち書かれていないキーを示す。`--write` で作成する。作る文書によってバンドルにエラーが出るなら書き込まず、終了コード1になる。MCPの `propose_document` と同じ処理を使う
- 型 `Communication`：メール、電話、チャット、訪問など、会議以外のやり取りの記録（ADR-048）。キー `occurred_at`（日時）、`channel`（手段）、`participants`（参加者）を追加した。`occurred_at` と `participants` は `Meeting` でも使う。`validate` は `occurred_at` の形を確認する。`received_at` と同じく、時刻とUTCオフセットが必要で、日付だけ（`2026-11-28`）は `invalid-datetime` の警告になる
- `adaptrace health`：`participants` で指されたステークホルダーの文書を、孤立した文書（`orphan`）にしないようにした
- `adaptrace init`：`communications/` のディレクトリと `index.md` を作るようにした。既存のバンドルで実行すると、`communications/index.md` だけを作り、ルートの `index.md` は変えない。目次へのリンクは、必要なら手で追加する
- MCPの `propose_document`：新しい文書に、その型の推奨キーがなければ、`missingRecommended` に `missing-recommended` の警告として返すようにした（ADR-049）。例：`Task` の `state` と `owner`、`Change Request` の `received_at`、`requested_by`、`changes`、`state`。`validate` は調べない
- `adaptrace validate`：依存関係のキーやスキーマのキーに近い綴りのキーを、`key-spelling` として警告するようにした（ADR-047）。`depend_on`、`dependsOn`、`derived-from`、`recieved_at` などは、そのままでは読まれず、依存関係なら `impact` や `stale` から漏れていた。`blocked_by`、`superseded_by` など、依存関係を相手の側から書いたキーには、どちらの文書に何を書くかを示す。MCPの `validate`、`propose_document`、`propose_update` の結果にも出る

### Changed

- skill `adaptrace-minutes` と `adaptrace-adopt`：Backlog.mdで運用するバンドルでは、終わったTaskの `state` に、`config.yml` にある `statuses` の最後の値を、`sync` と同じ規則で変換した値を使うようにした（ADR-074）。`adaptrace-minutes` と `adaptrace-adopt` は、まだ始めていないTaskに、`default_status` を変換した値を使う。`default_status` が `statuses` になければ、最初のステータスを変換した値を使う。`sync` で書き出せる値にするためである。これまでは、終わったことを表す値がバンドルになければ `done` を勧めた。`done` が途中のステータスのバンドルでは、そのTaskが完了にならなかった
- `adaptrace board` と `adaptrace estimate`、MCPの `board` と `estimate_context`：Backlog.mdの `config.yml` が読めないとき、警告して、Backlog.mdのステータスを使わずに続けるようにした。`stale` と `coverage` にそろえた。これまでは、YAMLが壊れているとエラーで止まり、権限がないなどで読めないときは警告しなかった
- skill `adaptrace-change-request`：影響の見積もりの前に、TaskとMilestoneの完了の値を決め、`estimate` に `--done` を付けるようにした。Backlog.mdのディレクトリが `backlog` でなければ、`--backlog` も付ける。これまでは `--done` を渡さず、既定の値と `./backlog/config.yml` の `statuses` だけで判定した。そのため、`completed` などで終わったTaskが、作り直しになるタスクに出なかった。`state` を持たないMilestoneと、`status: draft` のMilestoneは、完了の値を決める材料にしない。作り直しになるタスクは、エージェントが要らないと判断しても表に残す
- 完了の判定を、`stale`、`coverage`、`board`、`estimate` でそろえた（ADR-073、ADR-074）。完了の値は、`--done`（MCPでは `done`）か既定（`done`、`closed`、`implemented`）である。Taskでは、Backlog.mdの `config.yml` に `statuses` があれば、最後の値を加え、それより前の値を除く。最後の値は、`sync` と同じ規則で変換した値と、`config.yml` に書かれた名前そのままの値を、どちらも加える。どちらも、`--done` を渡したときも同じである。ほかの型には、Backlog.mdのステータスを使わない。`status: draft` の文書は、`state` が完了の値でも完了にしない。これまで `board` と `estimate` は、Backlog.mdの最後の値か `done` と完全に一致するものだけを完了とし、draftも区別しなかった。`board` の「waiting for」、`estimate` の `reopens` と期日に響くMilestone、`stale` の `done`、`coverage` の結果が変わることがある
- `adaptrace supersede --write` のテキスト出力：見直しの依頼は、手で削除せず `adaptrace settle` で済ませるよう案内する。`status: draft` の文書は承認した後に済ませる（ADR-072）
- MCPの `propose_update`：ハッシュのない見直しの依頼（読めるもの）がある文書では、依頼の一部だけを削除する変更を断る。すべてをまとめて削除する（ADR-072）。
- `adaptrace stamp --verified` と、MCPの `propose_update` の `review: true` と見直しの依頼を削除する変更は、文書が依存先より古いときは断るようにした（ADR-072）。`adaptrace assess` は、`none` と `minor` の判定で、判定した依存先のほかにも新しい依存先があれば、`verified` の更新案を作らずに理由を示す。JSONでは `withheld` に返し、終了コードは変えない。`verified` を書くと、依存先の変更の見直しも済んだことになるためである。依存先の変更も確認したときは、`--ack <依存先>`（MCPでは `ack`）で明示する。見直しの依頼の項目に `because` として書かれた文書と、`propose_update` の変更で外す依存先は除く。日時のない文書は、日時のあるすべての依存先より古いとみなす。どの依存先について見直したかを知らないので、`assess_context` の依存先など、見直した依存先も `ack` に渡す
- `adaptrace validate` の `stale-generated`：本文に加えて、`title`、依存関係のキー、`sources` の変更も数えるようにした（ADR-063）。`generated` を進めるかの判定と同じ規則で、依存関係の並び順と書き方、`sources` の `sha256` は比べない。`supersede` が付け替えるキー（`depends_on`、`derived_from`、`satisfies`、`blocks`）で、付け替えと同じ形の変更は数えない。`by` が `adaptrace/supersede` の見直しの依頼（`review_requested`）があり、追加した依存先がどれも依頼の `because` の文書で、削除した依存先が1つ以上あり、どれもそれらの文書が置き換えた文書である変更である。依頼が複数あれば、あわせて調べる（ADR-066、ADR-069）。相対パスの依存関係は、各版が当時あったパスから解決する。警告の文言を「the content (…) changed in …」にし、変わった部分（`body`、`title`、キーの名前）を示す。`generated` を変えずに依存関係や根拠を追加した文書は、更新後に警告されることがある。意味を変えたなら `generated` を、変えていないなら `verified` を更新する
- `adaptrace supersede`：新しい文書の `generated.at` を進めるとき、その文書に `stale-generated` の警告があれば、使い方の誤り（終了コード2）にして書き込まないようにした（ADR-069）。これまでは `generated` を進めるので、記録なしで変えた内容が警告されなくなっていた。新しい文書について、HEADにある版の `generated.at` が書く日時と同じで、`supersedes` などを書き込むときは、その1秒後を書く日時にする。`--at` を指定したときは、使い方の誤りにして、より後の日時を求める。まだコミットしていない新しい文書は、これまでどおり `generated` を変えない。新しい文書の `generated.at` を進めるとき、新しい文書がHEADになく、HEADの文書がコミットされずに削除されていれば、移動して内容も変えたのかを判断できないので、使い方の誤りにする
- `generated` を、内容を変えたときだけ進めるようにした（ADR-063）。内容とは、本文、`title`、依存関係のキー、`sources` である。本文の前の空行と末尾の空白は比べない。`validate` の `stale-generated` も同じ規則にした。依存関係のキーは、指す文書の集まりとして比べるので、並び順や書き方だけの違いは内容の変更にならない。`state`、`owner`、`due`、`tags` などだけの変更では進めないので、Taskを `done` にしても依存する文書が古くならない。MCPの `propose_update` は、変更の前後で内容を比べ、変わったときだけ `generated` を今の日時にする。`set` や `unset` で渡した `created`、`generated`、`modified`、`timestamp` は使わない。`timestamp` は、`generated` を書くときだけ削除する。日時のキーのほかに変えるものがない指定と、文書を変えない指定と、空の本文は断る。本文の先頭のフロントマターは取り除く。見直しの依頼（`review_requested`）を削除する変更は、内容も変えるときだけ受け付ける。`state` だけを変えて依頼を削除する指定は、見直しの記録にならないので、`review: true` を使うよう示して断る。`adaptrace sync` は、既存のタスクへの取り込みで、題、本文、`depends_on` が変わったときだけ `generated` を進める。これまでは、取り込むたびに進めていた
- `adaptrace assess`：`minor`（言い回しの修正）の更新案を、`generated` を進めずに `verified` を追加する案にした（ADR-063）。`validate` の `stale-generated` の案内とそろえた。`major` の案は、これまでどおり `generated` を進める
- `adaptrace new` と、`generated` を書く各コマンド：`generated` を、ブロック形式ではなく1行の `{ by, at }` で書くようにした。`created`、`modified` と同じ書き方である。`adaptrace new` の `--set` では、`created` と `modified` も渡せない
- skill：ADR-065とADR-067の見直しの依頼に追従した。`adaptrace-supersede` は、付け替えた文書に見直しの依頼（`review_requested`）が付き、項目を削除するまで `stale` に出ると伝える。「そのまま」にした文書では、この置き換えの依頼の項目を削除し、判断した人の `verified` を書く。`supersede` の出力から削除した `newer` を読まなくなった。`review_requested` の形が誤っているときのエラーに対応した。`adaptrace-review` は、`stale` の `review-requested` の文書を見直しのきっかけとして扱い、`because` の文書を起点に、`impact` の順で上流から見直す。依頼は項目ごとに判断し、判断した項目を削除する。`adaptrace-minutes` は、判断や下書きの置き換えで付く依頼を報告する。`adaptrace-weekly` と `adaptrace-risk` は、`review-requested` を見直しが必要な理由として扱う。`adaptrace-milestone` は、古くなった文書に依頼の `because` を示す。`adaptrace-change-request` は、会議の下書きを置き換えると依頼が付くことを伝える
- skill：ADR-063の完了と中止に追従した。`adaptrace-change-decision` は、却下した変更要求を `status: deprecated` にする。そのため、却下した変更要求は既定の `adaptrace list`、`coverage`、`conflicts` に出なくなる。判断し直すときは `status` を削除する。`adaptrace-change-request` は、`deprecated` の変更要求も見て採番と重複の確認をする。`adaptrace-risk`、`adaptrace-weekly`、`adaptrace-milestone` は、`stale` の `done` を読み、完了の値を既定（`done`、`closed`、`implemented`）から増減して決める。`adaptrace-weekly` の議題に「終わった作業」の区分を追加した
- `adaptrace coverage`：完了の値の既定に、`closed` と `implemented` を加えた（ADR-063）。既定は `done`、`closed`、`implemented` で、`stale` と同じ。これまでは `done` だけだった。完了は `state` で、中止・却下・置き換えは `status: deprecated` で示す
- `adaptrace stale`：`state` が完了の値の文書（終わったTask、閉じたRisk、実装済みの変更要求など）を、ほかの文書の後に「Done」の見出しで分けて示すようにした（ADR-063）。依存先が変わると作業の再開が要る場合があるので、対象からは外さない。最後の行に、そのうちの件数を示す。JSONの各文書に `done` を追加した。`status: draft` の文書は、完了として示さない。`--done <値,...>`（MCPでは `done`）で完了の値を変えられる。`--done` は、これまで `coverage` だけのオプションだった
- 推奨キー：値がないと確認したことを、どの推奨キーでも明示の `null` で示せるようにした（ADR-063）。担当が決まっていないTaskの `owner: null`、新しい機能の変更要求の `changes: null` などは、`validate --strict` と `propose_document` で警告しない。これまで `null` を認めていたのは `derived_from` と `depends_on` だけだった。値を書いていないキー（`owner:`）と `sources: null` は、これまでどおり警告する。日時のキー（`received_at`、`occurred_at`、`stale_after`）に `null` と書いた場合は、`invalid-datetime` を出さない。`adaptrace new` の `--set <キー>=null` は、どのキーでも文字列ではなく `null` を書く。ほかの値と一緒には渡せない。これまでは、`derived_from` と `depends_on` 以外では文字列の `"null"` を書き、警告を消していた。MCPの `propose_document` の説明に、利用者が値がないと確認したキーを `null` にするよう追加した
- `adaptrace coverage`：`status: draft` の文書は、型にかかわらず、終わっていないとみなすようにした（ADR-063）。`extract` が作った判断の案など、承認されていない文書が要件を満たしたことにならない。`status: draft` の文書だけが満たす要件は `open` になる。`--milestone` の作業の一覧（`scope`）でも、終わっていないとみなし、`draft` と示す。JSONの `scope` にも `draft` を追加した。満たす文書のJSONに `draft` を追加し、出力では `draft` と示す
- `adaptrace health`：`derived_from`、`depends_on`、`changes` を `null` と書いた文書を、孤立した文書（`orphan`）にしないようにした（ADR-063）。依存関係がないことを記録した文書に、依存関係の追加や廃止を勧めていた
- `adaptrace conflicts`：`changes: null` の変更要求を、比べられなかった変更要求（`unlinked`）から分け、JSONの `noChanges` に示すようにした（ADR-063）。既存の文書を変えない変更要求（新しい機能など）だと記録したもので、リンクの不足ではない
- `adaptrace sync`：Backlog.md側に値がないとき、Adaptrace側で `null` と書いた `state`、`tags`、`depends_on` を消さずに残すようにした（ADR-063）。値を書いていないキー（`owner:` など）は、書き戻すときに消す。これまでは `owner: null` と書き、値がないと確認したものに変えていた
- `adaptrace progress`：`status: draft` の文書は、日時にかかわらず `reviewed` にしないようにした（ADR-063）。`meeting --write` の下書きが変更要求を指すだけで、見直し済みに数えられていた。`to review` として「a draft (status: draft)」と示す。`waiting` の文書にも、下書きであることを示す。JSONの各文書に `draft` を追加した。`status: draft` の文書を待つ `waiting` の文書には「waits for a draft」と示し、JSONの `waitsForDraft` を `true` にする。間にほかの `waiting` の文書を挟む場合も含む。`status: draft` の文書と、それを待つ文書があるときは、その件数を最後の行に示す。JSONでは常に `drafts` と `waitingForDrafts` を返す。変更要求の `received_at: null` は、日時が分からないものとして扱い、警告しない。最終更新を基準日時に使わない
- `adaptrace extract --write` と `adaptrace meeting --write`：案や下書きによってバンドルに `validate` のエラーが出る場合は、書き込まないようにした。これまでは、エラーのある案も書き込んでいた。`new` と `supersede` にそろえた。`meeting` は、ほかの文書に出るエラーも下書きの問題として示す。顧客向け（`--audience customer`）では内容を示さず、社内向けで確認するよう示す
- MCPの `sync_plan`：Backlog.mdのディレクトリがなければ、エラーを返すようにした。これまでは、すべてのTaskを書き出す計画を返していた
- `adaptrace validate`：日付だけの `occurred_at` は「時刻がない」と示し、`--strict` でも終了コードを変えないようにした（ADR-062）。`sources` がマッピングのリストでなければ、`invalid-sources` として警告するようにした。文字列のリストやリストでない `sources` は、根拠の推奨キーに数えない。`adaptrace new --set sources=<値>` は、値を `title` とするマッピングのリストとして書く
- `adaptrace mcp`：バンドルのディレクトリがなくても起動するようにした（ADR-060）。ツールを呼ぶと、`adaptrace init` で作るよう示すエラーを返す。これまでは、起動時に使い方の誤り（終了コード2）になっていた
- `adaptrace validate --strict`：`occurred_at` の `missing-recommended` では、終了コードを変えないようにした（ADR-059）。会議ややり取りの時刻が分からないことがあるためである。警告は、これまでどおり示す
- skill `adaptrace-minutes`：議事録を取り込むとき、`meetings/<会議の日>-<会議体の名前>.md` と、同じ日の、`deprecated` でない `Meeting` から、同じ会議の文書を探す。候補がなければ、会議の前に作った下書きがあるかを利用者に尋ねる。v1.1.0の `meeting --write` が作った日で名前を付けた下書きは、名前で探せないためである。議事録がすでにバンドルにあれば、その文書を残し、下書きを `supersede` で置き換えるようにした（ADR-056）。`adaptrace-minutes` は、CLIに `supersede` がなければ作業を中止する（v1.1.0のCLIでは使えない）。候補を示して利用者に確認し、下書きの見出しに追記する。同じパスが別の会議の文書なら、`-2` を付けずに別の名前を決める。skill `adaptrace-weekly`：同じパスの下書きがあれば `-2` を付けず、定例の日が変わったら新しく作って `supersede` で置き換える
- `adaptrace meeting --write`（互換性のない変更）：`--date <会議の予定日>` と `--name <会議体の名前>` を必須にした（ADR-056）。v1.1.0の `meeting --write` だけの使い方は、使い方の誤り（終了コード2）になる。下書きのパスは `meetings/<予定日>-<名前>.md` になり、議事録の文書と同じ付け方になった。同じパスがあれば、`-2` を付けずに書き込まず、終了コード1にする。`--title` で題を指定できる。`--write` を付けないときは、同じパスがあることを示すだけにし、JSONの `exists` に示す。これまでのパス（`meetings/<今日>-<最初の変更要求>-<audience>.md`）は、`--write` を付けないときだけ使う。MCPの `meeting_context` の指示も、同じパスにし、`occurred_at` と `participants` を尋ねないようにした
- skill `adaptrace-health`：孤立した文書の廃止を、`status: deprecated` で記録するようにした（ADR-055）。中止を表す `state` の値（`cancelled` など）を勧めない。`state` は変えない
- skill `adaptrace-supersede` と `adaptrace-minutes`：判断の置き換えを `adaptrace supersede` で行うようにした（ADR-054）。付け替えは `supersede` で機械的に行い、変更の一覧を文で示し、新しい判断が古い判断の要件を満たしているかを参考の判断として示す。作業の中止は `status: deprecated` にそろえ、`state` は変えない。`adaptrace-minutes` は、議事録が確定していると分かれば、作った文書に `status: draft` を付けない
- skill `adaptrace-minutes`：議事録の `Meeting` の文書に、会議の日時（`occurred_at`）と出席者（`participants`）を書くようにした（ADR-052）。時刻とタイムゾーンが分からなければ、利用者に確認する。会議の前に作る下書き（`meeting --write`、`adaptrace-weekly`）は変えない
- MCPの `propose_document`：フロントマターの並びを、`type`、`title`、渡したキー、`created`、`modified`、`generated` の順にした。これまでは、渡したキーが先だった。また、`path` に、`/` で終わるパス、`\` や `:` を含むパス、`.git/` と `node_modules/` の下のパスを、受け付けないようにした
- `adaptrace validate` の `type-spelling`：表の型と1〜2文字だけ違う型（`Decison`、`Tasks`）も警告するようにした（ADR-047）。これまでは、大文字・小文字とハイフンの違いだけを警告していた

### Deprecated

- 内容のハッシュのない文書の更新漏れを、gitの履歴で調べる検査（`stale-generated` のgitの検査と `stale-generated-skipped`）と、付け替えの推測は、v3.0.0で削除する（ADR-064、ADR-070、ADR-075）。それまでに `adaptrace stamp --backfill --write` でハッシュを書く

## [1.1.0] - 2026-11-26

プロジェクト管理の作業を支援するskillを4つ追加したリリース。変更要求の判断の記録、マイルストーンの判定、リスクの見直し、Backlog.mdとの同期を、Claude Codeと対話しながら進められる。要件の充足を示す `coverage` を追加した。

### Changed

- `adaptrace sync --resolve adaptrace --resolve backlog` のように、全体の指定に両方の側を指定すると、使い方の誤り（終了コード2）になった。これまでは、後の値を使っていた。同じ側を繰り返すのは、これまでどおり使える
- `adaptrace sync`：Backlog.mdでアーカイブされたタスクは、`archived` として知らせ、終了コードを0にした。これまでは `missing` として、終了コード1にしていた（ADR-046）

### Added

- `adaptrace sync`：Backlog.mdでアーカイブされたタスク（`archive/tasks/`、`archive/drafts/`）を、`missing` ではなく `archived` として知らせるようにした（ADR-046）。問題として扱わないので、`archived` だけなら終了コードは0。前回の同期の後にAdaptraceの文書が変わっていれば `changed: true` を付け、書き出されないことを示す。テキストの出力は `ARCHIVED in Backlog.md` で、最後の行に `N archived` を加える。MCPの `sync_plan` の結果にも `archived` が出る
- Claude Codeのskill `adaptrace-sync`（`skills/adaptrace-sync/`、ADR-045）：Backlog.mdとの同期で、`sync` の計画を変更と問題に分けて示し、衝突、対応しない `state`、見つからないタスク、重複した `backlog.id` の扱いを、タスクごとに利用者と決めてから書き込む。Backlog.mdのファイルは、`sync --write` のほかでは書き換えない
- `adaptrace sync --resolve <タスク>=<側>`：Backlog.mdとの衝突を、タスクごとにそろえられるようにした。タスクは、バンドルの中のパスか、Backlog.mdのIDで指定する。何回でも指定でき、全体の `--resolve adaptrace|backlog` より優先する。Backlog.mdのタスクと対応付いていないタスクや、同じタスクに別々の側を指定すると、終了コード2。全体の指定に `--resolve adaptrace --resolve backlog` と両方の側を指定した場合も、これまでは後の値を使っていたが、終了コード2にした
- Claude Codeのskill `adaptrace-risk`（`skills/adaptrace-risk/`、ADR-043）：見直し時期を過ぎたリスクと、依存先が更新されたリスクを、1件ずつ利用者と見直す。評価の更新、対応策のタスクの作成、リスクを閉じるかどうか、次の見直し日を決め、`verified` と `stale_after` に記録する。閉じたリスクは `stale_after` を削除する。書き込みは承認を得てから行う
- Claude Codeのskill `adaptrace-milestone`（`skills/adaptrace-milestone/`、ADR-041）：マイルストーンの前に、範囲の要件の状況、終わっていない作業、期日に間に合わない作業、範囲に関わる未決の変更要求、古くなった文書を示す。作業を別のマイルストーンに移す、期日を変えるなどの扱いを項目ごとに利用者と決め、マイルストーンの計画（`due`、`depends_on`、`blocks`、`state`）と作業の `due`・`blocks` だけを変える。書き込みは承認を得てから行う
- `adaptrace coverage [bundle]` とMCPのツール `coverage`（ADR-040）：要件ごとに、満たす文書（`satisfies`）と進み具合を示す。数える文書のうち、満たす文書がない要件は `uncovered`、終わっていない文書がある要件は `open`、それ以外は `covered`。TaskとMilestoneは `state` で、要件は `covered` かどうかで、終わったかを決める。`--milestone` で、マイルストーンが待っている文書をたどった範囲に絞り、範囲のTaskとMilestoneを担当者と期日とともに示す。終わっていない作業の期日がマイルストーンより後なら、`late` を付ける。`--done` で終わったTaskとMilestoneの `state`、`--type` で要件の型を変えられる。`--format text|markdown|json`
- Claude Codeのskill `adaptrace-change-decision`（`skills/adaptrace-change-decision/`、ADR-039）：変更要求の承認、却下、保留の判断を記録する。`state` をバンドルで使っている値にし、本文の末尾に「判断」の見出しで、判断した日、判断した人、理由を書く。判断の前に、影響範囲が重なる未決の変更要求を調べ、承認した変更要求の見直し（skill `adaptrace-review`）と合わせて報告する。書き込みは承認を得てから行う
- CLIを1つの実行ファイルにして、GitHubのReleaseに添付するようにした（ADR-038）。Bunのない環境でも使える。対象は `linux-x64`、`linux-arm64`、`darwin-arm64`、`darwin-x64`、`windows-x64`。`v*` のタグをpushすると、`.github/workflows/release.yml` が作り、`SHA256SUMS` と、取り込んだ依存パッケージのライセンスの一覧（`THIRD_PARTY_LICENSES.md`）も添える
- 本文のリンクとして、参照形式のリンク（`[text][1]`、`[text][]`、`[text]`）と、`<...>` で囲んだ空白入りのリンク先（`[text](<my file.md>)`）を読むようにした。`validate` のリンク切れの検査と、参照の一覧が対象になる。参照形式のリンクは、リンクを使った行で示す

## [1.0.0] - 2026-11-26

最初の公開のリリース。名前をAccordantからAdaptraceに変えた。判断の置き換えと、依存関係のヘルスチェックを、skillとCLIで支援する。v0.9.0までの履歴は、公開のリポジトリには含めていない。

### Changed

- **名前を「Accordant」から「Adaptrace」に変えた**（ADR-036）。同じ名前の開発者向けのOSSがあるため。互換性はない
  - コマンドは `adaptrace`、既定のバンドルの場所は `.adaptrace/`、環境変数は `ADAPTRACE_LLM`、MCPのサーバー名は `adaptrace`
  - 提案の `generated.by` の既定は `adaptrace/<version>`。`sync` の `--resolve` の値は `adaptrace`、出力は `create in Adaptrace` などになり、JSONのキーも `adaptrace` になった
  - skillの名前は `adaptrace-*`
  - 今の環境から移るには、次の3つを行う。既存のバンドルを `git mv .accordant .adaptrace` で移す。MCPのサーバーを登録し直す（`claude mcp remove accordant` の後に、`claude mcp add adaptrace -- bun <パス>/src/cli.ts mcp .adaptrace`）。コピーしたskill（`.claude/skills/accordant-*`）を削除し、`skills/adaptrace-*` をコピーし直す
- READMEの考え方の説明を改め、名前の由来を書いた。ステータスを、pre-alphaから安定版にした。今後は、互換性を崩すときにメジャーバージョンを上げる
- ドキュメントの英語版（`*.en.md`）と、skillの英語の参考訳（`docs/skills/`）を追加した

### Added

- Claude Codeのskill `adaptrace-health`（`skills/adaptrace-health/`、ADR-034）：`health` と `validate` の結果を、利用者と1件ずつ整理する。項目を区分ごとに示し、廃止した文書への依存の付け替え、冗長な依存の削除、孤立した文書への依存関係の追加や廃止、デッドロックの解消などを、項目ごとに利用者と決める。本文と `generated` は変えない。書き込みは承認を得てから行う
- `adaptrace health [bundle]` とMCPのツール `health`（ADR-033）：依存関係を整理するための提案を示す。`deprecated-target`：廃止した文書を指している文書と、廃止した文書を置き換えた文書。`redundant-dependency`：同じキーの、より長い経路でも届く依存と、同じキーに2回書いた依存。`orphan`：廃止していない文書との依存関係がない文書。どれもエラーではなく、終了コードは0。`--format text|json`
- Claude Codeのskill `adaptrace-supersede`（`skills/adaptrace-supersede/`、ADR-032）：判断を新しい判断に置き換える。新しい判断を `supersedes` 付きで作り、古い判断を `status: deprecated` にする。古い判断に依存していた文書ごとに、付け替える、外す、中止する、そのままにする、を利用者と決める。間接的に影響を受ける文書と、古い判断を起点にする変更要求は、報告する。書き込みは承認を得てから行う

### Fixed

- `board`（CLIとMCP）：`status: deprecated` のTask（中止したTask）を、待ちの相手にしないようにした。中止したTaskに依存しているTaskが、「waiting for」と示され続けていた。中止したTaskへの依存関係は、`health` が `deprecated-target` として示す

## [0.9.0] - 2026-11-26

AIエージェントのskillで作業を支援するリリース。既存のファイルの取り込み、変更要求の受付、見直しの実施、定例の会議の準備、議事録の取り込みを、Claude Codeと対話しながら進められる。最終更新にgitの日時を使わないようにした。

### Changed

- 最終更新に、gitのコミットの日時を使わないようにした（ADR-029）。最終更新は `generated.at`、なければ古い `timestamp` だけで決める。どちらもない文書は「不明」で、比べない。出力の最終更新の出どころに `git` は出なくなった。MCPサーバーは、gitの日時を読み直さなくなった
- `validate`（CLIとMCP）の問題の一覧は、ファイルと行の順に並べる。`validate`（CLIとMCP）は、日時についての警告を加える。`missing-generated`：`generated` も `timestamp` もない文書。`stale-generated`：本文を変えたのに、`generated` も `verified` も変えていない文書（gitのリポジトリのときだけ）。`stale-generated-skipped`：浅いcloneなどで、`stale-generated` を調べなかった。`invalid-datetime` は、形式が合っていても実在しない日時（13月など）も示す

### Added

- Claude Codeのskill `accordant-minutes`（`skills/accordant-minutes/`、ADR-031）：議事録を `type: Meeting` の文書としてバンドルに置き、決まったこと、割り当てられた作業、見つかったリスクを新しい文書にする。終わったタスクの `state` や、置き換えた判断（`supersedes` と `status: deprecated`）など、既存の文書の更新も差分で示す。要件を変える要望は、変更要求として受け付けるよう案内する。書き込みは承認を得てから行う
- Claude Codeのskill `accordant-weekly`（`skills/accordant-weekly/`、ADR-030）：定例の会議の前に、期限を過ぎたものと次の定例までに期限が来るもの、待っているタスク、見直しが必要な文書、見直し時期を過ぎた文書、変更要求の状況をまとめ、区分ごとの議題の案と次の一手を示す。文書は変えず、議事録の下書きは承認を得て作る
- `accordant migrate-dates [bundle]`（ADR-029）：gitの日時に頼っていたバンドルを一度だけ移行する。`generated` のない文書に、最後のコミットの日時で `generated: { by: process:git, at }` を書く。既定では差分を示すだけで、`--write` で書く。`--format text|json`
- Claude Codeのskill `accordant-review`（`skills/accordant-review/`、ADR-028）：承認された変更要求や内容を変えた文書から、影響を受ける文書を上流から順に見直す。`progress` のステップごとに、変更が要るかの判断の材料と差分を示し、利用者の承認を得て `generated` か `verified` を更新する。すべて見直し済みになったら、変更要求を反映済みにすることを提案する
- Claude Codeのskill `accordant-change-request`（`skills/accordant-change-request/`、ADR-027）：メールやチャットで受けた依頼を変更要求として受け付け、起点と依頼者を特定して文書を作る。影響範囲の見積もりと、重なる未決の変更要求の判定を示し、重なりがあれば協議の会議の準備を提案する
- Claude Codeのskill `accordant-adopt`（`skills/accordant-adopt/`、ADR-026）：既存のファイルをバンドルに取り込み、依存関係の候補を根拠付きで示して、利用者と対話しながら張る。書き込むのは、利用者が差分を承認した後だけ
- ガイド「既存のリポジトリにAccordantを導入する」（`docs/guide/adoption.md`）

## [0.8.0] - 2026-11-25

変更管理の支援を追加したリリース。見直しの順番と状況、見直しの記録、Markdown以外のファイルの更新の検出、重なる変更要求の協議を支援する。

### Changed

- 見直して変更が要らなかったことは、OKFの `verified` に記録するようにした（ADR-020）。文書が古いかどうかは、自分の内容の最終更新と `verified.at` の新しい方を、依存先の内容の最終更新（`generated.at`、`timestamp`、gitの日時）と比べる。見直しだけなら、下流の文書は古くならない。`impact`、`stale`、`progress` に適用する
- `assess --llm` の判定が `none` のときの更新案は、`generated` ではなく `verified` を更新する。出力の文言は `Proposal: record the review in verified`
- 出力のJSONの最終更新に `reviewed`（見直した日時）を追加した。テキストでは `reviewed` と示す
- 見直しの記録で、gitの日時を `generated` に書き込まないようにした（ADR-021）。下流の文書を古くしない効果は、`generated.at` を持つ文書にだけ働く。更新案は `verified` の行だけを変え、既存の行とコメントを残す。記録を失わずに追加できないときは、案を作らずにエラーにする（`assess` は `No proposal: ...` と示し、終了コード1）。`verified` だけの文書は、最も古い `verified.at` を内容の最終更新にする。MCPの `propose_update` の `review: true` は、空の `set` と `unset` を受け付ける

### Added

- `accordant meeting <変更要求>...`（ADR-025）：変更要求を協議する会議の準備の材料を示す。参加者の候補（`owner` と `requested_by`）、議題（重なりとベースライン）、`Meeting` の下書き（`--write` で作る）。`--audience internal|customer`。`--llm` で、決めるべき点と招集の文案も示す。ステークホルダーの文書の `side`（`internal`、`customer`）と `role` を読む。MCPの `meeting_context` も追加した
- `conflicts --llm <コマンド>`（ADR-024）：重なる組ごとに、2つの変更要求が両立できるかをLLMに判定させる。`conflict`、`duplicate`、`compatible`、`unclear` と、理由、協議で決めるべき点を示す。`--jobs`、`--timeout`。MCPの `conflicts_context` は、判定の材料と手順を返す
- 依存関係のキー `changes`（ADR-023）：変更要求から、その変更要求が変える文書（起点）を指す。見直しの連鎖は伝えない
- `accordant conflicts [bundle]`：未決の変更要求のうち、影響範囲が重なる組を、両方が変える文書と両方が届く文書とともに示す。`--settled` で決着した `state` の値を変えられる。`--format text|markdown|json`、`--link-base`。MCPの `conflicts` も追加した
- `estimate` は、起点の文書を渡さず `--request` だけを渡したとき、その変更要求の `changes` を起点にする。MCPの `estimate_context` の `documents` も省略できる
- Markdown以外のファイルで更新を検出する（ADR-022）：OKFの `resource` か `sources[].resource` がローカルのファイルを指すとき、見直したときのSHA-256を `resource_sha256` と `sources[].sha256` に記録する。`stale` は、今のファイルと違えば理由 `resource-changed`、記録がなければ `resource-unrecorded` で、今のSHA-256とともに知らせる。ファイルがなければ `resource-missing` で知らせる。テキストのファイル（gitと同じ規則で判断）は、改行コードのCRLFをLFとして計算する。ローカルのファイルは、`./` か `../` で始まる相対パスか `file:///` のURIで書く。`stale` の「Update date unknown, not compared:」の表示は「Update date unknown, not compared with dependencies:」にした。`validate` は、ファイルが存在しないとき `missing-resource`、記録の形が正しくないとき `invalid-sha256`、記録があるのに指す値がローカルのファイルとして読めないとき `unlinked-sha256` で警告する。MCPの `propose_update` は、`review: true`（または `resources: true`）でSHA-256の記録を更新する。MCPの `propose_update` は、フロントマターがYAMLとして読めなくなる案を、案として返さずにエラーにする
- MCPの `propose_update` の `review: true`：`verified` に今の日時を追加する案を作る。MCPの `list_documents` に `reviewed` を追加した
- `examples/pmbok/`：PMBOKの文書のテンプレート。依存関係を張ったバンドルで、最小構成（12件）と標準構成（28件）がある。コピーして使う
- `accordant list [bundle]`：文書を1行1件の表にする。`--type`、`--state`、`--status` で絞り込み、`--columns` でフロントマターのキーを列にし、`--sort` で並べる。`status: deprecated` の文書は既定で除く。`--format text|markdown|csv|json`（`csv` はBOM付き）、`--link-base`
- `accordant progress <変更要求>`：変更要求の影響範囲の文書ごとに、見直しの状況（`reviewed`、`to review`、`waiting`）を上流からの順に示す。すべて `reviewed` になるまで終了コードは1。`--format text|markdown|json`、`--link-base`。起点は、変更要求の `received_at` より古ければ `to review` になる
- MCPの `progress`：`progress --format json` と同じ内容を返す
- フロントマターの `received_at`：変更要求を受け付けた日時。`progress` の基準日時に使う。`validate` は、形式が正しくなければ `invalid-datetime` で警告する
- `impact` と `estimate` の `--order review`：上流から順に、どの文書も依存先の後になるように並べる。`impact` の `text` と、`estimate` の `text` と `markdown` では、ステップを示す。`text` では、ステップの数字を右に寄せる。既定（`--order depth`）の並び順は変えない
- `impact` と `estimate` のJSONの各文書に `step`（見直す順番のステップ）を追加した。MCPの `impact` と `estimate_context` の結果にも含まれる

## [0.7.0] - 2026-11-02

v0.5 から v0.7 の機能をまとめたリリース。0.5.0 と 0.6.0 は切っていない。

### Added

- `accordant init [bundle]`：`index.md`、`log.md`、型ごとのフォルダ（requirements、decisions、tasks、risks、meetings）を作る。既存のファイルは上書きしない。`--title`
- `accordant extract <meeting>`：議事録から Decision・Task・Requirement・Risk などの下書き（`status: draft`、`derived_from` で議事録を指す）を LLM で作る。既定は表示だけで、`--write` で新しいファイルだけを作る（どれかのファイルがすでにあれば、どれも作らない）。案が `validate` のエラーを増やすとき、案どうしのリンクを外したとき、書けなかったときは終了コード 1。`--llm`、`--by`、`--timeout`、`--format json`（`written`、`failed`、`skipped`、`dropped`）
- MCP の `extract_context`：議事録の全文、既存の文書の一覧、下書きの手順を返す
- `accordant estimate <document>...`：変更が届く文書、型と Task の `state` ごとの数、作り直しになる終わった Task、関わる人、期日に響く Milestone をまとめる。`--llm` で文書ごとの規模と工数の目安を LLM に出させ、合計する。`--request`、`--jobs`、`--format text|markdown|json`、`--link-base`
- MCP の `estimate_context`：`estimate` と同じ内容に、変更要求と文書の全文、見積もりの手順を足して返す
- `accordant assess <document>`：変わった文書の直接の依存元ごとに、その依存元を最後にコミットしてからの依存先の差分を示す。`--llm <command>`（または `ACCORDANT_LLM`）を付けると、そのコマンドに判定させ（`none` / `minor` / `major` と理由）、更新案を差分で出す。ファイルには書かない。`--all`、`--by`、`--timeout`、`--format json` に対応
- MCP の `assess_context`：`assess` と同じ材料を、依存先と依存元の全文と判定の手順付きで返す
- `accordant board --link-base <url>`：Markdown の表示名を `<url>` とパスをつないだリンクにする

### Changed

- `accordant board --format markdown` は、`--link-base` がなければパスをコードで示す（バンドルからの相対リンクは、貼った先で切れていた）。`waiting for` の前の空白が2つになっていたのを直した
- `assess` も LLM を `--jobs`（既定 4）まで並行して呼ぶ。Ctrl-C で止めると、実行中の LLM のコマンドも止める
- `propose_update` は、1行のマッピング（`generated: { by, at }` など）を1行のまま書き換える

## [0.4.0] - 2026-10-29

### Added

- `accordant mcp [bundle]`：stdio の MCP サーバー。読み取りのツール（`validate`、`list_documents`、`read_document`、`graph`、`impact`、`stale`、`board`、`sync_plan`）と、ファイルに書かない提案のツール（`propose_document`、`propose_update`）。提案は全文、差分、その変更で増える・減る問題を返す
- 実行時の依存として `@modelcontextprotocol/sdk` と `zod` を追加

## [0.3.0] - 2026-10-29

### Added

- `accordant sync [bundle]`：`type: Task` の文書と Backlog.md のタスクを双方向に変換する。既定は計画の表示で、`--write` で書き込む。両側で変わったタスクは衝突として知らせ、`--resolve accordant|backlog` で解消する。`--direction import|export` で片方向にできる
- `accordant board [bundle]`：Task を `state` ごとの列に並べる（text、markdown、json）。終わっていない Task を待っているものを示す

## [0.2.0] - 2026-10-29

### Added

- `accordant impact <document>`：文書が変わったときに見直す候補を、直接と間接に分けて列挙する。変更された文書より古いものに `needs review` を付ける。`--bundle` と `--format json` に対応
- `accordant stale [bundle]`：直接の依存先より古い文書と、`stale_after` を過ぎた文書を列挙する。`--format json` に対応
- 最終更新は `generated.at`、古い `timestamp`、git の最終コミットの author date の順に取る。日時は UTC オフセット付きの ISO 8601 だけを読む
- `--bundle <dir>`：すべてのコマンドでバンドルを指定できる（`[bundle]` と同時には指定できない）

## [0.1.0] - 2026-10-29

### Added

- `accordant validate`：OKF 0.2 への準拠（フロントマター、`type`、`index.md`、`log.md`）と、依存関係（存在しない依存先、循環）を検証する。`blocks` と `depends_on` による文書どうしの待ち合い（デッドロック）は警告として知らせる。`--format json` に対応
- 終了コード：問題がないか警告だけなら 0、`validate` のエラーがあれば 1、コマンドや引数の誤りなら 2
- `accordant graph`：依存グラフを Mermaid または JSON（バックリンク付き）で出力する。`--references` で本文のリンクも含める
- スキーマの仕様（`docs/spec/schema.md`）
- リポジトリの土台（AGENTS.md、CLAUDE.md、TypeScript と Bun の雛形、CI、コントリビュートの文書）

[Unreleased]: https://github.com/yutaponium/Adaptrace/compare/v3.3.0...HEAD
[3.3.0]: https://github.com/yutaponium/Adaptrace/compare/v3.2.0...v3.3.0
[3.2.0]: https://github.com/yutaponium/Adaptrace/compare/v3.1.0...v3.2.0
[3.1.0]: https://github.com/yutaponium/Adaptrace/compare/v3.0.0...v3.1.0
[3.0.0]: https://github.com/yutaponium/Adaptrace/compare/v2.0.0...v3.0.0
[2.0.0]: https://github.com/yutaponium/Adaptrace/compare/v1.1.0...v2.0.0
[1.1.0]: https://github.com/yutaponium/Adaptrace/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/yutaponium/Adaptrace/releases/tag/v1.0.0
