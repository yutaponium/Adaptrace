# Adaptrace Constitution

このファイルは、Spec Kitの計画と分析が参照する原則の一覧である。原則の正は `AGENTS.md` であり、
ここには内容を写さず、該当する節を示す（ADR-129）。`AGENTS.md` と食い違う場合は、`AGENTS.md` に従う。

## Core Principles

### I. Plain Markdown and OKF

データは常にプレーンなMarkdown（YAMLフロントマター）とし、OKFの仕様に従う。依存関係はフロントマターのキーで表し、
OKFの予約語を流用しない。

- 参照：`AGENTS.md` の「守る設計原則」の1〜4
- 計画は、独自のDBやクラウドサービスを前提にしてはならない

### II. No Dependency on a Specific LLM or Agent

特定のLLMやエージェントに依存しない。LLMを使う機能は、使わなくても他の機能が動くようにする。

- 参照：`AGENTS.md` の「守る設計原則」の5

### III. Never Rewrite User Documents Without Consent

ユーザーの文書を勝手に書き換えない。更新案を示し、適用は人が決める。

- 参照：`AGENTS.md` の「守る設計原則」の6
- 書き込む機能は、既定では差分を示すだけにし、`--write` などの人の操作で書き込む

### IV. Calculations in the CLI and MCP, Dialogue in Skills

計算、判定、材料の収集はCLIに作り、必要ならMCPのツールにする。利用者と対話しながら進める作業はskillにし、
skillには手順と判断の基準だけを書く。

- 参照：`AGENTS.md` の「CLI・MCPとskillの使い分け」（ADR-026）
- VS Codeの拡張機能も、判定をCLIに置き、CLIの出力を表示する（ADR-125）

### V. Tests and Checks Pass

新しい機能には、`tests/fixtures/` のOKFバンドルを使ったテストを追加する。`bun test`、`bun run lint`、
`bun run typecheck` が通ること。

- 参照：`AGENTS.md` の「コーディング規約」と「技術スタック」
- skillの試験は例外で、`tests/skills/<skill>/` に置く

### VI. Existing Rules Written Out Before Design

仕様と計画は、機能が従う既存の規則を、中身まで書き出さなければならない（MUST）。
規則の正は、データの形式とコマンドの仕様については `docs/spec/schema.md`、
判断の理由と細かい規則については `.adaptrace/decisions/` のADRとする（ADR-131）。

- `spec.md` の「Existing Rules」に、従う規則を要件（ER-###）として書く。
  「skill Xの基準にそろえる」「ADR-NNNのとおり」とだけ書いてはならない
- 計画は、`research.md` の「Existing Rules」に、機能が実行するCLIのコマンドと
  MCPのツールが断る条件を、コードから一覧にし、それぞれへの対応を決めなければならない。
  断る条件は、`src/checks/refusal.ts` の `REFUSAL_CODES` と使い方の誤りである。
  断られる選択肢を利用者に示さないことを優先する。
  事前に分からない条件だけを、断られたときの表示で扱う
- 計画は、2回の実行の間（プレビューと書き込みなど）に変わりうるものを挙げ、
  それぞれの検出の方法を決めなければならない。対象は、ファイル、記録、依存先である
- 理由：Spec Kitの最初の試行（`specs/001-vscode-record-quick-fix/`）で、
  これらが仕様と計画から漏れ、実装のレビューで重い指摘が多く出た（ADR-131）

### VII. Layered Sources

`src/` のファイルは層に分け、同じ層か下の層だけを読み込まなければならない（MUST）。
層は下から、基盤（`core/`）、検査（`checks/`）、機能（`records/`、`analysis/`、`backlog/`、`llm/`）、
出力（`output.ts`、`features.ts`）、入口（`cli.ts`、`mcp.ts`、`cli/`、`mcp/`）である（ADR-132）。

- 循環依存を作ってはならない。`cli/` と `mcp/` は互いを読み込んではならない
- 型だけの読み込み（`import type`）も、読み込みに数える。型の中の `import("...")` は使わず、`import type` を使う
- 計画は、「Project Structure」で、新しいファイルを置く層とディレクトリを決めなければならない。
  上の層の関数が下の層で必要になったら、関数を下の層に移す設計にする
- 層の向きを破る例外は認めない。必要なら、ADRで層の決まりを変える
- `bun run lint`（`scripts/check-deps.ts`）が、循環依存と層の向きを検査する

### VIII. One Place for Lifecycle Rules

文書の段階、できる操作、見直しの対象の判定は、1か所の共通の関数に置かなければならない（MUST）。
CLIのコマンドとMCPのツールは、判定の結果だけを使う（ADR-134、ADR-140）。

- コマンドの中で、`status`、`finalized`、`snapshot`、文書の型を直接調べて、段階やできる操作を判定してはならない
- 計画は、機能が使う共通の関数を挙げなければならない。足りない判定は、共通の関数に加える設計にする
- 決まりを変える機能では、`tests/model/` のモデルも変更し、`bun test` の検査を通す。
  コマンドの結果がモデルと一致することを、テストで確認する

### IX. Fix the Rule Before the Code

決まりの不具合が見つかったら、ADRとモデル（`tests/model/`）を先に修正し、その後でコードを修正しなければならない（MUST）。
個別のコマンドに例外を加えて対処してはならない（ADR-140）。

- 決まりは正しく、コードだけが誤っている場合は、コードを修正し、テストを加える
- 決まりを変えるときは、理由を示してメンテナーの確認を取る

## Additional Constraints

技術スタック、実行時の依存パッケージ、ドキュメントの言語と書き方は、`AGENTS.md` の次の節に従う。

- 「技術スタック」：TypeScriptとBun、Biome、`tsc --noEmit`、実行時の依存パッケージの範囲
- 「文書の書き方と用語」：日本語を正とする（ADR-003）。用語は用語集に従う
- Spec Kitの仕様（`spec.md`、`plan.md`、`tasks.md`）は、見出しをテンプレートの英語のままとし、本文を日本語で書く（ADR-129）

## Development Workflow

ブランチ、コミット、PR、操作の安全は、`AGENTS.md` の「コミットとPR」と「操作の安全」に従う。

- 公開APIとCLIの出力形式を変える場合は、`CHANGELOG.md` に書く
- `docs/STATUS.md` の未確定事項は、推測で埋めずに確認を取る

## Governance

- 設計原則を変える場合は、理由を示し、`.adaptrace/decisions/` にADRを作成してメンテナーの確認を取る
- 判断の理由はADRに書く。Spec Kitの `research.md` の判断の記録で代えない
- データの形式とコマンドの仕様の正は `docs/spec/schema.md` とする
- PRの前のレビューは、`CLAUDE.md` の「PRの前のレビュー」の手順に従う
- このファイルを変える場合は、`AGENTS.md` と食い違わないことを確認する。版は、原則の削除や意味の変更でメジャー、
  原則や節の追加でマイナー、文言の修正でパッチを上げる

**Version**: 1.3.0 | **Ratified**: 2026-12-19 | **Last Amended**: 2026-12-23
