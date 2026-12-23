---

description: "Task list for the lifecycle core of v4.0"
---

# Tasks: 文書の段階と見直しの判定（v4.0の共通の部品）

**Input**: Design documents from `/specs/003-lifecycle-core/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/functions.md, quickstart.md

**Tests**: 仕様のFR-028、FR-029と、constitutionの原則Vに従い、テストのタスクを含める。

**Organization**: ユーザーストーリーごとにまとめる。フェーズは、優先度ではなく実装の順に並べる。US4の書き込みはほかに依存せず、先に `v4.0` に入れられる。US1の判定はUS2の段階を使うので、US2を先に作る。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行できる（別のファイルで、終わっていないタスクに依存しない）
- **[Story]**: 対応するユーザーストーリー（US1〜US4）

## Path Conventions

- 実装は `src/`、テストは `tests/`、モデルは `tests/model/`
- 判断は `research.md` のR1〜R8、関数の役割は `contracts/functions.md`、値の形は `data-model.md` を参照する
- 層の向き（原則VII）：`core/` → `checks/` → `backlog/` → `cli/`。`src/` から `tests/model/` を読まない

## Phase 1: Setup

**Purpose**: 変更の前の状態を確認する

- [X] T001 `v4.0` から作業ブランチを作り、変更の前に `bun test`、`bun run lint`、`bun run typecheck`、`bun src/cli.ts validate .adaptrace --strict` が合格することを確認する（`specs/003-lifecycle-core/quickstart.md` の5）

---

## Phase 2: Foundational

**Purpose**: すべてのユーザーストーリーの前提

この機能には、全体に共通する前提のタスクはない。US1とUS3の前提は、US2（Phase 4）で作る。

---

## Phase 3: User Story 4 - 書き込みが途中で止まっても、文書が壊れない (Priority: P3)

**Goal**: 既存のファイルの上書きを、途中の内容が残らない方式に変える

**Independent Test**: 書き込みを失敗させても元の内容が残る。既存のテストが、変更なしに合格する

この機能のシナリオ2と3（写しを書く前に止まる場合）は、段階の判定を使うので、Phase 4のT012とT016で確認する。

### Tests for User Story 4

- [X] T002 [US4] `tests/write-file.test.ts` に `replaceFile` のテストを書く。内容が置き換わる、失敗したら元の内容が残り一時ファイルが残らない、権限が保たれる、シンボリックリンクのリンク先が置き換わる、ファイルがなければエラーになる（R5）

### Implementation for User Story 4

- [X] T003 [US4] `src/core/write-file.ts` に `replaceFile` を作る。一時ファイルの名前、`fsync`、権限、リンクの扱いはR5に従う（FR-023）
- [X] T004 [US4] `src/cli/shared.ts` の `writeChanges` の上書きを `replaceFile` に変える。`changedSince` の確認、書く順序、`written` と `writeError` の形は変えない（FR-024、FR-027、ER-018）
- [X] T005 [P] [US4] `src/cli/commands/log.ts`、`src/cli/commands/config.ts`、`src/cli/commands/index.ts` の上書きを `replaceFile` に変える。`index.ts` は、失敗したときに元に戻す処理も変える
- [X] T006 [P] [US4] `src/backlog/backlog.ts` の `applySync` で、既存のファイルの上書きを `replaceFile` に変える。新しいファイルの作成は今の方法のままとする
- [X] T007 [US4] `tests/write-file.test.ts` に、複数の文書を書くコマンドが、渡された順に書くことと、途中で失敗したらそこで止まり、書けなかった文書が元の内容のままで、`writeError` に理由が出ることの確認を加える
- [X] T008 [US4] `src/` に、既存のファイルを直接上書きする箇所が残っていないことを `grep` で確認し、`docs/spec/schema.md` と `docs/spec/schema.en.md` の書き込みの節、`CHANGELOG.md` のUnreleasedに、上書きの方式と変わる動作（ディレクトリの権限、ハードリンク）を書く

**Checkpoint**: 1つ目の実装のPR（安全な書き込み）

---

## Phase 4: User Story 2 - 文書の段階と、廃止の理由が1つに決まる (Priority: P1)

**Goal**: 段階、廃止の理由、効力、行き先を、1つの場所で求める

**Independent Test**: `docs/spec/lifecycle.md` のすべての状態と、22件のユースケースで、段階と廃止の理由がモデルと一致する

### Tests for User Story 2

- [X] T009 [P] [US2] `tests/model/usecases.test.ts` のユースケースの手順を `tests/model/usecases.ts` に分け、照合のテストからも使えるようにする。手順と期待する結果は変えない
- [X] T010 [P] [US2] `tests/model/walk.ts` の `walk` と `run` に、1手ごとの状態を受け取る関数を渡せるようにする。渡さないときの動作は変えない
- [X] T011 [US2] `tests/model/bundle.ts` に、モデルの状態を文書のバンドルに変換する関数を作る。型の対応と、`seen` を持ち越す方法はR6に従う
- [X] T012 [US2] `tests/model/agree.test.ts` に、段階、廃止の理由、行き先の照合を書く。T009の22件と、T010の無作為な操作の並び1000通り以上で、最初の書き込みの後で止まった状態も比べる（FR-028、SC-003、SC-004、SC-006）
- [X] T013 [P] [US2] `tests/lifecycle.test.ts` に、モデルが作らない状態のテストを書く。置き換えと改定の輪、2つの文書による置き換え、`finalized` の形の誤り、更新中の文書に手で書いた `supersedes` と `amends`、`record_types` と `decision_states` の変更と誤り、却下した文書の見分け方（ER-012a）（spec.mdのEdge Cases、R8）

### Implementation for User Story 2

- [X] T014 [P] [US2] `src/core/config.ts` に `readRecordTypes` を加える。既定の一覧はER-003、読めないときの扱いは `data-model.md` の「設定.record_types」に従う。`parseConfig` と `FORMAT` は変えない。`decision_states` を読む `readDecisionStates` も加える。形は `data-model.md` の「設定.decision_states」に従う
- [X] T015 [US2] `src/core/lifecycle.ts` に `lifecycleOf`、`phaseOf`、`standingOf`、`destinationOf`、`amendedBy` と、パスを比べる関数を作る。値と調べる順は `data-model.md` の「段階.phase」「段階.reason」「段階.class」「段階.version」「見え方.standing」「見え方.to」に従う（FR-005〜FR-009、FR-016、FR-018b、ER-001〜ER-004、ER-011〜ER-012a）。`src/core/schema.ts` の `DEPENDENCY_KEYS` は変えない（R2）
- [X] T016 [US2] `src/core/lifecycle.ts` に `copiesOf` と `withCopies` を作り、`tests/lifecycle.test.ts` で、写しがない、残っている、値が違う場合の違いと、写しの有無で段階が変わらないことを確認する（FR-025、FR-026）。`withCopies` は、写しだけが変わり、本文とほかのキーが変わらないことも確認する

**Checkpoint**: 段階と行き先が、モデルと一致する

---

## Phase 5: User Story 1 - 依存先の中止、置き換え、改定を見落とさない (Priority: P1) 🎯 MVP

**Goal**: 依存先の見え方を求め、前に見た見え方と比べて、見直しの対象と理由を返す

**Independent Test**: 依存先の8種類の変化のどれでも依存元が見直しの対象になり、見直しを記録した後は対象にならない

### ADRとモデル（原則VIII、IX）

- [X] T017 [US1] `.adaptrace/decisions/` に、ADR-088の「版のない依存先とは比べない」を版だけに限るADRを作る。番号は、作るときの次の番号とする。`.adaptrace/decisions/index.md`、`.adaptrace/log.md`、`docs/STATUS.md` も更新する（ER-016）
- [X] T018 [US1] `tests/model/lifecycle.ts` に、版のない文書と、その比較（FR-018a）を加える。`tests/model/walk.ts` の操作と検査、`tests/model/mutants.ts`、`tests/model/bundle.ts`、`tests/model/README.md` も合わせて変え、`bun test tests/model` が合格することを確認する

### Tests for User Story 1

- [X] T019 [US1] `tests/lifecycle.test.ts` に、8種類の変化（意味の変更、中止、再開、却下、確定の取り消し、改定、改定の取り消し、置き換え）のテストを書く。対象になること、`since` の値、記録した後に対象にならないことを確認する（SC-001、SC-002）
- [X] T020 [US1] `tests/lifecycle.test.ts` に、見え方に含めない変化（ER-013a）、改定の改定、版のない依存先（FR-018a）、判定できない依存先（R8）、間接の依存元（FR-022）のテストを書く。文書を読み込む順番を変えても結果が同じであること、判定の前後で文書が変わらないことも確認する（FR-003、FR-004）。見直していない変化のある依存先を外す前に、その変化が分かり、外した後は対象にならないこと（FR-021）と、ハッシュが数字だけの値と指数の形の値でも読み戻せることも確認する
- [X] T021 [US1] `tests/model/agree.test.ts` に、見直しの対象の依存先の照合を加える。変換した状態を1か所変えると、照合が違いを見つけることも確認する（R6）

### Implementation for User Story 1

- [X] T022 [US1] `src/core/look.ts` に `lookOf` を作る。値は `data-model.md` の「見え方.version」「見え方.standing」「見え方.amended」「見え方.to」に従う（FR-017、ER-013、ER-013a）
- [X] T023 [US1] `src/core/look.ts` に `entryOf` と、新しい形の項目の読み取りを作る。形は `data-model.md` の「前に見た見え方.by」「前に見た見え方.at」「前に見た見え方.verified」「前に見た見え方.standing」「前に見た見え方.to」「前に見た見え方.amended」「前に見た見え方.of」に従う（FR-020）。`src/core/seen.ts` は変えず、`versionOf`、`ownOf`、`sameVersion` を使う（R3）
- [X] T024 [US1] `src/core/look.ts` に `reviewStateOf` を作る。結果は `data-model.md` の「比較の結果.since」に従う。外す依存先の、見直していない変化も、この結果から分かるようにする（FR-018、FR-018a、FR-019、FR-021）
- [X] T025 [US1] `src/core/look.ts` に `needsReview` を作る。改定した文書からは、`amends` をさかのぼって元の文書の依存元へたどる（FR-022、ER-017）
- [X] T026 [US1] `tests/lifecycle.test.ts` に、1000件の文書で、全文書の段階と見直しの対象が2秒以内に求まることの確認を加える（SC-007）

**Checkpoint**: 2つ目の実装のPR（段階、行き先、見え方）

---

## Phase 6: User Story 3 - できない操作の理由と、代わりの方法が分かる (Priority: P2)

**Goal**: 文書と操作から可否を返し、できないときは理由と次の手順を返す

**Independent Test**: ADR-134の表の全行と一致し、断る組み合わせのすべてに理由と次の手順がある

### Tests for User Story 3

- [X] T027 [US3] `tests/actions.test.ts` に、ADR-134の表の全行と4つの段階の組み合わせを、表の形のテストで書く。ER-006〜ER-008、ER-010、ER-010aの条件も、条件ごとに確認する（FR-029、R7）
- [X] T028 [US3] `tests/actions.test.ts` に、次の確認を書く。`actionsOf` と内容を渡さない `judge` が一致する、断る結果のすべてに理由と次の手順がある、循環の経路が最も短く、外せる依存関係だけが候補に出る、循環の中の依存関係を外すことは循環を理由に断られない（FR-011、FR-012、FR-015、SC-005）
- [X] T029 [US3] `tests/model/agree.test.ts` に、クラスと状態ごとの可否と `tests/model/transitions.ts` の表の照合、循環の照合を加える。モデルが断り、ADR-134が条件付きで認める操作（固定した文書への根拠の補足）は、理由を書いて照合から除く

### Implementation for User Story 3

- [X] T030 [US3] `src/checks/refusal.ts` に `phase-not-allowed` と `dependency-cycle` を加え、`docs/spec/schema.md` と `docs/spec/schema.en.md` の断る理由の表にも加える（R4）
- [X] T031 [US3] `src/checks/actions.ts` に、段階と状態だけで決まる `judge` と `actionsOf` を作る。操作の一覧は `contracts/functions.md`、結果は `data-model.md` の「操作の判定.verdict」「操作の判定.conditions」「操作の判定.refusal」「操作の判定.phase」「操作の判定.reason」に従う（FR-010〜FR-014、ER-005、ER-009〜ER-010a）
- [X] T032 [US3] `src/checks/actions.ts` の `judge` に、操作の内容で決まる条件を加える。根拠の補足、ファイルの記録、フロントマターだけの `stamp`、`set` のキー、`type` の変更、変更要求の `decision_state`、同じディレクトリの中の `move`（ER-005〜ER-010a）
- [X] T033 [US3] `src/checks/actions.ts` に、依存関係の追加と再開での循環の判定を加える。経路は `data-model.md` の「操作の判定.cycle」に従う（FR-015、ER-014）

**Checkpoint**: 3つ目の実装のPR（できる操作）

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: 機能の全体の確認

- [X] T034 [P] `tests/model/README.md` に、`bundle.ts`、`agree.test.ts`、`usecases.ts` の説明を加える
- [X] T035 [P] `docs/STATUS.md` で、機能1の状況を更新し、未確定事項の「循環している経路と、外す依存関係の候補を示す方法（機能1）」を決定済みにする
- [X] T036 `specs/003-lifecycle-core/quickstart.md` の1〜5を実行し、結果を確認する。`core/` と `checks/` の新しいファイルのほかに、`finalized`、`snapshot`、`amends` を読む判定がないことを `grep` で確認する（FR-001）。照会のコマンドとMCPのツールの出力が変わっていないことも、既存のテストで確認する（FR-002）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**：依存なし
- **US4（Phase 3）**：Setupの後。ほかのユーザーストーリーに依存しない
- **US2（Phase 4）**：Setupの後。コードはUS4に依存しないが、PRを順に作るので、US4のPRのマージの後に始める
- **US1（Phase 5）**：US2の `src/core/lifecycle.ts`（T015）の後。T017とT018を、テストと実装より先に行う
- **US3（Phase 6）**：US2の `src/core/lifecycle.ts`（T015）の後。US1には依存しない
- **Polish（Phase 7）**：T034はUS1の後、T035とT036はUS3の後

### Within Each User Story

- テストを先に書き、失敗することを確認してから実装する
- 照合で決まりの不具合が見つかったら、コードを変える前に、ADRとモデルの修正案を示してメンテナーの確認を取る（原則IX）

### Parallel Opportunities

- T005とT006は、T003の後に並行できる
- T009、T010、T013、T014は別のファイルなので並行できる。T011はT010の後、T012はT009〜T011の後
- `tests/lifecycle.test.ts` のT019、T020、T026と、`src/core/look.ts` のT022〜T025は、同じファイルなので順に行う

## Parallel Example: User Story 2

```text
Task: "T009 tests/model/usecases.ts への手順の分離"
Task: "T010 tests/model/walk.ts の1手ごとの関数"
Task: "T014 src/core/config.ts の readRecordTypes"
```

## Implementation Strategy

### MVP First

価値の中心はUS1である。US1はUS2の段階を使うので、MVPはUS2とUS1を合わせた範囲（Phase 4と5）とする。

### Incremental Delivery

積み重ねたPRは作らない。前のPRのマージを待って、`v4.0` を基準に次を作る。

1. PR 1：仕様、計画、タスク（`specs/003-lifecycle-core/`）
2. PR 2：T001〜T008（US4、安全な書き込み）
3. PR 3：T009〜T026とT034（US2とUS1、段階と見え方）
4. PR 4：T027〜T033、T035、T036（US3、できる操作）

実装の各PRの前に、`CLAUDE.md` の「PRの前のレビュー」のとおり、`/code-review high` とGeminiのレビューを行う。
