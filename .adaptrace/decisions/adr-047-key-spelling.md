---
type: Decision
title: 依存関係のキーと型の書き間違いを、`validate` が既知の名前を示して警告する
decision_state: accepted
created: { by: process:git, at: 2026-11-28T19:38:18+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-28T19:56:13+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-28T19:56:13+09:00, sha256: { frontmatter: "v1:f2b6014692140e761196b9d6aeb800eccf8856dd678d689b3abcd62e5bb0e4eb", body: "v1:4c05148676ff00de138a4d53d156bd76972c082a73f1033eadd542e9d472d081" } }
depends_on:
  - /decisions/adr-008-okf-alignment.md
content_sha256: { frontmatter: "v2:c324dabff578cbb26a94aca9784d69f9e01dcf4fa043df8592cc99ce476f045c", body: "v2:4c05148676ff00de138a4d53d156bd76972c082a73f1033eadd542e9d472d081" }
dependency_versions:
  /decisions/adr-008-okf-alignment.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: c324dabf/4c051486 }
---

# 依存関係のキーと型の書き間違いを、`validate` が既知の名前を示して警告する

## 決定

- フロントマターのキーが、既知のキーに近い綴りなら、`validate` が `key-spelling` として警告し、意図したと思われるキーを示す。既知のキーは、依存関係のキー、`docs/spec/schema.md` の「フロントマター」にある表のキー、`okf_version`、`timestamp`、コマンドが読む `owner`、`due`、`backlog`
- 近い綴りとみなす条件
  - 大文字・小文字と区切り（`_`、`-`、空白）を除くと同じ
  - 末尾の `s` だけが違う
  - 書いたキーが6文字以上で、編集距離（隣り合う2文字の入れ替えを1と数える）が1。ただし、7文字以下で同じ長さの1文字の置き換え（`charges` と `changes`）は除く。短い語は、1文字の置き換えで別の語になりやすいため
  - 両方が9文字以上で、先頭の3文字が同じで、編集距離が2
  - ただし、既知のキーに単語を付け足したキー（`description_en`、`verified_by`）は、別のものを表すので除く
  - ただし、依存関係でないキーの単語を丸ごと別の単語にしたキー（`requested_by` に対する `requested_at`）は、別のものを表すので除く。依存関係のキー（`depends_to`）は除かない。書き間違いのほうが起こりやすく、見逃すと依存関係が漏れるため
  - 依存関係の別の言い方（`dependencies`、`dependency`、`depends`、`depend`、`derived`、`derives`、`satisfy`、`blocking`）
  - `changed` は、`changes` と1文字違いだが、日時のキーとして使われることが多いので除く
- 依存関係を相手の側から書いたキー（`blocked_by`、`blocked`、`blocked_on`、`blocks_on`、`blocks_by`、`blocker`、`blockers`、`superseded_by`、`superseded`、`satisfied_by`、`satisfied`、`satisfiers`、`depends_on_by`、`depended_on`、`dependents`、`derived_by`、`changed_by`）も警告し、相手の文書に書くキーを示す。`blocked`、`superseded` などは既知のキーと1文字違いだが、既知のキーに書き換えると関係の向きが逆になるため、相手の側から書いたキーとして扱う。`blocks` の側のキーは、この文書の `depends_on` でも書けることを示す
- 型は、これまでの `type-spelling` を広げる。表の型と、大文字・小文字と区切りを除いて同じか、複数形か、編集距離が2以下なら警告する。キーと同じく、7文字以下で同じ長さの1文字の置き換えは除き（`Melting`）、編集距離が2のときは、先頭の3文字が同じものか、先頭の2文字が同じで文字の並びだけが違うもの（`Desicion`）に限る（`Revision`、`Retirement` は警告しない）。表の型が5文字以下なら、1文字多いか、隣り合う2文字を入れ替えたときだけ警告する（`Ask`、`Disk` は警告しない）。短い語は、1文字の置き換えで別の語になりやすいため
- 依存関係のキーとみなす警告は、値がパスかリストのときだけ出す。`blocked: true` のような真偽値は、依存関係の書き間違いではない
- どちらも警告とし、エラーにしない。終了コードは変えない

## 理由

- このツールの価値は、記録した依存関係をたどって、変更時に関係する文書を探せることにある。依存関係のキーを書き間違えると、OKFでは知らないキーが許されるため、エラーにならない。その依存関係は存在しないものとして扱われ、`impact` と `stale` から黙って漏れる。記録した時点では気づけず、変更のときに初めて漏れが分かる
- 型の書き間違い（`Decison`）も、独自の型として扱われ、`list --type Decision` や `coverage` から漏れる
- 依存関係を相手の側から書く（`blocked_by`）のは、他のツール（Backlog.mdの `dependencies` など）の習慣から起こりやすい。Adaptraceは、関係を一方の文書にだけ書く
- エラーにしないのは、OKFが独自のキーと型を許すためである（設計原則2）。近い綴りの独自のキーを意図して使うプロジェクトもありうる

## 検討した他の案

- 知らないキーをすべて警告する：`owner`、`due` などの独自のキーは、仕様で許している。警告が多すぎて、本当の書き間違いが埋もれる
- エラーにする：OKFが許す書き方を拒むことになる。独自のキーで、たまたま近い綴りのものを使えなくなる
- 5文字以下のキーにも編集距離を使う：`size` と `side`、`rule` と `role` のように、独自のキーと既知のキーが1文字違いになりやすく、誤検出が多い
- 6文字以上のキーに、編集距離2まで一律に使う：`channel` と `changes`、`stages` と `status` のように、無関係な語が近くなり、誤検出が多い
