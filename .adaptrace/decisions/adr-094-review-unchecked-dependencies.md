---
type: Decision
title: 見直しの記録は、確認から除いた依存先の版を書かない
decision_state: accepted
depends_on:
  - /decisions/adr-092-dependency-versions.md
  - /decisions/adr-088-dependency-hash.md
  - /decisions/adr-072-link-and-settle.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-11T03:57:55Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-11T04:21:44Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-11T04:21:44Z }
content_sha256: { frontmatter: "v2:9c991e7bd3da3933e4ea165ffb0f93c0579a96c2f5d352014b1232847a034188", body: "v2:c4f7e90cda57824044aba0fdbee325c796f5c9a64f1bc0f39a413d68a75d6cb3" }
dependency_versions:
  /decisions/adr-072-link-and-settle.md: { by: claude-code/claude-opus-5-5, at: 2026-12-04T03:19:37Z, of: 9c991e7b/c4f7e90c }
  /decisions/adr-088-dependency-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z, of: 9c991e7b/c4f7e90c }
  /decisions/adr-092-dependency-versions.md: { by: claude-code/claude-opus-5-5, at: 2026-12-11T02:48:05Z, of: 9c991e7b/c4f7e90c }
---

# 見直しの記録は、確認から除いた依存先の版を書かない

## 背景

- 見直しの記録（`review`、`link --reviewed`、`migrate --reviewed`）は、すべての依存先の今の版を `dependency_versions` に書いていた。書く前に、最後の見直しの後に変わった依存先を `--ack` で確認する（ADR-072、ADR-088）
- 2026-12-11の3回目の設計のレビューで、確認から除いた依存先の版も書いてしまうことが指摘された
  - 残す見直しの依頼の依存先：`review --keep-requests` と、`--because` で選ばなかった依頼である。依頼の内容をまだ判断していないのに、項目は「見直した」と記録された。依頼を手で削除すると、見直していない依存先が見直し済みになった
  - 廃止した依存先：`stale` は廃止した依存先と比べないので、確認からも除かれる。廃止中の変更をだれも見ていないのに、今の版が書かれた。廃止をやめて `stable` に戻しても、依存元は `stale` に示されなかった

## 決定

- 見直しの記録でも、次の依存先の項目は、編集と同じく残す。依存先の版は変えない。項目がなければ、書かない
  - 書き込みの後に残る見直しの依頼の `because` の文書
  - `status: deprecated` の依存先
- 見直しで文書の内容が変わったときは、ほかの編集と同じく、項目の `of` を新しい内容に移す（ADR-092）。版を残すので、依存先が変わっていれば `stale` に示される。`of` を移さないと、変わっていない依存先まで `since: content` として示される
- 依頼を済ませる見直しで、その依存先の今の版を書く
- `assess` の `verified` の更新案は、依頼を済ませないが、判定した依存先は見直したので今の版を書く
- 新しい文書と編集の記録は変えない

## 結果

- 依頼を残す見直しで、依頼の依存先の版は変わらない。最後の見直しの後に変わった依存先は、依頼と並んで示され続ける
- 廃止をやめた依存先の変更が、依存元の `stale` に示される
- 項目は保守的な方向にしか変わらない。既存のバンドルの変換は要らない
