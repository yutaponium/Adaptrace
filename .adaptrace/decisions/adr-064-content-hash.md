---
type: Decision
title: 内容のハッシュを記録し、更新漏れの検出をgitに頼らないようにする
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, sha256: { frontmatter: "v1:8f601895dd65c362fd8b584c48ce0dfbaa6c11631fb8042c70b80e962d68d02b", body: "v1:cec64f01dd9dd05879a19ff2e91254b85b8b9406b605fa7a5c4c0702a5a92100" } }
depends_on:
  - /decisions/adr-020-verified-review.md
  - /decisions/adr-022-resource-freshness.md
  - /decisions/adr-029-no-git-dates.md
  - /decisions/adr-063-semantics.md
content_sha256: { frontmatter: "v2:57aec3dda05a8e04c82e18aa7746b06db1cb3e76dcecc3b965d7b1b0d18ed4da", body: "v2:cec64f01dd9dd05879a19ff2e91254b85b8b9406b605fa7a5c4c0702a5a92100" }
dependency_versions:
  /decisions/adr-020-verified-review.md: { by: claude-code/opus-5.5, at: 2026-11-25T20:00:00+09:00, of: 57aec3dd/cec64f01 }
  /decisions/adr-022-resource-freshness.md: { by: claude-code/opus-5.5, at: 2026-11-25T22:00:00+09:00, of: 57aec3dd/cec64f01 }
  /decisions/adr-029-no-git-dates.md: { by: claude-code/opus-5.5, at: 2026-11-26T01:02:35+09:00, of: 57aec3dd/cec64f01 }
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: 57aec3dd/cec64f01 }
---

# 内容のハッシュを記録し、更新漏れの検出をgitに頼らないようにする

## 背景

`validate` の `stale-generated` は、内容を変えたのに `generated` も `verified` も変えていない文書を、gitの履歴から見つける（ADR-029）。この方式には次の制約がある。

- gitのリポジトリの外では調べない
- 浅いclone（`--depth 1`）では調べず、`stale-generated-skipped` を出す。CIに `fetch-depth: 0` が必要
- さかのぼるのは最大50件のコミット
- 名前の変更を追う処理と、gitのフィルター（`ident` など）への対応が要る。文書ごとにgitのプロセスを起動するので遅い

記録した時点の内容のハッシュを残せば、今の内容と比べるだけで更新漏れが分かる。

## 決定

### 記録の形

- `generated` と、`verified` の各項目に、`sha256` を加える。値は、記録した時点の内容のハッシュである
- 値の先頭に、正規化の方式の名前を付ける（例：`sha256: v1:3a7f...`）。16進数は小文字で64桁
- OKF 0.2は、独自のキーの追加を認めている（§4.1）。`sources` の各項目の `sha256`（ADR-022）と同じ扱いである

```yaml
generated: { by: human:alice, at: 2026-12-01T10:00:00+09:00, sha256: "v1:3a7f..." }
verified:
  - { by: claude-code/claude-opus-5-5, at: 2026-12-03T09:00:00+09:00, sha256: "v1:9c1e..." }
```

### ハッシュの対象と正規化

- 対象は、ADR-063で決めた「内容」と同じにする。本文、`title`、依存関係のキー、`sources` である。`state` などだけの変更では、ハッシュは変わらない
- 正規化の手順は、`docs/spec/schema.md` に方式ごとに定める。手順を変えるときは新しい方式（`v2`）を加え、既存の記録は記録した方式で検査する。そのため、手順を変えても既存の記録は無効にならない
- `v1` の手順で決めることは、次のとおり。詳細は仕様に書く
  - フロントマターは、YAMLの書き方（引用符、フロー形式とブロック形式、キーの順序）に左右されないよう、解析した値を使う
  - 依存関係のキーの1つの値とリスト（`depends_on: /a.md` と `depends_on: [/a.md]`）を、同じに扱うか
  - 本文の改行はLFにそろえる。末尾の空行の扱い
- ハッシュは変更の検出のためのもので、改ざんの防止にはならない。仕様にそう書く

### 検査

- 最新の記録を使う。最新の記録とは、`generated` と `verified` の項目のうち、`at` が最も新しいものである
- 最新の記録に `sha256` があり、今の内容のハッシュと違えば、`stale-generated` を出す。案内の文言は今と同じ
- 最新の記録に `sha256` がなければ、これまでのgitの検査を使う
- フロントマターの検査を加える
  - `sha256` の形（方式の名前と64桁の16進数）。知らない方式も警告する
  - ハッシュを計算できない文書（フロントマターが解析できないなど）
  - `--strict` では、`sha256` のない最新の記録を示す。移行の期間は、終了コードを変えない

### 記録を更新するコマンド

- 人が本文を手で直したときのために、記録を更新するCLIのコマンドを加える。名前は実装のときに決める
  - 既定では `generated` を、`--verified` では `verified` を書く。日時は今、`by` は `--by` で指定する
  - `sha256` も書く。ADR-063の `modified` も進める
  - `validate` のエラーがある文書には書き込まない（`new` や `supersede` と同じ）
- 移行のため、`sha256` のない最新の記録に、今の内容のハッシュを書く機能も用意する。gitの検査で `stale-generated` が出ている文書には書かない。書くと、更新漏れを見逃すため
- `generated` や `verified` を書くほかの機能（`new`、`extract`、`supersede`、`sync`、`meeting`、`migrate-dates`、MCPの `propose_document`・`propose_update`、`assess` の更新案）も、`sha256` を書く

### gitの検査の削除

- ハッシュを加える版（1.xのマイナーバージョン）では、`sha256` のない記録にgitの検査を続ける。`CHANGELOG.md` で削除の予定を知らせる
- gitの検査と `stale-generated-skipped` は、次のメジャーバージョンで削除する。ハッシュのない文書の更新漏れを検出しなくなるので、互換性を失う変更に当たるため。削除した後は、`sha256` のない文書を「調べていない」と示す

## 理由

- gitのリポジトリの外、浅いclone、長い履歴でも、同じ入力から同じ結果になる。CIの `fetch-depth: 0` も不要になる
- 履歴をさかのぼる処理が要らなくなり、実装と仕様が小さくなる。gitのプロセスを起動しないので速い
- コミットしていない変更も、今と同じく検出できる
- `verified` にも記録するのは、言い回しの修正を `verified` で記録する今の規則（ADR-020、ADR-029）を保つためである

## 検討した他の案

- gitの検査を残し続ける：互換性の問題は起きないが、簡素化の効果が小さい
- 次のマイナーバージョンでgitの検査を削除する：互換性を失う変更をマイナーバージョンで出すことになる
- 正規化の方式の名前を付けない：手順を変えると、すべての文書の記録が無効になる
- フロントマターの行をそのままハッシュにする：書き方を整えただけで更新漏れと判定される。対象のキーだけを取り出すこともできない

## 残る課題

- 人が手で本文を直したときは、コマンドを実行する必要がある。今は `generated.at` を手で書き換えれば済む
- 2つのブランチで同じ文書を変えると、記録の行で衝突しやすくなる。ただし、今も `at` で衝突する
- `assess` は、依存元を最後に書いたときの依存先の本文を、gitから読み続ける。前の版の本文は、ハッシュからは復元できないため。gitがなくても、`assess` 以外の機能は動く
- `migrate-dates` は、1回だけ使う移行用として、gitを使い続ける
