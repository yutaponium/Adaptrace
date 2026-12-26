# STATUS

最新の状況と、次にやること。`AGENTS.md` と食い違う場合はこのファイルを優先する。

最終更新：2026-12-26

## 今の状況

- v1.0の機能（残りのskill、名前の変更）を実装した。v1.0.0から安定版とし、データの形式とコマンドはSemantic Versioningに従って変える
- データモデル（型の一覧と依存関係のキー）は、v1.0.0で確定した。仕様は `docs/spec/schema.md`（v1.0）。型は、OKFの方針に従い、プロジェクトごとに追加できる。依存関係のキーを変えるときは、メジャーバージョンを上げる
- CLIは `init`、`validate`、`graph`、`impact`、`assess`、`extract`、`estimate`、`progress`、`stale`、`health`、`list`、`today`、`info`、`log`、`config`、`body`、`index`、`conflicts`、`coverage`、`meeting`、`new`、`supersede`、`stamp`、`set`、`link`、`review`、`migrate`、`sync`、`board`、`mcp`。スキーマは `docs/spec/schema.md`
- v0.9.0までは、Accordantという名前でリリースした（GitHub Releaseのみ。npmには公開していない）
- v1.0.0を、公開用の新しいリポジトリ（`yutaponium/Adaptrace`）でリリースし、publicにした。履歴は移していない。`main` にブランチ保護（PRとCIの成功が必須、承認の数は0）を設定し、Private vulnerability reportingを有効にした。旧リポジトリ（`yutaponium/Accordant`）は、privateのままアーカイブした。プラグインのインストール（7つのskill）と、`bun add -g github:yutaponium/Adaptrace#v1.0.0` でのインストールを確認した（2026-11-26）
- 名称はAdaptraceにした（Accordantから変更、ADR-036）。ロゴを `docs/images/logo/` に置き、名称とロゴの使い方の方針を `TRADEMARKS.md` に書いた。名称とロゴはMIT Licenseの対象外（2026-11-26）
- skillを、Claude Codeのプラグインとして配布する。リポジトリのルートがプラグインとマーケットプレイスを兼ねる（`.claude-plugin/`）。skillに、共通の書き方の節を置いた（2026-11-26、ADR-037）
- 行動規範（`CODE_OF_CONDUCT.md`）の連絡先を、プロジェクト用のメールアドレス `adaptrace.project@gmail.com` にした（2026-11-26）
- GitHub Actionsのアクションを、コミットのSHAで固定した。DependabotがアクションとBun（`bun.lock`）の依存パッケージの更新を、毎週PRで提案する（2026-11-26、ADR-035）。Dependabotのコミットは、DCOの `Signed-off-by` の対象外にした
- skillの試験は一律には必須にせず、変更の内容から必要度を判断し、根拠と推奨案を示してメンテナーの確認を取る（2026-11-26、ADR-042）
- PRの前のレビューは、`/code-review` とGeminiのレビュー（skill「gemini-review」）を同時に開始する（2026-11-06、ADR-017）。重い指摘があるうちは `/code-review` だけを繰り返し、なくなってから最後にGeminiを実行する（2026-11-26、ADR-044）。修正の後は、修正したコミットだけを `/code-review medium` で見て、重い指摘がなくなってから全体を `high` で1回見る（2026-12-14、ADR-108）。重い指摘のあるレビューが7回続いたら、修正を続ける前に設計を見直す（2026-12-14、ADR-109）。ADR-007は `status: deprecated` にした。送らないものは `.gemini-review.json` で決める
- メール・チャットの文案やメモは、リポジトリの `.draft/` に書く（2026-11-06、`CLAUDE.md`）。`.draft/` は `.gitignore` で除外した
- `AGENTS.md` に「文書の書き方と用語」を追加した（2026-11-23）
- 変更管理の支援を順に追加している。`impact` と `estimate` に `--order review`（上流から見直す順番）を追加した（2026-11-25）。変更要求ごとの見直しの状況を示す `progress` を追加した（2026-11-25、ADR-018）。文書の一覧を表にする `list` を追加した（2026-11-25、ADR-019）。提案書の優先度「高」の候補は、これで実装した。PMBOKの文書のテンプレートを `examples/pmbok/` に置いた（2026-11-25）。`init --template` は、使われ方を見てから検討する。見直して変更が要らなかったことを `verified` に記録するようにした（2026-11-25、ADR-020）。見直しの記録でgitの日時を `generated` に書き込まないことにした（2026-11-25、ADR-021）。Markdown以外のファイルを、OKFの `resource` と `sources` で指し、SHA-256の記録で変更を検出するようにした（2026-11-25、ADR-022）。変更要求の起点を指すキー `changes` と、影響範囲が重なる未決の変更要求を示す `conflicts` を追加した（2026-11-25、ADR-023。候補7の段階A）。重なる組が両立できるかをLLMで判定する `conflicts --llm` を追加した（2026-11-25、ADR-024。候補7の段階B）。協議の会議の準備を支援する `meeting` を追加した（2026-11-25、ADR-025。候補7の段階C）。提案書の候補で残っているのは、`init --template`。既存のリポジトリに導入する手順のガイド（`docs/guide/adoption.md`）と、取り込みと依存関係の作成を対話しながら支援するClaude Codeのskill `adaptrace-adopt`（`skills/`）を追加した（2026-11-25、ADR-026）。skillの試験は `tests/skills/` に置き、LLMを使わない部分は `bun test` で、skillの実行は変更したときに `run.ts` で行う。変更要求の受付を支援するskill `adaptrace-change-request` を追加した（2026-11-25、ADR-027）。見直しの実施を支援するskill `adaptrace-review` を追加した（2026-11-25、ADR-028）。最終更新にgitの日時を使わないようにし、`validate` に日時の警告を、`migrate-dates` に移行の手段を加えた（2026-11-26、ADR-029）。定例の会議の準備を支援するskill `adaptrace-weekly` を追加した（2026-11-26、ADR-030）。議事録の取り込みを支援するskill `adaptrace-minutes` を追加した（2026-11-26、ADR-031）。判断の置き換えを支援するskill `adaptrace-supersede` を追加した（2026-11-26、ADR-032）。依存関係を整理する提案を示す `health` を、CLIとMCPに追加した（2026-11-26、ADR-033）。その結果を利用者と整理するskill `adaptrace-health` を追加した（2026-11-26、ADR-034）。`board` で、中止したタスク（`status: deprecated`）を待ちの相手にしないようにした（2026-11-26）。英語版のドキュメント（`README.en.md`、`CONTRIBUTING.en.md`、`docs/guide/*.en.md`、`docs/spec/schema.en.md`）を追加した。日本語版と英語版の冒頭で、互いにリンクする。skillの英語の参考訳を `docs/skills/` に置いた。実行されるのは日本語の `SKILL.md` である（2026-11-26、ADR-003）。本文のリンクとして、参照形式のリンクと、`<...>` で囲んだ空白入りのリンク先を読むようにした（2026-11-26）
- CLIを1つの実行ファイルにして、GitHubのReleaseに添付するようにした。`bun build --compile` で、Linux、macOS、Windows向けに作る。`v*` のタグをpushすると、GitHub Actionsが作り、Releaseがなければ下書きのReleaseを作る。依存パッケージのライセンスの一覧を同梱する（2026-11-26、ADR-038）。v1.0.0のReleaseにも、手動の実行で添付した（2026-11-26）
- 変更要求の判断（承認、却下、保留）を記録するskill `adaptrace-change-decision` を追加した。`state` と本文の「判断」の見出しに記録し、起点の更新は `adaptrace-review` に任せる（2026-11-26、ADR-039）
- 要件ごとに、満たす文書と進み具合を示す `coverage` を、CLIとMCPに追加した。`--milestone` で、マイルストーンが待っている文書をたどった範囲に絞る（2026-11-26、ADR-040）。期日がマイルストーンより後の作業に付ける `late` を、TaskだけでなくMilestoneにも付けるようにした（2026-11-26）
- マイルストーンの判定を支援するskill `adaptrace-milestone` を追加した。材料を示し、扱いを利用者と決め、マイルストーンの計画だけを変える（2026-11-26、ADR-041）
- リスクの見直しを支援するskill `adaptrace-risk` を追加した。1件ずつ扱いを利用者と決め、`verified` と `stale_after` に記録する（2026-11-26、ADR-043）
- `sync --resolve <タスク>=<側>` で、Backlog.mdとの衝突をタスクごとにそろえられるようにした（2026-11-26）。Backlog.mdとの同期を支援するskill `adaptrace-sync` を追加した。衝突などの扱いを利用者と決めてから書き込む（2026-11-26、ADR-045）。Backlog.mdでアーカイブされたタスクを、`sync` が `archived` として知らせ、問題として扱わないようにした（2026-11-26、ADR-046）
- v1.1.0をリリースした。skill 4つ（`adaptrace-change-decision`、`adaptrace-milestone`、`adaptrace-risk`、`adaptrace-sync`）と、`coverage` を加えた（2026-11-26）
- v2.0.0をリリースした。`meeting --write` の互換性のない変更（ADR-056）があるので、メジャーバージョンを上げる。gitの検査はv3.0.0で削除する。npmには公開しない（2026-12-08、ADR-075）
- v2.0.0の次のリリースはv3.0.0にした。v3.0.0で削除すると決めた変更を、v2.xのリリースを挟まずに、順に `main` に入れた（2026-12-08、メンテナーの判断）。v2.0.0の後に入れた `review`、`set`、MCPの提案のツールも、v3.0.0でリリースした。仕様やこのファイルで「v2.xでは残す」「v2.xで動く」と書いた機能は、v3.0.0で削除すると決めたもの以外、v3.0.0でも残る
- v3.0.0をリリースした。記録のない変更を `content_sha256` だけで調べ、gitの検査を削除した。バンドルの移行（`migrate`）と、書き込む前の共通の検査を加えた。コマンドが読まないオプションを使い方の誤りにし、MCPの `propose_update` の機能を絞った。依存先を見直した時点の版を `dependency_versions` に記録し、日時でなく版で比べるようにした。状態による拒否を終了コード1にし、記録する人の省略をやめた。`review`、`set`、MCPの提案のツールも加えた。npmには公開しない（2026-12-13、ADR-075）
- v3.1.0をリリースした。既存の文書の本文と記録を1回で書く `--body-file`、書き込む直前の変更の確認、断った理由のJSON（`refused`）、`health --keep`、作業の初めの確認（`info`）、今日の日付（`today`）、`adaptrace.yml` の `timezone`、`log.md` への記録（`log`）、`link --dedupe` を加えた。skillの共通の決まりのうち、場面を限って使うものを `reference.md` に移した。空の `--body-file` と、エラーの出る `sync` を断るようにした。データの形式と既存のコマンドは変えていない。npmには公開しない（2026-12-15）
- v3.2.0をリリースした。`adaptrace.yml` の `timezone` を書く `config`、`info --timezone`、本文を書き出す `body`、目次の行を書く `index`、`new --files`、`sync` の `statuses` を加えた。本文のリンクを、CommonMarkのパーサー `mdast-util-from-markdown` で読むようにした。skillの共通の部分を `scripts/skills-shared/` から生成し、手順0の共通の手順を「準備」にまとめた。データの形式と既存のコマンドのオプションは変えていない。npmには公開しない（2026-12-16）
- v3.3.0をリリースした。VS Codeの拡張機能の試作（検査の結果の表示、文書のバッジ、変更を記録するQuick Fix、記録のないファイルの件数）、`validate` の `summary`、`advice`、`records`、`review` と `stamp` の `--expect-sha256`、記録のないファイルの一覧 `unrecorded` とMCPの `unrecorded_files`、`adaptrace.yml` の `unrecorded_exclude` を加えた。データの形式（`format: 2`）と既存のコマンドのオプションは変えていない。npmには公開しない（2026-12-21）
- v3.1.0の後に、skillが文章で補っている処理をCLIに移している。まず、`adaptrace.yml` の `timezone` を書くコマンド `config` と、`info --timezone` を加えた（2026-12-15、ADR-118、メンテナーの判断）
- 既存の文書の本文を `.body` に書き出すコマンド `body` を加えた。skillが本文の全体を書き写さずに済む（2026-12-15、ADR-119、メンテナーの判断）
- `index.md` の目次の行を書くコマンド `index` を加えた（2026-12-15、ADR-120、メンテナーの判断）
- 本文のリンクを、CommonMarkのパーサー `mdast-util-from-markdown` で読むようにした。実行時の依存に加えた（2026-12-16、ADR-121、メンテナーの判断）
- skillの計算のうち、`resource_sha256` の記録（`new --files`）と、Backlog.mdのステータスの対応（`sync` の `statuses`）をCLIに移した。`--at` をgitから求める処理は移さない（2026-12-16、ADR-122、メンテナーの判断）
- skillで、コマンドに渡す自由な文（`--title`、`--set` の値、`--reason`、`--message`）を一重引用符で囲む決まりを、共通の節にまとめた。ファイルで値を渡すオプションは加えない（2026-12-16、ADR-123、メンテナーの判断）
- skillの共通の部分（共通の節と `reference.md`）を、`scripts/skills-shared/` の元のファイルから `bun scripts/skills-shared.ts` で生成するようにした。各skillには、これまでどおり写しを置く（2026-12-16、ADR-124、メンテナーの判断）
- v3.0.0の後に、skillの試験で出た指摘を順に修正している（#127）。記述の補足（#128、#129）、承認の単位（#130）の後、各skillの冒頭に「よく通る流れ」の要約を置く。共通の節は変えない（2026-12-13、ADR-104、メンテナーの判断）
- skillの試験の指摘から、設計の問題を検討している。既存のファイルを書き換えるコマンドが、書き込む直前に、読んだときから変わったファイルがないかを確認するようにした（2026-12-14、ADR-105、メンテナーの判断）。`health` の提案を残すと決めたことを、`health --keep` で文書のフロントマターに記録できるようにした（2026-12-14、ADR-106、メンテナーの判断）。断るとき、`--format json` なら理由のコードと対処の種類をJSONで出すようにした（2026-12-14、ADR-107、メンテナーの判断）。skillの共通の節も、対処の種類ごとの扱いに書き換えた。新しい文書をすべて `new` で作れるように、`new` に `--at`、`--created-at`、`--created-by` を加え、作る文書の隣の `.body` ファイルに書いた本文を取り込めるようにした（2026-12-14、ADR-110、メンテナーの判断）。skillが新しい文書を作る手順を、すべて `new` と `.body` ファイルに書き換え、共通の節とhookの案内から、手で作る文書の決まりを削除した（2026-12-15）。既存の文書の本文も、`review` と `stamp` の `--body-file` で渡し、本文と記録を1回で書けるようにした（2026-12-15、ADR-111、メンテナーの判断）。skillが既存の文書の本文を変える手順も、`.body` と `--body-file` に書き換えた（2026-12-15）。`adaptrace.yml` の `timezone` で、CLIが今の日時を書くときのタイムゾーンを決められるようにした（2026-12-15、ADR-112、メンテナーの判断）。同じキーに2回書いた依存先を `link --dedupe` で1つにできるようにした（2026-12-15、ADR-113、メンテナーの判断）。skillが重複を手で外し、`modified` を手で書く手順をなくすためである。今日の日付を `adaptrace today` で出せるようにした（2026-12-15、ADR-114、メンテナーの判断）。skillが `date` コマンドでタイムゾーンを扱う手順をなくすためである。作業の初めの確認を `adaptrace info` の1回の実行にまとめ、skillの手順0と共通の節を書き換えた（2026-12-15、ADR-115、メンテナーの判断）。`log.md` への1行の追加を `adaptrace log` で行えるようにし、skillもそれを使う形にした（2026-12-15、ADR-116、メンテナーの判断）。skillの共通の節のうち、場面を限って使う決まりを、各skillの `reference.md` に移した（2026-12-15、ADR-117、メンテナーの判断。ADR-104の判断の一部を置き換えた）。skillは、原則として `--at` を付けないようにした（2026-12-15、ADR-112）。skill `adaptrace-health`は、重複した依存先を `link --dedupe` で外すようにした（2026-12-15、ADR-113）。skillの試験は、設計変更をまとめた後に行う
- 記録の新規作成の支援を始めた。`validate` が、依存関係のキーと型の書き間違いを、既知の名前を示して警告するようにした（`key-spelling`、`type-spelling` の拡張。2026-11-28、ADR-047）。会議以外のやり取りを記録する型 `Communication` と、キー `occurred_at`、`channel`、`participants` を追加した（2026-11-28、ADR-048）。型ごとの推奨キーを決め、`propose_document` が新しい文書にないキーを知らせるようにした。`validate` は調べない（2026-11-28、ADR-049）。新しい文書を作るCLIの `new` を追加した。`propose_document` と同じ処理で作り、エラーがあれば書き込まない（2026-11-28、ADR-050）。やり取りを記録するskill `adaptrace-record` を追加した（2026-11-29、ADR-051）。`adaptrace-minutes` が、議事録の `Meeting` に日時と出席者を書くようにした。会議の前に作る下書きには書かない（2026-11-29、ADR-052）
- 判断の置き換えを簡単にしている。CLIの `supersede` が、古い判断を指していた文書を新しい判断に機械的に付け替え、古い判断を `deprecated` にする。要らなくなった作業は、見直しの中で中止する（2026-11-30、ADR-053）。skill `adaptrace-supersede` と `adaptrace-minutes` がこれを使い、作業の中止を `status: deprecated` にそろえた（2026-11-30、ADR-054）
- エージェントが `adaptrace new` や `propose_document` を使わずに文書を直接書く場合に備えた。ガイド `docs/guide/agents.md` に、`AGENTS.md` の文例、ハーネスごとのhookの設定例、pre-commitとCIの例を置いた。`validate --strict` で、推奨キーの不足も警告し、警告があれば失敗にする（2026-11-30、ADR-057）。判断と要件の根拠に、RFPや提案書を指す `sources` も認め、根拠がないことは `derived_from: null` で示すようにした（2026-11-30、ADR-058）。`validate --strict` は、`occurred_at` の不足では失敗しない（2026-11-30、ADR-059）。根拠のなかった古いADR 13件に、`sources` か `derived_from` を書いた（2026-11-30、ADR-061）。Claude Codeのプラグインに、MCPサーバーと、`.adaptrace/` に書いた後に検証するhookを含めた。`adaptrace mcp` は、バンドルがなくても起動する（2026-11-30、ADR-060）
- 仕様の体系を監査した（2026-11-30）。不具合5件を修正した。`extract --write` と `meeting --write` は、エラーのある案や下書きを書き込まない。MCPの `sync_plan` はBacklog.mdがなければエラーを返す。`stale` が `validate` の警告する形の `stale_after` も期限として使うことを、仕様に書いた。日付だけの `occurred_at` は `--strict` で失敗にしない（ADR-062）。`sources` の形を `invalid-sources` で警告する。意味が決まっていなかった4点を決めた。値がないことは明示の `null` で示す。中止・却下・置き換えは `status: deprecated`、完了は `state` で示す。`status: draft` は未承認として、`coverage` と `progress` で数えない。`generated` は内容を変えたときだけ進め、作成と最後の変更の記録に `created` と `modified` を加える（ADR-063）。内容のハッシュを記録し、更新漏れの検出をgitに頼らないようにする方針も決めた（ADR-064）。ADR-063のうち、推奨キーの `null`、`coverage`・`progress` での `status: draft` の扱い、完了の値の既定と `stale` での完了の表示を実装した。ADR-063の残りとADR-064は未実装である。Adaptraceが自動で書き換えた文書には、見直しの依頼を `review_requested` で記録し、`stale` で示す方針を決めた（ADR-065）。`supersede` で付け替えた文書が `stale-generated` で警告される問題と、`blocks` で付け替えた文書が `stale` に出ない問題を解消する
- VS Codeの拡張機能の試作を `editors/vscode/` に置いた。保存の後に `validate --strict` と `stale` を実行し、Problemsパネルとステータスバーに出す。記録や見直しが必要な文書には、エクスプローラーとタブで色とバッジを付ける。文書は書き換えない。公開はまだしない（2026-12-17、ADR-125、メンテナーの判断）。Problemsパネルには指摘の要約（`validate --format json` の `summary`）を表示し、対処の方法（`advice`）はエディターのホバーで表示する（2026-12-19）。記録の後に変更した文書（`E`）を、Quick Fixから `review` か `stamp` で記録できるようにした。手で追加した文書（`N`）は `stamp` で記録する。人がCLIのプレビューを承認してから書き込む。記録する人は設定 `adaptrace.actor` だけで指定する（2026-12-19、ADR-130、メンテナーの判断）
- 仕様駆動開発のツールにSpec Kit（v1.5.1）を使い、VS Codeの拡張機能の記録のQuick Fixで試行する。Spec Kitのファイル（`.specify/`、`.claude/skills/speckit-*/`、`specs/`）はコミットする。skillは利用者が `/speckit-*` で呼んだときだけ動く。判断の理由はこれまでどおりADRに書く。仕様をどこまで残すかは、試行の後に決める（2026-12-19、ADR-129、メンテナーの判断）。試行の後、次の新機能でも使うことにした。仕様と計画で既存の規則（コマンドが断る条件、ADR）を書き出すよう、constitutionに原則VIを加え、`.specify/templates/overrides/` のテンプレートで欄を加えた。`specs/` を残すかは、次の機能の後に決める（2026-12-19、ADR-131、メンテナーの判断）
- どの文書からも指されていないファイルを一覧にするコマンド `unrecorded` とMCPのツール `unrecorded_files` を加える。判定は `stale` と同じ規則で行い、`.gitignore` はgitを使わずに読み、除外は `adaptrace.yml` の `unrecorded_exclude` に書く（2026-12-20、ADR-133、仕様は `specs/002-unrecorded-files/`）。PRを2つに分ける。1つ目はCLIとMCPと除外の設定（US1、US3）、2つ目はVS Codeの拡張機能の表示（US2）
- `src/` を基盤（`core/`）、検査（`checks/`）、機能（`records/`、`analysis/`、`backlog/`、`llm/`）、出力、入口（`cli/`、`mcp/`）の層に分け、同じ層か下の層だけを読み込む。循環依存を作らない。`scripts/check-deps.ts` でCIで検査する。PRを3つに分けて移す（2026-12-19、ADR-132、メンテナーの判断）。済：循環依存の解消（#187）、層のディレクトリへの移動と層の向きの検査（#188）、constitutionの原則VII（2026-12-19）
- v4.0の設計を決めた（2026-12-23、ADR-134〜ADR-139、メンテナーの判断）。文書を下書き、更新中、固定、廃止の4つの段階に分け、段階ごとにできる操作を決める。合意した内容は、`snapshot` と `finalize` で版の文書として残す。確定した文書の一部の改定は `amends` で表す。`state` は `decision_state` と `work_state` に分ける。Backlog.mdとの `sync` は、コネクタに移す。まだ実装していない
- v4.0は `v4.0` ブランチで開発し、途中の版はリリースしない。決まりのモデルを `tests/model/` に置き、`bun test` で検査する。機能ごとにSpec Kitの仕様を作る。constitutionに原則VIIIとIXを加えた（2026-12-23、ADR-140、メンテナーの判断）
- v4.0の機能1（共通の部品）の仕様、計画、タスクを `specs/003-lifecycle-core/` に作った。判定の関数と安全な書き込みまでを作り、照会のコマンドの切り替えは、機能2で `format: 3` への移行と同時に行う。依存先の見え方は、要素を分けて記録する。依存関係を外すことは、人の判断とみなす（2026-12-23、メンテナーの判断）。済：安全な書き込み（#201）、段階、行き先、見え方の判定（`src/core/lifecycle.ts`、`src/core/look.ts`）。版のない依存先も、効力、改定、行き先は比べる（2026-12-23、ADR-142、メンテナーの判断）。複数の文書を1つで置き換えられるようにし、人が中止した文書には置き換えの写しを書かない（2026-12-23、ADR-143、メンテナーの判断）。写しが読めない文書を指すときは、その文書を判定できないとする（2026-12-23、ADR-144、メンテナーの判断）。`finalize` しない文書と下書きに写しのキーがあれば、判定せずに修正を求める（2026-12-23、ADR-145、メンテナーの判断）。機能2では、`validate` に、`finalized` と写しの形の誤り、写しと正本の違い、`finalized` のない文書を置き換えか改定の対象にしている記録の検査を必ず加える（ADR-145）。済：できる操作の判定（`src/checks/actions.ts`）。循環で断るときは、最も短い経路と、`link --remove` で外せる依存関係の候補を示す。`snapshot` と `finalize` は、`resource_sha256` も書く（2026-12-23、ADR-146、メンテナーの判断）。`set` では文書の型を変えられない（2026-12-23、ADR-147、メンテナーの判断）。今の `set` コマンドは、機能2で変える。機能1の実装は完了し、次は機能2
- v4.0の機能2（`format: 3` への移行）の仕様、計画、タスクを `specs/004-format3-migration/` に作った（2026-12-23、メンテナーの判断）。PRは7つに分ける。仕様（#204）と準備（#205）は済み。段階を理由に断るコードは、対処の種類ごとに4つに分ける（2026-12-23、ADR-148、メンテナーの判断）。移行の細則は、置き換えの組み合わせごとの扱いと案内を含めて決めた（2026-12-23、ADR-149、メンテナーの判断）。移行の部品（`src/records/migrate/`）を作った（#206）。照会と書き込みのコマンド、MCPのツールを共通の判定に切り替え、このリポジトリのバンドルを `format: 3` に移した（2026-12-24、#207）。`supersede` は、`finalize` を作るまで断る。変更要求の判断を記録する `decide` と、承認後に変わった変更要求の検査を作った（2026-12-24、#211）。判断した時点の `resource` とSHA-256も記録し、承認後の変更を警告する（2026-12-24、ADR-150、メンテナーの判断）。既存の12のskillを `format: 3` に合わせた（2026-12-25、#213）。移行を対話しながら進めるskill `adaptrace-migrate` を加え、ガイドとREADMEを `format: 3` に合わせた（2026-12-25）。機能2の実装は完了した
- v4.0の機能3（確定と取り消し）の仕様、計画、タスクを `specs/005-finalize-revoke/` に作った（2026-12-25、#215、メンテナーの判断）。PRは5つに分ける。確定の検査と、決定の競合の扱いは、ADR-151で決めた（2026-12-25、メンテナーの判断）。確定する `finalize` と `new --finalize` を作った（2026-12-25）。`resource` は、バンドルの文書でないファイルかURLを指すと決めた（2026-12-26、ADR-151の1、メンテナーの判断）。`finalize`、`set`、`new` は断り、`validate` は警告する（2026-12-26）。確定を取り消す `revoke` と、決定の競合の表示を作った（2026-12-26）。MCPに `propose_finalize` と `propose_revoke` を加え、`propose_supersede` を廃止した（2026-12-26、#219）。skillとガイドを確定と取り消しに合わせ、状態遷移の英語版（`docs/spec/lifecycle.en.md`）を作り、ADR-151を確定した（2026-12-26）。機能3は、これで終わる。v4.0のリリースまでに、`review --unchanged-by` と `set --add-source`（ADR-134の4）を、別の小さい仕様で作る。候補として、`finalize` のプレビューで、一緒に廃止になる改定の文書の依存関係と依存元の付け替えを、`revoke` のプレビューで、前の確定に合わせて中止した文書を示す機能がある。`finalize` のプレビューで、影響を受ける文書を分類し、選べる扱いを示す機能も候補である。確定した文書を中止する `set` のプレビューで、一緒に廃止になる改定の文書を示す機能も候補である（2026-12-26、skillで探す手順はやめた）。次は、機能4（版と `snapshot`）である
- `format` がこのバージョンより新しいバンドルを、読み取りだけのコマンドとMCPのツールも `newer-format` で断るようにした。v4.0の形式を古い版で読むと、問題がないように見えるためである。v4.0より前に、v3.xでリリースする（2026-12-23、ADR-141）

