# 変更履歴

## 2026-12-26

* **Update**: [ADR-151](/decisions/adr-151-finalize-checks-and-conflicts.md) を `finalize` で確定した。メンテナーが2026-12-25に承認した内容に、2026-12-26に判断した追記（`resource` で指せるファイル、中止した決定の数え方）を含む
* **Update**: [ADR-151](/decisions/adr-151-finalize-checks-and-conflicts.md) の3に、中止した決定の数え方を加えた。取り消した文書を置き換えた決定は、中止していても、後から置き換えた決定が有効なら競合に数える（メンテナーの判断）
* **Update**: [ADR-151](/decisions/adr-151-finalize-checks-and-conflicts.md) の1に、`resource` で指せるファイルの決まりを加えた。バンドルの文書は指せず、`finalize` は `resource-in-bundle` で断る（メンテナーの判断）
* **Update**: [ADR-150](/decisions/adr-150-decided-resource.md) を `finalize` で確定した。メンテナーが2026-12-24に承認した内容で、本文は変えていない

## 2026-12-25

* **Create**: [ADR-151](/decisions/adr-151-finalize-checks-and-conflicts.md) の案を作成した。確定の前に照合するファイル、見直していない文書の扱い、決定の競合の示し方、確定するときの `status: draft` の削除、断る理由の2つのコードを決める。メンテナーが内容を承認した。確定は、機能3の最後のPRで行う

## 2026-12-24

* **Create**: [ADR-150](/decisions/adr-150-decided-resource.md) を作成した。`decide` が、判断した時点の `resource` とそのSHA-256も記録する。承認の後に別のファイルやURLに変えた変更要求を、`validate` が警告する（メンテナーの判断）
* **Create**: [ADR-149](/decisions/adr-149-format3-migration-rules.md) を作成した。`format: 3` への移行の細則を決める。置き換えの組み合わせごとの扱い、手での修正と記録の方法、廃止した依存先の扱いを含む（メンテナーの判断）

## 2026-12-23

* **Create**: [ADR-148](/decisions/adr-148-codes-by-action.md) を作成した。段階を理由に断るコードを、対処の種類ごとに `phase-not-allowed`、`phase-fix-by-hand`、`phase-ask-person`、`phase-nothing-to-do` に分け、`deprecated-document` を廃止する（メンテナーの判断）
* **Create**: [ADR-147](/decisions/adr-147-type-is-not-set.md) を作成した。文書の型は作成するときに決め、`set` では変えられない。承認なしで更新中になることと、型に合わないキーが残ることを防ぐためである（メンテナーの判断）
* **Create**: [ADR-146](/decisions/adr-146-one-hash-of-resource.md) を作成した。`snapshot` と `finalize` は、`resource` のファイルのSHA-256を `resource_sha256` にも書く。記録済みかどうかは、このキーだけで判定する（メンテナーの判断）
* **Update**: [ADR-145](/decisions/adr-145-copy-out-of-place.md) の対象に、`finalized` のない下書きを加えた（メンテナーの判断）
* **Create**: [ADR-145](/decisions/adr-145-copy-out-of-place.md) を作成した。`finalize` しない文書に `superseded_by` か `amended_by` があれば、判定せずに修正を求める。壊れた `finalized` は `validate` で見つける（メンテナーの判断）
* **Create**: [ADR-144](/decisions/adr-144-copy-of-unreadable.md) を作成した。`superseded_by` か `amended_by` が読めない文書を指すときは、その文書を判定できないとする（メンテナーの判断）
* **Create**: [ADR-143](/decisions/adr-143-replace-several.md) を作成した。複数の文書を1つの文書で置き換えられるようにする。人が中止した文書には、置き換えの写しを書かない（メンテナーの判断）。モデルを先に変更して検査した
* **Create**: [ADR-142](/decisions/adr-142-compare-without-version.md) を作成した。版のない依存先も、効力、改定、行き先は比べる（メンテナーの判断）。ADR-088の「版のない依存先とは比べない」を、版だけに限る。モデルに版のない文書を加えて検査した
* **Create**: [ADR-134](/decisions/adr-134-document-lifecycle.md) を作成した。文書を下書き、更新中、固定、廃止の4つの段階に分け、段階ごとにできる操作を決める。見直しの対象は、依存先の今の見え方が、前に見たときと違うかだけで判定する（メンテナーの判断）。廃止した依存先を比べない決定（ADR-088）を改める
* **Create**: [ADR-135](/decisions/adr-135-amends-and-record-types.md) を作成した。確定した文書の一部の改定を `amends` で表し、書き換えない型を決める（メンテナーの判断）
* **Create**: [ADR-136](/decisions/adr-136-records-and-analysis.md) を作成した。`state` を `decision_state` と `work_state` に分け、作業の経過を `work_events` に記録する（メンテナーの判断）。`state` だけの案と、`state` に判断の履歴を加える案は、実施の状況に答えられないので採らなかった
* **Create**: [ADR-137](/decisions/adr-137-connectors.md) を作成した。ほかの水準の文書とは、項目ごとの正本と履歴の扱いを決めたコネクタでつなぐ。`sync` はBacklog.mdのコネクタに移し、作業の状態の正本をBacklog.mdにする（メンテナーの判断）
* **Create**: [ADR-138](/decisions/adr-138-versions-and-finalize.md) を作成した。合意した内容を版の文書として残し、`snapshot` で下書きを作り、`finalize` で確定し、`revoke` で取り消す（メンテナーの判断）
* **Create**: [ADR-139](/decisions/adr-139-requirements-and-changes.md) を作成した。要件定義書は項目に分けて持ち、変更要求の対象、項目への反映、版の作成をつなぐ（メンテナーの判断）
* **Create**: [ADR-140](/decisions/adr-140-v4-development.md) を作成した。v4.0は専用のブランチで開発し、決まりをモデルで検査し、機能ごとにSpec Kitの仕様を作る。constitutionに原則VIIIとIXを加える（メンテナーの判断）。v3.xで段階的に出す案と、形式仕様記述の言語を使う案は採らなかった
* **Create**: [ADR-141](/decisions/adr-141-refuse-newer-format.md) を作成した。format がこのバージョンより新しいバンドルを、読み取りだけのコマンドとMCPのツールも newer-format で断る。古い版が、新しい形式を問題なしと示すのを防ぐためである。unrecorded で format を見ないとしたADR-133の決まりは、新しい形式についてだけ改める。警告を出して読み続ける案は採らなかった

