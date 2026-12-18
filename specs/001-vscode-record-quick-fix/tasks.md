---

description: "Task list for the record Quick Fix of the VS Code extension"
---

# Tasks: VS Codeの拡張機能の記録のQuick Fix

**Input**: Design documents from `/specs/001-vscode-record-quick-fix/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/cli.md, quickstart.md

**Tests**: constitutionの原則V（新しい機能にはテストを追加する）に従い、テストのタスクを含める。

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- CLI：`src/`、テストは `tests/`（`tests/fixtures/` のバンドルを使う）
- 拡張機能：`editors/vscode/src/`、テストは `tests/vscode/`
- 研究の結論は `research.md` のR1〜R7、CLIの入出力は `contracts/cli.md` を参照する

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 拡張機能の設定とコマンドの登録

- [X] T001 `editors/vscode/package.json` に設定 `adaptrace.actor`（文字列、既定は空、`scope: machine`）と、Quick Fixから呼ぶコマンド `adaptrace.record` を加える（research.md のR6）

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: CLIの追加（R1、R2）と、拡張機能がそれを読む部分。すべてのユーザーストーリーの前提

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T002 ADR-130「VS Codeの拡張機能の記録のQuick Fixのために、CLIに記録できるコマンドと内容の確認を加える」を `adaptrace new` で `.adaptrace/decisions/adr-130-record-quick-fix.md` に作る。research.md のR1、R2、R4、R6の決定と理由、採らなかった案を書き、ADR-125とADR-129に依存させる。`.adaptrace/decisions/index.md`、`.adaptrace/log.md`、`docs/STATUS.md` を更新する（constitutionのGovernance）

### Tests for Foundational

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T003 [P] `validate --format json` の `records` のテストを `tests/hash.test.ts` に加える。`stale-generated` は本文だけ・フロントマターだけ・両方の3通りで、本文だけなら `["review", "stamp"]`、フロントマターを含むなら `["stamp"]` になること。記録のない `missing-generated` は `["stamp"]`、移行していないバンドルでは付かないこと（contracts/cli.md の validate）
- [X] T004 [P] `review` の `fileSha256` と `--expect-sha256` のテストを `tests/review.test.ts` に加える。値が一致すれば書き、違えば `changed-after-read` で断り、文書を変えないこと（contracts/cli.md の review）
- [X] T005 [P] `stamp` の `changes[].fileSha256` と `--expect-sha256` のテストを `tests/review.test.ts` に加える（`review` のテストと同じ準備を使うため）。文書を2つ渡したときは `--expect-sha256` を使い方の誤りとして断ること（contracts/cli.md の stamp）
- [X] T006 [P] `info --format json` の `features` に `issue-records` と `expect-sha256` があることのテストを `tests/info.test.ts` に加える

### Implementation for Foundational

- [X] T007 `src/validate.ts` の `Issue` に `records?: string[]` を加え、`src/drift.ts` の `driftIssues` と `missingDateIssues` で、記録できるときだけ `records` を付ける。`stale-generated` では、`hashDrift` の変わった側で `records` を決める（フロントマターが変わったなら `review` を含めない）。判定は、今の `isToRecord`・`isAdded` が文言で見ている条件（`staleAdvice` と `bundleAdvice`・`formAdviceOf` が null）と同じにする（research.md のR1）
- [X] T008 `src/review.ts` と `src/cli/commands/review.ts` に、読んだファイルのSHA-256の出力（`fileSha256`）と `--expect-sha256` を加える。断るときは既存の `changed-after-read` の refusal を使う（`src/write-check.ts`、research.md のR2）
- [X] T009 `src/stamp.ts` と `src/cli/commands/stamp.ts` に、T008と同じ `fileSha256` と `--expect-sha256` を加える。文書が1つのときだけ受け付ける
- [X] T010 [P] `src/cli/usage.ts` に `--expect-sha256` の説明を加え、`src/features.ts` に `issue-records` と `expect-sha256` を加える
- [X] T011 [P] `editors/vscode/src/report.ts` の `Issue` と `parseIssues` で `records` を読み（data-model.md の `RecordTarget.records`）、`markOf` を `records` で判定する。`records` がない古いCLIの出力では、今の文言の判定を使う。テストを `tests/vscode/report.test.ts` に加える
- [X] T012 [P] `editors/vscode/src/record.ts` を新しく作り、`info --format json` の `features` から、Quick Fixを使えるかを判定する関数を置く（research.md のR3）。テストを `tests/vscode/record.test.ts` に作る
- [X] T013 `editors/vscode/src/extension.ts` の `BundleChecker` で、検査の初回と `rebuild` のときに `info --format json` を実行し、Quick Fixを使えるかを持つ。使えないときは、出力チャンネルに理由を1回だけ書く（research.md のR3）。T018のCode Actionは、この値が真のときだけQuick Fixを出す

**Checkpoint**: CLIの追加と読み取りの準備ができた。`bun test` が通る

---

## Phase 3: User Story 1 - 手で書き換えた文書を、その場で記録する (Priority: P1) 🎯 MVP

**Goal**: `E` の文書を、Quick Fixから見直しか見直しでない変更として、プレビューを承認して記録できる

**Independent Test**: quickstart.md のシナリオ1、2、4、5、7、8

### Tests for User Story 1

- [X] T014 [P] [US1] 選択から引数への対応のテストを `tests/vscode/record.test.ts` に加える。R4の4つの対応と、R5の依頼の選択（すべて、一部、なし）、`because` のない依頼は一部の選択に含められないこと（data-model.md の `RecordChoice.mode`、`RecordChoice.settle`、`ReviewRequest.because`）
- [X] T015 [P] [US1] プレビューの読み取りのテストを `tests/vscode/record.test.ts` に加える。`review` と `stamp` の `--format json` から `diff`、`record`、`settled`、`fileSha256` を読むこと（data-model.md の `RecordPreview.fileSha256`）

### Implementation for User Story 1

- [X] T016 [US1] `editors/vscode/src/record.ts` に、`stale --format json` の `review-requested` から依頼の一覧を作る関数（data-model.md の `ReviewRequest.by`、`ReviewRequest.at`、`ReviewRequest.because`）と、選択から `review` か `stamp` の引数を作る関数（research.md のR4、R5）を加える。選択は data-model.md の `RecordChoice.mode` と `RecordChoice.settle` で表す
- [X] T017 [US1] `editors/vscode/src/record.ts` に、プレビューの出力を読む関数を加える（contracts/cli.md の review と stamp）。data-model.md の `RecordPreview.command`、`RecordPreview.args`、`RecordPreview.diff`、`RecordPreview.record`、`RecordPreview.settled`、`RecordPreview.fileSha256` を作る
- [X] T018 [US1] `editors/vscode/src/extension.ts` に Code Action の提供を加える。`records` のある `E` の指摘にだけ、Quick Fix「Record the change」を出す（data-model.md の `RecordTarget.kind`、`RecordTarget.records`）
- [X] T019 [US1] `editors/vscode/src/extension.ts` の `adaptrace.record` で、記録する人の確認（未設定なら設定を開くボタン）と、保存していない変更の確認（保存して続けるか中止）を行う（FR-006、FR-008）
- [X] T020 [US1] `editors/vscode/src/extension.ts` で、記録の種類のQuickPickと、依頼の複数選択のQuickPickを出す（R4、R5）。選択肢の説明は skill「adaptrace-review」の基準とそろえ、「意味が変わった」には、済ませる依頼がなければ内容の変更の記録になることを書く（FR-012）。フロントマターが変わった文書（`records` に `review` がない）では「見直しでない変更」だけを出し、見直しにはフロントマターの変更を先に扱う必要があると説明する
- [X] T021 [US1] `editors/vscode/src/extension.ts` で、プレビュー（`--write` なし）を実行し、`diff` を読み取り専用の文書で開き、モーダルで承認を求める。承認したら、data-model.md の `RecordPreview.args` に `--write` と、`RecordPreview.fileSha256` を値にした `--expect-sha256` を加えて実行する（R2、R7）
- [X] T022 [US1] 書き込みの後に、そのバンドルの検査を予約し、表示が更新されることを確かめる（FR-010）。今のファイルの監視で足りなければ、`editors/vscode/src/extension.ts` から `schedule` を呼ぶ

**Checkpoint**: User Story 1 が単独で動き、quickstart.md のシナリオ1、2、4、5、7、8を満たす

---

## Phase 4: User Story 2 - 手で追加した文書を、その場で記録する (Priority: P2)

**Goal**: `N` の文書を、選択肢なしに `stamp` で記録できる

**Independent Test**: quickstart.md のシナリオ3

### Tests for User Story 2

- [ ] T023 [P] [US2] `N`（`records` が `["stamp"]`）では、選択肢を出さずに `stamp` の引数になることのテストを `tests/vscode/record.test.ts` に加える（data-model.md の `RecordTarget.kind`）

### Implementation for User Story 2

- [ ] T024 [US2] `editors/vscode/src/extension.ts` の Code Action を `N` の指摘にも出し、`adaptrace.record` で種類の選択を省く（FR-003）

**Checkpoint**: User Story 1 と 2 がどちらも単独で動く

---

## Phase 5: User Story 3 - 記録できない理由が分かる (Priority: P3)

**Goal**: 断られたときに、理由をCLIの文言のまま示し、文書を変えない

**Independent Test**: quickstart.md のシナリオ6

### Tests for User Story 3

- [ ] T025 [P] [US3] `refused` の `message` を取り出すこと（プレビューと書き込みの両方）のテストを `tests/vscode/record.test.ts` に加える

### Implementation for User Story 3

- [ ] T026 [US3] `editors/vscode/src/extension.ts` で、プレビューと書き込みの `refused` を、エラーの通知にCLIの `message` のまま表示し、操作を中止する（FR-009）。拡張機能の側で文言を作らない

**Checkpoint**: すべてのユーザーストーリーが単独で動く

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: ドキュメント、確認

- [X] T027 [P] `docs/spec/schema.md` と `docs/spec/schema.en.md` に、`validate` の `records`、`review` と `stamp` の `fileSha256` と `--expect-sha256` を書く
- [X] T028 [P] `README.md` と `README.en.md` の「VS Codeの拡張機能（試作）」に、Quick Fixと設定 `adaptrace.actor` を書く
- [X] T029 [P] `CHANGELOG.md` の Unreleased に、CLIの出力とオプションの追加と、拡張機能のQuick Fixを書く
- [X] T030 `docs/STATUS.md` の、VS Codeの拡張機能の次の版の行を更新する
- [X] T031 `bun run lint`、`bun run typecheck`、`bun test`、`bun src/cli.ts validate .adaptrace` を実行し、通ることを確かめる
- [ ] T032 quickstart.md のシナリオ1〜9を、VS Codeの上で確かめる。結果をPRの本文に書く

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**：依存なし
- **Foundational (Phase 2)**：Setupの後。すべてのユーザーストーリーの前提
- **User Story 1 (Phase 3)**：Foundationalの後
- **User Story 2 (Phase 4)**：Foundationalの後。T018（Code Actionの提供）とT019〜T021（記録の流れ）を使うので、実装はUS1の後にする
- **User Story 3 (Phase 5)**：Foundationalの後。T021（プレビューと書き込み）を使うので、実装はUS1の後にする
- **Polish (Phase 6)**：すべてのユーザーストーリーの後

### Within Each Phase

- テストを先に書き、失敗することを確かめてから実装する
- CLI（T007〜T010）を、拡張機能の読み取り（T011、T012）より先にする。T011とT012のテストは、CLIの出力の形だけに依存するので、並行してよい
- T008とT009は、共通の関数を作るなら順番に行う

### Parallel Opportunities

- T003〜T006は、ファイルが別なので並行できる
- T010、T011、T012は、ファイルが別なので並行できる
- 各ユーザーストーリーのテスト（T014とT015、T023、T025）は、同じ `tests/vscode/record.test.ts` に書くので、並行しない
- T027〜T029は並行できる

## Parallel Example: Foundational

```bash
# CLIのテストを並行して書く
Task: "T003 validate の records のテスト（tests/hash.test.ts）"
Task: "T004 review の fileSha256 と --expect-sha256 のテスト（tests/review.test.ts）"
Task: "T005 stamp の fileSha256 と --expect-sha256 のテスト（tests/review.test.ts）"
Task: "T006 info の features のテスト（tests/info.test.ts）"
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1とPhase 2を終える
2. Phase 3（User Story 1）を終える
3. quickstart.md のシナリオ1、2、4、5、7、8で確かめる
4. ここで1つ目のPRにしてよい。CLIの追加と `E` の記録が、単独で価値を持つ

### Incremental Delivery

1. Setup + Foundational → CLIの追加
2. User Story 1 → `E` の記録（MVP）
3. User Story 2 → `N` の記録
4. User Story 3 → 断られたときの表示
5. Polish → ドキュメントと確認

## Notes

- PRの前のレビューは、`CLAUDE.md` の「PRの前のレビュー」に従う（constitutionのGovernance）
- 判断の理由は、research.md だけでなくADR-130にも書く（Phase 2の先頭のタスク。ADR-129、constitutionのGovernance）
