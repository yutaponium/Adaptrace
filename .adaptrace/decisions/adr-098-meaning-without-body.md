---
type: Decision
title: 本文が同じでも、変わった依存先か見直しの依頼がある文書では、意味の変わった見直しを記録できる
decision_state: accepted
depends_on:
  - /decisions/adr-077-review-command.md
  - /decisions/adr-088-dependency-hash.md
  - /decisions/adr-093-link-meaning-changed.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T06:45:49Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-13T06:45:49Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T06:45:49Z }
content_sha256: { frontmatter: "v2:9fc5ec7a57c215a0a6f050c1a3652e3b51bdf8eeda5e314398f098282e66cc4f", body: "v2:0015c5333087fc461ee671827b54fcb0379f2e66ab07436cdbb1c83f944cfa2a" }
dependency_versions:
  /decisions/adr-077-review-command.md: { by: claude-code/claude-opus-5-5, at: 2026-12-07T17:44:14Z, of: 9fc5ec7a/0015c533 }
  /decisions/adr-088-dependency-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z, of: 9fc5ec7a/0015c533 }
  /decisions/adr-093-link-meaning-changed.md: { by: claude-code/claude-opus-5-5, at: 2026-12-11T03:54:26Z, of: 9fc5ec7a/0015c533 }
---

# 本文が同じでも、変わった依存先か見直しの依頼がある文書では、意味の変わった見直しを記録できる

## 背景

- 依存先が変わり、本文はそのままでも、文書の意味が変わったと判断する場面がある。例：依存先の要件の範囲が狭まり、タスクの本文は同じでも対象が変わった
- この判断を依存元に伝える方法が分かりにくかった
  - `review --meaning-changed` は、内容が変わっていないと断り、`--meaning-changed` を外すよう案内していた
  - `stamp` も、内容が変わっていないと断り、`review` を案内していた
  - 伝えるには、`review --ack` の後に `stamp` を実行する2段階が要り、どこにも案内がなかった
- `link --reviewed --meaning-changed` は、本文が同じでも `generated` を書ける（ADR-093）。意味の変更は本文の変更を伴う、という前提はすでに崩れていた
- 2026-12-11の4回目の設計のレビューで指摘された（A1）

## 決定

1. 意味の変更は、本文の変更を伴わなくてもよい。依存先の変更で意味が変わることがある
2. `review --meaning-changed` は、内容が記録のときのままでも、次のどちらかに当たる文書では記録する。`generated` を書き、依存元を見直しの対象にする
   - 最後の見直しの後に変わった依存先がある（`stale` の `older-than-dependency`）
   - 見直しの依頼がある
3. 記録の前の確認（`--ack`）は、今と同じく行う
4. どちらにも当たらない文書は、今と同じく断る。見直すきっかけがなく、意味が変わる理由がないためである
5. `migrate --reviewed --meaning-changed` も同じ条件にする。MCPの `propose_review` と `propose_migrate` も同じである
6. `stamp` が内容が変わっていないと断るメッセージで、依存先の変更で意味が変わったときは `review --meaning-changed` を使うよう案内する

## 結果

- 依存先の変更で意味が変わったことを、1つの記録で依存元に伝えられる
- `review` と `link --reviewed --meaning-changed` の扱いがそろう

## 見送った案

- メッセージで2段階の手順（`review --ack` の後に `stamp`）を案内するだけの案：記録が2つになり、手順も分かりにくい。`link --reviewed --meaning-changed` との扱いの違いも残るので採らない
- `stamp` で、内容が同じでも `generated` を書けるようにする案：`stamp` は見直しでない記録なので、変わった依存先は見直していないまま残る。依存元にだけ変更を伝えることになり、文書自身の見直しの状況と食い違うので採らない
