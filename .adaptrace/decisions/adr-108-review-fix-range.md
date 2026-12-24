---
type: Decision
title: 重い指摘の修正は、修正したコミットだけをmediumでレビューし、重い指摘がなくなってから全体をhighでレビューする
decision_state: accepted
depends_on: /decisions/adr-044-review-order.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T18:18:49Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-13T18:18:50Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T18:18:50Z }
content_sha256: { frontmatter: "v2:f6244098bc08434baba93b984b4db84c4a6be6db4627b3ff387cc1212fd56172", body: "v2:f29b92bc6ea58a84e6e90fd4e032e1c0feed925b069ab9ddf0aa971d1d25e03d" }
dependency_versions:
  /decisions/adr-044-review-order.md: { by: claude-code/claude-opus-5-5, at: 2026-11-26T19:31:44+09:00, of: f6244098/f29b92bc }
---

# 重い指摘の修正は、修正したコミットだけをmediumでレビューし、重い指摘がなくなってから全体をhighでレビューする

## 状況

ADR-044では、重い指摘があれば、修正した後は `/code-review` だけを繰り返すと決めた。繰り返すときの範囲とレベルは決めていなかった。そのため、修正のたびにブランチ全体を `/code-review high` で見直していた。差分が大きいPRでは、1回に数分かかり、同じ箇所を何度も見ることになる。

## 決定

- 初回は、これまでどおり、ブランチ全体の `/code-review high` とGeminiを同時に開始する
- 重い指摘（正しさ、データの欠落や破損、セキュリティ、秘密情報）を修正したら、修正したコミットの範囲だけを `/code-review medium <範囲>` で見る。重い指摘がなくなるまで、これを繰り返す
- 重い指摘がなくなったら、PRを作る前に、ブランチ全体を `/code-review high` で1回見る。そこで重い指摘が出たら、修正して前の手順に戻る
- 最後にGeminiを1回実行する（ADR-044）。初回に重い指摘がなければ、Geminiを繰り返さない
- PRの本文の「レビュー」には、各回の範囲とレベルを書く

## 理由

- 修正したコミットは小さいので、mediumで範囲を絞れば、短い時間で修正の誤りを見つけられる
- 修正が別の箇所に影響することもあるので、最後に全体をhighで1回見る
- メンテナーの判断である（2026-12-14）
