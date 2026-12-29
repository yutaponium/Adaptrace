---

description: "合意した内容を版として残すタスク"
---

# Tasks: 合意した内容を版として残す

**Input**: `specs/006-snapshot-versions/` の設計文書

**Prerequisites**: plan.md、spec.md、research.md、data-model.md、contracts/

**Tests**: 含める。constitutionの原則Vと、research.mdのR13が求めている

**Organization**: タスクはユーザーストーリーごとにまとめる。PRはストーリーと一致しないので、下の「Incremental Delivery」に対応を書く

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行できる（別のファイルで、終わっていないタスクに依存しない）
- **[Story]**: 対応するユーザーストーリー
- FR、ER、SCは `spec.md`、Rは `research.md` の番号を指す。`作成の記録.version` のような書き方は、`data-model.md` の節の名前と項目を指す

## Phase 1: Setup

**Purpose**: どのテストでも使う、版の例を用意する

- [ ] T001 `tests/fixtures/versions/` に、`quickstart.md` の前提と同じ形の `format: 3` のバンドルを作る。項のディレクトリ、下の階層の `index.md`、画像、項に依存する設計書、承認済みの変更要求を含める。`bun src/cli.ts validate tests/fixtures/versions` が、エラー0件、警告0件になることを確認する

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 決まりとモデルを先に修正し、作成と確定が共有する判定を作る

**⚠️ CRITICAL**: この段階が終わるまで、ユーザーストーリーの作業を始めない

- [ ] T002 `.adaptrace/decisions/` にADR-152を下書きとして作り、R2の7項目を書く。`depends_on` でADR-134、138、139、146、151を指す。`.adaptrace/decisions/index.md`、`.adaptrace/log.md`、`docs/STATUS.md` も更新し、メンテナーの承認を得てから次に進む。確定するまで `decision_state` は `proposed` とする（原則IX、R2）
- [ ] T003 `tests/model/lifecycle.ts` を、R3のとおりに修正する。古い方式のハッシュを持つ項、前の版、改定、変更要求があれば `snapshot` を断る。見直し済みかを判定できない依存先を持つ項と、原本に確認していない変更がある項を、未完了とする。`--member` も同じ関数を使う。`tests/model/transitions.ts`、`usecases.ts`、`mutants.ts`、`walk.ts` を合わせ、`bun test tests/model` で、どの状態からも先に進めることを確認する（ER-004、ER-016、ER-019）
- [ ] T004 [P] `src/checks/refusal.ts` に、R12の5つのコードを加える。`tests/refusal.test.ts` と、`docs/spec/schema.md`、`docs/spec/schema.en.md` の表も更新する（ER-015、FR-039）
- [ ] T005 [P] `src/core/snapshot.ts` に `readSnapshot` と `withSnapshot` を作り、`tests/snapshot-key.test.ts` で確認する。形は `data-model.md` の `作成の記録.version`、`作成の記録.of`、`作成の記録.members`、`作成の記録.sha256`、`作成の記録.files`、`作成の記録.provisional`、`作成の記録.unfinished`、`作成の記録.by`、`作成の記録.at` に従う（FR-003、ER-001）
- [ ] T006 [P] `src/core/origin.ts` に `readOrigin` を作り、`tests/origin.test.ts` で確認する。形は `data-model.md` の `項の由来.document`、`項の由来.sheet`、`項の由来.item` に従う（FR-030）
- [ ] T007 [P] `src/core/contents.ts` に `contentsOf` を作り、`tests/contents.test.ts` で確認する。リンクの順序、下の階層の章と題、重複、発行元の外へのリンク、指し合う `index.md`、`index.md` がない場合、載っていない文書を含める（ER-003、R7）
- [ ] T008 `src/core/finalized.ts` に、`data-model.md` の `確定の記録.members` を加える。`tests/finalized.test.ts` で、`revoked` を加えても残ることを確認する（FR-024、ER-001）
- [ ] T009 `src/checks/version-check.ts` に `versionIssues` を作り、`invalid-snapshot` のエラーだけを加えて、`src/checks/validate.ts` から呼ぶ。`tests/version-check.test.ts` で、`data-model.md` の `作成の記録` の条件を1つずつ確認する。`tests/states.ts` などの、中身のない `snapshot` を使う既存のテストは、エラーの有無に依存しない形に変える（R1）
- [ ] T010 `src/core/agreed.ts` に `latestVersion` と `agreedOf` を作り、`tests/agreed.test.ts` で確認する。取り消した版、中止した版、有効でない改定、2つ以上の版、同じ条項を2回改めた例、削除した条項を含める。結果はバンドルごとに1回だけ計算する（ER-007、ER-010、R5）
- [ ] T011 `src/core/look.ts` の `writeLooks` を、版の文書では `supersedes` の対象も書くように変える。`reviewedTargets` は変えない。確定した版に `review` を記録しても、この項目が変わらないことを、`tests/dependency-versions.test.ts` で確認する（ER-005、ER-005a、R4）
- [ ] T012 `src/core/agreed.ts` に `provisionalOf` を作る。理由は `data-model.md` の `計算で求める値` の暫定版に従う。`tests/agreed.test.ts` で、`--force` で作った版、前の版の改定と、その取り消しを確認する（ER-005、R4）
- [ ] T013 `src/checks/unfinished.ts` に `unfinishedOf` を作り、`tests/unfinished.test.ts` で、R3の表の理由と、R12の対応表のコードを1行ずつ確認する。見直し時期を過ぎただけの項を、未完了に数えないことも確認する（FR-007、ER-004、ER-018）

