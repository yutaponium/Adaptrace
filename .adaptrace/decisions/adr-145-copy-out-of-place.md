---
type: Decision
title: 置き換えられない文書に写しがあれば、エラーにして修正を求める
decision_state: accepted
depends_on:
  - /decisions/adr-134-document-lifecycle.md
  - /decisions/adr-144-copy-of-unreadable.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-23T09:26:00Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-6, at: 2026-12-23T10:31:50Z, migrated: true }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-23T10:31:50Z }
content_sha256: { frontmatter: "v2:19ad3f54f100763a26b8a3eb512b6666435242c17cf4f75f185e6a442cd21445", body: "v2:2bd52b4b563bd5570973beb6ba0217b046f9583e8254a3278af61b75b53d8155" }
dependency_versions:
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: 19ad3f54/2bd52b4b }
  /decisions/adr-144-copy-of-unreadable.md: { by: claude-code/claude-opus-5-6, at: 2026-12-23T10:31:48Z, of: 19ad3f54/2bd52b4b }
verified: { by: claude-code/claude-opus-5-6, at: 2026-12-23T10:33:08Z }
---

# ADR-145: 置き換えられない文書に写しがあれば、エラーにして修正を求める

## 状況

- ADR-134は、`status: deprecated` の横に `superseded_by` があれば、置き換えの写しとみなす。写しは、`finalize` が必要な文書にだけ書かれる
- 要件やタスクのように `finalize` しない文書は、置き換えも改定もされない。そこに人が `status: deprecated` と `superseded_by` を書くと、写しとみなされ、中止した文書が更新中に戻って見える。写しをそろえる処理は、人が書いた中止を消す。`finalize` していない下書きの決定でも同じである
- 写しが指す文書の `finalized` が壊れ、置き換えた相手も分からないときは、古い文書が有効に見える。ADR-144は、フロントマターを読めない場合だけを扱う

## 決定

メンテナーの判断（2026-12-23）。

- コマンドが置き換えと改定の対象にするのは、`finalize` した文書だけである。`finalize` しない文書と、`finalized` のない文書（下書きの決定、議事録、版など）に `superseded_by` か `amended_by` があれば、段階を「判定できない」とし、修正を求める。理由は `record-to-fix` とする。人の中止とも、写しともみなさない
- `finalize` した文書でも、`superseded_by` が1つのパスでないか、`amended_by` がパスかパスのリストでなければ、同じ扱いにする。値のないキー（`null`）は、キーがないのと同じとする
- 新しい文書の `finalized` が、`finalized` のない決定などを置き換えていれば、これまでどおり「置き換え済み」とする。置き換えの事実は、新しい文書にあるためである（ADR-134）。その文書に写しは書かない
- 写しが指す文書の `finalized` が壊れている場合の判定は、加えない。壊れた文書には「修正が必要」と示すので、それを修正する
- 壊れた状態を残さないことは、`validate` で確認する。照会のコマンドを `format: 3` に切り替える機能で、次の3つを検査に加える
  - `finalized` の形の誤りと、この決定で「判定できない」とする文書
  - 写しと、正本から求めた値との違い（ADR-134）
  - `finalized` のない文書を、置き換えか改定の対象にしている記録

## 理由

- コマンドは、`finalized` のない文書に写しを書かない。書けないはずのキーがあるのは、書いた人の意図と文書が食い違っている状態である。推測でどちらかに決めず、人が修正するほうが確かである
- 壊れ方ごとに判定の決まりを追加すると、写しを判定に使う場面が増える。`validate` は、プラグインのhook（ADR-060）、pre-commit、CIで実行できるので、マージの直後に見つけられる。gitの履歴から元の内容にも戻せる

## 採らなかった案

- `finalize` しない文書では、`superseded_by` を無視して人の中止とみなす：書き間違いに気付けない
- 写しが指す文書の `finalized` が壊れていれば、古い文書も判定できないとする：写しを判定に使う場面が増える。`supersedes` のキーが残っていれば、今の決まりでも判定できないと示せる

## 影響

- `adaptrace.yml` の `record_types` から型を外すと、その型の文書に残っている写しがエラーになる。写しを外して修正する
- 写しが指す文書の `finalized` と `supersedes` の両方が失われると、修正するまで、古い文書が有効に見える。その間に古い文書へ書き込むと、写しが消える
- 固定した文書から、マージの失敗などで `finalized` だけが消えると、残った写しがエラーになり、気付ける
- モデル（`tests/model/`）は、コマンドが書かないキーを含まないので、変えない
