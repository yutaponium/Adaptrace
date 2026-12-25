---

description: "確定と取り消しのタスク"
---

# Tasks: 確定と取り消し

**Input**: `specs/005-finalize-revoke/` の設計文書

**Prerequisites**: plan.md、spec.md、research.md、data-model.md、contracts/

**Tests**: 含める。constitutionの原則Vと、research.mdのR9が求めている

**Organization**: タスクはユーザーストーリーごとにまとめる。PRはストーリーと一致しないので、下の「Incremental Delivery」に対応を書く

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行できる（別のファイルで、終わっていないタスクに依存しない）
- **[Story]**: 対応するユーザーストーリー
- FR、ER、SCは `spec.md`、Rは `research.md` の番号を指す。`確定の記録.by` のような書き方は、`data-model.md` の項目を指す

## Phase 1: Setup

**Purpose**: 影響の計算の前提を、実装の前に確認する

- [X] T001 1000件の文書のバンドルをメモリ上で作り、前後2回の `lifecycle` と `viewedAll` にかかる時間を測る。結果を `specs/005-finalize-revoke/research.md` のR3に書く。3秒に収まらない見込みなら、実装の前にR3の方法を見直す（SC-008）

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 決まりを先に決め、確定と取り消しが共有する部品を作る

**⚠️ CRITICAL**: この段階が終わるまで、ユーザーストーリーの作業を始めない

- [X] T002 `.adaptrace/decisions/` にADR-151を下書きとして作り、R14の5項目を書く。`depends_on` でADR-134、136、138、146を指す。`.adaptrace/decisions/index.md`、`.adaptrace/log.md`、`docs/STATUS.md` も更新し、メンテナーの確認を得てから次に進む。確定するまで `decision_state` は `proposed` とする（原則IX、R14）
- [X] T003 `tests/model/lifecycle.ts` の `finalize` に、見直していない文書の確定を断る決まりを加える。版には加えない。`tests/model/transitions.ts`、`usecases.ts`、`mutants.ts` を合わせ、`bun test tests/model` で、どの状態からも先に進めることを確認する（FR-006a、R9）
- [X] T004 `src/checks/refusal.ts` に `not-reviewed`（`ask-person`）と `decision-not-final`（`fix-command`）を加える。`tests/refusal.test.ts` と、`docs/spec/schema.md`、`docs/spec/schema.en.md` の表も更新する（R6、R7）
- [X] T005 [P] `src/core/impact.ts` の `stale` から、文書1件の見直しの理由を求める `reviewReasonsOf` を分ける。`stale` の出力は変えず、`tests/impact.test.ts` で両方の結果が一致することを確認する（R6）
- [X] T006 [P] `src/records/agreement.ts` に `agreementOf` を作り、`src/records/decide.ts` の合意した人、日付、根拠の検査を移す。`tests/decide.test.ts` の期待値は変えない（ER-013）
- [X] T007 [P] `src/core/finalized.ts` の型と書き込みを広げ、`tests/finalized.test.ts` で確認する。値は `data-model.md` の `確定の記録.by`、`確定の記録.at`、`確定の記録.agreed_by`、`確定の記録.agreed_at`、`確定の記録.basis`、`確定の記録.supersedes`、`確定の記録.amends`、`確定の記録.revoked`、`確定の記録.migrated` に従う。取り消しを加えても、ほかの値が残ることを確認する（ER-006a、FR-013）
- [X] T008 `src/checks/actions.ts` に、版の `finalize` と `revoke` をまだ使えないと答える `notYet` を加える。`judge` の決まりは変えない。`tests/actions.test.ts` で確認する（FR-009a、R2）
- [X] T009 `tests/effects.test.ts` に、影響の計算のテストを書く。置き換え、複数の置き換え、改定、改定の改定、改められた文書の置き換え、却下、人が中止した文書の置き換え、取り消しの各場面で、差し替えた後のバンドルの判定と比べる（SC-004）
- [X] T010 `src/records/effects.ts` に `effectsOf` を作る。項目は `data-model.md` の `影響.retired`、`影響.restored`、`影響.cancelledAgain`、`影響.amended`、`影響.noLongerAmended`、`影響.toReview` に従う。段階と見直しは独自に判定せず、`phaseOf`、`amendedBy`、`viewedAll` の前後の違いだけを返す（R3）