## 2026-12-21

* **Update**: v3.3.0をリリースした。`package.json`、`.claude-plugin/plugin.json` の `version` と、`.claude-plugin/marketplace.json` の `ref` をそろえた（ADR-037）。npmには公開しない

## 2026-12-20

* **Create**: [ADR-133](/decisions/adr-133-unrecorded-files.md) を作成した。どの文書からも指されていないファイルを一覧にするコマンド unrecorded とMCPのツール unrecorded_files を加える。判定は stale と同じ規則で行い、.gitignore はgitを使わずに読み、除外は adaptrace.yml の unrecorded_exclude に書く。health に入れる案と、gitのコマンドを使う案は採らなかった

## 2026-12-19

* **Create**: [ADR-131](/decisions/adr-131-speckit-existing-rules.md) を作成した。Spec Kitの最初の試行で、既存の規則（断る条件、ADR）が仕様と計画から漏れ、実装のレビューで重い指摘が多く出た。次の機能でもSpec Kitを使い、constitutionに原則VIを加え、仕様と計画のテンプレートで既存の規則を書き出すようにする（メンテナーの判断）。Spec Kitをやめる案と、本体のテンプレートを直接変える案は採らなかった
* **Create**: [ADR-132](/decisions/adr-132-source-layers.md) を作成した。src/ を基盤、検査、機能、出力、入口の層に分け、下の層だけを読み込む。2組の循環依存とMCPからCLIへの読み込みをなくし、scripts/check-deps.ts でCIで検査する（メンテナーの判断）。外部の依存検査ツールと、モノレポにする案は採らなかった
* **Create**: [ADR-130](/decisions/adr-130-record-quick-fix.md) を作成した。VS Codeの拡張機能の記録のQuick Fixのために、validate の指摘に記録できるコマンド（records）を、review と stamp に読んだファイルのSHA-256と --expect-sha256 を加える。記録する人は設定 adaptrace.actor だけで指定する（メンテナーの判断）。拡張機能が message の文言で判定し続ける案と、プレビューの内容を拡張機能で比べる案は採らなかった
* **Create**: [ADR-129](/decisions/adr-129-spec-kit-pilot.md) を作成した。仕様駆動開発のツールにSpec Kit（v1.5.1、MIT）を使い、VS Codeの拡張機能の記録のQuick Fixで試行する。Spec Kitのファイルはコミットし、skillは利用者が呼んだときだけ動かす。判断の理由はこれまでどおりADRに書く（メンテナーの判断）。cc-sdd、OpenSpec、Kiroは採らなかった

## 2026-12-17

* **Create**: [ADR-125](/decisions/adr-125-vscode-extension.md) を作成した。VS Codeの拡張機能を `editors/vscode/` に置き、人が保存した後に `validate --strict` と `stale` を実行して、Problemsパネルとステータスバーに出す。文書は書き換えない（メンテナーの判断）。人がエディターで書き換えたときに、コミットやCIまで気付かなかったためである。保存のたびに `stamp` を自動で実行する案と、最初からLanguage Serverにする案は採らなかった

## 2026-12-16

* **Update**: v3.2.0をリリースした。`package.json`、`.claude-plugin/plugin.json` の `version` と、`.claude-plugin/marketplace.json` の `ref` をそろえた（ADR-037）。npmには公開しない
* **Create**: ADR-124 skillの共通の部分は、1つの元のファイルから生成する
* **Create**: コマンドに渡す自由な文を一重引用符で囲む決定を記録した（[ADR-123](/decisions/adr-123-quote-free-text.md)）
* **Create**: skillの計算のうち、resource_sha256の記録とBacklog.mdのステータスの対応をCLIに移す決定を記録した（[ADR-122](/decisions/adr-122-cli-for-skill-calculations.md)）
* **Create**: [ADR-121](/decisions/adr-121-commonmark-parser.md) を作成した。本文のリンクを、CommonMarkのパーサー `mdast-util-from-markdown` で読む。実行時の依存に加える（メンテナーの判断）。正規表現の読み方では、`index` のレビューでCommonMarkとの違いの指摘が続いたためである。読み取り器の自作と `markdown-it` の案は採らなかった

## 2026-12-15

