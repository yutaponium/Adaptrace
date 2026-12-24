---

description: "format: 3 への移行と、共通の判定への切り替えのタスク"
---

# Tasks: `format: 3` への移行と、共通の判定への切り替え

**Input**: `specs/004-format3-migration/` の設計文書

**Prerequisites**: plan.md、spec.md、research.md、data-model.md、contracts/

**Tests**: 含める。constitutionの原則Vと、research.mdのR10が求めている

**Organization**: タスクはユーザーストーリーごとにまとめる。PRはストーリーと一致しないので、下の「Incremental Delivery」に対応を書く

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行できる（別のファイルで、終わっていないタスクに依存しない）
- **[Story]**: 対応するユーザーストーリー
- FR、ER、SCは `spec.md`、Rは `research.md` の番号を指す

## Phase 1: Setup

**Purpose**: 切り替える前の動作を、比較の基準として保存する

- [X] T001 `tests/fixtures/migrate-3/ok/` に、移行できる `format: 2` のバンドルを作る。見直し済み、版が違う、項目がない、別の内容のときの項目、廃止した依存先、置き換え済みの決定、人が中止した文書、`Issue` の `state`、独自の `state`、記録のない文書を含める（FR-011、R3）
- [X] T002 `tests/fixtures/migrate-3/ok.before.json` に、T001のバンドルに対する今の `stale`、`impact`、`progress` の出力を保存する。作り方を `tests/fixtures/migrate-3/README.md` に書く（R10の1）

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 動作を変えずに判定を集約し、`format: 3` のキーを読む部品を作る。断るコードだけは、出力が変わる

**⚠️ CRITICAL**: この段階が終わるまで、ユーザーストーリーの作業を始めない

- [X] T003 `.adaptrace/decisions/` に、段階を理由に断るコードを4つに分けるADRを書く（R5）。`.adaptrace/decisions/index.md`、`.adaptrace/log.md`、`docs/STATUS.md` も更新する
- [X] T004 `tests/actions.test.ts` と `tests/refusal.test.ts` に、断る場面ごとのコードと `action` のテストを書く。代わりのコマンドが1つに決まる場面、方法が2つ以上ある場面、手で修正する場面、対処が不要な場面を分ける（FR-028）
- [X] T005 `src/checks/refusal.ts` に `phase-fix-by-hand`、`phase-ask-person`、`phase-nothing-to-do` を加え、`src/checks/actions.ts` の `refuse` の呼び出しを分類し直す。`docs/spec/schema.md` と `docs/spec/schema.en.md` の表も更新する
- [X] T006 `src/records/link.ts` と `src/records/supersede.ts` の `deprecated-document` を、T005のコードに置き換え、`src/checks/refusal.ts` から削除する。`tests/supersede.test.ts` と `CHANGELOG.md` も更新する
- [X] T007 `src/core/lifecycle.ts` に、`status: deprecated` を調べる `isRetired` を作る。`src/analysis/`、`src/backlog/`、`src/llm/`、`src/records/`、`src/checks/`、`src/core/`、`src/cli/commands/`、`src/mcp/tools/` で `frontmatter.status` を直接比べる処理を、この関数に置き換える。既存のテストの期待値は変えない（R4）
- [X] T008 `src/core/version.ts` を作り、`src/core/seen.ts` から `versionOf`、`sameVersion`、`ownOf`、`hasRecord`、`seenKey` を移す。読み込む側のファイルも変更する（R1）
- [X] T009 `src/core/hash.ts` の `contentHash` と、ハッシュの読み取りを、対象のキーと方式の名前を受け取る形にする。`v1` と `v2` の対象はER-006に従い、既定は `v1` のままとする。`tests/hash.test.ts` に、両方の方式の固定値のテストを加える
- [X] T010 [P] `src/core/state.ts` に `isDone` と `outcomeOf` を作り、`tests/state.test.ts` で確認する。`outcomeOf` は、`src/core/lifecycle.ts` の中の同じ処理を移して作り、`lifecycle.ts` からも使う。値は `data-model.md` の「判断の結果.結果」「判断の結果.既定の値」と、ER-005aに従う（FR-014）
- [X] T011 [P] `src/core/finalized.ts` に `finalizedOf` と `withFinalized` を作り、`tests/finalized.test.ts` で確認する。値は `data-model.md` の「移行で書く finalized.by」「移行で書く finalized.at」「移行で書く finalized.supersedes」「移行で書く finalized.migrated」に従う（ER-003、ER-004）
- [X] T012 `src/core/look.ts` に `writeLooks` を作り、`tests/lifecycle.test.ts` で、見直し、作成、編集の3つの場面を確認する。1つの依存先を1行に収め、安全に書けないときは書かない（FR-023、ER-009）