## 次にやること

- [x] skillの候補（2026-11-26に4つ追加。ADR-026の使い分けに従い、既存の機能を組み合わせて対話しながら進める作業）。作ったら、`tests/skills/` に試験も置く
  - 済：既存のファイルの取り込み（`adaptrace-adopt`、ADR-026）、変更要求の受付（`adaptrace-change-request`、ADR-027）、見直しの実施（`adaptrace-review`、ADR-028）、定例の会議の準備（`adaptrace-weekly`、ADR-030）、議事録の取り込み（`adaptrace-minutes`、ADR-031）、判断の置き換え（`adaptrace-supersede`、ADR-032）、バンドルのヘルスチェック（`health` とskill `adaptrace-health`、ADR-033、ADR-034）、変更要求の判断の記録（`adaptrace-change-decision`、ADR-039）、マイルストーンの判定（`coverage` とskill `adaptrace-milestone`、ADR-040、ADR-041）、リスクの見直し（`adaptrace-risk`、ADR-043）、Backlog.mdとの同期（`sync --resolve <タスク>=<側>` とskill `adaptrace-sync`、ADR-045）、やり取りの記録（`adaptrace-record`、ADR-051）
  - `state` を書き換えるskillは、`state` の値の一覧が未確定なので、バンドルで使っている値にそろえる（`adaptrace-change-request` と同じ方針）

