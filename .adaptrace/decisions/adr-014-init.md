---
type: Decision
title: accordant initは足りないファイルだけを作り、既存のファイルは上書きしない
decision_state: accepted
derived_from: null
created: { by: claude-code/opus-5.5, at: 2026-10-29T15:00:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/opus-5.5, at: 2026-10-29T15:00:00+09:00, migrated: true }
generated: { by: claude-code/opus-5.5, at: 2026-10-29T15:00:00+09:00 }
verified: { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00, sha256: { frontmatter: "v1:dc8d315c65ce1104bf3ec5c17c4ec9638123ff4410a662e258c9c42559a64582", body: "v1:8dfe256cfb5e9f6419767bfa116be5ca73c128f160db71f91cd3952d6312ba96" } }
content_sha256: { frontmatter: "v2:f3235c5f3e53865c1fc7dbfd7731b733ec98114dad75aba6e99a365ba73356d1", body: "v2:8dfe256cfb5e9f6419767bfa116be5ca73c128f160db71f91cd3952d6312ba96" }
---

# accordant initは足りないファイルだけを作り、既存のファイルは上書きしない

> 注：2026-11-23に文言だけを修正した。決定の内容は変えていない。

## 決定

- `accordant init [bundle]`（既定は `.accordant`）で、ルートの `index.md`（`okf_version: "0.2"` と目次）、`log.md`（今日の日付の見出しとInitializationの行）、`requirements`・`decisions`・`tasks`・`risks`・`meetings` の各ディレクトリの `index.md` を作成する
- すでにあるファイルは上書きせず、「exists」として示す。何度実行してもよい
- 概念の文書（サンプル）は作成しない
- 見出しは英語にする。`--title` でindex.mdの題を指定でき、既定は現在のディレクトリの名前

## 理由

- 既存のバンドルに実行しても壊さないことを優先した。不足しているものだけを作成すれば、途中まで手で作成したバンドルの補完にも使える
- ディレクトリは、READMEのバンドルの構成と、議事録からの抽出（v0.6）で使う `meetings` に合わせた。ほかの型のディレクトリは、必要になったときに作成すればよい
- サンプルの文書は、削除し忘れると検証や影響分析に混ざる
- CLIの出力とコードは英語なので、生成するファイルの見出しも英語にそろえた。日本語にしたい場合は、作成したあとで書き換えればよい

## 検討した他の案

- 空でないディレクトリでは失敗する：安全だが、途中まで作成したバンドルを補えない
- 8つの型すべてのディレクトリを作成する：空のディレクトリが多くなる
- サンプルの文書を入れる：試しやすいが、本番のバンドルに残りやすい
