---
type: Decision
title: skillの冒頭に、よく通る流れの要約を置く
decision_state: accepted
depends_on:
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-042-skill-test-judgement.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T14:08:54Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-13T14:09:06Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T14:09:06Z }
content_sha256: { frontmatter: "v2:d5039dde2be2f5781158254f177adad84bf33ecb2ba9b39aac644204cdc418f5", body: "v2:34022685563608d61a913dd424d8dc0883bd7eebfd323fcddba295ec1dd73503" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: d5039dde/34022685 }
  /decisions/adr-042-skill-test-judgement.md: { by: claude-code/claude-opus-5-5, at: 2026-11-26T19:19:44+09:00, of: d5039dde/34022685 }
---

# skillの冒頭に、よく通る流れの要約を置く

## 状況

v3.0.0の前と後のskillの試験で、実行役のほぼすべての回が「共通の書き方が長く、そのskillで使わない分岐が多い。必要な決まりを探しにくい」と報告した（#127 の項目9）。共通の節は、12のskillで同じ文面にしている（`tests/skills-common.test.ts`）。どのskillでも同じ決まりで書き込むためである。一方で、skillごとに使う決まりは一部だけで、よく通る流れも手順の中に散らばっている。

## 決定

- 各skillの冒頭（「守ること」の前）に、節「よく通る流れ」を置く。そのskillで最も多い場面を、手順の番号を示しながら、数行の番号付きの一覧で要約する
- 要約は、手順への案内である。新しい決まりを書かない。要約と手順が食い違うときは、手順に従うと書く
- 共通の節は変えない。別のファイルに移す案（本文から必要なときに読ませる）は採らない。読まずに進めて決まりを外す恐れがあり、12のskillに同じファイルを置く仕組みも要るためである。要約の後も読みにくさが残れば、改めて検討する

## 理由

- 実行役が最初に読む位置に流れの要約があれば、手順と共通の節のどこを読めばよいかが分かる
- 共通の節を残すので、書き込みの決まりは今までどおりすべてのskillで同じになる
- 要約に決まりを書かないので、要約と手順の二重管理で決まりが食い違う恐れは小さい

## 影響

- 12のskillと参考訳（`docs/skills/*.en.md`）に節を加える
- 手順を変えたPRでは、要約も合わせて直す
- skillの試験は、ADR-042の目安に従う。全skillを1回ずつと、`adaptrace-review` と `adaptrace-health` を3回ずつ実行する
