---

description: "Task list for the list of unrecorded files"
---

# Tasks: 記録のないファイルの一覧

**Input**: Design documents from `/specs/002-unrecorded-files/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/cli.md, contracts/mcp.md, quickstart.md

**Tests**: constitutionの原則V（新しい機能にはテストを追加する）に従い、テストのタスクを含める。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- CLI：`src/`、テストは `tests/`（`tests/fixtures/` の模擬のワークスペースを使う）
- 拡張機能：`editors/vscode/src/`、テストは `tests/vscode/`
- 判断は `research.md` のR1〜R7、入出力は `contracts/cli.md` と `contracts/mcp.md`、形は `data-model.md` を参照する
- 層の向き（原則VII）：`core/` → `checks/` → `analysis/` → `output.ts`、`features.ts` → `cli/`、`mcp/`。下の層から上の層を読まない

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 試験に使う模擬のワークスペース

- [X] T001 `tests/fixtures/unrecorded/` に模擬のワークスペースを作る。バンドルは `tests/fixtures/unrecorded/.adaptrace/` に置き、ワークスペースのルートには `.git` を置かない（既定のルートが `tests/fixtures/unrecorded/` になる。R2）。バンドルに含めるもの：`adaptrace.yml`（`format: 2`）、`index.md`、`log.md`、`resource` で `../../pm/wbs.xlsx` を指す文書、`sources[].resource` で `../../pm/plan.mpp` を指す文書、`resource: pm/schedule.mpp`（`./` なし）の文書、`status: deprecated` で `../../pm/old.xlsx` を指す文書、`attachments/memo.pdf`。バンドルの外に含めるもの：`pm/wbs.xlsx`、`pm/plan.mpp`、`pm/schedule.mpp`、`pm/old.xlsx`、`pm/orphan.xlsx`、`README.md`、`.vscode/settings.json`、`examples/other/adaptrace.yml` と `examples/other/a.md`、`.gitignore`（`*.tmp`）と `build.tmp`。`node_modules` はリポジトリの `.gitignore` でコミットできないので、`file:///` と `\` の事例と合わせて、試験の中で一時ディレクトリに作る

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: パターンの照合と設定の読み込み（R4、R5）。US1の `.gitignore` の除外と、US3の除外のパターンの両方の前提

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T002 [P] `tests/ignore.test.ts` に照合のテストを書く（R4の各書き方：コメント、`\#`、行末の空白、`*`、`?`、`[...]` と `[!...]`、`**/`、`/**`、`/**/`、先頭と途中の `/` による固定、末尾の `/`、`!` の否定と後の行が勝つこと、除外したディレクトリの中は否定で戻せないこと、閉じていない `[` の行を無視すること）。期待値はgitの挙動に合わせる
- [X] T003 `src/core/ignore.ts` を作る。`data-model.md` の `ExcludeRule.source`、`ExcludeRule.base`、`ExcludeRule.negate`、`ExcludeRule.directoryOnly`、`ExcludeRule.anchored`、`ExcludeRule.pattern` のとおりに1行を解析する関数と、`/` 区切りの相対パスとディレクトリかどうかから「除く・戻す・合わない」を返す照合の関数を書く。解析できない行は、呼び出し側が無視か断るかを選べるように、理由を返す。依存パッケージは使わない。T002を通す
- [X] T004 [P] `tests/config.test.ts` に、`unrecorded_exclude` の読み込みのテストを加える（キーなし、空の配列、文字列の配列、配列でない、文字列でない要素、閉じていない `[`、キーが2回、フローの形のマッピング、`adaptrace.yml` がマッピングでない、`format` が読めない値か新しい版でも `unrecorded_exclude` は読めること）。読めないときに `parseConfig` の結果が変わらないことも確かめる
- [X] T005 `src/core/config.ts` に `unrecorded_exclude` を読む関数を `parseConfig` とは別に加える（research.md のR5、`data-model.md` の「設定」の `unrecorded_exclude`）。結果は規則の配列か、何番目の要素がなぜ読めないかのメッセージ。`adaptrace.yml` がない場合は空の配列を返す。ファイルとして読めないか、YAMLのマッピングとして読めない場合は、読めない旨のメッセージを返す。`format` は見ない。キーが2回あるときは、`timezone` と同じ検査で読めないとする。`src/core/ignore.ts` の解析を使う。T004を通す

**Checkpoint**: パターンと設定が読める。ユーザーストーリーに進める

---

## Phase 3: User Story 1 - 代わりの文書を作り忘れたファイルに気付く (Priority: P1) 🎯 MVP

