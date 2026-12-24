---
type: Decision
title: "`adaptrace.yml` があるディレクトリを、バンドルのルートとする"
decision_state: accepted
depends_on:
  - /decisions/adr-008-okf-alignment.md
  - /decisions/adr-082-entry-check.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-09T00:02:13Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-09T00:02:13Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-09T00:02:13Z, sha256: { frontmatter: "v1:2efa4d6b7417553fb632fe13ee1b8992d886107e7781ec23bcd5a338077a759a", body: "v1:228847e3d2243a839a167d1891bacb321a450c4afc1b280d2f76e5d14eab4d53" } }
verified: { by: claude-code/claude-opus-5-5, at: 2026-12-09T00:17:40Z, sha256: { frontmatter: "v1:74e32c9ba9cabc8895d746f7ff0ba962d0ec1b397c2b03bf0cc8d78ad7eb9e9c", body: "v1:228847e3d2243a839a167d1891bacb321a450c4afc1b280d2f76e5d14eab4d53" } }
content_sha256: { frontmatter: "v2:358f52b7c862aef7d8c9b5bac538441570dea8f95707f6e73d032897e26a54af", body: "v2:228847e3d2243a839a167d1891bacb321a450c4afc1b280d2f76e5d14eab4d53" }
dependency_versions:
  /decisions/adr-008-okf-alignment.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: 358f52b7/228847e3 }
  /decisions/adr-082-entry-check.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T17:58:45Z, of: 358f52b7/228847e3 }
---

# `adaptrace.yml` があるディレクトリを、バンドルのルートとする

## 背景

`adaptrace migrate` は、指定したディレクトリに `adaptrace.yml` を作る。バンドルの中のディレクトリや、バンドルを含むプロジェクトのルートを誤って指定すると、誤った場所に `adaptrace.yml` を作り、ハッシュも誤ったパスで計算する。そのため、入れ子を検出して断る必要がある。

OKF 0.2には、バンドルのルートに必ず置くファイルがない。`index.md` も `log.md` も任意であり、`log.md` はどの階層にも置ける。そのため、検出は推測になっていた。`log.md` や `type` を書いた文書を印に加えると、プロジェクトの `log.md` や、Hugoのサイトの `_index.md` を誤ってバンドルとみなした。印から外すと、検出できない場合が増えた。PRのレビューで、9回目から20回目まで、この判定の修正を繰り返した。

## 決定

- `adaptrace.yml` があるディレクトリを、Adaptraceのバンドルのルートとする。gitの `.git`、Node.jsの `package.json` と同じ扱いである
- バンドルのルートの印は、次の2つだけにする
  - `adaptrace.yml`：Adaptraceの印
  - `okf_version` を書いた `index.md`：OKFでルートにしか書けないので、確定的な印として使う。v2.x以前の `init` で作ったバンドルを検出できる
- `log.md` と、`type` を書いた文書は、印として使わない
- `adaptrace init` は、`adaptrace.yml` を作る（ADR-082の実装で対応済み）
- `adaptrace migrate` は、指定したディレクトリをルートとして扱う。上か下の階層に印があるときだけ断る
- どちらの印もない古いバンドルの、中のディレクトリを指定した場合は検出しない。仕様に既知の制限として書く。`migrate` を1回実行すれば `adaptrace.yml` ができ、以後は検出できる

メンテナーの判断：推奨案のとおり進める（2026-12-09）。

## 検討した案

- 推測で検出を続ける：誤って断る場合と、見逃す場合の、どちらかが必ず残る。レビューでも収束しなかった
- 入れ子の検出をやめる：誤って指定すると、`adaptrace.yml` が誤った場所にでき、ハッシュも誤る。確定的な印での検出は安く、残す価値がある
- ルートの印をOKFの文書（`index.md` のフロントマター）に書く：OKFでは `okf_version` のほかのキーを書けない（設計原則2）

## 結果

- 入れ子の判定が、推測ではなく確定的になる
- `adaptrace.yml` はMarkdownではないので、OKFの文書にはならない。OKFのツールからは見えず、OKFとは衝突しない（設計原則1、2）
- 印のない古いバンドルの中のディレクトリは、最初の `migrate` だけ検出できない
- 将来、ほかのコマンドも上の階層へ `adaptrace.yml` を探して、バンドルを見つけられるようになる。これは新しい機能なので、別に決める