* **Create**: [ADR-120](/decisions/adr-120-index.md) を作成した。コマンド `index` を加え、`index.md` の目次の行を書く（メンテナーの判断）。9つのskillが目次の行を手で書いていたためである。行の形を既存の行に合わせる案と、`new --index` の案は採らなかった
* **Create**: [ADR-119](/decisions/adr-119-body.md) を作成した。コマンド `body` を加え、文書の本文を `.body` に書き出す（メンテナーの判断）。skillが本文の全体を書き写していたためである。`--append-file` と `--replace` の案は採らなかった
* **Create**: [ADR-118](/decisions/adr-118-config.md) を作成した。コマンド `config` を加え、`adaptrace.yml` の `timezone` を書く。`info` に `--timezone` を加える（メンテナーの判断）。skillが `adaptrace.yml` に1行を手で書くため、既存の行の置き換えや名前の確認の決まりが要っていたためである。`today --save` と `migrate --timezone` の案は採らなかった
* **Update**: v3.1.0をリリースした。`package.json`、`.claude-plugin/plugin.json` の `version` と、`.claude-plugin/marketplace.json` の `ref` をそろえた（ADR-037）。npmには公開しない
* **Create**: [ADR-117](/decisions/adr-117-skill-reference.md) を作成した。skillの共通の節のうち、場面を限って使う決まりを、各skillのフォルダの `reference.md` に移す（メンテナーの判断）。共通の節がSKILL.mdの42〜63%を占め、実行役が必要な決まりを探しにくいと報告し続けていたためである。ADR-104のうち、別のファイルに移す案を採らないという判断を置き換える。共通の節をすべて移す案は、毎回読むので量が減らないため採らなかった
* **Create**: [ADR-116](/decisions/adr-116-log.md) を作成した。コマンド `log` を加え、`log.md` の今日の見出しに1行を書く。見出しと行の位置、今日の日付をCLIが決める（メンテナーの判断）。12のskillが、見出しの順、行の形、日付の決め方を共通の節に持ち、手で書いていたためである。同じ行がすでにあれば、書き込まずに終了コード0で知らせる。MCPのツールは作らない
* **Create**: [ADR-115](/decisions/adr-115-info.md) を作成した。コマンド `info` を加え、版、機能の名前の一覧、バンドル、移行済みか、今日の日付、`adaptrace.yml` のある候補を1回で出す（メンテナーの判断）。skillが `--help` の行を照らし合わせ、`migrate` の `config` が `null` かで移行済みを読んでいたためである。名前は、フロントマターの `status` と紛らわしいので `status` にしなかった。候補は作業ディレクトリから2階層下までとした
* **Create**: [ADR-114](/decisions/adr-114-today.md) を作成した。コマンド `today` を加え、今日の日付を `adaptrace.yml` の `timezone` で出す。`timezone` は `地域/都市` の形の名前と `UTC` だけを受け付ける（メンテナーの判断）。skillが `date` コマンドで今日の日付を求める手順で、CLIとタイムゾーンの解釈が食い違い、レビューの重い指摘が4回続いたためである。作業の初めの確認（設計の問題E）にまとめる案は、skillのPRが遅れるので採らなかった
* **Create**: [ADR-113](/decisions/adr-113-link-dedupe.md) を作成した。`link` に `--dedupe` を加え、同じキーに2回書いた依存先を1つにする（メンテナーの判断）。skill「adaptrace-health」が重複を手で外し、`modified` を手で書く手順で、日時の規則を文章で再現する必要があり、レビューの重い指摘が5回続いたためである。手での削除の順番を決める案は、既にある未来の日時を扱えないので採らなかった
* **Create**: [ADR-112](/decisions/adr-112-time-zone.md) を作成した。`adaptrace.yml` にキー `timezone` を加え、CLIが今の日時を書くときのタイムゾーンを決める。skillは原則として `--at` を付けず、`supersede` は依存元を作る前に実行する（メンテナーの判断）。手順0の日時と今の日時が混ざると記録が断られ、`--at` の決まりがskillの多くの箇所を占めていたためである。`supersede` にだけ `--at` を残す案は、決まりと断られたときの対処がskillに残るので採らなかった
* **Create**: [ADR-111](/decisions/adr-111-body-file-for-records.md) を作成した。`review` と `stamp` に `--body-file` を加え、既存の文書の新しい本文を渡して、本文と記録を1回で書く（メンテナーの判断）。本文を先に手で書くと、記録のプレビューを承認の後にしか実行できず、skillに比べる手順と戻す手順が要ったためである。計画の要約を `--write --expect` で照合する案は、本文を先に書く流れが残るので採らなかった

## 2026-12-14

* **Create**: [ADR-110](/decisions/adr-110-new-at.md) を作成した。`new` に `--at`、`--created-at`、`--created-by` を加え、`--body-file` に作る文書の隣の `<文書のパス>.body` を渡せるようにした。skillは新しい文書をすべて `new` で作る（メンテナーの判断）。手で作る文書の決まりが、skillの共通の節の大きな部分を占めていたためである。`new --at` の後に `stamp --at` で書く最初の案は、コミットが1つのファイルで `stamp` が断るため採らなかった
* **Create**: [ADR-109](/decisions/adr-109-review-redesign.md) を作成した。重い指摘のあるレビューが7回続いたら、修正を続ける前に設計を見直す（メンテナーの判断）
* **Create**: [ADR-108](/decisions/adr-108-review-fix-range.md) を作成した。重い指摘の修正は、修正したコミットだけを `/code-review medium` で見て、重い指摘がなくなってから全体を `high` で見る（メンテナーの判断）
* **Create**: [ADR-107](/decisions/adr-107-refusal-json.md) を作成した。断るとき、`--format json` なら理由のコードと対処の種類をJSONで出す（メンテナーの判断）。skillが英語の文の断片ごとに対処を書いていたのを、対処の種類ごとの扱いに置き換えるためである
* **Create**: [ADR-106](/decisions/adr-106-health-kept.md) を作成した。`health` の提案を残すと決めたことを、提案の対象の文書のフロントマターの `health_kept` に、`health --keep` で記録する（メンテナーの判断）。`log.md` に決まった形の行を書き、skillが照らし合わせる案は、判定をskillに置くことになるので採らなかった。`adaptrace.yml` に置く案と、両方に置く案も採らなかった
* **Create**: [ADR-105](/decisions/adr-105-write-conflict-check.md) を作成した。既存のファイルを書き換えるコマンドは、書き込む直前に、計画したファイルが読んだときから変わっていないかを内容で確認し、変わっていれば何も書かずに断る（メンテナーの判断）。確認せずに上書きしていたので、同時に実行したコマンドや、人が保存した変更が消えたためである

## 2026-12-13

