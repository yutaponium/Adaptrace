---
type: Decision
title: 初回の移行では、gitから補った日時でも依存先と比べて dependency_versions を入れる
state: accepted
depends_on:
  - /decisions/adr-085-git-first-migration.md
  - /decisions/adr-088-dependency-hash.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T07:00:43Z }
modified: { by: claude-code/claude-opus-5-5, at: 2026-12-13T07:08:53Z }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T07:08:53Z }
content_sha256: { frontmatter: "v1:2369695480e12fc987d41b95fa95274112e52618d961afd504cc8103b3a45171", body: "v1:438fb01d85d79e66066c92c397b1a36fc57deabb8b80f10a8914ffe434316bad" }
dependency_versions:
  /decisions/adr-085-git-first-migration.md: { by: claude-code/claude-opus-5-5, at: 2026-12-09T06:32:18Z, of: 23696954/438fb01d }
  /decisions/adr-088-dependency-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z, of: 23696954/438fb01d }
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
   - 対象は、移行の前に日時のなかった文書だけとする。`verified` だけの文書など、移行の前から日時のあった文書は、その日時で比べる。v2の `stale` が示していた変更を隠さないためである
   - 文書と依存先の両方をgitが同じコミットで日時を補ったときは、日時が同じなので項目を書く。依存先が新しいときだけ書かない
   - 手で日時を書いた文書と、日時のない依存先を同じコミットに入れたときは、依存先にコミットの日時が入る。多くの場合は文書の日時より新しいので、`stale` に出る。先に `migrate-dates` を実行した場合と同じ結果である
   - `verified` だけで日時を持つ文書と依存先は、移行の前の日時で比べる。先に `migrate-dates` を実行すると、gitの日時が `generated` に入るので、結果が違うことがある。v2の `stale` が示していた結果を保つ方を選ぶ
2. 移行の中でほかの手順が今の日時で書いた日時は、今までどおり比べない。今の日時で比べると、その文書の依存元がすべて古く見えるためである
3. gitから日時を補えなかった文書（gitの外で `--no-git` で移行した文書など）は、今までどおり比べず、依存先の今の版を書く
4. `CHANGELOG.md` の更新手順に、移行の後に `stale` に出る文書は、gitの日時で依存先より古い文書だと書く
5. gitの日時は、文書を最後に変えたコミットのauthor dateである。移行が文書に書く日時と同じである。リベースやcherry-pickをしたブランチでは、変更が取り込まれた順と合わないことがある。この制限を仕様に書き、日時の取り方は変えない。変えると、移行が文書に書く日時も変わるためである

## 結果

- 文書と依存先のどちらにも `verified` だけの日時がなければ、v3の `migrate` で直接移行しても、先に `migrate-dates` を実行しても、同じ結果になる
- v2で日時のなかった文書のうち、gitの日時で依存先より古いものが、移行の後に `stale` に出る（`since: never`）。見直して `review` で記録すると消える
- 依存先を文書と別のコミットで後から変えていた場合、移行の直後に `stale` に出る文書が増える

## 見送った案

- 今の方針を残し、移行の出力と更新手順に明記するだけの案：移行の経路で結果が変わる問題が残る。移行は一度だけで、後から揃えられないので採らない
