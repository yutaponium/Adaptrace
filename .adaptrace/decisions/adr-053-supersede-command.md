---
type: Decision
title: 判断の置き換えは、CLIの `supersede` が依存関係を機械的に付け替え、要らなくなった作業は見直しで中止する
decision_state: accepted
created: { by: process:git, at: 2026-11-29T23:51:02+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-30T00:30:03+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-30T00:30:03+09:00, sha256: { frontmatter: "v1:b7dab777c7c31314cd2e85168e13a0430488016882871a01192fe26d5e38ddc1", body: "v1:60131d46839d5422c17d92e22f980e9c1976f1e9e98298d9c9494e1a997ee3fb" } }
depends_on:
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-032-supersede-skill.md
  - /decisions/adr-033-health.md
content_sha256: { frontmatter: "v2:57404cefb44cf91c0a637e0aa718a0b305551bf19dc5ef475cfb54f9758df37b", body: "v2:60131d46839d5422c17d92e22f980e9c1976f1e9e98298d9c9494e1a997ee3fb" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 57404cef/60131d46 }
  /decisions/adr-032-supersede-skill.md: { by: claude-code/opus-5.5, at: 2026-11-26T02:28:47+09:00, of: 57404cef/60131d46 }
  /decisions/adr-033-health.md: { by: claude-code/opus-5.5, at: 2026-11-26T09:50:45+09:00, of: 57404cef/60131d46 }
---

# 判断の置き換えは、CLIの `supersede` が依存関係を機械的に付け替え、要らなくなった作業は見直しで中止する

## 決定

- `supersedes` は、古い判断をやめて新しい判断にする、二者択一の置き換えに使う。判断の一部を変えるだけなら、置き換えずに古い判断の文書を更新し、本文に経緯を書く
- CLIに `adaptrace supersede <古い文書> <新しい文書>` を追加する。既定では変更の一覧を示すだけで、`--write` で書き込む。変更は次のとおり
  - 新しい文書に `supersedes` で古い文書を追加する
  - 古い文書の `satisfies`、`depends_on`、`blocks` を、新しい文書に引き継ぐ。置き換える判断は、古い判断の役割をすべて引き受けるためである。`derived_from` は出どころなので引き継がない。存在しない文書を指す値は引き継がず、一覧に示す
  - 古い文書を `status: deprecated` にする
  - `deprecated` でない文書の `depends_on`、`derived_from`、`satisfies`、`blocks` が古い文書を指していれば、新しい文書に付け替える。同じ文書を2度書かない
  - `supersedes` と `changes` は付け替えない。`changes` で古い文書を指す変更要求は、一覧に示し、扱いは人が決める
- 新しい文書の `generated.at` は、今の日時にする。古い判断の役割を引き継ぐので、内容の更新に当たる。`generated.by` は変えない。ほかの文書の `generated` は、依存関係のキーと `status` だけを変えるので、変えない
- そのため、付け替えた文書は新しい判断より古くなり、`stale` が見直しの対象として示す。書き込みが途中で失敗して再実行した場合も同じである。要らなくなった作業は、見直しの中で `status: deprecated` にする
- 変更によって `validate` のエラーが出るなら、`--write` を付けても書き込まない
- ADR-032のうち、依存していた文書ごとに「付け替える、外す、中止する、そのままにする」を利用者と決める部分を、この決定で置き換える。skillの手順は、別のPRで変更する

## 理由

- 判断の置き換えのたびに、依存していた文書ごとに4択を尋ねると、利用者が依存関係のキーの意味を理解していないと答えられない。付け替えを機械的に行えば、付け替え忘れも起きない
- ADR-032は、機械的に付け替えると中止すべき作業まで新しい判断につながることを理由に、この方法を採らなかった。しかし、付け替えた文書は `stale` で見直しの対象になるので、要らなくなった作業は見直しの中で見つけて中止できる
- 付け替えは、同じ入力なら同じ結果になる処理なので、ADR-026に従いCLIに置く。新しい判断が古い判断の要件を満たしているかなど、本文を読む判断はskillで行う
- `derived_from` を付け替えると、出どころの記録は新しい判断に変わる。ただし、新しい判断の `supersedes` から古い判断をたどれるので、経緯は失われない。付け替えずに残すと、新しい判断が変わっても見直しの対象にならない

## 検討した他の案

- ADR-032のまま、文書ごとに利用者と決める：利用者が依存関係のキーと `deprecated` の意味を理解している必要がある。試験でも、扱いがばらついた
- `derived_from` だけは付け替えずに残す：出どころは正確に残るが、新しい判断の変更が届かない。`health` も、`deprecated` の文書への依存として警告し続ける
- 判断の置き換えを使わず、常に古い判断の文書を更新する：付け替えは要らないが、ファイル名と内容がずれ、複数の判断をまとめる置き換えを表せない
