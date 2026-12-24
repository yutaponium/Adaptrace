---
type: Decision
title: 依存関係を外すだけの link を、見直しでなく編集として記録する
decision_state: accepted
depends_on:
  - /decisions/adr-072-link-and-settle.md
  - /decisions/adr-088-dependency-hash.md
  - /decisions/adr-089-record-commands.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-10T08:20:00Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-10T08:47:46Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-10T08:47:46Z }
content_sha256: { frontmatter: "v2:70fd5dfe2efef0e83f35367e74879322ed456a62be65abb46e5364de2b9541bc", body: "v2:906c2271d5f954ab6d646716c516155ecffeecf61fcb39fa91cd0c5e14197f9c" }
dependency_versions:
  /decisions/adr-072-link-and-settle.md: { by: claude-code/claude-opus-5-5, at: 2026-12-04T03:19:37Z, of: 70fd5dfe/906c2271 }
  /decisions/adr-088-dependency-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z, of: 70fd5dfe/906c2271 }
  /decisions/adr-089-record-commands.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T07:32:59Z, of: 70fd5dfe/906c2271 }
---

# 依存関係を外すだけの link を、見直しでなく編集として記録する

## 背景

- ADR-072で、依存関係を外すだけの `link` は意味を変えないので、`verified` で記録すると決めた。ADR-088の後は、見直しの記録として、すべての依存先の今の版を `dependency_sha256` に書き、その前に `--ack` の確認をしていた
- 2026-12-10の2回目の設計のレビューで、次の問題が指摘された
  - 関係のない依存先が変わった文書から依存関係を1つ外すには、その依存先を見直したと `--ack` で宣言する必要があった
  - ほかの手段は、手で外して `stamp` することだけだった。これは意味の変更（`generated`）になり、依存元が見直しの対象になる
  - そのため、事実でない見直しを宣言するか、事実でない意味の変更を記録するかの、どちらかを選ぶしかなかった
- `sync` の取り込みで依存関係が外れる場合は、編集として記録しており、`link` と扱いが違っていた

## 決定

- 依存関係を外すだけの `link` は、編集として記録する。`verified` も `generated` も書かず、`modified` と `content_sha256` だけを更新する
- `dependency_sha256` は、外した依存先の項目を削除し、ほかの項目は残す。依存元が比べる版は変わらないので、依存元は見直しの対象にならない
- 「`verified` を書く前の確認」は行わない。`--ack` は使い方の誤りにする
- 記録（`generated`、`content_sha256`）のない文書は、`set` と同じく断る。編集の記録は、前の記録との差で手の変更を見分けるためである。先に `stamp` で記録する
- 外した依存先についての見直しの依頼は、今までどおり同じ書き込みで削除する
- 下書き（`status: draft`）の文書では、今までどおり `generated` を書く
- `--add` と一緒に外す場合は、今までどおり追加の記録（依頼か、`--reviewed` の `verified`）に従う
- ADR-089で追加した `link --remove supersedes=` も、同じく編集として記録する
- 記録のない文書への編集と見直しの依頼は、依存先の版を書かない。これまでは、記録のない文書には、どの書き込みでもすべての依存先の今の版を書いていた。その版に照らして書いたとみなすのは、初めて記録（`generated`）を書く書き込みだけにし、項目のない依存先だけに書く。すでにある項目は、何に照らして書いたかを示すので残す。記録のないまま残る編集と依頼は、依存先について何も判断していないためである

## 理由

- 依存関係を外すことは、見直しでも意味の変更でもない。記録の種類を、利用者がしたことに合わせる
- 外す前に変わっていた依存先は、見直していないまま `stale` に残る。見直していない変更を、記録が隠さない

## 検討した他の案

- `verified` のまま、外す操作では `--ack` の確認だけを省く：見直していない依存先まで、見直したと記録してしまう

## 結果

- 外すだけの `link` の `--format json` の `record` は、`modified` になる
- skillの共通の節の「依存関係を外すだけなら」の記述を合わせる
