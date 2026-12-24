---
type: Decision
title: gitは初回の移行だけで使い、移行した後はgitの状態でコマンドの動作を変えない
decision_state: accepted
depends_on:
  - /decisions/adr-082-entry-check.md
  - /decisions/adr-084-remedies.md
  - /decisions/adr-079-backfill-named-documents.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-09T05:58:02Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-09T06:32:18Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-09T06:32:18Z, sha256: { frontmatter: "v1:db0ba5415b6cd9d8defb85d7aef7ee397c590e5b8f56decdeb29340eabc3dacf", body: "v1:899454c0e1e95dd140645942c1b266078c4014893bf561e0f2b8096e18ee8cd3" } }
content_sha256: { frontmatter: "v2:272f3c57eb883447ad83cfd7cce61217e90fbc66d6f2197ee2fa990f7a4982f9", body: "v2:899454c0e1e95dd140645942c1b266078c4014893bf561e0f2b8096e18ee8cd3" }
dependency_versions:
  /decisions/adr-079-backfill-named-documents.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T14:17:17Z, of: 272f3c57/899454c0 }
  /decisions/adr-082-entry-check.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T17:58:45Z, of: 272f3c57/899454c0 }
  /decisions/adr-084-remedies.md: { by: claude-code/claude-opus-5-5, at: 2026-12-09T05:07:18Z, of: 272f3c57/899454c0 }
---

# gitは初回の移行だけで使い、移行した後はgitの状態でコマンドの動作を変えない

## 背景

ADR-084の後も、PR B（共通の検査）のレビューで、案内の行き止まりが指摘され続けた。14回目から17回目の重い指摘は、ほとんどが次の2つの組み合わせで起きていた。

- バンドルがgitの中にあるか、外にあるか
- バンドルを移行する前か、後か

gitは、次の場面で使っていた。

- 初回の `migrate`（バンドル全体）：日時とハッシュをgitから取る
- 2回目以降の `migrate`（バンドル全体）：gitで確認できる文書にハッシュを追加する
- 文書を指定した `migrate <文書> --by`：gitで確認できる文書は確認し、確認できない文書は人の確認を根拠にする（ADR-079）

対処の種類（ADR-084）はバンドルの状態を知らずに決まる一方で、コマンドはgitの状態を見て断る。そのため、案内とコマンドの判定が食い違う組み合わせが残った。

## 決定

- gitを使うのは、移行前のバンドルに対する、バンドル全体の初回の `migrate` だけとする
  - gitの中では、これまでどおり日時とハッシュをgitから取る。前提（コミットしていない変更がない、浅いcloneでないなど）も変えない
  - gitの外では、`--no-git` を付けたときだけ移行する。gitの日時とハッシュを使わずに `adaptrace.yml` を作り、ハッシュのない文書は規則に合わない文書として示す。内容の日時のない文書は、処理しなかった文書として示す。gitの外へ誤ってコピーしたバンドルで、gitの日時を失わないようにするためである
- 移行前のバンドルでは、どの文書の対処も「バンドル全体の `migrate`」とする。文書を指定した `migrate` は断る
- 移行した後は、どのコマンドもgitを見ない
  - バンドル全体の `migrate` は、規則に合わない文書を示すだけにする。ハッシュは追加しない
  - `migrate <文書> --by` は、`--by` の人の確認を根拠にハッシュを追加する。gitでは確認しない
  - `migrate <文書> --reviewed` は、ADR-084の追記のとおり記録を作り直す
- ハッシュのない記録の対処は、「内容が記録のとおりなら `migrate <文書> --by`、そうでなければ見直して `migrate <文書> --reviewed`」とする
- `migrate --format json` の `mechanical` を削除する。移行した後は、人の確認なしに修正できる文書がないためである

メンテナーの判断：推奨案のとおり進める（2026-12-09）。

## 検討した案

- 初回の移行でもgitを使わない：分岐は最も少ない。ただし、v2.xのバンドルでは全文書の確認が人の作業になり、移行の負担が大きすぎる
- 今の設計のまま、対処を決める関数にgitの状態を渡す：案内とコマンドの判定は一致しやすくなる。ただし組み合わせは減らないので、同じ種類の指摘が続く

## 結果

- ADR-079の安全策をやめる。移した文書、写した文書、変えた文書に、エージェントが `--by` でハッシュを追加するのを、gitの履歴で防いでいた。これからは `--by` の人の確認だけが根拠になる。ADR-082の「人の確認を信頼する」と同じ考え方である
- 移行した後に手で書いた記録に、gitで確認してハッシュを自動で追加する機能はなくなる。`migrate <文書> --by` で追加する
- 対処の種類は、移行の前か後かだけで決まり、gitの状態には依存しない
- 初回の移行でgitが「記録の後に変わった」と示した文書も、移行した後は `--by` でハッシュを追加できる。移行した後はgitを見ないので、この区別は残らない。初回の移行の出力が `--reviewed` を案内するので、人はその案内に従う。`--by` の案内は「内容が記録のとおりなら」を条件にしている
