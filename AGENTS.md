# AGENTS.md

AIエージェント（Claude Code、Codex、Gemini CLI、Cursorなど）に共通の決まり。
Claude Codeは `CLAUDE.md` からこのファイルを読み込む。
今の状況と未確定事項は `docs/STATUS.md`、決定の理由は `.adaptrace/decisions/` にある。**このファイルと `docs/STATUS.md` が食い違う場合は、STATUS.mdの方が新しい。**

このファイルは公開される。個人の環境、アカウント、認証の情報は書かない。

## このリポジトリ

Adaptraceは、要件・意思決定・タスク・リスクとその依存関係を、
OKF（Open Knowledge Format）準拠のMarkdownで管理するCLIとMCPサーバー。
v3.3.0をリリースした。データの形式とコマンドは、Semantic Versioningに従って変える。機能の範囲は `README.md` の「ロードマップ」と「やらないこと」に従う。

## 守る設計原則

以下は決定済みの事項。**変更する場合は必ず理由を示し、`.adaptrace/decisions/` にADRを作成して確認を取ること。** レビューでは、これに反する変更を指摘する。

1. **データは常にプレーンなMarkdown**（YAMLフロントマター）。独自のDBやクラウドサービスを前提にしない
2. **OKFの仕様に従う。** 仕様にない拡張は、OKFの拡張の仕組みの中で行う
3. **依存関係はフロントマターのキー**（`depends_on`、`derived_from`、`satisfies`、`blocks`、`supersedes`、`changes`、`amends`）で表す。本文のMarkdownリンクは「参照」であり、依存関係と混ぜない
4. **OKFの予約語を流用しない**（ADR-008）。`status` はライフサイクル（`draft` / `stable` / `deprecated`）だけ、作業の進み具合は `work_state`、判断の状況は `decision_state`、確定の記録は `finalized`（ADR-135、ADR-136）、最終更新は `generated.at`。依存関係のパスは `/` で始めるバンドル絶対パス。スキーマの正は `docs/spec/schema.md`
5. **特定のLLMやエージェントに依存しない。** LLMを使う機能は、使わなくても他の機能が動くようにする
6. **ユーザーの文書を勝手に書き換えない。** 更新案は提示し、適用は人が決める
7. **Backlog.mdとは形式だけ合わせる**（ADR-002）。コードを取り込む場合は、著作権表示とライセンスを `THIRD_PARTY_NOTICES.md` に残す

### CLI・MCPとskillの使い分け（ADR-026）

- 新しくできるようにすること（計算、判定、材料の収集）は、CLIに作り、必要ならMCPのツールにする。同じ入力なら同じ結果になり、`bun test` で確認できる
- 複数の機能を組み合わせて、利用者と対話しながら進める作業は、skill（`skills/`）にする。skillには手順と判断の基準だけを書く
- skillの中で新しい計算や判定が必要になったら、skillに書かず、CLIやMCPに機能として追加する

## 技術スタック

- **TypeScript**。ランタイム、パッケージ管理、テストは **Bun**（ADR-001）
- lintと整形は **Biome**。対象はTypeScriptとJSON。BiomeのMarkdown整形はフロントマターを壊すので使わない
- 型チェックは `tsc --noEmit`（`strict`、`noUncheckedIndexedAccess`）
- 実行時の依存パッケージは `@modelcontextprotocol/sdk`、`zod`（ADR-012）、`mdast-util-from-markdown`（ADR-121）だけ。MCPサーバーの中では標準出力に書き込まない（プロトコルが壊れる）

## コマンド