- [x] skill `adaptrace-health` の中止の記録を、ADR-054にそろえた。`status: deprecated` で記録し、`state` の値を勧めない（2026-11-30、ADR-055）
- [x] `adaptrace-minutes` の試験で出たSkill issuesの検討（2026-11-29）
  - 済：判断を置き換えた後の付け替えは、CLIの `supersede` で行う（ADR-053）。skill `adaptrace-supersede` と `adaptrace-minutes` が `supersede` を使う。作業の中止は `status: deprecated` にそろえ、`state` と中止したタスク自身の依存関係は変えない。確定した議事録から作った文書には `status: draft` を付けない。置き換えの後に `health` は実行しない（ADR-054）
- [x] 会議の前に作る下書きと、議事録の取り込みの対応（2026-11-29）。`meeting --write` の下書きを `meetings/<予定日>-<会議体の名前>.md` にした。`adaptrace-minutes` がこのパスで同じ会議の下書きを探し、`adaptrace-weekly` は予定日が変わったら新しく作って置き換える（2026-11-30、ADR-056）。以下は、もとの課題。`adaptrace-minutes` は `adaptrace-weekly` の下書き（`meetings/<会議の日>-weekly.md`）だけを探す。`meeting --write` の下書きは、ファイル名の日付が作った日で、社内向けと顧客向けの2つがありうる。同じ日の `-2` の下書きも探さない。MCPの `propose_document` は、会議の前に作る `Meeting` の下書きにも、推奨キー `occurred_at` と `participants` の不足を知らせる