**Goal**: `adaptrace unrecorded` が、どの文書からも指されていないファイルを一覧にする。既定の除外と `.gitignore` を含む（FR-001〜FR-008、FR-012）

**Independent Test**: `tests/fixtures/unrecorded/` で実行し、`pm/orphan.xlsx`、`pm/schedule.mpp`、`README.md`、`.adaptrace/attachments/memo.pdf` だけが出ることを確認する

### Tests for User Story 1

- [X] T006 [P] [US1] `tests/unrecorded.test.ts` に判定のテストを書く：US1の受け入れの1〜6、Edge Cases（複数の文書が同じファイルを指す、`../` でバンドルの外を指す、`file:///` のURI、`\` のパス、`%20` を読まない、`resource` が文書自身、存在しないファイル、`status: deprecated` の文書だけが指す、別のバンドルを丸ごと除く、対象のバンドルの中に入れ子になったバンドルの文書が指すファイルは一覧に出ない、`.gitignore` に合うファイルを文書が指す）、FR-003（バンドルの中の `.md`、`index.md`、`log.md`、`adaptrace.yml`、`*.md.body` は出ず、バンドルの外の `.md` は出る）、FR-004（`node_modules`、隠しファイルと隠しディレクトリは出ないが、隠しディレクトリのバンドルの中は出る。バンドルが `.config/adaptrace/` にあるとき、`.config/other.json` は出ない）、FR-004a（下の階層の `.gitignore` も読む。`.gitignore` が読めないと `unreadable-file` で断る）、FR-008（フロントマターを読めない文書が `unreadable` に出て、終了コードは0）、FR-005a（`adaptrace.yml` がディレクトリか、YAMLのマッピングとして読めないと `invalid-config` で断り、終了コードは1。`adaptrace.yml` がない、`format` が読めない値、`format` が新しい版、`format` が古い版のバンドルでは断らず、一覧を出す。`format` が読めない値でも `unrecorded_exclude` は効く）。`file:///` と `\` の事例は一時ディレクトリに作る
- [X] T007 [P] [US1] `tests/unrecorded.test.ts` に、R2の既定のルートのテスト（バンドルのルートに `.git` のディレクトリかファイルがあればバンドル自身、なければ親）と、`--root` のテストを加える。`--root` がディレクトリでないときは使い方の誤りで終了コード2
- [X] T008 [P] [US1] `tests/unrecorded.test.ts` に、`stale` との一致のテストを加える（SC-003）。`tests/fixtures/unrecorded/` で `stale --format json` の `resource-changed`、`resource-unrecorded`、`resource-missing` のファイルが、`unrecorded --format json` の `files` に1つもないこと
- [X] T009 [P] [US1] `tests/unrecorded.test.ts` に、性能のテストを加える（SC-004）。一時ディレクトリに10000ファイルと100文書を生成し、判定の関数が2秒以内に終わること。CIの揺れを考え、計測は判定の関数の呼び出しだけにする
- [X] T010 [P] [US1] `tests/mcp.test.ts` に、`unrecorded_files` のテストを加える（`contracts/mcp.md`）。出力がCLIの `--format json` と同じ形であること、入力がなく、ルートがCLIの既定（R2）と同じになること、ツールの一覧の試験があればそれも更新する

### Implementation for User Story 1

- [X] T011 [US1] `src/analysis/unrecorded.ts` を作る。research.md のR2（既定のルート）、R3（走査と除外の順序、シンボリックリンク、読めないディレクトリ）、R4（`.gitignore` を走査で入るディレクトリごとに読み、`src/core/ignore.ts` で照合する）のとおりに判定し、`data-model.md` の `UnrecordedReport.root`、`UnrecordedReport.bundle`、`UnrecordedReport.files`、`UnrecordedReport.unreadable`、`UnrecordedReport.excluded` を返す。指されているファイルの集合は、`src/core/resource.ts` の `localResources` を全文書（`status: deprecated` を含む）に使って作る（ER-007）。`.gitignore` が読めないときは `unreadable-file` の断る理由を返す（research.md の「Existing Rules」）。`adaptrace.yml` の `format` は見ない。移行していないバンドルでは断らない。この時点では `unrecorded_exclude` を読まない（US3で加える）
- [X] T012 [US1] `src/output.ts` に、`unrecordedToJson` と人が読む形の関数を加える（`contracts/cli.md` の「`--format json`」と「人が読む形」）。人が読む形の最後の案内の行は、`unrecorded_exclude` がなく20件以上のときだけ出す
- [X] T013 [US1] `src/features.ts` の `FEATURES` に `unrecorded` を加える（research.md のR1）。`tests/info.test.ts` の期待値も更新する
- [X] T014 [US1] `src/cli/commands/unrecorded.ts` を作り、`src/cli.ts` のコマンドの一覧に登録する。引数は `[<バンドル>] [--root <dir>] [--format text|json]`。終了コードは `contracts/cli.md` のとおり（FR-005a）。断るときは `RefusedError` を投げ、`--format json` では既存の `printRefusals` の形で出す
- [X] T015 [US1] `src/cli/usage.ts` に、`unrecorded` と `--root` の使い方を加える
- [X] T016 [US1] `src/mcp/tools/analysis.ts` に `unrecorded_files` を入力なしで登録する（`contracts/mcp.md` の「入力」）。説明には `contracts/mcp.md` の「ツールの説明に書くこと」を書く
- [X] T017 [US1] T006〜T010を通す。`bun test`、`bun run lint`（層の向きの検査を含む）、`bun run typecheck` を通す

