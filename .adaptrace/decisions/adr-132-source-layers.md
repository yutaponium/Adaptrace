---
type: Decision
title: ソースの層と依存の向きを決め、循環依存をなくす
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-12-18T19:22:37Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
depends_on:
  - /decisions/adr-012-mcp-server.md
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-125-vscode-extension.md
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-18T19:22:37Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-18T19:22:37Z }
content_sha256: { frontmatter: "v2:e75aadfb192d7741b9d463bcd792e504c0dabe93d8a04dc7232972e35ba7d99d", body: "v2:9dca6b43743bde48b3f8c62a533b944a30b533c340cd219d59139dde4243b856" }
verified: { by: claude-code/claude-opus-5-5, at: 2026-12-18T19:22:51Z }
dependency_versions:
  /decisions/adr-012-mcp-server.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: e75aadfb/9dca6b43 }
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: e75aadfb/9dca6b43 }
  /decisions/adr-125-vscode-extension.md: { by: claude-code/claude-opus-5-5, at: 2026-12-17T04:39:40Z, of: e75aadfb/9dca6b43 }
---

# ADR-132: ソースの層と依存の向きを決め、循環依存をなくす

## 状況

- `src/` の直下に `.ts` が56個並んでいる。名前から置き場所を推測しにくい
- 循環依存が2組ある（2026-12-19に `src/` の `import` を調べた）
  - 4つの組：`bundle` → `config` → `stamps` → `graph` → `bundle`。`config` は `stamps` の `zoneOffset`（時刻の関数）だけを読む
  - 8つの組：`validate`、`drift`、`conformance`、`stamp`、`propose`、`first-version`、`health`、`health-kept`。主な辺は次のとおり
    - `drift` と `conformance` が互いを読む。`conformance` が読むのは、`drift` の記録の読み取りの関数（`latestRecords`、`wellFormedRecord` など）
    - `conformance` が `stamp` の `withErrors` を読み、`stamp` が `conformance` の `entryCheck` を読む
    - `health` と `health-kept` が互いを読む。`health-kept` は `health` の型だけを読む
    - `health-kept` が `stamp` の `recordStamp` を読む
- 層の向きの例外が1か所ある。MCPの `src/mcp/tools/records.ts` が、CLIの `src/cli/commands/migrate.ts` の `migrateToJson` を読む
- 構成と依存の向きの決まりが、constitutionにもCIにもない。そのため、Spec Kitの計画（ADR-129、ADR-131）でも、置き場所を確認できなかった

## 決定

### 1. 層と依存の向き

`src/` を次の層に分ける。読み込んでよいのは、同じ層か下の層だけとする。

| 層 | ディレクトリ | 置くもの（例） |
| --- | --- | --- |
| 1. 基盤 | `src/core/` | バンドルの読み込み、フロントマター、スキーマ、依存グラフ、リンク、ハッシュ、時刻、設定（`bundle`、`frontmatter`、`schema`、`graph`、`links`、`hash`、`yaml-shape`、`config`、`seen`、`history`） |
| 2. 検査 | `src/checks/` | 規則の検査と、書き込む前の確認（`validate`、`drift`、`conformance`、`health`、`health-kept`、`write-check`、`refusal`） |
| 3. 機能 | `src/records/`、`src/analysis/`、`src/backlog/`、`src/llm/` | 記録と書き込み（`stamp`、`review`、`link`、`set`、`supersede`、`migrate` など）、分析（`impact`、`progress`、`estimate`、`coverage` など）、Backlog.mdとの変換、LLMを使う機能（`assess`、`extract`） |
| 4. 出力 | `src/output.ts`、`src/features.ts` など | 複数の機能の出力の形 |
| 5. 入口 | `src/cli/`、`src/mcp/` | CLIとMCPサーバー。互いを読まない |

- 3の機能のディレクトリどうしは、互いを読んでよい。ただし循環は作らない
- 個々のファイルの置き場所は、移すPRで決める。表の例は目安とする
- VS Codeの拡張機能（`editors/vscode/`）は、今どおり `src/` を読まず、CLIを呼ぶ（ADR-125）

### 2. 循環依存をなくす

- 4つの組：時刻の関数（`zoneOffset` など）を `stamps.ts` から新しい `time.ts` に移す。`config` は `time` を読む
- 8つの組
  - 記録の読み取りの関数（`latestRecords`、`wellFormedRecord`、`newestEntries`、`hasRequests` など）を、`drift.ts` から新しいファイル（例：`record-read.ts`）に移す
  - `withErrors` と `recordStamp` を、`stamp.ts` から検査の層か基盤の層に移す
  - `HealthCode` と `HealthFinding` を、`health-kept` が読める場所に移す
  - `propose` の `missingRecommended` を、検査の層に移す
- MCPの例外：`migrateToJson` を、`src/output.ts` に移す

### 3. CIで検査する

- `scripts/check-deps.ts` を作り、`src/` の `import` から、循環依存と層の向きの違反を検出する。依存パッケージは追加しない
- `package.json` の `lint` から実行し、CIで失敗させる
- `import type` も数える。型だけの読み込みでも、置き場所の決まりとしては同じに扱う

### 4. Spec Kitのconstitutionに加える

- 原則「VII. Layered Sources」を加える。層と依存の向き、循環依存を作らないこと、新しいファイルを置く層を計画の「Project Structure」で決めることを書く
- 計画の「Complexity Tracking」で、例外を書かずに層の向きを破ってはならない

## 進め方

外から見える動作は変えない。テスト、CLIの出力、MCPのツールは同じにする。PRを3つに分ける。

1. 循環依存をなくし、MCPの例外を直す。`scripts/check-deps.ts` で循環依存だけを検査する
2. ファイルを層のディレクトリに移す（`git mv`）。`scripts/check-deps.ts` で層の向きも検査する。`AGENTS.md` の「ディレクトリ構成」を更新する
3. constitutionに原則VIIを加える（v1.2.0）

ADRとほかの記録の文書に書かれた古いパス（`src/drift.ts` など）は、記録なので書き換えない（AGENTS.mdの「既存の記述との関係」）。

## 理由

- 層の向きを決めると、変更の影響が下の層から上の層へ一方向に限られる。下の層の変更で、上の層の試験だけを見ればよい
- 循環依存は、1つを変えたときの影響を予測しにくくする。今は2組で、関数の移動で解ける規模である
- ディレクトリで層を表せば、`import` のパスを見るだけで向きの違反が分かる。CIで機械的に検査できる
- constitutionだけではAIの判断に頼る。CIで検査すれば見落としがない（ADR-131の続き）

## 採らなかった案

- 依存の検査に、`dependency-cruiser` や `madge` を使う：依存パッケージを増やさない方針（AGENTS.md、ADR-012）。必要な検査は小さなスクリプトで足りる
- ファイルを移さず、循環依存だけをなくす：置き場所の分かりにくさが残り、層の向きを機械で検査できない
- 1つのPRで全部行う：ファイルの移動と関数の移動が混ざると、レビューで変更を追いにくい
- モノレポにして、層ごとにパッケージを分ける：今の規模では手間に見合わない