- [x] 記録の新規作成の支援（2026-11-28に方針を決めた順で進める）
  - 済：書き間違いの警告（ADR-047）、型 `Communication`（ADR-048）、型ごとの推奨キー（ADR-049）、CLIの `new`（ADR-050）、skill `adaptrace-record`（ADR-051）、`Meeting` の日時と出席者（ADR-052）

- [x] ADR-063の実装と仕様への反映。済：推奨キーの `null`、`coverage` と `progress` での `status: draft`。skill `adaptrace-review` と `adaptrace-weekly` を、`progress` が `status: draft` の文書を見直し済みにしないことに追従させた（2026-12-01）。完了と中止のうち、`coverage` の完了の既定（`done`、`closed`、`implemented`）と、`stale` で完了を分ける表示を実装した（2026-12-01）。skillも追従させた（2026-12-01）。`adaptrace-change-decision` は却下に `status: deprecated` を付ける。`adaptrace-risk`、`adaptrace-weekly`、`adaptrace-milestone` は `stale` の `done` を読み、完了の値を既定（`done`、`closed`、`implemented`）から増減して決める。`adaptrace-change-request` は、`deprecated` の変更要求も見て採番する。日時の記録のうち、`generated` を内容の変更だけで進める規則、`created` と `modified` の追加、`migrate-dates` の拡張、`assess` の `minor` を実装した（2026-12-03）。このリポジトリのバンドルも `migrate-dates` で移行した。ADRに日時のキーを追加してよいこと、`propose_update` で `review: true` と一緒に `body` を渡せることは、ADR-068に記録した。`stale-generated` の対象を `title`、依存関係のキー、`sources` に広げた。依存関係のキーでは、`supersede` の付け替えと同じ形の変更だけを数えない（ADR-066、ADR-069）。`supersede` は、新しい文書に `stale-generated` の警告があれば書き込まない（2026-12-03、ADR-069）。このリポジトリのADR 8件に、根拠を確認した記録として `verified` を追加した。skillも追従させた（2026-12-04、ADR-071）。skillは `created` と `modified` を書き、`stamp --backfill` を案内し、`supersede` が止まったときの対応を `adaptrace-supersede`、`adaptrace-minutes`、`adaptrace-weekly` に書いた。`give a later --at` のときは、メッセージにある日時の1秒後を `--at` に使う。依存関係の変更と、見直しの依頼を済ませる操作は、CLIの `link` と `settle` で行う（ADR-072）。仕様の対応表も、`docs/spec/schema.md` の「概念とコマンドの対応表」に置き、各行を `tests/concepts.test.ts` で確認する（2026-12-04）。
- [x] `board` と `estimate` の「終わった」の判定を、完了の値の既定にそろえた（2026-12-04、ADR-073）。Taskでは、`stale` と `coverage` も、Backlog.mdの `config.yml` にある `statuses` の最後の値を完了に加え、それより前の値を既定から除く。`status: draft` は、4つのコマンドで完了にしない。ADR-074で、途中の値は `--done` を渡したときも除き、最後の値は名前のままの値も加えるよう改めた
- [x] ADR-073・ADR-074のskillの追従（2026-12-05）。`adaptrace-weekly` は、決めた完了の値を `board` にも渡す。`adaptrace-weekly` と `adaptrace-milestone` は、Taskの完了の値を `coverage` の `doneTasks` で確認する。`adaptrace-risk` は変えない。Backlog.mdのステータスはRiskに使われないためである
- [ ] Backlog.mdの `statuses` と、Taskの使い方の食い違いをCLIで検出する（ADRで相談する）。skillの文章で判定しようとしたが、18回レビューしても指摘がなくならなかった。そのため、ADR-026に従いCLIで行う。今のskillは、気づいたら報告に書くだけである。検出したいのは次のものである
  - 途中のステータスを、終わった意味で使っている
  - 最後のステータスを、終わっていない意味や別の書き方で使っている
  - Backlog.mdのディレクトリや `config.yml` の誤り
  - `statuses` と綴りが少し違う `state`（`In-Progress` など）
