---
type: Decision
title: Backlog.mdでアーカイブされたタスクは、`sync` が `archived` として知らせ、問題として扱わない
decision_state: accepted
created: { by: process:git, at: 2026-11-26T22:30:55+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-26T22:32:48+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-26T22:32:48+09:00, sha256: { frontmatter: "v1:f6d13ac1a1a83986d29bb82a26f2d45f38388660238f577967bde96c0a46d53a", body: "v1:d6cc19a19ada8a1076eeb35f190c61f888e7b0364781e142486305513b55c163" } }
depends_on:
  - /decisions/adr-011-backlog-sync.md
  - /decisions/adr-045-sync-skill.md
content_sha256: { frontmatter: "v2:3cbf1a008614350d8bc44417af93c69a1ad1db680f46ee4a19182ff24e97549a", body: "v2:d6cc19a19ada8a1076eeb35f190c61f888e7b0364781e142486305513b55c163" }
dependency_versions:
  /decisions/adr-011-backlog-sync.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: 3cbf1a00/d6cc19a1 }
  /decisions/adr-045-sync-skill.md: { by: claude-code/claude-opus-5-5, at: 2026-11-26T22:27:02+09:00, of: 3cbf1a00/d6cc19a1 }
---

# Backlog.mdでアーカイブされたタスクは、`sync` が `archived` として知らせ、問題として扱わない

## 決定

- `backlog.id` のタスクが、Backlog.mdの `archive/tasks/` か `archive/drafts/` にあるときは、`sync` は `missing` ではなく `archived` として知らせる。計画には、アーカイブされたファイルのパス（`backlogPath`）を含める
- `archived` は問題として扱わない。`archived` だけなら、終了コードは0にする
- どちらの側にも書き込まない。Adaptraceの文書の `state` や `status` も変えない
- 前回の同期の後にAdaptraceの文書が変わっていれば、`archived` に `changed: true` を付ける。その変更は書き出されないことを知らせるためである。問題としては扱わない。アーカイブの後に、PMが `state` を終わった値にするのは、ふつうの使い方だからである
- 同じIDのタスクが `drafts/` にもあれば、アーカイブの写しが残っていても `missing` にする。アーカイブされたファイルが複数あれば、ディレクトリとファイル名の順で最初のものを示す
- `--resolve` でアーカイブされたタスクを指定すると、アーカイブされていて、そろえるものがないことを示して、使い方の誤り（終了コード2）にする
- `drafts/` に戻されたタスクと、ファイルが削除されたタスクは、これまでどおり `missing` にする
- テキストの出力では、`ARCHIVED in Backlog.md` と表示し、最後の行に `N archived` を加える（1件以上のときだけ）

## 理由

- 開発者が、終わったタスクや計画から外れたタスクをBacklog.mdでアーカイブするのは、ふつうの使い方である。これまでは、Adaptraceの文書を経緯として残すと、`sync` が毎回 `missing` と知らせ、終了コードが1になった。`status: deprecated` にしても同じだった
- アーカイブされた理由（完了、中止など）は、ファイルからは分からない。Adaptraceの文書を書き換えると、推測で `state` を決めることになる（設計原則6）。どう残すかは、利用者が決める

## 検討した他の案

- Adaptraceの側でも、タスクを終わったことにする：アーカイブの理由が分からないので、`state` を推測で書くことになる
- アーカイブされたタスクの内容を、最後に一度取り込む：アーカイブの後の変更を取り込む利点が小さく、変換の対象を広げると、下書きとの扱いの違いが分かりにくくなる
