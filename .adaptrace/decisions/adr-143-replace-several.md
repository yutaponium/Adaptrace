---
type: Decision
title: 複数の文書を1つで置き換えられるようにし、人の中止を写しで消さない
decision_state: accepted
depends_on:
  - /decisions/adr-053-supersede-command.md
  - /decisions/adr-134-document-lifecycle.md
  - /decisions/adr-138-versions-and-finalize.md
  - /decisions/adr-140-v4-development.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-23T07:01:46Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-6, at: 2026-12-23T10:31:47Z, migrated: true }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-23T10:31:47Z }
content_sha256: { frontmatter: "v2:8d61ff606e388e9f2122d294b70020ce624f999ccd83c4769198243a63482f11", body: "v2:7d3e25a1d384e5c292b9c69ca8dc2a3c46a28a507f7615ac9c4922c2fdf89284" }
dependency_versions:
  /decisions/adr-053-supersede-command.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T00:30:03+09:00, of: 8d61ff60/7d3e25a1 }
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: 8d61ff60/7d3e25a1 }
  /decisions/adr-138-versions-and-finalize.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: 8d61ff60/7d3e25a1 }
  /decisions/adr-140-v4-development.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:07Z, of: 8d61ff60/7d3e25a1 }
---

# ADR-143: 複数の文書を1つで置き換えられるようにし、人の中止を写しで消さない

## 状況

- v3.xの `supersede` は、1つの文書で複数の古い文書を置き換えられる。ADR-053は、複数の判断をまとめる置き換えを表せることを、このコマンドを作る理由の1つにした
- ADR-134とADR-138は、`finalized.supersedes` に複数の対象を書けるかを決めていない。1つに限ると、v3.xの文書を移行するときに、置き換えの関係が失われる
- ADR-134は、`status: deprecated` の横に `superseded_by` があれば写しとみなす。一方のブランチで決定Aを中止し、もう一方で決定BがAを置き換えてマージすると、Aに写しを書いた時点で、人の中止が写しに変わる。その後にBを取り消すと、中止したAが有効に戻る

## 決定

どちらもメンテナーの判断（2026-12-23）。

### 複数の文書の置き換え

- `supersedes` と `finalized.supersedes` は、1つのパスか、パスのリストにする。リストのどの文書も、廃止（置き換え済み）になり、行き先は新しい文書になる
- `finalize` は、どれか1つでも置き換えられない対象があれば断る。一部だけを置き換えることはない
- 確定を取り消すと、置き換えたすべての文書で、置き換えの効力がなくなる
- 版が置き換えるのは、これまでどおり1つの版だけとする
- `amends` は1つだけとする。複数を改めた文書の一方だけが廃止になったときの段階を、決められないためである

### 人が中止した文書の写し

- 人が中止した文書（`status: deprecated` があり、`superseded_by` がない文書）には、置き換えの写しを書かない。段階は、これまでどおり「置き換え済み」を先に示す
- 置き換えた文書の確定を取り消しても、人が中止した文書は中止のまま残る
- 置き換えられている間は、人が中止した文書でも、確定を取り消せない。先に、置き換えた文書を取り消す

## 理由

- 決定を統合したとき、統合前のどの決定に依存する文書も、新しい決定につながる。1つに限ると、残りの決定は中止することになり、依存元を人が付け替える必要がある
- 正本は新しい文書だけに書くので、対象が複数でも、効力は1回の書き込みで生じる。途中で止まった状態は生まれない
- 写しは、古い文書だけを開いた人のための表示である。表示のために、人が書いた判断を消さない
- 決まりの変更なので、実装より先にモデルで検査した。操作の無作為な並び18,000通りで、違反はなかった。2つの決まりをそれぞれ外すと、検査が違反を見つける

## 採らなかった案

- `supersedes` を1つに限る：決定の統合を表せない
- 人が中止した文書にも `superseded_by` を書き、中止だったことを別のキーに残す：表示のために、状態を表すキーが増える
- 人の中止と置き換えが重なったら、エラーにして人が修正する：どちらの判断も正しく、修正すべき誤りがない

## 影響

- 人が中止した文書のファイルだけを開いた人には、置き換えた文書が分からない。コマンドの判定では分かる
- マージの結果、`status: deprecated` と `superseded_by` の両方が古い文書に残ったときは、人の中止だったことを文書から判定できない。この場合は、写しとして扱う
- `validate` は、人が中止した文書に置き換えの写しがなくても、違いとして示さない
- 判定は、v4.0の共通の関数（`specs/003-lifecycle-core/`）に実装する。複数の対象を確定するコマンドは、`finalize` を作る機能で加える