- [x] `board` と `estimate` は、`config.yml` が読めないとき、警告して既定の値で続けるようにした。`stale` と `coverage` にそろえた。MCPの `board` と `estimate_context` も同じにした（2026-12-05）。これまでは、YAMLが壊れているとスタックトレースを出して止まり、権限がないなどで読めないときは警告しなかった
- [x] skill `adaptrace-weekly` で、`config.yml could not be read` の警告を、どのコマンドが出しても同じに扱うようにした（2026-12-05）。`board` と `estimate` も同じ警告を出すようになったためである。`adaptrace-milestone` は `stale` と `coverage` だけを実行するので、変えていない
- [x] `adaptrace-minutes` と `adaptrace-adopt` で、Backlog.mdで運用するバンドルでは、終わったTaskの `state` に、`statuses` の最後の値を `sync` と同じ規則で変換した値を使うようにした（2026-12-05、ADR-074）。これまでは、終わったことを表す値がなければ `done` を勧めていた
- [x] `adaptrace-change-request` で、`estimate` に完了の値と `--backlog` を渡すようにした（2026-12-05）。完了の値の決め方は、`adaptrace-milestone` にそろえた。これまでは `--done` を渡さず、`completed` などで終わったTaskが「作り直しになるタスク」に出なかった
- [x] skillの試験（2026-12-07）で出たSkill issuesのうち、Backlog.mdの完了の値に関わる3件を修正した。レビューで見つかった関連の問題も修正した。`adaptrace-adopt` に、まだ始めていないTaskの値の決め方を書いた。`adaptrace-minutes` とあわせて、`default_status` が `statuses` にないときは、`statuses` の値を使うようにした。`sync` が書き出せないためである。`adaptrace-change-request` に、`state` を持たないMilestoneと、`status: draft` のMilestoneの扱いを書いた。作り直しの判定がエージェントの判断と違うときの書き方も書いた
- [ ] `adaptrace-record` と `adaptrace-risk` は、Backlog.mdで運用するバンドルでも、始めていないTaskの値に `to_do` を勧めることがある。`statuses` になければ `sync` で書き出せない。`adaptrace-minutes` と `adaptrace-adopt` の規則にそろえる。2026-12-07のレビューで見つかった
- [ ] skillの試験（2026-12-07）で出た、ほかのSkill issuesに対応する。複数回出たものは次のとおり
  - 2026-12-08の試験（`adaptrace-review`、`adaptrace-risk`、`adaptrace-supersede`、`adaptrace-minutes`、各3回）でも、次が複数回出た。新しい判断の `created.by` の決め方（`adaptrace-supersede`、3回）、廃止した文書に依存する文書を外す手順がない（`adaptrace-supersede`、3回）、`log.md` の同じ作業の行の順序（4つのskill）、`--at` を付けない実行でタイムゾーンが混ざる（複数）
  - Backlog.mdの箇条が長く、条件が入れ子で読みにくい（`adaptrace-minutes`、`adaptrace-adopt`、`adaptrace-change-request`）
  - Taskを作った後に `sync` でBacklog.mdに書き出す手順がない（`adaptrace-adopt`、`adaptrace-minutes`）。skillの範囲の決定なので、ADRで相談する
  - `adaptrace-minutes`：承認の時点では新しい判断がなく、`supersede` のプレビューを実行できない（`--by` がない件は、2026-12-08に対応した）
  - `adaptrace-adopt`：フロントマターを追加すると、`git mv` でも移動として扱われないことがある。`state` を書く型が、`schema.md` の推奨キーと食い違う
  - `adaptrace-change-request`：「おすすめで」が続いたときの終わり方がない。`meeting` のプレビューの例に `--by` がない。会議の予定日が過去でも確認しない
  - 3つのskillに共通：`log.md` の行の順番と単位、新しい `index.md` の見出しが決まっていない
  - `adaptrace-change-request`：Backlog.mdの箇条が当てはまらない条件の書き方が、`adaptrace-minutes` と `adaptrace-adopt` と違う。空白だけの値と、文字列でない値の扱いが書かれていない（レビューで見つかった）
