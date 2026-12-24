---
type: Decision
title: 重なる変更要求が両立できるかは、LLMに4つに分けて判定させ、協議の材料にする
decision_state: accepted
created: { by: claude-code/opus-5.5, at: 2026-11-25T20:30:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/opus-5.5, at: 2026-11-25T20:30:00+09:00, migrated: true }
generated: { by: claude-code/opus-5.5, at: 2026-11-25T20:30:00+09:00 }
depends_on:
  - /decisions/adr-013-llm-assess.md
  - /decisions/adr-023-changes-key.md
verified: { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00, sha256: { frontmatter: "v1:7d4466d2ec1db2f842dbcd32befc474c7e166779875a66ccdbc9188c63918b66", body: "v1:f8e11bd39ddbaec073aec3dbd78267916b5a84ca46965b61ab5a244dc64ba36e" } }
content_sha256: { frontmatter: "v2:3381e9ee33a0a28402a759f3d5abe0aa4341beee56d80224ab18210cd656651d", body: "v2:f8e11bd39ddbaec073aec3dbd78267916b5a84ca46965b61ab5a244dc64ba36e" }
dependency_versions:
  /decisions/adr-013-llm-assess.md: { by: claude-code/opus-5.5, at: 2026-10-29T12:00:00+09:00, of: 3381e9ee/f8e11bd3 }
  /decisions/adr-023-changes-key.md: { by: claude-code/opus-5.5, at: 2026-11-25T18:30:00+09:00, of: 3381e9ee/f8e11bd3 }
---

# 重なる変更要求が両立できるかは、LLMに4つに分けて判定させ、協議の材料にする

## 決定

- `accordant conflicts` に `--llm <コマンド>` を付けると、重なる組ごとに、2つの変更要求が両立できるかをLLMに判定させる。LLMの呼び出し方は、ADR-013と同じにする。`--jobs`、`--timeout`、`ACCORDANT_LLM` も同じ
- 判定は次の4つにする。理由と、協議で決めるべき点（`decide`）を添えさせる
  - `conflict`：一方を行うと他方に反する。または、両方を求めるとおりには行えない
  - `duplicate`：同じことを求めている（別の言葉や、別の人からでも）
  - `compatible`：両方を行える
  - `unclear`：文書だけでは判断できない
- LLMに渡す材料は次のとおりにする
  - 2つの変更要求の全文
  - 両方が変える文書（共通の起点）の全文。共通の起点がない組では、それぞれの起点の全文
  - 両方が届くそのほかの文書は、パスと表示名だけ
- 出力には、組ごとの判定と、判定ごとの数を示す。LLMの判定であり、決定ではないことを書く。何も書き込まない
- LLMが失敗したか、答えが読めない組は、エラーとして示し、終了コードを1にする
- `--llm` も `ACCORDANT_LLM` もなければ、これまでどおり重なりだけを示す（設計原則5）。`ACCORDANT_LLM` は、`assess` や `estimate` と同じく、`--llm` の代わりになる
- MCPでは、LLMを呼ばない。ツール `conflicts_context` で、組ごとに読む文書のパス、パスごとの全文（1回ずつ）、判定の手順を返し、判定はエージェントが行う（ADR-012、`estimate_context` と同じ）

## 理由

- 影響範囲が重なっても、矛盾しているとは限らない。協議の会議を開くべき組を絞るには、内容を読んで判断する必要がある
- 別の担当者から別の経路で、同じ要求が届くことも多い。重複は、矛盾とは協議の仕方が違う（一方を取り下げる）ので分ける
- 決めるべき点を添えさせるのは、段階Cの会議の議題に使うためである
- 変更要求と共通の起点があれば、両立できるかはおおむね判断できる。重なる文書をすべて渡すと、大きなバンドルでプロンプトが長くなり、費用と時間がかかる。そのほかの文書は表示名だけで、届く範囲を伝える

## 検討した他の案

- 3つに分ける（`conflict`、`compatible`、`unclear`）：単純だが、重複を矛盾と区別できない
- 重なる文書すべての全文を渡す：材料は増えるが、プロンプトが長くなる
- MCPのツールの中でLLMを呼ぶ：MCPサーバーは読み取りと提案だけにする（ADR-012）