**Checkpoint**: 今のコマンドの動作は変わらず、部品のテストが通る

---

## Phase 3: User Story 1 - 決定や議事録を確定する (Priority: P1) 🎯 MVP

**Goal**: 書き換えない型の下書きを、合意の記録とともに固定にする

**Independent Test**: 置き換えも改定もしない決定と議事録を確定し、段階が固定になること、本文を変える操作が断られること、合意の記録が読めることを確認する

### Tests for User Story 1

- [X] T011 [US1] `tests/finalize.test.ts` に、確定できる場合のテストを書く。決定、承認、議事録、却下、合意の記録の有無、`status: draft` の削除、`resource_sha256` の記録を含める。本文、題、依存関係、`generated`、`dependency_versions`、`content_sha256` が変わらないことも確認する（FR-001〜FR-004、FR-009、R8）
- [X] T012 [US1] `tests/finalize.test.ts` に、断る場合のテストを書く。`research.md` の「Existing Rules」の `finalize` の表を1行ずつ確認する。どれもファイルが変わらず、コード、対処の種類、終了コードが表と一致し、案内に従うと確定できることを確認する。置き換えと改定の対象についての行は、T017で書く（FR-006〜FR-007a、FR-028、SC-006）

### Implementation for User Story 1

- [X] T013 [US1] `src/records/finalize.ts` に `planFinalize` を作る。検査はR4の1〜4と6の順に行い、可否は `judge` と `notYet`、見直しは `reviewReasonsOf`、合意は `agreementOf` で調べる。`resource` のファイルは、FR-007の表とR5に従う
- [X] T014 [US1] `src/cli/commands/finalize.ts` を作り、`src/cli.ts`、`src/cli/usage.ts`、`src/features.ts` に登録する。引数と出力は `contracts/cli.md` に従う。`--expect-sha256` の対象には、`--basis` の文書と `resource` のファイルを含める（`research.md` の「2回の実行の間に変わりうるもの」）。`tests/cli.test.ts` と `tests/info.test.ts` の一覧も更新する（FR-017、FR-030）
- [X] T015 [US1] `src/records/show.ts` の `NOT_YET` から `finalize` を外し、`notYet` の結果を使う。`src/checks/actions.ts` と `src/checks/lifecycle-check.ts` の案内を、実行できる `finalize` のコマンドに変える。`tests/show.test.ts`、`tests/actions.test.ts`、`tests/lifecycle-check.test.ts` で確認する（FR-027、FR-029）
- [X] T016 [US1] `tests/model/commands.test.ts` に、承認と却下の `finalize` を加え、可否、その後の段階、見直しの対象をモデルと比べる。版は除く（SC-001）

**Checkpoint**: 置き換えも改定もしない文書を確定できる

---

## Phase 4: User Story 2 - 確定した文書を置き換える、一部を改める (Priority: P1)

**Goal**: 確定したときに、置き換えと改定の効力を生じさせ、影響を先に示す

**Independent Test**: 依存元のある決定を、置き換える場合と一部を改める場合について、確定の前後の段階と見直しの対象を比べる

### Tests for User Story 2

- [X] T017 [US2] `tests/finalize.test.ts` に、置き換えと改定のテストを書く。US2の受け入れシナリオ1〜9と、置き換えられない対象が複数あるときに、すべての理由が示されること、却下でも型と `amends` の検査で断ることを含める（FR-004〜FR-006、FR-008）
- [X] T018 [US2] `tests/finalize.test.ts` に、書き込みを1件ごとに止めるテストと、写しだけを書けないテストを加える。段階、効力、見直しの対象が「変化なし」か「完了」のどちらかになり、再実行を案内しないことを確認する（FR-018、FR-019、SC-003）

### Implementation for User Story 2