```bash
bun install          # 依存パッケージをインストールする（CI は --frozen-lockfile）
bun run lint         # Biome の lint と整形の検査、src/ の循環依存と層の向きの検査（ADR-132）
bun run format       # 整形を適用する
bun run typecheck    # 型チェック（editors/vscode も含む）
bun test             # テスト
bun run package:vscode  # VS Codeの拡張機能のパッケージ（.vsix）を作る
bun src/cli.ts validate .adaptrace   # このリポジトリ自身のバンドルを検証する（CI でも実行）
bun src/cli.ts migrate <バンドル>    # バンドルをこのバージョンのデータ形式にそろえる（ADR-082。`<文書>... --by` で人の確認からハッシュを追加、`--reviewed` で人の見直し、`--stamp` で見直しでない変更を記録）
bun src/cli.ts impact <文書> / stale # 影響分析と陳腐化の検出
bun src/cli.ts health               # 依存関係を整理する提案（廃止した文書への依存、冗長な依存、孤立した文書。`--keep` で残す判断を記録）
bun src/cli.ts unrecorded           # どの文書からも指されていないファイルの一覧（`--root` で範囲、`adaptrace.yml` の `unrecorded_exclude` で除外）
bun src/cli.ts progress <変更要求>  # 変更要求ごとの見直しの状況
bun src/cli.ts assess <文書> --llm "<コマンド>" --by <actor> # LLM による影響の判定と更新案（書き込まない）
bun src/cli.ts init / extract <議事録> --llm "<コマンド>" # バンドルの作成と、議事録からの下書き
bun src/cli.ts estimate <文書>... --request <変更要求> # 変更が届く範囲と工数の目安
bun src/cli.ts new <パス> --type <型> --title <タイトル> # 新しい文書の作成（--set key=value、--files でファイルのSHA-256を記録、--write で作成）
bun src/cli.ts supersede <古い文書> <新しい文書> # いつも断り、代わりに行うことを示す。置き換えは、新しい文書の finalize で行う（ADR-134）
bun src/cli.ts show <文書>           # 1つの文書の内容、依存関係、段階、できる操作
bun src/cli.ts link <文書> --add <キー>=<依存先> --by <actor> # 依存関係の変更と記録（--remove、--dedupe、--reviewed、--meaning-changed）
bun src/cli.ts review <文書> --by <actor>    # 見直しを記録し、依頼を済ませる。記録の方法は文書の状態から決める（--meaning-changed、--because、--keep-requests、--files。--body-file で新しい本文と記録を1回で書く）
bun src/cli.ts decide <変更要求> --decision-state <値> --by <actor> # 変更要求の判断の記録（--agreed-by、--agreed-at、--basis で合意した人、日付、根拠。判断のたびに decisions に追加する）
bun src/cli.ts finalize <文書> --by <actor> # 下書きの確定。`supersedes` と `amends` の効力が生じる（決定と承認は `--decision-state` が必須。合意は `--agreed-by`、`--agreed-at`、`--basis`。作成と同時なら `new --finalize`）
bun src/cli.ts revoke <文書> --reason <理由> --by <actor> # 確定の取り消し。置き換えた文書が有効に戻る（取り消した文書は下書きに戻せない）
bun src/cli.ts stamp <文書> --by <actor> # 見直しでない内容の変更の記録（generated。見直しは review。--body-file で新しい本文を渡す）
bun src/cli.ts set <文書> --set <キー>=<値> --by <actor> # フロントマターの変更（--unset で削除。依存関係のキーは link）
bun src/cli.ts info --format json  # 作業の初めの確認（版、機能、バンドル、移行済みか、今日の日付、候補）
bun src/cli.ts log --label <ラベル> --message <説明> # log.md の今日の見出しに1行を追加する（--write で書き込む）
bun src/cli.ts config --set timezone=<名前> # adaptrace.yml の timezone を書く（--unset timezone で削除、--write で書き込む）
bun src/cli.ts body <文書>          # 本文だけを出力する（--write で <文書>.md.body に書く。--body-file に渡す）
bun src/cli.ts index <文書>...      # そのディレクトリの index.md にリンクの行を加える（--remove <パス> で削除、--write で書き込む）
bun src/cli.ts today                # 今日の日付（adaptrace.yml の timezone。なければ --timezone）
bun src/cli.ts list --type <型>      # 文書の一覧を表にする（text / markdown / csv / json）
bun src/cli.ts conflicts            # 影響範囲が重なる未決の変更要求
bun src/cli.ts coverage --milestone <マイルストーン> # 要件の充足と、マイルストーンに残っている作業
bun src/cli.ts meeting <変更要求>... # 協議の会議の準備（参加者、議題、下書き）
bun src/cli.ts sync / board         # Backlog.md との変換（--write で書き込む）とカンバン
bun src/cli.ts mcp                  # MCP サーバー（stdio）
```

