---
type: Decision
title: 記録のない文書に初めて記録するときは、見直しでも --ack を求めない
decision_state: accepted
depends_on:
  - /decisions/adr-072-link-and-settle.md
  - /decisions/adr-088-dependency-hash.md
  - /decisions/adr-090-link-remove-edit.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T06:45:49Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-13T06:45:49Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T06:45:49Z }
content_sha256: { frontmatter: "v2:6d1076eb85c903f6387769e96c1b106f40bc7aca35dbf3533a055d6cb559c548", body: "v2:9f032f972134efe09b40f4802d95b151737a3ab229318c5a86bb06cbb8cfe208" }
dependency_versions:
  /decisions/adr-072-link-and-settle.md: { by: claude-code/claude-opus-5-5, at: 2026-12-04T03:19:37Z, of: 6d1076eb/9f032f97 }
  /decisions/adr-088-dependency-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z, of: 6d1076eb/9f032f97 }
  /decisions/adr-090-link-remove-edit.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T08:47:46Z, of: 6d1076eb/9f032f97 }
---

# 記録のない文書に初めて記録するときは、見直しでも --ack を求めない

## 背景

- 記録（`generated` か `verified`）のない文書は、`stale` が依存先と比べない。比べられない文書（`unknown`）として示す
- `stamp` で初めて `generated` を書くと、書き込みの前から依存していた依存先に、今の版を `dependency_versions` に書く。その版に照らして書いたとみなす（ADR-090）。`--ack` は求めない
- `review --meaning-changed` などの見直しの記録で初めて記録すると、すべての依存先に `--ack` を求めていた。記録の前の確認が、記録のない文書のすべての依存先を、変わった依存先として扱っていたためである
- どちらも、依存先の今の版を書く。それなのに、見直しの記録の方が、見直しでない記録より厳しい条件になっていた
- 2026-12-11の4回目の設計のレビューで指摘された（A4）

## 決定

1. 記録のない文書に初めて記録を書くときは、見直しの記録（`review --meaning-changed`、`link --reviewed`、`migrate --reviewed`、`assess` の `verified` の更新案）でも、`--ack` を求めない。`stamp` と同じく、依存先の今の版に照らして書いたとみなす
2. 理由：`--ack` の確認は、記録によって、`stale` が示していた変更が隠れるのを防ぐためにある。記録のない文書は、`stale` が依存先と比べていないので、記録によって隠れる変更がない
3. 見直しの依頼の扱いは変えない。依頼の依存先は確認から除き、依頼を済ませるか残すかで決める

## 結果

- 記録のない文書の初めての記録で、見直しと `stamp` の条件がそろう
- 手で書いた文書を、依存先ごとの `--ack` なしに見直しとして記録できる

## 見送った案

- `stamp` にも `--ack` を求める案：`stamp` は見直しでない記録である。ADR-089で `stamp --ack` を削除しており、見直しでない記録に見直しの宣言を求めることになるので採らない
- 初めての `stamp` では版を書かない案：ADR-090の扱いを覆す。手で作った文書を記録するたびに、すべての依存先で `stale` に出てノイズになるので採らない
