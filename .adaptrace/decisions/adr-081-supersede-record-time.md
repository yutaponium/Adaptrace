---
type: Decision
title: "`supersede` も、`modified` より前の日時を書かない"
decision_state: accepted
depends_on: /decisions/adr-080-record-time.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-08T16:35:25Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-08T16:47:16Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-08T16:47:16Z, sha256: { frontmatter: "v1:ba29b2867083ddfdd4c5c85be9ee755843862b15470a8230729012b0fe83cfa5", body: "v1:619ebb5d98fe950a157db55ae09d7a90a85023e39aa6babc7160e8f70d941a95" } }
content_sha256: { frontmatter: "v2:6da08f395777ab86cbbd262d9a169de2274104c032e9b05757623e00f183432e", body: "v2:619ebb5d98fe950a157db55ae09d7a90a85023e39aa6babc7160e8f70d941a95" }
dependency_versions:
  /decisions/adr-080-record-time.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T15:41:49Z, of: 6da08f39/619ebb5d }
---

# `supersede` も、`modified` より前の日時を書かない

## 背景

ADR-080で、記録を書く機能の日時の決め方を、`stamp` にそろえた。`supersede` は対象にせず、そろえるかは別に検討するとした。依頼と同じ日時を許すなど、独自の決まりがあるためである。

`supersede` は、新しい文書と付け替える文書の記録と依頼だけを見て、`modified` を見ていなかった。そのため、`modified` が記録より新しい文書では、`modified` が過去に戻ることがあった。

## 決定

`supersede` も、新しい文書と付け替える文書の `modified` より前の日時を書かない。v3.0.0のリリースの前に行う。

- `--at` が `modified` より前なら、使い方の誤りにする
- `--at` がなければ、`modified` より後の日時に進める。`modified` と同じ日時は許す。記録と同じ扱いである
- `modified` に10分より先の未来の日時があれば断る。その日時を先に手で修正する
- 依頼のどれが最新かの判定には、`modified` を使わない。`modified` は、`supersede` が依頼と一緒に書くためである。残す依頼のある文書では、`--at` の日時を書かないので、`--at` が `modified` より前でも断らない
- 記録と同じ日時を許すなど、`supersede` の独自の決まりは残す
- エラーの文言は変えない。skillが文言で判定しているためである

メンテナーの判断：v3.0.0の前に、`supersede` もそろえる（2026-12-09）。

## 検討した案

- `recordStamp` をそのまま使う：記録と同じ日時を断るようになり、ADR-065とADR-070で決めた依頼の扱いと合わない
- v3.0.x以降に回す：動作が変わるので、互換性のない変更を含むv3.0.0に入れる方がよい

## 結果

- `modified` が過去に戻らなくなる
- `modified` が原因で断るときも、メッセージは「record or request」と示す