## ディレクトリ構成

```text
.claude-plugin/  Claude Codeのプラグインとマーケットプレイスの定義（ADR-037）
.adaptrace/      Adaptrace 自身の要件・意思決定・タスク（OKF。自分たちで使いながら作る：ADR-005）
.specify/        Spec Kitのテンプレート、スクリプト、原則（memory/constitution.md）。specify init が書き出したもの（ADR-129）
docs/            STATUS.md、仕様（spec/。文書の状態遷移は lifecycle.md）、ガイド（guide/）、skillの英語の参考訳（skills/）
editors/vscode/  VS Codeの拡張機能（ADR-125）。CLIの出力を表示するだけで、判定はCLIに置く
examples/        コピーして使うバンドルのテンプレート（pmbok/）
specs/           機能ごとの仕様（Spec Kitの spec.md、plan.md、tasks.md。ADR-129）
skills/          利用者に配布するClaude Codeのskill（adaptrace-adopt/、adaptrace-change-request/、adaptrace-change-decision/、adaptrace-review/、adaptrace-weekly/、adaptrace-minutes/、adaptrace-record/、adaptrace-supersede/、adaptrace-health/、adaptrace-milestone/、adaptrace-risk/、adaptrace-sync/、adaptrace-migrate/）
src/             CLI とコア。層に分け、同じ層か下の層だけを読み込む（ADR-132。下から順に書く）
  core/          1. 基盤：バンドルの読み込み、フロントマター、スキーマ、依存グラフ、ハッシュ、時刻、設定、影響分析
  checks/        2. 検査：validate、drift、書き込む前の確認（conformance）、断る理由（refusal）
  records/       3. 機能：記録と書き込み（stamp、review、link、set、finalize、revoke、supersede、migrate、new、log、index）
  analysis/      3. 機能：分析（progress、estimate、coverage、conflicts、health、list、meeting）
  backlog/       3. 機能：Backlog.mdとの変換とカンバン
  llm/           3. 機能：LLMを使う機能（assess、extract）
  output.ts      4. 出力：CLIとMCPに共通の出力の形（features.ts も同じ層）
  cli/           5. 入口：CLIの共通の関数（shared.ts）と使い方（usage.ts）。commands/ にコマンドごとの処理と表示。cli.ts が入口
  mcp/           5. 入口：MCPサーバーの共通の関数（shared.ts）。tools/ にツールの組ごとの登録（mcp.ts が一覧の順に呼ぶ）。cli/ と mcp/ は互いを読まない
hooks/           Claude Codeのプラグインのhook（ADR-060）
scripts/         リリースのビルドで使うスクリプト（依存パッケージのライセンスの一覧など）、src/ の依存の検査（check-deps.ts）、skillの共通の部分の元のファイル（skills-shared/）
tests/           テスト。fixtures/ に検証用の OKF バンドル、skills/ にskillの試験、model/ に文書の段階と版の決まりのモデル（ADR-140）
.github/         CI、Issue / PR のテンプレート
```

## コーディング規約

- 公開APIとCLIの出力形式を変更する場合は、`CHANGELOG.md` に記載する
- 新しい機能には、`tests/fixtures/` のOKFバンドルを使ったテストを追加する。skillの試験は例外で、試験の一式（模擬のリポジトリ、期待する結果）を `tests/skills/<skill>/` にまとめて置く
- 大きな依存ライブラリは相談なしに追加しない
- ドキュメントは日本語を正とする（ADR-003）。コード中の識別子とコメントは英語