**Checkpoint**: CLIとMCPで一覧が出る。US1だけで価値がある

---

## Phase 4: User Story 2 - エディターで一覧を見る (Priority: P2)

**Goal**: 拡張機能が、ステータスバーの件数とQuick Pickで一覧を示す（FR-009、FR-010、FR-013〜FR-013b）

**Independent Test**: quickstart.md の「5. 拡張機能」の手順3〜6

### Tests for User Story 2

- [X] T018 [P] [US2] `tests/vscode/report.test.ts` に `parseUnrecorded` のテストを加える。正しいJSON、`refused` のJSON（`invalid-config` と `unreadable-file` を、一覧と区別して返す。それ以外のコードは失敗として返す）、壊れたJSON

### Implementation for User Story 2

- [X] T019 [US2] `editors/vscode/src/report.ts` に `parseUnrecorded` を加える（vscodeに依存しない）。`contracts/cli.md` の形を読み、一覧か断る理由を返す。T018を通す
- [X] T020 [US2] `editors/vscode/package.json` に、コマンド `adaptrace.showUnrecorded` を登録する（コマンドパレットに出さない設定にする）
- [X] T021 [US2] `editors/vscode/src/extension.ts` の `BundleChecker` で、`info` の `features` に `unrecorded` があるときだけ、検査のたびに `unrecorded <バンドル> --format json` を実行する（research.md のR7。実装のレビューで `--root` を渡さないことにした）。ないときは出力チャネルに理由を1回だけ書く。`unrecorded` が `invalid-config` か `unreadable-file` で断ったときは、検証の結果は表示したまま、件数の項目を警告の表示にし、メッセージを出力チャネルに書く。そのほかの失敗は、今の検証の失敗と同じ扱いにする（US2の5、6）。`adaptrace.yml` の変更は今の検証の契機に含まれるので、そのまま `unrecorded` も再実行される
- [X] T022 [US2] `editors/vscode/src/extension.ts` の `activate` に、件数のステータスバーの項目を加える。表示は `$(file) N unrecorded`、0件で隠す（FR-013）。選ぶと `adaptrace.showUnrecorded` がQuick Pickを示し、選んだファイルを `revealInExplorer` で示す。ファイルは開かない（FR-013a）。選んだファイルがなければ、出力チャネルに書いて再検査する。Problemsパネル、文書の装飾、通知には出さない（FR-013b、ER-013）
- [X] T023 [US2] `editors/vscode/src/extension.ts` で、CLIが返したルートの下（`**/*`）の作成と削除を監視し、`DEBOUNCE_MS` の後に `unrecorded` だけを再実行する（FR-010、SC-005）。検証は再実行しない。`rebuild` で監視を作り直し、`dispose` で破棄する
- [X] T024 [US2] `bun run typecheck`（`editors/vscode` を含む）と `bun test` を通し、`bun run package:vscode` で `.vsix` を作る。quickstart.md の「5. 拡張機能」の手順1〜8を手で確認する。手順7はUS3の `unrecorded_exclude` を使うので、US3の後に確認する

**Checkpoint**: エディターで一覧が見える

---

## Phase 5: User Story 3 - 管理しないファイルを一覧から外す (Priority: P3)

**Goal**: `adaptrace.yml` の `unrecorded_exclude` で、ファイルを一覧から外す（FR-011、FR-011a）

**Independent Test**: `unrecorded_exclude: [src/]` を書くと `src/` の下が出なくなり、削除すると出ること

### Tests for User Story 3

- [X] T025 [P] [US3] `tests/unrecorded.test.ts` に、US3の受け入れの1〜4のテストを加える。`!` で `.gitignore` の除外を戻せないこと、除外のパターンに合うファイルを文書が指していても結果が変わらないこと、読めないパターンがあっても `stale` は動くこと、読めないパターンで `invalid-config` で断り、何番目のパターンかがメッセージにあること（FR-011a）、`excluded.config` の件数も確かめる

