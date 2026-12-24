---
type: Decision
title: 場面を限って使う共通の決まりは、各skillのreference.mdに置く
decision_state: accepted
depends_on:
  - /decisions/adr-104-skill-common-path.md
  - /decisions/adr-037-plugin.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-15T07:29:04Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-15T07:45:52Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-15T07:45:52Z }
content_sha256: { frontmatter: "v2:75cf4e128bcdff776f61efc536c51d335bfadf472e7cfb90757c74048394b2b7", body: "v2:25661b279c80aa651d975a2a1e3c3d13492fa1561bcfaf6564882a3f2bae06c6" }
dependency_versions:
  /decisions/adr-037-plugin.md: { by: claude-code/claude-opus-5-5, at: 2026-11-26T12:41:24+09:00, of: 75cf4e12/25661b27 }
  /decisions/adr-104-skill-common-path.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T14:09:06Z, of: 75cf4e12/25661b27 }
---

# ADR-117: 場面を限って使う共通の決まりは、各skillのreference.mdに置く

## 状況

- 12のskillの共通の節は、どれも約36KBあり、SKILL.mdの全体（58〜85KB）の42〜63%を占めていた
- 共通の節のうち大きな項目は、場面を限って使う決まりだった。「CLIが断ったとき」（約4,300文字）、「依存関係を変えるとき」（約2,200文字）、「見直しを記録するとき」（約1,600文字）などである
- skillの試験では、実行役のほぼすべての回が「共通の書き方が長く、必要な決まりを探しにくい」と報告していた（ADR-104）
- ADR-104は、共通の節を別のファイルに移す案を採らなかった。読まずに進めて決まりを外すおそれがあり、12のskillに同じファイルを置く仕組みも要るためである。要約の後も読みにくさが残れば、改めて検討するとしていた
- 設計の問題A〜F（ADR-107、ADR-110〜ADR-116）で、共通の節の決まりの一部はCLIに移った。それでも、場面を限って使う決まりが大きく残った

## 決定

- 場面を限って使う共通の決まりを、各skillのフォルダの `reference.md` に移す。移すのは「依存関係を変えるとき」「見直しを記録するとき」「CLIが断ったとき」と、「日時の記録とフロントマターの変更」のうち例外の扱いである。「新しいキーの位置と書き方」は、`new` のたびに使うので残す
- SKILL.mdの共通の節には、毎回使う決まりを残す。移した項目には、同じ名前の項目を残し、どの場面で `reference.md` のどの節を読むかを書く。場面は、コマンドを使う前や、決まったコマンドの出力を見たときのように、具体的に書く。手で書かないことのような短い禁止は、SKILL.mdに残す。手順の中の「共通の書き方」の項目への参照は、そのまま使える
- 12の `reference.md` は同じ内容にする。`tests/skills-common.test.ts` で、内容が一致していることと、各節がSKILL.mdの共通の節で案内されていることを検査する
- 英語の参考訳は、1つのファイル `docs/skills/reference.en.md` にする
- この決定は、ADR-104のうち「共通の節を別のファイルに移す案は採らない」という判断を置き換える。「よく通る流れ」の節は残す
- 案、ファイル名、参考訳を1つにすることは、メンテナーの判断である

## 理由

- SKILL.mdの共通の節は約36KBから約18KBになり、skillを読むたびの量が減る
- 移すのは、きっかけがはっきりした決まりだけである。断られたときは、CLIがJSONの `refused` で知らせる（ADR-107）。読むきっかけを見落としにくい
- 各skillのフォルダに置くので、skillを1つだけコピーしても使える（ADR-037）

## 採らなかった案

- 共通の節をすべて移す案：SKILL.mdには「作業の前に読む」とだけ書くことになり、毎回読むので量が減らない
- 移さない案：実行役の報告が続く問題が残る
- 参考訳をskillごとに置く案：12の `reference.md` は同じ内容なので、訳も1つで足りる

## 影響

- 12のskillと参考訳の共通の節を変え、`reference.md` と `docs/skills/reference.en.md` を加える
- `AGENTS.md` の「skillを変更するPRでは参考訳も更新する」に、`reference.md` と `docs/skills/reference.en.md` を加える
- 移した後のskillの試験で、`reference.md` を読んで決まりを守っているかを確認する