## 文書の書き方と用語

日本語で書くドキュメントに適用する。対象は `README.md`、`docs/`、このファイル、`.adaptrace/` に新しく書く文書、IssueとPRの日本語の本文。
日本語版が正で、英語版（`README.en.md` など）は日本語版に合わせる（ADR-003）。英語版（`*.en.md`）がある日本語のドキュメントを変更するPRでは、英語版も同じPRで更新する。skill（`skills/<skill>/SKILL.md`）を変更するPRでは、参考訳（`docs/skills/<skill>.en.md`）も同じPRで更新する。skillの共通の部分（SKILL.mdと参考訳の共通の節、`skills/<skill>/reference.md`）は、`scripts/skills-shared/` の元のファイルを変更し、`bun scripts/skills-shared.ts` ですべてのskillに書く。写しを直接変更しない（ADR-117、ADR-124）。`reference.md` を変更するPRでは、参考訳（`docs/skills/reference.en.md`）も同じPRで更新する。レビューでは、これに反する新しい記述を指摘する。

### 書き方

- 一般的な技術文書の自然な日本語で書く。漢語を和語に言い換えない。「実行する」を「流す」、「修正する」を「直す」、「追加する」を「足す」、「インストールする」を「入れる」、「確認する」を「確かめる」としない
- 技術的な内容は、IT業界の一般的な用語で書く。独自の言い回しを作らない。このプロジェクトの用語は下の用語集に従う
- 読み手に合わせる
  - 利用者向けのドキュメント（`README.md`、`docs/guide/`）は平易に書く。専門用語は避けるか、初出で短く説明する
  - 仕様と開発者向けのドキュメント（`docs/spec/`、このファイル、`CONTRIBUTING.md`）は、IT業界の用語で簡潔に書く