**Checkpoint**: 今のコマンドの動作は、`invalid-snapshot` のほかは変わらず、部品のテストが通る

---

## Phase 3: User Story 1 - 項をまとめて版を作り、合意を記録する (Priority: P1) 🎯 MVP

**Goal**: 項のディレクトリから版の下書きを作り、合意の記録とともに確定する

**Independent Test**: 版の下書きを作り、確定した後に項を編集する。版の内容が変わらないことと、本文が章立ての順に並ぶことを確認する

### 版の作成のPRに含める

- [ ] T014 [US1] 1000件の文書と200件の項のバンドルをメモリ上で作り、項の判定、ハッシュ、構文の解析、前後の `validate` にかかる時間を試作で測る。結果を `specs/006-snapshot-versions/research.md` のR13に書く。3秒に収まらない見込みなら、先に計算の回数を見直す（SC-010）
- [ ] T015 [P] [US1] `tests/fixtures/assemble/` と `tests/assemble.test.ts` に、結合のテストを書く。R7の表の行ごとに入力と期待する本文を置く。見出しの段、下線の形の見出し、6段を超える見出し、見出しのない項、同じ名前の定義と脚注、コードの中を含める。同じ入力で2回実行した結果が同じことも確認する（FR-002、FR-012）
- [ ] T016 [P] [US1] `tests/snapshot.test.ts` に、US1の受け入れシナリオ1、2、7と、`research.md` の「Existing Rules」の `snapshot` の表を1行ずつ確認するテストを書く。どれもファイルが変わらず、案内に従うと先に進めることを確認する。未完了の項と暫定版の行はT035、ファイルの行はT058で書く。型と題を渡さずに作り直せることも確認する（FR-001、FR-009、SC-008）
- [ ] T017 [US1] `src/core/rewrite.ts` に `bodyTargets` と `rewriteBody` を作る。リンク先の位置は、`mdast-util-from-markdown` の `mdastExtensions` で取得する。書き換えない部分は1文字も変えない（R7）
- [ ] T018 [US1] `src/records/assemble.ts` に `assemble` を作り、`contentsOf` の順に項の本文を結合する。変えなかった書き方は、警告のリストとして返す（FR-002、ER-003）
- [ ] T019 [P] [US1] `src/core/write-file.ts` に `copyWhole` を作り、`tests/write-file.test.ts` で確認する。一時ファイルに写し、SHA-256が計画と違えば名前を変えずに失敗する。途中で止めても、一部だけの写しが残らないことを確認する（FR-013、R9）
- [ ] T020 [US1] `src/records/file-copies.ts` に `planFileCopies` を作り、`tests/file-copies.test.ts` で確認する。置き場所はR8、置き換えの可否はR9の表に従う。同じ名前の別のファイル、`.md` のファイル、バンドルの外のファイル、見つからないファイルを含める（FR-011、FR-012、FR-014、ER-002）
- [ ] T021 [US1] `src/records/snapshot.ts` に `planSnapshot` を作る。発行元の可否は `judge` の `snapshot-source`、項は `unfinishedOf` で調べる。書くキーは `data-model.md` の `版の文書.type`、`版の文書.title`、`版の文書.snapshot`、`版の文書.created`、`版の文書.dependency_versions` に従う。型と題の決め方は `contracts/cli.md` に従う。発行元の3つの形のうち、ディレクトリと、ファイルを指さない文書を扱う（FR-001、FR-003、FR-004、ER-003a、R6）
- [ ] T022 [US1] `src/cli/shared.ts` の `writeChanges` と `settle` を広げる。写しを最初に置き、書き込まない発行元、項、`index.md` と、写しを置く場所のファイルも、読んだときと同じかを確認する。`readSha256` に、これらを含める。今のコマンドの動作は変えない（ER-013、ER-014）
- [ ] T023 [US1] `src/cli/commands/snapshot.ts` を作り、`src/cli.ts`、`src/cli/usage.ts`、`src/features.ts` に登録する。引数と出力は `contracts/cli.md` に従う。`tests/cli.test.ts` と `tests/info.test.ts` の一覧も更新する（FR-006、FR-036）
- [ ] T024 [US1] `src/records/show.ts` の `NOT_YET` から `snapshot-source` を外す。`src/checks/actions.ts` の定数 `SNAPSHOT` を、実行できるコマンドに変える。版の下書きへの `review`、`stamp`、`link`、`set` を断るときと、`stale` に出た版の下書きには、`snapshot` のやり直しを案内する。`tests/show.test.ts`、`tests/actions.test.ts`、`tests/impact.test.ts` で確認する（FR-010、FR-038、ER-012、R4）
- [ ] T025 [US1] `src/analysis/unrecorded.ts` で、`snapshot.files` の写しを、記録のあるファイルとして数える。`src/checks/lifecycle-check.ts` の `fixed-file-changed` の対象にも加える。`tests/unrecorded.test.ts` と `tests/resource.test.ts` で確認する（ER-011b、R9）

