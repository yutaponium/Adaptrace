---
type: Decision
title: 'skill `adaptrace-health` も、中止を `status: deprecated` で記録する'
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-11-30T02:27:57+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-30T02:27:57+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-30T02:27:57+09:00, sha256: { frontmatter: "v1:5ee69460c130951c2dcfba42ae84c8eeacb65be13098e169a20c28f676845734", body: "v1:4def7d55a5ec98d32d24292eed7cbc248b0e6891fb6f68fcf3761bddc7e3fd09" } }
depends_on:
  - /decisions/adr-034-health-skill.md
  - /decisions/adr-054-supersede-in-skills.md
content_sha256: { frontmatter: "v2:db1912caf5adde6c904b2cebf6e825a144d9ee4cef1919c237278b6b8bfbb32d", body: "v2:4def7d55a5ec98d32d24292eed7cbc248b0e6891fb6f68fcf3761bddc7e3fd09" }
dependency_versions:
  /decisions/adr-034-health-skill.md: { by: claude-code/opus-5.5, at: 2026-11-26T10:19:55+09:00, of: db1912ca/4def7d55 }
  /decisions/adr-054-supersede-in-skills.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T01:31:30+09:00, of: db1912ca/4def7d55 }
---

# skill `adaptrace-health` も、中止を `status: deprecated` で記録する

## 決定

- skill `adaptrace-health` は、孤立した文書を廃止するとき、`status: deprecated` で記録する。中止を表す `state` の値（`cancelled` など）があっても、その値を勧めない。`state` は変えない
- 廃止した文書自身の依存関係は変えない
- 廃止したタスクに担当があれば、担当者に知らせるよう報告で伝える

## 理由

- ADR-054で、skill `adaptrace-supersede` と `adaptrace-minutes` は、中止を `status: deprecated` にそろえた。`adaptrace-health` だけが `state` の値を勧めると、同じバンドルに2通りの記録が混ざり、`board` と `health` の扱いが分かれる
- `state` の値の一覧は未確定事項であり、中止を表す値をskillが勧めると、推測で決めることになる

## 検討した他の案

- 今のまま、バンドルに中止を表す `state` の値があれば勧める：ADR-054と食い違う。`state` の値で中止したタスクは、`board` で依存するタスクを待たせ続ける
