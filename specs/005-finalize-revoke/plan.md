# Implementation Plan: 確定と取り消し

**Branch**: `docs/spec-finalize-revoke`（`v4.0` 向け） | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

書き換えない型の下書きを固定にする `finalize`、確定を取り消す `revoke`、作成と同時に確定する `new --finalize` を作る。段階と操作の可否は、機能1の共通の判定で決める。
ほかの文書への影響は、書き込む前と後のバンドルを同じ判定で比べて求める。プレビュー、書き込み、MCPは、この結果を共有する。
決定が競合したとき、Adaptraceはどれが正しいかを決めない。競合を示し、決定者が選ぶための情報を `show` に並べる。

## Technical Context

**Language/Version**: TypeScript（`strict`、`noUncheckedIndexedAccess`）。ランタイムとテストはBun

**Primary Dependencies**: 既存の依存パッケージだけ。新しく加えない

**Storage**: Markdownの文書。データの形式は `format: 3` のまま変えない。`finalized` のキーだけを加える（[data-model.md](./data-model.md)）

**Testing**: `bun test`。モデルとの照合、書き込みの中断、プレビューと結果の比較、断る条件ごとの確認を加える（[research.md](./research.md) のR9）

**Target Platform**: Linux、macOS、Windows

**Project Type**: CLIとMCPサーバー。skillを含む

**Performance Goals**: 1000件の文書のバンドルで、プレビューを3秒以内に示す（SC-008）

**Constraints**: 1つのファイルの書き込みで、確定か取り消しが完了する。依存元のファイルには書かない。どのPRをマージした時点でも、CIが通る

**Scale/Scope**: 1回の実行で確定か取り消す文書は1つ。写しを書く文書は、置き換えか改定の対象だけ

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Plain Markdown and OKF**：満たす。加えるのは独自のキー `finalized` の中の項目だけで、OKFの予約語の意味は変えない
- **II. No Dependency on a Specific LLM or Agent**：満たす。LLMを使わない
- **III. Never Rewrite User Documents Without Consent**：満たす。`--write` がなければ示すだけである。本文は書き換えない
- **IV. Calculations in the CLI and MCP, Dialogue in Skills**：満たす。影響と競合の計算はCLI、置き換えるか改めるかの対話はskillに置く
- **V. Tests and Checks Pass**：満たす。検査の方法は [research.md](./research.md) のR9に書いた
- **VI. Existing Rules Written Out Before Design**：満たす。`spec.md` のER-001〜ER-022と、[research.md](./research.md) の「Existing Rules」に書いた
- **VII. Layered Sources**：満たす。下の「Project Structure」で層を決めた
- **VIII. One Place for Lifecycle Rules**：満たす。足りない判定は `checks/actions.ts` に加える。使う関数は [contracts/functions.md](./contracts/functions.md) に挙げた
- **IX. Fix the Rule Before the Code**：満たす。今のADRにない決まりは、実装の前にADR-151とモデルに書く

Phase 1の設計の後に再び確認した。違反はない。

## Existing Rules Check

*GATE (Adaptrace, ADR-131): Must pass before Phase 1 design. Re-check after Phase 1 design.*

- [x] Refusals of every command run are listed, each with a decision (research.md "Existing Rules")
- [x] The ADRs and docs/spec/schema.md sections touched are listed, and each rule is in spec.md (ER-###)
- [x] What may change between two runs is listed, each with how it is detected

## Project Structure

### Documentation (this feature)

```text
specs/005-finalize-revoke/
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

**Layers**: `finalized.ts`、`look.ts`、`impact.ts`、`resource.ts` は `core/`。`actions.ts`、`refusal.ts`、`lifecycle-check.ts` は `checks/`。`agreement.ts`、`finalize.ts`、`revoke.ts`、`effects.ts`、`show.ts` は `records/`。`commands/finalize.ts`、`commands/revoke.ts` は `cli/`

```text
src/
├── core/
│   ├── finalized.ts         # 合意の記録、amends、revoked を加える
│   ├── look.ts              # 競合している依存先と候補を求める関数を追加
│   ├── impact.ts            # 文書1件の見直しの理由を求める関数を stale から分ける
│   └── resource.ts          # 固定した文書の resource を、見直しの対象から外す
├── checks/
│   ├── refusal.ts           # not-reviewed、decision-not-final を追加
│   ├── actions.ts           # revoke に、改められている文書を断る決まりを追加
│   └── lifecycle-check.ts   # 競合、fixed-file-changed、合意の記録の警告
├── records/
│   ├── agreement.ts         # 新規。合意した人、日付、根拠の検査。decide.ts から分ける
│   ├── finalize.ts          # 新規。確定の検査と、書き込む内容
│   ├── revoke.ts            # 新規。取り消しの検査と、書き込む内容
│   ├── effects.ts           # 新規。前後のバンドルを比べた影響
│   ├── show.ts              # finalize と revoke の可否、競合の情報
│   └── supersede.ts         # finalize を使う案内
├── cli/commands/            # finalize.ts、revoke.ts を追加。new.ts に --finalize
└── mcp/tools/records.ts     # propose_finalize、propose_revoke を追加。propose_supersede を削除

tests/finalize.test.ts、revoke.test.ts、effects.test.ts、competing.test.ts
tests/model/                 # 見直しの決まり。finalize と revoke の照合
skills/、docs/、.adaptrace/
```

**Structure Decision**: `finalize` と `revoke` は、書き込む内容の計算だけが違い、影響の計算と書き込みの順序は同じである。影響は `effects.ts` に分け、競合の情報の「選んだ場合の結果」でも使う。

## PRの分け方

前のPRのマージを待って、次のPRを作る。どれも `v4.0` に向ける。

1. **仕様、計画、タスク**
2. **確定**：ADR-151、モデル、`finalize`、`new --finalize`、`effects.ts`、`--strict` の合意の記録の警告。このリポジトリのADR-150を確定する
3. **取り消しと競合**：`revoke`、`validate` の競合のエラーと `fixed-file-changed`、`show`、`stale`、`impact`、`progress` の競合の表示
4. **MCPと案内**：`propose_finalize`、`propose_revoke`、`propose_supersede` の廃止、`supersede` と `migrate` の案内
5. **skillとドキュメント**：共通の節、`adaptrace-supersede`、参考訳、ガイド、`docs/spec/lifecycle.md` の英語版。ADR-151を確定する

`schema.md` と英語版、`CHANGELOG.md` は、それぞれのPRで更新する。PR 2と3の間は、確定を取り消せない。PR 2と4の間は、MCPの利用者にも `finalize` を案内するが、対応するツールがない。PR 2と5の間は、skillが確定を案内しない。途中の版をリリースしないので、どれも許容する。

## Complexity Tracking

違反はない。
