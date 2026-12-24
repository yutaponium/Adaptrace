---
type: Decision
title: skillの計算のうち、resource_sha256の記録とBacklog.mdのステータスの対応をCLIに移す
decision_state: accepted
depends_on:
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-085-git-first-migration.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-15T19:28:56Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-15T19:33:11Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-15T19:33:11Z }
content_sha256: { frontmatter: "v2:0f672dffb07eb3591692982828083b327212fafa5759300b1da651f0bd53eb98", body: "v2:c5fa4b3d8f402cdc3f587010af3df7ce158f93dd5fc69f6f97d36c08ef2e63f6" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 0f672dff/c5fa4b3d }
  /decisions/adr-085-git-first-migration.md: { by: claude-code/claude-opus-5-5, at: 2026-12-09T06:32:18Z, of: 0f672dff/c5fa4b3d }
---

# ADR-122: skillの計算のうち、resource_sha256の記録とBacklog.mdのステータスの対応をCLIに移す

## 状況

- skill `adaptrace-adopt` は、代わりの文書を `new` で作った後に `stale --format json` を実行し、表示された64桁の値を `resource_sha256` に手で書いていた。既存の文書には `review --files` があるが、新しい文書の作成には同じ方法がなかった
- skill `adaptrace-sync` は、`backlog/config.yml` の `statuses` を読み、`In Progress` を `in_progress` にする変換を自分で行っていた。対応しない `state` があると、文書を読んで `backlog` のキーがあるかを確認していた
- skill `adaptrace-adopt` は、元のファイルについて、gitの履歴から `new` の `--at` を求めている。これは `git log` の結果を渡すだけで、計算はしていない
- どれも、ADR-026でCLIに作る範囲かどうかを判断する対象である（リリース後の課題4）

## 決定

- `new` に `--files` を加える。`resource` と `sources` が指すローカルのファイルについて、今のSHA-256を、`resource_sha256` と `sources[].sha256` に書く。値は `review --files` と同じである。ローカルのファイルを指していなければ `no-local-file`、読めなければ `unreadable-file` で断る。`review --files` と同じである
- `sync --format json` の計画の最上位に `statuses` を加える。Backlog.mdのステータスと、それに対応する `state` の一覧である。`unmapped-state` の項目に `linked` を加える。タスクに `backlog` のキーがあるか（Backlog.mdにすでにあるか）を示す
- `info` の `features` に `new-files` と `sync-statuses` を加える
- `--at` をgitの履歴から求める処理は、CLIに移さない。CLIがgitの履歴を読むのは初回の移行だけにする方針（ADR-029、ADR-085）と合わないためである。skillが `git log` の結果を渡す形のままにする
- MCPのツールは変えない。`sync_plan` は同じJSONを返すので、`statuses` と `linked` も返す
- 対象と、`--at` を移さないことは、メンテナーの判断である

## 理由

- 新しい文書の作成で、`stale` の値を写す手順が要らなくなる。CRLFの扱いなど、値が `sha256sum` と違う理由をskillに書かなくてよい
- ステータスの変換の規則をskillに書かなくてよい。規則を変えても、skillとCLIがずれない

## 影響

- skillの、`resource_sha256` を手で書く手順と、`config.yml` を読んで変換する手順は、別のPRで、この機能を使う形に置き換える
