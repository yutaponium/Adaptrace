---
type: Decision
title: "依存関係のヘルスチェックをCLIの `health` に作り、エラーにせず提案として示す"
decision_state: accepted
created: { by: claude-code/opus-5.5, at: 2026-11-26T09:50:45+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/opus-5.5, at: 2026-11-26T09:50:45+09:00, migrated: true }
generated: { by: claude-code/opus-5.5, at: 2026-11-26T09:50:45+09:00, sha256: { frontmatter: "v1:2da0744cfdb81b4847da9a1437c29ce9163a39429ec75541c40d7a9aee943a9d", body: "v1:9768c08f974539f9e6785935e91deb27def23ca125848e7182e6a7ebb1b65f0f" } }
depends_on:
  - /decisions/adr-009-deadlock-warning.md
  - /decisions/adr-026-adopt-skill.md
content_sha256: { frontmatter: "v2:91ffbedf44260e7a40dbe3d5705d6d6d659fa8aedd08dc7bf7015b8aa79eeb36", body: "v2:9768c08f974539f9e6785935e91deb27def23ca125848e7182e6a7ebb1b65f0f" }
dependency_versions:
  /decisions/adr-009-deadlock-warning.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: 91ffbedf/9768c08f }
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 91ffbedf/9768c08f }
---

# 依存関係のヘルスチェックをCLIの `health` に作り、エラーにせず提案として示す

## 決定

- 依存関係を整理するための検出を、CLIの `accordant health [bundle]` とMCPのツール `health` に追加する。ADR-026の使い分けに従い、判定はCLIに置く。整理を利用者と進める手順は、後でskillにする
- 検出するのは次の3つである
  - `deprecated-target`：`status: deprecated` でない文書が、`deprecated` の文書をキーで指している。`supersedes` と `changes` は除く。置き換えた文書を指すのが、`supersedes` の役目だからである。`changes` は、変更要求が何についてのものだったかの記録である（ADR-032）。`deprecated` の文書を置き換えた、廃止されていない文書を `replacedBy` に示す
  - `redundant-dependency`：見直しが伝わるキーの依存A→Cが、同じキーの2つ以上の依存を通じても届く。経路の文書は、どれも `deprecated` でない。依存元か依存先が同じキーの循環依存に含まれる依存は除く。同じキーに同じ文書を2回書いた依存も示す
  - `orphan`：`deprecated` でない文書で、ほかの `deprecated` でない文書との依存関係が1つもない。本文のリンク（参照）は数えない。`deprecated` の文書を `supersedes` で置き換えた文書、`changes` で指す変更要求、`owner` や `requested_by` で指されたステークホルダーの文書は除く
- どれもエラーにしない。終了コードは0である。それぞれ、整理するかどうかを人が決める提案として示す
- デッドロックと循環依存は、これまでどおり `validate` が示す。`health` では重ねて示さない

## 理由

- 3つとも、バンドルが壊れているわけではない。依存関係を残す理由が、人の側にあり得る。たとえば、冗長な依存も、直接の関係を明示するために残すことがある。そのため、`validate` の警告にせず、別のコマンドにした
- 冗長な依存を同じキーの経路に限ったのは、キーごとに意味が違うためである。タスクが要件を `satisfies` で指し、同じ要件から導いた判断に `depends_on` で依存するのは、追跡でよく使う書き方である。キーの違う経路まで数えると、この書き方がすべて検出される
- `deprecated` の文書を通る経路を数えないのは、直接の依存を外すと、廃止した文書を通じた依存だけが残るためである
- `deprecated-target` は、判断の置き換え（ADR-032）や中止したタスクの後に、付け替え漏れを見つけるのに使う

## 検討した他の案

- `validate` の警告にする：CIで `validate` を実行している利用者に、修正する必要のない警告が増える。冗長な依存は、残す理由があっても警告が消えない
- `graph` の出力に加える：`graph` は依存関係をそのまま示すコマンドで、判定を加えると役割が混ざる
- 冗長な依存を、キーを問わず検出する：上の理由で、追跡でよく使う書き方まで検出する
