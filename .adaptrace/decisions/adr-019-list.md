---
type: Decision
title: 文書の一覧は、フロントマターのキーを列にした表として出力する
decision_state: accepted
created: { by: claude-code/opus-5.5, at: 2026-11-25T18:00:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/opus-5.5, at: 2026-11-25T18:00:00+09:00, migrated: true }
generated: { by: claude-code/opus-5.5, at: 2026-11-25T18:00:00+09:00 }
depends_on:
  - /decisions/adr-010-last-updated.md
verified: { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00, sha256: { frontmatter: "v1:b0046e2c0de424a45b40767ef201d1f7b599ba719bd2cbcac8cbc3bc0bfd3ffe", body: "v1:7b898fb22862e29a37dd36c82d3f41eade75e0edae7a49ca75ac3693d11bdb79" } }
content_sha256: { frontmatter: "v2:f616e4ddfa18632fa8e8ca04cd917bb9630134a295c6a70bf95b1fc5b72ec519", body: "v2:7b898fb22862e29a37dd36c82d3f41eade75e0edae7a49ca75ac3693d11bdb79" }
dependency_versions:
  /decisions/adr-010-last-updated.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: f616e4dd/7b898fb2 }
---

# 文書の一覧は、フロントマターのキーを列にした表として出力する

## 決定

- `accordant list [bundle]` を追加する。文書を1行1件の表にする。変更ログ、リスク登録簿、課題ログのような一覧を、定例の資料に貼るためのもの
- 絞り込みは `--type`、`--state`、`--status` にする。どれも完全一致で、MCPの `list_documents` と同じにする
- `status: deprecated` の文書は、既定で除く。`--status` を指定したときは、その値の文書だけを示す
- 先頭の列は、文書（パスと表示名）に固定する
- 既定の列は `type`、`state`、`owner`、`due`、最終更新にする。`--columns` を指定せずに `--type` で絞り込んだときは、`type` の列を省く
- `--columns` で、フロントマターの任意のキーを列にする
  - `generated.by` のように `.` で区切ると、入れ子のキーを読む
  - `updated` は、フロントマターのキーではなく最終更新（ADR-010）を示す
  - リストの値は「, 」でつなぐ。ほかのオブジェクトはJSONで示す
- 並び順は、既定でパスの順にする。`--sort <列>` で、その列の値の順にする。数、日時、そのほかの文字列、空の値の順にまとめ、それぞれの中で比べる。日時は、UTCオフセット付きの日時と日付だけの値で、オフセットにかかわらず時刻で比べる。日付だけの値は、その日のUTCの0時とする。文字列は、ロケールによらずコードポイントの順に比べる
- 出力は `text`・`markdown`・`csv`・`json`。`csv` はRFC 4180に従い、先頭にBOMを付ける。表計算ソフトが数式として実行する値（`=`、`+`、`-`、`@` で始まる値）には、先頭に `'` を付ける。何も書き込まない
- 新しいキーは追加しない。MCPは変更しない

## 理由

- PMの登録簿は、項目が登録簿ごとに違う。リスクなら発生確率や影響度、変更ログなら受付日や要求者である。キーを列に選べるようにすれば、型ごとの決まりをコードに持たずに済む。型の一覧と `state` の値は未確定事項なので、型ごとの列を決めない方がよい
- `deprecated` の文書は、`impact`、`stale`、`progress` でも列挙しない。取り下げたリスクなどが定例の資料に混ざらないよう、既定でそろえた
- 登録簿は、表計算ソフトで扱うことが多い。`csv` をファイルに保存すれば、表計算ソフトで開ける。BOMのないUTF-8は、日本語版のExcelで文字化けするので、BOMを付ける
- MCPのエージェントは、`list_documents` と `read_document` で同じ情報を取得できる

## 検討した他の案

- 型ごとに既定の列を決める（Riskなら発生確率など）：便利だが、型とキーの決まりをコードに持つことになる。型の一覧が未確定なので見送った
- `deprecated` の文書を既定で含める：MCPの `list_documents` とそろうが、ほかのCLIのコマンドとそろわない
- MCPの `list_documents` に列の指定を追加する：エージェントは文書を直接読めるので、今は必要ない
