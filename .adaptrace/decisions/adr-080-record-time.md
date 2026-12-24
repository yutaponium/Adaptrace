---
type: Decision
title: 記録を書く機能は、記録する日時を同じ決まりで選ぶ
decision_state: accepted
depends_on:
  - /decisions/adr-064-content-hash.md
  - /decisions/adr-063-semantics.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-08T15:35:29Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-08T15:41:49Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-08T15:41:49Z, sha256: { frontmatter: "v1:3e8ee72d36c2ac1ee0f56aff390cc08bed1185e34356ac285ff4331339fd65d3", body: "v1:bfddc6f9f797322dcf5eef814669f2e86cc41787d25fc27ecc5d4dc77c4e1d99" } }
content_sha256: { frontmatter: "v2:ad9fe53eac52932406b17f151d3896fec7f4e50736b35799c94d33b8461351c2", body: "v2:bfddc6f9f797322dcf5eef814669f2e86cc41787d25fc27ecc5d4dc77c4e1d99" }
dependency_versions:
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: ad9fe53e/bfddc6f9 }
  /decisions/adr-064-content-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: ad9fe53e/bfddc6f9 }
---

# 記録を書く機能は、記録する日時を同じ決まりで選ぶ

## 背景

記録（`generated`、`verified`）を書く機能が、日時を2通りの決まりで選んでいた。

- `stamp`、`set`、`link`、`settle`、`review` は、最新の記録と `modified` より後の日時を選ぶ。記録か `modified` に、10分より先の未来の日時がある文書は断る
- `assess` の更新案と `sync` は、`modified` を見なかった。未来の日時がある文書には、黙って今の日時で書いていた

後者の場合、新しい記録は最新の記録にならない。そのため、内容のハッシュは古い記録のものと比べることになり、記録のない変更を正しく判定できない。`modified` も過去に戻る。2026-12-08のリファクタリングの調査で見つかった。

## 決定

記録を書く機能は、すべて `stamp` と同じ決まり（`recordStamp`）で日時を選ぶ。ただし、`supersede` は今回の対象にしない。依頼と同じ日時を許すなど、独自の決まりがあるためである。そろえるかは、別に検討する。

- 日時は、最新の記録と `modified` のどちらよりも後にする。今の日時がそれ以前なら、その1秒後にする
- 記録か `modified` に、10分より先の未来の日時がある文書には書かない。その日時を先に手で修正する
- `assess` は、その文書に更新案を作らず、理由を `error` で示す。ほかの文書の更新案は作る
- `sync` は、そのタスクを同期せず、理由を `errors` で示す。ほかのタスクは同期する。終了コードは1にする。新しいタスクには、Backlog.mdのIDを割り当てない。ほかのタスクの依存関係に、存在しないIDが書かれないようにするためである
- 確認するのは、記録を書く場合だけである。書き込みが不要な場合はエラーにしない。同期済みのタスクや、更新案のない判定（本文のない `major` など）が該当する

メンテナーの承認：厳しい側に統一すること（2026-12-09）。

## 検討した案

- 緩い側に統一する：未来の日時を断らず、今の日時で書く。手で修正する手間は減るが、新しい記録が最新にならない問題がすべての機能に広がる
- 今のままにして、違いを仕様に書く：`assess` と `sync` の記録で、更新漏れを正しく判定できないままになる

## 結果

- `assess` と `sync` も、未来の日時がある文書を書かない。利用者は、その日時を手で修正してから、もう一度実行する
- 日時を選ぶ処理は1つになり、`notBeforeLatest` を削除した
