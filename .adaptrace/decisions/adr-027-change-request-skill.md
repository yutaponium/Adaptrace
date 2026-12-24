---
type: Decision
title: 変更要求の受付は、skillで文書を作り、影響範囲と重なりを示すまでを支援する
decision_state: accepted
created: { by: claude-code/opus-5.5, at: 2026-11-25T23:59:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/opus-5.5, at: 2026-11-25T23:59:00+09:00, migrated: true }
generated: { by: claude-code/opus-5.5, at: 2026-11-25T23:59:00+09:00, sha256: { frontmatter: "v1:633669e7ecb4dcdb232e1a63d2436c2c6db0e3c6832e81998158352c03acd5ce", body: "v1:4efd75de1fefc9a4bf09b442ef62c3cf6ca7586a2fa58225d6e0d7b195346645" } }
depends_on:
  - /decisions/adr-023-changes-key.md
  - /decisions/adr-024-conflicts-llm.md
  - /decisions/adr-025-meeting.md
  - /decisions/adr-026-adopt-skill.md
content_sha256: { frontmatter: "v2:e2221e987d7d299171c60e9d3dcb75e6244926cac57a7d939ecd70ce314c0e0f", body: "v2:4efd75de1fefc9a4bf09b442ef62c3cf6ca7586a2fa58225d6e0d7b195346645" }
dependency_versions:
  /decisions/adr-023-changes-key.md: { by: claude-code/opus-5.5, at: 2026-11-25T18:30:00+09:00, of: e2221e98/4efd75de }
  /decisions/adr-024-conflicts-llm.md: { by: claude-code/opus-5.5, at: 2026-11-25T20:30:00+09:00, of: e2221e98/4efd75de }
  /decisions/adr-025-meeting.md: { by: claude-code/opus-5.5, at: 2026-11-25T21:30:00+09:00, of: e2221e98/4efd75de }
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: e2221e98/4efd75de }
---

# 変更要求の受付は、skillで文書を作り、影響範囲と重なりを示すまでを支援する

## 決定

- メールやチャットで受けた依頼を変更要求として受け付ける作業を、skill `accordant-change-request` で支援する。ADR-026の使い分けに従い、CLIに新しい機能は追加しない
- 支援する範囲
  - 依頼を読み、変更要求の文書を作る。`changes`、`requested_by`、`received_at` を書く
  - `estimate` で影響範囲を示し、文書ごとの見直しの要否と工数の目安を示す
  - `conflicts` で重なる未決の変更要求を示し、組ごとに4つの判定（`conflict`、`duplicate`、`compatible`、`unclear`）を示す
  - 重なりがあれば、協議の会議を準備するかを尋ねる。準備する場合は、まず社内の会議として `meeting` を実行する
- 見直しの要否、工数の目安、組ごとの判定は、skillを実行するエージェント自身が、文書を読んで判断する。`--llm` は使わない
- 依頼者は、ステークホルダーの文書で特定する。なければ、文書を作ることを提案する。`side` と `role` は利用者に尋ねる
- 変更要求の文書は、受け付けた依頼の記録にする。影響の見積もりと判定は、社内の検討なので、文書に書かず、利用者への報告に書く
- 変更要求を承認、却下しない。`state` は受け付けの値にする
- 連絡先（メールアドレス、電話番号、署名）は、バンドルに書かない

## 理由

- 変更要求を受けたときに、起点の特定、依頼者の特定、影響範囲、重なりの確認を、毎回同じ手順でそろえられる。手順のもれが、後の協議や見直しのもれにつながる
- skillを実行するエージェントは、それ自体がLLMである。`--llm` に別のコマンドを用意しなくても、文書を読んで判断できる。判定の観点は、`conflicts --llm` の4つにそろえる
- `meeting` は、ステークホルダーの文書の `side` で、社内の会議と顧客との会議に呼ぶ人を分ける（ADR-025）。受付の時点で依頼者を文書にしておくと、協議の準備で「確認が必要」が減る
- 変更要求の文書は、顧客との会議で表示名を使うことがある。社内の検討を本文に書くと、共有したときに漏れるおそれがある
- 承認は、変更管理委員会などの人の判断である（設計原則6）

## 検討した他の案

- 会議の準備まで毎回行う：重なりがない場合や、協議が不要な場合にも手間がかかる
- 文書の作成と影響範囲だけにする：重なりの確認が、別の作業として忘れられやすい
- `--llm` のコマンドを使う：CLIと同じ判定になるが、コマンドの準備が要る。skillを実行するエージェントが判断できるので、不要とした
- 依頼者を名前だけで書く：`meeting` で社内か顧客かが分からず、「確認が必要」になる
