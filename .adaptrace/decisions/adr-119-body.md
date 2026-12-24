---
type: Decision
title: 既存の文書の本文は、adaptrace bodyで.bodyに書き出してから変更する
decision_state: accepted
depends_on:
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-110-new-at.md
  - /decisions/adr-111-body-file-for-records.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-15T12:59:51Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-15T13:04:57Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-15T13:04:57Z }
content_sha256: { frontmatter: "v2:df125bcd341105acf8644763be9ae0988b2991785f2850759979609adc1dc984", body: "v2:d207a0a6aee74a2dd3aae66092eb8d37397acdd1eab1943edd7196e5d8c0b145" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: df125bcd/d207a0a6 }
  /decisions/adr-110-new-at.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T23:48:28Z, of: df125bcd/d207a0a6 }
  /decisions/adr-111-body-file-for-records.md: { by: claude-code/claude-opus-5-5, at: 2026-12-14T23:23:44Z, of: df125bcd/d207a0a6 }
---

# ADR-119: 既存の文書の本文は、adaptrace bodyで.bodyに書き出してから変更する

## 状況

- 既存の文書の本文を変えるとき、skillは文書をReadで読み、フロントマターを除いた本文の全体を `<文書>.md.body` に書き写していた。その `.body` を変更し、`review` か `stamp` の `--body-file` で渡す（ADR-111）
- 変えたいのが一部だけでも、全体の書き写しが要った。書き写しで本文がずれることがあり、skillの試験で挙がる不明な点（Skill issues）の原因になっていた
- 本文を書き写す処理は、同じ入力なら同じ結果になる。ADR-026では、CLIに作る範囲に当たる

## 決定

- コマンド `adaptrace body <文書>` を加える。文書の本文だけを標準出力に出す
- `--write` を付けると、文書の隣の `<文書>.md.body` に、今の本文を書く。`--body-file` が書き込んだ後に削除するファイルと同じ場所である（ADR-110）
- 本文は、フロントマターを閉じる `---` の次の行からである。フロントマターの直後の空行1行は含めない。改行はLFにそろえ、BOMは除く。書き出した本文をそのまま `--body-file` で渡すと、文書は変わらない
- 本文が `---` の行で始まる文書では、`--write` を断る（`unsafe-edit`）。`--body-file` がフロントマターと読んで断るためである
- `.body` がすでにあれば、上書きせずに断る（`body-exists`、対処の種類は `ask-person`）。まだ渡していない本文が入っているかもしれないためである
- エージェントは、書き出した `.body` の必要な箇所だけを、編集のツールで変更する。末尾への追記、見出しの下への挿入、一部の修正を、同じ手順で扱う
- `.body` を書き出した後に、ほかの人が文書を変えた場合は、`review` や `stamp` のプレビューの差分に、その変更を戻す形で出る。差分を示して承認を得る今の手順で気づけるので、追加の確認はしない
- `info` の `features` に `body` を加える
- MCPのツールは作らない。MCPには、文書を読むツールがすでにある
- 案と名前は、メンテナーの判断である

## 理由

- 本文の全体を書き写さないので、変えない箇所がずれない
- 本文の変え方を問わず、手順が1つで済む

## 採らなかった案

- `review` と `stamp` に `--append-file` を加え、本文の末尾に追記する案：扱えるのは末尾への追記だけである。見出しの下への挿入や一部の修正には、書き写しが残る
- `--replace <古い文>=<新しい文>` で置き換える案：同じ文が複数あるときや、改行を含むときの決まりが要る

## 影響

- `docs/spec/schema.md` と英語版、`CHANGELOG.md`、`docs/STATUS.md`、`AGENTS.md` を更新する
- skillの、Readで読んで本文の全体を `.body` に書く手順は、別のPRで `adaptrace body --write` を使う形に置き換える