**Checkpoint**: 準備のPR。断るコードのほかは、コマンドの出力が変わらない

---

## Phase 3: User Story 1 - 意味を変えずに、バンドルを新しい形式へ移す (Priority: P1) 🎯 MVP

**Goal**: `format: 2` のバンドルを、効力、置き換え先、見直しの対象を変えずに `format: 3` に移す

**Independent Test**: 移行できるバンドルでは、移行の前後の結果が同じである。断る条件ごとのバンドルでは、ファイルが変わらず、該当する文書がすべて示される

### Rules for User Story 1

- [X] T013 [US1] `.adaptrace/decisions/` に、移行の細則のADRを書く。置き換えの組み合わせごとの扱い、`superseded_by` を書く条件、廃止した依存先の扱い、手での修正と記録の方法、移行の前のバンドルを断る範囲、`format: 3` に入った `v1` の文書の扱い、`format` を1段階ずつ進める方法、`Issue` の `state` を `work_state` に移すことを含める（spec.mdのClarifications、R3、R6、R7）。`index.md`、`log.md`、`docs/STATUS.md` の未確定事項も更新する

### Tests for User Story 1

- [X] T014 [P] [US1] `tests/fixtures/migrate-3/refused/` に、断る条件ごとのバンドルを作る。spec.mdの「置き換えの移し方」の断る6行、記録と違う内容、`state` と移し先の重複、予約するキー、読めない文書、安全に書き換えられない文書を、1つずつ含める（FR-003、FR-012）
- [X] T015 [US1] `tests/migrate-format3.test.ts` に、移行できる場合のテストを書く。T002の保存した結果との比較（`since` の名前が変わるので、文書と依存先の組で比べる）、書いたキーの値、本文が変わらないこと、もう一度実行しても変わらないこと、1000件が10秒以内に終わることを確認する（SC-001、SC-007）
- [X] T016 [US1] `tests/migrate-format3.test.ts` に、断る場合のテストを書く。T014のすべてで、ファイルが変わらず、理由、修正するキー、続けて実行するコマンドが全件示されることを確認する。gitの状態と、gitの外での `--no-git` も確認する（SC-002）
- [X] T017 [US1] `tests/remedy.test.ts` に、T014の各バンドルで案内どおりに対処すると移行できることのテストを加える（SC-006）
- [X] T018 [US1] `tests/migrate-format3.test.ts` に、計画を文書の途中まで書いた状態のテストを加える。書き込みのコマンドの表示は、T031で同じファイルに加える。`adaptrace.yml` は `format: 2` のままで、元に戻す手順が示され、再実行は何も書かずに断ることを確認する（FR-004）

### Implementation for User Story 1