- [X] T019 [US2] `src/records/finalize.ts` に、対象の検査（R4の5）と、効力が生じた `supersedes`、`amends` の書き込みを加える。対象の理由は、1件目で止めずにまとめる。却下では、対象が効力のある文書かどうかの検査だけを省き、`finalized` に対象を書かない。型と `amends` の検査は却下でも行う（FR-004〜FR-006、ER-005、ER-008）
- [X] T020 [US2] `src/records/finalize.ts` に、写しの差分と、`影響.leftOut`、`影響.proposals` の計算を加える。写しは `copiesOf` と `withCopies` で作り、安全に書けないものは `confirm` に示す（FR-008、FR-020、R8）
- [X] T021 [US2] `src/cli/commands/finalize.ts` に、影響、写し、競合する案の表示を加える。確定する文書を先頭にして `writeChanges` に渡し、写しだけの失敗は `copiesLeft` で示す（FR-008、FR-018、FR-019、FR-021）
- [X] T022 [US2] `tests/model/commands.test.ts` の `finalize` の照合に、置き換え、複数の置き換え、改定を加える。`tests/effects.test.ts` で、プレビューの影響と、書き込んだ後の判定を比べる（SC-001、SC-004）

**Checkpoint**: 決定を置き換え、一部を改められる

---

## Phase 5: User Story 3 - 誤った確定を取り消す (Priority: P1)

**Goal**: 確定を取り消し、置き換えた古い文書を有効に戻す

**Independent Test**: 決定Aを置き換えた決定Bを取り消し、Aが有効に戻ること、Bが取り消し済みになること、理由が残ることを確認する

### Tests for User Story 3

- [ ] T023 [US3] `tests/actions.test.ts` に、改められている文書の取り消しを断るテストと、先に取り消す文書を順に並べるテストを書く。中止した改定と、廃止になった改定は数えない（FR-014、ER-007、R12）
- [ ] T024 [US3] `tests/revoke.test.ts` に、US3の受け入れシナリオ1〜6、`research.md` の `revoke` の断る条件、書き込みの中断のテストを書く。記録のない変更がある文書も取り消せることを含める（FR-012〜FR-016、SC-003、SC-006）
- [ ] T025 [US3] `tests/revoke.test.ts` に、確定してすぐ取り消すと、ほかの文書の段階と見直しの対象が元に戻るテストを加える。取り消した文書に直接依存する文書は除く（SC-005）

### Implementation for User Story 3

- [ ] T026 [US3] `src/checks/actions.ts` の `RULES.revoke` に、効力のある文書で改められていれば断る決まりを加え、先に取り消す文書を求める `laterThan` を作る。1つだけなら `command` に `revoke` を示し、2つ以上なら順に示す（R1、R12）
- [ ] T027 [US3] `src/records/revoke.ts` に `planRevoke` を作る。値は `確定の記録.revoked` に従う。写しを外す差分、`影響.named`、有効に戻る文書ごとの中止のコマンドを加える。中止と置き換えの両方を受けたと判定できる文書では、両方を示す（FR-012〜FR-016、FR-020、FR-022d、R11）
- [ ] T028 [US3] `src/cli/commands/revoke.ts` を作り、`src/cli.ts`、`src/cli/usage.ts`、`src/features.ts` に登録する。出力は `contracts/cli.md` に従う。`tests/cli.test.ts` と `tests/info.test.ts` の一覧も更新する（FR-017〜FR-019、FR-030）
- [ ] T029 [US3] `src/records/show.ts` の `NOT_YET` から `revoke` を外し、`src/checks/actions.ts` に残る「後の版で加わる」という案内を実行できるコマンドに変える。`tests/show.test.ts` で確認する（FR-027、FR-029）
- [ ] T030 [US3] `tests/model/commands.test.ts` に `revoke` を加え、可否、その後の段階、見直しの対象をモデルと比べる（SC-001）
- [ ] T031 [US3] `tests/finalize-usecases.test.ts` を作り、`docs/spec/lifecycle.md` のユースケース15〜21を、実際のコマンドで最後まで実行する（SC-002）

**Checkpoint**: 確定、置き換え、取り消しがそろう

---

## Phase 6: User Story 4 - 作成と同時に確定する (Priority: P2)

**Goal**: 議事録などを、1回の操作で固定の文書として作る

**Independent Test**: 議事録を1回の操作で作り、作成してから確定した場合と同じ段階と記録になることを確認する