### 版の確定のPRに含める

- [ ] T026 [US1] `tests/finalize.test.ts` に、版の確定のテストを書く。US1の受け入れシナリオ3〜6と、直接編集した下書き、写しが変わった下書き、根拠の議事録が作成より前の場合を含める。依存元が見直しの対象にならないことを、`effectsOf` で確認する（FR-016、FR-018、FR-019、ER-017、SC-003、SC-005）
- [ ] T027 [US1] `src/checks/actions.ts` の `judgeNow` と `notYet` を削除し、`src/records/permit.ts` と `src/records/show.ts` は `judge` を使う。`src/records/supersede.ts` の版についての案内も、実行できるコマンドに変える。`tests/actions.test.ts`、`tests/show.test.ts`、`tests/supersede.test.ts` で確認する（FR-016、FR-040、R1）
- [ ] T028 [US1] `src/records/finalize.ts` の `planFinalize` を、版に対応させる。版では `notReviewed` を調べない。`snapshot.files` の写しを照合し、作成の後に変わった項と、根拠の日時の警告を加える（FR-017、FR-018、FR-023、ER-006、R10）
- [ ] T029 [US1] `src/cli/commands/finalize.ts` と `src/output.ts` に、`contracts/cli.md` の `changedSinceSnapshot` と `requests` を加える（FR-016）
- [ ] T030 [US1] `src/checks/lifecycle-check.ts` の `missing-agreement` を、型を問わず、確定した版にも広げる。`finalize` のプレビューの `confirm` も合わせる。`tests/lifecycle-check.test.ts` と `tests/finalize.test.ts` で、版の合意した人、日付、根拠がない場合を確認する（ER-001）

**Checkpoint**: 項のディレクトリから版を作り、確定できる

---

## Phase 4: User Story 2 - 次の版を合意し、反映した変更要求を残す (Priority: P1)

