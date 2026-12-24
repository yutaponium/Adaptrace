---
type: Decision
title: 重い指摘が7回続いたら、修正を続ける前に設計を見直す
decision_state: accepted
depends_on: /decisions/adr-108-review-fix-range.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T18:34:52Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-13T18:34:53Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T18:34:53Z }
content_sha256: { frontmatter: "v2:8c4c1c1269b3a640fdbcdcb12dc87f09e791e251d41cc2dd46a45a834af384f9", body: "v2:c2f7ab9605554ec1814bdcf4bff8081c2621f42c500f0a8997fbc262cc9f8331" }
dependency_versions:
  /decisions/adr-108-review-fix-range.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T18:18:50Z, of: 8c4c1c12/c2f7ab96 }
---

# 重い指摘が7回続いたら、修正を続ける前に設計を見直す

## 状況

ADR-108では、重い指摘を修正したら、修正したコミットだけを `/code-review medium` で見て、重い指摘がなくなるまで繰り返すと決めた。指摘のたびに個別の箇所を修正していると、同じ種類の指摘が形を変えて出続けることがある。原因が設計にあるときは、箇所ごとの修正では収束しない。

## 決定

- 1つのPRで、重い指摘のあるレビューが7回続いたら、次の修正に進む前に、設計に問題がないかを見直す
- 回数は、初回の全体のレビューから数える。修正の範囲の `medium` も、最後の全体の `high` も、Geminiも、1回に数える。重い指摘のない回があれば、数え直す
- 見直しでは、それまでの指摘を並べ、共通する原因を探す。設計を変えるべきなら、変更の案と理由をメンテナーに示し、確認を得てから進める。設計に問題がなければ、その判断と理由を示して、修正を続ける
- PRの本文の「レビュー」に、見直しをしたことと、その結論を書く

## 理由

- 同じ種類の指摘が続くのは、個別の不具合ではなく、設計の不足を示していることが多い
- 早めに設計を見直すほうが、レビューと修正を繰り返すより、時間がかからない
- メンテナーの判断である（2026-12-14）