- [X] T019 [US1] `src/records/migration.ts`、`src/records/migrate.ts`、`src/records/backfill.ts` を、`src/records/migrate/index.ts` と `src/records/migrate/format1.ts` に移す。動作は変えない
- [X] T020 [US1] `src/records/migrate/index.ts` で、`format` を1段階ずつ進める。`src/core/config.ts` の `configText` は、書く版を引数で受け取る形にする。`format` がないか `1` のバンドルでは `format: 2` までを書き、次に実行するコマンドを示す。`tests/migrate.test.ts` で確認する（ER-015、R7）
- [X] T021 [US1] `src/records/migrate/format2/` を作り、`src/core/seen.ts` の比較と書き込み、`v1` のハッシュ、`format: 2` の廃止と置き換え先の判定を写す。`scripts/check-deps.ts` に、`src/records/migrate/` の外からの読み込みを断る検査を加え、`tests/check-deps.test.ts` で確認する（R1、ER-015）
- [X] T022 [US1] `src/records/migrate/to3.ts` に、状態と `finalized` の移し方を作る。移し先はER-005、書く条件はER-003に従う。移し先が決まらないものは、`data-model.md` の「移行の計画.confirm」に入れる（FR-008、FR-010、FR-013）
- [X] T023 [US1] `src/records/migrate/to3.ts` に、置き換えの組み合わせの判定と、写しの書き込みを加える。写しの値は `src/core/lifecycle.ts` の `copiesOf` から求める（FR-012）
- [X] T024 [US1] `src/records/migrate/to3.ts` に、`v2` のハッシュと `dependency_versions` の移し方を加える。依存先ごとの扱いはR3に従う（FR-009、FR-011、ER-007、ER-008）
- [X] T025 [US1] `src/records/migrate/verify.ts` に `meaningChanges` を作り、`to3.ts` の計画の最後で呼ぶ。違いがあれば `migration-changes-meaning` で断る。コードは `src/checks/refusal.ts` に加える（R2）
- [X] T026 [US1] `src/records/migrate/to3.ts` に、前提の確認を加える。断る理由は、`data-model.md` の「移行の計画.refused」の形で全件集める。計画の全体は「移行の計画.changes」「移行の計画.config」に従う（FR-002、FR-003）
- [X] T027 [US1] `src/records/migrate/index.ts` と `src/cli/commands/migrate.ts` に、`format: 2` での `--stamp` と `--keep-requests` を加える。`src/mcp/tools/records.ts` の `propose_migrate` にも、`stamp` と `keepRequests` を加える。`src/cli/usage.ts`、`tests/migrate.test.ts`、`tests/mcp-records.test.ts` も更新する（FR-006、`contracts/cli.md` の `migrate`、`contracts/mcp.md`）

**Checkpoint**: 移行の部品のPR。`FORMAT` は `2` のままで、`format: 3` への計画はテストからだけ使う

---

## Phase 4: User Story 2 - 中止、置き換えの影響を、どのコマンドでも同じように知る (Priority: P1)

**Goal**: `FORMAT` を `3` に上げ、照会のコマンドとMCPのツールを共通の判定に切り替える

**Independent Test**: 依存先の版、効力、改定、行き先を1つずつ変え、どのコマンドとツールの結果も共通の判定と一致する

### Tests for User Story 2

- [X] T028 [US2] `tests/switch.test.ts` に、8種類の変化ごとに、`stale`、`impact`、`progress` と対応するMCPのツールの対象と理由が一致するテストを書く（SC-003）
- [X] T029 [US2] `tests/progress.test.ts` に、中止した要件に依存する設計が見直し済みにならないテストを書く。見直しを記録すると対象から外れ、`health` は示し続けることも確認する（SC-004）
- [X] T030 [P] [US2] `tests/older-format.test.ts` に、移行の前のバンドルで、R6の表のとおりに動くか断るかのテストを書く（FR-026）

### Implementation for User Story 2