* **Create**: [ADR-104](/decisions/adr-104-skill-common-path.md) を作成した。各skillの冒頭に「よく通る流れ」の要約を置く。要約は手順への案内で、新しい決まりを書かない。共通の節は変えない（メンテナーの判断）。skillの試験で、共通の節が長く必要な決まりを探しにくいと、ほぼすべての回で報告されたためである
* **Update**: v3.0.0をリリースした（[ADR-075](/decisions/adr-075-release-v2.md)）。`package.json`、`.claude-plugin/plugin.json` の `version` と、`.claude-plugin/marketplace.json` の `ref` をそろえた（ADR-037）。npmには公開しない
* **Supersede**: [ADR-103](/decisions/adr-103-first-version-as-recorded.md) を作成し、ADR-102を置き換えた。初めての版を依存元に書くのは、`stamp` が内容をそのまま記録するときだけにする（メンテナーの判断）。ADR-102は、内容や意味を変える書き込みでも依存元に書いていた。依存元が見ていない変更が、見直し済みになっていたためである
* **Create**: [ADR-102](/decisions/adr-102-first-version-dependents.md) を作成した。文書に初めて版ができる記録では、記録があってその文書の項目がない依存元に、新しい版を書く（メンテナーの判断）。記録する順番によって、依存元が `stale` に出るかどうかが変わっていたためである
* **Create**: [ADR-101](/decisions/adr-101-assess-versions.md) を作成した。`assess` は、依存先が変わったかを `stale` と同じく版で判定し、gitの差分は材料にだけ使う（メンテナーの判断）。依存先と依存元の変更を1つのコミットに入れると、`stale` に出る依存元を「変わっていない」と判定し、`verified` の案を作っていたためである
* **Create**: [ADR-100](/decisions/adr-100-supersede-generated-by.md) を作成した。`supersede` で新しい文書の `generated` を進めるときは、`by` も `--by` にする（メンテナーの判断）。`generated.at` だけを進めると、新しい文書を書いた人が置き換えの日時に変えたという、実在しない記録になっていたためである
* **Create**: [ADR-099](/decisions/adr-099-git-dates-versions.md) を作成した。初回の移行で `dependency_versions` を入れるときは、gitから補った日時でも依存先と比べる（メンテナーの判断）。v2で日時のなかった文書は、v3の `migrate` で直接移行すると依存先より古くても `stale` に出ず、先に `migrate-dates` を実行した場合と結果が違ったためである
* **Create**: [ADR-098](/decisions/adr-098-meaning-without-body.md) を作成した。本文が同じでも、最後の見直しの後に変わった依存先か見直しの依頼がある文書では、`review --meaning-changed` で意味の変わった見直しを記録できる（メンテナーの判断）。依存先の変更で意味が変わったことを依存元に伝えるには、`review` と `stamp` の2段階が要り、案内もなかったためである
* **Create**: [ADR-097](/decisions/adr-097-first-record-ack.md) を作成した。記録のない文書に初めて記録するときは、見直しの記録でも `--ack` を求めない（メンテナーの判断）。同じくすべての依存先の今の版を書く `stamp` より、見直しの記録の方が厳しい条件になっていたためである
* **Create**: [ADR-096](/decisions/adr-096-sync-dependency-import.md) を作成した。`sync` の取り込みで題と本文が変わらず `depends_on` だけが変わったときは、`link` と同じく記録する。追加した依存先には見直しの依頼を書き、外すだけなら `modified` と `content_sha256` だけを更新する（メンテナーの判断）。Backlog.mdで依存関係を付け替えると `generated` が進み、`link` と違って依存元すべてが見直しの対象になっていたためである

## 2026-12-11

* **Create**: [ADR-095](/decisions/adr-095-refusal-exit-code.md) を作成した。バンドルや文書の状態による拒否は、終了コード1でメッセージだけを示し、使い方の誤り（終了コード2）と分ける（メンテナーの判断）。対処の案内が使い方の表示に埋もれ、CIやエージェントが2つを区別できなかったためである
* **Create**: [ADR-094](/decisions/adr-094-review-unchecked-dependencies.md) を作成した。見直しの記録は、残す見直しの依頼の依存先と、廃止した依存先の版を `dependency_versions` に書かない（メンテナーの判断）。`--ack` の確認から除いた依存先まで、見直したと記録していたためである
* **Create**: [ADR-093](/decisions/adr-093-link-meaning-changed.md) を作成した。`link` に `--meaning-changed` を追加し、依存関係を外したことで意味が変わった文書を `generated` で記録できるようにする（メンテナーの判断）。外すだけの `link` を編集にした（ADR-090）後、意味の変更を記録して依存元に伝えるコマンドがなかったためである
* **Create**: [ADR-092](/decisions/adr-092-dependency-versions.md) を作成した。`dependency_sha256` を `dependency_versions` に改め、依存先の版を `by` と `at` のまま書き、各項目に文書自身の `content_sha256` の短縮形（`of`）を加える（メンテナーの判断）。値が人に読めず、マージで見直していない内容に見直しが付くことがあったためである。`format: 2` の定義を置き換え、このリポジトリのバンドルを変換した
* **Create**: [ADR-091](/decisions/adr-091-hash-json-shape.md) を作成した。`content_sha256` の `v1` の内容のキーを、単純な書き方（1行のスカラー、1行のリスト、そのブロック形式のリストなど）に限る。合わない文書は、`validate` のエラーにする（メンテナーの判断）。Bunの結果を正とする仕様では、ほかの実装が同じハッシュを計算できなかったためである。YAMLを広く許して読み方が違う書き方だけを除く案は、自作のパーサーとBunの違いが尽きず、採らなかった

## 2026-12-10

* **Create**: [ADR-090](/decisions/adr-090-link-remove-edit.md) を作成した。依存関係を外すだけの `link` は、`verified` を書かず、`modified` と `content_sha256` だけを更新する編集として記録する（メンテナーの判断）。関係のない依存先が変わった文書から依存関係を外すには、事実でない見直しを `--ack` で宣言する必要があったためである
* **Create**: [ADR-089](/decisions/adr-089-record-commands.md) を作成した。`settle` と `stamp --verified` を削除し、記録の手段を `review`、`stamp`、`migrate` の3つにする。依頼を残したまま言い回しの修正を記録する `review --keep-requests`、`supersedes` を外す `link --remove`、MCPの `propose_migrate` を追加する（メンテナーの判断）。記録の手段ごとに断る条件が違い、MCPだけのクライアントは規則に合わない文書から抜け出せなかったためである
* **Create**: [ADR-088](/decisions/adr-088-dependency-hash.md) を作成した。依存先を見直した時点の版を、文書のキー `dependency_sha256` にハッシュで記録する。`stale`、`impact`、`progress`、記録の前の確認は、日時で比べない（メンテナーの判断）。マージ、`stamp`、`sync` の取り込みで、見直していない依存先の変更が `stale` から消えていたためである。データ形式の版を2にする
* **Create**: [ADR-087](/decisions/adr-087-sync-import-drift.md) を作成した。記録のない変更があるタスクには、`sync` が内容を変える取り込みをしない。`--resolve backlog` を付けても同じである（メンテナーの判断）。取り込むと、手の変更が `content_sha256` に入り、記録済みとして扱われるためである
* **Create**: [ADR-086](/decisions/adr-086-content-baseline.md) を作成した。記録のない変更は、文書のキー `content_sha256` だけで判定する。値はAdaptraceが最後に書いた、または記録した時点の内容のハッシュで、記録と依頼の項目には `sha256` を書かない（メンテナーの判断）。項目の `sha256` から最も新しいものを日時で推測する判定が、8か所で食い違い、レビューで重い指摘が続いたためである
* **Update**: [ADR-086](/decisions/adr-086-content-baseline.md) に従い、このバンドルを `adaptrace migrate` で移行し、すべての文書に `content_sha256` を追加した