- [X] T032 [US4] `tests/new.test.ts` に、`--finalize` のテストを書く。作成してから確定した場合との一致、`supersedes`、`amends`、更新を続ける型、版、`--by` がない場合の拒否、ローカルのファイルの記録、`--finalize` のない `--agreed-by` などの使い方の誤りを含める（FR-010、FR-011、FR-009a）
- [X] T033 [US4] `src/records/propose.ts` の `newDocument` に、確定済みの内容を1回で作る処理を加える。判断の結果と合意の検査は、T013と同じ関数を使う。ローカルのファイルがなくても `no-local-file` で断らない（R6）
- [X] T034 [US4] `src/cli/commands/new.ts` と `src/cli/usage.ts` に、`--finalize` と、合意の記録のオプションを加える。断るときは、下書きを作って `finalize` する手順か、`--finalize` を外す方法を示す（FR-011、FR-028）

**Checkpoint**: 議事録を1回の操作で確定できる

---

## Phase 7: User Story 5 - 競合と破損を把握する (Priority: P2)

**Goal**: 競合と破損を検証で示し、決定者が選ぶための情報を並べる

**Independent Test**: 2人が別々に変更した結果を合わせたバンドルで、示された情報だけで競合の内容が分かり、どの決定を選んでもエラーがなくなる

### Tests for User Story 5

- [ ] T035 [P] [US5] `tests/fixtures/competing/` に、2つの文書が置き換えている例、取り消した文書を置き換えている例、3つの文書が置き換えている例、取り消した文書を2つの文書が置き換えている例、中止と置き換えが重なった例のバンドルを作る
- [ ] T036 [US5] `tests/competing.test.ts` に、競合のテストを書く。検証のエラーが種類ごとに1件で、関係する文書がすべて示されること、`show` で候補が同じ項目で並び、推奨がないこと、依存元の出力に候補が示されること、どの候補を選んでも、示されたコマンドだけでエラーが消えることを確認する。3つの決定が競合する例では、1つずつ取り消せることも確認する（FR-022〜FR-022d、SC-007）
- [ ] T037 [P] [US5] `tests/resource.test.ts` に、固定した文書と廃止した文書のファイルが変わった場合となくなった場合のテストを書く。`fixed-file-changed` だけが示され、`stale` と `missing-resource` に重ねて出ないこと、`resource_sha256` がない文書では今の指摘が残ることを確認する（FR-023、R13）
- [X] T038 [US5] `tests/lifecycle-check.test.ts` に、`--strict` の合意の記録のテストを書く。決定、承認、合意文書だけを警告し、`migrated: true`、取り消したもの、議事録を警告しないことを確認する（FR-024）

### Implementation for User Story 5

- [X] T039 [US5] `src/checks/lifecycle-check.ts` の `missing-agreement` を、確定した決定、承認、合意文書に広げる。確定のPRに含める（FR-024）
- [ ] T040 [US5] `src/core/look.ts` に `competingOf` を作る。値は `競合.kind`、`競合.of`、`競合.candidates` に従う。仮の行き先を決める今の計算は変えない（FR-022、ER-018a、R10）
- [ ] T041 [US5] `src/checks/lifecycle-check.ts` に `competing-decisions` のエラーを加える。競合の元になる文書に種類ごとに1件示し、`adaptrace show` を案内する。`src/records/propose.ts` の `proposeFiles` は、候補が増えていない競合を新しいエラーに数えない（FR-022、FR-022a、R10）
- [ ] T042 [US5] `src/core/resource.ts` の `resourceStates` から、固定した文書の `resource_sha256` のある `resource` を除く。`src/checks/lifecycle-check.ts` に `fixed-file-changed` を加え、`src/checks/validate.ts` の `missing-resource` と重ねない（FR-023、R13）
- [ ] T043 [US5] `src/records/show.ts` に `competing` と `alsoCancelled` を加える。候補ごとの項目は `競合.title`、`競合.decision_state`、`競合.by`、`競合.at`、`競合.agreed_by`、`競合.agreed_at`、`競合.basis`、`競合.toKeep.commands`、`競合.toKeep.kept`、`競合.toKeep.revoked`、`競合.toKeep.effects` に従う。結果は `planRevoke` と `effectsOf` で求める（FR-022b、FR-022d）
- [ ] T044 [US5] `src/cli/commands/show.ts` に、競合のテキストの表示を加える。候補を同じ順の項目で並べ、どれを残すかは決定者が選ぶと書く（FR-022a、FR-022b）
- [ ] T045 [US5] `src/output.ts`、`src/analysis/progress.ts`、`src/cli/commands/` の `stale`、`impact`、`progress` と、`src/mcp/tools/` の同じ3つのツールに `competing` を加える。仮の行き先を、決まった行き先として示さない。見直しの判定と終了コードは変えない（FR-022c）

