---
type: Decision
title: skillの共通の部分は、1つの元のファイルから生成する
decision_state: accepted
depends_on:
  - /decisions/adr-117-skill-reference.md
  - /decisions/adr-037-plugin.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-16T01:55:44Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-16T01:55:44Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-16T01:55:44Z }
content_sha256: { frontmatter: "v2:e35db79666293f4cacaeab17f11085a877327a432097ebe0ac26d22539535018", body: "v2:5686280ca3e55d13b8fe86d26b2b1f6632d7ccee04dad00d7d91f4b31f85b0ed" }
dependency_versions:
  /decisions/adr-037-plugin.md: { by: claude-code/claude-opus-5-5, at: 2026-11-26T12:41:24+09:00, of: e35db796/5686280c }
  /decisions/adr-117-skill-reference.md: { by: claude-code/claude-opus-5-5, at: 2026-12-15T07:45:52Z, of: e35db796/5686280c }
---

# ADR-124: skillの共通の部分は、1つの元のファイルから生成する

## 状況

- 12のskillは、同じ共通の節（「共通の書き方」）と同じ `reference.md` を持つ。skillを1つだけコピーしても使えるようにするためである（ADR-037、ADR-117）
- 英語の参考訳（`docs/skills/<skill>.en.md`）も、同じ共通の節を持つ
- `tests/skills-common.test.ts` は、写しが同じであることを検査していた。ただし、どれが元かは決まっていなかった。変更するときは、12の `SKILL.md`、12の参考訳、12の `reference.md` を、そのつど手で、または使い捨てのスクリプトでそろえていた
- リリース後の課題11（コードの見直し）で、元のファイルから生成すれば変更の手間が減ると指摘した

## 決定

- 共通の部分の元のファイルを、`scripts/skills-shared/` に置く
  - `common.md`：共通の節（日本語）
  - `common.en.md`：共通の節（英語の参考訳）
  - `reference.md`：`reference.md` の本体（日本語）
- `bun scripts/skills-shared.ts` で、12の `SKILL.md` と12の参考訳の共通の節、12の `reference.md` を書く。`--check` を付けると書き込まず、元と違うファイルを示す
- 共通の部分を変えるときは、元のファイルを変更し、スクリプトを実行する。写しを直接変更しない
- `tests/skills-common.test.ts` は、各ファイルが元のファイルから生成した結果と一致することを検査する
- 各skillのフォルダには、これまでどおり写しを置く。skillを1つだけコピーしても使える（ADR-037）
- `reference.md` の英語の参考訳は、これまでどおり1つのファイル `docs/skills/reference.en.md` とする
- この決定は、ADR-117のうち「12の `reference.md` は同じ内容にし、テストで一致を検査する」の方法を置き換える
- 案と元のファイルの場所は、メンテナーの判断である

## 理由

- 変更する場所が1か所になる。写しを手でそろえる手間と、そろえ損ねがなくなる
- どれが元かがはっきりする。2つのskillを別々に変えたときに、片方の変更が失われることがない

## 採らなかった案

- 元のファイルを置かず、指定した1つのskillから写す案：ファイルは増えないが、どれが元かが実行のたびに変わる
- 今のまま、テストで一致を検査するだけにする案：変更の手間が減らない

## 影響

- `scripts/skills-shared/` と `scripts/skills-shared.ts` を加える
- `AGENTS.md` の、skillの共通の部分を変更するときの決まりを書き換える