## 2026-12-09

* **Create**: [ADR-085](/decisions/adr-085-git-first-migration.md) を作成した。gitは移行前のバンドルに対する初回の `migrate` だけで使い、移行した後はどのコマンドもgitを見ない。gitの外では `--no-git` で移行する（メンテナーの判断）。gitの中か外か、移行の前か後かの組み合わせで、案内の行き止まりがレビューで続いたためである
* **Update**: [ADR-084](/decisions/adr-084-remedies.md) に追記した。`migrate <文書> --reviewed` を、人の見直しを根拠に記録を作り直すコマンドにし、記録と依頼の問題の対処をほぼすべて `--reviewed` にする（メンテナーの判断）。案内が指す `--reviewed` が、`review` と共有する判定で断られる行き止まりが、レビューで続いたためである
* **Create**: [ADR-084](/decisions/adr-084-remedies.md) を作成した。規則に合わない文書の対処を、理由ごとに4つの種類（`migrate`、`--reviewed`、手での修正、Adaptraceの更新）で1か所に決め、すべての案内をそこから作る。修正するコマンドは `migrate` だけとする（メンテナーの判断）。案内が手で書かれて散らばり、案内どおりに実行すると別のコマンドに断られる誤りが、レビューで続いたためである
* **Create**: [ADR-083](/decisions/adr-083-bundle-root.md) を作成した。`adaptrace.yml` があるディレクトリを、Adaptraceのバンドルのルートとする。ルートの印は `adaptrace.yml` と、`okf_version` を書いた `index.md` だけにし、`log.md` は使わない（メンテナーの判断）。OKFにはルートに必ず置くファイルがなく、`adaptrace migrate` の入れ子の検出が推測になり、レビューで収束しなかったためである
* **Update**: [ADR-082](/decisions/adr-082-entry-check.md) に従い、`adaptrace migrate` と設定のファイル `adaptrace.yml` を追加した。このバンドルにも `adaptrace.yml` を置いた
* **Create**: [ADR-082](/decisions/adr-082-entry-check.md) を作成した。書き込むコマンドは、入口で文書の形式を1回だけ検査し、規則に合わない文書を来歴に関係なく同じ案内で断る。規則は、バンドルの `adaptrace.yml` に書くデータ形式の版で選ぶ（メンテナーの判断）。規則に合わない文書の扱いが、コマンドごとに違っていたためである。v3.0.0のリリースを遅らせて、一度に導入する
* **Create**: [ADR-081](/decisions/adr-081-supersede-record-time.md) を作成した。[ADR-080](/decisions/adr-080-record-time.md) で対象外とした `supersede` も、新しい文書と付け替える文書の `modified` より前の日時を書かない（メンテナーの判断）。v3.0.0に含めるためである。記録と同じ日時を許すなど、`supersede` の独自の決まりは残す
* **Create**: [ADR-080](/decisions/adr-080-record-time.md) を作成した。記録を書く機能は、`stamp` と同じ決まりで記録する日時を選ぶ（メンテナー承認）。`assess` の更新案と `sync` が、`modified` と未来の日時を見ずに書いていたためである

## 2026-12-08