- [X] T031 [US2] `src/core/config.ts` の `FORMAT` を `3` に上げ、`src/core/hash.ts` の既定を `v2` にする。`src/core/stamps.ts` の `CONTENT_KEYS` にも `amends` を加え、`amends` だけの変更で `generated` が進むことを確認する。`src/core/schema.ts` に、`data-model.md` の「加わるキーと変わるキー.work_state」「加わるキーと変わるキー.decision_state」「加わるキーと変わるキー.decisions」「加わるキーと変わるキー.finalized」「加わるキーと変わるキー.amends」「加わるキーと変わるキー.superseded_by」「加わるキーと変わるキー.amended_by」「加わるキーと変わるキー.content_sha256」「加わるキーと変わるキー.dependency_versions」を加え、「加わるキーと変わるキー.state」を外す。`src/cli/commands/migrate.ts` から `planFormat3` を使い、`from`、`to`、`confirm`、`refused` を出力する。`adaptrace.yml` を最後に書き、途中で失敗したら、書いた文書と、gitかコピーから元に戻す手順を示す。プレビューには、全員の環境とCIをv4.0に上げてから移行するという案内も出す（FR-001、FR-004、FR-005、FR-007）
- [X] T032 [US2] `src/checks/conformance.ts` の `newerFormatRefusal` を、移行の前のバンドルも断る形に変える。`src/cli/shared.ts`、`src/mcp.ts` で使い、`compareWarning` を削除する（FR-026、R6）
- [X] T033 [US2] `src/core/lifecycle.ts` の `isRetired` の中身を `phaseOf` に変える。`readRecordTypes` の一覧（既定はER-001）を渡す。判定できない文書を、各コマンドの結果とは別に返せるようにする（FR-020、FR-035、R4）
- [X] T034 [US2] `src/core/impact.ts` と `src/cli/commands/stale.ts` を `needsReview` と `reviewStateOf` に切り替える。`since`、`to`、`unknown` を出力する（FR-022、`contracts/cli.md`）
- [X] T035 [US2] `src/analysis/progress.ts` と `src/analysis/health.ts` を切り替える。`health` は、依存元が固定でなく、行き先が廃止のときだけ示す
- [X] T036 [US2] `src/analysis/conflicts.ts`、`src/analysis/coverage.ts`、`src/analysis/estimate.ts`、`src/analysis/meeting.ts`、`src/backlog/board.ts`、`src/core/graph.ts`、`src/llm/assess.ts` で、依存先を行き先の文書に読み替える。却下した決定は `coverage` に数えない（FR-020、ER-005c）
- [X] T037 [US2] `src/mcp/tools/read.ts`、`src/mcp/tools/analysis.ts`、`src/mcp/tools/context.ts` の出力を、CLIと同じにする（`contracts/mcp.md`）
- [X] T038 [US2] `tests/fixtures/`、`examples/pmbok/`、各テストの中の `format: 2` のバンドルを移行し、差分を確認する。移行を対象とするテストは `format: 2` のまま残す。`tests/concepts.test.ts` と `docs/spec/schema.md` の「概念とコマンドの対応表」も更新する

**Checkpoint**: 照会のコマンドが、すべて共通の判定を使う

---

## Phase 5: User Story 3 - 作業の進み具合と、判断の状況を分けて管理する (Priority: P2)

**Goal**: 状態を2つのキーで扱い、変更要求の判断を履歴に残す

**Independent Test**: 1件の変更要求に、却下、承認、着手、内容の変更を順に行い、状態、履歴、警告を確認する

### 状態の分割（切り替えのPRに含める）

- [X] T039 [US3] `tests/list.test.ts`、`tests/coverage.test.ts`、`tests/conflicts.test.ts`、`tests/board.test.ts`、`tests/backlog.test.ts` の期待値を、2つのキーに変える。`list --state` が使い方の誤りになるテストも加える
- [X] T040 [US3] `src/analysis/list.ts`、`src/cli/commands/list.ts`、`src/output.ts`、`src/mcp/tools/read.ts` で、`work_state` と `decision_state` による絞り込みと出力を作る。`src/features.ts` に、状態の分割を示す名前を加える（FR-019）
- [X] T041 [US3] `src/analysis/coverage.ts`、`src/analysis/estimate.ts`、`src/analysis/conflicts.ts`、`src/analysis/meeting.ts`、`src/backlog/board.ts`、`src/core/impact.ts` の完了と判断の判定を、`src/core/state.ts` に置き換える（FR-014）
- [X] T042 [US3] `src/backlog/backlog.ts` と `src/cli/commands/sync.ts` で、`work_state` を読み書きする。`backlog` キーは変えない。書く文書の写しは `withCopies` でそろえる（FR-025、FR-030）
- [X] T043 [P] [US3] `src/llm/extract.ts`、`src/records/propose.ts`、`src/cli/commands/new.ts`、`src/checks/recommended.ts` で、`state` の代わりに型に合うキーを使う。`new --set state=` を断る

