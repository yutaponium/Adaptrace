---
type: Decision
title: 重い指摘があるうちはClaudeのレビューだけを繰り返し、なくなってからGeminiのレビューを実行する
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-11-26T19:31:44+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-26T19:31:44+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-26T19:31:44+09:00, sha256: { frontmatter: "v1:2e8394c8cb1fe52ee429daa07624e7e557d2f4167949917dab81606e49338610", body: "v1:6d1569797c97f974a27f3e02a28532d00c92788e0e850a8a3caedb295913d2e0" } }
depends_on:
  - /decisions/adr-017-gemini-review.md
content_sha256: { frontmatter: "v2:1a7c7cf40d036f6ff3da24e084c74221bb775092d5168df7105028259f4211de", body: "v2:6d1569797c97f974a27f3e02a28532d00c92788e0e850a8a3caedb295913d2e0" }
dependency_versions:
  /decisions/adr-017-gemini-review.md: { by: claude-code/opus-5.5, at: 2026-11-06T03:50:00+09:00, of: 1a7c7cf4/6d156979 }
---

# 重い指摘があるうちはClaudeのレビューだけを繰り返し、なくなってからGeminiのレビューを実行する

## 決定

- コードを変更するPRのレビューの進め方を、次のようにする。ADR-017の「2つは同時に開始する」を、初回だけにする
  1. 初回は、`/code-review` とGeminiのレビュー（skill「gemini-review」）を同時に開始する
  2. 重い指摘（正しさ、データの欠落や破損、セキュリティ、秘密情報）があれば、修正した後は `/code-review` だけを実行する。重い指摘がなくなるまで繰り返す
  3. 重い指摘がなくなったら、最後にGeminiのレビューを1回実行する
  4. 最後のGeminiのレビューで重い指摘が出たら、修正して2に戻る。軽微な指摘だけなら、修正して終える
- 初回のレビューで重い指摘がなければ、Geminiのレビューを繰り返さない
- PRの本文の「レビュー」には、実行した回数と、それぞれの指摘への採用・不採用を書く

## 理由

- 1回のレビューで重い指摘がなくなることは、まれである。修正のたびに2つのレビューを実行すると、Geminiの利用の上限（5時間ごとのクレジット）を早く使い切り、待ち時間も増える
- 別のモデルの視点は、初回と、修正が落ち着いた最後に入れれば足りる。途中の修正の確認は、Claudeのレビューで行える

## 検討した他の案

- 毎回、2つのレビューを同時に実行する（ADR-017のまま）：Geminiのクレジットが足りなくなり、2026-11-26には最後のレビューを実行できなかった
- Geminiのレビューを、最後の1回だけにする：初回の別の視点が失われ、設計の大きな問題を、修正を重ねた後で見つけることになる