* **Create**: [ADR-079](/decisions/adr-079-backfill-named-documents.md) を作成した。`stamp --backfill` に文書を指定したときは、gitで確認できない文書にも、人の確認を根拠にハッシュを追加する（メンテナー承認）。skill `adaptrace-adopt` が、元の日時を残したまま取り込んだ直後にハッシュを追加するためである。あわせて、skillの共通の節から、ハッシュのない文書をgitで調べるという記述を削除した
* **Update**: [ADR-064](/decisions/adr-064-content-hash.md)、[ADR-070](/decisions/adr-070-content-hash-split.md)、[ADR-075](/decisions/adr-075-release-v2.md) に従い、v3.0.0の変更として、`validate` のgitの検査と、`supersede` の付け替えの推測を削除した。ADRで決めていなかった点は、次のとおり決めた（メンテナー承認）。`stamp --backfill` と `migrate-dates` は、移行のためにgitを使うまま残す。`link`、`settle`、`supersede` は、ハッシュのない文書に記録を書くことを断り、先に `stamp --backfill` か `stamp` を求める。あわせて、`missing-content-hash` を `--strict` でなくても示し、`--strict` で失敗にした。調べていない文書を、CIで見落とさないためである
* **Update**: [ADR-076](/decisions/adr-076-mcp-write-tools.md) と [ADR-078](/decisions/adr-078-frontmatter-by-tools.md) に従い、MCPの `propose_update` を `adaptrace set` と同じ処理にした。`review`、`resources`、依存関係のキー、`review_requested` の変更を削除した。`resources` は、ADR-076の削除の対象になかったが、`set` の規則（`resource_sha256` は記録のキー）にそろえて削除した（メンテナー承認）。v3.0.0の変更である
* **Update**: READMEとガイド、仕様の手順を、`review` と `set` に合わせた（[ADR-077](/decisions/adr-077-review-command.md)、[ADR-078](/decisions/adr-078-frontmatter-by-tools.md)）
* **Update**: skillの手順とプラグインのhookを、`review` と `set` に合わせた（[ADR-077](/decisions/adr-077-review-command.md)、[ADR-078](/decisions/adr-078-frontmatter-by-tools.md)）
* **Update**: MCPのツールの説明文と、`link`、`supersede` のメッセージで、見直しの記録に `review` と `propose_review` を案内するようにした（[ADR-077](/decisions/adr-077-review-command.md)）
* **Update**: [ADR-078](/decisions/adr-078-frontmatter-by-tools.md)に従い、フロントマターを変える `adaptrace set` を追加し、`validate` の `stale-generated` の案内を、変わった部分（フロントマターか本文か）で分けた
* **Update**: `supersede` は、付け替える文書の記録か依頼より前の `--at` を断るようにした。同じ日時は許す（メンテナー承認。先に承認した「同じ日時も断る」から、レビューを受けて変えた）。見直しの依頼が文書の最も新しい項目になり、`review` が書き換えを手の変更と区別できるようにするためである。同じ新しい文書への2回目の `supersede` も、間に記録があれば新しい依頼を追加する
* **Update**: PR #71のレビューで、`review` の判定の穴が、ハッシュのない文書と `supersede --at` の日時に集まったため、次のように決めた（メンテナー承認）。`review` は、最も新しい記録か依頼にハッシュがない文書を断り、先に `stamp --backfill` か `stamp` を求める。`supersede` は、付け替える文書の最新の記録か、ほかの依頼と同じか、より前の `--at` を断る。依頼が最も新しい項目になり、`review` が依頼の内容と比べられるようにするためである。`supersede` の変更は、関係するskillの修正と一緒に、別のPRで行う。`stamp` は、存在しない依存先（`dependency-target`）がある文書にも書く。手の変更を記録してから `link --remove` で外せるようにするためである
* **Update**: [ADR-078](/decisions/adr-078-frontmatter-by-tools.md) に従い、`review` は、最新の記録の後に記録なしに `title`、依存関係のキー、`sources` が変わった文書を、`--meaning-changed` があっても断ることにした。最も新しい記録か依頼にハッシュがない文書も、同じく断る。どちらも、先に `stamp` で記録する
* **Creation**: 人が手で変更するのは本文だけにし、フロントマターはCLI、MCPのツール、skillで変更すること、CLIに `adaptrace set` を追加することを [ADR-078](/decisions/adr-078-frontmatter-by-tools.md) として記録した（メンテナー承認）。ADR-077の実装で、手の修正の意味をフロントマターについて判断するのが難しいと分かったためである
* **Update**: [ADR-077](/decisions/adr-077-review-command.md) の実装で、`review` が `--meaning-changed` なしでは記録しない場合を決めた。最新の記録の後にタイトル、依存関係のキー、`sources` が変わった文書、記録のない文書、記録にハッシュがなく、gitで変更がないと確認できない文書である。手の修正を言い回しの修正として誤って記録しないためである。詳細は `docs/spec/schema.md` の「見直しの記録」
* **Creation**: 見直しの記録を `adaptrace review` と `propose_review` にまとめ、記録の方法を文書の状態からコマンドが決めることを [ADR-077](/decisions/adr-077-review-command.md) として記録した（メンテナー承認）。ADR-076の実装で、見直しの手順を説明文で案内すると食い違いが出続けたためである
* **Creation**: MCPに `propose_link`、`propose_settle`、`propose_stamp`、`propose_supersede` を追加し、`propose_update` の依存関係と見直しの機能をv3.0.0で削除し、ツールの説明文を短くすることを [ADR-076](/decisions/adr-076-mcp-write-tools.md) として記録した（メンテナー承認）。2026-12-08の監査で、MCPの書き込みが `propose_update` に集まり、CLIと記録の意味が違うと分かったためである
* **Creation**: v1.1.0の次のリリースをv2.0.0にし、gitの検査と付け替えの推測をv3.0.0で削除し、npmには公開しないことを [ADR-075](/decisions/adr-075-release-v2.md) として記録した（メンテナー承認）。`meeting --write` の互換性のない変更（ADR-056）があるためである

## 2026-12-04

* **Creation**: Taskの完了の値から、Backlog.mdの途中のステータスを `--done` を渡したときも除くことを [ADR-074](/decisions/adr-074-done-middle-statuses.md) として記録した（メンテナー承認）。ADR-073のskillの追従で、`--done` を渡すと検証待ちのTaskが完了になり、skillの文章では防ぎきれないと分かったためである
* **Creation**: 完了の判定を `stale`、`coverage`、`board`、`estimate` でそろえ、Backlog.mdの `statuses` の扱いを決めたことを [ADR-073](/decisions/adr-073-finished-states.md) として記録した（メンテナー承認）。仕様の対応表の作業で、`board` と `estimate` だけ判定が違うと分かったためである
* **Creation**: ADRへのハッシュの追加、`migrate-dates` でハッシュを書かないこと、skillでの記録の書き方を [ADR-071](/decisions/adr-071-hash-in-adrs-and-skills.md) として記録した（メンテナー承認）。ADR-072に合わせて、skillでの記録の書き方を改めた
* **Update**: skillで、`generated` と `verified` を `adaptrace stamp` で書き、依存関係を `adaptrace link` で変え、見直しの依頼を `adaptrace settle` で済ませるようにした。新しい文書に `created` を、内容以外の変更に `modified` を書く（[ADR-071](/decisions/adr-071-hash-in-adrs-and-skills.md)、[ADR-072](/decisions/adr-072-link-and-settle.md)）
* **Creation**: 依存関係を変える `link` と、見直しの依頼を済ませる `settle` をCLIに追加し、`verified` を書く前にほかの依存先の変更を確認する方針を [ADR-072](/decisions/adr-072-link-and-settle.md) として記録した（メンテナー承認）。skillの追従のレビューが、skillの文章で記録の書き方を決める方法では収束しなかったためである

## 2026-12-03

