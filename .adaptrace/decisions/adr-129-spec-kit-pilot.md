---
type: Decision
title: 仕様駆動開発をSpec Kitで試行する
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-12-18T17:22:23Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
depends_on:
  - /decisions/adr-125-vscode-extension.md
  - /decisions/adr-003-docs-language.md
  - /decisions/adr-002-backlog-md-format-only.md
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-18T17:22:23Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-18T17:22:23Z }
content_sha256: { frontmatter: "v2:a10fd2dee8445a25e2e4ea61679ec9eae6c15c8a3238949e88ab32c39b5f3df7", body: "v2:e07290050d09d165cf5144f640c5ad8d13c7477bec13367f020dcb1c18dd6af5" }
verified: { by: claude-code/claude-opus-5-5, at: 2026-12-18T17:22:29Z }
dependency_versions:
  /decisions/adr-002-backlog-md-format-only.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: a10fd2de/e0729005 }
  /decisions/adr-003-docs-language.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: a10fd2de/e0729005 }
  /decisions/adr-125-vscode-extension.md: { by: claude-code/claude-opus-5-5, at: 2026-12-17T04:39:40Z, of: a10fd2de/e0729005 }
---

# ADR-129: 仕様駆動開発をSpec Kitで試行する

## 状況

- 機能の論点は、実装を始めてからPRのレビューで見つかることが多い。仕様の段階で論点を整理する手順がない
- Adaptraceは、仕様駆動開発（SDD）のツールの上流になる構想を検討している（`docs/STATUS.md` の未確定事項）。各ツールの仕様の形式と運用を、実際に使って確かめる必要がある
- 試行の対象には、VS Codeの拡張機能の次の版の候補「記録のQuick Fix」（ADR-125）を選んだ。記録する人（`--by`）の決め方、未保存のバッファーの扱い、断られたときの表示など、決めることが多いためである

## 決定

- 仕様駆動開発のツールに、Spec Kit（`github/spec-kit`）を使う。版はv1.5.1。ライセンスはMIT
- 最初は1つの機能（記録のQuick Fix）で試行する。ほかの機能に広げるかは、試行の後に決める
- Spec Kitが作るファイルを、リポジトリにコミットする
  - `.specify/`：テンプレート、スクリプト、原則（`.specify/memory/constitution.md`）
  - `.claude/skills/speckit-*/`：Claude Codeのskill
  - `specs/<番号-機能名>/`：機能ごとの仕様（`spec.md`、`plan.md`、`tasks.md` など）
  - Spec Kitのコードの写しになるので、著作権表示とライセンスを `THIRD_PARTY_NOTICES.md` に残す（設計原則7）
- Spec Kitのskillは、利用者が `/speckit-*` で呼んだときだけ動かす（`--no-model-invocation`）。エージェントが自分の判断で仕様の作成を始めないようにするためである
- Spec Kitのイベント（`.claude/settings.json` へのhookの登録）は使わない（`--events false`）
- `CLAUDE.md` と `AGENTS.md` を書き換える拡張機能（`agent-context`）は、インストールしない
- 原則（constitution）には、`AGENTS.md` の設計原則と決まりを参照する形で書く。内容を写さない。正は `AGENTS.md` のままとする
- 役割を次のように分ける
  - 判断の理由：これまでどおりADRに書く。Spec Kitの `research.md` の判断の記録で代えない
  - データの形式とコマンドの仕様：これまでどおり `docs/spec/schema.md` を正とする
  - 機能ごとの仕様：Spec Kitの `spec.md`、`plan.md`、`tasks.md` に書く
- 仕様の見出しはテンプレートの英語のままとし、本文を日本語で書く（ADR-003）
- PRの前のレビュー（ADR-017、ADR-044）は変えない

## 理由

- Spec Kitは、Claude Codeのskillとして使え、エディターを替える必要がない
- 既存のプロジェクトに途中から導入する手順が、公式に用意されている。これまでの機能の仕様をさかのぼって書く必要がない
- ライセンスがMITで、Adaptraceと同じである
- 調査した範囲で、利用者が最も多い（GitHubのスター約15.6万、2026-12-16）。Adaptraceの連携の対象としても優先度が高い

## 採らなかった案

- cc-sdd：Kiroと同じ形式（`.kiro/specs/`）をClaude Codeで使える。Spec Kitより利用者が少ない
- OpenSpec：変更提案（`openspec/changes/`）の考え方が変更要求に近い。今回は利用者の多いSpec Kitを先に試す
- Kiro：エディターを替える必要がある
- Spec Kitのファイルを手元だけに置く：原則（constitution）が `.specify/memory/` にあるため、リポジトリに残らない。試行の経緯をPRで確認できない

## 影響

- 試行の後に、仕様をどこまで残すかを決める。Spec Kitは、機能の仕様を残し続ける運用と、原則だけを残す運用を示している
- Spec Kitを更新するときは、`specify integration upgrade claude` を使う。保存した設定（`--no-model-invocation`、`--events false`）は、そのときに再び適用される
- 新しい環境で使うには、Specify CLI（`uv tool install specify-cli`）が必要である
