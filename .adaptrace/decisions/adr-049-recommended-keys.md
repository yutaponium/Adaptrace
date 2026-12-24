---
type: Decision
title: 型ごとに推奨キーを決め、新しい文書を作るときだけ、ないキーを知らせる
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, sha256: { frontmatter: "v1:7f7867acf8f493d5c0390ec136ae306572769fb6edce2c6abba29fd803d26c8f", body: "v1:ff86c97ffcc193f602bb71f229c6cfe1f92ff1fc5422fb7c943021b7bb966b8d" } }
depends_on:
  - /decisions/adr-047-key-spelling.md
  - /decisions/adr-048-communication-type.md
content_sha256: { frontmatter: "v2:4e8af0bd2eaf2d570784444a2a4ed95366066919c3c50c656fa6a796e90110d3", body: "v2:ff86c97ffcc193f602bb71f229c6cfe1f92ff1fc5422fb7c943021b7bb966b8d" }
dependency_versions:
  /decisions/adr-047-key-spelling.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T19:56:13+09:00, of: 4e8af0bd/ff86c97f }
  /decisions/adr-048-communication-type.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, of: 4e8af0bd/ff86c97f }
---

# 型ごとに推奨キーを決め、新しい文書を作るときだけ、ないキーを知らせる

## 決定

- 型ごとに、新しい文書が持つべきキーを決める。正は `docs/spec/schema.md` の「推奨キー」の表。どれか1つがあればよい組もある（`Decision` の `derived_from` か `depends_on`）

| 型 | 推奨キー |
| --- | --- |
| `Requirement` | `derived_from` か `depends_on` |
| `Acceptance` | `satisfies`、`derived_from`、`depends_on` のどれか |
| `Decision` | `state`。`derived_from` か `depends_on` |
| `Task`、`Risk` | `state`、`owner` |
| `Change Request` | `received_at`、`requested_by`、`changes`、`state` |
| `Milestone` | `due` |
| `Meeting` | `occurred_at`、`participants` |
| `Communication` | `occurred_at`、`channel`、`participants` |

- ないキーは、新しい文書を作るツールだけが知らせる。今はMCPの `propose_document` の `missingRecommended` で、コードは `missing-recommended`。CLIの新規作成のコマンドを作ったら、そこでも知らせる
- `validate` は調べない
- 空の文字列と空のリストは、ないものとみなす。値の正しさは調べない。`state` の値の一覧は未確定事項であるため

## 理由

- 記録するときにキーが欠けると、後で変更があったときに、由来や担当をたどれない。漏れを防ぐには、記録するその場で知らせるのがよい
- `validate` で調べると、既存のバンドルに警告が増える。このリポジトリの `.adaptrace/` でも、47件中14件（依存関係のないADR）に出る。警告が増えると、本当の問題が埋もれる
- 型ごとのキーは、プロジェクトによって違いうる。警告にとどめ、書くかどうかは人が決める

## 検討した他の案

- `validate` で常に調べる：既存のバンドルとCIに警告が増える
- `validate` のオプションで調べる：使い方が増える割に、記録の時点での漏れを防ぐ目的には効かない。必要になったら追加する
- 推奨キーをバンドルごとに設定できるようにする：設定の置き場所（OKFの拡張）を決める必要がある。使われ方を見てから検討する