* **Update**: [ADR-064](/decisions/adr-064-content-hash.md)が `sha256` を書く機能に挙げた `migrate-dates` は、ハッシュを書かないことにした（メンテナー承認）。書く日時はgitの履歴から取るので、その後に内容が変わっていないかを確認できないためである。移行の後に `adaptrace stamp --backfill` を実行し、gitの検査を通った文書にだけハッシュを書く
* **Update**: すべての文書で、最新の記録（`generated` か `verified`）に内容のハッシュ `sha256` を追加した（`adaptrace stamp --backfill --write`、[ADR-064](/decisions/adr-064-content-hash.md)、[ADR-070](/decisions/adr-070-content-hash-split.md)）。メンテナーの指示による。本文と記録の日時は変えていない
* **Creation**: 内容のハッシュを2つにし、本文の正規化の `v1` を決め、見直しの依頼にもハッシュを記録する方針を [ADR-070](/decisions/adr-070-content-hash-split.md) として記録した（[ADR-064](/decisions/adr-064-content-hash.md) を改める）
* **Update**: ADR-001、002、004、006、008、010、012、036に、根拠を確認した記録として `verified` を追加した（[ADR-069](/decisions/adr-069-stale-generated-before-supersede.md)）
* **Creation**: `supersede` が更新漏れを隠さず、更新漏れの検出が付け替えだけを除く方針を [ADR-069](/decisions/adr-069-stale-generated-before-supersede.md) として記録した
* **Update**: すべての文書に `created` と `modified` を追加した（`adaptrace migrate-dates --write`、[ADR-068](/decisions/adr-068-dates-and-wording-review.md)）
* **Creation**: ADRに日時のキーを追加してよいこと、言い回しの修正を見直しの記録と一緒に提案できることを [ADR-068](/decisions/adr-068-dates-and-wording-review.md) として記録した

## 2026-12-02

* **Update**: [ADR-067](/decisions/adr-067-review-request-removal.md)で実装のときに決めるとした、依頼の項目を削除する手段を決めた。新しいコマンドは加えず、MCPの `propose_update` が、`review: true` と一緒に、または内容の変更と一緒に、`review_requested` の `set` と `unset` を受け付ける。`set` では今ある項目だけを残せる
* **Creation**: 見直しの依頼を、見直した人が項目を削除して済ませる方針を [ADR-067](/decisions/adr-067-review-request-removal.md) として記録した（ADR-065の一部を改めた）

## 2026-12-01

* **Creation**: 見直しの依頼を追加した変更を、更新漏れの検出で記録として数えない方針を [ADR-066](/decisions/adr-066-review-request-not-record.md) として記録した（ADR-065の一部を改めた）
* **Creation**: Adaptraceが自動で書き換えた文書に見直しの依頼を記録する方針を [ADR-065](/decisions/adr-065-review-requested.md) として記録した

## 2026-11-30

* **Creation**: 内容のハッシュで更新漏れを検出する方針を [ADR-064](/decisions/adr-064-content-hash.md) として記録した
* **Creation**: 値がないこと、完了と中止、下書き、内容の更新の意味を統一する方針を [ADR-063](/decisions/adr-063-semantics.md) として記録した
* **Creation**: 日付だけの `occurred_at` を `--strict` で失敗にしない方針を [ADR-062](/decisions/adr-062-occurred-at-date-only.md) として記録した
* **Creation**: プラグインにMCPサーバーとhookを含める方針を [ADR-060](/decisions/adr-060-plugin-mcp-hook.md) として記録した
* **Creation**: `occurred_at` の不足を `--strict` で失敗にしない方針を [ADR-059](/decisions/adr-059-occurred-at-warning.md) として記録した
* **Creation**: 根拠のないADRに後から根拠を追加する方針を [ADR-061](/decisions/adr-061-basis-for-old-adrs.md) として記録した
* **Update**: 根拠のなかった古いADR 13件に、`sources` か `derived_from` を追加した（[ADR-061](/decisions/adr-061-basis-for-old-adrs.md)）
* **Creation**: 判断と要件の根拠を書く方針を [ADR-058](/decisions/adr-058-basis-keys.md) として記録した
* **Creation**: エージェントが直接書いた文書を検出する方針を [ADR-057](/decisions/adr-057-validate-strict.md) として記録した
* **Creation**: 会議の前に作る下書きのパスの方針を [ADR-056](/decisions/adr-056-meeting-path.md) として記録した
* **Creation**: skill `adaptrace-health` で中止を記録する方針を [ADR-055](/decisions/adr-055-health-stop.md) として記録した
* **Creation**: skillで判断の置き換えと作業の中止を扱う方針を [ADR-054](/decisions/adr-054-supersede-in-skills.md) として記録した
* **Creation**: 判断の置き換えで依存関係を付け替えるCLIの方針を [ADR-053](/decisions/adr-053-supersede-command.md) として記録した

## 2026-11-29

* **Creation**: 議事録の `Meeting` に日時と出席者を書く方針を [ADR-052](/decisions/adr-052-meeting-keys.md) として記録した
* **Creation**: やり取りを記録するskillの方針を [ADR-051](/decisions/adr-051-record-skill.md) として記録した

## 2026-11-28

* **Creation**: 新しい文書を作るCLIのコマンドの方針を [ADR-050](/decisions/adr-050-new-command.md) として記録した
* **Creation**: 型ごとの推奨キーの方針を [ADR-049](/decisions/adr-049-recommended-keys.md) として記録した
* **Creation**: 会議以外のやり取りを記録する型の方針を [ADR-048](/decisions/adr-048-communication-type.md) として記録した
* **Creation**: 依存関係のキーと型の書き間違いを警告する方針を [ADR-047](/decisions/adr-047-key-spelling.md) として記録した

## 2026-11-26