- 結論を先に書く。一文を短くし、一文に入れる内容は一つにする
- 括弧の中に長い説明を入れない。括弧の入れ子もしない。補足は別の文にする
- 「の」を3つ以上続けない
- 数字・英字と日本語の間に半角スペースを入れない（「7日」「CLIとMCPサーバー」）。インラインコードの前後にはスペースを入れてよい
- コマンド、ファイル名、識別子、フロントマターのキーと値は `` ` `` で囲む
- 文体は1つのファイルの中でそろえる。利用者向けのドキュメントは「です・ます」、このファイルのような決まりの一覧は「だ・である」や体言止めにする

### 既存の記述との関係

- 意思決定の記録（`.adaptrace/decisions/` のADR）、`.adaptrace/log.md`、`CHANGELOG.md` は記録なので、後から書き換えない。ただし、`CHANGELOG.md` のまだリリースしていない節（Unreleased）は、リリースまで書き換えてよい（ADR-036）。古い用語は下の用語集で読み替える。承認したADRは、確定した文書として扱う（ADR-135）。本文、`title`、`decision_state` は変えられない。見直しの記録、根拠の追加など、確定した文書にできる変更は `adaptrace` のコマンドで行う。できることは `bun src/cli.ts show <文書>` で確認する。新しいADRは `status: draft` を付けずに下書きとして作り、承認されたら `finalize` で確定する
- `CODE_OF_CONDUCT.md` はContributor Covenantの翻訳に従う。この決まりで書き換えない
- CLIの出力、エラーメッセージ、MCPのツール名は英語のまま。ドキュメントで引用するときは、コードの文言をそのまま引用する
- 文言を修正するときも、ADRの番号、コマンド、識別子、見出しへのリンクは変えない

### 用語集

英語の識別子（コマンド名、オプション、フロントマターのキー、`work_state` の値など）は訳さず、そのまま書く。

| 使う | 英語・識別子 | 注記・使わない言い方 |
| --- | --- | --- |
| バンドル | bundle | OKFの文書をまとめたディレクトリ。「リポジトリ」「プロジェクト」と混同しない |
| 文書 | document | バンドルの中の1つのファイル。このリポジトリ自身の `README.md` などは「ドキュメント」と書いて区別する |
| 型 | `type` | Requirement、Decision、Task、Riskなど。「種類」としない |
| フロントマター | frontmatter | 「ヘッダー」「メタデータ」としない |
| 依存関係 | dependency | フロントマターのキーで表すものだけを指す |
| 依存先、依存元 | | 「被依存」としない |
| 参照 | | 本文のMarkdownリンク。依存関係とは別のもの |
| 循環依存 | cycle | |
| デッドロック | deadlock | `depends_on` と `blocks` で互いに待っている状態 |
| 検証 | `validate` | |
| 影響分析 | `impact` | 依存元をたどって見直し候補を列挙すること。たどり着く文書の集まりは「影響範囲」 |
| 陳腐化、陳腐化の検出 | `stale` | 説明では「依存先より古い」と書いてよい |
| 影響の判定 | `assess` | LLMによる、見直しが必要かどうかの判定 |
| 更新案 | | 「更新の提案」「修正案」としない。適用は人が決める |
| 下書き | draft | `extract` と `propose_document` が作る新しい文書の案。「ドラフト」としない。段階の「下書き」（まだ確定していない文書、`status: draft` の文書）も同じ語で書くので、紛らわしい場合は「段階が下書きの文書」と書く |
| 変更要求 | change request | |
| 見積もり | `estimate` | 「見積り」としない。工数は「人時」で書く |
| 議事録 | minutes | |
| 最終更新 | `generated.at` | |
| 進み具合 | `work_state` | 作業の進み具合。`status`（ライフサイクル）と混同しない |
| 判断の状況 | `decision_state` | 承認、却下、保留など。値の意味は `adaptrace.yml` の `decision_states` で決める |
| 段階 | phase | 文書の状態。下書き、更新中、固定、廃止の4つ（ADR-134）。記録から求め、キーには書かない |
| 確定する | finalize | 書き換えない文書の内容を固定すること。記録は `finalized` |
| 適用する | apply | 差分や更新案を「当てる」としない |
| ディレクトリ | directory | 仕様と開発者向けのドキュメントでは「フォルダ」としない。利用者向けのドキュメント（`README.md`、`docs/guide/`）では「フォルダ」と書いてよい |
| サーバー、ユーザー、メンテナー | | 長音を省かない |

## コミットとPR

- **ブランチを切ってPRを作成する。** `main` に直接pushしない。マージはメンテナーが行う
- **v4.0の変更は、`v4.0` ブランチに向けたPRにする**（ADR-140）。`v4.0` にも直接pushしない。v3.xの不具合の修正は `main` に向けたPRにし、その後で `main` を `v4.0` にマージする
- **コミットメッセージとPRのタイトルは英語の[Conventional Commits](https://www.conventionalcommits.org/)**（`feat:`、`fix:`、`docs:`、`chore:`、`test:`、`refactor:`、`ci:`。ADR-004）。PRの本文は日本語でも英語でもよい
- **コミットにはDCOの `Signed-off-by` を付ける**（`git commit -s`。ADR-006）。Dependabotのコミットは例外（ADR-035）
- ワークフローのアクションは、コミットのSHAで指定し、版をコメントで示す（ADR-035）
- CIが通ること。`.github/workflows/ci.yml` はlint、型チェック、テスト、`secrets.yml` はgitleaksを実行する

## 操作の安全

- 秘密情報（トークン、APIキー、`.env*`、`*.key`、`*.pem`）をリポジトリに入れない。例示でも実物を書かない
- リリース、パッケージの公開、リポジトリの設定変更（公開範囲、ブランチ保護など）は、メンテナーの確認を取ってから行う
- リリースのPRでは、`package.json` と `.claude-plugin/plugin.json` の `version`、`.claude-plugin/marketplace.json` の `ref`（タグ）を、同じ版にそろえる（ADR-037）

## 未確定事項を勝手に埋めない

`docs/STATUS.md` の未確定事項は、推測で実装を進めず確認を取る。
