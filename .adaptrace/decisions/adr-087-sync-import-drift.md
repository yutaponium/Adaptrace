---
type: Decision
title: 記録のない変更があるタスクには、内容を変える取り込みをしない
decision_state: accepted
depends_on:
  - /decisions/adr-086-content-baseline.md
  - /decisions/adr-011-backlog-sync.md
  - /decisions/adr-082-entry-check.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-10T02:14:57Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-10T02:14:57Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-10T02:14:57Z }
content_sha256: { frontmatter: "v2:5c4253bf17c9054901e8475c871a0c36281bd85820344ab10ca3cb77bba0ef55", body: "v2:da33150cc46cb66f85364fc41359737c7a56596dcb06fe404a488f167b90c2ce" }
dependency_versions:
  /decisions/adr-011-backlog-sync.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: 5c4253bf/da33150c }
  /decisions/adr-082-entry-check.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T17:58:45Z, of: 5c4253bf/da33150c }
  /decisions/adr-086-content-baseline.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T00:10:02Z, of: 5c4253bf/da33150c }
---

# 記録のない変更があるタスクには、内容を変える取り込みをしない

## 背景

- `sync` の取り込みは、Backlog.mdの内容をAdaptraceのタスクに書き、`content_sha256` を書いた後の内容のハッシュにする（ADR-086）
- タスクに記録のない変更があると、その変更も `content_sha256` に入る。記録のないまま「Adaptraceが書いた内容」になり、`stale-generated` で検出できなくなる
- 取り込みが上書きするのは、`title`、`depends_on` のうちBacklog.mdのタスクを指す項目、本文だけである。`derived_from`、`satisfies`、`sources` などの手の変更は残り、記録済みになる
- ADR-086は、この扱いを別に決めるとした。`--resolve backlog` で、Adaptraceの側の手の変更を上書きする使い方があるためである

## 決定

- 記録のない変更があるタスク（`content_sha256` と今の内容が違うタスク）には、内容を変える取り込みをしない。`--resolve backlog` と `--resolve <タスク>=backlog` を付けても同じである
- そのタスクだけを同期から外し、理由と対処を `errors` に示す。ほかのタスクは同期する。規則に合わないタスクの扱いと同じである（ADR-082）
- 対処は、手の変更を元に戻すか、`stamp` や `review` で記録してから、もう一度 `sync` を実行することである
- 次の取り込みは行う
  - 内容を変えない取り込み（`state`、タグ、`backlog.fields` だけ）。`content_sha256` は変えない。`set` で `state` を変えるのと同じである
  - 取り込んだ後の内容が `content_sha256` と同じになる取り込み。記録のない変更が残らないためである
- 書き出しと対応づけの記録（`modified` と `backlog.sync`）は、今までどおり書く。内容を変えないためである

## 理由

- ADR-086の「記録のない変更がある文書には、記録するコマンドだけが書ける」に、例外を作らない。`set` と同じ規則になる
- 判定は既存の `hashDrift` を使い、新しい判定を作らない
- `--resolve backlog` で上書きされる変更だけかどうかは、`content_sha256` からは分からない。フロントマターのハッシュは、`title` と `sources` などをまとめて1つにしているためである

## 検討した他の案

- 記録のない変更が本文だけなら取り込む：本文はBacklog.mdの本文で置き換わるので、手の変更は残らない。しかし、例外が1つ増える。`title` だけの手の変更も上書きで消えるのに断ることになり、規則が分かりにくい
- 取り込むが、`content_sha256` を更新しない：`content_sha256` が「Adaptraceが最後に書いた内容」でなくなり、ADR-086の前提が崩れる

## 結果

- `--resolve backlog` で手の変更を捨てたいときは、先に手の変更を元に戻すか、記録してから実行する。手順が1つ増える
- skill `adaptrace-sync` は、`errors` の `not imported` を扱いを決める問題として示す
- v3.0.0（未リリース）に入れる