* **Creation**: Backlog.mdでアーカイブされたタスクの扱いを [ADR-046](/decisions/adr-046-sync-archived.md) として記録した
* **Creation**: Backlog.mdとの同期を支援するskillの方針を [ADR-045](/decisions/adr-045-sync-skill.md) として記録した
* **Creation**: レビューの進め方を [ADR-044](/decisions/adr-044-review-order.md) として記録した（[ADR-017](/decisions/adr-017-gemini-review.md) の一部を置き換える）
* **Creation**: リスクの見直しを支援するskillの方針を [ADR-043](/decisions/adr-043-risk-skill.md) として記録した
* **Creation**: skillの試験の必要度を判断して確認を取る方針を [ADR-042](/decisions/adr-042-skill-test-judgement.md) として記録した（[ADR-026](/decisions/adr-026-adopt-skill.md) の一部を置き換える）
* **Creation**: マイルストーンの判定を支援するskillの方針を [ADR-041](/decisions/adr-041-milestone-skill.md) として記録した
* **Creation**: 要件の充足を示す `coverage` の方針を [ADR-040](/decisions/adr-040-coverage.md) として記録した
* **Creation**: 変更要求の判断を記録するskillの方針を [ADR-039](/decisions/adr-039-change-decision-skill.md) として記録した
* **Creation**: CLIの実行ファイルを作ってReleaseに添付する方針を [ADR-038](/decisions/adr-038-release-binaries.md) として記録した
* **Creation**: skillの配布方法と、skillに共通の書き方を [ADR-037](/decisions/adr-037-plugin.md) として記録した
* **Creation**: 名前をAccordantからAdaptraceに変える決定を [ADR-036](/decisions/adr-036-rename-adaptrace.md) として記録した
* **Creation**: GitHub ActionsのSHAでの固定と、Dependabotのコミットの扱いを [ADR-035](/decisions/adr-035-pin-actions.md) として記録した
* **Creation**: ヘルスチェックの結果を整理するskillの方針を [ADR-034](/decisions/adr-034-health-skill.md) として記録した
* **Creation**: 依存関係のヘルスチェックの方針を [ADR-033](/decisions/adr-033-health.md) として記録した
* **Creation**: 判断の置き換えを支援するskillの方針を [ADR-032](/decisions/adr-032-supersede-skill.md) として記録した
* **Creation**: 議事録の取り込みを支援するskillの方針を [ADR-031](/decisions/adr-031-minutes-skill.md) として記録した
* **Creation**: 定例の会議の準備を支援するskillの方針を [ADR-030](/decisions/adr-030-weekly-skill.md) として記録した
* **Creation**: 最終更新にgitの日時を使わない方針を [ADR-029](/decisions/adr-029-no-git-dates.md) として記録した（[ADR-010](/decisions/adr-010-last-updated.md) の一部を置き換える）

## 2026-11-25

* **Creation**: 見直しの実施を支援するskillの方針を [ADR-028](/decisions/adr-028-review-skill.md) として記録した
* **Creation**: 変更要求の受付を支援するskillの方針を [ADR-027](/decisions/adr-027-change-request-skill.md) として記録した
* **Creation**: 既存のファイルの取り込みと依存関係の作成を支援するskillの方針を [ADR-026](/decisions/adr-026-adopt-skill.md) として記録した
* **Creation**: 変更要求を協議する会議の準備の方針を [ADR-025](/decisions/adr-025-meeting.md) として記録した
* **Creation**: 重なる変更要求のLLMによる判定の方針を [ADR-024](/decisions/adr-024-conflicts-llm.md) として記録した
* **Creation**: 変更要求の起点を指すキー `changes` と `conflicts` の方針を [ADR-023](/decisions/adr-023-changes-key.md) として記録した（[ADR-016](/decisions/adr-016-estimate.md) の一部を置き換える）
* **Creation**: Markdown以外のファイルで更新を検出する方針を [ADR-022](/decisions/adr-022-resource-freshness.md) として記録した
* **Creation**: 見直しの記録でgitの日時を書き込まない方針を [ADR-021](/decisions/adr-021-verified-review-followup.md) として記録した（[ADR-020](/decisions/adr-020-verified-review.md) の一部を置き換える）
* **Creation**: 見直しを `verified` に記録する方針を [ADR-020](/decisions/adr-020-verified-review.md) として記録した（[ADR-010](/decisions/adr-010-last-updated.md) の一部を置き換える）
* **Creation**: 文書の一覧（`list`）の方針を [ADR-019](/decisions/adr-019-list.md) として記録した
* **Creation**: `progress`（変更要求ごとに見直しの状況を示す）の方針を [ADR-018](/decisions/adr-018-progress.md) として記録した

## 2026-11-06

* **Creation**: PR の前に Gemini のレビューも流す方針を [ADR-017](/decisions/adr-017-gemini-review.md) として記録した（[ADR-007](/decisions/adr-007-review-before-pr.md) を置き換える）
* **Update**: [ADR-007](/decisions/adr-007-review-before-pr.md) に `status: deprecated` を付けた

## 2026-10-29

* **Creation**: 変更要求の見積もりの方針を [ADR-016](/decisions/adr-016-estimate.md) として記録した
* **Creation**: 議事録からの抽出の方針を [ADR-015](/decisions/adr-015-extract.md) として記録した
* **Creation**: `accordant init` の方針を [ADR-014](/decisions/adr-014-init.md) として記録した
* **Creation**: LLM による影響の判定の方針を [ADR-013](/decisions/adr-013-llm-assess.md) として記録した
* **Creation**: MCP サーバーの方針を [ADR-012](/decisions/adr-012-mcp-server.md) として記録した
* **Creation**: Backlog.md との変換を [ADR-011](/decisions/adr-011-backlog-sync.md) として記録した
* **Creation**: 最終更新の決め方を [ADR-010](/decisions/adr-010-last-updated.md) として記録した
* **Creation**: デッドロックの扱いを [ADR-009](/decisions/adr-009-deadlock-warning.md) として記録した
* **Creation**: OKF 0.2 との整合を [ADR-008](/decisions/adr-008-okf-alignment.md) として記録した
* **Update**: ADR のフロントマターを OKF 0.2 の書き方（`state`、`generated`）に移した
* **Initialization**: リポジトリの整備方針を決め、ADR-001〜007 を記録した
