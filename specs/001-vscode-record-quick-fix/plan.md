# Implementation Plan: VS Codeの拡張機能の記録のQuick Fix

**Branch**: `chore/spec-kit-pilot`（仕様と計画）、`feat/vscode-record-quick-fix`（実装） | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

VS Codeの拡張機能で、記録が必要な文書（`N`、`E`）の指摘にQuick Fix「変更を記録する」を出す。利用者が記録の種類と済ませる依頼を選び、CLIのプレビューを承認したときだけ、`review` か `stamp` を `--write` で実行する。

判定と書き込みはCLIに置く。そのため、CLIに3つを加える。

- `validate` の指摘の `records`：記録できるコマンド
- `review` と `stamp` の `fileSha256` と `--expect-sha256`：プレビューの後の変更の検出
- `info` の `features` の2つの値

詳細は [research.md](./research.md) にある。

## Technical Context

**Language/Version**: TypeScript（`strict`、`noUncheckedIndexedAccess`）。ランタイムとテストはBun

**Primary Dependencies**: CLIは既存の依存パッケージだけ（`@modelcontextprotocol/sdk`、`zod`、`mdast-util-from-markdown`）。拡張機能はVS CodeのAPI（`@types/vscode`）だけ。新しい依存パッケージは加えない

**Storage**: バンドルのMarkdownファイル。書き込みはCLIだけが行う

**Testing**: `bun test`。CLIは `tests/fixtures/` のバンドルで、拡張機能はvscodeに依存しない関数（`editors/vscode/src/record.ts`）で確かめる。VS Codeの上の操作は [quickstart.md](./quickstart.md) の手順で確かめる

**Target Platform**: VS Code（`editors/vscode/package.json` の `engines` のとおり）。Linux、macOS、Windows

**Project Type**: CLIとVS Codeの拡張機能（同じリポジトリ）

**Performance Goals**: 記録の後、10秒以内に表示が更新される（SC-003）。CLIの実行は、プレビューと書き込みの2回

**Constraints**: 拡張機能は文書を直接書かない。利用者の承認なしに書かない。CLIの既存の出力の項目は変えない（追加だけ）

**Scale/Scope**: 1回の操作で1つの文書を記録する

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Plain Markdown and OKF**：満たす。データの形式は変えない。記録はCLIの既存の書き方のまま
- **II. No Dependency on a Specific LLM or Agent**：満たす。LLMを使わない
- **III. Never Rewrite User Documents Without Consent**：満たす。プレビューと承認の後にだけ書く（FR-004、FR-005）。プレビューの後の変更は、CLIが断る（R2）
- **IV. Calculations in the CLI and MCP, Dialogue in Skills**：満たす。記録できるかの判定（R1）と、変更の検出（R2）をCLIに置く。拡張機能は、選択をコマンドの引数にし、出力を表示するだけにする。選択からコマンドへの対応（R4）は、skill「adaptrace-review」の基準とそろえる
- **V. Tests and Checks Pass**：満たす。CLIの追加は `tests/fixtures/` のバンドルでテストし、拡張機能の関数は `tests/vscode/` でテストする

Phase 1の設計の後に再び確認した。違反はない。

## Project Structure

### Documentation (this feature)

```text
specs/001-vscode-record-quick-fix/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/
│   └── cli.md           # Phase 1 output (/speckit-plan command)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

```text
src/
├── drift.ts                  # validate の records（stale-generated、missing-generated）
├── validate.ts               # Issue の型に records を加える
├── features.ts               # info の features に issue-records、expect-sha256
├── review.ts、stamp.ts       # fileSha256 と --expect-sha256
└── cli/
    ├── usage.ts              # --expect-sha256 の使い方
    └── commands/review.ts、stamp.ts

editors/vscode/
├── package.json              # 設定 adaptrace.actor、コマンドの登録
└── src/
    ├── record.ts             # 新規。選択から引数への対応、依頼の一覧、プレビューの読み取り（vscodeに依存しない）
    ├── report.ts             # records の読み取り。markOf を records で判定する（古いCLIでは今の判定）
    └── extension.ts          # Code Action、QuickPick、プレビューの表示、承認、CLIの実行

tests/
├── hash.test.ts など          # CLIの records、fileSha256、--expect-sha256
└── vscode/
    ├── report.test.ts
    └── record.test.ts        # 新規

docs/spec/schema.md（英語版も）、README.md（英語版も）、CHANGELOG.md
```

**Structure Decision**: 既存のCLI（`src/`）と拡張機能（`editors/vscode/`）に加える。新しいパッケージやディレクトリは作らない。拡張機能のうち、テストできる部分は `report.ts` と同じく、vscodeに依存しないファイル（`record.ts`）に置く。

## Complexity Tracking

constitutionの違反はないので、記入しない。
