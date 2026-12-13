---
type: Decision
title: 初回の移行では、gitから補った日時でも依存先と比べて dependency_versions を入れる
state: accepted
depends_on:
  - /decisions/adr-085-git-first-migration.md
  - /decisions/adr-088-dependency-hash.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T07:00:43Z }
modified: { by: claude-code/claude-opus-5-5, at: 2026-12-13T07:00:43Z }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T07:00:43Z }
content_sha256: { frontmatter: "v1:2369695480e12fc987d41b95fa95274112e52618d961afd504cc8103b3a45171", body: "v1:2235092345b0980f42cc4d8548f3c7bf173435e47db1674344446df7fa533db2" }
dependency_versions:
  /decisions/adr-085-git-first-migration.md: { by: claude-code/claude-opus-5-5, at: 2026-12-09T06:32:18Z, of: 23696954/22350923 }
  /decisions/adr-088-dependency-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z, of: 23696954/22350923 }
---

# 初回の移行では、gitから補った日時でも依存先と比べて dependency_versions を入れる

## 背景

- 初回の `migrate` は、データ形式の版を2に上げるとき、日時から `dependency_versions` を一度だけ入れる（ADR-088）。依存先が文書の最新の記録より新しければ、項目を書かない。`stale` が日時で示していた変更を、移行の後も示すためである
- 比べる日時は、移行の前の日時だった。移行の前に日時のなかった文書は比べず、すべての依存先に今の版を書いていた。v2の `stale` が比べていなかったためである
- そのため、v2で `generated` のない文書をv3の `migrate` で直接移行すると、gitの日時が `generated` に入り、すべての依存先に今の版が入った。gitの日時では依存先より古くても、`stale` に出なかった
- 先にv2の `migrate-dates` を実行してから移行すると、日時が移行の前からあるので依存先と比べ、`stale` に出た
- 同じバンドルでも、移行の経路で結果が変わっていた。移行は一度だけなので、後から揃えられない
- 2026-12-11の4回目の設計のレビューで指摘された（B2）

## 決定

1. 初回の移行で `dependency_versions` を入れるときは、gitから補った日時も使って比べる。比べる日時は、移行の中で日時を補った直後の値とする
   - 文書と依存先の、どちらの日時も対象にする
   - 同じコミットで変えた文書と依存先は、日時が同じなので項目を書く。依存先が新しいときだけ書かない
2. 移行の中でほかの手順が今の日時で書いた日時は、今までどおり比べない。今の日時で比べると、その文書の依存元がすべて古く見えるためである
3. gitから日時を補えなかった文書（gitの外で `--no-git` で移行した文書など）は、今までどおり比べず、依存先の今の版を書く
4. `CHANGELOG.md` の更新手順に、移行の後に `stale` に出る文書は、gitの日時で依存先より古い文書だと書く

## 結果

- v3の `migrate` で直接移行しても、先に `migrate-dates` を実行しても、同じ結果になる
- v2で日時のなかった文書のうち、gitの日時で依存先より古いものが、移行の後に `stale` に出る（`since: never`）。見直して `review` で記録すると消える
- 依存先を文書と別のコミットで後から変えていた場合、移行の直後に `stale` に出る文書が増える

## 見送った案

- 今の方針を残し、移行の出力と更新手順に明記するだけの案：移行の経路で結果が変わる問題が残る。移行は一度だけで、後から揃えられないので採らない