- [x] ADR-065のskillの追従。CLIは実装した（2026-12-01）。`supersede` が付け替えた文書に `review_requested` を書き、`stale` と `validate` が読む。`supersede` の出力から `newer` を削除した。依頼の追加は、更新漏れの検出で記録として数えない（ADR-066）。ADR-063の日時の記録で依存関係のキーの変更を数えるときは、依頼を追加した変更では、依存関係のキーを変えていても数えない。skillは、ADR-067とあわせて追従させた（2026-12-02）
- [x] ADR-067のskillの追従。CLIは実装した（2026-12-02）。見直しの依頼は、項目があれば見直していないとし、見直した人が削除して済ませる。日時では済んだとみなさない。`supersede` の日時の調整と関連する誤り、`migrate-dates` の `pendingReview` を削除した。依頼を削除する手段は、新しい機能を加えず、MCPの `propose_update` で、`review: true` と一緒に、または内容の変更と一緒に、`review_requested` の `set` と `unset` を受け付けることにした（ADR-067で実装のときに決めるとした点）。skillも追従させた（2026-12-02）。`adaptrace-supersede` は、付け替えた文書に依頼が付くと伝え、「そのまま」にした文書では、この置き換えの依頼の項目を削除して `verified` を書く。`adaptrace-review` は、`stale` の `review-requested` を見直しのきっかけにし、判断した依頼の項目を削除する。`adaptrace-minutes`、`adaptrace-weekly`、`adaptrace-risk`、`adaptrace-milestone`、`adaptrace-change-request` も、依頼を報告し、理由の区分に加えた
- [x] ADR-064とADR-070の実装。ハッシュは、フロントマター側と本文側の2つにする。見直しの依頼にも記録し、ハッシュのある文書では付け替えの推測を使わない。記録を更新するコマンドは `stamp` とする（2026-12-03、ADR-070）。gitの検査の削除は、下の別の項目にした。skillの追従は、この実装の後に1回で行う。CLIとMCPは実装した（2026-12-03）。`generated` か `verified` を書く機能が `sha256` を書き、`stale-generated` は最新の記録にハッシュがあればハッシュで調べる。`stamp`（`--verified`、`--backfill`）を追加した。`migrate-dates` はハッシュを書かず、移行の後に `stamp --backfill` を案内する。このリポジトリのバンドルにも `stamp --backfill` でハッシュを追加した。skillの追従は、記録の書き方をskillの文章で決める方法ではレビューが収束しなかったので、先にCLIに `link` と `settle` を追加する（2026-12-04、ADR-072）。CLIとMCPは実装した（2026-12-04）。skillも追従させた（2026-12-04、ADR-071）。skillは、`generated` と `verified` を `stamp` で書き、依存関係を `link` で変え、見直しの依頼を `settle` で済ませる
- [x] コマンドが読まないオプションを、使い方の誤り（終了コード2）にする。v3.0.0の変更である。2026-12-08に、`main` で、すべてを使い方の誤りにした。リリースしたv2.0.0は、一部のオプションを黙って無視する
- [x] gitの検査と付け替えの推測を削除する（ADR-064、ADR-070）。v3.0.0で行う（ADR-075）。削除した後は、`sha256` のない文書を「調べていない」と示す
  - 済：CLIとMCP、仕様、ガイド、プラグインのhookから削除した（2026-12-08）。`missing-content-hash` は `--strict` でなくても示し、`--strict` で失敗にする。`stamp --backfill` と `migrate-dates` は、gitを使うまま残す。`link`、`settle`、`supersede` は、ハッシュのない文書に記録を書くことを断る（メンテナー承認）
  - 済：skillの共通の節と `adaptrace-health`、`adaptrace-adopt` を修正した。`adaptrace-adopt` は、取り込んだ直後に `stamp --backfill <文書>...` でハッシュを追加する（ADR-079、2026-12-08）
- [x] 記録する日時の決め方を統一する（ADR-080）。`supersede` も、v3.0.0の前に、`modified` より前の日時を書かないようにした（ADR-081、2026-12-09、メンテナーの判断）。`assess` の更新案と `sync` も、`stamp` と同じく、`modified` より後の日時を選び、未来の日時がある文書には書かない（2026-12-09、メンテナー承認）
- [x] ADR-076の実装（v2.xでの変更）。MCPに `propose_link`、`propose_settle`、`propose_stamp`、`propose_supersede` を追加し、ツールの説明文を要点だけに短くする。`propose_update` の依存関係のキー、`review_requested` の変更、`review: true` は、v2.xでは残し、v3.0.0で削除する
  - 済：4つの提案のツールを追加した（2026-12-08）
  - 済：ツールの説明文を短くした（2026-12-08）。`tools/list` のツールの一覧（`JSON.stringify`）は、23のツールで約26,400文字から約24,500文字になった。ツールを追加する前の19件は約21,800文字
  - 済：見直しの記録の手順を案内する `validate`、`stale`、`progress`、`propose_update`、`assess_context` の説明文を、`propose_review` を案内する文に変えた（2026-12-08）
  - 済：v3.0.0の変更として、`propose_update` から依存関係のキー、`review_requested` の変更、`review: true` を削除した（2026-12-08）。`resources: true` も、`set` の規則にそろえて削除した（メンテナー承認）