**Goal**: 前の版との違いと、反映した変更要求を残し、確定で前の版を置き換える

**Independent Test**: v1の確定後に、項の変更、追加、中止を別々の変更要求で行い、v2を作って確定する。差分、版が指す変更要求、v1の段階を確認する

### 版の作成のPRに含める

- [ ] T031 [US2] `tests/snapshot.test.ts` に、US2の受け入れシナリオ1、2、4、5のテストを書く。順序だけの変更、違いのない版、覚書で合意した項、中止した項の変更要求、`--request` を含める（FR-005、FR-006、ER-007）
- [ ] T032 [US2] `src/records/snapshot.ts` に、`requestsFor` と、前の版との違いを加える。項目は `data-model.md` の `SnapshotDiff.added`、`SnapshotDiff.changed`、`SnapshotDiff.removed`、`SnapshotDiff.reordered`、`SnapshotDiff.withoutRequest` に従う。変更要求は `agreedOf`、差分は前の版の `members` と比べる。`data-model.md` の `版の文書.supersedes` と `版の文書.derived_from` を書く（FR-005、FR-006、ER-001a）

### 版の確定のPRに含める

- [ ] T033 [US2] `tests/finalize.test.ts` に、US2の受け入れシナリオ3、4、6のテストを書く。却下された変更要求、承認の後に意味が変わった変更要求、下書きの後に変わった変更要求、版でない文書を版で置き換える場合、複数の理由に当たる版を含める（FR-017、FR-023、ER-004a、ER-006a）
- [ ] T034 [US2] `src/records/finalize.ts` に、最新の版との違い（`snapshot-again`）と、承認されていない変更要求（`request-not-approved`）の検査を加える。変更要求ごとに項を示し、当たる理由をすべて示す。内容の変化は `changedSinceApproval` と `dependency_versions` で調べ、`confirm` に示す（FR-017、FR-023、R10）

**Checkpoint**: 改版を重ねられる

---

## Phase 5: User Story 3 - 仕上がっていない内容を版に入れない (Priority: P1)

**Goal**: 未完了の項があれば版の作成を断り、確定できない暫定版を作れるようにする

**Independent Test**: 未完了の条件を1つずつ持つディレクトリで、作成が断られることと、暫定版は作れても確定できないことを確認する

### 版の作成のPRに含める

- [ ] T035 [US3] `tests/snapshot.test.ts` に、US3の受け入れシナリオ1、2、4と、FR-009の表の全行、暫定版の作り直しのテストを書く（FR-007〜FR-009、SC-006）
- [ ] T036 [US3] `src/records/snapshot.ts` に、未完了の項の拒否を加える。項と理由の組ごとに1件を示す。`index.md` にない下書きの文書も断る（FR-007、ER-004、R3）
- [ ] T037 [US3] `src/records/snapshot.ts` と `src/cli/commands/snapshot.ts` に、`--force` を加える。`data-model.md` の `作成の記録.provisional` と `作成の記録.unfinished` を書き、`supersedes` と `derived_from` は書かない。古い方式のハッシュは、`--force` でも断る（FR-008、R3）
- [ ] T038 [US3] `tests/model/agree.test.ts` と `tests/model/commands.test.ts` に `snapshot` を加え、作成、作り直し、暫定版の可否と、次の状態をモデルと比べる。`tests/model/bundle.ts` で、項を発行元のディレクトリに置く。確定の照合はT039で加える（SC-001、ER-019）

### 版の確定のPRに含める

- [ ] T039 [US3] `src/records/finalize.ts` で、`provisionalOf` が理由を返す版を `snapshot-again` で断り、作り直すコマンドを示す。`tests/finalize.test.ts` に、US3の受け入れシナリオ3、5のテストを書く（ER-005、ER-006）

**Checkpoint**: 仕上がっていない内容が、確定した版に入らない

---

## Phase 6: User Story 4 - 誤って確定した版を取り消す (Priority: P1)

**Goal**: 版の確定を取り消し、前の版を有効に戻す

**Independent Test**: v1を置き換えたv2を取り消し、v1が有効に戻ること、次の版がv1と比べて作られることを確認する

