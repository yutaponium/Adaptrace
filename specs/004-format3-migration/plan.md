# Implementation Plan: `format: 3` への移行と、共通の判定への切り替え

**Branch**: `docs/spec-format3-migration`（`v4.0` 向け） | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

## Summary

`migrate` で、バンドルを `format: 2` から `format: 3` に移す。移行の計画は、移行後のバンドルをメモリ上で作り、効力、置き換え先、見直しの対象が変わらないことを確認してから書き込む。
照会と書き込みのコマンドは、機能1の `lifecycle.ts`、`look.ts`、`actions.ts` の結果だけを使う。`format: 2` を読む処理は、移行専用のディレクトリに隔離する。
切り替えの前に、散らばった判定の集約と、移行の部品を先にマージし、切り替えのPRを小さくする。

## Technical Context

**Language/Version**: TypeScript（`strict`、`noUncheckedIndexedAccess`）。ランタイムとテストはBun

**Primary Dependencies**: 既存の依存パッケージだけ。新しく加えない

**Storage**: Markdownの文書と `adaptrace.yml`。データの形式を `format: 3` に上げる（[data-model.md](./data-model.md)）

**Testing**: `bun test`。移行の前後の比較、断る条件ごとの確認、案内どおりの対処で移行できることの確認、モデルとの照合を加える

**Target Platform**: Linux、macOS、Windows

**Project Type**: CLIとMCPサーバー。VS Codeの拡張機能とskillを含む

**Performance Goals**: 1000件の文書のバンドルを、10秒以内に移行する（SC-007）

**Constraints**: 移行で、効力、置き換え先、見直しの対象を変えない。どのPRをマージした時点でも、CIが通る

**Scale/Scope**: 1回の移行で1つのバンドル。このリポジトリのバンドルは147ファイル

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Plain Markdown and OKF**：満たす。加えるキーは独自のキーで、OKFの予約語の意味は変えない
- **II. No Dependency on a Specific LLM or Agent**：満たす。移行にLLMを使わない
- **III. Never Rewrite User Documents Without Consent**：満たす。`migrate` と `decide` は、`--write` がなければ示すだけである。本文は書き換えない
- **IV. Calculations in the CLI and MCP, Dialogue in Skills**：満たす。移行の計算はCLI、人が決める項目の対話はskillに置く
- **V. Tests and Checks Pass**：満たす。検査の方法は [research.md](./research.md) のR10に書いた
- **VI. Existing Rules Written Out Before Design**：満たす。`spec.md` のER-001〜ER-021と、[research.md](./research.md) の「Existing Rules」に書いた
- **VII. Layered Sources**：満たす。下の「Project Structure」で層を決めた
- **VIII. One Place for Lifecycle Rules**：満たす。コマンドに残る `status` と型の直接の判定を、共通の関数に置き換える。`v1` の文書を判定できないとする決まりは、`tests/model/` のモデルにも加える
- **IX. Fix the Rule Before the Code**：満たす。断るコードの分割と移行の細則は、実装の前にADRに書く

Phase 1の設計の後に再び確認した。違反はない。

## Existing Rules Check

*GATE (Adaptrace, ADR-131): Must pass before Phase 1 design. Re-check after Phase 1 design.*