- [x] ADR-077の実装。見直しの記録を `adaptrace review` と `propose_review` にまとめる。記録の方法は、文書の状態からコマンドが決める
  - 済：CLIの `review` とMCPの `propose_review`、仕様、CHANGELOG（2026-12-08）
  - 済：ツールの説明文、`assess_context` の指示、CLIのメッセージ（`link`、`supersede`）で、`review` を案内するようにした（2026-12-08）。ハッシュのない依頼についてのメッセージは、`review` が断るので、今までどおり `settle` を案内する
  - 済：仕様（`docs/spec/schema.md` と英語版）で、見直しの記録の案内を `review` と `propose_review` に変えた（2026-12-08）。v2.xで動く `settle` と `stamp --verified` は、動作の説明を残した。`propose_update` の `review: true` の説明は、v3.0.0で機能とともに削除した
  - 済：skillの共通の書き方、手順、参考訳で、見直しの記録に `review` を案内するようにした（2026-12-08）。`--changed` の案内との食い違いもなくなった
  - 済：次の場合も `review` で記録できるようにした。`resource` と `sources` のファイルの見直し（これまでは `propose_update` の `review: true` だけだった）。存在しない依存先と見直しの依頼がある文書で、言い回しだけを修正した場合（これまでは手段がなかった）。ただし、記録にハッシュがない文書は除く
  - 済：記録にハッシュがない文書は、`review` では記録せず、先に `stamp --backfill` か `stamp` を求めるようにした。`stamp` は、依存先の文書が存在しない文書にも書くようにした（メンテナー承認）
  - 済：`supersede` は、付け替える文書の記録か依頼より前の `--at` を断るようにした。同じ日時は許す。同じ日時の項目は `review` がまとめて比べ、`adaptrace-minutes` が同じ `--at` で `supersede` を2回実行できるようにするためである（メンテナー承認。承認済みの「同じ日時も断る」から変えた）。`--at` がなければ、その1秒後の日時で書く。同じ新しい文書への依頼は、最も新しい項目のときだけ残し、間に記録があれば新しい依頼を追加する（メンテナー承認）。skill（`adaptrace-supersede`、`adaptrace-minutes`、`adaptrace-weekly`）で、`give a later --at` のときの手順を、新しいメッセージに合わせた
  - 済：skill `adaptrace-minutes`、`adaptrace-supersede`、`adaptrace-weekly` の手順で、`supersede` に `--by` を付けるようにした（2026-12-08）。試験のSkill issuesで、3回とも挙がっていた

- [x] ADR-078の実装。人が手で変更するのは本文だけにし、フロントマターはCLI、MCPのツール、skillで変更する
  - 済：CLIの `adaptrace set`、仕様、CHANGELOG（2026-12-08）
  - 済：`validate` の `stale-generated` の案内を、変わった部分で分けた（2026-12-08）
  - 済：プラグインのhook（`hooks/adaptrace-check.sh`）の案内を、`set` と `review` に合わせた（2026-12-08）
  - 済：`validate` の `stale-generated` は、`content_sha256` だけと比べる。手で以前の記録の時点に戻した内容も警告する（ADR-086、2026-12-10）
  - 済：MCPの `propose_update` を `set` と同じ処理にした（2026-12-08）。`set` と違い、`body` で本文も置き換えられる。本文の変更は内容の変更として扱い、断る条件も内容のキーと同じにした
  - 済：skillの共通の書き方と手順で、フロントマターを直接書いているところを `set` に置き換えた（2026-12-08）
  - 済：利用者向けのガイドとREADMEの手順を、`review` と `set` に合わせた（2026-12-08）
- [x] ADR-082の実装。書き込むコマンドは、入口で文書の形式を1回だけ検査し、来歴による分岐を持たない。規則は、バンドルの `adaptrace.yml` の `format` で選ぶ（2026-12-09、メンテナーの判断）
  - v3.0.0で一度に導入し、v3.0.0のリリースをこの実装の後にする（メンテナーの判断）。リリースのPR #90は、マージせずに残し、最後に更新した（2026-12-13）
  - 順に、移行のコマンドと設定のファイル、書き込むコマンドを実行する前の共通検査、skillの追従を、別々のPRにする。共通の検査で断る文書に、移行のコマンドを案内するため、移行のコマンドを先にする
  - `adaptrace.yml` があるディレクトリを、バンドルのルートとする（ADR-083、2026-12-09、メンテナーの判断）。ほかのコマンドが上の階層へ `adaptrace.yml` を探してバンドルを見つける機能は、別に決める
  - 規則に合わない文書の対処は、理由ごとに1か所で決め、すべての案内をそこから作る。修正するコマンドは `migrate` だけとする（ADR-084、2026-12-09、メンテナーの判断）。`migrate <文書> --reviewed` は、人の見直しを根拠に記録を作り直す。手での修正は、`validate` のエラーと、読めないか安全に書き換えられないフロントマターに限る（ADR-084の追記、2026-12-09、メンテナーの判断）
  - gitは、移行前のバンドルに対する初回の `migrate` だけで使う。移行した後は、どのコマンドもgitを見ない。gitの外では `--no-git` で移行する。`migrate <文書> --by` は人の確認だけを根拠にし、ADR-079の確認をやめた（ADR-085、2026-12-09、メンテナーの判断）
  - 済：`adaptrace migrate` と `adaptrace.yml` を追加した（2026-12-09）。`migrate-dates` と `stamp --backfill` は、共通の検査のPRで削除する。規則に合うかの判定は `src/checks/conformance.ts` にまとめ、共通の検査でも使う
  - 済：書き込むコマンドの共通の検査を追加した（2026-12-09）。`adaptrace.yml` のないバンドルと、規則に合わない文書への書き込みを断る。`sync` は規則に合わないタスクだけを除き、`assess` は更新案を出さない。来歴による分岐と、`migrate-dates`、`stamp --backfill` を削除した。`supersede` は、記録のない文書への見直しの依頼にもハッシュを書く。skillとskillの試験の追従は、次のPRで行う。ただし、試験の一式の `setup.sh` は `stamp --backfill` の代わりに `migrate` を実行し、期待する結果に `created` を追加した
  - 済：「今の内容は記録済みか」の判定を、文書のキー `content_sha256` の1つにまとめた。記録と依頼の項目には `sha256` を書かない。移行は、項目の `sha256` から `content_sha256` を作る（ADR-086、2026-12-10、メンテナーの判断）
  - 済：`sync` は、記録のない変更があるタスクに、内容を変える取り込みをしない。`--resolve backlog` を付けても同じで、そのタスクだけを外して理由を示す。`state` やタグだけの取り込みは行う（ADR-087、2026-12-10、メンテナーの判断）
  - 済：依存先を見直した時点の版を `dependency_sha256` に記録し、`stale`、`impact`、`progress`、記録の前の確認を、日時でなくハッシュで比べる。見直しの記録はすべての依存先の版を書き、編集の記録は残す。`set` と `propose_update` の `ack` を削除した。データ形式の版を2にした（ADR-088、2026-12-10、メンテナーの判断）
  - 済：記録の手段を `review`、`stamp`、`migrate` の3つにした。`settle`、`stamp --verified`、`stamp --ack`、`propose_settle`、`propose_stamp` の `verified` と `ack` を削除した。依頼を残したまま言い回しの修正を記録する `review --keep-requests`（MCPでは `keepRequests`）、`supersedes` を外す `link --remove`、文書を1つ規則に合わせるMCPの `propose_migrate` を追加した（ADR-089、2026-12-10、メンテナーの判断）。skillの試験は、リリース（#90）の前にまとめて実行する
  - 済：依存関係を外すだけの `link` を、見直しでなく編集として記録するようにした（ADR-090、2026-12-10、メンテナーの判断）。2回目の設計のレビューの指摘で、残りの指摘（`content_sha256` の規則、`dependency_sha256` の形とマージ）もリリースの前に修正する
  - 済：`dependency_sha256` を `dependency_versions` に改め、依存先の版を `by` と `at` のまま書き、各項目に文書自身の `content_sha256` の短縮形（`of`）を加えた。`format: 2` の定義を置き換えた。`stale` と `impact` に、見直したときの版、今の版、変わったとみなす理由を示す（ADR-092、2026-12-11、メンテナーの判断）
  - 済：`link` に `--meaning-changed` を追加し、依存関係を外したことで意味が変わった文書を `generated` で記録できるようにした（ADR-093、2026-12-11、メンテナーの判断）。3回目の設計のレビューの指摘である
  - 済：見直しの記録は、残す見直しの依頼の依存先と、廃止した依存先の版を書かないようにした（ADR-094、2026-12-11、メンテナーの判断）。3回目の設計のレビューの指摘である
  - 済：`content_sha256` の `v1` の内容のキーを、単純な書き方（1行のスカラー、1行のリスト、そのブロック形式のリストなど）に限った。合わない文書は、`validate` のエラー（`non-json-content`）にする。仕様からBun固有の例を削除した（ADR-091、2026-12-11、メンテナーの判断）
  - 済：4回目の設計のレビューの指摘を、リリースの前に修正する（2026-12-11、メンテナーの判断）。MCPの引数のあるツールは、知らない引数を断る（#111）。バンドルや文書の状態による拒否は、終了コード1でメッセージだけを示し、使い方の誤り（終了コード2）と分ける（ADR-095）。JSONの `reviewed`（版）を `reviewedVersion`、`progress` の `status` と `newer` を `review` と `changed`、`coverage` の `status` を `coverage` に改めた。`sync` の取り込みで `depends_on` だけが変わったときは、`link` と同じく記録する（ADR-096、2026-12-13）。記録のない文書の初めての記録では、見直しでも `--ack` を求めない（ADR-097）。本文が同じでも、変わった依存先か見直しの依頼がある文書では `review --meaning-changed` を許す（ADR-098）。初回の移行では、gitから補った日時でも依存先と比べて `dependency_versions` を入れる（ADR-099）。`supersede` の `--by` と、MCPの `propose_supersede` の `by` を必須にした（2026-12-13、メンテナーの判断）。`supersede` で新しい文書の `generated` を進めるときは、`by` も `--by` にした（2026-12-13、ADR-100）。`assess --llm` も `--by` を必須にした（2026-12-13、メンテナーの判断）。`assess` は、依存先が変わったかを版で判定する（2026-12-13、ADR-101）。`link --reviewed` と `assess` の `verified` の案は、記録のない文書を `review` と同じく断る（2026-12-13、メンテナーの判断）。下書きの依存関係の変更を、`sync` と `supersede` でも `link` と同じく記録する（2026-12-13、ADR-096）。`stamp` が内容をそのまま記録して初めて版ができたときは、項目のない依存元にもその版を書く（2026-12-13、ADR-103。ADR-102を置き換えた）