- [ ] T040 [US4] `tests/revoke.test.ts` に、US4の受け入れシナリオ1〜4と、中止した版の取り消し、中止した後に別の版が確定している場合のテストを書く。依存元が見直しの対象にならないことを `effectsOf` で確認する。別の発行元の版は、取り消しを妨げないことも確認する（FR-019、FR-022、ER-008、SC-003）
- [ ] T041 [US4] `src/checks/actions.ts` の `laterThan` と `revokeOrder` に、中止した版の後に有効になった、同じ発行元の版を加える。`src/records/revoke.ts` を版に対応させる（ER-008、R1）
- [ ] T042 [US4] `tests/model/agree.test.ts` と `tests/model/commands.test.ts` で、版を照合から除いている残りの箇所をなくし、版の確定と取り消しの可否、次の状態、見直しの対象を比べる（SC-001、ER-019）
- [ ] T043 [US4] `tests/snapshot.test.ts`、`tests/finalize.test.ts`、`tests/revoke.test.ts` に、写し、文書、古い文書の写しのそれぞれの後で書き込みを止めるテストを加える。状態が「変化なし」か「完了」になり、ほかの文書の写しが変わらないことを確認する（SC-004、ER-013）

**Checkpoint**: 版の作成、確定、取り消しがそろう

---

## Phase 7: User Story 5 - 合意した版の一部を覚書で改める (Priority: P2)

**Goal**: 改めた条項を選び、覚書に残す

**Independent Test**: 条項を1つ変え、その条項を選んで覚書を確定する。覚書の記録、版の段階、見直しの対象を確認する

- [ ] T044 [US5] `tests/finalize.test.ts` に、US5の受け入れシナリオ1〜6と、`research.md` の `finalize` の表のうち `--member` に関わる行のテストを書く。追加した条項、覚書を改める覚書、却下、ファイルを指す発行元を含める（FR-024〜FR-027、ER-009）
- [ ] T045 [US5] `src/records/members.ts` に `memberChecks` を作る。最後に合意した内容と違うすべての条項を、変わった日時、変更要求、選んだかどうかとともに返す。未完了は `unfinishedOf`、合意した内容は `agreedOf` で調べる（FR-025、FR-027）
- [ ] T046 [US5] `src/records/finalize.ts`、`src/cli/commands/finalize.ts`、`src/cli/usage.ts` に `--member` を加える。条項を選ばないときは、プレビューの `confirm` で警告する。出力は `contracts/cli.md` の `agreement` に従う。`--expect-sha256` の対象に条項を含める（FR-024〜FR-026）
- [ ] T047 [US5] `tests/model/commands.test.ts` の `finalize` の照合に、`--member` を加える（SC-001）

**Checkpoint**: 覚書で版の一部を改められる

---

## Phase 8: User Story 6 - 合意していない変更に気付く (Priority: P2)

**Goal**: 最後に合意した内容から変わった項を見分けられるようにする

**Independent Test**: 項について、意味の変更、誤字の修正、覚書での改定をそれぞれ行い、印の有無を比べる

- [ ] T048 [US6] `tests/agreed.test.ts` に、US6の受け入れシナリオ1〜5と、内容を元に戻した項、合意に含まれない項、2つの発行元に含まれる項、有効な版がなくなった発行元のテストを書く（FR-028、ER-010、ER-010a）
- [ ] T049 [US6] `src/core/agreed.ts` に `changedSinceAgreement` を作る。値は `data-model.md` の `計算で求める値` の合意していない変更に従う（FR-028、ER-018）
- [ ] T050 [US6] `src/analysis/list.ts`、`src/records/show.ts`、`src/core/impact.ts`、`src/output.ts` と、それぞれのCLIのコマンドに、印を加える。`list` には、版の名前、発行元、暫定版の理由も加える。`stale` の対象と終了コードは変えない。`tests/list.test.ts`、`tests/show.test.ts`、`tests/impact.test.ts` で確認する（FR-029、FR-034）

**Checkpoint**: 合意前の変更を、下流の担当者も見分けられる

---

## Phase 9: User Story 7 - ファイルの合意を残す (Priority: P2)

**Goal**: ファイルを指す文書から版を作り、合意に使ったファイルを原本として残す