### 判断の記録（後のPRに含める）

- [X] T044 [US3] `tests/decide.test.ts` に、却下の後の承認、同じ値の再承認、変更要求でない文書、廃止した変更要求、記録のない変更、書き込む前の表示のテストを書く。段階ごとに、`decide` の可否とコードが `judge` と一致することも確認する（FR-015〜FR-017、SC-005）
- [X] T045 [US3] `src/records/decide.ts` に `planDecide` を作る。`judge` を先に呼び、`withCopies` を使う（FR-025）。値は `data-model.md` の「decisions.state」「decisions.by」「decisions.at」「decisions.content」「decisions.agreed_by」「decisions.agreed_at」「decisions.basis」に従う
- [X] T046 [US3] `src/cli/commands/decide.ts` を作り、`src/cli.ts`、`src/cli/usage.ts`、`src/features.ts` に登録する（`contracts/cli.md` の `decide`）
- [X] T047 [US3] `src/mcp/tools/records.ts` に `propose_decide` を加え、`tests/decide.test.ts` で、CLIと同じ案になり、何も書き込まないことを確認する（`contracts/mcp.md`）
- [X] T048 [US3] `tests/model/commands.test.ts` で、モデルの判断の操作を `planDecide` で実行し、結果の段階と見直しの対象をモデルと比べる（R10の4、原則VIII）

**Checkpoint**: 変更要求の承認と実施を、別々に記録できる

---

## Phase 6: User Story 4 - できない操作を、書き込む前に知る (Priority: P2)

**Goal**: 書き込みのコマンドの可否を、共通の操作の判定にそろえ、できる操作の一覧を示す

**Independent Test**: 段階と操作の組み合わせごとにコマンドとツールを実行し、可否が `judge` と一致する

### Tests for User Story 4

- [X] T049 [US4] `tests/commands-agree.test.ts` に、段階と操作のすべての組み合わせで、`review`、`stamp`、`link`、`set` とMCPのツールの可否とコードが `judge` と一致するテストを書く（SC-005）
- [X] T050 [US4] `tests/model/agree.test.ts` で、モデルの `review`、`stamp`、`link`、`set` にあたる操作を実際の計画の関数で実行し、結果の段階と見直しの対象をモデルと比べる（R10の4）

### Implementation for User Story 4