### 機能の追加の計画（2026-12-08）

上から順に進める。どれも、着手する前にADRで相談する。

- [ ] 2時点のグラフの差分。gitの2つのコミットやタグの間で、文書の追加・廃止、依存関係の増減、`state` の変化を示すコマンド。リプレイ評価の採点、ブランチの間の意味的なコンフリクトの検出、見直しまでの放置期間の計算、定例の報告の部品にする。決定的な計算なので、CLIに作る（ADR-026）
- [ ] 匿名化した書き出し。人名、顧客名、連絡先を置き換えて、バンドルを書き出す。実際の案件の履歴をリプレイ評価の事例にするときと、複数の案件の知見を共有するときの前処理にする
- [ ] ベースラインと時点の指定。合意した時点のバンドルに名前を付け、`impact`、`coverage`、`stale` をその時点で実行できるようにする。差分と組み合わせて、ベースラインからの変更を示す
- [ ] 顧客と共有する範囲の出力。社内の検討を除き、顧客に見せてよい文書と項目だけを書き出す。文書の公開範囲を表すキーが要るので、OKFの拡張の仕組みに沿って設計する
- [ ] 変更要求ごとの影響説明書。`impact`、`estimate`、`conflicts` の結果を、顧客や経営層向けの報告の形にまとめる。材料の収集と表はCLIに、文章はskillにする。共有する範囲の出力と一緒に使う
- [ ] 複数のバンドルの横断。複数の案件のバンドルをまとめて検索・集計する。実績に基づく見積もりや、過去の判断の再利用の土台にする。運用が広がってから検討する
- [ ] 外部の課題管理サービスのクローズ日時の取り込み。作業の実質的な完了と、顧客のクローズ待ちを分けて示すために使う。特定のサービスに依存しないよう、CSVなどからの取り込みにとどめる。運用が広がってから検討する

### 先送りした課題（2026-12-08）

ADRの「残る課題」と「使われ方を見てから検討する」とした事項。着手する前に、使われ方を確認し、ADRで相談する。

- [x] MCPに `link`、`settle`、`stamp`、`supersede` に当たるツールを追加するか（ADR-072）。追加することにした（2026-12-08、ADR-076）
- [ ] 根拠が `null` の文書を `list` で探す（ADR-058）
- [ ] 推奨キーをバンドルごとに設定する（ADR-049）。設定の置き場所は、ADR-082の `adaptrace.yml` にする（2026-12-09）
- [ ] `new --set` の値をYAMLとして読む（ADR-050）。今は、リストを書くには `--set` を繰り返す。`--set depends_on=[...]` のようなYAMLの書き方は使えない
- [ ] プラグインのMCPサーバーとhookで、バンドルの場所を環境変数で変える（ADR-060）
- [ ] VS Codeの拡張機能の次の版（ADR-125）。影響範囲の一覧、`new` と `index` のコマンド、バンドルに記録のないファイルの一覧（CLIは `unrecorded`、ADR-133。表示は `specs/002-unrecorded-files/` のUS2）。マーケットプレイスへの公開は、メンテナーの確認を取ってから行う
- [ ] 2つのブランチで同じ文書を変えると、記録の行で衝突しやすい（ADR-064）。複数人で運用するときに、ブランチ間の意味的なコンフリクトを検出する機能と一緒に検討する
- [x] `cli.ts`、`output.ts`、`mcp.ts` が大きく、コマンドを追加するたびに、この3つのファイルが大きくなる（2026-12-08の監査）。メンテナーと相談し、まとめて分割することにした
  - 済：CLIを、`src/cli/commands/` のコマンドごとのファイルに分割した（2026-12-08）。出力は変えていない
  - 済：各コマンドが受け付けるオプションと位置引数を、コマンドのファイルで宣言した（2026-12-08）。読まないオプションは警告にした
  - 済：`mcp.ts` のツールを、組ごとに `src/mcp/tools/` のファイルへ分割した（2026-12-08）。ツールの一覧の順と内容は変えていない
- [x] `estimate --llm` の表示で、LLMが返した `work` などを無害化していない。`conflicts` と `meeting` は、Markdownのリンクや制御文字を除いている（`safeWords`、`oneLine`）。そろえる（2026-12-08、Geminiのレビュー）。2026-12-08に、`work` とエラーの文を `safeWords` で表示するようにした。`estimate` のほかの項目（パス、`owner`、`due`、マイルストーンの題）は、まだ `oneLine` を通していない。文書の値で、LLMの出力ではない

## 未確定事項

推測で埋めず、確認を取ること。

- v4.0で、まだADRがない事項：`move` の詳細（v4.0に必要）、バンドルの場所と命名、依存関係の理由を示す `why`、Excelなどの内容の取り出しと比較 `contents`
  - `move` では、変更要求の文書を移動したときの、`decisions` に記録した `resource` の扱いも決める。相対パスは、移動すると別のファイルを指すことがある（ADR-150）
- 実物のBacklog.md 2.0と同期したときの動作。v4.0のコネクタの仕様を作る前に確認する（ADR-137）
- `work_state` と `decision_state` の値の一覧（型ごとに決めるか、共通にするか）。完了の値の既定（`done`、`closed`、`implemented`）だけはADR-063で決めた。Backlog.mdと変換するTaskは、Backlog.mdの `statuses` を小文字にした値（`to_do`、`in_progress`、`done` など）になる
