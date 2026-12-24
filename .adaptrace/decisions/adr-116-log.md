---
type: Decision
title: log.mdへの1行の追加は、adaptrace logで行う
decision_state: accepted
depends_on:
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-114-today.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-15T06:59:35Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-15T07:02:00Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-15T07:02:00Z }
content_sha256: { frontmatter: "v2:230fb3834ea4d94c615a8b1ac6137efb3324326ea38a6cbc6af64f558f720490", body: "v2:082cec80a9cc8f43249bde0725da0755b19a7b1073644d419f2ece55d126a9ef" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 230fb383/082cec80 }
  /decisions/adr-114-today.md: { by: claude-code/claude-opus-5-5, at: 2026-12-15T05:30:42Z, of: 230fb383/082cec80 }
---

# ADR-116: log.mdへの1行の追加は、adaptrace logで行う

## 状況

- 12のskillにある共通の節「`log.md`」は、1段落を占めていた。中身は、日付の見出しの順、見出しを作る位置、ファイルの題との関係、行の形、新しい行を上に書くこと、今日の日付の決め方、`no-timezone` の扱いである
- どれも、同じ入力なら同じ結果になる処理である。ADR-026では、CLIに作る範囲に当たる
- 今日の日付の決め方は、ADR-114とADR-115で `today` と `info` に移した。それでも、skillには日付と見出しの決まりが残っていた
- 仕様（`docs/spec/schema.md`）は「日付ごとの見出しで、新しい順」だけを決めていた

## 決定

- コマンド `adaptrace log [bundle] --label <ラベル> --message <説明>` を加える。既定はプレビューで、`--write` で書き込む
- 今日の日付は `today` と同じ方法で決める。`--timezone` か `adaptrace.yml` の `timezone` を使う。どちらもなければ `no-timezone` で断る
- 今日の見出し（`## YYYY-MM-DD`）があれば、その直下、既存の行より上に `* **<ラベル>**: <説明>` を書く。なければ、今日より古い日付の見出しのうち一番上のものの上に見出しを作る。古い見出しがなければ、ファイルの末尾に作る。コードブロックの中の見出しは数えない
- `log.md` がなければ、`init` と同じ題 `# Log` で作る
- 同じ見出しに同じ行がすでにあれば、書き込まず、`duplicate` で知らせる。終了コードは0
- `--label` は英字だけの1語、`--message` は空でない1行に限る。ラベルの一覧は決めない
- 移行前のバンドルは、ほかの書き込むコマンドと同じく断る。書き込む直前に、読んだときから `log.md` が変わっていないかを確認する（ADR-105）
- MCPのツールは作らない
- 行の形と、説明で挙げる文書へのリンクをバンドル絶対パスで書くことは、仕様に書く。1回の作業で `Creation` と `Update` をそれぞれ1行書くことは、作業のまとめ方なので、skillに残す
- 名前と、同じ行を終了コード0で扱うこと、MCPのツールを作らないことは、メンテナーの判断である

## 理由

- 見出しと行の位置をCLIが決めるので、12のskillに同じ決まりを書かなくてよい
- skillの実行をやり直しても、同じ行が2つにならない。断ると、やり直しのたびに対処が要る
- MCPのツールは書き込まない方針である。1行のプレビューだけのツールは、使う場面がない

## 採らなかった案

- `note`、`journal` という名前：ファイル名と同じ `log` の方が分かりやすい
- 同じ行を `nothing-to-do` で断る案：やり直しで断られると、skillに扱いが要る
- ラベルを決まった一覧にする案：既存のバンドルで `Create` などを使っている

## 影響

- `docs/spec/schema.md` と英語版、`CHANGELOG.md`、`docs/STATUS.md`、`AGENTS.md` を更新する
- `info` の `features` に `log` を加える
- skillの共通の節「`log.md`」は、別のPRで `adaptrace log` を使う形に置き換える
