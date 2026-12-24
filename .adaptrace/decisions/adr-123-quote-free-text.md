---
type: Decision
title: コマンドに渡す自由な文は、一重引用符で囲む
decision_state: accepted
depends_on: /decisions/adr-116-log.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-15T19:50:12Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-15T19:50:12Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-15T19:50:12Z }
content_sha256: { frontmatter: "v2:d3b4450aaf1cf5c5632012695d2df565c746747dc9c4acb7da0d85a886087ffc", body: "v2:c4f78833fcea6b45302bb5f8cd364d6ea140f577ae55f5ef379cb2a0763c3a84" }
dependency_versions:
  /decisions/adr-116-log.md: { by: claude-code/claude-opus-5-5, at: 2026-12-15T07:02:00Z, of: d3b4450a/c4f78833 }
---

# ADR-123: コマンドに渡す自由な文は、一重引用符で囲む

## 状況

- skillには、`log` の `--message` を一重引用符で囲む決まりだけがあった。`--title`、`--set` の値、`health --keep --reason` には決まりがなかった
- skillの例では、二重引用符と一重引用符が混在していた
- 二重引用符で囲むと、シェルが `` ` `` と `$` を置き換える。題や理由に識別子（`` `state` `` など）を書くと、文が壊れる
- リリース後の課題5である

## 決定

- skillの共通の節「コマンドの書き方」に、自由な文の値（`--title`、`--set` の値、`--reason`、`--message` など）を一重引用符で囲む決まりを書く。値の中の `'` は `'\''` と書く。`--set` は、キーも含めて囲む
- `log.md` の項目の `--message` の決まりは、この決まりを指す形にする
- skillと参考訳の例を、一重引用符にそろえる
- CLIに、ファイルで値を渡すオプション（`--reason-file` など）は加えない
- 案の選択は、メンテナーの判断である

## 理由

- 一重引用符は、シェルの一般的な書き方で、中の文字を置き換えない。`'` の書き方だけを覚えればよい
- 決まりを1か所にまとめると、オプションが増えても、skillごとに書かなくてよい

## 採らなかった案

- ファイルで値を渡すオプションを加える案：オプションが増え、ファイルを作って消す手順も要る。一重引用符で足りる
