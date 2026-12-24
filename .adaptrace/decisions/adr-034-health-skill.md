---
type: Decision
title: ヘルスチェックの結果は、skillが項目ごとに扱いを利用者と決め、承認された修正だけを書く
decision_state: accepted
created: { by: claude-code/opus-5.5, at: 2026-11-26T10:19:55+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/opus-5.5, at: 2026-11-26T10:19:55+09:00, migrated: true }
generated: { by: claude-code/opus-5.5, at: 2026-11-26T10:19:55+09:00, sha256: { frontmatter: "v1:2f5de97ab0e4967cda4bdc35ab4960f6e658baa0382e79bddc4595c1cf270e07", body: "v1:34d64844878b8852f93bf08a49a572fe9e9a8a6c35cfea2520e7c2cdc4543b7c" } }
depends_on:
  - /decisions/adr-032-supersede-skill.md
  - /decisions/adr-033-health.md
content_sha256: { frontmatter: "v2:38f88701f31abb28f169d24514482d15de71df5db2ee583b3386e918e8282997", body: "v2:34d64844878b8852f93bf08a49a572fe9e9a8a6c35cfea2520e7c2cdc4543b7c" }
dependency_versions:
  /decisions/adr-032-supersede-skill.md: { by: claude-code/opus-5.5, at: 2026-11-26T02:28:47+09:00, of: 38f88701/34d64844 }
  /decisions/adr-033-health.md: { by: claude-code/opus-5.5, at: 2026-11-26T09:50:45+09:00, of: 38f88701/34d64844 }
---

# ヘルスチェックの結果は、skillが項目ごとに扱いを利用者と決め、承認された修正だけを書く

## 決定

- `accordant health` と `accordant validate` の結果を整理する作業を、skill `accordant-health` で支援する。検出はCLIが行い（ADR-033）、skillは項目ごとの扱いを利用者と決める
- 項目を区分ごとに数えて示し、どの区分から整理するかを利用者に尋ねる。おすすめは、エラー、デッドロック、廃止した文書への依存、冗長な依存、孤立した文書、そのほかの警告の順である
- 項目ごとに、関係する文書の本文を読み、おすすめの扱いと理由を示す。決めるのは利用者である。差分を示し、承認を得てから修正する
- 変えるのは、扱いを決めた項目のキーだけにする。本文と `generated` は変えない。依存関係のキーや `status` だけを変えても、本文の意味は変わらないため。これはADR-032と同じ扱いである
- 依存関係を新しく張るときは、本文か利用者の説明を根拠にする

## 理由

- `health` の項目は、どれもエラーではない。冗長な依存も、直接の関係を明示するために残すことがある。そのため、一括で修正せず、項目ごとに利用者が決める
- エラーとデッドロックは、`validate` の失敗や作業の停止につながるので、先に整理するよう勧める
- `generated` を変えると、依存する文書が見直しの対象になり、整理の作業が新しい見直しを生む

## 検討した他の案

- CLIに、項目を自動で修正するオプション（`health --fix` など）を加える：どの項目を修正するかは文書の意味によるので、機械的には決められない。設計原則6にも反する
- そのままにすると決めた項目を、次から示さないよう記録する：記録の形式を決める必要がある。使われ方を見てから検討する
