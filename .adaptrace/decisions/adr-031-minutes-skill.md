---
type: Decision
title: 議事録の取り込みは、skillが議事録をMeetingの文書にしてから、文書を作り、既存の文書も差分で更新する
state: accepted
created: { by: claude-code/opus-5.5, at: 2026-11-26T02:12:39+09:00 }
modified: { by: adaptrace/2.0.0, at: 2026-12-09T17:29:24Z }
generated: { by: claude-code/opus-5.5, at: 2026-11-26T02:12:39+09:00, sha256: { frontmatter: "v1:55703b1193647859bc18d90c0aba1c99e6602d187a999d840722215af9386663", body: "v1:cbc20b4fe6c34252e2337faee45878edc394fa19ee7919209f16bf21ef4d1757" } }
depends_on:
  - /decisions/adr-015-extract.md
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-027-change-request-skill.md
  - /decisions/adr-029-no-git-dates.md
  - /decisions/adr-030-weekly-skill.md
content_sha256: { frontmatter: "v1:55703b1193647859bc18d90c0aba1c99e6602d187a999d840722215af9386663", body: "v1:cbc20b4fe6c34252e2337faee45878edc394fa19ee7919209f16bf21ef4d1757" }
dependency_sha256:
  /decisions/adr-015-extract.md: v1:0fb6c48c0a5b544005d6f4a9ddb7d4d31fe6dad4a4cba8d3c76287124ad29148
  /decisions/adr-026-adopt-skill.md: v1:ee0fa89b2991870b8eace3d51eb9eb13ec97394d9cea4831d1eeaf2f4837fd95
  /decisions/adr-027-change-request-skill.md: v1:10577084ed6788bba4ead6ed91330b9031242acd3a33e75410a362e002ff6127
  /decisions/adr-029-no-git-dates.md: v1:9ad1b91bc1e210890f50c19914627d55298184962e9dc121d1bfccc62928a9dd
  /decisions/adr-030-weekly-skill.md: v1:12905ce895efd52d1f21b17e5aff02051384de19710c189b4a50de972aab81ba
---

# 議事録の取り込みは、skillが議事録をMeetingの文書にしてから、文書を作り、既存の文書も差分で更新する

## 決定

- 議事録の取り込みを、skill `accordant-minutes` で支援する。ADR-026の使い分けに従い、CLIに新しい機能は追加しない
- 議事録からの判断は、skillを実行するエージェント自身が行う。`extract --llm` は使わない。ADR-027と同じ考え方である
- 議事録がバンドルの外にあれば、まず `meetings/` に `type: Meeting` の文書として置く。連絡先と署名は除く。同じ会議について、skill `accordant-weekly` の下書きがあれば、そこに追記する
- 議事録の内容を、新しい文書、既存の文書の更新、変更要求にするもの、文書にしないものに分け、利用者が採否を決める
- 新しい文書は、`derived_from` で議事録の文書を指す。`status: draft` を付けることを勧める。`extract` と同じ扱いである。会議で確定したので不要と利用者が答えたら、付けない
- 既存の文書の更新（タスクの `state` など）も、差分を示し、承認を得てから書く。判断を置き換えるときは、新しい判断に `supersedes` を書き、古い判断を `status: deprecated` にする。古い判断の本文は書き換えない
- 要件や範囲を変える要望は、要件を書き換えず、skill `accordant-change-request` で変更要求として受け付けるよう案内する

## 理由

- 議事録で決まることの多くは、既存の文書の変更である。新しい文書を作るだけの `extract` では、タスクが終わったことや、判断を置き換えたことを記録できない
- エージェントが議事録とバンドルを読んで判断すれば、LLMのコマンドを用意しなくても使える
- 議事録を文書としてバンドルに置くと、作った文書の根拠を `derived_from` でたどれる。議事録が修正されたときも、`stale` で見直しの候補が分かる
- 判断を置き換えるときに本文を書き換えると、置き換える前の判断と理由が残らない。`supersedes` で新しい判断を作れば、履歴が文書として残る
- 要件の変更を議事録から直接書くと、影響の見積もりや協議を経ずに要件が変わる。変更要求の手順に乗せる

## 検討した他の案

- `extract --llm` を使い、skillは確認だけを支援する：LLMのコマンドの準備が要り、既存の文書の更新も扱えない
- 新しい文書だけを作り、既存の文書は報告するだけにする：利用者が手で更新する作業が残り、更新漏れが起きやすい
- バンドルにある議事録だけを扱う：議事録を別の場所に書くプロジェクトでは、取り込みの前に手作業が要る