- [X] T051 [US4] `src/records/review.ts` と `src/records/stamp.ts` を切り替える。`judge` を先に呼び、`withCopies` と `writeLooks` を使う。`resource` のファイルが変わっていれば、本文が同じでも `--files --meaning-changed` を受け付ける（FR-021、FR-023、FR-025、ADR-134の6）
- [X] T052 [US4] `src/records/link.ts` と `src/records/first-version.ts` を切り替える。`amends` を扱い、外す依存先の見直していない変化を示し、循環の経路と候補を返す。`judge` を先に呼び、`withCopies` と `writeLooks` を使う（FR-021、FR-024、FR-025、ER-012）
- [X] T053 [US4] `src/records/set.ts`、`src/checks/set-keys.ts`、`src/mcp/tools/propose.ts` を切り替える。`type`、`state`、記録と写しのキー、変更要求の `decision_state` を断る。`judge` を先に呼び、`withCopies` を使う（FR-018、FR-021、FR-025）
- [X] T054 [US4] `src/records/supersede.ts`、`src/cli/commands/supersede.ts`、`src/mcp/tools/records.ts` で、いつも断って代わりの方法を示す。使わなくなった処理とテストは削除する（FR-029）
- [X] T055 [US4] `src/backlog/backlog.ts` の書き込みは、変えるキーごとに `judge` の `set` の判定を先に使う。`src/cli/commands/health.ts` の `--keep` と `--unkeep` は、内容に含めないキーだけを書くので、どの段階でも断らず、写しだけを `withCopies` でそろえる（ADR-134の操作の表）。`tests/commands-agree.test.ts` に2つを加える（FR-021、FR-025）
- [X] T056 [US4] `src/core/seen.ts` を削除し、残っている読み込みを `src/core/version.ts` と `src/core/look.ts` に変える。`tests/dependency-versions.test.ts`、`tests/impact.test.ts`、`tests/lifecycle.test.ts`、`tests/hashed.ts`、`tests/model/bundle.ts` の読み込みも変え、`format: 2` だけのテストは `src/records/migrate/format2/` を対象にする。T051〜T055の後に行う
- [X] T057 [US4] `src/records/show.ts` と `src/cli/commands/show.ts` を作り、`src/mcp/tools/read.ts` の `read_document` も同じ関数を使う。`src/features.ts` にも登録する。`tests/show.test.ts` で、両方の結果が一致し、まだコマンドのない操作が `actions` に出ないことを確認する（FR-027、`contracts/cli.md` の `show`）

**Checkpoint**: どのコマンドも、同じ文書と操作に同じ答えを返す

---

## Phase 7: User Story 5 - 壊れた記録を、検証で見つける (Priority: P2)

**Goal**: 手での編集やマージで生じた誤りを、`validate` が示す

**Independent Test**: 違反を1つだけ含むバンドルごとに、該当する指摘が1件だけ出る

- [X] T058 [US5] `tests/lifecycle-check.test.ts` と `tests/fixtures/lifecycle-check/` に、`contracts/cli.md` の `validate` の表の、`changed-after-approval` と `missing-agreement` を除く全行のテストを書く。却下した文書を `finalized-mismatch` にしないことも確認する
- [X] T059 [US5] `src/checks/lifecycle-check.ts` に、エラーの5行を作り、`src/checks/validate.ts` から呼ぶ。段階は `phaseOf` の結果を使う（FR-031）
- [X] T060 [US5] `tests/model/lifecycle.ts` に、古い方式のハッシュを持つ文書を加える。記録する操作を断り、その文書と、それに依存する文書の関係を判定できないとする。`tests/model/walk.ts`、`tests/model/mutants.ts`、`tests/model/bundle.ts`、`tests/model/agree.test.ts`、`tests/model/README.md` も合わせて変え、`bun test tests/model` のモデルだけの検査が合格することを確認する。実装との照合は、T061で合格させる（原則VIII、IX、R6）
- [X] T061 [US5] `src/core/hash.ts` で `v1` を古い方式と見分け、`src/checks/conformance.ts` で、その文書への記録を `older-hash-method` で断る。コードは `src/checks/refusal.ts` に加える。`src/core/look.ts` と照会のコマンドは、その文書を `unknown` に示す。`tests/migrate-format3.test.ts` で、記録を断ることと `unknown` に示すことを確認する（FR-026、R6）
- [X] T062 [US5] `src/checks/lifecycle-check.ts` に、警告の `copy-mismatch`、`legacy-state`、`older-hash-method`、`decision-state-mismatch` を加える（FR-032）
- [X] T063 [P] [US5] `src/core/spelling.ts` から、`superseded_by` を書き間違いとする警告を外し、`tests/spelling.test.ts` を更新する（FR-034）
- [X] T064 [US5] `src/records/migrate/index.ts` で、`format: 3` のバンドルにある `v1` の文書だけを移せるようにする。`tests/migrate-format3.test.ts` に、マージで入った場合と、記録のない変更がある `v1` の文書を `migrate <文書> --stamp` で記録してから移す場合のテストを加える（ER-014）
- [X] T065 [US5] `src/checks/lifecycle-check.ts` に `changed-after-approval` と、`--strict` の `missing-agreement` を加え、`tests/decide.test.ts` で確認する。条件はR8に従う。T045の後に行い、判断の記録のPRに含める（FR-032、FR-033）

