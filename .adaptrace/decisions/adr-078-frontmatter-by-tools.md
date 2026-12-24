---
type: Decision
title: 人が手で変更するのは本文だけにし、フロントマターはCLI、MCPのツール、skillで変更する
decision_state: accepted
depends_on:
  - /decisions/adr-077-review-command.md
  - /decisions/adr-063-semantics.md
  - /decisions/adr-072-link-and-settle.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-07T18:41:55Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-07T18:41:55Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-07T18:41:55Z, sha256: { frontmatter: "v1:a87664886173e8149071e87e1fa98ac21225208e182c3fba8fc7e84c6bae7284", body: "v1:1de0cc68115e084d8d7861de6a5b10547b64dc92c3c3be642c715c1ebf0e254e" } }
content_sha256: { frontmatter: "v2:a045b67fcb77b8f8e894303da49714e6c2c0f40e6d83120d9d9264506f879f61", body: "v2:1de0cc68115e084d8d7861de6a5b10547b64dc92c3c3be642c715c1ebf0e254e" }
dependency_versions:
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: a045b67f/1de0cc68 }
  /decisions/adr-072-link-and-settle.md: { by: claude-code/claude-opus-5-5, at: 2026-12-04T03:19:37Z, of: a045b67f/1de0cc68 }
  /decisions/adr-077-review-command.md: { by: claude-code/claude-opus-5-5, at: 2026-12-07T17:44:14Z, of: a045b67f/1de0cc68 }
---

# 人が手で変更するのは本文だけにし、フロントマターはCLI、MCPのツール、skillで変更する

## 背景

ADR-077の実装（PR #71）で、`review` が手の修正をどう扱うかを検討した。手の修正とは、Adaptraceのコマンドを使わずに、文書のファイルを直接書き換えた変更である。

手の修正は、ファイルを見ても、意味が変わったのか言い回しだけなのかが分からない。フロントマターの変更は特に判断が難しい。`title`、依存関係のキー、`sources` は内容の一部で、変更は意味の変更に当たる。依存関係を手で変えると、見直しの依頼も書かれない（ADR-072）。

メンテナーから、次の考え方が示された。

> 人の修正は内容のみを受け付けるのが妥当。フロントマターはCLIやツール、skillを使うのを想定している。

今のフロントマターを変える手段は、次のとおりである。

| キー | CLI | MCP | skill |
| --- | --- | --- | --- |
| 依存関係 | `link` | `propose_link` | `link` を使う |
| `title`、`sources` | なし（`new` で作るときだけ） | `propose_update` | ファイルを直接書き、すぐに `stamp` で記録する |
| `state`、`owner`、`due` など | なし（`new` で作るときだけ） | `propose_update` | ファイルを直接書く |
| `generated`、`verified`、`modified` | `stamp`、`settle`、`review` など | 提案のツール | `stamp` などを使う |

CLIだけの利用者は、`title`、`sources`、`state` などを変えるには、ファイルを直接書くしかない。

## 決定

- 人が手で変更するのは、文書の本文だけとする
- フロントマターは、すべてのキーを、CLI、MCPのツール、skillで変更する。これらは変更を記録する
- 記録のない変更が見つかったときの回復の手段として、`stamp` は今までどおり記録する
- CLIに、フロントマターを変える `adaptrace set <文書>` を追加する。MCPの `propose_update` に当たる
  - `--set key=value` と `--unset key` で変える。`--by` は必須とする
  - 依存関係のキーは受け付けず、`link` を案内する
  - 記録のキー（`generated`、`verified`、`modified`、`created`、`timestamp`、`review_requested`）は受け付けない
  - 内容のキー（`title`、`sources`）が変わったら、`generated` を書く。ほかのキーだけなら、`modified` だけを書く（ADR-063）
  - 既定では差分を示すだけで、`--write` で書き込む
- `review` は、記録なしに `title`、依存関係のキー、`sources` が変わった文書を、`--meaning-changed` があっても断る（PR #71）
- `validate` の `stale-generated` の案内を、変わった部分で分ける。フロントマターなら `set` と `link` を、本文なら `stamp` と `review` を案内する
- skillの手順で、フロントマターをファイルに直接書いているところを、`set` に置き換える。ADR-077のskillの変更と同じPRで行う

## 理由

- 手の修正を本文に限ると、意味が変わったかの判断は、本文についてだけ見直した人に尋ねればよい。`review` の規則が単純になる
- フロントマターの変更をコマンドで行えば、内容のキーの変更は `generated`、依存関係の変更は見直しの依頼として、正しく記録される
- `state` や `owner` も対象にすると、「フロントマターは手で変えない」と一言で説明できる。キーごとに例外を覚える必要がない
- CLIだけの利用者にも、フロントマターを変える手段が要る。`propose_update` と同じ処理を使えば、規則が2か所に分かれない
- skillの変更は、ADR-077の変更と同じ箇所（共通の書き方）に当たる。1つのPRにまとめると、skillの試験も1回で済む

## 検討した他の案

- 原則の対象を内容のキー（`title`、依存関係のキー、`sources`）だけにする：`state` や `owner` は手で変えてよいことになる。説明に例外が増える。`state` は内容のハッシュに入らないので、記録の誤りにはならない
- `set` を追加しない：CLIだけの利用者は、ファイルを直接書くしかなく、原則を守れない
- 手で変えたフロントマターを `validate` のエラーにする：`stamp` で記録した変更と、手の修正を区別できない。過去に手で書いた文書がすべてエラーになる

## 残る課題

- `adaptrace set` の実装、仕様（`docs/spec/schema.md`）への反映、CHANGELOGへの記載
- `validate` の `stale-generated` の案内の変更
- skillの手順の変更。skillの試験は、変更の内容から必要度を判断する（ADR-042）
- 利用者向けのガイド（`docs/guide/`）とREADMEの手順の見直し
