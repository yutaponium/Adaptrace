---
type: Decision
title: setでは文書の型を変えられない
decision_state: accepted
depends_on:
  - /decisions/adr-134-document-lifecycle.md
  - /decisions/adr-135-amends-and-record-types.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:59:42Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:59:43Z, migrated: true }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:59:43Z }
content_sha256: { frontmatter: "v2:16fb55a0cc699906d87a159af01aa8ec02fbdf44f022ffc970fdd17dc824d37d", body: "v2:162159d5731a642b4d74992ed589d56be0cc3c9bd5f73c62581ca56de3e2153c" }
dependency_versions:
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: 16fb55a0/162159d5 }
  /decisions/adr-135-amends-and-record-types.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:04Z, of: 16fb55a0/162159d5 }
verified: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:59:44Z }
---

# ADR-147: setでは文書の型を変えられない

## 状況

- 文書のクラスは、型と `record_types` で決まる（ADR-134、ADR-135）。型を変えると、段階も変わることがある
- ADR-134は、更新中の文書を、書き換えない型に変えることを断る。更新を続けていた文書が、下書きに変わるためである。逆向きの変更は決めていない
- `status` のない下書きの決定を、タスクなどの型に変えると、承認なしで更新中になる。更新中の要件は、合意する版に入れられる。`docs/spec/lifecycle.md` の「表にない状態の変化は断る」とも合わない
- 型ごとに使うキーも違う。`supersedes`、`decision_state`、`work_events` などが、変えた後の型に合わないまま残る（ADR-134、ADR-136）
- 操作の判定に、型の変更の条件を加えたところ、レビューのたびに別の漏れが見つかった

## 決定

メンテナーの判断（2026-12-23）。

- 文書の型は、作成するときに決める。`set` では変えられない。どの型でも、どの段階でも断る
- 断るときは、その型の新しい文書を作り、元の文書が不要なら中止するよう案内する
- ADR-134の表で、下書きと更新中の `set` を「可」としている点を、`type` についてだけ改める
- 今の `set` コマンドは、`format: 3` に切り替える機能で変える。互換性のない変更として、`CHANGELOG.md` と `docs/spec/schema.md` に書く

## 理由

- 決まりが1つで済む。型の組み合わせ、`record_types` の設定、残ったキーによる条件が要らない
- `set` は、フロントマターを変えるだけのコマンドである。段階を変える役割を持たせない（ADR-138）
- 型が違えば、本文に書く内容も違う。新しい文書にするほうが、元の記録も残る
- このリポジトリの履歴に、文書の型を変えた例は見つからなかった。skillとガイドにも、`set` で型を変える手順はない

## 採らなかった案

- `finalize` が必要な型とそれ以外の型の間だけを断る：設定によって可否が変わる。同じクラスの中でも、型に合わないキーが残る
- 変更を認め、下書きのまま保つように `status: draft` も書く：残ったキーの条件が要る。指定していないキーも変わる

## 影響

- 型を間違えて作った文書は、新しい文書に作り直す。`type` の書き間違いは、手で修正する。型は内容のハッシュに含まれないので、手で修正しても、未記録の変更にはならない
- 同じ理由で、手で型を変えて、承認なしで更新中になったことは、`validate` では分からない。残っている `supersedes` と `amends` の誤りは、`validate` が示す（ADR-134）
- `adaptrace.yml` の `record_types` を変えたときの扱いは、ADR-135のとおりで、変えない
- モデル（`tests/model/`）は型の変更を扱わないので、変えない
