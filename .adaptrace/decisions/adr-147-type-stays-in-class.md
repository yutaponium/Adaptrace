---
type: Decision
title: finalizeが必要な型とそれ以外の型の間では、setで型を変えられない
state: accepted
depends_on:
  - /decisions/adr-134-document-lifecycle.md
  - /decisions/adr-135-amends-and-record-types.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:56:56Z }
modified: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:56:58Z }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:56:57Z }
content_sha256: { frontmatter: "v1:9b821acc301133072baeeb3e7387d79f85729d310c4bdb2fd2048e7c38269f35", body: "v1:70d0e0464ca82ccc9a86001afaea07e01fa1ff8b6839c8ff1767648907f127bd" }
dependency_versions:
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: 9b821acc/70d0e046 }
  /decisions/adr-135-amends-and-record-types.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:04Z, of: 9b821acc/70d0e046 }
verified: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:56:58Z }
---

# ADR-147: finalizeが必要な型とそれ以外の型の間では、setで型を変えられない

## 状況

- 文書のクラスは、型と `record_types` で決まる（ADR-134、ADR-135）。クラスをまたいで型を変えると、段階も変わることがある
- ADR-134は、更新中の文書を、書き換えない型に変えることを断る。更新を続けていた文書が、下書きに変わるためである。逆向きの変更は決めていない
- `status` のない下書きの決定を、タスクなどの型に変えると、承認なしで更新中になる。更新中の要件は、合意する版に入れられる。`docs/spec/lifecycle.md` の「表にない状態の変化は断る」とも合わない
- `supersedes` と `amends` は、書き換えない型だけで使う。クラスをまたぐ変更を認めると、これらが残る場合の条件も必要になる。操作の判定に条件を加えたところ、レビューのたびに別の漏れが見つかった

## 決定

メンテナーの判断（2026-12-23）。

- `finalize` が必要な型（`record_types` の型）と、それ以外の型の間では、`set` で型を変えられない。どの段階でも断る
- 断るときは、その型の新しい文書を作り、元の文書が不要なら中止するよう案内する
- 同じクラスの中での変更（`Decision` から `Approval`、`Requirement` から `Task` など）は、これまでどおり認める。固定した文書と、`finalized` のある文書の型は変えられない（ADR-134）
- ADR-134の表で、下書きの `set` を「可」としている点を、クラスをまたぐ型の変更についてだけ改める

## 理由

- `set` は、フロントマターを変えるだけのコマンドである。段階を変える役割を持たせない（ADR-138）
- 型の変更で段階が変わらなければ、`supersedes` と `amends` が残る場合や、`status` の有無による条件が要らない
- 決定とタスクのように、クラスの違う型では、本文に書く内容も違う。新しい文書にするほうが、元の記録も残る

## 採らなかった案

- 変更を認め、下書きのまま保つように `status: draft` も書く：`supersedes` と `amends` が残る場合の条件が要る。指定していないキーも変わる
- `supersedes` と `amends` があるときだけ断る：承認なしで更新中になる問題が残る

## 影響

- 下書きの型を間違えたときは、新しい文書を作り直す
- 手で型を書き換えたときは、`validate` が、残っている `supersedes` と `amends` の誤りを示す（ADR-134）。承認なしで更新中になることは、`validate` では分からない
- `adaptrace.yml` の `record_types` を変えたときの扱いは、ADR-135のとおりで、変えない
- モデル（`tests/model/`）は型の変更を扱わないので、変えない
