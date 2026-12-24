---
type: Decision
title: 版のない依存先も、効力、改定、行き先は比べる
decision_state: accepted
depends_on:
  - /decisions/adr-088-dependency-hash.md
  - /decisions/adr-103-first-version-as-recorded.md
  - /decisions/adr-134-document-lifecycle.md
  - /decisions/adr-140-v4-development.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-23T06:39:01Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-6, at: 2026-12-23T06:39:01Z, migrated: true }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-23T06:39:01Z }
content_sha256: { frontmatter: "v2:a0433f91c9ff016dfab8dc9aa76cbee62e75331cb726df7239804c7174381a49", body: "v2:b94de3c3060ba108931df92783e0a1e028677caa24e9edf4d04e97d511149e66" }
dependency_versions:
  /decisions/adr-088-dependency-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z, of: a0433f91/b94de3c3 }
  /decisions/adr-103-first-version-as-recorded.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T11:58:57Z, of: a0433f91/b94de3c3 }
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: a0433f91/b94de3c3 }
  /decisions/adr-140-v4-development.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:07Z, of: a0433f91/b94de3c3 }
---

# ADR-142: 版のない依存先も、効力、改定、行き先は比べる

## 状況

- ADR-088は、版のない依存先とは比べないと決めている。版がないとは、`content_sha256` がないか、使える記録がないことである。手で作り、まだ記録していない文書が当たる
- ADR-134は、見直しの対象を、依存先の見え方（版、効力、改定、行き先）の違いで決める。ADR-088の決まりをそのまま残すと、版のない依存先を中止しても、依存元が見直しの対象にならない。v3.3.0で起きた見落としと同じである
- 版がなくても、効力、改定、行き先は求められる

## 決定

- ADR-088の「版のない依存先とは比べない」を、版だけに限る。効力、改定、行き先は、版の有無に関わらず比べる（メンテナーの判断、2026-12-23）
- 版のない依存先の項目が `dependency_versions` になければ、有効で、改定がなく、行き先がその依存先自身である見え方を、前に見たものとみなす。その見え方のときは、項目を書かない
- 項目がないまま依存先に版ができたら、依存元を見直しの対象にする。版のある依存先に項目がないときの、今の決まりと同じである。`stamp` が最初の版を依存元の項目に補う決まり（ADR-103）は変えない。補った依存元は対象にならない
- 記録（`generated`、`timestamp`、`verified`）のない依存元は、今と同じく比べない
- モデル（`tests/model/`）に、版のない文書を加えて検査する

## 理由

- 記録のない依存先があるだけで見直しの対象にすると、手で文書を加えるたびに依存元が並ぶ。何も起きていない間は示さず、中止、改定、置き換えが起きたときだけ示せば、見落としも余分な表示も出ない
- 決まりの変更なので、実装より先にモデルで検査した。操作の無作為な並び36,000通りで、見落としと、何も起きていないのに示す場合は、どちらもなかった

## 採らなかった案

- 版のない依存先を、これまでどおり比べない：中止を見落とす
- 版のない依存先を、常に見直しの対象にする：依存元を見直しても項目に版を書けず、対象から外れない
- 版の代わりに、gitの日時か本文のハッシュを使う：記録をgitに頼らない方針（ADR-029）と、意味の変更だけを伝える決まり（ADR-088）に反する

## 影響

- 判定は、v4.0の共通の関数（`specs/003-lifecycle-core/`）に実装する。照会のコマンドが新しい判定を使うのは、`format: 3` に移行する機能からである。それまで、`stale` などの動作は変わらない