**Checkpoint**: 競合と破損が分かり、示されたコマンドで解消できる

---

## Phase 8: User Story 6 - 対話しながら置き換える (Priority: P3)

**Goal**: エージェントとskillから、確定、置き換え、取り消しを進められる

**Independent Test**: 確定した決定を持つ模擬のリポジトリで、skillの試験を実行する

### MCPと案内のPRに含める

- [ ] T046 [US6] `tests/mcp-records.test.ts`、`tests/mcp.test.ts`、`tests/mcp-words.test.ts` に、`propose_finalize` と `propose_revoke` のテストを書く。CLIのプレビューと同じ内容が返り、ファイルが変わらないこと、`propose_supersede` がないことを確認する（FR-026）
- [ ] T047 [US6] `src/mcp/tools/records.ts` に2つのツールを加え、`propose_supersede` を削除する。`src/mcp/words.ts` も合わせる。引数、`files` の順、説明に書くことは `contracts/mcp.md` に従う（FR-026）
- [ ] T048 [US6] `src/records/supersede.ts` の案内を、ER-010の3つの目的に合わせて書き直す。`tests/supersede.test.ts` と `tests/remedy.test.ts` で、案内に従うと置き換えを完了できることを確認する（FR-025、FR-028）
- [ ] T049 [US6] `src/records/migrate/refuse3.ts`、`src/cli/usage.ts`、`src/mcp/tools/read.ts` に残る「後の版で加わる」という案内のうち、`finalize` と `revoke` についてのものを実行できる手順に変える。`tests/migrate-format3.test.ts` で確認する（FR-029）

### skillとドキュメントのPRに含める

- [ ] T050 [US6] `scripts/skills-shared/common.md`、`common.en.md`、`reference.md` と、`docs/skills/reference.en.md` を、確定と取り消しに合わせて変更し、`bun scripts/skills-shared.ts` ですべてのskillに書く。利用者が内容と結果を承認した後だけ確定することと、必要な機能の名前 `finalize`、`revoke` を含める（FR-032）
- [ ] T051 [US6] `skills/adaptrace-supersede/SKILL.md` と `docs/skills/adaptrace-supersede.en.md` を書き直す。置き換えるか一部を改めるかの判断の基準、確定の内容の説明、取り消しの手順を書く。断られた理由ごとの対処の表は書かない（FR-031）
- [ ] T052 [US6] `skills/adaptrace-minutes/SKILL.md`、`skills/adaptrace-record/SKILL.md`、`skills/adaptrace-migrate/SKILL.md` と、それぞれの `docs/skills/` の参考訳の固有の手順を、確定に合わせる。ほかのskillの固有の節に古い案内が残っていないことも確認する（FR-029、FR-032）
- [ ] T053 [US6] `tests/skills/adaptrace-supersede/` の試験の一式を `format: 3` の確定に合わせ、`tests/skills/adaptrace-minutes/` の期待する結果も必要なら更新する。模擬のリポジトリは、確定した決定と依存元を含める
- [ ] T054 [US6] 試験の案（R15）をメンテナーに示し、確認を得てから、`tests/skills/run.ts` で実行する。結果とSkill issuesへの対応をPRの本文に書く（ADR-042）

**Checkpoint**: skillとMCPから、同じ手順で置き換えられる

---

## Phase 9: Polish & Cross-Cutting Concerns