**Checkpoint**: 移行の後に生じた誤りも、検証で見つかる

---

## Phase 8: User Story 6 - 対話しながら移行を終える (Priority: P3)

**Goal**: skillで移行を進め、既存のskill、ガイド、拡張機能を新しい形式に合わせる

**Independent Test**: 人の判断が必要な文書を含む模擬のリポジトリで、skillの試験が合格する

### 切り替えのPRに含める

- [X] T066 [US6] このリポジトリの `.adaptrace/` を `migrate --write` で移行する。移行だけのコミットに分け、本文が変わっていないこと、検証のエラーが0件で終了コードが0であることを確認する（FR-039、SC-008）
- [X] T067 [P] [US6] `editors/vscode/src/report.ts`、`editors/vscode/src/record.ts`、`hooks/adaptrace-check.sh` を、新しいコード、`since` の値、`state` の分割に合わせる。hookは、`older-format` と `no-config` で断られたときに、`migrate` を利用者に案内する。`tests/hook.test.ts` で確認する（FR-037）
- [X] T068 [US6] `tests/skills/` の既存の12のskillの、模擬のリポジトリ、期待する結果、`check.ts` を `format: 3` に移す。`bun test tests/skills.test.ts` が合格することを確認する。skillの手順の変更に伴う期待値は、T072で変える（FR-037）

### skillとガイドのPRに含める

- [ ] T069 [US6] `skills/adaptrace-migrate/SKILL.md` と `docs/skills/adaptrace-migrate.en.md` を書く。前提の確認、プレビューの説明、項目ごとの対話、承認を得た手での修正、移行の後の検証を手順にする。計算と判定は書かない（FR-036）
- [ ] T070 [US6] `tests/skills/adaptrace-migrate/` に、模擬のリポジトリ、期待する結果、`check.ts`、`README.md` を作る
- [ ] T071 [US6] `scripts/skills-shared/` の `common.md`、`common.en.md`、`reference.md` と `docs/skills/reference.en.md` を更新し、`scripts/skills-shared.ts` の対象に `adaptrace-migrate` を加えて実行する
- [X] T072 [US6] `skills/` の既存の12のskillと `docs/skills/` の参考訳から、`state` と、断るようになったコマンドの案内をなくす。`adaptrace-change-decision` は `decide` を使う。手順が変わるskillの `tests/skills/` の期待値も更新する（FR-037）
- [ ] T073 [P] [US6] `docs/guide/` の5つのガイドと英語版、`README.md` と `README.en.md`、`examples/pmbok/README.md` を更新する。`docs/guide/adoption.md` に、v3.xからの移行の手順を書く
- [ ] T074 [US6] skillの試験の対象と回数の案（R11）をメンテナーに示し、確認を得てから `bun tests/skills/run.ts` で実行する。結果は、PRの本文と `tests/skills/adaptrace-migrate/README.md` に書く

**Checkpoint**: 利用者が、skillで移行を最後まで進められる

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: 仕様書の更新と、全体の確認

