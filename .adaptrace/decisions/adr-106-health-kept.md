---
type: Decision
title: healthの提案を残すと決めたことを、文書のフロントマターのhealth_keptに記録する
decision_state: accepted
depends_on:
  - /decisions/adr-034-health-skill.md
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-078-frontmatter-by-tools.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T17:38:07Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-13T17:50:56Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T17:50:56Z }
content_sha256: { frontmatter: "v2:2c01e37b6a8e2c1f5aca3e46cb8c4871597df8c80390e1e3db21a68f1bcfb3f2", body: "v2:b54f505ee092acb2445132ba68f6fd0d94302c4292527ff861f5ec2fcc97e9a5" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 2c01e37b/b54f505e }
  /decisions/adr-034-health-skill.md: { by: claude-code/opus-5.5, at: 2026-11-26T10:19:55+09:00, of: 2c01e37b/b54f505e }
  /decisions/adr-078-frontmatter-by-tools.md: { by: claude-code/claude-opus-5-5, at: 2026-12-07T18:41:55Z, of: 2c01e37b/b54f505e }
---

# healthの提案を残すと決めたことを、文書のフロントマターのhealth_keptに記録する

## 状況

`adaptrace health` は、依存関係を整理する提案（`deprecated-target`、`redundant-dependency`、`orphan`）を示す。どれもエラーではなく、残す理由があれば、そのままにしてよい（ADR-034）。しかし、残すと決めたことを記録する方法がない。次に `health` を実行すると同じ提案が出て、利用者は同じ判断をやり直す。

skillの試験でこれが指摘され、skill `adaptrace-health` に「`log.md` に決まった形の行を書き、次回はその行を探して照らし合わせる」と書く案を作った。しかし、照らし合わせはskillの中の判定で、ADR-026（計算や判定はCLIに作る）に反する。`log.md` は人が読む記録で、機械が読む形を決める場所でもない。`health` を直接使う人やCIにも効かない。

記録の場所として、`adaptrace.yml` に一覧を置く案と、文書と `adaptrace.yml` の両方に置く案も検討した。`adaptrace.yml` だけでは、文書を移動や削除したときに一覧が古くなる。両方に置くと、食い違ったときにどちらに従うかを決められない。

## 決定

- 提案を残すと決めたことは、提案の対象の文書のフロントマターに、Adaptraceの拡張のキー `health_kept` で記録する。対象の文書は、`deprecated-target` と `redundant-dependency` では依存関係のキーを持つ文書、`orphan` では孤立した文書である
- 同じ依存を2回以上書いた `redundant-dependency` は、記録の対象にしない。重複を外す提案で、残す理由がないためである。同じ依存の、別の経路でも届くという提案と区別できないことも理由である
- `health_kept` は、`{ code, kind, to, reason, by, at }` のリストである
  - `code`：提案の種類（`deprecated-target`、`redundant-dependency`、`orphan`）
  - `kind` と `to`：依存関係のキーと依存先。`orphan` では書かない
  - `reason`：残す理由。利用者の言葉で書く
  - `by` と `at`：判断した人と日時
- 記録は、`adaptrace health --keep <文書>:<code>[=<キー>:<依存先>] --reason <理由> --by <actor>` で書く。`--write` がなければ差分だけを示す。外すときは `--unkeep` を使う。手で書かない（ADR-078）。`set` は `health_kept` を断る
- `health` は、記録と `code`、`kind`、`to` が一致する提案を、消さずに「kept」として分けて示す。理由と、判断した人と日時も示す。JSONでは各項目に `kept` を加える。記録はあるが一致する提案がもうない項目も示し、`--unkeep` で外すよう案内する
- `health_kept` は内容のハッシュに入れない。書くと `modified` だけが変わり、依存元は見直しの対象にならない。`state` などと同じ扱いである
- 書き込むときは、ほかの書き込むコマンドと同じく、共通の検査（ADR-082）と書き込む直前の確認（ADR-105）を行う
- `validate` は、`health_kept` の形が正しくなければ警告する
- MCPのツールは、この決定では加えない。MCPだけのクライアントで要るとなれば、別に決める

## 理由

- 判断が文書と一緒に動くので、移動や削除で古い記録が残らない
- 照らし合わせをCLIが行うので、skill、CLIを直接使う人、CIで同じ結果になる
- 記録は消さずに分けて示すので、残した判断を後から見直せる。一覧は `health` の出力で1か所で見られる

## 影響

- `src/health.ts`、`health` のコマンド、`set`、`validate`、仕様（`schema.md` と英語版）を変える
- skill `adaptrace-health` の「そのままにする」の扱いを、`health --keep` に置き換える。`log.md` に決まった形の行を書く案は採らない
- skillを変えるので、ADR-042に従って試験を行う