### Implementation for User Story 3

- [X] T026 [US3] `src/analysis/unrecorded.ts` で、`src/core/config.ts` の `unrecorded_exclude` を読み、`.gitignore` の後に、対象の範囲のルートを基準に照合する（research.md のR5、`data-model.md` の `ExcludeRule.base`）。読めないときは `invalid-config` で断る。`excluded.config` を数える。T025を通す

**Checkpoint**: すべてのユーザーストーリーが動く

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: 文書と記録

- [X] T027 [P] `.adaptrace/decisions/adr-133-unrecorded-files.md` にADRを書く。既定のルート（R2）、`.gitignore` の対応範囲（R4）、`unrecorded_exclude`（R5）、新しいコマンドにした理由（R1）。`.adaptrace/decisions/index.md` と `.adaptrace/log.md`（`bun src/cli.ts log`）を更新する
- [X] T028 [P] `docs/spec/schema.md` と英語版に、`adaptrace unrecorded` の判定、`unrecorded_exclude`、`.gitignore` のgitとの違いを書く。`adaptrace.yml` のキーの一覧にも加える
- [X] T029 [P] `README.md` と `README.en.md` のコマンドの一覧と機能の説明に `unrecorded` を加える。`docs/guide/agents.md` と英語版にMCPのツールの一覧があれば `unrecorded_files` を加える
- [X] T030 [P] `AGENTS.md` の「コマンド」の一覧に `bun src/cli.ts unrecorded` を加える
- [X] T031 [P] `CHANGELOG.md` のUnreleasedに、新しいコマンド、MCPのツール、`adaptrace.yml` のキー、`features` の値、拡張機能の表示を書く
- [X] T032 [P] `editors/vscode/` のREADMEかCHANGELOGがあれば、件数の表示を書く
- [X] T033 `docs/STATUS.md` の該当する行を更新する
- [X] T034 `bun src/cli.ts validate .adaptrace` を通す。このリポジトリ自身で `bun src/cli.ts unrecorded .adaptrace` を実行し、`tests/fixtures/` や `examples/` の別のバンドルが丸ごと除かれていること、結果が2秒以内であることを確認する
- [X] T035 quickstart.md の「1」〜「4」を手で実行して確認する

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**：依存なし
- **Foundational（Phase 2）**：Setupの後。すべてのユーザーストーリーの前提
- **US1（Phase 3）**：Foundationalの後
- **US2（Phase 4）**：US1のCLI（T011〜T016）の後。拡張機能はCLIの出力を読むため。T024の手順7の確認はUS3の後
- **US3（Phase 5）**：US1の `src/analysis/unrecorded.ts`（T011）の後。US2とは独立に進められる
- **Polish（Phase 6）**：すべてのユーザーストーリーの後

### Within Each User Story

- テストを先に書き、失敗することを確認してから実装する
- `core/` → `analysis/` → `output.ts`、`features.ts` → `cli/`、`mcp/` の順に書く（原則VII）

### Parallel Opportunities

- T002とT004は別のファイルなので並行できる。T003はT002の後、T005はT003とT004の後
- US1のテスト（T006〜T010）は並行して書ける。T006〜T009は同じファイルなので、並行するなら `describe` ごとに分けてからまとめる
- US2（T018〜T024）とUS3（T025〜T026）は、US1の後に並行できる
- Polishの [P] のタスクは並行できる

## Parallel Example: User Story 1

```text
Task: "T006 tests/unrecorded.test.ts の判定のテスト"
Task: "T010 tests/mcp.test.ts の unrecorded_files のテスト"
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1とPhase 2を終える
2. Phase 3（US1）を終える
3. `tests/fixtures/unrecorded/` とこのリポジトリ自身で、一覧が正しいことを確認する
4. この時点でPRにできる。コードのリポジトリでは一覧が多くなるが、`.gitignore` と隠しファイルの除外で実用になる

### Incremental Delivery

- PRは小さく分ける。積み重ねたPRは作らず、前のPRのマージを待ってから `main` を基準に次を作る
  1. PR 1：Phase 1〜3と、Phase 5（US3）と、関わる文書（T027〜T031、T033〜T035）。US3の除外は、US1の判定の関数（T011）と同時に書いたので、同じPRに含めた（2026-12-20）
  2. PR 2：Phase 4（US2）。拡張機能の表示と、T032
- 各PRの前に、`CLAUDE.md` の「PRの前のレビュー」のとおり、`/code-review high` とGeminiのレビューを行う
