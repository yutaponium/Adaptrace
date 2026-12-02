---
type: Decision
title: デッドロックはエラーにせず、警告で対処を促す
state: accepted
derived_from: null
created: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
modified: { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00 }
generated: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
verified: { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00 }
---

# デッドロックはエラーにせず、警告で対処を促す

> 注：2026-11-23に文言だけを修正した。決定の内容は変えていない。

## 決定

`blocks`（A blocks BならBがAを待つ）と `depends_on`（A depends_on BならAがBを待つ）を1つの「待つ」グラフにまとめ、`blocks` を含む循環をデッドロックとして検出する。
デッドロックはvalidateのエラーにせず、警告（`dependency-deadlock`）にする。警告では誰が誰を待っているかを示し、依存関係を削除するか文書を分割するよう促す。

`depends_on`・`derived_from`・`satisfies` の循環と、`supersedes` の循環は、これまでどおりエラーにする。前者の循環では、見直しの連鎖が終わらない。

## 理由

- 計画を立てている途中では、互いに待つ状態が一時的に起こりうる。エラーにすると、書きかけのバンドルでCIが失敗する
- 一方で、気づかないまま放置すると作業が進まない。検出して、どこを修正すればよいかを示せば十分に対処できる
- 見直しの連鎖の循環は、影響分析（v0.2）が終わらなくなるので、許容できない

## 検討した他の案

- エラーにする：書きかけの計画を許さず、厳しすぎる
- `blocks` と `depends_on` を別々に調べる（v0.1の最初の実装）：互いに待っている状態を見逃す
