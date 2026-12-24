---
type: Decision
title: "`validate --strict` は、`occurred_at` の不足を警告だけにし、失敗にしない"
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-11-30T19:24:26+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-30T19:24:26+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-30T19:24:26+09:00, sha256: { frontmatter: "v1:2e313b6d593cdd2b002e25482ed14f3015dcdd644c1822c2294356e7555c0e18", body: "v1:e46d55fdb43bd7f3828d02f383621149ab3fba5ef3939355741c39f7b089fd51" } }
depends_on:
  - /decisions/adr-052-meeting-keys.md
  - /decisions/adr-058-basis-keys.md
content_sha256: { frontmatter: "v2:0cbcfdd943230fb75a2ef4213d8241cc6df503306d832ec84f91ac3382e26382", body: "v2:e46d55fdb43bd7f3828d02f383621149ab3fba5ef3939355741c39f7b089fd51" }
dependency_versions:
  /decisions/adr-052-meeting-keys.md: { by: claude-code/claude-opus-5-5, at: 2026-11-29T02:58:31+09:00, of: 0cbcfdd9/e46d55fd }
  /decisions/adr-058-basis-keys.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T18:51:22+09:00, of: 0cbcfdd9/e46d55fd }
---

# `validate --strict` は、`occurred_at` の不足を警告だけにし、失敗にしない

## 決定

- `validate --strict` は、`occurred_at` の `missing-recommended` を、これまでどおり警告として示す。ただし、終了コードは変えない
- `Meeting` と `Communication` のどちらにも当てはめる
- skill `adaptrace-minutes` の「時刻が分からなければ `occurred_at` を書かない」は変えない

## 理由

- 会議ややり取りの時刻は、後から分からないことがある。推測した時刻を書くより、書かずに警告を残す方がよい
- 失敗にすると、CIとhookが止まり続ける。エージェントは、存在しない値を利用者に尋ね続ける
- 警告は残るので、時刻が分かったときに補える

## 検討した他の案

- `occurred_at: null` で「時刻が分からない」と示す：`null` を認めるキーが増える。`occurred_at` の形の検査（`invalid-datetime`）にも例外が要る
- 日付だけを書けるようにする：日付は分かるが時刻が分からない場合には合う。ただし、`invalid-datetime` の規則を変える必要がある。使われ方を見てから検討する

ADR-058の「残る課題」のうち、`occurred_at` の扱いはこれで決めた。