- [x] Refusals of every command run are listed, each with a decision (research.md "Existing Rules")
- [x] The ADRs and docs/spec/schema.md sections touched are listed, and each rule is in spec.md (ER-###)
- [x] What may change between two runs is listed, each with how it is detected

## Project Structure

### Documentation (this feature)

```text
specs/004-format3-migration/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── cli.md           # CLIのコマンドと出力
│   ├── mcp.md           # MCPのツール
│   └── functions.md     # 共通の関数の追加と変更
├── checklists/
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

**Layers**: `version.ts`、`state.ts`、`finalized.ts` は `core/`。`lifecycle-check.ts` は `checks/`。`decide.ts`、`show.ts`、`migrate/` は `records/`。`commands/decide.ts`、`commands/show.ts` は `cli/`

```text
src/
├── core/
│   ├── version.ts           # 新規。seen.ts のうち、今後も使う版と of の計算を移す
│   ├── state.ts             # 新規。work_state と decision_state の読み取り、完了と判断の結果
│   ├── finalized.ts         # 新規。移行と機能3が書く finalized の値
│   ├── seen.ts              # 削除。look.ts と migrate/format2/ に分ける
│   ├── look.ts              # dependency_versions の書き込みを追加
│   ├── lifecycle.ts         # 廃止と行き先を問う小さい関数を追加
│   ├── hash.ts              # 方式 v2。計算の対象を引数で受け取る
│   ├── schema.ts            # amends、finalized、work_state、decision_state、decisions
│   └── config.ts            # FORMAT を 3 に上げる
├── checks/
│   ├── refusal.ts           # 段階で断るコードを対処の種類ごとに分ける
│   ├── actions.ts           # 分けたコードを使う
│   ├── lifecycle-check.ts   # 新規。validate の検査（finalized、写し、状態）
│   └── validate.ts          # lifecycle-check.ts を呼ぶ
├── records/
│   ├── migrate/
│   │   ├── index.ts         # 今の migration.ts を移す。format を1段階ずつ進める
│   │   ├── format1.ts       # format のないバンドルと format: 1 から 2 への処理（今の処理）
│   │   ├── format2/         # format: 2 の判定、v1 のハッシュ、記録の書き込み
│   │   ├── to3.ts           # format: 3 への計画
│   │   └── verify.ts        # 移行の前後の比較
│   ├── decide.ts            # 新規
│   ├── show.ts              # 新規。文書1件の内容、依存関係、できる操作
│   └── review.ts、stamp.ts、link.ts、set.ts、supersede.ts
├── analysis/、llm/、backlog/  # 共通の判定の結果を使う。sync は work_state を使う
├── cli/commands/            # decide.ts と show.ts を追加
└── mcp/tools/               # propose_decide を追加。read_document に actions を加える

skills/adaptrace-migrate/    # 新規
tests/fixtures/migrate-3/    # 移行できる例と、断る条件ごとの例
editors/vscode/、hooks/、examples/、docs/、.adaptrace/
```

**Structure Decision**: `format: 2` の処理は、`src/records/migrate/format2/` に置く。`migrate/` の外から読み込むことを、`scripts/check-deps.ts` で断る。`show` は、`checks/actions.ts` と `core/graph.ts` を合わせるだけなので、CLIとMCPの両方から使える `records/` に置く。

## PRの分け方

前のPRのマージを待って、次のPRを作る。どれも `v4.0` に向ける。

1. **仕様、計画、タスク**
2. **準備**：断るコードの分割のADRと実装、`status` の判定の集約、`version.ts` と `hash.ts` の分離、新しいキーの読み取り。出力は、断るコードのほかは変わらない
3. **移行の部品**：移行の細則のADR、`to3.ts`、`verify.ts`、`format: 2` での `--stamp` と `--keep-requests`。`FORMAT` は `2` のままで、`format: 3` への計画はテストからだけ使う
4. **切り替え**：`FORMAT` を `3` に上げ、照会と書き込みのコマンド、MCP、`validate`、`sync`、`list`、`show` を変更する。このリポジトリ、`examples/`、テスト用のバンドル（`bun test` が読む `tests/skills/` を含む）、VS Codeの拡張機能、hook、`schema.md` と英語版、`CHANGELOG.md` を含める
5. **判断の記録**：`decide`、`propose_decide`、`changed-after-approval`、`validate --strict` の検査
6. **判断の根拠のファイル**：判断に `resource` とSHA-256を記録する（ADR-150）
7. **既存のskill**：共通の部分、12のskill、参考訳、手順が変わるskillの試験の一式。試験の対象と回数は、案を示してメンテナーの確認を得る
8. **移行のskillとガイド**：`adaptrace-migrate`、ガイド、`README.md`。既存のskillと分けるのは、レビューする量を減らすためである

PR 4と7の間は、skillの手順が新しいコマンドと合わない。PR 4と5の間は、変更要求の `decision_state` を変えるコマンドがない。途中の版をリリースしないので、どちらも許容する。

## Complexity Tracking

違反はない。
