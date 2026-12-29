# Implementation Plan: 合意した内容を版として残す

**Branch**: `docs/spec-snapshot`（`v4.0` 向け） | **Date**: 2026-12-29 | **Spec**: [spec.md](./spec.md)

## Summary

項のディレクトリか、更新中の文書から、版の下書きを作る `snapshot` を作る。版の `finalize` と `revoke`、原本を渡す `--original`、改めた条項を選ぶ `--member`、合意していない変更の印も使えるようにする。
段階、できる操作、前後を比べる影響は、機能3までの共通の関数で決める。未完了、暫定版、最後に合意した内容の判定を、共通の関数として加える。
本文の結合は、元の文字列の一部だけを書き換える。LLMも、新しい依存パッケージも使わない。

## Technical Context

**Language/Version**: TypeScript（`strict`、`noUncheckedIndexedAccess`）。ランタイムとテストはBun

**Primary Dependencies**: 既存の依存パッケージだけ。リンク先の位置は、`mdast-util-from-markdown` の拡張の仕組みで取得する（[research.md](./research.md) のR7）

**Storage**: Markdownの文書と、`references/` に置くファイルの写し。データの形式は `format: 3` のまま変えない（[data-model.md](./data-model.md)）

**Testing**: `bun test`。モデルとの照合、書き込みの中断、結合の例、断る条件ごとの確認（[research.md](./research.md) のR13）

**Target Platform**: Linux、macOS、Windows

**Project Type**: CLIとMCPサーバー

**Performance Goals**: 1000件の文書のバンドルで、200件の項からなる版の作成と確定のプレビューを、それぞれ3秒以内に示す（SC-010）

**Constraints**: 1つの文書の書き込みで、作成か確定が完了する。写しは、その前に置く。発行元、項、依存元には書かない。どのPRをマージした時点でも、CIが通る

**Scale/Scope**: 1回の実行で作るか確定する版は1つ

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Plain Markdown and OKF**：満たす。加えるのは独自のキーだけで、写しはOKFの `references/` の慣例に従う。OKFの予約語の意味は変えない
- **II. No Dependency on a Specific LLM or Agent**：満たす。結合にも比較にも、LLMを使わない
- **III. Never Rewrite User Documents Without Consent**：満たす。`--write` がなければ示すだけである。発行元と項には書かない。使わなくなった写しも削除しない
- **IV. Calculations in the CLI and MCP, Dialogue in Skills**：満たす。収集、比較、判定はCLIに置く。skillは、古い案内の修正だけを行う
- **V. Tests and Checks Pass**：満たす。検査の方法は [research.md](./research.md) のR13に書いた
- **VI. Existing Rules Written Out Before Design**：満たす。`spec.md` のER-001〜ER-021と、[research.md](./research.md) の「Existing Rules」に書いた
- **VII. Layered Sources**：満たす。下の「Project Structure」で層を決めた
- **VIII. One Place for Lifecycle Rules**：満たす。判定ごとの関数を [contracts/functions.md](./contracts/functions.md) に挙げた。仮の判定 `judgeNow` を削除する
- **IX. Fix the Rule Before the Code**：満たす。ADRにない決まりと、モデルの不具合は、PR 2でADR-152とモデルに書いてから実装する

Phase 1の設計の後に再び確認した。違反はない。

## Existing Rules Check

*GATE (Adaptrace, ADR-131): Must pass before Phase 1 design. Re-check after Phase 1 design.*

- [x] Refusals of every command run are listed, each with a decision (research.md "Existing Rules")
- [x] The ADRs and docs/spec/schema.md sections touched are listed, and each rule is in spec.md (ER-###)
- [x] What may change between two runs is listed, each with how it is detected

## Project Structure

### Documentation (this feature)

```text
specs/006-snapshot-versions/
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

**Layers**: `snapshot.ts`、`origin.ts`、`contents.ts`、`agreed.ts`、`rewrite.ts` は `core/`。`unfinished.ts`、`version-check.ts` は `checks/`。`assemble.ts`、`file-copies.ts`、`members.ts` と、計画の `snapshot.ts` は `records/`。`commands/snapshot.ts` は `cli/`

```text
src/
├── core/
│   ├── snapshot.ts          # 新規。snapshot のキーの読み書き
│   ├── origin.ts            # 新規。origin のキーの読み取り
│   ├── contents.ts          # 新規。index.md から章と項の並びを求める
│   ├── agreed.ts            # 新規。最新の版、最後に合意した内容、印、暫定版
│   ├── rewrite.ts           # 新規。見出しとリンクの書き換え
│   ├── finalized.ts         # file、members を加える
│   ├── look.ts              # 版では、前の版の見え方も書く
│   └── write-file.ts        # ファイルを写し、SHA-256を確認する
├── checks/
│   ├── unfinished.ts        # 新規。未完了の項
│   ├── version-check.ts     # 新規。版の validate の検査
│   ├── actions.ts           # judgeNow を削除。候補の表示、中止した版の取り消し
│   ├── refusal.ts           # 5つのコード
│   └── set-keys.ts          # origin を許す
├── records/
│   ├── snapshot.ts          # 新規。版の計画
│   ├── assemble.ts          # 新規。本文の結合
│   ├── file-copies.ts       # 新規。写しの計画
│   ├── members.ts           # 新規。--member の検査
│   ├── finalize.ts          # 版、--original、--member
│   └── revoke.ts、show.ts、supersede.ts
├── analysis/                # list.ts、coverage.ts、health.ts、unrecorded.ts
├── cli/                     # commands/snapshot.ts を追加。shared.ts の書き込みを広げる
└── mcp/tools/records.ts     # propose_snapshot を追加

tests/snapshot.test.ts、assemble.test.ts、agreed.test.ts、version-check.test.ts
tests/fixtures/              # 結合の例
tests/model/                 # 未完了の決まり、snapshot と --member の照合
docs/、README.md、.adaptrace/
```

**Structure Decision**: `snapshot` と `finalize --original` は、写しの計画と書き込みが同じなので、`file-copies.ts` に分ける。最後に合意した内容は、`list`、`stale`、`validate`、`snapshot`、`finalize` が使うので、一番下の層に置く。

## PRの分け方

前のPRのマージを待って、次のPRを作る。どれも `v4.0` に向ける。

1. **仕様、計画、タスク**
2. **決まりと共通の判定**：ADR-152、モデル、`core/` の `snapshot.ts`、`origin.ts`、`contents.ts`、`agreed.ts`、`checks/unfinished.ts`
3. **版の作成**：`snapshot`、本文の結合、写し、`origin` の記録、`unrecorded` と `fixed-file-changed` の写しの扱い
4. **版の確定と取り消し**：`judgeNow` の削除、版の `finalize` と `revoke`、`--original`
5. **改定と、合意していない変更**：`--member`、印、`validate`、`coverage`、`health`、候補の表示
6. **MCPとドキュメント**：`propose_snapshot` など、ガイド、README、`lifecycle.md`、古い案内の削除。ADR-152を確定する

`schema.md` と英語版、`CHANGELOG.md` は、それぞれのPRで更新する。PR 2のモデルの変更は、実装を照合する前に、モデルだけの検査に合格させる。

PR 3と4の間は、作った版を確定できない。PR 4と5の間は、覚書で改めた条項を記録できない。PR 6までは、MCPの利用者に対応するツールがない。途中の版をリリースしないので、どれも許容する。

## Complexity Tracking

違反はない。
