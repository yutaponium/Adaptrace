# 意思決定

* [ADR-001](adr-001-typescript-bun.md) - 実装言語にTypeScript、ランタイムにBunを使う
* [ADR-002](adr-002-backlog-md-format-only.md) - Backlog.mdとは形式だけ合わせる
* [ADR-003](adr-003-docs-language.md) - ドキュメントは日本語を正とし、公開時に英語版READMEを追加する
* [ADR-004](adr-004-conventional-commits-english.md) - コミットメッセージは英語のConventional Commitsにする
* [ADR-005](adr-005-dogfooding.md) - Accordant自身の要件・意思決定を.accordant/で管理する
* [ADR-006](adr-006-dco.md) - コントリビューションの権利処理にDCOを使う
* [ADR-007](adr-007-review-before-pr.md) - PRの前のレビューは当面/code-reviewのみ（ADR-017で置き換え）
* [ADR-008](adr-008-okf-alignment.md) - OKF 0.2に合わせてフロントマターの書き方を決める
* [ADR-009](adr-009-deadlock-warning.md) - デッドロックはエラーにせず、警告で対処を促す
* [ADR-010](adr-010-last-updated.md) - 最終更新はgenerated.atを基本にし、なければgitから取る
* [ADR-011](adr-011-backlog-sync.md) - Backlog.mdとは内容のハッシュで変化を見分けて双方向に変換する
* [ADR-012](adr-012-mcp-server.md) - MCPサーバーは公式SDKで作り、読み取りと書き込みの提案だけを許す
* [ADR-013](adr-013-llm-assess.md) - LLMによる影響の判定は、ユーザーが指定するコマンドを呼んで行う
* [ADR-014](adr-014-init.md) - accordant initは足りないファイルだけを作り、既存のファイルは上書きしない
* [ADR-015](adr-015-extract.md) - 議事録からの抽出は、新しい文書の下書きだけを作る
* [ADR-016](adr-016-estimate.md) - 変更要求の見積もりは、影響の範囲と作業の手がかりを示し、LLMの目安を添える
* [ADR-017](adr-017-gemini-review.md) - PRの前に、/code-reviewと同時にGeminiのレビューも実行する
* [ADR-018](adr-018-progress.md) - 変更要求ごとの見直しの状況は、影響範囲の中の依存先とだけ比べて3つの状態で示す
* [ADR-019](adr-019-list.md) - 文書の一覧は、フロントマターのキーを列にした表として出力する
* [ADR-020](adr-020-verified-review.md) - 見直して変更が要らなかったことはverifiedに記録し、下流の文書を古くしない
* [ADR-021](adr-021-verified-review-followup.md) - 見直しの記録で、gitの日時をgeneratedに書き込まない
* [ADR-022](adr-022-resource-freshness.md) - Markdown以外のファイルは、OKFのresourceとsourcesで指し、SHA-256で変更を知らせる
* [ADR-023](adr-023-changes-key.md) - 変更要求が変える文書はchangesで指し、影響範囲が重なる未決の変更要求を示す
* [ADR-024](adr-024-conflicts-llm.md) - 重なる変更要求が両立できるかは、LLMに4つに分けて判定させ、協議の材料にする
* [ADR-025](adr-025-meeting.md) - 変更要求を協議する会議の準備は、参加者と議題と下書きを示し、日程調整と送信はしない
* [ADR-026](adr-026-adopt-skill.md) - 既存のファイルの取り込みと依存関係の作成は、Claude Codeのskillで対話しながら支援し、リポジトリで配布する
* [ADR-027](adr-027-change-request-skill.md) - 変更要求の受付は、skillで文書を作り、影響範囲と重なりを示すまでを支援する
* [ADR-028](adr-028-review-skill.md) - 見直しの実施は、skillでステップごとに判断の材料と差分を示し、利用者が決める
* [ADR-029](adr-029-no-git-dates.md) - 最終更新にgitの日時を使わず、gitは更新漏れの検出と移行にだけ使う
* [ADR-030](adr-030-weekly-skill.md) - 定例の会議の準備は、skillで状況を集めて議題の案を示し、文書は変えない
* [ADR-031](adr-031-minutes-skill.md) - 議事録の取り込みは、skillが議事録をMeetingの文書にしてから、文書を作り、既存の文書も差分で更新する
* [ADR-032](adr-032-supersede-skill.md) - 判断の置き換えは、skillが新しい判断を作り、依存していた文書を1件ずつ利用者と決める
* [ADR-033](adr-033-health.md) - 依存関係のヘルスチェックをCLIの `health` に作り、エラーにせず提案として示す
* [ADR-034](adr-034-health-skill.md) - ヘルスチェックの結果は、skillが項目ごとに扱いを利用者と決め、承認された修正だけを書く
* [ADR-035](adr-035-pin-actions.md) - GitHub ActionsをSHAで固定してDependabotで更新し、DependabotのコミットはDCOの対象外にする
* [ADR-036](adr-036-rename-adaptrace.md) - 名前をAccordantからAdaptraceに変え、柔軟な意思決定と硬い開発プロセスをつなぐツールと説明する
* [ADR-037](adr-037-plugin.md) - skillをClaude Codeのプラグインとして配布し、skillに共通の書き方を各skillに置く
* [ADR-038](adr-038-release-binaries.md) - CLIを1つの実行ファイルにして、タグを付けたときにGitHub Actionsで作り、Releaseに添付する
* [ADR-039](adr-039-change-decision-skill.md) - 変更要求の判断は、skillが変更要求の文書に記録し、次の手順と影響を受ける変更要求を示す
* [ADR-040](adr-040-coverage.md) - 要件の充足は、CLIの `coverage` で依存関係から計算し、マイルストーンの範囲は待っている文書をたどって決める
* [ADR-041](adr-041-milestone-skill.md) - マイルストーンの判定は、skillが残っている作業と要件を示し、扱いを利用者と決めて、マイルストーンの計画だけを変える
* [ADR-042](adr-042-skill-test-judgement.md) - skillの試験は変更の内容から必要度を判断し、根拠と推奨案を示してメンテナーの確認を取る
* [ADR-043](adr-043-risk-skill.md) - リスクの見直しは、skillが見直しの対象を1件ずつ示し、評価、対応策、次の見直し日を利用者と決めて記録する
* [ADR-044](adr-044-review-order.md) - 重い指摘があるうちはClaudeのレビューだけを繰り返し、なくなってからGeminiのレビューを実行する
* [ADR-045](adr-045-sync-skill.md) - Backlog.mdとの同期は、skillが `sync` の計画を項目ごとに示し、衝突や問題の扱いを利用者と決めてから書き込む
* [ADR-046](adr-046-sync-archived.md) - Backlog.mdでアーカイブされたタスクは、`sync` が `archived` として知らせ、問題として扱わない
* [ADR-047](adr-047-key-spelling.md) - 依存関係のキーと型の書き間違いを、`validate` が既知の名前を示して警告する
* [ADR-048](adr-048-communication-type.md) - 会議以外のやり取りは、型 `Communication` に、日時、手段、参加者を書いて記録する
* [ADR-049](adr-049-recommended-keys.md) - 型ごとに推奨キーを決め、新しい文書を作るときだけ、ないキーを知らせる
* [ADR-050](adr-050-new-command.md) - 新しい文書は、CLIの `new` が `propose_document` と同じ処理で作り、誤りがあれば書き込まない
* [ADR-051](adr-051-record-skill.md) - やり取りの記録は、skill `adaptrace-record` が `adaptrace new` で作り、そこから生まれた文書を `derived_from` でつなぐ
* [ADR-052](adr-052-meeting-keys.md) - 議事録を取り込むとき、`Meeting` に会議の日時と出席者を書く。会議の前に作る下書きには書かない
* [ADR-053](adr-053-supersede-command.md) - 判断の置き換えは、CLIの `supersede` が依存関係を機械的に付け替え、要らなくなった作業は見直しで中止する
* [ADR-054](adr-054-supersede-in-skills.md) - 判断の置き換えでは、skillが `supersede` を使い、作業の中止は `status: deprecated` にそろえる
* [ADR-055](adr-055-health-stop.md) - skill `adaptrace-health` も、中止を `status: deprecated` で記録する
* [ADR-056](adr-056-meeting-path.md) - 会議の前に作る下書きは、会議の予定日と会議体の名前でパスを付け、変えるときは置き換える
* [ADR-057](adr-057-validate-strict.md) - エージェントが直接書いた文書は、作成の機能へ誘導し、書いた後に `validate --strict` で検出する
* [ADR-058](adr-058-basis-keys.md) - 判断と要件の根拠に `sources` も認め、根拠がないことは `derived_from: null` で示す
* [ADR-059](adr-059-occurred-at-warning.md) - `validate --strict` は、`occurred_at` の不足を警告だけにし、失敗にしない
* [ADR-060](adr-060-plugin-mcp-hook.md) - Claude Codeのプラグインに、MCPサーバーと、書いた後に検証するhookを含める
* [ADR-061](adr-061-basis-for-old-adrs.md) - 根拠のないADRに、後から根拠を追加してよい
* [ADR-062](adr-062-occurred-at-date-only.md) - 日付だけの `occurred_at` も、`validate --strict` で失敗にしない
* [ADR-063](adr-063-semantics.md) - 値がないこと、完了と中止、下書き、内容の更新の意味を、すべてのコマンドで統一する
* [ADR-064](adr-064-content-hash.md) - 内容のハッシュを記録し、更新漏れの検出をgitに頼らないようにする
* [ADR-065](adr-065-review-requested.md) - Adaptraceが自動で書き換えた文書は、見直しの依頼をフロントマターに記録する
* [ADR-066](adr-066-review-request-not-record.md) - 見直しの依頼を追加した変更は、更新漏れの検出で記録として数えない
* [ADR-067](adr-067-review-request-removal.md) - 見直しの依頼は、見直した人が項目を削除して済ませる
* [ADR-068](adr-068-dates-and-wording-review.md) - ADRに日時のキーを追加してよい。言い回しの修正は、見直しの記録と一緒に提案できる
* [ADR-069](adr-069-stale-generated-before-supersede.md) - supersedeは更新漏れを隠さず、更新漏れの検出は付け替えだけを除く
* [ADR-070](adr-070-content-hash-split.md) - 内容のハッシュをフロントマター側と本文側の2つにし、見直しの依頼にも記録する
* [ADR-071](adr-071-hash-in-adrs-and-skills.md) - ADRにも内容のハッシュを追加してよい。移行とskillでは、ハッシュを書く場面を限る
* [ADR-072](adr-072-link-and-settle.md) - 依存関係を変える `link` と、見直しの依頼を済ませる `settle` をCLIに追加する
* [ADR-073](adr-073-finished-states.md) - 完了の判定を、`stale`、`coverage`、`board`、`estimate` でそろえ、Backlog.mdのステータスを加える
* [ADR-074](adr-074-done-middle-statuses.md) - Taskの完了の値から、Backlog.mdの途中のステータスを常に除く
* [ADR-075](adr-075-release-v2.md) - v1.1.0の次のリリースをv2.0.0にし、gitの検査はv3.0.0で削除する。npmには公開しない
* [ADR-076](adr-076-mcp-write-tools.md) - MCPに、依存関係の変更、見直しの依頼を済ませること、見直しの記録、判断の置き換えの提案のツールを追加し、ツールの説明文を短くする
* [ADR-077](adr-077-review-command.md) - 見直しの記録を、`adaptrace review` と `propose_review` にまとめる
* [ADR-078](adr-078-frontmatter-by-tools.md) - 人が手で変更するのは本文だけにし、フロントマターはCLI、MCPのツール、skillで変更する
* [ADR-079](adr-079-backfill-named-documents.md) - `stamp --backfill` に文書を指定したときは、gitで確認できない文書にも、人の確認を根拠にハッシュを追加する
* [ADR-080](adr-080-record-time.md) - 記録を書く機能は、記録する日時を同じ決まりで選ぶ
* [ADR-081](adr-081-supersede-record-time.md) - `supersede` も、`modified` より前の日時を書かない
* [ADR-082](adr-082-entry-check.md) - 書き込みの入口で文書の形式を1回だけ検査し、規則はバンドルのデータ形式の版で選ぶ
* [ADR-083](adr-083-bundle-root.md) - `adaptrace.yml` があるディレクトリを、バンドルのルートとする
* [ADR-084](adr-084-remedies.md) - 規則に合わない文書の対処は理由ごとに1か所で決め、修正するコマンドは `migrate` だけとする
* [ADR-085](adr-085-git-first-migration.md) - gitは初回の移行だけで使い、移行した後はgitの状態でコマンドの動作を変えない
* [ADR-086](adr-086-content-baseline.md) - 記録のない変更を、Adaptraceが最後に書いた内容のハッシュ1つで判定する
* [ADR-087](adr-087-sync-import-drift.md) - 記録のない変更があるタスクには、内容を変える取り込みをしない
* [ADR-088](adr-088-dependency-hash.md) - 依存先を見直した時点の版をハッシュで記録し、日時で比べない
* [ADR-089](adr-089-record-commands.md) - 記録の手段を review、stamp、migrate の3つにし、MCPに移行のツールを追加する
* [ADR-090](adr-090-link-remove-edit.md) - 依存関係を外すだけの link を、見直しでなく編集として記録する
* [ADR-091](adr-091-hash-json-shape.md) - content_sha256 の v1 の内容のキーを、単純な書き方に限る
* [ADR-092](adr-092-dependency-versions.md) - 依存先の版を読める形で記録し、文書自身の内容と結び付ける
* [ADR-093](adr-093-link-meaning-changed.md) - 依存関係の変更で意味が変わったことを、link --meaning-changed で記録する
* [ADR-094](adr-094-review-unchecked-dependencies.md) - 見直しの記録は、確認から除いた依存先の版を書かない
* [ADR-095](adr-095-refusal-exit-code.md) - バンドルや文書の状態による拒否は、終了コード1でメッセージだけを示す
* [ADR-096](adr-096-sync-dependency-import.md) - sync の取り込みで依存関係だけが変わったときは、link と同じく記録する
* [ADR-097](adr-097-first-record-ack.md) - 記録のない文書に初めて記録するときは、見直しでも --ack を求めない
* [ADR-098](adr-098-meaning-without-body.md) - 本文が同じでも、変わった依存先か見直しの依頼がある文書では、意味の変わった見直しを記録できる
* [ADR-099](adr-099-git-dates-versions.md) - 初回の移行では、gitから補った日時でも依存先と比べて dependency_versions を入れる
* [ADR-100](adr-100-supersede-generated-by.md) - supersede で新しい文書の generated を進めるときは、by も --by にする
* [ADR-101](adr-101-assess-versions.md) - assess は、依存先が変わったかを版で判定する
* [ADR-102](adr-102-first-version-dependents.md) - 依存先に初めて版ができたとき、項目のない依存元にもその版を書く（ADR-103で置き換え）
* [ADR-103](adr-103-first-version-as-recorded.md) - 初めての版を依存元に書くのは、stamp が内容をそのまま記録するときだけにする
* [ADR-104](adr-104-skill-common-path.md) - skillの冒頭に、よく通る流れの要約を置く。共通の節は変えない
* [ADR-105](adr-105-write-conflict-check.md) - 書き込む直前に、読んだときから変わったファイルがあれば何も書かずに断る
* [ADR-106](adr-106-health-kept.md) - healthの提案を残すと決めたことを、文書のフロントマターのhealth_keptに記録する
* [ADR-107](adr-107-refusal-json.md) - 断るときに、理由のコードと対処の種類をJSONで出す
* [ADR-108](adr-108-review-fix-range.md) - 重い指摘の修正は、修正したコミットだけをmediumでレビューし、重い指摘がなくなってから全体をhighでレビューする
* [ADR-109](adr-109-review-redesign.md) - 重い指摘が7回続いたら、修正を続ける前に設計を見直す
* [ADR-110](adr-110-new-at.md) - 新しい文書は、すべてadaptrace newで作る。newで記録の日時と本文をまとめて書く
* [ADR-111](adr-111-body-file-for-records.md) - 既存の文書の本文も--body-fileで渡し、本文と記録を1回で書く
* [ADR-112](adr-112-time-zone.md) - skillは原則として--atを付けず、CLIが書く日時のタイムゾーンをadaptrace.ymlで決める
* [ADR-113](adr-113-link-dedupe.md) - 同じキーに2回書いた依存先は、link --dedupeで1つにする
* [ADR-114](adr-114-today.md) - 今日の日付は、adaptrace todayでCLIが出す
* [ADR-115](adr-115-info.md) - 作業の初めの確認は、adaptrace infoの1回の実行で行う
* [ADR-116](adr-116-log.md) - log.mdへの1行の追加は、adaptrace logで行う
* [ADR-117](adr-117-skill-reference.md) - 場面を限って使う共通の決まりは、各skillのreference.mdに置く
* [ADR-118](adr-118-config.md) - adaptrace.ymlのtimezoneは、adaptrace configで書く
* [ADR-119](adr-119-body.md) - 既存の文書の本文は、adaptrace bodyで.bodyに書き出してから変更する
* [ADR-120](adr-120-index.md) - index.mdの目次の行は、adaptrace indexで書く
* [ADR-121](adr-121-commonmark-parser.md) - Markdownのリンクは、CommonMarkのパーサー（mdast-util-from-markdown）で読む
* [ADR-122](adr-122-cli-for-skill-calculations.md) - skillの計算のうち、resource_sha256の記録とBacklog.mdのステータスの対応をCLIに移す
* [ADR-123](adr-123-quote-free-text.md) - コマンドに渡す自由な文は、一重引用符で囲む
* [ADR-124](adr-124-skills-shared-source.md) - skillの共通の部分は、1つの元のファイルから生成する
* [ADR-125](adr-125-vscode-extension.md) - VS Codeの拡張機能で、人が保存した後にバンドルを検証して表示する
* [ADR-129](adr-129-spec-kit-pilot.md) - 仕様駆動開発をSpec Kitで試行する
* [ADR-130](adr-130-record-quick-fix.md) - VS Codeの拡張機能の記録のQuick Fixのために、CLIに記録できるコマンドと内容の確認を加える
* [ADR-131](adr-131-speckit-existing-rules.md) - Spec Kitの仕様と計画で、既存の規則を書き出してから設計する
* [ADR-132](adr-132-source-layers.md) - ソースの層と依存の向きを決め、循環依存をなくす
* [ADR-133](adr-133-unrecorded-files.md) - 記録のないファイルを一覧にするコマンドを加える
* [ADR-134](adr-134-document-lifecycle.md) - 文書の段階と遷移を定め、段階ごとにできる操作を決める
* [ADR-135](adr-135-amends-and-record-types.md) - 一部の改定を amends で表し、書き換えない型を決める
* [ADR-136](adr-136-records-and-analysis.md) - 作業と判断の状態を分け、作業の経過を work_events に記録する
* [ADR-137](adr-137-connectors.md) - ほかの水準の文書とは、正本と履歴の扱いを決めたコネクタでつなぐ
* [ADR-138](adr-138-versions-and-finalize.md) - 合意した内容を版の文書として残し、確定と取り消しを記録する
* [ADR-139](adr-139-requirements-and-changes.md) - 要件定義書は項目に分けて持ち、変更要求から版までをつなぐ
* [ADR-140](adr-140-v4-development.md) - v4.0は、決まりをモデルで検査しながら、専用のブランチで開発する
* [ADR-141](adr-141-refuse-newer-format.md) - 新しいデータ形式のバンドルは、読み取りのコマンドも断る
* [ADR-142](adr-142-compare-without-version.md) - 版のない依存先も、効力、改定、行き先は比べる
* [ADR-143](adr-143-replace-several.md) - 複数の文書を1つで置き換えられるようにし、人の中止を写しで消さない
* [ADR-144](adr-144-copy-of-unreadable.md) - 写しが読めない文書を指すときは、その文書を判定できないとする
* [ADR-145](adr-145-copy-out-of-place.md) - 置き換えられない文書に写しがあれば、エラーにして修正を求める
* [ADR-146](adr-146-one-hash-of-resource.md) - snapshotとfinalizeは、resource_sha256も書く
* [ADR-147](adr-147-type-is-not-set.md) - setでは文書の型を変えられない
* [ADR-148](adr-148-codes-by-action.md) - 段階を理由に断るコードを、対処の種類ごとに分ける
* [ADR-149](adr-149-format3-migration-rules.md) - format 3への移行の細則を決める
* [ADR-150](adr-150-decided-resource.md) - 変更要求の判断に、resourceとそのSHA-256を記録する
* [ADR-151](adr-151-finalize-checks-and-conflicts.md) - 確定の検査と、決定の競合の扱いを決める