**Independent Test**: ファイルを指す発行元から版を作り、元のファイルを編集しても写しが変わらないことを確認する。原本を渡す確定と、写しを置かない確定も行う

### 版の作成のPRに含める

- [ ] T051 [US7] `tests/new.test.ts` と `tests/set.test.ts` に、`origin` の記録のテストを書く。`origin.document`、`origin.sheet`、`origin.item`、`--unset origin`、形の誤り、原本の文書がない場合を含める（FR-030）
- [ ] T052 [US7] `src/checks/set-keys.ts` で `origin` を許し、`src/cli/shared.ts` の `parseSet`、`src/records/set.ts`、`src/records/propose.ts` で受け取る。形は `readOrigin` で調べ、`data-model.md` の `項の由来.document`、`項の由来.sheet`、`項の由来.item` に従う。`generated` と `content_sha256` は変えない（FR-030、R11）
- [ ] T053 [US7] `tests/graph.test.ts` を作り、`origin` が `graph`、`impact`、`stale` の依存関係にならないことを確認する。`tests/snapshot.test.ts` に、US7の受け入れシナリオ5のテストを書く（FR-031）
- [ ] T054 [US7] `tests/snapshot.test.ts` に、US7の受け入れシナリオ1、2、4と、`snapshot` の断る条件のうち、ファイルに関わる行のテストを書く。`resource_sha256` が `review --files` の値と同じことも確認する（FR-011〜FR-015）
- [ ] T055 [US7] `src/records/snapshot.ts` に、ファイルを指す発行元を加える。`data-model.md` の `作成の記録.sha256` と、`版の文書.resource`、`版の文書.resource_sha256` を書く。`--no-copy` では `resource` を書かない。変更要求は、ファイルが違うときだけ集める（FR-011、FR-015、ER-007、R6）

### 版の確定のPRに含める

- [ ] T056 [US7] `tests/finalize.test.ts` に、US7の受け入れシナリオ3、4、6と、`--original` で断る条件のテストを書く。すでに `resource` がある文書、ファイルの写しから作った版（`--no-copy` を含む）、写しを置かずに作った版、版でない書き換えない型、過去の合意日を含める（FR-020、FR-021）
- [ ] T057 [US7] `src/core/finalized.ts` に、`data-model.md` の `確定の記録.file` を加え、`tests/finalized.test.ts` で確認する（FR-020）
- [ ] T058 [US7] `src/records/finalize.ts` に、`--original` と `--no-copy` を加える。写しは `planFileCopies`、断る条件はFR-020、FR-021とR10に従う。原本を渡したときは、根拠の日時を警告しない（FR-011、FR-020、FR-021、ER-006）
- [ ] T059 [US7] `src/cli/commands/finalize.ts` と `src/cli/usage.ts` に、2つのオプションと `fileCopies` の出力を加える。写しの閲覧権限と `--no-copy` を `confirm` に示す。`--expect-sha256` の対象に原本のファイルを含める（FR-015、FR-016）
- [ ] T060 [US7] `tests/finalize-usecases.test.ts` に、`docs/spec/lifecycle.md` のユースケースのうち、4、7、8、11〜14を加え、実際のコマンドで最後まで実行する。覚書を使う9と10はT045の後、22はT060の後に加える（SC-002）

**Checkpoint**: ファイルでの合意と、過去の合意を残せる

---

## Phase 10: User Story 8 - 版の異常を把握する (Priority: P2)

**Goal**: 抜けた改定、写しの破損、誤った依存を検証で示し、版を要件として数えない

**Independent Test**: v2の確定と、v1を改める覚書の確定を別々に行い、合わせたバンドルを検証する。示された操作だけでエラーがなくなることを確認する

