---
type: Decision
title: sync の取り込みで依存関係だけが変わったときは、link と同じく記録する
decision_state: accepted
depends_on:
  - /decisions/adr-011-backlog-sync.md
  - /decisions/adr-072-link-and-settle.md
  - /decisions/adr-087-sync-import-drift.md
  - /decisions/adr-090-link-remove-edit.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T06:28:52Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-13T06:28:58Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T06:28:58Z }
content_sha256: { frontmatter: "v2:9b5ac75f18a2c62fe84a21adf766d651da0ecdb20475233fd45bd67b1f19ea45", body: "v2:fefd83a4220aa8d4d54efb533c661fb88e9bcf8a15c5be563f5a94c90b54416b" }
dependency_versions:
  /decisions/adr-011-backlog-sync.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: 9b5ac75f/fefd83a4 }
  /decisions/adr-072-link-and-settle.md: { by: claude-code/claude-opus-5-5, at: 2026-12-04T03:19:37Z, of: 9b5ac75f/fefd83a4 }
  /decisions/adr-087-sync-import-drift.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T02:14:57Z, of: 9b5ac75f/fefd83a4 }
  /decisions/adr-090-link-remove-edit.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T08:47:46Z, of: 9b5ac75f/fefd83a4 }
---

# sync の取り込みで依存関係だけが変わったときは、link と同じく記録する

## 背景

- `sync` で既存のタスクに取り込むとき、題、本文、`depends_on` のどれかが変われば `generated` を進めていた
- そのため、Backlog.mdで `dependencies` を付け替えただけでも、タスクの意味の変更として記録され、依存元すべてが見直しの対象になっていた
- 同じ変更をCLIの `link` で行うと、記録が違う
  - 追加：見直しの依頼（`review_requested`）を書く。`generated` は進めず、依存元は見直しの対象にならない
  - 外すだけ：`modified` と `content_sha256` だけを書く（ADR-090）
- 同じ操作の記録がコマンドで違うと、Backlog.mdを使うかどうかで、依存元に伝わる範囲が変わる
- 2026-12-11の4回目の設計のレビューで指摘された（A2）

## 決定

1. `sync` の取り込みで、題と本文が変わらず、`depends_on` だけが変わったときは、`link` と同じく記録する
   - 依存先を追加したとき：そのタスクに、追加した依存先を `because` とする見直しの依頼を書く。`generated` は進めない。`by` は `adaptrace/<バージョン>` で、今の `sync` の記録と同じである
   - 依存先を外しただけのとき：`modified` と `content_sha256` だけを更新する
   - 追加と削除が両方あるとき：追加した依存先の依頼を書く。`generated` は進めない
   - `dependency_versions` は `link` と同じく扱う。外した依存先の項目は削除し、ほかは残す
   - 外した依存先についての見直しの依頼は、ほかの依存関係のキーがその文書を指していなければ削除する。`link` と同じである
2. 題か本文も変わったときは、今と同じく `generated` を進める。意味の変更として記録する
3. `status: draft` のタスクは、`link` と同じく `generated` を進める。下書きは作成中で、依存関係の変更も作成の一部だからである
4. 記録の種類と、`generated` を書くかどうかを、`src/record-kind.ts` の表に加える。依存関係を外すだけの変更は、編集と分けて種類にする。`sync` と `link` は、どちらもこの表と、依存関係の変更の種類を決める1つの関数から決める
5. 依頼を書けないタスクは、`link` と同じく、取り込まずに理由を示す。内容の記録（`content_sha256`）のないタスクである。外すだけの変更では、記録（`generated` か `verified`）のないタスクも含む。ADR-087の扱い（記録のない変更があるタスクには取り込まない）は変えない

## 結果

- Backlog.mdで依存関係を付け替えても、依存元の見直しは発生しない。追加した依存先に照らした見直しは、そのタスクの依頼として `stale` と `progress` に示される
- `sync` と `link` の結果が同じになる
- v3.0.0の前に決める。データの形式は変わらないが、リリースの後に変えると、依存元に伝わる範囲という意味の部分が変わるためである

## 見送った案

- 依存関係の変更も意味の変更として扱い、`link` を `sync` に合わせる案：ADR-090とADR-093で、外すだけの変更は意味の変更でないと決めたので採らない
