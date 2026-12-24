---
type: Decision
title: 写しが読めない文書を指すときは、その文書を判定できないとする
decision_state: accepted
depends_on:
  - /decisions/adr-134-document-lifecycle.md
  - /decisions/adr-143-replace-several.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-23T07:46:01Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-6, at: 2026-12-23T10:31:48Z, migrated: true }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-23T10:31:48Z }
content_sha256: { frontmatter: "v2:dd32f85059b6075f5ed1108f2d444778744301559499ebf688f50d42103ca593", body: "v2:436b95e5f512d394bd6776de4f22cee2f54696a460d1d355b1cb867cca5ba749" }
dependency_versions:
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: dd32f850/436b95e5 }
  /decisions/adr-143-replace-several.md: { by: claude-code/claude-opus-5-6, at: 2026-12-23T10:31:47Z, of: dd32f850/436b95e5 }
verified: { by: claude-code/claude-opus-5-6, at: 2026-12-23T10:33:08Z }
---

# ADR-144: 写しが読めない文書を指すときは、その文書を判定できないとする

## 状況

- 置き換えと改定の事実は、新しい文書の `finalized` だけに書く（ADR-134）。新しい文書のフロントマターが、マージの衝突などで読めなくなると、その事実も読めない
- そのとき、置き換えられた古い文書は、固定（有効）に戻って見える。依存元も、有効な文書に依存しているように見える。古い文書にある写し（`status: deprecated`、`superseded_by`）は不要と判定され、次に書き込むと消える
- `finalized` の形だけが正しくない場合は、その文書が指す文書を「判定できない」とすると決めている（`specs/003-lifecycle-core/` のFR-009）。フロントマター全体を読めない場合だけ、扱いが違う

## 決定

- `superseded_by` か `amended_by` が、フロントマターを読めない文書を指していれば、その文書を「判定できない」とする。理由は `unreadable-frontmatter` とし、読めない文書のパスを示す（メンテナーの判断、2026-12-23）
- ADR-134の「`superseded_by` は、`status` が写しか、人の中止かを見分けるためだけに使う」に、この検出を加える。`amended_by` も、この検出にだけ使う
- 写しを根拠に、廃止や改定と判定することは、これまでどおりない
- 判定できない文書には、写しを書かず、消さない

## 理由

- 置き換えられたかが分からない文書を、有効と示すと、古い決定に従って作業が進む。分からないことを示せば、人が読めない文書を修正する
- 読めない文書を修正すれば、元の判定に戻る。古い文書を修正する必要はない

## 採らなかった案

- 有効とみなし、`validate` のエラーだけで知らせる：照会の結果だけを見た人は、古い決定が有効だと受け取る
- 写しを根拠に、廃止とみなす：正本が2つになり、食い違ったときに決められない
- バンドルに読めない文書が1つでもあれば、すべての文書を判定できないとする：関係のない文書の作業も止まる

## 影響

- 写しが書かれる前に、新しい文書が読めなくなった場合は、検出できない。人が中止した文書には写しを書かない（ADR-143）ので、この場合も検出できない。`finalized` の形が正しくないまま、フロントマターも読めなくなった場合も同じである。読めない文書があることは、`validate` がエラーで示す
- モデル（`tests/model/`）は、読めない文書を含まないので、変えない。実装のテストで確認する