- [ ] T061 [US8] `tests/version-check.test.ts` に、US8の受け入れシナリオ1〜3と、`contracts/cli.md` の `validate` の表の全行のテストを書く。過去の版の抜けた改定と、取り消した版を含める。次の版の取り消しと、覚書の中止の2つの方法を、どちらも最後まで実行し、エラーが消えることを確認する（FR-035、SC-009）
- [ ] T062 [US8] `src/core/agreed.ts` に `leftOut` を作り、`src/checks/version-check.ts` に残りの検査を加える。2つの版が1つの版を置き換えた状態は、今の `competing-decisions` に任せる（ER-011、ER-011a）
- [ ] T063 [US8] `src/checks/actions.ts` の `versionAsTarget` に、代わりに指す項か発行元の候補を加える。`tests/new.test.ts`、`tests/link.test.ts`、`tests/actions.test.ts` で、`supersedes` と `amends` のほかを断ることを確認する（FR-032）
- [ ] T064 [P] [US8] `src/analysis/coverage.ts` で、版を要件にも、要件を満たす文書にも数えない。`tests/coverage.test.ts` で確認する（FR-033）
- [ ] T065 [P] [US8] `src/analysis/health.ts` で、版の発行元の `index.md` にリンクのある文書と、版の文書自身を `orphan` に数えない。`tests/health.test.ts` で、取り消した版だけの発行元では数えることも確認する（FR-033）

**Checkpoint**: 版の異常が分かり、示されたコマンドで解消できる

---

## Phase 11: User Story 9 - エージェントが版の案を作る (Priority: P3)

**Goal**: MCPから、版の作成、確定、取り消しの案を受け取れるようにする

**Independent Test**: 同じバンドルで、MCPの案とCLIのプレビューが一致し、ファイルが変わらないことを確認する

- [ ] T066 [US9] `tests/mcp-snapshot.test.ts` を作り、`tests/mcp-finalize.test.ts` と `tests/mcp-words.test.ts` も広げる。CLIのプレビューとの一致、ファイルが変わらないこと、ワークスペースの外の `original` を断ることを確認する（FR-037）
- [ ] T067 [US9] `src/mcp/tools/records.ts` に `propose_snapshot` を加え、`propose_finalize` と `propose_revoke` を広げる。`src/mcp/tools/propose.ts` は `origin` を受け取る。`src/mcp/words.ts` も合わせる。引数、書く順序、説明は `contracts/mcp.md` に従う（FR-037）
- [ ] T068 [US9] `src/mcp/tools/read.ts` と `src/mcp/tools/analysis.ts` で、印、暫定版、写しの扱いがCLIと同じ結果になることを、`tests/mcp.test.ts` で確認する。説明の文も合わせる（FR-029、FR-034）

**Checkpoint**: CLIとMCPで、同じ案を得られる

---

## Phase 12: Polish & Cross-Cutting Concerns

