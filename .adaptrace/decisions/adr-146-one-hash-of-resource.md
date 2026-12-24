---
type: Decision
title: snapshotとfinalizeは、resource_sha256も書く
decision_state: accepted
depends_on:
  - /decisions/adr-134-document-lifecycle.md
  - /decisions/adr-138-versions-and-finalize.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:18:26Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:18:27Z, migrated: true }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:18:27Z }
content_sha256: { frontmatter: "v2:064873a288837961e6a642f3e7ddedb9048bd9d06f70fd85739b8c75b1820fba", body: "v2:5cd340385e78b3f130274ddf6ac35e12cb46f6bfc734737fafc894c2ee0ca118" }
dependency_versions:
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: 064873a2/5cd34038 }
  /decisions/adr-138-versions-and-finalize.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: 064873a2/5cd34038 }
verified: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:18:28Z }
---

# ADR-146: snapshotとfinalizeは、resource_sha256も書く

## 状況

- 固定した文書では、`resource` のファイルを変えられない。SHA-256が未記録のときだけ、`review --files` で最初の1回を記録できる（ADR-134）
- ADR-138では、版と確定した文書のファイルのSHA-256を、`snapshot.sha256` と `finalized.file` に書く。`resource_sha256` を書くとは決めていない。このため、写しが破損した後の `review --files` が、最初の1回とみなされ、破損したファイルのSHA-256を記録できてしまう
- `finalized.file` は、`--no-copy` のとき、`resource` と別のファイルを指すことがある。この値だけでは、どのファイルのSHA-256かが分からない
- 操作の判定で3か所を見比べる条件を加えたところ、レビューのたびに別の漏れが見つかった

## 決定

メンテナーの判断（2026-12-23）。

- `snapshot` と `finalize` は、書いた後の文書の `resource` がローカルのファイルを指すとき、そのファイルのSHA-256を `resource_sha256` にも書く。値は `review --files` と同じである
- `resource` のファイルが記録済みかどうかは、`resource_sha256` だけで判定する。操作の判定は、`snapshot.sha256` と `finalized.file` を見ない
- `snapshot.sha256` と `finalized.file` は、ADR-138のとおり残す。版を作ったときと合意したときの、オリジナルの記録である

## 理由

- `resource_sha256` は、`resource` のファイルのSHA-256だけを表す。`stale` と `review --files` も、すでにこのキーを使っている
- 判定する側で、記録の場所ごとに条件を書かずに済む
- `snapshot` と `finalize` はまだ実装していないので、書き方を変えても、既存の文書に影響しない

## 採らなかった案

- 判定で3か所を見比べ、区別できないときは人に確認を求める：条件が増え、漏れが続く。人も、どのファイルを確認すればよいか分からない
- `finalized.file` があれば、常に記録済みとみなす：`--no-copy` で確定した文書で、一度も記録していないファイルの記録を断ってしまう

## 影響

- `finalize` の仕様を作るときに、`resource_sha256` がすでにあり、今のファイルと違う場合の扱いを決める
- 手で `finalized` を書いた文書と、移行した文書には、`resource_sha256` がないことがある。最初の1回の記録は、これまでどおり認める
- モデル（`tests/model/`）はファイルを扱わないので、変えない
