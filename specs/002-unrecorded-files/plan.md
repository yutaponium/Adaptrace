# Implementation Plan: 記録のないファイルの一覧

**Branch**: `002-unrecorded-files` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

バンドルのどの文書の `resource` と `sources[].resource` からも指されていないファイルを、新しいコマンド `adaptrace unrecorded` で一覧にする。同じ結果をMCPのツール `unrecorded_files` でも返す。VS Codeの拡張機能は、このコマンドの `--format json` を読み、ステータスバーの件数とQuick Pickで示す。

判定はCLIに置く。ファイルを指すかの判定は、`stale` と同じ関数（`src/core/resource.ts` の `resolveLocal`）を使う（ER-007）。除外は3つである。既定の除外（FR-003、FR-004、FR-004b）、`.gitignore`（FR-004a）、`adaptrace.yml` の `unrecorded_exclude`（FR-011）。`.gitignore` の形のパターンの照合は、依存パッケージを加えずに `src/core/ignore.ts` に作る。

詳細は [research.md](./research.md) にある。

## Technical Context

**Language/Version**: TypeScript（`strict`、`noUncheckedIndexedAccess`）。ランタイムとテストはBun

**Primary Dependencies**: CLIは既存の依存パッケージだけ（`@modelcontextprotocol/sdk`、`zod`、`mdast-util-from-markdown`）。パターンの照合も自前で書く。拡張機能はVS CodeのAPIだけ

**Storage**: なし。読むだけで、文書もファイルも書かない（FR-007）

**Testing**: `bun test`。CLIは `tests/fixtures/unrecorded/` の模擬のワークスペースで確認する。拡張機能はvscodeに依存しない関数（`editors/vscode/src/report.ts`）を `tests/vscode/` で確認する。VS Codeの上の操作は [quickstart.md](./quickstart.md) の手順で確認する

**Target Platform**: Linux、macOS、Windows。VS Codeは `editors/vscode/package.json` の `engines` のとおり

**Project Type**: CLIとMCPサーバー、VS Codeの拡張機能（同じリポジトリ）

**Performance Goals**: 10000ファイルと100文書で2秒以内（SC-004）。拡張機能では、ファイルの追加から表示までが、今の検証と同じ程度（SC-005）

**Constraints**: 判定に日時とgitを使わない（SC-002、ADR-029）。`.gitignore` はファイルとして読み、gitのコマンドを使わない（FR-004a）。既存のコマンドの出力の形は変えない。`adaptrace.yml` の `format` は変えない（ER-012）

**Scale/Scope**: 1回の実行で1つのバンドルと1つの対象の範囲

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Plain Markdown and OKF**：満たす。データの形式は変えない。`adaptrace.yml` に任意のキーを1つ加えるだけで、`format` は変えない（ER-012）
- **II. No Dependency on a Specific LLM or Agent**：満たす。LLMを使わない
- **III. Never Rewrite User Documents Without Consent**：満たす。読むだけで、何も書かない（FR-007）。除外のパターンも利用者が手で書く（R5）
- **IV. Calculations in the CLI and MCP, Dialogue in Skills**：満たす。判定はCLIに置き、MCPのツールでも返す。拡張機能はJSONを読んで並べるだけ（FR-009）
- **V. Tests and Checks Pass**：満たす。`tests/fixtures/unrecorded/` でテストする。`stale` との食い違いがないことも同じ模擬のワークスペースでテストする（SC-003）
- **VI. Existing Rules Written Out Before Design**：満たす。`spec.md` にER-001〜ER-013を書いた。断る条件と、実行の間に変わりうるものは、[research.md](./research.md) の「Existing Rules」に書いた
- **VII. Layered Sources**：満たす。下の「Project Structure」で層を決めた。上の層の関数を下の層から読む箇所はない

Phase 1の設計の後に再び確認した。違反はない。

## Project Structure

### Documentation (this feature)

```text
specs/002-unrecorded-files/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/
│   ├── cli.md           # adaptrace unrecorded の引数、出力、終了コード
│   └── mcp.md           # unrecorded_files の入力と出力
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

```text
src/
├── core/                         # 1. 基盤
│   ├── ignore.ts                 # 新規。.gitignore の形のパターンの解析と照合
│   ├── config.ts                 # unrecorded_exclude を読む関数を追加（parseConfig とは別）
│   └── resource.ts               # 変更なし。resolveLocal をそのまま使う
├── analysis/                     # 3. 機能
│   └── unrecorded.ts             # 新規。走査、除外、指されているファイルの集合、結果
├── output.ts                     # 4. 出力。unrecordedToJson と表示の関数
├── features.ts                   # 4. 出力。unrecorded を追加
├── cli/                          # 5. 入口
│   ├── usage.ts                  # unrecorded と --root の使い方
│   └── commands/unrecorded.ts    # 新規
└── mcp/tools/analysis.ts         # 5. 入口。unrecorded_files を登録

editors/vscode/
├── package.json                  # コマンド adaptrace.showUnrecorded の登録
└── src/
    ├── report.ts                 # parseUnrecorded（vscodeに依存しない）
    └── extension.ts              # ステータスバーの項目、Quick Pick、監視

tests/
├── ignore.test.ts                # 新規。パターンの照合
├── unrecorded.test.ts            # 新規。CLIとMCP、stale との一致、性能
├── fixtures/unrecorded/          # 新規。模擬のワークスペース
└── vscode/report.test.ts         # parseUnrecorded

docs/spec/schema.md（英語版も）、README.md（英語版も）、CHANGELOG.md、docs/STATUS.md
.adaptrace/decisions/ADR-133（除外のキー、.gitignore の対応範囲、既定のルート）
```

**Structure Decision**: 既存のCLI（`src/`）と拡張機能（`editors/vscode/`）に加える。パターンの照合は、設定と走査の両方で使い、ほかの機能も使いうるので、基盤（`core/`）に置く。判定は分析の機能なので `analysis/` に置く。`checks/` は変更しない。`validate` は今も `adaptrace.yml` を検査していないので、`unrecorded_exclude` の警告も加えない（research.md のR5）。

## Complexity Tracking

constitutionの違反はないので、記入しない。