- [ ] T055 `docs/spec/schema.md` と `docs/spec/schema.en.md` に、確定の記録、`validate` の表、断るときの出力、概念とコマンドの対応表、`features`、`--expect-sha256` の対象を書く。対応表の行に合わせて `tests/concepts.test.ts` も更新する。実装の各PRで、そのPRの範囲を書く（FR-033）
- [ ] T056 `CHANGELOG.md` のUnreleasedに、新しいコマンド、`propose_supersede` の廃止、`stale` に示さなくなる指摘などを書く。実装の各PRで、そのPRの範囲を書く（FR-033）
- [ ] T057 `tests/finalize.test.ts` と `tests/revoke.test.ts` に、1000件の文書のバンドルでプレビューが3秒以内に終わるテストを加える。`revoke` は取り消しのPRで加える（SC-008）
- [X] T058 このリポジトリの `.adaptrace/decisions/` のADR-150を、メンテナーの承認を得てから `finalize` で確定する。`bun run validate:self` が、エラー0件、警告0件になることを確認する（FR-034、SC-009）
- [ ] T059 [P] `docs/spec/lifecycle.en.md` を作り、`docs/spec/lifecycle.md` の確定と取り消しの節を、実装に合わせて更新する。互いにリンクする（FR-033）
- [ ] T060 [P] `docs/guide/project-management.md`、`docs/guide/adoption.md`、`docs/guide/agents.md`、`README.md` と、それぞれの英語版、`AGENTS.md` を更新する。競合は「2人が別々に変更し、その結果を合わせたとき」と書く（FR-029、FR-033）
- [ ] T061 `docs/STATUS.md` を更新する。中止と置き換えが重なった文書の表示を未確定事項から外し、`review --unchanged-by` と `set --add-source` を残る作業に書く
- [ ] T062 `specs/005-finalize-revoke/quickstart.md` の手順をすべて実行する。`src/`、`skills/`、`docs/`、`README.md`、`AGENTS.md` に、確定が後の版で加わるという案内が残っていないことを確認する（SC-010）
- [ ] T063 `.adaptrace/decisions/` のADR-151を、メンテナーの承認を得てから、承認として `finalize` で確定する。`bun run validate:self` が、エラー0件、警告0件のままであることを確認する（FR-034、SC-009、R14）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**：依存なし
- **Foundational（Phase 2）**：T001の後。T002の確認を得てから、T003とT004を行う。T010はT009の後
- **US1（Phase 3）**：Foundationalの後
- **US2（Phase 4）**：US1の後。同じ `finalize` の処理に加える
- **US3（Phase 5）**：US2の後。置き換えと改定がないと、取り消しの影響を確認できない
- **US4（Phase 6）**：US1の後。US2とUS3には依存しない
- **US5（Phase 7）**：T038とT039はUS1の後。ほかはUS3の後。競合の解消に `revoke` を使うためである。T041とT043はT040の後
- **US6（Phase 8）**：US2とUS3の後。T050〜T054は、MCPと案内のPRのマージの後
- **Polish（Phase 9）**：T055〜T057は対応するPRの中で行う。T058は確定のPRの最後、T059〜T063はskillとドキュメントのPRで行う。T063は最後に行う

### Within Each User Story

- テストを先に書き、失敗することを確認してから実装する
- 決まりの不具合が見つかったら、コードを変える前に、ADRとモデルの修正案を示してメンテナーの確認を取る（原則IX）

### Parallel Opportunities

- T005、T006、T007は、別のファイルなので並行できる
- T032〜T034（US4）は、T013の後なら、T017〜T022（US2）と並行できる
- T035とT037は、同じPRのほかのテストと並行できる
- T059とT060は、T050〜T054と並行できる

## Parallel Example: Foundational

```text
Task: "T005 src/core/impact.ts の reviewReasonsOf"
Task: "T006 src/records/agreement.ts の agreementOf"
Task: "T007 src/core/finalized.ts の合意の記録、amends、revoked"
```

## Implementation Strategy

### MVP First

MVPはUS1とする。Phase 1〜3を終えると、承認した決定と議事録を固定にできる。`v4.0` では途中の版をリリースしないので、MVPは開発中の確認の区切りとして使う。

### Incremental Delivery

積み重ねたPRは作らない。前のPRのマージを待って、`v4.0` を基準に次を作る。

1. PR 1：仕様、計画、タスク（`specs/005-finalize-revoke/`）
2. PR 2：T001〜T022、T032〜T034、T038、T039、T058（確定）
3. PR 3：T023〜T031、T035〜T037、T040〜T045（取り消しと競合）
4. PR 4：T046〜T049（MCPと案内）
5. PR 5：T050〜T054、T059〜T063（skillとドキュメント）

T055とT056はPR 2〜5、T057はPR 2とPR 3に分けて行う。どれも、最後の部分を終えたPRで印を付ける。

実装の各PRの前に、`CLAUDE.md` の「PRの前のレビュー」のとおり、`/code-review high` とGeminiのレビューを行う。