- [ ] T069 `docs/spec/schema.md` と `docs/spec/schema.en.md` に、`snapshot`、`finalized`、`origin` のキー、`dependency_versions` の対象、`validate` の表、断るときの出力、対応表、`features` を書く。`tests/concepts.test.ts` も更新する。実装の各PRで、そのPRの範囲を書く（FR-041）
- [ ] T070 `CHANGELOG.md` のUnreleasedに、新しいコマンド、オプション、出力の変更を書く。実装の各PRで、そのPRの範囲を書く（FR-041）
- [ ] T071 `tests/snapshot.test.ts` と `tests/finalize.test.ts` に、1000件の文書と200件の項でプレビューが3秒以内に終わるテストを加える。`finalize` は確定のPRで加える（SC-010）
- [ ] T072 [P] `docs/spec/lifecycle.md` と `docs/spec/lifecycle.en.md` から、版が未実装という案内をなくし、実装に合わせて版の節を更新する。`move` の案内は残す（FR-040、FR-041）
- [ ] T073 [P] `docs/guide/adoption.md`、`docs/guide/project-management.md`、`docs/guide/pmbok.md`、`docs/guide/agents.md` と、それぞれの英語版に、FR-041の3つの手順と、MCPでの進め方を書く。例のコマンドは、`tests/fixtures/versions/` のコピーで実行して確認する。合意した内容の正本がどれかも書く（FR-041、ER-001b）
- [ ] T074 [P] `README.md`、`README.en.md`、`AGENTS.md` のコマンドの一覧とディレクトリの説明に、`snapshot` と加えたオプションを書く（FR-041）
- [ ] T075 `src/`、`skills/`、`docs/`、`README.md`、`AGENTS.md` に、`snapshot` と版の確定が後の版で加わるという案内が残っていないことを確認し、残っていれば修正する。`move` の案内は残す。skillを変えたときは、参考訳も合わせる。判定の条件は書き足さない（FR-040、ER-020、SC-011）
- [ ] T076 `docs/STATUS.md` を更新する。残る作業に、4つのskillの更新と、`review --unchanged-by`、`set --add-source` を書く
- [ ] T077 `specs/006-snapshot-versions/quickstart.md` の手順をすべて実行する。`docs/spec/lifecycle.md` の版のユースケース10件の順序が、実行した結果と一致することも確認する（SC-002、SC-007、SC-011）
- [ ] T078 `.adaptrace/decisions/` のADR-152を、メンテナーの承認を得てから、承認として `finalize` で確定する。`bun run validate:self` が、エラー0件、警告0件のままであることを確認する（R2）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**：依存なし
- **Foundational（Phase 2）**：T002の承認を得てから、T003とT004を行う。T009はT005、T010はT008、T012はT010とT011、T013はT003、T004、T006の後
- **US1（Phase 3）**：Foundationalの後。T018はT007とT017、T021はT018とT020、T022はT019、T023はT021とT022の後
- **US2（Phase 4）**、**US3（Phase 5）**：それぞれ、作成の部分はT023、確定の部分はT028の後。T038は、US2とUS3の作成の部分の後
- **US4（Phase 6）**：T028の後。T042は、T038と、US2とUS3の確定の部分の後
- **US5（Phase 7）**：US4の後
- **US6（Phase 8）**：US5の後。覚書での改定を確認するためである
- **US7（Phase 9）**：作成の部分はT023、確定の部分はT028の後。T054のうち `origin` を使うテストは、T052の後に合格する
- **US8（Phase 10）**：US5の後
- **US9（Phase 11）**：US1〜US8の後
- **Polish（Phase 12）**：T069〜T071は対応するPRの中で行う。T072〜T078は最後のPRで行い、T078を最後にする

### Within Each User Story

- テストを先に書き、失敗することを確認してから実装する
- 決まりの不具合が見つかったら、コードを変える前に、ADRとモデルの修正案を示してメンテナーの確認を取る（原則IX）

### Parallel Opportunities

- T004〜T008は、別のファイルなので並行できる
- T015とT019は、T016と並行できる
- T064とT065は、T062、T063と並行できる
- T072〜T074は、並行できる

## Parallel Example: Foundational

```text
Task: "T005 src/core/snapshot.ts の readSnapshot と withSnapshot"
Task: "T006 src/core/origin.ts の readOrigin"
Task: "T007 src/core/contents.ts の contentsOf"
Task: "T008 src/core/finalized.ts の members"
```

## Implementation Strategy

### MVP First

MVPはUS1とする。Phase 1〜3を終えると、項のディレクトリから最初の版を作り、確定できる。`v4.0` では途中の版をリリースしないので、MVPは開発中の確認の区切りとして使う。

### Incremental Delivery

積み重ねたPRは作らない。前のPRのマージを待って、`v4.0` を基準に次を作る。

1. PR 1：仕様、計画、タスク（`specs/006-snapshot-versions/`）
2. PR 2：T001〜T013（決まりと共通の判定）
3. PR 3：T014〜T025、T031、T032、T035〜T038、T051〜T055（版の作成）
4. PR 4：T026〜T030、T033、T034、T039〜T043、T056〜T060（版の確定と取り消し）
5. PR 5：T044〜T050、T061〜T065（改定と、合意していない変更）
6. PR 6：T066〜T068、T072〜T078（MCPとドキュメント）

- T069とT070はPR 2〜6、T071はPR 3とPR 4に分けて行う。どれも、最後の部分を終えたPRで印を付ける
- T060のうち、覚書を使うユースケース9、10、22はPR 5で行い、そこで印を付ける
- PR 3が大きくなりすぎたら、T051〜T055を別のPRに分ける

層の向きと循環依存は、各PRの `bun run lint` で確認する（ER-021）。実装の各PRの前に、`CLAUDE.md` の「PRの前のレビュー」のとおり、`/code-review high` とGeminiのレビューを行う。
