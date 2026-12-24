---
type: Decision
title: MCPに、依存関係の変更、見直しの依頼を済ませること、見直しの記録、判断の置き換えの提案のツールを追加し、ツールの説明文を短くする
decision_state: accepted
depends_on:
  - /decisions/adr-072-link-and-settle.md
  - /decisions/adr-012-mcp-server.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-07T16:50:26Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-07T16:50:26Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-07T16:50:26Z, sha256: { frontmatter: "v1:21136820236aa22828cfe0a36c6ebfb21467b72424efb1809639713342175b5e", body: "v1:51a8949397d448ee9debbe736cc890ba576e8b64e94f946b0658a749c8bc16bb" } }
content_sha256: { frontmatter: "v2:ca19cfd6924fbd432983bc8e8b28ba04852ff666fe6b879b23b5dfc297bbf82e", body: "v2:51a8949397d448ee9debbe736cc890ba576e8b64e94f946b0658a749c8bc16bb" }
dependency_versions:
  /decisions/adr-012-mcp-server.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: ca19cfd6/51a89493 }
  /decisions/adr-072-link-and-settle.md: { by: claude-code/claude-opus-5-5, at: 2026-12-04T03:19:37Z, of: ca19cfd6/51a89493 }
---

# MCPに、依存関係の変更、見直しの依頼を済ませること、見直しの記録、判断の置き換えの提案のツールを追加し、ツールの説明文を短くする

## 背景

ADR-072で、依存関係を変える `link` と、見直しの依頼を済ませる `settle` をCLIに追加した。MCPに `link` に当たるツールを追加するかは、残る課題とした。

2026-12-08の監査で、次のことが分かった。

- CLIの書き込みのコマンド（`link`、`settle`、`stamp`、`supersede`）に当たる機能を、MCPでは `propose_update` 1つが担っている
- MCPで依存関係のキーを変えると、`generated` を書き、見直しの依頼を書かない。CLIの `link` と記録の意味が違う
- MCPでは、判断の置き換え（`supersede`）ができない
- シェルを使えないクライアントでは、MCPが唯一の書き込みの手段である。12のskillは書き込みにCLIを使うので、MCPの書き込みのツールを使うのは、skillを使わない場合だけである
- `propose_update` の説明文は1,885文字ある。その約半分は、見直しの依頼を済ませる手順である。`stale` の説明文にも同じ手順がある

MCPのツールの定義（名前、説明文、入力の定義）は、多くのクライアントで会話の毎回の要求に含まれる。19のツールで約22,400文字（約5,600トークン）ある。

## 決定

- MCPに、次の4つの提案のツールを追加する。CLIの同じ名前のコマンドと同じ処理を使う
  - `propose_link`：依存関係の変更（`link`）
  - `propose_settle`：見直しの依頼を済ませる（`settle`）
  - `propose_stamp`：内容の変更か、見直しの記録（`stamp`、`stamp --verified`）
  - `propose_supersede`：判断の置き換え（`supersede`）
- ADR-012に従い、どのツールもファイルに書き込まない。新しい内容、差分、`validate` の結果を返す
- `propose_update` は、本文と、依存関係以外のキーの変更に絞る。依存関係のキー、`review_requested`、`review: true` の扱いは、2段階で移す
  - v2.x：今までどおり動かす。説明文では新しいツールを勧め、詳しい規則は新しいツールの説明へ移す
  - v3.0.0：`propose_update` から、依存関係のキー、`review_requested` の変更、`review: true` を削除する。互換性のない変更なので、メジャーバージョンで行う
- すべてのツールの説明文を、ツールを選ぶための要点と、結果の読み方に絞る。仕様（`docs/spec/schema.md`）に書いてある詳細は削る

## 理由

- CLIとMCPで、依存関係の変更と見直しの記録の意味がそろう。シェルのないクライアントでも、ADR-072のとおりに記録できる。特定のエージェントに依存しない（設計原則5）
- 1つのツールが1つの目的だけを持つので、説明文が短くなり、エージェントが誤りにくい
- 処理はCLIと共通にするので、規則が2か所に分かれない
- ツールの定義の量は、4つの追加で増えるが、`propose_update`、`stale` などの説明文の短縮で、ほぼ相殺できる見込みである

## 検討した他の案

- ツールは追加せず、`propose_update` の中でCLIと同じ処理を使う：説明文が短くならない。`supersede` はMCPでできないまま。依存関係を変えたときの記録が変わるので、互換性のない変更になる
- MCPから書き込みの提案（`propose_document`、`propose_update`）を削除し、書き込みはCLIだけにする：定義は最も少ない。ただし、シェルのないクライアントで、文書を作ることも変えることもできなくなる
- 詳しい規則をMCPのリソースに移し、説明文からは参照だけにする：エージェントがリソースを読まなければ、規則を知らないまま使う

## 残る課題

- 実装、仕様（`docs/spec/schema.md`）への反映、CHANGELOGへの記載
- 説明文の短縮の後に、ツールの定義の量を測り、この決定の見込みと比べる
- v3.0.0での `propose_update` の機能の削除
