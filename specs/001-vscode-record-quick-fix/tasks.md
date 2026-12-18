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

- [ ] T001 `editors/vscode/package.json` に設定 `adaptrace.actor`（文字列、既定は空、`scope: machine`）と、Quick Fixから呼ぶコマンド `adaptrace.record` を加える（research.md のR6）

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: CLIの追加（R1、R2）と、拡張機能がそれを読む部分。すべてのユーザーストーリーの前提

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Tests for Foundational

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [ ] T002 [P] `validate --format json` の `records` のテストを `tests/hash.test.ts` に加える。`stale-generated` は `["review", "stamp"]`、記録のない `missing-generated` は `["stamp"]`、移行していないバンドルでは付かないこと（contracts/cli.md の validate）
- [ ] T003 [P] `review` の `fileSha256` と `--expect-sha256` のテストを `tests/review.test.ts` に加える。値が一致すれば書き、違えば `changed-after-read` で断り、文書を変えないこと（contracts/cli.md の review）
- [ ] T004 [P] `stamp` の `changes[].fileSha256` と `--expect-sha256` のテストを `tests/stamps.test.ts` に加える。文書を2つ渡したときは `--expect-sha256` を使い方の誤りとして断ること（contracts/cli.md の stamp）
- [ ] T005 [P] `info --format json` の `features` に `issue-records` と `expect-sha256` があることのテストを `tests/info.test.ts` に加える

### Implementation for Foundational

- [ ] T006 `src/validate.ts` の `Issue` に `records?: string[]` を加え、`src/drift.ts` の `driftIssues` と `missingDateIssues` で、記録できるときだけ `records` を付ける。判定は、今の `isToRecord`・`isAdded` が文言で見ている条件（`staleAdvice` と `bundleAdvice`・`formAdviceOf` が null）と同じにする（research.md のR1）
- [ ] T007 `src/review.ts` と `src/cli/commands/review.ts` に、読んだファイルのSHA-256の出力（`fileSha256`）と `--expect-sha256` を加える。断るときは既存の `changed-after-read` の refusal を使う（`src/write-check.ts`、research.md のR2）
- [ ] T008 `src/stamp.ts` と `src/cli/commands/stamp.ts` に、T007と同じ `fileSha256` と `--expect-sha256` を加える。文書が1つのときだけ受け付ける
- [ ] T009 [P] `src/cli/usage.ts` に `--expect-sha256` の説明を加え、`src/features.ts` に `issue-records` と `expect-sha256` を加える
- [ ] T010 [P] `editors/vscode/src/report.ts` の `Issue` と `parseIssues` で `records` を読み（data-model.md の `RecordTarget.records`）、`markOf` を `records` で判定する。`records` がない古いCLIの出力では、今の文言の判定を使う。テストを `tests/vscode/report.test.ts` に加える
- [ ] T011 [P] `editors/vscode/src/record.ts` を新しく作り、`info --format json` の `features` から、Quick Fixを使えるかを判定する関数を置く（research.md のR3）。テストを `tests/vscode/record.test.ts` に作る

**Checkpoint**: CLIの追加と読み取りの準備ができた。`bun test` が通る

---

## Phase 3: User Story 1 - 手で書き換えた文書を、その場で記録する (Priority: P1) 🎯 MVP

**Goal**: `E` の文書を、Quick Fixから見直しか見直しでない変更として、プレビューを承認して記録できる

**Independent Test**: quickstart.md のシナリオ1、2、4、5、7、8

### Tests for User Story 1

- [ ] T012 [P] [US1] 選択から引数への対応のテストを `tests/vscode/record.test.ts` に加える。R4の4つの対応と、R5の依頼の選択（すべて、一部、なし）、`because` のない依頼は一部の選択に含められないこと（data-model.md の `RecordChoice.mode`、`RecordChoice.settle`、`ReviewRequest.because`）
- [ ] T013 [P] [US1] プレビューの読み取りのテストを `tests/vscode/record.test.ts` に加える。`review` と `stamp` の `--format json` から `diff`、`record`、`settled`、`fileSha256` を読むこと（data-model.md の `RecordPreview.fileSha256`）

### Implementation for User Story 1

- [ ] T014 [US1] `editors/vscode/src/record.ts` に、`stale --format json` の `review-requested` から依頼の一覧を作る関数（data-model.md の `ReviewRequest.by`、`ReviewRequest.at`、`ReviewRequest.because`）と、選択から `review` か `stamp` の引数を作る関数（research.md のR4、R5）を加える
- [ ] T015 [US1] `editors/vscode/src/record.ts` に、プレビューの出力を読む関数を加える（contracts/cli.md の review と stamp）
- [ ] T016 [US1] `editors/vscode/src/extension.ts` に Code Action の提供を加える。`records` のある `E` の指摘にだけ、Quick Fix「Record the change」を出す（data-model.md の `RecordTarget.kind`、`RecordTarget.records`）
- [ ] T017 [US1] `editors/vscode/src/extension.ts` の `adaptrace.record` で、記録する人の確認（未設定なら設定を開くボタン）と、保存していない変更の確認（保存して続けるか中止）を行う（FR-006、FR-008）
- [ ] T018 [US1] `editors/vscode/src/extension.ts` で、記録の種類のQuickPickと、依頼の複数選択のQuickPickを出す（R4、R5）
- [ ] T019 [US1] `editors/vscode/src/extension.ts` で、プレビュー（`--write` なし）を実行し、`diff` を読み取り専用の文書で開き、モーダルで承認を求める。承認したら `--expect-sha256` を付けて `--write` で実行する（R2、R7）
- [ ] T020 [US1] 書き込みの後に、そのバンドルの検査を予約し、表示が更新されることを確かめる（FR-010）。今のファイルの監視で足りなければ、`editors/vscode/src/extension.ts` から `schedule` を呼ぶ