- [X] T075 `docs/spec/schema.md` と `docs/spec/schema.en.md` を、`format: 3` のキー、移行、見直しの記録、断るときの出力、各コマンドの説明に合わせる。切り替えのPRに含め、`decide` の節は判断の記録のPRで加える（FR-038）
- [X] T076 `CHANGELOG.md` のUnreleasedに、互換性のない変更を書く。T075と同じく、2つのPRに分ける（FR-038）
- [X] T077 `AGENTS.md` の設計原則4の `state`、コマンドの一覧、ディレクトリ構成、用語集、ADRを書き換えない決まりを、ADR-135とADR-136に合わせる。切り替えのPRに含める
- [X] T078 `src/` を `grep` で調べ、`status`、`finalized`、`snapshot`、文書の型から段階や可否を決める処理が、`src/core/lifecycle.ts`、`src/checks/actions.ts`、`src/records/migrate/` のほかにないことを確認する（ER-018）。切り替えのPRに含める
- [ ] T079 `specs/004-format3-migration/quickstart.md` の1〜8を実行し、結果を確認する
- [ ] T080 `docs/STATUS.md` で、機能2の状況と未確定事項を更新する

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**：依存なし。T002は、判定を変える前に行う
- **Foundational（Phase 2）**：Setupの後。T004はT003、T005はT004、T006はT005、T009はT008の後
- **US1（Phase 3）**：Foundationalの後。T013をほかのタスクより先に行う
- **US2（Phase 4）**：US1の後。T031が切り替えの起点になる
- **US3（Phase 5）**：T039〜T043はT031の後。T044〜T048は切り替えのPRのマージの後
- **US4（Phase 6）**：T031とT033の後。US3の判断の記録には依存しない。T056は、T051〜T055の後
- **US5（Phase 7）**：T058〜T064はT031の後。T060、T061、T062、T064は、この順に行う。T065はT045の後
- **US6（Phase 8）**：T066とT068は、切り替えのPRのほかのコードのタスクの後。T069〜T074は、判断の記録のPRのマージの後
- **Polish（Phase 9）**：T075〜T078は対応するPRの中で行う。T079とT080は最後

### Within Each User Story

- テストを先に書き、失敗することを確認してから実装する
- 決まりの不具合が見つかったら、コードを変える前に、ADRとモデルの修正案を示してメンテナーの確認を取る（原則IX）
- `FORMAT` を上げてから切り替えが終わるまで、途中のコミットではテストが通らない。CIが通るのは、PRの単位とする

### Parallel Opportunities

- T010とT011は、別の新しいファイルなので並行できる
- T014は、T013の後にT019と並行できる
- T030は、T028とT029と並行できる
- T043、T063、T067は、同じPRのほかのタスクとファイルが重ならない
- T073は、T069〜T072と並行できる

## Parallel Example: User Story 1

```text
Task: "T014 tests/fixtures/migrate-3/refused/ の断る条件ごとのバンドル"
Task: "T019 src/records/migrate/ への今の処理の移動"
```

## Implementation Strategy

### MVP First

MVPは、US1とUS2を合わせた範囲とする。US1だけでは、移行したバンドルを読むコマンドがない。`v4.0` では途中の版をリリースしないので、MVPは開発中の確認の区切りとして使う。

### Incremental Delivery

積み重ねたPRは作らない。前のPRのマージを待って、`v4.0` を基準に次を作る。

1. PR 1：仕様、計画、タスク（`specs/004-format3-migration/`）
2. PR 2：T001〜T012（準備）
3. PR 3：T013〜T027（移行の部品）
4. PR 4：T028〜T043、T049〜T064、T066〜T068、T075〜T078（切り替え）
5. PR 5：T044〜T048、T065と、T075、T076の `decide` の部分（判断の記録）
6. PR 6：判断に `resource` とSHA-256を記録する（ADR-150。PR 5のレビューで見つかった制限の解消）
7. PR 7：T071の `adaptrace-migrate` を除く部分、T072、T074の既存のskillの分（既存のskill）
8. PR 8：T069、T070、T071とT074の残り、T073、T079、T080（移行のskillとガイド）

T075とT076は、PR 4で印を付けず、PR 5で終えたときに付ける。T071とT074は、PR 8で終えたときに付ける。

実装の各PRの前に、`CLAUDE.md` の「PRの前のレビュー」のとおり、`/code-review high` とGeminiのレビューを行う。
