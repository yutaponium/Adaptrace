---
type: Decision
title: Spec Kitの仕様と計画で、既存の規則を書き出してから設計する
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-12-18T19:15:26Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
depends_on:
  - /decisions/adr-129-spec-kit-pilot.md
  - /decisions/adr-130-record-quick-fix.md
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-18T19:15:26Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-18T19:15:26Z }
content_sha256: { frontmatter: "v2:977e85cf28bfb6293afed58083aa6f20fca53402b02e70f955ef4ca7b55b2ffe", body: "v2:b988fdf4b942ce023baad014e8e62d5912d3af110962c3ae82a75f9755b6f3d9" }
verified: { by: claude-code/claude-opus-5-5, at: 2026-12-18T19:15:29Z }
dependency_versions:
  /decisions/adr-129-spec-kit-pilot.md: { by: claude-code/claude-opus-5-5, at: 2026-12-18T17:22:23Z, of: 977e85cf/b988fdf4 }
  /decisions/adr-130-record-quick-fix.md: { by: claude-code/claude-opus-5-5, at: 2026-12-18T18:22:23Z, of: 977e85cf/b988fdf4 }
---

# ADR-131: Spec Kitの仕様と計画で、既存の規則を書き出してから設計する

## 状況

- ADR-129で、VS Codeの拡張機能の記録のQuick Fix（`specs/001-vscode-record-quick-fix/`）をSpec Kitで試行した。PR #183（仕様、計画、タスク）、#184（User Story 1）、#185（User Story 2、3）でマージした
- 役に立った点
  - `/speckit-analyze` が、実装の前に仕様、計画、タスクの食い違いを見つけた（CRITICAL 1件、HIGH 3件）
  - タスクがユーザーストーリーで分かれていたので、MVPと残りを別のPRにできた
- 足りなかった点：#184の実装のレビューで、仕様と計画にない重い指摘が10件以上出た。種類は次の3つである
  - 既存の規則との不整合：記録のない文書を `review` が断る、依存先より古い文書の見直しに `--ack` が要る（ADR-072）、依頼の `because` の依存先は `--ack` が要らない、初回の `stamp` は依存元にも書く（ADR-103）
  - 2回の実行の間の変更：保存の直後の検査の競合、未保存の変更、依存先の記録し直し、`--body-file` の変更
  - 運用：`info` が一度失敗するとQuick Fixが戻らない
- 一つ目が最も多く、本来は仕様か計画で拾えた。漏れた理由は次のとおり
  - 仕様が判断の基準を「skill「adaptrace-review」の基準とそろえる」とだけ書き、中身を要件にしなかった
  - 計画に、実行するCLIのコマンドが断る条件をコードから洗い出す手順がなかった
  - `/speckit-analyze` は仕様、計画、タスク、constitutionの間の整合だけを見て、コードとADRを見ない。constitutionは、記録の規則を定めたADRを参照していなかった
  - 仕様のFR-009が「断られたら理由を表示する」だったので、断られる選択肢を示すことが要件の上では許されていた

## 決定

- 次の新機能の開発でも、Spec Kitを使う。次の対策を入れる
- constitution（`.specify/memory/constitution.md`）に、原則「VI. Existing Rules Written Out Before Design」を加える（v1.1.0）
  - 規則の正は、データの形式とコマンドの仕様は `docs/spec/schema.md`、判断の理由と細かい規則はADRとする
  - 仕様は、従う既存の規則を、中身まで要件（ER-###）として書く。「skill Xにそろえる」とだけ書かない
  - 計画は、実行するCLIのコマンドとMCPのツールが断る条件をコードから一覧にし、それぞれへの対応を決める。断られる選択肢を示さないことを優先する
  - 計画は、2回の実行の間に変わりうるものを挙げ、検出の方法を決める
- Spec Kitのテンプレートは、本体を変えず、`.specify/templates/overrides/` に置く。Spec Kitの更新で上書きされないためである
  - `spec-template.md`：「Requirements」に「Existing Rules」（ER-###）を加える
  - `plan-template.md`：「Existing Rules Check」のゲートを加える。`research.md` に「Existing Rules」の節を作る
- `specs/` を残すかは、次の機能の試行の後に決める。それまでは残す

## 理由

- 原則にすれば、`/speckit-analyze` はconstitutionの違反を自動でCRITICALにする。規則の書き出しが漏れた仕様と計画を、実装の前に止められる
- 断る条件はCLIのコードに一覧（`REFUSAL_CODES`）があるので、記憶でなくコードから洗い出せる
- 2回の実行の間の変更は、細部が実装で決まる。ただし、何が変わりうるかを計画で挙げておけば、検出の方法をレビューの前に決められる

## 採らなかった案

- Spec Kitをやめる：実装の前に食い違いを見つける効果はあった。足りなかったのは既存の規則の扱いで、手順で補える
- Spec Kit本体のテンプレートを直接変える：Spec Kitを更新すると上書きされる
- 既存のシステム全体の仕様を書き起こしてから使う：量が多く、`docs/spec/schema.md` とADRと重複する。機能ごとに、関係する規則だけを書き出す
