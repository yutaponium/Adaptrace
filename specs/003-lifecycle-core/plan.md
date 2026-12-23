# Implementation Plan: 文書の段階と見直しの判定（v4.0の共通の部品）

**Branch**: `docs/spec-lifecycle-core`（`v4.0` 向け） | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

## Summary

文書の段階、依存関係の行き先、依存先の見え方、できる操作を、それぞれ1つの関数で求める。段階と見え方は基盤（`core/`）、操作の可否は検査（`checks/`）に置く。照会のコマンドとMCPのツールは、機能2まで切り替えない。
ファイルの上書きは、一時ファイルに書いてから名前を変える方式にし、今のコマンドにも適用する。
モデル（`tests/model/`）の状態を文書に変換し、1手ごとに実装の判定と比べて検査する。

## Technical Context

**Language/Version**: TypeScript（`strict`、`noUncheckedIndexedAccess`）。ランタイムとテストはBun

**Primary Dependencies**: 既存の依存パッケージだけ。新しく加えない

**Storage**: Markdownの文書と `adaptrace.yml`。判定は読むだけである。データの形式（`format: 2`）は変えない

**Testing**: `bun test`。モデルとの照合、ADR-134の表の全行の確認、書き込みを途中で止める確認を加える

**Target Platform**: Linux、macOS、Windows

**Project Type**: CLIとMCPサーバー

**Performance Goals**: 1000件の文書で、全文書の段階と見直しの対象が2秒以内（SC-007）

**Constraints**: 既存のコマンドとツールの出力を変えない（FR-002）。判定に、現在の日時とgitを使わない（FR-004）

**Scale/Scope**: 1回の判定で1つのバンドル

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Plain Markdown and OKF**：満たす。段階のキーは設けない。`dependency_versions` の新しい形は、機能2まで書かない
- **II. No Dependency on a Specific LLM or Agent**：満たす。LLMを使わない
- **III. Never Rewrite User Documents Without Consent**：満たす。判定は書き込まない。上書きの方式だけを変え、書く内容は変えない
- **IV. Calculations in the CLI and MCP, Dialogue in Skills**：満たす。判定は `src/` に置く
- **V. Tests and Checks Pass**：満たす。検査の方法は [research.md](./research.md) のR6とR7に書いた
- **VI. Existing Rules Written Out Before Design**：満たす。`spec.md` のER-001〜ER-022と、[research.md](./research.md) の「Existing Rules」に書いた
- **VII. Layered Sources**：満たす。下の「Project Structure」で層を決めた
- **VIII. One Place for Lifecycle Rules**：満たす。この機能が、その共通の関数を作る。今のコマンドの中の判定は、機能2で置き換えるまで残る。決まりを変える点（版のない依存先の比較）は、モデルにも加える
- **IX. Fix the Rule Before the Code**：満たす。ADR-088を改める点は、ADRとモデルを先に変え、その後で実装する。モデルとの照合で決まりの不具合が見つかったら、ADRとモデルを先に修正し、メンテナーの確認を取る

Phase 1の設計の後に再び確認した。違反はない。

## Existing Rules Check

*GATE (Adaptrace, ADR-131): Must pass before Phase 1 design. Re-check after Phase 1 design.*

- [x] Refusals of every command run are listed, each with a decision (research.md "Existing Rules")
- [x] The ADRs and docs/spec/schema.md sections touched are listed, and each rule is in spec.md (ER-###)
- [x] What may change between two runs is listed, each with how it is detected

## Project Structure

### Documentation (this feature)

```text
specs/003-lifecycle-core/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── functions.md     # 機能2〜6が使う関数の入力と結果
└── tasks.md             # /speckit-tasks で作る
```

### Source Code (repository root)

**Layers**: `lifecycle.ts`、`look.ts`、`write-file.ts` は `core/`、`actions.ts` は `checks/`

```text
src/
├── core/
│   ├── lifecycle.ts       # 新規。段階、廃止の理由、効力、行き先、写しのあるべき値
│   ├── look.ts            # 新規。見え方、前に見た見え方との比較、見直しの対象
│   ├── write-file.ts      # 新規。1ファイルの置き換え
│   └── config.ts          # record_types と decision_states を読む関数を追加（parseConfig とは別）
├── checks/
│   ├── actions.ts         # 新規。操作の可否、理由、代わりの方法、循環の経路
│   └── refusal.ts         # phase-not-allowed と dependency-cycle を追加
├── backlog/backlog.ts     # 既存のファイルの上書きを write-file.ts に変更
└── cli/
    ├── shared.ts          # writeChanges の上書きを変更
    └── commands/          # log.ts、index.ts、config.ts の上書きを変更

tests/
├── write-file.test.ts     # 新規
├── lifecycle.test.ts      # 新規。段階、行き先、見え方、性能
├── actions.test.ts        # 新規。ADR-134の表の全行
└── model/
    ├── lifecycle.ts       # 版のない文書と、その比較を追加
    ├── bundle.ts          # 新規。モデルの状態を文書に変換する
    ├── agree.test.ts      # 新規。モデルと実装の判定の照合
    ├── usecases.ts        # ユースケースの手順を usecases.test.ts から分離
    └── walk.ts            # 1手ごとに呼ぶ関数を受け取れるようにする

docs/spec/schema.md（英語版も）、CHANGELOG.md、docs/STATUS.md
.adaptrace/decisions/（ADR-088の「版のない依存先とは比べない」を、版だけに限るADR）
```

**Structure Decision**: 段階と見え方は、分析と記録の両方の機能が使うので `core/` に置く。操作の可否は断る理由のコードを使うので、`refusal.ts` のある `checks/` に置く。`tests/model/` の決まりは、版のない文書を加えるほかは変えない。

## PRの分け方

前のPRのマージを待って、次のPRを作る。どれも `v4.0` に向ける。

1. 仕様、計画、タスク
2. 安全な書き込み（User Story 4の1と4）。`v4.0` のほかの変更に依存しない
3. 段階、行き先、見え方、写しのあるべき値、モデルとの照合、ADR（User Story 1、2と、4の2、3）
4. できる操作（User Story 3）

## Complexity Tracking

違反はない。