**Checkpoint**: User Story 1 が単独で動き、quickstart.md のシナリオ1、2、4、5、7、8を満たす

---

## Phase 4: User Story 2 - 手で追加した文書を、その場で記録する (Priority: P2)

**Goal**: `N` の文書を、選択肢なしに `stamp` で記録できる

**Independent Test**: quickstart.md のシナリオ3

### Tests for User Story 2

- [ ] T021 [P] [US2] `N`（`records` が `["stamp"]`）では、選択肢を出さずに `stamp` の引数になることのテストを `tests/vscode/record.test.ts` に加える（data-model.md の `RecordTarget.kind`）

### Implementation for User Story 2

- [ ] T022 [US2] `editors/vscode/src/extension.ts` の Code Action を `N` の指摘にも出し、`adaptrace.record` で種類の選択を省く（FR-003）

**Checkpoint**: User Story 1 と 2 がどちらも単独で動く

---

## Phase 5: User Story 3 - 記録できない理由が分かる (Priority: P3)

**Goal**: 断られたときに、理由をCLIの文言のまま示し、文書を変えない

**Independent Test**: quickstart.md のシナリオ6と、フロントマターを手で変えた文書での「見直し」

### Tests for User Story 3

- [ ] T023 [P] [US3] `refused` の `message` を取り出すこと（プレビューと書き込みの両方）のテストを `tests/vscode/record.test.ts` に加える

### Implementation for User Story 3

- [ ] T024 [US3] `editors/vscode/src/extension.ts` で、プレビューと書き込みの `refused` を、エラーの通知にCLIの `message` のまま表示し、操作を中止する（FR-009）。拡張機能の側で文言を作らない

**Checkpoint**: すべてのユーザーストーリーが単独で動く

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: ドキュメント、確認

- [ ] T025 [P] `docs/spec/schema.md` と `docs/spec/schema.en.md` に、`validate` の `records`、`review` と `stamp` の `fileSha256` と `--expect-sha256` を書く
- [ ] T026 [P] `README.md` と `README.en.md` の「VS Codeの拡張機能（試作）」に、Quick Fixと設定 `adaptrace.actor` を書く
- [ ] T027 [P] `CHANGELOG.md` の Unreleased に、CLIの出力とオプションの追加と、拡張機能のQuick Fixを書く
- [ ] T028 `docs/STATUS.md` の、VS Codeの拡張機能の次の版の行を更新する
- [ ] T029 `bun run lint`、`bun run typecheck`、`bun test`、`bun src/cli.ts validate .adaptrace` を実行し、通ることを確かめる
- [ ] T030 quickstart.md のシナリオ1〜9を、VS Codeの上で確かめる。結果をPRの本文に書く

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**：依存なし
- **Foundational (Phase 2)**：Setupの後。すべてのユーザーストーリーの前提
- **User Story 1 (Phase 3)**：Foundationalの後
- **User Story 2 (Phase 4)**：Foundationalの後。T016（Code Actionの提供）とT017〜T019（記録の流れ）を使うので、実装はUS1の後にする
- **User Story 3 (Phase 5)**：Foundationalの後。T019（プレビューと書き込み）を使うので、実装はUS1の後にする
- **Polish (Phase 6)**：すべてのユーザーストーリーの後

### Within Each Phase

- テストを先に書き、失敗することを確かめてから実装する
- CLI（T006〜T009）を、拡張機能の読み取り（T010、T011）より先にする。T010とT011のテストは、CLIの出力の形だけに依存するので、並行してよい
- T007とT008は、共通の関数を作るなら順番に行う

### Parallel Opportunities

- T002〜T005は、ファイルが別なので並行できる
- T009、T010、T011は、ファイルが別なので並行できる
- 各ユーザーストーリーのテスト（T012とT013、T021、T023）は、同じ `tests/vscode/record.test.ts` に書くので、並行しない
- T025〜T027は並行できる

## Parallel Example: Foundational

```bash
# CLIのテストを並行して書く
Task: "T002 validate の records のテスト（tests/hash.test.ts）"
Task: "T003 review の fileSha256 と --expect-sha256 のテスト（tests/review.test.ts）"
Task: "T004 stamp の fileSha256 と --expect-sha256 のテスト（tests/stamps.test.ts）"
Task: "T005 info の features のテスト（tests/info.test.ts）"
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
- 判断の理由を新しく決めた場合は、`research.md` だけでなくADRにも書く（ADR-129）
