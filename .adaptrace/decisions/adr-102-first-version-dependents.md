---
type: Decision
title: 依存先に初めて版ができたとき、項目のない依存元にもその版を書く
decision_state: accepted
depends_on:
  - /decisions/adr-088-dependency-hash.md
  - /decisions/adr-097-first-record-ack.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T10:16:55Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
status: deprecated
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-13T10:46:21Z, migrated: true }
superseded_by: /decisions/adr-103-first-version-as-recorded.md
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T10:46:21Z }
content_sha256: { frontmatter: "v2:f2604f84b9f05905a198adb293738127f97dd4cad5ce1b0021cfae2f144b13ae", body: "v2:927615021f7be80717132bc44cfc78b58b1f87c7c5997b90c2c36bff0dcc5752" }
dependency_versions:
  /decisions/adr-088-dependency-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z, of: f2604f84/92761502 }
  /decisions/adr-097-first-record-ack.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T06:45:49Z, of: f2604f84/92761502 }
---

# 依存先に初めて版ができたとき、項目のない依存元にもその版を書く

## 背景

- 版のない依存先には、`dependency_versions` の項目を書かない（ADR-088）。比べる版がないためである
- 記録のない文書 h と、h に依存する記録のない文書 t を手で書いたとき、記録する順番で `stale` の結果が変わっていた
  - `stamp h` の後に `stamp t`：t は記録のときに h の版を書くので、何も出ない
  - `stamp t` の後に `stamp h`：t には h の項目がないので、t が `never reviewed against it` で出る
  - `stamp t h`（1回で実行）：何も出ない
- 依存先に初めて版ができたときに依存元の項目を補うのは、`migrate --reviewed` だけだった
- 導入の手順では、手で書いた文書を順に記録する。順番によって結果が変わるのは分かりにくい
- 2026-12-13の5回目の設計のレビューで指摘された

## 決定

1. 文書に初めて版ができる記録では、その文書の依存元のうち、記録があり、その文書の項目がないものに、新しい版を書く。依存元はそれまでこの文書と比べていなかったので、この版に照らして書いたとみなす。初めての記録で依存先の今の版を書くこと（ADR-097）と対称の扱いである
2. 対象は、文書に初めて版を作るコマンドすべてとする。`stamp`、`review --meaning-changed`、`link`（`--reviewed --meaning-changed` と下書き）、`supersede`（新しい文書と、付け替える下書き）、`sync` の取り込みである。MCPの `propose_stamp`、`propose_link`、`propose_review`、`propose_supersede` も同じ処理を使う
3. 依存元には、`dependency_versions` の項目と、それに伴う `modified` だけを書く。`generated` と `content_sha256` は変えない。`migrate --reviewed` が依存元に書くときと同じ扱いである
4. すでに項目のある依存元と、記録のない依存元と、廃止した依存元は変えない。同じ実行で書く依存元でも、その書き込みの後に項目がなければ書く。編集や見直しの依頼は、今の項目を残すためである。ただし、その書き込みで加わった依存先（`link`、`supersede`、`sync` が見直しの依頼を書く依存先）には書かない。作者がそれに照らして書いたものではないためである
   - 見直しの依頼が残っている依存先と、廃止した依存先には書かない。見直しでも項目を残す依存先である（ADR-094）
   - 書き込みの前に日時のあった依存先には書かない。`content_sha256` がなく版のない記録などである。初めての版は、日時の分からない変更の記録になる。依存元を書いた後の変更かもしれないので、今までどおり `stale` に示す
   - 依存元の今の項目は、このバージョンが読めない項目も含めて残す。読めない項目がある依存先には書かない
   - 規則に合わない依存元（ADR-082）は変えない。ほかのコマンドと同じく、`migrate` で修正するまで `stale` に示す
5. 書き込む前の表示とJSONで、項目を書いた依存元を示す。`stamp` は `changes` の `record` を `dependency_versions` とする。`link` と `review` はJSONの `dependents`、`supersede` は `changes` の `firstVersionOf`、`sync` は `first-version` の操作で示す
6. 依存元の項目を安全に書けないときは、記録全体を断る。`sync` では、初めて版ができるタスクを取り込まず、理由を `errors` に示す。ほかの書き込みからも、そのタスクの項目を削除する。依存元を修正した後の `sync` で取り込み、項目を書く
7. 1つのファイルだけを返すもの（`set`、MCPの `propose_update`、`assess` の `generated` の更新案）は、初めて版ができ、項目のない依存元が残るときに断る。先に `stamp` で記録するよう案内する。依存元がなければ、今までどおり書く
8. `migrate --reviewed` は、今までどおり依存元の項目を日時から書く。この決定の処理は使わない
9. `supersede` は、依存元を書いてから古い文書を書く。古い文書を最後に書けば、途中で失敗しても、もう一度実行して廃止を終えられるためである。複数のファイルへの書き込みは不可分ではない。途中で失敗して項目を書けなかった依存元は、`stale` に示されるので、`review` で記録する

## 結果

- 記録する順番によらず、`stale` の結果が同じになる
- 記録のコマンドが、指定した文書のほかに依存元のファイルも書き換える。表示とJSONで示す
- 依存元を書いた人が依存先の最初の内容を見ていなくても、見直し済みになる。ただし、それまでは版がなく、何とも比べていなかった。今でも、依存元を後から記録すれば同じ結果になる
