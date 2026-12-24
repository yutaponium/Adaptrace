---
type: Decision
title: index.mdの目次の行は、adaptrace indexで書く
decision_state: accepted
depends_on:
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-116-log.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-15T13:40:29Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-15T15:40:15Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-15T15:40:15Z }
content_sha256: { frontmatter: "v2:24bd7b6c6028e80ad90c4e685b24c316317ece5ea711c44681263bd4a1782c27", body: "v2:6ad959e96091815fb5fa7315424a9184a5796d61b7cb616910d648ad35de2320" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 24bd7b6c/6ad959e9 }
  /decisions/adr-116-log.md: { by: claude-code/claude-opus-5-5, at: 2026-12-15T07:02:00Z, of: 24bd7b6c/6ad959e9 }
---

# ADR-120: index.mdの目次の行は、adaptrace indexで書く

## 状況

- 9つのskillが、新しい文書を作るたびに、そのディレクトリの `index.md` に `* [表示名](ファイル名)` の1行を手で書いていた。`index.md` がなければ見出しを付けて作り、ルートの `index.md` にもリンクを加えていた
- この決まりは、skillごとに少しずつ違う書き方で書かれていた。skillの試験では、行を加える位置、ルートの `index.md` のフロントマター、示す差分の形が分からないと挙がっていた
- どれも、同じ入力なら同じ結果になる処理である。ADR-026では、CLIに作る範囲に当たる

## 決定

- コマンド `adaptrace index <文書>...` を加える。文書ごとに、そのディレクトリの `index.md` に `* [<title>](<ファイル名>)` の1行を加える。既定はプレビューで、差分を示す。`--write` で書き込む
- 行は、ファイルの末尾に加える。末尾が一覧の行なら続けて、そうでなければ空行を挟む。同じ文書へのリンクがすでにあれば、加えない。終了コードは0である。リンクの書き方（`./`、バンドル絶対パス）は問わない。リンクは `validate` と同じく、CommonMarkのパーサーで読む（ADR-121）。コードブロックの中のリンクは数えない
- 表示名の `[`、`]`、`\` はエスケープし、ファイル名の空白、括弧、`%`、`<`、`>`、`#`、`?`、`\`、`&` はエンコードする
- 書く前に、変えた後の `index.md` を読み直す。加えたリンクと削除したリンクのほかに、読めるリンクが変わるなら、推測で書かずに断る（`unsafe-edit`、対処の種類は `fix-by-hand`）。たとえば、閉じていないコードブロックやHTMLのコメントの後に加えた行は、リンクとして読めない。削除する行に、ほかのパスへのリンクもある場合も断る
- `index.md` がなければ、`# <見出し>` で作り、親のディレクトリにある `index.md` の末尾に、リンクを加える。見出しは、`init` が作るディレクトリならその名前（`Requirements` など）、ほかは `--heading` で渡す。ないと使い方の誤りである。`--heading` を指定すると、`init` が作るディレクトリでもその見出しを使う。指定した実行で新しい `index.md` が2つ以上できるときは、使い方の誤りである。親の `index.md` もなければ断る（`no-parent-index`、対処の種類は `fix-by-hand`）
- `--remove <パス>` で、そのディレクトリの `index.md` から、そのパスへのリンクを含む行を削除する。文書がもうなくてもよい
- 移行前のバンドルは断る。書き込む直前に、読んだときから `index.md` が変わっていないかを確認する（ADR-105）
- `info` の `features` に `index` を加える
- MCPのツールは作らない
- 名前、`--remove` を同じPRで加えること、変えた後の内容を読み直して断ることは、メンテナーの判断である

## 理由

- 行の形と位置、新しい `index.md` の作り方をCLIが決めるので、skillに書かなくてよい
- やり直しても行が2つにならない

## 採らなかった案

- 行の形を既存の行（`* [ADR-001](...) - 題` など）に合わせる案：既存の形を読み取る規則が要る。決まった形の方が、結果を予測しやすい
- 表示名の `[`、`]` を別の文字に置き換える案：表示名が題と変わる。閉じていないコードブロックの問題も残る
- 同じ行があるかの確認と `--remove` をやめ、追記だけにする案：やり直すと行が2つになる。下書きを消す場面にも対応できない
- `new` に `--index` を加える案：下書きの削除、移した文書、置き換えなど、`new` を使わない場面を扱えない

## 影響

- `docs/spec/schema.md` と英語版、`CHANGELOG.md`、`docs/STATUS.md`、`AGENTS.md` を更新する
- skillの、`index.md` に手で行を書く決まりは、別のPRで `adaptrace index` を使う形に置き換える
