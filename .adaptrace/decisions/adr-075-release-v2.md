---
type: Decision
title: v1.1.0の次のリリースをv2.0.0にし、gitの検査はv3.0.0で削除する。npmには公開しない
decision_state: accepted
depends_on:
  - /decisions/adr-056-meeting-path.md
  - /decisions/adr-064-content-hash.md
  - /decisions/adr-070-content-hash-split.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-07T15:14:39Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-07T15:14:39Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-07T15:14:39Z, sha256: { frontmatter: "v1:0911b257dde85766e65a7a22a0d173173664f4d918353bfd4ddb93cbd6047a8a", body: "v1:a3b7dfa303643f8e7d5231942fc123c901d9778cb3ab05413430e82997b56506" } }
verified:
  - { by: claude-code/claude-opus-5-5, at: 2026-12-07T15:14:40Z, sha256: { frontmatter: "v1:dcf1f8f62e02fb89d8926dbfd095cb07b16c0b4a93b8eb622a50b3b7eb5cb766", body: "v1:a3b7dfa303643f8e7d5231942fc123c901d9778cb3ab05413430e82997b56506" } }
  - { by: claude-code/claude-opus-5-5, at: 2026-12-07T15:14:41Z, sha256: { frontmatter: "v1:90a79a7ae8a033c80dc75e26749b5a44ce1b9529d8d8f57dec88041f5513ea6d", body: "v1:a3b7dfa303643f8e7d5231942fc123c901d9778cb3ab05413430e82997b56506" } }
content_sha256: { frontmatter: "v2:a8145e8ff344eebc2cb6679efc0b0166eb39216b441223fc020ff3e7708b0743", body: "v2:a3b7dfa303643f8e7d5231942fc123c901d9778cb3ab05413430e82997b56506" }
dependency_versions:
  /decisions/adr-056-meeting-path.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T03:37:50+09:00, of: a8145e8f/a3b7dfa3 }
  /decisions/adr-064-content-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: a8145e8f/a3b7dfa3 }
  /decisions/adr-070-content-hash-split.md: { by: claude-code/claude-opus-5-5, at: 2026-12-03T23:40:00+09:00, of: a8145e8f/a3b7dfa3 }
---

# v1.1.0の次のリリースをv2.0.0にし、gitの検査はv3.0.0で削除する。npmには公開しない

## 背景

v1.1.0の後に、互換性のない変更が1つ入った。`meeting --write` に `--date` と `--name` を必須にした変更である（ADR-056）。ADR-056は、リリースの版をメンテナーが決めるとしていた。

ADR-064とADR-070は、内容のハッシュのない文書の更新漏れをgitで調べる検査と、付け替えの推測を、「次のメジャーバージョン」で削除すると決めていた。次のリリースをメジャーバージョンにすると、ハッシュを書いた版と、gitの検査を削除する版が同じになる。

npmへの公開の有無とパッケージ名は、`docs/STATUS.md` の未確定事項だった。

## 決定

- v1.1.0の次のリリースは、v2.0.0とする。Semantic Versioningに従い、互換性のない変更があるのでメジャーバージョンを上げる
- gitの検査と付け替えの推測は、v2.0.0では削除しない。ADR-064とADR-070の「次のメジャーバージョン」は、v3.0.0と読み替える
- npmには公開しない。インストールは、これまでどおりGitHubのリポジトリから行う

## 理由

- v1.2.0にすると、Semantic Versioningに反する。互換の動作を `meeting --write` に戻す作業が要る
- v2.0.0でgitの検査を削除すると、移行の期間がほとんどなくなる。`stamp --backfill` を実行していない利用者は、更新漏れが検出されなくなる
- npmへの公開は、パッケージ名の確保と公開の運用が要る。今の利用者は、GitHubからのインストールで足りている

## 検討した他の案

- v2.0.0で、gitの検査も削除する：移行の期間がなくなる
- v1.2.0にして、`meeting --write` に互換の動作を戻す：作業が増え、ADR-056の目的と食い違う

## 影響

- `package.json` と `.claude-plugin/plugin.json` の `version`、`.claude-plugin/marketplace.json` の `ref` を、v2.0.0にそろえる（ADR-037）
- `CHANGELOG.md` の2.0.0の節で、互換性のない変更と移行の手順を先頭に書く。gitの検査をv3.0.0で削除することを、Deprecatedに書く
- `docs/STATUS.md` の未確定事項から、npmへの公開を削除する
