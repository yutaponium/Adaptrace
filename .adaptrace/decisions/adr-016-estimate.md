---
type: Decision
title: 変更要求の見積もりは、影響の範囲と作業の手がかりを示し、LLMの目安を添える
decision_state: accepted
created: { by: claude-code/opus-5.5, at: 2026-10-29T18:00:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/opus-5.5, at: 2026-10-29T18:00:00+09:00, migrated: true }
generated: { by: claude-code/opus-5.5, at: 2026-10-29T18:00:00+09:00 }
depends_on: /decisions/adr-013-llm-assess.md
verified: { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00, sha256: { frontmatter: "v1:b39953da5d9d3c2446b49df0cf31be8a437ea6d33624467729276d1f3e8fbe59", body: "v1:3a725e3687fc8df80c527c5caa0ef22e1c9157d8b34ee3b1b1b83b0d56cb0502" } }
content_sha256: { frontmatter: "v2:5326826b9ab392af47118d7b62fb5d81cdcfc318f6a70ea6580955fc240a9b4f", body: "v2:3a725e3687fc8df80c527c5caa0ef22e1c9157d8b34ee3b1b1b83b0d56cb0502" }
dependency_versions:
  /decisions/adr-013-llm-assess.md: { by: claude-code/opus-5.5, at: 2026-10-29T12:00:00+09:00, of: 5326826b/3a725e36 }
---

# 変更要求の見積もりは、影響の範囲と作業の手がかりを示し、LLMの目安を添える

> 注：2026-11-23に文言だけを修正した。決定の内容は変えていない。

## 決定

- `accordant estimate <文書>...` で、変更の起点となる文書（変える要件など）から `impact` と同じ向きにたどり、変更が届く文書をまとめる。`--request <変更要求>` で変更要求の文書を添える
- LLMがなくても、次を示す
  - 届く文書。型、`state`、`owner`、`due`、どこから届くか
  - 型ごとの数
  - Taskの `state` ごとの数
  - 終わったTaskのうち、作り直しになるもの
  - 関わる人（`owner`）
  - 影響するTaskを待っているMilestone。Taskが `blocks` しているか、Milestoneが `depends_on` しているもの
- `--llm` を付けると、文書ごとに規模（`none` / `small` / `medium` / `large`）、工数（人時）、作業の内容をLLMに見積もらせ、規模ごとの数と工数の合計を示す。LLMの目安であり、見積書ではないことを出力に書く
- 変更の起点は引数で渡す。変更要求の文書に、変える文書を書くキーは追加しない
- 出力はtext・markdown・json。markdownは、変更要求の検討やIssueに貼るためのもの。何も書き込まない
- MCPでは `estimate_context` で同じ材料と文書の全文を返し、見積もりはエージェントが行う

## 理由

- 変更を受けるか断るかの判断に必要なのは、まず「どこまで届くか」「誰の、どの作業に、どの期日に響くか」で、これは依存グラフから確実に出せる。工数は不確かなので、LLMの目安として分けて示す
- 終わったTaskの作り直しと、Milestoneの期日は、成果ベースの契約でコストに直結しやすい
- 変更要求から変える文書へのキーを追加すると、スキーマ（依存関係のキー）の変更になる。キーの一覧は未確定事項なので、今回は引数で済ませた。受け入れたあとは、ガイドのとおり要件の `derived_from` で変更要求を指せる
- LLMには「その文書自身の作業」だけを見積もらせ、依存先の作業を重ねて数えないようにする

## 検討した他の案

- 変更要求に `changes` などのキーを追加し、変える文書を書く：変更要求の文書だけで完結するが、スキーマの変更になる
- 変更要求の本文のリンクを起点にする：キーは増えないが、本文のリンクは「参照」で依存関係と混ぜない原則に触れる
- Taskの `estimate` キーの数値を合計する：確実だが、キーの決まりを新しく作ることになる。必要になったら追加する
